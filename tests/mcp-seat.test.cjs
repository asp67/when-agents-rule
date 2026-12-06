// An MCP seat's turn (docs/MCP-ARENA.md): its harness's calls come back through the hub
// link and run through the same parser as a library seat's tool calls.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { createMatch } = require('../tools/bench/realm.cjs');

async function mcpSeat(answers) {
    const m = await createMatch({ kind: 'board', seed: 'mcp-seat', seats: [
        { civ: 'greek', age: 'bronze', buildings: [['town_center', -250, 0]], units: [['worker', -230, 0]] },
        { civ: 'persian', age: 'bronze', buildings: [['town_center', 250, 0]] }] });
    // The request path needs what a page has and the bench realm leaves out.
    Object.assign(m.context, { AbortController, setTimeout, clearTimeout });
    const mgr = m.game.openAIAIManager, c = m.controllers[0];
    c.model = { provider: 'mcp', endpoint: 'http://127.0.0.1:8765', mcpToken: 'seat-token-test0001', model: 'Claude Code' };
    const sent = [];
    // A stand-in for the hub link: it records what the seat was sent and answers with
    // the calls a harness would have made before end_turn.
    const link = { playTurn: async (token, turn, text, rules, signal, timing) => {
        sent.push({ token, turn, text, rules, timing });
        return answers.shift() || [];
    } };
    mgr._mcpLinks = new Map([['http://127.0.0.1:8765', link]]);
    return { m, mgr, c, sent };
}

test('an MCP seat is sent the turn a library seat would be, and its calls become the same commands', async () => {
    const { mgr, c, sent } = await mcpSeat([
        [{ name: 'plan', args: { objective: 'Grow', plan: ['workers'] } }, { name: 'train_unit', args: { unitType: 'worker', reason: 'more hands' } }]
    ]);
    const env = await mgr.sendToOpenAI(c, mgr.buildGameStateJSON(c));
    assert.deepEqual(JSON.parse(JSON.stringify(env.commands)), [{ action: 'train_unit', params: { unitType: 'worker', reason: 'more hands' } }]);
    assert.equal(env.objective, 'Grow');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].token, 'seat-token-test0001');
    assert.match(sent[0].text, /Game State JSON:\n\{/, 'the state, as a library seat gets it');
    assert.match(sent[0].rules, /greek|Greek/i, 'and the seat\'s system prompt, for its first turn');
    assert.equal(c._answeredVia, 'tool_call', 'answered over the tool channel, as a library seat');
});

// The hub tells the harness how much of the round is left (asp67, 27 Oct: Hermes answered
// after 167 s of a 120 s round). Turn-based only: a free-running seat has no round.
test('a turn-based MCP seat\'s turn carries what is left of the round', async () => {
    const { m, mgr, c, sent } = await mcpSeat([[{ name: 'train_unit', args: { unitType: 'worker', reason: 'r' } }]]);
    mgr.turnBased = true;
    mgr._roundTimeoutMs = 120000;
    mgr._roundStartedAt = require('node:vm').runInContext('Date.now()', m.context) - 30000;   // the realm's own clock
    await mgr.sendToOpenAI(c, mgr.buildGameStateJSON(c));
    assert.equal(sent[0].timing.roundMs, 120000);
    assert.ok(sent[0].timing.msLeft > 85000 && sent[0].timing.msLeft <= 90000, String(sent[0].timing.msLeft));
});

