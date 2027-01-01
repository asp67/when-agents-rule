// The rule-based brain's hard level: the turn a seat takes when its level is 'hard'
// (AI_LEVEL_IDS in js/ai.js). It plays better, never by other rules:
//
//  - it knows what any rule-based seat knows: the nodes its own people discovered, the
//    enemies its own eyes see now, the enemy buildings it has seen, a rival's Wonder;
//  - it pays the same prices through the same functions (trainUnit, startSite,
//    startResearch, AGE_COSTS), under the same tech, age, spacing and population gates;
//  - it is given nothing, and it gives no more commands than a model does: BOT_HAND a
//    turn, one turn a round in a turn-based match (AIManager.mayOrder, roundTurn).
//
// What it does differently. With three commands the order of a turn decides what is given
// at all: the army first, then one command for the workers, then the purchases, and what
// is left goes to scouts and to soldiers waiting to walk to the meeting place.
//  1. looks for what it lacks. The classic brain scouts only with an idle worker, and on a
//     map with little food it has none: everyone is cutting wood while the food stands
//     below a worker's price, for as long as the known trees last;
//  2. staffs its farms and lays them round the Town Center, and sends every gatherer to
//     the node with the shortest walk, in the numbers the next purchases call for;
//  3. buys from one ordered list, and saves for what comes first (Budget);
//  4. keeps its army at home until it is large enough, trains what beats the army it has
//     seen, defends its base, and walks away from a fight it is losing.
//
// The seat's memory is ai._hard: plain data and ids, no clock but its own count of beats
// (ai._beats: the classic brain's thinks that have passed since the last turn).

const HARD_TYPES = Object.freeze(['food', 'wood', 'stone', 'gold']);
const HARD_FIGHTS = Object.freeze(['infantry', 'ranged', 'cavalry']);
const HARD_RULES = Object.freeze({
    farmFrom: 9, farmTo: 24,        // farms ring the Town Center from its spacing outwards
    blockFrom: 25, blockTo: 52,     // everything else stands outside that ring
    nearNode: 45,                   // a node this close to a Town Center needs no new one
    farNode: 230,                   // a Town Center is founded no farther out than this
    townCenters: 4,
    goldFrom: 4, secondFrom: 6,      // workers at which, with rare turns, gold is looked for and a second one founded
    danger: 45,                     // nobody is sent to gather this near a known enemy building
    alarm: 60,                      // an enemy this near a building of ours is a raid
    local: 45,                      // who counts as being in the same fight
    retreatBelow: 0.65, adviseAbove: 1.15   // our strength against theirs: leave, or go
});

// What the seat may spend this turn. Goals are asked for in order of importance; one
// that is out of reach but worth waiting for keeps its price out of the later ones' reach.
class HardBudget {
    constructor(r) { for (const t of HARD_TYPES) this[t] = r[t]; this.short = { food: 0, wood: 0, stone: 0, gold: 0 }; }
    has(cost) { return HARD_TYPES.every(t => !(cost[t] > 0) || this[t] >= cost[t]); }
    take(cost) { for (const t of HARD_TYPES) this[t] -= cost[t] || 0; }
    // True when it can be bought now (and is then counted as spent).
    want(cost, save) {
        const ok = this.has(cost);
        if (ok || save) this.take(cost);
        return ok;
    }
}

