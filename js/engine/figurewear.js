// CardWear -- what only some of the figures wear or carry: headcloths, hoods and wreaths, collars and
// robes, tools and staffs, a round shield, a horse's armour, the chariot.
//
// Measured on the cards like everything in figureshapes.js, which calls this and hands over its own
// tools (k: grid, sweep, tube, ball ...). Heights and widths are the card's pixels, as they are there.
// Pictures only: no rule knows about any of this.
(function (root) {
    const PI = Math.PI, D = PI / 180, lerp = (a, b, t) => a + (b - a) * t, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = t => { t = cl(t); return t * t * (3 - 2 * t); };
    const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b, t = 1) => a.map((x, i) => x + b[i] * t);
    const key = (list, x) => { for (let i = 1; i < list.length; i++) if (x <= list[i][0] || i === list.length - 1) { const a = list[i - 1], b = list[i], t = cl((x - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, k) => lerp(v, b[k + 1], t)); } };
    const sup = (a, n) => { const s = Math.sin(a), c = Math.cos(a), e = 2 / n; return [Math.sign(s) * Math.abs(s) ** e, Math.sign(c) * Math.abs(c) ** e]; };
    const LEAN = .36, W = root.CardWear = { LEAN };         // whatever goes round a head leans back by that much
    // A place on a card: along a line on it from one end to the other, and to its sides.
    const along = (view, from, to, half) => { const d = [to[0] - from[0], to[1] - from[1]], l = Math.hypot(...d), n = [d[1] / l, -d[0] / l]; return (s, t) => { const h = typeof half === 'number' ? half : key(half, t)[0]; return [view, from[0] + d[0] * t + n[0] * s * h, from[1] + d[1] * t + n[1] * s * h]; }; };
    // A thing with flat sides along a path P: how far it goes along A and across it, R, at each place.
    // Every corner is there twice, so that the edges stay sharp. src(s, t, side): a place on a card.
    const box = W.box = (k, name, P, R, A, o) => {
        const t = norm(add(P[P.length - 1], P[0], -1)), a = norm(add(A, t, -dot(A, t))), b = cross(t, a), C = [[1, 1], [-1, 1], [-1, 1], [-1, -1], [-1, -1], [1, -1], [1, -1], [1, 1]], v = k.vs(P), n = P.length;
        const rows = [[P[0], [0, 0], 0], [P[0], R[0], 0], ...P.map((p, i) => [p, R[i], v[i]]), [P[n - 1], R[n - 1], 1], [P[n - 1], [0, 0], 1]];
        k.grid({ name, w: 60, h: 40, k: 1, cols: 7, keep: true, flip: true, noocc: true, gate: 'none', seat: 'own', ...o, v: rows.map((r, i) => r[2] + i * 1e-6), at: (u, j) => { const c = C[Math.round(u * 7)], [p, r] = rows[j]; return p.map((x, i) => x + a[i] * c[0] * r[0] + b[i] * c[1] * r[1]); },
            uv: (u, j) => { const i = Math.round(u * 7); return [(i >> 1) / 4 + (i % 2 ? .24 : .01), rows[j][2]]; }, src: o.src && ((u, j) => { const i = Math.round(u * 7); return o.src(i % 2 ? 1 : -1, rows[j][2], i >> 1); }) });
    };

    // ---------- round the head ----------
    const ringAt = (r, y, a, off = -4) => { const z = (r + 1) * Math.cos(a); return [r * Math.sin(a), y + LEAN * z, z + off]; };
    // Something round on top: a cap, a head of hair, the crown of a headcloth. [y, lean, wide, deep, back]
    const CROWN = [[238, .36, 66, 68, -4], [250, .34, 69, 71.5, -5], [264, .29, 67, 71, -7], [278, .22, 59.5, 64, -8], [291, .14, 46, 50, -8], [301, .07, 28, 31, -7], [306, .02, 12, 13, -6], [307.5, 0, .5, .5, -6]], CLOTH = [[237, .36, 70, 74, -5], [250, .34, 68.6, 72.5, -6], ...CROWN.slice(2)], CAP = CROWN.map(r => [238 + (r[0] - 238) * .86, ...r.slice(1)]);
    const crown = (k, chart, seat, rough = 0, C = CROWN) => k.grid({ name: 'crown', chart, w: 330, h: 100, k: 1, cols: k.N(20, 10), v: k.vs(C.map(r => [r[0], r[2]])), closed: true, flip: true, bone: 'head', gate: 'none', seat, at: (u, j) => { const a = (u * 2 - 1) * PI, r = C[j], b = 1 + (k.near ? rough : 0) * (Math.abs(Math.sin(u * PI * 9 + j * 1.57)) - .5) * (j < 5 ? 1 : 0), z = r[3] * b * Math.cos(a); return [r[2] * b * Math.sin(a), r[0] + r[1] * z, z + r[4]]; } });
    // The band round the brow, on hair, cap or cloth. high: from its lower edge to its upper one.
    const brow = (k, chart, high, seat = 'auto', half, out = 70) => { const y = 228.5, R = [[0, -6], [.08, 0], [.5, 1.8], [.92, 0], [1, -6]];
        k.grid({ name: 'browband', chart, w: 420, h: 34, k: 1.1, cols: k.N(22, 12), v: [0, .08, .5, .92, 1], keep: true, closed: !half, flip: true, bone: 'head', gate: 'none', seat, shine: seat === 'own' ? 1 : .8, at: (u, j) => { const s = u * 2 - 1; return ringAt(out + R[j][1] - (half && Math.abs(s) > .99 ? 7 : 0), y + high * R[j][0], s * (half ? .52 : 1) * PI); } }); };
    const disc = (k, high, out = 74) => { const c = ringAt(out - (k.near ? 1 : 2.5), 228.5 + high * .62, 0), n = [0, .30, 1], e = [1, 0, 0], f = norm(cross(norm(n), e));
        k.ball('disc', c, n, 14, { deep: .42, big: true, noocc: true }); k.tube('discrim', t => { const a = t * 2 * PI; return [0, 1, 2].map(i => c[i] + 15 * (e[i] * Math.sin(a) + f[i] * Math.cos(a))); }, 3.4, k.near ? 14 : 8, { m: 4, mid: [0, c[1], 40], closed: true, noocc: true }); };
    const feather = (k, chart, src, by = [0, 0, 0]) => { const n = k.near ? 6 : 3, A = add([22, 262, 18], by), Z = add([70, 317, -72], by), H = [2, 10, 14.5, 15, 13, 8, .8], at = t => key(H.map((h, i) => [i / 6, h]), t)[0];
        for (const back of [0, 1]) k.grid({ name: back ? 'quill' : 'feather', chart, w: 40, h: 110, k: 1, cols: 2, v: k.lin(n), keep: true, flip: !!back, bone: 'head', gate: 'none', seat: chart === 'feather' ? 'seat' : 'own', noocc: true, at: (u, j) => { const t = j / n, s = u * 2 - 1, p = [0, 1, 2].map(i => lerp(A[i], Z[i], t)); return [p[0] - 4 * (1 - s * s) * (back ? 1 : 0) - s * at(t) * .52, p[1] + 9 * Math.sin(t * PI) + s * at(t) * .74, p[2] + s * at(t) * .44]; }, uv: (u, j) => [u, j / n], src: (u, j) => src(j / n, (u * 2 - 1) * at(j / n)) }); };
    W.FEATHER = { feather: (t, s) => ['archer:L', lerp(-8, 80, t) - s * .55, lerp(270, 317, t) + 6 * Math.sin(t * PI) + s * .84], 'feather.green': (t, s) => ['worker:L', lerp(38, 110, t) - s * .60, lerp(270, 316, t) + 7 * Math.sin(t * PI) + s * .80] };
    // Laurel: leaves in pairs, from the brow backwards on both sides.
    const wreath = (k, at, from, to, n, chart = 'leaf') => { const m = k.near ? n : Math.round(n * .55), len = k.near ? 25 : 38, w = k.near ? 7.6 : 9.5;
        for (const s of [-1, 1]) for (let i = 0; i < m; i++) { const a = lerp(from, to, i / (m - 1)) * D, p = at(a * s), q = at((a + .06) * s), t = norm(add(q, p, -1)), out = norm([p[0], 0, p[2] + 8]), up = cross(out, t);
            for (const e of [-1, 1]) { const d = norm([0, 1, 2].map(j => t[j] + up[j] * .62 * e + out[j] * .16)), P = [[0, 1, 2].map(j => p[j] - out[j] * (k.near ? 5 : 8)), [0, 1, 2].map(j => p[j] + d[j] * len * .45 + out[j] * 2.6), add(p, d, len)];
                k.sweep('leaf' + s + e + i, P, [[.6, .5], [w, 2.8], [.4, .3]], { chart, w: 22, h: 40, k: 1.3, c: 4, c2: 4, keep: true, A: norm(cross(d, out)), bone: 'head', src: along('priest:L', [-7, 243], [18, 232], [[0, 1], [.35, 6.4], [.75, 5], [1, .6]]) }); } } };
    // The headcloth: two flaps beside the face and one broad cloth behind, wider towards the shoulders.
    const cloth = (k, chart, seat, o = {}) => { const X = t => lerp(69.6, 90, t ** 1.1), B = t => lerp(74.5, 93, t), low = [o.front || 180, o.back || 175], V = k.near ? [0, .2, .4, .6, .8, .94, 1, 1.01] : [0, .35, .7, 1, 1.01];
        const pt = (u, v, tight = 1) => { const t = Math.min(v, 1), s = Math.abs(2 * u - 1), e = u < .5 ? 1 : -1; let x, z;
            if (s > .86) { const w = (s - .86) / .14; x = lerp(X(t) - 2.5, 51, w); z = lerp(5, 10, w); } else { const [sx, sc] = sup(s / .86 * 98 * D, 2.35); x = X(t) * sx; z = -5 - (sc > 0 ? (B(t) - 5) : 12) * sc; }
            const f = (o.folds || 0) * (k.near ? 1 : .4) * t * Math.cos(s * PI * 9), top = 238 + LEAN * z, bottom = lerp(low[1], low[0], smooth(s * 1.6)); return [e * (x + f * x / 90) * tight, v > 1 ? bottom + 4 : lerp(top, bottom, t), (z + f * z / 90) * tight]; };
        k.grid({ name: 'cloth', chart, w: 420, h: 84, k: 1.2, cols: k.N(28, 14), v: V.map(v => Math.min(v, 1.001) / 1.001), keep: true, bone: 'head', gate: 'none', seat, at: (u, j) => pt(u, V[j], V[j] > 1 ? .93 : 1) });
        k.grid({ name: 'lining', chart: 'inside', w: 40, h: 12, cols: k.N(12, 8), v: [0, 1], keep: true, flip: true, noocc: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => pt(u, j, .955), uv: (u, j) => [u, .5], src: () => ['R', -15, 192] }); };
    // Feathers or bristles in a fan: a crest across a helmet, a plume along a pony's head.
    const fan = (k, name, chart, { c, up, out, thick, r, arc, t, bone, src }) => { const n = k.near ? 14 : 7, Q = [[-1, 0], [-1, .9], [0, 1.02], [1, .9], [1, 0], [-1, 0]], V = [0, ...k.lin(n), 1];      // closed below and at both ends
        k.grid({ name, chart, w: 130, h: 130, k: 1, cols: 5, v: V, keep: true, flip: dot(cross(up, out), thick) < 0, noocc: true, bone, gate: 'none', seat: 'auto', at: (u, i) => { const j = cl(i - 1, 0, n), a = (j / n * 2 - 1) * arc * D, [e, f] = Q[Math.round(u * 5)], q = i === j + 1 ? e : 0, R = lerp(r[0], r[1], f) * (k.near && j % 2 ? .985 : 1); return [0, 1, 2].map(i => c[i] + R * (Math.cos(a) * up[i] + Math.sin(a) * out[i]) + q * lerp(t[0], t[1], f) * thick[i]); }, src: (u, j) => src(V[j], cl(Q[Math.round(u * 5)][1], .04, .96)) }); };
    const cobra = k => { const P = [[0, 250, 66], [0, 262, 71], [0, 275, 75], [0, 287, 74], [0, 295, 72], [0, 299, 78], [0, 297, 87], [0, 296, 90]], R = [[6, 4], [10, 4.4], [13, 4.8], [11.5, 5], [7.5, 5.4], [8, 6], [6.4, 4.6], [.6, .6]];
        k.sweep('cobra', P, R, { chart: 'cobra', w: 30, h: 60, k: 1.3, c: 8, c2: 5, keep: k.near, bone: 'head', shine: 1, src: along('e.champion:F', [13, 274], [13, 322], [[0, 7], [.3, 13], [.5, 15], [.75, 10], [1, 10]]) }); };
    const wings = k => { const L = [[-20, 306], [-7, 300], [7, 303], [21, 310], [34, 320], [41, 338]], U = [[-18, 317], [-7, 323], [4, 325], [15, 331], [25, 339], [36, 347]], n = 5;
        for (const back of [0, 1]) k.grid({ name: 'wing' + back, chart: 'wing', w: 74, h: 48, k: 1.4, cols: 2, v: k.lin(n), keep: true, flip: !!back, bone: 'head', gate: 'none', seat: 'own', shine: 1, noocc: true, mirror: true, at: (u, j) => { const x = lerp(L[j][0], U[j][0], u), y = lerp(L[j][1], U[j][1], u); return [66 + 9 * j / n + (back ? -3 : 3) * (1 - Math.abs(2 * u - 1)), y - 47, 8 - x]; }, uv: (u, j) => [j / n, u], src: (u, j) => ['e.elite_archer:L', lerp(L[j][0], U[j][0], u), lerp(L[j][1], U[j][1], u)] }); };
    // It begins right under the mouth, in front of the chin, and hangs free over the collar. (The first
    // ones began below the chin and were gone in the collar; asp67, 28 December 2026.) No higher than
    // 181: the lower teeth of the fighting face end there.
    const BEARD = { goatee: [[[0, 181.5, 62], [0, 177, 67.5], [0, 168, 71.5], [0, 158, 71.5], [0, 150.5, 69.5], [0, 147, 68]], [[3, 1.6], [9.6, 6], [12, 8], [8.6, 7], [4, 4], [.5, .5]]], beard: [[[0, 181.5, 62], [0, 177, 68], [0, 166, 73], [0, 152, 74.5], [0, 146, 73.5], [0, 144.5, 72]], [[3, 1.6], [10, 6.4], [13, 9], [14.6, 9.4], [14, 8.4], [10, 5]]] };
    // A full beard is closed: its upper edge lies under a thick moustache. When he fights he opens his mouth: the
    // moustache stays where it is, on the skull, and the beard goes down with the jaw it grows on, which turns
    // about its joint by the ears (figures.js, bone 'jaw'; asp67, 29 December 2026), and bares the mouth painted there.
    const beard = (k, kind) => { const [P, R] = BEARD[kind === 'full' ? 'beard' : kind === 'tash' ? 'goatee' : kind], hair = { chart: 'beard', w: 34, h: 40, k: 1.4, c: 8, c2: 5, keep: true, bone: 'head', src: along('e.champion:F', [15, 194], [15, 165], [[0, 11], [.4, 14], [1, 12]]) };
        k.sweep('beard', P, R, kind === 'full' ? { ...hair, bone: 'jaw' } : hair);
        if (kind !== 'full' && kind !== 'tash') return;
        // the moustache, close under the nose and down past the corners of the mouth
        const S = k.near ? [-1, -.8, -.55, -.28, 0, .28, .55, .8, 1] : [-1, -.55, 0, .55, 1], big = kind === 'full' ? 1.4 : 1;      // with a full beard its ends turn up: they always smile
        k.sweep('tash', S.map(s => { const e = Math.abs(s), y = 198 - 3 * e - (big > 1 ? 5 : 9) * e ** 3 + (big > 1 ? 5 * e ** 6 : 0), x = 30 * big * s; return [x, y, k.faceZ(x, y) + 2.6]; }), S.map(s => { const e = Math.abs(s); return [(big > 1 ? 1.8 : 1) * key([[0, 3.2], [.28, 5], [.55, 4.6], [.8, 3.2], [1, .6]], e)[0], key([[0, 3], [.28, 4.4], [.8, 3], [1, .6]], e)[0]]; }), { ...hair, A: [0, 1, 0], borrow: true, noocc: big > 1, c: 6, c2: 4, uv: (u, v) => [u, .2 + .5 * v] });
        // the full one: a shell round the jaw from ear to ear, under both mouths
        if (kind === 'full') { const E = 78, top = a => key([[0, 194], [9, 194.5], [18, 196], [27, 199], [36, 199], [44, 203], [60, 209], [E, 220]], Math.abs(a))[0], low = a => key([[0, 158], [30, 163], [60, 174], [E, 186]], Math.abs(a))[0], n = k.near ? 5 : 3, V = k.near ? [[0, -1], [.06, 5], [.32, 8], [.92, 12], [1, 8], [.93, -4]] : [[0, -1], [.1, 5], [.95, 12], [.93, -4]];   // it hangs over the collar, or the collar cuts it to pieces
            k.grid({ name: 'jaw', ...hair, borrow: true, cols: k.N(16, 10), v: k.lin(n), flip: false, gate: 'none', seat: 'own', noocc: true, bone: 'jaw', at: (u, j) => { const a = (u * 2 - 1) * E, [t, off] = V[j], y = lerp(top(a), low(a), t), [x, z] = k.headR(Math.max(y, 178)), o = off * (Math.abs(a) > E - 1 ? .1 : 1); const [s, c] = k.side(a * D); return [(x + o) * s, y, (z + o) * c]; }, uv: (u, j) => [.14 + .72 * Math.abs(u * 7 % 2 - 1), .22 + .5 * V[j][0]], src: () => ['e.champion:F', 15, 180] }); } };
    // A cloak drawn over the head: a red border round the face, and behind it a bag that hangs on the back.
    const hood = (k, chart) => { const T = k.near ? [[0, .93, 0], [.05, 1.0, 1], [.20, 1.055, -9], [.36, 1.09, -26], [.54, 1.07, -48], [.72, .92, -70], [.88, .60, -86], [1, .01, -92]] : [[0, .93, 0], [.05, 1, 1], [.20, 1.055, -9], [.45, 1.08, -40], [.72, .92, -70], [1, .01, -92]], n = T.length - 1;
        let V; const deep = chart === 'hood' ? 0 : 1, pt = (a, t) => { const c = Math.cos(a), dip = deep * [1, .92, .10, 0][Math.min(3, t)] * Math.max(0, c) ** 1.4, z0 = c > 0 ? 12 + 34 * c ** 1.3 : 12 - 4 * c; const [, r, z] = T[t], f = (1 - T[t][0]) ** 1.4; return [62.5 * r * Math.sin(a), 219 + (c > 0 ? 66.5 : 60) * r * c - 12 * Math.sin(T[t][0] * PI) * Math.max(0, -c) - 25 * dip, z0 * f + z + 8 * (1 - f) + 9 * dip]; };
        V = k.vs(T.map((r, j) => pt(PI / 2, j))); k.grid({ name: 'hood', chart, hem: [V[1], V[2]], w: 420, h: 150, k: 1, cols: k.N(24, 14), v: V, keep: true, closed: true, flip: true, bone: 'head', gate: 'none', seat: 'auto', at: (u, j) => pt((u * 2 - 1) * PI, j) });
        // Inside it is dark, and his head goes on under it: grey hair up to the crown (until build 1540 there
        // was neither, and one looked straight through him above the brow; asp67, 29 December 2026).
        k.grid({ name: 'hoodin', chart: 'inside', w: 40, h: 12, cols: k.N(16, 12), v: V, keep: true, closed: true, noocc: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => { const p = pt((u * 2 - 1) * PI, j); return [p[0] * .955, 219 + (p[1] - 219) * .955, p[2] + 1]; }, uv: (u, j) => [u, .5], src: () => ['R', -15, 192] });
        const G = [[196, 50, 30], [224, 53, 46], [245, 50.4, 54.4], [249, 52, 56], [256, 50, 54], [266, 42, 45], [275, 28, 30], [280, 12, 13], [281, .5, .5]]; k.grid({ name: 'greyhair', w: 150, h: 70, k: 1, cols: k.N(18, 10), v: k.vs(G.map(g => [g[0], g[2]])), keep: true, closed: true, flip: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => { const a = (u * 2 - 1) * PI, c = Math.cos(a), [y, x, z] = G[j], in_ = c > .2 && j < 2 ? .9 : 1; return [x * in_ * Math.sin(a), y, (c > 0 ? z : Math.min(z, 48)) * in_ * c]; }, src: () => ['priest:L', 0, 240] });
        k.tube('hoodrim', t => pt((t * 2 - 1) * PI, 1).map((x, i) => i === 2 ? x + 1.5 : x * 1), 3.4, k.N(22, 12), { closed: true, m: 4, mid: [0, 219, -20] });
        k.tube('hoodline', t => pt((t * 2 - 1) * PI, 2), 2.2, k.N(22, 12), { closed: true, m: 3, mid: [0, 219, -20], near: true, noocc: true }); };
    // Everything on the head but a helmet, hair and a soft cap (figureshapes.js has those).
    W.head = (k, w) => { const bow = w.brow;
        if (w.hood) { hood(k, w.hood); if (w.hood === 'hood') wreath(k, a => { const c = Math.cos(a); return [54.5 * Math.sin(a), 247 + 17 * c, 14 + 42 * Math.max(0, c)]; }, 8, 106, 9); }
        if (w.mop) crown(k, w.mop, 'own', .07, CAP);
        if (w.dome) crown(k, w.dome, w.dome === 'cap.linen' || w.dome === 'cap.plain' || w.dome === 'veil.top' || w.dome === 'dome.gilt' ? 'own' : 'auto', 0, w.nemes ? CLOTH : CAP);
        if (w.fan) fan(k, 'crest', w.fan, { c: [0, 248, -4], up: [0, 1, 0], out: [1, 0, 0], thick: [0, 0, 1], r: [52, 100], arc: 62, t: [9, 20], bone: 'head', src: (t, f) => { const q = 4 * t * (1 - t); return ['e.horse_carriage:B', lerp(lerp(-23, 23, t), lerp(-34, 32, t), f), lerp(258 + 8 * q, 263 + 18 * q, f)]; } });
        // the head of one who wears a headcloth, closed below the dome
        if (w.nemes && w.dome) k.grid({ name: 'crownlid', chart: 'inside', w: 40, h: 12, cols: k.N(14, 8), v: [0, 1], keep: true, closed: true, noocc: true, flip: false, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => { const a = (u * 2 - 1) * PI, [y, l, x, z, back] = CLOTH[0], r = j ? .01 : 1; return [x * r * Math.sin(a), y + 1 + l * z * r * Math.cos(a), z * r * Math.cos(a) + back]; }, uv: () => [.5, .5], src: () => ['R', -15, 192] });
        if (w.nemes) cloth(k, w.nemes, w.nemes === 'veil' ? 'own' : 'auto', w.nemes === 'veil' ? { folds: 3.4, front: 178, back: 166 } : {});
        if (bow) { brow(k, bow.chart, bow.high, bow.gilt ? 'own' : 'auto', bow.half, w.nemes ? 73.5 : 70); if (bow.disc) disc(k, bow.high, w.nemes ? 77.5 : 74); }
        if (bow?.tie) { const c = ringAt(75, 228.5 + bow.high * .5, PI), teal = bow.tie === 'long', end = teal ? [[-13, 176], [12, 171]] : [[-14, 176], [15, 181]], view = teal ? 'e.slinger:B' : 'worker:B', o = { chart: bow.chart + '.end', w: 24, h: 70, k: 1.2, c: 8, c2: 4, keep: true, A: [1, 0, 0], bone: 'head', seat: teal ? 'auto' : 'own' };
            for (const [i, [x, y]] of end.entries()) k.sweep('ribbon' + i, [[x * .2, c[1] + 4, c[2] + 2], [x * .6, lerp(c[1], y, .35), c[2] - 9], [x * .9, lerp(c[1], y, .75), c[2] - 7], [x, y, c[2] - 3], [x, y - 1, c[2] - 2]], [[5, 4], [8, 4], [10.5, 3.6], [11, 3.4], [9, 1]], { ...o, src: teal ? along(view, [-1, 268], [-11, 190], [[0, 7], [1, 12]]) : along(view, [2, 226], [-7, 184], [[0, 6], [1, 12]]) });
            k.ball('knot', [0, c[1], c[2] - 5], [0, 0, -1], 12.5, { chart: bow.chart + '.knot', seat: teal ? 'seat' : 'own', from: teal ? ['e.slinger:B', -30, 272, 9, 8] : [view, 5, 233, 14, 14], deep: .8, oval: .9, big: true }); }
        if (w.feather) feather(k, w.feather, W.FEATHER[w.feather], w.hat?.plume);
        if (w.wreath) wreath(k, a => ringAt(72, 239, a), 6, 172, 12, w.wreath === true ? 'leaf' : w.wreath);
        if (w.cobra) cobra(k);
        if (w.wings) wings(k);
        if (w.beard) (w.beard.hue ? W.whiskers : beard)(k, w.beard, w);
        W.hats(k, w); };

    // ---------- on the body ----------
    const HEM = [[43, 72.5], [57, 69.5], [70, 66.5], [80, 63.5], [92, 66]], ROBE = [[170, 18], [168, 38], [162, 49], [149, 55], [126, 60], [104, 64], [84, 67], [62, 70.5], [42, 74.5], [25, 78], [21.5, 76.5], [24, 63]];
    const turn = (k, name, chart, R, w, h, o = {}) => k.grid({ name, chart, w, h, k: 1.05, cols: k.N(20, 12), v: k.vs(R), closed: true, bone: 'body', gate: 'none', seat: 'auto', ...o, at: (u, j) => { const a = (u * 2 - 1) * PI, r = R[j][1] * (1 + (o.folds && k.near ? .014 : 0) * Math.cos(u * 2 * PI * 11) * smooth((110 - R[j][0]) / 60)); return [r * Math.sin(a), R[j][0], (r + (R[j][0] > 80 ? 2 * Math.sign(Math.cos(a)) : 0)) * Math.cos(a) * (R[j][0] < 80 ? .98 : 1)]; } });
    // A strip of cloth down the front, painted as on the card. from: [view, middle, how many of its pixels]
    const panel = (k, chart, y0, y1, w0, w1, radius, from) => { const n = k.near ? 5 : 3, V = k.lin(n); k.grid({ name: 'panel', chart, w: 2 * w1, h: y0 - y1, k: 1.4, cols: 4, v: V, keep: true, bone: 'body', gate: 'none', seat: 'auto', noocc: true, shine: .8, at: (u, j) => { const y = lerp(y0, y1, V[j]), x = lerp(w0, w1, V[j]) * (u * 2 - 1), r = key(radius, y)[0]; return [x, y, Math.sqrt(r * r - x * x) * .985 + 3.4]; }, src: (u, j) => [from[0], from[1] + (u * 2 - 1) * lerp(from[2], from[3], V[j]), lerp(from[4], from[5], V[j])] });
        k.box('panelfoot', [[-w1, y1, key(radius, y1)[0] * .985 + 1.6], [w1, y1, key(radius, y1)[0] * .985 + 1.6]], [[2.4, 2.6], [2.4, 2.6]], [0, 1, 0], { chart: 'gold', borrow: true, bone: 'body', shine: 1 }); };
    // The broad collar of the Egyptians: it lies on the shoulders, higher there than on breast and back.
    const collar = (k, chart) => { const R = [[171, 175, 171, 38, 40, 38], [168, 175, 168, 47, 53, 48], [154, 169, 156, 58, 65, 60], [140, 161, 144, 66, 76, 68], [136.5, 158, 141, 66.5, 78, 69], [136, 156, 140.5, 62, 73, 65], [139, 157, 143, 44, 50, 46]], at = (a, r) => { const s = Math.sin(a) ** 2, c = Math.cos(a); return [r[4] * Math.sin(a), lerp(c > 0 ? r[0] : r[2], r[1], s), (c > 0 ? r[3] : r[5]) * c]; };
        k.grid({ name: 'collar', chart, w: 420, h: 50, k: 1.2, cols: k.N(24, 14), v: k.vs(R.map(r => [r[0], r[3]])), keep: true, closed: true, bone: 'body', gate: 'none', seat: 'auto', shine: .6, at: (u, j) => at((u * 2 - 1) * PI, R[j]) });
        k.tube('collarrim', t => at((t * 2 - 1) * PI, R[4]), 2.9, k.N(24, 14), { bone: 'body', closed: true, m: 4, mid: [0, 150, 0] }); };
    // Pockets with tools in them, on the front of the apron.
    const pockets = k => { const R = [[88, 62], [85, 72], [70, 75], [52, 76.5], [47.5, 72]], v = k.vs(R); k.grid({ name: 'pockets', w: 130, h: 44, k: 1.3, cols: k.N(12, 7), v, keep: true, bone: 'body', gate: 'none', seat: 'own', shine: .7, at: (u, j) => { const a = (u * 2 - 1) * 47 * D, r = R[j][1] - (Math.abs(u * 2 - 1) > .99 ? 9 : 0); return [r * Math.sin(a), R[j][0], r * Math.cos(a)]; }, src: (u, j) => ['engineer:F', 4 + (u * 2 - 1) * 46, lerp(83, 46, v[j])] }); };
    // A beam on the back, in two leather straps, from the hip to the shoulder as on the cards. Measured on
    // the slim body, not on the card's: there its upper end stood in the air beside him (asp67, 29 December
    // 2026: "engineers back asset slipped"). It ends below the helmet's guard and the headcloth.
    const beam = (k, w) => {
        // or right across his back, in two loops of rope
        if (w.beam === 'across') { k.box('beam', [[-84, 148, -59], [84, 148, -59]], [[17, 14], [17, 14]], [0, 1, 0], { chart: 'beam', w: 110, h: 150, k: 1.1, bone: 'body', noocc: false, src: () => ['R', -15, 192] });
            for (const s of [-1, 1]) k.box('binding' + s, [[44 * s, 148, -59], [54 * s, 148, -59]], [[19.5, 16.5], [19.5, 16.5]], [0, 1, 0], { chart: 'binding', borrow: s > 0, w: 80, h: 22, k: 1.2, bone: 'body', src: () => ['R', -15, 192] }); return; }
        const a = w.cape ? [14, 45, -67.5] : [24, 50, -62.5], b = w.cape ? [-66, 159, -71] : [-53, 144, -67.5], d = norm(add(b, a, -1)), A = norm(cross(d, [0, 0, 1])), at = t => a.map((x, i) => lerp(x, b[i], t));
        k.box('beam', [a, b], [[12, 11], [12, 11]], A, { chart: 'beam', w: 110, h: 150, k: 1.1, bone: 'body', noocc: false, src: (s, t) => along('engineer:B', [-62, 60], [82, 163.4], 12.5)(s * .9, t) });
        for (const [i, t] of [.30, .72].entries()) k.box('binding' + i, [at(t - .055), at(t + .055)], [[14, 13], [14, 13]], A, { chart: 'binding', w: 80, h: 22, k: 1.2, bone: 'body', src: (s, t2) => along('engineer:B', [-23, 95], [-9, 107], 19)(s * .8, t2) }); };
    // A lantern at the belt: a foot, a roof with a ring to hang it by, four thin bars, and in the open
    // middle a candle. (Until build 1540 it was one solid painted piece, which stayed dull when the
    // light in it was lit; asp67, 29 December 2026.) FLAME: where it burns, which the renderer draws.
    W.LAMP = [60, 74, 64]; W.FLAME = 70;
    // Before there was gilding it was fired clay on a cord.
    const lamp = (k, rough) => { const [x, , z] = W.LAMP, rigid = W.LAMP, turned = (name, R, h, from, half) => k.sweep(name, R.map(r => [x, r[0], z]), R.map(r => r[1]), { chart: rough ? 'clay' : name, w: 84, h, k: 1.3, c: 10, c2: 6, keep: true, bone: 'body', rigid, shine: rough ? 0 : .8, src: along('e.worker:L', [-14, from], [-14, from === 39 ? 46 : 97], half) });
        turned('lampfoot', [[45, .5], [45.2, 14.5], [50, 15.5], [53, 14.5], [53.4, .5]], 26, 39, 17); turned('lamp', [[79.6, .5], [80, 14.5], [82, 16], [87, 14.5], [94, 7.5], [99, 4.4], [104, 3.4], [105, .5]], 44, 82, [[0, 17], [.3, 18], [.8, 9], [1, 5]]);
        const thin = k.near ? 1.5 : 2; for (const i of [0, 1, 2, 3]) { const a = (i + .5) * PI / 2, p = y => [x + 11.6 * Math.sin(a), y, z + 11.6 * Math.cos(a)]; k.box('lampbar' + i, [p(52), p(81)], [[thin, thin], [thin, thin]], [Math.cos(a), 0, -Math.sin(a)], { chart: rough ? 'clay' : 'gold', borrow: true, bone: 'body', rigid, shine: rough ? 0 : 1 }); }
        k.sweep('candle', [[x, 52, z], [x, 53, z], [x, 63.4, z], [x, 64.2, z]], [4.4, 5, 4.6, .4], { chart: 'wax', w: 24, h: 16, c: 7, c2: 5, keep: true, bone: 'body', rigid, src: () => ['priest:B', 0, 90] });
        const o = { bone: 'body', rigid, m: 4, mid: [x, 111, z], closed: true, noocc: true }; k.tube('lampring', t => { const a = t * 2 * PI; return [x + 7.5 * Math.sin(a), 111 + 7.5 * Math.cos(a), z]; }, 2.6, k.near ? 10 : 6, rough ? { ...o, chart: 'cord', shine: 0, gate: 'none' } : o); };
    const pouch = k => { const [x, , z] = W.LAMP, rigid = W.LAMP, y = 78, R = [[-28, .5], [-26, 9], [-19, 17], [-8, 21], [3, 20.5], [6, 18.5], [2, 15]];
        k.sweep('pouch', R.map(r => [x - 6, y + r[0], z - 4]), R.map(r => [r[1], r[1] * .8]), { chart: 'pouch', w: 110, h: 40, k: 1.2, c: 10, c2: 6, keep: true, bone: 'body', rigid, src: along('e.slinger:F', [63, 66], [63, 106], [[0, 14], [.3, 24], [1, 27]]) });
        for (const [i, [a, b, c]] of [[-8, 5, 4], [7, 5, 5], [0, 7, -6], [1, 12, 2]].entries()) k.ball('stone' + i, [x - 6 + a, y + b, z - 4 + c], [0, 1, .4], 8, { chart: 'pebble', from: ['e.slinger:F', -92, 53, 12, 12], bone: 'body', rigid, noocc: true, big: true }); };
    W.body = (k, w) => {
        if (w.collar) collar(k, w.collar);
        if (w.robe) { turn(k, 'robe', w.robe, ROBE, 420, 160, { folds: true }); if (w.panel) panel(k, w.panel, 140, 27, 20, 28, [[24, 78], [42, 74.5], [62, 70.5], [84, 68.5], [104, 65.5], [126, 61.5], [149, 56.5]], ['e.priest:F', 13, 27, 30, 137, 30]); }
        else if (w.panel === 'panel.apron') panel(k, w.panel, 80, 47, 41, 46, HEM, ['e.engineer:F', 14, 50, 56, 107, 52]);
        else if (w.panel) panel(k, w.panel, 80, 41, 12.5, 20, HEM, w.panel === 'panel.elite' ? ['e.elite_archer:F', 18, 12, 18, 118, 50] : w.panel === 'panel.gold' ? ['e.champion:F', 14, 14, 21, 86, 37] : ['e.warrior:F', 21, 14, 21, 88, 40]);
        if (w.pockets) pockets(k);
        if (w.beam) beam(k, w);
        if (w.lamp) lamp(k, w.rough);
        if (w.pouch) pouch(k);
        W.trims(k, w); };
    W.ROBE = ROBE;
    // The sleeve of a robe: wide at the wrist, the hand comes out of it. Like the arms in figureshapes.js.
    W.SLEEVE = [[-3, 10, 11], [4, 19, 20], [12, 26, 27], [22, 30, 31], [25, 30.95, 31.95], [29, 32.23, 33.23], [33, 33.5, 34.5], [43, 36.5, 37.5], [45.5, 35, 36], [44, 26, 27], [48, 25.8, 26.6], [58, 25, 25.4], [68, 18.5, 19], [74.5, .5, .5]];

    // ---------- in the hands ----------
    // Upright through the hand, as in figureshapes.js: x, z where it stands, 105 the hand.
    const GRIP = 105;
    W.tools = (k, w, X, Z) => {
        const up = (R, dz = 0) => R.map(r => [X, r[0], Z + (r[2] || 0) + dz]), held = w.held, { sweep, tube, ball, near } = k;
        const haft = (y0, y1, r) => sweep('haft', up([[y0], [y0 + 2], [lerp(y0, y1, .5)], [y1 - 2], [y1]]), [2, r, r, r * .95, 2], { chart: 'haft', w: 30, h: 110, k: 1, c: 7, c2: 4, keep: true, bone: 'held', src: along('worker:R', [13, 92], [60, 71], 8) });
        // The axe goes with the age (build 1539): a round stone tied to a stick, then a flint knapped to an
        // edge, then copper, and iron as on the card.
        const made = w.made || 'iron', early = made === 'stone' || made === 'neolithic';
        if (held === 'axe') { haft(76, early ? 200 : 204, 6.6); }
        if (held === 'axe' && early) { const y = 184, stone = made === 'stone';
            if (stone) { const Q = [[-25, .5, .5], [-23, 9, 8], [-14, 16, 13], [0, 19.5, 15.5], [14, 19, 15], [27, 14.5, 11.5], [35, 7.5, 6.5], [36.5, .5, .5]]; sweep('axehead', Q.map(q => [X, y + 1.2 * Math.sin(q[0]), Z + 4 + q[0]]), Q.map(q => [q[1], q[2]]), { chart: 'rock', w: 90, h: 60, k: 1.3, c: 9, c2: 6, A: [0, 1, 0], keep: near, bone: 'held', src: () => ['e.engineer:R', 68, 62] }); }
            else k.box('axehead', [-20, -17, -4, 14, 34, 45, 47].map(z => [X, y - .10 * z, Z + z]), [[8, 5], [11, 8], [15, 10], [17, 9], [23, 5.5], [25, 1.4], [24, .4]], [0, 1, 0], { chart: 'flint', w: 120, h: 66, k: 1.2, bone: 'held', src: () => ['e.engineer:R', 68, 62] });
            tie([y, 4], stone ? [15.4, 20] : [11.4, 17.5]); }
        // two thongs crossed over what is tied to the shaft. c: how high, how far forward; r: to the side, and along the slant
        function tie(c, r) { for (const s of [-1, 1]) tube('tie' + s, t => { const a = t * 2 * PI; return [X + r[0] * Math.sin(a), c[0] + r[1] * .72 * Math.cos(a), Z + c[1] * .4 + s * r[1] * .69 * Math.cos(a)]; }, 3.3, near ? 14 : 7, { chart: 'lash', w: 60, h: 14, uv: (u, j) => [.04 + .92 * Math.abs(j / (near ? 14 : 7) * 4 % 2 - 1), u], gate: 'none', shine: 0, bone: 'held', closed: true, m: 5, up: [.0001, 0, 1], wide: 1.3, src: () => ['militia:B', 0, 130] }); }

        if (held === 'axe' && !early) {
            k.box('axehead', [-11, -8, 12, 36, 44, 46].map(z => [X, 184 - .12 * z, Z + z]), [[11, 6], [13, 8.5], [14.5, 8.5], [25, 5.4], [28.5, 1.6], [28, .4]], [0, 1, 0], { chart: made === 'bronze' ? 'axehead.bronze' : 'axehead', w: 150, h: 66, k: 1.2, bone: 'held', shine: 1, src: (s, t, i) => along('worker:R', [74, 79], [57, 13], [[0, 9], [.35, 12], [.8, 21], [1, 20]])(i % 2 ? s * .4 : s, cl(t, .03, .97)) }); }
        // For the field: a sickle instead of the axe, open towards the front, and in the other hand the
        // straw he has cut. Both are there only while he reaps (figures.js). The blade is of his age.
        if (held === 'axe') { const Y = (y0, y1, R, name) => sweep(name, up(R.map((r, i) => [lerp(y0, y1, i / (R.length - 1))])), R, { chart: 'haft', borrow: true, c: 6, c2: 4, keep: true, bone: 'sickle', src: () => ['worker:R', 13, 92] });
            Y(86, 126, [3, 6, 5.4, 6.4, 3], 'sicklegrip');
            const C = [[122, 0, 3], [134, -5, 6.4], [147, -6, 7.6], [161, 1, 8.2], [172, 14, 8], [177, 30, 7.2], [173, 46, 5.6], [163, 57, 3], [156, 61, .4]];
            sweep('sickle', C.map(c => [X, c[0], Z + c[1]]), C.map((c, i) => [i < 8 ? (early ? 2.6 : 1.7) : .4, c[2]]), { chart: early ? 'flint' : made === 'bronze' ? 'bronze' : 'steel', borrow: true, uv: (u, v) => [.08 + .84 * Math.abs(2 * u - 1), .12 + .76 * v], c: 6, c2: 4, keep: near, bone: 'sickle', shine: early ? 0 : 1, src: () => ['worker:R', 60, 40] });
            // stalks through the fist, and above it each with its ear; from farther off one bundle
            const stalk = (name, x, z, r, o) => { const at = h => { const f = Math.max(0, (h - 105) / 60); return [-X + x * (.16 + .84 * f ** 1.2), h - 6 * f * Math.hypot(x, z) / 20, Z + z * (.16 + .84 * f ** 1.2) + 9 * f * f]; }; sweep(name, [70, 100, 128, 138, 156, 170].map(at), r, { chart: 'straw', w: 70, h: 100, k: 1.2, bone: 'sheaf', src: () => ['priest:B', 0, 90], ...o }); };
            stalk('sheaf', 0, 0, near ? [5, 5, 5, 6, 5.4, .4] : [7, 6, 9, 13, 14, 5], { c: 8, c2: 6 });
            if (near) for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i < 4 ? 11 : 20; stalk('ear' + i, r * Math.sin(a), r * Math.cos(a), [1.5, 1.7, 1.6, 4.4, 4.2, .4], { c: 5, c2: 3, borrow: true, uv: (u, v) => [(u * .3 + i * .1) % 1, v] }); } }
        if (held === 'hammer') { haft(76, 196, 7);
            k.box('hammerhead', [-31, -28, 28, 31].map(z => [X, 184, Z + z]), [[15, 14], [18, 17], [18, 17], [15, 14]], [0, 1, 0], { chart: 'hammerhead', w: 120, h: 60, k: 1.2, bone: 'held', shine: 1, src: (s, t) => ['e.engineer:R', 68 + 13 * s + 5 * (t - .5), 62 + 34 * (t - .5)] });
            ball('peg', [X, 202, Z], [0, 1, 0], 8, { chart: 'nail', from: ['militia:R', 91.5, 68.5, 9, 9], bone: 'held', deep: .5, noocc: true, big: true }); }
        if (held === 'khopesh') { const R = [[86, 6, 0], [88, 7, 0], [122, 6.5, 0]]; sweep('grip', up(R), R.map(r => r[1]), { chart: 'haft', w: 30, h: 110, c: 7, c2: 4, keep: true, bone: 'held', src: along('worker:R', [13, 92], [60, 71], 8) });
            const C = [[118, 5, 7, 0], [135, 4.8, 9, 1], [152, 4.6, 10.5, 4], [170, 4.4, 12, 7], [186, 4.2, 12.5, 6], [200, 3.8, 12, -2], [210, 3.2, 10, -16], [213, 2.2, 6.5, -32], [210, .3, .5, -47]];
            sweep('khopesh', C.map(c => [X, c[0], Z + c[3]]), C.map(c => [c[1], c[2]]), { chart: 'khopesh', w: 40, h: 110, k: 1.2, c: 6, c2: 4, keep: near, bone: 'held', shine: 1, src: (s, t) => { const [x, y, h] = key([[0, 24, 92, 8], [.2, 38, 74, 8], [.45, 58, 57, 9], [.7, 82, 47, 9], [.88, 104, 58, 8], [1, 114, 74, 2]], t), n = key([[0, .7, .7], [.45, .5, .86], [.7, 0, 1], [1, -.9, .4]], t); return ['e.champion:R', x + n[0] * h * s * .85, y + n[1] * h * s * .85]; } });
            ball('pommel', [X, 82, Z], [0, -1, 0], 8.5, { bone: 'held', big: true, round: true, noocc: true }); tube('guard', t => { const a = t * 2 * PI; return [X + 13 * Math.sin(a), 120, Z + 15 * Math.cos(a)]; }, 4.6, near ? 12 : 7, { bone: 'held', closed: true, noocc: true, m: 5, up: [.0001, 1, 0] }); }
        if (held === 'sling') { const thong = { chart: 'haft', w: 30, h: 110, c: 5, c2: 3, keep: true, bone: 'held', src: along('worker:R', [13, 92], [60, 71], 8) };
            for (const s of [-1, 1]) sweep('thong' + s, up([[104, 0, 0], [124, 0, 6 * s], [146, 0, 13 * s], [164, 0, 17 * s], [178, 0, 13 * s], [185, 0, 0]]), [[2.6, 2.6], [3, 3], [4, 3.4], [9, 3.6], [11, 3.6], [11, 3.6]], thong);
            ball('slingstone', [X, 168, Z], [1, 0, 0], 12.5, { chart: 'pebble', from: ['e.slinger:F', -92, 53, 12, 12], bone: 'held', big: true, noocc: true }); ball('slingstone2', [X, 168, Z], [-1, 0, 0], 12.5, { chart: 'pebble', from: ['e.slinger:F', -92, 53, 12, 12], bone: 'held', big: true, noocc: true }); }
        // The priests' staffs, of gilt wood.
        const pole = { chart: 'staff', w: 34, h: 170, k: 1, c: 8, c2: 5, keep: true, bone: 'pilum', shine: 1, src: along('priest:F', [-88, 25], [-88, 118], 8) }, knob = (y, r, d = 4.2) => tube('knob' + y, t => { const a = t * 2 * PI; return [X + r * Math.sin(a), y, Z + r * Math.cos(a)]; }, d, near ? 10 : 6, { bone: 'pilum', closed: true, noocc: true, m: 4, up: [.0001, 1, 0] });
        const shaft = top => sweep('staff', up([[1], [2.5], [12], [16], [120], [top]]), [1, 8.5, 9, 7, 7, 7], pole);
        if (W.staffs[held]) W.staffs[held]({ ...k, X, Z, up, pole, knob, shaft });
        W.arms(k, w, { X, Z, up, haft, GRIP, pole, knob });
        if (held === 'staff.eagle') { shaft(262); for (const [y, r] of [[34, 7.5], [212, 7.5], [221, 9], [258, 9]]) knob(y, r);
            tube('laurel', t => { const a = (.10 + .80 * t) * 2 * PI; return [X + 23 * Math.sin(a + PI), 241 - 20 * Math.cos(a + PI), Z]; }, 5, near ? 16 : 9, { bone: 'pilum', noocc: true, m: 5, mid: [X, 241, Z - 60], r: t => .55 + .55 * Math.abs(Math.sin(t * PI * 6)) + .1 });
            sweep('eagle', up([[262], [264], [275], [290], [300], [307], [314], [320], [321]].map((r, i) => [r[0], 0, [0, 0, 1, 2, 2, 3, 5, 5, 5][i]])), [[4, 4], [8, 7], [14, 11], [15, 11], [10, 8], [7.5, 7], [8.4, 8], [5.5, 5.5], [.5, .5]], { ...pole, chart: 'eagle', w: 60, h: 70, k: 1.3, c: 9, src: along('priest:F', [-92, 266], [-91, 320], [[0, 7], [.3, 13], [.55, 13], [.8, 7], [1, 5]]) });
            sweep('beak', [[X, 314, Z + 10], [X, 313, Z + 16], [X, 309, Z + 21]], [[4, 4], [3.2, 3.4], [.4, .4]], { ...pole, borrow: true, c: 5, c2: 4 });
            const L = [[-101, 292], [-108, 283], [-117, 276], [-126, 271], [-134, 268]], U = [[-101, 304], [-109, 309], [-119, 314], [-128, 314], [-136, 302]];
            for (const back of [0, 1]) for (const s of [-1, 1]) k.grid({ name: 'pinion' + s + back, chart: 'pinion', w: 50, h: 56, k: 1.5, cols: 2, v: k.lin(4), keep: true, flip: (back ? 1 : -1) * s > 0, bone: 'pilum', gate: 'none', seat: 'own', shine: 1, noocc: true, at: (u, j) => { const x = lerp(L[j][0], U[j][0], u), y = lerp(L[j][1], U[j][1], u); return [X + (x + 93) * -s, y, Z + 1 + (back ? -3.4 : 3.4) * (1 - Math.abs(2 * u - 1)) - 5 * (j / 4) ** 2]; }, uv: (u, j) => [j / 4, u], src: (u, j) => ['priest:F', lerp(L[j][0], U[j][0], u), lerp(L[j][1], U[j][1], u)] }); }
        if (held === 'staff.ankh') { shaft(246); for (const [y, r] of [[30, 8], [203, 8.5]]) knob(y, r, 5);
            for (const [i, y] of [[0, 48], [1, 148], [2, 192]]) sweep('inlay' + i, up([[y - 7], [y - 6.5], [y + 6.5], [y + 7]]), [6, 8.2, 8.2, 6], { chart: 'inlay', w: 36, h: 18, k: 1.2, c: 8, c2: 5, keep: true, bone: 'pilum', seat: 'seat', src: along('e.priest:F', [-88, 183], [-88, 195], 9) });
            k.box('arms', [-33, -30, -8, 8, 30, 33].map(x => [X + x, 243, Z]), [[8, 5], [10.5, 6], [6.5, 6], [6.5, 6], [10.5, 6], [8, 5]], [0, 1, 0], { chart: 'crossbar', w: 90, h: 70, k: 1.2, bone: 'pilum', shine: 1, src: (s, t) => ['e.priest:F', lerp(-116, -58, t), 233 + 7 * s] });
            tube('loop', t => { const a = t * 2 * PI, w0 = .5 - .5 * Math.cos(a); return [X + 17.5 * Math.sin(a) * (.62 + .5 * (1 - (1 - w0) ** 2)) * .92, 250 + 40 * w0 ** .92, Z]; }, 6, near ? 18 : 10, { bone: 'pilum', noocc: true, m: 6, mid: [X, 270, Z - 80] }); }
    };
    // A round shield with a sun on it, where the long one is held.
    // from: on the card, the middle of the boss, the disc and the outer edge of the rim (a round shield seen a little from the side)
    W.sun = (k, chart, at) => { const r = 53, n = k.near ? 4 : 2, m = k.N(32, 16), [OX, OY] = (W.ROUNDS[chart] || [])[5] || [1, 1], pt = (a, t, d) => at(r * t * Math.sin(a) * OX, 9 + r * t * Math.cos(a) * OY, 11 * (1 - t * t) - 4 + d), [view, B, C, X] = W.ROUNDS[chart] || (chart === 'sun.gold' ? ['e.champion:L', [8.5, 106.7], [14.2, 106.7, 48.6, 56.5], [17.2, 106.5, 57.3, 64.9]] : ['e.warrior:L', [6, 105.9], [10.7, 105.5, 48.7, 55.2], [14.1, 104.9, 56, 63.4]]);
        for (const back of [0, 1]) k.grid({ name: back ? 'planks' : 'sun', chart: back ? 'planks' : chart, w: back ? 96 : 124, h: back ? 168 : 124, k: back ? .7 : 1.6, cols: k.N(24, 12), v: k.lin(n), keep: true, closed: true, flip: !back, bone: 'shield', gate: 'none', seat: back ? 'own' : 'auto', shine: back ? 0 : 1, at: (u, j) => pt((u * 2 - 1) * PI, j / n, back ? -4 : 0), uv: (u, j) => [.5 + .49 * j / n * Math.sin((u * 2 - 1) * PI), .5 - .49 * j / n * Math.cos((u * 2 - 1) * PI)], src: back ? () => ['legionary:B', -84, 60] : (u, j) => { const t = j / n, a = (u * 2 - 1) * PI; return [view, lerp(B[0], C[0], t) + C[2] * t * Math.sin(a) + (C[4] || 0) * t * Math.cos(a), lerp(B[1], C[1], t) + C[3] * t * Math.cos(a)]; } });
        // the rim: an even ring, painted from the upper right quarter of the card's and its mirror image
        const fold = j => { const x = 4 * j / m % 2; return x > 1 ? 2 - x : x; }, wide = u => Math.cos((u - .25) * 2 * PI);
        k.grid({ name: 'sunrim', chart: 'sunrim', w: 96, h: 32, k: 1.3, cols: k.near ? 6 : 4, v: k.lin(m), keep: true, flip: true, bone: 'shield', gate: 'none', seat: 'own', shine: 1, at: (u, j) => { const a = j / m * 2 * PI, q = 57 + 5.4 * wide(u); return at(q * Math.sin(a) * OX, 9 + q * Math.cos(a) * OY, -2 + 6 * Math.sin((u - .25) * 2 * PI)); },
            uv: (u, j) => [cl(fold(j), .01, .99), .5 + .5 * wide(u)], src: (u, j) => { const a = (12 + 76 * fold(j)) * D, f = .5 + .42 * wide(u), [x, y, p, q, z = 0] = C.map((c, i) => lerp(c, X[i], f)); return [view, x + p * Math.sin(a) + z * Math.cos(a), y + q * Math.cos(a)]; } });
        if (!(W.ROUNDS[chart] || [])[4]) k.ball('sunboss', at(0, 9, 5), norm(add(at(0, 0, 1), at(0, 0, 0), -1)), 16, { bone: 'shield', deep: .75, big: true }); };
    // A war horse's armour: plates down the neck, one for the face, and one across the breast.
    W.bard = (k, { half, big, flank, NECK, HEAD, along, N }) => {
        const up = [...NECK].reverse(), R = [[246, 0], [225, 4], [223, 0], [204, 4], [202, 0], [181, 4], [179, 0], [157, 4.5]];
        const V = k.vs(R.map(r => [r[0], r[1]])); half({ name: 'bardneck', hem: V, w: 130, h: 104, k: 1, cols: N(8, 5), v: V, keep: true, bone: 'poll', gate: 'none', shine: 1, at: (u, j) => { const [y, off] = R[j], [z, d, w] = key(up, y), a = lerp(58, 180, u) * D; return [(w + 3 + off) * Math.sin(a), y, z + (d + 3 + off) * Math.cos(a)]; } });
        // the face plate narrows between the eyes, as on the card: the pony looks out past it with its own
        const F = [[-.12, 30], [0, 54], [.10, 64], [.19, 62], [.25, 43], [.32, 31], [.50, 28], [.76, 27]];
        half({ name: 'bardface', w: 60, h: 90, k: 1.4, cols: N(6, 4), v: k.vs(F.map(r => [r[0] * 87, 0])), keep: true, bone: 'poll', gate: 'none', shine: 1, noocc: true, at: (u, j) => { const [t, wide] = F[j], [d, w] = key(HEAD, t), a = u * wide * D, [z, y] = along([t, d + 3.4], a); return [(w + 3.4) * Math.sin(a), y, z]; } });
        const B = [0, .06, .5, .94, 1];
        half({ name: 'bardbreast', w: 130, h: 60, k: 1.2, cols: N(8, 5), v: B, keep: true, noocc: true, bone: 'horse', gate: 'none', shine: 1, at: (u, j) => { const a = u * 88 * D, y = lerp(lerp(132, 160, u), lerp(74, 126, u ** .8), B[j]), z = 45 + 64 * Math.sqrt(Math.max(.1, 1 - ((y - 119) / 60) ** 2)) * Math.cos(a), off = [0, 4.5, 5.5, 4.5, 0][j]; return [u === 0 ? 0 : flank(y, Math.min(z, 105)) + off * Math.sin(a), y, z + off * Math.cos(a)]; } }); };
    W.kit = { D, lerp, key, norm, cross, dot, add, smooth, sup, cl, along, crown, brow, ringAt, fan, panel, turn, feather, cloth, disc, HEM, ROBE, CROWN, CAP, CLOTH };
    // The chariot of the Egyptians behind its pony, in the pony's own measures: a cab with the sun on it,
    // open to the front, where its sides run out into the shafts; two wheels with eight spokes.
    W.cart = (k, { big, sweep, CART, TRUNK, LIFT, H }) => {
        const Z = CART.AXLE, FLOOR = (CART.SEAT[0] + 38) / H - LIFT, near = k.near, own = { bone: 'horse', gate: 'none', seat: 'own' };
        // the side seen from above, from the middle of the back to the front: x, z before the axle, and how high its upper and its lower edge are there
        const Q = [[0, -31, 217, 94], [44, -29, 217, 94], [70, -19, 217, 94], [82, 0, 217, 94], [85, 28, 217, 94], [84, 54, 214, 98], [82, 76, 194, 102], [77, 101, 149, 109], [70, 118, 139, 115], [58, 151, 137, 127]], n = 2 * Q.length - 2;
        const side = i => { const s = i - n / 2, q = Q[Math.abs(s)]; return [Math.sign(s) * q[0], ...q.slice(1)]; }, L = [0]; for (let i = 1; i <= n; i++) { const a = side(i - 1), b = side(i); L.push(L[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])); }
        const wall = (i, t, d) => { const [x, z, y1, y0] = side(i), w = 1 - .09 * t + .02 * Math.sin(t * PI) - d; return big([x * w, lerp(y1, y0, t), Z + 20 + (z - 20) * w]); };
        for (const inner of [0, 1]) k.grid({ name: inner ? 'lining' : 'cab', chart: inner ? 'planks' : 'cab', borrow: !!inner, w: 520, h: 124, k: .8, cols: n, v: [0, .5, 1], keep: true, flip: !inner, noocc: !!inner, ...own, seat: inner ? 'own' : 'auto', at: (u, j) => wall(Math.round(u * n), j / 2, inner * .05), uv: (u, j) => inner ? [.3 + .4 * u, .3 + .2 * j] : [L[Math.round(u * n)] / L[n], j / 2], src: inner ? () => ['legionary:B', -84, 60] : undefined });
        // its floor, and the wall towards the pony
        k.grid({ name: 'floor', chart: 'planks', borrow: true, w: 10, h: 10, cols: 12, v: [0, 1], keep: true, noocc: true, ...own, at: (u, j) => { const [x, z] = side(3 + Math.round(u * 12)); return big(j ? [0, FLOOR, Z + 30] : [x * .93, FLOOR, Z + Math.min(z, 80)]); }, uv: (u, j) => [.2 + .6 * u, .2 + .4 * j], src: () => ['legionary:B', -84, 60] });
        for (const inner of [0, 1]) k.grid({ name: 'front', chart: inner ? 'planks' : 'cab', borrow: true, w: 10, h: 10, cols: 6, v: [0, 1], keep: true, flip: !!inner, noocc: true, ...own, at: (u, j) => { const s = u * 2 - 1; return big([80 * s * (j ? .93 : 1), j ? 100 : 194 - 22 * Math.cos(s * PI / 2), Z + 78 + (inner ? 10 : 14) * Math.cos(s * PI / 2)]); }, uv: (u, j) => inner ? [.2 + .6 * u, .3 + .3 * j] : [.27 + .03 * u, .25 + .6 * j], src: () => ['legionary:B', -84, 60] });
        const edge = (t, e) => { const x = t * n, i = Math.min(n - 1, Math.floor(x)), a = wall(i, e, 0), b = wall(i + 1, e, 0); return a.map((v, m) => lerp(v, b[m], x - i)); }, rim = { bone: 'horse', mid: big([0, 150, Z + 30]), m: 5 };
        k.tube('cabrim', t => edge(t, 0), 9, near ? 20 : 14, rim); k.tube('cabfoot', t => edge(t, 1), 7.5, near ? 18 : 14, rim); k.tube('frontrim', t => { const s = t * 2 - 1; return big([80 * s, 194 - 22 * Math.cos(s * PI / 2), Z + 78 + 12 * Math.cos(s * PI / 2)]); }, 6, near ? 8 : 5, rim);
        // the shafts along the pony's sides, and the girth that holds them
        for (const s of [-1, 1]) k.tube('shaft' + s, t => big(key([[0, 58 * s, 132, -80], [.5, 56.5 * s, 138, -20], [1, 50 * s, 147, 48]], t)), 6, near ? 6 : 3, rim);
        const [cy, hy, hx] = key([...TRUNK].reverse(), 12); k.grid({ name: 'girth', chart: 'rein', borrow: true, w: 10, h: 10, cols: k.N(14, 8), v: [0, 1], keep: true, closed: true, noocc: true, ...own, at: (u, j) => { const a = u * 2 * PI; return big([(hx + 3) * Math.sin(a), cy + (hy + 3) * Math.cos(a), 5 + 14 * j]); }, uv: (u, j) => [.2 + .5 * j, .1 + .8 * Math.abs(2 * u - 1)], src: () => ['equites:L', -96, 155] });
        // the wheels, on their axle
        const y = CART.R - LIFT, wood = { chart: 'haft', w: 30, h: 110, keep: true, bone: 'horse', src: along('worker:R', [13, 92], [60, 71], 8) };
        sweep('axle', [[-96, y, Z], [96, y, Z]].map(big), [8, 8], { ...wood, A: [0, 1, 0], c: 6, c2: 4 });
        for (const s of [-1, 1]) sweep('post' + s, [[80 * s, y, Z], [80 * s, 102, Z]].map(big), [[6, 9], [6, 9]], { ...wood, borrow: true, A: [1, 0, 0], c: 5, c2: 4 });
        const rn = near ? 20 : 12, on = { keep: true, bone: 'wheels', gate: 'none', c: near ? 6 : 4, c2: 4, k: 1 };
        for (const s of [-1, 1]) { const x = 101 * s, at = (a, r) => big([x, y + r * Math.cos(a), Z + r * Math.sin(a)]);
            sweep('rim' + s, Array.from({ length: rn + 1 }, (_, i) => at(i / rn * 2 * PI, CART.R - 9)), Array(rn + 1).fill([14, 9].map(big1 => big1 * H)), { ...on, chart: 'rim', w: 220, h: 34, src: (q, t) => ['e.horse_carriage:L', 70 + (42 + 4.4 * q) * Math.cos(t * 2 * PI), 54 + (42 + 4.4 * q) * Math.sin(t * 2 * PI)] });
            for (let i = 0; i < 8; i++) sweep('spoke' + s + i, [at((i + .5) / 8 * 2 * PI, 8), at((i + .5) / 8 * 2 * PI, CART.R - 14)], [[7, 7.5], [5.5, 6]], { ...on, A: [1, 0, 0], c: near ? 6 : 3, c2: 3, chart: 'spoke', w: 26, h: 46, src: along('e.horse_carriage:L', [60, 54], [33, 54], 3.6) });
            sweep('hub' + s, [[x - 18 * s, y, Z], [x - 17 * s, y, Z], [x + 14 * s, y, Z]].map(big), [6 * H, 15 * H, 13 * H], { ...on, A: [0, 1, 0], chart: 'spoke', borrow: true, src: along('e.horse_carriage:L', [60, 54], [33, 54], 3.6) });
            k.ball('nave' + s, big([x + 13 * s, y, Z]), [s, 0, 0], 13.5 * H, { chart: 'nave', from: ['e.horse_carriage:L', 70, 54, 10, 10], bone: 'wheels', deep: .7, big: true, noocc: true }); }
        fan(k, 'plume', 'plume', { c: big([0, 238, 100]), up: [0, .985, -.17], out: [0, .17, .985], thick: [1, 0, 0], r: [32 * H, 74 * H], arc: 58, t: [6, 11], bone: 'poll', src: (t, f) => { const q = 4 * t * (1 - t); t = 1 - t; return ['e.horse_carriage:L', lerp(lerp(-113, -72, t), lerp(-129, -61, t), f), lerp(lerp(193, 182, t) + 7 * q, lerp(197, 183, t) + 22 * q, f)]; } });
        k.tube('plumefoot', t => { const a = (t * 2 - 1) * 60 * D, r = 33 * H, c = big([0, 238, 100]); return [0, c[1] + r * (Math.cos(a) * .985 + Math.sin(a) * .17), c[2] + r * (Math.sin(a) * .985 - Math.cos(a) * .17)]; }, 6.5, near ? 10 : 5, { bone: 'poll', mid: big([0, 238, 100]) });
    };
    if (typeof module !== 'undefined') module.exports = W;
})(typeof window !== 'undefined' ? window : globalThis);
