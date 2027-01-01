// "Check tool calls" sends one real request with a synthetic tool history and asks
// for one call. Each way a seat can fail must be named, not reported as a generic error.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');

function harness(reply) {
    let sent = null;
    const scope = { console: { log() {}, warn() {}, error() {} }, AbortController, setTimeout, clearTimeout, URL,
        fetch: async (url, init) => {
            sent = JSON.parse(init.body);
            if (reply instanceof Error) throw reply;
            return { ok: reply.status === 200, status: reply.status, text: async () => typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body) };
        } };
    vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/openai-ai.js'), 'utf8'), scope);
    const M = vm.runInContext('OpenAIAIManager', scope);
    const conn = { endpoint: 'http://127.0.0.1:9/v1', model: 'm', provider: 'openai', auth: { type: 'none' }, maxTokens: 1024 };
    return { run: () => M.checkToolCalling(conn, 5000), sent: () => sent };
}
const msg = (message, finish = 'stop') => ({ status: 200, body: { choices: [{ message, finish_reason: finish }] } });

test('a returned tool call passes, and the request carries tools and a tool history', async () => {
    const h = harness(msg({ role: 'assistant', content: null, tool_calls: [{ id: 'x', type: 'function', function: { name: 'wait', arguments: '{}' } }] }));
    const r = await h.run();
    assert.equal(r.ok, true); assert.equal(r.code, 'ok'); assert.equal(r.tool, 'wait');
    const body = h.sent();
    assert.ok(Array.isArray(body.tools) && body.tools.length > 1, 'tools offered');
    assert.ok(body.messages.some(m => m.role === 'tool'), 'tool results replayed');
    assert.ok(body.messages.some(m => m.role === 'assistant' && m.tool_calls), 'past calls replayed');
});

test('each failure is named', async () => {
    const cases = [
        [msg({ role: 'assistant', content: '<tool_call>{"name":"wait"}</tool_call>' }), 'parser'],
        [msg({ role: 'assistant', content: 'I will wait.' }), 'noCall'],
        [msg({ role: 'assistant', content: '' }, 'length'), 'truncated'],
        [{ status: 400, body: 'Conversation roles must alternate user/assistant: jinja template error' }, 'template'],
        [{ status: 401, body: 'unauthorized' }, 'auth'],
        [{ status: 404, body: 'model not found' }, 'notFound'],
        [{ status: 500, body: 'boom' }, 'http'],
        [new Error('fetch failed'), 'network'],
    ];
    for (const [reply, code] of cases) {
        const r = await harness(reply).run();
        assert.equal(r.ok, false, code); assert.equal(r.code, code);
    }
});

// "Accept inline JSON" (toolFallback): the check holds the seat to the contract a match
// holds it to, not to the stricter one of a tool-only seat.
function softHarness(replies, over = {}) {
    const sent = [];
    const scope = { console: { log() {}, warn() {}, error() {} }, AbortController, setTimeout, clearTimeout, URL,
        fetch: async (url, init) => {
            sent.push(JSON.parse(init.body));
            const reply = replies[Math.min(sent.length - 1, replies.length - 1)];
            return { ok: reply.status === 200, status: reply.status, text: async () => typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body) };
        } };
    vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/openai-ai.js'), 'utf8'), scope);
    const M = vm.runInContext('OpenAIAIManager', scope);
    const conn = { endpoint: 'http://127.0.0.1:9/v1', model: 'm', provider: 'openai', auth: { type: 'none' }, maxTokens: 1024, toolFallback: true, ...over };
    return { run: () => M.checkToolCalling(conn, 5000), sent };
}

test('a fallback seat passes on a JSON action written in the reply', async () => {
    const h = softHarness([msg({ role: 'assistant', content: 'Sure. {"action":"wait","params":{"reason":"tool check"}}' })]);
    const r = await h.run();
    assert.equal(r.ok, true); assert.equal(r.code, 'okInline'); assert.equal(r.via, 'content'); assert.equal(r.tool, 'wait');
    assert.ok(Array.isArray(h.sent[0].tools), 'tools are still offered first');
    assert.match(h.sent[0].messages.at(-1).content, /raw JSON object/);
});

test('a fallback seat may answer in its reasoning, as in a match', async () => {
    const r = await softHarness([msg({ role: 'assistant', content: '', reasoning: '{"action":"wait","params":{"reason":"x"}}' })]).run();
    assert.equal(r.ok, true); assert.equal(r.code, 'okInline');
});

test('a fallback seat still passes on a real tool call', async () => {
    const r = await softHarness([msg({ role: 'assistant', content: null, tool_calls: [{ id: 'x', type: 'function', function: { name: 'wait', arguments: '{}' } }] })]).run();
    assert.equal(r.ok, true); assert.equal(r.code, 'ok'); assert.equal(r.via, 'tool_call');
});

