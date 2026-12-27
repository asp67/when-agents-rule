// Overhaul step A5, second slice (build 1196): three kinds of tree a land, standing in
// stands, with undergrowth at the foot of some. Presentation only: which kind a wood node
// is drawn as follows from where it stands and its number in the list, and no rule knows.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function load() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(read('js/simulation/island.js'), scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    scope.window.GLCore = { createMeshBuffers: (gl, mesh) => ({ mesh }), createShadowBuffers: (gl, mesh) => ({ mesh }), drawMesh() {} };
    require('./lib/own-pages.cjs')(scope.window.GLCore);
    vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/gamerenderer.js'), scope);
    return { W: scope.window, R: vm.runInContext('window.EngineRenderer', scope) };
}
// A wood as a map has it: some eight hundred trees scattered over the play square.
const wood = n => { let s = 12345; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    return Array.from({ length: n }, () => ({ type: 'wood', x: (rnd() * 2 - 1) * 380, z: (rnd() * 2 - 1) * 380, amount: 300, health: 300 })); };
const renderer = (R, theme) => Object.assign(Object.create(R.prototype), { _theme: theme, _resEntries: new WeakMap(), _buf: (kind, args) => ({ kind, args }),
    tex: new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) }) });

test('each land has three kinds of tree, all of them on a map, the first the most common', () => {
    const { R } = load(), trees = wood(800);
    assert.deepEqual(Object.keys(R.TREES).sort(), ['desert', 'summer', 'winter']);
    for (const land of Object.keys(R.TREES)) {
        const kinds = R.TREES[land], r = renderer(R, land), count = {};
        assert.equal(new Set(kinds).size, 3, land);
        for (const k of kinds) assert.ok(R.TREE_LOOK[k], k + ' has a look');
        trees.forEach((t, i) => { const k = r._treeSpecies(t, i); assert.ok(kinds.includes(k), k); count[k] = (count[k] || 0) + 1; });
        const share = kinds.map(k => (count[k] || 0) / trees.length);
        assert.ok(share[0] > 0.35 && share[0] === Math.max(...share), land + ': ' + share.map(v => v.toFixed(2)));
        assert.ok(share.every(v => v > 0.08), land + ': every kind is seen, ' + share.map(v => v.toFixed(2)));
        // The same map draws the same trees.
        assert.deepEqual(trees.map((t, i) => r._treeSpecies(t, i)), trees.map((t, i) => r._treeSpecies(t, i)));
    }
    // A land the renderer does not know by name is the summer land, as everywhere else.
    assert.ok(R.TREES.summer.includes(renderer(R, undefined)._treeSpecies(trees[0], 0)));
    // A fifth of a winter wood is bare, scattered by the tree's number as it was before there were kinds.
    const w = renderer(R, 'winter');
    assert.equal(trees.slice(0, 20).filter((t, i) => w._treeSpecies(t, i) === 'bare').length, 4);
});

test('trees of a kind stand together: a neighbour is the same kind far more often than a tree across the map', () => {
    const { R } = load(), trees = wood(800), r = renderer(R, 'summer');
    const kind = trees.map((t, i) => r._treeSpecies(t, i));
    let near = 0, nearSame = 0, far = 0, farSame = 0;
    for (let a = 0; a < trees.length; a++) for (let b = a + 1; b < trees.length; b++) {
        const d = Math.hypot(trees[a].x - trees[b].x, trees[a].z - trees[b].z);
        if (d < 25) { near++; if (kind[a] === kind[b]) nearSame++; }
        else if (d > 300) { far++; if (kind[a] === kind[b]) farSame++; }
    }
    assert.ok(near > 300 && far > 1000);
    assert.ok(nearSame / near > farSame / far + 0.15, (nearSame / near).toFixed(2) + ' beside, ' + (farSame / far).toFixed(2) + ' across the map');
    assert.ok(nearSame / near < 0.95, 'and one in seven strays, so a stand is not a block');
    // The field is slow, stays within 0 and 1, and is the same for the same place.
    for (let i = 0; i < 200; i++) { const f = R.standField(i * 7.3 - 700, i * -3.1 + 200); assert.ok(f >= 0 && f <= 1); }
    assert.equal(R.standField(12.5, -80), R.standField(12.5, -80));
    assert.ok(Math.abs(R.standField(100, 100) - R.standField(102, 100)) < 0.06);
});

