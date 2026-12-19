'use strict';
// taskComplete (hub 0.3.11, b1449). asp67, 19 Dec 2026: Claude Code stopped with "task
// completed" when wait_for_turn said matchOver: true, as its /goal told it to, and answered
// the evaluation only when nudged. The hub now says when a seat is done, once nothing is left.
const test = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const HUB = path.join(__dirname, '..', 'tools', 'mcp', 'war-mcp-hub.cjs');
const WarMcpLink = require('../js/mcp-link.js');
const LIMIT = { timeout: 20000 };
const TOKEN = 'seat-taskdone-1234';

async function setup(t, extra = []) {
    const p = spawn(process.execPath, [HUB, '--port', '0', '--wait-ms', '300', '--eval-ms', '1200', ...extra], { stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(() => p.kill());
    const port = await new Promise((resolve, reject) => {
        let out = '';
        p.stdout.on('data', c => { out += c; const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out); if (m) resolve(+m[1]); });
        p.on('exit', code => reject(new Error('hub exited ' + code)));
    });
    const link = new WarMcpLink(`http://127.0.0.1:${port}`);
    t.after(() => link.close());
    link.connect();
    link.setSeats([{ token: TOKEN, seat: 1, name: 'Seat' }]);
    for (let i = 0; i < 200 && !link.hubUp; i++) await new Promise(r => setTimeout(r, 25));
    let id = 1;
    const tool = async (name, args = {}, signal) => {
        const r = await fetch(`http://127.0.0.1:${port}/mcp/${TOKEN}`, { method: 'POST', signal, headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name, arguments: args } }) });
        return (await r.json()).result.content[0].text;
    };
    for (let i = 0; ; i++) { const j = await tool('join', { code: TOKEN }); if (/You have joined/.test(j)) break; assert.ok(i < 80, j); await new Promise(r => setTimeout(r, 25)); }
    return { link, tool };
}
const complete = s => /"?taskComplete"?: ?true/.test(s);
const STEPS = ['q1a', 'q1', 'q2'];

// The page's side of the evaluation, as runSeatEvaluation does it.
async function evaluate(link, steps = STEPS) {
    const got = [];
    for (const s of steps) got.push(await link.askEvaluationStep(TOKEN, s, `PROMPT ${s}: call submit_evaluation with step="${s}".`, null));
    link.finishEvaluation(TOKEN, 'All steps recorded.');
    return got;
}
// A harness that takes its start message at its word: it does what each answer asks and
// stops at taskComplete: true, and at nothing else.
async function literalHarness(tool, first = 'wait_for_turn') {
    const calls = [];
    let next = [first, {}], said = '';
    for (let i = 0; i < 25; i++) {
        calls.push(next[0] + (next[1].step ? ':' + next[1].step : ''));
        said = await tool(next[0], next[1]);
        if (complete(said)) return { calls, said };
        const step = /step="(\w+)"/.exec(said);
        next = step ? ['submit_evaluation', { step: step[1], response: 'answer ' + step[1] }]
            : /calling final_word|Call final_word/.test(said) ? ['final_word', { text: 'GG' }] : ['wait_for_turn', {}];
    }
    assert.fail('never told it is done: ' + calls.join(', ') + ' / ' + said);
}

test('a harness that stops only at taskComplete answers the final word and every evaluation step unprompted', LIMIT, async t => {
    const { link, tool } = await setup(t);
    const page = link.finalWord(TOKEN, 'THE MATCH HAS ENDED.', null, { expectSurvey: true }).then(async w => [w, await evaluate(link)]);
    const over = JSON.parse(await tool('wait_for_turn'));
    assert.deepEqual([over.matchOver, over.taskComplete], [true, false], 'the match is over, the task is not');
    assert.doesNotMatch(over.next, /stop/i);
    assert.doesNotMatch(JSON.stringify(over), /questionnaire|evaluation|survey/i, 'Q1a comes unannounced');
    const { calls } = await literalHarness(tool);
    assert.deepEqual(calls, ['wait_for_turn', 'final_word', 'submit_evaluation:q1a', 'submit_evaluation:q1', 'submit_evaluation:q2']);
    const [word, got] = await page;
    assert.equal(word, 'GG');
    assert.deepEqual(got.map(g => g.response), ['answer q1a', 'answer q1', 'answer q2']);
    assert.ok(complete(await tool('wait_for_turn')), 'and every later call says so again');
    assert.ok(complete(await tool('end_turn')));
});

test('a harness that loses its place is led back to the open step by wait_for_turn', LIMIT, async t => {
    const { link, tool } = await setup(t);
    const page = link.finalWord(TOKEN, 'THE MATCH HAS ENDED.', null, { expectSurvey: true }).then(() => evaluate(link));
    await tool('wait_for_turn');
    assert.match(await tool('final_word', { text: 'GG' }), /PROMPT q1a/);
    for (const _ of [1, 2]) assert.match(await tool('wait_for_turn'), /PROMPT q1a/, 'the same step, as often as asked');
    const other = JSON.parse(await tool('end_turn'));
    assert.equal(other.taskComplete, false); assert.match(other.next, /call wait_for_turn now/);
    const { calls } = await literalHarness(tool);
    assert.deepEqual(calls, ['wait_for_turn', 'submit_evaluation:q1a', 'submit_evaluation:q1', 'submit_evaluation:q2']);
    assert.deepEqual((await page).map(g => g.step), STEPS);
});

