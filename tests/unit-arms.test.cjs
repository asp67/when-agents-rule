// Arms with an elbow, and a rider who leans (build 1502). asp67, 25 Dec 2026: "the elbow joint only
// works in one plane", and the shoulder turns out as little as it can, because that is where a
// blow has its force.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const scope = { window: {}, console }; vm.createContext(scope);
for (const f of ['simulation/rng', 'simulation/math', 'engine/math3d', 'engine/mesh', 'engine/units']) { vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8'), scope); Object.assign(scope, scope.window); }
const U = scope.EngineUnits, M = scope.M3D;
const at = (m, q) => [0, 1, 2].map(i => m[i] * q[0] + m[4 + i] * q[1] + m[8 + i] * q[2] + m[12 + i]);
const minus = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0), len = a => Math.hypot(...a);
const FOOT = { shoulder: [.34, 1.22, 0], elbow: [.34, 1.0, 0], hand: [.37, .77, .045] }, RIDER = { shoulder: [.25, 1.66, 0], elbow: [.34, 1.46, .06], hand: [.42, 1.31, .14] };
const CYCLE = Array.from({ length: 40 }, (_, i) => i / 40);

test('upper arm and forearm stay joined at the elbow, and keep their length, whatever a unit does', () => {
    const jobs = [['worker', 'harvest', {}], ['infantry', 'attack', {}], ['infantry', 'attack', { shield: true }], ['infantry', 'attack', { spear: true, shield: true }], ['infantry', 'attack', { twohand: true }],
        ['ranged', 'attack', { sling: true }], ['ranged', 'shoot', {}], ['ranged', 'shoot', { longbow: true }], ['ranged', 'shoot', { crossbow: true }], ['priest', 'channel', {}], ['infantry', 'idle', {}], ['cavalry', 'attack', {}], ['cavalry', 'attack', { cart: true }]];
    for (const [type, anim, o] of jobs) for (const strike of CYCLE) {
        const { mats } = U.pose(type, anim, strike * 2, 0, { ...o, strike }), J = type === 'cavalry' ? RIDER : FOOT;
        if (o.cart) continue;
        for (const [k, s] of [['R', 1], ['L', -1]]) {
            const e = [s * J.elbow[0], J.elbow[1], J.elbow[2]], a = at(mats['arm' + k], e), b = at(mats['fore' + k], e);
            assert.ok(len(minus(a, b)) < 1e-4, `${type} ${anim} ${JSON.stringify(o)} ${k} at ${strike}`);
            for (const m of [mats['arm' + k], mats['fore' + k]]) for (const c of [0, 4, 8]) assert.ok(Math.abs(Math.hypot(m[c], m[c + 1], m[c + 2]) - 1) < 1e-4, 'turned, never stretched');
        }
    }
});

test('blows and work go in one plane, close to the body: the elbow does not stick out to the side', () => {
    // How far the upper arm points outward, seen from above the direction the unit faces.
    const out = (mats, J) => { const d = minus(at(mats.armR, J.elbow), at(mats.armR, J.shoulder)); return Math.asin(d[0] / len(d)) * 180 / Math.PI; };
    for (const [type, anim, o, most] of [['worker', 'harvest', {}, 5], ['infantry', 'attack', { shield: true }, 6], ['infantry', 'attack', { spear: true, shield: true }, 6]])
        for (const strike of CYCLE) { const a = out(U.pose(type, anim, strike * 1.2, 0, { ...o, strike }).mats, FOOT); assert.ok(a > -8 && a < most, `${type} ${anim} at ${strike}: ${a.toFixed(1)} degrees`); }
    // On horseback the upper arm is made at an angle that clears the horse; it opens little further.
    const made = Math.asin((RIDER.elbow[0] - RIDER.shoulder[0]) / len(minus(RIDER.elbow, RIDER.shoulder))) * 180 / Math.PI;
    for (const strike of CYCLE) { const a = out(U.pose('cavalry', 'attack', 0, 0, { strike }).mats, RIDER); assert.ok(a < Math.max(made, 24), `a lance at ${strike}: ${a.toFixed(1)} degrees`); }
});

test('the bow is drawn by the elbow going back, not by the hand', () => {
    const p = s => U.pose('ranged', 'shoot', 0, 0, { strike: s }).mats, elbow = s => at(p(s).foreR, FOOT.elbow), hand = s => at(p(s).foreR, FOOT.hand);
    assert.ok(elbow(.52)[2] - elbow(.9)[2] > .2, 'the elbow travels back: ' + (elbow(.52)[2] - elbow(.9)[2]).toFixed(2));
    // At full draw the forearm lies along the arrow, the elbow behind the hand and no lower.
    const h = hand(.9), e = elbow(.9), back = minus(h, e);
    assert.ok(back[2] / len(back) > .9 && e[1] >= h[1], 'forearm: ' + back.map(v => v.toFixed(2)));
});

