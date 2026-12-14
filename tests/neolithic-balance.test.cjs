// Build 1417: Persia won every recorded and scripted Neolithic match. Its archer and its
// free gathering came down, and Egypt's bow line became the slinger's.
const test = require('node:test'), assert = require('node:assert/strict');
const { createMatch } = require('../tools/bench/realm.cjs');

async function arena() {
    const m = await createMatch({ kind: 'arena', seed: 'neolithic-balance', seats: ['persian', 'egyptian'], mapSize: 800 });
    const seat = civ => {
        const ai = m.game.aiManager.aiPlayers.find(a => a.civilization === civ);
        ai.resources.food = ai.resources.wood = 3000;
        return { ai, c: m.scripted(ai) };
    };
    return { m, persia: seat('persian'), egypt: seat('egyptian') };
}

test('Persia gathers +10 % from the start, and +20 % once it has researched the qanat', async () => {
    const { m, persia: { ai, c }, egypt } = await arena();
    assert.equal(ai.workerHarvestBonus, 1.1);
    assert.match(String(m.command(c, 'research_tech', { techId: 'qanat' })), /ERROR/, 'needs the farm first');
    assert.match(String(m.command(c, 'research_tech', { techId: 'farm' })), /^OK/);
    m.advance(40000);
    assert.equal(ai.age, 'stone');
    assert.match(String(m.command(c, 'research_tech', { techId: 'qanat' })), /^OK/);
    m.advance(40000);
    // Exactly 1.2: a seat reads this figure, and 1.1 + 0.1 is not 1.2 in floating point.
    assert.equal(ai.workerHarvestBonus, 1.2);
    assert.match(String(m.command(egypt.c, 'research_tech', { techId: 'qanat' })), /ERROR/, 'nobody else has it');
});

test('Egypt trains slingers and no archers, in every age', async () => {
    const { m, egypt: { ai } } = await arena();
    const options = age => { ai.age = age; return [...m.game.militaryOptions(ai, 'archery_range')]; };
    assert.deepEqual(options('neolithic'), ['slinger']);
    for (const age of ['bronze', 'iron']) {
        assert.ok(options(age).includes('slinger'), age);
        assert.ok(!options(age).includes('archer'), age);
    }
    assert.ok(options('iron').includes('crossbowman'));
});

test('a slinger becomes a crossbowman in the Iron Age, not before', async () => {
    const { m, egypt: { ai } } = await arena();
    const u = m.addUnit(ai, 'slinger', ai.buildings[0].x + 12, ai.buildings[0].z + 12);
    const type = () => ai.units.find(x => x.id === u.id).type;
    ai.age = 'bronze'; m.game.upgradeFieldUnits('bronze', ai);
    assert.equal(type(), 'slinger');
    ai.age = 'iron'; m.game.upgradeFieldUnits('iron', ai);
    assert.equal(type(), 'crossbowman');
});
