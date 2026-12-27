// Build 1521: the chunks' batches share pages of buffers, so a wood is a few draws; what is not
// there is not sent to the card; a trunk seen from far is a light one.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const src = f => fs.readFileSync(path.join(__dirname, '../js/engine/' + f + '.js'), 'utf8');

// A card that keeps what is written to it.
function card() {
    const bound = {}, draws = [], deleted = [];
    const gl = { ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2, STATIC_DRAW: 3, DYNAMIC_DRAW: 4, TRIANGLES: 5, UNSIGNED_SHORT: 6, FLOAT: 7, draws, deleted, bound,
        createBuffer: () => ({ data: null }), deleteBuffer: b => deleted.push(b), bindBuffer: (t, b) => { bound[t] = b; },
        bufferData: (t, d) => { bound[t].data = d.slice(); }, bufferSubData: (t, at, d) => { const D = bound[t].data; assert.ok(at / D.BYTES_PER_ELEMENT + d.length <= D.length, 'inside the page'); D.set(d, at / D.BYTES_PER_ELEMENT); },
        getExtension: () => null, enableVertexAttribArray() {}, disableVertexAttribArray() {}, vertexAttribPointer() {},
        drawElements: (m, n, t, at) => draws.push([at / 2, n]) };
    return gl;
}
function load() {
    const scope = { window: {}, console, EngineTreePhotos: { VARIANTS: [0, 3] } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/simulation/island.js'), 'utf8'), scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'glcore']) vm.runInContext(src(f), scope);
    vm.runInContext('Object.assign(globalThis, window);' + src('gamerenderer'), scope);
    return { R: scope.window.EngineRenderer, W: scope.window };
}
const tri = (x, n = 1) => ({ positions: Float32Array.from({ length: 9 * n }, (v, i) => x + i), normals: new Float32Array(9 * n).fill(x), uvs: new Float32Array(6 * n).fill(x), indices: Uint16Array.from({ length: 3 * n }, (v, i) => i) });

test('meshes under one key lie one after the other in a page, and a full page is followed by a larger one', () => {
    const { W } = load(), G = W.GLCore, gl = card(), pages = { list: [], open: new Map() };
    const a = G.toPage(gl, pages, 'bark', tri(1)), b = G.toPage(gl, pages, 'bark', tri(5, 2)), c = G.toPage(gl, pages, 'leaf', tri(9));
    assert.equal(a.page, b.page); assert.notEqual(a.page, c.page);
    assert.deepEqual([a.base, a.first, b.base, b.first], [0, 0, 3, 3]);
    const buf = a.page.buf;
    assert.deepEqual([...buf.index.data.slice(0, 9)], [0, 1, 2, 3, 4, 5, 6, 7, 8], 'indices moved to the mesh\'s own corners');
    assert.deepEqual([buf.position.data[0], buf.position.data[9], buf.normal.data[9], buf.uv.data[6]], [1, 5, 5, 5]);
    const big = G.toPage(gl, pages, 'bark', tri(2, 4094));
    assert.notEqual(big.page, a.page); assert.equal(big.page.corners, 65535, 'never past a 16-bit index');
    const s = G.toPage(gl, pages, 'caster', tri(1), true);
    assert.deepEqual([s.page.buf.normal, s.page.buf.uv], [undefined, undefined], 'a shadow keeps where its corners are');
    // Only the runs asked for are drawn.
    G.drawMesh(gl, { attribs: { aPosition: 0 } }, buf, [3, 6, 30, 9]);
    assert.deepEqual(gl.draws, [[3, 6], [30, 9]]);
});

function wood(R, gl, n = 160, photos = null) {
    const r = Object.create(R.prototype);
    Object.assign(r, { gl, _resEntries: new WeakMap(), _theme: 'summer', _geo: new Map(), _cull: () => false, _buf: () => ({}), _photos: photos, _halfH: 60, PH: 1080 });
    r.tex = new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) });
    const rs = []; for (let i = 0; i < n; i++) rs.push({ type: 'wood', x: 6 + (i % 16) * 14, z: 6 + Math.floor(i / 16) * 14, amount: 100, health: 100, mesh: { trunk: { visible: true }, leaves: { visible: true } } });
    r.terrain = { resources: rs };
    return { r, rs, frame: () => { const dl = { opaque: [], blended: [], casters: [] }; r._pushResourceChunks(dl); return dl; } };
}
// The corners a frame's entries send, and those of them that are not collapsed.
const sent = list => { let n = 0, live = 0; for (const e of list) for (let k = 0; k < e.runs.length; k += 2) for (let i = e.runs[k]; i < e.runs[k] + e.runs[k + 1]; i++) { const c = e.buf.index.data[i] * 3, P = e.buf.position.data; n++; if (P[c] || P[c + 1] || P[c + 2]) live++; } return [n, live]; };

