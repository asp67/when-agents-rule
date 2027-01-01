// What the analyzer's re-simulation shows besides the units (asp67, b1032): the world's
// own match clock for the daylight, its fights for the strategic layer's battle rings,
// the rules' renderer calls replayed on the stage's entities, and a picked decision that
// stays picked.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const { Realm } = require('../tools/bench/realm.cjs');
const WarResim = require('../js/resim.js');

test('the scene carries the match clock, the rules clock and the fights, ids as plain arrays', () => {
    const m = new Realm({ seed: 7 });
    const [a, b] = m.startFixture(['greek', 'persian']);
    m.addBuilding(a, 'town_center', -120, 0); m.addBuilding(b, 'town_center', 120, 0);
    for (let i = 0; i < 4; i++) { m.addUnit(a, 'militia', -2, i * 2); m.addUnit(b, 'militia', 2, i * 2); }
    const ca = m.scripted(a); m.scripted(b);
    m.command(ca, 'attack_target', { targetX: 2, targetZ: 3, reason: 'fight' });
    const replay = Object.create(WarResim.Replay.prototype);
    replay.game = m.game;
    m.run(2000);
    const s1 = replay.scene();
    m.run(4000);
    const s2 = replay.scene();
    assert.ok(s2.matchMs > s1.matchMs && s1.matchMs > 0, 'the match clock runs: ' + s1.matchMs + ' -> ' + s2.matchMs);
    assert.equal(s2.simNow, m.game.simNow());
    assert.ok(s2.battles.length >= 1, 'the fight is there');
    const side = Object.values(s2.battles[0].sides)[0], kind = Object.values(side.involved)[0];
    assert.ok(Array.isArray(kind.ids) && kind.ids.length > 0, 'ids cross the worker boundary as an array');
    assert.doesNotThrow(() => JSON.stringify(s2), 'posted as a message: plain data');
});

