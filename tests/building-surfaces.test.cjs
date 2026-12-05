// Build 1327: the surfaces of a building, after asp67 looked at the first procedural pass:
// "There is z fighting at the left and right edges of the roofs. Roof tiles on the flat
// sides of the roofs are wired to say the least and the roof tile change sizes significantly
// from roof section to roof section", and then: "Same for bricks and other repeating
// building elements that might falsely change size with building size."
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function engine() {
    const scope = { window: {}, console }; scope.window.window = scope.window; vm.createContext(scope);
    for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js']) vm.runInContext(read(f), scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'fx']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    return { B: scope.window.EngineBuildings, E: scope.window.EngineMesh };
}
const civs = ['greek', 'egyptian', 'persian', 'yamato', 'roman', 'maya', 'viking'];
const ages = ['stone', 'neolithic', 'bronze', 'iron'];
const looks = B => { const out = []; for (const type of B.TYPES) for (const civ of civs) for (const age of ages) out.push([type, age, civ, B.parts(type, { age, civ })]); return out; };
const ROOFS = ['rooftile', 'neutralRoof', 'thatch', 'turf'];

// The triangles of a part in the building's space, each with its normal.
function triangles(E, p, uvs) {
    const g = E[p.kind](...p.args), m = p.m, P = g.positions, I = g.indices, U = uvs || g.uvs, out = [];
    const at = i => [0, 1, 2].map(k => m[k] * P[i * 3] + m[4 + k] * P[i * 3 + 1] + m[8 + k] * P[i * 3 + 2] + m[12 + k]);
    for (let t = 0; t < I.length; t += 3) {
        const v = [I[t], I[t + 1], I[t + 2]].map(at), uv = [I[t], I[t + 1], I[t + 2]].map(i => [U[i * 2], U[i * 2 + 1]]);
        const e1 = v[1].map((x, k) => x - v[0][k]), e2 = v[2].map((x, k) => x - v[0][k]);
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const l = Math.hypot(...n);
        if (l > 1e-7) out.push({ v, uv, e1, e2, n: n.map(x => x / l) });
    }
    return out;
}

test('a patterned material keeps its size in the world, however large the part it covers', () => {
    const { B, E } = engine();
    // Metres per repeat, along both texture axes, on every flat face of every roof, wall
    // and beam of those materials, in every look: the size the table gives, nothing else.
    const seen = {};
    for (const [type, age, civ, parts] of looks(B)) for (const p of parts) {
        const S = E.TEX_METRES[p.tex];
        if (!S || !E.FLAT_KINDS.includes(p.kind)) continue;
        const uvs = E.worldUVs(E[p.kind](...p.args), p.m, S, p.kind);
        for (const t of triangles(E, p, uvs)) {
            const du1 = t.uv[1][0] - t.uv[0][0], dv1 = t.uv[1][1] - t.uv[0][1], du2 = t.uv[2][0] - t.uv[0][0], dv2 = t.uv[2][1] - t.uv[0][1];
            const det = du1 * dv2 - du2 * dv1;
            assert.ok(Math.abs(det) > 1e-9, type + ' ' + age + ' ' + civ + ' ' + p.kind + ':' + p.tex + ': a face without texture');
            const along = Math.hypot(...t.e1.map((x, k) => (x * dv2 - t.e2[k] * dv1) / det)), up = Math.hypot(...t.e1.map((x, k) => (t.e2[k] * du1 - x * du2) / det));
            assert.ok(Math.abs(along - S) < 1e-6 && Math.abs(up - S) < 1e-6, type + ' ' + age + ' ' + civ + ' ' + p.kind + ':' + p.tex + ': ' + along.toFixed(3) + ' x ' + up.toFixed(3) + ' m, not ' + S);
            seen[p.tex] = (seen[p.tex] || 0) + 1;
        }
    }
    for (const tex of Object.keys(E.TEX_METRES)) assert.ok(seen[tex] > 50, tex + ' is in use');
    // The rows start at a face's lowest edge: a roof's eave is the foot of a row of tiles.
    const roof = E.worldUVs(E.prism(6, 4, 2), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 2.8, 'prism');
    assert.equal(roof[1], 1, 'the front eave');
    assert.ok(Math.abs(roof[7] - (1 - Math.hypot(2, 2) / 2.8)) < 1e-9, 'the ridge, the slope away');
    // The builders' batches are made at those sizes; plaster too since b1329 (its cracks grew
    // with the wall), while rock, leather and cloth keep a texture a face.
    assert.match(read('js/engine/gamerenderer.js'), /EngineMesh\.mergeParts\(g\.parts, EngineMesh\.TEX_METRES\[g\.texName\]\)/);
    assert.equal(E.TEX_METRES.plaster, 4.0);
    for (const tex of ['rock', 'leather', 'cloth']) assert.equal(E.TEX_METRES[tex], undefined, tex);
});

