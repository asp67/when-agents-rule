// A seat reads "speed" in map units per second (asp67, 4 Dec 2026). It was the bare
// stat, a multiple of a worker's pace, and seats took it for map units per second: one
// 587 units from a shrine with 256 s left reckoned a militia at 1.1 would need 534 s and
// gave up a march of 89 s. Now the figure it reads, the ETA its order is answered with and
// the march itself agree, at the arena's normal pace (2) and at the Bench's (1).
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

test('the rules say what the number is, and the trebuchets\' speeds are on the same scale', () => {
    const m = new Realm({ seed: 7, normalSpeed: 2 });
    const text = m.exec('OpenAIAIManager.defaultSystemPrompt()');
    assert.match(text, /"speed" \(map units per second\)/);
    assert.match(text, /simple_trebuchet \(speed 1\.5,/);
    assert.match(text, /advanced_trebuchet \(speed 3,/);
    assert.doesNotMatch(text, /a worker is 1\.0/);
});
