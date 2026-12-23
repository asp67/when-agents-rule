// Build 1481: the resource row in icons, without words. asp67: "keep the bank row slim, so no
// wording", "make the icon derive from the in game units", "adjust size of all icons to match the maja".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HudIcons = require('../js/hud-icons.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const CIVS = ['greek', 'egyptian', 'persian', 'yamato', 'roman', 'viking', 'maya'];

function page() {
    const made = [], els = {};
    const node = tag => ({ tag, attrs: {}, kids: [], textContent: '', appendChild(k) { this.kids.push(k); }, setAttribute(k, v) { this.attrs[k] = v; this.writes = (this.writes || 0) + 1; } });
    global.document = { getElementById: id => els[id] || null, createElement: tag => { const n = node(tag); made.push(n); return n; } };
    for (const [id] of HudIcons.ROW) els[id] = node('span');
    return { els, made };
}

test('every people has a worker icon of its own, and all are embedded WebP at 96 pixels', () => {
    assert.deepEqual(Object.keys(HudIcons.WORKER).sort(), [...CIVS].sort());
    const all = [...Object.values(HudIcons.RESOURCE), ...Object.values(HudIcons.WORKER)];
    assert.equal(new Set(all).size, 11, 'no two are the same picture');
    for (const src of all) {
        assert.match(src, /^data:image\/webp;base64,/);
        const b = Buffer.from(src.split(',')[1], 'base64');
        assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP');
        assert.equal(b.toString('latin1', 12, 16), 'VP8X');
        assert.equal(1 + b.readUIntLE(24, 3), 96); assert.equal(1 + b.readUIntLE(27, 3), 96);
    }
    assert.equal(HudIcons.src('worker', 'nobody'), HudIcons.WORKER.greek, 'an unknown people still gets a worker');
});

test('the row shows a picture and a number; the word is a tooltip and is read aloud', () => {
    const { els, made } = page();
    try {
        HudIcons.show('foodRes', 'food', '🍖 Food', '250', 'greek');
        const el = els.foodRes, [img, text] = el.kids;
        assert.equal(el.kids.length, 2);
        assert.equal(img.src, HudIcons.RESOURCE.food); assert.equal(img.alt, '');
        assert.equal(text.textContent, '250');
        assert.equal(el.title, 'Food'); assert.equal(el.attrs['aria-label'], 'Food: 250');
        const before = el.writes; let sets = 0;
        Object.defineProperty(img, 'src', { get: () => HudIcons.RESOURCE.food, set: () => { sets++; } });
        HudIcons.show('foodRes', 'food', '🍖 Food', '250', 'greek');
        assert.equal(el.writes, before, 'nothing is written when nothing changed');
        HudIcons.show('foodRes', 'food', '🍖 Food', '251', 'greek');
        assert.equal(sets, 0, 'a new number does not load the picture again');
        assert.equal(text.textContent, '251'); assert.equal(el.attrs['aria-label'], 'Food: 251');
        assert.equal(made.length, 2);
        HudIcons.show('popRes', 'worker', '👥 Pop', '4/10', 'maya');
        assert.equal(els.popRes.kids[0].src, HudIcons.WORKER.maya);
        HudIcons.show('popRes', 'worker', '👥 Pop', '4/10', 'viking');
        assert.equal(els.popRes.kids[0].src, HudIcons.WORKER.viking, 'the worker follows the people played');
        HudIcons.show('missing', 'food', 'x', '1', 'greek');
    } finally { delete global.document; }
});

test('the page loads the icons before the interface, and the interface uses them', () => {
    const html = read('index.html'), ui = read('js/ui.js');
    assert.ok(html.indexOf('js/hud-icons.js') > 0 && html.indexOf('js/hud-icons.js') < html.indexOf('js/ui.js'));
    for (const [id] of HudIcons.ROW) assert.match(html, new RegExp(`id="${id}"`));
    assert.match(ui, /for \(const \[id, icon, label\] of HudIcons\.ROW\)/);
});

