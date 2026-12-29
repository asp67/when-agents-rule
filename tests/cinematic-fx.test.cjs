'use strict';
// Building effects across all lighting styles: fire by damage tier at
// fixed places on the roof, steady for a viewer who asked for less motion, rubble that
// fades on the match's own clock.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

function fx(extra = {}) {
    const ctx = vm.createContext({ Math, Float32Array, String, window: {}, ...extra });
    vm.runInContext(fs.readFileSync(path.join(root, 'js/engine/fx.js'), 'utf8'), ctx);
    return ctx.window.EngineFx;
}
// A frame's worth of drawing context, recording what was drawn.
function frame() {
    const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const sizes = [];   // one scaling per drawn entry, in drawing order
    const m3 = { multiply: (a, b) => a, translation: (x, y, z) => ({ x, y, z }), scaling: (x, y, z) => { sizes.push([x, y, z]); return I(); }, rotationY: () => I() };
    const dl = { blended: [], opaque: [] };
    return { m3, bb: I(), quad: 'quad', ringBuf: 'disc', boxBuf: 'box', tex: { mote: 'mote', rock: 'rock' }, dl, sizes };
}
const house = (hp, id = 'building_abc') => ({ id, x: 100, z: -50, health: hp, maxHealth: 1, _fireBox: { ex: 3, ez: 3, ey: 5 } });

test('damage tiers: smoke under 70 %, flames under 45 %, a blaze under 20 %', () => {
    const F = fx();
    assert.deepEqual([0.9, 0.69, 0.44, 0.19].map(F.tier), [0, 1, 2, 3]);
    const count = hp => { const f = frame(); const lights = F.burning(house(hp), hp, 10, false, f); return { n: f.dl.blended.length, lights, add: f.dl.blended.filter(e => e.additive).length }; };
    assert.equal(count(0.9).n, 0, 'a sound building draws nothing');
    const smoke = count(0.6);
    assert.ok(smoke.n > 0 && smoke.add === 0 && smoke.lights === null, 'smoke only: no flame, no light');
    const fire = count(0.3), blaze = count(0.1);
    assert.ok(fire.add > 0 && fire.lights instanceof Object);
    assert.ok(blaze.add > fire.add && blaze.n > fire.n, 'a blaze is more of everything');
    assert.equal(Array.from(blaze.lights).filter((v, i) => i % 4 === 3 && v > 0).length, 3, 'three lights, as the shader takes');
});

test('fires sit at fixed places inside the walls, on the side facing the camera', () => {
    const F = fx();
    const b = house(0.1);
    const a1 = F.spots(b, 3), a2 = F.spots(b, 3);
    assert.deepEqual(JSON.parse(JSON.stringify(a1)), JSON.parse(JSON.stringify(a2)), 'the same every frame');
    for (const s of a1) {
        assert.ok(Math.abs(s.x - b.x) <= b._fireBox.ex && Math.abs(s.z - b.z) <= b._fireBox.ez);
        assert.ok(s.y > 1 && s.y <= b._fireBox.ey + 0.3, 'on the roof, not above it');
    }
    const south = F.spots(b, 3, [b.x, 50, b.z + 100]), north = F.spots(b, 3, [b.x, 50, b.z - 100]);
    const mean = l => l.reduce((a, s) => a + s.z, 0) / l.length;
    assert.ok(mean(south) > mean(north), 'they lean toward the eye');
    assert.notDeepEqual(JSON.parse(JSON.stringify(F.spots(house(0.1, 'building_other'), 3))), JSON.parse(JSON.stringify(a1)));
});

test('for reduced motion the flames hold still and no embers rise', () => {
    const F = fx();
    const at = (t, still) => { const f = frame(); F.burning(house(0.1), 0.1, t, still, f); return f; };
    // The fire material carries its two rolling offsets and fuel width in tint.
    const flames = f => f.dl.blended.filter(e=>e.material===8).map(e=>[e.tint,e.alpha,e.model.y]);
    assert.equal(flames(at(3,false)).length,9);
    assert.deepEqual(flames(at(3, true)), flames(at(7.3, true)), 'the same flames at any moment');
    assert.notDeepEqual(flames(at(3, false)), flames(at(7.3, false)), 'and they do flicker otherwise');
    assert.ok(at(3, false).dl.blended.filter(e => e.additive).length > at(3, true).dl.blended.filter(e => e.additive).length, 'embers only when motion is welcome');
});

