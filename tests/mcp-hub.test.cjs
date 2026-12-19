// The WAR MCP hub (tools/mcp/war-mcp-hub.cjs, docs/MCP-ARENA.md): a harness's view over
// MCP (HTTP), the arena page's view over the WebSocket, and the stdio fallback.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const HUB = path.join(__dirname, '..', 'tools', 'mcp', 'war-mcp-hub.cjs');
const { currentTools, text, OUT } = require('../tools/mcp/build-tools.cjs');

function startHub(extra = []) {
    return new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [HUB, '--port', '0', '--wait-ms', '400', ...extra], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        p.stdout.on('data', c => { out += c; const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out); if (m) resolve({ p, port: +m[1] }); });
        p.on('exit', code => reject(new Error('hub exited ' + code + ' ' + out)));
    });
}
let rid = 1;
async function mcp(port, token, method, params, headers = {}) {
    const r = await fetch(`http://127.0.0.1:${port}/mcp/${token}`, { method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
        body: JSON.stringify({ jsonrpc: '2.0', id: rid++, method, params }) });
    return r.status === 200 ? r.json() : { status: r.status };
}
// A hub that stops answering fails a test, not the run: every test has a time limit.
const LIMIT = { timeout: 15000 };
const call = async (port, token, name, args = {}) => (await mcp(port, token, 'tools/call', { name, arguments: args })).result;
const said = r => r.content[0].text;

function fakePage(port) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/page`);
    const inbox = [], waiting = [];
    ws.onmessage = e => { const m = JSON.parse(e.data); const w = waiting.findIndex(x => x.pred(m)); if (w >= 0) waiting.splice(w, 1)[0].res(m); else inbox.push(m); };
    const next = pred => new Promise(res => { const i = inbox.findIndex(pred); if (i >= 0) res(inbox.splice(i, 1)[0]); else waiting.push({ pred, res }); });
    return new Promise(res => ws.onopen = () => res({ ws, send: o => ws.send(JSON.stringify(o)), next }));
}

test('war-tools.json is what openai-ai.js offers a library seat today', LIMIT, () => {
    const have = fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n');
    assert.equal(have, text(currentTools()), 'stale: run node tools/mcp/build-tools.cjs');
});

test('a harness sees the tools and the play prompt before any arena is open, and cannot join', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-aaaa1111';
    const init = await mcp(port, T, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.match(init.result.instructions, /First call join, with your seat code if the message that told you to play gave one\. Then play this loop[\s\S]*1\. Call wait_for_turn/);
    const names = (await mcp(port, T, 'tools/list')).result.tools.map(x => x.name);
    for (const n of ['join', 'wait_for_turn', 'end_turn', 'get_rules', 'train_unit', 'move_units', 'attack_target', 'plan']) assert.ok(names.includes(n), n);
    const play = (await mcp(port, T, 'prompts/get', { name: 'play' })).result.messages[0].content.text;
    assert.match(play, /wait_for_turn/);
    const j = await call(port, T, 'join');
    assert.ok(j.isError && /No WAR arena is open/.test(said(j)), said(j));
    assert.equal((await fetch(`http://127.0.0.1:${port}/mcp/x`, { method: 'POST', body: '{}' })).status, 404, 'a malformed seat address');
});

