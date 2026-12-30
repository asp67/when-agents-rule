// The units drawn after their cards (js/engine/figures.js, figureshapes.js, figurewear.js, figuresheets.js).
// Pictures only, so what is held here is what an eye would trip over: a hole in a shape, a piece
// without its painting, a bone nobody moves, and the walk. At the game's double speed the first
// walk took seven steps a second and threw the head about; the second took not quite four, and slid
// (asp67: "a bunch of moonwalking figures"). The measure of the third is below.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');

const index = read('index.html'), at = n => index.indexOf('js/engine/' + n + '.js?');
const scope = { console, Math, performance: { now: () => 0 } }; scope.window = scope; vm.createContext(scope);
for (const f of ['math3d', 'mesh', 'units', 'figurewear', 'figurepeoples', 'figureparrot', 'figureshapes', 'figuresheets', 'figures']) { vm.runInContext(read('js/engine/' + f + '.js'), scope, { filename: f }); Object.assign(scope, scope.window); }
const { CardFigure: F, EngineFigures: E, EngineUnits: U } = scope, KEYS = Object.keys(F.WHO), FINE = [1, .5, .34];
const finite = a => a.every(Number.isFinite), foot = KEYS.filter(k => !F.WHO[k].mount), mounted = KEYS.filter(k => F.WHO[k].mount);

test('the page loads the shapes, the sheet and the figures in that order, after the units', () => {
    assert.ok(at('units') > 0 && at('units') < at('figurewear') && at('figurewear') < at('figurepeoples') && at('figurepeoples') < at('figureshapes') && at('figureshapes') < at('figuresheets') && at('figuresheets') < at('figures') && at('figures') < at('gamerenderer'));
});

// A people is drawn after its cards or it is not: a mix of two styles in one army looks like a mistake.
const PEOPLES = ['roman', 'egyptian', 'greek', 'persian', 'viking', 'maya', 'yamato'], sheetOf = key => F.SHEETS[key.split('/')[0]];
test('every unit of the seven peoples has a figure, but the trebuchet', () => {
    const rules = {}; vm.createContext(rules);
    vm.runInContext(['units', 'civilizations', 'buildings'].map(f => read('js/' + f + '.js')).join('\n') + '\n;this.trained = civ => [...new Set(Object.values(BUILDING_DEFS).filter(b => !BUILDING_TRAIN_TIERS[b.id]).flatMap(b => b.trainOptions || []).concat(Object.keys(BUILDING_TRAIN_TIERS).flatMap(b => ["stone", "neolithic", "bronze", "iron"].flatMap(age => getTrainOptionsForBuilding(b, age, civ)))))];', rules);
    const have = civ => KEYS.filter(k => k.startsWith(civ + '/')).map(k => k.split('/')[1]).sort();
    for (const civ of PEOPLES) assert.deepEqual(have(civ), Array.from(rules.trained(civ)).filter(u => u !== 'trebuchet').sort(), civ);
    assert.deepEqual([...new Set(KEYS.map(k => k.split('/')[0]))].sort(), PEOPLES.slice().sort()); assert.deepEqual([...new Set(mounted.map(k => k.split('/')[1]))].sort(), ['cavalry', 'equites', 'heavy_cavalry', 'horse_carriage', 'scout_cavalry']); assert.ok(!mounted.some(k => k.startsWith('maya/')), 'the Maya have no horses');
    assert.equal(E.of('roman', 'legionary'), 'roman/legionary');
    for (const [civ, unit] of [['roman', 'trebuchet'], ['egyptian', 'trebuchet'], ['egyptian', 'legionary'], ['greek', 'trebuchet'], ['maya', 'cavalry'], ['viking', 'legionary']]) assert.equal(E.of(civ, unit), null, civ + ' ' + unit);
});

test('every piece has its place on the sheet, no hole in its shape, and fewer triangles further away', () => {
    for (const p of PEOPLES) {
        const { W, H, rects } = F.SHEETS[p], all = Object.entries(rects);
        for (const [n, [x, y, w, h]] of all) assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= W && y + h <= H, p + ' ' + n);
        for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) { const [a, [x, y, w, h]] = all[i], [b, [u, v, s, t]] = all[j]; assert.ok(x >= u + s || u >= x + w || y >= v + t || v >= y + h, a + ' lies on ' + b); }
    }
    for (const key of KEYS) {
        const { rects } = sheetOf(key); let before = Infinity;
        for (const q of FINE) {
            let tris = 0;
            for (const g of F.build(q, key)) {
                assert.ok(rects[g.chart || g.name], key + ': ' + (g.chart || g.name) + ' is not on the sheet');
                assert.ok(finite(g.P.flat()) && finite(g.NN.flat()) && finite(g.T.flat()), key + ' ' + g.name + ' at ' + q);
                assert.ok(g.I.flat().every(i => i >= 0 && i < g.P.length), key + ' ' + g.name);
                tris += g.I.length;
            }
            assert.ok(tris < before && tris < (F.WHO[key].mount ? 12000 : 10000), key + ' at ' + q + ': ' + tris); before = tris;
        }
    }
});

test('the painting is there, as large as the sheet says, and light enough to fetch', () => {
    for (const p of PEOPLES) {
        const b = fs.readFileSync(path.join(root, 'units/' + p + '.webp')); assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP');
        assert.ok(b.length > 2e5 && b.length < 1.3e6, p + ': ' + b.length + ' bytes');
        const x = b.indexOf('VP8X'); assert.ok(x > 0, 'with an alpha channel');
        assert.deepEqual([1 + b.readUIntLE(x + 12, 3), 1 + b.readUIntLE(x + 15, 3)], [F.SHEETS[p].W, F.SHEETS[p].H]);
    }
    assert.match(read('serve.cjs'), /'\.webp': 'image\/webp'/);
});

// A pose moves every bone its figure hangs on, and none of it is ever not a number.
const MOVES = [['idle', {}], ['walk', { stepWeight: 1, gait: 0, going: 6 }], ['walk', { stepWeight: 1, gait: 2, going: 12 }], ['walk', { stepWeight: 1, gait: 2, going: 12, charge: 1 }],
    ...[0, .14, .4, .82, .995].map(strike => ['attack', { strike, ready: 1, stepWeight: 0 }])];
const pose = (key, anim, t, o) => U.pose(F.WHO[key].mount ? 'cavalry' : 'swordsman', anim, t, .3, { figure: key, stepWeight: 0, gait: 0, charge: 0, strike: null, ready: 0, beat: 0, horsePhase: 0, going: 0, ...o });
test('every bone of a figure is moved, in every pose', () => {
    for (const key of KEYS) {
        const bones = new Set(scope.EngineMesh.cardFigure(key, 1).names.filter(Boolean)); assert.ok(bones.size >= 7, key + ': ' + [...bones]);
        for (const [anim, o] of MOVES) for (const t of [0, .37, 1.9]) {
            const m = pose(key, anim, t, o).mats;
            for (const b of bones) assert.ok(m[b], key + ' ' + anim + ': nothing moves ' + b);
            for (const [b, v] of Object.entries(m)) assert.ok(finite([...v]), key + ' ' + anim + ' ' + JSON.stringify(o) + ': ' + b);
        }
    }
});

// What the first walk got wrong at double speed: seven steps a second, a head thrown up and down
// at 273 pixels of the card a second. A man covers 6 units a second at 1x and 12 at 2x: there he
// runs, in the other units' own steps.
test('at double speed a figure runs as the other units do, and a rider\'s head sails along', () => {
    const track = (key, v, gait) => {       // two seconds of the head's height and side, in the card's pixels
        const mount = F.WHO[key].mount, out = [], up = F.seatOf(F.WHO[key])[0], S = F.S * E.size(key);
        for (let i = 0; i < 240; i++) {
            const s = i / 120, r = pose(key, 'walk', s, { stepWeight: 1, gait, going: v, beat: v * s * 2 * Math.PI / E.stride(v), horsePhase: v * s / E.pony(gait, v)[1] }), m = r.mats.head, y = 230 + up;
            out.push([(m[4] * y * S + m[12]) / S, (m[5] * y * S + m[13] + r.bob) / S]);
        }
        const fast = j => Math.max(...out.slice(1).map((p, i) => Math.abs(p[j] - out[i][j]) * 120)), span = j => Math.max(...out.map(p => p[j])) - Math.min(...out.map(p => p[j]));
        return { side: fast(0), up: fast(1), rise: span(1) };
    };
    assert.ok(2 * 6 / E.stride(6) < 4.5, 'no scurrying at 1x');
    for (const v of [10, 12, 15]) for (const g of [1, 2]) assert.ok(Math.abs(E.stride(v) / U.footStride(g, v) - 1) < .06, v + ': ' + E.stride(v) + ' for ' + U.footStride(g, v));
    for (const [gait, v] of [[2, 12.6], [3, 25.2]]) assert.ok(v / E.pony(gait, v)[1] < 3, v + ': ' + v / E.pony(gait, v)[1] + ' strides a second');
    for (const key of mounted) { const h = track(key, 25.2, 3), say = key + ' ' + JSON.stringify(h); assert.ok(h.up < 90 && h.side < 90 && h.rise < 12, say); }
    for (const key of foot) { const h = track(key, 12, 2); assert.ok(h.side < 90, key + ' ' + JSON.stringify(h)); }
});

// The old heads were fast to the trunk. The first figures' heads made good half of what a run does to it,
// and looked like a chicken's (asp67, 29 December 2026).
test('at a run the head goes up and down with the man, as the old models\' did, and nods as he lands', () => {
    const run = (y, key, v, gait) => { const up = [], nod = []; for (let i = 0; i < 64; i++) { const p = U.pose('infantry', 'walk', 1, .3, { stepWeight: 1, gait, going: v, beat: i / 32 * Math.PI, stride: 0, strike: null, charge: 0, ...(key ? { figure: key, ready: 0 } : { lean: .14 }) }), m = p.mats.head || p.mats.body; up.push(m[5] * y + m[13] + p.bob); nod.push(Math.atan2(m[9], m[10]) * 57.3); } const wave = a => Math.max(...a) - Math.min(...a); return { rise: wave(up), nod: wave(nod), low: up.indexOf(Math.min(...up)) % 32, down: nod.indexOf(Math.min(...nod)) % 32 }; };
    for (const [v, gait] of [[12, 2], [17, 2]]) { const old = run(1.45, null, v, gait);
        for (const key of foot) { const h = run(1.35, key, v, gait), share = h.rise / old.rise; assert.ok(share > .75 && share < 1.25, key + ': ' + share.toFixed(2) + ' of the old'); assert.ok(h.nod > 2 && h.nod < 5, key + ' nods ' + h.nod.toFixed(1)); } }
});

// "The heads are always moving left to right even when they fight, which gives them an absent appearance."
test('in a fight every face stays on the enemy, on the march on the way, at work on the work; who stands about looks round now and then', () => {
    const faces = (key, anim, o) => { const out = []; for (let i = 0; i < 1200; i++) { const t = i / 20, m = pose(key, anim, t, typeof o === 'function' ? o(t) : o).mats.head; out.push(Math.atan2(m[8], m[10]) * 57.3); } return out; }, wave = a => Math.max(...a) - Math.min(...a);
    for (const key of KEYS) { const { held, mount } = F.WHO[key], shoots = held.startsWith('bow') || held === 'crossbow';
        const war = faces(key, held.startsWith('staff') ? 'channel' : shoots ? 'shoot' : 'attack', t => ({ stepWeight: 0, ready: 1, mood: 1, strike: t / 1.5 })); assert.ok(war.every(a => Math.abs(a) < 1), key + ' looks away in a fight: ' + Math.max(...war.map(Math.abs)).toFixed(1));
        const way = faces(key, 'walk', t => ({ stepWeight: 1, gait: 0, going: 6, beat: t * 6, horsePhase: t, ready: 0, mood: 0 })); assert.ok(wave(way) < 3, key + ' looks about on the march: ' + wave(way).toFixed(1));
        const idle = faces(key, 'idle', { stepWeight: 0, ready: 0, mood: 0 }), mid = idle.slice().sort((a, b) => a - b)[600], away = idle.filter(a => Math.abs(a - mid) > 2).length / idle.length; assert.ok(wave(idle) > 12 && away > .05 && away < .25, key + ' looks round ' + (away * 100).toFixed(0) + ' % of his time');
        const grim = faces(key, 'idle', { stepWeight: 0, ready: 0, mood: 1 }); assert.ok(wave(grim) < .5, key + ' looks away between two enemies');
        if (held === 'axe' && !mount) for (const anim of ['harvest', 'farm']) assert.ok(wave(faces(key, anim, t => ({ stepWeight: 0, ready: 0, mood: 0, work: t }))) < 9, key + ' looks away from his work'); }
});

