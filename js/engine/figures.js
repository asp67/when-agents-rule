// EngineFigures -- units drawn after their cards: a pear on two feet.
//
// Today's units have thighs, knees and elbows, and every gait was fitted to those. The figures
// of the cards have none: two short boots under a skirt. So they have a skeleton of their own,
// with one bone for each thing that moves, and a walk of their own, in which the feet do the
// stepping and nothing else has to. The shapes and who wears what are in figureshapes.js, the
// painting in units/, one sheet for a people, and where each piece lies on it in figuresheets.js.
//
// A sheet's alpha says whose colour it is: a third the seat's, two thirds its own, all of it its
// own and polished (material 9.2 in atmosphere.js).
(function () {
    const F = CardFigure, S = F.S, PI = Math.PI, WHO = F.WHO, made = new Map();
    const E = window.EngineFigures = {};
    // Which figure draws this unit, or null: then it is one of the old models.
    // The cloth of a people in its own colour. The Egyptians' is gold, and so is half of what they
    // wear: yellow stripes beside golden ones are no stripes. So theirs is dyed as on their cards,
    // the badge keeps the player's colour, and so does the cloth where two seats share a people.
    E.DYES = { egyptian: [0xffd700, 0x18686f] };
    E.dye = (civ, color) => E.DYES[civ] && E.DYES[civ][0] === color ? E.DYES[civ][1] : color;
    // age: whose tools he carries, if he is one of those whose tools go with the age.
    E.of = (civ, unit, age) => { const key = civ + '/' + unit; return E.off || !WHO[key] ? null : age && WHO[key + '@' + age] ? key + '@' + age : key; };

    // ---- the meshes ------------------------------------------------------------------------
    const once = (key, make) => { let m = made.get(key); if (m === undefined) made.set(key, m = make()); return m; };      // a no is an answer too: asked anew each time, it cost 2.6 ms a man and frame
    const peopleOf = key => key.split('/')[0];
    const onSheet = (key, n, t) => { const A = F.SHEETS[peopleOf(key)], [x, y, w, h] = A.rects[n]; return [(x + t[0] * w) / A.W, (y + t[1] * h) / A.H]; };
    // Helmet to helmet as tall as the units they stand among: without this the men on foot were an
    // eighth shorter, and their crests ended where a bare head did. The horseman is tall as he is.
    E.TALL = 1.15; const size = E.size = key => WHO[key].mount ? 1 : E.TALL;
    const pack = (key, P, N, T, tri, extra) => ({ positions: P.flat().map(x => x * S * size(key)), normals: N.flat(), uvs: T.flat(), indices: tri.flat(), ...extra });
    const soft = (P, tri) => {
        const N = P.map(() => [0, 0, 0]);
        for (const t of tri) {
            const [a, b, c] = t.map(i => P[i]), n = F.cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
            for (const i of t) for (let m = 0; m < 3; m++) N[i][m] += n[m];
        }
        return N.map(F.norm);
    };
    const disc = (o, n, rows, flip) => {
        const X = [];
        for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = o + j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1; X.push(...(flip ? [[a, d, b], [b, d, e]] : [[a, b, d], [b, e, d]])); }
        return X;
    };
    // The heads are a little smaller than on the cards: at their full size a marching army is all
    // faces. They shrink towards the neck, so nothing gapes at the collar.
    // One size for all, measured from ear to ear: skull and face are the same under every hat. (They went by what
    // is worn on them, helmet, cloth or cap, and the Greek's face was 7.6 % wider than the Egyptian's, whose
    // width asp67 chose for everyone.) DEEP: from nose to nape a tenth less than it is wide; the heads were made
    // narrower once and kept their depth (asp67, 30 December 2026).
    // TILT: a chin set back so far would leave the beard in the scarf, so it leans forward from the mouth
    // down; a small tuft, which has less to lie on, farther.
    E.HEAD = .727; E.DEEP = .9; E.TILT = .28; E.TUFT = .42;
    const BEARD = /^(beard|jaw|chin|braid|tassel)/;
    // Where the flame of a worker's lantern burns, on his body: the lantern itself is part of the figure.
    E.lantern = key => { const p = CardWear.LAMP, d = F.MAN.shift(p, WHO[key]), k = S * E.size(key); return [(p[0] + d[0]) * k, CardWear.FLAME * k, (p[2] + d[2]) * k]; };
    // q: how fine. 1 close up, .5 at playing height, .34 on the whole map.
    // An archer with beard and scarf: the scarf goes round with his head when he turns his side to the target,
    // or the beard would sink into the wide side of it.
    // (And what grows beside the ears stays on the skull; only the beard below goes with the jaw.)
    const scarfed = key => /^bow/.test(WHO[key].held) && !!(WHO[key].scarf || WHO[key].mantle) && full(key);
    const figure = (key, q) => once(key + q, () => {
        const P = [], N = [], T = [], X = [], names = [];
        const wear = WHO[key], [sy, sz] = F.seatOf(wear), neck = [0, (wear.scarf ? 166 : 156) + sy, sz], k = [E.HEAD, E.HEAD, E.HEAD * E.DEEP], down = wear.mount ? F.RIDER.neck - 168 : 0;
        const lean = g => { if (!BEARD.test(g.name)) return g; const low = p => neck[1] + 16 - p[1], tilt = g.name.startsWith('chin') ? E.TUFT : E.TILT; return { P: g.P.map(p => [p[0], p[1], p[2] + tilt * Math.max(0, low(p))]), NN: g.NN.map((n, i) => low(g.P[i]) > 0 ? [n[0], n[1] + tilt * n[2], n[2]] : n) }; };
        const fit = f => { const g = F.HEADED.includes(f.bone) ? lean(f) : f; return F.HEADED.includes(f.bone) ? { P: g.P.map(p => p.map((x, i) => neck[i] + (x - neck[i]) * k[i] + (i === 1 ? down : 0))), NN: g.NN.map(n => F.norm(n.map((x, i) => x / k[i]))) } : !wear.mount ? F.MAN.trim(g, wear) : !g.bones && /^(body|arm)/.test(g.bone) ? F.RIDER.trim(g.P, g.NN, g.bone, F.seatOf(wear)) : g; };
        for (const g of F.build(q, key)) { if (/^(calm\d|fight)$/.test(g.bone)) continue; const o = P.length, s = fit(g);     // one face; which, the shader says (E.face)
            const neckwear = scarfed(key) && g.bone === 'body' && /^(scarf|mantle|collar|fur|clasp|yoke|pelt)/.test(g.name);
            P.push(...s.P); N.push(...s.NN); T.push(...g.T.map(t => onSheet(key, g.chart || g.name, t))); for (const t of g.I) X.push(t.map(i => i + o)); for (let i = 0; i < g.P.length; i++) names.push(g.bones ? g.bones[i] : g.bone === 'jaw' && g.P[i][1] > 187 && Math.abs(g.P[i][0]) > 1.1 * g.P[i][2] ? 'head' : neckwear ? 'scarf' : g.bone === 'calm' ? 'head' : F.MAN.boneOf(g, i, wear.mount ? [sy, sz] : [0, 0])); }
        return pack(key, P, N, T, X, { names });
    });
    // The cape, with the gilt ring round the badge lying on the cloth and bending with it.
    // where the rider sits, or nothing for a man on foot
    const seat = key => F.seatOf(WHO[key]), drape = key => WHO[key].mount ? seat(key).map((x, i) => x + F.RIDER.cape[i]) : [0, F.MAN.cape], lift = (key, P) => { const [y, z] = drape(key); return P.map(p => [p[0], p[1] + y, p[2] + z]); }, wideOf = key => WHO[key].mount ? 1 : F.MAN.wide;
    const cape = (key, q) => once(key + 'cape' + q, () => {
        const c = F.cape(q, wideOf(key)), P = [...c.P], T = c.T.map(t => onSheet(key, WHO[key].cape, t)), H = [...c.H], n = q > .8 ? 18 : 10, o = P.length;
        for (let j = 0; j < 3; j++) for (let i = 0; i <= n; i++) {
            const a = i / n * 2 * PI, b = F.capeBadge(WHO[key]), r = b.r + [-1.2, 1.6, 4.4][j], s = F.capeSurface(b.x + r * Math.sin(a), b.y + r * Math.cos(a), wideOf(key));
            P.push([s.p[0], s.p[1], s.p[2] - [1.4, 3.2, .4][j]]); H.push(s.c); T.push(onSheet(key, 'gold', [.05 + .9 * Math.abs(i / n * 2 % 2 - 1), [.75, .02, .4][j]]));
        }
        const X = [...c.I, ...disc(o, n, 2, true)];
        return pack(key, lift(key, P), soft(P, X), T, X, { hang: H });
    });
    // The badge: a disc on the breast, and a round piece of the cloth on the cape, or a second disc
    // on the back of one who has none.
    const field = (key, where) => once(key + where, () => {
        const P = [], H = [], wear = WHO[key], cloth = where === 'cape', behind = where !== 'chest', b = where === 'back' && F.backBadge(wear), on = F.capeBadge(wear);
        const R = cloth ? on.r : b ? b.r : F.BADGE_R, y0 = F.chestOf(wear), n = 20, rows = cloth ? 3 : b ? 2 : 1;
        for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
            const a = i / n * 2 * PI, r = R * j / rows, x = r * Math.sin(a), y = r * Math.cos(a);
            if (cloth) { const s = F.capeSurface(on.x + x, on.y + y, wideOf(key)); P.push([s.p[0], s.p[1], s.p[2] - 1.3]); H.push(s.c); }
            else P.push(b ? b.at(x, y, 1.2) : [x, y0 + y, F.badgeZ(wear, y) + 1.5 * (1 - (r / R) ** 2)]);
        }
        const X = disc(0, n, rows, behind);
        const come = F.MAN.shift(b ? F.MAN.back(wear) : [0, y0, F.badgeZ(wear, 0)], wear);
        const Q = cloth ? lift(key, P) : !wear.mount ? P.map(p => p.map((x, i) => x + come[i])) : F.RIDER.trim(P.map(p => [p[0], p[1] + seat(key)[0], p[2] + seat(key)[1]]), null, 'body', seat(key)).P;
        return pack(key, Q, soft(P, X), P.map(() => [0, 0]), X, cloth ? { hang: H } : {});
    });
    // The parrot of the Maya scout, on the same sheet and in the same draw as he (figureparrot.js).
    const parrot = (key, q) => once(key + 'parrot' + q, () => {
        const P = [], N = [], T = [], X = [], names = [];
        for (const g of CardParrot.seated(q)) { const o = P.length; P.push(...g.P); N.push(...g.NN); T.push(...g.T.map(t => onSheet(key, g.chart, t))); X.push(...g.I.map(t => t.map(i => i + o))); names.push(...g.bones); }
        return pack(key, P, N, T, X, { names });
    });
    E.parrotPose = (key, lift, t, phase) => CardParrot.pose(lift, t, phase, S * size(key));
    EngineMesh.cardFigure = figure; EngineMesh.cardCape = cape; EngineMesh.cardField = field; EngineMesh.cardParrot = parrot;

    // ---- the parts list, as units.js makes one for every other unit --------------------------
    const flat = () => M3D.identity();
    E.parts = (key, blob) => {
        const part = (kind, args, o) => ({ kind, args: [key, ...args], m: flat(), team: true, bone: 'body', blend: false, accent: null, key: kind + key + args, tex: 'figure:' + peopleOf(key), figure: key, ...o });
        const wear = WHO[key], up = drape(key)[0], k = S * size(key), hangs = { cloth: { y: (F.CAPE.y + up) * k } }, wide = r => 2 * r * k * 1.02, badge = (where, x, y, r, o) => part('cardField', [where], { tex: 'cloth', badgePaint: { x: x * k, y: (y + up) * k, width: wide(r) }, ...o });
        const back = F.backBadge(wear);
        return [blob, part('cardFigure', [1], { vertexBones: figure(key, 1).names, bone: null }), ...(wear.cape ? [part('cardCape', [1], hangs)] : []), ...(wear.parrot ? [part('cardParrot', [1], { vertexBones: parrot(key, 1).names, bone: null })] : []),
            badge('chest', 0, F.chestOf(wear) + (wear.mount ? 3 : 0), F.BADGE_R), wear.cape ? badge('cape', F.capeBadge(wear).x, F.capeBadge(wear).y, F.capeBadge(wear).r, hangs) : badge('back', back.x + (wear.mount ? 0 : F.MAN.shift(F.MAN.back(wear), wear)[0]), back.y, back.r)];
    };
    // The painting carries the detail, not the shape: from this view height on, half the triangles
    // look the same (compared at 9 and 14 on a screen 1440 pixels tall). On Low, sooner still.
    E.midFrom = quality => quality === 'low' ? 4 : 12;
    E.coarser = (p, far) => {
        const q = far ? .34 : .5, key = p.args[0];
        return p.kind === 'cardFigure' ? { ...p, args: [key, q], vertexBones: figure(key, q).names, key: p.key + q } : p.kind === 'cardParrot' ? { ...p, args: [key, q], vertexBones: parrot(key, q).names, key: p.key + q } : p.kind === 'cardCape' ? { ...p, args: [key, q], key: p.key + q } : p;
    };

    // ---- how they walk ------------------------------------------------------------------------
    // The game's 1x covers six units of ground a second, its 2x twelve: six of their own heights.
    // They take about four steps a second at 1x and five at 2x. The first figures kept to not quite
    // four there: one foot was always down, sliding, and an army at 2x looked as if it walked on the
    // moon (asp67, 28 December 2026).
    E.stride = v => mix(Math.max(.95, 2 * v / (3.1 + .18 * v)), Math.max(cl(1.4 + .267 * v, 2.8, 5.4), v / 3.1), sm(6, 9, v));
    // A boot that is down stands on its spot: it goes back under him exactly as fast as he goes forward.
    // So it stays down only as long as legs this short reach, and the rest of the step it is in the air: a
    // slow man always has a boot down, at 1x he goes in small quick hops, at 2x he runs. Until build 1569
    // the boots went round and round close to the ground: walking they slid all of the way, running half
    // of it (asp67, 30 December 2026).
    // q: his beat; v: the ground he covers in a second; gait: 0 a walk, 1 a jog, 2 a run, the heel higher up
    // behind each time. [along, up, tip of the toes], in the card's pixels.
    const REACH = 36, STAY = .60, OVER = 22;      // so far before and behind him a boot stands; for so much of a stride at most; and so far beyond it swings
    E.down = v => Math.min(STAY, 2 * REACH * PX / E.stride(v));
    const tread = (q, v, gait) => {
        const long = E.stride(v) / PX, d = E.down(v), p = q / (2 * PI) - .25 + d / 2, a = p - Math.floor(p), half = d * long / 2, off = .34 + .16 * Math.min(1, gait);
        if (a < d) return [half * (1 - 2 * a / d), 0, -.10 * (1 - sm(0, .3, a / d)) + off * sm(.5, 1, a / d)];
        // In the air it gives up its speed at once, waits a little behind him, where it is highest, and takes the speed on
        // again just before it comes down, which it does briskly: skimming in, it would slide after all.
        const u = (a - d) / (1 - d), high = 1 - (u < .34 ? 1 - u / .34 : (u - .34) / .66) ** 2, way = long * (1 - d), k = Math.min(.30, OVER / (way * .148)), ease = x => x < 1 ? way * k * x * (1 - x) ** 2 : 0;
        return [half * (2 * sm(.16, 1, u) - 1) - ease(u / k) + ease((1 - u) / k), high * (mix(12, 19, sm(1.5, 6, v)) + 5 * Math.max(0, gait - 1)), mix(off + (.16 * sm(1.5, 6, v) + .20 * gait) * Math.sin(PI * Math.min(1, u / .5)), -.10, sm(.30, .95, u))];
    };
    const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
    const PX = S * E.TALL;
    const FOOT = F.MAN, GRIP = [F.PIL[0], 105, F.PIL[1]];
    // An arm goes from the shoulder to the place its hand is to be at, the elbow on the side of `pole`; the nearer
    // the hand, the more it is bent. If the place is out of reach, the arm gets a little longer and the
    // shoulder comes along. Neither sleeve nor hand twists: each turns the shortest way.
    const turnTo = (m3, a, b) => { const v = F.cross(a, b), c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], k = 1 / Math.max(.05, 1 + c), [x, y, z] = v, m = m3.translation(0, 0, 0);
        m[0] = c + x * x * k; m[1] = x * y * k + z; m[2] = x * z * k - y; m[4] = x * y * k - z; m[5] = c + y * y * k; m[6] = y * z * k + x; m[8] = x * z * k + y; m[9] = y * z * k - x; m[10] = c + z * z * k; return m; };
    const limb = (m3, side, to, pole, { shoulder, hand, elbow: a }, roll = [0, 0, 0], slack = 1) => {      // roll: how far the shoulder itself comes round; slack: so much more arm than it takes, and the elbow stays bent
        const s = [shoulder[0] * side, shoulder[1], shoulder[2]], rest = [hand[0] * side - s[0], hand[1] - s[1], hand[2] - s[2]], n = F.norm(rest), L = Math.hypot(...rest), b = L - a, root = s.map((x, i) => x + roll[i]), all = to.map((x, i) => x - root[i]), D = Math.max(Math.abs(a - b) + 4, Math.hypot(...all)), dir = F.norm(all), e = cl(D / L * slack, 1, 1.3), A = a * e, B = b * e;
        const ca = D >= A + B ? 1 : cl((A * A + D * D - B * B) / (2 * A * D), -1, 1), sa = Math.sqrt(1 - ca * ca), q = pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2], h = F.norm(pole.map((x, i) => x - q * dir[i])), u = dir.map((x, i) => x * ca + h[i] * sa);
        const from = D >= A + B ? to.map((x, i) => x - dir[i] * L * e) : root, E_ = from.map((x, i) => x + u[i] * A), f = F.norm(to.map((x, i) => x - E_[i]));
        const put = (m, pivot, at) => { for (let r = 0; r < 3; r++) m[12 + r] = (at[r] - (m[r] * pivot[0] + m[4 + r] * pivot[1] + m[8 + r] * pivot[2])) * S; return m; };
        const up = turnTo(m3, n, u), fore = m3.multiply(turnTo(m3, u, f), up); if (e > 1) for (const [m, w] of [[up, u], [fore, f]]) for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[4 * c + r] += (e - 1) * n[c] * w[r];
        return [put(up, s, from), put(fore, s.map((x, i) => x + n[i] * a), E_)];
    };
    E.TIPUP = 1.28;        // a weapon at rest: 90 degrees (1.57) is straight ahead, less is tip up
    const REST = .95;      // how much of his reach a hanging or lifted arm takes: the elbow is lightly bent
    // o: as EngineUnits.pose has them. cape: how the cloth hangs, as units.js made it.
    // The shot, about the line from him to his target: how far he turns his side to it, how far to the right of it
    // the arrow lies, how far out the bow hand is and how high, how far the string comes back.
    // The bow arm is stretched out as high as the shoulder and the other hand comes to the cheek: with the
    // slim arms of build 1534 the bow stood before his belly (asp67, 29 December 2026, with two photographs).
    E.SHOT = { turn: 1.7, palm: 12, cant: .10, off: 57, far: 99, y: 174, pull: 95 };
    // The samurai has both hands at the hilt, as the old model had (asp67, 29 December 2026: "his katana and two
    // handed swing and charge back"). Where the hilt is before him, how far the blade leans forward from the
    // upright, and how far to his right: at rest low before the belly; in a fight a little higher; charging,
    // upright before the shoulder; drawn back, over the shoulder and past the horn of his helmet; struck home.
    E.KATANA = { rest: [-6, 125, 91, .52, .05], fight: [-8, 130, 94, .50, .10], charge: [-24, 150, 88, -.02, .24], up: [-41, 192, 82, -.42, .62], down: [2, 122, 104, 1.60, -.14], grip: [-9, -37], slack: 1.05 };
    const CLUBS = { sword: 0, khopesh: 0, throwaxe: 0, club: 1, macuahuitl: 1, axe: 1, waraxe: 1, hammer: 1 };          // how heavy it swings
    const full = key => once(key + 'full', () => F.build(.34, key).some(g => g.bone === 'jaw'));      // who has a beard that closes over his mouth
    E.JAW = 12 * PI / 180; E.OUT = [.06, .15]; E.EDGE = 18; E.FAN = [.8, .5]; E.AIM = 0; E.LEAN = 14; E.LATE = .45; E.NOD = .028;      // OUT: calm, it lies on his scarf; under a soft cap the head sits lower in it. EDGE: so far over the hinge the beard's upper edge stays where it is. In a fight the beard goes down and out over the scarf, not into it (FAN: under a helmet, and for all others and braids over fur); farther where he turns his shoulder to the enemy
    // Who stands about looks to a side now and then: a quick turn of the head, a moment there, and back. Every
    // 11 to 17 seconds, each at his own time. In between he holds his head still.
    E.glance = (t, ph) => {
        const own = Math.abs(Math.sin(ph * 12.9)), a = t / (11 + 6 * own) + own * 7, n = Math.floor(a), s = a - n;
        return sm(0, .035, s) * (1 - sm(.13, .175, s)) * (Math.sin(n * 2.4 + ph * 5) > 0 ? 1 : -1);
    };
    const onFoot = (key, m3, t, ph, o, cape) => {
        const wear = WHO[key], MADE = wear.mount ? F.RIDER : FOOT, { shoulder: SHOULDER, hand: HAND, neck: NECK } = MADE, held = wear.held, bow = held.startsWith('bow'), shoots = bow || held === 'crossbow', prays = held.startsWith('staff'), works = o.anim === 'harvest', reaps = o.anim === 'farm' && held === 'axe';
        const m = {}, w = wear.mount ? 0 : o.stepWeight ?? 0, gait = cl(o.gait ?? 0, 0, 2), g = gait / 2, jog = Math.min(1, gait), c = cl(o.charge || 0) * (wear.mount ? 1 : w), A = o.ready ?? (o.strike != null ? 1 : 0), st = o.strike != null ? ((o.strike % 1) + 1) % 1 : A > .01 ? .42 : null, b = o.beat ?? ((o.stride || 0) * 1.7 + ph);
        // One foot at its beat [along, up, tip of the toes], and how high it all carries him, late or not.
        const v = Math.max(.5, o.going ?? 6), hops = sm(.5, .3, E.down(v)), foot = q => tread(q, v, gait).map(x => x * w);      // hops: how much of the time neither boot is down
        // Walking he is highest over the boot he stands on, hopping and running between two steps.
        const rise = late => { const up = Math.cos(2 * b - late); return w * mix(2.6 * (1 - up), (5.4 + 1.8 * gait) * (1 + up), hops) / 2; };
        if (o.far) { if (held === 'axe') m.sickle = m.sheaf = m3.scaling(0, 0, 0); return { mats: m, bob: rise(0) * S, pitch: 0 }; }      // on the whole map he has no limbs
        const at = (x, y, z) => m3.translation(x * S, y * S, z * S), about = (R, x, y, z) => m3.rotateAround(R, x * S, y * S, z * S), X = m3.multiply;
        const hits = st != null && !shoots && !prays, aims = st != null && shoots;      // A: how far his guard is up
        // a blow: he draws back, throws his whole weight behind it and rocks back
        // At work the tool goes up, waits a breath and comes down as the chips fly (EngineUnits.WORK).
        const time = o.work ?? t / EngineUnits.WORK.pace + ph / (2 * PI), raised = works ? EngineUnits.workLift(time) : 0, [cut, over] = reaps ? EngineUnits.reap(time) : [0, 0];
        const draw = works ? raised : !hits ? 0 : A * sm(.42, .84, st) * (1 - sm(.90, .985, st)), hit = works ? 1 - raised : !hits ? 0 : A * (st > .5 ? sm(.90, .99, st) : 1 - sm(.05, .40, st)), breath = Math.sin(t * 1.9 + ph) * (1 - w);
        // a shot: loosed as the clock starts anew, then the next arrow, and the string comes back
        const pull = !aims ? 0 : st < .03 ? 1 - st / .03 : sm(.46, .86, st), fetch = !aims ? 0 : sm(.08, .24, st) * (1 - sm(.32, .46, st)), kick = aims && st < .10 ? A * (1 - st / .10) : 0;
        // The arms go with the feet, each forward with the foot of the other side: on the same beat, but round,
        // not as short as a boot is down. From side to side he hardly moves: leaning over the
        // foot he stands on, on legs as short as these, was the waddle of a dwarf (asp67, build 1533).
        const fR = foot(b), fL = foot(b + PI), sway = Math.sin(b), arms = w > 0 ? -Math.cos(b) : 0, turn = bow ? E.SHOT.turn : 1.2, side = aims ? -turn * A : 0, roll = .006 * w * sway, yaw = reaps ? mix(-.30, .26, cut) : mix(.028, .050, jog) * w * arms + draw * .20 - hit * .16 + side, lean = reaps ? .56 + .05 * cut - .06 * over : w * mix(.03, .17, g) + c * .12 + hit * .20 - draw * .10 - kick * .05 + (o.sit || 0);
        // The trunk rides on one shallow wave a step. At a walk the head, heavy and on no neck, makes good
        // some of it. At a run it goes up and down with the trunk, a moment later, and nods as he lands:
        // the old models' heads were fast to the trunk. Held still over a running body it was
        // a chicken's (asp67, 29 December 2026).
        // A quick turn is a hop on the spot, and the eyes are there before the body is.
        const hop = 7 * (o.hop || 0), ahead = cl(o.turn || 0, -1, 1) * .5;
        const bob = (rise(0) + hit * 2 + hop) * S, sq = 1 + .010 * breath - .007 * w * Math.cos(2 * b) * (1 - 2 * hops);
        const body = m.body = X(at(0, 0, hit * 10 - draw * 6 - kick * 3), X(about(X(m3.rotationY(yaw), X(m3.rotationZ(roll), m3.rotationX(lean))), 0, 42, 0), about(m3.scaling(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)), 0, 42, 0)));
        // a place beside him, as his leaning body has it
        const into = p => { const b = body, d = p.map((x, i) => x - b[12 + i] / S); return [0, 1, 2].map(i => b[4 * i] * d[0] + b[4 * i + 1] * d[1] + b[4 * i + 2] * d[2]); };
        // Everybody carries his head in his own way. In a fight he has eyes for his enemy and nothing else, and
        // his head goes with the blow; on the march he looks where he goes, at work at his work. Only who
        // stands about looks round.
        const look = (1 - A) * (1 - c), idle = look * (1 - cl(o.stepWeight ?? 0)) * (1 - cl(o.mood || 0)) * (works || reaps ? 0 : 1);
        const with_ = -mix(mix(.62, .25, hops), 0, jog) * rise(.7) + jog * (rise(E.LATE) - rise(0)), nod = w * jog * E.NOD * Math.cos(2 * b - 2.5) + A * (hits ? .08 * hit - .05 * draw : 0);
        m.head = X(body, X(at(-Math.sin(turn) * E.LEAN * A * (aims ? 1 : 0), with_, 0), about(X(m3.rotationY(ahead - yaw * mix(.85, 1, A) + look * .06 * Math.sin(ph * 5.1) + idle * .30 * E.glance(t, ph)), X(m3.rotationZ(-roll * .70 + idle * .014 * Math.sin(t * .95 + ph) + look * .03 * Math.sin(ph * 3.7)), m3.rotationX(nod + look * .035 * Math.sin(ph * 7.9) - lean * (wear.mount ? .85 : reaps ? .62 : .66)))), 0, NECK, 0)));
        if (scarfed(key)) m.scarf = X(body, X(at(-Math.sin(turn) * E.LEAN * A * (aims ? 1 : 0), 0, 0), m3.rotationY(aims ? -side * .92 : 0)));
        // As he grows grim he opens his mouth, and the beard goes down with his jaw.
        if (full(key)) { const k = E.HEAD, ny = wear.scarf ? 166 : 156; grim = cl(o.mood || 0), drop = m3.rotationX(E.JAW * grim), out = wear.scarf ? E.OUT[wear.soft ? 1 : 0] * (1 - grim) : 0; for (let i = 0; i < 12; i += 4) drop[i + 2] -= (out + (E.FAN[wear.helmet && !wear.helmet.soft && (scarfed(key) || !wear.beard?.braids) ? 0 : 1] + E.AIM * Math.abs(side)) * grim) * drop[i + 1]; drop[14] += out * E.EDGE * S; m.jaw = X(m.head, about(drop, 0, ny + (185 - ny) * k + (wear.mount ? F.RIDER.neck - 168 : 0), -20 * k * E.DEEP)); }
        if (!wear.mount) for (const [k, s, [z, y, tip]] of [['footR', -1, fR], ['footL', 1, fL]]) {
            // He rolls over toe and heel.
            m[k] = X(at(0, y - bob / S + hop, z - s * 9 * (reaps ? 1.3 : aims ? 0 : A)), about(m3.rotationX(tip), F.MAN.foot * s, 9, tip > 0 ? 36 : -36));
            // The hip does not turn far without the feet: to shoot he steps round with it, the foot at the bow first,
            // and stands sideways to the target, that foot a little open to it (asp67, 29 December 2026).
            if (aims) { const go = (1 - w) * (s > 0 ? sm(0, .6, A) : sm(.4, 1, A)), a = -turn * go, f = F.MAN.foot * s, wide = f * (1 + .12 * go);
                m[k] = X(X(at(wide * Math.cos(a) - f, 7 * Math.sin(PI * go), -wide * Math.sin(a)), about(m3.rotationY(a * (s > 0 ? .68 : .92)), f, 0, 0)), m[k]); }
        }
        // What stands upright through his hand, brought to where the hand is and turned there.
        const swing = mix(.08, .17, jog) * w * arms + .02 * breath, on = (m, s = -1) => [0, 1, 2].map(i => mix([SHOULDER[0] * s, SHOULDER[1], SHOULDER[2]][i], m[i] * s * HAND[0] + m[4 + i] * HAND[1] + m[8 + i] * HAND[2] + m[12 + i] / S, REST));
        const arm_ = (s, to, pole = [.5 * s, -.6, -.8], roll, slack) => { const [up, fore] = limb(m3, s, to, pole, MADE, roll, slack), n = s > 0 ? 'L' : 'R'; m['arm' + n] = X(body, up); m['fore' + n] = X(body, fore); };
        const turnArm = (s, a, out) => about(X(m3.rotationZ(out), m3.rotationX(a)), SHOULDER[0] * s, SHOULDER[1], SHOULDER[2]);
        const freeArm = guard => -(.20 - (.16 + .22 * g) * w * arms * 1.6 + guard * .75 + .02 * breath);      // the left one, with nothing in its hand
        const hold = (to, R, slide = 0, s = 1) => X(at(...to), X(R, at(-GRIP[0] * s, -GRIP[1] - slide, -GRIP[2])));
        // the line of a shot, past his chest: how far before him, how far along it, how high
        const along = (off, far, y) => [far * Math.sin(turn) - off * Math.cos(turn), y, far * Math.cos(turn) + off * Math.sin(turn)];
        const lvl = shoots || prays ? 0 : works ? 1 : Math.max(A, sm(.15, .8, c)), calm = 1 - A;
        if (held === 'pilum' || held === 'lance') {                              // carried upright, its point a little outwards, clear of the crest; levelled in a charge and for the thrust
            const arm = turnArm(-1, -mix((wear.mount ? 1.02 : .74) + swing, .55 - draw * .95 + hit * .75 + .06 * arms * calm, lvl), -.10 * lvl), h = on(arm);
            arm_(-1, on(arm));
            m.pilum = X(body, hold([h[0] - (1 - lvl) * 3, h[1], h[2] + (1 - lvl) * 14], X(m3.rotationY(lvl * -.03), X(m3.rotationZ(wear.mount ? 0 : .08 * (1 - lvl)), m3.rotationX(mix(.05 - swing * .5 - lean, 1.50 - lean * .8 - hit * .10, lvl)))), mix(wear.mount ? -18 : 0, 34, lvl)));
        } else if (prays) {                                                       // his staff walks along upright; healing, or cursing, he lifts it and the other hand
            const bless = o.anim === 'channel' ? 1 : 0, s = Math.sin(t * 2 + ph), arm = turnArm(-1, -mix(.62 + swing * .6, 1.32 + .07 * s, bless), mix(0, -.12, bless)), h = on(arm);
            arm_(-1, on(arm));
            m.pilum = X(body, hold([h[0] - 2, h[1], h[2] + 10], X(m3.rotationZ(.06), m3.rotationX(mix(.04 - swing * .5 - lean, .10 + .04 * s, bless))), mix(-6, 4, bless)));
            arm_(1, on(turnArm(1, -mix(.20 - (.16 + .22 * g) * w * arms * 1.4, 1.55 - .08 * s, bless), mix(.02, .22, bless)), 1));
        } else if (held === 'sling') {                                            // hangs open from the hand; whirls beside the head and lets go with the damage
            const [a, p] = st != null ? EngineUnits.slingAngles(st) : [0, 0], arm = turnArm(-1, mix(-(.30 + swing * 1.8), a * .95, A), mix(.03, -.10, A));
            arm_(-1, on(arm));
            m.held = X(body, hold(on(arm), X(m3.rotationZ(mix(.10, 0, A)), m3.rotationX(PI + mix(.25 * swing * 4 + .06 * breath - lean, p + (a > -1.3 ? 0 : .15), A)))));
        } else if (reaps) {
            // Bent over the crop, a stance wide: the sickle goes out to his right, over the ears, and comes
            // through low to the left, where the other hand has hold of the straw and gathers it up.
            const b = m.body, back = m3.translation(0, 0, 0), flat = m3.translation(0, 0, 0);
            for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { back[4 * j + i] = b[4 * i + j]; flat[4 * j + i] = i === (j + 1) % 3 ? 1 : 0; }      // back: out of his lean; flat: the sickle laid down, its handle forward, open to the left
            const right = into([mix(-84, 2, cut), 76 + 20 * over, mix(58, 86, cut) + 8 * over]), left = into([mix(50, 56, cut), mix(80, 94, cut), mix(86, 74, cut)]);
            arm_(-1, right); arm_(1, left);
            m.sickle = X(body, hold(right, X(back, X(m3.rotationY(mix(-.95, .75, cut)), X(m3.rotationX(.26 - .3 * over), flat)))));
            m.sheaf = X(body, hold(left, X(back, X(m3.rotationZ(-.32 - .25 * cut), m3.rotationX(.45 - .25 * cut))), 0, -1));
        } else if (held === 'katana') {
            const K = E.KATANA, at_ = [0, 1, 2, 3, 4].map(i => { const g = mix(K.rest[i], K.fight[i], A); return g + (K.up[i] - g) * draw + (K.down[i] - g) * hit + (K.charge[i] - g) * c * calm; });
            const lie = hold([at_[0] - 3 * w * arms, at_[1] + breath + 2 * w * Math.cos(2 * b - 1), at_[2]], X(m3.rotationZ(at_[4]), m3.rotationX(at_[3] - lean * .6 * calm))); m.held = X(body, lie);
            const p = y => [0, 1, 2].map(i => lie[i] * GRIP[0] + lie[4 + i] * (GRIP[1] + y) + lie[8 + i] * GRIP[2] + lie[12 + i] / S);
            arm_(-1, p(K.grip[0]), [-.9, -.7, -.3], [6, 3 * draw, 14 - 5 * draw], K.slack); arm_(1, p(K.grip[1]), [.9, -.7, -.3], [-10, 4 * draw, 16 + 3 * draw], K.slack);      // the shoulders come forward for it
        } else if (held in CLUBS) {
            // The arm hangs, as the other one does, and the wrist alone turns the tip ahead and a little up: a tip
            // that hangs too is dragged through the grass by a man with legs this short, and a hand held up before
            // him at the belt is a pose nobody keeps for long (asp67, 29 December 2026, both). In a charge it goes
            // up, over the shoulder, and comes down.
            const heavy = CLUBS[held], up = 1.55 - .10 * A + draw * (.95 + .15 * heavy) - hit * .80 + .06 * arms * calm, arm = turnArm(-1, -mix(.16 + swing * 1.6, up, lvl), mix(.02, -.16, lvl));
            const h = on(arm); arm_(-1, h);
            m.held = X(body, hold(h, X(m3.rotationZ(mix(.12, -.10, lvl)), m3.rotationX(mix(E.TIPUP - lean + swing * .5, .55 - draw * .95 + hit * 1.35, lvl)))));
        } else if (bow) {
            // At rest the bow stands in the left hand beside him, turned in, so that the string is on the
            // inner side of the arm and not in it. To shoot he turns his side to the
            // target, pushes the bow out along his chest, and the other hand takes the string back.
            const out = along(E.SHOT.off, E.SHOT.far, E.SHOT.y).map((x, i) => mix([72, 109 + 1.5 * breath, 45 - mix(5, 11, jog) * w * arms][i], x, A));
            const palm = along(E.SHOT.palm, 0, 0);      // behind the grip, not round it: so the string runs past his wrist
            arm_(1, out.map((x, i) => x - palm[i] * A), [mix(.5, .1, A), -.8, mix(-.8, 0, A)]);
            const stand = hold(out, X(m3.rotationY(mix(2.3, turn, A)), X(m3.rotationZ(mix(-.06 - roll * .5, E.SHOT.cant, A)), m3.rotationX(mix(-lean * .8 + .04, 0, A)))), 0, -1); m.bow = X(body, stand);
            const nock = [stand[8], stand[9], stand[10]], rest = [0, 1, 2].map(i => stand[i] * -GRIP[0] + stand[4 + i] * GRIP[1] + stand[8 + i] * (GRIP[2] - F.BRACE) + stand[12 + i] / S), back = E.SHOT.pull * pull * A, N = rest.map((x, i) => x - nock[i] * back);
            m.nock = X(body, X(at(-nock[0] * back, -nock[1] * back, -nock[2] * back), stand));
            m.arrow = aims && st > .46 && A > .6 ? m.nock : m3.scaling(0, 0, 0);
            // to the string, or over the shoulder to the quiver
            const hang = turnArm(-1, -.18 - swing * 2.4 - .5 * g * w * (.4 + .6 * arms), .03);
            arm_(-1, N.map((x, i) => mix(mix(x, [-56, 178, -15][i], fetch), on(hang)[i], aims ? calm : 1)), [mix(-.5, -1, A), mix(-.6, .1, A), mix(-.8, -.5, A)], [-4 * pull * A, 4 * pull * A, 20 * pull * A]);      // drawing, the shoulder comes round and the elbow goes back
        } else if (held === 'crossbow') {
            // Carried as the old model did: in the right hand, the arm hanging, the nose straight ahead and a little up,
            // the other arm free to swing. (In both hands, across the belly or low and slanting, it looked odd:
            // asp67, 29 December 2026.) To shoot he takes it in both and it comes up level; to span it the nose goes down.
            const load = !aims ? 0 : A * sm(.10, .24, st) * (1 - sm(.62, .80, st)), haul = !aims ? 0 : sm(.30, .56, st) * load, grip = along(mix(48, 56, load), mix(40, 22, load) - 5 * kick, mix(152, 112, load)).map((x, i) => mix([-71, 107 + breath, 24 + 9 * w * arms][i], x, A));
            const lie = hold(grip, X(m3.rotationY(mix(-.10, turn, A)), m3.rotationX(mix(-.16 - lean + swing * .3, .85 * load - .05 * kick, A)))); m.held = X(body, lie);
            const p = (y, z) => [0, 1, 2].map(i => lie[i] * GRIP[0] + lie[4 + i] * (GRIP[1] + y) + lie[8 + i] * (GRIP[2] + z) + lie[12 + i] / S), shot = aims && st < .56 ? A * (1 - (st < .30 ? 0 : haul)) : 0;
            m.nock = X(m.held, at(0, 0, 34 * shot)); m.arrow = !aims || st > .60 || st < .02 ? m.held : m3.scaling(0, 0, 0);
            const back = p(-13, -14), string = p(11, mix(30, -8, haul)), grab = sm(.3, .7, load);
            arm_(-1, back.map((x, i) => mix(p(-13, -22)[i], mix(x, string[i], grab), A)), [-.8, -.6, -.5]);
            arm_(1, p(-14, 24).map((x, i) => mix(on(turnArm(1, freeArm(0), .02), 1)[i], x, A)), [mix(.5, .6, A), mix(-.6, -1, A), mix(-.8, 0, A)]);
        }
        // The tools he has not in hand are there all the same, shrunk away in it.
        if (held === 'axe') { const none = m3.scaling(0, 0, 0), at0 = p => X(at(...p), none); if (reaps) m.held = X(body, at0(on(turnArm(-1, -1, 0)))); else { m.sickle = X(m.foreR, at0([-HAND[0], HAND[1], HAND[2]])); m.sheaf = X(body, at0([HAND[0], HAND[1], HAND[2]])); } }
        const guard = lvl * .8;
        // Who throws his axe has none in that hand till he has fetched the next; one more hangs from the other.
        if (held === 'throwaxe') {
            const arm = turnArm(1, -(.16 - (.16 + .22 * g) * w * arms * 1.6 + guard * .69 + .02 * breath), mix(.02, .10, guard)), h = on(arm, 1);
            m.sheaf = X(body, hold(h, X(m3.rotationZ(-.16), m3.rotationX(mix(E.TIPUP - lean, 1.1, guard) - swing * .5)), 0, -1));
            if (hits && A > .5 && st < .40) m.held = X(m.held, m3.scaling(0, 0, 0)); }
        if (reaps) { /* both hands are at it, above */ }
        else if (wear.shield) {                               // the shield arm
            const h = on(turnArm(1, -(.72 - .05 * w * arms + guard * .16 + .02 * breath), 0), 1); arm_(1, h, [1, -.6, -.5]);      // the shield before his hand
            m.shield = X(body, X(at(h[0] - 70 - guard * 5, h[1] - 104, h[2] - 24), about(X(m3.rotationY(-guard * .30), m3.rotationX(-lean * .6 + .025 * w * arms)), 78 + F.MAN.shield[0], 100, 60 + F.MAN.shield[2])));
        } else if (prays) { /* both hands are at it, above */ }
        else if (wear.mount) {      // the reins: his hand stays over the pony's neck, whatever the rest of him does
            const l = Math.max(0, lean), p = into([38 + 4 * l, 104 - 14 * l, 54 + 40 * l]); arm_(1, p); m.rein = X(body, at(p[0] - 38, p[1] - 104, p[2] - 54)); }
        else if (!shoots && held !== 'katana') arm_(1, on(turnArm(1, freeArm(guard), mix(.02, .10, guard)), 1));
        if (cape && !wear.mount) { cape[0] = F.CAPE.y * S; cape[1] = (F.CAPE.z + F.MAN.cape) * S; cape[2] = F.CAPE.L * S; cape[4] = Math.max(.02, cape[4] * .55 - lean * .3); cape[5] *= .75; m.cape = cape; }
        return { mats: m, bob, pitch: 0 };
    };
    // The horseman: the same man, sitting on a pony. It goes as the other horses go, by the same
    // solver (EngineUnits.horseGait): a walk of four beats, a trot in diagonal pairs, a canter in
    // three beats and a gallop with a leap, each leg bent at knee and hock till its hoof is where
    // it has to be. That solver thinks in horses 0.94 high at the hip; K is a pony against that.
    const L = F.LEGS, U = .94 / L.HIP, K = L.HIP * F.H * S / .94, PONY = {
        hip: .94, rock: EngineUnits.ROCK_Y / K, fetlock: L.FETLOCK * U, fold: .62, high: .86,
        legs: ['FL', 'BR', 'FR', 'BL'].map(id => { const J = L[id[0]]; return { id, root: J.root * U, kneeY: J.knee[0] * U, kneeZ: J.knee[1] * U }; }),
        joints: { F: { fz: L.F.fetlock * U, toe: L.F.toe * U, front: .52, sign: 1 }, B: { fz: L.B.fetlock * U, toe: L.B.toe * U, front: .46, sign: -1 } } };
    // The ponies go as the old horses do, whose gaits were made after pictures of real ones: the same strides
    // and the same beats, on a pony's scale. Until build 1569 they had a stride of their own and held each hoof
    // down for nearly twice as long as the leg could follow: it slid, was dragged along behind and came
    // forward late, worst of all the hind legs (asp67, 30 December 2026). [the gait, one stride in units of ground]
    E.pony = (g, v) => { const G = EngineUnits.horseStride(g, v / K); G.contact = Math.min(G.contact, EngineUnits.REACH / G.cycle); return [G, G.cycle * K, K]; };
    const LIMBS = ['leg', 'shin', 'foot'].flatMap(n => ['FL', 'FR', 'BL', 'BR'].map(k => n + k));
    const onHorse = (key, m3, t, ph, o, cape) => {
        const H = F.H, cart = WHO[key].cart, [up, back] = F.seatOf(WHO[key]), w = o.stepWeight ?? 0, at = o.horsePhase ?? ph / (2 * PI), b = 2 * PI * at, v = o.going || 6;
        const [G] = E.pony(o.gait ?? 0, v), { W, T, C, L: R } = G, run = C + R, c = cl(o.charge || 0), still = 1 - w, turn = w * (o.ride?.turn || 0), m = {};
        const put = (x, y, z) => m3.translation(x * S, y * S, z * S), about = (R, y, z) => m3.rotateAround(R, 0, y * S, z * S), X = m3.multiply;
        if (cape) { cape[4] = .50 + cape[4] * .5; cape[5] = .34 + cape[5] * .4; }
        const hang = () => { if (cape) { cape[0] = (F.CAPE.y + up + F.RIDER.cape[0]) * S; cape[1] = (F.CAPE.z + back + F.RIDER.cape[1]) * S; cape[2] = F.CAPE.L * S; } };
        if (o.far) { hang(); return { mats: cape ? { cape } : {}, bob: cart ? 0 : w * EngineUnits.horseLift(G, b)[0] * K, pitch: 0 }; }
        let bob = 0, pitch = 0;
        const one = m3.translation(0, 0, 0);
        if (w > 0) { ({ bob, pitch } = EngineUnits.horseGait(m3, m, at, G, !!cart, w, PONY)); bob *= K; for (const n of LIMBS) for (const i of [12, 13, 14]) m[n][i] *= K; }
        else for (const n of LIMBS) m[n] = one;
        // In a quick turn it goes light in front and swings round on its hind legs.
        if (!cart) { pitch -= .13 * (o.hop || 0); bob += 5 * S * (o.hop || 0); }
        else { const r = F.CART.R * H; m.wheels = about(m3.rotationX((o.stride || 0) / (r * S)), r, F.CART.AXLE * H); }
        // The trunk rocks as a whole (pitch, which the renderer applies). The neck is low and nods at
        // a walk, is held up and still at a trot, and reaches out once a stride at a gallop.
        m.horse = one;
        const nod = w * (W * (.10 + .045 * Math.sin(2 * b + 1.2)) - T * .03 + C * (.07 + .05 * Math.sin(b - 2.4)) + R * (.20 + .06 * Math.sin(b - 2.4))) + .018 * Math.sin(t * 1.1 + ph) * still;
        m.poll = about(X(m3.rotationY(.05 * Math.sin(t * .6 + ph * 2) * still + .16 * turn), m3.rotationX(nod)), L.up(135), 62 * H);
        m.tail = about(X(m3.rotationZ(-.22 * turn + .05 * Math.sin(t * 1.3 + ph) * still + w * (W * .09 + T * .07 + run * .04) * Math.sin(b - .8)), m3.rotationX(w * (W * .05 + T * (.20 + .04 * Math.sin(2 * b - 1)) + run * (.42 + .06 * Math.sin(b - 1))))), L.up(162), -94 * H);
        // The rider gives with the stride; most of the rocking he evens out. Into a canter he leans, at a
        // gallop he lies over the neck and comes out of the saddle, as the old riders did (until build 1540
        // he sat there all but upright; asp67, 29 December 2026), and into a bend he leans with his pony.
        const sit = cart ? w * (.04 + .06 * run) : w * (W * .02 + T * .10 + C * .36 + R * .60) + w * run * .035 * Math.sin(b - 1.6), man = onFoot(key, m3, t, ph, { ...o, sit }, cape).mats;
        const seat = X(about(X(m3.rotationZ(w * (W * .030 + T * .012) * Math.sin(b - .3) - (cart ? 0 : .20) * turn), m3.rotationX(-pitch * 1.2)), up + 55, back), put(0, up - bob / S * .15 + (cart ? 0 : 5 * w * R), back)), rest = put(0, -up, -back);
        for (const k in man) if (k !== 'cape') m[k] = X(seat, X(man[k], rest));
        if (cape) { hang(); m.cape = cape; }
        return { mats: m, bob, pitch };
    };
    E.pose = (key, ...a) => {
        if (WHO[key].mount) return onHorse(key, ...a);
        const r = onFoot(key, ...a), k = size(key);
        for (const m of new Set(Object.values(r.mats))) if (m.length === 16) { m[12] *= k; m[13] *= k; m[14] *= k; }
        if (r.mats.cape) for (const i of [0, 1, 2]) r.mats.cape[i] *= k;
        r.bob *= k;
        return r;
    };
    // ---- nothing in one picture ----------------------------------------------------------------
    // The rules know no in-between: a man faces his enemy, and with the next tick his way home; he
    // strikes, and with the next tick he stands. The old models, much alike from the front and
    // from behind, could follow at once. A figure with a face and a back looked like a card being
    // flipped (asp67, 28 December 2026). So it takes time, by the clock on the wall: a tenth of a
    // second to be half round, a fifth for a new pose, and a grim face stays grim for a while.
    E.TURN = 17;
    E.turn = (ue, dir, dt) => {
        let x = dir - ue.want, v = ue.spin || 0;
        x -= 2 * PI * Math.round(x / (2 * PI));
        if (Math.abs(x) > 2.4 && v * x > 0) x -= 2 * PI * Math.sign(x);         // nearly opposite: on round the way he is turning
        const e = Math.exp(-E.TURN * dt), k = (v + E.TURN * x) * dt;            // a spring that does not swing past
        ue.spin = (v - E.TURN * k) * e; x = (x + k) * e;
        if (Math.abs(x) < 1e-3 && Math.abs(ue.spin) < 1e-2) { x = 0; ue.spin = 0; }
        ue.ahead = -x; ue.hop = cl((Math.abs(ue.spin) - 5) / 12);
        return ue.want + x;
    };
    // The pose the last picture showed fades into the one the rules ask for. cut: they ask for
    // another all at once. Weapon and hand are moved alike, so he keeps hold of it.
    E.SETTLE = .2;
    E.settle = (ue, pose, dt, cut) => {
        const s = ue.settled || (ue.settled = { last: {}, off: {}, left: 0, bob: 0, pitch: 0, any: false }), M = pose.mats;
        if (!M.body) { s.any = false; s.left = 0; return pose; }                 // too far off to have limbs
        const start = s.any && cut;
        if (!s.any || cut === null) s.left = 0; else s.left = cut ? 1 : Math.max(0, s.left - dt / E.SETTLE);
        const f = s.left * s.left * (3 - 2 * s.left);
        if (start) { s.dBob = s.bob - pose.bob; s.dPitch = s.pitch - pose.pitch; }
        for (const k in M) {
            const m = M[k]; if (k === 'arrow' || m.length !== 16) continue;
            const l = s.last[k] || (s.last[k] = new Float32Array(m)), o = s.off[k] || (s.off[k] = new Float32Array(16));
            if (start) for (let i = 0; i < 16; i++) o[i] = l[i] - m[i];
            if (f > 0) for (let i = 0; i < 16; i++) l[i] = m[i] + o[i] * f; else l.set(m);
            M[k] = l;                                                              // bones at rest share one matrix: each gets its own
        }
        if (f > 0) { pose.bob += s.dBob * f; pose.pitch += s.dPitch * f; }
        s.bob = pose.bob; s.pitch = pose.pitch; s.any = true;
        return pose;
    };
    // How grim he looks. At once would be a mask slipping: over an eighth of a second, and only
    // when nobody has been near for a while does he cheer up again.
    E.mood = (ue, war, dt, at) => {
        if (at || ue.mood === undefined) { ue.grim = war ? 1.5 : 0; return ue.mood = war ? 1 : 0; }
        ue.grim = war ? 1.5 : Math.max(0, (ue.grim || 0) - dt);
        return ue.mood = cl(ue.mood + (ue.grim > 0 ? dt / .12 : -dt / .4));
    };
    // The three friendly faces, one to a man, and the grim one, as places on the sheet.
    E.face = (key, ph) => {
        const mine = Math.floor(ph * 7.31 % 3 + 3) % 3;
        return once(key + 'face' + mine, () => {
            const A = F.SHEETS[peopleOf(key)], bare = F.build(.34, key).find(g => g.bone === 'calm').chart.slice(4), R = n => A.rects[n + bare], [x, y, w, h] = R('calm');
            const to = n => { const r = R(n); return [(r[0] - x) / A.W, (r[1] - y) / A.H]; };
            return { at: [x / A.W, y / A.H, (x + w) / A.W, (y + h) / A.H], to: [...to(['calm', 'calm2', 'calm3'][mine]), ...to('fight')] };
        });
    };
    E.barY = key => WHO[key].cart ? 2.1 + F.CART.SEAT[0] * S : WHO[key].mount ? 2.04 + F.SEAT[0] * S : 2.25;

    // ---- the painting ---------------------------------------------------------------------------
    // One picture a people, fetched when the first of them is put on the map. Until it is there, a
    // moment as a rule, they are plain cloth in their seat's colour. The files stay in memory as they
    // came, about a megabyte each: a graphics card that was lost gets them again without the server.
    const FILES = new Map(), file = url => {
        if (!FILES.has(url)) FILES.set(url, fetch(url).then(got => { if (!got.ok) throw new Error(url + ': ' + got.status); return got.blob(); })
            .catch(e => { FILES.delete(url); throw e; }));
        return FILES.get(url);
    };
    E.sheet = (gl, people, folder = 'units', version = E.VERSION) => {
        const t = gl.createTexture(), set = (k, v) => gl.texParameteri(gl.TEXTURE_2D, k, v);
        t._mat = folder === 'units' ? 9.2 : 9.25;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([150, 150, 150, 85]));
        set(gl.TEXTURE_MIN_FILTER, gl.LINEAR); set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        t.ready = (async () => {
            const img = await createImageBitmap(await file(folder + '/' + people + '.webp?v=' + version), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
            if (!gl.isTexture(t)) return;
            gl.bindTexture(gl.TEXTURE_2D, t);
            const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
            gl.generateMipmap(gl.TEXTURE_2D);
            set(gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); set(gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
            if (sharp) set(sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        })().catch(e => console.warn('The figures of', people, 'have no painting:', e.message));
        return t;
    };
    E.VERSION = 1576;
})();
