#!/usr/bin/env node
'use strict';
// WAR Bench v0a, the command line (review #8). Keyless: v0a runs the baselines only.
//
//   node tools/bench/war-bench.cjs run --policy noop|random-valid|scripted
//        [--attempts N] [--variants identity,rot90,...] [--out run.warbench.jsonl.gz]
//   node tools/bench/war-bench.cjs run --model seat.json [--label "methodology preview"] ...
//        a model seat (v0b): {name, endpoint, model, provider, maxTokens, contextSize,
//        reqOpts: {temperature, extraBody, ...}} -- the declared config goes in the bundle,
//        without its credentials
//   node tools/bench/war-bench.cjs calibrate --model seat.json
//        one real round at production size: status, latency, tokens, tool calls
//   node tools/bench/war-bench.cjs verify <bundle> [--foreign-code]   replay it
//        a bundle whose code is not this checkout's is not run without the flag
//   node tools/bench/war-bench.cjs report <bundle> [--out report.html] [--foreign-code]
const fs = require('node:fs');
const path = require('node:path');
const S = require('./scenario.cjs');
const B = require('./bundle.cjs');
const { BASELINES } = require('./baselines.cjs');
const { modelPolicy } = require('./runner.cjs');

function args(argv) {
    const a = { _: [] };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i].startsWith('--')) a[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
        else a._.push(argv[i]);
    }
    return a;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// The usage text is this file's opening comment, all of it.
function usage() {
    const lines = fs.readFileSync(__filename, 'utf8').split('\n');
    const from = lines.findIndex(l => l.startsWith('//   node ')), to = lines.findIndex((l, i) => i > from && !l.startsWith('//'));
    return lines.slice(from, to).map(l => l.replace(/^\/\/ ?/, '')).join('\n');
}
// The bundle a command was given, or the usage and an error that says what is missing.
function bundleArg(a) {
    const file = a._[1];
    if (typeof file !== 'string' || !file) throw new Error('war-bench ' + a._[0] + ' needs a bundle file.\n\n' + usage());
    if (!fs.existsSync(file)) throw new Error('no such bundle: ' + file);
    return file;
}
// The seat file of --model, read; or an error that says what is missing.
function seatArg(a) {
    if (typeof a.model !== 'string' || !a.model) throw new Error('war-bench ' + a._[0] + ' needs --model seat.json.\n\n' + usage());
    if (!fs.existsSync(a.model)) throw new Error('no such seat file: ' + a.model);
    return JSON.parse(fs.readFileSync(a.model, 'utf8'));
}
// What a verification found, in one line (or the problems, one a line).
function verdictLine(v) {
    if (!v.ok) return (v.notRun ? 'NOT RUN:\n  ' : 'FAILED:\n  ') + v.problems.join('\n  ');
    return v.foreign && v.foreign.length
        ? `replays identically ON ITS OWN CODE, which is not this checkout's (${v.foreign.join(', ')}): ${v.episodes} episodes. The scores are that code's word.`
        : `verified: ${v.episodes} episodes replay identically (core ${v.coreHash.slice(0, 16)})`;
}
const pct = p => p == null ? '–' : (100 * p).toFixed(1) + '%';
const ci = w => w && w.p != null ? `${pct(w.p)} <span class="ci">[${pct(w.lo)}, ${pct(w.hi)}]</span> <span class="n">${w.k}/${w.n}</span>` : '–';