test('a turn: join, wait, three commands and a plan, a fourth refused, end_turn; then the match ends', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-bbbb2222', OTHER = 'seat-token-cccc3333';
    const pg = await fakePage(port);
    assert.equal((await pg.next(m => m.type === 'hello')).maxCommandsPerTurn, 3);
    // As the page lists a seat (WarMcpLink._sendArena): no rules. They are the seat's system
    // prompt and come with its first turn. This stand-in used to send them here, which the
    // page never does, so join's promise to return them could not be seen to be empty.
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1, name: 'Claude Code' }] });
    await new Promise(r => setTimeout(r, 50));
    const notListed = await call(port, OTHER, 'join');
    assert.ok(notListed.isError && /does not use this seat/.test(said(notListed)));
    assert.ok((await call(port, T, 'wait_for_turn')).isError, 'join comes first');
    const j = await call(port, T, 'join');
    assert.match(said(j), /^You have joined as seat 1[\s\S]*1\. Call wait_for_turn[\s\S]*3\. Call end_turn[\s\S]*Your next action: call wait_for_turn now\./, 'join tells the loop and the next call');
    assert.match(said(await call(port, T, 'get_rules')), /^No rules yet: they arrive with your first turn\./, 'and there are none before the first turn');
    assert.equal((await pg.next(m => m.type === 'harness')).token, T, 'the page sees the harness connect');
    assert.equal((await pg.next(m => m.type === 'join')).token, T, 'and join');
    // No turn yet: waiting, after --wait-ms.
    const waiting = JSON.parse(said(await call(port, T, 'wait_for_turn')));
    assert.equal(waiting.waiting, true); assert.match(waiting.next, /Call wait_for_turn again now/);
    // The turn arrives while the harness waits.
    const w = call(port, T, 'wait_for_turn');
    setTimeout(() => pg.send({ type: 'turn', token: T, turn: 7, state: { you: 'state of turn 7' }, rules: 'RULES FOR SEAT 1' }), 100);
    const turn = said(await w);
    assert.match(turn, /^IT IS YOUR TURN\. [\s\S]*then call end_turn\.\n\n/, 'the turn says what to do');
    assert.deepEqual(JSON.parse(turn.slice(turn.indexOf('\n\n') + 2)), { you: 'state of turn 7' });
    assert.equal(said(await call(port, T, 'get_rules')), 'RULES FOR SEAT 1', 'the rules came with the turn');
    assert.equal((await pg.next(m => m.type === 'took')).token, T, 'the page hears the harness took its turn');
    // Commands go to the page and its answer comes back.
    const answer = async () => { const a = await pg.next(m => m.type === 'action'); pg.send({ type: 'result', id: a.id, text: 'OK - ' + a.name }); return a; };
    for (const [name, args] of [['train_unit', { unitType: 'militia' }], ['plan', { objective: 'x' }], ['explore', {}], ['wait', {}]]) {
        const [r, a] = await Promise.all([call(port, T, name, args), answer()]);
        assert.equal(said(r), 'OK - ' + name); assert.equal(a.turn, 7); assert.deepEqual(a.args, args);
    }
    const fourth = await call(port, T, 'train_unit', { unitType: 'militia' });
    assert.ok(fourth.isError && /3 commands this turn/.test(said(fourth)), 'plan is free, the fourth command is not');
    const end = await call(port, T, 'end_turn');
    assert.match(said(end), /Turn ended\. Your next action: call wait_for_turn now\./);
    assert.equal((await pg.next(m => m.type === 'end_turn')).turn, 7);
    const outside = await call(port, T, 'train_unit', {});
    assert.match(said(outside), /It is not your turn/, 'no commands outside a turn');
    assert.ok(!outside.isError, 'told, not an error result: harnesses pause a server after a few errors');
    // An error from the game is an error result.
    pg.send({ type: 'turn', token: T, turn: 8, state: '{}' });
    await call(port, T, 'wait_for_turn');
    const [bad] = await Promise.all([call(port, T, 'build_structure', {}), (async () => { const a = await pg.next(m => m.type === 'action'); pg.send({ type: 'result', id: a.id, text: '[ERROR] no' }); })()]);
    assert.ok(bad.isError);
    // The match ends.
    pg.send({ type: 'over', token: T, result: { winner: 'greek' } });
    const over = JSON.parse(said(await call(port, T, 'wait_for_turn')));
    assert.equal(over.matchOver, true); assert.deepEqual(over.result, { winner: 'greek' }); assert.equal(over.taskComplete, true, 'nothing left to answer: the one stop signal');
    const status = await (await fetch(`http://127.0.0.1:${port}/status`)).json();
    assert.equal(status.page, true);
    assert.deepEqual(status.seats, [{ seat: 1, harness: true, joined: false }], 'told to stop, the harness is no longer joined');
    pg.ws.close();
});

