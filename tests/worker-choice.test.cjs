// b1454: which worker the harness takes when the seat leaves the choice to it. In a match of
// 19 December 2026 a tower took worker #2 as its builder, the explore after it in the same
// reply named #2, and the site stood empty. The game then sent the first idle worker in the
// list, a scout resting 674 units away beside the enemy's base; it died on the way.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

function board(spots) {
    const m = new Realm({ seed: 5 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    a.age = 'bronze'; b.age = 'bronze'; a.researchedTechs.house = true;
    Object.assign(a.resources, { food: 2000, wood: 2000, stone: 2000, gold: 2000 });
    m.addBuilding(a, 'town_center', -150, 0); m.addBuilding(b, 'town_center', 150, 0);
    const ca = m.scripted(a); m.scripted(b);
    const ws = spots.map(([x, z]) => m.addUnit(a, 'worker', x, z));
    const gather = (w, type = 'wood') => { w.task = 'harvesting'; w.harvestTarget = { type, x: w.x, z: w.z, amount: 1e6 }; };
    const order = (action, p) => String(m.command(ca, action, { reason: 'test', ...p }));
    const reply = cmds => m.game.openAIAIManager.executeTurn(ca, { commands: cmds.map(([action, p]) => ({ action, params: { reason: 'test', ...p } })) });
    return { m, a, ca, ws, gather, order, reply, site: () => a.buildings.find(b2 => b2.underConstruction) };
}
const HOUSE = { buildingType: 'house', targetX: 20, targetZ: 0 };

test('"worker" never empties a building site while another worker can go', () => {
    const h = board([[0, 0], [3, 0], [6, 0]]);
    h.gather(h.ws[1]); h.gather(h.ws[2]);
    h.order('build_structure', HOUSE);
    assert.equal(h.ws[0].task, 'building');
    const r = h.order('explore', { tile: 'D4', unitType: 'worker' });
    assert.equal(h.ws[0].task, 'building', r);
    assert.match(r, /no worker was idle, so one was pulled off gathering/, r);
});

test('an idle worker goes first, and the nearest of them', () => {
    const h = board([[-140, 0], [60, 0], [5, 0]]);
    h.gather(h.ws[2]);
    const r = h.order('explore', { tile: 'D4', unitType: 'worker' });
    assert.match(r, new RegExp(`Sent your worker #${h.ws[1].handle} `), r);
    assert.doesNotMatch(r, /pulled off/, r);
});

test('without an idle one the ladder decides: a gatherer before a farmer', () => {
    const h = board([[0, 0], [3, 0]]);
    const farm = h.m.addBuilding(h.a, 'farm', 0, 10);
    h.ws[0].task = 'farm_work'; h.ws[0].farmRef = farm; farm.assignedWorker = h.ws[0];
    h.gather(h.ws[1]);
    const r = h.order('explore', { tile: 'D4', unitType: 'worker' });
    assert.match(r, new RegExp(`Sent your worker #${h.ws[1].handle} `), r);
});

test('with builders only, a worker asked for still goes, and the reply says what it left', () => {
    const h = board([[0, 0]]);
    h.order('build_structure', HOUSE);
    const r = h.order('explore', { tile: 'D4', unitType: 'worker' });
    assert.match(r, /OK - Sent your worker/, r); assert.match(r, /This took the builder off: house/, r);
});

test('a builder is not one the same reply sends elsewhere by number, wherever that order stands', () => {
    for (const flip of [false, true]) for (const [action, p] of [['explore', { tile: 'D4' }], ['move_units', { targetX: -60, targetZ: 0 }]]) {
        const h = board([[18, 0], [-20, 0]]);
        h.gather(h.ws[0]); h.gather(h.ws[1]);
        const cmds = [['build_structure', HOUSE], [action, { unitIds: [h.ws[0].handle], ...p }]];
        h.reply(flip ? cmds.reverse() : cmds);
        assert.equal(h.ws[1].task, 'building', `${action} ${flip}`);
        assert.notEqual(h.ws[0].task, 'building', `${action} ${flip}`);
    }
});

test('with nobody else to build, the named worker is taken as before', () => {
    const h = board([[18, 0]]);
    h.reply([['build_structure', HOUSE], ['move_units', { unitIds: [h.ws[0].handle], targetX: -60, targetZ: 0 }]]);
    assert.ok(h.site(), 'the building was placed');
});

test('a trebuchet site is promised to no worker: only an engineer builds it', () => {
    const h = board([[18, 0]]);
    const site = { type: 'trebuchet', x: 30, z: 0, underConstruction: true, health: 10 };
    const note = h.m.game.openAIAIManager.leftSitesNote(h.a, [site]);
    assert.match(note, /trebuchet at \(30, 0\)\. Nobody is building there now\.$/);
});

test('the nearest idle worker takes up an abandoned site, not the first in the list', async () => {
    const h = board([[18, 0], [-140, 60], [40, 0]]);
    h.gather(h.ws[0]); h.ws[1].task = 'scouting'; h.ws[2].task = 'scouting';
    h.order('build_structure', HOUSE);
    const builder = h.ws.find(w => w.task === 'building');
    h.ws[1].task = null; h.ws[2].task = null;
    const site = h.site();
    const r = h.order('move_units', { unitIds: [builder.handle], targetX: 0, targetZ: 80 });
    assert.match(r, new RegExp(`Nobody is building there now; your idle worker #${h.ws[2].handle} at \\(40, 0\\) goes by itself\\.`), r);
    await h.m.advance(300);
    assert.equal(h.ws[2].buildTarget, site);
    assert.notEqual(h.ws[1].task, 'building');
});

// b1455 (asp67): about 12 s of walking, and no further unasked.
test('an idle worker takes up a site within 150 and leaves one beyond it', async () => {
    for (const [x, goes] of [[165, true], [175, false]]) {
        const h = board([[18, 0], [x, 0]]), [builder, idle] = h.ws;
        h.gather(builder); idle.task = 'scouting';
        h.order('build_structure', HOUSE);
        const site = h.site(); idle.task = null;
        assert.equal(builder.buildTarget, site);
        const r = h.order('move_units', { unitIds: [builder.handle], targetX: 0, targetZ: -300, mode: 'march' });
        assert.match(r, goes ? /goes by itself\.$/ : /Nobody is building there now\.$/, r);
        await h.m.advance(300);
        assert.equal(idle.buildTarget === site, goes, `idle worker ${x - 20} away`);
    }
});

test('a builder that has finished goes on to another site only within 150', () => {
    for (const [x, goes] of [[140, true], [160, false]]) {
        const h = board([[0, 0]]), w = h.ws[0];
        const site = h.m.addBuilding(h.a, 'house', x, 0); site.underConstruction = true;
        w.task = 'building'; w._formerTask = null;
        h.m.game.releaseBuilder(w, null);
        assert.equal(w.buildTarget === site, goes, `site ${x} away`);
    }
});

// b1501: a farm nobody works is no reason to cross the map either. Villagers walked up to 608
// units to one, without an order, past the enemy's towns.
test('an idle worker takes up an unmanned farm nearby by itself, and none beyond a site\'s distance', () => {
    const h = board([[0, 0]]), limit = h.m.exec('Game').SITE_VICINITY;
    const far = h.m.addBuilding(h.a, 'farm', limit + 10, 0);
    h.m.advance(1000);
    assert.ok(!h.ws[0].task && !h.ws[0].farmRef && !h.ws[0].isMoving, 'it waits for an order');
    const near = h.m.addBuilding(h.a, 'farm', limit - 10, 0);
    h.m.advance(100);
    assert.equal(h.ws[0].farmRef, near); assert.equal(near.assignedWorker, h.ws[0]);
    assert.ok(!far.assignedWorker);
});

test('the nearest idle worker takes the farm, and every farm in reach gets one', () => {
    const h = board([[-90, 0], [5, 0], [-80, 30]]), farm = h.m.addBuilding(h.a, 'farm', 20, 0);
    h.m.advance(100);
    assert.equal(farm.assignedWorker, h.ws[1]); assert.ok(!h.ws[0].task && !h.ws[2].task);
    const more = [h.m.addBuilding(h.a, 'farm', 10, 20), h.m.addBuilding(h.a, 'farm', 10, -20)];
    h.m.advance(200);
    assert.ok(more.every(f => f.assignedWorker) && h.ws.every(w => w.farmRef), 'nobody waits for somebody else');
});

test('an order still sends a worker to a farm at any distance', () => {
    const h = board([[-60, 0]]), farm = h.m.addBuilding(h.a, 'farm', 140, 0);
    h.m.advance(200); assert.ok(!farm.assignedWorker);
    const r = h.order('assign_workers', { resourceType: 'farm', count: 1 });
    assert.match(r, /^OK/, r); assert.equal(farm.assignedWorker, h.ws[0]);
});

test('a new Town Center sends idle workers back to the fields nearby, not across the map', () => {
    const h = board([[0, 0], [-100, 60]]);
    const farm = h.m.addBuilding(h.a, 'farm', 10, 0), far = h.m.addBuilding(h.a, 'farm', 60, -190);
    h.m.game.onTownCenterBuilt(h.a);
    assert.equal(farm.assignedWorker, h.ws[0]); assert.ok(!far.assignedWorker);
});
