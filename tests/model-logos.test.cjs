// Model logos (build 1507): a picture kept with a library entry stands on the cloth of the
// army that model plays, instead of its seat badge. A seat without one keeps its badge, and
// one switch takes every logo off the screen, for recordings.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const LOGO = 'data:image/webp;base64,QUJDRA==', OTHER = 'data:image/png;base64,RUZHSA==';

// The page's scripts with a store that can be full, and pictures that load when told to.
function page({ full = false } = {}) {
    const store = {}, images = [], state = { full }, said = [];
    const localStorage = { getItem: k => (k in store ? store[k] : null), removeItem: k => { delete store[k]; },
        setItem: (k, v) => { if (state.full) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } store[k] = String(v); } };
    const scope = vm.createContext({ console, localStorage, Blob, atob,
        URL: { n: 0, createObjectURL() { return 'blob:' + ++this.n; }, revokeObjectURL() {} },
        Image: class { constructor() { images.push(this); } },
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], visibilityState: 'visible', addEventListener() {}, documentElement: {}, body: { dataset: {} } },
        location: { search: '', href: 'http://localhost/' }, window: {}, navigator: {} });
    for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/civilizations.js', 'js/i18n.js', 'js/identity.js', 'js/model-logos.js', 'js/ui.js'])
        vm.runInContext(read(f), scope, { filename: f });
    const [UI, L, W] = vm.runInContext('[UIManager, ModelLogos, WarIdentity]', scope);
    const ui = new UI({});
    ui.renderArenaLibrary = () => {}; ui.showErrorMessage = s => said.push(s);
    ui._arenaConfig = { models: [], slots: [], prompt: '' };
    const game = scope.game = { ui, spectatorMode: true, arenaSpec: null };
    return { scope, store, state, images, said, ui, L, W, game };
}
const add = (p, o, logo = '') => { const m = p.ui.makeArenaModel(Object.assign({ endpoint: 'http://localhost:1/v1' }, o)); m.logo = logo; p.ui._arenaConfig.models.push(m); return m; };

test('a seat shows the logo of the entry that plays it, and none for a rule-based seat', () => {
    const p = page(), a = add(p, { name: 'A', model: 'x' }, LOGO), b = add(p, { name: 'B', model: 'x' });
    p.game.arenaSpec = { setup: [a, b].map(m => p.ui.slotToSetupEntry({ civ: 'greek', control: m.id })).concat({ civ: 'maya', type: 'ki' }) };
    assert.deepEqual([0, 1, 2, 3].map(s => p.L.ofSeat(s)), [LOGO, '', '', '']);
    // The same after the library was counted anew: the seat goes by the entry, not its place.
    a.id = 99; assert.equal(p.L.ofSeat(0), LOGO);
    const mcp = add(p, { name: 'H', provider: 'mcp' }, OTHER);
    p.game.arenaSpec = { setup: [p.ui.slotToSetupEntry({ civ: 'greek', control: mcp.id })] };
    assert.equal(p.L.ofSeat(0), OTHER, 'a seat played by a harness too');
});

test('in a campaign the human is seat 0 and keeps the badge', () => {
    const p = page(), a = add(p, { name: 'A', model: 'x' }, LOGO);
    p.game.spectatorMode = false; p.game.arenaSpec = { setup: [p.ui.slotToSetupEntry({ civ: 'greek', control: a.id })] };   // the arena match before
    p.ui._campaignConfig = { playerCiv: 'greek', count: 2, slots: [{ civ: 'maya', control: 'ki' }, { civ: 'greek', control: a.id }] };
    p.ui.saveSetup = () => {};
    p.ui.collectCampaignSetup();
    assert.deepEqual([0, 1, 2].map(s => p.L.ofSeat(s)), ['', '', LOGO]);
});

test('a recording finds its logos by the model and name it recorded', () => {
    const p = page();
    add(p, { name: 'Qwen', model: 'qwen4' }, LOGO); add(p, { name: 'Qwen tuned', model: 'qwen4' }, OTHER); add(p, { name: 'Claude', provider: 'mcp' }, OTHER);
    p.W.use([{ id: 'a', seat: 0, civ: 'greek', model: 'Qwen4', name: 'Qwen #1' }, { id: 'b', seat: 1, civ: 'greek', model: 'qwen4', name: 'Qwen tuned #2' },
        { id: 'c', seat: 2, civ: 'greek', model: 'harness', name: 'Claude' }, { id: 'd', seat: 3, civ: 'greek', model: 'glm', name: 'Someone' }]);
    assert.deepEqual([0, 1, 2, 3].map(s => p.L.ofSeat(s)), [LOGO, OTHER, OTHER, '']);
    p.W.use([{ id: 'a', seat: 0, civ: 'greek' }]);
    assert.equal(p.L.ofSeat(0), '', 'an unnamed seat is nobody');
});