test('only WAR pages and local pages may drive seats', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const evil = await mcp(port, 'seat-token-dddd4444', 'tools/list', undefined, { origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    const okLocal = await fetch(`http://127.0.0.1:${port}/status`, { headers: { origin: 'http://localhost:8100' } });
    assert.equal(okLocal.headers.get('access-control-allow-origin'), 'http://localhost:8100');
    assert.equal(okLocal.headers.get('access-control-allow-private-network'), 'true');
    const pre = await fetch(`http://127.0.0.1:${port}/status`, { method: 'OPTIONS', headers: { origin: 'https://asp67.github.io', 'access-control-request-private-network': 'true' } });
    assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-private-network'), 'true');
});

test('the stdio fallback forwards to the running hub', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const s = spawn(process.execPath, [HUB, '--stdio', '--token', 'seat-token-eeee5555', '--port', String(port)], { stdio: ['pipe', 'pipe', 'pipe'] });
    t.after(() => s.kill());
    const lines = [];
    const got = new Promise(res => s.stdout.on('data', c => { lines.push(...String(c).split('\n').filter(Boolean)); if (lines.length >= 2) res(); }));
    s.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '0' } } }) + '\n');
    s.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    s.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
    await got;
    const [a, b] = lines.map(l => JSON.parse(l));
    assert.equal(a.id, 1); assert.equal(a.result.protocolVersion, '2024-11-05');
    assert.equal(b.id, 2); assert.ok(b.result.tools.some(x => x.name === 'join'), 'a notification gets no line');
});

// asp67, 26 Oct: "after quitting the arena and returning to the arena config page, the ready
// button keeps alternating between ready and hub not running". A second WAR page (a preview
// left open elsewhere) took the hub's one page slot, the first reconnected and took it back,
// every two seconds. Pages now share the hub, each hearing only about its own seats.
test('two WAR pages share the hub without knocking each other off; a page that comes back finds its harness joined', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const A = 'seat-token-ffff6666', B = 'seat-token-gggg7777';
    const pa = await fakePage(port), pb = await fakePage(port);
    pa.send({ type: 'arena', seats: [{ token: A, seat: 1 }] });
    pb.send({ type: 'arena', seats: [{ token: B, seat: 2 }] });
    await new Promise(r => setTimeout(r, 50));
    assert.match(said(await call(port, A, 'join')), /joined as seat 1/);
    assert.equal((await pa.next(m => m.type === 'join')).token, A);
    await new Promise(r => setTimeout(r, 300));
    let closedB = false; pb.ws.onclose = () => { closedB = true; };
    assert.equal(closedB, false, 'the second page was not dropped');
    assert.equal((await (await fetch(`http://127.0.0.1:${port}/status`)).json()).pages, 2);
    // Page A goes away and comes back (a reload): its harness is still joined.
    pa.ws.close();
    await new Promise(r => setTimeout(r, 100));
    const pa2 = await fakePage(port);
    pa2.send({ type: 'arena', seats: [{ token: A, seat: 1 }] });
    assert.equal((await pa2.next(m => m.type === 'join')).token, A, 'the returning page sees the seat ready at once');
    pa2.ws.close(); pb.ws.close();
});

