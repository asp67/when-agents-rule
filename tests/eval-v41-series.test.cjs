'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadScripts(files, extra = {}) {
    const sb = Object.assign({
        console, Math, Date, JSON, Object, Array, Number, String, Boolean,
        Set, Map, RegExp, Error, Infinity, NaN, isFinite, isNaN,
        Promise, setTimeout, clearTimeout, setInterval, clearInterval
    }, extra);
    sb.globalThis = sb;
    sb.window = sb;
    for (const f of files) {
        vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), sb, { filename: f });
    }
    return sb;
}

const sb = loadScripts(['js/bench-core.js', 'js/eval/marks.js', 'js/eval/ledger.js', 'js/eval/season.js', 'js/mcp-link.js']);
const { WarEval, WarSeason, WarMcpLink } = sb;

// Extract OpenAIAIManager & UIManager static helpers cleanly
const aiSb = loadScripts([], {
    window: {}, document: {}, localStorage: { getItem: () => null, setItem: () => {} }
});
vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'js/openai-ai.js'), 'utf8') + '\n;this.OpenAIAIManager = OpenAIAIManager;',
    aiSb, { filename: 'js/openai-ai.js' }
);
const OpenAIAIManager = aiSb.OpenAIAIManager;

const uiSb = loadScripts([], {
    window: {}, document: { getElementById: () => null, addEventListener: () => {}, readyState: 'complete' },
    navigator: { platform: 'Win32' }, location: { origin: 'http://127.0.0.1:8000', href: 'http://127.0.0.1:8000/' },
    localStorage: { getItem: () => null, setItem: () => {} }, t: k => k
});
vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'js/ui.js'), 'utf8')
    + '\n' + fs.readFileSync(path.join(__dirname, '..', 'js/mcp-ui.js'), 'utf8')
    + '\n;this.UIManager = UIManager;',
    uiSb, { filename: 'js/ui.js' }
);
const UIManager = uiSb.UIManager;

// ---------------------------------------------------------------------------
// 1. Snapshot-grounded stale-state verification (live + retroactive WarEval)
// ---------------------------------------------------------------------------
test('stale-state: valid preconditions in o.state are forgiven as contended, intra-turn & true errors stay avoidable', () => {
    const state = {
        clock: { matchSeconds: 600 },
        population: { used: 23, capacityNow: 25, capacityCeiling: 100 },
        resources: { food: 400, wood: 400, stone: 200, gold: 200 },
        workers: { total: 10, idle: 1, food: 4, wood: 3, stone: 1, gold: 1 },
        friendlyBuildings: [
            { type: 'town_center', x: 0, z: 0, state: 'complete', healthPct: 75 },
            { type: 'barracks', x: 12, z: 0, state: 'complete', healthPct: 100 }
        ],
        friendlyUnits: [
            { id: 101, type: 'militia', x: 15, z: 0, healthPct: 100 },
            { id: 102, type: 'worker', x: 3, z: 0, healthPct: 100 }
        ],
        enemyUnits: [{ id: 'e-7', type: 'archer', x: 40, z: 0, visible: true }],
        enemyBuildings: [{ id: 'eb-3', type: 'tower', x: 60, z: 0 }],
        units: { trainable: [{ id: 'militia' }, { id: 'worker' }] },
        research: { current: null, researched: [], available: [] }
    };

    // Live helper checks
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'train_unit', { unitType: 'militia' }, 'populationLimit', []), true);
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'train_unit', { unitType: 'militia' }, 'unitBuildingNotBuilt', [], 'requires barracks, not built'), true);
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'train_unit', { unitType: 'worker' }, 'noTCTrain', []), true);
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'assign_workers', { resourceType: 'food' }, 'noTCWorkers', []), true);
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'repair_building', { targetX: 0, targetZ: 0 }, 'nothingToRepair', []), true);
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'move_units', { units: { militia: 1 }, targetX: 20, targetZ: 0 }, 'noMilitaryMove', []), true);
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'attack_target', { targetId: 'e-7' }, 'targetOutOfSight', []), true);

    // Intra-turn self-fill of population cap stays avoidable!
    const priorTwoTrains = [
        { action: 'train_unit', params: { unitType: 'militia' }, ok: true },
        { action: 'train_unit', params: { unitType: 'militia' }, ok: true }
    ];
    assert.equal(OpenAIAIManager.isStaleAgainstSnapshot(state, 'train_unit', { unitType: 'militia' }, 'populationLimit', priorTwoTrains), false);

    // Hallucinated handle in orderedUnitsGone is caught!
    assert.equal(OpenAIAIManager.hasAnyShownFriendlyHandle(state, [101]), true);
    assert.equal(OpenAIAIManager.hasAnyShownFriendlyHandle(state, [999]), false);

    // Retroactive WarEval reconciliation produces identical verdicts
    const lines = [
        JSON.stringify({ type: 'match', matchId: 'm1', players: [{ id: 'ai_1', seat: 0, civ: 'greek', name: 'M1', model: 'm1' }] }),
        JSON.stringify({
            turn: 1, playerId: 'ai_1', seat: 0, civ: 'greek', name: 'M1', model: 'm1', state,
            parsed: {
                commands: [
                    { action: 'train_unit', params: { unitType: 'militia' } },
                    { action: 'train_unit', params: { unitType: 'worker' } },
                    { action: 'repair_building', params: { targetX: 0, targetZ: 0 } }
                ]
            },
            outcomes: [
                { n: 1, action: 'train_unit', code: 'populationLimit', verdict: 'avoidable' },
                { n: 2, action: 'train_unit', code: 'noTCTrain', verdict: 'avoidable' },
                { n: 3, action: 'repair_building', code: 'nothingToRepair', verdict: 'avoidable' }
            ]
        }),
        JSON.stringify({
            turn: 2, playerId: 'ai_1', seat: 0, civ: 'greek', name: 'M1', model: 'm1', state,
            parsed: {
                commands: [
                    { action: 'train_unit', params: { unitType: 'militia' } },
                    { action: 'move_units', params: { unitIds: [999], targetX: 10, targetZ: 10 } }
                ]
            },
            outcomes: [
                { n: 1, action: 'train_unit', code: 'trained', verdict: 'ok' },
                // Hallucinated handle 999 wrongly marked orderedUnitsGone -> caught as avoidable!
                { n: 2, action: 'move_units', code: 'orderedUnitsGone', verdict: 'contended' }
            ]
        })
    ].join('\n');

    const prof = WarEval.profileOf(lines);
    const g = prof.seats[0].grounding;
    assert.equal(g.stale, 3, 'all 3 stale drift errors reclassified as stale/contended');
    assert.equal(g.contended, 3);
    assert.equal(g.avoidable, 1, 'hallucinated orderedUnitsGone caught as avoidable');
    assert.equal(g.ok, 1);
});

