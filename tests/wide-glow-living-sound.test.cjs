// Build 1480, four changes asp67 picked from the second graphics and sound review of December 2026:
//   a wide glow round lights, workers' lanterns with it, and a finishing touch on the colours,
//   the air between a sound and the camera, trebuchets and the fallen, and a living background.
// The sound's own rules hold for all of it: both low-pass filters, soft onsets, never louder.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// Web Audio as strict as a browser: a parameter refuses what is not a number.
function harness({ idle } = {}) {
    const param = () => { let v = 0; return { get value() { return v; }, set value(x) { if (!Number.isFinite(x)) throw new TypeError('AudioParam requires a finite float'); v = x; },
        cancelScheduledValues() {}, setTargetAtTime(x) { this.value = x; }, setValueAtTime(x) { this.value = x; } }; };
    const node = kind => ({ kind, gain: param(), pan: param(), frequency: param(), playbackRate: param(), connect(to) { this.to = to; }, disconnect() {}, start(at) { this.at = at; }, stop() { this.onended?.(); } });
    class Context {
        constructor() { this.currentTime = 0; this.state = 'suspended'; this.destination = {}; }
        createGain() { return node('gain'); } createStereoPanner() { return node('pan'); } createBiquadFilter() { return node('filter'); } createBufferSource() { return node('source'); }
        createDynamicsCompressor() { return { ...node('limiter'), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }; }
        createBuffer(channels, length, rate) { const d = new Float32Array(length); return { getChannelData: () => d, sampleRate: rate, duration: length / rate }; }
        async resume() { this.state = 'running'; } async suspend() { this.state = 'suspended'; }
    }
    const store = { getItem: () => null, setItem() {}, removeItem() {} }, state = { visible: true, active: true };
    const scope = vm.createContext({ window: { AudioContext: Context }, sessionStorage: store, localStorage: store, console: { warn() {} }, setTimeout, clearTimeout, atob, Game: { TREB_RELEASE_MS: 380 },
        document: { hidden: false, addEventListener() {}, getElementById: () => ({ classList: { contains: () => state.active } }) }, ...(idle ? { requestIdleCallback: idle } : {}) });
    vm.runInContext(read('js/audio.js') + '\nthis.WarAudio = WarAudio;', scope);
    scope.WarAudio.prototype.warm = () => {};
    const game = { gameStarted: true, pauseState: 'running', spectatorMode: false, simSpeed: 2, fogOfWar: { isPositionCurrentlyVisible: () => state.visible }, terrain: { landLimit: () => 400 },
        renderer: { cameraTarget: { x: 0, z: 0 }, _halfH: 40, _yaw: 0, _theme: 'summer', _nightFactor: 0, units: [], buildings: [] } };
    const s = new scope.WarAudio(game);
    // What is heard, by name.
    const heard = [], emit = s.emit; s.emit = function (kind, ...a) { const ok = emit.call(this, kind, ...a); if (ok) heard.push(kind); return ok; };
    const on = async () => { await s.setEnabled(true); await new Promise(r => setTimeout(r, 0)); };
    // Let seconds pass, as the page would call it; whatever has finished is gone.
    const run = seconds => { for (let t = 0; t < seconds; t += .5) { s.ctx.currentTime += .5; s.update(); for (const v of [...s.voices]) v.source.stop(); } };
    return { s, game, state, heard, on, run, W: scope.WarAudio };
}
const spectrum = (data, rate) => {   // how much of a sound lies above 2 kHz, by a one-pole split
    const k = 1 - Math.exp(-2 * Math.PI * 2000 / rate); let a = 0, b = 0, high = 0, all = 0;
    for (const v of data) { a += k * (v - a); b += k * (a - b); high += (v - b) ** 2; all += v * v; }
    return high / all;
};

test('air only ever takes from a sound: nothing beside the camera, more the farther it is', () => {
    const { W } = harness();
    assert.equal(W.airShelf(1), -0);
    let last = 0;
    for (const near of [.8, .5, .2, .05, .015]) { const now = W.airShelf(near); assert.ok(now < last && now > -13, String(near)); last = now; }
    assert.ok(Number.isFinite(W.airShelf(-1)) && W.airShelf(2) <= 0);
});

test('every sound in the world passes the air, which follows the camera; a notice does not', async () => {
    const { s, game, on } = harness(); await on();
    s.emit('steel', { x: 0, z: 0 }, .264);
    const [v] = s.voices;
    assert.equal(v.source.to, v.air); assert.equal(v.air.to, v.gain); assert.equal(v.gain.to, v.pan);
    assert.equal(v.air.type, 'highshelf'); assert.ok(v.air.gain.value > -.01);
    game.renderer.cameraTarget.x = 45; s.ctx.currentTime += 1; s.update();
    assert.ok(v.air.gain.value < -6, 'the camera went away: ' + v.air.gain.value);
    for (const w of [...s.voices]) w.source.stop();
    s.notify('command'); assert.equal([...s.voices][0].air, undefined);
});

