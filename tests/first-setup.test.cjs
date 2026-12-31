'use strict';
// The way of a newcomer from an empty library to a match (31 Dec 2026): each test is a place
// where a first install got stuck.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function setup({ connection, check } = {}) {
    const asked = [], opened = [];
    const scope = { console, URL, Date, t: (k, p) => k + (p ? JSON.stringify(p) : ''), document: { getElementById: () => null, addEventListener() {}, querySelector: () => null },
        location: { origin: 'http://localhost:8088', href: 'http://localhost:8088/', hostname: 'localhost', protocol: 'http:' }, setTimeout, clearTimeout,
        OpenAIAIManager: { normalizeLocalEndpoint: x => x, testConnection: async () => connection, knownContextWindow: () => null, probeCapabilities: async () => null,
            isOpenRouter: u => /openrouter/.test(u),
            checkToolCalling: async c => { asked.push(c); return check ? check(c) : { ok: true, code: 'ok', latencyMs: 5 }; } } };
    scope.window = scope;
    vm.createContext(scope);
    vm.runInContext(read('js/ui.js') + '\nthis.UI = UIManager;' + '\nthis.UIManager = UIManager;', scope);
    vm.runInContext(read('js/mcp-ui.js'), scope);
    const u = Object.create(scope.UI.prototype);
    u._arenaModelSeq = 0;
    u._arenaConfig = { models: [], slots: [], count: 2, prompt: 'P' };
    for (const f of ['saveArenaConfig', 'renderArenaLibrary', 'renderArenaSlots', 'updateLibrarySummary', 'showInfoMessage', 'discoverArenaThinking', 'renderMcpArenaNote', 'refreshSeatDots']) u[f] = () => {};
    u.thinkingFor = () => null; u.selectReasoning = () => null;
    u.errors = []; u.showErrorMessage = m => u.errors.push(m);
    u.showModelLibrary = () => opened.push(u._msSelectedModelId);
    u.setupSlots = () => u._arenaConfig.slots; u.setupSlotCount = () => u._arenaConfig.slots.length;
    const blank = u.makeArenaModel({});
    u._arenaConfig.models = [blank];
    u._arenaConfig.slots = [{ civ: 'egyptian', control: blank.id }, { civ: 'greek', control: 'ki' }];
    return { u, blank, asked, opened, UI: scope.UI };
}
const settle = () => new Promise(r => setTimeout(r, 5));

test('the first model takes the place of the empty entry, and its seat', () => {
    const { u, blank } = setup();
    u.testArenaModel = () => {};
    u.addArenaModel('ollama');
    assert.equal(u._arenaConfig.models.length, 1);
    const m = u._arenaConfig.models[0];
    assert.equal(m.endpoint, 'http://localhost:11434');
    assert.equal(u._arenaConfig.slots[0].control, m.id); assert.notEqual(m.id, blank.id);
    assert.equal(u._arenaConfig.slots[1].control, 'ki');
    u.addArenaModel('openrouter');                            // the second is a second one
    assert.equal(u._arenaConfig.models.length, 2);
    assert.equal(u._arenaConfig.slots[0].control, m.id);
});

test('from an empty seat the way leads to the list of services', async () => {
    const { u, blank, opened } = setup();
    let chooser = 0; u.msOpenAddModal = () => chooser++;
    u.refreshSeatReadiness();
    assert.equal(u.seatToSetUp(), 0);
    await u.openSeatModel(0); await settle();
    assert.deepEqual(opened, [blank.id]); assert.equal(chooser, 1);
    blank.endpoint = 'http://a/v1';                           // begun: its own form
    await u.openSeatModel(0); await settle(); assert.equal(chooser, 1);
});

test('a model plays under its own name, not under that of its service', () => {
    const { u } = setup();
    u.testArenaModel = () => {};
    u.addArenaModel('ollama'); u.addArenaModel('ollama');
    const [a, b] = u._arenaConfig.models;
    assert.equal(u.modelDisplayName(a, 1), 'Ollama', 'until a model is chosen');
    a.model = 'ornith:9b'; b.model = 'qwen4:8b';
    assert.equal(u.modelDisplayName(a, 1), 'ornith:9b');
    assert.equal(u.slotToSetupEntry({ civ: 'greek', control: b.id }).connection.name, 'qwen4:8b');
    b.name = 'My Qwen'; assert.equal(u.modelDisplayName(b, 2), 'My Qwen');
    assert.match(u.modelDisplayName(u.makeArenaModel({}), 3), /ar\.unnamed 3/);
});

test('an entry somebody has begun is never replaced', () => {
    for (const begun of [{ name: 'mine' }, { endpoint: 'http://a/v1' }, { model: 'x' }, { auth: { type: 'bearer', key: 'k' } }, { provider: 'mcp' }]) {
        const { u, blank } = setup();
        u.testArenaModel = () => {};
        Object.assign(blank, begun);
        u.addArenaModel('ollama');
        assert.equal(u._arenaConfig.models.length, 2, JSON.stringify(begun));
        assert.equal(u._arenaConfig.slots[0].control, blank.id);
    }
});