test('a turn ended with no command is a wait, and the next turn carries the last result', async () => {
    const { mgr, c, sent } = await mcpSeat([[{ name: 'plan', args: { objective: 'Hold' } }], []]);
    const env = await mgr.sendToOpenAI(c, mgr.buildGameStateJSON(c));
    assert.equal(JSON.stringify(env.commands.map(x => x.action)), '["wait"]');
    // The executor wrote its result; a library seat would read it as the answer to its call.
    c.lastActionResult = 'OK - Waited this turn.';
    await mgr.sendToOpenAI(c, mgr.buildGameStateJSON(c));
    assert.match(sent[1].text, /RESULT of your PREVIOUS turn's commands: OK - Waited this turn\./);
});

// The whole chain, nothing stood in for: a game seat, the page's link (js/mcp-link.js),
// the hub (tools/mcp/war-mcp-hub.cjs) and a scripted harness speaking MCP over HTTP.
test('end to end: a harness over MCP plays a game seat through the hub', { timeout: 20000 }, async t => {
    const { spawn } = require('node:child_process'), path = require('node:path');
    const WarMcpLink = require('../js/mcp-link.js');
    const hub = await new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'mcp', 'war-mcp-hub.cjs'), '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = ''; p.stdout.on('data', c => { out += c; const mm = /127\.0\.0\.1:(\d+)/.exec(out); if (mm) resolve({ p, port: +mm[1] }); });
        p.on('exit', code => reject(new Error('hub exited ' + code)));
    });
    t.after(() => hub.p.kill());
    const base = 'http://127.0.0.1:' + hub.port, TOKEN = 'seat-token-e2e00001';
    const m = await createMatch({ kind: 'board', seed: 'mcp-e2e', seats: [
        { civ: 'greek', age: 'bronze', buildings: [['town_center', -250, 0]], units: [['worker', -230, 0]] },
        { civ: 'persian', age: 'bronze', buildings: [['town_center', 250, 0]] }] });
    Object.assign(m.context, { AbortController, setTimeout, clearTimeout });
    const mgr = m.game.openAIAIManager, c = m.controllers[0];
    c.model = { provider: 'mcp', endpoint: base, mcpToken: TOKEN, model: 'scripted harness' };
    const link = new WarMcpLink(base);
    t.after(() => link.close());
    mgr._mcpLinks = new Map([[base, link]]);
    link.connect();
    link.setSeats([{ token: TOKEN, seat: 1, name: 'scripted harness' }]);
    const seen = [];
    link.onChange((tok, st) => seen.push(st.joined ? 'joined' : st.harness ? 'harness' : st.hub ? 'hub' : 'none'));
    await new Promise(r => setTimeout(r, 150));
    let id = 1;
    const mcp = async (method, params) => (await (await fetch(base + '/mcp/' + TOKEN, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) })).json()).result;
    const tool = async (name, args = {}) => (await mcp('tools/call', { name, arguments: args })).content[0].text;
    assert.match(await tool('join'), /joined as seat 1/);
    assert.ok(link.status(TOKEN).joined, 'the page knows the seat joined (its dot turns green)');
    // The seat's turn starts on the page; the harness, waiting, receives it.
    const answer = mgr.sendToOpenAI(c, mgr.buildGameStateJSON(c));
    const state = await tool('wait_for_turn');
    assert.match(state, /^IT IS YOUR TURN[\s\S]*RULES OF THE GAME[\s\S]*Game State JSON:/, 'the first turn says what to do, carries the rules, then the state');
    assert.match(await tool('train_unit', { unitType: 'worker', reason: 'e2e' }), /^Queued \(1\/3\): train_unit[\s\S]*You can give 2 more, or call end_turn\./);
    assert.match(await tool('end_turn'), /Turn ended/);
    const env = await answer;
    assert.equal(JSON.stringify(env.commands), JSON.stringify([{ action: 'train_unit', params: { unitType: 'worker', reason: 'e2e' } }]));
    assert.ok(seen.includes('joined'));
    assert.match(await tool('get_rules'), /greek|Greek/i, 'get_rules has the seat\'s system prompt');
});

