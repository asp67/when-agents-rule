// The analyzer's auto camera goes where the match's own went (js/camera-replay.js): the
// record is in wall-clock time, the replay in simulation steps.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const Cam = require('../js/camera-replay.js');

// A line as js/camera-log.js writes it: 80 steps a second at speed 4.
const line = (n, from, to, pts, more = {}) => Object.assign({ type: 'camera', n, at: from * 12.5, ms: (to - from) * 12.5, step: [from, to], speed: 4,
    shot: 'economy', cut: true, aspect: 16 / 9, path: pts }, more);
const at = (ms, x, more = []) => [ms, x, 0, 40, 0, 25, 0, ...more];
const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) <= d, a + ' is not ' + b);
const x = (cam, step) => { const i = cam.find(step); return i < 0 ? null : Cam.place(cam.shots[i], step)[0]; };

test('a shot goes the way it went, passes through its points and does not overshoot', () => {
    const cam = new Cam([line(1, 0, 320, [at(0, 0), at(1000, 10), at(2000, 40), at(3000, 40), at(4000, 40)])]);
    near(x(cam, 0), 0); near(x(cam, 80), 10); near(x(cam, 160), 40); near(x(cam, 319), 40);
    let was = -1;
    for (let s = 0; s < 320; s++) { const v = x(cam, s); assert.ok(v >= was - 1e-9 && v <= 40 + 1e-9); was = v; }
    assert.equal(cam.find(320), -1, 'nothing recorded after it');
});

test('a camera that stood still stands still until it moved, not on the way there all along', () => {
    // Points only while it moves: nothing between second 0 and second 9.
    const cam = new Cam([line(1, 0, 800, [at(0, 5), at(9000, 25), at(10000, 30)])]);
    near(x(cam, 600), 5); near(x(cam, 640), 5); assert.ok(x(cam, 700) > 5); near(x(cam, 720), 25);
});

test('a camera that looked up at a unit on a hill does so again (build 1580)', () => {
    const cam = new Cam([line(1, 0, 80, [[0, 0, 0, 4, 0, -8, 1], [1000, 0, 0, 4, 0, -8, 1]])]);
    near(cam.pose(40, 500, { perSec: 80 }).pitch, -8 * Math.PI / 180);
});

test('it turns the short way round', () => {
    const cam = new Cam([line(1, 0, 80, [[0, 0, 0, 40, 350, 25, 0], [1000, 0, 0, 40, 10, 25, 0]])]);
    near(Cam.place(cam.shots[0], 40)[3], 360, 1e-6);
});

test('a take written in several lines is one shot; a cut is one', () => {
    const cam = new Cam([line(1, 0, 80, [at(0, 0), at(1000, 10)]), line(2, 80, 160, [at(0, 10), at(1000, 20)], { cut: false }), line(3, 160, 240, [at(0, 200)])]);
    assert.equal(cam.shots.length, 2); assert.equal(cam.shots[0].to, 160);
    const cuts = [];
    for (let s = 0; s < 240; s++) if (cam.pose(s, s * 12.5, { perSec: 80 }).cut) cuts.push(s);
    assert.equal(cuts.length, 2); assert.equal(cuts[0], 0); near(cuts[1], 160, 2);
});

test('steered by hand is left to the director, and so is what nobody recorded', () => {
    const cam = new Cam([line(1, 0, 80, [at(0, 1)]), line(2, 80, 160, [at(0, 2)], { shot: 'hand', cut: false }), line(3, 160, 240, [at(0, 3)], { cut: false }), line(4, 400, 480, [at(0, 4)])]);
    assert.deepEqual([40, 120, 200, 300, 440].map(s => x(cam, s)), [1, null, 3, null, 4]);
    assert.equal(cam.shots.length, 3, 'after a hand it begins anew');
    assert.equal(Cam.from({ camera: [] }), null);
    assert.equal(Cam.from({ camera: [line(1, 0, 80, [at(0, 1)], { shot: 'hand' })] }), null);
});

