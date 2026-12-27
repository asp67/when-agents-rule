// Build 1330, look step 3: clumped, varied woods. A wood node is drawn with up to three
// young trees of its kind around it, so trees that stand near one another read as a wood;
// and the woods' leaves vary in green over the world. Presentation only: the nodes, where
// they stand and what they hold are the rules', and no rule knows about either.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function load() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(read('js/simulation/island.js'), scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'glcore']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    scope.window.GLCore.createMeshBuffers = (gl, mesh) => ({ mesh, position: { data: Float32Array.from(mesh.positions) } });
    scope.window.GLCore.createShadowBuffers = (gl, mesh) => ({ mesh, shadowOnly: true, position: { data: Float32Array.from(mesh.positions) } });
    require('./lib/own-pages.cjs')(scope.window.GLCore);
    vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/gamerenderer.js'), scope);
    return { W: scope.window, R: vm.runInContext('window.EngineRenderer', scope) };
}
// A map's resources: woods in loose groves, some lone trees, and stone and gold among them.
function map() {
    let s = 4242; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const rs = [];
    for (let g = 0; g < 40; g++) {
        const cx = (rnd() * 2 - 1) * 360, cz = (rnd() * 2 - 1) * 360, n = 1 + Math.floor(rnd() * 9);
        for (let k = 0; k < n; k++) rs.push({ type: 'wood', x: cx + (rnd() * 2 - 1) * 14, z: cz + (rnd() * 2 - 1) * 14, amount: 300, health: 300 });
        if (g % 4 === 0) rs.push({ type: g % 8 ? 'stone' : 'gold', x: cx + 9, z: cz - 6, amount: 400, health: 400 });
    }
    return rs;
}
const renderer = (R, theme = 'summer') => Object.assign(Object.create(R.prototype), { _theme: theme, _resEntries: new WeakMap(), _buf: (kind, args) => ({ kind, args }),
    tex: new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) }) });

test('young trees stand close round their tree, clear of every other node, more of them in a wood than by a lone tree', () => {
    const { R } = load(), rs = map(), before = JSON.stringify(rs), r = renderer(R);
    const young = r._youngTrees(rs);
    assert.equal(JSON.stringify(rs), before, 'the nodes are not touched');
    assert.deepEqual([...r._youngTrees(rs)], [...young], 'the same map, the same woods');
    const all = [];
    let lone = 0, loneYoung = 0, inWood = 0, inWoodYoung = 0;
    rs.forEach((res, i) => {
        const list = young.get(i) || [];
        if (res.type !== 'wood') { assert.equal(list.length, 0, 'only a tree has them'); return; }
        const near = rs.filter((o, j) => j !== i && o.type === 'wood' && Math.hypot(o.x - res.x, o.z - res.z) < R.YOUNG_REACH).length;
        if (near === 0) { lone++; loneYoung += list.length; assert.ok(list.length <= 1, 'a lone tree: one at most'); }
        if (near >= 3) { inWood++; inWoodYoung += list.length; }
        assert.ok(list.length <= 3);
        // b1331, asp67: "some are too close to each other, some are way too far apart, which
        // should turn into confusion when they vanish together". The crowns overlap by about a
        // fifth, whatever the kind; and a young tree is plainly nearer its own tree than any other.
        const s = 0.85 + ((i * 37) % 100) / 200, look = R.TREE_LOOK[r._treeSpecies(res, i)];
        for (const y of list) {
            const d = Math.hypot(y.x - res.x, y.z - res.z), crowns = look.crown * s + y.crown;
            assert.ok(d >= Math.max(1.2, 0.75 * crowns) - 1e-9 && d <= Math.max(1.2, 0.9 * crowns) + 1e-9, 'crowns overlapping a little: ' + d.toFixed(2) + ' of ' + crowns.toFixed(2));
            assert.ok(y.crown < look.crown * s * 0.85 + 0.01, 'smaller than its tree');
            assert.ok(y.size >= 0.4 && y.size <= 1.0, 'smaller than a tree: ' + y.size);
            rs.forEach((o, j) => {
                if (j === i) return;
                const od = Math.hypot(o.x - y.x, o.z - y.z);
                assert.ok(o.type === 'wood' ? od >= d + 1.5 : od >= 3, 'nearer its own tree than node ' + j + ': ' + od.toFixed(2) + ' vs ' + d.toFixed(2));
            });
            all.push(y);
        }
    });
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) assert.ok(Math.hypot(all[a].x - all[b].x, all[a].z - all[b].z) >= 0.7 * (all[a].crown + all[b].crown) - 1e-9, 'not in one another');
    // Every kind says how far its crown reaches; the young oak's coarse crown has its own.
    for (const k of Object.keys(R.TREE_LOOK)) assert.ok(R.TREE_LOOK[k].crown > 0.5 && R.TREE_LOOK[k].crown < 3.5, k);
    assert.equal(R.YOUNG_OVERLAP, 0.8);
    assert.ok(lone > 3 && inWood > 20, lone + ' lone trees, ' + inWood + ' in woods');
    assert.ok(inWoodYoung / inWood > 1.4 && loneYoung / lone < 0.6, (inWoodYoung / inWood).toFixed(2) + ' young a tree in a wood, ' + (loneYoung / lone).toFixed(2) + ' alone');
    // The first young tree of a tree with a neighbour grows on its side: woods close up.
    let towards = 0, counted = 0;
    rs.forEach((res, i) => {
        const y = (young.get(i) || []).find(q => q.k === 0); if (!y) return;
        const others = rs.filter((o, j) => j !== i && o.type === 'wood').map(o => [o, Math.hypot(o.x - res.x, o.z - res.z)]).sort((a, b) => a[1] - b[1]);
        if (!others.length || others[0][1] >= R.YOUNG_REACH) return;
        const o = others[0][0], dot = ((o.x - res.x) * (y.x - res.x) + (o.z - res.z) * (y.z - res.z)) / (others[0][1] * Math.hypot(y.x - res.x, y.z - res.z));
        counted++; if (dot > 0.4) towards++;
    });
    assert.ok(counted > 20 && towards === counted, towards + ' of ' + counted + ' towards the nearest tree');
});

