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
        WarRoundLimit.end(mgr);
        return true;
    },

    end(mgr) {
        const limit = mgr._limit, game = mgr.game;
        // Without the closing statements nobody is asked anything any more. A harness seat is
        // then told the match is over by the manager's stop, as after a skipped ending.
        // That holds until the match is over, however it ends after a failed try.
        const words = mgr.collectFinalWords, fail = e => WarRoundLimit.failed(mgr, e);
        mgr.collectFinalWords = limit.skipClosing ? () => null : (...args) => WarRoundLimit.watched(words.apply(mgr, args), fail);
        try {
            game.endArenaManually();
            delete mgr.collectFinalWords;
            // The way out of the wait for the closing statements draws the results as well.
            const skip = game._skipFinalWords;
            if (skip) game._skipFinalWords = () => { try { skip(); } catch (e) { fail(e); } };
        } catch (e) {
            if (!limit.skipClosing) delete mgr.collectFinalWords;
            fail(e);
        }
    },

    // The closing statements as Game.endArena waits for them, with what breaks after them heard.
    watched(asked, fail) {
        if (!asked || typeof asked.then !== 'function') return asked;
        return { then: (...f) => asked.then(...f),
            catch: f => { const settled = asked.catch(f); return { then: finish => settled.then(finish).catch(fail) }; } };
    },

    // What is still out is cut. Once play has stopped the ending cannot be tried again
    // (Game.endArena runs once), so the viewer is told at once.
    failed(mgr, e) {
        mgr._limit.error = e;
        console.error('[round limit] the match did not end', e);
        for (const c of mgr.aiControllers || []) try { mgr.abortLanes(c, 'round limit reached'); } catch (_) { /* the next seat */ }
        if (!mgr.game.gameStarted) WarRoundLimit.tell(mgr);
    },

    // Said once, and from then on true of the closing statements too.
    tell(mgr) {
        const limit = mgr._limit, ui = mgr.game.ui;
        if (limit.told) return;
        limit.told = true;
        mgr.collectFinalWords = () => null;
        // On the page's own notice, until it is clicked: the game screen's lasts three seconds,
        // and is off the screen once a broken ending has taken the match's own down.
        const el = typeof document !== 'undefined' && document.getElementById && document.getElementById('appNotice');
        if (el) {
            clearTimeout(ui && ui._noticeTimer);
            el.className = 'app-notice is-error';
            el.setAttribute('role', 'alert');
            el.textContent = '⚠️ ' + t('ar.limitEndFailed');
            el.hidden = false;
            el.onclick = () => { el.hidden = true; };
        } else if (ui && ui.showErrorMessage) ui.showErrorMessage(t('ar.limitEndFailed'));
    },

    // Second barrier: the last round is over, so nothing is asked any more, even if ending
    // the match failed. The ending is tried again a few times, then the viewer is told once.
    TRIES: 3,
    hold(mgr, now) {
        const limit = WarRoundLimit.current(mgr), game = mgr.game;
        if (!limit || !limit.reached) return false;
        if (mgr._stopped || !game.gameStarted || limit.told) return true;
        if (limit.nextTry == null) { limit.nextTry = now + 1500; limit.tries = 1; return true; }
        if (now < limit.nextTry) return true;
        if (limit.tries < WarRoundLimit.TRIES) {
            limit.tries++; limit.nextTry = now + 1500;
            WarRoundLimit.end(mgr);
        } else WarRoundLimit.tell(mgr);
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
        if (WarRoundLimit.hold(this, now)) return;
        played.call(this, now, pausing);
        WarRoundLimit.check(this);
    };
    const asked = M.startTurn;
    M.startTurn = function (...args) {
        const limit = WarRoundLimit.current(this);
        if (limit && (limit.reached || this._roundNo > limit.rounds)) return;
        return asked.apply(this, args);
    };
    // Every attempt at a turn's request asks for its time limit right before it is sent: also
    // the repeat after a rate limit or a refused parameter, and a request that was still
    // waiting for its sign-in when the last round closed. The closing statements ask the same
    // way and are let through; whether they are asked at all is settled above.
    const time = M.requestAbortMs, closingTime = M.finalWordTimeoutMs;
    let closing = false;
    M.requestAbortMs = function () {
        // Also once a match with a limit has ended in any other way: by a win, or by hand.
        if (!closing && this._limit && (this._limit.reached || this._stopped)) throw new Error('the match is over or its round limit was reached: this request was not sent');
        return time.call(this);
    };
    M.finalWordTimeoutMs = function () {
        closing = true;
        try { return closingTime.call(this); } finally { closing = false; }
    };
    // A seat that is out is asked for its closing statement at once, long before the limit, and
    // again as the match ends if it was not. Skipped means neither. For a harness on the hub that
    // message is also how it hears that the match is over, so it is told that instead, and once:
    // marked as asked, the manager's stop does not repeat it. With the questionnaire on it keeps
    // the message, because the questionnaire comes to it behind that.
    const word = M.askFinalWord;
    M.askFinalWord = function (controller, kind, ...rest) {
        const limit = WarRoundLimit.current(this), model = controller && controller.model;
        const out = kind === 'defeated' || (controller && this.isControllerDefeated(controller));
        const hub = !!model && OpenAIAIManager.resolveProvider(model) === 'mcp';
        // ...nor where its words go into its next match (b1590): a seat that is out early has the
        // most to take along.
        const carried = !hub && !!this.carrySeries(model) && !!(this.game.seriesNextOpts && this.game.seriesNextOpts());
        if (!limit || !limit.skipClosing || !out || carried || (hub && this.postMatchSurveyActive())) return word.call(this, controller, kind, ...rest);
        if (hub && model.mcpToken && !controller._finalWordAsked) {
            const next = this.game.seriesNextOpts ? this.game.seriesNextOpts() : null;
            try { this.mcpLink(model.endpoint).over(model.mcpToken, { defeated: true }, next); controller._finalWordAsked = true; }
            catch (e) { /* the hub is gone: nothing waits on it */ }
        }
        return Promise.resolve(null);
    };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WarRoundLimit;
