// The bushes (build 1572): modelled like a tree's crown, photographed on a small sheet of their
// own, and the berries on them always there themselves.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function load(photos = true) {
    const window = {}; window.window = window; window.location = { search: '' };
    const box = vm.createContext({ window, console, Math, Float32Array, performance });
    vm.runInContext(read('js/simulation/island.js'), box);
    for (const f of ['math3d', 'mesh', 'texgen', 'sky', 'atmosphere', 'treephotos', 'buildings', 'units', 'glcore']) vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/' + f + '.js'), box);
    vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/gamerenderer.js'), box);
    const R = window.EngineRenderer, sheet = kinds => ({ sheet: { kinds, tile: 256 }, barrel: { count: 6 }, slotOf: (k, v) => (v & 1) * 3 + kinds.indexOf(k) });
    const make = (theme, resources) => {
        const r = Object.assign(Object.create(R.prototype), { _theme: theme, WHITE: [1, 1, 1], _resEntries: new WeakMap(), _geo: new Map(), _buf: (kind, args) => ({ kind, args }), terrain: { resources },
            tex: new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) }) });
        if (photos) { r._photos = sheet(R.TREES[theme]); r._bushPhotos = sheet(R.BUSHES); }
        return r;
    };
    return { W: window, R, M: window.EngineMesh, P: window.EngineTreePhotos, make };
}
const box = m => [0, 1, 2].map(k => { const v = Array.from(m.positions).filter((q, i) => i % 3 === k); return [Math.min(...v), Math.max(...v)]; });

test('a bush is loose leaves about one unit wide, with its foot on the ground', () => {
    const { M, R } = load();
    for (const kind of R.BUSHES) for (const v of [0, 3]) {
        const leaves = M.bush(kind, v, 'leaves'), snow = M.bush(kind, v, 'snow'), [x, y, z] = box(leaves), name = kind + ' ' + v;
        assert.equal(M.auditWinding(leaves), 0, name); assert.equal(M.auditWinding(snow), 0, name + ', the snow');
        assert.ok(leaves.indices.length / 3 > 400 && leaves.indices.length / 3 < 1300, name + ': ' + leaves.indices.length / 3 + ' triangles');
        for (const [lo, hi] of [x, z]) assert.ok(lo < -.75 && lo > -1.35 && hi > .75 && hi < 1.35, name + ' reaches ' + lo.toFixed(2) + ' to ' + hi.toFixed(2));
        assert.ok(y[0] < .02 && y[0] > -.3, name + ' stands on the ground: ' + y[0].toFixed(2));
        assert.ok(y[1] > .6 && y[1] < 1.7, name + ' is ' + y[1].toFixed(2) + ' high');
        assert.deepEqual(Array.from(M.bush(kind, v, 'leaves').positions), Array.from(leaves.positions), 'the same bush each time');
        // Not a dome: its outline, looked at from the side in twenty-four directions, goes in and out.
        const reach = new Array(24).fill(0);
        for (let i = 0; i < leaves.positions.length; i += 3) { const a = Math.atan2(leaves.positions[i + 2], leaves.positions[i]); const k = Math.floor((a / 6.2832 + 1) * 24) % 24; reach[k] = Math.max(reach[k], Math.hypot(leaves.positions[i], leaves.positions[i + 2])); }
        const steps = reach.map((r, k) => Math.abs(r - reach[(k + 1) % 24]));
        assert.ok(steps.reduce((a, b) => a + b, 0) > 1, name + ' has an uneven outline');
        // Snow lies on it, none beside it or under it.
        const s = box(snow); assert.ok(s[1][0] > .1 && s[0][0] > x[0] - .15 && s[0][1] < x[1] + .15 && s[1][1] < y[1] + .3, name + ', the snow on it');
    }
    assert.notDeepEqual(Array.from(M.bush('wild', 0, 'leaves').positions), Array.from(M.bush('wild', 3, 'leaves').positions));
});

