const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function context() {
    const scope={console,window:{},localStorage:{getItem:()=>null,setItem:()=>{}},
        TexGen:{TERRAIN_WORLD:1000,TERRAIN_LAND:417,TERRAIN_SEED:12345}};
    scope.document={createElement:()=>({getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(img){scope.lastImage=img;}})})};
    vm.createContext(scope);
    vm.runInContext(fs.readFileSync(path.join(root,'js/simulation/rng.js'),'utf8'),scope);
    vm.runInContext(fs.readFileSync(path.join(root,'js/simulation/math.js'),'utf8'),scope);vm.runInContext(fs.readFileSync(path.join(root,'js/simulation/island.js'),'utf8'),scope);
    for(const name of ['math3d','mesh','texgen','sky','atmosphere','units','buildings','gamerenderer']) {
        vm.runInContext(fs.readFileSync(path.join(root,'js/engine',name+'.js'),'utf8'),scope);
        Object.assign(scope,scope.window);
    }
    return scope;
}
function fakeGL(complete=true) {
    let id=0;
    const calls=[];
    const gl={calls,FRAMEBUFFER_COMPLETE:123,FRAMEBUFFER:1,TEXTURE_2D:2,RENDERBUFFER:3,DITHER:4,
        isEnabled:()=>true,createTexture:()=>({texture:++id}),createRenderbuffer:()=>({depth:++id}),createFramebuffer:()=>({fb:++id}),
        checkFramebufferStatus:()=>complete?123:0};
    for(const name of ['uniform1f','bindTexture','texImage2D','texParameteri','bindRenderbuffer','renderbufferStorage','bindFramebuffer','framebufferTexture2D','framebufferRenderbuffer','deleteTexture','deleteRenderbuffer','deleteFramebuffer','viewport','clearColor','clear','useProgram','uniformMatrix4fv','enable','disable','polygonOffset']) gl[name]=(...args)=>calls.push([name,...args]);
    return gl;
}
test('coastal water mask leaves the entire playable square as land',()=>{
    const s=context();s.TexGen.coastMask(128);
    const d=s.lastImage.data;
    for(let y=0;y<128;y++) for(let x=0;x<128;x++) {
        const wx=(x/128-.5)*1000,wz=(y/128-.5)*1000;
        if(Math.abs(wx)<=400&&Math.abs(wz)<=400) assert.equal(d[(y*128+x)*4],0);
        assert.equal(d[(y*128+x)*4+3],255);
    }
    assert.equal(d[0],255);
});
test('Greek decorative details retain existing measured structural footprints',()=>{
    const s=context(), r=Object.create(s.EngineRenderer.prototype);r._footprint=new Map();
    for(const type of ['town_center','house','temple','barracks','archery_range']) {
        const parts=s.EngineBuildings.parts(type,{civ:'greek',age:'iron'});
        assert.ok(parts.some(p=>p.tex==='limestone'),type);
        assert.ok(parts.some(p=>p.visualOnly),type);
        const expected=r._meshFootprint(parts.filter(p=>!p.visualOnly),type+':structural');
        const actual=r._meshFootprint(parts,type+':all');
        for (const axis of ['ex','ey','ez']) assert.equal(actual[axis],expected[axis]);
        assert.ok(actual.top>=actual.ey, 'the reveal includes decorative trim');
        for(const p of parts) {
            assert.ok(Array.from(p.m).every(Number.isFinite));
            const mesh=s.EngineMesh[p.kind](...p.args);
            assert.ok(mesh.positions.every(Number.isFinite));
            assert.equal(s.EngineMesh.auditWinding(mesh),0,type+'/'+p.kind);
        }
    }
});
test('unsupported shadow framebuffers fall back without leaking GPU resources',()=>{
    const s=context(),gl=fakeGL(false);
    assert.equal(s.EngineAtmosphere.createShadowTarget(gl,1024),null);
    for(const name of ['deleteTexture','deleteRenderbuffer','deleteFramebuffer']) assert.equal(gl.calls.filter(c=>c[0]===name).length,1);
    assert.ok(gl.calls.some(c=>c[0]==='bindFramebuffer'&&c[2]===null));
});
test('quality changes release the previous target and low quality allocates no shadow map',()=>{
    const s=context(),r=Object.create(s.EngineRenderer.prototype);r.gl=fakeGL();
    r.setGraphicsQuality('cinematic');assert.equal(r._shadowTarget.size,2048);
    r.setGraphicsQuality('low');assert.equal(r._shadowTarget,null);
    assert.equal(r.gl.calls.filter(c=>c[0]==='deleteFramebuffer').length,1);
    r.setGraphicsQuality('bad');assert.equal(r.graphicsQuality,'balanced');assert.equal(r._shadowTarget.size,1024);
});
test('shadow pass uses only admitted opaque geometry and restores the default framebuffer',()=>{
    const s=context(),r=Object.create(s.EngineRenderer.prototype),gl=fakeGL(),drawn=[];
    s.GLCore={drawMesh:(_,__,buf)=>drawn.push(buf)};
    const ground={buf:'ground'},sea={buf:'sea'},unit={buf:'visible-unit'},prop={buf:'no-shadow',noShadow:true};
    Object.assign(r,{gl,_shadowTarget:{framebuffer:{},size:1024},visualStyle:'cinematic',_halfH:48,
        cameraTarget:{x:0,z:-340},sunDir:s.M3D.normalize([-.65,.72,.36]),shadowProg:{uniforms:{}},
        _ground:ground,_sea:sea,_dl:{opaque:[ground,sea,unit,prop]}});
    r._renderShadows();assert.deepEqual(drawn,['visible-unit']);
    assert.ok(gl.calls.some(c=>c[0]==='bindFramebuffer'&&c[2]===null));
    assert.ok(Array.from(r._lightMatrix).every(Number.isFinite));
    r.visualStyle='classic';drawn.length=0;r._renderShadows();assert.equal(drawn.length,0);
});

test('all civilization/unit tiers produce outward, finite geometry within WebGL 1 index limits',()=>{
    const s=context();
    for(const civ of ['greek','egyptian','yamato','persian']) {
        for(const type of s.EngineUnits.TYPES) for(const tier of [1,2,3]) for(const variant of (civ==='greek'?[0,1,2]:civ==='yamato'?[0,1]:[0])) {
            const options={civ,tier,variant,badge:'circle'};
            const parts=s.EngineUnits.parts(type,options), batches=s.EngineUnits.batches(parts);
            assert.deepEqual(options,{civ,tier,variant,badge:'circle'},'composition must not mutate caller options');
            for(const b of batches) {
                const label=`${civ}/${type}/${tier}/${b.tex}/${b.bone}`;
                assert.ok(b.mesh.positions.every(Number.isFinite),label);
                assert.ok(b.mesh.normals.every(Number.isFinite),label);
                assert.equal(s.EngineMesh.auditWinding(b.mesh),0,label);
                assert.ok(b.mesh.indices.every(i=>i>=0 && i<65536 && i<b.mesh.positions.length/3),label);
            }
            // What is drawn is a draw per material (EngineUnits.skinned), whatever the number of bones.
            if(type==='infantry' && tier>=2) assert.ok(s.EngineUnits.skinned(parts).batches.length<=16,'armor, mouth, hair, shield and cape must stay batched');
        }
    }
    // The standing chariot rider uses a separate composition from mounted cavalry.
    for(const b of s.EngineUnits.batches(s.EngineUnits.parts('cavalry',{civ:'egyptian',unit:'horse_carriage'}))) {
        assert.equal(s.EngineMesh.auditWinding(b.mesh),0);
    }
});

test('baking scaled armor preserves positions and unit normals through every limb pose',()=>{
    const s=context(),m=s.M3D;
    const transform=(a,p,w)=>[0,1,2].map(r=>a[r]*p[0]+a[4+r]*p[1]+a[8+r]*p[2]+a[12+r]*w);
    const parts=s.EngineUnits.parts('infantry',{civ:'greek',tier:3,badge:'diamond'});
    for(const animation of ['idle','walk','attack','harvest']) {
        const pose=s.EngineUnits.pose('infantry',animation,.61,.3);
        for(const part of parts) {
            const original=s.EngineMesh[part.kind](...part.args), baked=s.EngineMesh.mergeParts([part]);
            const bone=pose.mats[part.bone]||m.identity();
            for(let i=0;i<original.positions.length;i+=3) {
                const expected=transform(bone,transform(part.m,original.positions.slice(i,i+3),1),1);
                const actual=transform(bone,baked.positions.slice(i,i+3),1);
                actual.forEach((v,k)=>assert.ok(Math.abs(v-expected[k])<1e-6));
                assert.ok(Math.abs(Math.hypot(...baked.normals.slice(i,i+3))-1)<1e-6);
            }
        }
    }
});

