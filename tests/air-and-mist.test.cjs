// Overhaul step A8 (build 1191): the air between the eye and what it looks at, and the fog
// of war drawn as mist. The sky itself is not built: the camera looks down by ten degrees
// or more with a field of view of twenty, so the horizon never enters the picture.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function atmosphere() {
    const scope = { window: {} }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(read('js/engine/sky.js'), scope);
    vm.runInContext(read('js/engine/atmosphere.js'), scope);
    return scope.window.EngineAtmosphere;
}
const SUN = [1.0, 0.95, 0.85], SKY = [0.42, 0.62, 0.86];

test('the air has the hour\'s colour: the sky lifted by day, the night\'s own blue by night, and less of it', () => {
    const A = atmosphere(), P = A.AIR;
    const noon = A.lighting(A.previewTime('summer', 'noon'), SUN, SKY, 'summer');
    const night = A.lighting(A.previewTime('summer', 'night'), SUN, SKY, 'summer');
    assert.equal(noon.air.length, 4);
    assert.equal(noon.night, 0);
    // By day: between the sky and the tone, by the lift.
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(noon.air[i] - (noon.sky[i] + (P.tone[i] - noon.sky[i]) * P.lift)) < 1e-12);
    assert.ok(noon.air.slice(0, 3).every((v, i) => v > noon.sky[i]), 'lighter than the sky it is made of');
    assert.equal(noon.air[3], P.amount);
    // By night: nearly the night sky itself, dark, and thinner.
    assert.equal(night.night, 1);
    assert.equal(night.air[3], P.nightAmount);
    assert.ok(night.air[3] < noon.air[3]);
    assert.ok(Math.max(...night.air.slice(0, 3)) < 0.3 && night.air[2] > night.air[0], 'dark and blue');
    // Through dusk it goes from one to the other without a jump.
    let last = noon.air;
    for (let s = A.previewTime('summer', 'noon'); s <= A.previewTime('summer', 'night'); s += 3) {
        const air = A.lighting(s, SUN, SKY, 'summer').air;
        assert.ok(air.every((v, i) => Math.abs(v - last[i]) < 0.05), 'at ' + s + ' s');
        last = air;
    }
});

test('the air thickens with how many times farther a thing is than what the camera looks at', () => {
    const src = read('js/engine/atmosphere.js'), A = atmosphere();
    assert.match(src, /float beyond = max\(0\.0, vDepth\/max\(1\.0,uAirDist\.x\) - 1\.0\);/);
    assert.match(src, /col = mix\(col, uAir\.rgb, uAir\.a\*\(1\.0-exp\(-beyond\*uAirDist\.y\)\)\*\(1\.0-uUnlit\)\*uAtmosphere\);/);
    // None at the point looked at or nearer, most of the amount at three times the distance, never more than the amount.
    const of = times => A.AIR.amount * (1 - Math.exp(-Math.max(0, times - 1) * A.AIR.rate));
    assert.equal(of(0.5), 0);
    assert.equal(of(1), 0);
    assert.ok(of(1.56) > 0.08 && of(1.56) < 0.16, 'the far edge of the ordinary view: about a tenth, ' + of(1.56).toFixed(3));
    assert.ok(of(3.5) > 0.24 && of(3.5) < A.AIR.amount, 'the far edge of a low shot');
    assert.ok(of(100) <= A.AIR.amount);
    // It comes before the far fade into the sky, and the renderer gives it the look-at distance.
    const fade = src.indexOf('gl_FragColor = vec4(mix(col,uSkyOn > 0.5 ? skyColour(vec3(-eye.x,0.0,-eye.z))*(1.0-0.15*uAtmosphere) : uSky,haze),alpha*uAlpha*vInst.a);');
    assert.ok(fade > 0 && src.indexOf('uAir.a*(1.0-exp(') < fade);
    const r = read('js/engine/gamerenderer.js');
    assert.match(r, /gl\.uniform4fv\((?:this\.)?prog\.uniforms\.uAir, atmosphere\.air \|\| \[0, 0, 0, 0\]\);/);
    assert.match(r, /gl\.uniform2f\((?:this\.)?prog\.uniforms\.uAirDist, cam\.dist \|\| 1, atmosphere\.airRate \|\| 0\);/);
    assert.equal(A.lighting(0, [1, 1, 1], [0.5, 0.6, 0.8], 'summer').airRate, A.AIR.rate);
    assert.match(r, /tanHalf, aspect, dist,/, 'the camera carries that distance');
});

