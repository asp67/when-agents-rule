'use strict';
// A rule-based seat plays with a model's hands (asp67, 1 January 2027): three commands a
// turn, counted as a model's are; one turn a round in a turn-based match, one every two
// seconds in real time. Classic is the brain as it was: its own clock, no limit.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm');
const { createMatch } = require('../tools/bench/realm.cjs');
const { replayTranscript } = require('../tools/bench/transcript-replay.cjs');
const { GoldenMatch } = require('./sim/harness.cjs');

const get = (m, code) => vm.runInContext(code, m.context);

// What a turn ordered, read off the world before and after it and not off the seat's own
// count: units put into training, sites begun, research, an age, the kinds of work workers
// were sent to, the targets and places soldiers were sent to, scouts.
function look(ai) {
    return { busy: new Set(ai.buildings.filter(b => b.isProducing).map(b => b.id)), sites: new Set(ai.buildings.map(b => b.id)),
        techs: new Set([...Object.keys(ai.researchedTechs || {}), ...(ai.currentResearch ? [ai.currentResearch.techId || ai.currentResearch.id] : [])]), age: !!ai.currentAgeUpgrade,
        units: new Map(ai.units.map(u => [u.id, { node: u.harvestTarget || null, farm: u.farmRef || null, foe: u.attackTarget || null, x: u.targetX, z: u.targetZ, task: u.task, builds: !!(u.isBuilding || u.buildTarget) }])) };
}
function ordered(ai, was) {
    const now = look(ai), out = [];
    for (const id of now.busy) if (!was.busy.has(id)) out.push('train at ' + id);
    for (const id of now.sites) if (!was.sites.has(id)) out.push('build ' + id);
    for (const id of now.techs) if (!was.techs.has(id)) out.push('research ' + id);
    if (now.age && !was.age) out.push('age');
    const kinds = new Set();
    for (const u of ai.units) {
        const a = was.units.get(u.id), b = now.units.get(u.id);
        if (!a) continue;
        if (b.farm && b.farm !== a.farm) kinds.add('workers to farm');
        else if (b.node && b.node !== a.node) kinds.add('workers to ' + b.node.type);
        if (b.foe && b.foe !== a.foe) kinds.add('attack ' + b.foe.id);
    }
    return out.concat([...kinds]);
}

test('the hand is as large as a model\'s, and the pace half of classic\'s', () => {
    const m = new GoldenMatch({ seed: 1 }), mgr = m.game.aiManager;
    assert.equal(get(m, 'BOT_HAND'), get(m, 'OpenAIAIManager.MAX_COMMANDS_PER_TURN'));
    for (const style of get(m, 'AIManager.profileIds()')) {
        const ms = level => mgr.profileOf({ profile: style, level }).thinkMs;
        assert.equal(ms('normal'), 2 * ms('classic'), style);
        assert.equal(ms('hard'), ms('normal'), style);
        assert.ok(ms('easy') >= ms('normal'), style);
    }
    // Two seconds on the clock at the normal speed of 2.
    assert.equal(mgr.profileOf({ profile: 'standard', level: 'normal' }).thinkMs, 2000 * 2);
    assert.deepEqual([null, undefined, 'classic', 'easy', 'normal', 'hard'].map(level => get(m, 'AIManager').limited({ level })), [false, false, false, true, true, true]);
});

test('no turn of a limited seat orders more than three things, whatever its level, style and pace', async () => {
    const seats = [['easy', 'standard'], ['normal', 'legion'], ['hard', 'raider'], ['classic', 'standard']];
    const most = { easy: 0, normal: 0, hard: 0, classic: 0 };
    let turns = 0;
    for (const every of [0, 30000]) {   // its own clock, and rounds of 15 seconds
        const m = new GoldenMatch({ seed: 7, hidden: true, normalSpeed: 2 });
        await m.startArena({ seats: seats.map(([level, profile], i) => ({ civ: ['greek', 'persian', 'roman', 'egyptian'][i], type: 'ki', level, profile })), seed: 'hand', difficulty: 'easy' });
        const mgr = m.game.aiManager, run = mgr.runTurn.bind(mgr);
        mgr.runTurn = (ai, ...rest) => {
            // Now and then everybody can pay for everything: then a turn wants more than it may.
            if (++turns % 9 < 4 && turns > 200) Object.assign(ai.resources, { food: 2000, wood: 2000, stone: 2000, gold: 2000, maxPopulation: 80 });
            const was = look(ai);
            run(ai, ...rest);
            const did = ordered(ai, was);
            most[ai.level] = Math.max(most[ai.level], did.length);
            if (ai.level !== 'classic') {
                assert.ok(did.length <= 3, `${ai.level}: ${did.join(', ')}`);
                assert.ok(did.length <= ai._hand.given.length, `${ai.level} counted ${ai._hand.given.join(', ')} for ${did.join(', ')}`);
            }
        };
        if (!every) m.advance(8 * 60000);
        else {
            mgr.setRounds(true);
            for (let t = 0; t < 12 * 60000 && m.game.gameStarted; t += every) { m.advance(every); mgr.limitedSeats().forEach(ai => mgr.roundTurn(ai)); }
        }
    }
    assert.ok(turns > 500, 'turns ' + turns);
    assert.ok(most.classic > 3, 'the check can see more than three: ' + JSON.stringify(most));
    assert.deepEqual([most.easy, most.normal, most.hard], [3, 3, 3], 'and every level uses its hand');
});

