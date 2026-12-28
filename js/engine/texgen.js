// Presentation, not rules (build 1188): this file is outside the rules hash, so a
// texture can be repainted without splitting comparable results. What the rules need
// from it -- the island's size and shore -- lives in js/simulation/island.js.
//
// TexGen — procedural material painters. Every texture in the engine is DRAWN
// here into an offscreen canvas at load time (seeded, so reproducible): no
// image assets, no downloads, nothing to license. This is where the classic
// look comes from — material reads (mudbrick vs wood vs grass) plus baked
// edge/AO darkening, tuned for the one locked camera angle.
(function () {
    const TexGen = {};

    // Deterministic RNG so a map seed reproduces its textures: the game's one
    // generator (js/simulation/rng.js), with the zero-seed fallback this copy had.
    TexGen.rng = (seed) => WarRng.stream(seed, 1);

    const canvas = (size) => {
        const c = document.createElement('canvas');
        c.width = c.height = size;
        return c;
    };

    // Wrapped-bilinear noise SAMPLER in [0,1]: the island's own (js/simulation/island.js),
    // which the coast is made of. The terrain mega-texture samples millions of pixels
    // through it, so per-pixel lattice lookups beat 16MB temporaries.
    TexGen.noiseSampler = (cells, rand) => WarIsland.noiseSampler(cells, rand);

    // Tileable value noise in [0,1]: a coarse random lattice sampled with
    // bilinear interpolation and wrapped indices (so textures repeat cleanly).
    TexGen.valueNoise = (size, cells, rand) => {
        const lat = new Float32Array(cells * cells);
        for (let i = 0; i < lat.length; i++) lat[i] = rand();
        const out = new Float32Array(size * size);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const gx = (x / size) * cells, gy = (y / size) * cells;
                const x0 = Math.floor(gx), y0 = Math.floor(gy);
                const fx = gx - x0, fy = gy - y0;
                const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
                const i00 = lat[(y0 % cells) * cells + (x0 % cells)];
                const i10 = lat[(y0 % cells) * cells + ((x0 + 1) % cells)];
                const i01 = lat[((y0 + 1) % cells) * cells + (x0 % cells)];
                const i11 = lat[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
                out[y * size + x] = (i00 * (1 - sx) + i10 * sx) * (1 - sy) + (i01 * (1 - sx) + i11 * sx) * sy;
            }
        }
        return out;
    };

    const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));

    // Fill a canvas from a base color modulated by layered noise; the workhorse
    // behind most materials. layers: [{noise, amp}] with noise in [0,1].
    const noisyFill = (ctx, size, base, layers) => {
        const img = ctx.createImageData(size, size);
        const d = img.data;
        for (let i = 0; i < size * size; i++) {
            let m = 0;
            for (const L of layers) m += (L.noise[i] - 0.5) * L.amp;
            d[i * 4] = clamp255(base[0] + m);
            d[i * 4 + 1] = clamp255(base[1] + m);
            d[i * 4 + 2] = clamp255(base[2] + m * 0.9);
            d[i * 4 + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
    };

    // ---- Materials --------------------------------------------------------------

    // Grass: layered green noise + blade speckles + sparse dirt scuffs.
    TexGen.grass = (seed = 1, size = 256) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [96, 138, 74], [
            { noise: TexGen.valueNoise(size, 8, rand), amp: 34 },
            { noise: TexGen.valueNoise(size, 32, rand), amp: 18 }
        ]);
        // blade flecks
        for (let i = 0; i < size * 22; i++) {
            const x = rand() * size, y = rand() * size;
            const g = 120 + rand() * 70;
            ctx.fillStyle = `rgba(${g * 0.55 | 0},${g | 0},${g * 0.42 | 0},0.5)`;
            ctx.fillRect(x, y, 1, 1 + rand() * 2);
        }
        // dirt scuffs
        for (let i = 0; i < 7; i++) {
            const x = rand() * size, y = rand() * size, r = 6 + rand() * 16;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(122,96,58,0.35)');
            g.addColorStop(1, 'rgba(122,96,58,0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        return c;
    };

    // Masonry: sandstone brick courses with mortar lines, per-brick tint and
    // baked edge shading (the AO that keeps walls from looking flat).
    TexGen.masonry = (seed = 2, size = 256) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [201, 173, 132], [
            { noise: TexGen.valueNoise(size, 16, rand), amp: 16 }
        ]);
        const rows = 8, courseH = size / rows;
        for (let r = 0; r < rows; r++) {
            const y = r * courseH;
            const offset = (r % 2) * courseH; // running bond
            const bricks = 4;
            const w = size / bricks;
            for (let b = -1; b < bricks + 1; b++) {
                const x = b * w + offset;
                const tint = (rand() - 0.5) * 26;
                ctx.fillStyle = `rgba(${clamp255(201 + tint)},${clamp255(171 + tint)},${clamp255(128 + tint * 0.8)},0.55)`;
                ctx.fillRect(x + 1.5, y + 1.5, w - 3, courseH - 3);
                // top-left light, bottom-right shade — sun-kissed bevel
                ctx.fillStyle = 'rgba(255,244,214,0.18)';
                ctx.fillRect(x + 1.5, y + 1.5, w - 3, 2);
                ctx.fillStyle = 'rgba(60,40,20,0.22)';
                ctx.fillRect(x + 1.5, y + courseH - 3.5, w - 3, 2);
            }
            // mortar lines
            ctx.fillStyle = 'rgba(94,76,54,0.5)';
            ctx.fillRect(0, y, size, 1.6);
            for (let b = 0; b < bricks + 1; b++) {
                ctx.fillRect(((b * w + offset) % size), y, 1.6, courseH);
            }
        }
        return c;
    };

    // Wood: vertical planks with grain streaks, knots and plank seams.
    TexGen.wood = (seed = 3, size = 256) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [128, 92, 58], [
            { noise: TexGen.valueNoise(size, 6, rand), amp: 20 }
        ]);
        const planks = 6, w = size / planks;
        for (let p = 0; p < planks; p++) {
            const x = p * w;
            const tint = (rand() - 0.5) * 24;
            ctx.fillStyle = `rgba(${clamp255(128 + tint)},${clamp255(92 + tint)},${clamp255(56 + tint * 0.7)},0.45)`;
            ctx.fillRect(x, 0, w, size);
            // grain streaks
            for (let i = 0; i < 26; i++) {
                const gx = x + rand() * w;
                ctx.strokeStyle = `rgba(70,46,26,${0.10 + rand() * 0.15})`;
                ctx.lineWidth = 0.8 + rand();
                ctx.beginPath();
                ctx.moveTo(gx, 0);
                ctx.bezierCurveTo(gx + (rand() - 0.5) * 6, size * 0.33, gx + (rand() - 0.5) * 6, size * 0.66, gx + (rand() - 0.5) * 4, size);
                ctx.stroke();
            }
            // occasional knot
            if (rand() < 0.7) {
                const kx = x + w * (0.3 + rand() * 0.4), ky = rand() * size, kr = 2 + rand() * 3;
                ctx.strokeStyle = 'rgba(60,38,20,0.55)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.ellipse(kx, ky, kr, kr * 1.6, 0, 0, Math.PI * 2);
                ctx.stroke();
            }
            // plank seam with light edge
            ctx.fillStyle = 'rgba(52,34,18,0.6)';
            ctx.fillRect(x, 0, 1.4, size);
            ctx.fillStyle = 'rgba(255,226,180,0.12)';
            ctx.fillRect(x + 1.4, 0, 1, size);
        }
        return c;
    };

    // Bark: rough vertical ridges, darker and busier than plank wood.
    TexGen.bark = (seed = 4, size = 128) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [92, 68, 46], [
            { noise: TexGen.valueNoise(size, 10, rand), amp: 22 }
        ]);
        for (let i = 0; i < 42; i++) {
            const x = rand() * size;
            const light = rand() < 0.35;
            ctx.strokeStyle = light ? 'rgba(150,116,80,0.35)' : `rgba(44,30,18,${0.25 + rand() * 0.3})`;
            ctx.lineWidth = 1 + rand() * 1.6;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.bezierCurveTo(x + (rand() - 0.5) * 10, size * 0.33, x + (rand() - 0.5) * 10, size * 0.66, x + (rand() - 0.5) * 8, size);
            ctx.stroke();
        }
        return c;
    };

    // Foliage: leafy clusters over a base green — canopies, bushes; optional
    // berry speckle turns it into the food bush.
    TexGen.foliage = (seed, base, opts = {}) => {
        const rand = TexGen.rng(seed || 5);
        const size = opts.size || 128;
        const c = canvas(size), ctx = c.getContext('2d');
        // Broad colour masses; lighting and crown shape supply the detail.
        // Bright baked flecks used to look like spots glued onto green balloons.
        noisyFill(ctx,size,base||[83,108,61],[
            {noise:TexGen.valueNoise(size,5,rand),amp:12},
            {noise:TexGen.valueNoise(size,12,rand),amp:4}
        ]);
        // berries
        if (opts.berries) {
            for (let i = 0; i < 42; i++) {
                const x = rand() * size, y = rand() * size, r = 1.6 + rand() * 1.6;
                ctx.fillStyle = 'rgba(90,20,26,0.9)';
                ctx.beginPath(); ctx.arc(x + 0.6, y + 0.6, r, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = 'rgba(196,44,52,0.95)';
                ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = 'rgba(255,180,180,0.8)';
                ctx.fillRect(x - r * 0.35, y - r * 0.35, 1, 1);
            }
        }
        return c;
    };

    // Rock: cracked gray stone; opts.gold laces it with bright ore veins.
    TexGen.rock = (seed, opts = {}) => {
        const rand = TexGen.rng(seed || 6);
        const size = opts.size || 128;
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, opts.base || [138, 138, 142], [
            { noise: TexGen.valueNoise(size, 7, rand), amp: 26 },
            { noise: TexGen.valueNoise(size, 24, rand), amp: 12 }
        ]);
        // cracks
        for (let i = 0; i < 14; i++) {
            let x = rand() * size, y = rand() * size;
            ctx.strokeStyle = `rgba(52,52,58,${0.3 + rand() * 0.3})`;
            ctx.lineWidth = 0.8 + rand() * 0.8;
            ctx.beginPath();
            ctx.moveTo(x, y);
            for (let s = 0; s < 4; s++) {
                x += (rand() - 0.5) * 34; y += (rand() - 0.5) * 34;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        // speckle
        for (let i = 0; i < size * 5; i++) {
            const v = 100 + rand() * 90;
            ctx.fillStyle = `rgba(${v | 0},${v | 0},${(v * 1.04) | 0},0.35)`;
            ctx.fillRect(rand() * size, rand() * size, 1.4, 1.4);
        }
        if (opts.gold) {
            for (let i = 0; i < 9; i++) {
                let x = rand() * size, y = rand() * size;
                ctx.strokeStyle = 'rgba(238,192,80,0.9)';
                ctx.lineWidth = 1.4 + rand() * 1.4;
                ctx.beginPath();
                ctx.moveTo(x, y);
                for (let s = 0; s < 3; s++) {
                    x += (rand() - 0.5) * 30; y += (rand() - 0.5) * 30;
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.strokeStyle = 'rgba(255,232,150,0.5)';
                ctx.lineWidth = 0.7;
                ctx.stroke();
            }
        }
        return c;
    };

    // Thatch: layered straw courses with ragged row shadows — house/farm roofs.
    TexGen.thatch = (seed = 8, size = 128) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [186, 152, 88], [
            { noise: TexGen.valueNoise(size, 12, rand), amp: 20 }
        ]);
        const rows = 7, rh = size / rows;
        for (let r = 0; r < rows; r++) {
            const y = r * rh;
            // straw strokes
            for (let i = 0; i < 60; i++) {
                const x = rand() * size;
                const v = 150 + rand() * 70;
                ctx.strokeStyle = `rgba(${v | 0},${(v * 0.8) | 0},${(v * 0.42) | 0},0.5)`;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, y + 1 + rand() * 2);
                ctx.lineTo(x + (rand() - 0.5) * 4, y + rh - 1);
                ctx.stroke();
            }
            // course shadow (baked AO under each layer)
            ctx.fillStyle = 'rgba(74,52,24,0.4)';
            ctx.fillRect(0, y + rh - 2.2, size, 2.2);
            ctx.fillStyle = 'rgba(255,230,160,0.16)';
            ctx.fillRect(0, y, size, 1.6);
        }
        return c;
    };

    // Turf (b1328): the sod roof of the North, laid in strips on birch bark. Dark earthy
    // green with paler and yellower tufts, brown where the sod shows through, and the
    // faint seam between one strip and the next. The Vikings' roofs were thatch tinted
    // green; asp67 asked for "reeds or peat lawn".
    TexGen.turf = (seed = 9, size = 128) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [86, 100, 54], [
            { noise: TexGen.valueNoise(size, 6, rand), amp: 26 },
            { noise: TexGen.valueNoise(size, 24, rand), amp: 14 }
        ]);
        // Drawn three times across each edge, so the texture tiles.
        const wrap = draw => { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) draw(ox, oy); };
        for (let i = 0; i < 14; i++) {
            const x = rand() * size, y = rand() * size, rx = 5 + rand() * 9, ry = 2 + rand() * 4, a = 0.18 + rand() * 0.2;
            ctx.fillStyle = `rgba(98,76,46,${a.toFixed(2)})`;
            wrap((ox, oy) => { ctx.beginPath(); ctx.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); });
        }
        const strips = 4, sh = size / strips;
        for (let r = 0; r < strips; r++) {
            ctx.fillStyle = 'rgba(46,40,22,0.22)';
            ctx.fillRect(0, r * sh + sh - 1.6, size, 1.6);
        }
        for (let i = 0; i < 520; i++) {
            const x = rand() * size, y = rand() * size, len = 2.5 + rand() * 4, lean = (rand() - 0.5) * 3;
            const g = 110 + rand() * 70, yellow = rand() < 0.25;
            ctx.strokeStyle = `rgba(${(yellow ? g * 1.02 : g * 0.72) | 0},${g | 0},${(g * 0.42) | 0},0.55)`;
            ctx.lineWidth = 1;
            wrap((ox, oy) => { ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + lean, y + oy - len); ctx.stroke(); });
        }
        return c;
    };

    // Roof tiles: scalloped terracotta rows with per-tile tint and row shade.
    // Fired clay tiles in courses (b1326): each tile a half-round, lit along its crown and
    // shaded where it turns away, the course above throwing a shadow across its head, a
    // dark joint between neighbours. At 128 pixels with flat arcs the roof read as one
    // orange sheet from any distance. The rows and columns per repeat are as they were,
    // so a roof's tiles keep their size.
    TexGen.rooftile = (seed = 9, size = 256) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [150, 80, 54], [
            { noise: TexGen.valueNoise(size, 14, rand), amp: 12 }
        ]);
        const rows = 6, rh = size / rows, tiles = 8, tw = size / tiles;
        for (let r = 0; r < rows; r++) {
            const y = r * rh, off = (r % 2) * (tw / 2);
            for (let i = -1; i <= tiles; i++) {
                const x = i * tw + off, tint = (rand() - 0.5) * 30, burn = rand() < 0.12 ? -26 : 0;
                // Across the tile: dark at the flanks, light along the crown.
                const g = ctx.createLinearGradient(x, 0, x + tw, 0);
                const col = (k) => `rgb(${clamp255(176 + tint + burn + k)},${clamp255(98 + tint * 0.7 + burn * 0.8 + k * 0.62)},${clamp255(64 + tint * 0.5 + burn * 0.6 + k * 0.42)})`;
                g.addColorStop(0, col(-30)); g.addColorStop(0.3, col(0)); g.addColorStop(0.5, col(10));
                g.addColorStop(0.7, col(0)); g.addColorStop(1, col(-28));
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.moveTo(x + 1, y);
                ctx.lineTo(x + 1, y + rh * 0.8);
                ctx.quadraticCurveTo(x + tw / 2, y + rh * 1.12, x + tw - 1, y + rh * 0.8);
                ctx.lineTo(x + tw - 1, y);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = 'rgba(64,28,18,0.6)';
                ctx.lineWidth = 1.4;
                ctx.stroke();
            }
            // The course above lies over this one's head: a soft shadow under its edge.
            const sh = ctx.createLinearGradient(0, y, 0, y + rh * 0.3);
            sh.addColorStop(0, 'rgba(36,14,8,0.78)');
            sh.addColorStop(1, 'rgba(40,16,10,0)');
            ctx.fillStyle = sh;
            ctx.fillRect(0, y, size, rh * 0.3);
        }
        return c;
    };

    // Neutral tiles preserve the clay relief while accepting glazed/slate colors.
    TexGen.neutralRoof = () => {
        const c=TexGen.rooftile(122),ctx=c.getContext('2d'),img=ctx.getImageData(0,0,c.width,c.height);
        for(let i=0;i<img.data.length;i+=4){
            const v=Math.min(255,(img.data[i]*.3+img.data[i+1]*.59+img.data[i+2]*.11)*1.35);
            img.data[i]=img.data[i+1]=img.data[i+2]=v;
        }
        ctx.putImageData(img,0,0);return c;
    };

    // Plaster: warm whitewash with hairline cracks and a strong vertical baked-AO
    // gradient (lit near the eaves, grounded at the footing).
    // Plaster (b1329): laid at one size in the world, 4 m a repeat (EngineMesh.TEX_METRES), so it
    // tiles: the mottling, the trowel patches and the hairline cracks wrap at the edges. It once
    // covered each face whole, 128 px stretched over the face, with a light wash at the top and
    // earth at the foot; the foot now comes from the contact shade by the ground.
    TexGen.plaster = (seed = 10, size = 256) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [222, 210, 188], [
            { noise: TexGen.valueNoise(size, 6, rand), amp: 12 },
            { noise: TexGen.valueNoise(size, 24, rand), amp: 7 },
            { noise: TexGen.valueNoise(size, 64, rand), amp: 5 }
        ]);
        const wrap = draw => { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { ctx.save(); ctx.translate(ox, oy); draw(); ctx.restore(); } };
        // Trowel patches: a little lighter or darker where a coat was laid again.
        for (let i = 0; i < 9; i++) {
            const x = rand() * size, y = rand() * size, rx = 14 + rand() * 30, ry = 8 + rand() * 18, rot = rand() * 0.6 - 0.3, light = rand() < 0.5;
            const fill = light ? 'rgba(255,250,236,0.10)' : 'rgba(120,100,76,0.08)';
            wrap(() => { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); });
        }
        // Hairline cracks, running down from a corner of an opening or a settling course.
        for (let i = 0; i < 5; i++) {
            const pts = [[rand() * size, rand() * size]];
            for (let s = 0; s < 4; s++) { const [x, y] = pts[pts.length - 1]; pts.push([x + (rand() - 0.5) * 14, y + 6 + rand() * 10]); }
            wrap(() => { ctx.strokeStyle = 'rgba(112,96,76,0.38)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(...pts[0]); for (const q of pts.slice(1)) ctx.lineTo(...q); ctx.stroke(); });
        }
        return c;
    };

    // Market awning: bold striped cloth with fabric grain and sag shading.
    TexGen.awning = (seed = 11, colA = [196, 60, 60], colB = [232, 222, 200], size = 128) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        const stripes = 8, sw = size / stripes;
        for (let i = 0; i < stripes; i++) {
            const col = i % 2 === 0 ? colA : colB;
            ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
            ctx.fillRect(i * sw, 0, sw, size);
        }
        // fabric grain + sag shadows
        for (let i = 0; i < size * 4; i++) {
            ctx.fillStyle = `rgba(60,40,30,${0.04 + rand() * 0.05})`;
            ctx.fillRect(rand() * size, rand() * size, 1.5, 1);
        }
        const g = ctx.createLinearGradient(0, 0, 0, size);
        g.addColorStop(0, 'rgba(255,255,255,0.14)');
        g.addColorStop(1, 'rgba(60,30,20,0.22)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        return c;
    };

    // Tilled field in three growth stages matching the farm's epoch look:
    // 'dirt' (stone age: bare turned soil + clods), 'patchy' (neolithic:
    // unorganized crop tufts), 'rows' (bronze/iron: proper furrows + grain).
    TexGen.field = (seed = 12, size = 128, stage = 'rows') => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, stage === 'dirt' ? [112, 84, 50] : [126, 96, 60], [
            { noise: TexGen.valueNoise(size, 16, rand), amp: 16 }
        ]);
        if (stage === 'dirt') {
            // bare soil: clods and a few pale stones, no crops yet
            for (let i = 0; i < 16; i++) {
                const x = rand() * size, y = rand() * size, r = 3 + rand() * 7;
                ctx.fillStyle = `rgba(58,40,22,${0.3 + rand() * 0.25})`;
                ctx.beginPath();
                ctx.ellipse(x, y, r, r * 0.6, rand() * 3.14, 0, Math.PI * 2);
                ctx.fill();
            }
            for (let i = 0; i < 8; i++) {
                ctx.fillStyle = 'rgba(180,164,140,0.5)';
                ctx.fillRect(rand() * size, rand() * size, 2.5, 2);
            }
            return c;
        }
        if (stage === 'patchy') {
            // scattered irregular tufts — visible crops, no order
            for (let i = 0; i < 22; i++) {
                const x = rand() * size, y = rand() * size, r = 4 + rand() * 9;
                for (let j = 0; j < 10; j++) {
                    const v = 105 + rand() * 75;
                    ctx.fillStyle = `rgba(${(v * 0.5) | 0},${v | 0},${(v * 0.38) | 0},0.8)`;
                    const a = rand() * Math.PI * 2, rr = rand() * r;
                    ctx.fillRect(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 1.5, 2.5 + rand() * 2); // math-exempt: paints a texture
                }
            }
            return c;
        }
        // 'furrows' (b1006): tilled soil for a field whose crop stands on it as plants
        // (EngineMesh.crops) rather than painted into it. Soft, broken furrows and clods:
        // the hard stripes of 'rows' read as wooden boards once nothing covered them.
        if (stage === 'furrows') {
            const rows = 9, rh = size / rows;
            for (let r = 0; r < rows; r++) {
                const y = r * rh + rh / 2;
                for (let x = 0; x < size; x += 2) {
                    const j = (rand() - 0.5) * 1.6;
                    ctx.fillStyle = `rgba(62,42,24,${0.22 + rand() * 0.14})`;
                    ctx.fillRect(x, y - 1.4 + j, 2, 2.8);
                    ctx.fillStyle = `rgba(168,134,92,${0.08 + rand() * 0.08})`;
                    ctx.fillRect(x, y - 3.4 + j, 2, 1.2);
                }
            }
            for (let i = 0; i < 40; i++) {
                const x = rand() * size, y = rand() * size, rr = 1.5 + rand() * 3;
                ctx.fillStyle = `rgba(${rand() < 0.5 ? '70,50,30' : '150,120,84'},${0.18 + rand() * 0.2})`;
                ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.6, rand() * 3.14, 0, Math.PI * 2); ctx.fill();
            }
            return c;
        }
        // 'rows': dark furrow rows with grain lines
        const rows = 9, rh = size / rows;
        for (let r = 0; r < rows; r++) {
            const y = r * rh + rh / 2;
            ctx.fillStyle = 'rgba(66,46,26,0.55)';
            ctx.fillRect(0, y - 1.6, size, 3.2);
            ctx.fillStyle = 'rgba(210,180,130,0.18)';
            ctx.fillRect(0, y - 3.2, size, 1.4);
            // grain along the furrow
            for (let i = 0; i < 26; i++) {
                const x = rand() * size;
                const v = 110 + rand() * 70;
                ctx.fillStyle = `rgba(${(v * 0.5) | 0},${v | 0},${(v * 0.38) | 0},0.8)`;
                ctx.fillRect(x, y - 3 - rand() * 2.4, 1.4, 3 + rand() * 2.4);
            }
        }
        return c;
    };

    // A crop's colour, base (v=0) to tip (v=1) (b1006): rice fresh green from a darker
    // stem, wheat straw-yellow to a golden ear. Narrow streaks along U keep it from
    // reading as one flat colour.
    TexGen.crop = (kind = 'wheat', seed = 21) => {
        const rand = TexGen.rng(seed), w = 16, h = 64;
        const c = canvas(w), ctx = c.getContext('2d');
        c.height = h;
        // GLCore uploads the canvas without flipping Y. Row zero is the foot of
        // the stalk (V=0). Reserve the last quarter for the ear and tassel.
        if (kind === 'maize') {
            for (let y = 0; y < h; y++) {
                const v = y / (h - 1);
                // Keep the fine tassel subdued so the ear stands out at game scale.
                const k = v < .75 ? v / .75 : v < .92 ? (v - .75) / .17 : (v - .92) / .08;
                const col = v < .75 ? [40 + 50*k, 92 + 62*k, 34 + 26*k]
                    : v < .92 ? [218 + 34*k, 159 + 51*k, 28 + 29*k]
                    : [127 + 63*k, 141 + 32*k, 59 + 34*k];
                for (let x = 0; x < w; x++) {
                    const n = 0.9 + rand() * 0.2;
                    ctx.fillStyle = 'rgb(' + (col[0] * n | 0) + ',' + (col[1] * n | 0) + ',' + (col[2] * n | 0) + ')';
                    ctx.fillRect(x, y, 1, 1);
                }
            }
            return c;
        }
        const [base, mid, tip] = kind === 'rice'
            ? [[38, 84, 30], [78, 150, 52], [140, 196, 86]]
            : [[118, 104, 52], [196, 168, 84], [232, 196, 104]];
        for (let y = 0; y < h; y++) {
            const v = 1 - y / (h - 1), k = v < 0.6 ? v / 0.6 : (v - 0.6) / 0.4;
            const a = v < 0.6 ? base : mid, b = v < 0.6 ? mid : tip;
            for (let x = 0; x < w; x++) {
                const n = 0.9 + rand() * 0.2;
                ctx.fillStyle = `rgb(${(a[0] + (b[0] - a[0]) * k) * n | 0},${(a[1] + (b[1] - a[1]) * k) * n | 0},${(a[2] + (b[2] - a[2]) * k) * n | 0})`;
                ctx.fillRect(x, y, 1, 1);
            }
        }
        return c;
    };

    // Cloth: light woven fabric, deliberately near-white — team color arrives at
    // draw time via the uTint uniform multiplying this base (the team-color mask).
    // A woven doorway runner, tinted by the existing team colour.
    TexGen.runner = () => {
        const c=TexGen.cloth(155,128), ctx=c.getContext('2d');
        ctx.strokeStyle='rgba(55,39,23,.64)';
        ctx.lineWidth=4;
        ctx.strokeRect(7,4,114,120);
        ctx.lineWidth=2;
        ctx.strokeRect(14,8,100,112);
        for (const y of [26,64,102]) {
            ctx.beginPath();
            ctx.moveTo(64,y-15);ctx.lineTo(96,y);ctx.lineTo(64,y+15);ctx.lineTo(32,y);
            ctx.closePath();ctx.stroke();
            ctx.fillStyle='rgba(70,50,32,.48)';
            ctx.fillRect(59,y-3,10,6);
        }
        return c;
    };

    TexGen.cloth = (seed = 13, size = 64) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [212, 206, 194], [
            { noise: TexGen.valueNoise(size, 8, rand), amp: 12 },
            { noise: TexGen.valueNoise(size, 24, rand), amp: 7 }
        ]);
        // weave: faint warp/weft lines
        ctx.fillStyle = 'rgba(120,110,96,0.10)';
        for (let i = 0; i < size; i += 3) { ctx.fillRect(0, i, size, 1); ctx.fillRect(i, 0, 1, size); }
        const g = ctx.createLinearGradient(0, 0, 0, size);
        g.addColorStop(0, 'rgba(255,252,240,0.10)');
        g.addColorStop(1, 'rgba(70,58,44,0.22)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        return c;
    };

    // Skin: warm tan with gentle mottling — faces and hands.
    TexGen.skin = (seed = 14, size = 32) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [212, 170, 128], [
            { noise: TexGen.valueNoise(size, 6, rand), amp: 10 }
        ]);
        return c;
    };

    // The front of a sphere is at u=1/4. Keep hands and noses on plain skin.
    TexGen.cleanFace = (seed = 166) => {
        const c = TexGen.skin(seed, 256), ctx = c.getContext('2d');
        ctx.strokeStyle = '#703f34';
        ctx.lineCap = 'round';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(54.5, 155);
        ctx.quadraticCurveTo(64, 161.5, 73.5, 155);
        ctx.stroke();
        return c;
    };

    // Scarlet Macaw head (sphere front u=1/4 -> x=64 on 256px): bare ivory-white
    // cheek patches sweeping onto both sides with crisp lateral black dot eyes.
    TexGen.parrotHead = (size = 256) => {
        const c = canvas(size), ctx = c.getContext('2d'), S = size / 256;
        ctx.fillStyle = 'rgb(206,42,34)';
        ctx.fillRect(0, 0, size, size);
        const grad = ctx.createLinearGradient(0, 0, 0, size);
        grad.addColorStop(0, 'rgba(255,120,80,0.16)');
        grad.addColorStop(0.5, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(90,10,8,0.22)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        for (const side of [-1, 1]) {
            ctx.save();
            ctx.translate((64 + side * 34) * S, 126 * S);
            ctx.rotate(side * -0.08);
            ctx.fillStyle = '#efe8d8';
            ctx.beginPath();
            ctx.ellipse(0, 0, 20 * S, 18 * S, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            ctx.fillStyle = '#121010';
            ctx.beginPath();
            ctx.arc((64 + side * 35) * S, 122 * S, 4.4 * S, 0, Math.PI * 2);
            ctx.fill();
        }
        return c;
    };

    // Leather: smooth mottled brown — horse hides, boots, caps.
    TexGen.leather = (seed = 15, size = 64) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [126, 90, 56], [
            { noise: TexGen.valueNoise(size, 6, rand), amp: 18 },
            { noise: TexGen.valueNoise(size, 18, rand), amp: 9 }
        ]);
        for (let i = 0; i < 20; i++) {
            const x = rand() * size, y = rand() * size, r = 3 + rand() * 8;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            const dark = rand() < 0.5;
            g.addColorStop(0, dark ? 'rgba(70,46,26,0.22)' : 'rgba(180,140,96,0.20)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        return c;
    };

    // Iron: brushed blue-gray metal with a cool top sheen — weapons and helmets.
    TexGen.iron = (seed = 16, size = 64) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [168, 172, 182], [
            { noise: TexGen.valueNoise(size, 10, rand), amp: 12 }
        ]);
        for (let i = 0; i < 40; i++) {
            const y = rand() * size;
            const light = rand() < 0.4;
            ctx.fillStyle = light ? 'rgba(230,236,246,0.18)' : 'rgba(70,76,90,0.16)';
            ctx.fillRect(0, y, size, 0.9);
        }
        const g = ctx.createLinearGradient(0, 0, 0, size);
        g.addColorStop(0, 'rgba(240,246,255,0.20)');
        g.addColorStop(1, 'rgba(40,46,60,0.24)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        return c;
    };

    // Bronze (build 1213): the iron sheet in a polished bronze's colour. What a unit of
    // the ages before iron wears and carries wherever its model says metal.
    TexGen.bronze = (seed = 17, size = 64) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        noisyFill(ctx, size, [196, 140, 66], [
            { noise: TexGen.valueNoise(size, 10, rand), amp: 12 }
        ]);
        for (let i = 0; i < 40; i++) {
            const y = rand() * size;
            const light = rand() < 0.4;
            ctx.fillStyle = light ? 'rgba(255,232,180,0.20)' : 'rgba(90,52,18,0.16)';
            ctx.fillRect(0, y, size, 0.9);
        }
        const g = ctx.createLinearGradient(0, 0, 0, size);
        g.addColorStop(0, 'rgba(255,238,196,0.20)');
        g.addColorStop(1, 'rgba(70,36,10,0.24)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        return c;
    };

    // Solid: flat color swatch — health-bar quads and other tinted UI geometry.
    // Optional alpha (0..255) makes it a translucent ghost (building previews).
    TexGen.solid = (r = 255, g = 255, b = 255, a = 255) => {
        const c = canvas(8), ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 8, 8);
        ctx.fillStyle = `rgba(${r},${g},${b},${a / 255})`;
        ctx.fillRect(0, 0, 8, 8);
        return c;
    };

    // Foam: broken white surf streaks on transparent ground, tileable along X —
    // the shoreline ring. Drawn blended with a pulsing alpha + slow UV drift.
    TexGen.foam = (seed = 17, size = 128) => {
        const rand = TexGen.rng(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        for (let band = 0; band < 3; band++) {
            const y = size * (0.25 + band * 0.25);
            for (let i = 0; i < 30; i++) {
                const x = rand() * size;
                const w = 8 + rand() * 26, h = 1.5 + rand() * 2.5;
                ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.45})`;
                ctx.beginPath();
                ctx.ellipse((x + w / 2) % size, y + (rand() - 0.5) * 10, w / 2, h, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        // fleck spray
        for (let i = 0; i < size * 2; i++) {
            ctx.fillStyle = `rgba(255,255,255,${0.15 + rand() * 0.3})`;
            ctx.fillRect(rand() * size, rand() * size, 1.4, 1.2);
        }
        return c;
    };

    // Ring: a soft-edged annulus on transparent ground — selection rings and
    // battle pings, colored at draw time via uTint. Maps onto EngineMesh.disc.
    TexGen.ring = (size = 128) => {
        const c = canvas(size), ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.72, 'rgba(255,255,255,0)');
        g.addColorStop(0.8, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.92, 'rgba(255,255,255,0.95)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        return c;
    };

    // Soft round contact shadow (real alpha) — the blob that grounds buildings
    // and units on any terrain. Drawn blended, not lit.
    // Fire sprites are generated once. The quad maps its top to row zero.
    // Three independent, tileable fields. The fire material advects these
    // through each plume at different speeds, with no per-frame uploads.
    TexGen.fireNoise = () => {
        const size=128, c=canvas(size), ctx=c.getContext('2d');
        const image=ctx.createImageData(size,size), px=image.data;
        const rand=TexGen.rng(7341);
        for(let channel=0;channel<3;channel++){
            const fields=[8,16,32,64].map(n=>TexGen.valueNoise(size,n,rand));
            for(let i=0;i<size*size;i++){
                px[4*i+channel]=255*(.56*fields[0][i]+.26*fields[1][i]+.13*fields[2][i]+.05*fields[3][i]);
                px[4*i+3]=255;
            }
        }
        ctx.putImageData(image,0,0);
        return c;
    };

    TexGen.smokeSprite = () => {
        const size=64, c=canvas(size), ctx=c.getContext('2d');
        const image=ctx.createImageData(size,size), px=image.data;
        const lobes=[[0,0,.92],[-.34,.16,.51],[.26,.32,.54],[.38,-.16,.45],[-.12,-.38,.43]];
        for(let y=0;y<size;y++) for(let x=0;x<size;x++){
            const u=(x+.5)/size*2-1, v=1-(y+.5)/size, k=(y*size+x)*4;
            let a=0;
            for(const [cx,cy,r] of lobes){
                const d=Math.max(0,1-((u-cx)**2+(2*v-1-cy)**2)/(r*r));
                a=1-(1-a)*(1-d*d*.78);
            }
            px[k]=px[k+1]=px[k+2]=255;
            px[k+3]=255*a;
        }
        ctx.putImageData(image,0,0);
        return c;
    };

    // What a shot is made of (EngineMesh.shot): ash wood along its grain, a goose feather's vane with
    // its barbs, and a ground steel edge.
    TexGen.fletching = (size = 64) => {
        const c=canvas(size), x=c.getContext('2d'), h=size/2, rand=TexGen.rng(271);
        x.fillStyle='#b98a52'; x.fillRect(0,0,h,size);
        for(let i=0;i<h;i++) { x.fillStyle=rand()<.5 ? 'rgba(92,58,26,.30)' : 'rgba(236,200,146,.28)'; x.fillRect(i,rand()*size*.5,1,size*(.4+rand()*.6)); }
        x.fillStyle='#f3ede0'; x.fillRect(h,0,h,h);
        x.strokeStyle='rgba(120,104,84,.38)'; x.lineWidth=1;
        for(let i=-h;i<size;i+=3) { x.beginPath(); x.save(); x.rect(h,0,h,h); x.clip(); x.moveTo(h,i); x.lineTo(size,i+h*.8); x.stroke(); x.restore(); }
        x.fillStyle='rgba(110,84,56,.55)'; x.fillRect(h,0,2,h);
        const g=x.createLinearGradient(h,0,size,0); g.addColorStop(0,'#7d848c'); g.addColorStop(.6,'#aab2ba'); g.addColorStop(.85,'#e9eef2'); g.addColorStop(1,'#ffffff');
        x.fillStyle=g; x.fillRect(h,h,h,h);
        return c;
    };

    TexGen.softMote = (size = 64) => {
        const c=canvas(size),ctx=c.getContext('2d');
        const g=ctx.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);
        g.addColorStop(0,'rgba(255,255,255,0.8)');
        g.addColorStop(.4,'rgba(255,255,255,0.45)');
        g.addColorStop(1,'rgba(255,255,255,0)');
        ctx.fillStyle=g;ctx.fillRect(0,0,size,size);return c;
    };
    // The light round a worker's lantern (build 1480): a hot core, the body of the flame and
    // a wide faint halo, each on softMote's slope, baked into one sprite. Drawn additively,
    // so one draw gives what a stack of them would. LANTERN: width in the world, colour,
    // strength; the sprite is as wide as its widest.
    TexGen.LANTERN = [[1.75, [1, .42, .09], .34], [.70, [1, .56, .16], .50], [.43, [1, .38, .06], .28], [.19, [1, .92, .66], 1], [.115, [1, .80, .38], .9]];
    TexGen.moteAt = r => r < .4 ? .8 - r*.875 : Math.max(0, .75*(1 - r));
    TexGen.lanternGlow = (size = 256) => {
        const c = canvas(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size), wide = TexGen.LANTERN[0][0];
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const r = Math.hypot(x + .5 - size/2, y + .5 - size/2)/(size/2)*wide, sum = [0, 0, 0];
            for (const [width, tint, strength] of TexGen.LANTERN) { const a = TexGen.moteAt(r/width)*strength; for (let k = 0; k < 3; k++) sum[k] += tint[k]*a; }
            const top = Math.min(1, Math.max(...sum)), i = (y*size + x)*4;
            for (let k = 0; k < 3; k++) img.data[i + k] = top > 0 ? 255*Math.min(1, sum[k]/top) : 0;
            img.data[i + 3] = 255*top;
        }
        ctx.putImageData(img, 0, 0); return c;
    };
    TexGen.shadowBlob = (size = 128) => {
        const c = canvas(size), ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size / 2);
        g.addColorStop(0, 'rgba(10,10,16,0.5)');
        g.addColorStop(0.7, 'rgba(10,10,16,0.32)');
        g.addColorStop(1, 'rgba(10,10,16,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        return c;
    };

    // Fine limestone courses: a restrained warm stone for the Greek milestone.
    TexGen.limestone = (seed=317,size=256) => {
        const rand=TexGen.rng(seed), c=canvas(size), ctx=c.getContext('2d');
        noisyFill(ctx,size,[206,198,173],[{noise:TexGen.valueNoise(size,32,rand),amp:14}]);
        for(let row=0;row<8;row++) {
            const y=row*size/8;
            ctx.fillStyle='rgba(63,60,49,.22)';ctx.fillRect(0,y,size,1);
            for(let col=-1;col<4;col++) {
                const x=(col+(row%2)*.5)*size/3;
                ctx.fillRect(x,y,1,size/8);
                ctx.fillStyle='rgba(255,247,221,.2)';ctx.fillRect(x+1,y+1,size/3-2,1);
                ctx.fillStyle='rgba(63,60,49,.22)';
            }
        }
        return c;
    };

    // ---- Terrain mega-texture ---------------------------------------------------
    // One big canvas covering the whole map (classic pre-baked look): deep water
    // at the rim, a noise-wobbled coastline, wet + dry beach bands, then the
    // themed interior with patch/grain variation. Sampled once per pixel via
    // noise SAMPLERS (no full-res temporaries).
    TexGen.TERRAIN_PALETTES = {
        summer: {
            // A greener meadow and a bluer sea (b1325): the grass was olive, the soil
            // between it the colour of the beach, the shallows grey-green. The grass went
            // halfway back (b1327, asp67: "the lush meadow color without the lush"): a
            // spring green wants the trees and the undergrowth to go with it.
            waterDeep: [18, 64, 98], water: [40, 138, 150], wetSand: [166, 148, 108],
            sand: [218, 200, 150], soil: [142, 124, 88],
            grass: [118, 137, 95], grassDark: [80, 107, 73]
        },
        winter: {
            waterDeep: [26, 52, 74], water: [44, 84, 108], wetSand: [148, 158, 166],
            sand: [186, 194, 200], soil: [126, 134, 136],
            grass: [225, 232, 230], grassDark: [178, 199, 208]
        },
        desert: {
            waterDeep: [30, 76, 92], water: [50, 108, 120], wetSand: [178, 148, 102],
            sand: [224, 194, 138], soil: [188, 148, 94],
            grass: [223, 195, 143], grassDark: [196, 161, 112]
        }
    };

    // The coastline is a wobbled square: chebyshev distance from the centre plus a
    // noise offset. The mega-texture PAINTS that line and the shoreline foam has to
    // FOLLOW it, and a unit has to stop at it, so all three read it from one place:
    // the island (js/simulation/island.js), which is a rule file. This file is not
    // (build 1188): what is painted here can change without touching the rules.
    // The names below are the island's, kept for everything that draws -- they follow
    // WarIsland.setMapSize, and setting one sets the island's.
    for (const k of ['COAST_CELLS', 'COAST_WOBBLE', 'TERRAIN_SEED', 'TERRAIN_WORLD', 'TERRAIN_LAND', 'MAP_SIZE'])
        Object.defineProperty(TexGen, k, { enumerable: true, get: () => WarIsland[k], set: v => { WarIsland[k] = v; } });
    TexGen.setMapSize = (size) => WarIsland.setMapSize(size);
    TexGen.coastNoise = (rand) => WarIsland.coastNoise(rand);
    TexGen.coastSampler = (seed) => WarIsland.coastSampler(seed);

    // Open water beyond the map. The mega-texture ends at the ground plane's rim, and
    // past it the frame was a single flat colour — the sea's DETAIL stopped even once
    // its mean matched. This tiles out to the horizon underneath everything. The mean
    // is exactly waterDeep, so it lands on the same lit value as the rim band and the
    // clear colour behind it: only the grain carries across, never a step.
    // Cell counts are chosen against OPEN_WATER_TILE so the grain lands at roughly
    // the same world scale as the mega-texture's own (~18 units), which is what makes
    // it read as water rather than as a repeat. Tiled too tightly it reads as a
    // checkerboard — at 40 units a tile the same patch showed a dozen times across
    // one view, which was more distracting than the flat colour it replaced.
    TexGen.OPEN_WATER_TILE = 400;
    TexGen.OPEN_WATER_SEED = 5;
    // ONE grain field for all open water, queried in TILE space (period 1). The sea
    // plane bakes it into a tiling sheet and the mega-texture samples it at the SAME
    // world phase for its own deep water. That shared phase is the whole point: two
    // independent noise fields have matching means but uncorrelated grain, so where
    // they met at the ground plane's rim the pattern jumped and drew a visible
    // square. One field cannot disagree with itself.
    TexGen.openWaterGrain = (seed = TexGen.OPEN_WATER_SEED) => {
        const rand = TexGen.rng(seed);
        const broad = TexGen.noiseSampler(6, rand);    // ~67-unit swell
        const fine = TexGen.noiseSampler(22, rand);    // ~18-unit grain
        return (u, v) => (broad(u, v) - 0.5) * 3 + (fine(u, v) - 0.5) * 2;
    };
    TexGen.openWater = (theme, seed = TexGen.OPEN_WATER_SEED, size = 512) => {
        const P = (TexGen.TERRAIN_PALETTES[theme] || TexGen.TERRAIN_PALETTES.summer).waterDeep;
        const grain = TexGen.openWaterGrain(seed);
        const c = canvas(size), ctx = c.getContext('2d');
        const img = ctx.createImageData(size, size), d = img.data;
        for (let py = 0; py < size; py++) {
            for (let px = 0; px < size; px++) {
                const g = grain(px / size, py / size);
                const i = (py * size + px) * 4;
                d[i] = clamp255(P[0] + g);
                d[i + 1] = clamp255(P[1] + g);
                d[i + 2] = clamp255(P[2] + g * 0.9);
                d[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return c;
    };

    // A separate mask preserves full colour precision in the terrain canvas.
    // How far out the sea is "deep" to the shader, and how far up the beach the sand is wet.
    TexGen.SHORE_DEEP = 60;
    // How far inland the mask tells the distance from the waterline (build 1520; it was the wet alone).
    TexGen.SHORE_WET = 6;
    TexGen.SHORE_INLAND = 48;
    TexGen.coastMask = (size = 512) => {
        const c=canvas(size), ctx=c.getContext('2d'), img=ctx.createImageData(size,size);
        const coast=TexGen.coastSampler(TexGen.TERRAIN_SEED);
        for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
            const u=x/size,v=y/size;
            const dist=Math.max(Math.abs((u-.5)*TexGen.TERRAIN_WORLD),Math.abs((v-.5)*TexGen.TERRAIN_WORLD))+coast(u,v);
            // Red: how much of a point is water, from none at the waterline (three units
            // beyond the land's line) to all of it ten units out. It is what it always was.
            const off=dist-TexGen.TERRAIN_LAND-3;
            const value=Math.round(255*Math.max(0,Math.min(1,off/10)));
            const i=(y*size+x)*4;
            img.data[i]=value;
            // Green and blue (overhaul step A7), for the shader's shore: how far out a point
            // lies, to TexGen.SHORE_DEEP units, and how far up the land: 1 at the waterline, 0
            // at TexGen.SHORE_INLAND units. The shader takes the wet sand and the beach from it.
            img.data[i+1]=Math.round(255*Math.max(0,Math.min(1,off/TexGen.SHORE_DEEP)));
            img.data[i+2]=Math.round(255*Math.max(0,Math.min(1,1+off/TexGen.SHORE_INLAND)));
            img.data[i+3]=255;
        }
        ctx.putImageData(img,0,0); return c;
    };

    const smooth = (a,b,x) => {
        const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
        return t*t*(3-2*t);
    };

    // Two surface families in R/G: organic cover and exposed earth. This small,
    // seamless sheet is sampled in world space, independently of map resolution.
    // Seeded wrapped strokes produce grass fibre, wind-packed snow and sand grain
    // without painting fake objects or highlights into the map.
    TexGen.groundDetail = (theme, size=256) => {
        const rand=TexGen.rng(936), broad=TexGen.noiseSampler(12,rand);
        const fine=TexGen.noiseSampler(88,rand), c=canvas(size), ctx=c.getContext('2d');
        const img=ctx.createImageData(size,size), d=img.data;
        for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
            const u=x/size,v=y/size, grain=(fine(u,v)-.5)*32;
            const drift=Math.sin((u*12+v*4+(broad(u,v)-.5)*.5)*Math.PI*2); // math-exempt: paints a texture
            const i=(y*size+x)*4;
            d[i]=clamp255(128+(broad(u,v)-.5)*26+grain*.6
                +(theme==='summer'?0:drift*(theme==='winter'?5:9)));
            d[i+1]=clamp255(128+grain+(broad(u,v)-.5)*14);
            d[i+2]=128;d[i+3]=255;
        }
        ctx.putImageData(img,0,0);
        if(theme==='summer') {
            ctx.lineWidth=.65;
            for(let i=0;i<4600;i++) {
                const x=rand()*size,y=rand()*size,dx=(rand()-.5)*3,dy=1+rand()*3;
                const g=108+Math.floor(rand()*42);
                ctx.strokeStyle=`rgb(${g},128,128)`;
                // Wrap every stroke, including the diagonal corners of the tile.
                for(const ox of [-size,0,size]) for(const oy of [-size,0,size]) {
                    if(x+ox < -4 || x+ox > size+4 || y+oy < -4 || y+oy > size+4) continue;
                    ctx.beginPath();ctx.moveTo(x+ox,y+oy);ctx.lineTo(x+ox+dx,y+oy+dy);ctx.stroke();
                }
            }
        }
        // Blue channel: wrapped fine gravel, mipmapped along with the ground detail.
        const gravel=ctx.getImageData(0,0,size,size), pixels=gravel.data, cells=48;
        const seeds=Array.from({length:cells*cells},()=>[.25+rand()*.5,.25+rand()*.5,.14+rand()*.18]);
        for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
            const gx=x/size*cells,gz=y/size*cells,ix=Math.floor(gx),iz=Math.floor(gz);
            const [cx,cz,r]=seeds[iz*cells+ix];
            const distance=Math.hypot(gx-ix-cx,(gz-iz-cz)*1.2); // math-exempt: paints a texture
            pixels[(y*size+x)*4+2]=clamp255((r-distance)*cells*80);
        }
        ctx.putImageData(gravel,0,0);
        return c;
    };

    // The beach's own sheet (build 1520), laid 12 units wide. Red: the height of the sand -- ripples
    // the wind has made, their steep side to the land, forked and uneven, over soft hollows. Green:
    // the grains. Blue: what lies on it, bits of shell pale and small stones dark, few of each.
    // All three are 128 where there is nothing, so the far sheet averages to plain sand.
    TexGen.SAND_TILE = 12;
    TexGen.beachSand = (size = 512) => {
        const rand=TexGen.rng(1520), slow=TexGen.noiseSampler(3,rand), bend=TexGen.noiseSampler(7,rand);
        const soft=TexGen.noiseSampler(17,rand), speck=TexGen.noiseSampler(128,rand), c=canvas(size), ctx=c.getContext('2d');
        const img=ctx.createImageData(size,size), d=img.data;
        for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
            const u=x/size,v=y/size,i=(y*size+x)*4;
            const turn=u*2+v*19+(slow(u,v)-.5)*3.4+(bend(u,v)-.5)*1.5, phase=turn-Math.floor(turn);
            const crest=phase<.68?phase/.68:(1-phase)/.32, strong=smooth(.25,.7,bend(v,u)*.6+soft(u,v)*.4);
            d[i]=clamp255(128+(crest*crest*(3-2*crest)-.5)*92*(.25+.75*strong)+(soft(u,v)-.5)*44);
            d[i+1]=clamp255(128+(speck(u,v)-.5)*62+(rand()-.5)*78);
            d[i+2]=128;d[i+3]=255;
        }
        const lay=(count,tone,small,large)=>{
            for(let k=0;k<count;k++) {
                const cx=rand()*size,cy=rand()*size,r=small+rand()*rand()*(large-small),a=rand()*3.1416,thin=.5+rand()*.4;
                const ink=tone*(.6+rand()*.4),reach=Math.ceil(r)+1,ca=Math.cos(a),sa=Math.sin(a);
                for(let y=-reach;y<=reach;y++) for(let x=-reach;x<=reach;x++) {
                    const px=x*ca+y*sa,py=(y*ca-x*sa)/thin,edge=Math.max(0,Math.min(1,r-Math.sqrt(px*px+py*py)+.5));
                    if(!edge) continue;
                    const i=((((Math.floor(cy)+y)%size+size)%size)*size+((Math.floor(cx)+x)%size+size)%size)*4;
                    d[i+2]=clamp255(d[i+2]+(128+ink-d[i+2])*edge);
                }
            }
        };
        lay(130,120,.7,2.6); lay(110,-105,.7,3.0);
        ctx.putImageData(img,0,0);
        return c;
    };

    // Low has no grass pass. Put the dark foot and lighter tips of each little
    // fan into the cover channel of the existing 16-unit detail repeat. The
    // shader already fades that channel over bare soil, water and worn paths.
    // Keep the original blue gravel mask, shading its edges in the soil channel.
    TexGen.paintedCover = (theme, detail) => {
        const size = detail.width, mask = size - 1;   // repeating mipmaps are power-of-two
        const image = detail.getContext('2d').getImageData(0, 0, size, size), d = image.data;
        const at = (x, y) => ((y & mask) * size + (x & mask)) * 4;
        const rand = TexGen.rng(1249), drift = TexGen.noiseSampler(8, rand);
        const snow = theme === 'winter', sand = theme === 'desert';
        if (!snow) {
            for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
                d[at(x, y) + 1] += (d[at(x + 1, y + 1) + 2] - d[at(x - 1, y - 1) + 2]) * .075;
        }
        // Wrap each brush mark over the sheet's edges. Subpixel strokes are
        // shared between two texels, fading into the mip chain at wide zoom.
        const count = size * size / (snow ? 140 : sand ? 90 : 38);
        const mark = snow || sand ? (x, y) => at(y, x) : at;
        for (let i = 0; i < count; i++) {
            const x = rand() * size, y = Math.floor(rand() * size);
            const bend = (drift(x / size, y / size) - .5) * 1.1 + (rand() - .5) * .32;
            const strength = (snow ? 13 : sand ? 20 : 37) * (.65 + rand() * .6);
            for (let j = -1; j <= 1; j++) {
                const length = 2 + Math.floor(rand() * 3);
                for (let k = 0; k <= length; k++) {
                    const u = x + (bend + j * .48) * k, left = Math.floor(u), f = u - left;
                    const ink = strength * (k / length * 1.45 - .6);
                    d[mark(left, y - k)] += ink * (1 - f);
                    d[mark(left + 1, y - k)] += ink * f;
                }
            }
        }
        const c = canvas(size);
        c.getContext('2d').putImageData(image, 0, 0);
        return c;
    };

    // World-only materials. The existing bark/rock/foliage painters are also used
    // by costumes and architecture, so those shared materials stay independent.
    TexGen.worldSurface = (kind, theme, seed=77, size=128) => {
        const rand=TexGen.rng(seed), broad=TexGen.noiseSampler(5,rand);
        const medium=TexGen.noiseSampler(13,rand), fine=TexGen.noiseSampler(42,rand);
        const c=canvas(size),ctx=c.getContext('2d'),img=ctx.createImageData(size,size);
        const base=kind==='bark'?[102,83,59]:kind==='foliage'
            ?(theme==='winter'?[66,91,78]:theme==='desert'?[113,118,72]:[86,111,65])
            :(theme==='winter'?[146,154,161]:theme==='desert'?[166,147,120]:[150,148,130]);
        for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
            const u=x/size,v=y/size;
            const b=broad(u,v),m=medium(u,v),f=fine(u,v);
            let tone=(b-.5)*22+(m-.5)*7+(f-.5)*3;
            if(kind==='bark') {
                const ridge=medium(u,v*.12);
                tone=(ridge-.5)*30+(f-.5)*3;
            } else if(kind==='stone') {
                // Broad mineral beds, with muted inclusions instead of random
                // black cracks and white speckles that resemble baked glitter.
                tone=(b-.5)*29+(m-.5)*10+(f-.5)*4;
            }
            const i=(y*size+x)*4;
            for(let ch=0;ch<3;ch++) img.data[i+ch]=clamp255(base[ch]+tone);
            img.data[i+3]=255;
        }
        ctx.putImageData(img,0,0);
        return c;
    };

    // A tree's leaves (b1347, asp67: "make them look much better, more like" his photos of a
    // broadleaf and a fir). The crowns were broad noise, "lighting and crown shape supply the
    // detail", and read as green balloons. Now clumps of small leaves, each clump lit on its
    // upper side and dark below, packed over the dark of the gaps between them: the depth a
    // crown of leaves has. Tiling; the shader lays it on by world position (worldTreeUv), so a
    // leaf is the same size on every tree. Its average is the old one's, so the species'
    // tints and the woods' greens stay where they were.
    const TREE_GREENS = { summer: [86, 111, 65], winter: [66, 91, 78], desert: [113, 118, 72] };
    // floor: how light the gaps are (a share of the green).
    const paintCanopy = (size, base, rand, sprays, drawSpray, floor = 0.42) => {
        const c = canvas(size), ctx = c.getContext('2d');
        const shade = (t, warm) => 'rgb(' + base.map((b, k) => clamp255(b * (floor + (1.47 - floor) * t) + warm * t * [9, 10, -6][k])).join(',') + ')';
        ctx.fillStyle = shade(0, 0); ctx.fillRect(0, 0, size, size);
        // A spray's own random numbers, from one seed: the copies a spray that crosses an
        // edge gets (to tile) are the same leaves.
        for (let i = 0; i < sprays; i++) {
            const x = rand() * size, y = rand() * size, seedOf = 1 + Math.floor(rand() * 1e9);
            for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
                if (x + ox < -size * .2 || x + ox > size * 1.2 || y + oy < -size * .2 || y + oy > size * 1.2) continue;
                drawSpray(ctx, x + ox, y + oy, shade, TexGen.rng(seedOf));
            }
        }
        return c;
    };
    TexGen.leafCanopy = (theme, seed = 55, size = 256) => {
        const rand = TexGen.rng(seed), base = (TREE_GREENS[theme] || TREE_GREENS.summer).map(v => v * 1.06);
        return paintCanopy(size, base, rand, 150, (ctx, cx, cy, shade, r) => {
            const R = size * (.045 + r() * .045);
            for (let k = 0; k < 46; k++) {
                const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
                // Lit from above: the top of the clump bright, its underside in its own shade.
                const t = Math.max(0, Math.min(1, .55 - (y - cy) / R * .42 - (x - cx) / R * .12 + (r() - .5) * .34));
                const len = size * (.011 + r() * .009), wid = len * (.48 + r() * .16);
                ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI * 2);
                ctx.fillStyle = shade(t * .55, 0); ctx.beginPath(); ctx.ellipse(len * .18, len * .22, len, wid, 0, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = shade(t, 1); ctx.beginPath(); ctx.ellipse(0, 0, len, wid, 0, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
            }
        });
    };
    // A conifer's needles: layer on layer of drooping sprays, a twig with short needles down
    // both sides, the upper needles catching the light and the lower ones in the spray's own
    // shade, over a dark green (not black) depth. A little darker than the leaves.
    TexGen.needleCanopy = (theme, seed = 57, size = 256) => {
        const rand = TexGen.rng(seed), leaf = TREE_GREENS[theme] || TREE_GREENS.summer, base = [leaf[0] * .84, leaf[1] * .96, leaf[2] * .9];
        return paintCanopy(size, base, rand, 520, (ctx, cx, cy, shade, r) => {
            const len = size * (.06 + r() * .05), dir = (r() < .5 ? -1 : 1), droop = .3 + r() * .4, lift = r() * .35;
            ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, size / 240);
            for (let k = 0; k < 16; k++) {
                const s = k / 15, x = cx + dir * s * len, y = cy + droop * s * s * len;      // along the twig, drooping
                for (const side of [-1, 1]) {
                    const t = Math.max(0, Math.min(1, (side < 0 ? .78 : .34) + lift - s * .3 + (r() - .5) * .28)), n = size * (.014 + r() * .007) * (1 - s * .4);
                    ctx.strokeStyle = shade(t, 1);
                    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dir * n * .55, y + side * n * .8 + n * .35); ctx.stroke();
                }
            }
        }, 0.58);
    };
    // Bark (b1347): deep furrows running up the trunk between raised plates, each plate lit
    // on one edge. The old bark was faint stripes on a flat brown. Tiles both ways.
    TexGen.treeBark = (theme, seed = 44, size = 256) => {
        const rand = TexGen.rng(seed), c = canvas(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
        const base = theme === 'desert' ? [126, 107, 82] : theme === 'winter' ? [112, 101, 88] : [128, 111, 88];   // grey-brown (b1518): as red as it was it looked like leather
        const fine = TexGen.noiseSampler(32, rand), grit = TexGen.noiseSampler(64, rand), patch = TexGen.noiseSampler(6, rand);
        // Each furrow wanders by a noise of its own up the trunk and is wide and narrow by
        // turns; the plates between are broken across here and there.
        const lanes = 10, drift = TexGen.noiseSampler(5, rand), width = TexGen.noiseSampler(9, rand), breaks = TexGen.noiseSampler(12, rand);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const u = x / size, v = y / size;
            let near = 1, lane = 0;
            for (let l = 0; l < lanes; l++) {
                const fx = (l + .5) / lanes + (drift(l / lanes, v) - .5) * .16;
                let d = u - fx; d -= Math.round(d);
                if (Math.abs(d) < Math.abs(near)) { near = d; lane = l; }
            }
            const w = .02 + .045 * width(lane / lanes, v);
            const furrow = Math.max(0, 1 - Math.abs(near) / w);
            const crack = Math.max(0, (breaks(u, v) - .58) * 4) * Math.max(0, 1 - furrow * 2);
            const plate = 1 - furrow, lit = near > 0 ? 1 : -.4;
            const tone = plate * (5 * lit * Math.min(1, Math.abs(near) / (w * 2.5)) + (fine(u * 2 % 1, v) - .5) * 30 + (grit(u, v) - .5) * 16 + (patch(u, v) - .5) * 18)
                - Math.pow(furrow, .8) * (22 + 34 * width(v, lane / lanes)) - crack * 52;
            const i = (y * size + x) * 4;
            for (let ch = 0; ch < 3; ch++) img.data[i + ch] = clamp255(base[ch] + tone);
            img.data[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        return c;
    };

    // A palm's trunk (b1349, asp67: "palm trees have no bark"): no furrows, but rows of the
    // stubs of old fronds, each a shield wider at its top, lit above and in shade below,
    // offset row by row, with fibre between. Tiles both ways (round the trunk and up it).
    TexGen.palmBark = (theme, seed = 46, size = 128) => {
        const rand = TexGen.rng(seed), c = canvas(size), ctx = c.getContext('2d');
        const base = theme === 'desert' ? [122, 102, 74] : [108, 92, 70], rows = 7, cols = 5, rh = size / rows, cw = size / cols;
        ctx.fillStyle = tone(base, .2, 0); ctx.fillRect(0, 0, size, size);
        ctx.lineCap = 'round';
        for (let k = 0; k < 220; k++) {
            const x = rand() * size, y = rand() * size;
            ctx.strokeStyle = tone(base, .15 + rand() * .3, 0); ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - .5) * 6, y + 3 + rand() * 6); ctx.stroke();
        }
        for (let r = -1; r <= rows; r++) for (let q = -1; q <= cols; q++) {
            const cx = (q + (r % 2 ? .5 : 0)) * cw + (rand() - .5) * cw * .12, top = r * rh, w = cw * (.5 + rand() * .08), h = rh * 1.05;
            const t = .45 + (rand() - .5) * .3;
            for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
                const x = cx + ox, y = top + oy;
                if (x < -cw || x > size + cw || y < -rh * 1.5 || y > size + rh) continue;
                const g = ctx.createLinearGradient(0, y, 0, y + h);
                g.addColorStop(0, tone(base, t + .35, 0)); g.addColorStop(.55, tone(base, t, 0)); g.addColorStop(1, tone(base, t - .25, 0));
                ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * .9, y + h * .55, x, y + h); ctx.quadraticCurveTo(x + w * .9, y + h * .55, x + w, y); ctx.closePath(); ctx.fill();
                ctx.strokeStyle = tone(base, t - .32, 0); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + w, y); ctx.stroke();
            }
        }
        return c;
    };

    // The leaf-card atlases (b1348, EngineMesh.LEAF_CELLS): four cells of a 512 square with
    // a gutter round each, so that a cell's mipmaps do not take in its neighbour's. Lit
    // spray | the same spray in shade / solid fill | one more. What is not leaf is clear:
    // the shader cuts it out.
    const CELLS = { lit: [.02, .02, .48, .48], shade: [.52, .02, .98, .48], fill: [.02, .52, .48, .98], extra: [.52, .52, .98, .98] };
    const inCell = (ctx, size, cell, draw) => {
        const x = cell[0] * size, y = cell[1] * size, w = (cell[2] - cell[0]) * size, h = (cell[3] - cell[1]) * size;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); draw(x, y, w, h); ctx.restore();
    };
    const tone = (base, t, cool) => 'rgb(' + base.map((b, k) => clamp255(b * (.42 + 1.05 * t) + t * [10, 11, -6][k] - cool * [6, 2, -8][k])).join(',') + ')';
    // A leaf, its stalk at (0,0) and pointing along +x: a pointed oval with a midrib.
    const leaf = (ctx, L, W, fill, rib) => {
        ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(L * .45, -W, L, 0); ctx.quadraticCurveTo(L * .45, W, 0, 0); ctx.fill();
        ctx.strokeStyle = rib; ctx.lineWidth = Math.max(.6, W * .14); ctx.beginPath(); ctx.moveTo(L * .08, 0); ctx.lineTo(L * .82, 0); ctx.stroke();
    };
    // A broadleaf's spray: some two hundred leaves every way in its middle and outward at its edge, those
    // high in the picture lit and those low in their own shade, drawn bottom first so the
    // lit ones lie over. Its outline is ragged; its middle dense, so it holds at a distance.
    const broadleafSpray = (ctx, x0, y0, S, base, rand, dark) => {
        const cx = x0 + S / 2, cy = y0 + S / 2, R = S * .47, leaves = [];
        ctx.lineCap = 'round';
        // A twig or two across it, not from its middle: a star of twigs made every card a rosette.
        for (let k = 0; k < 2; k++) {
            const a = rand() * 6.283, o = (rand() - .5) * R * .6;
            ctx.strokeStyle = tone([70, 54, 38], .5 - dark * .3, 0); ctx.lineWidth = S * .01;
            ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * R * .55 - Math.sin(a) * o, cy - Math.sin(a) * R * .55 + Math.cos(a) * o);
            ctx.lineTo(cx + Math.cos(a) * R * .5 - Math.sin(a) * o, cy + Math.sin(a) * R * .5 + Math.cos(a) * o); ctx.stroke();
        }
        for (let k = 0; k < 210; k++) {
            const a = rand() * 6.283, d = R * (.04 + .7 * Math.pow(rand(), .65)), L = S * (.08 + rand() * .045);
            leaves.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, dir: (d < R * .45 ? rand() * 6.283 : a + (rand() - .5) * 2.2), L, W: L * (.46 + rand() * .14), n: rand() });
        }
        leaves.sort((p, q) => q.y - p.y);
        for (const l of leaves) {
            const t = Math.max(0, Math.min(1, .62 - (l.y - cy) / R * .42 + (l.n - .5) * .4)) * (1 - dark * .45);
            ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.dir);
            leaf(ctx, l.L, l.W, tone(base, t, dark), tone(base, t * .55, dark));
            ctx.restore();
        }
    };
    // A conifer's spray, along +x from its foot to its tip: side shoots down both edges,
    // shorter toward the tip, thick with short needles, the young growth at the shoots' ends
    // lighter. No snow (b1351): painted on the sprays it lay on every one, seen or buried; it
    // lies in caps on the firs' skirts now (EngineMesh.firSnow).
    const needleSpray = (ctx, x0, y0, S, base, rand, dark) => {
        const cy = y0 + S / 2, len = S * .93, foot = x0 + S * .03;
        ctx.lineCap = 'round';
        const needles = (ax, ay, bx, by, n, reach) => {
            const a = Math.atan2(by - ay, bx - ax);
            for (let k = 0; k < n; k++) {
                const s = (k + rand()) / n, x = ax + (bx - ax) * s, y = ay + (by - ay) * s;
                for (const side of [-1, 1]) {
                    const t = Math.max(0, Math.min(1, .34 + (rand() - .5) * .4 + s * s * .5)) * (1 - dark * .5);
                    const na = a + side * (.7 + rand() * .35), r = reach * (.8 + rand() * .45) * (1 - s * .25);
                    ctx.strokeStyle = tone(base, t, dark); ctx.lineWidth = Math.max(1, S * .011);
                    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * r, y + Math.sin(na) * r); ctx.stroke();
                }
            }
        };
        const shoots = [];
        for (let k = 0; k < 12; k++) {
            const s = (k + .5) / 12, x = foot + s * len * .9, y = cy + Math.sin(s * 3) * S * .01, reach = S * (.5 - s * .32) * (.85 + rand() * .3);
            for (const side of [-1, 1]) {
                const a = side * (.72 + rand() * .2);
                shoots.push([x, y, x + Math.cos(a) * reach, y + Math.sin(a) * reach]);
            }
        }
        ctx.strokeStyle = tone([60, 46, 34], .4, 0);
        ctx.lineWidth = S * .016; ctx.beginPath(); ctx.moveTo(foot, cy); ctx.lineTo(foot + len, cy); ctx.stroke();
        for (const [ax, ay, bx, by] of shoots) { ctx.lineWidth = S * .008; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
        for (const [ax, ay, bx, by] of shoots) needles(ax, ay, bx, by, 20, S * .065);
        needles(foot, cy, foot + len, cy, 46, S * .07);
    };
    // A palm's frond along +x (b1349): the midrib down the middle, and on each side long
    // narrow leaflets reaching to the edge, angled toward the tip, gaps between them (a closed
    // row of them read as one smooth blade); those near the foot and the tip shorter. b1350
    // (asp67: "the leafs could use a touchup"; from above the star of fronds with pale ribs
    // read as a hemp leaf): more and darker leaflets, the midrib green, not straw. H: the
    // strip's height (the cell holds a green frond over an old, yellowing one).
    const palmFrond = (ctx, x0, y0, S, H, base, rand, old) => {
        const cy = y0 + H / 2, foot = x0 + S * .01, len = S * .97;
        for (let k = 0; k < 28; k++) {
            const s = (k + .5) / 28, x = foot + s * len * .95, reach = H * .48 * Math.min(1, .35 + s * 2.2) * (1 - Math.pow(s, 4) * .7);
            for (const side of [-1, 1]) {
                const t = Math.max(0, Math.min(1, .42 + (rand() - .5) * .3 - (side > 0 ? .1 : 0))), ang = .9 + rand() * .14;
                const fill = old && rand() < .4 ? tone(base.map((v, q) => v * [1.25, .95, .7][q]), t * .8, 0) : tone(base, t, 0);
                ctx.save(); ctx.translate(x, cy); ctx.rotate(side * ang);
                leaf(ctx, reach / Math.sin(ang) * (.88 + rand() * .18), S * .024, fill, tone(base, t * .5, 0)); ctx.restore();
            }
        }
        ctx.strokeStyle = tone(base, .22, 0); ctx.lineWidth = Math.max(1, H * .03);
        ctx.beginPath(); ctx.moveTo(foot, cy); ctx.lineTo(foot + len, cy); ctx.stroke();
    };
    // The solid fill of a cell: the old canopy painting, darker (it is the inside of a crown).
    const fillCell = (ctx, size, painting) => inCell(ctx, size, CELLS.fill, (x, y, w, h) => {
        ctx.drawImage(painting, x, y, w, h); ctx.fillStyle = 'rgba(8,18,6,0.5)'; ctx.fillRect(x, y, w, h);
    });
    TexGen.leafAtlas = (theme, seed = 55, size = 512) => {
        const rand = TexGen.rng(seed), c = canvas(size), ctx = c.getContext('2d'), base = (TREE_GREENS[theme] || TREE_GREENS.summer).map(v => v * 1.08);
        inCell(ctx, size, CELLS.lit, (x, y, w) => broadleafSpray(ctx, x, y, w, base, TexGen.rng(seed + 1), 0));
        inCell(ctx, size, CELLS.shade, (x, y, w) => broadleafSpray(ctx, x, y, w, base, TexGen.rng(seed + 2), 1));
        // The palm's fronds: green above, an old one yellowing below (EngineMesh.palmFrond's old).
        const palm = base.map((v, k) => v * [.6, .72, .5][k]), old = palm.map((v, k) => v * [1.7, 1.2, .75][k]);
        inCell(ctx, size, CELLS.extra, (x, y, w, h) => { palmFrond(ctx, x, y, w, h / 2, palm, TexGen.rng(seed + 3), false); palmFrond(ctx, x, y + h / 2, w, h / 2, old, TexGen.rng(seed + 4), true); });
        fillCell(ctx, size, TexGen.leafCanopy(theme, seed, 256));
        return c;
    };
    // A bough's end: twigs from the middle outward and leaves along both sides of each, so that
    // no leaf hangs in the air. Leaves large and of many tones: at the size a tree has on the map
    // small ones melt into one flat disc.
    const boughSpray = (ctx, x0, y0, S, base, rand, dark) => {
        const cx = x0 + S / 2, cy = y0 + S / 2, R = S * .485, leaves = [], N = 9;
        const put = (x, y, dir, L) => leaves.push({ x, y, dir, L, W: L * (.36 + rand() * .1), n: rand() });
        ctx.lineCap = 'round'; ctx.strokeStyle = tone([74, 66, 40], .4 - dark * .2, 0);
        for (let k = 0; k < N; k++) {
            const a = (k + rand() * .7) / N * 6.283, reach = R * (.68 + rand() * .16), bend = (rand() - .5) * .5;
            const at = s => [cx + Math.cos(a + bend * s) * reach * s, cy + Math.sin(a + bend * s) * reach * s];
            ctx.lineWidth = S * .012; ctx.beginPath(); ctx.moveTo(cx, cy);
            for (let s = .25; s <= 1; s += .25) ctx.lineTo(...at(s));
            ctx.stroke();
            for (let j = 0; j < 5; j++) for (const hand of [-1, 1]) put(...at(.22 + j * .17), a + bend + hand * (.75 + rand() * .4), S * (.135 + rand() * .05) * (1 - j * .06));
            put(...at(.97), a + bend, S * (.14 + rand() * .03));
        }
        for (let k = 0; k < 12; k++) put(cx + (rand() - .5) * R * .5, cy + (rand() - .5) * R * .5, rand() * 6.283, S * (.14 + rand() * .05));
        leaves.sort((p, q) => (q.y - p.y) + (q.n - p.n) * S * .4);
        for (const l of leaves) {
            const t = Math.max(0, Math.min(1, .56 - (l.y - cy) / R * .3 + (l.n - .5) * .8)) * (1 - dark * .45);
            ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.dir);
            leaf(ctx, l.L, l.W, tone(base, t, dark), tone(base, t * .6, dark));
            ctx.restore();
        }
    };
    TexGen.boughAtlas = (theme, seed = 59, size = 1024) => {
        const c = canvas(size), ctx = c.getContext('2d'), base = (TREE_GREENS[theme] || TREE_GREENS.summer).map(v => v * 1.08);
        inCell(ctx, size, CELLS.lit, (x, y, w) => boughSpray(ctx, x, y, w, base, TexGen.rng(seed + 1), 0));
        inCell(ctx, size, CELLS.shade, (x, y, w) => boughSpray(ctx, x, y, w, base.map(v => v * .8), TexGen.rng(seed + 2), 1));
        fillCell(ctx, size, TexGen.leafCanopy(theme, seed, 256));
        return c;
    };
    TexGen.needleAtlas = (theme, seed = 57, size = 1024) => {
        const leafGreen = TREE_GREENS[theme] || TREE_GREENS.summer, base = [leafGreen[0] * .5, leafGreen[1] * .68, leafGreen[2] * .52];   // a fir is near black-green (b1349)
        const c = canvas(size), ctx = c.getContext('2d');
        inCell(ctx, size, CELLS.lit, (x, y, w) => needleSpray(ctx, x, y, w, base, TexGen.rng(seed + 1), 0));
        inCell(ctx, size, CELLS.shade, (x, y, w) => needleSpray(ctx, x, y, w, base, TexGen.rng(seed + 2), 1));
        // A fir's skirt (b1351): needles laid down its slope, three tiles of them squeezed into
        // the cell's height (the slope is about three times as long as a branch tip is wide),
        // dark down to about where the hem of the tier above falls on it (so tier stands off
        // from tier), lighter toward its own hem. No snow: it lies in caps.
        const skirt = TexGen.needleCanopy(theme, seed + 5, 256);
        inCell(ctx, size, CELLS.extra, (x, y, w, h) => {
            for (let k = 0; k < 3; k++) ctx.drawImage(skirt, x, y + k * h / 3, w, h / 3 + 1);
            const g = ctx.createLinearGradient(0, y, 0, y + h);
            g.addColorStop(0, 'rgba(4,10,6,0.88)'); g.addColorStop(.42, 'rgba(4,10,6,0.8)'); g.addColorStop(.6, 'rgba(6,14,8,0.4)'); g.addColorStop(1, 'rgba(6,14,8,0.12)');
            ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
        });
        fillCell(ctx, size, TexGen.needleCanopy(theme, seed, 256));
        return c;
    };

    // A berry bush's leaves (b1335): small glossy leaves, each lit on one side and with a
    // pale midrib, packed over a dark ground of the gaps between them. The bush was one
    // sphere with a faint noise and matte dots for fruit, which read as a washed-out blob
    // (asp67). The berries are of their own now (TexGen.berry), so none are painted here.
    TexGen.berryLeaves = (theme, seed=66, size=128) => {
        const rand=TexGen.rng(seed), c=canvas(size), ctx=c.getContext('2d');
        // The greens of the trees and the meadow (b1335, asp67): summer from the oak's leaves
        // to the meadow's grass, winter and desert as their trees' tinted foliage.
        // Lighter again (b1342, asp67: "still too dark green"): about the meadow's own.
        const pal=theme==='winter'?{gap:'#2c4038',dark:[60,88,74],light:[104,136,116]}
            :theme==='desert'?{gap:'#3e4224',dark:[94,98,56],light:[144,150,88]}
            :{gap:'#3a5230',dark:[86,114,60],light:[140,168,92]};
        ctx.fillStyle=pal.gap; ctx.fillRect(0,0,size,size);
        const rgb=t=>'rgb('+pal.dark.map((d,k)=>Math.round(d+(pal.light[k]-d)*t)).join(',')+')';
        for(let i=0;i<240;i++) {
            const x=rand()*size,y=rand()*size,len=size*(.045+rand()*.035),wid=len*(.40+rand()*.14),a=rand()*Math.PI*2,t=rand();
            for(const ox of [-size,0,size]) for(const oy of [-size,0,size]) {
                if(x+ox+len<0 || x+ox-len>size || y+oy+len<0 || y+oy-len>size) continue;
                ctx.save(); ctx.translate(x+ox,y+oy); ctx.rotate(a);
                const g=ctx.createLinearGradient(0,-wid,0,wid);
                g.addColorStop(0,rgb(t)); g.addColorStop(1,rgb(Math.max(0,t-.4)));
                ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(0,0,len,wid,0,0,Math.PI*2); ctx.fill();
                ctx.strokeStyle='rgba('+pal.light.join(',')+',.45)'; ctx.lineWidth=Math.max(.6,size/256);
                ctx.beginPath(); ctx.moveTo(-len*.8,0); ctx.lineTo(len*.8,0); ctx.stroke();
                ctx.restore();
            }
        }
        return c;
    };

    // A berry: deep red, brighter where the light falls on it, with a glint.
    TexGen.berry = (size=32) => {
        const c=canvas(size), ctx=c.getContext('2d'), g=ctx.createLinearGradient(0,0,0,size);
        g.addColorStop(0,'#e8384a'); g.addColorStop(.5,'#b8142c'); g.addColorStop(1,'#62081a');
        ctx.fillStyle=g; ctx.fillRect(0,0,size,size);
        ctx.fillStyle='rgba(255,190,196,.75)';
        ctx.beginPath(); ctx.ellipse(size*.3,size*.3,size*.09,size*.06,0,0,Math.PI*2); ctx.fill();
        return c;
    };

    // A stone or gold node's rock (b1335). Gold: dark rock with gold running through it in
    // veins, edged with milky quartz as gold is found, and not in patches over the stone
    // (asp67: "make the gold appear in the texture as a vein"). Stone: pale rock, mottled,
    // with dark fissures where gold has its veins. A vein is where a warped noise crosses its
    // middle: two families of them, broken into flecks. The shore's rocks keep worldStone.
    TexGen.nodeRock = (theme, seed=88, gold=true, size=256) => {
        const rand=TexGen.rng(seed), broad=TexGen.noiseSampler(5,rand), medium=TexGen.noiseSampler(13,rand), fine=TexGen.noiseSampler(42,rand);
        const warp=TexGen.noiseSampler(4,rand), veinA=TexGen.noiseSampler(3,rand), veinB=TexGen.noiseSampler(5,rand), fleck=TexGen.noiseSampler(48,rand);
        const host=gold?(theme==='winter'?[120,121,124]:theme==='desert'?[134,116,96]:[116,110,100])
            :(theme==='winter'?[128,131,136]:theme==='desert'?[180,162,132]:[159,159,157]);
        const quartz=[218,190,126], metal=[255,217,72], deep=[225,141,16];
        const c=canvas(size),ctx=c.getContext('2d'),img=ctx.createImageData(size,size);
        const ridge=n=>1-Math.abs(n*2-1);
        for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
            const u=x/size,v=y/size,b=broad(u,v),m=medium(u,v),f=fine(u,v);
            // Broken mineral seams with a fine, irregular edge over the broad fault.
            const w=warp(u,v)-.5, wu=u+w*.24+(m-.5)*.084, wv=v+(warp(v,u)-.5)*.22+(f-.5)*.029;
            const ra=ridge(veinA(wu,wv)), rb=ridge(veinB(wu,wv));
            const q=Math.max(smooth(.88,.94,ra),smooth(.92,.97,rb)*.7);
            const au=Math.max(smooth(.902,.954,ra),smooth(.946,.98,rb)*.94)*(.58+.42*smooth(.25,.58,fleck(u,v)));
            const layer=Math.sin((v*6+u+warp(u,v)*.42)*Math.PI*2);
            const tone=(b-.5)*42+(m-.5)*22+(f-.5)*12+layer*7, i=(y*size+x)*4;
            if(!gold) {
                // Let the finer cracks taper away between patches of exposed rock.
                const crack=Math.max(smooth(.955,.988,ra),smooth(.97,.994,rb)*.7)
                    *(.45+.55*fleck(u,v))*smooth(.15,.55,m);
                for(let ch=0;ch<3;ch++) img.data[i+ch]=clamp255((host[ch]+tone)*(1-crack*.37));
                img.data[i+3]=255; continue;
            }
            for(let ch=0;ch<3;ch++) {
                let col=host[ch]*.85+tone;
                col+=(quartz[ch]+tone*.4-col)*q*.85;
                col+=(metal[ch]+(deep[ch]-metal[ch])*f-col)*au;
                img.data[i+ch]=clamp255(col);
            }
            img.data[i+3]=255;
        }
        ctx.putImageData(img,0,0);
        return c;
    };

    // Shared field: vegetation placement reads precisely the same moisture patches
    // as the ground painter, including its random-stream ordering and domain warp.
    TexGen.terrainFields = seed => {
        const rand=TexGen.rng(seed || 7);
        const nCoast=TexGen.coastNoise(rand); // MUST remain first: foam/walkability share this stream.
        // Cell counts per 1000 world units, so a larger island keeps the same patch size.
        const k=TexGen.TERRAIN_WORLD/1000, cells=n=>Math.round(n*k);
        const broad=TexGen.noiseSampler(cells(7),rand), patch=TexGen.noiseSampler(cells(23),rand);
        const broken=TexGen.noiseSampler(cells(67),rand), grain=TexGen.noiseSampler(cells(191),rand);
        return { nCoast, broad, patch, broken, grain };
    };
    // How much of the land is meadow: the moisture field mapped onto cover, 0 bare soil
    // to 1 full grass. The painted ground and the grass tufts read the one mapping, or
    // the tufts would stand on bare earth. A summer island is mostly meadow (b1325): it
    // ran from .30 to .58 and left half the land bare tan soil, which read as sand
    // beside the beach. Halfway back since b1327, with the grass colour.
    TexGen.COVER = { summer: [.26, .54], other: [.24, .66] };
    TexGen.coverOf = (theme, field) => {
        const [lo, hi] = TexGen.COVER[theme] || TexGen.COVER.other;
        return smooth(lo, hi, field);
    };
    TexGen.grassCoverSampler = (theme, seed, worldSize = 1000) => {
        const { broad, patch, broken } = TexGen.terrainFields(seed);
        return (x,z) => {
            const u=x/worldSize+.5,v=z/worldSize+.5,macro=broad(u,v);
            const p=patch(u+(macro-.5)*.07,v+(macro-.5)*.045);
            const field=macro*.50+p*.36+broken(u,v)*.14;
            const cover=TexGen.coverOf(theme,field);
            return smooth(.45,.9,cover);
        };
    };
    // How much of a point is beach, 0 meadow to 1 sand: h is its distance beyond the land's line
    // (inland below zero), the rest the land's own fields there. Tongues of sand and spits of green
    // reach into each other (build 1520; it was one even blur). The painted ground and the grass
    // on it read this one mapping, so tufts thin out where the ground turns to sand.
    TexGen.beachOf = (h, p, m, f) => smooth(-31, -17, h + (p-.5)*8 + (m-.5)*15 + (f-.5)*9);
    TexGen.beachSampler = (seed, worldSize = 1000, landHalf = 400) => {
        const { nCoast, broad, patch, broken, grain } = TexGen.terrainFields(seed);
        return (x,z) => {
            const far=Math.max(Math.abs(x),Math.abs(z))-landHalf;
            if(far < -80) return 0;       // no wobble reaches this far in
            // 2: where the waves reach, and beyond.
            const u=x/worldSize+.5,v=z/worldSize+.5,macro=broad(u,v);
            const h=far+(nCoast(u,v)-.5)*TexGen.COAST_WOBBLE;
            return h > -9 ? 2 : TexGen.beachOf(h,
                patch(u+(macro-.5)*.07,v+(macro-.5)*.045), broken(u,v), grain(u,v));
        };
    };
    TexGen.terrain = (theme, seed, size = 2048, worldSize = 1000, landHalf = 400) => {
        const P=TexGen.TERRAIN_PALETTES[theme] || TexGen.TERRAIN_PALETTES.summer;
        const { nCoast, broad, patch, broken, grain } = TexGen.terrainFields(seed);
        const seaGrain=TexGen.openWaterGrain();
        const c=canvas(size),ctx=c.getContext('2d'),img=ctx.createImageData(size,size),d=img.data;
        for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
            const u=x/size,v=y/size,wx=(u-.5)*worldSize,wz=(v-.5)*worldSize;
            const dist=Math.max(Math.abs(wx),Math.abs(wz))+(nCoast(u,v)-.5)*TexGen.COAST_WOBBLE;
            const h=dist-landHalf;
            let r,g,b,cover=0;
            const sea=seaGrain(wx/TexGen.OPEN_WATER_TILE,wz/TexGen.OPEN_WATER_TILE);
            if(h>=42) {
                r=P.waterDeep[0]+sea;g=P.waterDeep[1]+sea;b=P.waterDeep[2]+sea*.9;
            } else {
                // Domain-warped patches avoid the large square noise grid. Fine
                // breakup follows the same cover field rather than random dots.
                const macro=broad(u,v);
                const p=patch(u+(macro-.5)*.07,v+(macro-.5)*.045);
                const m=broken(u,v),f=grain(u,v);
                const field=macro*.50+p*.36+m*.14;
                cover=TexGen.coverOf(theme,field);
                const lush=smooth(.28,.74,p*.6+macro*.4);
                let variation=(m-.5)*5+(f-.5)*3;
                if(theme==='desert' || theme==='winter') {
                    const wind=Math.sin((u*27+v*11+(macro-.5)*3+p*.4)*Math.PI*2); // math-exempt: paints a texture
                    variation+=wind*(theme==='desert'?3.5:2);
                }
                const beach=TexGen.beachOf(h,p,m,f);
                const wet=smooth(-9,3,h),shallow=smooth(3,13,h),deep=smooth(13,42,h);
                const kSea=smooth(10,42,h);
                const color=[0,0,0];
                for(let ch=0;ch<3;ch++) {
                    const plant=P.grassDark[ch]+(P.grass[ch]-P.grassDark[ch])*lush;
                    let value=P.soil[ch]+(plant-P.soil[ch])*cover;
                    value+=(P.sand[ch]-value)*beach;
                    value+=(P.wetSand[ch]-value)*wet;
                    value+=(P.water[ch]-value)*shallow;
                    value+=(P.waterDeep[ch]-value)*deep;
                    color[ch]=value+variation*(1-kSea)+sea*kSea*(ch===2?.9:1);
                }
                [r,g,b]=color;
            }
            const i=(y*size+x)*4;
            d[i]=clamp255(r);d[i+1]=clamp255(g);d[i+2]=clamp255(b);
            d[i+3]=255;
        }
        ctx.putImageData(img,0,0);
        return c;
    };

    window.TexGen = TexGen;
})();
