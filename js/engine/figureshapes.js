// CardFigure -- the shapes of the units that are drawn after their cards (CharacterCards).
//
// Every outline was measured on the unit's own card, in the card's pixels: x to the viewer's
// right seen from the front, y up from the ground, z towards the viewer. S turns them into the
// game's units. The painting on them is the card's as well, laid on by tools/figures/bake.py;
// how they move is in figures.js. Pictures only: no rule knows about any of this.
(function (root) {
    if (typeof module !== 'undefined' && typeof require !== 'undefined') { require('./figurewear.js'); require('./figurepeoples.js'); require('./figureparrot.js'); }
    const PI = Math.PI, D = PI / 180, S = .0058, lerp = (a, b, t) => a + (b - a) * t, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = t => { t = cl(t); return t * t * (3 - 2 * t); };
    const key = (list, x) => { for (let i = 1; i < list.length; i++) if (x <= list[i][0] || i === list.length - 1) { const a = list[i - 1], b = list[i], t = cl((x - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, k) => lerp(v, b[k + 1], t)); } };
    const spline = (rows, m) => { const o = []; for (let i = 0; i < rows.length - 1; i++) for (let s = 0; s < m; s++) { const t = s / m, p = rows[Math.max(0, i - 1)], a = rows[i], b = rows[i + 1], c = rows[Math.min(rows.length - 1, i + 2)];
        o.push(a.map((_, k) => .5 * (2 * a[k] + (b[k] - p[k]) * t + (2 * p[k] - 5 * a[k] + 4 * b[k] - c[k]) * t * t + (3 * a[k] - p[k] - 3 * b[k] + c[k]) * t * t * t))); } o.push(rows[rows.length - 1]); return o; };
    const sup = (a, n) => { const s = Math.sin(a), c = Math.cos(a), e = 2 / n; return [Math.sign(s) * Math.abs(s) ** e, Math.sign(c) * Math.abs(c) ** e]; };
    const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const RIM = z => 232.5 + .27 * z;                       // the helmet's lower edge leans back
    const CHEST = 111, CAPEBADGE = 109, BADGE_R = 21.5, CAPE_R = 29;
    const SH = { c: [78, 93, 72], yaw: 20 * D, w: 48, h: 84 }, shieldAt = (lx, ly, lz) => { const s = Math.sin(SH.yaw), c = Math.cos(SH.yaw); return [SH.c[0] + lx * c + lz * s, SH.c[1] + ly, SH.c[2] - lx * s + lz * c]; };
    const PIL = [-91, 9];                                   // where the pilum stands: x, z

    // What each of them wears. The names are charts on the sheet: a part of the same shape in
    // another painting has the same name with an ending of its own.
    const STEEL = { bowl: 'bowl', band: 'band', cheek: 'cheek', guard: 'guard' };
    const INLAY = { chart: 'brow.inlay', high: 20, disc: true }, GILT = { chart: 'brow.gilt', high: 13, gilt: true, disc: true, half: true }, nemes = n => ({ nemes: 'nemes.' + n, dome: 'crown.' + n });
    const WHO = {
        'roman/legionary': { helmet: STEEL, crest: true, scarf: 1, torso: 'plate', skirt: 'skirt', arm: 'arm', foot: 'foot', shield: 'shield', held: 'pilum', cape: 'cape' },
        'roman/warrior': { helmet: { bowl: 'bowl.br', band: 'band.br', cheek: 'cheek.br' }, hair: 'low', scarf: 1, torso: 'plate.br', skirt: 'skirt.br', arm: 'arm.red', foot: 'boot', shield: 'shield', held: 'sword', cape: 'cape.line' },
        'roman/champion': { helmet: { bowl: 'bowl.br', band: 'band.gilt', cheek: 'cheek.gilt', guard: 'guard.br' }, crest: 'both', scarf: 2, torso: 'plate.lion', skirt: 'skirt.br', arm: 'arm.red', foot: 'greave', shield: 'shield.eagle', held: 'sword', cape: 'cape.laurel' },
        'roman/militia': { cap: true, hair: 'full', torso: 'vest', belt: true, hem: 'hem', arm: 'arm.cream', foot: 'boot', held: 'club' },
        'roman/archer': { cap: true, hair: 'full', torso: 'vest.archer', belt: true, hem: 'hem.archer', arm: 'arm.bracer', foot: 'boot', held: 'bow', quiver: 'quiver' },
        'roman/crossbowman': { helmet: STEEL, crest: true, torso: 'vest.cross', belt: true, hem: 'hem.cross', arm: 'arm.bracer', foot: 'boot', held: 'crossbow', quiver: 'quiver' },
        'roman/elite_archer': { helmet: { ...STEEL, band: 'band.laurel' }, crest: true, scarf: 1, torso: 'plate.belt', skirt: 'skirt', arm: 'arm.elite', foot: 'boot', held: 'bow.gilt', quiver: 'quiver.gilt', cape: 'cape.laurel' },
        'roman/equites': { mount: true, helmet: { ...STEEL, band: 'band.laurel', cheek: 'cheek.gilt' }, crest: true, scarf: 1, torso: 'plate.scale', belt: true, hem: 'hem.scale', arm: 'arm.red', foot: 'boot', held: 'lance', cape: 'cape.line' },
        'roman/worker': { hair: 'full', mop: 'mop', brow: { chart: 'headband', high: 23, tie: 'short' }, feather: 'feather.green', torso: 'vest.worker', belt: true, hem: 'hem.worker', arm: 'arm.linen', foot: 'boot', held: 'axe', lamp: true },
        'roman/engineer': { helmet: { ...STEEL, band: 'band.laurel', cheek: 'cheek.gilt' }, crest: true, scarf: 2, soft: true, torso: 'apron', pockets: true, hem: 'hem.apron', arm: 'arm', foot: 'boot', held: 'hammer', beam: true, cape: 'cape.line' },
        'roman/priest': { hood: 'hood', face: 'old', scarf: 1, scarfed: 'scarf.toga', soft: true, robe: 'robe.toga', arm: 'arm.toga', wide: true, foot: 'boot', held: 'staff.eagle' },
        'roman/scout_cavalry': { mount: true, cap: true, wreath: true, hair: 'full', scarf: 1, soft: true, torso: 'tunic.scout', belt: true, buckle: false, hem: 'hem.scout', arm: 'arm.scout', foot: 'boot', held: 'lance', cape: 'cape.plain', coat: 'palomino', saddle: 'saddle.scout', strap: false },
        'roman/heavy_cavalry': { mount: true, helmet: { bowl: 'bowl.br', band: 'band.gilt', cheek: 'cheek.gilt', guard: 'guard.br' }, crest: true, scarf: 1, scarfed: 'scarf.fur', torso: 'plate.lion', skirt: 'skirt.br', arm: 'arm.red', foot: 'boot', held: 'lance', tuft: true, cape: 'cape.ermine', coat: 'night', bard: true, saddle: 'saddle.heavy', strap: false },
        'egyptian/worker': { hair: 'full', dome: 'cap.linen', brow: { ...INLAY, high: 21 }, feather: 'feather.green', beard: 'goatee', collar: 'collar', torso: 'tunic', belt: true, buckle: false, hem: 'hem.tri', arm: 'arm.linen', foot: 'boot', held: 'axe', lamp: true },
        'egyptian/militia': { ...nemes('teal'), brow: GILT, feather: 'feather', beard: 'goatee', torso: 'vest.stud', belt: true, hem: 'hem.stud', arm: 'arm.linen', foot: 'boot', held: 'club' },
        'egyptian/warrior': { ...nemes('blue'), brow: { ...GILT, half: false }, beard: 'beard', scarf: 2, scarfed: 'scarf.linen', soft: true, torso: 'scale.gold', belt: true, buckle: 'disc', hem: 'hem.kilt', panel: 'panel', arm: 'arm.band', foot: 'boot', shield: 'sun.teal', held: 'sword', blade: 'blade.bronze' },
        'egyptian/champion': { ...nemes('gold'), brow: { ...GILT, disc: false }, cobra: true, beard: 'beard', collar: 'collar.broad', torso: 'scale.gold', belt: true, buckle: 'disc', hem: 'hem.kilt', panel: 'panel.gold', arm: 'arm.band', foot: 'boot', shield: 'sun.gold', held: 'khopesh', cape: 'cape.lotus' },
        'egyptian/slinger': { hair: 'full', mop: 'mop', brow: { chart: 'headcloth', high: 22, disc: true, tie: 'long' }, beard: 'goatee', torso: 'tunic.sash', belt: true, buckle: false, hem: 'hem.slinger', arm: 'arm.linen', foot: 'boot', held: 'sling', pouch: true },
        'egyptian/crossbowman': { ...nemes('stripe'), brow: INLAY, beard: 'goatee', collar: 'collar', torso: 'vest.quilt', belt: true, buckle: false, hem: 'hem.quilt', arm: 'arm.nile', foot: 'boot', held: 'crossbow', quiver: 'quiver.teal' },
        'egyptian/elite_archer': { ...nemes('stripe'), brow: INLAY, wings: true, beard: 'goatee', collar: 'collar.broad', torso: 'scale.gold', belt: true, buckle: 'disc', hem: 'hem.kilt', panel: 'panel.elite', arm: 'arm.gilt', foot: 'boot', held: 'bow.nile', quiver: 'quiver.lotus', cape: 'cape.nile' },
        'egyptian/engineer': { ...nemes('teal'), brow: GILT, beard: 'full', collar: 'collar.broad', torso: 'apron.egypt', belt: true, hem: 'hem.linen', panel: 'panel.apron', arm: 'arm.cuff', foot: 'boot', held: 'hammer', beam: true },
        'egyptian/priest': { nemes: 'veil', dome: 'veil.top', brow: { ...INLAY, high: 23 }, beard: 'beard', collar: 'collar.broad', robe: 'robe.lotus', panel: 'panel.lotus', arm: 'arm.robe', wide: true, foot: 'boot', held: 'staff.ankh' },
        'egyptian/scout_cavalry': { mount: true, ...nemes('stripe'), brow: GILT, beard: 'goatee', collar: 'collar', torso: 'tunic', belt: true, buckle: false, hem: 'hem.linen', arm: 'arm.bare', foot: 'boot', held: 'lance', tip: 'tip.gilt', coat: 'sand', saddle: 'saddle.sun', strap: 'strap.inlay' },
        'egyptian/horse_carriage': { mount: true, cart: true, nemes: 'nemes.teal', dome: 'dome.gilt', brow: { chart: 'brow.gilt', high: 15, gilt: true }, fan: 'crest.nile', beard: 'tash', collar: 'collar.broad', torso: 'tunic', belt: true, buckle: false, hem: 'hem.linen', arm: 'arm.bare', foot: 'boot', held: 'lance', tip: 'tip.gilt', coat: 'white', saddle: false, strap: 'strap.inlay', plume: 'plume' },
        ...root.CardPeoples.WHO
    };
    // A worker's axe and a militiaman's club go with the age of their people (build 1539). What stands
    // above is the last one's; the others are of the same make but for the tool. They are not counted
    // among the units: 'roman/worker@stone' is nobody's unit, only another way to draw one.
    // Their clothes go with it as well (build 1541, asp67, 29 December 2026: "the units show up in stone age
    // with a perfectly fine bronze / iron age tunic"): a hide dyed in the seat's colour, fur, rope and bare arms;
    // then coarse cloth, still no gilding. From the Bronze Age on it is what the card shows.
    const EARLY = { cap: false, helmet: null, nemes: null, collar: null, scarf: 0, brow: { chart: 'band.dyed', high: 20 }, hair: 'full', belt: 'rope', buckle: false, knot: null, plugs: false, rough: true };
    const DRESS = {
        stone: w => ({ ...EARLY, dome: null, beard: w.beard?.hue ? w.beard : null, hat: null, mop: w.locks ? 'mop.' + w.locks : 'mop', feather: w.lamp ? 'feather.green' : 'feather', scarf: 1, scarfed: 'scarf.pelt', soft: true, torso: 'pelt', hem: 'hem.fur', arm: 'arm.fur' }),
        neolithic: w => ({ ...EARLY, ...(w.cap ? { cap: true, brow: null } : {}), dome: w.dome || w.helmet || w.hat ? 'cap.plain' : null, hat: null, torso: 'weave', hem: 'hem.weave', arm: 'arm.weave' }) };
    const OLDER = [];
    for (const k of Object.keys(WHO)) if (/\/(worker|militia)$/.test(k)) for (const made of ['stone', 'neolithic', 'bronze']) { OLDER.push(k + '@' + made); Object.defineProperty(WHO, k + '@' + made, { value: { ...WHO[k], ...DRESS[made]?.(WHO[k]), made } }); }
    // Whose head is not in a helmet, a hood or a headcloth; where the badge sits on his chest.
    const bare = wear => (!wear.helmet || wear.helmet.soft) && !wear.hood && !wear.nemes, chestOf = wear => wear.scarf ? CHEST : wear.collar ? 113 : VEST;
    const VEST = 118;                                       // the badge of those without a scarf sits higher, clear of the belt

    // What sits on the neck: the head, and his faces. Three calm ones, and a man keeps his; one for a fight.
    // The head without its hat. FACE: height, half its width, how far forward. ROUND: how square it is seen
    // from above, 2 is an ellipse. HAIR: height, radius, how far back. On the cards it is a pear, 58 wide at
    // the jaw and 50 at the brow, and so it was until build 1540 (asp67, 29 December 2026: "tone down size and
    // pear shape", with pictures of square wooden heads: "something closer to it but not 100% this").
    const HEADFORM = { ROUND: 2.8, FACE: [[252, 50.5, 54], [236, 51.5, 57.5], [220, 52, 60.5], [204, 52, 62.5], [189, 51, 63], [179, 48, 61], [171.5, 42, 55.5], [166.5, 31, 44], [164.5, .5, 22]],
        HAIR: [[238, 54, 0], [222, 66, 0], [205, 69, 0], [186, 69, 0], [171, 61, 1], [160, 41, 4], [157, 6, 8]] };
    // The face is painted a tenth smaller than on the card, about the nose (asp67, 29 December 2026).
    const PAINT = .9;
    // Nothing on him stands open: only the outer side of a surface is drawn, and where one saw the inner side of it
    // one looked right through him (asp67, 29 December 2026: "places where textures don't show"). So what is a shell
    // has the same painting on its inside, and what is a pipe has a lid on every end that is not drawn together.
    // Half way off only the big ones, far off none: there nobody sees it. output/cards/r6/holes.cjs looks for what is still open.
    const SHELL = /^(pelthood|cheek|sun|planks|hoodin|lining|panel|pinion|plume$|hub|nave|rim-?1$|cab|girth|saddle$|bard|sode|satchel|plaque$|crest(sun|mum)|hatdisc|topknot|jagear|jageye|beltplate|medallion|band|volute|finial|mantle|eboshi$|beam|cap-?1$|shieldrim|shirt|jaw$)/, PIPE = /^(arm\b|scarf|crown$|neck$|boot$|foot$)/;
    const BIG = /^(pelthood|sun|lining|plume$|hub|cab|saddle$|bard|satchel|plaque$|crest(sun|mum)|hatdisc|topknot|jagear|mantle|eboshi$)/;
    const close = (list, wear, near) => { for (const g of [...list]) { const more = { chart: g.chart || g.name, copy: true, borrow: true, noocc: true }, plain = g.name.replace(/'$/, '');
        if ((near ? SHELL : BIG).test(plain)) list.push({ ...g, ...more, name: g.name + '~', NN: g.NN.map(n => n.map(x => -x)), I: g.I.map(t => [t[0], t[2], t[1]]) });
        else if (near && (g.swept || PIPE.test(plain) || g.chart === undefined && plain === wear.torso)) { const c = g.cols + 1, mid = P => [0, 1, 2].map(k => P.reduce((s, p) => s + p[k], 0) / P.length), M = mid(g.P);
            for (const a of [0, g.P.length - c]) { const R = g.P.slice(a, a + c), m = mid(R.slice(0, -1)); if (Math.max(...R.map(p => Math.hypot(...p.map((x, k) => x - m[k])))) < 1.2) continue;
                const pick = L => L && L.length ? [...L.slice(a, a + c), L[a]] : L, I = R.slice(1).map((_, i) => [i, i + 1, c]), t = I[0].map(i => [...R, m][i]), n = [0, 0, 0]; for (const [i, j] of I) { const q = cross([0, 1, 2].map(k => R[j][k] - R[i][k]), [0, 1, 2].map(k => m[k] - R[i][k])); for (let k = 0; k < 3; k++) n[k] += q[k]; }
                const out = dot(n, m.map((x, k) => x - M[k])) > 0, N = norm(out ? n : n.map(x => -x)); list.push({ ...g, ...more, name: g.name + '~', P: [...R, m], NN: [...R, m].map(() => N), T: pick(g.T), H: pick(g.H), X: [], bones: pick(g.bones), I: out ? I : I.map(t => [t[0], t[2], t[1]]) }); } } } };
    const HEADED = ['head', 'jaw', 'calm', 'calm2', 'calm3', 'fight'];

    function build(q, who = 'roman/legionary') {
        const wear = WHO[who], hat = wear.helmet, chest = chestOf(wear), More = root.CardWear;
        const list = [], near = q > .8, far = q < .4, N = (n, min = 5) => near ? n : Math.max(min, Math.round(n * q));
        // One grid of points: rows downwards, columns to the viewer's right seen from outside.
        const grid = o => { const J = o.v.map((_, j) => j).filter(j => near || o.keep || j === 0 || j === o.v.length - 1 || (far ? j % 3 === 1 : j % 2 === 0)), c = o.cols, P = [], NN = [], T = [], I = [], H = [], X = [], W = o.bones && [];
            for (let j = 0; j < J.length; j++) for (let i = 0; i <= c; i++) { const u = i / c, p = o.at(u, J[j]); P.push(p); T.push(o.uv ? o.uv(u, J[j]) : [u, o.v[J[j]]]); if (o.src) X.push(o.src(u, J[j], p)); if (W) W.push(o.bones(u, J[j])); if (o.hang) H.push(o.hang(u, J[j])); NN.push([0, 0, 0]); }
            for (let j = 0; j < J.length - 1; j++) for (let i = 0; i < c; i++) { const a = j * (c + 1) + i, b = a + 1, d = a + c + 1, e = d + 1; for (const t of [[a, d, b], [b, d, e]]) { const n = cross([0, 1, 2].map(k => P[t[1]][k] - P[t[0]][k]), [0, 1, 2].map(k => P[t[2]][k] - P[t[0]][k])); if (Math.hypot(...n) < 1e-4) continue; for (const k of t) for (let m = 0; m < 3; m++) NN[k][m] += n[m]; I.push(o.flip ? [t[0], t[2], t[1]] : t); } }
            if (o.closed) for (let j = 0; j < J.length; j++) { const a = j * (c + 1), b = a + c; for (let m = 0; m < 3; m++) NN[a][m] = NN[b][m] = NN[a][m] + NN[b][m]; }
            for (const j of [0, J.length - 1]) { const a = j * (c + 1); if (Math.hypot(P[a][0] - P[a + (c >> 1)][0], P[a][1] - P[a + (c >> 1)][1], P[a][2] - P[a + (c >> 1)][2]) < .5) { const s = [0, 0, 0]; for (let i = 0; i <= c; i++) for (let m = 0; m < 3; m++) s[m] += NN[a + i][m]; for (let i = 0; i <= c; i++) NN[a + i] = s; } }
            const g = { ...o, rigid: o.rigid, P, NN: NN.map(n => norm(o.flip ? n.map(x => -x) : n)), T, I, X, H, bones: W }; list.push(g);
            if (o.mirror) list.push({ ...g, name: o.name + "'", chart: o.chart || o.name, copy: true, P: P.map(p => [-p[0], p[1], p[2]]), NN: g.NN.map(n => [-n[0], n[1], n[2]]), I: I.map(t => [t[0], t[2], t[1]]), bone: other(o.bone), bones: W && W.map(other) });
            return g; };
        const other = b => b && b.replace(/R$/, 'X').replace(/L$/, 'R').replace(/X$/, 'L');
        const lin = n => Array.from({ length: n + 1 }, (_, i) => i / n);
        const vs = (pts) => { const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])) + .01); return d.map(x => x / d[d.length - 1]); };   // rows by the way along the profile
        // A rounded rim: a tube along a path. One strip of the card's own gilt serves them all.
        const tube = (name, path, r, n, o = {}) => { const m = near ? (o.m || 5) : 3, L = lin(n).map(path); let len = 0; const at = [0]; for (let i = 1; i <= n; i++) at.push(len += Math.hypot(...L[i].map((x, k) => x - L[i - 1][k])));
            const c = o.mid || [0, 230, 0], R = L.map((p, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(n, i + 1)], t = norm(o.closed && (i === 0 || i === n) ? L[1].map((x, k) => x - L[n - 1][k]) : b.map((x, k) => x - a[k])), out = norm([p[0] - c[0], o.flat ? 0 : (p[1] - c[1]) * .3, p[2] - c[2]]), ref = o.up || [out[0] * .8, 1 + out[1] * .8, out[2] * .8], k = dot(ref, t), A = norm(ref.map((x, m) => x - t[m] * k)); return { p, A, B: cross(t, A) }; });
            const fold = x => { x = (x / 145) % 2; return x > 1 ? 2 - x : x; }, rr = o.r || (() => 1);
            grid({ name, swept: !o.closed, chart: o.chart || 'gold', w: o.w || 145, h: o.h || 26, k: 1, cols: m, v: lin(n), keep: true, flip: true, noocc: o.noocc, bone: o.bone || 'head', rigid: o.rigid, gate: o.gate || 'gold', seat: o.seat || 'own', shine: o.shine ?? 1, mirror: o.mirror, near: o.near, at: (u, j) => { const { p, A, B } = R[j], a = u * 2 * PI, k = r * rr(j / n); return [0, 1, 2].map(i => p[i] + k * (A[i] * Math.cos(a) + B[i] * Math.sin(a) * (o.wide || 1))); },
                uv: o.uv || ((u, j) => [cl(fold(at[j]), .01, .99), u]), src: o.src || ((u, j) => ['F', 36 + 5.6 * (1 - Math.cos(u * 2 * PI)) / 2, 22 + 140 * fold(at[j])]) }); };
        const ball = (name, c, axis, r, o = {}) => { const a = norm(axis), e = norm(cross(Math.abs(a[1]) > .95 ? [0, 0, 1] : [0, 1, 0], a)), f = cross(a, e), m = near ? 3 : 2, M = m + (o.round ? 1 : 0); if (!near && !o.big) return;
            grid({ name, chart: o.chart || 'boss', w: o.chart ? 34 : 30, h: o.chart ? 34 : 30, k: 1, cols: near ? 10 : 6, v: lin(M), keep: true, closed: true, flip: true, noocc: o.noocc, bone: o.bone || 'head', rigid: o.rigid, gate: o.chart ? 'none' : 'gold', seat: o.seat || 'own', shine: o.chart ? 0 : 1, mirror: o.mirror, at: (u, j) => { const t = (j > m ? 146 : j / m * 100) * D, w = u * 2 * PI, s = r * Math.sin(t); return [0, 1, 2].map(i => c[i] + s * (e[i] * Math.sin(w) + f[i] * Math.cos(w)) * (o.oval && i === 1 ? o.oval : 1) + a[i] * r * (o.deep || 1) * Math.cos(t)); },
                uv: (u, j) => { const k = j > m ? .43 : .48 * Math.sin(j / m * PI / 2); return [.5 + k * Math.sin(u * 2 * PI), .5 - k * Math.cos(u * 2 * PI)]; }, src: (u, j) => { const [v, x, y, rx, ry] = o.from || ['F', 88, 95, 10, 15], k = Math.sin(Math.min(1, j / m) * PI / 2); return [v, x + rx * k * Math.sin(u * 2 * PI), y + ry * k * Math.cos(u * 2 * PI)]; } }); };

        // ---------- the head ----------
        // the face, a block of wood with its corners rounded off; it goes round as far as it did as an ellipse
        const { FACE, ROUND } = HEADFORM, side = a => sup(a, ROUND), FA = Math.acos(.208 ** (ROUND / 2));
        const headR = y => { const f = [...FACE].reverse().map(r => [r[0], r[1], r[2]]); return key(f, y); };
        const kit = { grid, tube, ball, lin, vs, N, near, far, headR, side, RIM, faceZ: (x, y) => { const [w, z] = headR(y); return z * (1 - cl(Math.abs(x) / w) ** ROUND) ** (1 / ROUND); } }; kit.sweep = sweeper(kit); kit.box = (...a) => More.box(kit, ...a);
        for (const [n, view] of [['calm', 'H'], ['calm2', 'A'], ['calm3', 'B2'], ['fight', 'W']]) if (n === 'calm' || !far) grid({ name: n, chart: n + (wear.face ? '.' + wear.face : bare(wear) ? '.bare' : ''), w: 112, h: 96, k: 1.9, cols: N(12, 8), v: vs(FACE.map(r => [r[0], r[2]])), bone: n, gate: 'none', seat: 'own', noocc: true, at: (u, j) => { const [s, c] = side((u * 2 - 1) * FA), [y, x, z] = FACE[j]; return [x * s, y, z * c]; }, src: (u, j, p) => [view, p[0] / PAINT, 206 + (p[1] - 206) / PAINT] });
        grid({ name: 'nose', w: 26, h: 24, k: 1.9, cols: N(8, 6), v: lin(near ? 4 : 3), keep: true, closed: true, bone: 'head', gate: 'none', seat: 'own', noocc: true, at: (u, j) => { const t = j / (near ? 4 : 3) * PI, a = u * 2 * PI; return [9.6 * PAINT * Math.sin(t) * Math.sin(a), 206 + 7.4 * PAINT * Math.cos(t), 63.5 + 9.5 * PAINT * Math.sin(t) * Math.cos(a)]; }, src: (u, j, p) => ['H', p[0] * .93 / PAINT, 206 + (p[1] - 206) * .93 / PAINT] });
        grid({ name: 'inside', w: 40, h: 12, k: .5, cols: N(12, 8), v: lin(2), keep: true, closed: true, bone: 'head', gate: 'none', seat: 'own', noocc: true, at: (u, j) => { const a = u * 2 * PI, r = [50, 51, 30][j]; return [r * Math.sin(a), [232, 190, 166][j], r * Math.cos(a) - 4]; }, src: () => ['R', -15, 192] });
        if (!far) grid({ name: 'crownlid', chart: 'inside', borrow: true, w: 10, h: 10, cols: N(14, 8), v: [0, 1], keep: true, closed: true, noocc: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => { const a = (u * 2 - 1) * PI, [s, c] = side(a); return j ? [51 * s, 250, 54 * c] : [0, 256, 0]; }, uv: () => [.5, .5], src: () => ['R', -15, 192] });      // his head is closed above, whatever he wears on it
        // ---------- a helmet ----------
        if (hat) {
        if (hat.dome) More.dome(kit, hat); else {
        const rowsD = 5; grid({ name: hat.bowl, w: 330, h: 78, k: 1, cols: N(20, 12), v: lin(rowsD), closed: true, bone: 'head', gate: 'steel', seat: 'own', shine: .5, at: (u, j) => { const a = (u * 2 - 1) * PI, c = Math.cos(a), z0 = 57 * c, e0 = Math.asin(cl((RIM(z0) - 228) / 60, -.5, .9)), e = lerp(PI / 2, e0, j / rowsD); return [60 * Math.cos(e) * Math.sin(a), 228 + 60 * Math.sin(e), -1 + 60 * Math.cos(e) * c]; } });
        // the brow band stands off it, between two gilt rims
        const wreath = hat.tall ?? hat.band === 'band.laurel', band = (a, t) => { const d = Math.abs(a) / (112 * D), h = lerp(wreath ? 29 : 19, 7, d * d), R = lerp(61.5, 56.5, t); const z = R * Math.cos(a); return [R * Math.sin(a) * 1.01, RIM(z) + h * t, z]; };
        grid({ name: hat.band, w: 230, h: 20, k: 1, cols: N(18, 8), v: [0, 1], bone: 'head', gate: 'steel', seat: 'own', shine: .5, at: (u, j) => band((u * 2 - 1) * 112 * D, 1 - j), src: (u, j) => { const a = (u * 2 - 1) * 112, s = Math.abs(a); return s < 40 ? ['F', 2 + a * .95, lerp(257, 249, (s / 40) ** 2) + (j ? -4 : 4)] : ['R', lerp(42, -10, (s - 40) / 72), lerp(256, 243, (s - 40) / 72) + (j ? -4 : 4)]; } });
        if (wreath) grid({ name: 'bandin', chart: 'inside', w: 40, h: 12, cols: N(12, 8), v: [0, 1], keep: true, flip: true, bone: 'head', gate: 'none', seat: 'own', noocc: true, at: (u, j) => { const p = band((u * 2 - 1) * 111 * D, 1 - j); return [p[0] * .985, p[1] - .4, p[2] * .985]; }, uv: (u, j) => [u, .5], src: () => ['R', -15, 192] });      // from behind it is dark, not open
        tube('rim', t => { const a = (t * 2 - 1) * PI, z = 62.5 * Math.cos(a); return [62 * Math.sin(a), RIM(z), z]; }, 4.9, N(22, 12), { closed: true, m: 4 });
        if (!wreath) tube('brow', t => { const p = band((t * 2 - 1) * 112 * D, 1); return [p[0] * 1.02, p[1], p[2] * 1.02]; }, 4.3, N(14, 8), { m: 4 });
        if (!wreath) ball('stud', [0, 257.5, 57], [0, .15, 1], 6.6); }
        if (hat.cheek) ball('pivot', [59, 238, -22], [1, .05, -.3], 7.2, { mirror: true });
        // cheek plates
        if (hat.cheek) { const Y = [231, 215, 208, 203, 188, 182, 179], fr = y => key([[179, 57], [182, 51], [187, 46], [203, 45.5], [207, 48], [212, 57], [232, 60]], y)[0], bk = y => key([[179, 84], [182, 92], [187, 98], [196, 103], [214, 104], [232, 102]], y)[0];
          const pt = (a, y, off) => { const [x, z] = headR(Math.max(y, 188)), k = y < 188 ? 1 - (188 - y) * .007 : 1; const [s, c] = side(a * D); return [(x + off) * k * s, y, (z + off) * k * c]; };
          const zf = y => key([[179, 28], [182, 33], [187, 34], [203, 34], [208, 29], [214, 16], [232, 12]], y)[0], zb = y => key([[179, 5], [184, -2], [190, -8], [200, -11], [232, -12]], y)[0];
          grid({ name: hat.cheek, w: 60, h: 56, k: 1.2, cols: N(4, 3), v: vs(Y.map(y => [y])), bone: 'head', gate: 'none', seat: 'own', shine: .5, mirror: true, at: (u, j) => pt(lerp(fr(Y[j]), bk(Y[j]), u), Y[j], 5 + 2 * Math.sin(u * PI)), src: (u, j) => ['L', -lerp(zf(Y[j]) - 6, zb(Y[j]) + 5, u), lerp(227, 188, (231 - Y[j]) / 52)] });
          const loop = [...[232, 215, 209, 205, 188, 183, 179].map(y => [fr(y), y]), [73, 178], ...[179, 184, 192, 206, 230].map(y => [bk(y), y])], L = near ? loop : loop.filter((_, i) => i % 2 === 0);
          tube('cheekrim', t => { const i = Math.round(t * (L.length - 1)); return pt(L[i][0], L[i][1], 6); }, 4.5, L.length - 1, { mirror: true, m: 4, mid: [0, 205, 0] }); }
        // the neck guard, flaring out behind
        if (hat.guard) { const lo = a => key([[100, 210], [105, 197], [111, 187], [121, 182.5], [134, 180.5], [155, 178.5], [180, 176.5]], 180 - Math.abs(180 - a))[0], pt = (a, t, k = 0) => { const w = a * D, z0 = 60 * Math.cos(w), y0 = RIM(z0) - 1, y1 = lo(a), y = lerp(y0, y1, t), d = (y0 - y) / 42, R = 59 + key([[100, 15], [112, 26], [126, 32], [145, 28], [180, 21]], 180 - Math.abs(180 - a))[0] * Math.pow(cl(d), 1.35) + k; return [R * Math.sin(w), y, R * Math.cos(w)]; }, A = u => lerp(100, 260, u);
          grid({ name: hat.guard, w: 190, h: 52, k: 1.1, cols: N(14, 8), v: lin(3), bone: 'head', gate: 'none', seat: 'own', shine: .5, at: (u, j) => pt(A(u), j / 3), src: (u, j) => { const a = A(u), s = Math.abs(a - 180); return ['B', -66 * Math.sin(a * D) * (1 - .02 * s / 77), lerp(222 - .0 * s, 185, j / 3) + s * s * .0016]; } });
          grid({ name: 'guardin', chart: 'inside', w: 40, h: 12, cols: N(10, 6), v: lin(2), flip: true, bone: 'head', gate: 'none', seat: 'own', noocc: true, at: (u, j) => pt(A(u), j / 2, -3), uv: (u, j) => [u, .5], src: () => ['R', -15, 192] });
          tube('guardrim', t => { const n = N(14, 8), i = Math.round(t * n); return i === 0 || i === n ? pt(A(t), .12, 0) : pt(A((i - 1) / (n - 2)), 1, 0); }, 4.4, N(14, 8), { m: 4, mid: [0, 200, 0], r: t => .9 + .25 * Math.sin(t * PI) }); }
        // the crest: a brush across the helmet on a gilt ridge, thick enough to be a fan from the side too
        if (wear.crest === 'long') More.crestLong(kit, wear);
        else if (wear.crest) { const B = [[0, -61, 255], [.10, -51, 267], [.22, -37, 278], [.36, -19, 287], [.5, 0, 291], [.64, 19, 287], [.78, 37, 278], [.90, 51, 267], [1, 61, 255]], T = [[0, -98, 268], [.10, -91, 289], [.22, -71, 310], [.36, -39, 326], [.5, 0, 332], [.64, 39, 326], [.78, 71, 310], [.90, 91, 289], [1, 98, 268]], W0 = 9, W1 = root.CREST_W ?? 35, V = [[-1, 0], [-1, .32], [-1, .64], [-.95, .88], [-.62, .99], [0, 1.03], [.62, .99], [.95, .88], [1, .64], [1, .32], [1, 0]];
          const P = (s, i) => { const b = key(B, s), t = key(T, s), [side, h] = V[i], w = lerp(W0, W1 * (.72 + .28 * Math.sin(s * PI)), Math.min(1, h) ** .85); return [lerp(b[0], t[0], h), lerp(b[1], t[1], h), 1 + side * w - 13 * h * Math.sin(s * PI) ** .5]; }, vv = [0, .11, .22, .31, .40, .5, .60, .69, .78, .89, 1];
          grid({ name: 'crest', w: 215, h: 112, k: 1.15, cols: N(16, 10), v: vv, keep: near, bone: 'head', gate: 'red', seat: 'seat', noocc: true, at: (u, i) => P(u, i), src: (u, i) => { const h = [.04, .32, .62, .82, .90, .95, .90, .82, .62, .32, .04][i], b = key(B, cl(u, .015, .985)), t = key(T, cl(u, .015, .985)); return ['F', lerp(b[0], t[0], h) - 2.5, lerp(b[1], t[1], h) - .5]; } });
          for (const [n, e] of [['crestR', 0], ['crestL', 1]]) grid({ name: n, chart: 'crestend', w: 40, h: 40, k: 1.1, cols: 4, v: lin(near ? 4 : 2), keep: true, bone: 'head', gate: 'red', seat: 'seat', noocc: true, flip: e === 0, at: (u, j) => { const h = 1 - j / (near ? 4 : 2), p = P(e, [0, 1, 2, 3, 4][Math.round(h * 4)]), q = P(e, [10, 9, 8, 7, 6][Math.round(h * 4)]); return [0, 1, 2].map(k => lerp(q[k], p[k], u)); }, src: (u, j) => ['F', -90 + 6 * (u * 2 - 1) + 3, lerp(272, 284, u)] });
          tube('ridge', t => { const b = key(B, t); return [b[0], b[1] - .5, 1]; }, 4.6, N(14, 8), { up: [.0001, 1, 0], wide: 2.3, m: 5, mid: [0, 200, 1] });
          ball('knob', [0, 290, 4], [0, .75, .6], 10, { deep: .8, big: true });
          if (wear.crest === 'both') { const n = near ? 9 : 4, C = [[-1, .0], [-1.1, .72], [0, 1], [1.1, .72], [1, .0]]; grid({ name: 'spine', chart: 'crest', w: 215, h: 112, k: 1.15, cols: 4, v: lin(n), keep: true, borrow: true, bone: 'head', gate: 'red', seat: 'seat', noocc: true, flip: true, at: (u, j) => { const t = j / n, e = lerp(96, 176, t) * D, [q, h] = C[Math.round(u * 4)], r = 58 + h * lerp(43, 15, t); return [q * lerp(12, 7.5, t), 228 + r * Math.sin(e), -1 + r * Math.cos(e)]; }, uv: (u, j) => [.06 + .88 * j / n, .44 * u], src: () => ['F', 0, 300] }); }
          grid({ name: 'strap', w: 18, h: 22, k: 1.2, cols: 2, v: lin(3), bone: 'head', gate: 'none', seat: 'own', shine: .4, noocc: true, near: true, at: (u, j) => { const y = lerp(289, 266, j / 3), z = 59 * Math.sqrt(cl(1 - ((y - 228) / 60) ** 2)) + .8, w = lerp(7.5, 10, j / 3); return [w * (u * 2 - 1), y, z - Math.abs(u * 2 - 1) * 1.6]; }, src: (u, j) => ['F', 2.5 + (u * 2 - 1) * lerp(7, 9, j / 3), lerp(286, 272, j / 3)] }); }

        else if (!hat.plain && !hat.dome) {                              // no crest: a gilt knob, and two gilt ribs from ear to ear and from brow to nape
            ball('knob', [0, 287, -1], [0, 1, 0], 13, { deep: .55, big: true });
            for (const s of [-1, 1]) { if (!near) break; tube('rib' + s, t => { const e = lerp(12, 172, t) * D; return [9 * s, 228 + 59.5 * Math.sin(e), -1 + 59.5 * Math.cos(e)]; }, 2.4, 12, { m: 3, mid: [0, 228, -1], noocc: true }); } }
        }
        // ---------- ears ----------
        // Their top is level with the eyes, the lobe with the foot of the nose (they had sat at the mouth:
        // asp67, 29 December 2026). Under a headcloth they lie before its edge, as a pharaoh wears it.
        const EAR = (c, r) => ball('ear', c, [1, 0, .15], r, { chart: 'ear', from: ['archer:L', -3, 194, 12, 14], deep: .55, mirror: true, big: true });
        if (wear.nemes) EAR([51, 211, 19], 13.5);
        // ---------- hair, and a soft cap ----------
        if (wear.hair) { const lock = wear.locks ? '.' + wear.locks : '', low = wear.hair === 'low', bush = low && wear.flips, R = bush ? [[234, 54, 0], [217, 61, 0], [202, 64, 0], [186, 64, 0], [172, 57, 1], [162, 39, 3], [159, 6, 6]] : low ? [[216, 53, 0], [202, 60, 0], [186, 62, 0], [173, 55, 1], [164, 38, 3], [161, 6, 6]] : HEADFORM.HAIR, a0 = low ? 92 : 94;
            grid({ name: 'hair', chart: 'hair' + lock, w: 250, h: 74, k: 1, cols: N(24, 10), v: vs(R), bone: 'head', gate: 'none', seat: 'own', at: (u, j) => { const from = low && !bush ? a0 : lerp(bush ? 86 : 98, bush ? 60 : 66, smooth((R[j][0] - 198) / 14)), a = lerp(from, 360 - from, u) * D, e = smooth(Math.min(u, 1 - u) * 5), r = lerp(bush ? Math.min(58, R[j][1]) : low ? 52 : 57, R[j][1], e) * (1 + (near ? .11 : .03) * (Math.abs(Math.sin(u * PI * 7 + j * 1.57)) - .6) * e); return [r * Math.sin(a), lerp(Math.max(R[j][0], 206), R[j][0], smooth(Math.min(u, 1 - u) * 4.5)), r * Math.cos(a) + R[j][2]]; } });
            const SKIN = near ? [251, 236, 220, 204, 189, 179.5, 172, 166.5] : [251, 220, 189, 172, 166.5];
            grid({ name: 'skin', w: 130, h: 60, k: 1, cols: N(18, 10), v: vs(SKIN.map(y => [y])), keep: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => { const a = lerp(62, 298, u) * D, y = SKIN[j], f = headR(y), k = lerp(.97, 1.03, smooth(Math.min(u, 1 - u) * 17)) * lerp(1, .84, smooth((Math.min(u, 1 - u) - .17) * 12)); const [s, c] = side(a); return [f[0] * k * s, y, (c > 0 ? f[1] : 50) * k * c]; }, src: (u, j) => ['archer:L', -38, 192] });
            EAR(bush ? [61, 210, -1] : low ? [54, 207, -17] : [57, 210, -3], low && !bush ? 12.5 : 14.5);
            if (!low) ball('curl', wear.helmet && !wear.helmet.soft ? [52, 229, 19] : [54, 236, 18], [1, .1, .3], wear.helmet && !wear.helmet.soft ? 12 : 15, { chart: 'curl' + lock, from: ['archer:L', -15, 224, 15, 16], deep: .75, mirror: true, big: true }); }
        if (wear.cap) { const R = [[230, .36, 52, 53, 0], [232, .36, 65, 66, -2], [237, .36, 70, 71, -3], [243, .36, 68.5, 69.5, -4], [244.5, .36, 65.5, 66.5, -4], [252.5, .34, 72, 75, -8], [262.5, .30, 74, 78, -11], [275.5, .23, 63, 67, -13], [286.5, .13, 41, 44, -12], [292.5, .05, 20, 22, -10], [294, 0, .5, .5, -9]];
            grid({ name: 'cap', chart: wear.cap === true ? 'cap' : wear.cap, hem: [vs(R.map(r => [r[0], r[2]]))[1], vs(R.map(r => [r[0], r[2]]))[4]], w: 330, h: 120, k: 1, cols: N(20, 10), v: vs(R.map(r => [r[0], r[2]])), closed: true, flip: true, bone: 'head', gate: 'none', seat: wear.cap === true ? 'seat' : 'auto', at: (u, j) => { const a = (u * 2 - 1) * PI, r = R[j], z = r[3] * Math.cos(a); return [r[2] * Math.sin(a), r[0] + r[1] * z, z + r[4]]; } });
            // the feather: a leaf that lies back over the cap
            { const n = near ? 6 : 3, A = [22, 262, 18], Z = [70, 317, -72], W = [2, 10, 14.5, 15, 13, 8, .8], at = t => key([0, 1, 2, 3, 4, 5, 6].map(i => [i / 6, W[i]]), t)[0];
              if (wear.cap === true && !wear.wreath && !wear.feather && !wear.mount) for (const back of [0, 1]) grid({ name: back ? 'quill' : 'feather', chart: 'feather', w: 40, h: 110, k: 1, cols: 2, v: lin(n), keep: true, flip: !!back, bone: 'head', gate: 'none', seat: 'seat', noocc: true, at: (u, j) => { const t = j / n, s = u * 2 - 1, p = [0, 1, 2].map(i => lerp(A[i], Z[i], t)); return [p[0] - 4 * (1 - s * s) * (back ? 1 : 0) - s * at(t) * .52, p[1] + 9 * Math.sin(t * PI) + s * at(t) * .74, p[2] + s * at(t) * .44]; }, uv: (u, j) => [u, j / n], src: (u, j) => { const t = j / n, s = u * 2 - 1; return ['archer:L', lerp(-8, 80, t) - s * at(t) * .55, lerp(270, 317, t) + 6 * Math.sin(t * PI) + s * at(t) * .84]; } }); } }

        More.head(kit, wear);
        // ---------- the body ----------
        const ring = (y, x, zf, zb, n = 2) => a => { const [s, c] = sup(a, n); return [x * s, y, (c > 0 ? zf : zb) * c]; };
        // the scarf: rolls of cloth on the shoulders; the head rests in it, there is no neck
        if (wear.scarf) { const R = spline([[170, 172, 170, 42, 43, 42], [169, 176.5, 173, 55, 57, 55], [163, 173.5, 168, 65, 69, 66], [155.5, 168, 161, 66, 74, 68], [152.5, 165, 157, 66, 74, 68], [147, 161, 151, 73, 81, 76], [139, 154, 143, 77, 85, 80], [131.5, 147.5, 136, 74, 82, 77], [129, 145, 134, 62, 70, 66]], 1);
          grid({ name: 'scarf', chart: wear.scarfed || 'scarf', w: 400, h: 62, k: 1, cols: N(20, 12), v: vs(R.map(r => [r[1], r[4]])), closed: true, bone: 'body', gate: 'red', seat: wear.scarfed ? 'own' : 'seat', at: (u, j) => { const a = (u * 2 - 1) * PI, s = Math.sin(a) ** 2, c = Math.cos(a), r = R[j]; return [r[4] * Math.sin(a), lerp(c > 0 ? r[0] : r[2], r[1], s), (c > 0 ? r[3] : r[5]) * c]; } }); }
        // the breastplate: three hoops, each lapping over the next
        if (wear.scarf && !wear.soft) { const R = [[158, 50], [124.5, 57], [122.6, 54.5], [105, 61.5], [103.4, 58.6], [85, 65], [81.5, 64], [80.5, 57]];
          grid({ name: wear.torso, w: 340, h: 70, k: 1.1, cols: N(18, 10), v: vs(R), closed: true, bone: 'body', gate: 'plate', seat: 'own', shine: .5, at: (u, j) => ring(R[j][0], R[j][1], R[j][1] + 2, R[j][1] - 2, 2.2)((u * 2 - 1) * PI) }); }
        // or a vest, closed up to the chin, with a belt, and the hem of a shirt below it
        else if (wear.torso) { const R = [[170, 18], [168, 38], [162, 49], [149, 55], [124, 59.5], [100, 63.5], [84, 65.5], [74, 65]];
          grid({ name: wear.torso, w: 340, h: 104, k: 1, cols: N(18, 10), v: vs(R), closed: true, bone: 'body', gate: 'none', seat: 'auto', at: (u, j) => ring(R[j][0], R[j][1], R[j][1] + 2, R[j][1] - 2, 2.2)((u * 2 - 1) * PI) }); }
        if (wear.belt) { const rope = wear.belt === 'rope', R = rope ? [[89, 62], [87.5, 67.5], [83.5, 69.6], [82.3, 67.4], [81.2, 70.4], [77, 69.5], [75.5, 63.5]] : [[91, 63], [90.5, 68.5], [76.5, 70.5], [75.5, 64]], b = 82.5, sq = [[-13, 6], [-13, -6], [-10, -9], [10, -9], [13, -6], [13, 6], [10, 9], [-10, 9], [-13, 6]];
          grid({ name: rope ? 'girdle' : 'belt', chart: rope ? 'girdle' : wear.belt === true ? 'belt' : wear.belt, w: 340, h: 26, k: 1, cols: N(18, 10), v: vs(R), keep: true, closed: true, bone: 'body', gate: 'none', seat: rope || wear.belt === true ? 'own' : 'auto', shine: rope ? 0 : .5, at: (u, j) => ring(R[j][0], R[j][1], R[j][1] + 2, R[j][1] - 2, 2.2)((u * 2 - 1) * PI) });
          if (wear.buckle === 'disc') { ball('buckledisc', [0, b, 69], [0, 0, 1], 12, { bone: 'body', deep: .5, big: true, noocc: true }); tube('bucklering', t => { const a = t * 2 * PI; return [13 * Math.sin(a), b + 13 * Math.cos(a), 71]; }, 3, near ? 12 : 7, { bone: 'body', mid: [0, b, 50], m: 4, closed: true, noocc: true }); }
          else if (wear.buckle === 'rosette') ball('beltrose', [0, b, 68], [0, 0, 1], 15, { chart: 'rosette', from: More.ROSETTE, bone: 'body', deep: .4, big: true, noocc: true });
          else if (wear.buckle !== false) tube('buckle', t => { const [x, y] = sq[Math.round(t * 8)]; return [x, b + y, 73.5 - .012 * x * x]; }, 3.6, 8, { bone: 'body', mid: [0, b, 50], m: 4, closed: true, noocc: true }); }
        if (wear.hem) { const R = [[80, 62], [70, 66.5], [57, 69.5], [46, 72.5], [43.5, 71], [45.5, 58]];
          const rag = wear.hem === 'hem.fur' ? 3.4 : 0;                 // fur ends in tufts
          grid({ name: wear.hem, w: 390, h: 44, k: 1.1, cols: N(22, 12), v: vs(R), closed: true, bone: 'body', gate: 'none', seat: 'auto', at: (u, j) => { const a = (u * 2 - 1) * PI, k = R[j][1] * (1 + (near ? .012 : 0) * Math.cos(u * 2 * PI * 9) * smooth((j - 1) / 2)); return [k * Math.sin(a) * 1.01, R[j][0] - (j > 1 ? 2 * Math.cos(a) ** 2 + rag * (Math.cos(u * 2 * PI * 11) - .6) : 0), k * .97 * Math.cos(a)]; } }); }
        // the skirt: sixteen strips of leather, on some of them over a red shirt
        const short = wear.skirt === 'skirt.br';
        if (short) { const R = [[66, 60], [50, 66], [40.5, 68.5], [38.5, 67], [40, 54]]; grid({ name: 'shirt', w: 390, h: 32, k: 1, cols: N(20, 12), v: vs(R), closed: true, bone: 'body', gate: 'none', seat: 'seat', at: (u, j) => { const a = (u * 2 - 1) * PI; return [R[j][1] * Math.sin(a), R[j][0] + (j > 1 ? 1.2 * Math.cos(a * 9) : 0), R[j][1] * .97 * Math.cos(a)]; } }); }
        if (wear.skirt) { const R = short ? [[86, 57], [76, 61.5], [56, 69], [53.8, 68], [55, 59]] : [[86, 57], [74, 60.5], [48, 69.5], [45.8, 68.5], [47, 58]], c = near ? 32 : 16;
          grid({ name: wear.skirt, w: 390, h: 44, k: 1.1, cols: c, v: [0, .27, .88, .95, 1], closed: true, bone: 'body', gate: 'skirt', seat: 'auto', at: (u, j) => { const a = (u * 2 - 1) * PI, p = ((u * 16 + .5) % 1 + 1) % 1, gap = near && (p < .1 || p > .9), k = (gap ? .945 : 1) * R[j][1]; return [k * Math.sin(a) * 1.01, R[j][0] + (gap && j > 1 ? 1.6 : 0) - (j > 1 ? 2 * Math.cos(a) ** 2 : 0), k * .97 * Math.cos(a)]; } });
        }
        More.body(kit, wear);
        // Under his skirts it is dark, right from the lowest edge of the hem to the middle.
        { const h = [...list].reverse().find(g => g.bone === 'body' && [wear.hem, wear.skirt, wear.robe].includes(g.chart || g.name)), c = h.cols, low = h.P.reduce((n, p, i) => p[1] < h.P[n][1] ? i : n, 0), j0 = Math.floor(low / (c + 1)) * (c + 1), last = h.P.slice(j0, j0 + c + 1).map(p => [p[0] * .985, p[1], p[2] * .985]);
          grid({ name: 'under', chart: 'inside', w: 40, h: 12, cols: c, v: [0, 1], keep: true, closed: true, noocc: true, bone: 'body', gate: 'none', seat: 'own', flip: false, at: (u, j) => { const p = last[Math.round(u * c)]; return j ? [0, p[1], 0] : p; }, uv: () => [.5, .5], src: () => ['R', -15, 192] }); }
        // arms: stubs with a ball for a hand
        { const A = [-61, 149, 6], d = norm([-29, -52, 3]), e = norm([-d[1], d[0], 0]).map(x => x), f = [0, 0, 1], R = wear.wide ? More.SLEEVE : [[-3, 10, 11], [4, 19, 20], [12, 26, 27], [18, 29, 30], [20, 27.5, 29], [24, 27.81, 29.31], [29, 28.19, 29.69], [33, 28.5, 30], [37, 27, 28.5], [39, 23.5, 25], [48, 25.8, 26.6], [58, 25, 25.4], [68, 18.5, 19], [74.5, .5, .5]];
          grid({ name: wear.arm, hem: wear.wide ? [vs(R.map(r => [r[0], r[1]]))[3], vs(R.map(r => [r[0], r[1]]))[9]] : [vs(R.map(r => [r[0], r[1]]))[4] + .10, vs(R.map(r => [r[0], r[1]]))[9] + .002], w: 175, h: 92, k: 1.1, cols: N(12, 8), v: vs(R.map(r => [r[0], r[1]])), closed: true, bone: 'armR', gate: 'none', seat: 'auto', mirror: true, at: (u, j) => { const a = (u * 2 - 1) * PI, [s, r1, r2] = R[j]; return [0, 1, 2].map(i => A[i] + d[i] * s + e[i] * r1 * Math.sin(a) + f[i] * r2 * Math.cos(a)); } }); }
        // feet: sandals, and the bit of leg that shows
        { const R = [[56, 13, 8, 10, 2.2], [48, 19.5, 12, 16.5, 2.4], [40.5, 25.5, 20, 39, 2.4], [40, 28, 22.5, 42, 2.6], [31, 28, 23, 43, 2.6], [29.5, 27.5, 23, 41.5, 2.5], [21, 32.5, 40, 44, 2.6], [9.6, 31.8, 43.8, 44, 2.8], [9.2, 33.5, 46.5, 46, 3], [1.5, 34, 47, 46.5, 3], [0, 32.5, 45.5, 45, 3]];
          grid({ name: wear.foot, w: 250, h: 82, k: 1.1, cols: N(14, 8), v: vs(R.map(r => [r[0], r[2]])), closed: true, bone: 'footR', gate: wear.foot === 'foot' ? 'foot' : 'none', seat: 'own', shine: wear.foot === 'greave' ? .8 : 0, mirror: true, at: (u, j) => { const [s, c] = sup((u * 2 - 1) * PI, R[j][4]), r = R[j]; return [-41 + r[1] * s, r[0], (c > 0 ? r[2] : r[3]) * c]; } });
          // and a sole: from low down one looks under a boot as it lifts, and saw through it (asp67, 29 December 2026)
          const O = R[R.length - 1]; grid({ name: 'sole', w: 60, h: 40, cols: N(14, 8), v: [0, 1], keep: true, closed: true, noocc: true, bone: 'footR', gate: 'none', seat: 'own', mirror: true, at: (u, j) => { const [s, c] = sup((u * 2 - 1) * PI, O[4]), k = j ? .02 : 1; return [-41 + O[1] * k * s, 0, (c > 0 ? O[2] : O[3]) * k * c]; }, src: () => ['legionary:B', 40, 6] }); }
        // the shield: painted front, planks behind, a gilt rim and boss; and a grip from the planks to his fist, it hung before it in the air
        if (wear.shield) kit.sweep('shieldgrip', [shieldAt(8, 9, 6), shieldAt(13, 11, -26)], [[6, 10], [6, 9]], { chart: 'planks', borrow: true, keep: true, bone: 'shield', c: 4, c2: 4, uv: (u, v) => [.2 + .2 * Math.abs(2 * u - 1), .3 + .3 * v], src: () => ['R', -15, 192] });
        if (/^(sun|round)/.test(wear.shield)) More.sun(kit, wear.shield, shieldAt);
        else if (wear.shield) { const half = [[1, .76], [.985, .87], [.955, .94], [.915, .98], [.86, 1], [.4, 1], [-.4, 1], [-.86, 1], [-.915, .98], [-.955, .94], [-.985, .87], [-1, .76]], n = near ? 6 : 4, pt = (x, y, k) => shieldAt(x * SH.w, y * SH.h, 13 * (1 - x * x) - 6 + k);
          for (const back of [0, 1]) grid({ name: back ? 'planks' : wear.shield, w: 96, h: 168, k: back ? .7 : 1.5, cols: back ? 3 : n, v: half.map(h => (1 - h[0]) / 2), keep: near, flip: !!back, noocc: false, bone: 'shield', gate: back ? 'none' : 'shield', seat: back ? 'own' : 'auto', shine: 0, uv: (u, j) => [.5 + (u - .5) * half[j][1], (1 - half[j][0]) / 2], at: (u, j) => pt((u * 2 - 1) * half[j][1], half[j][0], back ? -4 : 0),
              src: (u, j) => back ? ['B', -80 - (u * 2 - 1) * half[j][1] * 14, 90 + half[j][0] * 62] : ['F', 87 - Math.abs((u * 2 - 1) * half[j][1]) * 50, 92.5 + half[j][0] * 81] });
          const E = []; for (let i = -4; i <= 4; i += 2) E.push([i / 4 * .76, 1]); for (const h of half.slice(1, -1)) E.push([h[1], h[0]]); for (let i = 4; i >= -4; i -= 2) E.push([i / 4 * .76, -1]); for (const h of half.slice(1, -1).reverse()) E.push([-h[1], h[0]]); E.push(E[0]); const L = near ? E : E.filter((_, i) => i % 2 === 0 || i === E.length - 1);
          tube('shieldrim', t => { const [x, y] = L[Math.round(t * (L.length - 1))]; return pt(x * 1.0, y, -2); }, 5.6, L.length - 1, { m: 4, bone: 'shield', mid: [SH.c[0] - 30, SH.c[1], SH.c[2] - 90], closed: true });
          const m = shieldAt(0, 2, 5); if (wear.shield === 'shield') { tube('bossring', t => { const a = t * 2 * PI, p = shieldAt(17.5 * Math.sin(a), 2 + 21.5 * Math.cos(a), 7 - 1.2 * Math.sin(a) ** 2); return p; }, 4, N(16, 8), { bone: 'shield', mid: shieldAt(0, 2, -20), m: 4, closed: true });
          ball('boss', m, [Math.sin(SH.yaw), 0, Math.cos(SH.yaw)], 15.5, { bone: 'shield', oval: 1.25, deep: .95, big: true }); } }
        // the clasp of the scarf and the frame of the badge on his chest
        if (!far && wear.scarf && !wear.rough) for (const s of wear.scarf > 1 ? [-1, 1] : [-1]) { const c = [43 * s, 158, 57], n = norm([.55 * s, .22, .8]), e = norm(cross([0, 1, 0], n)), f = cross(n, e); tube('clasp', t => { const a = t * 2 * PI; return [0, 1, 2].map(i => c[i] + 10.5 * (e[i] * Math.sin(a) + f[i] * Math.cos(a))); }, 3.4, near ? 12 : 7, { bone: 'body', mid: c.map((x, i) => x - n[i] * 14), m: 4, closed: true, noocc: true }); ball('claspball', c.map((x, i) => x - n[i] * 3), n, 9.5, { bone: 'body', deep: .75, big: true, noocc: true }); }
        const ringed = wear.rough ? { chart: 'cord', shine: 0, gate: 'none' } : {};     // no gilding yet: a cord
        tube('medal', t => { const a = t * 2 * PI; return [BADGE_R * Math.sin(a), chest + BADGE_R * Math.cos(a), badgeZ(wear, BADGE_R * Math.cos(a)) - .5]; }, 4, N(18, 10), { bone: 'body', mid: [0, chest, 50], m: 5, closed: true, noocc: true, ...ringed });
        // who has no cape wears it on his back as well, beside the quiver if he has one
        if (!wear.cape) { const b = backBadge(wear); tube('backring', t => { const a = t * 2 * PI, p = b.at(b.r * Math.sin(a), b.r * Math.cos(a), .5); return p; }, 3.6, N(16, 10), { bone: 'body', mid: [b.x, b.y, -40], m: 4, closed: true, noocc: true, ...ringed }); }
        // the pilum: wood, a socket, a long iron shank and a barbed point
        if (wear.held === 'pilum') { const at = (x0, z0) => (R) => (u, j) => { const a = (u * 2 - 1) * PI; return [x0 + R[j][1] * Math.sin(a), R[j][0], z0 + R[j][1] * Math.cos(a)]; }, P = at(...PIL), c = near ? 8 : 5;
          const wood = [[192, 6.2], [100, 6.8], [8, 6.2]], butt = [[14, 7.4], [8, 7.6], [2, 2], [1.5, .2]], iron = [[222, 3.2], [306, 2.6]].reverse(), socket = [[203, 6.6], [201, 9.6], [193, 9.6], [190.5, 6.6]], block = [[226, 3], [222, 5.5], [203, 8.6], [201, 6]], tip = [[346, .2], [334, 4.6], [314, 10.5], [307, 8.6], [305, 2.4]];
          grid({ name: 'wood', w: 34, h: 150, k: .9, cols: c, v: [0, .5, 1], keep: true, closed: true, noocc: true, bone: 'pilum', gate: 'none', seat: 'own', at: P(wood), src: (u, j) => ['G', -92 + 5.5 * Math.sin((u * 2 - 1) * PI / 2), [34, 90, 106][j]] });
          const steel = (n, R) => grid({ name: n, chart: 'steel', w: 40, h: 60, k: .8, cols: n === 'tip' || n === 'block' ? 4 : c, v: vs(R), keep: true, closed: true, noocc: true, bone: 'pilum', gate: 'steel', seat: 'own', shine: 1, at: P(R), src: (u, j) => { const t = vs(R)[j], w = Math.sin((u * 2 - 1) * PI / 2) * 9, x = lerp(-88, -107, t), y = lerp(70, 20, t); return ['F', x + w * .93, y - w * .36]; } });
          steel('tip', tip); steel('iron', iron); steel('block', block); steel('butt', butt);
          grid({ name: 'socket', chart: 'gold', w: 145, h: 26, cols: c, v: vs(socket), keep: true, closed: true, noocc: true, bone: 'pilum', gate: 'gold', seat: 'own', shine: 1, at: P(socket), uv: (u, j) => [u * .4, vs(socket)[j] * .5], src: () => ['F', 36, 90] }); }
        // Without a scarf to rest in, the head sinks into the collar: nobody here has a neck.
        if (!wear.scarf) for (const g of list) if (HEADED.includes(g.bone)) { g.P = g.P.map(p => [p[0], p[1] - 10, p[2]]); g.down = 10; }
        if (wear.held !== 'pilum') { arms(wear, kit); More.tools(kit, wear, ...PIL); }
        // The axe is a tenth smaller than on the card (asp67, 29 December 2026), and shrinks into the hand.
        if (wear.held === 'axe') for (const g of list) if (g.bone === 'held') g.P = g.P.map(p => p.map((x, i) => [PIL[0], GRIP, PIL[1]][i] + (x - [PIL[0], GRIP, PIL[1]][i]) * AXE));
        if (wear.mount) { if (wear.cart) for (let i = list.length; i--;) if (/^foot/.test(list[i].bone)) list.splice(i, 1); /* nobody sees the feet of a man in a cab */ mount(list, wear); const n = list.length; pony(kit, wear); for (const g of list.slice(n)) if (!g.long) { g.P = g.P.map(p => [p[0], p[1] + LIFT * H, p[2]]); g.down = -LIFT * H; } }
        if (!far) close(list, wear, near);
        return list;
    }
    const badgeZ = (wear, y) => wear.scarf ? 66 - .06 * y : 66.5 - .13 * y;
    const backBadge = wear => { const across = wear.beam === 'across', by = wear.quiver || wear.beam && !across, x = by ? 21 : 0, y = across ? 107 : by ? 118 : 120, r = by || across ? 20 : 21.5, out = wear.mantle?.out || 0; return { x, y, r, at: (dx, dy, off) => { const X = x + dx, Y = y + dy, R = key([[84, 65.5], [100, 63.5], [124, 59.5], [149, 55], [162, 49]], Y)[0] - 2; return [X, Y, -R * Math.sqrt(Math.max(.05, 1 - (X / (R + 6)) ** 2)) - 1.5 - off - out]; } }; };
    // A round thing along a path: P its points, R [across, deep] at each, axis across: A.
    const sweeper = ({ grid, vs, near }) => (name, P, R, o) => { const n = P.length, c = near ? o.c || 8 : o.c2 || 5, v = vs(P);
            const fr = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], t = norm(b.map((x, k) => x - a[k])), ref = o.A || [1, 0, 0], k = dot(ref, t), A = norm(ref.map((x, m) => x - t[m] * k)); return { p, A, B: cross(t, A) }; });
            grid({ name, swept: true, chart: o.chart, w: o.w || 30, h: o.h || 60, k: o.k || 1, cols: c, v, keep: near || n < 4 || o.keep, closed: true, flip: true, noocc: true, bone: o.bone, bones: o.bones, borrow: o.borrow, rigid: o.rigid, mirror: o.mirror, gate: o.gate || 'none', seat: o.seat || 'own', shine: o.shine || 0,
                at: (u, j) => { const { p, A, B } = fr[j], a = u * 2 * PI, [r, d] = [R[j]].flat().length > 1 ? R[j] : [R[j], R[j]]; return [0, 1, 2].map(i => p[i] + r * A[i] * Math.cos(a) + d * B[i] * Math.sin(a)); },
                uv: o.uv ? (u, j) => o.uv(u, v[j]) : undefined, src: (u, j) => o.src(Math.cos(u * 2 * PI), v[j], j) }); };
    // ---------- the pony ----------
    // Measured on the horseman's card, which is drawn smaller: H makes his rider as big as the men
    // on foot. y up, z towards his nose; both sides are the same, so half of him is painted.
    const H = 1.232, THIN = .75, LIFT = 22, SEAT = [140.75 * H, -16 * H], WIDER = 52 * (H - 1.12), CART = { SEAT: [170 * H, -192 * H], AXLE: -230, R: 84 };   // how high the rider sits, and how far back; where the driver of a chariot stands, its axle behind the pony and the radius of its wheels
    // LIFT: his legs are that much longer than on the card, or there would be no room for a knee.
    // THIN: and thinner than on the card (asp67, 28 December 2026), least of all at the hoof and where they join the body.
    const TRUNK = [[109, 118, .5, .5], [107, 118, 14, 15], [102, 119, 30, 32], [93, 120, 42, 44], [76, 122, 50, 52], [45, 121, 50.5, 54], [5, 121, 49, 55], [-35, 123, 49.5, 55], [-66, 126, 47.5, 54.5], [-86, 128, 41, 47], [-97, 129, 28, 34], [-101, 129, 13, 16], [-103, 129, .5, .5]];
    const NECK = [[250, 108, 16, 18], [240, 106, 24, 26], [225, 101, 28, 30], [205, 90, 29, 33], [180, 83, 32, 37], [155, 77, 37, 42], [128, 70, 35, 43]];
    const HEAD = [[-.22, .5, .5], [-.18, 14, 13], [-.08, 27, 25], [.08, 35, 33], [.25, 37.5, 36], [.42, 36, 34.5], [.58, 31, 29.5], [.72, 27.5, 27], [.88, 27.5, 28], [1.02, 24.5, 25.5], [1.12, 16, 17], [1.165, 7, 8], [1.18, .5, .5]];
    // The legs, a row: height, its middle along the pony, half as deep, half as wide, what it hangs
    // on, and how high the card has that place. The hind leg goes back to the hock and down from there.
    const LEGS = { HIP: 122, FETLOCK: 22, up: y => (y + LIFT) * H,
        F: { root: 70, knee: [60, 71.5], fetlock: 69, toe: 92, R: [[128, 70, 18, 9, 'leg', 106], [117, 70, 23, 16, 'leg', 98], [104, 70, 23.5, 19, 'leg', 87], [90, 70, 21, 18.4, 'leg', 75], [77, 70.5, 18, 16.6, 'leg', 64], [67, 71.5, 17, 16, 'leg', 57], [54, 71, 15.6, 15.2, 'shin', 48], [44, 70, 15.4, 14.8, 'shin', 41], [36, 70, 19.5, 18, 'shin', 35], [21, 70, 24, 21.5, 'foot', 20], [19.5, 70.5, 21.5, 19.5, 'foot', 18.5], [11, 71.5, 23, 21, 'foot', 11], [1.5, 72, 24.5, 22.5, 'foot', 1.5], [0, 72, 22.5, 20.5, 'foot', 0]] },
        B: { root: -64, knee: [57, -83], fetlock: -76.5, toe: -52, R: [[140, -66, 18, 8, 'leg', 118], [128, -67, 28, 15.5, 'leg', 107], [112, -69, 30, 20.5, 'leg', 93], [95, -72.5, 25.5, 20, 'leg', 79], [79, -77.5, 20.5, 17.8, 'leg', 66], [66, -82, 17.6, 16.4, 'leg', 56], [50, -82, 15.8, 15.2, 'shin', 45], [42, -79.5, 15.6, 14.9, 'shin', 40], [35, -77.5, 19.5, 18, 'shin', 35], [21, -76.5, 24, 21.5, 'foot', 20], [19.5, -76, 21.5, 19.5, 'foot', 18.5], [11, -75, 23, 21, 'foot', 11], [1.5, -74.5, 24.5, 22.5, 'foot', 1.5], [0, -74.5, 22.5, 20.5, 'foot', 0]] } };
    for (const J of [LEGS.F, LEGS.B]) for (const r of J.R) { const k = key([[0, (1 + THIN) / 2], [21, (1 + THIN) / 2], [36, THIN], [90, THIN], [128, 1]], r[0])[0]; r[2] *= k; r[3] *= k; }
    // how wide he is at a height and a place along him, trunk or neck
    const flank = (y, z) => { const [cy, hy, hx] = key([...TRUNK].reverse(), z), n = NECK[0][0] > y ? key([...NECK].reverse(), y) : null, e = (c, r, w, v) => w * Math.sqrt(Math.max(0, 1 - ((v - c) / r) ** 2)); return Math.max(e(cy, hy, hx, y), n ? e(n[0], n[1], n[2], z) : 0); };
    // Other coats are other cards, drawn alike; only the head sits elsewhere (card.head, bake.py).
    const COATS = { palomino: 'scout_cavalry', night: 'heavy_cavalry', sand: 'e.scout_cavalry', white: 'e.horse_carriage' };
    function pony(kit, wear) {
        const { grid, ball, lin, vs, N, near, far } = kit, card = COATS[wear.coat], hue = n => card ? n + '.' + wear.coat : n, face = card ? card + '.head:L' : 'equites:L';
        const sweep = sweeper({ grid, vs, near }), big = p => p.map(x => x * H), half = o => grid({ gate: 'card', seat: 'own', mirror: true, ...o, at: (u, j) => big(o.at(u, j)) });
        // the trunk, the neck, and the head on it
        half({ name: 'trunk', chart: hue('trunk'), w: 240, h: 185, k: .75, cols: near ? 12 : 6, v: lin(near ? 8 : 6), keep: true, bone: 'horse', at: (u, j) => { const r = TRUNK[Math.round(u * 12)], [s, c] = sup(j / (near ? 8 : 6) * PI, 2.2); return [r[3] * s, r[1] + r[2] * c, r[0]]; } });
        half({ name: 'neck', chart: hue('neck'), w: 120, h: 130, k: .75, cols: N(7, 4), v: vs(NECK.map(r => [r[0], r[1]])), bone: 'poll', at: (u, j) => { const [y, z, d, w] = NECK[j]; return [w * Math.sin(u * PI), y, z + d * Math.cos(u * PI)]; } });
        const A = [112, 240], B = [166, 172], along = (r, a) => { const c = r[1] * Math.cos(a); return [lerp(A[0], B[0], r[0]) + c * .783, lerp(A[1], B[1], r[0]) + c * .622]; };
        // His eyes look forward as well as sideways, so the side of the card goes some way round to the front.
        const look = a => key([[0, .5], [.35, .72], [.98, 1.34], [2, 2.05], [PI, 2.72]], a)[0];
        half({ name: 'muzzle', chart: hue('muzzle'), w: 110, h: 122, k: 1.35, cols: N(9, 6), v: vs(HEAD.map(r => along(r, 0))), keep: true, bone: 'poll', at: (u, j) => { const [z, y] = along(HEAD[j], u * PI); return [HEAD[j][2] * Math.sin(u * PI), y, z]; }, src: (u, j) => { const [z, y] = along([HEAD[j][0], Math.max(HEAD[j][1] - 1.5, 0)], look(u * PI)); return [face, -z, y]; } });
        for (const s of [1]) sweep('lug', [[21, 250, 112], [23, 262, 111], [25, 274, 109], [27, 288, 105]].map(big), [[10, 7], [11, 6.5], [8, 5], [.8, .8]].map(big), { chart: hue('lug'), w: 26, h: 44, c: 6, c2: 4, k: 1, A: [1, 0, 0], keep: true, bone: 'poll', mirror: true, gate: 'card', src: (q, t) => [face, -122 - 6 * t + q * lerp(9, 2, t), lerp(248, 271, t)] });
        // mane and tail: thick locks
        const M = [[152, 233], [146, 251], [131, 266], [112, 272], [94, 264], [78, 245], [66, 221], [57, 197], [52, 180]];
        if (wear.bard) M.splice(4, 5, [107, 272]);      // under the armour it ends, closed
        sweep('mane', M.map(([z, y]) => [0, y * H, z * H]), [[3, 2], [11, 7], [17, 10], [20, 12], wear.bard ? [.4, .4] : [22, 14], [24, 16], [25, 15], [21, 11], [8, 4]].slice(0, M.length).map(big), { chart: hue('mane'), w: 90, h: 170, c: 8, c2: 6, bone: 'poll', src: () => ['equites:L', -80, 240] });
        const T = [[-90, 158], [-103, 167], [-120, 162], [-133, 144], [-136, 118], [-129, 91], [-124, 70], [-130, 54], [-141, 49]];
        sweep('tail', T.map(([z, y]) => [0, y * H, z * H]), [[8, 7], [15, 11], [21, 14.5], [25, 15], [26, 15], [24, 15], [19, 13], [12, 10], [2, 2]].map(big), { chart: hue('tail'), w: 90, h: 170, c: 8, c2: 6, keep: true, bone: 'tail', src: () => ['equites:L', 120, 120] });
        // four legs, white at the fetlock, and in each knee a ball that shows when it bends
        for (const k of ['F', 'B']) { const { R, knee } = LEGS[k], v = vs(R.map(r => [r[0], r[1]])), kv = lerp(v[5], v[6], .5), r = (k === 'F' ? 15.6 : 15.9) * THIN;
            grid({ name: 'leg' + k, chart: hue('leg' + k), long: true, w: 150, h: 134, k: .9, cols: N(10, 6), v, closed: true, mirror: true, bone: 'leg' + k + 'L', bones: (u, j) => R[j][4] + k + 'L', gate: 'card', seat: 'own', at: (u, j) => { const a = (u * 2 - 1) * PI, [y, z, d, w] = R[j]; return big([30 - 5 * smooth((y - 80) / 45) + w * Math.sin(a), y, z + d * Math.cos(a)]); } });
            { const [y, z, d, w] = R[R.length - 1]; grid({ name: 'hoof' + k, chart: 'sole', borrow: true, long: true, w: 60, h: 40, cols: N(10, 6), v: [0, 1], keep: true, closed: true, mirror: true, noocc: true, bone: 'leg' + k + 'L', bones: () => 'foot' + k + 'L', gate: 'none', seat: 'own', at: (u, j) => { const a = (u * 2 - 1) * PI, e = j ? .02 : 1; return big([30 - 5 * smooth((y - 80) / 45) + w * e * Math.sin(a), y, z + d * e * Math.cos(a)]); }, src: () => ['legionary:B', 40, 6] }); }
            if (!far) grid({ name: 'joint' + k, chart: hue('leg' + k), borrow: true, long: true, w: 10, h: 10, cols: N(8, 6), v: lin(4), keep: true, closed: true, mirror: true, bone: 'leg' + k + 'L', gate: 'card', seat: 'own', noocc: true, at: (u, j) => { const a = (u * 2 - 1) * PI, e = j / 4 * PI; return big([30 + r * .96 * Math.sin(e) * Math.sin(a), knee[0] + r * Math.cos(e), knee[1] + r * Math.sin(e) * Math.cos(a)]); }, uv: u => [u, kv], src: () => ['equites:L', -80, 95] }); }
        // the saddlecloth with its fringe, the breast strap with a gilt boss, the reins
        const C = [0, 22, 44, 66, 84, 97];
        if (wear.saddle !== false) half({ name: 'saddle', chart: wear.saddle || 'saddle', w: 140, h: 128, k: 1.1, cols: N(8, 4), v: vs([...C.map(a => [a * .95]), [102], [119]]), keep: true, noocc: true, bone: 'horse', gate: 'none', seat: 'auto', at: (u, j) => { const z = lerp(50, -67, u), [cy, hy, hx] = key([...TRUNK].reverse(), z); if (j < 6) { const [s, c] = sup(C[j] * D, 2.2); return [(hx + 3.2) * s, cy + (hy + 3.2) * c, z]; } return [hx + (j === 6 ? 4.6 : 7), j === 6 ? 112 : 94, z]; } });
        // the far side of it, seen from low down under his belly
        if (wear.saddle !== false) half({ name: 'saddlein', chart: 'inside', w: 40, h: 12, cols: 3, v: [0, 1], keep: true, flip: true, noocc: true, bone: 'horse', gate: 'none', at: (u, j) => { const z = lerp(49, -66, u), hx = key([...TRUNK].reverse(), z)[2]; return [hx + (j ? 6.2 : 3.4), j ? 94.4 : 118, z]; }, uv: () => [.5, .5], src: () => ['R', -15, 192] });
        const band = [[-9, -1], [-7.5, 3], [0, 4.6], [7.5, 3], [9, -1]];
        if (wear.strap !== false) half({ name: 'strap', chart: wear.strap || 'strap', w: 84, h: 22, k: 1.2, cols: N(7, 4), v: [0, .1, .5, .9, 1], keep: true, noocc: true, bone: 'horse', shine: .8, seat: wear.strap ? 'auto' : 'own', at: (u, j) => { const a = u * PI / 2, z = 48 + 60.5 * Math.cos(a), y = lerp(110, 148, u) - band[j][0], x = u === 0 ? 0 : flank(y, Math.min(z, 105)); return [x + band[j][1] * Math.sin(a), y, z + band[j][1] * Math.cos(a) * .8]; } });
        if (wear.bard) root.CardWear.bard(kit, { half, big, flank, NECK, HEAD, along, N });
        if (wear.strap !== false) ball('phalera', big([0, 109, 108]), [0, -.05, 1], 14 * H, { bone: 'horse', deep: .5, big: true, noocc: true });
        // tassels that hang from it
        if (wear.tassels) for (const s of [-1, 0, 1]) { const a = Math.abs(s) * 40 * D, y = lerp(110, 148, a / (PI / 2)), z = 48 + 60.5 * Math.cos(a), x = s * flank(y, Math.min(z, 105)), o = [s * Math.sin(a) * 3, Math.cos(a) * (s ? 3 : 10)], L = [[-6, 0, 3], [-10, 1, 8], [-16, 1.5, 7], [-32, 2.5, 11], [-42, 3, 12.5], [-43, 3, .5]];
            sweep('tassel' + s, L.map(([h, q]) => big([x + o[0] + s * q, y + h, z + o[1] + (s ? 0 : q)])), L.map(l => l[2] * H), { chart: 'tassel', borrow: s > -1, w: 60, h: 46, k: 1.2, c: 8, c2: 5, keep: true, bone: 'horse', seat: 'seat', src: () => ['R', -15, 192] }); }
        const seat = seatOf(wear);
        for (const s of [-1, 1]) sweep('rein' + s, [[27 * s, 172, 142], [37 * s, 160, 118], [40 * s, 158, 92], ...(wear.cart ? [[43 * s, 178, 30], [32 * s + 8, 214, -70], [38 / H, (seat[0] + 110) / H - LIFT, (seat[1] + 51.5) / H]] : [[37 * s, 172, 64], [30 * s + 6, (seat[0] + 82) / H - LIFT, (seat[1] + 69.5) / H], [33.6 / H, (seat[0] + 103.4) / H - LIFT, (seat[1] + 56) / H]])].map(big), Array(6).fill(2.6 * H), { chart: 'rein', w: 18, h: 90, c: 5, c2: 3, keep: near, bone: 'horse', bones: (u, j) => ['poll', 'poll', 'poll', 'horse', 'rein', 'rein'][j], src: (q, t) => ['equites:L', lerp(-116, -76, t) , lerp(154, 157, t) + q * 2.4] });
        // the rider's bare knees, between his skirt and his boots
        if (wear.cart) root.CardWear.cart(kit, { half, big, sweep, CART, TRUNK, LIFT, H });
        else for (const s of [1]) sweep('knee', [[44, 33.4, 0], [59, 26.4, 6], [71, 15.4, 12], [77, 1.4, 13], [78, -20, 8]].map((p, i) => [p[0] + WIDER * [.4, .8, 1, 1, 1][i], p[1] + SEAT[0], p[2] + SEAT[1] + 18]), [15, 16.5, 16.8, 15.6, 14], { chart: 'knee', w: 60, h: 40, c: 7, c2: 5, A: [0, 0, 1], keep: true, bone: 'horse', mirror: true, src: () => ['archer:L', -30, 192] });
    }
    // The rider is a man on foot, lifted into the saddle, his boots at the pony's sides.
    const seatOf = wear => !wear.mount ? [0, 0] : wear.cart ? CART.SEAT : SEAT;
    function mount(list, wear) {
        const SEAT = seatOf(wear);
        for (const g of list) {
            if (/^foot/.test(g.bone)) { const s = g.bone === 'footR' ? -1 : 1; g.P = g.P.map(p => [(77 + WIDER) * s + (p[0] - 41 * s) * .66 + p[2] * .17 * s, (p[1] < 41 ? p[1] : 41 + (p[1] - 41) * .12) * 1.26 + SEAT[0] - 24, p[2] * .71 + 32 + SEAT[1]]); g.bone = 'horse'; }
            else { g.P = g.P.map(p => [p[0], p[1] + SEAT[0], p[2] + SEAT[1]]); g.down = (g.down || 0) - SEAT[0]; g.back = -SEAT[1]; }
        }
    }
    // A rider is no man on foot put into a saddle. His card has him as broad, but a third flatter
    // from front to back, a little shorter, with slimmer arms bent at the elbow. He is painted in
    // the men's shapes and brought into his own here, piece by piece.
    // Arms longer than on the cards by LONG, over half of it up at the plain shoulder, or the woven cuffs would smear; the hand is as it was: so the hands reach
    // past the belt, a bow is pushed out and not held before the belly, and a shield stands clear of a beard
    // (asp67, 29 December 2026: "we can make the arms longer and solve a lot of clipping issues"). Between the long
    // and the short arm there is an elbow, lightly bent as he stands: bones 'foreR' and 'foreL' (figures.js, limb).
    const ARM = { s: [61, 149, 6], d: norm([29, -52, 3]) }, LONG = 18, ELBOW = 22, longer = t => t + (t < 18 ? LONG * .56 * smooth(cl(t / 18)) : LONG * (.56 + .44 * cl((t - 18) / 28))), farther = p => p.map((x, i) => x + LONG * ARM.d[i]);
    // The shoulder is a ball that sits in the trunk, not the point the sleeve runs up to on the cards: stretched
    // out, that arm hung on him like a cone (asp67, 29 December 2026). t on the card: where it goes, how much wider.
    const BALL = [[-3, -13, 1.5], [4, -7, 1.24], [12, 3, 1.04], [18, 12.5, 1]];
    const armed = (r, n, t, k, stretch, plate) => { if (plate || t >= 18) return { at: longer(t * stretch), k, n }; const [to, wide] = key(BALL, t), q = r.map((v, i) => v - ARM.d[i] * t), l = Math.hypot(...q) || 1; return { at: to, k: k * wide, n: n && norm(q.map((v, i) => v / l * Math.sqrt(1 - cl((12.5 - to) / 27) ** 2) - ARM.d[i] * cl((12.5 - to) / 27))) }; };
    const RIDER = { shoulder: [52, 137, 2], hand: farther([79.3, 88, 1]), elbow: longer(ELBOW * 1.12), neck: 154, cape: [-13, 24] };
    // The men on foot are slimmer than on their cards: trunk and skirt by a fifth all round, till the
    // trunk is hardly wider than the head, as on the channel's thumbnails (asp67, 28 December 2026).
    // A man in a cap has the smaller head and the narrower waist. What is round stays round and only
    // comes along. Arms and boots are as much thinner, the hand a little less, or he could hold nothing,
    // and move in till they meet the trunk; the shield moves with them.
    const SLIM = [[40, .80], [90, .79], [125, .81], [148, .85], [175, .88]], MAN = { shoulder: [46, 149, 4], hand: farther([70.3, 105.3, 6.5]), elbow: longer(ELBOW), neck: 168, foot: 29.5, shield: [-12, 0, -12], cape: 12, wide: .84, quiver: [10, 17] };
    const LIMB = [[-3, .80], [20, .76], [36, .74], [48, .82], [75, .86]];       // along the arm: sleeve, wrist, hand
    const slim = (wear, y) => key(SLIM, y)[0] * (bare(wear) || wear.nemes ? .95 : 1);
    MAN.shift = (at, wear) => { const k = slim(wear, at[1]) - 1; return [at[0] * k, 0, at[2] * k]; };
    MAN.trim = (g, wear) => {
        const by = d => ({ P: g.P.map(p => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]), NN: g.NN }), side = /L$/.test(g.bone) ? 1 : -1;
        if (/^arm[LR]$/.test(g.bone)) { const NN = []; return { P: g.P.map((p, j) => { const r = [p[0] * side - ARM.s[0], p[1] - ARM.s[1], p[2] - ARM.s[2]], t = dot(r, ARM.d), n = g.NN[j], a = armed(r, [n[0] * side, n[1], n[2]], t, key(LIMB, t)[0], 1, /^sode/.test(g.name)), q = r.map((v, i) => MAN.shoulder[i] + ARM.d[i] * a.at + (v - ARM.d[i] * t) * a.k); NN.push([a.n[0] * side, a.n[1], a.n[2]]); return [q[0] * side, q[1], q[2]]; }), NN }; }
        if (/^foot[LR]$/.test(g.bone)) return { NN: g.NN, P: g.P.map(p => [MAN.foot * side + (p[0] - 41 * side) * .76, p[1], p[2] * .81]) };
        if (g.bone === 'shield') return by(MAN.shield);
        if (g.bone !== 'body') return g;
        if (g.rigid) return by(MAN.shift(g.rigid, wear));
        if (g.name === 'medal') return by(MAN.shift([0, chestOf(wear), badgeZ(wear, 0)], wear));
        if (/^(beam|binding)/.test(g.name)) return g;            // made to his measure
        if (/^(quiver|stem|flight)/.test(g.name)) { const d = MAN.shift(MAN.back(wear), wear); if (wear.cape) return by([d[0] + 12, 0, d[2] + 8]);       // over a cape it hung in the air
            return { NN: g.NN, P: g.P.map(p => { const up = wear.mantle ? 0 : (p[1] - 74) / 84; return [p[0] + d[0] + MAN.quiver[0] * up, p[1], p[2] + d[2] + MAN.quiver[1] * up]; }) }; }       // and stood off his back above the belt (asp67, 29 December 2026)
        if (g.name === 'backring') return by(MAN.shift(MAN.back(wear), wear));
        if (/^(buckle|clasp)/.test(g.name)) return by(MAN.shift([0, 1, 2].map(i => g.P.reduce((n, p) => n + p[i], 0) / g.P.length), wear));
        const K = g.P.map(p => slim(wear, p[1]));
        return { P: g.P.map((p, i) => [p[0] * K[i], p[1], p[2] * K[i]]), NN: g.NN.map((n, i) => norm([n[0] / K[i], n[1], n[2] / K[i]])) };
    };
    MAN.back = wear => { const b = backBadge(wear); return b.at(0, 0, 0); };
    // Below the elbow the forearm moves, but not a plate that hangs from the shoulder.
    MAN.boneOf = (g, i, seat) => { const m = /^arm([LR])$/.exec(g.bone); if (!m || /^sode/.test(g.name)) return g.bone; const p = g.P[i], s = m[1] === 'L' ? 1 : -1; return dot([p[0] * s - ARM.s[0], p[1] - seat[0] - ARM.s[1], p[2] - seat[1] - ARM.s[2]], ARM.d) > ELBOW ? 'fore' + m[1] : g.bone; };
    const TRIM = [[44, 1.14, .80], [62, 1.06, .72], [84, .95, .62], [104, .89, .64], [124, .88, .64], [146, .91, .59], [170, .92, .68]], STUB = [[-3, .76], [20, .78], [33, .74], [38, .62], [48, .60], [58, .88], [75, .90]];
    const lower = y => y < 44 ? y : 44 + (y - 44) * .9;
    RIDER.trim = (P, NN, bone, seat = SEAT) => {
        const M = [], side = bone === 'armR' ? -1 : 1, limb = /^arm/.test(bone);
        const Q = P.map((p, i) => {
            const y = p[1] - seat[0], z = p[2] - seat[1];
            if (!limb) { const [kx, kz] = key(TRIM, y); if (NN) M.push(norm([NN[i][0] / kx, NN[i][1] / .9, NN[i][2] / kz])); return [p[0] * kx, lower(y) + seat[0], z * kz + seat[1]]; }
            const r = [p[0] * side - ARM.s[0], y - ARM.s[1], z - ARM.s[2]], t = dot(r, ARM.d), n = NN && NN[i], a = armed(r, n && [n[0] * side, n[1], n[2]], t, key(STUB, t)[0], 1.12, false), q = r.map((v, m) => RIDER.shoulder[m] + ARM.d[m] * a.at + (v - ARM.d[m] * t) * a.k);
            if (NN) M.push([a.n[0] * side, a.n[1], a.n[2]]);
            return [q[0] * side, q[1] + seat[0], q[2] + seat[1]];
        });
        return { P: Q, NN: M };
    };

    // ---------- what they carry ----------
    // All of it stands upright through the hand as the arm hangs, (PIL[0], GRIP, PIL[1]) and for the
    // left hand mirrored, and is turned from there by the pose. The painting is taken along each
    // thing's own axis on the card: a point on it, which way it runs, and how wide it is there.
    const GRIP = 105, BRACE = 26, AXE = .9;
    function arms(wear, { grid, tube, ball, lin, vs, N, near, far }) {
        const X = PIL[0], Z = PIL[1];
        const sweep = sweeper({ grid, vs, near });
        const along = (view, from, to, half) => { const d = [to[0] - from[0], to[1] - from[1]], l = Math.hypot(...d), n = [d[1] / l, -d[0] / l]; return (s, t, j) => { const h = typeof half === 'number' ? half : key(half, t)[0]; return [view, from[0] + d[0] * t + n[0] * s * h, from[1] + d[1] * t + n[1] * s * h]; }; };
        const up = (R, x = X, z = Z) => R.map(r => [x, r[0], z]);
        const ring = (name, y, r, k, bone) => sweep(name, Array.from({ length: (near ? 12 : 8) + 1 }, (_, i) => { const a = i / (near ? 12 : 8) * 2 * PI; return [X + r * Math.sin(a), y, Z + r * Math.cos(a)]; }), Array(13).fill(k), { chart: 'gold', w: 145, h: 26, c: 5, c2: 3, A: [0, 1, 0], keep: true, shine: 1, bone, uv: (u, v) => [.05 + .5 * v, u], src: () => ['legionary:F', 36, 90] });
        const wood = { chart: 'wood', w: 34, h: 150, k: .9, src: (s, t) => ['legionary:G', -92 + 5.5 * s, lerp(106, 34, t)] };
        const steel = { chart: 'steel', w: 40, h: 60, k: .8, shine: 1, src: (s, t) => ['legionary:F', lerp(-88, -107, t) + 9 * s * .93, lerp(70, 20, t) - 9 * s * .36] };
        if (wear.held === 'sword') {
            const bronze = wear.blade === 'blade.bronze', R = [[near ? 131 : 124, 9, 5], [135, 11.4, 5.8], [160, 12.4, 5.8], [181, 12.8, 5.6], [206, .4, .4]];
            sweep('blade', up(R), R.map(r => [r[1], r[2]]), { chart: wear.blade || 'blade', w: 30, h: 72, c: 4, c2: 4, k: 1.2, keep: true, shine: 1, bone: 'held', src: bronze ? along('e.warrior:F', [-72, 80], [-116, 14], [[0, 10], [.12, 12], [.66, 12], [.93, 3], [1, .2]]) : along('warrior:F', [-89, 62.5], [-117.2, 6.5], [[0, 8.8], [.1, 9.8], [.66, 10.2], [.93, 2.6], [1, .2]]) });
            ring('guard', 129, 15.5, 6, 'held'); ball('pommel', [X, 82, Z], [0, -1, 0], 8.5, { bone: 'held', big: true, round: true, noocc: true }); }
        if (wear.held === 'lance') {
            sweep('wood', up([[4, 0], [6, 0], [120, 0], [246, 0]]), [2, 6.4, 6.4, 6], { ...wood, bone: 'pilum', keep: near });
            sweep('ferrule', up([[240, 0], [241, 0], [250, 0], [259, 0], [260, 0]]), [7, 9.4, 8.4, 9.4, 6], { chart: 'gold', w: 145, h: 26, c: 7, c2: 5, keep: true, shine: 1, bone: 'pilum', uv: (u, v) => [u * .4, .25 + v * .3], src: () => ['legionary:F', 36, 90] });
            sweep('lancehead', up([[258, 0], [262, 0], [276, 0], [330, 0]]), [[5, 5], [9, 6], [15, 7], [.4, .4]], { chart: wear.tip || 'blade', w: 30, h: 72, c: 4, c2: 4, k: 1.2, keep: true, shine: 1, bone: 'pilum', src: wear.tip ? along('e.scout_cavalry:F', [-60, 242], [-60, 281], [[0, 9], [.12, 10.5], [.4, 8], [.93, 1.6], [1, .2]]) : along('warrior:F', [-89, 62.5], [-117.2, 6.5], [[0, 8.8], [.1, 9.8], [.66, 10.2], [.93, 2.6], [1, .2]]) });
            if (wear.tuft) sweep('tuft', up([[212, 0], [213, 0], [222, 0], [241, 0], [243, 0]]), [6, 14, 13, 8.4, 5], { chart: 'tuft', w: 60, h: 34, k: 1.2, c: 9, c2: 5, keep: true, bone: 'pilum', seat: 'seat', src: along('heavy_cavalry:F', [-54, 218], [-54, 238], [[0, 9], [1, 5.5]]) }); }
        if (wear.held === 'club') {
            // On the card its head is as thick as the man's own is wide, which looked comical in his hand
            // (asp67, 29 December 2026); .30 of that looked like a stick. This is the club the old models had
            // (EngineUnits, build 1435), as thick for its length: a cudgel with a leather band, then one
            // spike out of its head, of flint tied on crosswise, of bronze, and a longer one of iron, each
            // between two bands. K: a pixel of the card for a metre of that club, HEAD: where the spike sits.
            const made = wear.made || 'iron', early = made === 'stone' || made === 'neolithic', metal = made === 'bronze' ? 'bronze' : 'steel', K = 177, HEAD = GRIP + .455 * K;
            const R = [[82, 5], [84, 7], [104, 7.3], [130, 7.9], [146, 10.4], [160, 14], [174, 16.4], [188, 16.6], [199, 13.4], [206.5, 7.5], [208.5, .5]].map(([y, r]) => [y, r * (early ? 1.04 : .96)]);
            if (early) sweep('club', up(R), R.map((r, i) => i > 3 && i < 9 ? [r[1] * (i % 2 ? .93 : 1.02), r[1] * .92] : [r[1], r[1]]), { chart: 'club.plain', w: 74, h: 126, c: 10, c2: 7, bone: 'held', src: () => ['legionary:B', 90, 98] });
            else sweep('club', up(R), R.map(r => r[1]), { chart: 'club', w: 74, h: 126, c: 10, c2: 7, bone: 'held', src: along('militia:R', [2, 83], [106, 49], [[0, 8], [.42, 9.5], [.52, 13], [.66, 22], [.80, 25], [.90, 21], [1, 6]]) });
            const thong = (name, r, at, m = 5) => tube(name, t => at(t * 2 * PI), r, near ? 12 : 7, { chart: 'lash', w: 60, h: 14, uv: (u, j) => [.04 + .92 * Math.abs(j / (near ? 12 : 7) * 4 % 2 - 1), u], gate: 'none', shine: 0, bone: 'held', closed: true, m, up: [.0001, 1, 0], src: () => ['militia:B', 0, 130] });
            const round = (y, tilt = 0) => a => { const h = y + tilt * Math.cos(a), r = key(R, h)[0] + 1; return [X + r * Math.sin(a), h, Z + r * Math.cos(a)]; };
            const hoop = (name, y) => { const r = [-3.4, -3.2, 3.2, 3.4].map(d => key(R, y + d)[0]); sweep(name, up([-3.4, -3.2, 3.2, 3.4].map(d => [y + d])), [r[0] - 1, r[1] + 1.7, r[2] + 1.7, r[3] - 1], { chart: metal, borrow: true, uv: (u, v) => [.1 + .8 * Math.abs(2 * u - 1), .3 + .3 * v], c: 10, c2: 7, keep: true, bone: 'held', shine: 1, src: () => ['legionary:F', -96, 44] }); };
            // the spike: [how far out, half its width, half its height], through the head and out in front
            const spike = Q => sweep('spike', Q.map(q => [X, HEAD, Z + q[0] * K]), Q.map(q => [q[2] * K, q[1] * K]), { chart: early ? 'flintpoint' : metal, w: 40, h: 60, k: .8, c: 4, c2: 4, keep: true, A: [0, 1, 0], bone: 'held', shine: early ? 0 : 1, src: () => ['legionary:F', -96, 44] });
            if (made === 'stone') { thong('band0', 2.6, round(148)); thong('band1', 2.6, round(153)); }
            if (made === 'neolithic') { spike([[-.010, .001, .001], [0, .046, .064], [.090, .045, .064], [.140, .028, .040], [.190, .002, .002]]); thong('band0', 2.6, round(168)); thong('band1', 2.6, round(200)); if (near) for (const e of [-1, 1]) thong('cross' + e, 2.1, round(HEAD, 13 * e), 4); }
            if (!early) { const [mid, reach] = made === 'iron' ? [.166, .236] : [.144, .192]; spike([[-.106, .001, .001], [-.098, .030, .038], [.088, .044, .058], [mid, .027, .037], [reach, .001, .001]]); hoop('band0', 169); hoop('band1', 200); hoop('foot', 88); } }
        // Bows. The string is two pieces from the tips to the hand that draws it.
        if (/^bow/.test(wear.held)) {
            const nile = wear.held === 'bow.nile', gilt = nile || wear.held === 'bow.gilt', L = -X, k = nile ? .73 : gilt ? .78 : 1, y0 = nile ? 152 : gilt ? 134 : 105, B = nile
                ? [[331, 82, .6], [326, 83, 6.5], [316, 80, 6], [300, 84, 5.5], [288, 95, 6.5], [272, 106, 7.5], [258, 114, 8], [246, 117.5, 10], [222, 115.5, 10], [214, 110, 8.5], [196, 103, 8.5], [176, 101, 8], [152, 103, 7.4], [130, 104, 8], [112, 110, 8.5], [104, 117, 9.5], [78, 115, 9.5], [60, 107, 7], [40, 95, 5.5], [28, 87, 6], [18, 88, 6.5], [10, 94, 6], [8, 94, .6]]
                : gilt ? [[302, 71.7, .6], [286, 71.7, 6], [281, 72.7, 6.8], [269, 74.3, 4.6], [243, 86, 7], [219, 95.5, 8.6], [196, 95.5, 9], [178, 92.5, 9.6], [163, 91, 7.6], [134, 91, 7.4], [106, 92, 8], [98, 93.7, 9.6], [73, 99, 9], [46, 94.3, 8], [23, 84.3, 5], [16, 82.7, 6.8], [0, 82.7, .6]]
                : [[211, 76, 1], [207, 76.4, 6.4], [198, 73.6, 6], [178.5, 78.7, 7.6], [161, 85, 9], [143.5, 87.5, 9.4], [125, 85.7, 8.6], [105, 84, 7.2], [74, 81.4, 8.8], [56, 82.5, 9], [36, 78.7, 7.6], [15, 70.6, 4.6], [8, 68.9, 6.6], [2.5, 68.9, 1]];
            // Braced: on the cards the string is a hand's breadth behind the grip, and here the forearm is
            // there. So the limbs are bent back as far as it takes to have it BRACE behind.
            const M = B[nile ? 12 : gilt ? 9 : 7][1], tip = nile ? [3, 19] : gilt ? [3, 14] : [2, 11], bent = b => { const e = B[tip[b[0] > y0 ? 0 : 1]], t = (b[0] - y0) / (e[0] - y0); return ((e[1] - M) * k + BRACE - 3) * t * t; };
            const P = B.map(b => [L, GRIP + (b[0] - y0) * k, Z + (b[1] - M) * k - bent(b)]), who = nile ? 'e.elite_archer:F' : gilt ? 'elite_archer:F' : 'archer:F';
            sweep(wear.held, P, B.map(b => [b[2] * k * .95, b[2] * k * .82]), { chart: wear.held, w: gilt ? 24 : 22, h: gilt ? 300 : 208, c: 7, c2: 4, k: gilt ? .9 : 1, shine: gilt ? .7 : 0, bone: 'bow', A: [0, 0, 1], src: (s, t, j) => [who, B[j][1] + s * B[j][2] * .66, cl(B[j][0], nile ? 11 : gilt ? 3 : 4, nile ? 328 : gilt ? 297 : 207)] });
            const S0 = P[tip[0]], S1 = P[tip[1]], mid = [L, GRIP, (S0[2] + S1[2]) / 2 - 3];
            for (const [i, p] of [S0, S1].entries()) sweep('string' + i, [[p[0], p[1], p[2] - 3], mid], [1.3, 1.3], { chart: 'fletch', w: 16, h: 34, c: 3, c2: 3, k: 1.2, bone: 'bow', borrow: true, bones: (u, j) => j ? 'nock' : 'bow', uv: () => [.5, .45], src: () => ['archer:B', 41.8, 178] });
            arrow(mid); }
        function arrow(m, l = 117) { const [x, y, z] = m;
            sweep('shaft', [[x, y, z], [x, y, z + l]], [1.9, 1.9], { ...wood, c: 4, c2: 3, bone: 'arrow' });
            sweep('arrowhead', [[x, y, z + l - 2], [x, y, z + l + 1], [x, y, z + l + 17]], [[2, 2], [6.4, 4], [.3, .3]], { ...steel, c: 4, c2: 4, bone: 'arrow' });
            for (const [i, A] of [[1, 0, 0], [0, 1, 0]].entries()) sweep('vane' + i, [[x, y, z + 4], [x, y, z + 9], [x, y, z + 24], [x, y, z + 31]], [[1, .6], [7, .8], [7, .8], [1, .6]], { chart: 'fletch', w: 16, h: 34, k: 1.2, c: 4, c2: 4, keep: true, A, bone: 'arrow', src: fletch }); }
        function fletch(s, t) { return along('archer:B', [35.2, 161], [47.6, 189], [[0, 1.5], [.25, 6], [.7, 6.4], [1, 1.5]])(s, t); }
        if (wear.held === 'crossbow') {
            const at = (x, y, z) => [X + x, GRIP + y, Z + z];
            sweep('stock', [at(0, -2, -36), at(0, -2, -34), at(0, 0, 10), at(0, 0, 90), at(0, 0, 92)], [[4, 5], [8.4, 11.5], [8, 10.5], [8, 9.5], [5, 6]], { chart: 'stock', w: 28, h: 140, c: 8, c2: 4, A: [1, 0, 0], keep: true, bone: 'held', src: (s, t) => ['crossbowman:F', lerp(-52, 80, t), 92 + 8.4 * s] });
            for (const s of [-1, 1]) { sweep('limb' + s, [at(3 * s, 3, 82), at(25 * s, 3, 77), at(43 * s, 3, 66), at(56 * s, 3, 50), at(61 * s, 3, 37)], [[8, 6.4], [7.6, 6.2], [7, 5.8], [6, 5], [4.8, 4.2]], { chart: 'limb', w: 22, h: 62, c: 6, c2: 4, A: [0, 0, 1], keep: near, bone: 'held', src: (q, t) => { const [x, y, h] = key([[0, 69, 88, 8], [.25, 65.6, 74, 8], [.55, 55, 61, 8], [.8, 41, 51.5, 7.4], [1, 30, 47, 6]], t), n = key([[0, 1, -.1], [.25, .95, -.3], [.55, .65, -.75], [.8, .35, -.93], [1, .2, -.98]], t); return ['crossbowman:F', x + n[0] * h * q * .9, y + n[1] * h * q * .9]; } });
                ball('cap' + s, at(62.5 * s, 3, 36), [.6 * s, 0, -.8], 7.6, { bone: 'held', big: true, noocc: true });
                sweep('rope' + s, [at(62 * s, 5, 36), at(0, 11, -8)], [2.3, 2.3], { chart: 'rope', w: 12, h: 66, c: 4, c2: 3, k: 1.1, keep: true, bone: 'held', bones: (u, j) => j ? 'nock' : 'held', src: along('crossbowman:F', [-41, 109.5], [12, 136], 2.3) }); }
            arrow(at(0, 13, -8), 104); }
        // the quiver on the back, a bundle of arrows in it
        if (wear.quiver) { const own = { 'quiver.teal': ['e.crossbowman:B', [-28, 100], [-70, 184], 24], 'quiver.lotus': ['e.elite_archer:B', [-33, 134], [-66, 226], 26], ...root.CardWear.QUIVERS }[wear.quiver], gilt = own ? own[4] !== 'plain' : wear.quiver !== 'quiver', off = wear.cape ? -10 : 0, a = [wear.cape ? -36 : -18, 74, -68 + off], b = [wear.cape ? -62 : -48, 158, -78 + off], d = norm(b.map((x, i) => x - a[i])), pt = (s, o = [0, 0, 0]) => a.map((x, i) => x + d[i] * s + o[i]), L = Math.hypot(...b.map((x, i) => x - a[i])), side = norm(cross(d, [0, 0, 1])), out = cross(side, d);
            const S0 = [[-3, 1], [-2, 11], [2, 15], [6, 16.6], [16, 16.8], [18, 15.8], [L - 18, 18], [L - 16, 19.4], [L, 19.8], [L + .5, 17], [L - 5, 14]], v = [0, .01, .03, .06, .17, .19, .80, .82, .985, 1, 1];
            sweep(wear.quiver, S0.map(r => pt(r[0])), S0.map(r => r[1]), { chart: wear.quiver, w: 108, h: 100, c: 10, c2: 6, A: side, shine: gilt ? .8 : .5, bone: 'body', src: own ? (s, t, j) => along(own[0], own[1], own[2], [[0, own[3] * .7], [.06, own[3] * .84], [1, own[3]]])(s * .95, v[j]) : (s, t, j) => along(gilt ? 'elite_archer:B' : 'archer:B', ...(gilt ? [[29, 74], [59.5, 170]] : [[-15, 69], [19, 151]]), [[0, 14], [.05, 17.5], [1, gilt ? 23 : 22.5]])(s * .97, v[j]) });
            for (let i = 0; i < (near ? 6 : 4); i++) { const w = i * 2.4, r = [3, 9, 11, 10, 11, 8][i], o = side.map((x, k) => x * r * Math.cos(w) + out[k] * r * .8 * Math.sin(w)), lean = o.map(x => x * .45), p = s => pt(s, o.map((x, k) => x + lean[k] * (s - L) / 40)), h = [0, 5, -3, 3, -5, 1][i];
                if (near) sweep('stem' + i, [p(L - 4), p(L + 14 + h)], [2, 2], { ...wood, c: 4, bone: 'body' });
                sweep('flight' + i, [p(near ? L + 10 + h : L - 7), p(L + 16 + h), p(L + 34 + h), p(L + 42 + h)], [[1.6, 1.4], [7, 2.8], [7.4, 2.8], [1.4, 1]], { chart: gilt ? 'fletch.gilt' : 'fletch', w: 16, h: 34, k: 1.2, c: 5, c2: 4, keep: true, A: side.map((x, k) => x * Math.cos(w * .7) + out[k] * Math.sin(w * .7)), bone: 'body', src: gilt ? (s, t) => along('elite_archer:B', [59.5, 182], [70, 211], [[0, 1.5], [.25, 6], [.7, 6.4], [1, 1.5]])(s, t) : fletch }); } }
    }
    // The cape, from under the scarf to the calves, and the round field for the badge on it.
    const CAPE = { y: 150, z: -61, L: 122 }, capeAt = (u, c, wide = 1) => { const w = wide * lerp(50, 78, Math.pow(c, .7)), x = u * w * (1 - .05 * c * c * u * u), f = 4.6 * Math.cos(u * PI * 3) * smooth(c * 1.3 - .25); return [x, CAPE.y - CAPE.L * c * (1 - (.03 * u * u + .11 * u ** 6) * c), CAPE.z - 8 * c + 20 * u * u * (1 - .35 * c) - f]; };
    const cape = (q, wide) => { const cols = q > .8 ? 9 : q > .4 ? 6 : 4, rows = q > .8 ? 6 : q > .4 ? 5 : 3, P = [], T = [], H = [], I = [], n = (cols + 1) * (rows + 1); for (const b of [0, 1]) for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const u = 1 - i / cols * 2, c = j / rows, p = capeAt(u, c, wide); P.push([p[0], p[1], p[2] + (b ? 1.6 : 0)]); T.push([i / cols, c]); H.push(c); }
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, d = a + cols + 1, e = d + 1; I.push([a, d, b], [b, d, e], [a + n, b + n, d + n], [b + n, e + n, d + n]); } return { P, T, H, I, inner: n }; };
    const capeSurface = (x, y, wide = 1) => { let c = (CAPE.y - y) / CAPE.L; const u = x / wide / lerp(50, 78, Math.pow(cl(c), .7)); return { p: capeAt(u, c, wide), c }; };
    // In the middle of the cape; beside the beam, and smaller, for him who carries one.
    const capeBadge = wear => wear.beam ? { x: 18, y: 112, r: 24 } : { x: 0, y: CAPEBADGE, r: CAPE_R };
    root.CardFigure = { S, H, PAINT, SEAT, CART, seatOf, LEGS, HEADED, RIDER, MAN, bare, chestOf, build, cape, capeSurface, CAPE, CHEST, CAPEBADGE, BADGE_R, CAPE_R, PIL, SH, BRACE, norm, cross, WHO, OLDER, VEST, backBadge, capeBadge, badgeZ };
    // One sheet for a whole people: shelves, tallest first. tools/figures/export.cjs lays it out
    // once and writes down where everything went (figuresheets.js).
    root.CardFigure.layout = (who, W = 2048, D = 1.4) => {
        const seen = {}, L = [], pad = 5;
        const chart = (n, w, h) => { if (!seen[n]) L.push(seen[n] = { n, w: Math.ceil(w * D), h: Math.ceil(h * D) }); };
        for (const k of who) { for (const g of build(1, k)) if (!g.borrow) chart(g.chart || g.name, g.w * (g.k || 1), g.h * (g.k || 1)); if (WHO[k].cape) chart(WHO[k].cape, 170, 126); if (WHO[k].parrot) for (const g of root.CardParrot.build(1)) chart(g.chart, g.w, g.h); }
        L.sort((a, b) => b.h - a.h || b.w - a.w || (a.n < b.n ? -1 : 1)); const shelves = []; let y = pad;
        for (const c of L) { let s = shelves.find(s => s.x + c.w + pad <= W && c.h <= s.h); if (!s) { s = { y, x: pad, h: c.h }; shelves.push(s); y += c.h + pad; } c.x = s.x; c.y = s.y; s.x += c.w + pad; }
        return { W, H: Math.ceil(y / 256) * 256, rects: Object.fromEntries(L.map(c => [c.n, [c.x, c.y, c.w, c.h]])) };
    };
    if (typeof module !== 'undefined') module.exports = root.CardFigure;
})(typeof window !== 'undefined' ? window : globalThis);
