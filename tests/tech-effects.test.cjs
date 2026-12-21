// b1452: research.available tells what each technology does. It named the price and the host
// only, and seats guessed from the name: in a match of 19 December 2026 one bought Yamato's
// "speed" for its scouts and army, and it is the villagers'.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const { createMatch } = require('../tools/bench/realm.cjs');

test('every technology of every civilization says what it does, in ids and English', async () => {
    const m = await createMatch({ kind: 'board', seed: 'tech-effects', seats: [{ civ: 'yamato', buildings: [['town_center', 0, 0]], units: [['worker', 5, 5]] }, { civ: 'greek', buildings: [['town_center', 200, 0]] }] });
    const all = JSON.parse(vm.runInContext(`JSON.stringify(Object.fromEntries(Object.keys(CIVILIZATIONS).map(c => [c, Object.fromEntries(
        Object.entries(getCivilization(c).techTree).map(([t, d]) => [t, { effect: OpenAIAIManager.techEffect(c, t, d), bonus: d.bonus || {} }]))])))`, m.context));
    assert.equal(Object.keys(all).length, 7);
    for (const [civ, techs] of Object.entries(all)) for (const [t, { effect, bonus }] of Object.entries(techs)) {
        assert.match(effect, /^[a-z][\x20-\x7e]+$/, `${civ} ${t}: ${effect}`);
        // Each figure of the data is in the text, so a new kind of bonus cannot go unsaid.
        // A flat value (b1467: Track Reading's scoutSight) is said as itself, not as a "+".
        const FLAT = ['scoutSight'];
        const flat = FLAT.filter(k => k in bonus);
        for (const k of flat) assert.ok(effect.includes(' ' + bonus[k]), `${civ} ${t}: ${effect} names ${bonus[k]}`);
        assert.equal((effect.match(/\+\d/g) || []).length, Object.keys(bonus).length - flat.length, `${civ} ${t}: ${effect} for ${JSON.stringify(bonus)}`);
    }
    const say = (civ, t) => all[civ][t].effect;
    assert.equal(say('yamato', 'speed'), 'workers +20% speed');
    assert.equal(say('greek', 'falx'), 'infantry +3 attack');
    assert.equal(say('persian', 'siege'), 'ranged units +3 attack, +2 range');
    assert.equal(say('greek', 'horseback'), 'unlocks stable');
    assert.equal(say('maya', 'scouting'), 'unlocks scout');
    assert.equal(say('roman', 'siege_engineering'), 'unlocks trebuchet, trebuchet_advanced, engineer');
    assert.equal(say('greek', 'healing'), 'priests heal +25% per second');
    const state = JSON.parse(JSON.stringify(m.game.openAIAIManager.buildGameStateJSON(m.controllers[0])));
    const listed = state.research.available;
    assert.ok(listed.length > 2);
    for (const x of listed) assert.equal(x.effect, say('yamato', x.id));
    assert.deepEqual(Object.keys(listed[0]), ['id', 'effect', 'cost', 'researchAt', 'blockedBy']);
});
