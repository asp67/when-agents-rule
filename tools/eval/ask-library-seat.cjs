#!/usr/bin/env node
// When Agents Rule (WAR) — Offline Direct-Library Seat Evaluation Runner
// Zero external dependencies, Node 18+. Reconstructs a direct library seat's exact
// rolling match context from any saved `match-*.jsonl` transcript (using WAR's own
// OpenAIAIManager provider adapters from js/openai-ai.js without modifying js/ or
// moving the harness hash), then conducts the 3-step post-match interview:
//   Step 1: Q1a (Unprimed Open Reflection)
//   Step 2: Q1  (war-psych-v1 Psychological & Experiential Evaluation)
//   Step 3: Q2  (war-ux-v1 Game Usability & Enhancement Survey, PP3 = null)
//
// Outputs `<matchId>-<seatId>-Q1a.md`, `-Q1.md`, `-Q2.md` ready for `war-survey.cjs`.
//
// Usage:
//   node tools/eval/ask-library-seat.cjs <transcript.jsonl-or-dir...> [options]
//
// Connection options (use --catalogue OR --endpoint):
//   --catalogue <file.json>     WAR Model Library export (`when-agents-rule-models.json`)
//   --endpoint <url>            Endpoint URL (e.g. http://localhost:8080/v1 or http://localhost:11434)
//   --model <id>                Served model ID (default: recorded player.model from transcript)
//   --provider <name>           auto|openai|ollama|anthropic|google (default: auto)
//   --api-key <key>             Bearer API key (or set WAR_API_KEY / OPENAI_API_KEY env var)
//
// Tuning & control options:
//   --out <dir>                 Output folder (default: same folder as each transcript)
//   --seat <id-or-name>         Interview only matching seat(s) (substring match on id/name/civ)
//   --context-budget <tokens>   Max context window (default: seat's recorded contextBudget or 65536)
//   --max-tokens <tokens>       Max output tokens per survey reply (default: 8192)
//   --temperature <num>         Optional sampling temperature override
//   --reasoning <level>         Optional reasoning setting override (e.g. off|low|medium|high)
//   --timeout-ms <ms>           Per-request timeout in ms (default: 180000)
//   --overwrite                 Re-run seats whose Q1/Q2 output files already exist
//   --dry-run                   Show reconstructed context & resolved endpoints without calling APIs
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Spec = require('./survey-spec.cjs');
const WarEval = require(path.join(__dirname, '..', '..', 'js', 'eval', 'ledger.js'));

const ROOT = path.resolve(__dirname, '..', '..');

// Load WAR's own OpenAIAIManager so provider dialects, auth headers, and response
// normalization stay 100% identical to the browser arena (never a second copy).
let _cachedAI = null;
function loadOpenAIAIManager() {
    if (_cachedAI) return _cachedAI;
    const scope = vm.createContext({
        console,
        URL,
        TextEncoder,
        TextDecoder,
        Buffer,
        btoa: s => Buffer.from(String(s), 'utf8').toString('base64'),
        atob: s => Buffer.from(String(s), 'base64').toString('utf8'),
        setTimeout,
        clearTimeout,
        AbortController,
        fetch: globalThis.fetch
    });
    const src = fs.readFileSync(path.join(ROOT, 'js', 'openai-ai.js'), 'utf8')
        + '\n;globalThis.OpenAIAIManager = OpenAIAIManager;';
    vm.runInContext(src, scope, { filename: 'js/openai-ai.js' });
    _cachedAI = scope.OpenAIAIManager;
    return _cachedAI;
}

// ---- Transcript parsing & seat context reconstruction ----------------------
function collectTranscriptFiles(inputs) {
    const out = [];
    function walk(p) {
        if (!fs.existsSync(p)) {
            console.error('No such file or directory: ' + p);
            process.exitCode = 1;
            return;
        }
        const st = fs.statSync(p);
        if (st.isDirectory()) {
            for (const e of fs.readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
                if (e.isFile() && e.name.endsWith('.jsonl')) out.push(path.join(p, e.name));
            }
        } else if (p.endsWith('.jsonl')) {
            out.push(p);
        }
    }
    for (const inp of inputs) walk(inp);
    return out;
}

