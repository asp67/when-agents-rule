// EngineBuildings — procedural building compositions for the in-house engine.
// Each builder returns PARTS: { kind, args, tex, m, blend, key } where kind/args
// name an EngineMesh primitive (so callers cache geometry by `key`), tex names a
// TexGen material, and m is the part's local transform. Every building carries a
// blended contact-shadow disc — the grounding that keeps things from floating.
(function () {
    const EngineBuildings = {};
    const M = () => window.M3D;

    const part = (arr, kind, args, tex, t = {}) => {
        const m3 = M();
        let m = t.m || m3.translation(t.x || 0, t.y || 0, t.z || 0);   // t.m: a matrix of its own (a tree's limb)
        if (!t.m) {
            if (t.ry) m = m3.multiply(m, m3.rotationY(t.ry));
            if (t.rx) m = m3.multiply(m, m3.rotationX(t.rx));
            if (t.rz) m = m3.multiply(m, m3.rotationZ(t.rz));
            if (t.sx || t.sy || t.sz) m = m3.multiply(m, m3.scaling(t.sx || 1, t.sy || 1, t.sz || 1));
        }
        arr.push({ kind, args, tex, m, blend: !!t.blend, team: !!t.team, tint: t.tint || null, visualOnly: !!t.visualOnly, key: kind + ':' + args.join(',') });
    };
    const shadow = (arr, r) => part(arr, 'disc', [r, 18], 'shadow', { y: 0.06, blend: true });

    // A tree beside a building, grown as the woods' are (b1352). A date palm is the woods' palm,
    // scaled. A broadleaf is the woods' oak (gamerenderer): a trunk flaring into the ground, a
    // limb from it into each of a few masses of leaf cards; its crown at height y, of radii r.
    const palmTree = (arr, x, z, variant, s) => {
        part(arr, 'seasonalTree', ['palm', variant, 'bark'], 'palmBark', { x, z, sx: s, sy: s, sz: s });
        part(arr, 'seasonalTree', ['palm', variant, 'foliage'], 'worldFoliage', { x, z, sx: s, sy: s, sz: s });
    };
    const leafTree = (arr, x, z, variant, trunk, y, r) => {
        const m3 = M(), foot = [x, y * .58, z];
        part(arr, 'cylinder', [trunk * .6, trunk, y * .67, 7], 'worldBark', { x, y: y * .335, z });
        part(arr, 'cylinder', [trunk, trunk * 1.55, .5, 8], 'worldBark', { x, y: .25, z });
        for (const [mx, my, mz] of window.EngineMesh.oakMasses(variant)) {
            const d = [x + r[0] * mx * .7, y + r[1] * my * .7, z + r[2] * mz * .7].map((v, k) => v - foot[k]), len = Math.hypot(...d), up = d.map(v => v / len);
            const right = m3.normalize(m3.cross(Math.abs(up[1]) > .99 ? [1, 0, 0] : [0, 1, 0], up)), fwd = m3.cross(right, up), w = trunk * 2.5;
            part(arr, 'cylinder', [.06, .16, 1, 6], 'worldBark', { m: [...right.map(v => v * w), 0, ...up.map(v => v * len), 0, ...fwd.map(v => v * w), 0, ...foot.map((v, k) => v + d[k] / 2), 1] });
        }
        part(arr, 'leafCrown', [variant], 'worldFoliage', { x, y, z, sx: r[0], sy: r[1], sz: r[2] });
    };

    // Four building eras following the classic scheme: STONE = hide teepees,
    // stick high-seats, bare dirt fields; NEOLITHIC = leather-shelled dome
    // huts, log towers, patchy crops; BRONZE = timber huts, longhouse TC,
    // proper crop rows; IRON = stone houses, stone towers, a small castle TC
    // and a fenced, organized farm.
    const ageOf = (o) => (o && o.age) || 'stone';
    const civOf = (o) => (o && o.civ) || null;
    const TIER = { stone: 0, neolithic: 1, bronze: 2, iron: 3 };

    // Cultural entrance trim, from bronze on (earlier eras carry only tiny
    // markers — cultures diverge as they mature). Facade faces +Z at `z`.
    // egyptian: battered pylon posts + gold lintel; greek: columned porch with
    // a pediment; yamato: a torii gate one step out (team-tinted beam);
    // persian: a glazed team-color lintel band.
    const doorTrim = (p, civ, tier, z, doorW = 1.4, doorH = 2.0, x = 0) => {
        if (!civ || tier < 2) return;
        if (civ === 'egyptian') {
            const px = doorW / 2 + 0.45;
            part(p, 'frustum', [0.66, 0.5, 0.4, 0.32, doorH + 0.3], 'masonry', { x: x - px, z });
            part(p, 'frustum', [0.66, 0.5, 0.4, 0.32, doorH + 0.3], 'masonry', { x: x + px, z });
            part(p, 'box', [doorW + 1.9, 0.28, 0.5], 'gold', { x, y: doorH + 0.45, z });
        } else if (civ === 'greek') {
            const px = doorW / 2 + 0.42;
            part(p, 'cylinder', [0.16, 0.19, doorH + 0.2, 8], 'plaster', { x: x - px, y: (doorH + 0.2) / 2, z });
            part(p, 'cylinder', [0.16, 0.19, doorH + 0.2, 8], 'plaster', { x: x + px, y: (doorH + 0.2) / 2, z });
            part(p, 'prism', [doorW + 1.7, 0.7, 0.9], 'plaster', { x, y: doorH + 0.28, z: z - 0.12 });
        } else if (civ === 'yamato') {
            const px = doorW / 2 + 0.55, tz = z + 1.15, th = doorH + 0.7;
            part(p, 'cylinder', [0.09, 0.11, th, 5], 'bark', { x: x - px, y: th / 2, z: tz });
            part(p, 'cylinder', [0.09, 0.11, th, 5], 'bark', { x: x + px, y: th / 2, z: tz });
            part(p, 'box', [doorW + 2.3, 0.17, 0.22], 'cloth', { x, y: th + 0.06, z: tz, team: true });
            if (tier >= 3) part(p, 'box', [doorW + 1.5, 0.13, 0.16], 'wood', { x, y: th - 0.42, z: tz });
        } else if (civ === 'persian') {
            part(p, 'box', [doorW + 1.6, 0.3, 0.24], 'cloth', { x, y: doorH + 0.32, z, team: true });
        } else if (civ === 'roman') {
            // Pilasters carrying a round arch over a round-topped doorway (b1061, rebuilt
            // b1062). The arch is a ring of stones, not a disc: b1061 set a solid white
            // disc on the lintel, which covered the door and stuck up into the roof.
            const r = doorW / 2 + 0.12, px = r + 0.06;
            // A wider door's arch springs a little below its top (b1074), so the crown
            // stays under the eaves: the academy's 1.4-wide door put it into the roof.
            const spring = doorH - Math.max(0, r - 0.62) * 1.5;
            part(p, 'box', [0.3, spring, 0.28], 'plaster', { x: x - px, y: spring / 2, z });
            part(p, 'box', [0.3, spring, 0.28], 'plaster', { x: x + px, y: spring / 2, z });
            part(p, 'cylinder', [doorW / 2, doorW / 2, 0.1, 12], 'bark', { x, y: spring, z: z - 0.06, rx: Math.PI / 2 });   // the round top of the opening
            for (let i = 0; i <= 6; i++) {   // the voussoirs, keystone in the middle
                const a = (i / 6) * Math.PI;
                part(p, 'box', [0.24, i === 3 ? 0.3 : 0.24, 0.3], 'plaster',
                    { x: x + Math.cos(a) * r, y: spring + Math.sin(a) * r, z, rz: a - Math.PI / 2 });
            }
        } else if (civ === 'viking') {
            // Carved door posts that cross above the lintel (b1061).
            const px = doorW / 2 + 0.25;
            part(p, 'box', [0.22, doorH + 0.9, 0.22], 'wood', { x: x - px, y: (doorH + 0.9) / 2, z, rz: -0.12 });
            part(p, 'box', [0.22, doorH + 0.9, 0.22], 'wood', { x: x + px, y: (doorH + 0.9) / 2, z, rz: 0.12 });
            part(p, 'box', [doorW + 0.8, 0.26, 0.26], 'cloth', { x, y: doorH + 0.15, z, team: true });
        } else if (civ === 'maya') {
            // A stepped corbel lintel (b1061).
            part(p, 'box', [doorW + 1.2, 0.3, 0.32], 'masonry', { x, y: doorH + 0.15, z });
            part(p, 'box', [doorW + 0.6, 0.3, 0.32], 'cloth', { x, y: doorH + 0.45, z, team: true });
        }
    };

    // The three civilizations added in b1058-b1060, in their own shapes (b1061): a
    // palette alone left their Town Centers, houses and academies plain copies of the
    // generic ones. Bronze and Iron only -- the stone and neolithic huts are shared
    // by every culture, as for the four originals.
    // A flight of steps up the front of a stepped platform (b1073; ramps before, at the
    // wrong angle). Each step is a solid block from the ground to its tread, the flight
    // running from zFront (ground) back to zBack (the top at `top`). Put zFront far
    // enough out that the line from it to the top clears every terrace corner: a
    // stepped platform tapers in steps, so a flight laid against its base would have
    // the terraces poking through it -- the Maya built their stairs out in front.
    const stairs = (p, { zFront, zBack, top, width, steps, tex = 'plaster', x = 0 }) => {
        const d = (zFront - zBack) / steps, h = top / steps;
        for (let i = 0; i < steps; i++) {
            const tread = (i + 1) * h;
            part(p, 'box', [width, tread, d + 0.02], tex, { x, y: tread / 2, z: zFront - (i + 0.5) * d });
        }
    };

    const OWN_TOWN_CENTER = {
        roman: (p, age) => {
            if (age === 'bronze') {
                // Domus with an atrium: a walled square, tiled roofs on all four sides
                // around an open centre, a columned entrance and the owner's banner.
                part(p, 'frustum', [10.4, 10.4, 9.8, 9.8, 0.6], 'masonry');
                for (const [x, z, w, d] of [[0, 3.6, 8.6, 1.6], [0, -3.6, 8.6, 1.6], [3.6, 0, 1.6, 5.6], [-3.6, 0, 1.6, 5.6]])
                    part(p, 'box', [w, 2.8, d], 'plaster', { x, y: 2.0, z });
                // One roof round the atrium, its four sides mitred at the corners (b1346, asp67:
                // the "roof joints ... look crooked"). It was a gabled roof to each wing, and
                // the side wings' gables ran into the slopes of the front and back ones.
                part(p, 'ringRoof', [9.4, 5.0, 0.9], 'rooftile', { y: 3.4 });
                part(p, 'box', [2.6, 0.12, 2.6], 'cloth', { y: 0.65, team: true });            // the impluvium's pool
                [-1.3, 1.3].forEach(x => part(p, 'cylinder', [0.2, 0.24, 3.0, 8], 'plaster', { x, y: 2.1, z: 4.75 }));
                part(p, 'box', [3.4, 0.4, 0.9], 'plaster', { y: 3.75, z: 4.6 });
                part(p, 'box', [1.5, 2.2, 0.3], 'bark', { y: 1.7, z: 4.42 });
            } else {
                // Castrum (rebuilt b1327 after a model of a Roman fort asp67 showed: "we do not
                // need to match it one to one ... but something closer to this"). White curtain
                // walls with merlons, a square tower at each corner and two at the gate, all under
                // tiled pyramid roofs; inside, the principia across the back and a barrack block
                // down each side, under gabled tiles, around an open yard before the gate. It
                // had low walls and a domed rotunda, which read as a bath more than a fort.
                // E: the towers' middles. At 4.7 they stood out over the plinth's sloped edge (its
                // top reaches 5.4): asp67, "the building has outgrown its base" (b1328).
                const base = 0.7, wallH = 2.6, top = base + wallH, E = 4.4, t = 0.6;
                part(p, 'frustum', [11.4, 11.4, 10.8, 10.8, base], 'masonry');
                const wall = (x, z, len, along) => {   // along: 'x' runs left-right, 'z' front-back
                    part(p, 'box', along === 'x' ? [len, wallH, t] : [t, wallH, len], 'plaster', { x, y: base + wallH / 2, z });
                    const n = Math.max(2, Math.round(len / 0.8));
                    part(p, 'merlons', [len, n, 0.34, 0.42, t], 'plaster', { x, y: top, z, ry: along === 'x' ? 0 : Math.PI / 2 });
                };
                wall(0, -E, 2 * E - 1.8, 'x');                    // the back, tower to tower
                for (const s of [-1, 1]) {
                    wall(s * E, 0, 2 * E - 1.8, 'z');             // the sides
                    wall(s * (E + 1.4) / 2, E, E - 3.2, 'x');      // the front, from a corner tower to the gate
                }
                // The corner towers, a storey above the walls.
                for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                    part(p, 'box', [1.8, 4.2, 1.8], 'plaster', { x: sx * E, y: base + 2.1, z: sz * E });
                    part(p, 'pyramid', [2.3, 2.3, 1.0], 'rooftile', { x: sx * E, y: base + 4.2, z: sz * E });
                }
                // The gate: two towers, a lintel between them carrying the owner's colour.
                for (const s of [-1, 1]) {
                    part(p, 'box', [1.5, 3.9, 1.5], 'plaster', { x: s * 1.55, y: base + 1.95, z: E });
                    part(p, 'pyramid', [2.1, 2.1, 0.9], 'rooftile', { x: s * 1.55, y: base + 3.9, z: E });
                }
                part(p, 'box', [1.7, 0.7, t + 0.1], 'plaster', { y: top - 0.3, z: E });
                part(p, 'box', [1.5, 0.34, 0.06], 'cloth', { y: top - 0.3, z: E + 0.39, team: true });
                part(p, 'box', [1.5, 2.2, 0.3], 'bark', { y: base + 1.1, z: E + 0.2 });
                // Inside: the principia across the back, a barrack block down each side.
                part(p, 'box', [4.4, 2.4, 2.6], 'plaster', { y: base + 1.2, z: -2.55 });
                part(p, 'prism', [4.8, 3.1, 1.1], 'rooftile', { y: base + 2.4, z: -2.55 });
                for (const s of [-1, 1]) {
                    part(p, 'box', [1.7, 2.0, 4.0], 'plaster', { x: s * 2.75, y: base + 1.0, z: 1.25 });
                    part(p, 'prism', [4.4, 2.2, 0.9], 'rooftile', { x: s * 2.75, y: base + 2.0, z: 1.25, ry: Math.PI / 2 });
                }
                // The vexillum over the back left tower.
                part(p, 'cylinder', [0.07, 0.07, 2.6, 5], 'wood', { x: -E, y: base + 5.4, z: -E });
                part(p, 'box', [1.1, 0.8, 0.06], 'cloth', { x: -E + 0.6, y: base + 6.2, z: -E, team: true });
            }
        },
        viking: (p, age) => {
            if (age === 'bronze') {
                // The chieftain's longhouse: bowed walls, a turf roof, crossed gables
                // and a shield by the door.
                part(p, 'frustum', [11.2, 7.4, 10.6, 6.8, 0.5], 'rock');
                part(p, 'box', [9.4, 2.6, 5.0], 'wood', { y: 1.8 });
                for (const side of [-1, 1]) part(p, 'box', [7.6, 2.2, 0.45], 'bark', { y: 1.6, z: side * 2.62 });
                part(p, 'prism', [10.6, 6.4, 3.0], 'turf', { y: 3.1 });
                for (const x of [-5.3, 5.3]) {
                    part(p, 'box', [0.2, 2.2, 0.2], 'wood', { x, y: 5.6, z: 0.5, rx: 0.5 });
                    part(p, 'box', [0.2, 2.2, 0.2], 'wood', { x, y: 5.6, z: -0.5, rx: -0.5 });
                }
                part(p, 'box', [1.5, 2.0, 0.3], 'bark', { y: 1.5, z: 2.86 });
                part(p, 'cylinder', [0.55, 0.55, 0.12, 12], 'cloth', { x: 1.6, y: 1.5, z: 2.95, rx: Math.PI / 2, team: true });
            } else {
                // A ring fort: a round rampart and palisade around the great hall.
                part(p, 'cylinder', [5.4, 5.9, 1.0, 20], 'rock', { y: 0.5 });
                for (let i = 0; i < 28; i++) {
                    const a = (i + 0.5) / 28 * Math.PI * 2;
                    if (Math.abs(Math.sin(a)) < 0.16 && Math.cos(a) > 0) continue;   // the gate gap, facing +Z
                    part(p, 'cylinder', [0.24, 0.28, 2.6, 6], 'bark', { x: Math.sin(a) * 5.2, y: 2.0, z: Math.cos(a) * 5.2 });
                }
                part(p, 'box', [7.0, 2.4, 3.6], 'wood', { y: 2.2 });
                part(p, 'prism', [8.0, 4.8, 2.6], 'turf', { y: 3.4 });
                for (const x of [-4.0, 4.0]) {   // astride the gable end: their faces were in its plane (b1327)
                    part(p, 'box', [0.2, 2.0, 0.2], 'wood', { x, y: 5.7, z: 0.45, rx: 0.5 });
                    part(p, 'box', [0.2, 2.0, 0.2], 'wood', { x, y: 5.7, z: -0.45, rx: -0.5 });
                }
                for (const x of [-1.0, 1.0]) part(p, 'box', [0.5, 4.2, 0.5], 'wood', { x, y: 2.6, z: 5.3 });   // the gate posts
                part(p, 'box', [2.6, 0.5, 0.6], 'cloth', { y: 4.5, z: 5.3, team: true });
                part(p, 'box', [1.3, 1.8, 0.3], 'bark', { y: 1.4, z: 1.85 });
            }
        },
        maya: (p, age) => {
            if (age === 'bronze') {
                // A stepped platform with the council house on top, a stair up the front.
                [[10.4, 0], [8.6, 0.9], [6.8, 1.8]].forEach(([w, y]) =>
                    part(p, 'frustum', [w, w, w - 0.6, w - 0.6, 0.9], 'masonry', { y }));
                stairs(p, { zFront: 5.95, zBack: 3.1, top: 2.7, width: 2.2, steps: 9 });
                part(p, 'box', [5.0, 2.0, 3.6], 'plaster', { y: 3.7 });
                part(p, 'pyramid', [6.4, 5.0, 2.6], 'thatch', { y: 4.7 });
                part(p, 'box', [1.2, 1.5, 0.3], 'bark', { y: 3.45, z: 1.82 });
                part(p, 'box', [5.2, 0.3, 0.3], 'cloth', { y: 4.55, z: 1.85, team: true });
            } else {
                // The palace: a tall platform, a long range of rooms under a corbel
                // vault, and a pierced roof comb.
                [[11.0, 0], [9.6, 1.0], [8.2, 2.0], [6.8, 3.0]].forEach(([w, y]) =>
                    part(p, 'frustum', [w, w * 0.8, w - 0.6, w * 0.8 - 0.6, 1.0], 'masonry', { y }));
                stairs(p, { zFront: 4.85, zBack: 2.42, top: 4.0, width: 2.6, steps: 13 });
                part(p, 'box', [6.0, 2.2, 3.4], 'plaster', { y: 5.1 });
                part(p, 'frustum', [6.4, 3.8, 5.0, 1.6, 1.4], 'masonry', { y: 6.2 });    // the corbel vault
                part(p, 'box', [4.4, 1.8, 0.4], 'cloth', { y: 8.5, team: true });         // the roof comb
                [-1.2, 0, 1.2].forEach(x => part(p, 'box', [0.45, 0.8, 0.5], 'bark', { x, y: 8.5 }));
                [-1.8, 0, 1.8].forEach(x => part(p, 'box', [0.9, 1.4, 0.3], 'bark', { x, y: 4.7, z: 1.62 }));
            }
        }
    };
    const OWN_HOUSE = {
        // The four originals (b1069): their houses were the shared timber hut and plaster
        // box, told apart only by palette and door trim.
        greek: (p, age, tier) => {
            if (age === 'bronze') {
                // Stone footing, whitewashed walls, a low tiled gable, a columned porch.
                part(p, 'box', [4.6, 0.4, 4.2], 'masonry', { y: 0.2 });
                part(p, 'box', [4.2, 2.2, 3.6], 'plaster', { y: 1.5 });
                part(p, 'prism', [4.8, 4.2, 0.9], 'rooftile', { y: 2.6 });
                part(p, 'box', [1.0, 1.5, 0.2], 'bark', { y: 1.15, z: 1.85 });
                doorTrim(p, 'greek', tier, 2.0, 1.0, 1.9);
                part(p, 'cylinder', [0.12, 0.2, 0.55, 8], 'masonry', { x: 1.6, y: 0.68, z: 2.2 });   // an amphora
            } else {
                // A Cycladic house: a white cube with a flat roof, a smaller cube on top
                // reached by an outside stair, the door in the owner's colour. Its shutters are
                // the islands' blue (b1332): squares of the owner's colour stood half over the
                // Greek pass's brown shutters (asp67: "this is not working"); the pass now
                // paints those blue, and the upper room has one of its own.
                part(p, 'box', [4.4, 2.6, 4.0], 'plaster', { y: 1.3 });
                part(p, 'box', [4.55, 0.16, 4.15], 'plaster', { y: 2.66 });
                part(p, 'box', [2.3, 1.5, 2.1], 'plaster', { x: -0.9, y: 3.4, z: -0.8 });
                part(p, 'box', [2.45, 0.14, 2.25], 'plaster', { x: -0.9, y: 4.2, z: -0.8 });
                part(p, 'box', [1.0, 1.7, 0.12], 'cloth', { y: 0.85, z: 2.02, team: true });
                part(p, 'box', [0.46, 0.66, 0.06], 'white', { x: -0.9, y: 3.45, z: 0.28, tint: EngineBuildings.GREEK_BLUE });
                part(p, 'box', [0.62, 0.1, 0.14], 'plaster', { x: -0.9, y: 3.07, z: 0.3 });
                for (let i = 0; i < 4; i++) part(p, 'box', [0.7, 0.32, 0.5], 'plaster', { x: 2.55, y: 0.3 + i * 0.62, z: -1.2 + i * 0.5 });
            }
        },
        egyptian: (p, age, tier) => {
            if (age === 'bronze') {
                // Battered mudbrick under a flat roof, a reed sun shelter on top.
                part(p, 'frustum', [4.6, 4.2, 4.1, 3.7, 2.4], 'masonry');
                [[-1.0, -0.8], [1.0, -0.8], [-1.0, 0.8], [1.0, 0.8]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.05, 0.05, 1.0, 4], 'bark', { x, y: 2.9, z }));
                part(p, 'box', [2.4, 0.1, 2.0], 'thatch', { y: 3.4 });
                [-1.2, 1.2].forEach(x => part(p, 'box', [0.4, 0.25, 0.1], 'bark', { x, y: 1.9, z: 1.95 }));
                part(p, 'box', [1.0, 1.5, 0.2], 'bark', { y: 0.75, z: 1.98 });
                doorTrim(p, 'egyptian', tier, 2.05, 1.0, 1.5);
            } else {
                // Two storeys of battered mudbrick, a parapet on the roof terrace and a
                // date palm beside the door.
                part(p, 'frustum', [4.8, 4.4, 4.3, 3.9, 2.8], 'masonry');
                part(p, 'frustum', [2.8, 2.4, 2.5, 2.1, 1.4], 'masonry', { x: -0.8, y: 2.8, z: -0.8 });
                for (const [x, z, w, d] of [[0, 1.9, 4.3, 0.15], [2.1, 0, 0.15, 3.9]]) part(p, 'box', [w, 0.4, d], 'masonry', { x, y: 3.0, z });
                part(p, 'box', [4.4, 0.2, 0.3], 'gold', { y: 2.7, z: 2.0 });
                part(p, 'box', [1.0, 1.6, 0.2], 'bark', { y: 0.8, z: 2.08 });
                doorTrim(p, 'egyptian', tier, 2.15, 1.0, 1.6);
                palmTree(p, 2.6, 1.9, 1, 0.8);
            }
        },
        persian: (p, age, tier) => {
            if (age === 'bronze') {
                // A mudbrick cube under a dome, a glazed band at the roofline.
                part(p, 'box', [4.2, 2.4, 4.0], 'masonry', { y: 1.2 });
                part(p, 'box', [4.3, 0.25, 4.1], 'cloth', { y: 2.3, team: true });
                part(p, 'dome', [1, 12], 'plaster', { y: 2.4, sx: 1.7, sy: 1.25, sz: 1.7 });
                part(p, 'box', [1.0, 1.5, 0.2], 'bark', { y: 0.75, z: 1.98 });
                doorTrim(p, 'persian', tier, 2.05, 1.0, 1.5);
            } else {
                // A badgir: the windcatcher tower over the house, and a glazed dome.
                part(p, 'box', [4.4, 2.8, 4.2], 'masonry', { y: 1.4 });
                part(p, 'box', [1.1, 2.4, 1.1], 'masonry', { x: 1.45, y: 4.0, z: -1.35 });
                for (const [x, z] of [[1.45, -0.78], [1.45, -1.92], [0.88, -1.35], [2.02, -1.35]])
                    part(p, 'box', [x === 1.45 ? 0.5 : 0.1, 0.8, x === 1.45 ? 0.1 : 0.5], 'bark', { x, y: 4.6, z });
                part(p, 'box', [1.3, 0.2, 1.3], 'masonry', { x: 1.45, y: 5.3, z: -1.35 });
                part(p, 'dome', [1, 12], 'cloth', { x: -0.6, y: 2.8, z: 0.3, sx: 1.5, sy: 1.3, sz: 1.5, team: true });
                part(p, 'box', [1.0, 1.6, 0.2], 'bark', { y: 0.8, z: 2.08 });
                doorTrim(p, 'persian', tier, 2.15, 1.0, 1.6);
            }
        },
        yamato: (p, age, tier) => {
            if (age === 'bronze') {
                // A minka on posts: a veranda along the front, a paper door, a steep
                // thatched hip-and-gable roof with the crossed finials.
                [[-1.9, -1.6], [1.9, -1.6], [-1.9, 1.6], [1.9, 1.6]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.1, 0.12, 0.7, 6], 'bark', { x, y: 0.35, z }));
                part(p, 'box', [4.4, 0.2, 3.8], 'wood', { y: 0.75 });
                part(p, 'box', [3.8, 1.6, 3.2], 'wood', { y: 1.65 });
                part(p, 'box', [4.4, 0.12, 0.8], 'wood', { y: 0.8, z: 2.2 });             // the engawa
                part(p, 'box', [1.3, 1.3, 0.08], 'plaster', { y: 1.55, z: 1.62 });       // the shoji door
                part(p, 'box', [0.06, 1.3, 0.1], 'bark', { y: 1.55, z: 1.65 });
                part(p, 'pyramid', [5.2, 4.6, 1.1], 'thatch', { y: 2.4 });
                part(p, 'prism', [3.4, 3.0, 1.5], 'thatch', { y: 3.2 });
                [-1.75, 1.75].forEach(x => {
                    part(p, 'box', [0.1, 0.8, 0.1], 'bark', { x, y: 4.75, rz: 0.45 });
                    part(p, 'box', [0.1, 0.8, 0.1], 'bark', { x, y: 4.75, rz: -0.45 });
                });
            } else {
                // A machiya: dark timber, a row of paper screens, two tiled roofs, the
                // noren curtain over the door in the owner's colour.
                part(p, 'box', [4.4, 0.3, 4.0], 'masonry', { y: 0.15 });
                part(p, 'box', [4.2, 2.2, 3.8], 'bark', { y: 1.4 });
                [-1.35, 0, 1.35].forEach(x => {
                    part(p, 'box', [1.0, 1.4, 0.08], 'plaster', { x, y: 1.2, z: 1.92 });
                    part(p, 'box', [0.05, 1.4, 0.1], 'wood', { x, y: 1.2, z: 1.95 });
                });
                part(p, 'box', [1.1, 0.45, 0.05], 'cloth', { y: 1.75, z: 2.0, team: true });
                part(p, 'pyramid', [5.0, 4.6, 0.8], 'rooftile', { y: 2.5 });
                part(p, 'box', [3.0, 1.0, 2.6], 'bark', { y: 3.4 });
                part(p, 'pyramid', [3.8, 3.4, 1.0], 'rooftile', { y: 3.9 });
            }
        },
        roman: (p, age, tier) => {
            if (age === 'bronze') {
                part(p, 'box', [4.2, 2.3, 3.8], 'plaster', { y: 1.15 });
                part(p, 'pyramid', [4.9, 4.5, 1.1], 'rooftile', { y: 2.3 });
            } else {
                // An insula: two storeys, a balcony, a low hipped tile roof.
                part(p, 'box', [4.4, 0.4, 4.2], 'masonry', { y: 0.2 });
                part(p, 'box', [4.2, 4.0, 3.8], 'plaster', { y: 2.4 });
                part(p, 'box', [3.4, 0.16, 0.8], 'wood', { y: 2.5, z: 2.3 });
                [-1.4, 0, 1.4].forEach(x => part(p, 'box', [0.6, 0.8, 0.12], 'bark', { x, y: 3.3, z: 1.96 }));
                part(p, 'pyramid', [4.9, 4.5, 1.0], 'rooftile', { y: 4.4 });
            }
            part(p, 'box', [1.0, 1.5, 0.22], 'bark', { y: 0.75, z: 1.96 });   // ground to 1.5, under the arch
            doorTrim(p, 'roman', tier, 2.05, 1.0, 1.5);
        },
        viking: (p, age, tier) => {
            // A turf house: low timber walls, the roof down to the ground at the back.
            part(p, 'box', [4.6, age === 'bronze' ? 1.6 : 2.0, 3.6], 'wood', { y: age === 'bronze' ? 0.8 : 1.0 });
            part(p, 'prism', [5.2, 4.6, age === 'bronze' ? 1.9 : 2.3], 'turf', { y: age === 'bronze' ? 1.6 : 2.0 });
            if (age !== 'bronze') for (const x of [-2.6, 2.6]) {
                part(p, 'box', [0.12, 1.3, 0.12], 'wood', { x, y: 4.4, z: 0.3, rx: 0.5 });
                part(p, 'box', [0.12, 1.3, 0.12], 'wood', { x, y: 4.4, z: -0.3, rx: -0.5 });
            }
            part(p, 'box', [1.0, 1.4, 0.22], 'bark', { y: 0.7, z: 1.86 });
            doorTrim(p, 'viking', tier, 1.95, 1.0, 1.4);
        },
        maya: (p, age, tier) => {
            // The na: rounded stucco walls under a tall, steep palm-thatch roof.
            if (age !== 'bronze') part(p, 'frustum', [5.2, 4.4, 4.8, 4.0, 0.5], 'masonry');
            const y0 = age === 'bronze' ? 0 : 0.5;
            part(p, 'cylinder', [1, 1, 2.0, 14], 'plaster', { y: y0 + 1.0, sx: 2.1, sz: 1.6 });
            part(p, 'pyramid', [4.8, 3.8, 3.4], 'thatch', { y: y0 + 2.0 });
            part(p, 'box', [0.9, 1.4, 0.2], 'bark', { y: y0 + 0.7, z: 1.62 });
            // doorTrim measures from the ground: on the Iron-age platform the door's top
            // is y0 higher, and the lintel set for 1.4 lay across the doorway (b1073).
            doorTrim(p, 'maya', tier, 1.7, 0.9, y0 + 1.4);
        }
    };

    // Teepee: hide cone + poles poking out the apex + door flap.
    const teepee = (p, r, h, poles, band = false) => {
        // Join the hide at the door lintel. Its lower edge can follow the
        // hillside without pushing the separate door or trim through the cone.
        const lintel = h * .34, top = lintel + (band ? .45 : 0);
        const radius = y => r * (1 - y/h);
        part(p, 'cylinder', [radius(lintel), r, lintel, 10], 'leather', { y: lintel/2 });
        if (band) part(p, 'cylinder', [radius(top), radius(lintel), top-lintel, 10],
            'cloth', { y: (lintel+top)/2, team: true });
        part(p, 'cylinder', [0, radius(top), h-top, 10], 'leather', { y: (top+h)/2 });
        for (let i = 0; i < poles; i++) {
            const a = (i / poles) * Math.PI * 2 + 0.35;
            part(p, 'cylinder', [0.05, 0.05, h * 0.32, 4], 'bark', {
                x: Math.cos(a) * r * 0.12, y: h + h * 0.06, z: Math.sin(a) * r * 0.12,
                rx: Math.sin(a) * 0.3, rz: -Math.cos(a) * 0.3
            });
        }
        // The +Z cone facet slopes inward: fit the entrance to that plane.
        const slope=r*Math.cos(Math.PI/10)/h, tilt=-Math.atan(slope);
        const doorH=lintel, centerY=doorH/2, centerZ=(h-centerY)*slope+.035;
        part(p,'box',[r*.32,doorH/Math.cos(tilt),.045],'white',
            {y:centerY,z:centerZ,rx:tilt,tint:[.105,.083,.061]});
        // Sewn panel joins run along the ten corners of the hide. Split at
        // the lintel like the hide itself, so the seams meet on sloping sites.
        for (let k=0;k<10;k++) {
            const a=k*Math.PI/5, sa=Math.sin(a), ca=Math.cos(a);
            for (const [lo,hi] of [[0,lintel],[top,h*.965]]) {
                const mid=(lo+hi)/2, reach=radius(mid)+.012;
                part(p,'box',[.046,(hi-lo)*Math.hypot(1,r/h),.035],'bark',{
                    x:ca*reach,y:mid,z:sa*reach,ry:Math.PI/2-a,rx:-Math.atan(r/h),visualOnly:true});
            }
            if(k%2===0) part(p,'cylinder',[.062,.085,.38,5],'bark',{
                x:ca*(r+.05),y:.16,z:sa*(r+.05),visualOnly:true});
        }
        // Folded hide edges run down the same sloping surface.
        for(const side of [-1,1])part(p,'box',[r*.055,doorH/Math.cos(tilt),.065],'leather',
            {x:side*r*.185,y:centerY,z:centerZ+.035,rx:tilt,visualOnly:true,tint:[1.28,1.14,.9]});
    };

    // Dome hut: low round wall under a leather/thatch dome with a smoke cap.
    const domeHut = (p, r, wallH, tex) => {
        part(p, 'cylinder', [r * 0.96, r, wallH, 12], 'wood', { y: wallH / 2 });
        part(p, 'sphere', [1, 12, 8], tex, { y: wallH * 0.9, sx: r, sy: r * 0.72, sz: r });
        part(p, 'cylinder', [0, r * 0.18, r * 0.28, 6], 'bark', { y: wallH * 0.9 + r * 0.7 });
        part(p, 'box', [r * 0.5, wallH * 0.85, 0.16], 'bark', { y: wallH * 0.45, z: r * 0.97 });
    };

    // ANCHORING, because it has now cost two rounds of floating geometry: box, cylinder
    // and sphere are CENTRE-anchored — y is the middle — while prism, pyramid and frustum
    // are BASE-anchored, where y is the bottom face. Place a roof at the height you want
    // its ridge and it hovers; place a plinth at half its height and it sinks. A part
    // whose bottom is above ground with nothing beneath it is a bug you will not see in a
    // part count or a height check — only by looking, or by testing for support.
    const builders = {
        town_center: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            const civ = civOf(o);
            const tier = TIER[age] || 0;
            shadow(p, 8.2);
            if ((age === 'bronze' || age === 'iron') && OWN_TOWN_CENTER[civ]) { OWN_TOWN_CENTER[civ](p, age); return p; }
            if (age === 'stone') {
                // Big Teepee — near-universal; cultures show only a tiny marker.
                teepee(p, 5.2, 7.6, 5, civ === 'persian');
                if (civ === 'egyptian') { // a votive gold pot by the flap
                    part(p, 'sphere', [1, 8, 6], 'gold', { x: 1.9, y: 0.24, z: 4.6, sx: 0.24, sy: 0.24, sz: 0.24 });
                }
                if (civ === 'greek') { // whitewashed threshold stones
                    part(p, 'sphere', [1, 8, 6], 'plaster', { x: -1.8, y: 0.2, z: 4.7, sx: 0.3, sy: 0.2, sz: 0.3 });
                    part(p, 'sphere', [1, 8, 6], 'plaster', { x: -2.4, y: 0.16, z: 4.3, sx: 0.22, sy: 0.16, sz: 0.22 });
                }
                if (civ === 'yamato') { // shimenawa-like rope ring around the tent
                    part(p, 'cylinder', [3.72, 3.72, 0.16, 10], 'bark', { y: 2.3 });
                }
                if (civ === 'roman') { // a standard planted by the flap (b1061)
                    part(p, 'cylinder', [0.06, 0.07, 3.0, 5], 'wood', { x: 2.0, y: 1.5, z: 4.6 });
                    part(p, 'box', [0.7, 0.5, 0.06], 'cloth', { x: 2.0, y: 2.7, z: 4.6, team: true });
                    part(p, 'sphere', [1, 8, 6], 'gold', { x: 2.0, y: 3.1, z: 4.6, sx: 0.18, sy: 0.18, sz: 0.18 });
                }
                if (civ === 'viking') { // a round shield leaning by the door (b1061)
                    part(p, 'cylinder', [0.55, 0.55, 0.1, 12], 'cloth', { x: 1.9, y: 0.55, z: 4.5, rx: 1.3, team: true });
                }
                if (civ === 'maya') { // a carved stela (b1061)
                    part(p, 'box', [0.7, 1.8, 0.3], 'masonry', { x: -2.0, y: 0.9, z: 4.7 });
                }
            } else if (age === 'neolithic') {
                // Community dome hut + the first small trait at the entrance.
                domeHut(p, 4.9, 2.2, 'thatch');
                if (civ === 'egyptian') part(p, 'box', [1.7, 0.24, 0.3], 'gold', { y: 2.1, z: 4.8 });
                if (civ === 'greek') {
                    part(p, 'cylinder', [0.12, 0.15, 1.9, 7], 'plaster', { x: -1.05, y: 0.95, z: 4.75 });
                    part(p, 'cylinder', [0.12, 0.15, 1.9, 7], 'plaster', { x: 1.05, y: 0.95, z: 4.75 });
                }
                if (civ === 'yamato') { // a first small torii
                    part(p, 'cylinder', [0.08, 0.1, 2.1, 5], 'bark', { x: -1.1, y: 1.05, z: 5.7 });
                    part(p, 'cylinder', [0.08, 0.1, 2.1, 5], 'bark', { x: 1.1, y: 1.05, z: 5.7 });
                    part(p, 'box', [3.0, 0.15, 0.2], 'cloth', { y: 2.16, z: 5.7, team: true });
                }
                if (civ === 'persian') part(p, 'cylinder', [4.66, 4.94, 0.34, 12], 'cloth', { y: 1.95, team: true });
                if (civ === 'roman') { // two pillars and a lintel at the door (b1061)
                    [-1.0, 1.0].forEach(x => part(p, 'box', [0.3, 2.0, 0.3], 'plaster', { x, y: 1.0, z: 4.85 }));
                    part(p, 'box', [2.6, 0.3, 0.4], 'cloth', { y: 2.1, z: 4.85, team: true });
                }
                if (civ === 'viking') { // crossed gable boards on the smoke cap (b1061)
                    part(p, 'box', [0.14, 1.4, 0.14], 'wood', { y: 5.6, rz: 0.5 });
                    part(p, 'box', [0.14, 1.4, 0.14], 'wood', { y: 5.6, rz: -0.5 });
                }
                if (civ === 'maya') { // a low stucco platform under the hut (b1061)
                    part(p, 'cylinder', [5.4, 5.6, 0.35, 14], 'masonry', { y: 0.17 });
                }
            } else if (age === 'bronze') {
                // Bronze: each culture raises its own great hall.
                if (civ === 'greek') {
                    // Megaron: stone platform, white hall, columned porch, tiled gable.
                    part(p, 'frustum', [10, 8, 9.4, 7.4, 0.8], 'masonry');
                    part(p, 'box', [7.6, 3.0, 5.2], 'plaster', { y: 2.3 });
                    part(p, 'prism', [8.6, 6.0, 2.2], 'rooftile', { y: 3.8 });
                    [-2.4, -0.8, 0.8, 2.4].forEach(x =>
                        part(p, 'cylinder', [0.22, 0.26, 2.8, 8], 'plaster', { x, y: 2.2, z: 3.5 }));
                    part(p, 'prism', [7.4, 1.8, 1.4], 'plaster', { y: 3.62, z: 3.4 });
                    part(p, 'box', [1.6, 2.0, 0.3], 'bark', { y: 1.8, z: 2.7 });
                } else if (civ === 'yamato') {
                    // Raised hall under double eaves, a torii before the gate.
                    part(p, 'frustum', [10, 8, 9.2, 7.2, 0.7], 'masonry');
                    part(p, 'box', [7.4, 2.8, 5.0], 'wood', { y: 2.1 });
                    part(p, 'pyramid', [10.8, 8.4, 0.9], 'thatch', { y: 3.4 });  // lower eave skirt
                    part(p, 'pyramid', [8.4, 6.2, 2.0], 'thatch', { y: 4.05 }); // upper roof
                    part(p, 'box', [0.12, 1.0, 0.12], 'bark', { y: 6.35, rz: 0.45 });
                    part(p, 'box', [0.12, 1.0, 0.12], 'bark', { y: 6.35, rz: -0.45 });
                    part(p, 'box', [1.7, 2.0, 0.3], 'bark', { y: 1.7, z: 2.58 });
                    doorTrim(p, 'yamato', 2, 2.7, 1.8, 2.2);
                } else if (civ === 'persian') {
                    // Walled mud-brick compound: tapered walls, buttresses, first dome.
                    part(p, 'frustum', [10.5, 8.5, 8.8, 7.0, 3.4], 'masonry');
                    [[-4.7, -3.8], [4.7, -3.8], [-4.7, 3.8], [4.7, 3.8]].forEach(([x, z]) =>
                        part(p, 'cylinder', [0.5, 0.68, 3.8, 7], 'masonry', { x, y: 1.9, z }));
                    part(p, 'box', [6.2, 1.8, 4.4], 'plaster', { y: 4.2 });
                    // On a drum, its tip meeting the finial (b1071): the cone sat on the box at
                    // 5.1-6.6 and the gold ball floated over it at 7.4.
                    part(p, 'cylinder', [1.35, 1.4, 0.6, 9], 'plaster', { y: 5.4 });
                    part(p, 'cylinder', [0, 1.35, 1.5, 9], 'cloth', { y: 6.45, team: true });
                    part(p, 'sphere', [1, 8, 6], 'gold', { y: 7.4, sx: 0.2, sy: 0.2, sz: 0.2 });
                    for (let i = 0; i < 5; i++) {
                        part(p, 'box', [0.55, 0.45, 0.4], 'masonry', { x: -4.0 + i * 2.0, y: 3.6, z: 4.05 });
                    }
                    part(p, 'box', [1.6, 2.4, 0.3], 'wood', { y: 1.3, z: 4.72 });
                    doorTrim(p, 'persian', 2, 4.75, 1.6, 2.5);
                } else if (civ === 'egyptian') {
                    // Temple hall: battered walls, small pylon gate, gold cornice.
                    part(p, 'frustum', [10, 8, 9.0, 7.2, 3.0], 'masonry');
                    part(p, 'box', [6.8, 1.6, 5.0], 'plaster', { y: 3.7 });
                    part(p, 'box', [9.4, 0.28, 0.34], 'gold', { y: 3.05, z: 3.62 });
                    part(p, 'frustum', [1.5, 1.1, 1.0, 0.8, 3.6], 'masonry', { x: -2.1, z: 4.0 });
                    part(p, 'frustum', [1.5, 1.1, 1.0, 0.8, 3.6], 'masonry', { x: 2.1, z: 4.0 });
                    part(p, 'box', [2.9, 0.4, 0.7], 'gold', { y: 3.75, z: 4.0 });
                    part(p, 'box', [1.5, 2.4, 0.3], 'bark', { y: 1.3, z: 4.35 });
                } else {
                    // Generic longhouse (no civ — engine-test).
                    part(p, 'frustum', [11, 8, 10.4, 7.4, 0.6], 'masonry');
                    part(p, 'box', [9.6, 3.2, 5.4], 'wood', { y: 2.2 });
                    part(p, 'prism', [10.6, 6.4, 2.8], 'thatch', { y: 3.8 });
                    part(p, 'box', [10.6, 0.22, 0.22], 'bark', { y: 6.6 });
                    part(p, 'box', [1.8, 2.2, 0.3], 'bark', { y: 1.7, z: 3.32 });
                }
            } else {
                // Iron: four castle archetypes, each unmistakably its culture's.
                if (civ === 'greek') {
                    // KASTRO (rebuilt b1333, the brush-up asp67 asked for: it "could use a brushup
                    // as well"). An acropolis: a limestone ring wall with merlons on a rocky
                    // plinth, a square tower at each corner under a gabled tile roof, a gateway of
                    // two columns under a stone pediment (a propylon) in the front wall, and inside,
                    // on a terrace of its own, a temple with columns all round under a tiled roof
                    // whose gable ends are stone pediments. An altar stands before it. It was a
                    // white block with the temple on its roof. Not the Roman castrum: no gate
                    // towers, no pyramid roofs, no barracks; the temple rules the hill.
                    // The towers stay on the plinth's flat top (its edge is at 5.1).
                    const base = 0.8, wallH = 1.9, top = base + wallH, E = 3.9, t = 0.55;
                    part(p, 'frustum', [11, 11, 10.2, 10.2, base], 'masonry');
                    const wall = (x, z, len, along) => {
                        part(p, 'box', along === 'x' ? [len, wallH, t] : [t, wallH, len], 'masonry', { x, y: base + wallH / 2, z });
                        part(p, 'merlons', [len, Math.max(2, Math.round(len / 0.75)), 0.3, 0.38, t], 'masonry', { x, y: top, z, ry: along === 'x' ? 0 : Math.PI / 2 });
                    };
                    wall(0, -E, 2 * E - 1.6, 'x');
                    for (const s of [-1, 1]) {
                        wall(s * E, 0, 2 * E - 1.6, 'z');
                        wall(s * (E - 0.8 + 1.25) / 2, E, E - 0.8 - 1.25, 'x');   // the front, a corner tower to the gateway
                    }
                    // The corner towers, a storey over the wall, their ridges front to back as the temple's
                    // (b1334, asp67: the towers' roofs must run as the temple's, for the symmetry).
                    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                        part(p, 'box', [1.75, 3.2, 1.75], 'masonry', { x: sx * E, y: base + 1.6, z: sz * E });
                        part(p, 'prism', [2.15, 2.15, 0.85], 'rooftile', { x: sx * E, y: base + 3.2, z: sz * E, ry: Math.PI / 2 });
                    }
                    // The propylon: two columns before the gate, a beam, a pediment of stone over it.
                    [-0.62, 0.62].forEach(x => part(p, 'cylinder', [0.15, 0.18, 1.95, 8], 'plaster', { x, y: base + 0.975, z: E + 0.35 }));
                    part(p, 'box', [2.7, 0.3, 0.9], 'plaster', { y: top + 0.1, z: E + 0.15 });
                    part(p, 'box', [2.2, 0.2, 0.04], 'cloth', { y: top + 0.1, z: E + 0.62, team: true });
                    part(p, 'prism', [0.3, 2.8, 0.55], 'plaster', { y: top + 0.25, z: E + 0.45, ry: Math.PI / 2 });
                    p[p.length - 1].trim = true;   // a stone pediment, not a roof: the Greek pass leaves it stone
                    part(p, 'box', [1.25, 1.7, 0.2], 'wood', { y: base + 0.85, z: E });
                    // The terrace, the temple's three steps, its cella and its columns.
                    const tz = -0.45, step = 0.22, sty = base + 0.6 + 3 * step, colH = 2.0;
                    part(p, 'box', [6.0, 0.6, 6.2], 'masonry', { y: base + 0.3, z: tz });
                    [[4.6, 5.6], [4.2, 5.2], [3.8, 4.8]].forEach(([w, d], k) => part(p, 'box', [w, step, d], 'plaster', { y: base + 0.6 + step * (k + 0.5), z: tz }));
                    part(p, 'box', [2.3, colH, 3.4], 'plaster', { y: sty + colH / 2, z: tz });
                    const cols = [];
                    for (const x of [-1.5, -0.5, 0.5, 1.5]) cols.push([x, tz - 2.05], [x, tz + 2.05]);
                    for (const z of [tz - 0.7, tz + 0.7]) cols.push([-1.5, z], [1.5, z]);
                    cols.forEach(([x, z]) => part(p, 'cylinder', [0.16, 0.19, colH, 8], 'plaster', { x, y: sty + colH / 2, z }));
                    part(p, 'box', [3.8, 0.32, 4.8], 'plaster', { y: sty + colH + 0.16, z: tz });
                    part(p, 'prism', [5.2, 4.2, 1.0], 'plaster', { y: sty + colH + 0.32, z: tz, ry: Math.PI / 2 });
                    // The altar in the court before it.
                    part(p, 'box', [0.9, 0.55, 0.5], 'plaster', { y: base + 0.275, z: 3.15 });
                } else if (civ === 'yamato') {
                    // SHIRO: sloped stone base, stacked white floors, each under a
                    // wider dark-tiled eave, gold shachi on the crest.
                    part(p, 'frustum', [11, 11, 8.8, 8.8, 1.8], 'masonry');
                    part(p, 'box', [7.2, 2.2, 7.2], 'plaster', { y: 2.9 });
                    part(p, 'pyramid', [9.6, 9.6, 1.2], 'rooftile', { y: 4.0 });
                    part(p, 'box', [5.4, 1.9, 5.4], 'plaster', { y: 5.05 });
                    part(p, 'pyramid', [7.4, 7.4, 1.1], 'rooftile', { y: 5.95 });
                    part(p, 'box', [3.9, 1.7, 3.9], 'plaster', { y: 6.85 });
                    part(p, 'pyramid', [5.5, 5.5, 1.7], 'rooftile', { y: 7.65 });
                    part(p, 'box', [0.16, 0.55, 0.16], 'gold', { x: -0.7, y: 9.35, rz: 0.35 });
                    part(p, 'box', [0.16, 0.55, 0.16], 'gold', { x: 0.7, y: 9.35, rz: -0.35 });
                    part(p, 'box', [1.7, 2.0, 0.3], 'wood', { y: 1.6, z: 4.85 });
                    doorTrim(p, 'yamato', 3, 4.95, 1.7, 2.4);
                } else if (civ === 'persian') {
                    // KASBAH (Alamut): one massive tapered fortress body, stepped
                    // merlons, round towers under pointed team-glazed caps, a great
                    // gold-tipped dome over the inner keep.
                    part(p, 'frustum', [11.5, 11.5, 9.0, 9.0, 4.2], 'masonry');
                    [[-4.9, -4.9], [4.9, -4.9], [4.9, 4.9], [-4.9, 4.9]].forEach(([x, z]) => {
                        part(p, 'cylinder', [0.9, 1.15, 5.6, 8], 'masonry', { x, y: 2.8, z });
                        part(p, 'cylinder', [0, 1.05, 1.5, 8], 'cloth', { x, y: 6.35, z, team: true });
                    });
                    for (let i = 0; i < 5; i++) {
                        part(p, 'box', [0.6, 0.5, 0.4], 'masonry', { x: -4.0 + i * 2.0, y: 4.45, z: 4.35 });
                    }
                    part(p, 'box', [4.2, 2.0, 4.2], 'plaster', { y: 5.2 });
                    part(p, 'cylinder', [1.7, 1.9, 1.0, 9], 'cloth', { y: 6.7, team: true });
                    part(p, 'cylinder', [0, 1.7, 1.9, 9], 'cloth', { y: 8.15, team: true });
                    part(p, 'sphere', [1, 8, 6], 'gold', { y: 9.3, sx: 0.28, sy: 0.28, sz: 0.28 });
                    part(p, 'box', [1.6, 3.0, 0.4], 'wood', { y: 1.5, z: 5.4 });
                    doorTrim(p, 'persian', 3, 5.45, 1.6, 3.1);
                } else if (civ === 'egyptian') {
                    // MENNU: a temple-fortress — twin battered pylons bridge a gold
                    // lintel over the gate, battered enclosure walls behind, gold
                    // pyramidion over the sanctuary, obelisks flanking the approach.
                    part(p, 'frustum', [11, 9, 9.4, 7.6, 3.6], 'masonry', { z: -0.9 });
                    part(p, 'box', [6.6, 1.8, 4.8], 'plaster', { y: 4.4, z: -0.9 });
                    part(p, 'pyramid', [2.4, 2.4, 1.5], 'gold', { y: 5.3, z: -0.9 });
                    part(p, 'frustum', [3.0, 1.6, 2.2, 1.2, 5.4], 'masonry', { x: -2.8, z: 3.4 });
                    part(p, 'frustum', [3.0, 1.6, 2.2, 1.2, 5.4], 'masonry', { x: 2.8, z: 3.4 });
                    part(p, 'box', [3.2, 0.5, 0.9], 'gold', { y: 4.95, z: 3.4 });
                    part(p, 'box', [1.6, 2.6, 0.34], 'bark', { y: 1.4, z: 4.1 });
                    [[-5.4, 4.4], [5.4, 4.4]].forEach(([x, z]) => {
                        part(p, 'frustum', [0.66, 0.66, 0.32, 0.32, 4.2], 'masonry', { x, z });
                        part(p, 'pyramid', [0.42, 0.42, 0.55], 'gold', { x, y: 4.2, z });
                    });
                } else {
                    // Generic castle (no civ — engine-test).
                    part(p, 'frustum', [11, 11, 9.8, 9.8, 0.9], 'masonry');
                    part(p, 'box', [8.2, 3.6, 8.2], 'masonry', { y: 2.7 });
                    [[-4.1, -4.1], [4.1, -4.1], [4.1, 4.1], [-4.1, 4.1]].forEach(([x, z]) => {
                        part(p, 'cylinder', [0.95, 1.1, 5.2, 8], 'masonry', { x, y: 2.6, z });
                        part(p, 'cylinder', [0, 1.15, 1.5, 8], 'rooftile', { x, y: 5.95, z });
                    });
                    part(p, 'box', [3.6, 2.6, 3.6], 'masonry', { y: 5.8 });
                    part(p, 'pyramid', [4.2, 4.2, 1.6], 'rooftile', { y: 7.1 });
                    part(p, 'pyramid', [1.6, 1.6, 1.1], 'gold', { y: 8.7 });
                    part(p, 'box', [1.9, 2.2, 0.3], 'wood', { y: 1.9, z: 4.12 });
                }
            }
            return p;
        },
        house: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            const civ = civOf(o);
            const tier = TIER[age] || 0;
            shadow(p, 4.4);
            if ((age === 'bronze' || age === 'iron') && OWN_HOUSE[civ]) { OWN_HOUSE[civ](p, age, tier); return p; }
            if (age === 'stone') {
                teepee(p, 2.6, 4.3, 4); // universal — culture hasn't reached the hearth yet
            } else if (age === 'neolithic') {
                domeHut(p, 2.5, 1.4, 'leather');
            } else if (age === 'bronze') {
                part(p, 'box', [4.2, 2.2, 3.8], 'wood', { y: 1.1 });
                [[-1.95, -1.75], [1.95, -1.75], [-1.95, 1.75], [1.95, 1.75]].forEach(([x, z]) =>
                    part(p, 'box', [0.26, 2.3, 0.26], 'bark', { x, y: 1.15, z }));
                part(p, 'prism', [5.2, 4.6, 1.9], 'thatch', { y: 2.2 });
                part(p, 'box', [1.1, 1.5, 0.22], 'bark', { y: 0.75, z: 1.96 });
                doorTrim(p, civ, tier, 2.0, 1.1, 1.6);
                if (civ === 'yamato') {
                    [-2.55, 2.55].forEach(x => {
                        part(p, 'box', [0.1, 0.7, 0.1], 'bark', { x, y: 4.15, rz: 0.45 });
                        part(p, 'box', [0.1, 0.7, 0.1], 'bark', { x, y: 4.15, rz: -0.45 });
                    });
                }
            } else {
                part(p, 'box', [4.9, 0.5, 4.5], 'masonry', { y: 0.25 }); // plinth
                part(p, 'box', [4.6, 2.5, 4.2], 'plaster', { y: 1.65 });
                part(p, 'box', [1.2, 1.7, 0.25], 'wood', { y: 1.15, z: 2.16 });
                part(p, 'prism', [5.6, 5.0, 2.0], 'rooftile', { y: 2.9 });
                doorTrim(p, civ, tier, 2.3, 1.2, 1.8);
                if (civ === 'yamato') {
                    [-2.75, 2.75].forEach(x => {
                        part(p, 'box', [0.1, 0.7, 0.1], 'bark', { x, y: 4.95, rz: 0.45 });
                        part(p, 'box', [0.1, 0.7, 0.1], 'bark', { x, y: 4.95, rz: -0.45 });
                    });
                }
            }
            return p;
        },
        barracks: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            shadow(p, 6.6);
            if (age === 'stone') {
                // War camp: a big hide A-tent over a ridge pole, a rack of spears
                // leaning beside it, sharpened stakes marking the muster ground.
                part(p, 'prism', [7.2, 5.6, 3.0], 'leather', { y: 0 });
                part(p, 'box', [7.6, 0.18, 0.18], 'bark', { y: 3.02 });
                part(p, 'cylinder', [0.05, 0.05, 2.6, 4], 'bark', { x: 4.6, y: 1.3, z: 1.2, rz: 0.35 });
                part(p, 'cylinder', [0.05, 0.05, 2.6, 4], 'bark', { x: 4.4, y: 1.3, z: 0.2, rz: -0.3 });
                part(p, 'cylinder', [0.05, 0.05, 2.6, 4], 'bark', { x: 4.7, y: 1.3, z: -0.8, rz: 0.2 });
                [[-4.3, 2.6], [-4.6, 1.2], [-4.4, -0.4]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.02, 0.11, 1.5, 5], 'bark', { x, y: 0.75, z }));
            } else if (age === 'neolithic') {
                // War lodge: lashed log walls under thatch, a palisade row out front.
                part(p, 'box', [7.6, 2.4, 5.6], 'wood', { y: 1.2 });
                part(p, 'box', [7.76, 0.2, 5.76], 'bark', { y: 0.9 });
                part(p, 'prism', [8.6, 6.4, 2.2], 'thatch', { y: 2.4 });
                part(p, 'box', [2.2, 2.0, 0.3], 'bark', { y: 1.0, z: 2.86 });
                [[-2.4, 3.6], [-1.2, 3.8], [1.2, 3.8], [2.4, 3.6]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.03, 0.13, 1.7, 5], 'bark', { x, y: 0.85, z }));
            } else if (age === 'bronze') {
                // Training hall: timber on a stone footing, a practice dummy in the yard.
                part(p, 'box', [8, 1.0, 6], 'masonry', { y: 0.5 });
                part(p, 'box', [7.6, 2.4, 5.6], 'wood', { y: 2.2 });
                part(p, 'prism', [8.8, 6.6, 2.3], 'thatch', { y: 3.4 });
                part(p, 'box', [2.4, 2.2, 0.3], 'bark', { y: 1.5, z: 2.86 });
                part(p, 'cylinder', [0.09, 0.11, 2.2, 5], 'bark', { x: 4.9, y: 1.1, z: 1.4 });
                part(p, 'box', [1.5, 0.14, 0.14], 'wood', { x: 4.9, y: 1.7, z: 1.4 });
                part(p, 'sphere', [1, 8, 6], 'thatch', { x: 4.9, y: 2.4, z: 1.4, sx: 0.28, sy: 0.3, sz: 0.28 });
            } else {
                // Iron: the stone garrison — masonry hall under fired tile, a
                // gold-rimmed shield with crossed swords over the gate, spears
                // racked by the door.
                part(p, 'box', [8, 3.2, 6], 'masonry', { y: 1.6 });
                part(p, 'box', [2.4, 2.3, 0.3], 'wood', { y: 1.15, z: 3.05 });
                part(p, 'prism', [8.8, 6.8, 2.4], 'rooftile', { y: 3.2 });
                part(p, 'cylinder', [0.55, 0.55, 0.1, 10], 'gold', { y: 2.72, z: 3.08, rx: Math.PI / 2 });
                part(p, 'box', [0.09, 1.3, 0.09], 'iron', { y: 2.72, z: 3.16, rz: 0.6 });
                part(p, 'box', [0.09, 1.3, 0.09], 'iron', { y: 2.72, z: 3.16, rz: -0.6 });
                part(p, 'cylinder', [0.05, 0.05, 2.4, 4], 'bark', { x: -3.2, y: 1.2, z: 3.3, rz: 0.3 });
                part(p, 'cylinder', [0.05, 0.05, 2.4, 4], 'bark', { x: -3.5, y: 1.2, z: 3.3, rz: -0.25 });
            }
            return p;
        },
        stable: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            shadow(p, 6.2);
            const corral = () => { // hitching rail beside the stable; front approach stays open
                [-2.2, 0, 2.2].forEach(z =>
                    part(p, 'cylinder', [0.09, 0.11, 1.1, 5], 'bark', { x:-4.1, y: 0.55, z }));
                part(p, 'box', [0.16, 0.16, 4.8], 'wood', { x:-4.1, y: 0.95 });
            };
            if (age === 'stone') {
                // Hitching camp: a hide lean-to, the rail, and a water trough.
                part(p, 'prism', [6.0, 4.6, 2.4], 'leather', { y: 0, x: -0.6 });
                part(p, 'box', [6.4, 0.16, 0.16], 'bark', { x: -0.6, y: 2.42 });
                corral();
                part(p, 'box', [1.5, 0.4, 0.7], 'bark', { x: 2.9, y: 0.2, z: 2.2 });
            } else if (age === 'neolithic') {
                // Log stable under thatch, corral out front.
                part(p, 'box', [6.6, 2.2, 4.6], 'wood', { y: 1.1 });
                part(p, 'box', [6.76, 0.2, 4.76], 'bark', { y: 0.85 });
                part(p, 'prism', [7.4, 5.4, 1.8], 'thatch', { y: 2.2 });
                corral();
            } else if (age === 'bronze') {
                // Timber stable with hay and trough (the classic look).
                part(p, 'box', [7, 2.6, 5], 'wood', { y: 1.3 });
                part(p, 'prism', [7.8, 5.8, 1.9], 'thatch', { y: 2.6 });
                corral();
                part(p, 'cylinder', [0.5, 0.5, 0.9, 8], 'thatch', { x: 4.3, y: 0.5, z: 1.6, rx: Math.PI / 2 }); // hay bale
                part(p, 'box', [1.5, 0.4, 0.7], 'bark', { x: 4.4, y: 0.2, z: -0.6 });
            } else {
                // Iron: masonry stable under fired tile, full yard.
                part(p, 'box', [7, 2.6, 5], 'masonry', { y: 1.3 });
                part(p, 'box', [1.9, 1.9, 0.28], 'wood', { y: 0.95, z: 2.55 });
                part(p, 'prism', [7.8, 5.8, 2.0], 'rooftile', { y: 2.6 });
                corral();
                part(p, 'cylinder', [0.5, 0.5, 0.9, 8], 'thatch', { x: 4.3, y: 0.5, z: 1.6, rx: Math.PI / 2 });
                part(p, 'box', [1.5, 0.4, 0.7], 'bark', { x: 4.4, y: 0.2, z: -0.6 });
            }
            if(age==='neolithic' || age==='bronze') {
                const z=age==='neolithic'?2.35:2.55;
                part(p,'box',[1.9,1.9,.28],'bark',{y:.95,z});
            }
            return p;
        },
        archery_range: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            shadow(p, 5.8);
            const target = (x = 4.4) => { // ringed target on a post — the range's signature
                part(p, 'cylinder', [0.1, 0.12, 2.2, 5], 'bark', { x, y: 1.1 });
                part(p, 'cylinder', [0.75, 0.75, 0.1, 12], 'plaster', { x, y: 2.5, z: 0.06, rx: Math.PI / 2 });
                part(p, 'cylinder', [0.48, 0.48, 0.1, 12], 'awning', { x, y: 2.5, z: 0.12, rx: Math.PI / 2 });
                part(p, 'cylinder', [0.2, 0.2, 0.1, 10], 'gold', { x, y: 2.5, z: 0.18, rx: Math.PI / 2 });
            };
            if (age === 'stone') {
                // Practice ground: a hide shelter and the target — no hall yet.
                part(p, 'prism', [5.2, 4.2, 2.2], 'leather', { y: 0, x: -1.2 });
                part(p, 'box', [5.6, 0.15, 0.15], 'bark', { x: -1.2, y: 2.22 });
                target(3.8);
                part(p, 'cylinder', [0.05, 0.05, 2.4, 4], 'bark', { x: -3.9, y: 1.2, z: 2.2, rz: 0.3 }); // leaning bow staves
                part(p, 'cylinder', [0.05, 0.05, 2.4, 4], 'bark', { x: -4.1, y: 1.2, z: 2.0, rz: -0.25 });
            } else if (age === 'neolithic') {
                // Log cabin range under thatch.
                part(p, 'box', [5.6, 2.2, 4.6], 'wood', { y: 1.1 });
                part(p, 'box', [5.76, 0.2, 4.76], 'bark', { y: 0.85 });
                part(p, 'pyramid', [6.6, 5.6, 2.0], 'thatch', { y: 2.2 });
                target();
            } else if (age === 'bronze') {
                // Timber range hall.
                part(p, 'box', [6, 2.4, 5], 'wood', { y: 1.2 });
                part(p, 'pyramid', [7, 6, 2.2], 'thatch', { y: 2.4 });
                target();
            } else {
                // Iron: masonry hall under fired tile.
                part(p, 'box', [6, 2.4, 5], 'masonry', { y: 1.2 });
                part(p, 'box', [1.7, 1.8, 0.28], 'wood', { y: 0.9, z: 2.55 });
                part(p, 'pyramid', [7, 6, 2.2], 'rooftile', { y: 2.4 });
                target();
            }
            if(age==='neolithic' || age==='bronze') {
                const z=age==='neolithic'?2.35:2.55;
                part(p,'box',[1.7,1.8,.28],'bark',{y:.9,z});
            }
            return p;
        },
        // The academy: where a civilization keeps and grows what it knows. It used to be
        // a market — stalls, awnings, sacks, barrels — because that is what the building
        // was called until v512. Nothing here trades; the progression is from talking to
        // writing to teaching, and the iron form diverges per culture the way the temple
        // does, because a school is the most culturally specific thing a people builds.
        // Tallest point is 5.10 (Yamato iron), measured from real vertices rather than
        // guessed from arguments — H.academy in gamerenderer promises exactly that to the
        // construction shell.
        academy: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            const civ = civOf(o);
            shadow(p, 6.6);
            if (age === 'stone' || age === 'neolithic') {
                // Teaching circle: swept ground, a speaker's slab, seats in a ring, shade
                // over the speaker, and a notched tally post — the first record kept.
                part(p, 'disc', [4.9, 20], 'field_dirt', { y: 0.05 });
                part(p, 'box', [1.9, 0.3, 1.3], 'rock', { y: 0.15 });
                for (let i = 0; i < 6; i++) {
                    const a2 = (i / 6) * Math.PI * 2 + 0.4;
                    part(p, 'sphere', [1, 8, 6], 'rock', { x: Math.cos(a2) * 3.5, y: 0.26,
                        z: Math.sin(a2) * 3.5, sx: 0.56, sy: 0.34, sz: 0.56 });
                }
                part(p, 'cylinder', [0.09, 0.12, 2.5, 5], 'bark', { x: -1.6, y: 1.25, z: -1.0 });
                part(p, 'cylinder', [0.09, 0.12, 2.5, 5], 'bark', { x: 1.6, y: 1.25, z: -1.0 });
                part(p, 'box', [3.8, 0.12, 2.1], 'leather', { y: 2.54, z: -0.5, rx: 0.12 });
                part(p, 'cylinder', [0.13, 0.16, 2.2, 6], 'bark', { x: 3.1, y: 1.1, z: 2.1 });
                [0.8, 1.2, 1.6, 2.0].forEach(y =>
                    part(p, 'box', [0.44, 0.07, 0.07], 'wood', { x: 3.1, y, z: 2.1 }));
                if (age === 'neolithic') {
                    // Clay tablets drying on a rack, once there is something worth keeping.
                    part(p, 'cylinder', [0.07, 0.07, 0.62, 4], 'bark', { x: -3.6, y: 0.31, z: 1.9 });
                    part(p, 'cylinder', [0.07, 0.07, 0.62, 4], 'bark', { x: -2.4, y: 0.31, z: 1.9 });
                    part(p, 'box', [1.6, 0.1, 0.9], 'wood', { x: -3.0, y: 0.63, z: 1.9 });
                    part(p, 'box', [0.52, 0.09, 0.36], 'plaster', { x: -3.3, y: 0.73, z: 1.88 });
                    part(p, 'box', [0.52, 0.09, 0.36], 'plaster', { x: -2.7, y: 0.73, z: 1.94, ry: 0.3 });
                }
            } else if (age === 'bronze') {
                // Scribe's hall: a timber hall on a plinth, a reading porch along the
                // front, desks out in the light, and a gnomon — the first instrument.
                part(p, 'box', [5.8, 0.34, 6.6], 'masonry', { y: 0.17 });   // deep enough to carry the porch
                part(p, 'box', [5.0, 2.2, 4.3], 'wood', { y: 1.44 });
                part(p, 'prism', [5.9, 5.1, 1.7], 'thatch', { y: 2.54 });
                [-2.0, -0.7, 0.7, 2.0].forEach(x =>
                    part(p, 'cylinder', [0.12, 0.14, 2.1, 6], 'bark', { x, y: 1.39, z: 2.85 }));
                part(p, 'box', [4.6, 0.16, 0.9], 'wood', { y: 2.5, z: 2.85 });
                part(p, 'box', [1.3, 1.7, 0.22], 'bark', { y: 1.19, z: 2.18 });
                // Two low desks, a stack of tablets on one of them.
                [-1.5, 1.5].forEach(x => {
                    part(p, 'box', [1.5, 0.12, 0.85], 'wood', { x, y: 0.72, z: 3.9, rx: -0.18 });
                    part(p, 'cylinder', [0.07, 0.07, 0.66, 4], 'bark', { x: x - 0.6, y: 0.33, z: 3.9 });
                    part(p, 'cylinder', [0.07, 0.07, 0.66, 4], 'bark', { x: x + 0.6, y: 0.33, z: 3.9 });
                });
                part(p, 'box', [0.52, 0.16, 0.36], 'plaster', { x: 1.4, y: 0.86, z: 3.85 });
                // Gnomon: a rod on a marked disc, telling the hour by its shadow.
                part(p, 'cylinder', [0.62, 0.62, 0.12, 12], 'plaster', { x: -3.4, y: 0.06, z: 0.4 });
                part(p, 'cylinder', [0.045, 0.055, 1.5, 4], 'bark', { x: -3.4, y: 0.87, z: 0.4, rz: 0.22 });
                // No door trim (b1074): the porch is this academy's entrance, and under its
                // roof there is no room for one over the 2.04-high door. Set from the ground
                // (1.7) every culture's trim lay across the door; set from the door's top,
                // pediments, arches and posts went through the porch roof.
            } else {
                // Iron: a real academy. Stone stylobate and hall are shared; the portico
                // above them is where the cultures part company.
                part(p, 'frustum', [8.2, 6.8, 7.6, 6.2, 0.8], 'masonry');
                part(p, 'box', [5.0, 2.6, 4.2], 'plaster', { y: 2.1 });
                part(p, 'box', [1.4, 1.9, 0.26], 'bark', { y: 1.75, z: 2.16 });
                if (civ === 'greek') {
                    // Stoa: a colonnade across the front under a pediment, and the
                    // curved exedra bench where the arguing actually happens.
                    part(p, 'prism', [6.2, 5.0, 1.5], 'plaster', { y: 3.4 });
                    [-2.1, -0.7, 0.7, 2.1].forEach(x =>
                        part(p, 'cylinder', [0.24, 0.28, 2.9, 9], 'plaster', { x, y: 2.25, z: 2.85 }));
                    // Entablature over the columns, not a second pediment above the ridge:
                    // prism is BASE-anchored, so a pediment placed by eye floated over the
                    // roof like a spare gable. The colonnade carries a beam, as it should.
                    part(p, 'box', [6.0, 0.36, 0.62], 'plaster', { y: 3.56, z: 2.85 });
                    part(p, 'box', [6.0, 0.16, 0.3], 'masonry', { y: 3.8, z: 2.9 });
                    for (let i = 0; i < 5; i++) {
                        const a2 = -0.9 + i * 0.45;
                        part(p, 'box', [0.9, 0.34, 0.5], 'masonry',
                            { x: Math.sin(a2) * 3.7, y: 0.17, z: 4.2 + Math.cos(a2) * 0.5, ry: -a2 });
                    }
                } else if (civ === 'egyptian') {
                    // House of Life: battered walls, a gold cornice, papyrus-bundle
                    // columns, and an obelisk cut with the record outside the door.
                    part(p, 'box', [5.6, 0.26, 4.8], 'gold', { y: 3.5 });
                    part(p, 'box', [5.2, 0.9, 4.4], 'masonry', { y: 3.9 });
                    [-2.0, 0, 2.0].forEach(x => {
                        part(p, 'cylinder', [0.3, 0.34, 2.7, 8], 'masonry', { x, y: 2.15, z: 2.9 });
                        part(p, 'frustum', [0.9, 0.9, 0.48, 0.48, 0.5], 'gold', { x, y: 3.5, z: 2.9 });
                    });
                    part(p, 'box', [3.4, 0.3, 1.2], 'masonry', { y: 4.05, z: 2.9 });
                    part(p, 'frustum', [0.72, 0.72, 0.42, 0.42, 3.0], 'masonry', { x: -3.5, y: 0, z: 3.3 });
                    part(p, 'pyramid', [0.46, 0.46, 0.5], 'gold', { x: -3.5, y: 3.0, z: 3.3 });
                } else if (civ === 'persian') {
                    // Talar pavilion: a slender columned porch, a glazed band in the
                    // player's colour and a low dome.
                    part(p, 'box', [5.2, 0.3, 4.4], 'cloth', { y: 3.5, team: true });
                    part(p, 'sphere', [1, 14, 10], 'rooftile', { y: 3.62, sx: 2.5, sy: 1.35, sz: 2.2 });
                    part(p, 'cylinder', [0.16, 0.2, 3.0, 10], 'plaster', { x: -2.2, y: 2.3, z: 3.0 });
                    part(p, 'cylinder', [0.16, 0.2, 3.0, 10], 'plaster', { x: -0.75, y: 2.3, z: 3.0 });
                    part(p, 'cylinder', [0.16, 0.2, 3.0, 10], 'plaster', { x: 0.75, y: 2.3, z: 3.0 });
                    part(p, 'cylinder', [0.16, 0.2, 3.0, 10], 'plaster', { x: 2.2, y: 2.3, z: 3.0 });
                    part(p, 'box', [5.2, 0.3, 0.9], 'cloth', { y: 3.9, z: 3.0, team: true });
                } else if (civ === 'yamato') {
                    // Yamato: post-and-beam under a deep hipped roof, a torii at the path
                    // and a stone lantern — you arrive through a gate, not a door.
                    part(p, 'pyramid', [7.0, 6.0, 1.7], 'rooftile', { y: 3.4 });
                    part(p, 'box', [6.4, 0.2, 5.4], 'wood', { y: 3.34 });
                    [-2.4, 2.4].forEach(x =>
                        part(p, 'cylinder', [0.17, 0.19, 3.0, 6], 'bark', { x, y: 2.3, z: 2.9 }));
                    part(p, 'box', [5.6, 0.2, 0.24], 'bark', { y: 3.7, z: 2.9 });
                    part(p, 'box', [5.0, 0.14, 0.18], 'cloth', { y: 3.3, z: 2.95, team: true });
                    [-1.15, 1.15].forEach(x =>
                        part(p, 'cylinder', [0.1, 0.12, 2.4, 5], 'bark', { x, y: 1.2, z: 4.5 }));
                    part(p, 'box', [3.1, 0.17, 0.22], 'cloth', { y: 2.44, z: 4.5, team: true });
                    part(p, 'box', [2.5, 0.13, 0.17], 'bark', { y: 2.06, z: 4.5 });
                    part(p, 'cylinder', [0.2, 0.26, 0.7, 6], 'rock', { x: 3.3, y: 0.35, z: 3.6 });
                    part(p, 'box', [0.6, 0.5, 0.6], 'plaster', { x: 3.3, y: 0.95, z: 3.6 });
                    part(p, 'pyramid', [0.85, 0.85, 0.4], 'rock', { x: 3.3, y: 1.2, z: 3.6 });
                } else if (civ === 'roman') {
                    // A basilica library (b1061): the hall lengthened under a tiled gable,
                    // arched windows along it, an apse at the back.
                    part(p, 'box', [7.0, 2.6, 4.2], 'plaster', { y: 2.1 });
                    part(p, 'prism', [7.6, 5.0, 1.5], 'rooftile', { y: 3.4 });
                    for (const x of [-2.6, -1.3, 1.3, 2.6]) part(p, 'box', [0.5, 1.2, 0.12], 'bark', { x, y: 2.5, z: 2.12 });
                    part(p, 'cylinder', [1.8, 1.8, 2.6, 12], 'plaster', { y: 2.1, z: -2.1 });
                    part(p, 'dome', [1, 12], 'rooftile', { y: 3.4, z: -2.1, sx: 1.85, sy: 1.0, sz: 1.85 });
                    part(p, 'box', [7.2, 0.3, 0.3], 'cloth', { y: 3.3, z: 2.2, team: true });
                } else if (civ === 'viking') {
                    // The rune-masters' hall (b1061): a steep shingled hall inside a ring
                    // of standing runestones.
                    part(p, 'prism', [5.6, 5.0, 2.8], 'bark', { y: 3.4 });
                    for (const x of [-2.8, 2.8]) {
                        part(p, 'box', [0.16, 1.6, 0.16], 'wood', { x, y: 6.4, z: 0.4, rx: 0.5 });
                        part(p, 'box', [0.16, 1.6, 0.16], 'wood', { x, y: 6.4, z: -0.4, rx: -0.5 });
                    }
                    for (let i = 0; i < 7; i++) {
                        const a = (i / 7) * Math.PI * 2 + 0.2;
                        part(p, 'box', [0.7, 1.6, 0.3], 'rock', { x: Math.sin(a) * 4.6, y: 0.8, z: Math.cos(a) * 3.9, ry: a });
                        part(p, 'box', [0.5, 0.12, 0.32], 'cloth', { x: Math.sin(a) * 4.6, y: 1.1, z: Math.cos(a) * 3.9, ry: a, team: true });
                    }
                } else if (civ === 'maya') {
                    // The observatory (b1061): a round tower on the hall, its dome slit
                    // toward the sky.
                    part(p, 'frustum', [5.4, 4.6, 5.0, 4.2, 0.4], 'masonry', { y: 3.4 });
                    part(p, 'cylinder', [1.7, 1.8, 2.4, 14], 'plaster', { y: 5.0 });
                    part(p, 'dome', [1, 14], 'plaster', { y: 6.2, sx: 1.75, sy: 1.5, sz: 1.75 });
                    part(p, 'box', [0.35, 0.9, 0.2], 'bark', { y: 6.9, z: 1.3, rx: -0.5 });
                    part(p, 'cylinder', [1.85, 1.85, 0.3, 14], 'cloth', { y: 6.25, team: true });
                } else {
                    // Any other culture, until it has a design of its own (b1056): a plain
                    // portico under a gable with a band in the player's colour. Yamato's
                    // academy stood here, so every unknown civilization built a torii.
                    part(p, 'prism', [6.0, 5.0, 1.4], 'rooftile', { y: 3.4 });
                    [-2.0, 2.0].forEach(x =>
                        part(p, 'cylinder', [0.2, 0.22, 2.9, 8], 'plaster', { x, y: 2.25, z: 2.85 }));
                    part(p, 'box', [5.4, 0.3, 0.5], 'cloth', { y: 3.55, z: 2.85, team: true });
                }
                doorTrim(p, civ, 3, 2.2, 1.4, 0.8 + 1.9);   // the door's top over its stylobate (b1074: was 1.9, across the door)
            }
            return p;
        },
        farm: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            if (age === 'stone') {
                // Bare turned dirt patch — no posts, just soil and clods.
                part(p, 'box', [6.4, 0.2, 6.4], 'field_dirt', { y: 0.1 });
            } else if (age === 'neolithic') {
                // Unorganized crops with rough corner stakes.
                part(p, 'box', [7, 0.22, 7], 'field_patchy', { y: 0.11 });
                [[-3.3, -3.3], [3.3, -3.3], [3.3, 3.3], [-3.3, 3.3]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.08, 0.1, 0.9, 5], 'bark', { x, y: 0.45, z }));
            } else if (age === 'bronze') {
                // Scattered plants on furrowed soil (b1006): rice for Yamato, maize for the
                // Maya (b1064), wheat elsewhere.
                const crop = o.civ === 'yamato' ? 'rice' : o.civ === 'maya' ? 'maize' : 'wheat';
                // A rice paddy is wet: darker soil under the green.
                part(p, 'box', [7, 0.22, 7], 'field_furrows', { y: 0.11, tint: crop === 'rice' ? [0.72, 0.74, 0.76] : null });
                part(p, 'crops', ['scatter', crop, 7], 'crop_' + crop, { y: 0.22 });
                [[-3.3, -3.3], [3.3, -3.3], [3.3, 3.3], [-3.3, 3.3]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.08, 0.1, 0.9, 5], 'bark', { x, y: 0.45, z }));
            } else {
                // Iron: an evenly filled field (rice for Yamato, maize for the Maya, wheat
                // elsewhere) with a full fence, a water barrel and a leaning tool by the gate.
                const crop = o.civ === 'yamato' ? 'rice' : o.civ === 'maya' ? 'maize' : 'wheat';
                part(p, 'box', [7, 0.24, 7], 'field_furrows', { y: 0.12, tint: crop === 'rice' ? [0.72, 0.74, 0.76] : null });
                part(p, 'crops', ['rows', crop, 11], 'crop_' + crop, { y: 0.24 });
                const F = 3.5;
                [[-F, -F], [0, -F], [F, -F], [-F, 0], [F, 0], [-F, F], [0, F], [F, F]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.08, 0.1, 1.0, 5], 'bark', { x, y: 0.5, z }));
                part(p, 'box', [7, 0.12, 0.12], 'wood', { y: 0.82, z: -F });
                part(p, 'box', [7, 0.12, 0.12], 'wood', { y: 0.82, z: F });
                part(p, 'box', [0.12, 0.12, 7], 'wood', { x: -F, y: 0.82 });
                part(p, 'box', [0.12, 0.12, 7], 'wood', { x: F, y: 0.82 });
                part(p, 'cylinder', [0.42, 0.42, 0.8, 9], 'wood', { x: F + 0.8, y: 0.4, z: F * 0.4 });
                part(p, 'cylinder', [0.04, 0.04, 1.5, 4], 'bark', { x: F + 0.7, y: 0.7, z: -F * 0.4, rz: 0.5 });
            }
            return p;
        },
        tower: (o = {}) => {
            const p = [];
            const age = ageOf(o);
            shadow(p, 3.8);
            if (age === 'stone') {
                // Wood-beam high seat: four legs, platform, guard rail — no roof.
                [[-1.1, -1.1], [1.1, -1.1], [1.1, 1.1], [-1.1, 1.1]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.13, 0.17, 5.2, 5], 'bark', { x, y: 2.6, z }));
                part(p, 'box', [2.4, 0.16, 0.16], 'wood', { y: 1.7, z: 1.1 });
                part(p, 'box', [3.0, 0.3, 3.0], 'wood', { y: 5.35 });
                [[-1.35, -1.35], [1.35, -1.35], [1.35, 1.35], [-1.35, 1.35]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.07, 0.07, 0.9, 4], 'bark', { x, y: 5.9, z }));
                part(p, 'box', [3.0, 0.1, 0.1], 'wood', { y: 6.3, z: -1.35 });
            } else if (age === 'neolithic') {
                // Crude log tower: rough timber stack with lashings + open lookout.
                part(p, 'box', [2.5, 4.6, 2.5], 'wood', { y: 2.3 });
                [1.0, 2.2, 3.4].forEach(y =>
                    part(p, 'box', [2.66, 0.2, 2.66], 'bark', { y }));
                part(p, 'box', [3.1, 0.3, 3.1], 'wood', { y: 4.75 });
                [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.08, 0.08, 0.9, 4], 'bark', { x, y: 5.3, z }));
            } else if (age === 'bronze') {
                // Timber tower on a stone footing, thatch cap.
                part(p, 'box', [3.2, 1.2, 3.2], 'masonry', { y: 0.6 });
                part(p, 'box', [2.4, 4.4, 2.4], 'wood', { y: 3.4 });
                part(p, 'box', [2.56, 0.18, 2.56], 'bark', { y: 3.2 });
                part(p, 'box', [3.1, 0.3, 3.1], 'wood', { y: 5.75 });
                part(p, 'pyramid', [3.4, 3.4, 1.5], 'thatch', { y: 5.9 });
                part(p, 'box', [0.4, 1.1, 0.2], 'bark', { y: 3.7, z: 1.22 });
                const civB = civOf(o);
                if (civB === 'egyptian') part(p, 'box', [2.7, 0.2, 2.7], 'gold', { y: 5.52 });
                if (civB === 'greek') part(p, 'box', [2.7, 0.24, 2.7], 'plaster', { y: 5.52 });
                if (civB === 'persian') part(p, 'box', [2.7, 0.24, 2.7], 'cloth', { y: 5.52, team: true });
                if (civB === 'yamato') part(p, 'pyramid', [4.0, 4.0, 0.6], 'thatch', { y: 5.45 }); // second eave layer
            } else {
                // Iron: solid stone sentinel with a tiled cap.
                part(p, 'frustum', [3.6, 3.6, 2.7, 2.7, 6.5], 'masonry');
                part(p, 'box', [3.4, 0.7, 3.4], 'masonry', { y: 6.85 });
                part(p, 'pyramid', [3.9, 3.9, 1.7], 'rooftile', { y: 7.2 });
                part(p, 'box', [0.5, 1.3, 0.22], 'bark', { y: 4.6, z: 1.62 });
                const civI = civOf(o);
                if (civI === 'egyptian') part(p, 'box', [3.0, 0.22, 3.0], 'gold', { y: 6.62 });
                if (civI === 'greek') part(p, 'box', [3.0, 0.26, 3.0], 'plaster', { y: 6.62 });
                if (civI === 'persian') part(p, 'box', [3.0, 0.26, 3.0], 'cloth', { y: 6.62, team: true });
                if (civI === 'yamato') part(p, 'pyramid', [4.6, 4.6, 0.65], 'rooftile', { y: 6.55 }); // layered eaves
            }
            return p;
        },
        // The trebuchet (b1110): a counterweight engine on wheels throwing toward +Z. Built
        // in the iron age it is the advanced engine: a size up, a banded stone
        // counterweight and a team pennant; otherwise a timber frame with a crate.
        trebuchet: (o = {}) => {
            const p = [];
            const adv = !!o.advanced;   // the site's type decides, not the age (b1110)
            const k = adv ? 1.25 : 1;              // the advanced engine is a size up
            const axleY = 3.6 * k, halfW = 1.0 * k, base = 2.6 * k, lift = 0.35 * k;   // raised on its wheels
            shadow(p, 3.4 * k);
            // Two skids and three cross beams.
            [-halfW, halfW].forEach(x => part(p, 'box', [0.3 * k, 0.3 * k, base * 2], 'wood', { x, y: 0.15 * k + lift }));
            [-base * 0.85, 0, base * 0.85].forEach(z => part(p, 'box', [halfW * 2 + 0.3, 0.25 * k, 0.25 * k], 'bark', { y: 0.32 * k + lift, z }));
            // A-frame uprights on each side, meeting at the axle.
            const lean = Math.atan2(1.4 * k, axleY), post = Math.hypot(1.4 * k, axleY);
            [-halfW, halfW].forEach(x => {
                part(p, 'box', [0.22 * k, post, 0.22 * k], 'wood', { x, y: axleY / 2 + lift, z: 0.7 * k, rx: -lean });
                part(p, 'box', [0.22 * k, post, 0.22 * k], 'wood', { x, y: axleY / 2 + lift, z: -0.7 * k, rx: lean });
            });
            const ay = axleY + lift;
            // The axle in the owner's colour: it turns and travels with the engine, where
            // the ground runner other buildings carry would not.
            part(p, 'cylinder', [0.12 * k, 0.12 * k, halfW * 2 + 0.5, 8], 'iron', { y: ay, rz: Math.PI / 2, team: true });
            // The throwing arm, cocked (b1110, asp67): the long end down and back, its sling
            // and stone on the ground behind the engine, the counterweight raised up front.
            // The arm, counterweight, sling and pennant are bone 'arm' -- a trebuchet on
            // wheels swings them over the axle when it throws -- and the stone is bone
            // 'stone', gone from the sling until the arm is back down and reloaded.
            const arm = 7.0 * k, shortEnd = 1.8 * k, longEnd = arm - shortEnd;
            const theta = Math.acos(Math.min(1, (ay - (lift + 0.75 * k)) / longEnd));
            const dy = -Math.cos(theta), dz = -Math.sin(theta);   // the long end's direction
            const c = arm / 2 - shortEnd;
            const tag = (bone, from) => { for (let i = from; i < p.length; i++) p[i].bone = bone; };
            const armFrom = p.length;
            part(p, 'box', [0.22 * k, arm, 0.22 * k], 'wood', { y: ay + c * dy, z: c * dz, rx: theta });
            const cwY = ay - shortEnd * dy - 0.65 * k, cwZ = -shortEnd * dz;
            if (adv) {
                part(p, 'box', [1.3, 1.2, 1.3], 'masonry', { y: cwY, z: cwZ });
                [-0.35, 0.35].forEach(y => part(p, 'box', [1.36, 0.12, 1.36], 'iron', { y: cwY + y, z: cwZ }));
            } else {
                part(p, 'box', [0.95, 0.95, 0.95], 'bark', { y: cwY, z: cwZ });
                part(p, 'box', [1.0, 0.1, 1.0], 'wood', { y: cwY + 0.3, z: cwZ });
            }
            // The sling, from the arm's tip down to the stone lying behind the engine.
            const tipY = ay + longEnd * dy, tipZ = longEnd * dz;
            const stoneY = 0.38 * k, stoneZ = tipZ - 0.45 * k;
            const sy = stoneY - tipY, sz = stoneZ - tipZ, sl = Math.hypot(sy, sz);
            part(p, 'cylinder', [0.03, 0.03, sl, 4], 'leather', { y: (tipY + stoneY) / 2, z: (tipZ + stoneZ) / 2, rx: Math.atan2(sz, sy) });
            // The owner's pennant on the advanced engine's arm, near the tip.
            if (adv) part(p, 'box', [0.04, 0.55, 0.9], 'cloth', { y: tipY + 0.45, z: tipZ + 0.3, team: true });
            tag('arm', armFrom);
            const stoneFrom = p.length;
            part(p, 'sphere', [1, 8, 6], 'rock', { y: stoneY, z: stoneZ, sx: 0.38 * k, sy: 0.34 * k, sz: 0.38 * k });
            tag('stone', stoneFrom);
            // Four wheels on both engines.
            [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) =>
                part(p, 'cylinder', [0.44 * k, 0.44 * k, 0.18 * k, 10], 'wood', { x: sx * (halfW + 0.2 * k), y: 0.44 * k, z: sz * base * 0.7, rz: Math.PI / 2 }));
            // The owner's pennant on the advanced engine's arm.
            if (adv) part(p, 'box', [0.04, 0.55, 0.9], 'cloth', { y: tipY + 0.1, z: tipZ - 0.45, team: true });
            return p;
        },
        // The advanced engine's site and engine (b1110).
        trebuchet_advanced: (o = {}) => builders.trebuchet({ ...o, advanced: true }),
        temple: (o = {}) => {
            const p = [];
            const civ = civOf(o);
            shadow(p, 6.8);
            if (civ === 'greek') {
                // Peripteral marble temple: stepped stylobate, a colonnade all
                // around the cella, gabled roof with pediments — the Parthenon
                // silhouette in miniature.
                part(p, 'frustum', [8.6, 7, 8.0, 6.4, 0.9], 'masonry');
                part(p, 'box', [4.6, 2.8, 3.4], 'plaster', { y: 2.35 });
                [-2.7, -0.9, 0.9, 2.7].forEach(x => {
                    part(p, 'cylinder', [0.24, 0.28, 2.9, 8], 'plaster', { x, y: 2.35, z: 2.5 });
                    part(p, 'cylinder', [0.24, 0.28, 2.9, 8], 'plaster', { x, y: 2.35, z: -2.5 });
                });
                [-0.9, 0.9].forEach(z => {
                    part(p, 'cylinder', [0.24, 0.28, 2.9, 8], 'plaster', { x: -2.7, y: 2.35, z });
                    part(p, 'cylinder', [0.24, 0.28, 2.9, 8], 'plaster', { x: 2.7, y: 2.35, z });
                });
                part(p, 'prism', [8.8, 7.2, 1.9], 'plaster', { y: 3.95 });
            } else if (civ === 'egyptian') {
                // Pylon temple: battered hall, gold cornice, twin pylons over the
                // gate, flag masts flying the player color.
                part(p, 'frustum', [8.4, 6.6, 7.6, 6.0, 2.6], 'masonry', { z: -0.6 });
                part(p, 'box', [5.2, 1.4, 4.2], 'plaster', { y: 3.2, z: -0.6 });
                part(p, 'box', [5.6, 0.24, 0.34], 'gold', { y: 2.75, z: 2.72 });
                part(p, 'frustum', [2.2, 1.3, 1.6, 1.0, 4.2], 'masonry', { x: -2.0, z: 2.9 });
                part(p, 'frustum', [2.2, 1.3, 1.6, 1.0, 4.2], 'masonry', { x: 2.0, z: 2.9 });
                part(p, 'box', [2.4, 0.4, 0.7], 'gold', { y: 4.4, z: 2.9 });
                part(p, 'box', [1.3, 2.2, 0.3], 'bark', { y: 1.2, z: 3.32 });
                [[-3.5, 3.4], [3.5, 3.4]].forEach(([x, z]) => {
                    part(p, 'cylinder', [0.06, 0.07, 5.2, 4], 'bark', { x, y: 2.6, z });
                    part(p, 'box', [0.34, 0.95, 0.05], 'cloth', { x: x + 0.2, y: 4.6, z, team: true });
                });
            } else if (civ === 'yamato') {
                // Shrine: a raised honden on posts under a steep thatch roof with
                // chigi finials and katsuogi ridge billets, torii before it.
                [[-1.8, -1.2], [1.8, -1.2], [-1.8, 1.2], [1.8, 1.2]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.14, 0.16, 1.4, 6], 'bark', { x, y: 0.7, z }));
                part(p, 'box', [4.6, 0.3, 3.4], 'wood', { y: 1.5 });
                part(p, 'box', [3.8, 1.9, 2.6], 'wood', { y: 2.75 });
                part(p, 'prism', [6.2, 4.6, 2.0], 'thatch', { y: 3.7 });
                [-2.9, 2.9].forEach(x => {
                    part(p, 'box', [0.1, 1.0, 0.1], 'bark', { x, y: 5.85, rz: 0.45 });
                    part(p, 'box', [0.1, 1.0, 0.1], 'bark', { x, y: 5.85, rz: -0.45 });
                });
                [-1.1, 0, 1.1].forEach(x =>
                    part(p, 'box', [0.22, 0.22, 1.0], 'bark', { x, y: 5.78 }));
                part(p, 'box', [1.4, 0.7, 0.9], 'wood', { y: 0.35, z: 2.0 }); // steps
                doorTrim(p, 'yamato', 3, 3.4, 2.0, 2.6);
            } else if (civ === 'persian') {
                // Fire temple (chahar taqi): four pillars carrying a team-glazed
                // dome over the open sanctuary, the sacred flame burning within.
                part(p, 'frustum', [7.4, 7.4, 6.8, 6.8, 0.8], 'masonry');
                [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]].forEach(([x, z]) =>
                    part(p, 'box', [1.3, 3.2, 1.3], 'masonry', { x, y: 2.4, z }));
                part(p, 'box', [6.2, 0.8, 6.2], 'masonry', { y: 4.4 });
                part(p, 'box', [6.3, 0.28, 0.24], 'cloth', { y: 4.4, z: 3.14, team: true });
                part(p, 'cylinder', [2.2, 2.5, 1.0, 9], 'cloth', { y: 5.3, team: true });
                part(p, 'cylinder', [0, 2.2, 2.0, 9], 'cloth', { y: 6.8, team: true });
                part(p, 'sphere', [1, 8, 6], 'gold', { y: 8.0, sx: 0.24, sy: 0.24, sz: 0.24 });
                part(p, 'cylinder', [0.5, 0.7, 0.9, 8], 'masonry', { y: 1.25 });
                part(p, 'cylinder', [0, 0.42, 0.9, 7], 'gold', { y: 2.15 }); // the flame
            } else if (civ === 'roman') {
                // A round temple of Vesta (b1063): a podium with steps, a ring of
                // columns around the round cella, a conical tiled roof, the hearth's
                // gold finial on top.
                part(p, 'cylinder', [3.9, 4.1, 1.0, 20], 'masonry', { y: 0.5 });
                part(p, 'box', [2.2, 0.5, 1.6], 'masonry', { y: 0.25, z: 4.2 });                 // the steps
                part(p, 'cylinder', [2.3, 2.3, 3.0, 16], 'plaster', { y: 2.5 });              // the cella
                for (let i = 0; i < 12; i++) {
                    const a = (i + 0.5) / 12 * Math.PI * 2;
                    part(p, 'cylinder', [0.2, 0.24, 3.0, 8], 'plaster', { x: Math.sin(a) * 3.35, y: 2.5, z: Math.cos(a) * 3.35 });
                }
                part(p, 'cylinder', [3.65, 3.65, 0.4, 20], 'plaster', { y: 4.2 });            // the entablature
                part(p, 'cylinder', [3.65, 3.65, 0.18, 20], 'cloth', { y: 4.0, team: true });
                part(p, 'cylinder', [0.2, 3.9, 2.2, 20], 'rooftile', { y: 5.5 });              // the cone
                part(p, 'sphere', [1, 8, 6], 'gold', { y: 6.75, sx: 0.32, sy: 0.32, sz: 0.32 });
                part(p, 'box', [1.1, 2.0, 0.2], 'bark', { y: 2.0, z: 2.3 });
            } else if (civ === 'viking') {
                // The hof (b1063): a stave-built hall under stacked shingle roofs with
                // dragon heads, the sacred ash beside it, a sacrificial stone before it.
                part(p, 'frustum', [7.0, 5.6, 6.6, 5.2, 0.4], 'rock', { x: -0.8 });
                part(p, 'box', [4.6, 2.4, 3.6], 'wood', { x: -0.8, y: 1.6 });
                [[-3.1, -1.8], [1.5, -1.8], [-3.1, 1.8], [1.5, 1.8]].forEach(([x, z]) =>
                    part(p, 'cylinder', [0.2, 0.22, 3.0, 6], 'bark', { x, y: 1.9, z }));
                part(p, 'prism', [5.6, 4.8, 1.4], 'bark', { x: -0.8, y: 2.8 });                // lower roof
                // The upper storey reaches down into the lower roof's slope (b1087): the slope
                // under its front and back walls is at 3.5, and a box ending at 3.9 floated.
                part(p, 'box', [3.2, 1.5, 2.4], 'wood', { x: -0.8, y: 4.15 });
                part(p, 'prism', [4.0, 3.2, 1.6], 'bark', { x: -0.8, y: 4.9 });                // upper roof
                for (const x of [-2.8, 1.2]) {
                    part(p, 'box', [0.16, 1.4, 0.16], 'wood', { x, y: 6.8, z: 0.35, rx: 0.5 });
                    part(p, 'box', [0.16, 1.4, 0.16], 'wood', { x, y: 6.8, z: -0.35, rx: -0.5 });
                }
                part(p, 'box', [1.1, 1.7, 0.2], 'bark', { x: -0.8, y: 1.25, z: 1.85 });
                part(p, 'box', [3.4, 0.24, 0.24], 'cloth', { x: -0.8, y: 2.55, z: 1.9, team: true });
                leafTree(p, 3.4, -0.6, 1, 0.42, 4.4, [1.6, 1.2, 1.45]);   // the ash
                part(p, 'box', [1.2, 0.6, 0.8], 'rock', { x: 2.6, y: 0.3, z: 2.6 });            // the altar stone
            } else if (civ === 'maya') {
                // A temple pyramid in the Tikal manner (b1063): steep and tall, where the
                // Town Center's platform is wide and low -- five narrow terraces, a stair,
                // the shrine and its high roof comb.
                [[6.6, 0], [5.6, 1.1], [4.6, 2.2], [3.8, 3.3], [3.0, 4.4]].forEach(([w, y]) =>
                    part(p, 'frustum', [w, w, w - 0.5, w - 0.5, 1.1], 'masonry', { y }));
                stairs(p, { zFront: 3.75, zBack: 1.25, top: 5.5, width: 1.5, steps: 16 });     // the stair
                part(p, 'box', [2.6, 1.6, 2.2], 'plaster', { y: 6.3 });                          // the shrine
                part(p, 'box', [0.7, 1.0, 0.2], 'bark', { y: 6.0, z: 1.12 });
                part(p, 'frustum', [2.4, 1.4, 1.6, 0.6, 2.2], 'masonry', { y: 7.1 });            // the roof comb
                part(p, 'box', [1.7, 1.1, 0.3], 'cloth', { y: 8.1, z: 0.3, team: true });
                part(p, 'cylinder', [0.3, 0.22, 0.5, 8], 'masonry', { x: 1.6, y: 0.25, z: 4.3 }); // an incense brazier
                part(p, 'cylinder', [0, 0.18, 0.4, 6], 'gold', { x: 1.6, y: 0.7, z: 4.3 });
            } else {
                // Generic sanctuary (no civ — engine-test).
                part(p, 'frustum', [8, 7, 7.4, 6.4, 0.8], 'masonry');
                part(p, 'box', [5.6, 3.0, 4.6], 'plaster', { y: 2.3 });
                [-2.4, -0.8, 0.8, 2.4].forEach(x =>
                    part(p, 'cylinder', [0.26, 0.3, 3.0, 8], 'plaster', { x, y: 2.3, z: 2.85 }));
                part(p, 'prism', [8, 6.6, 2.2], 'rooftile', { y: 3.8 });
            }
            return p;
        },
        // ---- The four Wonders (game types: pyramid / akropolis / firetemple /
        // shrine). During the engine swap they all borrowed the generic ziggurat
        // — Yamato's "shrine" rendered as a pyramid. Each is its own again.
        pyramid: () => { // Egypt: stepped pyramid, gold capstone, obelisk pair
            const p = [];
            shadow(p, 10);
            part(p, 'frustum', [13, 13, 10.4, 10.4, 2.2], 'masonry');
            part(p, 'frustum', [10.4, 10.4, 7.8, 7.8, 2.0], 'masonry', { y: 2.2 });
            part(p, 'frustum', [7.8, 7.8, 5.2, 5.2, 1.8], 'masonry', { y: 4.2 });
            part(p, 'pyramid', [5.2, 5.2, 2.6], 'gold', { y: 6.0 });
            [[-5.9, 6.0], [5.9, 6.0]].forEach(([x, z]) => {
                part(p, 'frustum', [0.7, 0.7, 0.34, 0.34, 4.0], 'masonry', { x, z });
                part(p, 'pyramid', [0.42, 0.42, 0.55], 'gold', { x, y: 4.0, z });
            });
            return p;
        },
        akropolis: () => { // Greece: great marble hall on a stepped crepidoma
            const p = [];
            shadow(p, 10);
            part(p, 'frustum', [13, 10, 12.2, 9.2, 1.0], 'masonry');
            part(p, 'frustum', [12.2, 9.2, 11.4, 8.4, 0.8], 'masonry', { y: 1.0 });
            part(p, 'box', [7.4, 4.2, 4.6], 'plaster', { y: 3.9 });
            [-4.9, -2.94, -0.98, 0.98, 2.94, 4.9].forEach(x => {
                part(p, 'cylinder', [0.3, 0.35, 4.4, 8], 'plaster', { x, y: 4.0, z: 3.5 });
                part(p, 'cylinder', [0.3, 0.35, 4.4, 8], 'plaster', { x, y: 4.0, z: -3.5 });
            });
            part(p, 'prism', [12.4, 9.6, 2.6], 'plaster', { y: 6.1 });
            part(p, 'pyramid', [0.9, 0.9, 0.7], 'gold', { y: 8.7 }); // acroterion
            return p;
        },
        firetemple: () => { // Persia: tiered round tower, the great flame on top
            const p = [];
            shadow(p, 10);
            part(p, 'cylinder', [5.0, 5.6, 2.6, 10], 'masonry', { y: 1.3 });
            part(p, 'cylinder', [3.5, 3.5, 0.6, 10], 'cloth', { y: 2.75, team: true }); // glazed band
            part(p, 'cylinder', [3.4, 4.2, 3.4, 10], 'masonry', { y: 4.4 });
            part(p, 'cylinder', [2.6, 2.6, 0.5, 10], 'cloth', { y: 6.0, team: true });
            part(p, 'cylinder', [3.0, 1.9, 1.1, 10], 'masonry', { y: 6.75 }); // fire bowl
            part(p, 'cylinder', [0, 1.6, 2.6, 8], 'gold', { y: 8.6 });        // the flame
            [[-4.6, 0], [4.6, 0], [0, -4.6], [0, 4.6]].forEach(([x, z]) =>
                part(p, 'cylinder', [0.45, 0.62, 3.2, 7], 'masonry', { x, y: 1.6, z }));
            return p;
        },
        shrine: () => { // Yamato: the great torii before a raised honden
            const p = [];
            shadow(p, 10);
            part(p, 'frustum', [13, 10, 12, 9, 1.0], 'masonry');
            // great torii
            part(p, 'cylinder', [0.55, 0.65, 7.2, 8], 'bark', { x: -3.4, y: 4.6, z: 3.0 });
            part(p, 'cylinder', [0.55, 0.65, 7.2, 8], 'bark', { x: 3.4, y: 4.6, z: 3.0 });
            part(p, 'box', [9.4, 0.55, 0.7], 'cloth', { y: 8.35, z: 3.0, team: true }); // kasagi
            part(p, 'box', [7.6, 0.4, 0.5], 'wood', { y: 7.1, z: 3.0 });                // nuki
            part(p, 'box', [0.4, 0.85, 0.4], 'wood', { y: 7.72, z: 3.0 });              // strut
            // honden behind, raised on posts
            [[-2.2, -3.2], [2.2, -3.2], [-2.2, -0.8], [2.2, -0.8]].forEach(([x, z]) =>
                part(p, 'cylinder', [0.16, 0.18, 1.6, 6], 'bark', { x, y: 1.8, z }));
            part(p, 'box', [5.2, 0.4, 3.8], 'wood', { y: 2.7, z: -2.0 });
            part(p, 'box', [4.4, 2.4, 3.0], 'wood', { y: 4.1, z: -2.0 });
            part(p, 'prism', [6.6, 4.8, 2.4], 'thatch', { y: 5.3, z: -2.0 });
            [-3.15, 3.15].forEach(x => {
                part(p, 'box', [0.12, 1.1, 0.12], 'bark', { x, y: 7.9, z: -2.0, rz: 0.45 });
                part(p, 'box', [0.12, 1.1, 0.12], 'bark', { x, y: 7.9, z: -2.0, rz: -0.45 });
            });
            [-1.2, 0, 1.2].forEach(x =>
                part(p, 'box', [0.24, 0.24, 1.2], 'bark', { x, y: 7.8, z: -2.0 }));
            return p;
        },
        colosseum: () => { // Rome (b1058, opened b1061): an arcaded ring around a sunken arena
            // A ring of wall segments, not solid drums: the arena floor is on the GROUND,
            // with the seating stepping down to it, so from above it reads as a bowl.
            // (b1058 stacked solid drums and laid the sand on top -- the floor on the roof.)
            const p = [];
            shadow(p, 10);
            const N = 24, ring = (r, h, thick, tex, y0 = 0, extra = {}) => {
                for (let i = 0; i < N; i++) {
                    const a = (i + 0.5) / N * Math.PI * 2;
                    part(p, 'box', [2 * Math.PI * r / N * 1.04, h, thick], tex,
                        Object.assign({ x: Math.sin(a) * r, y: y0 + h / 2, z: Math.cos(a) * r, ry: a }, extra));
                }
            };
            ring(6.2, 6.4, 0.7, 'masonry');                    // the outer wall
            // Three tiers of arches on its face, and a cornice on top of each.
            [[0.2, 2.0], [2.3, 1.9], [4.3, 1.7]].forEach(([y0, h], t) => {
                for (let i = 0; i < N; i++) {
                    const a = (i + 0.5 + (t % 2) * 0.5) / N * Math.PI * 2;
                    part(p, 'box', [0.75, h * 0.7, 0.12], 'bark',
                        { x: Math.sin(a) * 6.58, y: y0 + h * 0.45, z: Math.cos(a) * 6.58, ry: a });
                }
            });
            ring(6.45, 0.22, 1.2, 'plaster', 6.4);              // the top cornice
            ring(6.45, 0.4, 1.25, 'cloth', 5.1, { team: true });   // a band in the owner's colour
            // The seating: three steps down from the wall to the arena.
            ring(5.45, 4.6, 1.0, 'masonry');
            ring(4.55, 3.0, 1.0, 'plaster');
            ring(3.65, 1.5, 1.0, 'masonry');
            part(p, 'cylinder', [3.15, 3.15, 0.25, 20], 'plaster', { y: 0.12, tint: [1.18, 1.0, 0.72] });   // the sand
            part(p, 'box', [1.4, 0.3, 0.6], 'bark', { y: 0.35, z: 2.2 });   // a gate onto the floor
            [0, 1, 2, 3, 4, 5].forEach(i => {   // the velarium's masts
                const a = i / 6 * Math.PI * 2;
                part(p, 'cylinder', [0.07, 0.08, 2.2, 6], 'wood', { x: Math.sin(a) * 6.2, y: 7.6, z: Math.cos(a) * 6.2 });
            });
            return p;
        },
        longhall: () => { // Vikings (b1059): the king's hall, a long turf-roofed hall with dragon gables
            const p = [];
            shadow(p, 10);
            part(p, 'frustum', [12.6, 7.4, 12.0, 6.8, 0.6], 'masonry');                 // stone footing
            part(p, 'box', [10.8, 3.0, 5.2], 'wood', { y: 2.1 });                         // the hall
            // Bowed long walls: a slimmer box laid along each side reads as the curve.
            for (const side of [-1, 1]) part(p, 'box', [8.6, 2.6, 0.5], 'bark', { y: 1.9, z: side * 2.75 });
            part(p, 'prism', [11.6, 6.4, 3.4], 'turf', { y: 3.6 }); // turf roof
            // Crossed gable boards ending in dragon heads at both ends.
            for (const x of [-5.9, 5.9]) {
                part(p, 'box', [0.22, 2.6, 0.22], 'wood', { x, y: 6.6, z: 0.55, rx: 0.5 });
                part(p, 'box', [0.22, 2.6, 0.22], 'wood', { x, y: 6.6, z: -0.55, rx: -0.5 });
                part(p, 'box', [0.5, 0.42, 0.8], 'wood', { x, y: 7.85, z: 1.25 });
            }
            // A row of round shields along each wall, in the owner's colour.
            for (const side of [-1, 1]) for (let i = -3; i <= 3; i++)
                part(p, 'cylinder', [0.42, 0.42, 0.12, 12], 'cloth', { x: i * 1.2, y: 2.0, z: side * 3.05, rx: Math.PI / 2, team: true });
            part(p, 'box', [1.4, 2.0, 0.3], 'bark', { y: 1.6, x: 5.45, ry: Math.PI / 2 });   // the door
            return p;
        },
        el_castillo: () => { // Maya (b1060): nine terraces, a stair up the front, the temple on top
            const p = [];
            shadow(p, 10);
            const steps = 9, h = 0.72;
            for (let i = 0; i < steps; i++) {
                const w0 = 12.6 - i * 0.84, w1 = w0 - 0.5;
                part(p, 'frustum', [w0, w0, w1, w1, h], 'masonry', { y: i * h });
            }
            // The stair (steps since b1073, a slab before), out in front of the terraces,
            // between its balustrades laid along the same line.
            const top = steps * h, zBack = (12.6 - (steps - 1) * 0.84 - 0.5) / 2, zFront = 6.6, run = zFront - zBack;
            stairs(p, { zFront, zBack, top, width: 2.4, steps: 18 });
            const slope = Math.atan2(top, run), len = Math.hypot(top, run);
            for (const x of [-1.35, 1.35]) part(p, 'box', [0.3, 0.5, len], 'masonry', { x, y: top / 2 + 0.15, z: zFront - run / 2, rx: slope });
            // The temple: walls, a dark doorway, a roof comb in the owner's colour.
            part(p, 'box', [3.4, 2.0, 3.0], 'plaster', { y: top + 1.0 });
            part(p, 'box', [1.0, 1.4, 0.2], 'bark', { y: top + 0.7, z: 1.52 });
            part(p, 'box', [3.8, 0.35, 3.4], 'masonry', { y: top + 2.15 });
            part(p, 'box', [2.6, 1.2, 0.35], 'cloth', { y: top + 2.9, team: true });
            return p;
        },
        wonder: () => { // generic fallback (engine-test / unknown wonder ids)
            const p = [];
            shadow(p, 10);
            part(p, 'frustum', [13, 13, 10.4, 10.4, 2.2], 'masonry');
            part(p, 'frustum', [10.4, 10.4, 7.8, 7.8, 2.0], 'masonry', { y: 2.2 });
            part(p, 'frustum', [7.8, 7.8, 5.2, 5.2, 1.8], 'masonry', { y: 4.2 });
            part(p, 'pyramid', [5.2, 5.2, 2.6], 'gold', { y: 6.0 });
            return p;
        }
    };

    // The same legacy ids as BUILDING_DEFS, for a sharper reason: an unknown type below
    // returns an EMPTY part list, so without this a transcript from before v512 would
    // replay with an invisible building standing in its own footprint. The engine cannot
    // see LEGACY_BUILDING_IDS (it loads first and stays dependency-free), so the pairs
    // are repeated here — and a mismatch shows up immediately as a missing building.
    builders.market = builders.academy;

    // A building's parts (empty array for unknown types — callers stay safe).
    // Dress the existing Roman structures without growing their footprint.
    // Reuse the wall and door materials to keep the details in the same batches.
    function romanDetails(type,out,palette) {
        const box=(tex,x,y,z,w,h,d,rx=0)=>part(out,'box',[w,h,d],tex,{
            x,y,z,rx,visualOnly:true,tint:tex==='masonry'?palette.wall:null
        });
        if(type==='house') {
            // Join the suspended balcony to the joists and put a rail across it.
            for(const x of [-1.57,-1.05,-.52,0,.52,1.05,1.57])
                box('bark',x,2.88,2.62,.075,.65,.075);
            box('wood',0,3.22,2.62,3.34,.1,.115);
            // The local +Z axis of a pitched box rises with negative rotation.
            // Seat the foot just inside the wall, clear of the lower windows.
            const wallZ = 1.87, footY = 1.78, joistZ = 2.56, seatY = 2.35;
            const rise = seatY - footY, run = joistZ - wallZ;
            for(const sign of [-1,1]){
                const x = sign * 1.57;
                box('wood',x,3.22,2.26,.105,.1,.72);
                box('bark',x,2.37,2.27,.14,.12,.87);
                box('bark',x,(footY+seatY)/2,(wallZ+joistZ)/2,.115,.115,
                    Math.hypot(rise,run),-Math.atan2(rise,run));
            }
            box('masonry',0,.085,2.34,1.48,.17,.57);
        } else if(type==='town_center') {
            // Projecting stone copings and shuttered openings break up the plaster.
            const tower=(x,z,r,h)=>{
                box('masonry',x,h-.15,z,2*r+.18,.22,2*r+.18);
                box('masonry',x,.975,z,2*r+.12,.55,2*r+.12);
                for(const sign of [-1,1]){
                    box('bark',x,h-.86,z+sign*r,.34,.68,.065);
                    box('bark',x+sign*r,h-.86,z,.065,.68,.34);
                    box('masonry',x,h-1.22,z+sign*r,.52,.11,.17);
                    box('masonry',x+sign*r,h-1.22,z,.17,.11,.52);
                }
            };
            for(const sign of [-1,1]){
                for(const face of [-1,1])tower(sign*4.4,face*4.4,.9,4.9);
                tower(sign*1.55,4.4,.75,4.6);
                box('masonry',sign*4.4,3.17,0,.77,.17,7);
                box('masonry',sign*4.4,.92,0,.8,.45,7);
                for(const z of [-2,0,2])box('masonry',sign*4.7,1.9,z,.29,2.45,.38);
            }
            // Three equal treads between the runner and the top of the plinth.
            const step = .7/3, edge = 5.4;
            for(let i=0;i<3;i++){
                const depth = (3-i)*.35;
                box('masonry',0,(i+.5)*step,edge+depth/2,1.76-i*.1,step,depth);
            }
            for(const y of [1.12,2.17])box('wood',0,y,4.78,1.48,.125,.095);
            box('wood',0,1.65,4.77,.075,1.88,.08);
        }
    }

    EngineBuildings.parts = (type, opts) => {
        const b = builders[type], options = opts || {};
        const parts = b ? b(options) : [];
        const palette={
            egyptian:{wall:[1.12,1.02,.82],roof:[1.05,.88,.62],accent:[.21,.58,.64],hide:[1.4,1.21,.92]},
            greek:{wall:[1.08,1.08,1.03],roof:[1.08,.89,.78],accent:[.24,.43,.72],hide:[1.3,1.28,1.17]},
            yamato:{wall:[1.05,.96,.83],roof:[.60,.70,.73],accent:[.78,.28,.18],hide:[1.27,1.18,.99]},
            persian:{wall:[1.14,1.01,.83],roof:[.55,.88,.91],accent:[.18,.62,.68],hide:[1.36,1.1,.86]},
            // Travertine walls under terracotta, a deep red accent (b1058, red b1070).
            roman:{wall:[1.12,1.06,.93],roof:[1.16,.78,.60],accent:[.55,.13,.13],hide:[1.3,1.16,.96]},
            // Tarred timber and grey stone under turf roofs (b1059), a brown-grey accent (b1075).
            viking:{wall:[.92,.90,.86],roof:[.70,.86,.60],accent:[.37,.32,.28],hide:[1.18,1.05,.88]},
            // White stucco over limestone, palm thatch, a jade accent (b1060).
            maya:{wall:[1.14,1.10,.98],roof:[1.02,.92,.70],accent:[.05,.58,.42],hide:[1.25,1.10,.90]}
        }[options.civ];
        const tier=TIER[options.age] || 0,details=[];
        // Where a part reaches, in the building's own space: [lowX, lowY, lowZ, highX, highY, highZ].
        // Asked before a window is set into a wall, so none is painted where something
        // already sits: a balcony, a door, shutters the building brought itself.
        const reachOf=p=>{
            let P;
            if(p.kind==='box'){
                const [w,h,d]=p.args;P=[];
                for(const sx of [-1,1])for(const sy of [-1,1])for(const sz of [-1,1])P.push(sx*w/2,sy*h/2,sz*d/2);
            } else if(typeof window!=='undefined' && window.EngineMesh && window.EngineMesh[p.kind]) P=window.EngineMesh[p.kind](...p.args).positions;
            else return null;
            const m=p.m,b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
            for(let i=0;i<P.length;i+=3)for(let k=0;k<3;k++){
                const v=m[k]*P[i]+m[4+k]*P[i+1]+m[8+k]*P[i+2]+m[12+k];
                if(v<b[k])b[k]=v;if(v>b[k+3])b[k+3]=v;
            }
            return b;
        };
        let reaches=null;
        // Is the space before a wall free? at: the middle of the space in the wall's own
        // space, half: half its size. Whatever stands on the ground in front counts too.
        const free=(wall,at,half)=>{
            if(!reaches)reaches=parts.map(q=>(q.blend||q.tex==='shadow'||q.visualOnly)?null:reachOf(q));
            const probe=reachOf({kind:'box',args:half.map(v=>v*2),m:M().multiply(wall.m,M().translation(at[0],at[1],at[2]))});
            const own=reaches[parts.indexOf(wall)];
            for(let i=0;i<parts.length;i++){
                const r=reaches[i];
                if(!r||parts[i]===wall)continue;
                // What goes all the way round the wall is not in the way of a window: a
                // belt of logs, a footing, the eaves of the roof.
                if(own&&r[0]<=own[0]&&r[3]>=own[3]&&r[2]<=own[2]&&r[5]>=own[5])continue;
                if(r[0]<probe[3]&&r[3]>probe[0]&&r[1]<probe[4]&&r[4]>probe[1]&&r[2]<probe[5]&&r[5]>probe[2])return false;
            }
            return true;
        };
        if(palette)for(const p of parts){
            if(!p.team && !p.tint){
                if(['plaster','masonry','limestone'].includes(p.tex))p.tint=palette.wall;
                // What a roof is laid with, by its people (b1328, asp67: "Weren't Yamato era roofs
                // made of reeds? Same for Viking roofs, reeds or peat lawn"). The Yamato thatched
                // with reed, weathered grey (clay tiles came with the Buddhist temples, late in
                // the age); the Vikings laid sod. Persia keeps its grey tiles.
                if(p.tex==='rooftile'){p.tint=palette.roof;
                    if(options.civ==='yamato'){p.tex='thatch';p.tint=EngineBuildings.REED;}
                    else if(options.civ==='viking'){p.tex='turf';p.tint=null;}
                    else if(options.civ==='persian')p.tex='neutralRoof';}
                if(p.tex==='leather')p.tint=palette.hide;
            }
            if(tier===0 && p.kind==='prism' && p.tex==='leather' && p.args[0]>3){
                const [w,d,h]=p.args,doorH=h*.57,tilt=-Math.atan(d/(2*h));
                const face=[];
                part(face,'box',[Math.min(1.35,w*.22),doorH/Math.cos(tilt),.045],'white',
                    {y:doorH/2,z:d/2*(1-doorH/(2*h))+.035,rx:tilt,tint:[.105,.083,.061],visualOnly:true});
                for(const f of face){f.m=M().multiply(p.m,f.m);details.push(f);}
            }
            // Paint bands and small shutters on existing vertical walls only.
            if(tier>=1 && p.kind==='box' && ['wood','plaster','masonry'].includes(p.tex)
                && p.args[0]>3 && p.args[1]>1.8 && p.args[2]>2){
                const [w,h,d]=p.args;
                const ornament=(args,tex,x,y,z,tint)=>details.push({kind:'box',args,tex,tint,
                    m:M().multiply(p.m,M().translation(x,y,z)),visualOnly:true});
                // Trims on the building itself (build 1214, the open part of overhaul step
                // A5; asp67 saw it on one house first). The band and the shuttered windows
                // were painted on the front and the back only, so every building had two
                // blank walls. They go round all four now; each window sits on a sill of
                // the wall's stone; and a wall of two floors has a row of windows to each
                // floor, where it had one row across its middle, behind whatever hangs
                // there (EngineBuildings.WINDOWS). A window is left out where something
                // already sits on its spot. The Greeks keep their own windows (below).
                // A Wonder is a monument, not a house: it keeps what it had, as it had it.
                const monument=EngineBuildings.MONUMENTS.includes(type);
                const W=EngineBuildings.WINDOWS, rows=h>=W.twoFloors&&!monument?[-h*W.lower,h*W.upper]:[W.row];
                // The sill is of what the wall is of: stone under a stone wall, a plank under a timber one.
                const dark=[.15,.13,.11], timber=p.tex==='wood', sill=timber?[.80,.76,.70]:palette.wall.map(v=>v*.86);
                // across: along the wall; out: 0 the front and back (the wall faces z), 1 the sides (it faces x).
                const window_=(across,y,side,out)=>{
                    const off=(out?w:d)/2, place=(a,b,c)=>out?[side*c,b,a]:[a,b,side*c], size=(a,b,c)=>out?[c,b,a]:[a,b,c];
                    if(!monument&&!free(p,place(across,y-.05,off+.25),size(.38,.46,.22)))return;
                    ornament(size(.58,.70,.065),'white',...place(across,y,off+.03),dark);
                    for(const o of [-.19,0,.19])ornament(size(.045,.7,.085),'wood',...place(across+o,y,off+.075),palette.wall);
                    if(!monument)ornament(size(.76,.10,.17),timber?'wood':'white',...place(across,y-.42,off+.06),sill);
                };
                for(const side of [-1,1]){
                    ornament([w*.94,.16,.065],'white',0,h*.34,side*(d/2+.025),palette.accent);
                    if(!monument)ornament([.065,.16,d*.94],'white',side*(w/2+.025),h*.34,0,palette.accent);
                    if(options.civ!=='greek')for(const y of rows){
                        for(const x of [-w*.29,w*.29])window_(x,y,side,0);
                        if(!monument)for(const z of d>3?[-d*.27,d*.27]:[0])window_(z,y,side,1);
                    }
                }
            }
            if(p.team && p.kind==='box' && p.args[0]>1 && p.args[1]<.6 && p.args[2]<1 && tier>=2){
                // Cultural trim differs from the player-colored flag and runner.
                p.team=false;p.tint=palette.accent;
            }
        }
        if(palette&&tier>=2)EngineBuildings.carpentry(type,parts,details,palette,options.civ);
        if(options.civ==='roman' && options.age==='iron') romanDetails(type,details,palette);
        parts.push(...details);
        if (options.civ !== 'greek' || tier < 2) return parts;
        // Refine existing architecture. Decorative parts are excluded from the
        // renderer's footprint measurement so visual work cannot change clearance.
        const ornaments=[];
        for (const p of parts) {
            if (p.tex === 'plaster' || p.tex === 'masonry') p.tex='limestone';
            if (p.kind === 'cylinder' && p.tex === 'limestone' && p.args[2] > 1.5 && p.args[0] < .5) {
                p.args=[p.args[0],p.args[1],p.args[2],16];p.key='cylinder:'+p.args.join(',');
                const h=p.args[2], radius=Math.max(p.args[0],p.args[1]);
                for (const top of [-1,1]) {
                    const m=M().multiply(p.m,M().translation(0,top*(h/2-.10),0));
                    ornaments.push({kind:'box',args:[radius*2.9,.20,radius*2.9],tex:'limestone',m,visualOnly:true});
                }
            }
            if (p.kind === 'box' && p.tex === 'limestone' && p.args[0]>3 && p.args[1]>1.8 && p.args[2]>2) {
                // A house's shutters are painted the islands' blue (b1332); the rest keep the wood.
                const shutter = type === 'house' ? { tex: 'white', tint: EngineBuildings.GREEK_BLUE } : { tex: 'wood' };
                for (const side of [-1,1]) {
                    ornaments.push({kind:'box',args:[.60,.82,.06],...shutter,
                        m:M().multiply(p.m,M().translation(side*p.args[0]*.30,.12,p.args[2]/2+.015)),visualOnly:true});
                    ornaments.push({kind:'box',args:[.78,.12,.16],tex:'limestone',
                        m:M().multiply(p.m,M().translation(side*p.args[0]*.30,-.34,p.args[2]/2+.04)),visualOnly:true});
                    // The same shutter and sill on the two side walls (build 1214), where
                    // nothing stands against them: an outside stair, a lean-to.
                    const x=side*(p.args[0]/2);
                    if (!EngineBuildings.MONUMENTS.includes(type) && free(p,[x+side*.25,.07,0],[.22,.50,.42])) {
                        ornaments.push({kind:'box',args:[.06,.82,.60],...shutter,
                            m:M().multiply(p.m,M().translation(x+side*.015,.12,0)),visualOnly:true});
                        ornaments.push({kind:'box',args:[.16,.12,.78],tex:'limestone',
                            m:M().multiply(p.m,M().translation(x+side*.04,-.34,0)),visualOnly:true});
                    }
                }
            }
            if (p.kind === 'prism' && !p.trim && (p.tex === 'limestone' || p.tex === 'rooftile')) {   // (a gable panel stays stone, b1327)
                const [w,d,h]=p.args;
                // Stone cornice under terracotta tiles; retain the original silhouette.
                // Out past the gable ends (b1327): flush with them it shared their plane and flickered.
                const cornice={kind:'box',args:[w+.24,.16,d],tex:'limestone',
                    m:M().multiply(p.m,M().translation(0,.08,0)),visualOnly:true};
                ornaments.push(cornice);
                p.tex='rooftile';
                for(const side of [-1,1]) {
                    ornaments.push({kind:'box',args:[w*.88,.14,.12],tex:'limestone',
                        m:M().multiply(p.m,M().translation(0,.23,side*(d/2+.01))),visualOnly:true});
                }
            }
        }
        return parts.concat(ornaments);
    };

    // The carpentry and the masonry a roof and a wall are made of (b1326, the procedural
    // look: asp67 set our towns beside a rendered island town, whose houses have ridges,
    // eaves, chimneys and dressed corners where ours had a box under a prism). Bronze Age
    // on, every civilization, added to what the builders made, never in its place:
    //   a pitched roof (prism, tiles or thatch) gets a ridge cap along its top, a board
    //     along each eave, so the roof has a thickness, and a bargeboard up each gable;
    //   a stone or plastered wall of a full storey gets quoins, dressed stones laid up
    //     its corners, long and short by turns;
    //   a house under a pitched roof gets a chimney through the back slope.
    // All of it is visualOnly: the footprint, the clearance and the rules do not see it.
    // b1327 (asp67 on the first look): a gable end is a wall, not more roof: a panel of
    // the wall's plaster (timber under thatch) stands over it, where the tiles ran down it
    // in triangles. Hip caps end at the apex under a small cap of their own: they ran on
    // past it, and two caps on one diagonal shared a plane there and flickered. Only a
    // house has a chimney: it stood on the corner tower of a fortress. The Greeks' plaster
    // pediments are tiled roofs as well, since the Greek pass below tiles them.
    EngineBuildings.carpentry = (type, parts, details, palette, civ) => {
        const m3 = M(), at = (p, x, y, z, rot, yaw) => {
            let m = m3.multiply(p.m, m3.translation(x, y, z));
            if (yaw) m = m3.multiply(m, m3.rotationY(yaw));
            if (rot) m = m3.multiply(m, m3.rotationX(rot));
            return m;
        };
        const add = (p, args, tex, tint, x, y, z, rot, yaw) =>
            details.push({ kind: 'box', args, tex, tint, m: at(p, x, y, z, rot, yaw), visualOnly: true, trim: true, key: 'box:' + args.join(',') });
        const roofs = ['rooftile', 'neutralRoof', 'thatch', 'turf'];
        const board = [0.62, 0.52, 0.42];
        // The Greek pass tiles a plaster or limestone gable roof (b1327).
        const greekTiled = p => civ === 'greek' && p.kind === 'prism' && (p.tex === 'plaster' || p.tex === 'limestone');
        let chimney = type === 'house' && (civ === 'roman' || civ === 'greek');   // a tiled Mediterranean house
        for (const p of parts) {
            // A hipped roof: eave boards all round, and a cap up each hip to the apex.
            if (p.kind === 'pyramid' && roofs.includes(p.tex) && p.args[0] > 2 && p.args[2] > 0.5) {
                const [w, d, h] = p.args, tiled = p.tex !== 'thatch' && p.tex !== 'turf';
                const tone = (p.tint || [1, 1, 1]).map(v => v * (tiled ? 0.72 : 0.82));
                for (const s of [-1, 1]) {
                    add(p, [w + 0.04, 0.14, 0.1], 'wood', board, 0, 0.02, s * (d / 2 - 0.02));
                    // Between the front and back boards, not under their ends (b1327: the corners were twice boarded).
                    add(p, [0.1, 0.14, d - 0.16], 'wood', board, s * (w / 2 - 0.02), 0.02, 0);
                }
                // Each cap from a little past its corner to just short of the apex, under the
                // apex's own cap: two on one diagonal met there and shared a plane.
                for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                    const dx = -sx * w / 2, dz = -sz * d / 2, run = Math.hypot(dx, dz), slant = Math.hypot(run, h), out = 0.08 / slant;
                    add(p, [tiled ? 0.2 : 0.26, 0.14, slant - 0.04], p.tex, tone,
                        sx * w / 4 - dx * out, h / 2 + 0.04 + h * out, sz * d / 4 - dz * out, -Math.atan2(h, run), Math.atan2(dx, dz));
                }
                const top = tiled ? 0.36 : 0.44;
                details.push({ kind: 'pyramid', args: [top, top, 0.24], tex: p.tex, tint: tone, m: at(p, 0, h - 0.1, 0),
                    visualOnly: true, trim: true, key: 'pyramid:' + [top, top, 0.24].join(',') });
                if (chimney && tiled) {
                    chimney = false;
                    add(p, [0.6, 1.3, 0.6], 'masonry', palette.wall.map(v => v * 0.9), w * 0.24, h * 0.45 + 0.35, -d * 0.2);
                    add(p, [0.78, 0.14, 0.78], 'masonry', palette.wall.map(v => v * 0.8), w * 0.24, h * 0.45 + 1.05, -d * 0.2);
                }
            }
            // A roof round a yard (b1346): a cap along its ridge square, a cap up each outer
            // corner, eave boards round both edges. The side caps run into the front and
            // back ones a little, a touch lower and narrower, so no two faces share a plane.
            if (p.kind === 'ringRoof' && roofs.includes(p.tex)) {
                const [outer, inner, h] = p.args, O = outer / 2, I = inner / 2, R = (O + I) / 2;
                const tiled = p.tex !== 'thatch' && p.tex !== 'turf', tone = (p.tint || [1, 1, 1]).map(v => v * (tiled ? 0.72 : 0.82));
                for (const s of [-1, 1]) {
                    add(p, [2 * R + 0.3, 0.2, 0.3], p.tex, tone, 0, h + 0.02, s * R);
                    add(p, [0.28, 0.2, 2 * R - 0.24], p.tex, tone, s * R, h + 0.01, 0);
                    add(p, [outer + 0.04, 0.14, 0.1], 'wood', board, 0, 0.02, s * (O - 0.02));
                    add(p, [0.1, 0.14, outer - 0.16], 'wood', board, s * (O - 0.02), 0.02, 0);
                    add(p, [inner + 0.2, 0.14, 0.1], 'wood', board, 0, 0.02, s * (I + 0.02));
                    add(p, [0.1, 0.14, inner - 0.08], 'wood', board, s * (I + 0.02), 0.02, 0);
                }
                for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                    const run = Math.SQRT2 * (O - R), slant = Math.hypot(run, h), dx = -sx * (O - R), dz = -sz * (O - R);
                    add(p, [tiled ? 0.2 : 0.26, 0.14, slant - 0.1], p.tex, tone,
                        sx * (O + R) / 2 + sx * 0.02, h / 2 + 0.03, sz * (O + R) / 2 + sz * 0.02, -Math.atan2(h, run), Math.atan2(dx, dz));
                }
            }
            if (p.kind === 'prism' && (roofs.includes(p.tex) || greekTiled(p)) && p.args[0] > 2 && p.args[2] > 0.8) {
                const [w, d, h] = p.args, half = d / 2, slope = Math.hypot(h, half);
                const tiled = p.tex !== 'thatch' && p.tex !== 'turf', greek = greekTiled(p), tex = greek ? 'rooftile' : p.tex;
                const tone = (greek ? palette.roof : (p.tint || [1, 1, 1])).map(v => v * (tiled ? 0.72 : 0.82));
                // The ridge: tiles laid over the top, or a bound roll of straw.
                add(p, [w + (tiled ? 0.12 : 0.08), tiled ? 0.2 : 0.26, tiled ? 0.3 : 0.42], tex, tone, 0, h + (tiled ? 0.02 : 0.04), 0);
                // The gable ends: the wall's plaster, or timber under thatch, just proud of
                // the roof's own end and a little inside its slopes.
                const inner = Math.max(0.2, half - 0.12), gh = h * inner / half;
                for (const x of [-1, 1]) details.push({ kind: 'prism', args: [0.05, inner * 2, gh], tex: tiled ? 'plaster' : 'wood',
                    tint: tiled ? palette.wall : board, m: at(p, x * (w / 2 + 0.025), 0, 0), visualOnly: true, trim: true, key: 'prism:' + [0.05, inner * 2, gh].join(',') });
                // Eave boards: the roof's edge has a thickness, where it was a knife's edge.
                for (const s of [-1, 1]) add(p, [w + 0.04, 0.16, 0.12], 'wood', board, 0, 0.02, s * (half - 0.02));
                // Bargeboards up both gables, at both ends, from past the eave to under the
                // ridge cap: the two of a gable met over the ridge in one plane (b1327).
                // (The steeper the gable, the further below the ridge the board's upper edge reaches across.)
                const stop = Math.max(0.1, 0.08 * h / half + 0.02), back = (stop + 0.05) / 2 / slope;
                for (const x of [-1, 1]) for (const s of [-1, 1])
                    add(p, [0.1, 0.16, slope + 0.05 - stop], 'wood', board, x * (w / 2 + 0.03), h / 2 + 0.03 - h * back, s * (half / 2 + half * back), s * Math.atan2(h, half));
                if (chimney && tiled) {
                    chimney = false;
                    // Through the back slope, off to one side: its foot is under the roof.
                    const z = -half * 0.42, y = h * (1 - 0.42);
                    add(p, [0.62, 1.5, 0.62], 'masonry', palette.wall.map(v => v * 0.9), w * 0.28, y + 0.45, z);
                    add(p, [0.8, 0.14, 0.8], 'masonry', palette.wall.map(v => v * 0.8), w * 0.28, y + 1.25, z);
                }
            }
            if (p.kind === 'box' && ['plaster', 'masonry', 'limestone'].includes(p.tex) && !p.visualOnly
                && p.args[0] > 2.6 && p.args[1] > 1.8 && p.args[2] > 2.2) {
                const [w, h, d] = p.args, tint = (p.tint || palette.wall).map(v => v * 0.88);
                const course = 0.34, n = Math.floor((h - 0.2) / course);
                // Plain dressed stones (b1327): a quoin is one stone, not a patch of the wall's courses.
                for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                    const args = [n, course, sx, sz];
                    details.push({ kind: 'quoins', args, tex: 'white', tint: tint.map(v => v * 0.78), m: at(p, sx * w / 2, -h / 2, sz * d / 2),
                        visualOnly: true, trim: true, key: 'quoins:' + args.join(',') });
                }
            }
        }
    };

    // Weathered reed thatch, the Yamato's Iron Age roofs (b1328): greyer than new straw.
    EngineBuildings.REED = [.72, .71, .64];
    // The blue of a Cycladic house's shutters (b1332).
    EngineBuildings.GREEK_BLUE = [.16, .37, .70];

    // Windows in a wall (build 1214). A wall at least twoFloors high has a row of windows to
    // each floor, their middles lower and upper of its height below and above its own
    // middle; a lower wall has one row, a touch above its middle (row), as it always had.
    EngineBuildings.WINDOWS = { twoFloors: 3.6, lower: 0.225, upper: 0.20, row: 0.02 };
    // The Wonders: monuments, which the trims of build 1214 leave as they were.
    EngineBuildings.MONUMENTS = ['wonder', 'pyramid', 'akropolis', 'firetemple', 'shrine', 'colosseum', 'longhall', 'el_castillo'];

    // The innermost plank reaches .60 inward from its post. Leave another
    // .18 clear of every solid part, including trim, steps and roof overhangs.
    // Front and back can differ substantially on a building with stairs.
    EngineBuildings.siteFor = (bounds, age, type) => {
        // The early poles need less space than a walkway and ladder.
        const polesOnly = age === 'stone' || (age === 'neolithic' && type !== 'farm');
        const margin = .35 + (polesOnly ? .46 : .60 + .18);
        const w = Math.max(polesOnly ? 4.2 : 5.9, 2 * (bounds.outerX + margin));
        const d = Math.max(polesOnly ? 4.2 : 5.5, bounds.frontZ - bounds.rearZ + 2 * margin);
        const frame = EngineBuildings.site(w, d, bounds.top, age, type);
        const offset = (bounds.frontZ + bounds.rearZ) / 2;
        for (const piece of frame) piece.m[14] += offset;
        return frame;
    };

    // Temporary equipment only. Both shadow and colour passes share the
    // finished model, revealed from the ground up alongside this frame.
    EngineBuildings.site = (w, d, h = 4, age = 'iron', type) => {
        const p = [];
        const px = w/2 - .35, pz = d/2 - .35;
        const beam = (x,y,z,a,b,c,rx=0,rz=0) =>
            part(p,'box',[a,b,c],'wood',{x,y,z,rx,rz});
        // A hide shelter needs only a marked plot. Fields also stay at ground
        // level regardless of crop height. Later farmers get a workbench.
        if (age === 'stone' || type === 'farm' || h < 2) {
            for (const x of [-px,px]) for (const z of [-pz,pz])
                part(p,'cylinder',[.065,.105,1.3,6],'bark',{x,y:.65,z});
            if (age !== 'stone') {
                for (const x of [-px+.26,-px+1.5]) beam(x,.28,pz,.14,.56,.58);
                beam(-px+.88,.615,pz,1.76,.11,.58);
            }
            part(p,'box',[.62,.45,.05],'cloth',{x:px-.29,y:1.04,z:pz,team:true});
            return p;
        }

        // Lash unsawn poles along the sides and back. The open front keeps
        // even a low frame clear of the doorway. Short spans share a post.
        if (age === 'neolithic') {
            const rail = Math.min(3.6,Math.max(1.65,h*.44));
            const stick = (x,y,z,len,r,rx=0,rz=0) =>
                part(p,'cylinder',[r*.8,r,len,6],'bark',{x,y,z,rx,rz});
            const upright = (x,z,i,side) => {
                const height = rail + .38 + (i%3)*.12;
                stick(x,height/2,z,height,.125);
                // Pale fibre windings above and below each joint.
                for (const sign of [-1,1]) {
                    part(p,'cylinder',[.134,.14,.105,7],'thatch',{x,y:rail+sign*.135,z});
                    // Cross the exposed face of the rail between the windings.
                    const offset = .17 + sign*.012;
                    part(p,'cylinder',[.038,.038,.39,5],'thatch',side
                        ? {x:x+side*offset,y:rail,z,rx:sign*.75}
                        : {x,y:rail,z:z-offset,rz:sign*.75});
                }
            };
            const sides = Math.ceil(2*pz/4), rear = Math.ceil(2*px/4);
            for (const sign of [-1,1]) {
                for (let i=0;i<=sides;i++) upright(sign*px,-pz+2*pz*i/sides,i,sign);
                stick(sign*(px+.115),rail,0,d,.105,Math.PI/2);
                // Brace the front bay from the foot of the second post.
                const rise=rail-.26, span=2*pz/sides;
                stick(sign*(px+.08),rail-rise/2,pz-span/2,Math.hypot(rise,span),.083,Math.atan2(span,rise));
            }
            for (let i=1;i<rear;i++) upright(-px+2*px*i/rear,-pz,i,0);
            stick(0,rail,-pz-.115,w,.105,0,Math.PI/2);
            part(p,'box',[.64,.52,.05],'cloth',{x:px-.29,y:rail-.42,z:pz,team:true});
            return p;
        }

        // Bronze Age roundwood gives way to banded, squared Iron Age
        // standards. Both support the same continuous planked walkway.
        const iron = age === 'iron';
        const deck = Math.max(2.12,h*.55);
        const high = Math.max(deck+1.05,h+.24);
        const post = (x,z) => {
            if (iron) {
                beam(x,high/2,z,.22,high,.22);
                part(p,'box',[.27,.18,.27],'iron',{x,y:deck+.18,z});
            } else {
                part(p,'cylinder',[.095,.13,high,6],'bark',{x,y:high/2,z});
            }
        };
        // Add intermediate standards on long spans, with an open bay at +Z.
        const bays = Math.ceil(2*pz/4);
        for (const sign of [-1,1]) {
            for (let j=0;j<=bays;j++) post(sign*px,-pz+2*pz*j/bays);
            const across = Math.ceil(px/4);
            for (let j=1;j<across;j++) post(sign*px*j/across,-pz);
            if (px>3.55) post(sign*px*.48,pz);
            if (iron) {
                // Short corner braces meet the underside of the front beam.
                beam(sign*(px-.37),deck-.6,pz,Math.hypot(.74,.74),.15,.15,0,-sign*Math.PI/4);
            }
            beam(0,high-.28,sign*pz,w,.16,.17);
            beam(sign*px,high-.5,0,.16,.16,d);
            // Full perimeter walkway. Butt the shorter planks against the
            // long ones, without overlapping faces at the four corners.
            for (const off of [.06,.43]) {
                beam(0,deck,sign*(pz-off),w,.13,.34);
                beam(sign*(px-off),deck,0,.34,.13,2*(pz-.60));
            }
            beam(sign*px,deck-.16,0,.2,.19,d);
            beam(0,deck-.15,sign*pz,2*px-.2,.17,.19);
            // Tie the inner boards to the outer posts at every corner.
            for (const end of [-1,1])
                beam(sign*(px-.31),deck-.125,end*(pz-.60),.78,.12,.26);
            const dy=deck-.7;
            beam(sign*(px+.1),.5+dy/2,0,.14,.15,Math.hypot(dy,2*pz),-sign*Math.atan2(dy,2*pz));
            beam(sign*px*.5,deck*.5+.15,-pz-.09,Math.hypot(px,deck-.3),.15,.12,0,sign*Math.atan2(deck-.3,px));
        }
        post(0,-pz);
        // Keep ladder and stores in the outer bays, away from the doorway.
        const x=-px+.72, height=deck+.32, slope=.8/deck, tilt=-Math.atan(slope);
        const ladderZ = y => pz + .15 + (deck-y)*slope;
        for (const side of [-1,1])
            beam(x+side*.4,height/2,ladderZ(height/2),.095,height/Math.cos(tilt),.11,tilt);
        const steps=Math.ceil(height/.42);
        for(let i=1;i<steps;i++){
            const y=height*i/steps;
            beam(x,y,ladderZ(y)+.06,.87,.08,.105,tilt);
        }
        part(p,'box',[.86,.85,.07],'cloth',{x:px-.78,y:high-.67,z:pz+.10,team:true});
        for (let i=0;i<3;i++) beam(px-.85,.1+i*.2,pz+.45,1.28-.12*i,.2,.62);
        return p;
    };

    // Optional courtyard dressing, deliberately separate from collision bounds.
    // The yard (overhaul step A5): what stands beside each kind of building and says what
    // it is for, and whose it is. Until build 1199 only a house and a Town Center had
    // anything outside (two jars and a hearth); a barracks, an archery range, an academy,
    // a temple, a tower and a farm stood bare on the grass, and looked the same in every
    // civilization. The Greeks came first (b1199), the other six in b1200.
    //
    // Everything stands at the building's front left corner: left of the wall, and so far
    // forward that the building does not hide it. The picture is always taken from the
    // front right, so what stands beside the left wall further back is behind the house
    // (the first version of this yard was, and nothing of it could be seen), and of two
    // things the one that stands as far left as it stands back is behind the other. That
    // corner is clear of the door, the runner before it and the flag at the front right.
    // It is dressing: merged per material, drawn on High only and only from close by, and
    // no part of the footprint -- a unit can walk through it. Materials and tints are kept
    // few: every one is one more draw for each building in view.
    //
    // yardKit: the pieces the yards are put together from. at(u, v) is a place u left of
    // the left wall and v forward of the front wall; a thing there shows when u + v > 0.
    //
    // A house, a tower and a farm are built many times over, and a town of them had the
    // same woodpile at the same corner of every house. So their yards come in several
    // layouts (b1201, yardPlace below): the same things, standing elsewhere. The place
    // says which side they stand on, and a seed that shifts each of them a little.
    //   left (as ever): at(u, v) = u left of the left wall, v forward of the front wall.
    //   right: at(u, v) = beside the right wall, running back from the front corner. It
    //     is the left layout turned round the building, so what stood apart in the picture
    //     still does; the right wall faces the camera, and nothing there is hidden. It
    //     keeps behind the front wall's line: the flag stands before the right corner.
    // Nothing is mirrored or turned (a mirrored mesh would be drawn inside out): only the
    // places change.
    const yardKit = (parts, foot, place = {}) => {
        const wall = -foot.ex, front = foot.ez, half = Math.PI / 2, right = place.side === 'R';
        const P = (kind, args, tex, t) => part(parts, kind, args, tex, t);
        // fx, fz: beside a farm's edge, by default at its far left corner. A farm is a
        // flat field and hides nothing, so its yard may stand at either side.
        const slot = FARM_SLOTS[place.slot || 0];
        // out: the way from the building, -1 on its left and +1 on its right.
        const k = { P, half, wall, front, out: place.slot ? slot[0] : right ? 1 : -1, fx: slot[0] * (foot.ex + 1.0), fz: slot[1] * foot.ez };
        let calls = 0;
        k.at = (u, v) => {
            const n = calls++;
            // Outward and forward only: nearer the wall or further back it would be hidden.
            // (Up to a unit: with less, two layouts on one side could not be told apart.)
            if (place.seed) { u += yardNoise(place.seed, n * 2) * .9; v += yardNoise(place.seed, n * 2 + 1) * 1.0 - .15; }
            return right ? [foot.ex + v + 1.2, front - u] : [wall - u, front + v];
        };
        // Six logs, three, two and one, their ends to the viewer: firewood, or rice bales.
        k.logs = (x, z, r = .14, len = 1.15, tex = 'bark') => { for (let i = 0; i < 6; i++) { const up = i > 4 ? 2 : i > 2 ? 1 : 0, c = i - [0, 3, 5][up];
            P('cylinder', [r, r, len, 7], tex, { x: x + (c - (2 - up) / 2) * r * (29 / 14), y: r + up * r * (25 / 14), z, rx: half }); } };
        // A tower's store of arrows, running away from the building from x (b1328): a barrel
        // of them and a quiver. It was a heap of five stones to throw, which read as cannon
        // balls and was stacked as no balls can be (asp67).
        k.arrowStore = (x, z) => { k.barrel(x, z, .6); k.arrows(x, z, .45); k.quiver(x + k.out * .55, z + .18); };
        k.jar = (x, z, h, tint) => { P('cylinder', [.3 * h, .21 * h, h * .65, 8], 'white', { x, y: h * .325, z, tint });
            P('cylinder', [.15 * h, .3 * h, h * .35, 8], 'white', { x, y: h * .825, z, tint }); };
        // Three small pots on a stall's table.
        k.pots = (x, z, tint) => { for (let i = 0; i < 3; i++) P('cylinder', [.11, .08, .22, 8], 'white', { x: x - .45 + i * .3, y: .925, z: z + .12, tint }); };
        // n pointed jars standing in a wooden frame.
        k.amphorae = (x, z, n, tint) => {
            for (const dz of [-.2, .2]) P('box', [n * .4 + .1, .06, .06], 'wood', { x, y: .3, z: z + dz });
            for (let i = 0; i < n; i++) { const ax = x + (i - (n - 1) / 2) * .4;
                P('cylinder', [.17, .04, .6, 8], 'white', { x: ax, y: .34, z, tint });
                P('cylinder', [.06, .17, .16, 8], 'white', { x: ax, y: .72, z, tint });
                P('cylinder', [.075, .06, .14, 8], 'white', { x: ax, y: .87, z, tint }); }
        };
        // A barrel with two hoops, standing, or lying with its ends to the viewer.
        k.barrel = (x, z, h = .8, lying = false, y0 = 0) => { const r = h * .34;
            P('cylinder', [r, r, h, 10], 'wood', lying ? { x, y: y0 + r, z, rx: half } : { x, y: y0 + h / 2, z });
            for (const s of [-.3, .3]) P('cylinder', [r * 1.06, r * 1.06, .06, 10], 'bark', lying ? { x, y: y0 + r, z: z + s * h, rx: half } : { x, y: y0 + h / 2 + s * h, z }); };
        k.basket = (x, z, fill, r = .26) => { P('cylinder', [r, r * .72, .32, 9], 'thatch', { x, y: .16, z });
            if (fill) P('sphere', [r * .9, 7, 4], 'white', { x, y: .3, z, sy: .45, tint: fill }); };
        // A market stall: four poles, a roof that slopes down to the front, a table.
        k.stall = (x, z, roof, tint) => {
            for (const [dx, dz] of [[-.8, -.6], [.8, -.6], [-.8, .6], [.8, .6]]) { const h = dz > 0 ? 1.55 : 1.85; P('cylinder', [.045, .05, h, 6], 'bark', { x: x + dx, y: h / 2, z: z + dz }); }
            P('box', [1.9, .04, 1.5], roof, { x, y: 1.72, z, rx: .2, tint });
            P('box', [1.5, .07, .7], 'wood', { x, y: .78, z });
            for (const [dx, dz] of [[-.65, -.28], [.65, -.28], [-.65, .28], [.65, .28]]) P('box', [.07, .76, .07], 'wood', { x: x + dx, y: .38, z: z + dz });
        };
        // A handcart: a bed with side boards on two wheels, its shafts resting on the ground.
        k.cart = (x, z) => {
            P('box', [1.3, .1, .75], 'wood', { x, y: .55, z });
            for (const side of [-1, 1]) {
                P('cylinder', [.36, .36, .07, 12], 'wood', { x: x + .1, y: .36, z: z + side * .44, rx: half });
                P('box', [1.3, .2, .05], 'wood', { x, y: .7, z: z + side * .35 });
                P('box', [1.0, .05, .05], 'wood', { x: x + 1.1, y: .42, z: z + side * .3, rz: -.26 });
            }
        };
        // A sledge: two runners and two cross bars. What it carries is the caller's.
        k.sledge = (x, z) => { for (const s of [-1, 1]) { P('box', [1.7, .1, .1], 'wood', { x, y: .05, z: z + s * .3 }); P('box', [.08, .08, .75], 'wood', { x: x + s * .55, y: .14, z }); } };
        // A rack of four spears leaning back onto its rail from in front of it, points up.
        k.rack = (x, z, tip = 'iron') => {
            for (const side of [-1, 1]) P('cylinder', [.05, .06, 1.25, 6], 'bark', { x: x + side * .75, y: .625, z });
            P('cylinder', [.04, .04, 1.6, 6], 'bark', { x, y: 1.15, z, rz: half });
            for (let i = 0; i < 4; i++) { const sx = x - .5 + i * .33;
                P('cylinder', [.02, .02, 1.9, 5], 'wood', { x: sx, y: .93, z: z + .28, rx: -.3 });
                P('cylinder', [0, .035, .2, 5], tip, { x: sx, y: .93 + 1.05 * .9553, z: z + .28 - 1.05 * .2955, rx: -.3 }); }
        };
        // A round shield standing on its rim, leaning back, a boss in its middle.
        k.shield = (x, z, tex, tint, boss = 'iron', r = .36) => { P('cylinder', [r, r, .05, 12], tex, { x, y: r, z, rx: half - .28, tint });
            P('sphere', [.09, 6, 4], boss, { x, y: r + .01, z: z + .05 }); };
        // A tall shield leaning back: a board, rounded at the top or with a boss.
        k.tall = (x, z, w, h, tex, tint, top) => { P('box', [w, h, .06], tex, { x, y: h * .48, z, rx: -.28, tint });
            if (top === 'round') P('cylinder', [w / 2, w / 2, .06, 10], tex, { x, y: h * .96, z: z - h * .138, rx: half - .28, tint });
            if (top === 'boss') P('sphere', [.1, 6, 4], 'iron', { x, y: h * .48, z: z + .06 }); };
        // A straw man on a stake.
        k.dummy = (x, z) => { P('cylinder', [.05, .06, 1.5, 6], 'bark', { x, y: .75, z }); P('cylinder', [.035, .035, .9, 6], 'bark', { x, y: 1.18, z, rz: half });
            P('cylinder', [.17, .2, .62, 8], 'thatch', { x, y: .95, z }); P('sphere', [.15, 7, 5], 'thatch', { x, y: 1.45, z }); };
        // A target on three legs, facing the front: a drum of straw (or of wood) with a pale
        // ring and a red centre.
        k.butt = (x, z, tex = 'thatch') => { const lean = half - .12;
            for (const a of [.5, 2.6, 4.7]) P('cylinder', [.03, .035, 1.3, 5], 'bark', { x: x + Math.cos(a) * .24, y: .62, z: z - .2 + Math.sin(a) * .2, rx: Math.sin(a) * .2 + .1, rz: -Math.cos(a) * .2 });
            P('cylinder', [.46, .46, .2, 14], tex, { x, y: 1.0, z, rx: lean });
            P('cylinder', [.3, .3, .02, 12], 'white', { x, y: 1.0 + .11 * .12, z: z + .11 * .993, rx: lean, tint: [.85, .82, .72] });
            P('cylinder', [.12, .12, .02, 10], 'white', { x, y: 1.0 + .125 * .12, z: z + .125 * .993, rx: lean, tint: [.68, .33, .20] }); };
        // Three arrows standing in something, their heads down, from height y0.
        k.arrows = (x, z, y0) => { for (const [dx, dz] of [[-.07, 0], [.06, .05], [0, -.07]]) P('cylinder', [.012, .012, .75, 4], 'wood', { x: x + dx, y: y0 + .3, z: z + dz, rz: -dx * 2, rx: dz * 2 }); };
        k.quiver = (x, z) => { P('cylinder', [.2, .16, .5, 8], 'thatch', { x, y: .25, z }); k.arrows(x, z, .3); };
        k.bench = (x, z, tex = 'rock') => { for (const side of [-1, 1]) P('box', [.3, .36, .45], tex, { x: x + side * .5, y: .18, z }); P('box', [1.45, .1, .5], tex, { x, y: .41, z }); };
        // A bronze bowl on three legs.
        k.tripod = (x, z) => { for (const a of [0, 2.094, 4.189]) P('cylinder', [.02, .025, .9, 5], 'iron', { x: x + Math.cos(a) * .13, y: .44, z: z + Math.sin(a) * .13, rx: -Math.sin(a) * .15, rz: Math.cos(a) * .15 });
            P('cylinder', [.2, .1, .14, 10], 'iron', { x, y: .95, z }); };
        k.haystack = (x, z) => { P('cylinder', [.03, .03, 1.7, 5], 'bark', { x, y: .85, z }); P('cylinder', [.14, .8, 1.25, 10], 'thatch', { x, y: .625, z }); };
        k.sundial = (x, z) => { P('cylinder', [.14, .17, .8, 8], 'plaster', { x, y: .4, z }); P('cylinder', [.26, .26, .04, 12], 'rock', { x, y: .84, z, rx: .35 }); };
        // A standing stone slab on a base, with a cap (a stela) or a point (a rune stone).
        k.slab = (x, z, tex, w, h, top) => { P('box', [w + .16, .14, .4], tex, { x, y: .07, z }); P('box', [w, h, .2], tex, { x, y: .14 + h / 2, z });
            if (top === 'cap') P('box', [w + .08, .1, .26], tex, { x, y: .19 + h, z });
            if (top === 'round') P('cylinder', [w / 2, w / 2, .2, 12], tex, { x, y: .14 + h, z, rx: half });
            if (top === 'point') P('pyramid', [w, .2, .4], tex, { x, y: .14 + h, z }); };
        // A stone lantern: foot, shaft, table, light box and roof.
        k.lantern = (x, z) => { P('cylinder', [.2, .27, .14, 8], 'rock', { x, y: .07, z }); P('cylinder', [.09, .11, .6, 8], 'rock', { x, y: .44, z });
            P('box', [.4, .07, .4], 'rock', { x, y: .775, z }); P('box', [.26, .26, .26], 'rock', { x, y: .94, z }); P('pyramid', [.56, .56, .24], 'rock', { x, y: 1.07, z }); };
        // A small cypress in a glazed pot: the woods' cypress, a third of its size (b1352).
        k.pot = (x, z, tint) => { P('cylinder', [.24, .18, .34, 8], 'white', { x, y: .17, z, tint }); P('cylinder', [.03, .045, .4, 5], 'worldBark', { x, y: .5, z });
            P('cypressCrown', [Math.floor(Math.abs(x + z) * 7) % 4, .6, 2.9], 'worldFoliage', { x, y: 1.16, z, sx: .4, sy: .4, sz: .4 }); };
        // An axe: a handle and an iron head, struck into something at (x, y, z).
        k.axe = (x, y, z) => { P('cylinder', [.02, .022, .6, 5], 'wood', { x: x - .14, y: y + .24, z, rz: .5 }); P('box', [.18, .12, .03], 'iron', { x: x + .02, y: y + .04, z, rz: .5 }); };
        // Two posts and a rail between them, along x.
        k.rail = (x, z, len, h) => { for (const s of [-1, 1]) P('cylinder', [.04, .05, h, 6], 'bark', { x: x + s * len / 2, y: h / 2, z }); P('cylinder', [.03, .03, len + .1, 6], 'bark', { x, y: h - .06, z, rz: half }); };
        return k;
    };

    // A number in [0, 1) from a seed and a count. It is for the look only: it has nothing
    // to do with the game's random numbers, and nothing in the rules reads a yard.
    const yardNoise = (seed, n) => { const v = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
    // Where a farm's yard stands: the side (-1 left, +1 right) and how far along the edge,
    // in half-depths of the field from its middle (negative: toward the back).
    const FARM_SLOTS = [[-1, -.6], [-1, -.1], [-1, .3], [1, -.5]];
    // How many layouts the yard of a building comes in. A building not named has one.
    const YARD_VARIANTS = { house: 6, tower: 4, farm: 4 };
    // The layout of a variant. jars: the side the two jars stand on; yard: the place for
    // yardKit. The two never stand on the right together: beside the right wall there is
    // room for one of them. The hearth stays on the left in every layout: on the right its
    // light falls on the wall the camera sees and paints it orange at noon (tried, b1201).
    // Variant 0 is the layout every building had.
    const yardPlace = (type, variant) => {
        const n = YARD_VARIANTS[type] || 1, v = ((variant | 0) % n + n) % n;
        if (type === 'house') return { jars: v === 2 || v === 3 ? 'R' : 'L', seed: v, yard: { side: v >= 4 ? 'R' : 'L', seed: v } };
        if (type === 'tower') return { jars: 'L', seed: 0, yard: { side: v >= 2 ? 'R' : 'L', seed: v } };
        if (type === 'farm') return { jars: 'L', seed: 0, yard: { slot: v } };
        return { jars: 'L', seed: 0, yard: {} };
    };
    EngineBuildings.YARD_VARIANTS = YARD_VARIANTS;
    // Which layout a building at (x, z) has: the same one every time it is drawn, on every
    // machine and in every replay, and not the same as its neighbour's as a rule.
    EngineBuildings.yardVariant = (type, x, z) => {
        const n = YARD_VARIANTS[type];
        if (!n) return 0;
        let h = Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663);
        h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
        return (h >>> 0) % n;
    };

    const CLAY = [.68, .33, .20], RED = [.60, .12, .10], PALE = [.85, .82, .72];
    const YARDS = {
        greek: (k, type) => {
            const { P, at, half, wall, front } = k;
            if (type === 'house') k.logs(...at(.9, .75));
            else if (type === 'town_center') {
                // A market stall under a striped awning with three small jars and a crate, and a
                // handcart to its left (out in front of the stall, not behind it).
                const [x, z] = at(1.5, .1);
                k.stall(x, z, 'awning'); k.pots(x, z, CLAY);
                P('box', [.34, .26, .34], 'wood', { x: x + .45, y: .945, z: z - .1, ry: .3 });
                k.cart(...at(3.5, 1.6));
            } else if (type === 'barracks') {
                // A rack of four spears, two round shields, and a straw man on a stake.
                k.rack(...at(1.0, .25)); k.shield(...at(1.75, 1.15), 'wood'); k.shield(...at(2.55, 1.15), 'wood'); k.dummy(...at(2.9, -.4));
            } else if (type === 'archery_range') { k.butt(...at(1.1, .3)); k.butt(...at(2.6, -.6)); }
            else if (type === 'academy') {
                // A stone bench, a fallen column in two drums with its capital, and a sundial.
                k.bench(...at(1.1, .5));
                P('cylinder', [.2, .2, .6, 10], 'plaster', { x: wall - 2.6, y: .2, z: front - .5, rz: half });
                P('cylinder', [.2, .2, .5, 10], 'plaster', { x: wall - 3.3, y: .2, z: front - .25, ry: .4, rz: half });
                P('box', [.5, .14, .5], 'plaster', { x: wall - 2.2, y: .07, z: front - 1.1, ry: .5 });
                k.sundial(...at(2.6, 1.3));
            } else if (type === 'temple') {
                // An altar of two blocks, and two bronze bowls on three legs.
                const [x, z] = at(1.3, .6);
                P('box', [1.0, .6, .7], 'plaster', { x, y: .3, z }); P('box', [1.15, .1, .85], 'plaster', { x, y: .65, z });
                k.tripod(...at(.7, -.4)); k.tripod(...at(2.6, .1));
            } else if (type === 'tower') { k.logs(...at(.8, .7)); k.arrowStore(...at(1.6, -.2)); }
            else if (type === 'farm') k.haystack(k.fx, k.fz);
        },

        // Egypt: mud brick, big ochre jars, a stone on a sledge, a water lift at the field.
        egyptian: (k, type) => {
            const { P, at, half } = k, ochre = [.75, .58, .35], copper = [.72, .42, .22];
            if (type === 'house') {
                // Mud bricks stacked to dry, and a water jar.
                const [x, z] = at(1.1, .8);
                for (let i = 0; i < 7; i++) { const row = i < 3 ? 0 : i < 6 ? 1 : 2, c = i - row * 3;
                    P('box', [.46, .17, .3], 'white', { x: x + (row === 2 ? 0 : (c - 1) * .5) + (row % 2) * .1, y: .085 + row * .18, z, ry: row === 2 ? .5 : 0, tint: ochre }); }
                k.jar(...at(2.3, .5), .8, ochre);
            } else if (type === 'town_center') {
                // A stall under plain linen, two storage jars, and a block of stone on a sledge.
                const [x, z] = at(1.5, .1);
                k.stall(x, z, 'plaster'); k.pots(x, z, ochre);
                k.jar(...at(2.9, .9), 1.0, ochre); k.jar(...at(3.5, .5), .75, ochre);
                const [sx, sz] = at(3.7, 2.0);
                k.sledge(sx, sz); P('box', [.95, .6, .6], 'limestone', { x: sx, y: .48, z: sz });
            } else if (type === 'barracks') {
                // Spears, two tall hide shields with rounded tops, a straw man.
                k.rack(...at(1.0, .25)); k.tall(...at(1.75, 1.15), .52, .9, 'leather', null, 'round'); k.tall(...at(2.55, 1.15), .52, .9, 'leather', null, 'round'); k.dummy(...at(2.9, -.4));
            } else if (type === 'archery_range') {
                // The target of the kings: a copper ingot on a post, two arrows in it.
                for (const [x, z] of [at(1.1, .3), at(2.6, -.6)]) {
                    P('cylinder', [.05, .06, 1.3, 6], 'bark', { x, y: .65, z });
                    P('box', [.7, .5, .06], 'white', { x, y: 1.2, z: z + .06, tint: copper });
                    for (const dx of [-.14, .1]) P('cylinder', [.012, .012, .5, 4], 'wood', { x: x + dx, y: 1.22 + dx * .5, z: z + .32, rx: half });
                }
            } else if (type === 'academy') {
                // A scribe's place: a reed mat, a low table with two rolls, and a stela.
                const [x, z] = at(1.4, .8);
                P('box', [1.5, .03, 1.0], 'thatch', { x, y: .02, z });
                P('box', [.7, .22, .4], 'wood', { x, y: .14, z });
                for (const dz of [-.08, .08]) P('cylinder', [.04, .04, .42, 6], 'plaster', { x: x + dz, y: .29, z: z + dz, rz: half });
                k.jar(x - .52, z + .28, .45, ochre);
                k.slab(...at(3.0, .3), 'limestone', .56, 1.25, 'round');
            } else if (type === 'temple') {
                // An offering table with bread and a jar, and two standards with the sun's disc.
                const [x, z] = at(1.3, .7);
                for (const s of [-1, 1]) P('box', [.14, .5, .5], 'limestone', { x: x + s * .4, y: .25, z });
                P('box', [1.1, .1, .6], 'limestone', { x, y: .55, z });
                for (const dx of [-.3, .05]) P('sphere', [.11, 7, 4], 'white', { x: x + dx, y: .66, z, sy: .6, tint: ochre });
                for (const [px, pz] of [at(2.8, .2), at(2.2, 2.0)]) { P('cylinder', [.03, .035, 2.0, 6], 'bark', { x: px, y: 1.0, z: pz }); P('cylinder', [.3, .3, .04, 14], 'white', { x: px, y: 2.15, z: pz, rx: half, tint: [.95, .74, .20] }); }
            } else if (type === 'tower') { k.logs(...at(.8, .7)); k.arrowStore(...at(1.6, -.2)); k.jar(...at(2.5, 1.3), .7, ochre); k.jar(...at(3.0, 1.1), .55, ochre); }
            else if (type === 'farm') {
                // A water lift: a long pole on a frame, a bucket on a rope at its long end over
                // the field, a ball of mud at its short one.
                // (The long end is the one over the field, whichever edge the lift stands at.)
                const x = k.fx, z = k.fz, to = -k.out, dx = to * Math.sin(1.17), dy = Math.cos(1.17);
                for (const s of [-1, 1]) P('cylinder', [.05, .06, 1.7, 6], 'bark', { x, y: .85, z: z + s * .2 });
                P('cylinder', [.03, .03, .5, 5], 'bark', { x, y: 1.6, z, rx: half });
                P('cylinder', [.035, .05, 2.8, 6], 'bark', { x: x + .5 * dx, y: 1.63 + .5 * dy, z, rz: -1.17 * to });
                P('sphere', [.22, 7, 5], 'white', { x: x - .9 * dx, y: 1.63 - .9 * dy, z, tint: ochre });
                P('cylinder', [.012, .012, 1.4, 4], 'bark', { x: x + 1.9 * dx, y: 1.63 + 1.9 * dy - .7, z });
                P('cylinder', [.13, .1, .22, 8], 'leather', { x: x + 1.9 * dx, y: 1.63 + 1.9 * dy - 1.5, z });
            }
        },

        // Persia: carpets, turquoise glaze, wicker shields, a garden pool, a fire on its altar.
        persian: (k, type) => {
            const { P, at, half } = k, turq = [.25, .58, .60], crimson = [.62, .14, .16];
            if (type === 'house') {
                // A carpet hung over a rail to air.
                const [x, z] = at(1.2, .8);
                k.rail(x, z, 1.3, 1.3);
                P('box', [1.1, .85, .04], 'cloth', { x, y: .8, z, tint: crimson });
                for (const y of [.55, 1.05]) P('box', [1.1, .08, .05], 'white', { x, y, z, tint: turq });
            } else if (type === 'town_center') {
                // A bazaar stall with rolled carpets, a carpet spread before it, two glazed jars, a cart.
                const [x, z] = at(1.5, .1);
                k.stall(x, z, 'awning');
                for (const [dy, dz] of [[0, -.12], [0, .1], [.16, -.01]]) P('cylinder', [.09, .09, .7, 7], 'cloth', { x, y: .905 + dy, z: z + dz, rz: half, tint: crimson });
                const [cx, cz] = at(1.5, 1.7);
                P('box', [1.3, .03, .9], 'cloth', { x: cx, y: .02, z: cz, tint: crimson }); P('box', [.9, .035, .5], 'white', { x: cx, y: .022, z: cz, tint: turq });
                k.jar(...at(3.0, .8), 1.0, turq); k.jar(...at(3.6, .4), .75, turq);
                k.cart(...at(4.3, 1.5));
            } else if (type === 'barracks') {
                // Spears, a row of three tall wicker shields against a rail, a straw man.
                k.rack(...at(1.0, .25));
                const [x, z] = at(2.5, 1.0);
                k.rail(x, z, 1.9, .85);
                for (const dx of [-.6, 0, .6]) k.tall(x + dx, z + .26, .5, 1.05, 'thatch');
                k.dummy(...at(3.1, -.6));
            } else if (type === 'archery_range') { k.butt(...at(1.1, .3)); k.butt(...at(2.6, -.6)); k.quiver(...at(1.0, 1.6)); }
            else if (type === 'academy') {
                // A garden: a pool of water in a stone rim, two small cypresses in glazed pots, a bench.
                const [x, z] = at(2.4, 1.1);
                P('cylinder', [.75, .8, .16, 8], 'rock', { x, y: .08, z }); P('disc', [.64, 8], 'white', { x, y: .165, z, tint: turq });
                k.pot(...at(.9, .5), turq); k.pot(...at(3.6, .1), turq);
                k.bench(...at(1.1, 2.3));
            } else if (type === 'temple') {
                // The fire: a stepped altar of stone with a bowl, the flame in it, between two cypresses.
                const [x, z] = at(1.8, .9);
                P('box', [1.2, .14, 1.2], 'rock', { x, y: .07, z }); P('box', [.9, .14, .9], 'rock', { x, y: .21, z });
                P('box', [.45, .55, .45], 'rock', { x, y: .555, z }); P('box', [.7, .1, .7], 'rock', { x, y: .88, z });
                P('cylinder', [.26, .16, .12, 10], 'iron', { x, y: .99, z });
                k.pot(...at(.6, .3), turq); k.pot(...at(3.4, 1.3), turq);
                return [x, .9, z];
            } else if (type === 'tower') { k.logs(...at(.8, .7)); k.arrowStore(...at(1.6, -.2)); k.jar(...at(2.5, 1.3), .7, turq); }
            else if (type === 'farm') {
                // A haystack, and three sacks of grain.
                k.haystack(k.fx, k.fz);
                for (const [dx, dy, dz] of [[.1, .19, 1.15], [-.35, .19, 1.3], [-.12, .5, 1.22]]) P('sphere', [.25, 7, 5], 'leather', { x: k.fx + dx, y: dy, z: k.fz + dz, sy: .78 });
            }
        },

        // Yamato: rice bales, a roofed woodpile, stone lanterns, a rock garden, a drum.
        yamato: (k, type) => {
            const { P, at, half } = k, paper = [.90, .88, .80], indigo = [.16, .22, .42], ink = [.10, .10, .11];
            if (type === 'house') {
                // Firewood under a little thatched roof.
                const [x, z] = at(1.1, .8);
                k.logs(x, z);
                for (const [dx, dz, h] of [[-.65, -.5, 1.3], [.65, -.5, 1.3], [-.65, .55, 1.05], [.65, .55, 1.05]]) P('cylinder', [.045, .05, h, 6], 'bark', { x: x + dx, y: h / 2, z: z + dz });
                P('box', [1.6, .07, 1.5], 'thatch', { x, y: 1.22, z, rx: .22 });
            } else if (type === 'town_center') {
                // Rice in straw bales, a stall under indigo cloth with two tubs, and a handcart.
                k.logs(...at(1.4, .9), .24, .75, 'thatch');
                const [x, z] = at(3.1, .0);
                k.stall(x, z, 'cloth', indigo);
                for (const dx of [-.4, .2]) P('cylinder', [.14, .12, .22, 8], 'wood', { x: x + dx, y: .925, z });
                k.cart(...at(3.7, 2.3));
            } else if (type === 'barracks') {
                // Spears, two posts bound with straw to strike at, a straw man.
                k.rack(...at(1.0, .25));
                for (const [x, z] of [at(1.9, 1.3), at(2.8, 1.0)]) { P('cylinder', [.06, .07, 1.25, 6], 'bark', { x, y: .625, z }); P('cylinder', [.12, .12, .45, 8], 'thatch', { x, y: .98, z }); }
                k.dummy(...at(3.1, -.6));
            } else if (type === 'archery_range') {
                // A bank of sand with three paper targets on its slope, and a tub of arrows.
                const [x, z] = at(2.3, -.1), lean = half - .41;
                P('frustum', [2.8, 1.1, 2.4, .3, .85], 'white', { x, y: 0, z, tint: [.66, .57, .40] });
                // Three of them: two read as a pair of eyes.
                for (const dx of [-.82, 0, .82]) for (const [r, tint, out] of [[.23, paper, 0], [.16, ink, .012], [.08, paper, .024]])
                    P('cylinder', [r, r, .02, 12], 'white', { x: x + dx, y: .43 + out * .4, z: z + .39 + out, rx: lean, tint });
                k.quiver(...at(1.0, 1.6));
            } else if (type === 'academy') {
                // A garden of three rocks on raked gravel, and a stone lantern.
                const [x, z] = at(2.5, 1.1);
                P('disc', [1.35, 14], 'white', { x, y: .03, z, tint: [.80, .78, .72] });
                for (const [dx, dz, s, v] of [[-.3, -.2, .55, 0], [.5, .25, .36, 1], [-.1, .6, .24, 2]]) P('crag', [v], 'rock', { x: x + dx, y: .36 * s, z: z + dz, sx: s, sy: s, sz: s });
                k.lantern(...at(.9, .5));
            } else if (type === 'temple') {
                // Two stone lanterns, and the box the offerings are thrown into.
                k.lantern(...at(.8, .6)); k.lantern(...at(3.3, .4));
                const [x, z] = at(2.0, 1.5);
                P('box', [.9, .5, .5], 'wood', { x, y: .25, z }); P('box', [.98, .06, .58], 'bark', { x, y: .53, z });
            } else if (type === 'tower') {
                // The drum that calls the alarm, on its stand, and firewood.
                const [x, z] = at(1.7, .7);
                for (const s of [-1, 1]) P('box', [.08, .7, .7], 'wood', { x: x + s * .25, y: .35, z });
                P('cylinder', [.42, .42, .62, 12], 'wood', { x, y: .98, z, rz: half });
                for (const s of [-1, 1]) P('cylinder', [.4, .4, .02, 12], 'white', { x: x + s * .32, y: .98, z, rz: half, tint: paper });
                k.logs(...at(3.3, .2));
            } else if (type === 'farm') {
                // Rice straw hung on a rack to dry.
                const x = k.fx, z = k.fz;
                for (const s of [-1, 1]) P('cylinder', [.04, .05, 1.3, 6], 'bark', { x, y: .65, z: z + s * .95 });
                P('cylinder', [.03, .03, 2.0, 6], 'bark', { x, y: 1.22, z, rx: half });
                for (let i = 0; i < 5; i++) P('box', [.16, .62, .26], 'thatch', { x, y: .88, z: z - .68 + i * .34 });
            }
        },

        // Rome: jars of oil and wine in their frames, tall red shields, a bust, a statue.
        roman: (k, type) => {
            const { P, at } = k;
            if (type === 'house') k.amphorae(...at(1.1, .8), 3, CLAY);
            else if (type === 'town_center') {
                // A stall, a milestone, and a handcart with two barrels on it.
                const [x, z] = at(1.5, .1);
                k.stall(x, z, 'awning'); k.pots(x, z, CLAY);
                P('box', [.34, .26, .34], 'wood', { x: x + .45, y: .945, z: z - .1, ry: .3 });
                const [mx, mz] = at(2.9, 1.0);
                P('box', [.5, .12, .5], 'plaster', { x: mx, y: .06, z: mz }); P('cylinder', [.16, .19, 1.0, 10], 'plaster', { x: mx, y: .62, z: mz });
                const [cx, cz] = at(4.0, 1.9);
                k.cart(cx, cz); k.barrel(cx - .32, cz, .6, true, .6); k.barrel(cx + .22, cz, .6, true, .6);
            } else if (type === 'barracks') {
                // Javelins, two tall red shields, and the post the recruits hack at.
                k.rack(...at(1.0, .25)); k.tall(...at(1.75, 1.15), .55, 1.0, 'white', RED, 'boss'); k.tall(...at(2.55, 1.15), .55, 1.0, 'white', RED, 'boss');
                const [x, z] = at(3.0, -.5);
                P('cylinder', [.1, .13, 1.6, 8], 'bark', { x, y: .8, z });
            } else if (type === 'archery_range') {
                k.butt(...at(1.1, .3)); k.butt(...at(2.6, -.6));
                const [x, z] = at(1.0, 1.6);
                k.barrel(x, z, .6); k.arrows(x, z, .45);
            } else if (type === 'academy') {
                // A stone bench, a bust on its pillar, a sundial.
                k.bench(...at(1.1, .5));
                const [x, z] = at(2.8, .2);
                P('box', [.36, 1.05, .36], 'plaster', { x, y: .525, z }); P('box', [.36, .16, .22], 'plaster', { x, y: 1.13, z }); P('sphere', [.14, 8, 6], 'plaster', { x, y: 1.34, z });
                k.sundial(...at(2.3, 1.9));
            } else if (type === 'temple') {
                // An altar, a statue on its plinth, and a bronze bowl on three legs.
                const [x, z] = at(1.3, .6);
                P('box', [1.0, .6, .7], 'plaster', { x, y: .3, z }); P('box', [1.15, .1, .85], 'plaster', { x, y: .65, z });
                const [sx, sz] = at(2.9, .1);
                P('box', [.6, .5, .6], 'limestone', { x: sx, y: .25, z: sz }); P('cylinder', [.13, .21, .95, 8], 'limestone', { x: sx, y: .975, z: sz }); P('sphere', [.13, 8, 6], 'limestone', { x: sx, y: 1.57, z: sz });
                k.tripod(...at(2.3, 1.9));
            } else if (type === 'tower') { k.logs(...at(.8, .7)); k.arrowStore(...at(1.6, -.2)); }
            else if (type === 'farm') { k.haystack(k.fx, k.fz); k.amphorae(k.fx - .1, k.fz + 1.3, 2, CLAY); }
        },

        // The Maya: maize in baskets, a grinding stone, feathers, a stela with its altar, a crib.
        maya: (k, type) => {
            const { P, at, half } = k, maize = [.85, .68, .20];
            if (type === 'house') {
                // The grinding stone with its roller, and baskets of maize and cacao.
                const [x, z] = at(1.0, .8);
                P('box', [.4, .14, .28], 'rock', { x, y: .07, z }); P('box', [.58, .1, .34], 'rock', { x, y: .2, z, rz: .12 });
                P('cylinder', [.05, .05, .32, 6], 'rock', { x, y: .3, z, rx: half });
                k.basket(...at(1.9, 1.0), maize); k.basket(...at(2.4, .4), CLAY, .22);
            } else if (type === 'town_center') {
                // The market: a shade of palm thatch over a table of heaps, and a mat on the
                // ground with baskets, a jar and quetzal feathers.
                const [x, z] = at(1.5, .1);
                k.stall(x, z, 'thatch');
                for (const [dx, tint] of [[-.45, maize], [0, CLAY], [.45, maize]]) P('sphere', [.14, 7, 4], 'white', { x: x + dx, y: .84, z, sy: .6, tint });
                const [mx, mz] = at(3.4, 1.3);
                P('box', [1.5, .03, 1.1], 'thatch', { x: mx, y: .02, z: mz });
                k.basket(mx - .4, mz + .2, maize); k.basket(mx + .35, mz + .25, CLAY, .22);
                k.jar(mx, mz - .3, .6, CLAY);
                for (const [dx, dz] of [[-.07, 0], [.06, .05], [0, -.07]]) P('cylinder', [.015, .03, .7, 4], 'featherGreen', { x: mx + dx * 1.6, y: .9, z: mz - .3 + dz * 1.6, rz: -dx * 3, rx: dz * 3 });
            } else if (type === 'barracks') {
                // Spears tipped with stone, two hide shields with a red feather boss, a straw man.
                k.rack(...at(1.0, .25), 'rock'); k.shield(...at(1.75, 1.15), 'leather', null, 'feather'); k.shield(...at(2.55, 1.15), 'leather', null, 'feather'); k.dummy(...at(2.9, -.4));
            } else if (type === 'archery_range') {
                // Two hides stretched on frames, a red mark on each.
                for (const [x, z] of [at(1.1, .3), at(2.6, -.6)]) {
                    for (const s of [-1, 1]) P('cylinder', [.03, .035, 1.5, 5], 'bark', { x: x + s * .42, y: .75, z });
                    P('cylinder', [.025, .025, .95, 5], 'bark', { x, y: 1.42, z, rz: half });
                    P('box', [.72, .8, .04], 'leather', { x, y: .92, z });
                    P('cylinder', [.14, .14, .02, 10], 'white', { x, y: .92, z: z + .03, rx: half, tint: CLAY });
                }
            } else if (type === 'academy') {
                // A stela, the round altar before it, and a stone bench.
                k.slab(...at(2.7, .3), 'limestone', .6, 1.6, 'cap');
                const [x, z] = at(2.2, 1.6);
                P('cylinder', [.5, .52, .3, 12], 'limestone', { x, y: .15, z });
                k.bench(...at(1.1, .5));
            } else if (type === 'temple') {
                // Two incense burners on stone drums, and a small stela.
                for (const [x, z] of [at(.9, .7), at(2.8, .2)]) { P('cylinder', [.3, .34, .4, 8], 'rock', { x, y: .2, z }); P('cylinder', [.22, .14, .36, 8], 'white', { x, y: .58, z, tint: CLAY }); P('sphere', [.1, 6, 4], 'white', { x, y: .8, z, tint: CLAY }); }
                k.slab(...at(2.2, 1.9), 'limestone', .45, 1.0, 'cap');
            } else if (type === 'tower') { k.logs(...at(.8, .7)); k.arrowStore(...at(1.6, -.2)); }
            else if (type === 'farm') {
                // The maize crib: a thatched store on four posts, and a basket of cobs.
                const x = k.fx + k.out * .15, z = k.fz;
                for (const [dx, dz] of [[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]]) P('cylinder', [.05, .06, .8, 6], 'bark', { x: x + dx, y: .4, z: z + dz });
                P('box', [1.05, .07, 1.05], 'wood', { x, y: .835, z }); P('box', [.9, .55, .9], 'wood', { x, y: 1.14, z });
                P('pyramid', [1.4, 1.4, .65], 'thatch', { x, y: 1.41, z });
                k.basket(x - .1, z + 1.25, maize);
            }
        },

        // The Vikings: stockfish on a rack, painted shields in a row, a rune stone, a beacon.
        viking: (k, type) => {
            const { P, at, half } = k;
            if (type === 'house') {
                // Firewood, the chopping block with the axe in it, and fish drying on a rack.
                k.logs(...at(.9, .75));
                const [bx, bz] = at(1.9, 1.3);
                P('cylinder', [.26, .28, .42, 9], 'bark', { x: bx, y: .21, z: bz }); k.axe(bx, .42, bz);
                const [x, z] = at(3.1, .3);
                k.rail(x, z, 1.4, 1.4);
                for (let i = 0; i < 5; i++) P('box', [.08, .36, .03], 'leather', { x: x - .5 + i * .25, y: 1.12, z });
            } else if (type === 'town_center') {
                // A stall under hides with furs on it, two barrels, and a sledge with a chest.
                const [x, z] = at(1.5, .1);
                k.stall(x, z, 'leather');
                for (const dx of [-.35, .3]) P('sphere', [.22, 7, 4], 'leather', { x: x + dx, y: .85, z, sy: .35 });
                k.barrel(...at(2.9, .9), .85); k.barrel(...at(3.5, .5), .7);
                const [sx, sz] = at(3.7, 2.0);
                k.sledge(sx, sz); P('box', [.8, .45, .5], 'wood', { x: sx, y: .4, z: sz }); P('box', [.84, .06, .54], 'iron', { x: sx, y: .52, z: sz });
            } else if (type === 'barracks') {
                // Spears, four painted round shields in a row along a rail, a straw man.
                k.rack(...at(1.0, .25));
                const [x, z] = at(2.6, 1.0);
                k.rail(x, z, 2.1, .75);
                for (let i = 0; i < 4; i++) k.shield(x - .78 + i * .52, z + .2, 'white', i % 2 ? PALE : RED, 'iron', .3);
                k.dummy(...at(3.2, -.7));
            } else if (type === 'archery_range') {
                // A straw butt, and a round of wood to throw the axe at, an axe in it.
                k.butt(...at(2.6, -.6));
                const [x, z] = at(1.1, .3);
                k.butt(x, z, 'wood');
                P('cylinder', [.02, .022, .6, 5], 'wood', { x: x + .15, y: 1.22, z: z + .4, rx: 1.0 }); P('box', [.03, .12, .18], 'iron', { x: x + .15, y: 1.07, z: z + .17 });
            } else if (type === 'academy') {
                // A rune stone, its bands painted red, a log to sit on, and a ring of stones.
                const [x, z] = at(2.7, .3);
                k.slab(x, z, 'rock', .7, 1.3, 'point');
                for (const dx of [-.2, .2]) P('box', [.07, 1.0, .02], 'white', { x: x + dx, y: .8, z: z + .105, tint: RED });
                const [lx, lz] = at(1.1, .5);
                P('cylinder', [.2, .2, 1.4, 8], 'bark', { x: lx, y: .42, z: lz, rz: half });
                for (const s of [-1, 1]) P('cylinder', [.18, .2, .26, 8], 'bark', { x: lx + s * .45, y: .13, z: lz });
                const [rx, rz] = at(2.3, 2.0);
                for (let i = 0; i < 6; i++) P('sphere', [.16, 6, 4], 'rock', { x: rx + Math.cos(i * 1.047) * .7, y: .12, z: rz + Math.sin(i * 1.047) * .7 });
            } else if (type === 'temple') {
                // Two carved posts, and a slab of rock on two stones with a bowl on it.
                for (const [x, z] of [at(.9, .7), at(2.8, .2)]) { P('cylinder', [.13, .17, 1.6, 8], 'bark', { x, y: .8, z }); P('sphere', [.19, 8, 6], 'bark', { x, y: 1.7, z }); }
                const [x, z] = at(2.2, 1.9);
                for (const s of [-1, 1]) P('sphere', [.22, 6, 4], 'rock', { x: x + s * .3, y: .18, z });
                P('box', [1.0, .12, .65], 'rock', { x, y: .43, z }); P('cylinder', [.2, .12, .12, 10], 'iron', { x, y: .55, z });
            } else if (type === 'tower') {
                // The beacon: an iron basket on a pole. Firewood for it, and stones to throw.
                const [x, z] = at(2.0, 1.0);
                P('cylinder', [.05, .07, 2.1, 6], 'bark', { x, y: 1.05, z }); P('cylinder', [.28, .16, .32, 8], 'iron', { x, y: 2.2, z });
                k.logs(...at(.8, .7)); k.arrowStore(...at(1.6, -.2));
            } else if (type === 'farm') {
                // Hay hung to dry on a fence of three posts and two rails.
                const x = k.fx, z = k.fz;
                for (const dz of [-.95, 0, .95]) P('cylinder', [.04, .05, 1.4, 6], 'bark', { x, y: .7, z: z + dz });
                for (const y of [.7, 1.28]) P('cylinder', [.025, .025, 2.0, 5], 'bark', { x, y, z, rx: half });
                for (const [y, dz] of [[1.08, -.47], [1.08, .47], [.5, 0]]) P('box', [.22, .5, .8], 'thatch', { x, y, z: z + dz });
            }
        }
    };
    EngineBuildings.YARD_CIVS = Object.keys(YARDS);

    EngineBuildings.settlement = (type, civ, foot, variant = 0) => {
        const parts=[], place=yardPlace(type, variant);
        // A yard may have a fire of its own (the Persian temple's): it burns like a hearth.
        const yardFire = YARDS[civ] ? YARDS[civ](yardKit(parts, foot, place.yard), type) : null;
        if (!['town_center','house','market'].includes(type)) return yardFire ? {parts, fire: yardFire} : {parts};
        // The hearth and the jars stand beside the left wall, a little further out and
        // forward by the layout's seed (never back: there the house hides them). In some
        // layouts the jars stand beside the right wall instead, anywhere along it.
        const n1=place.seed?yardNoise(place.seed,91):0,n2=place.seed?yardNoise(place.seed,92):0,jarsRight=place.jars==='R';
        const x=-foot.ex-1.7-n1*.5,z=foot.ez*.35+n2*.5;
        const jx=jarsRight?foot.ex+1.3+n1*.6:x,jz=jarsRight?foot.ez*(.1-n2*.7)-.9:z;
        const jarTint=civ==='persian'?[.25,.58,.60]:civ==='egyptian'?[.75,.58,.35]:[.68,.33,.20];
        for(let i=0;i<2;i++) {
            const px=jx+i*.6,pz=jz+.9+i*.2,h=i?.55:.8;
            if(civ==='yamato') {
                part(parts,'cylinder',[.25,.27,h,8],'wood',{x:px,y:h/2,z:pz});
                for(const y of [h*.2,h*.8])part(parts,'cylinder',[.275,.275,.055,8],'bark',{x:px,y,z:pz});
            } else {
                part(parts,'cylinder',[.24,.17,h*.65,8],'white',{x:px,y:h*.325,z:pz,tint:jarTint});
                part(parts,'cylinder',[.12,.24,h*.35,8],'white',{x:px,y:h*.825,z:pz,tint:jarTint});
                part(parts,'disc',[.10,8],'white',{x:px,y:h+.006,z:pz,tint:[.10,.07,.055]});
            }
        }
        if(type==='market')return {parts};
        const fire=[x,0,z-.7];
        part(parts,'cylinder',[.46,.5,.16,10],'rock',{x,y:.08,z:fire[2]});
        part(parts,'disc',[.36,10],'white',{x,y:.167,z:fire[2],tint:[.10,.07,.055]});
        for(const rx of [-.55,.55])part(parts,'box',[.12,.10,.62],'bark',{x,y:.21,z:fire[2],ry:rx});
        return {parts,fire};
    };

    // Locate a facade surface beside the doorway, ignoring ground and roof slopes.
    EngineBuildings.lampMount = (parts,side=-1) => {
        const obstacles=parts.filter(p=>['rooftile','neutralRoof','thatch','turf','leather'].includes(p.tex)
            || (p.visualOnly&&p.tint&&Math.max(...p.tint)<.35)).map(p=>{
            const mesh=window.EngineMesh[p.kind](...p.args),m=p.m,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
            for(let i=0;i<mesh.positions.length;i+=3)for(let k=0;k<3;k++){
                const v=m[k]*mesh.positions[i]+m[k+4]*mesh.positions[i+1]+m[k+8]*mesh.positions[i+2]+m[k+12];
                lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);
            }
            return {lo,hi};
        });
        for(const y of [1.74,1.35,.95,.75])for(const x of [1.35,1.65,1.1,2.0,2.4,2.8].map(v=>v*side)){
            let front=-Infinity;
            for(const p of parts){
                if(p.blend||p.visualOnly||['shadow','cloth'].includes(p.tex))continue;
                const mesh=window.EngineMesh[p.kind](...p.args),m=p.m;
                const point=i=>{const k=i*3,a=mesh.positions[k],b=mesh.positions[k+1],c=mesh.positions[k+2];
                    return [m[0]*a+m[4]*b+m[8]*c+m[12],m[1]*a+m[5]*b+m[9]*c+m[13],m[2]*a+m[6]*b+m[10]*c+m[14]];};
                for(let i=0;i<mesh.indices.length;i+=3){
                    const a=point(mesh.indices[i]),b=point(mesh.indices[i+1]),c=point(mesh.indices[i+2]);
                    const n=M().cross(b.map((v,k)=>v-a[k]),c.map((v,k)=>v-a[k]));
                    if(n[2]<=0||Math.abs(n[1])>Math.hypot(...n)*.55)continue;
                    const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
                    if(Math.abs(d)<1e-8)continue;
                    const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d;
                    const v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d;
                    if(u>=0&&v>=0&&u+v<=1)front=Math.max(front,u*a[2]+v*b[2]+(1-u-v)*c[2]);
                }
            }
            if(front>0&&!obstacles.some(o=>o.lo[0]<x+.34&&o.hi[0]>x-.34
                &&o.lo[1]<y+.75&&o.hi[1]>y-.18&&o.lo[2]<front+.65&&o.hi[2]>front-.10))return {x,y,z:front};
        }
        return null;
    };
    EngineBuildings.entranceLamp = (type, age, civ, foot, buildingParts, side=-1, standalone=false) => {
        const parts=[];
        if(type==='farm'||type==='trebuchet'||type==='trebuchet_advanced')return {parts};
        const early=['stone','neolithic'].includes(age);
        const mount=early?null:standalone?{x:side*1.8,y:1.74,z:8.2}:EngineBuildings.lampMount(buildingParts||EngineBuildings.parts(type,{age,civ}),side);
        if(!early&&!mount)return {parts};
        const x=early?side*1.65:mount.x,z=early?foot.ez+.45:mount.z+.32;
        if(early){
            part(parts,'cylinder',[.18,.26,.13,8],'rock',{x,y:.065,z});
            part(parts,'cylinder',[.055,.075,1.65,6],'bark',{x,y:.9,z});
            part(parts,'cylinder',[.13,.09,.3,7],'leather',{x,y:1.72,z,tint:[.45,.32,.20]});
            return {parts,light:[x,1.94,z],early:true};
        }
        // Bracket penetrates the facade slightly; no ground post in later eras.
        const finish=lightY=>{
            const dy=mount.y-1.74;
            for(const p of parts)p.m=M().multiply(M().translation(0,dy,0),p.m);
            return {parts,light:[x,lightY+dy,z],early:false,mount};
        };
        if(standalone){
            part(parts,'cylinder',[.22,.3,.15,8],'rock',{x,y:.075,z});
            part(parts,'cylinder',[.07,.09,1.65,6],civ==='yamato'?'wood':'iron',{x,y:.9,z});
        }else part(parts,'box',[.14,.34,.10],'iron',{x,y:1.78,z:mount.z+.025});
        if(!standalone)part(parts,'box',[.10,.09,.42],'iron',{x,y:1.70,z:mount.z+.17});
        if(civ==='greek'||civ==='egyptian'){
            part(parts,'cylinder',[.23,.12,.17,9],'white',{x,y:1.77,z,tint:civ==='greek'?[.64,.29,.14]:[.78,.57,.29]});
            part(parts,'disc',[.17,9],'white',{x,y:1.86,z,tint:[.12,.085,.045]});
            return finish(1.94);
        }
        const tex=civ==='yamato'?'wood':'iron';
        part(parts,'box',[.48,.08,.48],tex,{x,y:1.74,z});
        for(const dx of [-.19,.19])for(const dz of [-.19,.19])
            part(parts,'box',[.045,.48,.045],tex,{x:x+dx,y:2,z:z+dz});
        part(parts,'prism',[.61,.20,.58],civ==='yamato'?'wood':'gold',{x,y:2.24,z});
        return finish(1.98);
    };

    EngineBuildings.TYPES = Object.keys(builders);

    window.EngineBuildings = EngineBuildings;
})();
