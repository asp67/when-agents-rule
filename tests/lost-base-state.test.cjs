// asp67 (b1415): a Viking seat lost every building with 80 of the 100 gold a Town Center costs.
// Its state marked each unit blockedBy "host", a word the prompt never explained; the seat read
// it as "no Town Center" and waited forty minutes beside wood and food for an army.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm');
const { createMatch } = require('../tools/bench/realm.cjs');

test('the prompt says what "host" and "pop" mean', async () => {
    const m = await createMatch({ kind: 'arena', seed: 'blocked-words', seats: ['greek', 'persian'], mapSize: 1200 });
    const text = vm.runInContext('OpenAIAIManager.defaultSystemPrompt()', m.context);
    assert.match(text, /"host": no finished building of the kind that trains or researches it/);
    assert.match(text, /"pop" \(no free population slot\)/);
});

test('a seat without a building is told of no spawn area, and can still order a house and barracks', async () => {
    const m = await createMatch({ kind: 'board', seed: 'lost-base', seats: [
        { civ: 'viking', age: 'neolithic', buildings: [['town_center', -250, 0]], units: [['worker', -230, 0], ['worker', -230, 4]] },
        { civ: 'persian', age: 'iron', buildings: [['town_center', 250, 0]] }] });
    const mgr = m.game.openAIAIManager, c = m.controllers[0], ai = c.aiPlayer;
    ai.researchedTechs = Object.assign(ai.researchedTechs || {}, { house: true, barracks: true });
    const look = () => JSON.parse(JSON.stringify(mgr.buildGameStateJSON(c)));
    const before = look();
    assert.deepEqual(before.map.yourSpawnArea, { x: -250, z: 0 });

    ai.buildings.length = 0;
    Object.assign(ai.resources, { food: 6360, wood: 2570, stone: 240, gold: 80 });
    const s = look();
    assert.ok(!('yourSpawnArea' in s.map), 'no base, no position: ' + JSON.stringify(s.map.yourSpawnArea));
    for (const type of ['house', 'barracks']) {
        const b = s.buildings.buildable.find(e => e.type === type);
        assert.ok(b && !b.blockedBy, type + ' stays open: ' + JSON.stringify(b));
    }
    const militia = s.units.blocked.barracks.stone.find(u => u.id === 'militia');
    assert.ok(militia.blockedBy.includes('host'), 'its own building is missing: ' + JSON.stringify(militia.blockedBy));
});