test('no roof shares a plane with another part: nothing flickers along a hip, an eave or a gable', () => {
    const { B, E } = engine();
    const bad = [];
    for (const [type, age, civ, parts] of looks(B)) {
        const planes = new Map();
        parts.forEach((p, i) => {
            if (!E[p.kind] || p.blend || p.tex === 'shadow') return;
            const roof = ROOFS.includes(p.tex) || p.trim;
            for (const t of triangles(E, p)) {
                if (t.n[1] < -0.5) continue;   // undersides: the camera looks down
                const d = t.n.reduce((s, x, k) => s + x * t.v[0][k], 0);
                const key = t.n.map(x => Math.round(x * 200)).join(',') + '|' + Math.round(d * 100);
                if (!planes.has(key)) planes.set(key, []);
                planes.get(key).push({ i, roof, t, d });
            }
        });
        for (const list of planes.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
            const A = list[a], C = list[b];
            if (A.i === C.i || !(A.roof || C.roof) || Math.abs(A.d - C.d) > 4e-3) continue;
            const pa = parts[A.i], pc = parts[C.i];
            // A window's own pieces lie flush with one another by design; a roof's do not.
            if (!ROOFS.includes(pa.tex) && !ROOFS.includes(pc.tex) && !(pa.trim && pc.trim) && (pa.tex === 'white' || pc.tex === 'white')) continue;
            const n = A.t.n, ref = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
            let u = [n[1] * ref[2] - n[2] * ref[1], n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]];
            const ul = Math.hypot(...u); u = u.map(x => x / ul);
            const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
            const flat = T => T.v.map(v => [v[0] * u[0] + v[1] * u[1] + v[2] * u[2], v[0] * w[0] + v[1] * w[1] + v[2] * w[2]]);
            const X = flat(A.t), Y = flat(C.t);
            let apart = false;
            for (const T of [X, Y]) for (let k = 0; k < 3 && !apart; k++) {
                const p0 = T[k], p1 = T[(k + 1) % 3], ax = [p1[1] - p0[1], p0[0] - p1[0]], L = Math.hypot(...ax);
                if (L < 1e-9) continue;
                const pr = S => S.map(v => (v[0] * ax[0] + v[1] * ax[1]) / L);
                const x = pr(X), y = pr(Y);
                if (Math.max(...x) <= Math.min(...y) + 2e-3 || Math.max(...y) <= Math.min(...x) + 2e-3) apart = true;
            }
            if (!apart) bad.push(type + ' ' + age + ' ' + civ + ': ' + pa.kind + ':' + pa.tex + ' ~ ' + pc.kind + ':' + pc.tex);
        }
    }
    assert.deepEqual([...new Set(bad)], []);
});