test('every level plays on in every age, rich and poor, at every pace', async () => {
    for (const age of ['stone', 'neolithic', 'bronze', 'iron']) for (const every of [4000, 60000, 240000]) {
        const m = new GoldenMatch({ seed: 7, hidden: true, normalSpeed: 2 });
        await m.startArena({ seats: ['easy', 'normal', 'hard'].map((level, i) => ({ civ: ['greek', 'maya', 'viking'][i], type: 'ki', level, profile: ['turtle', 'legion', 'standard'][i] })), seed: 'ages', difficulty: 'easy' });
        const mgr = m.game.aiManager;
        mgr.setRounds(true);
        for (const ai of mgr.aiPlayers) {
            ai.age = age;
            for (let i = 0; i < 14; i++) m.addUnit(ai, 'worker', ai.buildings[0].x + 8 + i % 5, ai.buildings[0].z + 8 + (i / 5 | 0));
        }
        let given = 0;
        for (let turn = 0; turn < 10; turn++) {
            const v = turn % 2 ? 0 : 6000;
            for (const ai of mgr.aiPlayers) { Object.assign(ai.resources, { food: v, wood: v, stone: v, gold: v }); ai.thinkTimer = every; mgr.roundTurn(ai); given += ai._hand.given.length; }
            m.advance(4000);   // the pace is what the seat is told has passed
        }
        assert.ok(given > 10, `${age} ${every}: ${given}`);
    }
});

test('without a command left nothing is paid and nobody is moved', () => {
    const m = new GoldenMatch({ seed: 5 }), [me] = m.startFixture(['greek', 'persian']), mgr = m.game.aiManager;
    me.level = 'normal';
    const tc = m.addBuilding(me, 'town_center', 0, 0);
    me.resources = Object.assign(me.resources, { food: 5000, wood: 5000, stone: 5000, gold: 5000, population: 3, maxPopulation: 50 });
    mgr.openHand(me, 4000);
    for (let i = 0; i < 3; i++) assert.equal(mgr.mayOrder(me), true);
    const was = JSON.stringify([me.resources, me.buildings.length]);
    assert.ok(!mgr.trainUnit(me, 'worker', tc));
    assert.ok(!mgr.startSite(me, get(m, 'getBuildingDef("house")'), 'house', { x: 40, z: 40 }));
    mgr.maybeAdvanceAge(me, me.units);
    assert.equal(JSON.stringify([me.resources, me.buildings.length]), was);
    assert.ok(!tc.isProducing && !me.currentAgeUpgrade);
    // The same order goes through in the next turn.
    mgr.openHand(me, 4000);
    assert.ok(mgr.trainUnit(me, 'worker', tc));
    // One command may move many: everyone who goes to wood goes on one.
    mgr.openHand(me, 4000);
    assert.deepEqual([1, 2, 3, 4, 5].map(() => mgr.mayOrder(me, 'workers to wood')), [true, true, true, true, true]);
    assert.equal(me._hand.given.length, 1);
});

