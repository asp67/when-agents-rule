// Rule-based AI for computer opponents.
//
// Design goals (rewrite):
//  - FAIR vs LLM players: the rule-based AI is fog-limited just like the models.
//    It only harvests resources it has DISCOVERED (vision), only attacks enemies
//    it can currently SEE (or remembered enemy buildings / always-visible wonders),
//    and must scout to find more. Age-ups and research run through the SAME timed
//    game systems the models/human use (no instant ages, no double-speed research).
//  - DEADLOCK-FREE: a single priority pass each think, every step gated by its own
//    affordability/availability check so nothing oscillates or spends into deficit.
//    Resources are never lost to a failed building placement (position is found
//    BEFORE spending). Workers never strand: they gather the most-needed known
//    resource, and a spare scout is sent out when something needed isn't discovered.
// A visibility test for ONE owner, built once for a BATCH of questions asked against a
// board that does not move while the batch runs (a single synchronous loop: every node
// on the map, every rival unit). The linear check scans every unit and building of the
// owner per question; discovery asks it for every node and every rival entity, several
// times a second, and it was 58% of the platform's headless CPU.
//
// Each eye (a unit or a finished building) is filed under every grid cell its sight
// disc can reach, padded by one unit so float rounding can never leave a cell out. A
// question then tests only the eyes filed under its own cell, with EXACTLY the original
// expression -- Math.hypot for AIManager.isVisibleTo, sqrt(dx*dx + dz*dz) for the
// harness's isPositionVisibleToAI -- and the same rules about dead units and
// construction sites, so every answer is bit-identical to the linear scan. Built per
// batch, never cached across one: nothing can move between build and use.
//
// `harness` selects isPositionVisibleToAI's rules: sqrt, dead units still count,
// construction sites skipped. Otherwise isVisibleTo's: hypot, the living only.
function buildVisionTest(game, ai, harness) {
    const CELL = 20, cells = new Map();
    const key = (cx, cz) => cx * 65536 + cz;
    const file = (x, z, r, eye) => {
        const x0 = Math.floor((x - r - 1) / CELL), x1 = Math.floor((x + r + 1) / CELL);
        const z0 = Math.floor((z - r - 1) / CELL), z1 = Math.floor((z + r + 1) / CELL);
        for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
            const k = key(cx, cz);
            const list = cells.get(k);
            if (list) list.push(eye); else cells.set(k, [eye]);
        }
    };
    for (const u of (ai && ai.units) || []) {
        if (!harness && u.health <= 0) continue;
        const r = game.unitVision(u);
        if (r > 0) file(u.x, u.z, r, { x: u.x, z: u.z, r });
        if (u.watch) for (const c of game.towerWatchCircles(u)) file(c.x, c.z, c.r, c);
    }
    for (const b of (ai && ai.buildings) || []) {
        if (harness ? b.underConstruction : b.health <= 0) continue;
        for (const c of game.buildingSightCircles(b)) file(c.x, c.z, c.r, c);
    }
    return (x, z) => {
        const list = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
        if (!list) return false;
        for (const e of list) {
            if (harness) {
                const dx = e.x - x, dz = e.z - z;
                if (Math.sqrt(dx * dx + dz * dz) <= e.r) return true;
            } else if (WarMath.hypot(e.x - x, e.z - z) <= e.r) return true;
        }
        return false;
    };
}

// Anchor tiers (review #7): the same brain in a few named styles, so a model can be
// measured against more than one fixed opponent. Every number the brain decides by is
// here; `standard` holds exactly the values it always had, so a standard seat plays
// bit for bit as before. The others differ ONLY in these numbers and in two switches:
// `pick` (what to train) and `prey` (what to attack). None sees more than any seat does:
// every choice still reads the same fog-limited knowledge.
//
// An anchor is a yardstick for ONE build of the rules. It is not contract-identical:
// a rules change can move any tier, so a result against one is keyed to the core hash
// it was played under, and the tiers are ordered by calibration (seat-swapped pairs,
// tools/anchor-calibration.cjs, docs/ANCHORS.md), never by what their names promise.
//
//   thinkMs      how often it decides (per seat; the brain's reaction time)
//   workers      worker target            farms      farm target
//   houses       house limit              militaryAt workers before soldiers are trained
//   attackAt     army size it commits     wonderArmy army size before it builds a Wonder
//   towers       tower count              towerStone stone in hand before a tower
//   reserve      once its army is attackAt strong, keeps the next age's cost untouched
//                by more soldiers and towers: an army first, then the age
//   pick         'ladder': every trainer, best unit of the age
//                'counter': only the building whose units beat what it has SEEN most of
//   prey         'nearest': the nearest target it knows of
//                'workers': the nearest enemy worker it can see, before anything else
const AI_PROFILES = Object.freeze({
    standard: Object.freeze({ thinkMs: 2000, workers: 14, farms: 4, houses: 6, militaryAt: 8, attackAt: 8, wonderArmy: 6, towers: 1, towerStone: 120, reserve: false, pick: 'ladder', prey: 'nearest' }),
    turtle:   Object.freeze({ thinkMs: 2000, workers: 18, farms: 6, houses: 6, militaryAt: 10, attackAt: 20, wonderArmy: 10, towers: 3, towerStone: 120, reserve: true, pick: 'ladder', prey: 'nearest' }),
    legion:   Object.freeze({ thinkMs: 2000, workers: 14, farms: 4, houses: 6, militaryAt: 8, attackAt: 12, wonderArmy: 8, towers: 1, towerStone: 120, reserve: false, pick: 'counter', prey: 'nearest' }),
    raider:   Object.freeze({ thinkMs: 1000, workers: 10, farms: 3, houses: 6, militaryAt: 5, attackAt: 4, wonderArmy: 6, towers: 0, towerStone: 120, reserve: false, pick: 'ladder', prey: 'workers' })
});
const AI_PROFILE_IDS = Object.keys(AI_PROFILES);

// How WELL a rule-based seat plays, apart from its style and from the map's own
// difficulty (DIFFICULTY_MODS): any level goes with any style. No level changes a rule,
// a price, a unit or what a seat sees, and none is given a resource.
//
// Easy, normal and hard play with a model's hands (asp67, 1 January 2027): BOT_HAND
// commands a turn, counted as a model's are. In a turn-based match their turn is the
// round's, one each, with everybody else's; in real time it is thinkMs. Before, the brain
// gave ten times the commands of a model and nothing limited it. Classic is not limited.
//
//   easy     the same brain with smaller numbers: slower to decide, a smaller economy
//            and an army of armyMax at most (EASY_KNOBS over its style's row). Small
//            numbers alone are not weaker where food is short: whoever wants less has
//            its army sooner. It does not strike first: its
//            army marches once the seat has been hit, for a rival's Wonder, or when
//            calmMs of game time have passed in peace
//   normal   what a new seat is offered: the same brain and the same row but for its pace
//            (NORMAL_KNOBS), and it looks for the food it lacks, has farms and a barracks
//            before a seventh worker when food is short, and keeps its farms worked
//   classic  the brain as it was before levels: its style's row itself, the same object. A
//            file without a level, a demoted model's seat and the campaign play it
//   hard     its own turn (js/ai-hard.js), steered by its style's row and HARD_KNOBS
const EASY_KNOBS = Object.freeze({
    standard: Object.freeze({ thinkMs: 6000, workers: 10, farms: 2, houses: 1, militaryAt: 10, attackAt: 3, armyMax: 3, calmMs: 3600000 }),
    turtle:   Object.freeze({ thinkMs: 6000, workers: 11, farms: 2, houses: 1, militaryAt: 11, attackAt: 3, armyMax: 3, calmMs: 3600000, towers: 1 }),
    legion:   Object.freeze({ thinkMs: 6000, workers: 10, farms: 2, houses: 1, militaryAt: 10, attackAt: 3, armyMax: 3, calmMs: 3600000 }),
    raider:   Object.freeze({ thinkMs: 5000, workers: 9, farms: 1, houses: 1, militaryAt: 9, attackAt: 2, armyMax: 2, calmMs: 3000000 })
});
// Two seconds at the normal speed of 2 between two turns in real time, a raider one: half
// the classic pace, and the same for hard, which decides better, not more often.
const NORMAL_KNOBS = Object.freeze({
    standard: Object.freeze({ thinkMs: 4000 }), turtle: Object.freeze({ thinkMs: 4000 }),
    legion:   Object.freeze({ thinkMs: 4000 }), raider: Object.freeze({ thinkMs: 2000 })
});
const HARD_KNOBS = Object.freeze({
    standard: Object.freeze({ thinkMs: 4000, workers: 40, farms: 18, houses: 18, militaryAt: 12, attackAt: 18, wonderArmy: 30 }),
    turtle:   Object.freeze({ thinkMs: 4000, workers: 46, farms: 20, houses: 18, militaryAt: 14, attackAt: 32, wonderArmy: 30, towers: 4 }),
    legion:   Object.freeze({ thinkMs: 4000, workers: 40, farms: 18, houses: 18, militaryAt: 12, attackAt: 24, wonderArmy: 30 }),
    raider:   Object.freeze({ thinkMs: 2000, workers: 32, farms: 15, houses: 18, militaryAt: 10, attackAt: 10, wonderArmy: 30, towers: 1 })
});
const AI_LEVEL_IDS = Object.freeze(['easy', 'normal', 'hard', 'classic']);
const AI_LEVEL_PROFILES = (() => {
    const over = knobs => Object.freeze(Object.fromEntries(AI_PROFILE_IDS.map(id =>
        [id, Object.freeze(Object.assign({}, AI_PROFILES[id], knobs[id]))])));
    return Object.freeze({ easy: over(EASY_KNOBS), normal: over(NORMAL_KNOBS), classic: AI_PROFILES, hard: over(HARD_KNOBS) });
})();
// The commands a limited seat may give in one turn: a model's
// OpenAIAIManager.MAX_COMMANDS_PER_TURN (held together by tests/bot-hand.test.cjs).
const BOT_HAND = 3;

