'use strict';
// A rule-based seat that has lost its Town Center (asp67, 1 January 2027: "even the hard one
// does not build a military presence with the remaining resources"). Nothing can be delivered
// without one. In the match of that day a Normal seat stood for an hour with 4480 food, 415
// wood, 100 stone and 20 gold: a Town Center needs 100 gold, and it asked for nothing else.
const test = require('node:test'), assert = require('node:assert/strict');
const { GoldenMatch } = require('./sim/harness.cjs');

const fighters = ai => ai.units.filter(u => u.type !== 'worker' && u.health > 0);
const town = ai => ai.buildings.find(b => b.type === 'town_center');

async function fallen(level, { bank, workers = 6, soldiers = 0, keep = [], rounds = false, foes = 0 }) {
    const m = new GoldenMatch({ seed: 7, hidden: true, normalSpeed: 2 });
    await m.startArena({ seats: [{ civ: 'greek', type: 'ki', level, profile: 'standard' }, { civ: 'persian', type: 'ki', level: 'easy', profile: 'turtle' }], seed: 'bl-1', difficulty: 'easy' });
    const g = m.game, mgr = g.aiManager, [ai, other] = mgr.aiPlayers, old = town(ai), home = { x: old.x, z: old.z };
    mgr.setRounds(rounds);
    ai.age = 'neolithic';
    for (const t of ['house', 'farm', 'barracks']) ai.researchedTechs[t] = true;
    for (const u of ai.units) u.health = 0;
    ai.units.length = 0;
    old.health = 0; ai.buildings.length = 0;
    keep.forEach((type, i) => m.addBuilding(ai, type, home.x + 22 + 12 * i, home.z + 6));
    for (let i = 0; i < workers; i++) m.addUnit(ai, 'worker', home.x + 3 + 2 * i, home.z + 12);
    for (let i = 0; i < soldiers; i++) m.addUnit(ai, 'militia', home.x - 4 - 2 * i, home.z + 12);
    for (let i = 0; i < foes; i++) m.addUnit(other, 'militia', home.x + 2 * i, home.z + 2);   // within the workers' sight
    [ai.resources.food, ai.resources.wood, ai.resources.stone, ai.resources.gold] = bank;
    g.recomputeMaxPopulation(ai);
    ai._provoked = true;
    g.terrain.resources.forEach((r, i) => { if (Math.hypot(r.x - home.x, r.z - home.z) < 130) ai._knownResIdx.add(i); });
    return { m, g, mgr, ai, other, home };
}

for (const rounds of [false, true]) test('with no Town Center and no way to pay one, the store becomes soldiers, and they march' + (rounds ? ' (rounds)' : ' (real time)'), async () => {
    for (const [level, least, most] of [['easy', 3, 3], ['normal', 9, 15], ['hard', 9, 15]]) {
        const { m, mgr, ai, home } = await fallen(level, { bank: [4480, 415, 100, 20], soldiers: 2, rounds });
        let top = 0, far = 0;
        for (let i = 0; i < 16; i++) {
            m.advance(60000);
            if (rounds) { mgr.roundTurn(ai); assert.ok(ai._hand.given.length <= 3, level + ': ' + ai._hand.given.join(', ')); }
            for (const k of ['food', 'wood', 'stone', 'gold']) assert.ok(ai.resources[k] >= 0, level + ' ' + k);
            top = Math.max(top, fighters(ai).length);
            if (ai._lastStand) far = Math.max(far, ...fighters(ai).map(u => Math.hypot(u.x - home.x, u.z - home.z)));
        }
        assert.ok(top >= least && top <= most, level + ' had ' + top + ' soldiers');
        assert.ok(ai.resources.wood < 250, level + ' still holds ' + ai.resources.wood + ' wood');
        assert.ok(far > 80, level + ' stayed at home: ' + Math.round(far));
    }
});

