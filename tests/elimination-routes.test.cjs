// asp67, 31 Dec 2026 (b1583): "As long as a seat can legally obtain a fighting unit it is
// still in, as soon as the route to a fighting unit is blocked and no more fighting units
// are on the map, the seat is out." The check asks for the whole way, paid to its end.
const test = require('node:test'), assert = require('node:assert/strict');
const { createMatch } = require('../tools/bench/realm.cjs');

const RIVAL = { civ: 'greek', age: 'bronze', buildings: [['town_center', 300, 300]], units: [['warrior', 310, 310]] };
const CIVS = ['egyptian', 'greek', 'persian', 'yamato', 'roman', 'viking', 'maya'];
const SITE = { underConstruction: true, buildProgress: 0 };
async function seat({ nodes = null, model = true, ...s }) {
    const m = await createMatch({ kind: 'board', seed: 'routes', seats: [{ civ: 'greek', age: 'stone', ...s }, RIVAL] });
    const a = m.seats[0], g = m.game;
    for (const t of Object.keys(a.researchedTechs)) if (!(s.techs || []).includes(t)) delete a.researchedTechs[t];
    if (nodes) g.terrain.resources = nodes.map(([type, amount], i) => ({ type, amount, x: -300, z: i * 20 }));
    if (!model) g.aiManager.openAIControlled.delete(a.id);
    g.recomputeMaxPopulation(a);
    return { m, g, a, c: m.controllers[0], out: () => g.isPlayerEliminated(a) };
}
const res = (food, wood, stone = 0, gold = 0) => ({ food, wood, stone, gold });
const worker = [['worker', 5, 5]];

test('the price of a house keeps nobody in who cannot pay for what must follow it', async () => {
    // asp67's match of 31 December, kimi-k3.2-flash at 10:34: a worker, nothing standing.
    const h = await seat({ units: worker, techs: ['house', 'barracks'], resources: res(32, 162, 25, 50) });
    assert.equal(h.out(), true);
});

test('the whole way is a house, barracks and a militia: in with its price, out with one food or wood less', async () => {
    const at = async (food, wood) => (await seat({ units: worker, techs: ['house', 'barracks'], resources: res(food, wood) })).out();
    assert.equal(await at(130, 190), false);
    assert.equal(await at(129, 190), true);
    assert.equal(await at(130, 189), true);
});

test('a seat that can just pay for the way stays in at every step of it', async () => {
    const h = await seat({ units: worker, techs: ['house', 'barracks'], resources: res(130, 190) }), { m, a, c } = h;
    const go = ms => { for (let t = 0; t < ms; t += 1000) { m.advance(1000); assert.equal(h.out(), false, JSON.stringify(a.resources)); } };
    assert.match(m.command(c, 'build_structure', { buildingType: 'house', targetX: 20, targetZ: 5 }), /^OK/); go(20000);
    assert.match(m.command(c, 'build_structure', { buildingType: 'barracks', targetX: 40, targetZ: 5 }), /^OK/); go(40000);
    assert.match(m.command(c, 'train_unit', { unitType: 'militia' }), /^OK/); go(6000);
    assert.ok(a.units.some(u => u.type === 'militia'));
});

test('the price of a building its seat never researched is no way', async () => {
    const h = async techs => (await seat({ units: worker, buildings: [['house', 0, 0]], techs, model: false, resources: res(500, 500, 90, 90) })).out();
    assert.equal(await h([]), true, 'no Town Center to research barracks in, and none to be paid');
    assert.equal(await h(['barracks']), false);
});

test('a house on its way is room: a seat is not put out while it goes up', async () => {
    // Barracks stand; the house took the last wood, and a hoplite needs none.
    const h = await seat({ age: 'neolithic', units: worker, buildings: [['barracks', 0, 0], ['house', 20, 0, SITE]], techs: ['house', 'barracks'], model: false, resources: res(80, 0, 50, 30) });
    assert.equal(h.out(), false);
    h.a.units[0].health = 0;
    assert.equal(h.out(), true, 'nobody left to finish it');
});

test('a research and an age under way are paid for; the next age needs no building', async () => {
    const lone = { units: worker, buildings: [['house', 0, 0]], model: false };
    const h = await seat({ ...lone, resources: res(100, 170) });
    assert.equal(h.out(), true);
    h.a.currentResearch = { techId: 'barracks', progress: 0, duration: 15000 };
    assert.equal(h.out(), false, 'barracks open in a few seconds, and are paid for');
    const n = await seat({ ...lone, techs: ['longbow'], resources: res(110, 130, 50) });
    assert.equal(n.out(), true, 'an archery range needs the neolithic age');
    n.a.currentAgeUpgrade = { targetAge: 'neolithic', progress: 0, duration: 30000 };
    assert.equal(n.out(), false);
    const pays = await seat({ ...lone, techs: ['longbow'], resources: res(1110, 930, 50) });
    assert.equal(pays.out(), false, 'it can pay for the age, the range and an archer');
});

