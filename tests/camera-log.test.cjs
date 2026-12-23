// The camera's record in the transcript (build 1477): one line per shot, true to what was
// on screen, and the shortlist tools/video/shotlist.cjs makes of it.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = require('../tools/video/shotlist.cjs');
const plain = v => JSON.parse(JSON.stringify(v));

// The real director and the real camera maths over a small world.
function setup() {
    const scope = { console, location: { search: '' }, Date: { now: () => clock.now }, document: { getElementById: () => ({ style: {} }) } };
    const clock = { now: 1000000, step: 0 };
    scope.window = scope;
    vm.createContext(scope);
    for (const f of ['js/engine/math3d.js', 'js/director.js', 'js/camera-log.js']) vm.runInContext(read(f), scope, { filename: f });
    const lines = [], seats = ['a', 'b'].map((id, i) => ({ id, seat: i, units: [], age: 'stone',
        buildings: [{ owner: id, id: id + '-tc', type: 'town_center', x: i ? 300 : -300, z: 0, health: 1000, maxHealth: 1000 }] }));
    const game = { spectatorMode: true, gameStarted: true, _actionCam: true, clock: { get stepNo() { return clock.step; } },
        aiManager: { aiPlayers: seats }, isPlayerEliminated: () => false, effectiveSimSpeed: () => 2, terrain: { size: 800 },
        ui: {}, openAIAIManager: { matchSecondsNow: () => Math.round((clock.now - 1000000) / 1000), transcripts: { matchId: 'm1', noteInput: e => lines.push(plain(e)) } },
        _resolveCamSubject: s => (s && s.kind === 'ent' ? (s.ent.health > 0 ? s.ent : null) : s && s.units && s.units[0]) || null, _subjectZoom: () => 30 };
    const M = scope.M3D;
    const r = { canvas: { clientWidth: 1600, clientHeight: 900 }, cameraTarget: { x: 0, z: 0 }, _halfH: 60, _yaw: 0, _pitch: 0.5, _lookY: 0,
        worldToScreen(x, y, z) {
            const v = M.dimetricView(this.cameraTarget.x, this.cameraTarget.z, this._halfH / Math.tan(Math.PI / 18), this._yaw, this._pitch, this._lookY).view;
            const at = i => v[i] * x + v[i + 4] * y + v[i + 8] * z + v[i + 12], d = -at(2), t = Math.tan(Math.PI / 18);
            return d < 0.5 ? null : { x: (at(0) / d / (t * 16 / 9) + 1) / 2 * 1600, y: (1 - at(1) / d / t) / 2 * 900 };
        } };
    game.renderer = r;
    game._director = new (vm.runInContext('Director', scope))(game);
    const frame = (ms = 50) => {
        clock.now += ms; clock.step += ms / 25;
        const pose = game._actionCam && game.gameStarted ? game._director.update(clock.now) : null;
        if (pose) Object.assign(r, { cameraTarget: { x: pose.x, z: pose.z }, _halfH: pose.halfH, _yaw: pose.yaw, _pitch: pose.pitch, _lookY: pose.lookY });
        if (pose) game._director.measureCoverage(r, clock.now);
        scope.CameraLog.frame(game, r, clock.now, 0);
    };
    return { scope, clock, game, seats, r, lines, frame, run: ms => { for (let i = 0; i < ms / 50; i++) frame(); }, end: () => { game.gameStarted = false; game.arenaEndedAt = clock.now; frame(); } };
}

test('one line per shot, each beginning where the last ended, through to the end of play', () => {
    const w = setup();
    w.run(60000); w.end();
    assert.ok(w.lines.length > 4, 'the calm half of a match cuts too');
    assert.equal(w.lines[0].at, 1000050);
    for (let i = 1; i < w.lines.length; i++) {
        const a = w.lines[i - 1], b = w.lines[i];
        assert.equal(a.at + a.ms, b.at); assert.equal(b.n, a.n + 1); assert.equal(a.step[1], b.step[0]);
    }
    const last = w.lines[w.lines.length - 1];
    assert.equal(last.at + last.ms, w.game.arenaEndedAt);
    assert.ok(w.lines.every(l => l.type === 'camera' && l.shot && l.path.length && l.aspect === 1.778));
    assert.equal(w.lines[0].why, 'start');
    const base = w.lines.find(l => l.shot === 'establish');
    assert.equal(base.subject.type, 'town_center'); assert.deepEqual(base.seats, [base.seat]); assert.equal(base.who[base.seat][2], 1);
    const n = w.lines.length;
    w.run(5000);
    assert.equal(w.lines.length, n, 'nothing after the match');
});