test('a young tree is its tree\'s kind, tint and snow, smaller, with a shadow of its own', () => {
    const { R } = load();
    for (const land of Object.keys(R.TREES)) for (const kind of R.TREES[land]) {
        const r = renderer(R, land), look = R.TREE_LOOK[kind];
        r._treeSpecies = () => kind;
        const res = { type: 'wood', x: 40, z: -25, amount: 300, health: 300 }, y = { x: 42.5, z: -24, k: 1, size: 0.6, rot: 1 };
        const e = r._youngTreeEntries(res, 5, y), tree = r._resourceEntries(res, 5);
        assert.equal(e.blended.length, 1, 'its soft shadow');
        assert.ok(Math.abs(e.blended[0].model[0] - 0.6 * look.shade) < 1e-6 && e.blended[0].model[12] === 42.5);
        // The same batches as the trees': no draw more a chunk.
        const keys = en => en.texName + '|' + (en.tint ? Array.from(en.tint).join() : '');
        const treeKeys = new Set(tree.opaque.map(keys));
        for (const en of e.opaque) assert.ok(treeKeys.has(keys(en)), kind + ': ' + keys(en) + ' is a batch the trees have');
        // Cut down when its tree's log is half gone (b1362, asp67: "so no treeling just vanishes"):
        // standing until YOUNG_FELLED, its shadow with it, then a stump of its own size in its place.
        const stump = e.opaque.filter(en => en.stages && en.stages[0] > 0), standing = e.opaque.filter(en => !stump.includes(en));
        assert.equal(stump.length, 2, kind + ': one stump and its cut face');
        const bark = look.style === 'palm' ? 'palmBark' : 'worldBark';
        assert.deepEqual([stump[0].kind, stump[0].texName, ...stump[0].stages], ['cylinder', bark, R.YOUNG_FELLED, Infinity]);
        assert.deepEqual([stump[1].kind, stump[1].texName, stump[1].grain, ...stump[1].stages], ['disc', bark, true, R.YOUNG_FELLED, Infinity], kind + ': its cut face, end grain in the bark');
        assert.ok(stump[1].model[13] > stump[0].model[13] * 2 - 1e-9, kind + ': on top of it');
        assert.ok(Math.abs(stump[0].model[12] - 42.5) < 1e-9 && stump[0].model[5] < 0.3 && stump[0].model[0] > 0.04, kind + ': low, where it stood');
        assert.ok(standing.concat(e.blended).every(en => en.stages && en.stages[0] === 0 && en.stages[1] === R.YOUNG_FELLED), kind + ': it and its shadow until then');
        if (!look.style) assert.deepEqual(Array.from(standing, en => en.kind), ['cylinder', 'leafCrown'], 'the oak: a trunk and a coarse crown');
        else {
            assert.deepEqual(Array.from(standing, en => en.args[0]), Array.from(standing, () => look.style), kind);
            assert.ok(standing.every(en => en.args[3] === true), kind + ': built young');
        }
    }
    // Built young, a heavy tree is a third to two fifths of the corners; a light one is as it was.
    const { W } = load(), corners = (style, young) => ['bark', 'foliage', 'snow'].reduce((n, m) => n + W.EngineMesh.seasonalTree(style, 1, m, young).positions.length / 3, 0);
    for (const style of ['pine', 'tallpine', 'desert']) assert.ok(corners(style, true) < corners(style, false) * 0.45, style + ': ' + corners(style, true) + ' of ' + corners(style, false));
    for (const style of ['olive', 'cypress', 'palm', 'thorn']) assert.equal(corners(style, true), corners(style, false), style);
    // (Not the leaves: cards seen from both faces since b1348, their winding draws nothing different.)
    for (const style of ['pine', 'bare', 'desert']) for (const m of ['bark', 'snow']) assert.equal(W.EngineMesh.auditWinding(W.EngineMesh.seasonalTree(style, 2, m, true)), 0, style + '/' + m);
});