// A static, self-contained page for a bundle: no scripts, no network, only the numbers.
function reportHtml(lines, verification) {
    const recs = lines.map(l => JSON.parse(l));
    const head = recs[0], close = recs[recs.length - 1], sc = close.score;
    const episodes = recs.filter(r => r.type === 'end');
    const rows = obj => Object.entries(obj).map(([k, w]) => `<tr><td>${esc(k)}</td><td>${ci(w)}</td></tr>`).join('');
    const verdict = verification
        ? (verification.ok ? (verification.foreign && verification.foreign.length
                ? `<p class="bad">Replays identically on the code this bundle carries, which is NOT the code of the checkout that made this report (${esc(verification.foreign.join(', '))}). The scores are that code's word.</p>`
                : '<p class="ok">Verified: every episode replays identically on the rules embedded in this bundle, which are this checkout\'s.</p>')
            : `<p class="bad">Verification FAILED:</p><ul>${verification.problems.slice(0, 20).map(p => `<li>${esc(p)}</li>`).join('')}</ul>`)
        : '<p class="n">Not verified in this report. Run <code>war-bench verify</code>.</p>';
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>WAR Bench report</title>
<style>
:root { --bg:#fbfaf7; --fg:#1f1d1a; --muted:#6b665e; --line:#e3ded4; --ok:#1d7a3a; --bad:#b3261e; }
@media (prefers-color-scheme: dark) { :root { --bg:#161513; --fg:#ece8e1; --muted:#9d978d; --line:#34312c; --ok:#6fcf8b; --bad:#f2807a; } }
body { background:var(--bg); color:var(--fg); font:15px/1.5 system-ui, sans-serif; margin:0 auto; padding:24px 16px; max-width:860px; }
h1 { font-size:22px; margin:0 0 4px; } h2 { font-size:16px; margin:28px 0 8px; }
table { border-collapse:collapse; width:100%; } td, th { text-align:left; padding:6px 8px; border-bottom:1px solid var(--line); }
.n, .ci { color:var(--muted); } .ok { color:var(--ok); } .bad { color:var(--bad); }
code { font-size:13px; } .grid { overflow-x:auto; }
</style></head><body>
<h1>WAR Bench report</h1>
<p class="n">Policy <b>${esc(head.policy.name)}</b> (${esc(head.policy.kind)}) · protocol ${esc(head.protocol.scenario)}, ${head.protocol.roundMs / 1000} s rounds, ${head.protocol.ceilingMs / 1000} s ceiling · core <code>${esc(head.coreHash.slice(0, 16))}</code> · harness <code>${esc(head.harnessHash.slice(0, 16))}</code></p>
${verdict}
<h2>Score</h2>
<table><tr><td>All ${sc.episodes} episodes, mean score</td><td>${sc.meanScore && sc.meanScore.mean != null ? `${sc.meanScore.mean.toFixed(2)} <span class="ci">[${sc.meanScore.lo.toFixed(2)}, ${sc.meanScore.hi.toFixed(2)}]</span>` : '–'}</td></tr>
${Object.entries(sc.partsByScenario || {}).map(([id, p]) => `<tr><td>${esc(id)}, graded parts</td><td>${Object.entries(p).map(([k, v]) => esc(k) + ' ' + v.toFixed(2)).join(' · ')}</td></tr>`).join('')}</table>
<h2>Success</h2>
<table><tr><td>All ${sc.episodes} episodes</td><td>${ci(sc.success)}</td></tr>
${Object.entries(sc.passK).map(([k, v]) => `<tr><td>pass^${k}</td><td>${pct(v)}</td></tr>`).join('')}</table>
<h2>By family</h2><table>${rows(sc.byFamily)}</table>
<h2>By scenario</h2><table>${rows(sc.byScenario)}</table>
<h2>What became of each command</h2>
<table>${Object.entries(sc.classes).sort().map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`).join('')}
<tr><td class="n">commands per round</td><td class="n">${sc.commandsPerRound.toFixed(2)}</td></tr></table>
<h2>Episodes</h2><div class="grid"><table><tr><th>Scenario</th><th>Variant</th><th>Attempt</th><th>Outcome</th><th>Rounds</th></tr>
${episodes.map(e => `<tr><td>${esc(e.id)}</td><td>${esc(e.variant)}</td><td>${e.attempt}</td><td class="${e.outcome === 'success' ? 'ok' : e.outcome === 'failure' ? 'bad' : ''}">${esc(e.outcome)}${e.score != null ? ' ' + e.score : ''}</td><td>${e.rounds}</td></tr>`).join('')}
</table></div>
<p class="n">The score is 1 for a success, the advantage built for an episode out of time (partial), how it was played for a graded scenario, and 0 for a failure. Intervals are 95 %; success intervals are Wilson's. pass^k is the chance that k attempts at the same scenario and variant all succeed.</p>
</body></html>
`;
}

async function main() {
    const a = args(process.argv.slice(2));
    const cmd = a._[0];
    if (cmd === 'run') {
        const variants = a.variants ? String(a.variants).split(',') : null;
        let policy, name;
        if (a.model) {
            const cfg = seatArg(a);
            name = cfg.name;
            policy = { name, kind: 'model', config: cfg,
                       make: (s, v, att, wire) => modelPolicy(cfg, { fetchImpl: B.recordingFetch(globalThis.fetch, wire) }) };
        } else {
            name = a.policy;
            if (!BASELINES[name]) throw new Error('--policy is one of ' + Object.keys(BASELINES).join(', ') + ', or give --model');
            policy = { name, kind: 'baseline', make: BASELINES[name] };
        }
        const out = a.out || `${String(name).replace(/[^A-Za-z0-9._-]+/g, '-')}.warbench.jsonl.gz`;
        // Streamed as it is made (plain JSON lines), then gzipped whole at the end.
        const partial = out + '.partial.jsonl';
        fs.writeFileSync(partial, '');
        const t0 = Date.now();
        const lines = await B.record({ scenarios: S.loadAll(), variants, attempts: Number(a.attempts || 1), policy,
            label: a.label || (a.model ? 'methodology preview' : null),
            onLine: line => fs.appendFileSync(partial, line + '\n'),
            onEpisode: (r, i, n) => console.log(`[${i}/${n}] ${r.id}/${r.variant}/${r.attempt}: ${r.outcome} in ${r.rounds} rounds (${Math.round((Date.now() - t0) / 1000)} s)`) });
        B.write(lines, out);
        fs.unlinkSync(partial);
        const sc = JSON.parse(lines[lines.length - 1]).score;
        console.log(`${name}: ${sc.episodes} episodes, score ${sc.meanScore.mean.toFixed(2)} [${sc.meanScore.lo.toFixed(2)}, ${sc.meanScore.hi.toFixed(2)}], success ${pct(sc.success.p)} [${pct(sc.success.lo)}, ${pct(sc.success.hi)}] -> ${out}`);
    } else if (cmd === 'calibrate') {
        const cfg = seatArg(a);
        const s = S.loadAll().find(x => x.id === (a.scenario || 'recover-01'));
        const ep = await S.begin(s, 'identity');
        const wire = [];
        const policy = modelPolicy(cfg, { fetchImpl: B.recordingFetch(globalThis.fetch, wire) });
        const state = ep.mgr.buildGameStateJSON(ep.subjectController);
        const t = Date.now();
        const env = await policy({ round: 1, state, episode: ep });
        const ms = Date.now() - t, x = wire[0] || {};
        let usage = null, calls = 0, finish = null;
        try {   // through the seat's own reader, whatever protocol it speaks
            const j = JSON.parse(x.response), M = ep.mgr.constructor, who = cfg.provider || 'openai', n = M.normalizeResponse(who, j);
            usage = M.extractUsage(who, j); finish = n.finish_reason; calls = (n.tool_calls || []).length;
        } catch (e) {}
        console.log(JSON.stringify({ seat: cfg.name, scenario: s.id, status: x.status, ms, finish, toolCalls: calls,
            commands: env && env.commands ? env.commands.map(c => c.action) : null,
            promptTokens: usage && usage.prompt, completionTokens: usage && usage.completion,
            lastResult: ep.subjectController.lastActionResult ? String(ep.subjectController.lastActionResult).slice(0, 160) : null }));
    } else if (cmd === 'verify') {
        const v = await B.verify(B.readLines(bundleArg(a)), { foreignCode: !!a['foreign-code'] });
        console.log(verdictLine(v));
        process.exitCode = v.ok ? 0 : 1;
    } else if (cmd === 'report') {
        const file = bundleArg(a), lines = B.readLines(file);
        const v = await B.verify(lines, { foreignCode: !!a['foreign-code'] });
        if (v.notRun) { console.log(verdictLine(v)); process.exitCode = 1; return; }
        const out = a.out || file.replace(/\.warbench\.jsonl\.gz$/, '') + '.report.html';
        fs.writeFileSync(out, reportHtml(lines, v));
        console.log(`${verdictLine(v)}\nreport -> ${out}`);
        // A report of a run that does not verify is still written, and still a failure.
        process.exitCode = v.ok ? 0 : 1;
    } else {
        console.log(usage());
        process.exitCode = cmd ? 1 : 0;
    }
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { reportHtml };
