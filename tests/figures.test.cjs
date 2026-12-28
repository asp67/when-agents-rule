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
for (const f of ['math3d', 'mesh', 'units', 'figurewear', 'figureshapes', 'figuresheets', 'figures']) { vm.runInContext(read('js/engine/' + f + '.js'), scope, { filename: f }); Object.assign(scope, scope.window); }
const { CardFigure: F, EngineFigures: E, EngineUnits: U } = scope, KEYS = Object.keys(F.WHO), FINE = [1, .5, .34];
const finite = a => a.every(Number.isFinite), foot = KEYS.filter(k => !F.WHO[k].mount), mounted = KEYS.filter(k => F.WHO[k].mount);

test('the page loads the shapes, the sheet and the figures in that order, after the units', () => {
    assert.ok(at('units') > 0 && at('units') < at('figurewear') && at('figurewear') < at('figureshapes') && at('figureshapes') < at('figuresheets') && at('figuresheets') < at('figures') && at('figures') < at('gamerenderer'));
});

// A people is drawn after its cards or it is not: a mix of two styles in one army looks like a mistake.
const PEOPLES = ['roman', 'egyptian'], sheetOf = key => F.SHEETS[key.split('/')[0]];
test('every unit the Romans and the Egyptians can train has a figure, but the trebuchet; the other peoples keep their models', () => {
    const rules = {}; vm.createContext(rules);
    vm.runInContext(['units', 'civilizations', 'buildings'].map(f => read('js/' + f + '.js')).join('\n') + '\n;this.trained = civ => [...new Set(Object.values(BUILDING_DEFS).filter(b => !BUILDING_TRAIN_TIERS[b.id]).flatMap(b => b.trainOptions || []).concat(Object.keys(BUILDING_TRAIN_TIERS).flatMap(b => ["stone", "neolithic", "bronze", "iron"].flatMap(age => getTrainOptionsForBuilding(b, age, civ)))))];', rules);
    const have = civ => KEYS.filter(k => k.startsWith(civ + '/')).map(k => k.split('/')[1]).sort();
    for (const civ of PEOPLES) assert.deepEqual(have(civ), Array.from(rules.trained(civ)).filter(u => u !== 'trebuchet').sort(), civ);
    assert.deepEqual(mounted.slice().sort(), ['egyptian/horse_carriage', 'egyptian/scout_cavalry', 'roman/equites', 'roman/heavy_cavalry', 'roman/scout_cavalry']); assert.equal(KEYS.length, foot.length + 5);
    assert.equal(E.of('roman', 'legionary'), 'roman/legionary');
    for (const [civ, unit] of [['roman', 'trebuchet'], ['egyptian', 'trebuchet'], ['egyptian', 'legionary'], ['greek', 'archer'], ['viking', 'worker']]) assert.equal(E.of(civ, unit), null, civ + ' ' + unit);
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
            assert.ok(tris < before && tris < (F.WHO[key].mount ? 9000 : 6500), key + ' at ' + q + ': ' + tris); before = tris;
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
test('at double speed a figure runs as the other units do, and its head sails along', () => {
    const track = (key, v, gait) => {       // two seconds of the head's height and side, in the card's pixels
        const mount = F.WHO[key].mount, out = [], up = F.seatOf(F.WHO[key])[0], S = F.S * E.size(key);
        for (let i = 0; i < 240; i++) {
            const s = i / 120, r = pose(key, 'walk', s, { stepWeight: 1, gait, going: v, beat: v * s * 2 * Math.PI / E.stride(v), horsePhase: v * s / E.cycle(v) }), m = r.mats.head, y = 230 + up;
            out.push([(m[4] * y * S + m[12]) / S, (m[5] * y * S + m[13] + r.bob) / S]);
        }
        const fast = j => Math.max(...out.slice(1).map((p, i) => Math.abs(p[j] - out[i][j]) * 120)), span = j => Math.max(...out.map(p => p[j])) - Math.min(...out.map(p => p[j]));
        return { side: fast(0), up: fast(1), rise: span(1) };
    };
    assert.ok(2 * 6 / E.stride(6) < 3.4, 'a calm walk at 1x');
    for (const v of [10, 12, 15]) for (const g of [1, 2]) assert.ok(Math.abs(E.stride(v) / U.footStride(g, v) - 1) < .06, v + ': ' + E.stride(v) + ' for ' + U.footStride(g, v));
    for (const v of [12.6, 25.2]) assert.ok(v / E.cycle(v) < 2.3, v + ': ' + v / E.cycle(v) + ' strides a second');
    for (const key of KEYS) { const h = F.WHO[key].mount ? track(key, 25.2, 3) : track(key, 12, 2), say = key + ' ' + JSON.stringify(h); assert.ok(h.up < 90 && h.side < 90 && h.rise < (F.WHO[key].mount ? 12 : 8), say); }
});

// Where a point of the shape stands in a pose, in the card's pixels.
const placed = (m, p, r, S = F.S) => [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + (m[12 + i] + (i === 1 ? r.bob || 0 : 0)) / S);

// What the second got wrong: one foot was always on the ground, and as legs this short cannot take
// long steps, it slid. A runner is in the air between his steps, and draws his heel up behind.
test('running, he leaves the ground between his steps and the heel comes up behind; walking, a foot stays down', () => {
    for (const key of ['roman/legionary', 'egyptian/militia', 'roman/worker']) for (const [gait, going, air, heel] of [[0, 6, [0, .1], [14, 28]], [1, 12, [.15, .7], [45, 75]], [2, 12, [.3, .7], [60, 90]]]) {
        const Y = { L: [], R: [] }, Z = { L: [], R: [] }, heels = [], n = 120;
        for (let i = 0; i < n; i++) { const r = pose(key, 'walk', 0, { stepWeight: 1, gait, going, beat: i / n * 2 * Math.PI }); for (const [k, x] of [['L', 1], ['R', -1]]) { const p = [-34, 34].map(z => placed(r.mats['foot' + k], [41 * x, 2, z], r, F.S * E.TALL)); Y[k].push(Math.min(p[0][1], p[1][1])); heels.push(p[0][1]); Z[k].push(placed(r.mats['foot' + k], [41 * x, 20, 0], r, F.S * E.TALL)); } }
        const low = Math.min(...Y.L, ...Y.R), up = Math.max(...heels) - low, flight = Y.L.filter((y, i) => y > low + 2 && Y.R[i] > low + 2).length / n, say = key + ' gait ' + gait + ': ';
        assert.ok(low > -4, say + 'a boot ' + low.toFixed(1) + ' in the ground'); assert.ok(flight >= air[0] && flight <= air[1], say + 'in the air ' + flight.toFixed(2)); assert.ok(up > heel[0] && up < heel[1], say + 'a heel comes up ' + up.toFixed(0));
        const top = Z.L.reduce((a, p) => p[1] > a[1] ? p : a); if (gait) assert.ok(top[2] < 0, say + 'it is highest behind him, at ' + top[2].toFixed(0));
        const far = Math.max(...Z.L.map(p => Math.abs(p[2]))); assert.ok(far < 62, say + 'and no foot comes out from under him: ' + far.toFixed(0));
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
    assert.equal(F.OLDER.length, 12); assert.ok(F.OLDER.every(k => !KEYS.includes(k)), 'they are nobody\'s units');
    for (const civ of PEOPLES) for (const unit of ['worker', 'militia']) {
        const looks = ['stone', 'neolithic', 'bronze', 'iron'].map(age => { const key = E.of(civ, unit, age); return F.build(1, key).filter(g => g.bone === 'held').map(g => g.chart || g.name).sort().join(); });
        assert.equal(new Set(looks).size, 4, civ + ' ' + unit + ': ' + looks.join(' | '));
        assert.equal(E.of(civ, unit, 'iron'), civ + '/' + unit); assert.equal(E.of(civ, unit), civ + '/' + unit, 'a unit remembered in the fog tells nothing');
        const rest = age => F.build(1, E.of(civ, unit, age)).filter(g => g.bone !== 'held').map(g => g.name).join(); assert.equal(rest('stone'), rest('iron'), 'the man himself stays who he is');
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
        for (const tip of [bow[0], bow[bow.length - 1]]) { const d = sub(tip, nock); for (let i = 0; i < m.indices.length; i += 3) { const t = [0, 1, 2].map(j => m.indices[i + j]), n = m.names[t[0]]; if (!/^(armL|body|head)$/.test(n)) continue;
            const [p, q, s] = t.map(j => go(r[n], P(j))), e = sub(q, p), f = sub(s, p), h = F.cross(d, f), det = dot(e, h); if (Math.abs(det) < 1e-12) continue; const o = sub(nock, p), u = dot(o, h) / det, Q = F.cross(o, e), v = dot(d, Q) / det, w = dot(f, Q) / det; if (u >= 0 && v >= 0 && u + v <= 1 && w > .02 && w < .98) hit[n] = 1; } }
        return Object.keys(hit).join(); };
    for (const key of ['roman/archer', 'roman/elite_archer', 'egyptian/elite_archer']) {
        for (const [anim, o] of [['idle', {}], ...[0, 1, 2].flatMap(gait => [0, 1.57, 3.14, 4.71].map(beat => ['walk', { stepWeight: 1, gait, going: gait ? 12 : 6, beat }]))]) assert.equal(cuts(key, pose(key, anim, .8, o).mats), '', key + ' ' + anim + ' ' + JSON.stringify(o));
        assert.equal(cuts(key, pose(key, 'shoot', 1, { strike: .4, ready: 1 }).mats), '', key + ' aims'); for (const strike of [.1, .6, .8, .95]) assert.ok(!cuts(key, pose(key, 'shoot', 1, { strike, ready: 1 }).mats).includes('armL'), key + ' draws at ' + strike);
    }
    // and the measure does find one, where there is one: the bow moved sideways into the arm
    const r = pose('roman/archer', 'idle', .8, {}).mats; let found = false;
    for (let x = 0; x < .4 && !found; x += .02) { const m = Object.fromEntries(Object.entries(r).map(([k, v]) => { v = [...v]; if (k === 'bow' || k === 'nock') v[12] += x; return [k, v]; })); found = cuts('roman/archer', m).includes('armL'); }
    assert.ok(found, 'the measure is blind');
});

// The first beards began under the chin, and there the collar swallowed them.
test('a beard begins under the mouth, stands before the face and hangs over the collar', () => {
    const bearded = KEYS.filter(k => F.WHO[k].beard); assert.ok(bearded.length >= 10);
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
    for (const key of KEYS.filter(k => !F.WHO[k].mount)) for (const gait of [0, 2]) {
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

test('the wheels of a chariot roll over the ground, and its cab does not rock', () => {
    const key = 'egyptian/horse_carriage', r = F.CART.R * F.H * F.S, go = stride => pose(key, 'walk', 0, { stepWeight: 1, gait: 2, going: 12.6, stride, horsePhase: stride / E.cycle(12.6) });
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
test('a man on foot is as tall as the old models, helmet to helmet, and no head is the biggest for want of one', () => {
    const skull = n => n === 'head' || n === 'calm', top = key => span(key, skull, 1)[1];     // not the tip of a pilum
    for (const key of foot) assert.ok(top(key) > 1.68 && top(key) < 2.15, key + ' is ' + top(key).toFixed(2) + ' tall');
    // room: slice by slice, without crest and feather, at the size it is drawn
    const room = key => {
        const P = F.build(1, key).filter(g => (g.bone === 'head' || g.bone === 'calm') && !/crest|feather/.test(g.name)).flatMap(g => g.P), wide = (L, i) => Math.max(...L.map(p => p[i])) - Math.min(...L.map(p => p[i]));
        let v = 0; for (let y = 150; y < 330; y += 4) { const L = P.filter(p => Math.abs(p[1] - y) < 8); if (L.length > 3) v += wide(L, 0) * wide(L, 2); }
        return v * (F.bare(F.WHO[key]) ? E.BARE : E.HEAD) ** 3;
    };
    const least = Math.min(...foot.filter(k => !F.bare(F.WHO[k])).map(room));
    for (const key of foot.filter(k => F.bare(F.WHO[k]))) assert.ok(room(key) < least, key + ': ' + (room(key) / least).toFixed(2) + ' of the smallest helmet');
});

// The build of the men on the channel's thumbnails: a trunk about as wide as the face, not a barrel.
test('the men on foot are slim, and do not waddle', () => {
    const across = (key, bone, lo, hi) => { const m = mesh(key), k = F.S * E.size(key), v = m.names.map((n, j) => n === bone && m.positions[j * 3 + 1] / k > lo && m.positions[j * 3 + 1] / k < hi ? m.positions[j * 3] / k : null).filter(x => x !== null); return Math.max(...v) - Math.min(...v); };
    for (const key of foot) {
        const wide = across(key, 'body', 80, 118), face = across(key, 'head', 185, 210);
        assert.ok(wide < 1.08 * face, key + ': trunk ' + wide.toFixed(0) + ', head ' + face.toFixed(0)); assert.ok(wide > .65 * face, key + ' is no stick');
        for (const [gait, going] of [[0, 6], [2, 12]]) {
            const x = [], lean = [];
            for (let i = 0; i < 120; i++) { const m = U.pose('swordsman', 'walk', 1, .3, { figure: key, stepWeight: 1, gait, going, charge: 0, strike: null, ready: 0, beat: i / 120 * 2 * Math.PI, horsePhase: 0 }).mats, k = F.S * E.size(key); x.push((m.head[4] * 250 * k + m.head[12]) / k); lean.push(Math.abs(Math.atan2(m.body[4], m.body[5])) * 180 / Math.PI); }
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
    const s = read('js/engine/atmosphere.js'), own = s.match(/mix\(uTint\*([\d.]+) \+ 0\.03, vec3\(([\d.]+)\)/), sun = s.match(/painted \? ([\d.]+) \+ ([\d.]+)\*max\(/);
    assert.ok(own && +own[2] <= 1 && +own[1] <= 1.4, 'no brighter than it is painted'); assert.ok(sun && +sun[1] <= .25 && +sun[1] + +sun[2] <= 1.2, 'and dark on the side away from the sun');
});
