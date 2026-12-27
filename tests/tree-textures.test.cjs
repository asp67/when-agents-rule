// Build 1347: the trees' own textures (asp67 showed a full broadleaf and a dark layered fir:
// "Can we make them look much better, more like in the examples?"). Build 1348: on the
// smooth crowns the texture "bulks and stretches and just gets distorted", so the crowns are
// leaf cards now: many small cards, each a cut-out spray of leaves or needles, round a dark
// core. Presentation only.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function load() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(read('js/simulation/island.js'), scope);
    for (const f of ['math3d', 'mesh']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    return scope.window;
}
// Which cell of the atlas a corner's uv falls in.
const cellOf = (C, u, v) => Object.keys(C).find(k => u >= C[k][0] - 1e-6 && u <= C[k][2] + 1e-6 && v >= C[k][1] - 1e-6 && v <= C[k][3] + 1e-6);

test('leaves and needles are atlases of cut-out sprays, drawn from both faces; bark is furrowed', () => {
    const src = read('js/engine/gamerenderer.js'), tex = read('js/engine/texgen.js');
    assert.match(src, /worldBark: T\(TexGen\.treeBark\(theme,44\)\),/);
    assert.match(src, /worldFoliage: T\(TexGen\.leafAtlas\(theme,55\)\),/);
    assert.match(src, /worldNeedles: T\(TexGen\.needleAtlas\(theme,57\)\),/);
    assert.match(src, /this\.tex\.worldNeedles\._mat = 7\.25;/, 'needles vary over the world like the leaves');
    assert.match(src, /for \(const k of \['worldFoliage', 'worldNeedles', 'worldBoughs'\]\) if \(this\.tex\[k\]\) this\.tex\[k\]\._twoSided = true;/);
    // b1349: the palm's own bark, its trunk ringed with the stubs of old fronds.
    assert.match(src, /palmBark: T\(TexGen\.palmBark\(theme,46\)\),/);
    assert.ok(src.includes("style==='palm'?'palmBark':'worldBark'") || src.includes("style === 'palm' ? 'palmBark' : 'worldBark'"), 'palms take the palm bark');
    for (const fn of ['leafAtlas', 'needleAtlas', 'treeBark', 'palmBark']) assert.ok(tex.includes('TexGen.' + fn + ' = ('), fn);
    // The texture's cells are the meshes' cells.
    const W = load(), C = W.EngineMesh.LEAF_CELLS;
    const painted = vm.runInNewContext('(' + tex.match(/const CELLS = (\{[^;]+\});/)[1] + ')');
    assert.deepEqual(JSON.parse(JSON.stringify(painted)), JSON.parse(JSON.stringify(C)), 'texgen\'s cells are EngineMesh.LEAF_CELLS');
    // The conifers, and only they, carry needles.
    const look = src.slice(src.indexOf('EngineRenderer.TREE_LOOK = {'));
    for (const k of ['cypress', 'pine', 'tallPine']) assert.ok(look.split('\n').some(l => l.trim().startsWith(k + ':') && l.includes('needles: true')), k);
    assert.equal((look.slice(0, look.indexOf('};')).match(/needles: true/g) || []).length, 3, 'only the conifers');
    // Both faces, in the picture and in the shadow.
    assert.equal((src.match(/obj\.tex && obj\.tex\._twoSided/g) || []).length, 2);
});

test('the shader cuts a card out where it is clear and takes the colour of a mipmapped edge back out of its coverage', () => {
    const sh = read('js/engine/atmosphere.js');
    assert.match(sh, /if \(uMaterial > 7\.1 && uMaterial < 7\.5\) \{\s+if \(t\.a < 0\.42\) discard;\s+t = vec4\(t\.rgb \/ t\.a, 1\.0\);\s+\}/);
    assert.doesNotMatch(sh, /vWorld \/ 2\.6/, 'the world-position mapping of b1347 is gone');
});

