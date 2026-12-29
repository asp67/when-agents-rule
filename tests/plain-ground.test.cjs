// Build 1520: the land, the open sea and the grass are drawn with short programs of their own,
// after what hides them, and the sea is no longer painted under the whole island.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js', 'js/simulation/island.js', 'js/engine/math3d.js', 'js/engine/mesh.js', 'js/engine/glcore.js', 'js/engine/sky.js', 'js/engine/atmosphere.js']) {
    vm.runInContext('Object.assign(globalThis, window);', scope);
    vm.runInContext(read(f), scope);
}
const A = scope.window.EngineAtmosphere, G = scope.window.GLCore;
const settled = ['uMaterial', 'uVegetation', 'uMist', 'uBuildHeight', 'uBump', 'uFigureFill', 'uUnlit'];

test('a short program settles what is not its own, and declares none of it as well', () => {
    for (const [of, material, grass] of [['land', 1, 0], ['sea', 2, 0], ['grass', 0, 1]]) {
        const { vertex, fragment } = A.plain(of);
        assert.match(fragment, new RegExp('#define uMaterial ' + material + '\\.0'));
        for (const src of [vertex, fragment]) assert.match(src, new RegExp('#define uVegetation ' + grass + '\\.0'));
        for (const n of settled) {
            assert.match(fragment, new RegExp('#define ' + n + ' \\d\\.0'), of + ' ' + n);
            for (const line of fragment.split('\n')) if (/^\s*uniform /.test(line)) assert.doesNotMatch(line.split('//')[0], new RegExp('\\b' + n + '\\b'), of + ' ' + n);
        }
    }
});

// Build 1563: on a weak graphics chip the buildings and units after their cards cost a fifth of the
// frame more than the models before them, most of it for walls and limbs that others hide.
test('the finished buildings and the units after their cards have a short program each', () => {
    for (const [of, material] of [['house', '9.25'], ['figure', '9.2']]) {
        const { vertex, fragment } = A.plain(of);
        assert.ok(fragment.includes('#define uMaterial ' + material + '\n'), of);
        for (const n of settled.filter(n => n !== 'uMaterial' && n !== 'uFigureFill')) {
            assert.match(fragment, new RegExp('#define ' + n + ' 0\\.0'), of + ' ' + n);
            for (const line of fragment.split('\n')) if (/^\s*uniform /.test(line)) assert.doesNotMatch(line.split('//')[0], new RegExp('\\b' + n + '\\b'), of + ' ' + n);
        }
        // Whatever throws a pixel away belongs to something the compiler has just been told it is not.
        for (const m of fragment.matchAll(/^.*discard.*$/gm)) assert.match(fragment.slice(0, m.index + m[0].length).slice(-420), /uBuildHeight > 0\.0|uMaterial > 7\.1|uVegetation > 0\.5/);
        assert.match(vertex, /uniform float uSkin;/); assert.match(fragment, /uniform float uFigureFill;/);
    }
    const src = read('js/engine/gamerenderer.js');
    assert.match(src, /\['land', 'sea', 'grass', 'house', 'figure'\]\.map/);
    // What is still being built is cut off at its height: that is the long program's work.
    assert.match(src, /const card = o => o\.buildHeight \|\| o\.vegetation \|\| o\.mist \|\| o\.bump \|\| o\.buf\.instance \? 0 : /);
    assert.match(src, /drawCards\(3, houses\);\s*drawCards\(4, figures\);\s*draw\(solid, 0\);/);
});

test('no blade is thrown away pixel by pixel: a tuft stands or is gone as a whole', () => {
    const { vertex, fragment } = A.plain('grass');
    assert.equal((A.fragment.match(/discard/g) || []).length - (fragment.match(/discard/g) || []).length, 2);
    // What is left belongs to materials the compiler has just been told it is not.
    for (const m of fragment.matchAll(/^.*discard.*$/gm)) assert.match(fragment.slice(0, m.index + m[0].length).slice(-260), /uBuildHeight|uMaterial > 7\.1/);
    assert.match(vertex, /if \(gone\(vRoot\)\) gl_Position = vec4\(2\.0,2\.0,2\.0,1\.0\);/);
    // The same rule as the long program's, to the number.
    for (const src of [A.fragment, vertex]) {
        assert.match(src, /mix\(0\.06,0\.90,\w+Hash\(floor\(\w+\*7\.0\)\s*\+\s*3\.0\)\)/);
        assert.match(src, /0\.05 \+ 0\.85\*hold\*sqrt\(hold\)/);
    }
    assert.match(vertex, /\+ 0\.16\*vec2\(sin\(root\.y\*3\.7 \+ root\.x\*1\.9\), sin\(root\.x\*4\.1 - root\.y\*1\.6\)\)/, 'both wanders start from the root');
});

test('programs are started together and asked afterwards', () => {
    const asked = [], gl = new Proxy({}, { get: (t, k) => /^[A-Z][A-Z0-9_]*$/.test(k) ? k : (...a) => {
        asked.push(k); return /ACTIVE/.test(a[1]) ? 0 : k === 'getShaderParameter' || k === 'getProgramParameter' ? true : {}; } });
    const fetch = G.startProgram(gl, 'v', 'f');
    assert.ok(asked.includes('linkProgram') && !asked.some(k => /Parameter/.test(k)));
    assert.ok(fetch().uniforms && asked.includes('getProgramParameter'));
});

test('the sea is drawn after the land, and both after what stands on them', () => {
    const src = read('js/engine/gamerenderer.js'), from = src.indexOf('if (plainProgs) {\n'.replace('\n', src.includes('\r\n') ? '\r\n' : '\n'));
    const at = ['draw(solid, 0)', 'drawPhotos(false)', 'drawPlain(0, land)', '.occlude(cam', 'drawPlain(2, grass)', 'drawPlain(1, sea)'].map(s => src.indexOf(s, from));
    assert.ok(from > 0 && at.every((v, i) => v > 0 && (!i || v > at[i - 1])), at.join());
});