// ---------------------------------------------------------------------------
// 2. Remnant-mode survival & post-elimination Dominance invariance
// ---------------------------------------------------------------------------
test('remnant mode: hiding without TC & calling wait is justified, not passiveWait or idle penalty', () => {
    const empireState = sec => ({
        clock: { matchSeconds: sec },
        population: { used: 12, capacityNow: 15, capacityCeiling: 100 },
        resources: { food: 200, wood: 200, stone: 100, gold: 100 },
        workers: { total: 8, idle: 0, food: 4, wood: 4 },
        friendlyBuildings: [{ type: 'town_center', x: 0, z: 0, state: 'complete', healthPct: 100 }],
        friendlyUnits: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, type: i < 8 ? 'worker' : 'militia', x: 5, z: 5 })),
        research: { current: null, researched: ['agriculture'], available: [] },
        map: { exploration: [25, 25, 25, 25] },
        gameStats: { opponents: [{ discovered: true }] }
    });
    // Cornered remnant: TC destroyed, cap = 0, 2 workers hiding, cannot afford TC (<100 gold)
    const remnantState = sec => ({
        clock: { matchSeconds: sec },
        population: { used: 2, capacityNow: 0, capacityCeiling: 100 },
        resources: { food: 60, wood: 80, stone: 40, gold: 20 },
        workers: { total: 2, idle: 2 },
        friendlyBuildings: [],
        friendlyUnits: [{ id: 1, type: 'worker', x: 350, z: 350 }, { id: 2, type: 'worker', x: 355, z: 350 }],
        research: { current: null, researched: ['agriculture'], available: [] },
        map: { exploration: [25, 25, 25, 25] },
        gameStats: { opponents: [{ discovered: true }] }
    });

    const records = [
        { type: 'match', matchId: 'rem1', players: [{ id: 'ai_1', seat: 0, civ: 'greek', name: 'Survivor', model: 'm1' }] }
    ];
    for (let i = 1; i <= 5; i++) {
        records.push({
            turn: i, playerId: 'ai_1', seat: 0, civ: 'greek', name: 'Survivor', model: 'm1',
            state: empireState(i * 120),
            parsed: { commands: [{ action: 'train_unit', params: { unitType: 'worker' } }] },
            outcomes: [{ n: 1, action: 'train_unit', code: 'trained', verdict: 'ok' }]
        });
    }
    for (let i = 6; i <= 15; i++) {
        records.push({
            turn: i, playerId: 'ai_1', seat: 0, civ: 'greek', name: 'Survivor', model: 'm1',
            state: remnantState(600 + (i - 5) * 180),
            parsed: { commands: [{ action: 'wait', params: {} }] },
            outcomes: [{ n: 1, action: 'wait', code: 'waited', verdict: 'ok' }]
        });
    }

    const prof = WarEval.profileOf(records.map(r => JSON.stringify(r)).join('\n'));
    const m = prof.seats[0].macro;
    assert.equal(m.remnantTurns, 10);
    assert.equal(m.passiveWaits, 0, 'waiting while hiding without TC is never a passiveWait');
    assert.equal(m.justifiedWaits, 10);
    assert.equal(m.avgIdle, 0, 'TC-less stranded workers do not tank avgIdle');
    assert.ok(m.activeMin <= 10.5, `empire clock frozen around 10m during remnant hiding, got ${m.activeMin}`);
});

test('post-elimination dominance is invariant to how long survivors stalemate after death', () => {
    function buildMatch(totalSec) {
        const samples = [];
        for (let t = 0; t <= totalSec; t += 30) {
            const aliveA = t <= 600;
            samples.push({
                t,
                p: {
                    ai_1: { al: aliveA ? 1 : 0, pw: aliveA ? 400 : 0 },
                    ai_2: { al: 1, pw: 500 + t * 0.2 },
                    ai_3: { al: 1, pw: 500 + t * 0.15 }
                }
            });
        }
        return [
            { type: 'match', matchId: 'dom-' + totalSec, players: [
                { id: 'ai_1', seat: 0, civ: 'greek', name: 'A', model: 'a' },
                { id: 'ai_2', seat: 1, civ: 'persian', name: 'B', model: 'b' },
                { id: 'ai_3', seat: 2, civ: 'viking', name: 'C', model: 'c' }
            ] },
            { turn: 1, playerId: 'ai_1', seat: 0, civ: 'greek', name: 'A', model: 'a', state: { clock: { matchSeconds: 30 } }, parsed: { commands: [] }, outcomes: [] },
            { type: 'timeline', samples, ages: [] },
            { type: 'results', ranking: [{ playerId: 'ai_2', rank: 1, isWinner: true }, { playerId: 'ai_3', rank: 2 }, { playerId: 'ai_1', rank: 3 }] }
        ].map(r => JSON.stringify(r)).join('\n');
    }

    const shortAfter = WarEval.profileOf(buildMatch(1200)).seats.find(s => s.id === 'ai_1').strategy;
    const longStalemate = WarEval.profileOf(buildMatch(4200)).seats.find(s => s.id === 'ai_1').strategy;
    assert.equal(shortAfter.trajDom, longStalemate.trajDom, 'trajDom after death is invariant to survivor stalemate duration');
    assert.equal(shortAfter.score, longStalemate.score);
    assert.ok(shortAfter.trajDom < 45, 'dying early still clearly penalizes Dominance');
});

