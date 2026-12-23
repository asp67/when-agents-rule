const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// The order of a drawn frame (b1315): the world moves, then it is drawn, and a camera
// that follows a unit follows it where it is drawn.

const root = path.join(__dirname, '..');
function context() {
    const scope = { console, window: {}, localStorage: { getItem: () => null, setItem() {} },
        TexGen: { TERRAIN_WORLD: 1000, TERRAIN_LAND: 417, TERRAIN_SEED: 12345 },
        document: { createElement: () => ({ getContext: () => ({}) }) }, requestAnimationFrame: () => {} };
    vm.createContext(scope);
    for (const f of ['simulation/rng', 'simulation/math', 'simulation/island', 'engine/math3d', 'engine/mesh', 'engine/texgen',
        'engine/sky', 'engine/atmosphere', 'engine/units', 'engine/buildings', 'engine/perf', 'engine/gamerenderer']) {
        vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), scope);
        Object.assign(scope, scope.window);
    }
    return scope;
}

test('a frame moves the world before it draws, on the same time stamp', () => {
    const s = context(), r = Object.create(s.EngineRenderer.prototype), calls = [];
    r.renderFrame = t => calls.push(['draw', t]);
    r.game = { frameStep: t => calls.push(['world', t]), sound: { update() {} } };
    r.animate(1234.5);
    assert.deepEqual(calls, [['world', 1234.5], ['draw', 1234.5]]);
    // Nothing to see (another screen, or the benchmark holding the loop): the world still moves.
    calls.length = 0; r.holdFrames = true;
    r.animate(1251);
    assert.deepEqual(calls, [['world', 1251]]);
});

test('the game loop leaves the world to a renderer that moves it, and drives it otherwise', () => {
    const src = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8').replace(/\r\n/g, '\n');
    const cut = name => {
        const at = src.indexOf('\n    ' + name + '('), end = src.indexOf('\n    }\n', at);
        assert.ok(at > 0 && end > at, name);
        return src.slice(at, end + 7);
    };
    const scope = { requestAnimationFrame() {}, setTimeout: f => scope.later.push(f), later: [] };
    vm.createContext(scope);
    vm.runInContext('this.G = class {' + cut('gameLoop') + cut('frameStep') + '};', scope);
    const game = new scope.G();
    let ticks = [];
    Object.assign(game, { gameStarted: true, initBackgroundDriver() {}, tick: t => ticks.push(t), renderer: { movesWorld: true } });
    game.gameLoop(10); game.frameStep(10);
    assert.deepEqual(ticks, [10], 'once a frame, from the renderer');
    // The realms' stand-ins answer every property with a function: not a renderer that moves.
    ticks = []; game.renderer = { movesWorld: () => {} }; game.gameLoop(20);
    assert.deepEqual(ticks, [20], 'a stand-in renderer: the loop ticks');
    ticks = []; game.gameStarted = false; game.frameStep(30);
    assert.deepEqual(ticks, []);
    // A rule that throws is reported later and does not stop the frame being drawn.
    game.gameStarted = true; game.tick = () => { throw new Error('a rule'); };
    assert.doesNotThrow(() => game.frameStep(40));
    assert.throws(() => scope.later.pop()(), /a rule/);
});

test('a close-up keeps a walking unit at one distance however uneven the frames', () => {
    const s = context(), r = Object.create(s.EngineRenderer.prototype);
    Object.assign(r, { cameraTarget: { x: 0, z: 0 }, _halfH: 3.6, _yaw: 0, _pitch: 0.17, _lookY: 1 });
    const frames = [18, 38, 3, 18, 38, 3, 18, 36, 20, 3], speed = 12, behind = [];
    let x = 0;
    for (let n = 0; n < 600; n++) {
        const dt = frames[n % frames.length] / 1000;
        x += speed * dt;
        r.applyPose({ x, z: 0, yaw: 0, pitch: 0.17, halfH: 3.6, lookY: 1, closeup: true }, dt);
        if (n >= 400) behind.push(x - r.cameraTarget.x);
    }
    assert.ok(Math.max(...behind) - Math.min(...behind) < 1e-6, 'the distance does not change from frame to frame');
    assert.ok(Math.abs(behind[0] - speed / 9.2) < 1e-6);
});

test('a following shot aims where its units are drawn, between the last two steps', () => {
    const s = context(), r = Object.create(s.EngineRenderer.prototype);
    const a = { x: 0, z: 0, health: 10 }, b = { x: 4, z: 0, health: 10 }, gone = { x: 99, z: 99, health: 0 };
    r.units = [a, b, gone];
    r.beginSimStep();
    a.x = 1; b.x = 5;
    const shot = { x: 3, z: 0, follows: { kind: 'units', units: [a, b, gone] } };
    const aimed = r._aimAtDrawn(shot, 0.25);
    assert.deepEqual([aimed.x, aimed.z], [2.25, 0], 'three quarters of a step behind, as they are drawn');
    assert.equal(shot.x, 3, "the director's own shot is untouched");
    assert.equal(r._aimAtDrawn({ x: 3, z: 0, follows: { kind: 'ent', ent: a } }, 0.25).x, 2.25);
    a.x = 50;                       // a jump, not a walk: drawn where it landed
    assert.equal(r._aimAtDrawn({ x: 50, z: 0, follows: { kind: 'ent', ent: a } }, 0.25).x, 50);
});
