// The analyzer's one Play button, one clock and one speed (js/analyzer-view.js, build 1486).
// There were two of each: decisions played by one button at "1x", the world by another at
// "4x", and the second one's clock counted a match twice as long as it was.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function page() {
    const scope = vm.createContext({ console, Date, Math, Map, Set, performance, setInterval, clearInterval, getUiLang: () => 'en',
        t: (k, v) => k + (v ? ':' + Object.values(v).join(',') : ''), window: { addEventListener() {} }, navigator: {}, location: { search: '' },
        localStorage: { getItem: () => null, setItem() {} },
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, visibilityState: 'visible',
            documentElement: { style: { setProperty() {} } }, body: { dataset: {}, classList: { contains: () => false, toggle() {} } } } });
    for (const f of ['js/ui.js', 'js/analyzer.js', 'js/analyzer-view.js']) vm.runInContext(read(f), scope, { filename: f });
    const UI = vm.runInContext('UIManager', scope), u = Object.create(UI.prototype), posted = [];
    u.game = { renderer: { onWindowResize() {} }, spectatorMode: true };
    u.applyViewPreferences = () => {};
    const world = own => (u._anResim = Object.assign({ status: 'running', step: 0, target: 0, total: 400000, indexed: 0, playing: true, seekTo: null, peek: null, speed: 4,
        ents: new Map([[1, {}]]), worker: { postMessage: m => posted.push(m) } }, own));
    return { u, UI, TA: vm.runInContext('TranscriptAnalyzer', scope), posted, world };
}
const file = name => fs.readdirSync(path.join(ROOT, 'samples')).find(f => f.startsWith(name));
const open = (h, name) => { const a = h.u.analyzer = new h.TA(h.u); a.load(read('samples/' + file(name)), name); return a; };

test('the clock of Playback is the match\'s own, also in a match started at double speed', () => {
    // The one of 7 November calls itself speed 2 in its header, and was played at 4.
    for (const [name, pace] of [['2026-12-02_chatgpt-gpt6.2-sol', 4], ['2026-10-01_glm5.3', 2], ['2026-11-07_pi-hy4', 4]]) {
        const h = page(), a = open(h, name), { u } = h, total = a.durationSec();
        assert.equal(u.anPace(), pace, name);
        for (const share of [0, .1, .35, .6, .85, .99]) {
            const sec = total * share, back = u.anResimSecAtStep(u.anResimStepAtSec(sec));
            assert.ok(Math.abs(back - sec) < 1, `${name}: ${sec.toFixed(1)} s and back is ${back.toFixed(1)} s`);
        }
        let before = -1;
        for (let step = 0; step < 400000; step += 5000) { const sec = u.anResimSecAtStep(step); assert.ok(sec >= before, 'it never runs back'); before = sec; }
    }
});

test('1x is the pace the match was played at, and only speeds the replay can hold are offered', () => {
    const h = page(), { u } = h, rs = h.world();
    open(h, '2026-12-02_chatgpt-gpt6.2-sol');
    u.anRenderDeck = u.anRender = () => {};
    assert.deepEqual([...u.anSpeeds()], [1, 2, 4, 8, 16]);
    assert.equal(u.anReplaySpeed(), 1);
    u.anSetSpeed('x8');
    assert.deepEqual([u.anReplaySpeed(), rs.speed], [8, 32], 'eight match seconds a second');
    u.anSetSpeed('x32'); u.anSetSpeed('xNaN'); u.anSetSpeed('x-1');
    assert.equal(u.anReplaySpeed(), 8, 'nothing that is not on the menu');
    u.anSetSpeed('x16');
    open(h, '2026-10-01_glm5.3');
    assert.deepEqual([...u.anSpeeds()], [1, 2, 4, 8, 16, 32]);
    assert.equal(u.anReplaySpeed(), 16, 'the choice goes along to the next match');
});

test('one clock: the world\'s while it is shown, the place it is on its way to during a jump, the decision\'s otherwise', () => {
    const h = page(), { u } = h, a = open(h, '2026-12-02_chatgpt-gpt6.2-sol');
    a.seek(40);
    assert.equal(u.anClockSec(), a.order[40]._sec, 'no replay: the decision');
    const at = sec => u.anResimStepAtSec(sec), near = (x, y) => assert.ok(Math.abs(x - y) < 1, x + ' for ' + y);
    const rs = h.world({ step: at(600) });
    near(u.anClockSec(), 600);
    rs.seekTo = at(3000); rs.peek = 'jump';
    near(u.anClockSec(), 3000);
    rs.peek = 'view';
    assert.equal(u.anClockSec(), a.order[40]._sec, 'reading what a seat saw: the decision again');
});

test('Play is one button: it holds and resumes the world, and returns to it from a recorded view', () => {
    const h = page(), { u, posted } = h, a = open(h, '2026-12-02_chatgpt-gpt6.2-sol');
    let drawn = 0;
    u.anRender = u.anRenderDeck = u.anRenderHud = u.anRenderNote = u.anResimHud = () => { drawn++; };
    u._anReplay = { inputs: a.inputs, why: null, known: true };
    const rs = h.world({ step: 5000 });
    u.anPlay(); assert.equal(rs.playing, false);
    u.anPlay(); assert.equal(rs.playing, true);
    u.anSetView('seat');
    assert.deepEqual([rs.playing, rs.peek, a.union], [false, 'view', false], 'a look at what a seat saw holds the world');
    u.anPlay();
    assert.equal(rs.playing, true);
    assert.notEqual(rs.peek, 'view');
    assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'to', step: 5000 }], 'where it stood');
    assert.ok(drawn);
});

test('the reading panel has four parts, all in the page, and every control in it is wired to something', () => {
    const html = read('index.html'), from = html.indexOf('id="analyzeScreen"'), part = html.slice(from, html.indexOf('<!-- Tutorial Screen -->', from));
    assert.ok(from > 0 && part.length > 2000);
    for (const tab of ['decisions', 'events', 'charts', 'match']) {
        assert.match(part, new RegExp('role="tab" data-tab="' + tab + '" aria-controls="anTab_' + tab + '"'));
        assert.match(part, new RegExp('<section role="tabpanel" id="anTab_' + tab + '"'));
    }
    const { UI } = page(), extra = read('js/eval/bench-view.js') + read('js/ui.js');
    const calls = new Set([...(part + read('js/analyzer-view.js')).matchAll(/game\.ui\.([a-zA-Z_]\w*)\(/g)].map(m => m[1]));
    assert.ok(calls.size > 20);
    for (const c of calls) assert.ok(typeof UI.prototype[c] === 'function' || new RegExp('\\b' + c + '\\s*(\\(|=)').test(extra), 'game.ui.' + c + ' exists');
});
