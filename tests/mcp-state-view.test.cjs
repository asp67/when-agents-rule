// How an MCP seat reads its turns (hub 0.4.0, b1478): wait_for_turn with view "full" or
// "changes", and get_game_state for the open turn's full state. asp67, 23 December 2026:
// harnesses keep every state in their context, and 11 of 14 MCP surveys complained of it.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), readline = require('node:readline');
const ROOT = path.join(__dirname, '..'), HUB = path.join(ROOT, 'tools', 'mcp', 'war-mcp-hub.cjs');
const { diffState, splitTurn, buildsOn, changesText, WHOLE } = require(HUB);
const WarMcpLink = require('../js/mcp-link.js');
const { createMatch } = require('../tools/bench/realm.cjs');
const LIMIT = { timeout: 20000 };
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const clone = x => JSON.parse(JSON.stringify(x));

// A reader that follows the "How to read it" text and nothing else.
const same = (x, y) => isObj(x) ? Object.keys(y).every(k => x[k] === y[k]) : false;
const refers = (x, g) => isObj(g) ? same(x, g) : (x.id === g || (x.id == null && x.type === g));
const handle = c => c.id != null ? { id: c.id } : c.x != null && c.z != null ? { type: c.type, x: c.x, z: c.z } : { type: c.type };
function read(a, d) {
    if (Array.isArray(a) && isObj(d)) {
        const list = a.filter(x => !(d.noLongerListed || []).some(g => refers(x, g)));
        return list.map(x => { const c = (d.changed || []).find(y => same(x, handle(y))); return c ? read(x, c) : x; }).concat(d.new || []);
    }
    if (!isObj(a) || !isObj(d)) return d;
    const out = { ...a };
    for (const k of Object.keys(d)) if (k !== 'noLongerListed') out[k] = k in a ? read(a[k], d[k]) : d[k];
    for (const k of d.noLongerListed || []) delete out[k];
    return out;
}
// Equal but for the order of lists and of fields.
const canon = x => Array.isArray(x) ? x.map(canon).sort((p, q) => JSON.stringify(p) < JSON.stringify(q) ? -1 : 1)
    : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, canon(x[k])])) : x;
const equal = (x, y, msg) => assert.deepEqual(canon(x), canon(y), msg);

const base = () => ({ player: { id: 'ai_1' }, clock: { matchSeconds: 100 }, resources: { food: 5, wood: 9 }, population: { used: 3 }, workers: { idle: 1 },
    threats: { underAttack: [] }, recentEvents: [], epoch: { currentEpoch: 'stone', upgradeInProgress: null }, map: { size: 1200, exploration: { A1: 0, B1: 3 } },
    nearestNodes: [{ type: 'food', x: 1, z: 2, amount: 50 }, { type: 'food', x: 3, z: 4, amount: 60 }, { type: 'wood', x: 1, z: 2, amount: 70 },
        ...Array.from({ length: 6 }, (_, i) => ({ type: 'gold', x: 100 + i, z: 7, amount: 2000 }))],
    friendlyUnits: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, type: 'worker', x: i, z: 0, healthPct: 100 })), battles: [{ at: [1, 2], ongoing: true }] });

test('changes say what changed, what is new and what is no longer listed, and leave the rest out', () => {
    const a = base(), b = clone(a);
    b.clock.matchSeconds = 130; b.resources.food = 40;
    b.nearestNodes[0].amount = 20; b.nearestNodes.splice(1, 1);
    b.friendlyUnits[2].x = 99; b.friendlyUnits[3].fighting = 'x'; b.friendlyUnits.shift(); b.friendlyUnits.push({ id: 50, type: 'archer', x: 0, z: 0, healthPct: 100 });
    b.map.exploration.A1 = 40; delete b.battles;
    const d = diffState(a, b);
    assert.deepEqual(d.resources, { food: 40, wood: 9 }, 'a short field is always whole');
    assert.deepEqual(d.recentEvents, [], 'and there even when nothing changed');
    assert.deepEqual(d.map, { exploration: { A1: 40 } });
    assert.deepEqual(d.nearestNodes, { changed: [{ type: 'food', x: 1, z: 2, amount: 20 }], noLongerListed: [{ type: 'food', x: 3, z: 4 }] });
    assert.deepEqual(d.friendlyUnits, { new: [{ id: 50, type: 'archer', x: 0, z: 0, healthPct: 100 }], changed: [{ id: 3, x: 99 }, { id: 4, fighting: 'x' }], noLongerListed: [1] });
    assert.deepEqual(d.noLongerListed, ['battles']);
    assert.ok(!('epoch' in d) && !('player' in d));
    equal(read(a, d), b);
    // A field that goes from an entry, from a nested object and from one always given whole.
    const c = clone(b); delete c.friendlyUnits[2].fighting; delete c.epoch.upgradeInProgress; delete c.workers.idle; c.workers.farm = 2;
    equal(read(b, diffState(b, c)), c);
    // Things that cannot be told apart come as the whole list; so does a list that empties.
    const e = clone(c); e.nearestNodes = [{ type: 'food', x: 1, z: 1, amount: 1 }, { type: 'food', x: 1, z: 1, amount: 2 }]; e.friendlyUnits = [];
    const de = diffState(c, e);
    assert.ok(Array.isArray(de.nearestNodes) && Array.isArray(de.friendlyUnits));
    equal(read(c, de), e);
});

