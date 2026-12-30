// The draw-call diet (overhaul step A4), third step: a unit's bones are in its vertices. A
// unit was a draw per material and bone, sixteen to twenty of them and each twice with the
// shadow pass; it is a draw per material now, and one for its shadow.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const src = f => fs.readFileSync(path.join(__dirname, '../js/engine/' + f + '.js'), 'utf8');

function load() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/simulation/island.js'), 'utf8'), scope);   // the island the painters read (build 1188)
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere']) vm.runInContext(src(f), scope);
    let made = 0;
    scope.window.GLCore = { createMeshBuffers: (gl, mesh) => ({ id: ++made, mesh }), createShadowBuffers: (gl, mesh) => ({ id: ++made, mesh, shadowOnly: true }),
        drawMesh: (gl, prog, buf) => gl.drawn.push(buf) };
    vm.runInContext('Object.assign(globalThis, window);' + src('gamerenderer'), scope);
    return { W: scope.window, R: vm.runInContext('window.EngineRenderer', scope), scope };
}
const UNITS = [['worker', 'worker', 'greek'], ['infantry', 'militia', 'greek'], ['infantry', 'champion', 'greek'], ['ranged', 'archer', 'egyptian'],
    ['cavalry', 'cavalry', 'persian'], ['cavalry', 'scout', 'maya'], ['priest', 'priest', 'yamato'], ['infantry', 'champion', 'yamato']];
const partsOf = (W, [type, unit, civ]) => W.EngineUnits.parts(type, { civ, unit, badge: 'circle', variant: 0, coat: 0 });
const count = (W, p) => W.EngineMesh[p.kind](...p.args).positions.length / 3;

test('a unit is a mesh per material with the bone of every vertex in it: fewer draws, the same geometry', () => {
    const { W } = load(), U = W.EngineUnits;
    // A corner of a cape carries its bone and, in the fraction, how far down the cloth it lies
    // (build 1482); the nearest whole number is the bone, for the shader and here.
    const nameOf = (rig, i) => i < .5 ? '' : rig.bones[Math.round(i) - 1];
    for (const which of UNITS) {
        const parts = partsOf(W, which), old = U.batches(parts), now = U.skinned(parts), name = which.join('/');
        assert.ok(now.batches.length <= old.length * 0.72, `${name}: ${old.length} draws were, ${now.batches.length} are`);
        assert.ok(now.batches.length <= 14, name + ': ' + now.batches.length);
        const verts = list => list.reduce((n, b) => n + b.mesh.positions.length / 3, 0);
        assert.equal(verts(now.batches), verts(old), name + ': every vertex');
        // Each vertex hangs on the bone its part hung on. Counted per bone name, both ways.
        const want = {}, got = {};
        for (const p of parts) {
            if (p.vertexBones) {
                assert.equal(p.vertexBones.length, count(W, p));
                for (const bone of p.vertexBones) want[bone] = (want[bone] || 0) + 1;
            } else want[p.bone || ''] = (want[p.bone || ''] || 0) + count(W, p);
        }
        for (const b of now.batches) {
            assert.equal(b.mesh.bones.length, b.mesh.positions.length / 3);
            // The corners a painted cloth's front and back share are there twice, the copies
            // last (build 1507): the picture reads the right way round from behind too.
            const own = b.parts.reduce((n, p) => n + count(W, p), 0);
            assert.ok(b.mesh.bones.length === own || b.badgePaint, name + ': only a painted cloth has copies');
            for (const i of b.mesh.bones.slice(0, own)) { const bone = nameOf(now, i); got[bone] = (got[bone] || 0) + 1; }
        }
        assert.deepEqual(got, want, name);
        const real = now.bones.filter(b => b && b !== 'cape');
        assert.ok(real.length >= 4 && real.length <= U.MAX_BONES, name + ': ' + now.bones);
        // The slot behind the last bone is the cape's state, the same number for every unit.
        assert.equal(now.bones.indexOf('cape'), parts.some(p => p.cloth) ? U.MAX_BONES : -1, name);
        // The shadow's shape: every solid part, none of the see-through, with the same bone numbers.
        const solid = parts.filter(p => !p.blend);
        assert.equal(now.caster.positions.length / 3, solid.reduce((n, p) => n + count(W, p), 0), name);
        const shadowNames = Array.from(solid).flatMap(p => p.vertexBones ? Array.from(p.vertexBones) : Array(count(W,p)).fill(p.bone || ''));
        assert.deepEqual(Array.from(now.caster.bones, i => nameOf(now, i)),shadowNames,name+' shadow follows each ring');
        // The badge is printed into the fabric the same way as before.
        const badgeOld = old.filter(b => b.badgePaint), badgeNow = now.batches.filter(b => b.badgePaint);
        assert.equal(badgeNow.length, 1, name + ': one painted batch');
        assert.equal(badgeNow[0].mesh.uvs.length, badgeOld.reduce((n, b) => n + b.mesh.uvs.length, 0));
        assert.ok(badgeNow[0].mesh.uvs.every(Number.isFinite));
    }
});

