// b1462, from a four-seat match of 20 December 2026. A seat sent 16 + 8 + 9 workers off food
// and wood to stone and gold with "whenCarrying": "deliverLoad". A round later those still
// carrying their last load stood under food and wood again ("food": 11, "wood": 6), so it
// sent "the remaining" ones: four were taken off the stone they had just been given, and
// for the wood it read "all 6 are constructing or fighting" while nobody built or fought.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

function village() {
    const m = new Realm({ seed: 14 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    m.addBuilding(a, 'town_center', 0, 0); m.addBuilding(b, 'town_center', 300, 0);
    const c = m.scripted(a); m.scripted(b);
    const g = m.game, M = g.openAIAIManager, ctl = M.aiControllers.find(x => x.aiPlayer === a) || c;
    const nodes = {};
    [['food', 40, 0], ['wood', 0, 40], ['stone', -40, 0], ['gold', 0, -40]].forEach(([type, x, z]) => {
        nodes[type] = { type, x, z, amount: 1000 }; g.terrain.resources.push(nodes[type]);
    });
    M.discoveredNodesOfType = (_, __, type) => [nodes[type]].filter(n => n && n.amount > 0);
    const gatherer = (type, carrying) => {
        const n = nodes[type], w = m.addUnit(a, 'worker', n.x * 0.8, n.z * 0.8);
        Object.assign(w, { task: carrying ? 'carrying' : 'harvesting', harvestTarget: n, isMoving: true, targetX: carrying ? 0 : n.x, targetZ: carrying ? 0 : n.z });
        if (carrying) Object.assign(w, { carryingResource: true, carryingResourceType: type, harvestAmount: 10 });
        return w;
    };
    // What a seat is shown, and what "from" then reads: one snapshot, as in a match.
    const look = () => { const s = M.buildGameStateJSON(ctl); M.rememberWorkerPools(ctl); ctl._shownWorkers = Object.assign({}, s.workers); ctl._pulledThisTurn = {}; return s; };
    const assign = p => M.executeAssignWorkers(a, g, p);
    return { m, g, a, nodes, gatherer, look, assign, job: w => M.constructor.workerJob(g, w) };
}

test('a worker delivering its last load is counted under the job it goes to next', () => {
    const h = village();
    const w = h.gatherer('food', true), other = h.gatherer('food', false);
    h.look();
    assert.match(h.assign({ from: 'food', resourceType: 'stone', count: 2, whenCarrying: 'deliverLoad' }), /^OK - Reassigned 2 .*1 of them are carrying/);
    const s = h.look();
    assert.equal(s.workers.food, 0); assert.equal(s.workers.stone, 2);
    assert.equal(w.harvestAmount, 10, 'the load is still in its hands');
    assert.ok(s.ordersInProgress.some(o => o.order === 'assign_workers' && o.units === 1), 'and the order still shows as under way');
    const food = h.a.resources.food;
    h.m.run(30000);
    assert.ok(h.a.resources.food >= food + 10, 'the load is banked');
    assert.equal(h.job(w), 'stone'); assert.equal(h.job(other), 'stone');
});

test('the next order does not take them off the job they were just given', () => {
    const h = village();
    const w = h.gatherer('food', true), left = h.gatherer('food', false);
    h.look();
    h.assign({ from: 'food', resourceType: 'gold', count: 1, whenCarrying: 'deliverLoad' });   // takes the empty-handed one
    h.look();
    h.assign({ from: 'food', resourceType: 'stone', count: 1, whenCarrying: 'deliverLoad' });  // and now the carrier
    h.look();
    assert.match(h.assign({ from: 'food', resourceType: 'gold', count: 5, whenCarrying: 'deliverLoad' }), /^\[ERROR\] assign_workers "food": empty \(workers\.food is 0\)\./);
    assert.equal(h.job(w), 'stone'); assert.equal(h.job(left), 'gold');
});

test('they can be moved on by name of the new job, and the reply says from where', () => {
    const h = village();
    const w = h.gatherer('food', true);
    h.look(); h.assign({ from: 'food', resourceType: 'stone', count: 1, whenCarrying: 'deliverLoad' });
    h.look();
    assert.match(h.assign({ from: 'stone', resourceType: 'food', count: 1, whenCarrying: 'deliverLoad' }), /^OK - Reassigned 1 .*pulled: 1 from stone\./);
    assert.equal(h.job(w), 'food');
});

test('a node that ran dry, or a newer order, leaves no job behind', () => {
    const h = village();
    const w = h.gatherer('food', true);
    h.look(); h.assign({ from: 'food', resourceType: 'stone', count: 1, whenCarrying: 'deliverLoad' });
    h.nodes.stone.amount = 0; assert.equal(h.job(w), 'food');
    h.nodes.stone.amount = 5; assert.equal(h.job(w), 'stone');
    w._orderToken = -1; assert.equal(h.job(w), 'food');
});

test('workers who went over while the seat was thinking are not called builders or fighters', () => {
    const h = village();
    const a = h.gatherer('wood', false), b = h.gatherer('wood', false);
    h.gatherer('gold', false);                                    // someone else could go
    h.look();
    for (const w of [a, b]) w.harvestTarget = h.nodes.stone;      // no new order: the job changed by itself
    assert.equal(h.assign({ from: 'wood', resourceType: 'stone', count: 2 }), '[ERROR] assign_workers "wood": all 2 are on stone by now.');
    b.isAttacking = true; b.harvestTarget = h.nodes.wood;
    assert.equal(h.assign({ from: 'wood', resourceType: 'stone', count: 2 }), '[ERROR] assign_workers "wood": 1 are on stone by now, the other 1 are constructing or fighting.');
    a.isAttacking = true; a.harvestTarget = h.nodes.wood;
    assert.equal(h.assign({ from: 'wood', resourceType: 'stone', count: 2 }), '[ERROR] assign_workers "wood": all 2 are constructing or fighting.');
});

test('a farm whose farmer is still delivering gets no second one', () => {
    const h = village();
    const farm = h.m.addBuilding(h.a, 'farm', 15, 15);
    const w = h.gatherer('wood', true), spare = h.gatherer('wood', false);
    h.look();
    h.assign({ from: 'wood', resourceType: 'farm', count: 1, whenCarrying: 'skipAssignment' });
    assert.equal(h.job(spare), 'farm');
    Object.assign(spare, { farmRef: null, task: 'harvesting', harvestTarget: h.nodes.wood }); farm.assignedWorker = null;
    h.look();
    Object.assign(spare, { health: 0 });
    assert.match(h.assign({ from: 'wood', resourceType: 'farm', count: 1, whenCarrying: 'deliverLoad' }), /^OK - Sent 1/);
    Object.assign(spare, { health: 100 });
    const s = h.look();
    assert.equal(s.workers.farm, 1); assert.equal(s.workers.wood, 1);
    assert.match(h.assign({ from: 'wood', resourceType: 'farm', count: 1 }), /already manned/);
    h.m.run(30000);
    assert.equal(farm.assignedWorker, w);
});

test('a farmer sent elsewhere with deliverLoad banks its food and goes', () => {
    const h = village();
    const farm = h.m.addBuilding(h.a, 'farm', 15, 15);
    const w = h.m.addUnit(h.a, 'worker', 12, 12);
    Object.assign(w, { task: 'carrying', farmRef: farm, carryingResource: true, carryingResourceType: 'food', harvestAmount: 10, isMoving: true, targetX: 0, targetZ: 0 });
    farm.assignedWorker = w;
    h.look();
    assert.match(h.assign({ from: 'farm', resourceType: 'gold', count: 1, whenCarrying: 'deliverLoad' }), /^OK - Reassigned 1 .*pulled: 1 farming. 1 of them are carrying/);
    assert.equal(h.look().workers.gold, 1);
    const food = h.a.resources.food;
    h.m.run(30000);
    assert.ok(h.a.resources.food >= food + 10, 'the food is banked');
    assert.equal(h.job(w), 'gold'); assert.equal(w.farmRef, null); assert.equal(farm.assignedWorker, null);
});

test('the rules say that gathered goods need a finished Town Center', () => {
    const m = new Realm({ seed: 1 });
    const text = require('node:vm').runInContext('OpenAIAIManager.defaultSystemPrompt()', m.context);
    assert.match(text, /yours only once they deliver it to a finished Town Center\. Without one, nothing gathered is banked\./);
});

// b1466, from the same medium series: Mistral asked for 2 from "idle" and read "pulled: 1 idle,
// 1 farming" as its pool being ignored. One of the two had taken up an unmanned farm by itself
// (game rule) while the seat was thinking. It is still taken; the reply now says what happened.
test('an idle worker that went to a farm on its own is taken as idle, and the reply says so', () => {
    const h = village();
    const farm = h.m.addBuilding(h.a, 'farm', 20, 20);
    const idle = h.m.addUnit(h.a, 'worker', 5, 5), hand = h.m.addUnit(h.a, 'worker', 18, 18);
    const s = h.look();
    assert.equal(s.workers.idle, 2);
    // what the game does with idle hands and an unmanned field (game.js, "Idle hands back onto unmanned fields")
    Object.assign(hand, { farmRef: farm, task: 'farm_work' }); farm.assignedWorker = hand;
    const r = h.assign({ from: 'idle', resourceType: 'wood', count: 2 });
    assert.match(r, /pulled: 2 idle\. 1 of them had gone to an unmanned farm on its own since the state you read, and that farm has no farmer now\./);
    assert.doesNotMatch(r, /farming/);
    assert.equal(farm.assignedWorker, null, 'the farm is indeed left without a farmer');
    assert.equal(h.job(idle), 'wood'); assert.equal(h.job(hand), 'wood');
    h.look();
    assert.doesNotMatch(h.assign({ from: 'wood', resourceType: 'stone', count: 1 }), /unmanned farm/, 'no sentence when nobody went to a farm');
});