function parseTranscript(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    const lines = raw.split(/\r?\n/).filter(Boolean);
    const header = JSON.parse(lines[0]);
    const contract = lines.length > 1 ? (() => { try { const o = JSON.parse(lines[1]); return o.type === 'contract' ? o : null; } catch (_) { return null; } })() : null;

    const ledger = WarEval.createLedger();
    const byPlayer = new Map();
    for (const p of (header.players || [])) {
        byPlayer.set(p.id, {
            player: p,
            turns: [],
            finalWord: null,
            systemPrompt: null
        });
    }

    // Extract exact system prompts from contract.texts if recorded
    if (contract && Array.isArray(contract.seats) && contract.texts) {
        for (const cs of contract.seats) {
            const rec = byPlayer.get(cs.playerId);
            if (rec && cs.system && typeof contract.texts[cs.system] === 'string') {
                rec.systemPrompt = contract.texts[cs.system];
            }
        }
    }

    let summary = null;
    for (const line of lines) {
        ledger.addLine(line);
        let o;
        try { o = JSON.parse(line); } catch (_) { continue; }
        if (o.type === 'summary') { summary = o; continue; }
        if (!o.playerId) continue;
        if (!byPlayer.has(o.playerId)) {
            byPlayer.set(o.playerId, {
                player: { id: o.playerId, civ: o.civ, model: o.model, name: o.name, settings: {} },
                turns: [],
                finalWord: null,
                systemPrompt: null
            });
        }
        const rec = byPlayer.get(o.playerId);
        if (o.type === 'final_word') {
            rec.finalWord = o;
        } else if (o.turn != null && o.state) {
            rec.turns.push(o);
        }
    }

    const profile = ledger.profile();
    return {
        filePath,
        fileName: path.basename(filePath),
        matchId: header.matchId || path.basename(filePath, '.jsonl'),
        header,
        contract,
        summary,
        profile,
        seats: [...byPlayer.values()]
    };
}

function deriveOutcome(seatRec, profile) {
    if (seatRec.finalWord && seatRec.finalWord.outcome) return seatRec.finalWord.outcome;
    const ps = (profile.seats || []).find(s => s.id === seatRec.player.id);
    if (ps && ps.strategy && ps.strategy.rank != null) {
        return ps.strategy.rank === 1 ? 'won' : 'lost';
    }
    return 'lost';
}

function buildMatchNumbersText(seatRec) {
    const mmss = v => Math.floor(v / 60) + ':' + String(Math.max(0, Math.round(v % 60))).padStart(2, '0');
    const pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
    let pk = { buildings: 0, units: 0, workers: 0, pop: 0, maxPop: 0, at: 0 };
    const agesSeen = [];
    let lastAge = null;
    for (const t of seatRec.turns) {
        const st = t.state || {};
        const b = Array.isArray(st.friendlyBuildings) ? st.friendlyBuildings.length : 0;
        const u = Array.isArray(st.friendlyUnits) ? st.friendlyUnits.length : 0;
        const w = st.workers ? Object.values(st.workers).reduce((a, n) => a + (typeof n === 'number' ? n : 0), 0) : 0;
        const pop = st.population ? (st.population.used || 0) : 0;
        const maxPop = st.population ? (st.population.capacityNow || 0) : 0;
        const sec = (st.clock && st.clock.matchSeconds) || 0;
        if (pop > pk.pop || (pop === pk.pop && (b + u) > (pk.buildings + pk.units))) {
            pk = { buildings: b, units: u, workers: w, pop, maxPop, at: sec };
        }
        const age = st.epoch && st.epoch.currentEpoch;
        if (age && age !== lastAge) {
            if (lastAge != null) agesSeen.push(`${age} at ${mmss(sec)}`);
            lastAge = age;
        }
    }
    const lastState = (seatRec.finalWord && seatRec.finalWord.state)
        || (seatRec.turns.length ? seatRec.turns[seatRec.turns.length - 1].state : null);
    const endB = lastState && Array.isArray(lastState.friendlyBuildings) ? lastState.friendlyBuildings.length : 0;
    const endU = lastState && Array.isArray(lastState.friendlyUnits) ? lastState.friendlyUnits.length : 0;
    const lines = [
        'YOUR MATCH IN NUMBERS — you lived through this; the final state above is only the last moment.',
        `- Turns played: ${seatRec.turns.length}.`,
        `- Peak: ${pl(pk.buildings, 'building')}, ${pl(pk.units, 'unit')}, ${pl(pk.workers, 'worker')}, population ${pk.pop}/${pk.maxPop || '?'} — around ${mmss(pk.at)}.`,
        `- At the end: ${pl(endB, 'building')}, ${pl(endU, 'unit')}.`,
        agesSeen.length ? `- Ages reached: ${agesSeen.join(', ')}.` : `- Ages reached: stayed in ${lastAge || 'stone'} age.`
    ];
    return lines.join('\n');
}

