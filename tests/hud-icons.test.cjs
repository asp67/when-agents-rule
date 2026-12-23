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
