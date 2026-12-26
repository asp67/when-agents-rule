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
    for (const style of ['pine', 'bare', 'palm', 'olive', 'cypress', 'thorn', 'desert']) for (const v of P.VARIANTS) {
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