test('every shoot starts in the leaves: no spray hangs in the air', () => {
    const { M, R } = load();
    for (const kind of R.BUSHES) for (const v of [0, 3]) {
        // A spray is five corners, its middle the fifth; the core comes before them.
        const m = M.bush(kind, v, 'leaves'), p = m.positions, middles = [], ball = M.sphere(1, 7, 4), cores = [2, 3, 4].find(n => m.indices.length - n * ball.indices.length === (p.length / 3 - n * ball.positions.length / 3) / 5 * 12);
        assert.ok(cores, 'a core for each mass, and sprays');
        for (let i = cores * ball.positions.length; i < p.length; i += 15) {
            const at = [p[i + 12], p[i + 13], p[i + 14]];
            middles.push({ at, reach: Math.max(...[0, 3, 6, 9].map(k => Math.hypot(p[i + k] - at[0], p[i + k + 1] - at[1], p[i + k + 2] - at[2]))) });
        }
        for (const a of middles) {
            const gap = Math.min(...middles.filter(b => b !== a).map(b => Math.hypot(...a.at.map((q, k) => q - b.at[k])) - a.reach - b.reach));
            assert.ok(gap < -.05, `${kind} ${v}: a spray ${gap.toFixed(2)} from the next`);
        }
    }
});

test('the hull of the photographs holds the whole bush, and there is a place for each on one sheet', () => {
    const { M, P, W, R, make } = load();
    assert.ok(R.BUSHES.length <= 3, 'a sheet has three columns');
    for (const theme of ['summer', 'winter', 'desert']) for (const kind of R.BUSHES) for (const v of P.VARIANTS) {
        const parts = make(theme, [])._bushParts(kind, v, R.BUSH_LOOK[theme]).map(p => ({ mesh: M[p.kind](...p.args), model: W.M3D.identity(), name: p.texName }));
        assert.equal(parts.some(p => p.name === 'white'), theme === 'winter', 'snow in winter alone');
        const h = P.hull(parts), step = h.rings[1][1] - h.rings[0][1], inner = Math.cos(Math.PI / P.SIDES);
        for (const { mesh } of parts) for (const i of mesh.indices) {
            const [x, y, z] = [0, 1, 2].map(k => mesh.positions[i * 3 + k]), at = Math.min(P.RINGS - 1.001, Math.max(0, (y - h.rings[0][1]) / step)), k = Math.floor(at), f = at - k;
            assert.ok(Math.hypot(x, z) <= (h.rings[k][0] * (1 - f) + h.rings[k + 1][0] * f) * inner + 1e-3, theme + ' ' + kind + ' ' + v);
        }
    }
});

test('a berry bush has eight clusters on its leaves, seen from above, picked one at a time; from afar each is one berry', () => {
    const { M, R, make } = load();
    for (const theme of ['summer', 'winter', 'desert']) for (const i of [0, 1, 6, 7]) {
        const res = { type: 'food', x: 20, z: -30, amount: 400 }, e = make(theme, [res])._resourceEntries(res, i);
        const berries = e.opaque.filter(p => p.texName === 'berry'), leaves = e.opaque.filter(p => p.kind === 'bush');
        assert.equal(berries.length, R.BERRY_CLUSTERS * 5);
        assert.deepEqual(Array.from(leaves, p => p.args[2]), theme === 'winter' ? ['leaves', 'snow'] : ['leaves']);
        assert.ok(leaves.every(p => p.standing) && berries.every(p => !p.standing), 'the leaves are photographed, the berries are not');
        for (let stage = 0; stage <= R.BERRY_CLUSTERS; stage++) assert.equal(berries.filter(p => stage >= p.stages[0] && stage < p.stages[1]).length, (R.BERRY_CLUSTERS - stage) * 5, 'stage ' + stage);
        assert.equal(berries.filter(p => p.far).length, R.BERRY_CLUSTERS); assert.ok(berries.every(p => p.far || p.far === null));
        // On the bush's outside: near its leaves and further out than its middle.
        const m = leaves[0].model, P = M.bush(...leaves[0].args).positions;
        for (const b of berries.filter(p => p.far)) {
            const [x, y, z] = [12, 13, 14].map(k => b.model[k]); let least = 9;
            for (let k = 0; k < P.length; k += 3) least = Math.min(least, Math.hypot(m[0] * P[k] + m[8] * P[k + 2] + m[12] - x, m[5] * P[k + 1] + m[13] - y, m[2] * P[k] + m[10] * P[k + 2] + m[14] - z));
            assert.ok(least < .22, 'a cluster ' + least.toFixed(2) + ' from the nearest leaf');
            assert.ok(Math.hypot(x - res.x, z - res.z) > .1 || y > .7); assert.ok(y > .15);
        }
        assert.equal(JSON.stringify(e.bushes.map(b => [b.kind, b.x, b.z])), '[["berry",20,-30]]');
    }
});

