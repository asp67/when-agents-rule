'use strict';
// The round limit (js/round-limit.js), counted at the endpoint: the real harness plays over
// HTTP against a simulated model on 127.0.0.1 (no key, no cost), and only the clock is
// stepped. What matters here is how many requests leave, also when ending the match fails.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { Realm } = require('../tools/bench/realm.cjs');
const { createSimulatedLlm } = require('./lib/simulated-llm.cjs');
const LIMIT = fs.readFileSync(path.join(__dirname, '..', 'js/round-limit.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function match(sim, url, { rounds = null, skip = true, turnBased = true, realm = null, lanes = 1, bots = 0 } = {}) {
    const m = realm || new Realm({ seed: 5 });
    if (!realm) {
        Object.assign(m.context, { AbortController, URL, fetch: (u, o) => fetch(u, o), t: k => k });
        m.exec(LIMIT);
        // A page without its notice, so that the message goes where the tests collect it.
        const doc = m.context.document, find = doc.getElementById;
        doc.getElementById = function (id) { return id === 'appNotice' ? null : find.call(this, id); };
    }
    const g = m.game, said = [], ended = [];
    // As ui.maxRounds() answers: no limit outside turn-based play.
    Object.assign(g.ui, { maxRounds: () => (turnBased ? rounds : null), skipClosingOn: () => skip,
        spectatorPowerScore: ai => ai.seat, showErrorMessage: s => said.push(s), showArenaSummary: (w, reason) => ended.push(reason) });
    const model = name => ({ name, endpoint: url, model: name, provider: 'openai', maxTokens: 512, language: 'en', lanes, auth: { type: 'none' } });
    let done = false, error = null;
    m.rafQueue.length = 0;
    g.startArenaFromSetup({ seed: 'limit', difficulty: 'easy', mapSize: 800, turnBased, roundTimeoutMs: 60000,
        setup: [{ civ: 'greek', type: 'llm', connection: model('sim-a') }, { civ: 'persian', type: 'llm', connection: model('sim-b') },
            ...Array.from({ length: bots }, () => ({ civ: 'roman', type: 'ki' }))] })
        .then(() => { done = true; }, e => { error = e; done = true; });
    const until = Date.now() + 20000;
    while (!done && Date.now() < until) { m.frame(); await tick(); }
    if (error) throw error;
    assert.ok(g.gameStarted, 'the match started');
    assert.deepEqual(said.splice(0), []);
    const play = async (go, realMs = 25000) => { const stop = Date.now() + realMs; while (go() && Date.now() < stop) { m.frame(); await tick(); } };
    // Long after the end: a request that should not leave would leave here.
    const linger = async () => { for (let i = 0; i < 1500; i++) { m.frame(); if (i % 5 === 0) await tick(); } await new Promise(r => setTimeout(r, 60)); };
    return { m, g, mgr: g.openAIAIManager, said, ended, play, linger };
}
const withSim = (body, options) => async () => {
    const sim = createSimulatedLlm(options), url = await sim.listen();
    try { await body(sim, url); } finally { await sim.close(); }
};
const calls = (sim, kind) => ['sim-a', 'sim-b'].map(id => sim.count(id, kind));
// The console of the failing endings is part of the test, not of its output.
const quiet = h => { h.m.context.console = Object.assign({}, console, { error() {}, log() {}, warn() {} }); };

test('ten rounds, one lane, no closing statements: ten requests a model and none after', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 10 });
    await h.play(() => h.g.gameStarted);
    await h.linger();
    assert.equal(h.mgr._roundNo, 10);
    assert.deepEqual([calls(sim, 'turn'), calls(sim, 'closing'), calls(sim, 'other')], [[10, 10], [0, 0], [0, 0]]);
    assert.deepEqual([h.ended, h.said], [['manual'], []]);
}));

test('ten rounds with closing statements: one more request a model', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 10, skip: false });
    await h.play(() => !h.ended.length);
    await h.linger();
    assert.deepEqual([calls(sim, 'turn'), calls(sim, 'closing'), calls(sim, 'other')], [[10, 10], [1, 1], [0, 0]]);
    assert.deepEqual([h.ended, h.said], [['manual'], []]);
}));

