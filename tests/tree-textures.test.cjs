// Build 1347: the trees' own textures (asp67 showed a full broadleaf and a dark layered fir:
// "Can we make them look much better, more like in the examples?"). Leaves in lit clumps,
// a conifer's needles, furrowed bark; laid on the crowns by world position so the texels keep
// their size on every crown. Presentation only.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('broadleaves wear leaf clumps, conifers needles, every trunk furrowed bark', () => {
    const src = read('js/engine/gamerenderer.js'), tex = read('js/engine/texgen.js');
    assert.match(src, /worldBark: T\(TexGen\.treeBark\(theme,44\)\),/);
    assert.match(src, /worldFoliage: T\(TexGen\.leafCanopy\(theme,55\)\),/);
    assert.match(src, /worldNeedles: T\(TexGen\.needleCanopy\(theme,57\)\),/);
    assert.match(src, /this\.tex\.worldNeedles\._mat = 7\.25;/, 'needles vary over the world like the leaves');
    for (const fn of ['leafCanopy', 'needleCanopy', 'treeBark']) assert.ok(tex.includes('TexGen.' + fn + ' = ('), fn);
    // The conifers, and only they, carry needles.
    const look = src.slice(src.indexOf('EngineRenderer.TREE_LOOK = {'));
    for (const k of ['cypress', 'pine', 'tallPine']) assert.ok(look.split('\n').some(l => l.trim().startsWith(k + ':') && l.includes('needles: true')), k);
    assert.equal((look.slice(0, look.indexOf('};')).match(/needles: true/g) || []).length, 3, 'only the conifers');
    assert.match(src, /look\.needles\?'worldNeedles':'worldFoliage'/);
});

test('the crowns take their texture by world position, so it tiles at one size on every tree', () => {
    const sh = read('js/engine/atmosphere.js');
    assert.match(sh, /uMaterial > 7\.1 && uMaterial < 7\.5 && uAtmosphere > 0\.5/);
    assert.match(sh, /vec3 q = vWorld \/ 2\.6;/);
});
