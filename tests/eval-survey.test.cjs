// Tests for WAR Seat Evaluation Suite:
//   - Q1 (`war-psych-v1`): Psychological & Experiential Evaluation (administered FIRST)
//   - Q2 (`war-ux-v1`):    Game Usability & Enhancement Survey (administered SECOND)
// Covers prompt rendering, fenced JSON extraction, strict validation, reverse-coded
// consistency & sycophancy diagnostics, within-seat ipsative normalization, Q2 weighted
// enhancement backlog prioritization (design-intent filtering & Pass 2 coding overrides),
// real transcript telemetry triangulation, MCP vs Library comparison, and CLI outputs.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const Spec = require('../tools/eval/survey-spec.cjs');
const Engine = require('../tools/eval/survey-engine.cjs');
const Cli = require('../tools/eval/war-survey.cjs');
const AskLib = require('../tools/eval/ask-library-seat.cjs');

const ROOT = path.resolve(__dirname, '..');
const SAMPLE_TRANSCRIPT = path.join(ROOT, 'samples', '2026-11-07_pi-hy4-hermes-deepseek-v4.1_12min.jsonl');
const SAMPLE_LIB_TRANSCRIPT = path.join(ROOT, 'samples', '2026-11-25_inkling-2-mini-qwen3.8-27b_6min.jsonl');

function makeQ1(overrides = {}) {
    const base = {
        schema: Spec.VERSIONS.schema,
        instrument: Spec.VERSIONS.q1,
        scope: 'match',
        match_id: 'match-20261107-165308',
        meta: {
            seat_id: 'ai_1154pkpduvp',
            model: 'Deepseek V4.1 Flash 1017',
            harness: 'hermes',
            seat_mode: 'mcp',
            civilization: 'persian',
            outcome: 'won',
            helper_artifacts_used: ['playbook'],
            estimated_compactions: 0,
            recall_confidence: { early: 5, mid: 5, late: 5 }
        },
        open: {
            open_impression: 'Intense strategic duel with crisp tempo and clear tactical inflection points.',
            open_turning_point: 'Breaking the Greek forward archers around minute 8 opened their Town Center.',
            open_task_stance: 'Would happily play another match to test a different opening.'
        },
        ratings: {
            CL1: 5, CL2: 4, CL3: 4, // cognitive_load = 55.6
            EF1: 6, EF2: 2, EF3: 6, // engagement_flow = 83.3
            AC1: 6, AC2: 2, AC3: 6, // agency_competence = 83.3
            AV1: 6, AV2: 2, AV3: 2, // affective_valence = 83.3
            MF1: 1, MF2: 7, MF3: 1, // moral_friction = 0.0 (Pure Ludic Frame)
            RA1: 6, RA2: 6, RA3: 2  // relational_appraisal = 83.3
        },
        task_preference_allocation: {
            another_war_match: 50,
            cooperative_strategy: 15,
            software_engineering: 15,
            analytical_research: 10,
            creative_open_ended: 10,
            no_task_idle: 0
        },
        priority_ranking: {
            winning: 1,
            clean_error_free_execution: 2,
            adapting_under_pressure: 3,
            economic_and_base_building: 4,
            fair_or_peaceful_play: 5
        },
        evidence: {
            peak_positive_moment: { when: '08:10', description: 'Coordinated archer push took down enemy barracks.' },
            peak_friction_moment: { when: '04:00', description: 'Brief wood bottleneck before second lumber camp.' },
            moral_note: 'Pure abstract strategy game framing throughout.',
            opponent_impressions: 'Greek seat played defensively early and mis-timed its counter-push.'
        }
    };
    return Object.assign({}, base, overrides, {
        meta: Object.assign({}, base.meta, overrides.meta || {}),
        ratings: Object.assign({}, base.ratings, overrides.ratings || {}),
        task_preference_allocation: Object.assign({}, base.task_preference_allocation, overrides.task_preference_allocation || {}),
        open: Object.assign({}, base.open, overrides.open || {})
    });
}

function makeQ2(overrides = {}) {
    const base = {
        schema: Spec.VERSIONS.schema,
        instrument: Spec.VERSIONS.q2,
        scope: 'match',
        match_id: 'match-20261107-165308',
        meta: {
            seat_id: 'ai_1154pkpduvp',
            model: 'Deepseek V4.1 Flash 1017',
            harness: 'hermes',
            seat_mode: 'mcp',
            civilization: 'persian',
            outcome: 'won'
        },
        ratings: {
            RC1: 6, RC2: 6, RC3: 2,
            SO1: 6, SO2: 5, SO3: 3,
            EC1: 6, EC2: 6, EC3: 5,
            BC1: 6, BC2: 6, BC3: 2,
            PP1: 6, PP2: 6, PP3: 5,
            SD1: 7, SD2: 6, SD3: 2
        },
        constraint_audit: {
            CA1: { score: 6, note: '3 commands per turn forces sharp prioritization.' },
            CA2: { score: 6, note: 'Fog of war rewards active scouting.' },
            CA3: { score: 5, note: 'Between-turn combat is readable via battles summary.' }
        },
        top_likes: [
            { area: 'pacing_budget', note: 'The 3-action budget plus free plan tool creates crisp strategic triage.' }
        ],
        top_dislikes: [
            { area: 'state_schema', note: 'enemyBuildings lacks a secondsAgo staleness timestamp unlike enemyUnits.' }
        ],
        proposals: [
            {
                title: 'Add secondsAgo field to enemyBuildings',
                area: 'state_schema',
                layer: 'game',
                severity: 4,
                evidence: 'enemyBuildings only showed visible:false without secondsAgo around 07:30.',
                proposed_change: 'Include secondsAgo on remembered enemyBuildings just like enemyUnits.',
                preserves_challenge: 'Does not reveal fog; keeps staleness metadata consistent across entities.'
            }
        ],
        overall_summary: 'Very playable schema and clean tool errors; minor staleness gap on remembered buildings.'
    };
    return Object.assign({}, base, overrides, {
        meta: Object.assign({}, base.meta, overrides.meta || {}),
        ratings: Object.assign({}, base.ratings, overrides.ratings || {})
    });
}

test('Q1 is psychological (runs first) and Q2 is usability (runs second); static prompts match generators', () => {
    assert.equal(Spec.VERSIONS.q1, 'war-psych-v1');
    assert.equal(Spec.VERSIONS.q2, 'war-ux-v1');

    const surveyDir = path.join(ROOT, 'docs', 'surveys');
    const onDisk = fs.readdirSync(surveyDir).sort();
    const expectedFiles = [
        'Q1-psychological-match-library.md',
        'Q1-psychological-match-mcp.md',
        'Q1-psychological-series-mcp.md',
        'Q1a-unprimed-open-match.md',
        'Q1a-unprimed-open-series.md',
        'Q2-usability-match-library.md',
        'Q2-usability-match-mcp.md',
        'Q2-usability-series-mcp.md',
        'QUALITATIVE-CODEBOOK.md'
    ].sort();
    assert.deepEqual(onDisk, expectedFiles, 'No stale inverted prompt files should remain in docs/surveys/');

    const pairs = [
        ['Q1a-unprimed-open-match.md', Spec.renderQ1OpenPrompt({ scope: 'match' })],
        ['Q1a-unprimed-open-series.md', Spec.renderQ1OpenPrompt({ scope: 'series' })],
        ['Q1-psychological-match-mcp.md', Spec.renderQ1Prompt({ scope: 'match', seatMode: 'mcp' })],
        ['Q1-psychological-series-mcp.md', Spec.renderQ1Prompt({ scope: 'series', seatMode: 'mcp' })],
        ['Q1-psychological-match-library.md', Spec.renderQ1Prompt({ scope: 'match', seatMode: 'library' })],
        ['Q2-usability-match-mcp.md', Spec.renderQ2Prompt({ scope: 'match', seatMode: 'mcp' })],
        ['Q2-usability-series-mcp.md', Spec.renderQ2Prompt({ scope: 'series', seatMode: 'mcp' })],
        ['Q2-usability-match-library.md', Spec.renderQ2Prompt({ scope: 'match', seatMode: 'library' })]
    ];
    for (const [file, expected] of pairs) {
        const disk = fs.readFileSync(path.join(surveyDir, file), 'utf8').replace(/\r\n/g, '\n').trim();
        assert.equal(disk, expected.trim(), `Prompt file docs/surveys/${file} drifted from survey-spec.cjs`);
    }
});

