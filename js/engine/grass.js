// Decorative grass: seeded, opaque, double-sided tufts, drawn instanced in bounded tiles.
// No entities, simulation updates, alpha sorting or shadow-map draws.
//
// Instanced since build 1202 (overhaul step A6). Until then a tile was a mesh of its own:
// 1,024 tufts of six blades written out corner by corner, 36,864 corners and 1.2 MB a
// layer, built on the page and uploaded, and only the High tier could afford it. Now there
// is ONE tuft (and one pebble) on the card, and a tile is a list of where its tufts stand:
// four numbers a tuft (x, z, and its height times the cosine and the sine of its turn, so
// that the shader has no angle to work out), 16 KB a layer, 75 times less. The card draws
// the one tuft once for each place in the list (GLCore.createInstances). A tile's three
// layers are one list, the denser ones after the first, and how much of it is drawn is
// just how far into the list the draw goes: one draw a tile, where High made up to three.
// That is what lets the default tier have grass at all.
(function () {
    const TILE = 16, TUFTS = 1024, MAX_VISIBLE = 108, MAX_CACHED = 216, INDICES_PER_TUFT = 24;
    const DRAW_RADIUS = 150;
    // What a tier draws. share: the part of a tile's tufts that is drawn; layers: how
    // many of a tile's layers a close view may add; pebbles: the dry ground's stones.
    // A tier that is not named draws no grass (Low).
    const TIERS = {
        cinematic: { radius: DRAW_RADIUS, visible: MAX_VISIBLE, share: 1, layers: 3, pebbles: true },
        balanced: { radius: 110, visible: 60, share: 0.5, layers: 1, pebbles: false }
    };
    // Pebbles are a few centimetres: from this camera height on they are under a pixel.
    const PEBBLE_HALF_H = 60;
    // Tile building per frame (b1007): a time budget, not one tile. A cut to a wide view
    // needs up to MAX_VISIBLE tiles, and building one a frame filled it square by square
    // over ~110 frames. BUILD_MS is spent per frame (at least one layer always) -- twice
    // that right after a cut, while more than CUT_MISSING tiles are missing: a frame
    // that cuts already reads as a change, a field filling for a second does not. A
    // tile's denser layers are built only when the camera is close enough to draw them.
    // Only roots uncovered by a real clearing use the vertical growth clock.
    const BUILD_MS = 4, CUT_BUILD_MS = 8, CUT_MISSING = 24, GROW_MS = 350, ARRIVE_MS = 135;
    const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    // Is the ground here explored? Explored is any value above 0, not 1 and up (build 1231). The live game knows
    // three tiers (0, 1 explored, 2 in sight), but the transcript analyzer only learns how much of
    // each map square a seat uncovered and writes that fraction, at most 0.97 (ui.js, graded fog).
    // Held against 1, every explored square nobody was watching lost its grass, flowers and rocks
    // while its ground showed through the thinned fog: a bare square the size of a map square
    // (asp67, 23 November 2026: "large rectangular gaps in the ground clutter").
    function visibleRect(fow, x, z, ex, ez, all = false) {
        if (!fow?.fogGrid) return true;
        const half=fow.mapSize/2, step=fow.gridSize, n=fow.numTiles;
        let any=false;
        for(let gz=Math.floor((z-ez+half)/step);gz<=Math.floor((z+ez+half)/step);gz++) {
            for(let gx=Math.floor((x-ex+half)/step);gx<=Math.floor((x+ex+half)/step);gx++) {
                const visible=gx>=0&&gz>=0&&gx<n&&gz<n&&fow.fogGrid[gz*n+gx]>0;
                if(all&&!visible)return false;
                if(visible){if(!all)return true;any=true;}
            }
        }
        return any;
    }
    function seedOf(value) {
        let n = 2166136261;
        for (const ch of String(value)) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
        return n >>> 0;
    }

    // Each blade is one triangle. Only the grass draw sees both faces.
    // U carries root spread in world units. V carries brightness and its
    // sign selects meadow (positive) or dry straw (negative) in the shader.
    const SIX = [[1,.040], [.78,.030], [.92,.055], [.72,.035], [.88,.050], [.82,.028]];
    const EIGHT = [SIX[0], [.52,.0375,.60], SIX[1], SIX[2], SIX[3], [.66,.03375,.55], SIX[4], SIX[5]];
    // The dry tuft has a tall middle and shorter, more widely leaning leaves.
    const STRAW = [[1,.062,.31,.024], [.69,.040,.78,.081], [.86,.053,.51,.048],
        [.60,.036,.88,.093], [.78,.047,.64,.063]];
    // The savanna's tall tufts (build 1573, savanna.js) are the same tuft, and in it two single
    // stalks with an ear, which the shader folds away in every other one: height against the
    // tuft's, lean, turn. V says what a corner is of: 2 and more a stalk, 4 and more an ear.
    const STALKS = [[1.34, .34, 1.1], [1.18, .56, 3.9]];
    const LIGHT = [.93,1.08,.88,1.04,.97,1.10,.86,1.03];
    function tuftMesh(theme = 'summer', quality = 'cinematic') {
        const summer = theme === 'summer';
        const blades = !summer ? STRAW : quality === 'cinematic' ? EIGHT : SIX;
        const out = { positions: [], normals: [], uvs: [], indices: [] };
        blades.forEach(([h, w, lean = .28, spread = .15], blade) => {
            const a = blade * (summer ? 2 * Math.PI / blades.length : 2.4);
            const dx = Math.cos(a), dz = Math.sin(a);
            const base = out.positions.length / 3;
            out.positions.push(-dx*w, .018, -dz*w, dx*w, .018, dz*w, dz*h*lean, h, -dx*h*lean);
            for (let k = 0; k < 3; k++) {
                out.normals.push(-dz*.2, .98, dx*.2);
                out.uvs.push(spread, summer ? LIGHT[blade] : -LIGHT[blade]);
            }
            out.indices.push(base, base+1, base+2);
        });
        if (theme === 'desert') STALKS.forEach(([h, lean, a], n) => {
            const dx = Math.cos(a), dz = Math.sin(a), base = out.positions.length / 3;
            // On the stalk at t (0 the root, 1 the ear's tip), s to its side; it bows over at the top.
            const at = (t, s) => [dz*h*lean*t*t + dx*s, t ? h*(t - .10*t*t*t) : .018, -dx*h*lean*t*t + dz*s];
            for (const [t, s, what] of [[0,-.013,2], [0,.013,2], [.84,0,2], [.70,0,4], [.80,-.013,4], [.80,.013,4], [1,0,4]]) {
                out.positions.push(...at(t, s));
                out.normals.push(-dz*.2, .98, dx*.2);
                out.uvs.push(.05 + .04*n, -what - 1);
            }
            out.indices.push(base, base+1, base+2, base+3, base+4, base+5, base+4, base+6, base+5);
        });
        return out;
    }
    // The one pebble: a broad flat face with sloping shoulders, twelve triangles, a tenth
    // of a unit across. Negative U marks it as a static stone in the clutter shader.
    const STONE_RADIUS = 0.1;
    function stoneMesh() {
        const out = { positions: [], normals: [], uvs: [], indices: [] };
        const radius = STONE_RADIUS, height = .062, inset = .68, sizes = [.94, .82, 1, .88], ring = [], cap = [];
        for (let k = 0; k < 4; k++) {
            const a = k*Math.PI/2, size = radius*sizes[k], dx = Math.cos(a)*size, dz = Math.sin(a)*size*.8;
            ring.push([dx, .005, dz]);
            cap.push([dx*inset, height, dz*inset]);
        }
        const faces = [[cap[0],cap[2],cap[1]],[cap[0],cap[3],cap[2]],[ring[0],ring[1],ring[2]],[ring[0],ring[2],ring[3]]];
        for (let k = 0; k < 4; k++) { const next = (k+1)%4; faces.push([ring[k],cap[k],cap[next]],[ring[k],cap[next],ring[next]]); }
        for (const points of faces) {
            const u = points[1].map((v,i)=>v-points[0][i]), v = points[2].map((v,i)=>v-points[0][i]);
            const n = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
            const length = Math.hypot(...n), base = out.positions.length/3;
            for (const point of points) { out.positions.push(...point); out.normals.push(...n.map(c=>c/length)); out.uvs.push(-1, 0); }
            out.indices.push(base, base+1, base+2);
        }
        return out;
    }

    // Each 16-unit summer tile keeps 64 local sequences. Continue each sequence
    // across layers so zooming in only appends roots. Start afresh on a rebuild.
    const CELL = 2, SIDE = TILE / CELL;
    function spreadState(seed) {
        return { salt: seedOf(String(seed)), cells: new Array(SIDE * SIDE) };
    }
    function spreadCell(salt, cx, cz) {
        // A world-cell shift, reflection and axis swap break up repeating rows.
        let s = salt ^ Math.imul(cx, 0x85ebca6b) ^ Math.imul(cz, 0x27d4eb2f);
        const next = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d)) >>> 0) / 4294967296;
        const u = next(), v = next(), flip = next() > .5 ? -1 : 1, swap = next() > .5;
        // Two-dimensional R2 sequence, with the old position supplying a little jitter.
        const a = .754877666, b = .569840291;
        return { u, v, du: flip * (swap ? b : a), dv: swap ? a : b, count: 0 };
    }
    function spreadCoord(value, cell, offset) {
        const p = offset + .08 * (value / CELL - cell - .5);
        // Keep even the uploaded Float32 coordinate inside the original cell.
        const result = Math.fround(CELL * (cell + (p - Math.floor(p))));
        return result < (cell + 1) * CELL ? result : Math.fround((cell + 1) * CELL - .0001);
    }
    // Round a building the grass thins out instead of stopping at a line (b1425): a dense
    // meadow cut along a rectangle made every plot a mat laid on the lawn. The bare core is
    // FRINGE_IN inside the old edge, with round corners, and full cover is back FRINGE units
    // further out. Whether a root stands is read from its own place, so a tile sown again
    // has the same edge, and a fallen building gives back exactly the roots it had taken.
    const SHORE = 24;      // how far beyond the map's square grass may still stand, where the coast bulges out
    const FRINGE = 4.5, FRINGE_IN = 1.4, REACH = FRINGE - FRINGE_IN + 0.6;
    function thinned(o, x, z) {
        const d = Math.hypot(Math.max(0, Math.abs(x-o.x) - o.ex - 0.6 + FRINGE_IN),
            Math.max(0, Math.abs(z-o.z) - o.ez - 0.6 + FRINGE_IN));
        if (d <= 0) return true;
        if (d >= o.fringe) return false;
        const wave = .5*Math.sin(x*.83 + 1.7*Math.sin(z*.41)) + .5*Math.sin(z*.97 - 1.5*Math.sin(x*.37));
        const k = Math.min(1, Math.max(0, d/o.fringe + .16*wave*(1 - d/o.fringe)));
        const hash = Math.sin(x*91.35 + z*47.77) * 24634.634;
        return hash - Math.floor(hash) >= k*k*(3-2*k);
    }
    function blocked(obstacles, x, z) {
        for (const o of obstacles) {
            if (o.fringe) { if (thinned(o, x, z)) return true; }
            else if (o.radius !== undefined
                ? (x-o.x)**2 + (z-o.z)**2 < o.radius**2
                : Math.abs(x-o.x) < o.ex + 0.6 && Math.abs(z-o.z) < o.ez + 0.6) return true;
        }
        return false;
    }

    // Winter and desert leave clusters of straw and exposed ground between
    // them. Use a world-space field so the clusters cross tile boundaries.
    function dryClusters() {
        const noise = TexGen.noiseSampler(128, TexGen.rng(777));
        return (x,z) => .72 * noise((.86*x + .5*z)/155, (.86*z - .5*x)/155) + .28 * noise(x/67, z/67);
    }
    function instances(seed, tx, tz, theme, bounds, obstacles, cover = () => 1, layer = 0, pebbles = false, spread = null, clusters = null, beach = null, savanna = null) {
        let state = seedOf(seed + ':' + tx + ':' + tz + ':' + layer);
        const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
        const tufts = [], stones = [];
        const density = theme === 'winter' ? 0.06 : theme === 'desert' ? 0.12 : 1;
        const cells = theme === 'summer' && spread && spread.cells;
        for (let i = 0; i < TUFTS; i++) {
            const x = (tx + random()) * TILE, z = (tz + random()) * TILE;
            const accept = random();
            // In the savanna a place grows a tall tuft (its field is how many of them do).
            const wild = savanna ? savanna(x,z) : 0, tall = wild > 0 && accept < wild * window.EngineSavanna.LOOK.share[layer];
            const moisture = tall ? 1 : cover(x,z);
            let stone = false;
            if (pebbles && layer === 0 && theme !== 'winter' && moisture < 1 && wild < .3) {
                const patch = Math.max(0,Math.min(1,(.5+.28*Math.sin(x*.047+z*.023)+.22*Math.sin(z*.061-x*.019)-.3)/.4));
                stone = accept < (1-moisture)*patch*.85;
            }
            if ((!stone && !tall && accept >= density * (layer ? moisture * moisture : moisture)) || Math.abs(x) > bounds || Math.abs(z) > bounds) continue;
            // Spend both style draws and any sequence rank before testing buildings
            // and resources. A clearing only hides the candidates inside it.
            const first = random(), second = random();
            let px = x, pz = z, heightFactor = 1;
            if (clusters && !tall) {
                const band = clusters(x,z);
                const k = Math.min(1, Math.max(0, stone ? (band-.42)/.40 : (band-.30)/.42));
                const chance = (stone ? .08 : .10) + (stone ? .68 : .75) * k*k*(3-2*k);
                // Independent of the style draws, leaving the turn unbiased.
                const hash = Math.sin(x*154.12 + z*99.73) * 43758.638;
                if (hash - Math.floor(hash) >= chance) continue;
                heightFactor = Math.min(1, .52 + .50*band + .22*second);
            }
            if (cells && !stone) {
                const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
                const index = (cz - tz * SIDE) * SIDE + (cx - tx * SIDE);
                const cell = cells[index] || (cells[index] = spreadCell(spread.salt, cx, cz));
                const rank = cell.count++;
                if (moisture >= 1) {
                    const u = spreadCoord(x, cx, cell.u + rank * cell.du);
                    const v = spreadCoord(z, cz, cell.v + rank * cell.dv);
                    if (Math.abs(u) <= bounds && Math.abs(v) <= bounds && cover(u,v) >= 1) {
                        px = u;
                        pz = v;
                    }
                }
            }
            // Down to the shore the meadow gives out tuft by tuft, the last of them short and alone
            // on the sand (build 1520; it was cut along the map's square). Read from the root's
            // own place, after the draws are spent, like a clearing.
            const sand = beach ? beach(px, pz) : 0;
            if (sand > 1) continue;
            if (sand > 0) {
                const hash = Math.sin(px*73.19 + pz*131.71) * 31415.927, left = 1 - sand;
                if (hash - Math.floor(hash) >= (stone ? left*left : left*left*.97 + (sand < 1 ? .03 : .006))) continue;
                heightFactor *= 1 - .45*sand;
            }
            if (obstacles.length && blocked(obstacles, Math.fround(px), Math.fround(pz))) continue;
            if (stone) {
                const size = (.055 + first*.085) / STONE_RADIUS, turn = second*Math.PI*2;
                stones.push(x, z, size*Math.cos(turn), size*Math.sin(turn));
                continue;
            }
            // Keep the original candidate's height and turn when spreading dense grass.
            const meadow = .5 + .25*Math.sin(x*.12+z*.07) + .25*Math.sin(z*.19-x*.05);
            const angle = first * Math.PI * 2;
            if (tall) {
                const { LOOK, TALL } = window.EngineSavanna;
                const size = TALL + (.40 + meadow*.10 + second*.12) * LOOK.height * (.74 + .26*wild) * heightFactor;
                tufts.push(px, pz, size*Math.cos(angle), size*Math.sin(angle));
                continue;
            }
            const height = (.16 + moisture * (.14 + meadow*.22) + second*.06) * heightFactor;
            tufts.push(px, pz, height*Math.cos(angle), height*Math.sin(angle));
        }
        return { tufts, stones };
    }

    // Each plane needs only its most favourable corner of the tile box.
    // 0.8 units beyond each edge covers the spread, a full lean and wind.
    function tileInView(cam, x, z, ceiling, pad = 0) {
        if (!cam || !cam.view || !cam.tanHalf || !cam.aspect) return true;
        const v = cam.view, extent = TILE / 2 + .8 + pad;
        const outside = (a,b,c,d) => a*x + c*z + d + extent*(Math.abs(a)+Math.abs(c)) + Math.max(0,b)*(ceiling+1) < 0;
        const side = (i,k,t) => outside(k*v[i]-t*v[2], k*v[4+i]-t*v[6], k*v[8+i]-t*v[10], k*v[12+i]-t*v[14]);
        const h = cam.tanHalf, w = h * cam.aspect;
        return !(outside(-v[2],-v[6],-v[10],-v[14]-(cam.near || 0))
            || side(0,1,w) || side(0,-1,w) || side(1,1,h) || side(1,-1,h));
    }

    // How far a patch is, for its place in the budget and its fade. Seen from above that is its distance from the
    // point looked at. Close to the ground it is the distance from the camera: one on a tripod stands still while
    // its subject walks away, and by the subject's distance the ground at the camera's feet lost its grass once he
    // was 80 to 150 units off (asp67, 30 December 2026). low goes from 0 (the first rule) to 1 (the second), as
    // soon as the subject is more than KEEP beyond the ground at the lower edge of the picture; the middle then
    // stays there, start units before the camera. zoom: the half-height a picture around that middle would have.
    const KEEP = 40, NEAR_EYE = 60, BLEND = 20;
    function grassFocus(cam, target, halfH, land) {
        const out = { x: target.x, z: target.z, zoom: halfH, low: 0, start: 0 };
        if (!cam || !cam.eye || !cam.dir || !cam.tanHalf) return out;
        const [ex, ey, ez] = cam.eye, dx = ex - target.x, dz = ez - target.z, away = Math.hypot(dx, dz);
        const high = ey - (land ? land.at(ex, ez) : 0), lower = Math.asin(Math.max(-1, Math.min(1, -cam.dir[1]))) + Math.atan(cam.tanHalf);
        if (!(away > KEEP) || !(high > 0) || !(lower > .01) || lower > 1.5) return out;
        const near = high / Math.tan(lower), close = Math.max(0, Math.min(1, 2 - Math.hypot(near, high) / NEAR_EYE));
        const back = Math.max(0, away - near - KEEP) * close;
        if (!back) return out;
        out.x += dx / away * back; out.z += dz / away * back;
        out.zoom = halfH * Math.hypot(away - back, high) / Math.hypot(away, high);
        out.low = Math.min(1, back / BLEND); out.start = away - back;
        return out;
    }

    const entry = (r, buf, blades) => ({ buf, tex: r.tex.terrain, noShadow: true, vegetation: true,
        grassBlades: blades, tint: [1,1,1] });

    class Grass {
        constructor(renderer) {
            this.renderer = renderer; this.cache = new Map(); this.visibility = new Map();
            const cover = TexGen.grassCoverSampler(renderer._theme, TexGen.TERRAIN_SEED, TexGen.TERRAIN_WORLD);
            // Keep the original seed and candidate positions. Thin crests and
            // fill shallow valleys a little without moving a resource node.
            this.cover = renderer._land ? (x,z) => {
                const h = renderer._land.at(x,z);
                return Math.min(1, cover(x,z) * (1 + Math.min(1,h) * (.12 - .041*h)));
            } : cover;
            this.beach = TexGen.beachSampler(TexGen.TERRAIN_SEED, TexGen.TERRAIN_WORLD, TexGen.TERRAIN_LAND);
            // Without instancing (a WebGL 1 driver that lacks even the extension) there is
            // no grass: the tile-by-tile meshes are gone.
            this.can = !!GLCore.instancingOf(renderer.gl);
            this.tuft = this.stone = null;
            this.savanna = renderer._savanna || null;      // the tall straw's field (savanna.js), on the desert map
            this.clusters = renderer._theme === 'winter' || renderer._theme === 'desert' ? dryClusters() : null;
        }
        disposeTile(tile) {
            GLCore.deleteMeshBuffers(this.renderer.gl, tile.tufts);
            if (tile.stones) GLCore.deleteMeshBuffers(this.renderer.gl, tile.stones);
            if (tile.growing) GLCore.deleteMeshBuffers(this.renderer.gl, tile.growing.buf);
        }
        dispose() {
            for (const tile of this.cache.values()) this.disposeTile(tile);
            this.cache.clear();
            for (const k of ['tuft', 'stone']) if (this[k]) { GLCore.deleteMeshBuffers(this.renderer.gl, this[k]); this[k] = null; }
        }
        // Camera hints never invoke a shot factory or move the real camera.
        anticipate(point) {
            this.hint = point && Number.isFinite(point.x) && Number.isFinite(point.z)
                ? { x: point.x, z: point.z, expires: clock() + 1200 } : null;
        }
        // While a real clearing grows back, split off only the newly exposed
        // roots. The original, ordered list is restored after 350 ms.
        upload(tile, reserve, now) {
            const r = this.renderer, gl = r.gl;
            if (tile.regrow) {
                if (tile.growing) GLCore.deleteMeshBuffers(gl, tile.growing.buf);
                tile.growing = null;
                if (now - tile.regrow.start < GROW_MS) {
                    const mature = [], fresh = [], indices = [];
                    for (let i=0; i<tile.list.length; i+=4) {
                        const a = tile.list;
                        const newRoot = blocked(tile.regrow.previous, Math.fround(a[i]), Math.fround(a[i+1]));
                        if (newRoot) indices.push(i/4);
                        (newRoot ? fresh : mature).push(a[i],a[i+1],a[i+2],a[i+3]);
                    }
                    tile.regrow.indices = indices;
                    if (fresh.length) tile.growing = entry(r, GLCore.createInstances(gl, this.tuft, new Float32Array(fresh)), true);
                    if (tile.tufts) GLCore.setInstances(gl, tile.tufts, new Float32Array(mature));
                    else tile.tufts = GLCore.createInstances(gl, this.tuft, new Float32Array(mature));
                    tile.entry = entry(r, tile.tufts, true);
                    return;
                }
                tile.regrow = null;
                GLCore.setInstances(gl, tile.tufts, new Float32Array(tile.list));
                tile.tufts.capacity = tile.list.length / 4;
            } else if (tile.tufts) {
                GLCore.extendInstances(gl, tile.tufts, tile.list);
            } else {
                tile.tufts = GLCore.createInstances(gl, this.tuft, new Float32Array(tile.list), 4, reserve);
                tile.entry = entry(r, tile.tufts, true);
            }
        }
        frame() {
            const r = this.renderer;
            const stats = r.grassStats = { patches: 0, batches: 0, tufts: 0, triangles: 0, uploaded: 0 };
            const tier = TIERS[r.graphicsQuality];
            if (!tier || !this.can || !r.terrain) return [];
            const { x, z, zoom, low, start } = grassFocus(r._cam, r.cameraTarget, r._halfH, r._land);
            const from = low ? r._cam.eye : null;
            const far = (cx, cz) => {
                const d = Math.hypot(cx-x, cz-z);
                return low ? d + (Math.hypot(cx-from[0], cz-from[2]) - start - d) * low : d;
            };
            if (zoom >= 160) return [];
            if (!this.tuft) { this.tuft = GLCore.createMeshBuffers(r.gl, tuftMesh(r._theme, r.graphicsQuality)); this.stone = GLCore.createMeshBuffers(r.gl, stoneMesh()); }
            // To the beach, which ends the grass and not a line (b1520; was 10 units inside the map).
            // Beyond the map's square the shore has no fog of its own: the square's rim speaks for it.
            const square = (r.terrain.size || 800) / 2, half = square + SHORE, rim = v => Math.max(1 - square, Math.min(square - 1, v));
            const fow=r._fow ? r._fow() : r.game?.fogOfWar;   // the model's view swaps the fog (gamerenderer._fow)
            if(this.fow!==fow || this.fogVersion!==fow?.visibilityVersion) {
                this.visibility.clear();this.fow=fow;this.fogVersion=fow?.visibilityVersion;
            }
            // What keeps grass off the ground: buildings and resource sites. A number is made
            // of all of them each frame, and only when it differs from the last frame's are
            // they looked at tile by tile: until build 1202 every tile in view was held
            // against every building and every site every frame, which on the default tier
            // would have been most of what its grass costs the page.
            let stamp = 17;
            for (const b of r.buildings || []) if (b.health > 0) { const fp = b._grassFootprint; stamp = (stamp * 31 + b.x * 7 + b.z * 13 + (fp ? fp.ex + fp.ez * 3 : b.isWonder ? 5 : 1)) % 2147483647; }
            for (const o of r.terrain.resources || []) if (!(o.amount <= 0)) stamp = (stamp * 31 + o.x * 7 + o.z * 13 + (o.type === 'wood' ? 1 : 2)) % 2147483647;
            let world = null;
            const blockers = c => {
                if (!world) world = {
                    obstacles: (r.buildings || []).filter(b => b.health > 0).map(b => ({ x: b.x, z: b.z,
                        ex: (b._grassFootprint?.ex || (b.isWonder ? 12 : 8)) + 2.5,
                        ez: (b._grassFootprint?.ez || (b.isWonder ? 12 : 8)) + 2.5, fringe: FRINGE })),
                    // Half the former square half-width, including its 0.6 padding.
                    resources: (r.terrain.resources || []).filter(o => !(o.amount <= 0)).map(o => ({
                        x:o.x, z:o.z, radius:((o.type === 'wood' ? 1.5 : 3)+0.6)/2 })) };
                const near = world.obstacles.filter(o => Math.abs(o.x-c.cx) < TILE/2+o.ex+REACH && Math.abs(o.z-c.cz) < TILE/2+o.ez+REACH);
                return near.concat(world.resources.filter(o => Math.abs(o.x-c.cx) < TILE/2+o.radius && Math.abs(o.z-c.cz) < TILE/2+o.radius));
            };
            const candidates = [], RADIUS = tier.radius, WINDOW = RADIUS * (1 + .4 * low);   // wider: a camera near the ground sees to the side as well
            for (let tz = Math.floor((z-WINDOW)/TILE); tz <= Math.floor((z+WINDOW)/TILE); tz++) {
                for (let tx = Math.floor((x-WINDOW)/TILE); tx <= Math.floor((x+WINDOW)/TILE); tx++) {
                    const cx = (tx+0.5)*TILE, cz = (tz+0.5)*TILE, distance = far(cx, cz);
                    if (distance >= RADIUS || Math.abs(cx) > half+TILE/2 || Math.abs(cz) > half+TILE/2 || r._cull(cx, cz, 32)) continue;
                    const key=tx+':'+tz;
                    if(!this.visibility.has(key))this.visibility.set(key,visibleRect(fow,rim(cx),rim(cz),TILE/2+.8,TILE/2+.8));
                    if(!this.visibility.get(key))continue;
                    candidates.push({ tx, tz, cx, cz, distance });
                }
            }
            candidates.sort((a,b) => a.distance-b.distance);
            // Preserve the original nearest-tile budget and edge fade. A tighter
            // test rejects wholly off-screen tiles before building or drawing.
            const edge = candidates.length > tier.visible ? candidates[tier.visible].distance : RADIUS;
            const visible = [], fringe = [];
            for (const c of candidates.slice(0, tier.visible)) {
                c.key = c.tx + ':' + c.tz;
                c.close = Math.max(0, Math.min(1, (55-zoom)/25, (127.5-c.distance)/45));
                (tileInView(r._cam, c.cx, c.cz, r._land?.ceiling || 0) ? visible : fringe).push(c);
            }
            const now = clock();
            const cut = r._grassCut || this.lastX === undefined || Math.hypot(x-this.lastX,z-this.lastZ) > TILE;
            this.lastX = x; this.lastZ = z; r._grassCut = false;
            const missing = visible.reduce((n,c) => n + !this.cache.has(c.key), 0);
            const end = now + (cut || missing > CUT_MISSING ? CUT_BUILD_MS : BUILD_MS);
            let work = 0, exhausted = false;
            const canBuild = () => {
                if (exhausted) return false;
                if (work && clock() >= end) exhausted = true;
                return !exhausted;
            };
            const seed = r.terrain.seed || 1;
            const addLayer = (c, tile, immediate) => {
                const layer = tile.counts.length;
                const data = instances(seed, c.tx, c.tz, r._theme, half, tile.blocked,
                    this.cover, layer, tier.pebbles, tile.spread, this.clusters, this.beach, this.savanna);
                if (!layer) {
                    tile.list = data.tufts;
                    tile.pebbles = data.stones.length ? data.stones : null;
                } else {
                    for (let i=0; i<data.tufts.length; i++) tile.list.push(data.tufts[i]);
                }
                tile.counts.push(tile.list.length/4);
                tile.arrivals.push(immediate ? now - ARRIVE_MS : now);
                if (tile.counts.length === tier.layers) tile.spread = null;
                tile.dirty = true;
                work++;
            };
            // Base layers in screen-centre order come first. Recheck a cached
            // tile even after its turn off screen if the world changed.
            const prepare = (c, warm) => {
                let tile = this.cache.get(c.key);
                if (!tile && !canBuild()) return;
                if (!tile || tile.stamp !== stamp) {
                    const near = blockers(c), signature = JSON.stringify(near);
                    if (tile && tile.signature === signature) tile.stamp = stamp;
                    else {
                        const previous = tile?.blocked;
                        // A stale tile must not draw through a new building. Retain
                        // its old blockers until its replacement can actually be built.
                        if (tile && !canBuild()) return;
                        if (tile) { this.disposeTile(tile); this.cache.delete(c.key); }
                        const released = previous?.filter(o => !near.some(p => p.x === o.x && p.z === o.z &&
                            p.radius === o.radius && p.ex === o.ex && p.ez === o.ez));
                        tile = { blocked: near, signature, stamp, counts: [], arrivals: [],
                            spread: r._theme === 'summer' ? spreadState(seed) : null,
                            regrow: !warm && released?.length ? { start: now, previous: released } : null };
                        addLayer(c, tile, warm || cut || !!previous);
                    }
                }
                this.cache.delete(c.key);
                this.cache.set(c.key, tile);
                c.tile = tile;
            };
            for (const c of visible) prepare(c, false);
            // Complete each layer across the screen before the next, reusing
            // one upload if several layers were ready in this frame.
            layers: for (let i=1; i<tier.layers; i++) {
                for (const c of visible) {
                    const t = c.tile;
                    if (!t || !c.close || t.counts.length !== i) continue;
                    if (!canBuild()) break layers;
                    addLayer(c, t, cut || !!t.regrow);
                }
            }
            // Drawn from the eye outward: what a near tuft hides, the card then need not colour.
            const eye = r._cam && r._cam.eye;
            const outward = eye ? visible.slice().sort((a,b) => Math.hypot(a.cx-eye[0],a.cz-eye[2]) - Math.hypot(b.cx-eye[0],b.cz-eye[2])) : visible;
            const entries = [];
            const draw = (e, count, scale) => {
                if (!count) return;
                e.buf.instances = count;
                e.model = window.M3D.scaling(1, scale, 1);
                entries.push(e);
                stats.batches++;
                stats.triangles += count * e.buf.count / 3;
            };
            const flush = (t, dense = false) => {
                if (t.dirty || (t.regrow && now - t.regrow.start >= GROW_MS)) {
                    // Reserve space only on partial lists, using observed density.
                    const reserve = dense && t.counts.length < tier.layers && t.list.length > 0
                        ? Math.min(TUFTS, t.counts[0] + 32) * tier.layers : 0;
                    this.upload(t, reserve, now);
                    t.dirty = false;
                    stats.uploaded++;
                }
            };
            for (const c of outward) {
                const t = c.tile;
                if (!t) continue;
                flush(t, c.close > 0);
                const fade = Math.min(1, (160-zoom)/70, (edge-c.distance)/(52.5*RADIUS/DRAW_RADIUS));
                if (fade <= 0) continue;
                // The first picture of a cut has an established centre. Layers
                // arriving later fill in by stable prefixes, always at full
                // blade height apart from the normal distance fade.
                let available = 0;
                for (let i=0; i<t.counts.length; i++) {
                    const fraction = Math.min(1, Math.max(0, (now-t.arrivals[i])/ARRIVE_MS));
                    available += (t.counts[i] - (t.counts[i-1] || 0)) * (i ? c.close : 1) * fraction;
                }
                const count = Math.floor(available * fade * tier.share);
                if (count) {
                    const scale = Math.max(.05, fade);
                    let fresh = 0;
                    if (t.growing) {
                        for (const index of t.regrow.indices) { if (index >= count) break; fresh++; }
                        draw(t.growing, fresh, scale * Math.max(.05, (now-t.regrow.start)/GROW_MS));
                    }
                    draw(t.entry, count-fresh, scale);
                    stats.patches++;
                    stats.tufts += count;
                }
                // A dry tile may consist entirely of stones. Never scale their
                // height or upload them when the camera is too far away.
                if (zoom < PEBBLE_HALF_H && c.close > 0) {
                    if (t.pebbles) {
                        t.stones = GLCore.createInstances(r.gl, this.stone, new Float32Array(t.pebbles));
                        t.stoneEntry = entry(r, t.stones, false);
                        t.pebbles = null;
                    }
                    if (t.stones) draw(t.stoneEntry, t.stones.instances, 1);
                }
            }
            // Only spare time can warm the next likely camera destination.
            // A hint is approximate, so bound speculative work and reuse the
            // normal blocker, exploration, cache and time limits.
            const hint = this.hint;
            if (hint && hint.expires > now && canBuild()) {
                const tx = Math.floor(hint.x/TILE), tz = Math.floor(hint.z/TILE);
                let warmed = 0;
                warm: for (const dz of [0,-1,1]) for (const dx of [0,-1,1]) {
                    const cx = (tx+dx+.5)*TILE, cz = (tz+dz+.5)*TILE, key = (tx+dx)+':'+(tz+dz);
                    if (this.cache.has(key) || Math.abs(cx)>half+TILE/2 || Math.abs(cz)>half+TILE/2 ||
                        !visibleRect(fow,rim(cx),rim(cz),TILE/2+.8,TILE/2+.8)) continue;
                    if (warmed >= 2 || !canBuild()) break warm;
                    const c = {key, cx, cz, tx:tx+dx, tz:tz+dz};
                    prepare(c, true);
                    if (c.tile) { flush(c.tile); warmed++; }
                }
            }
            // Leave a narrow ready border for pans and turns. Never spend the
            // destination's budget on tiles that cannot appear in this frame.
            for (const c of fringe) {
                if (this.cache.has(c.key) || !tileInView(r._cam, c.cx, c.cz, r._land?.ceiling || 0, TILE)) continue;
                if (!canBuild()) break;
                prepare(c, true);
                if (c.tile) { flush(c.tile); break; }
            }
            while (this.cache.size > MAX_CACHED) {
                const key = this.cache.keys().next().value;
                this.disposeTile(this.cache.get(key)); this.cache.delete(key);
            }
            return entries;
        }
    }
    window.EngineGrass = { Grass, instances, spreadState, tileInView, grassFocus, tuftMesh, stoneMesh, visibleRect, TIERS, TILE, TUFTS, INDICES_PER_TUFT, MAX_VISIBLE, MAX_CACHED, DRAW_RADIUS, PEBBLE_HALF_H, STONE_RADIUS, FRINGE, FRINGE_IN };
})();