// Build 1582: a questionnaire names only the model id. In a series of 30 December the Mistral seat and
// another entry of the library ran under one id, and the whole survey report wore Qwen's logo.
test('the survey report finds a seat\'s logo by its name, where two entries play one model id', () => {
    const p = page(); let got; add(p, { name: 'Compact, old', model: 'compact' }, LOGO); add(p, { name: 'Flash', model: 'compact' }, OTHER); add(p, { name: 'Qwen', model: 'qwen4' }, LOGO);
    const ev = (match, seat, seatName, model, own = {}) => { const q = { match_id: match, meta: { seat_id: seat, model, ...own } }; return { matchId: match, seatId: seat, seatName, model, q1: q, q2: q }; };
    // Two rounds in which the seats changed places; in the third the model wrote another seat and name for itself.
    p.game.arenaSeries = { total: 3, round: 3, _evalRecordedRounds: new Set([3]), _evalProfiles: [], _evalRecords: [ev('m1', 's1', 'Flash', 'compact'), ev('m1', 's2', 'Qwen', 'qwen4'), ev('m2', 's1', 'Qwen', 'qwen4'),
        ev('m2', 's2', 'Flash #2', 'compact'), ev('m3', 's1', 'Flash', 'compact', { seat_id: 'seat 1', model: 'qwen4' }), { matchId: 'm3', seatId: 's2', seatName: 'Qwen', model: 'qwen4', q1: null }, null] };
    p.ui.game = p.game; p.ui._downloadTextBlob = () => {}; p.ui.showInfoMessage = () => {};
    p.scope.WarSeatSurveyEngine = { missingSurveyOf: () => null, evaluateResponses: ({ records }) => ({ seats: records.filter((r, i) => i % 2 === 0).map(r => ({ matchId: r.match_id, meta: r.meta })) }),
        renderHtmlReport: (report, { logo }) => { got = report.seats.map(s => logo(s)); return ''; } };
    p.ui.updateSeatEvaluationSummary(false, null); p.ui.downloadSeatEvalHtml({ auto: true });
    assert.deepEqual([...got], [OTHER, LOGO, LOGO, OTHER, OTHER]);
    assert.equal(p.L.ofModel(p.ui._lastEvalReport.playerOf({ matchId: 'elsewhere', meta: { model: 'qwen4' } })), LOGO, 'a seat nobody knows still goes by its model');
});

test('one switch takes every logo off, and is kept', () => {
    const p = page(), a = add(p, { name: 'A', model: 'x' }, LOGO);
    p.game.arenaSpec = { setup: [p.ui.slotToSetupEntry({ civ: 'greek', control: a.id })] };
    assert.equal(p.ui.logosOn(), true, 'on unless somebody switched it off');
    assert.match(p.ui.seatLogoHtml(0, 18), /^<img class="model-logo" src="blob:1"/);
    p.ui.setLogos(false);
    assert.equal(p.L.ofSeat(0), ''); assert.equal(p.L.key(0), ''); assert.equal(p.ui.seatLogoHtml(0, 18), '');
    assert.equal(JSON.parse(p.store.warViewPreferencesV1).logos, false);
});

test('the cloth is painted again once the picture is decoded: its key changes then', () => {
    const p = page(), a = add(p, { name: 'A', model: 'x' }, LOGO), calls = [];
    p.game.arenaSpec = { setup: [p.ui.slotToSetupEntry({ civ: 'greek', control: a.id })] };
    const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : (...v) => calls.push(k), set: (o, k, v) => { o[k] = v; return true; } });
    assert.equal(p.L.key(0), ''); assert.equal(p.L.draw(ctx, 0, 0, 0, 10), false);
    assert.equal(calls.length, 0, 'nothing drawn: the badge is');
    p.images[0].onload();
    assert.equal(p.L.key(0), 'logo1'); assert.equal(p.L.draw(ctx, 0, 0, 0, 10), true);
    assert.ok(calls.includes('drawImage'));
    a.logo = OTHER; p.L.key(0); p.images[1].onload();
    assert.equal(p.L.key(0), 'logo2', 'another picture, another key');
});

test('only a small picture of our own making is kept from a saved or imported library', () => {
    const p = page(), keep = logo => p.ui.normalizeArenaModel(Object.assign(p.ui.makeArenaModel(), { logo })).logo;
    assert.equal(keep(LOGO), LOGO);
    for (const bad of [undefined, 7, 'https://example.com/a.png', 'data:image/svg+xml;base64,QUJD', 'data:image/png;base64,QU"onerror=x', 'data:image/png;base64,' + 'A'.repeat(200000)])
        assert.equal(keep(bad), '');
});

