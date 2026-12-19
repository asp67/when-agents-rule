// A seat reads "speed" in map units per second (asp67, 4 Dec 2026). It was the bare
// stat, a multiple of a worker's pace, and seats took it for map units per second: one
// 587 units from a shrine with 256 s left reckoned a militia at 1.1 would need 534 s and
// gave up a march of 89 s. Now the figure it reads, the ETA its order is answered with and
// the march itself agree, at the arena's normal pace (2) and at the Bench's (1). Since b1450
// at the pace the match runs at, too: most matches are played at double speed, where the
// figure read half of what a unit covers.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

for (const normalSpeed of [2, 1]) {
    test(`at normal pace ${normalSpeed}, speed times the quoted ETA is the distance, and the unit gets there in that time`, () => {
        const m = new Realm({ seed: 7, normalSpeed });
        const [a, b] = m.startFixture(['greek', 'egyptian']);
        m.addBuilding(a, 'town_center', -300, 0);
        m.addBuilding(b, 'town_center', 300, 300);
        const mgr = m.game.openAIAIManager, ca = m.scripted(a);
        const def = m.exec('UNIT_DEFS.warrior');
        const shown = mgr.catalogStats(a, 'warrior', def).speed;
        assert.equal(shown, Math.round(def.speed * 3 * normalSpeed * 100) / 100, 'map units per second of the seat\'s clock');

        const u = m.addUnit(a, 'warrior', -200, 0);
        const dist = 200;
        const r = String(m.command(ca, 'move_units', { unitIds: [u.handle], targetX: 0, targetZ: 0, reason: 'march' }));
        const eta = Number((/~(\d+)s to arrive/.exec(r) || [])[1]);
        assert.ok(eta > 0, r);
        assert.ok(Math.abs(shown * eta - dist) <= shown, `speed ${shown} x ${eta} s should be ${dist}`);

        // The seat's seconds are real seconds at normal pace; the realm runs real ms.
        m.run((eta - 2) * 1000);
        assert.ok(Math.hypot(u.x, u.z) > 0, 'not there early');
        m.run(4000);
        assert.ok(Math.hypot(u.x, u.z) < 3, `arrived within the ETA: ${Math.hypot(u.x, u.z).toFixed(1)} from the target`);
    });
}

const board = speed => {
    const m = new Realm({ seed: 7, normalSpeed: 2 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    const tc = m.addBuilding(a, 'town_center', -300, 0);
    m.addBuilding(b, 'town_center', 300, 300);
    m.game.simSpeed = speed;
    return { m, a, b, tc, g: m.game, mgr: m.game.openAIAIManager, ca: m.scripted(a) };
};

test('at double speed a seat reads the double, in the catalog, the march note and a trebuchet site; under a Wonder the normal pace', () => {
    const { m, a, b, g, mgr, ca } = board(4);
    const def = m.exec('UNIT_DEFS.warrior');
    assert.equal(mgr.catalogStats(a, 'warrior', def).speed, Math.round(def.speed * 3 * 4 * 100) / 100);
    const u = m.addUnit(a, 'warrior', -200, 0);
    const r = String(m.command(ca, 'move_units', { unitIds: [u.handle], targetX: 0, targetZ: 0, matchSpeed: 'slowestUnit', reason: 'march' }));
    const eta = Number((/~(\d+)s to arrive/.exec(r) || [])[1]), said = Number((/all marching at ([\d.]+)/.exec(r) || [])[1]);
    assert.equal(said, mgr.catalogStats(a, 'warrior', def).speed, r);
    assert.ok(Math.abs(said * eta - 200) <= said, `speed ${said} x ${eta} s should be 200`);
    assert.equal(mgr.shownSpeed(0.25), 3, 'a simple trebuchet');
    g.anyWonderStanding = () => true;   // holds the match at normal pace
    assert.equal(mgr.catalogStats(a, 'warrior', def).speed, Math.round(def.speed * 3 * 2 * 100) / 100);
});

test('"walk back" is the time a worker takes from the node to the Town Center, on the seat\'s clock, at every speed', () => {
    for (const speed of [1, 2, 4]) {
        const { m, a, g, ca } = board(speed);
        const node = { type: 'stone', x: 99, z: 0, amount: 1000 };
        g.terrain.resources.push(node);
        (a._knownResIdx || (a._knownResIdx = new Set())).add(g.terrain.resources.length - 1);
        const w = m.addUnit(a, 'worker', -290, 0);
        const r = String(m.command(ca, 'assign_workers', { count: 1, resourceType: 'stone', targetX: 99, targetZ: 0, reason: 'stone' }));
        const said = Number((/Each load is a ~(\d+)s walk back to your nearest Town Center, one way\./.exec(r) || [])[1]);
        assert.equal(said, Math.ceil(399 / ((w.speed || 1) * 3 * speed)), r);
    }
});

test('an attack by id names its target as the state does, not by the German source name', () => {
    const { m, a, b, ca } = board(2);
    const u = m.addUnit(a, 'warrior', -200, 0);
    const tower = m.addBuilding(b, 'tower', -190, 0), far = m.game.aiManager.aiPlayers[1].buildings.find(x => x.type === 'town_center');
    m.addUnit(a, 'scout_cavalry', 290, 290);
    m.game.openAIAIManager.buildGameStateJSON(ca);
    const hit = id => String(m.command(ca, 'attack_target', { targetId: id, unitIds: [u.handle], reason: 'attack' }));
    assert.match(hit(tower.id), /engaging "tower" /);
    assert.match(hit(far.id), /ORDERED to attack "town_center" and now MARCHING/);
    const own = a.buildings[0];
    assert.match(hit(own.id), /Target "town_center" is your own town_center/);
});

test('the rules say what the number is, and leave the trebuchets\' speeds to the state, where they follow the pace', () => {
    const m = new Realm({ seed: 7, normalSpeed: 2 });
    const text = m.exec('OpenAIAIManager.defaultSystemPrompt()');
    assert.match(text, /"speed" \(map units per second\)/);
    assert.match(text, /simple_trebuchet \(reach 50,/);
    assert.match(text, /advanced_trebuchet \(reach 60,/);
    assert.doesNotMatch(text, /a worker is 1\.0/);
});
