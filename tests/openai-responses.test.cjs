// OpenAI's own API in its newer protocol, /v1/responses (b1586). On Chat Completions it
// refuses GPT-6.3 Astra the tools together with a thinking level, and a match answered that
// by leaving the level out: a seat set to high would have played without it.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const S = require('../tools/bench/scenario.cjs');
const B = require('../tools/bench/bundle.cjs');
const { modelPolicy } = require('../tools/bench/runner.cjs');

const plain = x => JSON.parse(JSON.stringify(x));
const OPENAI = 'https://api.openai.com/v1', ASTRA = 'gpt-6.3-astra';
function load(more) {
    const scope = vm.createContext(Object.assign({ URL, console: { log() {}, warn() {}, error() {} }, AbortController, setTimeout, clearTimeout }, more));
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/openai-ai.js'), 'utf8') + '\nthis.M=OpenAIAIManager;', scope);
    return scope.M;
}
const TURNS = [{ role: 'user', content: 'state' },
    { role: 'assistant', content: 'On it.', toolCalls: [{ id: 'c1', name: 'plan', args: '{"objective":"x"}' }, { id: 'c2', name: 'wait', args: '' }] },
    { role: 'tool', results: [{ id: 'c1', name: 'plan', content: 'OK' }, { id: 'c2', name: 'wait', content: 'OK - waited' }] },
    { role: 'user', content: 'next state' }];
const HIGH = { reasoning: 'high', thinkingSend: 'openai', maxTokens: 32768 };

// What OpenAI refuses, as it does: unknown fields, a nested tool, a result without its call
// and a call without its result.
function refusalOf(body) {
    const known = ['model', 'instructions', 'input', 'store', 'max_output_tokens', 'temperature', 'top_p', 'tools', 'tool_choice', 'reasoning', 'prompt_cache_options'];
    const extra = Object.keys(body).find(k => !known.includes(k));
    if (extra) return `Unknown parameter: '${extra}'.`;
    for (const t of body.tools || []) if (t.type !== 'function' || !t.name || t.function || !t.parameters) return "Missing required parameter: 'tools[0].name'.";
    const ids = type => body.input.filter(i => i.type === type).map(i => i.call_id).sort();
    if (JSON.stringify(ids('function_call')) !== JSON.stringify(ids('function_call_output'))) return 'No tool output found for function call.';
    for (const i of body.input) if (i.type === 'function_call' && (typeof i.arguments !== 'string' || i.id)) return "Invalid type for 'input[0].arguments'.";
    return null;
}
const reply = (output, more) => Object.assign({ id: 'resp_1', object: 'response', status: 'completed', error: null, incomplete_details: null, output,
    usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 1000 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 250 }, total_tokens: 1500 } }, more);
const THOUGHT = { id: 'rs_1', type: 'reasoning', summary: [{ type: 'summary_text', text: 'First food.' }, { type: 'summary_text', text: 'Then wood.' }], encrypted_content: 'xyz' };
const CALL = { id: 'fc_1', type: 'function_call', call_id: 'call_9', name: 'wait', arguments: '{"reason":"r"}', status: 'completed' };

test('only OpenAI itself is spoken to in the new protocol, with or without the browser\'s URL', () => {
    for (const M of [load(), load({ URL: undefined })]) {
        for (const e of [OPENAI, OPENAI + '/', 'https://eu.api.openai.com/v1', 'HTTPS://API.OPENAI.COM/v1']) assert.equal(M.speaksResponses('openai', e), true, e);
        for (const e of ['https://openrouter.ai/api/v1', 'http://localhost:8080/v1', 'https://x.openai.azure.com/openai/v1', 'https://api.openai.com.example.org/v1',
            'https://example.org/api.openai.com/v1', '', null]) assert.equal(M.speaksResponses('openai', e), false, String(e));
        assert.equal(M.speaksResponses('anthropic', OPENAI), false);
    }
});

