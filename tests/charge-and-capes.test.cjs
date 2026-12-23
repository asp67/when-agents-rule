// Run and gallop on the attack, soft capes, a shield for each people, two hands on the
// samurai's sword, a jaguar warrior who looks like one, an arrow on the string (build 1482).
// All of it is what the picture shows: the rules move and strike as they always did.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', ...['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'gamerenderer'].map(n => 'js/engine/' + n + '.js')]) {
    vm.runInContext(read(f), scope); Object.assign(scope, scope.window);
}
const U = scope.EngineUnits, M = scope.M3D, Mesh = scope.EngineMesh, R = scope.EngineRenderer, A = scope.EngineAtmosphere;
const at = (m, p) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
const CIVS = ['greek', 'egyptian', 'persian', 'yamato', 'roman', 'viking', 'maya'];
// The lowest point of these parts in this pose, above the ground.
const lowest = (parts, pose, spin = M.identity()) => {
    let low = Infinity;
    for (const p of parts) {
        const v = (p.mesh || Mesh[p.kind](...p.args)).positions, still = M.identity();
        for (let i = 0; i < v.length; i += 3) low = Math.min(low, at(M.multiply(spin, M.multiply(pose.mats[p.vertexBones ? p.vertexBones[i / 3] : p.bone] || still, p.m)), [v[i], v[i + 1], v[i + 2]])[1] + pose.bob);
    }
    return low;
};
const near = (a, b, e = 1e-5) => a.every((v, i) => Math.abs(v - b[i]) < e);

// ---- the charge ----------------------------------------------------------------------
const gait = (unit, foe, o = {}, engine = 'infantry') => {
    const r = Object.create(R.prototype), ue = { type: engine, phase: 0.4, stride: 0 };
    const u = { x: 0, z: 0, isMoving: true, isAttacking: true, attackTarget: foe && { health: 5, unitType: 'militia', z: 0, ...foe }, ...unit };
    for (let i = 0; i < (o.frames || 60); i++) { ue.stride += 0.1; r._unitGait(u, ue, { moved: 0.1, dir: 0, dt: 1 / 60, calm: !!o.calm, tSec: i / 60, now: i * 16 }); }
    return ue;
};
test('only a fighter who closes in on a living enemy breaks into a run', () => {
    const C = R.CHARGE, man = { type: 'champion', range: 1 };
    assert.ok(gait(man, { x: C.unit - 1 }).charge > 0.98, 'near his man');
    assert.equal(gait(man, { x: C.unit + 1 }).charge, 0, 'not from afar');
    assert.ok(gait(man, { x: C.building - 1, unitType: undefined, type: 'barracks' }).charge > 0.98, 'a building is large: from farther off');
    assert.ok(gait({ type: 'heavy_cavalry', range: 1.5 }, { x: 6 }, {}, 'cavalry').charge > 0.98);
    for (const [name, ue] of Object.entries({ 'on the march': gait({ ...man, isAttacking: false }, { x: 6 }), 'standing': gait({ ...man, isMoving: false }, { x: 6 }),
        'the enemy is dead': gait(man, { x: 6, health: 0 }), 'no enemy': gait(man, null), 'an archer': gait({ type: 'archer', range: 12 }, { x: 6 }, {}, 'ranged'),
        'a slinger on horseback': gait({ type: 'cavalry', range: 8 }, { x: 6 }, {}, 'cavalry'), 'an engineer': gait({ type: 'engineer', range: 1 }, { x: 6 }),
        'a still picture, or reduced motion': gait(man, { x: 6 }, { calm: true }) })) assert.equal(ue.charge, 0, name);
});

test('the second picture of a frame does not run the legs or the cloth on', () => {
    const r = Object.create(R.prototype), ue = { type: 'infantry', phase: 0, stride: 0.1 }, u = { type: 'champion', x: 0, z: 0, isMoving: true, isAttacking: true, attackTarget: { x: 5, z: 0, health: 1, unitType: 'x' } };
    const o = { moved: 0.1, dir: 0, dt: 1 / 60, tSec: 1, now: 77 };
    r._unitGait(u, ue, o);
    const once = [ue.charge, ue.beat, ue.gallopPhase, ue.cape.tilt, ue.cape.phase];
    r._unitGait(u, ue, o);
    assert.deepEqual([ue.charge, ue.beat, ue.gallopPhase, ue.cape.tilt, ue.cape.phase], once);
});

