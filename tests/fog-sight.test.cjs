// Build 1345: the spectator's fog in three plain tiers (asp67: "in some places hard to tell
// what is revealed and what not"). Unscouted land is a thick, light cloud the land's colours
// no longer show through; land seen and now out of sight has no veil but is drawn in faded
// colour, from a feathered map of where nothing is in sight; in sight is full colour. Since
// build 1485 a player sees the same three tiers. Presentation only: the fog's grid and what it hides are the rules'.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function fogFor(spectatorMode) {
    const N = 20, puts = [];
    const ctx2d = c => () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData(img) { puts.push({ canvas: c, data: img.data }); },
        drawImage() {}, save() {}, restore() {}, clearRect() {}, fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }), set filter(v) {}, set fillStyle(v) {} });
    const document = { createElement: () => { const c = { width: 0, height: 0 }; c.getContext = ctx2d(c); return c; } };
    const ctx = vm.createContext({ Math, console, document, Uint8ClampedArray });
    vm.runInContext('globalThis.window = globalThis', ctx);
    for (const f of ['js/fogofwar.js', 'js/fog-display.js']) vm.runInContext(read(f), ctx, { filename: f });
    const Fog = vm.runInContext('FogOfWarManager', ctx);
    const game = { renderer: { units: [], buildings: [] }, terrain: { size: 40, resources: [] }, player: { units: [], buildings: [] }, unitVision: () => 6, spectatorMode };
    const f = new Fog(game);
    // The west half in sight, a strip beyond it seen, the east never.
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) f.fogGrid[z * N + x] = x < 10 ? 2 : x < 13 ? 1 : 0;
    puts.length = 0; f.paintFog();
    return { Fog, f, N, puts };
}

test('unscouted land lies in a thick grey fog, and land out of sight has no veil but faded colour', () => {
    const { Fog } = fogFor(true), T = Fog.FOG_TONES;
    assert.ok(T.spectator.unexplored[3] >= 200, 'thick enough that the land does not show through: ' + T.spectator.unexplored[3]);
    assert.ok(T.spectator.unexplored.slice(0, 3).every((c, i) => c > [92, 101, 116][i]), 'lighter than it was');
    assert.equal(T.spectator.explored[3], 0, 'no veil over land seen');
    // Fog, not a dark veil: a light to medium grey, the same for both (build 1484, asp67).
    for (const [who, tone] of Object.entries(T)) for (const [what, c] of Object.entries(tone)) {
        const rgb = Array.from(c).slice(0, 3);
        assert.ok(Math.min(...rgb) >= 128 && Math.max(...rgb) <= 192, `${who} ${what}: ${rgb}`);
        assert.ok(Math.max(...rgb) - Math.min(...rgb) <= 14, `${who} ${what} is grey`);
    }
    assert.deepEqual(Array.from(T.player.unexplored).slice(0, 3), Array.from(T.spectator.unexplored).slice(0, 3));
    assert.ok(T.player.unexplored[3] >= 212, 'and hides no less than it did');
    assert.equal(T.player.explored[3], 0, 'nor for a player: it is remembered, not misty (build 1485)');
    assert.equal(Fog.sightFade({ spectatorMode: true }), Fog.OUT_OF_SIGHT);
    assert.equal(Fog.sightFade({ spectatorMode: false }), Fog.OUT_OF_SIGHT, 'the same for a player');
    assert.equal(Fog.sightFade(null), 0);
    assert.equal(Fog.OUT_OF_SIGHT, 0.65, 'a third of its colour is left, enough to know the land by');
});

test('the out-of-sight map is opaque wherever nothing is in sight, for a player as for a spectator', () => {
    const { f, N, puts } = fogFor(true);
    const sight = puts.find(p => p.canvas === f.sightCanvas);
    assert.ok(sight, 'drawn');
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) assert.equal(sight.data[(z * N + x) * 4 + 3], x < 10 ? 0 : 255, x + ',' + z);
    assert.equal(f.sightDisplayCanvas.width, f.fogDisplayCanvas.width / 2, 'a fade needs no sharper edge than the mist');
    assert.equal(f.fogDirty, true);
    const player = fogFor(false), own = player.puts.find(p => p.canvas === player.f.sightCanvas);
    assert.deepEqual(Array.from(own.data), Array.from(sight.data));
});

test('the shader fades the land out of sight from that map, not the mist and not what is drawn unlit', () => {
    const shader = read('js/engine/atmosphere.js'), renderer = read('js/engine/gamerenderer.js');
    assert.match(shader, /uniform sampler2D uSightMap;/);
    assert.match(shader, /if \(uSight\.y > 0\.0 && uMist < 0\.5\) \{\s+float away = texture2D\(uSightMap, vWorld\.xz\*uSight\.x \+ 0\.5\)\.a\*\(1\.0-uUnlit\);/);
    assert.match(shader, /mix\(col, vec3\(gray\), away\*uSight\.y\)\*\(1\.0 - 0\.1152\*away\)/,
        'the visibility mask controls dimming independently of the desaturation setting');
    // Its own texture unit, over the fog plane's square.
    assert.match(renderer, /gl\.activeTexture\(gl\.TEXTURE6\);[\s\S]{0,200}gl\.uniform1i\((?:this\.)?prog\.uniforms\.uSightMap, 6\);/);
    assert.match(renderer, /this\._sightSize = fow\.displayWorldSize \|\| fow\.mapSize \|\| 800;/);
    assert.equal((renderer.match(/TEXTURE6/g) || []).length, 1, 'no other map on that unit');
});

test('the player and spectator clear both the visible cell and its filter footprint',()=>{
    for (const spectator of [false,true]) {
        const {f,N,puts}=fogFor(spectator);
        const mask=puts.find(p=>p.canvas===f._scratchCanvas).data;
        const alpha=x=>mask[(N*5+x)*4+3];
        assert.equal(alpha(9),255);
        assert.equal(alpha(10),255);
        assert.ok(alpha(11)<255 && alpha(11)>alpha(12) && alpha(12)>0);
        assert.equal(alpha(13),0);
        const old=f._clearMask;
        f.fogGrid.fill(1);
        f.fogGrid[0]=2;
        f.paintFog();
        assert.equal(f._clearMask,old);
        assert.equal(alpha(9),0,'an old opening disappears when the unit moves');
        assert.equal(f.fogGrid[9],1,'the display mask never changes exploration');
        assert.equal(mask[3],255);
        assert.equal(mask[(N-1)*4+3],0,'no wrap at the map edge');
    }
});