// What beats what: the combat multiplier's hard counters (Game.combatMultiplier).
const COUNTER_OF = Object.freeze({ infantry: 'ranged', ranged: 'cavalry', cavalry: 'infantry' });

class AIManager {
    constructor(game) {
        this.game = game;
        this.aiPlayers = [];
        this.openAIControlled = new Set();
        this.rounds = false;   // a turn-based match is playing its rounds (setRounds)
    }

    static profileIds() { return AI_PROFILE_IDS.slice(); }
    static levelIds() { return AI_LEVEL_IDS.slice(); }
    // What the setup offers a seat nobody has chosen a level for.
    static offeredLevel() { return 'normal'; }
    // A known level, else the classic one: a seat from before levels existed, and a model's.
    static levelId(value) { return AI_LEVEL_IDS.includes(value) ? value : 'classic'; }
    profileOf(ai) {
        const rows = AI_LEVEL_PROFILES[AIManager.levelId(ai && ai.level)];
        return rows[ai && ai.profile] || rows.standard;
    }

    markAsOpenAIControlled(aiPlayerId) {
        this.openAIControlled.add(aiPlayerId);
    }

    // A new match: no seats yet, and nobody a model's. The mark was kept for the life of
    // the page, and seat ids are seeded, so on a seed played before a rule-based seat
    // could stand where a model had stood and never be played (b1263).
    resetSeats() {
        this.aiPlayers = [];
        this.rounds = false;
        this.openAIControlled.clear();
    }

    addAIPlayer(civilization, level = 'classic', profile = 'standard') {
        const resources = new ResourceManager();
        resources.food = 200;
        resources.wood = 200;
        resources.stone = 100;
        resources.gold = 50;
        const ai = {
            // Seeded, like unit ids: the same match gives its players the same ids. Keyed
            // to no seat, because the seat is assigned after this.
            id: (this.game && this.game.rand) ? WarRng.id('ai_', () => this.game.rand(null, 'player-id'))
                : 'ai_' + Math.random().toString(36).substr(2, 9), // rng-exempt: no game at all (fixtures, tools)
            civilization: civilization,
            // How well the brain plays this seat (AI_LEVEL_IDS).
            level: AIManager.levelId(level),
            // The anchor style this seat plays when the brain has it (AI_PROFILES).
            profile: AI_PROFILES[profile] ? profile : 'standard',
            // Its own think clock, born at zero with the seat: the brain's beat belongs
            // to the seat, so it neither leaks from the last match nor ties tiers
            // with different reaction times together.
            thinkTimer: 0,
            resources: resources,
            units: [],
            buildings: [],
            age: 'stone',
            state: 'economic',
            stateTimer: 0,
            buildQueue: [],
            attackTarget: null,
            lastThink: Date.now(),
            workerHarvestBonus: 1.0,
            trainSpeedBonus: 1.0,
            techCostMultiplier: 1.0,
            buildingHealthMultiplier: 1.0,
            pendingBuildings: [],
            researchedTechs: {},
            unlockedBuildings: {},
            unlockedUnits: {},
            currentResearch: null,
            currentAgeUpgrade: null,
            _knownResIdx: new Set(),       // fog: resource node indices discovered
            _knownEnemyBuildings: new Set()// fog: enemy buildings discovered (static, remembered)
        };
        this.aiPlayers.push(ai);
        return ai;
    }

    update(deltaTime) {
        // Discovery is throttled to 4 Hz. Per-frame it was O(players × nodes × units)
        // hypot checks (~100k/sec on easy maps) for no benefit: the rule-based brain
        // only THINKS every 2s and the LLMs every 1.5s+, so a 250ms discovery
        // latency is invisible to every consumer while cutting the cost ~15×.
        this.discoveryTimer = (this.discoveryTimer || 0) + deltaTime;
        if (this.discoveryTimer >= 250) {
            this.discoveryTimer -= 250;   // carry the remainder: cadence-proof
            this.aiPlayers.forEach(ai => {
                // Exploration bitmap for EVERY player (LLM ones too — their own
                // discovery runs only when they take a turn, which would miss the
                // ground their units sweep while marching between turns).
                if (this.game.markExploration) this.game.markExploration(ai);
                // First-contact memory (gates rival army/building counts).
                if (this.game.updateRivalContacts) this.game.updateRivalContacts(ai);
                if (this.openAIControlled.has(ai.id)) return;
                this.updateDiscovery(ai);
            });
            // The human is a viewer too (campaign): its contacts gate the
            // opponents footer the same way.
            if (this.game.updateRivalContacts && !this.game.spectatorMode && this.game.player) {
                this.game.updateRivalContacts(this.game.player);
            }
            // Who just laid eyes on whom. On the discovery beat rather than a beat of
            // its own: a sighting between two 250ms samples is a unit that moved less
            // than a third of its own vision radius, so nothing is missed that a finer
            // scan would have caught, and everything else here already runs at 4Hz.
            if (this.game.detectContacts) this.game.detectContacts();
        }

        this.advanceThink(deltaTime);
    }

    // Each seat's think clock, in seat order. Every clock runs, a model's seat too: one
    // demoted to the brain mid-match then thinks on its own beat from the moment it is
    // handed over, as it always has.
    advanceThink(deltaTime) {
        for (const ai of this.aiPlayers) {
            const every = this.profileOf(ai).thinkMs;
            ai.thinkTimer = (ai.thinkTimer || 0) + deltaTime;
            if (this.rounds && AIManager.limited(ai)) continue;   // its turn is the round's (roundTurn)
            if (ai.thinkTimer < every) continue;
            ai.thinkTimer -= every;   // carry the remainder: cadence-proof
            if (!this.openAIControlled.has(ai.id)) this.runTurn(ai);
        }
    }

    // ---- A turn as a model has it ---------------------------------------------
    static limited(ai) { return !!ai && ai.level != null && ai.level !== 'classic'; }
    // The seats whose turn a turn-based round asks for, in seat order.
    limitedSeats() { return this.aiPlayers.filter(ai => AIManager.limited(ai) && !this.openAIControlled.has(ai.id)); }

    // Are rounds being played? Told by OpenAIAIManager when they begin and when no model
    // is left to play them with; then the limited seats go by their own clock again.
    setRounds(on) {
        this.rounds = !!on;
        for (const ai of this.aiPlayers) if (AIManager.limited(ai)) ai.thinkTimer = 0;
    }

    // One limited seat's turn in a round, at the moment everybody's moves are played.
    roundTurn(ai) {
        const since = ai.thinkTimer || 0;
        ai.thinkTimer = 0;
        this.runTurn(ai, since);
    }

    // Opens the hand for a turn. `beats` is how many of the classic brain's thinks have
    // passed since the last one: whatever it counts in thinks (how long a scout has been
    // out, whether an army still gets closer) then takes the same time at every pace.
    openHand(ai, since) {
        if (!AIManager.limited(ai)) { ai._hand = null; ai._beats = 1; return; }
        const beat = (AI_PROFILES[ai.profile] || AI_PROFILES.standard).thinkMs;
        ai._hand = { given: [], upTo: BOT_HAND };
        ai._beats = Math.max(1, Math.round(since / beat));
        ai._turnMs = since;
    }