test('no unit of any kind has more bones than the shader holds; one that had would say so', () => {
    const { W } = load(), U = W.EngineUnits, f = W.EngineAtmosphere;
    let most = 0, models = 0;
    for (const type of U.TYPES) for (const civ of ['greek', 'egyptian', 'yamato', 'persian', 'maya', 'roman', 'celtic', 'chinese'])
        for (const unit of ['worker', 'militia', 'warrior', 'hoplite', 'phalanx', 'champion', 'archer', 'crossbowman', 'elite_archer', 'cavalry', 'scout_cavalry', 'scout', 'spotter', 'priest', 'engineer', 'chariot']) {
            let parts; try { parts = U.parts(type, { civ, unit, badge: 'circle', variant: 0, coat: 0 }); } catch (e) { continue; }
            if (!parts.length) continue;
            most = Math.max(most, U.skinned(parts).bones.filter(b => b && b !== 'cape').length); models++;
        }
    assert.ok(models > 100 && most >= 7 && most <= U.MAX_BONES, models + ' models, at most ' + most + ' bones');
    // The shaders hold two matrices more than that: number 0 is "no bone", and the last is no
    // matrix at all but how the cape hangs just now (build 1482).
    assert.equal(f.CLOTH_SLOT, U.MAX_BONES + 1);
    // Each is three rows (EngineUnits.packBones, build 1502).
    for (const text of [f.vertex, f.shadowVertex, f.motionVertex]) assert.match(text, new RegExp('uniform vec4 uBones\\[' + (U.MAX_BONES + 2) * 3 + '\\];'));
    const tooMany = Array.from({ length: U.MAX_BONES + 1 }, (_, i) => ({ kind: 'box', args: [1, 1, 1], tex: 'white', bone: 'b' + i, m: W.M3D.identity() }));
    assert.throws(() => U.skinned(tooMany), new RegExp('bones; the shader holds '+U.MAX_BONES));
    // A trebuchet on wheels is a unit too: its arm and its stone.
    const treb = U.skinned(W.EngineBuildings.parts('trebuchet', { age: 'bronze', civ: 'greek' }));
    assert.deepEqual(Array.from(treb.bones).sort(), ['arm', 'frontWheels', 'rearWheels', 'stone']);
});

test('the shaders move a vertex by its bone and then by the unit; a mesh without bones is drawn as it always was', () => {
    const { W } = load(), f = W.EngineAtmosphere;
    assert.match(f.vertex, /attribute float aBone;/);
    assert.match(f.vertex, /vec4 local = vec4\(aPosition, 1\.0\);\s+vec3 normal = aNormal;\s+if \(uSkin > 0\.5\) \{\s+mat4 bone = boneOf\(aBone\);\s+float hang = hangs\(aBone\);\s+if \(hang > 0\.0\) \{[\s\S]+?\n                \}\s+local = bone \* local;\s+normal = mat3\(bone\) \* normal;[^\n]*\n\s+\}\s+bool stone = aUv\.x < -0\.5;/);
    // Between the bone and the unit an instanced mesh (the grass, b1202) is set down by its entry; a
    // mesh without a list goes straight on to the unit's matrix, as it always did.
    assert.match(f.vertex, /if \(uInstanced > 1\.5\) \{[\s\S]+?\} else if \(sown\) \{[\s\S]+?\n            \}\s+vec4 world = uModel \* local;/);
    assert.match(f.vertex, /vNormal = basis \* \(normal \/ max\(scale2, vec3\(0\.00001\)\)\);/);
    assert.match(f.shadowVertex, /if \(uSkin > 0\.5\) \{\s+float hang = hangs\(aBone\), bend;\s+if \(hang > 0\.0\) local\.xyz = drape\(local\.xyz, hang, bend\);\s+local = boneOf\(aBone\) \* local;\s+\}\s+vec4 world = uModel \* local;[\s\S]+?gl_Position = uLightMatrix \* world;/);
    // What that sum does, in numbers: a bone's matrix first, the unit's after. It is what a draw per
    // bone did with one matrix (the unit's times the bone's).
    const m3 = W.M3D, bone = m3.rotateAround(m3.rotationX(0.6), 0, 1.2, 0), unit = m3.multiply(m3.translation(40, 0, -7), m3.rotationY(1.1));
    const at = (m, v) => [0, 1, 2].map(r => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]);
    const v = [0.3, 0.4, -0.2], twoSteps = at(unit, at(bone, v)), oneMatrix = at(m3.multiply(unit, bone), v);
    twoSteps.forEach((x, i) => assert.ok(Math.abs(x - oneMatrix[i]) < 1e-4, x + ' against ' + oneMatrix[i]));   // the engine's matrices are 32-bit
});

