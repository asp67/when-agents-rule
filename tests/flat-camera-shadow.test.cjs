// From a flat angle the picture shows ground long before the point the camera looks at. What stood
// there lay outside the box the shadows are worked out in, and had none (build 1561).
'use strict';
const assert = require('node:assert/strict'), test = require('node:test'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..');
const box = { console, Math, Float32Array, Uint16Array, Map, Set }; box.window = box; vm.createContext(box);
for (const f of ['math3d', 'sky', 'atmosphere']) vm.runInContext(fs.readFileSync(path.join(root, 'js/engine', f + '.js'), 'utf8'), box);
const M = box.M3D, A = box.EngineAtmosphere, TAN = Math.tan(10 * Math.PI / 180), SIZE = 2048;
const SUNS = [[-.65, .72, .36], [.8, .35, .2], [.1, .9, -.4]].map(v => M.normalize(v));
// The camera as the renderer sets it up, looking at (x, z).
const camera = (halfH, deg, yaw, aspect, x = 0, z = 0) => { const p = deg * Math.PI / 180, d = halfH / TAN, dir = [-Math.sin(yaw) * Math.cos(p), -Math.sin(p), -Math.cos(yaw) * Math.cos(p)]; const eye = [x - dir[0] * d, -dir[1] * d, z - dir[2] * d]; return { eye, localEye: eye, dir, tanHalf: TAN, aspect }; };
const seat = (cam, m, p) => { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [0, 1].map(i => (m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12]) / w * .5 + .5); };
const inside = q => Math.min(q[0], q[1], 1 - q[0], 1 - q[1]);

test('what the lower edge of the picture shows has its shadow, however flat the camera is', () => {
    let worst = 1, was = 1;
    for (const sun of SUNS) for (const halfH of [14, 22, 30, 60, 100]) for (const deg of [5, 6, 8, 12, 20, 33, 60]) for (const aspect of [1.3, 1.78, 2.4]) for (let yaw = 0; yaw < 6.2; yaw += .52) {
        const at = { x: 37, z: -81 }, cam = camera(halfH, deg, yaw, aspect, at.x, at.z), near = A.nearGround(cam, at);
        const now = A.shadowCamera(M, at, halfH, SIZE, sun, cam).matrix, old = A.shadowCamera(M, at, halfH, SIZE, sun).matrix;
        for (const [dx, dz] of near) { const p = [at.x + dx, 0, at.z + dz]; worst = Math.min(worst, inside(seat(cam, now, p))); was = Math.min(was, inside(seat(cam, old, p))); }
    }
    assert.ok(was < 0, 'the old box left it out, so this test can see the fault');
    assert.ok(worst > .02, `nearest ground ${worst.toFixed(3)} of the box from its edge`);
});

test('seen from the usual height the box is the one it always was', () => {
    for (const sun of SUNS) for (const halfH of [35, 62, 90]) for (let yaw = 0; yaw < 6.2; yaw += .7) {
        const at = { x: 12.3, z: 45.6 }, cam = camera(halfH, 33, yaw, 1.78, at.x, at.z);
        assert.deepEqual([...A.shadowCamera(M, at, halfH, SIZE, sun, cam).matrix], [...A.shadowCamera(M, at, halfH, SIZE, sun).matrix]);
    }
});

test('the box grows by 40 % at most, and never because the camera turns', () => {
    for (const halfH of [14, 22, 30, 60, 125]) for (const deg of [2, 5, 7, 10, 15]) {
        const at = { x: 0, z: 0 }, plain = A.shadowCamera(M, at, halfH, SIZE, SUNS[0]).worldTexel, sizes = new Set();
        for (let yaw = 0; yaw < 6.2; yaw += .2) sizes.add(+(A.shadowCamera(M, at, halfH, SIZE, SUNS[0], camera(halfH, deg, yaw, 1.78)).worldTexel / plain).toFixed(6));
        assert.equal(sizes.size, 1, `${halfH} ${deg}`); assert.ok([...sizes][0] <= 1.4 + 1e-9 && [...sizes][0] >= 1);
    }
});

test('the renderer hands its camera over', () => {
    assert.match(fs.readFileSync(path.join(root, 'js/engine/gamerenderer.js'), 'utf8'), /shadowCamera\(M\(\),this\.cameraTarget,this\._halfH,target\.size,this\.sunDir,this\._cam\)/);
});