// Where a point of the shape stands in a pose, in the card's pixels.
const placed = (m, p, r, S = F.S) => [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + (m[12 + i] + (i === 1 ? r.bob || 0 : 0)) / S);

// What the second got wrong: one foot was always on the ground, and as legs this short cannot take
// long steps, it slid. A runner is in the air between his steps, and draws his heel up behind. At 1x
// the second's walk was left as it was, and slid all of the way (asp67, 30 December 2026).
test('he leaves the ground between his steps and the heel comes up behind; only a slow man always has a foot down', () => {
    for (const key of ['roman/legionary', 'egyptian/militia', 'roman/worker']) for (const [gait, going, air, heel] of [[0, 1.5, [0, 0], [14, 45]], [0, 6, [.3, .7], [30, 55]], [1, 12, [.3, .75], [45, 75]], [2, 12, [.3, .75], [60, 90]]]) {
        const Y = { L: [], R: [] }, Z = { L: [], R: [] }, heels = [], n = 120;
        for (let i = 0; i < n; i++) { const r = pose(key, 'walk', 0, { stepWeight: 1, gait, going, beat: i / n * 2 * Math.PI }); for (const [k, x] of [['L', 1], ['R', -1]]) { const p = [-34, 34].map(z => placed(r.mats['foot' + k], [41 * x, 2, z], r, F.S * E.TALL)); Y[k].push(Math.min(p[0][1], p[1][1])); heels.push(p[0][1]); Z[k].push(placed(r.mats['foot' + k], [41 * x, 20, 0], r, F.S * E.TALL)); } }
        const low = Math.min(...Y.L, ...Y.R), up = Math.max(...heels) - low, flight = Y.L.filter((y, i) => y > low + 2 && Y.R[i] > low + 2).length / n, say = key + ' gait ' + gait + ': ';
        assert.ok(low > -4, say + 'a boot ' + low.toFixed(1) + ' in the ground'); assert.ok(flight >= air[0] && flight <= air[1], say + 'in the air ' + flight.toFixed(2)); assert.ok(up > heel[0] && up < heel[1], say + 'a heel comes up ' + up.toFixed(0));
        const top = Z.L.reduce((a, p) => p[1] > a[1] ? p : a); if (gait) assert.ok(top[2] < 0, say + 'it is highest behind him, at ' + top[2].toFixed(0));
        const far = Math.max(...Z.L.map(p => Math.abs(p[2]))); assert.ok(far < 62, say + 'and no foot comes out from under him: ' + far.toFixed(0));
    }
});

// How far what stands slides: the ground passes under him at v, and the lowest point of a boot has to go
// back as fast. The share of the way that the boots on the ground, both together, were pushed over it.
test('a boot that is down stands on its spot, at every speed of the game', () => {
    for (const key of ['roman/legionary', 'greek/priest', 'yamato/worker']) for (const [gait, v] of [[0, 1.5], [0, 3], [0, 6], [0, 7.5], [1, 9], [1, 12], [2, 12], [2, 18]]) {
        const n = 240, S = F.S * E.TALL, way = E.stride(v) / S, B = { L: [], R: [] }; let low = 9, slid = 0, down = 0;
        for (let i = 0; i <= n; i++) { const r = pose(key, 'walk', 0, { stepWeight: 1, gait, going: v, beat: i / n * 2 * Math.PI }); for (const [k, x] of [['L', 1], ['R', -1]]) { const p = [-34, 0, 34].map(z => placed(r.mats['foot' + k], [41 * x, 2, z], r, S)); B[k].push(p); low = Math.min(low, ...p.map(q => q[1])); } }
        for (const k of ['L', 'R']) for (let i = 0; i < n; i++) { const p = B[k][i], j = p.reduce((a, q, m) => q[1] < p[a][1] ? m : a, 0); if (p[j][1] - low < 3) { down++; slid += Math.abs(way / n + B[k][i + 1][j][2] - p[j][2]); } }
        assert.ok(slid / way < .18, key + ' at ' + v + ': his boots slide ' + (100 * slid / way).toFixed(0) + ' % of the way'); assert.ok(down / n > .2, key + ' at ' + v + ': he hardly touches the ground');
    }
});

// A worker is at his tree for two seconds of the rules' time: one second at 1x, half of one at 2x.
// The first swing ran by the clock on the wall and was cut off with the axe in the air.
test('as many whole blows as fit into a trip, and the tool is down when it ends', () => {
    const W = U.WORK, G = read('js/engine/gamerenderer.js'); assert.equal(W.trip, 2000);
    assert.equal(read('js/game.js').match(/const harvestTime = 2000;/g).length, 2, 'the rules\' own time for it');
    for (const [rate, n] of [[1000, 4], [2000, 2], [4000, 1], [8000, 1], [0, 2]]) assert.equal(U.blows(rate), n, rate + ' ms a second');
    for (const q of [0, 1, 2, .9, .8]) assert.ok(U.workLift(q) < .01, 'down at ' + q); assert.ok(U.workLift(W.hit) < 1e-9, 'it lands'); assert.ok(U.workLift(.43) === 1 && U.workLift(.2) > .4);
    let up = 0, down = 0; for (let q = 0; q < 1; q += .01) { const d = U.workLift(q + .01) - U.workLift(q); if (d > .005) up++; if (d < -.02) down++; } assert.ok(up > 2 * down, 'raised slowly and brought down fast: ' + up + ', ' + down);
    // The renderer counts them on the rules' clock, and the pose and the chips go by its count.
    assert.match(G, /ue\.work \+= work\.moved\/EngineUnits\.WORK\.trip\*ue\.blows/); assert.match(G, /strike, work: still \? undefined : ue\.work,/);
    const tip = key => q => { const r = pose(key, 'harvest', 0, { work: q }); return placed(r.mats.held, [F.PIL[0], 190, F.PIL[1]], r, F.S * E.TALL)[1]; };
    for (const key of ['roman/worker', 'egyptian/worker', 'roman/worker@stone', 'roman/engineer']) { const y = tip(key); assert.ok(y(.43) - y(W.hit) > 90, key + ': ' + (y(.43) - y(W.hit)).toFixed(0)); assert.ok(Math.abs(y(0) - y(.999)) < 2, key); }
});

// Four ages, four axes and four clubs: a stone on a stick, a knapped flint, copper, iron.
test('the axe of a worker and the club of a militiaman go with their people\'s age', () => {
    assert.equal(F.OLDER.length, 6 * PEOPLES.length); assert.ok(F.OLDER.every(k => !KEYS.includes(k)), 'they are nobody\'s units');
    for (const civ of PEOPLES) for (const unit of ['worker', 'militia']) {
        const looks = ['stone', 'neolithic', 'bronze', 'iron'].map(age => { const key = E.of(civ, unit, age); return F.build(1, key).filter(g => g.bone === 'held').map(g => g.chart || g.name).sort().join(); });
        assert.equal(new Set(looks).size, 4, civ + ' ' + unit + ': ' + looks.join(' | '));
        assert.equal(E.of(civ, unit, 'iron'), civ + '/' + unit); assert.equal(E.of(civ, unit), civ + '/' + unit, 'a unit remembered in the fog tells nothing');
        // And so do their clothes (build 1541): a dyed hide, coarse cloth, and from the Bronze Age on what the card shows.
        const wears = age => F.build(1, E.of(civ, unit, age)).filter(g => !/held|sickle/.test(g.bone)), rest = age => wears(age).map(g => g.chart || g.name).join();
        assert.equal(rest('bronze'), rest('iron'), 'the man himself stays who he is'); assert.notEqual(rest('stone'), rest('neolithic')); assert.notEqual(rest('neolithic'), rest('iron'));
        for (const age of ['stone', 'neolithic']) {
            const L = wears(age), has = n => L.some(g => (g.chart || g.name) === n);
            for (const g of L) { assert.ok(!['gold', 'boss', 'buckle', 'belt'].includes(g.chart || g.name), civ + ' ' + unit + ', ' + age + ': no gilding and no buckle yet, but ' + g.name); assert.ok(!(g.shine > 0) || g.name === 'browband', g.name + ' shines'); }
            assert.ok(has(age === 'stone' ? 'pelt' : 'weave') && has('girdle') && has('medal') === false && has('cord'), civ + ' ' + unit + ', ' + age);
            for (const n of ['calm', 'fight', 'nose', 'boot']) assert.ok(L.some(g => g.name === n), 'the same man: ' + n);
        }
    }
    assert.equal(E.of('roman', 'legionary', 'bronze'), 'roman/legionary');
    assert.match(read('js/engine/gamerenderer.js'), /EngineFigures\?\.of\(options\.civ, options\.unit, options\.age\)/); assert.match(read('js/engine/units.js'), /EngineFigures\?\.of\(o\.civ, o\.unit, o\.age\)/);
});

// The first bows had their string through the arm that held them, in every pose but the shot itself.
// Counted by the triangles it goes through: the nearest corner of an arm says nothing about it.
test('a bowstring goes through no arm, and hangs free of the man until it is drawn', () => {
    const go = (M, p) => [0, 1, 2].map(i => M[i] * p[0] + M[4 + i] * p[1] + M[8 + i] * p[2] + M[12 + i]), sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cuts = (key, r) => { const m = scope.EngineMesh.cardFigure(key, 1), P = j => [0, 1, 2].map(i => m.positions[j * 3 + i]), of = n => m.names.flatMap((b, j) => b === n ? [go(r[n], P(j))] : []);
        const nock = of('nock').reduce((a, p, i, L) => a.map((x, k) => x + p[k] / L.length), [0, 0, 0]), bow = of('bow').sort((a, b) => a[1] - b[1]), hit = {};
        for (const tip of [bow[0], bow[bow.length - 1]]) { const d = sub(tip, nock); for (let i = 0; i < m.indices.length; i += 3) { const t = [0, 1, 2].map(j => m.indices[i + j]), n = m.names[t[0]]; if (!/^(armL|foreL|body|head)$/.test(n)) continue;
            const [p, q, s] = t.map(j => go(r[n], P(j))), e = sub(q, p), f = sub(s, p), h = F.cross(d, f), det = dot(e, h); if (Math.abs(det) < 1e-12) continue; const o = sub(nock, p), u = dot(o, h) / det, Q = F.cross(o, e), v = dot(d, Q) / det, w = dot(f, Q) / det; if (u >= 0 && v >= 0 && u + v <= 1 && w > .02 && w < .98) hit[n] = 1; } }
        return Object.keys(hit).join(); };
    const bows = KEYS.filter(k => /^bow/.test(F.WHO[k].held)); assert.ok(bows.length >= 14);
    for (const key of bows) {
        for (const [anim, o] of [['idle', {}], ...[0, 1, 2].flatMap(gait => [0, 1.57, 3.14, 4.71].map(beat => ['walk', { stepWeight: 1, gait, going: gait ? 12 : 6, beat }]))]) assert.equal(cuts(key, pose(key, anim, .8, o).mats), '', key + ' ' + anim + ' ' + JSON.stringify(o));
        assert.equal(cuts(key, pose(key, 'shoot', 1, { strike: .4, ready: 1 }).mats), '', key + ' aims'); for (const strike of [.1, .6, .8, .95]) assert.ok(!cuts(key, pose(key, 'shoot', 1, { strike, ready: 1 }).mats).match(/armL|foreL/), key + ' draws at ' + strike);
    }
    // and the measure does find one, where there is one: the bow moved sideways into the arm
    const r = pose('roman/archer', 'idle', .8, {}).mats; let found = false;
    for (let x = 0; x < .4 && !found; x += .02) { const m = Object.fromEntries(Object.entries(r).map(([k, v]) => { v = [...v]; if (k === 'bow' || k === 'nock') v[12] += x; return [k, v]; })); found = /armL|foreL/.test(cuts('roman/archer', m)); }
    assert.ok(found, 'the measure is blind');
});

// The first beards began under the chin, and there the collar swallowed them.
test('a beard begins under the mouth, stands before the face and hangs over the collar', () => {
    // The full beards of Greeks, Persians and Vikings are another thing: closed over the mouth, see below.
    const bearded = KEYS.filter(k => F.build(1, k).some(g => g.name === 'beard' && g.bone === 'head')); assert.ok(bearded.length >= 10, bearded.length + ' with the old beard');
    for (const key of bearded) {
        const parts = F.build(1, key), B = parts.filter(g => g.name === 'beard').flatMap(g => g.P), face = parts.find(g => g.name === 'calm').P, down = 252 - Math.max(...face.map(p => p[1])), top = Math.max(...B.map(p => p[1])) + down, low = Math.min(...B.map(p => p[1])) + down;     // a head without a helmet sits lower
        assert.ok(top > 178 && top < 184, key + ' begins at ' + top.toFixed(0) + ', and the fighting mouth ends at 181'); assert.ok(low < 150, key + ' ends at ' + low.toFixed(0));
        const chin = Math.max(...face.filter(p => Math.abs(p[0]) < 8 && p[1] + down < 182).map(p => p[2])), front = Math.max(...B.map(p => p[2])); assert.ok(front > chin + 8, key + ': ' + front.toFixed(0) + ' before a chin at ' + chin.toFixed(0));
    }
});

