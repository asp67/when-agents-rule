// Nobody can be looked through (asp67, 29 December 2026: "Check for places where textures don't show").
// The engine draws only the front of a surface; where one sees the back of it first, what is behind the man
// shows through him: an open sleeve, the inside of a hood. Looked for with a small depth picture, from eight
// sides and two heights, of everybody as he stands and as he fights.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..'), scope = { console, Math, performance: { now: () => 0 } }; scope.window = scope; vm.createContext(scope);
for (const f of ['math3d', 'mesh', 'units', 'figurewear', 'figurepeoples', 'figureparrot', 'figureshapes', 'figuresheets', 'figures']) { vm.runInContext(fs.readFileSync(path.join(root, 'js/engine/' + f + '.js'), 'utf8'), scope, { filename: f }); Object.assign(scope, scope.window); }
const { CardFigure: F, EngineFigures: E, EngineUnits: U } = scope, STEP = 3, W = 200, H = 170, DEEP = 8;
// the most pixels of one piece's inside that can be seen, and which piece; `without`: pieces left out
const through = (key, anim, o, without = null) => {
    const m = scope.EngineMesh.cardFigure(key, 1), k = F.S * E.size(key), part = []; for (const g of F.build(1, key)) if (!/^(calm\d|fight)$/.test(g.bone)) for (let i = 0; i < g.P.length; i++) part.push(g.name); assert.equal(part.length, m.names.length);
    const type = F.WHO[key].mount ? 'cavalry' : /priest/.test(key) ? 'priest' : /archer|crossbow/.test(key) ? 'ranged' : /worker/.test(key) ? 'worker' : 'infantry', pose = U.pose(type, anim, 1, .3, { figure: key, stepWeight: 0, gait: 0, charge: 0, strike: null, ready: 0, beat: 0, horsePhase: 0, going: 0, ...o }).mats;
    const V = m.names.map((n, i) => { const M = pose[n], p = [0, 1, 2].map(a => m.positions[i * 3 + a]); return [0, 1, 2].map(a => (M ? M[a] * p[0] + M[4 + a] * p[1] + M[8 + a] * p[2] + M[12 + a] : p[a]) / k); });
    let worst = [0, ''];
    for (const pitch of [.1, .7]) for (let y = 0; y < 8; y++) {
        const a = y * Math.PI / 4 + .2, ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(pitch), sp = Math.sin(pitch), Q = V.map(([x, h, z]) => { const X = x * ca - z * sa, Z = x * sa + z * ca; return [X / STEP + W / 2, (h * cp - Z * sp) / STEP + 35, h * sp + Z * cp]; });
        const D = new Float32Array(W * H).fill(-1e9), front = new Float32Array(W * H).fill(-1e9), B = new Int32Array(W * H).fill(-1);
        for (let t = 0; t < m.indices.length; t += 3) {
            const g = part[m.indices[t]]; if (without && without.test(g)) continue; const p = Q[m.indices[t]], q = Q[m.indices[t + 1]], r = Q[m.indices[t + 2]], A = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]); if (Math.abs(A) < 1e-9) continue;
            for (let Y = Math.max(0, Math.ceil(Math.min(p[1], q[1], r[1]) - .01)); Y <= Math.min(H - 1, Math.max(p[1], q[1], r[1]) + .01); Y++) for (let X = Math.max(0, Math.ceil(Math.min(p[0], q[0], r[0]) - .01)); X <= Math.min(W - 1, Math.max(p[0], q[0], r[0]) + .01); X++) {
                const u = ((q[0] - X) * (r[1] - Y) - (r[0] - X) * (q[1] - Y)) / A, v = ((r[0] - X) * (p[1] - Y) - (p[0] - X) * (r[1] - Y)) / A, n = 1 - u - v; if (u < -.004 || v < -.004 || n < -.004) continue;
                const d = u * p[2] + v * q[2] + n * r[2], c = Y * W + X; if (A > 0 && d > front[c]) front[c] = d; if (d > D[c]) { D[c] = d; B[c] = A > 0 ? -1 : t; } } }
        const seen = {}; for (let c = 0; c < B.length; c++) if (B[c] >= 0 && D[c] - front[c] > DEEP) { const g = part[m.indices[B[c]]]; seen[g] = (seen[g] || 0) + 1; if (seen[g] > worst[0]) worst = [seen[g], g + ', side ' + y + ', height ' + pitch]; }
    }
    return worst;
};
for (const civ of [...new Set(Object.keys(F.WHO).map(k => k.split('/')[0]))]) test('nobody of the ' + civ + ' people can be looked through, standing or fighting', () => {
    for (const key of [...Object.keys(F.WHO), ...F.OLDER.filter(k => !/bronze/.test(k))].filter(k => k.startsWith(civ + '/'))) for (const [anim, o] of [['idle', {}], ['attack', { strike: .85, ready: 1, mood: 1 }]]) { const [n, where] = through(key, anim, o); assert.ok(n <= 8, key + ', ' + anim + ': ' + n + ' pixels into ' + where); }
});
test('and the search would find such a place: without the linings and lids there are plenty', () => {
    const open = ['roman/legionary', 'maya/jaguar_warrior', 'yamato/samurai', 'greek/champion'].map(key => through(key, 'idle', {}, /~$/)); assert.ok(open.every(o => o[0] > 0) && Math.max(...open.map(o => o[0])) > 40, JSON.stringify(open));
});