test('a wood over many blocks is a few draws, and logs of trees nobody has felled are not sent', () => {
    const { R } = load(), gl = card(), { r, rs, frame } = wood(R, gl);
    const dl = frame(), blocks = r._resChunks.list.length;
    assert.ok(blocks >= 8, blocks + ' blocks');
    const draws = list => list.reduce((n, e) => n + e.runs.length / 2, 0);
    const batches = r._resChunks.list.flatMap(c => c.groups).filter(g => !g.caster && !g.blend && !g.key.endsWith('later')).length;
    assert.ok(draws(dl.opaque) < batches * 0.6, draws(dl.opaque) + ' solid draws for ' + batches + ' batches');
    let [n, live] = sent(dl.opaque.concat(dl.casters));
    assert.equal(n, live, 'nothing collapsed is sent');
    // One is felled: its stump and log are now sent, and every living corner still is.
    rs[20].amount = 50;
    const cut = frame(), all = r._resChunks.list.flatMap(c => c.members).flatMap(m => m.ranges).filter(x => x.solid);
    const want = kind => all.filter(x => !!x.g.caster === kind && !x.g.blend).reduce((s, x) => s + x.indices, 0);
    [n, live] = sent(cut.opaque); assert.equal(live, want(false)); assert.ok(n - live < 40 * R.RUN_GAP, (n - live) + ' collapsed corners sent');
    [n, live] = sent(cut.casters); assert.equal(live, want(true));
    assert.ok(all.some(x => x.from === 1), 'the log lies there');
    // Out of view a block is left out.
    r._cull = x => x > 64;
    assert.ok(sent(frame().opaque)[0] < n / 2);
    // Given back whole, each page once.
    gl.deleted.length = 0; const pages = r._resChunks.pages.list.length;
    r._freeResourceChunks();
    assert.equal(gl.deleted.length, new Set(gl.deleted).size); assert.ok(gl.deleted.filter(Boolean).length >= pages * 2);
});

test('a trunk is drawn in full from TRUNK_NEAR pixels to a unit, and lighter below; its shadow is the light one', () => {
    const { R, W } = load(), M = W.EngineMesh;
    for (const [style, share] of [['oak', 0.3], ['olive', 0.4], ['bare', 0.5], ['desert', 0.5], ['palm', 0.8]]) {
        const near = M.seasonalTree(style, 3, 'bark', false, true), far = M.seasonalTree(style, 3, 'bark', false, true, true);
        assert.ok(far.indices.length < near.indices.length * share, `${style}: ${far.indices.length / 3} of ${near.indices.length / 3} triangles`);
        const box = m => [0, 1, 2].map(k => { const v = Array.from(m.positions).filter((q, i) => i % 3 === k); return [Math.min(...v), Math.max(...v)]; });
        box(near).forEach((b, k) => b.forEach((v, j) => assert.ok(Math.abs(v - box(far)[k][j]) < 0.2, `${style} keeps its size: ${v} ${box(far)[k][j]}`)));
        assert.equal(M.auditWinding(far), 0, style);
    }
    const gl = card(), { r, frame } = wood(R, gl, 24, { barrel: {}, slotOf: () => 0, sheet: { tile: 256 } });
    r._photographTrees = () => true; r._chunkPhotos = c => { c.photos = []; c.photosStale = false; }; r._woodNear = (c, k) => k;
    const bark = () => frame().opaque.filter(e => e.tex.name === 'worldBark').reduce((n, e) => n + sent([e])[0], 0);
    r._halfH = 1080 / 2 / (R.TRUNK_NEAR - 1); const far = bark(), shadow = sent(frame().casters)[0];
    r._halfH = 1080 / 2 / (R.TRUNK_NEAR + 1); const near = bark();
    assert.ok(far > 0 && far < near * 0.45, `${far} of ${near} corners from far`);
    assert.equal(sent(frame().casters)[0], shadow, 'one shadow at every height');
});

test('the corner shade reads the depth in the middle of a texel', () => {
    assert.match(src('post'), /vec2 here = vUv - uTexel\*0\.25;\r?\n\s+vec3 p = at\(here\);/);
});
