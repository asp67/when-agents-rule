// Node CommonJS bridge to shared UMD module js/eval/seat-survey-engine.js,
// adding streaming fs/readline transcript loading via js/eval/ledger.js.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const WarEval = require(path.join(__dirname, '..', '..', 'js', 'eval', 'ledger.js'));
const Engine = require(path.join(__dirname, '..', '..', 'js', 'eval', 'seat-survey-engine.js'));

async function loadTranscriptProfile(filePath) {
    const ledger = WarEval.createLedger();
    let matchHeader = null;
    let contractHeader = null;
    const rl = readline.createInterface({ input: fs.createReadStream(filePath, { encoding: 'utf8' }), crlfDelay: Infinity });
    let lineNo = 0;
    for await (const line of rl) {
        if (lineNo < 8 && line.trim()) {
            try {
                const obj = JSON.parse(line);
                if (!matchHeader && obj && (obj.type === 'match' || Array.isArray(obj.players))) matchHeader = obj;
                if (!contractHeader && obj && obj.type === 'contract') contractHeader = obj;
            } catch {}
        }
        lineNo++;
        ledger.addLine(line);
    }
    const profile = ledger.profile();
    profile._file = path.basename(filePath);
    if (matchHeader) {
        profile.match = Object.assign({}, profile.match || {}, {
            matchId: matchHeader.matchId || (profile.match && (profile.match.matchId || profile.match.id)) || null,
            startedAt: matchHeader.startedAt || null,
            build: matchHeader.build || null,
            promptVersion: matchHeader.promptVersion || null,
            mapSeed: matchHeader.mapSeed ?? null,
            difficulty: matchHeader.difficulty || null,
            mapSize: matchHeader.mapSize || null,
            mode: matchHeader.mode || null,
            turnBased: matchHeader.turnBased ?? null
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
            }
        }
    }
    return profile;
}

module.exports = Object.assign({}, Engine, { loadTranscriptProfile });
