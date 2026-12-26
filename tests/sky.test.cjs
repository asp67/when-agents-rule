// The sun, the moon and the sky they stand in (build 1482, js/engine/sky.js). asp67, 23
// December 2026, on a path that rose upright and then ran off sideways: "make it a straight
// line", and "the sun rises verticall with an offset of roughly +30°".
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const scope = { window: {}, console }; scope.window.window = scope.window; vm.createContext(scope);
for (const f of ['math3d', 'sky', 'atmosphere']) { vm.runInContext(read('js/engine/' + f + '.js'), scope); Object.assign(scope, scope.window); }
const K = scope.EngineSky, A = scope.EngineAtmosphere;
const REST = (() => { const v = [-0.65, 0.72, 0.36], l = Math.hypot(...v); return v.map(x => x / l); })();
const deg = r => r * 180 / Math.PI, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const between = (a, b) => deg(Math.acos(Math.max(-1, Math.min(1, dot(a, b))))), bearing = d => deg(Math.atan2(d[2], d[0]));
const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const LANDS = ['summer', 'desert', 'winter'];
const at = (s, land = 'summer') => K.heavens(s, land, REST);
// The moments at which a body crosses the horizon: [second, rising].
const crossings = (which, land) => {
    const out = []; let last = at(0, land)[which].el;
    for (let s = 0.25; s <= 720; s += 0.25) { const el = at(s, land)[which].el; if ((el > 0) !== (last > 0) && Math.abs(el) < 5) out.push([s, el > last]); last = el; }
    return out;
};

test('both rise in the east and set in the west, on a line 30 degrees off the upright, straight from the horizon on', () => {
    // As a camera sees it that looks level at the place where the body comes up or goes down.
    const seen = (d, centre) => {
        const f = [Math.cos(centre * Math.PI / 180), 0, Math.sin(centre * Math.PI / 180)], r = [-f[2], 0, f[0]];
        return [dot(d, r) / dot(d, f), d[1] / dot(d, f)];
    };
    for (const land of LANDS) for (const which of ['sun', 'moon']) {
        const events = crossings(which, land);
        assert.equal(events.length, 2, which + ' comes up once and goes down once');
        for (const [s, up] of events) {
            const where = bearing(at(s, land)[which].dir);
            assert.ok(up ? apart(where, 0) < 35 : apart(where, 180) < 35, `${land}: the ${which} ${up ? 'rises' : 'sets'} at ${where.toFixed(0)}`);
            // From the horizon to twenty degrees up: every piece of the way has the same slant.
            const way = [];
            for (let k = 0; k < 400; k += 2) { const b = at(up ? s + k : s - k, land)[which]; if (b.el > 20) break; way.push(seen(b.dir, where)); }
            assert.ok(way.length > 10);
            const slants = way.slice(1).map((p, i) => Math.abs(deg(Math.atan2(p[0] - way[i][0], p[1] - way[i][1]))));
            for (const v of slants) assert.ok(Math.abs(v - 30) < 1.5, `${land} ${which}: ${v.toFixed(1)} degrees off the upright`);
            assert.ok(Math.max(...slants) - Math.min(...slants) < 0.5, 'and it does not bend');
        }
    }
    // Not only there: the whole way lies in one plane through the eye.
    const a = K.place(0), b = K.place(60), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (let d = -20; d <= 200; d += 5) assert.ok(Math.abs(dot(K.place(d), n)) < 1e-12);
});

test('the moon waits until the sun is gone and the sky is dark, and is gone before the sun is back', () => {
    for (const land of LANDS) {
        const [down] = crossings('sun', land).filter(e => !e[1]).map(e => e[0]), [up] = crossings('moon', land).filter(e => e[1]).map(e => e[0]);
        assert.ok(up - down >= 40 && up - down < 60, `${land}: ${up - down} seconds between them`);
        for (let s = 0; s < 720; s += 1) { const h = at(s, land); assert.ok(!(h.sun.lit > 0 && h.moon.lit > 0), 'never both at ' + s); }
    }
});