test('a turn: tools and "high" in one request, calls and results as items of their own', () => {
    const M = load(), req = M.buildChatRequest('openai', OPENAI, ASTRA, 'sys', TURNS, HIGH), b = plain(req.body);
    assert.equal(req.url, OPENAI + '/responses');
    assert.equal(refusalOf(b), null);
    assert.deepEqual(b.reasoning, { effort: 'high', summary: 'auto' });
    assert.deepEqual([b.model, b.instructions, b.max_output_tokens, b.store, b.tool_choice], [ASTRA, 'sys', 32768, false, 'auto']);
    assert.deepEqual(b.input, [{ role: 'user', content: 'state' }, { role: 'assistant', content: 'On it.' },
        { type: 'function_call', call_id: 'c1', name: 'plan', arguments: '{"objective":"x"}' }, { type: 'function_call', call_id: 'c2', name: 'wait', arguments: '{}' },
        { type: 'function_call_output', call_id: 'c1', output: [{ type: 'input_text', text: 'OK' }] },
        { type: 'function_call_output', call_id: 'c2', output: [{ type: 'input_text', text: 'OK - waited', prompt_cache_breakpoint: { mode: 'explicit' } }] },
        { role: 'user', content: 'next state' }]);
    // The very tools every other seat gets, and not rewritten by OpenAI.
    assert.deepEqual(b.tools.map(t => [t.name, t.description, t.parameters]), plain(M.TOOLS).map(t => [t.function.name, t.function.description, t.function.parameters]));
    assert.ok(b.tools.every(t => t.strict === false));
    // Nothing chosen, nothing sent.
    const none = plain(M.buildChatRequest('openai', OPENAI, ASTRA, 'sys', TURNS, {}).body);
    for (const k of ['reasoning', 'temperature', 'top_p']) assert.equal(k in none, false, k);
    // The extra body has the last word, but not over the conversation.
    const extra = plain(M.buildChatRequest('openai', OPENAI, ASTRA, 'sys', TURNS, { ...HIGH, extraBody: { reasoning: { effort: 'max' }, input: [], instructions: 'x' } }).body);
    assert.deepEqual([extra.reasoning.effort, extra.input.length, extra.instructions], ['max', 7, 'sys']);
});

test('every other "OpenAI-compatible" endpoint gets the request it always got', () => {
    const M = load(), req = M.buildChatRequest('openai', 'https://gateway.example/v1', 'm', 'sys', TURNS, { reasoning: 'high', maxTokens: 100, temperature: 0.5 });
    const b = plain(req.body);
    assert.equal(req.url, 'https://gateway.example/v1/chat/completions');
    assert.deepEqual(b, { model: 'm', messages: plain([{ role: 'system', content: 'sys' }, ...M.toolTurnsForOpenAI(TURNS)]), max_tokens: 100, temperature: 0.5,
        tools: plain(M.TOOLS), tool_choice: 'auto', reasoning_effort: 'high' });
});

test('the levels GPT-6 Astra offers, sent as chosen, also without the library\'s page', async () => {
    const M = load({ fetch: async () => ({ ok: false }) });
    const astra = await M.discoverThinking({ endpoint: OPENAI, provider: 'openai', model: ASTRA });
    assert.deepEqual([astra.send, plain(astra.levels), astra.def], ['openai', ['low', 'medium', 'high', 'xhigh', 'max'], 'medium']);
    assert.deepEqual(plain((await M.discoverThinking({ endpoint: OPENAI, provider: 'openai', model: 'gpt-5' })).levels), ['minimal', 'low', 'medium', 'high']);
    for (const level of astra.levels) for (const thinkingSend of ['openai', undefined])
        assert.equal(M.buildChatRequest('openai', OPENAI, ASTRA, 's', TURNS, { reasoning: level, thinkingSend }).body.reasoning.effort, level);
});

test('the questions after a match keep the tools and switch their use off', () => {
    const M = load(), ask = turns => plain(M.buildChatRequest('openai', OPENAI, ASTRA, 'sys', turns, { omitTools: true }).body);
    assert.equal(ask(TURNS).tool_choice, 'none'); assert.equal(ask(TURNS).tools.length, M.TOOLS.length);
    assert.equal('tools' in ask(TURNS.slice(0, 1)), false, 'no calls in the history, no tools');
});

