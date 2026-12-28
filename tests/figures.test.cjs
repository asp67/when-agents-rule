// The units drawn after their cards (js/engine/figures.js, figureshapes.js, figuresheets.js).
// Pictures only, so what is held here is what an eye would trip over: a hole in a shape, a piece
// without its painting, a bone nobody moves, and the walk. At the game's double speed the first
// walk took seven steps a second and threw the head about; the measure of the new one is below.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');

const index = read('index.html'), at = n => index.indexOf('js/engine/' + n + '.js?');
const scope = { console, Math, performance: { now: () => 0 } }; scope.window = scope; vm.createContext(scope);
for (const f of ['math3d', 'mesh', 'units', 'figureshapes', 'figuresheets', 'figures']) { vm.runInContext(read('js/engine/' + f + '.js'), scope, { filename: f }); Object.assign(scope, scope.window); }
const { CardFigure: F, EngineFigures: E, EngineUnits: U } = scope, KEYS = Object.keys(F.WHO), FINE = [1, .5, .34];
const finite = a => a.every(Number.isFinite), foot = KEYS.filter(k => !F.WHO[k].mount), mounted = KEYS.filter(k => F.WHO[k].mount);

test('the page loads the shapes, the sheet and the figures in that order, after the units', () => {
    assert.ok(at('units') > 0 && at('units') < at('figureshapes') && at('figureshapes') < at('figuresheets') && at('figuresheets') < at('figures') && at('figures') < at('gamerenderer'));
});

test('seven Roman foot soldiers and a horseman have a figure; trebuchets and the other peoples keep their models', () => {
    assert.equal(foot.length, 7); assert.deepEqual(mounted, ['roman/equites']);
    assert.equal(E.of('roman', 'legionary'), 'roman/legionary');
    for (const [civ, unit] of [['roman', 'trebuchet'], ['roman', 'worker'], ['greek', 'archer']]) assert.equal(E.of(civ, unit), null, civ + ' ' + unit);
});

test('every piece has its place on the sheet, no hole in its shape, and fewer triangles further away', () => {
    const { W, H, rects } = F.SHEETS.roman;
    for (const [n, [x, y, w, h]] of Object.entries(rects)) assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= W && y + h <= H, n);
    const all = Object.entries(rects);
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) { const [a, [x, y, w, h]] = all[i], [b, [u, v, s, t]] = all[j]; assert.ok(x >= u + s || u >= x + w || y >= v + t || v >= y + h, a + ' lies on ' + b); }
    for (const key of KEYS) {
        let before = Infinity;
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
    const b = fs.readFileSync(path.join(root, 'units/roman.webp')); assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP');
    assert.ok(b.length > 2e5 && b.length < 1e6, b.length + ' bytes');
    const x = b.indexOf('VP8X'); assert.ok(x > 0, 'with an alpha channel');
    assert.deepEqual([1 + b.readUIntLE(x + 12, 3), 1 + b.readUIntLE(x + 15, 3)], [F.SHEETS.roman.W, F.SHEETS.roman.H]);
    assert.match(read('serve.cjs'), /'\.webp': 'image\/webp'/);
});

// A pose moves every bone its figure hangs on, and none of it is ever not a number.
const MOVES = [['idle', {}], ['walk', { stepWeight: 1, gait: 0, going: 6 }], ['walk', { stepWeight: 1, gait: 2, going: 12 }], ['walk', { stepWeight: 1, gait: 2, going: 12, charge: 1 }],
    ...[0, .14, .4, .82, .995].map(strike => ['attack', { strike, ready: 1, stepWeight: 0 }])];
const pose = (key, anim, t, o) => U.pose(F.WHO[key].mount ? 'cavalry' : 'swordsman', anim, t, .3, { figure: key, stepWeight: 0, gait: 0, charge: 0, strike: null, ready: 0, beat: 0, horsePhase: 0, going: 0, ...o });
test('every bone of a figure is moved, in every pose', () => {
    for (const key of KEYS) {
        const bones = new Set(F.build(1, key).flatMap(g => g.bones || [g.bone]).filter(Boolean)); assert.ok(bones.size >= 8, key + ': ' + [...bones]);
        for (const [anim, o] of MOVES) for (const t of [0, .37, 1.9]) {
            const m = pose(key, anim, t, o).mats;
            for (const b of bones) assert.ok(m[b], key + ' ' + anim + ': nothing moves ' + b);
            for (const [b, v] of Object.entries(m)) assert.ok(finite([...v]), key + ' ' + anim + ' ' + JSON.stringify(o) + ': ' + b);
        }
    }
});

