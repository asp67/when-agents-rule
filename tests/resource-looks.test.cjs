// Build 1335: berry bushes, stone and gold redrawn (asp67: the bushes' "washed out texture
// ... and the blob appearance could use an overhaul", stone and gold to "look more like
// rocks", then "more surfaces to make them look like rocky outcrops", the gold "as a vein";
// the bush then at half its size, in the greens of the trees and the meadow). b1342: the
// rocks as the outcrop picture he showed ("stone and gold does not work at all"), the bush
// at 0.7 ("I overdid it with the resize") and lighter. Presentation only: a node's
// place, kind and amount are the rules', and nothing here reads or writes them.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function load() {
    const scope = { window: {}, console, performance: { now: () => 1000 } }; scope.window.window = scope.window; vm.createContext(scope);
    vm.runInContext(read('js/simulation/island.js'), scope);
    for (const f of ['math3d', 'mesh', 'texgen', 'buildings', 'units', 'sky', 'atmosphere', 'glcore']) vm.runInContext(read('js/engine/' + f + '.js'), scope);
    vm.runInContext('Object.assign(globalThis, window);' + read('js/engine/gamerenderer.js'), scope);
    return { W: scope.window, R: vm.runInContext('window.EngineRenderer', scope) };
}
const renderer = (R, theme = 'summer') => Object.assign(Object.create(R.prototype), { _theme: theme, _resEntries: new WeakMap(), _buf: (kind, args) => ({ kind, args }),
    tex: new Proxy({}, { get: (o, k) => (o[k] = o[k] || { name: k }) }) });
const tris = (W, en) => W.EngineMesh[en.kind](...en.args).indices.length / 3;
// Where a part's corners end up in the world, by its model matrix (column-major).
const corners = (W, en) => { const p = W.EngineMesh[en.kind](...en.args).positions, m = en.model, out = [];
    for (let i = 0; i < p.length; i += 3) out.push([0, 1, 2].map(r => m[r] * p[i] + m[4 + r] * p[i + 1] + m[8 + r] * p[i + 2] + m[12 + r])); return out; };

test('a berry bush is four clumps of leaves with clusters of red berries on them, snow on them in winter', () => {
    const { W, R } = load();
    for (const theme of ['summer', 'winter', 'desert']) for (let i = 0; i < 40; i++) {
        const res = { type: 'food', x: 30, z: -20, amount: 500, health: 500 };
        const e = renderer(R, theme)._resourceEntries(res, i), again = renderer(R, theme)._resourceEntries({ ...res }, i);
        assert.deepEqual(Array.from(e.opaque, en => Array.from(en.model)), Array.from(again.opaque, en => Array.from(en.model)), 'the same bush each time');
        const leaves = e.opaque.filter(en => en.texName === 'berries'), berries = e.opaque.filter(en => en.texName === 'berry'), snow = e.opaque.filter(en => en.texName === 'white');
        assert.equal(leaves.length, 4); assert.equal(berries.length, 24);
        // Picked a cluster at a time (b1344): three berries go at each stage, the last cluster first.
        for (let st = 0; st < R.BERRY_CLUSTERS; st++) assert.equal(berries.filter(b => st >= b.stages[0] && st < b.stages[1]).length, 24 - 3 * st);
        assert.equal(snow.length, theme === 'winter' ? 4 : 0, theme);
        assert.equal(e.opaque.length, 28 + snow.length, 'nothing else');
        assert.equal(e.blended.length, 1, 'its shadow');
        // Every berry sits in the skin of a clump: half in the leaves, never floating or buried.
        for (const b of berries) {
            const [bx, by, bz] = [b.model[12], b.model[13], b.model[14]];
            const skins = leaves.map(l => Math.hypot((bx - l.model[12]) / Math.hypot(l.model[0], l.model[2]), (by - l.model[13]) / l.model[5], (bz - l.model[14]) / Math.hypot(l.model[8], l.model[10])));
            assert.ok(skins.some(k => Math.abs(k - 1) < 0.15), theme + ' bush ' + i + ': a berry at ' + skins.map(k => k.toFixed(2)) + ' of the clumps');
            assert.ok(by > 0.05, 'above the ground');
        }
        // 0.7 of the size it was first drawn at (asp67).
        const reach = Math.max(...leaves.flatMap(l => corners(W, l).map(c => Math.hypot(c[0] - 30, c[2] + 20))));
        const top = Math.max(...leaves.flatMap(l => corners(W, l).map(c => c[1])));
        assert.ok(reach > 0.85 && reach < 1.25 && top < 1.05, 'reach ' + reach.toFixed(2) + ', top ' + top.toFixed(2));
        assert.equal(R.BERRY_BUSH_SIZE, 0.7);
        if (i === 0) assert.ok(leaves.concat(berries).reduce((n, en) => n + tris(W, en), 0) <= 720, 'a bush is at most 720 triangles');
    }
    // Glossy fruit (the terracotta class's sheen), leaves as foliage.
    const src = read('js/engine/gamerenderer.js');
    assert.match(src, /\[5, \['rooftile', 'neutralRoof', 'plaster', 'berry'\]\]/);
    assert.match(src, /\[7, \['foliage', 'worldFoliage', 'worldNeedles', 'worldBoughs', 'berries'\]\]/);
});

