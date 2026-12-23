#!/usr/bin/env node
'use strict';
// The front page's takes (js/opening.js): short stretches of a published match, kept as
// world data and played by the real engine, so camera, light, shadows and sound are live.
//
//   node tools/opening-takes.cjs                 all takes, into openings/
//   node tools/opening-takes.cjs fall town       only these
//
// Why they are prepared: a jump inside a match recalculates it from its first second. The
// fall of this Wonder is almost four minutes away on a desktop computer.
//
// The match is re-simulated here by the analyzer's own worker, under the rules it was
// recorded with, and every recorded world hash is checked on the way. A take that fails a
// check is not written. Nothing in it is authored: camera, words and hour belong to the page.
//
// Run it again when the worker's frame changes shape (js/resim-worker.js, frame) or when
// other moments are chosen. The whole match is walked once, in some minutes.
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { workerRealm, sample, raw, ROOT } = require('../tests/lib/resim-worker-realm.cjs');

const MATCH = '2026-12-02_chatgpt-gpt6.2-sol-claude-code-opus5.5';
// First and last step. The page plays 40 steps a second, the pace of a match with a Wonder
// counting down; the rest of this match ran at twice that, so its stretches cover half as
// many match seconds. In steps, then, and not in seconds.
const TAKES = [
    { id: 'town',   from: 128700, to: 130720 },   // 26:49 to 27:14: the Vikings take a Roman town
    { id: 'charge', from: 259900, to: 261960 },   // 54:09 to 54:35: the Roman army against the Greek line
    { id: 'raised', from: 374100, to: 375700 },   // 78:02 to 78:42: the Greeks finish their Wonder
    { id: 'fall',   from: 388960, to: 391040 },   // 84:14 to 85:05: the Vikings bring it down
    { id: 'last',   from: 417100, to: 419140 },   // 90:19 to 90:45: the last Viking town
];
const EVERY = 4;   // steps between two frames: ten frames a second as the page plays them

const round = (v, by) => v == null ? null : Math.round(v * by) / by;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function difference(a, b) {
    const d = {};
    for (const k in b) if (!a || !same(a[k], b[k])) d[k] = b[k];
    if (a) for (const k in a) if (!(k in b)) d[k] = null;
    return Object.keys(d).length ? d : null;
}
function entity(e, seat) {
    const c = Object.assign({}, e, { o: seat, x: round(e.x, 100), z: round(e.z, 100) });
    if ('targetX' in c) { c.targetX = round(c.targetX, 1); c.targetZ = round(c.targetZ, 1); }
    if ('attackTimer' in c) c.attackTimer = round(c.attackTimer || 0, 10);
    if ('health' in c) c.health = Math.round(c.health);
    if (c.attackTarget) c.attackTarget = { id: c.attackTarget.id };
    return c;
}
// Whole scenes in, one full frame and then differences out.
class Packer {
    constructor(lines) { this.out = { lines, seats: null, plots: null, frames: [] }; this.kept = { units: new Map(), buildings: new Map() }; this.nodes = this.battles = ''; }
    add(m) {
        const { scene } = m, f = { s: m.step, ms: Math.round(scene.matchMs), now: Math.round(scene.simNow || 0) };
        if (!this.out.seats) this.out.seats = scene.seats.map(({ units, buildings, ...rest }) => rest);
        for (const [kind, key] of [['units', 'u'], ['buildings', 'b']]) {
            const kept = this.kept[kind], seen = new Set(), list = [];
            for (const s of scene.seats) for (const e of s[kind]) {
                const now = entity(e, s.seat), d = difference(kept.get(e.id), now);
                seen.add(e.id); kept.set(e.id, now);
                if (d) list.push([e.id, d]);
            }
            for (const id of [...kept.keys()]) if (!seen.has(id)) { kept.delete(id); list.push([id, null]); }
            if (list.length) f[key] = list;
        }
        const nodes = (scene.nodes || []).map(n => ({ type: n.type, x: Math.round(n.x), z: Math.round(n.z) }));
        if (!same(nodes, this.nodes)) { f.nodes = nodes; this.nodes = nodes; }
        if (!same(scene.battles || [], this.battles)) f.battles = this.battles = scene.battles || [];
        if (m.fx && m.fx.length) f.fx = JSON.parse(JSON.stringify(m.fx, (k, v) => typeof v === 'number' ? round(v, 100) : v));
        if (m.plots) this.out.plots = m.plots;
        this.out.frames.push(f);
    }
}
// The little the analyzer needs to know whose colours are whose: the header without its
// prompt, and one empty turn.
function identity(text) {
    const lines = text.split('\n').filter(Boolean), head = JSON.parse(lines[0]);
    delete head.systemPrompt; delete head.prompts;
    const r = lines.slice(1).map(l => JSON.parse(l)).find(o => !o.type && o.playerId);
    return [head, { playerId: r.playerId, seat: r.seat, civ: r.civ, name: r.name, model: r.model, turn: 1, at: r.at, state: { clock: { matchSeconds: 0 } }, assistant: {} }].map(o => JSON.stringify(o));
}

(async () => {
    const wanted = process.argv.slice(2), takes = TAKES.filter(t => !wanted.length || wanted.includes(t.id));
    const s = sample(MATCH), text = fs.readFileSync(path.join(ROOT, 'samples', s.file), 'utf8');
    if (!s.version) throw new Error('no rule checkpoint for ' + s.file);
    const lines = identity(text), say = console.log.bind(console), w = workerRealm({ here: true });
    const ready = await w.send({ type: 'init', urls: {}, base: raw(s.version.commit), sha256: 'sha256.js', audio: 'audio.js', recs: s.recs });
    if (ready.type !== 'ready') throw new Error(ready.problem);
    fs.mkdirSync(path.join(ROOT, 'openings'), { recursive: true });
    for (const t of takes) {
        const { from, to } = t, pack = new Packer(lines);
        await w.send({ type: 'to', step: from - 40 });
        for (let step = from; step <= to; step += EVERY) {
            w.out.length = 0;
            const m = await w.send({ type: 'to', step });
            if (m.type !== 'frame' || !m.ok || m.step !== step) throw new Error(t.id + ' at step ' + step + ': ' + (m.problem || 'the world did not get there'));
            pack.add(m);
        }
        const json = JSON.stringify(pack.out), f = pack.out.frames;
        fs.writeFileSync(path.join(ROOT, 'openings', t.id + '.json'), json);
        say(t.id, 'steps', from + '-' + to, 'ms', f[0].ms + '-' + f[f.length - 1].ms, f.length + ' frames', Math.round(json.length / 1024) + ' KB, gzip ' + Math.round(zlib.gzipSync(json).length / 1024) + ' KB');
    }
})().catch(e => { process.stderr.write((e && e.stack || e) + '\n'); process.exitCode = 1; });
