const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const scope = { window: {} };
vm.createContext(scope);
for (const name of ['math3d', 'mesh', 'buildings']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/engine/' + name + '.js'), 'utf8'), scope);
}
const { EngineMesh: mesh, EngineBuildings: buildings } = scope.window;
const wonders = {
    pyramid:'egyptian', akropolis:'greek', firetemple:'persian', shrine:'yamato',
    colosseum:'roman', longhall:'viking', el_castillo:'maya'
};

function checkFaces({ positions: p, normals: n, indices, uvs }) {
    assert.equal(p.length, n.length);
    assert.equal(uvs.length, p.length / 3 * 2);
    assert.ok([...p, ...n, ...uvs].every(Number.isFinite));
    for (let i=0; i<indices.length; i+=3) {
        const a=indices[i]*3, b=indices[i+1]*3, c=indices[i+2]*3;
        const x=p[b]-p[a], y=p[b+1]-p[a+1], z=p[b+2]-p[a+2];
        const u=p[c]-p[a], v=p[c+1]-p[a+1], w=p[c+2]-p[a+2];
        assert.ok((y*w-z*v)*n[a] + (z*u-x*w)*n[a+1] + (x*v-y*u)*n[a+2] > 0,
            'non-degenerate, front-facing triangle');
    }
}

// A detached bounding box guarantees a floating detail. Intersections still need visual review.
function bounds(m, positions) {
    return [0,1,2].map(axis => {
        let min=Infinity, max=-Infinity;
        for (let i=0; i<positions.length; i+=3) {
            const v=m[axis]*positions[i]+m[axis+4]*positions[i+1]+m[axis+8]*positions[i+2]+m[axis+12];
            min=Math.min(min,v);
            max=Math.max(max,v);
        }
        assert.ok(Number.isFinite(min) && Number.isFinite(max));
        return [min,max];
    });
}

const landmarks = Object.entries(wonders).flatMap(([wonder,civ]) => [
    [wonder,civ,'iron',7000,10],
    ...['stone','neolithic','bronze','iron'].map(age => ['town_center',civ,age,4000,16]),
    ...['stone','neolithic','bronze','iron'].map((age,i) => ['house',civ,age,[650,450,1600,2700][i],16]),
    ...['barracks','archery_range','stable','tower'].flatMap(type =>
        ['stone','neolithic','bronze','iron'].map(age => [type,civ,age,type==='tower'?950:2200,19])),
    ...['stone','neolithic','bronze','iron'].map(age => ['temple',civ,age,2650,18]),
    ...['stone','neolithic','bronze','iron'].map(age => ['academy',civ,age,2650,20]),
    ...['stone','neolithic','bronze','iron'].map((age,i) => ['farm',civ,age,[380,650,4700,7700][i],10])
]);
for (const [type,civ,age,maxTriangles,maxFinishes] of landmarks) {
    test([type,civ,age].join(' ') + ' has supported details, valid faces and bounded geometry', () => {
        const parts = buildings.parts(type,{civ,age}).filter(p => !p.blend);
        const checked = new Set(), finishes = new Set();
        let triangles = 0;
        const boxes = parts.map(p => {
            const shape=mesh[p.kind](...p.args);
            if (['arcade','ringCourse','flame','crops'].includes(p.kind) && !checked.has(p.key)) {
                checkFaces(shape);
                checked.add(p.key);
            }
            triangles += shape.indices.length/3;
            finishes.add(JSON.stringify([p.tex,p.tint,p.team]));
            return bounds(p.m,shape.positions);
        });
        assert.ok(triangles < maxTriangles && finishes.size <= maxFinishes, triangles + ' triangles, ' + finishes.size + ' finishes');
        const grounded = new Set(boxes.filter(b => b[1][0] <= .001));
        let size;
        do {
            size=grounded.size;
            for (const b of boxes) {
                if (grounded.has(b)) continue;
                for (const g of grounded) {
                    if (b.every(([lo,hi],i) => lo<=g[i][1]+.001 && hi>=g[i][0]-.001)) {
                        grounded.add(b);
                        break;
                    }
                }
            }
        } while (grounded.size>size);
        const loose = parts.filter((p,i) => !grounded.has(boxes[i]));
        assert.equal(loose.length,0,loose.slice(0,4).map(p=>p.key+' at '+Array.from(p.m.slice(12,15), v=>v.toFixed(2))).join(' / '));
    });
}

