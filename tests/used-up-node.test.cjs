// b1459, from a survey of 20 December 2026. "The wood at (x, z) was already exhausted when
// your workers reached it" was written for a node another seat had emptied out of sight
// (asp67): the seat's memory was behind the world and its workers found out. It was also
// sent for every node the seat's own crew had mined out, which is nearly all of them, and
// read as an order that had gone to a dead node.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { Realm } = require('../tools/bench/realm.cjs');

function board(amount) {
    const m = new Realm({ seed: 5 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    m.addBuilding(a, 'town_center', 0, 0); m.addBuilding(b, 'town_center', 60, 0);
    m.scripted(a); m.scripted(b);                              // no rule-based brain sends anyone here
    const node = { type: 'wood', x: 30, z: 0, amount };
    // Food and wood far away: with none left on the map a seat is out (b1583).
    m.game.terrain.resources.push(node, { type: 'food', x: -500, z: 500, amount: 500 }, { type: 'wood', x: -500, z: 480, amount: 500 });
    const said = [];
    const log = m.game.logPlayerEvent;
    m.game.logPlayerEvent = function (p, text) { said.push([p.id, text]); return log.apply(this, arguments); };
    const work = (p, x, n = 1) => Array.from({ length: n }, (_, i) => {
        const u = m.addUnit(p, 'worker', x, 2 * i);
        Object.assign(u, { task: 'harvesting', harvestTarget: node, isMoving: true, targetX: node.x, targetZ: node.z });
        return u;
    });
    return { m, a, b, node, said, work };
}
const of = (h, p) => h.said.filter(([id]) => id === p.id).map(([, t]) => t);

test('a seat that mined the node out is told so, once', () => {
    const h = board(40); h.work(h.a, 20, 3); h.m.advance(60000);
    assert.equal(h.node.amount, 0);
    const said = of(h, h.a);
    assert.equal(said.length, 1, said.join(' | '));
    assert.match(said[0], /^The wood at \(30, 0\) is used up: your own workers took the last of it — they are moving on to the nearest wood you have discovered, or going idle if you have none left\.$/);
    assert.equal(of(h, h.b).length, 0, 'nobody else hears of it');
});

test('a node a rival emptied is still reported as found empty', () => {
    const h = board(20); h.work(h.b, 32, 2); h.work(h.a, -200, 1); h.m.advance(60000);
    assert.equal(h.node.amount, 0);
    assert.match(of(h, h.a).join(' | '), /^The wood at \(30, 0\) was already exhausted when your workers reached it — they are moving on/);
    assert.match(of(h, h.b).join(' | '), /^The wood at \(30, 0\) is used up: your own workers/, 'the rival did empty it');
});

test('a node both worked goes by who took the last load', () => {
    const h = board(60); const [mine] = h.work(h.a, 29, 1); h.m.advance(3000);
    assert.equal(h.node.amount, 50, 'one load is ours');
    h.work(h.b, 31, 5); h.m.advance(30000);
    assert.equal(h.node.amount, 0); assert.ok(mine.health > 0);
    assert.equal(h.node.emptiedBy, h.b.id);
    assert.match(of(h, h.a).join(' | '), /was already exhausted when/);
});

test('the analyzer takes the node off the board on either sentence', () => {
    const c = vm.createContext({ console, document: {} });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/analyzer.js'), 'utf8') + '\nthis.TA = TranscriptAnalyzer;', c);
    for (const how of ['was already exhausted when your workers reached it', 'is used up: your own workers took the last of it']) {
        const m = c.TA.NODE_GONE_RE.exec(`27s ago: The gold at (-13, 306) ${how} — they are moving on`);
        assert.deepEqual([m[1], m[2], m[3], m[4]], ['27', 'gold', '-13', '306']);
    }
});
