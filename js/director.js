// ============================================================================
// The spectator DIRECTOR.
//
// The job is a match recorded end to end that nobody has to steer and nobody
// switches off: never a dead frame, never a missed fight.
//
// What was here before returned {x, z, zoom} every frame and the renderer eased
// toward it. Two things followed from that one shape, and they were the whole
// problem. There was no yaw and no pitch, so the angle never changed in a match
// — it read as one unbroken shot from one fixed compass bearing. And because
// every frame nudged toward the newest point, every change of subject was a PAN:
// crossing the map meant seconds of empty grass at constant speed. Dead air, on
// purpose, between everything worth seeing.
//
// So this chooses SHOTS. A shot is a subject, a pose, a motion and a duration,
// and it is held. Between shots we CUT — instant, free, and read as intent —
// while movement happens only INSIDE a shot, where it means something: tracking
// a marching army, easing in on a construction site.
//
// Three rules the rest follows from:
//
//   Cut between scenes, move within them.
//   Compose with depth — put something worth seeing BEYOND the subject.
//   Let rhythm follow tension: 3.5s in a brawl, 10s establishing a camp.
//
// Yaw snaps to eight compass angles. Free rotation frames each shot better and
// costs the viewer their sense of which way the board faces, which is exactly
// what a four-camp comparison needs. Eight is enough for every shot here to look
// distinct and few enough that the map still has a north.
//
// CAMERA CONVENTION, measured rather than assumed (dimetricView):
//   eye = target + dist * (sin yaw, cos yaw)
// so the camera LOOKS along -(sin yaw, cos yaw). Everything below composes with
// one helper, yawAlong(dx, dz) = atan2(-dx, -dz): "put the camera behind this
// vector and look up it." Behind a marching army, past a tower at what it is
// shooting, over a worker camp at the enemy town on the horizon — one rule, and
// behind a scout walking into fog it has not lifted yet.
// ============================================================================

const DIR_YAW_STEP = Math.PI / 4;          // eight compass angles
const DIR_SETTLE_MS = 400;                 // held frame after a cut, before tracking
// No interrupt by a merely BETTER calm shot before this. It was 1.5 s, and a slightly
// better scene elsewhere cut in that fast: three cuts while one bubble was up, each
// moving it. Battles keep their own, much shorter hold (fightHold in update()).
const DIR_MIN_SHOT_MS = 5000;
// While a decision bubble's point is on screen, the camera holds -- a bubble is read,
// and a cut moves it -- unless a battle starts. Capped past the shot's planned end, so
// a base whose seat keeps giving orders cannot keep the camera forever.
const DIR_READING_CAP_MS = 20000;
const DIR_INTERRUPT_MARGIN = 35;           // how much better a rival shot must be
const DIR_OVERVIEW_EVERY = 75000;          // the "how is everyone doing" beat
const DIR_RECENT = 6;                      // shots remembered for anti-repeat
// A fight's frame (halfH), as the other shots have one. Framed from who is fighting now
// (b1046), it is rarely reached; it is the backstop for a battle that really is that wide.
const DIR_FIGHT_MAX_HALF = 90;
// A town, its workers, and the sweep that holds one town against the next (halfH). They were
// 62, up to 80, and 90, from where a town is a few roofs in a landscape (build 1488).
const DIR_TOWN_HALF = 46, DIR_COMPARE_HALF = 64, DIR_CROWD_REACH = 50;
// How much of the way to a fight's new frame size one update moves. Fighters join and
// break off every second; followed exactly, the zoom would pump with them.
const DIR_FIGHT_ZOOM_EASE = 0.08;
// The middle of a fight is the middle of whoever struck or was struck in the last second or
// so. A trebuchet throws every six seconds from fifty units away, and a tower answers whom it
// likes: with each stone that middle sprang towards one of them and back, and the picture
// swung to and fro between them (b1501, asp67). So the picture stays where it is while the
// middle is within this share of its half-height, and then moves only as far as it must; and
// it keeps its width until the fight wants one this much different.
const DIR_FIGHT_MEMORY_MS = 7000;
const DIR_FIGHT_SLACK = 0.4;
const DIR_FIGHT_ZOOM_SLACK = 0.2;
// The wide calm beats -- the compare sweep and the overview -- wait this long after the
// last blow anywhere (b1047). A siege does not count as a fight between blows: militia
// running after villagers and walking between houses are out of reach most of the time,
// and in those gaps an age-up's sweep (half-height 90) and the overview (the island) cut
// in, one after another, until the camera had "zoomed out in waves" to the whole map in
// the middle of the fight (asp67, 3 Oct 2026). Deferred, never dropped.
const DIR_WIDE_CALM_MS = 10000;
// How long before the camera will cut to another first-contact. An army walking past
// an enemy camp trips the detector once per rival entity it passes -- without this the
// shot list is a strobe of near-identical two-unit stares. One every twenty seconds is
// often enough to catch the meetings and rare enough that each one still reads as an
// event. Per PAIR of seats as well, so two rivals meeting repeatedly on one border do
// not crowd out a third pair meeting for the first time.
const DIR_CONTACT_COOLDOWN_MS = 20000;
// Close-ups (b1010): one unit, low and in front, its face in the upper third. Rare on
// purpose -- a face means something when it comes once in a while: a calm one at most
// every DIR_CLOSE_EVERY, and inside a fight one per fight per DIR_CLOSE_FIGHT_EVERY,
// and only after the battle has been shown from its usual angle twice.
const DIR_CLOSE_EVERY = 30000;
const DIR_CLOSE_FIGHT_EVERY = 15000;
const DIR_CONTACT_PAIR_COOLDOWN_MS = 45000;

// dur: [min, max] ms. pitch: elevation in radians (0.26 ~ 15deg, 0.6 ~ 34deg).
// track: the target follows the subject while the shot runs.
// push: fraction the frame tightens over the shot — life without motion sickness.
// pan: radians of yaw drift ACROSS the shot. Fights only, and deliberately.
//
// Close-up craft (overhaul step B5, build 1212). Three more fields, all of them honoured
// only INSIDE a shot: a cut still lands where it lands, sharp where the new shot says.
// drift: radians the camera eases round its subject over the WHOLE shot. Close shots:
//        a face held dead still is a photograph. Not where the camera stands on a tripod
//        (pose.eye), which turns to follow and must not walk.
// focus: how much of the focus effect the shot asks for, 0 to 1, whatever its height.
//        The sharp line of the picture then lies on the subject, not on its middle.
// pull:  [from, to] as shares of the shot's time. Between them the sharp line travels
//        from the subject to the shot's second subject (pose.second): from the scout to
//        what it found, from the building under attack to who attacks it.
//
// The economy half of a match wants what it already has: no panning, a slow tighten,
// a good fixed angle, the overview beat. It is slow play and the camera should be
// slow with it. A fight is the opposite and often lasts seconds -- so those shots cut
// fast, and each one arcs a few degrees while it runs, because a static frame of a
// melee is flat and six degrees of movement is what makes it read as depth. The cut
// still LANDS on a compass angle; the drift happens after, inside the shot.
// The calm shots run about a third longer than they did: the economy half was cutting
// every five or six seconds, which read as hectic next to what it was showing.
const DIR_SHOTS = {
    selected:  { dur: [9000, 9000],   pitch: 0.42, track: true,  push: 0 },
    brawl:     { dur: [2200, 3400],   pitch: 0.44, track: true,  push: 0.06, pan: 0.11 },
    imminent:  { dur: [1800, 2400],   pitch: 0.44, track: true,  push: 0 },
    pov:       { dur: [5500, 8000],   pitch: 0.24, track: false, push: 0,    focus: 0.7, pull: [0.2, 0.6] },
    // Pitch is SCOUT's, not a lower one of its own. Nearly every contact is cut to
    // from the scout shot -- it is the same unit, one second later, having found
    // somebody -- and arriving at a different elevation made a continuation read as a
    // jump to somewhere else. Short duration still: a near miss IS short, and holding
    // it past the moment turns a discovery into two units standing about.
    contact:   { dur: [3500, 5000],   pitch: 0.28, track: true,  push: 0.05, focus: 0.8, pull: [0.25, 0.7] },
    wonder:    { dur: [8000, 10500],  pitch: 0.34, track: false, push: 0.10 },
    follow:    { dur: [8000, 12000],  pitch: 0.36, track: true,  push: 0 },
    walk:      { dur: [6500, 9000],   pitch: 0.25, track: true,  push: 0 },
    scout:     { dur: [8000, 10500],  pitch: 0.28, track: true,  push: 0 },
    site:      { dur: [6500, 9000],   pitch: 0.40, track: false, push: 0.12 },
    economy:   { dur: [8000, 10500],  pitch: 0.46, track: false, push: 0.05 },
    establish: { dur: [9000, 13000],  pitch: 0.58, track: false, push: 0.05 },
    compare:   { dur: [5000, 6500],   pitch: 0.52, track: false, push: 0 },
    overview:  { dur: [9000, 12000],  pitch: 0.50, track: false, push: 0 },
    // Close-ups track from the first frame (settle 0): at that frame a unit walking
    // waits for nobody. Aimed at chest height (pose.lookY) with a slow push in.
    closeup:   { dur: [3500, 4500],   pitch: 0.17, track: true,  push: 0.07, settle: 0, drift: 0.07, focus: 1 },
    clash:     { dur: [2200, 2900],   pitch: 0.17, track: true,  push: 0.03, settle: 0, drift: 0.05, focus: 1 }
};