test('projecting portals expose both lamps and the lantern roof covers all four corners', () => {
    for (const civ of ['egyptian','persian']) for (const age of ['bronze','iron']) {
        const parts=buildings.parts('town_center',{civ,age});
        for (const side of [-1,1]) {
            const lamp=buildings.entranceLamp('town_center',age,civ,{},parts,side);
            assert.ok(lamp.light && side*lamp.light[0]>0);
            const faces=parts.filter(p=>p.lampFace && Math.abs(p.m[12]-lamp.mount.x)<=p.args[0]/2);
            assert.ok(faces.length>0);
            assert.ok(faces.every(p=>lamp.mount.z>=p.m[14]+p.args[2]/2-.001));
            if(civ==='persian'){
                const roof=lamp.parts.find(p=>p.kind==='prism');
                const posts=lamp.parts.filter(p=>p.kind==='box' && p.args[1]>.4);
                assert.equal(posts.length,4);
                for(const post of posts) {
                    assert.ok(Math.abs(post.m[12]-roof.m[12])+post.args[0]/2<roof.args[0]/2);
                    assert.ok(Math.abs(post.m[14]-roof.m[14])+post.args[2]/2<roof.args[1]/2);
                    assert.ok(post.m[13]+post.args[1]/2>=roof.m[13]);
                }
            }
        }
    }
});

test('house tones vary by plot without mutating the shared finish or tinting team fabrics', () => {
    const base=Object.freeze([.9,.8,.7]);
    const choices=new Set();
    for(let i=0;i<buildings.YARD_VARIANTS.house;i++){
        const color=buildings.houseTint('rooftile',base,i);
        assert.ok(color.every(Number.isFinite));
        assert.deepEqual(color,buildings.houseTint('rooftile',base,i));
        assert.equal(buildings.houseTint('cloth',base,i),base);
        choices.add(color.join());
    }
    assert.equal(choices.size,buildings.YARD_VARIANTS.house);
    assert.equal(buildings.houseTint('rooftile',base,0),base);
});

test('the Greek exterior stair climbs continuously to the terrace from the ground', () => {
    const parts=buildings.parts('house',{age:'iron',civ:'greek'});
    const treads=parts.filter(p=>p.kind==='box' && p.m[12]>2.5 && !p.visualOnly).sort((a,b)=>a.m[14]-b.m[14]);
    assert.ok(treads.length>=10);
    let z,top=0;
    for(const step of treads){
        const [w,h,d]=step.args;
        assert.ok(w>.65 && Math.abs(step.m[13]-h/2)<.0001);
        assert.ok(h>=top && h-top<.3);
        if(z!==undefined)assert.ok(Math.abs(step.m[14]-d/2-z)<.0001);
        z=step.m[14]+d/2;
        top=h;
    }
    const slab=parts.find(p=>p.kind==='box' && p.args[0]===4.55);
    assert.ok(Math.abs(top-(slab.m[13]+slab.args[1]/2))<.0001);
});

test('domestic props reuse the yard materials and stay out of the early ages', () => {
    for(const civ of Object.values(wonders)) for(let v=0;v<buildings.YARD_VARIANTS.house;v++){
        const key=p=>JSON.stringify([p.tex,p.tint||null]);
        const yard=buildings.settlement('house',civ,{ex:3,ez:3},v);
        const finishes=new Set(yard.parts.map(key));
        for(const age of ['stone','neolithic','bronze','iron']){
            const pieces=[];
            buildings.household(pieces,civ,age,v);
            if(age==='stone'||age==='neolithic')assert.equal(pieces.length,0);
            for(const p of pieces)assert.ok(finishes.has(key(p)),civ+' '+age+' '+key(p));
        }
    }
});

test('Maya military roofs and their fittings use layered palm thatch in the Iron Age', () => {
    for(const type of ['barracks','stable','archery_range','tower']){
        const parts=buildings.parts(type,{civ:'maya',age:'iron'});
        const kind=type==='barracks'||type==='stable'?'prism':'pyramid';
        const roofs=parts.filter(p=>p.kind===kind && p.tex==='thatch' && p.args[0]>1);
        assert.ok(!parts.some(p=>['rooftile','neutralRoof'].includes(p.tex)),type);
        const main=roofs.find(p=>!p.visualOnly);
        assert.ok(main,type);
        const layers=roofs.filter(p=>p.visualOnly && p.m[13]>main.m[13] && p.m[13]<main.m[13]+main.args[2]-.1);
        assert.equal(layers.length,4,type+' has two courses with shaded lower edges');
        assert.ok(layers.every(p=>p.trim && p.args[1]<main.args[1]));
        const roman=buildings.parts(type,{civ:'roman',age:'iron'});
        assert.ok(roman.some(p=>p.kind===kind && p.tex==='rooftile' && !p.visualOnly));
    }
});

