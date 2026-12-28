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
    E.of = (civ, unit) => E.off ? null : WHO[civ + '/' + unit] ? civ + '/' + unit : null;

    // ---- the meshes ------------------------------------------------------------------------
    const once = (key, make) => { let m = made.get(key); if (!m) made.set(key, m = make()); return m; };
    const peopleOf = key => key.split('/')[0];
    const onSheet = (key, n, t) => { const A = F.SHEETS[peopleOf(key)], [x, y, w, h] = A.rects[n]; return [(x + t[0] * w) / A.W, (y + t[1] * h) / A.H]; };
    const pack = (P, N, T, tri, extra) => ({ positions: P.flat().map(x => x * S), normals: N.flat(), uvs: T.flat(), indices: tri.flat(), ...extra });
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
    E.HEAD = .85;
    // q: how fine. 1 close up, .5 at playing height, .34 on the whole map.
    const figure = (key, q) => once(key + q, () => {
        const P = [], N = [], T = [], X = [], names = [];
        const wear = WHO[key], [sy, sz] = wear.mount ? F.SEAT : [0, 0], neck = [0, (wear.scarf ? 166 : 156) + sy, sz], small = g => F.HEADED.includes(g.bone) ? g.P.map(p => p.map((x, i) => neck[i] + (x - neck[i]) * E.HEAD)) : g.P;
        for (const g of F.build(q, key)) { const o = P.length; P.push(...small(g)); N.push(...g.NN); T.push(...g.T.map(t => onSheet(key, g.chart || g.name, t))); for (const t of g.I) X.push(t.map(i => i + o)); for (let i = 0; i < g.P.length; i++) names.push(g.bones ? g.bones[i] : g.bone); }
        return pack(P, N, T, X, { names });
    });
    // The cape, with the gilt ring round the badge lying on the cloth and bending with it.
    // where the rider sits, or nothing for a man on foot
    const seat = key => WHO[key].mount ? F.SEAT : [0, 0], lift = (key, P) => { const [y, z] = seat(key); return y ? P.map(p => [p[0], p[1] + y, p[2] + z]) : P; };
    const cape = (key, q) => once(key + 'cape' + q, () => {
        const c = F.cape(q), P = [...c.P], T = c.T.map(t => onSheet(key, WHO[key].cape, t)), H = [...c.H], n = q > .8 ? 18 : 10, o = P.length;
        for (let j = 0; j < 3; j++) for (let i = 0; i <= n; i++) {
            const a = i / n * 2 * PI, r = F.CAPE_R + [-1.2, 1.6, 4.4][j], s = F.capeSurface(r * Math.sin(a), F.CAPEBADGE + r * Math.cos(a));
            P.push([s.p[0], s.p[1], s.p[2] - [1.4, 3.2, .4][j]]); H.push(s.c); T.push(onSheet(key, 'gold', [.05 + .9 * Math.abs(i / n * 2 % 2 - 1), [.75, .02, .4][j]]));
        }
        const X = [...c.I, ...disc(o, n, 2, true)];
        return pack(lift(key, P), soft(P, X), T, X, { hang: H });
    });
    // The badge: a disc on the breast, and a round piece of the cloth on the cape, or a second disc
    // on the back of one who has none.
    const field = (key, where) => once(key + where, () => {
        const P = [], H = [], wear = WHO[key], cloth = where === 'cape', behind = where !== 'chest', b = where === 'back' && F.backBadge(wear);
        const R = cloth ? F.CAPE_R : b ? b.r : F.BADGE_R, y0 = wear.scarf ? F.CHEST : F.VEST, n = 20, rows = cloth ? 3 : b ? 2 : 1;
        for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
            const a = i / n * 2 * PI, r = R * j / rows, x = r * Math.sin(a), y = r * Math.cos(a);
            if (cloth) { const s = F.capeSurface(x, F.CAPEBADGE + y); P.push([s.p[0], s.p[1], s.p[2] - 1.3]); H.push(s.c); }
            else P.push(b ? b.at(x, y, 1.2) : [x, y0 + y, F.badgeZ(wear, y) + 1.5 * (1 - (r / R) ** 2)]);
        }
        const X = disc(0, n, rows, behind);
        return pack(lift(key, P), soft(P, X), P.map(() => [0, 0]), X, cloth ? { hang: H } : {});
    });
    EngineMesh.cardFigure = figure; EngineMesh.cardCape = cape; EngineMesh.cardField = field;

    // ---- the parts list, as units.js makes one for every other unit --------------------------
    const flat = () => M3D.identity();
    E.parts = (key, blob) => {
        const part = (kind, args, o) => ({ kind, args: [key, ...args], m: flat(), team: true, bone: 'body', blend: false, accent: null, key: kind + key + args, tex: 'figure:' + peopleOf(key), figure: key, ...o });
        const wear = WHO[key], up = seat(key)[0], hangs = { cloth: { y: (F.CAPE.y + up) * S } }, wide = r => 2 * r * S * 1.02, badge = (where, x, y, r, o) => part('cardField', [where], { tex: 'cloth', badgePaint: { x: x * S, y: (y + up) * S, width: wide(r) }, ...o });
        const back = F.backBadge(wear);
        return [blob, part('cardFigure', [1], { vertexBones: figure(key, 1).names, bone: null }), ...(wear.cape ? [part('cardCape', [1], hangs)] : []),
            badge('chest', 0, wear.scarf ? F.CHEST : F.VEST, F.BADGE_R), wear.cape ? badge('cape', 0, F.CAPEBADGE, F.CAPE_R, hangs) : badge('back', back.x, back.y, back.r)];
    };
    // The painting carries the detail, not the shape: from this view height on, half the triangles
    // look the same (compared at 9 and 14 on a screen 1440 pixels tall). On Low, sooner still.
    E.midFrom = quality => quality === 'low' ? 4 : 12;
    E.coarser = (p, far) => {
        const q = far ? .34 : .5, key = p.args[0];
        return p.kind === 'cardFigure' ? { ...p, args: [key, q], vertexBones: figure(key, q).names, key: p.key + q } : p.kind === 'cardCape' ? { ...p, args: [key, q], key: p.key + q } : p;
    };

    // ---- how they walk ------------------------------------------------------------------------
    // The game's 1x covers six units of ground a second, its 2x twelve: six of their own heights.
    // Legs this short would have to patter seven steps a second to keep up with that, and the
    // head with them. So it is the stride that grows with the speed and hardly the step: about
    // three steps a second at 1x and not quite four at 2x, each of them a small leap.
    E.stride = v => (v + 1.9) / 2.1;
    // A pony, twice as fast: one stride a second at a walk, about two at a canter and a gallop.
    E.cycle = v => (v + 2.5) / 2.3;
    const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
    const SHOULDER = [61, 149, 6], HAND = [85.3, 105.3, 8.5], GRIP = [F.PIL[0], 105, F.PIL[1]];
    // One foot: a smooth round without a corner in it. On the ground it goes back, in the air
    // forward, and the faster he goes the more of the round is air. [along, up, tip of the toes]
    const step = (q, reach, up, tip, air) => {
        q -= air * Math.cos(q);
        const s = Math.max(0, -Math.sin(q)), lift = s * s;
        return [reach * Math.cos(q), up * lift, -tip * Math.cos(q) * lift * 2.2];
    };
    // An arm is a stub without an elbow: turned at the shoulder till it points at the thing it
    // takes hold of, and if that is a little too far, it stretches and the shoulder comes along.
    const reach = (m3, side, to) => {
        const s = [SHOULDER[0] * side, SHOULDER[1], SHOULDER[2]], a = F.norm([HAND[0] * side - s[0], HAND[1] - s[1], HAND[2] - s[2]]), d = to.map((x, i) => x - s[i]), b = F.norm(d), v = F.cross(a, b), c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], k = 1 / Math.max(.05, 1 + c), l = Math.hypot(HAND[0] - SHOULDER[0], HAND[1] - SHOULDER[1], HAND[2] - SHOULDER[2]);
        const m = m3.translation(0, 0, 0), [x, y, z] = v;
        m[0] = c + x * x * k; m[1] = x * y * k + z; m[2] = x * z * k - y; m[4] = x * y * k - z; m[5] = c + y * y * k; m[6] = y * z * k + x; m[8] = x * z * k + y; m[9] = y * z * k - x; m[10] = c + z * z * k;
        const e = cl(Math.hypot(...d) / l, .9, 1.35) - 1;     // it may be a little longer or shorter than it hangs
        for (const [i, n] of [[0, a[0]], [4, a[1]], [8, a[2]]]) for (let r = 0; r < 3; r++) m[i + r] += e * n * b[r];
        const o = [0, 1, 2].map(i => to[i] - b[i] * l * (1 + e) - (m[i] * s[0] + m[4 + i] * s[1] + m[8 + i] * s[2]));
        m[12] = o[0] * S; m[13] = o[1] * S; m[14] = o[2] * S;
        return m;
    };
    // o: as EngineUnits.pose has them. cape: how the cloth hangs, as units.js made it.
    const onFoot = (key, m3, t, ph, o, cape) => {
        const wear = WHO[key], held = wear.held, bow = held.startsWith('bow'), shoots = bow || held === 'crossbow';
        const m = {}, w = wear.mount ? 0 : o.stepWeight ?? 0, g = cl(o.gait ?? 0, 0, 2) / 2, c = cl(o.charge || 0) * (wear.mount ? 1 : w), A = o.ready ?? (o.strike != null ? 1 : 0), st = o.strike != null ? ((o.strike % 1) + 1) % 1 : A > .01 ? .42 : null, b = o.beat ?? ((o.stride || 0) * 1.7 + ph);
        const high = w * mix(2.6, 3.8, g), wave = late => (1 - Math.cos(2 * b - late)) / 2;
        if (o.far) return { mats: m, bob: high * wave(0) * S, pitch: 0 };      // on the whole map he has no limbs
        const at = (x, y, z) => m3.translation(x * S, y * S, z * S), about = (R, x, y, z) => m3.rotateAround(R, x * S, y * S, z * S), X = m3.multiply;
        const hits = st != null && !shoots, aims = st != null && shoots;      // A: how far his guard is up
        // a blow: he draws back, throws his whole weight behind it and rocks back
        const draw = !hits ? 0 : A * sm(.42, .84, st) * (1 - sm(.90, .985, st)), hit = !hits ? 0 : A * (st > .5 ? sm(.90, .99, st) : 1 - sm(.05, .40, st)), breath = Math.sin(t * 1.9 + ph) * (1 - w);
        // a shot: loosed as the clock starts anew, then the next arrow, and the string comes back
        const pull = !aims ? 0 : st < .03 ? 1 - st / .03 : sm(.46, .86, st), fetch = !aims ? 0 : sm(.08, .24, st) * (1 - sm(.32, .46, st)), kick = aims && st < .10 ? A * (1 - st / .10) : 0;
        // He leans over the foot he stands on, sway; but the arms go with the feet, each forward with
        // the foot of the other side. (The first figures had them a quarter of a cycle late.)
        const sway = Math.sin(b), arms = -Math.cos(b - .15), turn = bow ? 1.32 : 1.2, side = aims ? -turn * A : 0, roll = mix(.062, .038, g) * w * sway, yaw = mix(.075, .06, g) * w * arms + draw * .20 - hit * .16 + side, lean = w * mix(.03, .13, g) + c * .14 + hit * .20 - draw * .10 - kick * .05 + (o.sit || 0);
        // The trunk rides on one shallow wave a step; the head, heavy and on no neck, comes after
        // it and makes good most of it: it floats.
        const bob = (high * wave(0) + hit * 2) * S, sq = 1 + .010 * breath - .007 * w * Math.cos(2 * b);
        const body = m.body = X(at(0, 0, hit * 10 - draw * 6 - kick * 3), X(about(X(m3.rotationY(yaw), X(m3.rotationZ(roll), m3.rotationX(lean))), 0, 42, 0), about(m3.scaling(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)), 0, 42, 0)));
        // Everybody carries his head in his own way, and now and then looks to a side; not in a fight.
        const look = (1 - A) * (1 - c);
        m.head = X(body, X(at(0, -.62 * high * wave(.7), 0), about(X(m3.rotationY(-yaw * mix(.85, .94, A) + .05 * Math.sin(t * .7 + ph * 3) * (1 - w) + look * (.06 * Math.sin(ph * 5.1) + .24 * Math.sin(t * .6 + ph * 9) ** 3)), X(m3.rotationZ(-roll * .70 + .022 * Math.sin(t * .95 + ph) * (1 - w) + look * .03 * Math.sin(ph * 3.7)), m3.rotationX(look * .035 * Math.sin(ph * 7.9) - lean * (wear.mount ? .85 : .66)))), 0, 168, 0)));
        // Two faces, one of them always away inside the skull.
        const war = A > .4 || c > .3, gone = X(m.head, about(m3.scaling(.35, .35, .35), 0, 205, 0)), mine = Math.floor(ph * 7.31 % 3 + 3) % 3; ['calm', 'calm2', 'calm3'].forEach((n, i) => { m[n] = war || i !== mine ? gone : m.head; }); m.fight = war ? m.head : gone;
        if (!wear.mount) for (const [k, s, q] of [['footR', -1, b], ['footL', 1, b + PI]]) {
            const [z, y, tip] = step(q, mix(21, 29, g) * w, mix(9, 15, g) * w, mix(.26, .42, g) * w, mix(.10, .38, g));
            m[k] = X(at(0, y - bob / S, z - s * 9 * A), about(m3.rotationX(tip), 41 * s, 9, tip > 0 ? 36 : -36));
        }
        // What stands upright through his hand, brought to where the hand is and turned there.
        const swing = .08 * w * arms + .02 * breath, on = m => [0, 1, 2].map(i => (m[i] * -HAND[0] + m[4 + i] * HAND[1] + m[8 + i] * HAND[2]) + m[12 + i] / S);
        const turnArm = (s, a, out) => about(X(m3.rotationZ(out), m3.rotationX(a)), SHOULDER[0] * s, SHOULDER[1], SHOULDER[2]);
        const hold = (to, R, slide = 0, s = 1) => X(at(...to), X(R, at(-GRIP[0] * s, -GRIP[1] - slide, -GRIP[2])));
        // the line of a shot, past his chest: how far before him, how far along it, how high
        const along = (off, far, y) => [far * Math.sin(turn) - off * Math.cos(turn), y, far * Math.cos(turn) + off * Math.sin(turn)];
        const lvl = shoots ? 0 : Math.max(A, sm(.15, .8, c)), calm = 1 - A;
        if (held === 'pilum' || held === 'lance') {                              // carried upright; levelled in a charge and for the thrust
            const arm = turnArm(-1, -mix(.74 + swing, .55 - draw * .95 + hit * .75 + .06 * arms * calm, lvl), -.10 * lvl), h = on(arm);
            m.armR = X(body, arm);
            m.pilum = X(body, hold([h[0] - (1 - lvl) * 3, h[1], h[2] + (1 - lvl) * 14], X(m3.rotationY(lvl * -.03), m3.rotationX(mix(.05 - swing * .5 - lean, 1.50 - lean * .8 - hit * .10, lvl))), mix(0, 34, lvl)));
        } else if (held === 'sword' || held === 'club') {    // hangs from the hand; goes up in a charge, over the shoulder, and comes down
            const heavy = held === 'club' ? 1 : 0, up = 1.55 - .10 * A + draw * (.95 + .15 * heavy) - hit * .80 + .06 * arms * calm, arm = turnArm(-1, -mix(.42 + swing * 1.6, up, lvl), mix(.02, -.16, lvl));
            m.armR = X(body, arm);
            m.held = X(body, hold(on(arm), X(m3.rotationZ(mix(.20, -.10, lvl)), m3.rotationX(mix(2.35 - .30 * heavy + swing, .55 - draw * .95 + hit * 1.35, lvl)))));
        } else if (bow) {
            // At rest the bow stands in the left hand beside him. To shoot he turns his side to the
            // target, pushes the bow out along his chest, and the other hand takes the string back.
            const out = along(64, 55, 139).map((x, i) => mix([82, 112 + 1.5 * breath, 52 - 5 * w * arms][i], x, A));
            m.armL = X(body, reach(m3, 1, out));
            const stand = hold(out, X(m3.rotationY(mix(.55, turn, A)), X(m3.rotationZ(mix(-.06 - roll * .5, .10, A)), m3.rotationX(mix(-lean * .8 + .04, 0, A)))), 0, -1); m.bow = X(body, stand);
            const nock = [stand[8], stand[9], stand[10]], rest = [0, 1, 2].map(i => stand[i] * -GRIP[0] + stand[4 + i] * GRIP[1] + stand[8 + i] * (GRIP[2] - 15) + stand[12 + i] / S), back = 52 * pull * A, N = rest.map((x, i) => x - nock[i] * back);
            m.nock = X(body, X(at(-nock[0] * back, -nock[1] * back, -nock[2] * back), stand));
            m.arrow = aims && st > .46 && A > .6 ? m.nock : m3.scaling(0, 0, 0);
            // to the string, or over the shoulder to the quiver
            const hang = turnArm(-1, -.18 - swing * 2.4 - .5 * g * w * (.4 + .6 * arms), .03);
            m.armR = X(body, !aims ? hang : reach(m3, -1, N.map((x, i) => mix(mix(x, [-66, 178, -24][i], fetch), on(hang)[i], calm))));
        } else if (held === 'crossbow') {
            // Carried on its side across the belly, in both hands; to shoot it comes up level, to span it the nose goes down.
            const load = !aims ? 0 : A * sm(.10, .24, st) * (1 - sm(.62, .80, st)), haul = !aims ? 0 : sm(.30, .56, st) * load, grip = along(mix(62, 68, load), 14 - 5 * kick, mix(134, 110, load)).map((x, i) => mix([-58, 97 + breath, 79 + 2 * w * arms][i], x, A));
            const lie = hold(grip, X(m3.rotationY(mix(1.46 + .03 * w * arms, turn, A)), X(m3.rotationX(mix(.03, .85 * load - .05 * kick, A)), m3.rotationZ(-1.02 * calm)))); m.held = X(body, lie);
            const p = (y, z) => [0, 1, 2].map(i => lie[i] * GRIP[0] + lie[4 + i] * (GRIP[1] + y) + lie[8 + i] * (GRIP[2] + z) + lie[12 + i] / S), shot = aims && st < .56 ? A * (1 - (st < .30 ? 0 : haul)) : 0;
            m.nock = X(m.held, at(0, 0, 34 * shot)); m.arrow = !aims || st > .60 || st < .02 ? m.held : m3.scaling(0, 0, 0);
            const back = p(-13, -14), string = p(11, mix(30, -8, haul)), grab = sm(.3, .7, load);
            m.armR = X(body, reach(m3, -1, back.map((x, i) => mix([-62, 90, 74][i], mix(x, string[i], grab), A))));
            m.armL = X(body, reach(m3, 1, p(-14, 24).map((x, i) => mix([36, 86, 78][i], x, A))));
        }
        const guard = lvl * .8;
        if (wear.shield) {                                    // the shield arm
            m.armL = X(body, turnArm(1, -(.42 - .05 * w * arms + guard * .22 + .02 * breath), 0));
            m.shield = X(body, X(at(-guard * 5, 6 + guard * 5, guard * 6 - 2 * w * arms), about(X(m3.rotationY(-guard * .30), m3.rotationX(-lean * .6 + .025 * w * arms)), 78, 100, 60)));
        } else if (wear.mount) m.armL = X(body, reach(m3, 1, [40, 116, 64]));                  // the reins
        else if (!shoots) m.armL = X(body, turnArm(1, -(.20 - (.16 + .22 * g) * w * arms * 1.6 + guard * .75 + .02 * breath), mix(.02, .10, guard)));
        if (cape && !wear.mount) { cape[0] = F.CAPE.y * S; cape[1] = F.CAPE.z * S; cape[2] = F.CAPE.L * S; cape[4] = Math.max(.02, cape[4] * .55 - lean * .3); cape[5] *= .75; m.cape = cape; }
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
    const LIMBS = ['leg', 'shin', 'foot'].flatMap(n => ['FL', 'FR', 'BL', 'BR'].map(k => n + k));
    const onHorse = (key, m3, t, ph, o, cape) => {
        const H = F.H, [up, back] = F.SEAT, w = o.stepWeight ?? 0, at = o.horsePhase ?? ph / (2 * PI), b = 2 * PI * at, v = o.going || 6;
        const G = EngineUnits.horseStride(o.gait ?? 0, v / K), { W, T, C, L: R } = G, run = C + R, c = cl(o.charge || 0), still = 1 - w, m = {};
        G.cycle = E.cycle(v) / K; G.contact = Math.max(G.contact, .60 * W + .42 * T + .32 * C + .25 * R);     // so short a leg would hardly touch the ground
        const put = (x, y, z) => m3.translation(x * S, y * S, z * S), about = (R, y, z) => m3.rotateAround(R, 0, y * S, z * S), X = m3.multiply;
        if (cape) { cape[4] = .50 + cape[4] * .5; cape[5] = .34 + cape[5] * .4; }
        const hang = () => { if (cape) { cape[0] = (F.CAPE.y + up) * S; cape[1] = (F.CAPE.z + back) * S; cape[2] = F.CAPE.L * S; } };
        if (o.far) { hang(); return { mats: cape ? { cape } : {}, bob: w * EngineUnits.horseLift(G, b)[0] * K, pitch: 0 }; }
        let bob = 0, pitch = 0;
        const one = m3.translation(0, 0, 0);
        if (w > 0) { ({ bob, pitch } = EngineUnits.horseGait(m3, m, at, G, false, w, PONY)); bob *= K; for (const n of LIMBS) for (const i of [12, 13, 14]) m[n][i] *= K; }
        else for (const n of LIMBS) m[n] = one;
        // The trunk rocks as a whole (pitch, which the renderer applies). The neck is low and nods at
        // a walk, is held up and still at a trot, and reaches out once a stride at a gallop.
        m.horse = one;
        const nod = w * (W * (.10 + .045 * Math.sin(2 * b + 1.2)) - T * .03 + C * (.07 + .05 * Math.sin(b - 2.4)) + R * (.20 + .06 * Math.sin(b - 2.4))) + .018 * Math.sin(t * 1.1 + ph) * still;
        m.poll = about(X(m3.rotationY(.05 * Math.sin(t * .6 + ph * 2) * still), m3.rotationX(nod)), L.up(135), 62 * H);
        m.tail = about(X(m3.rotationZ(.05 * Math.sin(t * 1.3 + ph) * still + w * (W * .09 + T * .07 + run * .04) * Math.sin(b - .8)), m3.rotationX(w * (W * .05 + T * (.20 + .04 * Math.sin(2 * b - 1)) + run * (.42 + .06 * Math.sin(b - 1))))), L.up(162), -94 * H);
        // The rider gives with the stride and leans into a canter; most of the rocking he evens out.
        const sit = w * (T * .05 + C * .10 + R * .19) + w * run * .025 * Math.sin(b - 1.6), man = onFoot(key, m3, t, ph, { ...o, sit }, cape).mats;
        const seat = X(about(X(m3.rotationZ(w * (W * .030 + T * .012) * Math.sin(b - .3)), m3.rotationX(-pitch * 1.2)), up + 55, back), put(0, up - bob / S * .45, back)), rest = put(0, -up, -back);
        for (const k in man) if (k !== 'cape') m[k] = X(seat, X(man[k], rest));
        if (cape) { hang(); m.cape = cape; }
        return { mats: m, bob, pitch };
    };
    E.pose = (key, ...a) => (WHO[key].mount ? onHorse : onFoot)(key, ...a);
    E.barY = key => WHO[key].mount ? 2.95 : null;

    // ---- the painting ---------------------------------------------------------------------------
    // One picture a people, fetched when the first of them is put on the map. Until it is there, a
    // moment as a rule, they are plain cloth in their seat's colour.
    E.sheet = (gl, people) => {
        const t = gl.createTexture(), set = (k, v) => gl.texParameteri(gl.TEXTURE_2D, k, v);
        t._mat = 9.2;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([150, 150, 150, 85]));
        set(gl.TEXTURE_MIN_FILTER, gl.LINEAR); set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        t.ready = (async () => {
            const got = await fetch('units/' + people + '.webp?v=' + E.VERSION);
            if (!got.ok) throw new Error('units/' + people + '.webp: ' + got.status);
            const img = await createImageBitmap(await got.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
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
    E.VERSION = 1531;
})();
