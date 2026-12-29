// CardParrot -- the scarlet macaw of the Maya scout: his shape, and how he sits and flies.
//
// He is made as he flies: forward is +z, up +y, x to either side, in units of his own. On the
// shoulder the same bird is tilted up and holds his head level. He has two pairs of wings, as a man
// has more faces than one: folded ones that lie along his back while he sits, and open ones, an arm,
// a hand and a tip on either side with every flight feather a blade of its own. The pair that is not
// in use is drawn in to nothing inside his body.
//
// He is painted on the sheet of the Maya (tools/figures/maya.py) and drawn in one go with the scout.
// The one he replaces was put together from strips of plain colour (units.js, parrot).
(function (root) {
    const PI = Math.PI, lerp = (a, b, t) => a + (b - a) * t, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };
    const mix = (a, b, t) => a.map((x, i) => lerp(x, b[i], t)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
    const key = (T, t) => { let i = 0; while (i < T.length - 2 && t > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], k = cl((t - a[0]) / (b[0] - a[0])); return a.slice(1).map((x, m) => lerp(x, b[m + 1], k)); };
    const C = root.CardParrot = {};
    // How large he is against the figures' measure, how steeply he sits, and where on the scout his feet are.
    C.SIZE = .64; C.TILT = 1.02; C.FEET = [60, 163, 0];
    const turnX = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
    // Under the tilted bird the legs are upright; in flight they trail behind him.
    const HIP = [0, -8, -7], LEG = 13, FOOT = C.FOOT = HIP.map((x, i) => x + turnX([0, -LEG, 0], C.TILT)[i]);
    const NECK = C.NECK = [0, 7, 30], ARM = C.ARM = [8, 6, 22], HAND = C.HAND = [25, 6, 28], TIP = C.TIP = [51, 6, 30], RUMP = C.RUMP = [0, 3, -28];
    C.BONES = ['parrot', 'parrotHead', 'parrotFold', 'parrotArmL', 'parrotHandL', 'parrotTipL', 'parrotArmR', 'parrotHandR', 'parrotTipR', 'parrotTail', 'parrotFanL', 'parrotFanR'];

    // q: how fine, as for the figures. On the whole map nobody flies, and the open wings are left out.
    C.build = q => {
        const L = [], near = q > .8, far = q < .4;
        // A net of points. out: a point inside it, or a direction, says which side is the outer one. both: seen from either side.
        const net = (name, chart, w, h, n, m, at, o) => {
            const P = [], T = [], B = [], I = [], id = (i, j) => j * (n + 1) + i;
            for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { P.push(at(i, j)); T.push(o.uv ? o.uv(i, j) : [i / n, j / m]); B.push(typeof o.bone === 'function' ? o.bone(P[P.length - 1]) : o.bone); }
            for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) I.push([id(i, j), id(i + 1, j), id(i, j + 1)], [id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
            const N = P.map(() => [0, 0, 0]), area = t => { const [a, b, c] = t.map(i => P[i]); return cross(b.map((x, i) => x - a[i]), c.map((x, i) => x - a[i])); }, add = (i, v) => v.forEach((x, k) => N[i][k] += x);
            for (let k = I.length - 1; k >= 0; k--) { const a = area(I[k]); if (Math.hypot(...a) < 1e-6) I.splice(k, 1); else I[k].forEach(i => add(i, a)); }
            const join = l => { const s = l.reduce((a, i) => a.map((x, k) => x + N[i][k]), [0, 0, 0]); l.forEach(i => N[i] = s.slice()); };
            if (o.round) for (let j = 0; j <= m; j++) join([id(0, j), id(n, j)]);
            for (let j = 0; j <= m; j++) if (Math.hypot(...P[id(0, j)].map((x, k) => x - P[id(n >> 1, j)][k])) < 1e-6) join(Array.from({ length: n + 1 }, (_, i) => id(i, j)));
            let side = 0; P.forEach((p, i) => side += dot(N[i], o.up || p.map((x, k) => x - o.in[k])));
            let NN = N.map(norm); if (side < 0) { NN = NN.map(v => v.map(x => -x)); I.forEach(t => t.reverse()); }
            const c = P.length; if (o.both) { I.push(...I.map(t => t.slice().reverse().map(i => i + c))); P.push(...P.map(p => p.slice())); T.push(...T.map(t => t.slice())); B.push(...B); NN.push(...NN.map(v => v.map(x => -x))); }
            L.push({ name, chart: 'parrot.' + chart, w, h, P, NN, T, I, bones: B });
        };
        // A pipe through these places: [y, z, half as wide, half as high].
        const pipe = (name, chart, w, h, n, S, bone, x0 = 0, o = {}) => net(name, chart, w, h, n, S.length - 1, (i, j) => {
            const a = S[Math.max(0, j - 1)], b = S[Math.min(S.length - 1, j + 1)], t = norm([0, b[0] - a[0], b[1] - a[1]]), u = i / n * 2 * PI, [y, z, r, k] = S[j]; return [x0 + r * Math.sin(u), y + t[2] * k * Math.cos(u), z - t[1] * k * Math.cos(u)];
        }, { round: true, bone, in: [x0, ...[0, 1].map(k => S.reduce((a, s) => a + s[k], 0) / S.length)], uv: (i, j) => [i / n, j / (S.length - 1)], ...o });

        // the body from the root of the tail to the neck
        const BODY = [[3, -34, .4, .4], [2.6, -31, 6, 5], [1, -22, 10.6, 9.6], [-1, -10, 14.2, 13.4], [-1.5, 4, 15.2, 15], [0, 16, 13.8, 14], [3, 25, 11.4, 12], [7, 32, 9.6, 9.8], [9, 37, 5, 5]];
        pipe('body', 'body', 110, 74, near ? 14 : far ? 6 : 8, near ? BODY : BODY.filter((_, i) => i !== 1 && i !== 5), 'parrot');
        // the head: a ball, a hooked beak and a small lower one
        const HC = [0, 11, 37], cols = near ? 14 : far ? 6 : 8, rows = near ? 9 : 5;
        net('head', 'head', 128, 84, cols, rows, (i, j) => { const a = (i / cols - .5) * 2 * PI, b = j / rows * PI; return [HC[0] + 10.6 * Math.sin(b) * Math.sin(a), HC[1] + 10.4 * Math.cos(b), HC[2] + 11.6 * Math.sin(b) * Math.cos(a)]; }, { round: true, bone: 'parrotHead', in: HC });
        const from = l => l.map(([y, z, a, b]) => [HC[1] + y, HC[2] + z, a, b]);
        pipe('beak', 'beak', 34, 34, near ? 8 : 4, from([[1.6, 7, 5.6, 6], [2, 12.5, 5, 5.6], [.4, 17.2, 3.9, 4.3], [-3.6, 19.8, 2.4, 2.6], [-8.6, 19.2, .3, .3]].filter((_, i) => near || i !== 1)), 'parrotHead');
        if (!far) pipe('chin', 'claw', 20, 20, near ? 6 : 4, from([[-4.6, 7, 4, 2.6], [-5.8, 12.4, 3, 2.1], [-5.8, 15.6, .3, .3]]), 'parrotHead');
        // legs: a red thigh, a dark shank, two toes before and two behind. Laid out as he sits, on the flat.
        const put = v => turnX(v, C.TILT).map((x, i) => x + HIP[i]);
        const stick = (name, chart, n, S, x0, bend) => net(name, chart, 20, 20, n, S.length - 1, (i, j) => { const u = i / n * 2 * PI, [y, z, r] = S[j]; return put(bend ? [x0 + bend[0] * z + r * Math.cos(u) * bend[1], y + r * Math.sin(u), bend[1] * z - r * Math.cos(u) * bend[0]] : [x0 + r * Math.sin(u), y, z + r * Math.cos(u)]); }, { round: true, bone: 'parrot', in: put(bend ? [x0 + bend[0] * 4, S[0][0], bend[1] * 4] : [x0, (S[0][0] + S[S.length - 1][0]) / 2, 0]) });
        if (!far) for (const s of [-1, 1]) {
            stick('thigh' + s, 'body', near ? 8 : 5, [[5, -1, 3], [0, 0, 5.4], [-5, .4, 4.2], [-9, .4, 1.4]], 5.4 * s);
            stick('shank' + s, 'claw', near ? 6 : 4, [[-5, .4, 1.6], [-LEG + .6, 0, 1.5]], 5.4 * s);
            for (const [k, a, l] of [[0, .32, 9], [1, -.32, 9], [2, PI - .3, 6.4], [3, PI + .3, 6.4]]) if (near || k % 2 === 0) stick('toe' + s + k, 'claw', near ? 5 : 3, [[-LEG + 1.2, -1, 1.5], [-LEG + 1.4, l * .55, 1.5], [-LEG + .2, l, .2]], 5.4 * s, [Math.sin(a), Math.cos(a)]);
        }
        // the folded wings, close on his sides, their tips crossed over the root of the tail: upper edge, middle, lower edge
        const FOLD = [[31, [6, 11], [8.4, 8], [7.6, 3]], [25, [6.4, 14], [12.6, 8], [11.4, -1]], [16, [8, 15], [16, 6.6], [14.6, -5]], [3, [8.6, 14.6], [17.2, 5], [16.2, -7]], [-10, [7.6, 13], [16, 4.4], [14.6, -7]], [-24, [5.2, 10.6], [12.4, 4.2], [11.4, -4]], [-40, [3, 8.8], [8.2, 4.8], [8, 0]], [-56, [1.4, 7.4], [4.8, 5], [5, 2]], [-72, [.6, 6], [1.6, 5.4], [1.8, 4.6]]];
        const S = near ? FOLD : FOLD.filter((_, i) => ![1, 4, 6].includes(i)), nf = near ? 4 : 2;
        for (const s of [-1, 1]) net('fold' + s, 'fold', 64, 124, nf, S.length - 1, (i, j) => { const [z, a, b, c] = S[j], t = i / nf, u = (1 - t) * (1 - 2 * t), v = 4 * t * (1 - t), w = t * (2 * t - 1), e = i === nf && j > 2 && j < S.length - 2 && near ? (j % 2 ? 1.1 : -.9) : 0; return [s * (a[0] * u + b[0] * v + c[0] * w), a[1] * u + b[1] * v + c[1] * w - e, z]; }, { bone: 'parrotFold', up: [s, .3, 0], both: !far, uv: (i, j) => [i / nf, (S[0][0] - S[j][0]) / 103] });
        // a feather: from its root, so long, turned out by a, its shaft a little raised
        const blade = (name, chart, h, root, a, len, half, bone, up = 1) => { const R = near ? [[0, .5], [.3, .92], [.62, 1], [.86, .78], [1, .1]] : [[0, .6], [.6, 1], [1, .3]], n = near ? 2 : 1, d = [Math.sin(a), 0, -Math.cos(a)], w = [Math.cos(a), 0, Math.sin(a)];
            net(name, chart, 24, h, n, R.length - 1, (i, j) => { const x = (i / n * 2 - 1) * R[j][1] * half, l = R[j][0] * len; return [0, 1, 2].map(k => root[k] + d[k] * l + w[k] * x + (k === 1 && n > 1 && i === 1 ? .7 : 0)); }, { bone, up: [0, up, 0], both: true, uv: (i, j) => [i / n, R[j][0]] }); };
        // the tail: seven feathers, the longest on top; the outer ones are blue, and spread as he flies
        blade('tail', 'tail', 130, [0, 4.4, RUMP[2] + 2], 0, 88, 4.6, 'parrotTail');
        for (const s of [-1, 1]) for (const [k, x, l, a] of [[1, 2, 76, .035], [2, 3.8, 62, .075], [3, 5.2, 46, .12]]) if (!far || k < 3) blade('tail' + s * k, k === 1 ? 'tail' : 'quill', 116, [s * x, 4.4 - k * .9, RUMP[2] + 2], s * a, l, 4.4 - k * .2, k === 1 ? 'parrotTail' : s < 0 ? 'parrotFanL' : 'parrotFanR');
        if (far) return L;
        // the open wings: a sheet of small feathers over the bones, and long ones from under it. They begin right
        // behind the head: a quarter of the way from the beak to the rump, as on a macaw seen from above.
        const EDGE = [[2, 26, 30], [14, 31, 33], [25, 34, 33], [38, 37, 28], [50, 36, 21], [60, 31, 10]], X = near ? [2, 9, 16, 23, 30, 37, 44, 51, 58] : [2, 14, 25, 38, 51, 59], V = near ? [0, .1, .45, .8, 1] : [0, .3, 1];
        for (const s of [-1, 1]) { const side = s < 0 ? 'L' : 'R', part = p => { const x = Math.abs(p[0]); return (x < HAND[0] ? 'parrotArm' : x < TIP[0] ? 'parrotHand' : 'parrotTip') + side; };
            for (const u of [1, -1]) net('cover' + s + u, 'cover', 120, 66, X.length - 1, V.length - 1, (i, j) => { const [z, c] = key(EDGE, X[i]), t = V[j], ragged = j === V.length - 1 ? (i % 2 ? 1.05 : .96) : 1; return [s * X[i], ARM[1] + (u > 0 ? 2.4 : -.9) * Math.sin(PI * Math.pow(t, .6)) - .3 * t, z - c * t * ragged]; }, { bone: part, up: [0, u, 0], uv: (i, j) => [(X[i] - X[0]) / (X[X.length - 1] - X[0]), V[j]] });
            const D = near ? 1 : 2;
            for (let k = 0; k < 7; k += D) { const x = 10 + k * 5.4, [z, c] = key(EDGE, x); blade('second' + s * (k + 1), 'quill', 116, [s * x, ARM[1] - .5 - .1 * k, z - c * .62], s * (.03 + k * .03), 34 + k * .6, 4.4 * (D > 1 ? 1.6 : 1), part); }
            for (let k = 0; k < 7; k += D) { const x = 45 + k * 1.9, [z, c] = key(EDGE, x); blade('primary' + s * (k + 1), 'quill', 116, [s * x, ARM[1] - 1.2 - .12 * k, z - c * (.5 - k * .05)], s * (.30 + k * .20), [44, 50, 55, 58, 58, 55, 48][k], (4.6 - k * .12) * (D > 1 ? 1.5 : 1), part); } }
        return L;
    };
    // As the scout carries him: every point where it is while he sits, in the figures' measure.
    C.HEADUP = .98;                                                 // how far the head bends down again on the raised neck
    const sit = (p, bone, turn) => { if (bone === 'parrotHead') p = turn ? turnX(p, C.HEADUP) : turnX(p.map((x, i) => x - NECK[i]), C.HEADUP).map((x, i) => x + NECK[i]); const v = turnX(turn ? p : p.map((x, i) => x - FOOT[i]), -C.TILT); return turn ? v : v.map((x, i) => x * C.SIZE + C.FEET[i]); };
    C.seated = q => C.build(q).map(g => ({ ...g, P: g.P.map((p, i) => sit(p, g.bones[i])), NN: g.NN.map((n, i) => sit(n, g.bones[i], true)) }));

    // ---- how he sits and flies ---------------------------------------------------------------
    // lift: 0 on the shoulder, 1 in full flight. scale: the figures' measure in the game's.
    // One beat: the open wing comes down, its tip bent up by the air, turns below, and is drawn up
    // again half closed, wrist first and the hand hanging. That fold is what makes a wing of a board.
    C.FLIGHT = [1.1, 4.6, .2]; C.GROW = 1.3; C.BEAT = 11.2;
    C.beat = u => { const up = cl(-Math.sin(u - .12)), fold = up * up * (3 - 2 * up), down = cl(Math.sin(u - .25)); return { arm: .20 + .80 * Math.cos(u) + .10 * Math.cos(2 * u), hand: .10 + .16 * down - 1.05 * fold, tip: .06 + .34 * down - .42 * cl(-Math.sin(u - .55)), back: .40 * fold, twist: .20 * Math.sin(u) }; };
    C.pose = (lift, t, phase, scale) => {
        const m3 = root.M3D, mul = (...l) => l.reduceRight((b, a) => m3.multiply(a, b)), at = (R, p) => m3.rotateAround(R, ...p), T = p => m3.translation(...p), zoom = k => m3.scaling(k, k, k);
        const k = sm(0, 1, lift), open = sm(0, .34, lift), level = sm(0, .55, lift), u = t * C.BEAT + phase, b = C.beat(u), unit = C.SIZE * scale;
        const home = C.FEET.map(x => x * scale), place = mix(home, C.FLIGHT, k), sway = Math.sin(t * 1.4 + phase) * k;
        place[1] += (-Math.cos(u - .7) * .055 * open + Math.sin(t * 2.1 + phase) * .08 * k); place[0] += sway * .12;
        const pitch = lerp(C.TILT, .10, level) + Math.cos(u) * .05 * open + (k - k * k) * .9;
        const body = mul(T(place), m3.rotationY(sway * .16), m3.rotationZ(-sway * .20), m3.rotationX(-pitch), zoom(unit * lerp(1, C.GROW, k)), T(FOOT.map(x => -x * (1 - k))));
        // On the shoulder he looks about; in the air the head stays level whatever the body does.
        const g = Math.sin(t * .95 + phase), look = (1 - open) * (Math.abs(g) > .45 ? Math.sign(g) * (Math.abs(g) - .45) * 1.1 : 0);
        const head = mul(body, at(mul(m3.rotationX(lerp(C.HEADUP, pitch, open) + (1 - open) * Math.sin(t * 1.9 + phase) * .05), m3.rotationY(look), m3.rotationZ(look * .35)), NECK));
        const tail = mul(body, at(mul(m3.rotationY(-sway * .22), m3.rotationX(.10 * open - Math.cos(u - .9) * .07 * open)), RUMP)), fan = s => mul(tail, at(m3.rotationY(s * .20 * open), RUMP));
        const fold = mul(body, T([0, 2, 0]), m3.scaling(1 - .93 * sm(.1, .6, open), 1 - .93 * sm(.1, .6, open), 1 - .8 * sm(.1, .6, open)), T([0, -2, 0]));
        const wing = s => {
            const w = v => [s * v[0], v[1], v[2]], out = sm(0, .55, open), raise = lerp(1.0, b.arm, open);
            const arm = mul(body, T(w(ARM)), zoom(Math.max(.004, out)), m3.rotationZ(s * raise), m3.rotationX(b.twist * open), m3.rotationY(s * (.12 + 1.0 * (1 - open))), T(w(ARM).map(x => -x)));
            const hand = mul(arm, at(mul(m3.rotationZ(s * b.hand * open), m3.rotationY(s * (b.back * open + .8 * (1 - open)))), w(HAND)));
            return [arm, hand, mul(hand, at(mul(m3.rotationZ(s * b.tip * open), m3.rotationY(s * b.back * .6 * open)), w(TIP)))];
        };
        // from where a point is while he sits back to where it was made
        const back = mul(T(FOOT), zoom(1 / unit), m3.rotationX(C.TILT), T(home.map(x => -x))), backHead = mul(at(m3.rotationX(-C.HEADUP), NECK), back);
        const [aL, hL, tL] = wing(-1), [aR, hR, tR] = wing(1), made = { parrot: body, parrotFold: fold, parrotArmL: aL, parrotHandL: hL, parrotTipL: tL, parrotArmR: aR, parrotHandR: hR, parrotTipR: tR, parrotTail: tail, parrotFanL: fan(-1), parrotFanR: fan(1) };
        for (const n in made) made[n] = m3.multiply(made[n], back); made.parrotHead = m3.multiply(head, backHead); return made;
    };
    if (typeof module !== 'undefined') module.exports = C;
})(typeof window !== 'undefined' ? window : globalThis);
