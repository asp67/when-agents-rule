const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function scene() {
    const s = vm.createContext({window:{}, console});
    for (const file of ['simulation/rng','simulation/math','simulation/island','engine/math3d',
        'engine/mesh','engine/texgen','engine/buildings','engine/sky','engine/atmosphere','engine/gamerenderer']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',file+'.js'),'utf8'),s);
        Object.assign(s,s.window);
    }
    const r = Object.create(s.EngineRenderer.prototype);
    r.tex = {mote:{}};
    r._buf = (kind,args) => s.EngineMesh[kind](...args);
    return {r,mesh:s.EngineMesh};
}

test('the two alarm fronts stay centred on off-grid hits and cover the full radius at every zoom',()=>{
    const {r} = scene();
    r._land = {step:2.5};
    for (const x of [-16.25,-16.24,0,1.2499,1.25]) for (const radius of [4,8.75,23,42,49]) {
        const z = -x, inner = 4+(radius-4)*.6;
        const entry = r._terrainAlarm(x,z,radius,inner,.38);
        const {buf,model,uvOff,tint} = entry;
        assert.ok(entry.additive && entry.alpha===.38);
        assert.equal(tint[0],1/radius);
        assert.equal(tint[1],1/inner);
        const last=buf.uvs.length-2;
        for (const [axis,hit] of [x,z].entries()) {
            const start = model[12+2*axis]+buf.positions[axis*2];
            assert.ok(Math.abs(start-hit-uvOff[axis])<1e-6);
            assert.ok(uvOff[axis]<=-radius && uvOff[axis]+buf.uvs[last+axis]>=radius);
        }
    }
});

test('alarm triangles follow both halves of each terrain cell as a settlement is graded',()=>{
    const {r,mesh}=scene();
    for (const size of [800,1200]) {
        const land=r._land=mesh.settledGround(size*1.25,size);
        const {buf,model}=r._terrainAlarm(56,-65,30,20,.43);
        const x=i=>model[12]+buf.positions[i*3], z=i=>model[14]+buf.positions[i*3+2];
        for (const pads of [[],[{x:56,z:-65,ex:6,ez:5}]]) {
            land.grade(pads);
            for (let k=0;k<buf.indices.length;k+=3) {
                const [a,b,c]=buf.indices.slice(k,k+3);
                const height=i=>land.at(x(i),z(i));
                const ground=land.at((x(a)+x(b)+x(c))/3,(z(a)+z(b)+z(c))/3);
                const face=(height(a)+height(b)+height(c))/3;
                assert.ok(Math.abs(ground-face)<1e-5);
                assert.ok(face+model[13]>ground && face+model[13]<ground+.2);
            }
        }
    }
});
