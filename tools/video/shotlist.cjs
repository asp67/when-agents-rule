'use strict';
// Where to look in a recorded match: joins the camera's record (transcript lines of type
// "camera", build 1477 on) with the match events, and prints a ranked shortlist for
// whoever cuts the video. js/camera-log.js documents the lines.
//
//   node tools/video/shotlist.cjs <transcript.jsonl> [--tape <recording>] [--offset <s>]
//                                 [--top 40] [--quotes 40] [--seat <name>] [--json <out.json>]
//
// --tape    the OBS file: times are then seconds into it. Its start is read from the file
//           and set exactly by matching the camera's cuts with the picture's (needs
//           ffmpeg and ffprobe). Without a tape times count from the first camera shot.
// --offset  the tape second of the first camera shot, if known: nothing is measured.
// --json    everything, not only the top: takes, events, quotes, and "refilm", the events
//           no camera showed, as places and match seconds a replay can film.
//
// It says where the camera was, not whether the picture is good: a tree or a panel can
// still stand in the way. Look at the frames before a shot goes into a film.
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const SIM_STEP_MS = 50;           // Game.SIM_STEP_MS
const BATTLE_QUIET_MS = 10000;    // a battle is written this much simulated time after its last blow
const TAN = Math.tan(10 * Math.PI / 180);   // the renderer's 20-degree field of view
const WIDE = 130;                 // half-height of ground from which units are dots
const EDGE_MS = 150;             // kept clear of a cut: the tape is laid on the record to a few frames
const CLEAN_S = 4;                // an uncut stretch this long carries a sentence

function parse(text) {
    const recs = [];
    for (const l of String(text).split('\n')) { if (!l.trim()) continue; try { recs.push(JSON.parse(l)); } catch (e) { /* a cut-off line */ } }
    return recs;
}

// Lines that carry on from the one before (cut: false) are one take: no cut inside.
function takesOf(lines) {
    const takes = [];
    for (const l of lines.slice().sort((a, b) => a.at - b.at)) {
        const last = takes[takes.length - 1];
        if (last && l.cut === false && l.at - last.end < 1500) { last.lines.push(l); last.end = l.at + l.ms; }
        else takes.push({ at: l.at, end: l.at + l.ms, lines: [l] });
    }
    return takes;
}

// The camera at a wall-clock moment, between the two path points around it.
function poseAt(line, at) {
    const p = line.path || [], ms = at - line.at;
    if (!p.length) return null;
    let i = 0;
    while (i + 1 < p.length && p[i + 1][0] <= ms) i++;
    const a = p[i], b = p[i + 1] || a, k = b === a ? 0 : Math.max(0, Math.min(1, (ms - a[0]) / Math.max(1, b[0] - a[0])));
    const mix = j => a[j] + (b[j] - a[j]) * k;
    let turn = (b[4] || 0) - (a[4] || 0);
    turn -= Math.round(turn / 360) * 360;
    return { x: mix(1), z: mix(2), halfH: mix(3), yaw: (a[4] + turn * k) * Math.PI / 180, pitch: mix(5) * Math.PI / 180, lookY: mix(6) || 0 };
}

// Where a place on flat ground stands in the picture, 0..1 each way, or null behind it.
function project(pose, aspect, x, z, y = 1) {
    const dist = pose.halfH / TAN, cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch), sy = Math.sin(pose.yaw), cy = Math.cos(pose.yaw);
    const dx = x - pose.x, dy = y - pose.lookY, dz = z - pose.z;
    const depth = dist - (dx * cp * sy + dy * sp + dz * cp * cy);
    if (depth < 0.5) return null;
    const right = dx * cy - dz * sy, up = dy * cp - sp * (dx * sy + dz * cy);
    return { x: (right / depth / (TAN * aspect) + 1) / 2, y: (1 - up / depth / TAN) / 2 };
}
const inPicture = q => !!q && q.x >= 0.05 && q.x <= 0.95 && q.y >= 0.05 && q.y <= 0.95;