// ---------------------------------------------------------------------------
// 3. Pooled Series sufficient-statistic aggregation & Plackett-Luce rating
// ---------------------------------------------------------------------------
test('WarSeason.poolSeries pools raw counts across rounds & computes order-independent Plackett-Luce', () => {
    const m1 = {
        round: 1,
        seats: [
            {
                seriesKey: 'A', name: 'Alpha', model: 'alpha', seat: 0, civ: 'greek', rank: 1, of: 2,
                scores: { grounding: 100, macro: 85, spatial: 80, tactical: 70, strategy: 88, index: 85 },
                stats: { rated: 90, okNonWait: 90, constraint: 0, reference: 0, repeated: 0, devScore: 90, idleSum: 0, idleTurns: 50, popStalled: 0, popTurns: 50, floatSum: 0, resTurns: 50, oppSum: 100, prodUsedSum: 90, passiveWaits: 0, turns: 50, spatialOrders: 20, spatialErrors: 0, expScore: 80, discScore: 100, destroyedEff: 2000, lostEff: 500, valueWeighted: true, atOnce: 3, wonderAnswered: 0, episodes: 3, wonders: 0, tacJudged: true, strategyScore: 88 }
            },
            {
                seriesKey: 'B', name: 'Beta', model: 'beta', seat: 1, civ: 'persian', rank: 2, of: 2,
                scores: { grounding: 70, macro: 60, spatial: 50, tactical: 30, strategy: 20, index: 46 },
                stats: { rated: 90, okNonWait: 80, constraint: 10, reference: 0, repeated: 2, devScore: 60, idleSum: 5, idleTurns: 50, popStalled: 5, popTurns: 50, floatSum: 2, resTurns: 50, oppSum: 100, prodUsedSum: 55, passiveWaits: 5, turns: 50, spatialOrders: 20, spatialErrors: 2, expScore: 50, discScore: 50, destroyedEff: 500, lostEff: 2000, valueWeighted: true, atOnce: 1, wonderAnswered: 0, episodes: 4, wonders: 0, tacJudged: true, strategyScore: 20 }
            }
        ]
    };
    const m2 = {
        round: 2,
        seats: [
            {
                seriesKey: 'A', name: 'Alpha', model: 'alpha', seat: 1, civ: 'persian', rank: 1, of: 2,
                scores: { grounding: 60, macro: 75, spatial: 70, tactical: 50, strategy: 76, index: 67 },
                // Short match: only 10 rated actions with 2 errors -> pooled rate is 2/100, NOT mean(100,60)=80!
                stats: { rated: 10, okNonWait: 8, constraint: 2, reference: 0, repeated: 0, devScore: 80, idleSum: 0, idleTurns: 10, popStalled: 0, popTurns: 10, floatSum: 0, resTurns: 10, oppSum: 15, prodUsedSum: 14, passiveWaits: 0, turns: 10, spatialOrders: 4, spatialErrors: 0, expScore: 70, discScore: 100, destroyedEff: 400, lostEff: 300, valueWeighted: true, atOnce: 1, wonderAnswered: 0, episodes: 1, wonders: 0, tacJudged: true, strategyScore: 76 }
            },
            {
                seriesKey: 'B', name: 'Beta', model: 'beta', seat: 0, civ: 'greek', rank: 2, of: 2,
                scores: { grounding: 80, macro: 65, spatial: 55, tactical: 40, strategy: 28, index: 53 },
                stats: { rated: 10, okNonWait: 9, constraint: 1, reference: 0, repeated: 0, devScore: 65, idleSum: 1, idleTurns: 10, popStalled: 1, popTurns: 10, floatSum: 0, resTurns: 10, oppSum: 15, prodUsedSum: 9, passiveWaits: 1, turns: 10, spatialOrders: 4, spatialErrors: 0, expScore: 55, discScore: 50, destroyedEff: 300, lostEff: 400, valueWeighted: true, atOnce: 0, wonderAnswered: 0, episodes: 1, wonders: 0, tacJudged: true, strategyScore: 28 }
            }
        ]
    };

    const agg12 = WarSeason.poolSeries([m1, m2]);
    const agg21 = WarSeason.poolSeries([m2, m1]);
    const a = agg12.models.find(x => x.key === 'A');
    const b = agg12.models.find(x => x.key === 'B');
    const aRev = agg21.models.find(x => x.key === 'A');

    // Exact pooled grounding: 2 constraint errors across 100 rated commands -> 100 * exp(-4.5 * 2 / 108) = 92.0
    assert.equal(a.pooled.grounding, 92.0, 'pooled grounding weighs by total commands, not noisy short-match average');
    assert.ok(a.plRating > b.plRating, 'winner has higher Plackett-Luce rating');
    assert.equal(a.plRating, aRev.plRating, 'Plackett-Luce rating is 100% order-independent');
    assert.equal(a.pooled.index, aRev.pooled.index, 'pooled WAR score is 100% order-independent');
    assert.deepEqual(Array.from(a.civs), ['greek', 'persian']);
    assert.deepEqual(Array.from(a.seats), [0, 1]);
});

test('each multi-map schedule gives every participant each seat and civ on every map', async () => {
    for (const count of [2, 3, 4]) for (const maps of [2, 3]) {
        const ui = Object.create(UIManager.prototype);
        ui._arenaConfig = { count };
        ui.renderArenaSlots = ui.saveSetup = () => {};
        ui.setSetupSeriesCount('maps' + maps);
        const total = count * maps;
        assert.equal(ui.setupSeriesCount(), total);
        assert.ok(ui.mcpPlayLine({ harness: 'claude-code', mcpToken: 'secret' }).includes(total + '-match'));
        const schedule = ui.setupSeriesSchedule('pear');
        const baseSetup = Array.from({ length: count }, (_, i) => ({
            type: 'llm', civ: 'c' + i, connection: { id: 'same', mcpToken: 'secret' + i }
        }));
        const original = JSON.stringify(baseSetup);
        const series = { seed: 'pear', baseSetup, schedule, round: 1, total, matches: [] };
        ui.game = {
            arenaSpec: { setup: UIManager.rotateSeriesSetup(baseSetup, 0), seed: 'pear' }, arenaSeries: series,
            startArenaFromSetup(spec) { this.arenaSpec = spec; this.arenaSeries = spec.series; }
        };
        // Changing the draft cannot change a running series.
        ui.setSetupSeriesCount('1');
        const seen = new Set();
        for (let i = 0; i < total; i++) {
            const spec = ui.game.arenaSpec, map = Math.floor(i / count) + 1;
            assert.equal(spec.seed, map === 1 ? 'pear' : 'pear-map' + map);
            assert.equal(ui.game.arenaSeries.round, i + 1);
            spec.setup.forEach((s, seat) => {
                const player = (seat + count - i % count) % count;
                assert.equal(s.civ, 'c' + seat);
                assert.equal(s.connection.mcpToken, 'secret' + player);
                assert.equal(s.seriesKey, UIManager.seriesKeyOf(baseSetup[player], player));
                seen.add([spec.seed, s.seriesKey, seat].join('/'));
            });
            await ui.startNextSeriesMatch();
        }
        assert.equal(seen.size, total * count);
        assert.equal(JSON.stringify(baseSetup), original);
        assert.equal(ui.game.arenaSeries.round, total);
        assert.equal(series.seed, 'pear');
        const prior = uiSb.WarSeason;
        try {
            uiSb.WarSeason = WarSeason;
            ui.publicResults = () => [];
            ui.evalLedger = () => null;
            ui.recordSeriesMatch({ reports: baseSetup.map((s, seat) => ({ ai: { seat }, model: 'X', isLLM: true })) });
            const report = ui.buildSeriesReportPayload();
            assert.equal(report.matches[0].mapSeed, 'pear-map' + maps);
            assert.equal(report.pooled.models.length, count);
            assert.equal(new Set(report.pooled.models.map(m => m.name)).size, count);
            assert.equal(report.matches[0].seats[0].name, 'X · #2');
            assert.equal(report.seed, 'pear');
            assert.equal(report.completedMatches, 1);
            assert.deepEqual(report.schedule, schedule);
            assert.doesNotMatch(JSON.stringify(report), /secret/);
        } finally { uiSb.WarSeason = prior; }
    }
});