test('the fog of war is drawn as mist: it drifts, it is darker by night, and it gives nothing away', () => {
    const src = read('js/engine/atmosphere.js'), r = read('js/engine/gamerenderer.js');
    const block = src.slice(src.indexOf('if (uMist > 0.5) {'), src.indexOf('vec3 base = t.rgb * uTint;'));
    assert.match(block, /waveField\(q \+ uTime\*vec2\([\d.]+,[\d.]+\)\)\.x\*0\.62 \+ waveField\(q\*2\.4 - uTime\*vec2\([\d.]+,[\d.]+\)\)\.x\*0\.38/, 'two fields drifting across each other');
    // Darker by night, and grey, not a black sheet (build 1484); a third darker still since build
    // 1495 (asp67, on a summer night that was too bright: "softer moon, darker fog").
    const nights = [...block.matchAll(/mix\(vec3\(1\.0\), vec3\(([\d.,]+)\), uNight\)/g)].map(m => m[1].split(',').map(Number));
    assert.equal(nights.length, 2, 'the thick fog and the plain one of Low');
    for (const v of nights) for (const c of v) assert.ok(c > 0.3 && c < 0.45, 'night ' + v);
    // The ghost light (build 1481): blue, never green, made of place, time and the fog's own
    // thickness, so it tells nothing of what lies under it; Low keeps the plain mist.
    assert.match(block, /if \(uMist > 1\.5\) \{/);
    const [, deep, pale] = block.match(/vec3 ghost = mix\(vec3\(([\d.,]+)\), vec3\(([\d.,]+)\)/).map(v => v.split(',').map(Number));
    for (const c of [deep, pale]) assert.ok(c[2] > c[1] * 1.4 && c[1] > c[0], 'blue before green before red');
    const light = block.slice(block.indexOf('float n = '), block.indexOf('// The bank lies over'));
    assert.ok(light.length > 400);
    assert.doesNotMatch(light, /texture2D|uTex|vLit|t\.rgb/, 'nothing of the land goes into the glow');
    // It lies only over land nobody has seen (build 1483; asp67 saw it over explored land too),
    // told by how thick the fog is drawn there, and at half of its first strength.
    const [, from, to] = block.match(/float unseen = smoothstep\(([\d.]+), ([\d.]+), t\.a\);/).map(Number);
    // Since build 1484 the fog under it is light. The light is still worked out over the dark
    // mist it was approved on, and what it adds there is added here (.913: that mist's .83 of
    // thickness against today's .91), and as much of it where the fog is thin.
    assert.match(block, /t\.rgb = fog \+ 0\.5\*unseen\*0\.913\/thin\*\(sqrt\(haunted\/\(1\.0 \+ 0\.35\*haunted\)\) - sqrt\(lit\/\(1\.0 \+ 0\.35\*lit\)\)\);/);
    const fog = { window: {}, FogOfWarManager: class {} }; vm.createContext(fog); vm.runInContext(read('js/fog-display.js'), fog);
    for (const [who, tone] of Object.entries(fog.FogOfWarManager.FOG_TONES)) {
        const unseen = tone.unexplored[3] / 255, seen = tone.explored[3] / 255;
        // A spectator looks through a thinner fog and has about half of the light, as before.
        const part = Math.min(1, Math.max(0, (unseen - from) / (to - from))), glow = part * part * (3 - 2 * part);
        assert.ok(who === 'player' ? glow === 1 : glow > 0.45 && glow < 0.65, who + ': over unseen land ' + glow);
        // The fog's edge is soft: on the line between the two it is half of each. The bank's own
        // thickening comes after, so it cannot carry the light across.
        assert.ok((unseen + seen) / 2 < from, who + ': none from the line on');
    }
    assert.ok(block.indexOf('float unseen') < block.indexOf('t.a = min('));
    // Drifting sheets, not a surface (build 1485; asp67: "like a solid snow cover"): nothing in
    // the fog's own colour comes from a slope and the light on it.
    const body = block.slice(block.indexOf('vec2 lean = '), block.indexOf('// What the ghost light is measured on:'));
    assert.ok(body.length > 900);
    assert.doesNotMatch(body, /uSunDir|\bup\b|texture2D|billow/);
    const paces = [...body.matchAll(/uTime\*vec2\(-([\d.]+),[\d.]+\) \+ [\d.]+\)/g)].map(m => Number(m[1])), sizes = [...body.matchAll(/\)\*vec2\(([\d.]+),[\d.]+\)/g)].map(m => Number(m[1]));
    assert.equal(paces.length, 4); assert.equal(sizes.length, 4);
    const speed = paces.map((v, i) => v / sizes[i]);
    for (let i = 1; i < 4; i++) assert.ok(speed[i] > speed[i - 1], 'the higher sheet drifts faster: ' + speed);
    // Between them it is thin enough to see ground through, and never open. What stands there is
    // not drawn, and the ground does not show where it stands (the next check), so a thin spot
    // gives nothing away.
    const least = Number(block.match(/float thin = mix\(([\d.]+), 1\.04, dense\);/)[1]);
    assert.ok(least >= 0.5 && least < 0.8, 'at its thinnest ' + least);
    assert.match(src, /if \(uClutterFog > 0\.5\) ground \*= step\(0\.5, texture2D\(uClutterVisibility, vWorld\.xz\/uClutterMapSize \+ 0\.5\)\.a\);/);
    assert.match(block, /t\.a = min\(1\.0, t\.a\*\(1\.0 \+ 0\.16\*bank\)\);/);
    assert.deepEqual(block.match(/t\.a\s*[-*+/]?=[^;=]+;/g), ['t.a *= thin;', 't.a = min(1.0, t.a*(1.0 + 0.16*bank));']);
    assert.match(block, /bank = 2\.2\*\(1\.0 - t\.a\)\*dense;/, 'torn at the edge by thickening');
    // Only the fog's plane is mist, and the flag is sent like the others: when it changes.
    assert.match(r, /tex: this\._fogTex, tint: this\.WHITE, mist: true,/);
    assert.equal((r.match(/mist: true/g) || []).length, 1);
    assert.match(r, /const ms = obj\.mist \? \(this\.graphicsQuality === 'low' \? 1 : 2\) : 0;\s+if \(ms !== mist\) \{ gl\.uniform1f\(U\.uMist, ms\); mist = ms; \}/);
    // Its edge is wider, and that is the display's business, not the rules'.
    assert.match(read('js/fog-display.js'), /FogOfWarManager\.FEATHER_WORLD = 8;/);
    assert.doesNotMatch(read('js/fogofwar.js'), /FEATHER/);
});