test('a crown is cards round a solid core: the core in the fill cell, the cards in the spray cells', () => {
    const W = load(), C = W.EngineMesh.LEAF_CELLS;
    const meshes = { oak: W.EngineMesh.leafCrown(1), small: W.EngineMesh.leafCrown(2, false), shrub: W.EngineMesh.leafCrown(3, 'shrub'), youngCrown: W.EngineMesh.leafCrown(0, 'young'), oakling: W.EngineMesh.leafCrown(0, 'oakling'), olive: W.EngineMesh.leafCrown(1, 'olive'),
        fir: W.EngineMesh.firTier(2), young: W.EngineMesh.firTier(2, true), cypress: W.EngineMesh.cypressCrown(1), frond: W.EngineMesh.palmFrond(1) };
    for (const [name, m] of Object.entries(meshes)) {
        assert.ok(m.positions.every(Number.isFinite) && m.normals.every(Number.isFinite) && m.uvs.every(Number.isFinite), name);
        assert.equal(W.EngineMesh.auditWinding(m), 0, name + ': each card faces the way its normals do');
        const cells = {};
        for (let i = 0; i < m.uvs.length; i += 2) { const c = cellOf(C, m.uvs[i], m.uvs[i + 1]); assert.ok(c, name + ': a uv off the atlas'); cells[c] = (cells[c] || 0) + 1; }
        if (name === 'frond') { assert.deepEqual(Object.keys(cells), ['extra']); continue; }
        // b1351: a fir's level is solid pads (extra), their dark undersides (fill) and the
        // needles hanging beneath them (shade); the other crowns cards lit and shaded round a core.
        if (name === 'fir' || name === 'young') { assert.ok(cells.extra > 0 && cells.fill > 0 && cells.shade > 0 && !cells.lit, name + ': ' + JSON.stringify(cells)); continue; }
        assert.ok(cells.fill > 0 && cells.lit > 0 && cells.shade > 0, name + ': ' + JSON.stringify(cells));
    }
    // b1350: a green frond takes the upper half of the cell, an old (yellowing) one the lower.
    const mid = (C.extra[1] + C.extra[3]) / 2, vs = m => Array.from(m.uvs).filter((_, i) => i % 2);
    assert.ok(vs(W.EngineMesh.palmFrond(1)).every(v => v <= mid + 1e-6) && vs(W.EngineMesh.palmFrond(2, true)).every(v => v >= mid - 1e-6), 'old fronds below');
    // b1351: a fir's snow is a pillow on each pad's top only (never painted into the needles,
    // where it lay under the level above).
    assert.doesNotMatch(read('js/engine/texgen.js'), /needleSpray\([^)]*snow/, 'no snow painted on the sprays');
    for (const rise of [0, .5, 1]) {
        const cap = W.EngineMesh.firSnow(3, false, rise);
        assert.equal(W.EngineMesh.auditWinding(cap), 0, 'snow cap, rise ' + rise);
        let up = 0; for (let i = 1; i < cap.normals.length; i += 3) up += cap.normals[i];
        assert.ok(up / (cap.normals.length / 3) > 0.3, 'the cap faces up (its rolled edge out; the top level steep at the leader)');
    }
    // Same each time, different by variant.
    assert.deepEqual(Array.from(W.EngineMesh.leafCrown(1).positions), Array.from(meshes.oak.positions));
    assert.notDeepEqual(Array.from(W.EngineMesh.leafCrown(0).positions), Array.from(meshes.oak.positions));
    // Within budget: the oak's crown at most 1800 corners (b1354: twice the cards), a small one 480,
    // a shrub 360 (b1356: lying cards, enough to cover its core), a young tree's 180, an oakling's 640
    // (b1355: twice b1354's cards, to cover its core), an olive's crown 760 (b1356).
    const n = m => m.positions.length / 3;
    assert.ok(n(meshes.oak) <= 1800 && n(meshes.small) <= 480 && n(meshes.shrub) <= 360 && n(meshes.youngCrown) <= 180 && n(meshes.oakling) <= 640 && n(meshes.olive) <= 760,
        [meshes.oak, meshes.small, meshes.shrub, meshes.youngCrown, meshes.oakling, meshes.olive].map(n).join());
    // b1354 (asp67: "make the leaf texture 2/3rds the size, make sure they do not float but are
    // attached to the tree or close to it and double the amount"): an oak's cards and an
    // oakling's are two thirds the edge of before, twice as many, and none stands off its core.
    // b1355 (asp67: as many cards as it takes to cover the core): the oakling's twice that again.
    const cardEdge = m => { let e = 0, k = 0; const P = m.positions; for (let q = 0; q < m.indices.length; q += 6) { const a = m.indices[q] * 3, b = m.indices[q + 1] * 3;
        e += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); k++; } return e / k; };
    const cards = m => Array.from(m.uvs).filter((v, i) => i % 2 === 0).filter((u, i) => !(m.uvs[2 * i + 1] >= .52 - 1e-6 && u <= .48 + 1e-6)).length / 4;
    assert.ok(cards(meshes.oak) >= 300 && cards(meshes.oakling) === 132, cards(meshes.oak) + ' oak cards, ' + cards(meshes.oakling) + ' oakling cards');
    for (const [name, m, R] of [['oak', meshes.oak, null], ['oakling', meshes.oakling, .74], ['shrub', meshes.shrub, .74]]) {
        // Each card's centre lies within its own size of the core it covers.
        const P = m.positions, masses = R ? [[0, 0, 0, R / .7]] : W.EngineMesh.oakMasses(1);
        let worst = 0;
        for (let q = 0; q < m.indices.length; q += 6) {
            const ids = [m.indices[q], m.indices[q + 1], m.indices[q + 2], m.indices[q + 5]].map(i => i * 3);
            if (m.uvs[ids[0] / 3 * 2 + 1] >= .52 - 1e-6 && m.uvs[ids[0] / 3 * 2] <= .48 + 1e-6) continue;   // the core itself
            const c = [0, 1, 2].map(k => ids.reduce((s, i) => s + P[i + k], 0) / 4);
            const out = Math.min(...masses.map(([x, y, z, r]) => Math.hypot(c[0] - x, c[1] - y, c[2] - z) - r * .7));
            worst = Math.max(worst, out);
        }
        // (b1356: its own card's size, LEAF_TUNE; it was .25 for all, the oak's card then .19.)
        assert.ok(worst < W.EngineMesh.LEAF_TUNE[name].size, name + ': a card stands ' + worst.toFixed(2) + ' off its core');
    }
    // The cards stand round the core and out past it, not inside it.
    const reach = m => { let r = 0; for (let i = 0; i < m.positions.length; i += 3) r = Math.max(r, Math.hypot(m.positions[i], m.positions[i + 1], m.positions[i + 2])); return r; };
    assert.ok(reach(meshes.oak) > 1.0 && reach(meshes.oak) < 1.8, 'oak crown reach ' + reach(meshes.oak).toFixed(2));
});

