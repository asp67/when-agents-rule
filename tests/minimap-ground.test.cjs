'use strict';
// The minimap's ground and fog are written whole, never read back from the canvas (b1529):
// black where nothing is known, the ground dimmed to 0.7 where it was seen once, and the
// ground itself where a seat sees now. The dots come on top of that picture.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js/game.js'), 'utf8').replace(/\r\n/g, '\n');
const at = src.indexOf('\n    updateMinimap() {'), body = src.slice(at, src.indexOf('\n    }\n', at) + 6);

function ground(difficulty, value) {
    let picture = null;
    const stop = new Error('the ground is drawn');
    const ctx = { fillRect() {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        getImageData() { assert.fail('read back from the canvas'); }, putImageData(p) { picture = p.data; throw stop; } };
    const document = { getElementById: () => ({ getContext: () => ctx }) };
    const draw = new Function('document', 'return (class {' + body + '}).prototype.updateMinimap;')(document);
    const world = { buildMinimapGutters() {}, minimapFogSeat: null, terrain: { difficulty, getMinimapData: () => ({ size: 600, resources: [] }) },
        fogOfWar: { numTiles: 2, gridSize: 300, fogGrid: [value, value, value, value], isPositionVisible: () => true } };
    try { draw.call(world); } catch (e) { if (e !== stop) throw e; }
    assert.equal(picture.length, 300 * 300 * 4);
    for (const i of [0, 4 * 299, picture.length - 4]) assert.deepEqual([...picture.slice(i, i + 4)], [...picture.slice(0, 4)]);
    return [...picture.slice(0, 4)];
}

test('the ground shows as it is, dimmed or not at all, on every map', () => {
    for (const [difficulty, rgb] of [['easy', [0x4a, 0x8c, 0x3f]], ['medium', [0x5c, 0x74, 0x80]], ['hard', [0x8f, 0x74, 0x48]], ['unheard of', [0x4a, 0x8c, 0x3f]]]) {
        assert.deepEqual(ground(difficulty, 2), [...rgb, 255], difficulty);
        assert.deepEqual(ground(difficulty, 1), [...rgb.map(v => Math.floor(v * 0.7)), 255], difficulty);
        assert.deepEqual(ground(difficulty, 0), [0, 0, 0, 255], difficulty);
    }
});
