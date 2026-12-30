'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = vm.createContext({ window: {} });
for (const name of ['grass', 'sky', 'atmosphere']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/engine', name + '.js'), 'utf8'), scope);
}
const { EngineGrass, EngineAtmosphere: { vertex, fragment } } = scope.window;

test('summer blades spread in world units after stretching, along the lean of each real blade', () => {
    const scale = vertex.indexOf('p.xz *= size');
    const spread = vertex.indexOf('p.xz -= aNormal.xz * (5.0 * aUv.x)');
    const turn = vertex.indexOf('local.xyz = vec3(c*p.x');
    assert.ok(scale >= 0 && scale < spread && spread < turn);
    for (const [quality, count] of [['cinematic', 8], ['balanced', 6]]) {
        const { positions, normals, uvs, indices } = EngineGrass.tuftMesh('summer', quality);
        assert.equal(indices.length, count * 3);
        const tints = new Set();
        for (let i = 0; i < indices.length; i += 3) {
            const corners = indices.slice(i, i + 3);
            const tip = corners.find(k => positions[3*k+1] > .1);
            const tint = uvs[2*tip+1];
            assert.ok(tint >= .855 && tint <= 1.105);
            tints.add(tint);
            for (const k of corners) {
                assert.equal(uvs[2*k+1], tint, 'brightness is constant along one blade');
                const dx = -5 * normals[3*k] * uvs[2*k];
                const dz = -5 * normals[3*k+2] * uvs[2*k];
                assert.ok(Math.abs(Math.hypot(dx, dz) - .15) < 1e-6);
                assert.ok(dx * positions[3*tip] + dz * positions[3*tip+2] > 0);
                assert.ok(normals[3*k+1] > .95, 'both faces keep their upward light');
            }
        }
        assert.ok(tints.size > 1);
    }
});

test('the meadow tint stays on spread blades, and only grass mirrors its lean on back faces', () => {
    for (const theme of ['winter', 'desert']) {
        const dry = EngineGrass.tuftMesh(theme);
        assert.equal(dry.indices.length, (theme === 'desert' ? 5 + 2 * 3 : 5) * 3);      // the desert's has the savanna's two stalks, three triangles each (b1573)
        assert.ok(dry.uvs.every((v,i) => i % 2 ? v < 0 : v > 0 && v < .10));
        assert.deepEqual(dry, EngineGrass.tuftMesh(theme, 'balanced'));
    }
    assert.ok(EngineGrass.stoneMesh().uvs.every((v, i) => i % 2 || v < 0));
    const sown = vertex.slice(vertex.indexOf('} else if (sown) {'), vertex.indexOf('vec4 world = uModel'));
    assert.match(sown, /if \(aUv\.y < 0\.0\) \{[^}]*vInst\.rgb = -aUv\.y/);
    assert.match(sown, /if \(aUv\.y > 0\.0\) \{[^}]*vInst\.rgb = aUv\.y \* \(aPosition\.y > 0\.1 \? tip : root\);/);
    assert.doesNotMatch(sown, /texture2D|uGrassTime/);
    // Patches from noise, read at the root. Anything periodic shows as a woven pitch (b1425).
    assert.match(sown, /meadowNoise\(vec2\([^;]*at\.x/);
    assert.match(sown, /vec2 at = aInstance\.xy/);
    const meadow = sown.slice(sown.indexOf('} else if (aUv.y > 0.0)'), sown.indexOf('vInst.rgb = aUv.y'));
    assert.doesNotMatch(meadow, /fract\(|sin\(|cos\(/);
    assert.match(fragment, /if \(uVegetation > 0\.5 && vPebble < 0\.5 && !gl_FrontFacing\) n\.xz = -n\.xz;/);
});
