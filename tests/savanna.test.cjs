'use strict';
// Build 1573: savanna on the desert map (js/engine/savanna.js), four or five large areas of tall
// straw, where its acacias stand. One field says where; the ground is painted and the blades are sown from it.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
const canvas = () => { const c = { width: 0, height: 0, data: null }; c.getContext = () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: () => ({ data: new Uint8ClampedArray(c.data) }), putImageData(img) { c.data = new Uint8ClampedArray(img.data); } }); return c; };
scope.document = { createElement: canvas };
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', 'js/engine/math3d.js', 'js/engine/texgen.js', 'js/engine/savanna.js', 'js/engine/grass.js', 'js/terrain.js']) {
    vm.runInContext('Object.assign(globalThis, window);', scope); vm.runInContext(read(f), scope);
}
const src = read('js/engine/gamerenderer.js'), from = src.indexOf('EngineRenderer.standField = ');
const kinds = src.slice(src.indexOf('        _treeSpecies(res, i) {'), src.indexOf('\n        }', src.indexOf('        _treeSpecies(res, i) {')) + 10);
vm.runInContext('Object.assign(globalThis, window); window.EngineRenderer = class {' + kinds + '}; var EngineRenderer = window.EngineRenderer; window.TerrainManager = TerrainManager;' + src.slice(from, src.indexOf('\n    };', from) + 7)
    + src.match(/EngineRenderer\.TREES = .*/)[0], scope);
const { TexGen: T, EngineSavanna: S, EngineGrass: G, EngineRenderer: R } = scope.window;
const beach = T.beachSampler(T.TERRAIN_SEED, T.TERRAIN_WORLD, T.TERRAIN_LAND);
const spawns = [0, 1, 2, 3].map(i => ({ x: Math.cos(i * 1.571 + .7) * 260, z: Math.sin(i * 1.571 + .7) * 260 }));
const field = S.field({ world: T.TERRAIN_WORLD, seed: 'a', spawns, beach });
const overLand = (visit, step = 5) => { for (let x = -360; x <= 360; x += step) for (let z = -360; z <= 360; z += step) visit(x, z, field(x, z)); };

// The pieces the areas themselves make, over 3 % of the land each, and the land's share under straw.
const survey = f => {
    const N = 160, on = new Uint8Array(N * N), at = i => (i + .5) / N * 800 - 400; let land = 0, straw = 0; const large = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = at(i), z = at(j); if (beach(x, z) > 0) continue; land++; straw += f(x, z); on[j * N + i] = f(x, z, true) > .5 ? 1 : 0; }
    for (let s = 0; s < N * N; s++) if (on[s] === 1) { const q = [s]; let n = 0; on[s] = 2;
        while (q.length) { const c = q.pop(); n++; for (const d of [1, -1, N, -N]) if (on[c + d] === 1) { on[c + d] = 2; q.push(c + d); } }
        if (n > .03 * land) large.push(n / land); }
    return { share: straw / land, large };
};

test('every map has four or five large areas apart from each other, and the same share of it is savanna', () => {
    const seen = new Set();
    for (let m = 0; m < 12; m++) {
        const starts = scope.window.TerrainManager.arenaSpawns('map' + m, 2 + m % 6, 800), f = S.field({ world: T.TERRAIN_WORLD, seed: 'map' + m, spawns: starts, beach }), { share, large } = survey(f);
        assert.ok(f.areas.length === 4 || f.areas.length === 5); seen.add(f.areas.length);
        assert.equal(large.length, f.areas.length, 'map ' + m + ': ' + large.map(v => v.toFixed(3)));
        assert.ok(large.every(v => v < .16), 'none swallows the others');
        assert.ok(share > .32 && share < .37, 'share: ' + share);
        for (const s of starts) for (let a = 0; a < 6.28; a += .3) for (const d of [0, 9, 18]) assert.equal(f(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d), 0, 'a Town Center keeps its sand');
    }
    assert.equal(seen.size, 2);
    assert.equal(S.areas({ size: 1600, seed: 'big' }).length >= 8, true, 'a larger map has more of them, not larger ones');
});

test('the same map has the same savanna, another map another', () => {
    const again = S.field({ world: T.TERRAIN_WORLD, seed: 'a', spawns, beach }), other = S.field({ world: T.TERRAIN_WORLD, seed: 'b', spawns, beach }); let differ = 0;
    overLand((x, z, k) => { assert.ok(k >= 0 && k <= 1); assert.equal(again(x, z), k); if (Math.abs(other(x, z) - k) > .5) differ++; }, 23);
    assert.ok(differ > 50);
});

test('none on the beach or in the sea', () => {
    for (let x = -480; x <= 480; x += 6) for (const z of [-430, -405, 405, 430]) { if (beach(x, z) >= .7) assert.ok(field(x, z) < .05, x + ',' + z); if (beach(z, x) >= .7) assert.ok(field(z, x) < .05, z + ',' + x); }
});

