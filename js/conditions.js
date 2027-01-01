// ---------------------------------------------------------------------------
// Match conditions, and the ONE rule for when two results are comparable.
//
// A result belongs to (model x stack x settings), and until now nothing on file could
// show that two results shared the rest: prompt, tools, rules, protocol. Hand-bumped
// versions (build, promptVersion) cover only what someone remembered to bump. So the
// conditions are fingerprinted from what was actually offered and what actually ran:
//
//   coreHash    the simulation sources, LF-normalized, in CORE_FILES order
//   familyHash  one seat's contract without its seat-specific parts (civilization,
//               language): prompt template, tool schemas, limits, history mode, tool
//               fallback, and the harness source that writes every error a model reads
//   rulesId     the ruleset; 'classic@0' until a second ruleset exists
//   protocol    'real-time' or 'turn-based'
//
// Same four => "same declared conditions". Not "an identical match": seeds, opponents
// and sampling still differ, and results must be read as distributions.
// Every consumer (results, analyzer, exports, a future compare page or bench) asks
// comparable() here rather than growing its own rule.
// ---------------------------------------------------------------------------
const WarConditions = {
    SCHEMA: 'war-contract/1',
    RULES_ID: 'classic@0',
    // Files whose code decides what happens in the world, from the one list of them
    // (js/manifest.js). The renderer is not among them: it decides nothing, so a change
    // to how the game LOOKS does not split comparable results.
    get CORE_FILES() { return WarManifest.rules; },
    get HARNESS_FILE() { return WarManifest.harness; },

    lf(text) { return String(text == null ? '' : text).replace(/\r\n/g, '\n'); },
    // JSON with sorted keys, so the same value always hashes the same.
    canon(v) {
        if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
        if (Array.isArray(v)) return '[' + v.map(x => WarConditions.canon(x)).join(',') + ']';
        return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined)
            .map(k => JSON.stringify(k) + ':' + WarConditions.canon(v[k])).join(',') + '}';
    },
    hash(v) { return warSha256(typeof v === 'string' ? v : WarConditions.canon(v)); },
    // Lockstep rounds with different slices are different games: the slice is part of it.
    // So is what the slice means: since b1090 ('max-age') the most the world plays while
    // the seats think, before that a fixed slice played after their moves.
    protocolOf(header) {
        if (!header || !header.turnBased) return 'real-time';
        if (!header.lockstepSliceMs) return 'turn-based';
        return 'turn-based-lockstep-' + (header.lockstepMode === 'max-age' ? 'max-age-' : '') + header.lockstepSliceMs + 'ms';
    },

    // Source text of a file as this page loaded it: the same ?v= the script tag used, so
    // a cached older copy cannot be hashed in its place. null when it cannot be read
    // (file://), which the record then says rather than inventing a value.
    async source(file) {
        try {
            const tag = typeof document !== 'undefined'
                ? [...document.querySelectorAll('script[src]')].find(s => (s.getAttribute('src') || '').split('?')[0] === file) : null;
            const res = await fetch(tag ? tag.getAttribute('src') : file, { cache: 'no-store' });
            return res.ok ? WarConditions.lf(await res.text()) : null;
        } catch (e) { return null; }
    },
    async sourceHashes() {
        const core = await Promise.all(WarConditions.CORE_FILES.map(f => WarConditions.source(f)));
        const harness = await WarConditions.source(WarConditions.HARNESS_FILE);
        return {
            coreHash: core.every(t => t != null) ? warSha256(core.join('\n')) : null,
            harnessHash: harness != null ? warSha256(harness) : null,
        };
    },

    // Declared comparison context. Keep the seed as the paired observation ID,
    // separate from the setup shared across seeds. A rotation of the same
    // configurations among fixed civilization slots preserves the setup.
    experiment(header, contract, scale) {
        const players = (Array.isArray(header.players) ? header.players.filter(Boolean) : []).sort((a,b) => a.seat-b.seat);
        const configs = players.map(p => {
            const s = p.settings;
            if (!s) return null;
            // Do not fingerprint mutable display names or measured preflight speed.
            const { provider, servedBy, language, maxTokens, contextBudget, minimizeTokens,
                toolFallback, harnessExternal, harness, extraBody, maxCommands, temperature,
                topP, reasoningEffort, parallelism } = s;
            return WarConditions.hash({model:p.model, provider, servedBy, language, maxTokens,
                contextBudget, minimizeTokens, toolFallback, harnessExternal, harness,
                extraBody, maxCommands, temperature, topP, reasoningEffort, parallelism});
        });
        const { difficulty, mapSize, spawnLayout, mode, roundTimeoutMs, simSpeed,
            normalSimSpeed, wonderRequired, wonderPace, promptVersion, preset, finalWordCarry } = header;
        // The rule-based seats' levels, only when one is not classic: a result against an
        // easy bot is not one against a hard bot, and every earlier setup keeps its id.
        const levels = players.map(p => p.model === 'ki' ? p.level || 'classic' : null);
        const setup = { schema:'war-experiment/1', scale, protocol:WarConditions.protocolOf(header),
            rules:contract.rulesId, core:contract.coreHash, harness:contract.harnessHash,
            difficulty, mapSize, spawnLayout, mode, roundTimeoutMs, simSpeed, normalSimSpeed,
            wonderRequired, wonderPace, promptVersion, preset,
            finalWordCarry: finalWordCarry || undefined,   // b1590; unset leaves the hash as it was
            layout:players.map(p => p.civ || p.civilization || null),
            configs:configs.slice().sort(), families:contract.seats.map(s=>s?.familyHash).sort(),
            ...(levels.some(l => l && l !== 'classic') ? { levels:levels.slice().sort() } : {}) };
        return Object.freeze({schema:setup.schema, scale, setupId:WarConditions.hash(setup),
            seed:header.mapSeed ?? null, configs:Object.freeze(configs),
            missing:configs.filter(c => !c).length});
    },

    // One seat's conditions, from the header and the contract record. null parts stay
    // null, and a seat with any null part is comparable with nothing.
    seat(header, contract, playerId) {
        const s = contract && Array.isArray(contract.seats) && contract.seats.find(x => x && x.playerId === playerId);
        if (!s) return null;
        const experiment = contract.experiment;
        if (experiment && (experiment.schema !== 'war-experiment/1' || !header ||
                WarConditions.experiment(header,contract,experiment.scale).setupId !== experiment.setupId ||
                experiment.seed !== (header.mapSeed ?? null))) return null;
        return { ...(experiment ? { setupId:experiment.setupId } : {}),
                 coreHash: contract.coreHash || null, familyHash: s.familyHash || null,
                 rulesId: contract.rulesId || null, protocol: WarConditions.protocolOf(header) };
    },
    complete(c) { return !!(c && c.coreHash && c.familyHash && c.rulesId && c.protocol); },
    // A short, stable name for a set of conditions: 12 hex characters.
    id(c) { return WarConditions.complete(c) ? WarConditions.hash(c).slice(0, 12) : null; },
    comparable(a, b) {
        return WarConditions.complete(a) && WarConditions.complete(b)
            && a.coreHash === b.coreHash && a.familyHash === b.familyHash
            && a.rulesId === b.rulesId && a.protocol === b.protocol && a.setupId === b.setupId;
    },
};
