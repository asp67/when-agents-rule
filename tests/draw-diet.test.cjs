// The draw-call diet (overhaul step A4), second step: a building casts its shadow as one
// shape instead of batch by batch, its dressing is merged per material like the building,
// and the dressing is left out from the height where it is smaller than a pixel.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const src = f => fs.readFileSync(path.join(__dirname, '../js/engine/' + f + '.js'), 'utf8');

function load() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/simulation/island.js'), 'utf8'), scope);   // the island the painters read (build 1188)
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere']) vm.runInContext(src(f), scope);
    let made = 0;
    scope.window.GLCore = { createMeshBuffers: (gl, mesh) => { made++; return { mesh, n: mesh.positions.length / 3 }; },
        createShadowBuffers: (gl, mesh) => { made++; return { mesh, n: mesh.positions.length / 3, shadowOnly: true }; }, drawMesh: (gl, prog, buf) => gl.drawn.push(buf) };
    require('./lib/own-pages.cjs')(scope.window.GLCore);
    vm.runInContext('Object.assign(globalThis, window);' + src('gamerenderer'), scope);
    return { W: scope.window, R: vm.runInContext('window.EngineRenderer', scope), made: () => made, scope };
}
const vertsOf = (W, parts) => parts.reduce((n, p) => n + W.EngineMesh[p.kind](...p.args).positions.length / 3, 0);

test('a building casts as one shape: every solid part in it, built once per model', () => {
    const { W, R, made } = load(), fake = { gl: {} };
    const parts = W.EngineBuildings.parts('town_center', { age: 'iron', civ: 'greek' });
    const solid = parts.filter(p => !p.blend);
    assert.ok(solid.length > 20 && solid.length < parts.length, solid.length + ' solid parts of ' + parts.length);
    const casters = R.prototype._buildingCaster.call(fake, 'town_center|iron|greek', parts);
    assert.equal(casters.length, 1);
    assert.equal(casters[0].n, vertsOf(W, solid), 'all the solid geometry, none of the see-through');
    assert.equal(R.prototype._buildingCaster.call(fake, 'town_center|iron|greek', parts), casters, 'built once per model');
    assert.equal(made(), 1);
    // Against the batches the shadow pass used to draw.
    const batches = R.prototype._buildingBatches.call(fake, 'town_center|iron|greek', parts).filter(b => !b.blend);
    assert.ok(batches.length >= 5, batches.length + ' solid batches were ' + batches.length + ' shadow draws');
    // The largest building of all: a 16-bit index range holds 65535 corners, so it may take more than one.
    const col = W.EngineBuildings.parts('colosseum', {}), big = R.prototype._buildingCaster.call(fake, 'colosseum|iron|roman', col);
    assert.ok(big.length >= 1 && big.length <= 3, big.length + ' casters for the Colosseum');
    assert.ok(big.every(b => b.n <= 65535));
    assert.equal(big.reduce((n, b) => n + b.n, 0), vertsOf(W, col.filter(p => !p.blend)));
    // Forced to split: nothing lost, nothing over the range.
    const many = []; for (let i = 0; i < 9; i++) many.push(...solid.map(p => Object.assign({}, p)));
    const split = R.prototype._buildingCaster.call(fake, 'nine town centers', many);
    if (vertsOf(W, many) > 65535) assert.ok(split.length > 1);
    assert.ok(split.every(b => b.n <= 65535));
    assert.equal(split.reduce((n, b) => n + b.n, 0), vertsOf(W, many));
});

test('the shadow pass draws what casts for itself, and each building once', () => {
    const { R } = load();
    const drawn = [], calls = [];
    const gl = new Proxy({ drawn }, { get: (t, k) => k in t ? t[k] : typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? k : (...a) => { calls.push(k); return false; } });
    const r = Object.create(R.prototype), e = (name, o) => Object.assign({ buf: name, model: [] }, o);
    Object.assign(r, { gl, visualStyle: 'cinematic', _halfH: 40, cameraTarget: { x: 0, z: 0 }, sunDir: [-0.63, 0.7, 0.35], shadowProg: { uniforms: {} },
        _shadowTarget: { size: 1024, framebuffer: {} }, _ground: e('ground'), _sea: e('sea') });
    r._dl = { opaque: [r._sea, r._ground, e('wall batch', { noShadow: true }), e('roof batch', { noShadow: true }), e('flag pole'), e('runner', { noShadow: true }), e('unit part'), e('grass', { noShadow: true })],
        blended: [e('smoke')], bars: [], casters: [e('town center, whole'), e('house, whole')] };
    r._renderShadows();
    assert.deepEqual(drawn, ['flag pole', 'unit part', 'town center, whole', 'house, whole']);
    // A list made before there were casters (a test's stand-in) still draws.
    drawn.length = 0;
    r._dl = { opaque: [e('unit part')], blended: [], bars: [] };
    r._renderShadows();
    assert.deepEqual(drawn, ['unit part']);
});