    // May this order still be given this turn? `what` names the command an order is part
    // of: three workers sent to wood are one command, as one assign_workers is for a model,
    // and so is an army sent to one target. Without a name it is a command of its own (a
    // unit trained, a building begun). Asked only for an order that is then carried out.
    mayOrder(ai, what = null) {
        const h = ai._hand;
        if (!h || (what && h.given.includes(what))) return true;
        if (h.given.length >= h.upTo) return false;
        h.given.push(what || 'one of ' + h.given.length);
        return true;
    }
    // The next part of the turn may use this many more commands, at most what is left.
    handFor(ai, n) { if (ai._hand) ai._hand.upTo = Math.min(BOT_HAND, ai._hand.given.length + n); }

    think() {
        this.aiPlayers.forEach(ai => {
            if (this.openAIControlled.has(ai.id)) return;
            this.runTurn(ai);
        });
    }

    // ---- Fog of war (same vision ranges the models/human use) -----------------
    isVisibleTo(ai, x, z) {
        for (const u of ai.units) {
            if (u.health <= 0) continue;
            const range = this.game.unitVision(u); // cavalry sees 50% farther
            if (WarMath.hypot(u.x - x, u.z - z) <= range) return true;
            if (u.watch) for (const c of this.game.towerWatchCircles(u)) if (WarMath.hypot(c.x - x, c.z - z) <= c.r) return true;
        }
        for (const b of ai.buildings) {
            if (b.health <= 0) continue;
            // None while under construction; a trebuchet's tower watch included (b1110).
            for (const c of this.game.buildingSightCircles(b))
                if (WarMath.hypot(c.x - x, c.z - z) <= c.r) return true;
        }
        return false;
    }

    updateDiscovery(ai) {
        if (!ai._knownResIdx) ai._knownResIdx = new Set();
        if (!ai._knownEnemyBuildings) ai._knownEnemyBuildings = new Set();
        const res = (this.game.terrain && this.game.terrain.resources) || [];
        const see = buildVisionTest(this.game, ai);   // one batch: nothing moves inside it
        for (let i = 0; i < res.length; i++) {
            if (ai._knownResIdx.has(i)) continue;
            const r = res[i];
            if (see(r.x, r.z)) ai._knownResIdx.add(i);
        }
        // Remember enemy buildings once seen (buildings are static).
        for (const other of this.enemyOwners(ai)) {
            for (const b of other.buildings) {
                if (b.health <= 0) { ai._knownEnemyBuildings.delete(b); continue; }
                if ((typeof Game !== 'undefined' && Game.hiddenSite && Game.hiddenSite(b))) continue;   // an unstarted trebuchet site (b1110)
                if (!ai._knownEnemyBuildings.has(b) && see(b.x, b.z)) {
                    ai._knownEnemyBuildings.add(b);
                }
            }
        }
    }

    enemyOwners(ai) {
        const owners = [];
        if (this.game.player) owners.push(this.game.player);
        this.aiPlayers.forEach(o => { if (o !== ai) owners.push(o); });
        return owners;
    }

    // ---- Per-turn priority brain ---------------------------------------------
    runTurn(ai, since = this.profileOf(ai).thinkMs) {
        this.openHand(ai, since);
        if (ai.level === 'hard') { this.runHardTurn(ai); return; }   // js/ai-hard.js
        const P = this.profileOf(ai), hand = ai._hand;
        const r = ai.resources;
        const workers = ai.units.filter(u => u.type === 'worker');
        // Support units (priests) are medics, not fighters — commandArmy must not
        // march them into battle (matters for demoted LLM players who own some).
        const military = ai.units.filter(u => u.type !== 'worker' && u.unitType !== 'support');
        const popFree = Math.max(0, r.maxPopulation - r.population);
        const enemyWonder = this.knownEnemyWonder(ai);

        // With three commands a turn the order decides what is given at all: the army's
        // orders, a scout for what it lacks and the workers' come first, one command each,
        // and the rest buys. Unlimited, everything below is done every time.
        const atWar = () => { if (!P.calmMs || enemyWonder || !this.atPeace(ai, P)) this.commandArmy(ai, military, enemyWonder); };
        let looked = false;
        if (hand) {
            this.handFor(ai, 1); atWar();
            if (!this.hasTown(ai)) { this.handFor(ai, BOT_HAND); this.withoutTown(ai); return; }
            ai._lastStand = false;
            looked = !this.findKnownResource(ai, ai.buildings[0] || { x: 0, z: 0 }, this.neededResourceType(ai));
            if (looked) { this.handFor(ai, 1); this.exploreMap(ai); }
            this.handFor(ai, 1);
        }

        // Keep the workforce productive: free finished scouts, put idle workers on
        // the most-needed resource, and break single-resource starvation deadlocks.
        this.manageWorkers(ai);
        this.handFor(ai, BOT_HAND);

        // 1) POPULATION: don't choke. Build a house when nearly capped (and below
        //    the hard cap), so workers/military can keep being trained.
        if (popFree <= 2 && r.maxPopulation < MAX_POPULATION_CAP &&
            ai.buildings.filter(b => b.type === 'house').length < P.houses) {
            this.buildStructure(ai, 'house');
        }

        // 2) ECONOMY: grow the worker base toward a target while there is pop room.
        // With little food, Normal stops at six until it has two farms and a barracks:
        // one more worker at a time ate every load, and nothing else was ever built.
        const holds = ai.level === 'normal' && workers.length >= 6 && r.food < 150 &&
            (ai.buildings.filter(b => b.type === 'farm').length < Math.min(2, P.farms) || !ai.buildings.some(b => b.type === 'barracks'));
        if (workers.length < P.workers && popFree > 0 && !holds) {
            const tc = ai.buildings.find(b => b.type === 'town_center' && !b.underConstruction && !b.isProducing);
            if (tc) this.trainUnit(ai, 'worker', tc);
        }

        // 3) FOOD SECURITY: a couple of farms once the base is going, so food never
        //    dries up (farms regenerate and their builder becomes the farmer).
        const farmsNow = ai.level === 'normal' && !ai.buildings.some(b => b.type === 'barracks') ? Math.min(2, P.farms) : P.farms;
        if (workers.length >= 5 && ai.buildings.filter(b => b.type === 'farm').length < farmsNow) {
            this.buildStructure(ai, 'farm');
        }

        // 4) RESEARCH HOSTS: the buildings techs are researched AT. Before research,
        //    so a host finished this tick is available to it immediately.
        this.ensureResearchBuildings(ai);

        // 5) RESEARCH: start one affordable tech (the GAME advances + completes it).
        this.maybeStartResearch(ai);

        // 6) ADVANCE AGE: when affordable and the economy can support it (the GAME
        //    runs the timed upgrade — no instant ages).
        this.maybeAdvanceAge(ai, workers.length);

        // 7) MILITARY BUILDINGS: a barracks first; stable/archery once unlocked.
        this.ensureMilitaryBuildings(ai);

        // 8) TRAIN MILITARY once the economy is on its feet (or immediately if a
        //    rival Wonder must be answered).
        // An army limit counts those in training too, or every building adds one to it.
        const drilling = b => b.isProducing && b.type !== 'town_center' && (getUnitDefFor(ai.civilization, b.productionType) || {}).type !== 'support';
        const wanted = P.armyMax && !enemyWonder ? P.armyMax - military.length - ai.buildings.filter(drilling).length : Infinity;
        if (popFree > 0 && wanted > 0 && (workers.length >= P.militaryAt || enemyWonder)) {
            this.trainMilitary(ai, wanted);
        }

        // 8) WONDER: in the Iron age with a real army and the resources, build it.
        if (ai.age === 'iron' && military.length >= P.wonderArmy) this.maybeBuildWonder(ai);

        // 9) COMMAND THE ARMY: rush a rival Wonder, attack visible enemies, or push
        //    scouts/forces into the dark to find them.
        if (!hand) atWar();

        // 10) Keep revealing the map (esp. when a needed resource isn't discovered).
        if (!looked) this.exploreMap(ai);
    }

    // Has nobody touched this seat yet, and is the match still young (calmMs)? The game
    // notes the first hit as it lands (Game.recordBattleDamage): asked of the living, a
    // first blow that killed left no trace.
    atPeace(ai, P) {
        ai._calmMs = (ai._calmMs || 0) + (ai._turnMs || P.thinkMs);
        return !ai._provoked && ai._calmMs < P.calmMs;
    }

    // ---- Workers / resources (fog-limited) -----------------------------------
    neededResourceType(ai) {
        const r = ai.resources;
        if (r.food < 200) return 'food'; // food gates workers, age-ups and military
        const stock = { food: r.food, wood: r.wood, gold: r.gold, stone: r.stone };
        let best = 'wood', bestVal = Infinity;
        for (const t of ['food', 'wood', 'gold', 'stone']) {
            if (stock[t] < bestVal) { bestVal = stock[t]; best = t; }
        }
        return best;
    }

