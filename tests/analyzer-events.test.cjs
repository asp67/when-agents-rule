'use strict';
// The analyzer's event list (b1146). asp67, 1 Nov: "The event section under the Standing
// over time graph needs some love." It was guessed from the snapshots: 81 of 98 lines in
// one match read "X in combat", once per seat, with no rival, place or result. A recording
// with a chronicle now lists what it says, with filters; an older one keeps the guess,
// merged.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..');

function setup(extra = []) {
    const context = vm.createContext({ console, URL, t: (k, v) => k + (v ? JSON.stringify(v) : ''), location: { href: 'http://localhost/' },
        document: { getElementById: () => null, querySelector: () => null } });
    vm.runInContext(fs.readFileSync(path.join(root, 'js/analyzer.js'), 'utf8') + '\nthis.TA = TranscriptAnalyzer;', context);
    vm.runInContext(fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', context);
    const ui = Object.create(context.UI.prototype);
    ui.anRender = () => {};
    // As the real one: a mark with a label for screen readers inside it.
    ui.teamDotHtml = seat => '<i class="dot" data-seat="' + seat + '"><span class="sr">Team badge</span></i>';
    ui.getAgeName = a => a;
    ui.analyzer = new context.TA(ui);
    const lines = [{ type: 'match', matchId: 'm', players: [{ id: 'p1', seat: 0, civ: 'greek', model: 'Alpha' }, { id: 'p2', seat: 1, civ: 'persian', model: 'Beta' }] }];
    for (let k = 0; k < 6; k++) {
        lines.push({ playerId: 'p1', at: 1000 * (60 * k), state: { clock: { matchSeconds: 60 * k }, battles: k >= 3 ? [{}] : [] }, harnessResult: 'OK' });
        lines.push({ playerId: 'p2', at: 1000 * (60 * k), state: { clock: { matchSeconds: 60 * k }, battles: k >= 3 ? [{}] : [] }, harnessResult: 'OK' });
    }
    ui.analyzer.load(lines.concat(extra).map(l => JSON.stringify(l)).join('\n'), 'x.jsonl');
    return { ui, a: ui.analyzer };
}
const C = (kind, t, more) => Object.assign({ type: 'chronicle', kind, t, weight: 1, seats: ['p1', 'p2'] }, more);

test('a chronicle is the list: a fight at its start, with both sides\' losses; clashes left out', () => {
    const { ui, a } = setup([
        C('contact', 100, { weight: 2 }),
        C('clash', 200),
        C('battle', 230, { weight: 3, seconds: 30, sides: { p1: { involved: 12, lost: 3 }, p2: { involved: 27, lost: 27 } } }),
        C('building-lost', 240, { seats: ['p2', 'p1'], building: 'barracks', by: 'p1' }),
        C('town-center-lost', 250, { weight: 3, seats: ['p2', 'p1'], building: 'town_center', by: 'p1' }),
        C('elimination', 300, { weight: 3, seats: ['p2'] }),
    ]);
    const kinds = a.chapters.map(c => c.kind + '@' + c.t);
    assert.deepEqual(Array.from(kinds), ['contact@100', 'battle@200', 'building-lost@240', 'town-center-lost@250', 'elimination@300']);
    const fight = a.chapters.find(c => c.kind === 'battle');
    assert.equal(fight.text, 'Fight, 30 s: Alpha lost 3 of 12 · Beta lost 27 of 27');
    assert.ok(!a.chapters.some(c => /in combat/.test(c.text)), 'no guessed combat lines beside the record');
    // The page's line: the chronicle's own words, the analyzer's seat names and team marks.
    const html = ui.anChapterHtml(fight);
    assert.match(html, /an\.chFight/);
    assert.match(html, /data-seat=\W*0\W.*Alpha.*data-seat=\W*1\W.*Beta/s);
    assert.match(ui.anChapterHtml(a.chapters.find(c => c.kind === 'town-center-lost')), /chr\.lostBy.*Beta.*Alpha/s);
});

test('filters: highlights, fights, buildings, all; and the seat picked', () => {
    const { ui, a } = setup([
        C('battle', 130, { weight: 1, seconds: 5, sides: { p1: { involved: 1, lost: 1 }, p2: { involved: 2, lost: 0 } } }),
        C('battle', 330, { weight: 3, seconds: 30, sides: { p1: { involved: 9, lost: 9 }, p2: { involved: 9, lost: 2 } } }),
        C('building-lost', 240, { seats: ['p2', 'p1'], building: 'house', by: 'p1' }),
        C('age', 50, { weight: 2, seats: ['p1'], age: 'bronze' }),
        C('wonder-raised', 400, { weight: 3, seats: ['p2'], building: 'akropolis', required: 600 }),
    ]);
    const n = f => a.chapters.filter(c => ui.anChapterShown(c, f)).length;
    assert.deepEqual([n('key'), n('fights'), n('buildings'), n('all')], [3, 2, 2, 5]);
    a.seatFilter = 'p1';
    assert.equal(n('all'), 4, 'the Wonder was p2\'s alone');
});

test('copied chapters are the highlights, in plain words', () => {
    const { ui, a } = setup([
        C('battle', 130, { weight: 1, seconds: 5, sides: { p1: { involved: 1, lost: 1 }, p2: { involved: 2, lost: 0 } } }),
        C('town-center-lost', 250, { weight: 3, seats: ['p2', 'p1'], building: 'town_center', by: 'p1' }),
    ]);
    const lines = ui.anChaptersText(0).split('\n');
    assert.equal(lines.length, 2, 'the start, and the Town Center; not the skirmish: ' + lines.join(' | '));
    assert.ok(!/[<>]/.test(lines[1]), 'no markup in a YouTube description: ' + lines[1]);
    assert.ok(!/Team badge/.test(lines[1]), 'nor the label of a team mark: ' + lines[1]);
    assert.match(lines[1], /^4:10 🔥 chr\.lostBy.*Beta.*Alpha/);
});

test('a file with no chronicle keeps the guess, one line per moment rather than per seat', () => {
    const { a } = setup();
    const fights = a.chapters.filter(c => c.kind === 'battle');
    // Both seats in combat at 3:00, 4:00 and 5:00: three lines, where there were six.
    assert.equal(JSON.stringify(fights.map(f => f.t + ' ' + f.text)), JSON.stringify(['180 In combat: Alpha, Beta', '240 In combat: Alpha, Beta', '300 In combat: Alpha, Beta']));
    assert.equal(JSON.stringify(fights[0].ids), JSON.stringify(['p1', 'p2']));
});

// Issue #4 (b1147): "35:13 wonder lost" opened the decision at 34:31, whose header still
// read "wonder holds -- 9:40 to win", with nothing saying why.
function withInputs() {
    // Each seat asked every 60 s; at 40 steps a second (build 1054's normal speed 2).
    const extra = [];
    for (let k = 0; k < 6; k++) for (const p of ['p1', 'p2']) extra.push({ type: 'input', kind: 'observe', playerId: p, turnCount: k + 1, step: 2400 * k, seq: extra.length + 1 });
    const s = setup(extra);
    s.a.header.build = 1054;
    s.a.order.filter(r => !r.type).forEach(r => { r.turn = Math.round(r._sec / 60) + 1; });
    return s;
}

test('a match second is a step, from the moments each seat was asked', () => {
    const { ui } = withInputs();
    assert.equal(ui.anResimStepAtSec(0), 0);
    assert.equal(ui.anResimStepAtSec(60), 2400);
    assert.equal(ui.anResimStepAtSec(90), 3600, 'between two asks, evenly');
    assert.equal(ui.anResimStepAtSec(330), 13200, 'past the last, at the header\'s speed');
});

test('in the snapshots, a jump to an event says what it shows and offers the next decision', () => {
    const { ui, a } = withInputs();
    ui.anResimCheck = async () => 'rulesChanged';
    ui.anJumpEvent(130);   // between the asks at 120 and 180
    const cur = a.current();
    assert.equal(cur._sec, 120);
    const note = ui.anEventNoteHtml(cur);
    assert.match(note, /an\.evNote\{&quot;t&quot;:&quot;2:10&quot;,&quot;d&quot;:&quot;2:00&quot;\}/);
    assert.match(note, /an\.evNext\{&quot;d&quot;:&quot;3:00&quot;\}/);
    assert.match(note, /game\.ui\.anSeek\(\d+\)/);
    assert.doesNotMatch(note, /evPlay/, 'no replay offered where there is none');
    a.seek(a.cursor + 1);
    assert.equal(ui.anEventNoteHtml(a.current()), '', 'gone once the reader moves on');
});

test('in a replay, a jump to an event goes to its second, a few seconds early', () => {
    const { ui } = withInputs();
    const asked = [];
    ui._anResim = { status: 'running' };
    ui.anResimSeek = step => asked.push(step);
    ui.anJumpEvent(130);
    assert.equal(JSON.stringify(asked), JSON.stringify([ui.anResimStepAtSec(125)]));
    assert.equal(ui._anEvent, null, 'no note: the world is at the event');
});

// Build 1414: the panel ran up to fifteen minutes off the replay for a seat that missed rounds.
test('a replay input finds the turn that answered it, past missed rounds and failed requests', () => {
    const context = vm.createContext({ console, document: { getElementById: () => null } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', context);
    const U = context.UI, u = Object.create(U.prototype);
    // Asks 1..6, a minute apart: 3 ran out of time, 5 failed. Between 5 and 6 a round passed
    // while the harness was away, which is no ask.
    const turn = (n, ask) => ({ playerId: 'a', turn: n, at: ask * 60000 + 20000, _sec: ask * 60, ask });
    const order = [turn(1, 1), turn(2, 2), { playerId: 'a', type: 'round_missed', at: 239000, _sec: 239 },
        turn(3, 4), { playerId: 'a', type: 'request_failed', at: 310000, _sec: 310 },
        { playerId: 'a', type: 'round_missed', away: true, at: 330000, _sec: 330 }, turn(4, 6),
        { playerId: 'b', turn: 1, at: 400000, _sec: 360 }];   // another seat loses nothing by it
    const inputs = [];
    for (let ask = 1; ask <= 6; ask++) {
        inputs.push({ kind: 'observe', playerId: 'a', turnCount: ask, step: ask * 2400 });
        if (ask !== 3 && ask !== 5) inputs.push({ kind: 'batch', playerId: 'a', turnCount: ask, step: ask * 2400 + 800 });
    }
    const a = { order, inputs, header: { build: 1414, normalSimSpeed: 2 } };
    const marks = u.anResimMarks(a);
    assert.deepEqual(Array.from(marks, m => order[m.idx].ask + ':' + m.step), ['1:3200', '2:5600', '4:10400', '6:15200']);
    assert.equal(U.askIndex(order).get('b#1'), order.length - 1);
    for (const ask of [1, 2, 4, 6]) assert.equal(u.anResimStepAtSec(ask * 60, a), ask * 2400);
});

// Build 1216 (asp67, 22 November 2026): "Jumping to a scene by clicking view in the results
// screen jumps to the wrong timestamp sometimes 20 or more minutes before the action".
test('a seat that lost turns does not pull a jump back: its marks claim later seconds for earlier steps', () => {
    const context = vm.createContext({ console, document: { getElementById: () => null } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', context);
    const U = context.UI, u = Object.create(U.prototype);
    // Thirty rounds, two minutes apart, 4000 steps a round. Seat a keeps count. Seat b lost
    // ten turns after its fifth: its record number k is the one of round k + 10 from there on.
    const order = [], inputs = [];
    for (let r = 1; r <= 30; r++) {
        order.push({ playerId: 'a', turn: r, _sec: r * 120 });
        inputs.push({ kind: 'observe', playerId: 'a', turnCount: r, step: r * 4000 });
        inputs.push({ kind: 'observe', playerId: 'b', turnCount: r, step: r * 4000 });
        if (r <= 5) order.push({ playerId: 'b', turn: r, _sec: r * 120 });
        else if (r > 15) order.push({ playerId: 'b', turn: r - 10, _sec: r * 120 });
    }
    u.analyzer = { inputs, order, header: { build: 1147, normalSimSpeed: 2 } };
    // The fight at 50:00 is round 25, step 100000. Seat b's sixth record says 32:00 for step
    // 24000, at which a scan that stops at the first later second ended: nineteen rounds early.
    assert.equal(u.anResimStepAtSec(3000), 100000);
    assert.equal(u.anResimStepAtSec(3060), 102000, 'and between two rounds, evenly');
    for (let r = 1; r <= 30; r++) assert.equal(u.anResimStepAtSec(r * 120), r * 4000, 'round ' + r);
    // The marks themselves: one a step, the seconds never going back, the false ones gone.
    const marks = u.analyzer._timeMap.pairs;
    assert.equal(marks.length, 30);
    for (let i = 1; i < marks.length; i++) assert.ok(marks[i][0] > marks[i - 1][0] && marks[i][1] > marks[i - 1][1]);
    assert.deepEqual(Array.from(U.timePairs([[100, 10], [900, 20], [200, 30], [300, 40], [250, 40]]), p => p.join(':')), ['100:10', '200:30', '250:40'],
        'kept only if nothing after it claims an earlier second, and of several at one step the earliest');
    assert.equal(U.timePairs([]).length, 0);
});