test('a finished building: batches for the picture, a caster for the shadow, its dressing merged with the model', () => {
    const s = src('gamerenderer');
    // The batches say they cast nothing; the caster carries the building's own matrix.
    // (Between them, since b1329, the relief of a patterned material, entry.bump, and since b1479
    // what a window is made of, entry.material.)
    assert.match(s, /model: world, base: m3\.identity\(\), noShadow: true, foundation \};\s+\/\/[^\n]*\n\s+if \(EngineMesh\.TEX_METRES\[g\.texName\] && entry\.tex\) entry\.bump = entry\.tex\._texel;\s+if \(g\.pane\) entry\.material = EngineRenderer\.PANES\[g\.pane\];[^\n]*\n\s+\(g\.blend \? eb\.blended : eb\.opaque\)\.push\(entry\);\s+\}\s+eb\.casters = this\._buildingCaster\(modelKey, parts\)\.map\(buf => \(\{ buf, mesh: buf\.mesh, model: world, foundation \}\)\);/);
    // Temporary works share a caster. The clipped structure uses the final model's own caster.
    const site = s.slice(s.indexOf('const frame = EngineBuildings.siteFor'), s.indexOf('// a team-color banner post'));
    assert.match(site, /_buildingBatches\(siteKey,\s*frame\)/);
    assert.match(site, /_buildingCaster\(siteKey,\s*frame\)/);
    assert.match(s, /eb\.structure = \[\.\.\.eb\.opaque, \.\.\.eb\.blended, \.\.\.eb\.casters\]/);
    assert.match(s, /for \(const entry of eb\.structure\) entry\.buildHeight = height/);
    // In the frame: a caster goes with the building when it is drawn solid, not when it is a remembered, faded one.
    assert.match(s, /for \(const en of eb\.opaque\) dl\.opaque\.push\(flash \? \{ \.\.\.en, tint: FLASH \} : en\);\s+for \(const en of eb\.blended\) dl\.blended\.push\(en\);\s+if \(eb\.casters\) for \(const en of eb\.casters\) dl\.casters\.push\(en\);/);
    const faded = s.slice(s.indexOf('if (b._fade != null && b._fade < 1) {'), s.indexOf('for (const en of eb.opaque) dl.opaque.push(flash'));
    assert.doesNotMatch(faded, /casters/);
    // Both pictures of a frame have their own list of casters, emptied before each is built.
    assert.match(s, /this\._dl = \{ opaque: \[\], blended: \[\], bars: \[\], casters: \[\] \};/);
    assert.match(s, /this\._dl2 = \{ opaque: \[\], blended: \[\], bars: \[\], casters: \[\] \}\)/);
    assert.match(s, /\(dl\.casters \|\| \(dl\.casters = \[\]\)\)\.length = 0;/);
    // The dressing: merged per material and cached with the model; a Wonder's has its own key (two lamps),
    // and so has each layout of a yard (build 1201).
    assert.match(s, /const dressed=modelKey\?dressing\.parts\.map\(p=>p\.blend\?Object\.assign\(\{\},p,\{blend:false\}\):p\):null;\s+eb\.details=modelKey\s+\? this\._buildingBatches\(modelKey\+'\|dressing\|'\+!!building\.isWonder\+'\|'\+variant,dressed\)/);
    // Left out, with the worn patch before the door, from where units are their far models; the lights stay.
    assert.match(s, /if\(this\._halfH<=EngineRenderer\.FAR_UNIT_HALF_H\)\{\s+\/\/[^\n]*\n\s+if\(detailFade===1\)yard=true;[^\n]*\n\s+else for\(const p of eb\.details\)dl\.blended\.push/);
    assert.match(s, /if\(eb\.wear&&this\._halfH<=EngineRenderer\.FAR_UNIT_HALF_H\)dl\.blended\.push/);
    const block = s.slice(s.indexOf('if(eb.details&&courtyards++<24){'), s.indexOf('if(detailFade===1)yard=true;'));
    assert.match(block, /addLight\(x,y,z,strength\)/, 'the lamps are lit before the dressing is decided on');
    // The dressing casts as one shape as well (build 1185): its batches say they cast nothing, and its
    // caster goes with it only while it is drawn solid. Fading out it is see-through and casts nothing.
    assert.match(s, /\.map\(g=>\(\{buf:g\.buf,mesh:g\.mesh,tex:this\.tex\[g\.texName\]\|\|this\._houseSheet\(g\.texName\),tint:g\.team\?team\(g\.texName\):g\.tint\|\|this\.WHITE,model:world,noShadow:true\}\)\)/);
    assert.match(s, /eb\.detailCasters=modelKey\?this\._buildingCaster\(modelKey\+'\|dressing\|'\+!!building\.isWonder\+'\|'\+variant,dressed\)\.map\(buf=>\(\{buf,mesh:buf\.mesh,model:world\}\)\):null;/);
    assert.match(s, /if \(yard\) \{ for \(const p of eb\.details\) dl\.opaque\.push\(p\); for \(const en of eb\.detailCasters \|\| \[\]\) dl\.casters\.push\(en\); \}/);
});