    // Nearest DISCOVERED node (optionally of a type) with anything left.
    findKnownResource(ai, unit, type) {
        const res = (this.game.terrain && this.game.terrain.resources) || [];
        let nearest = null, minDist = Infinity;
        ai._knownResIdx.forEach(idx => {
            const r = res[idx];
            if (!r || r.amount <= 0) return;
            if (type && r.type !== type) return;
            const d = WarMath.hypot(r.x - unit.x, r.z - unit.z);
            if (d < minDist) { minDist = d; nearest = r; }
        });
        return nearest;
    }

    // Send a worker to harvest a specific node (mirrors the game's own redirect:
    // clears any in-progress harvest/carry so the move-then-harvest cycle restarts).
    sendWorkerToResource(worker, node) {
        worker.task = 'harvesting';
        worker.harvestTarget = node;
        worker.isHarvesting = false;
        worker.carryingResource = false;
        worker.harvestAmount = 0;
        worker.isMoving = true;
        worker.targetX = node.x + (this.game.rand(worker, 'node-spot') - 0.5) * 2;
        worker.targetZ = node.z + (this.game.rand(worker, 'node-spot') - 0.5) * 2;
    }

    // Keep the workforce productive every think:
    //  (a) free workers whose scouting leg is over so they rejoin the economy,
    //  (b) put genuinely idle workers on the most-needed discovered resource,
    //  (c) break single-resource starvation by rebalancing busy harvesters.
    manageWorkers(ai) {
        // (a) Without this, a worker once sent to explore keeps the 'scouting' task
        //     forever (it's excluded from harvesting) and never works again.
        ai.units.forEach(w => {
            if (w.type !== 'worker' || w.task !== 'scouting') return;
            w._scoutTicks = (w._scoutTicks || 0) + (ai._beats || 1);
            if (!w.isMoving || w._scoutTicks > 6) { w.task = null; w._scoutTicks = 0; }
        });
        this.assignWorkersToHarvest(ai);
        this.rebalanceWorkers(ai);
        if (ai.level === 'normal') this.staffFarm(ai);
    }

    // A farm feeds only while someone works it, and its builder may have gone back to its
    // node: every free farm gets the nearest worker with empty hands. One command, as a
    // model's assign_workers to "farm" is.
    staffFarm(ai) {
        for (const farm of ai.buildings) {
            if (farm.type !== 'farm' || farm.underConstruction || !(farm.health > 0) || this.game.farmFarmer(farm)) continue;
            let hand = null, near = Infinity;
            for (const u of ai.units) {
                if (u.type !== 'worker' || u.farmRef || u.isBuilding || u.carryingResource || u.task === 'building') continue;
                const d = WarMath.hypot(u.x - farm.x, u.z - farm.z);
                if (d < near) { near = d; hand = u; }
            }
            if (!hand || !this.mayOrder(ai, 'workers to farm')) return;
            hand.isHarvesting = false; hand.harvestTarget = null; hand.harvestAmount = 0;
            farm.assignedWorker = hand; hand.farmRef = farm; hand.task = 'farm_work';
            hand.isMoving = true; hand.targetX = farm.x; hand.targetZ = farm.z;
        }
    }

    assignWorkersToHarvest(ai) {
        const idleWorkers = ai.units.filter(w => w.type === 'worker' &&
            !w.isMoving && !w.isHarvesting && !w.carryingResource && !w.isBuilding &&
            w.task !== 'building' && w.task !== 'farm_work' && w.task !== 'scouting');
        if (!idleWorkers.length) return;
        const wantType = this.neededResourceType(ai);
        idleWorkers.forEach(worker => {
            // Prefer the needed type among DISCOVERED nodes; fall back to any known
            // node. If nothing is discovered yet, the worker waits — exploreMap will
            // scout to reveal resources (fair: the models face the same fog).
            const target = this.findKnownResource(ai, worker, wantType) || this.findKnownResource(ai, worker, null);
            if (!target || !this.mayOrder(ai, 'workers to ' + target.type)) return;
            this.sendWorkerToResource(worker, target);
        });
    }

    // Deadlock breaker: if we're critically short of a resource that has a known
    // node but too few (or no) workers on it, pull ONE worker off a well-stocked
    // resource and send it there. One move per think keeps it stable, never thrashy; a seat
    // with fewer turns moves as many as it is short of, in one command.
    // This is what stops a base from starving on food (and so being unable to train,
    // research or build) while every worker mines a huge wood/stone node.
    rebalanceWorkers(ai) {
        const r = ai.resources;
        const types = ['food', 'wood', 'stone', 'gold'];
        const threshold = { food: 150, wood: 120, stone: 60, gold: 60 };
        const minWhenShort = ai.level === 'normal' ? { food: ai.buildings.filter(b => b.type === 'farm' && b.assignedWorker).length < 2 ? 5 : 2, wood: 5, stone: 1, gold: 1 } : { food: 2, wood: 2, stone: 1, gold: 1 };

        // Group active harvesters by the resource they're gathering.
        const byType = { food: [], wood: [], stone: [], gold: [] };
        ai.units.forEach(w => {
            if (w.type !== 'worker') return;
            if (w.task !== 'harvesting' && w.task !== 'carrying') return;
            if (w.isBuilding || w.farmRef) return;
            const t = w.harvestTarget && w.harvestTarget.type;
            if (byType[t]) byType[t].push(w);
        });

        for (const t of types) {
            if (r[t] >= threshold[t]) continue;            // not short
            if (byType[t].length >= minWhenShort[t]) continue; // already staffed enough
            const center = ai.buildings[0] || { x: 0, z: 0 };
            if (!this.findKnownResource(ai, center, t)) continue; // exploreMap will scout it
            // Donor: the type with the most harvesters that is itself NOT short and can
            // spare one (stays at/above its own minimum).
            let donorType = null, donorCount = 0;
            for (const dt of types) {
                if (dt === t || r[dt] < threshold[dt]) continue;
                if (byType[dt].length > donorCount && byType[dt].length > (ai.level === 'normal' ? 1 : minWhenShort[dt])) {
                    donorCount = byType[dt].length; donorType = dt;
                }
            }
            if (!donorType) continue;
            // Prefer a donor not currently hauling goods (don't waste a trip).
            const pool = byType[donorType], keep = ai.level === 'normal' ? 1 : minWhenShort[donorType];
            const most = ai._hand ? Math.min(ai._beats, minWhenShort[t] - byType[t].length, pool.length - keep) : 1;
            let moved = 0;
            while (moved < most) {
                const donor = pool.find(w => !w.carryingResource) || pool[pool.length - 1];
                const node = donor && this.findKnownResource(ai, donor, t);
                if (!node || !this.mayOrder(ai, 'workers to ' + t)) break;
                this.sendWorkerToResource(donor, node);
                pool.splice(pool.indexOf(donor), 1);
                moved++;
            }
            if (moved) return; // one reassignment per think
        }
    }

    // Send ONE spare unit to scout an unexplored frontier so resources/enemies get
    // revealed. More eager when a NEEDED resource type is still undiscovered (so the
    // economy isn't stuck). Prefers idle military, then a genuinely idle worker.
    exploreMap(ai) {
        const want = this.neededResourceType(ai);
        const haveWanted = !!this.findKnownResource(ai, ai.buildings[0] || { x: 0, z: 0 }, want);
        const interval = haveWanted ? 8 : 2; // scout urgently if we can't find what we need
        ai._exploreTimer = (ai._exploreTimer || 0) + (ai._beats || 1);
        if (ai._exploreTimer < interval) return;

        const idleMilitary = ai.units.find(u => u.type !== 'worker' && u.unitType !== 'support' &&
            !u.isAttacking && !u.attackTarget && !u.attackMove && !u.isMoving);
        const idleWorker = ai.units.find(u => u.type === 'worker' &&
            !u.isMoving && !u.isHarvesting && !u.carryingResource && !u.isBuilding &&
            !u.farmRef && u.task !== 'building' && u.task !== 'farm_work');
        let scout = idleMilitary || idleWorker, borrowed = false;
        // Normal does not wait for an idle hand when the resource it lacks is nowhere in
        // sight: one worker leaves its node to look, one at a time.
        if (!scout && !haveWanted && ai.level === 'normal' && !ai.units.some(u => u.task === 'scouting')) {
            scout = ai.units.find(u => u.type === 'worker' && u.task === 'harvesting' && !u.carryingResource && !u.isBuilding && !u.farmRef);
            borrowed = !!scout;
        }
        if (!scout || !this.mayOrder(ai)) return;
        if (borrowed) { scout.isHarvesting = false; scout.harvestTarget = null; scout.harvestAmount = 0; }

        ai._exploreTimer = 0;
        const half = (this.game.terrain ? this.game.terrain.size : 800) / 2 - 40;
        // Head for the least-explored map tile (the same 7×7 summary the LLMs
        // see) with jitter so successive scouts spread within the ~114-unit
        // tile — controller-type parity. Golden-angle fan-out remains as the
        // fallback when no exploration data exists yet or the whole map is known.
        const sec = this.game.leastExploredSection ? this.game.leastExploredSection(ai) : null;
        let tx, tz;
        if (sec && sec.pct < 100) {
            tx = sec.x + (this.game.rand(ai, 'scout') - 0.5) * 100;
            tz = sec.z + (this.game.rand(ai, 'scout') - 0.5) * 100;
        } else {
            ai._scoutAngle = (ai._scoutAngle == null) ? this.game.rand(ai, 'scout') * Math.PI * 2 : ai._scoutAngle + 2.399963;
            ai._scoutRadius = Math.min(half, (ai._scoutRadius || 60) + 40);
            const c = ai.buildings[0] || { x: 0, z: 0 };
            tx = c.x + WarMath.cos(ai._scoutAngle) * ai._scoutRadius;
            tz = c.z + WarMath.sin(ai._scoutAngle) * ai._scoutRadius;
        }
        scout.task = scout.type === 'worker' ? 'scouting' : null;
        scout.isMoving = true;
        scout.targetX = Math.max(-half, Math.min(half, tx));
        scout.targetZ = Math.max(-half, Math.min(half, tz));
    }