// The first walk had every arm a quarter of a cycle beside its foot, which looks wrong to anybody
// and nobody can say why. An arm goes forward with the foot of the other side.
test('each arm swings with the foot of the other side', () => {
    const lag = (a, b) => {                 // how far a runs behind b, in degrees, by their first harmonic
        const at = l => { let c = 0, s = 0; l.forEach((v, i) => { c += v * Math.cos(2 * Math.PI * i / l.length); s += v * Math.sin(2 * Math.PI * i / l.length); }); return Math.atan2(s, c); };
        return ((at(a) - at(b)) * 180 / Math.PI + 720) % 360;
    };
    for (const key of KEYS.filter(k => !F.WHO[k].mount && F.WHO[k].held !== 'katana')) for (const gait of [0, 2]) {      // the samurai has both hands at his hilt
        const hand = { L: [], R: [] }, foot = { L: [], R: [] };
        for (let i = 0; i < 48; i++) { const r = pose(key, 'walk', 0, { stepWeight: 1, gait, beat: i / 48 * 2 * Math.PI }); for (const [k, x] of [['L', 1], ['R', -1]]) { hand[k].push(placed(r.mats['arm' + k], [92 * x, 96, 8], r, F.S * E.TALL)[2]); foot[k].push(placed(r.mats['foot' + k], [41 * x, 10, 0], r, F.S * E.TALL)[2]); } }
        for (const k of ['L', 'R']) { const d = lag(hand[k], foot[k]); assert.ok(d > 145 && d < 215, key + ' gait ' + gait + ', ' + k + ': ' + d.toFixed(0) + ' degrees'); }
    }
});

// The pony goes as the other horses do: knees bend, hooves on the ground stay on it, none goes
// under it, and nothing comes apart at a joint.
test('a pony bends its knees, and keeps its hooves on the ground and its legs in one piece', () => {
    const L = F.LEGS, H = F.H, angle = m => Math.atan2(m[6], m[5]);
    for (const key of ['roman/equites', 'egyptian/horse_carriage']) for (const [gait, going, bend] of [[0, 3, 20], [1, 6, 45], [2, 12.6, 55], [3, 25.2, 65]]) {
        const most = { F: 0, B: 0 }; let low = 9, down = 0;
        for (let i = 0; i < 48; i++) {
            const r = pose(key, 'walk', 0, { stepWeight: 1, gait, going, horsePhase: i / 48 }), rock = m => { const c = Math.cos(r.pitch || 0), s = Math.sin(r.pitch || 0), R = U.ROCK_Y / F.S; return ([x, y, z]) => [x, R + (y - R) * c - z * s, (y - R) * s + z * c]; };
            let standing = 0;
            for (const k of ['F', 'B']) for (const side of ['L', 'R']) {
                const J = L[k], n = k + side, joint = [0, J.knee[0] * H, J.knee[1] * H], ankle = [0, L.FETLOCK * H, J.fetlock * H], at = (b, p) => placed(r.mats[b + n], p, r);
                for (const [a, b, p] of [['leg', 'shin', joint], ['shin', 'foot', ankle]]) { const u = at(a, p), v = at(b, p); assert.ok(Math.hypot(u[1] - v[1], u[2] - v[2]) < 4, 'gait ' + gait + ', ' + n + ': ' + a + ' and ' + b + ' come apart by ' + Math.hypot(u[1] - v[1], u[2] - v[2]).toFixed(1)); }
                most[k] = Math.max(most[k], Math.abs(angle(r.mats['leg' + n]) - angle(r.mats['shin' + n])) * 180 / Math.PI);
                const heel = Math.min(...[-24, 24].map(d => rock()(at('foot', [0, 0, (J.R[13][1] + d) * H]))[1])); low = Math.min(low, heel); if (heel < 3) standing++;
            }
            down = Math.max(down, standing);
        }
        assert.ok(low > -7, 'gait ' + gait + ': a hoof ' + low.toFixed(1) + ' under the ground');
        assert.ok(most.F > bend && most.B > bend * .55, 'gait ' + gait + ': knees ' + most.F.toFixed(0) + ', hocks ' + most.B.toFixed(0) + ' degrees');
        assert.ok(down >= 1, 'gait ' + gait + ': no hoof ever stands');
    }
});

// The old horses' gaits were made after pictures of real ones. The first ponies had strides of their own and kept
// each hoof down for longer than the leg could follow: it slid, and the hind legs dragged along and came forward late.
test('a pony goes as the old horses do: hoof after hoof at the same moment, as many strides, the hocks bent alike', () => {
    const fold = (m, n) => (Math.atan2(m['shin' + n][6], m['shin' + n][5]) - Math.atan2(m['leg' + n][6], m['leg' + n][5])) * 180 / Math.PI, K = E.pony(0, 1)[2];
    for (const [gait, v] of [[1, 6], [2, 12.6], [3, 25.2]]) {
        const [G, cycle] = E.pony(gait, v), old = U.horseStride(gait, v / K); assert.ok(Math.abs(cycle / K / old.cycle - 1) < 1e-9 && G.contact <= old.contact, 'gait ' + gait + ': its own strides'); assert.ok(G.contact * G.cycle < U.REACH + 1e-9, 'gait ' + gait + ': a hoof is held down for longer than the leg reaches');
        for (const n of ['BL', 'BR']) { let sum = 0, most = 0; for (let i = 0; i < 48; i++) { const o = { stepWeight: 1, gait, horsePhase: i / 48 }, a = fold(pose('roman/equites', 'walk', 0, { ...o, going: v }).mats, n), b = fold(U.pose('cavalry', 'walk', 0, .3, { ...o, going: v / K, charge: 0, strike: null, ride: { weight: 1, turn: 0, speed: v } }).mats, n); sum += Math.abs(a - b); most = Math.max(most, Math.abs(b)); } assert.ok(sum / 48 < .15 * most, 'gait ' + gait + ', ' + n + ': its hock is ' + (sum / 48).toFixed(0) + ' degrees from the old one, of ' + most.toFixed(0)); }
    }
});

test('the wheels of a chariot roll over the ground, and its cab does not rock', () => {
    const key = 'egyptian/horse_carriage', r = F.CART.R * F.H * F.S, go = stride => pose(key, 'walk', 0, { stepWeight: 1, gait: 2, going: 12.6, stride, horsePhase: stride / E.pony(2, 12.6)[1] });
    const turned = d => { const a = go(0).mats.wheels, b = go(d).mats.wheels; return Math.atan2(a[5] * b[6] - a[6] * b[5], a[5] * b[5] + a[6] * b[6]); };
    assert.ok(Math.abs(turned(.3) - .3 / r) < 1e-6, 'as far round as along: ' + turned(.3));
    for (const d of [0, .4, 1.1, 2.3]) { const { bob, pitch } = go(d); assert.ok(!bob && !pitch, 'at ' + d + ': ' + bob + ', ' + pitch); }
});

