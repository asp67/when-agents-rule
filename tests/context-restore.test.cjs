// The browser may take the graphics card away in the middle of a match and hand it back
// empty. The match goes on; the renderer makes everything on the card again from what the
// page knows, and says so on the page if it cannot (EngineRenderer._onContextLost).
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// A card that is lost and given back by hand. Whatever is made on it carries the number of
// the context it belongs to, noted beside it (genOf). Time stands in `clock`; timers fire when it is moved.
const genOf = new WeakMap();
function stage({ parallel = false } = {}) {
    const card = { gen: 1, lost: false, compiled: true, calls: [] }, clock = { now: 1000 }, timers = new Map();
    let ids = 0;
    const own = (kind, more) => { const x = { kind, ...more }; genOf.set(x, card.gen); return x; };
    const gl = new Proxy({}, { get: (o, k) => {
        if (k in o) return o[k];
        if (typeof k !== 'string') return undefined;
        if (k === 'isContextLost') return () => card.lost;
        if (k === 'isTexture') return t => !card.lost && genOf.get(t) === card.gen;
        if (k === 'getExtension') return n => (parallel && n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 'done' } : null);
        if (k === 'getProgramParameter') return () => card.compiled;
        if (/^create/.test(k)) return () => own(k.slice(6));
        if (/^[A-Z0-9_]+$/.test(k)) return k;
        return (...a) => { card.calls.push([k, ...a]); };
    }, set: (o, k, v) => { o[k] = v; return true; } });
    const notice = { hidden: true, className: '', textContent: '', setAttribute() {} };
    const canvas = size => ({ width: size, height: size, getContext: () => ({ getImageData: (x, y, w, h) => ({ pixels: w * h, data: new Uint8ClampedArray(4 * Math.min(w * h, 4)) }), putImageData() {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }) }) });
    const scope = { window: {}, console: { log() {}, info() {}, warn() {}, error() {} }, performance: { now: () => clock.now },
        setTimeout: (f, ms) => { timers.set(++ids, { f, at: clock.now + (ms || 1) }); return ids; }, clearTimeout: id => { timers.delete(id); },
        document: { hidden: false, getElementById: id => (id === 'appNotice' ? notice : null), createElement: () => canvas(1) } };
    scope.window.window = scope.window; scope.window.location = { search: '' }; vm.createContext(scope);
    for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js']) vm.runInContext(read(f), scope);
    const fetched = [];
    scope.fetch = async url => { fetched.push(url); return { ok: true, blob: async () => ({ url }) }; };
    scope.createImageBitmap = async blob => ({ bitmap: blob.url });
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'figurewear', 'figurepeoples', 'figureparrot', 'figureshapes', 'figuresheets', 'figures',
        'housesheets', 'cardhouses', 'cardearly', 'cardparts', 'cardromans', 'cardgreeks', 'cardegyptians', 'cardmaya', 'cardpersians', 'cardyamato', 'cardvikings', 'sky', 'atmosphere', 'fx', 'occlusion']) vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/' + f + '.js'), scope);
    const sent = [];
    const mesh = m => own('mesh', { count: m.indices.length, corners: m.positions.length });
    scope.window.GLCore = { createMeshBuffers: (g, m) => mesh(m), createShadowBuffers: (g, m) => mesh(m), deleteMeshBuffers() {}, drawMesh() {},
        toPage: (g, pages, key, m) => { const page = { buf: mesh(m) }; pages.list.push(page); return { page, base: 0, first: 0 }; },
        compileProgram: () => own('program', { uniforms: {}, attribs: {} }), startProgram: () => () => own('program', { uniforms: {}, attribs: {} }), createTextureFromCanvas: (g, source, opts) => { sent.push(source); return own('texture'); } };
    // The trees' photographs: programs, and a sheet once they are taken.
    scope.window.EngineTreePhotos = { VARIANTS: [0, 3], supported: () => true, sources: () => [['v', 'f']],
        create: () => ({ prog: own('program'), sheet: null, take(key) { this.sheet = { key, colour: own('texture') }; return true; } }) };
    vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/gamerenderer.js'), scope);
    const W = scope.window, R = vm.runInContext('window.EngineRenderer', scope);
    // The painters are not what is tested, and they are slow.
    const painted = [];
    for (const k of Object.keys(W.TexGen)) if (typeof W.TexGen[k] === 'function' && !/^(rng|coastSampler|coastNoise|setMapSize|grassCoverSampler|noise)/.test(k)) W.TexGen[k] = () => { painted.push(k); return canvas(8); };
    const r = Object.assign(Object.create(R.prototype), { gl, WHITE: [1, 1, 1], game: { ui: {}, simNow: () => 0 }, units: [], buildings: [], _rolling: false, graphicsQuality: 'cinematic',
        _rubble: [], _ghosts: [], _breaks: [], _geo: new Map(), _resEntries: new WeakMap(), _footprint: new Map(), _bannerTex: new Map(), _particles: null, _dl: { opaque: [], blended: [], bars: [], casters: [] },
        _sizeCanvas() {}, _flagCanvas: () => canvas(8), _halfH: 20 });
    r._compilePrograms();
    r._buildTextures('summer');
    const run = ms => { const end = clock.now + ms; for (;;) { const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]; if (!next) break; timers.delete(next[0]); clock.now = Math.max(clock.now, next[1].at); next[1].f(); } clock.now = Math.max(clock.now, end); };
    const lose = () => { const e = { prevented: false, preventDefault() { this.prevented = true; } }; card.lost = true; r._onContextLost(e); return e; };
    const giveBack = () => { card.lost = false; card.gen++; r._onContextRestored(); };
    return { W, R, r, card, clock, notice, painted, sent, fetched, run, lose, giveBack };
}
const unit = (id, more) => ({ id, type: 'warrior', unitType: 'infantry', civilization: 'greek', owner: 'a', seat: 0, color: 0x3366cc, age: 'bronze', x: 1, z: 2, health: 50, ...more });
const building = (id, type, x, more) => ({ id, type, civilization: 'greek', owner: 'a', seat: 0, age: 'bronze', x, z: 0, health: 100, rotationY: 0, ...more });