test('unit batches share geometry across seats while keeping team and badge tints per instance',()=>{
    const s=context(),r=Object.create(s.EngineRenderer.prototype);
    s.GLCore={createMeshBuffers:(_,mesh)=>({mesh}),createShadowBuffers:(_,mesh)=>({mesh})};
    s.getTeamBadge=()=>({shape:'circle'});
    Object.assign(r,{units:[],gl:{},tex:new Proxy({},{get:(_,key)=>key}),WHITE:[1,1,1]});
    r._flagTexture=(seat,tint)=>({seat,tint});
    r._badgeTints=seat=>({fill:[seat,0,0],rim:[0,seat,0]});
    const a={unitType:'infantry',type:'warrior',civilization:'greek',seat:1,color:0xff0000};
    const b={...a,seat:2,color:0x0000ff};
    r.addUnit(a);r.addUnit(b);
    assert.equal(r._unitModels.size,1);
    a._engine.entries.forEach((entry,i)=>assert.equal(entry.buf,b._engine.entries[i].buf));
    assert.ok(a._engine.entries.some((entry,i)=>JSON.stringify(entry.tint)!==JSON.stringify(b._engine.entries[i].tint)));
});

test('tree forks meet the trunk, with a single closed canopy and unchanged resource data',()=>{
    const s=context(),r=Object.create(s.EngineRenderer.prototype);
    Object.assign(r,{_resEntries:new WeakMap(),_theme:'summer',tex:{shadow:'shadow',worldBark:'bark',worldFoliage:'foliage'}});
    r._treeSpecies=()=>'oak';   // the oak is the tree with forks and one crown (build 1196: three kinds a land)
    r._buf=(kind,args)=>({kind,args});
    for(let i=0;i<4;i++) {
        const res={type:'wood',x:17,z:-32,amount:100},before={...res};
        const entries=r._resourceEntries(res,i), crowns=entries.opaque.filter(e=>e.buf.kind==='leafCrown'&&e.buf.args[1]!=='shrub');
        assert.equal(crowns.length,1);
        assert.equal(s.EngineMesh.auditWinding(s.EngineMesh.leafCrown(i)),0);
        for(const fork of entries.opaque.filter(e=>e.buf.kind==='cylinder'&&e.buf.args[0]===.09)) {
            const half=fork.buf.args[2]/2,m=fork.model;
            assert.ok(Math.hypot(m[12]-m[4]*half-res.x,m[14]-m[6]*half-res.z)<1e-5,'fork bottom must meet trunk axis');
        }
        assert.deepEqual(res,before);
        assert.equal(r._resourceEntries(res,i),entries,'resource geometry stays cached');
    }
});

test('Yamato and Persian civilian hat rims sit above the eyebrows and overlap the head',()=>{
    const s=context();
    for(const civ of ['yamato','persian']) for(const type of ['worker','ranged']) {
        const parts=s.EngineUnits.parts(type,{civ,tier:1});
        const brow=parts.find(p=>p.kind==='box' && p.tex.startsWith('hair') && p.args[0]===.067);
        const hat=parts.find(p=>p.kind==='cylinder' && (civ==='yamato'
            ? p.tex==='thatch' && p.args[1]===.37
            : p.tex==='cloth' && p.args[0]===.09 && p.args[1]===.23));
        const head=parts.find(p=>p.kind==='sphere' && p.tex==='skin' && Math.abs(p.m[13]-1.49)<1e-5);
        assert.ok(brow && hat && head,civ+'/'+type);
        const bottom=hat.m[13]-hat.args[2]/2, browTop=brow.m[13]+brow.args[1]/2;
        assert.ok(bottom>browTop && bottom-browTop<.025,civ+'/'+type+' brow clearance');
        assert.ok(bottom<head.m[13]+head.m[5],civ+'/'+type+' must overlap skull');
    }
});


test('every handheld assembly tilts away from the body and stays anchored to its palm under animation',()=>{
    const s=context(),m=s.M3D;
    const transform=(a,p)=>[0,1,2].map(r=>a[r]*p[0]+a[4+r]*p[1]+a[8+r]*p[2]+a[12+r]);
    const cases=[['worker',1,'axe'],['infantry',1,'club'],['infantry',2,'sword'],
        ['ranged',1,'bow'],['ranged',2,'crossbow'],['ranged',3,'bow'],['priest',1,'staff'],
        ['cavalry',1,'javelin'],['cavalry',2,'spear'],['cavalry',3,'lance'],['cavalry',1,'chariot-spear','horse_carriage']];
    for(const [type,tier,name,unit] of cases) {
        const parts=s.EngineUnits.parts(type,{civ:'egyptian',tier,unit});
        // The arrow on the string and the string's two halves move of themselves (build 1482).
        const held=parts.filter(p=>p.attachment===name && p.bone!=='arrow' && p.bone!=='nock');
        assert.ok(held.length,name);
        const {grip,gripFrame:frame,bone}=held[0];
        const wrist=bone==='tool' ? 'wristR' : bone;      // a worker's axe goes with his fist, but can be put away (build 1540)
        const palm=parts.find(p=>p.tex==='skin' && p.bone===wrist && grip.every((v,i)=>Math.abs(v-p.m[12+i])<1e-6));
        assert.ok(palm,name+' palm');
        // Long shafts lean forward and out, away from the upper arm. A crossbow
        // has a horizontal stock: its forward end tilts upward instead.
        if(name==='crossbow') assert.ok(frame[9]>.1,name+' pitch');
        else {
            assert.ok(frame[6]>.3,name+' forward pitch');
            assert.ok(frame[4]*Math.sign(grip[0])>.1,name+' outward pitch');
        }
        for(const animation of ['idle','walk','attack','harvest']) for(const t of [0,.23,.61,1.07]) {
            const pose=s.EngineUnits.pose(type,animation,t,.3),arm=pose.mats[bone]||m.identity();
            const expected=transform(pose.mats[wrist]||m.identity(),Array.from(palm.m).slice(12,15));
            for(const piece of held) {
                assert.equal(piece.bone,bone,name+' must follow the palm bone');
                assert.equal(piece.gripFrame,frame,name+' pieces share one rigid grip frame');
                const actual=transform(m.multiply(arm,piece.gripFrame),[0,0,0]);
                actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-6,name+' animated grip'));
            }
        }
    }
});

test('civilization facial hair covers every human class, with stable color variants and no sculpted mouth',()=>{
    const s=context();
    const palettes={greek:['hairBlack','hairBrown','hairBlond'],persian:['hairBlack'],yamato:['hairBrown','hairWhite'],egyptian:['hairBlack']};
    for(const [civ,colors] of Object.entries(palettes)) {
        const variants=new Set(Array.from({length:12},(_,i)=>s.EngineUnits.appearanceVariant(civ,'worker'+i)));
        assert.equal(variants.size,colors.length,civ+' variety');
        for(const variant of variants) for(const type of s.EngineUnits.TYPES) {
            const parts=s.EngineUnits.parts(type,{civ,variant});
            assert.equal(parts.filter(p=>p.tex==='mouth'||p.tex==='cleanFace').length,0,civ+'/'+type);
            const beard=parts.filter(p=>p.tex===colors[variant] && p.kind==='sphere' && p.bone===(type==='cavalry'?'riderHead':'head') && p.m[13]<(type==='cavalry'?1.78:1.42));
            assert.ok(beard.length,civ+'/'+type+' beard');
        }
    }
    const r=Object.create(s.EngineRenderer.prototype);
    s.GLCore={createMeshBuffers:(_,mesh)=>({mesh}),createShadowBuffers:(_,mesh)=>({mesh})};s.getTeamBadge=()=>({shape:'circle'});
    Object.assign(r,{units:[],gl:{},tex:new Proxy({},{get:(_,key)=>key}),WHITE:[1,1,1]});
    r._flagTexture=(seat,tint)=>({seat,tint});
    r._badgeTints=()=>({fill:[1,0,0],rim:[0,1,0]});
    const units=Array.from({length:3},(_,i)=>({unitType:'worker',type:'worker',civilization:'greek',seat:1,color:0xff0000,handle:i+1}));
    for(const u of units) r.addUnit(u);
    assert.equal(r._unitModels.size,3,'cache must preserve all three appearances');
    for(const u of units) {
        const color=palettes.greek[s.EngineUnits.appearanceVariant('greek',u.handle)];
        assert.ok(u._engine.entries.some(e=>e.tex===color));
        const previous=u._engine.entries.map(e=>e.buf);
        r.addUnit(u);
        assert.equal(r.units.length,3,'recomposition must not duplicate units');
        u._engine.entries.forEach((e,i)=>assert.equal(e.buf,previous[i],'same handle reuses appearance'));
        const replay={...u,handle:u.handle+1,_appearanceId:u.handle};r.addUnit(replay);
        replay._engine.entries.forEach((e,i)=>assert.equal(e.buf,previous[i],'recorded handle retains appearance'));
        r.removeUnit(replay);
    }
});

test('Roman and Maya faces use a painted mouth, leaving hands and noses unpainted',()=>{
    const s=context();
    for(const civ of ['roman','maya']) for(const type of s.EngineUnits.TYPES){
        const parts=s.EngineUnits.parts(type,{civ});
        const painted=parts.filter(p=>p.tex==='cleanFace');
        assert.equal(painted.length,1);
        assert.equal(painted[0].kind,'sphere');
        assert.equal(painted[0].bone,type==='cavalry'?'riderHead':'head');
        assert.ok(parts.some(p=>p.tex==='skin'));
        assert.ok(!parts.some(p=>p.tex==='mouth'));
    }
    const path=[];
    s.TexGen.skin=()=>({getContext:()=>({beginPath(){},moveTo(...a){path.push(a)},quadraticCurveTo(...a){path.push(a)},stroke(){path.push('stroke')}})});
    s.TexGen.cleanFace();
    assert.equal(path[2],'stroke');
    assert.equal((path[0][0]+path[1][2])/2,64,'centred at u=0.25');
    assert.ok(path[0][1]>128 && path[1][1]>path[0][1],'curve below the nose');
});

