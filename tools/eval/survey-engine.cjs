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
    let headerPlayers = null;
    const rl = readline.createInterface({ input: fs.createReadStream(filePath, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const line of rl) {
        if (!headerPlayers && line.trim()) {
            try {
                const h = JSON.parse(line);
                if (h && Array.isArray(h.players)) headerPlayers = h.players;
            } catch {}
        }
        ledger.addLine(line);
    }
    const profile = ledger.profile();
    profile._file = path.basename(filePath);
    if (headerPlayers && Array.isArray(profile.seats)) {
        for (const s of profile.seats) {
            const hp = headerPlayers.find(p => (s.id && p.id === s.id) || (s.name && p.name === s.name));
            if (hp) s.provider = (hp.settings && hp.settings.provider) || hp.provider || s.provider || null;
        }
    }
    return profile;
}

module.exports = Object.assign({}, Engine, { loadTranscriptProfile });