// Everything reachable from the renderer that belongs to a context, by the way it is reached.
function reach(r) {
    const seen = new Set(), found = [], todo = [[r, 'r']];
    while (todo.length) {
        const [o, at] = todo.pop();
        if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o)) continue;
        seen.add(o);
        if (genOf.has(o)) found.push([genOf.get(o), at]);
        if (o instanceof Map || Object.prototype.toString.call(o) === '[object Map]') { for (const [k, v] of o) todo.push([v, at + '<' + String(k).slice(0, 30) + '>']); continue; }
        for (const k of Object.keys(o)) if (k !== 'gl') todo.push([o[k], at + '.' + k]);
    }
    return found;
}

test('nothing of the lost context is left, and everything else is as it was', () => {
    const { r, W, card, painted, lose, giveBack, run } = stage();
    const soldier = unit('u1'), hidden = unit('u2', { type: 'worker', unitType: 'worker' }), engine = unit('u3', { type: 'simple_trebuchet', unitType: 'siege' }), doomed = unit('u4');
    for (const u of [soldier, hidden, engine, doomed]) r.addUnit(u);
    soldier._engine.stride = 3.25; soldier._engine.fightLight = 0.5; hidden.mesh.visible = false; engine.mesh.visible = false; engine._engine.roll = 7;
    const house = building('b1', 'house', 0), site = building('b2', 'barracks', 40, { underConstruction: true, buildProgress: 4000, buildTime: 10000 });
    const old = building('b3', 'house', 80), falling = building('b4', 'market', 120), farm = building('b5', 'farm', 160);
    for (const b of [house, site, old, falling, farm]) r.addBuilding(b);
    house._engine.fireLevel = 0.7; r._settle(house._engine);
    assert.ok(r._settledIn(house._engine), 'a finished building lies in the shared pages');
    assert.ok(r._photographTrees());
    house.mesh.visible = false;
    // One heap at rest, one building half-way down, one that sinks, one unit dying.
    r.killBuilding(old);
    const fallen = r._breaks[0];
    fallen.t = W.EngineFx.SETTLED; r._updateRubble(0); r._breaks.length = 0;
    r.killBuilding(falling); r._breaks[0].t = 0.4; r._breaks[0].dust = 1;
    r.killBuilding(farm); r.killUnit(doomed);
    r.setSeatGhosts([{ kind: 'unit', type: 'warrior', x: 5, z: 5, owner: 'b', civ: 'greek', seat: 1 }, { kind: 'building', type: 'house', x: 9, z: 9, owner: 'b', civ: 'greek', seat: 1 }]);
    r._groundPlanes();
    r._bannerTex.set('greek:0', r._keptTexture({ width: 8, height: 8, getContext: () => ({ getImageData: () => ({}) }) }, {}));
    Object.assign(r, { selectedUnits: [soldier], cameraTarget: { x: 3, y: 0, z: 4 }, _yaw: 1, _pitch: 0.4, visualStyle: 'film' });
    const o = r._occl = new W.EngineOcclusion.Map(800, () => null);
    o.wear.fill(9, 100, 200); o.dirty.clear(); o.texture = r.gl.createTexture();

    const heap = r._rubble[0], shapes = heap.entries.map(e => e.buf.corners), pieces = r._breaks[0].pieces.map(p => p.entry.buf.corners);
    assert.ok(heap.entries.length > 0 && !heap.fall && r._rubble[1].fall === r._breaks[0] && !r._rubble[2]?.entries, 'a heap at rest, one coming down');
    assert.equal(r._ghosts.length, 2, 'the sinking field and the dying soldier');
    const shown = JSON.stringify([soldier._engine.stride, soldier._engine.phase, r._ghosts.map(g => [g.t, g.entries.length]), r._rubble.map(x => x.seed)]);
    const paintings = painted.length;
    assert.ok(reach(r).every(([gen]) => gen === 1));

    assert.ok(lose().prevented, 'the browser is told that it is wanted back');
    giveBack(); run(5000);
    assert.equal(r.contextRestores, 1);
    const stale = reach(r).filter(([gen]) => gen !== card.gen).map(([, at]) => at);
    assert.deepEqual(stale, [], 'nothing of the lost context is left');
    assert.ok(reach(r).length > 60, reach(r).length + ' things on the card');
    assert.equal(painted.length, paintings, 'no texture is painted twice: its pixels were kept');

    assert.equal(r._settledIn(house._engine), null, 'the building settles again, in new pages'); assert.ok(r._settle(house._engine).self.length > 0);
    assert.equal(r._photos.sheet.tex, r.tex, 'the trees have been photographed again');

    assert.deepEqual(heap.entries.map(e => e.buf.corners), shapes, 'the heap at rest is the same heap');
    assert.deepEqual(r._breaks[0].pieces.map(p => p.entry.buf.corners), pieces, 'and the falling one breaks the same way');
    assert.deepEqual([r._breaks[0].t, r._breaks[0].dust], [0.4, 1]);
    assert.equal(JSON.stringify([soldier._engine.stride, soldier._engine.phase, r._ghosts.map(g => [g.t, g.entries.length]), r._rubble.map(x => x.seed)]), shown);
    assert.equal(soldier._engine.fightLight, 0.5); assert.equal(engine._engine.roll, 7); assert.equal(house._engine.fireLevel, 0.7);
    assert.deepEqual([hidden, engine, house].map(e => e.mesh.visible), [false, false, false], 'what the fog hid stays hidden');
    assert.ok(site._engine.structure.length > 0 && site._engine.structure[0].buildHeight > 0, 'the site is as far along as it was');
    assert.equal(doomed._engine, null, 'the dead are not brought back');
    assert.deepEqual([r.selectedUnits, r.cameraTarget, r._yaw, r._pitch, r.visualStyle, r.graphicsQuality], [[soldier], { x: 3, y: 0, z: 4 }, 1, 0.4, 'film', 'cinematic']);
    assert.ok(o.wear[150] === 9 && o.stale.size === W.EngineOcclusion.TILES ** 2, 'the worn ground is kept and sent again');
    assert.ok(card.calls.some(c => c[0] === 'enable' && c[1] === 'CULL_FACE') && card.calls.some(c => c[0] === 'enable' && c[1] === 'DEPTH_TEST'));
});