test('the new sounds are made as the old ones are: filtered twice, soft at both ends, no louder than their neighbours', () => {
    const { s, W } = harness(); s.ctx = new (class { createBuffer(c, n, r) { const d = new Float32Array(n); return { getChannelData: () => d, sampleRate: r, duration: n / r }; } })();
    const rms = d => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length), peak = d => d.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    const timber = s.makeStructure('timber', 0).getChannelData(0);
    for (const kind of Object.keys(W.SMALL)) for (let i = 0; i < 4; i++) {
        const d = s.makeStructure(kind, i).getChannelData(0);
        assert.ok(d.every(Number.isFinite) && peak(d) <= W.SMALL[kind].peak + 1e-6 && peak(d) <= .155, kind + ' stays under a wall hit\'s cap');
        const beside = (kind === 'fallen' ? s.makeBuffer('impact') : s.makeStructure({ sling: 'frame', boulder: 'stone' }[kind], i)).getChannelData(0);
        assert.ok(spectrum(d, 24000) < Math.max(.1, spectrum(beside, 24000) * 1.4), kind + ' is as muffled as its neighbour: ' + spectrum(d, 24000).toFixed(3) + ' beside ' + spectrum(beside, 24000).toFixed(3));
        assert.ok(Math.abs(d[0]) < .01 && Math.abs(d[d.length - 1]) < .002, kind + ' begins and ends softly');
    }
    assert.ok(peak(s.makeStructure('fallen', 0).getChannelData(0)) < .75 * peak(timber), 'someone falling is the quietest');
    for (const [kind, spec] of Object.entries(W.NATURE)) {
        const d = s.makeNature(kind, 0).getChannelData(0);
        assert.equal(d.length, Math.round(spec.seconds * 24000), kind);
        assert.ok(d.every(Number.isFinite) && peak(d) <= .3501 && rms(d) > .001, kind);
        if (!spec.loop) assert.ok(Math.abs(d[0]) < .002 && Math.abs(d[d.length - 1]) < .002, kind);
    }
    // The surf's end runs into the sample its loop begins with.
    const surf = s.makeNature('surf'), d = surf.getChannelData(0), at = Math.round(surf._loopStart * 24000);
    assert.ok(Math.abs(d[d.length - 1] - d[at]) < .02);
});

test('a trebuchet is heard: the arm as it throws, the stone where it lands; hidden ones are not', async () => {
    const { s, game, state, heard, on } = harness(); await on();
    const treb = { type: 'trebuchet', owner: 'a' }, tower = { x: 5, z: 0, type: 'tower', age: 'iron', owner: 'b' };
    s.projectile({ x: 0, y: 7, z: 0 }, 'boulder', treb);
    // The clap comes .205 s into the sound, the release 380 ms of simulated time into the swing.
    assert.equal([...s.voices][0].source.at, 0, 'at the normal pace both come together, near enough');
    s.voices.clear(); s.ctx.currentTime += 1; game.simSpeed = 1;
    s.projectile({ x: 0, y: 7, z: 0 }, 'boulder', treb);
    assert.ok(Math.abs([...s.voices][0].source.at - s.ctx.currentTime - .175) < 1e-9, 'at half the pace it waits for the arm');
    s.combat(treb, tower); s.ctx.currentTime += 1;
    s.combat({ type: 'trebuchet_advanced', unitType: 'siege', owner: 'a' }, tower); s.ctx.currentTime += 1;
    s.combat({ type: 'warrior', owner: 'a' }, tower);
    assert.deepEqual(heard, ['sling', 'sling', 'boulder', 'boulder', 'stone']);
    state.visible = false; heard.length = 0; s.ctx.currentTime += 1;
    s.projectile({ x: 0, y: 7, z: 0 }, 'boulder', treb); s.combat(treb, tower);
    assert.deepEqual(heard, []);
});

