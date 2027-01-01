// The rule-based seats' levels (AI_LEVEL_IDS in js/ai.js): easy, normal, hard and classic,
// apart from the map's difficulty and from the style. Classic is the brain as it was before
// levels -- the golden traces pin that -- and hard plays better by the same rules: the same
// prices, the same gates, the same sight, and nothing given.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm');
const { GoldenMatch } = require('./harness.cjs');

const get = (m, code) => vm.runInContext(code, m.context);
const plain = v => JSON.parse(JSON.stringify(v));
async function arena(seats, seed, difficulty = 'easy') {
    const m = new GoldenMatch({ seed: 7, hidden: true, normalSpeed: 2 });
    await m.startArena({ seats: seats.map(s => ({ type: 'ki', ...s })), seed, difficulty });
    return m;
}

test('classic is its style\'s own row, and what every unnamed or unknown level is', () => {
    const m = new GoldenMatch({ seed: 1 }), mgr = m.game.aiManager;
    assert.deepEqual(plain(get(m, 'AIManager.levelIds()')), ['easy', 'normal', 'hard', 'classic']);
    for (const style of plain(get(m, 'AIManager.profileIds()'))) {
        for (const level of ['classic', undefined, null, 'medium', 'no-such-level', '__proto__']) {
            m.context.__ai = { profile: style, level };
            assert.ok(get(m, '__ai => 0') && mgr.profileOf(m.context.__ai) === get(m, `AI_PROFILES.${style}`), `${style} ${level}`);
        }
        // Any level goes with any style, and keeps what makes the style itself.
        const row = plain(get(m, `AI_PROFILES.${style}`));
        assert.deepEqual(plain(mgr.profileOf({ profile: style, level: 'normal' })), { ...row, thinkMs: row.thinkMs * 2 }, 'normal has the same numbers at half the pace');
        for (const level of ['easy', 'hard']) {
            const p = plain(mgr.profileOf({ profile: style, level }));
            assert.deepEqual(Object.keys(p).filter(k => !['calmMs', 'armyMax'].includes(k)), Object.keys(row), `${style} ${level} names every knob`);
            assert.equal(p.calmMs > 0 && p.armyMax >= p.attackAt, level === 'easy', 'only easy keeps its army small, and at home at first');
            assert.deepEqual([p.pick, p.prey, p.reserve], [row.pick, row.prey, row.reserve]);
        }
        assert.equal(mgr.profileOf({ profile: style, level: 'hard' }).thinkMs, row.thinkMs * 2, 'hard thinks no more often than normal');
    }
    assert.equal(mgr.addAIPlayer('greek').level, 'classic');
    assert.equal(mgr.addAIPlayer('greek', 'medium', 'turtle').level, 'classic');
});

test('a seat named classic plays the match an unnamed one plays', async () => {
    const run = async level => { const m = await arena([{ civ: 'greek', level }, { civ: 'persian', profile: 'legion', level }], 'level-same'); m.advance(240000); return m.hash(); };
    assert.equal(await run('classic'), await run(undefined));
});

test('easy and hard seats are repeatable, and another seat\'s level is not a classic one\'s business', async () => {
    const seats = [{ civ: 'greek', level: 'hard' }, { civ: 'persian', level: 'easy', profile: 'raider' }];
    const run = async () => { const m = await arena(seats, 'level-repeat', 'medium'); m.advance(240000); return m.hash(); };
    assert.equal(await run(), await run());
});

