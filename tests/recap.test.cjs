const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const WarEval = require('../js/eval/ledger.js'), recap = require('../js/eval/recap.js');

test('archived recaps use recorded victories, preserve seats and keep unknowns separate from zero', { skip: !fs.existsSync(path.join(__dirname,'../samples/index.json')) }, () => {
    const dir = path.join(__dirname,'../samples');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl'));
    let seen = 0, untested = 0, unrated = 0;
    for (const file of files) {
        const ledger = WarEval.createLedger();
        let results;
        for (const line of fs.readFileSync(path.join(dir,file),'utf8').split(/\r?\n/)) {
            if (line.startsWith('{"type":"results"')) results = JSON.parse(line);
            ledger.addLine(line);
        }
        const data = recap.match(ledger);
        if (!results) { assert.equal(data,null); continue; }
        const winner = results.ranking.find(r=>r.isWinner);
        assert.equal(data.winner?.id,winner?.playerId,file);
        assert.deepEqual(data.seats.map(s=>s.id),ledger.profile().seats.map(s=>s.id));
        for(const s of data.seats){
            if (s.raids === 0) untested++;
            if (!s.rated) { assert.equal(s.rate,null); unrated++; }
            else assert.equal(s.rate,100*s.ok/s.rated);
        }
        if (ledger.match.matchId === 'match-20261205-100537') {
            const raid=data.seats.find(s=>s.seat===2).incidents[0];
            assert.deepEqual(raid.steps.map(s=>[s.turn,s.items[0].kind]),[[57,'attack'],[58,'lost'],[59,'order']]);
            assert.deepEqual(raid.steps[1].items[0].detail,['archery_range']);
            assert.equal(raid.steps[2].items[0].detail,'build_structure');
        }
        if (ledger.match.matchId === 'match-20261205-185945') {
            assert.equal(data.outcome,'wonder');
            assert.equal(data.winner.power,2143);
            assert.equal(data.power.power,2491);
            assert.equal(data.accuracy.ok,167);
            assert.equal(data.accuracy.rated,170);
            assert.equal(data.fast.median,33904);
            assert.ok(data.winner.errors.includes(79));
        }
        seen++;
    }
    assert.ok(seen && untested && unrated);
});

test('missing outcomes and ties cannot declare a winner or single leader',()=>{
    const l=WarEval.createLedger();
    assert.equal(recap.match(l),null);
    l.addLine(JSON.stringify({type:'match',players:[{id:'a',seat:0},{id:'b',seat:1}]}));
    l.addLine(JSON.stringify({type:'results',ranking:[{playerId:'a',rank:1},{playerId:'b',rank:2}]}));
    const d=recap.match(l);
    assert.equal(d.winner,null);
    assert.equal(d.fast,null);
    assert.equal(d.power,null);
});

test('series recap reads recorded place objects and older numeric place lists',()=>{
    const ui={escapeHtml: x=>String(x)};
    for(const places of [[1,3,2],[{rank:1,of:3},{rank:3,of:3},{rank:2,of:3}]]){
        const html=recap.series(ui,{pooled:{models:[{name:'One',matches:3,firsts:1,places}]}});
        assert.match(html,/1 → 3 → 2/);
        assert.doesNotMatch(html,/object Object/);
    }
});

test('head to head uses unique shared rounds and complete pairs for each category',()=>{
    const history=rows=>({history:rows.map(([round,macro,spatial])=>({round,scores:{macro,spatial}}))});
    const result=recap.paired(history([[1,0,20],[2,50,null],[3,40,30],[4,100,90],[4,5,50]]),
        history([[5,100,20],[4,50,40],[2,50,99],[1,60,10]]));
    assert.equal(result.rounds,2);
    assert.deepEqual(result.rows[1],{n:2,values:[25,55],leads:[0,1]});
    assert.deepEqual(result.rows[2],{n:1,values:[20,10],leads:[1,0]});
    assert.deepEqual(result.rows[3].values,[null,null]);
});

test('refusal examples use actual turn numbers and exclude wait orders in the next decision',()=>{
    const s={name:'A',seat:0,id:'a',decisions:3,grounding:{errors:[{turn:2,code:'cannotAfford'},{turn:8,code:'cannotAfford'}]},
        macro:{},spatial:{},tactical:{score:50,episodes:0,judged:true},efficiency:{}};
    const turns=[{turn:8},{turn:2},{turn:5,commands:2,outcomes:[{action:'wait',verdict:'ok'},{action:'explore',verdict:'ok'}]}];
    const data=recap.match({results:{ranking:[]},profile:()=>({seats:[s]}),seats:new Map([['a',{turns}]])});
    assert.equal(data.seats[0].example.count,2);
    assert.equal(data.seats[0].example.next,5);
    assert.equal(data.seats[0].example.accepted,1);
    assert.equal(data.seats[0].scores[3],null);
});