    // ---- Research (delegated to the game's timed system) ----------------------
    // Every tech this seat may start now, price aside.
    availableTechs(ai) {
        const civ = getCivilization(ai.civilization);
        const techs = civ.techTree || {};
        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        const curAge = ageOrder.indexOf(ai.age);

        return Object.keys(techs).filter(id => {
            const tech = techs[id];
            if (ai.researchedTechs[id]) return false;
            // The rule-based seat builds no trebuchets, so it does not pay for the
            // tech that unlocks them (b1110); unlock techs are otherwise bought first.
            if (id === 'siege_engineering') return false;
            if (tech.requiredAge && ageOrder.indexOf(tech.requiredAge) > curAge) return false;
            if (tech.requires && tech.requires.some(req => !ai.researchedTechs[req])) return false;
            // Generic host check: the tech's researchAt building must stand
            // finished — covers town_center, academy AND temple research.
            const at = tech.researchAt || 'town_center';
            return ai.buildings.some(b => b.type === at && !b.underConstruction);
        });
    }

    techCost(ai, tech) {
        const mult = ai.techCostMultiplier || 1;
        return {
            food: Math.floor((tech.cost.food || 0) * mult),
            wood: Math.floor((tech.cost.wood || 0) * mult),
            stone: Math.floor((tech.cost.stone || 0) * mult),
            gold: Math.floor((tech.cost.gold || 0) * mult)
        };
    }

    startResearch(ai, id, tech) {
        this.spend(ai, this.techCost(ai, tech));
        ai.currentResearch = { techId: id, progress: 0, duration: tech.researchTime || 15000 };
    }

    maybeStartResearch(ai) {
        if (ai.currentResearch) return; // the game advances/completes it
        const techs = getCivilization(ai.civilization).techTree || {};
        const available = this.availableTechs(ai);
        // Unlock techs first (they open new buildings/units), then the rest.
        available.sort((a, b) => (techs[b].unlocks ? 1 : 0) - (techs[a].unlocks ? 1 : 0));

        // Normal: what feeds it and what defends it first, whatever order the civilization lists.
        if (ai.level === 'normal') {
            const FIRST = ['farm', 'house', 'barracks'], at = id => (FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length);
            available.sort((a, b) => at(a) - at(b));
            // And it saves for them: nothing else is bought while one of them waits.
            const next = available.find(id => FIRST.includes(id));
            if (next) available.splice(0, available.length, next);
        }
        for (const id of available) {
            // Normal buys no improvement before its barracks: the wood is for that.
            if (ai.level === 'normal' && !techs[id].unlocks && !ai.buildings.some(b => b.type === 'barracks')) continue;
            if (!this.canAfford(ai, this.techCost(ai, techs[id])) || !this.mayOrder(ai)) continue;
            this.startResearch(ai, id, techs[id]);
            return; // one research at a time
        }
    }

    // ---- Age advancement (delegated to the game's timed system) ---------------
    maybeAdvanceAge(ai, workerCount) {
        if (ai.currentAgeUpgrade) return;
        const next = this.getNextAge(ai.age);
        if (!next) return;
        // Don't bankrupt the economy advancing — keep a worker base going first.
        if (workerCount < 6) return;
        // Shared cost table (civilizations.js) — identical for every player type.
        const cost = AGE_COSTS[next];
        if (!cost || !this.canAfford(ai, cost) || !this.mayOrder(ai)) return;
        this.spend(ai, cost);
        ai.currentAgeUpgrade = { targetAge: next, progress: 0, duration: 30000 };
    }


    // Research hosts. maybeStartResearch only offers a tech whose researchAt building
    // stands finished, and this player only ever built houses, farms and military — so
    // every tech hosted anywhere else was unreachable for the whole match. Between a
    // third and half of each civ's tree, depending on the civ, including iron_working and
    // the armour upgrades. It even researched the ACADEMY unlock (that one is hosted at
    // the Town Center, and unlock techs sort first) and then never built the thing it had
    // just paid to unlock.
    //
    // Gated in the caller, like stable and archery_range above: buildStructure checks
    // cost and spacing but not requiresTech or requiredAge, so asking here is what keeps
    // this player inside the same rules a model plays by.
    ensureResearchBuildings(ai) {
        // Declared here, not borrowed: ageOrder is a local inside maybeStartResearch,
        // so referencing it from another method throws at RUN time and passes a syntax
        // check clean.
        const has = (type) => ai.buildings.some(b => b.type === type);
        // The gates themselves are buildStructure's since b1271 (mayBuild); asked here
        // too, so the academy is not passed over for a temple it may not build yet.
        const canBuild = (type) => {
            const def = (typeof getBuildingDef === 'function') ? getBuildingDef(type) : null;
            return !!def && !has(type) && this.mayBuild(ai, def);
        };
        // The academy first: it hosts far more techs than the temple, and the unlock is
        // already researched by the time it becomes legal.
        if (canBuild('academy')) { this.buildStructure(ai, 'academy'); return; }
        // The temple hosts one tech per civ and trains priests, so it also puts healers
        // on the field — a real gain, and the reason it comes second rather than never.
        if (canBuild('temple')) this.buildStructure(ai, 'temple');
    }
    // ---- Military buildings + training ---------------------------------------
    ensureMilitaryBuildings(ai) {
        const has = (type) => ai.buildings.some(b => b.type === type);
        if (!has('barracks')) { this.buildStructure(ai, 'barracks'); return; }
        if (ai.researchedTechs['horseback'] && !has('stable')) { this.buildStructure(ai, 'stable'); return; }
        if (ai.researchedTechs['longbow'] && !has('archery_range')) { this.buildStructure(ai, 'archery_range'); return; }
        // Defensive towers once we have stone to spare (standard: one).
        const P = this.profileOf(ai);
        if (ai.buildings.filter(b => b.type === 'tower').length < P.towers && ai.resources.stone >= P.towerStone
            && (!P.reserve || this.spareFor(ai, getBuildingDef('tower').cost))) this.buildStructure(ai, 'tower');
    }

    // A profile with `reserve` saves for the next age: soldiers and towers may only
    // spend what lies above that age's price. Nothing is held back while an upgrade
    // runs, in the last age, before the worker base an age-up waits for anyway, or
    // before its army is the size it attacks with -- saving from the first soldier on
    // left a turtle with no army at all, waiting on stone it never gathered.
    spareFor(ai, cost) {
        const next = this.getNextAge(ai.age), age = next && AGE_COSTS[next];
        if (!age || ai.currentAgeUpgrade) return true;
        if (ai.units.filter(u => u.type === 'worker').length < 6) return true;
        if (ai.units.filter(u => u.type !== 'worker' && u.unitType !== 'support').length < this.profileOf(ai).attackAt) return true;
        const r = ai.resources;
        return ['food', 'wood', 'stone', 'gold'].every(k => r[k] - (cost[k] || 0) >= (age[k] || 0));
    }

    trainMilitary(ai, most = Infinity) {
        const P = this.profileOf(ai);
        let trainers = ai.buildings.filter(b => b.canTrain && b.type !== 'town_center' &&
            !b.underConstruction && !b.isProducing);
        // Counter-pick: the class that beats what this seat has seen most of, from the
        // buildings that train it. Until it has seen an army, or has no such building,
        // it trains like everyone else.
        if (P.pick === 'counter') {
            const want = this.counterClass(ai);
            const fit = want && trainers.filter(b => this.classOfTrainer(ai, b) === want);
            if (fit && fit.length) trainers = fit;
        }
        trainers.forEach(building => {
            const unitType = most > 0 && this.getUnitToTrain(ai, building);
            if (!unitType) return;
            if (P.reserve) {
                const def = getUnitDefFor(ai.civilization, unitType);
                if (def && def.cost && !this.spareFor(ai, def.cost)) return;
            }
            if (this.trainUnit(ai, unitType, building)) most--;
        });
    }

