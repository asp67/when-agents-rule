// The public page's front page (js/opening.js) and the takes it plays (openings/*.json).
// The page is words in five languages over prepared stretches of one match: what can go
// wrong unseen is a word missing in one of them, a take that no longer fits the camera and
// the captions cut for it, or a match that is no longer published.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const W = require('../js/opening.js');
const take = id => JSON.parse(read('openings/' + id + '.json'));

const shape = o => Array.isArray(o) ? o.map(shape) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map(k => [k, shape(o[k])])) : typeof o;

test('every word of the front page is there in the five languages of the game', () => {
    assert.deepEqual(Object.keys(W.WORDS).sort(), ['de', 'en', 'es', 'pt-BR', 'zh']);
    for (const lang of ['de', 'es', 'pt-BR', 'zh']) {
        assert.deepEqual(shape(W.WORDS[lang]), shape(W.WORDS.en), lang);
        assert.notEqual(W.WORDS[lang].lead, W.WORDS.en.lead);
    }
    const empty = (o, at) => typeof o === 'string' ? assert.ok(o.trim(), at) : Object.entries(o).forEach(([k, v]) => empty(v, at + '.' + k));
    empty(W.WORDS, 'WORDS');
    // Each quote has its line saying what the seat does while it says so.
    for (const m of W.MOMENTS) assert.equal(W.WORDS.en[m.id].act.length, m.say.length, m.id);
});

test('each moment has its take, its picture and its camera, cut to the same steps', () => {
    for (const m of W.MOMENTS) {
        const { frames, seats, lines } = take(m.id), first = frames[0].s, last = frames[frames.length - 1].s;
        assert.ok(fs.statSync(path.join(ROOT, 'openings', m.id + '.jpg')).size > 5000, m.id + ' picture');
        assert.equal(seats.length, 3);
        assert.equal(JSON.parse(lines[0]).systemPrompt, undefined, 'the prompt is not carried along');
        for (const shots of [m.shots, m.phone].filter(Boolean)) {
            assert.deepEqual([shots[0][0], shots[shots.length - 1][0]], [first, last], m.id + ': the camera covers the whole take');
            assert.ok(shots.every((s, i) => s.length === 6 && (!i || s[0] > shots[i - 1][0])), m.id + ': shots in order');
        }
        for (const s of m.say) assert.ok(!s.s || (s.s > first && s.s < last), m.id + ': a caption inside the take');
        assert.ok(m.peak > first && m.peak < last, m.id);
        for (const k of ['raised', 'falls']) if (m.wonder && m.wonder[k]) assert.ok(m.wonder[k] > first && m.wonder[k] < last, m.id + ' ' + k);
        assert.ok(m.end > m.at && m.on > m.end);
    }
    for (const f of ['cover_desktop.jpg', 'cover_phone.jpg']) assert.ok(fs.statSync(path.join(ROOT, 'openings', f)).size > 5000, f);
    assert.ok(W.COVER.until < W.MOMENTS.find(m => m.id === W.COVER.id).wonder.falls, 'the cover does not give away the end');
});

test('the match behind the moments is published, and what is quoted was said in it', () => {
    const index = JSON.parse(read('samples/index.json')).matches, id = JSON.parse(take('fall').lines[0]).matchId;
    const entry = index.find(m => m.matchId === id);
    assert.ok(entry, id + ' is in the published list');
    assert.equal(entry.default, true, 'and is the one the analyzer opens with');
    const said = new Map([0, 1, 2].map(s => [s, '']));
    for (const l of read('samples/' + entry.file).split('\n').filter(Boolean)) {
        const o = JSON.parse(l);
        if (said.has(o.seat)) said.set(o.seat, said.get(o.seat) + l);
    }
    // Map coordinates are left out of a quote, so it is looked for in its longest pieces.
    for (const m of W.MOMENTS) for (const s of m.say) {
        const words = s.q.replace(/\.$/, '').split(/\s+/), heard = said.get(s.seat);
        const pairs = words.slice(1).map((w, i) => words[i] + ' ' + w), found = pairs.filter(p => heard.includes(p)).length;
        assert.ok(found >= pairs.length * 0.7, m.id + ': "' + s.q + '" (' + found + ' of ' + pairs.length + ' word pairs)');
    }
});

test('a take gives back whole scenes from its differences, and the camera moves between its shots', () => {
    const data = take('last'), t = new W.Take(data);
    let n = 0;
    while (n < data.frames.length) {
        const scene = t.next(); n++;
        const all = scene.seats.flatMap(s => [...s.units, ...s.buildings]);
        assert.ok(all.length && all.every(e => e.id != null && Number.isFinite(e.x) && Number.isFinite(e.z)), 'frame ' + n);
        assert.equal(new Set(all.map(e => e.id)).size, all.length, 'nobody is there twice in frame ' + n);
    }
    // From the start again, it is the same first scene.
    const first = JSON.stringify(new W.Take(data).next()); t.rewind();
    assert.equal(JSON.stringify(t.next()), first);
    const shots = [[0, 0, 0, 20, 0, .4], [100, 10, 20, 10, 1, .2]];
    const at = s => [...Object.values(W.cameraAt(shots, s))].map(Number);
    assert.deepEqual(at(-5), at(0)); assert.deepEqual(at(150), at(100));
    assert.ok(at(50).every((v, i) => v >= Math.min(at(0)[i], at(100)[i]) - 1e-9 && v <= Math.max(at(0)[i], at(100)[i]) + 1e-9), 'on the way, not past it');
});

// The start screen used to stand there until the game had loaded, and vanish. The page is
// marked before its first paint, so that it is never drawn on the public page.
test('the public page is marked before anything is drawn, and its words come before the game', () => {
    const html = read('index.html'), at = s => { const i = html.indexOf(s); assert.ok(i >= 0, s); return i; };
    assert.ok(at('js/host.js') < at('<body'), 'the mark is set in the head');
    assert.ok(at('css/opening.css') < at('<body'));
    assert.ok(at('js/opening.js') > at('<body') && at('js/opening.js') < at('id="startScreen"'), 'the front page is there before the start screen');
    assert.match(read('css/opening.css'), /html\.demo #startScreen, html\.demo #smallScreen, html\.demo #warGlobalNav \{ display:none !important; \}/);
    for (const [host, search, demo] of [['asp67.github.io', '', true], ['asp67.github.io', '?full=1', false], ['localhost', '', false], ['localhost', '?demo=1', true], ['192.168.1.20', '', false]]) {
        const marks = new Set(), scope = vm.createContext({ location: { hostname: host, protocol: 'https:', search }, URLSearchParams,
            document: { documentElement: { classList: { add: c => marks.add(c) } } }, window: {} });
        vm.runInContext(read('js/host.js'), scope);
        assert.equal(marks.has('demo'), demo, host + search);
    }
});

// "See how the match goes on" opens the analyzer on what the seats reported next. The reports
// before the Wonder's fall showed it standing, right after the page had shown it falling.
test('the analyzer goes on where the moment has been told: at a round of decisions after it', () => {
    const entry = JSON.parse(read('samples/index.json')).matches.find(m => m.default), rounds = new Set();
    for (const l of read('samples/' + entry.file).split('\n').filter(Boolean)) {
        const o = JSON.parse(l);
        if (!o.type && o.state && o.state.clock) rounds.add(Math.floor(o.state.clock.matchSeconds));
    }
    const seconds = [...rounds].sort((a, b) => a - b);
    for (const m of W.MOMENTS) assert.equal(m.on, seconds.find(s => s > m.end), m.id);
});