for (const skip of [true, false]) test(`an ending that always fails (${skip ? 'without' : 'with'} closing statements): no further round, three tries, one message`, withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 3, skip });
    let tries = 0;
    quiet(h);
    h.g.endArenaManually = () => { tries++; throw new Error('broken'); };
    await h.play(() => !h.said.length);
    await h.linger();
    assert.equal(h.g.gameStarted, true, 'it could not be ended, as arranged');
    assert.deepEqual([h.mgr._roundNo, tries, h.said], [3, 3, ['ar.limitEndFailed']]);
    assert.deepEqual([calls(sim, 'turn'), calls(sim, 'closing')], [[3, 3], [0, 0]]);
    assert.match(String(h.mgr._limit.error), /broken/);
    // Whoever else asks for a turn is refused too.
    h.mgr.startTurn(h.mgr.aiControllers[0]);
    await h.linger();
    assert.deepEqual(calls(sim, 'turn'), [3, 3]);
    h.mgr.stop();
}));

test('an ending that fails once is made good by the next try, and nobody is told', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 3, skip: false });
    const end = h.g.endArenaManually;
    let tries = 0;
    quiet(h);
    h.g.endArenaManually = function () { if (++tries === 1) throw new Error('broken'); return end.call(this); };
    await h.play(() => !h.ended.length);
    await h.linger();
    assert.deepEqual([tries, h.ended, h.said], [2, ['manual'], []]);
    assert.deepEqual([calls(sim, 'turn'), calls(sim, 'closing')], [[3, 3], [1, 1]]);
}));

test('two matches in a row: each counts its own rounds', withSim(async (sim, url) => {
    const first = await match(sim, url, { rounds: 4 });
    await first.play(() => first.g.gameStarted);
    await first.linger();
    assert.deepEqual(calls(sim, 'turn'), [4, 4]);
    const second = await match(sim, url, { rounds: 2, realm: first.m });
    await second.play(() => second.g.gameStarted);
    await second.linger();
    assert.deepEqual(calls(sim, 'turn'), [6, 6]);
}));

// A match whose ending fails until `mended`.
const broken = h => { quiet(h); const end = h.g.endArenaManually; h.tries = [];
    h.g.endArenaManually = function () { h.tries.push(h.now); if (!h.mended) throw new Error('broken'); return end.call(this); };
    const turn = h.mgr.updateTurnBased; h.mgr.updateTurnBased = function (now, pausing) { h.now = now; return turn.call(this, now, pausing); }; };
const reached = h => !!(h.mgr._limit && h.mgr._limit.reached);

for (const [what, status, words] of [['a rate limit', 429, 'rate limit exceeded'], ['a refused parameter', 400, "Unsupported parameter: 'temperature'"]])
    test(`the repeat after ${what} is not sent once the last round is over`, withSim(async (sim, url) => {
        const h = await match(sim, url, { rounds: 3 });
        broken(h);
        // Seat a's last answer is held back at the network, so the repeat falls due after the limit.
        const real = h.m.context.fetch;
        let refuse = null, sent = 0;
        h.m.context.fetch = (u, o) => {
            if (h.mgr._roundNo === 3 && JSON.parse(o.body).model === 'sim-a' && ++sent === 1) return new Promise(resolve => {
                refuse = () => resolve({ ok: false, status, headers: { get: () => null }, text: async () => JSON.stringify({ error: { message: words } }) });
            });
            return real(u, o);
        };
        await h.play(() => !refuse);
        h.mgr.aiControllers[0].paused = true;       // the round closes without it
        h.mgr.abortLanes = () => {};                // even if the cut does not reach it
        await h.play(() => !reached(h));
        refuse();
        await new Promise(r => setTimeout(r, 1500));
        await h.linger();
        assert.equal(sent, 1);
        assert.deepEqual(calls(sim, 'turn'), [2, 3]);
        h.mgr.stop();
    }));

for (const fails of [false, true]) test(`two lanes and a slow sign-in: nothing leaves after the last round (${fails ? 'the ending fails' : 'a normal ending'})`, withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 4, lanes: 2 });
    if (fails) broken(h);
    // In the last round seat a has answered and its second lane goes out while b still thinks;
    // that lane's sign-in lasts until after the round has closed.
    let hold = false, open = 0, signedIn = null;
    h.m.context.signIn = () => { if (!hold) return null; hold = false; open++; return new Promise(resolve => { signedIn = resolve; }); };
    h.m.exec('{ const f = OpenAIAIManager.buildAuthHeaders; OpenAIAIManager.buildAuthHeaders = async function (...a) { await signIn(); return f.apply(this, a); }; }');
    const send = h.mgr.sendToOpenAI, a = h.mgr.aiControllers[0];
    h.mgr.sendToOpenAI = function (lane, ...rest) {
        hold = !open && this._roundNo === 4 && (lane.seat || lane) === a && this.seatAnswered(a);
        return send.call(this, lane, ...rest);
    };
    sim.state.delay = (nth, id) => (id === 'sim-b' && h.mgr._roundNo === 4 ? 1000 : 0);
    const real = h.m.context.fetch;
    let late = 0;
    h.m.context.fetch = (u, o) => { if (reached(h)) late++; return real(u, o); };
    await h.play(() => !reached(h));
    assert.equal(open, 1, 'a request was signing in as the limit was reached');
    signedIn();
    await h.linger();
    assert.equal(late, 0);
    h.mgr.stop();
}));

