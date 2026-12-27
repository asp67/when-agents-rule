// EnginePost -- the scene drawn into a picture of its own, then put on the canvas
// (overhaul step A10). Presentation only.
//
// Without it the scene is drawn straight into the canvas, and that stays the way
// whenever nothing here is wanted. It is wanted in four cases:
//
//   a smaller scene   When the quality governor takes resolution off, the canvas used to
//                     shrink and the browser stretched it back, blurring everything on it
//                     alike. Now the canvas keeps its size: the scene is drawn smaller
//                     into the target here, brought up to the canvas with a sharpening
//                     filter, and what is drawn after it (health bars, banners) is drawn
//                     at the canvas's own resolution.
//   focus             A close-up can blur toward the top and bottom of the picture, as a
//                     lens does over a model landscape (EngineRenderer.tiltShift).
//
//   corner shade      On High the depth of what was just drawn shades corners, eaves and
//                     the ground at people's feet (occlude, build 1479).
//
//   finishing touch   On High in the Cinematic style: cooler shade, warmer light, a little
//                     more body in the middle tones (present's tone, build 1480).
//
// The bloom then reads this picture instead of copying the finished frame.
//
// WebGL 2 only: the target is multisampled, as the canvas is, and a multisampled target
// needs renderbufferStorageMultisample and blitFramebuffer. create() answers null on
// WebGL 1, and the renderer then draws as it always has.
(function () {
    const VERT = `
        attribute vec2 aPos;
        varying vec2 vUv;
        void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
    // uTexel   one texel of the scene, in uv
    // uSharpen how much of the difference from its four neighbours a texel is pushed by
    // uFocus   x: the line of the picture that is sharp (uv.y), y: half the height of the
    //          sharp band, z: the blur at the picture's edge in scene texels, w: 0 = off
    const FRAG = `
        precision mediump float;
        uniform sampler2D uSrc;
        uniform vec2 uTexel;
        uniform float uSharpen;
        uniform vec4 uFocus;
        uniform float uVignette;
        uniform vec4 uTone;     // the finishing touch: on, how much night, how much dusk, time
        float grain(vec2 p) { p = fract(p * vec2(0.1031, 0.11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
        varying vec2 vUv;
        void main() {
            // The scene's own alpha goes to the canvas with it: drawn straight into the
            // canvas, a blended part leaves the alpha it leaves, and the page shows through
            // the same amount either way.
            vec4 here = texture2D(uSrc, vUv);
            vec3 c = here.rgb;
            float soft = 0.0;
            if (uFocus.w > 0.5) {
                float away = max(0.0, abs(vUv.y - uFocus.x) - uFocus.y) / max(0.001, 0.5 - uFocus.y);
                soft = min(1.0, away);
                vec2 r = uTexel * uFocus.z * soft * soft;
                if (soft > 0.0) {
                    // Eight taps on two rings: enough for a blur of a few texels.
                    vec3 s = c * 2.0;
                    s += texture2D(uSrc, vUv + r * vec2( 1.0,  0.0)).rgb + texture2D(uSrc, vUv + r * vec2(-1.0,  0.0)).rgb;
                    s += texture2D(uSrc, vUv + r * vec2( 0.0,  1.0)).rgb + texture2D(uSrc, vUv + r * vec2( 0.0, -1.0)).rgb;
                    s += texture2D(uSrc, vUv + r * vec2( 0.6,  0.6)).rgb + texture2D(uSrc, vUv + r * vec2(-0.6,  0.6)).rgb;
                    s += texture2D(uSrc, vUv + r * vec2( 0.6, -0.6)).rgb + texture2D(uSrc, vUv + r * vec2(-0.6, -0.6)).rgb;
                    c = s * 0.1;
                }
            }
            float k = uSharpen * (1.0 - soft);
            if (k > 0.0) {
                vec3 n = texture2D(uSrc, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(uSrc, vUv - vec2(uTexel.x, 0.0)).rgb
                       + texture2D(uSrc, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(uSrc, vUv - vec2(0.0, uTexel.y)).rgb;
                // Never past what the neighbourhood holds: an edge is made crisper, not ringed.
                vec3 lo = min(c, n * 0.25) * 0.85, hi = max(c, n * 0.25) * 1.15 + 0.02;
                c = clamp(c + (c * 4.0 - n) * k, lo, hi);
            }
            if (uVignette > 0.0) {
                vec2 d = vUv - 0.5;
                c *= 1.0 - uVignette * smoothstep(0.18, 0.56, dot(d, d));
            }
            if (uTone.x > 0.5) {
                // Shade leans cool and light leans warm, and a gentle S gives the middle its
                // body. Black stays where it is, so figures keep their detail by night. The
                // grain is finer than one step of the screen and keeps long gradients smooth.
                float l = dot(c, vec3(0.299, 0.587, 0.114));
                c = mix(c, c * c * (3.0 - 2.0 * c), 0.17 - 0.09 * uTone.y);
                c *= mix(vec3(0.95, 0.99, 1.07), vec3(1.035, 1.005, 0.955), smoothstep(0.12, 0.72, l));
                c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 0.99 + 0.04 * uTone.z);
                c += (grain(gl_FragCoord.xy + uTone.w * 61.0) - 0.5) / 170.0;
            }
            gl_FragColor = vec4(clamp(c, 0.0, 1.0), here.a);
        }`;

    // A short exposure centred on the current pose. Sample this frame
    // only, so no old positions survive a camera cut or a change of sight.
    const SHUTTER = `
        precision highp float;
        uniform sampler2D uSrc;
        uniform vec2 uTexel, uDelta;
        void main() {
            vec2 p = gl_FragCoord.xy * uTexel;
            vec4 c = texture2D(uSrc,p);
            vec3 sides = texture2D(uSrc,p-uDelta).rgb + texture2D(uSrc,p+uDelta).rgb;
            gl_FragColor = vec4(c.rgb*0.58 + sides*0.21, c.a);
        }`;

    // The shade in corners, from the scene's own depth. SHADE looks fourteen times round
    // each point, at half the size of the scene: what stands in front of the surface there
    // takes light from it. LAY blurs that over four by four texels without crossing an
    // edge, and multiplies it onto the scene. Four reads, each between four texels, do for
    // sixteen (build 1520): 3.6 ms instead of 6.4 on a weak chip.
    // uLens    near, far, and the half width and half height of the view at distance one
    // uTexel   one texel of the shade, in uv
    // uReach   how far a surface is shaded from, in world units
    const DEPTH = `
        precision highp float;
        precision highp sampler2D;
        varying highp vec2 vUv;
        uniform sampler2D uDepth;
        uniform vec4 uLens;
        uniform vec2 uTexel;
        float away(vec2 uv) {
            float d = texture2D(uDepth, uv).r*2.0 - 1.0;
            return 2.0*uLens.x*uLens.y/(uLens.y + uLens.x - d*(uLens.y - uLens.x));
        }`;
    const SHADE = DEPTH + `
        uniform float uReach;
        vec3 at(vec2 uv) { float z = away(uv); return vec3((uv*2.0 - 1.0)*uLens.zw*z, z); }
        float hash(vec2 p) { p = fract(p*vec2(0.1031,0.11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y)*p.x); }
        void main() {
            // A texel of the half-size shade has its middle where four of the scene's meet; read
            // there, rounding chose the row, and where the choice turned over level ground was
            // taken for a slope: dark lines across the picture (build 1521). So in the middle of one.
            vec2 here = vUv - uTexel*0.25;
            vec3 p = at(here);
            if (p.z > uLens.y*0.9) { gl_FragColor = vec4(1.0); return; }
            // The surface's own direction, from the nearer neighbour on each axis: the
            // farther one may lie on the wall behind.
            vec2 ax = vec2(uTexel.x, 0.0), ay = vec2(0.0, uTexel.y);
            vec3 l = p - at(here - ax), r = at(here + ax) - p, d = p - at(here - ay), u = at(here + ay) - p;
            vec3 n = normalize(cross(abs(d.z) < abs(u.z) ? d : u, abs(l.z) < abs(r.z) ? l : r));
            if (n.z > 0.0) n = -n;
            float turn = hash(floor(vUv/uTexel))*6.2832, taken = 0.0;
            vec2 reach = uReach/(p.z*uLens.zw)*0.5;
            for (int i = 0; i < 14; i++) {
                float f = (float(i) + 0.5)/14.0, a = turn + float(i)*2.39996;
                vec3 v = at(here + vec2(cos(a), sin(a))*reach*(0.12 + 0.88*f*f)) - p;
                float far = length(v);
                taken += max(0.0, dot(n, v)/(far + 0.02) - 0.12)*(1.0 - smoothstep(uReach*0.55, uReach*1.25, far));
            }
            gl_FragColor = vec4(vec3(clamp(1.0 - taken/14.0*2.7, 0.0, 1.0)), 1.0);
        }`;
    const LAY = DEPTH + `
        uniform sampler2D uSrc;
        uniform float uAmount;
        void main() {
            float here = away(vUv), sum = 0.0, weight = 0.0;
            for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
                vec2 uv = vUv + (vec2(float(x), float(y)) - 0.5)*2.0*uTexel;
                float k = exp(-abs(away(uv) - here)*1.6) + 0.0001;
                sum += texture2D(uSrc, uv).r*k; weight += k;
            }
            // A corner on stone goes brown rather than grey.
            gl_FragColor = vec4(pow(vec3(mix(1.0, sum/weight, uAmount)), vec3(0.88,1.0,1.06)), 1.0);
        }`;

    const EnginePost = {
        // The corner shade: how dark, how far it reaches (world units, by the height of the
        // camera), and the half height of the view between which it fades out from above.
        SHADE: { amount: 0.95, reach: [1.1, 3.2, 0.085], near: 90, far: 150 },
        // How much of it a view of this half height gets.
        shadeAt(halfH) {
            const S = EnginePost.SHADE;
            return S.amount * Math.max(0, Math.min(1, (S.far - halfH) / (S.far - S.near)));
        },
        // How strongly a scene drawn smaller than the canvas is sharpened on its way up.
        // Nothing at full size: a picture that was not stretched needs no repair.
        SHARPEN: 0.22,
        SAMPLES: 4,
        supported(gl) {
            return !!(gl && gl.warVersion === 2 && gl.renderbufferStorageMultisample && gl.blitFramebuffer);
        },
        create(gl) {
            if (!EnginePost.supported(gl)) return null;
            let prog, shutter;
            try { prog = GLCore.compileProgram(gl, VERT, FRAG); } catch (e) { return null; }
            const quad = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, quad);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            let size = null, drawFb = null, colour = null, depth = null, readFb = null, tex = null;
            // The corner shade's own: its programs once, and per size the depth as a texture
            // and the half-size shade, each with the framebuffer it is written through.
            // null: this card will not, and the scene stays as it was drawn.
            let shades, own = null;
            const dropOwn = () => {
                if (own) { gl.deleteFramebuffer(own.depthFb); gl.deleteFramebuffer(own.shadeFb); gl.deleteTexture(own.depth); gl.deleteTexture(own.shade); }
                own = null;
            };
            const picture = (w, h, inner, format, type, filter, attach) => {
                const t = gl.createTexture(), fb = gl.createFramebuffer();
                gl.bindTexture(gl.TEXTURE_2D, t);
                gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, attach, gl.TEXTURE_2D, t, 0);
                return [t, fb, gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE];
            };
            const release = () => {
                dropOwn();
                if (drawFb) gl.deleteFramebuffer(drawFb);
                if (readFb) gl.deleteFramebuffer(readFb);
                if (colour) gl.deleteRenderbuffer(colour);
                if (depth) gl.deleteRenderbuffer(depth);
                if (tex) gl.deleteTexture(tex);
                size = drawFb = readFb = colour = depth = tex = null;
            };
            const build = (w, h) => {
                release();
                const samples = Math.max(1, Math.min(EnginePost.SAMPLES, gl.getParameter(gl.MAX_SAMPLES) || 1));
                colour = gl.createRenderbuffer();
                gl.bindRenderbuffer(gl.RENDERBUFFER, colour);
                gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
                depth = gl.createRenderbuffer();
                gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
                gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
                gl.bindRenderbuffer(gl.RENDERBUFFER, null);
                drawFb = gl.createFramebuffer();
                gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
                const drawOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
                tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                readFb = gl.createFramebuffer();
                gl.bindFramebuffer(gl.FRAMEBUFFER, readFb);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
                const readOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                if (!drawOk || !readOk) { release(); return false; }
                size = [w, h];
                return true;
            };
            return {
                // The scene of this frame goes into a target of w x h: bound, and the
                // viewport set. false when the card would not make one (the caller then
                // draws into the canvas as before).
                begin(w, h) {
                    if (!(w > 0 && h > 0)) return false;
                    if ((!size || size[0] !== w || size[1] !== h) && !build(w, h)) return false;
                    gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb);
                    gl.viewport(0, 0, w, h);
                    return true;
                },
                // Draw only at samples already occupied by the moving mesh.
                // Reuse the existing colour and depth targets, before particles,
                // fog, labels and health bars. No history or velocity buffer.
                soften(renderer, cam, movers) {
                    if (!size || !movers.length || shutter===null) return;
                    if (!shutter) {
                        const prefix=renderer._rolling ? '#define ROLLING_GROUND\n' : '';
                        try { shutter=GLCore.compileProgram(gl,prefix+EngineAtmosphere.motionVertex,SHUTTER); }
                        catch { shutter=null; return; }
                    }
                    const [w,h]=size, U=shutter.uniforms;
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,readFb);
                    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
                    gl.bindFramebuffer(gl.FRAMEBUFFER,drawFb);
                    gl.useProgram(shutter);
                    if (renderer._land) renderer._bindLand(U);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D,tex);
                    gl.uniform1i(U.uSrc,0);
                    gl.uniform2f(U.uTexel,1/w,1/h);
                    gl.uniformMatrix4fv(U.uView,false,cam.view);
                    gl.uniformMatrix4fv(U.uProj,false,cam.proj);
                    gl.depthMask(false);
                    gl.depthFunc(gl.EQUAL);
                    for (const m of movers) {
                        gl.uniform2f(U.uDelta,m.dx,m.dy);
                        gl.uniformMatrix4fv(U.uModel,false,m.model);
                        gl.uniform4fv(U.uBones,m.bones);
                        GLCore.drawMesh(gl,shutter,m.buf);
                    }
                    gl.depthFunc(gl.LESS);
                    gl.depthMask(true);
                    gl.useProgram(renderer.prog);
                },
                // Shade the corners of what has been drawn so far; amount 0 to 1 (shadeAt).
                // The target stays bound with its viewport; the caller restores its program.
                // The depth goes to unit 8: the renderer keeps its own maps on 1 to 7.
                occlude(cam, halfH, amount) {
                    if (!size || !(amount > 0) || shades === null) return false;
                    if (!shades) {
                        try { shades = { find: GLCore.compileProgram(gl, VERT, SHADE), lay: GLCore.compileProgram(gl, VERT, LAY) }; }
                        catch { shades = null; return false; }
                    }
                    const [w, h] = size, sw = Math.max(1, w >> 1), sh = Math.max(1, h >> 1);
                    gl.activeTexture(gl.TEXTURE0);
                    if (!own) {
                        const [depth, depthFb, a] = picture(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST, gl.DEPTH_ATTACHMENT);
                        const [shade, shadeFb, b] = picture(sw, sh, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, gl.COLOR_ATTACHMENT0);
                        own = { depth, depthFb, shade, shadeFb };
                        if (!a || !b) { dropOwn(); shades = null; gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb); return false; }
                    }
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawFb);
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, own.depthFb);
                    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
                    const P = cam.proj, S = EnginePost.SHADE.reach, cull = gl.isEnabled(gl.CULL_FACE);
                    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(false);
                    gl.activeTexture(gl.TEXTURE8);
                    gl.bindTexture(gl.TEXTURE_2D, own.depth);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
                    const pass = (p, fb, vw, vh) => {
                        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
                        gl.viewport(0, 0, vw, vh);
                        gl.useProgram(p);
                        gl.uniform1i(p.uniforms.uDepth, 8);
                        gl.uniform4f(p.uniforms.uLens, P[14] / (P[10] - 1), P[14] / (P[10] + 1), cam.tanHalf * cam.aspect, cam.tanHalf);
                        gl.uniform2f(p.uniforms.uTexel, 1 / sw, 1 / sh);
                        gl.enableVertexAttribArray(p.attribs.aPos);
                        gl.vertexAttribPointer(p.attribs.aPos, 2, gl.FLOAT, false, 0, 0);
                    };
                    pass(shades.find, own.shadeFb, sw, sh);
                    gl.uniform1f(shades.find.uniforms.uReach, Math.max(S[0], Math.min(S[1], halfH * S[2])));
                    gl.drawArrays(gl.TRIANGLES, 0, 3);
                    pass(shades.lay, drawFb, w, h);
                    gl.bindTexture(gl.TEXTURE_2D, own.shade);
                    gl.uniform1i(shades.lay.uniforms.uSrc, 0);
                    gl.uniform1f(shades.lay.uniforms.uAmount, amount);
                    gl.enable(gl.BLEND);
                    // The scene's alpha stays its own: the page shows through as much as before.
                    gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
                    gl.drawArrays(gl.TRIANGLES, 0, 3);
                    gl.disable(gl.BLEND);
                    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                    gl.disableVertexAttribArray(shades.lay.attribs.aPos);
                    gl.activeTexture(gl.TEXTURE8);
                    gl.bindTexture(gl.TEXTURE_2D, null);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
                    if (cull) gl.enable(gl.CULL_FACE);
                    return true;
                },
                // The scene as a texture (its samples resolved), and onto the canvas of
                // W x H. Leaves the canvas bound with its whole viewport, blending off and
                // depth testing on; the caller restores its program.
                // opts: { sharpen, focus: [line, halfBand, texels] | null }
                present(W, H, opts) {
                    const o = opts || {}, w = size[0], h = size[1];
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawFb);
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, readFb);
                    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
                    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                    gl.viewport(0, 0, W, H);
                    const cull = gl.isEnabled(gl.CULL_FACE);
                    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(false);
                    gl.useProgram(prog);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, tex);
                    gl.uniform1i(prog.uniforms.uSrc, 0);
                    gl.uniform2f(prog.uniforms.uTexel, 1 / w, 1 / h);
                    gl.uniform1f(prog.uniforms.uSharpen, o.sharpen > 0 ? o.sharpen : 0);
                    if (o.vignette != null && prog.uniforms.uVignette) gl.uniform1f(prog.uniforms.uVignette, o.vignette > 0 ? o.vignette : 0);
                    if (o.tone !== undefined && prog.uniforms.uTone) gl.uniform4f(prog.uniforms.uTone, o.tone ? 1 : 0, o.tone ? o.tone.night : 0, o.tone ? o.tone.dusk : 0, o.tone ? o.tone.time : 0);
                    const f = o.focus;
                    gl.uniform4f(prog.uniforms.uFocus, f ? f[0] : 0.5, f ? f[1] : 0.5, f ? f[2] : 0, f ? 1 : 0);
                    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
                    gl.enableVertexAttribArray(prog.attribs.aPos);
                    gl.vertexAttribPointer(prog.attribs.aPos, 2, gl.FLOAT, false, 0, 0);
                    gl.drawArrays(gl.TRIANGLES, 0, 3);
                    gl.disableVertexAttribArray(prog.attribs.aPos);
                    gl.enable(gl.DEPTH_TEST);
                    if (cull) gl.enable(gl.CULL_FACE);
                },
                // What present() resolved: { tex, w, h }, for the bloom to read.
                get scene() { return size ? { tex, w: size[0], h: size[1] } : null; },
                get size() { return size; },
                dispose() { release(); if (shutter) gl.deleteProgram(shutter); if (shades) { gl.deleteProgram(shades.find); gl.deleteProgram(shades.lay); } gl.deleteBuffer(quad); },
            };
        },
    };
    window.EnginePost = EnginePost;
})();