// Simulated time on the wall clock, from the steps each shot ran over: speed changes and
// pauses are in it already.
function wallClock(lines) {
    const pts = [];
    for (const l of lines) if (Array.isArray(l.step)) pts.push([l.at, l.step[0]], [l.at + l.ms, l.step[1]]);
    pts.sort((a, b) => a[0] - b[0]);
    const between = (from, to, v) => {
        let i = pts.findIndex(p => p[from] >= v);
        if (i < 0) i = pts.length - 1;
        if (i === 0) i = 1;
        const a = pts[i - 1], b = pts[i];
        return !b || b[from] === a[from] ? a[to] : a[to] + (b[to] - a[to]) * Math.max(0, Math.min(1, (v - a[from]) / (b[from] - a[from])));
    };
    if (pts.length < 2) return { stepAt: () => 0, wallAt: () => 0 };
    return { stepAt: at => between(0, 1, at), wallAt: step => between(1, 0, step) };
}

// What the camera made of a place between two moments.
function coverage(lines, takes, ev, from, to) {
    const spans = [];
    let small = 0;
    for (const t of takes) {
        if (t.end < from || t.at > to) continue;
        let span = null;
        for (const l of t.lines) {
            const a = Math.max(from, l.at), b = Math.min(to, l.at + l.ms);
            if (b < a) continue;
            for (const s of l.small || []) if (Math.hypot(s.x - ev.x, s.z - ev.z) < 70) small += Math.min(s.ms, b - a);
            // A long fight wanders from where its record puts it: the camera's own word that
            // it had blows in the picture counts for the whole of the shot.
            const live = (l.fights || []).some(f => Math.hypot(f.x - ev.x, f.z - ev.z) < 60 && f.ms > 0);
            for (let at = a; ; at = Math.min(b, at + 250)) {
                const pose = poseAt(l, at);
                if (pose && pose.halfH <= WIDE && (live || inPicture(project(pose, l.aspect || 16 / 9, ev.x, ev.z)))) {
                    if (span) { span.to = at; span.half = Math.min(span.half, pose.halfH); }
                    else span = { from: at, to: at, half: pose.halfH, line: l, take: t, night: l.night || 0 };
                } else if (span) { spans.push(span); span = null; }
                if (at >= b) break;
            }
        }
        if (span) spans.push(span);
    }
    return { spans, small, shownMs: spans.reduce((n, s) => n + s.to - s.from, 0) };
}

const WORTH = { 'wonder-lost': 100, elimination: 90, 'town-center-lost': 75, 'wonder-raised': 70, contact: 25, age: 15 };