test('the trees built into buildings are the woods\' trees: leaf cards and bark on the world\'s textures (b1352)', () => {
    const scope = { window: {} }; vm.createContext(scope);
    for (const f of ['math3d', 'mesh', 'buildings']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    const B = scope.window.EngineBuildings, E = scope.window.EngineMesh;
    // asp67: "some buildings ... have small palm trees next to them, did you change those to the new design too?"
    const civs = ['greek', 'egyptian', 'persian', 'yamato', 'roman', 'maya', 'viking'];
    for (const type of B.TYPES) for (const civ of civs) {
        for (const age of ['stone', 'neolithic', 'bronze', 'iron']) assert.ok(!B.parts(type, { age, civ }).some(p => p.tex === 'foliage'), civ + ' ' + type + ' ' + age + ': no tree left on the old smooth foliage');
        assert.ok(!B.settlement(type, civ, { ex: 4, ez: 3.5 }).parts.some(p => p.tex === 'foliage'), civ + ' ' + type + ' yard');
    }
    const has = (parts, kind, tex) => parts.some(p => p.kind === kind && p.tex === tex);
    const house = B.parts('house', { age: 'iron', civ: 'egyptian' });
    assert.ok(house.some(p => p.kind === 'seasonalTree' && p.args[0] === 'palm' && p.args[2] === 'bark' && p.tex === 'palmBark'), 'the house palm: ringed palm bark');
    assert.ok(house.some(p => p.kind === 'seasonalTree' && p.args[0] === 'palm' && p.args[2] === 'foliage' && p.tex === 'worldFoliage'), 'the house palm: the woods\' fronds');
    const temple = B.parts('temple', { age: 'iron', civ: 'viking' });
    assert.ok(has(temple, 'seasonalTree', 'worldBoughs') && has(temple, 'seasonalTree', 'worldBark'), 'the Viking ash: a crown of boughs on furrowed bark (b1519)');
    for (const type of ['academy', 'temple']) assert.ok(has(B.settlement(type, 'persian', { ex: 4, ez: 3.5 }).parts, 'cypressCrown', 'worldFoliage'), 'Persian ' + type + ': cypresses in the pots');
    // The cards keep their place in the atlas: a building batch remaps only the textures that
    // tile by the metre.
    for (const t of ['worldFoliage', 'palmBark', 'worldBark']) assert.ok(!(t in E.TEX_METRES), t);
});