// asp67, 27 Oct: ChatGPT and OpenCode "keep timing out" although the hub showed them giving
// commands and ending their turns. A second WAR page listing the same seats (an older tab,
// another setup) had taken them over: their commands went to a page without the turn, which
// answered "That turn has closed", and their end_turn to nobody -- every round missed.
test('the page that sends a seat its turn gets its commands and end_turn, whoever listed the seat last', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-pppp2222';
    const playing = await fakePage(port), other = await fakePage(port);
    playing.send({ type: 'arena', seats: [{ token: T, seat: 2 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');
    other.send({ type: 'arena', seats: [{ token: T, seat: 2 }] });   // the other page lists it too
    await new Promise(r => setTimeout(r, 50));
    playing.send({ type: 'turn', token: T, turn: 11, state: '{}' });
    assert.match(said(await call(port, T, 'wait_for_turn')), /^IT IS YOUR TURN/);
    const sent = call(port, T, 'upgrade_age', { reason: 'x' });
    const action = await playing.next(m => m.type === 'action');
    assert.equal(action.turn, 11, 'the command reached the page that holds the turn');
    playing.send({ type: 'result', id: action.id, text: 'Queued (1/3)' });
    assert.match(said(await sent), /Queued/);
    await call(port, T, 'end_turn');
    assert.equal((await playing.next(m => m.type === 'end_turn')).turn, 11, 'and so did end_turn');
    playing.ws.close(); other.ws.close();
});

// asp67, 25 Nov 2026: a match ran in one tab; the same page, opened in a second tab, drew its
// arena setup with the same saved seats, and the hub gave both seats to it. Its reload then
// released them, and the hub threw away every turn the playing tab sent after: both harnesses
// polled "no WAR arena has this seat" to the end of the match.
test('a second tab listing the seats of a running match, then reloading, leaves the match its seats', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-twotab01';
    const playing = await fakePage(port);
    playing.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');
    playing.send({ type: 'turn', token: T, turn: 3, state: '{}' });
    assert.match(said(await call(port, T, 'wait_for_turn')), /^IT IS YOUR TURN/);
    const second = await fakePage(port);
    second.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });   // its setup, the same saved seats
    await new Promise(r => setTimeout(r, 50));
    second.ws.close();                                                // the reload
    await new Promise(r => setTimeout(r, 100));
    const sent = call(port, T, 'train_unit', { unitType: 'worker' });
    const action = await playing.next(m => m.type === 'action');
    assert.equal(action.turn, 3, 'the open turn survived, and its command reached the playing tab');
    playing.send({ type: 'result', id: action.id, text: 'Queued (1/3)' });
    assert.match(said(await sent), /Queued/);
    await call(port, T, 'end_turn');
    playing.send({ type: 'turn', token: T, turn: 4, state: '{}' });
    assert.match(said(await call(port, T, 'wait_for_turn')), /^IT IS YOUR TURN/, 'and the next turn arrives');
    const st = await (await fetch(`http://127.0.0.1:${port}/status`)).json();
    assert.deepEqual([st.seats.length, st.detached.length], [1, 0]);
    playing.ws.close();
});

test('a seat moves to another page still listing it; a released seat is listed again by its next turn', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-handoff1';
    // Two setups list the seat, the newer one goes away: the older still has it.
    const older = await fakePage(port), newer = await fakePage(port);
    older.send({ type: 'arena', seats: [{ token: T, seat: 2 }] });
    await new Promise(r => setTimeout(r, 50));
    newer.send({ type: 'arena', seats: [{ token: T, seat: 2 }] });
    await new Promise(r => setTimeout(r, 50));
    newer.ws.close();
    await new Promise(r => setTimeout(r, 100));
    assert.match(said(await call(port, T, 'join')), /joined as seat 2/, 'not "the open arena does not use this seat"');
    assert.equal((await older.next(m => m.type === 'join')).token, T, 'the older page hears the join');
    // Mid-turn the page drops the seat from its list: the harness hears what happened.
    older.send({ type: 'turn', token: T, turn: 8, state: '{}' });
    await call(port, T, 'wait_for_turn');
    older.send({ type: 'arena', seats: [] });
    await new Promise(r => setTimeout(r, 50));
    const cmd = await call(port, T, 'train_unit', { unitType: 'worker' });
    assert.match(said(cmd), /^Your turn was lost: the WAR page that had your seat was closed or reloaded/);
    assert.ok(!cmd.isError);
    assert.match(said(await call(port, T, 'check_connection')), /no WAR page has your seat right now/);
    const st = await (await fetch(`http://127.0.0.1:${port}/status`)).json();
    assert.deepEqual([st.seats.length, st.detached], [0, [{ seat: 2, harness: true, joined: true }]], 'the waiting seat is shown, not hidden');
    // The page sends the seat a turn after all: the seat is listed again and plays on.
    older.send({ type: 'turn', token: T, turn: 9, state: '{}' });
    assert.match(said(await call(port, T, 'wait_for_turn')), /^IT IS YOUR TURN/);
    const sent = call(port, T, 'train_unit', { unitType: 'worker' });
    const action = await older.next(m => m.type === 'action');
    assert.equal(action.turn, 9);
    older.send({ type: 'result', id: action.id, text: 'Queued (1/3)' });
    await sent;
    older.ws.close();
});

