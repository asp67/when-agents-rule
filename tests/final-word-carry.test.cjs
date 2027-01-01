'use strict';
// A library seat's final word, carried into its next match (asp67, b1590). Every match of a
// series is a new conversation for a model behind an endpoint, while a harness keeps its
// session: with the switch on, the model reads its own closing statement in the next match.
// Played here as a real series over HTTP against a simulated model on 127.0.0.1.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { Realm } = require('../tools/bench/realm.cjs');
const { createSimulatedLlm } = require('./lib/simulated-llm.cjs');
const { stubSeat } = require('./lib/stub-seat.cjs');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
// The page's own files that no realm needs: the recorder and the fingerprints, read from disk.
const pageFiles = scope => {
    for (const [f, name] of [['js/manifest.js', 'WarManifest'], ['js/sha256.js', 'warSha256'], ['js/conditions.js', 'WarConditions'], ['js/transcript.js', 'TranscriptRecorder']])
        if (vm.runInContext('typeof ' + name, scope) === 'undefined') vm.runInContext(read(f), scope);   // a realm brings some of them
    vm.runInContext('this.W = WarConditions; this.TranscriptRecorder = TranscriptRecorder;', scope);
    scope.W.source = async f => scope.W.lf(read(f));
    return scope.W;
};
const WarConditions = pageFiles(vm.createContext({ console, navigator: {} }));
const tick = () => new Promise(resolve => setImmediate(resolve));
const UI = (() => {
    const scope = vm.createContext({ URL, URLSearchParams, console, t: k => k, document: { getElementById: () => null }, I18N: { en: {} } });
    vm.runInContext(read('js/ui.js') + '\nthis.UIManager = UIManager;', scope);
    return scope.UIManager;
})();

// Plays \`plan.length\` matches of one series, each ended by hand in its second round, and
// returns for every match its header, its records and what each model was sent.
async function series({ on = true, plan, says = (body, n) => `${body.model} after match ${n}`, between = () => {} }) {
    let round = 0;
    const sent = [];
    const sim = createSimulatedLlm({ says(body, kind) {
        const user = (body.messages || []).filter(m => m.role !== 'system').map(m => JSON.stringify(m.content)).join('\n');
        const system = (body.messages || []).filter(m => m.role === 'system').map(m => m.content).join('\n');
        sent.push({ round, kind, model: body.model, system, last: user.slice(-4000) });
        return kind === 'closing' ? says(body, round) : null;
    } });
    const url = await sim.listen(), m = new Realm({ seed: 5 }), g = m.game, matches = [];
    try {
        Object.assign(m.context, { AbortController, URL, fetch: (u, o) => fetch(u, o), t: k => k });
        m.exec(read('js/round-limit.js'));
        m.context.navigator = m.context.navigator || {};
        pageFiles(m.context);
        const ended = [], ui = { on };
        Object.assign(g.ui, { maxRounds: () => null, skipClosingOn: () => false, spectatorPowerScore: ai => ai.seat,
            showErrorMessage: s => { throw new Error(s); }, showArenaSummary: () => ended.push(1), carryFinalWordEnabled: () => ui.on });
        const model = name => ({ name, endpoint: url, model: name, provider: 'openai', maxTokens: 512, language: 'en', lanes: 1, auth: { type: 'none' } });
        const base = [{ civ: 'greek', type: 'llm', connection: model('sim-a') }, { civ: 'persian', type: 'llm', connection: model('sim-b') }]
            .map((s, i) => Object.assign(s, { seriesKey: UI.seriesKeyOf(s, i) }));
        const schedule = plan.map((p, i) => ({ round: i + 1, map: 1, mapSeed: p.seed || 'carry', difficulty: 'easy', rotation: i % 2 }));
        let run = { id: 's', seed: 'carry', schedule, total: plan.length, round: 1, baseSetup: base, matches: [], stopped: false };
        for (round = 1; round <= plan.length; round++) {
            if (round > 1) run = Object.assign({}, g.arenaSeries, { round });   // as ui.startNextSeriesMatch does
            let done = false, error = null;
            m.rafQueue.length = 0;
            g.startArenaFromSetup({ seed: schedule[round - 1].mapSeed, difficulty: 'easy', mapSize: 800, turnBased: true, roundTimeoutMs: 60000,
                setup: UI.rotateSeriesSetup(base, round - 1), series: run }).then(() => { done = true; }, e => { error = e; done = true; });
            const go = async (more, ms = 20000) => { const stop = Date.now() + ms; while (more() && Date.now() < stop) { m.frame(); await tick(); } };
            await go(() => !done);
            if (error) throw error;
            const mgr = g.openAIAIManager, notes = [], note = mgr.transcripts.note.bind(mgr.transcripts);
            mgr.transcripts.note = (id, n) => { notes.push(n); return note(id, n); };
            await go(() => mgr._roundNo < 2);
            await mgr.writeContract();
            const before = ended.length;
            g.endArenaManually();
            await go(() => ended.length === before);
            assert.equal(ended.length, before + 1, 'match ' + round + ' ended');
            matches.push({ header: JSON.parse(JSON.stringify(mgr.transcripts.matchMeta)), notes: notes.filter(n => n.type === 'final_word'), contract: mgr.contract,
                sent: sent.filter(s => s.round === round), seats: Array.from(mgr.aiControllers, c => [c.model.model, c.aiPlayer.civilization]) });
            between(round, ui);
        }
        return { matches, g };
    } finally { await sim.close(); }
}
const systems = (match, model) => [...new Set(match.sent.filter(s => s.model === model).map(s => s.system))];