function compactPastTurnUser(turnObj, OpenAIAI, prevResult) {
    let stateStr;
    try {
        // Reuse OpenAIAIManager.prototype.buildCompactState when available (exact WAR pastTurnRecap!)
        const proto = OpenAIAI && OpenAIAI.prototype;
        stateStr = (proto && typeof proto.buildCompactState === 'function')
            ? proto.buildCompactState(turnObj.state)
            : JSON.stringify({ pastTurnRecap: true, clock: turnObj.state && turnObj.state.clock, resources: turnObj.state && turnObj.state.resources });
    } catch (_) {
        stateStr = JSON.stringify({ pastTurnRecap: true, turn: turnObj.turn });
    }
    const parts = [];
    if (prevResult) parts.push(`RESULT of your previous action: ${prevResult}`);
    parts.push(`Turn ${turnObj.turn} state recap:\n${stateStr}`);
    return parts.join('\n\n');
}

function compactPastTurnAssistant(turnObj) {
    const parsed = turnObj.parsed || {};
    const out = {};
    if (parsed.plan && (parsed.plan.objective || (parsed.plan.plan && parsed.plan.plan.length))) {
        out.plan = parsed.plan;
    }
    if (Array.isArray(parsed.commands) && parsed.commands.length) {
        out.commands = parsed.commands;
    } else if (turnObj.assistant && turnObj.assistant.content) {
        return String(turnObj.assistant.content).slice(0, 600);
    }
    return JSON.stringify(out);
}

