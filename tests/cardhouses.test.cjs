// The buildings drawn after their cards (js/engine/cardhouses.js and the peoples' files, tools/buildings).
// Pictures only, so what is held here is what an eye would trip over: a design that is missing in one age,
// a shape without its painting, a building that stands beside its plot, a shadow that costs as much as the
// building, a lamp in an age without glass, and a collapse that loses pieces.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const index = read('index.html'), at = n => index.indexOf('js/engine/' + n + '.js?');
// A new people adds its file here, its wonder and its fires below.
const CARDS = ['housesheets', 'cardhouses', 'cardearly', 'cardparts', 'cardromans', 'cardgreeks', 'cardegyptians', 'cardmaya', 'cardpersians', 'cardyamato', 'cardvikings'];
const FILES = ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'fx', 'figurewear', 'figurepeoples', 'figureparrot', 'figureshapes', ...CARDS];
const scope = { console, Math, performance: { now: () => 0 } }; scope.window = scope; vm.createContext(scope);
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js']) vm.runInContext(read(f), scope, { filename: f });
for (const f of FILES) vm.runInContext(read('js/engine/' + f + '.js'), scope, { filename: f });
const { CardHouse: H, CardHouseSheets: S, EngineBuildings: B, EngineMesh: M, EngineFx: X } = scope, KEYS = Object.keys(H.DESIGNS), PEOPLES = [...new Set(KEYS.map(k => k.split('/')[0]))];
const AGES = ['stone', 'neolithic', 'bronze', 'iron'], WONDER = { roman: 'colosseum', greek: 'akropolis', egyptian: 'pyramid', maya: 'el_castillo', persian: 'firetemple', yamato: 'shrine', viking: 'longhall' }, OPENS = { stone: ['house', 'town_center', 'barracks', 'tower', 'farm'], neolithic: ['archery_range', 'academy', 'stable'], bronze: ['temple'], iron: [] };
const FIRES = { 'roman/temple/iron': 2, 'greek/temple/iron': 2, 'egyptian/temple/iron': 2, 'persian/temple/iron': 1, 'persian/firetemple/iron': 4, 'viking/temple/iron': 1 };   // on no other building of the Iron Age
const lacks = (people, type) => people === 'maya' && type === 'stable';   // no horses in their land
const wonder = key => { const [p, type] = key.split('/'); return WONDER[p] === type; };
const extent = (P, k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return [lo, hi]; };

test('the page loads the sheets, the kit and the peoples after the buildings, and the sheets are there', () => {
    const order = ['mesh', 'buildings', 'figureshapes', ...CARDS].map(at);
    for (let i = 0; i < order.length; i++) assert.ok(order[i] > 0 && (!i || order[i] > order[i - 1]), 'script ' + i);
    for (const p of PEOPLES) { const b = fs.readFileSync(path.join(root, 'buildings', p + '.webp')); assert.equal(b.toString('latin1', 8, 12), 'WEBP'); assert.ok(b.length < 700e3, p + ': ' + b.length); }
    // A new picture under an old number would stay in the browser's cache.
    assert.ok(H.VERSION <= +index.match(/js\/game\.js\?v=(\d+)/)[1]);
});

// One people is drawn after its cards or it is not: a new barracks beside an old house looks like a mistake.
test('a people has every building in every age in which it can stand', () => {
    assert.deepEqual([...PEOPLES].sort(), Object.keys(WONDER).sort());
  for (const p of PEOPLES) {
    const open = []; for (const age of AGES) { open.push(...OPENS[age], ...(age === 'iron' ? [WONDER[p]] : [])); for (const type of open) assert.equal(H.has(p, type, age), !lacks(p, type), p + ' ' + type + ' ' + age); }
    assert.equal(KEYS.filter(k => k.startsWith(p + '/')).length, 5 + 8 + 9 + 10 - (lacks(p, 'stable') ? 3 : 0), p);
    for (const age of AGES) for (const type of ['trebuchet', 'trebuchet_advanced']) assert.ok(!H.has(p, type, age), 'the trebuchets keep their models');
  }
});

