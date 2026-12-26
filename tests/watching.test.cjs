// Watching a match (build 1488): what a spectator sees from high up, at night and in a fight,
// and how close the auto camera goes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function engine() {
    const s = vm.createContext({ window: {}, console, performance: { now: () => 0 } });
    for (const f of ['simulation/rng', 'simulation/math', 'simulation/island', 'engine/math3d', 'engine/mesh', 'engine/texgen',
        'engine/buildings', 'engine/sky', 'engine/atmosphere', 'engine/gamerenderer']) {
        vm.runInContext(read('js/' + f + '.js'), s);
        Object.assign(s, s.window);
    }
    const r = Object.create(s.EngineRenderer.prototype);
    Object.assign(r, { tex: { mote: {} }, _land: { step: 2.5 }, _buf: () => ({}), _halfH: 40 });
    return { r, R: s.EngineRenderer, A: s.EngineAtmosphere };
}
function director(canvas) {
    const s = vm.createContext({ console, performance: { now: () => 0 }, Math, Map, Set });
    vm.runInContext(read('js/director.js') + '\nthis.D = Director;', s);
    const d = Object.create(s.D.prototype);
    d.game = { renderer: { canvas } };
    return d;
}

test('the land calms down with height and is untouched nearby', () => {
    const { r, R } = engine();
    const at = h => { r._halfH = h; return r._rise(R.CALM_HEIGHT); };
    assert.deepEqual([at(10), at(28), at(72), at(400)], [0, 0, 1, 1]);
    for (let h = 28; h < 72; h++) assert.ok(at(h + 1) > at(h), 'no step at ' + h);
    assert.equal(R.CALM, .55, 'asp67 chose half');
    const src = read('js/engine/gamerenderer.js');
    assert.match(src, /uCalm, plain \? 0 :/, 'Simple lighting stays the comparison it is');
});

test('at night a house throws light on the ground, a field does not, and nothing changes close up', () => {
    const { r, R } = engine();
    const b = (type, more) => Object.assign({ type, x: 3, z: -7, _grassFootprint: { ex: 4, ez: 3 } }, more);
    const house = r._villagePool(b('house'), 1), hall = r._villagePool(b('town_center'), 1);
    assert.ok(house.additive && house.material === 9 && house.tint[2] === 2, 'the draped disc, in its warm colour');
    assert.ok(hall.alpha > house.alpha);
    assert.equal(r._villagePool(b('temple', { isWonder: true }), 1).alpha, hall.alpha);
    assert.equal(r._villagePool(b('farm'), 1), null);
    assert.equal(r._villagePool(b('house'), 0), null, 'none by day');
    r._halfH = 14; assert.equal(r._rise(R.VILLAGE), 0);
    assert.equal(r._terrainAlarm(0, 0, 20, 10, 1).tint[2], 1, 'the alarm itself stays red');
});

test('the moon is a little brighter, and the hours without a moon are as dark as before', () => {
    const { A } = engine(), L = A.LIGHT, sun = [1, .95, .86], sky = [.53, .7, .86];
    const night = A.previewTime('summer', 'night'), look = lit => A.lighting(night, sun, sky, 'summer', 1, { sun: { lit: 0, el: -40 }, moon: { lit }, byMoon: true });
    const now = [look(1), look(0)], was = L.moonBright.slice(), fill = L.moonFill;
    L.moonBright = [0, 0, 0]; L.moonFill = 0;
    const old = [look(1), look(0)];
    L.moonBright = was; L.moonFill = fill;
    // Its brightness: the colour is the moon's own (build 1512, tests/sky.test.cjs).
    const luma = c => .299 * c[0] + .587 * c[1] + .114 * c[2], gain = luma(now[0].key) / luma(old[0].key);
    assert.ok(gain > 1.1 && gain < 1.3, 'all of it, 1.6 times, was harsh on summer land (build 1495)');
    assert.deepEqual(Array.from(now[1].key), Array.from(old[1].key));
    assert.deepEqual(Array.from(now[1].fillHigh), Array.from(old[1].fillHigh));
    // A tenth darker to the eye, which is a fifth of the light (build 1495); by day nothing.
    const less = L.dark; L.dark = 0; const full = look(1), day = A.lighting(0, sun, sky, 'summer'); L.dark = less;
    full.key.forEach((v, i) => assert.ok(Math.abs(Math.sqrt(now[0].key[i] / v) - .9) < .02));
    assert.deepEqual(Array.from(A.lighting(0, sun, sky, 'summer').key), Array.from(day.key));
    // By day there is nothing of it.
    const noon = A.lighting(0, sun, sky, 'summer');
    L.moonBright = [9, 9, 9]; L.moonFill = 9;
    assert.deepEqual(Array.from(A.lighting(0, sun, sky, 'summer').key), Array.from(noon.key));
});

