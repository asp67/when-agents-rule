// Build 1522: finished buildings share pages of buffers, so a town is a few draws; one that is
// going up, hit, lit or fading is drawn by itself, and emptied pages are given back.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const src = f => fs.readFileSync(path.join(__dirname, '../js/engine/' + f + '.js'), 'utf8');

function card() {
    const bound = {}, deleted = [];
    return { ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2, STATIC_DRAW: 3, DYNAMIC_DRAW: 4, deleted,
        createBuffer: () => ({ data: null }), deleteBuffer: b => deleted.push(b), bindBuffer: (t, b) => { bound[t] = b; },
        bufferData: (t, d) => { bound[t].data = d.slice(); }, bufferSubData: (t, at, d) => { bound[t].data.set(d, at / bound[t].data.BYTES_PER_ELEMENT); },
        getExtension: () => null };
}
function load() {
    const scope = { window: {}, console }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/simulation/island.js'), 'utf8'), scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'glcore']) vm.runInContext(src(f), scope);
    vm.runInContext('Object.assign(globalThis, window);' + src('gamerenderer'), scope);
    return { R: scope.window.EngineRenderer, W: scope.window };
}
function town(R, W) {
    const gl = card(), r = Object.create(R.prototype), M = W.M3D, wood = { n: 'wood' }, cloth = { n: 'cloth' }, white = [1, 1, 1];
    Object.assign(r, { gl });
    const box = W.EngineMesh.box(1, 1, 1), shape = { positions: box.positions, indices: box.indices };
    const house = (x, z, h, tint = white) => {
        const model = M.multiply(M.translation(x, 0, z), M.scaling(2, 2, 2)), flag = { mesh: box, tex: cloth, tint: white, model };
        return { opaque: [{ mesh: box, tex: wood, tint, model, foundation: h, noShadow: true }, flag], blended: [], casters: [{ mesh: shape, model, foundation: h }],
            details: [{ mesh: box, tex: wood, tint: white, model }], detailCasters: [], flagParts: [{ entry: flag, local: M.identity() }], flagAnchor: model };
    };
    return { r, gl, house, box };
}

test('two houses of one material are one run in one page, each corner with the height of its own plot', () => {
    const { R, W } = load(), { r, house, box } = town(R, W), n = box.positions.length / 3;
    const a = r._settle(house(10, 0, 1.5)), b = r._settle(house(30, 0, 4)), other = r._settle(house(50, 0, 4, [1, 0, 0]));
    const [wall, caster] = [a.self[0], a.self.find(g => g.caster)];
    assert.equal(wall.page, b.self[0].page); assert.notEqual(wall.page, other.self[0].page, 'another colour is another draw');
    const buf = wall.page.buf;
    assert.deepEqual([buf.bone.data[0], buf.bone.data[n - 1], buf.bone.data[n]], [1.5, 1.5, 4]);
    for (let i = 0; i < n; i++) assert.ok(Math.abs(buf.position.data[i * 3] - (10 + 2 * box.positions[i * 3])) < 1e-5, 'stands where the house stands');
    assert.equal(caster.page.buf.bone.data[0], 1.5, 'and so does its shadow');
    const out = new Map(), list = [];
    for (const g of [wall, b.self[0]]) r._drawGroup(out, g, list);
    r._pushPages(out);
    assert.equal(list.length, 1); assert.deepEqual([...list[0].runs], [0, 2 * box.indices.length]);
    assert.equal(list[0].foundation, -3); assert.equal(list[0].tex.n, 'wood');
    assert.equal(a.yard, null, 'the yard only when it is wanted');
});

test('the vertex programs take the plot height from the corner only for shared buildings', () => {
    const a = src('atmosphere');
    assert.match(a, /#define FOUNDATION \(uFoundation < -2\.5 \? aBone : uFoundation\)/);
    assert.equal(a.match(/landLift\(world\.xyz, FOUNDATION\);/g).length, 2, 'picture and shadow');
});

test('a building that is hit, lit, going up or a trebuchet is drawn by itself', () => {
    const { R, W } = load(), { r, house } = town(R, W), eb = house(0, 0, 0), b = { type: 'house' };
    assert.ok(r._settles(b, eb, false));
    assert.ok(!r._settles(b, eb, true)); assert.ok(!r._settles({ type: 'house', underConstruction: true }, eb, false));
    assert.ok(!r._settles({ type: 'trebuchet' }, eb, false));
    eb.opaque[0].localLights = new Float32Array(12); assert.ok(!r._settles(b, eb, false));
    eb.opaque[0].localLights = null; eb.structure = []; assert.ok(!r._settles(b, eb, false));
});

test('emptied pages are given back, and nobody draws from them afterwards', () => {
    const { R, W } = load(), { r, gl, house } = town(R, W), a = house(0, 0, 0), b = house(9, 0, 0);
    r._settle(a); r._settle(b);
    const pages = r._stillPages;
    r._unsettle(a);
    assert.equal(r._settledIn(a), null); assert.ok(r._settledIn(b)); assert.equal(gl.deleted.length, 0, 'a small gap stays');
    pages.dead = 70000; pages.live = 100000;
    r._settle(a); r._unsettle(a);
    assert.equal(r._stillPages, null); assert.ok(gl.deleted.length > 0);
    assert.equal(r._settledIn(b), null, 'b still names the old pages, and must not use them');
    const again = r._settle(b);
    assert.equal(again.pages, r._stillPages); assert.equal(again.self.filter(g => !g.caster).length, 1);
});
