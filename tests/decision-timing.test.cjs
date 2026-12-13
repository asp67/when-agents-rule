const test=require('node:test');
const assert=require('node:assert/strict');
const WarEval=require('../js/eval/ledger.js');
const {advancement}=require('../js/eval/recap.js');

function fixture() {
    const turn=(n,age,commands=[],outcomes=[])=>({
        playerId:'a',turn:n,state:{clock:{matchSeconds:10*n},
            epoch:{currentEpoch:age,nextEpoch:age==='bronze'?'iron':null,upgradeInProgress:null,
                nextEpochCost:{food:100,wood:50,stone:10,gold:10}},
            resources:{food:5000,wood:80,stone:20,gold:10},
            units:{blocked:{barracks:{iron:[{id:'champion',blockedBy:['age']}]}}}},
        parsed:{commands},outcomes
    });
    const upgrade={action:'upgrade_age',params:{}};
    const train=unitType=>({action:'train_unit',params:{unitType}});
    const verdict=(n,action,code,verdict='ok')=>({n,action,code,verdict});
    const first=turn(1,'bronze');
    first.state.resources.gold=9; // Total wealth cannot stand in for one missing resource.
    const order=turn(2,'bronze',[upgrade,train('champion')],[
        verdict(1,'upgrade_age','ageUpStarted'),verdict(2,'train_unit','unitNeedsAge','avoidable')]);
    const busy=turn(3,'bronze',[train('worker')],[verdict(1,'train_unit','trainUnit')]);
    busy.state.epoch.upgradeInProgress={targetEpoch:'iron',progressPercent:20};
    const result=turn(4,'iron',[train('champion')],[verdict(1,'train_unit','trainUnit')]);
    result.state.units.blocked={};
    return [first,order,busy,result];
}
function read(frames,timeline=[{age:'iron',sec:37}]) {
    const ledger=WarEval.createLedger();
    for(const frame of frames) ledger.add(frame);
    return advancement(ledger.seats.get('a').turns,timeline);
}

test('distinguish funding, acceptance, arrival and what the next snapshot actually showed',()=>{
    const frames=fixture(), [p]=read(frames);
    assert.deepEqual(p.ready,{turn:2,sec:20,budget:[[5000,100],[80,50],[20,10],[10,10]]});
    assert.equal(p.order.turn,2);
    assert.equal(p.arrival,37);
    assert.equal(p.seen.sec,40);
    assert.deepEqual(p.blocked,{unit:'champion',at:{turn:2,sec:20},underway:{turn:3,sec:30,percent:20},retry:{turn:4,sec:40}});
    frames[0].state.resources.gold=10;
    assert.equal(read(frames)[0].ready.turn,1);
    delete frames[0].state.resources.gold;
    assert.equal(read(frames)[0].ready,null);
    assert.equal(read(frames,[])[0].arrival,null);
    assert.deepEqual(read(frames.slice(0,3),[]),[]);
});

test('same prose is irrelevant, including a false declaration of success',()=>{
    const frames=fixture(), expected=read(frames);
    for(const frame of frames){
        frame.parsed.plan='I will never upgrade. The unit is already trained.';
        for(const c of frame.parsed.commands) c.params.reason='Research succeeded. Build a farm.';
    }
    assert.deepEqual(read(frames),expected);
    frames[1].outcomes[0].verdict='avoidable';
    assert.deepEqual(read(frames),[]);
});

test('a different unit, an unconfirmed outcome, or another seat cannot establish recovery',()=>{
    for(const edit of [
        f=>f.parsed.commands[0].params.unitType='worker',
        f=>f.outcomes[0].verdict='contended',
        f=>f.outcomes[0].action='move_units',
        f=>f.outcomes[0].n=2,
        f=>f.outcomes=[],
        f=>f.playerId='b'
    ]){
        const frames=fixture();
        edit(frames[3]);
        assert.equal(read(frames)[0].blocked.retry,null);
    }
});

