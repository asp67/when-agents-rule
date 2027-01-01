// The analyzer's small promises (sweep of 26 November 2026, builds 1288-1291): the marks
// over the scrubber are drawn, a replay that has ended still takes a jump, the picker
// takes the same file twice, and a series does not start its next match under a reader.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

function page(elements = {}) {
    const context = vm.createContext({ console, Date, Math, Map, Set, t: k => 'T:' + k, getUiLang: () => 'en', setInterval, clearInterval,
        localStorage: { getItem: () => null, setItem() {} },
        document: { getElementById: id => elements[id] || null, querySelector: () => null, visibilityState: 'visible',
            body: { classList: { contains: () => false, toggle() {} } } }, location: { search: '' } });
    for (const f of ['js/ui.js', 'js/analyzer.js', 'js/analyzer-view.js']) vm.runInContext(read(f) + '\nthis.UI = UIManager; this.TA = typeof TranscriptAnalyzer === "function" ? TranscriptAnalyzer : this.TA;', context);
    return { u: Object.create(context.UI.prototype), context };
}
const sample = () => {
    const dir = path.join(root, 'samples');
    // The smallest file, but not the short how-to match (30 turns): it has too little to mark.
    const turnsOf = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')).matches.map(m => [m.file, m.turns]));
    const name = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl') && turnsOf[f] >= 50).sort((a, b) => fs.statSync(path.join(dir, a)).size - fs.statSync(path.join(dir, b)).size)[0];
    return { name, text: fs.readFileSync(path.join(dir, name), 'utf8') };
};

// The fights, the ages and the Wonders stand over the time bar at their time. The errors and
// the plans of a long match were hundreds of marks nobody could read: they take the bar over
// while the list shows only them.
test('the time bar carries a mark for the fights, the ages and the Wonders, and for errors or plans while only those are listed', () => {
    const host = { innerHTML: '' }, { u, context } = page({ anSwimlane: host });
    const a = u.analyzer = new context.TA(u), s = sample();
    a.load(s.text, s.name);
    assert.ok(a.order.length > 50, s.name + ': ' + a.order.length + ' records');
    const total = a.durationSec();
    const marks = () => {
        u.anRenderSwimlane(a);
        const ticks = [...host.innerHTML.matchAll(/class="an-swim-tick is-(\w+)" style="left:([\d.]+)%" title="([^"]*)" onclick="game\.ui\.(anScrub|anJumpEvent)\(([\d.]+)\)"/g)]
            .map(m => ({ kind: m[1], pct: Number(m[2]), label: m[3], go: m[4], at: Number(m[5]) }));
        assert.equal(ticks.length, (host.innerHTML.match(/<button/g) || []).length, 'every mark is read by this test');
        return ticks;
    };
    const near = (pct, sec) => assert.ok(Math.abs(pct - 100 * Math.min(total, sec) / total) < 0.01, pct + '% for second ' + sec);
    // What the file holds, asked of the analyzer itself: each kind it has is marked.
    const turns = a.order.filter(r => !r.type);
    const has = { battle: a.chapters.some(c => c.kind === 'battle'), age: a.chapters.some(c => c.kind === 'age'), wonder: a.chapters.some(c => /^wonder/.test(c.kind)) };
    assert.ok(has.battle && has.age && turns.some(r => a.hasError(r)) && turns.some(r => r._planNew), 'the sample has something of each to mark: ' + JSON.stringify(has));
    const story = marks(), kinds = new Set(story.map(k => k.kind));
    assert.deepEqual([...kinds].sort(), Object.keys(has).filter(k => has[k]).sort());
    for (const k of story) { assert.equal(k.go, 'anJumpEvent'); near(k.pct, k.at); }

    // Only the rejected turns, only the new plans: a mark leads to the record it stands for.
    for (const [filter, kind, is] of [['rejected', 'error', r => a.hasError(r)], ['planned', 'plan', r => r._planNew]]) {
        a.filter = filter;
        const own = marks();
        assert.equal(own.length, turns.filter(is).length, filter + ': one for each');
        for (const k of own) { assert.deepEqual([k.kind, k.go], [kind, 'anScrub']); assert.ok(is(a.order[k.at])); near(k.pct, a.order[k.at]._sec); }
    }

    // Another file with nothing to mark shows none of these.
    u.anRenderSwimlane(new context.TA(u));
    assert.equal(host.innerHTML, '', 'the marks of the file before are gone');
});