test('no part of a sheet lies on another, and every part lies on it', () => {
    for (const p of PEOPLES) { const { W, H: h, at } = S[p], all = Object.entries(at);
        for (const [n, [x, y, w, t]] of all) assert.ok(x >= 0 && y >= 0 && w > 0 && t > 0 && x + w <= W && y + t <= h, p + ' ' + n);
        for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) { const [a, [x, y, w, t]] = all[i], [b, [u, v, s, q]] = all[j]; assert.ok(x >= u + s || u >= x + w || y >= v + q || v >= y + t, a + ' lies on ' + b); } }
});

// Build 1581 (asp67: "Did the towers shrink in height?"): drawn after the cards, a tower of the Iron Age had lost a quarter of its
// height while the barracks grew, and stood lower than they did. And no soldier at its foot may stand in its wall.
test('a tower looks out over the barracks of its age, and its walls end before the ring that keeps units off', () => {
    const peak = key => extent(H.get(key).solid.positions, 1)[1], ring = +read('js/game.js').match(/UNIT_BUILDING_CLEARANCE\(\) \{ return ([\d.]+)/)[1], scale = +read('js/engine/gamerenderer.js').match(/BSCALE = ([\d.]+)/)[1];
    for (const p of PEOPLES) for (const age of AGES) {
        const tower = peak(p + '/tower/' + age), least = { stone: 6.2, neolithic: 5.3, bronze: 7.3, iron: 9 }[age]; assert.ok(tower > least && tower < least * 1.2, p + ' ' + age + ': ' + tower);
        if (age === 'iron') assert.ok(tower > peak(p + '/barracks/iron') * 1.15, p + ': ' + tower + ' beside ' + peak(p + '/barracks/iron'));
        const P = H.get(p + '/tower/' + age).solid.positions; let far = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 1] * scale < 2) far = Math.max(far, Math.hypot(P[i], P[i + 2]) * scale); assert.ok(far < ring - .5, p + ' ' + age + ' reaches ' + far);
    }
});

// The rules let every tower shoot from one height, 4.6, which is inside the roof of most towers of stone.
test('the arrows of a tower leave through its open gallery', () => {
    let through = 0, all = 0; const B = .78, G = Math.PI / 6;
    for (const p of PEOPLES) for (const age of AGES) {
        const g = H.gallery(p, 'tower', age), { positions: P, indices: I } = H.get(p + '/tower/' + age).solid, T = []; assert.ok(g && g[0] > 4 && g[1] > 1.5, p + ' ' + age);
        for (let i = 0; i < I.length; i += 3) { const t = [0, 1, 2].map(k => [0, 1, 2].map(c => P[I[i + k] * 3 + c] * B)); if (Math.max(t[0][1], t[1][1], t[2][1]) > 3) T.push(t); }
        const hit = (a, d) => T.some(([q, r, s]) => { const e = r.map((v, i) => v - q[i]), f = s.map((v, i) => v - q[i]), x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], h = x(d, f), k = dot(e, h); if (Math.abs(k) < 1e-9) return false; const w = a.map((v, i) => v - q[i]), u = dot(w, h) / k, c = x(w, e), v = dot(d, c) / k, z = dot(f, c) / k; return u >= 0 && v >= 0 && u + v <= 1 && z > 0 && z <= 1; });
        for (let i = 0; i < 12; i++) { const a = (i + .3) * G, D = 12, lead = Math.min(.4 * D, g[1] * B / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)))), at = k => { const r = lead + (D - lead) * k; return [Math.cos(a) * r, g[0] * B * (1 - k) + k + 4 * k * (1 - k) * 1.8, Math.sin(a) * r]; };
            all++; for (let j = 0; j < 6; j++) { const q = at(j / 18), r = at((j + 1) / 18); if (hit(q, r.map((v, c) => v - q[c]))) { through++; break; } } }
    }
    assert.ok(through <= all * .02, through + ' of ' + all); assert.equal(H.gallery('roman', 'house', 'iron'), null); assert.equal(H.gallery('nobody', 'tower', 'iron'), null);
});