test('a walk becomes a run without a jump, and no foot goes into the ground', () => {
    const parts = U.parts('infantry', { civ: 'greek', unit: 'champion' }), feet = parts.filter(p => /^(shin|leg)/.test(p.bone || ''));
    assert.ok(feet.length >= 4);
    for (let i = 0; i < 24; i++) {
        const beat = i / 24 * 2 * Math.PI, pose = charge => U.pose('infantry', 'walk', 1, 0, { stride: 1, stepWeight: 1, beat, charge, shield: true });
        assert.ok(near([pose(0).bob, ...pose(0).mats.legL], [pose(0.0011).bob, ...pose(0.0011).mats.legL], 0.01), 'the run grows out of the walk');
        const low = lowest(feet, pose(1));
        assert.ok(low > -0.045 && low < 0.17, `beat ${i}: ${low.toFixed(3)}`);
    }
    // The weapon is up: the hand that holds it is above the shoulder's height, all the way.
    for (const beat of [0, 1, 2, 3, 4, 5, 6]) assert.ok(at(U.pose('infantry', 'walk', 1, 0, { beat, charge: 1, shield: true }).mats.armR, [.37, .77, .045])[1] > 1.35);
});

test('a gallop: four hooves one after the other, a moment with none on the ground, never one below it', () => {
    const parts = U.parts('cavalry', { civ: 'roman', unit: 'heavy_cavalry' }), hooves = parts.filter(p => /^hoof|^(fore|hind)leg/.test(p.horse || ''));
    assert.ok(hooves.length >= 4);
    const down = {}; let flying = 0;
    for (let i = 0; i < 48; i++) {
        const pose = U.pose('cavalry', 'walk', 0, 0, { stride: 1, ride: { weight: 1, turn: 0, speed: 12 }, trotPhase: i / 48, gallopPhase: i / 48, charge: 1 });
        const spin = M.rotateAround(M.rotationX(pose.pitch), 0, U.ROCK_Y, 0), low = lowest(hooves, pose, spin);
        assert.ok(low > -0.03, `at ${i}/48: ${low.toFixed(3)}`);
        let on = 0;
        for (const id of ['FL', 'FR', 'BL', 'BR']) {
            // the ankle's height over the ground at this moment
            const z = id[0] === 'F' ? .52 : -.52, h = at(M.multiply(spin, pose.mats['foot' + id]), [0, 0.0, z])[1] + pose.bob;
            if (h < 0.03) { on++; down[id] = down[id] ?? i; }
        }
        if (!on) flying++;
    }
    assert.equal(Object.keys(down).length, 4, 'each comes down');
    assert.ok(flying >= 2, 'and there is a leap: ' + flying);
    const G = U.GALLOP.start;
    assert.ok(G.BL < G.BR && G.BR < G.FL && G.FL < G.FR, 'hind feet, then fore feet');
});

test('the lances come down', () => {
    const lance = U.parts('cavalry', { civ: 'greek', unit: 'heavy_cavalry' }).find(p => p.attachment), ride = { weight: 1, turn: 0, speed: 10 };
    const lean = charge => { const f = M.multiply(U.pose('cavalry', 'walk', 0, 0, { stride: 1, ride, trotPhase: .3, gallopPhase: .3, charge }).mats[lance.bone], lance.gripFrame), a = at(f, [0, 0, 0]), b = at(f, [0, 1, 0]); return Math.atan2(b[2] - a[2], b[1] - a[1]); };
    assert.ok(lean(0) < 1.0 && lean(1) > 1.35 && lean(1) < 1.75, `${lean(0).toFixed(2)} from upright on the march, ${lean(1).toFixed(2)} on the attack`);
});