// asp67, 27 Oct: Antigravity, its config edited to a new seat address, kept calling the old
// one and told the user the NEW address was refused. The refusal names the address called.
// And every call is reported to the page, which marks a harness quiet for over a round idle.
test('a refused join names the address it was called on; the page hears every call of a listed seat', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-qqqq3333', OLD = 'seat-token-oldaddress';
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 3 }] });
    await new Promise(r => setTimeout(r, 50));
    const refused = await call(port, OLD, 'join');
    assert.equal(refused.isError, true);
    assert.match(said(refused), new RegExp(`You called http://127\.0\.0\.1:${port}/mcp/${OLD}`));
    assert.match(said(refused), /reload or restart/);
    await call(port, T, 'join');
    assert.equal((await pg.next(m => m.type === 'call')).token, T, 'a call of the listed seat reaches its page');
    await call(port, T, 'get_rules');
    assert.equal((await pg.next(m => m.type === 'call')).token, T);
    pg.ws.close();
});

// asp67, 27 Oct: Hermes thought 167 s in a 120 s round; its late commands got "It is not your
// turn" as errors, it paused the server for a minute, and the next turn -- waiting in the hub
// meanwhile -- reached it with 5 s left. The harness now hears the time left and "too late".
test('a turn says how much of its round is left; commands after the round closed hear they came too late', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-late0001';
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');
    pg.send({ type: 'turn', token: T, turn: 5, state: '{}', msLeft: 120000, roundMs: 120000 });
    await new Promise(r => setTimeout(r, 300));          // waiting in the hub counts down
    assert.match(said(await call(port, T, 'wait_for_turn')), /^IT IS YOUR TURN\. About 1(19|20) s of this round are left \(a round is 120 s\)/);
    pg.send({ type: 'turn_over', token: T, turn: 5 });
    pg.send({ type: 'turn', token: T, turn: 6, state: '{}', msLeft: 1000, roundMs: 120000 });
    await new Promise(r => setTimeout(r, 50));
    const late = await call(port, T, 'train_unit', { unitType: 'worker' });
    assert.match(said(late), /^Too late: your turn closed before this arrived, because the round ran out \(a round is 120 s; this came \d+ s after the turn was handed to you\)\. It was not run\. Your next turn is waiting/);
    assert.ok(!late.isError);
    // A turn whose round closed before anyone picked it up is not handed out stale.
    pg.send({ type: 'turn_over', token: T, turn: 6 });
    await new Promise(r => setTimeout(r, 50));
    assert.match(said(await call(port, T, 'wait_for_turn')), /"waiting":true/);
    pg.ws.close();
});

// The shared address (asp67, 27 Oct): one per computer, set up once in every harness; the
// seat is chosen by join's code and carried by the MCP session. A page watching the hub (the
// setup assistant) hears which harness connected and which passed check_connection -- never
// turns or actions. check_connection starts nothing, and in a match it is no command.
async function shared(port, method, params, sid) {
    const r = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST',
        headers: Object.assign({ 'content-type': 'application/json' }, sid ? { 'mcp-session-id': sid } : {}),
        body: JSON.stringify({ jsonrpc: '2.0', id: rid++, method, params }) });
    return { body: await r.json(), sid: r.headers.get('mcp-session-id') };
}
const sharedCall = async (port, sid, name, args = {}) => (await shared(port, 'tools/call', { name, arguments: args }, sid)).body.result;
const initShared = async (port, name) => (await shared(port, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1' } })).sid;

test('the shared address: a session joins a seat by its code, and keeps it', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-shar0001';
    assert.equal((await (await fetch(`http://127.0.0.1:${port}/status`)).json()).version, '0.3.11');
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 2 }] });
    await new Promise(r => setTimeout(r, 50));
    const sid = await initShared(port, 'claude-code');
    assert.ok(sid, 'initialize hands out an Mcp-Session-Id');
    assert.match(said(await sharedCall(port, sid, 'wait_for_turn')), /You have not joined a seat yet: call join with your seat code/);
    const wrong = await sharedCall(port, sid, 'join', { code: 'seat-token-nothere1' });
    assert.ok(wrong.isError && /The open arena has no seat with the code seat-token-nothere1/.test(said(wrong)), said(wrong));
    assert.match(said(await sharedCall(port, sid, 'join', { code: T })), /You have joined as seat 2/);
    const joined = await pg.next(m => m.type === 'join');
    assert.equal(joined.token, T);
    assert.equal(joined.client, 'claude-code', 'the page hears which harness joined');
    // From now on the session's calls are the seat's.
    pg.send({ type: 'turn', token: T, turn: 1, state: '{}' });
    assert.match(said(await sharedCall(port, sid, 'wait_for_turn')), /^IT IS YOUR TURN/);
    const sent = sharedCall(port, sid, 'train_unit', { unitType: 'worker' });
    const action = await pg.next(m => m.type === 'action');
    assert.equal(action.token, T);
    pg.send({ type: 'result', id: action.id, text: 'Queued (1/3)' });
    assert.match(said(await sent), /Queued/);
    // The harness restarted: a new session takes the seat over with the same code; the old one lost it.
    const sid2 = await initShared(port, 'claude-code');
    assert.match(said(await sharedCall(port, sid2, 'join', { code: T })), /You have joined as seat 2/);
    assert.match(said(await sharedCall(port, sid, 'end_turn')), /You have not joined a seat yet/);
    // A session id the hub does not know (it restarted) is adopted, and asked for the code.
    assert.match(said(await sharedCall(port, 'unknown-session-1', 'wait_for_turn')), /call join with your seat code as its argument "code"/);
    // 0.3.8 (asp67, 6 Dec): Hermes joined with "seatCode", accepted while its session was bound;
    // after a hub restart it heard "call join with your seat code" and took the hub to refuse
    // the code it had just accepted. The answer now names the argument it sent and the one read.
    const misnamed = await sharedCall(port, 'unknown-session-2', 'join', { seatCode: T });
    assert.ok(misnamed.isError && /reads the seat code only from its argument "code"; you sent "seatCode"/.test(said(misnamed)), said(misnamed));
    assert.match(said(await sharedCall(port, 'unknown-session-2', 'join', { code: T })), /You have joined as seat 2/);
    // No session id at all: join explains and names the seat's own address.
    const none = await (await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'join', arguments: { code: T } } }) })).json();
    assert.match(none.result.content[0].text, new RegExp(`sends no MCP session id[\\s\\S]*${port}/mcp/${T}`));
    pg.ws.close();
});