test('the sky burns until just before the last of the sun is gone', () => {
    assert.equal(K.burning(20), 0, 'not by day');
    assert.ok(K.burning(6.5) > 0.99 && K.burning(0) > 0.99, 'in full while it stands on the horizon');
    // Half the disc it had (build 1484, asp67: "The sun is still way too big"), and everything
    // that waits for it to be gone goes by its new size.
    assert.ok(Math.abs(K.sunSize(0) - 0.0245 / 2 * .8) < 1e-9, 'and a fifth less on the horizon (build 1495)');
    const rim = K.sunSize(0) * 180 / Math.PI, s = read('js/engine/sky.js');
    assert.doesNotMatch(s, /0?\.0245/, 'its size is written down once');
    assert.equal((s.match(/onDisc\(d, uSunDisc\.xyz, sunSize\(\)\)/g) || []).length, 1, 'the disc and its glow share one outline');
    assert.match(s, /R = EngineSky\.sunSize\(s\[1\]\)\/z;/, 'the bloom leaves out the disc that is drawn');
    // The moon goes by the sun (build 1487, asp67: "60% of the sunsize"), its halo by the moon.
    assert.ok(Math.abs(K.MOON_SIZE - 0.0245 / 2 * .6 * .8) < 1e-9, 'a fifth smaller, as the sun (build 1496)');
    assert.match(s, /onDisc\(d, uMoonDisc\.xyz, \$\{EngineSky\.MOON_SIZE\}\)/); assert.doesNotMatch(s, /0?\.0195/);
    assert.equal((s.match(/pow\(near_, \$\{halo\(/g) || []).length, 2); assert.match(s, /moonGlow\(max\(dot\(d, uMoonDisc\.xyz\), 0\.0\)\)/);
    assert.ok(K.burning(-0.6 * rim) > 0.98, 'and with only the last sliver left');
    assert.ok(K.burning(-1.82) < 0.5 && K.burning(-10) === 0, 'then it goes');
    for (let el = -12; el < 5; el += 0.1) assert.ok(K.burning(el + 0.1) >= K.burning(el) - 1e-12, 'without a flicker');
});

test('the light comes from what is in the sky: the old place at noon, no jump while anything shines', () => {
    for (const land of LANDS) {
        assert.ok(between(at(0, land).light, REST) < 1e-4, 'noon is as it always was');
        let last = at(0, land), most = 0, swaps = 0;
        for (let s = 0.5; s <= 720; s += 0.5) {
            const h = at(s, land), body = h.byMoon ? h.moon : h.sun;
            assert.ok(Math.abs(Math.hypot(...h.light) - 1) < 1e-9);
            assert.ok(deg(Math.asin(h.light[1])) >= A.SUN.low - 1e-6, 'never so low that shadows leave their map');
            if (h.byMoon !== last.byMoon) { swaps++; assert.deepEqual([body.lit, (last.byMoon ? last.moon : last.sun).lit], [0, 0], 'they hand over in the dark'); }
            else if (body.lit > 0) most = Math.max(most, 2 * between(h.light, last.light));
            // While the disc is low enough to be in a picture the shadows lie away from it.
            if (body.lit > 0 && body.el < 7) assert.ok(apart(bearing(body.dir), bearing(h.light)) < 3, `${land} at ${s}`);
            last = h;
        }
        assert.equal(swaps, 2);
        assert.ok(most < 1.3, `${land}: at most ${most.toFixed(2)} degrees a second`);
    }
});

test('with neither of them up there is no key light, and the dark sky fills in for part of it', () => {
    const sun = [1.0, 0.95, 0.85], sky = [0.42, 0.62, 0.86], sum = v => v[0] + v[1] + v[2];
    const s = Array.from({ length: 720 }, (_, i) => i).find(i => at(i).sun.lit === 0 && at(i).moon.lit === 0);
    const dark = A.lighting(s, sun, sky, 'summer', 1, at(s)), before = A.lighting(s, sun, sky, 'summer', 1);
    assert.ok(sum(dark.key) < 1e-9 && sum(dark.fillHigh) > sum(before.fillHigh));
    // At noon nothing has changed.
    assert.deepEqual(Array.from(A.lighting(0, sun, sky, 'summer', 1, at(0)).key), Array.from(A.lighting(0, sun, sky, 'summer', 1).key));
});

test('the sky is drawn where there is one to see, and nowhere else', () => {
    const r = read('js/engine/gamerenderer.js');
    assert.match(r, /if \(!this\._heavens \|\| this\.graphicsQuality === 'low'\) return false;/, 'not on Low');
    assert.match(r, /this\.movingSun && this\.visualStyle !== 'classic' \? EngineSky\.heavens/, 'not in Simple lighting');
    assert.match(r, /this\._skyFx = EngineSky\.create\(this\.gl\);\s+return !!this\._skyFx;/, 'and not on a card that refuses it');
    // A camera over a town looks down: the horizon is above the picture and the pass is left out.
    const cam = pitch => { const c = Math.cos(pitch), s = Math.sin(pitch); return { view: new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]), tanHalf: 0.4, aspect: 1.8, eye: [0, 20, 0], haze: [500, 2000] }; };
    assert.ok(K.from(cam(0.9)) >= 1, 'looking down');
    assert.ok(K.from(cam(0.1)) < 1, 'looking across the land');
});

test('the clouds and the stars close round the horizon: no seam in the north, where the bearing starts again', () => {
    const s = read('js/engine/sky.js');
    assert.match(s, /float az = atan\(d\.x, d\.z\)\/6\.2831853/, 'once round is 1');
    assert.match(s, /float l = mod\(i\.x, turn\), r = mod\(i\.x \+ 1\.0, turn\);/, 'a ring of cells: after the last comes the first');
    const sizes = [1, ...[...s.match(/float puffs\(vec2 p, float turn\) \{([^}]+)\}/)[1].matchAll(/turn\*([\d.]+)/g)].map(m => Number(m[1]))];
    assert.equal(sizes.length, 4);
    // Wherever the bearing goes into the clouds, the ring has as many cells as it is stretched to,
    // and each size of billow a whole number of them.
    const layers = [...s.matchAll(/az\*([\d.]+)/g)].map(m => Number(m[1]));
    assert.deepEqual(layers, [80, 40, 1320], 'the banks, the bars and the stars');
    for (const turn of layers.slice(0, 2)) for (const k of sizes) assert.ok(Math.abs(turn * k - Math.round(turn * k)) < 1e-9, `${turn} x ${k}`);
    assert.deepEqual([...s.matchAll(/puffs\([^;]*?, (\d+)\.0\)/g)].map(m => Number(m[1])), [80, 40, 80]);
    assert.match(s, /cell\.x = mod\(cell\.x, 1320\.0\);/);
    assert.doesNotMatch(s, /noise\([^;]*\baz\b/, 'the open noise never sees the bearing');
});

test('one description of the sky for the sky, the sea and the haze', () => {
    const s = read('js/engine/atmosphere.js'), page = read('index.html');
    assert.match(s, /\$\{window\.EngineSky\.glsl\}/);
    assert.equal((A.fragment.match(/vec3 skyColour\(vec3 d\)/g) || []).length, 1);
    assert.ok((A.fragment.match(/skyColour\(/g) || []).length >= 3, 'the sea and the far haze ask it');
    assert.ok(page.indexOf('js/engine/sky.js') > 0 && page.indexOf('js/engine/sky.js') < page.indexOf('js/engine/atmosphere.js'), 'loaded first');
});

// Build 1492. asp67, from a high camera: "the glow vanished well above the horizon and the sun
// faded out before it could even touch the horizon". The sea ends where the picture does, and
// from high up that is degrees below 0, where the sun went out.
test('whatever the height of the camera, a body at 0 degrees stands on the edge of the sea it sees', () => {
    const M = scope.M3D, tanHalf = Math.tan(10 * Math.PI / 180), dips = [];
    for (const [halfH, pitch] of [[14, 5], [62, 7], [150, 9], [300, 12]]) for (const yaw of [0, 1, 4]) {
        const dist = halfH / tanHalf, c = M.dimetricView(0, 0, dist, yaw, pitch * Math.PI / 180, 0), v = c.view;
        const cam = { view: v, eye: c.eye, dir: c.dir, tanHalf, aspect: 1.6, haze: [dist + 1200, dist + 2136] };
        // The last of the sea: a point on the water as deep in the picture as the picture goes.
        const flat = Math.hypot(c.dir[0], c.dir[2]), ahead = [c.dir[0] / flat, c.dir[2] / flat];
        const depth = dist + 2200, r = (depth + (c.eye[1] + .35) * c.dir[1]) / flat, p = [c.eye[0] + ahead[0] * r, -.35, c.eye[2] + ahead[1] * r];
        const edge = .5 + (v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13]) / depth / tanHalf / 2;
        const sun = el => ({ el, dir: [ahead[0] * Math.cos(el / 57.29578), Math.sin(el / 57.29578), ahead[1] * Math.cos(el / 57.29578)] });
        const at0 = K.discOnScreen(cam, sun(0)), at2 = K.discOnScreen(cam, sun(2));
        assert.ok(Math.abs(at0[1] - edge) < at0[3] * .1, `${halfH}/${pitch}: ${at0[1]} on ${edge}`);
        assert.ok(at2[1] > edge + 2 * at2[3], 'two degrees up it is clear of the water');
        if (!yaw) dips.push(deg(Math.asin(K.dip(cam))));
    }
    assert.ok(dips[0] < .5 && dips[3] > 4 && dips.every((d, i) => !i || d > dips[i - 1]), dips.join());
    assert.match(read('js/engine/sky.js'), /d = normalize\(vec3\(d\.x, d\.y \+ uDip, d\.z\)\);/, 'and the sky is painted from there');
});

test('the moon is cold silver from the horizon to the top of its way', () => {
    const face = read('js/engine/sky.js').match(/vec3 face = ([^;]+);/)[1], [r, g, b] = face.match(/vec3\(([\d.]+),([\d.]+),([\d.]+)\)/).slice(1).map(Number);
    assert.ok(r < g && g < b && r > .8, 'bright, and cooler than white');
    assert.doesNotMatch(face, /d\.y|mix/, 'its colour does not go by its height');
});

// Build 1493. asp67: "it has a visible dark rim when it rises and stays orange red too long. It
// should convert from a red orange disk to a bright white light."
test('the sun is red-orange on the horizon and white light four degrees up', () => {
    const s = read('js/engine/sky.js'), [lo, hi] = s.match(/float sunHeat\(\) \{ return smoothstep\(([\d.]+), ([\d.]+), uSunDisc\.y\); \}/).slice(1).map(Number);
    const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const num = t => t.split(',').map(Number), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const low = s.match(/float gold = smoothstep\(([\d.]+), ([\d.]+), heat\);\s+vec3 fire = mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), gold\);/);
    const top = s.match(/fire = mix\(fire, vec3\(([^)]+)\), smoothstep\(([\d.]+), ([\d.]+), heat\)\);/);
    const middle = el => { const heat = step(lo, hi, Math.sin(el / 57.29578)); return mix(mix(num(low[3]), num(low[4]), step(+low[1], +low[2], heat)), num(top[1]), step(+top[2], +top[3], heat)); };
    const [r, g, b] = middle(0);
    assert.ok(r > .95 && g < .7 && b < .3, 'red-orange: ' + middle(0));
    assert.ok(middle(4).every(v => v > .92), 'white: ' + middle(4));
    for (let el = 0; el < 6; el += .5) assert.ok(middle(el + .5)[2] >= middle(el)[2] - 1e-9, 'and never back');
});