test('in a line of text the picture comes from one style sheet, and its name is safe to put in a page', () => {
    const { made } = page();
    const head = []; global.document.head = { appendChild: n => head.push(n) };
    try {
        const food = HudIcons.html('food', '🍖 Food');
        assert.match(food, /class="res-ink res-ink-food"/); assert.match(food, /title="Food" aria-label="Food"/);
        assert.doesNotMatch(food, /data:/, 'the picture itself is not in the line');
        assert.doesNotMatch(HudIcons.html('gold', 'a"><b>'), /"><b>/);
        assert.equal(head.length, 1, 'one sheet, however many figures');
        for (const [k, src] of Object.entries(HudIcons.RESOURCE)) assert.ok(made[0].textContent.includes('.res-ink-' + k + '{background-image:url("' + src + '")}'));
    } finally { delete global.document; HudIcons._sheet = null; }
});

// Until build 1489 only the player's own row had the pictures: the arena's cards, the broadcast
// board, the fly-out, the results and the analyzer still wrote emoji.
test('no place that shows a seat\'s resources writes them as emoji', () => {
    const ui = read('js/ui.js');
    assert.doesNotMatch(ui, /\\u\{1F356\}|\\u\{1F332\}|\\u\{1FAA8\}|\\u\{1F947\}/);
    assert.equal((ui.match(/this\.resFigure\(/g) || []).length, 8, 'board, four on a card, fly-out, results, analyzer');
    assert.match(read('css/styles.css'), /\.res-ink \{/);
});

// ---- Build 1490: the arena's signs ------------------------------------------------------
const ArenaIcons = require('../js/arena-icons.js');
const languages = () => {
    const vm = require('node:vm');
    const c = vm.createContext({ window: {}, navigator: { language: 'en' }, localStorage: { getItem: () => null, setItem() {} },
        document: { addEventListener() {}, querySelectorAll: () => [], documentElement: {}, readyState: 'loading' }, console });
    vm.runInContext(read('js/i18n.js') + ';this.I = I18N;', c);
    return c.I;
};

test('every arena icon is a WebP of its own, and every one is used', () => {
    const all = Object.entries(ArenaIcons);
    assert.equal(new Set(all.map(([, src]) => src)).size, all.length, 'no two are the same picture');
    const code = ['js/ui.js', 'js/analyzer-view.js', 'js/eval/bench-view.js', 'js/engine/gamerenderer.js', 'index.html'].map(read).join('\n');
    const keyed = new Set([...Object.values(HudIcons.KEY), ...Object.values(HudIcons.INSIDE).flatMap(o => Object.values(o))]);
    const classes = ['infantry', 'ranged', 'cavalry', 'support', 'siege'];   // drawn by their class (openLbFlyout)
    for (const [name, src] of all) {
        const b = Buffer.from(src.split(',')[1], 'base64');
        assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', name);
        assert.ok(1 + b.readUIntLE(24, 3) >= 64, name + ' is sharp on a dense screen');
        assert.ok(/^(civ|age)_/.test(name) || keyed.has(name) || classes.includes(name) || code.includes("'" + name + "'"), name + ' is shown somewhere');
    }
});

test('every label with a picture has one, and exists in every language', () => {
    const I = languages();
    for (const [key, icon] of Object.entries(HudIcons.KEY)) assert.ok(ArenaIcons[icon], key + ' -> ' + icon);
    const keys = [...Object.keys(HudIcons.KEY), ...Object.keys(HudIcons.INSIDE), ...CIVS.map(c => `civ.${c}.name`), ...['stone', 'neolithic', 'bronze', 'iron'].map(a => 'age.' + a)];
    for (const lang of ['en', 'de', 'es', 'zh']) for (const key of keys) {
        assert.ok(I[lang][key], lang + ' ' + key);
        if (HudIcons.INSIDE[key]) { for (const sign of Object.keys(HudIcons.INSIDE[key])) assert.ok(I[lang][key].includes(sign), lang + ' ' + key + ' still has its sign'); continue; }
        assert.ok(HudIcons.iconOf(key), key);
        assert.doesNotMatch(HudIcons.plain(I[lang][key]), /^\p{Extended_Pictographic}|^$/u, lang + ' ' + key);
    }
    assert.equal(HudIcons.iconOf('civ.nobody.name'), null); assert.equal(HudIcons.iconOf('log.rejected'), null);
    assert.equal(HudIcons.plain('⚔️ ¡Protégela!'), '¡Protégela!', 'only the emoji goes');
});

test('a label becomes picture and words; markup in it stays text', () => {
    const { made } = page(); global.document.head = { appendChild() {} };
    const words = { 'log.train_unit': '⚔️ Unit trained', 'log.plan': '🪶 <b>', 'race.key': 'Dashed. 🏛️ begun, 💥 lost.', 'log.rejected': 'rejected' };
    global.t = k => words[k];
    try {
        assert.equal(HudIcons.label('log.train_unit'), '<i class="res-ink res-ink-train" aria-hidden="true"></i>Unit trained');
        assert.doesNotMatch(HudIcons.label('log.plan'), /<b>/);
        assert.equal((HudIcons.label('race.key').match(/res-ink-wonder(_lost)?"/g) || []).length, 2);
        assert.equal(HudIcons.label('log.rejected'), 'rejected');
        assert.match(HudIcons.mark('worker', 'maya'), /res-ink-worker-maya/); assert.match(HudIcons.mark('worker', 'nobody'), /res-ink-worker-greek/);
        for (const name of [...Object.keys(ArenaIcons), 'worker-viking']) assert.ok(made[0].textContent.includes('.res-ink-' + name + '{'), name);
    } finally { delete global.document; delete global.t; HudIcons._sheet = null; }
});

// The repair order had neither a name nor a sign: the log wrote "repair_building", the bubble nothing.
test('every order a model can give has a name in the log and a picture in its bubble', () => {
    const ai = read('js/openai-ai.js'), ui = read('js/ui.js');
    const list = ai.slice(ai.indexOf('static get ACTIONS()'), ai.indexOf('];', ai.indexOf('static get ACTIONS()')));
    const orders = [...list.matchAll(/^\s*\['([a-z_]+)'/gm)].map(m => m[1]).filter(a => a !== 'plan');
    assert.ok(orders.length >= 11, orders.join(' '));
    const names = ui.slice(ui.indexOf('logActionNames() {'), ui.indexOf('logDetailName('));
    for (const a of orders) { assert.ok(names.includes(`${a}: t('log.${a}')`), a + ' is named'); assert.ok(HudIcons.iconOf('log.' + a), a + ' has a picture'); }
});

test('the arena\'s panels write no emoji of their own', () => {
    const ui = read('js/ui.js');
    const part = (from, to) => { const i = ui.indexOf(from); assert.ok(i > 0, from); const j = ui.indexOf(to, i); assert.ok(j > i, to); return ui.slice(i, j).replace(/^\s*\/\/.*$/gm, ''); };
    const emoji = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\\u\{1F[0-9A-F]{3}\}/u;
    for (const [from, to] of [['    intentCallHtml(b) {', '    intentSummaryText('], ['    renderLogPlayerChips() {', '    logHaystack('],
        ['        cardsEl.innerHTML = ais.map(', '    // A decisive moment'], ['    openLbFlyout(', '    positionLbFlyout('], ["        const wEl = document.getElementById('summaryWinner');", "document.getElementById('summaryGrid').innerHTML"]])
        assert.doesNotMatch(part(from, to), emoji, from.trim());
});

// Build 1491: at 38 of the 300 units a seat's age sign stood a third above the top edge of the race chart.
test('the race chart keeps its signs inside the plot, whatever their size', () => {
    const vm = require('node:vm'), box = {}, els = new Proxy({}, { get: (o, k) => o[k] || (o[k] = { style: {}, classList: { toggle() {} }, set innerHTML(v) { box[k] = v; } }) });
    const ctx = vm.createContext({ console, window: {}, document: { getElementById: id => els[id], addEventListener() {} }, t: k => k, tg: k => k, getCivilization: () => ({ name: 'Greeks' }), getUiLang: () => 'en', localStorage: { getItem: () => null, setItem() {} } });
    vm.runInContext(require('./lib/icons.cjs') + read('js/ui.js') + '\n;globalThis.UI = UIManager;', ctx);
    const seats = [0, 1, 2, 3].map(seat => ({ id: 's' + seat, seat, civilization: 'greek' }));
    const row = t => ({ t, p: Object.fromEntries(seats.map(s => [s.id, { pw: 100 + t, f: t, al: 1 }])) });
    const timeline = { samples: [row(0), row(60), row(120)], ages: seats.map(s => ({ t: 60, id: s.id, age: 'neolithic' })), wonders: [{ t: 90, id: 's0', event: 'built' }, { t: 100, id: 's0', event: 'lost' }] };
    for (const iconPx of [18, 38, 48]) {
        const ui = Object.create(ctx.UI.prototype); ui.game = {}; ui.chartColor = () => '#fff';
        ui.renderSummaryChart({ el: { box: 'b', main: 'm' }, timeline, players: seats, mode: 'power', iconPx });
        const at = [...box.m.matchAll(/<image [^>]*y="([-\d.]+)" width="(\d+)"/g)].map(m => [+m[1], +m[2]]);
        assert.equal(at.length, 6);
        for (const [y, h] of at) assert.ok(y >= 0 && y + h <= 300, iconPx + ': ' + y);
        assert.ok(box.m.includes(ArenaIcons.wonder_lost) && box.m.includes(ArenaIcons.wonder));
    }
});