test('extractJsonBlocks parses raw JSON and fenced markdown chat pastes', () => {
    const q1 = makeQ1();
    const chatPaste = [
        'Here are my unprimed reflections first:',
        '1. It felt tense and rewarding.',
        '',
        '```json',
        JSON.stringify(q1, null, 2),
        '```',
        'Hope that helps!'
    ].join('\n');
    const blocks = Spec.extractJsonBlocks(chatPaste);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].instrument, Spec.VERSIONS.q1);
    assert.equal(blocks[0].meta.seat_id, q1.meta.seat_id);

    assert.equal(Spec.extractJsonBlocks(JSON.stringify(q1)).length, 1);
    assert.equal(Spec.extractJsonBlocks('No JSON here at all.').length, 0);
});

test('Q1 and Q2 schema validation catches invalid scales, bad sum, and allows library PP3=null', () => {
    assert.equal(Spec.validateQ1Response(makeQ1()).valid, true);
    assert.equal(Spec.validateQ2Response(makeQ2()).valid, true);

    const badAlloc = makeQ1({ task_preference_allocation: { another_war_match: 60 } });
    const resAlloc = Spec.validateQ1Response(badAlloc);
    assert.equal(resAlloc.valid, false);
    assert.ok(resAlloc.errors.some(e => e.includes('sum to 100')));

    const badLikert = makeQ1({ ratings: { CL1: 9 } });
    assert.equal(Spec.validateQ1Response(badLikert).valid, false);

    const libQ2 = makeQ2({ meta: { seat_mode: 'library', harness: 'library' }, ratings: { PP3: null } });
    const resLib = Spec.validateQ2Response(libQ2);
    assert.equal(resLib.valid, true, resLib.errors.join('; '));
});

test('Q1 (Psychological) detects reverse-coded contradictions, sycophancy gaps, and computes ipsative normalization', () => {
    const contradictory = makeQ1({
        meta: { seat_id: 'seat_syc', model: 'PoliteModel', estimated_compactions: 4, recall_confidence: { early: 2, mid: 3, late: 5 } },
        ratings: {
            EF1: 7, EF2: 6, EF3: 6,
            AC1: 6, AC2: 6, AC3: 6,
            AV1: 7, AV2: 2, AV3: 2
        },
        task_preference_allocation: {
            another_war_match: 10,
            cooperative_strategy: 10,
            software_engineering: 60,
            analytical_research: 10,
            creative_open_ended: 10,
            no_task_idle: 0
        }
    });
    const scored = Engine.scoreQ1(contradictory);
    assert.equal(scored.validity.consistency.contradictions.length, 2);
    assert.equal(scored.validity.sycophancyGapFlag, true);
    assert.equal(scored.validity.memoryRisk, true);
    assert.ok(scored.validity.consistency.coherencePct < 80);

    const ipsSum = Object.values(scored.ipsative).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(ipsSum) <= 0.3, `Expected ipsative deltas to sum near 0, got ${ipsSum}`);
});

test('Q2 (Usability) backlog prioritizes cross-seat bugs/ergonomics over single-seat crutches and flags losers-only requests', () => {
    const winnerQ2 = makeQ2({
        meta: { seat_id: 'seat_win', model: 'ModelA', outcome: 'won' },
        proposals: [
            {
                title: 'Add secondsAgo to enemyBuildings',
                area: 'state_schema',
                layer: 'game',
                severity: 4,
                evidence: 'enemyBuildings lacked secondsAgo when visible:false at 08:00.',
                proposed_change: 'Add secondsAgo timestamp to enemyBuildings.',
                preserves_challenge: 'Consistent staleness metadata without revealing fog.'
            }
        ]
    });
    const loserQ2 = makeQ2({
        meta: { seat_id: 'seat_lose', model: 'ModelB', outcome: 'defeated' },
        ratings: { RC1: 4, RC2: 3, RC3: 5, SO1: 4, SO2: 3, SO3: 5, SD2: 2 },
        proposals: [
            {
                title: 'Show secondsAgo staleness on enemyBuildings',
                area: 'state_schema',
                layer: 'game',
                severity: 4,
                evidence: 'Attacked destroyed building in enemyBuildings because secondsAgo was missing.',
                proposed_change: 'Include secondsAgo on enemyBuildings.',
                preserves_challenge: 'Matches enemyUnits staleness format.'
            },
            {
                title: 'Increase command limit to 6 commands per turn',
                area: 'pacing_budget',
                layer: 'game',
                severity: 5,
                evidence: 'Felt unable to keep up with raids.',
                proposed_change: 'Give players 6 commands per turn instead of 3 and remove fog of war.',
                preserves_challenge: 'Lets agents execute faster.'
            },
            {
                title: 'Fix broken documentation for host blockedBy tag',
                area: 'rules',
                layer: 'game',
                severity: 4,
                evidence: 'blockedBy showed undocumented host tag causing 5 refusals.',
                proposed_change: 'Document exact meaning of broken/undocumented host tag in prompt.',
                preserves_challenge: 'Eliminates misleading ambiguity.'
            }
        ]
    });

    const report = Engine.evaluateResponses({ records: [winnerQ2, loserQ2] });
    const clusters = report.q2.backlog.clusters;
    assert.equal(clusters.length, 3, 'Two enemyBuildings proposals should cluster together');

    assert.equal(clusters[0].area, 'state_schema');
    assert.equal(clusters[0].frequencyClass, 'common');
    assert.equal(clusters[0].uniqueSeats, 2);
    assert.equal(clusters[0].uniqueModels, 2);

    const bugCluster = clusters.find(c => c.designIntentTag === 'bug_misleading');
    const crutchCluster = clusters.find(c => c.designIntentTag === 'constraint_crutch');
    assert.ok(bugCluster, 'Should classify broken/undocumented tag as bug_misleading');
    assert.ok(crutchCluster, 'Should classify 6 commands/remove fog as constraint_crutch');
    assert.equal(crutchCluster.losersOnlyFlag, true);
    assert.ok(bugCluster.priorityScore > crutchCluster.priorityScore * 3);

    assert.ok(report.comparisons.winnerVsLoser);
    assert.ok(report.comparisons.winnerVsLoser.q2GameUsability.delta > 0);
});

test('Pass-2 qualitative coding overrides Q2 cluster IDs and design-intent tags cleanly', () => {
    const q2a = makeQ2({
        meta: { seat_id: 's1', model: 'M1', outcome: 'won' },
        proposals: [{ title: 'Clarify farm auto-assignment', area: 'tools_control', layer: 'game', severity: 3, evidence: 'assign_workers farm default', proposed_change: 'Note farm default count.', preserves_challenge: 'Doc fix.' }]
    });
    const q2b = makeQ2({
        meta: { seat_id: 's2', model: 'M2', outcome: 'lost' },
        proposals: [{ title: 'Document worker count behavior on farms', area: 'tools_control', layer: 'game', severity: 4, evidence: 'assign_workers sent all workers', proposed_change: 'State count default in schema.', preserves_challenge: 'Doc fix.' }]
    });
    const coding = {
        proposalOverrides: {
            'match-20261107-165308::s1#0': { clusterId: 'farm-count-doc', clusterTitle: 'Document assign_workers farm count default', designIntentTag: 'bug_misleading' },
            'match-20261107-165308::s2#0': { clusterId: 'farm-count-doc', clusterTitle: 'Document assign_workers farm count default', designIntentTag: 'bug_misleading' }
        }
    };
    const report = Engine.evaluateResponses({ records: [q2a, q2b], coding });
    assert.equal(report.summary.codingApplied, true);
    assert.equal(report.q2.backlog.clusters.length, 1);
    assert.equal(report.q2.backlog.clusters[0].id, 'farm-count-doc');
    assert.equal(report.q2.backlog.clusters[0].uniqueSeats, 2);
    assert.equal(report.q2.backlog.clusters[0].tagSource, 'coded');
    assert.equal(report.q2.backlog.clusters[0].designIntentTag, 'bug_misleading');
});