test('every design is a sound shape, on its plot, and its shadow is a plain one', () => {
    for (const key of KEYS) {
        const m = H.get(key), s = H.shade(key), type = key.split('/')[1];
        for (const [what, g] of [['solid', m.solid], ['glass', m.glass], ['shadow', s]]) {
            const n = g.positions.length / 3; assert.equal(g.normals.length, n * 3); assert.equal(g.uvs.length, n * 2); assert.equal(g.indices.length % 3, 0); assert.ok(n < 65536, key);
            assert.ok(g.positions.every(Number.isFinite) && g.normals.every(Number.isFinite) && g.uvs.every(v => v >= -1e-6 && v <= 1 + 1e-6), key + ' ' + what + ': a number that is none, or off the sheet');
            assert.ok(g.indices.every(i => i >= 0 && i < n), key + ' ' + what);
        }
        const tris = m.solid.indices.length / 3, P = m.solid.positions; assert.ok(tris > 500 && tris < (wonder(key) ? 7200 : 6600), key + ': ' + tris + ' triangles');
        assert.ok(s.indices.length / 3 < Math.max(650, tris * .46), key + ': a shadow of ' + s.indices.length / 3 + ' for ' + tris);
        const [x0, x1] = extent(P, 0), [y0, y1] = extent(P, 1), [z0, z1] = extent(P, 2); assert.ok(y0 > -1.2 && y0 < .3, key + ' stands on the ground: ' + y0); assert.ok(y1 > .6 && y1 < 16, key + ': ' + y1);
        // The shadow has the building's own outline, or it would fall beside it.
        const T = [0, 1, 2].map(k => extent(s.positions, k)); if (type !== 'farm') { assert.ok(T[0][0] > x0 - .5 && T[0][1] < x1 + .5 && T[2][0] > z0 - .5 && T[2][1] < z1 + .5 && T[1][1] < y1 + .5 && T[1][1] > y1 * .6, key + ': the shadow is another shape'); }
    }
});

// Where a painting did not go evenly round a curve, the colours of its neighbour on the sheet showed: a stripe of tiles in the hay.
test('no triangle reaches from one painting into the next', () => {
    for (const key of [...KEYS, ...Object.keys(H.PROPS)]) {
        const { W, H: h, at } = S[key.split('/')[0]], parts = Object.entries(at), { uvs: U, indices: I } = H.get(key).solid;
        for (let i = 0; i < I.length; i += 3) { const q = [0, 1, 2].map(k => [U[2 * I[i + k]] * W, U[2 * I[i + k] + 1] * h]), m = [0, 1].map(k => (q[0][k] + q[1][k] + q[2][k]) / 3), home = parts.find(([, r]) => m[0] >= r[0] && m[0] <= r[0] + r[2] && m[1] >= r[1] && m[1] <= r[1] + r[3]);
            assert.ok(home, key + ': a triangle beside every painting'); const [name, r] = home; for (const p of q) assert.ok(p[0] > r[0] - 1.01 && p[0] < r[0] + r[2] + 1.01 && p[1] > r[1] - 1.01 && p[1] < r[1] + r[3] + 1.01, key + ': over the edge of ' + name); }
    }
});

// A horse cut out of the card looked like one, and stood in the middle of the dark (asp67, 29 December 2026): it is the riders' own now.
test('the horses in the stables are solid, the riders\' own, and look out over the half door', () => {
    const count = (key, part) => { const { W, H: h, at } = S[key.split('/')[0]], r = at[part], { positions: P, uvs: U } = H.get(key).solid, out = []; for (let i = 0; i < U.length / 2; i++) { const x = U[2 * i] * W, y = U[2 * i + 1] * h; if (x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]) out.push(P.slice(3 * i, 3 * i + 3)); } return out; };
    for (const [key, coats] of PEOPLES.filter(p => !lacks(p, 'stable')).flatMap(p => [[p + '/stable/neolithic', ['']], [p + '/stable/iron', ['', ...(S[p].at['horse.muzzle.palomino'] ? ['.palomino'] : [])]]])) for (const coat of coats) {
        const head = count(key, 'horse.muzzle' + coat), neck = count(key, 'horse.neck' + coat); assert.ok(head.length > 100 && neck.length > 20, key + coat);
        const X = head.map(p => p[0]).sort((a, b) => a - b), gap = X.findIndex((x, i) => i && x - X[i - 1] > .3), one = gap < 0 ? head : head.filter(p => p[0] < X[gap]);   // the first of two of one coat
        const size = k => { const v = one.map(p => p[k]); return Math.max(...v) - Math.min(...v); }; assert.ok(size(2) > size(0) * .8, key + coat + ': a head is as deep as it is wide');
        const front = Math.max(...head.map(p => p[2])), back = Math.min(...count(key, 'horse.trunk' + coat).map(p => p[2])), wall = Math.min(...count(key, 'stall').map(p => p[2])); assert.ok(front - back > size(2) * 1.5, key + coat + ': a body behind it'); assert.ok(wall < back + .75, key + coat + ': room for it in the stall');
    }
});