test('check_connection: a watching page hears the harness and the check; in a match it is no command', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-watch001';
    const watcher = await fakePage(port);
    watcher.send({ type: 'watch' });
    await new Promise(r => setTimeout(r, 50));
    const sid = await initShared(port, 'Hermes Agent');
    const tools = (await shared(port, 'tools/list', {}, sid)).body.result.tools.map(x => x.name);
    assert.ok(tools.includes('check_connection'));
    assert.equal((await watcher.next(m => m.type === 'client')).name, 'Hermes Agent', 'the watcher hears which harness connected');
    assert.match(said(await sharedCall(port, sid, 'check_connection')), /^Connected: WAR reaches this harness, and its tools work\. Nothing more to do now: stop here\./);
    assert.equal((await watcher.next(m => m.type === 'check')).name, 'Hermes Agent');
    // A page that starts watching later still hears the harnesses already connected.
    const late = await fakePage(port);
    late.send({ type: 'watch' });
    assert.equal((await late.next(m => m.type === 'client')).name, 'Hermes Agent');
    // Later the seat plays in an arena on another page; mid-turn the check is no command.
    const arena = await fakePage(port);
    arena.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await sharedCall(port, sid, 'join', { code: T });
    arena.send({ type: 'turn', token: T, turn: 2, state: '{}' });
    await sharedCall(port, sid, 'wait_for_turn');
    const mid = said(await sharedCall(port, sid, 'check_connection'));
    assert.match(mid, /it is not a game command, changed nothing and did not use one of your commands\. It is still your turn/);
    const sent = sharedCall(port, sid, 'train_unit', { unitType: 'worker' });
    const action = await arena.next(m => m.type === 'action');
    assert.equal(action.name, 'train_unit', 'the check did not count: the command still goes to the arena');
    arena.send({ type: 'result', id: action.id, text: 'Queued (1/3)' });
    await sent;
    let leaked = false;
    watcher.ws.onmessage = e => { if (/"type":"(action|turn)"/.test(e.data)) leaked = true; };
    await new Promise(r => setTimeout(r, 100));
    assert.equal(leaked, false, 'the watcher never sees turns or actions');
    watcher.ws.close(); late.ws.close(); arena.ws.close();
});

