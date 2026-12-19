// b1453: the replies say who builds and when an order takes the builder off. In a match of
// 19 December 2026 a seat ordered an archery range and, in the same reply, sent worker #11 to
// scout. The harness had just picked #11 to build; neither reply said so, the second claimed
// "no worker was idle, so one was pulled off gathering", and the site stood at 0% for 40 s.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

function board(workers = 1) {
    const m = new Realm({ seed: 5 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    a.age = 'bronze'; b.age = 'bronze'; a.researchedTechs.house = true;
    Object.assign(a.resources, { food: 2000, wood: 2000, stone: 2000, gold: 2000 });
    m.addBuilding(a, 'town_center', -150, 0); m.addBuilding(b, 'town_center', 150, 0);
    const ca = m.scripted(a); m.scripted(b);
    const ws = Array.from({ length: workers }, (_, i) => m.addUnit(a, 'worker', i * 3, 0));
    const gather = w => { w.task = 'harvesting'; w.harvestTarget = { type: 'wood', x: w.x, z: w.z, amount: 1e6 }; };
    const order = (action, p) => String(m.command(ca, action, { reason: 'test', ...p }));
    return { m, a, ws, gather, order };
}
const LEFT = /This took the builder off: house at \(-?\d+, -?\d+\)\. Nobody is building there now\./;

test('the builder is named, idle or pulled off its work', () => {
    let h = board();
    assert.match(h.order('build_structure', { buildingType: 'house', targetX: 20, targetZ: 0 }), new RegExp(`idle worker #${h.ws[0].handle} is building it`));
    h = board(); h.gather(h.ws[0]);
    assert.match(h.order('build_structure', { buildingType: 'house', targetX: 20, targetZ: 0 }), new RegExp(`worker #${h.ws[0].handle} was pulled off gathering to build .* will return afterwards`));
    assert.equal(h.ws[0].task, 'building');
});

test('explore and move_units still take a named builder, and say which site it leaves', () => {
    for (const [action, p] of [['explore', { tile: 'D4' }], ['move_units', { targetX: -60, targetZ: 0 }]]) {
        const h = board(), w = h.ws[0]; h.gather(w);
        h.order('build_structure', { buildingType: 'house', targetX: 20, targetZ: 0 });
        const r = h.order(action, { unitIds: [w.handle], ...p });
        assert.match(r, /OK - /, r); assert.match(r, LEFT, r);
        assert.doesNotMatch(r, /no worker was idle|gathering/, r);
        if (action === 'explore') assert.match(r, /it was pulled off building — give it a job again once it arrives/, r);
        assert.notEqual(w.task, 'building', 'the order stands');
    }
});

test('delete_unit says so too', () => {
    const h = board(); h.order('build_structure', { buildingType: 'house', targetX: 20, targetZ: 0 });
    assert.match(h.order('delete_unit', { unitType: 'worker' }), LEFT);
});

test('nothing is said while another worker builds on, or when no builder is taken', () => {
    const h = board(3);
    h.order('build_structure', { buildingType: 'house', targetX: 20, targetZ: 0 });
    const site = h.a.buildings.find(b => b.underConstruction);
    h.order('repair_building', { targetX: site.x, targetZ: site.z, count: 1 });
    const builders = h.ws.filter(u => u.buildTarget === site), other = h.ws.find(u => u.buildTarget !== site);
    assert.equal(builders.length, 2);
    assert.doesNotMatch(h.order('move_units', { unitIds: [other.handle], targetX: -60, targetZ: 0 }), /took the builder/);
    assert.doesNotMatch(h.order('move_units', { unitIds: [builders[0].handle], targetX: -60, targetZ: 0 }), /took the builder/);
    assert.match(h.order('move_units', { unitIds: [builders[1].handle], targetX: -60, targetZ: 0 }), LEFT);
});

test('an explore that names no unit keeps its sentence; one that names a gatherer says what it was taken from', () => {
    const h = board(2); h.ws.forEach(h.gather);
    assert.match(h.order('explore', { tile: 'D4' }), /no worker was idle, so one was pulled off gathering — give it a job/);
    const left = h.ws.find(u => u.task !== 'scouting');
    const r = h.order('explore', { tile: 'D5', unitIds: [left.handle] });
    assert.match(r, /\(it was pulled off gathering — give it a job/, r); assert.doesNotMatch(r, /no worker was idle/, r);
});