test('a cloud provider that lists its models without a key is not "connected"', async () => {
    const { u } = setup({ connection: { ok: true, models: ['a', 'b'], provider: 'openai' } });
    u.addArenaModel('openrouter');
    const m = u._arenaConfig.models[0];
    await u.testArenaModel(m.id);
    assert.equal(m._status.cls, 'pending'); assert.match(m._status.text, /ar\.testOkNoKey.*OpenRouter/);
    m.auth.accessToken = 'tok';
    await u.testArenaModel(m.id);
    assert.equal(m._status.cls, 'ok');
    u.addArenaModel('openai');
    const o = u._arenaConfig.models[1];
    assert.equal(u.keyMissing(o), true); o.auth.key = 'k'; assert.equal(u.keyMissing(o), false);
    const local = u.makeArenaModel({ endpoint: 'http://localhost:8000/v1' });
    assert.equal(u.keyMissing(local), false, 'a server of your own may need none');
});

test('without a key nothing is sent, and the dot leads to the entry', async () => {
    const { u, asked, opened } = setup();
    u.addArenaModel('openai');
    const m = u._arenaConfig.models[0]; m.model = 'x';
    u.refreshSeatReadiness();
    const r = u.seatReadiness(u._arenaConfig.slots[0], 0);
    assert.equal(asked.length, 0); assert.equal(r.cls, 'err'); assert.match(r.text, /seat\.why_noKey/);
    assert.equal(u.seatToSetUp(), 0);
    u.openSeatModel(0); assert.deepEqual(opened, [m.id]);
    await u.checkArenaModel(m.id); assert.match(u.errors[0], /ar\.checkNeedsKey/); assert.equal(asked.length, 0);
});

test('a new key is checked without a click, in the arena and in the library', async () => {
    const { u, asked } = setup({ check: c => c.auth.key === 'right' ? { ok: true, code: 'ok', latencyMs: 5 } : { ok: false, code: 'auth', latencyMs: 5 } });
    u.addArenaModel('openai');
    const m = u._arenaConfig.models[0]; m.model = 'x'; m.auth.key = 'wrong';
    u.refreshSeatReadiness(); await settle();
    assert.match(u.seatReadiness(u._arenaConfig.slots[0], 0).text, /seat\.why_auth/);
    assert.equal(u.currentCheck(m).ok, false);
    m.auth.key = 'right';
    assert.equal(u.currentCheck(m), null, 'the old answer was about the old key');
    u.refreshSeatReadiness(); await settle();
    assert.equal(u.seatReadiness(u._arenaConfig.slots[0], 0).cls, 'ok');
    assert.equal(asked.length, 2);
    u.refreshSeatReadiness(); await settle(); assert.equal(asked.length, 2, 'what passed is not asked again');
    assert.ok(!u.seatCheckKey(m).includes('right'), 'the key itself is not in the name of the check');
});

test('a server that was off is asked again on the next visit to the arena', async () => {
    let on = false;
    const { u, asked } = setup({ check: () => on ? { ok: true, code: 'ok', latencyMs: 5 } : { ok: false, code: 'network', latencyMs: 5 } });
    u.testArenaModel = () => {};
    u.addArenaModel('ollama'); u._arenaConfig.models[0].model = 'x';
    u.refreshSeatReadiness(); await settle();
    u.refreshSeatReadiness(); await settle();
    assert.equal(asked.length, 1, 'redrawing the page does not ask again');
    on = true; u.forgetFailedSeatChecks();
    u.refreshSeatReadiness(); await settle();
    assert.equal(u.seatReadiness(u._arenaConfig.slots[0], 0).cls, 'ok');
});

test('Ollama says what to do: start it, or fetch a model', async () => {
    const off = setup({ connection: { ok: false, errorCode: 'offline', provider: 'ollama' } });
    off.u.addArenaModel('ollama'); await settle();
    const m = off.u._arenaConfig.models[0];
    assert.match(m._status.text, /ar\.err\.offlineOllama/);
    assert.match(off.u.connectionFailWhy(m._status), /seat\.why_network/, 'the card says unreachable, not "no tool call"');
    const empty = setup({ connection: { ok: true, models: [], provider: 'ollama' } });
    empty.u.addArenaModel('ollama'); await settle();
    assert.match(empty.u._arenaConfig.models[0]._status.text, /ar\.testOllamaEmpty/);
});

// The first match of a newcomer is against the built-in opponent. It is recorded as "ki",
// and the results said "Winner · ki".
test('the built-in opponent has a name on the results page', () => {
    const recap = require('../js/eval/recap.js');
    const seat = (id, model, name) => ({ id, model, name, seat: 0, civ: 'greek', decisions: 0, grounding: {}, spatial: {}, macro: {},
        tactical: {}, strategy: {}, efficiency: {} });
    const names = rows => recap.match({ results: { ranking: [{ id: 'a', rank: 1, winner: true }] }, profile: () => ({ seats: rows }) });
    const m = names([seat('a', 'ki', null), seat('b', 'qwen4:8b', null), seat('c', 'ki', 'Old Fox')]);
    assert.deepEqual(m.seats.map(s => s.name), ['Rule-based AI', 'qwen4:8b', 'Old Fox']);
    assert.equal(m.winner.name, 'Rule-based AI');
});