test('a reply is read into the shape every other seat has', () => {
    const M = load(), read = d => plain(M.normalizeResponse('openai', d));
    const say = (text, type = 'output_text') => ({ id: 'msg_1', type: 'message', role: 'assistant', content: [type === 'refusal' ? { type, refusal: text } : { type, text, annotations: [] }] });
    assert.deepEqual(read(reply([THOUGHT, say('Going.'), CALL])), { content: 'Going.', reasoning: 'First food.\nThen wood.', finish_reason: 'tool_calls',
        tool_calls: [{ id: 'call_9', type: 'function', function: { name: 'wait', arguments: '{"reason":"r"}' } }] });
    assert.deepEqual(read(reply([say('Done.')])), { content: 'Done.', reasoning: '', tool_calls: null, finish_reason: 'stop' });
    assert.equal(read(reply([say('I cannot.', 'refusal')])).content, 'I cannot.');
    const cut = why => read(reply([THOUGHT], { status: 'incomplete', incomplete_details: { reason: why } })).finish_reason;
    assert.equal(M.hitTokenCap(cut('max_output_tokens')), true, 'a reply cut at the limit is counted as one');
    assert.equal(cut('content_filter'), 'content_filter');
    assert.deepEqual(plain(M.extractUsage('openai', reply([CALL]))), { prompt: 1200, completion: 300 });
    assert.equal(M.rawUsage('openai', reply([CALL])).output_tokens_details.reasoning_tokens, 250, 'the thinking tokens stay on file');
    assert.equal(M.providerErrorIn(reply([CALL])), null, '"error": null is no error');
    assert.match(M.providerErrorIn(reply([], { status: 'failed', error: { code: 'server_error', message: 'boom' } })).message, /boom/);
});

test('a summary refused to an unverified organization is left out, the thinking level never', () => {
    const M = load(), learn = (message, opts = {}) => plain(M.adaptToApiError(opts, JSON.stringify({ error: { message, type: 'invalid_request_error' } }), {}));
    const no = 'Your organization must be verified to generate reasoning summaries.';
    assert.deepEqual(learn(no), { omitReasoningSummary: true });
    assert.equal(learn(no, { omitReasoningSummary: true }), null);
    assert.deepEqual(plain(M.buildChatRequest('openai', OPENAI, ASTRA, 's', TURNS, { ...HIGH, omitReasoningSummary: true }).body.reasoning), { effort: 'high' });
    assert.equal(learn("Unsupported value: 'minimal' is not supported with this model. Param: reasoning.effort"), null);
});

test('the tool check passes on the first request, and again without a refused summary', async () => {
    for (const verified of [true, false]) {
        const sent = [];
        const M = load({ fetch: async (url, init) => {
            const body = JSON.parse(init.body); sent.push([url, body]);
            const no = refusalOf(body) || (!verified && body.reasoning.summary ? 'Your organization must be verified to generate reasoning summaries.' : null);
            return { ok: !no, status: no ? 400 : 200, text: async () => JSON.stringify(no ? { error: { message: no } } : reply([THOUGHT, CALL])) };
        } });
        const r = await M.checkToolCalling({ endpoint: OPENAI, model: ASTRA, provider: 'auto', auth: { type: 'none' }, maxTokens: 1024, reasoning: 'high' }, 5000);
        assert.deepEqual([r.ok, r.code, r.tool, sent.length], [true, 'ok', 'wait', verified ? 1 : 2]);
        assert.ok(sent.every(([url, b]) => url === OPENAI + '/responses' && b.reasoning.effort === 'high'));
    }
});