test('rubble fades out on the match clock and is gone after three minutes', () => {
    const F = fx();
    const r = { x: 0, z: 0, r: 3, born: 100, seed: 42 };
    const draw = t => { const f = frame(); F.rubble(r, t, f); return f.dl; };
    const fresh = draw(101);
    assert.ok(fresh.opaque.length >= 9, 'stones');
    assert.ok(fresh.blended.length >= 2, 'soot, and smoke while it smoulders');
    const late = draw(100 + F.RUBBLE_SECONDS * 0.9);
    assert.equal(late.opaque.length, 0, 'fading stones move to the blended pass');
    assert.ok(late.blended.every(e => e.alpha <= 1));
    const gone = draw(100 + F.RUBBLE_SECONDS);
    assert.equal(gone.opaque.length + gone.blended.length, 0);
    assert.equal(draw(99).blended.length, 0, 'nothing before it fell');
});

test('two light sets merge into the three the shader takes', () => {
    const F = fx();
    const a = new Float32Array(12); a.set([1, 2, 3, 0.5], 0);
    const b = new Float32Array(12); b.set([4, 5, 6, 1, 7, 8, 9, 1, 10, 11, 12, 1]);
    const m = Array.from(F.mergeLights(a, b));
    assert.deepEqual(m, [1, 2, 3, 0.5, 4, 5, 6, 1, 7, 8, 9, 1]);
});

