// The round limit (build 1509): a turn-based arena match ends after round N as a manual end
// does, before round N+1 is asked. It lives outside the files the contract fingerprint
// hashes, so a match with a limit is played by the same rules as one without.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// The real round loop (updateTurnBased) and the real stop, with seats that answer when told.
function arena({ maxRounds = 3, skipClosing = false, turnBased = true, spectatorMode = true, provider = 'openai' } = {}) {
    const over = [], notes = [], asked = [], words = [];
    const scope = vm.createContext({ console, performance: { now: () => 0 }, window: {}, setTimeout, clearTimeout,
        document: { getElementById: () => null, addEventListener() {}, querySelectorAll: () => [], documentElement: {} }, localStorage: { getItem: () => null, setItem() {} }, navigator: {},
        WarMcpLink: { shared: () => ({ over: (token, result) => over.push([token, result]) }) } });
    scope.WarMcpLink = Object.assign(function () {}, scope.WarMcpLink);
    for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/civilizations.js', 'js/i18n.js', 'js/openai-ai.js', 'js/round-limit.js']) vm.runInContext(read(f), scope, { filename: f });
    const M = vm.runInContext('OpenAIAIManager', scope), mgr = Object.create(M.prototype);
    const set = { maxRounds, skipClosing };
    const game = { spectatorMode, gameStarted: true, arenaSpec: {}, ended: 0,
        ui: { maxRounds: () => set.maxRounds, skipClosingOn: () => set.skipClosing },
        // As Game.endArena does it: the closing questions, then the stop.
        endArenaManually() { this.ended++; this.gameStarted = false; mgr.collectFinalWords('manual', null); mgr.stop(null); } };
    const seat = n => ({ id: 's' + n, aiPlayer: { id: 's' + n }, model: { provider, endpoint: 'http://127.0.0.1:1', mcpToken: provider === 'mcp' ? 'seat-' + n : null }, lanes: [], pendingAttackReports: [] });
    Object.assign(mgr, { game, turnBased, turnInterval: 1500, _roundNo: 0, _roundPhase: 'ask', aiControllers: [seat(0), seat(1)], pendingRequests: new Map(), transcripts: { noteMatch: e => notes.push(e) },
        isControllerDefeated: () => false, mcpAway: () => false, matchSecondsNow: () => 0, laneFailTotal: () => 0, abortLanes() {}, seatAnswered: () => true, seatBusy: () => false,
        fillLanes(live) { if (this._roundStartedAt !== this._asked) { this._asked = this._roundStartedAt; asked.push(live.length); } },
        seatSettled: () => mgr.answered, answered: true, flushRound: () => { mgr.flushed = (mgr.flushed || 0) + 1; } });
    M.prototype.collectFinalWords = function () { this.aiControllers.forEach(c => { c._finalWordAsked = true; words.push(c.id); }); };
    let now = 0;
    const run = steps => { for (let i = 0; i < steps && game.gameStarted; i++) mgr.updateTurnBased(now += 800, false); };
    return { scope, mgr, game, set, over, notes, asked, words, run, L: vm.runInContext('WarRoundLimit', scope) };
}

test('the match ends when round N has resolved, and round N+1 is never asked', () => {
    const a = arena({ maxRounds: 3 });
    a.run(100);
    assert.equal(a.game.ended, 1); assert.equal(a.asked.length, 3); assert.equal(a.mgr.flushed, 3, 'the moves of the last round were played');
    assert.deepEqual(a.words, ['s0', 's1'], 'the closing statements are asked');
    assert.equal(a.mgr._limit.reached, true);
    assert.deepEqual(a.notes.map(n => [n.type, n.kind, n.rounds, n.skipClosing]), [['match_event', 'roundLimit', 3, false]], 'recorded once, at the start');
});

test('an unfinished last round is waited for', () => {
    const a = arena({ maxRounds: 1 }); a.mgr.roundTimeoutMs = () => 1e9; a.mgr.answered = false;
    a.run(20); assert.equal(a.game.ended, 0);
    a.mgr.answered = true; a.run(1); assert.equal(a.game.ended, 1);
});