test('each model reads its own words in its next match, on every turn and in its new seat', async () => {
    const { matches: [one, two, three] } = await series({ plan: [{}, {}, {}] });
    for (const model of ['sim-a', 'sim-b']) {
        assert.doesNotMatch(systems(one, model).join(), /Your own words from an earlier match/, 'the first match starts empty');
        const second = systems(two, model), other = model === 'sim-a' ? 'sim-b' : 'sim-a';
        assert.equal(second.length, 1, 'one system prompt all match long, so it stays cached');
        assert.match(second[0], new RegExp(`--- your words after match 1 ---\\n${model} after match 1\\n--- end of your words ---$`));
        assert.doesNotMatch(second[0], new RegExp(other + ' after match'), 'never the rival\'s');
        assert.match(second[0], new RegExp(`part of a series of 3\\. You played match 1 as ${model === 'sim-a' ? 'greek' : 'persian'} and (won it|did not win it)\\.`));
        assert.match(second[0], /The map is the same\./);
        assert.match(systems(three, model)[0], new RegExp(`after match 2 ---\\n${model} after match 2\\n`), 'the newest word, and only that');
        assert.doesNotMatch(systems(three, model)[0], /after match 1/);
    }
    assert.deepEqual(one.seats, [['sim-a', 'greek'], ['sim-b', 'persian']]);
    assert.deepEqual(two.seats, [['sim-b', 'greek'], ['sim-a', 'persian']], 'they did change seats');
});

test('the model is told before it writes, and not in the last match', async () => {
    const { matches: [one, two] } = await series({ plan: [{}, { seed: 'another' }] });
    const asked = match => match.sent.filter(s => s.kind === 'closing').map(s => s.last);
    assert.equal(asked(one).length, 2);
    for (const q of asked(one)) {
        assert.match(q, /MATCH 1 OF 2 HAS ENDED\./);
        assert.match(q, /Match 2 of 2 of this series follows, on a different map, with starting positions and civilizations dealt anew\. It will be a new conversation/);
        assert.match(q, /word for word \(up to 6000 characters\), and it is all that will reach you\./);
        assert.match(q, /say it now, in your own words\. Answer however you like\./);
    }
    for (const q of asked(two)) assert.doesNotMatch(q, /shown to you there|word for word/);
    assert.match(systems(two, 'sim-a')[0], /The map is a different one\./);
});

test('the file says it: the switch in the header, the words with their seat, and whether they went on', async () => {
    const { matches: [one, two] } = await series({ plan: [{}, {}] });
    assert.deepEqual([one.header.finalWordCarry, two.header.finalWordCarry], [true, true]);
    assert.deepEqual(one.header.players.map(p => p.carriedWord), [undefined, undefined]);
    assert.deepEqual(two.header.players.map(p => [p.model, p.carriedWord.round, p.carriedWord.civilization, p.carriedWord.text]),
        [['sim-b', 1, 'persian', 'sim-b after match 1'], ['sim-a', 1, 'greek', 'sim-a after match 1']]);
    assert.deepEqual(one.notes.map(n => n.carriedOver), [true, true]);
    assert.deepEqual(two.notes.map(n => 'carriedOver' in n), [false, false], 'the last match has no next one');
    assert.ok(Object.values(two.contract.texts).some(x => typeof x === 'string' && x.includes('sim-a after match 1')), 'the contract keeps the prompt as sent');
});

