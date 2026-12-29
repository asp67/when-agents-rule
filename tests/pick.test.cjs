'use strict';
// What is under the pointer (js/engine/pick.js, build 1541): the picture decides, not the spot a thing stands on.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..');
function scene({ half = 20, units = [], buildings = [], nodes = [] } = {}) {
    const s = { window: {}, document: { getElementById: () => null }, console, TexGen: { TERRAIN_WORLD: 1000, TERRAIN_LAND: 417, TERRAIN_SEED: 1 } }; s.window = s; vm.createContext(s);
    for (const f of ['math3d', 'pick', 'gamerenderer']) vm.runInContext(fs.readFileSync(path.join(root, 'js/engine', f + '.js'), 'utf8'), s);
    const r = Object.create(s.EngineRenderer.prototype), size = { left: 40, top: 30, width: 1000, height: 600, right: 1040, bottom: 630 };
    const box = (w, h, d) => { const P = [], I = []; for (const x of [-w / 2, w / 2]) for (const y of [0, h]) for (const z of [-d / 2, d / 2]) P.push(x, y, z); for (const [a, b, c, e] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) I.push(a, b, c, a, c, e); return { positions: P, indices: I }; };
    const place = (x, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, z, 1];
    for (const b of buildings) b._engine = { casters: [{ mesh: box(...(b.box || [6, 4, 6])), model: place(b.x, b.z) }] };
    Object.assign(r, { canvas: { clientHeight: 600, clientWidth: 1000, width: 1000, height: 600, getBoundingClientRect: () => size }, W: 1000, H: 600, cameraTarget: { x: 0, y: 0, z: 0 }, _halfH: half, _yaw: 0, _pitch: .62,
        units, buildings, terrain: { resources: nodes }, entityHidden: e => !!e.hidden, unitFacing: u => u.way || 0, _srcMesh: (kind, args) => box(...args), _resourceEntries: n => ({ opaque: [{ kind: 'box', args: n.box || [3, 4, 3], model: place(n.x, n.z) }] }),
        _resourceChunks: () => ({ list: [{ members: nodes.map((n, i) => ({ i, x: n.x, z: n.z, shown: n.amount > 0 && !n.hidden, stage: 0 })) }] }) });
    const at = (x, y, z) => { const p = r.worldToScreen(x, y, z); return [p.x + size.left, p.y + size.top]; };
    return { s, r, at, pick: (x, y, z, o, dx = 0, dy = 0) => { const [px, py] = at(x, y, z), h = r.pickAt(px + dx, py + dy, o); return h && h.ent; } };
}
const man = (x, z, o) => ({ type: 'worker', health: 50, x, z, ...o }), house = (x, z, o) => ({ type: 'house', health: 500, x, z, ...o }), tree = (x, z, o) => ({ type: 'wood', amount: 100, x, z, ...o });