// Yellow stripes beside golden ones are no stripes: in their own colour the Egyptians' cloth is
// dyed as on their cards. Two Egyptian seats still tell each other apart by the seats' colours.
test('the cloth takes the colour of its seat, but the Egyptians in their own colour wear teal beside their gold', () => {
    const G = read('js/engine/gamerenderer.js'), rules = {}; vm.createContext(rules); vm.runInContext(read('js/civilizations.js') + ';this.C = CIVILIZATIONS;', rules);
    const gold = rules.C.egyptian.color; assert.equal(E.DYES.egyptian[0], gold, 'the colour the rules give them');
    const [r, g, b] = [16, 8, 0].map(s => E.dye('egyptian', gold) >> s & 255); assert.ok(b > 2 * r && g > 2 * r, 'teal');
    for (const [civ, color] of [['egyptian', 0x2979ff], ['egyptian', 0xffd600], ['roman', rules.C.roman.color], ['roman', gold], ['greek', gold]]) assert.equal(E.dye(civ, color), color, civ);
    assert.match(G, /cloth = figure \? this\._tintOf\(EngineFigures\.dye\(/); assert.match(G, /badgePaint\?this\._flagTexture\(unit\.seat,tint,true\)/, 'the badge keeps the seat its colour');
});

// An army that wears one face is eerie. Each man has one of three, always the same, and all of them
// the same grim one in a fight. Nothing of it happens in one picture.
test('three friendly faces, one to a man, and one for a fight', () => {
    for (const key of KEYS) {
        const seen = new Map(), { W, H, rects } = sheetOf(key), bare = F.build(1, key).find(g => /^calm/.test(g.chart)).chart.slice(4);
        for (let i = 0; i < 60; i++) { const f = E.face(key, i * 1.37 % 6.28); seen.set(f, (seen.get(f) || 0) + 1); }        // the phases the game hands out
        assert.equal(seen.size, 3, key); for (const n of seen.values()) assert.ok(n >= 12, key + ': one face on ' + n + ' of 60');
        const place = (f, i) => [f.at[0] + f.to[i], f.at[1] + f.to[i + 1]].map((x, j) => Math.round(x * [W, H][j]));
        assert.deepEqual([...seen.keys()].map(f => place(f, 0).join()).sort(), ['calm', 'calm2', 'calm3'].map(n => rects[n + bare].slice(0, 2).join()).sort(), key);
        for (const f of seen.keys()) assert.equal(place(f, 2).join(), rects['fight' + bare].slice(0, 2).join());
        const own = scope.EngineMesh.cardFigure(key, 1), n = own.positions.length / 3; let on = 0;
        for (let i = 0; i < n; i++) { const [u, v] = [own.uvs[i * 2], own.uvs[i * 2 + 1]], at = E.face(key, 0).at; if (u >= at[0] - 1e-6 && v >= at[1] - 1e-6 && u <= at[2] + 1e-6 && v <= at[3] + 1e-6) on++; }
        assert.ok(on > 50 && on < 200, key + ' has one face: ' + on + ' points of ' + n);
    }
});

const DT = 1 / 60, wrap = a => Math.abs(a - 2 * Math.PI * Math.round(a / (2 * Math.PI)));
test('a figure is seen to turn round, quickly and without swinging past', () => {
    for (const by of [Math.PI, -Math.PI, 2.5, -1.9, .4]) {
        const ue = { want: by }; let dir = 0, most = 0, half = 0, t = 0;
        while (t < .6) { const d = E.turn(ue, dir, DT); most = Math.max(most, wrap(d - dir)); dir = d; t += DT; if (!half && wrap(by - dir) < Math.abs(by) / 2) half = t; }
        assert.ok(wrap(by - dir) < .02, 'he gets there'); assert.ok(most < .42, by + ': ' + most.toFixed(2) + ' in one picture');
        assert.ok(half < .14, 'and does not walk backwards for long: ' + half.toFixed(2)); assert.ok(wrap(E.turn(ue, 1, 0) - 1) < 1e-9, 'a second camera turns nobody');
    }
    const ue = { want: 0 }; let dir = 0;                 // one stray step to the side does not spin him
    for (let i = 0; i < 30; i++) { ue.want = i === 5 ? Math.PI : 0; dir = E.turn(ue, dir, DT); assert.ok(wrap(dir) < .35, 'at ' + i + ': ' + dir); }
});

test('no pose, no weapon and no face jumps from one picture to the next', () => {
    const far = (a, b) => { let n = 0; for (const k in a) if (k !== 'arrow' && a[k].length === 16) for (const p of [[0, 0, 0], [0, 1, 0], [.5, .8, .3]]) { const q = m => [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]); n = Math.max(n, Math.hypot(...q(a[k]).map((x, i) => x - q(b[k])[i]))); } return n; };
    for (const key of KEYS) for (const [from, to] of [[['attack', { strike: .995, ready: 1 }], ['walk', { stepWeight: 1, gait: 2, going: 12 }]], [['walk', { stepWeight: 1, gait: 2, going: 12 }], ['attack', { strike: .9, ready: 1 }]]]) {
        const ue = {}, copy = r => Object.fromEntries(Object.entries(r.mats).map(([k, m]) => [k, m.slice()]));
        const a = copy(E.settle(ue, pose(key, from[0], 1, from[1]), DT, false)), raw = pose(key, to[0], 1, to[1]), jump = far(a, raw.mats); let last = a;
        for (let i = 0; i < 20; i++) { const b = copy(E.settle(ue, pose(key, to[0], 1, to[1]), DT, i === 0)); const step = far(last, b); assert.ok(step < .16 * jump + 1e-6, key + ' ' + to[0] + ' picture ' + i + ': ' + step.toFixed(3) + ' of ' + jump.toFixed(3)); last = b; }
        assert.ok(far(last, raw.mats) < 1e-5, key + ' ends in the pose the rules ask for');
    }
    const ue = {}; let last = E.mood(ue, false, DT), t = 0;
    const until = (war, done) => { t = 0; while (!done(ue.mood) && t < 5) { const m = E.mood(ue, war, DT); assert.ok(Math.abs(m - last) < .2); last = m; t += DT; } return t; };
    assert.ok(until(true, m => m === 1) < .2, 'grim soon'); assert.ok(until(false, m => m < 1) > 1.2, 'and for a while'); assert.ok(until(false, m => m === 0) < .5);
});

// What a figure measures in the game, from its finished mesh: heights, and the room a head takes up.
const mesh = key => scope.EngineMesh.cardFigure(key, 1), span = (key, bones, i) => { const m = mesh(key), v = m.names.map((n, j) => bones(n) ? m.positions[j * 3 + i] : null).filter(x => x !== null); return [Math.min(...v), Math.max(...v)]; };
test('a man on foot is as tall as the old models, helmet to helmet, and every face is as wide as the next', () => {
    const skull = n => n === 'head' || n === 'calm', top = key => span(key, skull, 1)[1];     // not the tip of a pilum
    for (const key of foot) assert.ok(top(key) > 1.62 && top(key) < 2.15, key + ' is ' + top(key).toFixed(2) + ' tall');
    // One size for all, from ear to ear, whatever is worn on it: the width of the Egyptians (asp67, 30 December 2026).
    // They went by the outline, hat and all, and the Greek's face was 7.6 % wider. Nose to nape: a tenth less.
    const face = key => { const m = mesh(key), k = F.S * E.size(key); let o = 0; for (const g of F.build(1, key)) { if (/^(calm\d|fight)$/.test(g.bone)) continue; if (g.bone === 'calm') { const at = i => g.P.map((_, j) => m.positions[3 * (o + j) + i] / k), of = i => Math.max(...at(i)) - Math.min(...at(i)), raw = i => Math.max(...g.P.map(p => p[i])) - Math.min(...g.P.map(p => p[i])); return [of(0), of(1), of(2) / raw(2) / (of(0) / raw(0))]; } o += g.P.length; } };
    const [wide, high] = face('egyptian/warrior'); assert.ok(Math.abs(wide - 75.6) < 1, 'ear to ear ' + wide.toFixed(1));
    for (const key of KEYS) { const f = face(key); assert.ok(Math.abs(f[0] - wide) < .01 && Math.abs(f[1] - high) < .01, key + ': a face of ' + f[0].toFixed(1) + ' by ' + f[1].toFixed(1)); assert.ok(Math.abs(f[2] - .9) < 1e-3, key + ' is ' + f[2].toFixed(3) + ' deep'); }
});

// The build of the men on the channel's thumbnails: a trunk not much wider than the face, no barrel. (Since
// build 1540 the faces are narrower and the trunks as they were: as wide as the face became 1.14 of it, and 1.20 under
// a helmet since those heads are no bigger than the others, build 1575.)
test('the men on foot are slim, and do not waddle', () => {
    const across = (key, bone, lo, hi) => { const m = mesh(key), k = F.S * E.size(key), v = m.names.map((n, j) => n === bone && m.positions[j * 3 + 1] / k > lo && m.positions[j * 3 + 1] / k < hi ? m.positions[j * 3] / k : null).filter(x => x !== null); return Math.max(...v) - Math.min(...v); };
    for (const key of foot) {
        const trunk = F.build(1, key).filter(g => g.bone === 'body' && !/^(lamp|mantle|quiver|stem|flight|satchel|beam|binding|cape|pouch|stones|basket|bag|bead)/.test(g.name)).flatMap(g => F.MAN.trim(g, F.WHO[key]).P).filter(p => p[1] > 80 && p[1] < 118).map(p => p[0]), wide = Math.max(...trunk) - Math.min(...trunk), face = Math.min(105, across(key, 'head', 185, 210));      // under a jaguar's head there is a face as well
        assert.ok(wide < 1.22 * face && wide < 113, key + ': trunk ' + wide.toFixed(0) + ', head ' + face.toFixed(0)); assert.ok(wide > .65 * face, key + ' is no stick');
        for (const [gait, going] of [[0, 6], [2, 12]]) {
            const x = [], lean = [];
            for (let i = 0; i < 40; i++) { const m = U.pose('swordsman', 'walk', 1, .3, { figure: key, stepWeight: 1, gait, going, charge: 0, strike: null, ready: 0, beat: i / 40 * 2 * Math.PI, horsePhase: 0 }).mats, k = F.S * E.size(key); x.push((m.head[4] * 250 * k + m.head[12]) / k); lean.push(Math.abs(Math.atan2(m.body[4], m.body[5])) * 180 / Math.PI); }
            assert.ok(Math.max(...lean) < 1, key + ' leans ' + Math.max(...lean).toFixed(1) + ' degrees sideways'); assert.ok(Math.max(...x) - Math.min(...x) < 4, key + ': his head goes ' + (Math.max(...x) - Math.min(...x)).toFixed(1) + ' from side to side');
        }
    }
});

test('the pilum carried on the march stays clear of the crest', () => {
    const key = 'roman/legionary', m = mesh(key), k = F.S * E.size(key), of = n => m.names.flatMap((b, j) => b === n ? [[0, 1, 2].map(i => m.positions[j * 3 + i])] : []), head = of('head'), pole = of('pilum');
    const go = (M, p) => [0, 1, 2].map(i => M[i] * p[0] + M[4 + i] * p[1] + M[8 + i] * p[2] + M[12 + i]), mid = i => pole.reduce((n, p) => n + p[i], 0) / pole.length, ys = pole.map(p => p[1]);
    for (let n = 0; n < 160; n++) {
        const t = n * .27, r = U.pose('swordsman', 'walk', t, .3 + n % 7, { figure: key, stepWeight: 1, gait: 2, going: 12, charge: 0, strike: null, ready: 0, beat: t * 7, horsePhase: 0 }).mats;
        const a = go(r.pilum, [mid(0), Math.min(...ys), mid(2)]), d = go(r.pilum, [mid(0), Math.max(...ys), mid(2)]).map((x, i) => x - a[i]), L = d.reduce((s, x) => s + x * x, 0);
        for (const p of head) { const q = go(r.head, p), u = Math.max(0, Math.min(1, q.reduce((s, x, i) => s + (x - a[i]) * d[i], 0) / L)); assert.ok(Math.hypot(...q.map((x, i) => x - a[i] - d[i] * u)) / k > 4, 'the shaft is in the helmet at ' + t.toFixed(1)); }
    }
});

test('a rider is no foot soldier on a horse: a flatter trunk and thinner arms', () => {
    const deep = key => { const m = mesh(key), end = (F.seatOf(F.WHO[key])[1] + 80) * F.S, z = m.names.flatMap((n, j) => n === 'body' && m.positions[j * 3 + 2] < end ? [m.positions[j * 3 + 2]] : []); return Math.max(...z) - Math.min(...z); };     // without the reins in his hands
    const z = F.build(1, 'roman/legionary').filter(g => g.bone === 'body').flatMap(g => g.P.map(p => p[2])), card = (Math.max(...z) - Math.min(...z)) * F.S;     // the trunk as on the card
    for (const key of mounted) assert.ok(deep(key) < .85 * card, key + ': ' + deep(key).toFixed(2) + ' of ' + card.toFixed(2));
});

// The painted figures are lit by the same sun as the rest: no lamp of their own.
test('no painted figure shines by itself', () => {
    const s = read('js/engine/atmosphere.js'), own = s.match(/mix\(uTint\*([\d.]+) \+ 0\.02, vec3\(([\d.]+)\)/), sun = s.match(/painted \? ([\d.]+) \+ ([\d.]+)\*max\(/);
    assert.ok(own && +own[2] <= 1 && +own[1] <= 1.4, 'no brighter than it is painted'); assert.ok(sun && +sun[1] <= .25 && +sun[1] + +sun[2] <= 1.2, 'and dark on the side away from the sun');
});

// ---- after the second test game (asp67, 29 December 2026, build 1540) ----
const poseOf = (key, anim, o = {}) => U.pose(F.WHO[key].mount ? 'cavalry' : /worker/.test(key) ? 'worker' : /priest/.test(key) ? 'priest' : 'infantry', anim, 1, .3, { figure: key, stepWeight: 0, gait: 0, going: 0, charge: 0, strike: null, ready: 0, beat: 0, horsePhase: 0, ...o }).mats;
const moved = (M, p) => [0, 1, 2].map(i => M[i] * p[0] + M[4 + i] * p[1] + M[8 + i] * p[2] + M[12 + i]), gone = M => Math.abs(M[0]) + Math.abs(M[5]) + Math.abs(M[10]) < 1e-6;

test('nobody can be looked through: from no side is the nearest thing the back of a shape with nothing behind it', () => {
    const step = 4, w = 150, h = 180;
    for (const key of [...KEYS, ...F.OLDER.filter(k => /militia/.test(k))]) {
        const m = mesh(key), k = F.S * E.size(key), mats = poseOf(key, 'idle'), V = m.names.map((n, j) => { const p = [0, 1, 2].map(i => m.positions[j * 3 + i]), M = mats[n]; return (M && M.length === 16 ? moved(M, p) : p).map(x => x / k); });
        for (const pitch of [-.3, -.1, .15, .7]) for (let y = 0; y < 8; y++) {
            const a = y * Math.PI / 4 + .1, Q = V.map(([x, u, z]) => { const X = x * Math.cos(a) - z * Math.sin(a), Z = x * Math.sin(a) + z * Math.cos(a); return [X / step + w / 2, (u * Math.cos(pitch) - Z * Math.sin(pitch)) / step + 40, u * Math.sin(pitch) + Z * Math.cos(pitch)]; });
            const front = new Float32Array(w * h).fill(-1e9), back = new Float32Array(w * h).fill(-1e9);
            for (let t = 0; t < m.indices.length; t += 3) {
                const [p, q, r] = [Q[m.indices[t]], Q[m.indices[t + 1]], Q[m.indices[t + 2]]], A = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]); if (Math.abs(A) < 1e-9) continue;
                const D = A > 0 ? front : back;
                for (let Y = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]))); Y <= Math.min(h - 1, Math.max(p[1], q[1], r[1])); Y++) for (let X = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]))); X <= Math.min(w - 1, Math.max(p[0], q[0], r[0])); X++) {
                    const u = ((q[0] - X) * (r[1] - Y) - (r[0] - X) * (q[1] - Y)) / A, v = ((r[0] - X) * (p[1] - Y) - (p[0] - X) * (r[1] - Y)) / A, n = 1 - u - v; if (u < 0 || v < 0 || n < 0) continue;
                    const d = u * p[2] + v * q[2] + n * r[2]; if (d > D[Y * w + X]) D[Y * w + X] = d;
                }
            }
            // The largest spot in one piece. Without the hair under the priest's hood it is 50 of these
            // dots, without soles 57; what is left today is 22 at most, on the chariot seen from below.
            const H = back.map((d, c) => d > -1e8 && d - front[c] > 30 ? 1 : 0); let hole = 0;
            for (let c = 0; c < H.length; c++) if (H[c]) { const S = [c]; H[c] = 0; let n = 0; while (S.length) { const e = S.pop(); n++; for (const d of [1, -1, w, -w]) if (H[e + d]) { H[e + d] = 0; S.push(e + d); } } hole = Math.max(hole, n); }
            assert.ok(hole < 28, key + ' from ' + y * 45 + ' degrees, pitch ' + pitch + ': one looks through him in a spot of ' + hole);
        }
    }
    for (const key of KEYS) { const L = F.build(.34, key), n = L.filter(g => g.name.startsWith('sole')).length + L.filter(g => g.name.startsWith('hoof')).length; assert.equal(n, (F.WHO[key].cart ? 0 : 2) + (F.WHO[key].mount ? 4 : 0), key + ': a sole under every boot and hoof'); }
});