test('a request still out as the ending fails is cut, not paid for to its end', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 3 });
    broken(h);
    const real = h.m.context.fetch;
    let signal = null;
    h.m.context.fetch = (u, o) => {
        if (h.mgr._roundNo !== 3 || JSON.parse(o.body).model !== 'sim-a') return real(u, o);
        signal = o.signal;
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    };
    await h.play(() => !signal);
    h.mgr.aiControllers[0].paused = true;
    await h.play(() => !reached(h));
    assert.equal(signal.aborted, true);
    await h.linger();
    assert.deepEqual(calls(sim, 'turn'), [2, 3]);
    h.mgr.stop();
}));

for (const skip of [true, false]) for (const how of ['by hand', 'by itself']) test(`after the message nobody is asked for a closing statement, when the match ends ${how} (${skip ? 'skipped' : 'wanted'})`, withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 3, skip });
    broken(h);
    await h.play(() => !h.said.length);
    h.mended = true;
    if (how === 'by hand') h.g.endArenaManually();
    else h.g.endArena(h.g.aiManager.aiPlayers[0], 'last_standing');
    await h.play(() => !h.ended.length, 5000);
    await h.linger();
    assert.equal(h.ended.length, 1);
    assert.deepEqual([calls(sim, 'turn'), calls(sim, 'closing'), h.said], [[3, 3], [0, 0], ['ar.limitEndFailed']]);
}));

test('skipped closing statements stay skipped when the match ends by itself between two tries', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 3 });
    broken(h);
    await h.play(() => !h.tries.length);
    h.g.endArena(h.g.aiManager.aiPlayers[0], 'last_standing');
    await h.linger();
    assert.deepEqual([h.ended, h.said, calls(sim, 'closing')], [['last_standing'], [], [0, 0]]);
}));

for (const skip of [true, false]) test(`results that cannot be drawn are said once (${skip ? 'at once' : 'after the closing statements'})`, withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 3, skip });
    quiet(h);
    h.g.ui.showArenaSummary = () => { throw new Error('broken'); };
    await h.play(() => !h.said.length, 8000);
    await h.linger();
    assert.deepEqual([h.said, h.g.gameStarted, h.mgr._stopped], [['ar.limitEndFailed'], false, true]);
    assert.deepEqual([calls(sim, 'turn'), calls(sim, 'closing')], [[3, 3], skip ? [0, 0] : [1, 1]]);
}));

test('the message stays on the page until it is clicked', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 2 }), doc = h.m.context.document, find = doc.getElementById;
    const el = { hidden: true, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
    doc.getElementById = function (id) { return id === 'appNotice' ? el : find.call(this, id); };
    broken(h);
    await h.play(() => el.hidden);
    await h.linger();
    assert.deepEqual([el.hidden, el.attrs.role, h.said], [false, 'alert', []]);
    assert.match(el.textContent, /ar\.limitEndFailed/);
    el.onclick();
    assert.equal(el.hidden, true);
    h.mgr.stop();
}));

test('leaving the wait for the closing statements: broken results are said there too', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 2, skip: false });
    quiet(h);
    h.g.ui.showArenaSummary = () => { throw new Error('broken'); };
    await h.play(() => !h.g._skipFinalWords);
    h.g._skipFinalWords();
    await h.linger();
    assert.deepEqual(h.said, ['ar.limitEndFailed']);
}, { delay: (nth, id, kind) => (kind === 'closing' ? 5000 : 0) }));

test('the tries are 1.5 s apart, and a turn past the limit is refused before it is marked as reached', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 2 });
    broken(h);
    await h.play(() => !h.said.length);
    assert.equal(h.tries.length, 3);
    for (let i = 1; i < 3; i++) assert.ok(h.tries[i] - h.tries[i - 1] >= 1500, String(h.tries));
    h.mgr._limit.reached = false;
    h.mgr._roundNo = 3;
    let sent = 0;
    h.mgr.sendToOpenAI = async () => { sent++; return null; };
    h.mgr.startTurn(h.mgr.aiControllers[0]);
    assert.equal(sent, 0);
    h.mgr.stop();
}));