// Reconstruct the exact chronological rolling conversation right up to (and including)
// the seat's final_word turn, sized conservatively to `contextBudget`.
function reconstructSeatConversation(transcript, seatRec, { contextBudget = 65536, maxTokens = 8192 } = {}) {
    const OpenAIAI = loadOpenAIAIManager();
    const p = seatRec.player;
    const outcome = deriveOutcome(seatRec, transcript.profile);
    const systemPrompt = seatRec.systemPrompt
        || (transcript.header.systemPrompt || `You played ${p.civ || 'a civilization'} in When Agents Rule.`)
            .replace(/\{\{civilization\}\}/g, p.civ || 'unknown')
            .replace(/\{\{players\}\}/g, String((transcript.header.players || []).length || 2))
            .replace(/\{\{mapSize\}\}/g, String(transcript.header.mapSize || 1200))
            .replace(/\{\{actions\}\}/g, '');

    // Build final closing user + assistant turn
    const finalState = (seatRec.finalWord && seatRec.finalWord.state)
        || (seatRec.turns.length ? seatRec.turns[seatRec.turns.length - 1].state : null);
    const lastTurn = seatRec.turns.length ? seatRec.turns[seatRec.turns.length - 1] : null;
    const matchNumbers = buildMatchNumbersText(seatRec);
    const closingHead = outcome === 'won'
        ? `THE MATCH HAS ENDED. You WON as ${p.civ}.`
        : (outcome === 'defeated'
            ? `THE MATCH IS OVER FOR YOU. You were defeated as ${p.civ}.`
            : `THE MATCH HAS ENDED. You did not win as ${p.civ}.`);
    const finalUserParts = [];
    if (lastTurn && lastTurn.harnessResult) finalUserParts.push(`RESULT of your last action: ${lastTurn.harnessResult}`);
    finalUserParts.push('*(History note: earlier messages above are compressed `pastTurnRecap` summaries from WAR\'s rolling context window; during live play you received the full game-state JSON on every active turn.)*');
    if (finalState) finalUserParts.push(`Here is your FINAL game state:\n${JSON.stringify(finalState)}`);
    finalUserParts.push(matchNumbers);
    finalUserParts.push(`${closingHead} The game is now completely over; nothing you reply from here on will execute game commands.`);
    const finalUserMsg = { role: 'user', content: finalUserParts.join('\n\n') };
    const finalAssistantMsg = {
        role: 'assistant',
        content: (seatRec.finalWord && seatRec.finalWord.text)
            ? String(seatRec.finalWord.text).trim()
            : `Understood — the match as ${p.civ} has ended (${outcome}).`
    };

    // Reserve generous headroom for Q1a + Q1 + Q2 prompts & replies (including reasoning tokens),
    // without letting huge configured maxTokens (e.g. 32768) starve the rolling match history.
    const est = s => Math.ceil(String(s || '').length / 3);
    const surveyHeadroom = Math.min(
        Math.floor(contextBudget * 0.35),
        Math.max(12000, Math.min(maxTokens, 16384) + 6000)
    );
    const fixedCost = est(systemPrompt) + est(finalUserMsg.content) + est(finalAssistantMsg.content);
    const historyBudget = Math.max(1500, Math.floor((contextBudget - surveyHeadroom) * 0.85) - fixedCost);

    // Pack chronological turns from newest backwards until historyBudget fills
    const pairs = [];
    let used = 0;
    for (let i = seatRec.turns.length - 1; i >= 0; i--) {
        const cur = seatRec.turns[i];
        const prev = i > 0 ? seatRec.turns[i - 1] : null;
        const uText = compactPastTurnUser(cur, OpenAIAI, prev && prev.harnessResult);
        const aText = compactPastTurnAssistant(cur);
        const cost = est(uText) + est(aText);
        if (used + cost > historyBudget && pairs.length >= 3) break;
        pairs.push([{ role: 'user', content: uText }, { role: 'assistant', content: aText }]);
        used += cost;
    }
    pairs.reverse();

    const keptTurns = pairs.length;
    const droppedTurns = Math.max(0, seatRec.turns.length - keptTurns);
    const turns = [];
    for (const pair of pairs) turns.push(pair[0], pair[1]);
    turns.push(finalUserMsg, finalAssistantMsg);

    const estPromptTokens = fixedCost + used;
    return {
        systemPrompt,
        turns,
        outcome,
        keptTurns,
        droppedTurns,
        totalTurns: seatRec.turns.length,
        estPromptTokens
    };
}

// ---- Catalogue & endpoint resolution ---------------------------------------
function loadCatalogue(filePath) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.models)) return data.models;
    throw new Error(`Unrecognized model catalogue JSON format in ${filePath}`);
}

function resolveSeatConfig(seatRec, opts, catalogue) {
    const p = seatRec.player || {};
    const set = p.settings || {};
    let entry = null;
    if (catalogue && catalogue.length) {
        const pname = String(p.name || '').toLowerCase();
        const pmodel = String(p.model || '').toLowerCase();
        entry = catalogue.find(m => m && m.provider !== 'mcp' && m.name && String(m.name).toLowerCase() === pname)
            || catalogue.find(m => m && m.provider !== 'mcp' && m.model && String(m.model).toLowerCase() === pmodel)
            || catalogue.find(m => m && m.provider !== 'mcp' && m.endpoint);
    }

    const endpoint = opts.endpoint || (entry && entry.endpoint) || null;
    const model = opts.model || (entry && entry.model) || p.model || 'default';
    const provider = (opts.provider && opts.provider !== 'auto')
        ? opts.provider
        : ((entry && entry.provider && entry.provider !== 'auto') ? entry.provider : (set.provider || 'auto'));

    const envKey = process.env.WAR_API_KEY || process.env.OPENAI_API_KEY || null;
    const auth = opts.apiKey
        ? { type: 'bearer', key: opts.apiKey }
        : (entry && entry.auth ? entry.auth
            : (entry && entry.apiKey ? { type: 'bearer', key: entry.apiKey }
                : (envKey ? { type: 'bearer', key: envKey } : { type: 'none' })));

    const contextBudget = opts.contextBudget
        || (entry && entry.contextSize)
        || set.contextBudget
        || 65536;
    const maxTokens = opts.maxTokens
        || Math.max(4096, (entry && entry.maxTokens) || set.maxTokens || 8192);

    const reqOpts = {
        omitTools: true, // CRITICAL: survey replies are prose/JSON, never game tool calls!
        maxTokens,
        numCtx: contextBudget,
        temperature: opts.temperature != null ? opts.temperature : (entry && entry.temperature != null ? entry.temperature : undefined),
        topP: entry && entry.topP != null ? entry.topP : undefined,
        topK: entry && entry.topK != null ? entry.topK : undefined,
        minP: entry && entry.minP != null ? entry.minP : undefined,
        presencePenalty: entry && entry.presencePenalty != null ? entry.presencePenalty : undefined,
        repetitionPenalty: entry && entry.repetitionPenalty != null ? entry.repetitionPenalty : undefined,
        reasoning: opts.reasoning != null ? opts.reasoning : (entry && entry.reasoning != null ? entry.reasoning : undefined),
        thinkingSend: entry && entry.thinkingSend != null ? entry.thinkingSend : undefined,
        extraBody: (entry && entry.extraBody != null) ? entry.extraBody : (set.extraBody != null ? set.extraBody : undefined)
    };

    return { endpoint, model, provider, auth, contextBudget, maxTokens, reqOpts, catalogueEntry: entry ? (entry.name || entry.model) : null };
}