test('a rider\'s legs end in his boots', () => {
    for (const key of mounted.filter(k => !F.WHO[k].cart)) {
        const L = F.build(1, key), low = g => Math.min(...g.P.map(p => p[1])), leg = L.find(g => g.name === 'knee'), boot = L.find(g => g.name === 'boot' + (leg.P[0][0] < 0 === L.find(g => g.name === 'boot').P[0][0] < 0 ? '' : "'")), top = Math.max(...boot.P.map(p => p[1]));
        assert.ok(low(leg) < top - 15, key + ': the leg goes down to ' + low(leg).toFixed(0) + ', the boot begins at ' + top.toFixed(0));
        const end = leg.P.filter(p => p[1] < low(leg) + 12), ring = boot.P.filter(p => Math.abs(p[1] - low(leg)) < 14), mid = (P, i) => (Math.min(...P.map(p => p[i])) + Math.max(...P.map(p => p[i]))) / 2;
        for (const i of [0, 2]) { const r = [Math.min(...ring.map(p => p[i])), Math.max(...ring.map(p => p[i]))]; assert.ok(mid(end, i) > r[0] && mid(end, i) < r[1], key + ': and in the middle of it'); }
    }
});

test('the riders lie over the neck at a gallop, as the old ones did, and lean into a bend with the pony', () => {
    const lean = (key, o) => { const m = poseOf(key, 'walk', { stepWeight: 1, ...o }).body; return Math.atan2(m[6], m[5]) * 180 / Math.PI; };
    for (const key of mounted.filter(k => !F.WHO[k].cart)) {
        const at = (gait, going) => { const L = []; for (let i = 0; i < 24; i++) L.push(lean(key, { gait, going, horsePhase: i / 24 })); return [Math.min(...L), Math.max(...L)]; };
        const walk = at(0, 4), run = at(3, 14); assert.ok(walk[1] < 12, key + ' walks upright: ' + walk[1].toFixed(0)); assert.ok(run[0] > 28 && run[1] < 52, key + ' gallops at ' + run.map(x => x.toFixed(0)));
        // his hand stays with the reins
        for (const sit of [0, 1]) { const m = poseOf(key, 'walk', { stepWeight: sit, gait: 3 * sit, going: 14 * sit, horsePhase: .3 }), [up, back] = F.seatOf(F.WHO[key]), S = F.S, end = moved(m.rein, [38 * S, (up + 104) * S, (back + 54) * S]), hand = moved(m.foreL, [F.RIDER.hand[0] * S, (up + F.RIDER.hand[1]) * S, (back + F.RIDER.hand[2]) * S]); assert.ok(Math.hypot(...end.map((x, i) => x - hand[i])) < 16 * S, key + ': the reins end in his hand'); }
        const bend = turn => poseOf(key, 'walk', { stepWeight: 1, gait: 2, going: 10, horsePhase: .3, ride: { turn } }), a = bend(-1), b = bend(1);
        assert.ok(Math.abs(Math.asin(a.body[1]) - Math.asin(b.body[1])) > .25, key + ' leans into the bend'); assert.ok(Math.abs(a.poll[8] - b.poll[8]) > .2, 'and the pony looks into it');
    }
});

test('the lantern is open: only thin bars and the candle stand round its flame, and the flame is inside however he bends', () => {
    for (const key of KEYS.filter(k => F.WHO[k].lamp)) for (const q of FINE) {
        const L = F.build(q, key), [x, , z] = scope.CardWear.LAMP, y = scope.CardWear.FLAME, top = Math.min(...L.find(g => g.name === 'lamp').P.map(p => p[1])), foot_ = Math.max(...L.find(g => g.name === 'lampfoot').P.map(p => p[1])), wax = Math.max(...L.find(g => g.name === 'candle').P.map(p => p[1]));
        assert.ok(foot_ < wax && wax < y && y < top, key + ': foot, candle, flame, roof');
        const shut = L.filter(g => /^lampbar/.test(g.name)); assert.equal(shut.length, 4); for (const g of shut) { const s = i => Math.max(...g.P.map(p => p[i])) - Math.min(...g.P.map(p => p[i])); assert.ok(Math.max(s(0), s(2)) < 6, 'a bar is thin'); }
        for (const g of L.filter(g => /^lamp/.test(g.name) && !/^lampbar/.test(g.name))) assert.ok(!g.P.some(p => p[1] > wax + 1 && p[1] < top - 1 && Math.hypot(p[0] - x, p[2] - z) < 20), key + ': ' + g.name + ' is in the way of the light');
    }
    for (const key of KEYS.filter(k => F.WHO[k].lamp)) { const k = F.S * E.size(key), m = mesh(key), bars = m.names.flatMap((n, j) => { const p = [0, 1, 2].map(i => m.positions[j * 3 + i] / k); return n === 'body' && p[0] > 0 && p[2] > 30 && p[1] > 60 && p[1] < 78 ? [p] : []; }), f = E.lantern(key).map(x => x / k); assert.ok(Math.abs(f[1] - 70) < 1); assert.ok(bars.some(p => Math.hypot(p[0] - f[0], p[2] - f[2]) < 20), key); }
    const r = read('js/engine/gamerenderer.js'); assert.match(r, /hung=ue\.figure&&pose\.mats\.body/); assert.match(r, /ue\.figure\?!part\.flame/);
});

test('farmhands reap: sickle and straw in hand, in whole cuts; and only then', () => {
    const hand = { type: 'worker', task: 'farm_work', harvestTimer: 500, isMoving: false, farmRef: { health: 100, foodAmount: 80 } };
    assert.ok(U.reaps(hand)); for (const o of [{ isMoving: true }, { harvestTimer: 0 }, { carryingResource: true }, { farmRef: null }, { farmRef: { health: 100, foodAmount: 0 } }, { farmRef: { health: 100, foodAmount: 80, underConstruction: true } }, { task: 'harvesting' }, { isAttacking: true }, { type: 'militia' }]) assert.ok(!U.reaps({ ...hand, ...o }), JSON.stringify(o));
    const stage = { type: 'worker', isMoving: false, workSound: 'harvest' }; assert.ok(U.reaps(stage), 'in a replay the sound tells it'); assert.ok(!U.reaps({ ...stage, isHarvesting: true }), 'that one is at a bush'); assert.ok(!U.reaps({ ...stage, workSound: null }));
    assert.deepEqual([...U.reap(0)].map(x => +x.toFixed(6)), [1, 0]); assert.ok(U.reap(.46)[0] < .01 && U.reap(.2)[1] > .9 && U.reap(U.WORK.hit)[0] > .3 && U.reap(U.WORK.hit)[0] < .7 && U.reap(.95)[0] === 1, 'out over the ears, back low, home');
    for (const key of [...KEYS, ...F.OLDER].filter(k => /worker/.test(k))) {
        for (const [anim, o] of [['idle', {}], ['walk', { stepWeight: 1, going: 6 }], ['harvest', { work: .3 }]]) { const m = poseOf(key, anim, o); assert.ok(gone(m.sickle) && gone(m.sheaf) && !gone(m.held), key + ' ' + anim); }
        const far = U.pose('worker', 'farm', 1, .3, { figure: key, far: true }).mats; assert.ok(gone(far.sickle) && gone(far.sheaf), 'on the whole map he holds only the axe');
        const m = mesh(key), k = F.S * E.size(key), tip = [0, 1, 2].map(i => { let n = 0, s = 0; m.names.forEach((b, j) => { if (b === 'sickle' && m.positions[j * 3 + 1] > 150 * k) { n++; s += m.positions[j * 3 + i]; } }); return s / n; }), way = [];
        for (let i = 0; i <= 20; i++) { const p = poseOf(key, 'farm', { work: i / 20 }); assert.ok(gone(p.held) && !gone(p.sickle) && !gone(p.sheaf), key); way.push(moved(p.sickle, tip)); }
        const xs = way.map(p => p[0]), ys = way.map(p => p[1]); assert.ok(Math.max(...xs) - Math.min(...xs) > .5, key + ': a wide cut, ' + (Math.max(...xs) - Math.min(...xs)).toFixed(2)); assert.ok(Math.min(...ys) > .1 && Math.max(...ys) < 1.1, key + ': over the ground, below his chest: ' + Math.min(...ys).toFixed(2) + ' to ' + Math.max(...ys).toFixed(2));
    }
    // and the old models, for whoever has no card
    for (const age of ['stone', 'bronze', 'iron']) { const P = U.parts('worker', { civ: 'nobody', unit: 'worker', age }), names = new Set(P.map(p => p.bone)); for (const n of ['tool', 'sickle', 'sheaf']) assert.ok(names.has(n), n); assert.ok(U.skinned(P).bones.filter(Boolean).length < U.MAX_BONES); }
    const old = (anim, o) => U.pose('worker', anim, 1, .3, { stepWeight: 0, ...o }).mats; assert.ok(gone(old('idle').sickle) && gone(old('harvest', { work: .3 }).sheaf) && !gone(old('idle').tool)); assert.ok(gone(old('farm', { work: .3 }).tool) && !gone(old('farm', { work: .3 }).sickle));
    const r = read('js/engine/gamerenderer.js'); assert.match(r, /EngineUnits\.reaps\(u\) \? 'farm'/); assert.match(r, /anim!=='harvest' && anim!=='farm' \|\| still\) ue\.blows = 0/);
});

test('the clubs are the old ones: no thicker than those were, one spike of the age\'s stuff between two bands, the iron one longest', () => {
    for (const civ of PEOPLES) { const reach = {};
        for (const age of ['stone', 'neolithic', 'bronze', 'iron']) {
            const L = F.build(1, E.of(civ, 'militia', age)).filter(g => g.bone === 'held'), club = L.find(g => g.name === 'club'), thick = (Math.max(...club.P.map(p => p[0])) - Math.min(...club.P.map(p => p[0]))) / 2, spikes = L.filter(g => g.name === 'spike'), bands = L.filter(g => /^band[^~]*$/.test(g.name));
            assert.ok(thick > 14 && thick < 18.5, civ + ' ' + age + ': half as wide as ' + thick.toFixed(1)); assert.equal(spikes.length, age === 'stone' ? 0 : 1); assert.equal(bands.length, 2); assert.ok(!L.some(g => /^stud/.test(g.name)));
            if (spikes[0]) { reach[age] = Math.max(...spikes[0].P.map(p => p[2])); assert.equal(spikes[0].chart, { neolithic: 'flintpoint', bronze: 'bronze', iron: 'steel' }[age]); }
        }
        assert.ok(reach.iron > reach.bronze + 5, 'iron reaches farther: ' + JSON.stringify(reach));
    }
});

test('the head is a block with round corners, no pear: straight sides, a flat chin, and smaller than it was', () => {
    for (const key of KEYS) for (const face of ['calm', 'fight']) {
        const g = F.build(1, key).find(g => g.name === face), down = 252 - Math.max(...g.P.map(p => p[1])), at = y => { const v = g.P.filter(p => Math.abs(p[1] + down - y) < 4); return Math.max(...v.map(p => p[0])) - Math.min(...v.map(p => p[0])); }, brow = at(252), jaw = at(189), chin = at(171.5);
        assert.ok(jaw < 1.06 * brow, key + ': the jaw is ' + (jaw / brow).toFixed(2) + ' of the brow'); assert.ok(chin > .78 * jaw, key + ': the chin is ' + (chin / jaw).toFixed(2) + ' of the jaw');
        // square, too, seen from above: on the way to his ear the cheek stands farther out than an ellipse would
        const row = g.P.filter(p => Math.abs(p[1] + down - 204) < 1), w = Math.max(...row.map(p => p[0])), sat = F.seatOf(F.WHO[key])[1], z = Math.max(...row.map(p => p[2])) - sat, out = Math.max(...row.map(p => Math.hypot(p[0] / w, (p[2] - sat) / z))); assert.ok(out > 1.08 && out < 1.25, key + ': ' + out.toFixed(2));
    }
    assert.ok(E.HEAD < .74);
    // what grows on it, or lies against it, goes along: the moustache on the lip, the cheek plates outside the cheeks
    const kit = F.build(1, 'egyptian/engineer'), tash = kit.find(g => g.name === 'tash'), calm = kit.find(g => g.name === 'calm'), top = Math.max(...calm.P.map(p => p[1])), lip = Math.max(...calm.P.filter(p => Math.abs(p[1] - top + 63) < 1 && Math.abs(p[0]) < 12).map(p => p[2])), z = tash.P.filter(p => Math.abs(p[0]) < 12).map(p => p[2]); assert.ok(Math.min(...z) < lip + 2 && Math.max(...z) > lip + 2);
});

test('the face is painted a tenth smaller than on the card, and the nose goes with it', () => {
    assert.equal(F.PAINT, .9); const L = F.build(1, 'roman/worker'), nose = L.find(g => g.name === 'nose'), wide = Math.max(...nose.P.map(p => p[0])) - Math.min(...nose.P.map(p => p[0]));
    assert.ok(wide > 16.6 && wide < 17.8, 'the nose is ' + wide.toFixed(1) + ' wide, it was 19.2');
});