test('a fight is recorded with its seats, the time its blows were in the picture, and what was passed over', () => {
    const w = setup(); w.run(3000);
    const t = { id: 't', owner: 'b', type: 'warrior', x: 1, z: 0, health: 100, attack: 1 };
    const u = { id: 'u', owner: 'a', type: 'archer', x: 0, z: 0, health: 100, attack: 5, range: 1, isAttacking: true, attackTarget: t };
    w.seats[0].units.push(u); w.seats[1].units.push(t);
    for (let i = 0; i < 100; i++) { if (i % 10 === 0) w.game._director.observeCombat(u, t, 1, w.clock.now, 0, 0); w.frame(); }
    w.end();
    const f = w.lines.find(l => l.shot === 'brawl');
    assert.ok(f, 'the fight has a shot');
    assert.equal(f.why, 'urgent'); assert.deepEqual([...f.seats].sort(), ['a', 'b']);
    assert.ok(f.fights[0].ms > 1500 && f.fights[0].ms <= f.ms, 'and says how long it was seen');
    assert.equal(f.who.a[0], 1); assert.ok(f.over.length && f.over.every(o => o.key !== f.key));
});

test('each point names its step, and a close picture is written down four times as often', () => {
    const w = setup(); w.game._actionCam = false;
    w.r._halfH = 40; for (let i = 0; i < 60; i++) { w.r.cameraTarget.x += 1; w.frame(); }
    w.game._actionCam = false; w.end();
    const far = w.lines[w.lines.length - 1].path;
    assert.ok(far.length >= 3 && far.length <= 5, String(far.length));
    const c = setup(); c.game._actionCam = false;
    c.r._halfH = 4; for (let i = 0; i < 60; i++) { c.r.cameraTarget.x += 1; c.frame(); }
    c.end();
    const l = c.lines[c.lines.length - 1];
    assert.ok(l.path.length >= 11 && l.path.length <= 14, String(l.path.length));
    // 50 ms are two steps in this world, and the frame that ends the match is one frame on.
    for (const p of l.path) { assert.equal(p.length, 8); assert.ok(Math.abs(p[7] - (l.step[0] + p[0] / 25)) <= 2); }
});

test('steered by hand is said so, and is not a cut', () => {
    const w = setup(); w.run(2000);
    w.game._actionCam = false; w.run(65000);
    w.r.cameraTarget = { x: 90, z: 10 }; w.run(1000);
    w.game._actionCam = true; w.game._director.reset(); w.run(1000); w.end();
    const hand = w.lines.filter(l => l.shot === 'hand');
    assert.equal(hand.length, 2, 'a long stretch goes on in a new line, so a crash loses a minute at most');
    assert.ok(hand.every(l => l.cut === false && l.key === null));
    assert.equal(hand[0].ms, 60000); assert.equal(hand[0].path.length, 1, 'a camera that stands still is written once');
    assert.deepEqual(hand[1].path[hand[1].path.length - 1].slice(1, 3), [90, 10]);
    assert.equal(w.lines[w.lines.findIndex(l => l === hand[1]) + 1].cut, true);
});

test('bubbles: whose, which turn, how long, and whether its place was in the picture', () => {
    const w = setup();
    for (let i = 0; i < 60; i++) {
        w.game.ui._bubblesUp = i < 40 ? { at: w.clock.now + 50, list: [{ seat: 'a', turn: 7, text: 'Hold the ford until the towers stand', here: true }, { seat: 'b', turn: 4, text: 'x'.repeat(400), here: false }] } : null;
        w.frame();
    }
    w.end();
    const [a, b] = w.lines[0].bubbles;
    assert.deepEqual([a.seat, a.turn, a.here], ['a', 7, true]);
    assert.ok(a.ms >= 1700 && a.ms <= 2100, 'about two seconds: ' + a.ms);
    assert.equal(b.here, false); assert.equal(b.text.length, 160);
});