// The real round loop over a real match: one model seat whose answers are scripted and
// take `think` ms, and rule-based seats beside it.
async function rounds(bots, { think = 20000, minutes = 6, pauseAt = null, seed = 'rounds', difficulty = 'easy', watch = null } = {}) {
    const m = await createMatch({ kind: 'arena', seats: ['greek', ...bots.map(b => ({ civ: 'persian', type: 'ki', ...b }))], seed, difficulty }, { normalSpeed: 2 });
    const g = m.game, mgr = g.openAIAIManager, brain = g.aiManager, lines = [], turns = [];
    mgr.transcripts = { matchId: 'test', noteInput: e => lines.push(e), note() {}, noteMatch() {}, flush() {} };
    const c = m.scripted(m.seats[0]);
    mgr.aiControllers = [c];
    Object.assign(c, { paused: false, lanes: [], pendingControl: [] });
    Object.assign(mgr, { turnBased: true, seatBusy: () => false, mcpAway: () => false });
    const clock = () => get(m, 'Date.now()');
    mgr.fillLanes = live => live.forEach(s => {
        if (s._asked !== mgr._roundNo) { s._asked = mgr._roundNo; s._ready = clock() + think; s.turnCount++; mgr.buildGameStateJSON(s); }
        else if (clock() >= s._ready && !s.queuedAction) s.queuedAction = { commands: [{ action: 'assign_workers', params: { resourceType: 'wood', count: 1, from: 'idle' } }] };
    });
    mgr.seatSettled = s => !!s.queuedAction;
    const run = brain.runTurn.bind(brain), exec = mgr.executeTurn.bind(mgr);
    brain.runTurn = (ai, ...rest) => { turns.push({ id: ai.id, level: ai.level, round: mgr._roundNo, inRounds: brain.rounds, step: g.clock.stepNo }); return run(ai, ...rest); };
    mgr.executeTurn = (s, e) => { turns.push({ id: s.id, level: 'model', round: mgr._roundNo, inRounds: brain.rounds, step: g.clock.stepNo }); return exec(s, e); };
    for (let t = 0; t < minutes * 60000 && g.gameStarted; t += 1000) {
        if (pauseAt != null && t === pauseAt) c.paused = true;
        m.advance(1000);
        mgr.updateTurnBased(clock(), false);
        if (watch) watch(m);
    }
    const header = { type: 'match', mode: 'arena', mapSeed: g.mapSeed, difficulty: g.difficulty, turnBased: true, normalSpeed: 2,
        players: m.seats.map((p, i) => ({ id: p.id, seat: i, civ: p.civilization, model: i ? 'ki' : 'scripted', ...(i ? { profile: p.profile, level: p.level } : {}) })) };
    return { m, mgr, turns, recs: [header, ...lines] };
}

test('in a turn-based match a limited seat has one turn a round, at the round\'s close, in turning order; classic keeps its clock', async () => {
    const { turns, mgr } = await rounds([{ level: 'normal' }, { level: 'hard' }, {}], { minutes: 4 });
    assert.ok(mgr._roundNo >= 8, 'rounds ' + mgr._roundNo);
    const first = new Map();
    for (let r = 1; r < mgr._roundNo; r++) {
        const mine = turns.filter(t => t.round === r && t.level !== 'classic');
        assert.deepEqual(mine.map(t => t.level).sort(), ['hard', 'model', 'normal'], 'round ' + r);
        assert.equal(new Set(mine.map(t => t.step)).size, 1, 'all at the same moment');
        first.set(mine[0].level, (first.get(mine[0].level) || 0) + 1);
    }
    assert.equal(first.size, 3, 'nobody is always first: ' + JSON.stringify([...first]));
    const classic = turns.filter(t => t.level === 'classic');
    assert.ok(classic.length > 5 * mgr._roundNo, `classic ${classic.length} turns in ${mgr._roundNo} rounds`);
});

test('with no model left to ask, a limited seat goes by its own clock again', async () => {
    const { turns, recs } = await rounds([{ level: 'normal' }], { minutes: 4, pauseAt: 120000 });
    const before = turns.filter(t => t.level === 'normal' && t.inRounds), after = turns.filter(t => t.level === 'normal' && !t.inRounds);
    assert.ok(before.length >= 4 && before.length <= 7, 'in rounds ' + before.length);
    // Two minutes of game time at four seconds a turn.
    assert.ok(Math.abs(after.length - 30) <= 1, 'by its clock ' + after.length);
    assert.deepEqual(recs.filter(r => r.kind === 'rounds').map(r => r.on), [true, false]);
});

test('a turn-based match with limited seats replays to every recorded hash, and a dropped bot turn is found', async () => {
    const { recs } = await rounds([{ level: 'hard' }, { level: 'easy', profile: 'turtle' }, { level: 'normal', profile: 'raider' }, {}], { minutes: 6, pauseAt: 300000 });
    const kinds = new Set(recs.filter(r => r.type === 'input').map(r => r.kind));
    for (const k of ['rounds', 'bot', 'batch', 'observe', 'checkpoint']) assert.ok(kinds.has(k), k);
    const v = await replayTranscript(recs);
    assert.equal(v.ok, true, v.problem);
    const hit = recs.filter(r => r.kind === 'bot')[4];
    const w = await replayTranscript(recs.filter(r => r !== hit));
    assert.equal(w.ok, false);
    assert.ok(w.divergedAt >= hit.step, `found at ${w.divergedAt}, dropped at ${hit.step}`);
    const lost = await replayTranscript(recs.map(r => r === hit ? { ...r, bot: 'nobody' } : r));
    assert.match(lost.problem, /not in this match/);
});