// By day the arches were flat black holes, and those round the sand were painted on a wall they did not fit (asp67, 29 December 2026).
test('behind every arch of the colosseum lies a passage, and the wall round the sand has arches of its own', () => {
    const { W, H: h, at } = S.roman, r = at.vault, { positions: P, uvs: U, indices: I } = H.get('roman/colosseum/iron').glass, k = 2.6 / 55; assert.ok(U.length > 0);
    for (let i = 0; i < U.length; i += 2) assert.ok(U[i] * W >= r[0] && U[i] * W <= r[0] + r[2] && U[i + 1] * h >= r[1] && U[i + 1] * h <= r[1] + r[3], 'a pane without its passage');
    const seen = new Set(), inner = new Set(); for (let i = 0; i < I.length; i += 3) { const c = [0, 1, 2].map(a => (P[3 * I[i] + a] + P[3 * I[i + 1] + a] + P[3 * I[i + 2] + a]) / 3), way = Math.round(Math.atan2(c[0], c[2]) / (Math.PI / 8)) & 15; (Math.hypot(c[0], c[2]) < 90 * k * 1.1 ? inner : seen).add(way); }
    assert.equal(inner.size, 16); assert.equal(seen.size, 16);
});

// The Egyptians' own gold turned the blue bricks olive on their golden stone: what is painted has the blue of the cards, the flag stays gold.
test('the Egyptians\' paint is the blue of their cards, and only for their own gold', () => {
    const own = 0xffd700; const [r, g, b] = [16, 8, 0].map(s => H.dye('egyptian', own) >> s & 255); assert.ok(b > 2 * r && b > 1.5 * g, 'blue');
    for (const [civ, color] of [['egyptian', 0x2979ff], ['egyptian', 0xd32f2f], ['roman', own], ['greek', own]]) assert.equal(H.dye(civ, color), color, civ);
    assert.match(read('js/civilizations.js'), /egyptian[\s\S]{0,400}color:\s*'?(0xffd700|#ffd700)/i);
});

// Painted for paper, the cards are too bright and too hard for the land: buildings and figures are softened alike, or they stand in two lights.
test('the buildings\' sheet is softened as the figures\' is', () => {
    const soft = /c\*\.65\+np\.sqrt\(c\)\*\.72\*\.35/; assert.match(read('tools/figures/bake.py'), soft); assert.match(read('tools/buildings/cut.py'), soft);
});

// The shadow shape is simpler, not another: an open rim round the court of the town center drew a line of light into its shadow.
test('the shadow falls where the building\'s own would, without slits of light', () => {
    const R = .1, N = 260, throws = (g, d, one) => { const G = new Uint8Array(N * N), P = g.positions, I = g.indices; for (let i = 0; i < I.length; i += 3) { const p = [0, 1, 2].map(k => [0, 1, 2].map(a => P[I[i + k] * 3 + a])), u = p[1].map((v, a) => v - p[0][a]), w = p[2].map((v, a) => v - p[0][a]);
        if (one && (u[1] * w[2] - u[2] * w[1]) * d[0] + u[2] * w[0] - u[0] * w[2] + (u[0] * w[1] - u[1] * w[0]) * d[1] <= 0) continue; const q = p.map(v => [(v[0] - v[1] * d[0]) / R + N / 2, (v[2] - v[1] * d[1]) / R + N / 2]), A = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]); if (Math.abs(A) < 1e-9) continue;
        const [x0, x1, y0, y1] = [0, 1].flatMap(a => [Math.max(0, Math.floor(Math.min(...q.map(v => v[a])))), Math.min(N - 1, Math.ceil(Math.max(...q.map(v => v[a]))))]), e = (a, b, x, y) => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / A;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!G[y * N + x] && e(q[0], q[1], x + .5, y + .5) >= -.02 && e(q[1], q[2], x + .5, y + .5) >= -.02 && e(q[2], q[0], x + .5, y + .5) >= -.02) G[y * N + x] = 1; } return G; };
    for (const key of KEYS.filter(k => !/farm/.test(k))) for (const d of [[-.55, -.35], [-1.3, .7]]) { const a = throws(H.get(key).solid, d, false), b = throws(H.shade(key), d, true); let real = 0, miss = 0, more = 0, slit = 0;
        for (let i = 4 * N; i < N * N - 4 * N; i++) { real += a[i]; if (a[i] && !b[i]) { miss++; if ((b[i - 4] && b[i + 4]) || (b[i - 4 * N] && b[i + 4 * N])) slit++; } if (b[i] && !a[i]) more++; }
        const open = /tower\/(stone|neolithic)|colosseum/.test(key); assert.ok(miss < real * (open ? .19 : .1), key + ': ' + (100 * miss / real).toFixed(0) + ' % of its shadow is missing'); assert.ok(more < real * .07, key + ': ' + (100 * more / real).toFixed(0) + ' % too much'); assert.ok(slit < real * (open ? .06 : .025), key + ': slits of light, ' + (100 * slit / real).toFixed(1) + ' %'); }
});

