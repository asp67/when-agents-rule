// b1452 (asp67): models sent "repair troops" to a building that did not get finished.
// repair_building now builds on at an unfinished one, and goes to the building that was named
// or to none: in a match of 19 December 2026 an order for an unfinished tower sent three
// workers to the undamaged-looking academy beside it.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

function board() {
    const m = new Realm({ seed: 5 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    a.age = 'bronze'; b.age = 'bronze';
    m.addBuilding(a, 'town_center', -150, 0); m.addBuilding(b, 'town_center', 150, 0);
    const ca = m.scripted(a); m.scripted(b);
    const order = p => String(m.command(ca, 'repair_building', { reason: 'test', ...p }));
    const site = (type, x, z) => m.addBuilding(a, type, x, z, { underConstruction: true, health: 20, buildProgress: 0 });
    const hands = n => Array.from({ length: n }, (_, i) => m.addUnit(a, 'worker', i * 2, 0));
    // At work, so that none takes up an abandoned site of its own accord.
    const busy = ws => ws.forEach(w => { w.task = 'harvesting'; w.harvestTarget = { type: 'wood', x: w.x, z: w.z, amount: 1e6 }; });
    return { m, a, b, g: m.game, ca, order, site, hands, busy };
}

test('the named unfinished building is built, not the damaged one beside it', () => {
    const h = board(), tower = h.site('tower', 20, 0), academy = h.m.addBuilding(h.a, 'academy', 25, 9);
    academy.health = academy.maxHealth - 1;
    const ws = h.hands(4); h.busy(ws);
    h.m.run(3000);
    assert.equal(tower.buildProgress, 0, 'with every hand at work nobody builds it');
    const r = h.order({ targetX: 20, targetZ: 0, count: 3 });
    assert.match(r, /^Command .*OK - 3 worker\(s\) go to build your unfinished tower at \(20, 0\), 0% built\. They idle when it is finished|^OK - 3 worker\(s\) go to build your unfinished tower at \(20, 0\), 0% built\. They idle when it is finished/, r);
    assert.equal(ws.filter(w => w.buildTarget === tower && w.task === 'building').length, 3);
    for (let i = 0; i < 80 && tower.underConstruction; i++) h.m.run(500);
    assert.equal(tower.underConstruction, false, 'it got finished');
    assert.equal(academy.health, academy.maxHealth - 1, 'nobody went next door');
});

test('more hands build faster', () => {
    const time = count => {
        const h = board(), site = h.site('tower', 4, 4); h.busy(h.hands(5));
        h.order({ targetX: 4, targetZ: 4, count });
        let t = 0; while (site.underConstruction && t < 60000) { h.m.run(250); t += 250; }
        return t;
    };
    const one = time(1), five = time(5);
    assert.ok(five < one / 3, `one ${one}, five ${five}`);
});

test('a whole building, or none, is said and nobody is sent', () => {
    const h = board(), ws = h.hands(2); h.busy(ws);
    const house = h.m.addBuilding(h.a, 'house', 20, 0), barracks = h.m.addBuilding(h.a, 'barracks', 28, 0);
    barracks.health = barracks.maxHealth / 2; h.site('tower', -30, 0);
    const list = /Damaged or unfinished now: barracks at \(28, 0\) 50% HP; tower at \(-30, 0\) 0% built\./;
    let r = h.order({ targetX: 20, targetZ: 0 });
    assert.match(r, /\[ERROR\] Your house at \(20, 0\) is finished and undamaged\./, r); assert.match(r, list, r);
    house.health = 0; h.g.destroyTarget(house);   // razed while the seat was thinking
    r = h.order({ targetX: 20, targetZ: 0 });
    assert.match(r, /\[ERROR\] No building of yours at \(20, 0\)\./, r); assert.match(r, list, r);
    assert.ok(ws.every(w => w.task === 'harvesting'), 'nobody left its work');
});

test('without coordinates the most damaged building is mended, never a site; a site is pointed out when nothing is damaged', () => {
    const h = board(), ws = h.hands(2); h.busy(ws);
    const tower = h.site('tower', 20, 0);
    const r = h.order({});
    assert.match(r, /\[ERROR\] None of your buildings are damaged — nothing to repair\. To finish an unfinished one, give its coordinates\. Damaged or unfinished now: tower at \(20, 0\) 0% built\./, r);
    const barracks = h.m.addBuilding(h.a, 'barracks', -20, 0); barracks.health = barracks.maxHealth / 2;
    assert.match(h.order({}), /1 worker\(s\) repairing your barracks at \(-20, 0\)/);
    assert.equal(tower.buildProgress, 0);
});

test('an engineer builds no tower, and a damaged tower beside a trebuchet site is the one mended', () => {
    const h = board(), e = h.m.addUnit(h.a, 'engineer', 0, 10);
    h.site('tower', 20, 0);
    assert.match(h.order({ targetX: 20, targetZ: 0 }), /No workers available to build .*Only villagers build buildings; engineers build trebuchets only/);
    const tower = h.m.addBuilding(h.a, 'tower', -40, 0); tower.health = tower.maxHealth / 2;
    h.site('trebuchet', -40, 9); h.hands(1);
    assert.match(h.order({ targetX: -40, targetZ: 0 }), /1 worker\(s\) repairing your tower at \(-40, 0\)/);
    assert.ok(!e.buildTarget, 'the engineer stays where it is');
});

test('a farm tells that one hand stays on it', () => {
    const h = board(); h.hands(2); h.site('farm', 10, 10);
    assert.match(h.order({ targetX: 10, targetZ: 10, count: 2 }), /2 worker\(s\) go to build your unfinished farm at \(10, 10\), 0% built\. One stays on as its farmer/);
});