// ---- the other five peoples (29 December 2026, build 1542) ----
const BIG = F.S * E.TALL;      // the men on foot are drawn that much larger
const inHand = (m, s, key) => moved(m['fore' + (s > 0 ? 'L' : 'R')], [F.MAN.hand[0] * s, F.MAN.hand[1], F.MAN.hand[2]].map(x => x * BIG)).map(x => x / BIG), into = (M, p) => { const d = p.map((x, i) => x * BIG - M[12 + i]); return [0, 1, 2].map(i => (M[4 * i] * d[0] + M[4 * i + 1] * d[1] + M[4 * i + 2] * d[2]) / BIG); };
// As the old model carried it (asp67, 29 December 2026: "Maybe a pose more like that of the old unit").
test('a crossbow is carried in the right hand at the belt, the nose straight ahead and a little up, the other arm swinging', () => {
    for (const key of KEYS.filter(k => F.WHO[k].held === 'crossbow')) for (const [anim, o] of [['idle', {}], ['walk', { stepWeight: 1, going: 6 }]]) { const swing = [];
        for (const beat of [0, .8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]) { const m = poseOf(key, anim, { ...o, beat }), nose = [m.held[8], m.held[9], m.held[10]], side = Math.atan2(nose[0], nose[2]) * 180 / Math.PI, up = Math.asin(nose[1] / Math.hypot(...nose)) * 180 / Math.PI, what = key + ' ' + anim + ' ' + beat;
            assert.ok(Math.abs(side) < 14, what + ': ' + side.toFixed(0) + ' degrees to the side'); assert.ok(up > 2 && up < 20, what + ': ' + up.toFixed(0) + ' degrees up'); assert.ok(Math.abs(m.held[1]) < .12, what + ': the bow lies flat');
            const stock = moved(m.held, [F.PIL[0], 105 - 13, F.PIL[1] - 22].map(x => x * BIG)).map(x => x / BIG), gap = s => Math.hypot(...inHand(m, s, key).map((x, i) => x - stock[i])); assert.ok(gap(-1) < 9, what + ': his right hand is ' + gap(-1).toFixed(0) + ' from it'); assert.ok(gap(1) > 60, what + ': the left hand is free'); swing.push(inHand(m, 1, key)[2]); }
        if (anim === 'walk') assert.ok(Math.max(...swing) - Math.min(...swing) > 6, key + ': the left arm swings'); }
});

// Hanging from the hand, a blade was dragged through the grass (asp67, 29 December 2026).
test('swords, axes, clubs and hammers point ahead and a little up, at rest, walking and running, high over the grass', () => {
    for (const key of KEYS.filter(k => /^(sword|khopesh|axe|waraxe|throwaxe|club|macuahuitl|hammer)$/.test(F.WHO[k].held) && !F.WHO[k].mount)) for (const [anim, o] of [['idle', {}], ['walk', { stepWeight: 1, going: 6 }], ['walk', { stepWeight: 1, gait: 2, going: 12 }]]) for (const beat of [0, 1.6, 3.2, 4.8]) for (const bone of F.WHO[key].held === 'throwaxe' ? ['held', 'sheaf'] : ['held']) {
        const m = poseOf(key, anim, { ...o, beat })[bone], up = Math.asin(m[5] / Math.hypot(m[4], m[5], m[6])) * 180 / Math.PI, what = key + ' ' + bone + ' ' + anim + (o.gait || '') + ' ' + beat;
        assert.ok(m[6] > .8, what + ' points ahead'); assert.ok(up > 0 && up < 32, what + ': ' + up.toFixed(0) + ' degrees up');
        const low = Math.min(...mesh(key).names.flatMap((n, i) => n === bone ? [moved(m, [0, 1, 2].map(a => mesh(key).positions[3 * i + a]))[1] / BIG] : [])); assert.ok(low > 45, what + ': its lowest point is only ' + low.toFixed(0) + ' up'); }
});

// "Can we give the samurai his katana and two handed swing and charge back" (asp67, 29 December 2026): the first figure of
// him swung a short sword in one hand like everybody else.
test('the samurai has both hands at a long hilt: low at rest, the blade upright in a charge, over the shoulder and down for the blow', () => {
    const key = 'yamato/samurai', M = mesh(key), at = (m, q) => moved(m, q.map(x => x * BIG)).map(x => x / BIG), on = (m, y) => at(m.held, [F.PIL[0], y, F.PIL[1]]), held = M.names.flatMap((n, i) => n === 'held' ? [M.positions[3 * i + 1] / BIG] : []), tip = Math.max(...held), foot = Math.min(...held);
    assert.ok(tip - 127 > 108, 'a blade of ' + (tip - 127).toFixed(0)); assert.ok(123 - foot > 68, 'a hilt for two: ' + (123 - foot).toFixed(0));
    const lean = m => Math.atan2(Math.hypot(m.held[4], m.held[6]), m.held[5]) * 180 / Math.PI * Math.sign(m.held[6]), blow = st => poseOf(key, 'attack', { strike: st, ready: 1 }), run = { stepWeight: 1, gait: 2, going: 12 };
    const rest = poseOf(key, 'idle'), charge = poseOf(key, 'walk', { ...run, charge: 1 }), up = blow(.87), down = blow(.995);
    assert.ok(lean(rest) > 25 && lean(rest) < 55, 'at rest it leans forward by ' + lean(rest).toFixed(0)); assert.ok(on(rest, 82)[1] < 116 && on(rest, 82)[2] > 60, 'low before the belly: ' + on(rest, 82).map(Math.round));
    assert.ok(Math.abs(lean(charge)) < 24 && on(charge, tip)[1] > 235, 'charging, it stands up to ' + on(charge, tip)[1].toFixed(0)); assert.ok(lean(up) < -30 && on(up, tip)[1] > 270 && on(up, tip)[2] < on(up, 98)[2] - 25, 'drawn back over the shoulder: ' + on(up, tip).map(Math.round));
    assert.ok(lean(down) > 75 && on(down, tip)[2] > 180 && on(down, tip)[1] < 150, 'and down before him: ' + on(down, tip).map(Math.round));
    // Whatever he does: both fists round the hilt below its guard, no shoulder torn out, and the blade through neither helmet nor face nor armour.
    const T = []; for (let i = 0; i < M.indices.length; i += 3) { const t = [0, 1, 2].map(j => M.indices[i + j]), n = M.names[t[0]]; if (n !== 'held' && !/^(arm|fore|foot)/.test(n)) T.push([n, t.map(j => [0, 1, 2].map(a => M.positions[3 * j + a]))]); }
    const cuts = (a, b, [p, q, r]) => { const d = b.map((x, i) => x - a[i]), e = q.map((x, i) => x - p[i]), f = r.map((x, i) => x - p[i]), h = F.cross(d, f), k = e[0] * h[0] + e[1] * h[1] + e[2] * h[2]; if (Math.abs(k) < 1e-12) return false; const s = a.map((x, i) => x - p[i]), u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / k, g = F.cross(s, e), v = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / k, w = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / k; return u >= 0 && v >= 0 && u + v <= 1 && w >= 0 && w <= 1; };
    const all = [...[0, 1.6, 3.2, 4.8].flatMap(beat => [['idle', { beat }], ['walk', { stepWeight: 1, going: 6, beat }], ['walk', { ...run, beat }], ['walk', { ...run, beat, charge: .5 }], ['walk', { ...run, beat, charge: 1 }]]), ...Array.from({ length: 50 }, (_, i) => ['attack', { strike: i / 50, ready: 1 }]), ...[.2, .5, .8].map(ready => ['attack', { strike: .42, ready }])];
    for (const [anim, o] of all) { const m = poseOf(key, anim, o), what = anim + ' ' + JSON.stringify(o) + ': ';
        for (const s of [-1, 1]) { const h = inHand(m, s), l = into(m.held, h), d = Math.hypot(l[0] - F.PIL[0], l[2] - F.PIL[1]), gap = Math.hypot(...at(m['arm' + (s > 0 ? 'L' : 'R')], [F.MAN.shoulder[0] * s, F.MAN.shoulder[1], F.MAN.shoulder[2]]).map((x, i) => x - at(m.body, [F.MAN.shoulder[0] * s, F.MAN.shoulder[1], F.MAN.shoulder[2]])[i]));
            assert.ok(d < 3 && l[1] > foot + 6 && l[1] < 112, what + 'his ' + (s > 0 ? 'left' : 'right') + ' hand is at ' + l.map(Math.round)); assert.ok(gap < 30, what + 'the ' + (s > 0 ? 'left' : 'right') + ' shoulder is ' + gap.toFixed(0) + ' out'); }
        for (const z of [-8, 0, 8]) { const a = moved(m.held, [F.PIL[0], 136, F.PIL[1] + z].map(x => x * BIG)), b = moved(m.held, [F.PIL[0], tip, F.PIL[1] + z - 12].map(x => x * BIG)); for (const [n, t] of T) assert.ok(!cuts(a, b, t.map(p => moved(m[n] || m.body, p))), what + 'the blade goes through his ' + n); } }
});

// The hand held before the shoulder to keep the tip up (b1546) was "a stance that would be very exhausting" (asp67, 29 December 2026):
// the arm hangs like the other one, and the wrist alone turns the tool.
test('who stands with a tool or a blade lets that arm hang as he does the free one', () => {
    for (const key of KEYS.filter(k => /^(sword|khopesh|axe|waraxe|club|macuahuitl|hammer)$/.test(F.WHO[k].held) && !F.WHO[k].mount)) for (const beat of [0, 1.6, 3.2, 4.8]) {
        const m = poseOf(key, 'idle', { beat }), [tool, free] = [-1, 1].map(s => inHand(m, s, key)), what = key + ' ' + beat + ': ';
        assert.ok(tool[1] < 100, what + 'his hand is ' + tool[1].toFixed(0) + ' up'); assert.ok(tool[2] < 26, what + 'and ' + tool[2].toFixed(0) + ' before him');
        if (free[1] < 100) for (const i of [0, 1, 2]) assert.ok(Math.abs(Math.abs(tool[i]) - Math.abs(free[i])) < 4, what + 'one arm hangs as the other: ' + tool.map(Math.round) + ' and ' + free.map(Math.round)); }
});

// Top level with the eye, lobe with the foot of the nose (asp67, 29 December 2026, with a photograph).
test('who shows his cheeks has ears, and they sit between eye and nose', () => {
    for (const key of KEYS) { const wear = F.WHO[key]; if (wear.hood || wear.hat?.form === 'jaguar') continue;
        const G = F.build(1, key), at = n => G.find(g => g.name === n)?.P, ear = at('ear'), nose = at('nose'); if (!ear) { assert.ok(wear.helmet && !wear.hair, key + ' has no ear'); continue; }
        const mid = l => l.reduce((a, p) => a + p[1], 0) / l.length, foot = Math.min(...nose.map(p => p[1])), low = Math.min(...ear.map(p => p[1])), high = Math.max(...ear.map(p => p[1]));
        assert.ok(low > foot - 8 && low < foot + 9, key + ': the lobe ' + low.toFixed(0) + ', the foot of the nose ' + foot.toFixed(0)); assert.ok(high > mid(nose) + 6 && high < foot + 36, key + ': its top ' + (high - foot).toFixed(0) + ' over the foot of the nose'); }
});

test('no shoulder comes through a fur', () => {
    for (const key of KEYS.filter(k => /^fur/.test(F.WHO[k].mantle))) { const M = mesh(key), k = F.S * E.size(key);
        for (const beat of [0, 1.6, 3.2, 4.8]) { const m = poseOf(key, 'walk', { stepWeight: 1, going: 6, beat, horsePhase: beat / 6.28 }), V = M.names.map((n, i) => moved(m[n] || m.body, [0, 1, 2].map(a => M.positions[3 * i + a])).map(x => x / k)), sleeve = [], fur = [];
            for (let i = 0; i < M.indices.length; i += 3) { const t = [0, 1, 2].map(a => M.indices[i + a]), n = M.names[t[0]]; if (/^arm/.test(n)) sleeve.push(t.map(a => V[a])); else if (/^(scarf|body)$/.test(n)) fur.push(t.map(a => V[a])); }
            const top = (T, x, z) => { let y = -1e9; for (const [a, b, c] of T) { if (Math.min(a[0], b[0], c[0]) > x || Math.max(a[0], b[0], c[0]) < x || Math.min(a[2], b[2], c[2]) > z || Math.max(a[2], b[2], c[2]) < z) continue; const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u < 0 || v < 0 || u + v > 1) continue; y = Math.max(y, u * a[1] + v * b[1] + (1 - u - v) * c[1]); } return y; };
            for (const s of [-1, 1]) for (let x = 40; x <= 64; x += 6) for (let z = -16; z <= 24; z += 8) { const a = top(sleeve, s * x, z), b = top(fur, s * x, z); assert.ok(a < b + 1 || a > b + 30, key + ' at ' + [s * x, z, beat] + ': ' + (a - b).toFixed(1)); } } }
});