test('mirrored legs, level hooves and centered tapered head on each cavalry tier',()=>{
    const s=context(), m=s.M3D;
    for(const tier of [1,2,3]){
        const parts=s.EngineUnits.parts('cavalry',{civ:'persian',tier});
        const mesh=label=>s.EngineMesh.mergeParts([parts.find(p=>p.horse===label)]);
        const axis=(label,k)=>mesh(label).positions.filter((x,i)=>i%3===k);
        for(const name of ['foreleg','hindleg','hoofF','hoofB']){
            for(const k of [0,1,2]){
                const a=axis(name+'L',k),b=axis(name+'R',k);
                assert.equal(a.length,b.length);
                assert.ok(Math.abs(a.reduce((n,x,i)=>n+x+(k===0?1:-1)*b[i],0))<1e-5);
            }
            if(name.startsWith('hoof')) for(const side of ['L','R'])assert.equal(Math.min(...axis(name+side,1)),0);
        }
        const span=(name,k)=>Math.max(...axis(name,k))-Math.min(...axis(name,k));
        assert.ok(span('muzzle',0)<span('cheek',0));
        assert.ok(Math.abs(Math.max(...axis('cheek',0))+Math.min(...axis('cheek',0)))<1e-6);
        const headHeight=Math.max(...axis('cheek',1))-Math.min(...axis('muzzle',1));
        assert.ok(headHeight>.35*span('body',2));
        assert.ok(parts.filter(p=>p.horse).reduce((n,p)=>n+mesh(p.horse).indices.length/3,0)<1900);
    }
});

test('mounted riders have complete, equally substantial arms and connected seated legs',()=>{
    const s=context(),m=s.M3D;
    const point=(a,p)=>[0,1,2].map(r=>a[r]*p[0]+a[4+r]*p[1]+a[8+r]*p[2]+a[12+r]);
    const near=(a,b,label)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<1e-6),label);
    for(const civ of ['greek','egyptian','yamato','persian']) for(const tier of [1,2,3]) {
        const parts=s.EngineUnits.parts('cavalry',{civ,tier});
        const limbs=new Map(parts.filter(p=>p.riderLimb).map(p=>[p.riderLimb,p]));
        assert.equal(limbs.size,8,'two upper arms, forearms, thighs and calves');
        for(const [name,p] of limbs) {
            near(point(p.m,[0,-p.args[2]/2,0]),p.jointStart,name+' start');
            near(point(p.m,[0,p.args[2]/2,0]),p.jointEnd,name+' end');
            const twin=limbs.get(name.slice(0,-1)+(name.endsWith('L')?'R':'L'));
            assert.deepEqual(p.args.slice(0,2),twin.args.slice(0,2),'paired limb thickness');
        }
        for(const side of ['L','R']) {
            const upper=limbs.get('upperArm'+side),forearm=limbs.get('forearm'+side);
            assert.ok(upper.args[1]>=.08 && forearm.args[1]>=.07,'arms comparable to foot soldiers');
            near(upper.jointEnd,forearm.jointStart,'joined elbow');
            const palm=parts.find(p=>p.tex==='skin' && p.kind==='sphere' && p.bone===(side==='R'?'wristR':forearm.bone)
                && point(p.m,[0,0,0]).every((v,i)=>Math.abs(v-forearm.jointEnd[i])<1e-6));
            assert.ok(palm,'hand meets forearm');
            for(const anim of ['idle','walk','attack']) for(const t of [0,.2,.6]) {
                const pose=s.EngineUnits.pose('cavalry',anim,t);
                const a=pose.mats[upper.bone]||m.identity(),b=pose.mats[forearm.bone]||m.identity();
                near(point(m.multiply(a,upper.m),[0,upper.args[2]/2,0]),
                    point(m.multiply(b,forearm.m),[0,-forearm.args[2]/2,0]),'animated elbow');
                near(point(pose.mats[palm.bone]||m.identity(),forearm.jointEnd),point(b,forearm.jointEnd),'the hand that holds the lance stays on its arm');
                near(point(a,upper.jointStart),point(pose.mats.rider||m.identity(),upper.jointStart),'shoulder pivot stays attached to the torso');
            }
            const thigh=limbs.get('thigh'+side),calf=limbs.get('calf'+side);
            near(thigh.jointEnd,calf.jointStart,'joined knee');
            assert.ok(Math.abs(calf.jointEnd[0])>.32,'calf stays outside horse barrel');
            assert.ok(thigh.jointEnd[2]>thigh.jointStart[2] && calf.jointEnd[2]<calf.jointStart[2],'bent riding knee');
            assert.equal(thigh.bone,null,'rider thighs do not inherit horse leg motion');
            assert.equal(calf.bone,null,'rider calves do not inherit horse leg motion');
            assert.ok(parts.some(p=>p.tex==='leather' && p.kind==='shoe' && !p.bone
                && Math.abs(p.m[12]-calf.jointEnd[0])<1e-6 && p.m[13]<calf.jointEnd[1]
                && p.m[14]>calf.jointEnd[2]),'forward boot below ankle');
        }
    }
    const chariot=s.EngineUnits.parts('cavalry',{civ:'egyptian',unit:'horse_carriage'});
    for(const name of ['upperArmL','forearmL','upperArmR','forearmR'])
        assert.ok(chariot.some(p=>p.riderLimb===name),'chariot '+name);
});

// One stride of a horse in each gait, at a speed it goes that way: a walk, a trot, a canter, a gallop.
const GAIT_SPEED=[3,6,12,18];
const strideAt=(U,gait,at,options={})=>U.pose('cavalry','walk',0,0,{stride:1,gait,going:GAIT_SPEED[gait],horsePhase:at,
    ride:{weight:1,turn:0,speed:GAIT_SPEED[gait]},...options});

test('horse leg caps stay fully inside the actual body mesh throughout the stride',()=>{
    const s=context(),m=s.M3D;
    const transform=(a,p)=>[0,1,2].map(r=>a[r]*p[0]+a[4+r]*p[1]+a[8+r]*p[2]+a[12+r]);
    // Intersect a horizontal ray with the triangulated barrel. Its waist is
    // concave, so a convex half-space test would reject valid interior points.
    for(const options of [{tier:1},{tier:2},{tier:3},{unit:'horse_carriage'}]){
        const parts=s.EngineUnits.parts('cavalry',{civ:'egyptian',...options});
        const hull=s.EngineMesh.mergeParts([parts.find(p=>p.horse==='body')]);
        const planes=[];
        for(let i=0;i<hull.indices.length;i+=3){
            const [a,b,c]=hull.indices.slice(i,i+3).map(k=>hull.positions.slice(3*k,3*k+3));
            const u=m.sub(b,a),v=m.sub(c,a),d=u[1]*v[2]-u[2]*v[1];
            if(d>1e-7)planes.push({a,u,v,d});
        }
        const inside=([x,y,z])=>planes.some(({a,u,v,d})=>{
            const b=((y-a[1])*v[2]-(z-a[2])*v[1])/d;
            const c=(u[1]*(z-a[2])-u[2]*(y-a[1]))/d;
            return b>=-1e-6&&c>=-1e-6&&b+c<=1.000001&&Math.abs(x)<a[0]+b*u[0]+c*v[0]-1e-4;
        });
        const legs=parts.filter(p=>/^(foreleg|hindleg)/.test(p.horse));
        assert.equal(legs.length,4);
        for(const leg of legs){
            const mesh=s.EngineMesh.mergeParts([leg]),top=Math.max(...mesh.positions.filter((_,i)=>i%3===1)),cap=[];
            for(let i=0;i<mesh.positions.length;i+=3)if(mesh.positions[i+1]===top)cap.push(mesh.positions.slice(i,i+3));
            assert.equal(cap.length,6);
            for(const gait of [0,1,2,3])for(let frame=0;frame<=32;frame++){
                const pose=strideAt(s.EngineUnits,gait,frame/32,{cart:options.unit==='horse_carriage'});
                assert.ok(cap.every(pt=>inside(transform(pose.mats[leg.bone],pt))),leg.bone+' rim, gait '+gait+', frame '+frame);
            }
        }
    }
});

test('shadow projection moves in whole light-space texels at every active zoom and quality',()=>{
    const s=context(),m=s.M3D,sun=m.normalize([-.65,.72,.36]);
    const project=(a,p)=>[0,1,2].map(r=>.5+.5*(a[r]*p[0]+a[4+r]*p[1]+a[8+r]*p[2]+a[12+r]));
    for(const size of [1024,2048]) for(const zoom of [10,27,48,100,125,159]) {
        const a=s.EngineAtmosphere.shadowCamera(m,{x:0,z:0},zoom,size,sun);
        for(const move of [.1,.4,1,3,17]) {
            const b=s.EngineAtmosphere.shadowCamera(m,{x:a.worldTexel*move,z:-a.worldTexel*move/3},zoom,size,sun);
            const p=project(a.matrix,[17,3,-12]),q=project(b.matrix,[17,3,-12]);
            for(let i=0;i<2;i++) {
                const pixels=(p[i]-q[i])*size;
                assert.ok(Math.abs(pixels-Math.round(pixels))<.002,'fractional shadow-map drift');
            }
            assert.ok(Array.from(b.matrix).every(Number.isFinite));
        }
        assert.ok(Math.abs(m.dot(a.right,sun))<1e-6 && Math.abs(m.dot(a.up,sun))<1e-6);
        assert.equal(a.depthPerTexel,a.worldTexel/999);
    }
});

