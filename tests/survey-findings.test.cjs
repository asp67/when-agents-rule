'use strict';
// What the seats' surveys of 16-18 December 2026 found and the code confirmed (b1447,
// docs/PILOT_UX_FINDINGS.md): texts and numbers that told a model something untrue.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatch } = require('../tools/bench/realm.cjs');
const plain = o => JSON.parse(JSON.stringify(o));

async function board() {
    const m = await createMatch({ kind: 'board', seed: 'survey-findings', seats: [
        { civ: 'greek', age: 'bronze', techs: ['house'], resources: { wood: 500, food: 500, gold: 500, stone: 500 },
          buildings: [['town_center', -200, 0], ['house', 10, 10, { tag: 'house' }]],
          units: [['worker', 0, 0, { tag: 'w1' }], ['worker', 4, 0, { tag: 'w2' }], ['worker', 0, 4, { tag: 'w3' }]] },
        { civ: 'viking', age: 'bronze', buildings: [['town_center', 200, 0]], units: [['warrior', 2, 2, { tag: 'raider', speed: 0 }]] }] });
    const mgr = m.game.openAIAIManager;
    return { m, g: m.game, t: m.tags, mgr, state: seat => plain(mgr.buildGameStateJSON(m.controllers[seat])) };
}

test('a battle report counts who was struck as involved: never more lost than took part', async () => {
    const { g, t, state } = await board();
    for (const w of [t.w1, t.w2, t.w3]) g.recordBattleDamage(t.raider, w, 5);
    g.recordBattleDamage(t.raider, t.house, 7);
    let mine = state(0).battles[0], theirs = state(1).battles[0];
    assert.deepEqual(mine.you, { involved: { worker: { n: 3 }, house: { n: 1 } }, lost: {} }, 'struck, nothing lost yet, and still told');
    assert.deepEqual(theirs.enemy.map(e => e.involved), [{ worker: { n: 3 }, house: { n: 1 } }], 'the raider reads whom it struck');
    assert.deepEqual(theirs.you.involved, { warrior: { n: 1, dmgUnits: 15, dmgBuildings: 7 } });
    g.recordBattleDamage(t.w1, t.raider, 3);   // one strikes back: the same worker, not a fourth
    for (const w of [t.w1, t.w2]) { w.health = 0; g.recordBattleLoss(w); }
    mine = state(0).battles[0];
    assert.deepEqual(mine.you, { involved: { worker: { n: 3, dmgUnits: 3 }, house: { n: 1 } }, lost: { worker: 2 } });
});

test('two fronts that grow into one battle keep who was struck on both', async () => {
    const { g, t, state } = await board();
    g.recordBattleDamage(t.raider, t.w1, 5);
    const far = { sides: { }, struck: { [t.w1.owner]: { worker: new Set([t.w1.id, t.w2.id]) } }, startedAt: 0, lastAt: g.simNow() };
    g._mergeBattleInto(g._battles[0], far);
    assert.equal(state(0).battles[0].you.involved.worker.n, 2);
});

test('the chronicle and the battle rings still open a side at its first blow', async () => {
    const { g, t } = await board();
    g.recordBattleDamage(t.raider, t.w1, 5);
    assert.deepEqual(Object.keys(g._battles[0].sides), [String(t.raider.owner)]);
});

test('a site nobody builds has no countdown; one with a builder on it, coming to it or fighting on the way has', async () => {
    const { m, g, t, state } = await board();
    assert.match(String(m.command(m.controllers[0], 'build_structure', { buildingType: 'house', targetX: -60, targetZ: 60 })), /^OK/);
    const site = () => state(0).friendlyBuildings.find(b => b.state === 'under_construction');
    const w = m.seats[0].units.find(u => u.task === 'building');
    assert.ok(w); assert.ok(site().buildSecondsRemaining > 0, 'the builder is on its way');
    if (!(g.simNow() > 0)) m.advance(50);
    g.workerSelfDefense(w, t.raider);
    assert.equal(w.task, null); assert.ok(site().buildSecondsRemaining > 0, 'it fights back and will return');
    g.deleteOwnUnit(w);
    assert.deepEqual([site().buildPct, site().buildSecondsRemaining], [0, null], 'the builder fell');
    m.seats[0].units.filter(u => u.type === 'worker').slice(0, 1).forEach(u => g.assignWorkersToBuilding([u], m.seats[0].buildings.find(b => b.underConstruction)));
    assert.ok(site().buildSecondsRemaining > 0, 'another takes over');
});

test('the recap of a past turn counts attacks under a name of its own and keeps a rival Wonder\'s owner and progress', async () => {
    const { mgr } = await board();
    const recap = JSON.parse(mgr.buildCompactState({ threats: { underAttack: [{ type: 'house' }, { type: 'worker' }], enemyWonders: [
        { id: 'b1', owner: 'egyptian-1', x: 5, z: 6, state: 'under_construction', buildPct: 20, secondsUntilEnemyWins: null },
        { id: 'b2', owner: 'maya-2', x: 5, z: 6, state: 'complete', secondsUntilEnemyWins: 300 }] } }));
    assert.deepEqual(recap.threats, { underAttackCount: 2, enemyWonders: [
        { owner: 'egyptian-1', state: 'under_construction', buildPct: 20, secondsUntilEnemyWins: null },
        { owner: 'maya-2', state: 'complete', secondsUntilEnemyWins: 300 }] });
});

