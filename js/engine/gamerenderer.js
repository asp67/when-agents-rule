// EngineRenderer — the game's renderer, in-house since M6 (it replaced the
// Three.js GameRenderer as a drop-in at M4, and the old path is now retired):
// same public methods and entity bookkeeping, drawn by our own WebGL pipeline.
// It decides nothing about the game: separation and building clearance, which
// once ran here, are rules in the simulation step (js/simulation/position-rules.js).
// A 20-degree perspective camera with free yaw and pitch (it was a locked dimetric
// one when this was written), procedural textures, EngineBuildings/EngineUnits compositions, fog plane.
//
// Compatibility shims (the freeze line, documented in ENGINE.md):
// - this.renderer = { domElement, setSize, render } — input.js binds events to
//   renderer.renderer.domElement; render() is a no-op (we self-drive).
// - this.scene = { add, remove } no-ops — legacy callers (e.g. game.js death
//   cleanup) may still hand it objects; nothing needs a scene graph anymore.
// - this.camera / this.cameraTarget accept the game's position.set/lookAt
//   calls; distance from target maps onto the zoom (the half-height of the frame).
// - updateUnitPosition() is still called by the game and does nothing: a unit is
//   drawn where the simulation has it.
// - Entity handles: unit.mesh = {visible, position, rotation}, unit.healthBar =
//   {material:{color:{setHex}}}, building.mesh = {visible, children: []} — the
//   exact property surface game.js/fogofwar.js touch, all inert; the engine
//   derives visuals from entity state each frame instead. Fog hands us its
//   display canvas + a fogDirty flag; we own the texture and the fog plane.
(function () {
    const M = () => window.M3D;
    const HALF_PER_DIST = 0.3;   // camera.position.set(distance) → halfH
    // MAX_HALF was 190, which framed the whole map on a landscape window and nowhere
    // else. Measured what the narrow end actually needs: the stage runs 0.486 of window
    // height, so a 920-wide window 1600 tall gives a stage aspect of 1.18 and wants 338.
    // 400 is the round boundary just past it -- size/2 -- which is the honest way to
    // state the guarantee: any window at least as wide as its stage is tall can reach
    // the full map. Below 900px the small-screen card takes over anyway.
    //
    // Raising it also lengthens the wheel's zoom-out in play, which is the point: the
    // cap is what a reader hits when they try to see the whole board and cannot.
    // 520 on the 800 map; a larger island scales it (b1057), so the whole map still fits.
    const MIN_HALF = 10, maxHalf = () => 520 * TexGen.TERRAIN_WORLD / 1000;
    // A director close-up frames one unit (b1010): closer than the user may zoom.
    const CLOSE_MIN_HALF = 0.8;
    // Shared by worker lanterns and settlement lights (including their housings).
    // Twice the former 300-unit cutoff, with the same proportional fade curve.
    // A mesh kept beside its buffers, to be set down again in a shared page (_settle).
    const lean = mesh => {
        const f = v => v && Float32Array.from(v);
        return { positions: f(mesh.positions), normals: f(mesh.normals), uvs: f(mesh.uvs), indices: Uint16Array.from(mesh.indices) };
    };
    const lightDetailFade = (distance, halfH) =>
        Math.max(0,Math.min(1,(600-distance)/180,(600-halfH)/210));
    // Scene ambient. Lives here rather than inline at the draw call because the
    // sea colour beyond the map has to be derived from the SAME value — two
    // copies drifting apart is exactly what put a visible seam at the horizon.
    const AMBIENT = [0.52, 0.55, 0.62];
    // The island's dimensions, owned by TexGen (which paints the coast from them).
    // The ground plane spans them, the surf ribbon follows them, and TerrainManager
    // clamps units against them — readers of one fact, which must not drift.
    // Read live, not captured at load (b1057): the island's size follows the match's map.
    const TERRAIN_SEED = TexGen.TERRAIN_SEED;
    const BSCALE = 0.78;         // engine building set → game footprint scale
    // Wonders are drawn 1.5x (the rules' Game.WONDER_SCALE, which this file cannot read:
    // the Platform viewer loads the renderer without game.js). Keep the two equal.
    const WONDER_SCALE = 1.5;


    class EngineRenderer {
        constructor(container) {
            this.container = container;
            this.game = null;         // back-reference, set by game.js
            this.units = [];
            this.buildings = [];
            this.selectedUnits = [];
            this.selectedBuilding = null;
            this.terrain = null;
            this.isPlacingBuilding = false;
            this.placingBuildingType = null;
            this.buildingPreview = null; // {type, x, z, big} while placing
            this.cameraPosition = { x: 0, y: 80, z: 80 };
            this.minZoom = 32;
            this.maxZoom = 620;
            this.cameraPanSpeed = 0.8;
            this.keysPressed = {};
            this._marqueeEl = null;
            this._halfH = 34;
            this.replayMode = false;
            this._cameraMoveId = 0;

            this._yaw = Math.PI / 4;          // middle-drag horizontal turns the map
            this._pitch = Math.atan(0.5);     // middle-drag vertical tilts (5°..89°)
            this._panDrag = null;
            this._rotateDrag = null;
            this._projectiles = [];
            this._rings = [];
            this._ghosts = [];
            this._bannerTex = new Map();
            this._lastTime = performance.now();

            // canvas + GL
            const W = container.clientWidth || window.innerWidth || 1280;
            const H = container.clientHeight || window.innerHeight || 720;
            const canvas = document.createElement('canvas');
            canvas.style.display = 'block';
            container.appendChild(canvas);
            this.canvas = canvas;
            this.W = W; this.H = H;
            this.renderScale = 1;             // drawing-buffer pixels per page pixel
            this._sizeCanvas();
            // ?webgl=1 asks for WebGL 1, to compare with or to get around a driver's WebGL 2.
            this.gl = GLCore.createContext(canvas, { preserveDrawingBuffer: true,
                webgl1: typeof location !== 'undefined' && /[?&]webgl=1(&|$)/.test(location.search || '') });
            // What each frame costs (js/engine/perf.js). Light unless ?perf=1 asks for more.
            this.perf = window.EnginePerf ? new EnginePerf.Meter(this.gl) : null;

            // inner-renderer + scene shims (see header)
            this.renderer = {
                domElement: canvas,
                setSize: (w, h) => { this.W = w; this.H = h; this._sizeCanvas(); },
                setPixelRatio: () => {},
                render: () => {}
            };
            this.scene = { add: () => {}, remove: () => {} };

            // camera shims: any position/lookAt intent becomes ortho zoom + target
            const self = this;
            this.cameraTarget = {
                x: 0, y: 0, z: 0,
                set(x, y, z) { this.x = x; this.y = y || 0; this.z = z; }
            };
            this.camera = {
                aspect: W / H,
                position: {
                    x: 0, y: 80, z: 80,
                    set(x, y, z) { this.x = x; this.y = y; this.z = z; self._zoomFromPosition(); }
                },
                lookAt: () => self._zoomFromPosition(),
                updateProjectionMatrix: () => {}
            };

            this._rolling = new URLSearchParams(window.location.search).get('relief') !== '0'
                && this.gl.getParameter(this.gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0;
            this._compilePrograms();
            this.sunDir = M().normalize([-0.65, 0.72, 0.36]);
            // The light travels through the day and the shadows with it (on since build 1193)
            // (EngineAtmosphere.sunDirection). false: it stands where it always has.
            this.movingSun = true;
            // Lighting: 'classic' (Simple), 'cinematic' (Atmospheric) or 'film' (Cinematic:
            // Atmospheric plus bloom and smoke over ruins). Remembered per browser.
            let style = null;
            try { style = localStorage.getItem('warLightStyle'); } catch (e) {}
            this.visualStyle = ['classic', 'cinematic', 'film'].includes(style) ? style : 'cinematic';
            this.cloudShadows = true;
            this.weatherMotes = true;
            this.tcThinkingPulse = true;
            this._rubble = [];
            // A viewer who asked for less motion gets steady flames and no rising embers.
            this._reducedMotion = false;
            try {
                const mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
                if (mq) { this._reducedMotion = mq.matches; if (mq.addEventListener) mq.addEventListener('change', e => { this._reducedMotion = e.matches; }); }
            } catch (e) {}
            this._shadowTarget = null;
            this._lightMatrix = M().identity();
            this._shadowStrength = 0;
            // Graphics: the viewer's choice, remembered (overhaul step F2). 'auto' measures
            // this machine while it draws, and is what a browser gets that never chose.
            // The old key is not read: every page load wrote 'cinematic' into it, so it
            // never recorded a choice.
            let choice = null, found = '';
            try { choice = localStorage.getItem('warQuality'); found = localStorage.getItem('warQualityAuto') || ''; } catch (e) {}
            this.qualityChoice = EngineRenderer.QUALITY_CHOICES.includes(choice) ? choice : 'auto';
            const [autoTier, autoLevel] = found.split(':');
            this._governor = window.EnginePerf ? new EnginePerf.Governor({
                tier: autoTier, level: Number(autoLevel) || 0, costOf: () => this.perf.recentCost(90) }) : null;
            const auto = this.qualityChoice === 'auto';
            this.setGraphicsQuality(auto ? (this._governor ? this._governor.tier : 'cinematic') : this.qualityChoice);
            if (this.perf) this.perf.setGpuTiming(auto, 'governor');

            this._geo = new Map();          // 'kind:args' → GPU buffers
            this._resEntries = new WeakMap(); // resource → prebaked entries
            this._unitDir = new WeakMap();    // unit → smoothed facing
            this._unitPrev = new WeakMap();   // unit → last frame's x/z (facing reads REAL motion)
            this._footprint = new Map();      // 'type|age|civ' → measured mesh half-extents
            this.tex = null;                  // built on setTerrain (theme-aware)
            this._theme = null;
            this._fogTex = null;              // GL texture wrapping the fog canvas
            // The model's view (js/seat-view.js): one seat's fog in place of the match's, and
            // filters for the units, buildings and resource nodes that seat cannot see or has
            // not found, and what it remembers of a node out of its sight. All null: everything.
            this.fogView = null;
            this.entityHidden = null;
            this.nodeHidden = null;
            this.nodeMemory = null;
            // A second picture of the same world at the same moment (js/second-camera.js):
            // someone names a place and a 2-D canvas to put it in. Null: one picture.
            this.secondView = null;
            // From MID_UNIT_HALF_H up, a unit's plain materials share one flat-colour texture
            // (overhaul step A4). Built switched off in build 1183 and switched on in 1184,
            // after asp67 had seen it side by side with what was. False: every material its
            // own texture at every distance, as before.
            this.unitPalette = true;
            // The scene in a picture of its own (overhaul step A10, js/engine/post.js).
            // postUpscale: what the quality governor takes off the resolution is taken off
            // the scene, which is then sharpened up to a canvas that keeps its size; false
            // shrinks the canvas instead, as before. tiltShift: a close-up blurs toward the
            // top and bottom of the picture (on since build 1190; false leaves every picture sharp).
            this.postUpscale = true;
            this.tiltShift = true;
            this.postAlways = false;          // for measuring: the scene in its own picture even at full size
            this.sceneScale = 1;              // scene pixels per drawing-buffer pixel
            this._frameNo = 0;                // which frame this is, so nothing is moved twice in one
            this._fogCanvas = null;
            // Per-frame lists. casters: what is drawn into the shadow map only (a building's
            // one merged shape, in place of its batch per material).
            this._dl = { opaque: [], blended: [], bars: [], casters: [] };
            this.WHITE = [1, 1, 1];

            window.addEventListener('resize', () => this.onWindowResize());
            // The browser can take the graphics card away in the middle of a match.
            canvas.addEventListener('webglcontextlost', (e) => this._onContextLost(e));
            canvas.addEventListener('webglcontextrestored', () => this._onContextRestored());
            canvas.addEventListener('mousedown', (e) => this.onCanvasMouseDown(e));
            window.addEventListener('mousemove', (e) => this.onCanvasMouseMove(e));
            window.addEventListener('mouseup', (e) => this.onCanvasMouseUp(e));
            window.addEventListener('blur', () => this.cancelPointerGesture());
            document.addEventListener('visibilitychange', () => { if(document.hidden) this.cancelPointerGesture(); });
            canvas.addEventListener('contextmenu', (e) => e.preventDefault());
            canvas.addEventListener('wheel', (e) => this.onCanvasWheel(e), { passive: false });
            // touch-action none, or the browser claims the gesture for page scroll and
            // pinch-zoom before a handler ever sees it. Only the canvas: the panels
            // beside it still need to scroll normally.
            canvas.style.touchAction = 'none';
            canvas.addEventListener('touchstart', (e) => this.onCanvasTouchStart(e), { passive: false });
            canvas.addEventListener('touchmove', (e) => this.onCanvasTouchMove(e), { passive: false });
            canvas.addEventListener('touchend', (e) => this.onCanvasTouchEnd(e), { passive: false });
            canvas.addEventListener('touchcancel', () => this.cancelPointerGesture(), { passive: false });
            document.addEventListener('keydown', (e) => this.onKeyDown(e));
            document.addEventListener('keyup', (e) => this.onKeyUp(e));

            this._buildTextures('summer');
            this.movesWorld = true;   // animate() advances the game before it draws
            this.animate();
        }

        setVisualStyle(value) {
            if (!['classic', 'cinematic', 'film'].includes(value)) return;
            this.visualStyle = value;
            try { localStorage.setItem('warLightStyle', value); } catch (e) {}
        }

        // ---- losing the graphics card --------------------------------------------
        // The browser may take the WebGL context away at any time (the driver restarts, the
        // card changes hands, memory runs short) and hand it back empty. The match does not
        // notice: it runs in the page's memory, and frames go on, drawing nothing. When the
        // context is back, everything that lived on the card is made again from what the
        // page knows. Camera, selection, view and every effect under way stay as they are.
        static get RESTORE_WAIT_MS() { return 10000; }
        // For the driver to compile on the side. Long on purpose: giving up early does not make
        // the map come sooner, it makes the page stand still for the rest of the compiling.
        static get WARM_WAIT_MS() { return 30000; }
        static get REMAKE_SLICE_MS() { return 100; }
        static get LOST_NOTICE() {
            return {
                'pt-BR': 'O mapa parou de ser desenhado e ainda não voltou. A partida continua normalmente. Para ver o mapa de novo, recarregue a página depois que a partida terminar.',
                en: 'The map stopped being drawn and has not come back yet. The match goes on as normal. To see the map again, reload the page after the match ends.',
                de: 'Die Karte wird nicht mehr gezeichnet und ist noch nicht zurück. Die Partie läuft normal weiter. Um die Karte wieder zu sehen, lade die Seite nach dem Ende der Partie neu.',
                es: 'El mapa dejó de dibujarse y aún no ha vuelto. La partida continúa con normalidad. Para volver a ver el mapa, recarga la página cuando termine la partida.',
                zh: '地图已停止绘制，尚未恢复。对局照常进行。如需重新显示地图，请在对局结束后刷新页面。'
            };
        }

        _onContextLost(e) {
            if (e && e.preventDefault) e.preventDefault();   // without this it never comes back
            console.warn('[renderer] the graphics context was lost');
            // Lost again before it was made good: still the same outage, on the same clock.
            this._remaking = null;
            if (this._lostAt) return;
            this._lostAt = performance.now();
            clearTimeout(this._lostTimer);
            this._lostTimer = setTimeout(() => this._tellMapLost(), EngineRenderer.RESTORE_WAIT_MS);
        }

        // The context is back. Making everything again takes seconds in a large match, more
        // after a real crash of the graphics process, when the shaders are compiled from
        // nothing. The match makes up for a gap of at most two seconds (Game.tick), so it
        // goes on in between: first the driver compiles on the side, then the rest is made a
        // slice at a time. Nothing is drawn until all of it is there (animate).
        _onContextRestored() {
            this._unmade = false;
            const run = this._remaking = {}, t0 = performance.now(), ready = this._warmPrograms();
            let steps = null;
            const go = () => {
                if (this._remaking !== run || this.gl.isContextLost()) return;   // lost again: another run follows
                let done = false;
                if (steps || ready() || performance.now() - t0 > EngineRenderer.WARM_WAIT_MS) {
                    // A hidden page's timers fire once a second: larger slices, then.
                    const until = performance.now() + (typeof document !== 'undefined' && document.hidden ? 1000 : EngineRenderer.REMAKE_SLICE_MS);
                    try {
                        steps = steps || this._restoreGraphics();
                        do done = steps.next().done; while (!done && performance.now() < until);
                    } catch (e) {
                        // Failed because it was lost once more: the browser says when to try again.
                        if (!this.gl.isContextLost()) this._remakeFailed(e);
                        return;
                    }
                    // Lost during the last slice, and no event yet.
                    if (this.gl.isContextLost()) return;
                }
                if (done) this._remade(performance.now() - t0); else setTimeout(go, 0);
            };
            go();
        }

        _remade(ms) {
            clearTimeout(this._lostTimer);
            this._remaking = null;
            this._lostAt = 0;
            this._breather = true;
            this.contextRestores = (this.contextRestores || 0) + 1;
            console.info('[renderer] the picture was made again in ' + Math.round(ms) + ' ms');
            const el = this._lostNotice;
            this._lostNotice = null;
            if (el && el.textContent === this._lostText) el.hidden = true;
        }

        // _remaking stays set: half a picture is not drawn. The match goes on without one.
        _remakeFailed(e) {
            clearTimeout(this._lostTimer);
            this._unmade = true;
            console.error('[renderer] the picture could not be made again', e);
            this._tellMapLost();
        }

        // Starts the shader programs compiling and returns how to ask whether they are
        // done. Making them for real (_compilePrograms) then finds them in the driver's
        // cache. Where a browser cannot say, there is nothing to wait for.
        _warmPrograms() {
            const gl = this.gl, ext = gl.getExtension('KHR_parallel_shader_compile');
            if (!ext) return () => true;
            const src = this._programSources();
            const started = [...src.plain, src.picture, src.shadow, ...(src.photos || [])].map(([vertex, fragment]) => {
                const prog = gl.createProgram();
                for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
                    const shader = gl.createShader(type);
                    gl.shaderSource(shader, source);
                    gl.compileShader(shader);
                    gl.attachShader(prog, shader);
                }
                gl.bindAttribLocation(prog, 0, 'aPosition');   // as GLCore.compileProgram, or it is another program
                gl.linkProgram(prog);
                return prog;
            });
            return () => started.every(prog => gl.getProgramParameter(prog, ext.COMPLETION_STATUS_KHR));
        }

        // On the page's own notice, until it is clicked or the map is back.
        _tellMapLost() {
            const lang = typeof getUiLang === 'function' ? getUiLang() : 'en', all = EngineRenderer.LOST_NOTICE;
            const text = '⚠️ ' + (all[lang] || all.en), ui = this.game && this.game.ui;
            const el = typeof document !== 'undefined' && document.getElementById && document.getElementById('appNotice');
            if (!el) { if (ui && ui.showErrorMessage) ui.showErrorMessage(text); return; }
            clearTimeout(ui && ui._noticeTimer);
            el.className = 'app-notice is-error';
            el.setAttribute('role', 'alert');
            el.textContent = this._lostText = text;
            el.hidden = false;
            el.onclick = () => { el.hidden = true; };
            this._lostNotice = el;
        }

        // Everything on the card, again. Handles of the lost context are dropped, never
        // deleted: they mean nothing to the new one. Runs in steps, with the match moving in
        // between: what is born then is made with what is there already, and what dies then is
        // dealt with at the end. Can be given up at any step and begun again.
        *_restoreGraphics() {
            const gl = this.gl;
            gl._warVao = gl._warInstancing = undefined;      // extensions are asked for afresh
            gl.enable(gl.DEPTH_TEST);                        // as GLCore.createContext leaves it
            gl.enable(gl.CULL_FACE);
            gl.cullFace(gl.BACK);
            if (this.perf) {
                const p = this.perf, who = [...p._timingFor];
                p._timer = null; p._open = false; p._pending.length = 0;
                p.reset();
                for (const w of who) p.setGpuTiming(true, w);
            }
            const photographed = !!(this._photos && this._photos.sheet);
            this._compilePrograms();
            yield;
            this._restoreTextures();
            yield;
            if (photographed) { this._photographTrees(); yield; }   // else the first wood drawn has them taken

            // Models, and what was built from them: made again when next asked for.
            this._geo = new Map();
            this._unitModels = this._unitMid = this._unitFar = this._buildingModels = this._buildingCasters = undefined;
            this._palette = this._workerLampModel = undefined;
            this._resEntries = new WeakMap();
            this._resChunks = this._propChunkList = this._coastChunkList = this._propTints = null;
            // The pages they and the finished buildings lay in: a building settles again by itself.
            this._propPages = this._stillPages = null;
            this._fireSprites = this._grass = null;
            this._grassCut = true;                           // all the grass in view at once, as after a cut
            const had = { post: this._postFx, sky: this._skyFx };
            this._postFx = this._skyFx = this._bloom = undefined;
            this._postFailed = false;
            this._noFrameLists();
            this._makeShadowTarget();

            // The fog, both the match's and one seat's. Its canvases may have gone with the
            // card, so it is painted again from its grid first.
            this._fogTex = this._fogEntry = this._fogCanvas = this._sightTex = this._sightCanvas = null;
            this._clutterVisibilityTex = this._clutterFow = null;
            for (const fow of this._fows()) {
                if (!fow || !fow.fogDisplayCanvas || !fow.paintFog) continue;
                fow._shoreKey = null;
                fow.paintFog();
            }
            // Contact shading and worn ground: kept in memory, only sent again, all of it.
            const o = this._occl;
            if (o) {
                o.texture = null;
                for (let i = 0; i < EngineOcclusion.TILES * EngineOcclusion.TILES; i++) if (!o.dirty.has(i)) o.stale.add(i);
                o.sync(gl, (x0, z0, x1, z1) => this._occlBlobs(x0, z0, x1, z1), Infinity);
            }
            if (this._particles) { this._particles.bufs = [null, null]; this._particles.ents = []; }
            yield;
            // Shaders of their own: now rather than all in the first frame.
            if (had.post) { this._post(); yield; }
            if (had.sky) { this._skyOn(); yield; }
            if (this._land) this._uploadLand(this._land);    // levelled as it was
            if (this._sea) this._groundPlanes();
            yield;
            for (const b of [...this.buildings]) if (b._engine) { this._recompose(b, 'building'); yield; }
            for (const u of [...this.units]) if (u._engine) { this._recompose(u, 'unit'); yield; }
            // The rest at once: whoever died or fell on the way is among these.
            if (this._seatGhosts) for (const { kind, ent } of this._seatGhosts.values()) this._recompose(ent, kind);
            this._restoreDebris();
            this._restoreGhosts();
            this._sizeCanvas();
        }

        // The lists of the last frame hold what was on the card; the next frame fills them.
        _noFrameLists() {
            for (const dl of [this._dl, this._dl2]) if (dl) for (const k of Object.keys(dl)) if (Array.isArray(dl[k])) dl[k].length = 0;
            if (this._movers) this._movers.length = 0;
        }

        _restoreTextures() {
            const old = this.tex;
            if (old && Object.values(old).every(t => t._picture)) {
                const tex = {};
                for (const k of Object.keys(old)) tex[k] = this._resentTexture(old[k]);
                this.tex = tex;
            } else if (this._theme) {                        // no pictures were kept: paint them
                const sun = this._sun, sky = this._sky, theme = this._theme;
                this.tex = null;
                try { this._buildTextures(theme); } catch (e) { this.tex = old; throw e; }
                this._sun = sun; this._sky = sky;
            }
            // The seats' flags and the name tags over their towns.
            for (const kept of [this._flagTextures, this._bannerTex])
                for (const [key, t] of kept || []) if (t._picture) kept.set(key, this._resentTexture(t)); else kept.delete(key);
            // The paintings of figures and buildings: unpacked again, from the files kept (EngineFigures.sheet).
            const sheets = this._figureSheets;
            this._figureSheets = null;
            if (sheets) for (const name of sheets.keys()) this._figureSheet(name) || this._houseSheet(name);
        }

        // A unit or building with its model on the card again, and everything else about it
        // -- its stride, its fire, whether it is seen -- as it was.
        _recompose(entity, kind) {
            const was = entity._engine, { mesh, healthBar, body, baseY } = entity;
            if (kind === 'building') this._composeBuilding(entity); else this._composeUnit(entity, true);
            const now = entity._engine;
            for (const k of Object.keys(was)) if (!(k in now) && !EngineRenderer.ON_CARD.has(k)) now[k] = was[k];
            Object.assign(entity, { mesh, healthBar });
            if (kind !== 'building') Object.assign(entity, { body, baseY });
            return now;
        }

        // Buildings coming down and the heaps they left: cut up again the same way
        // (_debris). A heap whose building sank has no meshes of its own.
        _restoreDebris() {
            const cut = (made, ruin, falling) => this._debris(made, EngineBuildings.parts(made.type, { age: made.age, civ: made.civ }), ruin, falling);
            const falls = new Set();
            for (const r of this._rubble) {
                if (!r.made) continue;
                const pieces = cut(r.made, r, !!r.fall);
                if (r.fall) { r.fall.pieces = pieces; falls.add(r.fall); }
                else while (r.pending.length) this._mergeDebris(r, r.pending.pop(), r.made.world);
            }
            for (const b of this._breaks || []) if (!falls.has(b)) b.pieces = cut(b.made, null, true);
        }

        // The dying, for the second they take: the model they had, in the pose they had.
        _restoreGhosts() {
            for (const g of this._ghosts) {
                const like = Object.create(g.entity);        // the entity itself is left alone
                like._engine = g.engine;
                const eb = this._recompose(like, g.kind);
                const list = g.kind === 'building' ? eb.opaque : g.view === 'entries' ? eb.entries : eb[g.view]();
                g.engine = eb;
                g.entries.forEach((e, i) => { e.buf = list[i].buf; e.tex = list[i].tex; });
            }
        }

        // ---- materials -------------------------------------------------------
        // What the viewer picked: 'auto', or a tier that then stays exactly as picked.
        // Picking Auto again measures afresh, from the top.
        setQualityChoice(choice) {
            if (!EngineRenderer.QUALITY_CHOICES.includes(choice)) choice = 'auto';
            const auto = choice === 'auto';
            this.qualityChoice = choice;
            try {
                localStorage.setItem('warQuality', choice);
                if (auto) localStorage.removeItem('warQualityAuto');
            } catch (e) {}
            if (auto && this._governor) this._governor.reset('cinematic', 0);
            if (this.perf) this.perf.setGpuTiming(auto, 'governor');
            this.setGraphicsQuality(auto ? 'cinematic' : choice);
            if (this.canvas) this._sizeCanvas();
        }

        // The tier being drawn. The choice behind it is setQualityChoice's.
        setGraphicsQuality(value) {
            if (!Object.prototype.hasOwnProperty.call(EngineRenderer.SHADOW_SIZES,value)) value = 'balanced';
            if (this.graphicsQuality === value) return;
            this.graphicsQuality = value;
            // A tier sows its own grass (how much, with pebbles or without): begin afresh.
            if (this._grass) { this._grass.dispose(); this._grass = null; }
            EngineAtmosphere.disposeShadowTarget(this.gl,this._shadowTarget);
            this._makeShadowTarget();
            if (this.canvas) this._sizeCanvas();      // each tier has its own resolution ceiling
        }

        static get SHADOW_SIZES() { return { low: 0, balanced: 1024, cinematic: 2048 }; }
        _makeShadowTarget() {
            const size = EngineRenderer.SHADOW_SIZES[this.graphicsQuality];
            this._shadowTarget = size ? EngineAtmosphere.createShadowTarget(this.gl,size) : null;
        }

        // Auto quality: show the governor this frame's gap and draw with what it decides.
        _govern(now) {
            const g = this._governor;
            if (!g || !this.perf || this.qualityChoice !== 'auto' || this._pinnedSize) return;
            if (this._lostAt) return;   // nothing is drawn: these frames say nothing about the machine
            // Only a picture someone is looking at: a match, a showcase or a replay.
            if (!this.replayMode && !(this.game && this.game.gameStarted)) return;
            const act = g.frame(this.perf.lastInterval, now);
            if (!act) return;
            if (act.tier !== this.graphicsQuality) this.setGraphicsQuality(act.tier);
            this._sizeCanvas();
            try { localStorage.setItem('warQualityAuto', g.tier + ':' + g.level); } catch (e) {}
            if (this.onQualityChange) this.onQualityChange(act);
        }

        _renderShadows() {
            const target = this._shadowTarget;
            this._shadowStrength = target && this.visualStyle !== 'classic'
                ? Math.max(0,Math.min(1,(160-this._halfH)/60)) : 0;
            if (!this._shadowStrength) return;
            const gl = this.gl;
            const camera=EngineAtmosphere.shadowCamera(M(),this.cameraTarget,this._halfH,target.size,this.sunDir,this._cam);
            this._lightMatrix=camera.matrix;
            this._shadowCamera=camera;
            // RG stores numeric depth. Dithering those colour bytes corrupts it.
            const dither=gl.isEnabled(gl.DITHER);
            gl.disable(gl.DITHER);
            gl.bindFramebuffer(gl.FRAMEBUFFER,target.framebuffer);
            gl.viewport(0,0,target.size,target.size);
            gl.clearColor(1,1,1,1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
            gl.useProgram(this.shadowProg);
            gl.uniformMatrix4fv(this.shadowProg.uniforms.uLightMatrix,false,this._lightMatrix);
            // Receiver-plane comparisons provide the bias for the packed map.
            // Only geometry already admitted by the visibility/fog pass can cast.
            const S = this.shadowProg.uniforms;
            if (this._land) this._bindLand(S);
            gl.uniform1f(S.uSkin, 0);
            let buildHeight = 0;
            gl.uniform1f(S.uBuildHeight, 0);
            for (const obj of this._dl.opaque) {
                if (obj === this._ground || obj === this._sea || obj.noShadow) continue;
                gl.uniformMatrix4fv(S.uModel,false,obj.model);
                // A leaf card casts whichever face the sun sees (b1348).
                const two = !!(obj.tex && obj.tex._twoSided);
                if (two) gl.disable(gl.CULL_FACE);
                GLCore.drawMesh(gl,this.shadowProg,obj.buf,obj.runs);
                if (two) gl.enable(gl.CULL_FACE);
            }
            // The photographed trees cast what the sun sees of them.
            const photos = this._photos && this._photos.sheet && this._dl.photos && this._dl.photos.length ? this._photos : null;
            if (photos) {
                gl.useProgram(photos.shadow);
                const P = photos.shadow.uniforms;
                gl.uniformMatrix4fv(P.uLightMatrix, false, this._lightMatrix);
                gl.uniform3fv(P.uSunDir, this.sunDir);
                if (this._land) this._bindLand(P);
                for (const p of this._dl.photos) if (!p.ghost) {
                    this._photoSheets()[p.sheet].bind(photos.shadow);
                    GLCore.drawMesh(gl, photos.shadow, p.buf);
                }
                gl.useProgram(this.shadowProg);
            }
            // A shadow has no material: a building casts as one shape, not batch by batch,
            // and so does a unit, its limbs moved by the same bones as in the picture.
            let skinned = false, foundation = -1;
            for (const obj of this._dl.casters || []) {
                if (buildHeight !== (obj.buildHeight || 0)) {
                    buildHeight = obj.buildHeight || 0;
                    gl.uniform1f(S.uBuildHeight, buildHeight);
                    // An open shell casts from either side. The frame and
                    // completed models retain ordinary back-face culling.
                    if (buildHeight > 0) gl.disable(gl.CULL_FACE);
                    else gl.enable(gl.CULL_FACE);
                }
                if (this._land && foundation !== (obj.foundation ?? -1)) {
                    foundation = obj.foundation ?? -1;
                    gl.uniform1f(S.uFoundation, foundation);
                }
                if (obj.bones) gl.uniform4fv(S.uBones, obj.bones);
                if (!!obj.bones !== skinned) { skinned = !!obj.bones; gl.uniform1f(S.uSkin, skinned ? 1 : 0); }
                gl.uniformMatrix4fv(S.uModel,false,obj.model);
                GLCore.drawMesh(gl,this.shadowProg,obj.buf,obj.runs);
            }
            if (buildHeight > 0) gl.enable(gl.CULL_FACE);
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            if (dither) gl.enable(gl.DITHER);
        }

        // Every program the constructor makes, and a lost context makes again.
        _compilePrograms() {
            const src = this._programSources();
            // The land, the open sea and the grass have a short program each (EngineAtmosphere.plain,
            // build 1520), started before the long one so that the driver makes them side by side.
            let plain = null;
            try { plain = src.plain.map(([vertex, fragment]) => GLCore.startProgram(this.gl, vertex, fragment)); }
            catch (e) { console.warn('[ground] drawn with the common program:', e.message); }
            this.prog = GLCore.compileProgram(this.gl, ...src.picture);
            this.shadowProg = GLCore.compileProgram(this.gl, ...src.shadow);
            // The woods from photographs of their trees (js/engine/treephotos.js); ?photos=0
            // draws every tree itself, to compare.
            this._photos = src.photos ? EngineTreePhotos.create(this.gl, src.prefix) : null;
            this._bushPhotos = this._photos && this._photos.another ? this._photos.another() : null;   // a small sheet of their own (build 1572)
            if (this._bushPhotos) this._bushPhotos.behind = EngineRenderer.BUSH_PHOTO_BEHIND;
            this._photoPool = null;
            // Without the short programs everything is drawn with the long one; plainGround = false does so to compare.
            this._plainProgs = null;
            if (plain) try { this._plainProgs = plain.map(fetch => fetch()); }
            catch (e) { console.warn('[ground] drawn with the common program:', e.message); }
        }
        // Their sources, each as [vertex, fragment]. photos: null where the woods have none.
        _programSources() {
            const prefix = this._rolling ? '#define ROLLING_GROUND\n' : '', A = EngineAtmosphere;
            const wanted = typeof EngineTreePhotos !== 'undefined' && !/[?&]photos=0(&|$)/.test(window.location.search || '');
            let plain = [], photos = null;
            try { plain = ['land', 'sea', 'grass', 'house', 'figure'].map(m => { const src = A.plain(m); return [prefix + src.vertex, prefix + src.fragment]; }); }
            catch (e) { console.warn('[ground] drawn with the common program:', e.message); }
            // (create says itself what is wrong with them, and does without.)
            if (wanted) try { photos = EngineTreePhotos.supported(this.gl) ? EngineTreePhotos.sources(prefix) : null; } catch (e) { photos = []; }
            return { prefix, plain, photos, picture: [prefix + A.vertex, prefix + A.fragment], shadow: [prefix + A.shadowVertex, A.shadowFragment] };
        }

        // A painted texture that remembers its picture, so that it can be sent to the card
        // again (_restoreGraphics) instead of painted again: the ground alone takes seconds.
        // The pixels, not the canvas: a canvas can live on the card and be lost with it.
        _keptTexture(canvas, opts) {
            const t = GLCore.createTextureFromCanvas(this.gl, canvas, opts);
            let image = null;
            try { image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); } catch (e) { /* painted again, then */ }
            t._picture = image && { image, opts };
            return t;
        }
        // The same texture in the present context, with everything noted on the old one.
        _resentTexture(old) {
            return Object.assign(GLCore.createTextureFromCanvas(this.gl, old._picture.image, old._picture.opts), old);
        }

        // The desert's savanna (savanna.js): where this map has it, and the ground painted gold
        // there. It keeps clear of where the Town Centers start, so it is laid anew for every map;
        // the bare land is kept beside it, as painting that takes far longer.
        _laySavanna(terrain, theme) {
            const had = this._savanna; this._savanna = null;
            if (theme !== 'desert' || !window.EngineSavanna || !this._bareLand) return;
            const map = { world: TexGen.TERRAIN_WORLD, size: terrain.size, seed: terrain.seed || '', spawns: terrain.spawns || [] };
            // The match analyzer sets the same map again at every step: its savanna stays.
            const key = JSON.stringify([map.world, map.size, map.seed, map.spawns.map(s => [s.x, s.z]), EngineSavanna.LOOK, EngineSavanna.GROUND]);
            if (had && this.tex.terrain._straw === key) { this._savanna = had; return; }
            this._savanna = EngineSavanna.field({ ...map,
                beach: TexGen.beachSampler(TexGen.TERRAIN_SEED, TexGen.TERRAIN_WORLD, TexGen.TERRAIN_LAND) });
            const painted = EngineSavanna.paint(this._bareLand, this._savanna), old = this.tex.terrain;
            this.tex.terrain = this._keptTexture(painted, { clamp: true });
            for (const k of ['_avg', '_texel']) this.tex.terrain[k] = old[k];
            this.tex.terrain._straw = key;
            this.gl.deleteTexture(old);
        }

        _buildTextures(theme) {
            if (this._theme === theme && this._texWorld === TexGen.TERRAIN_WORLD && this.tex) return;
            this._theme = theme;
            this._texWorld = TexGen.TERRAIN_WORLD;
            // At least one texel per world unit, as on the 800 map (1024 over 1000 units),
            // rounded UP to a power of two: WebGL1 cannot mipmap any other size, and an
            // unmipmapped 1536 drew the whole ground black (b1057).
            const texScale = Math.pow(2, Math.ceil(Math.log2(TexGen.TERRAIN_WORLD / 1000)));
            const gl = this.gl;
            const canopyBase = theme === 'winter' ? [58, 92, 66]
                : (theme === 'desert' ? [110, 116, 62] : [83, 108, 61]);
            // Each small texture remembers its average colour: from far away a unit is
            // drawn in those (b1082, _unitPalette).
            const T = (c, o) => { const t = this._keptTexture(c, o); t._avg = EngineRenderer._averageColor(c); t._texel = 1 / c.width; return t; };
            // The set it replaces goes back to the graphics card: another theme or map size
            // built some forty textures more and kept the old ones, match after match.
            const old = this.tex;
            if (old) for (const k of Object.keys(old)) { try { gl.deleteTexture(old[k]); } catch (e) {} }
            // Bake both looks once so Auto can change tier without repainting mid-frame.
            const detail = TexGen.groundDetail(theme);
            const land = TexGen.terrain(theme, TERRAIN_SEED, Math.round(1024 * texScale), TexGen.TERRAIN_WORLD, TexGen.TERRAIN_LAND);
            this._bareLand = theme === 'desert' ? land : null;
            this.tex = {
                coast: T(TexGen.coastMask(Math.round(512 * texScale)), { clamp: true }),
                terrain: T(land, { clamp: true }),
                groundDetail: T(detail),
                beachSand: T(TexGen.beachSand()),
                paintedCover: T(TexGen.paintedCover(theme, detail)),
                // The trees' own (b1347): furrowed bark; the leaves and needles as cut-out sprays
                // on cards (b1348, EngineMesh.leafCrown).
                worldBark: T(TexGen.treeBark(theme,44)),
                palmBark: T(TexGen.palmBark(theme,46)),         // b1349: the stubs of old fronds
                worldFoliage: T(TexGen.leafAtlas(theme,55)),
                worldNeedles: T(TexGen.needleAtlas(theme,57)),
                worldBoughs: T(TexGen.boughAtlas(theme,59)),    // b1517: the crowns that are photographed
                worldStone: T(TexGen.worldSurface('stone',theme,77)),
                worldOre: T(TexGen.nodeRock(theme,88)),
                nodeStone: T(TexGen.nodeRock(theme,78,false)),
                openWater: T(TexGen.openWater(theme, 5)),   // tiles — no clamp
                masonry: T(TexGen.masonry(22)),
                limestone: T(TexGen.limestone()),
                wood: T(TexGen.wood(33)),
                bark: T(TexGen.bark(44)),
                foliage: T(TexGen.foliage(55, canopyBase)),
                berries: T(TexGen.berryLeaves(theme,66)),
                berry: T(TexGen.berry()),
                rock: T(TexGen.rock(77)),
                gold: T(TexGen.rock(88, { gold: true })),
                plaster: T(TexGen.plaster(99)),
                thatch: T(TexGen.thatch(111)),
                rooftile: T(TexGen.rooftile(122)),
                neutralRoof: T(TexGen.neutralRoof()),
                turf: T(TexGen.turf(212)),   // the Vikings' sod roofs (b1328)
                awning: T(TexGen.awning(133)),
                field: T(TexGen.field(144, 128, 'rows')),
                field_dirt: T(TexGen.field(144, 128, 'dirt')),
                field_patchy: T(TexGen.field(144, 128, 'patchy')),
                field_furrows: T(TexGen.field(144, 128, 'furrows')),
                crop_rice: T(TexGen.crop('rice', 145), { clamp: true }),
                crop_wheat: T(TexGen.crop('wheat', 146), { clamp: true }),
                crop_maize: T(TexGen.crop('maize', 147), { clamp: true }),   // the Maya's (b1064)
                shadow: T(TexGen.shadowBlob(), { clamp: true }),
                smoke: T(TexGen.smokeSprite(), { clamp: true }),
                fire: T(TexGen.fireNoise()),
                mote: T(TexGen.softMote(), { clamp: true }),
                shot: T(TexGen.fletching(), { clamp: true }),
                lantern: T(TexGen.lanternGlow(), { clamp: true }),
                cloth: T(TexGen.cloth(155)),
                runner: T(TexGen.runner()),
                skin: T(TexGen.skin(166)),
                hairBlack: T(TexGen.solid(25,22,23)),
                hairBrown: T(TexGen.solid(65,39,25)),
                hairBlond: T(TexGen.solid(170,128,58)),
                hairWhite: T(TexGen.solid(214,209,195)),
                cleanFace: T(TexGen.cleanFace(166)),
                parrotHead: T(TexGen.parrotHead()),
                feather: T(TexGen.solid(206,42,34)),   // the Maya spotter's macaw (b1060)
                featherGreen: T(TexGen.solid(52,201,72)),   // green plumes (b1066)
                featherYellow: T(TexGen.solid(250,196,36)),  // the macaw's wing band, plumes (b1068)
                featherBlue: T(TexGen.solid(38,84,204)),     // its flight feathers, plumes (b1068)
                leather: T(TexGen.leather(177)),
                iron: T(TexGen.iron(188)),
                bronze: T(TexGen.bronze(189)),   // the metal of a unit before the Iron Age (build 1213)
                white: T(TexGen.solid(), { clamp: true }),
                ghost: T(TexGen.solid(255, 255, 255, 115), { clamp: true }),
                ring: T(TexGen.ring(), { clamp: true }),
                foam: T(TexGen.foam(199))
            };
            // Material class tags for micro-relief, specular & backlit foliage (G1):
            // 3 = metal, 4 = stone/masonry, 5 = terracotta/plaster, 6 = wood/bark/thatch, 7 = foliage.
            for (const [mat, names] of [
                [3, ['gold', 'iron', 'bronze']],
                [4, ['masonry', 'limestone', 'rock', 'worldStone', 'worldOre', 'nodeStone']],
                [5, ['rooftile', 'neutralRoof', 'plaster', 'berry']],
                [6, ['wood', 'bark', 'worldBark', 'palmBark', 'thatch', 'turf']],
                [7, ['foliage', 'worldFoliage', 'worldNeedles', 'worldBoughs', 'berries']]
            ]) for (const k of names) if (this.tex[k]) this.tex[k]._mat = mat;
            // The woods' leaves are foliage that the shader varies over the world (b1330).
            if (this.tex.worldFoliage) this.tex.worldFoliage._mat = 7.25;
            // A conifer's needles too (b1347). Both are leaf cards (b1348): cut out where clear
            // in the shader, and seen from both faces (_twoSided, in the draw and the shadow).
            if (this.tex.worldNeedles) this.tex.worldNeedles._mat = 7.25;
            if (this.tex.worldBoughs) this.tex.worldBoughs._mat = 7.25;
            for (const k of ['worldFoliage', 'worldNeedles', 'worldBoughs']) if (this.tex[k]) this.tex[k]._twoSided = true;
            // Project the terrain colour onto its soil -> cover palette axis.
            // Keeping this in a uniform leaves the colour texture fully opaque.
            const palette=TexGen.TERRAIN_PALETTES[theme] || TexGen.TERRAIN_PALETTES.summer;
            const axis=palette.soil.map((soil,i)=>((palette.grass[i]+palette.grassDark[i])*.5-soil)/255);
            const norm=Math.max(.0001,axis.reduce((sum,v)=>sum+v*v,0));
            this._groundCover=axis.map(v=>v/norm);
            this._groundCover.push(-this._groundCover.reduce((sum,v,i)=>sum+v*palette.soil[i]/255,0));
            // Worn ground shows this land's bare soil, as far as the land lets it: a path
            // across a meadow is earth, one across snow is grey slush, one across sand
            // is only firmer sand.
            const bare = EngineRenderer.WORN[theme] || EngineRenderer.WORN.summer;
            this._soil = [...palette.soil.map(v => v / 255 * bare[0]), bare[1] * EngineRenderer.WORN_SHOW * (EngineRenderer.WORN_TONE[theme] || EngineRenderer.WORN_TONE.summer)];
            // theme atmosphere: sun character first, then the sea beyond the map.
            this._sun = theme === 'winter' ? [0.74, 0.77, 0.83]
                : (theme === 'desert' ? [0.99, 0.82, 0.59] : [0.96, 0.84, 0.66]);
            // The colour behind everything, and the colour distance fades toward.
            // This used to be derived as lit waterDeep, because the clear colour WAS
            // the sea past the map rim and any mismatch showed as a hard edge. The
            // open-water plane covers that rim now, so this is free to be sky — and
            // the haze keeps the two meeting cleanly without hand-matching anything:
            // the sea reaches the far plane already wearing this colour.
            this._sky = theme === 'winter' ? [0.60, 0.67, 0.76]
                : (theme === 'desert' ? [0.66, 0.71, 0.75] : [0.42, 0.60, 0.79]);
            this._daySun = this._sun.slice();
            this._daySky = this._sky.slice();
        }

        _buf(kind, args) {
            const key = kind + ':' + args.join(',');
            if (!this._geo.has(key)) {
                this._geo.set(key, GLCore.createMeshBuffers(this.gl, EngineMesh[kind](...args)));
            }
            return this._geo.get(key);
        }

        // The same mesh as numbers, for whoever sets it down in a page of its own (_settle).
        _srcMesh(kind, args) {
            const kept = this._srcMeshes || (this._srcMeshes = new Map()), key = kind + ':' + args.join(',');
            if (!kept.has(key)) kept.set(key, EngineMesh[kind](...args));
            return kept.get(key);
        }

        // True XZ half-extents of a composed building, measured from the geometry
        // the builder actually emitted: every vertex pushed through its own part
        // transform. Nothing else knows a building's real size — the codebase
        // carries five different guesses at it (the site footprint 7/12,
        // resourceClearance 3.5/5, the spawn footRadius 3.5/5, the unit clearance
        // 4.5/7, and the banner's 3.4/5.4) and no two agree. Cached per
        // type|age|civ, so it runs once per LOOK, not per building and not per
        // frame.
        _meshFootprint(parts, key) {
            if (this._footprint.has(key)) return this._footprint.get(key);
            let ex = 0, ez = 0, ey = 0, front = 0, top = 0;
            // Separate construction clearances from the grass and fire bounds.
            let outerX = 0, rearZ = 0, frontZ = 0;
            let yardX = 0, yardZ = 0, trunkX = 0;
            for (const p of parts) {
                if (p.blend || p.tex === 'shadow') continue;
                const gen = EngineMesh[p.kind];
                if (!gen) continue;
                const P = gen(...p.args).positions;
                const m = p.m; // column-major: translation at 12/13/14
                for (let i = 0; i < P.length; i += 3) {
                    const x = P[i], y = P[i + 1], z = P[i + 2];
                    const wx = Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]);
                    const depth = m[2] * x + m[6] * y + m[10] * z + m[14];
                    const wz = Math.abs(depth);
                    const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
                    top = Math.max(top, wy);
                    outerX = Math.max(outerX, wx);
                    rearZ = Math.min(rearZ, depth);
                    frontZ = Math.max(frontZ, depth);
                    if (wy < .32 && Math.abs(m[12]) <= .9 && (p.kind !== 'cardHouse' || wx < .8)) front = Math.max(front, depth);
                    if (p.visualOnly) continue;
                    // A palm canopy extends the lot and scaffold, but the hearth,
                    // pots and banner belong beside the walls on the ground.
                    if (p.kind !== 'seasonalTree' || p.args[0] !== 'palm') {
                        yardX = Math.max(yardX, wx);
                        yardZ = Math.max(yardZ, wz);
                    } else if (p.args[2] === 'bark') {
                        // Only the banner on the right needs to clear the trunk.
                        trunkX = Math.max(trunkX, wx);
                    }
                    if (wx > ex) ex = wx;
                    if (wz > ez) ez = wz;
                    if (wy > ey) ey = wy;
                }
            }
            const fp = { ex, ez, ey, front: front || ez, top, outerX, rearZ, frontZ };
            if (yardX && yardZ && (yardX !== ex || yardZ !== ez)) {
                fp.yard = { ex: yardX, ez: yardZ, front: front || yardZ, bannerX: Math.max(yardX, trunkX) };
            }
            this._footprint.set(key, fp);
            return fp;
        }

        // ---- camera ----------------------------------------------------------
        _zoomFromPosition() {
            const p = this.camera.position, t = this.cameraTarget;
            const dist = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) || 100;
            this._halfH = Math.max(MIN_HALF, Math.min(maxHalf(), dist * HALF_PER_DIST));
        }

        // Every path that moves the look-at point — drag-pan, WASD, the action cam,
        // moveCameraTo — was unbounded, so a long drag could sail the island off past
        // the horizon and leave you adrift in empty sea with no way back but a reset.
        // Clamping here, at the one point every path funnels through, means no future
        // mover can forget to. The bound is the land square itself: the screen centre
        // always has ground under it, while the coast and open water stay framable.
        _clampTarget() {
            const half = (this.terrain && this.terrain.size > 0) ? this.terrain.size / 2 : 400;
            const t = this.cameraTarget;
            t.x = Math.min(half, Math.max(-half, t.x));
            t.z = Math.min(half, Math.max(-half, t.z));
        }

        // A director's pose onto the camera: a cut snaps, anything else eases. A close-up
        // (b1010) may come closer than the user's zoom (CLOSE_MIN_HALF), aims at chest
        // height (lookY), and follows its subject tightly: at that frame a unit walking
        // at the usual easing would leave the picture in under a second.
        applyPose(shot, deltaTime) {
            // What the shot wants sharp (step B5), and whether the picture has just cut.
            this._shotFocus = shot.focus || null;
            if (shot.cut) this._focusCut = true;
            const want = Math.max(shot.closeup ? CLOSE_MIN_HALF : MIN_HALF, Math.min(maxHalf(), shot.halfH));
            const lookY = shot.lookY || 0;
            // A recorded camera (js/camera-replay.js) is already where it was: easing toward it
            // would only trail behind.
            if (shot.cut || shot.exact) {
                if (shot.cut) this._grassCut = true;
                // The cut IS the feature. No travel, no ease, no sailing
                // across whatever happens to lie between two subjects --
                // which is what made half of a recorded match dead air.
                this.cameraTarget.x = shot.x; this.cameraTarget.z = shot.z;
                this._halfH = want;
                this._yaw = shot.yaw;
                this._pitch = shot.pitch;
                this._lookY = lookY;
                if (shot.eye) this.aimFromEye(shot.eye);
                return;
            }
            // The close-up's grip is written as r*dt / (1 + r*dt): a unit walking steadily is
            // then held at the same distance from the centre whatever the frame's length.
            // As dt * 8 that distance changed with every uneven frame. 9.2 keeps the
            // distance it had at 60 frames a second.
            const k = Math.min(1, deltaTime * 1.6);
            const kt = shot.closeup ? 9.2 * deltaTime / (1 + 9.2 * deltaTime) : k;
            this.cameraTarget.x += (shot.x - this.cameraTarget.x) * kt;
            this.cameraTarget.z += (shot.z - this.cameraTarget.z) * kt;
            if (shot.eye) { this._lookY = lookY; this.aimFromEye(shot.eye); return; }
            this._halfH += (want - this._halfH) * k;
            this._lookY = (this._lookY || 0) + (lookY - (this._lookY || 0)) * k;
            // Shortest way round the circle. Eased raw, a camera at 350
            // degrees easing toward 10 takes the 340-degree route and
            // spins the whole board to travel twenty.
            let d = shot.yaw - this._yaw;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            this._yaw += d * k;
            this._pitch += (shot.pitch - this._pitch) * k;
        }

        // A camera standing still (b1019): yaw, pitch and distance that put the eye at
        // `eye` while looking at the current target. The frame's height follows the
        // distance (fixed field of view), so a subject walking away gets smaller, as it
        // would to a camera on a tripod. Nearer than the close-up limit the eye gives way,
        // and the pitch stops short of straight down, where lookAt degenerates. The eye's
        // height is one in the world and the frame's middle stands on the ground: a subject
        // on a higher hill is looked up at.
        aimFromEye(eye) {
            const t = this.cameraTarget, ly = (this._lookY || 0) + (this._land ? this._land.at(t.x, t.z) : 0);
            const dx = eye[0] - t.x, dz = eye[2] - t.z, h = Math.hypot(dx, dz);
            if (h > 1e-6) this._yaw = Math.atan2(dx, dz);
            this._pitch = Math.min(1.2, Math.atan2(eye[1] - ly, h));
            const dist = Math.hypot(h, eye[1] - ly);
            this._halfH = Math.max(CLOSE_MIN_HALF, Math.min(maxHalf(), dist * Math.tan(10 * Math.PI / 180)));
        }

        // A standing trebuchet turns to what it aims at (b1110, asp67: "the same mechanic
        // as with units"): the unit steering rule -- error-proportional, an about-face
        // pivots -- and the building re-composed at its new heading. It keeps its
        // heading when it has nothing to aim at.
        _turnTrebuchet(b, dt) {
            const aim = b._aim && b._aim.health > 0 ? b._aim : null;
            if (!aim) return;
            const mx = aim.x - b.x, mz = aim.z - b.z;
            if (mx * mx + mz * mz < 1e-6) return;
            const want = Math.atan2(mx, mz);
            let dir = b._drawRY != null ? b._drawRY : (b.rotationY || 0);
            let d = want - dir;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            if (Math.abs(d) < 1e-3) return;
            if (Math.abs(d) > 1.8) dir = want;
            else dir += d * Math.min(1, dt * (10 + 12 * Math.abs(d)));
            b._drawRY = dir;
            this._composeBuilding(b);
        }

        // Which way a unit is drawn facing (radians about Y; +Z turned by it). The
        // director reads it to stand a close-up in front of the unit.
        unitFacing(u) { return (this._unitDir && this._unitDir.get(u)) || 0; }

        _computeCam() {
            this._clampTarget();
            const m3 = M();
            const aspect = this._aspect();
            // Narrow-FOV perspective: the eye sits far enough away that the frame
            // still covers ±halfH world units at the target — same zoom feel as
            // the old ortho, minus its reverse-perspective illusion at max zoom.
            const FOVY = 20 * Math.PI / 180;
            const tanHalf = Math.tan(FOVY / 2);
            const dist = this._halfH / tanHalf;
            const FAR = dist + 2200;
            const lift = this._land ? this._land.at(this.cameraTarget.x, this.cameraTarget.z) : 0;
            const targetY = (this._lookY || 0) + lift;
            let cam = m3.dimetricView(this.cameraTarget.x, this.cameraTarget.z, dist, this._yaw, this._pitch, targetY);
            // Clear the foreground crest as well as the point under the eye.
            // The target stays fixed, so the lift remaining at fraction t
            // of the sightline is (1-t) times the lift at the camera.
            const probe = Math.min(20, dist * .6);
            if (this._land && cam.eye[1] + Math.min(0,cam.dir[1])*probe < this._land.ceiling + .5) {
                const [x,y,z] = cam.eye;
                let floor = y;
                for (let i=0; i<=16; i++) {
                    const d = probe*i/16, t = d/dist;
                    const h = this._land.at(x+cam.dir[0]*d, z+cam.dir[2]*d);
                    floor = Math.max(floor, targetY + (h-targetY)/(1-t) + .5);
                }
                if (cam.eye[1] < floor) {
                    cam.eye[1] = floor;
                    const target = [this.cameraTarget.x, targetY, this.cameraTarget.z];
                    cam.view = m3.lookAt(cam.eye, target, [0, 1, 0]);
                    cam.dir = m3.normalize(target.map((v, i) => v - cam.eye[i]));
                }
            }
            const v = cam.view;
            // Keep the normal depth precision unless the frame can reach
            // the ground before the near plane. The bottom corners drop
            // fastest and the diagonal accounts for ultrawide canvases.
            let near = Math.max(2, dist * 0.05);
            const drop = Math.max(0, tanHalf * v[5] - cam.dir[1]);
            if (this._land && cam.eye[1] - near * drop < this._land.ceiling + .02) {
                const [x,y,z] = cam.eye;
                const reach = Math.hypot(1, tanHalf, tanHalf * aspect);
                // Unmodified hills are limited to 11.2% on either axis.
                const slope = this._land.maxSlope?.(x,z,near*reach) ?? .16;
                const clearance = y - this._land.at(x,z) - .02;
                near = Math.min(near, clearance / (drop + slope * reach));
            }
            this._cam = {
                view: v, eye: cam.eye, dir: cam.dir,
                localEye: lift ? [cam.eye[0], cam.eye[1]-lift, cam.eye[2]] : cam.eye,
                right: [v[0], v[4], v[8]],
                up: [v[1], v[5], v[9]],
                halfH: this._halfH,
                halfW: this._halfH * aspect,
                tanHalf, aspect, dist,
                // Generous clip slack: at low pitch the visible ground stretches far
                // past the look-at point (and close under the eye) — the tighter
                // planes made units pop out of sight at the frame edges.
                // Keep foreground sea inside the frustum at maximum zoom and low
                // pitch. Subtracting a fixed 1400 from dist clipped the lower view.
                near, proj: m3.perspective(FOVY, aspect, near, FAR),
                // A fixed fraction of FAR caught the island itself on wide
                // shots. Reserve the last stretch beyond the focus for sea.
                haze: [dist + 1200, FAR - 64]
            };
            return this._cam;
        }

        // The analyzer's opening shot: the whole island, square to the screen.
        //
        // A reader arriving at a match knows nothing about it yet and should not have to
        // go and find it. The play camera's 45-degree yaw is right for playing -- it is
        // how the game has always looked -- but it turns a square map into a lozenge,
        // which is the wrong first impression of a board someone is about to read. Yaw
        // zero puts the coastline parallel to the frame and the whole thing is legible
        // at a glance. MAX_HALF covers the full map with room to spare, and the constant
        // lives here because the clamp does.
        //
        // Instant, unlike moveCameraTo: this is where the view STARTS. Animating in from
        // wherever the camera happened to be would just be a lurch on arrival, and rAF
        // does not run at all in a hidden tab, so a tween here could silently never land.
        frameWholeMap() {
            this.cancelCameraMove();
            this.cameraTarget.set(0, 0, 0);
            this._yaw = 0;
            this._pitch = Math.atan(0.5);   // the default tilt, so the shot is repeatable
            // Fit, rather than zoom to the cap. The two axes need different amounts: the
            // tilt stretches how much ground a given half-height covers in depth, while
            // across the screen it is only aspect, so whichever wants more zoom wins.
            // Slamming to MAX_HALF instead would have opened a wide monitor on a tiny
            // island adrift in blue the moment that cap was raised for narrow ones.
            // Frame the COASTLINE with open water around it, not the play square. The
            // square is entirely land now, so fitting it exactly would fill the frame
            // edge to edge and the island would stop reading as an island -- which is
            // what the wide B-roll, the thumbnails and the showcase's opening shot are
            // all built on. The shore is what the eye reads as the map's edge, so that
            // is what the shot is composed around.
            this._halfH = this.wholeMapHalf(this._pitch);
        }

        // The half-height that fits the island's coastline, with a little sea around it, at
        // this pitch on this screen. Also the auto camera's overview (b1047).
        wholeMapHalf(pitch) {
            const coast = TexGen.TERRAIN_LAND + (TexGen.COAST_WOBBLE || 0) / 2;
            const extent = coast * 2 * 1.10;   // outermost shore, plus sea to sit in
            const aspect = this._aspect();
            const need = Math.max(extent * Math.sin(pitch), extent / aspect) / 2;
            return Math.max(MIN_HALF, Math.min(maxHalf(), need * 1.06));
        }

        moveCameraTo(x, z) {
            if (!Number.isFinite(x) || !Number.isFinite(z)) return;
            const moveId = ++this._cameraMoveId;
            const sx = this.cameraTarget.x, sz = this.cameraTarget.z;
            const start = performance.now();
            const step = () => {
                if (moveId !== this._cameraMoveId) return;
                const k = Math.min(1, (performance.now() - start) / 500);
                this.cameraTarget.x = sx + (x - sx) * k;
                this.cameraTarget.z = sz + (z - sz) * k;
                if (k < 1) requestAnimationFrame(step);
            };
            step();
        }

        cancelCameraMove() { this._cameraMoveId++; }

        // Explicit camera commands share the same bounds as pointer gestures.
        // They only change the view, never entity positions or simulation speed.
        setCameraView(action, point) {
            this.cancelCameraMove();
            if (action === 'overview') { this.frameWholeMap(); return; }
            if (action === 'reset') {
                this._yaw = Math.PI / 4;
                this._pitch = Math.atan(0.5);
                this._halfH = 34;
            } else if (action === 'selection' || action === 'incident') {
                if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) return;
                this.cameraTarget.set(point.x, 0, point.z);
                // Use the same scale on successive observations of a raid.
                this._halfH = action === 'incident' ? 22 : Math.min(this._halfH, 55);
            } else if (action === 'zoomIn' || action === 'zoomOut') {
                this._halfH *= action === 'zoomIn' ? 1 / 1.25 : 1.25;
            } else if (action === 'turnLeft' || action === 'turnRight') {
                this._yaw += (action === 'turnLeft' ? -1 : 1) * Math.PI / 4;
            }
            this._halfH = Math.max(MIN_HALF, Math.min(maxHalf(), this._halfH));
            this._clampTarget();
        }

        animateCamera(x, y, z) { this.moveCameraTo(x, z - 80); }

        setSize(width, height) {
            if (width > 0 && height > 0) {
                this.camera.aspect = width / height;
                this.renderer.setSize(width, height);
            }
        }

        onWindowResize() {
            this.setSize(this.container.clientWidth, this.container.clientHeight);
        }

        // The drawing buffer has a size of its own. W and H stay the size of the element
        // on the page, which is what the pointer and every label are measured in; the
        // buffer is that times a resolution scale, or a size someone pinned (the frame
        // benchmark draws 1920x1080 on every machine, whatever the window is).
        _sizeCanvas() {
            const c = this.canvas, pin = this._pinnedSize, scale = this.renderScale = this._pickScale();
            const w = pin ? pin.w : Math.max(1, Math.round(this.W * scale));
            const h = pin ? pin.h : Math.max(1, Math.round(this.H * scale));
            if (c.width !== w) c.width = w;
            if (c.height !== h) c.height = h;
            // Without a size of its own the element would grow with its buffer.
            c.style.width = this.W + 'px';
            c.style.height = this.H + 'px';
            this.PW = w; this.PH = h;
        }

        // Drawing-buffer pixels per page pixel: the display's own ratio as far as the tier
        // allows, times what the governor has taken off. Low stays at one, which is what
        // every tier drew before.
        _pickScale() {
            const ratio = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
            const cap = EngineRenderer.RESOLUTION_CAP[this.graphicsQuality] || 1;
            const auto = this.qualityChoice === 'auto' && this._governor ? this._governor.scale : 1;
            // Where the scene can be drawn into a picture of its own, the canvas keeps the
            // display's resolution and the scene is drawn smaller (see _drawPicture).
            const own = this._postAble();
            this.sceneScale = own ? auto : 1;
            return Math.max(0.5, Math.min(ratio, cap)) * (own ? 1 : auto);
        }

        _postAble() {
            return this.postUpscale !== false && this._postFx !== null
                && typeof EnginePost !== 'undefined' && EnginePost.supported(this.gl);
        }

        _post() {
            if (this._postFx === undefined) this._postFx = (typeof EnginePost !== 'undefined' && EnginePost.create(this.gl)) || null;
            return this._postFx;
        }

        // How much of the focus effect this picture gets: all of it on a close-up, none
        // from the height where a town is seen whole. High only, and only when switched on.
        _focusAmount() {
            if (!this.tiltShift || this.graphicsQuality !== 'cinematic') return 0;
            const F = EngineRenderer.FOCUS;
            const byHeight = Math.max(0, Math.min(1, (F.far - this._halfH) / (F.far - F.near)));
            // A shot of the director's may ask for more than its height gives (step B5).
            return this._shotFocus ? Math.max(byHeight, Math.min(1, this._shotFocus.amount || 0)) : byHeight;
        }

        // How dark the corners of this picture are: on High, not in Simple lighting, and less
        // and less from the height where a town is seen whole. Auto may be drawing High and
        // drops it with the tier when the frames run long.
        _cornerShade() {
            if (this.graphicsQuality !== 'cinematic' || this.visualStyle === 'classic' || !this._postAble() || !EnginePost.shadeAt) return 0;
            return EnginePost.shadeAt(this._halfH);
        }

        // Whether the sky is drawn: not on Low, not in Simple lighting, and not where the card
        // could not compile it (then the ground ends in the plain colour it always had).
        _skyOn() {
            if (!this._heavens || this.graphicsQuality === 'low') return false;
            if (this._skyFx === undefined) this._skyFx = EngineSky.create(this.gl);
            return !!this._skyFx;
        }

        // The finishing touch on the colours (EnginePost, tone): on High in the Cinematic style.
        // Not left to whether the scene happens to have a picture of its own: the governor
        // changes that during a match, and the colours would change with it.
        _finish(night, now) {
            if (this.graphicsQuality !== 'cinematic' || this.visualStyle !== 'film' || !this._postAble()) return null;
            return { night, dusk: Math.min(1, 4 * night * (1 - night) * 1.12), time: (now / 1000) % 1 };
        }

        // Which line of the picture is sharp (0 its bottom, 1 its top): its middle, where
        // the camera looks, unless the director's shot names a place in the world (step
        // B5). Then it is that place's line, kept away from the picture's edges, and it
        // travels there rather than jumps: that travel is the focus pull. A cut jumps.
        _focusLine(dt) {
            const F = EngineRenderer.FOCUS, f = this._shotFocus;
            let want = F.line;
            if (f) {
                const at = this.worldToScreen(f.x, f.y, f.z), h = this.canvas.clientHeight;
                if (at && h > 0) want = Math.max(F.lineMin, Math.min(F.lineMax, 1 - at.y / h));
            }
            if (this._focusAt === undefined || this._focusCut) this._focusAt = want;
            else this._focusAt += (want - this._focusAt) * Math.min(1, Math.max(0, dt) * F.pullRate);
            this._focusCut = false;
            return this._focusAt;
        }

        pinRenderSize(w, h) {
            this._pinnedSize = w > 0 && h > 0 ? { w: Math.round(w), h: Math.round(h) } : null;
            this._sizeCanvas();
        }

        // Width over height of the picture being drawn.
        _aspect() {
            if (this._insetAspect) return this._insetAspect;   // the second picture has a shape of its own
            const pin = this._pinnedSize;
            return pin ? pin.w / pin.h : (this.W || 1) / (this.H || 1);
        }

        // ---- terrain ---------------------------------------------------------
        // A closed ribbon of quads laid along the painted coastline, for the surf.
        // Walks the square's perimeter as one continuous loop — which is what makes
        // the corners join by construction instead of by hand — and at each step
        // solves for the chebyshev radius where the waterline actually falls.
        // Returns the raw mesh rather than GPU buffers so it stays auditable.
        // inset places the ribbon's INNER edge in the mega-texture's own coast bands:
        // sand runs to landHalf+3 and water proper begins at landHalf+10, so +3 lays
        // the 7-wide ribbon exactly across the wetSand-to-water transition. It used
        // to sit at -2, which put five of its seven units up on dry beach.
        _coastRibbonMesh(seg = 480, width = 7, inset = 3) {
            const wob = TexGen.coastSampler(TERRAIN_SEED);
            const target = TexGen.TERRAIN_LAND + inset;
            // The wobble depends on where we land, so the radius is implicit. Solve
            // by BISECTION: dist(r) = r + wobble(r) is strictly increasing, because
            // the wobble's slope stays under 1 across a noise cell. Fixed-point
            // iteration also converges on that, but only just — its contraction
            // factor sits near 0.94 where the noise is steep, so a few passes left
            // the ribbon drifting up to 3 units off the waterline. Bisection lands
            // it within 0.0002 for the same handful of samples.
            const radiusAt = (px, pz) => {
                let lo = target - TexGen.COAST_WOBBLE, hi = target + TexGen.COAST_WOBBLE;
                for (let i = 0; i < 18; i++) {
                    const mid = (lo + hi) / 2;
                    const d = mid + wob((mid * px) / TexGen.TERRAIN_WORLD + 0.5,
                                        (mid * pz) / TexGen.TERRAIN_WORLD + 0.5);
                    if (d < target) lo = mid; else hi = mid;
                }
                return (lo + hi) / 2;
            };
            const pts = [];
            let arc = 0;
            for (let i = 0; i <= seg; i++) {
                const t = (i / seg) * 4, side = Math.min(3, Math.floor(t)), s = t - side;
                const p = side === 0 ? [1, s * 2 - 1] : side === 1 ? [1 - s * 2, 1]
                    : side === 2 ? [-1, 1 - s * 2] : [s * 2 - 1, -1];
                const r = radiusAt(p[0], p[1]);
                const ix = r * p[0], iz = r * p[1];
                if (i) arc += Math.hypot(ix - pts[i - 1].ix, iz - pts[i - 1].iz);
                pts.push({ ix, iz, ox: (r + width) * p[0], oz: (r + width) * p[1], arc });
            }
            // Close the UV loop on a WHOLE number of tiles, or the surf shows a
            // visible break where the ribbon meets its own start.
            const tiles = Math.max(1, Math.round(arc / 17.5));
            const positions = [], normals = [], uvs = [], indices = [];
            pts.forEach(q => {
                const u = (q.arc / arc) * tiles;
                positions.push(q.ix, 0.18, q.iz, q.ox, 0.18, q.oz);
                normals.push(0, 1, 0, 0, 1, 0);
                uvs.push(u, 0, u, 1);
            });
            for (let i = 0; i < seg; i++) {
                const a = i * 2;
                indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            }
            return { positions, normals, uvs, indices };
        }

        _prepareLand(terrain) {
            const gl = this.gl;
            if (this._land) {
                for (const tile of this._land.tiles) GLCore.deleteMeshBuffers(gl, tile.buf);
                gl.deleteTexture(this._land.texture);
            }
            this._land = this._uploadLand(EngineMesh.settledGround(TexGen.TERRAIN_WORLD, terrain.size || TexGen.MAP_SIZE));
            this._fogEntry = null;
        }

        // The land's heights and tiles on the card, with whatever has been levelled on it.
        _uploadLand(land) {
            const gl = this.gl, { n, step, bytes } = land;
            const texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
            // Each tile stays within 16-bit indices, even on the large map.
            land.tiles = [];
            land.texture = texture;
            const width = n % 50 === 0 ? 50 : land.baseN;
            for (let j=0;j<n;j+=width) for (let i=0;i<n;i+=width) {
                const {mesh,x,z} = land.tile(i,j,width);
                land.tiles.push({i,j,width,x,z,radius:width*step*.72+land.ceiling,
                    buf:GLCore.createMeshBuffers(gl,mesh), noShadow:true,
                    tex:this.tex.terrain, model:M().identity(), material:1});
            }
            return land;
        }

        // Each view remembers only the rectangles it has seen. Grass and
        // clutter still follow the live buildings, so cleared lots can regrow.
        _resetPlots() {
            this._plotViews = new Map();
            this._activePlots = null;
        }

        _rememberPlot(view, x, z, fp) {
            const key = x + ',' + z;
            const old = view.lots.get(key);
            if (old && old.ex === fp.ex && old.ez === fp.ez) return;
            // Rebuilding or changing age at this centre replaces the old
            // footprint. Repeated occupation must not weight the grade twice.
            view.lots.set(key, {x, z, ex:fp.ex, ez:fp.ez});
            view.dirty = true;
        }

        // Re-simulation may jump over the entire lifetime of a settlement.
        // Restore only the sites destroyed by the requested step.
        restoreGradedPlots(sites) {
            if (!this._land) return;
            this._resetPlots();
            const view = {lots:new Map(), seen:new WeakMap(), dirty:true};
            this._plotViews.set(null, view);
            for (const b of sites) {
                const key = b.type+'|'+b.age+'|'+b.civilization;
                const bounds = this._footprint.get(key) || this._meshFootprint(
                    EngineBuildings.parts(b.type,{age:b.age,civ:b.civilization}), key);
                const scale = BSCALE * (b.isWonder ? WONDER_SCALE : 1);
                this._rememberPlot(view, b.x, b.z, this._plotSize(bounds, scale, b.rotationY));
            }
        }

        _plotSize(bounds, scale, angle = 0) {
            const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
            return {ex:(bounds.ex*c + bounds.ez*s)*scale+1, ez:(bounds.ex*s + bounds.ez*c)*scale+1};
        }

        _syncFoundations() {
            const land = this._land;
            if (!land?.grade) return;
            if (!this._plotViews) this._resetPlots();
            const viewer = this.entityHidden ? (this.game?.ui?.seatView?.seat ?? this.entityHidden) : null;
            let view = this._plotViews.get(viewer);
            if (!view) {
                view = {lots:new Map(), seen:new WeakMap(), dirty:true};
                this._plotViews.set(viewer,view);
            }
            for (const b of this.buildings) {
                const fp = b._grassFootprint;
                if (!fp || !b._engine || b.health<=0 || b.mesh?.visible===false ||
                    b.type==='trebuchet' || b.type==='trebuchet_advanced' ||
                    (this.entityHidden && this.entityHidden(b,'building'))) continue;
                if (view.seen.get(b) === fp) continue;
                view.seen.set(b,fp);
                this._rememberPlot(view,b.x,b.z,fp);
            }
            if (!view.dirty && this._activePlots === view) return;
            this._activePlots = view;
            view.dirty = false;
            // Keep neighbouring plots in the same order after a replay seek.
            const pads = Array.from(view.lots.values()).sort((a,b)=>a.x-b.x || a.z-b.z);
            const changed = land.grade(pads);
            if (!changed.length) return;
            const gl=this.gl, n=land.n;
            gl.bindTexture(gl.TEXTURE_2D,land.texture);
            gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,n,n,gl.RGBA,gl.UNSIGNED_BYTE,land.bytes);
            for (const {i,j,width,buf} of land.tiles) {
                if (!changed.some(k=>Math.abs(k%(n+1)-i-width/2)<=width/2+land.normalRadius &&
                    Math.abs(Math.floor(k/(n+1))-j-width/2)<=width/2+land.normalRadius)) continue;
                const normals=land.scratch || (land.scratch=new Float32Array(3*(width+1)**2));
                land.normals(i,j,width,normals);
                gl.bindBuffer(gl.ARRAY_BUFFER,buf.normal);
                gl.bufferSubData(gl.ARRAY_BUFFER,0,normals);
            }
            // Neighbouring lots may now share a single grade.
            for (const b of this.buildings) if (b._engine) {
                const h=land.at(b.x,b.z), eb=b._engine;
                for (const group of [eb.opaque,eb.blended,eb.casters])
                    for (const part of group || []) if (part.foundation!=null && part.foundation!==h) { part.foundation=h; this._unsettle(eb); }
            }
        }

        _bindLand(uniforms) {
            const gl = this.gl, land = this._land;
            gl.activeTexture(gl.TEXTURE7);
            gl.bindTexture(gl.TEXTURE_2D, land.texture);
            gl.uniform1i(uniforms.uLand, 7);
            gl.uniform1f(uniforms.uFoundation, -1);
            gl.uniform3f(uniforms.uLandGrid, land.n, 1 / land.step, land.ceiling);
            gl.activeTexture(gl.TEXTURE0);
        }

        // The ground (where it does not roll), the open sea and the surf.
        _groundPlanes() {
            this._ground = this._rolling ? null : {
                buf: this._buf('gridPlane', [TexGen.TERRAIN_WORLD, 1, 1]),
                tex: this.tex.terrain, model: M().identity(), material: 1
            };
            // Open sea under everything, far past anything the camera can reach, so
            // the water's grain carries on to the horizon instead of stopping dead at
            // the ground plane's rim. Dropped well below y=0 rather than a hair: at
            // 2000 units out the depth buffer resolves ~0.12, so a token offset would
            // z-fight with the mega-texture's own water exactly where they overlap.
            const SEA = 12000;
            this._sea = {
                buf: this._buf('gridPlane', [SEA, 1, SEA / TexGen.OPEN_WATER_TILE]),
                tex: this.tex.openWater, model: M().translation(0, -0.35, 0), material: 2
            };
            // Shoreline foam: ONE closed ribbon that follows the painted coast,
            // pulsing and drifting (alpha/uvOff animated per frame). It replaces four
            // straight strips pinned at a fixed radius — the coast wobbles +/-13 units
            // around that square, so the old surf ran up the beach in places and sat
            // out in open water in others. Both now read the wobble from
            // TexGen.coastSampler, so they cannot drift apart again. A closed loop
            // also retires the corner hack the strips needed: there are no
            // overlapping ends left to double up and glow.
            this._foam = [{
                buf: GLCore.createMeshBuffers(this.gl, this._coastRibbonMesh()),
                tex: this.tex.foam, tint: this.WHITE, model: M().identity()
            }];
        }

        setTerrain(terrain) {
            this._resetPlots();
            if (this._grass) { this._grass.dispose(); this._grass = null; }
            if (this._occl) { this._occl.dispose(this.gl); this._occl = null; }
            if(this._clutterVisibilityTex){this.gl.deleteTexture(this._clutterVisibilityTex);this._clutterVisibilityTex=null;}
            this._clutterFow=null;
            this.terrain = terrain;
            const theme = terrain.difficulty === 'medium' ? 'winter'
                : (terrain.difficulty === 'hard' ? 'desert' : 'summer');
            this._buildTextures(theme);
            this._laySavanna(terrain, theme);
            if (this._rolling) this._prepareLand(terrain);
            for (const f of this._foam || []) GLCore.deleteMeshBuffers(this.gl, f.buf);   // the last map's
            this._groundPlanes();
            // Replace THREE resource meshes with engine handles: fog toggles
            // handle.visible, depletion nulls res.mesh — both drive our draw.
            this._resEntries = new WeakMap();
            (terrain.resources || []).forEach(res => {
                res.mesh = res.type === 'wood'
                    ? { trunk: { visible: true }, leaves: { visible: true } }
                    : { visible: true };
            });
            const m3 = M();
            // Actual ground cover sits above the blended terrain surface; no
            // duplicate painted bushes, flowers or pebble spots underneath it.
            // Themed, seeded (a map seed reproduces the scatter), drawn only below
            // halfH 90 (sub-pixel beyond), in chunks: see _pushPropChunks.
            let pSeed = 424242;
            if (terrain.seed != null && terrain.seed !== '') {
                pSeed = 0;
                for (const ch of String(terrain.seed)) pSeed = (pSeed * 31 + ch.charCodeAt(0)) >>> 0;
            }
            const rng = TexGen.rng(pSeed);
            const props = [];
            // Off the beach ring, on a map of any size, and as dense on each: the reach was
            // that of the 800 map (340), so a 1200 map was sown in its middle only.
            const { half: HALF, many } = EngineRenderer.scatterReach();
            const TRSp = (x, y, z, sx, sy, sz, ry) => {
                let m = m3.translation(x, y, z);
                if (ry) m = m3.multiply(m, m3.rotationY(ry));
                return m3.multiply(m, m3.scaling(sx, sy, sz));
            };
            const prop = (kind, args, tex, tint, x, y, z, sx, sy, sz, ry) =>
                props.push({ kind, args, texName: tex, tint, model: TRSp(x, y, z, sx, sy, sz, ry), x, z });
            const bush = (snowCap) => {
                const x = (rng() * 2 - 1) * HALF, z = (rng() * 2 - 1) * HALF;
                const s = 0.45 + rng() * 0.5;
                if (this._bushPhotos) {
                    // As it has been photographed, and by its side a lower one (build 1572). The same
                    // draws of the dice as below: what is sown after it stays where it was.
                    const v = Math.floor(Math.abs(x) * 7) % 4, e = this._bushes([{ kind: 'wild', v, x, z, size: s * 1.219, rot: rng() * 6.28 }]);
                    if (rng() < 0.7) {
                        const a = rng() * 6.28, d = s * 0.95, s2 = s * (0.45 + rng() * 0.3);
                        this._bushes([{ kind: 'under', v: v + 1, x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, size: s2 * 1.3225, rot: rng() * 6.28 }], e);
                    }
                    props.push({ x, z, entries: e });
                    return;
                }
                prop('leafCrown', [Math.floor(Math.abs(x) * 7) % 4, 'shrub'], 'worldFoliage', this.WHITE, x, s * 0.5, z, s, s * 0.55, s, rng() * 6.28);
                if (rng() < 0.7) {
                    const a = rng() * 6.28, d = s * 0.8, s2 = s * (0.45 + rng() * 0.3);
                    prop('leafCrown', [Math.floor(Math.abs(z) * 7) % 4, 'shrub'], 'worldFoliage', [0.88, 0.95, 0.85], x + Math.cos(a) * d, s2 * 0.5, z + Math.sin(a) * d, s2, s2 * 0.55, s2, rng() * 6.28);
                }
                if (snowCap) prop('sphere', [1, 7, 5], 'white', [0.93, 0.96, 1], x, s * 0.78, z, s * 0.72, s * 0.2, s * 0.72);
            };
            const pebble = (tint, texture='worldStone') => {
                const x = (rng() * 2 - 1) * HALF, z = (rng() * 2 - 1) * HALF;
                const s = 0.14 + rng() * 0.14;
                const turn = rng() * 6.28;
                if (!this._savanna || this._savanna(x, z) < .3) prop('stoneChip', [Math.floor(Math.abs(x)) % 3], texture, tint, x, s * 0.5, z, s * 1.4, s * 0.6, s, turn);
            };
            if (theme === 'winter') {
                for (let i = 0, n = many(220); i < n; i++) bush(true);
                for (let i = 0, n = many(150); i < n; i++) pebble(Array(3).fill(.40+.10*i/(n-1)),'white');
            } else if (theme === 'desert') {
                for (let i = 0, n = many(180); i < n; i++) bush(false);
                for (let i = 0, n = many(150); i < n; i++) pebble(EngineRenderer.DESERT_STONE[0]); // rust rocks
                for (let i = 0, n = many(90); i < n; i++) pebble(EngineRenderer.DESERT_STONE[1]);
            } else {
                for (let i = 0, n = many(260); i < n; i++) bush(false);
                const petals = [[0.85, 0.84, 0.70], [0.78, 0.68, 0.40], [0.64, 0.57, 0.62]];
                for (let i = 0, n = many(100); i < n; i++) { // sparse, muted flower tufts
                    const x = (rng() * 2 - 1) * HALF, z = (rng() * 2 - 1) * HALF;
                    const s = 0.11 + rng() * 0.08;
                    prop('sphere', [1, 5, 4], 'white', petals[(rng() * 3) | 0], x, 0.16, z, s, s, s);
                }
                for (let i = 0, n = many(150); i < n; i++) pebble(Array(3).fill(.40+.10*i/(n-1)),'white');
            }
            // What grows and lies on the ground besides (overhaul step A6), and the reeds at
            // the water. Sown apart from the scatter above, which is as it was.
            // In the savanna's straw no stones and no single dry tufts lie: they would only be hidden.
            const open = p => !(this._savanna && p.bare && this._savanna(p.x, p.z) > .3);
            for (const p of this._groundScatter(terrain, theme, pSeed)) if (open(p)) props.push(p);
            for (const p of this._shoreReeds(terrain, theme, pSeed)) props.push(p);
            this._freePropChunks();
            this._props = props;
            this._coast = this._coastRocks(terrain);
        }

        // ---- what grows and lies on open ground (overhaul step A6) -------------------------
        // The scatter was single bushes, pebbles and a hundred pale flower dots a map. Now:
        //   flowers: drifts on green ground, a patch of twelve to twenty-nine on thin stems, one
        //     colour leading a patch and a second mixed in. Summer; a few in the desert
        //     where it is green.
        //   beds of pebbles on dry ground, five to nine stones each, in the land's stone.
        //   dry tufts: clumps of pale blades, where the land has no meadow (winter, desert).
        //   fallen logs beside the woods: a trunk on its side, mostly with the stump it broke
        //     from and a broken branch; under snow in winter, bleached in the desert.
        // By the map's seed: the same map has the same ground. A patch, a bed or a log is ONE
        // member of its chunk whatever it is made of, so the fog is asked once for it.
        //
        // tier: the lowest tier that draws it (1 Balanced, 2 High; Low draws none of this).
        // Every second patch is High's alone, which makes Balanced the half the plan asks for.
        static get SCATTER() {
            return {
                summer: { flowers: 240, beds: 90, tufts: 0, logs: 70 },
                winter: { flowers: 0, beds: 70, tufts: 170, logs: 60 },
                desert: { flowers: 50, beds: 110, tufts: 180, logs: 28 }
            };
        }

        _groundScatter(terrain, theme, seed) {
            const S = EngineRenderer.SCATTER[theme] || EngineRenderer.SCATTER.summer, m3 = M(), WHITE = this.WHITE;
            const rng = TexGen.rng((Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995) >>> 0);
            const cover = TexGen.grassCoverSampler(theme, TexGen.TERRAIN_SEED, TexGen.TERRAIN_WORLD);
            const { half: HALF, many } = EngineRenderer.scatterReach(), out = [];   // off the beach ring, like the scatter
            const TR = (x, y, z, sx, sy, sz, ry, rz) => {
                let m = m3.translation(x, y, z);
                if (ry) m = m3.multiply(m, m3.rotationY(ry));
                if (rz) m = m3.multiply(m, m3.rotationZ(rz));
                return m3.multiply(m, m3.scaling(sx, sy, sz));
            };
            // Small things cast nothing: a shadow of a pebble or a petal is under a pixel.
            const small = (kind, args, tint, model) => ({ kind, args, texName: 'white', tint, model, noCast: true });
            const where = (accept, tries = 40) => {
                for (let i = 0; i < tries; i++) {
                    const x = (rng() * 2 - 1) * HALF, z = (rng() * 2 - 1) * HALF;
                    if (accept(x, z)) return [x, z];
                }
                return null;
            };
            let n = 0;
            const member = (x, z, parts, always, bare) => out.push({ x, z, parts, tier: always || n++ % 2 === 0 ? 1 : 2, ...(bare ? { bare } : {}) });

            // Flowers, in drifts: where a slow field runs high over green ground.
            const PETALS = theme === 'desert' ? [[0.92, 0.80, 0.30], [0.86, 0.52, 0.56]]
                : [[0.80, 0.22, 0.17], [0.93, 0.80, 0.26], [0.94, 0.92, 0.84], [0.58, 0.44, 0.74], [0.40, 0.50, 0.82]];
            const STEM = [0.36, 0.50, 0.22];
            for (let i = 0, n = many(S.flowers); i < n; i++) {
                const at = where((x, z) => cover(x, z) > 0.65 && EngineRenderer.standField(x + 900, z - 400) > 0.52);
                if (!at) continue;
                const lead = PETALS[(rng() * PETALS.length) | 0], second = PETALS[(rng() * PETALS.length) | 0];
                const count = 12 + ((rng() * 18) | 0), spread = 1.3 + rng() * 1.4, parts = [];
                for (let k = 0; k < count; k++) {
                    const a = rng() * 6.283, d = Math.sqrt(rng()) * spread, x = at[0] + Math.cos(a) * d, z = at[1] + Math.sin(a) * d;
                    // asp67, 22 November 2026, from matches: "the flowers are too big, reduce flower head size
                    // to 0.5 of current and flower height over ground to 0.5 of current" (EngineRenderer.FLOWERS).
                    const h = (0.34 + rng() * 0.28) * EngineRenderer.FLOWERS.height, s = (0.11 + rng() * 0.07) * EngineRenderer.FLOWERS.head;
                    parts.push(small('cylinder', [0.02, 0.024, 1, 4], STEM, TR(x, h / 2, z, 1, h, 1)));
                    parts.push(small('sphere', [1, 5, 3], rng() < 0.8 ? lead : second, TR(x, h, z, s, s * 0.7, s)));
                }
                member(at[0], at[1], parts);
            }

            // Beds of pebbles, on dry ground. In the desert they are the land's rust and sand
            // (the stone texture, as its single pebbles are); elsewhere greys.
            for (let i = 0, n = many(S.beds); i < n; i++) {
                const at = where((x, z) => cover(x, z) < 0.35);
                if (!at) continue;
                const count = 5 + ((rng() * 5) | 0), parts = [];
                for (let k = 0; k < count; k++) {
                    const a = rng() * 6.283, d = Math.sqrt(rng()) * 1.3, s = 0.10 + rng() * 0.17;
                    const model = TR(at[0] + Math.cos(a) * d, s * 0.3, at[1] + Math.sin(a) * d, s * 1.3, s * 0.55, s, rng() * 6.283);
                    if (theme === 'desert') parts.push({ kind: 'stoneChip', args: [k % 3], texName: 'worldStone', tint: rng() < 0.6 ? EngineRenderer.DESERT_STONE[0] : EngineRenderer.DESERT_STONE[1], model, noCast: true });
                    else { const g = 0.40 + 0.02 * ((rng() * 6) | 0); parts.push(small('stoneChip', [k % 3], [g, g, g], model)); }
                }
                member(at[0], at[1], parts, false, true);
            }

            // Dry tufts: three pale blades leaning apart, three to five tufts together.
            const DRY = theme === 'winter' ? [0.62, 0.56, 0.42] : [0.74, 0.64, 0.40];
            for (let i = 0, n = many(S.tufts); i < n; i++) {
                const at = where((x, z) => theme === 'winter' ? cover(x, z) > 0.4 : cover(x, z) < 0.55);
                if (!at) continue;
                const parts = [], tufts = 3 + ((rng() * 3) | 0);
                for (let j = 0; j < tufts; j++) {
                    const a = rng() * 6.283, d = j ? 0.35 + rng() * 0.6 : 0, x = at[0] + Math.cos(a) * d, z = at[1] + Math.sin(a) * d, turn = rng() * 6.283, h = 0.45 + rng() * 0.4;
                    for (let k = 0; k < 3; k++) parts.push(small('cylinder', [0, 0.08, 1, 4], DRY, TR(x, h * 0.48, z, 1, h, 1, turn + k * 2.094, 0.28)));
                }
                member(at[0], at[1], parts, false, true);
            }

            // Fallen logs, beside the woods: near a tree, clear of every site.
            const sites = terrain.resources || [], trees = sites.filter(o => o.type === 'wood' && !(o.amount <= 0));
            const pale = theme === 'desert' ? [0.94, 0.90, 0.80] : WHITE;
            for (let i = 0, n = many(S.logs); i < n && trees.length; i++) {
                let at = null;
                for (let t = 0; t < 12 && !at; t++) {
                    const tree = trees[(rng() * trees.length) | 0], a = rng() * 6.283, d = 2.6 + rng() * 3.2;
                    const x = tree.x + Math.cos(a) * d, z = tree.z + Math.sin(a) * d;
                    if (Math.abs(x) < HALF && Math.abs(z) < HALF && !sites.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < 2.3 * 2.3)) at = [x, z];
                }
                if (!at) continue;
                const [x, z] = at, turn = rng() * 6.283, len = 2.0 + rng() * 1.6, r = 0.2 + rng() * 0.08, dx = Math.cos(turn), dz = -Math.sin(turn);
                // The trunk: a cylinder stands along y, so it is laid over (rz) and then turned (ry).
                const parts = [{ kind: 'cylinder', args: [0.86, 1, 1, 7], texName: 'worldBark', tint: pale, model: TR(x, r * 0.92, z, r, len, r, turn, Math.PI / 2) }];
                if (rng() < 0.55) parts.push({ kind: 'cylinder', args: [0.9, 1.15, 1, 7], texName: 'worldBark', tint: pale, model: TR(x - dx * (len / 2 + 0.55), 0.21, z - dz * (len / 2 + 0.55), r * 1.15, 0.42, r * 1.15, rng() * 6.283) });
                if (rng() < 0.6) parts.push({ kind: 'cylinder', args: [0.6, 1, 1, 5], texName: 'worldBark', tint: pale, model: TR(x + dx * len * 0.18, r * 1.5, z + dz * len * 0.18, 0.07, 0.75, 0.07, turn + 1.2, 0.85) });
                if (theme === 'winter') parts.push(small('box', [1, 1, 1], [0.93, 0.96, 1], TR(x, r * 1.86, z, len * 0.82, 0.07, r * 1.1, turn)));
                // A log is as large as a man: every tier that has scatter draws every log.
                member(x, z, parts, true);
            }
            return out;
        }

        // Reeds at the water: clumps of stalks along some stretches of the shore, a few with
        // the brown heads of the reed mace. They stand on the wet sand and in the shallows,
        // beyond the line a unit can walk to and beyond the map's square (like the shore's
        // rocks, and not where its headlands of crags are), so nothing meets one.
        static get REEDS() { return { step: 9, share: 0.5, perStep: 0.75 }; }

        _shoreReeds(terrain, theme, seed) {
            const R = EngineRenderer.REEDS, C = EngineRenderer.COAST, LAND = TexGen.TERRAIN_LAND, W = TexGen.TERRAIN_WORLD, wob = TexGen.coastSampler(TERRAIN_SEED);
            const rng = TexGen.rng((Math.imul(seed | 0, 40503) ^ 0x2545f491) >>> 0), m3 = M(), out = [];
            const radiusAt = (px, pz, target) => {
                let lo = target - TexGen.COAST_WOBBLE, hi = target + TexGen.COAST_WOBBLE;
                for (let i = 0; i < 18; i++) {
                    const mid = (lo + hi) / 2;
                    if (mid + wob((mid * px) / W + 0.5, (mid * pz) / W + 0.5) < target) lo = mid; else hi = mid;
                }
                return (lo + hi) / 2;
            };
            const edge = TexGen.MAP_SIZE / 2 - 4, inMap = v => Math.max(-edge, Math.min(edge, v));
            const STALK = theme === 'winter' ? [0.64, 0.54, 0.33] : theme === 'desert' ? [0.56, 0.58, 0.32] : [0.42, 0.53, 0.26];
            const HEAD = [0.34, 0.21, 0.12];
            const n = Math.round(8 * LAND / R.step);
            let k = 0;
            for (let i = 0; i < n; i++) {
                // Not on a headland, and only where the reeds' own slow field runs high.
                if (EngineRenderer.standField(i * C.step * 1.4, 913.7) > C.headland) continue;
                if (EngineRenderer.standField(i * R.step * 1.9 + 4000, 517.3) < 1 - R.share) continue;
                if (rng() > R.perStep) continue;
                const t = ((i + rng()) / n) * 4, u = ((t % 4) + 4) % 4, side = Math.min(3, Math.floor(u)), s = u - side;
                const p = side === 0 ? [1, s * 2 - 1] : side === 1 ? [1 - s * 2, 1] : side === 2 ? [-1, 1 - s * 2] : [s * 2 - 1, -1];
                // The waterline is three units beyond the land's line (TexGen.coastMask): from a
                // little above it to five units into the shallows.
                const r = radiusAt(p[0], p[1], LAND + 2 + rng() * 6), x = r * p[0], z = r * p[1];
                const stalks = 10 + ((rng() * 7) | 0), parts = [];
                for (let j = 0; j < stalks; j++) {
                    const a = rng() * 6.283, d = Math.sqrt(rng()) * 1.0, h = 1.2 + rng() * 1.0, lean = (rng() - 0.5) * 0.3, turn = rng() * 6.283;
                    const sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d;
                    let m = m3.multiply(m3.multiply(m3.translation(sx, 0, sz), m3.rotationY(turn)), m3.rotationZ(lean));
                    parts.push({ kind: 'cylinder', args: [0.02, 0.045, 1, 4], texName: 'white', tint: STALK, model: m3.multiply(m3.multiply(m, m3.translation(0, h / 2, 0)), m3.scaling(1, h, 1)), noCast: true });
                    if (j < 3 && theme !== 'desert') parts.push({ kind: 'cylinder', args: [0.075, 0.075, 0.32, 5], texName: 'white', tint: HEAD, model: m3.multiply(m, m3.translation(0, h * 0.9, 0)), noCast: true });
                }
                out.push({ x, z, fx: inMap(x), fz: inMap(z), parts, tier: k++ % 2 === 0 ? 1 : 2 });
            }
            return out;
        }

        // ---- the shore's rocks (overhaul step A5) -----------------------------------------
        // The shore was one smooth band of sand all the way round the island. Now rocks lie
        // along it, on the wet sand and in the shallows, and here and there a headland of
        // crags stands at the waterline.
        //
        // They are scenery and stand where nothing happens: every one is beyond the line a
        // unit can walk to (LAND - 4, js/terrain.js) and beyond the map's square, so no
        // unit meets one and no building could stand there. Laid by the map's seed, like the
        // scatter: the same map has the same rocks. Drawn at every height (a crag is four
        // units across, not a pebble), in chunks like the scatter's, and hidden while the
        // map's edge beside them is unexplored.
        static get COAST_CHUNK() { return 256; }

        _coastRocks(terrain) {
            if (typeof TexGen === 'undefined' || !TexGen.coastSampler) return [];
            const C = EngineRenderer.COAST, LAND = TexGen.TERRAIN_LAND, W = TexGen.TERRAIN_WORLD, wob = TexGen.coastSampler(TERRAIN_SEED);
            let seed = 97531;
            if (terrain && terrain.seed != null && terrain.seed !== '') { seed = 7; for (const ch of String(terrain.seed)) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0; }
            const rng = TexGen.rng(seed), m3 = M();
            // Where along the ray (px, pz) the shore lies off its line by "off" (see _coastRibbonMesh).
            const radiusAt = (px, pz, target) => {
                let lo = target - TexGen.COAST_WOBBLE, hi = target + TexGen.COAST_WOBBLE;
                for (let i = 0; i < 18; i++) {
                    const mid = (lo + hi) / 2;
                    if (mid + wob((mid * px) / W + 0.5, (mid * pz) / W + 0.5) < target) lo = mid; else hi = mid;
                }
                return (lo + hi) / 2;
            };
            const edge = TexGen.MAP_SIZE / 2 - 4, inMap = v => Math.max(-edge, Math.min(edge, v));
            const out = [];
            // t: where round the island (0 to 4, a side each); off: how far out from the
            // shore's line (below zero: up the beach); w, h, d: the rock's size.
            const rock = (t, off, w, h, d) => {
                const u = ((t % 4) + 4) % 4, side = Math.min(3, Math.floor(u)), s = u - side;
                const p = side === 0 ? [1, s * 2 - 1] : side === 1 ? [1 - s * 2, 1] : side === 2 ? [-1, 1 - s * 2] : [s * 2 - 1, -1];
                const r = radiusAt(p[0], p[1], LAND + off), x = r * p[0], z = r * p[1];
                // Sunk by a fifth to two fifths of its height: a rock grows out of the sand, it does not lie on it.
                const model = m3.multiply(m3.multiply(m3.translation(x, h * (0.42 - 0.2 - rng() * 0.2), z), m3.rotationY(rng() * 6.283)), m3.scaling(w / 2, h / 1.66, d / 2));
                out.push({ kind: 'crag', args: [(rng() * 4) | 0], texName: 'worldStone', tint: this.WHITE, model, x, z, fx: inMap(x), fz: inMap(z), size: Math.max(w, d) });
            };
            const n = Math.round(8 * LAND / C.step), per = 1 / (2 * LAND);       // per: one world unit along the shore, in t
            for (let i = 0; i < n; i++) {
                const t = ((i + rng() * 0.6) / n) * 4;
                if (EngineRenderer.standField(i * C.step * 1.4, 913.7) > C.headland) {
                    // A headland: three or four crags shoulder to shoulder at the waterline, taller than a
                    // man and overlapping into a low wall of rock, and mostly a rock or two fallen off it.
                    const k = 3 + (rng() < 0.5 ? 1 : 0);
                    for (let j = 0; j < k; j++) rock(t + ((j - (k - 1) / 2) * 2.7 + rng() - 0.5) * per, 1.5 + rng() * 3.5, 3.0 + rng() * 1.6, 1.9 + rng() * 1.6, 2.4 + rng() * 1.2);
                    if (rng() < 0.8) rock(t + (rng() - 0.5) * 7 * per, 6.5 + rng() * 5, 1.0 + rng() * 0.9, 0.7 + rng() * 0.7, 0.9 + rng() * 0.8);
                } else if (rng() < C.scatter) {
                    // Elsewhere: a rock on the wet sand or in the shallows, one in four of them large.
                    const big = rng() < 0.25, at = -1.5 + rng() * 12.5;
                    rock(t, at, big ? 1.1 + rng() * 0.9 : 0.45 + rng() * 0.6, big ? 0.8 + rng() * 0.7 : 0.35 + rng() * 0.4, big ? 1.0 + rng() * 0.8 : 0.4 + rng() * 0.55);
                    if (rng() < 0.35) rock(t + (1 + rng() * 1.5) * per, at + (rng() - 0.5) * 2, 0.35 + rng() * 0.4, 0.3 + rng() * 0.3, 0.35 + rng() * 0.4);
                }
            }
            return out;
        }

        // ---- the scatter on open ground, in chunks (overhaul step A4) -------------
        // Bushes, pebbles and flower tufts were a draw each and a shadow draw each: some
        // 65 and 65 in a town view, and each looked up in the fog every frame. They are
        // merged the way the forests are (_buildResourceChunk): every prop in a square of
        // PROP_CHUNK units in one mesh per material, and one caster for the square's
        // shadow. A prop still under fog is collapsed in place and restored when the
        // ground around it is explored.
        //
        // A pebble, a flower or a cap of snow is the plain white texture times a tint of
        // its own (a hundred and fifty greys for the pebbles), and a tint is set once per
        // draw. So those tints are put in a strip texture, one texel each, and the prop
        // reads its texel: the same colour, in one draw for all of them.
        static get PROP_CHUNK() { return 128; }
        static get PROP_TINTS() { return 64; }

        _propTintSlot(tint) {
            const T = this._propTints || (this._propTints = { slots: new Map(), px: [], tex: null, painted: -1 });
            const rgb = [0, 1, 2].map(i => Math.max(0, Math.min(255, Math.round(tint[i] * 255))));
            const key = rgb.join(',');
            if (!T.slots.has(key)) {
                if (T.slots.size >= EngineRenderer.PROP_TINTS) return null;
                T.slots.set(key, T.slots.size);
                T.px.push(rgb);
            }
            return T.slots.get(key);
        }

        _propTintTexture() {
            const T = this._propTints, gl = this.gl, n = EngineRenderer.PROP_TINTS;
            if (T.tex && T.painted === T.px.length) return T.tex;
            const px = new Uint8Array(n * 4).fill(255);
            T.px.forEach((rgb, slot) => px.set(rgb, slot * 4));
            if (!T.tex) T.tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, T.tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            T.painted = T.px.length;
            return T.tex;
        }

        _propChunks() { return this._propChunkList || (this._propChunkList = this._chunkProps(this._props || [], EngineRenderer.PROP_CHUNK)); }
        _coastChunks() { return this._coastChunkList || (this._coastChunkList = this._chunkProps(this._coast || [], EngineRenderer.COAST_CHUNK)); }

        _chunkProps(props, CH) {
            const byKey = new Map(), list = [], pages = this._propPages || (this._propPages = { list: [], open: new Map() });
            for (const p of props) {
                const cx = Math.floor(p.x / CH), cz = Math.floor(p.z / CH), key = cx + ',' + cz;
                let c = byKey.get(key);
                if (!c) { c = { x: (cx + 0.5) * CH, z: (cz + 0.5) * CH, reach: CH * 0.75, members: [], groups: null, pages }; byKey.set(key, c); list.push(c); }
                // A prop is one part, or (since build 1204: a patch of flowers, a log) a list of them.
                const opaque = p.entries ? p.entries.opaque : (p.parts || [p]).map(q => {
                    // On the white texture the tint is the whole colour: read it from the strip.
                    const slot = q.texName === 'white' ? this._propTintSlot(q.tint) : null;
                    return slot != null
                        ? { kind: q.kind, args: q.args, texName: '#tints', flat: (slot + 0.5) / EngineRenderer.PROP_TINTS, model: q.model, noCast: !!q.noCast }
                        : { kind: q.kind, args: q.args, texName: q.texName, tex: this.tex[q.texName], tint: q.tint === this.WHITE ? null : q.tint, model: q.model, noCast: !!q.noCast };
                });
                // fx, fz: where its fog is looked up, for what stands beyond the map's edge.
                // tier: the lowest tier that draws it (0, or left out: every tier).
                c.members.push({ x: p.x, z: p.z, fx: p.fx == null ? p.x : p.fx, fz: p.fz == null ? p.z : p.fz, tier: p.tier || 0, shown: false, ranges: [], entries: p.entries || { opaque, blended: [] } });
            }
            return list;
        }

        _freePropChunks() {
            const gl = this.gl;
            this._freePages(this._propPages);
            this._propPages = null;
            this._propChunkList = null;
            this._coastChunkList = null;
            if (this._propTints) { if (this._propTints.tex) gl.deleteTexture(this._propTints.tex); this._propTints = null; }
        }

        _pushPropChunks(dl) { this._pushChunked(this._propChunks(), EngineRenderer.PROP_CHUNK, dl); }
        _pushCoastChunks(dl) { this._pushChunked(this._coastChunks(), EngineRenderer.COAST_CHUNK, dl); }

        _pushChunked(chunks, CH, dl) {
            const fow = this._fow(), seen = typeof EngineGrass !== 'undefined' ? EngineGrass.visibleRect : null;
            // The shore is never under the fog (js/fog-display.js, build 1211), so what stands
            // there is shown though nobody has explored it: reeds, rocks, driftwood.
            const shore = typeof FogOfWarManager !== 'undefined' && FogOfWarManager.shoreLift ? FogOfWarManager.shoreLift : null;
            const atShore = mb => mb.shore === undefined ? (mb.shore = !!shore && shore(mb.fx, mb.fz) >= 0.5) : mb.shore;
            const margin = CH * 0.71 + 3;
            // What a tier draws of the scatter (b1204): Low what it always drew, Balanced
            // half of the flowers, beds, tufts and reeds besides, High all of them.
            const level = this.graphicsQuality === 'cinematic' ? 2 : this.graphicsQuality === 'balanced' ? 1 : 0;
            // Nothing of the scatter shows through a building that stands on it (a log would
            // stick out of the wall). Looked at when the town changes, not every frame.
            let stamp = 17;
            for (const b of this.buildings || []) if (b.health > 0) stamp = (stamp * 31 + b.x * 7 + b.z * 13 + (b._grassFootprint ? b._grassFootprint.ex + b._grassFootprint.ez * 3 : 1)) % 2147483647;
            const out = new Map(), zoom = this._photos ? this._treesNear() : 0;
            let build = 1;
            for (const c of chunks) {
                if (this._cull(c.x, c.z, margin)) continue;
                if (c.town !== stamp) {
                    c.town = stamp;
                    for (const mb of c.members) mb.built = (this.buildings || []).some(b => b.health > 0 && b._grassFootprint
                        && Math.abs(b.x - mb.x) < b._grassFootprint.ex + 1 && Math.abs(b.z - mb.z) < b._grassFootprint.ez + 1);
                }
                // Shown where all the ground around it is explored, as each was before.
                let want = 0;
                for (const mb of c.members) { mb.want = mb.tier <= level && !mb.built && (!seen || seen(fow, mb.fx, mb.fz, 3, 3, true) || atShore(mb)); if (mb.want) want++; }
                if (!want && !c.groups) continue;
                if (!c.groups) this._buildResourceChunk(c);
                let shown = 0;
                for (const mb of c.members) {
                    if (mb.want !== mb.shown) this._showResource(mb, mb.want), c.photosStale = true;
                    if (mb.shown) shown++;
                }
                if (!shown) continue;
                const close = c.pictured && this._pushPhotos(c, zoom, build, dl);
                if (close && close.built) build = 0;
                for (const g of close && close.near ? c.groups.concat(c.near) : c.groups) this._drawGroup(out, g, g.caster ? (dl.casters || (dl.casters = [])) : dl.opaque);
            }
            this._pushPages(out);
        }

        _resourceEntries(res, i) {
            let e = this._resEntries.get(res);
            if (e) return e;
            const m3 = M();
            const TRS = (x, y, z, sx, sy, sz, ry) => {
                let m = m3.translation(x, y, z);
                if (ry) m = m3.multiply(m, m3.rotationY(ry));
                return m3.multiply(m, m3.scaling(sx, sy, sz));
            };
            const rot = (i * 2.399) % 6.283; // deterministic per-node variation
            const s = 0.85 + ((i * 37) % 100) / 200;
            // Sink food/stone/gold nodes 5–20% of their height into the ground —
            // per-node character while shape and texture stay instantly readable.
            const sink01 = ((i * 53) % 100) / 100;
            const sink = h => (0.05 + sink01 * 0.15) * h;
            e = { opaque: [], blended: [] };
            const add = (kind, args, tex, model, blend) => {
                const en = { buf: this._buf(kind, args), tex: this.tex[tex], model, kind, args, texName: tex };
                (blend ? e.blended : e.opaque).push(en);
                return en;
            };
            if (res.type === 'wood') {
                // Which kind of tree stands here (overhaul step A5): three a land, in stands.
                const kind = this._treeSpecies(res, i), look = EngineRenderer.TREE_LOOK[kind];
                const standing = [e.opaque.length, e.blended.length];
                add('disc', [2.2, 14], 'shadow', TRS(res.x, 0.05, res.z, s * look.shade, 1, s * look.shade), true);
                // With photographs, in one of the shapes that were photographed and as rich as
                // then: coming close must not change a tree.
                const posing = !!this._photos;
                this._standingTree(kind, posing ? EngineTreePhotos.VARIANTS[i & 1] : i % 4, res.x, res.z, s, rot, add, TRS, posing);
                // As it is used up (b1362, asp67) it is felled: the standing tree and its soft
                // shadow go under 2/3 of it left, and its trunk lies beside its stump; under 1/3
                // half the log is left. The stump stays until the node is empty.
                for (const en of e.opaque.slice(standing[0]).concat(e.blended.slice(standing[1]))) { en.stages = [0, 1]; en.standing = !EngineRenderer.TREE_LOOK[kind].plain && en.texName !== 'shadow' && en.texName !== 'worldBark'; }
                if (!EngineRenderer.TREE_LOOK[kind].plain) e.photo = { kind, v: i, x: res.x, z: res.z, size: s, rot, until: 1 };
                this._felledTree(res, i, kind, s, add);
                // Undergrowth: a low shrub or two at the foot of some trees. It is the tree's,
                // and goes when the node is used up.
                const land = EngineRenderer.TREES[this._theme] ? this._theme : 'summer', under = EngineRenderer.UNDERGROWTH[land];
                const lot = (i * 29 + 3) % 100;
                if (lot < under.share * 100) for (let k = 0; k < 1 + (lot % 2); k++) {
                    const a = rot + 2.1 + k * 2.6, d = (1.0 + ((i * 13 + k * 7) % 10) / 14) * s, r = 0.34 + ((i * 17 + k * 5) % 10) / 40;
                    const ux = res.x + Math.sin(a) * d, uz = res.z + Math.cos(a) * d;
                    if (this._bushPhotos) { this._bushes([{ kind: 'under', v: i + k, x: ux, z: uz, size: r * 1.3225, rot: rot + k * 2 }], e); continue; }
                    add('leafCrown', [(i + k) % 4, 'shrub'], 'worldFoliage', TRS(ux, r * 0.55, uz, r, r * 0.62, r, rot));
                    if (under.tint) e.opaque[e.opaque.length - 1].tint = under.tint;
                    if (under.snow) {
                        add('sphere', [1, 6, 4], 'white', TRS(ux, r * 0.98, uz, r * 0.8, r * 0.26, r * 0.8, rot));
                        e.opaque[e.opaque.length - 1].tint = [.87, .92, .96];
                    }
                }
            } else if (res.type === 'stone' || res.type === 'gold') {
                // A rocky outcrop (b1342): tall sharp blades of rock leaning together, the
                // highest in the middle (EngineMesh.outcrop, from the picture asp67 showed).
                // It was one smooth sphere; rounded crags in a pile did not read as rock
                // ("does not work at all"). Stone is pale and fissured, gold the same rock
                // with gold in veins (TexGen.nodeRock). Four shapes, each node turned its way.
                const gold = res.type === 'gold', [w, h, d] = EngineRenderer.OUTCROP_SIZE.map(v => v * (gold ? 0.88 : 1));
                add('disc', [gold ? 1.8 : 2.0, 14], 'shadow', TRS(res.x, 0.05, res.z, 1.1, 1, 1.1), true);
                // As it is used up (b1344, asp67) it loses its left third, which lies broken
                // on the ground, then its right; the middle stands until it is empty. `stages`:
                // the stages of _resourceStage a part is drawn at, from (and up to, not with).
                const tex = gold ? 'worldOre' : 'nodeStone', model = TRS(res.x, -sink(h) * 0.3, res.z, w, h, d, rot), v = i % 4;
                add('outcrop', [v, 'left', gold], tex, model).stages = [0, 1];
                add('outcrop', [v, 'middle', gold], tex, model);
                add('outcrop', [v, 'right', gold], tex, model).stages = [0, 2];
                // The rubble: small broken stones where the third stood, a few of them lying
                // out from it. Placed across the outcrop as it stands, but each its own size.
                const q = k => ((i * 71 + k * 43) % 100) / 100;
                [['left', -1, 1], ['right', 1, 2]].forEach(([, side, from], sIdx) => {
                    for (let k = 0; k < EngineRenderer.RUBBLE; k++) {
                        const n = sIdx * 10 + k, lx = side * (0.5 + q(n) * 0.5), lz = (q(n + 5) - 0.5) * 1.1, sz = (0.2 + q(n + 30) * 0.18) * (gold ? 0.88 : 1) * (k ? 1 : 1.5);
                        const x = model[0] * lx + model[8] * lz + model[12], z = model[2] * lx + model[10] * lz + model[14];
                        // The crag's cut underside, at -0.42 of its height, a little in the ground.
                        add('crag', [(v + k) % 4], tex, TRS(x, sz * 0.62 * 0.36, z, sz, sz * 0.62, sz * 0.9, rot + n * 2.3)).stages = [from, Infinity];
                    }
                });
            } else { // food
                if (this._bushPhotos) this._berryShrub(res, i, rot, e, add, TRS);
                else this._berryBush(res, i, rot, sink, add, TRS);
            }
            this._resEntries.set(res, e);
            return e;
        }

        // A grown tree as it stands: trunk, limbs, crown. In the woods, and in front of the
        // camera that takes its photographs (_photographTrees).
        // posing: with the crown that stands for them.
        _standingTree(kind, v, x, z, s, rot, add, TRS, posing = false) {
            const as = (...args) => posing ? [...args, false, true] : args;
            const m3 = M(), look = EngineRenderer.TREE_LOOK[kind];
            if (look.style) {
                const style=look.style;
                const model=TRS(x,0,z,s,s,s,rot);
                add('seasonalTree',as(style,v,'bark'),style==='palm'?'palmBark':'worldBark',model);
                if(look.foliage){
                    const leaves=add('seasonalTree',as(style,v,'foliage'),look.needles?'worldNeedles':posing&&style==='olive'?'worldBoughs':'worldFoliage',model);
                    if(Array.isArray(look.foliage))leaves.tint=look.foliage;
                }
                if(look.snow){
                    add('seasonalTree',as(style,v,'snow'),'white',model).tint=[.87,.92,.96];
                }
            } else if (posing) {
                const model = TRS(x, 0, z, s, s, s, rot);
                add('seasonalTree', ['oak', v, 'bark', false, true], 'worldBark', model);
                add('seasonalTree', ['oak', v, 'foliage', false, true], 'worldBoughs', model).tint = look.leaves;
            } else {
                add('cylinder', [0.24, 0.4, 2.4, 7], 'worldBark', TRS(x, 1.2 * s, z, s, s, s, rot));
                // Its foot flares into the ground (b1349).
                add('cylinder', [0.4, 0.62, 0.5, 8], 'worldBark', TRS(x, 0.25 * s, z, s, s, s, rot));
                // The crown is a few masses (EngineMesh.oakMasses, b1349); a limb runs from the
                // trunk into each, starting on the trunk's axis and ending inside its mass. One
                // cylinder for every limb, stretched to its length by its matrix.
                const crown=TRS(x,3.6*s,z,2.15*s,1.38*s,1.88*s,rot), foot=[x,2.1*s,z];
                for(const [mx,my,mz] of EngineMesh.oakMasses(v)) {
                    const to=[0,1,2].map(r=>crown[r]*mx*.7+crown[4+r]*my*.7+crown[8+r]*mz*.7+crown[12+r]);
                    const d=to.map((v,k)=>v-foot[k]), len=Math.hypot(...d), up=d.map(v=>v/len);
                    const right=m3.normalize(m3.cross(Math.abs(up[1])>.99?[1,0,0]:[0,1,0],up)), fwd=m3.cross(right,up);
                    add('cylinder',[.06,.16,1,6],'worldBark',[...right.map(v=>v*s),0,...up.map(v=>v*len),0,...fwd.map(v=>v*s),0,...foot.map((v,k)=>v+d[k]/2),1]);
                }
                add('leafCrown',[v],'worldFoliage',crown);
            }
        }

        // The photographs of this land's trees, taken when its first wood is drawn. False
        // where there are none; then the trees themselves are drawn, as before.
        _photographTrees() {
            const P = this._photos;
            if (!P) return false;
            const land = EngineRenderer.TREES[this._theme] ? this._theme : 'summer';
            if (P.sheet && P.sheet.key === land && P.sheet.tex === this.tex) return true;
            const m3 = M(), TRS = (x, y, z, sx, sy, sz, ry) => m3.multiply(m3.multiply(m3.translation(x, y, z), m3.rotationY(ry || 0)), m3.scaling(sx, sy, sz));
            const parts = (kind, v) => {
                // The crown alone: a trunk is a few hundred triangles and always drawn itself (b1518);
                // in a photograph it tore where a limb hid the limb behind it.
                const out = [];
                this._standingTree(kind, v, 0, 0, 1, 0, (k, args, tex, model) => {
                    if (tex === 'worldBark') return {};
                    const en = { mesh: EngineMesh[k](...args), tex: this.tex[tex], model, leaf: tex === 'worldFoliage' || tex === 'worldNeedles' || tex === 'worldBoughs' };
                    out.push(en);
                    return en;
                }, TRS, true);
                return out;
            };
            if (!P.take(land, EngineRenderer.TREES[land].filter(k => !EngineRenderer.TREE_LOOK[k].plain), parts)) { this._photos = null; return false; }
            // The bushes' (build 1572), a third the size: a bush is a third of a tree.
            const B = this._bushPhotos, look = EngineRenderer.BUSH_LOOK[land];
            if (B && !B.take(land, EngineRenderer.BUSHES, (kind, v) => this._bushParts(kind, v, look).map(p => ({ mesh: EngineMesh[p.kind](...p.args), tex: this.tex[p.texName], tint: p.tint.map(t => t * EngineRenderer.BUSH_PHOTO_LIGHT[kind]), model: m3.identity(), leaf: p.texName !== 'white' })), EngineRenderer.BUSH_TILE)) { this._photos = null; return false; }
            P.sheet.tex = this.tex;
            return true;
        }

        // A berry bush (b1335): four clumps of glossy leaves, a big one in the middle, with
        // clusters of three red berries on their sides, and snow on them in winter. It was
        // one squashed sphere, its fruit painted on in dull dots (asp67: "the washed out
        // texture we currently use and the blob appearance could use an overhaul"; his
        // thumbnail's bushes are the look). By the node's index only: the same bush each time.
        _berryBush(res, i, rot, sink, add, TRS) {
            // S: its size, 0.7 of what it was first drawn at (asp67), berries and all.
            const S = EngineRenderer.BERRY_BUSH_SIZE, q = k => ((i * 61 + k * 37) % 100) / 100, winter = this._theme === 'winter', sk = sink(1.4) * 0.5 * S;
            add('disc', [1.7, 14], 'shadow', TRS(res.x, 0.05, res.z, S, 1, S), true);
            const clumps = [[0, 0, 0.98 * S, 0.76 * S]];   // [dx, dz, radius, height]
            for (let k = 0; k < 3; k++) {
                const a = rot + k * 2.094 + (q(k) - 0.5) * 0.8, d = (0.62 + q(k + 3) * 0.18) * S, r = (0.64 + q(k + 6) * 0.16) * S;
                clumps.push([Math.sin(a) * d, Math.cos(a) * d, r, r * 0.8]);
            }
            const lift = ([, , r, h]) => h * 0.78 - sk;   // a clump's centre: a fifth of it in the ground
            for (const [index,cl] of clumps.entries()) {
                const [dx, dz, r, h] = cl, y = lift(cl);
                add('berryClump', [(i+index)%4], 'berries', TRS(res.x + dx, y, res.z + dz, r, h, r, rot));
                if (winter) {
                    add('sphere', [1, 9, 5], 'white', TRS(res.x + dx, y + h * 0.74, res.z + dz, r * 0.7, h * 0.34, r * 0.7, rot)).tint = [.87, .92, .96];
                }
            }
            // The berries: eight clusters of three, half in the leaves, below the snow in winter.
            for (let c = 0; c < EngineRenderer.BERRY_CLUSTERS; c++) {
                const cl = clumps[c % clumps.length], [dx, dz, r, h] = cl, y = lift(cl);
                // Place fruit on the exposed side of each lobe, away from the core.
                const az = cl===clumps[0] ? rot+c*.8 : Math.atan2(dx,dz)+(c<4?-.5:.5);
                const el = (winter ? .15 : cl===clumps[0] ? .86 : .43) + q(c+12)*.28;
                const ce = Math.cos(el), se = Math.sin(el), sa = Math.sin(az), ca = Math.cos(az);
                const px = res.x + dx + ce * sa * r*.94, py = y + se * h*.94, pz = res.z + dz + ce * ca * r*.94;
                for (let b = 0; b < 3; b++) {
                    const ang = c * 1.3 + b * 2.094, o = (b ? 0.15 : 0.03) * S, ou = Math.cos(ang) * o, ov = Math.sin(ang) * o;
                    const br = (0.108 + q(c * 3 + b + 20) * 0.034) * S;
                    // Along the clump's surface: sideways (ca, 0, -sa) and up it (-se sa, ce, -se ca).
                    // Picked a cluster at a time as the bush is used up (b1344): the last first.
                    add('sphere', [1, 5, 3], 'berry', TRS(px + ca * ou - se * sa * ov, py + ce * ov, pz - sa * ou - se * ca * ov, br, br, br, az)).stages = [0, EngineRenderer.BERRY_CLUSTERS - c];
                }
            }
        }

        // Bushes (build 1572), added to a node's or a prop's entries: each as it stands near the
        // camera (EngineMesh.bush), and in e.bushes where its photograph is laid from afar, as the
        // trees are. list: [{ kind, v, x, z, size, rot }].
        _bushes(list, e = { opaque: [], blended: [] }) {
            const m3 = M(), look = EngineRenderer.BUSH_LOOK[this._theme] || EngineRenderer.BUSH_LOOK.summer;
            for (const b of list) {
                b.v = EngineTreePhotos.VARIANTS[b.v & 1];
                (e.bushes || (e.bushes = [])).push(b);
                const model = m3.multiply(m3.multiply(m3.translation(b.x, 0, b.z), m3.rotationY(b.rot)), m3.scaling(b.size, b.size, b.size));
                e.opaque.push(...this._bushParts(b.kind, b.v, look).map(p => Object.assign(p, { buf: this._buf(p.kind, p.args), tex: this.tex[p.texName], model, standing: true })));
            }
            return e;
        }
        _bushParts(kind, v, look) {
            const parts = [{ kind: 'bush', args: [kind, v, 'leaves'], texName: 'worldBoughs', tint: look[kind] }];
            if (look.snow) parts.push({ kind: 'bush', args: [kind, v, 'snow'], texName: 'white', tint: EngineRenderer.TREE_SNOW });
            return parts;
        }

        // A berry bush as it has been photographed, and its berries, which are always there
        // themselves: a cluster goes when it is picked. Eight clusters of five on the outside of
        // its heaps of leaves; from afar (the trunks' TRUNK_NEAR) a cluster is one berry.
        _berryShrub(res, i, rot, e, add, TRS) {
            const q = k => ((i * 61 + k * 37) % 100) / 100, size = EngineRenderer.BERRY_SHRUB_SIZE * (0.92 + q(1) * 0.18), v = EngineTreePhotos.VARIANTS[i & 1], B = EngineRenderer.BERRY_SIZE;
            add('disc', [1.7, 14], 'shadow', TRS(res.x, 0.05, res.z, 0.7, 1, 0.7), true);
            this._bushes([{ kind: 'berry', v: i, x: res.x, z: res.z, size, rot }], e);
            const c = Math.cos(rot), s = Math.sin(rot), turn = ([x, y, z]) => [c * x + s * z, y, c * z - s * x];
            EngineMesh.berrySites(v, this._theme === 'winter', EngineRenderer.BERRY_CLUSTERS).forEach((site, k) => {
                const at = turn(site.at).map((p, n) => p * size + [res.x, 0, res.z][n]), d = turn(site.dir), flat = Math.hypot(d[0], d[2]) || 1;
                const side = [d[2] / flat, 0, -d[0] / flat], up = [-d[1] * d[0] / flat, flat, -d[1] * d[2] / flat];
                // Picked a cluster at a time as the bush is used up (b1344): the last first.
                const stages = [0, EngineRenderer.BERRY_CLUSTERS - k];
                for (let b = 0; b < 5; b++) {
                    const a = k * 1.3 + b * 1.571, o = (b ? 0.115 : 0.02) * B, r = (0.076 + q(k * 3 + b + 20) * 0.022) * B, x = Math.cos(a) * o, y = Math.sin(a) * o;
                    const en = add('sphere', [1, 8, 6], 'berry', TRS(...at.map((p, n) => p + side[n] * x + up[n] * y), r, r, r, rot + k));
                    en.stages = stages;
                    en.noCast = b > 0;
                    en.far = b ? null : { kind: 'sphere', args: [1, 4, 2], model: TRS(...at, 0.21 * B, 0.19 * B, 0.21 * B, rot + k) };
                }
            });
        }

        // Young trees (b1330, look step 3): a tree is drawn with up to three smaller ones of
        // its kind around it, so trees that stand near one another read as a wood and not as
        // a park. They are the tree's: one wood node, one place to fell it, one amount; they
        // are shown when it is shown and go when it is felled. Where it has a neighbour within
        // YOUNG_REACH, the first of them grows on the side towards it, a little under halfway,
        // and closes the gap; a tree on its own mostly stays alone. None stands on another
        // node, close to another trunk or off the map. By where the trees stand and their
        // numbers only, like everything else about a tree: the same map, the same woods.
        _youngTrees(rs) {
            const G = 16, grid = new Map(), cell = (x, z) => Math.floor(x / G) + ',' + Math.floor(z / G);
            const put = (map, x, z, v) => { const k = cell(x, z); if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
            const around = (map, x, z, R, f) => {
                for (let gx = Math.floor((x - R) / G); gx <= Math.floor((x + R) / G); gx++)
                    for (let gz = Math.floor((z - R) / G); gz <= Math.floor((z + R) / G); gz++) for (const v of map.get(gx + ',' + gz) || []) f(v);
            };
            rs.forEach((r, i) => put(grid, r.x, r.z, i));
            const placed = new Map(), out = new Map(), REACH = EngineRenderer.YOUNG_REACH;
            const half = (typeof WarIsland !== 'undefined' && WarIsland.MAP_SIZE ? WarIsland.MAP_SIZE : 800) / 2;
            rs.forEach((res, i) => {
                if (res.type !== 'wood') return;
                let n = 0, near = null, nd = Infinity;
                around(grid, res.x, res.z, REACH, j => {
                    const o = rs[j]; if (j === i || o.type !== 'wood') return;
                    const d = Math.hypot(o.x - res.x, o.z - res.z);
                    if (d < REACH) { n++; if (d < nd) { nd = d; near = o; } }
                });
                const lot = (i * 41 + 17) % 100;
                const count = n === 0 ? (lot < 35 ? 1 : 0) : n === 1 ? (lot < 30 ? 2 : 1) : n === 2 ? 2 : (lot < 50 ? 3 : 2);
                const s = 0.85 + ((i * 37) % 100) / 200, rot = (i * 2.399) % 6.283, list = [];
                // How far out: so far that the two crowns overlap by a fifth (b1331). It was a
                // distance in units for every kind, so a young tree stood in an olive's crown, on
                // its trunk, and out beside a cypress as a tree of its own (asp67: "some are too
                // close to each other, some are way too far apart, which should turn into
                // confusion when they vanish together").
                const look = EngineRenderer.TREE_LOOK[this._treeSpecies(res, i)], crown = look.crown * s;
                for (let k = 0; k < count; k++) {
                    const size = (0.5 + ((i * 19 + k * 11) % 10) * 0.025) * s, young = (look.style ? look.crown : EngineRenderer.YOUNG_OAK_CROWN) * size;
                    const d = Math.max(1.2, EngineRenderer.YOUNG_OVERLAP * (crown + young) * (0.96 + ((i * 13 + k * 7) % 10) * 0.01));
                    const first = k === 0 && near ? Math.atan2(near.x - res.x, near.z - res.z) : rot + 1.3 + k * 2.2;
                    // Where it would stand nearer another tree than its own, or in a crown not its
                    // own, it is tried a little further round, and left out if it fits there neither.
                    for (const turn of [0, 0.9, -0.9]) {
                        const a = first + turn + (((i * 11 + k * 3) % 10) - 4.5) * 0.04;
                        const x = res.x + Math.sin(a) * d, z = res.z + Math.cos(a) * d;
                        if (Math.abs(x) > half - 2 || Math.abs(z) > half - 2) continue;
                        let clear = true;
                        around(grid, x, z, d + 6, j => {
                            if (j === i || !clear) return;
                            const o = rs[j], od = Math.hypot(o.x - x, o.z - z);
                            if (o.type === 'wood' ? od < Math.max(d + 1.5, EngineRenderer.YOUNG_OVERLAP * (crown + young)) : od < 3) clear = false;
                        });
                        if (clear) around(placed, x, z, 8, q => { if (Math.hypot(q.x - x, q.z - z) < 0.7 * (q.crown + young)) clear = false; });
                        if (!clear) continue;
                        const y = { x, z, k, size, crown: young, rot: (rot + 2.1 * (k + 1)) % 6.283 };
                        put(placed, x, z, y); list.push(y);
                        break;
                    }
                }
                if (list.length) out.set(i, list);
            });
            return out;
        }

        // A young tree's parts: its tree's kind, tint and snow, smaller, with a soft shadow of
        // its own. The oak's is built lighter (a coarse crown, no forks): there are more of them.
        _youngTreeEntries(res, i, y) {
            const m3 = M(), look = EngineRenderer.TREE_LOOK[this._treeSpecies(res, i)], cs = y.size, v = (i + y.k + 1) % 4;
            const TRS = (px, py, pz, sx, sy, sz, ry) => m3.multiply(m3.multiply(m3.translation(px, py, pz), m3.rotationY(ry || 0)), m3.scaling(sx, sy, sz));
            const e = { opaque: [], blended: [] };
            const add = (kind, args, tex, model, blend, tint) => {
                const en = { buf: this._buf(kind, args), tex: this.tex[tex], model, kind, args, texName: tex };
                if (tint) en.tint = tint;
                (blend ? e.blended : e.opaque).push(en);
                return en;
            };
            add('disc', [2.2, 14], 'shadow', TRS(y.x, 0.05, y.z, cs * look.shade, 1, cs * look.shade), true);
            if (this._photos) this._standingTree(this._treeSpecies(res, i), EngineTreePhotos.VARIANTS[v & 1], y.x, y.z, cs, y.rot, (k, args, tex, model) => add(k, args, tex, model), TRS, true);
            else if (look.style) {
                const model = TRS(y.x, 0, y.z, cs, cs, cs, y.rot);
                add('seasonalTree', [look.style, v, 'bark', true], look.style === 'palm' ? 'palmBark' : 'worldBark', model);
                if (look.foliage) add('seasonalTree', [look.style, v, 'foliage', true], look.needles ? 'worldNeedles' : 'worldFoliage', model, false, Array.isArray(look.foliage) ? look.foliage : null);
                if (look.snow) add('seasonalTree', [look.style, v, 'snow', true], 'white', model, false, [.87, .92, .96]);
            } else {
                add('cylinder', [0.13, 0.36, 2.0, 6], 'worldBark', TRS(y.x, 1.0 * cs, y.z, cs, cs, cs, y.rot));
                add('leafCrown', [v, 'oakling'], 'worldFoliage', TRS(y.x, 2.75 * cs, y.z, 2.0 * cs, 1.35 * cs, 1.8 * cs, y.rot));
            }
            // Cut down too (b1362, asp67: "so no treeling just vanishes"): from YOUNG_FELLED on,
            // when its tree's log is half gone, a stump of its own size stands in its place.
            const kind = this._treeSpecies(res, i), [radius, , stems] = EngineRenderer.FELLED[kind] || EngineRenderer.FELLED.oak;
            for (const en of e.opaque.concat(e.blended)) { en.stages = [0, EngineRenderer.YOUNG_FELLED]; en.standing = !look.plain && en.texName !== 'shadow' && en.texName !== 'worldBark'; }
            if (!look.plain) e.photo = { kind, v, x: y.x, z: y.z, size: cs, rot: y.rot, until: EngineRenderer.YOUNG_FELLED };
            for (const en of this._stump(y.x, y.z, (stems ? radius * 1.6 : look.style ? radius * 1.12 : 0.36) * cs, 0.36 * cs, look.style === 'palm' ? 'palmBark' : 'worldBark', y.rot, add))
                en.stages = [EngineRenderer.YOUNG_FELLED, Infinity];
            return e;
        }

        // Which kind of tree a wood node is drawn as: one of its land's three
        // (EngineRenderer.TREES). Trees of a kind stand together: a slow field over the map
        // (standField) picks the kind, so a forest has stands of oak and groves of olive
        // instead of a salt-and-pepper mix, and one tree in seven strays into its
        // neighbours'. A fifth of a winter wood is bare, scattered as it always was.
        // By where the node stands and its number in the list only: the same map draws
        // the same trees every time, and no rule knows about it.
        // The desert's go by its savanna (savanna.js): acacias in the large areas of straw,
        // a thorn tree now and then between them, and palms and thorns on the sand, where a
        // lone acacia is the one that strays.
        _treeSpecies(res, i) {
            const land = EngineRenderer.TREES[this._theme] ? this._theme : 'summer';
            const [first, second, third] = EngineRenderer.TREES[land];
            if (land === 'winter' && ((i * 37 + 11) % 10) < 2) return third;
            const field = EngineRenderer.standField(res.x, res.z), strays = ((i * 53 + 7) % 7) === 0;
            if (land === 'desert' && this._savanna) {
                if (this._savanna(res.x, res.z, true) > .4) return strays ? third : first;
                return strays ? first : field < .54 ? second : third;
            }
            // (In winter the third kind is the bare tree above, and the pine keeps the larger share.)
            const pick = field < (land === 'winter' ? 0.6 : 0.5) ? first : (field < 0.74 || land === 'winter') ? second : third;
            return strays ? (pick === first ? second : first) : pick;
        }

        // A tree can reach only nearby nodes. Reuse the renderer's spatial
        // index, excluding decorative saplings. Hidden and exhausted nodes still
        // count, just as in the original full scan. This is purely visual.
        _fallNeighbours(res,reach) {
            const rs=this.terrain?.resources || [], chunks=this._resChunks;
            const inside=o=>o!==res && Math.abs(o.x-res.x)<reach && Math.abs(o.z-res.z)<reach;
            if (!chunks || chunks.rs!==rs || chunks.n!==rs.length || chunks.gen!==this._resEntries)
                return rs.filter(inside);
            const cell=x=>Math.floor(x/EngineRenderer.RES_CHUNK), near=[];
            for(let x=cell(res.x-reach);x<=cell(res.x+reach);x++)
                for(let z=cell(res.z-reach);z<=cell(res.z+reach);z++){
                    const block=chunks.byKey.get(x+','+z);
                    if(block) for(const m of block.members)
                        if(!m.young && inside(rs[m.i])) near.push(rs[m.i]);
                }
            return near;
        }

        // A felled tree (b1362): a stump where it stood and its trunk lying beside it, the crown
        // gone, a broken limb on it, from stage 1 (_resourceStage); from stage 2 half the log.
        // Made of the fallen logs' parts (_groundScatter), as thick as this kind's own trunk and
        // about as long (FELLED); a thorn leaves its three stems. In the batches a tree already
        // has (bark, and in winter the snow of its crown): a new colour would be one more draw
        // for every chunk of a forest, felled trees in it or not. So the pale cut faces (_cutFace)
        // are bark too, which the shader paints as end grain.
        // It falls where it lies clearest of the other sites near it, by the node's index
        // among equals, so a wood's logs do not all point one way nor through a neighbour.
        _felledTree(res, i, kind, s, add) {
            const m3 = M(), [radius, length, stems] = EngineRenderer.FELLED[kind] || EngineRenderer.FELLED.oak;
            const r = radius * s, L = length * s, gap = 0.45 * s, tex = kind === 'palm' ? 'palmBark' : 'worldBark';
            // Laid over (rz) and turned (ry), as the fallen logs are.
            const TR = (x, y, z, sx, sy, sz, ry, rz) => {
                let m = m3.translation(x, y, z);
                if (ry) m = m3.multiply(m, m3.rotationY(ry));
                if (rz) m = m3.multiply(m, m3.rotationZ(rz));
                return m3.multiply(m, m3.scaling(sx, sy, sz));
            };
            const near = this._fallNeighbours(res,L+4);
            const clearance = a => {
                const dx = Math.cos(a), dz = Math.sin(a);
                let worst = Infinity;
                for (const o of near) {
                    const t = Math.max(0, Math.min(L + gap, (o.x - res.x) * dx + (o.z - res.z) * dz));
                    worst = Math.min(worst, Math.hypot(o.x - res.x - dx * t, o.z - res.z - dz * t) - (o.type === 'wood' ? 0.6 : 2.2));
                }
                return worst;
            };
            let fall = (i * 2.399 + 1.1) % 6.283, best = clearance(fall);
            for (let k = 1; k < 6 && best < 3; k++) { const a = fall + k * Math.PI / 3, c = clearance(a); if (c > best + 1e-6) { best = c; fall = a; } }
            const dx = Math.cos(fall), dz = Math.sin(fall), turn = Math.atan2(dz, -dx);   // the cylinder's thick end to the stump
            const snow = this._theme === 'winter', parts = [];
            // A cut face across the log, at a distance from the stump, facing it (-1) or away (1).
            const face = (along, off, y, rr, toward) => parts.push(this._cutFace(add, tex,
                TR(res.x + dx * along + off * dz, y, res.z + dz * along - off * dx, rr * 0.94, 1, rr * 0.94, turn, toward * Math.PI / 2)));
            // A log from the stump out, of a length, its thick end to the stump; both ends cut.
            const log = (len, off = 0, rr = r) => {
                const cx = res.x + dx * (gap + len / 2) + off * dz, cz = res.z + dz * (gap + len / 2) - off * dx;
                parts.push(add('cylinder', [0.86, 1, 1, 7], tex, TR(cx, rr * 0.92, cz, rr, len, rr, turn, Math.PI / 2)));
                face(gap - 0.012, off, rr * 0.92, rr, -1);
                face(gap + len + 0.012, off, rr * 0.92, rr * 0.86, 1);
                if (snow) { const en = add('box', [1, 1, 1], 'white', TR(cx, rr * 1.86, cz, len * 0.82, 0.07, rr * 1.1, turn)); en.tint = EngineRenderer.TREE_SNOW; parts.push(en); }
            };
            const at = (from, to, fn) => { const n = parts.length; fn(); for (const en of parts.slice(n)) en.stages = [from, to]; };
            if (stems) {
                // A thorn: three thin stems, side by side, a little apart.
                at(1, 2, () => { for (let k = 0; k < stems; k++) log(L * (1 - k * 0.12), (k - 1) * r * 3, r); });
                at(2, Infinity, () => { for (let k = 0; k < stems; k++) log(L * (1 - k * 0.12) / 2, (k - 1) * r * 3, r); });
            } else {
                at(1, 2, () => {
                    log(L);
                    // A broken limb on it, sticking up, as on the fallen logs.
                    parts.push(add('cylinder', [0.6, 1, 1, 5], tex, TR(res.x + dx * (gap + L * 0.62), r * 1.5, res.z + dz * (gap + L * 0.62), 0.07 * s, 0.75 * s, 0.07 * s, turn + 1.2, 0.85)));
                });
                at(2, Infinity, () => log(L / 2));
            }
            at(1, Infinity, () => parts.push(...this._stump(res.x, res.z, stems ? radius * 1.6 * s : r * 1.12, 0.42 * s, tex, (i * 1.7) % 6.283, add)));
        }

        // A stump: a short foot of trunk, a little wider at the ground, its cut face on top.
        // Returns its parts.
        _stump(x, z, r, h, tex, ry, add) {
            const m3 = M(), at = (py, sx, sy) => m3.multiply(m3.multiply(m3.translation(x, py, z), m3.rotationY(ry)), m3.scaling(sx, sy, sx));
            return [add('cylinder', [0.9, 1.12, 1, 7], tex, at(h / 2, r, h)), this._cutFace(add, tex, at(h + 0.012, r * 0.86, 1))];
        }

        // A cut face (b1363): a disc of the bark's own texture, its V moved below -1, which the
        // shader takes for end grain in the bark of a forest's chunks (material 6.25): pale wood,
        // growth rings, a rim of bark. In the bark's batch, so no draw more: a face in a plain
        // colour of its own was one draw more for every chunk of a forest (b1363, measured).
        _cutFace(add, tex, model) {
            const en = add('disc', [1, 9], tex, model);
            en.grain = true;
            return en;
        }

        // Resource nodes are drawn in CHUNKS (b1082): every node in a 64-unit square merged
        // into one mesh per material. A tree was five draw calls (shadow, trunk, two
        // branches, crown), so a late game with most of the large map explored and the
        // whole map in view drew some 8,000 of them for the forests alone.
        // A node that is depleted or still under fog is not rebuilt out: its vertices are
        // collapsed to a point in place (and restored when it shows again), so a woodcutter
        // felling a tree costs one small buffer write.
        static get RES_CHUNK() { return 64; }
        static get TRUNK_NEAR() { return 12; }     // pixels to a unit from which a trunk is drawn in full
        static get RUN_GAP() { return 1500; }      // indices: five hundred triangles (_groupRuns)

        _resourceChunks() {
            const rs = this.terrain.resources;
            const cur = this._resChunks;
            if (cur && cur.rs === rs && cur.n === rs.length && cur.gen === this._resEntries) return cur;
            if (cur) this._freeResourceChunks();
            const CH = EngineRenderer.RES_CHUNK, byKey = new Map(), list = [];
            const young = this._youngTrees(rs), pages = { list: [], open: new Map() };
            for (let i = 0; i < rs.length; i++) {
                const res = rs[i];
                // An emptied node is kept (build 1311). It was left out, since it never returns;
                // but in the model's view a seat that last saw it full still believes in it,
                // and its ghost must be there after the chunks are built again as well. A match
                // that has run from its start holds every felled tree in its chunks anyway.
                const cx = Math.floor(res.x / CH), cz = Math.floor(res.z / CH), key = cx + ',' + cz;
                let c = byKey.get(key);
                if (!c) { c = { x: (cx + 0.5) * CH, z: (cz + 0.5) * CH, members: [], groups: null, shown: 0, pages }; byKey.set(key, c); list.push(c); }
                const mb = { i, x: res.x, z: res.z, shown: false, stage: 0, ranges: [] };
                c.members.push(mb);
                // Its young trees right after it: they are shown when it is (see _pushResourceChunks).
                for (const y of young.get(i) || []) { c.members.push({ i, x: y.x, z: y.z, shown: false, stage: 0, ranges: [], of: mb, young: y }); c.young = true; }
            }
            this._resChunks = { rs, n: rs.length, gen: this._resEntries, list, byKey, pages };
            return this._resChunks;
        }

        _freeResourceChunks() {
            this._freePages(this._resChunks.pages);
            this._resChunks = null;
        }

        // The pages the chunks' batches lie in (GLCore.toPage), with their ghosts' second corners.
        _freePages(pages) {
            for (const p of pages ? pages.list : []) {
                if (p.twin) GLCore.deleteMeshBuffers(this.gl, p.twin);
                GLCore.deleteMeshBuffers(this.gl, p.buf);
            }
        }

        // What is there of a chunk's batch, as runs of its page's index buffer: a part that is
        // felled, picked, hidden or not there yet is collapsed to a point, but the card went
        // through all its corners every frame (build 1521: a quarter of a wood was logs and
        // stumps of trees nobody had cut). A short gap is drawn through: a draw costs more.
        _groupRuns(g, ghost = false) {
            const kept = ghost ? 'ghostRuns' : 'runs';
            if (g[kept]) return g[kept];
            const runs = [], GAP = EngineRenderer.RUN_GAP, end = g.first + g.ni;
            for (const r of g.parts) {
                if (!(ghost ? r.asGhost : r.solid)) continue;
                const from = g.first + r.index, to = from + r.indices, last = runs.length - 1;
                if (last > 0 && from - runs[last - 1] - runs[last] <= GAP) runs[last] = to - runs[last - 1];
                else runs.push(from, r.indices);
            }
            // To the batch's own ends where only a little is missing, so that it joins its neighbours'.
            if (runs.length) {
                if (runs[0] - g.first <= GAP) { runs[1] += runs[0] - g.first; runs[0] = g.first; }
                const last = runs.length - 1;
                if (end - runs[last - 1] - runs[last] <= GAP) runs[last] = end - runs[last - 1];
            }
            return g[kept] = runs;
        }

        // Batches of one page that go to the same list are one entry of it (_pushPages).
        _drawGroup(out, g, list, ghost = false) {
            const runs = this._groupRuns(g, ghost);
            if (!runs.length) return;
            const key = ghost ? g.page.ghost || (g.page.ghost = {}) : g.page;
            let o = out.get(key);
            if (!o) out.set(key, o = { entry: ghost ? g.ghost : g.entry, list, runs: [] });
            for (let k = 0; k < runs.length; k += 2) o.runs.push([runs[k], runs[k + 1]]);
        }

        _pushPages(out) {
            for (const { entry, list, runs } of out.values()) {
                const all = [];
                for (const [first, count] of runs.sort((a, b) => a[0] - b[0])) {
                    const last = all.length - 1;
                    if (last > 0 && all[last - 1] + all[last] === first) all[last] += count; else all.push(first, count);
                }
                list.push(Object.assign({}, entry, { runs: all }));
            }
        }

        // Built the first time the chunk has something to show, so the forests under fog
        // cost nothing until they are found.
        // near: only the standing trees themselves, wanted when the camera is close; without it
        // and with photographs, everything else.
        _buildResourceChunk(c, near = false) {
            const split = !!this._photos;
            const rs = this.terrain.resources, gl = this.gl;
            const src = this._resSrc || (this._resSrc = new Map());
            // flat: every corner reads one texel of the tint strip (see _propTintSlot).
            // grain: a cut face, its V moved below -1 (_cutFace).
            const mesh = (kind, args, flat, grain) => {
                const k = kind + ':' + args.join(',');
                if (!src.has(k)) src.set(k, EngineMesh[kind](...args));
                if (grain) {
                    const kg = k + '@grain';
                    if (!src.has(kg)) { const m = src.get(k); src.set(kg, { positions: m.positions, normals: m.normals, uvs: m.uvs.map((v, j) => j % 2 ? v - 3 : v), indices: m.indices }); }
                    return src.get(kg);
                }
                if (flat == null) return src.get(k);
                const kf = k + '@' + flat;
                if (!src.has(kf)) {
                    const m = src.get(k), uvs = new Float32Array(m.uvs.length);
                    for (let i = 0; i < uvs.length; i += 2) { uvs[i] = flat; uvs[i + 1] = 0.5; }
                    src.set(kf, { positions: m.positions, normals: m.normals, uvs, indices: m.indices });
                }
                return src.get(kf);
            };
            const open = new Map(), groups = [];
            // Every solid part goes into its material's batch for the picture and, a second
            // time, into the chunk's caster for the shadow map (overhaul step A4): the shadow
            // pass drew every material's batch of every chunk, five or so a chunk, and a
            // shadow has no material. A felled or fogged node is collapsed in both, since both
            // are in its ranges.
            const place = (key, make, mb, m, model, stages) => {
                const nv = m.positions.length / 3, ni = m.indices.length;
                // What is there only once the node is partly used up lies by itself: a wood nobody
                // has cut in then sends none of it.
                if (stages && stages[0] > 0) key += '|later';
                let g = open.get(key);
                if (!g || g.nv + nv > 65535) {   // a WebGL 1 index range per batch
                    g = Object.assign(make(), { key, items: [], nv: 0, ni: 0, parts: [] });
                    open.set(key, g); groups.push(g);
                }
                const part = { g, start: g.nv, count: nv, index: g.ni, indices: ni, solid: !(stages && stages[0] > 0) };
                if (stages) { part.from = stages[0]; part.to = stages[1]; }
                mb.ranges.push(part); g.parts.push(part);
                g.items.push({ mesh: m, m: model });
                g.nv += nv; g.ni += ni;
            };
            for (const mb of c.members) {
                const had = near ? mb.ranges.length : 0;
                const e = mb.entries || (mb.of ? this._youngTreeEntries(rs[mb.i], mb.i, mb.young)   // a prop brings its own
                    : this._resourceEntries(rs[mb.i], mb.i));
                for (const [en, blend] of [...e.opaque.map(x => [x, false]), ...e.blended.map(x => [x, true])]) {
                    if (split && !!en.standing !== near) continue;
                    const m = mesh(en.kind, en.args, en.flat, en.grain);
                    // The wood of a standing tree is there twice (b1521), as it is and lighter
                    // for the far view (TRUNK_NEAR). Its shadow is the light one's.
                    const wood = split && en.kind === 'seasonalTree' && en.args[2] === 'bark';
                    const light = wood ? mesh(en.kind, [...en.args.slice(0, 3), !!en.args[3], !!en.args[4], true]) : m;
                    // So are a bush's berries (build 1572); far: null is a part not drawn from afar.
                    const two = wood ? [[m, 'near'], [light, 'far']] : en.far === undefined ? [[m, '']] : [[m, 'near'], ...(en.far ? [[mesh(en.far.kind, en.far.args), 'far', en.far.model]] : [])];
                    for (const [form, trunk, model] of two)
                        place(en.texName + '|' + (en.tint ? en.tint.join(',') : '') + '|' + blend + trunk,
                            () => ({ tex: en.flat != null ? this._propTintTexture() : en.tex, tint: en.tint || null, blend, trunk }), mb, form, model || en.model, en.stages);
                    // (A part may say it casts nothing: a petal, a pebble.)
                    if (!blend && !en.noCast) place('caster', () => ({ caster: true }), mb, en.far ? mesh(en.far.kind, en.far.args) : light, en.far ? en.far.model : en.model, en.stages);
                }
                if (split && !near && e.photo) mb.photo = e.photo;
                if (split && !near && e.bushes) mb.bushes = e.bushes, c.pictured = true;
                if (near) mb.nearFrom = had;
            }
            const one = this._identity || (this._identity = M().identity());
            // Built at stage 0: a part that comes only later (rubble) is collapsed from the start.
            const later = new Map();
            for (const mb of c.members) for (const r of near ? mb.ranges.slice(mb.nearFrom) : mb.ranges) if (r.from > 0) (later.get(r.g) || later.set(r.g, []).get(r.g)).push(r);
            for (const g of groups) {
                const merged = EngineMesh.mergeMeshes(g.items);
                g.pos = merged.positions.slice();           // the shown copy, to restore from
                for (const r of later.get(g) || []) merged.positions.fill(0, r.start * 3, (r.start + r.count) * 3);
                Object.assign(g, GLCore.toPage(gl, c.pages, g.key, merged, !!g.caster));   // page, base, first
                g.buf = g.page.buf;
                g.entry = g.caster ? { buf: g.buf, model: one }
                    : { buf: g.buf, tex: g.tex, tint: g.tint || undefined, model: one, noShadow: !g.blend };
                // A forest's bark: its cut faces are end grain (_cutFace, b1362).
                if (!g.caster && (g.tex === this.tex.worldBark || g.tex === this.tex.palmBark)) g.entry.material = EngineRenderer.FOREST_BARK;
                g.items = null;
            }
            if (near) {
                // Built whole, among nodes some of which are felled, hidden or ghosts by now.
                c.near = groups;
                if (c.ghosts) this._buildGhostBuffers(c, groups);
                for (const mb of c.members) if (!mb.shown || mb.ghost || mb.stage) {
                    const { shown, ghost, stage } = mb, all = mb.ranges;
                    mb.ranges = all.slice(mb.nearFrom);
                    mb.shown = true; mb.ghost = false;
                    this._showResource(mb, shown, stage, ghost);
                    mb.ranges = all; mb.stage = stage;
                }
                return;
            }
            c.groups = groups;
            c.photosStale = true;
            // Built shown; anything not to be shown is collapsed by the caller's pass.
            for (const mb of c.members) mb.shown = true;
            c.shown = c.members.length;
        }

        // The second set of corners of a chunk's batches (build 1311): what is drawn as a
        // ghost has its corners there and none in the first set. Made when a chunk first has
        // a ghost to show, so a match nobody watches through a seat's eyes never pays for it.
        // A shadow has none: a ghost casts nothing.
        _buildGhostBuffers(c, groups = c.near ? c.groups.concat(c.near) : c.groups) {
            const one = this._identity || (this._identity = M().identity());
            for (const g of groups) {
                if (g.caster) continue;
                g.ghostBuf = g.page.twin || (g.page.twin = GLCore.createTwinBuffers(this.gl, g.buf, g.page.corners));
                g.ghost = { buf: g.ghostBuf, tex: g.tex, tint: g.tint || undefined, model: one, alpha: EngineRenderer.NODE_GHOST };
            }
            c.ghosts = true;
        }

        // stage: how far the node is used up (see _resourceStage); a part is drawn at the
        // stages its range names (all, if it names none). 0 is the node as built.
        // ghost: drawn from the second set of corners (see _buildGhostBuffers), which the
        // chunk must have by then. A set the node was not in and is not going into is not
        // written, so showing or hiding a node costs what it did before there were ghosts.
        _showResource(mb, show, stage = 0, ghost = false) {
            const gl = this.gl;
            const wasSolid = mb.shown && !mb.ghost, wasGhost = mb.shown && !!mb.ghost;
            const solid = show && !ghost, asGhost = show && ghost;
            for (const r of mb.ranges) {
                const g = r.g, n = r.count * 3, at = (g.base + r.start) * 12, on = r.from == null || (stage >= r.from && stage < r.to);
                const data = g.pos.subarray(r.start * 3, r.start * 3 + n);
                if (!this._resZeros || this._resZeros.length < n) this._resZeros = new Float32Array(n * 2);
                const zeros = this._resZeros.subarray(0, n);
                if (r.solid !== (solid && on)) { r.solid = solid && on; g.runs = null; }
                if (!!r.asGhost !== (asGhost && on)) { r.asGhost = asGhost && on; g.ghostRuns = null; }
                if (wasSolid || solid) {
                    gl.bindBuffer(gl.ARRAY_BUFFER, g.buf.position);
                    gl.bufferSubData(gl.ARRAY_BUFFER, at, solid && on ? data : zeros);
                }
                if (g.ghostBuf && (wasGhost || asGhost)) {
                    gl.bindBuffer(gl.ARRAY_BUFFER, g.ghostBuf.position);
                    gl.bufferSubData(gl.ARRAY_BUFFER, at, asGhost && on ? data : zeros);
                }
            }
            mb.shown = show;
            mb.ghost = asGhost;
            mb.stage = show ? stage : 0;
        }

        // How far a site is used up (b1344, replacing the shrinking of overhaul step A5): an
        // outcrop of stone or gold loses its left third at OUTCROP_STAGES[0] of what it
        // started with left and its right at [1]; a berry bush loses a cluster of berries
        // every BERRY_CLUSTERS-th. A tree is felled at the outcrop's thirds (b1362, _felledTree;
        // it stood whole until the node was empty before). In steps, so a node is
        // rewritten a few times in its life and not with every load carried off. The share is
        // of what the node started with (its health, which the rules never change).
        // amount: what is drawn as left in it. The node's own, or what a seat last saw there
        // (a ghost in the model's view).
        _resourceStage(res, amount = res && res.amount) {
            if (!res || !(res.health > 0) || !(amount > 0)) return 0;
            const share = Math.min(1, amount / res.health);
            if (res.type === 'food') return EngineRenderer.BERRY_CLUSTERS - Math.ceil(share * EngineRenderer.BERRY_CLUSTERS);
            return EngineRenderer.OUTCROP_STAGES.filter(at => share < at).length;
        }

        // How far the camera is on its way in: from 1 on a photograph would be stretched, and the
        // trees themselves are drawn (a few dozen are in such a picture). On Low later, when only
        // a handful are left in it (b1518; it was never, and close up the trees were a blur).
        _treesNear() {
            if (!this._photographTrees()) return 1;
            const unit = (this.PH || this.H || 900) / (2 * this._halfH);      // pixels to a unit of the world
            return unit * EngineRenderer.PHOTO_TREE / (this._photos.sheet.tile * (this.graphicsQuality === 'low' ? 1.7 : 0.85));
        }

        // How near the nearest tree of a block of wood is, on the scale of _treesNear, which goes by
        // what the camera looks at: with the camera low, trees stand far in front of that (b1518;
        // a photograph right before the camera came apart in swirls).
        _woodNear(c, closing) {
            const eye = (this._cam || this._computeCam()).localEye, far = closing * this._halfH / Math.tan(10 * Math.PI / 180);
            const dist = (x, z, less) => Math.hypot(Math.hypot(x - eye[0], z - eye[2]) - less, eye[1] - 3);
            const wide = c.reach || 48;
            if (Math.hypot(c.x - eye[0], c.z - eye[2]) > wide && dist(c.x, c.z, wide) * 0.7 > far) return 0;
            let least = Infinity;
            for (const mb of c.members) if (mb.shown && (mb.photo || mb.bushes)) { const p = mb.photo || mb; least = Math.min(least, dist(p.x, p.z, 0)); }
            return far / Math.max(1, least - 2);
        }

        // The standing trees of a chunk as entries for the photographs, and its bushes: solid ones and
        // ghosts, by the sheet they are on (0 the trees', 1 the bushes').
        _chunkPhotos(c) {
            const sheets = this._photoSheets(), lists = sheets.map(() => [[], []]);
            const put = (n, mb, p) => lists[n][mb.ghost ? 1 : 0].push(p.x, p.z, p.size * Math.cos(p.rot), p.size * Math.sin(p.rot), sheets[n].slotOf(p.kind, p.v), 0, 0, 1);
            for (const mb of c.members) {
                if (!mb.shown) continue;
                if (mb.photo && !(mb.stage >= mb.photo.until)) put(0, mb, mb.photo);
                if (mb.bushes && sheets[1]) for (const b of mb.bushes) put(1, mb, b);
            }
            c.photos = lists.flatMap((l, sheet) => l.map((data, k) => ({ data: new Float32Array(data), sheet, ghost: k === 1 }))).filter(p => p.data.length);
            c.photosStale = false;
        }
        _photoSheets() { return this._bushPhotos ? [this._photos, this._bushPhotos] : [this._photos]; }

        // The frame's photographs, gathered from its chunks: all of a sheet in one buffer and one
        // draw (build 1572; it was a draw for every chunk, and one more for its shadow). Sent to the
        // card again only when other chunks are in view or something in them has changed.
        _poolPhotos(dl) {
            if (!dl.photos || !dl.photos.length) return;
            const gl = this.gl, pool = this._photoPool || (this._photoPool = new Map()), by = new Map();
            for (const p of dl.photos) { const key = p.sheet * 2 + (p.ghost ? 1 : 0); if (!by.has(key)) by.set(key, []); by.get(key).push(p.data); }
            dl.photos.length = 0;
            for (const [key, list] of by) {
                let e = pool.get(key);
                if (!e || e.list.length !== list.length || list.some((d, k) => d !== e.list[k])) {
                    const all = new Float32Array(list.reduce((n, d) => n + d.length, 0));
                    let at = 0;
                    for (const d of list) { all.set(d, at); at += d.length; }
                    if (e) GLCore.setInstances(gl, e.buf, all); else pool.set(key, e = { buf: GLCore.createInstances(gl, this._photos.barrel, all, 8) });
                    e.list = list;
                }
                dl.photos.push({ buf: e.buf, sheet: key >> 1, ghost: (key & 1) === 1 });
            }
        }

        // A chunk's photographs into the frame, or itself where the camera is close enough and its
        // own trees and bushes are built (a chunk a frame: build; but one right before the camera at
        // once, or a cut to a close picture shows a blur for as long as the others take). { near, built }.
        _pushPhotos(c, zoom, build, dl) {
            const closing = this._woodNear(c, zoom), wanted = !c.near && (closing > 3 || (closing > 0.7 && !!build));
            if (wanted) this._buildResourceChunk(c, true);
            const near = closing >= 1 && !!c.near;
            if (!near) {
                if (c.photosStale) this._chunkPhotos(c);
                (dl.photos || (dl.photos = [])).push(...c.photos);
            }
            return { near, built: wanted };
        }

        _pushResourceChunks(dl) {
            const { list } = this._resourceChunks(), rs = this.terrain.resources;
            // Close up, or nearly, the trees themselves are built, a chunk of the wood a frame;
            // until its own are ready a chunk keeps its photographs.
            const zoom = this._photos ? this._treesNear() : 0;
            const trunks = this._photos ? (this.PH || this.H || 900) / (2 * this._halfH) / EngineRenderer.TRUNK_NEAR : 0;
            let build = 1;
            const margin = EngineRenderer.RES_CHUNK * 0.71 + 14;
            // The model's view (js/seat-view.js), when it is on. Then the seat's memory decides
            // alone and the node's own flag, which is the spectator's fog, is not asked:
            //   - what the seat has not found is left out, and what it has found is drawn even
            //     where the fog's square stayed dark (the seat's sight is measured exactly and
            //     the fog in whole squares, so a node just inside the rim of a sight circle is
            //     known on ground the fog never opened);
            //   - a node out of its sight is a ghost of what it last saw there (build 1311):
            //     that amount's size, also where a rival has emptied the node since.
            const hidden = this.nodeHidden, memory = hidden ? this.nodeMemory : null;
            // A young tree is not shown where a building stands on it (it is no obstacle in
            // the rules: a house may be raised beside its tree). Looked at when the town changes.
            let town = 17;
            for (const b of this.buildings || []) if (b.health > 0) town = (town * 31 + b.x * 7 + b.z * 13 + (b._grassFootprint ? b._grassFootprint.ex + b._grassFootprint.ez * 3 : 1)) % 2147483647;
            const out = new Map();
            for (const c of list) {
                let want = 0, wantGhosts = 0;
                if (c.young && c.town !== town) {
                    c.town = town;
                    for (const mb of c.members) if (mb.of) mb.built = (this.buildings || []).some(b => b.health > 0 && b._grassFootprint
                        && Math.abs(b.x - mb.x) < b._grassFootprint.ex + 2.2 && Math.abs(b.z - mb.z) < b._grassFootprint.ez + 2.2);
                }
                for (const mb of c.members) {
                    if (mb.of) {   // a young tree: as its tree is, ghost and all
                        mb.want = mb.of.want && !mb.built;
                        mb.wantGhost = mb.want && mb.of.wantGhost;
                        mb.wantStage = mb.want ? mb.of.wantStage : 0;   // felled with it (b1362)
                        if (mb.want) want++;
                        if (mb.wantGhost) wantGhosts++;
                        continue;
                    }
                    const res = rs[mb.i];
                    let amount = res.amount, ghost = false, vis;
                    if (hidden) {
                        const believed = memory ? memory(res, mb.i) : null;   // null: in sight, drawn as it is
                        if (believed != null) { ghost = true; amount = believed; }
                        vis = amount > 0 && !hidden(res, mb.i);
                    } else vis = !!(res.mesh && amount > 0 && (res.mesh.trunk ? res.mesh.trunk.visible : res.mesh.visible));
                    mb.want = vis;
                    mb.wantGhost = vis && ghost;
                    mb.wantStage = vis ? this._resourceStage(res, amount) : 0;
                    if (vis) want++;
                    if (mb.wantGhost) wantGhosts++;
                }
                if (!want && !c.groups) continue;
                if (!c.groups) this._buildResourceChunk(c);
                if (wantGhosts && !c.ghosts) this._buildGhostBuffers(c);
                let shown = 0, ghosts = 0;
                for (const mb of c.members) {
                    if (mb.want !== mb.shown || mb.wantGhost !== !!mb.ghost || (mb.want && mb.wantStage !== mb.stage)) this._showResource(mb, mb.want, mb.wantStage, mb.wantGhost), c.photosStale = true;
                    if (mb.shown) shown++;
                    if (mb.ghost) ghosts++;
                }
                c.shown = shown;
                if (!shown || this._cull(c.x, c.z, margin)) continue;
                // A ghost is drawn in the blended pass, unlit and without a shadow, as a
                // remembered building is.
                const solid = shown > ghosts, close = this._photos && this._pushPhotos(c, zoom, build, dl);
                if (close && close.built) build = 0;
                const trunk = trunks && this._woodNear(c, trunks) < 1 ? 'near' : 'far';   // the one left out
                for (const g of close && close.near ? c.groups.concat(c.near) : c.groups) {
                    if (g.trunk === trunk) continue;
                    if (g.caster) { if (solid) this._drawGroup(out, g, dl.casters || (dl.casters = [])); continue; }
                    if (solid) this._drawGroup(out, g, g.blend ? dl.blended : dl.opaque);
                    // A remembered bush's berries after its leaves (build 1572): neither hides the other by depth.
                    if (ghosts) this._drawGroup(out, g, g.tex === this.tex.berry ? (dl.late || (dl.late = [])) : dl.blended, true);
                }
            }
            this._pushPages(out);
        }

        // ---- contact shading (overhaul step A2) ----------------------------------
        // How strongly the ground darkens under what stands on it. Nothing in Simple
        // lighting (the comparison keeps its look) and nothing on Low (it is one more
        // texture read on every piece of ground).
        _occlStrength() {
            return this.visualStyle !== 'classic' && this.graphicsQuality !== 'low' && this.terrain && window.EngineOcclusion ? EngineRenderer.CONTACT : 0;
        }

        // What a resource node darkens: a tree by its crown, a rock by its body.
        _occlOf(res, i) {
            if (res.type === 'wood') { const s = 0.85 + ((i * 37) % 100) / 200; return { x: res.x, z: res.z, r: 1.5 * s, strength: 0.78 }; }
            if (res.type === 'stone') return { x: res.x, z: res.z, r: 1.7, strength: 0.72 };
            if (res.type === 'gold') return { x: res.x, z: res.z, r: 1.5, strength: 0.72 };
            return { x: res.x, z: res.z, r: 1.0, strength: 0.5 };
        }

        // Brings the occlusion map up to what stands on the map now. Buildings count while
        // they are drawn: one the fog hides, or one the model's view leaves out, darkens
        // nothing, so the ground does not give it away. Resource nodes count while they
        // have something left; their places never change, so they are sorted into a grid
        // once. A few changed tiles are painted per frame.
        _syncOcclusion() {
            if (!this._occlStrength()) return;
            const rs = this.terrain.resources || [];
            let o = this._occl;
            if (!o || o.rs !== rs || o.n !== rs.length) {
                if (o) o.dispose(this.gl);
                const span = this.terrain.size > 0 ? this.terrain.size : 800;
                o = this._occl = new EngineOcclusion.Map(span, size => { const c = document.createElement('canvas'); c.width = c.height = size; return c; });
                o.rs = rs; o.n = rs.length;
                o.cell = 64; o.grid = new Map(); o.alive = new Uint8Array(rs.length); o.shown = new Map(); o.tick = 0;
                o.aprons = new WeakSet(); o.trodAt = null; o.treads = 0; o.upkeep = 0; this._trod = new WeakMap();
                for (let i = 0; i < rs.length; i++) {
                    const res = rs[i], key = Math.floor(res.x / o.cell) + ',' + Math.floor(res.z / o.cell);
                    if (!o.grid.has(key)) o.grid.set(key, []);
                    o.grid.get(key).push(i);
                    o.alive[i] = res.amount > 0 ? 1 : 0;
                }
            }
            // Buildings: every sixth frame is often enough for something that takes minutes to build.
            if (o.tick++ % 6 === 0) {
                const seen = new Set();
                for (const b of this.buildings) {
                    const fp = b._grassFootprint;
                    const drawn = !!(b._engine && fp) && !(b.mesh && b.mesh.visible === false) && !(this.entityHidden && this.entityHidden(b, 'building'));
                    if (!drawn) continue;
                    seen.add(b);
                    const was = o.shown.get(b);
                    if (was && was.x === b.x && was.z === b.z && was.ex === fp.ex && was.ez === fp.ez) continue;
                    if (was) o.touch(was.x, was.z, Math.hypot(was.ex, was.ez));
                    // The footprint carries a unit of margin for the grass; the walls stand inside it.
                    const wearAt = b._engine.wear && b._engine.wear.model;      // the decal before the door says where the door is
                    const box = { x: b.x, z: b.z, ex: fp.ex, ez: fp.ez, strength: 1, apron: b.type !== 'farm', door: wearAt ? [wearAt[12], wearAt[14]] : null };
                    o.shown.set(b, box);
                    // The earth around a building is packed by those who built it and use it.
                    if (box.apron && !o.aprons.has(b)) { o.aprons.add(b); this._packEarth(o, box, EngineRenderer.TREAD.apron, EngineRenderer.TREAD.door); }
                    o.touch(box.x, box.z, Math.hypot(box.ex, box.ez));
                }
                for (const [b, box] of o.shown) if (!seen.has(b)) { o.shown.delete(b); o.touch(box.x, box.z, Math.hypot(box.ex, box.ez)); }
                // Resource nodes: one that ran out leaves the map.
                for (let i = 0; i < rs.length; i++) {
                    const alive = rs[i].amount > 0 ? 1 : 0;
                    if (alive !== o.alive[i]) { o.alive[i] = alive; o.touch(rs[i].x, rs[i].z, 2); }
                }
            }
            this._treadGround(o);
            o.sync(this.gl, (x0, z0, x1, z1) => this._occlBlobs(x0, z0, x1, z1), EngineRenderer.CONTACT_TILES_PER_FRAME);
        }

        // Lived-in ground (overhaul step A3): once a second of match time, every unit that
        // is drawn treads the way it came since the last look, a little; many feet make a
        // path, and what is no longer walked grows over again. Counted in the match's own
        // clock, so a match run at four times the speed wears the same paths. Cosmetic
        // state: nothing reads it but the shader.
        _treadGround(o) {
            // The analyzer's still board is a moment, not a march. A re-simulated replay
            // moves as a match does and wears its own ground; when it jumps, what was worn
            // belongs to another time and is wiped.
            if (this.replayMode && !this.resimPlaying) return;
            if (this.ageSource && !this.ageSource()) { if (o.treads) { o.clearWear(); o.treads = 0; } o.trodAt = null; this._trod = new WeakMap(); return; }
            const g = this.game, now = g && g.simNow ? this._rulesNow() : performance.now();
            o.regrow(now);
            if (o.trodAt == null || now < o.trodAt) { o.trodAt = now; return; }
            if (now - o.trodAt < 1000) return;
            o.trodAt = now;
            const T = EngineRenderer.TREAD, prev = this._trod;
            for (const u of this.units) {
                const ue = u._engine;
                if (!ue || !(u.health > 0)) continue;
                const was = prev.get(u);
                if (!was) { prev.set(u, { x: u.x, z: u.z }); continue; }
                const fx = was.x, fz = was.z, d = Math.hypot(u.x - fx, u.z - fz);
                was.x = u.x; was.z = u.z;
                // Standing still wears nothing; a jump (a respawn, a seek) is not a walk; a unit
                // that is not drawn leaves no trace to give it away.
                if (d < 0.4 || d > 30) continue;
                if ((u.mesh && u.mesh.visible === false) || (this.entityHidden && this.entityHidden(u, 'unit'))) continue;
                const heavy = ue.static || ue.type === 'siege';
                o.treadLine(fx, fz, u.x, u.z, heavy ? T.siege : ue.type === 'cavalry' ? T.horse : T.foot, heavy ? 1.5 : 1.0);
                o.treads++;
            }
            // The earth around a building is kept packed while it stands.
            if (++o.upkeep % 30 === 0) for (const box of o.shown.values()) if (box.apron) this._packEarth(o, box, T.upkeep, T.upkeep * 2);
        }

        // The earth around a building: a little all round, and well trodden before its door.
        _packEarth(o, box, around, door) {
            o.tread(box.x, box.z, around, Math.max(box.ex, box.ez) + 2.2);
            if (box.door) o.tread(box.door[0], box.door[1], door, 3.4);
        }

        // What stands in this world rectangle, for the occlusion map to paint.
        _occlBlobs(x0, z0, x1, z1) {
            const o = this._occl, out = [];
            for (let cz = Math.floor(z0 / o.cell); cz <= Math.floor(z1 / o.cell); cz++)
                for (let cx = Math.floor(x0 / o.cell); cx <= Math.floor(x1 / o.cell); cx++)
                    for (const i of o.grid.get(cx + ',' + cz) || []) {
                        const res = o.rs[i];
                        if (!o.alive[i] || res.x < x0 || res.x > x1 || res.z < z0 || res.z > z1) continue;
                        out.push(this._occlOf(res, i));
                    }
            for (const box of o.shown.values())
                if (box.x + box.ex >= x0 && box.x - box.ex <= x1 && box.z + box.ez >= z0 && box.z - box.ez <= z1)
                    out.push({ x: box.x, z: box.z, ex: Math.max(0.5, box.ex - 1), ez: Math.max(0.5, box.ez - 1), strength: box.strength,
                        yard: box.apron ? EngineRenderer.YARD : 0 });
            return out;
        }

        // ---- entities --------------------------------------------------------
        _tintOf(colorHex) {
            const c = colorHex == null ? 0xffffff : colorHex;
            return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
        }

        // '#RRGGBB' → tint vec3 (team-badge colors are authored as CSS hex).
        _hexTint(hex) {
            return this._tintOf(parseInt(String(hex).replace('#', ''), 16));
        }

        // Fill/rim tints of an entity's team badge (per-seat ownership circle).
        // No seat (engine-test, defensive) → both fall back to the team tint so
        // the badge dissolves into the cloth instead of showing a wrong color.
        _flagTexture(seat,tint,unit=false) {
            if(!this._flagTextures)this._flagTextures=new Map();
            const key=JSON.stringify([seat,tint,unit,this._logoKey(seat)]);
            if(this._flagTextures.has(key))return this._flagTextures.get(key);
            const tex=this._keptTexture(this._flagCanvas(seat,tint,unit),{clamp:true});
            this._flagTextures.set(key,tex);return tex;
        }

        // Which model logo a seat's cloth carries (js/model-logos.js); '' for its badge.
        _logoKey(seat) { return window.ModelLogos ? ModelLogos.key(seat) : ''; }

        // The flag's cloth: the cloth texture in the seat's colour with the logo of the model
        // that plays it printed on it, or its badge without one. A building's flag is 0.85 x 0.55, so the badge is widened to stay round there.
        _flagCanvas(seat,tint,unit=false) {
            const c=document.createElement('canvas');c.width=256;c.height=unit?256:128;
            const ctx=c.getContext('2d');ctx.drawImage(TexGen.cloth(155),0,0,256,c.height);
            ctx.globalCompositeOperation='multiply';
            ctx.fillStyle=`rgb(${tint.map(v=>Math.round(v*255)).join(',')})`;ctx.fillRect(0,0,256,c.height);
            ctx.globalCompositeOperation='source-over';
            if(typeof drawTeamBadgeOnCanvas==='function'&&seat!=null){
                ctx.save();ctx.translate(128,c.height/2);if(!unit)ctx.scale((256/.85)/(128/.55),1);
                if(!(window.ModelLogos&&ModelLogos.draw(ctx,seat,0,0,unit?92:52)))
                    drawTeamBadgeOnCanvas(ctx,seat,0,0,unit?128:60,true);
                ctx.restore();
            }
            return c;
        }

        // The military icon used everywhere else (the leaderboard, the results, battle
        // markers), centred on the origin at `size` pixels, with a soft shadow to lift it
        // off the cloth.
        _drawMilitaryIcon(ctx,size,picture) {
            ctx.shadowColor='rgba(0,0,0,.75)';ctx.shadowBlur=size*.12;
            ctx.drawImage(picture,-size/2,-size/2,size,size);
            ctx.shadowColor='transparent';
        }

        // The building flag of a seat as an image URL, for drawing outside the 3-D view
        // (the strategic map). The same cloth, colour and badge as on its flag poles, 20%
        // darker: out there it is unlit, and at full brightness it outshone the lit world.
        // `swords` adds the military icon in the upper-left corner, clear of the badge (an
        // army's flag).
        flagImageURL(owner,civilization,seat,swords=false) {
            const def=typeof getCivilization==='function'?getCivilization(civilization):null;
            const civColor=def&&def.color;
            const tint=this._tintOf(window.WarIdentity?WarIdentity.color(owner,civilization,seat,civColor):civColor);
            if(!this._flagURLs)this._flagURLs=new Map();
            // The first flags are asked for before the picture is decoded: those have none.
            const picture=swords&&typeof HudIcons!=='undefined'?HudIcons.image('army'):null;
            const key=JSON.stringify([seat,tint,!!picture,this._logoKey(seat)]);
            if(this._flagURLs.has(key))return this._flagURLs.get(key);
            // A short blob: URL rather than a data: URL, since it is set on every frame.
            const c=this._flagCanvas(seat,tint,false),ctx=c.getContext('2d');
            ctx.fillStyle='rgba(0,0,0,.2)';ctx.fillRect(0,0,c.width,c.height);
            if(picture){
                ctx.save();ctx.translate(40,34);ctx.scale((256/.85)/(128/.55),1);
                this._drawMilitaryIcon(ctx,60,picture);ctx.restore();
            }
            const bin=atob(c.toDataURL('image/png').split(',')[1]);
            const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
            const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
            this._flagURLs.set(key,url);return url;
        }

        // The flag's wave, as the cloth shader folds it (atmosphere.js): at `u` of the way
        // from the pole (0..1), the fold as a fraction of the flag's length. Still unless
        // the graphics quality is High, like the flags themselves.
        flagFold(u,phase=0) {
            if(this.graphicsQuality!=='cinematic')return 0;
            const len=.85*BSCALE,t=(this.game?._environmentSeconds||0)%Math.PI;
            return Math.sin(u*len*7-t*2+phase)*u*len*.09/len;
        }

        _badgeTints(seat, fallback) {
            const b = (typeof getTeamBadge === 'function') ? getTeamBadge(seat) : null;
            return b ? { fill: this._hexTint(b.fill), rim: this._hexTint(b.rim) }
                : { fill: fallback, rim: fallback };
        }

        addUnit(unit) {
            // Re-add-safe: this.units doubles as the game's unit list
            // (game.getAllUnits), and a duplicate entry means duplicate combat
            // ticks — a re-added unit (e.g. a field upgrade recomposing its
            // mesh) must replace its old entry, never stack a second one.
            const prev = this.units.indexOf(unit);
            if (prev > -1) this.units.splice(prev, 1);
            this.units.push(unit);
            this._composeUnit(unit);
        }

        _workerAge(unit) {
            const age=unit.owner==='player' ? this.game?.player?.age : this._toolAges?.get(unit.owner);
            return age || unit.currentTier || unit.age || 'stone';
        }

        _composeUnit(unit, refresh=false) {
            if (unit.unitType === 'siege' && window.EngineBuildings) { this._addSiegeUnit(unit); return; }
            const engineType = unit.unitType === 'support' ? 'priest'
                : (EngineUnits.META[unit.unitType] ? unit.unitType : 'infantry');
            // Seat-true (review #12): the civilization's colour, or the seat's when two
            // seats share a civilization (js/identity.js).
            const color = window.WarIdentity ? WarIdentity.color(unit.owner, unit.civilization, unit.seat, unit.color) : unit.color, tint = this._tintOf(color);
            const bdef = (typeof getTeamBadge === 'function') ? getTeamBadge(unit.seat) : null;
            const badge = this._badgeTints(unit.seat, tint);
            // Military metal follows the definition's tier. Workers and militia stay
            // train-available across all eras, so their axe/club follows the owner's age.
            const def = unit.type !== 'worker' && typeof getUnitDefFor === 'function' ? getUnitDefFor(unit.civilization, unit.type) : null;
            const metal = def && def.tier && def.tier !== 'iron' ? 'bronze' : 'iron';
            const options={civ:unit.civilization,unit:unit.type,metal,badge:bdef?bdef.shape:null,
                variant:EngineUnits.appearanceVariant(unit.civilization,unit._appearanceId ?? unit.handle ?? unit.id ?? ''),
                // A rider's horse gets its own coat (b1072), from the same stable identity.
                coat:engineType==='cavalry'&&EngineUnits.coatVariant?EngineUnits.coatVariant(unit._appearanceId ?? unit.handle ?? unit.id ?? ''):0};
            // A remembered unit has no recorded tool age. Use the same generic
            // appearance throughout the fog instead of revealing a hidden upgrade.
            if((unit.type==='worker' || unit.type==='militia') && !unit._remembered && !unit._anStale) options.age=this._workerAge(unit);
            const modelKey=JSON.stringify([engineType,options.civ,options.unit,options.badge,options.age,options.variant,options.coat,metal]);
            if(!this._unitModels) this._unitModels=new Map();
            if(!this._unitModels.has(modelKey)) this._unitModels.set(modelKey,this._unitModel(EngineUnits.parts(engineType,options)));
            const model=this._unitModels.get(modelKey);
            const previous=refresh ? unit._engine : null;
            const figure = window.EngineFigures?.of(options.civ, options.unit, options.age) || null, cloth = figure ? this._tintOf(EngineFigures.dye(unit.civilization, color)) : tint;
            const makeEntries=(list,skin)=>list.map(p=>({
                buf:p.buf,tex:p.palette?this._unitPalette().tex:p.badgePaint?this._flagTexture(unit.seat,tint,true):this._figureSheet(p.texName)||this.tex[p.texName],
                tint:p.badgePaint?this.WHITE:(p.accent?badge[p.accent]:(p.team?cloth:this.WHITE)),
                base:M().identity(),bone:p.bone,blend:p.blend,model:M().identity(),skin
            }));
            unit._engine = Object.assign(this._unitRig(model), { type: engineType, figure, entries: makeEntries(model.skin,true),
                toolAge:options.age, phase:previous?.phase ?? (this.units.length * 1.37) % 6.28,
                far: () => makeEntries(this._unitFarModel(modelKey, engineType),false),
                mid: () => makeEntries(this._unitMidModel(modelKey),true) });
            if(previous) {
                // Swap all three cached views together without changing visibility,
                // the worker's gait, or its position in the simulation's unit list.
                unit._engine.stride=previous.stride;
                unit._engine.stepWeight=previous.stepWeight;
                unit._engine.restDir=previous.restDir;
                for (const k of ['charge','gait','gaitWant','going','beat','horsePhase','band','pace','cape','work','blows','swing']) unit._engine[k]=previous[k];
                return;
            }
            // inert THREE-shaped handles for game.js/fogofwar.js property pokes
            unit.mesh = { visible: true, position: { set: () => {}, x: 0, y: 0, z: 0 }, rotation: { z: 0 } };
            unit.healthBar = { material: { color: { setHex: () => {} } } };
            unit.body = { material: { emissive: { setHex: () => {} } } };
            unit.baseY = 0;
        }

        // The painting of a figure drawn after its card (js/engine/figures.js): one for all who
        // wear it, whatever their seat, and kept when another land brings other textures.
        _figureSheet(name) {
            if (!name || !name.startsWith('figure:')) return null;
            const sheets = this._figureSheets || (this._figureSheets = new Map());
            if (!sheets.has(name)) sheets.set(name, EngineFigures.sheet(this.gl, name.slice(7)));
            return sheets.get(name);
        }

        // The same for the buildings after their cards (js/engine/cardhouses.js).
        _houseSheet(name) {
            if (!name || !name.startsWith('house:')) return null;
            const sheets = this._figureSheets || (this._figureSheets = new Map());
            if (!sheets.has(name)) sheets.set(name, EngineFigures.sheet(this.gl, name.slice(6), 'buildings', CardHouse.VERSION));
            return sheets.get(name);
        }

        // Keep only reduced geometry on the CPU until each view uploads it.
        _unitModel(parts, separateFar=true) {
            const built = EngineUnits.skinned(parts);
            return {
                skin: built.batches.map(p => this._uploadUnitBatch(p)),
                caster: built.caster ? GLCore.createShadowBuffers(this.gl, built.caster) : null,
                bones: built.bones,
                compact: EngineUnits.skinned(EngineUnits.distanceParts(parts),built.bones),
                // Prepare the small map geometry alongside the model, so
                // changing zoom never has to regenerate a whole army.
                cpu: separateFar ? EngineUnits.batches(EngineUnits.distanceParts(parts,true)) : null
            };
        }

        _uploadUnitBatch(p) {
            return { buf: GLCore.createMeshBuffers(this.gl,p.mesh), texName:p.tex,
                team:p.team, accent:p.accent, bone:null, blend:p.blend, badgePaint:p.badgePaint };
        }

        // A unit at middle distance (see unitPalette). Up close each of a unit's
        // materials has its own texture, and so its own draw: skin, hair, leather, iron,
        // wood. From a little way off their grain cannot be seen, only their colour. Here
        // those plain materials are merged into ONE mesh that reads each part's average
        // colour from the palette texture, as the far model does from the whole-map height,
        // but with the bones kept, so the unit still walks and strikes. What the seat's
        // colour tints, the badge and the blob under its feet keep their own draws.
        _unitMidModel(modelKey) {
            if (!this._unitMid) this._unitMid = new Map();
            if (this._unitMid.has(modelKey)) return this._unitMid.get(modelKey);
            const model = this._unitModels.get(modelKey), plain = [], kept = [];
            const compact=model.compact;
            const corners=compact.batches.reduce((n,b)=>n+b.mesh.positions.length/3,0);
            for (const p of compact.batches) {
                const slot = corners<=65535 && !p.team && !p.accent && !p.blend && !p.badgePaint ? this._paletteSlot(p.tex) : null;
                if (slot == null) kept.push(this._uploadUnitBatch(p));
                else plain.push({mesh:p.mesh,slot});
            }
            let out=kept;
            if (plain.length) {
                const merged = EngineMesh.mergeMeshes(plain.map(q => {
                    const uvs = new Float32Array(q.mesh.positions.length / 3 * 2), u = (q.slot + 0.5) / EngineRenderer.PALETTE_SLOTS;
                    for (let i = 0; i < uvs.length; i += 2) { uvs[i] = u; uvs[i + 1] = 0.5; }
                    return { mesh: { positions: q.mesh.positions, normals: q.mesh.normals, indices: q.mesh.indices, uvs }, m: M().identity() };
                }));
                const bones = new Float32Array(merged.positions.length/3);
                let at = 0;
                for (const q of plain) { bones.set(q.mesh.bones, at); at += q.mesh.bones.length; }
                merged.bones = bones;
                this._unitPalette();
                out = [{ buf: GLCore.createMeshBuffers(this.gl, merged), texName: null, team: false, accent: null, bone: null, blend: false, badgePaint: null, palette: true }].concat(kept);
            }
            model.midShadow = compact.caster ? GLCore.createShadowBuffers(this.gl,compact.caster) : null;
            model.compact=null; // Only the GPU buffers are needed after the first zoom change.
            this._unitMid.set(modelKey, out);
            return out;
        }

        // What one unit of that model carries: its bones' matrices (number 0, "none", stays
        // the identity) and the one entry it casts its shadow with.
        _unitRig(model) {
            const boneMats = EngineUnits.packBones(new Float32Array(EngineUnits.BONE_FLOATS * (model.bones.length + 1)), model.bones, {});
            return { rigModel:model, boneNames: model.bones, boneMats, caster: model.caster ? { buf: model.caster, model: M().identity(), bones: boneMats } : null };
        }

        // The mobile model shares the construction geometry. At map scale
        // it keeps the compact moving silhouette, including its wheels.
        _addSiegeUnit(unit) {
            const m3 = M();
            const tint = this._tintOf(window.WarIdentity ? WarIdentity.color(unit.owner, unit.civilization, unit.seat, unit.color) : unit.color);
            const adv = unit.type === 'advanced_trebuchet';
            const key = 'siege|' + unit.type + '|' + unit.civilization;
            if (!this._unitModels) this._unitModels = new Map();
            if (!this._unitModels.has(key)) {
                const s = m3.scaling(BSCALE, BSCALE, BSCALE), k = adv ? 1.25 : 1;
                const parts = EngineBuildings.parts(adv ? 'trebuchet_advanced' : 'trebuchet', { age: adv ? 'iron' : 'bronze', civ: unit.civilization })
                    .map(p => ({ ...p, m: m3.multiply(s, p.m) }));
                const at = (x, y, z) => m3.multiply(s, m3.translation(x, y, z));
                const lift = 0.35 * k;
                parts.push({ kind: 'cylinder', args: [0.07, 0.09, 2.6, 5], tex: 'bark', m: at(-1.0 * k, 1.3 + lift, 2.6 * k * 0.85) });
                parts.push({ kind: 'box', args: [0.04, 0.5, 0.8], tex: 'cloth', team: true, m: at(-1.0 * k, 2.25 + lift, 2.6 * k * 0.85 + 0.42) });
                this._unitModels.set(key, this._unitModel(parts,false));
            }
            const model = this._unitModels.get(key);
            const makeEntries = list => list.map(p => ({
                buf: p.buf, tex: p.palette ? this._unitPalette().tex : this.tex[p.texName], tint: p.team ? tint : this.WHITE,
                base: M().identity(), bone: null, blend: p.blend, model: M().identity(), skin: true }));
            // The arm turns about the axle: 3.95 model units up (axle 3.6 + 0.35 on wheels),
            // scaled like the rest of the engine.
            const wheels=EngineBuildings.wheelLayout(adv);
            const compact=()=>makeEntries(this._unitMidModel(key));
            unit._engine = Object.assign(this._unitRig(model), { type: 'siege', static: true, entries:makeEntries(model.skin), phase:0,
                mid:compact, far:compact, wheelRadius:wheels.radius*BSCALE, wheelOffset:wheels.offset*BSCALE,
                pivotY: 3.95 * (adv ? 1.25 : 1) * BSCALE });
            unit.mesh = { visible: true, position: { set: () => {}, x: 0, y: 0, z: 0 }, rotation: { z: 0 } };
            unit.healthBar = { material: { color: { setHex: () => {} } } };
            unit.body = { material: { emissive: { setHex: () => {} } } };
            unit.baseY = 0;
        }

        // A trebuchet's throw (b1110, asp67: "the arm of the trebuchet is not moving"):
        // from the moment the rules throw (u._throwAt, simulation ms), the arm swings up
        // and over the axle, holds, and sinks back to reload; the stone leaves the sling
        // near the top and is back once the arm is down. Cocked and loaded at rest.
        static get TREB_SWING_S() { return 0.45; }
        _siegePose(u, ue) {
            const m3 = M(), now = this._rulesNow();
            const since = u._throwAt != null ? (now - u._throwAt) / 1000 : Infinity;
            const SWING = EngineRenderer.TREB_SWING_S, HOLD = 0.35, BACK = 2.6, OVER = 2.7;
            let beta = 0, loaded = true;
            if (since < SWING) { const e = since / SWING; beta = OVER * e * e; loaded = e < 0.85; }
            else if (since < SWING + HOLD) { beta = OVER; loaded = false; }
            else if (since < SWING + HOLD + BACK) {
                const e = (since - SWING - HOLD) / BACK;
                beta = OVER * (1 - e * e * (3 - 2 * e)); loaded = false;
            }
            const armM = beta ? m3.rotateAround(m3.rotationX(beta), 0, ue.pivotY, 0) : m3.identity();
            const pose = { arm: armM, stone: loaded ? armM : m3.scaling(0, 0, 0) };
            if (ue.wheelRadius && ue.roll) {
                const turn=m3.rotationX(ue.roll/ue.wheelRadius);
                pose.frontWheels=m3.rotateAround(turn,0,ue.wheelRadius,ue.wheelOffset);
                pose.rearWheels=m3.rotateAround(turn,0,ue.wheelRadius,-ue.wheelOffset);
            }
            return pose;
        }

        // What a unit does with its legs and its cape this frame (build 1482). Read from what
        // it is doing; the rules move it exactly as they always did. A fighter who closes in
        // on his enemy runs with his weapon raised, a horse gallops and the lance comes down.
        // Both ease in and out, and the strides go on from where they were. Once a frame: the
        // second picture poses the same units again.
        _unitGait(u, ue, o) {
            if (ue.gaitAt === o.now) return;
            ue.gaitAt = o.now;
            const C = EngineRenderer.CHARGE, foe = u.attackTarget;
            const melee = (ue.type === 'infantry' || ue.type === 'cavalry') && u.type !== 'engineer' && !((u.range || 0) >= 3);
            const near = !o.calm && melee && u.isMoving && u.isAttacking && foe?.health > 0
                && Math.hypot(foe.x - u.x, foe.z - u.z) < (foe.unitType ? C.unit : C.building);
            const was = ue.charge || 0, charge = was + ((near ? 1 : 0) - was) * (1 - Math.exp(-o.dt * (near ? C.in : C.out)));
            ue.charge = o.calm || charge < .004 ? 0 : charge;
            const hurry = this._chargeAround(u, ue, near, o);
            const go = { moved: o.moved, dt: o.dt, moving: u.isMoving && !u._formWait, charge: ue.charge, hurry };
            if (ue.type === 'cavalry') EngineUnits.horseGo(ue, go);
            else {
                // Villagers, priests and engineers jog and never run.
                go.most = ue.type === 'worker' || ue.type === 'priest' || u.type === 'engineer' ? 1 : 2;
                EngineUnits.footGo(ue, go);
            }
            if (!EngineUnits.CAPES[ue.type]) return;
            const speed = u.isMoving && o.dt > 0 ? o.moved / o.dt : 0;
            ue.pace = (ue.pace || 0) + (speed - (ue.pace || 0)) * (1 - Math.exp(-o.dt * 10));
            const d = o.dir - (ue.capeDir ?? o.dir), swing = Math.atan2(Math.sin(d), Math.cos(d));
            ue.capeDir = o.dir;
            const beats = ue.type !== 'cavalry' ? ue.beat * 2 : ue.horsePhase * (ue.gait > 1.5 ? 1 : 2) * 2 * Math.PI;
            EngineUnits.capeMotion(ue, { speed: ue.pace * (1 + .35 * ue.charge), turn: o.dt > 0 ? swing / o.dt : 0,
                bounce: Math.sin(beats) * Math.min(1, ue.pace / 3) * 1.6, t: o.tSec, held: u.type === 'elite_archer' }, o.calm ? 0 : o.dt);
        }

        // A priest jogs when the soldiers he marches with charge, before, beside or behind him
        // (asp67's rule). The charge itself is the sign, so a formation that slows down for its
        // latecomers is none. A formation is dissolved just as its charge begins: the company a
        // unit marched in (band) is remembered until it stands.
        _chargeAround(u, ue, charging, o) {
            ue.band = u.formationGroup ?? (u.isMoving || u.isAttacking ? ue.band : null);
            const seen = this._charges || (this._charges = new Map()), own = [u._standingOrder, ue.band];
            if (charging) {
                if (seen.size > 60) seen.clear();
                for (const key of own) if (key != null) seen.set(key, o.now);
            }
            return ue.type === 'priest' && !o.calm && own.some(key => key != null && o.now - seen.get(key) < 300);
        }

        // A unit seen from far away (b1082): its bones merged at rest into one mesh per
        // material. A unit is some seventeen bone-groups, each its own draw call so it can
        // swing; from the whole-map view it stands two or three pixels tall, where no
        // swing can be seen, and an army of 400 was seven thousand draw calls. It still
        // turns, bobs, flashes and fades -- those are the whole-unit matrix.
        static get FAR_UNIT_HALF_H() { return 150; }
        // The charge: how near its enemy a unit begins to run (a building is large, so from
        // farther off), and how fast it falls into the run and out of it.
        static get CHARGE() { return { unit: 15, building: 22, in: 5, out: 7 }; }

        _unitFarModel(modelKey, engineType) {
            if (!this._unitFar) this._unitFar = new Map();
            if (this._unitFar.has(modelKey)) return this._unitFar.get(modelKey);
            const source=this._unitModels.get(modelKey);
            const model=source.cpu;
            const rest = { ...EngineUnits.pose(engineType, 'idle', 0, 0, { strike: null, stride: 0 }).mats };
            if (model.some(p => p.bone === 'parrot') && EngineUnits.parrotPose) Object.assign(rest, EngineUnits.parrotPose(0, 0, 0));
            // The plainly textured parts -- skin, hair, leather, iron, feathers -- share ONE
            // mesh, each part painted its texture's average colour from the palette. What
            // the seat colour tints, the badge, and the blended shadow keep their own.
            const groups = new Map();
            for (const p of model) {
                const slot = (!p.team && !p.accent && !p.blend && !p.badgePaint) ? this._paletteSlot(p.tex) : null;
                const key = slot != null ? 'palette' : JSON.stringify([p.tex, !!p.team, p.accent || null, !!p.blend, !!p.badgePaint]);
                if (!groups.has(key)) groups.set(key, { texName: p.tex, team: p.team, accent: p.accent, blend: p.blend, badgePaint: p.badgePaint, palette: slot != null, items: [] });
                let mesh = p.mesh;
                if (slot != null) {
                    const uvs = new Float32Array(mesh.positions.length / 3 * 2), u = (slot + 0.5) / EngineRenderer.PALETTE_SLOTS;
                    for (let i = 0; i < uvs.length; i += 2) { uvs[i] = u; uvs[i + 1] = 0.5; }
                    mesh = { positions: mesh.positions, normals: mesh.normals, indices: mesh.indices, uvs };
                }
                groups.get(key).items.push({ mesh, m: (p.bone && rest[p.bone]) || M().identity() });
            }
            this._unitPalette();
            const far = [...groups.values()].map(g => ({
                buf: GLCore.createMeshBuffers(this.gl, EngineMesh.mergeMeshes(g.items)),
                texName: g.texName, team: g.team, accent: g.accent, bone: null, blend: g.blend, badgePaint: g.badgePaint, palette: g.palette
            }));
            source.cpu=null;
            this._unitFar.set(modelKey, far);
            return far;
        }

        // A texture's average colour, alpha-weighted; null for the large maps.
        static _averageColor(c) {
            try {
                if (!c || !c.getContext || c.width * c.height > 512 * 512) return null;
                const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                let r = 0, g = 0, b = 0, a = 0;
                for (let i = 0; i < d.length; i += 4) { const w = d[i + 3]; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; a += w; }
                return a ? [r / a, g / a, b / a] : null;
            } catch (e) { return null; }
        }

        static get PALETTE_SLOTS() { return 64; }

        // One texel per texture name, in a 64x1 texture; the slot is kept for the session
        // and the colours are refreshed when the textures are rebuilt (a theme change).
        _paletteSlot(name) {
            const P = this._palette || (this._palette = { slots: new Map(), tex: null, painted: null });
            if (P.slots.has(name)) return P.slots.get(name);
            const t = this.tex[name];
            if (!t || !t._avg || P.slots.size >= EngineRenderer.PALETTE_SLOTS) return null;
            P.slots.set(name, P.slots.size);
            P.painted = null;
            return P.slots.get(name);
        }

        _unitPalette() {
            const P = this._palette || (this._palette = { slots: new Map(), tex: null, painted: null });
            if (P.painted === this.tex && P.tex) return P;
            const gl = this.gl, n = EngineRenderer.PALETTE_SLOTS, px = new Uint8Array(n * 4);
            for (const [name, slot] of P.slots) {
                const avg = (this.tex[name] && this.tex[name]._avg) || [255, 255, 255];
                px.set([avg[0], avg[1], avg[2], 255].map(Math.round), slot * 4);
            }
            if (!P.tex) P.tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, P.tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            P.painted = this.tex;
            return P;
        }

        removeUnit(unit) {
            const idx = this.units.indexOf(unit);
            if (idx > -1) this.units.splice(idx, 1);
            unit._engine = null;
            unit.mesh = null;
        }

        addBuilding(building) {
            // Rebuilding clears only the ruins under this new plot.
            if (this._rubble?.length) this._rubble = this._rubble.filter(r => {
                if (Math.hypot(building.x - r.x, building.z - r.z) > r.r) return true;
                if (r.fall) r.fall.done = true;
                this._dropRubble(r);
                return false;
            });
            this.buildings.push(building);
            this._composeBuilding(building);
        }

        // A building model's parts grouped by material (texture, owner colour, authored
        // tint, blending) and merged into one mesh per group, once per model (b1078).
        _buildingBatches(modelKey, parts) {
            if (!this._buildingModels) this._buildingModels = new Map();
            if (this._buildingModels.has(modelKey)) return this._buildingModels.get(modelKey);
            const groups = new Map();
            for (const p of parts) {
                const key = JSON.stringify([p.tex, !!p.team, p.tint || null, !!p.blend, p.pane]);
                if (!groups.has(key)) groups.set(key, { texName: p.tex, team: !!p.team, tint: p.tint || null, blend: !!p.blend, pane: p.pane, parts: [] });
                groups.get(key).parts.push(p);
            }
            const batches = [...groups.values()].map(g => {
                // Patterned materials at their size in the world (b1327, EngineMesh.TEX_METRES).
                const mesh = lean(EngineMesh.mergeParts(g.parts, EngineMesh.TEX_METRES[g.texName]));
                return { mesh, buf: GLCore.createMeshBuffers(this.gl, mesh),
                texName: g.texName, team: g.team, tint: g.tint, blend: g.blend, pane: g.pane, count: g.parts.length };
            });
            this._buildingModels.set(modelKey, batches);
            return batches;
        }

        // ---- finished buildings in shared buffers (build 1522) ---------------------
        // A finished building does not move, so its corners are put into pages with those of the
        // others (GLCore.toPage), and all of one material and colour are one draw: seventy
        // buildings were eight hundred in a picture of the whole map. A building that is
        // going up, burning, being hit, lit by its lamps or fading is drawn by itself, as each was;
        // so is one not settled yet: one is settled a frame (about a millisecond).
        // eb.still: what it has in the pages -- of itself, its flag, its yard (on High).
        static get SETTLE_A_FRAME() { return 1; }

        _settle(eb, yard = false) {
            const pages = this._stillPages || (this._stillPages = { list: [], open: new Map(), dead: 0, live: 0 });
            const ids = this._texIds || (this._texIds = new WeakMap()), one = this._identity || (this._identity = M().identity());
            const id = t => { if (!ids.has(t)) ids.set(t, this._texIdNext = (this._texIdNext || 0) + 1); return ids.get(t); };
            const flag = eb.flagParts ? eb.flagParts[0].entry : null, out = this._settledIn(eb) || { pages, corners: 0, self: [], flag: [], yard: null };
            const put = (list, en, casts, blend) => {
                const mesh = EngineMesh.placed(en.mesh, en === flag ? M().multiply(eb.flagAnchor, eb.flagParts[0].local) : en.model, en.foundation ?? -1);
                const key = yard + (casts ? 'caster' : [id(en.tex), en.tint, en.bump, en.material, blend, !!en.noShadow].join('|'));
                const g = GLCore.toPage(this.gl, pages, key, mesh, casts), n = mesh.positions.length / 3;
                g.runs = [g.first, mesh.indices.length];
                g.caster = casts; g.blend = blend;
                g.entry = { buf: g.page.buf, model: one, foundation: -3 };
                if (!casts) Object.assign(g.entry, { tex: en.tex, tint: en.tint, bump: en.bump, material: en.material, noShadow: en.noShadow });
                list.push(g); out.corners += n; pages.live += n;
            };
            if (yard) {     // its dressing, drawn near by on High alone: wanted later, if ever
                out.yard = [];
                for (const en of eb.details) put(out.yard, en, false, false);
                for (const en of eb.detailCasters || []) put(out.yard, en, true, false);
                return out;
            }
            for (const en of eb.opaque) put(en === flag ? out.flag : out.self, en, false, false);
            for (const en of eb.blended) put(out.self, en, false, true);
            for (const en of eb.casters || []) put(out.self, en, true, false);
            return eb.still = out;
        }

        // What a building has in the pages of now: those of before may have been given back.
        _settledIn(eb) { return eb.still && eb.still.pages === this._stillPages ? eb.still : null; }

        // A building that is gone or changed leaves its place in the pages empty. When a third
        // of them is empty they are given back, and the buildings settle again.
        _unsettle(eb) {
            const still = eb && eb.still, pages = this._stillPages;
            if (!still) return;
            eb.still = null;
            if (still.pages !== pages) return;
            pages.dead += still.corners;
            if (pages.dead > 60000 && pages.dead * 3 > pages.live) { this._freePages(pages); this._stillPages = null; }
        }

        // The shape a building casts its shadow with (overhaul step A4): every solid part
        // merged into one mesh whatever its material, cached per model. The shadow pass drew
        // each material's batch, six to eight draws a building; this is one (two for the
        // largest Wonders, whose parts do not fit one 16-bit index range).
        _buildingCaster(modelKey, parts) {
            if (!this._buildingCasters) this._buildingCasters = new Map();
            if (this._buildingCasters.has(modelKey)) return this._buildingCasters.get(modelKey);
            const out = [];
            let group = [], count = 0;
            const footprint = this._footprint && this._footprint.get(modelKey);
            const flush = () => {
                if (!group.length) return;
                const shape = EngineMesh.mergeParts(group);
                if (footprint && window.EngineFx?.sampleRoof) EngineFx.sampleRoof(shape, footprint);
                const mesh = lean({ positions: shape.positions, indices: shape.indices });
                out.push(Object.assign(GLCore.createShadowBuffers(this.gl, shape), { mesh }));
                group = []; count = 0;
            };
            for (const q of parts) {
                // A building after its card brings a plainer shape for its shadow.
                const p = q.cast === undefined ? q : q.cast;
                if (!p || p.blend) continue;
                const gen = EngineMesh[p.kind];
                if (!gen) continue;
                const n = gen(...p.args).positions.length / 3;
                if (count + n > 65535) flush();
                group.push(p); count += n;
            }
            flush();
            this._buildingCasters.set(modelKey, out);
            return out;
        }

        // Whether a building stands as it was settled: whole, still, and lit by the sky alone.
        _settles(b, eb, flash) {
            return EngineRenderer.SHARED_BUILDINGS && !flash && !eb.structure && !b.underConstruction && !eb.opaque[0]?.localLights
                && b.type !== 'trebuchet' && b.type !== 'trebuchet_advanced';
        }

        _setBuildHeight(b, eb) {
            const progress = Math.max(0, Math.min(1, (b.buildProgress || 0) / (b.buildTime || 10000)));
            const height = progress >= 1 ? 0 : .04 + progress * eb.height;
            for (const entry of eb.structure) entry.buildHeight = height;
        }

        _composeBuilding(building) {
            const m3 = M();
            const civ = (typeof getCivilization === 'function') ? getCivilization(building.civilization) : null;
            const civColor = (civ && civ.color) ? civ.color : building.color;
            building.color = civColor;
            const seatColor = window.WarIdentity ? WarIdentity.color(building.owner, building.civilization, building.seat, civColor) : civColor, tint = this._tintOf(seatColor), paint = this._tintOf(window.CardHouse?.dye ? CardHouse.dye(building.civilization, seatColor) : seatColor), team = tex => String(tex || '').startsWith('house:') ? paint : tint;      // paint: what a card building wears of it
            const bs = BSCALE * (building.isWonder ? WONDER_SCALE : 1);
            const world = m3.multiply(
                m3.multiply(
                    m3.translation(building.x, 0, building.z),
                    // A trebuchet turns to its target (b1110): the drawn heading, kept
                    // here, not in the rules' rotationY.
                    m3.rotationY(building._drawRY != null ? building._drawRY : (building.rotationY || 0))),
                m3.scaling(bs, bs, bs));
            const known = EngineBuildings.TYPES.includes(building.type);
            const type = known ? building.type : (building.isWonder ? 'wonder' : 'house');
            const parts = EngineBuildings.parts(type, { age: building.age, civ: building.civilization });
            const modelKey = `${type}|${building.age}|${building.civilization}`;
            const variant=EngineBuildings.yardVariant(building.type,building.x,building.z);
            const eb = { opaque: [], blended: [], world, bs, teamTint: window.CardHouse?.has(building.civilization, building.type, building.age) ? paint : tint };
            const grassFoot = this._meshFootprint(parts, modelKey);
            const lot = building._grassFootprint = this._plotSize(grassFoot,bs,building.rotationY);
            // Fire stays inside the one-unit grass margin.
            building._fireBox = { ex:lot.ex-1, ez:lot.ez-1, ey:(grassFoot.ey || 4)*bs };
            // A finished building is drawn in BATCHES (b1078): its parts merged into one
            // mesh per material, as units are, cached per model. Each part used to be its
            // own draw call, twice a frame with the shadow pass, and the Colosseum alone
            // has 225 of them.
            const foundation = this._land ? this._land.at(building.x, building.z) : -1;
            for (const g of this._buildingBatches(modelKey, parts)) {
                // noShadow: the batches are drawn for their materials; the shadow is the caster's.
                const finish=g.tint || this.WHITE;
                const color=g.team ? team(g.texName) : type==='house' ? EngineBuildings.houseTint(g.texName,finish,variant) : finish;
                const entry = { buf: g.buf, mesh: g.mesh, tex: this.tex[g.texName] || this._houseSheet(g.texName), tint: color,
                    model: world, base: m3.identity(), noShadow: true, foundation };
                // Relief on the patterned materials, laid at their size in the world (b1329).
                if (EngineMesh.TEX_METRES[g.texName] && entry.tex) entry.bump = entry.tex._texel;
                if (g.pane) entry.material = EngineRenderer.PANES[g.pane];   // lit from inside by night
                (g.blend ? eb.blended : eb.opaque).push(entry);
            }
            eb.casters = this._buildingCaster(modelKey, parts).map(buf => ({ buf, mesh: buf.mesh, model: world, foundation }));
            eb.roof = grassFoot.roof;
            if (building.underConstruction) {
                // Both passes clip the same cached final geometry. No mesh
                // rebuilding, vertical scaling or texture stretching per tick.
                eb.structure = [...eb.opaque, ...eb.blended, ...eb.casters];
                eb.height = grassFoot.top * bs;
                this._setBuildHeight(building, eb);
                const frame = EngineBuildings.siteFor(grassFoot, building.age || 'stone', type);
                const siteKey = 'site|' + modelKey;
                for (const g of this._buildingBatches(siteKey, frame)) {
                    eb.opaque.push({buf:g.buf,tex:this.tex[g.texName],tint:g.team?tint:this.WHITE,
                        noShadow:true,model:world,foundation});
                }
                for (const buf of this._buildingCaster(siteKey, frame)) eb.casters.push({buf,model:world,foundation});
            }
            // a team-color banner post at the corner so ownership reads at a glance
            if (!building.underConstruction) {
                // Plant the post clear of the ACTUAL mesh. The old flat 3.4 (5.4 for
                // wonders) was a footprint no building ever agreed to: a tower reaches
                // ~3.2, but a Town Center, house or archery range reaches ~6 and a
                // wonder more — and the pole is only 2.6 tall with its cloth at 2.25,
                // far below those roofs. So every large building simply swallowed its
                // own flag, and ownership stopped reading at a glance exactly where it
                // mattered most.
                const fp = grassFoot.yard || grassFoot;
                // A trebuchet carries its flag on the front-left of its frame (b1110), so
                // it turns and travels with the engine.
                const trebK = building.type === 'trebuchet_advanced' ? 1.25 : building.type === 'trebuchet' ? 1 : 0;
                const offX = trebK ? -1.0 * trebK : (fp.bannerX || fp.ex) + 0.55, offZ = trebK ? 2.6 * trebK * 0.85 : fp.ez + 0.55;
                const offY = trebK ? 0.35 * trebK : 0;   // a trebuchet stands raised on its wheels
                // A house, a tower and a farm have several layouts of yard (b1201): which one
                // is the building's place's, so a row of houses is not a row of the same yard.
                const dressing=EngineBuildings.settlement(building.type,building.civilization,fp,variant,building.age);
                if(type==='house'&&!parts.some(p=>p.kind==='cardHouse'))EngineBuildings.household(dressing.parts,building.civilization,building.age,variant);
                eb.lamps=[];
                for(const side of (building.type==='town_center'||building.isWonder?[-1,1]:[-1])){
                    const lamp=EngineBuildings.entranceLamp(building.type,building.age,building.civilization,fp,parts,side,!!building.isWonder);
                    dressing.parts.push(...lamp.parts);
                    if(lamp.light){
                        const [x,y,z]=lamp.light;
                        eb.lamps.push({position:[world[0]*x+world[8]*z+world[12],world[5]*y+world[13],world[2]*x+world[10]*z+world[14]],early:lamp.early,
                            pool:m3.multiply(world,m3.multiply(m3.translation(x,.035,z),m3.scaling(2.1,1,1.8)))});
                    }
                }
                // The dressing (jars, fences, lamps, a hearth) is merged per material like the
                // building it belongs to (overhaul step A4): it was a draw a part, some eight to
                // ten a building, each twice with the shadow pass. It is the same for every
                // building of a model, so it is cached with the model. All of it is drawn solid,
                // as it was.
                const dressed=modelKey?dressing.parts.map(p=>p.blend?Object.assign({},p,{blend:false}):p):null;
                eb.details=modelKey
                    ? this._buildingBatches(modelKey+'|dressing|'+!!building.isWonder+'|'+variant,dressed)
                        .map(g=>({buf:g.buf,mesh:g.mesh,tex:this.tex[g.texName]||this._houseSheet(g.texName),tint:g.team?team(g.texName):g.tint||this.WHITE,model:world,noShadow:true}))
                    : dressing.parts.map(p=>({buf:this._buf(p.kind,p.args),tex:this.tex[p.tex]||this._houseSheet(p.tex),
                        tint:p.team?team(p.tex):p.tint||this.WHITE,model:m3.multiply(world,p.m)}));
                // ...and it casts as one shape, like the building: its batches each have their own
                // tint, so merging them saved little, and each was drawn again for its shadow.
                eb.detailCasters=modelKey?this._buildingCaster(modelKey+'|dressing|'+!!building.isWonder+'|'+variant,dressed).map(buf=>({buf,mesh:buf.mesh,model:world})):null;
                if(dressing.fire){
                    const [x,y,z]=dressing.fire;
                    eb.fire=[world[0]*x+world[8]*z+world[12],world[5]*y+world[13],world[2]*x+world[10]*z+world[14]];
                }
                // Fires that belong to the building itself: on a temple's roof, in the bowls before its door.
                eb.fires=(parts.find(p=>p.fires)?.fires||[]).map(([x,y,z,size])=>[world[0]*x+world[8]*z+world[12],world[5]*y+world[13],world[2]*x+world[10]*z+world[14],size]);
                if(building.type!=='farm')eb.wear={buf:this._buf('disc',[1,18]),tex:this.tex.mote,
                    tint:this._theme==='winter'?[.38,.36,.31]:[.27,.21,.135],alpha:.26,lit:true,
                    model:m3.multiply(world,m3.multiply(m3.translation(0,.025,fp.ez+.5),m3.scaling(1.45,1,2.3)))};
                // The pole is painted from the people's own sheet too, where there is one.
                const mast = window.CardHouse && CardHouse.mast(building.civilization, building.type, building.age), [mk, ma] = mast ? ['cardHouse', [mast]] : ['cylinder', [0.07, 0.09, 2.6, 5]];
                eb.opaque.push({
                    buf: this._buf(mk, ma), mesh: this._srcMesh(mk, ma), tex: mast ? this._houseSheet('house:' + building.civilization) : this.tex.bark, tint: mast ? tint : this.WHITE,
                    model: m3.multiply(world, m3.translation(offX, (mast ? 0 : 1.3) + offY, offZ))
                });
                eb.opaque.push({
                    buf: this._buf('flag', [0.85, 0.55, 12]), mesh: this._srcMesh('flag', [0.85, 0.55, 12]), tex: this._flagTexture(building.seat,tint), tint:this.WHITE,
                    model: m3.multiply(world, m3.translation(offX + 0.45, 2.25 + offY, offZ))
                });
                eb.flagAnchor=m3.multiply(world,m3.translation(offX+.025,2.25+offY,offZ));
                eb.flagParts=[{entry:eb.opaque[eb.opaque.length-1],local:m3.translation(.425,0,0)}];
                // The badge is printed into this same fabric, on both faces.
                // Count the visible length from the entry, including plinths
                // and steps. On a town centre most of the old strip was buried.
                if (building.type !== 'farm' && !trebK) {
                    const rz = ['town_center','house','barracks','stable','archery_range','tower','academy','market','temple'].includes(building.type)
                        || (building.isWonder && parts.some(p=>p.kind==='cardHouse')) ? fp.front + 1.88 : building.isWonder ? 6.8 : 5.1;
                    const rw = building.isWonder ? 2.2 : 1.7;
                    const entryX = type === 'temple' && building.civilization === 'viking' ? -.8 : 0;
                    eb.opaque.push({
                        // Small facets follow the transition from the pad to the hillside.
                        buf: this._buf('gridPlane', [1, 8, 1]), mesh: this._srcMesh('gridPlane', [1, 8, 1]), tex: this.tex.runner, tint, noShadow: true,
                        model: m3.multiply(world, m3.multiply(m3.translation(entryX,.085,rz),m3.scaling(rw,1,3.8)))
                    });
                }
            }
            this._unsettle(building._engine);
            building._engine = eb;
            building.mesh = building.mesh && building.mesh.visible !== undefined
                ? building.mesh : { visible: true, children: [] };
            if (!building.healthBar) building.healthBar = { material: { color: { setHex: () => {} } } };
        }

        removeBuilding(building) {
            const idx = this.buildings.indexOf(building);
            if (idx > -1) this.buildings.splice(idx, 1);
            this._unsettle(building._engine);
            building._engine = null;
            building.mesh = null;
        }

        // Presentation-only 3D ghost proxies for Model View (V): reuses _composeUnit /
        // _composeBuilding + _fade (0.4) (the same visual pipeline as the Transcript Viewer),
        // without calling createUnit/createBuilding (which mint simulation handles/IDs) or
        // touching this.units / this.buildings.
        setSeatGhosts(specs) {
            if (!specs || !specs.length) {
                if (this._seatGhosts) this._seatGhosts.clear();
                return;
            }
            const prev = this._seatGhosts || new Map();
            const next = new Map();
            for (const g of specs) {
                if (!g || g.x == null || g.z == null) continue;
                const ucTag = g.underConstruction ? '|uc' + Math.round(g.buildPct || 0) : '';
                const key = g.kind + '|' + (g.owner || '') + '|' + (g.type || '') + '|' + Math.round(g.x) + ',' + Math.round(g.z) + ucTag;
                if (prev.has(key)) { next.set(key, prev.get(key)); continue; }
                const civId = g.civ || 'greek';
                const civDef = typeof getCivilization === 'function' ? getCivilization(civId) : null;
                const color = (civDef && civDef.color) || 0xffffff;
                let ent = null;
                if (g.kind === 'building') {
                    const uc = !!g.underConstruction;
                    const pct = Math.max(0, Math.min(1, (g.buildPct || 0) / 100));
                    ent = {
                        id: 'ghost_b_' + key, type: g.type, x: g.x, z: g.z,
                        owner: g.owner, civilization: civId, seat: g.seat,
                        age: g.age || 'stone', color, underConstruction: uc,
                        buildTime: 10000, buildProgress: pct * 10000,
                        isWonder: !!(civDef && civDef.wonder && civDef.wonder.id === g.type),
                        _fade: 0.62
                    };
                    this._composeBuilding(ent);
                } else {
                    const uDef = typeof getUnitDefFor === 'function' ? getUnitDefFor(civId, g.type) : null;
                    const unitType = (uDef && (uDef.type || uDef.unitType)) || (g.type === 'worker' ? 'worker' : 'infantry');
                    ent = {
                        id: 'ghost_u_' + key, type: g.type, unitType, x: g.x, z: g.z,
                        owner: g.owner, civilization: civId, seat: g.seat,
                        age: g.age || 'stone', color,
                        _appearanceId: g.id || key, _remembered:true, _fade: 0.62
                    };
                    this._composeUnit(ent);
                }
                if (ent && ent._engine) next.set(key, { kind: g.kind, ent });
            }
            this._seatGhosts = next;
        }

        // ---- presentation smoothing -------------------------------------------------
        // The simulation moves in fixed 50 ms steps (Game.stepOnce), twenty a second, while
        // frames come at the display's rate. Each step start is noted here, and a frame is
        // drawn that far between the last two steps (Game.simAlpha). Presentation only:
        // the world itself is never moved, and the analyzer, which shows recorded
        // positions, is never smoothed.
        beginSimStep() {
            const prev = this._stepFrom || (this._stepFrom = new WeakMap());
            for (const u of this.units) {
                let p = prev.get(u);
                if (!p) prev.set(u, p = { x: 0, z: 0 });
                p.x = u.x; p.z = u.z;
                p.attack = u.isAttacking ? u.attackTimer : null;
            }
        }
        // The rules' clock, as the picture has it: the match's own, or the replay's while one is
        // on the stage (b1591). The page's game stands still during a replay.
        _rulesNow() {
            if (this.replayMode && this.resimPlaying && this.replaySimNow != null) return this.replaySimNow;
            return this.game && this.game.simNow ? this.game.simNow() : 0;
        }
        // How far the rules' own clock went since the last frame (ms), between two steps as the
        // units are, and how fast it runs (ms a second): measured, so that it holds for a match
        // and for a replay at any speed. A pause or a jump is no speed.
        _workTime(tSec) {
            const w=this._workClock || (this._workClock={rate:2000});
            if(w.frame===tSec) return w;      // the second picture of the same frame
            w.frame=tSec;
            const at=this._rulesNow()-50*(1-(this._drawAlpha ?? 1));
            w.moved=at>w.at && at-w.at<1000 ? at-w.at : 0;
            if(w.moved) w.ran=tSec;
            if(w.from===undefined || at<w.at || at-w.at>=1000 || tSec-w.ran>.25) { w.from=at; w.since=w.ran=tSec; }
            else if(at-w.from>=500 && tSec>w.since) { w.rate=(at-w.from)/(tSec-w.since); w.from=at; w.since=tSec; }
            w.at=at;
            return w;
        }
        _strikePhase(u) {
            const end=u.attackTimer || 0, alpha=this._drawAlpha;
            const start=alpha<1 ? this._stepFrom?.get(u)?.attack : null;
            // A blow wraps through zero. A new target can instead reset
            // the timer, which must not look like a fast forward swing.
            const elapsed=(end-start+1000)%1000;
            return ((Number.isFinite(start) && elapsed<=51 ? start+elapsed*alpha : end)/1000)%1;
        }
        _smoothUnits(alpha) {
            const prev = this._stepFrom;
            if (!prev) return null;
            const shown = [];
            for (const u of this.units) {
                const p = prev.get(u);
                if (!p) continue;                                   // born this step
                const dx = u.x - p.x, dz = u.z - p.z;
                if (dx === 0 && dz === 0) continue;
                if (dx * dx + dz * dz > 25) continue;               // a jump, not a walk: no slide
                shown.push(u, u.x, u.z);
                u.x = p.x + dx * alpha;
                u.z = p.z + dz * alpha;
            }
            return shown;
        }
        _restoreUnits(shown) {
            for (let i = 0; i < shown.length; i += 3) { shown[i].x = shown[i + 1]; shown[i].z = shown[i + 2]; }
        }

        // A shot that follows units aims where they will be DRAWN, not where the last step
        // left them (b1315): the camera chased positions that move in jumps while the
        // picture glides between them. The shot itself is not changed.
        _aimAtDrawn(shot, alpha) {
            const prev = this._stepFrom, s = shot.follows;
            if (!prev) return shot;
            let x = 0, z = 0, n = 0;
            for (const u of (s.kind === 'ent' ? [s.ent] : s.units || [])) {
                if (!u || !(u.health > 0)) continue;
                n++;
                const p = prev.get(u);
                if (!p) continue;
                const dx = u.x - p.x, dz = u.z - p.z;
                if (dx * dx + dz * dz > 25) continue;                 // a jump, as in _smoothUnits
                x -= dx * (1 - alpha); z -= dz * (1 - alpha);
            }
            return n ? Object.assign({}, shot, { x: shot.x + x / n, z: shot.z + z / n }) : shot;
        }

        onBuildingCompleted(building) {
            if (!building) return;
            this._composeBuilding(building);
        }

        rebuildBuildingMesh(building) {
            if (!building) return;
            this._composeBuilding(building);
        }

        // ---- deaths & effects --------------------------------------------------
        _ghostFrom(entity, kind) {
            if (this._unmade) return;     // no picture is coming, and nothing would take it off the list
            const eb = entity._engine;
            if (!eb) return;
            // A unit falls in the pose it had: its bones' matrices are copied, once for all its batches.
            const pose = eb.boneMats ? eb.boneMats.slice() : null;
            const entries = (eb.drawn || eb.entries || eb.opaque || []).map(e => ({
                buf: e.buf, tex: e.tex, tint: e.tint, model: e.model, bones: e.bones ? pose : null, buildHeight: e.buildHeight, face: eb.face, mood: eb.mood
            }));
            // Which of its views it is falling in, so that the card can be given it again.
            const view = !eb.drawn || eb.drawn === eb.entries ? 'entries' : eb.drawn === eb.midEntries ? 'mid' : 'far';
            this._ghosts.push({ entity, engine: eb, view, entries, px: entity.x, pz: entity.z, kind, t: 0, dur: kind === 'unit' ? 0.9 : 1.25 });
        }

        killUnit(unit) {
            // Where someone fell the ground is churned (lived-in ground, overhaul step A3).
            if (this._occl && this._occlStrength() && !(this.replayMode && !this.resimPlaying)) { this._occl.tread(unit.x, unit.z, EngineRenderer.TREAD.fallen, 1.8); this._occl.treads++; }
            this._ghostFrom(unit, 'unit');
            this.game?.sound?.unitLost?.(unit);
            this.removeUnit(unit);
            unit.healthBar = null;
            this.spawnDust(unit.x, 0.5, unit.z, 10, 0x9a8f7a);
        }

        killBuilding(building) {
            let ruin;
            if (!building.underConstruction && building._fireBox) {
                const fb = building._fireBox;
                ruin = { timber: EngineFx.timber(building), x: building.x, z: building.z, r: Math.max(1.5, Math.min(7, Math.max(fb.ex, fb.ez))),
                    born: this.game?._environmentSeconds || 0, seed: EngineFx.seedOf(building.id || (building.x + ',' + building.z)) };
                this._rubble.push(ruin);
                if (this._rubble.length > 40) this._dropRubble(this._rubble.shift());
            }
            // Grass grows back on the preserved level plot.
            if (this._occl && this._occlStrength() && !(this.replayMode && !this.resimPlaying)) {
                const fp = building._grassFootprint;
                this._occl.tread(building.x, building.z, EngineRenderer.TREAD.ruin, (fp ? Math.max(fp.ex, fp.ez) : 5) + 1.2); this._occl.treads++;
            }
            // It comes down on itself (overhaul step A9): walls in chunks that tip inward, the
            // roof dropping onto them and breaking up (EngineFx.collapse). Where the tier has no
            // effects, for a site still being built, a farm, a Wonder of too many parts, or one
            // building more than may fall at once: it sinks into the ground as it always did.
            if (!this._breakApart(building, ruin)) {
                this._ghostFrom(building, 'building');
                this.spawnDust(building.x, 0.6, building.z, 12, ruin?.timber ? 0xb59468 : 0xb0a48e);
            }
            this.removeBuilding(building);
            building.healthBar = null;
        }

        // Called once per audible fall. Most of the sound's energy follows the
        // main contact by ~100 ms. Start it as the first quarter hits the ground.
        collapseLanding(point) {
            const here = b => b.t === 0 && (point ? b.x === point.x && b.z === point.z : b.wonder);
            const fall = this._breaks?.find(here);
            if (fall) {
                const landings = fall.pieces.map(p => p.delay + p.dur).sort((a,b) => a - b);
                return landings[Math.floor((landings.length - 1) * .25)];
            }
            // Reduced motion, construction sites and overflow use the sink animation.
            const ghost = this._ghosts?.find(g => g.kind === 'building' && g.t === 0 &&
                point && g.px === point.x && g.pz === point.z);
            return ghost ? ghost.dur * .69 : null;
        }

        _updateRubble(time) {
            for (let i = this._rubble.length - 1; i >= 0; i--) {
                const r = this._rubble[i];
                if (time < r.born || time - r.born >= EngineFx.RUBBLE_SECONDS) {
                    this._dropRubble(r);
                    this._rubble.splice(i, 1);
                } else if (r.fall) {
                    // Spread the extra uploads over the fall. If a slow frame
                    // crosses the handoff, finish before changing draw lists.
                    const settled = r.fall.t >= EngineFx.SETTLED;
                    while (r.pending.length) {
                        this._mergeDebris(r, r.pending.pop(), r.fall.world);
                        if (!settled) break;
                    }
                    if (settled) {
                        r.fall.done = true;
                        r.fall = null;
                    }
                }
            }
        }

        _dropRubble(r) {
            if (r.fall) r.fall.keep = false;
            for (const entry of r.entries || []) GLCore.deleteMeshBuffers(this.gl, entry.buf);
        }

        _clearRubble() {
            if (!this._rubble) return;
            for (const r of this._rubble) this._dropRubble(r);
            this._rubble.length = 0;
        }

        _breakApart(building, ruin) {
            const eb = building._engine;
            if (!eb || !eb.world || building.underConstruction || this._fxLevel() < 1 || typeof EngineFx === 'undefined' || !EngineFx.collapse) return false;
            // A farm is a field and a fence: there is nothing in it to come down.
            if (building.type === 'farm') return false;
            const breaks = this._breaks || (this._breaks = []);
            if (breaks.length >= EngineFx.BREAK_AT_ONCE) return false;
            // The model it was drawn with (_composeBuilding): its own, or the stand-in for a kind unknown here.
            const type = EngineBuildings.TYPES.indexOf(building.type) >= 0 ? building.type : (building.isWonder ? 'wonder' : 'house');
            const parts = EngineBuildings.parts(type, { age: building.age, civ: building.civilization });
            // The carpentry's trim does not fall (EngineFx.collapse), so it does not count (b1327).
            const structural = parts.filter(p => !p.trim).length;
            if (!structural || structural > EngineFx.BREAK_MAX_PARTS) return false;
            // What it takes to break it up the same way again (_restoreDebris).
            const made = { type, age: building.age, civ: building.civilization, world: eb.world, teamTint: eb.teamTint,
                seed: EngineFx.seedOf(building.id || (building.x + ',' + building.z)) };
            const pieces = this._debris(made, parts, ruin);
            if (!pieces) return false;
            const fp = building._grassFootprint;
            const fall = { made, pieces, wonder: !!building.isWonder, timber: EngineFx.timber(building), world: eb.world, t: 0, dust: 0, x: building.x, z: building.z, ex: fp ? fp.ex * 0.6 : 2, ez: fp ? fp.ez * 0.6 : 2 };
            breaks.push(fall);
            if (ruin) {
                ruin.made = made;
                ruin.fall = fall;
                fall.keep = true;
            }
            return true;
        }

        // Its parts cut into chunks (EngineFx.collapse), each a small mesh of its own in the
        // building's space. Keep one merged copy per material at rest. The same `made` gives
        // the same chunks. falling: false for a heap at rest, which needs only the copy.
        _debris(made, parts, ruin, falling = true) {
            const pieces = EngineFx.collapse(parts, made.seed, (kind, args) => EngineMesh[kind](...args));
            if (!pieces.length) return null;
            const groups = ruin ? new Map() : null;
            if (ruin) ruin.entries = [];
            for (const piece of pieces) {
                const p = piece.p;
                piece.entry = { buf: falling ? GLCore.createMeshBuffers(this.gl, piece.mesh) : null, tex: this.tex[p.tex] || this._houseSheet(p.tex) || this.tex.white, tint: p.team ? made.teamTint : (p.tint || this.WHITE) };
                piece.m = new Float32Array(16);
                const m = EngineFx.seatDebris(piece);
                if (ruin) {
                    const tex = piece.entry.tex;
                    let group = groups.get(tex);
                    const n = piece.mesh.positions.length / 3;
                    if (!group || group.vertices + n > 65535) {
                        if (group) this._mergeDebris(ruin, group, made.world);
                        group = { tex, tint: tex._mat === 9.25 ? made.teamTint : [0.61, 0.55, 0.49], material: tex._mat === 9.25 ? 9.28 : 0, items: [], vertices: 0 };      // 9.28: a card building's own colours, sooty
                        groups.set(tex, group);
                    }
                    group.vertices += n;
                    // The moving piece overwrites its matrix every frame.
                    group.items.push({ mesh: piece.mesh, m: m.slice() });
                    piece.soot = group.tint;
                    piece.color = new Float32Array(3);
                }
                piece.mesh = null;
            }
            if (ruin) ruin.pending = Array.from(groups.values());
            return pieces;
        }

        _mergeDebris(ruin, group, model) {
            const buf = GLCore.createMeshBuffers(this.gl, EngineMesh.mergeMeshes(group.items));
            ruin.entries.push({ buf, model, tex: group.tex, tint: group.tint, material: group.material });
        }

        // The chunks of collapsing buildings are meshes of their own: given back when a heap
        // has faded, when a match ends and when the scene is cleared.
        _dropBreak(b) { for (const piece of b.pieces) { GLCore.deleteMeshBuffers(this.gl, piece.entry.buf); piece.entry.buf = null; } }

        spawnProjectile(from, to, kind, shooter, timing) {
            if (this.game?.sound) this.game.sound.projectile(from, kind, shooter);
            let p = this._projectiles.find(q => !q.active);
            if (!p) {
                if (this._projectiles.length >= 64) return;
                p = {};
                this._projectiles.push(p);
            }
            const dist = Math.hypot(to.x - from.x, to.z - from.z);
            if (kind === 'boulder') {
                // A trebuchet's stone (b1110): a round boulder on a high arc, let go near the
                // top of the arm's swing (_siegePose), flown on the rules' clock -- it lands
                // on the tick its damage does (game.landBoulders), and stops when paused.
                Object.assign(p, { active: true, t: 0, dur: 1, wait: 0,
                    simRelease: timing ? timing.releaseAt : null, simLand: timing ? timing.landAt : null,
                    sx: from.x, sy: from.y, sz: from.z, tx: to.x, ty: to.y, tz: to.z, arc: 5 + dist * 0.12,
                    tint: [0.55, 0.53, 0.5], scale: 0.55, fire: false, round: true });
                return;
            }
            // What it is goes by who lets it go (build 1539). The rules say 'arrow' for every
            // soldier's shot and 'stone' for a tower's, and a tower shoots arrows as well.
            const by = kind === 'fireArrow' ? null : EngineRenderer.SHOTS[shooter?.type];
            // It leaves the bow and not the archer's middle, and climbs the higher the farther it has to go.
            // A tower's leaves the opening of its gallery: the rules know one height for all towers,
            // and in most of them that is inside the roof (build 1581).
            const tower = kind === 'stone' && (this.buildings || []).find(b => b.type === 'tower' && b.x === from.x && b.z === from.z);
            const gallery = tower && window.CardHouse ? CardHouse.gallery(tower.civilization, 'tower', tower.age) : null;
            const lead = shooter ? Math.min(.8, dist * .3) / (dist || 1) : gallery ? Math.min(.4, gallery[1] * BSCALE / (Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z)) || 1)) : 0;   // a gallery is square
            Object.assign(p, {
                active: true, wait: 0, round: false, t: 0, dur: Math.max(0.16, dist / 42),
                sx: from.x + (to.x - from.x) * lead, sy: shooter?._engine?.figure ? 1.15 : gallery ? gallery[0] * BSCALE : from.y, sz: from.z + (to.z - from.z) * lead, tx: to.x, ty: to.y, tz: to.z,
                arc: Math.max(.35, Math.min(3, dist * .15)), what: by || 'arrow', trail: 0,
                tint: this.WHITE, scale: 1,
                fire: kind === 'fireArrow'   // Fire Arrows: a flame rides the tip
            });
        }

        // The damage wave's own cooldown: one per ~35-unit cell per second. Every hit asks
        // for one (flashHit, below); game.notifyCombat still calls in on its 5 s rules-side
        // gate, and both pass through here, so the two never double up. Kept in the renderer
        // because it is presentation only -- in game.js it would move the rules hash.
        static get DAMAGE_PING_COOLDOWN_MS() { return 1000; }
        // One colour for whatever is picked -- a unit, a building, a resource node (b1037):
        // pale yellow. The green it used to be is a seat's colour.
        static get SELECT_TINT() { return [1, 0.93, 0.62]; }
        // Snap the mesh, never the hit. Match the spacing and diagonals of
        // settledGround so the existing vertex shader follows every grade.
        // Leave half a cell for snapping and share buffers in eight-cell steps.
        _terrainAlarm(x, z, outer, inner, fade) {
            const step = this._land.step;
            const cx = Math.round(x / step) * step, cz = Math.round(z / step) * step;
            const cells = 8 * Math.ceil((outer / step + 0.5) / 4);
            const width = cells * step;
            return {
                buf: this._buf('gridPlane', [width, cells, width]),
                model: M().translation(cx, 0.16, cz),
                uvOff: [cx - x - width / 2, cz - z - width / 2],
                material: 9, tex: this.tex.mote, tint: [1 / outer, 1 / inner, 1],
                alpha: fade, additive: true
            };
        }

        // 0 at a camera height (halfH) of range[0] and below, 1 from range[1] up, eased between.
        _rise(range) {
            const t = Math.max(0, Math.min(1, (this._halfH - range[0]) / (range[1] - range[0])));
            return t * t * (3 - 2 * t);
        }

        // The light a house throws on the ground at night, seen from above (build 1488): drawn
        // like the alarm, on the land's own grid, so that no hill cuts it off. Material 9 with
        // a third tint of 2 is the warm one. A field has no lamp.
        _villagePool(b, strength) {
            const V = EngineRenderer.VILLAGE_POOL, g = b._grassFootprint;
            const alpha = strength * (b.isWonder ? V.town_center : V[b.type] ?? V.other);
            if (!(alpha > .01)) return null;
            const w = Math.max(g.ex, g.ez) + 1.6, e = this._terrainAlarm(b.x, b.z, w * 2.9, w * 1.6, alpha);
            e.tint[2] = 2;
            return e;
        }

        spawnBattleRing(x, z) {
            const cells = this._pingCells || (this._pingCells = new Map());
            const key = Math.round(x / 35) + ':' + Math.round(z / 35), now = performance.now();
            if (now - (cells.get(key) ?? -Infinity) < EngineRenderer.DAMAGE_PING_COOLDOWN_MS) return;
            cells.set(key, now);
            if (cells.size > 256) for (const [k, t] of cells) if (now - t > 5000) cells.delete(k);
            let r = this._rings.find(q => !q.active);
            if (!r) {
                if (this._rings.length >= 12) return;
                r = {};
                this._rings.push(r);
            }
            // A ping on a building (it is placed at the target) starts at the walls and runs
            // out from there; from the centre, the first half of the wave was inside them.
            const b = this.buildings.find(q => q.health > 0 && Math.abs(q.x - x) < 0.5 && Math.abs(q.z - z) < 0.5);
            const fp = b && b._grassFootprint, r0 = fp ? Math.max(fp.ex, fp.ez) : 4;
            Object.assign(r, { active: true, t: 0, dur: 2.4, x, z, r0 });   // the age-up wave's length
        }

        flashHit(entity) {
            if (!entity) return;
            const now = performance.now();
            // Limit repeated bursts during a melee to ten per second per target.
            if (this._fxLevel() > 0 && !(now < entity._sparkUntil) && !this._cull(entity.x, entity.z, 4)) {
                const P = this._fx(), fp = entity._grassFootprint;
                entity._sparkUntil = now + 100;
                if (P && fp) {
                    const hit = EngineFx.wallHit(entity, this._yaw || 0);
                    hit.timber = EngineFx.timber(entity);
                    EngineFx.sparks(P, hit.x, hit.y, hit.z, true, hit);
                } else if (P) EngineFx.sparks(P, entity.x, 1.0, entity.z, false);
            }
            entity._flashUntil = now + 130;
            this.spawnBattleRing(entity.x, entity.z);   // a hit is a damage wave, within its cooldown
        }

        // The particles of this renderer (EngineFx.Particles, overhaul step A9): made when the
        // first is wanted. null where the effects file is not loaded.
        _fx() {
            if (this._particles === undefined) this._particles = typeof EngineFx !== 'undefined' && EngineFx.Particles ? new EngineFx.Particles() : null;
            return this._particles;
        }
        // What this tier draws of the new effects (EngineFx.level): 0 none of them.
        _fxLevel() { return typeof EngineFx !== 'undefined' && EngineFx.level ? EngineFx.level(this.graphicsQuality, this._reducedMotion) : 0; }

        // A burst of dust: N motes scattering under gravity. On every tier, as it always was;
        // particles since build 1206 (a burst was a draw a mote).
        spawnDust(x, y, z, count, color) {
            const P = this._fx();
            if (P) EngineFx.burst(P, x, y, z, Math.min(24, count || 24), this._tintOf(color == null ? 0xb0a48e : color));
        }

        resetEffects() {
            this._projectiles.forEach(p => { p.active = false; });
            this._rings.forEach(r => { r.active = false; });
            if (this._particles) this._particles.clear();
            this._ghosts = [];
            if (this._breaks) for (const b of this._breaks) this._dropBreak(b);
            this._breaks = [];
            this._clearRubble();
        }

        clearScene() {
            if(this._fireSprites){this._fireSprites.dispose(this.gl);this._fireSprites=null;}
            this._resetPlots();
            this.selectedNode = null;
            if(this._flagTextures){this._flagTextures.forEach(tex=>this.gl.deleteTexture(tex));this._flagTextures.clear();}
            this.resetEffects();
            this.units.forEach(u => { u._engine = null; u.mesh = null; });
            this.buildings.forEach(b => { b._engine = null; b.mesh = null; });
            this._freePages(this._stillPages); this._stillPages = null;
            this.units = [];
            this.buildings = [];
            this.deselectAll();
            this.removeBuildingPreview();
            this.isPlacingBuilding = false;
        }

        // ---- selection ---------------------------------------------------------
        selectUnit(unit) {
            this.selectedUnits.forEach(u => { u.selected = false; });
            this.selectedUnits = [unit];
            unit.selected = true;
        }

        selectMultipleUnits(units) {
            this.selectedUnits.forEach(u => { u.selected = false; });
            this.selectedUnits = units;
            units.forEach(u => { u.selected = true; });
        }

        deselectAll() {
            this.selectedUnits.forEach(u => { u.selected = false; });
            this.selectedUnits = [];
            this.buildings.forEach(b => { b.selected = false; });
        }

        showSelectionBox(x1, y1, x2, y2) {
            if (!this._marqueeEl) {
                const el = document.createElement('div');
                el.className = 'selection-marquee';
                this.container.appendChild(el);
                this._marqueeEl = el;
            }
            const el = this._marqueeEl;
            el.style.left = Math.min(x1, x2) + 'px';
            el.style.top = Math.min(y1, y2) + 'px';
            el.style.width = Math.abs(x2 - x1) + 'px';
            el.style.height = Math.abs(y2 - y1) + 'px';
            el.style.display = 'block';
        }

        hideSelectionBox() {
            if (this._marqueeEl) this._marqueeEl.style.display = 'none';
        }

        // ---- picking (perspective ray onto the visible ground) -----------------------
        worldToScreen(x, y, z) {
            if (this._land) y += this._land.at(x,z);
            const c = this._cam || this._computeCam();
            const v = c.view;
            const vx = v[0] * x + v[4] * y + v[8] * z + v[12];
            const vy = v[1] * x + v[5] * y + v[9] * z + v[13];
            const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
            if (vz > -0.5) return null; // behind the eye
            const ndcX = (vx / -vz) / (c.tanHalf * c.aspect);
            const ndcY = (vy / -vz) / c.tanHalf;
            return {
                x: (ndcX + 1) / 2 * this.canvas.clientWidth,
                y: (1 - ndcY) / 2 * this.canvas.clientHeight
            };
        }

        // A point behind the eye has no place on screen, but it has a direction: behind
        // the viewer is below the view, to the left or right as it lies. Returned far
        // below the bottom edge on that side, for anything that pins a label to the edge
        // (the intent bubbles). Drawing still uses worldToScreen, which says null.
        offscreenDirection(x, y, z) {
            if (this._land) y += this._land.at(x,z);
            const c = this._cam || this._computeCam();
            const v = c.view;
            const vx = v[0] * x + v[4] * y + v[8] * z + v[12];
            const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
            const ndcX = Math.max(-1.5, Math.min(1.5, (vx / Math.max(0.5, Math.abs(vz))) / (c.tanHalf * c.aspect)));
            return { x: (ndcX + 1) / 2 * this.canvas.clientWidth, y: this.canvas.clientHeight * 3 };
        }

        getWorldPositionFromScreen(screenX, screenY) {
            const c = this._cam || this._computeCam();
            const rect = this.canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            const nx = ((screenX - rect.left) / rect.width) * 2 - 1;
            const ny = -((screenY - rect.top) / rect.height) * 2 + 1;
            // ray from the eye through the pixel
            const kx = nx * c.tanHalf * c.aspect, ky = ny * c.tanHalf;
            let dx = c.dir[0] + c.right[0] * kx + c.up[0] * ky;
            let dy = c.dir[1] + c.right[1] * kx + c.up[1] * ky;
            let dz = c.dir[2] + c.right[2] * kx + c.up[2] * ky;
            if (dy > -0.005) return null; // looking at/above the horizon
            const t = this._land ? this._land.hit(c.eye, dx, dy, dz) : -c.eye[1] / dy;
            const x = c.eye[0] + dx * t, z = c.eye[2] + dz * t;
            const half = (this.terrain ? this.terrain.size : 800) / 2 + 90;
            if (x < -half || x > half || z < -half || z > half) return null;
            return { x, z };
        }

        getUnitsAtPosition(x, z, radius = 2, owner = null) {
            return this.units.filter(unit => {
                const dist = Math.hypot(unit.x - x, unit.z - z);
                if (dist >= radius) return false;
                if (owner && unit.owner !== owner) return false;
                return true;
            });
        }

        unitClickRadius(unit) {
            const widths = { cavalry: 1.6, infantry: 1.2, ranged: 1.1, support: 1.1, worker: 1.0 };
            const w = widths[unit.unitType] || widths[unit.type] || 1.1;
            return Math.max(2.0, w * 2);
        }

        // minRadius widens the target without changing what a unit IS. The click
        // radius is a world measurement -- it has to be, it is drawn from the unit's own
        // size -- but that means how big it is ON SCREEN depends entirely on the zoom.
        // Callers that know the zoom can pass a floor here; existing callers pass
        // nothing and get exactly what they always did.
        pickUnitAt(x, z, owner = null, minRadius = 0) {
            let best = null, bestDist = Infinity;
            this.units.forEach(unit => {
                if (owner && unit.owner !== owner) return;
                if (unit.health <= 0) return;
                const dist = Math.hypot(unit.x - x, unit.z - z);
                if (dist <= Math.max(this.unitClickRadius(unit), minRadius) && dist < bestDist) {
                    bestDist = dist;
                    best = unit;
                }
            });
            return best;
        }

        getBuildingsAtPosition(x, z, radius = 3, owner = null) {
            return this.buildings.filter(building => {
                const dist = Math.hypot(building.x - x, building.z - z);
                if (dist >= radius) return false;
                if (owner && building.owner !== owner) return false;
                return true;
            });
        }

        // ---- building preview ----------------------------------------------------
        showBuildingPreview(buildingType, x, z) {
            this.removeBuildingPreview();
            let def = BUILDING_DEFS[buildingType];
            let isWonder = false;
            if (!def && this.game && this.game.player) {
                const civ = getCivilization(this.game.player.civilization);
                def = (civ?.uniqueBuildings || []).find(b => b.id === buildingType);
                isWonder = def && def.type === 'wonder';
            }
            if (!def) return;
            this.buildingPreview = { type: buildingType, x, z, big: isWonder, valid: true };
        }

        updateBuildingPreview(x, z) {
            if (this.buildingPreview && this.isPlacingBuilding) {
                this.buildingPreview.x = x;
                this.buildingPreview.z = z;
                this.buildingPreview.valid = this.isValidBuildingPosition(x, z, this.placingBuildingType);
            }
        }

        removeBuildingPreview() {
            this.buildingPreview = null;
        }

        isValidBuildingPosition(x, z, buildingType) {
            let def = BUILDING_DEFS[buildingType];
            if (!def && this.game && this.game.player) {
                const civ = getCivilization(this.game.player.civilization);
                def = (civ?.uniqueBuildings || []).find(b => b.id === buildingType);
            }
            if (!def) return false;
            const halfSize = (this.terrain ? this.terrain.size : 800) / 2 - 5;
            if (x < -halfSize || x > halfSize || z < -halfSize || z > halfSize) return false;
            const isWonder = def.type === 'wonder';
            for (const building of this.buildings) {
                const dist = Math.hypot(building.x - x, building.z - z);
                const base = (building.type === 'town_center' || building.isWonder) ? 11 : 9;
                // The rules' gap when they are loaded (Game.buildingGap: Wonders and
                // tower spacing); the plain one where they are not.
                const need = (typeof Game !== 'undefined' && Game.buildingGap) ? Game.buildingGap(base, buildingType, isWonder, building) : base;
                if (dist < need) return false;
            }
            if (this.game && typeof this.game.isTooCloseToResource === 'function') {
                if (this.game.isTooCloseToResource(x, z, buildingType, isWonder)) return false;
            } else if (this.terrain && this.terrain.resources) {
                for (const resource of this.terrain.resources) {
                    if (Math.hypot(resource.x - x, resource.z - z) < (isWonder ? 9.5 : 8)) return false;
                }
            }
            return true;
        }

        // ---- input: spectator navigation / campaign selection and navigation ----
        isEditableTarget(el) {
            if (!el) return false;
            const tag = el.tagName;
            return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
        }

        onKeyDown(event) {
            if (this.isEditableTarget(event.target)) { this.keysPressed = {}; return; }
            this.keysPressed[event.key.toLowerCase()] = true;
        }

        onKeyUp(event) {
            this.keysPressed[event.key.toLowerCase()] = false;
        }

        updatePointerCursor() {
            if(this.canvas && this.canvas.style) this.canvas.style.cursor=
                this._panDrag && this._panDrag.moved ? 'grabbing' : (this._spectating() || this.panMode ? 'grab' : '');
        }

        cancelPointerGesture() {
            this._clearHold();
            this._panDrag=null; this._rotateDrag=null; this._pinch=null;
            this._coordHold=false; this._touchCommandReady=false;
            this.keysPressed={};
            if(typeof game!=='undefined' && game && game.inputManager) game.inputManager.cancelGesture();
            this.updatePointerCursor();
        }

        _manualPan(dx,dy) {
            ++this._cameraMoveId; // an outstanding focus/overview tween cannot pull back
            const wpp=(2*this._halfH)/(this.canvas.clientHeight||1);
            const cy=Math.cos(this._yaw),sy=Math.sin(this._yaw);
            const right=-dx*wpp,forward=dy*wpp/Math.max(.17,Math.sin(this._pitch));
            this.cameraTarget.x+=right*cy-forward*sy;
            this.cameraTarget.z-=right*sy+forward*cy;
            this._clampTarget();
        }

        onCanvasMouseDown(event) {
            if(Date.now()<(this._ignoreMouseUntil||0)) return;
            const spectator=this._spectating();
            if(event.button===1) {
                if(typeof game!=='undefined' && game && game.disableActionCam) game.disableActionCam();
                this._rotateDrag={x:event.clientX,y:event.clientY};
                event.preventDefault();
            } else if((event.button===0 && (spectator || this.panMode)) || (event.button===2 && !spectator)) {
                // Who is under the pointer NOW: by the release somebody walking has walked on.
                this._panDrag={x:event.clientX,y:event.clientY,ox:event.clientX,oy:event.clientY,
                    moved:false,button:event.button,spectator,
                    hit:event.button===0 && spectator && !this.replayMode ? this.pickAt(event.clientX,event.clientY) : null};
                event.preventDefault();
            }
            this.updatePointerCursor();
        }

        onCanvasMouseMove(event) {
            if(Date.now()<(this._ignoreMouseUntil||0)) return;
            if(this._rotateDrag) {
                const dx=event.clientX-this._rotateDrag.x,dy=event.clientY-this._rotateDrag.y;
                this._rotateDrag={x:event.clientX,y:event.clientY};
                this._yaw-=dx*.006;
                this._pitch=Math.max(5*Math.PI/180,Math.min(89*Math.PI/180,this._pitch+dy*.004));
                return;
            }
            const pd=this._panDrag;
            if(!pd) return;
            if(pd.spectator!==this._spectating()) { this.cancelPointerGesture(); return; }
            if(!pd.moved) {
                if(Math.hypot(event.clientX-pd.ox,event.clientY-pd.oy)<5) return;
                pd.moved=true;
                if(typeof game!=='undefined' && game && game.disableActionCam) game.disableActionCam();
            }
            this._manualPan(event.clientX-pd.x,event.clientY-pd.y);
            pd.x=event.clientX;pd.y=event.clientY;
            this.updatePointerCursor();
        }

        onCanvasMouseUp(event) {
            const pd=this._panDrag;
            if(pd && event.button!==pd.button) return;
            this._panDrag=null;this._rotateDrag=null;
            this.updatePointerCursor();
            const onCanvas=!event.target || event.target===this.canvas;
            if(pd && !pd.moved && Math.hypot(event.clientX-pd.ox,event.clientY-pd.oy)<5
                && onCanvas && pd.button===0 && pd.spectator && this._spectating()
                && game.inputManager) {
                // Replay's viewport owns mouse picking, avoiding a duplicate pick.
                if(!this.replayMode) game.inputManager.inspect(pd.hit);
            } else if(pd && !pd.moved && pd.button===0 && !pd.spectator && !this._spectating()
                && onCanvas && Math.hypot(event.clientX-pd.ox,event.clientY-pd.oy)<5
                && typeof game!=='undefined' && game && game.inputManager) {
                // The hand tool changes drags, not ordinary unit/building clicks.
                game.inputManager.touchAction(event.clientX,event.clientY);
            }
        }

        onCanvasWheel(e) {
            e.preventDefault();
            // Manual zoom is a manual camera action — hand control back to the user.
            if (typeof game !== 'undefined' && game && game.spectatorMode && game.disableActionCam) game.disableActionCam();
            const factor = e.deltaY > 0 ? 1.12 : (1 / 1.12);
            this._halfH = Math.max(MIN_HALF, Math.min(maxHalf(), this._halfH * factor));
        }

        // What is under the pointer: { kind: 'unit' | 'building' | 'node', ent } or null (pick.js).
        pickAt(clientX, clientY, options) {
            return window.EnginePick ? window.EnginePick.at(this, clientX, clientY, options) : null;
        }

        // One finger pans in either mode, tap inspects/selects. A stationary
        // campaign hold arms a command, committed only on release. Multitouch,
        // movement, cancellation and leaving the screen discard that command.
        _spectating() {
            return !!(typeof game !== 'undefined' && game && game.spectatorMode);
        }

        _touchPair(e) {
            const a = e.touches[0], b = e.touches[1];
            const dx = b.clientX - a.clientX, dy = b.clientY - a.clientY;
            return {
                cx: (a.clientX + b.clientX) / 2, cy: (a.clientY + b.clientY) / 2,
                dist: Math.hypot(dx, dy), angle: Math.atan2(dy, dx),
                twist: 0, twistOn: false, tilt: 0, tiltOn: false
            };
        }

        _clearHold() {
            if (this._holdTimer) { clearTimeout(this._holdTimer); this._holdTimer = null; }
        }

        onCanvasTouchStart(e) {
            e.preventDefault();
            this._ignoreMouseUntil=Date.now()+800;
            this._touchSpectator=this._spectating();
            this._touchCommandReady=false;
            this._coordHold=false;
            if(typeof game!=='undefined' && game && game.inputManager) game.inputManager.cancelGesture();
            this._clearHold();
            if (e.touches.length === 1) {
                const x = e.touches[0].clientX, y = e.touches[0].clientY;
                this._pinch = null;
                this._panDrag = { x, y, ox: x, oy: y, moved: false,
                    hit: this._touchSpectator && !this.replayMode ? this.pickAt(x, y, { touch: true }) : null };
                // A finger that stays put reads as holding the right button. Cancelled
                // by the first real movement, so a pan never waits on the timer.
                this._holdTimer = setTimeout(() => {
                    this._holdTimer = null;
                    if (!this._panDrag || this._panDrag.moved) return;
                    if(this._spectating()) {
                        this._coordHold=true;
                        if(game.inputManager) game.inputManager.showCoordFlag(x,y);
                    } else {
                        this._touchCommandReady=true;
                    }
                }, 450);
            } else {
                // Re-seeded on every extra finger, so a third one landing cannot leave
                // the pair measuring from where two other fingers used to be.
                this._panDrag = null;
                this._pinch = this._touchPair(e);
                if (game.disableActionCam) game.disableActionCam();
            }
        }

        onCanvasTouchMove(e) {
            if(this._touchSpectator!==this._spectating()) { this.cancelPointerGesture(); return; }
            e.preventDefault();
            this._ignoreMouseUntil=Date.now()+800;
            if (this._pinch && e.touches.length >= 2) {
                const p = this._pinch, now = this._touchPair(e);
                if (p.dist > 0 && now.dist > 0) {
                    this._halfH = Math.max(MIN_HALF, Math.min(maxHalf(), this._halfH * (p.dist / now.dist)));
                }
                // Turning and tilting each stay locked until the gesture clearly asks
                // for them. Two fingers are never perfectly steady, so without the
                // locks a plain pinch walks the map a degree at a time and the north
                // you had is quietly gone with nothing to blame.
                let da = now.angle - p.angle;
                if (da > Math.PI) da -= 2 * Math.PI;
                else if (da < -Math.PI) da += 2 * Math.PI;
                now.twist = p.twist + da;
                now.twistOn = p.twistOn || Math.abs(now.twist) > 0.12;   // about 7 degrees
                if (now.twistOn) this._yaw -= da;                        // same sign as middle-drag
                const dy = now.cy - p.cy;
                now.tilt = p.tilt + dy;
                now.tiltOn = p.tiltOn || Math.abs(now.tilt) > 18;        // pixels
                if (now.tiltOn) {
                    this._pitch = Math.max(5 * Math.PI / 180,
                        Math.min(89 * Math.PI / 180, this._pitch + dy * 0.004));
                }
                this._pinch = now;
                return;
            }
            if (!this._panDrag || e.touches.length !== 1) return;
            const x = e.touches[0].clientX, y = e.touches[0].clientY;
            if (this._coordHold) {   // the flag follows the finger; no pan while it is up
                if (game.inputManager) game.inputManager.showCoordFlag(x, y);
                return;
            }
            if (!this._panDrag.moved) {
                // 8px, not the mouse's 5: a fingertip is wider than a cursor and a tap
                // meant as a pick drifts more than a click does.
                if (Math.hypot(x - this._panDrag.ox, y - this._panDrag.oy) < 8) return;
                this._panDrag.moved = true;
                this._touchCommandReady=false;
                this._clearHold();
                if (game.disableActionCam) game.disableActionCam();
            }
            const dx = x - this._panDrag.x, dy = y - this._panDrag.y;
            this._panDrag.x = x; this._panDrag.y = y;
            this._manualPan(dx,dy);
            this.updatePointerCursor();
        }

        onCanvasTouchEnd(e) {
            if(this._touchSpectator!==this._spectating()) { this.cancelPointerGesture(); return; }
            e.preventDefault();
            this._ignoreMouseUntil=Date.now()+800;
            this._clearHold();
            // Read BEFORE clearing: a long press ends with a finger that never moved,
            // which is the same shape as a tap, and would otherwise also inspect.
            const wasCoord = this._coordHold;
            if (wasCoord) {
                this._coordHold = false;
                if (game.inputManager) game.inputManager.hideCoordFlag();
            }
            const pd = this._panDrag;
            if (e.touches.length === 0) {
                this._panDrag = null;
                this._pinch = null;
                const released=e.changedTouches && e.changedTouches[0];
                const x=released?released.clientX:(pd?pd.x:0), y=released?released.clientY:(pd?pd.y:0);
                if (pd && !pd.moved && !wasCoord && Math.hypot(x-pd.ox,y-pd.oy)<8) {
                    // The analyzer owns picking on its own screen, through anPickAt.
                    // But anPickAt is reached
                    // from mousedown/mouseup on #anViewport, and this handler cancels the
                    // synthetic mouse events those rely on. So a tap on the replay board
                    // fell into the gap between the two: the renderer would not pick, and
                    // the analyzer never heard. Same delegation, made explicit.
                    const an = document.getElementById('analyzeScreen');
                    if (an && an.classList.contains('active')) {
                        if (game.ui && game.ui.anPickAt) game.ui.anPickAt(pd.ox, pd.oy);
                    } else if(this._spectating() && game.inputManager) {
                        game.inputManager.inspect(pd.hit);
                    } else if(game.inputManager) {
                        game.inputManager.touchAction(x,y,this._touchCommandReady);
                    }
                }
                this._touchCommandReady=false;
                this.updatePointerCursor();
            } else if (e.touches.length === 1) {
                this._touchCommandReady=false;
                // One of two lifted: carry on panning from where the remaining finger
                // is, rather than jumping the map by the gap between them.
                const t = e.touches[0];
                this._pinch = null;
                this._panDrag = { x: t.clientX, y: t.clientY, ox: t.clientX, oy: t.clientY, moved: true };
            } else {
                this._pinch = this._touchPair(e);
            }
        }

        updateCamera(deltaTime) {
            const speed = this.cameraPanSpeed * deltaTime / 16 * Math.max(0.6, this._halfH / 38);
            const keys = this.keysPressed;
            const fwd = ((keys['w'] || keys['arrowup']) ? 1 : 0) - ((keys['s'] || keys['arrowdown']) ? 1 : 0);
            const right = ((keys['d'] || keys['arrowright']) ? 1 : 0) - ((keys['a'] || keys['arrowleft']) ? 1 : 0);
            if (fwd || right) {
                const cy = Math.cos(this._yaw), sy = Math.sin(this._yaw);
                this.cameraTarget.x += (right * cy - fwd * sy) * speed;
                this.cameraTarget.z += (-right * sy - fwd * cy) * speed;
            }
        }

        // ---- per-frame ------------------------------------------------------------
        // The engine draws entities from their live x/z each frame, so these are
        // API-compat no-ops (the old renderer moved THREE meshes here).
        updateUnitPosition() {}
        updateBuildingPosition() {}
        updateHealthBars() { /* bars are assembled per frame in _assembleFrame */ }

        // Exact frustum test in VIEW space (the old screen-space estimate treated
        // the visible ground as a rectangle at the target distance — but the
        // perspective frustum on the ground is a trapezoid, so objects near the
        // screen edges popped in and out while panning). margin is world units;
        // the bottom edge gets extra headroom because a tall object's top can
        // lean into view while its ground point is already below the frustum.
        _cull(x, z, margin) {
            // Asked before the first frame too: the rules flash a hit as it lands
            // (flashHit), and a blow in the first tick found no camera here and threw,
            // inside the rules' own step.
            const c = this._cam || this._computeCam();
            const v = c.view;
            const y = this._land ? this._land.at(x,z) : 0;
            const vx = v[0] * x + v[4] * y + v[8] * z + v[12];
            const vy = v[1] * x + v[5] * y + v[9] * z + v[13];
            const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
            // Out of the picture only if ALL of it is: the point with its margin about it.
            // The depth test asked about the point alone (build 1216: asp67 saw workers
            // in close-up harvesting nothing). Resources are drawn in blocks 64 units
            // across, asked about by their middle with a margin of some 59; a close-up
            // stands 20 units from its subject, so the middle of the subject's own block
            // lay behind the eye more often than not, and the block went with its trees.
            const near = c.near ?? 2;
            if (vz - margin > -near) return true;     // entirely before the near plane
            // How far out the picture reaches at the far side of the margin.
            const d = Math.max(0, -vz) + (vz > -near - margin ? margin : 0);
            if (Math.abs(vx) > d * c.tanHalf * c.aspect + margin) return true;
            if (vy > d * c.tanHalf + margin) return true;             // above the top edge
            if (vy < -(d * c.tanHalf) - margin - 14) return true;     // below, +14 tall-object headroom
            return false;
        }

        _barColor(pct) {
            return pct > 0.6 ? [0.18, 0.85, 0.25] : (pct > 0.3 ? [0.95, 0.82, 0.2] : [0.9, 0.25, 0.2]);
        }

        // When the seats change -- a match starts and its seats arrive one by one, or the
        // analyzer shows another recording -- a civilization can become shared or stop
        // being so. Everything is re-tinted once then, never per frame.
        _refreshIdentity() {
            if (!window.WarIdentity) return;
            // A logo arriving, changing or being switched off is the same: new cloth for everyone.
            const sig = WarIdentity.seats().map(s => s.id + ':' + s.civ + ':' + s.seat + ':' + this._logoKey(s.seat)).join('|');
            if (sig === this._identitySig) return;
            const first = this._identitySig === undefined;
            this._identitySig = sig;
            if (first) return;
            for (const u of [...this.units]) if (u._engine) this.addUnit(u);
            for (const b of this.buildings) if (b._engine) this._composeBuilding(b);
        }

        // One absolute altitude per leg. The cubic ends join the straight
        // middle with zero slope and curvature. Sample at most half a cell
        // apart so a ridge between the endpoints also contributes clearance.
        _intentRoute(x,z,ux,uz,span) {
            const land = this._land;
            const ground = s => land ? land.at(x+ux*s,z+uz*s) : 0;
            const start = ground(0), end = ground(span);
            let peak = Math.max(start,end);
            if (land) {
                const count = Math.ceil(2*span/land.step);
                for (let i=1;i<count;i++) peak = Math.max(peak,ground(span*i/count));
            }
            const ramp = Math.min(28,span*.31);
            const level = peak + Math.min(10, Math.max(1.8,span*.092));
            return s => {
                const u = Math.max(0,1-Math.min(s,span-s)/ramp);
                return .16 + level + ((s < span/2 ? start : end)-level)*u*u*u;
            };
        }

        // Builds the lists one picture is drawn from. With a second picture (secondView) it
        // runs twice in a frame, once per camera, and the world must not move twice: what
        // ages on its own (falling ghosts, dust, shots in flight, rings) ages in the main
        // picture's run only, and a unit or building turns in whichever run reaches it first.
        _assembleFrame(tSec, dt, bb) {
            this._refreshIdentity();
            const m3 = M();
            // fm: this frame's scratch matrices (M3D.scratch), for what goes into the draw
            // lists and is gone after the draw. m3 still makes the ones that are kept: a
            // flag's (a falling building's ghost holds on to it), the
            // damage rings'. A unit's own are written into storage the unit keeps.
            const fm = this._fm || (this._fm = m3.scratch());
            const dl = this._dl;
            dl.opaque.length = 0; dl.blended.length = 0; dl.bars.length = 0;
            (dl.casters || (dl.casters = [])).length = 0;
            (dl.photos || (dl.photos = [])).length = 0;
            (dl.late || (dl.late = [])).length = 0;
            // The second picture is built first and stamps with the number the main run takes next.
            const inset = !!this._insetPass, frameDt = dt;
            const frameNo = inset ? (this._frameNo || 0) + 1 : (this._frameNo = (this._frameNo || 0) + 1);
            const once = e => { if (e.frameNo === frameNo) return 0; e.frameNo = frameNo; return frameDt; };
            if (inset) dt = 0;
            const now = performance.now();
            const UNIT_FLASH = [1, 0.28, 0.22];
            // Of a figure only the seat's cloth takes a tint, and a blue man in red cloth has changed
            // sides. A blow lights up his own colour instead.
            const HIT = e => e.hit || (e.hit = e.tint.map(c => Math.min(1, c * 0.82 + 0.15)));
            const FLASH = [1.18, 0.80, 0.59];
            const quad = this._buf('quad', [1, 1]);
            const ringBuf = this._buf('disc', [1, 22]);
            const barAnchor = (x,y,z,lift) => fm.multiply(fm.translation(x+lift*bb[4], y+lift*bb[5], z+lift*bb[6]), bb);
            const pushBar = (x, y, z, w, pct, tint, lift=0) => {
                const anchor = barAnchor(x,y,z,lift);
                // Both halves of a screen-facing bar share one ground anchor.
                const foundation = this._land ? this._land.at(x,z) : -1;
                dl.bars.push({ foundation, buf: quad, tex: this.tex.white, tint: [0.06, 0.07, 0.09], model: fm.multiply(anchor, fm.scaling(w, 0.22, 1)) });
                const fw = (w - 0.08) * Math.max(0.02, Math.min(1, pct));
                dl.bars.push({
                    foundation, buf: quad, tex: this.tex.white, tint,
                    model: fm.multiply(anchor, fm.multiply(fm.translation(-((w - 0.08) - fw) / 2, 0, 0.01), fm.scaling(fw, 0.14, 1)))
                });
            };

            if (this._sea) dl.opaque.push(this._sea);      // under the island, out to the horizon
            if (this._ground) dl.opaque.push(this._ground);
            if (this._land?.tiles) for (const tile of this._land.tiles)
                if (!this._cull(tile.x,tile.z,tile.radius)) dl.opaque.push(tile);

            // shoreline foam: pulse (old sea rhythm: sin(t/1100ms)) + slow drift
            // Since build 1205 the foam is the water's own, drawn by its shader and moving
            // (overhaul step A7). The ribbon is kept for Simple lighting, which has none of that.
            if (this._foam && this.visualStyle === 'classic') {
                const pulse = 0.34 + 0.14 * Math.sin(tSec * 0.91);
                const drift = (tSec * 0.012) % 1;
                for (const f of this._foam) {
                    f.alpha = pulse;
                    f.uvOff = [drift, 0];
                    dl.blended.push(f);
                }
            }

            // ambient shrubbery/flowers/pebbles — skipped when zoomed far out
            // Not in the second picture: the tufts are built around one camera, and two would
            // have them built and thrown away every frame.
            // On every tier that has grass (EngineGrass.TIERS): High, and since build 1202 the default tier.
            if (!inset && typeof EngineGrass !== 'undefined' && EngineGrass.TIERS[this.graphicsQuality]) {
                if (!this._grass) this._grass = new EngineGrass.Grass(this);
                const grassStart = performance.now();
                dl.opaque.push(...this._grass.frame());
                this.grassStats.cpuMs = performance.now() - grassStart;
            }
            // (sub-pixel at halfH 90+, and the draw-call budget thanks us)
            if (this._props && this._halfH < 90) this._pushPropChunks(dl);
            // The shore's rocks, at every height: a crag is as large as a house.
            if (this._coast && this._coast.length) this._pushCoastChunks(dl);

            // resources (fog toggles handle visibility; depletion nulls res.mesh)
            if (this.terrain && this.terrain.resources) this._pushResourceChunks(dl);
            this._poolPhotos(dl);

            // Hearths and damage share three bounded lists for this camera pass.
            const fireContext={m3:fm,bb,quad,ringBuf,tex:this.tex,dl,eye:this._cam?.eye,
                far:this.graphicsQuality==='low'||this._halfH>EngineRenderer.FAR_UNIT_HALF_H,batch:null};
            if(window.EngineFx?.FireSprites && this.buildings.length && typeof GLCore!=='undefined' && GLCore.instancingOf?.(this.gl))
                fireContext.batch=this._fireSprites || (this._fireSprites=new EngineFx.FireSprites());
            const ambientTime=this.game?._environmentSeconds||0;
            const lightTime=this.game?._showcaseCivilization?(this.game._showcaseLightSeconds||0):ambientTime;
            const lampNight=window.EngineAtmosphere.daylight(lightTime,[1,1,1],[1,1,1],this._theme).night;
            const villageLight=this.visualStyle==='classic'||!this._land?0:lampNight*this._rise(EngineRenderer.VILLAGE);
            let hearths=0, bowls=0, courtyards=0, burning=0;
            // An age-up wave (review #12): the moment the director starts its comparison
            // sweep, a golden ring runs out from that seat's Town Center. Not in Simple
            // lighting and not in a recording; a still glow for a viewer who asked for less
            // motion.
            // A re-simulated replay moves as a match does, so it gets its waves too, from
            // its own seats (ageSource, b1032); null while it jumps, and the ages seen are
            // forgotten so a landing does not wave for everything skipped.
            const ageSeats = this.ageSource ? this.ageSource() : (this.game?.aiManager ? this.game.aiManager.aiPlayers : null);
            // Also used by classic rendering and resimulations without age waves.
            const toolAges=this._toolAges || (this._toolAges=new Map());
            if(ageSeats) for(const seat of ageSeats) toolAges.set(seat.id,seat.age);
            else toolAges.clear();
            if (this.ageSource && !ageSeats) this._ageSeen = null;
            if (this.visualStyle !== 'classic' && (!this.replayMode || this.resimPlaying) && ageSeats) {
                const ages = this._ageSeen || (this._ageSeen = new Map());
                for (const ai of ageSeats || []) {
                    const was = ages.get(ai.id);
                    ages.set(ai.id, ai.age);
                    if (was === undefined || was === ai.age) continue;
                    const tc = (ai.buildings || []).find(b => b.type === 'town_center' && b.health > 0);
                    if (tc) (this._ageWaves || (this._ageWaves = [])).push({ x: tc.x, z: tc.z, born: now,
                        tint: this._tintOf(window.WarIdentity ? WarIdentity.color(ai.id, ai.civilization, ai.seat) : 0xe9c46a) });
                }
                this._ageWaves = (this._ageWaves || []).filter(w => now - w.born < 2400);
                for (const w of this._ageWaves) {
                    const k = (now - w.born) / 2400, fade = Math.sin(Math.PI * Math.min(1, k * 1.4)) * (1 - k);
                    if (this._cull(w.x, w.z, 40)) continue;
                    const r = this._reducedMotion ? 10 : 4 + 38 * Math.sqrt(k);
                    dl.blended.push({ buf: ringBuf, tex: this.tex.mote, tint: [1, 0.82, 0.4], alpha: 0.55 * fade, additive: true,
                        model: fm.multiply(fm.translation(w.x, 0.08, w.z), fm.scaling(r, 1, r)) });
                    dl.blended.push({ buf: ringBuf, tex: this.tex.mote, tint: w.tint, alpha: 0.35 * fade, additive: true,
                        model: fm.multiply(fm.translation(w.x, 0.1, w.z), fm.scaling(r * 0.6, 1, r * 0.6)) });
                }
            }
            if (this._rubble.length) {
                const boxBuf = this._buf('box', [1, 1, 1]);
                this._updateRubble(ambientTime);
                for (const r of this._rubble) {
                    if (this._cull(r.x, r.z, r.r + 2)) continue;
                    if (this._fow() && !this._fow().isPositionVisible(r.x, r.z)) continue;   // explored or in sight
                    // The heap is common to all styles. Smoke stays cinematic.
                    EngineFx.rubble(r, ambientTime, { m3, bb, quad: this.visualStyle === 'film' ? quad : null, ringBuf, boxBuf, tex: this.tex, dl });
                }
            }
            // buildings
            const settled = new Map(), farOff = this._halfH > EngineRenderer.FAR_UNIT_HALF_H;
            let settle = EngineRenderer.SETTLE_A_FRAME;
            for (const b of this.buildings) {
                const eb = b._engine;
                if (!eb || (b.mesh && b.mesh.visible === false) || (this.entityHidden && this.entityHidden(b, 'building')) || this._cull(b.x, b.z, 18)) continue;
                if ((b.type === 'trebuchet' || b.type === 'trebuchet_advanced') && !b.underConstruction) this._turnTrebuchet(b, once(eb));
                const distance=Math.hypot(b.x-this.cameraTarget.x,b.z-this.cameraTarget.z);
                const detailFade=lightDetailFade(distance,this._halfH);
                // Clear the previous frame's light when hidden, zoomed out or disabled.
                for(const en of eb.opaque)en.localLights=null;
                for(const en of eb.details||[])en.localLights=null;
                if(eb.flagParts) {
                    const angle=this.graphicsQuality==='cinematic'?.12*Math.sin(ambientTime*1.7+b.x*.1)+.04*Math.sin(ambientTime*3.1+b.z*.1):0;
                    const flag=m3.multiply(eb.flagAnchor,m3.rotationY(angle));
                    const cloth=this.graphicsQuality==='cinematic'?[flag[12],flag[14],flag[0]/(eb.bs||BSCALE),flag[2]/(eb.bs||BSCALE)]:null;
                    for(const p of eb.flagParts){p.entry.model=m3.multiply(flag,p.local);p.entry.cloth=cloth;}
                }
                // Fire uses absolute elevations. Local lighting and the
                // health bar still use coordinates relative to the plot.
                fireContext.baseHeight=Math.max(0,eb.opaque[0]?.foundation ?? 0);
                // Its flag swings on High, where that can be seen.
                const swings = this.graphicsQuality === 'cinematic' && !farOff;
                let yard = false;
                const bFade = b._fade != null ? b._fade : (this.entityFade ? this.entityFade(b, 'building') : null);
                if(this.graphicsQuality==='cinematic'&&detailFade>0&&!(bFade!=null&&bFade<1)) {
                    if(eb.wear&&this._halfH<=EngineRenderer.FAR_UNIT_HALF_H)dl.blended.push({...eb.wear,alpha:eb.wear.alpha*detailFade});
                    if(eb.details&&courtyards++<24){
                        const lights=new Float32Array(12);let lightIndex=0;
                        const addLight=(x,y,z,strength)=>{if(lightIndex<3)lights.set([x,y,z,strength],4*lightIndex++);};
                        for(const en of eb.opaque)en.localLights=lights;
                        for(const en of eb.details)en.localLights=lights;
                        for(const lamp of eb.lamps||[]){
                        if(lamp&&lampNight>0&&(!this._fow()||this._fow().isPositionVisible(lamp.position[0],lamp.position[2]))){
                            const [x,y,z]=lamp.position;
                            const flicker=1+.05*Math.sin(ambientTime*8+x)+.025*Math.sin(ambientTime*13+z);
                            const strength=2*lampNight*detailFade*flicker;
                            addLight(x,y,z,strength);
                            dl.blended.push({buf:ringBuf,tex:this.tex.mote,tint:[1,.47,.10],alpha:strength*.20,additive:true,model:lamp.pool});
                            for(const [w,h,tint,alpha] of [[.65,.75,[1,.35,.045],.3],[.15,lamp.early?.34:.16,[1,.76,.28],.95]])
                                dl.blended.push({buf:quad,tex:this.tex.mote,tint,alpha:alpha*strength,additive:true,
                                    model:fm.multiply(fm.multiply(fm.translation(x,y,z),bb),fm.scaling(w,h*flicker,1))});
                        }
                        }
                        // Alpha fade shares the existing blended pass near the limit. From the
                        // height where units become their far models the dressing is smaller than a
                        // pixel and is left out; its lamps and hearth above still light the night.
                        if(this._halfH<=EngineRenderer.FAR_UNIT_HALF_H){
                            // Drawn solid it casts; fading out it is see-through and casts nothing, as before.
                            if(detailFade===1)yard=true;       // pushed with the building, below
                            else for(const p of eb.details)dl.blended.push({...p,alpha:detailFade});
                        }
                        const visible=eb.fire&&(!this._fow()||this._fow().isPositionVisible(eb.fire[0],eb.fire[2]));
                        if(eb.fire&&visible&&window.EngineFx?.hearth&&hearths++<EngineFx.HEARTHS){
                            const [x,y,z]=eb.fire;
                            addLight(x,y+.55,z,3*detailFade);
                            dl.blended.push({buf:ringBuf,tex:this.tex.mote,tint:[1,.38,.07],alpha:.4*detailFade,additive:true,
                                model:fm.multiply(fm.translation(x,.04,z),fm.scaling(2.4,1,2.4))});
                            EngineFx.hearth(fireContext,x,y,z,ambientTime,detailFade,this._reducedMotion);
                        }
                        if(eb.fires&&(!this._fow()||this._fow().isPositionVisible(b.x,b.z)))for(const [x,y,z,size] of eb.fires)addLight(x,y+.55*size,z,(.7+1.5*lampNight)*detailFade);   // paler by day: marble takes on every glow
                        if(!lightIndex){for(const en of eb.opaque)en.localLights=null;for(const en of eb.details)en.localLights=null;}   // by day
                    }
                }
                // These burn at every quality and from every height: a bowl without its flame would look put out.
                if(eb.fires&&!(bFade!=null&&bFade<1)&&window.EngineFx?.hearth&&(!this._fow()||this._fow().isPositionVisible(b.x,b.z)))
                    for(const [x,y,z,size] of eb.fires)if(bowls++<EngineFx.BOWLS)EngineFx.hearth(fireContext,x,y,z,ambientTime,1,this._reducedMotion,size);
                if (eb.structure) this._setBuildHeight(b, eb);
                // From high up a village at night was a dark spot: each house throws a pool of light (build 1488).
                if (villageLight > 0 && b.health > 0 && !b.underConstruction && b._grassFootprint && !(bFade != null && bFade < 1)
                    && (!this._fow() || this._fow().isPositionVisible(b.x, b.z)) && !this._cull(b.x, b.z, 30)) {
                    const pool = this._villagePool(b, villageLight * (1 + .03 * Math.sin(ambientTime * 3 + b.x)));
                    if (pool) dl.blended.push(pool);
                }
                const flash = b._flashUntil && now < b._flashUntil;
                const hpct = b.health / b.maxHealth;
                // Damage must be readable in every lighting style. Only
                // where the viewer can see, and never more than twelve at once.
                const preview=this.game?._showcaseCivilization && this.game._showcaseFire===b;
                if (!preview && hpct>=.7 && eb.fireLevel) eb.fireLevel=0;
                if ((preview || hpct < 0.7) && !b.underConstruction && b._fireBox && burning < 12
                    && !(bFade != null && bFade < 1)
                    && (!this._fow() || this._fow().isPositionVisible(b.x, b.z))) {
                    burning++;
                    const lights = EngineFx.burning(b, preview ? 0.12 : hpct, ambientTime, this._reducedMotion, fireContext);
                    if (lights) for (const en of eb.opaque) en.localLights = en.localLights ? EngineFx.mergeLights(en.localLights, lights) : lights;
                }
                // Same persistent fade as units: a remembered position renders
                // translucent through the blended pass, since alpha in the opaque
                // pass has nothing to blend against.
                if (bFade != null && bFade < 1) {
                    for (const en of eb.opaque) dl.blended.push({ ...en, alpha: bFade });
                    for (const en of eb.blended) dl.blended.push({ ...en, alpha: bFade });
                } else if (this._settles(b, eb, flash) && (this._settledIn(eb) || (settle > 0 && settle-- && this._settle(eb)))) {
                    // By night its shadow on the ground lies over its own pool of light and under
                    // the next house's: drawn in its turn, as each was.
                    const inTurn = villageLight > 0;
                    if (inTurn) for (const en of eb.blended) dl.blended.push(en);
                    const put = list => { for (const g of list) if (!(g.blend && inTurn)) this._drawGroup(settled, g, g.caster ? dl.casters : g.blend ? dl.blended : dl.opaque); };
                    put(eb.still.self);
                    if (yard) put((eb.still.yard ? eb.still : this._settle(eb, true)).yard);
                    if (swings && eb.flagParts) dl.opaque.push(eb.flagParts[0].entry); else put(eb.still.flag);
                } else {
                    if (yard) { for (const p of eb.details) dl.opaque.push(p); for (const en of eb.detailCasters || []) dl.casters.push(en); }
                    // The amber flash uses copies. Make them after attaching
                    // the roof lights so the walls stay lit throughout a hit.
                    for (const en of eb.opaque) dl.opaque.push(flash ? { ...en, tint: FLASH } : en);
                    for (const en of eb.blended) dl.blended.push(en);
                    if (eb.casters) for (const en of eb.casters) dl.casters.push(en);
                }
                const by = (b.isWonder ? 10 * WONDER_SCALE : 6) * BSCALE + 1.2;
                const showHealth=!b.underConstruction && hpct<.999 && !(bFade!=null && bFade<1);
                const banner=b.type==='town_center' && !b.underConstruction && !preview ? this._bannerFor(b) : null;
                const clearance=(showHealth || banner) ? window.EngineFx?.fireClearance?.(b,bb,fireContext.eye) || 0 : 0;
                const lift=Math.max(0,clearance-by*bb[5]);
                if (showHealth) pushBar(b.x, by, b.z, 4.6, hpct, this._barColor(hpct), lift);
                if (!(bFade != null && bFade < 1)) {
                    // Only once a field runs low (asp67, build 1488): over every field it was the loudest thing in a town.
                    if (b.type === 'farm' && !b.underConstruction && b.foodAmount < b.maxFoodAmount * EngineRenderer.FIELD_LOW) {
                        pushBar(b.x, 3.1, b.z, 3.4, b.foodAmount / b.maxFoodAmount, [0.85, 0.66, 0.2]);
                    }
                }
                if (b.selected || (this.game && this.game.selectedBuilding === b)) {
                    dl.blended.push({
                        buf: ringBuf, tex: this.tex.ring, tint: EngineRenderer.SELECT_TINT,
                        model: fm.multiply(fm.translation(b.x, 0.1, b.z), fm.scaling(b.isWonder ? 9 : 6, 1, b.isWonder ? 9 : 6))
                    });
                }
                if (b.isWonder && !b.underConstruction) { // pulsing claim ring
                    dl.blended.push({
                        buf: ringBuf, tex: this.tex.ring, tint: this._tintOf(b.color),
                        alpha: 0.35 + 0.25 * Math.sin(tSec * 2),
                        model: fm.multiply(fm.translation(b.x, 0.12, b.z), fm.scaling(8.4 * WONDER_SCALE, 1, 8.4 * WONDER_SCALE))
                    });
                }
                if (banner) dl.bars.push({
                    buf: quad, tex: banner, tint: this.WHITE, foundation: this._land ? this._land.at(b.x,b.z) : -1,
                    model: fm.multiply(barAnchor(b.x, by, b.z, lift+Math.max(1.35,2.4*bb[5])), fm.scaling(7.5, 1.9, 1))
                });
            }

            this._pushPages(settled);
            if(fireContext.batch)fireContext.batch.flush(this.gl,fireContext);

            // units
            // What this tier draws of the effects (EngineFx.level), and the particles for them.
            const fxLevel = this._fxLevel(), fxP = fxLevel > 0 ? this._fx() : null;
            // How many were on the move last frame: an army's dust is thinned by its own size.
            const marching = this._marching || 0;
            const movers=this._movers || (this._movers=[]);
            movers.length=0;
            const shutter=!inset && !this._reducedMotion && this.graphicsQuality==='cinematic'
                && this.tiltShift && this._halfH<EngineRenderer.FOCUS.far && this.gl?.warVersion===2
                && !(this.sceneScale<1) && !(this.replayMode && !this.resimPlaying);
            let onTheMove = 0;
            const work = this._workTime(tSec);
            for (const u of this.units) {
                let ue = u._engine;
                if (!ue || (u.mesh && u.mesh.visible === false) || (this.entityHidden && this.entityHidden(u, 'unit')) || this._cull(u.x, u.z, 6)) continue;
                if(ue.toolAge && ue.toolAge!==this._workerAge(u)) {
                    this._composeUnit(u,true);
                    ue=u._engine;
                }
                // Travel facing follows ACTUAL motion, not stale destinations. Only
                // SOME movers maintain targetX/targetZ: game.js's attack-move march
                // sets isMoving and advances the unit without ever touching it, and
                // the separation/clearance passes move units too. Steering by a
                // stale target is what left a unit that had just WON a fight
                // marching off to its rally point with its face still on the dead
                // enemy — walking backwards. Where a unit actually went is the one
                // signal every mover updates by definition. (The renderer's legacy
                // MOVER was deleted for this same stale-target reason; its facing
                // was left reading the same rotten value.)
                const udt = once(ue);
                let dir = this._unitDir.get(u);
                if (dir === undefined) { dir = u._spawnDir || 0; this._unitDir.set(u, dir); }
                const beforeTurn = dir;
                const prev = this._unitPrev.get(u);
                // isMoving gates it so the separation nudges can't spin an idle
                // unit on the spot; the delta then says which way it truly went.
                // A standing trebuchet on wheels turns to the tower it aims at (b1110).
                const facingTarget=u.isAttacking&&u.attackTarget?.health>0?u.attackTarget
                    :(u.unitType==='siege'&&!u.isMoving&&u._aim?.health>0?u._aim:null);
                if (facingTarget || (u.isMoving && prev)) {
                    // A live combat target is authoritative. Friendly separation
                    // can briefly displace a new defender away from the brawl;
                    // that correction must not turn its body away from the enemy.
                    const mx = facingTarget ? facingTarget.x-u.x : u.x-prev.x;
                    const mz = facingTarget ? facingTarget.z-u.z : u.z-prev.z;
                    if (mx * mx + mz * mz > 1e-6) {
                        const want = Math.atan2(mx, mz);
                        let d = want - dir;
                        while (d > Math.PI) d -= Math.PI * 2;
                        while (d < -Math.PI) d += Math.PI * 2;
                        // Small corrections steer smoothly (error-proportional rate);
                        // past ~100° it isn't steering, it's an about-face — pivot on
                        // the spot. At the old flat dt·10 rate a 180° turn took ~0.3s
                        // and cavalry visibly rode BACKWARDS through every U-turn.
                        if (ue.figure) ue.want = want;           // turned below
                        else if (Math.abs(d) > 1.8) dir = want;
                        else dir += d * Math.min(1, udt * (10 + 12 * Math.abs(d)));
                        this._unitDir.set(u, dir);
                    }
                }
                // A formation faces its front at rest (b1079). It is laid out along its line
                // of march, but each man kept facing his last step -- often sideways into his
                // slot -- once it stopped, so the block stood one way and its men looked
                // another. The front is remembered while the unit marches in formation and
                // forgotten when a plain move order takes it elsewhere.
                if (u.formationAxis) ue.restDir = Math.atan2(u.formationAxis.x, u.formationAxis.z);
                else if (u.isMoving) ue.restDir = null;
                if (!facingTarget && !u.isMoving && ue.restDir != null) {
                    let d = ue.restDir - dir;
                    while (d > Math.PI) d -= Math.PI * 2;
                    while (d < -Math.PI) d += Math.PI * 2;
                    if (ue.figure) ue.want = ue.restDir;
                    else if (Math.abs(d) > 1e-3) { dir += d * Math.min(1, udt * 6); this._unitDir.set(u, dir); }
                }
                // A figure has a face and a back, and is seen to turn from one to the other.
                const atOnce = (!!this.replayMode && !this.resimPlaying) || this._reducedMotion;
                if (ue.figure && ue.want !== undefined) {
                    if (atOnce) { dir = ue.want; ue.spin = ue.hop = ue.ahead = 0; } else dir = EngineFigures.turn(ue, dir, udt);
                    this._unitDir.set(u, dir);
                }
                this._unitPrev.set(u, { x: u.x, z: u.z });
                // Strides follow the ground actually covered (a jump -- a respawn, a seek
                // in a replay -- is not a stride).
                const moved = prev ? Math.hypot(u.x - prev.x, u.z - prev.z) : 0;
                if (moved < 3) ue.stride = (ue.stride || 0) + moved;
                // A priest channels while its heal ticks (the rules' heal-effect timer moves).
                if (u._healFxTimer !== ue.healFx) { if (ue.healFx !== undefined) ue.channelUntil = now + 300; ue.healFx = u._healFxTimer; }
                // Strike-synced (review #12): a fighter in range swings on the rules' own
                // attack timer, so the blow lands with the damage. The analyzer holds a
                // single frame: a recorded board is a moment, not a loop.
                const fighting = u.isAttacking && !u.isMoving && facingTarget;
                const anim = (u.isHarvesting || u.isBuilding) ? 'harvest' : EngineUnits.reaps(u) ? 'farm'
                    : fighting ? (ue.type === 'ranged' && u.type!=='axe_thrower' && u.type!=='slinger' ? 'shoot' : ue.type === 'priest' ? 'channel' : 'attack')
                    : (ue.type === 'priest' && now < (ue.channelUntil || 0)) ? 'channel'
                    : (u.isMoving && !u._formWait ? 'walk' : 'idle');   // waiting for a trebuchet: standing (b1110)
                const still = !!this.replayMode && !this.resimPlaying;   // the re-simulated replay moves, so it animates
                const ride = ue.type === 'cavalry' && EngineUnits.rideMotion
                    ? EngineUnits.rideMotion(ue, anim==='walk', dir-beforeTurn, udt, still || !prev || moved>=3 || this._reducedMotion, moved)
                    : null;
                if (ue.wheelRadius && u.isMoving && prev && moved<3 && !still) {
                    // Signed travel in the displayed heading. Ignore sideways
                    // separation, camera passes, rest and replay discontinuities.
                    const travel=(u.x-prev.x)*Math.sin(dir)+(u.z-prev.z)*Math.cos(dir);
                    ue.roll=((ue.roll||0)+travel)%(2*Math.PI*ue.wheelRadius);
                }
                // Settle a walking pose over a fraction of a stride. Other
                // actions still take control immediately on their own clocks.
                const footWalk=(ue.type!=='cavalry' || ue.figure) && !ue.static && (anim==='walk' || anim==='idle');
                const target=anim==='walk'?1:0;
                if (!footWalk || !prev || moved>=3 || still || this._reducedMotion) ue.stepWeight=target;
                else ue.stepWeight=target+((ue.stepWeight ?? target)-target)*Math.exp(-udt*19);
                // A figure takes up its guard, and lowers it again, over a fifth of a second.
                if (ue.figure) { const up = fighting ? 1 : 0; ue.ready = still || this._reducedMotion || ue.ready === undefined ? up : up + (ue.ready - up) * Math.exp(-udt * 11); }
                if (!ue.static) this._unitGait(u, ue, { moved: moved < 3 ? moved : 0, dir, dt: udt, calm: still || this._reducedMotion, tSec, now });
                const strike = fighting ? (still ? 0.5 : this._strikePhase(u)) : null;
                // Work, in blows: begun anew with every trip, and as many as fit into it (EngineUnits.WORK).
                if (anim!=='harvest' && anim!=='farm' || still) ue.blows = 0;
                else if (!ue.blows) { ue.blows = EngineUnits.blows(work.rate); ue.work = Math.ceil(ue.work || 0); }
                else if (udt) ue.work += work.moved/EngineUnits.WORK.trip*ue.blows;
                const pose = ue.static ? { mats: this._siegePose(u, ue), bob: 0 } : EngineUnits.pose(ue.type, anim, still ? 0 : tSec, ue.phase, {
                    strike, work: still ? undefined : ue.work,
                    crossbow:u.type==='crossbowman', spear:EngineUnits.SPEARMEN?.[u.type], sling:u.type==='slinger', stepWeight:ue.stepWeight, stride: still ? 0 : ue.stride,
                    charge: ue.charge, cape: ue.cape, ...(still ? null : { gait: ue.gait, going: ue.going, beat: ue.beat, horsePhase: ue.horsePhase }),
                    shield: ue.type==='infantry' && !EngineRenderer.SHIELDLESS.has(u.type), club: u.type==='militia' || u.type==='scout',
                    twohand: u.type==='samurai', longbow: u.type==='elite_archer' || u.type==='plumed_archer',
                    cart: u.type === 'horse_carriage', ride, still: still || this._reducedMotion,
                    far: this._halfH > EngineRenderer.FAR_UNIT_HALF_H, figure: ue.figure, ready: ue.ready, mood: ue.mood, turn: ue.ahead, hop: ue.hop, m3: fm });
                if (ue.figure) {
                    // Another action, or a blow begun over again, is another pose at once. (Between
                    // walking and standing the step's own weight fades.)
                    const gone = strike != null && ue.struck != null ? (strike - ue.struck + 1) % 1 : 0;
                    const act = anim === 'idle' ? 'walk' : anim, cut = ue.acted !== undefined && ue.acted !== act || gone > Math.max(.25, udt * 6);
                    EngineFigures.settle(ue, pose, udt, atOnce || !prev || moved >= 3 ? null : cut);
                    EngineFigures.mood(ue, !!fighting || (ue.charge || 0) > .3, udt, atOnce);
                    ue.acted = act; ue.struck = strike; ue.face ||= EngineFigures.face(ue.figure, ue.phase);
                }
                // The Maya spotter's parrot (b1065): up and circling while its spotter
                // walks, back on the shoulder when it stands -- about a second each way.
                if (ue.hasParrot === undefined) ue.hasParrot = !!(ue.boneNames && ue.boneNames.includes('parrot'));
                if (ue.hasParrot) {
                    const want = !still && u.isMoving ? 1 : 0, lift = ue.parrotLift ?? want;
                    ue.parrotLift = want > lift ? Math.min(want, lift + udt * 0.9) : Math.max(want, lift - udt * 0.9);
                    Object.assign(pose.mats, ue.figure ? EngineFigures.parrotPose(ue.figure, ue.parrotLift, still ? 0 : tSec, ue.phase) : EngineUnits.parrotPose(ue.parrotLift, still ? 0 : tSec, ue.phase));
                }
                const spin = pose.pitch ? fm.multiply(fm.rotationY(dir), fm.rotateAround(fm.rotationX(pose.pitch), 0, EngineUnits.ROCK_Y, 0)) : fm.rotationY(dir);
                const world = m3.multiplyInto(ue.mWorld || (ue.mWorld = new Float32Array(16)), fm.translation(u.x, pose.bob, u.z), spin);
                const flat = m3.multiplyInto(ue.mFlat || (ue.mFlat = new Float32Array(16)), fm.translation(u.x, 0, u.z), spin);
                const flash = u._flashUntil && now < u._flashUntil, red = flash && !ue.figure;
                // What the unit raises (overhaul step A9): dust under its feet, chips where a
                // worker strikes. Once a frame (the main picture), for a unit that is seen
                // whole and is not a held moment of a replay.
                if (fxP && !inset && !still && !(u._fade != null && u._fade < 1)) {
                    const far = this._halfH > EngineRenderer.FAR_UNIT_HALF_H;
                    if (u.isMoving) onTheMove++;
                    EngineFx.unitMotion(fxP, u, ue, { moved, tSec, level: fxLevel, theme: this._theme, world, far, marching, close: this._halfH < EngineRenderer.CLOSE_DUST });
                }
                // Whoever fights carries a very little light of their own (build 1488), up in a third of
                // a second. It waits for the next blow, then it is gone in a quarter of a second.
                const hot = (u.isAttacking && u.attackTarget?.health > 0) || (u._flashUntil && now - u._flashUntil < 1200);
                ue.fightLight = Math.max(0, Math.min(1, (ue.fightLight || 0) + (hot ? udt * 3 : -udt * 4)));
                let workerLights=null;
                const lampFade=lightDetailFade(Math.hypot(u.x-this.cameraTarget.x,u.z-this.cameraTarget.z),this._halfH);
                if(ue.lampLights)ue.lampLights.fill(0);
                if(u.type==='worker'&&ue.type==='worker'&&this.graphicsQuality==='cinematic'&&lampFade>0&&!(u._fade!=null&&u._fade<1)){
                    if(!this._workerLampModel)this._workerLampModel=EngineUnits.batches(EngineUnits.workerLantern()).map(p=>({buf:GLCore.createMeshBuffers(this.gl,p.mesh),texName:p.tex,flame:p.blend,tint:p.blend?[1,.66,.18]:p.tex==='white'?[1,.91,.70]:this.WHITE}));
                    const [lx,ly,lz]=ue.figure?(ue.lampAt||=EngineFigures.lantern(ue.figure)):EngineUnits.WORKER_LANTERN_POSITION;
                    const hung=ue.figure&&pose.mats.body?m3.multiplyInto(ue.mLamp||=new Float32Array(16),world,pose.mats.body):world, LAMP=EngineUnits.WORKER_LANTERN_POSITION;
                    const [x,y,z]=[0,1,2].map(i=>hung[i]*lx+hung[4+i]*ly+hung[8+i]*lz+hung[12+i]);
                    const visible=!this._fow()||this._fow().isPositionVisible(x,z);
                    const strength=visible?1.1*EngineRenderer.LANTERN_LIGHT*lampNight*lampFade*(1+.04*Math.sin(ambientTime*7+ue.phase)):0;
                    workerLights=ue.lampLights||=(new Float32Array(12));workerLights.set([x,y,z,strength]);
                    // How much of a lantern is drawn follows how much of it can be seen (overhaul
                    // step A4). It hangs a hand's breadth wide on a belt, and was six or seven
                    // draws a worker with two more for its shadow at every height, the whole map
                    // included: with a hundred workers in view at night, nine hundred draws.
                    // Up close: all of it, as it was. From the middle distance, where a unit
                    // shares one texture: its iron frame and its flame, and no shadow of its own.
                    // From where units are their far models: only its light, the glow on the
                    // ground and around the flame, which is what is seen of it from there.
                    const lampNear=this._halfH<=EngineRenderer.MID_UNIT_HALF_H, lampFar=this._halfH>EngineRenderer.FAR_UNIT_HALF_H;
                    // A figure has its lantern on him already, open, with a candle in it; only the flame is
                    // lit here, and it stays in the lantern however far he bends (build 1540).
                    if(!lampFar)for(const part of this._workerLampModel){
                        if(ue.figure?!part.flame:!lampNear&&!part.flame&&part.texName!=='iron')continue;
                        const e={...part,tex:this.tex[part.texName],model:ue.figure?fm.translation(x-LAMP[0],y-LAMP[1]-.015,z-LAMP[2]):world,localLights:workerLights,noShadow:!lampNear};
                        // Flame uses the unlit pass, so it cannot turn blue in night light.
                        if(part.flame){if(strength>0)dl.blended.push({...e,alpha:Math.min(1,strength)});}
                        else (lampFade===1?dl.opaque:dl.blended).push(lampFade===1?e:{...e,alpha:lampFade});
                    }
                    if(strength>0){
                        // Its light (build 1480): two pools on the grass (one from far off), and round the flame one glow
                        // with a core bright enough for the bloom to find. It shrinks with the worker as
                        // the camera rises, and from LANTERN_FAR on it keeps a few pixels, fainter, so that
                        // workers can still be found by it. Kept at full strength and size from a
                        // half-height of 26 on, a group's glows piled up into one blob (until build 1489).
                        const grow=Math.max(1,this._halfH/EngineRenderer.LANTERN_FAR),wide=TexGen.LANTERN[0][0]*grow;
                        for(const [y0,w,tint,alpha]of lampFar?EngineRenderer.LANTERN_POOLS.slice(0,1):EngineRenderer.LANTERN_POOLS)
                            dl.blended.push({buf:ringBuf,tex:this.tex.mote,tint,alpha:strength*alpha,additive:true,model:fm.multiply(fm.translation(x,y0,z),fm.scaling(w,1,w))});
                        // The glow is a disc that faces the eye. A figure's lantern hangs lower than the old
                        // models' did: as large as theirs, it stuck into the ground and ended there in a
                        // straight line. So it is no larger than fits above the ground (build 1540).
                        const size=ue.figure ? Math.min(wide,2*(y-.02)/Math.max(.3,Math.abs(bb[5]))) : wide;
                        dl.blended.push({buf:quad,tex:this.tex.lantern,alpha:Math.min(1,strength)/grow,additive:true,model:fm.multiply(fm.multiply(fm.translation(x,y+.015,z),bb),fm.scaling(size,size,1))});
                    }
                }
                const parts = this._halfH > EngineRenderer.FAR_UNIT_HALF_H ? (ue.farEntries || (ue.farEntries = ue.far()))
                    : (this.unitPalette && ue.mid && this._halfH > (ue.figure ? EngineFigures.midFrom(this.graphicsQuality) : EngineRenderer.MID_UNIT_HALF_H)) ? (ue.midEntries || (ue.midEntries = ue.mid()))
                    : ue.entries;
                ue.drawn = parts;
                // The pose, as the matrices the shader moves the limbs by (overhaul step A4):
                // one per bone of this unit's model, in the model's order, after "none".
                const bones = ue.boneMats, names = ue.boneNames;
                if (bones) EngineUnits.packBones(bones, names, pose.mats);
                const solid = !(u._fade != null && u._fade < 1);
                if (solid && ue.caster && parts.length && parts[0].skin) {
                    const compact=parts!==ue.entries && ue.rigModel?.midShadow;
                    const caster=compact ? (ue.midCaster ||= {buf:compact,bones}) : ue.caster;
                    caster.model=world;
                    dl.casters.push(caster);
                    if (shutter && anim==='walk' && !flash) {
                        this._trackMotion(ue,caster,u,frameNo,frameDt,movers);
                    }
                }
                for (const e of parts) {
                    // A skinned batch holds every limb and is moved as a whole; the far model's
                    // parts were merged at rest and have no bones.
                    const rigged = e.skin ? bones : null;
                    const model = rigged ? (e.blend ? flat : world) : m3.multiplyInto(e.mOwn || (e.mOwn = new Float32Array(16)), e.blend ? flat : world, e.base);
                    e.model = model; // keep the composed matrix — death ghosts snapshot it
                    e.bones = rigged;
                    // A faded entity goes through the BLENDED pass whatever its part says,
                    // because alpha in the opaque pass has nothing to blend against. `_fade`
                    // is persistent, unlike a death ghost: the analyzer uses it for a
                    // position it remembers but cannot currently see.
                    if (!solid) {
                        dl.blended.push({ buf: e.buf, tex: e.tex, tint: e.tint, model, alpha: u._fade, bones: rigged, face: ue.face, mood: ue.mood });
                    } else if (e.blend) dl.blended.push({ buf: e.buf, tex: e.tex, tint: e.tint, model, bones: rigged });
                    // noShadow: a rigged unit casts as one shape (its caster, above), not batch by batch.
                    else dl.opaque.push({ buf: e.buf, tex: e.tex, tint: red ? UNIT_FLASH : flash ? HIT(e) : e.tint, model, figure: !red, fight: red ? 0 : ue.fightLight, localLights:workerLights, bones: rigged, noShadow: !!rigged, face: ue.face, mood: ue.mood });
                }
                if (u.selected) {
                    // Deliberately the same shape as the building ring above: same texture,
                    // same tint, a fixed world radius, no zoom scaling and no pixel floor.
                    // Every one of those was added to make an invisible ring visible, and
                    // the ring was never the problem — spectatorPick was deleting the
                    // selection on the same click that made it (see game.spectatorPick).
                    // With that fixed there is nothing left to compensate for, and a marker
                    // that behaves differently from the one next to it is its own bug.
                    const r = ue.type === 'siege' ? 3.2 : ue.type === 'cavalry' ? 1.5 : 1.05;
                    dl.blended.push({
                        buf: ringBuf, tex: this.tex.ring, tint: EngineRenderer.SELECT_TINT,
                        model: fm.multiply(fm.translation(u.x, 0.08, u.z), fm.scaling(r, 1, r))
                    });
                }
                if (ue.type === 'priest') { // golden halo
                    dl.blended.push({
                        buf: ringBuf, tex: this.tex.ring, tint: [1, 0.85, 0.25], alpha: 0.9,
                        model: fm.multiply(fm.translation(u.x, 1.95 + pose.bob, u.z), fm.scaling(0.42, 1, 0.42))
                    });
                }
                if (u.carryingResource && u.carryingResourceType) { // carried-goods diamond
                    const cc = {
                        wood: [0.45, 0.30, 0.15], food: [0.85, 0.22, 0.20],
                        stone: [0.62, 0.62, 0.66], gold: [1, 0.80, 0.20]
                    }[u.carryingResourceType] || this.WHITE;
                    dl.bars.push({
                        buf: quad, tex: this.tex.white, tint: cc, foundation: this._land ? this._land.at(u.x,u.z) : -1,
                        model: fm.multiply(
                            fm.multiply(fm.translation(u.x, 2.3 + Math.sin(tSec * 3 + ue.phase) * 0.07, u.z), bb),
                            fm.multiply(fm.rotationZ(Math.PI / 4), fm.scaling(0.4, 0.4, 1)))
                    });
                }
                const hpct = u.health / u.maxHealth;
                if (hpct < 0.999) {
                    pushBar(u.x, ue.static ? 6.2 : (ue.figure && EngineFigures.barY(ue.figure)) || EngineUnits.META[ue.type].barY, u.z, ue.static ? 3 : 1.5, hpct, this._barColor(hpct));
                }
            }

            if (!inset) this._marching = onTheMove;

            // Model View 3D ghosts (last-seen enemy units & fallen remembered buildings, _fade = 0.4)
            if (this._seatGhosts && this._seatGhosts.size) {
                for (const { kind, ent } of this._seatGhosts.values()) {
                    const ge = ent && ent._engine;
                    if (!ge || this._cull(ent.x, ent.z, kind === 'building' ? 12 : 4)) continue;
                    const alpha = ent._fade != null ? ent._fade : 0.4;
                    if (kind === 'building') {
                        for (const en of ge.opaque) dl.blended.push({ ...en, alpha });
                        for (const en of ge.blended) dl.blended.push({ ...en, alpha });
                    } else {
                        const pose = ge.static ? { mats: this._siegePose(ent, ge), bob: 0 } : EngineUnits.pose(ge.type, 'idle', 0, ge.phase || 0, { figure: ge.figure, strike: null, stride: 0, m3: fm });
                        const world = fm.translation(ent.x, pose.bob, ent.z);
                        const parts = this._halfH > EngineRenderer.FAR_UNIT_HALF_H ? (ge.farEntries || (ge.farEntries = ge.far()))
                            : (this.unitPalette && ge.mid && this._halfH > (ge.figure ? EngineFigures.midFrom(this.graphicsQuality) : EngineRenderer.MID_UNIT_HALF_H)) ? (ge.midEntries || (ge.midEntries = ge.mid()))
                            : ge.entries;
                        const bones = ge.boneMats, names = ge.boneNames;
                        if (bones) EngineUnits.packBones(bones, names, pose.mats);
                        for (const e of parts) {
                            const rigged = e.skin ? bones : null;
                            const model = rigged ? world : m3.multiplyInto(e.mOwn || (e.mOwn = new Float32Array(16)), world, e.base);
                            dl.blended.push({ buf: e.buf, tex: e.tex, tint: e.tint, model, alpha, bones: rigged });
                        }
                    }
                }
            }

            // Buildings coming down (overhaul step A9): each chunk where its fall has taken it,
            // and dust when the walls go, when the roof lands and as the heap settles.
            if (this._breaks && this._breaks.length) {
                for (let i = this._breaks.length - 1; i >= 0; i--) {
                    const b = this._breaks[i];
                    b.t += once(b);
                    if (b.t >= EngineFx.BREAK_SECONDS) { this._dropBreak(b); this._breaks.splice(i, 1); continue; }
                    if (b.done) { this._dropBreak(b); this._breaks.splice(i, 1); continue; }
                    if (this._fow() && !this._fow().isPositionVisible(b.x, b.z)) continue;
                    while (fxP && b.dust < EngineFx.BREAK_DUST.length && b.t >= EngineFx.BREAK_DUST[b.dust]) {
                        EngineFx.rubbleDust(fxP, b.x, b.z, b.ex, b.ez, b.dust === 1 ? 18 : 10, b);
                        b.dust++;
                    }
                    const fade = b.keep ? 1 : EngineFx.breakFade(b.t);
                    const soot = Math.min(1, b.t / 1.35);
                    for (const piece of b.pieces) {
                        const model = fm.multiply(b.world, EngineFx.collapseMatrix(piece, b.t, piece.m));
                        if (fade < 1) dl.blended.push({ buf: piece.entry.buf, tex: piece.entry.tex, tint: piece.entry.tint, alpha: fade, model, lit: true });
                        else {
                            let tint = piece.entry.tint;
                            const sheet = piece.entry.tex && piece.entry.tex._mat === 9.25;
                            if (piece.soot && !sheet) {
                                for (let j = 0; j < 3; j++) piece.color[j] = tint[j] + (piece.soot[j] - tint[j]) * soot;
                                tint = piece.color;
                            }
                            dl.opaque.push({ buf: piece.entry.buf, tex: piece.entry.tex, tint, model, material: sheet && piece.soot ? 9.25 + .03 * soot : 0 });
                        }
                    }
                }
            }

            // ghost collapses (deaths)
            for (let i = this._ghosts.length - 1; i >= 0; i--) {
                const g = this._ghosts[i];
                g.t += dt;
                const k = Math.min(1, g.t / g.dur);
                if (k >= 1) { this._ghosts.splice(i, 1); continue; }
                let A;
                if (g.kind === 'unit') {
                    A = fm.multiply(fm.translation(g.px, -0.6 * k, g.pz),
                        fm.multiply(fm.rotationX(k * 1.2), fm.multiply(fm.scaling(1 - 0.3 * k, 1 - 0.3 * k, 1 - 0.3 * k), fm.translation(-g.px, 0, -g.pz))));
                } else {
                    A = fm.multiply(fm.translation(g.px, -0.9 * k, g.pz),
                        fm.multiply(fm.scaling(1 - 0.2 * k, Math.max(0.06, 1 - k), 1 - 0.2 * k), fm.translation(-g.px, 0, -g.pz)));
                }
                for (const e of g.entries) {
                    // A collapsing site must not suddenly acquire its missing roof.
                    const buildHeight = e.buildHeight ? A[5]*e.buildHeight + A[13] : 0;
                    if (e.buildHeight && buildHeight <= 0) continue;
                    // In the light of the hour, like everything round it: unlit, a white house
                    // coming down at dusk shone as if it were noon (b1554).
                    dl.blended.push({ lit: true, figure: g.kind === 'unit', buf: e.buf, tex: e.tex, tint: e.tint, alpha: 1 - k,
                        model: fm.multiply(A, e.model), bones: e.bones || null, buildHeight, face: e.face, mood: e.mood });
                }
            }

            // projectiles
            const trails = fxP;
            for (const p of this._projectiles) {
                if (!p.active) continue;
                if (p.round && p.simLand != null) {
                    // On the rules' clock: hidden until released, landed on the damage's tick.
                    const nowSim = this._rulesNow();
                    if (nowSim < p.simRelease) continue;
                    p.t = (nowSim - p.simRelease) / Math.max(1, p.simLand - p.simRelease);
                } else {
                    if (p.wait > 0) { p.wait -= dt; continue; }
                    p.t += dt / p.dur;
                }
                if (p.t >= 1) { p.active = false; continue; }
                const k = p.t;
                const x = p.sx + (p.tx - p.sx) * k;
                const z = p.sz + (p.tz - p.sz) * k;
                const y = p.sy + (p.ty - p.sy) * k + 4 * k * (1 - k) * p.arc;
                // Its nose goes where it is going: up at first, and down again behind the top of the
                // curve. (Until build 1539 every shot lay level all the way, a plain stick.)
                let vx = p.tx - p.sx, vy = p.ty - p.sy + 4 * (1 - 2 * k) * p.arc, vz = p.tz - p.sz;
                const vl = Math.hypot(vx, vy, vz) || 1, yaw = Math.atan2(vx, vz), pitch = Math.asin(vy / vl);
                // The streak behind the shot (overhaul step A9), along the way it is flying
                // at this point of its arc. Drawn anew in each picture; the smoke a fire
                // arrow and a boulder leave hanging is laid once, at even steps of the flight.
                if (trails && !this._cull(x, z, 4)) {
                    // It begins at the feathers, or it would hide the arrow; the fire's at the burning tip.
                    const tail = p.round || p.what === 'pebble' || p.what === 'axe' || p.what === 'spark' ? 0 : (p.fire ? -.5 : .55) * EngineRenderer.shotScale(this._halfH) / vl;
                    let puff = false;
                    if (!inset) { p.trail = (p.trail || 0) + dt; if (p.trail >= EngineFx.SMOKE_STEP) { p.trail = 0; puff = true; } }
                    EngineFx.trail(trails, p.round ? 'boulder' : p.fire ? 'fire' : p.what === 'pebble' || p.what === 'axe' ? 'stone' : 'arrow',
                        x - vx * tail, y - vy * tail, z - vz * tail, vx / vl, vy / vl, vz / vl, puff);
                }
                if (p.round) {
                    // The boulder tumbles as it flies.
                    dl.opaque.push({ buf: this._buf('sphere', [1, 10, 8]), tex: this.tex.rock || this.tex.white, tint: p.tint,
                        model: fm.multiply(fm.translation(x, y, z), fm.multiply(fm.rotationX(k * 9), fm.scaling(p.scale, p.scale * 0.9, p.scale))) });
                    continue;
                }
                if (p.what === 'spark') {
                    // A priest throws no arrow but a light.
                    for (const [w, tint, alpha] of [[.62, [1, .74, .3], .7], [.26, [1, .96, .8], 1]])
                        dl.blended.push({ buf: quad, tex: this.tex.mote, tint, alpha, additive: true, model: fm.multiply(fm.multiply(fm.translation(x, y, z), bb), fm.scaling(w, w, 1)) });
                    continue;
                }
                const at = fm.multiply(fm.translation(x, y, z), fm.rotationY(yaw)), far = EngineRenderer.shotScale(this._halfH);
                if (p.what === 'pebble') dl.opaque.push({ buf: this._buf('sphere', [1, 8, 6]), tex: this.tex.rock || this.tex.white, tint: [.80, .78, .74],
                    model: fm.multiply(at, fm.multiply(fm.rotationX(k * 14), fm.scaling(.11 * far, .09 * far, .13 * far))) });
                else dl.opaque.push({ buf: this._buf('shot', [p.what]), tex: this.tex.shot, tint: p.tint,
                    model: fm.multiply(at, fm.multiply(p.what === 'axe' ? fm.multiply(fm.rotationX(k * p.dur * 17), fm.rotationZ(Math.PI / 2)) : fm.multiply(fm.rotationX(-pitch), fm.rotationZ(k * 5)), fm.scaling(far, far, far))) });
                if (p.fire) {
                    // A small flame at the tip, and its light: orange body, yellow core.
                    const reach = .6 * far * Math.cos(pitch), tx = x + Math.sin(yaw) * reach, tz = z + Math.cos(yaw) * reach;
                    const f = this._reducedMotion ? 1 : 1 + 0.2 * Math.sin(now * 0.04 + p.sx);
                    for (const [w, tint, alpha] of [[0.42 * f, [1, 0.42, 0.08], 0.85], [0.2 * f, [1, 0.86, 0.42], 0.95]])
                        dl.blended.push({ buf: quad, tex: this.tex.mote, tint, alpha, additive: true,
                            model: fm.multiply(fm.multiply(fm.translation(tx, y + .6 * far * Math.sin(pitch) + 0.04, tz), bb), fm.scaling(w, w * 1.25, 1)) });
                }
            }

            // The particles: dust, sparks, chips, trails, biome weather motes (EngineFx.Particles).
            // Moved on once a frame, whichever picture is built first, and drawn in both: two draws.
            const weatherP = !inset && this.weatherMotes !== false && fxLevel >= 1 && !this.replayMode ? this._fx() : null;
            if (weatherP && EngineFx.ambientWeather) {
                EngineFx.ambientWeather(weatherP, this.cameraTarget, this._halfH, dt, {
                    theme: this._theme, night: this._nightFactor || 0, level: fxLevel,
                    before: EngineFx.weatherView(this._cam, this.cameraTarget, this._land)
                });
            }
            const particles = this._particles;
            if (particles) {
                particles.update(once(particles));
                for (const e of particles.entries(this, quad, fm, bb)) dl.blended.push(e);
            }

            // Intent marks (review #11 + G4 diegetic 3D telemetry): only drawn when Intent is ON.
            // Accepted orders get depth-tested level command arcs + traveling pulse orb;
            // refused orders get semantic verdict color (amber contended, crimson hallucination/slip)
            // with fractured ground dashes and a raised X decal.
            const marks = !inset && this.intentMarks ? this.intentMarks() : null;   // the orders are read in the main picture
            if (marks && marks.length) {
                const bar = this._buf('box', [1, 1, 1]);
                const flat = (x, y, z, yaw, pitch, len, wid, tint, alpha, additive, foundation = -1) => dl.blended.push({
                    foundation,
                    buf: bar, tex: this.tex.white, tint, alpha, additive: !!additive,
                    model: fm.multiply(fm.translation(x, y, z), fm.multiply(fm.rotationY(yaw),
                        pitch ? fm.multiply(fm.rotationX(pitch), fm.scaling(wid, 0.05, len)) : fm.scaling(wid, 0.03, len)))
                });
                const siegeTargets = [], Q = EngineRenderer.ORDER;
                for (const order of marks) {
                    // Thinner and less bright than the world they lie on, at every height (asp67, build 1488).
                    const mk = Object.assign({}, order, { alpha: order.alpha * (order.refused ? Q.refused : Q.alpha) });
                    const tint = mk.refused
                        ? (mk.verdict === 'contended' ? [0.92, 0.72, 0.34] : [0.90, 0.36, 0.30])
                        : this._tintOf(parseInt(String(mk.color).slice(1), 16));
                    const r = (mk.marker ? 5 : 2.5) * Q.ring;
                    const stops = mk.waypoints && mk.waypoints.length ? [mk.to].concat(mk.waypoints) : [mk.to];
                    const stopRad = idx => (stops.length > 1 && idx < stops.length - 1) ? r * 0.78 : r;
                    for (let si = 0; si < stops.length; si++) {
                        const pt = stops[si], sr = stopRad(si);
                        const isLast = si === stops.length - 1;
                        dl.blended.push({ buf: ringBuf, tex: this.tex.ring, tint, alpha: mk.alpha * (isLast ? 1 : 0.85),
                            model: fm.multiply(fm.translation(pt.x, 0.14, pt.z), fm.scaling(sr, 1, sr)) });
                        if (mk.refused) {
                            if (si === 0) {
                                // Fractured outer warning ring + crisp X decal on refused/hallucinated orders
                                const pulse = this._reducedMotion ? 1.25 : 1.18 + 0.16 * Math.sin(tSec * 7);
                                dl.blended.push({ buf: ringBuf, tex: this.tex.ring, tint, alpha: mk.alpha * 0.55, additive: true,
                                    model: fm.multiply(fm.translation(pt.x, 0.16, pt.z), fm.scaling(sr * pulse, 1, sr * pulse)) });
                                for (const yaw of [Math.PI / 4, -Math.PI / 4]) flat(pt.x, 0.22, pt.z, yaw, 0, sr * 1.45, 0.34, tint, mk.alpha, true);
                            }
                        } else {
                            // Subtle inner additive reticle glow for accepted stop
                            dl.blended.push({ buf: ringBuf, tex: this.tex.mote, tint, alpha: mk.alpha * (isLast ? 0.26 : 0.20), additive: true,
                                model: fm.multiply(fm.translation(pt.x, 0.12, pt.z), fm.scaling(sr * 0.85, 1, sr * 0.85)) });
                            if (!isLast) {
                                // Crisp waypoint node diamond at intermediate stops
                                flat(pt.x, 0.20, pt.z, Math.PI / 4, 0, sr * 0.55, sr * 0.55, tint, mk.alpha * 0.85, true);
                            }
                        }
                    }
                    if (!mk.refused && mk.action === 'attack_target' && mk.params && mk.params.targetId) {
                        siegeTargets.push(String(mk.params.targetId));
                    }
                    // Build all route legs: (from -> stop0) if origin is known, plus (stop[k-1] -> stop[k]) for multi-waypoint routes.
                    const legs = [];
                    if (mk.from) legs.push({ a: mk.from, b: stops[0], padA: 1.2, padB: stopRad(0) + 0.3 });
                    for (let si = 1; si < stops.length; si++) {
                        legs.push({ a: stops[si - 1], b: stops[si], padA: stopRad(si - 1) + 0.3, padB: stopRad(si) + 0.3 });
                    }
                    if (!legs.length) continue;
                    const pulsePhase = !mk.refused && !this._reducedMotion ? ((tSec * 0.55) % 1) * legs.length : -1;
                    for (let li = 0; li < legs.length; li++) {
                        const leg = legs[li];
                        const dx = leg.b.x - leg.a.x, dz = leg.b.z - leg.a.z, dist = Math.hypot(dx, dz);
                        if (dist < leg.padA + leg.padB + 0.8) continue;
                        const ux = dx / dist, uz = dz / dist, yaw = Math.atan2(ux, uz);
                        const start = leg.padA, end = dist - leg.padB, span = end - start;
                        const route = mk.refused ? null : this._intentRoute(leg.a.x+ux*start,leg.a.z+uz*start,ux,uz,span);
                        const count = mk.refused ? Math.max(1,Math.round(span/2.8)) : Math.max(6,Math.ceil(span/2.2));
                        const dash = mk.refused ? Math.min(span,1.15) : span/count*.7;
                        for (let j=0;j<count;j++) {
                            const s = count === 1 ? (span-dash)/2 : (span-dash)*j/(count-1);
                            const mid = start + s + dash/2;
                            const px = leg.a.x + ux * mid, pz = leg.a.z + uz * mid;
                            if (this._cull(px, pz, 3)) continue;
                            const a = route ? route(s) : .16, b = route ? route(s+dash) : .16;
                            flat(px,(a+b)/2,pz,yaw,-Math.atan2(b-a,dash),Math.hypot(dash,b-a),
                                (mk.refused ? .24 : .27) * Q.width,tint,mk.alpha*(mk.refused ? .82 : .9),!mk.refused,route ? -2 : -1);
                        }
                        // Continuous traveling pulse orb across the full leg chain
                        if (pulsePhase >= li && pulsePhase < li + 1) {
                            const u = pulsePhase - li;
                            const s = start + u * span, px = leg.a.x + ux * s, pz = leg.a.z + uz * s;
                            if (!this._cull(px, pz, 3)) {
                                const py = route(u*span) + .06;
                                dl.blended.push({ buf: quad, tex: this.tex.mote, tint: [Math.min(1, tint[0] + 0.3), Math.min(1, tint[1] + 0.3), Math.min(1, tint[2] + 0.3)],
                                    alpha: mk.alpha * 0.9, additive: true, foundation: -2,
                                    model: fm.multiply(fm.multiply(fm.translation(px, py, pz), bb), fm.scaling(1.3, 1.3, 1)) });
                            }
                        }
                        // Arrowhead at the receiving ring's edge, pointing in.
                        const ex = leg.a.x + ux * end, ez = leg.a.z + uz * end;
                        for (const side of [0.55, -0.55]) {
                            const bx = -(ux * Math.cos(side) - uz * Math.sin(side)), bz = -(ux * Math.sin(side) + uz * Math.cos(side));
                            flat(ex + bx * 0.65, 0.18, ez + bz * 0.65, Math.atan2(bx, bz), 0, 1.35, 0.26 * Q.width, tint, mk.alpha, !mk.refused);
                        }
                    }
                }
                // Context siege tower range ring when an accepted Intent order attacks a tower
                if (siegeTargets.length && this.buildings) {
                    const dashedBuf = this._buf('thinRing', [0.988, 1.0, 72, true]);
                    for (const b of this.buildings) {
                        if (!b || b.health <= 0 || b.type !== 'tower' || !siegeTargets.includes(String(b.id))) continue;
                        if (this.entityHidden && this.entityHidden(b, 'building')) continue;
                        const rr = b.attackRange || 18;
                        dl.blended.push({ buf: dashedBuf, tex: this.tex.white, tint: [0.85, 0.38, 0.32], alpha: 0.42,
                            model: fm.multiply(fm.translation(b.x, 0.15, b.z), fm.scaling(rr, 1, rr)) });
                    }
                }
            }

            // G4b: Subtle Town Center Thinking-Pulse Halo (crisp hairline ring, non-additive)
            if (!inset && this.tcThinkingPulse !== false && this.game && this.game.spectatorMode && this.game.openAIAIManager) {
                const ctrls = this.game.openAIAIManager.aiControllers || [];
                const thinking = new Map();
                for (const c of ctrls) if (c && c.pending && !c.paused && c.aiPlayer && !c.aiPlayer._eliminated) thinking.set(c.id, c.aiPlayer);
                if (thinking.size && this.buildings) {
                    const pulseBuf = this._buf('thinRing', [0.982, 1.0, 64, false]);
                    for (const b of this.buildings) {
                        if (!b || b.type !== 'town_center' || b.health <= 0 || b.underConstruction || !thinking.has(b.owner)) continue;
                        if ((this.entityHidden && this.entityHidden(b, 'building')) || this._cull(b.x, b.z, 26)) continue;
                        const ai = thinking.get(b.owner);
                        const tb = typeof getTeamBadge === 'function' ? getTeamBadge(ai.seat) : null;
                        const hex = (tb && tb.fill) || '#dec594';
                        const tint = this._tintOf(parseInt(String(hex).replace('#', ''), 16));
                        const lum = 0.299 * tint[0] + 0.587 * tint[1] + 0.114 * tint[2];
                        const col = lum < 0.28 ? [0.87, 0.77, 0.58] : tint;
                        if (this._reducedMotion) {
                            dl.blended.push({ buf: pulseBuf, tex: this.tex.white, tint: col, alpha: 0.30,
                                model: fm.multiply(fm.translation(b.x, 0.16, b.z), fm.scaling(10.5, 1, 10.5)) });
                        } else {
                            for (let k = 0; k < 2; k++) {
                                const p = (tSec * 0.175 + k * 0.5) % 1;
                                const rad = 6.5 + p * 10.5;
                                dl.blended.push({ buf: pulseBuf, tex: this.tex.white, tint: col, alpha: 0.38 * (1 - p) * (1 - p),
                                    model: fm.multiply(fm.translation(b.x, 0.16, b.z), fm.scaling(rad, 1, rad)) });
                            }
                        }
                    }
                }
            }

            // G4c: Context-sensitive hairline range perimeter ONLY for an inspected Tower or Trebuchet
            // (never stacked across box-selected archer/infantry armies, never thick glowing bands).
            if (!inset) {
                // The selection is the game's: the building it holds, and the one unit picked by
                // a player (selectedUnits) or by a spectator (the unit the camera follows).
                // This read a field of its own that nothing set and a unit type that does not
                // exist ('trebuchet' is the site; the engine is 'simple_trebuchet'), so no
                // ring was ever drawn. The reach is the entity's own `range`.
                const g = this.game, follow = g && g._camFollow;
                const sb = (g && g.selectedBuilding) || null;
                const oneUnit = (this.selectedUnits && this.selectedUnits.length === 1) ? this.selectedUnits[0]
                    : (follow && follow.kind === 'units' && follow.units && follow.units.length === 1 && follow.units[0].selected ? follow.units[0] : null);
                let rangeTarget = null, rangeR = 0, rangeCol = null;
                if (sb && sb.health > 0 && !sb.underConstruction && !(this.entityHidden && this.entityHidden(sb, 'building'))) {
                    if (sb.type === 'tower') {
                        rangeTarget = sb; rangeR = sb.range || 18; rangeCol = [0.86, 0.42, 0.35];
                    } else if (sb.type === 'trebuchet' || sb.type === 'trebuchet_advanced') {
                        rangeTarget = sb; rangeR = sb.range || (sb.type === 'trebuchet_advanced' ? 60 : 50); rangeCol = [0.87, 0.77, 0.54];
                    }
                } else if (oneUnit && oneUnit.health > 0 && (oneUnit.type === 'simple_trebuchet' || oneUnit.type === 'advanced_trebuchet') && !(this.entityHidden && this.entityHidden(oneUnit, 'unit'))) {
                    rangeTarget = oneUnit; rangeR = oneUnit.range || (oneUnit.type === 'advanced_trebuchet' ? 60 : 50); rangeCol = [0.87, 0.77, 0.54];
                }
                if (rangeTarget && rangeR > 0) {
                    const inner = rangeR > 35 ? 0.994 : 0.988;
                    const dashedBuf = this._buf('thinRing', [inner, 1.0, rangeR > 35 ? 96 : 64, true]);
                    dl.blended.push({ buf: dashedBuf, tex: this.tex.white, tint: rangeCol, alpha: 0.44,
                        model: fm.multiply(fm.translation(rangeTarget.x, 0.15, rangeTarget.z), fm.scaling(rangeR, 1, rangeR)) });
                }
            }

            // G4d: Wonder Final-120s Golden Beacon & Rising Motes (Balanced/High)
            if (!inset && this.graphicsQuality !== 'low' && this.game && this.game.aiManager && this.buildings) {
                const pace = this.game.wonderPace || 1, reqMs = (this.game.wonderRequired || 600) * 1000;
                const players = this.game.aiManager.aiPlayers || [];
                const nearWin = new Map();
                for (const ai of players) {
                    if (!ai || ai._eliminated || !(ai._wonderHold > 0)) continue;
                    const remSec = (reqMs - ai._wonderHold / pace) / 1000;
                    if (remSec <= 120 && remSec > 0) nearWin.set(ai.id, 1 - remSec / 120);
                }
                if (nearWin.size) {
                    const colBuf = this._buf('cylinder', [1, 1, 1, 12]);
                    for (const b of this.buildings) {
                        if (!b || !b.isWonder || b.underConstruction || b.health <= 0 || !nearWin.has(b.owner)) continue;
                        if ((this.entityHidden && this.entityHidden(b, 'building')) || this._cull(b.x, b.z, 25)) continue;
                        const urg = nearWin.get(b.owner);
                        const shimmer = this._reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(tSec * 2.6);
                        dl.blended.push({ buf: colBuf, tex: this.tex.mote, tint: [1.0, 0.86, 0.46],
                            alpha: (0.08 + 0.10 * urg) * shimmer, additive: true,
                            model: fm.multiply(fm.translation(b.x, 22, b.z), fm.scaling(4.5 + urg * 2, 44, 4.5 + urg * 2)) });
                        if (weatherP && !this._reducedMotion && Math.random() < 0.25 + 0.35 * urg) {
                            const a = Math.random() * Math.PI * 2, d = Math.random() * 5.5;
                            weatherP.emit({ x: b.x + Math.cos(a) * d, y: 2 + Math.random() * 6, z: b.z + Math.sin(a) * d,
                                vx: 0, vy: 2.2 + Math.random() * 2.5, vz: 0, life: 2.4, size: 0.42, grow: 0.5,
                                tint: [1.0, 0.88, 0.45], alpha: 0.78, additive: true });
                        }
                    }
                }
            }

            // The resource node picked for the info card (b1036): the intent marks' ring, in
            // pale yellow. No seat wears that colour, so it is never read as anyone's order;
            // wide enough to take in a stone or gold deposit. Gone with the node.
            const node = this.selectedNode;
            if (node && !(node.amount > 0)) this.selectedNode = null;
            else if (node) {
                const rim = { stone: 2.1, gold: 1.9, food: 1.45, wood: 0.9 }[node.type] || 1.2, r = Math.max(2.4, rim + 1.3);
                dl.blended.push({ buf: ringBuf, tex: this.tex.ring, tint: EngineRenderer.SELECT_TINT, alpha: 0.95,
                    model: fm.multiply(fm.translation(node.x, 0.15, node.z), fm.scaling(r, 1, r)) });
            }

            // Damage alerts remain readable through fog at every zoom.
            // Both red pulses share one draw. Reduced motion holds their radii.
            // They say where a fight is, and from nearby the picture itself does (build 1488): the
            // red draws back as the camera comes closer, less so at night.
            this._ringEntries = [];
            const alarmNear = EngineRenderer.ALARM.day + (EngineRenderer.ALARM.night - EngineRenderer.ALARM.day) * lampNight;
            const alarm = alarmNear + (1 - alarmNear) * Math.max(0, Math.min(1, (this._halfH - EngineRenderer.ALARM.near) / (EngineRenderer.ALARM.far - EngineRenderer.ALARM.near)));
            for (const r of this._rings) {
                if (!r.active) continue;
                r.t += dt;
                const k = r.t / r.dur;
                if (k >= 1) { r.active = false; continue; }
                const fade = Math.sin(Math.PI * Math.min(1, k * 1.4)) * (1 - k) * alarm;
                const r0 = r.r0 || 4;
                const s = this._reducedMotion ? r0 + 6 : r0 + 38 * Math.sqrt(k);
                const si = r0 + (s - r0) * 0.6;   // the inner ring trails it, also from the walls
                if (this._land) {
                    this._ringEntries.push(this._terrainAlarm(r.x, r.z, s, si, fade));
                    continue;
                }
                // The flat fallback already has a disc with UV radius 0.5.
                this._ringEntries.push({ buf: ringBuf, tex: this.tex.mote, material: 9, uvOff: [-0.5, -0.5], tint: [2, 2 * s / si, 1], alpha: fade, additive: true,
                    model: m3.multiply(m3.translation(r.x, 0.16, r.z), m3.scaling(s, 1, s)) });
            }

            // building placement ghost
            if (this.buildingPreview) {
                const bp = this.buildingPreview;
                const s = bp.big ? 9 : 4.5;
                dl.blended.push({
                    buf: this._buf('box', [1, 1, 1]), tex: this.tex.ghost,
                    tint: bp.valid ? [0.25, 1, 0.35] : [1, 0.25, 0.2],
                    model: fm.multiply(fm.translation(bp.x, (bp.big ? 4 : 1.5), bp.z), fm.scaling(s, bp.big ? 8 : 3, s))
                });
            }
        }

        // Floating civ name plate above Town Centers (canvas → texture, cached
        // per civ) — the spectator's whose-base-is-whose anchor.
        // The civ name is BAKED INTO the banner texture, so no amount of re-rendering
        // reaches it: the cache hands back the picture taken in whatever language was
        // active when that seat's first Town Center was drawn, and only a page reload —
        // which builds a new renderer with an empty cache — ever changed it. Switching
        // the UI to English left 希腊 floating over the Greek base.
        //
        // Dropping the entries is the whole fix: _assembleFrame calls _bannerFor for
        // every Town Center on every frame, so the next frame re-bakes each one in the
        // current language. Called between frames from the UI, never mid-draw, so the
        // textures being deleted are not in the display list anyone is about to submit.
        invalidateBanners() {
            if (!this._bannerTex) return;
            this._bannerTex.forEach(tex => { try { this.gl.deleteTexture(tex); } catch (e) {} });
            this._bannerTex.clear();
        }

        _bannerFor(building) {
            const civId = building.civilization || 'x';
            // Cache per (civ, SEAT), not per civ: with two seats on the same civ (a
            // 4× Egypt arena) a civ-only key gave every Town Center one identical
            // banner, so the map couldn't tell them apart — the exact problem the
            // seat badge on this banner now solves.
            const seat = building.seat != null ? building.seat : '?';
            // The people's sign, the same as on the cards. Until it is decoded the tag is baked
            // without it, under a key of its own.
            const sign = typeof HudIcons !== 'undefined' ? HudIcons.iconOf('civ.' + civId + '.name') : null;
            const picture = sign ? HudIcons.image(sign) : null;
            const logo = building.seat != null ? this._logoKey(building.seat) : '';
            const key = civId + ':' + seat + (picture ? ':sign' : '') + (logo ? ':' + logo : '');
            if (this._bannerTex.has(key)) return this._bannerTex.get(key);
            const civ = (typeof getCivilization === 'function') ? getCivilization(civId) : null;
            if (!civ) return null;
            const c = document.createElement('canvas');
            c.width = 256; c.height = 64;
            const ctx = c.getContext('2d');
            const colHex = '#' + (civ.color || 0xffffff).toString(16).padStart(6, '0');
            ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
            ctx.strokeStyle = colHex;
            ctx.lineWidth = 5;
            const r = 18;
            ctx.beginPath();
            ctx.moveTo(r, 3); ctx.lineTo(253 - r, 3); ctx.arcTo(253, 3, 253, 3 + r, r);
            ctx.lineTo(253, 61 - r); ctx.arcTo(253, 61, 253 - r, 61, r);
            ctx.lineTo(r, 61); ctx.arcTo(3, 61, 3, 61 - r, r);
            ctx.lineTo(3, 3 + r); ctx.arcTo(3, 3, 3 + r, 3, r);
            ctx.closePath(); ctx.fill(); ctx.stroke();
            // Seat badge at the left; the civ name fills the rest, shrinking to fit
            // beside it so it never collides with the mark or the border.
            const hasBadge = typeof drawTeamBadgeOnCanvas === 'function' && building.seat != null;
            // With a model logo the two stand side by side: the units and flags carry the logo
            // alone, so this sign says which badge of the charts belongs to which army.
            if (hasBadge) drawTeamBadgeOnCanvas(ctx, building.seat, logo ? 32 : 36, 32, logo ? 36 : 44, true);
            if (logo) ModelLogos.draw(ctx, building.seat, 80, 32, 23);
            const label = (typeof t === 'function' ? t('civ.' + civId + '.name') : null) || civ.name || civId;
            const name = sign ? HudIcons.plain(label) : label;
            const nameLeft = logo ? 106 : hasBadge ? 62 : 12, nameRight = 246, iconW = picture ? 50 : 0;
            const maxW = nameRight - nameLeft - iconW;
            let fs = 30;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = colHex;
            ctx.font = `bold ${fs}px sans-serif`;
            while (fs > 16 && ctx.measureText(name).width > maxW) { fs -= 2; ctx.font = `bold ${fs}px sans-serif`; }
            // Picture and name are centred as one.
            const nameW = Math.min(maxW, ctx.measureText(name).width);
            const left = (nameLeft + nameRight - iconW - nameW) / 2;
            if (picture) ctx.drawImage(picture, left, 9, 46, 46);
            ctx.fillText(name, left + iconW + nameW / 2, 34);
            const tex = this._keptTexture(c, { clamp: true, nomip: true });
            this._bannerTex.set(key, tex);
            return tex;
        }

        // Whose fog is drawn. The match's own, unless a view of one seat's knowledge is
        // on (js/seat-view.js, the model's view): then that seat's, a second fog object
        // with the same shape. Everything in this file that asks the fog asks here.
        _fow() { return this.fogView || (this.game && this.game.fogOfWar) || null; }
        // That one and, behind a view of one seat's knowledge, the match's own.
        _fows() { return new Set([this._fow(), (this.game && this.game.fogOfWar)]); }

        // fog display canvas → GL texture (uploaded only when fog marked it dirty)
        _syncFog() {
            const fow = this._fow();
            this._clutterFogActive = !!fow?.fogGrid;
            if (this._clutterFogActive && (this._clutterFow!==fow || this._clutterFogVersion!==fow.visibilityVersion)) {
                const gl=this.gl,n=fow.numTiles,bytes=new Uint8Array(n*n*2);
                // Two channels: explored at all, and fully explored. Read smoothly, so the grass can
                // thin out toward the fog; square by square it ended in a staircase (build 1488).
                // Three levels in the fog's grid (build 1231): unexplored, a fraction, explored or in sight.
                // The live game knows only 0, 1 and 2, but the transcript analyzer learns just how
                // much of each map square a seat uncovered and writes that fraction, at most 0.97
                // (ui.js, graded fog). Held against 1, every such square lost its grass while its
                // ground showed through the thinned fog: a bare square the size of a map square
                // (asp67, 23 November 2026: "large rectangular gaps in the ground clutter"). The
                // grass now stands on both explored levels; what the ground map shows (the dark
                // spot under a tree, a worn path) only on the full one, the test the rest of the
                // game makes (FogOfWarManager.isPositionVisible, a rule file), so a tree the
                // analyzer keeps hidden on a part-explored square leaves no spot behind.
                for(let i=0;i<n*n;i++){const v=fow.fogGrid[i];bytes[2*i]=v>0?255:0;bytes[2*i+1]=v>=1?255:0;}
                if(!this._clutterVisibilityTex)this._clutterVisibilityTex=gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D,this._clutterVisibilityTex);
                gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
                gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE_ALPHA,n,n,0,gl.LUMINANCE_ALPHA,gl.UNSIGNED_BYTE,bytes);
                gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
                this._clutterFow=fow;this._clutterFogVersion=fow.visibilityVersion;
            }
            if (!fow || !fow.fogDisplayCanvas) { this._fogEntry = null; this._sightFade = 0; return; }
            const gl = this.gl;
            if (this._fogCanvas !== fow.fogDisplayCanvas || !this._fogEntry) {
                this._fogCanvas = fow.fogDisplayCanvas;
                if (this._fogTex) gl.deleteTexture(this._fogTex);
                // NPOT canvas (numTiles*4, e.g. 1600) — clamp + no mipmaps
                this._fogTex = GLCore.createTextureFromCanvas(gl, this._fogCanvas, { clamp: true, nomip: true });
                // The fog reaches past the map so it can fade out over water rather
                // than being cut off at the coast — the plane has to match.
                const size = fow.displayWorldSize || fow.mapSize || 800;
                this._fogEntry = {
                    buf: this._buf('gridPlane', [size, this._land ? Math.min(240,this._land.baseN*2) : 1, 1]),
                    tex: this._fogTex, tint: this.WHITE, mist: true,   // drawn as drifting mist (step A8)
                    model: M().translation(0, 0.95, 0)
                };
                this._sightCanvas = null;
            } else if (fow.fogDirty) {
                fow.fogDirty = false;
                gl.bindTexture(gl.TEXTURE_2D, this._fogTex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._fogCanvas);
                if (this._sightTex && this._sightCanvas === fow.sightDisplayCanvas) {
                    gl.bindTexture(gl.TEXTURE_2D, this._sightTex);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._sightCanvas);
                }
            }
            // Land seen and now out of sight, as a map over the fog's square (b1345): the
            // shader draws it in faded colour (uSight) where the fog has no veil.
            this._sightFade = fow.sightDisplayCanvas && typeof FogOfWarManager !== 'undefined' ? FogOfWarManager.sightFade(this.game) : 0;
            if (this._sightFade > 0 && this._sightCanvas !== fow.sightDisplayCanvas) {
                this._sightCanvas = fow.sightDisplayCanvas;
                if (this._sightTex) gl.deleteTexture(this._sightTex);
                this._sightTex = GLCore.createTextureFromCanvas(gl, this._sightCanvas, { clamp: true, nomip: true });
            }
            this._sightSize = fow.displayWorldSize || fow.mapSize || 800;
        }

        animate(frameTime) {
            requestAnimationFrame(t => this.animate(t));
            // The world first, then its picture, on one time stamp (Game.frameStep).
            if (this.game && this.game.frameStep) this.game.frameStep(frameTime);
            // The frame benchmark draws its own frames, one after another (js/perf-bench.js).
            if (this.holdFrames) return;
            // No screen is showing the map: the start screen, the setup pages and the
            // results kept the graphics card drawing a picture nobody could see (b1152).
            // Sound keeps its tick, which is how it notices a match has gone quiet.
            if (this._offScreen()) { if (this.game && this.game.sound) this.game.sound.update(); return; }
            // The context is back but not everything is on the card yet. Sound goes on, as above.
            if (this._remaking) { if (this.game && this.game.sound) this.game.sound.update(); return; }
            // Everything has just been made again, and the first picture takes long too. The
            // world moves in between: it makes up for one gap of at most two seconds (Game.tick).
            if (this._breather) { this._breather = false; return; }
            this.renderFrame(frameTime);
        }

        // True while the canvas is in the page but not displayed: it, or a screen it sits
        // in, is display:none. A canvas not in the page at all (a test's stand-in) draws.
        _offScreen() {
            const c = this.canvas;
            return !!c && c.isConnected === true && c.offsetParent === null;
        }

        // One frame, drawn now. animate() calls it once per display refresh.
        renderFrame(frameTime) {
            const now = performance.now();
            if (this._fm) this._fm.reset();   // last frame's scratch matrices are free again
            if (this._postFailed) { this._postFailed = false; this._sizeCanvas(); }
            if (this.perf) this.perf.frameBegin(now);
            // Motion is paced by the frame's own stamp, the clock the world was just moved
            // by; `now` (when this ran) is late by however long the frame was held up.
            const stamp = Number.isFinite(frameTime) ? frameTime : now;
            const deltaTime = Math.max(0, Math.min(0.1, (stamp - this._lastTime) / 1000));
            this._lastTime = stamp;

            this._syncFoundations();
            this.updateCamera(deltaTime * 1000);

            // spectator action camera: ease toward the director's subject
            // (locked dimetric view — the old cinematic orbit is gone by design)
            // Who sets the camera: the live director, or a pose source someone else
            // installed (the analyzer's director over a re-simulated replay, b1010).
            const live = typeof game !== 'undefined' && game && game._actionCam && game.spectatorMode && game.gameStarted && game.directorPose;
            let shot = this.poseSource ? this.poseSource() : (live ? game.directorPose() : null);
            // How far this frame stands between the last two simulation steps. The camera
            // and the picture use the same figure (see beginSimStep).
            const alpha = (!this.replayMode && this.game && this.game.gameStarted && this.game.simAlpha)
                ? this.game.simAlpha() : 1;
            if (shot && shot.follows && alpha < 1) shot = this._aimAtDrawn(shot, alpha);
            if (shot) this.applyPose(shot, deltaTime);
            else this._shotFocus = null;
            if (!shot && ((this._lookY || 0) > 0.001 || this._halfH < MIN_HALF)) {
                // Leaving a close-up: back to the ground and the user's zoom range.
                const k = Math.min(1, deltaTime * 2);
                this._lookY = (this._lookY || 0) * (1 - k);
                if (this._pitch < .09) this._pitch += (.09 - this._pitch) * k;   // the user's lowest tilt
                if (this._halfH < MIN_HALF) this._halfH += (MIN_HALF - this._halfH) * k;
            }

            // Unit separation and building clearance used to run here, once per drawn
            // frame. They are rules, so they run in the simulation step now
            // (js/simulation/position-rules.js, called from Game.tick).

            // draw ------------------------------------------------------------
            const gl = this.gl;
            const cam = this._computeCam();
            this._focusNow = this._focusLine(deltaTime);   // with this picture's camera
            if (this.game?.sound) this.game.sound.update();
            if (typeof game !== 'undefined' && game?._actionCam && game.spectatorMode
                && game.gameStarted && game._director) {
                game._director.measureCoverage(this, Date.now());
            }
            const bb = M().billboard(cam.view);
            this._syncFog();
            this._syncOcclusion();
            const hour = this.game?._showcaseCivilization ? (this.game._showcaseLightSeconds || 0) : (this.game?._environmentSeconds || 0);
            const rest = this._sunRest || (this._sunRest = this.sunDir);
            // The sun and the moon on their own ways across the sky (build 1482). Simple lighting
            // has no shadows and no sky, and keeps the light it had.
            const heavens = this._heavens = this.movingSun && this.visualStyle !== 'classic' ? EngineSky.heavens(hour, this._theme, rest) : null;
            this.sunDir = heavens ? heavens.light : this.movingSun
                ? EngineAtmosphere.sunDirection(rest, EngineAtmosphere.sunPhase(hour, this._theme)) : rest;
            const atmosphere = window.EngineAtmosphere.lighting(hour, this._daySun, this._daySky, this._theme,
                this.movingSun ? rest[1] / this.sunDir[1] : 1, heavens);
            this._sun = atmosphere.sun;
            this._sky = atmosphere.sky;
            // What the picture shows goes into the transcript, shot by shot (js/camera-log.js).
            if (window.CameraLog && this.game) window.CameraLog.frame(this.game, this, Date.now(), atmosphere.night);
            // What open ground gets of the light against noon: dust and chips are drawn
            // unlit and would glow at night without it (EngineFx.flatLight).
            if (typeof EngineFx !== 'undefined' && EngineFx.flatLight) {
                if (!this._noonLight || this._noonLight.theme !== this._theme || this._noonLight.sun !== this._daySun) {
                    this._noonLight = { theme: this._theme, sun: this._daySun, light: window.EngineAtmosphere.lighting(0, this._daySun, this._daySky, this._theme, 1) };
                }
                this._flatLight = EngineFx.flatLight(atmosphere, this.sunDir[1], this._noonLight.light, rest[1], this._flatLight || [1, 1, 1]);
            }
            // Draw between the last two simulation steps (see beginSimStep). The frame's
            // geometry is built from unit positions in _assembleFrame and nowhere after,
            // so the smoothed positions exist only for that call, and the true ones are
            // back before anything else can read them -- even if building the frame throws.
            this._drawAlpha=alpha;
            const shown = alpha < 1 ? this._smoothUnits(alpha) : null;
            try {
                // The second picture goes first: into a corner of this same frame, and from
                // there into its own canvas. The main picture then clears the frame and is
                // drawn over that corner, so the lists, the lights and the shadows left
                // behind are the main picture's.
                const second = this.secondView ? this.secondView(now) : null;
                if (second) this._drawSecond(second, now, deltaTime, atmosphere);
                this._assembleFrame(now / 1000, deltaTime, bb);
            } finally { if (shown) this._restoreUnits(shown); }
            this._renderShadows();
            this._drawPicture(cam, atmosphere, now, [0, 0, this.PW || this.W, this.PH || this.H], false);
            this._completedFrames=(this._completedFrames || 0)+1;
            if (this.perf) this.perf.frameEnd();
            this._govern(now);
        }

        // Compare the same point on the moving body in successive main
        // cameras. A tracking shot can follow a rider almost exactly.
        _trackMotion(ue,caster,u,frame,dt,out) {
            const c=this._cam, v=c.view, x=u.x, z=u.z;
            const y=(this._land?.at(x,z) || 0)+(ue.type==='cavalry'?1.15:.8);
            const depth=-(v[2]*x+v[6]*y+v[10]*z+v[14]);
            if (depth<=.5) return;
            const scale=.5/(depth*c.tanHalf);
            const sx=(v[0]*x+v[4]*y+v[8]*z+v[12])*scale;
            const sy=(v[1]*x+v[5]*y+v[9]*z+v[13])*scale;
            const p=ue.screen || (ue.screen={});
            const dx=sx-p.x, dy=sy-p.y, consecutive=p.frame===frame-1;
            // The inset can already have consumed the stride delta.
            // Keep the main camera's own positions for this comparison.
            const moved=Math.hypot(x-p.wx,z-p.wz);
            p.x=sx; p.y=sy; p.frame=frame; p.wx=x; p.wz=z;
            if (!consecutive || !(dt>0 && dt<.1) || !(moved>.001 && moved<3)
                || Math.abs(sx)>.5*c.aspect+.05 || Math.abs(sy)>.55 || out.length>=16) return;
            const length=Math.hypot(dx,dy);
            if (length>scale*moved*2.5 || !(length>0)) return;
            // Up to 1.65 pixels either side at 1080p. A 6 ms half
            // exposure stays stable with varying frame rates.
            const radius=Math.min(.006*length/dt,1.65/1080);
            if (radius*(this.PH || this.H)<.28) return;
            caster.dx=dx*radius/(length*c.aspect);
            caster.dy=dy*radius/length;
            out.push(caster);
        }

        // One picture: this camera, this light, the lists standing in this._dl, into this
        // rectangle of the drawing buffer (x, y from the bottom left, in buffer pixels).
        // The second picture is clipped to its rectangle and gets no bloom: the halo is a
        // copy of the whole frame.
        _drawPicture(cam, atmosphere, now, rect, inset) {
            const gl = this.gl;
            // The main picture goes into a picture of its own when it is drawn smaller
            // than the canvas or is to be focused (overhaul step A10); otherwise straight
            // into the canvas, as always. Not the second picture: it is a corner of the
            // frame that is copied out before the main one is drawn.
            const CW = rect[2], CH = rect[3];
            let own = null;
            if (!inset) {
                const s = this.sceneScale > 0 && this.sceneScale < 1 ? this.sceneScale : 1, focus = this._focusAmount();
                const shade = this._cornerShade(), tone = this._finish(atmosphere.night, now), wanted = s < 1 || focus > 0 || this.postAlways || !!tone;
                if ((wanted || shade > 0) && this._post()) {
                    const sw = Math.max(1, Math.round(CW * s)), sh = Math.max(1, Math.round(CH * s));
                    if (this._postFx.begin(sw, sh)) { own = { s, focus, sh, shade, tone, wanted }; rect = [0, 0, sw, sh]; }
                    else { this._postFx = null; this._postFailed = true; }   // the card will not: the canvas shrinks again
                }
            }
            gl.viewport(rect[0], rect[1], rect[2], rect[3]);
            // A clear takes the whole buffer unless it is told where to stop.
            if (inset) { gl.enable(gl.SCISSOR_TEST); gl.scissor(rect[0], rect[1], rect[2], rect[3]); }
            // The sky, where this camera sees any, and its colours for the sea and the far haze.
            const heavens = this._heavens, sky = this._skyOn() ? EngineSky.colours(heavens, atmosphere.night, this._theme) : null;
            const beyond = sky ? sky.lo : this._sky;
            gl.clearColor(beyond[0], beyond[1], beyond[2], 1); // deep sea beyond the map
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (sky) this._skyFx.draw(cam, now, atmosphere.night, heavens, sky);
            gl.useProgram(this.prog);
            // Told to every program that paints the scene: the photographed trees have one of
            // their own, made of the same shader.
            const tell = prog => {
            gl.uniform1f(prog.uniforms.uSkyOn, sky ? 1 : 0);
            gl.uniform1f(prog.uniforms.uShine, heavens ? heavens.shine : 1);
            if (sky) EngineSky.send(gl, prog.uniforms, heavens, sky);
            gl.uniformMatrix4fv(prog.uniforms.uProj, false, cam.proj);
            gl.uniformMatrix4fv(prog.uniforms.uView, false, cam.view);
            // The picture's own right and up, in the world: a particle is a square laid along them.
            gl.uniform3f(prog.uniforms.uBillRight, cam.view[0], cam.view[4], cam.view[8]);
            gl.uniform3f(prog.uniforms.uBillUp, cam.view[1], cam.view[5], cam.view[9]);
            gl.uniform3fv(prog.uniforms.uSunDir, this.sunDir);
            gl.uniform3fv(prog.uniforms.uSunColor, this._sun);
            gl.uniform3fv(prog.uniforms.uAmbient, AMBIENT.map((v,i)=>v*(1-atmosphere.night*[0.60,0.51,0.34][i])));
            gl.uniform1f(prog.uniforms.uNight, atmosphere.night);
            // Atmospheric lighting (EngineAtmosphere.lighting): the key, the two fills, the grade.
            gl.uniform3fv(prog.uniforms.uKey, atmosphere.key);
            gl.uniform3fv(prog.uniforms.uFillHigh, atmosphere.fillHigh);
            gl.uniform3fv(prog.uniforms.uFillLow, atmosphere.fillLow);
            gl.uniform4fv(prog.uniforms.uGrade, atmosphere.grade);
            gl.uniform1f(prog.uniforms.uRim, atmosphere.rim);
            gl.uniform1f(prog.uniforms.uPale, atmosphere.pale);
            // Contact shading: the occlusion map over the playable square, and how strong.
            const occl = this._occlStrength() && this._occl && this._occl.texture ? this._occl : null;
            gl.activeTexture(gl.TEXTURE5);
            gl.bindTexture(gl.TEXTURE_2D, occl ? occl.texture : this.tex.white);
            gl.uniform1i(prog.uniforms.uOccl, 5);
            gl.uniform2f(prog.uniforms.uOcclMap, occl ? 1 / occl.span : 0, occl ? this._occlStrength() : 0);
            // Broad variation of open ground: how much lighter and darker, and how much the
            // meadow leans toward dry or lush with it. Snow only rolls; it does not turn green.
            // Not on Low: six sines on every piece of ground are what that tier is there to
            // save (docs/PERFORMANCE.md: Low cost 9 % more a frame after the look steps, and
            // 5 % more without this one).
            const vary = this.graphicsQuality === 'low' ? EngineRenderer.GROUND_VARY.none
                : (EngineRenderer.GROUND_VARY[this._theme] || EngineRenderer.GROUND_VARY.summer);
            gl.uniform2f(prog.uniforms.uGroundVary, vary[0], vary[1]);
            gl.uniform4fv(prog.uniforms.uSoil, this._soil || [0.5, 0.45, 0.35, 0]);
            this._nightFactor = atmosphere.night || 0;
            const atmoActive = this.visualStyle !== 'classic' && this.graphicsQuality !== 'low';
            gl.uniform1f(prog.uniforms.uCloudShadow, atmoActive && this.cloudShadows !== false ? (this.graphicsQuality === 'cinematic' ? 0.17 : 0.13) : 0);
            // Seen from high up the light and shade of the hills outweighed the towns (build 1488).
            const plain = this.visualStyle === 'classic';
            gl.uniform1f(prog.uniforms.uCalm, plain ? 0 : EngineRenderer.CALM * this._rise(EngineRenderer.CALM_HEIGHT));
            gl.uniform1f(prog.uniforms.uPane, plain ? 0 : this._rise(EngineRenderer.VILLAGE));
            gl.uniform1f(prog.uniforms.uReliefStrength, atmoActive ? (this.graphicsQuality === 'cinematic' ? 1.0 : 0.65) : 0);
            gl.uniform3fv(prog.uniforms.uSky, this._sky);
            gl.uniform2fv(prog.uniforms.uHaze, cam.haze);
            // The air between: its colour and amount at this hour, and the distance it is counted from.
            gl.uniform4fv(prog.uniforms.uAir, atmosphere.air || [0, 0, 0, 0]);
            gl.uniform2f(prog.uniforms.uAirDist, cam.dist || 1, atmosphere.airRate || 0);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1i(prog.uniforms.uTex, 0);
            if (this._land) this._bindLand(prog.uniforms);
            gl.uniform3fv(prog.uniforms.uEye,cam.localEye || cam.eye);
            // No time reset: the old modulo teleported waves every 68 minutes.
            gl.uniform1f(prog.uniforms.uTime,now/1000);
            gl.uniform1f(prog.uniforms.uSparkle, this._reducedMotion ? 0 : 1);
            gl.uniform1f(prog.uniforms.uPixel, 349 / (this.PH || this.H || 900));      // 20 degrees from top to bottom
            const lens = EngineRenderer.FOCUS, tallNow = this.PH || this.H || 900;
            gl.uniform4f(prog.uniforms.uLensBlur, this._focusNow == null ? lens.line : this._focusNow, lens.band,
                this._postAble() ? lens.blur * this._focusAmount() * tallNow / 1080 : 0, 1 / tallNow);
            gl.uniform1f(prog.uniforms.uGrassTime,(now/1000)%(Math.PI*20));
            // Gusts cross the grass (b1203), unless the viewer asked for less motion.
            gl.uniform1f(prog.uniforms.uGust,this._reducedMotion?0:1);
            gl.uniform1f(prog.uniforms.uClothTime,(this.game?._environmentSeconds||0)%Math.PI);
            gl.uniform1f(prog.uniforms.uClutterFog,this._clutterFogActive?1:0);
            gl.uniform1f(prog.uniforms.uClutterMapSize,this._fow()?.mapSize || 800);
            gl.activeTexture(gl.TEXTURE4);
            gl.bindTexture(gl.TEXTURE_2D,this._clutterVisibilityTex || this.tex.white);
            gl.uniform1i(prog.uniforms.uClutterVisibility,4);
            // The land out of sight, faded (b1345): its map, one over the fog's span, how much.
            const sightOn = this._sightFade > 0 && this._sightTex && this._sightCanvas;
            gl.activeTexture(gl.TEXTURE6);
            gl.bindTexture(gl.TEXTURE_2D, sightOn ? this._sightTex : this.tex.white);
            gl.uniform1i(prog.uniforms.uSightMap, 6);
            gl.uniform2f(prog.uniforms.uSight, sightOn ? 1 / this._sightSize : 0, sightOn ? this._sightFade : 0);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1f(prog.uniforms.uAtmosphere,this.visualStyle === 'classic' ? 0 : 1);
            gl.uniformMatrix4fv(prog.uniforms.uLightMatrix,false,this._lightMatrix);
            gl.uniform1f(prog.uniforms.uShadowStrength,this._shadowStrength);
            gl.uniform1f(prog.uniforms.uShadowTexel,this._shadowTarget ? 1/this._shadowTarget.size : 1);
            gl.uniform1f(prog.uniforms.uShadowDepthPerTexel,this._shadowCamera ? this._shadowCamera.depthPerTexel : 0);
            gl.uniform3fv(prog.uniforms.uShadowRight,this._shadowCamera ? this._shadowCamera.right : this.WHITE);
            gl.uniform3fv(prog.uniforms.uShadowUp,this._shadowCamera ? this._shadowCamera.up : this.WHITE);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D,this._shadowTarget ? this._shadowTarget.texture : this.tex.white);
            gl.uniform1i(prog.uniforms.uShadowMap,1);
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D,this.tex.coast || this.tex.white);
            gl.uniform1i(prog.uniforms.uCoast,2);
            gl.activeTexture(gl.TEXTURE3);
            const detail = this.graphicsQuality === 'low' ? this.tex.paintedCover : this.tex.groundDetail;
            gl.bindTexture(gl.TEXTURE_2D,detail || this.tex.white);
            gl.uniform1i(prog.uniforms.uGroundDetail,3);
            // The gravel painted into dry ground, on every tier since b1360 (High's alone before):
            // it costs nothing more, the texel is read for the grain anyway.
            gl.uniform1f(prog.uniforms.uPebbleGround,this._theme !== 'winter' ? 1 : 0);
            gl.uniform1f(prog.uniforms.uGrayGravel,this._theme === 'desert' ? 0 : 1);
            // Lit snow and sand came out of the tone curve at 0.97 and 0.96 in their
            // brightest channel -- past the top of the bloom's knee (0.78-0.96), so full
            // bloom on near-white ground. These gains bring noon ground to about 0.88.
            gl.uniform1f(prog.uniforms.uGroundGain,this._theme === 'winter' ? 0.89 : (this._theme === 'desert' ? 0.91 : 1));
            gl.uniform4fv(prog.uniforms.uGroundCover,this._groundCover || [0,0,0,0]);
            gl.uniform1f(prog.uniforms.uInstanceWorld, TexGen.TERRAIN_WORLD);
            };
            // The beach's sand, in the land's short program alone; 8 is the corner shade's and the trees'.
            gl.activeTexture(gl.TEXTURE9);
            gl.bindTexture(gl.TEXTURE_2D, this.tex.beachSand || this.tex.white);
            const photos = this._dl.photos && this._dl.photos.length && this._photos && this._photos.sheet ? this._photos : null;
            if (photos) { gl.useProgram(photos.prog); tell(photos.prog); gl.useProgram(this.prog); }
            const plainProgs = this.plainGround === false ? null : this._plainProgs;
            if (plainProgs) { for (const p of plainProgs) { gl.useProgram(p); tell(p); if (p.uniforms.uSand) gl.uniform1i(p.uniforms.uSand, 9); } gl.useProgram(this.prog); }
            tell(this.prog);
            gl.activeTexture(gl.TEXTURE0);

            // Each draw sets only what differs from the one before it (b1082): most of a
            // frame is runs of the same texture, tint and flags, and every uniform call
            // costs the same whether or not it changes anything. Arrays compare by
            // reference, which is safe -- the frame's lists are not changed while drawing.
            const NO_FACE = this._noFace || (this._noFace = { at: [0, 0, 0, 0], to: [0, 0, 0, 0] });
            const NO_CLOTH = this._noCloth || (this._noCloth = [0, 0, 0, 0]);
            const NO_LIGHTS = this._noLocalLights || (this._noLocalLights = new Float32Array(12));
            // The round shadow disc under a unit, a tree or a building is the shadow of Simple
            // lighting and of the far view. Where real shadows are cast it used to stay at 55 %
            // on top of them (asp67, 22 November 2026: "are the simple shadow circles not removed
            // when switching to cinematic?"). It now fades out as the real shadows fade in, and
            // once it is gone it is not drawn at all (EngineRenderer.DISC_UNDER_SHADOW).
            const discShow = Math.max(0, 1 - this._shadowStrength * EngineRenderer.DISC_UNDER_SHADOW), disc = this.tex.shadow;
            const figureFill = this.visualStyle === 'classic' ? 0 : window.EngineAtmosphere.figureFill(atmosphere.night, this._halfH, this._theme);
            const fightFill = this.visualStyle === 'classic' ? 0 : window.EngineAtmosphere.fightFill(atmosphere.night);
            // prog: the long program, or the short one of what the list holds (drawCards).
            const draw = (list, unlit, prog = this.prog) => {
                const U = prog.uniforms;
                let foundation, buildHeight;
                let veg, tex, mat, tint, alpha, uvx, uvy, cloth, face, mood, lights, lit, bones, mist, instanced, bump, fill, both = false;
                for (const obj of list) {
                    if (discShow <= 0 && obj.tex === disc) continue;
                    if (buildHeight !== (obj.buildHeight || 0)) {
                        buildHeight = obj.buildHeight || 0;
                        gl.uniform1f(U.uBuildHeight, buildHeight);
                    }
                    if (this._land && foundation !== (obj.foundation ?? -1)) {
                        foundation = obj.foundation ?? -1;
                        gl.uniform1f(U.uFoundation, foundation);
                    }
                    // An instanced mesh (the grass): the shader places each drawing by its list.
                    // (1: sown on the ground, the grass. 2: particles, squares facing the camera.)
                    const inst = obj.buf.instance ? (obj.buf.stride === 8 ? 2 : 1) : 0;
                    if (inst !== instanced) { gl.uniform1f(U.uInstanced, inst); instanced = inst; }
                    // A unit's bones: sent when they change, and the shader told whether the
                    // mesh has any (uSkin). Batches of one unit follow each other, so a unit
                    // sends its bones once.
                    const b = obj.bones || null;
                    if (b !== bones) {
                        if (b) gl.uniform4fv(U.uBones, b);
                        if (!!b !== !!bones || bones === undefined) gl.uniform1f(U.uSkin, b ? 1 : 0);
                        bones = b;
                    }
                    // The blended pass is drawn unlit (smoke, flames, rings, glass); an entry
                    // that is part of the ground says so and takes the ground's light.
                    const ul = obj.lit ? 0 : unlit;
                    if (ul !== lit) { gl.uniform1f(U.uUnlit, ul); lit = ul; }
                    const ms = obj.mist ? (this.graphicsQuality === 'low' ? 1 : 2) : 0;
                    if (ms !== mist) { gl.uniform1f(U.uMist, ms); mist = ms; }
                    const v = obj.vegetation ? 1 : 0;
                    if (v !== veg) { gl.uniform1f(U.uVegetation, v); veg = v; }
                    if (obj.tex !== tex) { gl.bindTexture(gl.TEXTURE_2D, obj.tex); tex = obj.tex; }
                    // Blades and ground share a texture. Only the blade draw
                    // needs both faces, so do not mark the terrain texture.
                    const two = !!(obj.grassBlades || (obj.tex && obj.tex._twoSided));
                    if (two !== both) { if (two) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE); both = two; }
                    const metal = obj.tex === this.tex.gold || obj.tex === this.tex.iron || obj.tex === this.tex.bronze;
                    const m = obj.material || (obj.tex && obj.tex._mat) || (metal ? 3 : 0);
                    if (m !== mat) { gl.uniform1f(U.uMaterial, m); mat = m; }
                    const nextFill = obj.figure ? figureFill + fightFill * (obj.fight || 0) : 0;
                    if (nextFill !== fill) { gl.uniform1f(U.uFigureFill, nextFill); fill = nextFill; }
                    const bp = obj.bump || 0;
                    if (bp !== bump) { gl.uniform1f(U.uBump, bp); bump = bp; }
                    const t = obj.tint || this.WHITE;
                    if (t !== tint) { gl.uniform3fv(U.uTint, t); tint = t; }
                    const a = (obj.alpha == null ? 1 : obj.alpha) * (obj.tex === disc ? discShow : 1);
                    if (a !== alpha) { gl.uniform1f(U.uAlpha, a); alpha = a; }
                    const ux = obj.uvOff ? obj.uvOff[0] : 0, uy = obj.uvOff ? obj.uvOff[1] : 0;
                    if (ux !== uvx || uy !== uvy) { gl.uniform2f(U.uUvOffset, ux, uy); uvx = ux; uvy = uy; }
                    const c = obj.cloth || NO_CLOTH;
                    if (c !== cloth) { gl.uniform4fv(U.uCloth, c); cloth = c; }
                    // Which face a painted figure wears, and how grim it is.
                    const fc = obj.face || NO_FACE, md = obj.mood || 0;
                    if (fc !== face) { gl.uniform4fv(U.uFaceAt, fc.at); gl.uniform4fv(U.uFaceTo, fc.to); face = fc; }
                    if (md !== mood) { gl.uniform1f(U.uMood, md); mood = md; }
                    const l = obj.localLights || NO_LIGHTS;
                    if (l !== lights) { gl.uniform4fv(U.uLocalLights, l); lights = l; }
                    gl.uniformMatrix4fv(U.uModel, false, obj.model);
                    if(obj.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
                    // A see-through figure is still one thing: its nearest side is laid down first and
                    // only that one painted, or the fallen would be glass with their insides showing.
                    const hull = unlit && m > 9.1 && m < 9.3;
                    if (hull) {
                        gl.colorMask(false, false, false, false); gl.depthMask(true);
                        GLCore.drawMesh(gl, prog, obj.buf, obj.runs);
                        gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
                    }
                    GLCore.drawMesh(gl, prog, obj.buf, obj.runs);
                    if (hull) gl.depthFunc(gl.LESS);
                    if (!unlit && buildHeight > 0 && !two) {
                        // Only the open shell needs reverse faces. Bias them
                        // behind the finished surfaces, including other batches
                        // that share a floor or wall. Restore state immediately.
                        gl.cullFace(gl.FRONT);
                        gl.enable(gl.POLYGON_OFFSET_FILL);
                        gl.polygonOffset(.5, 3);
                        GLCore.drawMesh(gl, prog, obj.buf);
                        gl.disable(gl.POLYGON_OFFSET_FILL);
                        gl.cullFace(gl.BACK);
                    }
                    if(obj.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
                }
                if (both) gl.enable(gl.CULL_FACE);
            };

            // The photographed trees: solid ones with the solid things, ghosts with the blended.
            // Their leaves' edges are softened by the canvas's own samples, not by blending.
            const drawPhotos = ghosts => {
                if (!photos) return;
                gl.useProgram(photos.prog);
                const P = photos.prog.uniforms;
                gl.uniform3fv(P.uTint, this.WHITE);
                gl.uniform1f(P.uAlpha, ghosts ? EngineRenderer.NODE_GHOST : 1);
                gl.uniform1f(P.uUnlit, ghosts ? 1 : 0);
                if (!ghosts) { gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, false); }
                for (const p of this._dl.photos) if (p.ghost === ghosts) {
                    this._photoSheets()[p.sheet].bind(photos.prog);
                    GLCore.drawMesh(gl, photos.prog, p.buf);
                }
                if (!ghosts) { gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, true); }
                gl.useProgram(this.prog);
            };
            // The land after all that stands on it, and the sea after the land (build 1520): what is
            // already covered costs nothing. From the first on, the sea was painted under the whole island.
            const drawPlain = (which, list) => {
                if (!list.length) return;
                const prog = plainProgs[which], P = prog.uniforms;
                gl.useProgram(prog);
                gl.uniform3fv(P.uTint, this.WHITE);
                gl.uniform1f(P.uAlpha, 1);
                gl.uniform1f(P.uFoundation, -1);
                if (which === 2) gl.disable(gl.CULL_FACE);       // a blade has two faces
                let tex;
                for (const o of list) {
                    if (o.tex !== tex) { gl.bindTexture(gl.TEXTURE_2D, o.tex); tex = o.tex; }
                    gl.uniformMatrix4fv(P.uModel, false, o.model);
                    if (which === 2) gl.uniform1f(P.uInstanced, o.buf.instance ? 1 : 0);
                    GLCore.drawMesh(gl, prog, o.buf);
                }
                gl.enable(gl.CULL_FACE);
                gl.useProgram(this.prog);
            };
            // Buildings and units after their cards (build 1563), the finished ones: nothing of them
            // is thrown away pixel by pixel, so of the many walls and limbs behind each other only the
            // front one is worked out. What is still being built stays with the long program.
            const drawCards = (which, list) => {
                if (!list.length) return;
                gl.useProgram(plainProgs[which]);
                draw(list, 0, plainProgs[which]);
                gl.useProgram(this.prog);
            };
            if (plainProgs) {
                const land = [], sea = [], grass = [], solid = [], houses = [], figures = [];
                const card = o => o.buildHeight || o.vegetation || o.mist || o.bump || o.buf.instance ? 0 : o.material || (o.tex && o.tex._mat);
                for (const o of this._dl.opaque) {
                    const m = card(o);
                    (o === this._sea ? sea : o.material === 1 && !o.vegetation ? land : o.grassBlades ? grass : m === 9.25 ? houses : m === 9.2 ? figures : solid).push(o);
                }
                drawCards(3, houses);
                drawCards(4, figures);
                draw(solid, 0);
                drawPhotos(false);
                drawPlain(0, land);
                if (own && own.shade > 0 && this._postFx.occlude(cam, this._halfH, own.shade)) gl.useProgram(this.prog);
                drawPlain(2, grass);
                drawPlain(1, sea);
            } else if (own && own.shade > 0) {
                // The corner shade lies on what stands and on the ground. The grass comes after
                // it: blades would only shade each other, and brown the meadow. So does the open
                // sea: it lies a little lower than the island's own water, and that step was
                // shaded like a corner, a dark line across the water (asp67, build 1485).
                const later = o => o.grassBlades || o === this._sea, after = this._dl.opaque.filter(later);
                draw(after.length ? this._dl.opaque.filter(o => !later(o)) : this._dl.opaque, 0);
                drawPhotos(false);
                if (this._postFx.occlude(cam, this._halfH, own.shade)) gl.useProgram(this.prog);
                if (after.length) draw(after, 0);
            } else { draw(this._dl.opaque, 0); drawPhotos(false); }
            if (own && this._movers?.length) this._postFx.soften(this,cam,this._movers);

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            draw(this._dl.blended, 1);
            drawPhotos(true);
            if (this._dl.late && this._dl.late.length) draw(this._dl.late, 1);
            if (this._fogEntry) draw([this._fogEntry], 1);
            // Not in the second picture: a ping is made to be seen from far off and runs 40
            // units out, which floods a close picture of the fight it comes from.
            if (!inset && this._ringEntries && this._ringEntries.length) draw(this._ringEntries, 1);
            // The scene is finished: onto the canvas, sharpened if it was drawn smaller and
            // focused if that is on. What follows is drawn on the canvas at its own size.
            if (own) {
                const F = EngineRenderer.FOCUS;
                this._postFx.present(CW, CH, { sharpen: own.s < 1 ? EnginePost.SHARPEN : 0,
                    focus: own.focus > 0 ? [this._focusNow == null ? F.line : this._focusNow, F.band, F.blur * own.focus * own.sh / 1080] : null,
                    vignette: own.wanted && this.visualStyle === 'film' ? 0.22 : 0, tone: own.tone });
                gl.useProgram(this.prog);
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                gl.depthMask(false);
            }
            // Cinematic: a wide glow on what is brightest, a good deal more at night. After the
            // fog, so hidden ground cannot glow; before the bars, so they never do.
            if (!inset && this.visualStyle === 'film' && window.EngineBloom) {
                if (this._bloom === undefined) this._bloom = EngineBloom.create(gl);
                if (this._bloom && this._bloom.apply(this.PW || this.W, this.PH || this.H, 0.22 + 0.42 * atmosphere.night, own ? this._postFx.scene : null, atmosphere.night,
                    sky ? EngineSky.discOnScreen(cam, heavens.sun) : null)) {
                    gl.useProgram(this.prog);
                    gl.enable(gl.BLEND);
                    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                    gl.depthMask(false);
                }
            }
            gl.disable(gl.DEPTH_TEST); // bars read over everything, like the old sprites
            draw(this._dl.bars, 1);
            gl.enable(gl.DEPTH_TEST);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
            if (inset) gl.disable(gl.SCISSOR_TEST);
        }

        // The second picture (overhaul step B3): the same world at the same moment from
        // another place. view = { x, z, halfH, yaw, pitch, canvas }, the canvas a 2-D one
        // whose size is the picture's. Drawn into the bottom left corner of the frame and
        // copied out; the camera, the lists and the picture's shape are the main one's again
        // afterwards, whatever happens here.
        _drawSecond(view, now, deltaTime, atmosphere) {
            const c = view.canvas, w = c && c.width, h = c && c.height, PW = this.PW || this.W, PH = this.PH || this.H;
            if (!(w > 0 && h > 0) || w > PW || h > PH) return false;
            const ctx = c.getContext('2d');
            if (!ctx) return false;
            const t = this.cameraTarget;
            const keep = { x: t.x, z: t.z, yaw: this._yaw, pitch: this._pitch, halfH: this._halfH, lookY: this._lookY, cam: this._cam, dl: this._dl };
            t.x = view.x; t.z = view.z;
            this._yaw = view.yaw; this._pitch = view.pitch; this._halfH = view.halfH; this._lookY = 0;
            this._insetAspect = w / h;
            this._insetPass = true;
            this._dl = this._dl2 || (this._dl2 = { opaque: [], blended: [], bars: [], casters: [] });
            try {
                const cam = this._computeCam();
                this._assembleFrame(now / 1000, deltaTime, M().billboard(cam.view));
                this._renderShadows();
                this._drawPicture(cam, atmosphere, now, [0, 0, w, h], true);
                // The drawing buffer counts from the bottom, a canvas from the top.
                ctx.drawImage(this.canvas, 0, PH - h, w, h, 0, 0, w, h);
            } finally {
                t.x = keep.x; t.z = keep.z;
                this._yaw = keep.yaw; this._pitch = keep.pitch; this._halfH = keep.halfH; this._lookY = keep.lookY;
                this._cam = keep.cam; this._dl = keep.dl;
                this._insetAspect = 0; this._insetPass = false;
            }
            return true;
        }
    }

    // What a unit's or building's _engine holds that lives on the card (_recompose).
    EngineRenderer.ON_CARD = new Set(['farEntries', 'midEntries', 'midCaster', 'drawn', 'caster', 'casters', 'structure', 'details', 'detailCasters', 'wear', 'flagParts']);
    EngineRenderer.QUALITY_CHOICES = ['auto', 'cinematic', 'balanced', 'low'];
    // Contact shading: how much light the ground loses right under a wall or a crown, and
    // how many changed tiles of the map are painted in one frame (all 256 at a match's
    // start take eleven frames).
    // Foot soldiers whose left arm is free to swing when they run.
    // Who lets go of something else than an arrow; and from high up a shot is drawn half as large again.
    EngineRenderer.SHOTS = { crossbowman: 'bolt', slinger: 'pebble', axe_thrower: 'axe', priest: 'spark' };
    EngineRenderer.shotScale = halfH => Math.max(1, Math.min(1.5, halfH / 22));
    EngineRenderer.SHIELDLESS = new Set(['militia', 'scout', 'samurai', 'engineer']);
    // From this camera half-height up a unit is drawn from its middle-distance model, where
    // unitPalette is on. At 30 a soldier stands some seventy pixels tall on a 1080-line screen.
    EngineRenderer.MID_UNIT_HALF_H = 30;
    // The shore's rocks: one place every "step" units round the island; a headland of
    // crags where the slow field along the shore is above "headland" (about a sixth of
    // the shore); elsewhere a rock at this share of the places.
    EngineRenderer.COAST = { step: 9, headland: 0.7, scatter: 0.55 };
    // The trees of each land (overhaul step A5), most common first, and how each is
    // drawn: the style EngineMesh.seasonalTree builds it in (none: the oak, built in
    // _resourceEntries), the tint of its foliage (true: leaves, untinted), whether that is
    // needles (b1347: the conifers' worldNeedles, else worldFoliage's leaves), whether snow
    // lies on it, and how wide the soft shadow at its foot is against an oak's; and how far its
    // crown reaches from the trunk at size 1 (b1331, measured from the meshes), which sets
    // where its young trees stand.
    // A chunk of forest is a draw per texture and tint, so the kinds of a land share
    // tints where a tint of their own would hardly be seen: the olive has the oak's, the
    // tall pine the pine's, the thorn the acacia's. Only the cypress and the palm, whose colour
    // is half of what they are, have their own: one draw more per chunk in two lands,
    // none in the third.
    // How near another tree stands for a tree to count as one of a wood (_youngTrees).
    EngineRenderer.YOUNG_REACH = 16;
    // A young tree stands this share of the two crowns' radii from its tree: they overlap by a
    // fifth (b1331). The young oak's coarse crown, at size 1, reaches YOUNG_OAK_CROWN.
    EngineRenderer.YOUNG_OVERLAP = 0.8;
    EngineRenderer.YOUNG_OAK_CROWN = 2.4;
    EngineRenderer.TREES = { summer: ['oak', 'olive', 'cypress'], winter: ['pine', 'tallPine', 'bare'], desert: ['acacia', 'palm', 'thorn'] };
    EngineRenderer.TREE_LOOK = {
        oak: { shade: 1, crown: 2.65, leaves: [.82, .88, .74] },
        olive: { style: 'olive', foliage: true, shade: 0.85, crown: 2.7 },
        cypress: { style: 'cypress', foliage: [0.72, 0.84, 0.62], needles: true, shade: 0.55, crown: 0.8 },
        pine: { style: 'pine', foliage: [0.82, 0.94, 1], needles: true, snow: true, shade: 1, crown: 1.9 },
        tallPine: { style: 'tallpine', foliage: [0.82, 0.94, 1], needles: true, snow: true, shade: 0.85, crown: 1.5 },
        // plain: thin wood or fronds. A photograph tears a twig, and there is little to save:
        // it is drawn as it is at every distance (b1517).
        bare: { style: 'bare', plain: true, shade: 0.8, crown: 1.95 },
        acacia: { style: 'desert', foliage: [0.78, 0.78, 0.66], shade: 1, crown: 2.75 },
        palm: { style: 'palm', plain: true, foliage: [0.74, 0.92, 0.62], shade: 0.7, crown: 3.05 },
        thorn: { style: 'thorn', foliage: [0.78, 0.78, 0.66], shade: 0.75, crown: 1.8 }
    };
    // Undergrowth: the share of trees with a shrub or two at their foot, and its tint.
    // The tint is one a tree of the land already has (the oak's none, the pine's, the
    // acacia's), for the same reason the kinds share theirs.
    // A berry bush's size (b1342): 0.7 of what it was first drawn at (asp67: half was too small).
    EngineRenderer.BERRY_BUSH_SIZE = 0.7;
    // A stone or gold node's outcrop (b1342): half its width, its height, half its depth
    // scale of EngineMesh.outcrop (which is 2 across, 1 high). Gold's is 0.88 of it.
    EngineRenderer.OUTCROP_SIZE = [1.9, 2.3, 1.9];
    EngineRenderer.UNDERGROWTH = { summer: { share: 0.45, tint: null }, winter: { share: 0.25, tint: EngineRenderer.TREE_LOOK.pine.foliage, snow: true },
        desert: { share: 0.3, tint: EngineRenderer.TREE_LOOK.acacia.foliage } };
    // The bushes that are photographed (build 1572): their kinds on the sheet, a photograph's edge
    // in texels, and their greens in each land. A berry bush's leaves are lighter than a tree's
    // (asp67, b1342: "still too dark green"), so that food is told from wood.
    EngineRenderer.BUSHES = ['wild', 'under', 'berry'];
    EngineRenderer.BUSH_TILE = 96;
    EngineRenderer.BUSH_LOOK = {
        summer: { wild: [1.224, 1.26, 1.044], under: [.972, 1.044, .756], berry: [1.548, 1.548, 1.296] },
        winter: { wild: [1.224, 1.35, 1.422], under: [.846, .972, 1.026], berry: [1.602, 1.692, 1.656], snow: true },
        desert: { wild: [1.278, 1.26, 1.08], under: [.72, .738, .576], berry: [1.152, 1.152, .9] } };
    // Its photograph has no shadows of its own leaves on it, and came out lighter than the bush
    // beside it: measured at 22, 42 and 70 degrees on the three lands.
    EngineRenderer.BUSH_PHOTO_LIGHT = { wild: .9, under: .9, berry: .86 };
    // The bushes' size, their berries' and the greens above are asp67's own setting, found on the
    // comparison page (30 December 2026).
    EngineRenderer.BERRY_SHRUB_SIZE = .943;
    EngineRenderer.BERRY_SIZE = .64;
    // A photograph knows its depth roughly, and swallowed some of the berries hanging on it.
    EngineRenderer.BUSH_PHOTO_BEHIND = .1;
    // A slow field over the map, 0 to 1, the same for the same place: value noise on a
    // lattice of 70 units, so a stand of one kind is a few dozen trees across.
    // The desert's stones: rust and sand, for its single pebbles and its beds of them.
    EngineRenderer.DESERT_STONE = [[0.82, 0.6, 0.42], [0.9, 0.8, 0.62]];
    EngineRenderer.standField = (x, z) => {
        const at = (ix, iz) => { let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
        const gx = x / 70, gz = z / 70, x0 = Math.floor(gx), z0 = Math.floor(gz), fx = gx - x0, fz = gz - z0;
        const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
        return (at(x0, z0) * (1 - sx) + at(x0 + 1, z0) * sx) * (1 - sz) + (at(x0, z0 + 1) * (1 - sx) + at(x0 + 1, z0 + 1) * sx) * sz;
    };
    // How a site shows it is used up (b1344, see _resourceStage): an outcrop's left third goes
    // under 2/3 of it left, its right under 1/3; a berry bush has eight clusters, one picked
    // every eighth; RUBBLE broken stones lie where each third of an outcrop stood.
    EngineRenderer.OUTCROP_STAGES = [2 / 3, 1 / 3];
    // A felled tree (b1362, _felledTree): its log's radius and length at size 1, as thick as the
    // kind's trunk and about as long; a thorn's is three stems. A young tree is a stump from
    // YOUNG_FELLED on, when its tree's log is half gone. Snow lies on a log as on a crown.
    EngineRenderer.FELLED = { oak: [0.36, 3.0], olive: [0.32, 2.4], cypress: [0.2, 2.6], pine: [0.28, 4.0], tallPine: [0.26, 5.0],
        bare: [0.28, 3.2], acacia: [0.28, 3.2], palm: [0.22, 4.2], thorn: [0.08, 1.7, 3] };
    EngineRenderer.TREE_SNOW = [.87, .92, .96];
    // Cut faces (b1363, _cutFace): end grain in the bark's batch, whose material is FOREST_BARK
    // (the wood class, 6, marked for the shader).
    EngineRenderer.PANES = { glass: 10, paper: 11, hall: 12 };   // a building's windows, as materials (EngineBuildings, pane)
    EngineRenderer.FOREST_BARK = 6.25;
    EngineRenderer.LANTERN_POOLS = [[.045, 3.1, [1, .47, .12], .17], [.035, 1.6, [1, .47, .10], .18]];   // height, width, colour, strength
    EngineRenderer.LANTERN_LIGHT = .74;   // a worker's lantern: a fifth less light in the picture than at 1 (asp67, 23 December 2026)
    EngineRenderer.LANTERN_FAR = 60;      // half-height from which its glow stops shrinking on screen
    // Watching from above (build 1488). Heights are halfH.
    EngineRenderer.CALM = .55;                // how much the hills' light and shade steps back (asp67: half) ...
    EngineRenderer.CALM_HEIGHT = [28, 72];    // ... from nothing at the first height to all of it at the second
    EngineRenderer.VILLAGE = [14, 60];        // the same for the light round the houses at night
    EngineRenderer.VILLAGE_POOL = { town_center: 1.25, house: .85, farm: 0, other: .8 };
    EngineRenderer.ALARM = { near: 34, far: 94, day: .12, night: .34 };   // the red of a fight: what is left of it nearby, by day and at night
    EngineRenderer.ORDER = { alpha: .42, refused: .6, ring: .62, width: .7 };   // order lines, against what they were
    EngineRenderer.FIELD_LOW = .3;
    EngineRenderer.CLOSE_DUST = 16;
    EngineRenderer.YOUNG_FELLED = 2;
    EngineRenderer.BERRY_CLUSTERS = 8;
    EngineRenderer.RUBBLE = 4;
    // How solid a remembered resource node is drawn in the model's view (build 1311). Less
    // faint than a remembered building or unit (0.62), on asp67's word, 27 November 2026: a
    // ghost is drawn unlit and shadowless already, the haze over explored ground lies on top
    // of it, and late in a match nearly every node a seat knows is one.
    EngineRenderer.NODE_GHOST = 0.8;
    // About how much of the world a photograph of a tree shows (_treesNear).
    EngineRenderer.SHARED_BUILDINGS = true;     // false: every building by itself, to compare (build 1522)
    EngineRenderer.PHOTO_TREE = 8;
    // Focus on a close-up (tiltShift): full from a camera half-height of near down, none
    // from far up; the sharp band lies around line of the picture (0.5 = its middle,
    // where the camera looks), band of the picture's height to either side; blur is the
    // radius at the picture's top and bottom edge, in pixels of a 1080-line picture.
    // lineMin, lineMax: how near the picture's bottom and top a shot may put the sharp line
    // (step B5); pullRate: how fast the line travels to where it is wanted, per second.
    EngineRenderer.FOCUS = { near: 14, far: 28, line: 0.5, band: 0.17, blur: 5, lineMin: 0.24, lineMax: 0.76, pullRate: 3 };
    EngineRenderer.CONTACT = 0.7;
    EngineRenderer.GROUND_VARY = { summer: [0.11, 0.55], desert: [0.09, 0.3], winter: [0.07, 0.0], none: [0, 0] };
    // Worn ground. What one pass adds, of 255 (so some twenty workers' passes show and
    // forty make a path); what a death and a fallen building leave; what a new building
    // packs around itself and before its door; and what a standing building is topped up
    // by every thirty seconds, against the regrowth (twice that before the door).
    EngineRenderer.TREAD = { foot: 6, horse: 9, siege: 16, fallen: 46, ruin: 150, apron: 85, door: 190, upkeep: 4 };
    // The bare soil of each land: how dark against the palette's soil, and how far worn
    // ground goes toward it.
    EngineRenderer.WORN = { summer: [0.92, 0.85], desert: [0.84, 0.55], winter: [0.9, 0.5] };
    // How much of a round shadow disc the real shadows take away where they are at full
    // strength: all of it. (0.45 until build 1229, which left the disc at 55 % under them.) The
    // real shadows fade out between a view height of 100 and 160, and the disc comes back with it.
    EngineRenderer.DISC_UNDER_SHADOW = 1;
    // How much of that is shown. asp67, 22 November 2026: "the dirt paths the units leave behind
    // are too dominant, can we make them 50% transparent ... so that they match into the scene
    // more?" So a path is half ground and half soil at its most worn, in every land. What is
    // worn, where and how fast is unchanged, and so is the thinner grass on a path.
    EngineRenderer.WORN_SHOW = 0.5;
    // And of that, per land. asp67, 15 December 2026: "Tone down the dirt texture for summer by
    // 25%, winter by 10% and desert by 50%." The earth, its clods and stones are laid over the
    // ground this much more thinly; where, how wide and how fast paths wear is unchanged.
    EngineRenderer.WORN_TONE = { summer: 0.75, desert: 0.5, winter: 0.9 };
    // A building's yard (b1427): the earth round it is bare while it stands, worn in full along
    // its walls and less and less out to where the grass is back. asp67, 15 December 2026: a dirt
    // area round the houses, "fainter than the dirt paths by 25%", with a few stones or tufts in it
    // as a path has. The shader draws it as a path worn this far and lays it on a quarter more
    // thinly (EngineAtmosphere: YARD_SHOW). Not on a farm, whose field is its own ground.
    EngineRenderer.YARD = 1;
    // A flower against the size it was first given (build 1204): its height over the ground and
    // the size of its head. The stems keep their thickness.
    EngineRenderer.FLOWERS = { height: 0.5, head: 0.5 };
    // How far from the middle the ground scatter is sown, and how many of each thing for
    // a count given for the 800 map: 60 inside the map's edge (340 there), and as many
    // per area on any size. On the 800 map every count is its own, so its scatter is as
    // it was.
    EngineRenderer.scatterReach = (mapSize = TexGen.MAP_SIZE) => {
        const half = (mapSize > 0 ? mapSize : 800) / 2 - 60, k = (half / 340) * (half / 340);
        return { half, many: n => Math.round(n * k) };
    };
    EngineRenderer.CONTACT_TILES_PER_FRAME = 24;
    EngineRenderer.RESOLUTION_CAP = { low: 1, balanced: 1.5, cinematic: 2 };
    window.EngineRenderer = EngineRenderer;
})();