// Every event with a place, what the camera made of it, and the uncut stretch to use.
function judge(recs) {
    const header = recs.find(r => r.type === 'match') || {};
    const lines = recs.filter(r => r.type === 'camera').sort((a, b) => a.at - b.at);
    const takes = takesOf(lines), clock = wallClock(lines), events = [];
    const chron = recs.filter(r => r.type === 'chronicle').sort((a, b) => a.at - b.at);
    for (const c of chron) {
        if (c.kind === 'clash' || c.kind === 'speed' || c.kind === 'pause' || c.kind === 'resume' || c.kind === 'wonder-countdown') continue;
        let from = c.at - 3000, to = c.at + 1500, worth = WORTH[c.kind] || 0;
        const ev = { kind: c.kind, seats: c.seats || [], t: c.t, x: c.x, z: c.z, at: c.at };
        if (c.kind === 'battle') {
            const last = clock.stepAt(c.at) - BATTLE_QUIET_MS / SIM_STEP_MS;
            to = clock.wallAt(last); from = clock.wallAt(last - (c.seconds || 0) * 1000 / SIM_STEP_MS);
            if (to - from < 1500) from = to - 1500;
            ev.lost = Object.fromEntries(Object.entries(c.sides || {}).map(([id, s]) => [id, s.lost || 0]));
            ev.involved = Object.fromEntries(Object.entries(c.sides || {}).map(([id, s]) => [id, s.involved || 0]));
            const lost = Object.values(ev.lost).reduce((a, b) => a + b, 0);
            // The match second is when it was written; the fight was over before.
            ev.t = Math.max(0, Math.round(c.t - (c.at - to) / 1000));
            worth = 10 + Math.min(50, lost * 3) + Math.min(15, Object.values(ev.involved).reduce((a, b) => a + b, 0) / 4);
        } else if (c.kind === 'building-lost') {
            // A town razed house by house is one scene.
            const near = events.slice().reverse().find(e => e.kind === 'building-lost' && e.seats[0] === ev.seats[0] && c.at - e.to < 12000 && Math.hypot(e.x - c.x, e.z - c.z) < 80);
            if (near) { near.to = to; near.buildings.push(c.building); near.worth = Math.min(45, near.worth + 5); continue; }
            worth = 12;
            ev.buildings = [c.building]; ev.by = c.by || null;
        } else if (c.building) { ev.building = c.building; if (c.by) ev.by = c.by; }
        if (c.kind === 'age') ev.age = c.age;
        if (c.kind === 'elimination' && ev.x == null) {
            // It has no place of its own: the last thing that seat lost has.
            const last = chron.filter(e => /-lost$/.test(e.kind) && e.seats[0] === ev.seats[0] && e.at <= c.at + 1500).pop();
            if (last) { ev.x = last.x; ev.z = last.z; }
        }
        Object.assign(ev, { from, to, worth });
        events.push(ev);
    }
    for (const e of events) {
        if (e.x == null) { e.shown = 'no place'; e.score = 0; continue; }
        const c = coverage(lines, takes, e, e.from, e.to), dur = Math.max(1, e.to - e.from);
        e.share = Math.min(1, c.shownMs / dur); e.shownS = Math.round(c.shownMs / 100) / 10;
        const best = c.spans.sort((a, b) => (b.to - b.from) - (a.to - a.from) || a.half - b.half)[0];
        if (best) {
            // The usable take reaches past the event: to the cuts either side, a little room
            // before and the outcome after.
            const cut = { from: Math.max(best.take.at + EDGE_MS, best.from - 3000), to: Math.min(best.take.end - EDGE_MS, best.to + 3000) };
            if (cut.to < cut.from) cut.to = cut.from;
            const clean = (cut.to - cut.from) / 1000;
            e.best = { at: cut.from, end: cut.to, seconds: Math.round(clean * 10) / 10, shot: best.line.shot, n: best.line.n,
                half: Math.round(best.half), night: best.night };
            e.shown = 'shown';
            e.score = e.worth * (clean >= CLEAN_S ? 1 : clean >= 2 ? 0.7 : 0.4) * (0.5 + 0.5 * e.share)
                * (best.half > 60 ? 0.8 : 1) * (best.night > 0.7 ? 0.85 : 1);
        } else { e.shown = c.small ? 'small picture' : 'missed'; e.score = c.small ? e.worth * 0.25 : 0; }
        e.score = Math.round(e.score * 10) / 10;
    }
    return { header, lines, takes, events, clock };
}

// Words that could be read while the model that said them was in the picture. Said again
// later, they are another quote; a plan and a bubble with the same words are one.
function quotesOf(lines) {
    const out = [], open = new Map();
    for (const l of lines.slice().sort((a, b) => a.at - b.at)) for (const b of l.bubbles || []) {
        if (!b.here && l.seat !== b.seat) continue;
        const key = b.seat + '|' + b.text;
        let q = open.get(key);
        if (!q || l.at - q.end > 3000) {
            q = { seat: b.seat, turn: null, text: b.text, at: l.at, end: 0, t: l.t, ms: 0, by: { plan: {}, bubble: {} } };
            open.set(key, q); out.push(q);
        }
        if (b.turn != null) q.turn = b.turn;
        // One reason given for three orders is up three times at once, not three times as long.
        const by = q.by[b.plan ? 'plan' : 'bubble'], sum = o => Object.values(o).reduce((x, y) => x + y, 0);
        by[l.n] = Math.max(by[l.n] || 0, b.ms);
        q.ms = Math.max(sum(q.by.plan), sum(q.by.bubble));
        q.plan = !sum(q.by.bubble); q.end = l.at + l.ms;
    }
    return out.filter(q => q.ms >= 2000 && q.text.trim().split(/\s+/).length >= 5);
}

