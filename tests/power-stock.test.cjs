// b1567: the power score counted a stock without end. On 29 December 2026 a seat with 33,089
// food, seven workers and six soldiers stood second of four in it, and a quarter of the WAR
// Score is made from it. A stock now counts as far as the price of the dearest Wonder, the
// most there is to pay for anything; recordings from before are corrected from the stock their own states name.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const WarEval = require('../js/eval/ledger.js');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const COUNTED = { food: 4800, wood: 4800, stone: 4250, gold: 2650 };

const score = (() => {
    const m = read('js/ui.js').match(/\r?\n    spectatorPowerScore\(ai\) \{\r?\n([\s\S]*?)\r?\n    \}\r?\n/);
    return new Function('ai', m[1]);
})();
const seat = (resources, { tc = true, soldiers = 6, workers = 7 } = {}) => ({ age: 'iron', resources: { food: 0, wood: 0, stone: 0, gold: 0, ...resources },
    buildings: [{ type: tc ? 'town_center' : 'house' }], units: [...Array(soldiers).fill({ type: 'archer' }), ...Array(workers).fill({ type: 'worker' })] });

test('what counts is the price of the dearest Wonder, in the rules, on the page and in the evaluation', () => {
    const c = vm.createContext({ console });
    vm.runInContext(read('js/civilizations.js') + ';this.C = CIVILIZATIONS', c);
    const wonders = Object.values(c.C).flatMap(v => Object.values(v.uniqueBuildings || {})).filter(b => b && b.cost && b.cost.food >= 4000);
    assert.equal(wonders.length, 7, 'one Wonder for each people');
    for (const k of Object.keys(COUNTED)) assert.equal(Math.max(...wonders.map(w => w.cost[k])), COUNTED[k], k);
    assert.ok(wonders.some(w => Object.keys(COUNTED).every(k => w.cost[k] === COUNTED[k])), 'one Wonder is the dearest in all four');
    assert.deepEqual({ ...WarEval.STOCK_COUNTED }, COUNTED);
    assert.equal(score(seat(COUNTED)) - score(seat({})), 660);
});

test('a hoard beyond it adds nothing, one below it counts as before', () => {
    assert.equal(score(seat({ food: 33089 })), score(seat({ food: 4800 })));
    assert.equal(score(seat({ food: 1000, wood: 500 })) - score(seat({})), 60);
    assert.ok(score(seat({ food: 33089 })) < score(seat({ food: 4800 }, { soldiers: 7 })), 'one more soldier beats any hoard');
    assert.equal(score(seat({ food: 90000 }, { tc: false })), score(seat({ food: 4800 }, { tc: false })));
});

// Two seats, equal but for a hoard of 20,000 food on b from the fifth minute on.
function recording(build, { tc = true, outcome = 'last_standing' } = {}) {
    const l = new WarEval.Ledger(), k = tc ? 1 : 0.15, players = ['w', 'a', 'b'];
    l.add({ type: 'match', build, players: players.map((id, i) => ({ id, seat: i, civ: 'greek', model: id })) });
    const food = t => t < 300 ? 0 : t >= 600 ? 24800 : 4800 + (t - 300) / 300 * 20000;
    for (const t of [0, 300, 600, 900]) for (const id of players) l.add({ playerId: id, turn: t / 300 + 1, parsed: { commands: [] }, outcomes: [],
        state: { clock: { matchSeconds: t }, resources: { food: id === 'b' ? food(t) : 100, wood: 0, stone: 0, gold: 0 },
            friendlyBuildings: [{ type: tc || id !== 'b' ? 'town_center' : 'house', x: 0, z: 0 }] } });
    const samples = [];
    for (let t = 0; t <= 900; t += 5) samples.push({ t, p: { w: { pw: 2000, al: 1 }, a: { pw: 1000, al: 1 }, b: { pw: Math.round((900 + food(t) * 0.04) * k), al: 1 } } });
    const row = (playerId, rank, power, more) => ({ playerId, rank, power, isWinner: rank === 1, alive: true, military: 5, workers: 5, buildings: 5, resources: {}, ...more });
    l.add({ type: 'results', outcome, ranking: [row('w', 1, 2000), row('b', 2, Math.round((900 + 992) * k), { resources: { food: 24800 } }), row('a', 3, 1000)] });
    l.add({ type: 'timeline', samples, ages: [] });
    return l;
}
const pw = (l, t, id = 'b') => l._powers(l.timeline).find(x => x.t === t).p[id].pw;

test('an older recording loses what the hoard gave, between two states in a straight line', () => {
    const l = recording(1565);
    assert.equal(pw(l, 200), 900); assert.equal(pw(l, 300), 1092, 'up to the price it counts');
    assert.equal(pw(l, 450), 1092, 'half way: 14,800 food, of which 4,800 count');
    assert.equal(pw(l, 900), 1092); assert.equal(pw(l, 900, 'a'), 1000, 'nobody else is touched');
    assert.equal(l.timeline.samples[180].p.b.pw, 1892, 'the recording itself stays as it is');
});

test('without a Town Center the hoard had counted at 15 %, and that is what is taken off', () => {
    assert.equal(pw(recording(1565, { tc: false }), 900), 164);
});

test('the place that counts follows, the recorded place and the winner stay', () => {
    const l = recording(1565);
    l.results.ranking.find(r => r.id === 'a').power = 1100;            // ahead of b once the hoard is gone (1092)
    const s = Object.fromEntries(l.profile().seats.map(x => [x.id, x.strategy]));
    assert.deepEqual([s.w.rank, s.b.rank, s.a.rank], [1, 2, 3], 'as recorded');
    assert.deepEqual([s.w.placement, s.b.placement, s.a.placement], [1, 0, 0.5]);
});

test('a recording made with the new score is taken as it is', () => {
    const l = recording(WarEval.STOCK_COUNTED_SINCE);
    assert.equal(l._powers(l.timeline), l.timeline.samples);
    assert.equal(l.profile().seats.find(s => s.id === 'b').strategy.placement, 0.5);
    const none = recording(null);
    assert.equal(none._powers(none.timeline), none.timeline.samples, 'and one that names no build');
});
