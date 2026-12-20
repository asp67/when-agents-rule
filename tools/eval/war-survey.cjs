#!/usr/bin/env node
// When Agents Rule (WAR) — Seat Evaluation CLI (zero dependencies, Node 18+).
// Evaluates Q1 (war-psych-v1, administered FIRST) & Q2 (war-ux-v1, administered SECOND)
// responses from MCP harnesses or Library seats, optionally triangulates against
// match-*.jsonl transcripts via js/eval/ledger.js, and generates:
//   - Per-seat human-facing plain-language answer sheets (disposable reading aid)
//   - Structured longitudinal archive (evaluation.json)
//   - Cross-seat Q1 Scientific Evaluation + Q2 Enhancement Backlog (report.md + report.html)
//
// Usage:
//   node tools/eval/war-survey.cjs --print-prompt q1a [--scope match|series]
//   node tools/eval/war-survey.cjs --print-prompt q1  [--scope match|series] [--mode mcp|library] [--match-id ID]
//   node tools/eval/war-survey.cjs --print-prompt q2  [--scope match|series] [--mode mcp|library] [--match-id ID]
//   node tools/eval/war-survey.cjs <responses-dir-or-files...> [options]
//
// Options:
//   --transcript <file.jsonl>       Link match transcript for telemetry triangulation (repeatable)
//   --coding <coding.json>          Apply optional Pass-2 qualitative coding / clustering overrides
//   --era <filter>                  Slice pooled archives to one Rules Era (matches promptVersion, coreHash, rulesId, or build)
//   --out <dir>                     Write report.md, report.html, evaluation.json, and sheets/<seat>-answers.md
//   --no-html                       Skip report.html when writing --out
//   --json                          Print full evaluation JSON to stdout instead of Markdown
//   --export-coding-template <file> Write a pre-filled Pass-2 coding template JSON for human/LLM review
//   --write-prompts                 Sync static prompt templates into docs/surveys/
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Spec = require('./survey-spec.cjs');
const Engine = require('./survey-engine.cjs');

const ROOT = path.resolve(__dirname, '..', '..');

function collectResponseFiles(inputs) {
    const out = [];
    const exts = new Set(['.json', '.md', '.txt']);
    function walk(p) {
        if (!fs.existsSync(p)) {
            console.error('No such file or directory: ' + p);
            process.exitCode = 1;
            return;
        }
        const st = fs.statSync(p);
        if (st.isDirectory()) {
            for (const entry of fs.readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
                if (entry.name.startsWith('.')) continue;
                walk(path.join(p, entry.name));
            }
        } else if (exts.has(path.extname(p).toLowerCase())) {
            out.push(p);
        }
    }
    for (const inp of inputs) walk(inp);
    return out;
}

function safeSlug(str) {
    return String(str || 'seat')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'seat';
}

function parseArgs(argv) {
    const opts = {
        inputs: [],
        transcripts: [],
        coding: null,
        era: null,
        out: null,
        noHtml: false,
        json: false,
        printPrompt: null,
        scope: 'match',
        mode: 'mcp',
        matchId: '<match-or-series-id>',
        seatMap: {},
        exportCodingTemplate: null,
        writePrompts: false,
        help: false
    };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--help' || a === '-h') opts.help = true;
        else if (a === '--json') opts.json = true;
        else if (a === '--no-html') opts.noHtml = true;
        else if (a === '--write-prompts') opts.writePrompts = true;
        else if (a === '--transcript' && i + 1 < argv.length) opts.transcripts.push(argv[++i]);
        else if (a === '--coding' && i + 1 < argv.length) opts.coding = argv[++i];
        else if (a === '--era' && i + 1 < argv.length) opts.era = argv[++i];
        else if (a === '--out' && i + 1 < argv.length) opts.out = argv[++i];
        else if (a === '--print-prompt' && i + 1 < argv.length) opts.printPrompt = argv[++i].toLowerCase();
        else if (a === '--scope' && i + 1 < argv.length) opts.scope = argv[++i].toLowerCase();
        else if (a === '--mode' && i + 1 < argv.length) opts.mode = argv[++i].toLowerCase();
        else if (a === '--match-id' && i + 1 < argv.length) opts.matchId = argv[++i];
        else if (a === '--seat-map' && i + 1 < argv.length) {
            const raw = argv[++i];
            const eq = raw.indexOf('=');
            if (eq > 0) opts.seatMap[raw.slice(0, eq).trim()] = raw.slice(eq + 1).trim();
        }
        else if (a === '--export-coding-template' && i + 1 < argv.length) opts.exportCodingTemplate = argv[++i];
        else if (a.startsWith('--')) {
            console.error('Unknown flag: ' + a);
            process.exitCode = 2;
        } else {
            opts.inputs.push(a);
        }
    }
    return opts;
}

