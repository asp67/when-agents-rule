// Claude over its own API (asp67, b1527): effort levels instead of the token budgets its
// current models refuse, and cache marks. Without the marks every turn paid the full price
// for a history the server had already read.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const { createMatch } = require('../tools/bench/realm.cjs');

const plain = x => JSON.parse(JSON.stringify(x));
const DIRECT = 'https://api.anthropic.com/v1', ROUTER = 'https://openrouter.ai/api/v1';
function load() {
    const scope = vm.createContext({ URL, URLSearchParams, console, t: (k, p) => k + (p ? JSON.stringify(p) : ''),
        document: { getElementById: () => null }, I18N: { en: {} } });
    for (const [file, name] of [['openai-ai.js', 'OpenAIAIManager'], ['ui.js', 'UIManager']])
        vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8') + `\nthis.${name}=${name};`, scope);
    const u = Object.create(scope.UIManager.prototype);
    u.saveArenaConfig = () => {};
    return { M: scope.OpenAIAIManager, u };
}
const entry = (model, more) => Object.assign({ id: 1, model, endpoint: DIRECT, provider: 'anthropic', reasoning: '',
    temperature: '', topP: '', topK: '', extraBody: '', auth: { type: 'none' } }, more);

test('the levels go by the model: five since 4.7, no xhigh on 4.6, a token budget before that', () => {
    const { M } = load();
    const five = ['low', 'medium', 'high', 'xhigh', 'max'];
    for (const [model, levels, def] of [
        ['claude-opus-5-6', five, 'medium'], ['claude-sonnet-5-6', five, 'medium'], ['claude-opus-5-5', five, 'medium'],
        ['claude-haiku-5-5', five, 'medium'], ['claude-sonnet-5-5', five, 'high'], ['claude-opus-5', five, 'high'],
        ['claude-fable-5-2', five, 'high'], ['claude-opus-4-8', five, null], ['claude-opus-4-6', ['low', 'medium', 'high', 'max'], null],
        ['claude-opus-6-1', five, null], ['', five, null], ['anthropic/claude-opus-5.6', five, 'medium']]) {
        const th = M.thinkingByProtocol(entry(model));
        assert.deepEqual([th.send, plain(th.levels), th.def], ['anthropic-effort', levels, def], model);
    }
    for (const model of ['claude-haiku-4-5-20251001', 'claude-opus-4-5', 'claude-opus-4-20250514', 'claude-3-7-sonnet-20250219', 'claude'])
        assert.equal(M.thinkingByProtocol(entry(model)).send, 'anthropic', model + ' keeps its budgets');
    assert.equal(M.thinkingByProtocol(entry('anthropic/claude-opus-5.6', { endpoint: ROUTER })).send, 'anthropic-effort');
    assert.equal(M.thinkingByProtocol(entry('claude-opus-5-6', { endpoint: 'http://dgx:8024/v1' })), null, 'another server promises nothing');
});

test('"high" reaches Claude as output_config.effort, with thinking on and no sampling beside it', () => {
    const { M, u } = load();
    const m = entry('claude-opus-5-6', { reasoning: 'high' });
    const send = u.thinkingFor(m).send;
    const body = o => plain(M.buildChatRequest('anthropic', DIRECT, m.model, 'sys', [{ role: 'user', content: 'hi' }],
        Object.assign({ thinkingSend: send, maxTokens: 32768, temperature: 0.7, topP: 0.9, topK: 40 }, o)).body);
    const high = body({ reasoning: u.selectReasoning(m) });
    assert.deepEqual(high.output_config, { effort: 'high' });
    assert.deepEqual(high.thinking, { type: 'adaptive', display: 'summarized' });
    for (const k of ['temperature', 'top_p', 'top_k', 'reasoning_effort']) assert.equal(k in high, false, k);
    assert.equal(high.max_tokens, 32768);
    const none = body({ reasoning: '', temperature: null, topP: null, topK: null });
    assert.equal('output_config' in none || 'thinking' in none, false, 'nothing chosen, nothing sent');
    assert.equal('thinking' in body({ reasoning: '8192' }), false, 'a budget is never sent to a model that refuses it');
    assert.deepEqual(body({ reasoning: 'high', extraBody: { output_config: { effort: 'max' } } }).output_config, { effort: 'max' }, 'the extra body has the last word');
    // tools/eval builds requests without the library's page, so it names no form
    assert.deepEqual(body({ reasoning: 'high', thinkingSend: undefined }).output_config, { effort: 'high' });
    const old = M.buildChatRequest('anthropic', DIRECT, 'claude-haiku-4-5', 'sys', [{ role: 'user', content: 'hi' }], { maxTokens: 32768, reasoning: '4096' }).body;
    assert.deepEqual(plain(old.thinking), { type: 'enabled', budget_tokens: 4096 }, 'older models keep their budget');
});