// ---- the tape ------------------------------------------------------------------------
function run(cmd, args) {
    const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.error) throw new Error(cmd + ' did not run: ' + r.error.message);
    return r;
}
function tapeStart(file) {
    const r = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags=creation_time', '-of', 'json', file]);
    let f; try { f = JSON.parse(r.stdout).format; } catch (e) { throw new Error('cannot read ' + file); }
    const stamp = f.tags && Date.parse(f.tags.creation_time);
    if (Number.isFinite(stamp)) return { at: stamp, duration: Number(f.duration), from: 'the file' };
    const m = /(\d{4})-(\d\d)-(\d\d)[ _](\d\d)-(\d\d)-(\d\d)/.exec(file.replace(/.*[\\/]/, ''));
    if (m) return { at: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(), duration: Number(f.duration), from: 'the file name' };
    throw new Error('the recording does not say when it began: give --offset');
}
// The shift that lays the picture's cuts on the camera's, and how many of them it lays.
function matchCuts(expected, seen, reach = 5) {
    let best = { shift: 0, hits: 0, err: Infinity }, second = 0;
    const tried = [];
    for (let k = -reach * 50; k <= reach * 50; k++) {
        const shift = k / 50;
        let hits = 0, err = 0;
        for (const e of expected) {
            let d = Infinity;
            for (const s of seen) d = Math.min(d, Math.abs(s - e - shift));
            if (d <= 0.08) { hits++; err += d; }
        }
        tried.push({ shift, hits, err });
        if (hits > best.hits || (hits === best.hits && err < best.err)) best = { shift, hits, err };
    }
    for (const t of tried) if (Math.abs(t.shift - best.shift) > 0.3) second = Math.max(second, t.hits);
    return { shift: best.shift, hits: best.hits, of: expected.length, second };
}
// Two minutes of tape, where the camera cut most often, are enough and take seconds.
function syncTape(file, start, lines, duration) {
    const cuts = lines.filter(l => l.cut).map(l => (l.at - start) / 1000).filter(s => s > 6 && s < duration - 6);
    let best = null;
    for (const c of cuts) { const n = cuts.filter(x => x >= c && x < c + 120).length; if (!best || n > best.n) best = { c, n }; }
    if (!best || best.n < 5) return null;
    const lo = Math.max(0, best.c - 6), r = run('ffmpeg', ['-hide_banner', '-nostats', '-ss', String(lo), '-t', '132', '-i', file, '-an',
        '-vf', "scale=320:-2,select='gt(scene,0.12)',showinfo", '-f', 'null', '-']);
    const seen = [...String(r.stderr).matchAll(/pts_time:\s*([\d.]+)/g)].map(m => lo + Number(m[1]));
    const m = matchCuts(cuts.filter(x => x >= best.c && x < best.c + 120), seen);
    return Object.assign(m, { sure: m.hits >= 5 && m.hits >= m.of * 0.5 && m.hits >= m.second * 1.5 });
}

// ---- the report ----------------------------------------------------------------------
const clockText = s => { const n = Math.max(0, s), h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60); return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + (n % 60).toFixed(1).padStart(4, '0'); };