test('figures and buildings after their cards get their paintings back, without asking the server again', async () => {
    const { r, W, card, fetched, lose, giveBack, run } = stage(), Roman = { civilization: 'roman' };
    const guard = unit('u1', { ...Roman, type: 'legionary' }), doomed = unit('u2', { ...Roman, type: 'legionary' });
    for (const u of [guard, doomed]) r.addUnit(u);
    const home = building('b1', 'house', 0, Roman), old = building('b2', 'house', 40, Roman), falling = building('b3', 'barracks', 90, Roman);
    for (const b of [home, old, falling]) r.addBuilding(b);
    r.killBuilding(old); r._breaks[0].t = W.EngineFx.SETTLED; r._updateRubble(0); r._breaks.length = 0;
    r.killBuilding(falling); r._breaks[0].t = 0.4; r.killUnit(doomed);
    const unpacked = () => card.calls.filter(c => c[0] === 'texImage2D' && c.at(-1)?.bitmap).map(c => c.at(-1).bitmap.split('?')[0]).sort();
    const settle = () => Promise.all([...r._figureSheets.values()].map(t => t.ready));
    await settle();
    const names = [...r._figureSheets.keys()].sort(), files = ['buildings/roman.webp', 'units/roman.webp'];
    assert.deepEqual(names, ['figure:roman', 'house:roman']);
    assert.deepEqual(unpacked(), files); assert.equal(fetched.length, 2);
    const heap = () => r._rubble[0].entries.map(e => [e.buf.corners, e.material, [...e.tint].map(x => +x.toFixed(3))]), rests = heap();
    assert.ok(rests.length > 0 && rests.some(e => e[1] === 9.28), 'the heap keeps the colours of its building, sooty');
    card.calls.length = 0;

    lose(); giveBack(); run(5000);
    assert.equal(r.contextRestores, 1);
    assert.deepEqual(reach(r).filter(([gen]) => gen !== card.gen).map(([, at]) => at), []);
    assert.deepEqual([...r._figureSheets.keys()].sort(), names);
    await settle();
    assert.deepEqual(unpacked(), files, 'each painting is on the card again');
    assert.equal(fetched.length, 2, 'from the files kept in memory');
    const figure = r._figureSheets.get('figure:roman'), house = r._figureSheets.get('house:roman');
    assert.ok(guard._engine.entries.some(e => e.tex === figure)); assert.ok(home._engine.opaque.some(e => e.tex === house));
    assert.ok(r._ghosts[0].entries.some(e => e.tex === figure)); assert.ok(r._breaks[0].pieces.every(q => q.entry.tex === house));
    assert.ok(r._rubble[0].entries.some(e => e.tex === house)); assert.deepEqual(heap(), rests, 'the heap at rest is the same heap');
});