// ---- the capes -------------------------------------------------------------------------
test('a cape hangs where it was cut, from the shoulders to the hem', () => {
    for (const [type, unit] of [['infantry', 'champion'], ['ranged', 'elite_archer'], ['priest', 'priest'], ['cavalry', 'heavy_cavalry']]) for (const civ of ['greek', 'roman', 'persian']) {
        const cloth = U.parts(type, { civ, unit }).filter(p => p.cloth), C = U.CAPES[type];
        assert.equal(cloth.length, 1, civ + ' ' + unit + ': one piece of cloth');
        for (const k of ['y', 'z', 'length']) assert.ok(Math.abs(cloth[0].cloth[k] - C[k]) < 1e-6, `${civ} ${unit} ${k}: cut ${cloth[0].cloth[k]}, hung ${C[k]}`);
        const { hang } = Mesh[cloth[0].kind](...cloth[0].args);
        assert.ok(Math.min(...hang) === 0 && Math.max(...hang) === 1);
    }
});

test('the cloth streams when they hurry, swings through when they stop, and comes to rest', () => {
    const settle = (ue, speed, seconds, o = {}) => { let most = -9; for (let i = 0; i < seconds * 60; i++) { U.capeMotion(ue, { speed, turn: 0, bounce: 0, t: 0, ...o }, 1 / 60); most = Math.max(most, ue.cape.tilt); } return most; };
    const ue = { phase: 0 };
    settle(ue, 0, 4); const rest = ue.cape.tilt;
    settle(ue, 9, 3); const fast = ue.cape.tilt;
    assert.ok(rest < 0.2 && fast > 0.5, `${rest.toFixed(2)} at rest, ${fast.toFixed(2)} in a hurry`);
    settle(ue, 0, 5);
    assert.ok(Math.abs(ue.cape.tilt - rest) < 0.02, 'and back');
    // A slow frame, or a paused one, does not throw it about.
    const slow = { phase: 0 }; for (let i = 0; i < 40; i++) { U.capeMotion(slow, { speed: 9, turn: 3, bounce: 7, t: 0 }, 0.5); assert.ok(Math.abs(slow.cape.tilt) < 2 && Math.abs(slow.cape.curl) < 2 && Math.abs(slow.cape.side) < 1); }
    const held = { ...slow.cape }; U.capeMotion(slow, { speed: 0, turn: 0, bounce: 0, t: 0 }, 0); assert.deepEqual({ ...slow.cape }, held);
});

test('the bones and the cape fit into the smallest graphics card WebGL allows', () => {
    // WebGL 1 promises 128 vectors in a vertex shader; a mat4 is four. Counted from the source,
    // with what the rolling ground adds. A card with no more than that would otherwise show nothing.
    const cost = { float: 1, vec2: 1, vec3: 1, vec4: 1, mat3: 3, mat4: 4, sampler2D: 0 };
    for (const [name, text] of Object.entries({ vertex: A.vertex, shadow: A.shadowVertex })) {
        let vectors = 0;
        for (const [, type, names] of text.replace(/\/\/[^\n]*/g, '').matchAll(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+([^;]+);/g))
            for (const n of names.split(',')) { assert.ok(type in cost, type); vectors += cost[type] * Number(n.match(/\[(\d+)\]/)?.[1] || 1); }
        assert.ok(vectors > 80 && vectors <= 122, `${name}: ${vectors} of 128`);
    }
});

// ---- the units ---------------------------------------------------------------------------
test('every people carries a shield of its own, held by the left arm; Rome keeps its scutum', () => {
    const shape = civ => U.parts('infantry', { civ, unit: 'warrior' }).filter(p => p.bone === 'armL').map(p => [p.kind, p.args.map(a => JSON.stringify(a)).join(), p.tex, Array.from(p.m).map(v => v.toFixed(2))].join('|')).join('\n');
    assert.equal(new Set(CIVS.map(shape)).size, CIVS.length, 'no two alike');
    // The owner's colour is on each of them.
    for (const civ of CIVS) assert.ok(U.parts('infantry', { civ, unit: 'warrior' }).some(p => p.bone === 'armL' && p.team), civ);
});

