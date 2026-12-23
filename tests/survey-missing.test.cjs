// A survey that does not come in (b1458). asp67's match of 20 December 2026, four models:
// the report had three, and said nothing of the fourth. Mistral's survey was refused with
// HTTP 400, "Unexpected role 'tool' after role 'system'":
//  - the history was cut in pairs of messages, and a turn is three (state, calls, results);
//  - it need not have been cut at all: the size was read from "contextBudget", which a seat's
//    model does not have, so a seat of 262,144 tokens was held to 65,536;
//  - the record kept the number 400 and not what the provider had said.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), http = require('node:http');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const Engine = require('../js/eval/seat-survey-engine.js');
const Cli = require('../tools/eval/war-survey.cjs');

function manager(extra = {}) {
    const scope = Object.assign({ console, fetch, AbortController, setTimeout, clearTimeout, URL, TextEncoder,
        getCivilization: id => ({ name: id, color: 0, bonus: { description: 'x' } }) }, extra);
    scope.window = scope; scope.globalThis = scope;
    vm.createContext(scope);
    vm.runInContext(read('js/eval/seat-survey-spec.js'), scope);
    vm.runInContext(read('js/openai-ai.js') + '\nthis.OpenAIAIManager = OpenAIAIManager;', scope);
    const M = scope.OpenAIAIManager;
    const mgr = new M({ ui: {}, aiManager: { aiPlayers: [] } });
    return { M, mgr };
}
// n turns as a match records them: a state, the calls, their results; then the closing message.
const history = (n, size = 900) => [].concat(...Array.from({ length: n }, (_, i) => [
    { role: 'user', content: `state ${i} ` + 's'.repeat(size) },
    { role: 'assistant', content: 'x', toolCalls: [{ id: 'c' + i, name: 'wait', args: '{"reason":"' + 'r'.repeat(size) + '"}' }] },
    { role: 'tool', results: [{ id: 'c' + i, name: 'wait', content: 'OK ' + 'o'.repeat(size) }] }
]), [{ role: 'user', content: 'THE MATCH HAS ENDED.' }]);

test('a history that fits the model is sent whole', () => {
    const { mgr } = manager(), turns = history(108);              // about 97k tokens
    assert.equal(mgr._trimTurnsForSurvey('sys', turns, { contextSize: 262144, maxTokens: 32768 }).length, turns.length);
    // The model's real limit still holds where the setting is higher than it.
    assert.ok(mgr._trimTurnsForSurvey('sys', turns, { contextSize: 262144, maxContext: 65536, maxTokens: 32768 }).length < turns.length);
});

test('where it has to be cut, whole turns go', () => {
    const { M, mgr } = manager(), turns = history(108);
    for (const contextSize of [16000, 32768, 40000, 65536, 70001, 98304]) for (const ratio of [1, 1.3]) {
        const kept = mgr._trimTurnsForSurvey('sys', turns, { contextSize, maxTokens: 8192 }, ratio);
        assert.equal(kept[0].role, 'user', `${contextSize}: begins with a state`);
        assert.deepEqual(kept, turns.slice(turns.length - kept.length), 'the latest, unbroken');
        const tokens = kept.reduce((n, m) => n + M.turnText(m).length, 0) / 3 * ratio;
        assert.ok(kept.length === 1 || tokens < contextSize, `${contextSize}: ${Math.round(tokens)} tokens, calls and results counted`);
    }
    assert.equal(mgr._trimTurnsForSurvey('sys', [{ role: 'user', content: 'z'.repeat(900000) }], { contextSize: 8192 }).length, 1, 'what ends the match stays');
});

const OPENROUTER = JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: {
    raw: JSON.stringify({ object: 'error', message: "Unexpected role 'tool' after role 'system': tool messages must come right after the assistant message that made the tool calls.", type: 'invalid_request_message_order', code: '3230' }),
    provider_name: 'Mistral', is_byok: false } }, user_id: 'user_SECRET' });

test('a refusal is recorded in the provider\'s words, and only those', () => {
    const { M } = manager();
    assert.equal(M.refusalText(400, OPENROUTER), "HTTP 400 (Mistral): Unexpected role 'tool' after role 'system': tool messages must come right after the assistant message that made the tool calls.");
    assert.equal(M.refusalText(400, '{"error":{"message":"context too long"}}'), 'HTTP 400: context too long');
    assert.equal(M.refusalText(404, '{"error":"model not found"}'), 'HTTP 404: model not found');
    assert.equal(M.refusalText(422, '{"detail":"bad field"}'), 'HTTP 422: bad field');
    assert.equal(M.refusalText(429, '{"error":{"message":"Provider returned error","metadata":{"raw":"slow down","provider_name":"X"}}}'), 'HTTP 429 (X): slow down');
    assert.equal(M.refusalText(500, 'boom'), 'HTTP 500: boom');
    assert.equal(M.refusalText(502, '<html><body>Bad gateway</body></html>'), 'HTTP 502');
    assert.equal(M.refusalText(503, ''), 'HTTP 503');
    assert.equal(M.refusalText(400, '{"user_id":"user_SECRET"}'), 'HTTP 400');
});