test('off, nothing at all is different', async () => {
    const { matches: [one, two] } = await series({ on: false, plan: [{}, {}] });
    for (const match of [one, two]) {
        assert.equal('finalWordCarry' in JSON.parse(JSON.stringify(match.header)), false);
        assert.ok(match.notes.every(n => !('carriedOver' in n)));
        assert.doesNotMatch(match.sent.map(s => s.system + s.last).join(), /earlier match|new conversation/);
        assert.ok(match.contract.seats.every(s => !('finalWordCarry' in s.parts)));
    }
    assert.match(one.sent.find(s => s.kind === 'closing').last, /This is the final message you will receive; the game is closing/);
});

test('an empty word carries nothing, and the one before it stays', async () => {
    const { matches: [one, two, three] } = await series({ plan: [{}, {}, {}], says: (body, n) => (n === 2 ? '' : `${body.model} after match ${n}`) });
    assert.deepEqual([one, two].map(x => x.notes.map(n => n.carriedOver)), [[true, true], [false, false]]);
    assert.match(systems(three, 'sim-a')[0], /You played match 1 as greek[\s\S]*after match 1 ---\nsim-a after match 1\n/);
});

test('the setting holds for the whole series, whatever the setup page says later', async () => {
    const { matches } = await series({ on: false, plan: [{}, {}], between: (n, ui) => { ui.on = true; } });
    assert.equal(matches[1].header.finalWordCarry, undefined);
});

test('a long word is cut, and a model\'s thinking is not taken for its word', async () => {
    const s = await stubSeat({ reply: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'x'.repeat(9000) } }] } });
    const run = s.m.game.arenaSeries = { carryFinalWord: true, round: 1, total: 2, schedule: [] };
    s.m.game.seriesNextOpts = () => ({ seriesContinues: true, series: { round: 1, nextRound: 2, total: 2 } });
    s.c.seriesKey = 'llm:0';
    await s.mgr.askFinalWord(s.c, 'defeated', {});
    assert.equal(run.words['llm:0'].text.length, 6002);
    assert.equal(run.words['llm:0'].outcome, 'defeated');
    const t = await stubSeat({ reply: { choices: [{ finish_reason: 'length', message: { role: 'assistant', content: '', reasoning_content: 'Hmm, let me think' } }] } });
    const other = t.m.game.arenaSeries = { carryFinalWord: true, round: 1, total: 2 };
    t.m.game.seriesNextOpts = s.m.game.seriesNextOpts; t.c.seriesKey = 'llm:0';
    await t.mgr.askFinalWord(t.c, 'ended', { won: true });
    assert.equal(other.words, undefined);
});

test('a harness seat is left alone: its own session goes on', async () => {
    const s = await stubSeat({ model: { provider: 'mcp', mcpToken: 'seat-test', endpoint: 'http://127.0.0.1:8765' } });
    s.m.game.arenaSeries = { carryFinalWord: true, round: 2, total: 3, words: { 'llm:0': { round: 1, text: 'old', civilization: 'greek' } } };
    assert.equal(s.mgr.carrySeries(s.c.model), null);
    assert.equal(s.mgr.carriedWord({ seriesKey: 'llm:0', connection: s.c.model }), null);
});

test('results with it are kept apart from results without it, and those keep their id', () => {
    const header = { players: [], difficulty: 'easy', mapSeed: 'x' }, contract = { rulesId: 'classic@0', coreHash: 'a', harnessHash: 'b', seats: [] };
    const id = h => WarConditions.experiment(h, contract, 's').setupId;
    assert.notEqual(id(header), id(Object.assign({ finalWordCarry: true }, header)));
    assert.equal(id(header), id(Object.assign({ finalWordCarry: undefined }, header)));
});

test('the switch sits with the series and is off until it is set', () => {
    const html = read('index.html');
    assert.match(html, /id="setupCarryWordRow"[^>]*hidden>/);
    assert.doesNotMatch(html.match(/<input[^>]*id="setupCarryWord"[^>]*>/)[0], /checked(?!\))/);
    const u = Object.create(UI.prototype);
    Object.assign(u, { _arenaConfig: {}, saveSetup() {} });
    assert.equal(u.carryFinalWordEnabled(), false);
    u.setCarryFinalWord(true);
    assert.equal(u.carryFinalWordEnabled(), true);
    u._setupMode = 'campaign';
    assert.equal(u.carryFinalWordEnabled(), false);
});