function ui() {
    const scope = vm.createContext({ console, t: k => k, document: { getElementById: () => null } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', scope);
    return Object.create(scope.UI.prototype);
}

test("the rules' renderer calls are replayed on the stage's own entities", () => {
    const u = ui(), calls = [];
    const rec = name => (...args) => calls.push([name, ...args]);
    u.game = { renderer: { spawnProjectile: rec('proj'), flashHit: rec('hit'), spawnDust: rec('dust'), spawnBattleRing: rec('ring') } };
    const soldier = { id: 5, x: 1, z: 1 }, tower = { id: 7, x: 9, z: 9 };
    const rs = { ents: new Map([['u5', soldier], ['b7', tower]]) };
    u.anResimFx(rs, [
        { k: 'proj', from: { x: 9, y: 4.6, z: 9 }, to: { x: 1, y: 1, z: 1 }, kind: 'stone', shooter: { id: 7, b: true } },
        { k: 'hit', e: { id: 5, b: false, x: 1, z: 1 } },
        { k: 'hit', e: { id: 99, b: false, x: 3, z: 4 } },   // gone by this frame: its ring stays
        { k: 'dust', x: 2, y: 1.2, z: 2, count: 6, color: 1 },
        { k: 'ring', x: 5, z: 6 },
    ]);
    assert.deepEqual(calls.map(c => c[0]), ['proj', 'hit', 'ring', 'dust', 'ring']);
    assert.equal(calls[0][4], tower, 'the shooter is the stage tower');
    assert.equal(calls[1][1], soldier, 'the flash is on the stage soldier');
    assert.deepEqual(calls[2].slice(1), [3, 4]);
    u.anResimFx(rs, null);
    assert.equal(calls.length, 5, 'a landing after a jump shows nothing it skipped');
});

test('the daylight runs on the world clock, and a picked decision stays picked at its step', () => {
    const u = ui();
    u.game = {};
    u.anRenderWonder = u.anRenderTab = () => {};
    u.anResimIntents = () => {};
    const a = { order: [{ _sec: 30 }, { _sec: 5 }, { _sec: 40 }], cursor: 0, seek(i) { this.cursor = i; }, current() { return this.order[this.cursor]; } };
    u.analyzer = a;
    // Two seats' decisions landed at step 10 (the second was asked earlier: _sec 5).
    const rs = { marks: [{ step: 10, idx: 0 }, { step: 10, idx: 1 }, { step: 20, idx: 2 }], step: 12, matchMs: 61000 };
    rs.markAt = new Map(rs.marks.map(m => [m.idx, m.step]));
    u.anResimFollow(rs);
    assert.equal(u.game._environmentSeconds, 61, 'from the match clock, not the decisions');
    assert.equal(a.cursor, 0, 'the reader picked the first of the two at step 10: kept');
    a.cursor = 2;
    u.anResimFollow(rs);
    assert.equal(a.cursor, 1, 'a pick the world has not reached yet gives way to where the world is');
    a.cursor = 2; rs.step = 4;
    u.anResimFollow(rs);
    assert.equal(a.cursor, 0, 'before the first answer has landed: the first decision');
    rs.step = 25; rs.matchMs = 62000;
    u.anResimFollow(rs);
    assert.deepEqual([a.cursor, u.game._environmentSeconds], [2, 62]);
});

// asp67, 3 Oct 2026 (b1046): the analyzer's auto camera zoomed out of a long settlement fight
// in waves, to the whole island. Each frame's scene names a unit's target as a plain copy,
// and the director added every copy to the fight -- frozen, never dying -- and a unit gone
// from the scene kept its last health, so the director never let go of it either.
test('the replay director sees stage entities: one target, not a copy per frame, and the dead are dead', () => {
    const scope = vm.createContext({ console, t: k => k, document: { getElementById: () => null }, location: { search: '' } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/director.js'), 'utf8')
        + fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager; this.D = Director;', scope);
    scope.createUnit = (type, x, z, owner) => ({ type, x, z, owner, health: 100, attack: 10, range: 1, speed: 1 });
    const u = Object.create(scope.UI.prototype);
    const noop = () => {};
    u.game = { renderer: { _yaw: 0, addUnit: noop, killUnit: noop, removeUnit: noop, addBuilding: noop, killBuilding: noop, removeBuilding: noop },
        terrain: { size: 800 }, isPlayerEliminated: () => false };
    const rs = { ents: new Map(), speed: 1 };
    u._anResim = rs;
    const world = u.anDirectorWorld(rs);
    const d = rs.director = new scope.D(world);
    let now = 1e6;
    const unit = (id, x, extra = {}) => Object.assign({ id, type: 'warrior', x, z: 0, health: 100, isMoving: false, isAttacking: false,
        isHarvesting: false, isBuilding: false, carryingResource: 0, attackTimer: 0, carryingResourceType: null,
        targetX: null, targetZ: null, task: null, attackTarget: null }, extra);
    const frame = (x, withVictim) => {
        const prey = unit('prey', x + 1), hunter = unit('hunter', x, { isAttacking: true, attackTarget: { id: 'prey', x: x + 1, z: 0, health: 100, owner: 'b' } });
        const seats = [{ id: 'a', seat: 0, civilization: 'greek', epoch: 'stone', units: [hunter].concat(withVictim ? [unit('victim', 2, { health: 30 })] : []), buildings: [] },
                       { id: 'b', seat: 1, civilization: 'persian', epoch: 'stone', units: [prey], buildings: [] }];
        u.anResimDraw(rs, { seats, nodes: [], battles: [], simNow: now }, null);
        now += 100; d.scanThreats(now);
    };
    for (let i = 0; i <= 50; i++) frame(i, i < 10);          // the fight walks 50 across the ground; the victim dies at frame 10
    const f = d.liveFights(now).find(x => x.active || x.imminent);
    assert.ok(f, 'the fight is seen');
    const stage = new Set(rs.ents.values());
    const parts = [...f.encounter.participants];
    assert.ok(parts.every(p => stage.has(p) || p.health <= 0), 'every participant is a stage entity');
    assert.equal(parts.filter(p => p.health > 0).length, 2, 'the hunter and its prey, once each: ' + parts.length);
    assert.ok(f.r < 5, 'framed on the fight where it is now: r=' + f.r);
});

// asp67, 1 Nov (b1143): in a replay a building showed no health bar until about half its
// health was gone. The stage made each entity once, with the maximum health of the age it
// was first seen in; an age-up raised the rules' maximum and the health with it, and the
// stage's health then stood above its own stale maximum. The scene now carries the rules'
// maximum, and the stage follows it.
test('the stage follows the rules\' maximum health through an age-up and research', () => {
    const scope = vm.createContext({ console, t: k => k, document: { getElementById: () => null }, location: { search: '' } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', scope);
    scope.createUnit = (type, x, z, owner) => ({ type, x, z, owner, health: 40, maxHealth: 40 });
    scope.createBuilding = (type, x, z, owner) => ({ type, x, z, owner, health: 600, maxHealth: 600 });
    const u = Object.create(scope.UI.prototype), noop = () => {};
    u.game = { renderer: { addUnit: noop, killUnit: noop, removeUnit: noop, addBuilding: noop, killBuilding: noop, removeBuilding: noop, rebuildBuildingMesh: noop } };
    const rs = { ents: new Map(), speed: 1 };
    const draw = (age, b, w) => u.anResimDraw(rs, { seats: [{ id: 'a', seat: 0, civilization: 'greek', epoch: age,
        units: [Object.assign({ id: 'w1', type: 'warrior', x: 0, z: 0 }, w)],
        buildings: [Object.assign({ id: 'b1', type: 'barracks', age, x: 5, z: 5, underConstruction: false }, b)] }], nodes: [], battles: [], simNow: 0 }, null);
    draw('stone', { health: 600, maxHealth: 600 }, { health: 40, maxHealth: 40 });
    draw('iron', { health: 1200, maxHealth: 1200 }, { health: 50, maxHealth: 50 });   // aged up; armour researched
    const bld = rs.ents.get('bb1'), war = rs.ents.get('uw1');
    assert.deepEqual([bld.health, bld.maxHealth], [1200, 1200], 'full health is a full bar');
    assert.deepEqual([war.health, war.maxHealth], [50, 50]);
    draw('iron', { health: 1100, maxHealth: 1200 }, { health: 50, maxHealth: 50 });
    assert.ok(bld.health / bld.maxHealth < 1, 'the first damage shows');
});

// b1145: a jump either way is one request to the worker, never a restart, and only the
// frame at the jump's step ends it -- a frame for an earlier request, still on its way,
// used to end it at once (asp67, 1 Nov: "starting a replay a second time breaks").
test('a jump is sent at once, either way, and ends only with the frame at its step', () => {
    const scope = vm.createContext({ console, t: k => k, document: { getElementById: () => null, visibilityState: 'visible' }, location: { search: '' } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', scope);
    const u = Object.create(scope.UI.prototype), posted = [];
    u.anResimStart = () => { throw new Error('a jump must not restart the replay'); };
    u.anResimDraw = () => {}; u.anResimFollow = () => {}; u.anResimHud = () => {};
    const rs = u._anResim = { status: 'running', step: 50000, target: 50000, busy: false, playing: true, ents: new Map(),
        worker: { postMessage: m => posted.push(m) } };
    u.anResimSeek(12000);   // back
    assert.equal(JSON.stringify(posted), JSON.stringify([{ type: 'to', step: 12000 }]));
    assert.equal(rs.seekTo, 12000);
    const frame = step => ({ type: 'frame', step, checked: 1, ok: true, scene: { matchMs: step * 25, seats: [], nodes: [] }, fx: [], indexed: 48000 });
    u.anResimMessage(rs, frame(50020));   // the playback frame asked for before the jump
    assert.equal(rs.seekTo, 12000, 'an earlier frame does not end the jump');
    u.anResimMessage(rs, frame(12000));
    assert.equal(rs.seekTo, null, 'the frame at its step does');
    assert.equal(rs.step, 12000);
    u.anResimSeek(90000);   // forward, far
    assert.equal(posted[posted.length - 1].step, 90000);
    rs.status = 'certified';
    u.anResimToggle();   // ↺ at the end: back to the start, not a rebuild
    assert.equal(posted[posted.length - 1].step, 0);
    assert.equal(rs.playing, true);
});

// The replay's sound (b1320): it sounds while it plays, at up to 4x, and the rules' sounds
// are played on the stage's own entities, or where they happened when those are gone.
test('the replay sounds while it plays, at speeds a listener can follow', () => {
    const u = ui();
    assert.equal(u.anResimSoundPace(), 0, 'no replay: silence');
    const rs = u._anResim = { playing: true, status: 'running', seekTo: null, speed: 4 };
    assert.equal(u.anResimSoundPace(), 4);
    rs.speed = 1; assert.equal(u.anResimSoundPace(), 1);
    for (const [k, v] of [['speed', 16], ['playing', false], ['seekTo', 1200], ['status', 'certified']]) {
        const was = rs[k]; rs[k] = v;
        assert.equal(u.anResimSoundPace(), 0, k + ' ' + v);
        rs[k] = was;
    }
});

test("the rules' sounds are played on the stage's entities, at the stage's camera", () => {
    const u = ui(), calls = [];
    let on = true;
    u.game = { sound: {
        active: () => on,
        emit: (kind, at, volume) => calls.push(['emit', kind, at, volume]),
        notify: (kind, persist, caption) => calls.push(['notify', kind, persist, caption]),
        completed: (kind, e, owner, detail) => calls.push(['completed', kind, e, owner, detail]),
    } };
    const soldier = { id: 5, x: 1, z: 1 }, site = { id: 7, x: 9, z: 9 }, home = { id: 8, x: 20, z: 0 };
    const rs = { ents: new Map([['u5', soldier], ['b7:site', site], ['b8', home]]),
        world: { aiManager: { aiPlayers: [{ id: 'p1', buildings: [home] }] } } };
    u.anDirectorWorld = () => rs.world;
    u.anResimSound(rs, { m: 'emit', kind: 'heal', at: { id: 5, b: false, x: 0, z: 0 }, volume: .18 });
    u.anResimSound(rs, { m: 'emit', kind: 'impact', at: { x: 3, z: 4 }, volume: .28 });
    u.anResimSound(rs, { m: 'emit', kind: 'bow', at: { id: 7, b: true, x: 9, z: 9 }, volume: .21 });
    u.anResimSound(rs, { m: 'notify', kind: 'ageUp', persist: false, caption: { age: 'bronze' } });
    u.anResimSound(rs, { m: 'completed', kind: 'research', e: null, owner: 'p1', civ: 'greek', name: null, detail: { name: 'Wheel' } });
    assert.equal(calls[0][2], soldier, 'on the stage entity, so it follows it');
    assert.equal(JSON.stringify(calls[1][2]), '{"x":3,"z":4}', 'a hit with no entity sounds where it happened');
    assert.equal(calls[2][2], site, 'a building still under construction is its site');
    assert.deepEqual(calls[3].slice(1), ['ageUp', false, { age: 'bronze' }]);
    assert.equal(calls[4][3].buildings[0], home, 'a research is heard at its seat\'s buildings on stage');
    assert.equal(calls[4][4].name, 'Wheel');
    assert.equal(calls[4][4].civilization, 'greek');
    on = false; calls.length = 0;
    u.anResimSound(rs, { m: 'emit', kind: 'impact', at: { x: 3, z: 4 }, volume: .28 });
    assert.deepEqual(calls, [], 'nothing while the sound is not active');
});

// 29 Dec 2026 (b1566): the replayed stage hid an emptied node and left its amount full, and
// the ground's shade, the grass and the stage a tree is felled to are drawn from the amount.
// Ten minutes into a match 64 emptied nodes still lay in shade and 29 used ones stood untouched.
test('the stage gives every node what is left in it, forwards, back and on the still board', () => {
    const u = ui(), tree = (x, amount) => ({ type: 'wood', x, z: 0, amount, health: 300, mesh: { trunk: { visible: true }, leaves: { visible: true } } });
    const bush = { type: 'food', x: 50, z: 0, amount: 300, health: 300, mesh: { visible: true } };
    const resources = [tree(10.3, 300), tree(20.2, 300), bush];
    u.game = { renderer: {}, terrain: { resources } };
    u.anDirectorWorld = () => ({ aiManager: {} });
    const rs = { ents: new Map(), speed: 1 }, left = () => resources.map(r => r.amount);
    const shown = () => resources.map(r => r.mesh.trunk ? r.mesh.trunk.visible && r.mesh.leaves.visible : r.mesh.visible);
    const at = nodes => u.anResimDraw(rs, { seats: [], battles: [], simNow: 0, nodes }, null);
    at([{ type: 'wood', x: 10.3, z: 0, amount: 120 }, { type: 'food', x: 50, z: 0, amount: 300 }]);
    assert.deepEqual([left(), shown()], [[120, 0, 300], [true, false, true]], 'one half felled, one gone');
    at([{ type: 'wood', x: 10.3, z: 0, amount: 300 }, { type: 'wood', x: 20.2, z: 0, amount: 200 }, { type: 'food', x: 50, z: 0, amount: 300 }]);
    assert.deepEqual([left(), shown()], [[300, 200, 300], [true, true, true]], 'a jump back stands them up again');
    u.anStageNodes([{ type: 'wood', x: 10, z: 0, amount: null }]);
    assert.deepEqual([left(), shown()], [[300, 0, 0], [true, false, false]], 'found, but no amount said: full; not found: nothing');
});

test('the still board knows what the states up to then listed', () => {
    const T = require('node:vm').createContext({ console });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/analyzer.js'), 'utf8') + '\nthis.T = TranscriptAnalyzer;', T);
    const node = { left: [[10, 300, 'a'], [40, 220, 'a'], [50, 300, 'b'], [90, 60, 'b']] };
    assert.equal(T.T.leftIn(node, 5), null);
    assert.equal(T.T.leftIn(node, 60), 220, 'b has not been back and still lists the old amount');
    assert.equal(T.T.leftIn(node, 60, 'b'), 300, 'but it is what b believes');
    assert.equal(T.T.leftIn(node, 95), 60);
    assert.equal(T.T.leftIn({}, 95), null);
});

// asp67, 1 January 2027 (b1591): "priest and trebuchets have no animation for their actions
// in the replay". The picture reads a healing timer, a throw and an aim off the rules' own
// entities, and the replay's entities never had them; what is drawn by the rules' clock
// stood still besides, because the page's own game does during a replay.
test('a healing priest, a throwing trebuchet and its aim reach the stage\'s entities, and its clock runs', () => {
    const scope = vm.createContext({ console, t: k => k, document: { getElementById: () => null }, location: { search: '' } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', scope);
    scope.createUnit = (type, x, z, owner) => ({ type, x, z, owner, health: 40, maxHealth: 40 });
    scope.createBuilding = (type, x, z, owner) => ({ type, x, z, owner, health: 600, maxHealth: 600 });
    const u = Object.create(scope.UI.prototype), noop = () => {}, shots = [];
    const r = { addUnit: noop, killUnit: noop, removeUnit: noop, addBuilding: noop, killBuilding: noop, removeBuilding: noop, rebuildBuildingMesh: noop,
        spawnProjectile: (...a) => shots.push(a) };
    u.game = { renderer: r };
    const rs = { ents: new Map(), speed: 1 };
    const draw = (simNow, more, fx) => u.anResimDraw(rs, { nodes: [], battles: [], simNow, seats: [
        { id: 'a', seat: 0, civilization: 'greek', epoch: 'iron', units: [Object.assign({ id: 'p', type: 'priest', x: 0, z: 0, health: 20 }, more.priest), Object.assign({ id: 't', type: 'advanced_trebuchet', x: 4, z: 0, health: 90 }, more.engine)],
          buildings: [Object.assign({ id: 's', type: 'trebuchet', age: 'iron', x: 8, z: 0, health: 90 }, more.standing)] },
        { id: 'b', seat: 1, civilization: 'persian', epoch: 'iron', units: [], buildings: [{ id: 'tw', type: 'tower', age: 'iron', x: 20, z: 0, health: 300 }] }] }, fx);
    const timing = { releaseAt: 5380, landAt: 6980 };
    draw(5000, { priest: { healFx: 250 }, engine: { aim: 'tw', throwAt: 5000 }, standing: { aim: 'tw', throwAt: 4000 } },
        [{ k: 'proj', from: { x: 6, y: 7, z: 0 }, to: { x: 20, y: 3, z: 0 }, kind: 'boulder', shooter: { id: 't', b: false }, timing }]);
    const at = k => rs.ents.get(k);
    assert.deepEqual([at('up')._healFxTimer, at('ut')._throwAt, at('bs')._throwAt], [250, 5000, 4000]);
    assert.equal(at('ut')._aim, at('btw'), 'it aims at the stage\'s own tower');
    assert.equal(at('bs')._aim, at('btw'));
    assert.deepEqual(shots[0][4], timing, 'the stone leaves the sling and lands on the rules\' clock');
    assert.equal(r.replaySimNow, 5000);
    draw(5050, { priest: { healFx: 250 } });
    assert.equal(at('ut')._aim, null, 'no target any more: it turns no further');
    assert.equal(at('ut')._throwAt, undefined);
    assert.equal(r.replaySimNow, 5050);
});

test('the picture takes the replay\'s clock while one plays, and the match\'s own otherwise', () => {
    const src = fs.readFileSync(path.join(__dirname, '../js/engine/gamerenderer.js'), 'utf8').replace(/\r\n/g, '\n');
    const body = src.match(/        _rulesNow\(\) \{\n([\s\S]*?)\n        \}/)[1];
    const now = new Function(body), game = { simNow: () => 77 };
    assert.equal(now.call({ game, replayMode: false, replaySimNow: null }), 77);
    assert.equal(now.call({ game, replayMode: true, resimPlaying: true, replaySimNow: 5000 }), 5000);
    assert.equal(now.call({ game, replayMode: true, resimPlaying: false, replaySimNow: 5000 }), 77);
    assert.equal(now.call({ game: null }), 0);
    // The arm, the stone in flight, what a worker's stroke and trodden ground go by: all of it.
    for (const fn of ['_siegePose(', '_workTime(', '_treadGround(']) {
        const i = src.indexOf('\n        ' + fn), j = src.indexOf('\n        }\n', i);
        assert.ok(i > 0 && /this\._rulesNow\(\)/.test(src.slice(i, j)), fn + ' asks for the rules\' clock');
    }
    assert.match(src, /const nowSim = this\._rulesNow\(\);/);
});
