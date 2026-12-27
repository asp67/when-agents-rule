// The photographed trees (js/engine/treephotos.js): the hull holds the whole tree, the
// photographs are taken all round and from above, and the picture's shader is still the one
// the photographs' was cut from.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..');
const window = {}, box = vm.createContext({ window, console, Math, Float32Array, performance });
for (const f of ['math3d', 'mesh', 'sky', 'atmosphere', 'treephotos']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js/engine/' + f + '.js'), 'utf8') + ';for (const k of Object.keys(window)) globalThis[k] = window[k];', box);
}
const P = window.EngineTreePhotos, Mesh = window.EngineMesh, M3 = window.M3D;

test('the photographs are taken from all round and above, never from below', () => {
    let steep = 0;
    for (let i = 0; i < P.VIEWS; i++) for (let j = 0; j < P.VIEWS; j++) {
        const d = P.direction(i, j);
        assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9);
        assert.ok(d[1] > -1e-9 && Math.hypot(d[0], d[2]) > 0.05, 'and none straight down');
        steep = Math.max(steep, d[1]);
    }
    assert.ok(steep > 0.95);
});

test('the hull holds every corner of the tree', () => {
    for (const style of ['oak', 'pine', 'tallpine', 'olive', 'cypress', 'thorn', 'desert']) for (const v of P.VARIANTS) {
        const parts = ['bark', 'foliage', 'snow'].map(m => ({ mesh: Mesh.seasonalTree(style, v, m, false, true), model: M3.identity() })).filter(p => p.mesh.indices.length);
        const h = P.hull(parts), step = h.rings[1][1] - h.rings[0][1], inner = Math.cos(Math.PI / P.SIDES);
        for (const { mesh } of parts) for (const i of mesh.indices) {
            const x = mesh.positions[i * 3], y = mesh.positions[i * 3 + 1], z = mesh.positions[i * 3 + 2];
            const at = Math.min(P.RINGS - 1.001, Math.max(0, (y - h.rings[0][1]) / step)), k = Math.floor(at), f = at - k;
            const wall = (h.rings[k][0] * (1 - f) + h.rings[k + 1][0] * f) * inner;
            assert.ok(Math.hypot(x, z) <= wall + 1e-3, style + ' ' + v + ' reaches ' + Math.hypot(x, z).toFixed(3) + ' past its hull ' + wall.toFixed(3));
            assert.ok(Math.hypot(x, y - h.cy, z) <= h.R + 1e-6);
        }
    }
});

test('a tree on the map is a barrel of few triangles', () => {
    assert.ok(P.barrel().indices.length / 3 <= 130);
});

