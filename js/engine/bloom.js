// EngineBloom -- the glow round what is bright, in the Cinematic lighting style (review #12;
// made wide in build 1480).
//
// Presentation only. The brightest parts of the finished frame are halved six times over and
// added back up, each size a little wider than the one before it: a lamp keeps a tight core
// and gets a glow as wide as the yard it lights. By night the threshold comes down, so that
// a lantern or a window glows and a sunlit wall by day does not.
//
// The frame is read where it was drawn into a picture of its own (js/engine/post.js), or
// copied from the canvas (copyTexSubImage2D resolves its samples) where it was not.
// WebGL 1: non-power-of-two textures with CLAMP and LINEAR only, no mipmaps.
(function () {
    const VERT = `
        attribute vec2 aPos;
        varying vec2 vUv;
        void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
    // Thirteen taps, so that a flame a pixel wide does not shimmer as the camera moves. The
    // first halving also keeps only what is bright; warm light counts for a little more.
    const DOWN = `
        precision mediump float;
        uniform sampler2D uSrc;
        uniform highp vec2 uTexel;
        uniform float uFirst, uFrom, uKnee;
        uniform highp vec4 uDisc;      // the sun in the picture: middle, half size; 0: not in it
        varying highp vec2 vUv;
        vec3 pick(vec2 o) {
            vec3 c = texture2D(uSrc, vUv + o * uTexel).rgb;
            if (uFirst > 0.5) {
                float l = max(c.r, max(c.g, c.b)), warm = max(0.0, c.r - c.b);
                c *= smoothstep(uFrom, uFrom + uKnee, l + 0.18 * warm * warm);
                c *= c;
                if (uDisc.z > 0.0) c *= 0.10 + 0.90*smoothstep(0.95, 1.5, length((vUv - uDisc.xy)/uDisc.zw));
            }
            return c;
        }
        void main() {
            vec3 c = (pick(vec2(0.0)) + pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0))) * 0.125;
            c += (pick(vec2(-2.0, 0.0)) + pick(vec2(2.0, 0.0)) + pick(vec2(0.0, -2.0)) + pick(vec2(0.0, 2.0))) * 0.0625;
            c += (pick(vec2(-2.0, -2.0)) + pick(vec2(2.0, -2.0)) + pick(vec2(-2.0, 2.0)) + pick(vec2(2.0, 2.0))) * 0.03125;
            gl_FragColor = vec4(c, 1.0);
        }`;
    const UP = `
        precision mediump float;
        uniform sampler2D uSrc;
        uniform highp vec2 uTexel;
        uniform float uGain;
        varying highp vec2 vUv;
        vec3 at(float x, float y) { return texture2D(uSrc, vUv + vec2(x, y) * uTexel).rgb; }
        void main() {
            vec3 c = at(0.0, 0.0) * 4.0 + (at(1.0, 0.0) + at(-1.0, 0.0) + at(0.0, 1.0) + at(0.0, -1.0)) * 2.0;
            c += at(1.0, 1.0) + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0);
            gl_FragColor = vec4(c * uGain / 16.0, 1.0);
        }`;

    function texture(gl, w, h, fine) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, fine ? gl.RGBA16F : gl.RGBA, w, h, 0, gl.RGBA, fine ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
    }
    function target(gl, w, h, fine) {
        const tex = texture(gl, w, h, fine), fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return ok ? { tex, fb, w, h } : null;
    }

    const EngineBloom = {
        // Where the glow begins: high by day, when it is for flames and the sun on pale stone,
        // lower by night. Strength is set per frame by the caller (more at night).
        FROM: { day: 0.92, night: 0.62 }, KNEE: 0.36,
        SIZES: 6, SPREAD: 0.92, GAIN: 0.95,
        threshold(night) {
            const F = EngineBloom.FROM;
            return F.day + (F.night - F.day) * Math.max(0, Math.min(1, ((night || 0) - 0.72) / 0.24));
        },

        create(gl) {
            let progs;
            try { progs = { down: GLCore.compileProgram(gl, VERT, DOWN), up: GLCore.compileProgram(gl, VERT, UP) }; }
            catch (e) { return null; }   // a driver that cannot: the frame stays as it was
            // Half floats where the card can draw into them: the widest glow is faint, and in
            // eight bits its edge is a ring.
            const fine = gl.warVersion === 2 && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
            const quad = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, quad);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
            let size = null, scene = null, steps = [];
            const draw = (prog) => {
                gl.bindBuffer(gl.ARRAY_BUFFER, quad);
                gl.enableVertexAttribArray(prog.attribs.aPos);
                gl.vertexAttribPointer(prog.attribs.aPos, 2, gl.FLOAT, false, 0, 0);
                gl.drawArrays(gl.TRIANGLES, 0, 6);
            };
            const release = () => {
                if (scene) gl.deleteTexture(scene);
                for (const t of steps) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
                scene = null; steps = []; size = null;
            };
            return {
                // Add the glow of what is on screen now. Leaves the default framebuffer
                // bound, blending off and depth testing on; the caller restores its program.
                // from: { tex, w, h }, the scene where it was drawn into a picture of its
                // own (js/engine/post.js): read as it is, and the frame is not copied.
                // night: 0 by day to 1, as the atmosphere has it.
                // disc: where the sun stands in the picture (EngineSky.discOnScreen), or null. It
                // has its own glow in the sky; a second one would drown its rim.
                apply(W, H, strength, from, night, disc) {
                    if (!(strength > 0) || W < 8 || H < 8) return false;
                    if (!size || size[0] !== W || size[1] !== H) {
                        release();
                        for (let i = 1; i <= EngineBloom.SIZES; i++) {
                            const t = target(gl, Math.max(2, W >> i), Math.max(2, H >> i), fine);
                            if (!t) { release(); return false; }
                            steps.push(t);
                        }
                        size = [W, H];
                    }
                    const cull = gl.isEnabled(gl.CULL_FACE);
                    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(false);
                    gl.activeTexture(gl.TEXTURE0);
                    let src = from ? from.tex : scene, w = from ? from.w : W, h = from ? from.h : H;
                    if (!from) {
                        // The finished frame, antialiasing resolved.
                        if (!src) src = scene = texture(gl, W, H);
                        gl.bindTexture(gl.TEXTURE_2D, src);
                        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
                    }
                    // Down: only the bright parts, each picture half the size of the last.
                    const { down, up } = progs;
                    gl.useProgram(down);
                    gl.uniform1i(down.uniforms.uSrc, 0);
                    gl.uniform1f(down.uniforms.uFrom, EngineBloom.threshold(night));
                    gl.uniform1f(down.uniforms.uKnee, EngineBloom.KNEE);
                    gl.uniform4f(down.uniforms.uDisc, ...(disc || [0, 0, 0, 0]));
                    steps.forEach((t, i) => {
                        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
                        gl.viewport(0, 0, t.w, t.h);
                        gl.bindTexture(gl.TEXTURE_2D, src);
                        gl.uniform2f(down.uniforms.uTexel, 1 / w, 1 / h);
                        gl.uniform1f(down.uniforms.uFirst, i ? 0 : 1);
                        draw(down);
                        src = t.tex; w = t.w; h = t.h;
                    });
                    // Up again: each added to the next larger one, the last to the frame.
                    gl.useProgram(up);
                    gl.uniform1i(up.uniforms.uSrc, 0);
                    gl.enable(gl.BLEND);
                    gl.blendFunc(gl.ONE, gl.ONE);
                    for (let i = steps.length - 1; i >= 0; i--) {
                        const t = steps[i], to = steps[i - 1];
                        gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null);
                        gl.viewport(0, 0, to ? to.w : W, to ? to.h : H);
                        gl.bindTexture(gl.TEXTURE_2D, t.tex);
                        gl.uniform2f(up.uniforms.uTexel, 1 / t.w, 1 / t.h);
                        gl.uniform1f(up.uniforms.uGain, to ? EngineBloom.SPREAD : strength * EngineBloom.GAIN);
                        draw(up);
                    }
                    gl.disable(gl.BLEND);
                    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                    gl.enable(gl.DEPTH_TEST);
                    if (cull) gl.enable(gl.CULL_FACE);
                    gl.disableVertexAttribArray(up.attribs.aPos);
                    return true;
                },
                dispose() { release(); },
            };
        },
    };
    window.EngineBloom = EngineBloom;
})();