test('a replay that has ended, or stopped at a divergence, still takes a jump', () => {
    for (const status of ['certified', 'diverged']) {
        const { u } = page(), posted = [];
        u.anResimStart = () => { throw new Error('a jump must not restart the replay'); };
        u.anResimDraw = () => {}; u.anResimFollow = () => {}; u.anResimHud = () => {};
        const rs = u._anResim = { status, step: 90000, target: 90000, total: 90000, busy: false, playing: false, ents: new Map(),
            problem: status === 'diverged' ? 'hash differs' : null, worker: { postMessage: m => posted.push(m) } };
        u.anResimSeek(30000);
        assert.equal(JSON.stringify(posted), JSON.stringify([{ type: 'to', step: 30000 }]), status + ': the worker is asked');
        assert.equal(rs.seekTo, 30000);
        u.anResimMessage(rs, { type: 'frame', step: 30000, checked: 1, ok: true, scene: { matchMs: 1, seats: [], nodes: [] }, fx: [] });
        assert.deepEqual([rs.status, rs.step, rs.seekTo, rs.problem], ['running', 30000, null, null], status + ': the world is there again');
    }
    // Not while it loads (the first request is for the target), and not after a failure.
    for (const status of ['loading', 'failed']) {
        const { u } = page(), posted = [];
        u.anResimHud = () => {};
        u._anResim = { status, step: 0, target: 0, busy: true, ents: new Map(), worker: { postMessage: m => posted.push(m) } };
        u.anResimSeek(500);
        assert.equal(posted.length, 0, status);
        assert.equal(u._anResim.target, 500);
    }
});

test('the picker is emptied once its file is read, so the same file can be picked again', () => {
    const { u, context } = page();
    const readers = [];
    context.FileReader = class { constructor() { readers.push(this); } readAsText(f) { this.file = f; } };
    const loaded = [];
    Object.assign(u, { anStopPlay() {}, resetChartCache() {}, anRender() {}, showErrorMessage: m => loaded.push('error ' + m),
        analyzer: { load: (text, name) => loaded.push(name + ':' + text) } });
    const input = { files: [{ name: 'match.jsonl' }], value: 'C:\\fakepath\\match.jsonl' };
    u.anLoadFile(input);
    assert.equal(input.value, 'C:\\fakepath\\match.jsonl', 'not before the file is in hand');
    readers[0].result = 'one'; readers[0].onload();
    assert.deepEqual(loaded, ['match.jsonl:one']);
    assert.equal(input.value, '', 'emptied: picking match.jsonl again is a change again');
    // A file that cannot be read empties it too.
    input.value = 'C:\\fakepath\\match.jsonl';
    u.anLoadFile(input);
    readers[1].onerror();
    assert.equal(input.value, '');
    assert.equal(loaded[1], 'error T:an.badFile');
});

test('a series waits while its last match is read in the analyzer, and counts down anew on the way back', () => {
    const { u } = page();
    const calls = [];
    Object.assign(u, { showScreen: id => calls.push('screen ' + id), anLoadSampleIndex() {}, anRender() {}, anStopPlay() {}, anResimStop() {}, anUnmountStage() {},
        anBackLabel() {}, renderSeriesSummary: () => calls.push('series summary'), startNextSeriesMatch: () => calls.push('NEXT MATCH') });
    u.analyzer = {};
    // The countdown as renderSeriesSummary leaves it running.
    u._seriesCountdown = 12;
    u._seriesTimer = setInterval(() => { u.startNextSeriesMatch(); }, 5);
    u.anOpen();
    assert.equal(u._seriesTimer, null, 'stopped on the way in');
    assert.equal(u._seriesCountdown, null);
    return new Promise(resolve => setTimeout(resolve, 40)).then(() => {
        assert.ok(!calls.includes('NEXT MATCH'), 'no match starts under the reader');
        // Opened from the menu: Back leads to the game modes, and no series is asked about.
        u.anClose();
        assert.deepEqual(calls, ['screen analyzeScreen', 'screen gameModeScreen']);
        // Opened from the results: Back leads there, and the series' summary is drawn again,
        // which is what starts its countdown.
        calls.length = 0;
        u._anFromSummary = true;
        u.anClose();
        assert.deepEqual(calls, ['screen arenaSummaryScreen', 'series summary']);
    });
});
