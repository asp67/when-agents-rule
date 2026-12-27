// Build 1523: the auto camera lets the sky into its calm shots. A lower angle with the subject
// in the lower third, never in a fight, never where the subject would be hidden, never where no
// sky is drawn, and turned toward a low sun or moon.
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const RAD = Math.PI / 180;

function setup({ sky = true, resources = [], land = null, sun = 60, moon = -40, dawn = 0, sunAz = 246 } = {}) {
    const scope = { console, location: { search: '' } };
    vm.createContext(scope);
    vm.runInContext(read('js/director.js'), scope);
    const get = n => vm.runInContext(n, scope), Director = get('Director');
    const players = ['a', 'b'].map((id, seat) => ({ id, seat, units: [], buildings: [], age: 'stone' }));
    const at = (el, az) => ({ el, dir: [Math.cos(el * RAD) * Math.cos(az * RAD), Math.sin(el * RAD), Math.cos(el * RAD) * Math.sin(az * RAD)] });
    const renderer = { _yaw: 0, _land: land, canvas: { clientWidth: 1600, clientHeight: 900 }, _skyOn: () => sky,
        _heavens: { sun: at(sun, sunAz), moon: at(moon, 20), dawn }, unitFacing: () => 0 };
    const game = { aiManager: { aiPlayers: players }, isPlayerEliminated: () => false, effectiveSimSpeed: () => 1,
        terrain: { size: 800, resources }, renderer, getAllBuildings: () => players.flatMap(p => p.buildings),
        _resolveCamSubject: s => s.kind === 'ent' ? s.ent : s.units ? s.units[0] : null, _subjectZoom: () => 30 };
    const d = new Director(game);
    d.candidates = () => [];
    const tc = (p, x, z) => { const b = { owner: p.id, id: p.id + 'tc', type: 'town_center', x, z, health: 100, maxHealth: 100 }; p.buildings.push(b); return b; };
    // A shot as the director makes one: composed, opened to the sky, begun.
    const shoot = (type, key, pose, now = 1e6) => { d.openToSky(type, key, pose); d.shot = d.begin(type, key, 50, pose, now); d.shot.until = d.shot.planned = now + 8000; return d.update(now); };
    const scout = (x = 0, z = 0) => ({ owner: 'a', type: 'militia', x, z, health: 40, speed: 1, attack: 4 });
    const scoutPose = u => ({ x: u.x, z: u.z, yaw: 0, halfH: 26, subject: { kind: 'units', units: [u] } });
    return { d, game, players, renderer, tc, shoot, scout, scoutPose, SKY: get('DIR_SKY'), SHOTS: get('DIR_SHOTS'), BODY: get('DIR_BODY') };
}
const horizonAt = pitch => (10 - pitch / RAD) / 20;       // share of the picture that is sky, over flat ground

test('the lens shows sky only below ten degrees: every low angle is, none of the old ones showed more than a sliver', () => {
    const { SKY, SHOTS, BODY } = setup();
    for (const [name, s] of Object.entries(SKY)) {
        assert.ok(SHOTS[name], name);
        assert.ok(s.tilt >= 5 && s.tilt <= 7.5, name);
        assert.ok(horizonAt(SHOTS[name].pitch) < 0.02, name + ' had none');
        // The subject stays well inside the picture: above its bottom sixth.
        assert.ok(!s.drop || s.drop <= 0.55, name);
    }
    assert.ok(BODY.high + 0.5 < 10 - BODY.tilt, 'the whole disc is below the top of the picture');
    // Fights, what is under attack, the sweep that compares and the overview stay where they were.
    for (const name of ['brawl', 'imminent', 'pov', 'compare', 'overview', 'selected']) assert.equal(SKY[name], undefined, name);
});