test('stone and gold are rocky outcrops: tall sharp blades leaning together, the highest in the middle, sat in the ground', () => {
    const { W, R } = load();
    for (const type of ['stone', 'gold']) for (let i = 0; i < 40; i++) {
        const res = { type, x: -40, z: 12, amount: 400, health: 400 }, e = renderer(R)._resourceEntries(res, i);
        assert.equal(e.blended.length, 1, 'its shadow');
        // In thirds, which go as it is used up (b1344), and rubble for where each stood.
        const thirds = e.opaque.filter(en => en.kind === 'outcrop'), rubble = e.opaque.filter(en => en.kind === 'crag');
        assert.deepEqual(Array.from(thirds, en => en.args.join()), ['left', 'middle', 'right'].map(x => (i % 4) + ',' + x + ',' + (type === 'gold')));
        assert.deepEqual(Array.from(thirds, en => en.stages ? Array.from(en.stages).join() : 'always'), ['0,1', 'always', '0,2']);
        assert.equal(rubble.length, 2 * R.RUBBLE);
        assert.deepEqual(Array.from(rubble, en => en.stages[0]), [...Array(R.RUBBLE).fill(1), ...Array(R.RUBBLE).fill(2)]);
        assert.ok(e.opaque.every(en => en.texName === (type === 'gold' ? 'worldOre' : 'nodeStone') && en.model.every(Number.isFinite)));
        assert.ok(thirds.every(en => en.model === thirds[0].model), 'one outcrop');
        const en = { kind: 'outcrop', args: [i % 4, undefined, type==='gold'], model: thirds[0].model }, c = corners(W, en), ys = c.map(p => p[1]);
        // The rubble lies on the ground on its side of the outcrop: small, low, a little sunk.
        const across = p => (p[0] - en.model[12]) * en.model[0] + (p[2] - en.model[14]) * en.model[2];   // along its row
        for (const rb of rubble) {
            const rc = corners(W, rb), lo = Math.min(...rc.map(p => p[1])), hi = Math.max(...rc.map(p => p[1]));
            assert.ok(lo < 0.001 && lo > -0.2 && hi < 0.5, 'a broken stone on the ground: ' + lo.toFixed(2) + '..' + hi.toFixed(2));
            assert.ok(Math.sign(across([rb.model[12], 0, rb.model[14]])) === (rb.stages[0] === 1 ? -1 : 1), 'on the side of its third');
        }
        const low = Math.min(...ys), top = Math.max(...ys);
        assert.ok(low < -0.2 && low > -0.8, type + ' ' + i + ': its foot in the ground: ' + low.toFixed(2));
        assert.ok(top > 1.4 && top < 2.8, 'its peak: ' + top.toFixed(2));
        // About the old footprint (asp67: "the size is ok").
        const reach = Math.max(...c.map(p => Math.hypot(p[0] + 40, p[2] - 12)));
        assert.ok(reach > 1.6 && reach < 2.6, 'reach ' + reach.toFixed(2));
    }
    for (const ore of [false,true]) for (let v = 0; v < 4; v++) {
        const m = W.EngineMesh.outcrop(v,undefined,ore), t = m.indices.length / 3, P = m.positions;
        assert.ok(t >= 200 && t <= 400, v + ': ' + t + ' triangles');
        // Its thirds are the whole of it, shard for shard.
        const parts = ['left', 'middle', 'right'].map(x => W.EngineMesh.outcrop(v, x, ore));
        assert.equal(parts.reduce((n, p) => n + p.indices.length, 0), m.indices.length);
        assert.deepEqual([].concat(...parts.map(p => Array.from(p.positions))).sort(), Array.from(P).sort());
        assert.ok(parts.every(p => p.indices.length > 0));
        assert.equal(W.EngineMesh.auditWinding(m), 0, 'faces outward');
        // Blades, the highest in the middle: the peak of the middle third over those of the ends.
        const peak = (lo, hi) => { let y = -1; for (let i = 0; i < P.length; i += 3) if (P[i] >= lo && P[i] < hi) y = Math.max(y, P[i + 1]); return y; };
        assert.ok(peak(-0.33, 0.33) > peak(-2, -0.5) + 0.15 && peak(-0.33, 0.33) > peak(0.5, 2) + 0.15, v + ': highest in the middle');
        // Flat-lit faces: every triangle's three corners share its normal.
        for (let i = 0; i < m.normals.length; i += 9) assert.ok(m.normals[i] === m.normals[i + 3] && m.normals[i + 1] === m.normals[i + 7]);
    }
    assert.deepEqual(Array.from(R.OUTCROP_SIZE), [1.9, 2.3, 1.9]);
    // The shore's rocks keep the plain crag.
    assert.equal(W.EngineMesh.crag(1).indices.length / 3, 42);
    assert.equal(W.EngineMesh.crag.length, 0, 'the crag takes its variant only, as it always did');
});

