// AutoSave keeps the results report too (build 1570): one HTML file for every match, one
// over a series when it is over, and the same file as the button "Save comparison". The
// survey files go by the same switch (build 1571).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function screen(series, over = {}) {
    const note = { style: {}, textContent: '' }, saved = [], asked = [];
    const sb = { console, Math, Date, JSON, Object, Array, Number, String, Boolean, Set, Map, RegExp, Error, Promise,
        setTimeout: (f, ms) => { saved.wait = ms; f(); }, clearTimeout() {}, setInterval() {}, clearInterval() {},
        document: { getElementById: id => id === 'summaryTranscriptNote' ? note : null, addEventListener() {}, readyState: 'complete' },
        navigator: { platform: 'Win32' }, location: { origin: 'http://127.0.0.1', href: 'http://127.0.0.1/' },
        localStorage: { getItem: () => null, setItem() {} }, t: (k, v) => k + (v ? ' ' + v.file : ''),
        WarRecap: { offline: (ui, what) => { asked.push(what); return over.none ? null : { html: '<html>', filename: (what.payload ? 'war-series-' : 'war-match-') + what.tag + '.html' }; } } };
    sb.window = sb.globalThis = sb;
    vm.runInNewContext(read('js/ui.js') + '\n;this.UIManager = UIManager;', sb, { filename: 'js/ui.js' });
    const ui = Object.create(sb.UIManager.prototype);
    ui.game = { arenaSeries: series };
    ui._setupMode = 'arena';
    ui._arenaConfig = { autoSaveTranscripts: over.autoSave !== false };
    ui._autoSaved = { transcript: '', reports: [] };
    ui.clearSeriesTimer = ui.renderSeriesSummary = () => {};
    ui._downloadTextBlob = (html, mime, name) => saved.push(name);
    ui.buildSeriesReportPayload = () => series && ({ seed: 's1', completedMatches: series.matches.length, totalMatches: series.total });
    return { ui, saved, asked, note, sb };
}
const seriesOf = (round, total) => ({ round, total, matches: Array.from({ length: round }, (_, i) => ({ round: i + 1 })) });
const ledger = { name: 'the ledger of this match' };

test('every match saves its own report, and the last one the report over the series', () => {
    const single = screen(null);
    single.ui.autoSaveReports('match-20261230-0100', ledger);
    assert.deepEqual([...single.saved], ['war-match-20261230-0100.html']);
    assert.equal(single.asked[0].ledger, ledger);

    const first = screen(seriesOf(1, 3));
    first.ui.autoSaveReports('match-a', ledger);
    assert.deepEqual([...first.saved], ['war-match-a-r1of3.html'], 'the series is not over');

    const last = screen(seriesOf(3, 3));
    last.ui.autoSaveReports('match-c', ledger);
    assert.deepEqual([...last.saved], ['war-match-c-r3of3.html', 'war-series-s1-3of3.html']);
    assert.ok(last.saved.wait > 950, 'after the survey files, which wait up to 950 ms');
});

test('a series ended early saves its report over the matches played, with AutoSave on only', () => {
    const on = screen(seriesOf(2, 6));
    on.ui.endSeriesEarly();
    assert.deepEqual([...on.saved], ['war-series-s1-2of6.html']);
    const off = screen(seriesOf(2, 6), { autoSave: false });
    off.ui.endSeriesEarly();
    assert.deepEqual([...off.saved], []);
});

test('the note names every file, whichever is written first; no report, no word of it', () => {
    const s = screen(seriesOf(2, 2));
    s.ui.autoSaveReports('match-b', ledger);
    assert.equal(s.note.textContent, 'sum.reportAutoSaved war-match-b-r2of2.html + war-series-s1-2of2.html');
    s.ui._autoSaved.transcript = 'the transcript.';
    s.ui.showAutoSaved();
    assert.match(s.note.textContent, /^the transcript\. sum\.reportAutoSaved war-match-b/);
    const none = screen(null, { none: true });
    none.ui.autoSaveReports('match-d', ledger);
    assert.deepEqual([[...none.saved], none.note.textContent], [[], '']);
});

test('the survey files follow the AutoSave switch, and a series ended early saves them too', () => {
    const played = (series, over) => {
        const s = screen(series, over);
        s.sb.HudIcons = { label: k => k };
        s.sb.WarSeatSurveyEngine = { missingSurveyOf: () => null, evaluateResponses: q => (s.pooled = q.records.length, { seats: [] }) };
        s.ui._arenaConfig.postMatchSurvey = true;
        s.ui.autoSaveSeriesReport = () => {};
        s.ui.downloadSeatEvalHtml = () => s.saved.push('survey.html');
        s.ui.downloadSeatEvalJson = () => s.saved.push('survey.json');
        s.round = n => {
            const rec = { matchId: 'match-' + n };
            if (series) series.round = n;
            s.ui.game.openAIAIManager = { transcripts: rec, _seatEvaluations: [{ seatId: 'a', matchId: rec.matchId, q1: { n } }] };
            s.ui.updateSeatEvaluationSummary(false, rec);
        };
        return s;
    };
    const both = ['survey.html', 'survey.json'];
    const on = played(null); on.round(1);
    assert.deepEqual([...on.saved], both);
    const off = played(null, { autoSave: false }); off.round(1);
    assert.deepEqual([...off.saved], [], 'AutoSave is off');

    const early = played(seriesOf(1, 6));
    early.round(1); early.round(2);
    assert.deepEqual([...early.saved], [], 'the series goes on');
    early.ui.endSeriesEarly();
    assert.deepEqual([[...early.saved], early.pooled], [both, 2], 'once, with the answers of both rounds');
    const quiet = played(seriesOf(1, 6), { autoSave: false });
    quiet.round(1); quiet.ui.endSeriesEarly();
    assert.deepEqual([...quiet.saved], []);
});

test('the button finds the game by its name, so its file holds the full board as AutoSave\'s does', () => {
    // `let game` at the top of a script never becomes window.game. The button asked for
    // root.game from build 1465 on, got nothing, and wrote the small table instead.
    assert.match(read('js/game.js'), /^let game;/m);
    assert.doesNotMatch(read('js/eval/recap.js'), /\b(?:root|window|globalThis)\.game\b/);
});
