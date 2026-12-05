// Build 1335: berry bushes, stone and gold redrawn (asp67: the bushes' "washed out texture
// ... and the blob appearance could use an overhaul", stone and gold to "look more like
// rocks", then "more surfaces to make them look like rocky outcrops", the gold "as a vein";
// the bush then at half its size, in the greens of the trees and the meadow). Presentation only: a node's
// place, kind and amount are the rules', and nothing here reads or writes them.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function load() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(read('js/simulation/island.js'), scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'atmosphere', 'glcore']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/gamerenderer.js'), scope);
    return { W: scope.window, R: vm.runInContext('window.EngineRenderer', scope) };
}
const renderer = (R, theme = 'summer') => Object.assign(Object.create(R.prototype), { _theme: theme, _resEntries: new WeakMap(), _buf: (kind, args) => ({ kind, args }),
    tex: new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) }) });
const tris = (W, en) => W.EngineMesh[en.kind](...en.args).indices.length / 3;
// Where a part's corners end up in the world, by its model matrix (column-major).
const corners = (W, en) => { const p = W.EngineMesh[en.kind](...en.args).positions, m = en.model, out = [];
    for (let i = 0; i < p.length; i += 3) out.push([0, 1, 2].map(r => m[r] * p[i] + m[4 + r] * p[i + 1] + m[8 + r] * p[i + 2] + m[12 + r])); return out; };

test('a berry bush is four clumps of leaves with clusters of red berries on them, snow on them in winter', () => {
    const { W, R } = load();
    for (const theme of ['summer', 'winter', 'desert']) for (let i = 0; i < 40; i++) {
        const res = { type: 'food', x: 30, z: -20, amount: 500, health: 500 };
        const e = renderer(R, theme)._resourceEntries(res, i), again = renderer(R, theme)._resourceEntries({ ...res }, i);
        assert.deepEqual(Array.from(e.opaque, en => Array.from(en.model)), Array.from(again.opaque, en => Array.from(en.model)), 'the same bush each time');
        const leaves = e.opaque.filter(en => en.texName === 'berries'), berries = e.opaque.filter(en => en.texName === 'berry'), snow = e.opaque.filter(en => en.texName === 'white');
        assert.equal(leaves.length, 4); assert.equal(berries.length, 24);
        assert.equal(snow.length, theme === 'winter' ? 4 : 0, theme);
        assert.equal(e.opaque.length, 28 + snow.length, 'nothing else');
        assert.equal(e.blended.length, 1, 'its shadow');
        // Every berry sits in the skin of a clump: half in the leaves, never floating or buried.
        for (const b of berries) {
            const [bx, by, bz] = [b.model[12], b.model[13], b.model[14]];
            const skins = leaves.map(l => Math.hypot((bx - l.model[12]) / Math.hypot(l.model[0], l.model[2]), (by - l.model[13]) / l.model[5], (bz - l.model[14]) / Math.hypot(l.model[8], l.model[10])));
            assert.ok(skins.some(k => Math.abs(k - 1) < 0.15), theme + ' bush ' + i + ': a berry at ' + skins.map(k => k.toFixed(2)) + ' of the clumps');
            assert.ok(by > 0.05, 'above the ground');
        }
        // Half the size it was first drawn at (asp67): under a unit's height, under a metre across.
        const reach = Math.max(...leaves.flatMap(l => corners(W, l).map(c => Math.hypot(c[0] - 30, c[2] + 20))));
        const top = Math.max(...leaves.flatMap(l => corners(W, l).map(c => c[1])));
        assert.ok(reach > 0.6 && reach < 0.9 && top < 0.75, 'reach ' + reach.toFixed(2) + ', top ' + top.toFixed(2));
        assert.equal(R.BERRY_BUSH_SIZE, 0.5);
        if (i === 0) assert.ok(leaves.concat(berries).reduce((n, en) => n + tris(W, en), 0) <= 720, 'a bush is at most 720 triangles');
    }
    // Glossy fruit (the terracotta class's sheen), leaves as foliage.
    const src = read('js/engine/gamerenderer.js');
    assert.match(src, /\[5, \['rooftile', 'neutralRoof', 'plaster', 'berry'\]\]/);
    assert.match(src, /\[7, \['foliage', 'worldFoliage', 'berries'\]\]/);
});

test('stone and gold are rocky outcrops: a boulder and four smaller rocks of many faces, leaning, sat in the ground', () => {
    const { W, R } = load();
    for (const type of ['stone', 'gold']) for (let i = 0; i < 40; i++) {
        const res = { type, x: -40, z: 12, amount: 400, health: 400 }, e = renderer(R)._resourceEntries(res, i);
        assert.equal(e.blended.length, 1, 'its shadow');
        assert.deepEqual(Array.from(e.opaque, en => en.kind), ['crag', 'crag', 'crag', 'crag', 'crag']);
        assert.ok(e.opaque.every(en => en.texName === (type === 'gold' ? 'worldOre' : 'nodeStone')));
        assert.ok(e.opaque.every(en => en.args[3] > 0), 'the outcrop form, jagged');
        assert.ok(new Set(e.opaque.map(en => en.args.join())).size === 5, 'five shapes');
        assert.ok(e.opaque.every(en => en.model.every(Number.isFinite)));
        for (const en of e.opaque) {
            const ys = corners(W, en).map(c => c[1]), low = Math.min(...ys), top = Math.max(...ys);
            assert.ok(low < 0.001 && low > -0.4, type + ' ' + i + ': its foot just in the ground: ' + low.toFixed(3));
            assert.ok(top > 0.3, 'standing out of it');
        }
        // Many more faces than the sphere it was (asp67 asked for them), within a budget.
        const t = e.opaque.reduce((n, en) => n + tris(W, en), 0);
        assert.ok(t >= 4 * tris(W, { kind: 'sphere', args: [1, 9, 6] }) && t <= 600, t + ' triangles');
        // The same footprint as before (asp67: "the size is ok").
        const reach = Math.max(...e.opaque.flatMap(en => corners(W, en).map(c => Math.hypot(c[0] + 40, c[2] - 12))));
        assert.ok(reach > 1.5 && reach < 2.9, 'reach ' + reach.toFixed(2));
    }
    // The shore's rocks keep the plain crag: the defaults are the shape they always were.
    assert.deepEqual(Array.from(W.EngineMesh.crag(2).positions), Array.from(W.EngineMesh.crag(2, 7, 4, 0).positions));
    assert.equal(W.EngineMesh.crag(1).indices.length / 3, 42);
});

test('gold runs in veins through dark rock, and stone has fissures; the shore keeps its own rock', () => {
    const src = read('js/engine/gamerenderer.js'), tex = read('js/engine/texgen.js');
    assert.match(src, /worldOre: T\(TexGen\.nodeRock\(theme,88\)\),/);
    assert.match(src, /nodeStone: T\(TexGen\.nodeRock\(theme,78,false\)\),/);
    assert.match(src, /worldStone: T\(TexGen\.worldSurface\('stone',theme,77\)\),/);
    assert.match(src, /'worldStone', 'worldOre', 'nodeStone'\]\]/);
    // A vein is a ridge of warped noise: thin lines, not the patches of old.
    assert.match(tex, /const ridge=n=>1-Math\.abs\(n\*2-1\);/);
    assert.doesNotMatch(tex, /kind==='ore'/, 'the old ore patches are gone');
});
