// Node CommonJS bridge to shared UMD module js/eval/seat-survey-engine.js,
// adding streaming fs/readline transcript loading via js/eval/ledger.js.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const WarEval = require(path.join(__dirname, '..', '..', 'js', 'eval', 'ledger.js'));
const Engine = require(path.join(__dirname, '..', '..', 'js', 'eval', 'seat-survey-engine.js'));

function parseDurationSec(str) {
    if (typeof str !== 'string') return null;
    const parts = str.trim().split(':').map(Number);
    if (parts.some(n => !Number.isFinite(n))) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
}

async function loadTranscriptProfile(filePath) {
    const ledger = WarEval.createLedger();
    let matchHeader = null;
    let contractHeader = null;
    let resultsLine = null;
    const rl = readline.createInterface({ input: fs.createReadStream(filePath, { encoding: 'utf8' }), crlfDelay: Infinity });
    let lineNo = 0;
    for await (const line of rl) {
        const trimmed = line.trim();
        if (trimmed) {
            if (lineNo < 8) {
                try {
                    const obj = JSON.parse(trimmed);
                    if (!matchHeader && obj && (obj.type === 'match' || Array.isArray(obj.players))) matchHeader = obj;
                    if (!contractHeader && obj && obj.type === 'contract') contractHeader = obj;
                } catch {}
            }
            if (trimmed.includes('"type":"results"') || trimmed.includes('"type": "results"')) {
                try {
                    const obj = JSON.parse(trimmed);
                    if (obj && obj.type === 'results') resultsLine = obj;
                } catch {}
            }
        }
        lineNo++;
        ledger.addLine(line);
    }
    const profile = ledger.profile();
    profile._file = path.basename(filePath);
    if (matchHeader || resultsLine) {
        profile.match = Object.assign({}, profile.match || {}, {
            matchId: (matchHeader && matchHeader.matchId) || (profile.match && (profile.match.matchId || profile.match.id)) || null,
            startedAt: (matchHeader && matchHeader.startedAt) || null,
            build: (matchHeader && matchHeader.build) || (resultsLine && resultsLine.build) || null,
            promptVersion: (matchHeader && matchHeader.promptVersion) || (resultsLine && resultsLine.promptVersion) || null,
            mapSeed: (matchHeader && matchHeader.mapSeed != null) ? matchHeader.mapSeed : ((resultsLine && resultsLine.mapSeed) || null),
            difficulty: (matchHeader && matchHeader.difficulty) || (resultsLine && resultsLine.difficulty) || null,
            mapSize: (matchHeader && matchHeader.mapSize) || null,
            mode: (matchHeader && matchHeader.mode) || null,
            turnBased: (matchHeader && matchHeader.turnBased != null) ? matchHeader.turnBased : null,
            winReason: (resultsLine && resultsLine.outcome) || null,
            duration: (resultsLine && resultsLine.duration) || null,
            durationSec: parseDurationSec(resultsLine && resultsLine.duration)
        });
    }
    if (contractHeader) {
        profile.contract = {
            schema: contractHeader.schema || null,
            rulesId: contractHeader.rulesId || null,
            coreHash: contractHeader.coreHash || null,
            harnessHash: contractHeader.harnessHash || null
        };
    }
    const headerPlayers = matchHeader && Array.isArray(matchHeader.players) ? matchHeader.players : null;
    if (headerPlayers && Array.isArray(profile.seats)) {
        for (const s of profile.seats) {
            const hp = headerPlayers.find(p => (s.id && p.id === s.id) || (s.name && p.name === s.name));
            if (hp) {
                const st = hp.settings || {};
                s.provider = st.provider || hp.provider || s.provider || null;
                if (st.modelVersion) s.modelVersion = st.modelVersion;
                if (st.quantization) s.quantization = st.quantization;
                if (st.servedBy) s.servedBy = st.servedBy;
                if (st.reasoning != null && st.reasoning !== '') s.reasoning = st.reasoning;
                if (st.temperature != null) s.temperature = st.temperature;
                if (st.topP != null) s.topP = st.topP;
                if (st.topK != null) s.topK = st.topK;
                if (st.minP != null) s.minP = st.minP;
                if (st.presencePenalty != null) s.presencePenalty = st.presencePenalty;
                if (st.repetitionPenalty != null) s.repetitionPenalty = st.repetitionPenalty;
                if (st.contextBudget != null) s.contextBudget = st.contextBudget;
                if (st.maxTokens != null) s.maxTokens = st.maxTokens;
                if (st.minimizeTokens != null) s.minimizeTokens = !!st.minimizeTokens;
                if (st.toolFallback != null) s.toolFallback = !!st.toolFallback;
                if (st.lanes != null && st.lanes > 1) s.lanes = st.lanes;
            }
        }
    }
    return profile;
}

module.exports = Object.assign({}, Engine, { loadTranscriptProfile });