// What the first walk got wrong at double speed: seven steps a second, a head thrown up and down
// at 273 pixels of the card a second. A man covers 6 units a second at 1x and 12 at 2x.
test('at double speed a figure takes fewer than four steps a second, and its head sails along', () => {
    const track = (key, v, gait) => {       // two seconds of the head's height and side, in the card's pixels
        const mount = F.WHO[key].mount, out = [], up = mount ? F.SEAT[0] : 0;
        for (let i = 0; i < 240; i++) {
            const s = i / 120, r = pose(key, 'walk', s, { stepWeight: 1, gait, going: v, beat: v * s * 2 * Math.PI / E.stride(v), horsePhase: v * s / E.cycle(v) }), m = r.mats.head, y = 230 + up;
            out.push([(m[4] * y * F.S + m[12]) / F.S, (m[5] * y * F.S + m[13] + r.bob) / F.S]);
        }
        const fast = j => Math.max(...out.slice(1).map((p, i) => Math.abs(p[j] - out[i][j]) * 120)), span = j => Math.max(...out.map(p => p[j])) - Math.min(...out.map(p => p[j]));
        return { side: fast(0), up: fast(1), rise: span(1) };
    };
    for (const [v, most] of [[6, 3.4], [12, 3.8]]) assert.ok(2 * v / E.stride(v) < most, v + ': ' + 2 * v / E.stride(v) + ' steps a second');
    for (const v of [12.6, 25.2]) assert.ok(v / E.cycle(v) < 2.3, v + ': ' + v / E.cycle(v) + ' strides a second');
    for (const key of KEYS) { const h = F.WHO[key].mount ? track(key, 25.2, 3) : track(key, 12, 2), say = key + ' ' + JSON.stringify(h); assert.ok(h.up < 90 && h.side < 90 && h.rise < (F.WHO[key].mount ? 12 : 8), say); }
});

// Where a point of the shape stands in a pose, in the card's pixels.
const placed = (m, p, r) => [0, 1, 2].map(i => (m[i] * p[0] * F.S + m[4 + i] * p[1] * F.S + m[8 + i] * p[2] * F.S + m[12 + i]) / F.S + (i === 1 ? (r.bob || 0) / F.S : 0));

// The first walk had every arm a quarter of a cycle beside its foot, which looks wrong to anybody
// and nobody can say why. An arm goes forward with the foot of the other side.
test('each arm swings with the foot of the other side', () => {
    const lag = (a, b) => {                 // how far a runs behind b, in degrees, by their first harmonic
        const at = l => { let c = 0, s = 0; l.forEach((v, i) => { c += v * Math.cos(2 * Math.PI * i / l.length); s += v * Math.sin(2 * Math.PI * i / l.length); }); return Math.atan2(s, c); };
        return ((at(a) - at(b)) * 180 / Math.PI + 720) % 360;
    };
    for (const key of KEYS.filter(k => !F.WHO[k].mount)) for (const gait of [0, 2]) {
        const hand = { L: [], R: [] }, foot = { L: [], R: [] };
        for (let i = 0; i < 48; i++) { const r = pose(key, 'walk', 0, { stepWeight: 1, gait, beat: i / 48 * 2 * Math.PI }); for (const [k, x] of [['L', 1], ['R', -1]]) { hand[k].push(placed(r.mats['arm' + k], [92 * x, 96, 8], r)[2]); foot[k].push(placed(r.mats['foot' + k], [41 * x, 10, 0], r)[2]); } }
        for (const k of ['L', 'R']) { const d = lag(hand[k], foot[k]); assert.ok(d > 145 && d < 215, key + ' gait ' + gait + ', ' + k + ': ' + d.toFixed(0) + ' degrees'); }
    }
});

// The pony goes as the other horses do: knees bend, hooves on the ground stay on it, none goes
// under it, and nothing comes apart at a joint.
test('a pony bends its knees, and keeps its hooves on the ground and its legs in one piece', () => {
    const L = F.LEGS, H = F.H, angle = m => Math.atan2(m[6], m[5]);
    for (const [gait, going, bend] of [[0, 3, 20], [1, 6, 45], [2, 12.6, 55], [3, 25.2, 65]]) {
        const most = { F: 0, B: 0 }; let low = 9, down = 0;
        for (let i = 0; i < 48; i++) {
            const r = pose('roman/equites', 'walk', 0, { stepWeight: 1, gait, going, horsePhase: i / 48 }), rock = m => { const c = Math.cos(r.pitch || 0), s = Math.sin(r.pitch || 0), R = U.ROCK_Y / F.S; return ([x, y, z]) => [x, R + (y - R) * c - z * s, (y - R) * s + z * c]; };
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

// An army that wears one face is eerie. Each man has one of three, always the same, and all of them
// the same grim one in a fight; whatever is not worn is put away inside the head.
test('three friendly faces, one to a man, and one for a fight', () => {
    const FACES = ['calm', 'calm2', 'calm3', 'fight'], worn = (ph, t, o) => { const m = U.pose('swordsman', 'walk', t, ph, { figure: 'roman/legionary', stepWeight: 1, gait: 1, charge: 0, strike: null, ready: 0, beat: t, going: 9, ...o }).mats; return FACES.filter(f => Math.hypot(m[f][0], m[f][1], m[f][2]) > .9); };
    const seen = { calm: 0, calm2: 0, calm3: 0 };
    for (let i = 0; i < 60; i++) {
        const ph = i * 1.37 % 6.28, w = worn(ph, 0, {});           // the phases the game hands out
        assert.equal(w.length, 1); seen[w[0]]++;
        assert.deepEqual(worn(ph, 3.3, {}), w, 'he keeps his face'); assert.deepEqual(worn(ph, 1, { charge: 1 }), ['fight']);
    }
    for (const [f, n] of Object.entries(seen)) assert.ok(n >= 12, f + ' on ' + n + ' of 60');
});