test('the areas say which trees stand where: acacias in the straw, palms and thorns on the sand', () => {
    const r = new R(); Object.assign(r, { _theme: 'desert', _savanna: field });
    let s = 7; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296, inside = {}, outside = {};
    for (let i = 0; i < 3000; i++) { const t = { x: (rnd() * 2 - 1) * 380, z: (rnd() * 2 - 1) * 380 }, w = field(t.x, t.z, true) > .4 ? inside : outside, k = r._treeSpecies(t, i); w[k] = (w[k] || 0) + 1; w.n = (w.n || 0) + 1; }
    assert.ok(inside.acacia / inside.n > .8 && !inside.palm && inside.thorn > 0, JSON.stringify(inside));
    assert.ok(outside.acacia / outside.n < .2 && outside.palm / outside.n > .35 && outside.thorn / outside.n > .25, JSON.stringify(outside));
    // Without a savanna, and on the other lands, the trees are what they were.
    r._savanna = null; assert.equal(r._treeSpecies({ x: 0, z: 0 }, 1), new Array(1).fill(0).map(() => { const f = R.standField(0, 0); return f < .5 ? 'acacia' : f < .74 ? 'palm' : 'thorn'; })[0]);
    r._theme = 'summer'; r._savanna = field; for (let i = 0; i < 60; i++) assert.ok(['oak', 'olive', 'cypress'].includes(r._treeSpecies({ x: i * 11 - 300, z: 90 - i * 5 }, i)));
});

test('the ground is painted there and nowhere else, and the land it was painted on stays bare', () => {
    const size = 256, land = canvas(); land.width = land.height = size; land.data = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < land.data.length; i += 4) land.data.set([210, 178, 127, 255], i);
    const before = land.data.slice(), out = S.paint(land, field).data;
    assert.deepEqual(land.data, before);
    const step = T.TERRAIN_WORLD / size, half = T.TERRAIN_WORLD / 2; let straw = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const k = field((x + .5) * step - half, (y + .5) * step - half), i = (y * size + x) * 4, p = [...out.slice(i, i + 4)];
        if (k <= .004) assert.deepEqual(p, [210, 178, 127, 255]);
        else { assert.equal(p[3], 255 - Math.round(S.MARK * k), 'marked as straw'); if (k > .9) { straw++; assert.ok(p[0] > p[1] && p[1] > p[2] + 25, 'straw: ' + p); } }
    }
    assert.ok(straw > 1000);
});

const sow = (tx, tz, savanna, extra = {}) => G.instances('s', tx, tz, 'desert', 424, extra.blocked || [], () => .4, extra.layer || 0, true, null, null, beach, savanna);
const sizes = list => { const out = []; for (let i = 0; i < list.length; i += 4) out.push([list[i], list[i + 1], Math.hypot(list[i + 2], list[i + 3])]); return out; };
const tiles = []; for (let tx = -22; tx < 22; tx++) for (let tz = -22; tz < 22; tz++) { const ks = [0, 4, 8, 12, 16].flatMap(a => [0, 4, 8, 12, 16].map(b => field((tx * 16) + a, (tz * 16) + b))); tiles.push({ tx, tz, max: Math.max(...ks), min: Math.min(...ks) }); }

test('tall tufts stand in it, dense, and stones do not; bare sand has what it had', () => {
    const wild = tiles.filter(t => t.min > .9).slice(0, 12), sand = tiles.filter(t => t.max === 0).slice(0, 12);
    assert.ok(wild.length >= 6 && sand.length === 12);
    for (const { tx, tz } of wild) {
        const list = sow(tx, tz, field), all = sizes(list.tufts), tall = all.filter(t => t[2] > 3).map(t => t[2] - S.TALL);
        assert.ok(tall.length > .8 * G.TUFTS && tall.length <= G.TUFTS, 'so many: ' + tall.length);
        assert.ok(tall.every(h => h > .4 && h < 1.1), 'so high');
        assert.ok(all.filter(t => t[2] <= 3).every(t => t[2] < .6), 'and what is left are ordinary ones');
        assert.equal(list.stones.length, 0);
        const inner = sow(tx, tz, field, { layer: 1 });
        assert.ok(sizes(inner.tufts).filter(t => t[2] > 3).length < tall.length, 'a close view adds fewer each time');
    }
    for (const { tx, tz } of sand) assert.deepEqual(JSON.stringify(sow(tx, tz, field)), JSON.stringify(sow(tx, tz, null)));
});

test('a building and a berry bush keep their clearing in it', () => {
    const { tx, tz } = tiles.find(t => t.min > .9), x = tx * 16 + 8, z = tz * 16 + 8;
    for (const [x1, z1, h] of sizes(sow(tx, tz, field, { blocked: [{ x, z, radius: 1.8 }] }).tufts)) assert.ok(Math.hypot(x1 - x, z1 - z) >= 1.79, 'none at the bush, however high: ' + h);
    assert.ok(sizes(sow(tx, tz, field, { blocked: [{ x, z, ex: 5, ez: 5 }] }).tufts).every(([a, b]) => Math.abs(a - x) >= 5.59 || Math.abs(b - z) >= 5.59));
});

