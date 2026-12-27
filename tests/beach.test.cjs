// Build 1520: the meadow gives out toward the beach tuft by tuft (it was cut along the map's
// square), and the beach wears a sheet of its own: ripples, grains, shells, no inland gravel.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
scope.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData(img) { scope.last = img; } }) }) };
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', 'js/engine/math3d.js', 'js/engine/texgen.js', 'js/engine/grass.js']) {
    vm.runInContext('Object.assign(globalThis, window);', scope); vm.runInContext(read(f), scope);
}
const T = scope.window.TexGen, G = scope.window.EngineGrass;
const beach = T.beachSampler(T.TERRAIN_SEED, T.TERRAIN_WORLD, T.TERRAIN_LAND);

test('the beach runs from none inland to all sand, with the coast and not with the square', () => {
    assert.equal(beach(0, 0), 0); assert.equal(beach(330, 0), 0); assert.equal(beach(440, 0), 2, 'where the waves reach');
    const start = [];
    for (let z = -300; z <= 300; z += 10) { let x = 340; while (beach(x, z) < .5) x += .5; start.push(x); }
    assert.ok(Math.max(...start) - Math.min(...start) > 10, 'its edge wanders: ' + [Math.min(...start), Math.max(...start)]);
});

test('no line in the grass: it thins out, a few tufts stand on the sand, none in the water', () => {
    const count = [0, 0, 0], area = [0, 0, 0];      // meadow, the change, sand
    const at = (x, z) => { const b = beach(x, z); return b > 1 ? 3 : b === 1 ? 2 : b > 0 ? 1 : 0; };
    for (let tz = -8; tz < 8; tz++) for (let tx = 21; tx < 28; tx++) {
        const list = G.instances('shore', tx, tz, 'summer', 424, [], () => 1, 0, false, G.spreadState('shore'), null, beach).tufts;
        for (let i = 0; i < list.length; i += 4) { const k = at(list[i], list[i + 1]); assert.notEqual(k, 3, 'a tuft in the water'); count[k]++; }
        for (let j = 0; j < 64; j++) { const k = at((tx + (j % 8 + .5) / 8) * G.TILE, (tz + (Math.floor(j / 8) + .5) / 8) * G.TILE); if (k < 3) area[k]++; }
    }
    const [meadow, change, sand] = count.map((n, i) => n / area[i]);
    assert.ok(change < meadow * .7 && change > meadow * .15, 'thinned: ' + [meadow, change, sand]);
    assert.ok(sand > 0 && sand < meadow * .03, 'single tufts: ' + [meadow, sand]);
});

test('a tuft on the shore stands where it stood: the same tile twice, and inland nothing changed', () => {
    const sow = (tx, b) => JSON.stringify(G.instances('a', tx, 3, 'summer', 424, [], () => 1, 0, true, G.spreadState('a'), null, b));
    assert.equal(sow(24, beach), sow(24, beach));
    assert.equal(sow(5, beach), sow(5, null));
});

test('the sand sheet is plain sand from afar, repeats without a seam, and carries shells and stones', () => {
    const n = 256; T.beachSand(n); const d = scope.last.data, mean = [0, 0, 0]; let pale = 0, dark = 0, seam = 0, inside = 0;
    for (let i = 0; i < d.length; i += 4) { for (let c = 0; c < 3; c++) mean[c] += d[i + c] / (n * n); if (d[i + 2] > 190) pale++; if (d[i + 2] < 70) dark++; }
    for (const m of mean) assert.ok(Math.abs(m - 128) < 5, String(mean));
    assert.ok(pale > 50 && dark > 50 && pale + dark < n * n * .05);
    for (let y = 0; y < n; y++) { seam += Math.abs(d[(y * n) * 4] - d[(y * n + n - 1) * 4]); inside += Math.abs(d[(y * n + 100) * 4] - d[(y * n + 99) * 4]); }
    assert.ok(seam < inside * 2.5, 'across the edge as inside: ' + [seam / n, inside / n]);
});

test('the shader and the sheets agree on the distances', () => {
    const s = read('js/engine/atmosphere.js');
    assert.match(s, new RegExp('float ashore=\\(1\\.0-coast\\.b\\)\\*' + T.SHORE_INLAND + '\\.0;'));
    assert.match(s, new RegExp('vec2 lay=vWorld\\.xz/' + T.SAND_TILE + '\\.0;'));
    assert.equal(1 - T.SHORE_WET / T.SHORE_INLAND, .875);
    assert.match(s, /coast\.b\*8\.0 - 7\.0/);
});
