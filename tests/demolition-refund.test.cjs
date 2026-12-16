'use strict';
// Demolition returns part of the price (b1440, asp67, 16 Dec 2026): a quarter of a
// finished building, all of a site nobody has started, (1 - built) + built * 0.25 of one
// in between. Only destroy_building pays, and only its reply says so -- the tools, the
// rules and the system prompt do not mention it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { createMatch } = require('../tools/bench/realm.cjs');

async function village() {
    const m = await createMatch({ kind: 'board', seed: 'demolition', seats: [
        { civ: 'greek', age: 'bronze', techs: ['house'], resources: { wood: 1000, food: 1000, gold: 1000, stone: 1000 },
          buildings: [['town_center', -150, 0], ['house', -100, 40, { tag: 'house' }], ['barracks', -100, -40, { tag: 'barracks' }]],
          units: [['worker', -160, 20]] },
        { civ: 'persian', age: 'bronze', buildings: [['town_center', 200, 0]] }] });
    const ai = m.seats[0], c = m.controllers[0];
    const cost = t => m.exec(`BUILDING_DEFS[${JSON.stringify(t)}].cost`);
    const stock = () => ({ food: ai.resources.food, wood: ai.resources.wood, gold: ai.resources.gold, stone: ai.resources.stone });
    const gain = (a, b) => Object.fromEntries(Object.keys(a).map(k => [k, b[k] - a[k]]));
    const destroy = (type, x, z) => String(m.command(c, 'destroy_building', { buildingType: type, targetX: x, targetZ: z }));
    return { m, ai, c, cost, stock, gain, destroy };
}
const expect = (cost, frac) => Object.fromEntries(['food', 'wood', 'gold', 'stone'].map(k => [k, Math.floor((cost[k] || 0) * frac + 1e-9)]));
const said = r => ['food', 'wood', 'stone', 'gold'].filter(k => r[k] > 0).map(k => `${r[k]} ${k}`).join(', ');

test('a finished building returns a quarter of its price, and the reply says what came back', async () => {
    const v = await village();
    for (const [type, x, z] of [['house', -100, 40], ['barracks', -100, -40]]) {
        const before = v.stock(), reply = v.destroy(type, x, z), got = v.gain(before, v.stock());
        const want = expect(v.cost(type), 0.25);
        assert.deepEqual(got, want, type);
        assert.ok(Object.values(want).some(n => n > 0), type + ' returns something');
        assert.equal(reply, `OK - Destroyed your ${type} at (${x}, ${z}); ${said(want)} returned.`);
    }
});

test('a site nobody has started returns all of it; a site part-built returns (1 - built) + built * 0.25', async () => {
    const v = await village(), house = v.cost('house');
    for (const built of [0, 0.4, 0.999]) {
        assert.match(String(v.m.command(v.c, 'build_structure', { buildingType: 'house', targetX: -60, targetZ: 60 })), /^OK/);
        const site = v.ai.buildings.find(b => b.type === 'house' && b.underConstruction);
        site.buildProgress = (site.buildTime || 10000) * built;
        const before = v.stock();
        const reply = v.destroy('house', site.x, site.z);
        assert.deepEqual(v.gain(before, v.stock()), expect(house, 1 - 0.75 * built), 'built ' + built);
        assert.match(reply, / returned\.$/);
        assert.equal(v.ai.buildings.includes(site), false, 'the site is gone');
        v.m.advance(200);   // its builder is let go on the next step
    }
});

test('a building razed by an enemy returns nothing, and the refund is not counted as gathered', async () => {
    const v = await village(), house = v.m.tags.house, g = v.m.game;
    const before = v.stock(), gathered = JSON.stringify(v.ai.resources.gathered || null);
    house.health = 0; g.destroyTarget(house);
    assert.deepEqual(v.gain(before, v.stock()), { food: 0, wood: 0, gold: 0, stone: 0 }, 'razed: nothing back');
    v.destroy('barracks', -100, -40);
    assert.equal(JSON.stringify(v.ai.resources.gathered || null), gathered, 'not counted as gathered');
});

test('the refund is said only in the reply: not in the tools, the rules or the system prompt', () => {
    const root = path.join(__dirname, '..');
    const ai = fs.readFileSync(path.join(root, 'js', 'openai-ai.js'), 'utf8');
    const tool = ai.match(/\['destroy_building', '([^']*)'/);
    assert.ok(tool, 'the tool entry is found');
    assert.doesNotMatch(tool[1], /refund|return|resource|back/i, 'the tool description');
    for (const f of fs.readdirSync(path.join(root, 'rules')).filter(f => /\.(md|txt)$/.test(f)))
        assert.doesNotMatch(fs.readFileSync(path.join(root, 'rules', f), 'utf8'), /demoli[^\n]*(refund|return)/i, 'rules/' + f);
});