test('the plumbing: a bone buffer only where a mesh has bones, and the position stays attribute 0', () => {
    const scope = { window: {}, console }; vm.createContext(scope);
    vm.runInContext(src('glcore'), scope);
    const G = scope.window.GLCore, log = [];
    const gl = new Proxy({}, { get: (t, k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? k
        : k === 'getExtension' ? () => null : k === 'createVertexArray' ? undefined
        : (...a) => { log.push(k + '(' + a.map(x => (x && x.name) || (ArrayBuffer.isView(x) ? x.constructor.name + x.length : x)).join(',') + ')'); return k === 'createBuffer' ? { name: 'buf' + log.length } : k === 'getProgramParameter' ? (a[1] === 'LINK_STATUS' ? true : 0) : k === 'getShaderParameter' ? true : {}; } });
    const plain = G.createMeshBuffers(gl, { positions: [0, 0, 0], normals: [0, 1, 0], uvs: [0, 0], indices: [0, 0, 0] });
    assert.equal(plain.bone, null);
    const rigged = G.createMeshBuffers(gl, { positions: [0, 0, 0], normals: [0, 1, 0], uvs: [0, 0], indices: [0, 0, 0], bones: new Float32Array([3]) });
    assert.ok(rigged.bone);
    const prog = { attribs: { aPosition: 0, aNormal: 1, aUv: 2, aBone: 3 } };
    log.length = 0;
    G.pointMesh(gl, prog, rigged);
    assert.ok(log.includes('enableVertexAttribArray(3)') && log.includes('vertexAttribPointer(3,1,FLOAT,false,0,0)'));
    log.length = 0;
    G.pointMesh(gl, prog, plain);
    assert.ok(log.includes('disableVertexAttribArray(3)') && !log.includes('enableVertexAttribArray(3)'), 'no array: every vertex is bone 0');
    log.length = 0;
    G.deleteMeshBuffers(gl, rigged);
    assert.equal(log.filter(l => l.startsWith('deleteBuffer')).length, 5);
    // Linked with the position at 0, so an attribute that is often a constant can never land there.
    log.length = 0;
    G.compileProgram(gl, 'v', 'f');
    const bind = log.findIndex(l => l.includes("bindAttribLocation(") && l.includes(',0,aPosition)')), link = log.findIndex(l => l.startsWith('linkProgram'));
    assert.ok(bind >= 0 && bind < link, log.filter(l => /Attrib|link/.test(l)).join(' '));
});

// ---- the renderer ----------------------------------------------------------------------
function rig() {
    const { W, R, scope } = load();
    const r = Object.create(R.prototype), m3 = W.M3D;
    const walker = { x: 10, z: 20, health: 5, maxHealth: 5, isMoving: true, mesh: { visible: true } };
    Object.assign(r, { gl: {}, units: [walker], buildings: [], graphicsQuality: 'balanced', visualStyle: 'classic', WHITE: [1, 1, 1], tex: new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) }),
        _unitDir: new WeakMap(), _unitPrev: new WeakMap(), _ghosts: [], _dustPool: [], _projectiles: [], _rubble: [], _rings: [], _halfH: 30, cameraTarget: { x: 10, z: 20 },
        _buf: (kind, args) => ({ kind, args }), _cull: () => false, _refreshIdentity() {}, _frameNo: 0, _dl: { opaque: [], blended: [], bars: [], casters: [] } });
    const model = r._unitModel(partsOf(W, ['infantry', 'hoplite', 'greek']));
    const entries = model.skin.map(p => ({ buf: p.buf, tex: r.tex[p.texName], tint: r.WHITE, base: m3.identity(), bone: null, blend: p.blend, model: m3.identity(), skin: true }));
    walker._engine = Object.assign(r._unitRig(model), { type: 'infantry', entries, phase: 0.4, far: () => [{ buf: { far: true }, tex: {}, tint: r.WHITE, base: m3.identity(), bone: null, blend: false, model: m3.identity(), skin: false }] });
    return { r, W, walker, model, m3, frame: (t = 3) => r._assembleFrame(t, 0.016, m3.identity()) };
}