test('the prompt says what "bonuses" holds, and what puts a rival out', async () => {
    const { m, state } = await board();
    const prompt = m.exec('OpenAIAIManager.defaultSystemPrompt()');
    assert.deepEqual(state(1).bonuses, {}, 'the Vikings\' bonus against buildings is no multiplier of that list');
    assert.doesNotMatch(prompt, /your civilisation's effect as a number/);
    assert.match(prompt, /"bonuses" holds two multipliers.*"harvest".*"techCostMult".*No other bonus is listed there\./);
    assert.doesNotMatch(prompt, /Destroying the Town Centers/);
    assert.match(prompt, /a rival is out once it has no unit that can fight and no way left to get one/);
});

// b1448: the state is recorded when the answer is in, long after it was sent. The ledger's own
// `lost` object was in it, and a transcript held deaths the seat had never read about.
test('a state stays as it was sent while the battle goes on', async () => {
    const { m, g, t, mgr } = await board();
    g.recordBattleDamage(t.raider, t.w1, 5);
    t.w1.health = 0; g.recordBattleLoss(t.w1);
    const states = m.controllers.map(c => mgr.buildGameStateJSON(c)), sent = states.map(s => JSON.stringify(s));
    assert.deepEqual(plain(states[0].battles[0].you.lost), { worker: 1 });
    g.recordBattleDamage(t.raider, t.w2, 5);
    t.w2.health = 0; g.recordBattleLoss(t.w2);
    assert.deepEqual(states.map(s => JSON.stringify(s)), sent);
    assert.deepEqual(plain(mgr.buildGameStateJSON(m.controllers[0])).battles[0].you.lost, { worker: 2 }, 'the next state has both');
});

test('the prompt says what "recentLosses" and "unlockedContent" hold', async () => {
    const { m, state } = await board();
    const prompt = m.exec('OpenAIAIManager.defaultSystemPrompt()'), s = state(0);
    assert.match(prompt, /"recentLosses" lists the BUILDINGS you lost in the last two minutes.*Units you lost are counted in "battles"/);
    assert.match(prompt, /"unlockedContent" lists the BUILDINGS your techs have unlocked; what you may place is "buildings\.buildable"/);
    assert.ok(s.buildings.buildable.some(b => b.type === 'town_center') && !s.unlockedContent.buildings.includes('town_center'), 'the two lists differ');
});

// b1449, Sol's third match of 19 December: seven workers sent to mend a Town Center left the
// tally as it was. Walking there, or waiting for the repair to unlock, they were counted under
// their old node or as idle, and an order for idle workers took them off the repair.
test('a worker sent to repair counts as building from the order on, and is not handed out as idle', async () => {
    const { m, g, t, mgr, state } = await board();
    const ai = m.controllers[0].aiPlayer, before = state(0).workers;
    const shrine = t.house;
    shrine.x = 60; shrine.health = shrine.maxHealth - 400;
    assert.equal(before.idle, 3);
    mgr.rememberWorkerPools(m.controllers[0]);
    assert.match(mgr.executeRepairBuilding(ai, g, { count: 2 }), /2 worker\(s\) repairing/);
    let w = state(0).workers;
    assert.deepEqual([w.building, w.idle], [2, 1], 'walking there');
    m.run(500);
    mgr.rememberWorkerPools(m.controllers[0]);
    const menders = ai.units.filter(u => u.task === 'repairing');
    assert.equal(menders.length, 2);
    mgr.executeAssignWorkers(ai, g, { from: 'idle', resourceType: 'wood', count: 3 });
    assert.deepEqual(plain(menders.map(u => u.task)), ['repairing', 'repairing'], 'an order for the idle leaves them at it');
});

test('a worker queued from "building" while it repairs goes when the repair is done', async () => {
    const { m, g, t, mgr } = await board();
    const ai = m.controllers[0].aiPlayer;
    t.raider.health = 0; g.destroyTarget(t.raider);
    t.house.health = t.house.maxHealth - 200;
    const node = { type: 'wood', x: 25, z: 0, amount: 300 };
    mgr.executeRepairBuilding(ai, g, { count: 1 });
    const w = ai.units.find(u => u.task === 'repairing');
    w._queuedAssign = { token: w._orderToken, node, resourceType: 'wood' };
    m.run(1000);
    assert.equal(w.task, 'repairing', 'not before it is done');
    for (let i = 0; i < 60 && w.task === 'repairing'; i++) m.run(500);
    assert.equal(t.house.health, t.house.maxHealth);
    assert.ok(w.harvestTarget === node, 'then to the node it was queued for');
    assert.equal(w._queuedAssign, null);
});