test('receiver-plane comparisons cover PCF sample depths without erasing nearby occluders',()=>{
    const s=context(),m=s.M3D,sun=m.normalize([-.65,.72,.36]);
    let oldFalseShadows=0;
    // Independent plane intersections in world space validate the gradient used
    // by the shader; this is numerical verification, not a GPU rasterization test.
    for(const size of [1024,2048]) for(const zoom of [10,48,100,159]) {
        const camera=s.EngineAtmosphere.shadowCamera(m,{x:100,z:-200},zoom,size,sun);
        for(const normal of [[0,1,0],sun,m.normalize([-.4,1,.5]),m.normalize([.3,1,-.2])]) {
            const ndl=m.dot(normal,sun);
            const slope=[m.dot(normal,camera.right),m.dot(normal,camera.up)].map(v=>v/Math.max(ndl,.2)*camera.depthPerTexel);
            const bias=2/65025+camera.depthPerTexel*(.10+.35*(1-ndl));
            for(const fx of [.01,.3,.7,.99]) for(const fy of [.01,.7,.99]) for(const x of [-1,0,1]) for(const y of [-1,0,1]) {
                const delta=[x+.5-fx,y+.5-fy];
                const lateral=camera.right.map((v,i)=>(v*delta[0]+camera.up[i]*delta[1])*camera.worldTexel);
                const alongSun=-m.dot(normal,lateral)/ndl;
                const stored=Math.floor((.45-alongSun/999)*65025)/65025;
                const expected=.45+slope[0]*delta[0]+slope[1]*delta[1]-bias;
                assert.ok(expected<=stored,'plane shadows itself');
                assert.ok(expected>stored-1/999,'one-world-unit occluder must still shadow the plane');
                const oldBias=Math.max(.00015,.0007*(1-ndl));
                if(.45-oldBias>stored)oldFalseShadows++;
            }
        }
    }
    assert.ok(oldFalseShadows>0,'fixture must expose the previous comparison failure');
    assert.match(s.EngineAtmosphere.fragment,/p\.z\+dot\(slope,delta\)-bias/);
});

test('packed shadow writes disable dithering and restore its previous state',()=>{
    for(const initiallyOn of [true,false]) {
        const s=context(),r=Object.create(s.EngineRenderer.prototype),gl=fakeGL();let enabled=initiallyOn,draws=0;
        gl.isEnabled=cap=>{assert.equal(cap,gl.DITHER);return enabled;};
        gl.disable=cap=>{assert.equal(cap,gl.DITHER);enabled=false;};
        gl.enable=cap=>{assert.equal(cap,gl.DITHER);enabled=true;};
        s.GLCore={drawMesh:()=>{assert.equal(enabled,false,'numeric depth must not be dithered');draws++;}};
        Object.assign(r,{gl,_shadowTarget:{framebuffer:{},size:2048},visualStyle:'cinematic',_halfH:48,
            cameraTarget:{x:0,z:-340},sunDir:s.M3D.normalize([-.65,.72,.36]),shadowProg:{uniforms:{}},_dl:{opaque:[{buf:{}}]}});
        r._renderShadows();assert.equal(draws,1);assert.equal(enabled,initiallyOn);
    }
});

test('seasonal trees have finite outward geometry, varied silhouettes and bounded material batches',()=>{
 const s=context();
 for(const style of ['pine','bare','desert','tallpine','cypress','olive','palm','thorn'])for(let v=0;v<4;v++)for(const mat of ['bark','foliage','snow']){
  const mesh=s.EngineMesh.seasonalTree(style,v,mat);
  assert.ok(mesh.positions.every(Number.isFinite));assert.ok(mesh.normals.every(Number.isFinite));
  if(mat!=='foliage')assert.equal(s.EngineMesh.auditWinding(mesh),0,style+'/'+v+'/'+mat);   // leaf cards are two-sided (b1348)
  assert.ok(mesh.positions.length/3<65536);
  if(style==='bare'&&mat!=='bark')assert.equal(mesh.indices.length,0);
 }
 assert.notDeepEqual(s.EngineMesh.seasonalTree('pine',0,'foliage'),s.EngineMesh.seasonalTree('pine',1,'foliage'));
 const r=Object.create(s.EngineRenderer.prototype);r._buf=(kind,args)=>({kind,args});
 r.tex={shadow:'shadow',worldBark:'bark',worldFoliage:'foliage',white:'snow'};
 for(const theme of ['winter','desert']){
  r._theme=theme;r._resEntries=new WeakMap();let bare=0;
  for(let i=0;i<20;i++){
   const res={type:'wood',x:i,z:0,amount:100},before={...res},e=r._resourceEntries(res,i);
   const tree=e.opaque.filter(p=>p.kind==='seasonalTree');   // beside it there may be undergrowth (build 1196)
   const standing=e.opaque.filter(p=>!(p.stages&&p.stages[0]>0));   // the felled tree's parts come later (b1362)
   assert.ok(tree.length>=1&&tree.length<=3&&standing.length<=tree.length+4);assert.deepEqual(res,before);
   if(e.opaque[0].buf.args[0]==='bare'){bare++;assert.equal(tree.length,1);}
  }
  assert.equal(bare,theme==='winter'?4:0);
 }
});

test('flat shoe soles stay slightly embedded throughout the humanoid stride',()=>{
 const s=context(),mesh=s.EngineMesh.shoe();
 const sole=mesh.positions.filter((_,i)=>i%3===1);
 assert.equal(Math.min(...sole),-.02);assert.ok(sole.filter(y=>y===-.02).length>10);
 const parts=s.EngineUnits.parts('worker',{civ:'greek',tier:1}).filter(p=>p.kind==='shoe');
 assert.equal(parts.length,2);
 for(let step=0;step<80;step++){
  const pose=s.EngineUnits.pose('worker','walk',step*.025),ys=[];
  for(const p of parts){
   const m=s.M3D.multiply(pose.mats[p.bone],p.m);
   for(let i=0;i<mesh.positions.length;i+=3)ys.push(m[1]*mesh.positions[i]+m[5]*mesh.positions[i+1]+m[9]*mesh.positions[i+2]+m[13]+pose.bob);
  }
  const low=Math.min(...ys);assert.ok(low>=-.04&&low<=0,'supporting sole must stay grounded: '+low);
 }
});

test('all building families and cultural finishes have valid geometry; tent doors follow the cone',()=>{
 const s=context(),checked=new Set();
 for(const civ of ['egyptian','greek','yamato','persian','roman','maya','viking'])for(const age of ['stone','neolithic','bronze','iron'])for(const type of s.EngineBuildings.TYPES){
  const parts=s.EngineBuildings.parts(type,{civ,age});assert.ok(parts.length,type);
  for(const p of parts){
   assert.ok(p.m.every(Number.isFinite),type+'/'+civ+'/'+age);
   if(p.tint)assert.ok(p.tint.every(v=>Number.isFinite(v)&&v>=0));
   const key=p.kind+JSON.stringify(p.args);if(checked.has(key))continue;checked.add(key);
   const mesh=s.EngineMesh[p.kind](...p.args);assert.ok(mesh.positions.every(Number.isFinite));
   assert.equal(s.EngineMesh.auditWinding(mesh),0,key);
  }
 }
 for(const civ of ['roman','greek','egyptian','yamato','viking','maya','persian']){
  const tent=s.EngineBuildings.parts('town_center',{civ,age:'stone'});
  const rings=tent.filter(p=>p.kind==='cylinder'&&p.args[0]>3&&p.args[1]>3&&p.args[2]<1);
  assert.ok(!rings.some(p=>p.tex==='awning'),civ);
  assert.equal(rings.some(p=>p.tex==='cloth'&&p.team),civ==='persian',civ);
 }
 for(const [type,r,h] of [['town_center',5.2,7.6],['house',2.6,4.3]]){
  const door=s.EngineBuildings.parts(type,{civ:'yamato',age:'stone'}).find(p=>p.tex==='white'&&p.tint?.[0]===.105);
  assert.ok(door);const slope=r*Math.cos(Math.PI/10)/h;
  const seams=s.EngineBuildings.parts(type,{civ:'yamato',age:'stone'}).filter(p=>p.kind==='box'&&p.args[0]===.046);
  assert.equal(seams.length,20);
  for(const p of seams)for(const side of [-1,1]){
   const [x,y,z]=[0,1,2].map(i=>p.m[12+i]+side*p.args[1]/2*p.m[4+i]);
   assert.ok(Math.abs(Math.hypot(x,z)-(r*(1-y/h)+.012))<1e-5,'seam follows hide');
   assert.ok(Math.abs(Math.sin(5*Math.atan2(z,x)))<1e-5,'seam follows a corner');
  }
  for(const side of [-1,1]){
   const y=door.m[13]+side*door.args[1]/2*door.m[5],z=door.m[14]+side*door.args[1]/2*door.m[6];
   assert.ok(Math.abs(z-((h-y)*slope+.035))<1e-5,'door stays flush with sloping tent facet');
  }
 }
});