// The plate had the eye of the card's horse on it, beside the horse's own (asp67, 29 December 2026).
test('a war horse looks past its face plate with its own eyes', () => {
    for (const key of KEYS.filter(k => F.WHO[k].bard)) { const G = F.build(1, key), plate = G.find(g => g.name === 'bardface'), head = G.find(g => g.name === 'muzzle'), n = g => g.P.map((p, i) => ({ p, t: g.T[i] }));
        const eye = n(head).filter(v => v.t[1] > .42 && v.t[1] < .62), y0 = Math.min(...eye.map(v => v.p[1])), side = Math.max(...eye.filter(v => v.t[0] < .24).map(v => Math.abs(v.p[0])));      // painted at .19 to .42 of the way round, .44 to .59 of the way down
        assert.ok(eye.length > 6 && y0 > 0); const waist = n(plate).filter(v => v.t[1] > .5 && v.t[1] < .75); assert.ok(waist.length > 6, key); for (const v of waist) assert.ok(Math.abs(v.p[0]) < side * 1.02, key + ': the plate is ' + Math.abs(v.p[0]).toFixed(0) + ' wide at the eye, which begins at ' + side.toFixed(0)); }
});

test('an arm has an elbow: lightly bent as it hangs, all but straight at the bow, folded at the string; and it hangs together', () => {
    const d = F.norm(F.MAN.hand.map((x, i) => x - F.MAN.shoulder[i])), way = (M, s) => F.norm([0, 1, 2].map(i => M[i] * d[0] * s + M[4 + i] * d[1] + M[8 + i] * d[2]));
    const bend = (m, s) => { const n = s > 0 ? 'L' : 'R', a = way(m['arm' + n], s), b = way(m['fore' + n], s); return Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI; };
    for (const key of foot) {
        const names = new Set(mesh(key).names); for (const n of ['armR', 'armL', 'foreR', 'foreL']) assert.ok(names.has(n), key + ' has no ' + n);
        if (F.WHO[key].held === 'crossbow') continue;
        const a = bend(poseOf(key, 'idle'), -1); assert.ok(a > 12 && a < 60, key + ' lets it hang bent by ' + a.toFixed(0));
    }
    for (const key of foot.filter(k => /^bow/.test(F.WHO[k].held))) {
        const m = poseOf(key, 'attack', { strike: .95, ready: 1 }), out = bend(m, 1), back = bend(m, -1); assert.ok(out < 32, key + ' holds the bow out: ' + out.toFixed(0)); assert.ok(back > 45, key + ' folds the other arm: ' + back.toFixed(0));
        // at the string, beside his cheek; the bow at the height of his shoulder; the elbow behind the hand
        const h = into(m.head, inHand(m, -1)), b = inHand(m, 1), elbow = moved(m.armR, F.MAN.shoulder.map((x, i) => (x + d[i] * F.MAN.elbow) * (i ? 1 : -1) * BIG)).map(x => x / BIG); assert.ok(h[1] > 160 && h[1] < 196 && Math.abs(h[0]) < 78, key + ': the string hand at ' + h.map(x => x.toFixed(0))); assert.ok(b[2] > 80 && b[1] > 150 && b[1] < 196, key + ': the bow at ' + b.map(x => x.toFixed(0)));
        assert.ok(inHand(m, -1)[2] - elbow[2] > 20, key + ': the elbow is behind the hand, by ' + (inHand(m, -1)[2] - elbow[2]).toFixed(0));
    }
    // upper arm and forearm meet at the elbow, whatever he does
    for (const key of ['roman/worker', 'greek/archer', 'viking/champion', 'yamato/crossbowman']) for (const [anim, o] of [['idle', {}], ['walk', { stepWeight: 1, gait: 2, going: 12, beat: 1 }], ['attack', { strike: .3, ready: 1 }], ['attack', { strike: .9, ready: 1 }]]) {
        const m = poseOf(key, anim, o); for (const s of [1, -1]) { const e = F.MAN.shoulder.map((x, i) => (x + d[i] * F.MAN.elbow) * (i ? 1 : s) * BIG), n = s > 0 ? 'L' : 'R', a = moved(m['arm' + n], e), b = moved(m['fore' + n], e); assert.ok(Math.hypot(...a.map((x, i) => x - b[i])) < .01 * BIG, key + ' ' + anim + ': his ' + n + ' elbow is apart'); }
    }
});

test('the shoulder is a ball in the trunk, not the tip of a cone', () => {
    for (const key of foot.filter(k => !F.WHO[k].wide)) {
        const g = F.build(1, key).find(g => /^arm/.test(g.name) && g.bone === 'armL'), P = F.MAN.trim(g, F.WHO[key]).P, d = F.norm(F.MAN.hand.map((x, i) => x - F.MAN.shoulder[i]));
        const at = P.map(p => { const r = p.map((x, i) => x - F.MAN.shoulder[i]), t = F.norm(d).reduce((n, x, i) => n + x * r[i], 0); return [t, Math.hypot(...r.map((x, i) => x - d[i] * t))]; }), wide = Math.max(...at.filter(a => a[0] > 10 && a[0] < 40).map(a => a[1]));
        const near = at.filter(a => a[0] > -9 && a[0] < 6).map(a => a[1]); assert.ok(near.length && Math.min(...near) > .7 * wide, key + ': ' + Math.min(...near).toFixed(0) + ' at the shoulder, ' + wide.toFixed(0) + ' at the sleeve'); assert.ok(at.some(a => a[0] < -10), key + ' reaches into the trunk');
    }
});

test('who turns his hip to shoot turns his feet as well, one after the other, and stands on both', () => {
    const turned = M => Math.atan2(M[8], M[10]) * 180 / Math.PI;
    for (const key of foot.filter(k => /^(cross)?bow/.test(F.WHO[k].held))) {
        const at = ready => poseOf(key, 'attack', { strike: .9, ready }), m = at(1), hip = turned(m.body); assert.ok(Math.abs(hip) > 60, key + ' shows his side: ' + hip.toFixed(0));
        for (const n of ['footL', 'footR']) { const f = turned(m[n]); assert.ok(f * hip > 0 && Math.abs(f - hip) < 40, key + ': hip ' + hip.toFixed(0) + ', ' + n + ' ' + f.toFixed(0)); assert.ok(Math.abs(moved(m[n], [F.MAN.foot * BIG * (n === 'footL' ? 1 : -1), 0, 0])[1]) < 1.5 * BIG, key + ' stands on ' + n); }
        const L = moved(m.footL, [F.MAN.foot * BIG, 0, 0]), R = moved(m.footR, [-F.MAN.foot * BIG, 0, 0]); assert.ok(L[2] - R[2] > 30 * BIG, key + ': the foot at the bow is the one before');
        const half = at(.35); assert.ok(Math.abs(turned(half.footL)) > 10 && Math.abs(turned(half.footR)) < 1, key + ' takes one step, and then the other');
        const calm = poseOf(key, 'idle'); assert.ok(Math.abs(turned(calm.footL)) < 1 && Math.abs(turned(calm.footR)) < 1);
    }
});

test('a quiver lies along the back from the belt to the shoulder', () => {
    for (const key of KEYS.filter(k => F.WHO[k].quiver && !F.WHO[k].cape && !F.WHO[k].mantle)) {
        const L = F.build(1, key), cut = (L, y) => L.flatMap(g => { const P = F.MAN.trim(g, F.WHO[key]).P; return g.I.flatMap(t => [0, 1, 2].flatMap(i => { const a = P[t[i]], b = P[t[(i + 1) % 3]], u = (y - a[1]) / (b[1] - a[1]); return (a[1] - y) * (b[1] - y) < 0 ? [[a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u]] : []; })); });
        for (const y of [80, 100, 120, 135]) { const Q = cut(L.filter(g => /^quiver[^~]*$/.test(g.name)), y), T = cut(L.filter(g => g.bone === 'body' && /^(tunic|vest|plate|scale|lamellar|belt)/.test(g.name) && !/~/.test(g.name)), y); if (!Q.length || !T.length) continue;
            const c = [0, 1].map(i => Q.reduce((n, p) => n + p[i], 0) / Q.length), a = Math.atan2(...c), back = Math.max(...T.filter(p => Math.abs(Math.atan2(...p) - a) < .2).map(p => Math.hypot(...p))), gap = Math.min(...Q.map(p => p[0] * Math.sin(a) + p[1] * Math.cos(a))) - back; assert.ok(gap < 5 && gap > -16, key + ' at ' + y + ': ' + gap.toFixed(0) + ' off his back'); }
    }
});

test('a full beard is closed over a calm mouth, opens with the jaw, and an archer\'s stays on his scarf', () => {
    const full = KEYS.filter(k => F.build(1, k).some(g => g.bone === 'jaw')); assert.ok(full.length > 30, full.length + '');
    for (const p of ['greek', 'persian', 'viking']) assert.ok(full.some(k => k.startsWith(p + '/')), p);
    for (const key of full) {
        const m = mesh(key), k = F.S * E.size(key), type = o => poseOf(key, 'idle', o), low = r => Math.min(...m.names.flatMap((n, j) => { if (n !== 'jaw') return []; const h = moved(r.jaw, [0, 1, 2].map(i => m.positions[j * 3 + i])); return Math.abs(h[0]) < 12 * k ? [h[1] / k] : []; }));
        const calm = low(type({ mood: 0 })), grim = low(type({ mood: 1 })); assert.ok(calm - grim > 4 && calm - grim < 30, key + ': the beard goes down by ' + (calm - grim).toFixed(1));
        const [a, b] = [type({ mood: 0 }), type({ mood: 0 })]; for (let i = 0; i < 16; i++) assert.equal(a.jaw[i], b.jaw[i], key + ' is at rest');
        // calm, the beard is closed at the mouth; only its lower end lies forward, on the scarf (the mesh as it is drawn)
        { const k = F.S * E.size(key), M = scope.EngineMesh.cardFigure(key, 1), moved = M.names.flatMap((n, v) => n === 'jaw' ? [[M.positions[v * 3 + 1] / k, Math.hypot(...[0, 1, 2].map(i => [0, 1, 2].reduce((t, j) => t + (a.jaw[j * 4 + i] - a.head[j * 4 + i]) * M.positions[v * 3 + j], a.jaw[12 + i] - a.head[12 + i]))) / k]] : []), high = Math.max(...moved.map(q => q[0]));
          for (const [y, d] of moved) assert.ok(d < (y > high - 6 ? 2 : 8), key + ': the closed beard is ' + d.toFixed(2) + ' off, ' + (high - y).toFixed(0) + ' below its edge'); }
    }
    for (const key of ['greek/elite_archer', 'persian/elite_archer', 'viking/elite_archer']) { const m = poseOf(key, 'attack', { strike: .9, ready: 1, mood: 1 }), way = M => Math.atan2(M[8], M[10]) * 180 / Math.PI; assert.ok(mesh(key).names.includes('scarf')); assert.ok(Math.abs(way(m.scarf) - way(m.head)) < 15, key + ': the scarf goes round with the head'); assert.ok(Math.abs(way(m.body)) > 60); }
});