// What stands in the yards is painted as the buildings are, and never ahead of its age (asp67, 29 December 2026).
test('the yards hold only what is painted, sound and of its age', () => {
    for (const [key, p] of Object.entries(H.PROPS)) { const m = H.get(key).solid, n = m.positions.length / 3; assert.ok(n > 20 && m.indices.length / 3 < 900, key + ': ' + m.indices.length / 3 + ' triangles'); assert.ok(m.positions.every(Number.isFinite) && m.normals.every(Number.isFinite), key); assert.ok(m.indices.every(i => i < n), key); const [lo, hi] = extent(m.positions, 1); assert.ok(lo > (/lantern$/.test(key) ? -.4 : -.2) && hi < 4, key + ': ' + lo + ' to ' + hi); assert.ok(p.build, key); }
    const late = { stone: /jars|amphorae|stall|milestone|cart|pila|scuta|shields|bust|scrolls|altar|eagle|lantern|lampPost|pots|bench/, neolithic: /amphorae|stall|milestone|cart|pila|scuta|bust|scrolls|altar|eagle|lantern|lampPost/, bronze: /scuta|dial$/, iron: /roman\/\+shields/ };
    for (const p of PEOPLES) for (const age of AGES) for (const type of ['house', 'town_center', 'barracks', 'archery_range', 'stable', 'academy', 'temple', 'tower', 'farm'].filter(t => !lacks(p, t))) for (let v = 0; v < (B.YARD_VARIANTS?.[type] || 3); v++) { const parts = B.settlement(type, p, { ex: 4, ez: 4 }, v, age).parts.filter(p => p.kind === 'cardHouse');
        for (const { args: [name] } of parts) { assert.ok(name.startsWith(p + '/') && H.PROPS[name], p + ' ' + type + ' ' + age + ': ' + name); assert.ok(!late[age].test(name), type + ' ' + age + ' has ' + name); } }
});

