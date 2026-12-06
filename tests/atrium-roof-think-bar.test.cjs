// Build 1346, two of asp67's notes. The Roman Bronze Age town centre (the domus round its
// atrium) has one roof round the yard, mitred at the corners: a gabled roof to each wing
// left "roof joints ... crooked", the side wings' gables running into the front and back
// slopes. And a seat's thinking bar in a real-time match, which has no time limit, is full
// from the start and only pulses; it filled over a guessed 30 seconds and then sat full.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function engine() {
    const scope = { window: {}, console }; scope.window.window = scope.window; vm.createContext(scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    return scope.window;
}

test('the ring roof: four sides mitred on the diagonals, each slope facing out of the roof', () => {
    const W = engine(), m = W.EngineMesh.ringRoof(9.4, 5.0, 0.9), P = m.positions, N = m.normals;
    assert.equal(m.indices.length / 3, 24);
    assert.equal(W.EngineMesh.auditWinding(m), 0);
    assert.ok(W.EngineMesh.FLAT_KINDS.includes('ringRoof'), 'tiled on world UVs like any flat roof');
    const O = 4.7, I = 2.5, R = 3.6;
    for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map(k => m.indices[t + k] * 3), c = [0, 1, 2].map(r => v.reduce((s, i) => s + P[i + r], 0) / 3);
        // Its winding agrees with its normal.
        const e1 = [0, 1, 2].map(r => P[v[1] + r] - P[v[0] + r]), e2 = [0, 1, 2].map(r => P[v[2] + r] - P[v[0] + r]);
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        assert.ok(n[0] * N[v[0]] + n[1] * N[v[0] + 1] + n[2] * N[v[0] + 2] > 0);
        // A sloped face points away from the ridge on its side: outward beyond it, into the yard within.
        const ny = N[v[0] + 1];
        if (ny < -0.99) continue;   // the underside
        const side = Math.abs(c[0]) > Math.abs(c[2]) ? 0 : 2, out = Math.sign(c[side]) * N[v[0] + side];
        assert.ok(ny > 0.5 && (Math.abs(c[side]) > R ? out > 0 : out < 0), 'face at ' + c.map(x => x.toFixed(2)));
    }
    // Every corner lies on an eave or on the ridge, and only on the diagonals where sides meet.
    for (let i = 0; i < P.length; i += 3) {
        const [x, y, z] = [P[i], P[i + 1], P[i + 2]], r = Math.max(Math.abs(x), Math.abs(z));
        assert.ok((y === 0 && (Math.abs(r - O) < 1e-9 || Math.abs(r - I) < 1e-9)) || (Math.abs(y - 0.9) < 1e-9 && Math.abs(r - R) < 1e-9));
        assert.ok(Math.abs(Math.abs(x) - Math.abs(z)) < 1e-9, 'a mitre corner');
    }
});

test('the domus has one roof round its atrium, on its walls, with caps and eave boards that share no plane', () => {
    const W = engine();
    const src = read('js/engine/buildings.js');
    assert.match(src, /part\(p, 'ringRoof', \[9\.4, 5\.0, 0\.9\], 'rooftile', \{ y: 3\.4 \}\);/);
    // The wings' walls: outer edges at 4.4 and inner at 2.8, under an eave 0.3 past each, at their top.
    assert.match(src, /\[\[0, 3\.6, 8\.6, 1\.6\], \[0, -3\.6, 8\.6, 1\.6\], \[3\.6, 0, 1\.6, 5\.6\], \[-3\.6, 0, 1\.6, 5\.6\]\]\)\s+part\(p, 'box', \[w, 2\.8, d\], 'plaster', \{ x, y: 2\.0, z \}\);/);
    assert.ok((9.4 / 2 - 4.4).toFixed(2) === '0.30' && (2.8 - 5.0 / 2).toFixed(2) === '0.30' && 2.0 + 2.8 / 2 === 3.4);
    // The carpentry: two ridge caps a pair, the side ones into the front ones and a touch lower.
    const details = [], p = { kind: 'ringRoof', args: [9.4, 5.0, 0.9], tex: 'rooftile', tint: [1, 0.8, 0.6], m: W.M3D.identity() };
    const palette = { wall: [1, 1, 1], roof: [1, 0.8, 0.6], accent: [0.5, 0.1, 0.1], hide: [1, 1, 1] };
    W.EngineBuildings.carpentry('town_center', [p], details, palette, 'roman');
    const caps = details.filter(d => d.tex === 'rooftile'), boards = details.filter(d => d.tex === 'wood');
    assert.equal(caps.length, 8, '4 ridge caps and 4 hip caps');
    assert.equal(boards.length, 8, 'eave boards round both edges');
    assert.ok(details.every(d => d.trim && d.visualOnly));
    const ridge = caps.filter(d => d.m[13] > 0.85), front = ridge.filter(d => d.args[0] > d.args[2]), side = ridge.filter(d => d.args[0] < d.args[2]);
    assert.equal(front.length, 2); assert.equal(side.length, 2);
    const top = d => d.m[13] + d.args[1] / 2;
    assert.ok(top(side[0]) < top(front[0]) - 0.005, 'the side caps a touch lower');
    assert.ok(side[0].args[2] / 2 > Math.abs(front[0].m[14]) - front[0].args[2] / 2, 'and running into the front and back caps');
});

test('a real-time match has no time limit: the thinking bar is full at once and only pulses', () => {
    const ctx = vm.createContext({ console, Date, Map, Set, t: k => k, document: { getElementById: () => null } });
    vm.runInContext(read('js/ui.js') + '\nthis.UI = UIManager;', ctx);
    const u = Object.create(ctx.UI.prototype);
    for (const ms of [0, 400, 5000, 60000]) assert.equal(u.thinkBarPct({ turnBased: false }, ms, 90000), 100);
    assert.equal(u.thinkBarPct(null, 300, 90000), 100);
    // Turn-based: the share of the round's time limit gone.
    assert.deepEqual([0, 45000, 90000, 200000].map(ms => u.thinkBarPct({ turnBased: true }, ms, 90000)), [0, 50, 100, 100]);
    const src = read('js/ui.js');
    assert.doesNotMatch(src, /turnBased \? timeoutMs : 30000/, 'no guessed scale left');
    assert.equal((src.match(/this\.thinkBarPct\(mgr, /g) || []).length, 3, 'the broadcast bar, the leaderboard edge and its ticker');
    // The pulse stays on the real-time bars.
    const css = read('css/antiquity.css');
    assert.match(css, /\.bb-think-bar\.is-rt \{ animation:warThinkPulse/);
    assert.match(css, /\.lb-edge-fill\.is-rt \{ animation:warThinkPulse/);
});