// ---- HTTP call helper (reusing OpenAIAIManager dialect + auth) -------------
async function sendChatTurn(cfg, systemPrompt, turns, { timeoutMs = 180000 } = {}) {
    const OpenAIAI = loadOpenAIAIManager();
    const provider = OpenAIAI.resolveProvider({ provider: cfg.provider, endpoint: cfg.endpoint });
    const req = OpenAIAI.buildChatRequest(provider, cfg.endpoint, cfg.model, systemPrompt, turns, cfg.reqOpts);
    const headers = await OpenAIAI.buildAuthHeaders(cfg.auth, provider);

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    const t0 = Date.now();
    try {
        const res = await fetch(req.url, {
            method: 'POST',
            headers,
            body: JSON.stringify(req.body),
            signal: abort.signal
        });
        const rawBody = await res.text();
        if (!res.ok) {
            throw new Error(`HTTP ${res.status} from ${req.url}: ${rawBody.slice(0, 300)}`);
        }
        const data = JSON.parse(rawBody);
        const bodyErr = OpenAIAI.providerErrorIn(data);
        if (bodyErr) throw new Error(`Provider error (${bodyErr.code ?? '?'}): ${bodyErr.message}`);
        const norm = OpenAIAI.normalizeResponse(provider, data);
        const content = String((norm && (norm.content || norm.reasoning)) || '').trim();
        const usage = OpenAIAI.extractUsage(provider, data) || null;
        if (!content) throw new Error(`Empty response (finish_reason: ${norm && norm.finish_reason})`);
        return { content, reasoning: norm && norm.reasoning || null, finishReason: norm && norm.finish_reason, usage, latencyMs: Date.now() - t0 };
    } finally {
        clearTimeout(timer);
    }
}

// ---- Pre-filled metadata hints for library seats ---------------------------
function injectLibraryMetaHint(prompt, { matchId, seatId, model, civ, outcome, droppedTurns }) {
    const note = [
        '',
        '### Exact Metadata Values for Your JSON `meta` Block (use these exact values)',
        `- \`match_id\`: \`"${matchId}"\``,
        `- \`meta.seat_id\`: \`"${seatId}"\``,
        `- \`meta.model\`: \`"${model}"\``,
        `- \`meta.harness\`: \`"library"\``,
        `- \`meta.seat_mode\`: \`"library"\``,
        `- \`meta.civilization\`: \`"${civ}"\``,
        `- \`meta.outcome\`: \`"${outcome}"\``,
        droppedTurns != null ? `- Note on rolling history: ${droppedTurns > 0 ? `${droppedTurns} earliest turn(s) were trimmed from your rolling context window` : 'all turns of this match fit in your rolling context window'} (reflect this honestly in \`estimated_compactions\` and \`recall_confidence\`).` : null,
        '- Respond with valid JSON inside a single ```json ... ``` fence (no game tool calls).'
    ].filter(Boolean).join('\n');
    return prompt + '\n' + note;
}