test('the game draws them: one batch for the building, one for its panes, the seat on it, and today\'s size', () => {
    for (const key of KEYS) {
        const [civ, type, age] = key.split('/'), parts = B.parts(type, { age, civ }), body = parts.filter(p => p.kind === 'cardHouse'), panes = parts.filter(p => p.kind === 'cardGlass');
        assert.equal(body.length, 1, key); assert.ok(panes.length <= 1, key); assert.equal(body[0].tex, 'house:' + civ); assert.equal(body[0].team, true); assert.equal(body[0].cast.kind, 'cardShade');
        assert.ok(panes.every(p => p.cast === false && (p.pane === 'hall' || (p.pane === 'glass' && !wonder(key)))), key + ': a pane throws no shadow');
        // A hall's light takes its brightness from the painting, so a pane of it lies on one.
        if (panes[0]?.pane === 'hall') { const { uvs: U } = H.get(key).glass, { W, H: h, at } = S[civ]; for (let i = 0; i < U.length; i += 2) assert.ok(Object.values(at).some(r => U[i] * W >= r[0] && U[i] * W <= r[0] + r[2] && U[i + 1] * h >= r[1] && U[i + 1] * h <= r[1] + r[3]), key + ': a pane beside every painting'); }
        assert.equal(M.cardHouse(key), H.get(key).solid);
    }
    // A people without cards, and an age or a kind without a design, keep their models.
    for (const [type, civ] of [['trebuchet', 'roman'], ['trebuchet', 'greek'], ['trebuchet', 'viking'], ['house', 'nobody']]) assert.ok(B.parts(type, { age: 'iron', civ }).every(p => p.kind !== 'cardHouse'), civ + ' ' + type);
});

test('lamps hang where there is iron and glass for them: from the end of the Bronze Age on, before the wall', () => {
    for (const key of KEYS) { const [, type, age] = key.split('/'), l = Object.values(H.get(key).lamps); if (l.length) assert.ok(H.get(key).lamps[-1], key + ': its one lamp hangs where the game does not light it');
        if (age === 'stone' || age === 'neolithic') assert.equal(l.length, 0, key); else if (type !== 'farm' && !wonder(key)) assert.ok(l.length >= 1 && l.length <= 2, key + ': ' + l.length);
        // A wonder's lamps stand on posts of their own before it, so it only says that it wants them.
        if (!wonder(key)) for (const p of l) assert.ok([p.x, p.y, p.z].every(Number.isFinite) && p.y > .4 && p.y < 6, key); }
});

// The plain shape casts the shadow. Where it stands over the real one, it shades what the sun should reach: coarse steps over fine
// ones made the seats of the Colosseum and the stairs of the pyramids grey (29 December 2026). A field's leaves are shaded on purpose.
test('no plain shape stands between the sun and its own building', () => {
    const R = .1, N = 210, heights = (g, d, lit) => { const G = new Float32Array(N * N).fill(-1e9), P = g.positions, I = g.indices, l = Math.hypot(d[0], 1, d[1]); for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => P[I[i + k] * 3 + j])), u = b.map((v, j) => v - a[j]), w = c.map((v, j) => v - a[j]); if (lit && (u[1] * w[2] - u[2] * w[1]) * d[0] + u[2] * w[0] - u[0] * w[2] + (u[0] * w[1] - u[1] * w[0]) * d[1] <= 0) continue;
        const q = [a, b, c].map(v => [(v[0] - v[1] * d[0]) / R + N / 2, (v[2] - v[1] * d[1]) / R + N / 2, v[1] * l]), A = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]); if (Math.abs(A) < 1e-9) continue;
        const span = k => [Math.max(0, Math.floor(Math.min(q[0][k], q[1][k], q[2][k]))), Math.min(N - 1, Math.ceil(Math.max(q[0][k], q[1][k], q[2][k])))], [x0, x1] = span(0), [y0, y1] = span(1), e = (m, n, x, y) => ((n[0] - m[0]) * (y + .5 - m[1]) - (n[1] - m[1]) * (x + .5 - m[0])) / A;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const s = e(q[1], q[2], x, y), t = e(q[2], q[0], x, y), r = e(q[0], q[1], x, y); if (s >= 0 && t >= 0 && r >= 0) G[y * N + x] = Math.max(G[y * N + x], s * q[0][2] + t * q[1][2] + r * q[2][2]); } } return G; };
    for (const key of KEYS.filter(k => !/farm/.test(k))) for (const d of [[-.9, .5], [1.2, .3]]) { const a = heights(H.get(key).solid, d), b = heights(H.shade(key), d, true); let all = 0, over = 0; for (let i = 0; i < N * N; i++) if (a[i] > -1e8) { all++; if (b[i] > a[i] + .16) over++; } assert.ok(over < all * .09, key + ': ' + (100 * over / all).toFixed(1) + ' % shaded by its own plain shape'); }
});