test('moon fill follows dusk and camera scale, with less lift on reflective terrain', () => {
    const { W } = rig(), A = W.EngineAtmosphere;
    for (const theme of ['summer', 'winter', 'desert']) {
        const at = (period, halfH) => A.figureFill(
            A.daylight(A.previewTime(theme, period), [1,1,1], [1,1,1], theme).night, halfH, theme);
        assert.equal(at('noon', 100), 0);
        // Build 1403 halves only the contribution added in 1399.
        for (const night of [0.25, 0.5, 1]) {
            for (const halfH of [6, 9, 24, 49, 100]) {
                const wide = Math.max(0, Math.min(1, (halfH - 9) / 40));
                const original = night * night * (0.17 + (theme === 'summer' ? 0.25 : 0.07) * wide);
                assert.equal(A.figureFill(night, halfH, theme), original / 2);
            }
        }
        assert.ok(at('dusk', 24) > 0 && at('dusk', 24) < at('night', 24));
        assert.ok(at('night', 9) < at('night', 24) && at('night', 24) < at('night', 49));
        assert.equal(at('night', 49), at('night', 400));
        if (theme !== 'summer') assert.ok(at('night', 49) < A.figureFill(1, 49, 'summer'));
    }
});

test('only visible solid figures receive moon fill, including the unrigged distant model', () => {
    const { r, walker, frame } = rig();
    for (const halfH of [10, 400]) {
        r._halfH = halfH;
        frame();
        const unit = r._dl.opaque.filter(e => e.bones || e.buf?.far);
        assert.ok(unit.length > 0 && unit.every(e => e.figure));
        assert.ok(!r._dl.blended.some(e => e.figure));
        walker._flashUntil = 1500;
        frame();
        assert.ok(!r._dl.opaque.some(e => e.figure));
        walker._flashUntil = 0;
        walker._fade = 0.4;
        frame();
        assert.ok(!r._dl.opaque.concat(r._dl.blended).some(e => e.figure));
        walker._fade = null;
    }
});

// "When the units hit something, they illuminate and then slowly lose the glow ... it seems off" (asp67, 30 December
// 2026). The light of build 1488 made a fighter 21 % brighter by day and 60 % at night, and took 1.3 seconds to go.
test('a fight lifts a unit out of the dark only a little, and the light is gone a quarter of a second after it', () => {
    const { r, W, walker, frame } = rig(), A = W.EngineAtmosphere, lit = () => r._dl.opaque.find(e => e.bones).fight;
    assert.ok(A.fightFill(0) > 0 && A.fightFill(0) <= .15 && A.fightFill(1) > A.fightFill(0) && A.fightFill(1) <= .3);
    let t = 3; const run = s => { for (let i = 0; i < Math.round(s / .016); i++) frame(t += .016); };
    walker.isAttacking = true; walker.attackTarget = { health: 5 }; run(.5); assert.equal(lit(), 1);
    walker.attackTarget.health = 0; run(.13); assert.ok(lit() > .3 && lit() < .7, 'half gone after half the time: ' + lit());
    run(.14); assert.equal(lit(), 0);
});

