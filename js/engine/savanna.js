// Savanna: four or five large areas of tall straw on the desert map (build 1573). They say
// which trees stand where, too: acacias in them, palms and thorns on the sand (_treeSpecies).
// Looks only. No rule knows of it: nobody hides in it, nobody walks slower, no model is told.
//
// One field a map, 0 bare sand to 1 full savanna, worked out once on a grid when the land is
// laid. The ground is painted from it (paint) and the blades are sown from it (grass.js), so
// the two cannot come apart: where no blade is drawn, from far up and on Low, the gold ground
// stands for them.
(function () {
    const Savanna = {};
    // areas: so many a map of 800, at least and at most; more on a larger one, by its side.
    // cover: how much of the land inside the beaches lies in them, the same on every map.
    // ragged: how far its bays and tongues reach, against its radius. soft: how wide the edge is.
    // lane: how wide the sand between two areas stays.
    // town: a Town Center's start keeps its sand, this far out, and full savanna from there on.
    // share: how much of each of a tile's three layers of places grows a tall tuft.
    // height: against the usual meadow (its tallest tufts are 0.58); the ears stand higher.
    // The share and the ground's straw colours are asp67's own setting (30 December 2026).
    Savanna.LOOK = { areas: [4, 5], cover: .35, ragged: 1, soft: .05, lane: .22, town: [30, 46], share: [.98, .476, .14], height: 1.6 };
    // The ground under it: old straw from deep to pale, low places still a little green, and
    // the reddish earth between. A tuft takes its colour from the ground it stands on, so this
    // is the straw's colour too.
    Savanna.GROUND = { deep: [193, 167, 109], pale: [226, 202, 140], green: [160, 148, 84], earth: [184, 142, 94] };
    // Straw is marked in the picture's alpha, this much below opaque where it is thickest: dark
    // straw is the colour of bare earth, and the shader would lay the desert's gravel on it.
    Savanna.MARK = 63;
    // A tall tuft says so in its size: this much is added to it (the shader takes it off again).
    Savanna.TALL = 4;
    const CELL = 4;                  // world units between two points of the grid
    const smooth = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

    // The large areas of one map: where each lies, its radius, how far and which way it is drawn
    // out. By the map's seed and where its Town Centers start, so the same map has the same ones.
    Savanna.areas = ({ size = 800, seed = '', spawns = [], look = Savanna.LOOK }) => {
        const rnd = TexGen.rng(WarRng.hashSeed(seed + '|savanna')), out = [], [least, most] = look.areas;
        const n = Math.round((least + Math.floor(rnd() * (most - least + 1))) * size / 800), edge = size / 2 - 10;
        const weight = Array.from({ length: n }, () => .7 + .6 * rnd()).sort((a, b) => b - a), all = weight.reduce((a, b) => a + b, 0);
        for (const w of weight) {
            const r = Math.sqrt(look.cover * size * size * w / all / Math.PI), stretch = 1.1 + .9 * rnd(), turn = rnd() * Math.PI;
            // The roomiest of a few throws: away from the others, from the towns and from the sea.
            let best = null;
            for (let k = 0; k < 40; k++) {
                const x = (rnd() * 2 - 1) * (edge - .5 * r), z = (rnd() * 2 - 1) * (edge - .5 * r);
                let room = Math.min(edge - Math.abs(x), edge - Math.abs(z)) - .85 * r;
                for (const o of out) room = Math.min(room, Math.hypot(x - o.x, z - o.z) - 1.1 * (r + o.r));
                for (const s of spawns) room = Math.min(room, Math.hypot(x - s.x, z - s.z) - .8 * r);
                if (!best || room > best.room) best = { x, z, room };
            }
            out.push({ x: best.x, z: best.z, r, stretch, turn });
        }
        return out;
    };

    // The field as a function of the place. beach: how much of a place is sand of the shore.
    Savanna.field = ({ world, size = world * .8, seed = '', spawns = [], beach = null, look = Savanna.LOOK }) => {
        const n = Math.ceil(world / CELL) + 1, half = world / 2, grid = new Float32Array(n * n), open = new Float32Array(n * n);
        const noise = TexGen.noiseSampler(128, TexGen.rng(4242)), areas = Savanna.areas({ size, seed, spawns, look });
        const lie = areas.map(a => ({ ...a, c: Math.cos(a.turn), s: Math.sin(a.turn), w: Math.sqrt(a.stretch) }));
        const rnd = TexGen.rng(WarRng.hashSeed(seed + '|savanna|edge')), ox = rnd(), oz = rnd(), depths = new Float64Array(4096); let land = 0;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const x = i * CELL - half, z = j * CELL - half, at = j * n + i, shore = beach ? beach(x, z) : 0;
            if (Math.abs(x) > size / 2 || Math.abs(z) > size / 2 || shore >= 1) { grid[at] = -9; continue; }
            // Bays and tongues some seventy units across, and smaller ones along them; the sand
            // between two areas winds with them.
            const wide = noise(x / 9200 + ox, z / 9200 + oz), small = noise(x / 3900 + oz, z / 3900 + ox), bay = .68 * wide + .32 * small - .5;
            const px = x + 90 * (small - .5), pz = z + 90 * (wide - .5);
            // How deep in an area this is, 1 its middle and 0 its rim; sand stays between two of them.
            let first = -9, second = -9;
            for (const a of lie) {
                const dx = px - a.x, dz = pz - a.z, d = 1 - Math.hypot((dx * a.c + dz * a.s) / a.w, (dz * a.c - dx * a.s) * a.w) / a.r;
                if (d > first) { second = first; first = d; } else if (d > second) second = d;
            }
            const edge = .62 * noise(x / 2300 + .31, z / 2300 + .17) + .38 * noise(x / 800 + .67, z / 800 + .43) - .5;
            grid[at] = first + look.ragged * (1.5 * bay + .4 * edge) - .9 * (1 - smooth(0, look.lane, first - second));
            let free = 1 - Math.min(1, shore * 1.6);
            for (const s of spawns) free *= smooth(look.town[0], look.town[1], Math.hypot(x - s.x, z - s.z) + 24 * edge);
            open[at] = free; land++;
            depths[Math.max(0, Math.min(4095, Math.round((grid[at] + 6) * 512)))] += free;
        }
        // The rim is drawn where the areas together have their share of the land.
        let rim = 4096, sum = 0;
        while (rim > 0 && sum < look.cover * land) sum += depths[--rim];
        rim = rim / 512 - 6;
        for (let at = 0; at < grid.length; at++) grid[at] = smooth(rim - look.soft, rim + look.soft, grid[at]) * open[at];
        // whole: the area alone, without the clumps of its edge and its bare spots.
        const at = (x, z, whole = false) => {
            const u = Math.max(0, Math.min(n - 1.001, (x + half) / CELL)), v = Math.max(0, Math.min(n - 1.001, (z + half) / CELL));
            const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, o = j * n + i;
            const k = (grid[o] * (1 - fx) + grid[o + 1] * fx) * (1 - fz) + (grid[o + n] * (1 - fx) + grid[o + n + 1] * fx) * fz;
            if (k <= 0 || whole) return k;
            // Its edge gives out clump by clump, and inside there is a bare spot now and then.
            const clump = .55 * noise((.87 * x + .5 * z) / 760, (.87 * z - .5 * x) / 480) + .45 * noise(x / 270, z / 270);
            const gap = smooth(.74, .90, noise(x / 1150 + .5, z / 1150 + .9));
            return smooth(clump - .20, clump + .12, k * 1.12 - .06) * (1 - .85 * gap);
        };
        at.grid = grid; at.n = n; at.world = world; at.areas = areas;
        return at;
    };

    // The land's picture with the savanna in it: a new canvas, the bare one stays as it is.
    Savanna.paint = (bare, field, ground = Savanna.GROUND) => {
        const size = bare.width, c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d'), img = bare.getContext('2d').getImageData(0, 0, size, size), d = img.data;
        const noise = TexGen.noiseSampler(128, TexGen.rng(2121)), step = field.world / size, half = field.world / 2;
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const wx = (x + .5) * step - half, wz = (y + .5) * step - half, k = field(wx, wz);
            if (k <= .004) continue;
            // Broad pale and deep fields, clumps a few steps across in them, drawn out along the wind.
            const broad = noise(wx / 5200 + .2, wz / 5200 + .7), clump = noise((.87 * wx + .5 * wz) / 760, (.87 * wz - .5 * wx) / 460), fine = noise(wx / 190, wz / 190);
            const light = smooth(.15, .85, .45 * broad + .33 * clump + .22 * fine);
            const green = .70 * smooth(.60, .84, .7 * noise(wx / 3100 + .4, wz / 3100 + .1) + .3 * clump), soil = .30 * smooth(.62, .92, 1 - clump);
            // Speckled with the clumps' own shade, or from far up it is one smooth stain.
            const shade = 1.04 - .20 * smooth(.46, .82, fine), i = (y * size + x) * 4;
            for (let ch = 0; ch < 3; ch++) {
                let v = ground.deep[ch] + (ground.pale[ch] - ground.deep[ch]) * light;
                v += (ground.green[ch] * (.88 + .24 * light) - v) * green;
                v += (ground.earth[ch] - v) * soil;
                d[i + ch] = Math.max(0, Math.min(255, Math.round(d[i + ch] + (v * shade - d[i + ch]) * k)));
            }
            d[i + 3] = 255 - Math.round(Savanna.MARK * k);
        }
        ctx.putImageData(img, 0, 0);
        return c;
    };
    window.EngineSavanna = Savanna;
})();
