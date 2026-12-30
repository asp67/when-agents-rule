// EngineTreePhotos -- trees drawn from photographs of themselves.
//
// A tree of the woods is one and a half to three thousand triangles, there are over two
// thousand of them on a map, and every graphics tier drew them all: 2.4 of the 3.1 million
// triangles of a whole-map picture. So each kind is photographed once, when a land is first
// drawn: the same meshes, from VIEWS x VIEWS directions over the half sphere a camera can
// stand on, into one texture (colour and coverage) and a second (which way each leaf faces,
// and what is leaf and what is not). A tree on the map is then a hull, a barrel of a few
// dozen triangles just round its shape, onto which the three photographs taken from nearest
// the camera's direction are laid and mixed.
//
// A photograph knows how deep the tree lies at each of its points. The line of sight enters the
// hull and is followed to that depth in each of the three, so they show the same leaf at the
// same place: the crown does not swim or stand double as the camera turns, close up neither,
// and two crowns grown into each other meet leaf by leaf. The leaves are lit where they face, by the picture's own shader, at every
// hour. The sun is one more direction to look from: the shadow is cut out of the photographs
// taken from where it stands.
//
// The trees themselves are drawn where a photograph would be stretched (see `near`), and
// everywhere on a machine without WebGL 2. Pictures only: no rule knows about any of this.
(function () {
    // TILE: a photograph's edge in texels (the shape's is half that). STEPS: how often a line of sight is asked again how
    // deep the tree lies. SURE: how fast a photograph that disagrees about it loses its say.
    const VIEWS = 8, TILE = 256, RINGS = 8, SIDES = 8, FILL = 0.86, STEPS = 2, SURE = '16.0';
    const VARIANTS = [0, 3];                 // of the four shapes a kind is built in
    const COLS = 3, DARK = '0.46', BRIGHT = '1.1';     // a leaf that sees none of the sky, and all of it
    const T = { VIEWS, TILE, RINGS, SIDES, VARIANTS };

    // Where frame (i, j) looks from: the unit square folded over the half sphere (a
    // hemispherical octahedron), so the directions lie about evenly. No frame looks
    // straight down for an even VIEWS, so "up" always means something.
    T.direction = (i, j) => {
        const u = i / (VIEWS - 1) * 2 - 1, v = j / (VIEWS - 1) * 2 - 1, x = (u - v) / 2, z = (u + v) / 2, y = 1 - Math.abs(x) - Math.abs(z);
        const l = Math.hypot(x, y, z);
        return [x / l, y / l, z / l];
    };

    // The hull of a set of meshes: RINGS heights from the ground to the top and how far the
    // tree reaches from its axis there, so that a straight wall between two rings has all of
    // it inside. Returns { rings: [[radius, height] ...], cy, R }: also the ball round it.
    T.hull = parts => {
        let top = 0, low = Infinity;
        const each = fn => { for (const p of parts) { const v = p.mesh.positions, m = p.model; for (const i of p.mesh.indices) fn(
            m[0]*v[i*3]+m[4]*v[i*3+1]+m[8]*v[i*3+2]+m[12], m[1]*v[i*3]+m[5]*v[i*3+1]+m[9]*v[i*3+2]+m[13], m[2]*v[i*3]+m[6]*v[i*3+1]+m[10]*v[i*3+2]+m[14]); } };
        each((x, y) => { top = Math.max(top, y); low = Math.min(low, y); });
        const band = (top - low) / (RINGS - 1), reach = new Array(RINGS - 1).fill(0);
        let tri = [];
        each((x, y, z) => {
            tri.push([Math.hypot(x, z), y]);
            if (tri.length < 3) return;
            // A triangle counts in every band it passes through: its edges, in short steps.
            for (let e = 0; e < 3; e++) for (let k = 0; k <= 4; k++) {
                const a = tri[e], b = tri[(e + 1) % 3], f = k / 4, y0 = a[1] + (b[1] - a[1]) * f, r = a[0] + (b[0] - a[0]) * f;
                const at = Math.min(RINGS - 2, Math.max(0, Math.floor((y0 - low) / band)));
                reach[at] = Math.max(reach[at], r);
            }
            tri = [];
        });
        const wide = 1 / Math.cos(Math.PI / SIDES), rings = [];
        for (let k = 0; k < RINGS; k++) rings.push([Math.max(reach[Math.max(0, k - 1)], reach[Math.min(RINGS - 2, k)]) * wide * 1.02, low + band * k]);
        const cy = (top + low) / 2;
        let R = 0;
        each((x, y, z) => { R = Math.max(R, Math.hypot(x, y - cy, z)); });
        return { rings, cy, R, top };
    };

    // The barrel: aPosition is (cosine, ring, sine); the shader reads the ring's radius and
    // height from its kind's hull. One mesh for every kind, so a chunk of forest is one draw.
    T.barrel = () => {
        const positions = [], indices = [];
        for (let r = 0; r < RINGS; r++) for (let s = 0; s < SIDES; s++) { const a = s / SIDES * Math.PI * 2; positions.push(Math.cos(a), r, Math.sin(a)); }
        for (let r = 0; r + 1 < RINGS; r++) for (let s = 0; s < SIDES; s++) {
            const a = r * SIDES + s, b = r * SIDES + (s + 1) % SIDES, c = a + SIDES, d = b + SIDES;
            indices.push(a, c, b, b, c, d);
        }
        const lid = (RINGS - 1) * SIDES;
        for (let s = 1; s + 1 < SIDES; s++) indices.push(lid, lid + s + 1, lid + s);
        return { positions, normals: positions, uvs: new Array(RINGS * SIDES * 2).fill(0), indices };
    };

    const SLOTS = COLS * VARIANTS.length;
    const lookFrom = `
        vec3 lookFrom(vec2 cell) {
            vec2 e = cell*${(2 / (VIEWS - 1)).toFixed(8)} - 1.0;
            vec2 p = vec2(e.x - e.y, e.x + e.y)*0.5;
            return normalize(vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y));
        }`;
    const place = `
        attribute vec3 aPosition;
        attribute vec4 aInstance;            // x, z, size times the cosine and the sine of its turn
        attribute vec4 aInstanceColor;       // which photographs
        uniform vec4 uHull[${SLOTS * RINGS / 2}];
        uniform vec4 uSlot[${SLOTS}];        // middle's height, radius, column, row
        uniform vec2 uSheet;                 // one over the sheet's columns and rows
        varying vec4 vPhotoA, vPhotoB, vPhotoC, vPhotoD; varying vec2 vPhotoE; varying vec3 vPhotoMix;
        ${lookFrom}
        // Where on a photograph a point of the hull lies and how deep (at), and how both change
        // for a step along the line of sight, toward whoever looks (step).
        void onPhoto(vec2 cell, vec3 q, vec3 to, vec2 slot, out vec3 at, out vec3 step) {
            vec3 d = lookFrom(cell), right = normalize(cross(vec3(0.0,1.0,0.0), d)), up = cross(d, right);
            const float s = ${(FILL / 2 / VIEWS).toFixed(8)};
            at = vec3((slot + (cell + 0.5)*${(1 / VIEWS).toFixed(8)} + vec2(dot(q,right), dot(q,up))*s)*uSheet, dot(q,d));
            step = vec3(vec2(dot(to,right), dot(to,up))*s*uSheet, max(dot(to,d), 0.3));
        }
        // The corner of the hull in the tree's own space, unturned.
        vec3 hullCorner(float slot, vec3 a) {
            float at = slot*${RINGS}.0 + a.y;
            vec4 pair = uHull[int(at*0.5 + 0.01)];
            vec2 ring = mod(at + 0.01, 2.0) < 1.0 ? pair.xy : pair.zw;
            return vec3(a.x*ring.x, ring.y, a.z*ring.x);
        }
        // Which three photographs, how much of each, and where on them this corner lies.
        // to: from the tree to whoever looks, in the tree's own space; line: from this corner to
        // them, in one measure for every corner.
        void photograph(vec3 p, vec3 to, vec3 line, vec4 slot) {
            to = normalize(vec3(to.x, max(to.y, 0.0), to.z));
            to /= abs(to.x) + to.y + abs(to.z);
            vec2 at = (vec2(to.x + to.z, to.z - to.x)*0.5 + 0.5)*${(VIEWS - 1).toFixed(1)};
            vec2 cell = min(floor(at), ${(VIEWS - 2).toFixed(1)}), f = at - cell;
            bool low = f.x + f.y < 1.0;
            vPhotoMix = low ? vec3(1.0 - f.x - f.y, f.x, f.y) : vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x);
            // The nearest photograph counts most: an even mix of three is a soft one.
            vPhotoMix *= vPhotoMix*vPhotoMix; vPhotoMix /= vPhotoMix.x + vPhotoMix.y + vPhotoMix.z;
            vec3 q = (p - vec3(0.0, slot.x, 0.0))/slot.y;
            vec3 at0, step0;
            onPhoto(cell + (low ? vec2(0.0) : vec2(1.0)), q, line, slot.zw, at0, step0); vPhotoA = vec4(at0, step0.x); vPhotoD.xy = step0.yz;
            onPhoto(cell + vec2(1.0,0.0), q, line, slot.zw, at0, step0); vPhotoB = vec4(at0, step0.x); vPhotoD.zw = step0.yz;
            onPhoto(cell + vec2(0.0,1.0), q, line, slot.zw, at0, step0); vPhotoC = vec4(at0, step0.x); vPhotoE = step0.yz;
        }`;
    // The point of a photograph that the line of sight meets. It enters the hull at `at`; the
    // photograph says how deep the tree lies there, so the line is followed to that depth, and
    // once more from where that is. Without this the photographs disagree about everything but
    // the tree's middle, and it is seen double. (Beyond the tree's outline a photograph holds
    // the depth of the nearest part of it, so a line that starts beside the tree finds it.)
    const find = `
        varying vec4 vPhotoA, vPhotoB, vPhotoC, vPhotoD; varying vec2 vPhotoE; varying vec3 vPhotoMix;
        uniform sampler2D uPhotoShape;
        uniform float uBehind;               // how much farther off it counts than it is
        // xy: that point; z: how far along the line.
        vec3 found(vec4 at, vec2 more) {
            vec2 go = vec2(at.w, more.x); float t = 0.0;
            for (int i = 0; i < ${STEPS}; i++)
                t = clamp((at.z + 1.0 - 2.0*texture2D(uPhotoShape, at.xy - go*t).b)/more.y, 0.0, 2.0);
            return vec3(at.xy - go*t, t);
        }`;
    const vertex = () => `
        ${EngineAtmosphere.landHeight}
        ${place}
        uniform mat4 uProj, uView, uLightMatrix;
        uniform vec3 uEye;
        varying mediump vec4 vInst;
        varying mediump float vGrassTip, vPebble, vGust;
        varying vec3 vNormal, vWorld;
        varying vec2 vRoot, vUv, vTurn;
        varying vec3 vPlace;
        #ifdef ROLLING_GROUND
        varying mediump float vAltitude;
        #endif
        varying float vDepth;
        varying vec4 vShadow;
        void main() {
            float size = length(aInstance.zw), c = aInstance.z/size, s = aInstance.w/size;
            vec4 slot = uSlot[int(aInstanceColor.x + 0.5)];
            vec3 p = hullCorner(aInstanceColor.x, aPosition);
            vec4 world = vec4(aInstance.x + (c*p.x + s*p.z)*size, p.y*size, aInstance.y + (c*p.z - s*p.x)*size, 1.0);
            float land = 0.0;
            #ifdef ROLLING_GROUND
            land = vAltitude = elevation(aInstance.xy);
            #endif
            // Close up the lines of sight spread, so each corner has its own. (uEye is given over
            // the land it looks at: the hill's height is off it already.)
            vec3 to = (uEye - vec3(aInstance.x, 0.0, aInstance.y))/size;
            to = vec3(c*to.x - s*to.z, to.y, s*to.x + c*to.z);
            vec3 middle = vec3(0.0, slot.x, 0.0);
            float way = length(to - middle);
            photograph(p, to - middle, (to - p)/way, slot);
            // For the depth of what is found: a step along the line is this share of the way to
            // the eye, and what a depth is in the picture's terms.
            vPlace = vec3(slot.y/way, uProj[2][2], uProj[3][2]);
            vInst = vec4(1.0); vGrassTip = 0.0; vPebble = 0.0; vGust = 0.0;
            vUv = vec2(0.0); vRoot = aInstance.xy; vTurn = vec2(c, s);
            vec3 out_ = normalize(vec3(p.x, (p.y - slot.x)*0.6, p.z) + vec3(0.0, 0.001, 0.0));
            vNormal = vec3(c*out_.x + s*out_.z, out_.y, c*out_.z - s*out_.x);
            vWorld = world.xyz;
            world.y += land;
            vec4 vp = uView * world;
            vDepth = -vp.z;
            vShadow = uLightMatrix * world;
            gl_Position = uProj * vp;
        }`;
    const shadowVertex = () => `
        ${EngineAtmosphere.landHeight}
        ${place}
        uniform mat4 uLightMatrix;
        uniform vec3 uSunDir;
        varying highp float vLightZ;
        void main() {
            float size = length(aInstance.zw), c = aInstance.z/size, s = aInstance.w/size;
            vec3 p = hullCorner(aInstanceColor.x, aPosition);
            vec4 world = vec4(aInstance.x + (c*p.x + s*p.z)*size, p.y*size, aInstance.y + (c*p.z - s*p.x)*size, 1.0);
            vec3 sun = vec3(c*uSunDir.x - s*uSunDir.z, uSunDir.y, s*uSunDir.x + c*uSunDir.z);
            photograph(p, sun, sun, uSlot[int(aInstanceColor.x + 0.5)]);
            #ifdef ROLLING_GROUND
            world.y += elevation(aInstance.xy);
            #endif
            gl_Position = uLightMatrix * world;
            vLightZ = gl_Position.z*0.5 + 0.5;
        }`;
    const shadowFragment = `
        precision highp float;
        uniform sampler2D uTex;
        ${find}
        varying highp float vLightZ;
        void main() {
            if (texture2D(uTex,found(vPhotoA,vPhotoD.xy).xy).a*vPhotoMix.x + texture2D(uTex,found(vPhotoB,vPhotoD.zw).xy).a*vPhotoMix.y + texture2D(uTex,found(vPhotoC,vPhotoE).xy).a*vPhotoMix.z < 0.45) discard;
            float depth = min(vLightZ,1.0-1.0/65025.0);
            vec2 enc = fract(depth*vec2(1.0,255.0));
            enc.x -= enc.y/255.0;
            gl_FragColor = vec4(enc,0.0,1.0);
        }`;

    // The picture's own fragment shader, told that everything it draws is leaves: what it
    // asks of water, ground and houses folds away when it is compiled.
    T.fragment = () => {
        let src = EngineAtmosphere.fragment;
        const swap = (from, to) => { if (!src.includes(from)) throw new Error('tree photographs: the picture shader changed at "' + from + '"'); src = src.replace(from, to); };
        swap('uMaterial, uAtmosphere,', 'uAtmosphere,');
        swap('uniform mediump float uVegetation;', '');
        swap('uniform float uMist;', '');
        swap('uniform float uBuildHeight;', '');
        swap('vec4 t = texture2D(uTex, vUv);', `vec3 pa = found(vPhotoA,vPhotoD.xy), pb = found(vPhotoB,vPhotoD.zw), pc = found(vPhotoC,vPhotoE);
            vec4 ta = texture2D(uTex,pa.xy,-0.7), tb = texture2D(uTex,pb.xy,-0.7), tc = texture2D(uTex,pc.xy,-0.7);
            vec4 sa = texture2D(uPhotoShape,pa.xy), sb = texture2D(uPhotoShape,pb.xy), sc = texture2D(uPhotoShape,pc.xy);
            // A photograph whose tree is not where the line ended (a bough hides from it what is
            // seen from here) has nothing to say about this point: it counts for little.
            vec3 off = (vec3(vPhotoA.z - pa.z*vPhotoD.y, vPhotoB.z - pb.z*vPhotoD.w, vPhotoC.z - pc.z*vPhotoE.y) + 1.0 - 2.0*vec3(sa.b,sb.b,sc.b))*${SURE};
            vec3 mixed = vPhotoMix/(1.0 + off*off);
            mixed /= mixed.x + mixed.y + mixed.z;
            vec4 t = ta*mixed.x + tb*mixed.y + tc*mixed.z;
            float cover = t.a;
            if (cover < 0.3) discard;
            // Where the leaf is, not the hull: two crowns grown into each other meet leaf by leaf.
            float deep = vDepth*(1.0 + dot(vec3(pa.z,pb.z,pc.z),mixed)*vPlace.x) + uBehind;
            gl_FragDepth = clamp(0.5 - 0.5*vPlace.y + 0.5*vPlace.z/deep, 0.0, 1.0);
            vec4 shape = (sa*mixed.x*ta.a + sb*mixed.y*tb.a + sc*mixed.z*tc.a)/cover;
            vec2 bent = shape.rg*2.0 - 1.0;
            vec3 facing = vec3((bent.x - bent.y)*0.5, 0.0, (bent.x + bent.y)*0.5);
            facing.y = 1.0 - abs(facing.x) - abs(facing.z);`);
        swap('if (t.a < 0.42) discard;', '');
        swap('leaf = clamp((leaf - 0.5) * 1.7 + 0.5, 0.0, 1.0);', 'leaf = mix(0.5, clamp((leaf - 0.5) * 1.7 + 0.5, 0.0, 1.0), shape.a);');
        swap('vec3 n = normalize(vNormal);', 'vec3 n = facing; n = normalize(vec3(vTurn.x*n.x + vTurn.y*n.z, n.y, vTurn.x*n.z - vTurn.y*n.x));');
        swap('relief*visibility(n)', 'relief*visibility(normalize(vNormal))');
        swap('(back * 0.38 + wrap) * uReliefStrength', '(back * 0.38 + wrap) * uReliefStrength * shape.a');
        swap('float alpha = uMaterial > 0.5 && uMaterial < 2.5 ? 1.0 : t.a;', 'float alpha = uUnlit > 0.5 ? 1.0 : clamp((cover - 0.3)*2.5, 0.0, 1.0);');
        return `#define uMaterial 7.25
        #define uVegetation 0.0
        #define uMist 0.0
        #define uBuildHeight 0.0
        ` + src.replace(/varying vec2 vUv;/, 'varying vec2 vUv, vTurn; varying vec3 vPlace;' + find);
    };

    // Taking the photographs: a mesh as it stands, straight at the camera, no light on it.
    // Colour times coverage, so that a smaller copy averages leaves and not the black between.
    const takeVertex = `
        attribute vec3 aPosition, aNormal; attribute vec2 aUv;
        uniform mat4 uModel; uniform vec3 uRight, uUp, uTo; uniform vec4 uFrame; uniform vec2 uBall;
        varying vec3 vN, vQ; varying vec2 vUv; varying float vDeep;
        void main() {
            vec3 p = (uModel*vec4(aPosition,1.0)).xyz;
            mat3 b = mat3(uModel);
            vN = b*(aNormal/max(vec3(dot(b[0],b[0]),dot(b[1],b[1]),dot(b[2],b[2])),vec3(0.00001)));
            vUv = aUv;
            vec3 q = (p - vec3(0.0,uBall.x,0.0))/uBall.y;
            vQ = q; vDeep = dot(q,uTo);
            gl_Position = vec4(vec2(dot(q,uRight),dot(q,uUp))*uFrame.zw + uFrame.xy, -dot(q,uTo)*0.95, 1.0);
        }`;
    const takeFragment = `
        precision highp float;
        ${lookFrom}
        uniform sampler2D uTex; uniform vec3 uTint; uniform float uLeaf, uShape; uniform sampler2D uDepths;
        varying vec3 vN, vQ; varying vec2 vUv; varying float vDeep;
        void main() {
            vec4 t = texture2D(uTex,vUv);
            if (uLeaf > 0.5) { if (t.a < 0.42) discard; t.rgb /= t.a; }
            if (uShape > 0.5) { // Which way it faces: the half sphere over it, folded into two numbers (what
                // faces down is lit as if it faced sideways), then how deep it lies.
                vec3 n = normalize(vN); n.y = max(n.y, 0.0);
                n /= abs(n.x) + n.y + abs(n.z);
                gl_FragColor = vec4(vec2(n.x + n.z, n.z - n.x)*0.5 + 0.5, vDeep*0.5 + 0.5, 0.5 + 0.5*uLeaf);
                return;
            }
            // How much of the sky a leaf sees. The photographs of the shape hold how far away
            // everything is from each direction, so every fourth of them is asked whether
            // something stands before this point. It gives a crown its hollows and its dark
            // underside, which no light in the scene could work out for two thousand trees.
            vec3 n = normalize(vN);
            float sky = 0.0, all = 0.0;
            for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
                vec2 cell = vec2(float(i)*2.0 + (j == 1 || j == 3 ? 1.0 : 0.0), float(j)*2.0 + (i == 1 || i == 3 ? 0.0 : 1.0));
                vec3 d = lookFrom(cell), right = normalize(cross(vec3(0.0,1.0,0.0), d)), up = cross(d, right);
                float there = texture2D(uDepths, (cell + 0.5 + ${(FILL / 2).toFixed(3)}*vec2(dot(vQ,right), dot(vQ,up)))*${(1 / VIEWS).toFixed(8)}).b*2.0 - 1.0;
                float w = 0.25 + max(dot(n,d), 0.0);
                all += w; sky += w*(1.0 - smoothstep(0.03, 0.22, there - dot(vQ,d)));
            }
            sky /= all;
            float open = mix(${DARK}, uLeaf > 0.5 ? ${BRIGHT} : 1.08, sky);
            gl_FragColor = vec4(t.rgb*uTint*open, 1.0);
        }`;
    const halfFragment = `
        precision highp float; uniform sampler2D uTex; varying vec2 vUv;
        void main() { gl_FragColor = texture2D(uTex,vUv); }`;
    // The shape at half the size: the mean of what is there of the four, and what is (alpha:
    // half for wood and snow, whole for leaf). Where nothing is, the nearest part's.
    const fillFragment = `
        precision highp float; uniform sampler2D uTex; uniform vec2 uTile; varying vec2 vUv;   // uTile: photographs across, one over the room's texels
        void main() {
            vec2 lo = floor(vUv*uTile.x)/uTile.x + uTile.y*0.5, hi = lo + 1.0/uTile.x - uTile.y;
            vec4 sum = vec4(0.0); float n = 0.0;
            for (int i = 0; i < 4; i++) {
                vec4 t = texture2D(uTex, vUv + (vec2(mod(float(i),2.0), floor(float(i)*0.5)) - 0.5)*uTile.y);
                if (t.a > 0.25) { sum += t; n += 1.0; }
            }
            for (int r = 0; r < 12; r++) {
                if (n > 0.0) break;
                float far = 1.5*pow(1.42, float(r));
                for (int k = 0; k < 12; k++) {
                    float a = float(k)*0.5236 + float(r)*0.26;
                    vec4 t = texture2D(uTex, (floor(clamp(vUv + vec2(cos(a),sin(a))*far*uTile.y, lo, hi)/uTile.y) + 0.5)*uTile.y);
                    if (t.a > 0.25) { sum += t; n += 1.0; }
                }
            }
            gl_FragColor = n > 0.0 ? vec4(sum.rgb/n, sum.a/n*2.0 - 1.0) : vec4(0.5, 0.5, 0.5, 0.0);
        }`;
    const halfVertex = `attribute vec3 aPosition; varying vec2 vUv; void main() { vUv = aPosition.xy*0.5 + 0.5; gl_Position = vec4(aPosition.xy,0.0,1.0); }`;

    T.supported = gl => !!gl && gl.warVersion === 2 && !!GLCore.instancingOf(gl)
        && gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) > 8 && gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) >= 128;

    // The picture's program is told in the newer shader language, for there alone a pixel may
    // say its own depth.
    const newer = (src, fragment) => '#version 300 es\n' + (fragment ? 'precision highp float;\nout vec4 pixel_;\n#define gl_FragColor pixel_\n#define varying in\n#define texture2D texture\n'
        : '#define attribute in\n#define varying out\n#define texture2D texture\n') + src.replace(/\bpatch\b/g, 'patch_');   // (a word it keeps for itself)

    // The five programs, each as [vertex, fragment]: also for whoever has them made ahead
    // of time (the renderer, when a lost graphics card is back).
    T.sources = prefix => [
        [newer(prefix + vertex()), newer(prefix + T.fragment(), true)],
        [prefix + shadowVertex(), shadowFragment],
        [takeVertex, takeFragment],
        [halfVertex, halfFragment],
        [halfVertex, fillFragment]
    ];

    // For a renderer: its programs, and the sheet of the land it shows. partsOf(kind, variant)
    // gives a tree's parts at the origin: [{ mesh, tex, tint, model, leaf }].
    T.create = (gl, prefix) => {
        if (!T.supported(gl)) return null;
        let prog, shadow, take, half, fill;
        try {
            [prog, shadow, take, half, fill] = T.sources(prefix).map(([v, f]) => GLCore.compileProgram(gl, v, f));
        } catch (e) { console.warn('[trees] no photographs on this machine:', e.message); return null; }
        const barrel = GLCore.createMeshBuffers(gl, T.barrel());
        const quad = GLCore.createMeshBuffers(gl, { positions: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], normals: new Array(12).fill(0), uvs: new Array(8).fill(0), indices: [0, 1, 2, 0, 2, 3] });
        const texture = (w, h, mips) => {
            const t = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            // Smaller copies stop where a photograph would run into its neighbours'.
            if (mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
            return t;
        };
        // Each owner has a sheet of its own; the programs are the same (the bushes', build 1572).
        const owner = () => { const self = {
            behind: 0,                       // units; for what hangs on it and is drawn itself (a bush's berries)
            prog, shadow, barrel, sheet: null,
            drop() { if (self.sheet) { gl.deleteTexture(self.sheet.colour); gl.deleteTexture(self.sheet.shape); self.sheet = null; } },
            take(key, kinds, partsOf, tile = TILE) {
                self.drop();
                const one = VIEWS * tile, W = one * COLS, H = one * VARIANTS.length, started = performance.now();
                const hull = new Float32Array(SLOTS * RINGS * 2), slots = new Float32Array(SLOTS * 4), sheet = { key, kinds, tile, hull, slots, scale: [1 / COLS, 1 / VARIANTS.length] };
                const rooms = [one * 1.5, one], colour = texture(W, H, true), shape = texture(W / 2, H / 2, true), room = rooms.map(n => texture(n, n)), depths = rooms.map(() => gl.createRenderbuffer()), draw = gl.createFramebuffer(), into = gl.createFramebuffer();
                rooms.forEach((n, i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, depths[i]); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, n, n); });
                gl.bindFramebuffer(gl.FRAMEBUFFER, draw);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, room[0], 0);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depths[0]);
                const cull = gl.isEnabled(gl.CULL_FACE), blend = gl.isEnabled(gl.BLEND);
                gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE0);
                let ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
                for (let k = 0; ok && k < kinds.length; k++) for (let v = 0; v < VARIANTS.length; v++) {
                    const slot = v * COLS + k, parts = partsOf(kinds[k], VARIANTS[v]), h = T.hull(parts);
                    h.rings.forEach((r, n) => hull.set(r, (slot * RINGS + n) * 2));
                    slots.set([h.cy, h.R, k, v], slot * 4);
                    const ready = parts.map(p => Object.assign({ buf: GLCore.createMeshBuffers(gl, p.mesh) }, p));
                    for (const [target, asShape] of [[shape, 1], [colour, 0]]) {      // the shape first: the colour is shaded by it
                        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, asShape ? null : room[1]); gl.activeTexture(gl.TEXTURE0);
                        gl.bindFramebuffer(gl.FRAMEBUFFER, draw);
                        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, room[asShape], 0);
                        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depths[asShape]);
                        const big = rooms[asShape], small = asShape ? one / 2 : one;
                        gl.viewport(0, 0, big, big);
                        gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
                        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                        gl.useProgram(take);
                        const U = take.uniforms;
                        gl.uniform1i(U.uTex, 0); gl.uniform1f(U.uShape, asShape); gl.uniform2f(U.uBall, h.cy, h.R); gl.uniform1i(U.uDepths, 1);
                        for (const p of ready) {
                            gl.bindTexture(gl.TEXTURE_2D, p.tex);
                            gl.uniform3fv(U.uTint, p.tint || [1, 1, 1]); gl.uniform1f(U.uLeaf, p.leaf ? 1 : 0);
                            gl.uniformMatrix4fv(U.uModel, false, p.model);
                            for (let i = 0; i < VIEWS; i++) for (let j = 0; j < VIEWS; j++) {
                                const d = T.direction(i, j), n = Math.hypot(d[2], d[0]), right = [d[2] / n, 0, -d[0] / n];
                                gl.uniform3fv(U.uTo, d); gl.uniform3fv(U.uRight, right);
                                gl.uniform3f(U.uUp, d[1] * right[2], d[2] * right[0] - d[0] * right[2], -d[1] * right[0]);
                                gl.uniform4f(U.uFrame, (i + .5) / VIEWS * 2 - 1, (j + .5) / VIEWS * 2 - 1, FILL / VIEWS, FILL / VIEWS);
                                GLCore.drawMesh(gl, take, p.buf);
                            }
                        }
                        // Several samples to a texel: smaller, onto its place on the sheet.
                        gl.bindFramebuffer(gl.FRAMEBUFFER, into);
                        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
                        gl.viewport(k * small, v * small, small, small);
                        gl.disable(gl.DEPTH_TEST);
                        const press = asShape ? fill : half;
                        gl.useProgram(press); gl.bindTexture(gl.TEXTURE_2D, room[asShape]); gl.uniform1i(press.uniforms.uTex, 0);
                        if (asShape) gl.uniform2f(press.uniforms.uTile, VIEWS, 1 / big);
                        GLCore.drawMesh(gl, press, quad);
                    }
                    for (const p of ready) GLCore.deleteMeshBuffers(gl, p.buf);
                }
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.deleteFramebuffer(draw); gl.deleteFramebuffer(into); for (const d of depths) gl.deleteRenderbuffer(d); for (const t of room) gl.deleteTexture(t);
                gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
                if (cull) gl.enable(gl.CULL_FACE);
                if (blend) gl.enable(gl.BLEND);
                if (!ok) { gl.deleteTexture(colour); gl.deleteTexture(shape); return false; }
                for (const t of [colour, shape]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
                self.sheet = Object.assign(sheet, { colour, shape, ms: performance.now() - started });
                return true;
            },
            // What both programs are told of the sheet.
            bind(program) {
                const U = program.uniforms, s = self.sheet;
                gl.uniform4fv(U.uHull, s.hull); gl.uniform4fv(U.uSlot, s.slots); gl.uniform2fv(U.uSheet, s.scale); gl.uniform1f(U.uBehind, self.behind);
                { gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, s.shape); gl.uniform1i(U.uPhotoShape, 8); }
                gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.colour); gl.uniform1i(U.uTex, 0);
            },
            slotOf(kind, variant) { const k = self.sheet.kinds.indexOf(kind); return k < 0 ? -1 : (variant & 1) * COLS + k; },
            another: owner
        }; return self; };
        return owner();
    };
    window.EngineTreePhotos = T;
})();