test('covered lookouts have an open storey with four supports from the deck to the roof', () => {
    for(const civ of Object.values(wonders)) for(const age of ['bronze','iron']){
        const parts=buildings.parts('tower',{civ,age});
        const roof=parts.find(p=>p.kind==='pyramid' && !p.trim);
        const deck=parts.find(p=>p.kind==='box' && !p.trim && p.args[0]>=3 && p.m[13]>4);
        const floor=deck.m[13]+deck.args[1]/2, ceiling=roof.m[13];
        assert.ok(ceiling-floor>1.3);
        const corners=new Set();
        for(const p of parts.filter(p=>!p.blend)){
            const [x,y,z]=bounds(p.m,mesh[p.kind](...p.args).positions);
            if(y[1]<floor+.001 || y[0]>ceiling-.001)continue;
            assert.ok(x[0]>.7 || x[1]<-.7 || z[0]>.7 || z[1]<-.7, 'clear center of lookout');
            if(y[0]<=floor+.001 && y[1]>=ceiling-.001)
                corners.add([Math.sign(p.m[12]),Math.sign(p.m[14])].join());
        }
        assert.equal(corners.size,4);
    }
});

test('stable lanterns sit on the projecting porch posts and clear the stall doors', () => {
    for(const civ of Object.values(wonders)) for(const age of ['bronze','iron']){
        const parts=buildings.parts('stable',{civ,age});
        const {mount}=buildings.entranceLamp('stable',age,civ,{},parts);
        const post=parts.find(p=>p.lampFace && Math.abs(p.m[12]-mount.x)<.001);
        assert.ok(post && Math.abs(post.m[14]+post.args[2]/2-mount.z)<.001,civ+' '+age);
        assert.ok(mount.z>3 && mount.y<post.args[1]);
    }
});

test('an Iron Age farm has a clear opening between its front gateposts', () => {
    for (const civ of Object.values(wonders)) {
        const parts = buildings.parts('farm', {civ, age:'iron'});
        const posts = new Set();
        for (const p of parts.filter(p => !p.blend)) {
            const [x,y,z] = bounds(p.m, mesh[p.kind](...p.args).positions);
            if (z[1] < 3.4 || z[0] > 3.6 || y[1] <= .25) continue;
            assert.ok(x[0] > .7 || x[1] < -.7, civ + ' clear gate');
            if (y[0] <= .01 && y[1] > 1 && Math.abs(p.m[12]) < 1) posts.add(Math.sign(p.m[12]));
        }
        assert.equal(posts.size, 2);
    }
});

test('older replays use the same academy model under the market name', () => {
    for (const civ of Object.values(wonders)) for (const age of ['stone','neolithic','bronze','iron']) {
        assert.deepEqual(buildings.parts('market',{civ,age}), buildings.parts('academy',{civ,age}), civ+' '+age);
    }
});

test('every temple gains Iron Age details and has a supported lamp in both playable ages', () => {
    for (const civ of Object.values(wonders)) {
        const bronze = buildings.parts('temple', {civ, age:'bronze'});
        const iron = buildings.parts('temple', {civ, age:'iron'});
        assert.ok(iron.filter(p => p.trim).length > bronze.filter(p => p.trim).length, civ);
        for (const [age,parts] of [['bronze',bronze],['iron',iron]]) {
            const {mount} = buildings.entranceLamp('temple',age,civ,{},parts);
            assert.ok(mount && mount.z > 0, civ+' '+age);
            if (civ === 'viking') {
                const post = parts.find(p => p.lampSide === -1);
                assert.equal(mount.x, post.m[12]);
                assert.ok(Math.abs(mount.z - post.m[14] - post.args[2]/2) < .001);
            }
        }
    }
});

test('the Greek temple presents its pediment to the stairs and the Yamato hall sits on its deck', () => {
    for (const age of ['bronze','iron']) {
        const greek = buildings.parts('temple',{civ:'greek',age});
        const roof = greek.find(p => p.kind==='prism' && !p.trim);
        assert.ok(Math.abs(roof.m[2]) > .999, 'ridge runs front to back');
        const door = greek.find(p => p.tex==='bark' && p.kind==='box' && p.m[12]===0);
        assert.ok(door && door.m[14]>1.7 && Math.abs(door.m[13]-door.args[1]/2-.9)<.001);
        const timber = buildings.parts('temple',{civ:'yamato',age})
            .filter(p=>!p.visualOnly && p.tex==='wood' && p.kind==='box' && p.args[2]>2)
            .sort((a,b)=>a.m[13]-b.m[13]);
        const [deck,hall] = timber;
        const floor = deck.m[13]+deck.args[1]/2;
        assert.ok(Math.abs(hall.m[13]-hall.args[1]/2-floor)<.001);
    }
});