// Every resource a hard seat holds was in its start or was carried home, every price was
// the table's, and every building was allowed to it when it was begun.
test('hard is given nothing and pays for everything', async () => {
    for (const [difficulty, profile] of [['easy', 'standard'], ['medium', 'turtle'], ['hard', 'legion']]) {
        const m = await arena([{ civ: 'greek', level: 'hard', profile }, { civ: 'persian' }], 'level-books', difficulty);
        const mgr = m.game.aiManager, me = mgr.aiPlayers[0], TYPES = ['food', 'wood', 'stone', 'gold'];
        const start = TYPES.map(t => me.resources[t]), spent = [0, 0, 0, 0], began = [];
        const spend = mgr.spend.bind(mgr), site = mgr.startSite.bind(mgr);
        mgr.spend = (ai, cost) => {
            if (ai === me) { assert.ok(mgr.canAfford(ai, cost), 'spends only what it has'); TYPES.forEach((t, i) => { spent[i] += cost[t] || 0; }); }
            return spend(ai, cost);
        };
        mgr.startSite = (ai, def, type, pos) => {
            if (ai === me) {
                assert.equal(def, m.context.getBuildingDef(type));
                assert.ok(mgr.mayBuild(ai, def), type + ' is unlocked');
                assert.ok(mgr.isClearBuildSpot(ai, type, false, pos.x, pos.z), type + ' stands clear');
                began.push(type);
            }
            return site(ai, def, type, pos);
        };
        for (let s = 0; s < 660; s += 20) {
            m.advance(20000);
            assert.ok(me.resources.population <= me.resources.maxPopulation, 'no more people than beds');
            assert.ok(TYPES.every(t => me.resources[t] >= 0));
        }
        TYPES.forEach((t, i) => assert.ok(Math.abs(start[i] + ((me.resources.gathered || {})[t] || 0) - spent[i] - me.resources[t]) < 1e-6, `${difficulty}: ${t} adds up`));
        assert.ok(began.includes('farm') && began.includes('barracks'), began.join());
    }
});

// The same board twice, once with a rival army standing in the dark: a hard seat that saw
// more than its eyes would play it differently.
test('hard does not act on what it cannot see', () => {
    const run = hidden => {
        const m = new GoldenMatch({ seed: 9 }), [me, foe] = m.startFixture(['greek', 'persian']);
        m.scripted(foe);
        me.level = 'hard'; me.age = 'bronze';
        m.addBuilding(me, 'town_center', -150, 0);
        m.addBuilding(foe, 'town_center', 300, 0);
        const b = m.addBuilding(me, 'barracks', -120, 0);
        b.trainOptions = m.context.getTrainOptionsForBuilding('barracks', me.age, me.civilization);
        for (let i = 0; i < 8; i++) m.addUnit(me, 'worker', -150 + i * 2, 12);
        for (let i = 0; i < 6; i++) m.addUnit(me, 'warrior', -120 + i * 2, 12);
        if (hidden) for (let i = 0; i < 20; i++) m.addUnit(foe, 'cavalry', 280 + i % 5, i);
        if (hidden) m.addBuilding(foe, 'barracks', 320, 20);
        Object.assign(me.resources, { food: 900, wood: 900, stone: 300, gold: 300 });
        m.advance(20000);
        return plain({ units: me.units.map(u => [u.type, u.x, u.z, u.task, u.isAttacking]), buildings: me.buildings.map(x => [x.type, x.x, x.z]), food: me.resources.food });
    };
    assert.deepEqual(run(true), run(false));
});

// On a map with little food the classic brain can know no food at all, with every worker
// cutting wood and nobody idle to go and look: the food stands below a worker's price
// until the known trees are gone. Hard goes looking.
test('hard does not stall where classic does: the winter map', async () => {
    const m = await arena([{ civ: 'greek', level: 'hard' }, { civ: 'persian' }], 't1', 'medium');
    m.advance(10 * 60000);
    const [hard, classic] = m.game.aiManager.aiPlayers, hands = ai => ai.units.filter(u => u.type === 'worker').length;
    assert.deepEqual([hands(classic), classic.buildings.length, classic.resources.food < 50], [14, 3, true], 'the stall itself, as it is today');
    assert.ok(hands(hard) >= 30, `hard has ${hands(hard)} workers`);
    assert.ok(hard.buildings.filter(b => b.type === 'farm' && m.game.farmFarmer(b)).length >= 6, 'its farms are worked');
});

