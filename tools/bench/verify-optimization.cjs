#!/usr/bin/env node
// Run from a checkout containing the baseline. Only the two changed hot paths
// are substituted. Each tick compares world state and all visibility grids.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createMatch, RULE_FILES, ROOT } = require('./realm.cjs');
const base = process.argv[2] || 'a2fa158';
if (!/^[a-f0-9]{7,40}$/i.test(base)) throw Error('Expected a baseline commit hash');
const fog = 'js/fogofwar.js', position = 'js/simulation/position-rules.js';
const sources = Object.fromEntries(RULE_FILES.map(file => [file,
    fs.readFileSync(path.join(ROOT,file),'utf8').replace(/\r\n/g,'\n')]));
const old = file => execFileSync('git',['show',base+':'+file],{cwd:ROOT,encoding:'utf8'}).replace(/\r\n/g,'\n');
const oldFog = old(fog), oldPosition = old(position);
const versions = [
    ['baseline',{...sources,[fog]:oldFog,[position]:oldPosition}],
    ['vision',{...sources,[position]:oldPosition}],
    ['separation',{...sources,[fog]:oldFog}],
    ['both',sources]
];
const bytes = a => Buffer.from(a.buffer,a.byteOffset,a.byteLength);
async function run(seed) {
    const seats = ['roman','greek','yamato','persian'].map((civ,i)=>{
        const x=i%2?38:-38, z=i>=2?38:-38;
        return {civ,age:'bronze',buildings:[['town_center',x,z]],
            units:Array.from({length:26},(_,j)=>[j%5?'warrior':'scout_cavalry',
                x+(j%10)*.9,z+8+Math.floor(j/10)*1.1])};
    });
    const all=[];
    for (const [label,code] of versions) {
        const m=await createMatch({kind:'board',seed,seats},{sources:code});
        for (const p of m.seats) m.game.setStandingOrder(m.game.openAIAIManager,p,
            p.units.slice(),{x:0,z:0},{mode:'march',formation:'block'});
        m.game.fogOfWar.updateFog();
        all.push({label,m,ms:[]});
    }
    for (let i=0;i<320;i++) {
        // Rotate the timing order. Exclude hashing, byte comparisons and warmup.
        for (let j=0;j<all.length;j++) {
            const {m,ms}=all[(j+i)%all.length], t=performance.now();
            m.advance(50);
            if(i>=40) ms.push(performance.now()-t);
        }
        const baseline=all[0].m, expected=baseline.hash(), ref=baseline.game.fogOfWar;
        assert.equal(ref._seatExplored.size,seats.length);
        for (const {m,label} of all.slice(1)) {
            const why=seed+' '+label+' tick '+i, f=m.game.fogOfWar;
            assert.equal(m.hash(),expected,why);
            assert.ok(bytes(ref.fogGrid).equals(bytes(f.fogGrid)),why+' shared fog');
            assert.equal(f._seatExplored.size,seats.length,why);
            for (const [id,g] of ref._seatExplored)
                assert.ok(bytes(g).equals(bytes(f._seatExplored.get(id))),why+' seat '+id);
        }
    }
    for (const {label,ms} of all) {
        ms.sort((a,b)=>a-b);
        const quantile=q=>+ms[Math.ceil(q*ms.length)-1].toFixed(3);
        console.log(JSON.stringify({base,seed,label,stepsMatched:320,medianMs:quantile(.5),p95Ms:quantile(.95)}));
    }
}
(async()=>{for(const seed of ['stagger','hill']) await run(seed);})().catch(err=>{console.error(err);process.exitCode=1;});