test('a run of figure draws shares one fill and releases it before scenery and overlays', () => {
    const { r, W } = rig(), sent = [];
    const gl = new Proxy({ drawn: [] }, { get: (t, k) => k in t ? t[k] : (...a) => {
        if (k === 'uniform1f' && a[0] === 'uFigureFill') sent.push(a[1]);
    } });
    const e = figure => ({ buf: {}, tex: {}, model: [], figure });
    Object.assign(r, { gl, prog: { uniforms: new Proxy({}, { get: (t, k) => k }) },
        sunDir: [0, 1, 0], _sky: [0, 0, 0], _sun: [1, 1, 1], visualStyle: 'film',
        _dl: { opaque: [e(false), e(true), e(true), e(false), e(true)], blended: [e(false)], bars: [], casters: [] } });
    const draw = night => r._drawPicture({ view: [], proj: [], haze: [0, 1], eye: [0, 0, 0] },
        { night, key: [1, 1, 1], fillHigh: [0, 0, 0], fillLow: [0, 0, 0], grade: [1, 1, 1, 1], rim: 1 }, 0, [0, 0, 10, 10], false);
    const fill = W.EngineAtmosphere.figureFill(1, r._halfH, r._theme);
    draw(1);
    assert.deepEqual(sent, [0, fill, 0, fill, 0]);
    sent.length = 0;
    draw(0);
    r.visualStyle = 'classic';
    draw(1);
    assert.ok(sent.length && sent.every(x => x === 0));
});

// A bone as the shader has it: the first three rows of its matrix.
const rows = m => [0, 1, 2].flatMap(r => [m[r], m[4 + r], m[8 + r], m[12 + r]]), row = (a, k) => Array.from(a.slice(k * 12, k * 12 + 12));
test('in a frame a unit sends its pose as bone matrices, is moved as a whole, and casts as one shape', () => {
    const { r, W, walker, model, m3, frame } = rig(), ue = walker._engine;
    // A hoplite: his spear turns on a wrist (build 1481), his knees and his back bend (1482), his ankles too (1500), and his elbows (1502).
    const BONES = ['legL', 'shinL', 'footL', 'armL', 'foreL', 'legR', 'shinR', 'footR', 'armR', 'foreR', 'body', 'wristR', 'head', 'wristL', ...Array(12).fill(null), 'cape'];
    assert.deepEqual([model.skin.length < 12, Array.from(model.bones), !!model.caster, model.cpu.length > model.skin.length], [true, BONES, true, true]);
    assert.deepEqual(row(ue.boneMats, 0), rows(m3.identity()), 'bone 0 is no bone');
    const real = W.EngineUnits.pose; let pose = null;
    W.EngineUnits.pose = (...a) => { const p = real(...a); pose = { mats: Object.fromEntries(Object.entries(p.mats).map(([k, m]) => [k, Array.from(m)])) }; return p; };
    frame();
    W.EngineUnits.pose = real;
    ue.boneNames.forEach((name, k) => name && assert.deepEqual(row(ue.boneMats, k + 1), name === 'cape' ? pose.mats.cape.slice(0, 8).concat(row(ue.boneMats, k + 1).slice(8)) : rows(pose.mats[name] || m3.identity()), name));
    assert.notDeepEqual(row(ue.boneMats, 1), rows(m3.identity()), 'a walking leg is turned');
    assert.deepEqual(row(ue.boneMats, 0), rows(m3.identity()));
    // Every solid batch: the unit's own matrix, the unit's bones, and no shadow of its own.
    const solid = r._dl.opaque.filter(e => e.bones);
    assert.equal(solid.length, model.skin.filter(p => !p.blend).length);
    assert.ok(solid.every(e => e.bones === ue.boneMats && e.noShadow === true && e.model === solid[0].model));
    assert.deepEqual([solid[0].model[12], solid[0].model[14]], [10, 20]);
    // The shadow: one entry, the same matrix, the same bones.
    assert.equal(r._dl.casters.length, 1);
    assert.deepEqual([r._dl.casters[0].buf === model.caster, r._dl.casters[0].bones === ue.boneMats, r._dl.casters[0].model === solid[0].model], [true, true, true]);
    // The blob under its feet lies flat and is see-through; it has no bone but rides in a rigged batch.
    assert.ok(r._dl.blended.some(e => e.bones === ue.boneMats && e.model !== solid[0].model));
});