function build(recs, { base }) {
    // Seats that share a name (two of one model) are told apart by their civilization.
    const j = judge(recs), called = p => p.name || p.model || p.civ, players = j.header.players || [];
    const names = new Map(players.map(p => [p.id, players.filter(q => called(q) === called(p)).length > 1 && p.civ ? `${called(p)} (${p.civ})` : called(p)]));
    const name = id => names.get(id) || id || '?', tape = at => Math.round((at - base) / 10) / 100;
    const words = e => {
        const [a, b] = e.seats.map(name);
        if (e.kind === 'battle') return 'Battle: ' + Object.keys(e.lost).map(id => name(id) + ' loses ' + e.lost[id] + ' of ' + e.involved[id]).join(', ');
        if (e.kind === 'building-lost') return a + ' loses ' + (e.buildings.length > 1 ? e.buildings.length + ' buildings (' + [...new Set(e.buildings)].join(', ') + ')' : e.buildings[0]) + (e.by ? ' to ' + name(e.by) : '');
        if (e.kind === 'town-center-lost') return a + ' loses a Town Center' + (e.by ? ' to ' + name(e.by) : '');
        if (e.kind === 'wonder-lost') return a + ' loses the Wonder' + (e.by ? ' to ' + name(e.by) : '');
        if (e.kind === 'wonder-raised') return a + ' raises a Wonder';
        if (e.kind === 'elimination') return a + ' is out';
        if (e.kind === 'age') return a + ' reaches the ' + e.age + ' age';
        if (e.kind === 'contact') return a + ' and ' + b + ' meet';
        return e.kind + ': ' + e.seats.map(name).join(', ');
    };
    const events = j.events.map(e => ({ what: words(e), kind: e.kind, seats: e.seats.map(name), matchSecond: e.t, x: e.x, z: e.z,
        tape: [tape(e.from), tape(e.to)], shown: e.shown, shownSeconds: e.shownS || 0, score: e.score, worth: Math.round(e.worth),
        use: e.best ? { from: tape(e.best.at), to: tape(e.best.end), seconds: e.best.seconds, shot: e.best.shot, line: e.best.n, halfH: e.best.half, night: e.best.night > 0.7 } : null }))
        .sort((a, b) => b.score - a.score || b.worth - a.worth);
    const quotes = quotesOf(j.lines).map(q => ({ seat: name(q.seat), turn: q.turn, plan: q.plan || undefined, text: q.text, matchSecond: q.t, readSeconds: Math.round(q.ms / 100) / 10, from: tape(q.at), to: tape(q.end) }));
    const takes = j.takes.map(t => ({ from: tape(t.at), to: tape(t.end), seconds: Math.round((t.end - t.at) / 100) / 10, shot: t.lines[0].shot, why: t.lines[0].why,
        seat: t.lines[0].seat ? name(t.lines[0].seat) : null, seats: [...new Set(t.lines.flatMap(l => l.seats || []))].map(name), subject: t.lines[0].subject || null, lines: t.lines.map(l => l.n) }));
    const refilm = events.filter(e => e.shown !== 'shown' && e.x != null && e.worth >= 25).sort((a, b) => b.worth - a.worth)
        .map(e => ({ what: e.what, seats: e.seats, sec: Math.max(0, Math.round(e.matchSecond - Math.max(4, e.tape[1] - e.tape[0]))), dur: Math.round(Math.min(20, Math.max(8, e.tape[1] - e.tape[0] + 4))), cam: { x: e.x, z: e.z, halfH: e.kind === 'battle' ? 34 : 22 }, shown: e.shown }));
    return { match: { id: j.header.matchId, build: j.header.build, seats: [...names.values()] }, shots: j.lines.length, takes, events, quotes, refilm };
}