test('order lines are quieter at every height, and what is carried shows at every height', () => {
    const { R } = engine(), src = read('js/engine/gamerenderer.js');
    assert.ok(R.ORDER.alpha < .5 && R.ORDER.width < 1 && R.ORDER.ring < 1);
    assert.ok(R.ORDER.refused > R.ORDER.alpha, 'a refused order still stands out');
    // asp67: both are how one reads a model's tactics. Neither may depend on the camera's height.
    const orders = src.slice(src.indexOf('// Intent marks (review #11'), src.indexOf('// G4b:'));
    assert.ok(orders.length > 1000 && !orders.includes('_halfH'));
    assert.match(src, /if \(u\.carryingResource && u\.carryingResourceType\) \{/);
    assert.match(src, /b\.foodAmount < b\.maxFoodAmount \* EngineRenderer\.FIELD_LOW/);
});

test('the grass thins out toward the fog instead of ending in a staircase', () => {
    const src = read('js/engine/gamerenderer.js'), f = engine().A.fragment;
    assert.match(src, /bytes\[2\*i\]=v>0\?255:0;bytes\[2\*i\+1\]=v>=1\?255:0;/);
    assert.match(src, /gl\.LUMINANCE_ALPHA,n,n,0,gl\.LUMINANCE_ALPHA/);
    assert.match(f, /texture2D\(uClutterVisibility,fogUv\)\.r < mix\(0\.06,0\.90,waveHash/);
});

test('a fight, a town and a meeting are filmed from closer, and a wide battle still fits', () => {
    const d = director({ clientWidth: 1600, clientHeight: 900 });
    assert.equal(d.fightHalf({ r: 0 }), 14);
    assert.ok(Math.abs(d.fightHalf({ r: 20 }) - 34) < 1e-9);
    assert.equal(d.fightHalf({ r: 1000 }), 90);
    // Everybody in the fight is inside the picture, sideways and in depth, with room to spare.
    for (let r = 0; r < 60; r += 5) {
        const h = d.fightHalf({ r });
        assert.ok(h * 16 / 9 > r * 1.2 && h / Math.sin(.44) > r * 1.2, 'r ' + r);
    }
    // A narrow picture steps back, by half at most.
    const square = director({ clientWidth: 900, clientHeight: 900 }), phone = director({ clientWidth: 390, clientHeight: 844 });
    assert.ok(Math.abs(square.fitted(30) - 45) < 1e-9 && phone.fitted(30) === 45 && d.fitted(30) === 30);
    assert.equal(director(null).fitted(30), 30);
});

test('the economy shot goes to where most of them work, not to the empty middle', () => {
    const d = director({ clientWidth: 1600, clientHeight: 900 });
    const at = (x, n) => Array.from({ length: n }, (_, i) => ({ x: x + i, z: i % 3 }));
    const all = at(-90, 7).concat(at(90, 4)), busy = d.crowd(all, 50);
    assert.equal(busy.length, 7);
    assert.ok(d.centroid(busy).x < -80 && Math.abs(d.centroid(all).x) < 40);
    assert.equal(d.crowd(at(0, 5), 50).length, 5);
});