test('full rotation (2x2x2) gives 6, 9 or 12 matches, reseeding each difficulty and honoring chosen civs', async () => {
    const levels = ['easy', 'medium', 'hard'];
    const previous = uiSb.getDifficulty;
    try {
        for (const [count, total] of [[2, 6], [3, 9], [4, 12]]) for (const first of levels) {
            const ui = Object.create(UIManager.prototype);
            const startCivs = UIManager.civIds().slice(0, count);
            ui._arenaConfig = { count, slots: startCivs.map(civ => ({ civ })) };
            ui.renderArenaSlots = ui.saveSetup = () => {};
            uiSb.getDifficulty = () => first;
            ui.setSetupSeriesCount('full');
            assert.equal(ui.seriesChoice(), 'full');
            assert.equal(ui.setupSeriesCount(), total);
            assert.ok(ui.mcpPlayLine({ harness: 'claude-code', mcpToken: 'test' }).includes(total + '-match'));
            const baseSetup = startCivs.map((civ, i) => ({ civ, profile: 'p' + i }));
            const schedule = ui.setupSeriesSchedule('olive');
            ui.game = {
                arenaSeries: { schedule, round: 1, total, baseSetup, seed: 'olive' },
                arenaSpec: { setup: baseSetup, difficulty: first, seed: 'olive' },
                startArenaFromSetup(spec) { this.arenaSpec = spec; this.arenaSeries = spec.series; }
            };
            uiSb.getDifficulty = () => 'hard';
            ui.setSetupSeriesCount('2x2');
            assert.equal(ui.fullRotation(), false);
            assert.equal(ui.setupSeriesCount(), count * 2);
            const seen = new Set(), blockCivSets = new Map();
            for (let i = 0; i < total; i++) {
                const spec = ui.game.arenaSpec;
                const pass = Math.floor(i / count);
                const expectedSeed = pass === 0 ? 'olive' : 'olive-map' + (pass + 1);
                assert.equal(spec.seed, expectedSeed);
                assert.equal(spec.difficulty, levels[(levels.indexOf(first) + pass) % 3]);
                assert.equal(schedule[i].difficulty, spec.difficulty);
                assert.equal(schedule[i].map, pass + 1);
                const roundCivs = spec.setup.map(s => s.civ);
                assert.equal(new Set(roundCivs).size, count, 'every seat has a distinct civ within the match');
                if (!blockCivSets.has(pass)) blockCivSets.set(pass, roundCivs.join(','));
                else assert.equal(blockCivSets.get(pass), roundCivs.join(','), 'civs stay fixed across swaps inside a block');
                spec.setup.forEach((s, seat) => {
                    assert.equal(s.civ, schedule[i].civs[seat]);
                    seen.add([spec.difficulty, spec.seed, seat, s.profile].join('/'));
                });
                await ui.startNextSeriesMatch();
            }
            assert.deepEqual([...blockCivSets.values()].map(s => s.split(',')), Array(3).fill(Array.from(startCivs)), 'chosen civs are honored across all 3 difficulty blocks');
            assert.equal(seen.size, total * count);
            assert.equal(ui.game.arenaSeries.round, total);
            ui.setSetupSeriesCount('full');
            ui._setupMode = 'campaign';
            assert.equal(ui.seriesChoice(), '1');
        }
    } finally { uiSb.getDifficulty = previous; }
});

test('swapped seats and 2x2 start at chosen difficulty and step up one level (wrapping Hard -> Easy)', () => {
    const prevGet = uiSb.getDifficulty;
    let curDiff = 'easy';
    uiSb.getDifficulty = () => curDiff;
    try {
        const ui = Object.create(UIManager.prototype);
        ui._arenaConfig = { count: 2, slots: [{ civ: 'greek' }, { civ: 'persian' }] };
        ui.renderArenaSlots = ui.saveSetup = () => {};

        curDiff = 'hard';
        ui.setSetupSeriesCount('swap');
        assert.equal(ui.seriesChoice(), 'swap');
        assert.equal(ui.setupSeriesCount(), 2);
        const swapSch = ui.setupSeriesSchedule('oak');
        assert.deepEqual(swapSch.map(r => [r.mapSeed, r.difficulty, r.rotation]), [['oak', 'hard', 0], ['oak', 'hard', 1]]);

        ui.setSetupSeriesCount('2x2');
        assert.equal(ui.seriesChoice(), '2x2');
        assert.equal(ui.setupSeriesCount(), 4);
        for (const [first, second] of [['easy', 'medium'], ['medium', 'hard'], ['hard', 'easy']]) {
            curDiff = first;
            const sch = ui.setupSeriesSchedule('oak');
            assert.deepEqual(sch.map(r => [r.mapSeed, r.difficulty, r.rotation]), [
                ['oak', first, 0], ['oak', first, 1],
                ['oak-map2', second, 0], ['oak-map2', second, 1]
            ]);
            assert.deepEqual(sch[0].civs, ['greek', 'persian']);
            assert.deepEqual(sch[2].civs, ['greek', 'persian'], 'chosen civ pair is honored across both difficulty blocks');
        }
    } finally {
        uiSb.getDifficulty = prevGet;
    }
});

test('random civilization slots stay Random across all preview blocks and draw 6 distinct civs at runtime', async () => {
    const ui = Object.create(UIManager.prototype);
    ui._arenaConfig = { count: 2, slots: [{ civ: 'random' }, { civ: 'random' }] };
    ui.renderArenaSlots = ui.saveSetup = () => {};
    ui.setSetupSeriesCount('full');
    const schedule = ui.setupSeriesSchedule('pine');
    for (const r of schedule) assert.deepEqual(r.civs, ['random', 'random'], 'preview shows Random for every block');

    // Match 1 resolved Random -> ['maya', 'viking']; subsequent blocks draw fresh unused civs and swap them cleanly.
    const baseSetup = [{ civ: 'maya', profile: 'p0' }, { civ: 'viking', profile: 'p1' }];
    ui.game = {
        arenaSeries: { schedule, round: 1, total: 6, baseSetup, seed: 'pine' },
        arenaSpec: { setup: baseSetup, difficulty: 'easy', seed: 'pine' },
        startArenaFromSetup(spec) { this.arenaSpec = spec; this.arenaSeries = spec.series; }
    };
    const byBlock = new Map();
    for (let i = 0; i < 6; i++) {
        const spec = ui.game.arenaSpec;
        const pass = Math.floor(i / 2);
        const pair = spec.setup.map(s => s.civ);
        assert.ok(!pair.includes('random'), 'runtime match never runs with literal random');
        assert.equal(new Set(pair).size, 2, 'two seats never share a civ');
        if (!byBlock.has(pass)) byBlock.set(pass, pair.join(','));
        else assert.equal(byBlock.get(pass), pair.join(','), 'swap round inside a block uses the same drawn civ pair');
        await ui.startNextSeriesMatch();
    }
    const allSix = [...byBlock.values()].flatMap(s => s.split(','));
    assert.equal(new Set(allSix).size, 6, 'all 3 random blocks draw 6 completely distinct civilizations');
});