test('early stable and archery entrances face clear ground; stable hitching rail is beside the hall',()=>{
 const s=context();
 for(const civ of ['greek','egyptian','yamato','persian'])for(const age of ['neolithic','bronze'])for(const type of ['stable','archery_range']){
  const parts=s.EngineBuildings.parts(type,{civ,age});
  const door=parts.find(p=>p.kind==='box'&&p.tex==='bark'&&p.args[2]===.28&&p.m[14]>2);
  assert.ok(door,type+'/'+civ+'/'+age);assert.equal(door.m[12],0);
  assert.ok(Math.abs(door.m[13]-door.args[1]/2)<1e-6);
  if(type==='stable'){
   const rail=parts.find(p=>p.kind==='box'&&p.args[2]===4.8);
   assert.ok(rail);assert.ok(rail.m[12]<-4);assert.equal(rail.m[14],0);
  }
 }
});

test('unit ownership is painted onto existing surfaces without adding badge geometry',()=>{
 const s=context();
 for(const type of Object.keys(s.EngineUnits.META))for(const civ of ['greek','egyptian','persian','yamato']){
  const plain=s.EngineUnits.parts(type,{civ,tier:3}),marked=s.EngineUnits.parts(type,{civ,tier:3,badge:'star'});
  assert.equal(marked.length,plain.length,`${type}: no badge meshes`);
  assert.ok(marked.every(p=>!p.accent),`${type}: no solid ownership tags`);
  marked.forEach((p,i)=>{assert.deepEqual(p.args,plain[i].args);assert.deepEqual(p.m,plain[i].m);});
  for(const batch of s.EngineUnits.batches(marked))assert.ok(batch.mesh.uvs.every(Number.isFinite));
 }
});

test('every cape carries the player marking on its existing rear fabric, including mounted and support units',()=>{
 const s=context();let count=0;
 for(const civ of ['greek','egyptian','persian','yamato'])for(const type of s.EngineUnits.TYPES)for(const tier of [1,2,3]){
  const parts=s.EngineUnits.parts(type,{civ,tier,badge:'diamond'});
  const capes=parts.filter(p=>p.capePaint);count+=capes.length;
  for(const cape of capes){
   assert.deepEqual(cape.badgePaint,cape.capePaint);
   const batch=s.EngineUnits.batches(parts).find(b=>b.parts.includes(cape));
   assert.ok(batch.badgePaint);
   assert.ok(batch.mesh.uvs.every(Number.isFinite));
   assert.ok(batch.mesh.uvs.some((v,i)=>i%2===0&&v<.5)&&batch.mesh.uvs.some((v,i)=>i%2===0&&v>.5));
  }
 }
 assert.ok(count>=16,'all cultural cape families exercised');
});

test('each gait sets its hooves down in its own order, never below the ground and without a slide',()=>{
    const s=context(), U=s.EngineUnits;
    const order=['BL FL BR FR','BL FR BR FL','BL BR FL FR','BL BR FL FR'], most=[3,2,3,2], leap=[0,1,1,1];
    for(const unit of ['scout_cavalry','heavy_cavalry','horse_carriage'])for(const gait of [0,1,2,3]){
        const cart=unit==='horse_carriage', name=unit+' gait '+gait;
        const hooves=U.parts('cavalry',{civ:cart?'egyptian':'roman',unit}).filter(p=>p.horse?.startsWith('hoof'));
        assert.equal(hooves.length,4);
        const G=U.horseStride(gait,GAIT_SPEED[gait]), N=240, down=Array(N).fill(0), landed={};
        for(const hoof of hooves){
            const mesh=s.EngineMesh.mergeParts([hoof]), sole=[], id=hoof.horse.slice(-2);
            for(let i=0;i<mesh.positions.length;i+=3)if(mesh.positions[i+1]===0)sole.push(mesh.positions.slice(i,i+3));
            assert.equal(sole.length,6);
            let peak=0, first=null, last=null;
            for(let j=0;j<N;j++){
                const at=(j/N+G.start[id])%1, {bob,pitch,mats}=strideAt(U,gait,at,{cart}), m=mats[hoof.bone];
                if(cart)assert.ok(bob===0&&pitch===0,'wheels stay level');
                // The whole horse rocks about ROCK_Y; then the sole's height, and how far along the ground.
                const c=Math.cos(pitch), n=Math.sin(pitch);
                const pts=sole.map(([x,y,z])=>{const Y=m[1]*x+m[5]*y+m[9]*z+m[13]-U.ROCK_Y,Z=m[2]*x+m[6]*y+m[10]*z+m[14];return [Y*c-Z*n+U.ROCK_Y+bob,Y*n+Z*c];});
                const low=Math.min(...pts.map(p=>p[0]));
                assert.ok(low>-.012,name+' '+id+' below ground '+low.toFixed(3)+' at '+(j/N).toFixed(2));
                peak=Math.max(peak,low);
                if(j/N<=G.contact){
                    assert.ok(low<.02,name+' '+id+' stands, '+low.toFixed(3));
                    down[Math.round(at*N)%N]++;
                    const front=Math.max(...pts.map(p=>p[1]))+j/N*G.cycle; first??=front; last=front;
                }
            }
            landed[id]=G.start[id]%1;
            // How far it slips on the ground while it stands: least at a trot (asp67: leave it).
            assert.ok(Math.abs(last-first)<[.40,.13,.30,.30][gait],name+' '+id+' slides '+(last-first).toFixed(2));
            assert.ok(peak>[.03,.12,.12,.15][gait]&&peak<.45,name+' '+id+' lifts '+peak.toFixed(2));
        }
        const ids=Object.keys(landed).sort((a,b)=>landed[a]-landed[b]||a.localeCompare(b));
        if(gait!==1)assert.equal(ids.join(' '),order[gait],name);
        else assert.ok(landed.BL===landed.FR&&landed.BR===landed.FL&&landed.BL!==landed.BR,'diagonal pairs');
        assert.ok(Math.max(...down)<=most[gait],name+' '+Math.max(...down)+' hooves down');
        assert.equal(Math.min(...down)===0,!!leap[gait],name+(leap[gait]?' leaves the ground':' always has a foot down'));
    }
});

test('horse joints connect at the bend and the fetlock through an entire stride',()=>{
    const {EngineUnits:U}=context();
    const parts=U.parts('cavalry',{civ:'greek',unit:'cavalry'});
    const joints=parts.filter(p=>/^(foreleg|hindleg)/.test(p.horse));
    assert.equal(joints.length,4);
    const point=(m,y,z)=>[m[5]*y+m[9]*z+m[13],m[6]*y+m[10]*z+m[14]];
    for (const p of joints){
        const chain=[...new Set(p.vertexBones)], fore=p.horse.startsWith('fore');
        assert.equal(chain.length,3);
        const knee=fore?[.461,.483]:[.443,-.6095], fetlock=fore?[.155,.4635]:[.155,-.5745];
        for(const gait of [0,1,2,3]){
            let maxBend=0;
            for(let i=0;i<=120;i++){
                const {mats}=strideAt(U,gait,i/120);
                const [a,b,c]=chain.map(n=>mats[n]);
                for(const [m,n,pt] of [[a,b,knee],[b,c,fetlock]]){
                    const va=point(m,...pt),vb=point(n,...pt);
                    assert.ok(Math.hypot(va[0]-vb[0],va[1]-vb[1])<1e-5,'joined '+p.horse);
                }
                // A bone keeps its length.
                for(const m of [a,b])assert.ok(Math.abs(Math.hypot(m[5],m[6])-1)<.08,p.horse+' gait '+gait+' stretched '+Math.hypot(m[5],m[6]).toFixed(3));
                maxBend=Math.max(maxBend,Math.abs(Math.atan2(a[6],a[5])-Math.atan2(b[6],b[5])));
            }
            assert.ok(maxBend>(gait?.4:.2),'distinct bend '+p.horse+', gait '+gait+' '+maxBend.toFixed(2));
        }
    }
    const pose=(at,time)=>U.pose('cavalry','walk',time,.317,{gait:1,going:6,horsePhase:at});
    assert.deepEqual(pose(1,0),pose(1,35),'distance drives all bones');
    const start=pose(1,0),end=pose(2,2);
    for(const [key,m] of Object.entries(start.mats))
        assert.ok(m.every((v,i)=>Math.abs(v-end.mats[key][i])<1e-5),key+' repeats');
    assert.ok(U.skinned(parts).bones.filter(b=>b && b!=='cape').length<=U.MAX_BONES);
});

