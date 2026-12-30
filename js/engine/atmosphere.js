// Shared shader sources and a WebGL 1 shadow target. No extensions required.
// A separate mask keeps terrain and offshore water shading continuous.
(function () {
    const EngineAtmosphere = {};
    // Seconds of full day, dusk, full night and dawn. Every season totals 720s.
    EngineAtmosphere.daySchedule = theme => theme==='winter' ? [210,90,330,90]
        : theme==='desert' ? [300,60,300,60] : [330,90,210,90];
    EngineAtmosphere.previewTime = (theme,period) => {
        const [day,dusk,night,dawn]=EngineAtmosphere.daySchedule(theme);
        return ({noon:0,dusk:day/2+dusk/2,night:day/2+dusk+night/2,
            dawn:day/2+dusk+night+dawn/2})[period]??0;
    };
    // Ease in through dusk. At broadcast scale small details share a pixel with
    // the ground, so allow a little more fill. Stop increasing at the wide view.
    EngineAtmosphere.figureFill = function(night, halfH, theme) {
        const wide = Math.max(0, Math.min(1, (halfH - 9) / 40));
        // Preserve the silhouette against moonlit snow and sand.
        const gain = theme === 'winter' || theme === 'desert' ? 0.07 : 0.25;
        // Half of the original extra fill. Keep the underlying moon and rim unchanged.
        return 0.5 * night * night * (0.17 + gain * wide);
    };

    // What a unit in a fight gets on top (build 1488), more in the dark. A third of what it was: asp67 saw them light up with
    // every blow and lose the glow slowly (30 December 2026, build 1578).
    EngineAtmosphere.fightFill = night => 0.14 + 0.14 * night;

    // Twelve unpaused real-time minutes, starting at noon. Cosmetic only; exploration
    // and unit sight never depend on this clock. Remap the existing light curve so
    // its full-day/full-night thresholds land on the exact seasonal boundaries.
    EngineAtmosphere.daylight = (seconds, sun, sky, theme='summer') => {
        const [day,dusk,night,dawn]=EngineAtmosphere.daySchedule(theme);
        const time=((seconds+day/2)%720+720)%720;
        const dayEdge=Math.acos(.35),nightEdge=Math.acos(-.25),tau=Math.PI*2;
        let angle;
        if(time<day)angle=-dayEdge+time/day*2*dayEdge;
        else if(time<day+dusk)angle=dayEdge+(time-day)/dusk*(nightEdge-dayEdge);
        else if(time<day+dusk+night)angle=nightEdge+(time-day-dusk)/night*(tau-2*nightEdge);
        else angle=tau-nightEdge+(time-day-dusk-night)/dawn*(nightEdge-dayEdge);
        const elevation = Math.cos(angle);
        const smooth = (a,b,x) => { const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
        const daylight = smooth(-0.25,0.35,elevation);
        const warm = (1-smooth(0.05,0.65,Math.abs(elevation))) * daylight;
        const blend = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
        return {
            night: 1-daylight,
            sun: blend([0.18,0.24,0.38],blend(sun,[1.0,0.49,0.24],warm*0.8),daylight),
            sky: blend([0.075,0.105,0.19],blend(sky,[0.67,0.40,0.32],warm*0.6),daylight)
        };
    };
    // Atmospheric lighting adds its light up in linear space (overhaul step A1). These
    // are the amounts; the display curve is a square root in the shader, so a colour here
    // is the square of the colour it looks like.
    EngineAtmosphere.LIGHT = {
        // By day the key light is not chosen, it is solved for: full sun on flat ground
        // must come to the colour it had before, the sky's fill of that time plus the
        // theme's sun at this height. Every ground palette was painted against that, and
        // squaring a warm sun instead turned desert sand orange.
        skyUp: [0.44, 0.49, 0.54], sunUp: 0.696,
        moonGain: 4.6,                      // at night: the night's light squared, times this. A moon that models shapes
        moonBright: [0.62, 0.66, 0.60],     // the moon itself on top of that (asp67, build 1488); the moonless hours stay as dark as they were
        moonFill: 0.22,                     // and how much more its sky gives
        moonShare: { summer: 0.35, desert: 0.35, winter: 0.5 },   // how much of those two a land gets: all of it was no longer night (asp67, build 1495: "a bit harsh")
        dark: 0.19,                         // at full night this much of moon and sky together is taken off again: a tenth less to the eye (build 1495)
        fillSky: 0.55, fillFloor: 0.03,     // how much of the sky's colour comes down as fill, and a floor under it
        nightFill: [0.04, 0.065, 0.13],     // what a clear night adds, so shade is dark blue and not black
        darkFill: 0.62,                     // with neither sun nor moon up: how much of the moon's light the sky gives instead
        bounce: 0.10,                       // how much of the key light the ground sends back up
        fillLow: 0.25,                      // how much of the sky fill reaches a face that looks down
        ground: { summer: [0.55, 0.70, 0.35], desert: [0.90, 0.75, 0.50], winter: [0.85, 0.90, 1.0] },
        duskKey: [0.16, 0.0, -0.08],        // the low sun: more red, less blue, at its most halfway to night
        duskGain: [0.02, 0.0, -0.02],       // the grade of that hour
        saturation: 1.12, nightSaturation: 0.92, duskSaturation: 0.08,
        rim: 1.6, nightRim: 3.2             // sky light on an edge turned away: what lifts a figure off dark ground
    };
    // The air between the eye and what it looks at (overhaul step A8). What lies beyond
    // the point the camera looks at takes on the air's colour, more the farther it is:
    // none at that point, amount at most, rate = how fast it gets there (of the amount,
    // 1 - exp(-rate x how many times farther)). The colour is the hour's sky lifted
    // toward tone by lift; at night there is less of it and it is the night's own blue.
    // Measured against the look-at distance, not in world units, so the whole-map view
    // is not a wall of haze and a low shot across a town still has depth.
    EngineAtmosphere.AIR = { amount: 0.34, nightAmount: 0.26, rate: 0.75, lift: 0.52, nightLift: 0.10, tone: [0.80, 0.86, 0.93] };
    EngineAtmosphere.air = (day) => {
        const A=EngineAtmosphere.AIR, n=day.night, lift=A.lift+(A.nightLift-A.lift)*n;
        return [0,1,2].map(i=>day.sky[i]+(A.tone[i]-day.sky[i])*lift).concat(A.amount+(A.nightAmount-A.amount)*n);
    };
    // Where the light stands by the hour (a candidate, renderer.movingSun). The sun was
    // never in the picture and never moved, so every shadow lay the same way all day.
    // It still is not in the picture, but it can travel: swing degrees to either side of
    // where it has always stood, which it passes at noon, and down to low degrees above
    // the horizon at the day's two ends. The moon travels the same way back by night, so
    // the light never jumps: at dusk and at dawn it stands still while one hands over to
    // the other. low is kept well up, or shadows would run out of the shadow map.
    // comp: how far the key light is raised as the light sinks, so that open ground does
    // not go dark with it (0 = not at all, 1 = flat ground keeps its noon brightness).
    EngineAtmosphere.SUN = { swing: 52, low: 27, comp: 0.6 };
    // -1 at the start of the day, 0 at noon, +1 at its end; back to -1 through the night.
    EngineAtmosphere.sunPhase = (seconds, theme='summer') => {
        const [day,dusk,night]=EngineAtmosphere.daySchedule(theme);
        const time=((seconds+day/2)%720+720)%720;
        if(time<day)return time/day*2-1;
        if(time<day+dusk)return 1;
        if(time<day+dusk+night)return 1-(time-day-dusk)/night*2;
        return -1;
    };
    EngineAtmosphere.sunDirection = (rest, phase) => {
        const S=EngineAtmosphere.SUN, rad=Math.PI/180, length=Math.hypot(rest[0],rest[1],rest[2])||1;
        const azimuth=Math.atan2(rest[2],rest[0])+phase*S.swing*rad;
        const high=Math.asin(rest[1]/length), low=Math.min(high,S.low*rad);
        const elevation=low+(high-low)*Math.cos(phase*Math.PI/2);
        return [Math.cos(elevation)*Math.cos(azimuth),Math.sin(elevation),Math.cos(elevation)*Math.sin(azimuth)];
    };
    // The scene in the tone of the body that lights it (build 1512, asp67): a low sun's gold, a
    // moon's silver. Amounts of light, so linear; the light keeps its brightness and changes only
    // its colour. gold: from where the sun starts to turn, low and rose: on the horizon in the
    // evening and in the morning. share: how much of that tone the light takes. pale: how much
    // colour things lose by moonlight, as they do to the eye. Lamps, fires and lit windows are
    // light of their own and are not in it. Strong where it adds, gentle where it does not: sand
    // is orange before the sun is, and by a silver moon sand and grass go grey.
    const STRONG_SUN = { share: 1, gold: [1, 0.58, 0.25], low: [1, 0.40, 0.09], rose: [1, 0.46, 0.28] };
    const GENTLE_SUN = { share: 0.8, gold: [1, 0.66, 0.36], low: [1, 0.50, 0.18], rose: [1, 0.55, 0.36] };
    const STRONG_MOON = { share: 1, tone: [0.40, 0.62, 1], pale: 0.40 };
    const GENTLE_MOON = { share: 0.8, tone: [0.50, 0.68, 1], pale: 0.20 };
    EngineAtmosphere.TINT = {
        from: 24, full: 6,                  // the sun's height, in degrees, where it begins and where all of it is there
        summer: { sun: STRONG_SUN, moon: GENTLE_MOON },
        desert: { sun: GENTLE_SUN, moon: GENTLE_MOON },
        winter: { sun: STRONG_SUN, moon: STRONG_MOON }
    };
    const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x-a)/(b-a))); return t*t*(3-2*t); };
    const blend3 = (a, b, k) => a.map((v,i) => v+(b[i]-v)*k), luma3 = c => .299*c[0]+.587*c[1]+.114*c[2];
    const tinted = (key, heavens, theme) => {
        const T=EngineAtmosphere.TINT, land=T[theme]||T.summer, el=heavens.sun.el, own=heavens.byMoon ? land.moon : land.sun;
        const tone=heavens.byMoon ? own.tone : blend3(own.gold, heavens.dawn ? own.rose : own.low, ease(9,2,el));
        const k=luma3(key)/luma3(tone);
        return blend3(key, tone.map(v=>v*k), own.share*(heavens.byMoon ? 1 : ease(T.from,T.full,el)));
    };
    // daylight() and, from it, what the Atmospheric shader is given: the key light (sun
    // or moon), the fill from above and from below, the grade (gain per channel, then
    // saturation) and the strength of the rim.
    // lower: how many times lower the light stands than at noon (noon's height over this
    // hour's), where it moves; left out, it stands where it always has.
    // heavens: what stands in the sky (EngineSky.heavens). The key light is then the sun's or
    // the moon's own and is gone while neither is up; the dark sky fills in for part of it.
    EngineAtmosphere.lighting = (seconds, sun, sky, theme='summer', lower=1, heavens=null) => {
        const L=EngineAtmosphere.LIGHT, day=EngineAtmosphere.daylight(seconds,sun,sky,theme);
        const sunk=lower>1?Math.pow(lower,EngineAtmosphere.SUN.comp):1;
        const n=day.night, dusk=4*n*(1-n), share=L.moonShare[theme]??1, ground=L.ground[theme]||L.ground.summer;
        const fillHigh=day.sky.map((v,i)=>v*v*L.fillSky+L.fillFloor+n*L.nightFill[i]);
        let key=day.sun.map((v,i)=>{
            const sunlit=L.skyUp[i]+v*L.sunUp;                           // flat ground in full sun, as it looked
            const byDay=Math.max(0,(sunlit*sunlit-fillHigh[i])/L.sunUp), byNight=v*v*L.moonGain;
            if(heavens){
                const sunIn=heavens.sun.lit, moonIn=heavens.moon.lit;
                fillHigh[i]+=byNight*n*(1-moonIn)*(1-sunIn)*L.darkFill;
                fillHigh[i]*=1+share*L.moonFill*n*moonIn;
                return (byDay*sunIn*Math.pow(1-n,.55)*(1+dusk*L.duskKey[i]*1.6)+byNight*(1+share*L.moonBright[i])*n*moonIn)*sunk;
            }
            fillHigh[i]*=1+share*L.moonFill*n;
            return (byDay+(byNight*(1+share*L.moonBright[i])-byDay)*n)*(1+dusk*L.duskKey[i])*sunk;
        });
        const less=1-n*L.dark; for(let i=0;i<3;i++){key[i]*=less;fillHigh[i]*=less;}
        if(heavens) key=tinted(key,heavens,theme);
        const T=EngineAtmosphere.TINT, pale=heavens?(T[theme]||T.summer).moon.pale*n*heavens.moon.lit:0;
        const fillLow=key.map((v,i)=>v*ground[i]*L.bounce+fillHigh[i]*L.fillLow);
        return { night:n, sun:day.sun, sky:day.sky, key, fillHigh, fillLow, air:EngineAtmosphere.air(day), airRate:EngineAtmosphere.AIR.rate,
            grade:[1+dusk*L.duskGain[0],1+dusk*L.duskGain[1],1+dusk*L.duskGain[2],
                L.saturation+(L.nightSaturation-L.saturation)*n+dusk*L.duskSaturation],
            rim:L.rim+(L.nightRim-L.rim)*n, pale };
    };
    // Where the lower edge of the picture meets the ground: its middle and its two corners, seen
    // from the point the camera looks at. null: that edge does not reach the ground.
    EngineAtmosphere.nearGround = (cam, target) => {
        const flat=Math.hypot(cam.dir[0],cam.dir[2]), low=Math.atan2(-cam.dir[1],flat)+Math.atan(cam.tanHalf), y=(cam.localEye||cam.eye)[1];
        if(!(low>.03&&y>0&&flat>1e-4)) return null;
        const f=[cam.dir[0]/flat,cam.dir[2]/flat], far=y/Math.tan(low), wide=y/Math.sin(low)*Math.cos(Math.atan(cam.tanHalf))*cam.tanHalf*cam.aspect;
        return [-1,0,1].map(k=>[cam.eye[0]+f[0]*far-f[1]*wide*k-target.x,cam.eye[2]+f[1]*far+f[0]*wide*k-target.z]);
    };
    // Snap in the light's image plane: rounding world X/Z leaves fractional
    // shadow texels after the sun rotation, which makes edges crawl during pans.
    // The box stands round the point the camera looks at. A flat camera sees ground long before
    // that point, and what stood there had no shadow (build 1561): the box moves towards the eye
    // as far as the picture's lower edge asks, and grows by up to 40 % for what lies behind. It grows
    // in steps, and not with the direction: every change of its size draws all edges anew.
    EngineAtmosphere.shadowCamera = (m, target, halfH, size, sun, cam) => {
        const plain=Math.max(65,Math.min(300,halfH*2.4)), near=cam?EngineAtmosphere.nearGround(cam,target):null, INNER=.9;
        const need=near?Math.max(...near.map(p=>Math.hypot(p[0],p[1])))/INNER:0;
        const span=plain*(1+Math.max(0,Math.min(8,Math.ceil((need/plain-1)*10)))*.05), worldTexel=2*span/size;
        const right=m.normalize(m.cross([0,1,0],sun)), up=m.cross(sun,right);
        const center=[target.x,0,target.z];
        if(need>plain) for(const axis of [right,up]){
            const at=near.map(p=>axis[0]*p[0]+axis[2]*p[1]), low=Math.max(...at)-span*INNER, high=Math.min(...at)+span*INNER;
            const by=low>high?(low+high)/2:Math.max(low,Math.min(high,0));
            for(let i=0;i<3;i++) center[i]+=axis[i]*by;
        }
        const dx=Math.round(m.dot(right,center)/worldTexel)*worldTexel-m.dot(right,center);
        const dy=Math.round(m.dot(up,center)/worldTexel)*worldTexel-m.dot(up,center);
        const snapped=center.map((v,i)=>v+right[i]*dx+up[i]*dy);
        const eye=snapped.map((v,i)=>v+sun[i]*450);
        return { matrix:m.multiply(m.ortho(-span,span,-span,span,1,1000),m.lookAt(eye,snapped,[0,1,0])),
            right,up,worldTexel,depthPerTexel:worldTexel/999 };
    };
    // One nearest-neighbour lookup, including on batched trees and grass.
    // Older GPUs and the explicit flat mode compile without vertex texture reads.
    const landHeight = EngineAtmosphere.landHeight = `
        #ifdef ROLLING_GROUND
        uniform highp sampler2D uLand;
        uniform vec3 uLandGrid; // width, reciprocal cell size, maximum height
        uniform float uFoundation;
        float elevation(vec2 xz) {
            vec2 p = xz * uLandGrid.y + 0.5 * uLandGrid.x;
            vec2 f = fract(p);
            vec4 h = texture2D(uLand, (floor(p)+0.5)/uLandGrid.x) * uLandGrid.z;
            return f.x+f.y <= 1.0 ? dot(h.rgb,vec3(1.0-f.x-f.y,f))
                : dot(h.abg,vec3(f.x+f.y-1.0,1.0-f.x,1.0-f.y));
        }
        // Level upper floors of finished buildings. Only the base follows the slope.
        float landLift(vec3 p, float base) {
            // Intent routes already carry absolute world heights.
            if (base < -1.5) return 0.0;
            float h = elevation(p.xz);
            return base < 0.0 ? h : mix(h, base, smoothstep(0.0,1.5,p.y));
        }
        float landLift(vec3 p) { return landLift(p, uFoundation); }
        // -3: buildings that share buffers (build 1522). Each corner brings the height of its own
        // plot, where a unit's says which bone it hangs on.
        #define FOUNDATION (uFoundation < -2.5 ? aBone : uFoundation)
        #endif`;
    // Cloth (build 1482). The fraction of a corner's bone number says how far down a cape it
    // lies; bent like that, one sheet hangs, streams and swings. k is how this unit's cape
    // hangs now and no bone (EngineUnits.capeMatrix), in the slot behind the last of them:
    // [height, depth, length, sway] [tilt, curl, flutter, phase].
    const CLOTH = EngineAtmosphere.CLOTH_SLOT = 27;
    const drape = `
        uniform vec4 uBones[${(CLOTH + 1)*3}];      // three rows a bone (EngineUnits.packBones)
        mat4 boneOf(float b) {
            int i = int(b + 0.5)*3;
            vec4 x = uBones[i], y = uBones[i + 1], z = uBones[i + 2];
            return mat4(x.x,y.x,z.x,0.0, x.y,y.y,z.y,0.0, x.z,y.z,z.z,0.0, x.w,y.w,z.w,1.0);
        }
        float hangs(float b) { return max(0.0, b - floor(b + 0.5))/0.48; }
        vec3 drape(vec3 p, float c, out float bend) {
            vec4 k = uBones[${CLOTH*3}], h = uBones[${CLOTH*3 + 1}];
            float A = h.y + (h.y < 0.0 ? -0.001 : 0.001), B = h.x, L = k.z, a = B + A*c;
            float at = c*4.6 - h.w + p.x*3.0, q = p.z - k.y + h.z*c*sin(at);
            p.y += L*(c - (sin(a) - sin(B))/A) - sin(a)*q;
            p.z = k.y - L*(cos(B) - cos(a))/A + cos(a)*q;
            p.x += k.w*L*c*c;
            bend = a - h.z*(sin(at) + 4.6*c*cos(at))/L;
            return p;
        }`;
    EngineAtmosphere.vertex = `
        ${landHeight}
        attribute vec3 aPosition, aNormal;
        attribute vec2 aUv;
        attribute float aBone;
        // An instanced mesh (the grass, overhaul step A6): the same tuft drawn once for each
        // entry of a list, and this is the entry: x, z, and its size times the cosine and
        // the sine of its turn (no angle to work out for each corner). uInstanced says
        // whether the mesh being drawn has such a list; uInstanceWorld is the width of the
        // ground's colour map, which a tuft takes its colour from where it stands.
        attribute vec4 aInstance;
        // A particle (overhaul step A9; uInstanced is 2): a square that faces the camera. Its
        // entry is where it is and how large, and a second four its colour and how much of
        // it shows. uBillRight and uBillUp are the picture's own right and up in the world.
        attribute vec4 aInstanceColor;
        uniform vec3 uBillRight, uBillUp;
        varying mediump vec4 vInst;
        uniform float uInstanced, uInstanceWorld;
        uniform mat4 uProj, uView, uModel, uLightMatrix;
        // A unit's limbs (overhaul step A4): each vertex names the bone it hangs on and is
        // moved by that bone's matrix before the unit's own. Bone 0 is none. uSkin says
        // whether the mesh being drawn has bones at all.
        ${drape}
        uniform float uSkin;
        uniform vec2 uUvOffset;
        uniform mediump float uGrassTime, uVegetation, uGust;
        uniform vec4 uCloth;
        uniform float uClothTime;
        varying mediump float vGrassTip, vPebble, vGust;
        varying vec3 vNormal, vWorld;
        varying vec2 vRoot;      // where a tuft stands: worn ground takes it whole (b1426)
        #ifdef ROLLING_GROUND
        varying mediump float vAltitude;
        #endif
        varying vec2 vUv;
        varying float vDepth;
        varying vec4 vShadow;
        // Smooth random patches for the meadow's colour (b1425). Nothing here repeats:
        // the striped bands of b1424 read as a mown pitch from the height of a town.
        float meadowHash(vec2 p) {
            p = fract(p * vec2(.1031,.1030));
            p += dot(p, p.yx + 33.33);
            return fract((p.x + p.y) * p.x);
        }
        float meadowNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f*f*(3.0 - 2.0*f);
            return mix(mix(meadowHash(i), meadowHash(i + vec2(1.0,0.0)), f.x),
                mix(meadowHash(i + vec2(0.0,1.0)), meadowHash(i + vec2(1.0)), f.x), f.y);
        }
        void main() {
            vec4 local = vec4(aPosition, 1.0);
            vec3 normal = aNormal;
            if (uSkin > 0.5) {
                mat4 bone = boneOf(aBone);
                float hang = hangs(aBone);
                if (hang > 0.0) {
                    float bend;
                    local.xyz = drape(local.xyz, hang, bend);
                    float c = cos(bend), s = sin(bend);
                    normal = vec3(normal.x, c*normal.y - s*normal.z, s*normal.y + c*normal.z);
                }
                local = bone * local;
                normal = mat3(bone) * normal;      // a bone turns about a pivot: no scale to undo
            }
            bool stone = aUv.x < -0.5;
            float stoneShade = 0.0;
            vInst = vec4(1.0);
            bool sown = uInstanced > 0.5 && uInstanced < 1.5;      // grass and its pebbles
            if (uInstanced > 1.5) {
                local.xyz = aInstance.xyz + (uBillRight*aPosition.x + uBillUp*aPosition.y)*aInstance.w;
                normal = vec3(0.0, 1.0, 0.0);
                vInst = aInstanceColor;
            } else if (sown) {
                // A pebble is the pebble mesh at the entry's size. A tuft keeps its base and
                // is stretched from there: its tips move up and out by the entry's height.
                vec3 p = local.xyz;
                float size = length(aInstance.zw);
                float c = aInstance.z / size, s = aInstance.w / size;
                // A tall tuft of the savanna (savanna.js) has 4 added to its size. Only there do
                // the mesh's two stalks with an ear stand, one, both or neither, of any height.
                bool tall = size > 3.0;
                if (tall) size -= 4.0;
                if (aUv.y < -2.0) {
                    float own = fract(sin(dot(aInstance.xy, vec2(27.17, 61.33)) + step(0.07, aUv.x)*1.7) * 9137.31);
                    p *= tall && own > 0.45 ? 0.62 + 0.55*own : 0.0;
                }
                if (stone) p *= size;
                else if (p.y > 0.1) { p.y *= size; p.xz *= size; }
                if (tall && p.y > 0.1) p.xz *= 1.3;
                // The horizontal normal is 0.2 long and points opposite the lean.
                // Move both ends equally, independent of the tuft's height.
                if (!stone) p.xz -= aNormal.xz * (5.0 * aUv.x);
                if (tall) {
                    // Old straw. Its colour and its patches are the painted ground's (savanna.js):
                    // deep at the foot, pale at the tips, the ears palest, no two tufts alike.
                    float own = fract(sin(dot(aInstance.xy, vec2(12.9898, 78.233))) * 43758.5453), part = -aUv.y;
                    vInst.rgb = part > 4.0 ? vec3(1.32,1.22,1.06) : part > 2.0 ? (aPosition.y > 0.1 ? vec3(1.24,1.16,1.00) : vec3(.74,.65,.52))
                        : part * (aPosition.y > 0.1 ? mix(vec3(1.05,.98,.85),vec3(1.30,1.25,1.17),own) : vec3(.64,.55,.42));
                } else if (aUv.y < 0.0) {
                    // Dry straw takes its cooler or warmer tint from the underlying
                    // snow or sand and has a darker base than the summer meadow.
                    vInst.rgb = -aUv.y * (aPosition.y > 0.1 ? vec3(1.09,.94,.68) : vec3(.54,.44,.30));
                } else if (aUv.y > 0.0) {
                    // Patches of some eleven units, their outlines broken by smaller
                    // ones, and a little variation from the tuft's turn. Anchor the
                    // colour at the root so it stays put in wind.
                    vec2 at = aInstance.xy + 900.0;
                    float small = meadowNoise(vec2(.28*at.x - .13*at.y, .13*at.x + .28*at.y));
                    float broad = meadowNoise(vec2(.07*at.x + .06*at.y, .07*at.y - .06*at.x) + .5*small);
                    float warmth = smoothstep(.15,.85,.62*broad + .38*small + .08*s);
                    // Multipliers for the summer terrain palette. Interpolate the
                    // darker roots and straw-tinted tips in the existing colour slot.
                    // Nearer the ground's own colour since b1426 (asp67: "tone down the
                    // vibrance a bit"): a third of their lean to green and yellow is gone,
                    // their light and dark are as they were.
                    vec3 root = mix(vec3(.48,.66,.57),vec3(.79,.85,.62),warmth);
                    vec3 tip = mix(vec3(.91,1.08,.93),vec3(1.53,1.45,1.02),warmth);
                    vInst.rgb = aUv.y * (aPosition.y > 0.1 ? tip : root);
                }
                local.xyz = vec3(c*p.x + s*p.z + aInstance.x, p.y, c*p.z - s*p.x + aInstance.y);
                normal = vec3(c*normal.x + s*normal.z, normal.y, c*normal.z - s*normal.x);
                if (stone) stoneShade = fract(sin(dot(aInstance.xy, vec2(12.9898, 78.233))) * 43758.5453);
            }
            vec4 world = uModel * local;
            // Pole edge stays pinned; the ownership badge follows the same fold.
            if(dot(uCloth.zw,uCloth.zw)>.5){
                float along=max(0.0,dot(world.xz-uCloth.xy,uCloth.zw));
                float fold=sin(along*7.0-uClothTime*2.0)*along*.09;
                world.xz+=vec2(-uCloth.w,uCloth.z)*fold;
            }
            vPebble = stone ? 1.0 : 0.0;
            vGrassTip = clamp(((sown ? local.y : aPosition.y)-0.018) / 0.562, 0.0, 1.0);
            vGust = 0.0;
            if (uVegetation > 0.5 && vPebble < 0.5) {
                // Every tuft flutters where it stands, as it always has...
                float flutter = sin(world.x*0.17 + world.z*0.11 + uGrassTime*1.3)
                    + 0.45*sin(world.x*0.37 - world.z*0.23 + uGrassTime*2.1);
                // ...and gusts travel across the field (overhaul step A6): fronts some
                // seventy units apart, moving with the wind at about nine units a second,
                // their line bent by a slow wave across it so that no two pass alike. In a
                // gust the grass leans with the wind and flutters harder; between gusts it
                // is as it was. (Every factor of the time is a tenth: the clock wraps
                // every twenty pi seconds, and nothing may jump when it does.)
                const vec2 wind = vec2(0.866, 0.5);
                float along = dot(world.xz, wind), across = dot(world.xz, vec2(-wind.y, wind.x));
                float front = sin(along*0.09 - uGrassTime*0.8 + 1.7*sin(across*0.031 + uGrassTime*0.1));
                vGust = uGust * smoothstep(0.3, 1.0, front);
                float bend = vGrassTip*vGrassTip*uModel[1][1];
                if (sown) bend *= 1.0 + 1.5*max(0.0, local.y - 0.58);      // the savanna's straw is taller, and sways wider
                world.xz += (vec2(0.045,0.025)*flutter*(1.0 + 0.8*vGust) + wind*0.12*vGust) * bend;
            }
            // Inverse-transpose for orthogonal TRS columns, including nonuniform scale.
            mat3 basis = mat3(uModel);
            vec3 scale2 = vec3(dot(basis[0],basis[0]), dot(basis[1],basis[1]), dot(basis[2],basis[2]));
            vNormal = basis * (normal / max(scale2, vec3(0.00001)));
            vWorld = world.xyz;
            vRoot = sown ? aInstance.xy : world.xz;
            vUv = aUv + uUvOffset;
            // A tuft is the colour of the ground it stands on; a pebble has a shade of its own.
            if (sown) vUv = stone ? vec2(-1.0, stoneShade) : local.xz / uInstanceWorld + 0.5;
            // Keep vWorld local to the ground for contact shading and lamps.
            #ifdef ROLLING_GROUND
            vAltitude = landLift(world.xyz, FOUNDATION);
            world.y += vAltitude;
            #endif
            vec4 vp = uView * world;
            vDepth = -vp.z;
            vShadow = uLightMatrix * world;
            gl_Position = uProj * vp;
        }`;
    EngineAtmosphere.fragment = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        // The far ground's mottle (b1361): how strong, and how far its light clumps lean to straw.
        #define FAR_GRAIN 1.0
        #define FAR_STRAW 4.0
        // A building's yard against a path (b1427, asp67: "fainter than the dirt paths by 25%").
        #define YARD_SHOW 0.75
        uniform sampler2D uTex, uShadowMap, uCoast, uGroundDetail;
        uniform sampler2D uClutterVisibility;
        uniform float uClutterMapSize, uClutterFog, uPebbleGround, uGrayGravel, uGroundGain;
        uniform mediump float uVegetation;
        varying mediump vec4 vInst;
        varying mediump float vGust;
        varying mediump float vGrassTip, vPebble;
        uniform vec4 uGroundCover;
        uniform vec3 uSunDir, uSunColor, uAmbient, uTint, uSky, uEye;
        uniform vec4 uLocalLights[3];
        uniform vec3 uShadowRight, uShadowUp;
        uniform float uShadowDepthPerTexel;
        // The sky (js/engine/sky.js). uSkyOn: it is drawn, so the sea mirrors it and the far
        // sea goes into it. uShine: how much of the sun or the moon is up, 0 between the two.
        uniform float uSkyOn, uShine;
        ${window.EngineSky.glsl}
        uniform float uUnlit, uAlpha, uTime, uNight, uMaterial, uAtmosphere, uShadowStrength, uShadowTexel;
        uniform vec2 uHaze;
        uniform vec4 uAir;
        uniform vec2 uAirDist;
        uniform float uMist;
        uniform vec3 uKey, uFillHigh, uFillLow;
        uniform vec4 uGrade;
        uniform float uRim;
        uniform float uPale;
        uniform float uFigureFill;
        uniform vec4 uFaceAt, uFaceTo;       // a painted face: its place on the sheet; how far from it lie the friendly one and the grim one
        uniform float uMood;                 // 0 friendly, 1 grim
        uniform sampler2D uOccl;
        uniform vec2 uOcclMap;
        uniform vec2 uGroundVary;
        uniform vec4 uSoil;
        uniform float uCloudShadow, uReliefStrength;
        uniform float uCalm, uPane;   // from high up: quieter hills, more lit windows (build 1488)
        uniform float uBuildHeight;
        uniform sampler2D uSightMap;
        uniform vec2 uSight;   // land out of sight (b1345): one over the fog's span, how much colour it loses; 0 off
        uniform float uBump;   // a building's patterned material: its texel, for relief (b1329); 0 none
        varying vec3 vNormal, vWorld; varying vec2 vRoot;
        #ifdef ROLLING_GROUND
        varying mediump float vAltitude;
        #endif
        varying vec2 vUv;
        varying float vDepth;
        varying vec4 vShadow;
        // Bounded arithmetic also works on WebGL 1 mediump implementations.
        float waveHash(vec2 p) {
            p = fract(p * vec2(0.1031,0.11369));
            p += dot(p,p.yx+19.19);
            return fract((p.x+p.y)*p.x);
        }
        // Value and analytic gradient of a smooth, aperiodic wave field.
        vec3 waveField(vec2 p) {
            vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f);
            vec2 du=6.0*f*(1.0-f);
            float a=waveHash(i), b=waveHash(i+vec2(1.0,0.0));
            float c=waveHash(i+vec2(0.0,1.0)), d=waveHash(i+vec2(1.0));
            return vec3(mix(mix(a,b,u.x),mix(c,d,u.x),u.y),
                mix(b-a,d-c,u.y)*du.x, mix(c-a,d-b,u.x)*du.y);
        }
        // Which facets of the water could flash just now, 0 to 1. A facet keeps its size in the world
        // until that is too small for the picture, then it doubles: near the horizon the glints stay
        // fine lines and never turn to flicker. Laid along the line sun and moon travel, so they lie
        // flat across the light. dist: from the eye, flat_: how steeply it looks down (sine).
        // step_: how often a facet has doubled, across and along. Each step has its own place and drift, the
        // same whichever side one comes from, so there is no seam where one takes over (build 1504).
        uniform float uPixel;                   // a pixel of this picture, in thousandths of a radian
        float facets(vec2 q, vec2 step_) {
            vec2 way = 1.0 - 2.0*mod(step_, 2.0);
            return waveField(q/exp2(step_) + uTime*vec2(0.22, 0.75)*way + step_*vec2(7.3, 3.9)).x;
        }
        float glints(vec2 at, float dist, float flat_) {
            const vec2 e = vec2(${Math.cos(window.EngineSky.PATH.east*Math.PI/180).toFixed(5)}, ${Math.sin(window.EngineSky.PATH.east*Math.PI/180).toFixed(5)});
            vec2 q = vec2(dot(at, vec2(-e.y, e.x)), dot(at, e));
            // A lit wave is a flat streak at every zoom and distance, as it is close by (build 1506, asp67):
            // first how high it has to be to be seen, some pixels, then at least eight times as wide.
            // Where width and height each had a least size of their own, the light stood in specks.
            float px = dist*clamp(uPixel, 0.24, 0.60)*0.001, tall = 0.62*max(flat_, 0.01);
            float high = max(0.0, log2(mix(2.6, 1.2, smoothstep(0.10, 0.03, flat_))*px/tall));
            vec2 lod = vec2(max(0.0, log2(8.0*exp2(high)*tall/1.5)), high), i = floor(lod), f = lod - i, j = i + 1.0;
            q /= vec2(1.5, 0.62);
            float both = mix(mix(facets(q, i), facets(q, vec2(j.x, i.y)), f.x), mix(facets(q, vec2(i.x, j.y)), facets(q, j), f.x), f.y);
            // Two sizes laid over each other take the edge off both; given back, or the path has dull bands.
            vec2 even = f*f + (1.0 - f)*(1.0 - f);
            return 0.5 + (both - 0.5)/sqrt(even.x*even.y);
        }
        // The light of a high sun lies evenly on the sea. On its way down it gathers below it: first in
        // a cone some six times as wide as in the end and hardly brighter than the water, then ever
        // narrower and brighter (build 1498, after asp67). 0 at 25 degrees, 1 just above the horizon.
        float gathered(float y) { return smoothstep(0.42, 0.04, y); }
        // Sparkle (build 1503, asp67: "currently it is a flat color, some shine maybe some sparkle"):
        // now and then a facet throws the whole disc at the eye, for the blink of one. Counted out
        // by the direction one looks in, so a sparkle is as small near the horizon as at the shore.
        // at: across the path and down from the horizon, as angles. many: how many cells have one.
        // Tiny, quick and rare (build 1504, asp67): a point of a pixel or so with a breath of glow round it.
        uniform float uSparkle;                 // 0 for a viewer who asked for less motion
        uniform vec4 uLensBlur;                 // the soft top and bottom of a close-up (EnginePost, uFocus): line, band, texels, and one over the height
        float sparkle(vec2 at, float many) {
            vec2 q = at/vec2(0.0080, 0.0050), cell = floor(q);
            q.x += 0.5*mod(cell.y, 2.0); cell.x = floor(q.x);
            float own = waveHash(cell + 17.0), life = uTime*(1.65 + 2.25*own) + own*31.0, turn = mod(floor(life), 64.0), age = fract(life);
            float pick = waveHash(cell + turn*vec2(3.7, 5.3) + 41.0);
            if (pick > many) return 0.0;
            float sure = smoothstep(0.0, 0.05, many - pick);      // comes and goes softly at the edge of the path
            vec2 off = q - cell - vec2(0.3 + 0.4*waveHash(cell.yx + turn + 5.0), 0.35 + 0.3*own);
            float size = waveHash(cell + turn + 73.0); size = 0.45 + 0.55*size*size;
            off *= vec2(8.0, 5.0)/clamp(uPixel, 0.24, 0.60);      // in pixels
            float d = dot(off, off);
            return sure*smoothstep(0.0, 0.16, age)*smoothstep(0.60, 0.18, age)*size*(exp(-d*1.5) + 0.17*exp(-sqrt(d)*1.1));
        }
        // A wave shows the sun to the eye when it leans just the right way. Under a low sun and near
        // the horizon only the waves right below it do, so the path is as narrow as the disc; it
        // widens toward the viewer and as the body climbs, and breaks up into single glints.
        // While the disc sinks into the sea the path goes with it (build 1499): as wide as what still
        // stands on the waterline, as bright as what is left of the disc, and out with its last sliver.
        // up: its share and its width (EngineSky.above).
        vec3 lightPath(vec3 sea, vec3 at, vec2 up, float size, vec3 eye, vec2 grad, float sparks, float grain, float far_, vec3 light, float on, bool sun) {
            on *= up.x;
            if (on <= 0.0) return sea;
            vec3 h = eye + vec3(at.x, max(at.y, 0.0), at.z); h.y = max(h.y, 0.012);
            vec2 to = normalize(at.xz), miss = h.xz + grad*h.y*0.5;                // times h.y: as an angle
            float across = dot(miss, vec2(-to.y, to.x))/max(up.y, 0.05), along = dot(miss, to), close = gathered(at.y), wide = h.y*0.085*mix(1.9, 1.0, close);
            float hit = exp(-0.5*across*across/(wide*wide + size*size))*exp(-0.5*along*along/(h.y*h.y*0.11));
            float lift = sparks + (grain - 0.5)*0.30 - mix(0.92, mix(0.56, 0.52, far_), pow(hit, 0.38)), spark = smoothstep(0.0, 0.22, lift);
            // The faint wide cone is a thing of the distance: looked down on, it would be loose specks.
            float faint = mix(0.34, 0.16, uNight)*smoothstep(0.45, 0.12, eye.y);
            float full = on*mix(faint, 1.0, close*close);
            float shine = full*(hit*mix(0.10, 0.22, far_) + spark*smoothstep(0.004, 0.25, hit)*mix(1.0, 0.95, far_));
            // No wave is one flat colour: deep at its foot and at the edge of the path, the light's own
            // colour above, and where it mirrors the middle of the disc whiter than that.
            float crest = smoothstep(0.02, 0.40, lift), core = crest*smoothstep(0.10, 0.75, hit);
            vec3 hot = mix(light, vec3(1.0), 0.60), foot = light*mix(light, vec3(1.0), 0.35)*mix(vec3(0.62), vec3(0.74,0.46,0.27), uDuskNow);
            vec3 tone = mix(foot, light*1.15, crest*(0.45 + 0.55*hit));
            sea = mix(sea, tone, min(shine, 1.0)) + hot*full*core*1.25;
            float aside = dot(h.xz, vec2(-to.y, to.x))/max(up.y, 0.05), ahead = dot(h.xz, to);
            float still = exp(-0.5*aside*aside/(wide*wide + size*size))*exp(-0.5*ahead*ahead/(h.y*h.y*0.11));
            // The path is a copy of the disc, and glows like it: the glow of the sky round sun or moon, laid
            // round the path and riding on the waves. The sea is no mirror: farther out it gives less back.
            float off_ = length(vec2(max(0.0, abs(aside) - 0.8*wide), 0.3*(eye.y - at.y)));
            sea += full*(0.55 + 0.90*sparks)*exp(-off_*11.0)*(sun ? sunGlow(off_) : moonGlow(cos(min(off_, 1.5))));
            // Where a sparkle may stand goes by the still water, so no ripple cuts one in two.
            // Where the lens lays its soft edge over the picture it would make a ring of dots of each, so there are none.
            float soft = max(0.0, abs(gl_FragCoord.y*uLensBlur.w - uLensBlur.x) - uLensBlur.y)/max(0.001, 0.5 - uLensBlur.y);
            full *= smoothstep(1.4, 0.4, uLensBlur.z*min(1.0, soft)*min(1.0, soft));
            float many = uSparkle*full*(0.054 + 0.282*still)*smoothstep(0.02, 0.30, still);
            vec2 seen = vec2(dot(eye.xz, vec2(-to.y, to.x))/max(length(eye.xz), 0.001), eye.y);
            return sea + hot*sparkle(seen, many)*mix(0.45, 1.0, smoothstep(-0.26, 0.04, lift))*9.0;
        }
        float shadowSample(vec2 uv, float depth) {
            vec2 enc = texture2D(uShadowMap, uv).rg;
            float d = dot(enc, vec2(1.0, 1.0 / 255.0));
            float eps = max(0.00018, uShadowDepthPerTexel * 0.32);
            return smoothstep(depth - eps, depth + eps, d);
        }
        float visibility(vec3 n) {
            if (uShadowStrength <= 0.0) return 1.0;
            vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
            if (p.x <= 0.01 || p.x >= 0.99 || p.y <= 0.01 || p.y >= 0.99 || p.z <= 0.0 || p.z >= 1.0) return 1.0;
            float ndl = max(dot(n,uSunDir),0.0);
            // Each PCF tap samples a different point on the receiving surface.
            // Compare against that point's plane depth, not the centre depth.
            // A small texel-scaled margin covers packing and curved-normal error.
            vec2 slope = vec2(dot(n,uShadowRight),dot(n,uShadowUp))
                / max(ndl,0.2) * uShadowDepthPerTexel;
            float bias = 2.0/65025.0 + uShadowDepthPerTexel*(0.10+0.35*(1.0-ndl));
            #ifndef GL_FRAGMENT_PRECISION_HIGH
            bias = max(bias,0.001);
            #endif
            vec2 pixel = p.xy/uShadowTexel;
            vec2 base = floor(pixel)+0.5;
            float lit = 0.0, weightSum = 0.0;
            for (int y = -1; y <= 1; y++) {
                for (int x = -1; x <= 1; x++) {
                    vec2 delta = base+vec2(float(x),float(y))-pixel;
                    // Tent weights soften texel transitions without extra lookups.
                    vec2 weights = max(vec2(0.0),vec2(1.5)-abs(delta));
                    float weight = weights.x*weights.y;
                    lit += weight*shadowSample((base+vec2(float(x),float(y)))*uShadowTexel,
                        p.z+dot(slope,delta)-bias);
                    weightSum += weight;
                }
            }
            float edge = smoothstep(0.01,0.08,min(min(p.x,p.y),min(1.0-p.x,1.0-p.y)));
            return mix(1.0, lit/weightSum, uShadowStrength*edge);
        }
        void main() {
            // The two radial fades of TexGen.softMote, evaluated together.
            // vUv is relative to the hit. uTint.xy holds the inverse radii.
            if (uMaterial == 9.0) {
                vec2 d = length(vUv) * uTint.xy;
                vec2 pulse = max(vec2(0.0), max(0.8 - 0.875*d, 0.75 - 0.75*d));
                vec3 light = vec3(1.0, 0.22, 0.16) * (0.55 * pulse.x)
                           + vec3(0.85, 0.10, 0.08) * (0.35 * pulse.y);
                // The light round a house at night: the same draped disc, warm (build 1488).
                if (uTint.z > 1.5) {
                    vec2 near = 1.0 - clamp(d, 0.0, 1.0);
                    light = vec3(0.30,0.132,0.039)*near.x*near.x + vec3(0.34,0.204,0.0816)*near.y*near.y;
                }
                gl_FragColor = vec4(light, uAlpha);
                return;
            }
            if (uBuildHeight > 0.0 && (vWorld.y > uBuildHeight ||
                (!gl_FrontFacing && vWorld.y < .002))) discard;
            // Fire uses the three colour channels for two rolling offsets
            // and the width of the fuel bed. Instanced and single
            // quads share the same inputs. The bottom stays over the fuel.
            if (uMaterial == 8.0) {
                vec3 flow = uTint * vInst.rgb;
                float h = 1.0 - vUv.y;
                float x = (vUv.x - 0.5) * 2.0;
                vec3 eddy = texture2D(uTex, vec2(x*0.23 + flow.y, h*0.38 - flow.x)).rgb - 0.5;
                float bend = (eddy.r*1.16 + eddy.b*0.45)*h;
                float dx = x - bend;
                vec2 q = vec2(dx*0.77 + flow.y, h*0.65 - flow.x*2.0);
                vec3 fine = texture2D(uTex, q + eddy.gb*0.14).rgb - 0.5;
                float side = abs(dx) / flow.z;
                float heat = 0.78 - h*1.07 - side*side*1.07
                    + (eddy.g*0.65 + fine.b*1.32 + fine.r*0.71) * (0.52 + h);
                float alpha = smoothstep(-0.13,0.24,heat) * smoothstep(0.02,0.22,h + fine.g*0.12)
                    * (1.0-smoothstep(0.80,1.0,max(h,abs(x))));
                vec3 colour = mix(vec3(0.98,0.16,0.018),vec3(1.0,0.65,0.055),smoothstep(-0.09,0.32,heat));
                colour = mix(colour,vec3(1.0,0.97,0.58),smoothstep(0.36,0.93,heat));
                gl_FragColor = vec4(colour, alpha*uAlpha*vInst.a);
                return;
            }
            if (uVegetation > 0.5 && uClutterFog > 0.5) {
                vec2 fogUv = vWorld.xz / uClutterMapSize + 0.5;
                if (texture2D(uClutterVisibility,fogUv).r < mix(0.06,0.90,waveHash(floor(vRoot*7.0)+3.0))) discard;   // unexplored: fewer blades toward the fog, not a cut edge
            }
            // The top-down map of the ground (EngineOcclusion): what stands on it here and
            // how worn it is. Read by the ground and the grass; nothing under fog, which
            // would give away what the fog hides.
            vec2 ground = vec2(0.0);
            float yardOnly = 0.0;
            bool onGround = (uMaterial > 0.5 && uMaterial < 1.5) || uVegetation > 0.5;
            if (uOcclMap.y > 0.0 && onGround) {
                vec4 standing = texture2D(uOccl, vWorld.xz*uOcclMap.x + 0.5);
                // Wear is read a little to one side or the other, so that a path wanders
                // within its own width instead of running along a ruler; by its root for
                // a tuft, which stands or is gone as a whole (b1426).
                vec2 spot = uVegetation > 0.5 ? vRoot : vWorld.xz;
                spot += 0.26*vec2(sin(spot.y*1.31 + 1.4*sin(spot.x*0.53)), sin(spot.x*1.17 - 1.6*sin(spot.y*0.47)))
                    + 0.16*vec2(sin(spot.y*3.7 + spot.x*1.9), sin(spot.x*4.1 - spot.y*1.6));
                // A building's yard (b1427, green) is worn ground as a path is (alpha), drawn a
                // quarter fainter where it is more than the path; a path through it is a path.
                vec4 trodden = texture2D(uOccl, spot*uOcclMap.x + 0.5);
                ground = vec2(standing.r, max(trodden.a, trodden.g));
                yardOnly = smoothstep(0.0, 0.15, trodden.g - trodden.a);
                if (uClutterFog > 0.5) ground *= step(0.5, texture2D(uClutterVisibility, vWorld.xz/uClutterMapSize + 0.5).a);
            }
            // Grass does not grow where it is walked on: clump by clump it gives out as the
            // ground wears, the first at the faintest track, the last well inside the path
            // (b1426; it stopped within a hand's breadth of one line).
            if (uVegetation > 0.5 && vPebble < 0.5) {
                float hold = waveHash(floor(vRoot*1.6));
                if (ground.y > 0.05 + 0.85*hold*sqrt(hold)) discard;
            }
            vec4 t = texture2D(uTex, vUv);
            // A tree's leaves and needles are cards (b1348, EngineMesh.leafCrown): what is not
            // leaf is cut out. A mipmap averages a leaf's edge with the clear black round it,
            // so its colour is taken back out of its coverage, else a far crown is ringed dark.
            if (uMaterial > 7.1 && uMaterial < 7.5) {
                if (t.a < 0.42) discard;
                t = vec4(t.rgb / t.a, 1.0);
            }
            // The fog of war as mist (overhaul step A8): two soft fields drifting across
            // each other make banks that are a little lighter and denser, and by night
            // the mist is dark, not a grey sheet over a dark land. It only ever thickens:
            // what the fog hides stays as hidden as it was.
            if (uMist > 0.5) {
                vec2 q = vWorld.xz*0.026;
                float bank = waveField(q + uTime*vec2(0.021,0.012)).x*0.62 + waveField(q*2.4 - uTime*vec2(0.017,0.029)).x*0.38;
                if (uMist > 1.5) {
                    // A bank of cloud with a ghost light in it (build 1481): three sizes of billow,
                    // turned to the hour's light, greyer than the land by night.
                    vec3 a = waveField(q*0.62 + uTime*vec2(0.012,0.007)), b = waveField(q*1.55 - uTime*vec2(0.010,0.016)), c = waveField(q*4.1 + uTime*vec2(0.020,-0.011));
                    float billow = a.x*0.5 + b.x*0.33 + c.x*0.17;
                    vec3 up = normalize(vec3(-(a.yz*0.75 + b.yz*0.85 + c.yz*0.55)*0.62, 1.0)).xzy;
                    vec3 sky_ = mix(uFillLow,uFillHigh,0.75), light = sky_*(1.02 + 0.34*billow) + uKey*max(dot(up, uSunDir), 0.0)*(0.70 + 0.50*billow);
                    const vec3 eye_ = vec3(0.30,0.45,0.25);
                    // The fog itself (build 1485; asp67 on the one before: "like a solid snow
                    // cover"). It has no lit side and no far side, which is what made a surface of
                    // it. It is three soft sheets one above the other, seen past each other as the
                    // camera moves, each pushed about by the one below, drifting at its own pace.
                    // Where they are thin the ground shows faintly through. The smallest wisps go
                    // with distance, or the far fog would be wool.
                    vec2 lean = (uEye.xz - vWorld.xz)/max(uEye.y - vWorld.y, 1.0); lean *= min(1.0, 2.5/max(length(lean), 0.001));
                    mat2 drift = mat2(0.90,-0.44,0.44,0.90);        // the way the wind goes; the sheets are drawn out along it
                    vec2 f0 = drift*vWorld.xz, fl = drift*lean;
                    vec3 s1 = waveField((f0 + fl*2.0)*vec2(0.0085,0.0140) + uTime*vec2(-0.006,0.001) + 9.0);
                    vec3 s2 = waveField((f0 + fl*7.0)*vec2(0.0180,0.0330) + vec2(s1.z,-s1.y)*0.70 + uTime*vec2(-0.022,0.004) + 23.0);
                    vec3 s3 = waveField((f0 + fl*13.0)*vec2(0.0400,0.0780) + vec2(s1.z,-s1.y)*0.80 + vec2(s2.z,-s2.y)*0.90 + uTime*vec2(-0.066,0.010) + 51.0);
                    float s4 = waveField((f0 + fl*16.0)*vec2(0.0900,0.1850) + vec2(s2.z,-s2.y)*1.20 + vec2(s3.z,-s3.y)*0.90 + uTime*vec2(-0.200,0.030) + 77.0).x;
                    float near_ = 1.0 - smoothstep(120.0, 460.0, vDepth);
                    float body = mix(s1.x*0.40 + s2.x*0.36 + s3.x*0.24, s1.x*0.24 + s2.x*0.27 + s3.x*0.29 + s4*0.20, near_);
                    float dense = smoothstep(0.31, 0.66, body);
                    vec3 fog = t.rgb*(0.78 + 0.18*dense)*mix(vec3(1.0), light/max(dot(light, eye_),0.001), 0.08*(1.0 - uNight))*mix(vec3(1.0), vec3(0.38,0.39,0.405), uNight);
                    // What the ghost light is measured on: the dark mist it was made for and
                    // approved over. What it adds there it adds here, no more and no less.
                    vec3 lit = vec3(0.0567,0.0665,0.0897)*light;
                    lit = mix(lit, dot(lit, eye_)*vec3(0.86,0.99,1.14), 0.62*uNight)*(1.0 - 0.34*uNight);
                    // Threads of cold blue wander through the bank, dim, widen and gather again, and
                    // more of it comes through along the shore of what is known, where the bank is
                    // thin. All of it is made of place and time and of how thick the fog is drawn
                    // there anyway, so it tells nothing of what lies under it.
                    float n = waveField(q*1.25 + (a.yz + b.yz)*0.30 + uTime*vec2(-0.013,0.010) + 17.0).x*0.68
                        + waveField((q*1.25 + (a.yz + b.yz)*0.30 + uTime*vec2(-0.013,0.010))*2.4 + 5.0).x*0.32;
                    float thread = max(0.0, 1.0 - abs(n - 0.5)*(4.6 + 5.0*b.x))*smoothstep(0.18, 0.66, c.x*0.55 + b.x*0.45);
                    float where = 0.18 + 0.82*smoothstep(0.26, 0.62, waveField(q*0.42 + uTime*vec2(0.006,-0.009) + 41.0).x);
                    float breath = 0.68 + 0.32*sin(uTime*0.55 + a.x*9.0);
                    float thick = t.a*0.913, shore = 1.0 - smoothstep(0.66,0.98,thick);
                    float glow = ((thread*thread*thread*0.84 + thread*0.19)*where + shore*(0.19 + 0.64*waveField(q*2.6 + uTime*vec2(0.03,-0.02)).x))*breath;
                    vec3 ghost = mix(vec3(0.17,0.60,1.28), vec3(0.38,0.84,1.28), smoothstep(0.30,0.72,waveField(q*0.37 + 71.0).x));
                    lit *= 0.90 + 0.10*uNight;
                    vec3 haunted = lit + ghost*glow*mix(0.42, 0.30, uNight);
                    // The bank lies over all of the fog, its light only over land nobody has seen.
                    // How thick the fog is drawn tells them apart: .91 there (.80 for a
                    // spectator), nothing over land seen once (FogOfWarManager.FOG_TONES), and in
                    // between the soft edge. Half of the light it had at first, as the eye sees
                    // it: taken after the root (asp67, build 1483).
                    float unseen = smoothstep(0.72, 0.88, t.a);
                    float thin = mix(0.58, 1.04, dense);           // how much of the fog's thickness is here
                    t.rgb = fog + 0.5*unseen*0.913/thin*(sqrt(haunted/(1.0 + 0.35*haunted)) - sqrt(lit/(1.0 + 0.35*lit)));
                    // Thicker where the sheets lie over each other, thinner between them; and its
                    // edge is torn like fog and not drawn like a line.
                    bank = 2.2*(1.0 - t.a)*dense;
                    t.a *= thin;
                } else t.rgb *= (0.86 + 0.30*bank)*mix(vec3(1.0), vec3(0.33,0.35,0.39), uNight);
                t.a = min(1.0, t.a*(1.0 + 0.16*bank));
            }
            vec3 base = t.rgb * uTint * vInst.rgb;
            // A painted figure (js/engine/figures.js). Its sheet's alpha says whose colour a place is:
            // a third the seat's, two thirds its own, all of it its own and polished. No brighter than it
            // is painted: at first it was, and beside anything else on the map it looked lit by itself. And
            // a little less colourful (build 1541, asp67: "color and contrast still look a bit alien"): the
            // cards are painted for white paper. Now their strongest colours are as strong as the other
            // peoples' (tools' measure: 12 of 100 at noon, 16 before; houses have 14).
            float shine = uMaterial > 2.5 && uMaterial < 3.5 ? 1.0 : 0.0;
            bool painted = uMaterial > 9.1 && uMaterial < 9.3;
            if (painted) {
                // The face he wears: another place on the sheet, and on the way to it both at once.
                vec2 inside = step(uFaceAt.xy, vUv)*step(vUv, uFaceAt.zw);
                if (uFaceAt.z > 0.0) {
                    vec4 worn = texture2D(uTex, vUv + (uMood < 1.0 ? uFaceTo.xy : uFaceTo.zw));
                    if (uMood > 0.0 && uMood < 1.0) worn = mix(worn, texture2D(uTex, vUv + uFaceTo.zw), uMood);
                    t = mix(t, worn, inside.x*inside.y);
                }
                base = t.rgb * mix(uTint*1.14 + 0.02, vec3(1.0), clamp(t.a*3.0 - 1.0, 0.0, 1.0)) * vInst.rgb;
                base = 0.005 + 0.95*mix(vec3(dot(base, vec3(0.299,0.587,0.114))), base, 0.88);
                shine = clamp(t.a*3.0 - 2.0, 0.0, 1.0)*0.55;
                if (uMaterial > 9.24) {      // a building after its card (js/engine/cardhouses.js); its rubble under soot
                    base = min(vec3(1.0), base*1.06);
                    base = mix(vec3(dot(base, vec3(0.299,0.587,0.114))), base, 0.94);
                    base = mix(base, mix(base, dot(base, vec3(0.299,0.587,0.114))*vec3(1.0,0.93,0.85), 0.42)*0.66, clamp((uMaterial - 9.252)*36.0, 0.0, 1.0));
                }
            }
            // A felled tree's cut faces (b1363, EngineRenderer._cutFace): discs in the bark's own
            // batch, so a chunk of forest draws no more, told apart by a V below -1. Pale wood
            // with growth rings a little off round, the bark's grain in it, a rim of bark.
            if (uMaterial > 6.2 && uMaterial < 6.3 && vUv.y < -1.0) {
                vec2 c = vec2(vUv.x, vUv.y + 3.0) - 0.5;
                float r = length(c) * 2.0, a = atan(c.y, c.x);
                float rings = 0.5 + 0.5 * sin((r * (5.0 + 0.6 * sin(a * 3.0)) + 0.15 * sin(a * 5.0)) * 6.2832);
                float grain = dot(t.rgb, vec3(0.299, 0.587, 0.114));
                vec3 wood = vec3(0.86, 0.72, 0.52) * (0.84 + 0.12 * rings) * (0.88 + 0.3 * grain) * (1.0 - 0.18 * r * r);
                base = mix(wood, base, smoothstep(0.80, 0.93, r));
            }
            // The woods' leaves (b1330, look step 3): no two stands quite the same green. A field
            // over the world, about a tree across and a grove across, warms or deepens them. In
            // the shader, so a chunk of forest stays one draw a tint (worldFoliage is 7.25).
            if (uMaterial > 7.1 && uMaterial < 7.5 && uAtmosphere > 0.5) {
                float leaf = waveField(vWorld.xz / 9.0).x * 0.55 + waveField(vWorld.xz / 47.0 + 31.7).x * 0.45;
                leaf = clamp((leaf - 0.5) * 1.7 + 0.5, 0.0, 1.0);
                base *= leaf < 0.5 ? mix(vec3(0.84, 0.93, 0.90), vec3(1.0), leaf * 2.0) : mix(vec3(1.0), vec3(1.10, 1.05, 0.82), leaf * 2.0 - 1.0);
            }
            // Bent over in a gust, the blades show their paler side: the wave one sees cross a field.
            if (uVegetation > 0.5) base *= mix(0.90,1.06,vGrassTip) * (1.0 + 0.15*vGust*vGrassTip);
            if (uVegetation > 0.5) t = vec4(t.rgb, 1.0);    // of the ground's picture it takes the colour, not the savanna's mark
            // What still stands beside a path is trodden and dry: it goes toward the soil.
            if (uVegetation > 0.5 && vPebble < 0.5 && ground.y > 0.004)
                base = mix(base, uSoil.rgb*mix(0.62,1.12,vGrassTip), 0.62*smoothstep(0.02,0.42,ground.y));
            if (uVegetation > 0.5 && vPebble > 0.5) base = mix(
                mix(vec3(.19,.175,.15),vec3(.32,.30,.265),vUv.y),
                vec3(mix(.40,.50,vUv.y)),uGrayGravel);
            vec3 n = normalize(vNormal);
            // Both sides of the one blade face the sky. Mirror only its lean
            // on the back, as on the old reverse-wound triangle.
            if (uVegetation > 0.5 && vPebble < 0.5 && !gl_FrontFacing) n.xz = -n.xz;
            // Relief from the texture (b1329, look step 3): mortar, the edges of tiles, the
            // seams of planks are lower than what they part, so they turn from the sun. The
            // height is the texel's brightness; its slope comes from two more taps, along the
            // face level (u) and up it (v runs down), as the building's patterned textures are
            // laid since b1327. The taps sit three texels apart, one mip level softer: a mortar
            // line is 2 cm, under a pixel, but the bevel of a stone it blurs into is not.
            // Faded out with distance, before the taps would shimmer.
            if (uBump > 0.0 && uAtmosphere > 0.5) {
                float far = 1.0 - smoothstep(80.0, 150.0, length(uEye - vWorld));
                if (far > 0.0) {
                    vec3 L = vec3(0.299, 0.587, 0.114);
                    float h0 = dot(texture2D(uTex, vUv, 1.0).rgb, L);
                    float hu = dot(texture2D(uTex, vUv + vec2(uBump * 3.0, 0.0), 1.0).rgb, L) - h0;
                    float hv = dot(texture2D(uTex, vUv - vec2(0.0, uBump * 3.0), 1.0).rgb, L) - h0;
                    vec3 tu = abs(n.y) > 0.999 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(n.z, 0.0, -n.x));
                    vec3 tv = cross(n, tu);
                    n = normalize(n - (hu * tu + hv * tv) * 5.0 * far * uReliefStrength);
                }
            }
            // The build cut exposes the reverse of the original material.
            // Invert the perturbed normal so mortar and grain face the room.
            // The lip catches more sky light than the recess beneath it.
            if (uBuildHeight > 0.0 && !gl_FrontFacing) {
                n = -n;
                float depthBelowCut = uBuildHeight - vWorld.y;
                float opening = 1.0 - smoothstep(0.0, 1.65, depthBelowCut);
                base *= mix(vec3(0.69,0.65,0.61), vec3(0.95,0.91,0.86), opening);
            }
            vec3 eye = normalize(uEye-vWorld);
            float groundCover = 1.0, relief = 1.0;
            // The coast's map: how much of the point is water, how far out it lies, and how
            // wet the sand is above the waterline (TexGen.coastMask). The open sea beyond
            // the ground's rim is all water, and deep.
            vec3 coast = uMaterial > 1.5 && uMaterial < 2.5 ? vec3(1.0)
                : (uMaterial > 0.5 && uMaterial < 1.5 ? texture2D(uCoast,vUv).rgb : vec3(0.0));
            float water = coast.r;
            if (uMaterial > 0.5 && uMaterial < 1.5) {
                // Mipmapped detail lives in world metres, so close-up ground no
                // longer magnifies a single map texel into a smooth colour blob.
                // A second rotated scale breaks repetition; fade it in overview
                // shots and underwater rather than producing distant shimmer.
                // The fade ran 120-320 from the eye (b1360: to 900). The camera stands 5.7
                // times the zoom away, so the grain began to go at halfH 21 and was gone by 56,
                // short of where the grass thins (90): beyond it the ground was the map's
                // colour alone, "clinically smooth" (asp67, 8 December 2026), and on Low, which
                // draws no grass, from the default zoom on. The mipmaps keep it from shimmering.
                vec2 a=texture2D(uGroundDetail,vWorld.xz/16.0).rg-vec2(0.502);
                vec2 b=texture2D(uGroundDetail,mat2(0.8,0.6,-0.6,0.8)*vWorld.xz/39.0).rg-vec2(0.502);
                float cover=clamp(dot(vec4(base,1.0),uGroundCover),0.0,1.0);
                groundCover=cover;
                // The savanna's straw (savanna.js) is marked in the picture's alpha: grown over,
                // whatever its colour, and coarser in its fibre than a meadow.
                float straw=clamp((1.0-t.a)*4.05,0.0,1.0);
                cover=max(cover,straw);
                float grain=(mix(a.g, a.r, cover)*0.85+mix(b.g,b.r,cover)*0.35)*(1.0+0.9*straw);
                float eyeDistance=distance(uEye,vWorld);
                float nearDetail=1.0-smoothstep(120.0,900.0,eyeDistance);
                base*=1.0+grain*nearDetail*(1.0-water);
                // The far ground (b1361). Seen from afar the grain above is centimetres across and
                // the mipmaps average it away (b1360 measured it at about one level of brightness
                // in 255), so the same sheet is laid again 110 and 270 units wide: its fibre and
                // grain become clumps a pixel or two across, a meadow's or bare earth's mottle,
                // where the grass thins out (halfH 90 to 160) and on Low, which draws none. The
                // lighter clumps of a meadow lean to straw, as the grass's paler tips do. A
                // texture of the ground, not grass: it stands where no blade is drawn.
                float farDetail=smoothstep(250.0,600.0,eyeDistance)*(1.0-water);
                if(farDetail>0.0){
                    vec2 fa=texture2D(uGroundDetail,mat2(0.6,-0.8,0.8,0.6)*vWorld.xz/110.0).rg-vec2(0.502);
                    vec2 fb=texture2D(uGroundDetail,mat2(0.28,0.96,-0.96,0.28)*vWorld.xz/270.0).rg-vec2(0.502);
                    float clumps=mix(fa.g,fa.r,cover)*FAR_GRAIN+mix(fb.g,fb.r,cover)*(FAR_GRAIN*0.5);
                    // Recover a little fibre as the fine mip levels disappear.
                    base*=1.0+clumps*farDetail*(1.0+.45*smoothstep(650.0,1700.0,eyeDistance));
                    base*=mix(vec3(1.0),vec3(1.04,1.02,0.90),clamp(clumps*FAR_STRAW,0.0,1.0)*cover*farDetail);
                }
                float patch=clamp((.5+.28*sin(vWorld.x*.047+vWorld.z*.023)+.22*sin(vWorld.z*.061-vWorld.x*.019)-.3)/.4,0.0,1.0);
                float gravel=texture2D(uGroundDetail,vWorld.xz/16.0).b;
                float dry=1.0-smoothstep(.45,.9,cover);
                // The beach is sand, not the bare earth inland: no gravel in it (build 1520).
                float ashore=(1.0-coast.b)*48.0;       // from the waterline, in units (TexGen.SHORE_INLAND)
                float sandy=(1.0-smoothstep(17.0,31.0,ashore))*(1.0-water);
                gravel*=smoothstep(29.0,43.0,ashore+(waveField(vWorld.xz*0.16).x-0.5)*9.0);
                #ifdef BEACH_SAND
                if(sandy>0.0) {
                    vec2 lay=vWorld.xz/12.0;                               // TexGen.SAND_TILE
                    mat2 other=mat2(0.62,0.78,-0.78,0.62);
                    vec3 drift=waveField(vWorld.xz*0.055+7.0);
                    lay+=drift.yz*0.035;                                    // no two sheets lie alike
                    vec3 s1=texture2D(uSand,lay).rgb, s2=texture2D(uSand,other*lay*0.61+0.37).rgb;
                    // The ripples' slope toward the sun, from the height a hand's breadth on: they
                    // are lit by the light there is, and lie flat where the waves reach.
                    vec2 step_=normalize(uSunDir.xz+vec2(0.0001))*0.0075;
                    float rise=mix(s2.r-texture2D(uSand,other*(lay+step_)*0.61+0.37).r, s1.r-texture2D(uSand,lay+step_).r, smoothstep(0.35,0.65,drift.x));
                    float close=1.0-smoothstep(90.0,520.0,eyeDistance), dryBeach=smoothstep(4.0,9.0,ashore);
                    base*=1.0+sandy*((s1.g+s2.g-1.004)*0.30*close + rise*0.95*close*mix(0.12,1.0,dryBeach) + (s1.r-0.502)*0.10*dryBeach);
                    float bits=(s1.b-0.502+(s2.b-0.502))*2.3*close*sandy;
                    base=mix(base,vec3(0.93,0.90,0.83),clamp(bits,0.0,1.0)*0.75);
                    base=mix(base,base*vec3(0.42,0.41,0.42),clamp(-bits,0.0,1.0)*0.8);
                    // What the last high waters left: a loose, frayed line of weed and crumbs, here
                    // and there a second one. Crumbs close by, a faint thread from afar.
                    vec2 bow=vec2(waveField(vWorld.xz*0.085).x,waveField(vWorld.xz*0.11+19.0).x)-0.5;
                    vec2 off_=abs(vec2(ashore-6.2,ashore-8.4)+bow*vec2(4.6,5.4));
                    float frays=waveField(vWorld.xz*vec2(5.3,6.1)).x*0.6+waveField(vWorld.xz*13.0+5.0).x*0.4;
                    vec2 much=(1.0-smoothstep(0.0,1.05,off_))*vec2(smoothstep(0.34,0.72,waveField(vWorld.xz*0.17+3.0).x),0.7*smoothstep(0.62,0.86,waveField(vWorld.xz*0.14+41.0).x));
                    float weed=max(much.x,much.y);
                    weed*=mix(0.10,0.8*smoothstep(0.80-0.42*weed,0.94-0.30*weed,frays+0.12),close);
                    base=mix(base,base*vec3(0.46,0.42,0.34),weed*sandy);
                    grain*=1.0-0.8*sandy;
                }
                #endif
                vec3 gravelColor=mix(base*.56,vec3(.45),uGrayGravel);
                base=mix(base,gravelColor,gravel*dry*patch*(1.0-water)*uPebbleGround);
                // Snow and sand in full sun left the tone curve near white and the bloom
                // at full strength on top, washing out their detail: dry ground on those
                // maps is a touch darker (gamerenderer sets the gain per theme).
                base*=mix(uGroundGain,1.0,water);
                // Worn ground goes toward the bare soil of this land (uSoil, and how far),
                // the ground's own grain and a slow wobble breaking the edge of a path.
                // Only where the ground IS worn, and the breaking-up grows with the wear:
                // as first written (build 1176) the grain alone passed the threshold, so
                // unworn ground everywhere took specks of soil, in Simple lighting and on
                // Low too, where nothing is meant to wear at all.
                if(ground.y>0.004){
                    float edge=(grain*0.5+0.09*sin(vWorld.x*0.83+vWorld.z*0.41)*sin(vWorld.z*0.67-vWorld.x*0.29))*min(1.0,ground.y*6.0);
                    float worn=smoothstep(0.06,0.66,ground.y+edge)*(1.0-water);
                    // Pale dust at the sides, dark trodden earth along the middle (b1426), both
                    // with clods and patches in them: one even colour read as a painted stripe.
                    float clod=texture2D(uGroundDetail,mat2(0.96,0.28,-0.28,0.96)*vWorld.xz/5.3).g-0.502;
                    float patches=waveField(vWorld.xz*0.62).x-0.5;
                    float core=smoothstep(0.38,0.94,ground.y+patches*0.42+clod*0.4+grain*0.2);
                    vec3 earth=uSoil.rgb*(1.12+grain*0.9+clod*1.1+patches*0.2)*(1.0-0.54*core);
                    // A few small stones trodden into it.
                    float grit=texture2D(uGroundDetail,mat2(0.8,-0.6,0.6,0.8)*vWorld.xz/11.0).b*nearDetail;
                    earth=mix(earth,mix(vec3(0.60,0.56,0.48),vec3(0.62),uGrayGravel)*(0.8+grain),grit*0.75);
                    base=mix(base,earth,worn*min(1.0,uSoil.a*(1.0+0.7*core))*(1.0-(1.0-YARD_SHOW)*yardOnly));
                    groundCover*=1.0-worn;
                }
            }
            #ifdef ROLLING_GROUND
            // The grass and soil share a cooler valley floor and drier ridges.
            // Fade to the original palette on the beach, where height is zero.
            if (onGround) {
                float dry = smoothstep(1.0,7.3,vAltitude);
                vec3 tint = mix(vec3(.79,.90,.94),vec3(1.16,1.08,.88),dry);
                base *= mix(vec3(1.0), tint, smoothstep(0.0,1.0,vAltitude)*groundCover*(1.0-water)*(1.0-0.45*uCalm));
            }
            // Emphasise the sun-facing slopes from the actual mesh normals.
            if (uMaterial > 0.5 && uMaterial < 1.5)
                base *= 1.0 + mix(3.2,1.65,smoothstep(650.0,1700.0,vDepth))
                    * clamp(dot(n.xz,uSunDir.xz),-.095,.095) * (1.0-water) * uShine * (1.0-0.62*uCalm);
            if (onGround && uCalm > 0.0) n = normalize(mix(n, vec3(0.0,1.0,0.0), 0.55*uCalm*(1.0-water)));
            #endif
            // Some of the light is in its painting, so its dark side stays a little lighter than others'.
            // Only a little: lit nearly alike all round, they looked cut out of paper (build 1532).
            if (painted) n = normalize(n + vec3(0.0,0.08,0.0));
            float sun = painted ? 0.08 + 1.02*max(dot(n,uSunDir),0.0) : max(dot(n,uSunDir),0.0);
            vec3 legacy = base*(uAmbient + uSunColor*sun);
            // Open ground is not one flat fill (overhaul step A3): three slow waves, 40 to
            // 160 units long, make it a little lighter here and darker there, lean the
            // meadow toward dry or lush with them (uGroundVary: how much lighter and
            // darker, how much of the lean), and shade their slopes against the sun as
            // if the land rolled. The grass on it follows, or it would lie over the
            // patches like a sheet. Atmospheric only: the sum for Simple lighting is taken
            // above, from the plain colour.
            if (uAtmosphere > 0.5 && uGroundVary.x > 0.0 && ((uMaterial > 0.5 && uMaterial < 1.5) || (uVegetation > 0.5 && vPebble < 0.5))) {
                vec2 q=vWorld.xz;
                float w1=q.x*0.021+q.y*0.034, w2=q.y*0.047-q.x*0.031+1.7, w3=q.x*0.083+q.y*0.071+0.6;
                float broad=0.4*sin(w1)+0.35*sin(w2)+0.25*sin(w3);
                vec2 slope=vec2(0.4*0.021*cos(w1)-0.35*0.031*cos(w2)+0.25*0.083*cos(w3),
                    0.4*0.034*cos(w1)+0.35*0.047*cos(w2)+0.25*0.071*cos(w3));
                float land=1.0-water;
                base*=1.0+land*uGroundVary.x*broad;
                base*=mix(vec3(1.0),mix(vec3(0.95,1.0,0.93),vec3(1.06,1.0,0.90),broad*0.5+0.5),land*groundCover*uGroundVary.y);
                #ifndef ROLLING_GROUND
                relief=1.0-land*82.0*uGroundVary.x*dot(slope,uSunDir.xz);
                #endif
            }
            // Atmospheric: light is added up in linear space and brought back to the
            // display at the end (a square and a square root stand in for the display
            // curve). The key light is the sun or the moon; the fill comes from the sky
            // above and, warmer and weaker, from the lit ground below.
            vec3 albedo = base*base;
            // Wet sand (overhaul step A7): above the waterline the beach is darker where the
            // last wave reached, and that line moves up and down the beach with the swash,
            // unevenly along it. A little of the sky lies on it.
            float wetSand = 0.0, swash = 0.5;
            if (uMaterial > 0.5 && uMaterial < 1.5 && coast.b > 0.875 && water < 0.99) {
                swash = 0.5 + 0.5*sin(uTime*0.6 + waveField(vWorld.xz*0.07).x*6.2832);
                wetSand = smoothstep(0.34 - 0.24*swash, 0.80, coast.b*8.0 - 7.0)*(1.0-water);
                albedo *= 1.0 - 0.33*wetSand;
            }
            // Contact shading (uOcclMap: one over the map's span, then the strength). The
            // ground and the grass darken by what stands on them (read above). Things that stand
            // darken toward their own foot. The fill is taken in full and the key light
            // by three quarters: with the fill alone the ground beside a sunlit wall
            // hardly changed.
            float contact = 1.0;
            if (uOcclMap.y > 0.0) {
                if (onGround) {
                    contact = 1.0 - ground.x*uOcclMap.y;
                } else if (uMaterial < 0.5) {
                    contact = mix(1.0 - 0.55*uOcclMap.y, 1.0, smoothstep(0.0, 1.5, vWorld.y));
                } else if (uMaterial > 2.5) {
                    contact = mix(1.0 - 0.55*uOcclMap.y, 1.0, smoothstep(0.0, 1.5, vWorld.y));
                }
            }
            // Procedural micro-cavity & sunlit sheen relief (G1): zero extra texture taps,
            // uses already-sampled texel luminance so stone courses/roof tiles catch grazing sun at ~0 ms GPU cost.
            if (uAtmosphere > 0.5 && uReliefStrength > 0.0 && uMaterial > 3.5 && uMaterial < 6.5) {
                float lum = dot(t.rgb, vec3(0.299, 0.587, 0.114));
                float cavity = clamp((lum - 0.52) * 0.48, -0.18, 0.18);
                relief *= 1.0 + cavity * uReliefStrength;
            }
            // Drifting cloud shadows (G2): lightweight analytic 2-sine bands on ground only
            // (~20x faster than waveField, 0 extra texture reads, modulates direct uKey only).
            if (uAtmosphere > 0.5 && uCloudShadow > 0.0 && uMaterial > 0.5 && uMaterial < 1.5) {
                vec2 cp = vWorld.xz * 0.014 + uTime * vec2(0.06, 0.035);
                float cl = 0.5 + 0.28 * sin(cp.x + 0.6 * sin(cp.y * 0.8)) + 0.22 * sin(cp.y * 1.15 - cp.x * 0.55 + uTime * 0.025);
                relief *= 1.0 - uCloudShadow * smoothstep(0.56, 0.90, cl) * (1.0-0.6*uCalm);
            }
            vec3 light = mix(uFillLow,uFillHigh,n.y*0.5+0.5)*contact + uKey*sun*relief*visibility(n)*mix(1.0,contact,0.75);
            // Shade is a cool, dim copy of the light elsewhere; it would turn painted gilt green. No more
            // than a trace, or the evening's light is on everything but them.
            if (painted) light = mix(light, vec3(dot(light, vec3(0.299,0.587,0.114))), 0.08*(1.0 - uNight));
            // Large plastered walls in the shade took all of the sky's blue: warmer there, by day.
            if (painted && uMaterial > 9.24) light = mix(light, dot(light, vec3(0.299,0.587,0.114))*vec3(1.10,1.0,0.84), 0.45*(1.0 - uNight));
            vec3 col = albedo*light + uSky*uSky*wetSand*0.07;
            // Sky light along an edge turned away from the eye, on things that stand:
            // it is what lifts a figure off the ground at night.
            float edge = uMaterial < 0.5 || uMaterial > 2.5 ? 1.0-max(dot(n,eye),0.0) : 0.0;
            col += albedo*uFillHigh*edge*edge*edge*uRim;
            // By moonlight things lose their colour (EngineAtmosphere.TINT). Here, where only the
            // moon and the sky have shone on them: what lamps, fires and windows add below keeps its own.
            if (uPale > 0.0) {
                col = sqrt(col);
                col = mix(col, vec3(dot(col,vec3(0.299,0.587,0.114))), uPale);
                col *= col;
            }
            if (uMaterial < 0.5 || uMaterial > 2.5) {
                // A soft key from above keeps the original cloth and badge colours.
                // A little sky reflection catches dark hair and leather at grazing angles.
                if (uFigureFill > 0.0) {
                    float top = 0.5 + 0.5*n.y;
                    col += uFigureFill*contact*(albedo*(0.26+0.74*top)
                        + vec3(0.040,0.055,0.080)*edge*edge*top);
                }
            }
            // One nearby entrance lamp per building, without extra light/shadow passes.
            for(int i=0;i<3;i++){
              vec4 localLight=uLocalLights[i];
              if(localLight.w>0.0){
                vec3 delta=localLight.xyz-vWorld;
                float d2=dot(delta,delta);
                float facing=max(0.0,dot(n,delta*inversesqrt(max(.01,d2))));
                float reach=facing*localLight.w/(1.0+d2*1.7);
                col+=albedo*vec3(1.0,.30,.045)*reach*5.2;
                legacy+=base*vec3(1.0,.46,.12)*reach*1.8;
              }
            }
            if (shine > 0.0) {
                // Broad polished highlight plus sky rim; silver stays silver.
                vec3 specTint=mix(vec3(1.0),base,0.3);
                float spec=pow(max(dot(n,normalize(eye+uSunDir)),0.0),48.0);
                float rim=pow(1.0-max(dot(n,eye),0.0),4.0);
                col += shine*(specTint*uKey*spec*0.6 + uSky*uSky*rim*0.3);
            } else if (uAtmosphere > 0.5 && uReliefStrength > 0.0 && uMaterial > 3.5 && uMaterial < 6.5) {
                // Restrained material specular (G1): masonry mineral glint, ceramic roof tile sheen, satin wood.
                float gloss = uMaterial < 4.5 ? 24.0 : (uMaterial < 5.5 ? 30.0 : 14.0);
                float specK = uMaterial < 4.5 ? 0.11 : (uMaterial < 5.5 ? 0.20 : 0.08);
                float spec = pow(max(dot(n, normalize(eye + uSunDir)), 0.0), gloss);
                col += mix(vec3(1.0), base, 0.45) * uKey * spec * specK * uReliefStrength;
            } else if (uAtmosphere > 0.5 && uReliefStrength > 0.0 && uMaterial > 6.5 && uMaterial < 7.5) {
                // Backlit foliage translucency & soft wrap light (G1).
                float back = pow(max(dot(-uSunDir, eye), 0.0), 3.0) * (1.0 - max(n.y, 0.0) * 0.45);
                float wrap = max(0.0, (dot(n, uSunDir) + 0.35) / 1.35) * 0.16;
                col += albedo * uKey * (back * 0.38 + wrap) * uReliefStrength;
            }
            // Lit windows: a building's panes are a batch of their own (EngineBuildings, pane):
            // 10 the dark opening, 11 a paper screen. From dusk some rooms are up and some
            // asleep, by where they are, so a house keeps its own from night to night; each
            // breathes a little, like a flame. Nobody is in while the house is being built.
            if (uMaterial > 9.5 && uNight > 0.12 && uBuildHeight <= 0.0) {
                vec2 room = vec2(vWorld.x*0.55 + vWorld.y*0.9, vWorld.z*0.55 - vWorld.y*0.7);
                float awake = smoothstep(0.20 - 0.10*uPane, 0.32 - 0.12*uPane, waveField(room + 40.0).x + 0.16*(1.0 - uNight));
                if (uMaterial > 11.5) awake = 1.0;      // 12: one great hall, whose arches are lit all or none
                float lamp = smoothstep(0.12, 0.62, uNight)*awake;
                float flame = 0.92 + 0.06*sin(uTime*5.1 + room.x*3.0) + 0.04*sin(uTime*8.7 + room.y*5.0);
                if (uMaterial > 10.5 && uMaterial < 11.5) col = mix(col, vec3(1.75,0.86,0.30)*(0.80 + 0.20*flame), lamp*0.80);
                else col = mix(col, (uMaterial > 11.5 ? 0.45 + 1.1*dot(t.rgb, vec3(0.299,0.587,0.114)) : 1.0)*vec3(3.1,1.25,0.27)*(1.0 + 0.8*uPane)*(0.70 + 0.50*waveField(vWorld.xy*2.3 + vWorld.zy*1.9).x)*flame, lamp);
            }
            if (water > 0.01) {
                // World coordinates keep offshore and coastal waves continuous.
                // Both scales ride the same current instead of fighting each
                // other. Spatial rotation still keeps the surface irregular.
                vec2 p = vWorld.xz - vec2(0.56,-0.28)*uTime;
                vec3 swell=waveField(p*0.032);
                mat2 turn=mat2(0.8,0.6,-0.6,0.8);
                vec3 chop=waveField(turn*p*0.11);
                // Suppress fine slopes in distant/overview shots; no glitter aliasing.
                float detail=1.0-smoothstep(100.0,550.0,distance(uEye,vWorld));
                vec2 grad=swell.yz*0.13 + vec2(dot(turn[0],chop.yz),dot(turn[1],chop.yz))*0.075*detail;
                vec3 wn=normalize(vec3(-grad.x,1.0,-grad.y));
                float fresnel=0.035+0.965*pow(1.0-max(dot(eye,wn),0.0),5.0);
                float towardSun=max(dot(wn,normalize(eye+uSunDir)),0.0);
                float glint=pow(towardSun,48.0);
                // The shallows (overhaul step A7): for the first stretch out from the beach
                // the water is clear over pale sand -- lighter, greener, mirroring less of
                // the sky -- and the light the ripples gather plays on the bottom.
                float shallow=1.0-smoothstep(0.0,0.42,coast.g);
                shallow*=shallow;
                vec3 body=base*vec3(0.72,0.96,1.02);
                body=mix(body,body*vec3(1.24,1.30,1.10)+vec3(0.015,0.035,0.025),shallow);
                float caustic=waveField(p*0.46).x*waveField(turn*p*0.39+vec2(3.1,7.7)).x;
                body*=1.0+0.55*shallow*detail*smoothstep(0.28,0.52,caustic);
                // In the evening the troughs take the colour of the sky too, or the sea is striped blue.
                if (uSkyOn > 0.5) body=mix(body,uSkyMid*vec3(0.62,0.60,0.80),0.72*uDuskNow*(1.0-shallow));
                vec3 sea=mix(body*mix(vec3(1.0),vec3(0.38,0.48,0.65),uNight*(1.0-0.6*uDuskNow)),
                    uSkyOn > 0.5 ? skyColour(normalize(reflect(-eye,wn)*vec3(1.0,0.55,1.0)), uMoonDisc.w*uAbove.z)*mix(0.90,0.72,uDuskNow) : uSky*0.72,
                    fresnel*(uSkyOn > 0.5 ? 0.88 : 0.8)*(1.0-0.5*shallow));
                float calm_ = 1.0;
                if (uSkyOn > 0.5) {
                    sea *= mix(1.0, mix(0.62, 0.95, smoothstep(0.30, 0.03, eye.y)), uDuskNow);   // the water itself is dark by then; far out it is the burning sky
                    // The path of light on the water, below the sun or the moon (build 1497).
                    float sunOn = uSunDisc.w*smoothstep(0.72, 0.42, uSunDisc.y), moonOn = uMoonDisc.w*uNight*smoothstep(0.72, 0.42, uMoonDisc.y);
                    calm_ = max(uAbove.x, uAbove.z)*(1.0 - max(sunOn*gathered(uSunDisc.y), moonOn*gathered(uMoonDisc.y)));      // and none from a disc that is down
                    if (sunOn + moonOn > 0.0) {
                        float far_ = smoothstep(0.16, 0.02, eye.y), away = distance(uEye,vWorld), sparks = glints(vWorld.xz, away, eye.y), grain = glints(vWorld.xz*2.6 + 31.0, away*2.2, eye.y);
                        float hot = smoothstep(0.004, 0.10, uSunDisc.y), wet = smoothstep(0.35, 0.95, water);      // not on wet sand
                        sea = lightPath(sea, uSunDisc.xyz, uAbove.xy, 0.0085, eye, grad, sparks, grain, far_, mix(vec3(1.0,0.68,0.25), vec3(1.0,0.97,0.88), hot), sunOn*wet, true);
                        sea = lightPath(sea, uMoonDisc.xyz, uAbove.zw, 0.0055, eye, grad, sparks, grain, far_, vec3(0.74,0.83,0.96), moonOn*0.85*wet, false);
                    }
                }
                // The sun on the sea: the tight glint it always had, and with it glitter --
                // a finer set of ripples whose facets flash where they happen to mirror the
                // sun to the eye, twinkling as they pass. Both show only when the camera
                // looks toward the sun, at about the sun's own height. (The camera sees
                // every point of the sea from almost the same direction, so the glitter
                // lies on all the water in view, not in a path narrowing to the horizon.)
                vec3 fine=waveField(turn*p*0.83+vec2(5.3,1.7));
                vec2 facet=grad+vec2(dot(turn[0],fine.yz),dot(turn[1],fine.yz))*0.22*detail;
                float flash=pow(max(dot(normalize(vec3(-facet.x,1.0,-facet.y)),normalize(eye+uSunDir)),0.0),160.0);
                float twinkle=0.30+0.70*smoothstep(0.45,0.80,waveField(p*2.7+vec2(uTime*0.6,0.0)).x);
                sea += calm_*uShine*uSunColor*(glint*0.42 + flash*twinkle*detail*0.85);      // not beside a path of light
                sea *= 0.98+swell.x*0.04;
                // The sea keeps the look it was tuned to: its own shoulder, then into
                // linear with the rest.
                sea = sea/(vec3(1.0)+sea*0.16)*1.12;
                col = mix(col,sea*sea,water);
                // Foam (overhaul step A7): bands that roll in toward the beach over the last
                // fifteen units, about six apart and a little under a unit a second, ragged
                // and bent by a slow wave along the shore; and a line of it where the water
                // lies on the sand, coming and going with the swash. It is lit like
                // anything white: by the sky and the key light.
                float off=coast.g*60.0;
                float nearShore=1.0-smoothstep(3.0,15.0,off);
                if (nearShore > 0.0) {
                    float roll=off*1.1+uTime*0.9+waveField(vWorld.xz*0.045).x*5.0+waveField(vWorld.xz*0.23+vec2(4.0,9.0)).x*2.2;
                    float crest=smoothstep(0.74,0.98,0.5+0.5*sin(roll));
                    float ragged=smoothstep(0.22,0.78,waveField(vWorld.xz*0.33+vec2(uTime*0.07,0.0)).x);
                    float lap=smoothstep(0.03,0.10,water)*(1.0-smoothstep(0.10,0.24,water))*(0.40+0.60*swash);
                    float foam=clamp(crest*ragged*nearShore*smoothstep(0.02,0.20,water)+lap*(0.55+0.45*ragged),0.0,1.0);
                    col=mix(col,(uFillHigh*0.85+uKey*0.70)*0.80,foam*0.82);
                }
            }
            // The shoulder works on the brightest channel and scales the colour by it, so
            // bright plaster and lit sand roll off without losing their hue. Then back to
            // the display, and the grade of the hour.
            float peak = max(col.r,max(col.g,col.b));
            col *= min(1.0/max(peak,0.0001),(1.06+peak*0.10)/(1.0+peak*0.62));
            col = sqrt(col);
            col = mix(vec3(dot(col,vec3(0.299,0.587,0.114))),col,uGrade.a)*uGrade.rgb;
            col = mix(legacy,col,uAtmosphere);
            col = mix(col,base,uUnlit);
            // Land seen and now out of sight (b1345, asp67: "hard to tell what is revealed and
            // what not"): no veil over it, its colour faded and a little darker, so in sight is
            // colour, out of sight faded, and unscouted the mist. Not the mist itself, nor what
            // is drawn unlit.
            if (uSight.y > 0.0 && uMist < 0.5) {
                float away = texture2D(uSightMap, vWorld.xz*uSight.x + 0.5).a*(1.0-uUnlit);
                // Keep the original dimming (0.16 * 0.72) independent of desaturation.
                float gray = dot(col,vec3(0.299,0.587,0.114));
                col = mix(col, vec3(gray), away*uSight.y)*(1.0 - 0.1152*away);
            }
            // The air between (overhaul step A8): what lies beyond the point the camera
            // looks at fades toward the air's colour. Not what is drawn unlit -- a flame
            // or a marker is seen through it -- and not in Simple lighting.
            float beyond = max(0.0, vDepth/max(1.0,uAirDist.x) - 1.0);
            col = mix(col, uAir.rgb, uAir.a*(1.0-exp(-beyond*uAirDist.y))*(1.0-uUnlit)*uAtmosphere);
            float haze = clamp((vDepth-uHaze.x)/max(1.0,uHaze.y-uHaze.x),0.0,1.0);
            float alpha = uMaterial > 0.5 && uMaterial < 2.5 ? 1.0 : t.a;
            if (painted) alpha = 1.0;
            gl_FragColor = vec4(mix(col,uSkyOn > 0.5 ? skyColour(vec3(-eye.x,0.0,-eye.z))*(1.0-0.15*uAtmosphere) : uSky,haze),alpha*uAlpha*vInst.a);
        }`;
    // The ground, the open sea and the grass by themselves (build 1520): the same two shaders with
    // everything that is not theirs settled beforehand -- no leaves, fire, fog, bones or half-built
    // walls. Nothing is left in them that throws a pixel away, so the card can drop what is hidden
    // before it works it out. of: 'land', 'sea', 'grass', and since build 1563 'house' and 'figure',
    // the buildings and the units after their cards. A tuft that does not stand (worn ground,
    // fog) is taken away as a whole where its corners are placed, not pixel by pixel.
    EngineAtmosphere.plain = of => {
        const settle = (src, list) => {
            for (const [from, to] of list) {
                const at = from instanceof RegExp ? src.search(from) : src.indexOf(from);
                if (at < 0) throw new Error('short shader: the picture shader changed at "' + from + '"');
                src = src.replace(from, to);
            }
            return src;
        };
        const fixed = o => Object.entries(o).map(([n, v]) => `#define ${n} ${Number.isInteger(v) ? v + '.0' : v}\n`).join('');
        const grass = of === 'grass', material = { land: 1, sea: 2, grass: 0, house: 9.25, figure: 9.2 }[of], card = material > 9;
        // What stands moves with its building's plot or with its bones; the ground does neither.
        const vertex = card ? [['uGrassTime, uVegetation, uGust;', 'uGrassTime, uGust;']] : [['uniform float uSkin;', ''], ['uGrassTime, uVegetation, uGust;', 'uGrassTime, uGust;'], ['landLift(world.xyz, FOUNDATION)', 'landLift(world.xyz)']];
        const fragment = [
            ['uUnlit, uAlpha, uTime, uNight, uMaterial, uAtmosphere,', 'uAlpha, uTime, uNight, uAtmosphere,'],
            ['uniform mediump float uVegetation;', ''], ['uniform float uMist;', ''],
            ['uniform float uBuildHeight;', ''], ['uniform float uBump;', ''], ...(card ? [] : [['uniform float uFigureFill;', '']])];
        if (!grass) vertex.push(['uniform float uInstanced, uInstanceWorld;', 'uniform float uInstanceWorld;']);
        else {
            const wild = /if \(uVegetation > 0\.5 && uClutterFog > 0\.5\) \{[^]*?\n            \}/, worn = /if \(uVegetation > 0\.5 && vPebble < 0\.5\) \{\s*float hold[^]*?\n            \}/;
            fragment.push([wild, ''], [worn, '']);
            vertex.push(['void main() {', `uniform sampler2D uClutterVisibility, uOccl;
        uniform float uClutterMapSize, uClutterFog;
        uniform vec2 uOcclMap;
        float standHash(vec2 p) { p = fract(p*vec2(0.1031,0.11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y)*p.x); }
        bool gone(vec2 root) {
            if (uClutterFog > 0.5) {
                vec2 at = root/uClutterMapSize + 0.5;
                if (texture2D(uClutterVisibility,at).r < mix(0.06,0.90,standHash(floor(root*7.0) + 3.0))) return true;
            }
            if (uOcclMap.y <= 0.0 || vPebble > 0.5) return false;
            vec2 spot = root + 0.26*vec2(sin(root.y*1.31 + 1.4*sin(root.x*0.53)), sin(root.x*1.17 - 1.6*sin(root.y*0.47)))
                + 0.16*vec2(sin(root.y*3.7 + root.x*1.9), sin(root.x*4.1 - root.y*1.6));
            vec4 trodden = texture2D(uOccl, spot*uOcclMap.x + 0.5);
            float wear = max(trodden.a, trodden.g), hold = standHash(floor(root*1.6));
            if (uClutterFog > 0.5) wear *= step(0.5, texture2D(uClutterVisibility, root/uClutterMapSize + 0.5).a);
            return wear > 0.05 + 0.85*hold*sqrt(hold);
        }
        void main() {`], ['gl_Position = uProj * vp;', 'gl_Position = uProj * vp;\n            if (gone(vRoot)) gl_Position = vec4(2.0,2.0,2.0,1.0);']);
        }
        // The beach's sheet is a sampler of its own, and only the land's program has the room for it.
        const beach = of === 'land' ? '#define BEACH_SAND\n' : '';
        const common = { uVegetation: grass ? 1 : 0 };
        return {
            vertex: fixed(card ? { uInstanced: 0, ...common } : grass ? { uSkin: 0, ...common } : { uSkin: 0, uInstanced: 0, ...common }) + settle(EngineAtmosphere.vertex, vertex),
            fragment: beach + fixed({ uMaterial: material, uMist: 0, uBuildHeight: 0, uBump: 0, uUnlit: 0, ...(card ? {} : { uFigureFill: 0 }), ...common }) + settle(EngineAtmosphere.fragment, beach ? [...fragment, ['uniform sampler2D uClutterVisibility;', 'uniform sampler2D uClutterVisibility, uSand;']] : fragment)
        };
    };
    // Reuse the posed, single-mesh shadow caster as the moving silhouette.
    // Keep the colour pass's transform order for the depth equality test.
    EngineAtmosphere.motionVertex = `
        ${landHeight}
        attribute vec3 aPosition;
        attribute float aBone;
        uniform mat4 uProj, uView, uModel;
        ${drape}
        void main() {
            vec4 local = vec4(aPosition, 1.0);
            float hang = hangs(aBone), bend;
            if (hang > 0.0) local.xyz = drape(local.xyz, hang, bend);
            local = boneOf(aBone) * local;
            vec4 world = uModel * local;
            #ifdef ROLLING_GROUND
            world.y += landLift(world.xyz);
            #endif
            vec4 vp = uView * world;
            gl_Position = uProj * vp;
        }`;
    EngineAtmosphere.shadowVertex = `
        ${landHeight}
        attribute vec3 aPosition;
        attribute float aBone;
        uniform mat4 uLightMatrix, uModel;
        ${drape}
        uniform float uSkin;
        varying mediump float vBuildY;
        varying highp float vLightZ;
        void main() {
            vec4 local = vec4(aPosition,1.0);
            if (uSkin > 0.5) {
                float hang = hangs(aBone), bend;
                if (hang > 0.0) local.xyz = drape(local.xyz, hang, bend);
                local = boneOf(aBone) * local;
            }
            vec4 world = uModel * local;
            vBuildY = world.y;
            #ifdef ROLLING_GROUND
            world.y += landLift(world.xyz, FOUNDATION);
            #endif
            gl_Position = uLightMatrix * world;
            // The depth the map stores. gl_FragCoord is mediump by the language, whatever the
            // shader asks for, and a driver may take that at its word (Mesa on Radeon does):
            // 11 bits of depth, and every wall facing the sun shaded itself in stripes.
            vLightZ = gl_Position.z*0.5 + 0.5;
        }`;
    EngineAtmosphere.shadowFragment = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying mediump float vBuildY;
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        varying highp float vLightZ;
        #endif
        uniform float uBuildHeight;
        void main() {
            if (uBuildHeight > 0.0 && vBuildY > uBuildHeight) discard;
            // The far plane must not wrap back to encoded zero.
            #ifdef GL_FRAGMENT_PRECISION_HIGH
            float depth = min(vLightZ,1.0-1.0/65025.0);
            #else
            float depth = min(gl_FragCoord.z,1.0-1.0/1024.0);
            #endif
            vec2 enc = fract(depth*vec2(1.0,255.0));
            enc.x -= enc.y/255.0;
            gl_FragColor = vec4(enc,0.0,1.0);
        }`;
    EngineAtmosphere.createShadowTarget = (gl, size) => {
        const texture = gl.createTexture(), depth = gl.createRenderbuffer(), framebuffer = gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
        gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);
        gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
        const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        gl.bindRenderbuffer(gl.RENDERBUFFER,null);
        const target = { texture, depth, framebuffer, size };
        if (!ready) { EngineAtmosphere.disposeShadowTarget(gl,target); return null; }
        return target;
    };
    EngineAtmosphere.disposeShadowTarget = (gl, target) => {
        if (!target) return;
        gl.deleteTexture(target.texture); gl.deleteRenderbuffer(target.depth); gl.deleteFramebuffer(target.framebuffer);
    };
    window.EngineAtmosphere = EngineAtmosphere;
})();