test('a hidden window is owned up to; no recorder, a replay or a broken recorder cost nothing', () => {
    const w = setup(); w.run(1000); w.frame(8000); w.run(500); w.end();
    assert.equal(w.lines.reduce((n, l) => n + (l.frozen || 0), 0), 8000);
    const q = setup(); q.r.poseSource = () => null; q.run(3000); assert.equal(q.lines.length, 0, 'the analyzer over a running page is not the match');
    const n = setup(); n.game.openAIAIManager = null; n.run(3000); assert.equal(n.lines.length, 0);
    const b = setup(); const warned = []; b.scope.console = { warn: (...a) => warned.push(a) };
    b.game.openAIAIManager.transcripts.noteInput = () => { throw new Error('full'); };
    b.run(40000); assert.equal(warned.length, 1, 'said once');
});

test('another match on the page starts its own count', () => {
    const w = setup(); w.run(12000); w.game.openAIAIManager.transcripts.matchId = 'm2'; w.lines.length = 0; w.run(12000);
    assert.equal(w.lines[0].n, 1);
});

test('the shortlist places a point in the picture exactly where the renderer does', () => {
    const w = setup(), r = w.r;
    for (const [x, z, half, yaw, pitch, lookY, px, pz] of [[0, 0, 40, 0.8, 0.44, 0, 12, -20], [-120, 60, 90, 3.9, 0.3, 1, -80, 40], [5, 5, 6, 5.5, 0.17, 1, 6, 4]]) {
        Object.assign(r, { cameraTarget: { x, z }, _halfH: half, _yaw: yaw, _pitch: pitch, _lookY: lookY });
        const want = r.worldToScreen(px, 1, pz), got = S.project({ x, z, halfH: half, yaw, pitch, lookY }, 16 / 9, px, pz);
        assert.ok(Math.abs(got.x * 1600 - want.x) < 0.1 && Math.abs(got.y * 900 - want.y) < 0.1);
    }
    const line = { at: 0, path: [[0, 0, 0, 40, 350, 25, 0], [1000, 10, 0, 40, 10, 25, 0]] };
    assert.ok(Math.abs(Math.cos(S.poseAt(line, 500).yaw) - 1) < 1e-9, 'the short way round the circle');
});

// ---- the shortlist over a written record -------------------------------------------
const players = [{ id: 'a', seat: 0, name: 'Astra', civ: 'maya' }, { id: 'b', seat: 1, name: 'Opus', civ: 'viking' }];
const shot = (n, at, ms, x, z, more = {}) => Object.assign({ type: 'camera', n, t: at / 1000, at, ms, step: [at / 12.5, (at + ms) / 12.5], speed: 4, shot: 'brawl', cut: true, why: 'next',
    seats: [], aspect: 16 / 9, path: [[0, x, z, 40, 0, 25, 0]], who: {} }, more);

