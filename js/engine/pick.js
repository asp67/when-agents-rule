// EnginePick -- what the pointer is on, asked of the picture (build 1541).
//
// A click was turned into a spot on the ground, and that was compared with the spot each thing
// stands on: 26 pixels round a unit's waist, 60 round a building's foot, 22 round a tree's, at any
// zoom. Seen at a slant, what is under the pointer is the ground BEHIND a roof or a tree top, so a
// click right on a tree selected nothing (asp67, 29 December 2026: "I need like 10 clicks to find
// the right spot"). Now what is drawn under the pointer is what is meant: a building by its own
// walls and roof, a tree or a rock by its outline, a unit by the room its body takes up. A small
// thing far away has a margin round it, and a near miss finds the nearest one.
//
// Pictures only: the rules are told who was meant and know nothing of how it was found.
(function (root) {
    // How far beside a thing a click may land, in pixels: to look at something, to choose one of
    // your own, to give an order (there a miss is an answer too: walk to this spot).
    const REACH = { look: 18, own: 14, order: 5 }, TOUCH = 10, UNIT = 13;
    // half the room a body takes up along and across the way it looks, its height, and how much of that room the top has
    const BODY = { man: [.5, .62, 1.75, .5], rider: [1.1, .5, 2.3, .4], cart: [2.1, .9, 2.2, .6], engine: [2.9, 1.9, 4.2, .5] };
    // A shape's outline is drawn round its outermost corners in these many directions.
    const WAYS = Array.from({ length: 60 }, (_, i) => { const y = 1 - (2 * i + 1) / 60, q = Math.sqrt(1 - y * y), a = i * 2.399963; return [q * Math.cos(a), y, q * Math.sin(a)]; });

    // One frame's camera as a function from the world to pixels of the canvas.
    const lens = (r, clientX, clientY) => {
        const c = r._cam || r._computeCam(), v = c.view, box = r.canvas.getBoundingClientRect(), w = box.width, h = box.height;
        if (!w || !h) return null;
        const px = clientX - box.left, py = clientY - box.top, kx = (px / w * 2 - 1) * c.tanHalf * c.aspect, ky = (1 - py / h * 2) * c.tanHalf;
        const dir = [0, 1, 2].map(i => c.dir[i] + c.right[i] * kx + c.up[i] * ky), long = Math.hypot(...dir);
        return { px, py, eye: c.eye, dir: dir.map(x => x / long),
            per: dist => h / (2 * c.tanHalf * Math.max(.5, dist)),       // pixels to a unit of the world, that far off
            at: (x, y, z) => { const d = -(v[2] * x + v[6] * y + v[10] * z + v[14]); return d < .5 ? null
                : [((v[0] * x + v[4] * y + v[8] * z + v[12]) / d / (c.tanHalf * c.aspect) + 1) / 2 * w, (1 - (v[1] * x + v[5] * y + v[9] * z + v[13]) / d / c.tanHalf) / 2 * h]; } };
    };

    // The outline round some pixels, and how far the pointer is outside it (less than 0: inside).
    const outline = P => {
        P = P.filter(Boolean).sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (P.length < 3) return P;
        const half = L => { const o = []; for (const p of L) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) <= (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0])) o.pop(); o.push(p); } o.pop(); return o; };
        return [...half(P), ...half(P.reverse())];
    };
    const beside = (H, x, y) => {
        if (!H.length) return Infinity;
        let inside = H.length > 2, least = Infinity;
        for (let i = 0; i < H.length; i++) {
            const a = H[i], b = H[(i + 1) % H.length], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
            least = Math.min(least, Math.hypot(x - a[0] - q * dx, y - a[1] - q * dy));
            if (dx * (y - a[1]) - dy * (x - a[0]) < 0) inside = false;
        }
        return inside ? -least : least;
    };

    // Where a line from the eye meets a mesh that stands at `model`, raised by `up`: its distance.
    const meets = (L, mesh, m, up) => {
        const s = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] || 1, back = (x, y, z) => [0, 4, 8].map(c => (m[c] * x + m[c + 1] * y + m[c + 2] * z) / s);
        const [ox, oy, oz] = back(L.eye[0] - m[12], L.eye[1] - up - m[13], L.eye[2] - m[14]), [dx, dy, dz] = back(...L.dir), P = mesh.positions, I = mesh.indices;
        let near = Infinity;
        for (let i = 0; i < I.length; i += 3) {
            const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], ex = P[b] - ax, ey = P[b + 1] - ay, ez = P[b + 2] - az, fx = P[c] - ax, fy = P[c + 1] - ay, fz = P[c + 2] - az;
            const hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, det = ex * hx + ey * hy + ez * hz;
            if (det > -1e-9 && det < 1e-9) continue;
            const tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * hx + ty * hy + tz * hz) / det; if (u < 0 || u > 1) continue;
            const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, w = (dx * qx + dy * qy + dz * qz) / det; if (w < 0 || u + w > 1) continue;
            const t = (fx * qx + fy * qy + fz * qz) / det; if (t > 0 && t < near) near = t;
        }
        return near;
    };

    // The outermost corners of some meshes, each mesh at its place. (Every nth corner will not do: a
    // leaf card has four, and it was always the same one, so a crown's outline sat to one side.)
    const corners = parts => {
        const best = WAYS.map(() => -Infinity), out = WAYS.map(() => null);
        for (const { mesh, m } of parts) for (let i = 0, P = mesh.positions; i < P.length; i += 3) {
            const x = m[0] * P[i] + m[4] * P[i + 1] + m[8] * P[i + 2] + m[12], y = m[1] * P[i] + m[5] * P[i + 1] + m[9] * P[i + 2] + m[13], z = m[2] * P[i] + m[6] * P[i + 1] + m[10] * P[i + 2] + m[14];
            for (let k = 0; k < WAYS.length; k++) { const d = WAYS[k][0] * x + WAYS[k][1] * y + WAYS[k][2] * z; if (d > best[k]) { best[k] = d; out[k] = [x, y, z]; } }
        }
        return out.filter(Boolean);
    };

    const drawn = (r, e, kind) => !(e.mesh && e.mesh.visible === false) && !(r.entityHidden && r.entityHidden(e, kind));
    const land = (r, x, z) => r._land ? r._land.at(x, z) : 0;

    const body = u => { const e = u._engine || {}; return e.static ? BODY.engine : u.type === 'horse_carriage' ? BODY.cart : u.unitType === 'cavalry' || e.type === 'cavalry' ? BODY.rider : BODY.man; };
    // The outline of the room a unit takes up: an oval at its feet, a smaller one at its head.
    const shape = (r, L, u, y0) => {
        const [a, b, h, top] = body(u), way = r.unitFacing ? r.unitFacing(u) : 0, s = Math.sin(way), c = Math.cos(way), P = [];
        for (let i = 0; i < 8; i++) { const q = i * Math.PI / 4, f = a * Math.cos(q), g = b * Math.sin(q); for (const [y, k] of [[0, 1], [h * .6, 1], [h, top]]) P.push(L.at(u.x + k * (f * s + g * c), y0 + y, u.z + k * (f * c - g * s))); }
        return outline(P);
    };

    const units = (r, L, want, reach) => {
        const out = [];
        for (const u of r.units || []) {
            if (u.health <= 0 || !want(u, 'unit') || !drawn(r, u, 'unit')) continue;
            const ue = u._engine || {}, y0 = land(r, u.x, u.z), far = Math.hypot(u.x - L.eye[0], y0 + 1 - L.eye[1], u.z - L.eye[2]), per = L.per(far), foot = L.at(u.x, y0, u.z);
            if (!foot || Math.hypot(foot[0] - L.px, foot[1] - L.py) > 7 * per + reach) continue;
            const [a, b, h] = body(u), by = beside(shape(r, L, u, y0), L.px, L.py), head = L.at(u.x, y0 + h, u.z) || foot;
            if (by > Math.max(reach, UNIT)) continue;
            // how far from the middle of the body, where bodies overlap
            const q = Math.max(0, Math.min(1, ((L.px - foot[0]) * (head[0] - foot[0]) + (L.py - foot[1]) * (head[1] - foot[1])) / (Math.hypot(head[0] - foot[0], head[1] - foot[1]) ** 2 || 1)));
            out.push({ kind: 'unit', ent: u, by, far, off: Math.hypot(L.px - foot[0] - q * (head[0] - foot[0]), L.py - foot[1] - q * (head[1] - foot[1])) / (Math.max(b, .5) * per), grab: Math.max(3, UNIT - b * per) });
        }
        return out;
    };

    const buildings = (r, L, want, reach) => {
        const out = [];
        for (const b of r.buildings || []) {
            const eb = b._engine;
            if (b.health <= 0 || !eb || !want(b, 'building') || !drawn(r, b, 'building')) continue;
            const y0 = land(r, b.x, b.z), foot = L.at(b.x, y0, b.z), way = Math.hypot(b.x - L.eye[0], y0 - L.eye[1], b.z - L.eye[2]);
            if (!foot || Math.hypot(foot[0] - L.px, foot[1] - L.py) > (b.isWonder ? 34 : 17) * L.per(way) + reach) continue;
            const parts = (eb.casters || []).map(p => ({ mesh: p.mesh || (p.buf && p.buf.mesh), m: p.model })).filter(p => p.mesh && p.mesh.indices);
            let far = Infinity;
            for (const p of parts) far = Math.min(far, meets(L, p.mesh, p.m, y0));
            // its plot: a farm is hardly more than that, and between a tower's legs one sees the ground
            const lot = b._fireBox || { ex: 4, ez: 4 }, t = (y0 - L.eye[1]) / L.dir[1];
            if (far === Infinity && t > 0 && Math.abs(L.eye[0] + t * L.dir[0] - b.x) < lot.ex && Math.abs(L.eye[2] + t * L.dir[2] - b.z) < lot.ez) far = t;
            const by = far < Infinity ? -1 : beside(outline((eb.pickAt && eb.pickOf === eb.casters ? eb.pickAt : (eb.pickOf = eb.casters, eb.pickAt = corners(parts))).map(p => L.at(p[0], p[1] + y0, p[2]))), L.px, L.py);
            // inside its outline but on nothing of it: between two towers, under an arch
            if (Math.max(0, by) <= reach) out.push({ kind: 'building', ent: b, by: far < Infinity ? -1 : Math.max(1, by), far: far < Infinity ? far : way });
        }
        return out;
    };

    // Trees, rocks and bushes, as they stand there now; the young trees round a tree count as the tree.
    const nodes = (r, L, want, reach) => {
        const out = [], rs = r.terrain && r.terrain.resources;
        if (!rs || !r._resourceChunks || !r._resourceEntries) return out;
        for (const c of r._resourceChunks().list) for (const mb of c.members) {
            if (!mb.shown) continue;
            const res = rs[mb.i], y0 = land(r, mb.x, mb.z), foot = L.at(mb.x, y0, mb.z), far = Math.hypot(mb.x - L.eye[0], y0 + 1.5 - L.eye[1], mb.z - L.eye[2]);
            if (!foot || Math.hypot(foot[0] - L.px, foot[1] - L.py) > 9 * L.per(far) + reach || !want(res, 'node')) continue;
            const stage = mb.stage || 0;
            if (!mb.pickAt || mb.pickStage !== stage) {
                const e = mb.of ? r._youngTreeEntries(res, mb.i, mb.young) : r._resourceEntries(res, mb.i);
                mb.pickStage = stage;
                mb.pickAt = corners(e.opaque.filter(p => !p.stages || stage >= p.stages[0] && stage < p.stages[1]).map(p => ({ mesh: r._srcMesh(p.kind, p.args), m: p.model })));
            }
            const by = beside(outline(mb.pickAt.map(p => L.at(p[0], p[1] + y0, p[2]))), L.px, L.py);
            if (by <= reach) out.push({ kind: 'node', ent: res, by, far });
        }
        return out;
    };

    // clientX, clientY as a mouse event has them. o: for ('look', 'own', 'order'), touch, and
    // want(entity, kind): what may be meant at all. Returns { kind, ent } or null.
    const at = (r, clientX, clientY, o = {}) => {
        const L = lens(r, clientX, clientY); if (!L) return null;
        const reach = (REACH[o.for] ?? REACH.look) + (o.touch ? TOUCH : 0), want = o.want || (() => true);
        const U = units(r, L, want, reach), B = buildings(r, L, want, reach), N = nodes(r, L, want, reach), least = (X, f) => X.reduce((a, b) => !a || f(b) < f(a) ? b : a, null);
        const things = [...B, ...N].filter(t => t.by <= 0), wall = Math.min(Infinity, ...things.filter(t => t.kind === 'building').map(t => t.far)), tree = Math.min(Infinity, ...things.filter(t => t.kind === 'node').map(t => t.far));
        // Somebody in front of a house is meant, not the house; somebody behind it is not seen. One
        // at work at a tree stands right beside it.
        const seen = U.filter(u => u.by <= (things.length ? u.grab : Math.max(u.grab, reach)) && u.far < wall + 1.5 && u.far < tree + 3);
        // On a body: the foremost. Beside them all: the nearest.
        const on = seen.filter(u => u.by <= 0 && u.off < .85), unit = on.length ? least(on, u => u.far) : least(seen, u => u.by > 0 ? 10 + u.by : u.off);
        const hit = unit && unit.by <= unit.grab ? unit : least(things, t => t.far) || least([...seen, ...B.map(b => ({ ...b, by: b.by + 2 })), ...N.map(n => ({ ...n, by: n.by + 2 }))], t => t.by);
        return hit ? { kind: hit.kind, ent: hit.ent } : null;
    };
    root.EnginePick = { at, REACH, BODY, outline, beside,
        hull: (r, u, x, y) => { const L = lens(r, x, y); return L ? beside(shape(r, L, u, land(r, u.x, u.z)), L.px, L.py) : null; } };
})(typeof window !== 'undefined' ? window : globalThis);
