// Overhaul step A7 (build 1205): water and shore. Wet sand above the waterline, foam that
// rolls in, clear shallows, and glitter where the sea mirrors the sun to the eye. All in the
// water branch of the main shader, fed by two more channels of the coast's map; no extra
// pass and no draw more.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function texgen() {
    const scope = { window: {} }; vm.createContext(scope);
    scope.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData(img) { scope.lastImage = img; } }) }) };
    for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', 'js/engine/texgen.js']) vm.runInContext(read(f), scope);
    return { T: scope.window.TexGen, scope };
}
const shader = () => read('js/engine/atmosphere.js');

test('the coast\'s map says how much of a point is water, how far out it lies and how wet the sand is', () => {
    const { T, scope } = texgen(), size = 256;
    T.coastMask(size);
    const px = scope.lastImage.data, coast = T.coastSampler(T.TERRAIN_SEED);
    assert.equal(T.SHORE_DEEP, 60); assert.equal(T.SHORE_WET, 6); assert.equal(T.SHORE_INLAND, 48);
    const clamp = v => Math.max(0, Math.min(1, v));
    let wet = 0, shallow = 0, deep = 0, dry = 0;
    for (let y = 0; y < size; y += 3) for (let x = 0; x < size; x += 3) {
        const u = x / size, v = y / size, i = (y * size + x) * 4;
        const off = Math.max(Math.abs((u - .5) * T.TERRAIN_WORLD), Math.abs((v - .5) * T.TERRAIN_WORLD)) + coast(u, v) - T.TERRAIN_LAND - 3;
        assert.equal(px[i], Math.round(255 * clamp(off / 10)), 'red is the water\'s share, as it always was');
        assert.equal(px[i + 1], Math.round(255 * clamp(off / 60)), 'green: how far out, to sixty units');
        assert.equal(px[i + 2], Math.round(255 * clamp(1 + off / 48)), 'blue: 1 at the waterline, none 48 units inland');
        assert.equal(px[i + 3], 255);
        if (off < -48) { dry++; assert.deepEqual([px[i], px[i + 1], px[i + 2]], [0, 0, 0]); }
        else if (off < 0) { wet++; assert.equal(px[i], 0); assert.ok(off < -47.8 || px[i + 2] > 0); }
        else if (off < 60) shallow++; else { deep++; assert.deepEqual([px[i], px[i + 1], px[i + 2]], [255, 255, 255]); }
    }
    assert.ok(dry > 1000 && wet > 20 && shallow > 200 && deep > 20, 'all four zones are on the map: ' + [dry, wet, shallow, deep]);
});