test('damage is visible in all styles, while bloom and smoke over ruins remain cinematic', () => {
    const src = fs.readFileSync(path.join(root, 'js/engine/gamerenderer.js'), 'utf8');
    assert.match(src, /if \(\(preview \|\| hpct < 0\.7\) && !b.underConstruction/);
    assert.match(src, /EngineFx\.rubble\(r, ambientTime, .*quad: this\.visualStyle === 'film' \? quad : null/);
    assert.match(src, /this\.visualStyle === 'film' && window\.EngineBloom/);
});

test('each fire sprite follows its own foundation once, even in a shared batch',()=>{
    const F=fx(), ctx=frame(), b=house(.1);
    ctx.baseHeight=4.75;
    const lights=F.burning(b,.1,1,false,ctx);
    const raised=ctx.dl.blended;
    assert.ok(raised.every(e=>e.foundation===-2));
    const flat=frame();
    assert.deepEqual(F.burning(b,.1,1,false,flat),lights);
    raised.forEach((e,i)=>assert.ok(Math.abs(e.model.y-flat.dl.blended[i].model.y-4.75)<1e-5));
    const batch=new F.FireSprites();
    ctx.batch=batch;
    for (const height of [0,4.75]) {
        ctx.baseHeight=height;
        F.hearth(ctx,1,2,3,4,1,false);
    }
    assert.ok(Math.abs(batch.data[1][9]-batch.data[1][1]-4.75)<1e-5);
});

test('a rotated roof retains the same fire sites through camera moves and increasing damage', () => {
    const F=fx(), b=house(.1), fp={ex:2,ez:2};
    // An inclined plane y = 3 + x, split between two mesh buffers.
    const positions=[-2,1,-2, -2,1,2, 2,5,2, 2,5,-2];
    for (const indices of [[0,1,2],[0,2,3]]) F.sampleRoof({positions,indices},fp);
    const {nx,step,heights}=fp.roof;
    for(let i=0;i<heights.length;i++){
        const x=(i%(2*nx+1)-nx)*step;
        assert.ok(Math.abs(heights[i]-3-x)<1e-6);
    }
    b._engine={roof:fp.roof,world:[0,0,-.8,0, 0,.8,0,0, .8,0,0,0, b.x,0,b.z,1]};
    const sites=F.spots(b,3,[80,20,0]);
    assert.deepEqual(F.spots(b,3,[150,60,-90]),sites);
    assert.equal(sites.length,3);
    assert.equal(F.spots(b,1)[0],sites[0]);
    for(const s of sites) assert.ok(Math.abs(s.y-(2.4-(s.z-b.z)))<1e-6);
});

test('smoke, flames and embers share three reusable draws at the full building budget', () => {
    let made=0, updated=0, deleted=0;
    const GLCore={
        createInstances(gl,quad,data,stride) {
            assert.equal(stride,8);
            assert.ok(data.every(Number.isFinite));
            made++;
            return {instances:data.length/stride};
        },
        setInstances(gl,buf,data) { updated++; buf.instances=data.length/8; },
        deleteMeshBuffers() { deleted++; }
    };
    const F=fx({GLCore,window:{M3D:{identity:()=>[1]}}});
    const ctx=frame(), batch=ctx.batch=new F.FireSprites();
    const draw=()=>{
        ctx.dl.blended.length=0;
        for(let i=0;i<12;i++) F.burning(house(.1,'block'+i),.1,5,false,ctx);
        for(let i=0;i<8;i++) F.hearth(ctx,i,0,0,5,1,false);
        batch.flush({},ctx);
        const sprites=ctx.dl.blended.filter(e=>e.particles);
        assert.deepEqual(sprites.map(e=>e.buf.instances),[284,116,188]);
        assert.equal(sprites[0].tex,ctx.tex.smoke);
        assert.equal(sprites[1].tex,ctx.tex.fire);
    };
    ctx.tex.smoke='smoke'; ctx.tex.fire='flame';
    draw();
    ctx.tex.smoke='reloaded smoke'; draw();
    assert.equal(made,3);
    assert.equal(updated,3);
    ctx.dl.blended.length=0;
    batch.flush({},ctx);
    assert.equal(ctx.dl.blended.length,0);
    batch.dispose({});
    assert.equal(deleted,3);
});

// The fires in a temple's bowls (cardhouses.js, K.fire) burn as a hearth does, larger or smaller, and beside all the hearths there is room for them.
test('a larger fire is the same fire larger, and a full picture has room for every hearth and every bowl', () => {
    const F=fx(), burn=size=>{const c=frame(), b=c.batch=new F.FireSprites(); F.hearth(c,0,0,0,3,1,true,size); return b;}, one=burn(1), two=burn(2);
    assert.deepEqual([...one.count],[...two.count]); assert.deepEqual([...burn(undefined).data[1]],[...one.data[1]]);
    for(const kind of [1,2]) for(let i=0;i<one.count[kind];i++) for(const k of [1,3]) assert.ok(Math.abs(two.data[kind][8*i+k]-2*one.data[kind][8*i+k])<.02*one.data[kind][8*i+k]+1e-5,'twice as high and as large: '+kind+' '+k);
    const n=F.HEARTHS+F.BOWLS; assert.deepEqual([...one.data].map(d=>d.length/8),[36*7+4*n,36*3+n,36*5+n]);
    const c=frame(), b=c.batch=new F.FireSprites(); for(let i=0;i<12;i++) F.burning(house(.1,'block'+i),.1,5,false,c); for(let i=0;i<n;i++) F.hearth(c,i,0,0,5,1,false); assert.deepEqual([...b.count],[36*7+4*n,36*3+n,36*5+n]);
    const r=fs.readFileSync(path.join(root,'js/engine/gamerenderer.js'),'utf8'); assert.match(r,/hearths\+\+<EngineFx\.HEARTHS/); assert.match(r,/bowls\+\+<EngineFx\.BOWLS/);
});

test('reduced motion holds smoke, flames and hearths still and distant fires shed detail', () => {
    const F=fx(), b=house(.1);
    function draw(time,still,far=false) {
        const ctx=frame();
        ctx.far=far;
        F.burning(b,.1,time,still,ctx);
        F.hearth(ctx,0,0,0,time,.8,still);
        return {entries:ctx.dl.blended,sizes:ctx.sizes,clearance:F.fireClearance(b,ctx.bb)};
    }
    assert.deepEqual(draw(2,true),draw(13,true));
    const a=draw(2,false), b2=draw(3,false);
    assert.equal(a.clearance,b2.clearance);
    assert.notDeepEqual(a.sizes,b2.sizes);
    assert.ok(draw(2,false,true).entries.length<a.entries.length);
});

test('fire flows differ across sources and wrap continuously on the match clock', () => {
    const F=fx();
    const flow=(time,id)=>{
        const ctx=frame();
        F.burning(house(.1,id),.1,time,false,ctx);
        return ctx.dl.blended.filter(e=>e.material===8).map(e=>e.tint);
    };
    const f=flow(50,'house');
    assert.equal(new Set(f.map(t=>t[0])).size,9);
    assert.notDeepEqual(f,flow(50,'other'));
    const next=flow(50.01,'house');
    const rates=f.map((a,i)=>(next[i][0]-a[0]+1)%1);
    assert.ok(rates.every(rate=>rate>.003 && rate<.005));
    assert.ok(new Set(rates.map(rate=>rate.toFixed(5))).size>3);
});

test('open arenas burn on the high perimeter, clear of the enclosed floor', () => {
    const F=fx(), fp={ex:5,ez:5};
    const slab=(x,w,y)=>F.sampleRoof({positions:[x-w,y,-5,x-w,y,5,x+w,y,5,x+w,y,-5],indices:[0,1,2,0,2,3]},fp);
    slab(0,5,.1);
    slab(4,1,6);
    slab(-4,1,6);
    const world=frame().bb;
    for(const spot of F.roofSpots(fp.roof,world,12))assert.equal(spot.y,6);
});

test('a narrow crest leaves the main fire on a lower terrace and limits the number of sources',()=>{
    const F=fx(), fp={ex:2,ez:2}, world=frame().bb;
    const square=(r,h)=>F.sampleRoof({
        positions:[-r,h,-r, -r,h,r, r,h,r, r,h,-r],indices:[0,1,2,0,2,3]
    },fp);
    square(2,5);
    square(.11,8);
    const sites=F.roofSpots(fp.roof,world,27);
    assert.ok(sites.length);
    assert.ok(sites.every(site=>site.y===5));
    const tiny={ex:.45,ez:.45};
    F.sampleRoof({positions:[-.45,5,-.45, -.45,5,.45, .45,5,.45, .45,5,-.45],indices:[0,1,2,0,2,3]},tiny);
    assert.equal(F.roofSpots(tiny.roof,world,27).length,1);
    const ctx=frame(), b=house(.1);
    b._engine={world,roof:fp.roof};
    b.x=b.z=0;
    b._fireBox.ey=8;
    F.burning(b,.1,1,false,ctx);
    assert.ok(F.fireClearance(b,ctx.bb)>8,'bar clears the unburnt crest');
});

test('both playable Maya temples support each flame base on the actual mesh',()=>{
    const scope={window:{}};
    vm.createContext(scope);
    for(const name of ['math3d','mesh','buildings','fx'])
        vm.runInContext(fs.readFileSync(path.join(root,'js/engine/'+name+'.js'),'utf8'),scope);
    const {EngineMesh,EngineBuildings,EngineFx:F}=scope.window;
    for(const age of ['bronze','iron']){
        const parts=EngineBuildings.parts('temple',{civ:'maya',age}).filter(p=>!p.blend);
        const mesh=EngineMesh.mergeParts(parts), fp={ex:0,ez:0};
        for(let i=0;i<mesh.positions.length;i+=3){
            fp.ex=Math.max(fp.ex,Math.abs(mesh.positions[i]));
            fp.ez=Math.max(fp.ez,Math.abs(mesh.positions[i+2]));
        }
        F.sampleRoof(mesh,fp);
        // Verify against the original triangles, independent of the height grid.
        function supported(x,y,z){
            const p=mesh.positions, indices=mesh.indices;
            for(let i=0;i<indices.length;i+=3){
                const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
                const edge=(u,v)=>(p[v+2]-p[u+2])*(x-p[u])-(p[v]-p[u])*(z-p[u+2]);
                const u=edge(b,c),v=edge(c,a),w=edge(a,b),sum=u+v+w;
                if(sum>1e-7 && Math.min(u,v,w)>=-1e-6 &&
                    Math.abs((u*p[a+1]+v*p[b+1]+w*p[c+1])/sum-y)<1e-5)return true;
            }
            return false;
        }
        const world=frame().bb;
        for(const seed of [0,11,101,513]){
            const sites=F.roofSpots(fp.roof,world,seed);
            assert.ok(sites.some(s=>s.y<8),age+' has a fire below the comb');
            assert.ok(sites.filter(s=>s.y>9).length<=1);
            for(const s of sites){
                assert.ok(supported(s.x,s.y,s.z));
                if(!s.side)continue;
                assert.ok(supported(s.x-s.side.x,s.side.a,s.z-s.side.z));
                assert.ok(supported(s.x+s.side.x,s.side.b,s.z+s.side.z));
            }
        }
    }
});

test('new fire grows between impacts without resetting existing sources or advancing on pause',()=>{
    const F=fx(), b=house(.32);
    b._engine={};
    const draw=(hp,t,still=false)=>F.burning(b,hp,t,still,frame());
    const initial=draw(.32,0);
    const before=draw(.31,5.99);
    assert.deepEqual(draw(.26,5.99),before);
    assert.equal(initial[11],0);
    draw(.21,11.99);
    const hit=draw(.13,12);
    for(const k of [0,4]) {
        assert.deepEqual(hit.slice(k,k+3),initial.slice(k,k+3));
        assert.ok(hit[k+3]>1);
    }
    assert.ok(hit[11]>0 && hit[11]<.1);
    assert.deepEqual(draw(.11,12),hit);
    const half=draw(.1,12.31);
    assert.ok(half[11]>.6 && half[11]<1.3);
    assert.ok(draw(.1,12.7)[11]>1.5);
    draw(.3,13);
    assert.ok(draw(.1,13.01,true)[11]>1.5);
});