// asp67, 28 Oct: a seat the user pauses in the arena. Its harness used to poll "not your turn
// yet" without knowing why, and commands sent into a turn open at the pause were answered
// "Queued" and never ran. Now it hears it is paused, and nothing is queued.
test('a paused seat hears it is paused, and nothing it sends is queued; resumed, it plays on', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-paus0001';
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');
    pg.send({ type: 'turn', token: T, turn: 4, state: '{}' });
    await call(port, T, 'wait_for_turn');
    pg.send({ type: 'turn_over', token: T, turn: 4 });          // the page closes the open turn
    pg.send({ type: 'paused', token: T, paused: true });
    await new Promise(r => setTimeout(r, 50));
    const cmd = await call(port, T, 'train_unit', { unitType: 'worker' });
    assert.match(said(cmd), /^Your seat is paused by the user: the match goes on without you, and nothing you send now runs\./);
    assert.ok(!cmd.isError);
    assert.match(said(await call(port, T, 'end_turn')), /^Your seat is paused by the user/);
    const wait = JSON.parse(said(await call(port, T, 'wait_for_turn')));
    assert.equal(wait.paused, true);
    assert.match(wait.next, /it hands you the next turn once you are resumed/);
    pg.send({ type: 'paused', token: T, paused: false });
    pg.send({ type: 'turn', token: T, turn: 5, state: '{}' });
    await new Promise(r => setTimeout(r, 50));
    assert.match(said(await call(port, T, 'wait_for_turn')), /^IT IS YOUR TURN/);
    const sent = call(port, T, 'train_unit', { unitType: 'worker' });
    const action = await pg.next(m => m.type === 'action');
    assert.equal(action.turn, 5, 'resumed, its commands reach the page again');
    pg.send({ type: 'result', id: action.id, text: 'Queued (1/3)' });
    await sent;
    pg.ws.close();
});

// asp67, 26 Oct: "do we have a mechanic that tells the harness when I quit the arena?" The
// page sends "over"; a harness busy at that moment hears it on its next wait, and the next
// arena waits for it to join again instead of showing the seat ready.
test('a match quit while the harness is busy: its next wait hears it is over, and the next arena waits for a new join', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-hhhh8888';
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');
    pg.send({ type: 'turn', token: T, turn: 1, state: '{}' });
    await call(port, T, 'wait_for_turn');                       // mid-turn now
    pg.send({ type: 'over', token: T, result: { defeated: false } });
    await new Promise(r => setTimeout(r, 50));
    const over = JSON.parse(said(await call(port, T, 'wait_for_turn')));
    assert.equal(over.matchOver, true, 'told, although no longer joined');
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });   // the next arena
    await new Promise(r => setTimeout(r, 50));
    const st = await (await fetch(`http://127.0.0.1:${port}/status`)).json();
    assert.deepEqual(st.seats, [{ seat: 1, harness: true, joined: false }], 'red until the harness joins again');
    pg.ws.close();
});

// A harness whose own timeout is shorter than the hub's wait gives up on wait_for_turn and
// moves on. The turn that arrives next must reach its next call, not the abandoned one.
test('a wait the harness gave up on does not swallow the next turn', LIMIT, async t => {
    const { p, port } = await startHub(['--wait-ms', '5000']); t.after(() => p.kill());
    const T = 'seat-token-iiii9999';
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');
    const ac = new AbortController();
    const abandoned = fetch(`http://127.0.0.1:${port}/mcp/${T}`, { method: 'POST', signal: ac.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'tools/call', params: { name: 'wait_for_turn', arguments: {} } }) }).catch(e => e.name);
    await new Promise(r => setTimeout(r, 150));
    ac.abort();
    assert.equal(await abandoned, 'AbortError');
    await new Promise(r => setTimeout(r, 100));
    pg.send({ type: 'turn', token: T, turn: 3, state: '{"turn":3}' });
    await new Promise(r => setTimeout(r, 100));
    const t0 = Date.now();
    const turn = said(await call(port, T, 'wait_for_turn'));
    assert.match(turn, /^IT IS YOUR TURN/, 'the next call gets the turn');
    assert.ok(Date.now() - t0 < 1000, 'at once, not after a wait: ' + (Date.now() - t0) + ' ms');
    pg.ws.close();
});

