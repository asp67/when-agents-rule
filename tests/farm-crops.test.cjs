'use strict';
// Fields grow their crop as plants (1 Oct 2026, asp67): bronze-age fields scattered,
// iron-age fields evenly filled; rice for the Yamato, wheat for everyone else.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const scope = { window: {} }; vm.createContext(scope);
for (const file of ['math3d', 'mesh', 'buildings']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/engine/' + file + '.js'), 'utf8'), scope);
const { EngineBuildings, EngineMesh } = scope.window;

test('the crop follows the age and the civilization', () => {
    const crops = (age, civ) => EngineBuildings.parts('farm', { age, civ }).filter(p => p.kind === 'crops');
    for (const civ of ['greek', 'egyptian', 'persian', 'yamato', 'roman', 'viking', 'maya']) {
        const kind = civ === 'yamato' ? 'rice' : civ === 'maya' ? 'maize' : 'wheat';   // maize: b1064
        for (const [age, layout] of [['bronze', 'scatter'], ['iron', 'rows']]) {
            const c = crops(age, civ);
            assert.equal(c.length, 1, civ + ' ' + age + ' has its crop');
            assert.deepEqual([c[0].args[0], c[0].args[1], c[0].tex], [layout, kind, 'crop_' + kind], civ + ' ' + age);
        }
        for (const age of ['stone', 'neolithic']) assert.equal(crops(age, civ).length, 0, 'no planted crop before the bronze age');
    }
});

test('a crop mesh is valid, stays on its field, and the evenly filled one is denser', () => {
    const n = {};
    for (const layout of ['scatter', 'rows']) for (const crop of ['rice', 'wheat', 'maize']) {
        const m = EngineMesh.crops(layout, crop, 7), verts = m.positions.length / 3;
        assert.ok(m.positions.every(Number.isFinite) && m.normals.every(Number.isFinite) && m.uvs.every(Number.isFinite));
        assert.equal(m.uvs.length / 2, verts);
        assert.ok(m.indices.every(i => i >= 0 && i < verts), layout + ' ' + crop + ' indices in range');
        for (let i = 0; i < m.positions.length; i += 3) {
            assert.ok(Math.abs(m.positions[i]) <= 3.5 && Math.abs(m.positions[i + 2]) <= 3.5, 'on the 7x7 field');
            assert.ok(m.positions[i + 1] >= 0 && m.positions[i + 1] < (crop === 'maize' ? 2.2 : 1.2), 'above the soil, crop height');
        }
        n[layout + crop] = m.indices.length;
    }
    assert.ok(n.rowsrice > n.scatterrice * 1.5 && n.rowswheat > n.scatterwheat * 1.5, 'evenly filled is denser: ' + JSON.stringify(n));
});

test('Maya maize samples green stalks and leaves, gold ears and subdued tassels', () => {
    // GLCore uploads the canvas without flipping it, so row zero is V=0.
    const rows = [];
    const ctx = { fillRect(x, y) {
        (rows[y] ??= []).push(this.fillStyle.match(/\d+/g).map(Number));
    }};
    const painter = { window: {}, document: { createElement: () => ({ getContext: () => ctx }) } };
    vm.createContext(painter);
    for (const file of ['simulation/rng', 'simulation/math', 'simulation/island', 'engine/texgen']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + file + '.js'), 'utf8'), painter);
    }
    const texture = painter.window.TexGen.crop('maize', 147);
    const green = ([r,g,b]) => g > r && g > b;
    const gold = ([r,g,b]) => r > g && g > 2*b;
    assert.equal(rows.length, texture.height);
    for (const [y, row] of rows.entries()) {
        const v = y / (texture.height - 1);
        assert.equal(row.length, texture.width);
        if (v <= .72) assert.ok(row.every(green), 'green stalk or leaf at V=' + v);
        if (v >= .79 && v <= .89) assert.ok(row.every(gold), 'gold ear at V=' + v);
        if (v >= .95) assert.ok(row.every(([r,g]) => r < 215 && g > 120), 'muted tassel at V=' + v);
    }
});