test('the dressing of a building really is the same for every building of its model and layout', () => {
    const { W } = load(), B = W.EngineBuildings;
    const fp = { ex: 5, ez: 5, ey: 6 };
    const a = JSON.stringify(B.settlement('house', 'greek', fp)), b = JSON.stringify(B.settlement('house', 'greek', fp));
    assert.equal(a, b);
    assert.notEqual(a, JSON.stringify(B.settlement('house', 'egyptian', fp)));
    // A layout (build 1201) is as fixed as the model: the same parts every time it is asked for.
    for (let v = 0; v < B.YARD_VARIANTS.house; v++) assert.equal(JSON.stringify(B.settlement('house', 'greek', fp, v)), JSON.stringify(B.settlement('house', 'greek', fp, v)));
    assert.notEqual(a, JSON.stringify(B.settlement('house', 'greek', fp, 4)));
    assert.doesNotMatch(src('buildings'), /Math\.random/);
});

// ---- the town (build 1185) ---------------------------------------------------------------
test('a caster is where the corners are and nothing else', () => {
    const scope = { window: {}, console }; vm.createContext(scope);
    vm.runInContext(src('glcore'), scope);
    const G = scope.window.GLCore, made = [];
    const gl = new Proxy({}, { get: (t, k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? k : (...a) => { if (k === 'bufferData') made.push(a[0] + ' ' + a[1].constructor.name + ' ' + a[1].length); return {}; } });
    const mesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], uvs: [0, 0, 1, 0, 0, 1], indices: [0, 1, 2] };
    const plain = G.createShadowBuffers(gl, mesh);
    assert.deepEqual(made, ['ARRAY_BUFFER Float32Array 9', 'ELEMENT_ARRAY_BUFFER Uint16Array 3'], 'no normals, no texture coordinates');
    assert.deepEqual([!!plain.position, plain.normal, plain.uv, plain.bone, plain.count], [true, undefined, undefined, null, 3]);
    assert.ok(G.createShadowBuffers(gl, Object.assign({ bones: new Float32Array([0, 1, 1]) }, mesh)).bone, 'a unit\'s caster keeps its bones');
    // Drawn by the shadow's program, which asks for the position (and the bone) only.
    const calls = [];
    const gl2 = new Proxy({}, { get: (t, k) => k in t ? t[k] : typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? k : k === 'getExtension' ? () => null
        : (k === 'createVertexArray' || String(k).startsWith('_')) ? undefined : (...a) => { calls.push(k); } });
    G.drawMesh(gl2, { attribs: { aPosition: 0, aBone: 1 } }, plain);
    assert.deepEqual(calls, ['bindBuffer', 'enableVertexAttribArray', 'vertexAttribPointer', 'disableVertexAttribArray', 'bindBuffer', 'drawElements']);
    // Forest, full unit, compact unit and building shadows all use the
    // same lean buffer layout. A compact caster replaces the full one.
    const s = src('gamerenderer');
    const inputs = Array.from(s.matchAll(/GLCore\.createShadowBuffers\([^,]+,\s*([.\w]+)\)/g), m=>m[1]);
    assert.deepEqual(inputs.sort(), ['built.caster','compact.caster','shape']);
});

