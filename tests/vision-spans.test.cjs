const test = require('node:test');
const assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

test('cached vision matches circular reveals across clipped edges, range and tile size changes', () => {
    const fog = new Realm().exec('Object.create(FogOfWarManager.prototype)');
    const n = fog.numTiles = 72;
    for (const cell of [2, 1, 2]) {
        fog.gridSize = cell;
        fog.mapSize = n * cell;
        for (const [gx,gz] of [[0,0],[71,1],[1,71],[36,36],[-1,39],[39,73]]) {
            for (const r of [0, 3.25, 12, 15, 60, Math.sqrt(5)*cell]) {
                const expected = new Uint8Array(n*n), actual = new Uint8Array(n*n);
                actual.fill(1); expected.fill(1);
                for (let x=0;x<n;x++) for (let z=0;z<n;z++) {
                    if (Math.sqrt((x-Math.max(0,gx))**2+(z-Math.min(n-1,gz))**2)*cell <= r) expected[z*n+x] = 2;
                }
                fog.revealInto(actual,(gx-n/2)*cell,(gz-n/2)*cell,r,2);
                fog.revealInto(actual,(gx-n/2)*cell,(gz-n/2)*cell,r,1);
                assert.deepEqual(actual, expected);
            }
        }
    }
});
