// The buildings drawn after their cards (js/engine/cardhouses.js and the peoples' files, tools/buildings).
// Pictures only, so what is held here is what an eye would trip over: a design that is missing in one age,
// a shape without its painting, a building that stands beside its plot, a shadow that costs as much as the
// building, a lamp in an age without glass, and a collapse that loses pieces.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const index = read('index.html'), at = n => index.indexOf('js/engine/' + n + '.js?');
const FILES = ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'fx', 'housesheets', 'cardhouses', 'cardearly', 'cardromans'];
const scope = { console, Math, performance: { now: () => 0 } }; scope.window = scope; vm.createContext(scope);
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js']) vm.runInContext(read(f), scope, { filename: f });
for (const f of FILES) vm.runInContext(read('js/engine/' + f + '.js'), scope, { filename: f });
const { CardHouse: H, CardHouseSheets: S, EngineBuildings: B, EngineMesh: M, EngineFx: X } = scope, KEYS = Object.keys(H.DESIGNS), PEOPLES = [...new Set(KEYS.map(k => k.split('/')[0]))];
const AGES = ['stone', 'neolithic', 'bronze', 'iron'], ROMAN = { stone: ['house', 'town_center', 'barracks', 'tower', 'farm'], neolithic: ['archery_range', 'academy', 'stable'], bronze: ['temple'], iron: ['colosseum'] };
const extent = (P, k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return [lo, hi]; };

test('the page loads the sheets, the kit and the peoples after the buildings, and the sheets are there', () => {
    const order = ['mesh', 'buildings', 'housesheets', 'cardhouses', 'cardearly', 'cardromans'].map(at);
    for (let i = 0; i < order.length; i++) assert.ok(order[i] > 0 && (!i || order[i] > order[i - 1]), 'script ' + i);
    for (const p of PEOPLES) { const b = fs.readFileSync(path.join(root, 'buildings', p + '.webp')); assert.equal(b.toString('latin1', 8, 12), 'WEBP'); assert.ok(b.length < 700e3, p + ': ' + b.length); }
    // A new picture under an old number would stay in the browser's cache.
    assert.ok(H.VERSION <= +index.match(/js\/game\.js\?v=(\d+)/)[1]);
});

// One people is drawn after its cards or it is not: a new barracks beside an old house looks like a mistake.
test('a people has every building in every age in which it can stand', () => {
    const open = []; for (const age of AGES) { open.push(...ROMAN[age]); for (const type of open) assert.ok(H.has('roman', type, age), 'roman ' + type + ' ' + age); }
    assert.equal(KEYS.filter(k => k.startsWith('roman/')).length, 5 + 8 + 9 + 10);
    for (const age of AGES) for (const type of ['trebuchet', 'trebuchet_advanced']) assert.ok(!H.has('roman', type, age), 'the trebuchets keep their models');
});

test('no part of a sheet lies on another, and every part lies on it', () => {
    for (const p of PEOPLES) { const { W, H: h, at } = S[p], all = Object.entries(at);
        for (const [n, [x, y, w, t]] of all) assert.ok(x >= 0 && y >= 0 && w > 0 && t > 0 && x + w <= W && y + t <= h, p + ' ' + n);
        for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) { const [a, [x, y, w, t]] = all[i], [b, [u, v, s, q]] = all[j]; assert.ok(x >= u + s || u >= x + w || y >= v + q || v >= y + t, a + ' lies on ' + b); } }
});