test('the card: a budget left over from an older model goes, a level stays, and the seat shows what is sent', () => {
    const { u } = load();
    const old = entry('claude-opus-5-6', { reasoning: '8192' });
    assert.equal(u.settleReasoning(old), true);
    assert.deepEqual([old.reasoning, old.extraBody], ['', '']);
    const level = entry('claude-opus-5-6', { reasoning: 'xhigh' });
    assert.equal(u.settleReasoning(level), false);
    assert.equal(level.reasoning, 'xhigh');
    const back = entry('claude-opus-4-6', { reasoning: 'xhigh' });
    u.settleReasoning(back);
    assert.equal(back.reasoning, '', '4.6 has no xhigh');
    const budget = entry('claude-haiku-4-5', { reasoning: '3000' });
    assert.equal(u.settleReasoning(budget), false);
    assert.equal(budget.reasoning, '3000');
    assert.equal(u.shownReasoning('', '{"output_config":{"effort":"high"}}'), 'high');
});

test('another server on the same protocol gets the request it always got', () => {
    const { M } = load();
    const turns = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }];
    for (const [endpoint, model] of [['http://dgx:8024/v1', 'glm-5.3'], ['http://dgx:8024/v1', 'claude-opus-5-6'], [ROUTER, 'z-ai/glm-5.4']]) {
        const b = plain(M._buildChatRequest('anthropic', endpoint, model, 'sys', turns, { omitTools: true, temperature: 0.7 }).body);
        assert.deepEqual(b, { model, max_tokens: 8192, system: 'sys', messages: turns, temperature: 0.7 });
    }
});

test('the questions after a match keep the tools and switch their use off', () => {
    const { M } = load();
    const played = [{ role: 'user', content: 'state' }, { role: 'assistant', content: null, toolCalls: [{ id: 'c1', name: 'wait', args: '{}' }] },
        { role: 'tool', results: [{ id: 'c1', name: 'wait', content: 'OK' }] }, { role: 'user', content: 'How was it?' }];
    const ask = (endpoint, turns) => plain(M._buildChatRequest('anthropic', endpoint, 'claude-opus-5-6', 'sys', turns, { omitTools: true }).body);
    assert.deepEqual(ask(DIRECT, played).tool_choice, { type: 'none' });
    assert.equal(ask(DIRECT, played).tools.length, M.TOOLS.length);
    assert.equal('tools' in ask(DIRECT, played.slice(0, 1)), false, 'no calls in the history, no tools');
    assert.equal('tools' in ask('http://dgx:8024/v1', played), false, 'other servers as before');
});

test('cached tokens count as prompt tokens', () => {
    const { M } = load();
    const usage = u => plain(M.extractUsage('anthropic', { usage: u }));
    assert.deepEqual(usage({ input_tokens: 900, cache_read_input_tokens: 21000, cache_creation_input_tokens: 1100, output_tokens: 700 }), { prompt: 23000, completion: 700 });
    assert.deepEqual(usage({ input_tokens: 50, output_tokens: 7 }), { prompt: 50, completion: 7 });
});

// Gemini 4 Neon's own numbers on 31 Dec 2026: 18 tokens of answer, 31 of thinking beside them.
test('the thinking counts as output, also where the provider reports it apart (Gemini)', () => {
    const { M } = load();
    const usage = u => plain(M.extractUsage('google', { usageMetadata: u }));
    assert.deepEqual(usage({ promptTokenCount: 3364, candidatesTokenCount: 18, thoughtsTokenCount: 31, totalTokenCount: 3413 }), { prompt: 3364, completion: 49 });
    assert.deepEqual(usage({ promptTokenCount: 3364, thoughtsTokenCount: 8192 }), { prompt: 3364, completion: 8192 }, 'cut off while still thinking');
    assert.deepEqual(usage({ promptTokenCount: 10, candidatesTokenCount: 5 }), { prompt: 10, completion: 5 });
});

test('OpenRouter gets only the headers a page may send it, and the key', async () => {
    const { M } = load();
    const auth = { type: 'bearer', key: 'k' };
    const names = async e => Object.keys(await M.buildAuthHeaders(auth, 'anthropic', e)).map(k => k.toLowerCase()).sort();
    assert.deepEqual(await names(ROUTER), ['authorization', 'content-type', 'x-api-key']);
    for (const e of [DIRECT, 'http://dgx:8024/v1', undefined])
        assert.deepEqual(await names(e), ['anthropic-dangerous-direct-browser-access', 'anthropic-version', 'authorization', 'content-type', 'x-api-key']);
});