test('what demolishing returns counts for a model\'s seat, which has that order, and for nobody else', async () => {
    // A quarter of a farm is 12 food and 12 wood.
    const s = { buildings: [['house', 0, 0], ['barracks', 20, 0], ['farm', 40, 0]], techs: ['barracks'], resources: res(38, 20) };
    assert.equal((await seat(s)).out(), false);
    assert.equal((await seat({ ...s, model: false })).out(), true);
    assert.equal((await seat({ ...s, resources: res(37, 20) })).out(), true);
    // The last Town Center cannot be demolished: 25 food would make the militia.
    assert.equal((await seat({ buildings: [['town_center', 0, 0], ['barracks', 30, 0]], techs: ['barracks'], resources: res(25, 20) })).out(), true);
});

test('a full population is no block, no population at all is', async () => {
    const units = Array.from({ length: 5 }, (_, i) => ['worker', i * 3, 9]);
    const s = { units, buildings: [['house', 0, 0], ['barracks', 20, 0]], techs: ['barracks'], resources: res(50, 20) };
    const h = await seat(s);
    assert.equal(h.a.resources.population, h.a.resources.maxPopulation);
    assert.equal(h.out(), false, 'one worker deleted makes room');
    assert.equal((await seat({ ...s, buildings: [['barracks', 20, 0]] })).out(), true);
});

test('with a Town Center and a worker a seat is in while the map can still feed the way', async () => {
    const s = { units: worker, buildings: [['town_center', 0, 0]], techs: [], resources: res(0, 0) };
    assert.equal((await seat({ ...s, nodes: [['food', 900], ['wood', 900]] })).out(), false);
    assert.equal((await seat({ ...s, nodes: [['food', 900], ['wood', 0], ['stone', 900], ['gold', 900]] })).out(), true, 'no wood left on the map');
    assert.equal((await seat({ ...s, buildings: [['town_center', 0, 0], ['farm', 30, 0]], nodes: [['food', 0], ['wood', 900]] })).out(), false, 'a farm grows food');
    assert.equal((await seat({ ...s, units: [] })).out(), true, 'nobody to gather and no food for a worker');
    assert.equal((await seat({ ...s, units: [], resources: res(50, 0) })).out(), false);
});

test('food and wood are enough for every civilization, from nothing, as the short answer assumes', async () => {
    // The Town Center is a site here, so the way is searched and not taken for granted.
    for (const civ of CIVS) {
        const h = await seat({ civ, units: worker, buildings: [['town_center', 0, 0, SITE]], techs: [], resources: res(0, 0), nodes: [['food', 900], ['wood', 900]] });
        const way = h.g.wayToFighter(h.a);
        assert.ok(way && /^train /.test(way[way.length - 1]), civ + ': ' + way);
    }
});

test('a priest, a trebuchet or a tower keeps nobody in, nor does a priest in training', async () => {
    const h = await seat({ age: 'iron', units: [['priest', 0, 9], ['advanced_trebuchet', 9, 9]], buildings: [['temple', 0, 0, { isProducing: true, productionType: 'priest' }], ['house', 20, 0], ['tower', 40, 0]], model: false, resources: res(0, 0) });
    assert.equal(h.out(), true);
    h.m.addUnit(h.a, 'engineer', 12, 12);
    assert.equal(h.out(), false, 'an engineer fights');
});