test('a remembered unit, a far one and a fallen one', () => {
    const { r, walker, model, frame } = rig(), ue = walker._engine;
    // Faded (the analyzer's memory of a position): all of it see-through, nothing cast.
    walker._fade = 0.4;
    frame();
    assert.deepEqual([r._dl.opaque.filter(e => e.bones).length, r._dl.casters.length, r._dl.blended.filter(e => e.bones && e.alpha === 0.4).length], [0, 0, model.skin.length]);
    walker._fade = null;
    // From far up: the model merged at rest, no bones, and it casts for itself as it always did.
    r._halfH = 400;
    frame();
    const far = r._dl.opaque.filter(e => e.buf && e.buf.far);
    assert.deepEqual([far.length, far[0].bones, far[0].noShadow, r._dl.casters.length], [1, null, false, 0]);
    r._halfH = 30;
    // It falls in the pose it had: the bones are copied once, and stay as they were while the corpse sinks.
    frame();
    const before = Array.from(ue.boneMats);
    r._ghostFrom(walker, 'unit');
    const ghost = r._ghosts[0];
    assert.ok(ghost.entries.every(e => e.bones && e.bones !== ue.boneMats) && new Set(ghost.entries.map(e => e.bones)).size === 1);
    ue.boneMats.fill(9);
    assert.deepEqual(Array.from(ghost.entries[0].bones), before);
    r.units = [];
    frame();
    assert.ok(r._dl.blended.length === ghost.entries.length && r._dl.blended.every(e => e.bones === ghost.entries[0].bones && e.alpha < 1));
    // It falls in the light it stood in: unlit, it shone at night (b1554).
    assert.ok(r._dl.blended.every(e => e.lit && e.figure));
});

test('a unit\'s bones are sent to the card once, whatever the number of its batches', () => {
    const { r } = rig(), sent = [];
    const gl = new Proxy({ drawn: [] }, { get: (t, k) => k in t ? t[k] : typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? k
        : (...a) => { if (k === 'uniform4fv' && a[0] === 'uBones') sent.push('bones ' + a[1].tag); if (k === 'uniform1f' && a[0] === 'uSkin') sent.push('skin ' + a[1]); } });
    const A = Object.assign(new Float32Array(16), { tag: 'A' }), B = Object.assign(new Float32Array(16), { tag: 'B' });
    const e = (bones) => ({ buf: {}, tex: {}, model: [], bones });
    Object.assign(r, { gl, prog: { uniforms: new Proxy({}, { get: (t, k) => k }) }, sunDir: [0, 1, 0], _sky: [0, 0, 0], _sun: [1, 1, 1], visualStyle: 'cinematic',
        _dl: { opaque: [e(null), e(null), e(A), e(A), e(A), e(B), e(B), e(null), e(A)], blended: [e(A), e(null)], bars: [], casters: [] } });
    r._drawPicture({ view: [], proj: [], haze: [0, 1], eye: [0, 0, 0] }, { night: 0, key: [1, 1, 1], fillHigh: [0, 0, 0], fillLow: [0, 0, 0], grade: [1, 1, 1, 1], rim: 1 }, 0, [0, 0, 10, 10], false);
    assert.deepEqual(sent, ['skin 0', 'bones A', 'skin 1', 'bones B', 'skin 0', 'bones A', 'skin 1',      // the solid list
        'bones A', 'skin 1', 'skin 0']);                                                                   // the see-through list starts afresh; no bars here, nothing sent for them
    // The shadow pass: boneless first, then the casters, a unit's with its bones.
    sent.length = 0; gl.drawn.length = 0;
    Object.assign(r, { shadowProg: { uniforms: new Proxy({}, { get: (t, k) => k }) }, _shadowTarget: { size: 1024, framebuffer: {} }, _halfH: 40, cameraTarget: { x: 0, z: 0 } });
    r._dl = { opaque: [{ buf: 'pole', model: [] }, { buf: 'unit batch', model: [], noShadow: true, bones: A }], blended: [], bars: [],
        casters: [{ buf: 'house', model: [] }, { buf: 'unit A', model: [], bones: A }, { buf: 'unit B', model: [], bones: B }, { buf: 'tower', model: [] }] };
    r._renderShadows();
    assert.deepEqual(gl.drawn, ['pole', 'house', 'unit A', 'unit B', 'tower']);
    assert.deepEqual(sent, ['skin 0', 'bones A', 'skin 1', 'bones B', 'skin 0']);
});