test('the photographs are painted by the picture\'s own shader', () => {
    const src = P.fragment();                       // throws when a line it changes is gone
    assert.match(src, /#define uMaterial 7\.25/);
    assert.doesNotMatch(src, /uniform[^;]*uMaterial/);
});

// asp67's photographs of real trees, 27 December 2026.
test('an oak is a dome wider than it is high, a cypress a flame, a spruce a cone', () => {
    const size = (style, m) => {
        const p = Mesh.seasonalTree(style, 0, m, false, true).positions, lo = [9, 9, 9], hi = [-9, -9, -9];
        for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
        return { wide: hi[0] - lo[0], high: hi[1] - lo[1] };
    };
    const oak = size('oak', 'foliage'), cypress = size('cypress', 'foliage'), spruce = size('pine', 'foliage');
    assert.ok(oak.wide > oak.high * 1.25 && oak.wide < 6, 'oak ' + JSON.stringify(oak));
    assert.ok(cypress.high > cypress.wide * 2.8, 'cypress ' + JSON.stringify(cypress));
    assert.ok(spruce.high > spruce.wide * 1.2, 'spruce ' + JSON.stringify(spruce));
    const lower = (style, m) => { const p = Mesh.seasonalTree(style, 0, m, false, true).positions; let a = 0, b = 0; for (let i = 0; i < p.length; i += 3) { const r = Math.hypot(p[i], p[i + 2]); if (p[i + 1] < 2) a = Math.max(a, r); else if (p[i + 1] > 4) b = Math.max(b, r); } return a > b * 1.5; };
    assert.ok(lower('pine', 'snow'), 'the snow follows the cone');
});

test('thin trees are drawn as they are, and never photographed', () => {
    const src = fs.readFileSync(path.join(root, 'js/engine/gamerenderer.js'), 'utf8');
    for (const k of ['bare', 'palm']) assert.match(src, new RegExp(k + ": \\{ style: '" + k + "', plain: true"));
    assert.match(src, /TREES\[land\]\.filter\(k => !EngineRenderer\.TREE_LOOK\[k\]\.plain\)/);
    assert.equal((src.match(/if \(!(?:look|EngineRenderer\.TREE_LOOK\[kind\])\.plain\) e\.photo = /g) || []).length, 2);
});

// asp67 with the camera in the grass, 27 December 2026: "not a fan of the trunks".
test('a limb is one closed skin: no gap at a joint, every side facing out', () => {
    const pts = [[0, 0, 0], [.2, 1, 0], [.9, 1.8, .2], [1, 3, 0]], m = Mesh.limb(pts, [.4, .3, .2, .05], 8, 3, .5), W = 9, P = m.positions;
    const at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], rows = P.length / 3 / W;
    assert.equal(rows, 10);
    for (let r = 0; r < rows; r++) assert.ok(Math.hypot(...at(r * W).map((v, k) => v - at(r * W + W - 1)[k])) < 1e-9, 'ring ' + r + ' closes');
    for (let i = 0; i < m.indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => at(m.indices[i + k])), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], n = [0, 1, 2].map(k => m.normals[m.indices[i] * 3 + k]);
        assert.ok(f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= -1e-9, 'triangle ' + i / 3);
    }
});

test('a trunk is never photographed, and a tree near the camera is not either', () => {
    const src = fs.readFileSync(path.join(root, 'js/engine/gamerenderer.js'), 'utf8');
    assert.match(src, /if \(tex === 'worldBark'\) return \{\};/);
    assert.equal((src.match(/en\.texName !== 'shadow' && en\.texName !== 'worldBark'/g) || []).length, 2, 'grown and young: the bark is drawn at every distance');
    const body = src.slice(src.indexOf('        _woodNear(c, closing) {'), src.indexOf('        // The standing trees of a chunk as entries'));
    const { near } = vm.runInNewContext('({ near: function ' + body.trim().replace('_woodNear', '') + ' })', { Math });
    const cam = { _cam: { localEye: [0, 20, 0] }, _halfH: 10 }, wood = (x, z) => ({ x, z, members: [{ shown: true, photo: { x, z } }] });
    assert.ok(near.call(cam, wood(0, 12), .5) > 1, 'right before the camera, though it looks far away');
    assert.ok(near.call(cam, wood(0, 60), .5) < 1);
    assert.equal(near.call(cam, wood(0, 400), .5), 0);
});

test('the Viking temple\'s ash is made as the woods\' trees are, and no bigger than it was', () => {
    vm.runInContext(fs.readFileSync(path.join(root, 'js/engine/buildings.js'), 'utf8'), box);
    const ash = window.EngineBuildings.parts('temple', { age: 'iron', civ: 'viking' }).filter(p => p.args[0] === 'ash');
    assert.deepEqual(Array.from(ash, p => p.tex), ['worldBark', 'worldBoughs']);
    const P = Mesh.seasonalTree(...ash[1].args).positions, lo = [99, 99, 99], hi = [-99, -99, -99];
    for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
    for (const style of ['oak', 'olive', 'ash']) assert.equal(Mesh.auditWinding(Mesh.seasonalTree(style, 0, 'foliage', false, true)), 0, style + ': its leaves face outward');
    assert.ok(hi[0] - lo[0] <= 3.8 && hi[2] - lo[2] <= 3.6 && hi[1] <= 5.65, JSON.stringify([lo, hi]));
});