test('every design is a sound shape, on its plot, and its shadow is a plain one', () => {
    for (const key of KEYS) {
        const m = H.get(key), s = H.shade(key), type = key.split('/')[1];
        for (const [what, g] of [['solid', m.solid], ['glass', m.glass], ['shadow', s]]) {
            const n = g.positions.length / 3; assert.equal(g.normals.length, n * 3); assert.equal(g.uvs.length, n * 2); assert.equal(g.indices.length % 3, 0); assert.ok(n < 65536, key);
            assert.ok(g.positions.every(Number.isFinite) && g.normals.every(Number.isFinite) && g.uvs.every(v => v >= -1e-6 && v <= 1 + 1e-6), key + ' ' + what + ': a number that is none, or off the sheet');
            assert.ok(g.indices.every(i => i >= 0 && i < n), key + ' ' + what);
        }
        const tris = m.solid.indices.length / 3, P = m.solid.positions; assert.ok(tris > 500 && tris < 6600, key + ': ' + tris + ' triangles');
        assert.ok(s.indices.length / 3 < Math.max(650, tris * .46), key + ': a shadow of ' + s.indices.length / 3 + ' for ' + tris);
        const [x0, x1] = extent(P, 0), [y0, y1] = extent(P, 1), [z0, z1] = extent(P, 2); assert.ok(y0 > -1.2 && y0 < .3, key + ' stands on the ground: ' + y0); assert.ok(y1 > .6 && y1 < 16, key + ': ' + y1);
        // The shadow has the building's own outline, or it would fall beside it.
        const T = [0, 1, 2].map(k => extent(s.positions, k)); if (type !== 'farm') { assert.ok(T[0][0] > x0 - .5 && T[0][1] < x1 + .5 && T[2][0] > z0 - .5 && T[2][1] < z1 + .5 && T[1][1] < y1 + .5 && T[1][1] > y1 * .6, key + ': the shadow is another shape'); }
    }
});

test('the game draws them: one batch for the building, one for its panes, the seat on it, and today\'s size', () => {
    for (const key of KEYS) {
        const [civ, type, age] = key.split('/'), parts = B.parts(type, { age, civ }), body = parts.filter(p => p.kind === 'cardHouse'), panes = parts.filter(p => p.kind === 'cardGlass');
        assert.equal(body.length, 1, key); assert.ok(panes.length <= 1, key); assert.equal(body[0].tex, 'house:' + civ); assert.equal(body[0].team, true); assert.equal(body[0].cast.kind, 'cardShade');
        assert.ok(panes.every(p => p.cast === false && p.pane === 'glass'), key + ': a pane throws no shadow');
        assert.equal(M.cardHouse(key), H.get(key).solid);
    }
    // A people without cards, and an age or a kind without a design, keep their models.
    for (const [type, civ] of [['house', 'viking'], ['trebuchet', 'roman'], ['house', 'nobody']]) assert.ok(B.parts(type, { age: 'iron', civ }).every(p => p.kind !== 'cardHouse'), civ + ' ' + type);
});

test('lamps hang where there is iron and glass for them: from the end of the Bronze Age on, before the wall', () => {
    for (const key of KEYS) { const [, type, age] = key.split('/'), l = Object.values(H.get(key).lamps);
        if (age === 'stone' || age === 'neolithic') assert.equal(l.length, 0, key); else if (type !== 'farm' && type !== 'colosseum') assert.ok(l.length >= 1 && l.length <= 2, key + ': ' + l.length);
        // A wonder's lamps stand on posts of their own before it, so it only says that it wants them.
        if (type !== 'colosseum') for (const p of l) assert.ok([p.x, p.y, p.z].every(Number.isFinite) && p.y > .4 && p.y < 6, key); }
});

test('a building of tiles and stones comes apart along them, and nothing of it is lost', () => {
    const area = t => { let a = 0; for (let i = 0; i < t.length; i += 24) { const u = [0, 1, 2].map(k => t[i + 8 + k] - t[i + k]), v = [0, 1, 2].map(k => t[i + 16 + k] - t[i + k]); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };
    const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const key of ['roman/house/stone', 'roman/barracks/bronze', 'roman/town_center/iron', 'roman/colosseum/iron']) {
        const tris = X.looseTriangles(M.cardHouse(key), ONE), lumps = X.crumble(tris, 7); assert.ok(lumps.length >= 12 && lumps.length <= X.CRUMBLE.most, key + ': ' + lumps.length);
        assert.equal(lumps.reduce((n, l) => n + l.length, 0), tris.length); assert.ok(Math.abs(lumps.reduce((n, l) => n + area(l), 0) - area(tris)) < 1e-6 * area(tris) + 1e-6);
        const [, type, age] = key.split('/'), run = seed => X.collapse(B.parts(type, { age, civ: 'roman' }), seed, (kind, args) => M[kind](...args)), a = run(9), b = run(9);
        assert.ok(a.length > 10 && a.length <= X.BREAK_MAX_PIECES); assert.ok(a.every(p => p.p.kind !== 'cardGlass' && [...p.c, p.delay, p.dur, p.rest].every(Number.isFinite)));
        assert.deepEqual(a.map(p => p.c), b.map(p => p.c), 'a replay breaks it the same way');
    }
});