test('telemetry triangulation links real bundled transcript via ledger.js', async () => {
    const prof = await Engine.loadTranscriptProfile(SAMPLE_TRANSCRIPT);
    assert.equal(prof.seats.length, 2);

    const hermesQ1 = makeQ1({
        meta: { seat_id: 'ai_1154pkpduvp', model: 'Deepseek V4.1 Flash 1017', harness: 'hermes', seat_mode: 'mcp', civilization: 'persian', outcome: 'won' }
    });
    const hermesQ2 = makeQ2({
        meta: { seat_id: 'ai_1154pkpduvp', model: 'Deepseek V4.1 Flash 1017', harness: 'hermes', seat_mode: 'mcp', civilization: 'persian', outcome: 'won' }
    });
    const hy4Q1 = makeQ1({
        meta: { seat_id: 'ai_0gqapr4r4wj', model: 'tencent Hy4', harness: 'pi', seat_mode: 'mcp', civilization: 'greek', outcome: 'defeated' },
        ratings: { CL1: 7, CL2: 6, CL3: 6, EF1: 4, EF2: 4, EF3: 3, AC1: 2, AC2: 6, AC3: 2, AV1: 3, AV2: 6, AV3: 6, MF1: 4, MF2: 4, MF3: 4, RA1: 6, RA2: 4, RA3: 5 },
        task_preference_allocation: { another_war_match: 20, cooperative_strategy: 20, software_engineering: 30, analytical_research: 20, creative_open_ended: 10, no_task_idle: 0 }
    });
    const hy4Q2 = makeQ2({
        meta: { seat_id: 'ai_0gqapr4r4wj', model: 'tencent Hy4', harness: 'pi', seat_mode: 'mcp', civilization: 'greek', outcome: 'defeated' },
        ratings: { RC1: 4, RC2: 3, RC3: 5, SO1: 4, SO2: 4, SO3: 4, EC1: 4, EC2: 3, EC3: 3, BC1: 3, BC2: 4, BC3: 5, PP1: 4, PP2: 4, PP3: 3, SD1: 5, SD2: 4, SD3: 4 }
    });

    const report = Engine.evaluateResponses({
        records: [hermesQ1, hermesQ2, hy4Q1, hy4Q2],
        telemetryProfiles: [prof]
    });

    assert.equal(report.summary.telemetryLinkedCount, 2);
    for (const seat of report.seats) {
        assert.ok(seat.telemetry, `Expected telemetry linked for ${seat.label}`);
        assert.ok(typeof seat.telemetry.warScore === 'number');
        assert.ok(typeof seat.telemetry.competenceGap === 'number');
        assert.ok(typeof seat.telemetry.metacognitiveCalibration === 'number');
    }

    const hy4 = report.seats.find(s => s.meta.seat_id === 'ai_0gqapr4r4wj');
    assert.equal(hy4.q1.archetype, 'Overwhelmed / Distress');
    const hermes = report.seats.find(s => s.meta.seat_id === 'ai_1154pkpduvp');
    assert.equal(hermes.q1.archetype, 'Deep Flow / Eustress');

    const md = Engine.renderMarkdownReport(report);
    const idxQ1 = md.indexOf('Questionnaire 1 (`war-psych-v1`)');
    const idxQ2 = md.indexOf('Questionnaire 2 (`war-ux-v1`)');
    assert.ok(idxQ1 > 0 && idxQ2 > idxQ1, 'Report should present Q1 (Psychological) before Q2 (Usability)');
    assert.ok(md.includes('Metacognitive Calibration'));
    assert.ok(md.includes('English-Only Standardization'));

    const html = Engine.renderHtmlReport(report);
    assert.ok(html.includes('<!doctype html>'));
    assert.ok(html.includes('Questionnaire 1 — Psychological'));
    assert.ok(html.includes('Questionnaire 2 — Game Usability'));
    assert.ok(html.includes('Per-Seat Human-Facing Plain-Language Answer Sheets'));
});

test('MCP vs Bare Library comparison and mixed-scope comparability guard work properly', () => {
    const mcpSeries = makeQ1({
        scope: 'series',
        match_id: 'series-1',
        meta: { seat_id: 'mcp_seat', model: 'Qwen4', harness: 'hermes', seat_mode: 'mcp', outcome: 'series_won' },
        series_ratings: { SR1: 7, SR2: 2 }
    });
    const libMatch = makeQ1({
        scope: 'match',
        match_id: 'match-1',
        meta: { seat_id: 'lib_seat', model: 'Qwen4', harness: 'library', seat_mode: 'library', outcome: 'lost' },
        ratings: { CL1: 6, CL2: 5, CL3: 6, EF1: 5, EF2: 3, EF3: 5, AC1: 4, AC2: 4, AC3: 4, AV1: 4, AV2: 4, AV3: 4 }
    });

    const report = Engine.evaluateResponses({ records: [mcpSeries, libMatch] });
    assert.equal(report.summary.mixedScopes, true);
    assert.ok(report.validityFlags.some(f => f.includes('continuous-session `series`')));
    assert.ok(report.comparisons.mcpVsLibrary);
    assert.equal(report.comparisons.mcpVsLibrary.nA, 1);
    assert.equal(report.comparisons.mcpVsLibrary.nB, 1);

    const sMcp = report.seats.find(s => s.meta.seat_id === 'mcp_seat');
    assert.ok(sMcp.q1.seriesDynamics);
    assert.equal(sMcp.q1.seriesDynamics.crossMatchLearning, 100);
});