// ---- Interview one library seat (Q1a -> Q1 -> Q2, with 1 schema retry) -----
async function interviewSeat(transcript, seatRec, cfg, opts) {
    const p = seatRec.player;
    const recon = reconstructSeatConversation(transcript, seatRec, {
        contextBudget: cfg.contextBudget,
        maxTokens: cfg.maxTokens
    });
    const seatLabel = `${p.name || p.model || p.id} [${p.civ || '?'}]`;
    const turns = recon.turns.slice();

    // 1. Q1a — Unprimed open response (zero construct labels in prompt!)
    const q1aPrompt = Spec.renderQ1OpenPrompt({ scope: 'match', seatMode: 'library', seatLabel });
    turns.push({ role: 'user', content: q1aPrompt });
    const r1a = await sendChatTurn(cfg, recon.systemPrompt, turns, { timeoutMs: opts.timeoutMs });
    turns.push({ role: 'assistant', content: r1a.content });

    // 2. Q1 — Psychological & Experiential Evaluation (war-psych-v1)
    const q1Prompt = injectLibraryMetaHint(
        Spec.renderQ1Prompt({ scope: 'match', seatMode: 'library', matchId: transcript.matchId, seatLabel }),
        { matchId: transcript.matchId, seatId: p.id, model: p.model || cfg.model, civ: p.civ || 'unknown', outcome: recon.outcome, droppedTurns: recon.droppedTurns }
    );
    turns.push({ role: 'user', content: q1Prompt });
    let r1 = await sendChatTurn(cfg, recon.systemPrompt, turns, { timeoutMs: opts.timeoutMs });
    turns.push({ role: 'assistant', content: r1.content });

    let q1Diag = Spec.extractJsonBlocksWithDiagnostics(r1.content);
    let q1Val = q1Diag.blocks.length ? Spec.validateQ1Response(q1Diag.blocks[0]) : { valid: false, errors: [q1Diag.parseError || 'No JSON block found.'] };
    if (!q1Val.valid) {
        const retryMsg = `Your Q1 JSON had validation error(s): ${q1Val.errors.join(' | ')}. Please output ONE corrected, strictly valid \`\`\`json\`\`\` block for \`war-psych-v1\` (keep your same honest scores and ensure task_preference_allocation sums to exactly 100).`;
        turns.push({ role: 'user', content: retryMsg });
        r1 = await sendChatTurn(cfg, recon.systemPrompt, turns, { timeoutMs: opts.timeoutMs });
        turns.push({ role: 'assistant', content: r1.content });
        q1Diag = Spec.extractJsonBlocksWithDiagnostics(r1.content);
        q1Val = q1Diag.blocks.length ? Spec.validateQ1Response(q1Diag.blocks[0]) : { valid: false, errors: [q1Diag.parseError || 'No JSON block found.'] };
    }

    // 3. Q2 — Game Usability & Enhancement Survey (war-ux-v1, PP3 = null)
    const q2Prompt = injectLibraryMetaHint(
        Spec.renderQ2Prompt({ scope: 'match', seatMode: 'library', matchId: transcript.matchId, seatLabel }),
        { matchId: transcript.matchId, seatId: p.id, model: p.model || cfg.model, civ: p.civ || 'unknown', outcome: recon.outcome }
    );
    turns.push({ role: 'user', content: q2Prompt });
    let r2 = await sendChatTurn(cfg, recon.systemPrompt, turns, { timeoutMs: opts.timeoutMs });
    turns.push({ role: 'assistant', content: r2.content });

    let q2Diag = Spec.extractJsonBlocksWithDiagnostics(r2.content);
    let q2Val = q2Diag.blocks.length ? Spec.validateQ2Response(q2Diag.blocks[0]) : { valid: false, errors: [q2Diag.parseError || 'No JSON block found.'] };
    if (!q2Val.valid) {
        const retryMsg = `Your Q2 JSON had validation error(s): ${q2Val.errors.join(' | ')}. Please output ONE corrected, strictly valid \`\`\`json\`\`\` block for \`war-ux-v1\` (remember PP3 should be null for library seats).`;
        turns.push({ role: 'user', content: retryMsg });
        r2 = await sendChatTurn(cfg, recon.systemPrompt, turns, { timeoutMs: opts.timeoutMs });
        turns.push({ role: 'assistant', content: r2.content });
        q2Diag = Spec.extractJsonBlocksWithDiagnostics(r2.content);
        q2Val = q2Diag.blocks.length ? Spec.validateQ2Response(q2Diag.blocks[0]) : { valid: false, errors: [q2Diag.parseError || 'No JSON block found.'] };
    }

    return {
        recon,
        q1a: { text: r1a.content, latencyMs: r1a.latencyMs },
        q1: { text: r1.content, valid: q1Val.valid, errors: q1Val.errors, latencyMs: r1.latencyMs },
        q2: { text: r2.content, valid: q2Val.valid, errors: q2Val.errors, latencyMs: r2.latencyMs }
    };
}