// The flames on the temples were painted, one before the door and one on the roof (asp67, 29 December 2026): they burn now.
test('the temples\' fires are the game\'s own, each on coals in its bowl, and the shadow has none', () => {
    for (const key of KEYS.filter(k => k.endsWith('/iron'))) assert.equal(H.get(key).fires.length, FIRES[key] || 0, key);
    for (const key of KEYS) { const { fires, solid: { positions: P } } = H.get(key), body = B.parts(key.split('/')[1], { age: key.split('/')[2], civ: key.split('/')[0] }).find(p => p.kind === 'cardHouse'); assert.equal(body.fires, fires, key); if (!/temple/.test(key)) assert.equal(fires.length, 0, key);
        for (const [x, y, z, size] of fires) { assert.ok(size > .5 && size < (wonder(key) ? 6 : 2), key); let bed = 0; for (let i = 0; i < P.length; i += 3) if (Math.hypot(P[i] - x, P[i + 2] - z) < .45 && Math.abs(P[i + 1] - y) < .3) bed++; assert.ok(bed > 20, key + ': a fire in the air'); assert.ok(y > .5 && y <= extent(P, 1)[1] + .1, key); } }
    for (const p of PEOPLES) { const { W, H: h, at } = S[p], r = at.flame; if (!r) continue; for (const key of KEYS.filter(k => k.startsWith(p + '/'))) { const U = H.get(key).solid.uvs; for (let i = 0; i < U.length; i += 2) { const x = U[i] * W, y = U[i + 1] * h; assert.ok(!(x > r[0] && x < r[0] + r[2] && y > r[1] && y < r[1] + r[3]), key + ': a painted flame'); } } }
});

test('a building of tiles and stones comes apart along them, and nothing of it is lost', () => {
    const area = t => { let a = 0; for (let i = 0; i < t.length; i += 24) { const u = [0, 1, 2].map(k => t[i + 8 + k] - t[i + k]), v = [0, 1, 2].map(k => t[i + 16 + k] - t[i + k]); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };
    const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const key of ['roman/house/stone', 'roman/barracks/bronze', 'roman/town_center/iron', 'roman/colosseum/iron', 'greek/academy/neolithic', 'greek/town_center/bronze', 'greek/akropolis/iron', 'egyptian/house/neolithic', 'egyptian/temple/bronze', 'egyptian/pyramid/iron', 'maya/academy/neolithic', 'maya/barracks/bronze', 'maya/el_castillo/iron', 'persian/house/stone', 'persian/town_center/bronze', 'persian/firetemple/iron', 'yamato/academy/neolithic', 'yamato/town_center/bronze', 'yamato/shrine/iron', 'viking/house/neolithic', 'viking/barracks/bronze', 'viking/longhall/iron']) {
        const tris = X.looseTriangles(M.cardHouse(key), ONE), lumps = X.crumble(tris, 7); assert.ok(lumps.length >= 12 && lumps.length <= X.CRUMBLE.most, key + ': ' + lumps.length);
        assert.equal(lumps.reduce((n, l) => n + l.length, 0), tris.length); assert.ok(Math.abs(lumps.reduce((n, l) => n + area(l), 0) - area(tris)) < 1e-6 * area(tris) + 1e-6);
        const [civ, type, age] = key.split('/'), run = seed => X.collapse(B.parts(type, { age, civ }), seed, (kind, args) => M[kind](...args)), a = run(9), b = run(9);
        assert.ok(a.length > 10 && a.length <= X.BREAK_MAX_PIECES); assert.ok(a.every(p => p.p.kind !== 'cardGlass' && [...p.c, p.delay, p.dur, p.rest].every(Number.isFinite)));
        assert.deepEqual(a.map(p => p.c), b.map(p => p.c), 'a replay breaks it the same way');
    }
});