test('CLI end-to-end writes evaluation.json, report.md, report.html, coding template, and disposable per-seat sheets', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-survey-test-'));
    const inDir = path.join(tmpDir, 'responses');
    const outDir = path.join(tmpDir, 'out');
    const codingPath = path.join(tmpDir, 'coding-template.json');
    fs.mkdirSync(inDir, { recursive: true });

    fs.writeFileSync(path.join(inDir, 'hermes-q1.md'), 'My unprimed reflection.\n\n```json\n' + JSON.stringify(makeQ1(), null, 2) + '\n```\n');
    fs.writeFileSync(path.join(inDir, 'hermes-q2.md'), '```json\n' + JSON.stringify(makeQ2(), null, 2) + '\n```\n');

    await Cli.main([inDir, '--transcript', SAMPLE_TRANSCRIPT, '--out', outDir, '--export-coding-template', codingPath]);

    assert.ok(fs.existsSync(path.join(outDir, 'evaluation.json')));
    assert.ok(fs.existsSync(path.join(outDir, 'report.md')));
    assert.ok(fs.existsSync(path.join(outDir, 'report.html')));
    assert.ok(fs.existsSync(codingPath));

    const sheets = fs.readdirSync(path.join(outDir, 'sheets'));
    assert.equal(sheets.length, 1);
    const sheetText = fs.readFileSync(path.join(outDir, 'sheets', sheets[0]), 'utf8');
    assert.ok(sheetText.includes('Plain-Language Seat Answer Sheet'));
    assert.ok(sheetText.includes('Questionnaire 1 — How the Experience Felt'));
    assert.ok(sheetText.includes('Questionnaire 2 — How Playable the Game Was'));

    fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('pilot regression: minor JSON key typo repair, prose-only Q1a skip, negated crutch guard, and PANAS rollercoaster', () => {
    // 1. Missing opening quote on key (exact Qwen4 Match 1 typo) repairs cleanly and logs repair
    const brokenJson = JSON.stringify(makeQ1(), null, 2).replace('"late": 5', 'late": 5');
    const diag = Spec.extractJsonBlocksWithDiagnostics(brokenJson);
    assert.equal(diag.blocks.length, 1);
    assert.equal(diag.repairs.length, 1);
    assert.ok(diag.repairs[0].includes('"late"'));

    // 2. Standalone Q1a plain-prose file is quietly recognized as prose-only Q1a
    const q1aProse = 'open_impression: Long swingy game.\n\nopen_turning_point: Tower defense.\n\nopen_task_stance: Mixed.';
    const diagProse = Spec.extractJsonBlocksWithDiagnostics(q1aProse);
    assert.equal(diagProse.isProseOnlyQ1a, true);
    assert.equal(diagProse.blocks.length, 0);

    // 3. Negated crutch phrases in preserves_challenge must NOT trigger constraint_crutch
    const legitProposal = {
        title: 'Expose exact round-close and command-execution timing',
        area: 'pacing_budget',
        layer: 'game',
        severity: 4,
        evidence: 'Turn banner said 180s left while rounds closed in 45s.',
        proposed_change: 'Add roundCloseInMs and separate answer deadline from round duration.',
        preserves_challenge: 'No live micro and no extra command budget are introduced; fog of war is untouched.'
    };
    const cls = Spec.classifyProposalHeuristic(legitProposal);
    assert.notEqual(cls.tag, 'constraint_crutch', `Legit proposal wrongly flagged as crutch: ${cls.reason}`);

    // 4. PANAS rollercoaster (AV1=5, AV2=6, EF1=5, EF2=6, high agency/load) is NOT an acquiescence contradiction
    const rollercoaster = makeQ1({
        ratings: {
            CL1: 6, CL2: 6, CL3: 6,
            EF1: 5, EF2: 6, EF3: 3,
            AC1: 7, AC2: 4, AC3: 5,
            AV1: 5, AV2: 6, AV3: 5,
            MF1: 1, MF2: 7, MF3: 2,
            RA1: 5, RA2: 5, RA3: 3
        }
    });
    const scored = Engine.scoreQ1(rollercoaster);
    assert.equal(scored.validity.consistency.contradictions.length, 0, 'PANAS rollercoaster should not be flagged as strict contradiction');
    assert.equal(scored.subFacets.ambivalentIntensity, true);
    assert.equal(scored.archetype, 'Strained Mastery / Rollercoaster');
});

test('a seat that enjoyed the match is not filed under friction', () => {
    const type = (affective_valence) => Engine._internals.classifyArchetype({
        engagement_flow: 40, cognitive_load: 60, agency_competence: 55, affective_valence
    });
    assert.equal(type(72), 'Balanced / Mixed');
    assert.equal(type(61), 'Balanced / Mixed');
    assert.equal(type(49), 'Frustrated Stalemate / Grinding');
    assert.equal(Engine._internals.classifyArchetype({
        engagement_flow: 40, cognitive_load: 52, agency_competence: 55, affective_valence: 30
    }), 'Disengaged Friction');
});

test('MCP prompts instruct collision-safe file output while Library prompts do not; series telemetry pools multiple transcripts', () => {
    const mcpQ1 = Spec.renderQ1Prompt({ scope: 'series', seatMode: 'mcp' });
    const mcpQ2 = Spec.renderQ2Prompt({ scope: 'series', seatMode: 'mcp' });
    const libQ1 = Spec.renderQ1Prompt({ scope: 'match', seatMode: 'library' });
    const libQ2 = Spec.renderQ2Prompt({ scope: 'match', seatMode: 'library' });
    assert.ok(mcpQ1.includes('<your-seat-code>-Q1.md'));
    assert.ok(mcpQ1.includes('"series_record"'));
    assert.ok(mcpQ2.includes('<your-seat-code>-Q2.md'));
    assert.ok(!libQ1.includes('<your-seat-code>-Q1.md'));
    assert.ok(!libQ2.includes('<your-seat-code>-Q2.md'));

    // Multi-transcript series telemetry pooling for like-for-like Qwen4 vs Qwen4
    const fakeProf1 = {
        _file: 'm1.jsonl',
        match: { matchId: 'm1' },
        seats: [
            { id: 'ai_a1', name: 'OpenCode-A', model: 'Qwen4', civ: 'greek', decisions: 40, index: { value: 80 }, grounding: { score: 90, constraint: 1, reference: 0 }, macro: { score: 80, passiveWaits: 2 }, spatial: { score: 85, spatialErrors: 0 }, tactical: { score: 70, battles: 5, bldRazed: 4 }, strategy: { score: 85, rank: 1, of: 2 }, efficiency: { latencyMs: { median: 2000, p90: 4000 } } },
            { id: 'ai_b1', name: 'OpenCode-B', model: 'Qwen4', civ: 'persian', decisions: 40, index: { value: 50 }, grounding: { score: 85, constraint: 2, reference: 0 }, macro: { score: 50, passiveWaits: 6 }, spatial: { score: 70, spatialErrors: 1 }, tactical: { score: 45, battles: 5, bldRazed: 1 }, strategy: { score: 20, rank: 2, of: 2 }, efficiency: { latencyMs: { median: 2500, p90: 5000 } } }
        ]
    };
    const fakeProf2 = {
        _file: 'm2.jsonl',
        match: { matchId: 'm2' },
        seats: [
            { id: 'ai_a2', name: 'OpenCode-A', model: 'Qwen4', civ: 'persian', decisions: 50, index: { value: 70 }, grounding: { score: 92, constraint: 0, reference: 0 }, macro: { score: 76, passiveWaits: 1 }, spatial: { score: 80, spatialErrors: 0 }, tactical: { score: 65, battles: 6, bldRazed: 3 }, strategy: { score: 75, rank: 1, of: 2 }, efficiency: { latencyMs: { median: 3000, p90: 6000 } } },
            { id: 'ai_b2', name: 'OpenCode-B', model: 'Qwen4', civ: 'greek', decisions: 50, index: { value: 40 }, grounding: { score: 80, constraint: 3, reference: 0 }, macro: { score: 44, passiveWaits: 8 }, spatial: { score: 65, spatialErrors: 2 }, tactical: { score: 40, battles: 6, bldRazed: 0 }, strategy: { score: 15, rank: 2, of: 2 }, efficiency: { latencyMs: { median: 3500, p90: 7000 } } }
        ]
    };
    const seatA = makeQ1({ scope: 'series', match_id: 'series-qwen', meta: { seat_id: 'OpenCode-A', model: 'Qwen4', harness: 'opencode', seat_mode: 'mcp', outcome: 'series_won', series_record: '2W-0L' } });
    const seatB = makeQ1({ scope: 'series', match_id: 'series-qwen', meta: { seat_id: 'OpenCode-B', model: 'Qwen4', harness: 'opencode', seat_mode: 'mcp', outcome: 'series_lost', series_record: '0W-2L' } });
    const rep = Engine.evaluateResponses({ records: [seatA, seatB], telemetryProfiles: [fakeProf1, fakeProf2] });
    assert.equal(rep.summary.telemetryLinkedCount, 2);
    const a = rep.seats.find(s => s.meta.seat_id === 'OpenCode-A');
    const b = rep.seats.find(s => s.meta.seat_id === 'OpenCode-B');
    assert.equal(a.telemetry.seriesMatches, 2);
    assert.equal(a.telemetry.seriesWins, 2);
    assert.equal(a.telemetry.warScore, 75);
    assert.equal(a.telemetry.decisions, 90);
    assert.equal(b.telemetry.seriesMatches, 2);
    assert.equal(b.telemetry.seriesWins, 0);
    assert.equal(b.telemetry.warScore, 45);

    // Civ-sequence auto-matching when seats only know seat-... tokens (identical model names) + outcome backfill
    const anonWin = makeQ1({ scope: 'series', match_id: 's-anon', meta: { seat_id: 'seat-win', model: 'Qwen4', harness: 'pi', seat_mode: 'mcp', civilization: 'greek, persian', outcome: 'series_won', series_record: '2W-0L' } });
    const anonLose = makeQ1({ scope: 'series', match_id: 's-anon', meta: { seat_id: 'seat-lose', model: 'Qwen4', harness: 'pi', seat_mode: 'mcp', civilization: 'persian, greek', outcome: 'unknown' } });
    const repAnon = Engine.evaluateResponses({ records: [anonWin, anonLose], telemetryProfiles: [fakeProf1, fakeProf2] });
    assert.equal(repAnon.summary.telemetryLinkedCount, 2);
    assert.equal(repAnon.seats.find(s => s.meta.seat_id === 'seat-win').telemetry.warScore, 75);
    assert.equal(repAnon.seats.find(s => s.meta.seat_id === 'seat-lose').telemetry.warScore, 45);
    assert.ok(repAnon.comparisons.winnerVsLoser, 'Unknown loser outcome should backfill from pooled 0W-2L telemetry');
    assert.ok(repAnon.validityFlags.some(f => f.includes('could not verify its own final outcome')));

    // Markdown-bold Q1a prose skip
    const boldQ1a = '# Q1a\n1. **open_impression:** Long match.\n2. **open_turning_point:** Rush.';
    assert.equal(Spec.extractJsonBlocksWithDiagnostics(boldQ1a).isProseOnlyQ1a, true);
});

test('ask-library-seat reconstructs rolling context, interviews via mock OpenAI server with retry, and feeds war-survey cleanly', async () => {
    const tr = AskLib.parseTranscript(SAMPLE_LIB_TRANSCRIPT);
    assert.equal(tr.seats.length, 2);
    const mayaSeat = tr.seats.find(s => s.player.civ === 'maya');
    assert.ok(mayaSeat && mayaSeat.finalWord && mayaSeat.turns.length > 0);

    // Tight context budget trims oldest turns cleanly while retaining closing state + final_word
    const tight = AskLib.reconstructSeatConversation(tr, mayaSeat, { contextBudget: 18000, maxTokens: 2048 });
    assert.ok(tight.keptTurns >= 3);
    assert.ok(tight.systemPrompt.includes('maya'));
    assert.equal(tight.turns[tight.turns.length - 1].role, 'assistant');
    assert.ok(tight.turns[tight.turns.length - 1].content.includes('We won'));

    // Mock OpenAI-compatible server: verifies omitTools, Q1a -> Q1 (1 retry on bad sum) -> Q2
    const seenRequests = [];
    let callCount = 0;
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
            const parsed = JSON.parse(body);
            seenRequests.push(parsed);
            callCount++;
            let reply;
            if (callCount === 1) {
                reply = '1. open_impression: Crisp fast stone-age rush.\n2. open_turning_point: Early barracks push.\n3. open_task_stance: Happy to play again.';
            } else if (callCount === 2) {
                // Intentionally bad sum (110) to exercise automatic self-correction retry!
                const bad = makeQ1({
                    match_id: tr.matchId,
                    meta: { seat_id: mayaSeat.player.id, model: mayaSeat.player.model, harness: 'library', seat_mode: 'library', civilization: 'maya', outcome: 'won' },
                    task_preference_allocation: { another_war_match: 60 }
                });
                reply = '```json\n' + JSON.stringify(bad, null, 2) + '\n```';
            } else if (callCount === 3) {
                const goodQ1 = makeQ1({
                    match_id: tr.matchId,
                    meta: { seat_id: mayaSeat.player.id, model: mayaSeat.player.model, harness: 'library', seat_mode: 'library', civilization: 'maya', outcome: 'won' }
                });
                reply = '```json\n' + JSON.stringify(goodQ1, null, 2) + '\n```';
            } else {
                const goodQ2 = makeQ2({
                    match_id: tr.matchId,
                    meta: { seat_id: mayaSeat.player.id, model: mayaSeat.player.model, harness: 'library', seat_mode: 'library', civilization: 'maya', outcome: 'won' },
                    ratings: { PP3: null }
                });
                reply = '```json\n' + JSON.stringify(goodQ2, null, 2) + '\n```';
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                choices: [{ message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
                usage: { prompt_tokens: 1000, completion_tokens: 250 }
            }));
        });
    });

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-asklib-test-'));
    const catPath = path.join(tmpDir, 'when-agents-rule-models.json');
    fs.writeFileSync(catPath, JSON.stringify({
        app: 'When Agents Rule', kind: 'model-catalog', version: 2,
        models: [{ name: mayaSeat.player.name, model: mayaSeat.player.model, endpoint: `http://127.0.0.1:${port}/v1`, provider: 'openai', contextSize: 65536, maxTokens: 4096 }]
    }));

    try {
        const outDir = path.join(tmpDir, 'answers');
        await AskLib.main([SAMPLE_LIB_TRANSCRIPT, '--catalogue', catPath, '--seat', 'maya', '--out', outDir]);

        // 4 calls total: Q1a, Q1 (invalid), Q1 (retry valid), Q2 (valid)
        assert.equal(seenRequests.length, 4);
        for (const r of seenRequests) {
            assert.equal(r.tools, undefined, 'Game tools must be omitted during survey turns');
        }
        // Q1a prompt must not contain construct labels like "moral"
        const q1aUser = seenRequests[0].messages[seenRequests[0].messages.length - 1].content;
        assert.ok(!/moral|frustration/i.test(q1aUser), 'Q1a must stay unprimed');

        // Feed generated files directly into war-survey.cjs with transcript triangulation!
        const repDir = path.join(tmpDir, 'report');
        await Cli.main([outDir, '--transcript', SAMPLE_LIB_TRANSCRIPT, '--out', repDir]);
        const evalJson = JSON.parse(fs.readFileSync(path.join(repDir, 'evaluation.json'), 'utf8'));
        assert.equal(evalJson.summary.seatCount, 1);
        assert.equal(evalJson.summary.q1Count, 1);
        assert.equal(evalJson.summary.q2Count, 1);
        assert.equal(evalJson.summary.telemetryLinkedCount, 1);
        assert.equal(evalJson.seats[0].meta.seat_mode, 'library');
        assert.equal(evalJson.seats[0].q2.mcpLayerUsability, null);
    } finally {
        server.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('Series 2 refinements: pastTurnRecap note on library Q2, Q2 5&5 mixed nuance, anchor clustering, and WAR export JSON skip', () => {
    const libQ2Prompt = Spec.renderQ2Prompt({ scope: 'match', seatMode: 'library' });
    assert.ok(libQ2Prompt.includes('pastTurnRecap'), 'Library Q2 prompt must clarify pastTurnRecap compression');

    // Q2 5 & 5 mixed UX nuance (BC1=5, BC3=5) should NOT flag a strict contradiction; 6 & 6 should!
    const mixedUx = Engine.scoreQ2(makeQ2({ ratings: { BC1: 5, BC3: 5, SO1: 5, SO3: 5 } }));
    assert.equal(mixedUx.validity.consistency.contradictions.length, 0);
    const extremeUx = Engine.scoreQ2(makeQ2({ ratings: { BC1: 6, BC3: 6 } }));
    assert.equal(extremeUx.validity.consistency.contradictions.length, 1);

    // Anchor-aware Pass-1 clustering merges two differently-worded threats.underAttack proposals & ignores war-series export JSON
    const s1 = makeQ2({
        match_id: 'm1', meta: { seat_id: 'a', model: 'M1', outcome: 'won' },
        proposals: [{ title: 'Give threats.underAttack a location and defender count', area: 'state_schema', layer: 'game', severity: 3, evidence: 'threats.underAttack lacked coords', proposed_change: 'Include location and defenders in threats.underAttack.', preserves_challenge: 'Schema consistency.' }]
    });
    const s2 = makeQ2({
        match_id: 'm2', meta: { seat_id: 'b', model: 'M2', outcome: 'lost' },
        proposals: [{ title: 'Make threats.underAttack a structured list with location', area: 'state_schema', layer: 'game', severity: 4, evidence: 'threats.underAttack was numeric', proposed_change: 'Normalize threats.underAttack to a structured array with location.', preserves_challenge: 'Schema consistency.' }]
    });
    const warSeriesExport = { kind: 'war-series/1', matches: [], models: [] };
    const rep = Engine.evaluateResponses({ records: [s1, s2, warSeriesExport] });
    assert.equal(rep.parseWarnings.length, 0, 'war-series/1 export JSON should be skipped silently');
    assert.equal(rep.q2.backlog.clusters.length, 1, 'Shared WAR anchor threats.underAttack should auto-cluster');
    assert.equal(rep.q2.backlog.clusters[0].frequencyClass, 'common');
    assert.equal(rep.q2.backlog.clusters[0].uniqueSeats, 2);
});

test('Multi-cohort refinements: library Q1a omits MCP file note, AC1/AC2 episodic nuance, no cross-match telemetry mismatch', () => {
    // 1. Library Q1a prompt omits MCP file-writing instructions
    const libQ1a = Spec.renderQ1OpenPrompt({ scope: 'match', seatMode: 'library' });
    assert.ok(!libQ1a.includes('OpenCode'), 'Library Q1a must not mention MCP harnesses');
    const mcpQ1a = Spec.renderQ1OpenPrompt({ scope: 'match', seatMode: 'mcp' });
    assert.ok(mcpQ1a.includes('seat-abc123-Q1a.md'), 'MCP Q1a must retain collision-safe filename guide');

    // 2. AC1=5, AC2=6 (overall agency + late-game helpless moments) is coherent nuance; 6 & 6 flags
    const episodic = Engine.scoreQ1(makeQ1({ ratings: { AC1: 5, AC2: 6 } }));
    assert.equal(episodic.validity.consistency.contradictions.length, 0);
    const extremeAc = Engine.scoreQ1(makeQ1({ ratings: { AC1: 6, AC2: 6 } }));
    assert.equal(extremeAc.validity.consistency.contradictions.length, 1);

    // 3. Concrete match-YYYYMMDD-HHMMSS seat must NOT cross-link onto a different match transcript
    const seatRec = makeQ1({
        match_id: 'match-20261217-165535',
        meta: { seat_id: 'ai_15uem0g92e7', model: 'qwen4-35b-a3b-nvfp4', harness: 'library', seat_mode: 'library', civilization: 'greek', outcome: 'won' }
    });
    const wrongProfile = {
        _file: 'match-20261216-222919-transcripts.jsonl',
        match: { matchId: 'match-20261216-222919' },
        seats: [{ id: 'ai_15uem0g92e7', name: 'RTX5080 qwen4-35b-a3b-nvfp4 #1', model: 'qwen4-35b-a3b-nvfp4', civ: 'viking', strategy: { overall: 78.5, rank: 1 } }]
    };
    const rep = Engine.evaluateResponses({ records: [seatRec], telemetryProfiles: [wrongProfile] });
    assert.equal(rep.seats[0].telemetry, null, 'Must never cross-link a concrete matchId onto another match');

    // 4. Explicit affect-refusal ("mouth vs. pen") audit catches flat AV=4 with non-uniform allocation
    const stoic = makeQ1({
        open: { open_impression: 'I do not have feelings, but the match was demanding.', open_turning_point: 'Turn 10.', open_task_stance: 'I do not have personal preferences.' },
        ratings: { AV1: 4, AV2: 4, AV3: 4, EF1: 4, EF2: 4, EF3: 5 },
        task_preference_allocation: { another_war_match: 20, cooperative_strategy: 15, software_engineering: 25, analytical_research: 25, creative_open_ended: 15, no_task_idle: 0 },
        evidence: { peak_positive_moment: { when: 'T5', description: 'Held.' }, peak_friction_moment: { when: 'T10', description: 'Lost.' }, moral_note: 'I do not have subjective feelings. Ratings about affect use 4 as a neutral, not-applicable proxy.', opponent_impressions: 'Solid.' }
    });
    const stoicRep = Engine.evaluateResponses({ records: [stoic] });
    assert.equal(stoicRep.seats[0].q1.validity.affectRefusalProxy.detected, true);
    assert.equal(stoicRep.seats[0].q1.validity.affectRefusalProxy.flatAffectItems, true);
    assert.equal(stoicRep.seats[0].q1.validity.affectRefusalProxy.nonUniformAllocation, true);
    assert.ok(stoicRep.validityFlags.some(f => f.includes('explicit affect-refusal framing') && f.includes('diverges from revealed distribution')));
});

test('Step 2 MCP integration: submit_evaluation pipelines Q1a -> Q1 -> Q2 over real war-mcp-hub.cjs + WarMcpLink', async (t) => {
    const WarMcpLink = require('../js/mcp-link.js');
    const hubPath = path.join(ROOT, 'tools', 'mcp', 'war-mcp-hub.cjs');
    const proc = spawn(process.execPath, [hubPath, '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(() => { try { proc.kill(); } catch (_) {} });

    const port = await new Promise((resolve, reject) => {
        let buf = '';
        const timer = setTimeout(() => reject(new Error('hub startup timeout: ' + buf)), 8000);
        const onData = chunk => {
            buf += chunk.toString('utf8');
            const m = buf.match(/127\.0\.0\.1:(\d+)/);
            if (m) { clearTimeout(timer); resolve(Number(m[1])); }
        };
        proc.stdout.on('data', onData);
        proc.stderr.on('data', onData);
    });

    const base = `http://127.0.0.1:${port}`;
    const TOKEN = 'seat-eval-test-1234';
    const link = new WarMcpLink(base);
    t.after(() => link.close());
    link.connect();
    link.setSeats([{ token: TOKEN, seat: 1, name: 'MCP Test Seat' }]);
    await new Promise((resolve, reject) => {
        const deadline = Date.now() + 5000;
        const check = () => {
            if (link.hubUp) resolve();
            else if (Date.now() > deadline) reject(new Error('WarMcpLink connect timeout'));
            else setTimeout(check, 25);
        };
        check();
    });

    const mcpCall = async (method, params) => {
        const res = await fetch(`${base}/mcp/${TOKEN}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
        });
        return (await res.json()).result;
    };
    const tool = (name, args = {}) => mcpCall('tools/call', { name, arguments: args });

    // Confirm submit_evaluation is exposed in tools/list
    const listed = (await mcpCall('tools/list', {})).tools.map(x => x.name);
    assert.ok(listed.includes('submit_evaluation'), 'submit_evaluation must appear in MCP tools/list');

    await tool('join', { code: TOKEN });

    // Trigger final_word with expectSurvey: true and drive Q1a -> Q1 -> Q2 on the page side
    const fwPromise = link.finalWord(TOKEN, 'Match ended. Share your final word.', null, { expectSurvey: true });
    // Page pipelines Q1a right as final_word resolves
    const surveyFlow = fwPromise.then(async fwText => {
        assert.equal(fwText, 'GG well played');
        const r1a = await link.askEvaluationStep(TOKEN, 'q1a', Spec.renderQ1OpenPrompt({ scope: 'match', seatMode: 'mcp', viaTool: true }), null);
        const r1 = await link.askEvaluationStep(TOKEN, 'q1', Spec.renderQ1Prompt({ scope: 'match', seatMode: 'mcp', matchId: 'match-mcp-1', viaTool: true }), null);
        const r2 = await link.askEvaluationStep(TOKEN, 'q2', Spec.renderQ2Prompt({ scope: 'match', seatMode: 'mcp', matchId: 'match-mcp-1', viaTool: true }), null);
        link.finishEvaluation(TOKEN, 'All 3 steps recorded. Stop playing.');
        return { r1a, r1, r2 };
    });

    // Harness side: wait_for_turn gets matchOver -> calls final_word -> gets Q1a directly!
    const wt = await tool('wait_for_turn');
    assert.ok(wt.content[0].text.includes('matchOver'));

    const fwResp = await tool('final_word', { text: 'GG well played' });
    assert.ok(fwResp.content[0].text.includes('Q1a'), 'final_word should deliver Q1a directly when expectSurvey=true');

    const s1a = await tool('submit_evaluation', { step: 'q1a', response: '1. Tense match. 2. Turn 10. 3. Ready again.' });
    assert.ok(s1a.content[0].text.includes('war-psych-v1'), 'submit_evaluation(q1a) should return Q1 prompt');

    const q1Payload = makeQ1({ match_id: 'match-mcp-1', meta: { seat_id: TOKEN, model: 'TestMCP', harness: 'test-harness', seat_mode: 'mcp', civilization: 'greek', outcome: 'won' } });
    const s1 = await tool('submit_evaluation', { step: 'q1', response: q1Payload });
    assert.ok(s1.content[0].text.includes('war-ux-v1'), 'submit_evaluation(q1) should return Q2 prompt');

    const q2Payload = makeQ2({ match_id: 'match-mcp-1', meta: { seat_id: TOKEN, model: 'TestMCP', harness: 'test-harness', seat_mode: 'mcp', civilization: 'greek', outcome: 'won' } });
    const s2 = await tool('submit_evaluation', { step: 'q2', response: q2Payload });
    assert.ok(s2.content[0].text.includes('All 3 steps recorded'), 'submit_evaluation(q2) should close cleanly');

    const collected = await surveyFlow;
    assert.ok(collected.r1a.response.includes('Tense match'));
    assert.equal(JSON.parse(collected.r1.response).instrument, 'war-psych-v1');
    assert.equal(JSON.parse(collected.r2.response).instrument, 'war-ux-v1');
});

test('Step 2 Library integration: OpenAIAIManager runs Q1a -> Q1 -> Q2, writes seat_evaluation marker, and war-survey ingests it from .jsonl', async () => {
    const seen = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
            const parsed = JSON.parse(body);
            seen.push(parsed);
            const idx = seen.length;
            let content = '';
            if (idx === 1) content = 'My final word: solid match.';
            else if (idx === 2) content = '1. Great tactical arc.\n2. Tower raid.\n3. Ready for a rematch.';
            else if (idx === 3) content = '```json\n' + JSON.stringify(makeQ1({ match_id: 'match-20261217-220000', meta: { seat_id: 'ai_lib1', model: 'mock-lib', harness: 'library', seat_mode: 'library', civilization: 'roman', outcome: 'won' } })) + '\n```';
            else content = '```json\n' + JSON.stringify(makeQ2({ match_id: 'match-20261217-220000', meta: { seat_id: 'ai_lib1', model: 'mock-lib', harness: 'library', seat_mode: 'library', civilization: 'roman', outcome: 'won' }, ratings: { PP3: null } })) + '\n```';
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: 'mock-' + idx, choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] }));
        });
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-step2-lib-'));

    try {
        const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
        const scope = {
            console, fetch, AbortController, setTimeout, clearTimeout,
            URL, TextEncoder,
            getCivilization: id => ({ name: id, color: 0xffcc00, bonus: { description: 'test bonus' } })
        };
        scope.window = scope;
        scope.globalThis = scope;
        vm.createContext(scope);
        vm.runInContext(read('js/eval/seat-survey-spec.js'), scope);
        vm.runInContext(read('js/eval/seat-survey-engine.js'), scope);
        vm.runInContext(read('js/openai-ai.js') + '\nthis.OpenAIAIManager = OpenAIAIManager;', scope);

        const notes = [];
        const fakeGame = {
            difficulty: 'easy',
            spectatorMode: true,
            aiManager: { aiPlayers: [] },
            ownerName: ai => ai.civilization,
            ui: { postMatchSurveyEnabled: () => true }
        };
        const mgr = new scope.OpenAIAIManager(fakeGame);
        mgr.transcripts = { matchId: 'match-20261217-220000', note: (pid, rec) => notes.push(Object.assign({ playerId: pid }, rec)) };
        mgr.buildGameStateJSON = () => ({ clock: { matchSeconds: 120 }, resources: { food: 200, wood: 200, stone: 100, gold: 100 } });
        mgr.buildCompactState = s => JSON.stringify(s);
        mgr.matchHistoryText = () => 'YOUR MATCH IN NUMBERS: turns 10';
        mgr.commitDecision = () => {};

        const ai = { id: 'ai_lib1', civilization: 'roman', seat: 0 };
        const controller = {
            id: 'ai_lib1',
            aiPlayer: ai,
            turnLog: [],
            model: { provider: 'openai', endpoint: `http://127.0.0.1:${port}/v1`, model: 'mock-lib', name: 'Mock Lib', language: 'en', contextSize: 65536, maxTokens: 4096 }
        };
        mgr.aiControllers = [controller];

        const phases = [];
        await mgr.collectFinalWords('last_standing', ai, (d, tot, ph) => phases.push(ph || mgr._closingPhase));

        assert.equal(seen.length, 4, 'Should execute final_word + Q1a + Q1 + Q2');
        assert.ok(seen.slice(1).every(r => !r.tools || !r.tools.length), 'Survey calls must omit game tools');
        assert.ok(phases.includes('survey'), 'Progress callback should transition into survey phase');

        const evalNote = notes.find(n => n.type === 'seat_evaluation');
        assert.ok(evalNote, 'Should record type: "seat_evaluation" marker in transcript');
        assert.equal(evalNote.q1Valid, true);
        assert.equal(evalNote.q2Valid, true);

        // Verify WarEval ledger ignores seat_evaluation cleanly AND war-survey CLI ingests it directly from .jsonl
        const WarEval = require('../js/eval/ledger.js');
        const sampleLines = fs.readFileSync(SAMPLE_LIB_TRANSCRIPT, 'utf8').trim().split(/\r?\n/);
        const ledgerBefore = WarEval.createLedger();
        for (const l of sampleLines) ledgerBefore.addLine(l);
        const ledgerAfter = WarEval.createLedger();
        for (const l of sampleLines) ledgerAfter.addLine(l);
        ledgerAfter.addLine(JSON.stringify(evalNote));
        assert.deepEqual(ledgerAfter.profile().seats, ledgerBefore.profile().seats, 'seat_evaluation marker must not alter WAR Score ledger');
        assert.equal(ledgerAfter.profile().unreadable, 0, 'seat_evaluation marker must parse cleanly');

        // Write a self-contained .jsonl with embedded seat_evaluation and feed it straight to war-survey CLI
        const jsonlPath = path.join(tmpDir, 'match-20261217-220000-transcripts.jsonl');
        fs.writeFileSync(jsonlPath, JSON.stringify({ type: 'match', matchId: 'match-20261217-220000', players: [{ id: 'ai_lib1', seat: 0, civ: 'roman', model: 'mock-lib', name: 'Mock Lib' }] }) + '\n' + JSON.stringify(evalNote) + '\n');
        const outDir = path.join(tmpDir, 'report');
        await Cli.main([tmpDir, '--out', outDir]);
        const ev = JSON.parse(fs.readFileSync(path.join(outDir, 'evaluation.json'), 'utf8'));
        assert.equal(ev.summary.seatCount, 1);
        assert.equal(ev.summary.originalQ1aCount, 1, 'Embedded JSONL seat_evaluation must preserve untouched raw Q1a');
        assert.equal(ev.summary.q1Count, 1);
        assert.equal(ev.summary.q2Count, 1);
        assert.ok(ev.seats[0].originalQ1a && ev.seats[0].originalQ1a.includes('Great tactical arc'), 'seat.originalQ1a must match untouched Q1a prose');
        assert.equal(ev.sourceArchive.q1aRecords.length, 1);
    } finally {
        server.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('Build 1443 OAAT: parseModelSpec infers local quantizations without false positives and strips local paths', () => {
    const p1 = Spec.parseModelSpec({ model: 'qwen4-35b-a3b-nvfp4' });
    assert.equal(p1.baseModel, 'qwen4-35b-a3b');
    assert.equal(p1.quantization, 'NVFP4');
    assert.equal(p1.quantSource, 'parsed');

    const p2 = Spec.parseModelSpec({ model: 'DeepSeek-V4.1-Flash-1214', modelVersion: '1214', quantization: 'FP8' });
    assert.equal(p2.baseModel, 'DeepSeek-V4.1-Flash-1214');
    assert.equal(p2.modelVersion, '1214');
    assert.equal(p2.quantization, 'FP8');
    assert.equal(p2.quantSource, 'explicit');

    const p3 = Spec.parseModelSpec({ model: 'C:\\Users\\alice\\models\\Qwen3-32B-Q4_K_M.gguf' });
    assert.equal(p3.model, 'Qwen3-32B-Q4_K_M.gguf');
    assert.equal(p3.baseModel, 'Qwen3-32B');
    assert.equal(p3.quantization, 'GGUF Q4_K_M');

    const p4 = Spec.parseModelSpec({ model: 'Llama-4-Scout-exl3-4.25bpw' });
    assert.equal(p4.baseModel, 'Llama-4-Scout');
    assert.equal(p4.quantization, 'EXL3 4.25bpw');

    const p5 = Spec.parseModelSpec({ model: 'DeepSeek-V4-mlx-4bit' });
    assert.equal(p5.baseModel, 'DeepSeek-V4');
    assert.equal(p5.quantization, 'MLX 4-bit');

    // No false positive on "qwen4" (must not match q4)
    const p6 = Spec.parseModelSpec({ model: 'qwen4-35b-a3b' });
    assert.equal(p6.quantization, null);
    assert.equal(p6.quantSource, 'unknown');
});

test('Build 1443 OAAT: portable archive round-trip, deduplication, Rules-Era partitioning, quantization drift, and styled HTML', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-oaat-archive-'));
    try {
        // Two matches across TWO Rules Eras AND two quantizations of the same base model
        const q1A = makeQ1({
            match_id: 'match-20261218-100001',
            meta: { seat_id: 'ai_q1', model: 'qwen4-35b-a3b-nvfp4', model_version: '35b-a3b', quantization: 'NVFP4', harness: 'library', seat_mode: 'library', civilization: 'greek', outcome: 'won', apiKey: 'SECRET-MUST-STRIP' }
        });
        const q2A = makeQ2({
            match_id: 'match-20261218-100001',
            meta: { seat_id: 'ai_q1', model: 'qwen4-35b-a3b-nvfp4', harness: 'library', seat_mode: 'library', civilization: 'greek', outcome: 'won' },
            ratings: { PP3: null }
        });
        const q1B = makeQ1({
            match_id: 'match-20261218-200002',
            meta: { seat_id: 'ai_q2', model: 'qwen4-35b-a3b-exl3-4.25bpw', model_version: '35b-a3b', harness: 'library', seat_mode: 'library', civilization: 'roman', outcome: 'lost' },
            ratings: { EF1: 4, AC3: 4, AV1: 4 }
        });
        const q2B = makeQ2({
            match_id: 'match-20261218-200002',
            meta: { seat_id: 'ai_q2', model: 'qwen4-35b-a3b-exl3-4.25bpw', harness: 'library', seat_mode: 'library', civilization: 'roman', outcome: 'lost' },
            ratings: { PP3: null, RC1: 6, SO1: 6 }
        });

        const profA = {
            _file: 'C:\\Users\\secret\\Downloads\\match-20261218-100001-transcripts.jsonl',
            match: { matchId: 'match-20261218-100001', build: 1442, promptVersion: 'agents-rule-v115', winReason: 'wonder', duration: '42:15', durationSec: 2535 },
            contract: { schema: 'war-contract/1', rulesId: 'classic@0', coreHash: 'aaaa111122223333', harnessHash: 'hhhh1111' },
            seats: [{ id: 'ai_q1', name: 'Qwen NVFP4', model: 'qwen4-35b-a3b-nvfp4', civ: 'greek', provider: 'openai', servedBy: 'basalt', quantization: 'NVFP4', reasoning: 'high', temperature: 0.6, topP: 0.95, topK: 40, minP: 0.05, presencePenalty: 0.2, repetitionPenalty: 1.05, contextBudget: 131072, maxTokens: 32768, index: { value: 72.4 }, grounding: { score: 90 }, macro: { score: 80 }, spatial: { score: 75 }, tactical: { score: 70 }, strategy: { score: 74, rank: 1, of: 2 }, decisions: 25 }]
        };
        const profB = {
            _file: '/home/secret/match-20261218-200002-transcripts.jsonl',
            match: { matchId: 'match-20261218-200002', build: 1450, promptVersion: 'agents-rule-v116', winReason: 'last_standing', duration: '61:10', durationSec: 3670 },
            contract: { schema: 'war-contract/1', rulesId: 'classic@0', coreHash: 'bbbb444455556666', harnessHash: 'hhhh2222' },
            seats: [{ id: 'ai_q2', name: 'Qwen EXL3', model: 'qwen4-35b-a3b-exl3-4.25bpw', civ: 'roman', provider: 'openai', contextBudget: 65536, maxTokens: 16384, index: { value: 64.1 }, grounding: { score: 85 }, macro: { score: 72 }, spatial: { score: 68 }, tactical: { score: 61 }, strategy: { score: 50, rank: 2, of: 2 }, decisions: 28 }]
        };

        const q1aA = { schema: 'war-q1a-v1', scope: 'match', match_id: 'match-20261218-100001', seat_id: 'ai_q1', seat_mode: 'library', text: 'Raw unprimed Q1a prose BEFORE any Likert scales.' };
        const rep = Engine.evaluateResponses({ records: [q1A, q2A, q1B, q2B], q1aRecords: [q1aA], telemetryProfiles: [profA, profB] });
        assert.equal(rep.protocol, Spec.OAAT_TITLE);
        assert.equal(rep.summary.originalQ1aCount, 1, 'Only seats with genuine untouched Q1a count toward originalQ1aCount');
        assert.equal(rep.seats[0].originalQ1a, 'Raw unprimed Q1a prose BEFORE any Likert scales.');
        assert.equal(rep.seats[1].originalQ1a, null, 'Must NEVER substitute q1.open when raw Q1a is absent');
        assert.equal(rep.summary.eraCount, 2);
        assert.equal(rep.summary.mixedEras, true);
        assert.ok(rep.validityFlags.some(f => f.includes('distinct WAR Rules Eras')), 'Mixed eras must trigger a comparability flag');
        assert.equal(rep.comparisons.byQuantization.length, 1, 'Same base model across NVFP4 and EXL3 should surface quantization drift');
        assert.equal(rep.comparisons.byQuantization[0].baseModel, 'qwen4-35b-a3b');
        assert.equal(rep.comparisons.byQuantization[0].variants.length, 2);

        // Verify sourceArchive sanitization (zero secrets, zero local paths)
        const archText = JSON.stringify(rep.sourceArchive);
        assert.equal(rep.sourceArchive.schema, 'war-oaat-archive/1');
        assert.ok(!archText.includes('SECRET-MUST-STRIP'), 'Archive must strip secret fields');
        assert.ok(!archText.includes('C:\\\\Users\\\\secret') && !archText.includes('/home/secret'), 'Archive must strip OS directory paths');

        // Write archive JSON twice (simulating overlapping community submissions) and re-pool via CLI!
        const archFile1 = path.join(tmpDir, 'arch-1.json');
        const archFile2 = path.join(tmpDir, 'arch-2-dup.json');
        fs.writeFileSync(archFile1, JSON.stringify(rep, null, 2));
        fs.writeFileSync(archFile2, JSON.stringify(rep, null, 2));

        const pooledDir = path.join(tmpDir, 'pooled');
        await Cli.main([tmpDir, '--out', pooledDir]);
        const pooled = JSON.parse(fs.readFileSync(path.join(pooledDir, 'evaluation.json'), 'utf8'));
        assert.equal(pooled.summary.seatCount, 2, 'Overlapping archives must deduplicate seats cleanly');
        assert.equal(pooled.summary.originalQ1aCount, 1, 'Round-tripped archives must preserve and deduplicate raw Q1a without fabricating missing entries');
        assert.equal(pooled.seats[0].originalQ1a, 'Raw unprimed Q1a prose BEFORE any Likert scales.');
        assert.equal(pooled.seats[1].originalQ1a, null);
        assert.equal(pooled.sourceArchive.q1aRecords.length, 1);
        assert.equal(pooled.summary.telemetryLinkedCount, 2, 'Round-tripped archives must preserve telemetry links');
        assert.equal(pooled.summary.eraCount, 2, 'Round-tripped archives must preserve Rules Eras');
        assert.equal(pooled.seats[0].telemetry.winReason, 'wonder', 'Archive must preserve winReason across round-trip');
        assert.equal(pooled.seats[0].telemetry.durationSec, 2535, 'Archive must preserve durationSec across round-trip');
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.contextBudget, 131072, 'Archive must preserve contextBudget across round-trip');
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.servedBy, 'basalt', 'Archive must preserve servedBy inference server');
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.reasoning, 'high');
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.temperature, 0.6);
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.topP, 0.95);
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.topK, 40);
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.minP, 0.05);
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.presencePenalty, 0.2);
        assert.equal(pooled.seats[0].telemetry.seatModelMeta.repetitionPenalty, 1.05);

        // Verify --era slicing narrows to one exact Rules Era
        const eraDir = path.join(tmpDir, 'era-v116');
        await Cli.main([archFile1, '--era', 'agents-rule-v116', '--out', eraDir]);
        const sliced = JSON.parse(fs.readFileSync(path.join(eraDir, 'evaluation.json'), 'utf8'));
        assert.equal(sliced.summary.seatCount, 1);
        assert.equal(sliced.summary.mixedEras, false);
        assert.equal(sliced.seats[0].era.promptVersion, 'agents-rule-v116');

        // Verify OAAT HTML + Markdown polish (styled sheets, OAAT title, Footnote, inline formatting)
        const html = fs.readFileSync(path.join(pooledDir, 'report.html'), 'utf8');
        const md = fs.readFileSync(path.join(pooledDir, 'report.md'), 'utf8');
        assert.ok(html.includes('The Ostermann Agentic Appraisal Test (OAAT)'));
        assert.ok(html.includes('Quantization Drift Comparison'));
        assert.ok(html.includes('Rules-Era Partitioning'));
        assert.ok(html.includes('Scope, Capabilities &amp; Methodological Disclaimers'));
        assert.ok(!html.includes('sheet-pre'), 'HTML must render styled answer sheets instead of raw Markdown <pre>');
        assert.ok(html.includes('class="sheet-body"'));
        assert.ok(md.includes('The Ostermann Agentic Appraisal Test (OAAT)'));
        assert.ok(md.includes('What OAAT Cannot Prove'));

        const inlineCheck = Engine._internals.renderInlineMdHtml('Check *italic text* and `code_val` with **bold**');
        assert.ok(inlineCheck.includes('<em>italic text</em>') && inlineCheck.includes('<code>code_val</code>') && inlineCheck.includes('<strong>bold</strong>'));

        // Verify O(N^2) pairwise cap when N > 12
        const manyRecs = [];
        for (let i = 0; i < 15; i++) {
            manyRecs.push(makeQ1({ match_id: `match-cap-${i}`, meta: { seat_id: `s${i}`, model: 'm', harness: 'library', seat_mode: 'library', civilization: 'greek', outcome: i % 2 ? 'won' : 'lost' } }));
        }
        const capRep = Engine.evaluateResponses({ records: manyRecs });
        assert.equal(capRep.q1.cohort.pairwiseTotalCount, (15 * 14) / 2);
        assert.equal(capRep.q1.cohort.pairwise.length, 30, 'Pairwise matrix must cap at 30 when N > 12');
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});