test('a scout in the open is filmed from low down, at the same size, sharp where it stands', () => {
    const { shoot, scout, scoutPose, SKY } = setup();
    const u = scout(10, 20), p = shoot('scout', 'scout:a', scoutPose(u));
    assert.ok(Math.abs(p.pitch - 6 * RAD) < 1e-9); assert.equal(p.halfH, 26); assert.equal(p.yaw, 0, 'still along its way');
    assert.ok(Math.abs(p.lookY - SKY.scout.drop * 26) < 1e-9);
    assert.deepEqual([p.focus.x, p.focus.y, p.focus.z, p.focus.amount], [10, 1, 20, 0], 'where the sharp line lies, and no more blur than its height gives');
});

test('no sky drawn: every shot is the one it always was', () => {
    const { shoot, scout, scoutPose, SHOTS, d } = setup({ sky: false, sun: 1 });
    const p = shoot('scout', 'scout:a', scoutPose(scout()));
    assert.equal(p.pitch, SHOTS.scout.pitch); assert.equal(p.lookY, 0); assert.equal(p.focus, null);
    assert.equal(d._skyDue.size, 0);
});

test('a town, its workers and a site are shown from above and from low down in turn, each seat for itself', () => {
    const { shoot, players, tc, SHOTS } = setup(), a = tc(players[0], 0, 0), b = tc(players[1], 300, 0);
    const pose = t => ({ x: t.x, z: t.z, yaw: 0, halfH: 46, subject: { kind: 'ent', ent: t } }), low = p => p.pitch < 8 * RAD;
    const seen = [];
    for (let i = 0; i < 4; i++) { seen.push(low(shoot('establish', 'base:a', pose(a), 1e6 + i * 1e5))); shoot('overview', 'overview', { x: 0, z: 0, yaw: 0, halfH: 280, subject: { kind: 'point', x: 0, z: 0 } }, 1e6 + i * 1e5 + 5e4); }
    assert.deepEqual(seen, [false, true, false, true]);
    assert.equal(low(shoot('establish', 'base:b', pose(b), 3e6)), false, 'the other seat starts from above');
    assert.equal(SHOTS.establish.pitch, 0.58);
});

test('a hidden subject: another side is tried, then the old angle', () => {
    const wood = (x, z) => ({ type: 'wood', amount: 100, x, z });
    // The camera at yaw 0 stands toward +z. One tree there: it goes round it.
    let s = setup({ resources: [wood(0, 10)] }), p = s.shoot('scout', 'scout:a', s.scoutPose(s.scout()));
    assert.ok(p.pitch < 8 * RAD && Math.abs(Math.abs(p.yaw) - Math.PI / 4) < 1e-9, 'an eighth round: ' + p.yaw);
    // Trees on every side it may take: from above, as ever.
    s = setup({ resources: [wood(0, 10), wood(7, 7), wood(-7, 7)] }); p = s.shoot('scout', 'scout:a', s.scoutPose(s.scout()));
    assert.equal(p.pitch, s.SHOTS.scout.pitch); assert.equal(p.yaw, 0);
    // Behind the subject, or felled: in nobody's way.
    s = setup({ resources: [wood(0, -10), { ...wood(0, 10), amount: 0 }] }); p = s.shoot('scout', 'scout:a', s.scoutPose(s.scout()));
    assert.ok(p.pitch < 8 * RAD && p.yaw === 0);
    // Where it is going counts: a wood it will be behind in a moment.
    s = setup({ resources: [wood(24, 12), wood(36, 12)] });
    const u = Object.assign(s.scout(), { isMoving: true, targetX: 200, targetZ: 0 }); p = s.shoot('scout', 'scout:a', s.scoutPose(u));
    assert.notEqual(p.yaw, 0);
    // A house, and a hill.
    s = setup(); s.players[1].buildings.push({ owner: 'b', type: 'house', x: 0, z: 12, health: 50, maxHealth: 50 });
    assert.equal(s.d.clearView(s.scoutPose(s.scout()), 0, 6 * RAD, 0.45), false);
    s = setup({ land: { at: (x, z) => z > 15 && z < 35 ? 9 : 0 } });
    assert.equal(s.d.clearView(s.scoutPose(s.scout()), 0, 6 * RAD, 0.45), false);
    assert.equal(s.d.clearView(s.scoutPose(s.scout()), Math.PI, 6 * RAD, 0.45), true);
});