test('every exposed stone and gold edge has two faces running in opposite directions', () => {
    const { W } = load();
    for (const ore of [false, true]) for (let v = 0; v < 4; v++) for (const section of ['left', 'middle', 'right']) {
        const { positions, indices } = W.EngineMesh.outcrop(v, section, ore);
        // Flat shading duplicates vertices. Match edges by position, ignoring the open base.
        const edges = new Map();
        const point = i => positions.slice(i * 3, i * 3 + 3);
        for (let i = 0; i < indices.length; i += 3) {
            for (let j = 0; j < 3; j++) {
                const a = point(indices[i + j]), b = point(indices[i + (j + 1) % 3]);
                if (a[1] < 0 && b[1] < 0) continue;
                const forward = a.join() < b.join();
                const key = forward ? a + '|' + b : b + '|' + a;
                const uses = edges.get(key) || [0, 0];
                uses[forward ? 0 : 1]++;
                edges.set(key, uses);
            }
        }
        assert.ok(edges.size > 0);
        for (const [edge, uses] of edges) assert.deepEqual(uses, [1, 1], section + ' ' + v + ' ' + edge);
    }
});

test('gold runs in veins through dark rock, and stone has fissures; the shore keeps its own rock', () => {
    const src = read('js/engine/gamerenderer.js'), tex = read('js/engine/texgen.js');
    assert.match(src, /worldOre: T\(TexGen\.nodeRock\(theme,88\)\),/);
    assert.match(src, /nodeStone: T\(TexGen\.nodeRock\(theme,78,false\)\),/);
    assert.match(src, /worldStone: T\(TexGen\.worldSurface\('stone',theme,77\)\),/);
    assert.match(src, /'worldStone', 'worldOre', 'nodeStone'\]\]/);
    // A vein is a ridge of warped noise: thin lines, not the patches of old.
    assert.match(tex, /const ridge=n=>1-Math\.abs\(n\*2-1\);/);
    assert.doesNotMatch(tex, /kind==='ore'/, 'the old ore patches are gone');
});