    // The combat class a building would train now (infantry, ranged, cavalry...).
    classOfTrainer(ai, building) {
        const unitType = this.getUnitToTrain(ai, building);
        const def = unitType && getUnitDefFor(ai.civilization, unitType);
        return def ? def.type : null;
    }

    // What beats the enemy army this seat knows of. Read from visibleEnemyTargets only
    // -- the same fog-limited sight every other choice uses -- and remembered from the
    // last time it saw an army, the way a player remembers what came at them.
    counterClass(ai) {
        const seen = { infantry: 0, ranged: 0, cavalry: 0 };
        let any = false;
        for (const e of this.visibleEnemyTargets(ai)) {
            if (e.unitType in seen) { seen[e.unitType]++; any = true; }
        }
        if (any) ai._seenArmy = seen;
        const mix = ai._seenArmy;
        if (!mix) return null;
        let most = null;
        for (const k of ['infantry', 'ranged', 'cavalry']) if (mix[k] > 0 && (!most || mix[k] > mix[most])) most = k;
        return most ? COUNTER_OF[most] : null;
    }

    getUnitToTrain(ai, building) {
        // Preferred picks per age, best first — but only what THIS building
        // actually offers (civ exclusions and uniques reshape the list: Egypt's
        // stable fields chariots, not generic cavalry). If nothing from the
        // ladder is offered, take the building's last option — uniques append
        // after the standard tiers, so that is the most advanced one.
        const ladders = {
            barracks: ai.age === 'iron' ? ['champion', 'warrior', 'militia'] : (ai.age === 'bronze' ? ['warrior', 'militia'] : ['militia']),
            archery_range: ai.age === 'iron' ? ['elite_archer', 'crossbowman', 'archer'] : ['archer'],
            stable: ai.age === 'iron' ? ['heavy_cavalry', 'cavalry', 'scout_cavalry'] : (ai.age === 'bronze' ? ['cavalry', 'scout_cavalry'] : ['scout_cavalry'])
        };
        const ladder = ladders[building.type];
        if (!ladder) return null;
        // Not what still needs its own research (b1060).
        const opts = (building.trainOptions || []).filter(id => typeof unitTechMissing !== 'function' || !unitTechMissing(ai, id));
        let pick = ladder.find(id => opts.includes(id)) || (opts.length ? opts[opts.length - 1] : null);
        // A civilization's own unit wins over the ladder's shared pick when it belongs to
        // at least the same age (b1056). The ladder names shared units only, so Greece
        // never trained a hoplite or a phalanx, Yamato never a samurai, and Egypt's stable
        // chose the scout over its chariot -- the anchors played every civ as if it had
        // none of its own units. Of several, the most advanced. Units that replace a
        // shared id (Persia's archer, cavalry, Kataphrakt) are already on the ladder.
        const civ = typeof getCivilization === 'function' ? getCivilization(ai.civilization) : null;
        const shared = typeof UNIT_DEFS !== 'undefined' ? UNIT_DEFS : {};
        // A scout is not a soldier: the Maya's spotter would otherwise fill the barracks.
        const ownIds = new Set(((civ && civ.uniqueUnits) || []).filter(u => u.role !== 'scout').map(u => u.id).filter(id => !shared[id]));
        const TIER = { stone: 0, neolithic: 1, bronze: 2, iron: 3 };
        const tierOf = id => { const d = getUnitDefFor(ai.civilization, id); return (d && TIER[d.tier]) || 0; };
        let own = null;
        for (const id of opts) if (ownIds.has(id) && (own === null || tierOf(id) > tierOf(own))) own = id;
        // Only when it can be paid now: the uniques want stone and gold the shared line
        // does not, and a barracks waiting for a hoplite would train nothing meanwhile.
        const ownDef = own !== null ? getUnitDefFor(ai.civilization, own) : null;
        if (ownDef && ownDef.cost && this.canAfford(ai, ownDef.cost) &&
            (pick === null || tierOf(own) >= tierOf(pick))) pick = own;
        return pick;
    }

    // ---- Combat (fog-limited targeting) --------------------------------------
    knownEnemyWonder(ai) {
        // Wonders are always visible to everyone (existential threat).
        for (const other of this.enemyOwners(ai)) {
            const w = other.buildings.find(b => b.isWonder && b.health > 0);
            if (w) return w;
        }
        return null;
    }

    // Targets the AI is allowed to act on: visible enemy units, remembered enemy
    // buildings (still alive), and any enemy wonder (always visible).
    visibleEnemyTargets(ai) {
        const out = new Set(), see = buildVisionTest(this.game, ai);
        for (const other of this.enemyOwners(ai)) {
            other.units.forEach(u => { if (u.health > 0 && see(u.x, u.z)) out.add(u); });
            other.buildings.forEach(b => { if (b.health > 0 && b.isWonder) out.add(b); });
        }
        ai._knownEnemyBuildings.forEach(b => { if (b && b.health > 0) out.add(b); else ai._knownEnemyBuildings.delete(b); });
        return [...out];
    }

    commandArmy(ai, military, enemyWonder) {
        if (!military.length) return;
        // Only commit the army when it's a real force, unless a Wonder must be razed.
        const P = this.profileOf(ai);
        const ready = military.length >= P.attackAt || ((enemyWonder || ai._lastStand) && military.length >= 1);
        if (!ready) return;

        const origin = military[0];
        // A rival Wonder outranks everything.
        let target = enemyWonder;
        if (!target) {
            const known = this.visibleEnemyTargets(ai);
            // A raider goes for the economy: the nearest worker it can see, if any.
            const prey = P.prey === 'workers' ? known.filter(e => e.type === 'worker') : [];
            let minD = Infinity;
            for (const e of (prey.length ? prey : known)) {
                const d = this.distance(origin, e);
                if (d < minD) { minD = d; target = e; }
            }
        }

        if (target) {
            if (military.some(u => !(u.isAttacking && u.attackTarget === target)) && !this.mayOrder(ai, 'army')) return;
            military.forEach(unit => {
                // Already on it: leave the unit alone. Re-issuing the same order every
                // 2 s think reset attackTimer mid-swing and re-aimed units already in
                // melee at the target's centre, which cost the rule-based army about a
                // fifth of its damage in a measured 10v10 -- a self-handicap for the
                // baseline every model is compared against, and for Campaign.
                if (unit.isAttacking && unit.attackTarget === target) return;
                this.game.clearRetaliation(unit); // explicit order overrides the reflex
                unit.isAttacking = true;
                unit.attackTarget = target;
                unit.attackMove = { x: target.x, z: target.z };
                unit.attackTimer = 0;
                unit.isMoving = true;
                unit.targetX = target.x;
                unit.targetZ = target.z;
            });
            // Priests escort the assault as healers (never engage) — same as the
            // human and LLM attack paths.
            this.game.escortSupportUnits(ai.units, target.x, target.z);
        } else {
            // No enemy discovered yet: march the army outward (attack-move) to find
            // one, engaging anything it meets — fair, same as a model that must scout.
            // Commit to ONE destination per leg: only pick a new heading once the army
            // has reached its current target (or has been stuck on it too long). Re-
            // rolling the angle every think made the whole army pivot in unison without
            // ever arriving — covering no ground.
            const half = (this.game.terrain ? this.game.terrain.size : 800) / 2 - 60;
            const base = ai.buildings[0] || origin;
            // Army centroid, to tell when this leg is done.
            let cx = 0, cz = 0;
            military.forEach(u => { cx += u.x; cz += u.z; });
            cx /= military.length; cz /= military.length;

            // Stuck means no longer getting closer, not slow. It used to mean 12 thinks
            // (24 s) on the leg, and an army walks about 85 units in that time, so no
            // leg longer than that was ever finished: the army turned round short of
            // every far target, milled within ~120 units of home, and two rule-based
            // seats played 45 minutes without meeting. Now a leg is given up only
            // after ~6 thinks in which the army got no closer than it had already been.
            const left = ai._armyScoutTarget ? this.distance({ x: cx, z: cz }, ai._armyScoutTarget) : Infinity;
            if (left < (ai._armyScoutBest == null ? Infinity : ai._armyScoutBest) - 5) {
                ai._armyScoutBest = left;
                ai._armyScoutTicks = 0;
            } else {
                ai._armyScoutTicks = (ai._armyScoutTicks || 0) + (ai._beats || 1);
            }
            const arrived = ai._armyScoutTarget && left < 25;
            const stuck = ai._armyScoutTicks > 6;

            let newLeg = false;
            if (!ai._armyScoutTarget || arrived || stuck) {
                // A tile given up on is not chosen again: unexplored because it cannot
                // be walked to (water, a corner), it would stay the least explored and
                // hold the army against it for the rest of the match.
                if (stuck && !arrived && ai._armyScoutTarget && ai._armyScoutTarget.tile) {
                    (ai._armyLegSkip = ai._armyLegSkip || {})[ai._armyScoutTarget.tile] = true;
                }
                // The least-explored map tile it knows of, nearest first: the same 7x7
                // summary the models are shown, so the army searches with no more than a
                // model knows. A blind sweep with 15-unit sight could cross the map for
                // half an hour and never pass a rival's base.
                const leg = this.armyLeg(ai, { x: cx, z: cz }, half);
                if (leg) {
                    ai._armyScoutTarget = leg;
                } else {
                    // No exploration data (or the whole map is known): fan out from the
                    // base with the golden angle and a growing radius, out to the far
                    // side of the map. The target is clamped onto the map either way.
                    ai._armyScoutAngle = (ai._armyScoutAngle == null) ? this.game.rand(ai, 'army-scout') * Math.PI * 2 : ai._armyScoutAngle + 2.399963;
                    ai._armyScoutRadius = Math.min(4 * half, (ai._armyScoutRadius || 90) + 60);
                    ai._armyScoutTarget = {
                        x: Math.max(-half, Math.min(half, base.x + WarMath.cos(ai._armyScoutAngle) * ai._armyScoutRadius)),
                        z: Math.max(-half, Math.min(half, base.z + WarMath.sin(ai._armyScoutAngle) * ai._armyScoutRadius))
                    };
                }
                ai._armyScoutTicks = 0;
                ai._armyScoutBest = null;
                newLeg = true;
            }

            const tgt = ai._armyScoutTarget;
            military.forEach(unit => {
                if (unit.isAttacking && unit.attackTarget) return; // already engaged
                // Mid-leg, leave units that are already marching alone (no per-think
                // reset); only (re)issue the order on a new leg or to idle stragglers.
                if (!newLeg && unit.isMoving) return;
                if (!this.mayOrder(ai, 'army')) return;
                this.game.clearRetaliation(unit);
                unit.isAttacking = true;
                unit.attackTarget = null;
                unit.attackMove = { x: tgt.x, z: tgt.z };
                unit.isMoving = true;
                unit.targetX = tgt.x;
                unit.targetZ = tgt.z;
            });
        }
    }

