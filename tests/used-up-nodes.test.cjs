// b1567: an order to a node by its coordinates alone, at one that had run out, was answered
// "No known resource node or owned farm matches these coordinates; specify resourceType" --
// about a node the state had listed a moment before, and it counted against the seat. In 111
// matches of December 2026 that happened 17 times. The reply now says the node is used up, and
// what the state still showed; and a node a rival emptied out of sight is still not given away.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');
const WarEval = require('../js/eval/ledger.js');

function wood({ at = { x: -130, z: 30 }, amount = 40 } = {}) {
    const m = new Realm({ seed: 5 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    m.addBuilding(a, 'town_center', -150, 0); m.addBuilding(b, 'town_center', 150, 0);
    const node = { type: 'wood', x: at.x + 0.3, z: at.z - 0.4, amount, health: 300, mesh: null };
    m.game.terrain.resources.push(node, { type: 'wood', x: -150, z: 60, amount: 300, health: 300, mesh: null });
    const ca = m.scripted(a); m.scripted(b);
    m.addUnit(a, 'worker', -140, 20); m.addUnit(a, 'worker', -138, 20);
    const mgr = m.game.openAIAIManager;
    const see = () => mgr.buildGameStateJSON(ca);
    const order = p => String(m.command(ca, 'assign_workers', { count: 1, reason: 'test', ...p }));
    return { m, a, b, ca, node, see, order, idx: m.game.terrain.resources.indexOf(node) };
}
const HERE = { targetX: -130, targetZ: 30 };

test('a node that ran out while the seat thought: said so, with what the state showed, and not held against it', () => {
    const h = wood(), st = h.see();
    assert.ok(st.nearestNodes.some(n => n.x === -130 && n.z === 30 && n.amount === 40), 'the state lists it');
    h.node.amount = 0;
    const r = h.order(HERE);
    assert.equal(r, '[ERROR] assign_workers: the wood at (-130, 30) is used up. The state you read still showed 40 in it; '
        + 'it ran out before this order landed. This does not count against you.');
    assert.deepEqual([h.ca.stats.actionsRejected, h.ca.stats.actionsContended], [0, 1]);
    assert.ok(h.a.units.every(u => u.task !== 'harvesting'), 'nobody is sent anywhere else instead');
});

test('a node the state no longer listed is used up too, and that is the seat\'s own mistake', () => {
    const h = wood(); h.see(); h.node.amount = 0; h.see();
    assert.equal(h.order(HERE), '[ERROR] assign_workers: the wood at (-130, 30) is used up.');
    assert.deepEqual([h.ca.stats.actionsRejected, h.ca.stats.actionsContended], [1, 0]);
});

test('a node a rival emptied out of sight is not given away: the workers set out', () => {
    const h = wood({ at: { x: 20, z: 300 } });
    h.a._knownResIdx = new Set([h.idx]); h.a._knownResAmt = { [h.idx]: 40 };
    h.see(); h.node.amount = 0;
    const r = h.order({ targetX: 20, targetZ: 300 });
    assert.match(r, /^OK - /, r);
    assert.doesNotMatch(r, /used up/);
});

test('coordinates where nothing ever stood are answered as before', () => {
    const h = wood(); h.see();
    assert.match(h.order({ targetX: -90, targetZ: 90 }), /No known resource node or owned farm matches these coordinates/);
    assert.equal(h.ca.stats.actionsRejected, 1);
});

test('the counts: a node emptied out of sight stays discovered, and the prompt says what that means', () => {
    const h = wood({ at: { x: 20, z: 300 } });
    h.a._knownResIdx = new Set([h.idx]); h.a._knownResAmt = { [h.idx]: 40 };
    const before = h.see().nodes; h.node.amount = 0; const after = h.see().nodes;
    assert.equal(after.discovered.wood, before.discovered.wood, 'nothing is told of the rival');
    assert.equal(after.totalOnMap.wood, before.totalOnMap.wood - 1);
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../js/openai-ai.js'), 'utf8');
    assert.match(src, /stays in discovered until you see the place again/);
    assert.match(src, /AT LEAST totalOnMap minus discovered/);
    assert.doesNotMatch(src, /the difference between the two is what is still out there to find/);
});

// Recordings made before this have the old code; the state beside each order settles it.
test('an older recording is judged by the state it holds', () => {
    const rate = (nodes, params, code = 'assignNeedsResource') => {
        const l = new WarEval.Ledger();
        l.add({ type: 'match', build: 1500, players: [{ id: 'a', seat: 0, civ: 'greek', model: 'x' }] });
        l.add({ playerId: 'a', turn: 1, state: { clock: { matchSeconds: 60 }, nearestNodes: nodes },
            parsed: { commands: [{ action: 'assign_workers', params }] }, outcomes: [{ n: 1, action: 'assign_workers', code, verdict: 'avoidable' }] });
        const g = l.profile().seats[0].grounding;
        return [g.avoidable, g.contended];
    };
    const listed = [{ type: 'wood', x: -488, z: 84, amount: 12 }], at = { targetX: -488, targetZ: 84, count: 3 };
    assert.deepEqual(rate(listed, at), [0, 1], 'the state still listed it: it ran out since');
    assert.deepEqual(rate(listed, at, 'assignNodeUsedUp'), [0, 1]);
    assert.deepEqual(rate([], at), [1, 0], 'not listed: the seat\'s own');
    assert.deepEqual(rate(listed, { count: 3 }), [1, 0], 'no coordinates and no resource: a real mistake');
    assert.deepEqual(rate(listed, { ...at, resourceType: 'timber' }), [1, 0], 'a resource that does not exist');
});
