'use strict';
// A model endpoint that is no model: it speaks the OpenAI chat protocol on 127.0.0.1,
// needs no key, answers every turn with a `wait` call and counts what it was asked, by
// kind. For the tests of how many calls a match makes, and for trying the arena by hand:
//
//   node tests/lib/simulated-llm.cjs [--port 8090] [--delay 300] [--fail 500]
//   endpoint http://127.0.0.1:8090/v1, any model name; GET /stats counts, POST /reset clears
const http = require('node:http');

// What a request is for, read from the words the game itself sends.
function kindOf(body) {
    const sys = [body.system, ...(body.messages || []).filter(m => m.role === 'system').map(m => m.content)].join(' ');
    if (/This is a check(?: of tool calling)?, not a game/.test(sys)) return 'toolCheck';
    const last = (body.messages || []).filter(m => m.role === 'user').map(m => JSON.stringify(m.content)).pop() || '';
    if (/This is the final message you will receive/.test(last)) return 'closing';
    return (body.tools || []).some(t => ((t.function || t).name) === 'wait') ? 'turn' : 'other';
}

// `says(body, kind)` may give the text of an answer, and sees every request on the way.
function createSimulatedLlm({ delay = 0, fail = null, says = null } = {}) {
    const fresh = () => ({ models: 0, byModel: {} });
    const state = { delay, fail, stats: fresh(), log: [] }, waiting = new Set();
    const server = http.createServer((req, res) => {
        const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
        const send = (code, obj, extra = {}) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json' }, cors, extra)); res.end(JSON.stringify(obj)); };
        if (req.method === 'OPTIONS') return send(204, {});
        if (req.url === '/stats') return send(200, state.stats);
        if (req.url === '/reset') { state.stats = fresh(); state.log = []; return send(200, state.stats); }
        if (req.method === 'GET' && /\/models$/.test(req.url)) {
            state.stats.models++;
            return send(200, { object: 'list', data: ['sim-a', 'sim-b'].map(id => ({ id, object: 'model', owned_by: 'simulated' })) });
        }
        if (req.method !== 'POST' || !/^\/v1\/chat\/completions$/.test(req.url)) return send(404, { error: { message: 'not here' } });
        const chunks = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => {
            let body;
            try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return send(400, { error: { message: 'not JSON' } }); }
            const kind = kindOf(body), seat = state.stats.byModel[body.model] = state.stats.byModel[body.model] || { turn: 0, toolCheck: 0, closing: 0, other: 0 };
            const nth = ++seat[kind], text = says ? says(body, kind) : null;
            state.log.push({ at: Date.now(), model: body.model, kind });
            const failing = kind === 'turn' && state.fail && (typeof state.fail === 'function' ? state.fail(nth, body.model) : state.fail);
            const wait = typeof state.delay === 'function' ? state.delay(nth, body.model, kind) : state.delay;
            const reply = () => {
                if (res.destroyed) return;
                if (failing) return send(failing, { error: { message: failing === 429 ? 'rate limit exceeded' : 'simulated failure' } }, failing === 429 ? { 'Retry-After': '1' } : {});
                const message = kind === 'closing' || kind === 'other' ? { role: 'assistant', content: text == null ? 'A simulated closing statement.' : text }
                    : { role: 'assistant', content: null, tool_calls: [{ id: 'call_' + state.log.length, type: 'function', function: { name: 'wait', arguments: '{"reason":"simulated"}' } }] };
                send(200, { id: 'sim', object: 'chat.completion', model: body.model, usage: { prompt_tokens: 1, completion_tokens: 1 },
                    choices: [{ index: 0, message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] });
            };
            if (wait > 0) { const timer = setTimeout(() => { waiting.delete(timer); reply(); }, wait); waiting.add(timer); } else reply();
        });
    });
    return {
        state, server,
        listen: (port = 0) => new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(port, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port + '/v1'));
        }),
        close: () => new Promise(resolve => { waiting.forEach(clearTimeout); server.closeAllConnections(); server.close(resolve); }),
        count: (model, kind) => ((state.stats.byModel[model] || {})[kind]) || 0,
        reset() { state.stats = fresh(); state.log = []; },
    };
}
module.exports = { createSimulatedLlm };

if (require.main === module) {
    const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? Number(process.argv[i + 1]) : def; };
    const sim = createSimulatedLlm({ delay: arg('delay', 300), fail: arg('fail', null) });
    sim.listen(arg('port', 8090)).then(url => console.log('simulated model at ' + url + ' (no key, no cost); counts at /stats'),
        e => { console.error(e.message); process.exitCode = 1; });
}