// ---- one shared texture at middle distance (built off in 1183, on since 1184) ---------------
test('at middle distance a unit\'s plain materials share one texture: merged with their bones, and it can be switched off', () => {
    const { r, W, walker, model, m3, frame } = rig(), ue = walker._engine;
    r.gl = new Proxy({}, { get: (t, k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? k : () => ({}) });
    r.tex = new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k, _avg: [120, 90, 60] }) });
    r._unitModels = new Map([['k', model]]);
    const mid = r._unitMidModel('k');
    const fullParts=partsOf(W,['infantry','hoplite','greek']);
    const compact=W.EngineUnits.skinned(W.EngineUnits.distanceParts(fullParts), model.bones);
    assert.equal(model.compact,null,'baked middle mesh released after upload');
    const plain = compact.batches.filter(p => !p.team && !p.accent && !p.blend && !p.badgePaint);
    const kept = compact.batches.filter(p=>!plain.includes(p));
    assert.deepEqual(compact.bones,model.bones);
    assert.ok(model.midShadow.mesh.indices.length < model.caster.mesh.indices.length*.65);
    assert.ok(plain.length >= 4, plain.length + ' plain materials: ' + plain.map(p => p.tex));
    assert.equal(mid.length, kept.length + 1, `${model.skin.length} draws near, ${mid.length} at middle distance`);
    assert.ok(mid.length <= 6);
    // The merged batch: every vertex of the plain materials, each still on its bone, each reading its
    // material's own colour from the palette.
    const merged = mid[0].buf.mesh, corners = plain.reduce((n, p) => n + p.mesh.positions.length / 3, 0);
    assert.deepEqual([mid[0].palette, merged.positions.length / 3, merged.bones.length], [true, corners, corners]);
    const bonesWere = Array.from(plain).flatMap(p => Array.from(p.mesh.bones));   // Array.from: these lists live in the engine's realm
    assert.deepEqual(Array.from(merged.bones), bonesWere);
    const slots = new Set(); for (let i = 0; i < merged.uvs.length; i += 2) { slots.add(merged.uvs[i]); assert.equal(merged.uvs[i + 1], 0.5); }
    assert.equal(slots.size, new Set(plain.map(p => p.tex)).size, 'a colour per material');
    // The team markings and foot shadow stay separate when geometric detail drops.
    assert.equal(mid.length-1,kept.length);
    kept.forEach((p,i)=>{
        const draw=mid[i+1];
        assert.deepEqual([draw.texName,draw.badgePaint,draw.team,draw.accent,draw.blend],
            [p.tex,p.badgePaint,p.team,p.accent,p.blend]);
    });
    assert.equal(r._unitMidModel('k'), mid, 'built once per model');

    // In the frame: only where the switch is on, only between the two heights.
    const wrap = list => list.map(p => ({ buf: p.buf, tex: {}, tint: r.WHITE, base: m3.identity(), bone: null, blend: p.blend, model: m3.identity(), skin: true }));
    ue.mid = () => wrap(mid);
    const drawn = () => { frame(); return ue.drawn === ue.entries ? 'near' : ue.drawn === ue.midEntries ? 'mid' : 'far'; };
    const MID = W.EngineRenderer.MID_UNIT_HALF_H, FAR = W.EngineRenderer.FAR_UNIT_HALF_H;
    assert.ok(MID > 20 && MID < FAR);
    r._halfH = MID + 20;
    r.unitPalette = false;
    assert.equal(drawn(), 'near', 'off: every material its own texture, as it was');
    r.unitPalette = true;
    assert.equal(drawn(), 'mid');
    assert.ok(r._dl.opaque.filter(e => e.bones === ue.boneMats).length === mid.filter(p => !p.blend).length && r._dl.casters.length === 1, 'it still walks, and still casts');
    r._halfH = MID - 1;
    assert.equal(drawn(), 'near', 'up close every material has its own texture');
    r._halfH = FAR + 50;
    assert.equal(drawn(), 'far');
    assert.equal(ue.midCaster.buf,model.midShadow);
    assert.equal(ue.midCaster.bones,ue.boneMats);
    // A model that supplies no reduced version falls back to the full entries.
    delete ue.mid; r._halfH = MID + 20;
    assert.equal(drawn(), 'near');
    // On since asp67 saw it side by side with what was (22 Nov 2026).
    assert.match(src('gamerenderer'), /this\.unitPalette = true;/);
});

