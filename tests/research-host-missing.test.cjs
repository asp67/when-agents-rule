// What a research order is told when the building it needs is missing (b1457). "researched at
// academy. None finished." was read as "already researched": twenty times in 134 matches, each
// time by a seat that had the academy TECHNOLOGY and no academy. asp67's series of 20 December
// 2026, two questionnaires.
const test = require('node:test'), assert = require('node:assert/strict');
const { Realm } = require('../tools/bench/realm.cjs');

function seat() {
    const m = new Realm({ seed: 14 });
    const [a, b] = m.startFixture(['greek', 'egyptian']);
    m.addBuilding(a, 'town_center', -100, 0); m.addBuilding(b, 'town_center', 100, 0);
    const c = m.scripted(a); m.scripted(b);
    a.age = 'bronze';
    Object.assign(a.resources, { food: 5000, wood: 5000, stone: 5000, gold: 5000 });
    return { m, a, research: techId => String(m.command(c, 'research_tech', { techId, reason: 'x' })) };
}
// A tech of the academy whose other needs are met.
const READY = 'siege_engineering';
const unlock = a => { for (const t of ['house', 'farm', 'barracks', 'academy']) a.researchedTechs[t] = true; };

test('no academy: the building is named as missing, and what the technology does', () => {
    const { a, research } = seat(); unlock(a);
    assert.equal(research(READY), `[ERROR] ${READY}: not started. It is researched in a finished academy building, and you have none. Your "academy" technology only allows building one.`);
});

test('an academy still going up is said to be that', () => {
    const { m, a, research } = seat(); unlock(a);
    const site = m.addBuilding(a, 'academy', -80, 30); site.underConstruction = true;
    assert.match(research(READY), /in a finished academy building, and yours is still under construction\.$/);
    site.underConstruction = false;
    assert.match(research(READY), /^OK/, 'and with one standing it starts');
});
