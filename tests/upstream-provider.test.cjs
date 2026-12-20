// b1463. OpenRouter names the provider that served each answer, and one model id is served
// by several that do not behave alike: in a match of 20 December 2026 one provider of
// GLM-5.4 dropped assign_workers' resourceType in 45 of 46 orders, two others in none of
// 423. The transcript did not keep the name, so it could be told only by price per token.
const test = require('node:test'), assert = require('node:assert/strict');
const { createMatch } = require('../tools/bench/realm.cjs');

async function turnWith(extra) {
    const m = await createMatch({ kind: 'arena', seats: ['greek', 'persian'], seed: 'served-by' });
    const mgr = m.game.openAIAIManager, c = m.scripted(m.seats[0]);
    c.model = { name: 'stub', endpoint: 'http://127.0.0.1:9/v1', model: 'z-ai/glm-5.4', provider: 'openai',
        maxTokens: 1024, language: 'en', _reqOpts: {}, auth: { type: 'none' } };
    c.lanes = [c];
    const turns = [];
    mgr.transcripts = { matchId: 't', noteInput() {}, note() {}, record: (id, rec) => turns.push(rec), turnsFor: () => 0 };
    Object.assign(m.context, { AbortController, setTimeout, clearTimeout });
    const body = Object.assign({ id: 'gen-1', model: 'z-ai/glm-5.4',
        choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function',
            function: { name: 'wait', arguments: '{"reason":"nothing to do"}' } }] }, finish_reason: 'tool_calls' }],
        usage: { prompt_tokens: 100, completion_tokens: 10 } }, extra);
    m.context.fetch = async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' },
        json: async () => body, text: async () => JSON.stringify(body) });
    await mgr.sendToOpenAI(c, mgr.buildGameStateJSON(c));
    assert.equal(turns.length, 1, 'one turn recorded');
    return turns[0];
}

test('the provider a router names is kept with the turn', async () => {
    const rec = await turnWith({ provider: 'Novita' });
    assert.equal(rec.upstreamProvider, 'Novita');
    assert.equal(rec.usageRaw.prompt_tokens, 100, 'usage is kept as before');
});

test('an endpoint that names none adds no field', async () => {
    const rec = await turnWith({});
    assert.ok(!('upstreamProvider' in rec));
    for (const odd of [{ provider: '' }, { provider: { name: 'x' } }, { provider: 7 }])
        assert.ok(!('upstreamProvider' in await turnWith(odd)), JSON.stringify(odd));
});