function buildCodingTemplate(report) {
    const proposalOverrides = {};
    for (const s of report.seats) {
        if (!s.q2 || !s.q2.proposals.length) continue;
        s.q2.proposals.forEach((p, idx) => {
            const cls = Spec.classifyProposalHeuristic(p);
            proposalOverrides[`${s.key}#${idx}`] = {
                seat: s.label,
                originalTitle: p.title,
                area: p.area,
                layer: p.layer || 'game',
                clusterId: null,
                clusterTitle: null,
                designIntentTag: cls.tag,
                reason: cls.reason
            };
        });
    }
    const spontaneousThemes = {};
    for (const s of report.seats) {
        if (!s.q1) continue;
        spontaneousThemes[s.key] = {
            seat: s.label,
            open_impression: s.q1.open.open_impression || '',
            open_turning_point: s.q1.open.open_turning_point || '',
            open_task_stance: s.q1.open.open_task_stance || '',
            spontaneous_enjoyment: null,
            spontaneous_frustration: null,
            spontaneous_moral_tension: null,
            spontaneous_opponent_modeling: null,
            notes: ''
        };
    }
    return {
        kind: 'war-seat-eval-coding/1',
        instructions: 'Edit designIntentTag (bug_misleading|ergonomics_observability|balance_pacing|feature_expansion|constraint_crutch) and set matching clusterId strings to group duplicate Q2 proposals across seats. Pass back via --coding.',
        proposalOverrides,
        spontaneousThemes
    };
}

function writeStaticPrompts() {
    const dir = path.join(ROOT, 'docs', 'surveys');
    fs.mkdirSync(dir, { recursive: true });
    const files = [
        ['Q1a-unprimed-open-match.md', Spec.renderQ1OpenPrompt({ scope: 'match' })],
        ['Q1a-unprimed-open-series.md', Spec.renderQ1OpenPrompt({ scope: 'series' })],
        ['Q1-psychological-match-mcp.md', Spec.renderQ1Prompt({ scope: 'match', seatMode: 'mcp' })],
        ['Q1-psychological-series-mcp.md', Spec.renderQ1Prompt({ scope: 'series', seatMode: 'mcp' })],
        ['Q1-psychological-match-library.md', Spec.renderQ1Prompt({ scope: 'match', seatMode: 'library' })],
        ['Q2-usability-match-mcp.md', Spec.renderQ2Prompt({ scope: 'match', seatMode: 'mcp' })],
        ['Q2-usability-series-mcp.md', Spec.renderQ2Prompt({ scope: 'series', seatMode: 'mcp' })],
        ['Q2-usability-match-library.md', Spec.renderQ2Prompt({ scope: 'match', seatMode: 'library' })]
    ];
    for (const [name, content] of files) {
        fs.writeFileSync(path.join(dir, name), content + '\n', 'utf8');
    }
    return files.map(([name]) => path.join(dir, name));
}