test('undergrowth is the tree\'s, and what is sown after a wild bush stays where it was', () => {
    const { R, make } = load();
    const rs = Array.from({ length: 120 }, (_, i) => ({ type: 'wood', x: (i % 12) * 9 - 50, z: Math.floor(i / 12) * 9 - 45, amount: 100 })), r = make('summer', rs);
    let with_ = 0;
    rs.forEach((res, i) => { const e = r._resourceEntries(res, i), n = (i * 29 + 3) % 100; if (n < R.UNDERGROWTH.summer.share * 100) { with_++; assert.equal(e.bushes.length, 1 + n % 2); assert.ok(e.bushes.every(b => b.kind === 'under' && Math.hypot(b.x - res.x, b.z - res.z) < 3)); assert.ok(e.photo); } else assert.equal(e.bushes, undefined); });
    assert.ok(with_ > 20);
    // The scatter draws the dice as often with the new bushes as with the old.
    const src = read('js/engine/gamerenderer.js'), body = src.slice(src.indexOf('const bush = (snowCap) => {'), src.indexOf('const pebble = ')), [fresh, old] = [body.slice(body.indexOf('if (this._bushPhotos) {'), body.indexOf('props.push({ x, z, entries: e });')), body.slice(body.indexOf('props.push({ x, z, entries: e });'))];
    assert.equal((fresh.match(/rng\(\)/g) || []).length, (old.match(/rng\(\)/g) || []).length);
});

test('without photographs a bush is the light one it was', () => {
    const { make } = load(false);
    const res = { type: 'food', x: 0, z: 0, amount: 400 }, e = make('summer', [res])._resourceEntries(res, 0);
    assert.ok(e.opaque.some(p => p.kind === 'berryClump')); assert.ok(!e.opaque.some(p => p.kind === 'bush')); assert.equal(e.bushes, undefined);
});

test('all photographs of a sheet are one draw, sent again only when something has changed', () => {
    const { W, make } = load();
    const r = make('summer', []), sent = []; r.gl = {};
    W.GLCore.createInstances = (gl, mesh, data, stride) => { sent.push(data.length / stride); return { instances: data.length / stride }; };
    W.GLCore.setInstances = (gl, buf, data) => { sent.push(data.length / 8); buf.instances = data.length / 8; };
    const chunk = (n, ghosts = 0) => { const c = { members: Array.from({ length: n }, (_, i) => ({ shown: true, stage: 0, ghost: i < ghosts, photo: { kind: 'oak', v: 0, x: i, z: 0, size: 1, rot: 0, until: 1 }, bushes: i % 2 ? [{ kind: 'under', v: 3, x: i, z: 1, size: .5, rot: 1 }] : undefined })) }; r._chunkPhotos(c); return c; };
    const chunks = [chunk(4), chunk(6), chunk(3, 2)], frame = list => { const dl = { photos: list.flatMap(c => c.photos) }; r._poolPhotos(dl); return dl.photos; };
    const all = frame(chunks);
    assert.equal(JSON.stringify(all.map(p => [p.sheet, p.ghost ? 1 : 0, p.buf.instances]).sort()), '[[0,0,11],[0,1,2],[1,0,5],[1,1,1]]');
    assert.equal(sent.length, 4);
    frame(chunks); assert.equal(sent.length, 4, 'nothing new, nothing sent');
    assert.equal(frame(chunks.slice(0, 2)).find(p => p.sheet === 0).buf.instances, 10); assert.equal(sent.length, 5, 'the trees again; no bush stood in the block that left');
    // A felled tree leaves the picture, its undergrowth stays until the node is used up.
    chunks[0].members[1].stage = 1; r._chunkPhotos(chunks[0]);
    const now = frame(chunks); assert.equal(now.find(p => p.sheet === 0 && !p.ghost).buf.instances, 10); assert.equal(now.find(p => p.sheet === 1 && !p.ghost).buf.instances, 5);
    assert.equal(frame([]).length, 0);
});

test('a block right before the camera is built at once, any other when its turn comes', () => {
    const { R } = load(), P = R.prototype;
    const push = (closing, build) => { const built = [], r = Object.assign(Object.create(P), { _woodNear: () => closing, _buildResourceChunk: c => { built.push(c); c.near = []; } }), dl = {};
        const got = r._pushPhotos({ photos: ['photograph'] }, 1, build, dl); return [built.length, got.near, (dl.photos || []).length].join(); };
    assert.equal(push(4, 0), '1,true,0', 'a cut to a close picture: the bush itself in the first frame');
    assert.equal(push(2, 0), '0,false,1', 'near, but not its turn: its photograph until then');
    assert.equal(push(2, 1), '1,true,0'); assert.equal(push(.8, 1), '1,false,1', 'on the way in: built ahead'); assert.equal(push(.5, 1), '0,false,1');
});
