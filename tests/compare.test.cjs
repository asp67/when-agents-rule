// Models side by side in bar charts (js/eval/compare.js, build 1510) and where they stand.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const C = require('../js/eval/compare.js'), recap = require('../js/eval/recap.js'), season = require('../js/eval/season.js'), WarEval = require('../js/eval/ledger.js');

const spec = key => C.MEASURED.find(s => s.key === key);
const model = (name, ...matches) => ({ name, ink: '#3987e5', matches: matches.map(f => ({ scores: {}, ...f })) });
const bars = html => [...html.matchAll(/<div class="cmp-bar[^>]*>.*?<b>(.*?)<\/b><small>(.*?)<\/small>.*?<em><span>(.*?)<\/span>/g)].map(m => m.slice(1));

test('every chart has a title, what it counts and why it is useful, in all four languages', () => {
    for (const [lang, L] of Object.entries(C.TEXT)) {
        assert.deepEqual(Object.keys(L).sort(), Object.keys(C.TEXT.en).sort(), lang);
        for (const s of [...C.MEASURED, ...C.SCORED]) {
            assert.equal(L[s.key].length, 3); assert.ok(L[s.key].every(x => x.length > 1), lang + ' ' + s.key);
            const head = C.chart(s, [model('A', {})], L);
            assert.ok(head.includes(`aria-description="${C.esc(L[s.key][2])}" data-wr-help>${C.esc(L[s.key][0])}</span>`));
        }
    }
});

test('a bar is the mean of the matches, its line runs from the lowest to the highest', () => {
    const html = C.chart(spec('rejected'), [model('Worse', { rejected: 10, judged: 100 }, { rejected: 30, judged: 100 }), model('Better', { rejected: 0, judged: 50 }, { rejected: 5, judged: 50 })]);
    assert.deepEqual(bars(html), [['20 %', '10–30 %', 'Worse'], ['5.0 %', '0–10 %', 'Better']]);
    assert.equal((html.match(/<s style=/g) || []).length, 2);
    // One match has no spread, and what was not recorded is not a zero.
    const one = C.chart(spec('out'), [model('Raw', { out: 5000, told: 10 }), model('Harness', { out: null, told: null })]);
    assert.doesNotMatch(one, /<s style=/);
    assert.deepEqual(bars(one), [['500', '&nbsp;', 'Raw'], ['–', '&nbsp;', 'Harness']]);
});

test('every model keeps its place in every chart, with two, three and four of them (b1528)', () => {
    const facts = (i, n) => ({ calls: 5 + i, callTurns: 5, rejected: n - i, judged: 50, madeUp: i, plans: i % 2 ? 9 : 2, used: 10 + i, open: 40, idle: n - i, idleTurns: 20,
        ms: 1000 * (i % 2 ? 9 : 3 + i), out: 900 * (n - i), in: 5000 * (i + 1), told: 10, scores: { index: 40 + 10 * i, grounding: 90 - 9 * i, macro: 50, spatial: i % 2 ? 80 : 60, tactical: 70 - i, strategy: 20 + i } });
    for (const n of [2, 3, 4]) {
        const names = ['Zeta', 'Alpha', 'Mid', 'Beta'].slice(0, n), models = names.map((name, i) => model(name, facts(i, n)));
        // One of them without tokens, as a harness reports none: an empty column in its own place.
        Object.assign(models[0].matches[0], { in: null, out: null, told: null });
        const html = C.html(models, 'en'), charts = html.split('<figure').slice(1);
        assert.equal(charts.length, C.MEASURED.length + C.SCORED.length);
        for (const c of charts) assert.deepEqual([...c.matchAll(/<em><span>(.*?)<\/span>/g)].map(m => m[1]), names);
        assert.match(html, /is-none" title="Zeta/);
    }
});

test('tokens used are added up over a series, but only between models with the same number of matches', () => {
    const f = n => ({ in: n * 1e6, out: n * 1e5, told: 10 }), t = spec('tokens');
    const same = C.chart(t, [model('A', f(1), f(2)), model('B', f(1), f(1))]);
    assert.deepEqual(bars(same), [['3.3M', 'in 3.0M', 'A'], ['2.2M', 'in 2.0M', 'B']]);
    assert.match(same, /<small>in 3\.0M<\/small><small>out 300k<\/small>/);
    assert.match(same, /<small>all matches together<\/small>/);
    assert.match(same, /input 3\.0M, output 300k/);
    const uneven = C.chart(t, [model('A', f(1), f(3)), model('B', f(1))]);
    assert.match(uneven, /<small>average per match<\/small>/);
    assert.deepEqual(bars(uneven).map(b => b[0]), ['2.2M', '1.1M']);
    assert.match(C.chart(t, [model('A', f(1))]), /<small>whole match<\/small>/);
});

test('a bar of tokens used is input below and output on top, and the two add up to it', () => {
    const t = spec('tokens'), height = (html, cls) => [...html.matchAll(new RegExp('<u class="' + cls + '" style="(?:bottom:[\\d.]+%;)?height:([\\d.]+)%', 'g'))].map(m => +m[1]);
    const html = C.chart(t, [model('A', { in: 3e6, out: 1e6, told: 5 }, { in: 1e6, out: 1e6, told: 5 }, { in: null, out: null }), model('B', { in: 1e6, out: 1e6, told: 5 })]);
    // The match without tokens counts for neither: average 2M in, 1M out.
    assert.match(html, /<b>3\.0M<\/b><small>in 2\.0M<\/small><small>out 1\.0M<\/small>/);
    const under = height(html, 'is-under'), over = height(html, 'is-over');
    assert.ok(Math.abs(under[0] - 2 * over[0]) < .05 && Math.abs(under[1] - over[1]) < .05, String([under, over]));
    for (const lang of Object.keys(C.TEXT)) assert.equal(C.TEXT[lang].parts.length, 2, lang);
    assert.doesNotMatch(C.chart(spec('in'), [model('A', { in: 9, out: 9, told: 3 })]), /is-under/);
    const keys = C.MEASURED.map(s => s.key); assert.equal(keys.indexOf('idle') + 1, keys.indexOf('ms'), 'idle workers stand before latency');
});

test('calls per turn and idle workers count only while a Town Center stands', () => {
    const turn = (hasFinishedTC, orders, idle) => ({ cmds: Array.from({ length: orders }, () => ({ action: 'train_unit' })).concat({ action: 'wait' }),
        facts: { bldCount: 3, hasFinishedTC, workers: { total: 10, idle } } });
    const seat = { turns: [turn(true, 3, 1), turn(true, 1, 3), turn(false, 0, 10)], catalog: null };
    const m = WarEval.Ledger.prototype._measured.call({}, seat, { judged: true, rated: 4, okNonWait: 3, constraint: 1, reference: 0 }, {}, { statements: 1, revisions: 2 });
    assert.deepEqual([m.turns, m.callTurns, m.calls, m.idleTurns, m.rejected, m.madeUp, m.plans], [3, 2, 4, 2, 1, 0, 3]);
    const f = C.facts({ measured: m, efficiency: {} });
    assert.equal(spec('calls').of(f), 2);
    assert.equal(spec('idle').of(f), .2);
});

test('a match kept before the counts were taken shows what it has and leaves the rest empty', () => {
    const old = C.ofSeat({ rank: 1, scores: { index: 70 }, latencyMs: 4000, stats: { turns: 20, rated: 50, constraint: 4, reference: 1 }, eff: { promptTokens: 1000, completionTokens: 100, decisions: 10 } });
    assert.deepEqual(['rejected', 'madeUp', 'ms', 'out', 'in', 'tokens'].map(k => spec(k).of(old)), [.1, .02, 4, 10, 100, 1100]);
    for (const k of ['calls', 'plans', 'range', 'idle']) assert.equal(spec(k).of(old) ?? null, null, k);
    assert.equal(C.ofSeat({ warmup: true, scores: { index: 70 } }).scores.index, undefined);
    // The sample matches carry the counts.
    assert.ok(JSON.parse(read('samples/season.json')).entries.every(e => e.seats.every(s => s.facts && s.facts.turns >= 0)));
});

test('a series shows scoreboard and charts, and the charts follow the difficulty', () => {
    const matches = ['easy', 'hard'].map((difficulty, i) => ({ round: i + 1, difficulty, scale: 's', seats: ['A', 'B'].map((key, j) => ({
        name: key, seriesKey: key, seat: (i + j) % 2, rank: j + 1, decisions: 9, stats: { rated: 10, constraint: i, reference: 0 }, scores: { macro: 50, index: 50 + j } })) }));
    const html = recap.series({ escapeHtml: String }, { pooled: season.poolSeries(matches), matches });
    assert.ok(html.indexOf('class="wr-group"') > 0 && html.indexOf('class="wr-compare"') > html.indexOf('class="wr-group"'));
    const data = JSON.parse(html.match(/data-compare="([^"]*)"/)[1].replaceAll('&quot;', '"'));
    assert.deepEqual(data.map(m => [m.name, m.ink, m.matches.map(x => x.level)]), [['A', C.INKS[0], ['easy', 'hard']], ['B', C.INKS[1], ['easy', 'hard']]]);
});

test('names and colours are escaped, and more than eight models share one colour', () => {
    assert.doesNotMatch(C.html([model('<img src=x>', {}), model('"b"', {})], 'en'), /<img src=x|title=""b/);
    assert.equal(C.inkOf(8, 9), C.INKS[0]);
    assert.equal(new Set(C.INKS).size, 8);
});

test('all bars are equally wide, and the saved psych report draws them as the game does', () => {
    const css = read('css/styles.css'), report = read('js/eval/seat-survey-engine.js');
    assert.match(css, /\.cmp-bar\{flex:0 0 52px;/);
    assert.match(css, /\.cmp-plot u\{position:absolute;left:9px;width:34px;/);
    for (const q of ['.cmp-bar{', '.cmp-plot{', '.cmp-plot u{', '.cmp-plot s{', '.cmp-grid{', '.cmp-bars{', '.cmp-bar em>span{']) {
        const rule = css.split('\n').find(l => l.startsWith(q));
        assert.ok(rule && report.includes(rule), q);
    }
});

test('the frame of the leading chart stays on the charts: other boards mark their best value with is-lead too', () => {
    const css = read('css/styles.css').replace(/\/\*[^]*?\*\//g, '');
    assert.match(css, /\.cmp-chart\.is-lead\{outline:/);
    const bare = [...css.matchAll(/([^{}]+)\{/g)].flatMap(m => m[1].split(',')).map(x => x.trim()).filter(x => /^\.is-[\w-]+$/.test(x));
    assert.deepEqual(bare, []);
});

test('the Comparison table fills the results screen: it is a scroll box on narrow screens only', () => {
    const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'css/styles.css'), 'utf8').replace(/\r/g, '');
    const at = css.indexOf('#summaryProfile .bm {display:block'), before = css.slice(0, at);
    assert.ok(at > 0 && before.lastIndexOf('@media (max-width:760px)') > before.lastIndexOf('\n}'));
});