// asp67, 27 Oct: "after quitting the arena, all 4 seats still showed green even though I
// restarted the MCP hub". The page kept "joined" from before; the hub had said so once.
test('a seat\'s dot is green only while its harness is joined: not after the match, not after a hub restart', { timeout: 20000 }, async t => {
    const { spawn } = require('node:child_process'), path = require('node:path');
    const WarMcpLink = require('../js/mcp-link.js');
    const startHub = port => new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'mcp', 'war-mcp-hub.cjs'), '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = ''; p.stdout.on('data', c => { out += c; const mm = /127\.0\.0\.1:(\d+)/.exec(out); if (mm) resolve({ p, port: +mm[1] }); });
        p.on('exit', code => reject(new Error('hub exited ' + code)));
    });
    let hub = await startHub(0);
    t.after(() => hub.p.kill());
    const base = 'http://127.0.0.1:' + hub.port, TOKEN = 'seat-token-dots0001';
    const link = new WarMcpLink(base);
    t.after(() => link.close());
    link.connect();
    link.setSeats([{ token: TOKEN, seat: 1, name: 'h' }]);
    await new Promise(r => setTimeout(r, 150));
    const join = async () => (await (await fetch(base + '/mcp/' + TOKEN, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'join', arguments: {} } }) })).json()).result.content[0].text;
    assert.match(await join(), /joined as seat 1/);
    await new Promise(r => setTimeout(r, 100));
    assert.equal(link.status(TOKEN).joined, true);
    link.over(TOKEN, {});
    assert.deepEqual(link.status(TOKEN), { hub: true, harness: true, joined: false, checked: false, client: '' }, 'after the match: harness in, not joined');
    assert.match(await join(), /joined as seat 1/);
    await new Promise(r => setTimeout(r, 100));
    assert.equal(link.status(TOKEN).joined, true);
    // The hub restarts on the same port; the page reconnects to a hub that knows no harness.
    const port = hub.port;
    await new Promise(r => { hub.p.once('exit', r); hub.p.kill(); });
    hub = await startHub(port);
    for (let i = 0; i < 40 && !link.hubUp; i++) await new Promise(r => setTimeout(r, 100));
    assert.equal(link.hubUp, true, 'reconnected');
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(link.status(TOKEN), { hub: true, harness: false, joined: false, checked: false, client: '' }, 'red: waiting for the harness');
});

// The "harness idle" marker reads how long the seat's harness has made no call to the hub.
test('the link knows how long a seat\'s harness has been quiet', () => {
    const WarMcpLink = require('../js/mcp-link.js');
    const link = new WarMcpLink('http://127.0.0.1:1');
    link.setSeats([{ token: 'seat-token-quiet001', seat: 1 }]);
    assert.equal(link.quietMs('seat-token-quiet001'), null, 'nothing before its first call');
    link._fromHub({ type: 'call', token: 'seat-token-quiet001' });
    const s = link.state.get('seat-token-quiet001');
    s.lastCall -= 200000;
    assert.ok(link.quietMs('seat-token-quiet001') >= 200000);
    link._fromHub({ type: 'call', token: 'seat-token-quiet001' });
    assert.ok(link.quietMs('seat-token-quiet001') < 1000, 'a call resets it');
    assert.equal(link.quietMs('seat-token-unknown'), null);
});

// A quiet harness that took its last turn is thinking over it; one that did not has stopped.
test('the link knows whether a seat\'s harness took the last turn sent to it', async () => {
    const WarMcpLink = require('../js/mcp-link.js');
    const link = new WarMcpLink('http://127.0.0.1:1');
    const T = 'seat-token-took0001';
    link.setSeats([{ token: T, seat: 1 }]);
    assert.equal(link.tookLastTurn(T), null, 'nothing from a hub that never says');
    link._fromHub({ type: 'took', token: 'seat-token-other001', turn: 1 });
    const ac = new AbortController();
    link.playTurn(T, 4, 'state', '', ac.signal).catch(() => {});
    assert.equal(link.tookLastTurn(T), false, 'sent, not taken');
    link._fromHub({ type: 'took', token: T, turn: 4 });
    assert.equal(link.tookLastTurn(T), true, 'taken');
    await new Promise(r => setTimeout(r, 5));
    link.playTurn(T, 4, 'state', '', ac.signal).catch(() => {});   // the next ask, same turn number
    assert.equal(link.tookLastTurn(T), false, 'a newer turn not taken yet');
    ac.abort();
});

test('stopping a match tells each MCP seat\'s harness it is over', async () => {
    const { mgr, c } = await mcpSeat([]);
    const told = [];
    mgr._mcpLinks.get('http://127.0.0.1:8765').over = (token, result) => told.push({ token, result });
    mgr.aiControllers = [c];
    mgr.stop();
    assert.equal(told.length, 1);
    assert.equal(told[0].token, 'seat-token-test0001');
    assert.equal(told[0].result.defeated, false);
});