test('a fallback seat whose server refuses tools is asked again without them', async () => {
    const h = softHarness([{ status: 400, body: '{"error":"m does not support tools"}' },
        msg({ role: 'assistant', content: '{"action":"wait","params":{"reason":"tool check"}}' })]);
    const r = await h.run();
    assert.equal(r.ok, true); assert.equal(r.code, 'okNoTools');
    assert.equal(h.sent.length, 2);
    assert.equal(h.sent[1].tools, undefined, 'no tools on the second ask');
    assert.ok(!h.sent[1].messages.some(m => m.role === 'tool' || m.tool_calls), 'no tool history either');
});

test('a fallback seat with neither a call nor JSON still fails, and names why', async () => {
    assert.equal((await softHarness([msg({ role: 'assistant', content: 'I will wait.' })]).run()).code, 'noAction');
    assert.equal((await softHarness([msg({ role: 'assistant', content: '<tool_call>{"name":"wait"}</tool_call>' })]).run()).code, 'parser');
});

test('JSON in another shape fails a fallback seat, and its keys are named', async () => {
    // Marco Mini's real reply to this check (1 Dec): its trained shape, never read.
    const r = await softHarness([msg({ role: 'assistant', content: 'appDelegate\n{"name": "wait", "arguments": {"reason": "tool check"}}\n.SizeF' })]).run();
    assert.equal(r.ok, false); assert.equal(r.code, 'shape');
    assert.equal(r.keys, '"name", "arguments"');
    assert.match(r.detail, /"arguments"/);
});

test('every check code has a text and a dot word in all four languages', () => {
    const scope = {};
    vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/i18n.js'), 'utf8') + '\n;this.I18N = I18N;', scope);
    const codes = ['ok', 'okInline', 'okNoTools', 'noCall', 'noAction', 'shape', 'parser', 'truncated', 'template', 'auth', 'notFound', 'http', 'timeout', 'network'];
    for (const lang of ['en', 'de', 'es', 'zh']) {
        const d = scope.I18N[lang];
        for (const c of codes) assert.ok(d['ar.check_' + c], lang + ' ar.check_' + c);
        for (const c of codes.filter(c => !c.startsWith('ok')).concat('other')) assert.ok(d['seat.why_' + c], lang + ' seat.why_' + c);
        assert.ok(d['seat.failedWhy'].includes('{why}'), lang + ' seat.failedWhy');
        assert.ok(d['ar.check_shape'].includes('{keys}'), lang + ' {keys}');
    }
});

// OpenAI's own words on Chat Completions (31 Dec 2026, gpt-6.3-astra), as a gateway in front
// of it passes them on: the check stayed red, while a match learned the other name on its
// first turn. OpenAI itself is asked in another protocol since b1586 (openai-responses.test.cjs).
const NAME_400 = { status: 400, body: { error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.", type: 'invalid_request_error', param: 'max_tokens', code: 'unsupported_parameter' } } };
const CALL = msg({ role: 'assistant', content: null, tool_calls: [{ id: 'x', type: 'function', function: { name: 'wait', arguments: '{}' } }] });
const GATEWAY = { endpoint: 'https://gateway.example/v1', model: 'gpt-6.3-astra', toolFallback: false, reasoning: 'high' };

test('an endpoint that names the reply cap differently is asked again under that name', async () => {
    for (const toolFallback of [false, true]) {
        const h = softHarness([NAME_400, CALL], { ...GATEWAY, toolFallback });
        const r = await h.run();
        assert.equal(r.ok, true); assert.equal(r.code, 'ok'); assert.equal(h.sent.length, 2);
        assert.equal(h.sent[0].max_tokens, 1024);
        assert.equal(h.sent[1].max_completion_tokens, 1024); assert.ok(!('max_tokens' in h.sent[1]));
        assert.equal(h.sent[1].reasoning_effort, 'high', 'the seat is checked at its own thinking level');
        assert.deepEqual(h.sent[1].tools, h.sent[0].tools); assert.deepEqual(h.sent[1].messages, h.sent[0].messages);
    }
});

test('a refused thinking level stays an error in the server\'s words, never a green check without it', async () => {
    const refused = { status: 400, body: { error: { message: "Unsupported value: 'reasoning_effort' is not supported with this model.", param: 'reasoning_effort' } } };
    const h = softHarness([NAME_400, refused, CALL], GATEWAY);
    const r = await h.run();
    assert.equal(r.ok, false); assert.equal(h.sent.length, 2); assert.match(r.detail, /reasoning_effort/);
});

test('an endpoint that refuses both names is not asked forever', async () => {
    const h = softHarness([NAME_400], GATEWAY);
    const r = await h.run();
    assert.equal(r.ok, false); assert.equal(r.code, 'http'); assert.equal(h.sent.length, 2);
});

test('without the flag a refused tools array is not retried', async () => {
    const r = await harness({ status: 400, body: 'm does not support tools' }).run();
    assert.equal(r.ok, false); assert.equal(r.code, 'template');
});