test('lockstep: the time the world stood still for is no part of the way', () => {
    // 80 steps, 30 seconds of thinking at step 80, 80 steps. The camera drifted meanwhile.
    const pts = [at(0, 0), at(1000, 10)];
    for (let s = 2; s <= 31; s++) pts.push(at(s * 1000, 10 + s));
    pts.push(at(32000, 60));
    const l = line(1, 0, 160, pts, { ms: 32000 });
    const cam = Cam.from({ camera: [l], header: { lockstepSliceMs: 5000 }, inputs: [{ kind: 'batch', step: 80 }], markers: [] });
    near(x(cam, 0), 0); near(x(cam, 159.99), 60, 0.1);
    assert.ok(x(cam, 40) < 35 && x(cam, 120) > 25, 'one move across the pause');
    // A line that began and ended while the world stood still is not there at all.
    assert.equal(Cam.from({ camera: [line(1, 80, 80, [at(0, 1)], { ms: 9000 })], header: { lockstepSliceMs: 5000 }, inputs: [] }), null);
});

test('a paused match: the pause is left out where it was', () => {
    // Runs 2 s, is paused 20 s from there, runs 2 s.
    const l = line(1, 0, 320, [at(0, 0), at(1000, 10), at(2000, 20), at(23000, 30), at(24000, 40)], { at: 5000, ms: 24000, paused: 20000 });
    const cam = Cam.from({ camera: [l], markers: [{ type: 'match_event', kind: 'paused', at: 7000 }], inputs: [] });
    near(x(cam, 80), 10); near(x(cam, 160), 20, 0.01); near(x(cam, 240), 30, 0.01); near(x(cam, 319.9), 40, 0.1);
});

test('while the window was hidden nobody saw anything: the shot ends there, and the next begins with a cut', () => {
    // As in a match of 23 December 2026: 1.2 s of a shot, then almost four minutes without a picture.
    const cam = new Cam([line(1, 0, 18746, [at(0, 0), at(1024, 5)], { ms: 234339, frozen: 233149 }), line(2, 18746, 18826, [at(0, 9)], { cut: false }),
        line(3, 18826, 19296, [at(0, 1), at(2187, 2), at(4259, 3)], { ms: 5881, frozen: 5881 })]);
    assert.equal(cam.shots.length, 2); near(cam.shots[0].to, 95, 1);
    assert.deepEqual([50, 5000, 18800, 19000].map(s => cam.find(s)), [0, -1, 1, -1]);
    // A hitch of a second is none.
    near(new Cam([line(1, 0, 320, [at(0, 0)], { frozen: 1200 })]).shots[0].to, 320);
});

test('from build 1487 a point names its step, and that is what counts', () => {
    const cam = new Cam([line(1, 0, 400, [at(0, 0, [0]), at(1000, 10, [300]), at(2000, 20, [400])])]);
    near(x(cam, 300), 10); assert.ok(x(cam, 150) < 10);
});

test('the clock runs without corners, and a jump is a cut', () => {
    const cam = new Cam([line(1, 0, 8000, [at(0, 0), at(100000, 8000)])]);
    cam.shots[0].rows = [{ s: 0, v: [0, 0, 40, 0, 25, 0] }, { s: 8000, v: [8000, 0, 40, 0, 25, 0] }];
    cam.shots[0].m = [0, 1, 2, 3, 4, 5].map(j => j ? [0, 0] : [1, 1]);
    const steps = [];
    // 80 steps a second on a screen of 60: the world comes in ones and twos.
    for (let f = 0; f < 300; f++) steps.push(cam.pose(Math.floor(f * 80 / 60), f * 1000 / 60, { perSec: 80 }).x);
    for (let f = 100; f < 300; f++) near(steps[f] - steps[f - 1], 80 / 60, 0.08);
    near(steps[299], 299 * 80 / 60, 3);
    assert.equal(cam.pose(399, 5000, { perSec: 80 }).cut, false);
    assert.equal(cam.pose(6000, 5017, { perSec: 80 }).cut, true); near(cam.step, 6000);
    // Away for a while (a picked unit, the recorded picture): back with a cut.
    assert.equal(cam.pose(6010, 9000, { perSec: 80 }).cut, true);
    // Standing still, it settles on the step the world shows.
    for (let f = 0; f < 200; f++) cam.pose(6010, 9000 + f * 16, { perSec: 0 });
    near(cam.step, 6010, 0.01);
});