test('every turn of a real match can be rebuilt from the changes alone', { timeout: 60000 }, async () => {
    const file = path.join(ROOT, 'samples', '2026-12-02_antigravity-gemini4-carbon-chatgpt-gpt6.2-sol-claude-code-opus5.5_40min.jsonl');
    const had = {}; let turns = 0, full = 0, short = 0;
    for await (const line of readline.createInterface({ input: fs.createReadStream(file) })) {
        if (!line.includes('"state"')) continue;
        const o = JSON.parse(line); if (o.type || !o.state) continue;
        const b = o.state, h = had[o.playerId];
        if (h) {
            const d = clone(diffState(h.said, b));
            h.kept = read(h.kept, d);          // built on what was built before, never on the true state
            equal(h.kept, b, `${o.playerId} at ${b.clock && b.clock.matchSeconds}`);
            turns++; full += JSON.stringify(b).length; short += JSON.stringify(d).length; h.said = b;
        } else had[o.playerId] = { said: b, kept: b };
    }
    assert.ok(turns > 100, 'turns: ' + turns);
    assert.ok(short < full * 0.4, `changes ${short} of ${full}`);
});

test('a turn as the harness writes it can be taken apart, and only one of the same match builds on another', async () => {
    const m = await createMatch({ kind: 'board', seed: 'state-view', seats: [
        { civ: 'greek', age: 'bronze', buildings: [['town_center', -250, 0]], units: [['worker', -230, 0]] },
        { civ: 'persian', age: 'bronze', buildings: [['town_center', 250, 0]] }] });
    const mgr = m.game.openAIAIManager, c = m.controllers[0];
    c.model = { provider: 'mcp', endpoint: 'x', mcpToken: 'seat-token-test0001', model: 'x' };
    c.pendingAdvice = ['Try {"this": 1}.'];
    const state = mgr.buildGameStateJSON(c), turns = mgr.buildTurnRequest(c, state).turns;
    const text = 'RULES: "Game State JSON:" is one line.\n\n---\n\n' + turns[turns.length - 1].content;
    const p = splitTurn(text);
    assert.ok(p, 'the hub knows this text no more: STATE_RE and buildTurnRequest have drifted apart');
    assert.equal(p.json, JSON.stringify(state));
    assert.match(p.before, /^RULES/); assert.match(p.after, /SPECTATOR ADVICE[\s\S]*Try \{"this": 1\}\.$/);
    const later = clone(p.state); later.clock.matchSeconds += 30;
    assert.ok(buildsOn(p.state, later));
    assert.ok(!buildsOn(later, p.state), 'time never runs back');
    assert.ok(!buildsOn(p.state, { ...later, player: { ...later.player, id: 'ai_other' } }), 'another match or seat');
    assert.ok(!buildsOn(null, later));
    for (const k of WHOLE) assert.ok(changesText(p.state, later).includes(k));
    assert.equal(splitTurn('no state here'), null);
});

// ---- over the wire: the hub, the page's own link, and a harness ----------------------
function startHub(t) {
    return new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [HUB, '--port', '0', '--wait-ms', '400'], { stdio: ['ignore', 'pipe', 'pipe'] });
        t.after(() => p.kill());
        let out = '';
        p.stdout.on('data', c => { out += c; const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out); if (m) resolve(+m[1]); });
        p.on('exit', code => reject(new Error('hub exited ' + code + ' ' + out)));
    });
}
const T = 'seat-token-view0001';
let rid = 1;
async function call(port, name, args = {}) {
    const r = await fetch(`http://127.0.0.1:${port}/mcp/${T}`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: rid++, method: 'tools/call', params: { name, arguments: args } }) });
    return (await r.json()).result.content[0].text;
}
const until = async f => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail('never: ' + f); };
const turnText = (st, head = '') => `${head}Here is your CURRENT game state. Decide what to do on THIS turn.\n\nGame State JSON:\n${JSON.stringify(st)}`;
const later = (st, sec, f = () => {}) => { const b = clone(st); b.clock.matchSeconds = sec; f(b); return b; };

