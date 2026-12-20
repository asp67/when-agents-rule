// b1459: the refusal of a unit names what is missing. A samurai asked for in the neolithic
// age was "cannot train samurai at your current tier", no age named, and so was Rome's
// "cavalry", which no age brings: one seat asked for it five times in a match.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

function seat(civ, age, hosts, techs = []) {
    const m = new Realm({ seed: 5 });
    const [a, b] = m.startFixture([civ, 'persian']);
    a.age = age; ['barracks', 'horseback', 'longbow', ...techs].forEach(t => { a.researchedTechs[t] = true; });
    Object.assign(a.resources, { food: 2000, wood: 2000, stone: 2000, gold: 2000 });
    m.addBuilding(a, 'town_center', -150, 0); m.addBuilding(b, 'town_center', 150, 0);
    hosts.forEach((t, i) => m.addBuilding(a, t, -120 + 25 * i, 30));
    const ca = m.scripted(a); m.scripted(b);
    const mgr = m.game.openAIAIManager;
    mgr.buildGameStateJSON(ca);
    return { mgr, a, ca, order: unitType => String(m.command(ca, 'train_unit', { unitType, reason: 'test' })) };
}

test('a unit of the civilization asked for too early: the age is named', () => {
    assert.equal(seat('yamato', 'neolithic', ['barracks'], ['bushido']).order('samurai'), '[ERROR] samurai: requires bronze age. Current age: neolithic.');
    assert.match(seat('maya', 'neolithic', ['barracks'], ['jaguar_warriors', 'jaguar']).order('jaguar_warrior'), /requires bronze age|needs the research/);
    assert.equal(seat('yamato', 'neolithic', ['barracks']).order('warrior'), '[ERROR] warrior: requires bronze age. Current age: neolithic.');
});

test('a unit the civilization never has: said so, with what the building does train', () => {
    const want = '[ERROR] Your civilization does not train cavalry, in any age. Its stable trains: scout_cavalry (neolithic), equites (bronze), heavy_cavalry (iron).';
    assert.equal(seat('roman', 'bronze', ['stable']).order('cavalry'), want);
    assert.equal(seat('roman', 'bronze', []).order('cavalry'), want, 'before a stable is built for it');
    assert.match(seat('egyptian', 'neolithic', ['archery_range']).order('archer'), /does not train archer, in any age\. Its archery_range trains: slinger \(neolithic\)/);
    assert.match(seat('greek', 'bronze', ['stable']).order('cavalry'), /Its stable trains: scout_cavalry \(neolithic\)\.$/);
    assert.match(seat('maya', 'bronze', []).order('cavalry'), /it has no stable/, 'no such building: as before');
});

test('every unit of every civilization trains in its age, and is refused with that age before it', () => {
    const ages = ['stone', 'neolithic', 'bronze', 'iron'];
    for (const civ of ['roman', 'greek', 'egyptian', 'persian', 'yamato', 'viking', 'maya']) {
        const list = seat(civ, 'iron', []).mgr.trainableUnitsFor(civ);
        assert.ok(list.length >= 9, civ);
        for (const u of list) {
            if (u.at === 'town_center') continue;
            const now = seat(civ, u.age, [u.at]).order(u.id);
            assert.match(now, /^OK|needs the research/, `${civ} ${u.id} in ${u.age}: ${now}`);
            const i = ages.indexOf(u.age);
            if (!i || u.at === 'temple' || u.at === 'academy') continue;   // those stand only from that age on
            const early = seat(civ, ages[i - 1], [u.at]).order(u.id);
            assert.ok(early.includes(`requires ${u.age} age. Current age: ${ages[i - 1]}.`) || /needs the research/.test(early), `${civ} ${u.id}: ${early}`);
        }
    }
});
