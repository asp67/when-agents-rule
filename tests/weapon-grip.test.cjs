'use strict';
// Every weapon is held, not stuck on (build 1481). Spears began in the fist, riders tipped
// their lances backwards as they struck, the charioteer never struck at all, a priest's
// staff crossed his face, and a sling stood out like a stick.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

const scope = { console, window: {} };
vm.createContext(scope);
for (const f of ['js/simulation/rng.js', 'js/simulation/math.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), scope);
for (const name of ['math3d', 'mesh', 'units']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js/engine', name + '.js'), 'utf8'), scope);
    Object.assign(scope, scope.window);
}
const U = scope.EngineUnits, M = scope.M3D, Mesh = scope.EngineMesh;
const at = (m, p) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
const CIVS = ['greek', 'egyptian', 'persian', 'yamato', 'roman', 'viking', 'maya'];
const AGES = ['stone', 'neolithic', 'bronze', 'iron'];
const FOOT = ['militia', 'warrior', 'champion', 'hoplite', 'phalanx', 'samurai', 'legionary', 'berserker', 'jaguar_warrior', 'engineer', 'scout'];
const RANGED = ['archer', 'crossbowman', 'elite_archer', 'plumed_archer', 'slinger', 'axe_thrower'];
const HORSE = ['scout_cavalry', 'cavalry', 'heavy_cavalry', 'equites', 'horse_carriage'];
const ALL = [['worker', 'worker'], ['priest', 'priest'], ...FOOT.map(u => ['infantry', u]), ...RANGED.map(u => ['ranged', u]), ...HORSE.map(u => ['cavalry', u])];
const action = (type, unit) => type === 'priest' ? 'channel' : type === 'ranged' && unit !== 'slinger' && unit !== 'axe_thrower' ? 'shoot' : 'attack';
const pose = (type, unit, anim, extra = {}) => U.pose(type, anim, 0.4, 0, { stride: 0.7, stepWeight: anim === 'walk' ? 1 : 0, spear: U.SPEARMEN[unit],
    sling: unit === 'slinger', crossbow: unit === 'crossbowman', cart: unit === 'horse_carriage', twohand: unit === 'samurai',
    longbow: unit === 'elite_archer' || unit === 'plumed_archer', ...extra }).mats;
const shown = m => Math.abs(m[0]) + Math.abs(m[1]) + Math.abs(m[2]) > 1e-6;
const held = parts => parts.filter(p => p.attachment);
// Where the weapon's own axis starts and ends, in front of and behind the palm.
const along = pieces => {
    const inv = p => { const f = p.gripFrame, o = [f[12], f[13], f[14]]; return q => (q[0] - o[0]) * f[4] + (q[1] - o[1]) * f[5] + (q[2] - o[2]) * f[6]; };
    let lo = Infinity, hi = -Infinity;
    for (const p of pieces) { const v = Mesh[p.kind](...p.args).positions, y = inv(p); for (let i = 0; i < v.length; i += 3) { const s = y(at(p.m, [v[i], v[i + 1], v[i + 2]])); lo = Math.min(lo, s); hi = Math.max(hi, s); } }
    return [lo, hi];
};

test('every weapon of every people and age runs through the palm that holds it', () => {
    let seen = 0;
    for (const [type, unit] of ALL) for (const civ of CIVS) for (const age of AGES) {
        const parts = U.parts(type, { civ, unit, age, metal: age === 'iron' ? 'iron' : 'bronze', badge: 'circle' }), pieces = held(parts);
        assert.ok(pieces.length, unit);
        const palm = parts.find(p => p.tex === 'skin' && p.bone === (pieces[0].bone === 'tool' ? 'wristR' : pieces[0].bone) && pieces[0].grip.every((v, i) => Math.abs(v - p.m[12 + i]) < 1e-6));
        assert.ok(palm, unit + ': the palm hangs on the bone the weapon hangs on');
        if (pieces[0].attachment === 'crossbow' || pieces[0].attachment === 'sling') continue;   // a stock and a cord have no shaft along the palm
        const [lo, hi] = along(pieces);
        assert.ok(lo < -0.05 && hi > 0.2, `${unit} ${civ} ${age}: from ${lo.toFixed(2)} to ${hi.toFixed(2)}`);
        seen++;
    }
    assert.ok(seen > 600);
});

test('a spear and a lance have a shaft behind the hand, and no butt goes into the ground', () => {
    for (const [type, unit] of ALL) {
        const pieces = held(U.parts(type, { civ: 'greek', unit, age: 'iron', metal: 'iron' }));
        const long = /spear|lance|javelin/.test(pieces[0].attachment);
        if (long) {
            const [lo, hi] = along(pieces);
            assert.ok(-lo > 0.24 * (hi - lo), `${unit}: ${(-lo / (hi - lo)).toFixed(2)} of the shaft is behind the hand`);
        }
        for (const [anim, extra] of [['idle', {}], ...[0, .4, .8, 1.2, 1.6, 2, 2.4].map(stride => ['walk', { stride }]), ...[0, .1, .3, .5, .7, .82, .9, .999].map(strike => [action(type, unit), { strike }]), ...(type === 'worker' ? [0, .15, .3, .46, .6, .75, .9].map(work => ['farm', { work }]) : [])]) {
            const mats = pose(type, unit, anim, extra);
            if (type === 'worker') {
                if (anim === 'farm') assert.ok(!shown(mats.tool) && shown(mats.sickle) && shown(mats.sheaf));
                else { assert.ok(!shown(mats.sickle) && !shown(mats.sheaf)); assert.deepEqual([...mats.tool], [...mats.wristR], 'the axe is in his fist'); }
            }
            let low = Infinity;
            // (An arrow that is not on the string is drawn at no size at all, and so are a worker's sickle and straw while he has his axe.)
            for (const p of pieces.filter(p => !/^(arrow|tool|sickle|sheaf)$/.test(p.bone) || shown(mats[p.bone]))) { const v = Mesh[p.kind](...p.args).positions, m = M.multiply(mats[p.bone] || M.identity(), p.m); for (let i = 0; i < v.length; i += 3) low = Math.min(low, at(m, [v[i], v[i + 1], v[i + 2]])[1]); }
            assert.ok(low > 0.02, `${unit} ${anim} ${JSON.stringify(extra)}: ${low.toFixed(2)} above the ground`);
        }
    }
});

test('spears and lances thrust: level through the blow, furthest forward when the damage falls', () => {
    for (const [type, unit] of ALL.filter(([t, u]) => t === 'cavalry' || U.SPEARMEN[u])) {
        const p = held(U.parts(type, { civ: 'greek', unit, age: 'iron' }))[0];
        const tip = strike => { const m = pose(type, unit, 'attack', { strike })[p.bone], f = M.multiply(m, p.gripFrame), a = at(f, [0, 0, 0]), b = at(f, [0, 1, 0]); return { z: b[2], lean: Math.atan2(b[2] - a[2], b[1] - a[1]) }; };
        const cycle = Array.from({ length: 50 }, (_, i) => tip(i / 50));
        for (const c of cycle) assert.ok(c.lean > 1.3 && c.lean < 1.75, `${unit}: ${c.lean.toFixed(2)} from upright`);
        const home = tip(0.9999).z;
        assert.ok(cycle.every(c => c.z <= home + 1e-3), unit + ' is furthest forward on the blow');
        assert.ok(home - Math.min(...cycle.map(c => c.z)) > (unit === 'horse_carriage' ? 0.15 : 0.3), unit + ' goes a visible way');
    }
    for (const [p, q] of [[0.15999, 0.16001], [0.79999, 0.80001], [0.99999, 0]]) {
        const [a, b] = [p, q].map(strike => pose('infantry', 'hoplite', 'attack', { strike }).foreR);
        assert.ok(Array.from(a).every((v, i) => Math.abs(v - b[i]) < 1e-3), 'no jump at ' + p);
    }
});

test('no weapon has a gap in it, from butt to point', () => {
    for (const [type, unit] of ALL) for (const age of AGES) {
        const pieces = held(U.parts(type, { civ: 'roman', unit, age, metal: age === 'iron' ? 'iron' : 'bronze' }));
        if (!/spear|sword|lance|javelin|axe|club|mallet/.test(pieces[0].attachment)) continue;
        const spans = pieces.filter(p => !p.arrow).map(p => along([p])).sort((a, b) => a[0] - b[0]);
        let end = spans[0][1];
        for (const [lo, hi] of spans) { assert.ok(lo < end + 0.004, `${unit} ${age}: nothing between ${end.toFixed(3)} and ${lo.toFixed(3)}`); end = Math.max(end, hi); }
    }
});

// The legionary and the Roman warrior share helmet and shield (build 1515).
test('the legionary carries his pilum upright, its point above the helmet, and nobody takes it for a sword', () => {
    const weapon = unit => held(U.parts('infantry', { civ: 'roman', unit, age: 'bronze', metal: 'bronze' }));
    assert.equal(weapon('warrior')[0].attachment, 'sword');
    assert.equal(weapon('legionary')[0].attachment, 'spear');
    const shank = weapon('legionary').find(p => p.kind === 'cylinder' && p.tex === 'bronze'), shaft = weapon('legionary').find(p => p.kind === 'cylinder' && p.tex === 'wood');
    assert.ok(shank.args[1] < shaft.args[1] && shank.args[2] > 0.5, 'a long bare shank of metal, thinner than the shaft');
    for (const [anim, extra] of [['idle', {}], ...[0, .6, 1.2, 1.8, 2.4].map(stride => ['walk', { stride }])]) {
        const p = weapon('legionary')[0], f = M.multiply(pose('infantry', 'legionary', anim, extra)[p.bone], p.gripFrame), a = at(f, [0, 0, 0]), b = at(f, [0, 1.54, 0]);
        assert.ok(b[1] > 2.0, `${anim}: the point is at ${b[1].toFixed(2)}`);
        assert.ok(Math.abs(Math.atan2(b[2] - a[2], b[1] - a[1])) < 0.4, `${anim}: ${Math.atan2(b[2] - a[2], b[1] - a[1]).toFixed(2)} from upright`);
    }
});

test('the staff stays clear of the face, the sling whirls, the quiver lies over the cape', () => {
    const staff = held(U.parts('priest', { civ: 'egyptian', unit: 'priest' }))[0];
    const f = M.multiply(pose('priest', 'priest', 'channel')[staff.bone], staff.gripFrame), lean = Math.atan2(at(f, [0, 1, 0])[2] - f[14], at(f, [0, 1, 0])[1] - f[13]);
    assert.ok(lean > 0 && lean < 0.4, 'upright in the raised hand: ' + lean.toFixed(2));
    const s = U.slingAngles;
    for (const p of [0.2, 0.4, 0.88]) for (const k of [0, 1]) {
        const d = Math.abs(s(p - 1e-6)[k] - s(p + 1e-6)[k]) % (2 * Math.PI);
        assert.ok(Math.min(d, 2 * Math.PI - d) < 1e-3, 'continuous at ' + p);
    }
    const wrap = Math.abs(s(0.999999)[1] - s(0)[1]) % (2 * Math.PI);
    assert.ok(Math.min(wrap, 2 * Math.PI - wrap) < 1e-3 && Math.abs(s(0.999999)[0] - s(0)[0]) < 1e-3);
    assert.ok(s(0.4)[1] - s(0.88)[1] > 4 * Math.PI - 0.1, 'twice round before the cast');
    const quiver = (unit) => U.parts('ranged', { civ: 'persian', unit }).find(p => p.kind === 'cylinder' && p.tex === 'bark').m[14];
    assert.ok(quiver('elite_archer') < quiver('archer') - 0.1);
});