// The check against the game itself: random cornered seats. Where it finds a way, that way
// is walked with real orders and must end with a soldier; where it finds none, random legal
// play must not come by one either. (Run over 2,400 seats when it was written: no miss.)
test('the game agrees: every way found leads to a soldier, and without one none is had', async () => {
    let x = 20261231;
    const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648, pick = a => a[Math.floor(rnd() * a.length)];
    const AGES = ['stone', 'neolithic', 'bronze', 'iron'], TECHS = ['house', 'farm', 'barracks', 'longbow', 'horseback', 'academy', 'siege_engineering'];
    const TYPES = ['town_center', 'house', 'house', 'barracks', 'archery_range', 'stable', 'academy', 'farm', 'tower', 'temple'];
    let walked = 0, wandered = 0;
    for (let i = 0; i < 70; i++) {
        const civ = pick(CIVS), age = pick(AGES), few = () => Math.floor(rnd() * pick([0, 60, 150, 300]));
        const buildings = Array.from({ length: Math.floor(rnd() * 5) }, (_, k) => [pick(TYPES), k * 22 - 40, (k % 2) * 24, rnd() < .35 ? { underConstruction: true, buildProgress: Math.floor(rnd() * 5000) } : {}]);
        const units = Array.from({ length: rnd() < .35 ? 0 : 1 + Math.floor(rnd() * 2) }, (_, k) => ['worker', k * 6 - 20, 12]);
        const left = ['food', 'wood', 'stone', 'gold'].filter(() => rnd() < .5);
        const h = await seat({ civ, age, buildings, units, techs: [], resources: res(few(), few(), few(), few()), nodes: left.map(k => [k, 1e6]).concat([['wood', 0]]) });
        const { m, g, a, c } = h, Game = m.exec('Game'), tree = m.exec('getCivilization')(civ).techTree;
        for (const t of TECHS) if (tree[t] && AGES.indexOf(tree[t].requiredAge) <= AGES.indexOf(age) && rnd() < .5) a.researchedTechs[t] = true;
        g.checkWinConditions = () => {}; g.openAIAIManager.isControllerDefeated = () => false;   // played on, whatever the verdict
        const way = g.wayToFighter(a), what = `${i} ${civ} ${age} ${JSON.stringify(buildings.map(b => b[0]))} ${way}`;
        if (way && way[0] === 'gather') continue;

        const own = type => a.buildings.filter(b => b.type === type && b.health > 0), ready = type => own(type).some(b => !b.underConstruction);
        const soldier = () => a.units.some(u => Game.isFighterId(civ, u.type)), ok = (n, p) => !/\[ERROR\]/.test(m.command(c, n, p));
        let spots = 0;
        const spot = () => ({ targetX: 60 + (++spots % 6) * 22, targetZ: -60 - Math.floor(spots / 6) * 22 });
        const second = () => {   // gathering, in short: what the map holds is there once it can be delivered
            if (ready('town_center') && a.units.some(u => u.type === 'worker')) for (const k of left.concat(ready('farm') ? ['food'] : [])) a.resources[k] = Math.max(a.resources[k], 20000);
            for (const w of a.units) if (w.type === 'worker' && w.task !== 'building') {
                const s = a.buildings.find(b => b.underConstruction && !a.units.some(u => u.buildTarget === b));
                if (s) g.assignWorkerToSite(w, s);
            }
            m.advance(1000);
        };
        const until = f => { for (let t = 0; t < 200 && !f(); t++) second(); return f(); };
        const raze = (type, b) => ok('destroy_building', { buildingType: type, targetX: b.x, targetZ: b.z });

        if (way) {
            const worth = b => Object.values(Game.demolitionValue(a, b)).reduce((n, v) => n + v, 0);
            for (const type of new Set(a.buildings.map(b => b.type))) {   // what matters to no way, and seconds
                const all = own(type).sort((p, q) => (p.underConstruction - q.underConstruction) || (worth(p) - worth(q)));
                all.slice(Game.fighterRoad(civ).buildings.includes(type) ? 1 : 0).forEach(b => raze(type, b));
            }
            for (const step of way) {
                const [verb, id] = step.split(' ');
                if (verb === 'demolish') {
                    // A farm goes last: first the Town Center it feeds is finished, and it has fed.
                    if (id === 'farm' && own('town_center').length && a.units.some(u => u.type === 'worker')) {
                        for (const b of [own('town_center')[0], own('farm')[0]]) for (let t = 0; t < 90 && b.underConstruction; t++) { a.units.forEach(u => u.task === 'building' || g.assignWorkerToSite(u, b)); m.advance(1000); }
                        a.resources.food = Math.max(a.resources.food, 20000);
                    }
                    raze(id, own(id)[0]); continue;
                }
                second();
                until(() => !a.currentResearch && !a.currentAgeUpgrade && (!a.units.some(u => u.type === 'worker') || a.buildings.every(b => !b.underConstruction)));
                second();
                if (verb === 'research') assert.ok(ok('research_tech', { techId: id }) && until(() => a.researchedTechs[id]), what + ' at ' + step);
                if (verb === 'age') assert.ok(ok('upgrade_age', {}) && until(() => !a.currentAgeUpgrade), what + ' at ' + step);
                if (verb === 'build') assert.ok(ok('build_structure', { buildingType: id, ...spot() }) && until(() => ready(id)), what + ' at ' + step);
                if (verb === 'worker') assert.ok(ok('train_unit', { unitType: 'worker' }) && until(() => a.units.length), what + ' at ' + step);
                if (verb === 'train') { if (!ok('train_unit', { unitType: id })) { ok('delete_unit', { unitType: 'worker', count: 20 }); assert.ok(ok('train_unit', { unitType: id }), what + ' at ' + step + ': ' + c.lastActionResult); } until(soldier); }
            }
            assert.ok(soldier(), what);
            walked++;
        } else if (a.units.length || a.buildings.length) {
            for (let turn = 0; turn < 12; turn++) {
                for (const type of Game.fighterRoad(civ).trainers) for (const id of g.militaryOptions(a, type)) ok('train_unit', { unitType: id });
                for (let k = 0, done = false; k < 12 && !done; k++) {
                    const q = rnd();
                    done = q < .35 ? ok('build_structure', { buildingType: pick(TYPES), ...spot() }) : q < .65 ? ok('research_tech', { techId: pick(TECHS) })
                        : q < .75 ? ok('upgrade_age', {}) : q < .85 ? ok('train_unit', { unitType: 'worker' })
                        : a.buildings.length ? (b => raze(b.type, b))(pick(a.buildings)) : false;
                }
                for (let t = 0; t < 14; t++) second();
                assert.equal(soldier(), false, what + ' got a soldier');
            }
            wandered++;
        }
    }
    assert.ok(walked >= 8 && wandered >= 30, `${walked} walked, ${wandered} wandered`);
});