test('events are judged shown, small picture or missed, and the use is an uncut stretch', () => {
    const recs = [{ type: 'match', matchId: 'm', build: 1477, players },
        shot(1, 0, 20000, 0, 0), shot(2, 20000, 10000, 200, 200), shot(3, 30000, 10000, 205, 200, { cut: false }),
        shot(4, 40000, 20000, -200, -200, { small: [{ x: 0, z: 0, seats: ['a'], ms: 3000 }] }),
        // Four simulated seconds to a real one: written 2.5 s after the last blow at 17.5.
        { type: 'chronicle', kind: 'battle', t: 20, at: 20000, seats: ['a', 'b'], x: 5, z: 5, seconds: 20, sides: { a: { involved: 12, lost: 3 }, b: { involved: 9, lost: 9 } } },
        { type: 'chronicle', kind: 'town-center-lost', t: 31, at: 31000, seats: ['b', 'a'], building: 'town_center', by: 'a', x: 200, z: 205 },
        { type: 'chronicle', kind: 'town-center-lost', t: 45, at: 45000, seats: ['b', 'a'], building: 'town_center', by: 'a', x: 3, z: 0 },
        { type: 'chronicle', kind: 'wonder-raised', t: 50, at: 50000, seats: ['a'], building: 'wonder', x: 380, z: -380 },
        { type: 'chronicle', kind: 'building-lost', t: 24, at: 24000, seats: ['b', 'a'], building: 'house', by: 'a', x: 210, z: 200 },
        { type: 'chronicle', kind: 'building-lost', t: 27, at: 27000, seats: ['b', 'a'], building: 'barracks', by: 'a', x: 190, z: 210 }];
    const r = S.build(recs, { base: -12000 }), by = k => r.events.filter(e => e.kind === k);
    const battle = by('battle')[0];
    assert.equal(battle.shown, 'shown');
    assert.ok(Math.abs(battle.tape[0] - 24.5) < 0.1 && Math.abs(battle.tape[1] - 29.5) < 0.1, 'the fight itself, not when it was written: ' + battle.tape);
    assert.equal(battle.what, 'Battle: Astra loses 3 of 12, Opus loses 9 of 9');
    assert.ok(battle.use.from >= 12 && battle.use.to <= 32, 'inside its take');
    const [first, second] = by('town-center-lost').sort((a, b) => a.matchSecond - b.matchSecond);
    assert.equal(first.shown, 'shown');
    assert.ok(first.use.from < 42 && first.use.to > 42, 'a shot that carried on is one take');
    assert.equal(second.shown, 'small picture'); assert.equal(second.use, null);
    assert.equal(by('wonder-raised')[0].shown, 'missed');
    assert.equal(by('building-lost').length, 1); assert.match(by('building-lost')[0].what, /2 buildings \(house, barracks\) to Astra/);
    assert.deepEqual(r.refilm.map(e => e.what), ['Opus loses a Town Center to Astra', 'Astra raises a Wonder']);
    assert.equal(r.events[0], first, 'the best scene first');
    assert.match(S.report(r), /BEST SCENES[\s\S]*Town Center[\s\S]*NOT IN THE MAIN PICTURE[\s\S]*raises a Wonder/);
    assert.doesNotMatch(S.report(r, { seat: 'nobody' }), /Town Center to/);
    // The town falling and the Town Center with it share their stretch of tape: one entry.
    const listed = S.report(r).split('WORDS')[0].split('\n').filter(l => /^\s+\d+\. /.test(l));
    assert.equal(listed.length, 2); assert.match(listed[0], /Town Center to Astra; Opus loses 2 buildings/);
    const twins = S.build([{ type: 'match', players: players.map(p => Object.assign({}, p, { name: 'Same' })) }, shot(1, 0, 5000, 0, 0)], { base: 0 });
    assert.deepEqual(twins.match.seats, ['Same (maya)', 'Same (viking)']);
});

test('quotes: only words long enough up, with their speaker in the picture', () => {
    const up = (more) => Object.assign({ seat: 'a', turn: 3, text: 'We take the ford before winter comes', ms: 1500, here: true }, more);
    const q = S.quotesOf([shot(1, 0, 5000, 0, 0, { bubbles: [up(), up({ turn: 9, here: false, ms: 5000 }), up({ turn: 5, ms: 900 })] }),
        shot(2, 5000, 5000, 0, 0, { bubbles: [up(), up({ turn: undefined, plan: true, ms: 2000 })] }),
        shot(3, 60000, 5000, 0, 0, { bubbles: [up({ turn: 30, ms: 2500 })] })]);
    assert.deepEqual(q.map(x => x.turn), [3, 30], 'the same words much later are another quote'); assert.equal(q[0].ms, 3000); assert.equal(q[0].turn, 3);
});

test('the tape is laid on the record by its cuts, through missing and foreign ones', () => {
    const cuts = [10, 13.1, 19.4, 21, 28.8, 33.3, 41.7, 44, 52.6, 60.2];
    const seen = cuts.filter((c, i) => i !== 3).map(c => c + 0.74 + 0.01).concat([15, 37, 55.5]);
    const m = S.matchCuts(cuts, seen);
    assert.ok(Math.abs(m.shift - 0.75) < 0.03, 'shift ' + m.shift); assert.equal(m.hits, 9); assert.ok(m.second < 5);
});

test('older readers of a transcript are not disturbed: no turn, no marker, no input', () => {
    const scope = vm.createContext({ console, window: {}, t: k => k });
    vm.runInContext(read('js/analyzer.js') + '\nthis.TA = TranscriptAnalyzer;', scope);
    const a = new scope.TA(); 
    a.load([JSON.stringify({ type: 'match', startedAt: 0, players }), JSON.stringify(shot(1, 0, 5000, 0, 0))].join('\n'));
    assert.equal(a.camera.length, 1); assert.equal(a.markers.length, 0); assert.equal(a.order.length, 0); assert.equal(a.parseErrors, 0);
    const M = require('../js/manifest.js');
    assert.ok(!M.rules.includes('js/camera-log.js') && !M.rules.includes('js/director.js'), 'outside the rules: old matches keep their replays');
});