test('a Town Center that can be paid comes before anything else, and the seat grows again', async () => {
    for (const level of ['easy', 'normal', 'hard']) {
        const { m, ai } = await fallen(level, { bank: [700, 500, 150, 150], workers: 5 });
        for (let i = 0; i < 20 && !ai.buildings.length; i++) m.advance(1000);
        assert.equal(ai.buildings[0] && ai.buildings[0].type, 'town_center', level);
        assert.equal(ai.resources.stone, 50, level + ' pays the price of it');
        for (let i = 0; i < 4; i++) m.advance(60000);
        assert.ok(!town(ai).underConstruction, level);
        assert.ok(ai.units.filter(u => u.type === 'worker').length > 5, level + ' trains workers again');
    }
});

test('it is founded out of reach of the enemy standing in the ruins', async () => {
    let founded = 0;
    for (const level of ['easy', 'normal', 'hard']) {
        const { m, mgr, ai, other, home } = await fallen(level, { bank: [700, 500, 150, 150], workers: 5, foes: 6 });
        mgr.setRounds(true); m.advance(50); mgr.roundTurn(ai);
        const site = town(ai);
        if (!site) { assert.equal(ai.resources.gold, 150, level + ' keeps the price while no place is safe'); continue; }
        founded++;
        for (const u of fighters(other)) if (Math.hypot(u.x - home.x, u.z - home.z) < 60)
            assert.ok(Math.hypot(u.x - site.x, u.z - site.z) >= 49, level + ' builds at ' + Math.round(Math.hypot(u.x - site.x, u.z - site.z)));
    }
    assert.equal(founded, 3, 'there is such a place on this map');
});

test('with no worker left the barracks that stands trains all it can', async () => {
    for (const [level, least] of [['easy', 3], ['normal', 4], ['hard', 4]]) {
        const { m, ai } = await fallen(level, { bank: [800, 300, 100, 100], workers: 0, soldiers: 1, keep: ['barracks', 'house'] });
        let top = 0;
        for (let i = 0; i < 10; i++) { m.advance(15000); top = Math.max(top, fighters(ai).length); }
        assert.ok(top >= least, level + ' had ' + top);
    }
});

test('a site whose builder fell gets another one', async () => {
    for (const level of ['easy', 'normal', 'hard']) {
        const { m, mgr, ai } = await fallen(level, { bank: [700, 500, 150, 150], workers: 3, rounds: true });
        m.advance(50); mgr.roundTurn(ai);
        assert.ok(town(ai), level + ' founds one');
        const first = ai.units.find(u => u.buildTarget === town(ai));
        assert.ok(first, level);
        first.health = 0; ai.units.splice(ai.units.indexOf(first), 1);
        m.advance(2000); mgr.roundTurn(ai);
        assert.ok(ai.units.some(u => u.buildTarget === town(ai)), level + ': nobody builds on');
    }
});

test('classic is as it was: it asks for nothing without its Town Center', async () => {
    const { m, ai } = await fallen('classic', { bank: [4480, 415, 100, 20], soldiers: 2 });
    for (let i = 0; i < 4; i++) m.advance(60000);
    assert.deepEqual(['food', 'wood', 'stone', 'gold'].map(k => ai.resources[k]), [4480, 415, 100, 20]);
    assert.equal(ai.buildings.length, 0);
});

// His second match that day: Hard stood with 20 workers and this store for an hour and more.
test('a full store raises more than one barracks, and an army', async () => {
    const { m, mgr, ai } = await fallen('hard', { bank: [6380, 2010, 10, 1060], workers: 20, rounds: true });
    let top = 0, trainers = 0;
    for (let i = 0; i < 12; i++) {
        m.advance(60000); mgr.roundTurn(ai);
        top = Math.max(top, fighters(ai).length);
        trainers = Math.max(trainers, ai.buildings.filter(b => b.type === 'barracks').length);
    }
    assert.ok(trainers >= 2 && trainers <= 3, trainers + ' barracks');
    assert.ok(top >= 9, top + ' soldiers after twelve rounds');
});