test('the glow lies over the rim of the sun, so no dark ring stands between the two', () => {
    const s = read('js/engine/sky.js'), glow = s.match(/c \+= uSunDisc\.w\*uDusk\*\([^;]+;/)[0];
    assert.doesNotMatch(glow, /body|disc/, 'not cut out where the disc is');
    assert.ok(s.indexOf(glow) < s.indexOf('c = mix(c, max(c, fire) + '), 'the disc is laid on it, and never darkens it');
});

// Build 1494. asp67: "The shine vanishes a bit too early ... close to the horizon it becomes a flat
// color. The shine should weaken but not vanish."
test('the shine of the sun weakens toward the horizon and does not vanish', () => {
    const s = read('js/engine/sky.js'), light = t => t.split(',').map(Number).reduce((a, b) => a + b, 0);
    const [, near0, near1, wide0, wide1] = s.match(/c \+= uSunDisc\.w\*uDusk\*\(mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), heat\)[^;]*? \+ mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), heat\)/);
    const [, air0, air1, haze0, haze1] = s.match(/return mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), heat_\)\*0\.42[^;]*? \+ mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), heat_\)\*0\.42/);
    // At the rim all four layers of it lie on each other.
    const all = (near, wide, air, haze) => light(near) + light(wide) + .42 * (light(air) + light(haze));
    const low = all(near0, wide0, air0, haze0), high = all(near1, wide1, air1, haze1);
    assert.ok(low < high && low > high * .6, low + ' of ' + high);
    assert.ok(light(wide0) < light(wide1) && light(haze0) < light(haze1), 'and it reaches less far');
    const through = +s.match(/blaze = mix\(([\d.]+), 1\.0, heat\)\*uSunDisc\.w/)[1];
    assert.ok(through >= .5 && through < 1, 'and it comes through the clouds it sets into');
    assert.match(s, /max\(c, fire\) \+ vec3\([^)]+\)\*\(1\.0 - gold\)\*max\(0\.0, 1\.0 - rr\*rr\)/, 'the low disc is brighter in the middle');
});

