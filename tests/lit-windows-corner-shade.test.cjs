// Build 1479, three changes asp67 picked from the graphics review of December 2026:
//   the shadow map keeps its depth in full (walls in the sun were striped on Mesa/Radeon),
//   windows are lit from inside by night,
//   corners, eaves and the ground at people's feet are shaded on High.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// A card that writes down what it is asked. Constants answer with their own names.
function card({ complete = true } = {}) {
    const calls = []; let id = 0;
    const own = { warVersion: 2, calls, getParameter: () => 8, isEnabled: () => true,
        checkFramebufferStatus: () => (complete ? 'FRAMEBUFFER_COMPLETE' : 'FRAMEBUFFER_UNSUPPORTED') };
    for (const k of ['Buffer', 'Renderbuffer', 'Framebuffer', 'Texture']) own['create' + k] = () => ({ kind: k, id: ++id });
    return new Proxy(own, { get: (t, k) => {
        if (k in t) return t[k];
        if (typeof k !== 'string') return undefined;
        if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
        return (...a) => { calls.push([k, ...a]); };
    } });
}
const named = (gl, name) => gl.calls.filter(c => c[0] === name).map(c => c.slice(1));
function load({ refuse } = {}) {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    scope.window.GLCore = { createMeshBuffers: (gl, mesh) => ({ mesh }), createShadowBuffers: (gl, mesh) => ({ mesh }), drawMesh() {},
        compileProgram: (gl, v, f) => { if (refuse && refuse.test(f)) throw Error('no'); return { text: f, uniforms: new Proxy({}, { get: (t, k) => k }), attribs: { aPos: 0 } }; } };
    for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', ...['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'post', 'gamerenderer'].map(n => 'js/engine/' + n + '.js')]) {
        vm.runInContext('Object.assign(globalThis, window);', scope);
        vm.runInContext(read(f), scope);
    }
    vm.runInContext('Object.assign(globalThis, window);', scope);
    return scope.window;
}
const W = load(), cam = { proj: Object.assign(new Float32Array(16), { 10: -1.002, 14: -2.002 }), tanHalf: 0.176, aspect: 1.6 };

test('the shadow map stores a depth of full precision, not gl_FragCoord\'s', () => {
    const A = W.EngineAtmosphere;
    // GLSL ES 1.00 declares gl_FragCoord mediump whatever the default precision is.
    assert.match(A.shadowVertex, /varying highp float vLightZ;[\s\S]+gl_Position = uLightMatrix \* world;[\s\S]+vLightZ = gl_Position\.z\*0\.5 \+ 0\.5;/);
    const [high, low] = A.shadowFragment.slice(A.shadowFragment.indexOf('void main')).split('#else');
    assert.match(high, /float depth = min\(vLightZ,1\.0-1\.0\/65025\.0\);/);
    assert.doesNotMatch(high, /gl_FragCoord/);
    assert.match(low, /gl_FragCoord\.z/, 'a card without highp keeps the coarse path');
    // Half floats have 11 bits: near the middle of the map that is a step many times the bias.
    const step = 2 ** -11, bias = 0.00018;
    assert.ok(step > 2 * bias && 1 / 65025 < bias);
});

test('window panes are a batch of their own and carry a material; walls and doors do not', () => {
    const B = W.EngineBuildings, R = W.EngineRenderer;
    const count = (type, civ, age, pane) => B.parts(type, { age, civ }).filter(p => p.pane === pane).length;
    for (const civ of ['roman', 'persian', 'viking']) assert.ok(count('house', civ, 'iron', 'glass') >= 8, civ);
    for (const civ of ['egyptian', 'yamato', 'viking', 'maya']) assert.ok(count('barracks', civ, 'iron', 'glass') >= 8, civ);
    for (const type of B.TYPES) assert.equal(count(type, 'greek', 'iron', 'glass'), 0, 'the Greeks keep their shutters: ' + type);
    assert.equal(count('house', 'yamato', 'iron', 'paper'), 3);
    for (const type of B.TYPES) for (const civ of ['roman', 'yamato']) for (const p of B.parts(type, { age: 'iron', civ }))
        if (p.pane) assert.ok(R.PANES[p.pane] > 9.5 && !p.team && !p.blend, type + ' ' + civ);
    const parts = B.parts('house', { age: 'iron', civ: 'roman' });
    const batches = R.prototype._buildingBatches.call({ gl: card() }, 'house|iron|roman', parts);
    assert.deepEqual([...new Set(batches.map(b => b.pane))].sort(), ['glass', undefined]);
    assert.equal(batches.filter(b => b.pane).length, 1, 'one more draw a building at most');
    assert.equal(batches.reduce((n, b) => n + b.count, 0), parts.length);
    // The three numbers are no other material's.
    assert.deepEqual([...Object.values(R.PANES)].sort(), [10, 11, 12]);
    assert.doesNotMatch(read('js/engine/gamerenderer.js'), /material: ?1[012]\b/);
});