test('a real-time match after one with a limit is not held back by it', withSim(async (sim, url) => {
    const first = await match(sim, url, { rounds: 2 });
    await first.play(() => first.g.gameStarted);
    await first.linger();
    sim.reset();
    const live = await match(sim, url, { rounds: 2, turnBased: false, realm: first.m });
    await live.play(() => calls(sim, 'turn').some(n => n < 6));
    assert.equal(live.g.gameStarted, true);
    assert.ok(calls(sim, 'turn').every(n => n >= 6), String(calls(sim, 'turn')));
    live.mgr.stop();
}));

// A seat that loses everything in the middle of the match, by the game's own rule.
const ruin = (h, i) => { const ai = h.mgr.aiControllers[i].aiPlayer; ai.units.forEach(u => { u.health = 0; }); ai.buildings.forEach(b => { b.health = 0; });
    assert.equal(h.g.isPlayerEliminated(ai), true); };

for (const skip of [true, false]) test(`a seat defeated during the match: ${skip ? 'no request for a closing statement, then or at the end' : 'one closing statement, as before'}`, withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 6, skip, bots: 1 });
    await h.play(() => h.mgr._roundNo < 3);
    ruin(h, 0);
    await h.play(() => !h.mgr.aiControllers[0].defeated);
    await h.play(() => calls(sim, 'closing')[0] < (skip ? 0 : 1), 3000);
    assert.equal(h.g.gameStarted, true, 'the match goes on without it');
    assert.deepEqual(calls(sim, 'closing'), [skip ? 0 : 1, 0]);
    await h.play(() => !h.ended.length);
    await h.linger();
    assert.deepEqual([calls(sim, 'closing'), calls(sim, 'turn')[1], h.ended], [skip ? [0, 0] : [1, 1], 6, ['manual']]);
    assert.ok(calls(sim, 'turn')[0] <= 3, 'no turn is asked of it either');
}));

test('a defeated seat stays unasked when the match is won before the limit', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 50 });
    await h.play(() => h.mgr._roundNo < 3);
    ruin(h, 0);
    await h.play(() => !h.ended.length, 8000);
    await h.linger();
    assert.deepEqual([h.ended, calls(sim, 'closing')[0]], [['last_standing'], 0]);
}));

test('without a limit "skip closing statements" does nothing, as its box says', withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: null, bots: 1 });
    await h.play(() => h.mgr._roundNo < 3);
    ruin(h, 0);
    await h.play(() => calls(sim, 'closing')[0] < 1, 5000);
    assert.equal(calls(sim, 'closing')[0], 1);
    h.mgr.stop();
}));

// A harness seat is played over the hub; here the hub's page end is a list of what it was told.
for (const survey of [false, true]) test(`a defeated harness seat ${survey ? 'keeps its closing message when a questionnaire follows it' : 'is told once that the match is over, and asked nothing'}`, withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 6, bots: 1 });
    await h.play(() => h.mgr._roundNo < 2);
    const seat = h.mgr.aiControllers[0], told = [], words = [];
    seat.model = Object.assign({}, seat.model, { provider: 'mcp', mcpToken: 'seat-1' });
    const link = { over: (token, result) => told.push([token, result.defeated]), finalWord: async token => { words.push(token); return 'gg'; } };
    h.mgr.mcpLink = () => link;
    h.m.context.WarMcpLink = Object.assign(function () {}, { shared: () => link });
    h.mgr.postMatchSurveyActive = () => survey;
    h.mgr.runSeatEvaluation = async () => null;
    ruin(h, 0);
    h.mgr.markDefeated(seat);
    await tick();
    await h.linger();
    h.mgr.stop();
    assert.deepEqual([told, words], survey ? [[], ['seat-1']] : [[['seat-1', true]], []]);
}));

for (const how of ['won', 'ended by hand']) test(`a request still signing in as the match is ${how} before the limit is not sent`, withSim(async (sim, url) => {
    const h = await match(sim, url, { rounds: 9 });
    let signedIn = null;
    await h.play(() => h.mgr._roundNo < 3);
    h.m.context.signIn = () => new Promise(resolve => { signedIn = resolve; });
    h.m.exec('{ const f = OpenAIAIManager.buildAuthHeaders; OpenAIAIManager.buildAuthHeaders = async function (...a) { await signIn(); return f.apply(this, a); }; }');
    await h.play(() => !signedIn);
    h.g.ui.showArenaSummary = () => h.ended.push(how);
    h.mgr.collectFinalWords = () => null;           // only the turn is looked at here
    const before = calls(sim, 'turn');
    if (how === 'won') h.g.endArena(h.g.aiManager.aiPlayers[1], 'last_standing'); else h.g.endArenaManually();
    signedIn();
    await h.linger();
    assert.deepEqual([h.ended, calls(sim, 'turn'), h.mgr._limit.reached], [[how], before, undefined]);
}));