test('leaf fans and construction stages stay inside the mesh budgets',()=>{
    const {W,R}=load();
    for(let i=0;i<4;i++){
        const bush=W.EngineMesh.berryClump(i);
        assert.equal(W.EngineMesh.auditWinding(bush),0);
        assert.equal(bush.indices.length/3,60);
        // Each added leaf must present its front to the overhead camera.
        const point = i => bush.positions.slice(i * 3, i * 3 + 3);
        for (let j = bush.indices.length - 9 * 6; j < bush.indices.length; j += 3) {
            const [a, b, c] = bush.indices.slice(j, j + 3).map(point);
            assert.ok(W.M3D.cross(W.M3D.sub(b, a), W.M3D.sub(c, a))[1] > 0);
        }
        assert.deepEqual(bush,W.EngineMesh.berryClump(i));
        const cut=W.EngineMesh.outcrop(i,'middle',false), ore=W.EngineMesh.outcrop(i,'middle',true);
        assert.notDeepEqual(cut.positions,ore.positions);
    }
    W.GLCore.createMeshBuffers=(_,mesh)=>mesh;
    W.GLCore.createShadowBuffers=(_,mesh)=>mesh;
    const r=Object.create(R.prototype);
    for(const [w,h] of [[7,1.2],[7,4.5],[7,8.9],[12,8.6]]){
        const frame=W.EngineBuildings.site(w,w,h), key=w+'|'+h;
        assert.ok(!frame.some(part=>part.tex==='masonry'), 'temporary works contain no masonry');
        for(const part of frame) {
            const mesh=W.EngineMesh[part.kind](...part.args);
            assert.ok(mesh.uvs.every(Number.isFinite));
            assert.equal(W.EngineMesh.auditWinding(mesh),0);
        }
        const groups=r._buildingBatches(key,frame);
        assert.ok(groups.length<=5);
        assert.equal(r._buildingBatches(key,frame),groups);
        assert.equal(r._buildingCaster(key,frame).length,1);
        assert.equal(frame.filter(part=>part.team).length,1);
    }
});

test('Egyptian Iron Age yards follow the house walls while the flag clears the palm', () => {
    const {W,R}=load(), B=W.EngineBuildings;
    W.GLCore.createMeshBuffers=(_,mesh)=>mesh;
    W.GLCore.createShadowBuffers=(_,mesh)=>mesh;
    const r=Object.assign(renderer(R),{_footprint:new Map(),_tintOf:()=>[1,0,0]});
    r._flagTexture=()=>r.tex.cloth;
    const parts=B.parts('house',{age:'iron',civ:'egyptian'});
    const walls=r._meshFootprint(parts.filter(p=>p.kind!=='seasonalTree'),'walls');
    const full=r._meshFootprint(parts,'house|iron|egyptian');
    assert.ok(full.ex>2*walls.ex && full.ez>walls.ez,'the full lot still includes the canopy');
    const trunk=r._meshFootprint(parts.filter(p=>p.tex==='palmBark'),'trunk');
    const seen=new Set();
    for(let x=0;x<100 && seen.size<B.YARD_VARIANTS.house;x++){
        const v=B.yardVariant('house',x,0);
        if(seen.has(v))continue;
        seen.add(v);
        const b={x,z:0,type:'house',civilization:'egyptian',age:'iron',rotationY:x*.4};
        r._composeBuilding(b);
        const {fire,world:m,flagAnchor}=b._engine;
        const [fx,,fz]=B.settlement('house','egyptian',walls,v).fire;
        assert.ok(Math.abs(fire[0]-(x+m[0]*fx+m[8]*fz))<1e-5);
        assert.ok(Math.abs(fire[2]-(m[2]*fx+m[10]*fz))<1e-5);
        const flagX=((flagAnchor[12]-x)*m[0]+flagAnchor[14]*m[2])/(m[0]**2+m[2]**2);
        assert.ok(flagX>trunk.ex && flagX<full.ex);
    }
    assert.equal(seen.size,B.YARD_VARIANTS.house);
});

