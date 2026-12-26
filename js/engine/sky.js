// The sky, and where the sun and the moon stand in it (build 1482). The light had travelled
// since build 1192, but nobody saw what it came from: the ground ended in one flat colour.
// Now the sun goes down in the west, the sky burns with it until the last sliver is gone,
// and after a dark while the moon comes up in the east. The sea mirrors what is there.
//
// asp67 on the path (23 December 2026): "make it a straight line and not like current rise
// vertically and once full rissen change direction", and: "on the equator the sun rises
// verticall + 23,44° earth tilt ... so the sun rises verticall with an offset of roughly
// +30°". A body therefore stays in one plane through the eye, a great circle, which every
// camera sees as a straight line, whatever way it looks.
//
// Drawn on Balanced and High in the Atmospheric and Cinematic styles. Low has the path of
// the light but no sky; Simple lighting is what it was before.
(function () {
    const RAD = Math.PI / 180;
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const step = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    const EngineSky = {};

    // The colours of the air by the hour, per land: high in the sky, the band above the
    // horizon, the horizon itself.
    const SKY = {
        summer: { day: [[.25, .47, .80], [.47, .66, .87], [.76, .86, .94]], dusk: [[.17, .17, .36], [.50, .23, .27], [.66, .29, .115]], night: [[.020, .036, .090], [.040, .070, .150], [.085, .135, .235]] },
        desert: { day: [[.30, .52, .78], [.60, .70, .78], [.90, .86, .76]], dusk: [[.21, .17, .33], [.55, .26, .22], [.70, .34, .12]], night: [[.024, .032, .080], [.058, .066, .135], [.120, .130, .205]] },
        winter: { day: [[.42, .55, .72], [.62, .72, .83], [.82, .87, .92]], dusk: [[.22, .24, .43], [.52, .29, .36], [.68, .37, .22]], night: [[.028, .046, .100], [.065, .100, .180], [.120, .175, .275]] }
    };
    // Morning is the clearer of the two: rose and pale gold where the evening burns orange.
    const ROSE = [[.22, .29, .52], [.56, .38, .52], [.76, .49, .40]];
    // The glow in the air on the side where the sun or the moon stands.
    const GLOW = { day: [.20, .17, .10], dusk: [.24, .11, .01], night: [.045, .065, .105] };

    // The one line both bodies travel. East is +x on the map (0 degrees), south +z (90).
    // east: the bearing where they rise; they set right opposite. tilt: how far the line
    // leans from the upright, in degrees, from the horizon on.
    // pace: degrees a second near the horizon. They keep it for as long as a camera can see
    // them and only hurry once they are far above every picture.
    // dark: seconds between the end of the sun and the moon; early: how long before the sun
    // the moon is gone again.
    EngineSky.PATH = { east: 25, tilt: 30, pace: .22, dark: 46, early: 40 };
    // The light need not climb as high as its body, or shadows would vanish at noon, and it
    // may not sink as low, or they would never end (EngineAtmosphere.SUN.low). Its bearing
    // holds for hold seconds, while the disc is in the picture and hardly turns either, and
    // is up to its full, steady rate ramp seconds later.
    EngineSky.LIGHT = { hold: 12, ramp: 48 };

    // How far along its line, in degrees, a body is that rose `since` seconds ago and stays
    // up for `span`: 0 where it rises, 180 where it sets, and on in both directions.
    EngineSky.along = (since, span) => {
        const half = span / 2, v = EngineSky.PATH.pace, early = k => v * k + (k > 0 ? (90 - v * half) * Math.pow(k / half, 4) : 0);
        return since < half ? early(since) : 180 - early(span - since);
    };
    // The sun's disc, from its middle to its rim, in radians: .56 of a degree on the horizon. Its
    // halo and the bloom's mask go by this.
    // It is largest on the horizon and shrinks on its way up, fastest at first, by a
    // quarter in all. fall: how fast, by the sine of its height
    // (build 1495, asp67: "20% smaller at horizon and then apply a realistic shrink while it rises").
    EngineSky.SUN_SIZE = { low: .0098, high: .00735, fall: 9 };
    EngineSky.sunSize = y => { const S = EngineSky.SUN_SIZE; return S.high + (S.low - S.high) * Math.exp(-Math.max(0, y) * S.fall); };
    // The moon's, from its middle to its rim (asp67: 60% of the sun of build 1487,
    // and a fifth less since build 1496, as the sun had become). Its halo goes by it.
    EngineSky.MOON_SIZE = .00588;
    // Low over the sea the thick air presses the sun's disc flat, by this much on the horizon.
    EngineSky.SUN_FLAT = .17;
    // What of a disc still stands above the water (build 1499). y: the sine of its middle's height,
    // radius: from its middle to its upper rim. share: how much of its face, 0 to 1. wide: how wide it
    // is at the waterline, against its full width: all of it until half has sunk, then less and less.
    EngineSky.above = (y, radius) => {
        const k = clamp(y / radius, -1, 1), chord = Math.sqrt(1 - k * k);
        return { share: 1 - (Math.acos(k) - k * chord) / Math.PI, wide: k < 0 ? chord : 1 };
    };
    const halo = k => (k / EngineSky.MOON_SIZE ** 2).toFixed(1);   // an exponent: the narrower the higher
    EngineSky.place = degrees => {
        const P = EngineSky.PATH, a = degrees * RAD, t = P.tilt * RAD, e = P.east * RAD;
        const x = Math.cos(a), y = Math.sin(a) * Math.cos(t), z = Math.sin(a) * Math.sin(t);
        return [x * Math.cos(e) - z * Math.sin(e), y, x * Math.sin(e) + z * Math.cos(e)];
    };
    // How far round the light has turned from the east, 0 to 180.
    const turned = (since, span) => {
        const L = EngineSky.LIGHT, half = span / 2, full = 90 / (half - L.hold - L.ramp / 2);
        const early = k => k < L.hold + L.ramp ? full * Math.max(0, k - L.hold) ** 2 / (2 * L.ramp) : full * (k - L.hold - L.ramp / 2);
        const s = clamp(since, 0, span);
        return s < half ? early(s) : 180 - early(span - s);
    };

    // Everything that stands in the sky at this hour. rest: where the light has always stood
    // at noon, and still does. lit: how much light a body gives. Neither gives any while they
    // hand over, so the shadows change sides without anyone seeing them jump.
    EngineSky.heavens = (seconds, theme, rest) => {
        const [day, dusk, night, dawn] = EngineAtmosphere.daySchedule(theme), P = EngineSky.PATH;
        const t = ((seconds + day / 2) % 720 + 720) % 720;
        const set = day + dusk / 2, up = day + dusk + night + dawn / 2 - 720, rises = set + P.dark, sets = up + 720 - P.early;
        const byMoon = t > set + P.dark / 2 && t < up + 720 - P.early / 2;
        const now = t > (set + up + 720) / 2 ? t - 720 : t;                 // the sun's own clock, from its rise to its set
        const body = (since, span, from, to) => { const dir = EngineSky.place(EngineSky.along(since, span)), el = Math.asin(dir[1]) / RAD; return { dir, el, lit: step(from, to, el) }; };
        const sun = body(now - up, set - up, -.9, 2.6), moon = body(t - rises, sets - rises, 0, 4.5);
        // The light: the same way round, and through the place it has always had at noon.
        const S = EngineAtmosphere.SUN, high = Math.asin(rest[1] / Math.hypot(rest[0], rest[1], rest[2])), low = Math.min(high, S.low * RAD);
        const w = (byMoon ? turned(t - rises, sets - rises) : turned(now - up, set - up)) * RAD, noon = Math.atan2(rest[2], rest[0]) - (P.east + 90) * RAD;
        const az = P.east * RAD + w + (byMoon ? 0 : noon * Math.sin(w) ** 2), el = low + (high - low) * Math.sin(w);
        return { sun, moon, byMoon, light: [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)],
            shine: byMoon ? moon.lit : step(-2.6, -.3, sun.el), dawn: t > day + dusk + night / 2 || t < day / 2 ? 1 : 0 };   // until noon (build 1512): the day begins with the sun 6 to 9 degrees up, and there the sky jumped from rose to orange
    };
    // The burning hour: it gathers while the sun comes down, holds until only the last
    // sliver of the disc is left, and goes out with it; a dim red stays for a while.
    EngineSky.burning = el => step(15, 6.5, el) * (.50 * step(-10, -.6, el) + .50 * step(-1.8, -.25, el));
    // night: 0 by day to 1, as the atmosphere has it.
    EngineSky.colours = (heavens, night, theme) => {
        const S = SKY[theme] || SKY.summer, dusk = EngineSky.burning(heavens.sun.el), dawn = heavens.dawn;
        const at = i => mix(mix(S.day[i], S.night[i], night), dawn ? mix(S.dusk[i], ROSE[i], .72) : S.dusk[i], dusk);
        const glow = mix(mix(GLOW.day, GLOW.night, night), GLOW.dusk, dusk).map((v, i) => v * (dawn ? [.72, 1.0, 3.2][i] * dusk + 1 - dusk : 1) * heavens.shine);
        return { hi: at(0), mid: at(1), lo: at(2), glow, dusk, dawn };
    };

    // One description of the sky, read by the sky itself, by the sea that mirrors it and by
    // the haze the far sea goes into, so the three always agree where they meet.
    EngineSky.glsl = `
        uniform vec3 uSkyHi, uSkyMid, uSkyLo, uSkyGlow;
        uniform float uDuskNow;
        uniform vec4 uSunDisc, uMoonDisc;   // where each stands; w: how much of it there is
        uniform vec4 uAbove;                // what of each stands above the water (EngineSky.above): sun share, width, moon share, width
        uniform vec2 uBody;                 // the bearing of the one that shines
        // How far the sun has burnt through the thick air: 0 as a red-orange disc on the horizon, 1 a few
        // degrees up, as white light. Its disc and its glow go by this together.
        float sunSize() { return ${EngineSky.SUN_SIZE.high.toFixed(5)} + ${(EngineSky.SUN_SIZE.low - EngineSky.SUN_SIZE.high).toFixed(5)}*exp(-max(0.0, uSunDisc.y)*${EngineSky.SUN_SIZE.fall.toFixed(2)}); }      // EngineSky.sunSize
        float sunHeat() { return smoothstep(0.004, 0.066, uSunDisc.y); }
        // What each gives the air round it, off_ away from its middle (an angle). The sea copies the very
        // same onto its path of light (build 1504).
        vec3 sunGlow(float off_) {
            float heat_ = sunHeat();
            return mix(vec3(0.80,0.33,0.07), vec3(0.62,0.50,0.32), heat_)*0.42*exp(-max(0.0, off_ - 1.06*sunSize())*26.0) + mix(vec3(0.62,0.20,0.03), vec3(0.62,0.44,0.20), heat_)*0.42*exp(-off_*6.0);
        }
        // near_: the cosine of that angle.
        vec3 moonGlow(float near_) { return vec3(0.16,0.20,0.27)*(0.45*pow(near_, ${halo(.061)}) + 0.9*pow(near_, ${halo(.61)})); }
        // moon: how much of the moon's halo. The sea mirrors only what the disc above it still gives.
        vec3 skyColour(vec3 d, float moon) {
            float h = max(d.y, 0.0);
            vec3 c = mix(mix(uSkyLo, uSkyMid, smoothstep(0.0, 0.085, h)), uSkyHi, smoothstep(0.035, 0.30, h));
            vec2 a = normalize(d.xz + vec2(1e-5)), s = uBody;
            float round_ = max(dot(a, s), 0.0);
            float away = 1.0 - smoothstep(-0.55, 0.75, dot(a, normalize(uSunDisc.xz + vec2(1e-5))));
            c = mix(c, dot(c, vec3(0.34,0.46,0.20))*mix(vec3(1.10,0.96,1.32), vec3(0.74,0.86,1.50), smoothstep(0.0,0.16,h)), 0.86*away*uDuskNow);
            c += uSkyGlow*(round_*round_*round_*exp(-h*11.0)*0.42);
            float near_ = max(dot(d, uSunDisc.xyz), 0.0);
            // Its glow in the air: tight and golden at the rim, wide and orange beyond, lying flatter than
            // it is high, as haze over water does.
            float off_ = length(vec2(acos(min(near_, 1.0)), (d.y - uSunDisc.y)*0.9));
            float heat_ = sunHeat();
            c += uSunDisc.w*sunGlow(off_);
            c += moon*moonGlow(max(dot(d, uMoonDisc.xyz), 0.0));
            // At dusk the sky keeps its deep colour round the sun and leaves the white to it.
            c /= 1.0 + 1.25*uDuskNow*(1.0 - 0.8*heat_*uSunDisc.w*exp(-off_*6.0))*max(0.0, max(c.r, max(c.g, c.b)) - 0.68 - 0.26*uSunDisc.w*exp(-off_*8.0));
            return c;
        }
        vec3 skyColour(vec3 d) { return skyColour(d, uMoonDisc.w); }`;

    const VERT = `
        attribute vec2 aPosition;
        uniform float uFrom;      // the lowest line of the picture where there is sky
        varying highp vec2 vAt;
        void main() { vAt = vec2(aPosition.x, mix(uFrom, 1.0, aPosition.y)); gl_Position = vec4(vAt, 0.9999, 1.0); }`;
    const FRAG = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying highp vec2 vAt;
        uniform vec3 uRight, uUp, uFwd;
        uniform float uTime, uNight, uDusk, uDawn, uDip, uShines;
        ${EngineSky.glsl}
        float hash(vec2 p) { p = fract(p*vec2(.1031,.11369)); p += dot(p, p.yx+19.19); return fract((p.x+p.y)*p.x); }
        float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.)), f.x), f.y);
        }
        // The same, but closed into a ring: after turn cells it is where it began. The clouds and
        // the stars lie round the whole horizon, and a bearing starts again in the north; without
        // the ring they were cut there from the horizon up (build 1483, asp67: "Sky has a seam").
        float ring(vec2 p, float turn) {
            vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            float l = mod(i.x, turn), r = mod(i.x + 1.0, turn);
            return mix(mix(hash(vec2(l, i.y)), hash(vec2(r, i.y)), f.x), mix(hash(vec2(l, i.y+1.)), hash(vec2(r, i.y+1.)), f.x), f.y);
        }
        // turn: a multiple of ten, so that every size of billow goes round a whole number of times.
        float puffs(vec2 p, float turn) { return ring(p, turn)*.52 + ring(p*2.1+7.3, turn*2.1)*.26 + ring(p*4.3+1.7, turn*4.3)*.14 + ring(p*8.9, turn*8.9)*.08; }
        // Where d lies on a disc of this radius round c: xy across and up, z the distance (1 = its rim).
        vec3 onDisc(vec3 d, vec3 c, float radius) {
            vec3 r = normalize(cross(vec3(0.,1.,0.), c)), u = cross(c, r);
            vec2 p = vec2(dot(d, r), dot(d, u))/radius; if (dot(d, c) < 0.0) p += 99.0; return vec3(p, length(p));   // not on the far side of the sky
        }
        void main() {
            vec3 d = normalize(uFwd + uRight*vAt.x + uUp*vAt.y);
            d = normalize(vec3(d.x, d.y + uDip, d.z));      // from the horizon that is seen (EngineSky.dip)
            vec3 c = skyColour(d);
            float az = atan(d.x, d.z)/6.2831853, el = max(d.y, 0.0);      // az: once round is 1
            float body = 0.0, heat = sunHeat(), blaze = 0.0;
            // The sun: large and low, gold above and red where the thick air is.
            if (uSunDisc.w > 0.0) {
                // Low over the sea the air bends its light: the disc sinks into itself, and its lower
                // rim trembles in thin layers.
                float low = smoothstep(0.075, -0.01, uSunDisc.y), sea_ = smoothstep(0.045, 0.0, d.y);
                vec3 p = onDisc(d, uSunDisc.xyz, sunSize());
                p.y *= 1.0 + ${EngineSky.SUN_FLAT.toFixed(2)}*low;
                p.x += (noise(vec2(d.y*520.0, uTime*.35)) - .5)*0.055*sea_;
                float rr = length(p.xy), soft = smoothstep(.03, .10, uSunDisc.y);
                float disc = 1.0 - smoothstep(0.975 - .16*soft, 1.012 + .02*soft, rr);
                // The air right round the disc burns with it, and lies over the disc too: with the glow
                // only outside, it was brighter than the rim and drew a dark ring (build 1493).
                float out_ = max(0.0, rr - 1.0);
                c += uSunDisc.w*uDusk*(mix(vec3(.32,.16,.03), vec3(.17,.12,.06), heat)*exp(-out_*mix(2.2, 3.4, heat)) + mix(vec3(.15,.07,.01), vec3(.15,.11,.06), heat)*exp(-out_*.9));
                // Red-orange on the horizon with a brighter middle, gold a finger's breadth above it, then white.
                float gold = smoothstep(0.0, 0.5, heat);
                vec3 fire = mix(vec3(1.0,0.60,0.18), vec3(1.0,0.90,0.54), gold);
                fire = mix(fire, vec3(1.0,0.995,0.95), smoothstep(0.3, 1.0, heat));
                c = mix(c, max(c, fire) + vec3(0.0,0.20,0.18)*(1.0 - gold)*max(0.0, 1.0 - rr*rr), disc*uSunDisc.w); body = disc*uSunDisc.w;
                blaze = mix(.62, 1.0, heat)*uSunDisc.w*exp(-out_*1.3);      // where its light comes through a cloud: weaker when low, never gone
            }
            if (uMoonDisc.w > 0.0) {
                vec3 p = onDisc(d, uMoonDisc.xyz, ${EngineSky.MOON_SIZE});
                float disc = 1.0 - smoothstep(0.955, 1.02, p.z), seas = smoothstep(.42,.66, noise(p.xy*2.1 + 4.7)*.65 + noise(p.xy*5.3 + 1.3)*.35);
                vec3 face = vec3(0.83,0.88,0.95)*(1.0 - 0.24*seas)*(1.0 - 0.14*p.z*p.z);
                c = mix(c, face, disc*uMoonDisc.w); body = max(body, disc*uMoonDisc.w);
            }
            // Banks of cloud standing on the horizon, and through the sun's hour long thin bars.
            vec2 q = vec2(az*80.0 + uTime*.006, el*42.0);
            float n = puffs(q, 80.0);
            float cover = smoothstep(.0,.018,el)*(1.0-smoothstep(.10,.34,el));
            float cloud = smoothstep(.47,.70, n + .16*exp(-el*26.0))*cover;
            float bars = smoothstep(.56,.80, puffs(vec2(az*40.0 + uTime*.004, el*150.0 + 3.0), 40.0))*smoothstep(.004,.02,el)*(1.0-smoothstep(.07,.15,el))*uDusk;
            // Torn bands of cloud stand where the sun goes down, so that it always passes behind a few.
            float streak = 0.0, across = atan(uSunDisc.x*d.z - uSunDisc.z*d.x, dot(uSunDisc.xz, d.xz)) + uTime*.0002;
            for (int i = 0; i < 5; i++) {
                float k = float(i), at = .019 + .0205*k + .004*sin(k*4.1), mid = .040*sin(k*2.7 + 1.0), wide_ = .13 + .07*sin(k*5.3 + .6);
                float u = clamp(abs(across - mid)/wide_, 0.0, 1.0), torn = noise(vec2(across*21.0 + k*9.0, k))*.6 + noise(vec2(across*67.0 + k*5.0, k + 4.0))*.4;
                float thick = (.0021 + .0011*sin(k*3.9 + 2.0))*(1.0 - u*u)*smoothstep(.22, .72, torn)*2.1;
                float y = d.y - at - .0062*(noise(vec2(across*9.0, k*7.0 + 2.0)) - .5) - .0016*(noise(vec2(across*58.0, k*3.0)) - .5) - across*.012*sin(k*2.3);
                streak = max(streak, smoothstep(1.25, .10, abs(y)/max(thick, 2e-5))*smoothstep(.0, .0007, thick)*(.72 + .28*torn));
            }
            streak *= max(uDusk, 0.0)*uSunDisc.w;
            vec2 a = normalize(d.xz), s = uBody;
            // The side a cloud is lit from goes with the light itself: where the sun hands over to the
            // moon, on the other side of the sky, neither gives any, and nothing jumps (build 1495,
            // asp67: "a visual jump in the skybox"). The red of the evening stays with the sun.
            float side = clamp((a.x*s.y - a.y*s.x)*7.0, -1.0, 1.0)*uShines, toward = pow(max(dot(a, normalize(uSunDisc.xz + vec2(1e-5))), 0.0), 6.0);
            float lit = clamp((n - puffs(q + vec2(side*-.35, mix(.55, -.45, uDusk)), 80.0))*2.6 + .55, 0.0, 1.0);   // at dusk from below
            vec3 shade = mix(mix(uSkyHi, uSkyLo, .55)*mix(.94,.80,uNight), uSkyHi*1.05 + vec3(.08,.02,.05), uDusk*.75);
            vec3 bright = mix(uSkyLo + uSkyGlow*.55, vec3(1.0), .42*(1.0-uNight));
            bright = mix(bright, mix(vec3(1.0,.62,.42), vec3(1.0,.74,.70), uDawn) + vec3(0.,.16,.05)*toward, uDusk*.75);
            // In front of the light a cloud is a dark shape with a thin burning edge.
            float before = pow(max(dot(d, uSunDisc.xyz), 0.0), 34.0)*uDusk*uSunDisc.w;
            vec3 dark = mix(vec3(.34,.135,.10), vec3(.40,.20,.20), uDawn), edge = mix(vec3(1.0,.66,.26), vec3(1.0,.74,.52), uDawn);
            vec3 body_ = mix(mix(shade, bright, lit), mix(dark*(1.0 + .5*lit), edge, smoothstep(.55,.0,cloud)*.8), before*.85);
            c = mix(c, body_, cloud*mix(.86,.55,uNight)*(1.0 - .90*body)*(1.0 - .92*blaze));
            c = mix(c, mix(uSkyHi*.9 + vec3(.16,.03,.05), mix(vec3(.96,.45,.28), vec3(.97,.58,.52), uDawn), toward*.75), bars*.55*(1.0 - before)*(1.0 - body));
            c = mix(c, mix(dark*1.05, edge, .30*body), streak*mix(.62, .90, max(body, before))*(1.0 - .85*blaze));
            if (uNight > .35) {
                vec2 g = vec2(az*1320.0, el*210.0), cell = floor(g);
                cell.x = mod(cell.x, 1320.0);
                float r = hash(cell), on = step(.968, r);
                vec2 at = fract(g) - .5 - .3*(vec2(hash(cell+3.1), hash(cell+8.7)) - .5);
                float tw = .75 + .25*sin(uTime*(1.5+3.0*r) + r*40.0);
                c += vec3(.80,.88,1.0)*on*exp(-dot(at,at)*34.0)*tw*(uNight-.35)*1.35*smoothstep(.012,.08,el)*(1.0-cloud)*(1.0-body);
            }
            c += (hash(gl_FragCoord.xy + fract(uTime)*61.0) - .5)/160.0;   // no bands in a long gradient
            gl_FragColor = vec4(c, 1.0);
        }`;
    // How far below the level of the eye the sea ends for this camera (the sine of it). An endless
    // sea would end at 0; this one ends where the picture does, and from high up that is several
    // degrees lower. The whole sky is hung from there: the sun went out by its height above 0 and
    // was gone in mid-air, well above the water (build 1492, asp67: "the sun faded out before it
    // could even touch the horizon").
    EngineSky.dip = cam => {
        const v = cam.view, level = Math.hypot(v[2], v[10]), high = Math.max(0, cam.eye[1] + .35);   // the sea lies .35 below 0
        const far = (cam.haze ? cam.haze[1] + 64 : 2000) - high * v[6];
        return far > 0 ? Math.min(.3, Math.sin(Math.atan(high * level / far))) : .3;
    };
    // Where the sun's disc is in this picture (middle and half size, 0 to 1), or null: the
    // bloom leaves it alone, the disc has a glow of its own and would drown in a second one.
    EngineSky.discOnScreen = (cam, sun) => {
        const dip = EngineSky.dip(cam), s = sun.dir, far = dip * s[1] + Math.sqrt(1 - dip * dip * (1 - s[1] * s[1]));
        const d = [s[0] * far, s[1] * far - dip, s[2] * far], v = cam.view, x = v[0]*d[0]+v[4]*d[1]+v[8]*d[2], y = v[1]*d[0]+v[5]*d[1]+v[9]*d[2], z = -(v[2]*d[0]+v[6]*d[1]+v[10]*d[2]);
        if (z < .2 || sun.el < -3.4) return null;
        const t = cam.tanHalf, a = cam.aspect, R = EngineSky.sunSize(s[1])/z;
        return [.5 + x/z/(t*a)/2, .5 + y/z/t/2, R/(t*a)/2, R/t/2];
    };
    // The lowest line of the picture (-1 to 1) that needs sky: a little below the horizon, as
    // far as the sea may end before it. 1 or more: this camera sees none, which is most of them.
    EngineSky.from = cam => {
        const v = cam.view, reach = cam.haze ? cam.haze[1] : 2000, below = 1.25 * Math.max(0, cam.eye[1]) / reach + .01;
        return v[5] > .05 ? Math.max(-1, (v[6] - below) / (v[5] * cam.tanHalf)) : 1;
    };
    // What skyColour() needs, for the sky's own program and for the world's.
    EngineSky.send = (gl, U, heavens, col) => {
        const whole = (el, gone, full) => step(gone, full, el);      // a disc is there until its last sliver, and gone with it
        const b = (heavens.byMoon ? heavens.moon : heavens.sun).dir, l = Math.hypot(b[0], b[2]) || 1;
        gl.uniform3fv(U.uSkyHi, col.hi); gl.uniform3fv(U.uSkyMid, col.mid); gl.uniform3fv(U.uSkyLo, col.lo); gl.uniform3fv(U.uSkyGlow, col.glow);
        gl.uniform1f(U.uDuskNow, col.dusk); gl.uniform2f(U.uBody, b[0] / l, b[2] / l);
        gl.uniform4f(U.uSunDisc, ...heavens.sun.dir, whole(heavens.sun.el, -1.9, -.3)); gl.uniform4f(U.uMoonDisc, ...heavens.moon.dir, whole(heavens.moon.el, -1.65, -.05));
        const y = heavens.sun.dir[1], sun = EngineSky.above(y, EngineSky.sunSize(y) / (1 + EngineSky.SUN_FLAT)), moon = EngineSky.above(heavens.moon.dir[1], EngineSky.MOON_SIZE);
        gl.uniform4f(U.uAbove, sun.share, sun.wide, moon.share, moon.wide);
    };
    // The painter of the sky, or null where the card will not have it. Drawn first, behind
    // everything, and only on the part of the picture that is above the horizon.
    EngineSky.create = gl => {
        let prog;
        try { prog = GLCore.compileProgram(gl, VERT, FRAG); } catch (e) { console.warn('[Sky] not available:', e.message); return null; }
        const quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
        return {
            draw(cam, now, night, heavens, col) {
                const from = EngineSky.from(cam);
                if (from >= 1) return false;
                const U = prog.uniforms, v = cam.view, t = cam.tanHalf, a = cam.aspect;
                gl.useProgram(prog);
                gl.uniform1f(U.uFrom, from);
                gl.uniform3f(U.uRight, v[0]*t*a, v[4]*t*a, v[8]*t*a);
                gl.uniform3f(U.uUp, v[1]*t, v[5]*t, v[9]*t);
                gl.uniform3f(U.uFwd, -v[2], -v[6], -v[10]);
                gl.uniform1f(U.uTime, now / 1000); gl.uniform1f(U.uNight, night);
                gl.uniform1f(U.uDip, EngineSky.dip(cam)); gl.uniform1f(U.uShines, heavens.shine); gl.uniform1f(U.uDusk, col.dusk); gl.uniform1f(U.uDawn, col.dawn);
                EngineSky.send(gl, U, heavens, col);
                gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
                gl.bindBuffer(gl.ARRAY_BUFFER, quad);
                gl.enableVertexAttribArray(prog.attribs.aPosition);
                gl.vertexAttribPointer(prog.attribs.aPosition, 2, gl.FLOAT, false, 0, 0);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
                return true;
            }
        };
    };
    window.EngineSky = EngineSky;
})();