test('a roof, a wall and a tree top select what they belong to, near and far', () => {
    for (const half of [10, 20, 45]) {
        const h = house(0, 0), t = tree(9, 0), c = scene({ half, buildings: [h], nodes: [t] });
        for (const [x, y, z] of [[0, 4, 0], [2.7, 3.9, -2.7], [0, 2, 3], [-2.8, .2, 3]]) assert.equal(c.pick(x, y, z), h, `house at ${[x, y, z]}, view ${half}`);
        for (const [x, y, z] of [[9, 4, 0], [9, 2, 1.5], [10.2, 3.8, 0]]) assert.equal(c.pick(x, y, z), t, `tree at ${[x, y, z]}, view ${half}`);
        assert.equal(c.pick(-12, 0, 9), null, 'open ground');
    }
});
test('somebody in front of a house is meant, somebody behind it is not', () => {
    const front = man(0, 5), back = man(0, -4.5), h = house(0, 0), c = scene({ units: [front, back], buildings: [h] });
    assert.equal(c.pick(0, 1, 5), front); assert.equal(c.pick(0, 1, -4.5), h); assert.equal(c.pick(0, 3.5, 0), h);
});
test('of two bodies in a line the foremost, of two side by side the one that was hit', () => {
    const a = man(0, 0), b = man(0, 1.2), d = man(1.3, 0), c = scene({ half: 10, units: [a, b, d] });
    assert.equal(c.pick(0, .6, 1.2), b); assert.equal(c.pick(1.3, 1, 0), d); assert.equal(c.pick(0, 1.7, 0), a);
});
test('a worker at a tree and the tree can both be hit', () => {
    const w = man(1.8, 1), t = tree(0, 0), c = scene({ half: 10, units: [w], nodes: [t] });
    assert.equal(c.pick(1.8, 1, 1), w); assert.equal(c.pick(-.6, 3, 1), t);
    const before = man(0, 2.2), behind = man(0, -5), d = scene({ half: 10, units: [before, behind], nodes: [tree(0, 0)] });
    assert.equal(d.pick(0, 1, 2.2), before, 'in front of the trunk'); assert.equal(d.pick(0, 1, -5).type, 'wood', 'far behind it');
});
test('from far away a unit has a margin, also before a house; a near miss finds the nearest', () => {
    const w = man(0, 5), h = house(0, 0), c = scene({ half: 60, units: [w], buildings: [h] });
    assert.equal(c.pick(0, 1, 5, {}, 7, 0), w, 'seven pixels beside him');
    const lone = man(20, 20), e = scene({ half: 60, units: [lone] });
    assert.equal(e.pick(20, 1, 20, {}, 15, 0), lone); assert.equal(e.pick(20, 1, 20, {}, 40, 0), null);
    assert.equal(e.pick(20, 1, 20, { for: 'order' }, 25, 0), null); assert.equal(e.pick(20, 1, 20, { touch: true }, 26, 0), lone, 'a finger is not a cursor');
});
test('only what is drawn can be hit, and only what is asked for', () => {
    const list = [{ hidden: true }, { health: 0 }, { mesh: { visible: false } }];
    for (const o of list) { const c = scene({ units: [man(0, 0, o)], buildings: [house(9, 0, o)] }); assert.equal(c.pick(0, 1, 0), null, JSON.stringify(o)); assert.equal(c.pick(9, 2, 0), null, JSON.stringify(o)); }
    const cut = scene({ nodes: [tree(0, 0, { amount: 0 })] }); assert.equal(cut.pick(0, 2, 0), null);
    const mine = man(0, 0, { owner: 'player' }), foe = man(0, 1.1, { owner: 'b' }), c = scene({ half: 10, units: [mine, foe] });
    assert.equal(c.pick(0, 1, 1.1, { want: u => u.owner === 'player' }), mine);
});
test('a flat field is hit on its whole plot', () => {
    const f = house(0, 0, { type: 'farm', box: [7, .05, 5], _fireBox: { ex: 3.7, ez: 2.8 } }), c = scene({ buildings: [f] });
    for (const [x, z] of [[0, 0], [3.3, 2.3], [-3.3, -2.3]]) assert.equal(c.pick(x, 0, z), f);
    const low = house(0, 0, { box: [.4, 1, .4], _fireBox: { ex: 3.7, ez: 2.8 } }), e = scene({ buildings: [low] });     // a site with one post on it
    assert.equal(e.pick(3.3, 0, 2.3), low); assert.equal(e.pick(6.5, 0, 2.3), null);
});
test('the outline is that of all corners, whichever way they are listed', () => {
    // A leaf card has four corners: looking at every fourth one shifted a crown to one side.
    const t = tree(0, 0), c = scene({ half: 10, nodes: [t] }); c.r._srcMesh = () => { const P = []; for (let i = 0; i < 600; i++) for (const [x, y] of [[-2, 0], [2, 0], [2, 4], [-2, 4]]) P.push(x, y, 0); return { positions: P, indices: [] }; };
    for (const x of [-1.9, 1.9]) for (const y of [.2, 3.8]) assert.equal(c.pick(x, y, 0, { for: 'order' }), t);
});