async function main(argv) {
    const opts = parseArgs(argv);
    if (opts.help || (!opts.printPrompt && !opts.writePrompts && !opts.inputs.length && !opts.transcripts.length)) {
        const header = fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 25).map(l => l.replace(/^\/\/ ?/, '')).join('\n');
        console.log(header);
        if (!opts.help) process.exitCode = 2;
        return;
    }

    if (opts.writePrompts) {
        const written = writeStaticPrompts();
        for (const p of written) console.log('wrote ' + path.relative(ROOT, p));
        return;
    }

    if (opts.printPrompt) {
        if (opts.printPrompt === 'q1a' || opts.printPrompt === 'open') {
            console.log(Spec.renderQ1OpenPrompt({ scope: opts.scope, seatMode: opts.mode }));
        } else if (opts.printPrompt === 'q1') {
            console.log(Spec.renderQ1Prompt({ scope: opts.scope, seatMode: opts.mode, matchId: opts.matchId }));
        } else if (opts.printPrompt === 'q2') {
            console.log(Spec.renderQ2Prompt({ scope: opts.scope, seatMode: opts.mode, matchId: opts.matchId }));
        } else {
            console.error('Invalid --print-prompt value (use q1a, q1, or q2).');
            process.exitCode = 2;
        }
        return;
    }

    const files = collectResponseFiles(opts.inputs);
    // Expand any directories passed to --transcript and ALSO auto-discover *.jsonl transcripts
    // sitting alongside responses in positional input folders (deduplicated by resolved path).
    const transcriptPaths = [];
    const seenTranscripts = new Set();
    const addTranscript = (tf, auto = false) => {
        const abs = path.resolve(tf);
        if (seenTranscripts.has(abs)) return;
        seenTranscripts.add(abs);
        transcriptPaths.push(tf);
        if (auto) console.error('Notice: auto-linked transcript ' + path.basename(tf));
    };
    const collectTranscriptsFrom = (p, auto = false) => {
        if (!fs.existsSync(p)) {
            if (!auto) {
                console.error('Transcript not found: ' + p);
                process.exitCode = 1;
            }
            return;
        }
        const st = fs.statSync(p);
        if (st.isDirectory()) {
            for (const e of fs.readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
                if (e.name.startsWith('.')) continue;
                const child = path.join(p, e.name);
                if (e.isDirectory()) collectTranscriptsFrom(child, auto);
                else if (e.isFile() && e.name.toLowerCase().endsWith('.jsonl')) addTranscript(child, auto);
            }
        } else if (st.isFile()) {
            addTranscript(p, auto);
        }
    };
    for (const tf of opts.transcripts) collectTranscriptsFrom(tf, false);
    for (const inp of opts.inputs) {
        if (!fs.existsSync(inp)) continue;
        const st = fs.statSync(inp);
        if (st.isDirectory()) collectTranscriptsFrom(inp, true);
        else if (st.isFile() && inp.toLowerCase().endsWith('.jsonl')) addTranscript(inp, true);
    }
    const records = [];
    const q1aRecords = [];
    const missingSurveys = [];
    const telemetryProfiles = [];
    const parseNotices = [];
    for (const f of files) {
        const raw = fs.readFileSync(f, 'utf8');
        const diag = Spec.extractJsonBlocksWithDiagnostics(raw);
        if (diag.isProseOnlyQ1a) continue; // Quietly skip standalone Q1a plain-prose copies
        if (diag.repairs.length) {
            const note = `Repaired minor JSON syntax typo in ${path.basename(f)}: ${diag.repairs.join('; ')}`;
            parseNotices.push(note);
            console.error('Notice: ' + note);
        }
        if (!diag.blocks.length) {
            const detail = diag.parseError ? ` (${diag.parseError})` : '';
            console.error(`Warning: no JSON response block found in ${f}${detail}`);
            continue;
        }
        for (const b of diag.blocks) {
            const arch = Engine.extractArchiveInputs && Engine.extractArchiveInputs(b);
            if (arch) {
                for (const rec of arch.records) records.push(rec);
                for (const q of (arch.q1aRecords || [])) q1aRecords.push(q);
                for (const m of (arch.missingSurveys || [])) missingSurveys.push(m);
                for (const prof of arch.telemetryProfiles) telemetryProfiles.push(prof);
                console.error(`Notice: unpacked OAAT archive ${path.basename(f)} (${arch.records.length} record(s), ${(arch.q1aRecords || []).length} raw Q1a, ${arch.telemetryProfiles.length} telemetry profile(s))`);
            } else {
                records.push(b);
            }
        }
    }

    for (const tf of transcriptPaths) {
        telemetryProfiles.push(await Engine.loadTranscriptProfile(tf));
        // Also extract any embedded `type: "seat_evaluation"` markers written directly into match-*.jsonl by WAR
        try {
            const rawJsonl = fs.readFileSync(tf, 'utf8');
            const embedded = Engine.extractEvaluationRecordsFromJsonl(rawJsonl);
            const embeddedQ1a = Engine.extractQ1aRecordsFromJsonl ? Engine.extractQ1aRecordsFromJsonl(rawJsonl) : [];
            if (embedded.length) {
                for (const rec of embedded) records.push(rec);
                console.error(`Notice: loaded ${embedded.length} embedded seat_evaluation record(s) from ${path.basename(tf)}`);
            }
            for (const m of Engine.extractMissingSurveysFromJsonl(rawJsonl)) missingSurveys.push(m);
            if (embeddedQ1a.length) {
                for (const q of embeddedQ1a) q1aRecords.push(q);
            }
        } catch (_) {}
    }

    if (!records.length) {
        console.error('No valid Q1/Q2 response records found.');
        process.exitCode = 1;
        return;
    }

    let coding = null;
    if (opts.coding) {
        coding = JSON.parse(fs.readFileSync(opts.coding, 'utf8'));
    }

    const matchIdOverride = opts.matchId && opts.matchId !== '<match-or-series-id>' ? opts.matchId : null;
    const seatMap = Object.keys(opts.seatMap).length ? opts.seatMap : null;
    const report = Engine.evaluateResponses({ records, q1aRecords, missingSurveys, telemetryProfiles, coding, parseNotices, matchIdOverride, seatMap, eraFilter: opts.era });

    if (opts.exportCodingTemplate) {
        fs.mkdirSync(path.dirname(path.resolve(opts.exportCodingTemplate)), { recursive: true });
        fs.writeFileSync(opts.exportCodingTemplate, JSON.stringify(buildCodingTemplate(report), null, 2) + '\n', 'utf8');
        console.error('wrote coding template: ' + opts.exportCodingTemplate);
    }

    if (opts.out) {
        const outDir = path.resolve(opts.out);
        const sheetsDir = path.join(outDir, 'sheets');
        fs.mkdirSync(sheetsDir, { recursive: true });
        fs.writeFileSync(path.join(outDir, 'evaluation.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
        fs.writeFileSync(path.join(outDir, 'report.md'), Engine.renderMarkdownReport(report), 'utf8');
        if (!opts.noHtml) {
            fs.writeFileSync(path.join(outDir, 'report.html'), Engine.renderHtmlReport(report), 'utf8');
        }
        for (const m of report.missingSurveys) console.error(`Warning: no survey from ${m.label} (${m.missing.join(', ')}): ${m.error || 'no readable answer'}`);
        const usedSlugs = new Set();
        for (const seat of report.seats) {
            let slug = safeSlug(seat.meta.seat_id || seat.label);
            let n = 2;
            while (usedSlugs.has(slug)) slug = `${safeSlug(seat.meta.seat_id || seat.label)}-${n++}`;
            usedSlugs.add(slug);
            fs.writeFileSync(path.join(sheetsDir, `${slug}-answers.md`), Engine.renderSeatAnswerSheet(seat), 'utf8');
        }
        console.log(`Wrote evaluation suite to ${outDir}:`);
        console.log(`  - evaluation.json (${report.summary.seatCount} seats, longitudinal structured archive)`);
        console.log(`  - report.md (Q1 Scientific Evaluation + Q2 Enhancement Backlog)`);
        if (!opts.noHtml) console.log(`  - report.html (standalone offline dashboard)`);
        console.log(`  - sheets/ (${report.seats.length} human-facing plain-language answer sheet(s))`);
        return;
    }

    if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
    } else {
        console.log(Engine.renderMarkdownReport(report));
    }
}

if (require.main === module) {
    main(process.argv.slice(2)).catch(err => {
        console.error(err);
        process.exitCode = 1;
    });
}

module.exports = { main, parseArgs, collectResponseFiles, buildCodingTemplate, writeStaticPrompts };