test('its own building is not in its way, and a hidden town keeps its turn for the next time', () => {
    const wood = [[0, 12], [9, 9], [-9, 9], [-12, 8], [12, 8], [4, 13], [-4, 13]].map(([x, z]) => ({ type: 'wood', amount: 100, x, z }));
    const s = setup({ resources: wood }), t = s.tc(s.players[0], 0, 0), pose = () => ({ x: 0, z: 0, yaw: 0, halfH: 46, subject: { kind: 'ent', ent: t } });
    s.d.openToSky('establish', 'base:a', pose());
    let p = pose(); s.d.openToSky('establish', 'base:a', p);
    assert.equal(p.tilt, undefined, 'a wood before it on every side');
    s.game.terrain.resources = [];
    p = pose(); s.d.openToSky('establish', 'base:a', p);
    assert.ok(p.tilt > 0, 'the wood gone, it gets its low shot');
});

test('a low sun or moon: the camera turns to it, off the middle, now on one side and now on the other', () => {
    for (const [name, sky] of [['sun', { sun: 2.5, dawn: 0 }], ['moon', { moon: 1.5, dawn: 0 }], ['sun', { sun: 0.4, dawn: 1 }], ['moon', { moon: 2, dawn: 1 }]]) {
        const s = setup(sky), t = s.tc(s.players[0], 0, 0), b = s.renderer._heavens[name], gaps = [];
        for (let i = 0; i < 2; i++) {
            const pose = { x: 0, z: 0, yaw: 0, halfH: 46, subject: { kind: 'ent', ent: t } }; s.d.openToSky('establish', 'base:a', pose);
            assert.equal(pose.body, name); assert.ok(Math.abs(pose.tilt - 5 * RAD) < 1e-9);
            gaps.push(s.d.angleGap(pose.yaw, Math.atan2(-b.dir[0], -b.dir[2])) / RAD);
        }
        assert.ok(gaps.every(g => Math.abs(Math.abs(g) - 7) < 1e-6) && gaps[0] * gaps[1] < 0, name + ' ' + gaps);
    }
});

test('it turns only so far: a march is still filmed along its way, a contact not turned at all', () => {
    // Sun behind the camera's back for a scout heading the other way.
    const s = setup({ sun: 2, sunAz: 90 }), u = s.scout();       // the sun toward +z, the camera at yaw 0 looks toward -z
    let p = s.scoutPose(u); s.d.openToSky('scout', 'scout:a', p);
    assert.equal(p.body, undefined); assert.equal(p.yaw, 0); assert.ok(Math.abs(p.tilt - 6 * RAD) < 1e-9);
    const n = setup({ sun: 2, sunAz: 270 }), v = n.scout();
    p = n.scoutPose(v); n.d.openToSky('scout', 'scout:a', p); assert.equal(p.body, 'sun');
    p = { ...n.scoutPose(v), subject: { kind: 'ent', ent: v } }; n.d.openToSky('contact', 'contact:a~b', p); assert.equal(p.body, undefined); assert.equal(p.yaw, 0);
});

test('a sun that is high, or that will be gone before the shot is half over, turns nobody', () => {
    for (const sky of [{ sun: 12 }, { sun: 0.3, dawn: 0 }, { sun: 4.1, dawn: 1 }, { moon: -3, dawn: 0 }]) {
        const s = setup(sky); assert.equal(s.d.lowBody(s.renderer), null, JSON.stringify(sky));
    }
});

test('a contact goes on at the height of the scout it cuts from', () => {
    const wood = [[0, 10], [7, 7], [-7, 7]].map(([x, z]) => ({ type: 'wood', amount: 100, x, z }));
    const s = setup({ resources: wood }), u = s.scout(), them = { ...s.scout(200, -200), owner: 'b' };
    s.shoot('scout', 'scout:a', s.scoutPose(u));
    s.game.terrain.resources = [];
    const p = { ...s.scoutPose(u), subject: { kind: 'ent', ent: u }, second: them }; s.d.openToSky('contact', 'contact:a~b', p);
    assert.equal(p.tilt, undefined);
});