// asp67, 26 Oct, the first full game with an MCP seat: "The end of the game needs the final
// message with the request for the retrospective; currently the connection just closes."
// And the harness, busy when the match ended, got "Call join first" for its end_turn.
test('the end of a match: the closing message reaches the harness, its final word reaches the page, late calls hear the match is over', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-jjjj0000';
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');
    pg.send({ type: 'turn', token: T, turn: 4, state: '{}' });
    await call(port, T, 'wait_for_turn');                       // mid-turn when the match ends
    pg.send({ type: 'final', token: T, text: 'THE MATCH HAS ENDED. You did not win. Say what you would do differently.' });
    await new Promise(r => setTimeout(r, 50));
    const late = JSON.parse(said(await call(port, T, 'end_turn')));
    assert.equal(late.matchOver, true, 'not "Call join first"');
    // 0.3.10: four late calls at once brought the whole message four times. It comes from
    // wait_for_turn, and again if that answer was lost on the way.
    assert.equal(late.finalMessage, undefined);
    assert.match(late.next, /call wait_for_turn/);
    for (const again of [1, 2]) {
        const end = JSON.parse(said(await call(port, T, 'wait_for_turn')));
        assert.match(end.finalMessage, /THE MATCH HAS ENDED/, 'call ' + again);
        assert.match(end.next, /call(ing)? final_word/i);
    }
    const [answer, got] = await Promise.all([call(port, T, 'final_word', { text: 'I scouted too late.' }), pg.next(m => m.type === 'final_word')]);
    assert.match(said(answer), /recorded[\s\S]*taskComplete: true/, 'no evaluation follows: done with the final word');
    assert.equal(got.text, 'I scouted too late.');
    const after = JSON.parse(said(await call(port, T, 'wait_for_turn')));
    assert.equal(after.matchOver, true); assert.equal(after.taskComplete, true); assert.equal(after.finalMessage, undefined, 'answered once');
    pg.ws.close();
});

test('multi-match Arena Series: harness stays joined across matches without re-joining', LIMIT, async t => {
    const { p, port } = await startHub(); t.after(() => p.kill());
    const T = 'seat-token-ser00001';
    const pg = await fakePage(port);
    pg.send({ type: 'arena', seats: [{ token: T, seat: 1 }] });
    await new Promise(r => setTimeout(r, 50));
    await call(port, T, 'join');

    // Match 1 of 2 ends with seriesContinues: true -> roundOver: true, matchOver: false (NEVER matchOver: true!)
    pg.send({ type: 'final', token: T, text: 'Match 1 done.', seriesContinues: true, series: { round: 1, nextRound: 2, total: 2 } });
    await new Promise(r => setTimeout(r, 50));
    const end1 = JSON.parse(said(await call(port, T, 'wait_for_turn')));
    assert.equal(end1.roundOver, true);
    assert.equal(end1.matchOver, false);
    assert.equal(end1.seriesContinues, true);
    assert.equal(end1.taskComplete, false, 'between two matches the task goes on');
    assert.match(end1.next, /DO NOT STOP/);

    // Harness gives final_word and is told to call wait_for_turn for Match 2
    const [fwAns, fwGot] = await Promise.all([call(port, T, 'final_word', { text: 'GG match 1' }), pg.next(m => m.type === 'final_word')]);
    assert.equal(fwGot.text, 'GG match 1');
    assert.match(said(fwAns), /Match 2\/2.*DO NOT STOP/);

    // Page starts Match 2 with rotated seat 2 and sends Turn 1 — harness NEVER re-calls join!
    pg.send({ type: 'series_next', token: T, seat: 2, series: { round: 2, total: 2 } });
    pg.send({ type: 'turn', token: T, turn: 1, state: 'MATCH 2 STATE', rules: 'MATCH 2 RULES' });
    await new Promise(r => setTimeout(r, 50));
    const t2 = said(await call(port, T, 'wait_for_turn'));
    assert.match(t2, /^IT IS YOUR TURN[\s\S]*MATCH 2 STATE/);

    // Final match (2/2) ends with seriesContinues: false -> harness stops
    pg.send({ type: 'over', token: T, result: { won: true }, seriesContinues: false });
    await new Promise(r => setTimeout(r, 50));
    const end2 = JSON.parse(said(await call(port, T, 'wait_for_turn')));
    assert.equal(end2.matchOver, true);
    assert.equal(end2.seriesContinues, undefined);
    assert.equal(end2.taskComplete, true);
    pg.ws.close();
});