test('mounted motion stays anchored at the seat, tail root, bridle and rein hand',()=>{
    const {EngineUnits:U,EngineMesh:E}=context();
    const parts=U.parts('cavalry',{unit:'heavy_cavalry',civ:'persian'});
    const tail=parts.find(p=>p.horse==='tail'),mane=parts.find(p=>p.horse==='mane');
    assert.deepEqual([...new Set(tail.vertexBones)],['','tail','tailTip']);
    assert.deepEqual([...new Set(mane.vertexBones)].sort(),['head','mane','poll']);   // it follows the neck, and at the top the head
    // Each rein: from the bit to the neck, and from there to the fist that holds them both.
    const links=parts.filter(p=>p.kind==='cylinder' && p.vertexBones);
    assert.equal(links.length,4);
    for(const p of links){
        const [from,to]=p.vertexBones.includes('poll')?['poll','head']:['head','wristL'];
        const {positions}=E.cylinder(...p.args);
        assert.equal(p.vertexBones.length,positions.length/3);
        p.vertexBones.forEach((name,i)=>assert.equal(name,positions[3*i+1]<0?from:to));
    }
    const point=(m,x,y,z)=>[0,1,2].map(j=>m[j]*x+m[j+4]*y+m[j+8]*z+m[j+12]);
    const samples=new Set();
    for(let i=0;i<48;i++){
        const opts={stride:i*.05,ride:{weight:1,turn:Math.sin(i*Math.PI/24)}};
        const {mats}=U.pose('cavalry','walk',0,0,opts);
        const seat=point(mats.rider,0,1.28,-.04),dock=point(mats.tail,0,1.244,-.73);
        assert.ok(Math.hypot(seat[0],seat[1]-1.28,seat[2]+.04)<.04);
        // Whatever the hand does, the reins end in it.
        const fist=point(mats.foreL,-.29,1.40,.25),end=point(mats.wristL,-.29,1.40,.25);
        assert.ok(Math.hypot(...fist.map((v,k)=>v-end[k]))<1e-5);
        assert.ok(Math.hypot(dock[0],dock[1]-1.244,dock[2]+.73)<1e-6);
        const tip=point(mats.tailTip,0,.324,-1.14);
        assert.ok(tip[1]>.22 && tip[2]<-1);
        samples.add(tip[0].toFixed(2));
        const cart=U.pose('cavalry','walk',0,0,{...opts,cart:true});
        assert.ok(cart.mats.wheels && cart.bob===0);
    }
    assert.ok(samples.size>15);
});

test('chariot wheels roll by distance and the cart clears both the hind legs and the tail',()=>{
    const {EngineUnits:U,EngineMesh:E}=context();
    const parts=U.parts('cavalry',{unit:'horse_carriage',civ:'egyptian'});
    const hubs=parts.filter(p=>p.bone==='wheels' && p.kind==='cylinder' && p.tex==='wood');
    assert.equal(hubs.length,2);
    const y=hubs[0].m[13],z=hubs[0].m[14];
    const pose=stride=>U.pose('cavalry','walk',0,0,{cart:true,stride});
    const {wheels}=pose(Math.PI*y/2).mats;
    assert.ok(Math.abs(wheels[5])<1e-6 && wheels[6]>.9999);
    assert.ok(Math.abs(wheels[5]*y+wheels[9]*z+wheels[13]-y)<1e-6);
    assert.ok(Math.abs(wheels[6]*y+wheels[10]*z+wheels[14]-z)<1e-6);
    const rear=parts.filter(p=>/^(hindleg|hoofB|tail)/.test(p.horse));
    const rail=parts.find(p=>p.kind==='box' && p.tex==='wood' && p.args[1]>.38);
    const front=rail.m[14]+rail.args[2]/2;
    for(const gait of [0,1,2,3])for(let i=0;i<96;i++){
        const {mats}=strideAt(U,gait,i/96,{cart:true});
        for(const p of rear){
            const pos=E.horsePart(p.args[0]).positions;
            for(let k=0;k<pos.length;k+=3){
                const m=mats[p.vertexBones?.[k/3]??p.bone];
                const at=m?m[2]*pos[k]+m[6]*pos[k+1]+m[10]*pos[k+2]+m[14]:pos[k+2];
                assert.ok(at>front+.03,p.horse+' clears cart, gait '+gait+', '+at+' versus '+front);
            }
        }
    }
});

test('a halt eases out of the last stride, and replay jumps reset the turn',()=>{
    const {EngineUnits:U}=context(),ue={};
    const motion=(walk,delta=0,dt=1/60,reset=false)=>U.rideMotion(ue,walk,delta,dt,reset);
    motion(true);
    for(let i=0;i<15;i++) motion(true,.05);
    assert.ok(ue.ride.turn>.8);
    const old=ue.ride.turn;
    assert.equal(motion(true,.25,0).turn,old,'second view cannot integrate twice');
    // A fore hoof in the air when the horse stops comes down from there, and not below the ground.
    let height=.25, first=null;
    for(let i=0;i<12;i++){
        const ride=motion(false);
        const {mats,bob}=U.pose('cavalry','idle',0,0,{gait:1,going:6,horsePhase:.05,ride}), m=mats.footFL;
        const lift=m?m[9]*.637+m[13]+bob:0;
        first??=lift;
        assert.ok(lift>=-1e-6 && lift<=height+1e-6);
        height=lift;
    }
    assert.ok(first>.05,'it was in the air');
    assert.equal(height,0);
    assert.equal(motion(true,2,1/60,true).turn,0);
    const frozen=U.pose('cavalry','walk',0,0,{still:true,stride:1});
    assert.ok(!frozen.mats.tail && Array.from(frozen.mats.rider).every((v,i)=>Math.abs(v-(i%5?0:1))<1e-6),'he sits as he was made');
});

test('rolling ground shares its triangles with packed height samples and stops before the beach',()=>{
    const s=context();
    for(const size of [800,1200]) {
        const {n,step,at,mesh,bytes,ceiling}=s.EngineMesh.rollingGround(size*1.25,size);
        const unit=ceiling/255;
        assert.equal(mesh.indices.length,6*n*n);
        assert.ok((n+1)**2<=65536);
        let peak=0;
        for(let j=0;j<n;j++)for(let i=0;i<n;i++){
            const k=(j*n+i)*4, x=(i-n/2)*step, z=(j-n/2)*step;
            const [a,b,c,d]=bytes.subarray(k,k+4);
            peak=Math.max(peak,a);
            if(Math.max(Math.abs(x),Math.abs(z))>=size/2)assert.equal(a,0);
            assert.ok(Math.abs(at(x+.2*step,z+.3*step)-unit*(.5*a+.2*b+.3*c))<1e-8);
            assert.ok(Math.abs(at(x+.8*step,z+.7*step)-unit*(.5*d+.3*b+.2*c))<1e-8);
            assert.ok(unit*Math.max(Math.hypot(b-a,c-a),Math.hypot(d-b,d-c))/step < .16);
        }
        assert.ok(peak*unit>7.5 && peak*unit<8.2);
        // Relief must also be present inland within a spectator camera's field.
        const patch=[];
        for(let x=-70;x<=70;x+=10)for(let z=-70;z<=70;z+=10)patch.push(at(x,z));
        assert.ok(Math.max(...patch)-Math.min(...patch)>4);
    }
    assert.match(s.EngineAtmosphere.vertex,/vAltitude = landLift\(world\.xyz, FOUNDATION\);\s+world\.y \+= vAltitude;/);
    assert.match(s.EngineAtmosphere.shadowVertex,/world\.y \+= landLift\(world\.xyz, FOUNDATION\)/);
});

test('screen picking lands on the same triangle as projection on both map sizes',()=>{
    const s=context();
    for(const size of [800,1200]){
        const r=Object.create(s.EngineRenderer.prototype);
        Object.assign(r,{terrain:{size},_land:s.EngineMesh.rollingGround(size*1.25,size),
            W:1600,H:900,canvas:{clientWidth:1600,clientHeight:900,
                getBoundingClientRect:()=>({width:1600,height:900,left:30,top:50})}});
        for(const [x,z] of [[0,0],[190,-200],[size/2-4,38],[-122.3,25.8]]){
            r.cameraTarget={x,z};
            for(const yaw of [0,.83,2.1])for(const pitch of [.26,.54,1.35])for(const zoom of [10,43,170]){
                r._yaw=yaw;r._pitch=pitch;r._halfH=zoom;r._computeCam();
                for(const [u,v] of [[x,z],[x+.31*zoom,z-.2*zoom],[x-3,z+2]]){
                    const p=r.worldToScreen(u,0,v), q=r.getWorldPositionFromScreen(p.x+30,p.y+50);
                    assert.ok(q && Math.hypot(q.x-u,q.z-v)<.002);
                }
            }
        }
    }
});

test('a low camera clears the hillside and keeps its target centred',()=>{
    const s=context(),r=Object.create(s.EngineRenderer.prototype);
    const land=s.EngineMesh.rollingGround(1000,800);
    Object.assign(r,{terrain:{size:800},_land:land,W:1600,H:900,
        canvas:{clientWidth:1600,clientHeight:900},_pitch:Math.PI/36,_halfH:5});
    let raised=0;
    for(let x=-320;x<=320;x+=40)for(let z=-320;z<=320;z+=40){
        r.cameraTarget={x,z};
        for(const yaw of [0,1.3,2.7,4.2]){
            r._yaw=yaw;
            const cam=r._computeCam(), [a,y,b]=cam.eye;
            assert.ok(y>=land.at(a,b)+.5-1e-6);
            const p=r.worldToScreen(x,0,z);
            assert.ok(Math.hypot(p.x-800,p.y-450)<.01);
            if(-cam.dir[1]>Math.sin(r._pitch)+1e-5)raised++;
        }
    }
    assert.ok(raised>0);
});