test('an answer with no step open is not filed under the next one', LIMIT, async t => {
    const { link, tool } = await setup(t);
    let sendQ1;
    const page = link.finalWord(TOKEN, 'END', null, { expectSurvey: true }).then(async () => {
        const a = await link.askEvaluationStep(TOKEN, 'q1a', 'PROMPT q1a step="q1a"', null);
        await new Promise(r => { sendQ1 = r; });
        const b = await link.askEvaluationStep(TOKEN, 'q1', 'PROMPT q1 step="q1"', null);
        link.finishEvaluation(TOKEN); return [a, b];
    });
    await tool('wait_for_turn'); await tool('final_word', { text: 'GG' });
    const first = tool('submit_evaluation', { step: 'q1a', response: 'mine' });
    while (!sendQ1) await new Promise(r => setTimeout(r, 10));
    assert.match(await tool('submit_evaluation', { step: 'q1a', response: 'sent twice' }), /not recorded/);
    sendQ1();
    assert.match(await first, /PROMPT q1/);
    assert.ok(complete(await tool('submit_evaluation', { step: 'q1', response: 'second' })));
    assert.deepEqual((await page).map(x => x.response), ['mine', 'second']);
});

test('taskComplete always comes: no survey, a skipped one, one whose page is gone, a match quit', LIMIT, async t => {
    await t.test('no survey: with the final word', async t => {
        const { link, tool } = await setup(t);
        link.finalWord(TOKEN, 'END', null, {});
        assert.deepEqual((await literalHarness(tool)).calls, ['wait_for_turn', 'final_word']);
    });
    await t.test('skipped by the user at the first step', async t => {
        const { link, tool } = await setup(t);
        link.finalWord(TOKEN, 'END', null, { expectSurvey: true }).then(() => {
            link.askEvaluationStep(TOKEN, 'q1a', 'PROMPT step="q1a"', null);
            setTimeout(() => link.finishEvaluation(TOKEN, 'Post-match evaluation skipped.'), 200);
        });
        await tool('wait_for_turn');
        assert.match(await tool('final_word', { text: 'GG' }), /PROMPT/);
        await new Promise(r => setTimeout(r, 400));
        assert.ok(complete(await tool('submit_evaluation', { step: 'q1a', response: 'late' })));
    });
    await t.test('the page is closed before the first step', async t => {
        const { link, tool } = await setup(t);
        link.finalWord(TOKEN, 'END', null, { expectSurvey: true });
        await tool('wait_for_turn');
        link.close();
        assert.deepEqual((await literalHarness(tool)).calls.slice(0, 2), ['wait_for_turn', 'final_word']);
    });
    await t.test('a match quit without a closing message', async t => {
        const { link, tool } = await setup(t);
        link.over(TOKEN, { defeated: false });
        assert.deepEqual((await literalHarness(tool)).calls, ['wait_for_turn']);
    });
    await t.test('the next arena opened before the harness called again', async t => {
        const { link, tool } = await setup(t);
        link.over(TOKEN, { defeated: false });
        link.setSeats([]); link.setSeats([{ token: TOKEN, seat: 2 }]);
        await new Promise(r => setTimeout(r, 100));
        assert.ok(complete(await tool('wait_for_turn')), 'told it is done, not "call join first"');
        assert.match(await tool('wait_for_turn'), /Call join first/, 'told once; the next match is joined anew');
        assert.match(await tool('join', { code: TOKEN }), /You have joined/);
        assert.equal(JSON.parse(await tool('wait_for_turn')).waiting, true);
    });
});

test('a closed page during a match is a wait, not the end', LIMIT, async t => {
    const { link, tool } = await setup(t);
    link.close();
    await new Promise(r => setTimeout(r, 100));
    const w = JSON.parse(await tool('wait_for_turn'));
    assert.equal(w.waiting, true); assert.equal(w.taskComplete, undefined);
});

test('an empty final word is asked for once more; a second empty one counts as none', LIMIT, async t => {
    const { link, tool } = await setup(t);
    const word = link.finalWord(TOKEN, 'END', null, {});
    await tool('wait_for_turn');
    const refused = await tool('final_word', {});
    assert.match(refused, /arrived empty[\s\S]*argument "text"/); assert.ok(!complete(refused));
    assert.ok(complete(await tool('final_word', { text: 'I scouted too late.' })));
    assert.equal(await word, 'I scouted too late.');
    const two = await setup(t), none = two.link.finalWord(TOKEN, 'END', null, {});
    await two.tool('wait_for_turn');
    await two.tool('final_word', { text: '  ' });
    assert.ok(complete(await two.tool('final_word', {})), 'nothing to say is an answer too');
    assert.equal(await none, '');
});

test('no start message and no hub text names the end of the match as the point to stop', () => {
    const { KICKOFF } = require(HUB);
    assert.match(KICKOFF, /until one of them answers taskComplete: true/);
    const ui = require('node:fs').readFileSync(path.join(__dirname, '..', 'js', 'mcp-ui.js'), 'utf8')
        + require('node:fs').readFileSync(path.join(__dirname, '..', 'js', 'ui.js'), 'utf8');
    for (const text of [KICKOFF, ui, require('node:fs').readFileSync(HUB, 'utf8').replace(/^\s*\/\/.*$/gm, '')])
        assert.doesNotMatch(text, /stop playing|ONLY when wait_for_turn returns matchOver|reports that the match is over/i);
});