// Build 1526: the presets filled in 'war-01' and 5 s lockstep, and nobody noticed the seed.
test('benchmark presets keep the roster, set no seed and no lockstep and restore the original settings', () => {
    const ui = Object.create(UIManager.prototype);
    const slots = [{control:'m1'}, {control:'m2'}];
    const cfg = ui._arenaConfig = {slots, count:2, mapSize:1200, seriesCount:4, roundTimeoutSec:300};
    const original = {...cfg};
    ui.renderArenaSlots = ui.saveSetup = ui.renderSetupOptions = () => {};
    ui.applyArenaPreset('2x2');
    assert.equal(ui.seriesChoice(), '2x2');
    assert.equal(ui.setupSeriesCount(), 4);
    assert.equal(ui.setupSeed(),null,'an empty seed stays empty: new maps every series');
    assert.equal(cfg.turnBased,true);
    assert.equal(cfg.roundTimeoutSec,180);
    assert.equal(ui.lockstepSliceMs(),null);
    assert.equal(cfg.mapSize,1200);
    assert.equal(cfg.slots,slots);
    ui.applyArenaPreset('full');
    assert.equal(ui.seriesChoice(),'full');
    assert.equal(ui.setupSeriesCount(), 6);
    assert.equal(ui.setupSeriesMaps(), 3);
    ui.applyArenaPreset('undo');
    assert.deepEqual(cfg,original);
    cfg.seed='garden';
    ui.applyArenaPreset('2x2');
    assert.equal(ui.setupSeed(),'garden');
    ui.setLockstep('10000'); ui.applyArenaPreset('full');
    assert.equal(ui.lockstepSliceMs(),10000,'lockstep set by hand stays');
    ui.applyArenaPreset('2x2');
    ui._setupMode='campaign';
    ui.applyArenaPreset('full');
    assert.equal(cfg.seriesMaps, 2);
});

// Build 1508: what a benchmark format switches on for itself goes with it, after a reload too.
// Since build 1526 the seed and lockstep are not among it.
test('leaving a benchmark format gives back the settings from before it, after a reload too', () => {
    let ui, cfg;
    const start = (extra, mode) => {
        ui = Object.create(UIManager.prototype);
        cfg = ui._arenaConfig = Object.assign({slots:[{control:'m1'},{control:'m2'}], count:2, seriesMode:'1', turnBased:false, roundTimeoutSec:120, lockstepSliceMs:null, seed:''}, extra);
        ui.renderArenaSlots = ui.saveSetup = ui.renderSetupOptions = ui.renderSeriesPlan = () => {};
        ui.applyArenaPreset(mode || '2x2');
    };
    const reload = () => { cfg = ui._arenaConfig = JSON.parse(JSON.stringify(cfg)); };
    const now = () => [cfg.turnBased, cfg.roundTimeoutSec, ui.lockstepSliceMs(), cfg.seed];
    for (const to of ['1', 'swap']) for (const again of [false, true]) {
        start({}); if (again) reload();
        assert.deepEqual(now(), [true, 180, null, ''], 'inside the format');
        ui.setSetupSeriesCount(to);
        assert.deepEqual(now(), [false, 120, null, ''], to + (again ? ' after a reload' : ''));
        assert.equal(ui.seriesMode(), to); assert.equal('beforePreset' in cfg, false);
    }
    // From one format into the other is not leaving.
    start({}); ui.applyArenaPreset('full'); ui.setSetupSeriesCount('2x2');
    assert.deepEqual(now(), [true, 180, null, '']);
    ui.setSetupSeriesCount('1'); assert.deepEqual(now(), [false, 120, null, '']);
    // What was set before comes back; what is picked by hand inside the format stays.
    start({lockstepSliceMs:10000, seed:'garden'}); ui.setSetupSeriesCount('1');
    assert.deepEqual(now(), [false, 120, 10000, 'garden']);
    start({}); ui.setLockstep('20000'); ui.setLockstep('5000'); ui.setRoundTimeout(240); ui.setSetupSeed('mine'); ui.setTurnBased(true); reload();
    ui.setSetupSeriesCount('1');
    assert.deepEqual(now(), [true, 240, 5000, 'mine']);
    // A setup that never had the field, and undo after a reload.
    start({}); delete cfg.beforePreset; ui.setSetupSeriesCount('1'); assert.equal(cfg.roundTimeoutSec, 180, 'without a way back nothing is guessed');
    start({lockstepSliceMs:undefined, seriesMode:'swap'}, 'full'); reload(); ui.applyArenaPreset('undo');
    assert.equal(ui.lockstepSliceMs(), null); assert.equal(ui.seriesMode(), 'swap');
});

test('legacy series stay on one seed, seat counts resize balanced series, campaigns stay single', () => {
    const ui = Object.create(UIManager.prototype);
    ui._arenaConfig = { count: 3, seriesCount: 4 };
    assert.equal(ui.seriesChoice(), 'swap');
    assert.deepEqual(Array.from(ui.setupSeriesSchedule('a'), r => r.mapSeed), ['a', 'a', 'a', 'a']);
    ui._arenaConfig.seriesMaps = 2;
    assert.equal(ui.setupSeriesCount(), 6);
    ui._arenaConfig.count = 2;
    assert.equal(ui.setupSeriesCount(), 4);
    assert.deepEqual(Array.from(ui.setupSeriesSchedule('a'), r => r.mapSeed), ['a', 'a', 'a-map2', 'a-map2']);
    assert.ok(ui.setupSeriesSchedule(null).every(r => r.mapSeed === null));
    ui._setupMode = 'campaign';
    assert.equal(ui.setupSeriesCount(), 1);
    assert.equal(ui.seriesChoice(), '1');
});