Object.assign(AIManager.prototype, {
    runHardTurn(ai) {
        const v = this.hardView(ai);
        v.h.turn += ai._beats || 1;
        this.hardWatch(ai, v);
        v.nodes = this.hardNodes(ai, v);
        v.later = [];
        this.handFor(ai, 1); this.hardArmy(ai, v);
        if (!v.tcs.length) {
            this.handFor(ai, BOT_HAND); this.withoutTown(ai);
            this.hardSeek(ai, v);
            for (const walk of v.later) walk();
            return;
        }
        ai._lastStand = false;
        // Food or wood nowhere in reach: looking for it comes before buying.
        const lost = this.hardLacks(v) || this.hardPoor(ai, v);
        if (lost) { this.handFor(ai, 1); this.hardScout(ai, v); }
        this.handFor(ai, 1); this.hardGather(ai, v);
        this.handFor(ai, BOT_HAND); this.hardSpend(ai, v);
        this.hardGather(ai, v);
        if (!lost) this.hardScout(ai, v);
        this.hardSeek(ai, v);
        for (const walk of v.later) walk();
    },

    // The seat's own side of the board, gathered once a turn.
    hardView(ai) {
        const h = ai._hard || (ai._hard = { turn: 0, scouts: {}, need: { food: 1, wood: 1, stone: 0, gold: 0 },
            foe: {}, army: 'home', since: 0, mustered: 0 });
        const living = ai.units.filter(u => u.health > 0), stand = ai.buildings.filter(b => b.health > 0);
        const done = stand.filter(b => !b.underConstruction);
        const tcs = done.filter(b => b.type === 'town_center');
        const home = tcs[0] || stand[0] || living[0] || { x: 0, z: 0 };
        const half = (this.game.terrain ? this.game.terrain.size : 800) / 2;
        // Towards the middle of the map: where an enemy most likely comes from.
        const far = WarMath.hypot(home.x, home.z) || 1;
        return {
            P: this.profileOf(ai), h, half, home, tcs, stand, done,
            front: { x: -home.x / far, z: -home.z / far },
            workers: living.filter(u => u.type === 'worker'),
            soldiers: living.filter(u => u.type !== 'worker' && u.unitType !== 'support' && u.unitType !== 'siege'),
            count: type => stand.filter(b => b.type === type).length,
            wonder: this.knownEnemyWonder(ai),
            known: this.visibleEnemyTargets(ai)
        };
    },

    // ---- What it has seen of the others --------------------------------------
    hardStrength(units) {
        let hp = 0, dmg = 0;
        for (const u of units) { hp += u.health; dmg += u.attack || 0; }
        return Math.sqrt(hp * dmg);
    },
    isFighter(e) { return !!(e.unitType && e.type !== 'worker' && e.unitType !== 'support' && e.unitType !== 'siege'); },

    // Remembers, per rival, the largest army seen of late and its mix. An old sighting
    // fades: the army may have grown or died since, and nothing says which.
    hardWatch(ai, v) {
        const now = {};
        for (const e of v.known) {
            if (!this.isFighter(e)) continue;
            const f = now[e.owner] || (now[e.owner] = { power: 0, n: 0, units: [] });
            f.units.push(e); f.n++;
        }
        for (const id of Object.keys(v.h.foe)) for (let i = 0; i < (ai._beats || 1); i++) v.h.foe[id].power *= 0.997;
        for (const id of Object.keys(now)) {
            const power = this.hardStrength(now[id].units), old = v.h.foe[id];
            if (!old || power >= old.power) v.h.foe[id] = { power, n: now[id].n, turn: v.h.turn };
        }
        // Enemies at the door: any fighter near a building of ours.
        v.raid = v.known.filter(e => this.isFighter(e) &&
            v.stand.some(b => WarMath.hypot(b.x - e.x, b.z - e.z) <= HARD_RULES.alarm));
        v.raidPower = this.hardStrength(v.raid);
        v.power = this.hardStrength(v.soldiers);
    },

    // ---- Nodes ---------------------------------------------------------------
    // Known nodes with something left, each with its distance to the nearest Town Center.
    hardNodes(ai, v) {
        const res = (this.game.terrain && this.game.terrain.resources) || [], out = { food: [], wood: [], stone: [], gold: [] };
        const foes = v.known.filter(e => !e.unitType);
        ai._knownResIdx.forEach(idx => {
            const n = res[idx];
            if (!n || !(n.amount > 0) || !out[n.type]) return;
            if (foes.some(b => WarMath.hypot(b.x - n.x, b.z - n.z) < HARD_RULES.danger)) return;
            let d = Infinity;
            for (const tc of v.tcs) d = Math.min(d, WarMath.hypot(tc.x - n.x, tc.z - n.z));
            out[n.type].push({ n, d });
        });
        for (const t of HARD_TYPES) out[t].sort((a, b) => a.d - b.d);
        return out;
    },

    // Seconds one load takes: two at the node, and the walk there and back.
    hardTrip(d) { return 2 + Math.max(0, d - 6.5) * 2 / 3; },

    // ---- Scouting ------------------------------------------------------------
    // A worker walks rings round the home until every kind of node is known close by; a
    // second goes while food or wood is missing altogether. Once there is an army, one
    // soldier looks for the rivals, by the exploration summary every seat has.
    hardReach(v, t) { return v.nodes[t].some(e => e.d < HARD_RULES.farNode * 0.7); },
    hardLacks(v) { return !this.hardReach(v, 'wood') || (!this.hardReach(v, 'food') && v.count('farm') < 2); },
    // How many gatherers three commands a turn can spend for, and whether that is fewer than
    // the style wants: turns are rare then, and every command counts.
    hardMost(ai, v) { return Math.min(v.P.workers, Math.max(14, Math.round(1200000 / (ai._turnMs || v.P.thinkMs)))); },
    hardSlow(ai, v) { return this.hardMost(ai, v) < v.P.workers; },
    // With rare turns the gold for a second Town Center is looked for early.
    hardPoor(ai, v) {
        return this.hardSlow(ai, v) && v.workers.length >= HARD_RULES.goldFrom && v.stand.filter(b => b.type === 'town_center').length < 2 &&
            ai.resources.gold < 100 && !v.nodes.gold.some(e => e.d < HARD_RULES.farNode);
    },
    hardScout(ai, v) {
        const h = v.h, basic = this.hardLacks(v), poor = this.hardPoor(ai, v);
        const rare = !this.hardReach(v, 'stone') || !this.hardReach(v, 'gold');
        let want = v.workers.length < 3 ? 0 : basic ? 2 : poor ? 1 : rare && v.workers.length >= 7 ? (v.workers.length >= 16 ? 2 : 1) : 0;
        if (v.raid.length) want = 0;
        const byId = new Map(v.workers.map(w => [w.id, w]));
        for (const id of Object.keys(h.scouts)) {
            const w = byId.get(id), s = h.scouts[id];
            if (!w || w.task === 'building' || w.isAttacking) { delete h.scouts[id]; continue; }
            if (want <= 0) { delete h.scouts[id]; w.task = null; w.isMoving = false; continue; }
            want--;
            const moved = WarMath.hypot(w.x - s.x, w.z - s.z);
            s.x = w.x; s.z = w.z;
            if ((!w.isMoving || moved < 1) && this.mayOrder(ai)) this.hardNextLeg(ai, v, w);
        }
        while (want-- > 0) {
            const w = this.hardSpare(ai, v, v.home);
            if (!w || !this.mayOrder(ai)) break;
            this.hardRelease(w);
            h.scouts[w.id] = { x: w.x, z: w.z };
            this.hardNextLeg(ai, v, w);
        }
    },
    // The next point of the widening rings that lies on land. One count for the seat, so
    // two scouts share the way instead of walking it twice.
    hardNextLeg(ai, v, w) {
        // With rare turns a leg is as long as what a worker walks between two of them, and the
        // way starts where gold and stone lie: nobody has a command for every forty steps.
        const far = !this.hardLacks(v) && this.hardSlow(ai, v), step = 3 * ai._turnMs / 1000, leg = far ? 'farLeg' : 'leg';
        const RINGS = far ? [126, 190, 250].map(r => [r, Math.max(4, Math.ceil(2 * Math.PI * r / step))])
            : [[52, 7], [88, 10], [126, 13], [168, 16], [214, 20], [264, 24]], t = this.game.terrain;
        const total = RINGS.reduce((a, r) => a + r[1], 0), a0 = WarMath.atan2(v.front.z, v.front.x);
        for (let tries = 0; tries < total; tries++) {
            let k = (v.h[leg] = (v.h[leg] == null ? 0 : v.h[leg] + 1)) % total, ring = 0;
            while (k >= RINGS[ring][1]) { k -= RINGS[ring][1]; ring++; }
            const a = a0 + k / RINGS[ring][1] * 2 * Math.PI;
            const x = v.home.x + WarMath.cos(a) * RINGS[ring][0], z = v.home.z + WarMath.sin(a) * RINGS[ring][0];
            if (Math.max(Math.abs(x), Math.abs(z)) > v.half - 25 || (t && t.isWalkable && !t.isWalkable(x, z))) continue;
            w.task = 'scouting'; w.isMoving = true; w.targetX = x; w.targetZ = z;
            return;
        }
    },
    // One soldier on the road until every rival's base has been found: the fastest.
    hardSeek(ai, v) {
        const h = v.h;
        let s = v.soldiers.find(u => u.id === h.seeker);
        const lost = this.enemyOwners(ai).some(o => !this.game.isPlayerEliminated(o) &&
            !v.known.some(e => e.owner === o.id && !e.unitType));
        if (!lost || v.raid.length || h.army !== 'home') { if (s) { s.isMoving = false; h.seeker = null; h.seek = null; } return; }
        if (!s) {
            if (!v.soldiers.length) return;
            s = v.soldiers.filter(u => !u.isAttacking).sort((a, b) => b.speed - a.speed)[0];
            if (!s) return;
            h.seeker = s.id; h.seek = null;
        }
        const at = h.seek, moved = at ? WarMath.hypot(s.x - at.px, s.z - at.pz) : 0;
        if (at) { at.px = s.x; at.pz = s.z; }
        if (at && at.tile && moved < 1 && s.isMoving) (ai._armyLegSkip = ai._armyLegSkip || {})[at.tile] = true;
        if (at && s.isMoving && moved >= 1) return;
        if (!this.mayOrder(ai)) return;
        const leg = this.hardLook(ai, v, s);
        if (!leg) return;
        h.seek = { px: s.x, pz: s.z, tile: leg.tile };
        this.hardWalk(s, leg.x, leg.z);
    },
    // Where to look for a rival next. Bases stand round the middle of the map at like
    // distances, as anyone who plays it knows: so first the far side as seen from home,
    // then the other places a base may be, each with a sweep round it, since a soldier
    // sees only 15 to 22 units. After those, the least explored ground, the nearest first.
    // It is a guess about where to walk; a base is known only once somebody has seen it.
    hardLook(ai, v, from) {
        const h = v.h, t = this.game.terrain, n = Math.max(2, this.aiPlayers.length + (this.game.spectatorMode ? 0 : 1));
        const r = WarMath.hypot(v.home.x, v.home.z), a0 = WarMath.atan2(v.home.z, v.home.x);
        const order = Array.from({ length: n - 1 }, (_, i) => i + 1).sort((a, b) => Math.abs(a - n / 2) - Math.abs(b - n / 2) || a - b);
        const SWEEP = [[0, 1], [38, 6], [76, 9]], per = 16;
        while ((h.look = (h.look == null ? 0 : h.look + 1)) < order.length * per) {
            const a = a0 + order[Math.floor(h.look / per)] / n * 2 * Math.PI, cx = WarMath.cos(a) * r, cz = WarMath.sin(a) * r;
            // Somebody's base is known there already: on to the next place.
            if (v.known.some(e => !e.unitType && WarMath.hypot(e.x - cx, e.z - cz) < 120)) continue;
            let k = h.look % per, ring = 0;
            while (k >= SWEEP[ring][1]) { k -= SWEEP[ring][1]; ring++; }
            const b = a + k / SWEEP[ring][1] * 2 * Math.PI, x = cx + WarMath.cos(b) * SWEEP[ring][0], z = cz + WarMath.sin(b) * SWEEP[ring][0];
            if (Math.max(Math.abs(x), Math.abs(z)) > v.half - 25 || (t && t.isWalkable && !t.isWalkable(x, z))) continue;
            return { x, z };
        }
        return this.armyLeg(ai, from, v.half - 60);
    },
    // An army with nobody known to march on looks for one itself, as a body.
    hardSearch(ai, v, army) {
        const h = v.h;
        // Where it is: where most of it stands. The mean of all never got there while
        // recruits kept setting out from home, and the search stood at one place.
        const core = this.hardCore(army), mid = { x: core.x, z: core.z };
        const at = h.hunt, moved = at ? WarMath.hypot(mid.x - at.px, mid.z - at.pz) : 0;
        if (at) { at.px = mid.x; at.pz = mid.z; at.still = moved < 1 ? at.still + (ai._beats || 1) : 0; }
        if (!at || WarMath.hypot(mid.x - at.x, mid.z - at.z) < 20 || at.still > 5) {
            if (at && at.tile && at.still > 5) (ai._armyLegSkip = ai._armyLegSkip || {})[at.tile] = true;
            const leg = this.hardLook(ai, v, mid);
            if (!leg) return;
            h.hunt = { x: leg.x, z: leg.z, tile: leg.tile, px: mid.x, pz: mid.z, still: 0 };
        }
        for (const u of army) this.hardMarch(ai, u, h.hunt.x, h.hunt.z, 'army');
    },
    // The soldier with most others around it: the middle of an army.
    hardCore(army) {
        let core = army[0], crowd = -1;
        for (const u of army) { const n = army.filter(o => WarMath.hypot(o.x - u.x, o.z - u.z) <= 25).length; if (n > crowd) { crowd = n; core = u; } }
        return core;
    },
    hardWalk(u, x, z) {
        this.game.clearRetaliation(u);
        u.isAttacking = false; u.attackTarget = null; u.attackMove = null;
        u.isMoving = true; u.targetX = x; u.targetZ = z;
    },

    // ---- Workers -------------------------------------------------------------
    // Free of what it was doing, its farm included.
    hardRelease(w) {
        if (w.farmRef && w.farmRef.assignedWorker === w) w.farmRef.assignedWorker = null;
        w.farmRef = null; w.harvestTarget = null; w.task = null; w.isHarvesting = false;
        w.carryingResource = false; w.carryingResourceType = null; w.harvestAmount = 0; w.harvestTimer = 0;
        w.isMoving = false;
    },
    hardBusy(v, w) {
        return w.task === 'building' || w.isBuilding || w.task === 'repairing' || w.isAttacking || !!w.attackTarget || !!v.h.scouts[w.id];
    },
    // The worker least missed: idle first, then a gatherer with empty hands, the nearest.
    hardSpare(ai, v, at) {
        let best = null, cost = Infinity;
        for (const w of v.workers) {
            if (this.hardBusy(v, w) || w.farmRef) continue;
            const c = (w.task ? 25 : 0) + (w.carryingResource ? 30 : 0) + WarMath.hypot(w.x - at.x, w.z - at.z);
            if (c < cost) { cost = c; best = w; }
        }
        return best;
    },

    hardGather(ai, v) {
        const g = this.game, h = v.h;
        if (!v.tcs.length) return;   // nowhere to deliver; hardSpend founds a new one
        // A farm feeds only while someone works it, and its builder usually goes back to
        // the job it was borrowed from.
        // With food piling up, only as many as it takes: the rest gather what is short.
        const farmhands = v.workers.filter(w => w.farmRef), glut = ai.resources.food > 1000 + h.need.food;
        const post = glut ? Math.max(3, Math.ceil(h.foodHands || 0)) : Infinity;
        for (const w of farmhands.slice(post).slice(0, 2)) if (!w.carryingResource) this.hardRelease(w);
        let posted = farmhands.length;
        for (const f of v.done) {
            if (f.type !== 'farm' || g.farmFarmer(f)) continue;
            if (posted++ >= post) break;
            const w = this.hardSpare(ai, v, f);
            if (!w || !this.mayOrder(ai, 'workers to farm')) break;
            this.hardRelease(w);
            f.assignedWorker = w; w.farmRef = f; w.task = 'farm_work';
            w.isMoving = true; w.targetX = f.x; w.targetZ = f.z;
        }
        // How many on each resource: what the next purchases lack, over what one worker
        // brings in from the best node known.
        const at = { food: [], wood: [], stone: [], gold: [] }, idle = [];
        let farmers = 0;
        for (const w of v.workers) {
            if (w.farmRef) { farmers++; continue; }
            if (this.hardBusy(v, w)) continue;
            const t = (w.task === 'harvesting' || w.task === 'carrying') && w.harvestTarget && w.harvestTarget.type;
            if (at[t]) at[t].push(w); else idle.push(w);
        }
        const hands = farmers + idle.length + HARD_TYPES.reduce((a, t) => a + at[t].length, 0);
        const load = {}, want = {};
        let sum = 0;
        for (const t of HARD_TYPES) {
            const best = v.nodes[t][0];
            const trip = t === 'food' && farmers ? 5 : best ? this.hardTrip(best.d) : Infinity;
            load[t] = trip === Infinity ? 0 : h.need[t] * trip;
            sum += load[t];
        }
        for (const t of HARD_TYPES) want[t] = sum > 0 ? hands * load[t] / sum : 0;
        h.foodHands = want.food;
        want.food = v.nodes.food.length ? Math.max(0, want.food - farmers) : 0;
        const lack = () => {
            let best = null, gap = 0.5;
            for (const t of HARD_TYPES) if (v.nodes[t].length && want[t] - at[t].length > gap) { gap = want[t] - at[t].length; best = t; }
            return best;
        };
        for (const w of idle) {
            const t = lack() || HARD_TYPES.filter(k => v.nodes[k].length).sort((a, b) => ai.resources[a] - ai.resources[b])[0];
            if (!t || !this.mayOrder(ai, 'workers to ' + t)) break;
            this.sendWorkerToResource(w, this.hardNodeFor(v, w, t));
            at[t].push(w);
        }
        for (let moves = 0; moves < 3 * (ai._beats || 1); moves++) {
            const to = lack();
            if (!to) break;
            // One worker too many is not worth one of three commands.
            let from = null, over = ai._hand ? 1.5 : 0.9;
            for (const t of HARD_TYPES) if (at[t].length - want[t] > over) { over = at[t].length - want[t]; from = t; }
            if (!from) break;
            const free = at[from].filter(w => !w.carryingResource);
            if (!free.length || !this.mayOrder(ai, 'workers to ' + to)) break;
            const node = v.nodes[to][0].n;
            const w = free.sort((a, b) => WarMath.hypot(a.x - node.x, a.z - node.z) - WarMath.hypot(b.x - node.x, b.z - node.z))[0];
            this.sendWorkerToResource(w, this.hardNodeFor(v, w, to));
            at[from].splice(at[from].indexOf(w), 1); at[to].push(w);
        }
        // A better node than the one it works (a new Town Center, a new find): move over.
        for (const t of HARD_TYPES) for (const w of at[t]) {
            if (w.carryingResource || w.isHarvesting || !v.nodes[t].length) continue;
            const cur = v.nodes[t].find(e => e.n === w.harvestTarget), best = v.nodes[t][0];
            if ((!cur || cur.d > best.d + 30) && this.mayOrder(ai, 'workers to ' + t)) this.sendWorkerToResource(w, this.hardNodeFor(v, w, t));
        }
    },
    // The node whose round trip is shortest, the walk to it counted once.
    hardNodeFor(v, w, type) {
        let best = null, cost = Infinity;
        for (const e of v.nodes[type].slice(0, 6)) {
            const c = e.d * 4 + WarMath.hypot(e.n.x - w.x, e.n.z - w.z) * 0.5;
            if (c < cost) { cost = c; best = e.n; }
        }
        return best;
    },

    // ---- Building spots ------------------------------------------------------
    // The clear spot nearest `at` between two distances, walked ring by ring. The same
    // test every rule-based building passes (isClearBuildSpot), without the dice.
    hardSpot(ai, type, at, from, to, keepOff) {
        for (let r = from; r <= to; r += 1.5) {
            const steps = Math.max(8, Math.floor(2 * Math.PI * r / 3));
            for (let s = 0; s < steps; s++) {
                const a = s / steps * 2 * Math.PI, x = at.x + WarMath.cos(a) * r, z = at.z + WarMath.sin(a) * r;
                if (keepOff && keepOff(x, z)) continue;
                if (this.isClearBuildSpot(ai, type, false, x, z)) return { x, z, r };
            }
        }
        return null;
    },
    hardPlace(ai, v, type) {
        const off = (x, z) => v.stand.some(b => b.type === 'town_center' && WarMath.hypot(b.x - x, b.z - z) < HARD_RULES.blockFrom - 1);
        if (type === 'farm') {
            let best = null;
            for (const tc of v.tcs) {
                const p = this.hardSpot(ai, type, tc, HARD_RULES.farmFrom, HARD_RULES.farmTo);
                if (p && (!best || p.r < best.r)) best = p;
            }
            return best;
        }
        if (type === 'tower') {
            const at = { x: v.home.x + v.front.x * 27, z: v.home.z + v.front.z * 27 };
            return this.hardSpot(ai, type, at, 0.5, 30, off);
        }
        return this.hardSpot(ai, type, v.home, HARD_RULES.blockFrom, HARD_RULES.blockTo, off);
    },
    // A second Town Center beside a node worth it: rich, wanted, and a long walk from home.
    hardOutpost(ai, v) {
        for (const t of ['gold', 'stone', 'wood']) {
            const e = v.nodes[t].find(k => k.n.amount >= 200);
            if (!e || e.d < HARD_RULES.nearNode || e.d > HARD_RULES.farNode) continue;
            const p = this.hardSpot(ai, 'town_center', e.n, 9.6, 16);
            if (p) return p;
        }
        return null;
    },
    hardBuild(ai, v, type, pos) {
        const spot = pos || this.hardPlace(ai, v, type);
        if (!spot) return false;
        if (type === 'tower' && this.game.towerSiteBlockedBy && this.game.towerSiteBlockedBy(ai.id, spot.x, spot.z)) return false;
        return !!this.startSite(ai, getBuildingDef(type), type, spot);
    },

    // ---- Spending ------------------------------------------------------------
    hardSpend(ai, v) {
        const P = v.P, r = ai.resources, bank = new HardBudget(r), h = v.h;
        const techs = getCivilization(ai.civilization).techTree || {};
        const need = { food: 0, wood: 0, stone: 0, gold: 0 };
        // Everything asked for is also what the gatherers work towards.
        const ask = (cost, save, weight = 1) => {
            for (const t of HARD_TYPES) need[t] += (cost[t] || 0) * weight;
            return bank.want(cost, save);
        };
        const open = ai.currentResearch ? [] : this.availableTechs(ai);
        const research = (id, save) => {
            if (!open.includes(id) || ai.currentResearch) return;
            if (ask(this.techCost(ai, techs[id]), save) && this.mayOrder(ai)) this.startResearch(ai, id, techs[id]);
        };
        const sites = type => v.stand.filter(b => b.type === type && b.underConstruction).length;
        const build = (type, save, most = 1) => {
            const def = getBuildingDef(type);
            if (!this.mayBuild(ai, def) || sites(type) >= most || !v.tcs.length) return;
            if (ask(def.cost, save) && !this.hardBuild(ai, v, type)) bank.take({ food: -def.cost.food, wood: -def.cost.wood, stone: -def.cost.stone, gold: -def.cost.gold });
        };
        const nw = v.workers.length, ns = v.soldiers.length;
        const training = v.done.filter(b => b.isProducing).length;
        let room = r.maxPopulation - r.population - training;

        // With a model's three commands the hands run out before the store does, and the more
        // so the rarer the turns are. As many gatherers, then, as those commands can spend
        // for: everyone in real time, twenty with a minute between turns. And once the store
        // holds the next age and several purchases more, another one brings nothing: the age,
        // soldiers and places to train them come first.
        const most = this.hardMost(ai, v), slow = this.hardSlow(ai, v);
        const next = this.getNextAge(ai.age), age = (next && !ai.currentAgeUpgrade && AGE_COSTS[next]) || {};
        const rich = !!ai._hand && r.food > 400 + (age.food || 0) && r.wood > 250 + (age.wood || 0);
        const grown = n => nw >= Math.min(n, most) || rich;

        // Under attack and the weaker side: soldiers first.
        const pressed = v.raid.length > 0 && v.power < v.raidPower * 1.3;
        if (pressed) room -= this.hardTrain(ai, v, bank, need, room, true);

        // A Town Center trains one worker at a time and nothing waits in line: with a minute
        // between turns that is one worker a turn. So then the second comes early.
        const early = slow && v.count('town_center') < 2;
        const moreTowns = from => {
            if (v.count('town_center') >= HARD_RULES.townCenters || nw < from || sites('town_center') || v.raid.length) return;
            const p = this.hardOutpost(ai, v) || early && this.hardSpot(ai, 'town_center', v.home, HARD_RULES.blockFrom, HARD_RULES.blockTo);
            if (p && ask(getBuildingDef('town_center').cost, v.count('town_center') < 3)) this.hardBuild(ai, v, 'town_center', p);
        };
        const farms = v.count('farm'), staffed = v.workers.filter(w => w.farmRef).length;
        research('farm', true);
        if (room > 0 && nw < most && !rich) for (const tc of v.tcs) {
            if (tc.isProducing || room <= 0) continue;
            if (!ask({ food: 50 }, nw < 20)) break;
            if (this.trainUnit(ai, 'worker', tc)) room--;
        }
        if (!rich && !(slow && r.food > 1000 + (age.food || 0)) && farms < P.farms && farms <= staffed + 1 && farms < Math.max(nw * 0.3, Math.min(nw * 0.6, h.foodHands || 0))) build('farm', farms < 6, nw >= 12 ? 2 : 1);
        if (early) moreTowns(HARD_RULES.secondFrom);
        if (nw + ns >= 6) research('house', true);
        const beds = r.maxPopulation + 5 * sites('house');
        if (beds < MAX_POPULATION_CAP && beds - r.population - training <= 2 + Math.floor((nw + ns) / 8)) build('house', true, nw >= 20 ? 2 : 1);
        const saving = next && !ai.currentAgeUpgrade && grown(20) && !pressed;
        const ageUp = () => {
            // With rare turns nothing is put by for an age still far off: where stone or gold
            // is hard to come by, no soldier was raised for half an hour.
            if (!saving || ai.currentAgeUpgrade) return;
            const near = !slow || HARD_TYPES.every(t => r[t] >= AGE_COSTS[next][t] * 0.5);
            if (!ask(AGE_COSTS[next], near) || !this.mayOrder(ai)) return;
            this.spend(ai, AGE_COSTS[next]);
            ai.currentAgeUpgrade = { targetAge: next, progress: 0, duration: 30000 };
        };
        if (rich && bank.has(age)) ageUp();
        for (const id of open) if (techs[id].bonus && techs[id].bonus.harvestRate && nw >= 9 && !rich) research(id, nw >= 14);
        if (grown(P.militaryAt - 2)) research('barracks', true);
        if (grown(P.militaryAt) && !v.count('barracks')) build('barracks', true);
        // A guard that grows with what there is to guard.
        const guard = Math.max(rich ? 8 : 0, nw < P.militaryAt ? 0 : Math.min(P.attackAt, 3 + Math.floor((nw - P.militaryAt) * 0.5)));
        if (!pressed && ns < guard) room -= this.hardTrain(ai, v, bank, need, room, true, guard - ns);

        if (!early) moreTowns(14);
        if (!rich && ns >= guard) ageUp();
        if (grown(16)) {
            for (const id of ['longbow', 'horseback', 'academy']) research(id, false);
            for (const type of ['academy', 'stable', 'archery_range']) if (!v.count(type)) build(type, false);
            const dull = new Set(['siege_engineering', 'track_reading', 'farsight', 'runestones', 'scouting', 'healing', 'speed']);
            for (const id of open) if (!dull.has(id)) research(id, false);
        }
        if (v.count('tower') < P.towers && grown(16)) build('tower', false);
        if (!pressed && ns >= guard) room -= this.hardTrain(ai, v, bank, need, room, false);
        // Money left over after all of it: more places to train.
        if (grown(20) && (v.count('barracks') < 3 && bank.food > 500 && bank.wood > 400 || slow && v.count('barracks') < 2)) build('barracks', false);
        if (ai.age === 'iron' && ns >= P.wonderArmy) this.maybeBuildWonder(ai);

        // What the gatherers aim at: the above less what is in hand, with a little of
        // everything always coming in.
        const floor = { food: 60, wood: 60, stone: nw >= 14 ? 30 : 0, gold: nw >= 14 ? 40 : 0 };
        for (const t of HARD_TYPES) h.need[t] = Math.max(floor[t], need[t] * 1.2 - r[t]);
    },

    // Trains up to `most` soldiers; returns how many. What beats the army it has seen goes
    // first and the rest only from what is left; with nothing seen, foot soldiers, who
    // also raze best.
    hardTrain(ai, v, bank, need, room, save, most = Infinity) {
        const idle = v.done.filter(b => b.canTrain && b.type !== 'town_center' && !b.isProducing);
        const beats = this.counterClass(ai) || 'infantry';
        const picks = [];
        for (const b of idle) {
            const id = this.getUnitToTrain(ai, b), def = id && getUnitDefFor(ai.civilization, id);
            if (def && def.cost) picks.push({ b, id, def, rank: def.type === beats ? 0 : 1 });
        }
        picks.sort((a, b) => a.rank - b.rank);
        let n = 0;
        for (const p of picks) {
            if (n >= most) break;
            for (const t of HARD_TYPES) need[t] += (p.def.cost[t] || 0) * 3;
            if (room - n <= 0) continue;
            let id = p.id;
            if (!bank.want(p.def.cost, save && p.rank === 0)) {
                // The best one is out of reach: a plainer soldier of the same building, if
                // one can be paid, stands here sooner than one still being saved for.
                id = (p.b.trainOptions || []).slice().reverse().find(k => {
                    const def = k !== p.id && getUnitDefFor(ai.civilization, k);
                    return def && def.cost && HARD_FIGHTS.includes(def.type) && !unitTechMissing(ai, k) && bank.want(def.cost, false);
                });
                if (!id) continue;
            }
            if (this.trainUnit(ai, id, p.b)) n++;
        }
        return n;
    },

    // ---- The army ------------------------------------------------------------
    // One target is one command. When the turn has no more of them, a soldier joins the
    // attack already ordered rather than standing by.
    hardOrder(ai, u, target) {
        if (u.isAttacking && u.attackTarget === target) return;
        if (this.mayOrder(ai, 'attack ' + target.id)) { if (ai._hand) ai._hand.foe = target; }
        else if (!(target = ai._hand.foe) || (u.isAttacking && u.attackTarget === target)) return;
        this.game.clearRetaliation(u);
        u.isAttacking = true; u.attackTarget = target; u.attackMove = { x: target.x, z: target.z };
        u.attackTimer = 0; u.isMoving = true; u.targetX = target.x; u.targetZ = target.z;
    },
    // March, fighting whatever comes near on the way.
    hardMarch(ai, u, x, z, what) {
        if (u.isAttacking && (u.attackTarget || (u.attackMove && WarMath.hypot(u.attackMove.x - x, u.attackMove.z - z) < 1))) return;
        if (!this.mayOrder(ai, what)) return;
        this.game.clearRetaliation(u);
        u.isAttacking = true; u.attackTarget = null; u.attackMove = { x, z };
        u.isMoving = true; u.targetX = x; u.targetZ = z;
    },
    hardNearest(from, list, within = Infinity) {
        let best = null, min = within;
        for (const e of list) { const d = WarMath.hypot(e.x - from.x, e.z - from.z); if (d < min) { min = d; best = e; } }
        return best;
    },

    hardArmy(ai, v) {
        const h = v.h, P = v.P, army = v.soldiers.filter(u => u.id !== h.seeker);
        if (!army.length) { h.army = 'home'; return; }
        const go = mode => { if (h.army !== mode) { h.army = mode; h.since = h.turn; } };
        const rally = { x: v.home.x + v.front.x * 24, z: v.home.z + v.front.z * 24 };
        const near = (u, p, d) => WarMath.hypot(u.x - p.x, u.z - p.z) <= d;
        // Walking to the meeting place can wait: it gets a command only if one is left.
        const gather = list => v.later.push(() => { for (const u of list) if (!near(u, rally, 14) && !(u.isAttacking && u.attackTarget)) this.hardMarch(ai, u, rally.x, rally.z, 'gather'); });

        // A rival's Wonder: everyone, now.
        if (v.wonder) { go('strike'); army.forEach(u => this.hardOrder(ai, u, v.wonder)); return; }

        // A raid: those at home answer it together; the army abroad comes back only when
        // they are not enough.
        if (v.raid.length) {
            const base = army.filter(u => v.stand.some(b => near(u, b, HARD_RULES.alarm + 20)));
            const recall = this.hardStrength(base) < v.raidPower * 1.1;
            const answer = recall ? army : base;
            const foe = this.hardNearest(v.home, v.raid);
            for (const u of answer) {
                if (u.isAttacking && u.attackTarget && u.attackTarget.unitType && u.attackTarget.health > 0 && near(u, u.attackTarget, 20)) continue;
                this.hardOrder(ai, u, this.hardNearest(u, v.raid, 30) || foe);
            }
            if (recall) { go('home'); return; }
        }

        const foes = v.known.filter(e => !this.game.isPlayerEliminated(this.game.getOwner(e)));
        const places = foes.filter(e => !e.unitType);
        const lead = this.hardNearest(v.home, places);
        const guess = lead && h.foe[lead.owner] ? h.foe[lead.owner].power : 0;

        if (h.army === 'home') {
            // With nobody left to come (withoutTown), as many as there are.
            const enough = ai._lastStand ? 1 : Math.max(P.attackAt, h.mustered);
            const hunting = !places.length && !v.raid.length && army.length >= enough;
            if (!v.raid.length && !hunting) gather(army);
            const full = ai._lastStand || ai.resources.population >= MAX_POPULATION_CAP - 3;
            if (v.raid.length || !(army.length >= enough || full)) return;
            if (!places.length) { this.hardSearch(ai, v, army); return; }
            if (!full && v.power < guess * HARD_RULES.adviseAbove) return;
            go('strike');
            h.force = army.map(u => u.id);
        }

        const ids = new Set(h.force || []);
        let force = army.filter(u => ids.has(u.id));
        // Those trained since gather at home and follow in groups.
        const rest = army.filter(u => !ids.has(u.id));
        if (h.army === 'strike' && rest.length >= Math.max(5, Math.floor(P.attackAt / 3)) && !v.raid.length) { rest.forEach(u => ids.add(u.id)); h.force = [...ids]; force = army; }
        else if (!v.raid.length) gather(rest);
        if (!force.length) { go('home'); return; }

        const core = this.hardCore(force);
        const mine = force.filter(u => near(u, core, HARD_RULES.local));
        const theirs = v.known.filter(e => near(e, core, HARD_RULES.local) && this.isFighter(e));
        const towers = v.known.filter(e => e.type === 'tower' && !e.underConstruction && near(e, core, 26));
        const facing = this.hardStrength(theirs) + towers.length * 90;

        if (h.army === 'retreat' && ai._lastStand) go('strike');
        if (h.army === 'strike' && theirs.length && !ai._lastStand && this.hardStrength(mine) < facing * HARD_RULES.retreatBelow) {
            go('retreat');
            // Not again with so few.
            h.mustered = Math.min(60, Math.max(P.attackAt, Math.ceil(force.length * 1.3)));
        }
        if (h.army === 'retreat') {
            force.forEach(u => {
                if (near(u, rally, 20) || (u.isMoving && !u.isAttacking && u.targetX === rally.x && u.targetZ === rally.z)) return;
                if (this.mayOrder(ai, 'retreat')) this.hardWalk(u, rally.x, rally.z);
            });
            if (force.every(u => near(u, rally, 25)) || h.turn - h.since > 120) go('home');
            return;
        }

        // Forward. First the fighters at hand, then a worker within reach, then buildings:
        // what trains before what does not.
        if (!lead && !theirs.length) { this.hardSearch(ai, v, force); return; }
        const VALUE = { town_center: 30, barracks: 22, archery_range: 22, stable: 22, tower: 12, farm: -25, house: -15 };
        const prey = P.prey === 'workers' ? 45 : 24;
        const people = v.known.filter(e => e.type === 'worker' || e.unitType === 'support');
        let site = null, min = Infinity;
        for (const b of places) {
            if (lead && b.owner !== lead.owner) continue;
            const d = WarMath.hypot(b.x - core.x, b.z - core.z) - (VALUE[b.type] || 0);
            if (d < min) { min = d; site = b; }
        }
        // Close up before going in: the slow and the late are waited for, a while.
        const spread = force.filter(u => near(u, core, 30)).length / force.length;
        const outside = site && WarMath.hypot(site.x - core.x, site.z - core.z) > 60;
        if (outside && !theirs.length && spread < 0.7) {
            // One order to all of them: to where most of them are.
            for (const u of force) {
                if (!near(u, core, 12)) this.hardMarch(ai, u, core.x, core.z, 'close up');
                else if (!u.attackTarget && (u.isMoving || u.isAttacking) && this.mayOrder(ai, 'close up')) this.hardWalk(u, u.x, u.z);
            }
            return;
        }
        for (const u of force) {
            const t = u.attackTarget;
            if (u.isAttacking && t && t.health > 0 && this.isFighter(t) && near(u, t, 25)) continue;
            const target = this.hardNearest(u, theirs, 35) || this.hardNearest(u, people, prey) || site;
            if (target) this.hardOrder(ai, u, target);
        }
    }
});
