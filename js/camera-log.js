// ============================================================================
// The camera's own record: what the spectator picture showed, shot by shot.
//
// A match recorded with OBS is hours of picture, and the transcript said what happened
// but not whether the camera was there. Whoever cuts a video from it had to look. One
// line per shot goes into the transcript (type "camera"): when it ran, where the camera
// stood and went, why it cut there and what it passed over, who was in the picture, which
// fight, and which decision bubbles could be read. tools/video/shotlist.cjs reads it, and
// the analyzer's auto camera follows it (js/camera-replay.js).
//
// It reads the match, the director and the renderer, and changes none of them.
//
//   n        number of the shot            cut     false: the last shot carried on
//   t, at    match second, wall clock      ms      how long it ran, on the wall clock
//   step     [first, last] simulation step speed   simulation speed it began at
//   shot     the director's shot type, or "hand" while a viewer steers
//   key      the director's name for the subject       why  start, urgent, better, ended,
//   seat     whose shot it is, if one seat's                next, picked, same (carried on)
//   seats    every seat in the fight or the meeting    over the best shots passed over
//   subject  what the camera was on        second  what it pulled to, or the enemy
//   path     [ms, x, z, halfH, yaw, pitch, lookY, step] about once a second while it moves;
//            halfH is half the height of ground in the picture, angles in degrees. From build
//            1487 with the simulation step, and four times a second in a close picture
//   aspect   width over height of the picture          night  0 full day .. 1 full night
//   who      seat -> most of its [soldiers, workers, buildings] in the picture at once
//   fights   blows being struck in the picture: { key, seats, ms }
//   bubbles  decision bubbles up: { seat, turn, text, ms, here }, here: its place in view
//   small    fights in the second camera's small picture: { seats, x, z, ms }
//   frozen   ms in which no frame was drawn (the window was hidden)     paused  ms paused
// ============================================================================
(function () {
    const TICK_MS = 250;            // how often the picture is looked over
    const PATH_MS = 1000;           // how often the camera's place is written down
    const CLOSE_MS = 250, CLOSE = 15;   // ... and with less than this half height of ground in the picture,
                                    // where a walking unit is a good part of it a second further on
    const MAX_MS = 60000;           // a longer shot goes on in a new line: a crash loses at most this
    const EDGE = 0.04;              // of the picture: nearer its edge does not count as in it
    const TEXT = 160;
    const deg = r => Math.round(r * 1800 / Math.PI) / 10, one = v => Math.round(v * 10) / 10;

    class CameraLog {
        constructor(game) { this.game = game; this.cur = null; this.n = 0; this.matchId = null; }

        // Once per drawn frame, with the picture's camera in place.
        static frame(game, renderer, now, night) {
            try {
                if (!game) return;
                (game._cameraLog || (game._cameraLog = new CameraLog(game))).frame(renderer, now, night);
            } catch (e) { CameraLog.failed(e); }
        }
        // The match is over, or its record is about to be handed out.
        static close(game) {
            try { if (game && game._cameraLog) game._cameraLog.close(); } catch (e) { CameraLog.failed(e); }
        }
        // The log never costs the match a frame; it says once that it broke.
        static failed(e) { if (!CameraLog._said) { CameraLog._said = true; console.warn('[camera log]', e); } }

        recorder() {
            const m = this.game.openAIAIManager, tr = m && m.transcripts;
            return tr && tr.matchId && tr.noteInput ? tr : null;
        }

        frame(r, now, night) {
            const g = this.game, tr = this.recorder();
            if (!tr || !g.spectatorMode || !g.gameStarted || r.replayMode || r.poseSource) { this.close(); return; }
            if (tr.matchId !== this.matchId) { this.matchId = tr.matchId; this.cur = null; this.n = 0; }
            const d = g._actionCam ? g._director : null, shot = (d && d.shot) || null;
            let c = this.cur;
            if (c && now - c.lastFrame > 1000) c.frozen += now - c.lastFrame;
            if (!c || c.ref !== shot || now - c.at >= MAX_MS) {
                const goesOn = !!c && c.ref === shot;
                this.close(now);
                c = this.cur = this.open(r, shot, goesOn, now);
            }
            c.lastFrame = now;
            c.pose = [r.cameraTarget.x, r.cameraTarget.z, r._halfH, r._yaw, r._pitch, r._lookY || 0];
            c.night = Math.max(c.night, night || 0);
            if (now - c.lastPath >= (r._halfH < CLOSE ? CLOSE_MS : PATH_MS) || !c.path.length) this.mark(c, now);
            if (now - c.lastTick >= TICK_MS || !c.ticked) this.look(c, r, d, shot, now);
        }

        open(r, shot, goesOn, now) {
            const g = this.game, key = shot ? shot.key : null;
            return {
                ref: shot, n: ++this.n, at: now, t: this.seconds(), step0: this.step(),
                speed: g.effectiveSimSpeed ? g.effectiveSimSpeed() : 1,
                cut: goesOn ? false : shot ? !shot.joined : false,
                why: goesOn ? 'same' : (shot && (shot.why || (shot.type === 'selected' ? 'picked' : null))) || null, over: (!goesOn && shot && shot.over) || null, key,
                subject: shot ? this.describe(shot.subject) : null,
                second: shot && shot.pose && shot.pose.second ? this.describe({ kind: 'ent', ent: shot.pose.second }) : null,
                aspect: r.canvas && r.canvas.clientHeight ? Math.round(r.canvas.clientWidth / r.canvas.clientHeight * 1000) / 1000 : null,
                lastFrame: now, lastPath: -Infinity, lastTick: now, ticked: false,
                path: [], pose: null, night: 0, frozen: 0, paused: 0,
                who: new Map(), fights: new Map(), bubbles: new Map(), small: new Map()
            };
        }

        seconds() {
            const m = this.game.openAIAIManager;
            return m && m.matchSecondsNow ? m.matchSecondsNow() : null;
        }
        step() { return (this.game.clock && this.game.clock.stepNo) || 0; }
        seats() { return (this.game.aiManager && this.game.aiManager.aiPlayers) || []; }

        // What a subject is, in words a reader without the match can use.
        describe(s) {
            if (!s) return null;
            const id = e => e.handle != null ? e.handle : e.id;
            if (s.kind === 'ent' && s.ent) {
                const e = s.ent, out = { type: e.type, seat: e.owner, id: id(e), x: one(e.x), z: one(e.z) };
                if (e.isWonder) out.wonder = true;
                if (e.underConstruction) out.building = true;
                if (e.maxHealth) out.hp = Math.round(e.health / e.maxHealth * 100);
                return out;
            }
            const units = (s.units || []).filter(Boolean);
            if (!units.length) return null;
            const types = {};
            for (const u of units) types[u.type] = (types[u.type] || 0) + 1;
            return { units: types, seat: units[0].owner, ids: units.slice(0, 12).map(id) };
        }

        mark(c, now) {
            c.lastPath = now;
            const p = c.pose, at = [now - c.at, one(p[0]), one(p[1]), one(p[2]), deg(p[3]), deg(p[4]), one(p[5]), this.step()];
            const last = c.path[c.path.length - 1];
            if (last && last.every((v, i) => i === 0 || i === 7 || v === at[i])) return;   // it stands still
            c.path.push(at);
        }

        // Who and what is in the picture now.
        look(c, r, d, shot, now) {
            const g = this.game, past = c.ticked ? Math.min(1000, now - c.lastTick) : 0;
            c.lastTick = now; c.ticked = true;
            const add = (map, key, make) => {
                let e = map.get(key);
                if (!e) map.set(key, e = Object.assign(make(), { ms: 0 }));
                e.ms += past;
                return e;
            };
            if (g.pauseState === 'paused') c.paused += past;
            const w = r.canvas.clientWidth, h = r.canvas.clientHeight;
            const shown = e => {
                if (!(e.health > 0)) return false;
                const s = r.worldToScreen(e.x, 1, e.z);
                return !!s && s.x >= w * EDGE && s.x <= w * (1 - EDGE) && s.y >= h * EDGE && s.y <= h * (1 - EDGE);
            };
            for (const p of this.seats()) {
                let army = 0, workers = 0, buildings = 0;
                for (const u of p.units) if (shown(u)) { if (u.type === 'worker') workers++; else army++; }
                for (const b of p.buildings) if (shown(b)) buildings++;
                if (!army && !workers && !buildings) continue;
                const was = c.who.get(p.id);
                if (!was) c.who.set(p.id, [army, workers, buildings]);
                else { was[0] = Math.max(was[0], army); was[1] = Math.max(was[1], workers); was[2] = Math.max(was[2], buildings); }
            }
            // The director has just measured which fights have both sides in the picture.
            // Steered by hand nobody measures it: the reader goes by the path instead.
            if (d) for (const e of d.encounters) {
                if (d._visibleEncounters && d._visibleEncounters.has(e.key)) {
                    const f = add(c.fights, e.key, () => ({ key: e.key, seats: [], x: Math.round(e.x), z: Math.round(e.z) }));
                    for (const p of e.participants) if (p.owner != null && !f.seats.includes(p.owner)) f.seats.push(p.owner);
                }
            }
            const ui = g.ui;
            const up = ui && ui._bubblesUp && Date.now() - ui._bubblesUp.at < 400 ? ui._bubblesUp.list : [];
            for (const b of up) {
                const text = String(b.text || '').slice(0, TEXT);
                const e = add(c.bubbles, b.seat + '|' + (b.turn == null ? '' : b.turn) + '|' + text,
                    () => Object.assign({ seat: b.seat }, b.turn == null ? {} : { turn: b.turn }, b.plan ? { plan: true } : {}, { text, here: false }));
                if (b.here) e.here = true;
            }
            const second = ui && ui._second && ui._second.cur, box = second && document.getElementById('secondCam');
            if (box && box.style.display !== 'none') add(c.small, second.key,
                () => ({ seats: second.seats.slice(), x: Math.round(second.x), z: Math.round(second.z) }));
        }

        close(now) {
            const c = this.cur, tr = this.recorder();
            this.cur = null;
            if (!c || !tr || tr.matchId !== this.matchId || !c.pose) return;
            // After the match nothing is drawn for this log: its last shot ends where play did.
            const end = Math.max(c.at, now != null ? now
                : (!this.game.gameStarted && this.game.arenaEndedAt) || c.lastFrame);
            c.lastPath = end; this.mark(c, end);
            const shot = c.ref, ais = this.seats();
            const whose = shot && shot.seat != null ? ais.find(a => a.seat === shot.seat) : null;
            const fights = [...c.fights.values()], seats = new Set();
            for (const f of fights) if (shot && f.key === c.key.replace(/:close$/, '')) f.seats.forEach(s => seats.add(s));
            if (whose) seats.add(whose.id);
            for (const s of [c.subject, c.second]) if (s && s.seat != null) seats.add(s.seat);
            if (c.subject && c.subject.hp != null && shot.subject.ent) {
                const e = shot.subject.ent;
                c.subject.hpEnd = Math.max(0, Math.round((e.health || 0) / e.maxHealth * 100));
            }
            const line = { type: 'camera', n: c.n, t: c.t, at: c.at, ms: end - c.at, step: [c.step0, this.step()], speed: c.speed,
                // A blow that landed turned "imminent" into the fight itself: the shot is what it became.
                shot: shot ? shot.type : 'hand', cut: c.cut, why: c.why, key: c.key, seat: whose ? whose.id : null, seats: [...seats],
                aspect: c.aspect, path: c.path, night: Math.round(c.night * 100) / 100, who: Object.fromEntries(c.who) };
            if (c.over && c.over.length) line.over = c.over;
            if (c.subject) line.subject = c.subject;
            if (c.second) line.second = c.second;
            if (fights.length) line.fights = fights;
            if (c.bubbles.size) line.bubbles = [...c.bubbles.values()];
            if (c.small.size) line.small = [...c.small.values()];
            if (c.frozen) line.frozen = c.frozen;
            if (c.paused) line.paused = c.paused;
            tr.noteInput(line);
        }
    }

    if (typeof window !== 'undefined') window.CameraLog = CameraLog;
    if (typeof module !== 'undefined' && module.exports) module.exports = CameraLog;
})();