test('someone falling is heard once, softly, a moment after the blow, and only where it is seen', async () => {
    const { s, state, heard, on } = harness(); await on();
    s.unitLost({ x: 0, z: 0, type: 'warrior', unitType: 'infantry', health: 0 });
    const [v] = s.voices; assert.ok(Math.abs(v.source.at - s.ctx.currentTime - .2) < 1e-9 && v.volume === .28);
    s.unitLost({ x: 1, z: 1, type: 'worker', health: 0 });
    assert.deepEqual(heard, ['fallen'], 'a heap of men in one place is not a drum roll');
    s.ctx.currentTime += 1; s.unitLost({ x: 0, z: 0, type: 'trebuchet_advanced', unitType: 'siege' });
    state.visible = false; s.unitLost({ x: 40, z: 0, type: 'warrior' });
    state.visible = true; s.unitLost({ x: 40, z: 0, type: 'warrior', mesh: { visible: false } });
    assert.deepEqual(heard, ['fallen']);
    // The renderer says so as the figure tips over; the rules are not asked.
    assert.match(read('js/engine/gamerenderer.js'), /killUnit\(unit\) \{[\s\S]{0,500}this\.game\?\.sound\?\.unitLost\?\.\(unit\);/);
    assert.doesNotMatch(read('js/game.js'), /unitLost/);
});

test('birds by day, crickets and an owl by night, gusts in winter; the wind makes room', async () => {
    const { s, game, heard, on, run } = harness(); await on(); const r = game.renderer, wind = () => s.wind.gain.gain.value;
    run(120);
    const birds = heard.length;
    assert.ok(heard.every(k => k === 'sparrow' || k === 'thrush') && new Set(heard).size === 2, String([...new Set(heard)]));
    // One every 2 to 7.2 seconds, 4.6 on average.
    assert.ok(birds >= 17 && birds <= 34, birds + ' in two minutes');
    assert.ok(Math.abs(wind() - .03) < 1e-9 && !s.crickets && !s.surf, 'far from the sea by day: no loops are made');
    heard.length = 0; r._nightFactor = 1; run(120);
    assert.ok(heard.length >= 4 && heard.length <= 13 && heard.every(k => k === 'owl'), heard.length + ' ' + heard[0]);
    assert.ok(s.crickets.gain.gain.value > 0 && wind() < .03);
    heard.length = 0; r._theme = 'winter'; run(60);
    assert.ok(heard.length >= 8 && heard.every(k => k === 'gust'), String(heard));
    assert.equal(s.crickets.gain.gain.value, 0); assert.ok(Math.abs(wind() - .031) < 1e-9);
    heard.length = 0; r._theme = 'desert'; run(60);
    assert.deepEqual(heard, [], 'no owl in the desert'); assert.ok(s.crickets.gain.gain.value > 0);
});

test('surf is heard at the shore and from its side; none of the background gives anything away or outlives the match', async () => {
    const asked = []; const { s, game, state, heard, on, run } = harness({ idle: f => { asked.push(f); f(); } }); await on(); const r = game.renderer;
    r.cameraTarget = { x: 395, z: 20 }; run(4);
    const near = s.surf.gain.gain.value; assert.ok(near > .02, String(near)); assert.ok(s.surf.pan.pan.value > 0);
    assert.equal(asked.length, 1, 'made once, in idle time');
    r.cameraTarget = { x: 372, z: 20 }; run(1); const back = s.surf.gain.gain.value; assert.ok(back > 0 && back < near);
    r.cameraTarget = { x: 10, z: -200 }; run(1); assert.equal(s.surf.gain.gain.value, 0);
    r.cameraTarget = { x: -5, z: -430 }; run(1); assert.ok(s.surf.gain.gain.value > .03, 'over the water');
    assert.equal(asked.length, 1);
    // A bird sings over ground no one sees: it says nothing about who is there.
    state.visible = false; heard.length = 0; run(30); assert.ok(heard.length > 2 && heard.every(k => k === 'sparrow' || k === 'thrush'));
    // Paused, or on another screen: silence, and no backlog when it goes on.
    game.pauseState = 'paused'; heard.length = 0; run(60); assert.deepEqual(heard, []); assert.equal(s.surf.gain.gain.value, 0);
    game.pauseState = 'running'; run(1); assert.ok(heard.length <= 1);
});

function engine() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    scope.window.GLCore = {}; const pictures = [];
    scope.document = { createElement: () => { const c = { width: 0, height: 0 }; c.getContext = () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: img => { c.img = img; } }); pictures.push(c); return c; } };
    for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', ...['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'post', 'gamerenderer'].map(n => 'js/engine/' + n + '.js')]) {
        vm.runInContext('Object.assign(globalThis, window);', scope); vm.runInContext(read(f), scope);
    }
    return scope.window;
}
test('a lantern\'s light is one sprite with a hot core and a wide faint edge; the finish stays with High and Cinematic', () => {
    const W = engine(), T = W.TexGen, R = W.EngineRenderer, size = 64, img = T.lanternGlow(size).img.data;
    const at = x => img[((size / 2) * size + x) * 4 + 3];
    assert.equal(at(size / 2), 255);
    for (let x = size / 2 + 1; x < size; x++) assert.ok(at(x) <= at(x - 1), 'falls all the way out');
    assert.ok(at(size - 1) <= 4, 'and has no edge'); assert.ok(at(size - 16) > 20 && at(size - 16) < 90);
    assert.ok(img[((size / 2) * size + size - 12) * 4] > 2 * img[((size / 2) * size + size - 12) * 4 + 2], 'warm');
    assert.ok(R.LANTERN_LIGHT < 1);
    const r = Object.assign(Object.create(R.prototype), { graphicsQuality: 'cinematic', visualStyle: 'film', _postAble: () => true });
    assert.deepEqual({ ...r._finish(1, 500) }, { night: 1, dusk: 0, time: .5 }); assert.equal(r._finish(.5, 0).dusk, 1);
    for (const o of [{ visualStyle: 'cinematic' }, { visualStyle: 'classic' }, { graphicsQuality: 'balanced' }, { _postAble: () => false }]) assert.equal(Object.assign(Object.create(r), o)._finish(1, 0), null);
});