test('a model from before the cache marks is asked again without them', async () => {
    const M = load(), no = "Unknown parameter: 'prompt_cache_options'.";
    assert.deepEqual(plain(M.adaptToApiError({}, no, {})), { omitCacheMarks: true });
    const b = plain(M.buildChatRequest('openai', OPENAI, 'gpt-5.5', 's', TURNS, { ...HIGH, omitCacheMarks: true }).body);
    assert.equal(JSON.stringify(b).includes('prompt_cache'), false);
    assert.equal(b.input[4].output, 'OK');
    // No other endpoint sees them.
    for (const e of ['https://openrouter.ai/api/v1', 'http://localhost:8080/v1']) assert.equal(JSON.stringify(M.buildChatRequest('openai', e, 'm', 's', TURNS, HIGH).body).includes('prompt_cache'), false);
    let asked = 0;
    const C = load({ fetch: async (url, init) => { asked++; const bad = init.body.includes('prompt_cache');
        return { ok: !bad, status: bad ? 400 : 200, text: async () => JSON.stringify(bad ? { error: { message: no } } : reply([CALL])) }; } });
    const r = await C.checkToolCalling({ endpoint: OPENAI, model: 'gpt-5.5', provider: 'auto', auth: { type: 'none' }, maxTokens: 1024, reasoning: 'high' }, 5000);
    assert.deepEqual([r.ok, asked], [true, 2]);
});

test('a whole scenario is played over it, on high in every round', async () => {
    const s = S.loadAll().find(x => x.id === 'strike-01'), bodies = [];
    const CFG = { name: 'astra', endpoint: OPENAI, model: ASTRA, maxTokens: 4096, reqOpts: { reasoning: 'high' } };
    const make = (sc, v, a, wire) => {
        const inst = S.instantiate(sc, v); let round = 0;
        const answer = async (url, init) => {
            const body = JSON.parse(init.body); bodies.push(body);
            assert.equal(url, OPENAI + '/responses'); assert.equal(refusalOf(body), null, 'round ' + (round + 1));
            const r = inst.reference.find(x => x.round === ++round);
            const calls = (r ? r.commands : [{ action: 'wait', params: {} }]).map((c, i) =>
                ({ id: `fc_${round}_${i}`, type: 'function_call', call_id: `call_${round}_${i}`, name: c.action, arguments: JSON.stringify(c.params) }));
            return { ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(reply([THOUGHT, ...calls])) };
        };
        return modelPolicy(CFG, { fetchImpl: B.recordingFetch(answer, wire) });
    };
    const lines = await B.record({ scenarios: [s], variants: ['identity'], policy: { name: 'astra', kind: 'model', config: CFG, make } });
    assert.equal(JSON.parse(lines[lines.length - 1]).score.success.k, 1, 'its orders are carried out');
    assert.ok(bodies.length > 1 && bodies.every(b => b.reasoning.effort === 'high'));
    const last = bodies[bodies.length - 1].input;
    // What OpenAI reads from its cache: everything up to a mark that the request before also
    // carried. Only the newest message may change from one turn to the next (b1588).
    const marked = b => b.input.map((x, i) => JSON.stringify(x).includes('prompt_cache_breakpoint') ? i : -1).filter(i => i >= 0);
    bodies.forEach((b, i) => {
        assert.deepEqual(b.prompt_cache_options, { mode: 'explicit' });
        assert.equal(marked(b).length, i, 'one mark for each turn played');
        if (!i) return;
        const end = marked(b)[i - 1];
        assert.equal(end, b.input.length - 2, 'the mark sits right before the newest message');
        if (i > 1) assert.deepEqual(b.input.slice(0, marked(bodies[i - 1])[i - 2] + 1), bodies[i - 1].input.slice(0, marked(bodies[i - 1])[i - 2] + 1), 'round ' + (i + 1));
        assert.deepEqual([b.tools, b.instructions, b.reasoning], [bodies[0].tools, bodies[0].instructions, bodies[0].reasoning]);
    });
    assert.ok(last.some(i => i.type === 'function_call') && last.some(i => i.type === 'function_call_output'), 'it sees its earlier orders and what came of them');
    assert.deepEqual((await B.verify(lines)).problems, []);
});