    // The army's next search leg: the centre of the least-explored tile of this seat's
    // exploration summary, the nearest of equals, skipping tiles it gave up on; null
    // without a summary or when no such tile is left. Row order breaks exact ties, so
    // it is deterministic.
    armyLeg(ai, from, half) {
        const g = this.game;
        if (!g.explorationSummary || !g.EXPLORE_TILES) return null;
        const sum = g.explorationSummary(ai), T = g.EXPLORE_TILES;
        const size = (g.terrain && g.terrain.size) || 800, tile = size / T;
        const skip = ai._armyLegSkip || {};
        let best = null;
        for (let r = 0; r < T; r++) for (let c = 0; c < T; c++) {
            const pct = sum[r][c];
            if (!(pct < 100) || skip[r + ',' + c]) continue;
            const x = Math.max(-half, Math.min(half, (c + 0.5) * tile - size / 2));
            const z = Math.max(-half, Math.min(half, (r + 0.5) * tile - size / 2));
            const d = WarMath.hypot(x - from.x, z - from.z);
            if (!best || pct < best.pct || (pct === best.pct && d < best.d)) best = { x, z, pct, d, tile: r + ',' + c };
        }
        return best ? { x: best.x, z: best.z, tile: best.tile } : null;
    }

    // ---- Wonder -------------------------------------------------------------
    maybeBuildWonder(ai) {
        const wonderDef = this.getWonderForCiv(ai.civilization);
        if (!wonderDef) return;
        if (ai.buildings.some(b => b.isWonder)) return;
        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        if (ageOrder.indexOf(ai.age) < ageOrder.indexOf(wonderDef.requiredAge || 'iron')) return;
        if (!this.canAfford(ai, wonderDef.cost)) return;

        const tc = ai.buildings.find(b => b.type === 'town_center');
        if (!tc) return;
        // Find a clear spot BEFORE spending (no leak on failure).
        const pos = this.findBuildPosition(ai, tc, wonderDef.id, true);
        if (!pos || !this.mayOrder(ai)) return;
        this.spend(ai, wonderDef.cost);
        const wonder = createBuilding(wonderDef.id, pos.x, pos.z, ai.id, ai.civilization, { underConstruction: true, age: ai.age });
        ai.buildings.push(wonder);
        this.game.renderer.addBuilding(wonder);
        this.game.assignBuilderTo(ai, wonder, { forceBorrow: true });
    }

    // ---- Generic build / train (no resource leaks) ---------------------------
    // One candidate judged in place: far enough from own + player buildings, not
    // inside a resource node's clearance, and on solid map ground.
    isClearBuildSpot(ai, buildingType, isWonder, x, z) {
        const others = [...ai.buildings];
        if (this.game.player) others.push(...this.game.player.buildings);
        for (const b of others) {
            const gap = Game.buildingGap(isWonder ? 12 : 9, buildingType, isWonder, b);
            if (WarMath.hypot(b.x - x, b.z - z) < gap) return false;
        }
        if (this.game.isTooCloseToResource && this.game.isTooCloseToResource(x, z, buildingType, isWonder)) return false;
        if (this.game.clampToMap) {
            const c = this.game.clampToMap(x, z);
            if (Math.abs(c.x - x) > 0.5 || Math.abs(c.z - z) > 0.5) return false; // off-map
        }
        return true;
    }

    // Returns a valid {x,z} near the Town Center or null — WITHOUT spending.
    findBuildPosition(ai, tc, buildingType, isWonder) {
        for (let attempts = 0; attempts < 24; attempts++) {
            const x = tc.x + (this.game.rand(ai, 'build-site') - 0.5) * 60;
            const z = tc.z + (this.game.rand(ai, 'build-site') - 0.5) * 60;
            if (this.isClearBuildSpot(ai, buildingType, isWonder, x, z)) return { x, z };
        }
        // A Wonder doesn't give up with the centre block: late-game bases fill the
        // whole 60-box, so sweep expanding rings (out to ~90 units) and take the
        // first clear spot — same widening a Wonder gets via build_structure.
        if (isWonder) {
            for (let radius = 14; radius <= 90; radius += 8) {
                const steps = Math.max(8, Math.round((2 * Math.PI * radius) / 12));
                const a0 = this.game.rand(ai, 'build-site') * Math.PI * 2;
                for (let s = 0; s < steps; s++) {
                    const ang = a0 + (s / steps) * 2 * Math.PI;
                    const x = tc.x + WarMath.cos(ang) * radius;
                    const z = tc.z + WarMath.sin(ang) * radius;
                    if (this.isClearBuildSpot(ai, buildingType, isWonder, x, z)) return { x, z };
                }
            }
        }
        return null;
    }

    // The gates every seat meets before it may build: the tech that unlocks the building
    // and the age it belongs to (the two a model's build_structure is refused on).
    mayBuild(ai, def) {
        if (def.requiresTech && !ai.researchedTechs[def.requiresTech]) return false;
        const AGES = ['stone', 'neolithic', 'bronze', 'iron'];
        const need = (typeof effectiveBuildingAge === 'function')
            ? effectiveBuildingAge(ai.civilization, def) : (def.requiredAge || 'stone');
        return AGES.indexOf(ai.age) >= AGES.indexOf(need);
    }

    buildStructure(ai, buildingType) {
        const def = getBuildingDef(buildingType);
        if (!def) return;
        // Asked here, for every caller (b1271, asp67 27 November). This checked cost and
        // spacing only and left the gates to whoever called: the academy, the temple and
        // the stable were asked for properly, the rest were not, and an anchor raised
        // houses, farms and a barracks without the research a model's seat pays for
        // first, and an archery range in the stone age.
        if (!this.mayBuild(ai, def)) return;
        // Don't start a second of a one-per-build type already under construction.
        if (ai.buildings.some(b => b.type === buildingType && b.underConstruction)) return;
        if (!this.canAfford(ai, def.cost)) return;

        const tc = ai.buildings.find(b => b.type === 'town_center');
        if (!tc) return;
        const pos = this.findBuildPosition(ai, tc, buildingType, false);
        if (!pos) return; // no spot — DON'T spend (was a resource leak before)
        // The same tower rule every seat meets (b1110): none near an enemy Town Center.
        if (buildingType === 'tower' && this.game.towerSiteBlockedBy && this.game.towerSiteBlockedBy(ai.id, pos.x, pos.z)) return;

        this.startSite(ai, def, buildingType, pos);
    }

