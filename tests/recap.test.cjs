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