test('windows light at dusk, not by day, and not in a house still being built', () => {
    assert.match(W.EngineAtmosphere.fragment, /if \(uMaterial > 9\.5 && uNight > 0\.12 && uBuildHeight <= 0\.0\) \{/);
    assert.match(W.EngineAtmosphere.fragment, /float lamp = smoothstep\(0\.12, 0\.62, uNight\)\*awake;/);
});

test('corner shade: on High only, not in Simple lighting, fading out from above', () => {
    const P = W.EnginePost, S = P.SHADE;
    const r = Object.assign(Object.create(W.EngineRenderer.prototype), { gl: card(), graphicsQuality: 'cinematic', visualStyle: 'film', postUpscale: true, _halfH: 30 });
    assert.equal(r._cornerShade(), S.amount);
    r._halfH = (S.near + S.far) / 2; assert.ok(Math.abs(r._cornerShade() - S.amount / 2) < 1e-9);
    r._halfH = S.far; assert.equal(r._cornerShade(), 0);
    r._halfH = 30; r.visualStyle = 'classic'; assert.equal(r._cornerShade(), 0);
    r.visualStyle = 'cinematic';
    for (const tier of ['low', 'balanced']) { r.graphicsQuality = tier; assert.equal(r._cornerShade(), 0, tier); }
    r.graphicsQuality = 'cinematic'; r._postFx = null; assert.equal(r._cornerShade(), 0, 'no picture of its own, no depth to read');
});

test('corner shade: the depth is resolved, read at half size, multiplied on, and the state put back', () => {
    const gl = card(), fx = W.EnginePost.create(gl);
    fx.begin(1600, 900); gl.calls.length = 0;
    assert.equal(fx.occlude(cam, 30, 0), false); assert.equal(gl.calls.length, 0, 'none wanted: nothing asked of the card');
    assert.equal(fx.occlude(cam, 30, 0.95), true);
    assert.deepEqual(named(gl, 'blitFramebuffer'), [[0, 0, 1600, 900, 0, 0, 1600, 900, 'DEPTH_BUFFER_BIT', 'NEAREST']]);
    assert.deepEqual(named(gl, 'texImage2D').map(c => [c[2], c[3], c[4]]), [['DEPTH_COMPONENT24', 1600, 900], ['RGBA', 800, 450]]);
    assert.deepEqual(named(gl, 'viewport'), [[0, 0, 800, 450], [0, 0, 1600, 900]]);
    assert.deepEqual(named(gl, 'uniform1f'), [['uReach', 30 * 0.085], ['uAmount', 0.95]]);
    // The scene's own alpha stays: the page shows through as much as before.
    assert.deepEqual(named(gl, 'blendFuncSeparate'), [['DST_COLOR', 'ZERO', 'ZERO', 'ONE']]);
    assert.deepEqual(named(gl, 'blendFunc').pop(), ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA']);
    // The renderer's maps stand on units 1 to 7: a pass that leaves another there wipes the hills.
    assert.deepEqual([...new Set(named(gl, 'activeTexture').map(c => c[0]))].sort(), ['TEXTURE0', 'TEXTURE8']);
    assert.equal(named(gl, 'activeTexture').pop()[0], 'TEXTURE0');
    assert.deepEqual([named(gl, 'depthMask').pop(), named(gl, 'enable').slice(-2).flat()], [[true], ['DEPTH_TEST', 'CULL_FACE']]);
    // Kept from frame to frame, freed with the target.
    const made = named(gl, 'texImage2D').length;
    fx.occlude(cam, 30, 0.95); assert.equal(named(gl, 'texImage2D').length, made);
    gl.calls.length = 0; fx.begin(800, 450);
    assert.deepEqual([named(gl, 'deleteFramebuffer').length, named(gl, 'deleteTexture').length], [4, 3]);
});

test('a card that will not do the shade draws the scene as before', () => {
    const w = load({ refuse: /uReach/ }), gl = card(), fx = w.EnginePost.create(gl);
    fx.begin(1600, 900); gl.calls.length = 0;
    assert.equal(fx.occlude(cam, 30, 1), false); assert.equal(fx.occlude(cam, 30, 1), false);
    assert.equal(named(gl, 'blitFramebuffer').length, 0);
    let ok = true; const no = card(); Object.defineProperty(no, 'checkFramebufferStatus', { value: () => (ok ? 'FRAMEBUFFER_COMPLETE' : 'FRAMEBUFFER_UNSUPPORTED') });
    const fx2 = W.EnginePost.create(no); fx2.begin(1600, 900); ok = false; no.calls.length = 0;
    assert.equal(fx2.occlude(cam, 30, 1), false);
    assert.equal(named(no, 'bindFramebuffer').pop()[1].kind, 'Framebuffer', 'the scene\'s own target is bound again');
    assert.equal(named(no, 'drawArrays').length, 0);
});

test('the frame: the shade lies under the grass and the fog, and the vignette comes only with what brought it before', () => {
    const s = read('js/engine/gamerenderer.js'), body = s.slice(s.indexOf('_drawPicture(cam, atmosphere, now, rect, inset) {'), s.indexOf('_drawSecond(view, now, deltaTime, atmosphere) {'));
    const at = t => { const i = body.indexOf(t); assert.ok(i > 0, t); return i; };
    assert.ok(at('this._postFx.occlude(cam, this._halfH, own.shade)') < at('if (after.length) draw(after, 0);'));
    assert.ok(at('if (after.length) draw(after, 0);') < at('draw(this._dl.blended, 1);'));
    // The open sea lies a step below the island's own water, and the shade took that step for a
    // corner: a dark line across the sea (asp67, build 1485). It is drawn after the shade, once.
    assert.match(body, /const later = o => o\.grassBlades \|\| o === this\._sea, after = this\._dl\.opaque\.filter\(later\);/);
    assert.match(body, /draw\(after\.length \? this\._dl\.opaque\.filter\(o => !later\(o\)\) : this\._dl\.opaque, 0\);/);
    assert.match(body, /if \(this\._postFx\.occlude\([^)]*\)\) gl\.useProgram\(this\.prog\);/);
    assert.match(body, /vignette: own\.wanted && this\.visualStyle === 'film' \? 0\.22 : 0/);
});