const horse = (scene, i) => { const c = i / 48, base = { still: false, ride: { weight: 1, turn: 0, speed: scene.v }, going: scene.v, gait: scene.gait, horsePhase: c, stride: i * .2, charge: scene.charge || 0 }; return U.pose('cavalry', scene.anim || 'walk', c * 2, 0, { ...base, strike: scene.anim ? c : null }); };
const SCENES = [{ gait: 0, v: 3 }, { gait: 1, v: 6 }, { gait: 2, v: 10 }, { gait: 3, v: 14 }, { gait: 3, v: 14, charge: 1 }, { gait: 0, v: 0, anim: 'attack' }];

test('the spear of a rider never goes through his leg', () => {
    const apart = (a, b, c, d) => { let m = 9; for (let i = 0; i <= 30; i++) { const x = a.map((v, k) => v + (b[k] - v) * i / 30), e = minus(d, c), t = Math.max(0, Math.min(1, dot(minus(x, c), e) / dot(e, e))); m = Math.min(m, len(x.map((v, k) => v - c[k] - e[k] * t))); } return m; };
    for (const unit of ['scout_cavalry', 'cavalry', 'heavy_cavalry']) {
        const parts = U.parts('cavalry', { civ: 'greek', unit }), leg = parts.filter(p => /^(thigh|calf|shin)R$/.test(p.riderLimb || '')), pole = parts.filter(p => p.attachment && p.kind === 'cylinder' && p.args[2] > .4);
        assert.ok(leg.length >= 2 && pole.length);
        for (const scene of SCENES) for (let i = 0; i < 48; i++) {
            const { mats } = horse(scene, i);
            for (const q of pole) { const m = M.multiply(mats[q.bone], q.m), h = q.args[2] / 2, a = at(m, [0, -h, 0]), b = at(m, [0, h, 0]);
                for (const l of leg) { const gap = apart(a, b, l.jointStart, l.jointEnd) - Math.max(l.args[0], l.args[1]) - q.args[1]; assert.ok(gap > .005, `${unit} ${JSON.stringify(scene)} ${i}: ${gap.toFixed(3)}`); } }
        }
    }
});

test('both reins end in the fist, and none of their links hangs in the air behind the neck', () => {
    const parts = U.parts('cavalry', { civ: 'greek', unit: 'cavalry' }), links = parts.filter(p => p.kind === 'cylinder' && p.tex === 'hairBlack' && p.args[0] === .009);
    assert.ok(links.length >= 8);
    const end = (p, top, mats) => { const v = [0, (top ? 1 : -1) * p.args[2] / 2, 0], { positions } = scope.EngineMesh.cylinder(...p.args), k = positions.findIndex((y, i) => i % 3 === 1 && (y > 0) === top); return at(M.multiply(mats[p.vertexBones ? p.vertexBones[(k - 1) / 3] : p.bone] || M.identity(), p.m), v); };
    for (const scene of SCENES) for (let i = 0; i < 48; i += 3) {
        const { mats } = horse(scene, i), fist = at(mats.foreL, [-.29, 1.40, .25]);
        const ends = links.flatMap(p => [end(p, false, mats), end(p, true, mats)]);
        assert.equal(ends.filter(e => len(minus(e, fist)) < .03).length, 2, 'two reins, one fist');
        // Every other end is where another link begins, but for the two at the bit.
        const loose = ends.filter((e, n) => len(minus(e, fist)) >= .03 && !ends.some((f, m) => m !== n && len(minus(e, f)) < 1e-3));
        assert.equal(loose.length, 2, 'only the bit ends stand alone: ' + loose.length);
    }
});

test('the golden clasps of a cape sit on the tunic: half in the cloth, never beside it', () => {
    for (const [type, unit, rx, rz, y] of [['infantry', 'champion', .266, .207, 1.255], ['cavalry', 'heavy_cavalry', .187, .187, 1.66]]) {
        const clasps = U.parts(type, { civ: 'greek', unit }).filter(p => p.tex === 'bronze' && p.kind === 'sphere' && Math.abs(p.m[13] - y) < .02 && p.m[14] > .08);
        assert.equal(clasps.length, 2, unit);
        for (const c of clasps) assert.ok(Math.abs(Math.hypot(c.m[12] / rx, c.m[14] / rz) - 1) < .02, unit);
    }
});

test('bones are packed as the three rows the shader reads, a cape as its eight numbers', () => {
    const m = M.multiply(M.translation(1, 2, 3), M.rotationX(.4)), cape = Float32Array.from({ length: 16 }, (_, i) => i + 1);
    const out = U.packBones(new Float32Array(U.BONE_FLOATS * 4), ['armR', null, 'cape'], { armR: m, cape });
    const slot = k => Array.from(out.slice(k * 12, k * 12 + 12));
    for (const k of [0, 2]) assert.deepEqual(slot(k), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], 'nothing moves it');
    assert.deepEqual(slot(1), [0, 1, 2].flatMap(r => [m[r], m[4 + r], m[8 + r], m[12 + r]]));
    assert.deepEqual(slot(3).slice(0, 8), [1, 2, 3, 4, 5, 6, 7, 8]);
});