test('Roman balcony braces rise from solid wall to the joists on both sides', () => {
    const parts = context().EngineBuildings.parts('house', { civ: 'roman', age: 'iron' });
    const wall = parts.find(p => p.kind === 'box' && p.tex === 'plaster' && p.args[1] === 4);
    const deck = parts.find(p => p.tex === 'wood' && p.args[0] === 3.4);
    const braces = parts.filter(p => p.visualOnly && p.tex === 'bark' && Math.abs(p.m[9]) > .1);
    assert.equal(braces.length, 2);
    for (const sign of [-1, 1]) {
        const brace = braces.find(p => sign * p.m[12] > 0);
        const joist = parts.find(p => p.tex === 'bark' && p.m[12] === brace.m[12] && p.args[0] === .14);
        const end = side => [1, 2].map(i => brace.m[12+i] + side * brace.args[2]/2 * brace.m[8+i]);
        const [footY, footZ] = end(-1), [seatY, seatZ] = end(1);
        const wallZ = wall.m[14] + wall.args[2]/2;
        assert.ok(footZ <= wallZ && footZ > wallZ - .1 && footY < seatY);
        assert.ok(Math.abs(brace.m[12]) - brace.args[0]/2 > wall.args[0]*.29 + .58/2, 'clear of windows');
        assert.ok(Math.abs(seatY - joist.m[13]) < joist.args[1]/2);
        assert.ok(Math.abs(seatZ - joist.m[14]) < joist.args[2]/2 && seatZ > deck.m[14]);
        assert.ok(joist.m[13] + joist.args[1]/2 >= deck.m[13] - deck.args[1]/2);
    }
});

test('scaffold planks rest on beams and both ladder rails reach the front edge', () => {
    const { EngineBuildings } = context();
    for (const [w, d, h] of [[7,7,1.2], [7,7,4.5], [12,12,8.6], [8,10,8.9]]) {
        const boxes = EngineBuildings.site(w,d,h).filter(p => p.kind === 'box');
        if (h < 2) {
            assert.ok(!boxes.some(p=>p.args[1]===.13),'no raised platform on a low field');
            continue;
        }
        const plank = boxes.find(p => p.args[1] === .13 && p.m[14] > d/2 - .5);
        const supports = boxes.filter(p => p.args[1] === .19);
        const rails = boxes.filter(p => p.args[0] === .095);
        assert.equal(supports.length, 2);
        assert.equal(rails.length, 2);
        for (const p of supports)
            assert.ok(Math.abs(p.m[13]+p.args[1]/2 - (plank.m[13]-plank.args[1]/2)) < 1e-5);
        for (const p of rails) {
            assert.ok(p.m[6] < 0, 'ladder leans inward');
            const z = p.m[14] + (plank.m[13]-p.m[13])*p.m[6]/p.m[5];
            const gap = z - (plank.m[14]+plank.args[2]/2);
            assert.ok(gap > 0 && gap < p.args[2]/2);
        }
    }
});

test('Roman entrance treads rise inward and finish flush with the plinth', () => {
    const parts = context().EngineBuildings.parts('town_center', { civ: 'roman', age: 'iron' });
    const base = parts.find(p => p.kind === 'frustum' && p.tex === 'masonry');
    const steps = parts.filter(p => p.kind === 'box' && p.tex === 'masonry' && p.m[12] === 0 && p.m[14] > 5.4);
    assert.equal(steps.length, 3);
    let y = 0, front = Infinity;
    for (const p of steps.sort((a,b) => a.m[13] - b.m[13])) {
        assert.ok(Math.abs(p.m[13] - p.args[1]/2 - y) < 1e-5);
        assert.ok(Math.abs(p.m[14] - p.args[2]/2 - base.args[3]/2) < 1e-5);
        assert.ok(front - (p.m[14] + p.args[2]/2) > .3);
        front = p.m[14] + p.args[2]/2;
        y = p.m[13] + p.args[1]/2;
    }
    assert.ok(Math.abs(y - base.args[4]) < 1e-5);
});

test('intent legs rise once, cruise level above ridges and land at the next ring', () => {
    const r=Object.create(context().EngineRenderer.prototype);
    for(const span of [2,17,93,260]) {
        r._land={step:2.5,at:x=>1+2*x/span+Math.max(0, 4-Math.abs(x-span/2)*.2)};
        const y=r._intentRoute(0,0,1,0,span), mid=y(span/2);
        assert.ok(Math.abs(y(0)-r._land.at(0)-.16)<1e-8);
        assert.ok(Math.abs(y(span)-r._land.at(span)-.16)<1e-8);
        for(let i=1;i<=200;i++) {
            const x=span*i/200;
            assert.ok(y(x)>r._land.at(x));
            if (i>=65 && i<=135) assert.equal(y(x),mid);
            const delta=y(x)-y(span*(i-1)/200);
            assert.ok(i<=100 ? delta>=-1e-8 : delta<=1e-8);
        }
    }
});

test('level lots share terrain, picking and packed heights and reset to the original map on an empty history', () => {
    const s=context();
    for(const size of [800,1200]) {
        const land=s.EngineMesh.settledGround(size*1.25,size);
        const {n,step,at,bytes,ceiling}=land, original=bytes.slice();
        const pads=[{x:-63,z:98,ex:3,ez:3.1},{x:-53,z:96,ex:3.2,ez:3.2},
            {x:-70,z:88,ex:3.3,ez:3.3},{x:80,z:-40,ex:7,ez:6}];
        const far=at(-156,99);
        assert.ok(land.grade(pads).length>0);
        const snapshot=bytes.slice();
        for(const {x,z,ex,ez} of pads) {
            for(const a of [-1,0,1]) for(const b of [-1,0,1])
                assert.ok(Math.abs(at(x+a*ex,z+b*ez)-at(x,z))<1e-6);
            const t=land.hit([x-20,20+at(x,z),z-10],1,-1,.5);
            assert.ok(Math.abs(t-20)<1e-6);
        }
        assert.equal(at(-156,99),far);
        assert.ok(Math.abs(at(-63,98)-at(-53,96))<.4,'nearby lots do not form a cliff');
        for(let x=-85;x<-40;x+=.71) for(let z=70;z<110;z+=.73) {
            const u=x/step+n/2,v=z/step+n/2,i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j;
            const k=4*(j*n+i),[a,b,c,d]=bytes.subarray(k,k+4);
            const shader=(f+g<=1 ? a*(1-f-g)+b*f+c*g : d*(f+g-1)+c*(1-f)+b*(1-g))*ceiling/255;
            assert.ok(Math.abs(at(x,z)-shader)<1e-6);
        }
        assert.equal(land.grade(pads.slice().reverse()).length,0);
        assert.deepEqual(bytes,snapshot);
        land.grade([]);
        assert.deepEqual(bytes,original);
        const left=land.tile(0,0,50).mesh, right=land.tile(50,0,50).mesh;
        for(let j=0;j<=50;j++){
            const l=(j*51+50)*3, r=j*51*3;
            assert.deepEqual(left.positions.slice(l,l+3),right.positions.slice(r,r+3));
            assert.deepEqual(left.normals.slice(l,l+3),right.normals.slice(r,r+3));
        }
    }
});

test('a horse in any gait keeps its rider in the saddle, and its far model moves with it',()=>{
    const U=context().EngineUnits;
    const ue={};
    U.rideMotion(ue,true,0,1/60,true);
    for(let i=0;i<120;i++) U.rideMotion(ue,true,0,1/60,false,i%3===0?12*3/60:0);
    assert.ok(ue.ride.speed>10 && ue.ride.speed<13,'the speed of a match stepped every third frame');
    const point=(m,x,y,z)=>[0,1,2].map(j=>m[j]*x+m[j+4]*y+m[j+8]*z+m[j+12]);
    for(const gait of [0,1,2,3]){
        const heights=[];
        for(let i=0;i<120;i++){
            const {bob,mats}=strideAt(U,gait,i/120);
            heights.push(bob);
            assert.ok(Math.abs(strideAt(U,gait,i/120,{far:true}).bob-bob)<1e-6);
            const seat=point(mats.rider,0,1.28,-.04);
            // At a gallop he rises out of the saddle, by a hand's breadth at most (build 1502).
            assert.ok(Math.hypot(seat[0],seat[1]-1.28,seat[2]+.04)<(gait<2?.015:.06) && seat[1]>1.265);
        }
        const rise=Math.max(...heights)-Math.min(...heights);
        assert.ok(rise>.005 && rise<.08,'gait '+gait+' rises '+rise.toFixed(3));
        // No jolt: the most the trunk moves in a 120th of a stride.
        assert.ok(Math.max(...heights.map((h,i)=>Math.abs(h-heights[(i+1)%120])))<.004);
    }
});

test('the horizon starts beyond the island at maximum zoom on both map sizes',()=>{
    const s=context(),R=s.EngineRenderer;
    for(const size of [800,1200]){
        const r=Object.assign(Object.create(R.prototype),{cameraTarget:{x:0,z:0},_halfH:size*.65,
            canvas:{clientWidth:1600,clientHeight:900},_pitch:1.35,_yaw:.4});
        const cam=r._computeCam();
        assert.ok(cam.haze[0]>cam.dist+size/Math.sqrt(2));
        assert.ok(cam.haze[1]>cam.haze[0] && cam.haze[1]<cam.dist+2200);
    }
});