test('a logo that no longer fits in the store is not kept, and the player is told', async () => {
    const p = page(), a = add(p, { name: 'A', model: 'x' });
    p.L.fromFile = async () => LOGO;
    assert.equal(await p.ui.setModelLogo(a.id, {}), true); assert.equal(a.logo, LOGO);
    assert.equal(JSON.parse(p.store.arenaConfigV2).models[0].logo, LOGO);
    p.state.full = true; p.L.fromFile = async () => OTHER;
    assert.equal(await p.ui.setModelLogo(a.id, {}), false); assert.equal(a.logo, LOGO, 'the one before stays');
    p.ui.saveArenaConfig(); assert.equal(p.said.length, 1, 'said once, not at every keystroke');
    p.state.full = false; p.ui.saveArenaConfig(); p.state.full = true; p.ui.saveArenaConfig();
    assert.equal(p.said.length, 2, 'and again when it fills up again');
    p.state.full = false; p.L.fromFile = async () => { throw new Error('no picture'); };
    assert.equal(await p.ui.setModelLogo(a.id, {}), false); assert.equal(p.said.length, 3); assert.equal(a.logo, LOGO);
    p.ui.dropModelLogo(a.id); assert.equal(a.logo, '');
});

test('the logo is framed on its own ground', () => {
    const { L } = page(), S = 100;
    const paint = (ground, box, colour) => { const px = new Uint8ClampedArray(S * S * 4);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = x >= box[0] && x < box[2] && y >= box[1] && y < box[3] ? colour : ground; if (c) px.set([...c, 255], 4 * (y * S + x)); } return px; };
    // Off centre on white: centred on the logo, its corners just inside the circle.
    const a = L.frame(paint([255, 255, 255], [20, 40, 41, 61], [0, 0, 200]), S, S, S);
    assert.deepEqual(Array.from(a.bg), [255, 255, 255]); assert.equal(a.x, 30); assert.equal(a.y, 50);
    assert.ok(a.r > Math.hypot(10, 10) && a.r < Math.hypot(10, 10) * 1.25, String(a.r));
    assert.equal(a.own, true, 'its own ground goes on beyond its edge');
    // No ground: paper under a dark logo, ink under a white one.
    assert.deepEqual(L.frame(paint(null, [30, 30, 70, 70], [0, 0, 0]), S, S, S).bg, L.PAPER);
    assert.deepEqual(L.frame(paint(null, [30, 30, 70, 70], [255, 255, 255]), S, S, S).bg, L.INK);
    assert.equal(L.frame(paint(null, [0, 30, 100, 70], [0, 0, 0]), S, S, S).own, false, 'a logo touching the edge is not drawn out');
    // Something in a corner: a whole picture, cut to the circle inside it.
    const c = L.frame(paint([0, 0, 0], [0, 0, 20, 20], [250, 250, 250]), S, S, S);
    assert.deepEqual([c.x, c.y, c.r], [50, 50, 50]);
    // A disc on nothing is a logo on its own ground already: no second ring round it.
    const disc = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (Math.hypot(x - 49.5, y - 49.5) < 50) disc.set([0, 200, 200, 255], 4 * (y * S + x));
    assert.equal(L.frame(disc, S, S, S).r, 50);
    assert.equal(L.frame(new Uint8ClampedArray(S * S * 4), S, S, S), null, 'nothing in it');
});

test('a picture on a body or cape reads the right way round from behind', () => {
    const scope = { window: {}, console }; scope.window.window = scope.window; vm.createContext(scope);
    for (const f of ['math3d', 'mesh', 'units']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    const U = scope.window.EngineUnits;
    for (const [type, unit] of [['worker', 'worker'], ['infantry', 'champion'], ['ranged', 'archer'], ['cavalry', 'heavy_cavalry'], ['priest', 'priest']]) {
        const mesh = U.skinned(U.parts(type, { civ: 'greek', unit, badge: 'circle', variant: 0, coat: 0 })).batches.find(b => b.badgePaint).mesh;
        const { positions: P, normals: N, uvs, indices: I, bones } = mesh, seen = [0, 0];
        assert.equal(uvs.length / 2, P.length / 3); assert.equal(bones.length, P.length / 3); assert.equal(N.length, P.length);
        for (let t = 0; t < I.length; t += 3) {
            const z = N[I[t] * 3 + 2] + N[I[t + 1] * 3 + 2] + N[I[t + 2] * 3 + 2], back = z < 0;
            for (let k = 0; k < 3; k++) { const x = P[I[t + k] * 3], u = uvs[I[t + k] * 2] - .5;
                if (Math.abs(x) < 1e-6) continue;
                assert.equal(Math.sign(u), back ? -Math.sign(x) : Math.sign(x), unit); }
            seen[+back]++;
        }
        assert.ok(seen[0] && seen[1], unit + ': front and back');
    }
});

test('nothing a model is told and nothing recorded knows about logos', () => {
    for (const f of ['js/openai-ai.js', 'js/transcript.js', 'js/game.js', 'js/conditions.js', 'js/mcp-link.js']) assert.doesNotMatch(read(f), /ModelLogos|\.logo\b|libraryUid/, f);
    assert.match(read('.gitignore'), /^\/logos\/$/m, 'the makers\' marks stay out of the public repository');
});