// Build 1495. asp67: "make it 20% smaller at horizon and then apply a realistic shrink while it
// rises and vice versa when it sets."
test('the sun shrinks as it rises, fastest at first, and stays larger than the moon', () => {
    const size = el => K.sunSize(Math.sin(el / 57.29578)), s = read('js/engine/sky.js');
    for (let el = 0; el < 80; el++) assert.ok(size(el + 1) < size(el) && size(el) - size(el + 1) >= size(el + 1) - size(el + 2) - 1e-9, 'at ' + el);
    assert.ok(size(9) < size(0) * .84, 'where a camera still sees it, not only overhead');
    assert.ok(Math.abs(size(90) / size(0) - .75) < .01 && size(90) > K.MOON_SIZE);
    assert.equal(size(-2), size(0), 'and it sinks at its full size');
    // The shader has the same line, written with a point in every number: a bare 9 does not compile.
    const line = s.match(/float sunSize\(\) \{ return \$\{([^}]+)\} \+ \$\{([^}]+)\}\*exp\(-max\(0\.0, uSunDisc\.y\)\*\$\{([^}]+)\}\); \}/).slice(1);
    const [high, more, fall] = line.map(t => new Function('EngineSky', 'return ' + t)(K));
    for (const n of [high, more, fall]) assert.match(n, /^\d+\.\d+$/);
    for (const el of [0, 5, 30]) assert.ok(Math.abs(+high + more * Math.exp(-Math.sin(el / 57.29578) * fall) - size(el)) < 1e-5);
});