test('every kind is drawn as itself: its style, its tint, snow where it lies, a shadow as wide as the tree', () => {
    const { W, R } = load();
    for (const land of Object.keys(R.TREES)) for (const kind of R.TREES[land]) {
        const r = renderer(R, land), look = R.TREE_LOOK[kind];
        r._treeSpecies = () => kind;
        const res = { type: 'wood', x: 40, z: -25, amount: 300, health: 300 }, before = { ...res };
        const e = r._resourceEntries(res, 2);            // number 2: a tree without undergrowth
        assert.deepEqual(res, before, 'the node is not touched');
        const s = 0.85 + ((2 * 37) % 100) / 200;
        assert.equal(e.blended.length, 1);
        assert.ok(Math.abs(e.blended[0].model[0] - s * look.shade) < 1e-6, kind + ': the soft shadow at its foot');
        const parts = e.opaque.filter(p => p.kind === 'seasonalTree');
        // (Standing: what stage 0 draws. The felled tree's parts come from stage 1, b1362.)
        const standing = e.opaque.filter(p => !(p.stages && p.stages[0] > 0));
        if (kind === 'oak') {
            assert.equal(parts.length, 0);
            // b1349: trunk, flared foot, a limb into each of the crown's masses, the crown.
            const limbs = W.EngineMesh.oakMasses(2).length;
            assert.deepEqual(Array.from(standing, p => p.kind), ['cylinder', 'cylinder'].concat(Array(limbs).fill('cylinder'), ['leafCrown']));
            assert.deepEqual(Array.from(standing[2 + limbs].args), [2], 'the one fine crown, in leaf cards since b1348');
            continue;
        }
        assert.deepEqual(Array.from(parts, p => p.args[0]), Array.from(parts, () => look.style));
        assert.deepEqual(Array.from(parts, p => p.args[2]), ['bark'].concat(look.foliage ? ['foliage'] : [], look.snow ? ['snow'] : []), kind);
        if (look.foliage) assert.deepEqual(parts[1].tint ? Array.from(parts[1].tint) : true, look.foliage === true ? true : Array.from(look.foliage));
        // Built, sound, and no heavier than the acacia that was there before.
        let corners = 0;
        for (const mat of ['bark', 'foliage', 'snow']) {
            const mesh = W.EngineMesh.seasonalTree(look.style, 2, mat);
            assert.ok(mesh.positions.every(Number.isFinite) && mesh.normals.every(Number.isFinite), kind);
            // Leaves and needles are cards seen from both faces (b1348, _twoSided): which way a
            // card is wound draws nothing different, so only bark and snow are held to it.
            if (mat !== 'foliage') assert.equal(W.EngineMesh.auditWinding(mesh), 0, kind + '/' + mat);
            corners += mesh.positions.length / 3;
        }
        // b1349: the firs' layered branches lift the tall pine to 2900 (from 2420).
        assert.ok(corners > 100 && corners <= 3000, kind + ': ' + corners + ' corners');
    }
    // The kinds can be told apart by their outline: the cypress is the tall narrow one, the tall pine a pine that is taller.
    const top = (style, mat = 'foliage') => { const m = W.EngineMesh.seasonalTree(style, 1, mat); let y = 0, reach = 0;
        for (let i = 0; i < m.positions.length; i += 3) { y = Math.max(y, m.positions[i + 1]); reach = Math.max(reach, Math.hypot(m.positions[i], m.positions[i + 2])); } return [y, reach]; };
    const [cy, cr] = top('cypress'), [oy, or] = top('olive'), [fy, fr] = top('tallpine'), [py, pr] = top('pine'), [ty, tr] = top('thorn'), [ay] = top('desert'), [ly, lr] = top('palm');
    assert.ok(cy > 6 && cr < 1 && oy < 3.6 && or > 1.6, 'cypress tall and slim, olive low and broad');
    assert.ok(fy > py + 0.8 && fr < pr * 0.9 && fr > pr * 0.7, 'the tall pine taller and a little slimmer than the pine, not a pole');
    // ...and straight: its levels of pads (b1351, eleven of them) sit almost square on the trunk.
    // (The thin fir that stood here first looked crooked.)
    const perLevel = W.EngineMesh.firTier(0).positions.length / 3;
    for (let v = 0; v < 4; v++) {
        const m = W.EngineMesh.seasonalTree('tallpine', v, 'foliage'), levels = m.positions.length / 3 / perLevel;
        assert.equal(levels, 11);
        for (let level = 0; level < levels; level++) {
            let sx = 0, sz = 0;
            for (let i = level * perLevel; i < (level + 1) * perLevel; i++) { sx += m.positions[i * 3]; sz += m.positions[i * 3 + 2]; }
            assert.ok(Math.hypot(sx / perLevel, sz / perLevel) < 0.12, 'variant ' + v + ', level ' + level + ': ' + Math.hypot(sx / perLevel, sz / perLevel).toFixed(3) + ' off the trunk');
        }
    }
    assert.ok(ty < ay && ly > ay && lr > 2.5 && tr > 1.5, 'the thorn low and flat, the palm tall with long fronds');
    // The coarse crown is the same shape with a third of the corners; the fine one is as it was.
    assert.equal(W.EngineMesh.canopy(1).positions.length / 3, 25 * 17);
    assert.equal(W.EngineMesh.canopy(1, false).positions.length / 3, 15 * 10);
    assert.equal(W.EngineMesh.auditWinding(W.EngineMesh.spindle(2)), 0);
});