test('an age mistake requires a matching prerequisite, slot, refusal and prior start',()=>{
    for(const edit of [
        f=>f.state.units.blocked={},
        f=>f.state.units.blocked.barracks.iron[0].blockedBy=['cost'],
        f=>f.state.units.trainable={barracks:{iron:[{id:'champion'}]}},
        f=>f.outcomes[1].verdict='contended',
        f=>f.outcomes[1].stale=true,
        f=>f.outcomes[1].code='trainerBusy',
        f=>f.outcomes[1].n=1,
        f=>{f.parsed.commands.reverse();f.outcomes.reverse().forEach((o,j)=>o.n=j+1);}
    ]){
        const frames=fixture();
        edit(frames[1]);
        assert.equal(read(frames)[0]?.blocked,undefined);
    }
});

test('conflicting clocks and duplicate decisions are excluded, gaps hide first affordability',()=>{
    const frames=fixture();
    assert.deepEqual(read(frames,[{age:'iron',sec:45}]),[]);
    assert.deepEqual(read(frames,[{age:'iron',sec:25}]),[]);
    assert.deepEqual(read([...frames,frames[3]]),[]);
    assert.equal(read(frames.slice(1))[0].ready,null);
    frames[1].state.clock.matchSeconds=2;
    assert.deepEqual(read(frames),[]);
});

test('a provider cutoff before a tool call is neither a wait nor an age decision',()=>{
    for(const reason of ['length','max_tokens','MAX_TOKENS']){
        const frames=fixture(), l=WarEval.createLedger();
        const t=frames[0];
        t.state.resources.gold=10;
        t.assistant={finish_reason:reason};
        t.parsed={noAction:true};
        l.add(t);
        const s=l.profile().seats[0];
        assert.equal(s.macro.cutoffs,1);
        assert.equal(s.macro.batch.total,0);
        assert.equal(s.macro.oppSum,0);
        assert.equal(s.macro.passiveWaits,0);
        assert.equal(l.trace('a').counts.passive,0);
        assert.equal(s.grounding.score,null);
        const [p]=read(frames);
        assert.equal(p.ready.turn,2);
        assert.deepEqual(p.excluded,[{turn:1,sec:10}]);
        assert.equal(p.arrival,37);
        t.assistant.finish_reason='stop';
        t.parsed={plan:['step'],commands:[]};
        const [planned]=read(frames);
        assert.equal(planned.ready.turn,1);
        assert.deepEqual(planned.plans,[{turn:1,sec:10}]);
        assert.deepEqual(planned.excluded,[]);
    }
});

test('a high token count alone never proves truncation and the cap cannot erase an actual order',()=>{
    const [frame,order]=fixture(), l=WarEval.createLedger();
    frame.state.resources.gold=10;
    frame.request={maxTokens:8192};frame.tokens={completion:8192};
    l.add(frame);
    order.assistant={finish_reason:'length'};
    l.add(order);
    const s=l.profile().seats[0];
    assert.equal(s.macro.cutoffs,0);
    assert.equal(s.macro.passiveWaits,1);
    assert.equal(s.grounding.avoidable,1);
    assert.equal(s.grounding.ok,1);
});

test('world drift and spending the same resources twice are distinct, regardless of latency',()=>{
    for(const latencyMs of [500,180000]){
        const t=fixture()[1];
        t.latencyMs=latencyMs;
        t.parsed.commands=[{action:'upgrade_age',params:{}}];
        t.outcomes=[{n:1,action:'upgrade_age',code:'cannotAfford',verdict:'avoidable'}];
        const l=WarEval.createLedger();l.add(t);
        const s=l.profile().seats[0];
        assert.equal(s.grounding.stale,1);
        assert.equal(s.grounding.rated,0);
        assert.equal(s.grounding.score,null);
        assert.equal(s.macro.oppSum,0);
        assert.equal(s.macro.prodUsedSum,0);
        assert.equal(l.trace('a').marks.length,0);
        t.state.units.trainable={town_center:{stone:[{id:'worker',cost:{food:50,wood:50,stone:0,gold:0}}]}};
        t.parsed.commands.unshift({action:'train_unit',params:{unitType:'worker'}});
        t.outcomes[0].n=2;
        t.outcomes.unshift({n:1,action:'train_unit',verdict:'ok',code:'trainUnit'});
        const other=WarEval.createLedger();other.add(t);
        const g=other.profile().seats[0].grounding;
        assert.equal(g.stale,0);
        assert.equal(g.avoidable,1);
        assert.equal(g.rated,2);
    }
});