test('a samurai has both hands on the sword, at rest, over his head and on the charge', () => {
    const parts = U.parts('infantry', { civ: 'yamato', unit: 'samurai' }), blade = parts.find(p => p.attachment === 'sword');
    assert.ok(R.SHIELDLESS.has('samurai'));
    const palms = pose => [at(pose.mats.armL, [-.37, .77, .045]), at(pose.mats.armR, [.37, .77, .045])];
    let high = 0;
    for (const [anim, o] of [['idle', {}], ...[0, .1, .3, .5, .7, .82, .9, .99].map(strike => ['attack', { strike }]), ...[0, 1.5, 3, 4.5].map(beat => ['walk', { beat, stepWeight: 1, charge: 1 }]), ['walk', { beat: 1, stepWeight: 1 }]]) {
        const pose = U.pose('infantry', anim, 1, 0, { twohand: true, ...o }), [l, r] = palms(pose), f = M.multiply(pose.mats[blade.bone], blade.gripFrame);
        // How far the left palm is from the line of the hilt.
        const o0 = at(f, [0, 0, 0]), d = at(f, [0, 1, 0]).map((v, i) => v - o0[i]), w = l.map((v, i) => v - o0[i]), k = dot3(w, d) / dot3(d, d);
        const off = Math.hypot(...w.map((v, i) => v - k * d[i]));
        assert.ok(near(o0, r, 1e-3), 'the right hand holds it');
        assert.ok(off < 0.01 && k < -0.12 && k > -0.24, `${anim} ${JSON.stringify(o)}: the left hand is ${off.toFixed(2)} beside the hilt, ${k.toFixed(2)} along it`);
        // The arms reach that far without being pulled long: a quarter at most, over the head.
        const long = Math.max(...['armL', 'armR'].map(k => Math.hypot(pose.mats[k][4], pose.mats[k][5], pose.mats[k][6])));
        assert.ok(long < 1.25, `${anim} ${JSON.stringify(o)}: ${long.toFixed(2)}`);
        high = Math.max(high, r[1]);
    }
    assert.ok(high > 1.55, 'over the head: ' + high.toFixed(2));
});
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('the jaguar warrior wears the head and the spots, and no one else does', () => {
    const parts = (civ, unit) => U.parts('infantry', { civ, unit }).filter(p => !p.blend);
    const spots = list => list.filter(p => p.kind === 'sphere' && p.tex === 'hairBlack' && p.m[13] > 1.2).length;
    const pelt = list => list.some(p => p.kind === 'dome' && p.tex === 'hairBlond' && p.m[13] > 1.5);
    const jaguar = parts('maya', 'jaguar_warrior');
    assert.ok(pelt(jaguar) && spots(jaguar) >= 15, spots(jaguar) + ' spots');
    for (const civ of CIVS) for (const unit of ['militia', 'warrior', 'champion']) { const list = parts(civ, unit); assert.ok(!pelt(list) && spots(list) < 8, civ + ' ' + unit); }
});

test('the arrow is on the string only between the reach over the shoulder and the shot', () => {
    const size = (anim, strike) => { const m = U.pose('ranged', anim, 1, 0, { strike }).mats.arrow; return Math.hypot(m[0], m[1], m[2]); };
    for (const s of [0.05, 0.2, 0.4]) assert.equal(size('shoot', s), 0, 'none at ' + s);
    for (const s of [0.5, 0.7, 0.9, 0.999]) assert.ok(Math.abs(size('shoot', s) - 1) < 1e-5, 'one at ' + s);
    for (const anim of ['idle', 'walk']) assert.equal(size(anim, null), 0);
    // A crossbow, a sling and an axe have none to show.
    for (const unit of ['crossbowman', 'slinger', 'axe_thrower']) assert.ok(!U.parts('ranged', { civ: 'greek', unit }).some(p => p.bone === 'arrow'));
});