// Claude's cache, as documented: an entry is written at every mark and holds everything
// before it; a request reads the longest entry it finds from its own marks, looking back
// at most 20 positions from each. A run of calls, or of results, is one position.
function claudeCache() {
    const entries = new Set();
    return body => {
        const parts = [{ text: 'tools ' + JSON.stringify(body.tools), pos: 0 }];
        const add = (kind, block, mark) => {
            const last = parts[parts.length - 1], run = /tool_/.test(kind) && last.kind === kind;
            parts.push({ kind, text: kind + JSON.stringify(block), pos: last.pos + (run ? 0 : 1), mark });
        };
        const blocks = c => typeof c === 'string' ? [{ type: 'text', text: c }] : c;
        for (const [role, content] of [['system', body.system], ...body.messages.map(m => [m.role, m.content])])
            for (const b of blocks(content)) { const { cache_control, ...rest } = b; add(role + ' ' + b.type, rest, !!cache_control); }
        let text = ''; const prefix = parts.map(p => (text += '\n' + p.text));
        const marks = parts.map((p, i) => p.mark ? i : -1).filter(i => i >= 0);
        let read = -1;
        for (const i of marks) for (let j = i; j >= 0 && parts[i].pos - parts[j].pos < 20; j--)
            if (entries.has(prefix[j])) { read = Math.max(read, j); break; }
        marks.forEach(i => entries.add(prefix[i]));
        const size = i => i < 0 ? 0 : prefix[i].length, end = marks.length ? marks[marks.length - 1] : -1;
        return { marks: marks.length, read: size(read), written: Math.max(0, size(end) - size(read)), total: text.length, system: size(marks[0]) };
    };
}

test('every turn reads what the turn before it left in the cache, also after a jump of the window', async () => {
    const m = await createMatch({ kind: 'board', seed: 'claude-cache', seats: [
        { civ: 'greek', age: 'bronze', buildings: [['town_center', -250, 0]] },
        { civ: 'persian', age: 'bronze', buildings: [['town_center', 250, 0]] }] });
    m.lend({ URL });   // the page has it; the test world does not
    const mgr = m.game.openAIAIManager, c = m.controllers[0];
    Object.assign(c.model, { endpoint: DIRECT, provider: 'anthropic', model: 'claude-opus-5-6', reasoning: 'high',
        thinkingSend: 'anthropic-effort', extraBody: null, maxTokens: 8192, contextSize: 40000, maxContext: null, minimizeTokens: false, _reqOpts: {} });
    c.turnLog = []; c._histAnchor = null;
    const cache = claudeCache(), seen = []; let before = 0, jumps = 0, start = null;
    for (let i = 0; i < 90; i++) {
        const { request } = mgr.buildTurnRequest(c, { turn: i, units: 'u'.repeat(9000) });
        const got = cache(plain(request.body));
        const jumped = start !== null && c._histAnchor !== start;
        start = c._histAnchor; jumps += jumped ? 1 : 0;
        assert.ok(got.marks <= 4, 'Claude takes four marks at most');
        if (i > 0) assert.ok(got.read >= (jumped ? got.system : before), `turn ${i}${jumped ? ' (jump)' : ''} read ${got.read} of ${before}`);
        before = got.read + got.written;
        seen.push(got);
        // One to three calls, and now and then a reply without any.
        const calls = i % 11 === 7 ? null : Array.from({ length: 1 + i % 3 }, (_, k) => ({ id: `toolu_${i}_${k}`, name: 'wait', args: JSON.stringify({ reason: 'r' + i }) }));
        c.turnLog.push({ user: 'recap ' + i + ' ' + 'r'.repeat(700), assistant: calls ? '' : 'thinking aloud ' + i, toolCalls: calls, outcome: 'OK: turn ' + i });
        c.lastActionResult = 'OK: turn ' + i;
    }
    assert.ok(jumps >= 1, 'the window jumped: ' + jumps);
    const sum = k => seen.reduce((a, g) => a + g[k], 0);
    assert.ok(sum('read') / sum('total') > 0.5, 'most of the prompt is read from the cache: ' + (sum('read') / sum('total')).toFixed(2));
});

// b1589: WAR took every Claude for a model with 200,000 tokens of context, and that ceiling
// overrides the library's setting: on 31 December 2026 Opus 5.6 lost the older half of its
// match while its two rivals kept everything.
test('a Claude of today has a million tokens of context, an old one 200,000', () => {
    const scope = vm.createContext({ console, getCivilization: id => ({ name: id }) });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/openai-ai.js'), 'utf8') + '\nthis.M = OpenAIAIManager;', scope);
    const size = (id, provider = 'anthropic') => scope.M.knownContextWindow(id, provider);
    for (const id of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2', 'claude-opus-4-6', 'claude-sonnet-4-6', 'anthropic/claude-opus-5.6']) assert.equal(size(id), 1000000, id);
    for (const id of ['claude-haiku-4-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-4-5', 'claude-opus-4-5', 'claude-3-7-sonnet-latest', 'claude-instant-1.2']) assert.equal(size(id), 200000, id);
    assert.equal(size(''), 200000, 'a provider without a name: the careful figure');
});