test('with a minute between turns Hard founds a second Town Center early and trains two workers in one turn', async () => {
    // A Town Center trains one worker at a time and nothing waits in line, so with one of
    // them nobody ever gets more than one worker a turn.
    const m = new GoldenMatch({ seed: 7, hidden: true, normalSpeed: 2 });
    await m.startArena({ seats: [{ civ: 'greek', type: 'ki', level: 'hard', profile: 'standard' }, { civ: 'persian', type: 'ki', level: 'easy', profile: 'turtle' }], seed: 'bl-1', difficulty: 'easy' });
    const mgr = m.game.aiManager, ai = mgr.aiPlayers[0], towns = f => ai.buildings.filter(b => b.type === 'town_center' && f(b));
    mgr.setRounds(true);
    let second = null, twice = 0, paid = 0;
    for (let minute = 1; minute <= 24; minute++) {
        m.advance(60000);
        const before = towns(b => b.isProducing).length, stone = ai.resources.stone, sites = towns(() => true).length;
        mgr.roundTurn(ai);
        assert.ok(ai._hand.given.length <= 3, 'minute ' + minute + ': ' + ai._hand.given.join(', '));
        if (towns(b => b.isProducing && b.productionType === 'worker').length - before === 2) twice++;
        if (towns(() => true).length > sites) paid += stone - ai.resources.stone;
        if (second == null && towns(b => !b.underConstruction).length > 1) second = minute;
    }
    assert.ok(second && second <= 20, 'the second one stands at minute ' + second);
    assert.ok(twice >= 2, 'turns with two workers: ' + twice);
    assert.ok(paid >= 100, 'and it is paid for like anybody\'s');
});

test('an easy seat never has more soldiers than its limit, those in training counted', async () => {
    for (const [seed, profile] of [['cap-1', 'legion'], ['cap-2', 'standard']]) {
        const m = new GoldenMatch({ seed: 7, hidden: true, normalSpeed: 2 });
        await m.startArena({ seats: [{ civ: 'roman', type: 'ki', level: 'easy', profile }, { civ: 'greek', type: 'ki', level: 'easy' }], seed, difficulty: 'easy' });
        const mgr = m.game.aiManager, [me] = mgr.aiPlayers, max = mgr.profileOf(me).armyMax;
        // Three ready barracks and everything to pay with: the limit alone holds it back.
        me.researchedTechs.barracks = true;
        for (let i = 0; i < 3; i++) m.addBuilding(me, 'barracks', me.buildings[0].x + 30 + 22 * i, me.buildings[0].z + 40);
        // One soldier is there already: three barracks at once would make it four.
        m.addUnit(me, 'militia', me.buildings[0].x + 12, me.buildings[0].z + 12);
        let most = 0;
        for (let t = 0; t < 12 * 60; t++) {
            Object.assign(me.resources, { food: 5000, wood: 5000, stone: 5000, gold: 5000, maxPopulation: 60 });
            m.advance(1000);
            const army = me.units.filter(u => u.type !== 'worker' && u.type !== 'priest').length;
            const coming = me.buildings.filter(b => b.isProducing && b.type !== 'town_center' && b.type !== 'temple').length;
            most = Math.max(most, army + coming);
        }
        assert.equal(most, max, `${seed}: ${most} of ${max}`);
    }
});

test('the first blow ends an easy seat\'s peace, also when it kills', () => {
    for (const level of ['easy', 'normal']) {
        const m = new GoldenMatch({ seed: 5 }), [me, foe] = m.startFixture(['greek', 'persian']), mgr = m.game.aiManager;
        m.scripted(foe);
        me.level = level;
        m.addBuilding(me, 'town_center', -200, 0);
        const victim = m.addUnit(me, 'worker', 0, 0), killer = m.addUnit(foe, 'militia', 1, 0);
        victim.health = 1;
        const P = { ...mgr.profileOf({ profile: 'standard', level: 'easy' }) };
        assert.equal(mgr.atPeace(me, P), true);
        killer.isAttacking = true; killer.attackTarget = victim;
        m.advance(3000);
        assert.ok(!me.units.includes(victim), 'the worker fell');
        assert.equal(mgr.atPeace(me, P), level !== 'easy');
    }
});
