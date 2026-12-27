// ============================================================================
// The recorded camera, played back.
//
// Since build 1477 a watched match writes down what its auto camera showed, shot by shot
// (js/camera-log.js). The analyzer's Playback runs the same match step by step, and with
// its auto camera on it goes where that camera went: the same shots, the same cuts, at the
// step they were made. Where nothing was recorded, or somebody steered by hand, the
// analyzer's own director (js/director.js) takes over.
//
// The record is in wall-clock milliseconds, the replay in simulation steps. They run
// together while the match does. A lockstep match stands still while its models think and
// a paused one until it goes on, and the camera moved on meanwhile: that part has no step
// of its own and is left out. While the window was hidden no picture was drawn and the shot
// on screen ran on, for minutes if need be: it ends where the picture did. From build 1487 each point of the path names its step.
// ============================================================================
(function () {
    const PATH_MS = 1000;       // a point about once a second, none while the camera stood still
    const CLOSE_MS = 250, CLOSE = 15;   // ... from build 1487 more of them in a close picture (js/camera-log.js)
    const HOLD_MS = 2000;       // played faster than recorded, a shot is on screen this long at least
    const FAST = 1.5;           // ... from this many times the recorded pace on
    const UNSEEN_MS = 2000;     // longer than this without a picture, and the shot is over
    const WIDEN = 1.5;          // a narrower picture steps back this far at most
    const RAD = Math.PI / 180, STEPS = 20;   // simulation steps in a second at speed 1
    const num = Number.isFinite;

    // A slope at every point that never overshoots (Fritsch and Carlson): a camera that comes
    // to rest rests, and one that turns does not swing past.
    function slopes(rows, j) {
        const n = rows.length, d = [], m = new Array(n).fill(0);
        for (let i = 0; i + 1 < n; i++) d.push((rows[i + 1].v[j] - rows[i].v[j]) / (rows[i + 1].s - rows[i].s));
        if (n < 2) return m;
        m[0] = d[0]; m[n - 1] = d[n - 2];
        for (let i = 1; i + 1 < n; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
        return m;
    }

    // One line's path as [{ s: step, v: [x, z, halfH, yaw, pitch, lookY] }], and the step it was
    // seen until.
    function rowsOf(line, still) {
        const [s0, s1] = line.step, n = s1 - s0, ms = Math.max(1, line.ms);
        const pts = line.path.filter(p => Array.isArray(p) && p.length >= 6 && p.slice(0, 6).every(num));
        if (!pts.length) return { rows: [], to: s0 };
        // What of the line's time the world stood still for, and when that began.
        let idle = 0, from = 0;
        if (still.lockstep) {
            idle = Math.max(0, ms - n * 1000 / (STEPS * (line.speed > 0 ? line.speed : 1)));
            const at = still.steps.find(s => s >= s0 && s <= s1);
            if (idle < 500 || at == null) idle = 0;
            else from = (at - s0) / n * (ms - idle);
        } else if (line.paused > 0) {
            idle = Math.min(line.paused, ms - 1);
            const at = still.pauses.find(t => t >= line.at && t <= line.at + ms);
            from = at == null ? 0 : Math.min(at - line.at, ms - idle);
        }
        const stepAt = t => s0 + n * Math.max(0, Math.min(1, (t <= from ? t : Math.max(from, t - idle)) / (ms - idle)));
        // A hidden window draws nothing, or a picture every other second. The shot would have
        // been over long before, so what was seen of it is what came first.
        const seen = line.frozen > UNSEEN_MS ? Math.max(0, ms - line.frozen) : ms;
        const rows = [];
        let last = null;
        for (const p of pts) {
            if (p[0] > seen) break;
            const v = [p[1], p[2], p[3], p[4], p[5], num(p[6]) ? p[6] : 0];
            const s = num(p[7]) ? Math.max(s0, Math.min(s1, p[7])) : stepAt(p[0]);
            if (last) {
                // The short way round the circle.
                v[3] += Math.round((last.v[3] - v[3]) / 360) * 360;
                // A while without a point: it stood still until one interval before this one.
                const every = num(p[7]) && p[3] < CLOSE ? CLOSE_MS : PATH_MS;
                if (p[0] - last.t > every * 1.5) {
                    const rest = num(p[7]) ? s - (s - last.s) * every / (p[0] - last.t) : stepAt(p[0] - every);
                    rows.push({ s: Math.max(last.s, rest), v: last.v });
                }
            }
            rows.push({ s, v });
            last = { t: p[0], s, v };
        }
        return { rows, to: seen < ms ? Math.round(stepAt(seen)) : s1 };
    }

    // One place per step. Several mean the world stood still while the camera went on: a shot
    // begins with the last of them and ends with the first, and in between it goes from
    // where it was before to where it was after.
    function tidy(rows) {
        rows.sort((a, b) => a.s - b.s);
        const groups = [];
        for (const r of rows) {
            const g = groups[groups.length - 1];
            if (g && r.s - g[0].s < 0.5) g.push(r); else groups.push([r]);
        }
        const same = g => g.every(r => r.v.every((x, j) => Math.abs(x - g[0].v[j]) < 0.05));
        return groups.map((g, i) => i === 0 ? g[g.length - 1] : i === groups.length - 1 || same(g) ? g[0] : null).filter(Boolean);
    }

    class RecordedCamera {
        // Null when the recording has no auto camera in it.
        static from(a) {
            const lines = (a && a.camera) || [];
            if (!lines.length) return null;
            const cam = new RecordedCamera(lines, {
                lockstep: !!(a.header && a.header.lockstepSliceMs),
                steps: [...new Set((a.inputs || []).filter(i => i.kind === 'batch' && num(i.step)).map(i => i.step))].sort((x, y) => x - y),
                pauses: (a.markers || []).filter(m => m.type === 'match_event' && m.kind === 'paused' && num(m.at)).map(m => m.at).sort((x, y) => x - y)
            });
            return cam.shots.length ? cam : null;
        }

        constructor(lines, still = {}) {
            still = Object.assign({ lockstep: false, steps: [], pauses: [] }, still);
            this.shots = [];
            let shot = null, broken = true, n = null;
            for (const l of lines) {
                const ok = l && Array.isArray(l.step) && num(l.step[0]) && num(l.step[1]) && num(l.ms) && num(l.at) && Array.isArray(l.path);
                if (!ok || l.shot === 'hand') { broken = true; n = ok ? l.n : null; continue; }
                if (l.cut !== false || l.n !== n + 1) broken = true;
                n = l.n;
                if (l.step[1] <= l.step[0]) continue;   // the world stood still for all of it
                const { rows, to } = rowsOf(l, still);
                if (!rows.length || to <= l.step[0]) { broken = true; continue; }
                const part = { from: l.step[0], type: String(l.shot), ms: l.ms, subject: l.subject || null, second: l.second || null };
                if (!broken && shot && shot.to === l.step[0]) {
                    // The same take in a new line: its turns go on from where they were.
                    const turn = Math.round((shot.rows[shot.rows.length - 1].v[3] - rows[0].v[3]) / 360) * 360;
                    if (turn) for (const r of rows) r.v = r.v.map((x, j) => j === 3 ? x + turn : x);
                    shot.rows.push(...rows); shot.to = to; shot.parts.push(part);
                } else {
                    shot = { from: l.step[0], to, speed: l.speed > 0 ? l.speed : 1, aspect: l.aspect > 0 ? l.aspect : null, rows, parts: [part] };
                    this.shots.push(shot);
                }
                broken = false;
            }
            this.shots.sort((a, b) => a.from - b.from);
            for (const s of this.shots) { s.rows = tidy(s.rows); s.m = [0, 1, 2, 3, 4, 5].map(j => slopes(s.rows, j)); }
            this.cur = -1; this.since = 0; this.step = null; this.last = null;
        }

        // The shot that ran at a step, or -1.
        find(step) {
            const L = this.shots;
            let lo = 0, hi = L.length - 1, at = -1;
            while (lo <= hi) { const mid = (lo + hi) >> 1; if (L[mid].from <= step) { at = mid; lo = mid + 1; } else hi = mid - 1; }
            return at >= 0 && step < L[at].to ? at : -1;
        }

        // Where the camera stood in a shot at a step; before and after it, at its ends.
        static place(shot, step) {
            const r = shot.rows;
            let i = 0;
            while (i + 2 < r.length && r[i + 1].s <= step) i++;
            const a = r[i], b = r[i + 1];
            if (!b || step <= a.s) return a.v;
            if (step >= b.s) return b.v;
            const h = b.s - a.s, t = (step - a.s) / h, t2 = t * t, t3 = t2 * t;
            return a.v.map((x, j) => (2 * t3 - 3 * t2 + 1) * x + (t3 - 2 * t2 + t) * h * shot.m[j][i]
                + (3 * t2 - 2 * t3) * b.v[j] + (t3 - t2) * h * shot.m[j][i + 1]);
        }

        // The replay's step as a clock without corners: the world comes in whole steps and
        // sometimes late, and a camera that followed them would tremble.
        clock(step, now, perSec) {
            const dt = this.last == null ? Infinity : (now - this.last) / 1000;
            this.last = now;
            if (dt > 0.5 || Math.abs(step - this.step) > Math.max(40, perSec)) { this.step = step; return true; }
            const on = this.step + perSec * Math.max(0, dt);
            this.step = on + (step - on) * Math.min(1, dt * 4);
            return false;
        }

        // The camera for this frame, or null where the recording has none. perSec: steps a
        // second the replay plays at, 0 while it stands. aspect: of the picture it is for.
        pose(step, now, { perSec = 0, aspect = null } = {}) {
            const jumped = this.clock(step, now, perSec), was = this.shots[this.cur];
            const fast = !!was && perSec > FAST * STEPS * was.speed;
            let i = this.find(this.step);
            if (!jumped && was && i !== this.cur && fast && now - this.since < HOLD_MS) i = this.cur;
            const cut = jumped || i !== this.cur;
            if (i !== this.cur || jumped) this.since = now;
            this.cur = i;
            if (i < 0) return null;
            const shot = this.shots[i], v = RecordedCamera.place(shot, this.step);
            // What the recorded picture showed from side to side stays in a narrower one.
            const wide = shot.aspect && aspect > 0 ? Math.max(1, Math.min(WIDEN, shot.aspect / aspect)) : 1;
            const pose = { x: v[0], z: v[1], halfH: v[2] * wide, yaw: v[3] * RAD, pitch: Math.max(0.02, Math.min(1.5, v[4] * RAD)),
                lookY: Math.max(0, Math.min(60, v[5])), closeup: true, exact: true, eye: null, follows: null, focus: null, cut };
            pose.focus = this.focus(shot, pose);
            return pose;
        }

        // What is sharp in it, as the director has it (Director.focusOf). A shot that moves with
        // its subject has it in the middle; the others name the place.
        focus(shot, pose) {
            let k = 0;
            while (k + 1 < shot.parts.length && shot.parts[k + 1].from <= this.step) k++;
            const p = shot.parts[k], spec = typeof Director === 'function' && Director.SHOTS && Object.hasOwn(Director.SHOTS, p.type) ? Director.SHOTS[p.type] : null;
            // Looking past its subject at the sky (director.js, DIR_SKY): the subject stands on the
            // ground below. A close-up never looks higher than a rider's chest.
            const past = pose.lookY > 3;
            if (!spec || !(spec.focus || past)) return null;
            const from = !spec.track && p.subject && num(p.subject.x) && num(p.subject.z) ? p.subject : pose, to = p.second;
            let x = from.x, z = from.z;
            if (spec.pull && to && num(to.x) && num(to.z)) {
                const end = k + 1 < shot.parts.length ? shot.parts[k + 1].from : shot.to;
                const t = Math.max(0, Math.min(1, ((this.step - p.from) / Math.max(1, end - p.from) - spec.pull[0]) / (spec.pull[1] - spec.pull[0])));
                const s = t * t * (3 - 2 * t);
                x += (to.x - x) * s; z += (to.z - z) * s;
            }
            return { x, y: past ? 1 : pose.lookY || 1, z, amount: spec.focus || 0 };
        }
    }

    if (typeof window !== 'undefined') window.RecordedCamera = RecordedCamera;
    if (typeof module !== 'undefined' && module.exports) module.exports = RecordedCamera;
})();