test('sites reveal the actual cached age and civilization model with matching shadows', () => {
    const {W,R}=load();
    W.GLCore.createMeshBuffers=(_,mesh)=>mesh;
    W.GLCore.createShadowBuffers=(_,mesh)=>mesh;
    const r=Object.assign(renderer(R,'summer'),{_footprint:new Map(),_tintOf:()=>[1,0,0]});
    for (const [type,civilization,age] of [['house','greek','stone'],['house','yamato','neolithic'],
        ['town_center','roman','bronze'],['house','roman','iron'],['colosseum','roman','iron']]) {
        const b={x:4,z:9,type,civilization,age,underConstruction:true,buildProgress:20,buildTime:100};
        r._composeBuilding(b);
        const eb=b._engine, key=[type,age,civilization].join('|');
        const batches=r._buildingBatches(key,W.EngineBuildings.parts(type,{age,civ:civilization}));
        for(const batch of batches) assert.ok(eb.structure.some(e=>e.buf===batch.buf));
        assert.ok(eb.casters.some(c=>eb.structure.includes(c)));
        const y=eb.structure[0].buildHeight;
        b.buildProgress=85;
        r._setBuildHeight(b,eb);
        assert.ok(eb.structure.every(e=>e.buildHeight>y && e.buildHeight===eb.structure[0].buildHeight && e.model===eb.world));
        assert.ok(eb.casters.some(c=>c.buildHeight===undefined),'staging is never clipped');
        r._ghosts=[];
        r._ghostFrom(b,'building');
        assert.ok(r._ghosts[0].entries.some(e=>e.buildHeight===eb.structure[0].buildHeight));
        if (age==='stone'||age==='neolithic') {
            assert.ok(!eb.opaque.some(e=>e.tex===r.tex.masonry));
            assert.ok(!W.EngineBuildings.site(7,7,5,age).some(p=>p.tex==='masonry'));
        }
    }
});

test('a finished building drops its cut and interior without changing another site sharing the model', () => {
    const {W,R}=load();
    W.GLCore.createMeshBuffers=(_,mesh)=>mesh;
    W.GLCore.createShadowBuffers=(_,mesh)=>mesh;
    const r=Object.assign(renderer(R),{_footprint:new Map(),_tintOf:()=>[1,0,0]});
    r._flagTexture=()=>r.tex.cloth;
    const site={x:0,z:0,type:'house',civilization:'roman',age:'iron',underConstruction:true,buildProgress:45,buildTime:100};
    const peer={...site,x:20};
    r._composeBuilding(site);
    r._composeBuilding(peer);
    const open=peer._engine.structure[0];
    assert.ok(open.buildHeight>0);
    assert.equal(open.buf,site._engine.structure[0].buf);
    site.buildProgress=100;
    r._setBuildHeight(site,site._engine);
    assert.ok(site._engine.structure.every(e=>e.buildHeight===0),'full progress closes both colour and shadow cuts');
    site.underConstruction=false;
    r.onBuildingCompleted(site);
    const done=site._engine;
    assert.ok(!done.structure);
    assert.ok([...done.opaque,...done.blended,...done.casters].every(e=>!e.buildHeight));
    assert.ok(done.opaque.some(e=>e.buf===open.buf && e.tex===open.tex));
    assert.ok(!open.tex._twoSided && open.buildHeight>0);
});