async function setUp(t) {
    const port = await startHub(t), seen = [];
    const link = new WarMcpLink(`http://127.0.0.1:${port}`);
    WarMcpLink.record = (token, view) => seen.push({ token, ...view });
    t.after(() => { link.close(); WarMcpLink.record = undefined; });
    link.setSeats([{ token: T, seat: 1, name: 'x' }]); link.connect();
    await until(() => link.hubUp && link.hubVersion);
    let n = 0;
    const play = (st, head) => { const p = link.playTurn(T, ++n, turnText(st, head), 'RULES', null, { roundMs: 120000, msLeft: 120000 }); p.catch(() => {}); return p; };
    await until(() => link.ws.readyState === 1);
    let j; for (let i = 0; i < 50 && !/^You have joined/.test(j = await call(port, 'join')); i++) await new Promise(r => setTimeout(r, 20));
    assert.match(j, /"changes"[\s\S]*get_game_state/, 'join says the choice exists');
    return { port, link, seen, play };
}

test('the seat chooses turn by turn; get_game_state gives the open turn back for free; the page records it', LIMIT, async t => {
    const { port, link, seen, play } = await setUp(t);
    const s1 = base(), s2 = later(s1, 130, b => { b.resources.food = 40; }), s3 = later(s2, 160, b => { b.resources.food = 41; }), s4 = later(s3, 190);
    assert.match(await call(port, 'get_game_state'), /^No turn of yours is open[\s\S]*view "full"/);

    play(s1);
    const first = await call(port, 'wait_for_turn', { view: 'changes' });
    assert.match(first, /You asked for the changes; this is the full state, because there is no earlier state of this match to build on\./);
    assert.ok(first.includes(JSON.stringify(s1)) && first.includes('RULES OF THE GAME'));
    await call(port, 'end_turn');

    // A call that waits keeps its view until the turn comes.
    const w = call(port, 'wait_for_turn', { view: 'changes' });
    await new Promise(r => setTimeout(r, 60));
    const done = play(s2, "RESULT of your PREVIOUS turn's commands: OK\n\n");
    const second = await w;
    assert.match(second, /^IT IS YOUR TURN\.[\s\S]*RESULT of your PREVIOUS turn's commands: OK[\s\S]*since the state you were sent at matchSeconds 100\./);
    assert.ok(!second.includes('CURRENT game state') && !second.includes('"nearestNodes"'), 'what did not change is not repeated');
    equal(read(s1, JSON.parse(second.split('Changes JSON:\n')[1])), s2);
    await call(port, 'explore', {});
    const again = await call(port, 'get_game_state');
    assert.match(again, /^The full game state of your open turn, as it began\. About 1(19|20) s of this round are left\. You have given 1 of 3 game commands\./);
    assert.ok(again.endsWith('Game State JSON:\n' + JSON.stringify(s2)));
    for (let i = 0; i < 2; i++) assert.match(await call(port, 'explore', {}), /^Queued/, 'it used none of the three commands');
    await call(port, 'end_turn');
    assert.deepEqual((await done).map(c => c.name), ['explore', 'explore', 'explore'], 'and is no command of the match');

    play(s3);
    const third = await call(port, 'wait_for_turn');
    assert.ok(third.includes(JSON.stringify(s3)) && !third.includes('You asked'), 'full unless asked otherwise');
    // A turn that closes unread is not what the next changes build on.
    const missed = new AbortController();
    link.playTurn(T, 90, turnText(later(s3, 170, b => { b.resources.wood = 777; })), 'RULES', missed.signal).catch(() => {});
    await new Promise(r => setTimeout(r, 40)); missed.abort(); await new Promise(r => setTimeout(r, 40));
    play(s4);
    assert.match(await call(port, 'wait_for_turn', { view: 'changes' }), /sent at matchSeconds 160\./);

    // The harness joins again (a new session, its context gone): whole once more.
    await call(port, 'end_turn'); await call(port, 'join');
    play(later(s4, 220));
    assert.match(await call(port, 'wait_for_turn', { view: 'changes' }), /no earlier state of this match/);

    await until(() => seen.length >= 6);
    assert.deepEqual(seen.map(v => [v.view, v.asked, v.since, v.matchSeconds]), [['full', 'changes', undefined, 100], ['changes', undefined, 100, 130],
        ['again', undefined, undefined, 130], ['full', undefined, undefined, 160], ['changes', undefined, 160, 190], ['full', 'changes', undefined, 220]]);
    assert.ok(seen.every(v => v.hub === '0.4.0' && v.token === T) && seen[1].chars < seen[1].fullChars);
});

test('the next match of a series starts with a full state', LIMIT, async t => {
    const { port, link, play } = await setUp(t);
    const s1 = base();
    play(s1); await call(port, 'wait_for_turn'); await call(port, 'end_turn');
    link.prepareNextMatch(T, 2, 2, 3);
    play(later(s1, 130));
    assert.match(await call(port, 'wait_for_turn', { view: 'changes' }), /no earlier state of this match[\s\S]*NEW MATCH STARTED/);
});
