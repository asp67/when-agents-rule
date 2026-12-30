// Build 1580 (asp67, 30 December 2026: "Fix both"). A close shot of somebody at work is filmed from where it
// began: the camera stands and turns after him. It went up and down with the ground under his feet, and the
// snow, the dust and the fireflies fell around him and not before the camera.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const scope = { window: {}, console, performance: { now: () => 1000 }, location: { search: '' } }; scope.window.window = scope.window; vm.createContext(scope);
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js']) vm.runInContext(read(f), scope);
for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'fx']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
scope.window.GLCore = {};
vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/gamerenderer.js'), scope);
vm.runInContext(read('js/director.js'), scope);
const R = vm.runInContext('window.EngineRenderer', scope), Director = vm.runInContext('Director', scope), Fx = scope.window.EngineFx;

// Hills of up to seven units, 40 to 60 units from top to foot.
const land = { ceiling: 7, at: (x, z) => 3.5 + 3.5 * Math.sin(x / 16) * Math.cos(z / 19) };
const renderer = (hills = land) => Object.assign(Object.create(R.prototype), { cameraTarget: { x: 0, z: 0 }, terrain: { size: 800 }, _aspect: () => 1.6,
    _land: hills, _lookY: 0, _yaw: 0, _pitch: .4, _halfH: 20 });

test('a standing camera keeps its place and its height, whatever ground its subject walks over', () => {
    let up = 0, down = 0;
    for (let n = 0; n < 48; n++) {
        const r = renderer(), x0 = -180 + n * 7.3, z0 = 90 - n * 5.1, yaw = n * .8, way = yaw + Math.PI + (n % 5 - 2) * .5;   // away from the camera, more or less
        const pose = { x: x0, z: z0, yaw, halfH: 3.6, lookY: 1, tilt: n % 2 ? .12 : null };
        const eye = Director.prototype.closeupEye.call({ game: { renderer: r } }, pose);
        assert.ok(Math.abs(eye[1] - land.at(x0, z0) - 1 - Math.sin(pose.tilt || .17) * 3.6 / Math.tan(Math.PI / 18)) < 1e-9, 'as high over the subject as the shot asks for when it begins');
        if (eye[1] < land.at(eye[0], eye[2]) + 1.5) continue;   // a hill where the camera would stand: the renderer lifts it out of the ground
        let first = null;
        for (let d = 0; d <= 40; d += 1) {
            const x = x0 + Math.sin(way) * d, z = z0 + Math.cos(way) * d;
            r.applyPose({ x, z, halfH: 3.6, yaw, pitch: .17, lookY: 1, closeup: true, exact: true, eye, cut: !d }, 1 / 60);
            const c = r._computeCam();
            // The picture's middle is the subject's chest: the line from the eye along the view passes through it.
            const v = [x - c.eye[0], land.at(x, z) + 1 - c.eye[1], z - c.eye[2]], l = Math.hypot(...v);
            assert.ok(v.every((q, i) => Math.abs(q / l - c.dir[i]) < 2e-3), 'it looks at him');
            if (c.dir[1] > .005) up++; else if (c.dir[1] < -.005) down++;
            first = first || [...c.eye];
            // Where a crest right before the camera would hide him it still looks over it.
            const crest = [4, 8, 12, 16, 20].some(t => t < l && land.at(c.eye[0] + v[0] / l * t, c.eye[2] + v[2] / l * t) > eye[1] + v[1] / l * t - .6);
            if (!crest) assert.ok(c.eye.every((q, i) => Math.abs(q - eye[i]) < .02), `shot ${n}, ${d} on: ${c.eye.map(q => q.toFixed(2))} and not ${eye.map(q => q.toFixed(2))}`);
        }
    }
    assert.ok(up > 20 && down > 200, 'some of them were looked up at, most down: ' + up + ', ' + down);
});

test('on level ground nothing changed', () => {
    const r = renderer(null), pose = { x: 10, z: 20, yaw: .6, halfH: 3.6, lookY: 1 };
    const eye = Director.prototype.closeupEye.call({ game: { renderer: {} } }, pose), dist = 3.6 / Math.tan(Math.PI / 18);
    assert.ok(Math.abs(eye[1] - 1 - Math.sin(.17) * dist) < 1e-9);
    r.applyPose({ ...pose, pitch: .17, eye, cut: true, closeup: true }, 1 / 60);
    assert.ok(Math.abs(r._pitch - .17) < 1e-9 && Math.abs(r._halfH - 3.6) < 1e-9 && Math.abs(r._yaw - .6) < 1e-9);
});

// A camera 5 units over level ground that looks along +z at somebody `away` units off.
const view = (away, high = 5) => { const l = Math.hypot(away, high - 1); return { eye: [0, high, 0], dir: [0, (1 - high) / l, away / l], tanHalf: Math.tan(Math.PI / 18), aspect: 16 / 9 }; };
const fall = (theme, cam, target) => {
    const P = new Fx.Particles(1400), at = [], emit = P.emit.bind(P);
    P.emit = o => { at.push([o.x + (o.vx || 0) * o.life / 2, o.z + (o.vz || 0) * o.life / 2]); return emit(o); };
    for (let i = 0; i < 300; i++) { Fx.ambientWeather(P, target, 20, .1, { theme, night: .9, level: 2, before: cam && Fx.weatherView(cam, target, null) }); P.clear(); }
    return at;
};
test('the weather falls before a standing camera when its subject has walked away', () => {
    for (const theme of ['winter', 'desert', 'summer']) {
        const near = away => { const at = fall(theme, view(away), { x: 0, z: away }); return at.filter(([x, z]) => z > 2 && z < 65 && Math.abs(x) < 26).length / at.length; };
        assert.ok(near(100) > .9 && near(250) > .9, theme + ': ' + near(100));
        const old = fall(theme, null, { x: 0, z: 250 });
        assert.equal(old.filter(([, z]) => z < 65).length, 0, 'which is where none of it fell before');
        assert.ok(Math.abs(fall(theme, view(100), { x: 0, z: 100 }).length - old.length) <= 1, 'as much of it as before');
    }
});
test('a subject close by and a view from above keep the weather they had', () => {
    assert.equal(Fx.weatherView(view(20), { x: 0, z: 20 }, null), null);
    for (const high of [31, 60, 200]) assert.equal(Fx.weatherView(view(high * 2, high), { x: 0, z: high * 2 }, null), null);
    assert.equal(Fx.weatherView(null, { x: 0, z: 0 }, null), null);
    // The height counts from the ground under the camera.
    assert.equal(Fx.weatherView(view(100, 40), { x: 0, z: 100 }, null), null);
    assert.equal(Fx.weatherView(view(100, 40), { x: 0, z: 100 }, { at: () => 34 }).share, 1);
    // It goes over from one to the other without a step.
    let last = 0;
    for (let away = 20; away <= 80; away++) { const v = Fx.weatherView(view(away), { x: 0, z: away }, null), s = v ? v.share : 0; assert.ok(s >= last && s - last < .05); last = s; }
    assert.equal(last, 1);
});