test('demolition preserves graded lots and slopes, without retaining grass blockers or leaking between views', () => {
    const {W,R}=load();
    W.GLCore.createMeshBuffers=(_,mesh)=>mesh;
    W.GLCore.createShadowBuffers=(_,mesh)=>mesh;
    const land=W.EngineMesh.settledGround(1000,800), raw=land.bytes.slice();
    let uploads=0;
    land.tiles=[];
    const r=Object.assign(renderer(R),{_footprint:new Map(),_land:land,buildings:[],
        gl:{bindTexture(){},texSubImage2D(){uploads++;}},_tintOf:()=>[1,0,0],_flagTexture:()=>({})});
    const plots=['town_center','house','stable'].map((type,i)=>({
        x:-109+[0,-11,11][i],z:-127,age:'iron',civilization:'roman',type,rotationY:i*Math.PI/2
    }));
    const build=plot=>r.addBuilding({...plot,health:100,maxHealth:100});
    plots.forEach(build);
    r._syncFoundations();
    const town=land.bytes.slice();
    assert.notDeepEqual(town,raw);
    for(const b of r.buildings.slice()) {
        r.removeBuilding(b);
        r._syncFoundations();
        assert.deepEqual(land.bytes,town);
    }
    assert.equal(r.buildings.length,0,'grass and scatter see no buildings');
    build(plots[0]);
    r._syncFoundations();
    assert.equal(uploads,1,'no height texture upload for a loss or identical rebuild');
    assert.equal(r._activePlots.lots.size,3);
    r.entityHidden=()=>true;
    r._syncFoundations();
    assert.deepEqual(land.bytes,raw,'no spectator history in a hidden view');
    r.entityHidden=null;
    r._syncFoundations();
    assert.deepEqual(land.bytes,town);
    r.removeBuilding(r.buildings[0]);
    r.restoreGradedPlots([]);
    r._syncFoundations();
    assert.deepEqual(land.bytes,raw,'rewind before the first building');
    r.restoreGradedPlots(plots);
    r._syncFoundations();
    assert.deepEqual(land.bytes,town,'jump past demolition includes rotated footprints');
    r._resetPlots();
    r._syncFoundations();
    assert.deepEqual(land.bytes,raw);
});