test('the shader reads the three channels once; the open sea beyond the ground is all water and deep', () => {
    const s = shader();
    assert.match(s, /vec3 coast = uMaterial > 1\.5 && uMaterial < 2\.5 \? vec3\(1\.0\)\s+: \(uMaterial > 0\.5 && uMaterial < 1\.5 \? texture2D\(uCoast,vUv\)\.rgb : vec3\(0\.0\)\);\s+float water = coast\.r;/);
    assert.equal((s.match(/texture2D\(uCoast/g) || []).length, 1);
    // The distances the map was painted with are the ones the shader turns its values back into.
    assert.match(s, /float off=coast\.g\*60\.0;/);
});

test('wet sand: darker above the waterline, to a line that moves with the swash; Simple lighting is untouched', () => {
    const s = shader();
    assert.match(s, /if \(uMaterial > 0\.5 && uMaterial < 1\.5 && coast\.b > 0\.875 && water < 0\.99\) \{\s+swash = 0\.5 \+ 0\.5\*sin\(uTime\*0\.6 \+ waveField\(vWorld\.xz\*0\.07\)\.x\*6\.2832\);\s+wetSand = smoothstep\(0\.34 - 0\.24\*swash, 0\.80, coast\.b\*8\.0 - 7\.0\)\*\(1\.0-water\);\s+albedo \*= 1\.0 - 0\.33\*wetSand;/);
    assert.match(s, /vec3 col = albedo\*light \+ uSky\*uSky\*wetSand\*0\.07;/);
    // The sum for Simple lighting is taken from the plain colour, before any of this.
    assert.ok(s.indexOf('vec3 legacy = base*(uAmbient + uSunColor*sun);') < s.indexOf('float wetSand = 0.0, swash = 0.5;'));
    // Neither the wet sand nor the water's own block changes the plain colour or that sum.
    const wetBlock = s.slice(s.indexOf('float wetSand = 0.0'), s.indexOf('// Contact shading')), seaBlock = s.slice(s.indexOf('if (water > 0.01) {'), s.indexOf('float peak = max(col.r'));
    for (const block of [wetBlock, seaBlock]) { assert.ok(block.length > 200); assert.doesNotMatch(block, /\blegacy\b|\bbase\s*[*+]?=(?!=)/); }
    // In numbers: the wet line reaches further up the beach when the swash is in.
    const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const wetAt = (b, reach) => smooth(0.34 - 0.24 * reach, 0.80, b);
    assert.equal(wetAt(0.05, 0), 0); assert.equal(wetAt(0.05, 1), 0);
    assert.ok(wetAt(0.3, 1) > 0.1 && wetAt(0.3, 0) === 0, 'four units up the beach: wet only when the swash is in');
    assert.equal(wetAt(0.85, 0), 1);
});

test('the shallows are lighter, greener and mirror less; light plays on the bottom close by', () => {
    const s = shader();
    assert.match(s, /float shallow=1\.0-smoothstep\(0\.0,0\.42,coast\.g\);\s+shallow\*=shallow;/);
    assert.match(s, /body=mix\(body,body\*vec3\(1\.24,1\.30,1\.10\)\+vec3\(0\.015,0\.035,0\.025\),shallow\);/);
    assert.match(s, /body\*=1\.0\+0\.55\*shallow\*detail\*smoothstep\(0\.28,0\.52,caustic\);/);
    assert.match(s, /vec3 sea=mix\(body\*mix\(vec3\(1\.0\),vec3\(0\.38,0\.48,0\.65\),uNight\*\(1\.0-0\.6\*uDuskNow\)\),\s+uSkyOn > 0\.5 \? skyColour\([^;]+?\)\*mix\(0\.90,0\.72,uDuskNow\) : uSky\*0\.72,\s+fresnel\*\(uSkyOn > 0\.5 \? 0\.88 : 0\.8\)\*\(1\.0-0\.5\*shallow\)\);/);
    // Out at sea (shallow 0) the colour is what it was: the body is the old one, and the mirror at full.
    assert.match(s, /vec3 body=base\*vec3\(0\.72,0\.96,1\.02\);/);
});

test('glitter: facets of a finer ripple flash where they mirror the sun, on top of the glint the sea always had', () => {
    const s = shader();
    assert.match(s, /float towardSun=max\(dot\(wn,normalize\(eye\+uSunDir\)\),0\.0\);\s+float glint=pow\(towardSun,48\.0\);/);
    assert.match(s, /float flash=pow\(max\(dot\(normalize\(vec3\(-facet\.x,1\.0,-facet\.y\)\),normalize\(eye\+uSunDir\)\),0\.0\),160\.0\);/);
    assert.match(s, /sea \+= calm_\*uShine\*uSunColor\*\(glint\*0\.42 \+ flash\*twinkle\*detail\*0\.85\);/);
    // Flat water mirrors the sun to the eye only from the far side of it, at its height: away from
    // that line nothing flashes, which is why the default view of a noon sea has none.
    const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
    const lobe = (eye, sun) => { const h = norm(eye.map((v, i) => v + sun[i])); return Math.pow(Math.max(h[1], 0), 160); };
    const sun = norm([-0.65, 0.72, 0.36]);
    assert.ok(lobe([-sun[0], sun[1], -sun[2]], sun) > 0.999, 'on the mirror line');
    assert.ok(lobe(norm([0.632, 0.447, 0.632]), sun) < 1e-12, 'the default camera, with the sun behind it');
});

test('foam rolls in toward the beach and laps at the waterline', () => {
    const s = shader();
    assert.match(s, /float nearShore=1\.0-smoothstep\(3\.0,15\.0,off\);/);
    assert.match(s, /float roll=off\*1\.1\+uTime\*0\.9\+waveField\(vWorld\.xz\*0\.045\)\.x\*5\.0\+waveField\(vWorld\.xz\*0\.23\+vec2\(4\.0,9\.0\)\)\.x\*2\.2;/);
    assert.match(s, /float lap=smoothstep\(0\.03,0\.10,water\)\*\(1\.0-smoothstep\(0\.10,0\.24,water\)\)\*\(0\.40\+0\.60\*swash\);/);
    assert.match(s, /col=mix\(col,\(uFillHigh\*0\.85\+uKey\*0\.70\)\*0\.80,foam\*0\.82\);/);
    // A crest keeps its phase: as time goes on it is nearer the beach. About six units from crest
    // to crest, a little under a unit a second.
    const apart = 2 * Math.PI / 1.1, speed = 0.9 / 1.1;
    assert.ok(apart > 5 && apart < 6.5 && speed > 0.7 && speed < 0.95);
    const phase = (off, t) => off * 1.1 + t * 0.9;
    assert.ok(Math.abs(phase(10, 0) - phase(10 - speed * 4, 4)) < 1e-9, 'four seconds later the same crest is ' + (speed * 4).toFixed(1) + ' units further in');
    // No foam on dry sand.
    assert.match(s, /crest\*ragged\*nearShore\*smoothstep\(0\.02,0\.20,water\)\+lap\*\(0\.55\+0\.45\*ragged\)/);
});

test('the foam ribbon is drawn only in Simple lighting, and the reeds stand at the water', () => {
    const r = read('js/engine/gamerenderer.js');
    assert.match(r, /if \(this\._foam && this\.visualStyle === 'classic'\) \{/);
    // The waterline is three units beyond the land's line: reeds from a little above it into the shallows.
    assert.match(r, /const r = radiusAt\(p\[0\], p\[1\], LAND \+ 2 \+ rng\(\) \* 6\), x = r \* p\[0\], z = r \* p\[1\];/);
    // No rule file reads the coast's map.
    for (const f of ['js/terrain.js', 'js/game.js', 'js/simulation/island.js', 'js/simulation/position-rules.js']) assert.doesNotMatch(read(f), /coastMask|SHORE_DEEP|SHORE_WET/, f);
});

// Build 1497. asp67 with three photos: "we have to take a look at the water reflections", and
// "the reflection path narrows the closer the sun/moon get to the horizon".
test('the path of light on the water lies below the sun or the moon and narrows as they sink', () => {
    const s = shader(), body = s.slice(s.indexOf('vec3 lightPath('), s.indexOf('float shadowSample('));
    const wave = +body.match(/wide = h\.y\*([\d.]+)\*mix\(1\.9, 1\.0, close\);/)[1], floor = +body.match(/h\.y = max\(h\.y, ([\d.]+)\);/)[1];
    assert.match(body, /exp\(-0\.5\*across\*across\/\(wide\*wide \+ size\*size\)\)/);
    const sizes = [...s.matchAll(/lightPath\(sea, u(Sun|Moon)Disc\.xyz, uAbove\.(?:xy|zw), ([\d.]+),/g)].map(m => [m[1], +m[2]]);
    assert.deepEqual(sizes.map(m => m[0]), ['Sun', 'Moon'], 'each has its own');
    // Its half width in degrees, for a body this high and water seen this steeply.
    const sin = d => Math.sin(d / 57.29578), width = (el, down, size) => 57.29578 * Math.hypot(wave * Math.max(floor, sin(el) + sin(down)), size);
    for (const [who, size] of sizes) {
        for (const down of [1, 5, 15]) for (let el = 0; el < 20; el++) assert.ok(width(el, down, size) < width(el + 1, down, size), who + ' narrower the lower it stands');
        for (const el of [0, 5, 15]) for (let down = 1; down < 30; down++) assert.ok(width(el, down, size) < width(el, down + 1, size), who + ' and wider toward the viewer');
        assert.ok(width(0, 1, size) < .6, 'on the horizon as narrow as the disc');
        assert.ok(width(0, 5, size) < .9 && width(14, 8, size) > 1.5);
    }
    // Nothing else glitters beside it, and it fades as the body climbs out of sight.
    assert.match(s, /calm_ = max\(uAbove\.x, uAbove\.z\)\*\(1\.0 - max\(sunOn\*gathered\(uSunDisc\.y\), moonOn\*gathered\(uMoonDisc\.y\)\)\);/);
    assert.equal((s.match(/smoothstep\(0\.72, 0\.42, u(Sun|Moon)Disc\.y\)/g) || []).length, 2);
    // The numbers of its line are worked out in the page: each must reach the card with a point.
    const line = s.match(/const vec2 e = vec2\(\$\{([^}]+)\}, \$\{([^}]+)\}\);/).slice(1).map(t => new Function('window', 'return ' + t)({ EngineSky: { PATH: { east: 25 } } }));
    for (const n of line) assert.match(n, /^\d+\.\d{5}$/);
});

// Build 1498, asp67: "when the sun/moon are up in the sky the light scatters enough to evenly
// distribute over the ocean ... first in a wide cone, maybe 5 or 6 times our cone width but faint
// ... then when it gets closer the cone gets more concentrated in angle and illumination".
test('the light gathers on its way down: even, then a wide faint cone, then narrow and bright', () => {
    const s = shader(), sin = d => Math.sin(d / 57.29578);
    const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const [from, to] = s.match(/float gathered\(float y\) \{ return smoothstep\(([\d.]+), ([\d.]+), y\); \}/).slice(1).map(Number);
    const [, wave, spread] = s.match(/wide = h\.y\*([\d.]+)\*mix\(([\d.]+), 1\.0, close\);/).map(Number);
    const [day, night] = s.match(/float faint = mix\(([\d.]+), ([\d.]+), uNight\)\*smoothstep\(0\.45, 0\.12, eye\.y\);/).slice(1).map(Number);
    assert.match(s, /float full = on\*mix\(faint, 1\.0, close\*close\);\s+float shine = full\*\(/);
    const on = el => step(.72, .42, sin(el)), close = el => step(from, to, sin(el));
    // Water seen three degrees below the horizon.
    const width = (el, size) => Math.hypot(wave * (spread + (1 - spread) * close(el)) * (sin(el) + sin(3)), size);
    assert.equal(on(47), 0, 'a high sun lights the whole sea alike');
    for (const [size, faint] of [[.0085, day], [.0055, night]]) {
        const bright = el => on(el) * (faint + (1 - faint) * close(el) ** 2);
        const times = width(25, size) / width(.5, size);
        // By the formula; in the picture, over all the water in view, it was six to seven times.
        assert.ok(times > 5 && times < 12, 'first several times as wide: ' + times);
        assert.ok(bright(25) < .4, 'and faint');
        for (let el = 1; el < 25; el++) {
            assert.ok(width(el, size) < width(el + 1, size), 'narrower all the way down');
            assert.ok(bright(el) >= bright(el + 1), 'and brighter');
        }
        assert.ok(bright(1) > .95);
    }
});

// Build 1503, asp67: "currently it is a flat color, some shine maybe some sparkle".
test('no lit wave is one flat colour, and sparkles come and go within the path', () => {
    const s = shader(), body = s.slice(s.indexOf('vec3 lightPath('), s.indexOf('float shadowSample(')), one = s.slice(s.indexOf('float sparkle('), s.indexOf('vec3 lightPath('));
    // Dark at the foot of a wave, the light's own colour above, whiter than that at the middle of the path.
    assert.match(body, /tone = mix\(foot, light\*1\.15, crest\*\(0\.45 \+ 0\.55\*hit\)\)/);
    assert.match(body, /core = crest\*smoothstep\(0\.10, 0\.75, hit\)/);
    assert.match(body, /sea = mix\(sea, tone, min\(shine, 1\.0\)\) \+ hot\*full\*core\*1\.25;/);
    // All of it goes with the share of the disc above the water and the gathering: nothing glints beside or after it.
    assert.match(body, /full = on\*mix\(faint, 1\.0, close\*close\)/);
    const [low, more] = body.match(/float many = uSparkle\*full\*\(([\d.]+) \+ ([\d.]+)\*still\)\*smoothstep\(0\.02, 0\.30, still\);/).slice(1).map(Number);
    assert.ok(low > 0 && low + more < 1, 'never every cell at once');
    assert.doesNotMatch(body.slice(body.indexOf('float aside'), body.indexOf('float many')), /grad/, 'a ripple does not cut a sparkle in two');
    // Each starts from nothing and is out again before its place is given to another.
    const [up, off, full] = one.match(/smoothstep\(0\.0, ([\d.]+), age\)\*smoothstep\(([\d.]+), ([\d.]+), age\)/).slice(1).map(Number);
    assert.ok(up <= full && full < off && off < 1);
    // The moon's stay silver: only its own light goes in, and white.
    assert.match(s, /lightPath\(sea, uMoonDisc\.xyz, uAbove\.zw, [\d.]+, eye, grad, sparks, grain, far_, vec3\(0\.74,0\.83,0\.96\)/);
    // Less motion asked for: no blinking.
    assert.match(read('js/engine/gamerenderer.js'), /uSparkle, this\._reducedMotion \? 0 : 1\)/);
});

// Build 1504, asp67: sparkles "much much smaller and 50% faster and 33% less frequent", and a
// reflection with "as much glow as the sun / moon, alas it is a reflection copy of it".
test('sparkles are a pixel or so, quick and rare, and the path glows as the disc above it does', () => {
    const s = shader(), one = s.slice(s.indexOf('float sparkle('), s.indexOf('vec3 lightPath(')), body = s.slice(s.indexOf('vec3 lightPath('), s.indexOf('float shadowSample('));
    // Build 1503 had a rate of 1.1 + 1.5 and a share of 0.12 + 0.63: half as fast again, and of the
    // flashes in a second a third fewer.
    const [slow, more] = one.match(/life = uTime\*\(([\d.]+) \+ ([\d.]+)\*own\)/).slice(1).map(Number), [low, high] = body.match(/full\*\(([\d.]+) \+ ([\d.]+)\*still\)/).slice(1).map(Number);
    assert.ok(Math.abs(slow / 1.1 - 1.5) < .01 && Math.abs(more / 1.5 - 1.5) < .01);
    for (const r of [low / .12, high / .63]) assert.ok(Math.abs(r * 1.5 - .67) < .01, 'a third fewer: ' + r * 1.5);
    // Half as bright within a pixel of its middle, whatever the size of the picture.
    assert.match(one, /off \*= vec2\(8\.0, 5\.0\)\/clamp\(uPixel, 0\.24, 0\.60\);/);
    const fall = +one.match(/exp\(-d\*([\d.]+)\)/)[1];
    assert.ok(Math.sqrt(Math.log(2) / fall) < 1);
    // The glow is not a second recipe: the sky and the sea call the same one, and only the sky's file has it.
    assert.match(body, /\(sun \? sunGlow\(off_\) : moonGlow\(cos\(min\(off_, 1\.5\)\)\)\)/);
    const sky = read('js/engine/sky.js');
    for (const glow of ['sunGlow', 'moonGlow']) {
        assert.equal(sky.split('vec3 ' + glow + '(').length, 2, glow);
        assert.ok(sky.split(glow + '(').length > 2, 'the sky takes it too');
        assert.doesNotMatch(read('js/engine/atmosphere.js'), new RegExp('vec3 ' + glow));
    }
    assert.match(body, /sea \+= full\*/, 'and it goes out with the disc');
    // The two sizes of wave that are blended meet: a step has one place and one drift, whoever asks for it.
    assert.match(s, /float facets\(vec2 q, vec2 step_\)/);
    assert.match(s, /facets\(q, i\), facets\(q, vec2\(j\.x, i\.y\)\), f\.x\), mix\(facets\(q, vec2\(i\.x, j\.y\)\), facets\(q, j\), f\.x\), f\.y\)/);
});

// Builds 1505 and 1506, asp67 with pictures: "blocky ... only at maximal zoom and the camera as close
// as it gets they look right". So the shape of a lit wave is held here, not its size.
test('a lit wave is a flat streak at every zoom, tilt, distance and size of screen', () => {
    const s = shader(), one = s.slice(s.indexOf('float glints('), s.indexOf('float gathered('));
    assert.match(one, /px = dist\*clamp\(uPixel, 0\.24, 0\.60\)\*0\.001, tall = 0\.62\*max\(flat_, 0\.01\);/);
    const [near, far] = one.match(/high = max\(0\.0, log2\(mix\(([\d.]+), ([\d.]+), smoothstep\(0\.10, 0\.03, flat_\)\)\*px\/tall\)\);/).slice(1).map(Number);
    const times = +one.match(/lod = vec2\(max\(0\.0, log2\(([\d.]+)\*exp2\(high\)\*tall\/1\.5\)\), high\)/)[1];
    const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (const lines of [720, 900, 1440, 2160]) for (const half of [10, 34, 70, 150, 260, 520]) for (const down of [.02, .05, .12, .25, .45, .7]) {
        const pixel = Math.min(.6, Math.max(.24, 349 / lines)) * .001 * half / Math.tan(10 / 57.29578), tall = .62 * down;
        const high = Math.max(0, Math.log2((near + (far - near) * step(.10, .03, down)) * pixel / tall)), wide = Math.max(0, Math.log2(times * 2 ** high * tall / 1.5));
        const w = 1.5 * 2 ** wide, h = tall * 2 ** high, at = [lines, half, down].join(' ');
        assert.ok(w / h >= 7.9, 'flat: ' + at + ' ' + w / h);
        assert.ok(h / pixel >= Math.min(near, far) - .01, 'and high enough not to flicker: ' + at);
    }
    // As much of the path is lit where two sizes blend as where there is one.
    assert.match(one, /even = f\*f \+ \(1\.0 - f\)\*\(1\.0 - f\);\s+return 0\.5 \+ \(both - 0\.5\)\/sqrt\(even\.x\*even\.y\);/);
    // The soft edge of a close-up makes a ring of dots of a point: no sparkles there.
    assert.match(s, /full \*= smoothstep\(1\.4, 0\.4, uLensBlur\.z\*min\(1\.0, soft\)\*min\(1\.0, soft\)\);\s+float many = uSparkle\*full/);
    assert.match(read('js/engine/gamerenderer.js'), /uLensBlur, this\._focusNow == null \? lens\.line : this\._focusNow, lens\.band,\s+this\._postAble\(\) \? lens\.blur \* this\._focusAmount\(\)/);
});