function report(r, { top = 40, quotes = 40, seat = null, sync = '' } = {}) {
    const mine = s => !seat || [].concat(s).some(x => String(x).toLowerCase().includes(seat.toLowerCase()));
    const ev = r.events.filter(e => mine(e.seats)), out = [], big = ev.filter(e => e.worth >= 25 && e.x != null);
    const count = k => big.filter(e => e.shown === k).length;
    out.push(`${r.match.seats.join(' vs ')} (build ${r.match.build}): ${r.shots} camera lines, ${r.takes.length} uncut takes.`, sync,
        `Of ${big.length} bigger events ${count('shown')} were in the main picture, ${count('small picture')} only in the small one, ${count('missed')} in none.`, '');
    out.push('BEST SCENES (from - to is an uncut stretch)');
    // One stretch of tape is one entry, whatever number of things happen in it.
    const scenes = [];
    for (const e of ev.filter(x => x.use)) {
        const same = scenes.find(c => Math.min(c.use.to, e.use.to) - Math.max(c.use.from, e.use.from) > 0.5 * Math.min(c.use.seconds, e.use.seconds));
        if (same) same.all.push(e); else scenes.push({ use: e.use, first: e, all: [e] });
    }
    scenes.slice(0, top).forEach((c, i) => {
        const u = c.use, said = [...new Set(c.all.map(e => e.what))];
        out.push(`${String(i + 1).padStart(3)}. ${clockText(u.from)} - ${clockText(u.to)}  ${String(u.seconds).padStart(5)} s  [${c.first.score}] ${said.slice(0, 3).join('; ')}${said.length > 3 ? `; ${said.length - 3} more` : ''}`
            + `  (${u.shot}${u.halfH > 60 ? ', wide' : u.halfH < 8 ? ', close' : ''}${u.night ? ', night' : ''}, match second ${c.first.matchSecond})`);
    });
    out.push('', 'WORDS READABLE WITH THEIR SPEAKER IN THE PICTURE');
    r.quotes.filter(q => mine(q.seat)).sort((a, b) => b.readSeconds - a.readSeconds).slice(0, quotes).sort((a, b) => a.from - b.from)
        .forEach(q => out.push(`  ${clockText(q.from)}  ${String(q.readSeconds).padStart(4)} s  ${q.seat}${q.turn != null ? ', turn ' + q.turn : ''}: ${q.text}`));
    out.push('', 'NOT IN THE MAIN PICTURE (film these from the replay)');
    r.refilm.filter(e => mine(e.seats)).slice(0, top)
        .forEach(e => out.push(`  match second ${e.sec}, ${e.dur} s, camera ${e.cam.x} | ${e.cam.z}: ${e.what}${e.shown === 'small picture' ? '  (small picture only)' : ''}`));
    return out.join('\n');
}

function main(argv) {
    const opt = {}, files = [];
    for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else files.push(argv[i]);
    if (!files[0]) { console.error('node tools/video/shotlist.cjs <transcript.jsonl> [--tape <recording>] [--offset <s>] [--top n] [--quotes n] [--seat name] [--json out.json]'); return 2; }
    const recs = parse(fs.readFileSync(files[0], 'utf8')), lines = recs.filter(r => r.type === 'camera').sort((a, b) => a.at - b.at);
    if (!lines.length) { console.error('No camera record in this transcript: it was recorded before build 1477, or nobody was watching the match.'); return 1; }
    let base = lines[0].at, sync = 'Times count from the first camera shot (no tape given).';
    if (opt.offset != null) { base = lines[0].at - Number(opt.offset) * 1000; sync = `Tape times: the first camera shot at ${opt.offset} s, as given.`; }
    else if (opt.tape) {
        const s = tapeStart(opt.tape), m = syncTape(opt.tape, s.at, lines, s.duration);
        base = s.at + (m && m.sure ? -m.shift * 1000 : 0);
        sync = m && m.sure ? `Tape times: ${m.hits} of ${m.of} cuts found in the picture, clock corrected by ${m.shift.toFixed(2)} s.`
            : `Tape times from the start time in ${s.from}, good to about a second${m ? ` (only ${m.hits} of ${m.of} cuts found in the picture)` : ' (too few cuts to check it)'}.`;
    }
    const r = build(recs, { base });
    if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(Object.assign({ sync }, r), null, 1));
    console.log(report(r, { top: Number(opt.top) || 40, quotes: Number(opt.quotes) || 40, seat: opt.seat || null, sync }));
    return 0;
}

module.exports = { parse, takesOf, poseAt, project, inPicture, wallClock, judge, quotesOf, matchCuts, build, report };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