test('every site clears the final building and leaves a front entrance, across ages and civilizations', () => {
    const {W,R}=load(), r=Object.assign(renderer(R,'summer'),{_footprint:new Map(),_tintOf:()=>[1,0,0]});
    W.GLCore.createMeshBuffers=(_,mesh)=>mesh;
    W.GLCore.createShadowBuffers=(_,mesh)=>mesh;
    const B=W.EngineBuildings;
    const cache=new Map();
    function bounds(p) {
        const id=p.kind+JSON.stringify(p.args);
        if (!cache.has(id)) cache.set(id,W.EngineMesh[p.kind](...p.args).positions);
        const vertices=cache.get(id);
        const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
        for(let i=0;i<vertices.length;i+=3) for(let j=0;j<3;j++) {
            const v=p.m[j]*vertices[i]+p.m[4+j]*vertices[i+1]+p.m[8+j]*vertices[i+2]+p.m[12+j];
            lo[j]=Math.min(lo[j],v);
            hi[j]=Math.max(hi[j],v);
        }
        return {lo,hi};
    }
    for (const civ of ['roman','persian','greek','yamato','viking','egyptian','maya'])
        for (const age of ['stone','neolithic','bronze','iron']) for (const type of B.TYPES) {
            const key=[type,age,civ].join('|');
            const parts=B.parts(type,{age,civ});
            const solid=parts.filter(p=>!p.blend && p.tex!=='shadow').map(bounds);
            const left=Math.min(...solid.map(p=>p.lo[0])), right=Math.max(...solid.map(p=>p.hi[0]));
            const back=Math.min(...solid.map(p=>p.lo[2])), front=Math.max(...solid.map(p=>p.hi[2]));
            const frame=B.siteFor(r._meshFootprint(parts,key),age,type);
            const deck=[], poles=[], rails=[];
            for(const p of frame) {
                const {lo,hi}=bounds(p);
                assert.ok(hi[0]<left || lo[0]>right || hi[2]<back || lo[2]>front,key+' overlap '+p.key+' '+[left,right,back,front,lo,hi]);
                if (lo[2]>front && lo[1]<1.8) assert.ok(hi[0]<-1 || lo[0]>1,key+' obstructed entrance '+p.key);
                if (p.kind==='box' && p.args[1]===.13) deck.push(p);
                const squarePost=p.kind==='box' && p.args[0]===.22 && p.args[2]===.22;
                if (squarePost || (p.kind==='cylinder' && p.args[2]>1 && Math.abs(p.m[5])>.99)) {
                    assert.ok(Math.abs(lo[1])<1e-5,key+' floating post');
                    poles.push(p);
                }
                if (p.kind==='box' && p.args[0]===.095) rails.push(p);
                assert.ok(['bark','wood','cloth','thatch','iron'].includes(p.tex),key);
                if (p.tex==='iron') assert.equal(age,'iron',key);
                if (p.tex==='thatch') assert.equal(age,'neolithic',key);
            }
            assert.equal(frame.filter(p=>p.team).length,1,key);
            assert.ok(poles.length>=4,key);
            if (age==='stone' || type==='farm') {
                assert.equal(poles.length,4,key);
                assert.equal(frame.length,age==='stone' ? 5 : 8,key);
                assert.ok(frame.every(p=>bounds(p).hi[1]<1.4),key);
                continue;
            }
            if (age==='neolithic') {
                assert.ok(frame.every(p=>p.team || p.kind==='cylinder'),key);
                const ties=frame.filter(p=>p.tex==='thatch' && p.m[5]===1);
                const crossed=frame.filter(p=>p.tex==='thatch' && p.m[5]<1);
                assert.equal(crossed.length,2*poles.length,key);
                for (const post of poles) {
                    const wraps=ties.filter(p=>p.m[12]===post.m[12] && p.m[14]===post.m[14]);
                    assert.equal(wraps.length,2,key+' missing joint binding');
                }
                const crossbars=frame.filter(p=>p.tex==='bark' && Math.abs(p.m[5])<.001);
                assert.equal(crossbars.length,3,key);
                assert.ok(crossbars.every(p=>bounds(p).hi[0]<left || bounds(p).lo[0]>right ||
                    bounds(p).hi[2]<back),key+' keep the front open');
                continue;
            }
            assert.ok(poles.every(p=>p.kind===(age==='iron'?'box':'cylinder')),key);
            assert.equal(frame.filter(p=>p.tex==='iron').length,age==='iron'?poles.length:0,key);
            assert.equal(deck.length,8,key);
            assert.equal(rails.length,2,key);
            assert.ok(deck.every(p=>p.m[13]===deck[0].m[13]),key+' uneven platform');
            const planks=deck.map(bounds);
            assert.equal(planks.filter(p=>p.hi[0]<left).length,2,key);
            assert.equal(planks.filter(p=>p.lo[0]>right).length,2,key);
            assert.equal(planks.filter(p=>p.hi[2]<back).length,2,key);
            assert.equal(planks.filter(p=>p.lo[2]>front).length,2,key);
            const edge=Math.max(...planks.map(p=>p.hi[2]));
            for (const p of rails) {
                const z=p.m[14]+(deck[0].m[13]-p.m[13])*p.m[6]/p.m[5];
                assert.ok(z>=edge && z-edge<p.args[2]/2,key+' ladder misses deck');
            }
        }
});