// asp67: "when the sun has set, shortly after, there is a visual jump in the skybox".
test('where the sun hands over to the moon the sky does not jump', () => {
    const s = read('js/engine/sky.js');
    for (const land of LANDS) {
        let last = at(0, land), swaps = 0;
        for (let t = 0.25; t <= 720; t += 0.25) {
            const now = at(t, land);
            if (now.byMoon !== last.byMoon) { swaps++; assert.ok(now.shine === 0 && last.shine === 0, land + ': neither gives any light at ' + t); }
            assert.ok(Math.abs(now.shine - last.shine) < .06, land + ': it comes and goes slowly');
            last = now;
        }
        assert.equal(swaps, 2);
    }
    assert.match(s, /float side = clamp\([^;]*?\)\*uShines, toward = pow\(max\(dot\(a, normalize\(uSunDisc\.xz/, 'the lit side of the clouds goes with that light, the red with the sun');
    assert.match(s, /uniform1f\(U\.uShines, heavens\.shine\)/);
});

// Build 1499, asp67: "the light beam needs to get smaller with the smaller cross-section of the
// disk still above the water. And fainter ... until it completely fades out the moment the disk
// vanishes behind the horizon", and "same just the opposite way around when it rises".
test('the path of light on the water goes by what of the disc still stands above it, and out with it', () => {
    for (const radius of [K.sunSize(0) / (1 + K.SUN_FLAT), K.MOON_SIZE]) {
        const up = part => K.above(part * radius, radius);
        assert.deepEqual({ ...up(1.5) }, { share: 1, wide: 1 }, 'a whole disc: the whole path');
        assert.ok(Math.abs(up(0).share - .5) < 1e-9 && up(0).wide === 1, 'half of it: half the light, still at full width');
        for (let k = 1; k > -1; k -= .05) assert.ok(up(k - .05).share < up(k).share, 'dimmer all the way');
        for (let k = 0; k > -1; k -= .05) assert.ok(up(k - .05).wide < up(k).wide, 'and narrower from the half on');
        for (const k of [-1, -1.2, -5]) assert.deepEqual({ ...up(k) }, { share: 0, wide: 0 }, 'gone with the last sliver');
    }
    // What the card is told, at the setting and at the rising of each.
    const sent = heavens => { const got = {}, gl = new Proxy({}, { get: (_, f) => (u, ...v) => { got[u] = v; } }); K.send(gl, new Proxy({}, { get: (_, n) => n }), heavens, K.colours(heavens, 0, 'summer')); return got.uAbove; };
    for (const land of LANDS) for (const [which, i] of [['sun', 0], ['moon', 2]]) {
        const events = crossings(which, land);
        assert.equal(events.length, 2);
        for (const [s, rising] of events) {
            const out = rising ? -1 : 1, share = t => sent(at(s + out * t, land))[i];
            assert.equal(share(-8), 1, which + ' well up');
            assert.ok(share(0) > .4 && share(0) < .6, which + ' half sunk: ' + share(0));
            assert.equal(share(4), 0, which + ' gone');
        }
    }
    // The path takes both, the glitter goes out as well, and the sea mirrors no halo of a moon that is down.
    assert.match(A.fragment, /on \*= up\.x;\s+if \(on <= 0\.0\) return sea;/);
    assert.match(A.fragment, /float across = dot\(miss, vec2\(-to\.y, to\.x\)\)\/max\(up\.y, 0\.05\)/);
    assert.match(A.fragment, /lightPath\(sea, uSunDisc\.xyz, uAbove\.xy,/);
    assert.match(A.fragment, /lightPath\(sea, uMoonDisc\.xyz, uAbove\.zw,/);
    assert.match(A.fragment, /skyColour\(normalize\(reflect\(-eye,wn\)\*vec3\(1\.0,0\.55,1\.0\)\), uMoonDisc\.w\*uAbove\.z\)/);
});

// Build 1512 (asp67: "apply their light tone to the main lighting of the scene").
const SUNS = { summer: [[0.96, 0.84, 0.66], [0.42, 0.60, 0.79]], desert: [[0.99, 0.82, 0.59], [0.66, 0.71, 0.75]], winter: [[0.74, 0.77, 0.83], [0.60, 0.67, 0.76]] };
const lightAt = (s, land) => { const h = at(s, land); return A.lighting(s, ...SUNS[land], land, REST[1] / h.light[1], h); };
const untinted = f => { const T = A.TINT, was = JSON.stringify(T); for (const l of LANDS) { T[l] = { sun: Object.assign({}, T[l].sun, { share: 0 }), moon: Object.assign({}, T[l].moon, { share: 0, pale: 0 }) }; }
    try { return f(); } finally { Object.assign(T, JSON.parse(was)); } };
const luma = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], plain = l => JSON.parse(JSON.stringify(l));

test('the scene is lit in the tone of what stands in the sky: its colour changes, its brightness and noon do not', () => {
    for (const land of LANDS) {
        for (let s = 0; s < 720; s += 3) {
            const now = lightAt(s, land), was = untinted(() => lightAt(s, land)), h = at(s, land);
            assert.ok(Math.abs(luma(now.key) - luma(was.key)) < 1e-9, land + ' keeps its brightness at ' + s);
            assert.deepEqual(plain(now.fillHigh), plain(was.fillHigh));
            if (!h.byMoon && h.sun.el >= A.TINT.from) assert.deepEqual(plain(now), plain(was), land + ': a high sun is as it was, at ' + s);
        }
        const [day, dusk] = A.daySchedule(land); let low = 0, high = 0;
        for (let s = 0; s < 360; s += 0.5) { const h = at(s, land); if (!low && !h.byMoon && h.sun.el < 3) low = s; if (h.byMoon && h.moon.el > 30 && !high) high = s; }
        assert.ok(low && high, land + ' ' + day + ' ' + dusk);
        const evening = lightAt(low, land).key, before = untinted(() => lightAt(low, land)).key;
        assert.ok(evening[0] / evening[2] > 1.3 * before[0] / before[2], land + ': the low sun is more golden');
        const night = lightAt(high, land).key, blue = untinted(() => lightAt(high, land)).key;
        assert.ok(night[2] / night[0] < 0.8 * blue[2] / blue[0] && night[2] > night[1] && night[1] > night[0], land + ': moonlight is silver, still on the blue side');
    }
    assert.ok(A.TINT.winter.moon.pale > A.TINT.desert.moon.pale && A.TINT.desert.sun.share < A.TINT.summer.sun.share, 'strong where it adds');
});

test('the tint comes and goes without a jump, and nothing is pale by day or while no moon is up', () => {
    for (const land of LANDS) {
        // A jump is a step unlike the one before it; a fast but steady fade is none.
        let worst = 0, when = 0, last = lightAt(0, land), step = [0, 0, 0, 0];
        for (let s = 0.25; s <= 720; s += 0.25) {
            const l = lightAt(s, land), h = at(s, land), now = [0, 1, 2].map(i => l.key[i] - last.key[i]).concat(l.pale - last.pale);
            assert.ok(l.key.every(v => Number.isFinite(v) && v >= 0), land + ' at ' + s);
            now.forEach((v, i) => { const d = Math.abs(v - step[i]); if (d > worst) { worst = d; when = s; } });
            if (h.moon.lit === 0 || l.night === 0) assert.equal(l.pale, 0, land + ' at ' + s);
            last = l; step = now;
        }
        assert.ok(worst < 0.01, land + ': ' + worst.toFixed(4) + ' at ' + when);
    }
    assert.equal(A.lighting(0, ...SUNS.winter, 'winter').pale, 0);
});

test('the colours of the sky never jump, not even where the morning becomes the day', () => {
    for (const land of LANDS) {
        const look = s => { const c = K.colours(at(s, land), lightAt(s, land).night, land); return [...c.hi, ...c.mid, ...c.lo]; };
        let last = look(0), worst = 0, when = 0;
        for (let s = 0.25; s <= 720; s += 0.25) { const now = look(s), d = Math.max(...now.map((v, i) => Math.abs(v - last[i]))); if (d > worst) { worst = d; when = s; } last = now; }
        assert.ok(worst < 0.02, land + ': ' + worst.toFixed(3) + ' in a quarter second, at ' + when);
    }
});

test('lamps, fires and lit windows are not in it: the colour goes before their light is added', () => {
    const src = read('js/engine/atmosphere.js'), pale = src.indexOf('if (uPale > 0.0)');
    assert.ok(pale > src.indexOf('vec3 col = albedo*light') && pale > 0);
    assert.ok(pale < src.indexOf('uFigureFill*contact') && pale < src.indexOf('vec4 localLight=uLocalLights[i]') && pale < src.indexOf('// Lit windows: a building'));
    assert.match(read('js/engine/gamerenderer.js'), /uniform1f\((?:this\.)?prog\.uniforms\.uPale, atmosphere\.pale\)/);
});