// The sky (build 1523). The lens is 20 degrees tall, so the horizon is in the picture only
// where the camera looks down by less than 10: every shot above was made before there was a
// sky worth showing, and in 16 hours of recorded matches none but the close-ups had any.
// A calm shot named here looks down by `tilt` degrees instead, with its subject in the lower
// third (`drop`, as a share of the half height), at the size it always had.
//
//   turns   every second time only: what a town is doing is read better from above
//   turn    how far, in degrees, it may turn from its compass angle to have a low sun or
//           moon in the picture. A shot that looks along a march keeps looking that way.
//
// Fights stay as they are: from 25 degrees up a fighter hides 4 units of ground behind him,
// from 10 he hides 10. So do the compare sweep and the overview, which are read like a map.
// Openings of the picture, never a reason to cut: no shot scores a point more for its sky.
const DIR_SKY = {
    scout:     { tilt: 6,   drop: 0.45, turn: 50 },
    contact:   { tilt: 6,   drop: 0.45, turn: 0 },
    follow:    { tilt: 6,   drop: 0.45, turn: 50 },
    walk:      { tilt: 6,   drop: 0.45, turn: 50 },
    wonder:    { tilt: 6,   drop: 0.45, turn: 180 },
    site:      { tilt: 6.5, drop: 0.48, turn: 180, turns: true },
    economy:   { tilt: 7,   drop: 0.50, turn: 180, turns: true },
    establish: { tilt: 7,   drop: 0.50, turn: 180, turns: true },
    closeup:   { tilt: 5.5, turns: true },
    clash:     { tilt: 5.5, turns: true }
};
// With the sun or the moon in the picture it looks a little higher still, and has the disc
// this far beside its middle. DIR_BODY: from where to where the disc stands, in degrees,
// half way through the shot, and how fast it climbs or sinks near the horizon (a second).
const DIR_BODY = { tilt: 5, aside: 7, low: -0.2, high: 4.2, pace: 0.2 };
// How much of the subject has to be in plain view from down there, and how far before it a
// tree, a house or a hill can stand in the way.
// A tree with the young ones round it: as wide as an oak's crown and a half; for a close-up,
// which stands beside it, its own crown.
const DIR_CLEAR_SHARE = 0.6, DIR_CLEAR_LONE = 0.75, DIR_CLEAR_REACH = 60, DIR_TREE = { r: 3.6, near: 2.6, h: 7 };
const DIR_LENS = Math.tan(10 * Math.PI / 180);      // the renderer's field of view, halved

class Director {
    static get SHOTS() { return DIR_SHOTS; }   // for the recorded camera (js/camera-replay.js)
    constructor(game) {
        this.game = game;
        // TIMELAPSE. Every duration here is in CAPTURE seconds, and a video sped up
        // 8x in post is watched in SCREEN seconds -- so an eight-second shot becomes
        // a one-second flicker and a careful cut becomes a stutter. Nothing about the
        // pacing is wrong; it simply cannot know what happens to the footage later.
        //
        // ?lapse=8 says what happens to it. Every hold multiplies, so eight seconds
        // on screen means sixty-four seconds of capture, and the rhythm you tuned at
        // 1x is the rhythm that survives the edit. The interrupt margin doubles as
        // well: a thirty-second skirmish is a four-second glance after the speed-up,
        // and chopping a timelapse for it costs more than it shows.
        //
        // Settable live (game._director.lapse = 8) so a recording can change pace at
        // the half without a reload -- which is the whole point of an eight-minute
        // video whose first half is an economy and whose second half is a war.
        const m = /[?&]lapse=(\d+(?:\.\d+)?)/.exec(location.search);
        this.lapse = m ? Math.max(1, Math.min(32, parseFloat(m[1]))) : 1;
        this.shot = null;            // { type, key, score, until, pose, subject, born }
        this.recent = [];            // [key] of the last DIR_RECENT shots
        this.lastSeen = new Map();   // playerId -> when we last showed them
        this.lastOverview = 0;
        this.compareQueue = [];      // bases still to visit in a compare sweep
        this._prevAge = new Map();   // playerId -> age, for age-up detection
        this._prevHp = new Map();    // building -> health, for "under attack"
        this._sites = new Set();     // building ids already shown as sites
        this.debugRows = [];
        this._nextEval = 0;
        this.encounters = [];
        this._encounterSeq = 0;
        this.coverage = [];
        this.staleCombatCuts = 0;
        this._skyDue = new Set();    // 'type:seat' whose next shot is a low one
    }

    reset() {
        this.shot = null;
        this.recent = [];
        this.compareQueue = [];
        this._shotNo = {};
        this._skyDue = new Set();
        this.encounters = [];
        this.coverage = [];
        this._nextEval = 0;
        this._coverageAt = null;
        this._visibleEncounters = new Set();
        this.staleCombatCuts = 0;
        this._prevHp.clear();
        this._siege = new Map();
    }

    // A new match on the same page (a series, a rematch, a replay jumped back): nothing
    // the last one showed is known. The sites it had shown and the ages its seats had
    // reached stayed, keyed by ids the next match uses again -- so a building going up
    // under an id already seen got no shot, and a seat back in the Stone Age read as
    // having changed age, which started a compare sweep in the first second.
    newMatch() {
        this.reset();
        this._sites.clear();
        this._prevAge.clear();
        this.lastSeen.clear();
        this.lastOverview = 0;
    }
    // The match clock starts at zero with every match, so one that runs backward is
    // another match. Asked here and not told by the game: the director reads a world.
    _matchWatch() {
        const g = this.game, clock = g && typeof g.simNow === 'function' ? g.simNow() : null;
        if (clock != null && this._clockSeen != null && clock < this._clockSeen) this.newMatch();
        this._clockSeen = clock;
    }

    encounterAt(x, z, now) {
        let e = this.encounters.find(f => now - f.seenAt < 2500
            && Math.hypot(f.x - x, f.z - z) < 70);
        if (!e) {
            e = { key: 'engagement:' + ++this._encounterSeq, x, z, seenAt: now,
                participants: new Set(), engaged: new Map(), hits: [], threats: [], firstHit: null,
                firstCovered: null, visibleMs: 0, lastHit: null };
            this.encounters.push(e);
        }
        e.seenAt = now;
        return e;
    }

    observeCombat(attacker, target, damage, now, x, z) {
        const e = this.encounterAt(x, z, now);
        const fresh = e.firstHit == null;
        if (attacker) e.participants.add(attacker);
        if (target) e.participants.add(target);
        e.firstHit ??= now;
        e.lastHit = now;
        this._lastStrike = now;
        e.hits.push({ t: now, damage: Math.max(0, damage || 0), attacker, target });
        // A wake-up, not a camera cut: the director still arbitrates simultaneous fights.
        const decisive = target && (target.isWonder || target.type === 'town_center')
            && target.health <= (damage || 0) * 2;
        if (fresh || (decisive && !e.criticalWake)) this._nextEval = 0;
        if (decisive) e.criticalWake = true;
    }

