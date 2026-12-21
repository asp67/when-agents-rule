'use strict';
// Track Reading (b1467, asp67): an Iron Age research at the academy, for every civilization,
// 500 food / 100 stone / 300 gold. After it every scout (scout_cavalry, the Maya's
// walking scout) sees 50, flat: in place of its own sight and of any other sight
// research, so it is the same 50 for every civilization. Other units keep theirs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatch } = require('../tools/bench/realm.cjs');

const RICH = { food: 5000, wood: 5000, stone: 5000, gold: 5000 };

async function board(civ = 'greek', age = 'iron', scout = 'scout_cavalry') {
    const units = [[scout, 0, 0, { tag: 'scout' }], ['worker', 10, 0, { tag: 'worker' }]];
    if (scout === 'scout_cavalry') units.push(['cavalry', 0, 10, { tag: 'rider' }]);
    return createMatch({ kind: 'board', seed: 'track-reading-' + civ + '-' + age, seats: [
        { civ, age, buildings: [['town_center', -200, 0, { tag: 'tc' }], ['academy', -180, 30, { tag: 'academy' }],
            ['barracks', -170, -40], ['stable', -150, -60]], units, resources: { ...RICH } },
        { civ: 'persian', age: 'iron', buildings: [['town_center', 300, 0]], units: [['warrior', 300, 40]] },
    ] });
}

const research = (m, techId, ms) => {
    const res = m.command(m.controllers[0], 'research_tech', { techId });
    assert.match(String(res), /^OK/, techId + ': ' + res);
    m.advance(ms);
    assert.ok(m.seats[0].researchedTechs[techId], techId + ' done');
};

test('every civilization researches it at the academy in the Iron Age, at the stated cost', async () => {
    const m = await board();
    for (const civ of ['egyptian', 'greek', 'persian', 'yamato', 'roman', 'viking', 'maya']) {
        const tech = m.context.getCivilization(civ).techTree.track_reading;
        assert.ok(tech, civ);
        assert.equal(tech.researchAt, 'academy');
        assert.equal(tech.requiredAge, 'iron');
        assert.deepEqual({ ...tech.cost }, { food: 500, wood: 0, stone: 100, gold: 300 });
        assert.deepEqual({ ...tech.bonus }, { scoutSight: 50 });
    }
});

test('offered only in the Iron Age, its effect named by the scout this civilization trains', async () => {
    const say = r => JSON.stringify(r.game.openAIAIManager.buildGameStateJSON(r.controllers[0]).research || {});
    assert.doesNotMatch(say(await board('greek', 'bronze')), /track_reading/);
    const greek = JSON.parse(say(await board('greek'))).available.find(t => t.id === 'track_reading');
    assert.equal(greek.effect, 'scout_cavalry sight 50, in place of any other sight');
    const maya = JSON.parse(say(await board('maya', 'iron', 'scout'))).available.find(t => t.id === 'track_reading');
    assert.equal(maya.effect, 'scout sight 50, in place of any other sight');
});

test('researched, scouts alive and trained later see 50 flat, over Farsight; other units keep their sight', async () => {
    const m = await board('greek');
    const g = m.game, { scout, rider, worker } = m.tags;
    research(m, 'farsight', 21000);
    assert.equal(g.unitVision(scout), 27);
    assert.equal(g.unitVision(rider), 27);
    research(m, 'track_reading', 31000);
    assert.equal(g.unitVision(scout), 50, 'the scout alive at the research');
    assert.equal(g.unitVision(rider), 27, 'other cavalry: Farsight only');
    assert.equal(g.unitVision(worker), 18, 'a worker: Farsight only');
    // A scout trained after it sees 50 from its first step, and the catalog says so.
    const fresh = m.context.createUnit('scout_cavalry', 5, 5, m.seats[0].id, 'greek', 'iron');
    g.applyResearchedBonusesToUnit(fresh, m.seats[0]);
    assert.equal(g.unitVision(fresh), 50);
    const cat = g.openAIAIManager.catalogStats(m.seats[0], 'scout_cavalry', m.context.getUnitDefFor('greek', 'scout_cavalry'));
    assert.equal(cat.sight, 50);
});

test('the Maya walking scout reaches the same 50', async () => {
    const m = await board('maya', 'iron', 'scout');
    assert.equal(m.game.unitVision(m.tags.scout), 22.5);
    research(m, 'track_reading', 31000);
    assert.equal(m.game.unitVision(m.tags.scout), 50);
});

test("a seat's solo spectator view draws the game's own sight", async () => {
    const m = await board('greek');
    const g = m.game, om = g.openAIAIManager, N = g.fogOfWar ? g.fogOfWar.numTiles : 200;
    const lit = () => om.computeAIFogGrid(m.seats[0], g, N).reduce((a, v) => a + (v === 2 ? 1 : 0), 0);
    const before = lit();
    research(m, 'track_reading', 31000);
    assert.ok(lit() > before, 'more ground in sight once the scout sees 50');
});