test('downhill views keep the full lower edge above terrain at the near plane',()=>{
    const s=context();
    for (const size of [800,1200]) {
        const land=s.EngineMesh.settledGround(size*1.25,size);
        const r=Object.assign(Object.create(s.EngineRenderer.prototype),{
            terrain:{size},_land:land,W:1600,H:900,canvas:{clientWidth:1600,clientHeight:900}
        });
        let tightened=0;
        for (const graded of [false,true]) {
            if (graded) land.grade([{x:-45,z:-134,ex:7,ez:6},{x:197,z:-159,ex:5,ez:4}]);
            for (const [x,z,zoom,yaw,pitch,look] of [
                [-8,-86,12,3.78,Math.PI/36,0],[-8,-99,10,3.78,Math.PI/36,0],
                [213,-190,5,5.67,Math.PI/36,0],[-190,317,3.6,3.15,.02,1],
                [70,-99,2,0,.04,1],[0,0,.8,0,.02,0],[-8,-86,18,3.78,.49,0]
            ]) for (const width of [540,1600,3200]) {
                r.W=r.canvas.clientWidth=width;
                Object.assign(r,{cameraTarget:{x,z},_halfH:zoom,_yaw:yaw,_pitch:pitch,_lookY:look});
                const c=r._computeCam(), near=c.proj[14]/(c.proj[10]-1);
                const normal=Math.max(2,c.dist*.05);
                assert.ok(near>0 && Math.abs(near-c.near)<1e-5);
                if(c.near<normal) tightened++;
                if(pitch===.49) assert.equal(c.near,normal,'ordinary camera keeps depth precision');
                for(let i=-16;i<=16;i++) {
                    const ray=c.dir.map((v,k)=>v+c.tanHalf*(c.aspect*i/16*c.right[k]-c.up[k]));
                    const hit=land.hit(c.eye,...ray);
                    assert.ok(hit>near,'foreground clipped at '+[size,graded,x,z,width,i]);
                }
                const p=r.worldToScreen(x,look,z);
                assert.ok(Math.hypot(p.x-width/2,p.y-450)<.02);
                if(x===-8 && pitch<.1 && !graded) {
                    const hit=land.hit(c.eye,...c.dir);
                    assert.ok(Math.abs(hit-Math.hypot(c.eye[0]-x,c.eye[1]-land.at(x,z),c.eye[2]-z))<.01,
                        'a foreground crest still obscures the valley');
                }
            }
        }
        assert.ok(tightened>0,'exercise adaptive clipping');
    }
});

test('worker cosmetics follow age on every LOD without changing the model of other units',()=>{
    const s=context(),U=s.EngineUnits,r=Object.create(s.EngineRenderer.prototype);
    const worker={type:'worker',owner:'player',currentTier:'stone'};
    r.game={player:{age:'neolithic'}};
    assert.equal(r._workerAge(worker),'neolithic');
    r._toolAges=new Map([['ai3','bronze']]);
    assert.equal(r._workerAge({...worker,owner:'ai3'}),'bronze');
    const shapes=[];
    for (const [age,tex] of [['stone','rock'],['neolithic','rock'],['bronze','bronze'],['iron','iron']]) {
        const parts=U.parts('worker',{civ:'greek',unit:'worker',age});
        for (const lod of [parts,U.distanceParts(parts),U.distanceParts(parts,true)]) {
            const grip=lod.filter(p=>p.attachment==='axe');
            const head=grip.find(p=>p.tex===tex);
            assert.ok(head,age);
            assert.ok(grip.every(p=>p.bone==='tool'));     // a bone of its own since he farms with a sickle (build 1540)
            assert.ok(grip.every(p=>!['iron','bronze','rock'].includes(p.tex)||p.tex===tex));
            if(lod===parts) shapes.push(head.kind);
        }
    }
    assert.notEqual(shapes[0],shapes[1]);
});

test('militia clubs progress through all four ages on every LOD with extended iron reach',()=>{
    const s=context(),U=s.EngineUnits;
    const reaches={};
    for (const [age,haftTex,inlayTex] of [
        ['stone','bark',null],
        ['neolithic','bark','rock'],
        ['bronze','wood','bronze'],
        ['iron','wood','iron']
    ]) {
        // Pass metal:'bronze' as gamerenderer does for stone-tier militia defs; Iron Age must keep iron steel.
        const parts=U.parts('infantry',{civ:'greek',unit:'militia',metal:'bronze',age});
        for (const lod of [parts,U.distanceParts(parts),U.distanceParts(parts,true)]) {
            const grip=lod.filter(p=>p.attachment==='club');
            assert.ok(grip.length,age);
            assert.ok(grip.every(p=>p.bone==='wristR'));   // a wrist of its own since the charge (build 1482)
            assert.ok(grip.some(p=>p.kind==='propStrip' && p.tex===haftTex),age+' haft');
            const inlay=grip.find(p=>p.kind==='propStrip' && ['rock','bronze','iron'].includes(p.tex));
            if (inlayTex) {
                assert.ok(inlay && inlay.tex===inlayTex,age+' inlay '+inlayTex);
                if (lod===parts) reaches[age]=inlay.args[0].at(-1)[0];
            } else {
                assert.equal(inlay,undefined,'stone club has no stone or metal inlay');
            }
        }
    }
    assert.ok(reaches.iron > reaches.bronze + 0.035,'iron spike extrudes noticeably further than bronze: '+JSON.stringify(reaches));
    // Swords strike edge-first (blade depth > blade thickness) and melee weapons extend well clear of the arm. The legionary carries a pilum: tests/weapon-grip.test.cjs.
    for (const unit of ['warrior','champion','samurai']) {
        const parts=U.parts('infantry',{civ:'greek',unit,tier:2});
        const blade=parts.find(p=>p.attachment==='sword' && p.kind==='propStrip');
        assert.ok(blade,unit+' blade');
        assert.ok(blade.args[0][0][3] > blade.args[0][0][2]*2,unit+' cutting edge faces +Z strike plane');
        // (The samurai's two hands turn the hilt themselves: tests/charge-and-capes.test.cjs.)
        if (unit!=='samurai') assert.ok(blade.gripFrame[6] > 0.65 && blade.gripFrame[4] > 0.2,unit+' doubled weapon-to-arm angle');
    }
});

test('ranged silhouettes, wrists and low-detail meshes stay intact across poses',()=>{
    const s=context(),U=s.EngineUnits,m=s.M3D;
    const point=(a,v)=>[0,1,2].map(i=>a[i]*v[0]+a[i+4]*v[1]+a[i+8]*v[2]+a[i+12]);
    for(const [unit,name] of [['archer','bow'],['elite_archer','bow'],['plumed_archer','bow'],
        ['crossbowman','crossbow'],['slinger','sling'],['axe_thrower','axe']]){
        const a=U.parts('ranged',{unit,civ:'greek'}), rig=U.skinned(a);
        for (const lod of [a,U.distanceParts(a),U.distanceParts(a,true)]) {
            const bits=lod.filter(p=>p.attachment===name);
            assert.ok(bits.length,unit);
            if(name==='bow'||name==='crossbow') {
                // A bow's string is two halves that meet where the hand draws it (build 1482).
                const limb=bits.find(p=>p.kind==='propStrip'),strings=bits.filter(p=>p.kind==='box'&&p.tex==='leather'&&p.args[1]>.2);
                assert.ok(limb&&strings.length===(name==='bow'?2:1));
                const rows=limb.args[0];
                assert.ok(rows[0][1] < -.1 && rows.at(-1)[1]===rows[0][1]);
                for(const sign of [-1,1]) {
                    const tip=rows.at(sign===1?-1:0);
                    const string=strings.at(sign===1?-1:0), end=point(string.m,[0,sign*string.args[1]/2,0]);
                    if(name==='bow') point(string.m,[0,-sign*string.args[1]/2,0]).forEach((v,i)=>assert.ok(Math.abs(v-point(strings[0].m,[0,strings[0].args[1]/2,0])[i])<1e-5));
                    point(limb.m,[0,tip[0],tip[1]]).forEach((v,i)=>assert.ok(Math.abs(v-end[i])<1e-5));
                }
                const grip=limb.grip,bone=limb.bone;
                for (const anim of ['walk','idle','shoot']) for(const strike of [0,.1,.6,1]) {
                    // Between two bolts the right hand is at the string, and the left one has the stock.
                    if(name==='crossbow'&&anim==='shoot'&&strike===.6) continue;
                    const pose=U.pose('ranged',anim,.4,.7,{strike,crossbow:name==='crossbow'}).mats;
                    const hand=point(pose[bone],grip),arm=point(pose[bone.replace('wrist','fore')],grip);
                    hand.forEach((v,i)=>assert.ok(Math.abs(v-arm[i])<1e-5));
                    if(anim==='shoot'&&name==='bow') assert.ok(m.multiply(pose[bone],limb.m)[5]>.97);
                }
            }
            const built=U.skinned(lod,rig.bones);
            assert.ok(built.batches.length<=14);
            assert.ok(built.caster.normals.every(Number.isFinite));
            assert.ok(built.caster.indices.length<=rig.caster.indices.length);
        }
    }
});