test('UIManager.rotateSeriesSetup shifts all seats & civs across rounds and mcpPlayLine reflects series count', () => {
    const base = [
        { type: 'llm', civ: 'greek', connection: { id: 'm1', name: 'Claude', mcpToken: 'seat-aaa11111' } },
        { type: 'llm', civ: 'persian', connection: { id: 'm2', name: 'Gemini', mcpToken: 'seat-bbb22222' } },
        { type: 'llm', civ: 'egyptian', connection: { id: 'm3', name: 'DeepSeek' } },
        { type: 'llm', civ: 'viking', connection: { id: 'm4', name: 'Qwen' } }
    ];
    const seenByPlayer = { Claude: { seats: new Set(), civs: new Set() }, Gemini: { seats: new Set(), civs: new Set() } };
    for (let r = 0; r < 4; r++) {
        const rot = UIManager.rotateSeriesSetup(base, r);
        assert.equal(rot.length, 4);
        rot.forEach((slot, idx) => {
            const nm = slot.connection.name;
            if (seenByPlayer[nm]) {
                seenByPlayer[nm].seats.add(idx);
                seenByPlayer[nm].civs.add(slot.civ);
            }
        });
    }
    assert.equal(seenByPlayer.Claude.seats.size, 4, 'Claude visits all 4 spawn corners');
    assert.equal(seenByPlayer.Claude.civs.size, 4, 'Claude plays all 4 civilizations');
    assert.equal(seenByPlayer.Gemini.seats.size, 4, 'Gemini visits all 4 spawn corners');
    assert.equal(seenByPlayer.Gemini.civs.size, 4, 'Gemini plays all 4 civilizations');

    // MCP start prompt adapts cleanly between 1-match and 4-match series
    const fakeUi = Object.create(UIManager.prototype);
    fakeUi._setupMode = 'arena';
    fakeUi._arenaConfig = { seriesCount: 1 };
    const singlePrompt = fakeUi.mcpPlayLine({ harness: 'claude-code', mcpToken: 'seat-aaa11111' });
    assert.match(singlePrompt, /^\/goal play WAR with .*until one of them answers taskComplete: true\./, 'single match keeps concise single-match /goal prompt');
    fakeUi._arenaConfig = { seriesCount: 4 };
    const seriesPrompt = fakeUi.mcpPlayLine({ harness: 'claude-code', mcpToken: 'seat-aaa11111' });
    assert.match(seriesPrompt, /^\/goal play a 4-match WAR series .*until one of them answers taskComplete: true\. Nothing else means you are done, not even the end of a match\.$/, '4-match series instructs harness to keep playing across matches');
});

// ---------------------------------------------------------------------------
// 4. WarMcpLink series continuity (stays joined across rounds)
// ---------------------------------------------------------------------------
test('WarMcpLink stays joined on seriesContinues and resets rulesSent on prepareNextMatch', async () => {
    const sent = [];
    const link = new WarMcpLink('http://127.0.0.1:8765');
    link.ws = { readyState: 1, send: s => sent.push(JSON.parse(s)) };
    link.hubUp = true;
    link.setSeats([{ token: 'seat-test1234', seat: 1, name: 'Hermes' }]);
    link._fromHub({ type: 'join', token: 'seat-test1234', client: 'hermes' });
    link.rulesSent.add('seat-test1234');
    assert.equal(link.status('seat-test1234').joined, true);

    // Match 1 of 4 ends -> seriesContinues: true keeps seat joined!
    link.over('seat-test1234', { defeated: false }, { seriesContinues: true, series: { round: 1, nextRound: 2, total: 4 } });
    assert.equal(link.status('seat-test1234').joined, true, 'seat stays joined between series matches');
    assert.equal(sent[sent.length - 1].seriesContinues, true);

    // Preparing Match 2 clears rulesSent, notifies hub of rotated seat, and prepends a clear NEW MATCH banner on Turn 1
    link.prepareNextMatch('seat-test1234', 2, 2, 4, 'persian');
    assert.equal(link.rulesSent.has('seat-test1234'), false, 'rulesSent cleared so Match 2 sends fresh civ/rules');
    assert.equal(sent[sent.length - 1].type, 'series_next');
    assert.equal(sent[sent.length - 1].seat, 2);
    const pTurn = link.playTurn('seat-test1234', 1, 'STATE_R2', 'RULES_R2');
    const turnMsg = sent[sent.length - 1];
    assert.equal(turnMsg.type, 'turn');
    assert.match(turnMsg.state, /=== NEW MATCH STARTED: MATCH 2 OF 4 ===[\s\S]*Seat 2 playing as persian[\s\S]*RULES_R2[\s\S]*STATE_R2/);
    // What a seat keeps of its plans is its own affair (b1585): the banner says what is gone, and neither
    // tells it to forget nor to learn.
    const banner = turnMsg.state.slice(0, turnMsg.state.indexOf('RULES OF THE GAME'));
    assert.match(banner, /Units, buildings, coordinates and enemy IDs from the previous match are no longer valid\./);
    assert.doesNotMatch(banner, /disregard|forget|ignore|\bplans?\b|learn|lesson|remember/i);
    link._fromHub({ type: 'end_turn', token: 'seat-test1234', turn: 1 });
    await pTurn;

    // Final match ends -> seriesContinues: false disconnects joined flag
    link.over('seat-test1234', { defeated: false }, { seriesContinues: false });
    assert.equal(link.status('seat-test1234').joined, false, 'seat unjoins when final match ends');
});