test('close-ups vary: every second one is lower, and one with a low sun behind it is taken when a side is clear', () => {
    let s = setup(); const u = s.scout(), next = () => { const p = s.d.closeupPose(u); s.d.openToSky('closeup', 'close:a:march', p); return p; };
    assert.deepEqual([next(), next(), next(), next()].map(p => p.tilt != null), [false, true, false, true]);
    // A tripod shot stands where its own height says.
    const p = s.d.closeupPose(u); p.eye = s.d.closeupEye(p); const before = p.eye[1];
    s.d.openToSky('closeup', 'close:a:work', p); assert.equal(p.tilt, undefined);
    const q = s.d.closeupPose(u); q.eye = s.d.closeupEye(q); s.d.openToSky('closeup', 'close:a:work', q);
    assert.ok(q.eye[1] < before - 0.5 && q.eye[1] > 1.5, 'lower, and still above the grass: ' + q.eye[1]);
    // The unit faces +z, its clear sides are 0.6 and 1.2 either way of it. The sun beyond -1.2:
    s = setup({ sun: 2 }); const yaw = -1.2; s.renderer._heavens.sun.dir = [-Math.sin(yaw), 0.03, -Math.cos(yaw)];
    const c = s.d.closeupPose(u); s.d.openToSky('closeup', 'close:a:march', c);
    assert.equal(c.body, 'sun'); assert.ok(Math.abs(c.yaw - yaw) < 1e-9);
});

test('a low close-up needs its view clear where the unit is going, too', () => {
    const s = setup(), u = Object.assign(s.scout(), { isMoving: true, targetX: 0, targetZ: 200 });
    const next = () => { const p = s.d.closeupPose(u); s.d.openToSky('closeup', 'close:a:scout', p); return p; };
    next(); assert.ok(next().tilt > 0, 'in the open');
    // A wood it will walk behind: the unit is still seen now, so the shot is made, from its old height.
    const p0 = s.d.closeupPose(u), dx = Math.sin(p0.yaw), dz = Math.cos(p0.yaw);
    s.game.terrain.resources = [24, 36].map(on => ({ type: 'wood', amount: 100, x: dx * 6, z: on + dz * 6 }));
    next(); const p = next(); assert.ok(p && p.tilt === undefined);
});

test('the push in keeps the subject on its line of the picture, and a continued shot keeps its height', () => {
    const s = setup(), t = s.tc(s.players[0], 0, 0), pose = () => ({ x: 0, z: 0, yaw: 0, halfH: 46, subject: { kind: 'ent', ent: t } });
    s.shoot('wonder', 'wonder:a', pose(), 1e6);
    const a = s.d.update(1e6), b = s.d.update(1e6 + 7000);
    assert.ok(b.halfH < a.halfH * 0.95 && Math.abs(a.lookY / a.halfH - b.lookY / b.halfH) < 1e-9);
    // The same town again without a cut: not raised or lowered on the way.
    const e = setup(), o = e.tc(e.players[0], 0, 0), again = () => ({ x: 0, z: 0, yaw: 0, halfH: 46, subject: { kind: 'ent', ent: o } });
    const one = e.shoot('establish', 'base:a', again(), 1e6), two = e.shoot('establish', 'base:a', again(), 1e6 + 9000);
    assert.equal(two.cut, false); assert.equal(two.pitch, one.pitch); assert.equal(two.lookY, one.lookY);
});

test('a fight is never lowered, whatever stands in the sky', () => {
    const s = setup({ sun: 2 });
    for (const type of ['brawl', 'imminent', 'pov', 'compare', 'overview', 'selected']) {
        const pose = { x: 0, z: 0, yaw: 0.5, halfH: 25, subject: { kind: 'point', x: 0, z: 0 } }; s.d.openToSky(type, type + ':a', pose);
        assert.deepEqual(Object.keys(pose), ['x', 'z', 'yaw', 'halfH', 'subject'], type); assert.equal(pose.yaw, 0.5);
    }
});