test('the notice comes after ten seconds without a picture, and goes when the map is back', () => {
    const { r, notice, run, lose, giveBack } = stage();
    lose(); run(9900);
    assert.equal(notice.hidden, true);
    run(200);
    assert.equal(notice.hidden, false); assert.match(notice.textContent, /The match goes on as normal/); assert.match(notice.className, /is-error/);
    giveBack(); run(5000);
    assert.equal(r.contextRestores, 1); assert.equal(notice.hidden, true);
    lose(); run(3000); giveBack(); run(20000);
    assert.equal(notice.hidden, true, 'back in time: nothing is said');
    // Somebody else's notice is not taken away.
    lose(); run(11000); notice.textContent = 'another'; giveBack(); run(5000);
    assert.equal(notice.hidden, false);
});

test('it is said in the page\'s language, in every one the game speaks', () => {
    const { R } = stage(), all = R.LOST_NOTICE;
    const context = vm.createContext({ window: {}, navigator: { language: 'en' }, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: {}, querySelectorAll: () => [], addEventListener() {} } });
    vm.runInContext(read('js/i18n.js') + ';this.I = I18N;', context);
    for (const lang of Object.keys(context.I)) assert.ok(all[lang], lang + ' has no text');
    assert.equal(new Set(Object.values(all)).size, Object.keys(all).length);
});