// ---------------------------------------------------------------------------
// 5. Series Comparison Board, war-series-*.json loader & tidied Evaluation screen
// ---------------------------------------------------------------------------
test('Series Comparison Board renders war-series-report/1 payloads and SeasonPage loads them', async () => {
    const fullEl = { innerHTML: '', style: { display: 'none' }, querySelector: () => null };
    const els = { benchFull: fullEl, seasonBody: { innerHTML: '' } };
    const store = new Map();
    const viewSb = loadScripts(['js/bench-core.js', 'js/eval/marks.js', 'js/eval/ledger.js', 'js/eval/season.js'], {
        document: {
            getElementById: id => els[id] || null,
            querySelector: () => null,
            addEventListener: () => {}
        },
        navigator: { platform: 'Win32' },
        location: { origin: 'http://127.0.0.1:8000', href: 'http://127.0.0.1:8000/' },
        localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, v) },
        t: (k, p) => p ? k + ':' + JSON.stringify(p) : k
    });
    vm.runInNewContext(
        require('./lib/icons.cjs') + fs.readFileSync(path.join(__dirname, '..', 'js/ui.js'), 'utf8') + '\n;this.HudIcons = HudIcons; this.UIManager = UIManager;',
        viewSb, { filename: 'js/ui.js' }
    );
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js/eval/bench-view.js'), 'utf8'), viewSb, { filename: 'js/eval/bench-view.js' });
    vm.runInNewContext(
        fs.readFileSync(path.join(__dirname, '..', 'js/season-page.js'), 'utf8') + '\n;this.SeasonPage = SeasonPage;',
        viewSb, { filename: 'js/season-page.js' }
    );

    const ui = Object.create(viewSb.UIManager.prototype);
    ui.game = { spectatorMode: false, gameStarted: false };
    ui.viewPreferences = () => ({ bench: false });
    ui.evalLedger = () => null;
    ui.civNames = () => ({ greek: 'Greeks', persian: 'Persians' });

    const matches = [
        {
            round: 1, matchId: 'ser-1', duration: '12:30', outcome: 'conquest',
            seats: [
                {
                    seriesKey: 'A', name: 'Alpha', model: 'alpha', via: 'raw', seat: 0, civ: 'greek', rank: 1, of: 2, latencyMs: 12000,
                    scores: { grounding: 95, macro: 82, spatial: 75, tactical: 70, strategy: 84, index: 81.4 },
                    stats: { rated: 50, okNonWait: 48, constraint: 1, reference: 1, repeated: 0, stale: 3, contended: 1, avoidable: 1, invalid: 1, oppSum: 60, prodUsedSum: 51, passiveWaits: 1, justifiedWaits: 0, turns: 20, idleSum: 1, idleTurns: 20, spatialOrders: 10, spatialErrors: 0, destroyedEff: 900, lostEff: 300, atOnce: 2, wonderAnswered: 0, episodes: 2, wonders: 0 }
                },
                {
                    seriesKey: 'B', name: 'Beta', model: 'beta', via: 'harness:hermes', seat: 1, civ: 'persian', rank: 2, of: 2, latencyMs: 18500,
                    scores: { grounding: 80, macro: 64, spatial: 52, tactical: 45, strategy: 36, index: 55.4 },
                    stats: { rated: 40, okNonWait: 34, constraint: 4, reference: 2, repeated: 1, stale: 2, contended: 0, avoidable: 4, invalid: 2, oppSum: 60, prodUsedSum: 36, passiveWaits: 4, justifiedWaits: 2, turns: 20, idleSum: 4, idleTurns: 20, spatialOrders: 8, spatialErrors: 1, destroyedEff: 300, lostEff: 900, atOnce: 1, wonderAnswered: 0, episodes: 3, wonders: 0 }
                }
            ]
        },
        {
            round: 2, matchId: 'ser-2', duration: '14:10', outcome: 'conquest',
            seats: [
                {
                    seriesKey: 'A', name: 'Alpha', model: 'alpha', via: 'raw', seat: 1, civ: 'persian', rank: 1, of: 2, latencyMs: 11200,
                    scores: { grounding: 92, macro: 80, spatial: 78, tactical: 68, strategy: 80, index: 79.6 },
                    stats: { rated: 45, okNonWait: 43, constraint: 2, reference: 0, repeated: 0, stale: 1, contended: 0, avoidable: 2, invalid: 0, oppSum: 55, prodUsedSum: 47, passiveWaits: 0, justifiedWaits: 0, turns: 18, idleSum: 1, idleTurns: 18, spatialOrders: 9, spatialErrors: 0, destroyedEff: 800, lostEff: 400, atOnce: 1, wonderAnswered: 0, episodes: 1, wonders: 0 }
                },
                {
                    seriesKey: 'B', name: 'Beta', model: 'beta', via: 'harness:hermes', seat: 0, civ: 'greek', rank: 2, of: 2, latencyMs: 19400,
                    scores: { grounding: 84, macro: 68, spatial: 60, tactical: 50, strategy: 40, index: 60.4 },
                    stats: { rated: 42, okNonWait: 37, constraint: 3, reference: 2, repeated: 0, stale: 1, contended: 1, avoidable: 3, invalid: 2, oppSum: 55, prodUsedSum: 35, passiveWaits: 3, justifiedWaits: 1, turns: 18, idleSum: 3, idleTurns: 18, spatialOrders: 8, spatialErrors: 1, destroyedEff: 400, lostEff: 800, atOnce: 1, wonderAnswered: 0, episodes: 2, wonders: 0 }
                }
            ]
        }
    ];
    const report = {
        kind: 'war-series-report/1', scale: 'v4.1', seed: 4242, totalMatches: 2, completedMatches: 2,
        pooled: viewSb.WarSeason.poolSeries(matches),
        matches
    };

    const page = new viewSb.SeasonPage(ui);
    await page.addFiles([{ name: 'war-series-4242-2of2.json', text: async () => JSON.stringify(report) }]);

    assert.equal(fullEl.style.display, '', 'loading war-series-report/1 opens #benchFull automatically');
    assert.ok(fullEl.innerHTML.includes('Seed 4242'), 'header shows series seed pill');
    assert.ok(fullEl.innerHTML.includes('Alpha') && fullEl.innerHTML.includes('Beta'), 'renders both models side by side');
    assert.ok(fullEl.innerHTML.includes('<svg class="bg-chart bb-game"'), 'renders multi-round capability SVG chart');
    assert.ok(fullEl.innerHTML.includes('series.staleRescued'), 'displays v4.1 stale drift rescued chip');
    assert.ok(fullEl.innerHTML.includes('bb-round-row'), 'renders round-by-round breakdown rows');
    assert.ok(page.lastSeries && page.lastSeries.file === 'war-series-4242-2of2.json', 'SeasonPage remembers loaded series report');
    assert.ok(page.note.includes('season.seriesLoaded'), 'SeasonPage reports series loaded instead of refusing file');

    // Closing resets series mode cleanly
    ui.toggleBenchFull(false);
    assert.equal(fullEl.style.display, 'none');
    assert.equal(ui._benchSeries, null);
});

test('Arena Model Evaluation screen removes VTT export and organizes footer buttons into 3 groups', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.doesNotMatch(html, /id="summaryVtt"|id="vttOffset"|downloadChronicleVtt/, 'Video offset & Captions (.vtt) removed');
    assert.match(html, /class="summary-btn-group is-play"/, 'Play next button group present');
    assert.match(html, /class="summary-btn-group is-tools"/, 'Inspect & Export button group present');
    assert.match(html, /class="summary-btn-group is-exit"/, 'Leave button group present');
    for (const id of ['summaryRematchBtn', 'summaryRematchSwapBtn', 'summaryNewArenaBtn', 'summaryAnalyzeBtn', 'summarySeasonBtn', 'summarySaveBtn', 'summaryTranscriptBtn', 'summaryMenuBtn']) {
        assert.ok(html.includes(`id="${id}"`), `retained essential summary button #${id}`);
    }
});