test('a gable end is a wall, a hip cap stops at the apex, and only a house has a chimney', () => {
    const { B, E } = engine();
    // The Greek temple-keep: a panel of stone over each gable end, proud of the roof's end.
    const greek = B.parts('town_center', { age: 'iron', civ: 'greek' });
    const panels = greek.filter(p => p.trim && p.kind === 'prism');
    assert.ok(panels.length >= 2 && panels.every(p => p.tex === 'limestone'), 'stone, not tiles: ' + panels.map(p => p.tex));
    // No chimney on a fortress: masonry trim taller than wide stands on houses only.
    const chimneys = parts => parts.filter(p => p.trim && p.tex === 'masonry' && p.args[1] > 1).length;
    for (const civ of civs) assert.equal(chimneys(B.parts('town_center', { age: 'iron', civ })), 0, civ);
    assert.equal(chimneys(B.parts('house', { age: 'iron', civ: 'roman' })), 1);
    // Each hipped roof has a cap over its apex, and its hip caps end below it.
    const roman = B.parts('house', { age: 'iron', civ: 'roman' });
    const apex = roman.filter(p => p.trim && p.kind === 'pyramid');
    assert.equal(apex.length, roman.filter(p => !p.trim && p.kind === 'pyramid' && ROOFS.includes(p.tex) && p.args[0] > 2).length);
    assert.equal(typeof E.quoins, 'function');
});

test('the Roman castrum: walls with merlons, towers at the corners and the gate, buildings inside', () => {
    const { B } = engine();
    const parts = B.parts('town_center', { age: 'iron', civ: 'roman' });
    assert.equal(parts.filter(p => p.kind === 'merlons').length, 5, 'the back, two sides, two pieces of front');
    assert.equal(parts.filter(p => p.kind === 'pyramid' && p.tex === 'rooftile' && !p.trim).length, 6, 'four corner towers, two at the gate');
    assert.equal(parts.filter(p => p.kind === 'prism' && p.tex === 'rooftile' && !p.trim).length, 3, 'the principia and two barrack blocks');
    assert.equal(parts.some(p => p.kind === 'dome'), false, 'no rotunda');
    assert.ok(parts.some(p => p.team && p.tex === 'cloth'), "the owner's colour");
});

// Build 1329, look step 3: relief from the patterned textures, near the camera only.
test('the patterned materials carry relief: the building batches hand the shader their texel', () => {
    const shader = read('js/engine/atmosphere.js'), renderer = read('js/engine/gamerenderer.js');
    assert.match(shader, /uniform float uBump;/);
    // Three taps a few texels apart, one mip level softer, faded out with distance.
    assert.match(shader, /if \(uBump > 0\.0 && uAtmosphere > 0\.5\) \{\s+float far = 1\.0 - smoothstep\(80\.0, 150\.0, length\(uEye - vWorld\)\);/);
    assert.equal((shader.match(/texture2D\(uTex, vUv[^;]*, 1\.0\)/g) || []).length, 3);
    // Only a material laid at its size in the world: its level and upward directions are known.
    assert.match(renderer, /if \(EngineMesh\.TEX_METRES\[g\.texName\] && entry\.tex\) entry\.bump = entry\.tex\._texel;/);
    assert.match(renderer, /t\._texel = 1 \/ c\.width;/);
    assert.match(renderer, /const bp = obj\.bump \|\| 0;\s+if \(bp !== bump\) \{ gl\.uniform1f\(U\.uBump, bp\); bump = bp; \}/);
});

// Build 1332, asp67 on the Greek house: "The houses sport some blue squares at the windows ...
// this is not working, either we tint the window blinds blue and remove the square or move the
// square on top of the brown window blinds."
test('a Greek house has blue shutters and no squares of the owner\'s colour over them', () => {
    const { B } = engine();
    for (const age of ['bronze', 'iron']) {
        const parts = B.parts('house', { age, civ: 'greek' });
        const team = parts.filter(p => p.team);
        assert.ok(team.every(p => p.args[1] >= 1.4), age + ': only the door is the owner\'s colour: ' + team.map(p => p.args.join('x')));
        const shutters = parts.filter(p => p.tint === B.GREEK_BLUE);
        assert.ok(shutters.length >= 3 && shutters.every(p => p.tex === 'white'), age + ': ' + shutters.length + ' blue shutters');
        assert.equal(parts.filter(p => p.visualOnly && p.tex === 'wood' && (Math.abs(p.args[1] - .82) < 1e-9)).length, 0, age + ': no brown shutter left');
    }
    // The other Greek buildings keep their wooden shutters.
    assert.ok(B.parts('town_center', { age: 'iron', civ: 'greek' }).some(p => p.visualOnly && p.tex === 'wood' && Math.abs(p.args[1] - .82) < 1e-9));
});
