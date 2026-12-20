// A rival building out of sight is remembered as it was last seen (asp67, b1041), as a
// resource node is: its health then, and standing until its spot is seen again. It used
// to report its live health, and one destroyed out of sight simply vanished -- both
// things the seat had not seen.
const test = require('node:test'), assert = require('node:assert/strict');
const { createMatch } = require('../tools/bench/realm.cjs');

async function board() {
    const m = await createMatch({ kind: 'board', seed: 'building-memory', seats: [
        { civ: 'greek', age: 'bronze', buildings: [['town_center', -250, 0]], units: [['warrior', 0, 0, { tag: 'eye' }]] },
        { civ: 'persian', age: 'bronze', buildings: [['town_center', 250, 0], ['house', 12, 0, { tag: 'house' }]] },
    ] });
    const mgr = m.game.openAIAIManager, c = m.controllers[0];
    const look = () => mgr.buildGameStateJSON(c).enemyBuildings.find(b => b.type === 'house') || null;
    return { m, mgr, c, look, eye: m.tags.eye, house: m.tags.house };
}

test('out of sight, a building keeps the health it was seen with', async () => {
    const { look, eye, house } = await board();
    house.health = house.maxHealth * 0.8;
    assert.deepEqual([look().visible, look().healthPct], [true, 80]);
    eye.x = -200;                                    // looks away
    house.health = house.maxHealth * 0.3;            // burned while nobody watched
    const seen = look();
    assert.equal(seen.visible, false);
    assert.equal(seen.healthPct, 80, 'as last seen, not the live 30');
    eye.x = 0;
    assert.deepEqual([look().visible, look().healthPct], [true, 30], 'seen again: the truth');
});

test('destroyed out of sight, it stays listed until its spot is seen', async () => {
    const { m, look, eye, house } = await board();
    look();
    eye.x = -200;
    house.health = 0;
    const p = m.seats[1]; p.buildings.splice(p.buildings.indexOf(house), 1);
    m.game.renderer.removeBuilding(house);
    const still = look();
    assert.ok(still, 'not seen to fall, so still known');
    assert.deepEqual([still.visible, still.healthPct], [false, 100]);
    eye.x = 0;
    assert.equal(look(), null, 'its spot seen empty: gone');
});

test('a battle side always says what it lost, {} when nothing', async () => {
    const { m, mgr, c } = await board();
    const b = { x: 0, z: 0, startedAt: 0, lastAt: m.game.simNow(), sides: {
        [m.seats[0].id]: { involved: {}, lost: { warrior: 1 } },
        [m.seats[1].id]: { involved: { archer: { ids: new Set(['a1']), dmgUnits: 40, dmgBuildings: 0, healed: 0 } }, lost: {} } } };
    m.game._battles = [b];
    const battle = mgr.buildGameStateJSON(c).battles[0];
    assert.deepEqual(JSON.parse(JSON.stringify(battle.enemy[0].lost)), {}, 'an explicit nothing');
});

// asp67, 4 Oct 2026 (b1052): GLM razed a Town Center and moved on before its next turn; its
// state listed that Town Center as standing, at 100%, for ten minutes, and its attack on it
// by id was told the target "died in the seconds between the state you read and this command".
test('a building the seat\'s own units destroyed is forgotten, even out of sight', async () => {
    const { m, look, eye, house } = await board();
    look();
    eye.x = -200;
    house.health = 0; house._lastAttacker = { owner: m.seats[0].id };
    const p = m.seats[1]; p.buildings.splice(p.buildings.indexOf(house), 1);
    m.game.renderer.removeBuilding(house);
    assert.equal(look(), null, 'it fell to its own army: no memory of it standing');
});

test('attacking a remembered building that has fallen is told so, not "it died while you thought"', async () => {
    const { m, c, look, eye, house } = await board();
    look();
    eye.x = -200;
    assert.equal(look().visible, false);
    house.health = 0;
    const p = m.seats[1]; p.buildings.splice(p.buildings.indexOf(house), 1);
    m.game.renderer.removeBuilding(house);
    const res = String(m.command(c, 'attack_target', { targetId: house.id }));
    assert.match(res, /no longer there: you remembered it, out of sight/);
    assert.doesNotMatch(res, /in the seconds between/);
});