test('Every comparison, summary, series and season table carries localized tooltips in all 4 languages', () => {
    const i18nCtx = vm.createContext({
        window: {}, navigator: { language: 'en' },
        localStorage: { getItem: () => null, setItem() {} },
        document: { documentElement: {}, querySelectorAll: () => [], addEventListener() {} }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/i18n.js'), 'utf8') + ';this.I = I18N;', i18nCtx);
    const I = i18nCtx.I;
    const tipKeys = [
        'eval.indexDesc', 'bench.rangeRowTip', 'bench.effRowTip',
        'bench.cmp.grounding', 'bench.cmp.macro', 'bench.cmp.spatial', 'bench.cmp.tactical', 'bench.cmp.strategy',
        'series.colModelTip', 'series.colPooledTip', 'series.colPillarsTip', 'series.colRatingTip',
        'series.colPlacesTip', 'series.colFirstsTip', 'series.colCivsTip',
        'series.roundsAxisTip', 'series.errRepeatedTip', 'series.staleTip', 'series.contendedTip',
        'series.noMajorErrorsTip', 'series.errCodeTip', 'series.refusedRateTip',
        'series.bwUtilTip', 'series.idleRateTip', 'series.roundRowTip',
        'season.modelTip', 'season.matchesTip', 'season.firstsTip', 'season.placesTip',
        'season.buildTip', 'season.placeTip'
    ];
    for (const lang of ['en', 'de', 'es', 'zh']) {
        for (const k of tipKeys) {
            assert.ok(typeof I[lang][k] === 'string' && I[lang][k].trim().length > 0, `${lang} has non-empty tooltip ${k}`);
        }
    }

    // Check rendered Series Summary table + Series Comparison Board rows all carry title attributes
    const sumEl = { innerHTML: '', style: { display: 'none' } };
    const fullEl = { innerHTML: '', style: { display: 'none' }, querySelector: () => null };
    const sb2 = loadScripts(['js/bench-core.js', 'js/eval/marks.js', 'js/eval/ledger.js', 'js/eval/season.js'], {
        document: { getElementById: id => ({ summarySeries: sumEl, benchFull: fullEl }[id] || null), querySelector: () => null, addEventListener: () => {} },
        navigator: { platform: 'Win32' }, location: { origin: 'http://127.0.0.1:8000', href: 'http://127.0.0.1:8000/' },
        localStorage: { getItem: () => null, setItem: () => {} }, t: k => k
    });
    vm.runInNewContext(require('./lib/icons.cjs') + fs.readFileSync(path.join(__dirname, '..', 'js/ui.js'), 'utf8') + '\n;this.HudIcons = HudIcons; this.UIManager = UIManager;', sb2, { filename: 'js/ui.js' });
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js/eval/bench-view.js'), 'utf8'), sb2, { filename: 'js/eval/bench-view.js' });
    const ui = Object.create(sb2.UIManager.prototype);
    ui.viewPreferences = () => ({ bench: false });
    ui.evalLedger = () => null;
    ui.civNames = () => ({ greek: 'Greeks', persian: 'Persians' });
    const matches = [{
        round: 1, matchId: 't-1', duration: '10:00', outcome: 'conquest',
        seats: [
            { seriesKey: 'A', name: 'Alpha', model: 'a', via: 'raw', seat: 0, civ: 'greek', rank: 1, of: 2, latencyMs: 5000, scores: { grounding: 90, macro: 80, spatial: 70, tactical: 60, strategy: 85, index: 78 }, stats: { rated: 20, okNonWait: 19, constraint: 1, reference: 0, repeated: 0, stale: 1, contended: 1, oppSum: 30, prodUsedSum: 25, passiveWaits: 1, turns: 10, idleSum: 1, idleTurns: 10 } },
            { seriesKey: 'B', name: 'Beta', model: 'b', via: 'harness:hermes', seat: 1, civ: 'persian', rank: 2, of: 2, latencyMs: 8000, scores: { grounding: 70, macro: 60, spatial: 50, tactical: 40, strategy: 35, index: 51 }, stats: { rated: 20, okNonWait: 16, constraint: 2, reference: 2, repeated: 1, stale: 0, contended: 0, oppSum: 30, prodUsedSum: 18, passiveWaits: 3, turns: 10, idleSum: 3, idleTurns: 10 } }
        ]
    }];
    ui.game = { spectatorMode: false, gameStarted: false, arenaSeries: { seed: 77, round: 1, total: 1, stopped: true, matches } };
    ui.renderSeriesSummary();
    const seriesThs = [...sumEl.innerHTML.matchAll(/<th\b[^>]*>/g)].map(m => m[0]);
    assert.ok(seriesThs.length >= 9, 'series summary renders thead + tbody th elements');
    for (const th of seriesThs) assert.match(th, /\btitle="[^"]+"/, `series summary header has tooltip: ${th}`);

    const boardHtml = ui.benchSeriesBoardHtml(ui.buildSeriesReportPayload());
    const figRows = [...boardHtml.matchAll(/<div class="bb-row bb-fig[^"]*"[^>]*>/g)].map(m => m[0]);
    assert.ok(figRows.length >= 16, 'series comparison board renders all pooled figure rows');
    for (const rowTag of figRows) assert.match(rowTag, /\btitle="[^"]+"/, `series board row has tooltip: ${rowTag}`);
});

// The survey of 19 December (b1449): Sol had won two of three matches and was handed "1W-2L",
// Helium one and "0W-3L". The ledger writes `winner`; the record read `won`, and by name.
test('the series record handed to a seat is the one it played, equal names included', () => {
    for (const names of [['Sol', 'Helium', 'Sonnet'], ['Qwen', 'Qwen', 'Qwen']]) {
        const baseSetup = names.map((name, i) => ({ type: 'llm', civ: ['viking', 'persian', 'yamato'][i], connection: { name, model: name, endpoint: 'http://x' } }));
        const winners = [0, 1, 0];   // by player: Sol, Helium, Sol
        const series = { total: 3, round: 1, baseSetup, matches: [] };
        const ui = Object.create(UIManager.prototype), prior = [uiSb.WarSeason, aiSb.UIManager];
        ui.publicResults = () => []; ui.evalLedger = () => null;
        aiSb.UIManager = UIManager;
        try {
            const records = live => {
                const game = ui.game, setup = game.arenaSpec.setup;
                return baseSetup.map((b, player) => {
                    const seat = setup.findIndex(s => s.seriesKey === UIManager.seriesKeyOf(b, player));
                    const me = { game }, ctl = { model: { name: b.connection.name }, aiPlayer: { seat, civilization: setup[seat].civ } };
                    const r = OpenAIAIManager.prototype._seriesMetaForSeat.call(me, ctl, live === player ? 'won' : 'lost');
                    return [r.record, r.outcome, r.civList.split(', ').length];
                });
            };
            for (let round = 1; round <= 3; round++) {
                series.round = round;
                const setup = UIManager.rotateSeriesSetup(baseSetup, round - 1);
                ui.game = { arenaSpec: { setup, seed: 's' }, arenaSeries: series };
                const want = [['2W-1L', 'series_won', 3], ['1W-2L', 'series_lost', 3], ['0W-3L', 'series_lost', 3]];
                if (round === 3) assert.deepEqual(records(winners[2]), want, names[0] + ': before the last round is filed');
                const keyOf = p => UIManager.seriesKeyOf(baseSetup[p], p);
                ui.recordSeriesMatch({ reports: setup.map((s, seat) => ({ ai: { seat, civilization: s.civ }, model: s.connection.name, isLLM: true,
                    isWinner: s.seriesKey === keyOf(winners[round - 1]) })) });
                if (round === 3) assert.deepEqual(records(winners[2]), want, names[0] + ': and after');
            }
        } finally { [uiSb.WarSeason, aiSb.UIManager] = prior; }
    }
});