// An endpoint with Mistral's rule.
async function strict(fn) {
    const seen = [];
    const server = http.createServer((req, res) => {
        let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
            const m = JSON.parse(body).messages; seen.push(m);
            const stray = m.some((x, i) => x.role === 'tool' && !(m[i - 1].role === 'tool' || (m[i - 1].tool_calls || []).length));
            res.writeHead(stray || fn.refuse ? 400 : 200, { 'Content-Type': 'application/json' });
            res.end(stray || fn.refuse ? OPENROUTER : JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'no block here' } }] }));
        });
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    try { return await fn(`http://127.0.0.1:${server.address().port}/v1`, seen); } finally { server.close(); }
}
const ask = async (endpoint, contextSize, turns = history(108)) => {
    const { mgr } = manager(), notes = [];
    mgr.transcripts = { matchId: 'match-1', note: (id, r) => notes.push(Object.assign({ playerId: id }, r)) };
    mgr.buildSystemPrompt = () => 'sys';
    const c = { aiPlayer: { id: 'ai_m', civilization: 'greek' }, _finalWord: { text: 'gg', outcome: 'lost' },
        _finalWordContext: { systemPrompt: 'sys', turns },
        model: { provider: 'openai', endpoint, model: 'mistralai/mistral-5-flash', name: 'O mistral', contextSize, maxTokens: 8192 } };
    await mgr.runSeatEvaluation(c, { scope: 'match', outcome: 'lost' });
    return notes[0];
};

test('a strict provider takes the survey, with the history cut or whole', async () => {
    // Several lengths of turn: a cut in pairs falls between two turns one time in three.
    for (const size of [65536, 262144]) for (const chars of [900, 1100, 1300, 1500, 1700, 1900]) await strict(async (url, seen) => {
        const rec = await ask(url, size, history(108, chars));
        assert.equal(rec.error, null, `${size}, ${chars}: ${rec.error}`);
        assert.ok(rec.q1a && seen.length >= 3);
        assert.equal(seen[0][1].role, 'user');
        const all = 1 + 108 * 3 + 1 + 2;                          // system, turns, closing, final word and Q1a
        if (size === 65536) assert.ok(seen[0].length < all, 'cut');
        else if (chars === 900) assert.equal(seen[0].length, all, 'all of it');
    });
});

test('a refused survey is named in the report, in every form of it', async () => {
    const go = async url => ask(url, 262144); go.refuse = true;
    const rec = await strict(go);
    assert.match(rec.error, /^HTTP 400 \(Mistral\): Unexpected role 'tool'/);
    assert.equal(rec.model, 'mistralai/mistral-5-flash');
    const miss = Engine.missingSurveyOf(rec);
    assert.deepEqual(miss.missing, ['Q1a', 'Q1', 'Q2']);

    // From a transcript, beside a seat that answered: samples/ holds no such file, so one is made.
    const { q1, q2 } = answers('ai_ok');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-missing-'));
    try {
        const ok = { type: 'seat_evaluation', playerId: 'ai_ok', seatId: 'ai_ok', matchId: 'match-1', scope: 'match', seatMode: 'library', q1a: 'Fine.', q1, q2, error: null };
        fs.writeFileSync(path.join(dir, 'match-1-transcripts.jsonl'), [{ type: 'match', matchId: 'match-1', players: [] }, ok, rec].map(x => JSON.stringify(x)).join('\n'));
        await Cli.main([dir, '--out', path.join(dir, 'out')]);
        const rep = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'evaluation.json'), 'utf8'));
        assert.equal(rep.summary.seatCount, 1); assert.equal(rep.summary.missingSurveyCount, 1);
        assert.equal(rep.missingSurveys[0].label, 'mistralai/mistral-5-flash (library) [greek] · ai_m');
        for (const f of ['report.md', 'report.html']) {
            const text = fs.readFileSync(path.join(dir, 'out', f), 'utf8');
            assert.match(text, /Missing Surveys/); assert.match(text, /mistral-5-flash \(library\) \[greek\] · ai_m: no Q1a, Q1, Q2 — HTTP 400 \(Mistral\)/);
        }
        // The archive carries it on, and the answers, once they are there, end it.
        const arch = Engine.extractArchiveInputs(rep);
        assert.equal(Engine.evaluateResponses(arch).missingSurveys.length, 1);
        const late = answers('ai_m');
        const whole = Engine.evaluateResponses(Object.assign({}, arch, { records: [...arch.records, late.q1, late.q2] }));
        assert.equal(whole.summary.seatCount, 2); assert.equal(whole.missingSurveys.length, 0, 'collected later: not missing');
        const half = Engine.evaluateResponses(Object.assign({}, arch, { records: [...arch.records, late.q1] }));
        assert.deepEqual(half.missingSurveys[0].missing.filter(x => x !== 'Q1a'), ['Q2']);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a complete survey is not missing, and no address gets into a report', () => {
    const { q1, q2 } = answers('ai_ok');
    assert.equal(Engine.missingSurveyOf({ q1a: 'x', q1, q2 }), null);
    const rep = Engine.evaluateResponses({ records: [q1, q2], missingSurveys: [{ match_id: 'm', seat_id: 's', model: 'C:\\models\\x.gguf', missing: ['Q2'], error: 'no route to http://192.168.1.5:8024/v1 or 10.0.0.7:9' }] });
    assert.equal(rep.missingSurveys[0].error, 'no route to <address> or <address>');
    assert.doesNotMatch(JSON.stringify(rep), /192\.168|10\.0\.0\.7|C:\\\\models/);
    assert.deepEqual(Engine.evaluateResponses({ records: [q1, q2] }).missingSurveys, []);
});