test('no limit, real time and a campaign play on', () => {
    for (const o of [{ maxRounds: null }, { spectatorMode: false }, { turnBased: false }]) {
        const a = arena(Object.assign({ maxRounds: 2 }, o)); a.run(60);
        assert.equal(a.game.ended, 0); assert.ok(a.asked.length > 5); assert.equal(a.notes.length, 0);
    }
});

test('the limit is the one the match started with', () => {
    const a = arena({ maxRounds: 4 }); a.run(3); a.set.maxRounds = 1; a.run(100);
    assert.equal(a.asked.length, 4);
});

test('skipping the closing statements asks nobody, and a harness still hears that it is over', () => {
    const a = arena({ maxRounds: 2, skipClosing: true, provider: 'mcp' }); a.run(100);
    assert.equal(a.game.ended, 1); assert.deepEqual(a.words, []);
    assert.deepEqual(a.over.map(x => x[0]), ['seat-0', 'seat-1']);
    assert.equal(Object.hasOwn(a.mgr, 'collectFinalWords'), false, 'only this ending');
    const b = arena({ maxRounds: 2, provider: 'mcp' }); b.run(100);
    assert.equal(b.words.length, 2); assert.equal(b.over.length, 0, 'the closing message ends it for them');
});

test('what is typed becomes a whole number of rounds or no limit, and the cap on requests', () => {
    const { L } = arena();
    assert.deepEqual(['', null, undefined, '0', '-3', 'abc', '1', '12.7', '5000'].map(L.of), [null, null, null, null, null, null, 1, 12, 999]);
    assert.equal(L.mostRequests([1, 1], 20, true), 42); assert.equal(L.mostRequests([1, 2], 20, false), 60);
});

test('the setup: only with turns, saved, told apart in the results, off in the benchmark formats', () => {
    const scope = vm.createContext({ console, window: {}, localStorage: { getItem: () => null, setItem() {} }, navigator: {}, document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: {} } });
    for (const f of ['js/i18n.js', 'js/round-limit.js', 'js/ui.js']) vm.runInContext(read(f), scope, { filename: f });
    const ui = Object.create(vm.runInContext('UIManager.prototype', scope));
    ui.saveSetup = ui.renderSetupOptions = ui.renderArenaSlots = () => {};
    const cfg = ui._arenaConfig = { turnBased: true, slots: [{ control: 'ki' }, { control: 'ki' }], count: 2, seriesMode: '1', models: [], seed: '' };
    assert.equal(ui.maxRounds(), null, 'empty by default'); assert.equal(ui.skipClosingOn(), false);
    ui.commitMaxRounds({ value: '20' }); assert.equal(ui.maxRounds(), 20);
    cfg.turnBased = false; assert.equal(ui.maxRounds(), null); cfg.turnBased = true;
    ui._setupMode = 'campaign'; assert.equal(ui.maxRounds(), null); ui._setupMode = 'arena';
    ui.applyArenaPreset('2x2'); assert.equal(ui.maxRounds(), null);
    ui.setSetupSeriesCount('1'); assert.equal(ui.maxRounds(), 20);
    ui.game = { openAIAIManager: { _limit: { rounds: 20, reached: true } } };
    assert.equal(ui.endedByRoundLimit('manual'), 20); assert.equal(ui.endedByRoundLimit('wonder'), null);
    ui.game.openAIAIManager._limit.reached = false; assert.equal(ui.endedByRoundLimit('manual'), null, 'ended by hand before it');
    const U = vm.runInContext('UIManager', scope); U.buildVersion = () => '1';
    assert.equal(ui.publicResults({ reason: 'manual', roundLimit: 20 }).roundLimit, 20);
    assert.equal('roundLimit' in ui.publicResults({ reason: 'manual', roundLimit: null }), false);
});

test('the rules and the harness know nothing of it', () => {
    for (const f of ['js/game.js', 'js/openai-ai.js', 'js/manifest.js']) assert.doesNotMatch(read(f), /WarRoundLimit|maxRounds|roundLimit/, f);
});