test('a forest chunk casts as one shape, and a felled tree leaves it too', () => {
    const { W, R } = load();
    const log = [];
    let cur = null;
    const gl = { ARRAY_BUFFER: 1, bindBuffer: (t, b) => { cur = b; }, bufferSubData: (t, off, d) => { cur.data.set(d, off / 4); log.push(cur); }, deleteBuffer() {} };
    W.GLCore.createMeshBuffers = (g, mesh) => ({ mesh, position: { data: Float32Array.from(mesh.positions) } });
    W.GLCore.createShadowBuffers = (g, mesh) => ({ mesh, shadowOnly: true, position: { data: Float32Array.from(mesh.positions) } });
    const r = Object.create(R.prototype);
    Object.assign(r, { gl, _resEntries: new WeakMap(), _theme: 'summer', _geo: new Map(), _cull: () => false, _buf: (kind, args) => ({ kind, args }) });
    r.tex = new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) });
    const node = (x, z, type = 'wood') => ({ type, x, z, amount: 100, mesh: type === 'wood' ? { trunk: { visible: true }, leaves: { visible: true } } : { visible: true } });
    // (Twenty trees: since b1362 a tree also holds its felled log, some 8 % more corners, and
    // twenty-four of these took a chunk's caster past the 65,535 corners of one batch.)
    const rs = []; for (let i = 0; i < 20; i++) rs.push(node(5 + (i % 5) * 4, 5 + Math.floor(i / 5) * 4));
    rs.push(node(30, 30, 'stone'), node(34, 30, 'gold'));
    r.terrain = { resources: rs };
    const frame = () => { const dl = { opaque: [], blended: [], casters: [] }; r._pushResourceChunks(dl); return dl; };
    const dl = frame();
    // For the picture: a batch per material, none of which casts. For the shadow: one shape.
    assert.ok(dl.opaque.length >= 3 && dl.opaque.every(e => e.noShadow === true && e.tex), dl.opaque.length + ' solid batches');
    assert.equal(dl.casters.length, 1, dl.opaque.length + ' shadow draws were, 1 is');
    assert.ok(dl.casters[0].buf.shadowOnly && !dl.casters[0].tex);
    assert.equal(dl.casters[0].buf.mesh.positions.length, dl.opaque.reduce((n, e) => n + e.buf.mesh.positions.length, 0), 'every solid corner, none of the see-through blobs');
    assert.ok(dl.blended.length >= 1 && dl.blended.every(e => !e.noShadow));
    // A woodcutter fells one: its corners are collapsed in its materials' batches and in the caster.
    const chunk = r._resChunks.list[0], caster = chunk.groups.find(g => g.caster), mb = chunk.members.find(m => m.i === 3);
    // (What comes only once it is felled lies in a caster of its own since b1521.)
    const inCaster = mb.ranges.filter(x => x.g.caster);
    assert.ok(inCaster.some(x => x.g === caster) && inCaster.length >= 2 && inCaster.length === mb.ranges.filter(x => !x.g.caster && !x.g.blend).length, 'once in the caster for every solid part it has');
    log.length = 0;
    rs[3].amount = 0; rs[3].mesh = null;
    frame();
    // (With it its young trees, b1330: they are the tree's, and go when it is felled.)
    const kin = chunk.members.filter(m => m === mb || m.of === mb);
    assert.equal(log.length, kin.reduce((n, m) => n + m.ranges.length, 0));
    assert.ok(kin.every(m => !m.shown));
    for (const x of inCaster) assert.ok(x.g.buf.position.data.subarray(x.start * 3, (x.start + x.count) * 3).every(v => v === 0), 'gone from the shadow');
    const other = chunk.members.find(m => m.i === 4).ranges.find(x => x.g === caster);
    assert.ok(caster.buf.position.data.subarray(other.start * 3, (other.start + other.count) * 3).some(v => v !== 0), 'its neighbour still casts');
    // A list made before there were casters (a test's stand-in) still takes them.
    const bare = { opaque: [], blended: [] };
    r._pushResourceChunks(bare);
    assert.equal(bare.casters.length, 1);
});