test('undergrowth: a shrub or two at the foot of some trees, in the land\'s colour, and the tree\'s own', () => {
    const { R } = load(), trees = wood(400);
    for (const land of Object.keys(R.TREES)) {
        const r = renderer(R, land), U = R.UNDERGROWTH[land];
        let withShrubs = 0;
        trees.forEach((t, i) => {
            const e = r._resourceEntries(t, i);
            const shrubs = e.opaque.filter(p => p.kind === 'leafCrown' && p.args[1] === 'shrub' && p.texName === 'worldFoliage');
            if (!shrubs.length) return;
            withShrubs++;
            assert.ok(shrubs.length <= 2);
            for (const p of shrubs) {
                assert.deepEqual(p.tint ? Array.from(p.tint) : null, U.tint ? Array.from(U.tint) : null);
                const d = Math.hypot(p.model[12] - t.x, p.model[14] - t.z);
                assert.ok(d > 0.8 && d < 2.6 && p.model[13] < 0.4, 'beside the trunk, low: ' + d.toFixed(2));
            }
            assert.equal(e.opaque.filter(p => p.kind === 'sphere' && p.texName === 'white').length, U.snow ? shrubs.length : 0, 'snow on a winter shrub');
        });
        assert.ok(Math.abs(withShrubs / trees.length - U.share) < 0.06, land + ': ' + (withShrubs / trees.length).toFixed(2) + ' of ' + U.share);
    }
    // Its tint is one the land's trees have, so it adds no draw to a chunk of forest.
    const tintOf = k => { const t = R.TREE_LOOK[k].foliage; return t && t !== true ? Array.from(t).join() : 'none'; };
    const tints = land => R.TREES[land].map(tintOf);
    // A chunk of forest is a draw per tint: at most two foliage tints a land, where there was one.
    for (const land of Object.keys(R.TREES)) assert.ok(new Set(R.TREES[land].filter(k => R.TREE_LOOK[k].foliage).map(tintOf)).size <= 2, land);
    assert.equal(new Set(R.TREES.winter.filter(k => R.TREE_LOOK[k].foliage).map(tintOf)).size, 1, 'winter: none more');
    for (const land of Object.keys(R.TREES)) { const t = R.UNDERGROWTH[land].tint; assert.ok(tints(land).includes(t ? Array.from(t).join() : 'none'), land); }
    // It is among the tree's parts, so the chunk that empties the node takes it along; it stays
    // by the stump while the tree lies felled (b1362).
    assert.match(read('js/engine/gamerenderer.js'), /It is the tree's,\s+\/\/ and goes when the node is used up\./);
    for (const land of Object.keys(R.TREES)) trees.forEach((t, i) => {
        for (const p of renderer(R, land)._resourceEntries(t, i).opaque) if (p.kind === 'leafCrown' && p.args[1] === 'shrub') assert.equal(p.stages, undefined);
    });
});

test('a felled tree (b1362): its stump where it stood, its trunk lying beside it, then half of it', () => {
    const { W, R } = load();
    assert.deepEqual(Array.from(R.OUTCROP_STAGES), [2 / 3, 1 / 3], 'felled at the outcrop\'s thirds (asp67: whole until 66 %, the trunk to 33 %, half of it to the end)');
    // The log's corners in the world, to find its ends and its thick one.
    const ends = en => { const p = W.EngineMesh[en.kind](...en.args).positions, m = en.model;
        const at = (x, y, z) => [0, 1, 2].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
        return { thick: at(0, -0.5, 0), thin: at(0, 0.5, 0), corners: Array.from({ length: p.length / 3 }, (_, k) => at(p[3 * k], p[3 * k + 1], p[3 * k + 2])) }; };
    for (const land of Object.keys(R.TREES)) for (const kind of R.TREES[land]) for (const i of [2, 7]) {
        const r = renderer(R, land), [radius, length, stems] = R.FELLED[kind];
        r._treeSpecies = () => kind;
        const res = { type: 'wood', x: 40, z: -25, amount: 300, health: 300 }, neighbour = { type: 'wood', x: 44, z: -25, amount: 300, health: 300 };
        r.terrain = { resources: [res, neighbour] };
        const e = r._resourceEntries(res, i), s = 0.85 + ((i * 37) % 100) / 200;
        const when = (a, b) => e.opaque.filter(p => p.stages && p.stages[0] === a && p.stages[1] === b);
        // The tree and its soft shadow go at stage 1; the undergrowth stays.
        assert.ok(e.blended.every(p => p.stages[0] === 0 && p.stages[1] === 1), kind + ': its shadow with it');
        assert.ok(e.opaque.filter(p => !p.stages).every(p => p.args[1] === 'shrub' || p.texName === 'white'), kind + ': nothing else always');
        const bark = kind === 'palm' ? 'palmBark' : 'worldBark', made = (p, args) => p.kind === 'cylinder' && p.args.join() === args;
        const [stump] = when(1, Infinity), logs = when(1, 2).filter(p => made(p, '0.86,1,1,7')), half = when(2, Infinity).filter(p => made(p, '0.86,1,1,7'));
        assert.ok(stump && made(stump, '0.9,1.12,1,7') && stump.texName === bark && stump.model[12] === 40 && stump.model[14] === -25 && stump.model[5] < 0.6, kind + ': a low stump where it stood');
        assert.equal(logs.length, stems || 1, kind + ": its log (or a thorn's three stems)");
        assert.equal(half.length, stems || 1, kind + ': half of it after');
        assert.equal(when(1, 2).filter(p => made(p, '0.6,1,1,5')).length, stems ? 0 : 1, kind + ': a broken limb on the whole log');
        assert.ok(logs.concat(half).every(p => p.texName === bark), kind + ': in its own bark');
        // Pale cut faces (b1363): on the stump and at both ends of each log, end grain in the bark's own batch.
        const faces = e.opaque.filter(p => p.kind === 'disc' && p.grain);
        assert.equal(faces.length, 1 + 4 * (stems || 1), kind + ": the stump's and two a log, whole and half");
        assert.ok(faces.every(p => p.texName === bark && !p.tint && p.stages && p.stages[0] >= 1), kind + ': bark, no tint of their own');
        assert.ok(e.opaque.filter(p => p.kind === 'disc').every(p => p.grain), kind + ': no plain-coloured disc');
        for (const [log, share] of [[logs[0], 1], [half[0], 0.5]]) {
            const { thick, thin, corners } = ends(log), len = Math.hypot(thin[0] - thick[0], thin[2] - thick[2]);
            assert.ok(Math.abs(len - length * s * share) < 1e-6, kind + ': ' + len.toFixed(2) + ' long');
            assert.ok(Math.abs(Math.hypot(log.model[0], log.model[1], log.model[2]) - radius * s) < 1e-6, kind + ': as thick as its trunk');
            assert.ok(Math.hypot(thick[0] - 40, thick[2] + 25) < Math.hypot(thin[0] - 40, thin[2] + 25), kind + ': its butt to the stump');
            assert.ok(Math.abs(thick[1] - thin[1]) < 1e-6 && corners.every(c => c[1] > -0.01 && c[1] < 2.2 * radius * s + 0.01), kind + ': lying on the ground');
            // Clear of the neighbour 4 units east: it fell another way.
            assert.ok(corners.every(c => Math.hypot(c[0] - 44, c[2] + 25) > 0.6), kind + ': not through the tree beside it');
        }
        // In the batches the tree already has: no draw more a chunk of forest.
        const keys = p => p.texName + '|' + (p.tint ? Array.from(p.tint).join() : '');
        const before = new Set(e.opaque.filter(p => !(p.stages && p.stages[0] > 0)).map(keys));
        if (land === 'winter' && kind === 'bare') continue;   // (the bare tree has no snow of its own; the pines beside it have)
        for (const p of e.opaque.filter(p => p.stages && p.stages[0] > 0)) assert.ok(before.has(keys(p)), kind + ': ' + keys(p));
    }
});

test('cut faces (b1363) are end grain in the bark batch: their V below -1, the forest bark marked 6.25 for the shader', () => {
    const { W, R } = load();
    assert.ok(R.FOREST_BARK > 6.2 && R.FOREST_BARK < 6.3, 'inside the wood class (3.5 to 6.5) and marked');
    const r = Object.create(R.prototype), gl = { ARRAY_BUFFER: 1, bindBuffer() {}, bufferSubData() {}, deleteBuffer() {} };
    W.GLCore.createMeshBuffers = (g, mesh) => ({ mesh, position: { data: Float32Array.from(mesh.positions) } });
    W.GLCore.createShadowBuffers = (g, mesh) => ({ mesh, position: { data: Float32Array.from(mesh.positions) } });
    Object.assign(r, { gl, _resEntries: new WeakMap(), _theme: 'summer', _geo: new Map(), _cull: () => false, _buf: (kind, args) => ({ kind, args }) });
    r.tex = new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) });
    const rs = []; for (let i = 0; i < 12; i++) rs.push({ type: 'wood', x: 4 + (i % 4) * 6, z: 4 + Math.floor(i / 4) * 6, amount: 100, health: 300, mesh: { trunk: { visible: true }, leaves: { visible: true } } });
    r.terrain = { resources: rs };
    const dl = { opaque: [], blended: [], casters: [] }; r._pushResourceChunks(dl);
    const bark = dl.opaque.filter(e => e.tex === r.tex.worldBark);
    // (What stands and what lies felled, apart since b1521.)
    assert.equal(bark.length, 2, 'two bark batches');
    assert.ok(bark.every(e => e.material === R.FOREST_BARK));
    assert.ok(dl.opaque.filter(e => e.tex !== r.tex.worldBark && e.tex !== r.tex.palmBark).every(e => e.material == null), 'only the bark is marked');
    // Its corners: the bark's own V in 0..1, the cut faces' in -3..-2, nothing between.
    const v = bark.flatMap(e => Array.from(e.buf.mesh.uvs)).filter((x, k) => k % 2);
    assert.ok(v.some(x => x < -1) && v.every(x => (x >= -1e-6 && x <= 1 + 1e-6) || (x >= -3 - 1e-6 && x <= -2 + 1e-6)), 'bark and end grain, told apart');
    // The shader paints it: the wood class's mark, and V below -1.
    const fs = W.EngineAtmosphere.fragment;
    assert.match(fs, /if \(uMaterial > 6\.2 && uMaterial < 6\.3 && vUv\.y < -1\.0\)/);
});
