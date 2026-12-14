const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/engine/grass.js'), 'utf8'), scope);
const G = scope.window.EngineGrass;

function tile({seed = 'arena', tx = 7, tz = -2, theme = 'summer', cover = () => 1,
               bounds = 390, obstacles = [], spread = true} = {}) {
    const state = spread ? G.spreadState(seed) : null;
    return [0, 1, 2].map(layer =>
        G.instances(seed, tx, tz, theme, bounds, obstacles, cover, layer, true, state));
}

test('dense summer spacing preserves counts, cells and style across all three layers', () => {
    const original = tile({spread: false}), spaced = tile();
    assert.deepEqual(spaced, tile());
    for (let layer = 0; layer < 3; layer++) {
        const a = original[layer].tufts, b = spaced[layer].tufts;
        assert.equal(b.length, G.TUFTS * 4);
        for (let i = 0; i < a.length; i += 4) {
            assert.equal(Math.floor(a[i] / 2), Math.floor(Math.fround(b[i]) / 2));
            assert.equal(Math.floor(a[i+1] / 2), Math.floor(Math.fround(b[i+1]) / 2));
            assert.equal(a[i+2], b[i+2]);
            assert.equal(a[i+3], b[i+3]);
        }
    }
    const restart = G.instances('arena', 7, -2, 'summer', 390, [], () => 1, 1, true, G.spreadState('arena'));
    assert.notDeepEqual(spaced[1].tufts, restart.tufts, 'layer 2 continues the first layer in each cell');
});

// Count uncovered probes inside this tile, excluding the rim where neighbours contribute.
function gaps(layers) {
    const probes = 128, reached = new Uint8Array(probes * probes);
    for (const {tufts} of layers) {
        for (let i = 0; i < tufts.length; i += 4) {
            const x = (tufts[i] - 7 * G.TILE) * 8 - .5;
            const z = (tufts[i+1] + 2 * G.TILE) * 8 - .5;
            for (let a = Math.ceil(x - 2); a <= x + 2; a++) {
                for (let b = Math.ceil(z - 2); b <= z + 2; b++) {
                    if (a >= 0 && b >= 0 && a < probes && b < probes && (a-x)**2 + (b-z)**2 <= 4) {
                        reached[b * probes + a] = 1;
                    }
                }
            }
        }
    }
    let uncovered = 0;
    for (let b = 2; b < probes - 2; b++) for (let a = 2; a < probes - 2; a++) {
        uncovered += 1 - reached[b * probes + a];
    }
    return uncovered;
}

test('spreading dense summer roots reduces the area over a quarter unit from grass', () => {
    const before = gaps(tile({spread: false})), after = gaps(tile());
    assert.ok(after < before / 2, 'uncovered probes ' + before + ' to ' + after);
});

test('dry strips, bounds, pebbles and other seasons keep their original placement', () => {
    const cover = x => x < 5 ? .47 : x < 7 ? 0 : 1;
    const opts = {tx: 0, tz: 0, bounds: 11.25, cover};
    const original = tile({...opts, spread: false}), spaced = tile(opts);
    assert.ok(spaced[0].stones.length > 0);
    for (let layer = 0; layer < 3; layer++) {
        assert.deepEqual(spaced[layer].stones, original[layer].stones);
        const a = original[layer].tufts, b = spaced[layer].tufts;
        assert.equal(b.length, a.length);
        for (let i = 0; i < a.length; i += 4) {
            assert.ok(b[i] <= opts.bounds && b[i+1] <= opts.bounds);
            assert.equal(cover(b[i]), cover(a[i]));
            if (cover(a[i]) < 1) {
                assert.equal(b[i], a[i]);
                assert.equal(b[i+1], a[i+1]);
            }
        }
    }
    for (const theme of ['winter', 'desert']) {
        assert.deepEqual(tile({...opts, theme}), tile({...opts, theme, spread: false}));
    }
});

test('construction or resource removal only changes records inside the affected footprint', () => {
    const opts = {tx: 0, tz: 0, cover: x => x < 5 ? .25 : 1};
    const circle = {x: 4, z: 8, radius: 2};
    const house = {x: 11, z: 6, ex: 2, ez: 1.5};
    const original = tile(opts);
    function outside(values, obstacles) {
        const kept = [];
        for (let i = 0; i < values.length; i += 4) {
            const x = Math.fround(values[i]), z = Math.fround(values[i+1]);
            if (obstacles.includes(circle) && Math.hypot(x - 4, z - 8) < 2) continue;
            if (obstacles.includes(house) && Math.abs(x - 11) < 2.6 && Math.abs(z - 6) < 2.1) continue;
            kept.push(...values.slice(i, i + 4));
        }
        return kept;
    }
    for (const obstacles of [[circle], [circle, house], [house], []]) {
        const rebuilt = tile({...opts, obstacles});
        for (let layer = 0; layer < 3; layer++) for (const type of ['tufts', 'stones']) {
            assert.deepEqual(Array.from(rebuilt[layer][type]), outside(original[layer][type], obstacles));
        }
    }
});

test('round a building the grass thins out to a bare core with round corners, the same way every time', () => {
    const house = {x: 8, z: 8, ex: 3, ez: 2, fringe: G.FRINGE};
    const around = [];
    for (const obstacles of [[], [house]]) {
        const roots = new Map();
        for (let tx = -1; tx <= 1; tx++) for (let tz = -1; tz <= 1; tz++) {
            for (const {tufts} of tile({tx, tz, obstacles})) {
                for (let i = 0; i < tufts.length; i += 4) roots.set(tx + ':' + tz + ':' + tufts.slice(i, i + 4).join(), [tufts[i], tufts[i+1]]);
            }
        }
        around.push(roots);
    }
    const [open, built] = around;
    assert.ok([...built.keys()].every(k => open.has(k)), 'the roots that stand are the same roots, unmoved');
    // How far a root is outside the bare core, and what part of each ring still stands.
    const core = {x: house.ex + .6 - G.FRINGE_IN, z: house.ez + .6 - G.FRINGE_IN};
    const depth = ([x, z]) => Math.hypot(Math.max(0, Math.abs(x - 8) - core.x), Math.max(0, Math.abs(z - 8) - core.z));
    const share = (from, to) => {
        const inside = [...open].filter(([, p]) => depth(p) >= from && depth(p) < to);
        assert.ok(inside.length > 100);
        return inside.filter(([k]) => built.has(k)).length / inside.length;
    };
    assert.ok([...built.values()].every(p => depth(p) > 0), 'the core is bare: room for the entrance');
    const rings = [0, 1, 2, 3].map(i => share(i * G.FRINGE / 4 + (i ? 0 : 1e-9), (i + 1) * G.FRINGE / 4));
    assert.ok(rings[0] < .2 && rings[3] > .8, rings.join());
    for (let i = 1; i < 4; i++) assert.ok(rings[i] > rings[i-1] + .1, 'no line anywhere: ' + rings.join());
    assert.equal(share(G.FRINGE, G.FRINGE + 3), 1, 'full cover beyond it');
});

test('only dense summer candidates need an additional cover sample', () => {
    for (const [theme, moisture, expected] of [['summer', 1, 2], ['summer', .99, 1], ['desert', 1, 1]]) {
        let calls = 0;
        tile({theme, cover: () => { calls++; return moisture; }});
        assert.equal(calls, 3 * G.TUFTS * expected);
    }
});