test('if it cannot be made again the notice comes at once, half a picture is not drawn, and another loss tries again', () => {
    const { r, notice, run, lose, giveBack } = stage();
    let frames = 0, ticks = 0, heard = 0;
    r.game.sound = { update() { heard++; } };
    r.renderFrame = () => { frames++; }; r._offScreen = () => false; r.game.frameStep = () => { ticks++; };
    r._restoreDebris = () => { throw new Error('test'); };
    lose(); giveBack(); run(500);
    assert.equal(notice.hidden, false); assert.equal(r.contextRestores, undefined);
    const animate = new Function('frameTime', 'const requestAnimationFrame = () => {};' + /animate\(frameTime\) \{([\s\S]*?)\n        \}/.exec(read('js/engine/gamerenderer.js'))[1]).bind(r);
    animate(); animate();
    assert.deepEqual([frames, ticks, heard], [0, 2, 2], 'the match and its sound go on without a picture');
    r.addUnit(unit('u9')); r.killUnit(r.units[0]);
    assert.equal(r._ghosts.length, 0, 'the dying are not collected for a picture that is not coming');
    delete r._restoreDebris;
    lose(); giveBack(); run(5000);
    assert.equal(r.contextRestores, 1); assert.equal(notice.hidden, true);
    animate(); assert.equal(frames, 0, 'one frame for the world to catch up in');
    animate(); assert.equal(frames, 1);
});

test('lost again while it is being made: that run is given up, the next one finishes, on the same clock', () => {
    for (const at of ['_restoreTextures', '_groundPlanes', '_recompose', '_restoreDebris', '_restoreGhosts']) {
        const { r, R, card, notice, run, lose, giveBack } = stage();
        r.addUnit(unit('u1')); r.addBuilding(building('b1', 'house', 0)); r._groundPlanes();
        r[at] = function (...a) { delete r[at]; card.lost = true; return R.prototype[at].apply(r, a); };
        lose(); giveBack(); run(2000);
        assert.equal(r.contextRestores, undefined, at); assert.equal(notice.hidden, true, at + ': a second loss is not a failure');
        lose(); run(500); giveBack(); run(3000);
        assert.equal(r.contextRestores, 1, at);
        assert.deepEqual(reach(r).filter(([gen]) => gen !== card.gen).map(([, p]) => p), [], at);
        // Twice in a row, whole both times.
        lose(); giveBack(); run(3000);
        assert.equal(r.contextRestores, 2, at);
        assert.equal(r._lostAt, 0);
    }
    const { notice, run, lose } = stage();
    lose(); run(6000); lose(); run(4200);
    assert.equal(notice.hidden, false, 'ten seconds from the first loss');
});

test('the shaders compile on the side, and the rest comes in slices with the match in between', () => {
    const { r, R, card, clock, run, lose, giveBack } = stage({ parallel: true });
    for (let i = 0; i < 30; i++) r.addUnit(unit('u' + i));
    let made = 0, since = 0, longest = 0;
    r._recompose = function (...a) { clock.now += 30; made++; since += 30; longest = Math.max(longest, since); return R.prototype._recompose.apply(this, a); };
    card.compiled = false;
    lose(); giveBack(); run(1000);
    assert.equal(made, 0, 'nothing is waited for in the page while the driver compiles');
    card.compiled = true;
    for (let i = 0; i < 40 && !r.contextRestores; i++) { since = 0; run(1); }
    assert.equal(made, 30); assert.equal(r.contextRestores, 1);
    assert.ok(longest <= R.REMAKE_SLICE_MS + 60, 'the longest stop was ' + longest + ' ms');
    // A driver that never says it is done is not waited for for ever.
    card.compiled = false; lose(); giveBack(); run(R.WARM_WAIT_MS - 100); assert.equal(r.contextRestores, 1);
    assert.ok(R.WARM_WAIT_MS >= 30000, 'given up early, the page would stand still while the rest is compiled'); run(9000); assert.equal(r.contextRestores, 2);
});

test('a kind that dies or is born while the picture is being made is in it, or is not, as it should be', () => {
    const { r, R, card, clock, run, lose, giveBack } = stage();
    for (let i = 0; i < 12; i++) r.addUnit(unit('u' + i));
    r.addBuilding(building('b1', 'house', 0));
    r._recompose = function (...a) { clock.now += 60; return R.prototype._recompose.apply(this, a); };
    lose(); giveBack();
    const last = r.units[11];
    r.killUnit(last); r.killBuilding(r.buildings[0]); r.addUnit(unit('born'));
    run(10000);
    assert.equal(r.contextRestores, 1);
    assert.equal(last._engine, null); assert.ok(r.units.at(-1)._engine);
    assert.deepEqual(reach(r).filter(([gen]) => gen !== card.gen).map(([, p]) => p), []);
});