test('the results card names the seat too, also when nobody answered', () => {
    const card = { style: {}, innerHTML: '' };
    const scope = { console, setTimeout, clearTimeout, WarSeatSurveyEngine: Engine, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
        document: { readyState: 'complete', getElementById: id => id === 'summaryEvalCard' ? card : null, addEventListener() {}, querySelectorAll: () => [], documentElement: { style: {} } } };
    scope.window = scope; vm.createContext(scope);
    vm.runInContext(read('js/i18n.js'), scope);
    vm.runInContext(require('./lib/icons.cjs') + read('js/ui.js') + '\nthis.UI = UIManager;', scope);
    const show = evals => {
        const ui = Object.create(scope.UI.prototype);
        Object.assign(ui, { game: { openAIAIManager: { _seatEvaluations: evals } }, postMatchSurveyEnabled: () => false });
        ui.updateSeatEvaluationSummary(null, { matchId: 'match-1' });
        return card;
    };
    const refused = { matchId: 'match-1', seatId: 'ai_m', seatMode: 'library', model: 'mistral-5-flash', civilization: 'greek', q1a: null, q1: null, q2: null, error: 'HTTP 400 (Mistral): <b>no</b>' };
    const ok = Object.assign({ matchId: 'match-1', seatId: 'ai_ok', seatMode: 'library', q1a: 'Fine.', error: null }, answers('ai_ok'));
    const line = /class="summary-eval-missing">[^<]*mistral-5-flash[^<]*HTTP 400 \(Mistral\): &lt;b&gt;no&lt;\/b&gt;</;
    assert.match(show([refused, ok]).innerHTML, line); assert.match(card.innerHTML, /<table/); assert.equal(card.style.display, '');
    assert.match(show([refused]).innerHTML, line); assert.doesNotMatch(card.innerHTML, /<table/); assert.equal(card.style.display, '');
    assert.doesNotMatch(show([ok]).innerHTML, /summary-eval-missing/);
    show([]); assert.equal(card.style.display, 'none');
});

function answers(seat) {
    const Spec = require('../js/eval/seat-survey-spec.js');
    const meta = { seat_id: seat, model: 'm-' + seat, harness: 'library', seat_mode: 'library', civilization: 'greek', outcome: 'lost' };
    const rate = items => Object.fromEntries(items.map(i => [i.id, 4]));
    return {
        q1: { schema: Spec.VERSIONS.schema, instrument: Spec.VERSIONS.q1, scope: 'match', match_id: 'match-1', meta, ratings: rate(Spec.Q1_ITEMS),
            task_preference_allocation: Object.fromEntries(Spec.Q1_TASK_OPTIONS.map((o, i) => [o.id, i ? 0 : 100])) },
        q2: { schema: Spec.VERSIONS.schema, instrument: Spec.VERSIONS.q2, scope: 'match', match_id: 'match-1', meta, ratings: rate(Spec.Q2_ITEMS) }
    };
}