test('the one tuft of the desert has two stalks with an ear, which the shader folds away in every other tuft', () => {
    const desert = G.tuftMesh('desert'), winter = G.tuftMesh('winter'), n = winter.positions.length / 3;
    assert.deepEqual(desert.positions.slice(0, 3 * n), winter.positions, 'its blades are the ones there were');
    const v = desert.uvs.filter((_, i) => i % 2).slice(n);
    assert.ok(v.every(a => a === -3 || a === -5) && v.filter(a => a === -3).length === 6 && v.length === 14);
    const ears = desert.positions.filter((_, i) => i % 3 === 1).slice(n); assert.ok(Math.max(...ears) > 1.1 && Math.max(...ears) < 1.4, 'they stand above the blades');
    const vs = read('js/engine/atmosphere.js');
    assert.match(vs, new RegExp('bool tall = size > 3\\.0;\\s+if \\(tall\\) size -= ' + S.TALL.toFixed(1).replace('.', '\\.') + ';'), 'the shader takes off what the size carries');
    assert.match(vs, /if \(aUv\.y < -2\.0\) \{[^}]*p \*= tall && own > 0\.45 \? [^:]+: 0\.0;/);
    const back = Number(vs.match(/float straw=clamp\(\(1\.0-t\.a\)\*([\d.]+),0\.0,1\.0\);/)[1]);
    assert.ok(Math.abs(back * S.MARK / 255 - 1) < .01, 'the mark in the picture is read back as it was written');
    assert.match(vs, /if \(uVegetation > 0\.5\) t = vec4\(t\.rgb, 1\.0\);/, 'the blades, which read the same picture, stay opaque');
});

test('the same map set again keeps its savanna, another map, start or land does not', () => {
    const made = src.slice(src.indexOf('        _laySavanna(terrain, theme) {'), src.indexOf('        _buildTextures(theme) {'));
    const R2 = vm.runInContext('(class {' + made + '})', scope), r = new R2(), land = canvas(); let painted = 0, gone = 0;
    land.width = land.height = 32; land.data = new Uint8ClampedArray(32 * 32 * 4).fill(200);
    Object.assign(r, { _bareLand: land, tex: { terrain: { _avg: 'a', _texel: 't' } }, gl: { deleteTexture: () => gone++ }, _keptTexture: () => (painted++, {}) });
    const map = { size: 800, seed: 'a', spawns: [{ x: 300, z: 0 }] };
    r._laySavanna(map, 'desert'); const first = r._savanna; assert.ok(first && painted === 1 && gone === 1 && r.tex.terrain._avg === 'a');
    r._laySavanna({ ...map, spawns: [{ x: 300, z: 0, seat: 2 }] }, 'desert'); assert.ok(r._savanna === first && painted === 1);
    r._laySavanna({ ...map, seed: 'b' }, 'desert'); assert.ok(r._savanna !== first && painted === 2);
    r._laySavanna({ ...map, seed: 'b', spawns: [{ x: 0, z: 300 }] }, 'desert'); assert.equal(painted, 3);
    r._laySavanna(map, 'winter'); assert.ok(r._savanna === null && painted === 3);
    // Back on the desert its ground is painted afresh by _buildTextures, bare: the straw comes back.
    r.tex.terrain = {}; r._laySavanna({ ...map, seed: 'b', spawns: [{ x: 0, z: 300 }] }, 'desert'); assert.ok(r._savanna && painted === 4);
});

test('the desert alone has it, it is laid anew for every map, and no rule file knows of it', () => {
    const lay = src.slice(src.indexOf('        _laySavanna(terrain, theme) {'), src.indexOf('        _buildTextures(theme) {'));
    assert.match(lay, /this\._savanna = null;\s+if \(theme !== 'desert' /);
    assert.match(lay, /size: terrain\.size, seed: terrain\.seed \|\| '', spawns: terrain\.spawns \|\| \[\] \}/);
    assert.match(src, /this\._buildTextures\(theme\);\s+this\._laySavanna\(terrain, theme\);/);
    assert.ok(src.indexOf('this._laySavanna(terrain, theme);') < src.indexOf('this._groundPlanes();', src.indexOf('this._laySavanna(terrain, theme);')), 'before the ground is made of the picture');
    const manifest = read('js/manifest.js'); assert.doesNotMatch(manifest, /savanna/i);
    for (const f of ['js/terrain.js', 'js/game.js', 'js/openai-ai.js', 'js/simulation/position-rules.js', 'js/simulation/island.js']) assert.doesNotMatch(read(f), /savanna/i, f);
    const page = read('index.html'), at = f => page.indexOf('js/engine/' + f + '.js');
    assert.ok(at('texgen') < at('savanna') && at('savanna') < at('grass') && at('grass') < at('gamerenderer'));
});