// Normal, on the same winter map and seats: it has farms at work and a barracks
// where the classic one has none. On a desert map with no food near the base it can still
// start slowly; how often it wins there is measured, not pinned here.
test('normal does not stall where classic does: the winter map', async () => {
    const m = await arena([{ civ: 'greek', level: 'normal' }, { civ: 'persian' }], 't1', 'medium');
    m.advance(10 * 60000);
    const [now, classic] = m.game.aiManager.aiPlayers;
    const has = (ai, type) => ai.buildings.filter(b => b.type === type).length;
    assert.ok(has(now, 'farm') >= 2 && has(now, 'barracks') >= 1, now.buildings.map(b => b.type).join());
    assert.deepEqual([has(classic, 'farm'), has(classic, 'barracks')], [0, 0]);
});

test('a normal seat is repeatable, pays for everything and never holds less than nothing', async () => {
    const run = async () => {
        const m = await arena([{ civ: 'maya', level: 'normal', profile: 'raider' }, { civ: 'roman', level: 'normal', profile: 'turtle' }], 'normal-books', 'medium');
        const mgr = m.game.aiManager, spent = new Map(), TYPES = ['food', 'wood', 'stone', 'gold'];
        const start = mgr.aiPlayers.map(ai => TYPES.map(t => ai.resources[t]));
        const spend = mgr.spend.bind(mgr);
        mgr.spend = (ai, cost) => {
            assert.ok(mgr.canAfford(ai, cost));
            const s = spent.get(ai) || spent.set(ai, [0, 0, 0, 0]).get(ai);
            TYPES.forEach((t, i) => { s[i] += cost[t] || 0; });
            return spend(ai, cost);
        };
        m.advance(360000);
        mgr.aiPlayers.forEach((ai, k) => TYPES.forEach((t, i) => {
            assert.ok(ai.resources[t] >= 0);
            assert.ok(Math.abs(start[k][i] + ((ai.resources.gathered || {})[t] || 0) - (spent.get(ai) || [0, 0, 0, 0])[i] - ai.resources[t]) < 1e-6, `${k} ${t} adds up`);
        }));
        return m.hash();
    };
    assert.equal(await run(), await run());
});

function fight(mine, theirs, setup = () => {}) {
    const m = new GoldenMatch({ seed: 5 }), [me, foe] = m.startFixture(['greek', 'persian']);
    m.scripted(foe);
    me.level = 'hard';
    m.addBuilding(me, 'town_center', -200, 0);
    for (let i = 0; i < mine[2]; i++) m.addUnit(me, mine[1], mine[0] + i % 5, i - mine[2] / 2);
    for (let i = 0; i < theirs[2]; i++) m.addUnit(foe, theirs[1], theirs[0] + i % 5, i - theirs[2] / 2);
    setup(m, me, foe);
    return { m, me, foe };
}

test('hard leaves a fight it is losing and presses one it is winning', () => {
    const force = me => { me._hard.army = 'strike'; me._hard.force = me.units.map(u => u.id); };
    for (const [n, mode] of [[24, 'retreat'], [3, 'strike']]) {
        const { m, me } = fight([0, 'warrior', 10], [10, 'warrior', n]);
        m.game.aiManager.hardView(me);
        force(me);
        m.game.aiManager.runTurn(me);
        assert.equal(me._hard.army, mode, `10 against ${n}`);
        if (mode === 'retreat') assert.ok(me.units.every(u => u.targetX < 0 && !u.isAttacking), 'everyone walks home');
    }
});

test('hard answers a raid on its base with who is there', () => {
    const { m, me, foe } = fight([-180, 'warrior', 6], [-190, 'militia', 3]);
    m.game.aiManager.runTurn(me);
    assert.ok(me.units.every(u => u.isAttacking && foe.units.includes(u.attackTarget)));
});