// asp67's match of 24 October (b1110): at 2x speed a fight was dropped from the state 33 s
// after its last blow -- the two minutes were counted on the simulation's clock, which
// ran 3.7x ahead of the match's -- and two trebuchets lost between turns 50 s apart were
// never reported to their owners. The window is match time now, at every speed.
test('a battle is reported for two minutes of match time, whatever the speed', async () => {
    const { m, mgr, c } = await board();
    const g = m.game;
    g.setSimSpeed(4);
    const mine = m.seats[0], foe = m.seats[1];
    const victim = mine.units[0], tower = foe.buildings[0];
    g.recordBattleDamage(tower, victim, 10);
    g.recordBattleLoss(victim);
    const t0 = g.clock.matchMs, s0 = g.simNow();
    const shown = () => (mgr.buildGameStateJSON(c).battles || []).some(b => b.you.lost && b.you.lost[victim.type]);
    m.run(60000);
    assert.ok(g.simNow() - s0 > 120000, 'more than two minutes of simulation have passed: ' + (g.simNow() - s0));
    assert.ok(shown(), 'still reported a minute of match time on: ' + Math.round((g.clock.matchMs - t0) / 1000) + ' s');
    m.run(70000);
    assert.ok(!shown(), 'gone after two minutes of match time');
});

// asp67's series of 20 December 2026 (b1457): the memory kept the first glimpse, not the last
// look. Thirteen of Muse's units died to two towers they had watched being finished between
// two turns, and its state went on calling them "under_construction", 15% built. It concluded
// that unfinished towers shoot.
test('what the units see of a known building between two turns is remembered', async () => {
    const { m, mgr, look, eye, house } = await board();
    Object.assign(house, { underConstruction: true, buildTime: 10000, buildProgress: 1500 });
    assert.deepEqual([look().state, look().buildPct], ['under_construction', 15]);
    house.underConstruction = false; house.health = house.maxHealth * 0.6;
    mgr.observeStep();                               // a simulation step, no state built
    eye.x = -200;
    house.health = house.maxHealth * 0.2;            // burns on, unseen
    mgr.observeStep();
    const seen = look();
    assert.equal(seen.visible, false);
    assert.equal(seen.state, undefined, 'finished before their eyes');
    assert.equal(seen.healthPct, 60, 'the last look: neither the first glimpse nor the live 20');
});

test('a site that grows out of sight keeps the progress it was seen with', async () => {
    const { mgr, look, eye, house } = await board();
    Object.assign(house, { underConstruction: true, buildTime: 10000, buildProgress: 1500 });
    look();
    house.buildProgress = 4000; mgr.observeStep();
    eye.x = -200;
    house.buildProgress = 9000; mgr.observeStep();
    house.underConstruction = false; mgr.observeStep();
    const seen = look();
    assert.deepEqual([seen.visible, seen.state, seen.buildPct], [false, 'under_construction', 40]);
});

test('a building that falls in sight between two turns is forgotten, whoever razed it', async () => {
    const { m, mgr, look, eye, house } = await board();
    look();
    house.health = 0;                                // not this seat's doing
    const p = m.seats[1]; p.buildings.splice(p.buildings.indexOf(house), 1);
    m.game.renderer.removeBuilding(house);
    mgr.observeStep();
    eye.x = -200;
    assert.equal(look(), null, 'seen to fall');
});

test('what is seen anew while a state is out survives its commit', async () => {
    const { m, mgr, c, look, eye, house } = await board();
    look();
    const { pending } = mgr.observe(c);
    house.health = house.maxHealth * 0.5;
    mgr.observeStep();
    mgr.commitObservation(c, pending);
    eye.x = -200;
    assert.equal(look().healthPct, 50);
});

// Discovery runs on every simulation step. Asking what a seat sees costs an index of all its
// eyes, so it is built only when a known building has changed.
test('an unchanged known building asks for no look', async () => {
    const { m, mgr, look, eye } = await board();
    eye.x = 0; look(); mgr.observeStep();
    const far = m.seats[1].buildings.find(b => b.type === 'town_center');
    m.seats[0]._knownEnemyBuildings.add(far); m.seats[0]._enemyBuildingSeen.set(far, mgr.constructor.buildingSighting(far, m.game));
    // Seat 2 has not found seat 1's Town Center and keeps looking for it, so ask about seat 1 only.
    const asked = [], real = mgr.visionTestFor;
    mgr.visionTestFor = function (ai, g) { asked.push(ai.id); return real.call(this, ai, g); };
    mgr.updateEnemyBuildingDiscovery();
    assert.ok(!asked.includes(m.seats[0].id), 'nothing changed');
    far.health *= 0.5;
    mgr.updateEnemyBuildingDiscovery();
    assert.ok(asked.includes(m.seats[0].id), 'changed: looked at');
});