test('a worker\'s lantern is drawn as far as it can be seen: all of it up close, frame and flame from the middle distance, only its light from far off', () => {
    const { W, R } = load(), m3 = W.M3D;
    const r = Object.create(R.prototype);
    const worker = { x: 10, z: 20, health: 5, maxHealth: 5, type: 'worker', mesh: { visible: true }, _engine: { type: 'worker', entries: [], phase: 0.3, far: () => [] } };
    Object.assign(r, { gl: {}, units: [worker], buildings: [], graphicsQuality: 'cinematic', visualStyle: 'cinematic', WHITE: [1, 1, 1], tex: new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) }),
        _unitDir: new WeakMap(), _unitPrev: new WeakMap(), _ghosts: [], _dustPool: [], _projectiles: [], _rubble: [], _rings: [], cameraTarget: { x: 10, z: 20 }, _theme: 'summer',
        _buf: (kind, args) => ({ kind, args }), _cull: () => false, _refreshIdentity() {}, _frameNo: 0, _dl: { opaque: [], blended: [], bars: [], casters: [] },
        game: { _environmentSeconds: W.EngineAtmosphere.previewTime('summer', 'night') } });
    const at = half => {
        r._halfH = half;
        r._assembleFrame(3, 0.016, m3.identity());
        const lamp = new Set(r._workerLampModel.map(p => p.buf));
        const solid = r._dl.opaque.filter(e => lamp.has(e.buf)), glow = r._dl.blended.filter(e => e.additive), flame = r._dl.blended.filter(e => lamp.has(e.buf));
        return { solid: solid.map(e => e.tex.name).sort().join('+'), casts: solid.filter(e => !e.noShadow).length, flame: flame.length, glow: glow.length };
    };
    const MID = W.EngineRenderer.MID_UNIT_HALF_H, FAR = W.EngineRenderer.FAR_UNIT_HALF_H;
    assert.deepEqual(at(MID - 5), { solid: 'iron+white', casts: 2, flame: 1, glow: 3 }, 'up close: as it was');
    assert.deepEqual(at(MID + 20), { solid: 'iron', casts: 0, flame: 1, glow: 3 }, 'from the middle distance');
    assert.deepEqual(at(FAR + 50), { solid: '', casts: 0, flame: 0, glow: 2 }, 'from far off: the glow on the ground and around the flame');
    // Its glow shrinks on screen with the worker, so that a group stays a group of lights
    // (build 1489); from high up it keeps its few pixels and gives up strength for them.
    const glowAt = half => { r._halfH = half; r._assembleFrame(3, 0.016, m3.identity()); const e = r._dl.blended.find(x => x.tex && x.tex.name === 'lantern'); return { px: Math.hypot(e.model[0], e.model[1], e.model[2]) / half, alpha: e.alpha }; };
    const low = glowAt(20), mid = glowAt(60), high = glowAt(120), top = glowAt(240);
    assert.ok(Math.abs(mid.px * 3 - low.px) < 1e-4 && Math.abs(mid.alpha - low.alpha) < 1e-6, 'three times as high: a third as wide, as bright');
    assert.ok(Math.abs(high.px - mid.px) < 1e-4 && Math.abs(top.px - mid.px) < 1e-4, 'never lost');
    assert.ok(high.alpha < mid.alpha * .7 && top.alpha < high.alpha * .7, 'and fainter for it');
    // By day the lantern is out: nothing glows, the frame is still on the belt.
    r.game._environmentSeconds = 0;
    assert.deepEqual(at(MID + 20), { solid: 'iron', casts: 0, flame: 0, glow: 0 });
    assert.deepEqual(at(FAR + 50), { solid: '', casts: 0, flame: 0, glow: 0 });
    // Not on Balanced or Low, as before; and not for a soldier.
    r.graphicsQuality = 'balanced'; r.game._environmentSeconds = W.EngineAtmosphere.previewTime('summer', 'night');
    assert.deepEqual(at(MID - 5), { solid: '', casts: 0, flame: 0, glow: 0 });
});