// asp67, 6 Dec (a 4-match real-time season with Hermes): between joining and the first turn
// its harness heard "The match is over. Stop playing" three times. A manager stopped again
// (as the next match starts) told its seats a second time; a failed Start told seats that
// stay joined for the next try. Once, and never for a start that failed.
test('a stopped match tells an MCP seat it is over once, however often it is stopped', async () => {
    const { mgr, c } = await mcpSeat([]);
    let overs = 0; mgr._mcpLinks.get('http://127.0.0.1:8765').over = () => { overs++; };
    mgr.aiControllers = [c];
    mgr.stop();
    mgr.stop();   // the next match starting (js/game.js) stops the finished manager again
    assert.equal(overs, 1);
});

test('a failed arena Start leaves its MCP seats joined: no "over", not then and not at the next try', async () => {
    const { m, mgr, c } = await mcpSeat([]);
    let overs = 0; mgr._mcpLinks.get('http://127.0.0.1:8765').over = () => { overs++; };
    mgr.aiControllers = [c];
    const g = m.game, shown = [];
    m.context.requestAnimationFrame = cb => setTimeout(cb, 0);
    g.ui = Object.assign(g.ui || {}, { showArenaSetup: () => shown.push('setup'), showErrorMessage: msg => shown.push(msg) });
    // The start gets as far as the new manager, then fails.
    g._startArenaFromSetup = async () => { g.openAIAIManager = mgr; throw new Error('the world would not load'); };
    assert.equal(await g.startArenaFromSetup({ seed: 'x', setup: [] }), null);
    assert.deepEqual(shown.slice(0, 1), ['setup'], 'the setup is shown again for another try');
    assert.equal(overs, 0, 'the harness is not told the match is over');
    mgr.stop();   // the next try stops the failed manager first (js/game.js)
    assert.equal(overs, 0, 'nor when the next try starts');
});

test('an MCP seat is asked the closing question through its harness, and its final word is recorded like a library seat\'s', async () => {
    const { mgr, c } = await mcpSeat([]);
    const asked = [], notes = [];
    const link = mgr._mcpLinks.get('http://127.0.0.1:8765');
    link.finalWord = async (token, text) => { asked.push({ token, text }); return 'I scouted too late.'; };
    let overs = 0; link.over = () => { overs++; };
    mgr.transcripts = { note: (id, o) => notes.push(o), turnsFor: () => 0, record() {}, noteResult() {} };
    await mgr.askFinalWord(c, 'ended', { won: false, winner: 'persian' });
    assert.equal(asked.length, 1);
    assert.match(asked[0].text, /THE MATCH HAS ENDED[\s\S]*persian took it/, 'the same closing message a library seat gets');
    const fw = notes.find(n => n.type === 'final_word');
    assert.ok(fw && fw.text === 'I scouted too late.' && !fw.error, JSON.stringify(fw));
    mgr.aiControllers = [c];
    mgr.stop();
    assert.equal(overs, 0, 'no bare "over" after the closing message');
});

// asp67, 6 Dec: an MCP seat beside a library seat, in real time. Turn-based is an MCP
// seat's default, no longer forced; real time must work and must not tell the harness
// about rounds it does not have.
async function hubMatch(t, token, seed) {
    const { spawn } = require('node:child_process'), path = require('node:path');
    const WarMcpLink = require('../js/mcp-link.js');
    const hub = await new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'mcp', 'war-mcp-hub.cjs'), '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = ''; p.stdout.on('data', c => { out += c; const mm = /127\.0\.0\.1:(\d+)/.exec(out); if (mm) resolve({ p, port: +mm[1] }); });
        p.on('exit', code => reject(new Error('hub exited ' + code)));
    });
    t.after(() => hub.p.kill());
    const base = 'http://127.0.0.1:' + hub.port;
    const m = await createMatch({ kind: 'board', seed, seats: [
        { civ: 'greek', age: 'bronze', buildings: [['town_center', -250, 0]], units: [['worker', -230, 0]] },
        { civ: 'persian', age: 'bronze', buildings: [['town_center', 250, 0]] }] });
    Object.assign(m.context, { AbortController, setTimeout, clearTimeout });
    const mgr = m.game.openAIAIManager, c = m.controllers[0];
    c.model = { provider: 'mcp', endpoint: base, mcpToken: token, model: 'scripted harness' };
    const link = new WarMcpLink(base);
    t.after(() => link.close());
    mgr._mcpLinks = new Map([[base, link]]);
    link.connect();
    link.setSeats([{ token, seat: 1, name: 'scripted harness' }]);
    await new Promise(r => setTimeout(r, 150));
    let id = 1;
    const mcp = async (method, params) => (await (await fetch(base + '/mcp/' + token, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) })).json()).result;
    const tool = async (name, args = {}) => (await mcp('tools/call', { name, arguments: args })).content[0].text;
    assert.match(await tool('join'), /joined as seat 1/);
    return { m, mgr, c, link, tool };
}