test('young trees are shown as their tree is, go when it is felled, and step aside for a building', () => {
    const { R } = load();
    let cur = null;
    const gl = { ARRAY_BUFFER: 1, bindBuffer: (t, b) => { cur = b; }, bufferSubData: (t, off, d) => { cur.data.set(d, off / 4); }, deleteBuffer() {} };
    const r = Object.assign(renderer(R), { gl, _geo: new Map(), _cull: () => false, buildings: [] });
    const rs = [];
    for (let i = 0; i < 6; i++) rs.push({ type: 'wood', x: 10 + i * 7, z: 20 + (i % 2) * 5, amount: 100, mesh: { trunk: { visible: true }, leaves: { visible: true } } });
    r.terrain = { resources: rs };
    const frame = () => r._pushResourceChunks({ opaque: [], blended: [], casters: [] });
    frame();
    const members = r._resChunks.list.flatMap(c => c.members), young = members.filter(m => m.of);
    assert.ok(young.length >= 4, young.length + ' young trees');
    assert.ok(young.every(m => m.shown && m.i === m.of.i), 'shown with their tree');
    // Under fog with it, and felled with it.
    rs[2].mesh.trunk.visible = false; frame();
    assert.ok(young.filter(m => m.of.i === 2).every(m => !m.shown));
    rs[2].mesh.trunk.visible = true; rs[3].amount = 0; frame();
    assert.ok(young.filter(m => m.of.i === 2).every(m => m.shown) && young.filter(m => m.of.i === 3).every(m => !m.shown));
    // A house raised over one: it is not drawn, its tree is; the house burns down, it is back.
    const y = young.find(m => m.of.i === 4);
    const house = { x: y.x + 1, z: y.z, health: 100, _grassFootprint: { ex: 1.5, ez: 1.5 } };
    r.buildings.push(house); frame();
    assert.ok(!y.shown && y.of.shown, 'under the house, its tree still standing');
    house.health = 0; frame();
    assert.ok(y.shown);
});

test('the woods\' leaves vary over the world in the shader, at no draw more', () => {
    const shader = read('js/engine/atmosphere.js'), renderer = read('js/engine/gamerenderer.js');
    assert.match(renderer, /if \(this\.tex\.worldFoliage\) this\.tex\.worldFoliage\._mat = 7\.25;/);
    // Foliage it stays (translucency, wrap light); the variation is for worldFoliage only.
    assert.match(shader, /if \(uMaterial > 7\.1 && uMaterial < 7\.5 && uAtmosphere > 0\.5\) \{\s+float leaf = waveField\(vWorld\.xz \/ 9\.0\)\.x/);
    assert.match(shader, /uMaterial > 6\.5 && uMaterial < 7\.5\) \{\s+\/\/ Backlit foliage/);
});