    // Predict only attacks that are about to connect. A cross-map order, a
    // retreating target, and an idle neighbour must not steal the camera.
    scanThreats(now) {
        const g = this.game, speed = g.effectiveSimSpeed ? g.effectiveSimSpeed() : 1;
        const players = this.livePlayers();
        const units = players.flatMap(p => p.units).filter(u => u.health > 0);
        const entities = players.flatMap(p => p.units.concat(p.buildings)).filter(e => e.health > 0);
        const buildings = new Set(players.flatMap(p => p.buildings));
        const cells = new Map();
        for (const e of entities) {
            const k = Math.floor(e.x / 40) + ':' + Math.floor(e.z / 40);
            if (!cells.has(k)) cells.set(k, []);
            cells.get(k).push(e);
        }
        for (const e of this.encounters) e.threats = [];
        const velocity = u => {
            if (!u.isMoving) return { x: 0, z: 0 };
            const dx = (u.targetX ?? u.x) - u.x, dz = (u.targetZ ?? u.z) - u.z;
            const len = Math.hypot(dx, dz) || 1;
            const v = Math.min(u.speed || 0, u.marchSpeed ?? Infinity) * 3 * speed;
            return { x: dx / len * v, z: dz / len * v };
        };
        for (const u of units) {
            if (!(u.attack > 0) || u.unitType === 'support') continue;
            let target = u.isAttacking && u.attackTarget;
            if (!target && u.attackMove) {
                let best = Infinity;
                const cx = Math.floor(u.x / 40), cz = Math.floor(u.z / 40);
                for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
                    for (const t of cells.get((cx + dx) + ':' + (cz + dz)) || []) {
                        const d = Math.hypot(t.x - u.x, t.z - u.z);
                        if (t.owner !== u.owner && t.owner != null && d < best) { best = d; target = t; }
                    }
                }
            }
            if (!target || target.health <= 0 || target.owner === u.owner) continue;
            const building = target.isWonder || buildings.has(target);
            const range = (u.range > 1 ? u.range : 1.5) + (building ? (target.isWonder ? 4.6 : 3.5) : 0);
            const dx = target.x - u.x, dz = target.z - u.z, dist = Math.hypot(dx, dz);
            const a = velocity(u), b = velocity(target);
            const closing = dist ? ((a.x - b.x) * dx + (a.z - b.z) * dz) / dist : 0;
            const eta = dist <= range ? 0 : closing > 0 ? (dist - range) / closing : Infinity;
            if (eta > 2) continue;
            const e = this.encounterAt(target.x, target.z, now);
            e.participants.add(u); e.participants.add(target);
            e.threats.push({ u, target, eta, building });
        }
        // Retain a bounded diagnostic history, not live entity references forever.
        this.encounters = this.encounters.filter(e => {
            for (const p of e.participants) if (p.health <= 0) e.participants.delete(p);
            e.hits = e.hits.filter(h => now - h.t < 1500 / speed);
            if (now - e.seenAt <= 3000) return true;
            if (e.firstHit != null) {
                this.coverage.push({ key: e.key, firstHit: e.firstHit, lastHit: e.lastHit,
                    firstCovered: e.firstCovered, visibleMs: e.visibleMs,
                    latencyMs: e.firstCovered == null ? null : Math.max(0, e.firstCovered - e.firstHit) });
                if (this.coverage.length > 200) this.coverage.shift();
            }
            return false;
        });
    }

    liveFights(now) {
        const memory = DIR_FIGHT_MEMORY_MS / (this.game.effectiveSimSpeed ? this.game.effectiveSimSpeed() : 1);
        return this.encounters.map(e => {
            const hits = e.hits;
            const ongoing = e.threats.some(t => t.eta === 0);
            const active = ongoing || hits.some(h => h.target?.health > 0 && h.attacker?.health > 0);
            const imminent = !active && e.threats.length > 0;
            const live = [...e.participants].filter(p => p.health > 0);
            // Framed: who is fighting NOW -- in a blow just struck, or locked on a target
            // within reach. Not everyone who ever took part: participants leave the set only
            // by dying, so in a long fight for a settlement the workers gone back to their
            // nodes and the soldiers off to the next fight stayed "in" it, and the frame
            // widened to hold them, wave after wave, out to the furthest zoom (asp67, b1046).
            const engaged = new Set();
            for (const h of hits) {
                if (h.attacker?.health > 0) engaged.add(h.attacker);
                if (h.target?.health > 0) engaged.add(h.target);
            }
            for (const t of e.threats) {
                if (t.u?.health > 0) engaged.add(t.u);
                if (t.target?.health > 0) engaged.add(t.target);
            }
            // ...and whoever did within a trebuchet's reload: it is in the fight between two of
            // its stones as well (DIR_FIGHT_MEMORY_MS).
            for (const p of engaged) e.engaged.set(p, now);
            for (const [p, at] of e.engaged) if (!(p.health > 0) || now - at > memory) e.engaged.delete(p);
            const framed = e.engaged.size ? [...e.engaged.keys()] : live;
            const c = this.centroid(framed) || e;
            let importance = 0;
            const targets = new Map(e.threats.map(t => [t.target, t.building]));
            for (const h of hits) if (h.target?.health > 0) targets.set(h.target,
                h.target.isWonder || h.target.type === 'town_center' || targets.get(h.target));
            for (const [target, building] of targets) {
                const recentDamage = hits.filter(h => h.target === target).reduce((n, h) => n + h.damage, 0);
                const fragile = recentDamage > 0 && target.health <= recentDamage * 2;
                const value = target.isWonder ? 55 : target.type === 'town_center' ? 40 : building ? 15 : 0;
                importance = Math.max(importance, value + (fragile && value >= 40 ? 35 : 0));
            }
            return { ...c, key: e.key, encounter: e, active, imminent,
                priority: active ? (importance >= 70 ? 3 : 2) : imminent ? 1 : 0,
                score: (active ? 110 : imminent ? 95 : 20) + importance
                    + Math.min(30, live.length * 2) + Math.min(20, hits.length * 2),
                r: this.spread(framed, c), n: live.length };
        });
    }

    // Closer since build 1488 (asp67), and so are the towns: steering by hand they stand at a
    // half-height of about 28, and this camera stood at 40 for a fight and up to 80 for a town.
    fightHalf(f) { return Math.min(DIR_FIGHT_MAX_HALF, this.fitted(Math.max(14, f.r * 1.3 + 8))); }

    // A picture narrower than 16:9 (a phone, the analyzer with its panel open) shows less to
    // the sides: step back for it, by half at most, as the recorded camera does.
    fitted(half) {
        const c = this.game.renderer && this.game.renderer.canvas, aspect = c && c.clientHeight > 0 ? c.clientWidth / c.clientHeight : 16 / 9;
        return half * Math.min(1.5, Math.max(1, 16 / 9 / (aspect || 16 / 9)));
    }

    // The largest group within reach of one of its own. The middle of everybody can be an empty
    // field between two mines, which a close picture would then show.
    crowd(list, reach) {
        let best = list, most = 0;
        for (const u of list) {
            const near = list.filter(v => Math.hypot(v.x - u.x, v.z - u.z) <= reach);
            if (near.length > most) { most = near.length; best = near; }
        }
        return best;
    }

    // ---- geometry ----------------------------------------------------------
    // "Stand behind this vector and look up it." The one composition primitive.
    yawAlong(dx, dz) {
        return Math.atan2(-dx, -dz);
    }
    // Shortest signed distance between two angles. Comparing raw radians would call
    // 359 degrees and 1 degree a two-turn difference.
    angleGap(a, b) {
        let d = a - b;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return d;
    }
    snapYaw(a) {
        const s = Math.round(a / DIR_YAW_STEP) * DIR_YAW_STEP;
        return ((s % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    }
    centroid(list) {
        if (!list || !list.length) return null;
        let x = 0, z = 0;
        for (const u of list) { x += u.x; z += u.z; }
        return { x: x / list.length, z: z / list.length };
    }
    spread(list, c) {
        let r = 0;
        for (const u of list) r = Math.max(r, Math.hypot(u.x - c.x, u.z - c.z));
        return r;
    }

    livePlayers() {
        const g = this.game;
        return (g.aiManager ? g.aiManager.aiPlayers : []).filter(a => !g.isPlayerEliminated(a));
    }

    // The most interesting thing that is NOT this subject, for the horizon. A shot
    // of workers is a shot of workers; the same shot with a rival's town beyond it
    // is the state of the match. Prefers an enemy Town Center, then any enemy
    // building, and gives up rather than aiming at nothing in particular.
    horizonFor(owner, from) {
        let best = null, bestD = Infinity;
        for (const ai of this.livePlayers()) {
            if (ai === owner) continue;
            const tc = ai.buildings.find(b => b.type === 'town_center' && b.health > 0)
                || ai.buildings.find(b => b.health > 0);
            if (!tc) continue;
            const d = Math.hypot(tc.x - from.x, tc.z - from.z);
            // Not the nearest outright: something 60 units away is not "the distance".
            if (d > 90 && d < bestD) { bestD = d; best = tc; }
        }
        return best;
    }

    // Where a group is headed, from its own move orders rather than sampled
    // velocity — a marching army carries targetX/targetZ, and reading the order
    // is both cheaper and steadier than differencing positions across frames.
    heading(units) {
        let dx = 0, dz = 0, n = 0;
        for (const u of units) {
            if (u.targetX == null || u.targetZ == null) continue;
            const ax = u.targetX - u.x, az = u.targetZ - u.z;
            if (Math.hypot(ax, az) < 6) continue;      // arrived; not marching
            dx += ax; dz += az; n++;
        }
        if (!n) return null;
        const L = Math.hypot(dx, dz) || 1;
        return { x: dx / L, z: dz / L, marching: n };
    }

    // A lone unit a long way from home and still going: a scout.
    //
    // NOT task === 'scouting'. That flag is set only for WORKERS --
    //     scout.task = scout.type === 'worker' ? 'scouting' : null
    // because its job is keeping a worker out of the harvest rota, and a champion
    // needs no such excuse. So the flag misses every military scout, which is the
    // common case. Geometry catches both: alone, far from its own town, moving,
    // and not on an errand.
    //
    // Excluding the errands matters. A worker walking to a distant node or out to
    // build a house looks identical from a distance, and neither is exploration --
    // though a worker explicitly marked scouting stays eligible whatever else it
    // is carrying.
    scoutOf(ai) {
        const home = ai.buildings.find(b => b.type === 'town_center' && b.health > 0) || ai.buildings[0];
        if (!home) return null;
        let best = null, bestD = 110;          // nearer than this is just the suburbs
        for (const u of ai.units) {
            if (u.health <= 0 || !u.isMoving) continue;
            if (u.targetX == null || u.targetZ == null) continue;
            if (u.task !== 'scouting') {
                if (u.harvestTarget || u.isHarvesting || u.isBuilding) continue;
                if (u.task === 'harvesting' || u.task === 'carrying'
                    || u.task === 'building' || u.task === 'farm_work') continue;
            }
            // Alone means ALONE: zero company, not "no crowd". Two together going
            // somewhere is a raid and follow/walk owns it -- but each of a pair sees
            // exactly ONE companion, so a "more than one" test waves every pair
            // through calling itself a scout.
            let near = 0;
            for (const o of ai.units) {
                if (o === u || o.health <= 0) continue;
                if (Math.hypot(o.x - u.x, o.z - u.z) < 30) { near++; break; }
            }
            if (near) continue;
            const d = Math.max(Math.hypot(u.x - home.x, u.z - home.z),
                               Math.hypot(u.targetX - home.x, u.targetZ - home.z));
            if (d > bestD) { bestD = d; best = u; }
        }
        return best;
    }

    // Stable encounter identities survive the approach and the fight. Old damage
    // is retained for diagnostics but cannot offer a new shot of empty ground.
    fights(now) {
        return this.liveFights(now).filter(f => f.active || f.imminent);
    }

    // WHAT is being hit, not just whether something is. A Wonder under attack is the
    // match being decided; a Town Center is a player being ended; a hut is a hut. They
    // all scored the same, so a skirmish with more swings in it could outrank the
    // assault that settled the game.
    siegeAt(f, now) {
        let best = null, w = 0;
        for (const [b, hp] of this._prevHp) {
            if (!b || b.health == null || b.health >= hp) continue;
            if (Math.hypot(b.x - f.x, b.z - f.z) > f.r + 70) continue;
            const v = b.isWonder ? 55 : (b.type === 'town_center' ? 40 : 22);
            if (v > w) { w = v; best = b; }
        }
        // Remembered for six seconds, because _prevHp only shows a DROP -- it compares
        // against the last look, so a building is "under attack" in the instant a blow
        // lands and not in the gaps between them. Read literally, an assault flickers
        // on and off several times a second, and the framing rule that keeps the
        // besieged building out of the way flickers with it: the camera would swing
        // right around the back the moment nobody happened to be swinging.
        const memo = (this._siege = this._siege || new Map());
        const key = Math.round(f.x / 70) + ':' + Math.round(f.z / 70);
        if (best) { memo.set(key, { b: best, w, until: now + 6000 }); return { b: best, w }; }
        const held = memo.get(key);
        if (held && held.until > now && held.b && held.b.health > 0) return { b: held.b, w: held.w };
        if (held) memo.delete(key);
        return { b: null, w: 0 };
    }

    // How built-up the ground is. A fight among buildings is a fight FOR something and
    // reads as one on screen -- rooftops, walls, a town to lose -- where the same
    // number of swings in open grass is two crowds bumping into each other.
    townAt(f) {
        let n = 0;
        for (const ai of this.livePlayers()) {
            for (const b of ai.buildings) {
                if (b.health > 0 && Math.hypot(b.x - f.x, b.z - f.z) <= 70) n++;
            }
        }
        return n;
    }

    // ---- candidates --------------------------------------------------------
    candidates(now) {
        const g = this.game, out = [];
        this.scanThreats(now);
        // Hints are plain points. Evaluating a shot factory early would consume
        // close-up cooldowns, advance the camera angle or modify a queue.
        const push = (type, key, score, make, point) => out.push({ type, key, score, make,
            ground: point && { x: point.x, z: point.z } });

        // A fight is the show -- and each fight is its OWN candidate, so two at once
        // compete for the camera instead of averaging into the empty ground between
        // them. Keyed by where it is happening, coarsely, so the same battle keeps its
        // identity across shots while a different one is a different subject.
        for (const f of this.fights(now)) {
            const key = f.key;
            const siege = this.siegeAt(f, now);
            const town = this.townAt(f);
            push(f.imminent ? 'imminent' : 'brawl', key,
                 f.score + Math.min(18, town * 3), () => {
                // A MONOTONIC count per fight, not a count of the last six shots. The
                // window saturates during a long battle -- every slot already holds this
                // key, so the number stopped changing and the "new" shot came back on
                // the SAME angle. All that moved was the six degrees of pan snapping
                // back to its start, which is not a cut and not a hold: it is a stutter.
                // Counting the fight's own shots means every return is a real angle.
                this._shotNo = this._shotNo || {};
                const nth = (this._shotNo[key] = (this._shotNo[key] || 0) + 1);
                // Where to stand. With a building under attack the answer is not "any
                // of four sides": stand OPPOSITE it, so the thing being fought over sits
                // BEYOND the melee rather than between the camera and it. A Town Center
                // is tall and wide and will happily fill the frame with roof while the
                // fight happens behind it. Vary within a quarter-turn of that so the
                // coverage still changes without ever swinging around the back.
                const facing = siege.b
                    ? this.yawAlong(siege.b.x - f.x, siege.b.z - f.z)
                    : Math.PI / 4;
                const vary = siege.b ? ((nth % 3) - 1) * (Math.PI / 4) : (nth % 4) * (Math.PI / 2);
                return {
                    x: f.x, z: f.z,
                    yaw: this.snapYaw(facing + vary),
                    halfH: this.fightHalf(f),
                    subject: { kind: 'point', x: f.x, z: f.z, combat: true, key }
                };
            }, f);
            Object.assign(out[out.length - 1], { priority: f.priority, encounter: f.encounter });
            // Inside the fight: a fighter, close (b1010) -- once the battle has had its
            // usual angle twice, and then not again for a while.
            this._closeFight = this._closeFight || {};
            if ((this._shotNo && this._shotNo[key] || 0) >= 2
                && now - (this._closeFight[key] || -Infinity) > DIR_CLOSE_FIGHT_EVERY * this.lapse) {
                let fighter = null, best = Infinity;
                for (const ai of this.livePlayers()) for (const u of ai.units) {
                    if (u.health <= 0 || u.type === 'worker' || u.unitType === 'support' || !u.isAttacking || !u.attackTarget) continue;
                    const d = Math.hypot(u.x - f.x, u.z - f.z) + (u.isMoving ? 6 : 0);
                    if (d < best && d < (f.r || 10) + 8) { best = d; fighter = u; }
                }
                const pose = fighter ? this.closeupPose(fighter) : null;
                if (pose) {
                    push('clash', key + ':close', f.score - 4, () => { this._closeFight[key] = now; pose.x = fighter.x; pose.z = fighter.z; return pose; }, fighter);
                    Object.assign(out[out.length - 1], { priority: f.priority, encounter: f.encounter });
                }
            }
        }

        for (const ai of this.livePlayers()) {
            const bs = ai.buildings.filter(b => b.health > 0);
            const mil = ai.units.filter(u => u.health > 0 && u.type !== 'worker');
            const wrk = ai.units.filter(u => u.health > 0 && u.type === 'worker');

            // Something of theirs is being hit: show it from ITS side, looking out at
            // what is doing the hitting. The most dramatic shot in the game and the
            // cheapest to compose.
            for (const b of bs) {
                const prev = this._prevHp.get(b);
                this._prevHp.set(b, b.health);
                if (prev == null || b.health >= prev) continue;
                const threat = this.nearestEnemyTo(ai, b);
                if (!threat) continue;
                push('pov', 'pov:' + ai.id + ':' + (b.id || b.type), 92 + (b.isWonder ? 12 : 0), () => {
                    const dx = threat.x - b.x, dz = threat.z - b.z;
                    const L = Math.hypot(dx, dz) || 1;
                    return {
                        // Sit the building in the near frame and look past it.
                        x: b.x + (dx / L) * 14, z: b.z + (dz / L) * 14,
                        yaw: this.snapYaw(this.yawAlong(dx, dz)),
                        halfH: this.fitted(Math.max(18, Math.min(50, L * 0.6 + 10))),
                        subject: { kind: 'ent', ent: b }, second: threat
                    };
                }, b);
            }

            // A Wonder is a countdown everyone can see. Worth its own beat.
            const wonder = bs.find(b => b.isWonder);
            if (wonder) {
                push('wonder', 'wonder:' + ai.id, 78, () => {
                    const h = this.horizonFor(ai, wonder);
                    return {
                        x: wonder.x, z: wonder.z,
                        yaw: this.snapYaw(h ? this.yawAlong(h.x - wonder.x, h.z - wonder.z) : 0),
                        halfH: 48, subject: { kind: 'ent', ent: wonder }
                    };
                }, wonder);
            }

            // An army crossing the map. Two ways to shoot it, alternating: a wide
            // frame that holds the army AND where it is going, and a low one just
            // behind them, which is what walking with them looks like.
            const cluster = g._biggestArmyCluster ? g._biggestArmyCluster(ai) : null;
            if (cluster && cluster.length >= 2) {
                const head = this.heading(cluster);
                if (head && head.marching >= 2) {
                    const c = this.centroid(cluster);
                    const wide = this.recent.filter(k => k.startsWith('march:' + ai.id)).length % 2 === 0;
                    push(wide ? 'follow' : 'walk', 'march:' + ai.id, 58 + Math.min(20, cluster.length * 2), () => ({
                        x: c.x, z: c.z,
                        yaw: this.snapYaw(this.yawAlong(head.x, head.z)),
                        halfH: wide ? this.fitted(Math.max(28, this.spread(cluster, c) * 1.4 + 16)) : 20,
                        subject: { kind: 'units', units: cluster }
                    }), c);
                }
            }

            // Exploration is most of what a model does early and none of it was
            // ever on camera: one unit, walking into the dark, which is the shot the
            // whole "walk along behind them" idea was about. Framed from behind and
            // looking up its heading, so the screen shows what it is about to find
            // rather than where it has been.
            const scout = this.scoutOf(ai);
            if (scout) {
                push('scout', 'scout:' + ai.id, 64, () => {
                    const dx = scout.targetX - scout.x, dz = scout.targetZ - scout.z;
                    const far = Math.hypot(dx, dz) > 6;
                    return {
                        x: scout.x, z: scout.z,
                        yaw: this.snapYaw(far ? this.yawAlong(dx, dz) : 0),
                        halfH: 26, subject: { kind: 'units', units: [scout] }
                    };
                }, scout);
            }

            // A face, now and then (b1010).
            if (now - (this._lastClose == null ? -Infinity : this._lastClose) > DIR_CLOSE_EVERY * this.lapse) {
                let pick = null, pose = null;
                for (const c of this.closeupSubject(ai, scout)) { pose = this.closeupPose(c.u); if (pose) { pick = c; break; } }
                if (pose) push('closeup', 'close:' + ai.id + ':' + pick.kind, 66, () => {
                    this._lastClose = now;
                    pose.x = pick.u.x; pose.z = pick.u.z;
                    // A harvester is filmed from where the shot began (asp67, b1019): the
                    // camera stays put and turns to follow it, as a person standing there
                    // would, instead of travelling along beside it to the drop-off.
                    if (pick.kind === 'work' && pick.u.isHarvesting) pose.eye = this.closeupEye(pose);
                    return pose;
                }, pick.u);
            }

            // Something new going up, shown once, with a slow push in.
            const site = [...bs].reverse().find(b => b.underConstruction && !this._sites.has(b.id || b));
            if (site) {
                push('site', 'site:' + ai.id + ':' + (site.id || bs.length), 48, () => {
                    this._sites.add(site.id || site);
                    const h = this.horizonFor(ai, site);
                    return {
                        x: site.x, z: site.z,
                        yaw: this.snapYaw(h ? this.yawAlong(h.x - site.x, h.z - site.z) : Math.PI / 4),
                        halfH: 34, subject: { kind: 'ent', ent: site }
                    };
                }, site);
            }

            // The economy, which is most of what an RTS actually is: a real crowd of
            // gatherers, with a rival's town on the horizon so the shot says who is
            // ahead rather than just "here are some workers".
            if (wrk.length >= 4) {
                const c = this.centroid(wrk);
                push('economy', 'eco:' + ai.id, 32 + Math.min(14, wrk.length), () => {
                    const busy = this.crowd(wrk, DIR_CROWD_REACH), at = this.centroid(busy);
                    const h = this.horizonFor(ai, at);
                    return {
                        x: at.x, z: at.z,
                        yaw: this.snapYaw(h ? this.yawAlong(h.x - at.x, h.z - at.z) : 0),
                        halfH: this.fitted(Math.max(26, Math.min(DIR_TOWN_HALF, this.spread(busy, at) + 12))),
                        subject: { kind: 'units', units: busy }
                    };
                }, c);
            }

            // The fallback, and the old behaviour: their town. Still worth showing,
            // just no longer the only thing on the menu.
            const tc = bs.find(b => b.type === 'town_center') || bs[0];
            if (tc) {
                push('establish', 'base:' + ai.id, 26, () => {
                    const h = this.horizonFor(ai, tc);
                    return {
                        x: tc.x, z: tc.z,
                        yaw: this.snapYaw(h ? this.yawAlong(h.x - tc.x, h.z - tc.z) : Math.PI / 4),
                        halfH: this.fitted(DIR_TOWN_HALF), subject: { kind: 'ent', ent: tc }
                    };
                }, tc);
            }

            // An age-up is a fact worth comparing everyone on, so it starts a sweep.
            const age = this._prevAge.get(ai.id);
            this._prevAge.set(ai.id, ai.age);
            if (age && age !== ai.age) this.compareQueue = this.livePlayers().slice();
        }

        // Two seats walking into each other. Not a fight -- a fight is already the
        // highest-scoring thing here -- but the moment BEFORE one, which is otherwise
        // invisible: a scout cresting onto somebody's border, two armies finding each
        // other in open ground. game.detectContacts() maintains this feed for the
        // CONTACT lines the models read; the camera is its second reader, and it asks a
        // slightly different question -- near misses count, whether or not anybody
        // actually looked.
        //
        // Scored to lose to a brawl and beat everything else, which is the rule asp67
        // set: battle footage overrides, nothing else does.
        // Only what is still true. A viewer's entries stand until that viewer is
        // scanned again -- about a second at four seats, longer at more -- so without an
        // age check the camera can cut to a meeting that finished while it waited its
        // turn in the round-robin.
        const feed = (g._contactFeed || []).filter(c =>
            c && c.mine && c.target && (now - (c.at || 0)) < 3000);
        if (feed.length && now - (this._lastContactShot || 0) > DIR_CONTACT_COOLDOWN_MS * this.lapse) {
            this._contactPairAt = this._contactPairAt || {};
            for (const c of feed) {
                const pair = [c.viewer.id, c.other.id].sort().join('~');
                if (now - (this._contactPairAt[pair] || 0) < DIR_CONTACT_PAIR_COOLDOWN_MS * this.lapse) continue;
                const mine = c.mine, them = c.target;
                if (mine.health <= 0 || them.health <= 0) continue;
                push('contact', 'contact:' + pair, 90, () => {
                    this._lastContactShot = now;
                    this._contactPairAt[pair] = now;
                    const dx = them.x - mine.x, dz = them.z - mine.z;
                    const L = Math.hypot(dx, dz) || 1;
                    return {
                        // Framed on OUR unit and looking up the gap, so the rival comes
                        // into the shot as it closes rather than the pair being framed
                        // as equals from a distance that fits them both.
                        //
                        // This used to sit a third of the way along the gap and open the
                        // frame wide enough to hold both -- up to halfH 80 against the
                        // scout shot's 26, so the cut FROM a scout was a three-fold pull
                        // back at the exact moment the interesting thing had just been
                        // found. Nudged toward the rival rather than centred on it, and
                        // held near the scout's own framing.
                        // Opened BETWEEN them, not on our unit: at a hundred units of
                        // gap a frame centred on the scout leaves the thing it just
                        // found off the top of the screen, and a shot about a meeting
                        // with one party missing is a shot of somebody staring at grass.
                        // The shot TRACKS our unit, so it eases onto the scout over the
                        // next second anyway while the rival closes -- the midpoint is
                        // where it starts, not where it stays.
                        x: mine.x + dx * 0.5,
                        z: mine.z + dz * 0.5,
                        yaw: this.snapYaw(this.yawAlong(dx, dz)),
                        // Round the scout shot's 26: a little closer for a meeting at arm's
                        // length, a little wider for one across a valley.
                        halfH: this.fitted(Math.max(18, Math.min(30, 16 + L * 0.15))),
                        subject: { kind: 'ent', ent: mine }, second: them
                    };
                }, { x: (mine.x+them.x)/2, z: (mine.z+them.z)/2 });
                break;   // one contact shot offered at a time, the closest
            }
        }

        // The comparison beats: a sweep of every camp at an IDENTICAL pose, and a
        // periodic pull back to the whole island. Both exist for the same reason —
        // four economies are only legible against each other.
        const calm = this._lastStrike == null || now - this._lastStrike >= DIR_WIDE_CALM_MS * this.lapse;
        if (calm && this.compareQueue.length) {
            const ai = this.compareQueue[0];
            const tc = ai.buildings.find(b => b.type === 'town_center' && b.health > 0);
            if (tc) {
                push('compare', 'cmp:' + ai.id, 84, () => {
                    this.compareQueue.shift();
                    return { x: tc.x, z: tc.z, yaw: 0, halfH: this.fitted(DIR_COMPARE_HALF), subject: { kind: 'ent', ent: tc } };
                }, tc);
            } else this.compareQueue.shift();
        }
        if (calm && now - this.lastOverview > DIR_OVERVIEW_EVERY * this.lapse) {
            push('overview', 'overview', 88, () => {
                this.lastOverview = now;
                const size = (g.terrain && g.terrain.size) || 800;
                // The island fitted to the screen, as the analyzer's opening shot is (b1047).
                // A fixed 62% of the map is near the zoom limit and, on a wide monitor, left
                // the island in a third of the screen.
                const r = g.renderer;
                const halfH = r && typeof r.wholeMapHalf === 'function' ? r.wholeMapHalf(DIR_SHOTS.overview.pitch) : size * 0.62;
                return { x: 0, z: 0, yaw: 0, halfH, subject: { kind: 'point', x: 0, z: 0 } };
            });
        }
        return out;
    }

    nearestEnemyTo(owner, b) {
        let best = null, bestD = 260;
        for (const ai of this.livePlayers()) {
            if (ai === owner) continue;
            for (const u of ai.units) {
                if (u.health <= 0) continue;
                const d = Math.hypot(u.x - b.x, u.z - b.z);
                if (d < bestD) { bestD = d; best = u; }
            }
        }
        return best;
    }

    // ---- close-ups ---------------------------------------------------------
    // One unit, from in front at a three-quarter angle (the camera turned 0.6 rad off
    // its facing), low, aimed at its chest. A rider sits higher: aimed higher, framed a
    // little wider. asp67 chose the angle on a posed preview (1 Oct 2026), then pulled
    // the camera back until the unit fills a quarter of the screen height (b1014).
    closeupPose(u) {
        const r = this.game.renderer;
        const facing = r && r.unitFacing ? r.unitFacing(u) : 0;
        const rider = u.unitType === 'cavalry';
        const halfH = rider ? 5.1 : 3.6;
        const yaws = this.clearCloseupYaws(u, facing, halfH);
        if (!yaws.length) return null;
        return { x: u.x, z: u.z, yaw: yaws[0], yaws, halfH, lookY: rider ? 1.9 : 1.0,
                 closeup: true, subject: { kind: 'units', units: [u] } };
    }
    // Where the camera of a close-up pose stands: the eye M3D.dimetricView would place
    // for it, with the renderer's 20-degree field of view.
    // Its height is one in the world (build 1580): measured from the ground under the subject, a
    // standing camera went up and down with him over every hill.
    closeupEye(pose) {
        const pitch = pose.tilt != null ? pose.tilt : DIR_SHOTS.closeup.pitch, dist = pose.halfH / DIR_LENS;
        const land = (this.game.renderer && this.game.renderer._land) || null;
        return [pose.x + Math.cos(pitch) * Math.sin(pose.yaw) * dist,
                (land ? land.at(pose.x, pose.z) : 0) + (pose.lookY || 0) + Math.sin(pitch) * dist,
                pose.z + Math.cos(pitch) * Math.cos(pose.yaw) * dist];
    }
    // A close-up needs a clear line to its subject: a woodcutter faces its tree, so the
    // camera "in front" of it filmed bark. The strip from the unit to the camera is
    // checked against trees, resource nodes and buildings, for the front three-quarter
    // view to either side first and then a profile. Every clear one, the best first.
    clearCloseupYaws(u, facing, halfH) {
        const g = this.game;
        const reach = halfH / DIR_LENS + 1;   // where the eye stands, horizontally
        const near = [];
        for (const n of ((g.terrain && g.terrain.resources) || [])) {
            if (!(n.amount > 0)) continue;
            const r = n.type === 'wood' ? 1.4 : n.type === 'food' ? 1.2 : 2.6;
            if (Math.hypot(n.x - u.x, n.z - u.z) < reach + r) near.push({ x: n.x, z: n.z, r });
        }
        for (const b of (g.getAllBuildings ? g.getAllBuildings() : [])) {
            if (!(b.health > 0)) continue;
            const fp = b._grassFootprint, r = fp ? Math.max(fp.ex, fp.ez) : (b.isWonder ? 12 : 4.5);
            if (Math.hypot(b.x - u.x, b.z - u.z) < reach + r) near.push({ x: b.x, z: b.z, r });
        }
        const clear = [];
        for (const off of [0.6, -0.6, 1.2, -1.2]) {
            const yaw = facing + off, dx = Math.sin(yaw), dz = Math.cos(yaw);
            const blocked = near.some(o => {
                const ox = o.x - u.x, oz = o.z - u.z, t = ox * dx + oz * dz;
                if (t < 0.4 || t > reach) return false;          // behind the unit, or past the eye
                return Math.abs(ox * dz - oz * dx) < o.r + 0.6;  // within the strip
            });
            if (!blocked) clear.push(yaw);
        }
        return clear;
    }
    // Who to show close in a calm phase: the seat's lone scout, the unit at the head of
    // its marching army, or a worker at work -- in that order of interest.
    // The first of them with a clear view wins (closeupPose); a blocked one is passed by.
    closeupSubject(ai, scout) {
        const out = [];
        if (scout) out.push({ u: scout, kind: 'scout' });
        const cluster = this.game._biggestArmyCluster ? this.game._biggestArmyCluster(ai) : null;
        const head = cluster && cluster.length >= 2 ? this.heading(cluster) : null;
        if (head && head.marching >= 2) {
            // The front ranks first: furthest along the march.
            const along = u => u.x * head.x + u.z * head.z;
            cluster.slice().sort((a, b) => along(b) - along(a)).slice(0, 3).forEach(u => out.push({ u, kind: 'march' }));
        }
        let n = 0;
        for (const w of ai.units) {
            if (n >= 6) break;
            if (w.health > 0 && w.type === 'worker' && (w.isHarvesting || w.isBuilding) && !w.isMoving) { out.push({ u: w, kind: 'work' }); n++; }
        }
        return out;
    }

    // ---- the sky (build 1523) ------------------------------------------------
    // Lets the sky into a calm shot that is about to begin, where there is one: DIR_SKY. It
    // changes the shot's angle and nothing else, and leaves it alone when the subject would
    // not be seen from down there, or no sky is drawn (Low, and Simple lighting).
    openToSky(type, key, pose) {
        const want = Object.hasOwn(DIR_SKY, type) ? DIR_SKY[type] : null, r = this.game.renderer;
        if (!want || !r || typeof r._skyOn !== 'function' || !r._skyOn()) return pose;
        // A contact goes on from the scout's shot a second earlier: at the same height.
        if (type === 'contact' && this.shot && this.shot.type === 'scout' && this.shot.pose.tilt == null) return pose;
        const RAD = Math.PI / 180, close = !!pose.closeup;
        const name = type + ':' + (close ? '' : key.split(':')[1]), due = !want.turns || this._skyDue.has(name);
        const body = this.lowBody(r), tries = [];
        if (body) {
            const at = this.yawAlong(body.x, body.z), aside = DIR_BODY.aside * RAD;
            if (close) {
                // A face is filmed from one of its clear sides: one that has the disc behind it.
                const half = Math.atan(DIR_LENS * (this.aspect() || 16 / 9)) * 0.85;
                for (const yaw of pose.yaws || []) if (Math.abs(this.angleGap(yaw, at)) < half) tries.push({ yaw, body: body.name });
            } else {
                // Now left of the middle, now right of it: two towns in a row under the same moon
                // would otherwise be one picture.
                const side = -(this._bodySide || -1);
                for (const by of [side, -side]) if (Math.abs(this.angleGap(at + by * aside, pose.yaw)) <= want.turn * RAD) tries.push({ yaw: at + by * aside, body: body.name, side: by });
            }
        }
        if (due) for (const turn of close || !want.turn ? [0] : [0, DIR_YAW_STEP, -DIR_YAW_STEP]) tries.push({ yaw: pose.yaw + turn });
        for (const t of tries) {
            const tilt = (t.body ? DIR_BODY.tilt : want.tilt) * RAD, drop = want.drop || 0;
            if (!this.clearView(pose, t.yaw, tilt, drop)) continue;
            pose.yaw = t.yaw; pose.tilt = tilt;
            if (drop) pose.drop = drop;
            if (t.body) pose.body = t.body;
            if (t.side) this._bodySide = t.side;
            if (pose.eye) pose.eye = this.closeupEye(pose);
            this._skyDue.delete(name);
            return pose;
        }
        if (want.turns) this._skyDue.add(name);
        return pose;
    }
    aspect() {
        const c = this.game.renderer && this.game.renderer.canvas;
        return c && c.clientHeight > 0 ? c.clientWidth / c.clientHeight : 0;
    }
    // The sun or the moon, if it will stand low over the sea half way through a calm shot:
    // which one, and which way it lies. The day goes by real seconds, whatever the match's speed.
    lowBody(r) {
        const H = r._heavens;
        if (!H) return null;
        const on = DIR_BODY.pace * 4 * Math.min(3, this.lapse);
        // `dawn`: from the middle of the night to noon. The sun climbs then and the moon sinks.
        for (const [name, b, climbs] of [['sun', H.sun, H.dawn], ['moon', H.moon, !H.dawn]]) {
            const el = b.el + (climbs ? on : -on);
            if (el >= DIR_BODY.low && el <= DIR_BODY.high && b.el <= DIR_BODY.high) return { name, x: b.dir[0], z: b.dir[2] };
        }
        return null;
    }
    // Whether the subject would be seen from there: the line from the eye to each part of it
    // against the trees, the buildings and the lie of the land before it. Units on their way
    // are asked for where they will be a little later, too: the camera goes with them.
    clearView(pose, yaw, tilt, drop) {
        const g = this.game, land = (g.renderer && g.renderer._land) || null, up = (x, z) => land ? land.at(x, z) : 0;
        const dist = pose.halfH / DIR_LENS, dx = Math.sin(yaw), dz = Math.cos(yaw);
        const eye = { x: pose.x + Math.cos(tilt) * dx * dist, z: pose.z + Math.cos(tilt) * dz * dist,
            y: up(pose.x, pose.z) + (pose.lookY || 0) + drop * pose.halfH + Math.sin(tilt) * dist };
        const s = pose.subject || {}, points = [], own = new Set(), units = (s.units || []).filter(u => u.health > 0);
        const built = this.livePlayers().flatMap(p => p.buildings);   // the seats' own: over a replay the game has none
        const tall = b => (b._engine && b._engine.height) || (b.isWonder ? 16 : 5);
        const wide = b => b._grassFootprint ? Math.max(b._grassFootprint.ex, b._grassFootprint.ez) : (b.isWonder ? 12 : 4.5);
        const unit = u => {
            points.push({ x: u.x, z: u.z, h: 1.2 });
            const tx = (u.targetX != null ? u.targetX : u.x) - u.x, tz = (u.targetZ != null ? u.targetZ : u.z) - u.z, far = Math.hypot(tx, tz);
            if (u.isMoving) for (const on of [12, 24, 36]) if (far > on) points.push({ x: u.x + tx / far * on, z: u.z + tz / far * on, h: 1.2, mx: tx / far * on, mz: tz / far * on });
        };
        for (let i = 0, step = Math.max(1, units.length / 12); i < units.length; i += step) unit(units[Math.floor(i)]);
        for (const e of [s.kind === 'ent' ? s.ent : null, pose.second]) {
            if (!e) continue;
            if (!built.includes(e)) { unit(e); continue; }
            own.add(e);
            const h = tall(e) * 0.5, w = wide(e) * 0.6;
            for (const k of [-1, 0, 1]) points.push({ x: e.x + dz * w * k, z: e.z - dx * w * k, h });
        }
        if (!points.length) return true;
        const near = o => points.some(p => Math.hypot(o.x - p.x, o.z - p.z) < DIR_CLEAR_REACH), before = [];
        for (const n of ((g.terrain && g.terrain.resources) || []))
            if (n.type === 'wood' && n.amount > 0 && near(n)) before.push({ x: n.x, z: n.z, r: pose.closeup ? DIR_TREE.near : DIR_TREE.r, top: up(n.x, n.z) + DIR_TREE.h });
        for (const b of built)
            if (b.health > 0 && !own.has(b) && near(b)) before.push({ x: b.x, z: b.z, r: wide(b) * 0.9, top: up(b.x, b.z) + tall(b) * 0.85 });
        let seen = 0;
        for (const p of points) {
            const y = up(p.x, p.z) + p.h, ex = eye.x + (p.mx || 0) - p.x, ez = eye.z + (p.mz || 0) - p.z, D = Math.hypot(ex, ez) || 1, ux = ex / D, uz = ez / D, rise = (eye.y - y) / D;
            const reach = Math.min(DIR_CLEAR_REACH, D);
            let hidden = before.some(o => {
                const ox = o.x - p.x, oz = o.z - p.z, t = ox * ux + oz * uz;
                return t > 0.5 && t < reach && Math.abs(ox * uz - oz * ux) < o.r && y + rise * t < o.top;
            });
            for (let t = 6; land && !hidden && t < reach; t += 6) hidden = up(p.x + ux * t, p.z + uz * t) > y + rise * t;
            if (!hidden) seen++;
        }
        return seen >= points.length * (units.length === 1 ? DIR_CLEAR_LONE : DIR_CLEAR_SHARE);
    }

    // ---- scoring -----------------------------------------------------------
    // Novelty and fairness are the difference between a director and a loop. The
    // old tour rotated strictly, which is fair and predictable in the boring way;
    // this pays for airtime nobody has had lately and charges for repeats.
    adjust(c, now) {
        let s = c.score;
        const repeats = this.recent.filter(k => k === c.key).length;
        // A battle that is STILL GOING is not a repeat, it is a continuation. The flat
        // penalty took a live siege from 100 to 22 after three shots and handed the
        // camera to the whole-map overview at 88 -- the least useful thing on screen
        // while a town is being taken. Live action decays, but only so far; it stops
        // being a candidate at all when the fighting stops, which is the honest way
        // for it to end.
        const live = c.type === 'brawl' || c.type === 'pov' || c.type === 'imminent';
        s -= live ? Math.min(24, repeats * 8) : repeats * 26;
        const owner = c.encounter ? null : c.key.split(':')[1];
        if (owner) {
            const seen = this.lastSeen.get(owner) || 0;
            s += Math.min(22, (now - seen) / 4000);
        }
        return s;
    }

    // ---- the loop ----------------------------------------------------------
    update(now) {
        const g = this.game;
        this._matchWatch();

        // The spectator picked something: that outranks every opinion here.
        if (g._camFollow) {
            const pos = g._resolveCamSubject(g._camFollow);
            if (pos) {
                if (!this.shot || this.shot.type !== 'selected' || this.shot.subject !== g._camFollow) {
                    this.shot = this.begin('selected', 'selected', 999, {
                        x: pos.x, z: pos.z, yaw: this.snapYaw(g.renderer._yaw),
                        halfH: g._subjectZoom(g._camFollow), subject: g._camFollow
                    }, now);
                }
            } else g._camFollow = null;
        }

        const expired = !this.shot || now >= this.shot.until;
        if (expired || now >= this._nextEval) {
            this._nextEval = now + 100;
            const cands = this.candidates(now)
                .map(c => ({ ...c, adj: this.adjust(c, now) }))
                .sort((a, b) => (b.priority || 0) - (a.priority || 0) || b.adj - a.adj);
            this.debugRows = cands.slice(0, 6);
            const top = cands[0];
            // Warm a likely *different* view while the current shot is held.
            // No forecast is needed for shots without a known destination.
            const next = cands.find(c => c.ground && c.key !== this.shot?.key);
            g.renderer?._grass?.anticipate?.(next?.ground);
            if (top) {
                const age = this.shot ? now - this.shot.born : Infinity;
                const margin = DIR_INTERRUPT_MARGIN * (this.lapse > 1 ? 2 : 1);
                // A close-up is offered once (its cool-down starts as it is taken), so while
                // it runs it is no longer among the candidates. Counted as present, at its own
                // priority and score, until its time is up: otherwise the fight it was cut
                // from took the camera straight back and the face was never seen.
                const closeRunning = this.shot && (this.shot.type === 'closeup' || this.shot.type === 'clash') && !expired;
                const current = this.shot && (cands.find(c => c.key === this.shot.key)
                    || (closeRunning ? { key: this.shot.key, priority: this.shot.priority || 0, adj: this.shot.score } : undefined));
                const priority = top.priority || 0, currentPriority = current?.priority || 0;
                const lastHit = this.shot?.subject?.combat
                    ? this.encounters.find(e => e.key === this.shot.key)?.lastHit : null;
                // Leave time to read the outcome after the final strike. This is
                // viewer time, independent of simulation speed or timelapse pace.
                // Keep the aftermath out of the candidate list: it must never
                // compete with actual fighting elsewhere or attract a fresh cut.
                const aftermath = lastHit != null && now < lastHit + 2000 && currentPriority < 2;
                const speed = g.effectiveSimSpeed ? g.effectiveSimSpeed() : 1;
                const fightHold = Math.max(300, 800 / speed);
                const urgent = priority > currentPriority
                    && (currentPriority < 2 || priority === 3 || age >= fightHold);
                const different = !this.shot || top.key !== this.shot.key;
                const sameCombat = !different && priority > 0;
                const ended = this.shot?.subject?.combat && !current && age >= 350;
                // Compare against what is on screen NOW, not its score when it began.
                let better = (!aftermath || (different && priority >= 2)) && (!this.shot || urgent || ended
                    || (expired && (!sameCombat || top.type === 'brawl'))
                    || (different && age >= (priority >= 2 ? fightHold : DIR_MIN_SHOT_MS * this.lapse)
                        && priority >= currentPriority && top.adj > (current?.adj || 0) + (priority >= 2 ? 12 : margin)));
                // A face needs two seconds to read: nothing of the same urgency or less cuts a
                // close-up sooner. Something more urgent (a Town Center about to fall) still can.
                if (closeRunning && age < 2000 * this.lapse && priority <= (this.shot.priority || 0)) better = false;
                // Reading: a bubble is on screen. Nothing but a battle cuts away from it,
                // and a shot that runs out while one is up is held on, up to the cap.
                const reading = this.shot && this.shot.type !== 'selected' && this.readingHold()
                    && now < (this.shot.planned || this.shot.until) + DIR_READING_CAP_MS * this.lapse;
                if (reading && priority < 2) {
                    better = false;
                    if (expired) this.shot.until = now + 250;
                }
                if (better && (!this.shot || this.shot.type !== 'selected' || !g._camFollow)) {
                    const pose = top.make();
                    if (pose) {
                        this.openToSky(top.type, top.key, pose);
                        // Why the camera went, and what it passed over: for the camera's
                        // record in the transcript (js/camera-log.js), read by nothing here.
                        const why = !this.shot ? 'start' : urgent ? 'urgent' : ended ? 'ended' : expired ? 'next' : 'better';
                        this.shot = this.begin(top.type, top.key, top.adj, pose, now);
                        this.shot.priority = priority;
                        this.shot.why = why;
                        this.shot.over = cands.filter(c => c !== top && c.key !== top.key).slice(0, 3)
                            .map(c => ({ shot: c.type, key: c.key, score: Math.round(c.adj) }));
                    }
                } else if (sameCombat && this.shot.type !== 'selected') {
                    this.shot.type = top.type;
                    this.shot.priority = priority;
                    // A continuing fight keeps its composition instead of cutting
                    // away or restarting the shot just because a timer elapsed.
                    this.shot.until = Math.max(this.shot.until, now + 1000);
                }
            }
        }
        if (!this.shot) return null;

        const spec = DIR_SHOTS[this.shot.type] || DIR_SHOTS.establish;
        const held = now - this.shot.born;

        // Track the subject — but only after the frame has been held long enough to
        // read. Moving the instant we cut is how a cut turns into a lurch.
        const settle = (spec.settle != null ? spec.settle : DIR_SETTLE_MS) * this.lapse;
        let follows = null;
        if (spec.track && held > settle) {
            const p = this.shot.subject ? g._resolveCamSubject(this.shot.subject) : null;
            if (p) follows = this.shot.subject;
            if (p) { this.shot.pose.x = p.x; this.shot.pose.z = p.z; }
            else if (this.shot.subject && this.shot.subject.combat) {
                // Follow the NEAREST fight, not the mean of every fight on the map.
                // Tracking the global centroid is what made a two-battle map swing the
                // camera between them for the whole shot.
                const best = this.fights(now).find(f => f.key === this.shot.key);
                if (best) {
                    const pose = this.shot.pose, half = this.fightHalf(best);
                    const dx = best.x - pose.x, dz = best.z - pose.z, off = Math.hypot(dx, dz);
                    const over = off - pose.halfH * DIR_FIGHT_SLACK;
                    if (over > 0) { pose.x += dx / off * over; pose.z += dz / off * over; }
                    if (Math.abs(half - pose.halfH) > pose.halfH * DIR_FIGHT_ZOOM_SLACK)
                        pose.halfH += (half - pose.halfH) * DIR_FIGHT_ZOOM_EASE;
                }
            }
        }
        // The arc. Only shots that declare a pan get one, so the economy half stays
        // still. Direction alternates per shot, or a run of cuts around one fight would
        // all sweep the same way and read as one long drift instead of several angles.
        if (spec.pan && held > settle) {
            const k2 = Math.min(1, (held - settle) / (2000 * this.lapse));
            this.shot.pose.yaw = this.shot.pose.yaw0 + this.shot.panDir * spec.pan * k2;
        }
        // The drift of a close shot (step B5): a few degrees round the subject, eased in and
        // out over the time the shot was planned for, the same way round as its arc would go.
        if (spec.drift && !this.shot.pose.eye) {
            const kd = Math.min(1, held / Math.max(1, this.shot.planned - this.shot.born));
            this.shot.pose.yaw = this.shot.pose.yaw0 + this.shot.panDir * spec.drift * kd * kd * (3 - 2 * kd);
        }
        // A slow tighten over the shot. Small on purpose: enough that the frame is
        // alive, not enough to notice as movement.
        const k = spec.push ? (1 - spec.push * Math.min(1, held / (this.shot.until - this.shot.born))) : 1;

        // Down where the sky is, the camera looks past its subject, not at it.
        const drop = this.shot.pose.drop, tilt = this.shot.pose.tilt;
        const cut = !this.shot.cutDone;
        this.shot.cutDone = true;
        if (cut && this.shot.type === 'brawl') this._checkCombatCut = true;
        return {
            x: this.shot.pose.x, z: this.shot.pose.z,
            yaw: this.shot.pose.yaw, pitch: tilt != null ? tilt : spec.pitch,
            halfH: this.shot.pose.halfH * k,
            lookY: drop ? drop * this.shot.pose.halfH * k : this.shot.pose.lookY || 0, closeup: !!this.shot.pose.closeup,
            eye: this.shot.pose.eye || null,
            focus: spec.focus || drop ? this.focusOf(spec, held) : null,
            follows,        // the subject the frame moves with, for the renderer to aim at
            cut
        };
    }

    // What should be sharp in the picture now (step B5): a place in the world and how much
    // of the focus effect the shot asks for. The subject, at the height the shot looks at;
    // (at the ground where it looks past it); in a shot with a second subject the place travels to it while the pull runs, and
    // stays on the first if the second has fallen. Null when the subject is gone.
    focusOf(spec, held) {
        const shot = this.shot, g = this.game;
        const p = (shot.subject && g._resolveCamSubject(shot.subject)) || shot.pose;
        const y = shot.pose.lookY || 1;
        let x = p.x, z = p.z;
        const to = shot.pose.second;
        if (spec.pull && to && to.health > 0) {
            const total = Math.max(1, shot.planned - shot.born);
            const t = Math.max(0, Math.min(1, (held / total - spec.pull[0]) / (spec.pull[1] - spec.pull[0])));
            const s = t * t * (3 - 2 * t);
            x += (to.x - x) * s; z += (to.z - z) * s;
        }
        return { x, y, z, amount: spec.focus || 0 };
    }

    // Is a decision bubble being read? The intent overlay says whether any bubble's point
    // is inside the view (one pinned to the edge for a point off screen does not count).
    readingHold() {
        const ui = this.game && this.game.ui;
        return !!(ui && typeof ui.intentBubblesInView === 'function' && ui.intentBubblesInView());
    }

    // Called after the renderer has applied the pose and rebuilt its camera.
    // Measuring the actual projection catches tracking lag and off-screen targets.
    measureCoverage(renderer, now) {
        const elapsed = this._coverageAt == null ? 0 : Math.min(250, now - this._coverageAt);
        this._coverageAt = now;
        const visible = new Set();
        const onScreen = p => {
            if (!p || p.health <= 0) return false;
            const screen = renderer.worldToScreen(p.x, 1, p.z);
            const w = renderer.canvas.clientWidth, h = renderer.canvas.clientHeight;
            return screen && screen.x >= w * 0.05 && screen.x <= w * 0.95
                && screen.y >= h * 0.05 && screen.y <= h * 0.95;
        };
        for (const f of this.fights(now)) {
            if (!f.active || this.shot?.type === 'selected') continue;
            const e = f.encounter;
            const pairs = e.threats.filter(t => t.eta === 0).map(t => [t.u, t.target])
                .concat(e.hits.map(h => [h.attacker, h.target]));
            if (!pairs.some(pair => pair.every(onScreen))) continue;
            visible.add(e.key);
            e.firstCovered ??= now;
            if (this._visibleEncounters?.has(e.key)) e.visibleMs += elapsed;
        }
        if (this._checkCombatCut && !visible.size) this.staleCombatCuts++;
        this._checkCombatCut = false;
        this._visibleEncounters = visible;
    }

    begin(type, key, score, pose, now) {
        const spec = DIR_SHOTS[type] || DIR_SHOTS.establish;
        const dur = (spec.dur[0] + Math.random() * (spec.dur[1] - spec.dur[0])) * this.lapse;
        this.recent.push(key);
        if (this.recent.length > DIR_RECENT) this.recent.shift();
        // Segment 1 of the key is the seat this shot is ABOUT, for every shot that is
        // about one seat. pov and site used to put a building id here instead, which
        // fed adjust() a name no seat answers to: the seat whose town was being taken
        // was on screen at score 92 and still collecting the full "not shown lately"
        // bonus, because nothing had marked it seen. Now they carry the owner too.
        const owner = key.split(':')[1];
        if (owner) this.lastSeen.set(owner, now);
        // ...and the same fact answers "whose map is this", which the spectator minimap
        // wants. Null for the shots that belong to nobody -- overview, a brawl, two
        // seats meeting -- and null is exactly the value that means "show every seat".
        const ais = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        const selectedOwners = type==='selected' ? [...new Set(
            (pose.subject?.kind==='ent'?[pose.subject.ent]:(pose.subject?.units||[]))
                .filter(e=>e&&e.health>0).map(e=>e.owner))] : [];
        const seatOwner=type==='selected'?(selectedOwners.length===1?selectedOwners[0]:null):owner;
        const who = seatOwner ? ais.find(a => a && a.id === seatOwner) : null;
        const seat = who && who.seat != null ? who.seat : null;

        // Which way the arc goes. It used to alternate every shot, which is right when
        // every shot is a new angle and wrong the moment two land on the same one: the
        // camera then drifts left, snaps back, drifts right, snaps back -- a see-saw
        // built out of two shots that should have been one. So the direction turns
        // around only when the SCENE does, and a shot that lands on the same angle and
        // the same place as the one before it is not a new scene at all: it carries the
        // drift forward from where it got to, and does not cut.
        const prev = this.shot;
        const same = prev && prev.key === key && !pose.body === !prev.pose.body
            && Math.abs(this.angleGap(pose.yaw, prev.pose.yaw0)) < 0.02
            && Math.hypot(pose.x - prev.pose.x, pose.z - prev.pose.z) < 30;
        pose.yaw0 = same ? prev.pose.yaw : pose.yaw;   // no snap-back on a continuation
        if (same) { pose.yaw = prev.pose.yaw; pose.tilt = prev.pose.tilt; pose.drop = prev.pose.drop; }   // nor a change of height
        return { type, key, score, pose, subject: pose.subject, seat, born: now,
                 until: now + dur, planned: now + dur, cutDone: !!same, joined: !!same,
                 panDir: prev ? (same ? prev.panDir : -prev.panDir) : 1 };
    }

    // ---- ?dir=1 ------------------------------------------------------------
    // Tuning a director blind is guesswork: every shot looks defensible on its own
    // and only the ranking explains why the boring one won. This shows the ranking.
    renderDebug(now) {
        let el = document.getElementById('dirDebug');
        if (!el) {
            el = document.createElement('div');
            el.id = 'dirDebug';
            el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9998;padding:8px 10px;'
                + 'background:rgba(11,16,23,0.92);color:#cfe;border:1px solid #4ecca3;border-radius:7px;'
                + 'font:11px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre;pointer-events:none';
            document.body.appendChild(el);
        }
        const s = this.shot;
        const left = s ? Math.max(0, Math.round((s.until - now) / 100) / 10) : 0;
        el.textContent = 'SHOT  ' + (s ? s.type + '  ' + s.key + '  ' + left + 's left' : '(none)')
            + (this.lapse > 1 ? '   [lapse ' + this.lapse + 'x -> ' + (Math.round(left / this.lapse * 10) / 10)
                                + 's on screen]' : '') + '\n'
            + (s ? 'pose  yaw ' + Math.round((s.pose.yaw * 180 / Math.PI)) + '°  halfH '
                 + Math.round(s.pose.halfH) + (s.pose.tilt != null ? '  sky' + (s.pose.body ? ' with the ' + s.pose.body : '') : '') + '\n' : '')
            + 'coverage  ' + this.coverage.length + ' finished, '
                + this.coverage.filter(e => e.firstCovered == null).length + ' missed, '
                + this.staleCombatCuts + ' empty combat cuts\n'
            + this.debugRows.map(c => '  ' + String(Math.round(c.adj)).padStart(4) + '  ' + c.type + '  ' + c.key).join('\n');
    }
}
