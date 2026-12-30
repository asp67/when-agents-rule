'use strict';
// Build 1573: savanna on the desert map (js/engine/savanna.js), wide stretches of tall straw round
// its acacias. One field says where; the ground is painted and the blades are sown from it.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
const canvas = () => { const c = { width: 0, height: 0, data: null }; c.getContext = () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: () => ({ data: new Uint8ClampedArray(c.data) }), putImageData(img) { c.data = new Uint8ClampedArray(img.data); } }); return c; };
scope.document = { createElement: canvas };
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', 'js/engine/math3d.js', 'js/engine/texgen.js', 'js/engine/savanna.js', 'js/engine/grass.js']) {
    vm.runInContext('Object.assign(globalThis, window);', scope); vm.runInContext(read(f), scope);
}
const src = read('js/engine/gamerenderer.js'), from = src.indexOf('EngineRenderer.standField = ');
vm.runInContext('Object.assign(globalThis, window); window.EngineRenderer = {}; var EngineRenderer = window.EngineRenderer;' + src.slice(from, src.indexOf('\n    };', from) + 7), scope);
const { TexGen: T, EngineSavanna: S, EngineGrass: G, EngineRenderer: R } = scope.window;
const beach = T.beachSampler(T.TERRAIN_SEED, T.TERRAIN_WORLD, T.TERRAIN_LAND);
const spawns = [0, 1, 2, 3].map(i => ({ x: Math.cos(i * 1.571 + .7) * 260, z: Math.sin(i * 1.571 + .7) * 260 }));
const field = S.field({ world: T.TERRAIN_WORLD, spawns, beach });
const overLand = (visit, step = 5) => { for (let x = -360; x <= 360; x += step) for (let z = -360; z <= 360; z += step) visit(x, z, field(x, z)); };

test('about a quarter of the desert, in wide stretches, the same every time', () => {
    let sum = 0, n = 0, full = 0, some = 0;
    overLand((x, z, k) => { assert.ok(k >= 0 && k <= 1); sum += k; n++; if (k > .8) full++; if (k > .02) some++; });
    assert.ok(sum / n > .15 && sum / n < .32, 'share: ' + sum / n);
    assert.ok(full / some > .55, 'mostly full, its edges narrow: ' + full / some);
    const again = S.field({ world: T.TERRAIN_WORLD, spawns, beach });
    overLand((x, z, k) => assert.equal(again(x, z), k), 37);
});

test('it grows where the acacias stand, and never at a Town Center, on the beach or in the sea', () => {
    overLand((x, z, k) => { if (k > .02) assert.ok(R.standField(x, z) < .55, 'palms and thorns keep their sand'); });
    for (const s of spawns) for (let a = 0; a < 6.28; a += .3) for (const d of [0, 9, 18]) assert.equal(field(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d), 0);
    for (let x = -480; x <= 480; x += 6) for (const z of [-430, -405, 405, 430]) if (beach(x, z) >= .7) assert.ok(field(x, z) < .05 && field(z, x) >= 0, x + ',' + z);
    const bare = S.field({ world: T.TERRAIN_WORLD, spawns: [], beach });
    let more = 0; overLand((x, z, k) => { more += bare(x, z) - k; }); assert.ok(more > 0, 'a start takes savanna away, never adds any');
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
        assert.ok(tall.length > .5 * G.TUFTS && tall.length < .8 * G.TUFTS, 'so many: ' + tall.length);
        assert.ok(tall.every(h => h > .4 && h < 1.1), 'so high');
        assert.ok(all.filter(t => t[2] <= 3).every(t => t[2] < .6), 'and between them the ordinary ones');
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

test('the desert alone has it, it is laid anew for every map, and no rule file knows of it', () => {
    const lay = src.slice(src.indexOf('        _laySavanna(terrain, theme) {'), src.indexOf('        _buildTextures(theme) {'));
    assert.match(lay, /this\._savanna = null;\s+if \(theme !== 'desert' /);
    assert.match(lay, /spawns: terrain\.spawns \|\| \[\]/);
    assert.match(src, /this\._buildTextures\(theme\);\s+this\._laySavanna\(terrain, theme\);/);
    assert.ok(src.indexOf('this._laySavanna(terrain, theme);') < src.indexOf('this._groundPlanes();', src.indexOf('this._laySavanna(terrain, theme);')), 'before the ground is made of the picture');
    const manifest = read('js/manifest.js'); assert.doesNotMatch(manifest, /savanna/i);
    for (const f of ['js/terrain.js', 'js/game.js', 'js/openai-ai.js', 'js/simulation/position-rules.js', 'js/simulation/island.js']) assert.doesNotMatch(read(f), /savanna/i, f);
    const page = read('index.html'), at = f => page.indexOf('js/engine/' + f + '.js');
    assert.ok(at('texgen') < at('savanna') && at('savanna') < at('grass') && at('grass') < at('gamerenderer'));
});
