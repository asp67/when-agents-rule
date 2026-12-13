const test=require('node:test');
const assert=require('node:assert/strict');
const W=require('../js/eval/ledger.js'), R=require('../js/eval/recap.js');
const price={food:100,wood:100,stone:100,gold:50};
const build=(x=1)=>({action:'build_structure',params:{buildingType:'academy',targetX:x,targetZ:2}});
const send=(from='gold',count=3)=>({action:'assign_workers',params:{from,count,resourceType:'stone',targetX:3,targetZ:-148}});
function turn(n,cmd,code,verdict='ok') {
    return {playerId:'a',turn:n,state:{clock:{matchSeconds:n*10},workers:{gold:0,wood:4},
        resources:{...price,gold:verdict==='ok'?50:10},
        buildings:{buildable:[{type:'academy',cost:price,blockedBy:verdict==='ok'?[]:['cost']}]}},
        parsed:{commands:[cmd]},outcomes:[{action:cmd.action,n:1,code,verdict}]};
}
function read(...records) {
    const ledger=W.createLedger();
    for(const t of records) ledger.add(t);
    return R.retries(ledger.seats.get('a').turns);
}
const first=()=>turn(1,send(),'assignFromEmpty','avoidable');
const second=(n=2)=>turn(n,send('wood',2),'reassigned');
const wait=n=>turn(n,{action:'wait',params:{}},'wait');
test('the same resource and destination can be served by a different group, regardless of prose',()=>{
    const a=first(),b=second(),rows=read(a,b);
    assert.deepEqual(rows[0].next,{name:'stone',from:'wood',count:2,turn:2,ok:true});
    a.parsed.commands[0].params.reason='I fixed everything';
    b.parsed.plan=['Esperar'];b.assistant={content:'Nothing done'};
    assert.deepEqual(read(a,b),rows);
    b.parsed.commands[0].params.resourceType='food';
    assert.equal(read(a,b)[0].next,undefined);
    assert.equal(read({...a,playerId:'a'},{...second(),playerId:'b'})[0].next,undefined);
});
test('a same-code refusal at another site is not a retry and one success cannot resolve two refusals',()=>{
    const blocked=(n,x)=>turn(n,build(x),'cannotAfford','avoidable');
    const r=read(blocked(1,1),blocked(2,2),blocked(3,1),turn(4,build(1),'buildStarted'));
    assert.equal(r.length,3);
    assert.equal(r[0].next.ok,false);
    assert.equal(r[1].next,undefined);
    assert.equal(r[2].next.ok,true);
    assert.deepEqual(r[0].gap,{resource:'gold',available:10,required:50});
});
test('snapshot changes and missing or contradictory evidence cannot become corrections',()=>{
    const a=first();a.state.workers.gold=1;
    assert.deepEqual(read(a,second()),[]);
    const b=second();b.outcomes[0].stale=true;
    assert.equal(read(first(),b,second(3))[0].next,undefined);
    const c=second();c.outcomes[0].n=2;
    assert.equal(read(first(),c)[0].next,undefined);
    const d=second();d.outcomes[0].code='moveUnits';
    assert.equal(read(first(),d)[0].next,undefined);
    const e=turn(1,build(),'cannotAfford','avoidable');delete e.state.resources.gold;
    assert.deepEqual(read(e,turn(2,build(),'buildStarted')),[]);
    assert.equal(read(first(),second(3))[0].next,undefined);
    assert.deepEqual(read(first(),second(1)),[]);
});
test('same-batch outcomes are ambiguous and cannot show a reaction to feedback',()=>{
    const a=first();a.parsed.commands.push(send('wood',2));a.outcomes.push({...second().outcomes[0],n:2});
    assert.deepEqual(read(a,second()),[]);
});
test('a cutoff before calling tools does not consume any of the three following decisions',()=>{
    const cap={...wait(3),parsed:null,outcomes:[],assistant:{finish_reason:'length'}};
    assert.equal(read(first(),wait(2),cap,wait(4),second(5))[0].next.turn,5);
    assert.equal(read(first(),wait(2),wait(3),wait(4),second(5))[0].next,undefined);
});
test('an idle engineer in the original view protects a build from a stale refusal',()=>{
    function stale(action='idle',spent=false){
        const t=turn(1,{action:'build_structure',params:{buildingType:'trebuchet'}},'noEngineer','avoidable');
        t.state.friendlyUnits=[{type:'engineer',healthPct:100,action}];
        if(spent){
            t.parsed.commands.unshift(t.parsed.commands[0]);
            t.outcomes[0].n=2;
            t.outcomes.unshift({action:'build_structure',code:'buildStarted',verdict:'ok',n:1});
        }
        const l=W.createLedger();l.add(t);return l.profile().seats[0].grounding;
    }
    const safe=stale();
    assert.equal(safe.stale,1);
    assert.equal(safe.rated,0);
    assert.equal(stale('building').avoidable,1);
    assert.equal(stale('idle',true).avoidable,1);
});
