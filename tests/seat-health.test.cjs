'use strict';
// The live seat-health strip (review #11): the leaderboard card reads the same
// seatMetrics() the results screen does, and shows only what has happened.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

function ui() {
    const context = vm.createContext({ console, Date, t: (k, v) => k + (v ? JSON.stringify(v) : ''),
        OpenAIAIManager: { MAX_COMMANDS_PER_TURN: 3 }, document: { getElementById: () => null } });
    vm.runInContext(require('./lib/icons.cjs') + fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', context);
    return Object.create(context.UI.prototype);
}
const stats = over => Object.assign({ requests: 0, latencies: [], timeouts: 0, networkErrors: 0, parseFails: 0, noActionReturns: 0,
    actionsAttempted: 0, actionsSucceeded: 0, actionsContended: 0, reasonsGiven: 0, invalidActions: 0, actionsRejected: 0,
    actionCounts: {}, turnsExecuted: 0 }, over);

// asp67, 27 Oct: Hermes won and was tagged "silent for the last 4 min" -- the three
// minutes its final word took were counted as silence. Silence ends with the match.
test('silence is measured to the end of play, not to when the results are drawn', () => {
    const u = ui();
    const end = Date.now() - 200000;
    u.game = { gameStarted: false, arenaEndedAt: end };
    const m = u.seatMetrics({ stats: stats({ requests: 5, latencies: [5000], lastAnswerAt: end - 30000 }) });
    assert.equal(m.silentMs, 30000);
    u.game = { gameStarted: true, arenaEndedAt: end };       // a new match: silence is live again
    assert.ok(u.seatMetrics({ stats: stats({ requests: 5, latencies: [5000], lastAnswerAt: Date.now() - 90000 }) }).silentMs >= 90000);
});

test('an eliminated seat is not silent after its elimination', () => {
    const u = ui();
    const end = Date.now() - 1000, out = Date.now() - 3000000;
    u.game = { gameStarted: false, arenaEndedAt: end };
    const m = u.seatMetrics({ defeatedAt: out, stats: stats({ requests: 5, latencies: [5000], lastAnswerAt: out - 60000 }) });
    assert.equal(m.silentMs, 60000, 'a minute before it was out, not 51 minutes');
});

test('nothing is shown before the seat has done anything', () => {
    const u = ui();
    const m = u.seatMetrics({ stats: stats({}) });
    assert.equal(u.seatHealthHtml(m), '');
});

test('the strip shows answer time, success, missed rounds, errors, overflows and silence -- each only once it happened', () => {
    const u = ui();
    const m = u.seatMetrics({ stats: stats({ requests: 10, latencies: [4000, 5000, 6000, 30000, 31000, 32000], actionsAttempted: 8, actionsSucceeded: 4,
        actionsContended: 2, roundsMissed: 2, timeouts: 1, contextOverflows: 1, lastAnswerAt: Date.now() - 90000 }) });
    // One function for both surfaces: the strip's numbers are the results screen's.
    assert.equal(m.latLate, 31000, 'median of the last three');
    assert.equal(m.successRate, 4 / 6, 'contended attempts leave the denominator');
    const html = u.seatHealthHtml(m);
    assert.match(html, /31\.0s/);
    assert.match(html, /sh-lat warn[^>]*><i class="res-ink res-ink-speed"[^>]*><\/i>31/, 'a slow answer is marked');
    assert.match(html, /67%/);
    assert.match(html, /sh\.missed\{&quot;n&quot;:2\}/);
    assert.match(html, /sh\.errors\{&quot;n&quot;:1\}/);
    assert.match(html, /sh\.overflow\{&quot;n&quot;:1\}/);
    assert.match(html, /sh\.silent\{&quot;n&quot;:90\}/);
    // A seat a spectator paused is silent on purpose.
    assert.doesNotMatch(u.seatHealthHtml(m, true), /sh\.silent/);
});

// The series of 21 Dec: match 6 ended at 64:36 and its results said 71:24, because the
// survey ran before they were drawn.
test('the match length stops when play stops, not when the results are drawn (b1476)', () => {
    const context = vm.createContext({ console, Date, document: { getElementById: () => null } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', context);
    const u = Object.create(context.UI.prototype);
    const now = Date.now();
    u.arenaStartTime = now - 4284000;
    u.game = { gameStarted: false, arenaEndedAt: now - 408000 };
    assert.equal(u.arenaDurationMs(), 3876000, 'the survey is left out');
    u.game = { gameStarted: true, arenaEndedAt: null };        // a look at the standings mid-match
    assert.ok(Math.abs(u.arenaDurationMs() - 4284000) < 5000, 'a running match counts up to now');
    u.arenaStartTime = null;
    assert.equal(u.arenaDurationMs(), 0);
});