// ---- the scatter on open ground (build 1186) -----------------------------------------------
test('bushes, pebbles and flowers are drawn a chunk at a time, and a tint of its own is read from a strip', () => {
    const { W, R, scope } = load(), m3 = W.M3D;
    const log = [], strips = [];
    let cur = null, freed = 0, textures = 0;
    const gl = { ARRAY_BUFFER: 1, TEXTURE_2D: 2, RGBA: 3, UNSIGNED_BYTE: 4, NEAREST: 5, CLAMP_TO_EDGE: 6, TEXTURE_MIN_FILTER: 7, TEXTURE_MAG_FILTER: 8, TEXTURE_WRAP_S: 9, TEXTURE_WRAP_T: 10,
        bindBuffer: (t, b) => { cur = b; }, bufferSubData: (t, off, d) => { cur.data.set(d, off / 4); log.push(cur); },
        createTexture: () => ({ strip: ++textures }), bindTexture() {}, texParameteri() {}, deleteTexture() { textures--; },
        texImage2D: (t, l, f, w, h, b, f2, ty, px) => strips.push({ w, h, px: Array.from(px) }) };
    W.GLCore.createMeshBuffers = (g, mesh) => ({ mesh, position: { data: Float32Array.from(mesh.positions) } });
    W.GLCore.createShadowBuffers = (g, mesh) => ({ mesh, shadowOnly: true, position: { data: Float32Array.from(mesh.positions) } });
    W.GLCore.deleteMeshBuffers = () => { freed++; };
    const r = Object.create(R.prototype);
    const WHITE = [1, 1, 1];
    Object.assign(r, { gl, WHITE, _theme: 'summer', _cull: () => false, terrain: { resources: [] }, fogView: null, game: null });
    r.tex = new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) });
    const at = (kind, args, texName, tint, x, z) => ({ kind, args, texName, tint, model: m3.translation(x, 0.3, z), x, z });
    const grey = v => [v, v, v];
    r._props = [
        at('sphere', [1, 7, 5], 'worldFoliage', WHITE, 10, 10), at('sphere', [1, 7, 5], 'worldFoliage', [0.88, 0.95, 0.85], 11, 10),
        at('sphere', [1, 7, 5], 'worldFoliage', WHITE, 40, 70),
        at('sphere', [1, 6, 4], 'white', grey(0.40), 20, 30), at('sphere', [1, 6, 4], 'white', grey(0.45), 60, 30), at('sphere', [1, 6, 4], 'white', grey(0.4001), 90, 90),
        at('sphere', [1, 5, 4], 'white', [0.85, 0.84, 0.70], 100, 20),
        at('sphere', [1, 6, 4], 'white', grey(0.50), 200, 30)          // the next square over
    ];
    const frame = () => { const dl = { opaque: [], blended: [], casters: [] }; r._pushPropChunks(dl); return dl; };
    const dl = frame();
    // Seven props in the first square: plain bushes, tinted bushes, and everything that is white times a tint.
    const first = dl.opaque.slice(0, 3), names = first.map(e => (e.tex.name || 'strip') + (e.tint ? ' tinted' : ''));
    assert.deepEqual(names.sort(), ['strip', 'worldFoliage', 'worldFoliage tinted'], 'three draws for seven props');
    assert.equal(dl.opaque.length, 4, 'and one for the square beside it');
    assert.ok(dl.opaque.every(e => e.noShadow === true));
    assert.equal(dl.casters.length, 2, 'a caster a square: eight shadow draws were, two are');
    const sphere = n => W.EngineMesh.sphere(...n).positions.length / 3;
    assert.equal(dl.casters[0].buf.mesh.positions.length / 3, 3 * sphere([1, 7, 5]) + 3 * sphere([1, 6, 4]) + sphere([1, 5, 4]));
    // The strip: one texel a tint, the same grey twice takes one, and each prop reads the middle of its own.
    const N = R.PROP_TINTS, strip = strips[strips.length - 1];
    assert.deepEqual([strip.w, strip.h, textures], [N, 1, 1]);
    const b8 = v => Math.round(v * 255);
    assert.deepEqual(strip.px.slice(0, 16), [b8(0.40), b8(0.40), b8(0.40), 255, b8(0.45), b8(0.45), b8(0.45), 255, b8(0.85), b8(0.84), b8(0.70), 255, 128, 128, 128, 255]);
    assert.ok(strip.px.slice(16).every(v => v === 255));
    const flat = first.find(e => !e.tex.name), uvs = flat.buf.mesh.uvs, n64 = sphere([1, 6, 4]);
    const us = i => Array.from(new Set(Array.from(uvs.slice(i * 2, (i + n64) * 2)).filter((v, k) => k % 2 === 0)));
    assert.deepEqual(us(0), [Math.fround(0.5 / N)], 'the first pebble: texel 0');
    assert.deepEqual(us(n64), [Math.fround(1.5 / N)], 'the second: texel 1');
    assert.deepEqual(us(2 * n64), [Math.fround(0.5 / N)], 'a grey that rounds to the first one shares its texel');
    assert.ok(Array.from(uvs).filter((v, k) => k % 2 === 1).every(v => v === 0.5));
    assert.equal(flat.tint, undefined, 'and no tint on the draw: the strip is the colour');
    // Under fog a prop is collapsed in its batch and in the caster, and comes back when the ground is explored.
    const chunk = r._propChunkList[0], caster = chunk.groups.find(g => g.caster), bush = chunk.members[2];
    let hidden = true;
    scope.EngineGrass = { visibleRect: (fow, x, z, ex, ez, all) => { assert.deepEqual([ex, ez, all], [3, 3, true]); return !(hidden && x === 40 && z === 70); } };
    log.length = 0;
    const fogged = frame();
    assert.equal(fogged.opaque.length, 4);
    assert.equal(log.length, 2, 'one write in its batch, one in the caster');
    const inCaster = bush.ranges.find(x => x.g === caster);
    assert.ok(caster.buf.position.data.subarray(inCaster.start * 3, (inCaster.start + inCaster.count) * 3).every(v => v === 0));
    hidden = false; log.length = 0;
    frame();
    assert.equal(log.length, 2);
    assert.ok(caster.buf.position.data.subarray(inCaster.start * 3, (inCaster.start + inCaster.count) * 3).some(v => v !== 0), 'restored');
    frame();
    assert.equal(log.length, 2, 'nothing written while nothing changes');
    // A square out of view is not looked at; one with nothing explored is not built.
    r._cull = (x) => x > 128;
    assert.equal(frame().opaque.length, 3);
    // A new map frees the old one's chunks and its strip.
    r._freePropChunks();
    assert.deepEqual([freed, textures, r._propChunkList, r._propTints], [4 + 2, 0, null, null]);
    // Past the strip's width a tint keeps a draw of its own rather than a wrong colour.
    r._props = []; for (let i = 0; i < N + 2; i++) r._props.push(at('sphere', [1, 6, 4], 'white', [i / 255, 0, 0], 5 + (i % 10), 5));
    const many = frame();
    assert.equal(many.opaque.length, 1 + 2);
    assert.equal(many.opaque.filter(e => e.tint).length, 2);
});