    hasTown(ai) { return ai.buildings.some(b => b.type === 'town_center' && !b.underConstruction && b.health > 0); }

    // ---- Without a Town Center -------------------------------------------------
    // Nothing can be delivered then, so what is in store is all there will be. A new Town
    // Center comes first if it can be paid and someone is left to build it. If not, it never
    // will be, and the whole store goes into soldiers: a building that trains them, houses to
    // hold them, and everyone who can be paid. When no more can come, waiting wins nothing
    // and the army marches as it is (_lastStand). For the levels; classic does neither.
    withoutTown(ai) {
        const g = this.game, r = ai.resources, P = this.profileOf(ai), KINDS = ['food', 'wood', 'stone', 'gold'];
        const stand = ai.buildings.filter(b => b.health > 0), workers = ai.units.filter(u => u.type === 'worker' && u.health > 0);
        const sites = type => stand.filter(b => b.type === type && b.underConstruction).length;
        // A site whose builder fell gets another one.
        for (const s of stand) {
            if (!s.underConstruction || workers.some(w => w.buildTarget === s) || !workers.some(w => w.task !== 'building')) continue;
            if (!this.mayOrder(ai)) return;
            g.assignBuilderTo(ai, s, { forceBorrow: true });
        }
        const town = getBuildingDef('town_center'), can = workers.length > 0 && this.canAfford(ai, town.cost);
        let site = sites('town_center') > 0;
        if (!site && can) {
            const spot = this.safeSpot(ai, 'town_center', stand, workers);
            site = !!spot && !!this.startSite(ai, town, 'town_center', spot);
        }
        // With a site up, the first workers' food stays; while it waits for a safe place, its price.
        const keep = site ? { food: 150 } : can ? town.cost : {};
        const left = (...costs) => KINDS.every(t => r[t] - (keep[t] || 0) >= costs.reduce((n, c) => n + (c[t] || 0), 0));
        const fights = type => g.militaryOptions(ai, type).filter(id => !unitTechMissing(ai, id)).map(id => ({ id, cost: getUnitDefFor(ai.civilization, id).cost }));
        const soldier = b => {
            const best = this.getUnitToTrain(ai, b), list = fights(b.type).reverse();
            return [...list.filter(u => u.id === best), ...list].find(u => left(u.cost));
        };
        const trainers = stand.filter(b => b.canTrain && b.type !== 'town_center' && fights(b.type).length);
        const military = ai.units.filter(u => u.health > 0 && u.type !== 'worker' && u.unitType !== 'support').length;
        let most = P.armyMax ? P.armyMax - military - trainers.filter(b => b.isProducing).length : Infinity;
        for (const b of trainers) {
            if (b.underConstruction || b.isProducing || most <= 0) continue;
            const u = soldier(b);
            if (u && this.trainUnit(ai, u.id, b)) most--;
        }
        const raise = type => {
            const spot = this.safeSpot(ai, type, stand, workers);
            return !!spot && !!this.startSite(ai, getBuildingDef(type), type, spot);
        };
        const house = getBuildingDef('house'), roomy = this.mayBuild(ai, house) && workers.length > 0 && !site;
        const free = () => r.maxPopulation + house.popBonus * sites('house') - r.population - Game.populationInTraining(ai);
        // Somewhere to train, if a soldier and his bed can still be paid after it. Not with a
        // Town Center on its way: the store is for what comes after it then.
        const trainer = enough => {
            if (!site && workers.length && most > 0) for (const type of ['barracks', 'archery_range', 'stable']) {
                const def = getBuildingDef(type);
                if (!this.mayBuild(ai, def) || (free() <= 0 && !roomy) || !fights(type).some(u => enough(def.cost, u.cost))) continue;
                raise(type);
                return true;
            }
            return false;
        };
        const hope = trainers.length > 0 || trainer((site, unit) => left(site, free() > 0 ? {} : house.cost, unit));
        // Beds for the next five who can be paid.
        const cheap = hope && most > 0 ? (trainers.length ? trainers.flatMap(b => fights(b.type)) : fights('barracks')).filter(u => left(u.cost)) : [];
        const pays = cheap.length ? Math.min(5, most, Math.max(...cheap.map(u => Math.min(...KINDS.map(t => u.cost[t] > 0 ? Math.floor((r[t] - (keep[t] || 0)) / u.cost[t]) : Infinity))))) : 0;
        for (let n = 0; n < 2 && pays > Math.max(0, free()) && roomy && left(house.cost); n++) if (!raise('house')) break;
        // One building trains one at a time: a full store wants a second and a third.
        if (trainers.length && trainers.length < 3 && most > 5 && trainers.every(b => b.isProducing)) {
            const squad = 12 * trainers.length, times = (cost, n) => Object.fromEntries(Object.entries(cost).map(([t, c]) => [t, c * n]));
            trainer((site, unit) => left(site, times(unit, squad), times(house.cost, Math.ceil(squad / house.popBonus))));
        }
        ai._lastStand = !site && !can && !(pays > 0 && (free() > 0 || (roomy && left(house.cost)))) && !trainers.some(b => b.isProducing);
    }
    // Where to build without a base: where the last one stood, or else beside the nearest
    // node it knows, and out of reach of every enemy it knows of.
    safeSpot(ai, type, stand, workers) {
        const res = (this.game.terrain && this.game.terrain.resources) || [], at = workers[0];
        const foes = this.visibleEnemyTargets(ai).filter(e => !e.unitType || this.isFighter(e));
        const unsafe = (x, z) => foes.some(e => WarMath.hypot(e.x - x, e.z - z) < 50);
        const nodes = [...ai._knownResIdx].map(i => res[i]).filter(n => n && n.amount > 0)
            .map(n => ({ n, d: WarMath.hypot(n.x - at.x, n.z - at.z) })).sort((a, b) => a.d - b.d).map(e => e.n);
        for (const p of [stand[0] || at, ...nodes].filter(p => !unsafe(p.x, p.z)).slice(0, 8)) {
            const spot = this.hardSpot(ai, type, p, 9.6, 40, unsafe);
            if (spot) return spot;
        }
        return null;
    }

    // Pay for a site at a spot already found clear, and send a builder. Null when the
    // turn's commands are spent: nothing is paid then.
    startSite(ai, def, buildingType, pos) {
        if (!this.mayOrder(ai)) return null;
        this.spend(ai, def.cost);
        const building = createBuilding(buildingType, pos.x, pos.z, ai.id, ai.civilization, { underConstruction: true, age: ai.age });
        ai.buildings.push(building);
        this.game.renderer.addBuilding(building);
        this.game.assignBuilderTo(ai, building, { forceBorrow: true });
        return building;
    }

    trainUnit(ai, unitType, building) {
        if (!building || building.underConstruction || building.isProducing) return;
        // Unique units (horse_carriage, hoplite, …) have no UNIT_DEFS entry.
        const unitDef = getUnitDefFor(ai.civilization, unitType);
        if (!unitDef || !unitDef.cost) return;
        // Respect the population cap (build houses to raise it; never overflow): the
        // living and those already in training, as for every seat (b1266).
        if (Game.populationFull(ai)) return;
        if (!this.canAfford(ai, unitDef.cost) || !this.mayOrder(ai)) return;

        this.spend(ai, unitDef.cost);
        building.isProducing = true;
        building.productionDuration = 5000;
        building.productionProgress = 0;
        building.productionType = unitType;
        return true;
    }

    // ---- Small helpers -------------------------------------------------------
    canAfford(ai, cost) {
        const r = ai.resources;
        return r.food >= (cost.food || 0) && r.wood >= (cost.wood || 0) &&
               r.stone >= (cost.stone || 0) && r.gold >= (cost.gold || 0);
    }

    spend(ai, cost) {
        const r = ai.resources;
        r.food -= (cost.food || 0);
        r.wood -= (cost.wood || 0);
        r.stone -= (cost.stone || 0);
        r.gold -= (cost.gold || 0);
    }

    getWonderForCiv(civId) {
        const civ = getCivilization(civId);
        if (!civ || !civ.uniqueBuildings) return null;
        return civ.uniqueBuildings.find(b => b.type === 'wonder') || null;
    }

    getNextAge(currentAge) {
        const ages = ['stone', 'neolithic', 'bronze', 'iron'];
        const idx = ages.indexOf(currentAge);
        return idx < ages.length - 1 ? ages[idx + 1] : null;
    }

    distance(a, b) {
        return WarMath.hypot(a.x - b.x, a.z - b.z);
    }
}