test('the comparison describes observed behaviour and avoids warmup and rounded ties',()=>{
    const ledger=WarEval.createLedger();
    const seat=(name,ok,coverage)=>({name,id:name,decisions:20,grounding:{rated:100,okNonWait:ok},
        efficiency:{},spatial:{maxExplored:coverage},macro:{},tactical:{}});
    const seats=[seat('<A>',95,58),seat('B',98,28.7)];
    ledger.results={ranking:[]};
    ledger.profile=()=>({seats});
    const panel=()=>recap.html({escapeHtml:String},ledger).split('class="wr-all"')[0];
    assert.match(panel(),/Explored more of the map.*58.0% vs 28.7%/);
    assert.match(panel(),/Higher order acceptance rate.*98.0% vs 95.0%/);
    assert.doesNotMatch(panel(),/<A>/);
    seats[0].warmup=true;
    assert.doesNotMatch(panel(),/wr-highlights/);
    seats[0]=seat('A',98,28.71);
    assert.doesNotMatch(panel(),/wr-highlights/);
});

test('round evidence is joined by round and seat, excludes priors, and keeps zeroes',()=>{
    const models=[0,1].map(seat=>({name:'same',history:[2,1].map(round=>({
        round,seat,scores:{grounding:70,macro:seat?50:0,tactical:seat?20:70}
    }))}));
    const matches=[1,2].map(round=>({round,scale:'v4.1',mapSeed:0,seats:[
        {seat:1,decisions:30,civ:'<B>',stats:{rated:120,destroyedEff:2}},
        {seat:0,decisions:30,warmup:round===2,stats:{rated:0,destroyedEff:0,lostEff:0,episodes:0,wonders:0}}
    ]}));
    const pair=recap.paired(...recap.seriesModels(models,matches));
    assert.deepEqual(pair.shared.map(([a])=>a.round),[1,2]);
    assert.equal(pair.rows[0].n,0);
    assert.equal(pair.rows[3].n,0);
    assert.deepEqual(pair.rows[1].values,[0,50]);
    const render=()=>recap.series({escapeHtml:String},{pooled:{models},matches});
    assert.match(render(),/One map seed/);
    assert.match(render(),/#2 &lt;B&gt;/);
    assert.doesNotMatch(render(),/wr-seed/);
    matches[1].mapSeed='<second>';
    assert.match(render(),/class="wr-seed">0</);
    assert.match(render(),/class="wr-seed">&lt;second&gt;</);
    assert.match(render(),/Different map seeds · 2/);
    matches[1].mapSeed=null;
    assert.match(render(),/Seed history incomplete/);
    matches[1].scale='older';
    assert.match(render(),/Different scoring scales/);
    assert.doesNotMatch(render(),/Largest average lead|wr-axis/);
    matches.push(matches[0]);
    assert.equal(recap.paired(...recap.seriesModels(models,matches)).rows[1].n,0);
});

test('full rotation comparisons select recorded difficulty and keep unknown rounds out of subsets',()=>{
    const models=[0,1].map(seat=>({name:'M'+seat,history:[1,2,3,4].map(round=>({
        round,seat,scores:{macro:round*10+seat}
    }))}));
    const matches=['easy','medium','hard',null].map((difficulty,i)=>({round:i+1,difficulty,mapSeed:'olive'}));
    const series=recap.seriesModels(models,matches);
    assert.equal(recap.paired(...series).rounds,4);
    assert.deepEqual(recap.paired(...series,'hard').rows[1].values,[30,31]);
    assert.equal(recap.paired(...series,'medium').rounds,1);
    const render=()=>recap.series({escapeHtml:String},{pooled:{models},matches});
    assert.match(render(),/wr-levels/);
    assert.match(render(),/data-level="hard" aria-pressed="false">Desert/);
    matches.forEach(m=>delete m.difficulty);
    assert.doesNotMatch(render(),/wr-levels/);
});

test('rotation evidence measures paired gaps across maps, without counting seats as independent',()=>{
    const stats=require('../js/eval/season.js');
    const matches=Array.from({length:6},(_,i)=>({
        round:i+1, mapSeed:'map'+Math.floor(i/2), difficulty:'easy', scale:'v4', setupId:'same', comparable:true,
        seats:[{seat:0,decisions:12},{seat:1,decisions:12}]
    }));
    const models=[0,1].map(k=>({name:'P'+k,history:matches.map(({round},i)=>({
        round,seat:(i+k)%2,scores:{macro:k?50:50+[2,14,9,5,12,8][i],spatial:20}
    }))}));
    const evidence=(reverse=false,diff)=> {
        const pair=recap.seriesModels(models,matches);
        if (reverse) pair.reverse();
        return recap.rotationEvidence(recap.paired(...pair,diff),stats);
    };
    const macro=()=>evidence().rows[1];
    assert.deepEqual(macro().gaps,[8,7,10]);
    assert.deepEqual(macro().interval,{n:3,mean:8.3,sd:1.5,lo:4.5,hi:12.1});
    assert.equal(evidence(true).rows[1].interval.lo,-12.1);
    assert.equal(evidence().rows[2].interval,null);
    matches[1].setupId='other';
    assert.equal(macro().interval,null);
    matches[1].setupId='same';
    matches[0].comparable=false;
    assert.equal(macro().interval,null);
    matches[0].comparable=true;
    matches[1].seats[0].warmup=true;
    assert.deepEqual(macro().gaps,[null,7,10]);
    assert.equal(macro().interval,null);
    matches[1].seats[0].warmup=false;
    models[0].history[1].seat=0;
    assert.equal(evidence(),null);
    models[0].history[1].seat=1;
    matches.forEach((m,i)=>{m.mapSeed='one';m.difficulty=['easy','medium','hard'][Math.floor(i/2)]});
    assert.equal(evidence().byMap,false);
    assert.equal(macro().interval,null);
    assert.equal(evidence(false,'easy'),null);
    matches[0].scale='older';
    assert.equal(evidence(),null);
});

test('comparison help identifies the models, scores, map and missing evidence in the displayed order',()=>{
    const models=['Oak <A>','Pine'].map((name,k)=>({name,history:Array.from({length:6},(_,i)=>({
        round:i+1,seat:(i+k)%2,scores:{macro:k?80:60,spatial:k?null:30}
    }))}));
    const matches=Array.from({length:6},(_,i)=>({round:i+1,difficulty:'easy',mapSeed:'Meadow '+Math.floor(i/2),
        seats:[{seat:0,decisions:10},{seat:1,decisions:10}]}));
    const render=()=>recap.series({escapeHtml:s=>String(s).replaceAll('<','&lt;')},{pooled:{models},matches});
    const html=render();
    assert.match(html,/Model A<select/);
    assert.match(html,/Model B<select/);
    assert.match(html,/Pine averaged 80.0 out of 100.*higher in 6 of 6/);
    assert.match(html,/Pine led Oak &lt;A&gt; by 20.0 points.*2 rounds on Meadow 0/);
    assert.match(html,/Pine<\/strong> by 20.0 pts/);
    assert.match(html,/role="button" aria-description="A complete set of scores/);
    assert.doesNotMatch(html,/<A>|aria-description="undefined/);
    models.reverse();
    assert.match(render(),/Pine scored 80.0 and Oak &lt;A&gt; scored 60.0/);
    matches[0].difficulty='hard';
    assert.match(render(),/<button type="button" data-level="" aria-pressed="true">All difficulties<\/button>/);
});

test('four models share one difficulty filter and highlights require comparable rounds',()=>{
    const models=Array.from({length:4},(_,j)=>({name:'Model '+j,history:Array.from({length:12},(_,i)=>({
        round:i+1,seat:(i+j)%4,rank:1+(i+j)%4,scores:{macro:20+10*j+Math.floor(i/4),grounding:70}
    }))}));
    const matches=Array.from({length:12},(_,i)=>({round:i+1,difficulty:['easy','medium','hard'][Math.floor(i/4)],
        scale:'v4',seats:Array.from({length:4},(_,seat)=>({seat,decisions:10}))}));
    const results=difficulty=>recap.groupResults(recap.seriesModels(models,matches),difficulty);
    const {rounds,entries,columns}=results('hard');
    assert.deepEqual(rounds.map(h=>h.round),[9,10,11,12]);
    assert.deepEqual(entries.map(m=>[m.firsts,m.ranked]),[[1,4],[1,4],[1,4],[1,4]]);
    assert.equal(columns[1][3].mean,52);
    assert.deepEqual(columns[1].map(v=>v.mark),['low','','','high']);
    assert.ok(columns[0].every(v=>!v.mark));
    const html=recap.series({escapeHtml:String},{pooled:{models},matches});
    for (const name of ['wr-levels','wr-group','wr-places','wr-choice']) assert.ok(html.includes(name),name);
    models[0].history[9].scores.macro=null;
    assert.ok(results('hard').columns[1].every(v=>!v.mark));
    assert.equal(results('easy').columns[1][3].mark,'high');
    matches[0].scale='older';
    assert.ok(results().columns[1].every(v=>v.mean===null));
});

test('Highest and Lowest go only to a model that stands clear of the next one (b1528)',()=>{
    // rows: a model each, a score a round.
    const marks=(...rows)=>recap.groupResults(rows.map((scores,j)=>({name:'M'+j,turns:9,
        history:scores.map((macro,i)=>({round:i+1,seat:j,rank:j+1,scores:{macro}}))}))).columns[1].map(v=>v.mark);
    // One match: five points or more on the board.
    assert.deepEqual(marks([80],[75]),['high','low']);
    assert.deepEqual(marks([80],[75.1]),['','']);
    // Video 43, two matches: Rules 97.7 against 96.3 is a near tie, Control 66.4 against 33.6 is not.
    assert.deepEqual(marks([99.8,95.6],[94.3,98.3]),['','']);
    assert.deepEqual(marks([60.5,72.3],[39.5,27.7]),['high','low']);
    // The same average lead of ten: steady, or the work of one match.
    assert.deepEqual(marks([70,72,69,71],[60,61,60,61]),['high','low']);
    assert.deepEqual(marks([95,60,62,60],[42,65,67,63]),['','']);
    // Three and four: a near tie at one end leaves the other end alone.
    assert.deepEqual(marks([90],[88],[40]),['','','low']);
    assert.deepEqual(marks([90],[42],[40]),['high','','']);
    assert.deepEqual(marks([50],[91],[70],[30]),['','high','','low']);
    assert.deepEqual(marks([90],[89],[41],[40]),['','','','']);
    assert.deepEqual(marks([70],[70],[70]),['','','']);
    assert.deepEqual(marks([70]),['']);
});

test('series observations follow seat changes and sum opportunities only across the scored pairs',()=>{
    const models=['North','South'].map((name,k)=>({name,history:[0,1,2].map(i=>({
        round:i+1,seat:(i+k)%2,scores:{grounding:82,macro:73,spatial:65,tactical:60,strategy:70}
    }))}));
    const matches=[0,1,2].map(i=>({round:i+1,seats:[0,1].map(k=>({
        seat:(i+k)%2,rank:k+1,decisions:20,stats:{
            rated:i===0?10:90,okNonWait:k===1?10:i===0?8:90,
            idleSum:k===0?1:0,idleTurns:i===0?5:15,
            spatialOrders:8,spatialErrors:k,tacJudged:true,episodes:k?3:0,atOnce:k?1:0,destroyedEff:4
        }
    })).reverse()}));
    matches[2].seats[0].warmup=true;
    const render=()=>recap.series({escapeHtml:String},{pooled:{models},matches});
    const html=render();
    assert.match(html,/98 of 100 orders accepted \(98\.0%\)/);
    assert.match(html,/20 of 100 orders accepted/);
    assert.match(html,/Idle workers · 10\.0% across 20 turns/);
    assert.match(html,/Location errors · 2 .*Orders with a location · 16/);
    assert.match(html,/No raids/);
    assert.match(html,/Responded promptly to 2 of 6 raids/);
    assert.match(html,/Average finish · 1\.0 of 2/);
    models[0].history[1].scores.grounding=null;
    assert.match(render(),/8 of 10 orders accepted/);
    delete matches[0].seats[0].stats.okNonWait;
    matches[0].seats[1].stats.tacJudged=false;
    matches[0].seats[1].stats.idleSum=22;
    assert.doesNotMatch(render(),/wr-observed">[^<]*(orders accepted|raids|Idle workers)/);
    assert.match(render(),/Location errors · 0/);
});

test('incident links follow the actual decisions and only flag missing responses with complete evidence',()=>{
    const s={id:'a',seat:0,decisions:3,grounding:{},macro:{},spatial:{},efficiency:{},
        tactical:{judged:true,list:[{kind:'attack',decision:1,turn:5,decisions:1,what:['<fake>'],outcome:'held'}]}};
    const turns=[5,9,17].map(turn=>({turn,sec:50+turn,commands:1,cmds:[{ok:true}],outcomes:[{verdict:'ok'}]}));
    const other={...s,id:'b',seat:1,tactical:{}};
    const ledger={results:{ranking:[]},profile:()=>({seats:[s,other]}),seats:new Map([['a',{turns}]])};
    const render=()=>recap.html({escapeHtml:String},ledger);
    assert.match(render(),/No matching order in 3 decisions/);
    assert.match(render(),/View turn 17/);
    assert.doesNotMatch(render(),/<fake>/);
    turns[1].outcomes=null;
    assert.doesNotMatch(render(),/No matching order/);
    assert.match(render(),/Incomplete response record/);
    turns.pop();
    turns[1].outcomes=[{verdict:'ok'}];
    assert.doesNotMatch(render(),/No matching order/);
    turns[1].turn=5;
    assert.doesNotMatch(render(),/View turn 5/);
    s.tactical.list=[];
    assert.doesNotMatch(render(),/wr-pressure/);
});

test('standings follow pooled WAR per difficulty after seat rotation, including the correct category cells',()=>{
    const season=require('../js/eval/season.js');
    const matches=['easy','hard'].map((difficulty,i)=>({round:i+1,difficulty,scale:'same',
        seats:['A','B','C'].map((key,j)=>({
            name:key,seriesKey:key,seat:(i+j)%3,rank:j+1,decisions:12,
            scores:{macro:(i?[90,50,20]:[5,55,99])[j]}
        }))
    }));
    const models=season.poolSeries(matches).models.reverse();
    const data=recap.seriesModels(models,matches,season);
    for(const level of [undefined,'easy','hard']){
        const {entries,columns}=recap.groupResults(data,level);
        const expected=season.poolSeries(matches.filter(m=>!level||m.difficulty===level)).models;
        assert.deepEqual(entries.map(m=>m.name),expected.map(m=>m.name));
        assert.deepEqual(entries.map(m=>m.rank),[1,2,3]);
        assert.deepEqual(columns[1].map(cell=>cell.mean),expected.map(m=>m.pooled.macro));
    }
    const before=data.map(m=>m.name);
    assert.equal(recap.groupResults(data,'easy').entries[0].name,'C');
    assert.equal(recap.groupResults(data,'hard').entries[0].name,'A');
    assert.deepEqual(data.map(m=>m.name),before);
});

test('tied scores use placement rating and firsts, exact ties share rank, mixed scales stay unranked',()=>{
    const models=[[1300,2],[1500,1],[1500,1],[1500,0]].map(([plRating,firsts],i)=>({
        name:'Player '+i,pooled:{index:62},plRating,firsts,
        history:[1,2].map(round=>({round,seat:i,scores:{macro:20+i}}))
    }));
    const rows=(scale)=>recap.groupResults(recap.seriesModels(models,[{round:1,scale:'v1'},{round:2,scale}])).entries;
    const entries=rows('v1');
    assert.deepEqual(entries.map(m=>[m.name,m.rank]),[['Player 1',1],['Player 2',1],['Player 3',3],['Player 0',4]]);
    assert.ok(entries[0].tied && entries[1].tied && !entries[2].tied);
    assert.ok(rows('v2').every(m=>!m.rank));
    models[1].history.pop();
    assert.equal(rows('v1').find(m=>m.name==='Player 1').rank,undefined);
});

test('podium markers use the shared rank even when a tie skips a medal',()=>{
    const models=[70,90,90,45].map((index,seat)=>({name:'Model '+seat,pooled:{index},
        history:[{round:1,seat,scores:{macro:index}}]}));
    const html=recap.series({escapeHtml:String},{pooled:{models}});
    assert.deepEqual([...html.matchAll(/class="wr-rank rank-(\d+)"/g)].map(m=>m[1]),['1','1','3','4']);
});

test('stratified 2x2x2 rotations (fresh seed + civ/seat swap per difficulty) produce balanced blocks and natural wins',()=>{
    const stats=require('../js/eval/season.js');
    const blocks=[['easy','seed-e',['greek','maya'],'setup-e'], ['medium','seed-m',['roman','persian'],'setup-m'], ['hard','seed-h',['egyptian','viking'],'setup-h']];
    const matches=[], histA=[], histB=[];
    let round=0;
    for (const [difficulty,mapSeed,civs,setupId] of blocks) {
        for (let swap=0; swap<2; swap++) {
            round++;
            const aSeat=swap, bSeat=1-swap;
            // Model A wins 4 of 6 naturally (2-0 on easy, 1-1 on medium, 1-1 on hard) despite lower Match Profile index!
            const aWon=(difficulty==='easy') || swap===0;
            matches.push({
                round, difficulty, mapSeed, scale:'v4.3', setupId, comparable:true, outcome:'last_standing',
                seats:[
                    {seat:aSeat, civ:civs[aSeat], rank:aWon?1:2, winner:aWon, decisions:20, scores:{index:51.3}},
                    {seat:bSeat, civ:civs[bSeat], rank:aWon?2:1, winner:!aWon, decisions:20, scores:{index:58.4}}
                ]
            });
            histA.push({round, seat:aSeat, civ:civs[aSeat], rank:aWon?1:2, index:51.3, scores:{grounding:20, macro:70, spatial:40, tactical:65, strategy:70}});
            histB.push({round, seat:bSeat, civ:civs[bSeat], rank:aWon?2:1, index:58.4, scores:{grounding:90, macro:72, spatial:45, tactical:45, strategy:40}});
        }
    }
    const models=[{name:'Qwen',history:histA},{name:'Inkling',history:histB}];
    const pair=recap.paired(...recap.seriesModels(models,matches));
    const ev=recap.rotationEvidence(pair,stats);
    assert.ok(ev);
    assert.equal(ev.byMap,false);
    assert.equal(ev.stratified,true);
    assert.equal(ev.worlds,3);
    assert.equal(ev.blocks.length,3);
    assert.ok(ev.blocks.every(b=>b.complete));
    assert.deepEqual(ev.outcomes.wins,[4,2,0]);
    assert.deepEqual(ev.outcomes.gaps,[100,0,0]);
    const html=recap.series({escapeHtml:String},{pooled:{models},matches});
    assert.match(html,/Summer · seed-e/);
    assert.match(html,/Winter · seed-m/);
    assert.match(html,/Desert · seed-h/);
    assert.match(html,/Natural wins/);
    assert.match(html,/3 balanced worlds \(6 games, seat & civ swapped per difficulty\)/);
    assert.match(html,/wr-callout.*Qwen won on the board despite a lower Match Profile \(51\.3 vs 58\.4\)/);
});

test('single match recap surfaces a callout when the natural winner had a lower Match Profile index',()=>{
    const mk=(id,seat,name,rank,winner,index)=>({
        id, seat, name, civ:'maya', decisions:20, warmup:false,
        grounding:{rated:10,okNonWait:winner?1:9,score:winner?0.1:90.3},
        macro:{score:70,idleTurns:10,avgIdle:0.1},
        spatial:{score:33,maxExplored:40},
        tactical:{judged:true,episodes:1,atOnce:1,battles:3,score:winner?71:33,list:[]},
        strategy:{score:winner?72:27,leadShare:0.5,ages:[]},
        efficiency:{latencyMs:{median:4000,p90:8000},outputPerValidOrder:120},
        index:{value:index,of:5,parts:5}
    });
    const ledger={
        match:{matchId:'m1',build:1428},
        results:{outcome:'last_standing',ranking:[{id:'a',rank:1,winner:true,power:600},{id:'b',rank:2,winner:false,power:300}]},
        profile:()=>({scale:'v4.3',seats:[mk('a',0,'Qwen',1,true,51.3),mk('b',1,'Inkling',2,false,52.4)]}),
        seats:new Map()
    };
    const html=recap.html({escapeHtml:String},ledger);
    assert.match(html,/wr-callout.*Qwen won on the board despite a lower Match Profile \(51\.3 vs 52\.4\)/);
});

test('saved comparison HTML includes Scores & costs board (SVGs, styles, safe attrs) and wires its tab',()=>{
    const reportMod=require('../js/eval/recap-report.js');
    // Minimal DOM stub sufficient to exercise snapshot(), recapCSS(), report() and installViews()
    const escAttr=v=>String(v).replace(/&/g,'&amp;').replace(/"/g,'&quot;');
    const escText=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const camelToKebab=k=>k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase());
    class StyleStub {
        constructor(init={}){
            this._vars=new Map();
            this._props=new Map();
            for (const [k,v] of Object.entries(init)) {
                if (k.startsWith('--')) this._vars.set(k,String(v));
                else this._props.set(k,String(v));
            }
            return new Proxy(this,{
                get:(t,p)=>p in t ? t[p] : (t._props.get(String(p)) || ''),
                set:(t,p,v)=>{ if (p in t) t[p]=v; else t._props.set(String(p),String(v)); return true; }
            });
        }
        getPropertyValue(k){ return this._vars.get(k) || ''; }
        setProperty(k,v){ this._vars.set(k,String(v)); }
        toCss(){
            const out=[];
            for (const [k,v] of this._vars) out.push(`${k}:${v}`);
            for (const [k,v] of this._props) out.push(`${camelToKebab(k)}:${v}`);
            return out.join(';');
        }
    }
    class TextStub {
        constructor(data){ this.nodeType=3; this.data=String(data); }
        get outerHTML(){ return escText(this.data); }
        get textContent(){ return this.data; }
    }
    class ElStub {
        constructor(tag,attrs={},style={},ns=null){
            this.nodeType=1;
            this.localName=tag.toLowerCase();
            this.ns=ns;
            this.attrs=new Map(Object.entries(attrs).map(([k,v])=>[k,String(v)]));
            this.style=new StyleStub(style);
            this.childNodes=[];
            this.parentNode=null;
            this.ownerDocument=null;
            this.dataset=new Proxy({},{
                get:(_,p)=>this.attrs.get('data-'+camelToKebab(String(p))),
                set:(_,p,v)=>{ this.attrs.set('data-'+camelToKebab(String(p)),String(v)); return true; }
            });
        }
        get className(){ return this.attrs.get('class') || ''; }
        set className(v){ this.attrs.set('class',String(v)); }
        get id(){ return this.attrs.get('id') || ''; }
        set id(v){ this.attrs.set('id',String(v)); }
        get textContent(){ return this.childNodes.map(c=>c.textContent).join(''); }
        set textContent(v){ this.childNodes=[new TextStub(v)]; }
        getAttribute(k){ return this.attrs.has(k) ? this.attrs.get(k) : null; }
        setAttribute(k,v){ this.attrs.set(k,String(v)); }
        hasAttribute(k){ return this.attrs.has(k); }
        toggleAttribute(k,force){
            const on=force===undefined ? !this.attrs.has(k) : !!force;
            if (on) this.attrs.set(k,''); else this.attrs.delete(k);
            return on;
        }
        append(...nodes){ for (const n of nodes){ n.parentNode=this; n.ownerDocument=this.ownerDocument; this.childNodes.push(n); } }
        prepend(...nodes){ for (const n of nodes.reverse()){ n.parentNode=this; n.ownerDocument=this.ownerDocument; this.childNodes.unshift(n); } }
        before(node){
            const i=this.parentNode.childNodes.indexOf(this);
            node.parentNode=this.parentNode; node.ownerDocument=this.ownerDocument;
            this.parentNode.childNodes.splice(i,0,node);
        }
        remove(){
            if (!this.parentNode) return;
            const i=this.parentNode.childNodes.indexOf(this);
            if (i>=0) this.parentNode.childNodes.splice(i,1);
        }
        matches(sel){
            sel=sel.trim();
            if (sel.startsWith(':scope > ')) sel=sel.slice(9).trim();
            const isMatch=sel.match(/^:is\((.+)\)$/);
            if (isMatch) return isMatch[1].split(',').some(sub=>this.matches(sub.trim()));
            return sel.split(',').some(part=>{
                part=part.trim();
                if (!part) return false;
                if (part==='button[data-turn]') return this.localName==='button' && this.hasAttribute('data-turn');
                if (part.startsWith('#')) return this.id===part.slice(1);
                if (part.startsWith('.')) return this.className.split(/\s+/).includes(part.slice(1));
                return this.localName===part;
            });
        }
        closest(sel){
            let cur=this;
            while (cur) { if (cur.nodeType===1 && cur.matches(sel)) return cur; cur=cur.parentNode; }
            return null;
        }
        querySelectorAll(sel){
            if (sel.startsWith(':scope > ')) {
                const sub=sel.slice(9).trim();
                return this.childNodes.filter(c=>c.nodeType===1 && c.matches(sub));
            }
            const out=[];
            const walk=n=>{ for (const c of n.childNodes){ if (c.nodeType===1){ if (c.matches(sel)) out.push(c); walk(c); } } };
            walk(this);
            return out;
        }
        querySelector(sel){ return this.querySelectorAll(sel)[0] || null; }
        get outerHTML(){
            const attrs=[];
            for (const [k,v] of this.attrs) attrs.push(`${k}="${escAttr(v)}"`);
            const css=this.style.toCss();
            if (css) attrs.push(`style="${escAttr(css)}"`);
            const open=`<${this.localName}${attrs.length?' '+attrs.join(' '):''}>`;
            return `${open}${this.childNodes.map(c=>c.outerHTML).join('')}</${this.localName}>`;
        }
    }
    const doc={
        location:{hash:''},
        styleSheets:[{
            href:'http://localhost:8080/css/styles.css?v=1461',
            cssRules:[
                {selectorText:'.bb',cssText:'.bb { display: flex; flex-direction: column; }'},
                {selectorText:'.bg-chart.bb-game',cssText:'.bg-chart.bb-game { height: 108px; }'},
                {selectorText:'.bb-err-chip.is-bad',cssText:'.bb-err-chip.is-bad { color: #ff9aa8; }'},
                {selectorText:'.unrelated-rule',cssText:'.unrelated-rule { display: none; }'}
            ]
        }],
        createTextNode:s=>new TextStub(s),
        createElement:tag=>{ const e=new ElStub(tag); e.ownerDocument=doc; return e; },
        createElementNS:(ns,tag)=>{ const e=new ElStub(tag,{},{},ns); e.ownerDocument=doc; return e; }
    };
    const mk=(tag,attrs,style,children=[],ns=null)=>{
        const e=new ElStub(tag,attrs,style,ns);
        e.ownerDocument=doc;
        for (const c of children) e.append(typeof c==='string'?new TextStub(c):c);
        return e;
    };

    // Build a .bf-body containing .war-recap + hidden .bb (simulating Save clicked while on Standings tab)
    const section=mk('section',{class:'war-recap'},{},[
        mk('div',{class:'wr-save'},{},[mk('button',{class:'wr-download','data-context':'Series · 4/4 matches'})]),
        mk('h3',{}, {},['Series recap']),
        mk('div',{class:'wr-duel','data-series':'1'},{},[
            mk('div',{class:'wr-overview'},{},['Standings']),
            mk('div',{class:'wr-pick'},{},[
                mk('span',{class:'wr-choice'},{},['Alpha']),
                mk('span',{class:'wr-choice'},{},['Beta'])
            ]),
            mk('div',{class:'wr-panel'},{},[mk('div',{class:'wr-scores'},{},['Overview'])])
        ])
    ]);
    const bb=mk('div',{class:'bb','data-wr-away':''},{'--n':'2'},[
        mk('div',{class:'bb-row bb-head'},{},[
            mk('div',{class:'bb-lab'}),
            mk('div',{class:'bb-col'},{'--civ':'#4ecdc4'},[
                mk('span',{class:'team-dot'},{backgroundColor:'#4ecdc4'}),
                mk('svg',{class:'team-dot',viewBox:'0 0 24 24',fill:'#4ecdc4'},{width:'24px',height:'24px'},[
                    mk('path',{d:'M12 2L22 12L12 22Z'},{},[],'http://www.w3.org/2000/svg')
                ],'http://www.w3.org/2000/svg'),
                mk('span',{}, {},['Alpha']),
                mk('em',{class:'bf-kind is-raw'},{},['Raw model'])
            ])
        ]),
        mk('div',{class:'bb-row bb-graph'},{},[
            mk('div',{class:'bb-lab'},{},[mk('span',{class:'bb-keys'},{},[mk('i',{},{backgroundColor:'#f3d27a'}),'WAR Score'])]),
            mk('div',{class:'bb-col'},{'--civ':'#4ecdc4'},[
                mk('svg',{class:'bg-chart bb-game',viewBox:'0 0 320 108',preserveAspectRatio:'none','aria-hidden':'true'},{},[
                    mk('path',{d:'M10 80L310 20',fill:'none',stroke:'#4ecdc4','stroke-width':'2','vector-effect':'non-scaling-stroke'},{},[],'http://www.w3.org/2000/svg'),
                    mk('circle',{cx:'10',cy:'80',r:'2.4',fill:'#4ecdc4'},{},[],'http://www.w3.org/2000/svg')
                ],'http://www.w3.org/2000/svg'),
                mk('div',{class:'bt-strip'},{},[
                    mk('i',{class:'is-loop',title:'Loop turn 12',onclick:'alert(1)'},{left:'25.0%',width:'4.0%'})
                ]),
                mk('em',{},{},[mk('i',{class:'res-ink res-ink-civ_persian',role:'img',title:'Persians'}), mk('i',{class:'res-ink res-ink-gold','aria-hidden':'true'})])
            ])
        ])
    ]);
    const board=mk('div',{class:'bf-body'},{},[section,bb]);

    const {html,filename}=reportMod.report(section,{
        lang:'en', turn:'Turn', pressure:'Pressure',
        installHelp:()=>{},
        installViews:recap.installViews
    });
    assert.equal(filename,'war-series-Alpha-Beta.html');
    assert.match(html,/\.bb \{ display: flex/);
    assert.match(html,/\.bg-chart\.bb-game \{ height: 108px/);
    assert.match(html,/\.bb-err-chip\.is-bad/);
    assert.doesNotMatch(html,/unrelated-rule/);
    const mainHtml=html.match(/<main>[\s\S]*<\/main>/)[0];
    assert.match(mainHtml,/<div class="bb" style="--n:2">/);
    assert.match(mainHtml,/<em>Persians<i class="res-ink res-ink-gold"/);   // a lone sign is written out: its picture stays behind
    assert.doesNotMatch(mainHtml,/data-wr-away/);
    assert.match(html,/style="--civ:#4ecdc4"/);
    assert.match(html,/class="team-dot" style="background-color:#4ecdc4"/);
    assert.match(html,/<svg class="team-dot" viewBox="0 0 24 24" fill="#4ecdc4" style="width:24px;height:24px">/);
    assert.match(html,/<svg class="bg-chart bb-game" viewBox="0 0 320 108" preserveAspectRatio="none" aria-hidden="true">/);
    assert.match(html,/<path d="M10 80L310 20" fill="none" stroke="#4ecdc4" stroke-width="2" vector-effect="non-scaling-stroke">/);
    assert.match(mainHtml,/<circle fill="#4ecdc4" cx="10" cy="80" r="2\.4">/);
    assert.match(mainHtml,/<i class="is-loop" title="Loop turn 12" style="width:4\.0%;left:25\.0%">/);
    assert.doesNotMatch(mainHtml,/onclick|alert\(1\)/);

    // Verify standalone installViews discovers sibling .bb under <main> and puts scores & costs under the scoreboard
    const main=mk('main',{}, {},[
        mk('section',{class:'war-recap'},{},[
            mk('h3',{}, {},['Series recap']),
            mk('div',{class:'wr-duel','data-series':'1'},{},[
                mk('div',{class:'wr-overview'},{},['Standings']),
                mk('div',{class:'wr-panel'},{},[mk('div',{class:'wr-scores'},{},['Overview'])])
            ]),
            mk('div',{class:'wr-compare'},{},['Charts'])
        ]),
        mk('div',{class:'bb'},{'--n':'2'},['Metrics board'])
    ]);
    const stSection=main.childNodes[0], stBb=main.childNodes[1];
    recap.installViews(stSection,'en');
    const navButtons=stSection.querySelector('.wr-nav').childNodes;
    assert.deepEqual(navButtons.map(b=>b.textContent),['Overview','Head to head']);
    const away=()=>['.wr-overview','.wr-compare','.wr-costs','.wr-scores'].map(q=>stSection.querySelector(q).hasAttribute('data-wr-away'));
    assert.deepEqual(away(),[false,false,false,true],'one page: scoreboard, charts, scores and costs');
    assert.equal(stBb.hasAttribute('data-wr-away'),false);
    assert.equal(stSection.querySelector('.wr-costs').textContent,'Scores & costs');
    stSection.querySelector('.wr-nav').getBoundingClientRect=()=>({top:0});
    navButtons[1].onclick();
    assert.deepEqual(away(),[true,true,true,false]);
    assert.equal(stBb.hasAttribute('data-wr-away'),true);

    // Verify Match Summary (#summaryProfile) prefers full .bb board when metricsHtml is supplied, and falls back to .bm otherwise
    const sumSec=mk('section',{class:'war-recap'},{},[
        mk('div',{class:'wr-save'},{},[mk('button',{class:'wr-download','data-context':'Match 1'})]),
        mk('div',{class:'wr-duel','data-series':'0'},{},[
            mk('div',{class:'wr-pick'},{},[mk('span',{class:'wr-choice'},{},['A']),mk('span',{class:'wr-choice'},{},['B'])]),
            mk('div',{class:'wr-panel'},{},[mk('div',{class:'wr-scores'},{},['Overview'])])
        ])
    ]);
    const sumWrap=mk('div',{id:'summaryProfile'},{},[
        sumSec,
        mk('div',{class:'bench-head'},{},['Match Profile']),
        mk('table',{class:'bm'},{},[mk('tbody',{}, {},[mk('tr',{}, {},[mk('td',{class:'bm-cell',onclick:'bad()'},{},[mk('i',{class:'bm-bar'},{},[mk('u',{},{width:'75%',backgroundColor:'#4ecdc4'})])])])])]),
        mk('p',{class:'summary-profile-note'},{},['Note'])
    ]);
    const sumOut=reportMod.report(sumSec,{lang:'de',turn:'Zug',pressure:'Druck',installHelp:()=>{},installViews:recap.installViews});
    const sumMain=sumOut.html.match(/<main>[\s\S]*<\/main>/)[0];
    assert.match(sumMain,/<div class="wr-metrics">.*class="bench-head".*class="bm".*width:75%;background-color:#4ecdc4.*class="summary-profile-note"/);
    assert.doesNotMatch(sumMain,/onclick|bad\(\)/);

    // When full .bb metricsHtml is passed (from Match Summary Save button), it replaces the tiny .bm table with the full board
    const origCreate=doc.createElement;
    doc.createElement=tag=>{
        const el=origCreate(tag);
        Object.defineProperty(el,'innerHTML',{
            set(val){ if (String(val).includes('class="bb"')) el.append(bb); }
        });
        return el;
    };
    const sumFull=reportMod.report(sumSec,{lang:'en',turn:'Turn',pressure:'Pressure',installHelp:()=>{},installViews:recap.installViews,metricsHtml:'<div class="bb"></div>'});
    doc.createElement=origCreate;
    const sumFullMain=sumFull.html.match(/<main>[\s\S]*<\/main>/)[0];
    assert.match(sumFullMain,/<div class="bb" style="--n:2">.*bg-chart bb-game.*bt-strip/);
    assert.doesNotMatch(sumFullMain,/class="bm"|onclick|alert\(1\)/);
});
