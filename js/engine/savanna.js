// Savanna: wide stretches of tall straw on the desert map, round its acacias (build 1573).
// Looks only. No rule knows of it: nobody hides in it, nobody walks slower, no model is told.
//
// One field a map, 0 bare sand to 1 full savanna, worked out once on a grid when the land is
// laid. The ground is painted from it (paint) and the blades are sown from it (grass.js), so
// the two cannot come apart: where no blade is drawn, from far up and on Low, the gold ground
// stands for them.
(function () {
    const Savanna = {};
    // where: the stands' slow field (EngineRenderer.standField) picks the kinds of tree, and
    //   below 0.5 they are acacias. Below this it is savanna too: a little under a quarter of the land.
    // ragged: how far two finer fields push that edge about. soft: how wide it is.
    // town: a Town Center's start keeps its sand, this far out, and full savanna from there on.
    // share: how much of each of a tile's three layers of places grows a tall tuft.
    // height: against the usual meadow (its tallest tufts are 0.58); the ears stand higher.
    Savanna.LOOK = { where: .30, ragged: .34, soft: .08, town: [30, 46], share: [.70, .34, .10], height: 1.6 };
    // The ground under it: old straw from deep to pale, low places still a little green, and
    // the reddish earth between. A tuft takes its colour from the ground it stands on, so this
    // is the straw's colour too.
    Savanna.GROUND = { deep: [178, 148, 86], pale: [222, 195, 128], green: [160, 148, 84], earth: [184, 142, 94] };
    // Straw is marked in the picture's alpha, this much below opaque where it is thickest: dark
    // straw is the colour of bare earth, and the shader would lay the desert's gravel on it.
    Savanna.MARK = 63;
    // A tall tuft says so in its size: this much is added to it (the shader takes it off again).
    Savanna.TALL = 4;
    const CELL = 4;                  // world units between two points of the grid
    const smooth = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

    // The field as a function of the place. beach: how much of a place is sand of the shore.
    Savanna.field = ({ world, spawns = [], beach = null, stand = window.EngineRenderer.standField, look = Savanna.LOOK }) => {
        const n = Math.ceil(world / CELL) + 1, half = world / 2, grid = new Float32Array(n * n);
        const noise = TexGen.noiseSampler(128, TexGen.rng(4242));
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const x = i * CELL - half, z = j * CELL - half, slow = stand(x, z);
            if (slow > Math.min(.54, look.where + look.ragged + look.soft)) continue;      // palms and thorns keep their sand
            const edge = .62 * noise(x / 2300 + .31, z / 2300 + .17) + .38 * noise(x / 800 + .67, z / 800 + .43) - .5;
            let k = 1 - smooth(look.where - look.soft, look.where + look.soft, slow + 2 * look.ragged * edge);
            k *= 1 - smooth(.44, .54, slow);
            if (k <= 0) continue;
            for (const s of spawns) k *= smooth(look.town[0], look.town[1], Math.hypot(x - s.x, z - s.z) + 24 * edge);
            if (k > 0 && beach) k *= 1 - Math.min(1, beach(x, z) * 1.6);
            grid[j * n + i] = k;
        }
        const at = (x, z) => {
            const u = Math.max(0, Math.min(n - 1.001, (x + half) / CELL)), v = Math.max(0, Math.min(n - 1.001, (z + half) / CELL));
            const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, o = j * n + i;
            const k = (grid[o] * (1 - fx) + grid[o + 1] * fx) * (1 - fz) + (grid[o + n] * (1 - fx) + grid[o + n + 1] * fx) * fz;
            if (k <= 0) return 0;
            // Its edge gives out clump by clump, and inside there is a bare spot now and then.
            const clump = .55 * noise((.87 * x + .5 * z) / 760, (.87 * z - .5 * x) / 480) + .45 * noise(x / 270, z / 270);
            const gap = smooth(.74, .90, noise(x / 1150 + .5, z / 1150 + .9));
            return smooth(clump - .20, clump + .12, k * 1.12 - .06) * (1 - .85 * gap);
        };
        at.grid = grid; at.n = n; at.world = world;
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