test('at the recorded pace every shot is there; played faster, none is a flicker', () => {
    const lines = Array.from({ length: 40 }, (_, i) => line(i + 1, i * 160, (i + 1) * 160, [at(0, i)]));   // 2 s each
    const run = perSec => {
        const cam = new Cam(lines), cuts = [];
        for (let f = 0; f * perSec / 60 < 6400 - perSec; f++) { const p = cam.pose(Math.floor(f * perSec / 60), f * 1000 / 60, { perSec }); if (p && p.cut) cuts.push(f * 1000 / 60); }
        return cuts;
    };
    assert.ok(run(80).length >= 39);
    const quick = run(640);
    assert.ok(quick.length >= 3);
    for (let i = 1; i < quick.length; i++) assert.ok(quick[i] - quick[i - 1] >= 1990);
});

test('a narrower picture steps back so that nothing is cut off at the sides, up to a point', () => {
    const cam = new Cam([line(1, 0, 80, [at(0, 0)])]);
    near(cam.pose(1, 0, { aspect: 16 / 9 }).halfH, 40); near(cam.pose(1, 16, { aspect: 2.4 }).halfH, 40);
    near(cam.pose(1, 32, { aspect: 4 / 3 }).halfH, 40 * 4 / 3, 1e-6); near(cam.pose(1, 48, { aspect: 0.5 }).halfH, 60);
});

test('a file with nonsense in it neither breaks the camera nor moves it out of the world', () => {
    const cam = new Cam([null, {}, { step: 'x' }, line(1, 0, 80, [null, ['a'], [0, NaN, 0, 40, 0, 25, 0]]), line(2, 80, 40, [at(0, 1)]),
        line(3, 100, 180, [at(0, 7), [1000, 9, 0, 40, 0, 9999, 9999]], { shot: 'constructor', subject: { x: 'a' }, second: 5, speed: -3, aspect: 'wide' })]);
    assert.equal(cam.shots.length, 1);
    const p = cam.pose(179, 0, { aspect: 1 });
    assert.ok(Object.values(p).every(v => typeof v !== 'number' || Number.isFinite(v))); assert.ok(p.pitch <= 1.5 && p.lookY <= 60);
});

test('a shot that looked past its subject at the sky is sharp on the ground below, and no close-up is taken for one', () => {
    const low = (ms, y, half) => [ms, 0, 0, half, 0, 6, y];
    const Director = { SHOTS: { economy: {}, contact: { track: true, focus: 0.8 }, closeup: { track: true, focus: 1 } } };
    globalThis.Director = class { static get SHOTS() { return Director.SHOTS; } };
    try {
        const cam = new Cam([line(1, 0, 80, [low(0, 22.5, 45)]), line(2, 80, 160, [low(0, 13.5, 30)], { shot: 'contact' }), line(3, 160, 240, [low(0, 1.9, 5)], { shot: 'closeup' }), line(4, 240, 320, [at(0, 0)])]);
        const p = cam.pose(1, 0); near(p.lookY, 22.5); assert.deepEqual([p.focus.y, p.focus.amount], [1, 0]);
        const q = cam.pose(90, 3000); assert.deepEqual([q.focus.y, q.focus.amount], [1, 0.8]);
        const c = cam.pose(170, 6000); assert.deepEqual([c.focus.y, c.focus.amount], [1.9, 1]);
        assert.equal(cam.pose(250, 9000).focus, null, 'from above, as before');
    } finally { delete globalThis.Director; }
});

test('it is wired in: the pose goes on without easing, the pick on stage goes first, the page loads it', () => {
    const ui = read('js/ui.js'), gr = read('js/engine/gamerenderer.js'), html = read('index.html');
    assert.match(ui, /RecordedCamera\.from\(a\)/); assert.match(ui, /rs\.camera && !\(this\._anPicked && this\._anPicked\.ent\)/);
    assert.match(gr, /if \(shot\.cut \|\| shot\.exact\)/);
    assert.ok(html.indexOf('js/camera-replay.js') > 0 && html.indexOf('js/camera-replay.js') < html.indexOf('js/ui.js'));
    assert.match(read('js/director.js'), /static get SHOTS\(\) \{ return DIR_SHOTS; \}/);
});
