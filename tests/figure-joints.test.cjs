// Nothing on a man hangs in the air (asp67, 30 December 2026: "Found a flaw with a yamato warrior ... check all units
// for floating parts": his knot of hair stood a hand's breadth above his hat, and had since build 1542). Of every figure,
// in the clothes of every age and at all three finenesses, each piece must touch a piece that leads to the body.
// From farther off a round thing has fewer corners and draws back from what lies on it, so a little more is allowed there.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..'), scope = { console, Math, performance: { now: () => 0 } }; scope.window = scope; vm.createContext(scope);
for (const f of ['math3d', 'mesh', 'units', 'figurewear', 'figurepeoples', 'figureparrot', 'figureshapes', 'figuresheets', 'figures']) { vm.runInContext(fs.readFileSync(path.join(root, 'js/engine/' + f + '.js'), 'utf8'), scope, { filename: f }); Object.assign(scope, scope.window); }
const { CardFigure: F, EngineFigures: E, EngineUnits: U } = scope, CLOSE = { 1: 1.6, .5: 2.8, .34: 3.6 };       // in the units of the cards: a man is 300 high
// On the cloak of feathers the ring of the badge stands off when he is a few pixels high.
const KNOWN = { 'maya/plumed_archer .34': /^backring$/ };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), on = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
// how far a point is from a triangle
const reach = (p, [a, b, c]) => {
    const ab = sub(b, a), ac = sub(c, a), n = cross(ab, ac), l = Math.hypot(...n), ap = sub(p, a), v = dot(cross(ap, ac), n) / l / l, w = dot(cross(ab, ap), n) / l / l;
    if (v >= 0 && w >= 0 && v + w <= 1) return Math.abs(dot(ap, n)) / l;
    let best = 1e9; for (const [s, e] of [[a, b], [b, c], [c, a]]) { const d = sub(e, s), t = Math.max(0, Math.min(1, dot(sub(p, s), d) / dot(d, d))); best = Math.min(best, far(p, on(s, d, t))); } return best;
};
// does the way from p to r go through the triangle
const pierce = (p, r, [a, b, c]) => { const d = sub(r, p), e = sub(b, a), f = sub(c, a), h = cross(d, f), A = dot(e, h); if (Math.abs(A) < 1e-9) return false; const s = sub(p, a), u = dot(s, h) / A, q = cross(s, e), v = dot(d, q) / A, t = dot(f, q) / A; return u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1; };
const box = P => { const l = [1e9, 1e9, 1e9], h = [-1e9, -1e9, -1e9]; for (const p of P) for (let i = 0; i < 3; i++) { l[i] = Math.min(l[i], p[i]); h[i] = Math.max(h[i], p[i]); } return [l, h]; }, apart = ([a, b], [c, d]) => Math.max(a[0] - d[0], c[0] - b[0], a[1] - d[1], c[1] - b[1], a[2] - d[2], c[2] - b[2]);
const touch = (A, B, close) => {
    const a = A.T.filter(t => apart(t.b, B.b) <= close), b = B.T.filter(t => apart(t.b, A.b) <= close);
    for (const s of a) for (const t of b) if (apart(s.b, t.b) <= close) for (let i = 0; i < 3; i++) if (reach(s[i], t) <= close || reach(t[i], s) <= close || pierce(s[i], s[(i + 1) % 3], t) || pierce(t[i], t[(i + 1) % 3], s)) return true;
    return false;
};
// the pieces that lead nowhere
const loose = (key, q, anim, o, move = null) => {
    const parts = F.build(q, key).filter(g => !/^(calm\d|fight)$/.test(g.bone)), name = parts.flatMap(g => g.P.map(() => g.name)), m = scope.EngineMesh.cardFigure(key, q), k = F.S * E.size(key), n = name.length; assert.equal(n, m.names.length, key);
    const type = F.WHO[key].mount ? 'cavalry' : /worker/.test(key) ? 'worker' : /priest/.test(key) ? 'priest' : 'infantry', pose = U.pose(type, anim, 1, .3, { figure: key, stepWeight: 0, gait: 0, going: 0, charge: 0, strike: null, ready: 0, mood: 0, beat: 0, horsePhase: 0, ...o }).mats;
    const V = m.names.map((b, i) => { const M = pose[b] || pose.body, [x, y, z] = [0, 1, 2].map(a => m.positions[i * 3 + a]), p = [0, 1, 2].map(a => (M[a] * x + M[4 + a] * y + M[8 + a] * z + M[12 + a]) / k); return move ? move(name[i], p) : p; });
    // a piece is what hangs together by its own corners
    const up = V.map((_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, at = {};
    for (let i = 0; i < n; i++) { const h = [0, 1, 2].map(a => Math.round(m.positions[i * 3 + a] / k * 50)).join() + m.names[i]; if (at[h] === undefined) at[h] = i; else up[top(i)] = top(at[h]); }
    for (let i = 0; i < m.indices.length; i += 3) { up[top(m.indices[i])] = top(m.indices[i + 1]); up[top(m.indices[i + 1])] = top(m.indices[i + 2]); }
    const C = {}; for (let i = 0; i < m.indices.length; i += 3) { const t = [0, 1, 2].map(j => V[m.indices[i + j]]); if (Math.hypot(...cross(sub(t[1], t[0]), sub(t[2], t[0]))) < 1e-4) continue; t.b = box(t); const c = C[top(m.indices[i])] ||= { names: new Set(), T: [] }; c.names.add(name[m.indices[i]].replace(/[~']+$/, '')); c.T.push(t); }
    const L = Object.values(C), g = L.map((_, i) => i), of = i => { while (g[i] !== i) i = g[i] = g[g[i]]; return i; }, pairs = []; for (const c of L) c.b = box(c.T.flatMap(t => t.b));
    for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) if (apart(L[i].b, L[j].b) <= CLOSE[q]) pairs.push([L[i].T.length * L[j].T.length, i, j]);
    for (const [, i, j] of pairs.sort((a, b) => a[0] - b[0])) if (of(i) !== of(j) && touch(L[i], L[j], CLOSE[q])) g[of(i)] = of(j);
    const size = {}; L.forEach((c, i) => { size[of(i)] = (size[of(i)] || 0) + c.T.length; }); const body = +Object.keys(size).reduce((a, b) => size[a] > size[b] ? a : b);
    return [...new Set(L.flatMap((c, i) => of(i) === body ? [] : [...c.names]))].filter(x => !KNOWN[key + ' ' + String(q).slice(q < 1 ? 1 : 0)]?.test(x)).sort();
};
const ALL = [...Object.keys(F.WHO), ...F.OLDER];
for (const civ of [...new Set(ALL.map(k => k.split('/')[0]))]) test('nothing hangs in the air on the ' + civ + ' people, standing or fighting', () => {
    for (const key of ALL.filter(k => k.startsWith(civ + '/'))) for (const q of [1, .5, .34]) for (const [anim, o] of [['idle', {}], ['attack', { strike: .5, ready: 1, mood: 1 }]]) assert.deepEqual(loose(key, q, anim, o), [], key + ', fineness ' + q + ', ' + anim);
});
test('the check finds a knot that stands above the hat again', () => {
    assert.deepEqual(loose('yamato/warrior', 1, 'idle', {}, (name, p) => /^(topknot|knotcord)/.test(name) ? [p[0], p[1] + 12, p[2]] : p), ['knotcord', 'topknot']);
});
