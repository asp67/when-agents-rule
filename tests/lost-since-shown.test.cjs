// b1456: what a seat ordered died while it thought, and the reply said it had the name
// wrong. In a match of 20 December 2026 sixteen workers and the army stood in the state;
// the retreat landed 64 seconds later on none, and "matched none of your units (skipped:
// worker (own none))" was read as a bad handle. The reply now says what was lost.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

function board(units = ['worker', 'worker', 'militia', 'scout_cavalry']) {
    const m = new Realm({ seed: 5 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    a.age = 'bronze'; b.age = 'bronze'; ['house', 'barracks'].forEach(t => { a.researchedTechs[t] = true; });
    Object.assign(a.resources, { food: 2000, wood: 2000, stone: 2000, gold: 2000 });
    const tc = m.addBuilding(a, 'town_center', -150, 0), barracks = m.addBuilding(a, 'barracks', -120, 0);
    m.addBuilding(b, 'town_center', 150, 0);
    const ca = m.scripted(a); m.scripted(b);
    const us = units.map((t, i) => m.addUnit(a, t, -140 + 4 * i, 20));
    const mgr = m.game.openAIAIManager;
    const kill = t => a.units.filter(u => u.type === t).forEach(u => { u.health = 0; a.units.splice(a.units.indexOf(u), 1); });
    const raze = x => { x.health = 0; a.buildings.splice(a.buildings.indexOf(x), 1); };
    const see = () => mgr.buildGameStateJSON(ca);
    const order = (action, p) => String(m.command(ca, action, { reason: 'test', ...p }));
    return { m, a, ca, us, tc, barracks, kill, raze, see, order };
}
const LOST = /The state you read still showed ([^.]*), lost before this order landed\. This does not count against you\.$/;
const what = r => (r.match(LOST) || [])[1] || null;
const HOUSE = { buildingType: 'house', targetX: -110, targetZ: 30 };

test('a retreat for workers that died since says so, and is not held against the seat', () => {
    const h = board(); h.see(); h.kill('worker');
    const r = h.order('move_units', { units: { worker: 2 }, targetX: -170, targetZ: 0 });
    assert.equal(what(r), 'worker×2', r);
    assert.equal(h.ca.stats.actionsRejected, 0); assert.equal(h.ca.stats.actionsContended, 1);
});

test('a type the state never showed is still the seat\'s own mistake', () => {
    const h = board(); h.see();
    const r = h.order('move_units', { units: { champion: 2 }, targetX: -170, targetZ: 0 });
    assert.match(r, /^\[ERROR\] move_units matched none/, r); assert.equal(what(r), null, r);
    assert.equal(h.ca.stats.actionsRejected, 1);
});

test('only what is gone is named, not what the seat never had', () => {
    const h = board(); h.see(); h.kill('worker');
    const r = h.order('move_units', { units: { worker: 2, champion: 1 }, targetX: -170, targetZ: 0 });
    assert.equal(what(r), 'worker×2', r);
});

test('an army gone since: march and attack both say so', () => {
    for (const [action, p] of [['move_units', { targetX: -170, targetZ: 0 }], ['attack_target', { targetX: 100, targetZ: 0 }]]) {
        const h = board(); h.see(); h.kill('militia'); h.kill('scout_cavalry');
        const r = h.order(action, p);
        assert.equal(what(r), 'militia×1, scout_cavalry×1', r);
    }
});

test('a barracks that fell since is not called "not built" and left at that', () => {
    const h = board(); h.see(); h.raze(h.barracks);
    const r = h.order('train_unit', { unitType: 'militia' });
    assert.match(r, /requires barracks, not built\./, r); assert.equal(what(r), 'a finished barracks', r);
    const g = board(); g.raze(g.barracks); g.see();
    const own = g.order('train_unit', { unitType: 'militia' });
    assert.match(own, /not built\.$/, own);
});

test('a Town Center that fell since: the order for a worker says so', () => {
    const h = board(); h.see(); h.raze(h.tc);
    const r = h.order('train_unit', { unitType: 'worker' });
    assert.equal(what(r), 'a finished town_center', r);
});

test('no worker left to build with: the world moved, whatever the last one was doing', () => {
    for (const task of [null, 'farm_work', 'building']) {
        const h = board(['worker', 'militia']); h.us[0].task = task; h.see(); h.kill('worker');
        const r = h.order('build_structure', HOUSE);
        assert.equal(what(r), 'worker×1', r);
        assert.equal(h.ca.stats.actionsRejected, 0, `the worker was ${task || 'idle'}`);
    }
    const none = board(['militia']); none.see();
    const r = none.order('build_structure', HOUSE);
    assert.match(r, /You have no workers to build house\.$/, r); assert.equal(none.ca.stats.actionsRejected, 1);
});

test('what the same reply gave up itself was not lost to anyone', () => {
    const h = board(); h.see();
    h.m.game.openAIAIManager.executeTurn(h.ca, { commands: [
        { action: 'delete_unit', params: { unitType: 'worker', count: 2, reason: 'test' } },
        { action: 'build_structure', params: { ...HOUSE, reason: 'test' } }] });
    const r = String(h.ca.seat.lastActionResult);
    assert.match(r, /OK - Deleted 2 worker/, r);
    assert.match(r, /You have no workers to build house\.\s*$/, r);
    assert.equal(h.ca.stats.actionsRejected, 1);
});

// b1459: "No building of yours at (-120, -440)", twice in the match of 20 December 16:05,
// for a barracks at 46 % and a tower that fell while the seat thought.
test('a repair for a building that fell since says so', () => {
    const h = board(); h.barracks.health = h.barracks.maxHealth * 0.46; h.see(); h.raze(h.barracks);
    const r = h.order('repair_building', { targetX: -120, targetZ: 0 });
    assert.match(r, /^\[ERROR\] No building of yours at \(-120, 0\)\. Nothing of yours is damaged or unfinished\. The state/, r);
    assert.equal(what(r), 'your barracks there', r);
    assert.equal(h.ca.stats.actionsRejected, 0); assert.equal(h.ca.stats.actionsContended, 1);
    const g = board(); g.see();
    const own = g.order('repair_building', { targetX: 40, targetZ: 40 });
    assert.equal(what(own), null, own); assert.equal(g.ca.stats.actionsRejected, 1);
});

test('a trebuchet gone from its site may be on its wheels: not called lost', () => {
    const { OpenAIAIManager } = (() => { const { m } = board(); return { OpenAIAIManager: m.game.openAIAIManager.constructor }; })();
    const say = type => OpenAIAIManager.lostSinceShown({ friendlyBuildings: [{ type, x: 10, z: 10 }] }, { buildings: [], units: [] }, { targetX: 10, targetZ: 11 }, 'noBuildingThere');
    assert.match(say('tower'), /your tower there, lost/); assert.equal(say('trebuchet'), ''); assert.equal(say('trebuchet_advanced'), '');
});