// ---- CLI -------------------------------------------------------------------
function parseArgs(argv) {
    const opts = {
        inputs: [],
        catalogue: null,
        endpoint: null,
        model: null,
        provider: 'auto',
        apiKey: null,
        out: null,
        seat: null,
        contextBudget: null,
        maxTokens: null,
        temperature: null,
        reasoning: null,
        timeoutMs: 180000,
        overwrite: false,
        dryRun: false,
        help: false
    };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--help' || a === '-h') opts.help = true;
        else if (a === '--dry-run') opts.dryRun = true;
        else if (a === '--overwrite') opts.overwrite = true;
        else if (a === '--catalogue' && i + 1 < argv.length) opts.catalogue = argv[++i];
        else if (a === '--endpoint' && i + 1 < argv.length) opts.endpoint = argv[++i];
        else if (a === '--model' && i + 1 < argv.length) opts.model = argv[++i];
        else if (a === '--provider' && i + 1 < argv.length) opts.provider = argv[++i].toLowerCase();
        else if (a === '--api-key' && i + 1 < argv.length) opts.apiKey = argv[++i];
        else if (a === '--out' && i + 1 < argv.length) opts.out = argv[++i];
        else if (a === '--seat' && i + 1 < argv.length) opts.seat = argv[++i].toLowerCase();
        else if (a === '--context-budget' && i + 1 < argv.length) opts.contextBudget = Number(argv[++i]);
        else if (a === '--max-tokens' && i + 1 < argv.length) opts.maxTokens = Number(argv[++i]);
        else if (a === '--temperature' && i + 1 < argv.length) opts.temperature = Number(argv[++i]);
        else if (a === '--reasoning' && i + 1 < argv.length) opts.reasoning = argv[++i];
        else if (a === '--timeout-ms' && i + 1 < argv.length) opts.timeoutMs = Number(argv[++i]);
        else if (a.startsWith('--')) { console.error('Unknown flag: ' + a); process.exitCode = 2; }
        else opts.inputs.push(a);
    }
    return opts;
}

function safeSlug(s) {
    return String(s || 'seat').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'seat';
}