// Laid once from ear to ear, the curls of a Persian's beard were as big as his eyes, and his moustache was a flat strip
// (asp67, 30 December 2026). The painting is half a beard now, eleven small curls across with its mirror image.
test('a Persian\'s beard is rows of small curls, and his moustache is thick but leaves the teeth free', () => {
    const lip = key => { const parts = F.build(1, key), P = parts.find(g => g.name === 'tash').P, mid = P.filter(p => Math.abs(p[0]) > 5 && Math.abs(p[0]) < 16), z = mid.map(p => p[2]), y = mid.map(p => p[1]); return { thick: Math.max(...z) - Math.min(...z), low: Math.min(...y) }; };
    const greek = lip('greek/worker'), people = KEYS.filter(k => k.startsWith('persian/') && F.WHO[k].beard); assert.equal(people.length, 12);
    for (const key of people) for (const q of FINE) {
        const jaw = F.build(q, key).find(g => g.name === 'jaw'), at = x => jaw.T.filter((t, i) => Math.sign(Math.round(jaw.P[i][0])) === x).map(t => t[0].toFixed(3)).sort();
        assert.deepEqual(at(-1), at(1), key + ': both halves of the beard show the same half of the painting');
        // at half the fineness he had eleven columns and no corner on the fold: one brown stripe down his chin (build 1576)
        assert.ok(at(0).length >= 3, key + ', fineness ' + q + ': the fold of the painting has its own corners'); assert.ok(Math.max(...jaw.T.map(t => t[0])) < .83, key + ': the strip beside the curls is his moustache');
        if (q === 1) { const l = lip(key); assert.ok(l.thick > 1.7 * greek.thick, key + ': the moustache is ' + l.thick.toFixed(1) + ' thick'); assert.ok(greek.low - l.low < 1.5, key + ': it hangs ' + (greek.low - l.low).toFixed(1) + ' lower'); }
    }
});
// Whether a man has a full beard was worked out from his whole shape, and a "no" was not remembered: 2.6 ms
// for every shaven man in every frame, found by the frame cost and by nothing else.
// One red corner on a dark beard is seen across the field: under soft caps the Persians' scarf came through. Measured
// on the mesh as it is drawn, from the height the game looks from; every man carries his head a little differently.
test('no scarf comes through a full beard, however he carries his head', () => {
    let men = 0; const cs = Math.cos(.3), sn = Math.sin(.3);
    for (const key of KEYS) { const wear = F.WHO[key], M = scope.EngineMesh.cardFigure(key, 1), k = F.S * E.size(key); if (!wear.scarf || !M.names.includes('jaw')) continue; men++;
        for (const [anim, ph, o] of [...[.05, .2, .35, .6].map(ph => ['idle', ph, {}]), ['walk', .2, { stepWeight: 1, gait: 2, going: 12, beat: 1 }], ['attack', .2, { mood: 1, ready: 1, strike: .5 }]]) {
            const m = U.pose(wear.mount ? 'cavalry' : 'infantry', anim, 1, ph, { figure: key, stepWeight: 0, gait: 0, going: 0, charge: 0, strike: null, ready: 0, mood: 0, beat: 0, horsePhase: 0, ...o }).mats, T = [];
            const at = i => { const Q = m[M.names[i]] || m.body, p = M.positions, [x, y, z] = [0, 1, 2].map(j => (Q[j] * p[i * 3] + Q[4 + j] * p[i * 3 + 1] + Q[8 + j] * p[i * 3 + 2] + Q[12 + j]) / k); return [x, y * cs - z * sn, y * sn + z * cs]; };
            for (let i = 0; i < M.indices.length; i += 3) { const n = M.names[M.indices[i]]; if (!/^(body|scarf|jaw)$/.test(n)) continue; const [a, b, c] = [0, 1, 2].map(j => at(M.indices[i + j])); if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 1e-9 && Math.min(a[0], b[0], c[0]) < 10 && Math.max(a[0], b[0], c[0]) > -10) T.push([n === 'jaw', a, b, c]); }
            for (let x = -10; x <= 10; x += 2) { const near = T.filter(([, a, b, c]) => Math.min(a[0], b[0], c[0]) <= x && Math.max(a[0], b[0], c[0]) >= x); for (let y = 110; y <= 170; y += 1.5) { let beard = -1e9, cloth = -1e9;
                for (const [jaw, a, b, c] of near) { const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]), u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, w = 1 - u - v; if (u < 0 || v < 0 || w < 0) continue; const z = u * a[2] + v * b[2] + w * c[2]; if (jaw) beard = Math.max(beard, z); else cloth = Math.max(cloth, z); }
                assert.ok(beard < -1e8 || cloth < beard + .25 || cloth > beard + 16, key + ' ' + anim + ' ' + ph + ': the scarf stands ' + (cloth - beard).toFixed(1) + ' before the beard at ' + x + ',' + y); } } } }
    assert.ok(men > 10, men + ' men');
});

// The riders' beards were hung on a hinge as high as their saddle above the right one, and came off their faces in a fight.
test('in a fight a beard goes down with the jaw and stays on the face, on a horse as on foot', () => {
    for (const key of KEYS) { const M = scope.EngineMesh.cardFigure(key, 1), k = F.S * E.size(key), r = pose(key, 'attack', 1, { mood: 1, ready: 1, strike: .5 }).mats; if (!M.names.includes('jaw')) continue;
        const off = M.names.flatMap((n, v) => n === 'jaw' ? [Math.hypot(...[0, 1, 2].map(i => [0, 1, 2].reduce((t, j) => t + (r.jaw[j * 4 + i] - r.head[j * 4 + i]) * M.positions[v * 3 + j], r.jaw[12 + i] - r.head[12 + i]))) / k] : []);
        assert.ok(Math.max(...off) > 6 && Math.max(...off) < (F.WHO[key].beard?.braids ? 48 : 34) && Math.min(...off) < 15, key + ': the beard moves ' + Math.min(...off).toFixed(1) + ' to ' + Math.max(...off).toFixed(1)); }
});

test('a pose builds no shape: once a figure is made, it only moves', () => {
    const real = F.build; let built = 0;
    for (const key of KEYS) { mesh(key); poseOf(key, 'attack', { strike: .5, ready: 1, mood: 1 }); }
    F.build = (...a) => { built++; return real(...a); };
    try { for (const key of KEYS) for (const [anim, o] of [['idle', {}], ['walk', { stepWeight: 1 }], ['attack', { strike: .5, ready: 1, mood: 1 }]]) poseOf(key, anim, o); } finally { F.build = real; }
    assert.equal(built, 0);
});

// ---- the scout's parrot (js/engine/figureparrot.js)
const BIRD = scope.CardParrot, SCOUT = 'maya/scout', K = F.S * E.size(SCOUT), move = (m, p) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
const bird = (() => { const m = scope.EngineMesh.cardParrot(SCOUT, 1), made = BIRD.build(1).flatMap(g => g.P.map((p, i) => ({ p, bone: g.bones[i], part: g.name }))); return made.map((v, i) => ({ ...v, at: Array.from(m.positions.slice(i * 3, i * 3 + 3)) })); })();
const flown = (lift, u) => { const M = E.parrotPose(SCOUT, lift, u / BIRD.BEAT, 0); return bird.map(v => ({ ...v, at: move(M[v.bone], v.at) })); };
const reach = (l, a) => [Math.min(...l.map(v => v.at[a])), Math.max(...l.map(v => v.at[a]))], open = v => /^(cover|second|primary)/.test(v.part);

test('the parrot is painted on the sheet of the Maya and drawn in one go with his scout', () => {
    for (const q of FINE) for (const g of BIRD.build(q)) { assert.ok(F.SHEETS.maya.rects[g.chart], g.chart); assert.ok(finite(g.P.flat()) && finite(g.NN.flat()) && finite(g.T.flat()) && g.T.flat().every(x => x >= 0 && x <= 1), g.name + ' at ' + q); assert.ok(g.I.flat().every(i => i >= 0 && i < g.P.length), g.name); }
    const tris = q => BIRD.build(q).reduce((n, g) => n + g.I.length, 0); assert.ok(tris(1) < 2600 && tris(.5) < 800 && tris(.34) < 300, FINE.map(tris).join(' '));
    assert.ok(!BIRD.build(.34).some(g => /^(cover|second|primary)/.test(g.name)), 'on the whole map he sits, and has no open wings');
    const parts = E.parts(SCOUT, {}), him = parts.find(p => p.kind === 'cardParrot'), man = parts.find(p => p.kind === 'cardFigure'); for (const k of ['tex', 'team', 'accent', 'blend']) assert.equal(him[k], man[k], k);
    const bones = new Set([...him.vertexBones, ...man.vertexBones, 'body']); assert.ok(bones.size <= U.MAX_BONES, bones.size + ' bones');
    assert.deepEqual([...new Set(him.vertexBones)].sort(), Object.keys(E.parrotPose(SCOUT, .5, 1, 0)).sort(), 'each of his bones is moved, and no other');
    for (const k of KEYS) if (k !== SCOUT) assert.ok(!E.parts(k, {}).some(p => p.kind === 'cardParrot'), k);
});

test('sitting, he stands on the shoulder with his wings folded; flying, the folded ones are gone', () => {
    const sits = flown(0, 0), man = mesh(SCOUT), toes = reach(sits.filter(v => /^toe/.test(v.part)), 1)[0], under = []; for (let i = 0; i < man.positions.length; i += 3) if (Math.hypot(man.positions[i] - 60 * K, man.positions[i + 2]) < 9 * K && man.names[i / 3] === 'armL') under.push(man.positions[i + 1]);
    assert.ok(Math.abs(toes - Math.max(...under)) < 5 * K, 'his toes ' + (toes / K).toFixed(1) + ', the shoulder ' + (Math.max(...under) / K).toFixed(1));
    const size = l => Math.max(...[0, 1, 2].map(a => { const [lo, hi] = reach(l, a); return hi - lo; }));
    for (const s of [-1, 1]) assert.ok(size(sits.filter(v => open(v) && v.p[0] * s > 0)) < .02, 'the open wings are drawn in'); const fold = l => l.filter(v => v.bone === 'parrotFold'), trunk = l => l.filter(v => v.part === 'body');
    assert.ok(size(fold(sits)) > .25); for (const u of [0, 1.5, 3, 4.5]) { const f = flown(1, u); assert.ok(size(f.filter(open)) > .4, 'spread at ' + u); for (const a of [0, 1, 2]) { const [lo, hi] = reach(fold(f), a), [b, c] = reach(trunk(f), a); assert.ok(lo > b && hi < c, 'the folded wings are inside him'); } }
});

test('the wing beats like a wing: up, down with the tip bent up, and up again with the hand hanging', () => {
    const tip = u => { const l = flown(1, u), m = f => { const v = l.filter(f); return v.reduce((a, x) => a + x.at[1], 0) / v.length / K / BIRD.SIZE; }; b = m(v => v.part === 'body'); return { wrist: m(v => /^cover/.test(v.part) && Math.abs(v.p[0]) > 40 && Math.abs(v.p[0]) < 50) - b, tip: m(v => /^primary/.test(v.part) && Math.abs(v.p[0]) > 80) - b }; };      // from the middle of his body, in his own units
    const top = tip(0), down = tip(1.7), low = tip(3.9), up = tip(5);
    assert.ok(top.tip > top.wrist + 20 && top.wrist > 20, 'above him'); assert.ok(low.wrist < -15 && low.tip < low.wrist - 15, 'below him'); assert.ok(down.tip > down.wrist + 5, 'coming down, the tips bend up: ' + JSON.stringify(down)); assert.ok(up.wrist > low.wrist + 12 && up.tip < up.wrist - 30, 'going up, the hand hangs: ' + JSON.stringify(up));
    for (const u of [0, 1, 2, 3, 4, 5, 6]) { const M = E.parrotPose(SCOUT, 1, u / BIRD.BEAT, 0), f = [0, 1, 2].map(r => M.parrotHead[8 + r]); assert.ok(Math.abs(f[1]) / Math.hypot(...f) < .12, 'his head stays level at ' + u); }
});

// Seen from above a macaw's wings begin right behind the head (asp67, 29 December 2026: "too far back").
test('the open wings begin a quarter of the way from his face to his rump, and fan out along their front edge', () => {
    const made = BIRD.build(1), z = f => made.filter(g => f.test(g.name)).flatMap(g => g.P), face = Math.max(...z(/^head$/).map(p => p[2])), rump = Math.min(...z(/^body$/).map(p => p[2])), root = Math.max(...z(/^cover/).filter(p => Math.abs(p[0]) < 10).map(p => p[2]));
    const down = (face - root) / (face - rump); assert.ok(down > .18 && down < .32, 'they begin at ' + down.toFixed(2));
    // A blue-and-yellow macaw spread out: its wing tip lies about 35 of these units behind the front edge.
    const wrist = Math.max(...z(/^cover/).map(p => p[2])), tips = z(/^primary/), far = Math.max(...tips.map(p => Math.abs(p[0]))), tip = tips.find(p => Math.abs(p[0]) === far); assert.ok(wrist - tip[2] < 30, 'the outermost tip lies ' + (wrist - tip[2]).toFixed(0) + ' behind the front edge');
});

test('he takes off and lands without a jump', () => {
    let last = null, worst = 0, where = ''; for (let i = 0; i <= 150; i++) { const s = i / 60, l = flown(Math.min(1, s * .9), s * BIRD.BEAT); if (last) l.forEach((v, n) => { const d = Math.hypot(...v.at.map((x, a) => x - last[n].at[a])); if (d > worst) { worst = d; where = v.part + ' at ' + s.toFixed(2); } }); last = l; }
    assert.ok(worst < .26, worst.toFixed(3) + ' ' + where);
});
