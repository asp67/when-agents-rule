// b1451: a soldier whose target is out of reach strikes an enemy fighter it can reach, and
// goes on after its target when nobody is. In a match of 19 December 2026, 28 defenders ran
// at the one archer that had hit them and walked past its 29 comrades without a blow.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');

function setup() {
    const scope = { console: { log() {} }, BUILDING_DEFS: { town_center: {}, tower: { range: 18 } }, setTimeout: () => {}, Math };
    vm.createContext(scope);
    for (const f of ['simulation/rng.js', 'simulation/math.js', 'game.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/', f), 'utf8'), scope);
    const Game = vm.runInContext('Game', scope), g = Object.create(Game.prototype), units = [], blows = [];
    g.clock = Game.newClock();
    Object.assign(g, {
        getAllUnits: () => units, getAllBuildings: () => [], getOwner: u => ({ id: u.owner, units: units.filter(x => x.owner === u.owner) }),
        renderer: { units, buildings: [], updateUnitPosition() {}, flashHit() {}, spawnProjectile() {} },
        combatMultiplier: () => 1, notifyCombat() {}, resumeWorkerAfterCombat() {}, returnFromDefense: () => false,
        recordBattleDamage: (a, t) => blows.push(a.id + '>' + t.id), destroyTarget: t => { t.health = 0; },
    });
    const add = (id, owner, x, z = 0, more = {}) => {
        const u = { id, owner, type: 'militia', unitType: 'infantry', x, z, speed: 1, range: 1, attack: 10, health: 70, maxHealth: 70, ...more };
        units.push(u); return u;
    };
    const run = (ms, each) => { for (let t = 0; t < ms; t += 50) { g.updateCombat(50); each && each(); } };
    return { g, units, add, run, blows };
}
const archer = { type: 'archer', unitType: 'ranged', range: 10 };
const after = (u, target, more = {}) => Object.assign(u, { isAttacking: true, attackTarget: target }, more);

test('a soldier after an archer out of reach fights the enemy beside it, keeps its target and then goes on', () => {
    const h = setup(), me = h.add('me', 'a', 0), far = h.add('far', 'b', 40, 0, archer), beside = h.add('beside', 'b', 1, 0, { health: 20 });
    after(me, far);
    h.run(1000);
    assert.deepEqual(h.blows, ['me>beside']);
    assert.equal(me.x, 0, 'it stays to strike');
    assert.equal(me.attackTarget, far, 'whoever it is after has not changed');
    h.run(1000);
    assert.equal(beside.health, 0);
    assert.equal(me.attackTarget, far, 'the kill was not its target');
    h.run(1000);
    assert.ok(me.x > 0, 'nobody in reach: on to the archer');
});

test('a target within reach is struck, however near another enemy stands', () => {
    const h = setup(), me = h.add('me', 'a', 0, 0, archer), far = h.add('far', 'b', 9, 0, archer); h.add('beside', 'b', 1);
    after(me, far);
    h.run(2000);
    assert.deepEqual(h.blows, ['me>far', 'me>far']);
});

test('the nearest fighter in reach is struck; workers, priests, engines, the dead and comrades stop nobody', () => {
    const h = setup(), me = h.add('me', 'a', 0), far = h.add('far', 'b', 40, 0, archer);
    h.add('worker', 'b', .2, 0, { type: 'worker', attack: 3 }); h.add('priest', 'b', .3, 0, { type: 'priest', unitType: 'support', attack: 0 });
    h.add('engine', 'b', .4, 0, { type: 'simple_trebuchet', unitType: 'siege' }); h.add('dead', 'b', .5, 0, { health: 0 }); h.add('friend', 'a', .6);
    after(me, far);
    assert.equal(h.g.fighterInReach(me, h.units.filter(u => ['dead', 'friend'].includes(u.id))), null);
    h.run(200);
    assert.ok(me.x > 0, 'it walks on past all of them'); assert.deepEqual(h.blows, []);
    me.x = 0;
    h.add('second', 'b', 1.4); h.add('first', 'b', 1.1);
    h.run(1000);
    assert.deepEqual(h.blows, ['me>first']);
});

test('an order keeps its named unit; a building, a Wonder and a worker\'s attacker are gone after as before', () => {
    const h = setup(), me = h.add('me', 'a', 0), far = h.add('far', 'b', 40, 0, archer), near = h.add('near', 'b', 1), strike = () => h.g.fighterInReach(me, [far, near]);
    const order = more => ({ mode: 'march', target: null, threats: [], ...more });
    after(me, far);
    assert.equal(strike(), near);
    me._standingOrder = order({ target: far }); assert.equal(strike(), null, 'the order named this unit');
    me._standingOrder = order({ target: { x: 60, z: 0, type: 'town_center', health: 1 } }); assert.equal(strike(), near);
    me._standingOrder = null;
    me.attackTarget = { x: 40, z: 0, type: 'tower', health: 100 }; assert.equal(strike(), null);
    me.attackTarget = { x: 40, z: 0, isWonder: true, health: 100 }; assert.equal(strike(), null);
    me.attackTarget = far; me.type = 'worker'; assert.equal(strike(), null);
});

test('a scout and an army sent at a Wonder strike only who attacks them', () => {
    const h = setup(), me = h.add('me', 'a', 0), far = h.add('far', 'b', 40, 0, archer), near = h.add('near', 'b', 1), strike = () => h.g.fighterInReach(me, [far, near]);
    after(me, far);
    for (const order of [{ mode: 'scout', target: null }, { mode: 'march', target: { isWonder: true, x: 90, z: 0, health: 900 } }]) {
        me._standingOrder = { ...order, threats: [far] }; assert.equal(strike(), null);
        me._standingOrder = { ...order, threats: [far, near] }; assert.equal(strike(), near);
    }
});

// asp67, build 1581: "take care that the exclusion zone does not prevent melee attacks".
test('a soldier with a sword reaches a tower from outside the ring that keeps units off buildings, from every side', () => {
    for (let i = 0; i < 8; i++) {
        const h = setup(), a = i * Math.PI / 4 + .2, me = h.add('me', 'a', Math.cos(a) * 20, Math.sin(a) * 20), tower = { id: 'tower', owner: 'b', type: 'tower', x: 0, z: 0, health: 600, maxHealth: 600 };
        const ring = h.g.constructor.UNIT_BUILDING_CLEARANCE; assert.ok(h.g.attackRangeAgainst(me, tower) > ring, 'its reach goes beyond the ring');
        after(me, tower); h.run(30000);
        const d = Math.hypot(me.x, me.z); assert.ok(h.blows.length > 5 && h.blows.every(b => b === 'me>tower'), h.blows.length + ' blows'); assert.ok(d > ring && d < 5.01, 'it stands ' + d + ' from the middle');
    }
});