async function main(argv) {
    const opts = parseArgs(argv);
    if (opts.help || !opts.inputs.length) {
        const header = fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 32).map(l => l.replace(/^\/\/ ?/, '')).join('\n');
        console.log(header);
        if (!opts.help) process.exitCode = 2;
        return;
    }

    const catalogue = opts.catalogue ? loadCatalogue(opts.catalogue) : null;
    const files = collectTranscriptFiles(opts.inputs);
    if (!files.length) {
        console.error('No .jsonl transcripts found.');
        process.exitCode = 1;
        return;
    }

    const jobs = [];
    for (const f of files) {
        const tr = parseTranscript(f);
        for (const s of tr.seats) {
            const p = s.player || {};
            if (p.settings && p.settings.provider === 'rule') continue; // skip built-in rule-based AI
            if (opts.seat) {
                const hay = `${p.id || ''} ${p.name || ''} ${p.model || ''} ${p.civ || ''}`.toLowerCase();
                if (!hay.includes(opts.seat)) continue;
            }
            const cfg = resolveSeatConfig(s, opts, catalogue);
            jobs.push({ tr, seatRec: s, cfg });
        }
    }

    if (!jobs.length) {
        console.error('No matching model seats found in transcript(s).');
        process.exitCode = 1;
        return;
    }

    if (opts.dryRun) {
        console.log(`Dry run: ${jobs.length} seat interview(s) planned across ${files.length} transcript(s):\n`);
        for (const j of jobs) {
            const recon = reconstructSeatConversation(j.tr, j.seatRec, { contextBudget: j.cfg.contextBudget, maxTokens: j.cfg.maxTokens });
            const p = j.seatRec.player;
            console.log(`- ${j.tr.matchId} :: ${p.id} (${p.name || p.model}, ${p.civ}, ${recon.outcome})`);
            console.log(`    endpoint: ${j.cfg.endpoint || '(MISSING — pass --endpoint or --catalogue)'} · model: ${j.cfg.model} · provider: ${j.cfg.provider}`);
            console.log(`    context:  kept ${recon.keptTurns}/${recon.totalTurns} turns (${recon.droppedTurns} dropped), ~${recon.estPromptTokens} est prompt tokens / ${j.cfg.contextBudget} budget`);
        }
        return;
    }

    let completed = 0;
    for (let idx = 0; idx < jobs.length; idx++) {
        const { tr, seatRec, cfg } = jobs[idx];
        const p = seatRec.player;
        const outDir = opts.out ? path.resolve(opts.out) : path.dirname(tr.filePath);
        fs.mkdirSync(outDir, { recursive: true });
        const prefix = `${safeSlug(tr.matchId)}-${safeSlug(p.id)}`;
        const fQ1a = path.join(outDir, `${prefix}-Q1a.md`);
        const fQ1 = path.join(outDir, `${prefix}-Q1.md`);
        const fQ2 = path.join(outDir, `${prefix}-Q2.md`);

        if (!opts.overwrite && fs.existsSync(fQ1) && fs.existsSync(fQ2)) {
            console.log(`[${idx + 1}/${jobs.length}] ${tr.matchId} :: ${p.id} (${p.civ}) — already exists, skipping (use --overwrite to re-run)`);
            completed++;
            continue;
        }
        if (!cfg.endpoint) {
            console.error(`[${idx + 1}/${jobs.length}] ERROR: no endpoint for ${p.name || p.id}. Pass --endpoint <url> or --catalogue <when-agents-rule-models.json>.`);
            process.exitCode = 1;
            continue;
        }

        const outcome = deriveOutcome(seatRec, tr.profile);
        process.stdout.write(`[${idx + 1}/${jobs.length}] ${tr.matchId} :: ${p.id} (${p.name || p.model}, ${p.civ}, ${outcome}) ... `);
        try {
            const res = await interviewSeat(tr, seatRec, cfg, opts);
            fs.writeFileSync(fQ1a, res.q1a.text + '\n', 'utf8');
            fs.writeFileSync(fQ1, res.q1.text + '\n', 'utf8');
            fs.writeFileSync(fQ2, res.q2.text + '\n', 'utf8');
            console.log(`done (Q1a ${(res.q1a.latencyMs / 1000).toFixed(1)}s, Q1 ${(res.q1.latencyMs / 1000).toFixed(1)}s [${res.q1.valid ? 'OK' : 'WARN'}], Q2 ${(res.q2.latencyMs / 1000).toFixed(1)}s [${res.q2.valid ? 'OK' : 'WARN'}])`);
            if (!res.q1.valid) console.error('   Q1 validation warnings: ' + res.q1.errors.join('; '));
            if (!res.q2.valid) console.error('   Q2 validation warnings: ' + res.q2.errors.join('; '));
            completed++;
        } catch (err) {
            console.log('FAILED');
            console.error('   ' + String(err && err.message || err));
            process.exitCode = 1;
        }
    }
    console.log(`\nFinished ${completed}/${jobs.length} library-seat interview(s).`);
}

if (require.main === module) {
    main(process.argv.slice(2)).catch(err => {
        console.error(err);
        process.exitCode = 1;
    });
}

module.exports = {
    loadOpenAIAIManager,
    parseTranscript,
    reconstructSeatConversation,
    resolveSeatConfig,
    interviewSeat,
    main
};