test('the scatter is kept as recipes and drawn through its chunks only', () => {
    const s = src('gamerenderer');
    assert.match(s, /props\.push\(\{ kind, args, texName: tex, tint, model: TRSp\(x, y, z, sx, sy, sz, ry\), x, z \}\)/);
    assert.match(s, /this\._freePropChunks\(\);\s+this\._props = props;/);
    assert.match(s, /if \(this\._props && this\._halfH < 90\) this\._pushPropChunks\(dl\);/);
    assert.doesNotMatch(s, /dl\.opaque\.push\(pr\)/);
    // The forests' builder is the one that merges them; a prop brings its own parts to it.
    // (A tree's young trees, b1330, bring theirs from _youngTreeEntries.)
    assert.match(s, /const e = mb\.entries \|\| \(mb\.of \? this\._youngTreeEntries\(rs\[mb\.i\], mb\.i, mb\.young\)\s+\/\/ a prop brings its own\s+: this\._resourceEntries\(rs\[mb\.i\], mb\.i\)\);/);
});

// ---- a site that is used up shows it (overhaul step A5, build 1195; in stages since b1344) ----
// It was drawn smaller in steps. Now an outcrop of stone or gold loses its left third, which
// lies as rubble, then its right; a berry bush loses a cluster of berries an eighth at a time
// (asp67). A tree stays whole until it is felled.
test('a stone, gold or food site loses parts in stages as it is used up; a tree is felled in stages too', () => {
    const { W, R } = load();
    const log = [];
    let cur = null;
    const gl = { ARRAY_BUFFER: 1, bindBuffer: (t, b) => { cur = b; }, bufferSubData: (t, off, d) => { cur.data.set(d, off / 4); log.push(cur); }, deleteBuffer() {} };
    W.GLCore.createMeshBuffers = (g, mesh) => ({ mesh, position: { data: Float32Array.from(mesh.positions) } });
    W.GLCore.createShadowBuffers = (g, mesh) => ({ mesh, shadowOnly: true, position: { data: Float32Array.from(mesh.positions) } });
    const r = Object.create(R.prototype);
    Object.assign(r, { gl, _resEntries: new WeakMap(), _theme: 'summer', _geo: new Map(), _cull: () => false, _buf: (kind, args) => ({ kind, args }) });
    r.tex = new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) });
    const node = (type, x, z, amount) => ({ type, x, z, amount, health: amount, mesh: type === 'wood' ? { trunk: { visible: true }, leaves: { visible: true } } : { visible: true } });
    const stone = node('stone', 30, 30, 1000), gold = node('gold', 40, 30, 2000), food = node('food', 30, 40, 800), tree = node('wood', 40, 40, 300);
    r.terrain = { resources: [stone, gold, food, tree] };
    // The stages: by the share of what the node started with; a tree's at the outcrop's thirds (b1362).
    assert.deepEqual([1, 0.67, 0.66, 0.34, 0.33, 0.001].map(share => r._resourceStage({ type: 'stone', amount: share * 1000, health: 1000 })), [0, 0, 1, 1, 2, 2]);
    assert.deepEqual([800, 701, 700, 401, 400, 101, 100, 1].map(a => r._resourceStage({ type: 'food', amount: a, health: 800 })), [0, 0, 1, 3, 4, 6, 7, 7]);
    assert.deepEqual([300, 201, 199, 101, 99, 1].map(a => r._resourceStage({ type: 'wood', amount: a, health: 300 })), [0, 0, 1, 1, 2, 2]);
    assert.equal(r._resourceStage({ type: 'stone', amount: 10 }), 0, 'a node that does not say what it started with is drawn as built');
    const frame = () => { const dl = { opaque: [], blended: [], casters: [] }; r._pushResourceChunks(dl); return dl; };
    frame();
    assert.equal(log.length, 0, 'full nodes are drawn as they were built');
    const chunk = r._resChunks.list[0], of = i => chunk.members.find(m => m.i === i && !m.of), mb = of(0), caster = chunk.groups.find(g => g.caster);
    const drawn = x => x.g.buf.position.data.subarray(x.start * 3, (x.start + x.count) * 3), built = x => x.g.pos.subarray(x.start * 3, (x.start + x.count) * 3);
    const isOn = x => Array.from(drawn(x)).every((v, k) => v === built(x)[k]), isOff = x => drawn(x).every(v => v === 0);
    const by = (m, test) => m.ranges.filter(test);
    // Built: everything but the rubble, which lies there only once its third is gone.
    const rubble = by(mb, x => x.from > 0), whole = by(mb, x => x.from == null);
    assert.equal(rubble.length, 2 * R.RUBBLE * 2, 'four stones a side, each in the picture and the shadow');
    assert.ok(rubble.every(isOff) && mb.ranges.filter(x => !(x.from > 0)).every(isOn));
    // Loads carried off inside one stage write nothing; crossing one writes the node once, in every batch it is in.
    stone.amount = 900; frame();
    assert.equal(log.length, 0);
    stone.amount = 600; frame();
    assert.equal(log.length, mb.ranges.length);
    assert.equal(mb.stage, 1);
    const left = by(mb, x => x.from === 0 && x.to === 1), right = by(mb, x => x.from === 0 && x.to === 2);
    assert.ok(left.length === 2 && right.length === 2, 'each third in the picture and the shadow');
    assert.ok(left.every(isOff) && right.every(isOn) && whole.filter(x => x.g !== undefined).every(isOn));
    assert.ok(by(mb, x => x.from === 1).every(isOn) && by(mb, x => x.from === 2).every(isOff), 'the left third lies broken');
    assert.ok(left.some(x => x.g === caster), 'its shadow goes with it');
    log.length = 0; frame();
    assert.equal(log.length, 0, 'nothing more until the next stage');
    stone.amount = 200; frame();
    assert.ok(left.concat(right).every(isOff) && rubble.every(isOn), 'the middle stands among the rubble of both sides');
    // Gold the same; the bush loses its clusters, the last first; the tree lies felled, half its log left.
    gold.amount = 400; food.amount = 450; tree.amount = 5; log.length = 0; frame();
    assert.deepEqual([of(1).stage, of(2).stage, of(3).stage], [2, 3, 2]);
    const young = chunk.members.filter(m => m.of === of(3));
    assert.ok(young.every(m => m.stage === 2), 'its young trees cut with it');
    const felled = by(of(3), x => x.from === 1 && x.to === 2), half = by(of(3), x => x.from === 2), stump = by(of(3), x => x.from === 1 && x.to === Infinity);
    assert.ok(by(of(3), x => x.from === 0 && x.to === 1).every(isOff) && felled.every(isOff), 'neither the tree nor its whole log');
    assert.ok(half.length >= 2 && half.every(isOn) && stump.length === 4 && stump.every(isOn), 'half the log and the stump with its cut face, in the picture and the shadow');
    assert.ok(by(of(3), x => x.from == null).every(isOn), 'its undergrowth stays');
    const berries = by(of(2), x => x.to < Infinity && x.from === 0);
    assert.equal(berries.length, R.BERRY_CLUSTERS * 3 * 2, 'three berries a cluster, each in the picture and the shadow');
    for (const x of berries) assert.ok(x.to > 3 ? isOn(x) : isOff(x), 'cluster up to ' + x.to);
    assert.equal(log.length, of(1).ranges.length + of(2).ranges.length + of(3).ranges.length + young.reduce((n, m) => n + m.ranges.length, 0));
    // A replay that jumps back shows the node whole again; used up, it is gone as before.
    stone.amount = 1000; log.length = 0; frame();
    assert.equal(mb.stage, 0);
    assert.ok(rubble.every(isOff) && mb.ranges.filter(x => !(x.from > 0)).every(isOn));
    stone.amount = 0; stone.mesh = null; frame();
    assert.equal(mb.shown, false);
    for (const x of mb.ranges) assert.ok(isOff(x));
});
