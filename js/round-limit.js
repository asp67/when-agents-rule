// The round limit (build 1509): a turn-based arena match ends after a set number of rounds,
// the way the Results screen's manual end does: the highest score wins, the transcript is
// saved, and the season keeps it out of the win comparison. It caps what a match costs. It
// is not a way to win: the models are told of two, and not of this one.
//
// Kept out of js/game.js and js/openai-ai.js on purpose. Those two are what the contract
// fingerprint hashes, and a match with a limit is played by the same rules and told the same
// things as one without, up to the round it stops at. Replays end where the recording ends.
var WarRoundLimit = {
    MAX: 999,
    // A whole number of rounds, or null for no limit.
    of(v) {
        const n = Math.floor(Number(v));
        return n >= 1 ? Math.min(n, WarRoundLimit.MAX) : null;
    },

    // The limit of the match being played, read from the setup once, at its first round: what
    // is typed there afterwards is for the next one. null in every other kind of match.
    current(mgr) {
        const game = mgr && mgr.game, ui = game && game.ui;
        if (!mgr || !mgr.turnBased || !game.spectatorMode || !ui || !ui.maxRounds) return null;
        if (mgr._limitOf !== game.arenaSpec) {
            mgr._limitOf = game.arenaSpec;
            const rounds = ui.maxRounds();
            mgr._limit = rounds ? { rounds, skipClosing: ui.skipClosingOn() } : null;
            if (rounds) mgr.noteMatchEvent({ kind: 'roundLimit', rounds, skipClosing: mgr._limit.skipClosing });
        }
        return mgr._limit;
    },

    // After the last round has resolved and before the next one is asked.
    check(mgr) {
        const limit = WarRoundLimit.current(mgr), game = mgr.game;
        if (!limit || mgr._stopped || !game.gameStarted || mgr._roundPhase !== 'ask' || mgr._roundNo < limit.rounds) return false;
        limit.reached = true;
        // Without the closing statements nobody is asked anything any more. A harness seat is
        // then told the match is over by the manager's stop, as after a skipped ending.
        if (limit.skipClosing) mgr.collectFinalWords = () => null;
        try { game.endArenaManually(); }
        finally { if (limit.skipClosing) delete mgr.collectFinalWords; }
        return true;
    },

    // The most requests a match of n rounds sends to library models: one per round and lane,
    // and one closing statement each. A harness on the hub spends its own.
    mostRequests(lanes, n, closing) {
        return lanes.reduce((sum, l) => sum + l * n + (closing ? 1 : 0), 0);
    }
};

(function () {
    if (typeof OpenAIAIManager === 'undefined') return;
    const M = OpenAIAIManager.prototype, played = M.updateTurnBased;
    M.updateTurnBased = function (now, pausing) {
        WarRoundLimit.current(this);
        played.call(this, now, pausing);
        WarRoundLimit.check(this);
    };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WarRoundLimit;