test('reduced units retain the shared skeleton, badges, shadows and outward facing triangles', () => {
    const {W}=load(),U=W.EngineUnits;
    for(const spec of [...UNITS,['cavalry','horse_carriage','egyptian'],['infantry','scout','maya']]){
        const original=partsOf(W,spec), full=U.skinned(original);
        const mid=U.skinned(U.distanceParts(original),full.bones);
        const far=U.skinned(U.distanceParts(original,true),full.bones);
        assert.ok(mid.caster.indices.length < full.caster.indices.length*.8,spec.join('/'));
        assert.ok(far.caster.indices.length < mid.caster.indices.length,spec.join('/'));
        for(const reduced of [mid,far]){
            assert.deepEqual(reduced.bones,full.bones);
            for(const flag of ['badgePaint','team','blend']) {
                assert.equal(reduced.batches.filter(p=>p[flag]).length,full.batches.filter(p=>p[flag]).length);
            }
            for(const {mesh} of reduced.batches){
                assert.ok(mesh.positions.every(Number.isFinite));
                assert.equal(mesh.positions.length,mesh.bones.length*3);
                assert.ok(mesh.bones.every(b=>b>=0&&b<=full.bones.length));
                assert.equal(W.EngineMesh.auditWinding(mesh),0,spec.join('/'));
            }
        }
        assert.equal(U.skinned(original).caster.indices.length,full.caster.indices.length,'close model unmodified');
    }
});

test('both mobile siege models roll on the same wheel centres as the construction models and hold at rest',()=>{
    for(const advanced of [false,true]){
        const {r,W,frame}=rig(),B=W.EngineBuildings,M=W.M3D;
        const {radius,offset,track}=B.wheelLayout(advanced);
        const parts=B.parts(advanced?'trebuchet_advanced':'trebuchet',{age:advanced?'iron':'bronze',civ:'greek'});
        const wheels=parts.filter(p=>p.wheelRim);
        assert.equal(wheels.length,4);
        for(const p of wheels){
            const mesh=W.EngineMesh.mergeParts([p]), xyz=mesh.positions;
            const axis=j=>xyz.filter((_,i)=>i%3===j);
            const centre=j=>(Math.min(...axis(j))+Math.max(...axis(j)))/2;
            assert.ok(Math.abs(Math.min(...axis(1)))<1e-6);
            assert.ok(Math.abs(Math.abs(centre(0))-track)<1e-6);
            assert.ok(Math.abs(centre(1)-radius)<1e-6);
            assert.ok(Math.abs(Math.abs(centre(2))-offset)<1e-6);
            assert.equal(p.bone,centre(2)>0?'frontWheels':'rearWheels');
            assert.equal(W.EngineMesh.auditWinding(mesh),0);
        }
        const u={x:0,z:0,unitType:'siege',type:advanced?'advanced_trebuchet':'simple_trebuchet',health:1,maxHealth:1,civilization:'greek',seat:0};
        r.units=[u]; r._addSiegeUnit(u);const ue=u._engine;
        frame();u.isMoving=true;u.z=ue.wheelRadius*Math.PI/2;frame();
        const pose=r._siegePose(u,ue);
        for(const sign of [-1,1]){
            const m=pose[sign>0?'frontWheels':'rearWheels'];
            const y=ue.wheelRadius,z=sign*ue.wheelOffset;
            assert.ok(Math.abs(m[5])<1e-6 && m[6]>.9999);
            assert.ok(Math.abs(m[5]*y+m[9]*z+m[13]-y)<1e-6);
            assert.ok(Math.abs(m[6]*y+m[10]*z+m[14]-z)<1e-6);
        }
        const held=ue.roll;
        u.isMoving=false;u.z+=.02;frame();
        u.isMoving=true;u.z+=20;frame();
        assert.equal(ue.roll,held);
        assert.deepEqual(pose.arm,M.identity());
        assert.ok(parts.filter(p=>p.tex==='cloth'&&p.bone==='arm').length===(advanced?1:0));
    }
});