test('real time: an MCP seat\'s commands run as its harness ends the turn, and it hears no word of rounds', { timeout: 20000 }, async t => {
    const { m, mgr, c, tool } = await hubMatch(t, 'seat-token-rt000001', 'mcp-rt');
    assert.equal(mgr.turnBased, false);
    const food = c.aiPlayer.resources.food;
    // One lane, as the game builds it for a seat it creates (the realm's seats have none),
    // and the seat let go: the realm holds its seats paused and drives turns by hand.
    c.seat = c; c.paused = false;
    c.lanes = [Object.assign(Object.create(c), { laneNo: 0, busy: false, pendingLog: [] })];
    // The real-time loop itself asks the seat: no round, the answer applied as it lands.
    await mgr.update(16);
    assert.equal(c.lanes[0].busy, true, 'the real-time loop sent the seat its turn');
    const turn = await tool('wait_for_turn');
    assert.match(turn, /^IT IS YOUR TURN\. Read the state/, 'no time-left line: there is no round');
    assert.doesNotMatch(turn.slice(0, 300), /round/i);
    const queued = await tool('train_unit', { unitType: 'worker', reason: 'rt' });
    assert.match(queued, /^Queued \(1\/3\): train_unit\. It runs when you call end_turn; its result comes with your next turn\. You can give 2 more, or call end_turn\.$/);
    assert.match(await tool('end_turn'), /Turn ended/);
    for (let i = 0; i < 50 && !c.lastActionResult; i++) await new Promise(r => setTimeout(r, 20));
    assert.match(String(c.lastActionResult), /^OK - Training worker at town_center/, 'the command ran with no round to close');
    assert.ok(c.aiPlayer.resources.food < food, 'and was paid for');
    assert.equal(c.lanes.every(l => !l.busy), true, 'the seat is free for its next turn');
    void m;
});

test('turn-based: the harness still hears that its commands run when the round closes', { timeout: 20000 }, async t => {
    const { mgr, c, tool } = await hubMatch(t, 'seat-token-tb000001', 'mcp-tb');
    mgr.turnBased = true;
    const answer = mgr.sendToOpenAI(c, mgr.buildGameStateJSON(c));
    await tool('wait_for_turn');
    assert.match(await tool('train_unit', { unitType: 'worker', reason: 'tb' }), /^Queued \(1\/3\): train_unit\. It runs when the round closes, together with every other player's commands; its result comes with your next turn\./);
    await tool('end_turn');
    await answer;
});

test('real time: a turn the game stopped waiting for tells a late command so, without a round', { timeout: 20000 }, async t => {
    const { link, tool } = await hubMatch(t, 'seat-token-late0001', 'mcp-late');
    const ctl = new AbortController();
    const turn = link.playTurn('seat-token-late0001', 1, 'Game State JSON:\n{}', 'rules', ctl.signal, null, true).catch(e => e);
    await tool('wait_for_turn');
    ctl.abort();                       // requestAbortMs ran out: the page closes the turn
    assert.equal((await turn).name, 'AbortError');
    await new Promise(r => setTimeout(r, 100));
    const late = await tool('train_unit', { unitType: 'worker', reason: 'late' });
    assert.match(late, /^Too late: your turn closed before this arrived, because the game stopped waiting for your end_turn \(this came \d+ s after the turn was handed to you\)\. It was not run\./);
    assert.doesNotMatch(late, /round/i);
});
