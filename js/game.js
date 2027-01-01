// Main game controller
class Game {
    constructor() {
        this.player = {
            units: [],
            buildings: [],
            resources: new ResourceManager(),
            civilization: 'egyptian',
            age: 'stone',
            techCostMultiplier: 1,
            buildingHealthMultiplier: 1,
            researchedTechs: {},  // Track which techs have been researched (one-time purchase)
            workerHarvestBonus: 1.0,
            trainSpeedBonus: 1.0,
            miningBonus: 1.0,
            healthBonus: 1.0,
            attackBonus: 1.0,
            workerSpeedBonus: 1.0,
            workerBuildSpeedBonus: 1.0,
            unlockedBuildings: {},  // Buildings unlocked by techs
            unlockedUnits: {},       // Units unlocked by techs
            currentResearch: null,   // { techId, building, progress, duration }
            currentAgeUpgrade: null  // { targetAge, progress, duration }
        };
        this.aiManager = null;
        this.openAIAIManager = null; // OpenAI-powered AI controller
        this.renderer = null;
        this.inputManager = null;
        this.terrain = null;
        this.ui = null;
        this.gameStarted = false;
        this.spectatorMode = false; // True when human is spectating AI vs AI
        this.wonderTimer = 0;
        this.wonderHeld = false;
        // Game time per wall-clock second: 1 | 1.5 | 2. See simBudget — clamped back to
        // 1 while a Wonder stands, because speeding the sim shrinks the number of
        // DECISIONS a seat gets inside that countdown even though the countdown itself
        // scales correctly.
        this.simSpeed = Game.NORMAL_SIM_SPEED;   // b1020: the old 2x, now labelled 1x
        // 'running' | 'pausing' | 'paused'. Pause is NOT speed zero: a request already
        // sent cannot be unsent, so pressing pause asks to stop and the world keeps
        // turning until every answer in flight has landed and been applied. Freezing on
        // the press would throw those moves away, and the model would never learn that
        // the turn it spent was discarded.
        this.pauseState = 'running';
        // Seconds a finished Wonder must be HELD to win. Long enough that rivals get a
        // real window to march over and destroy it (a Wonder is an existential threat).
        this.wonderRequired = 600;
        // Game seconds per countdown second (b1021): the countdown counts seconds at the
        // 1x pace, so 600 of them are ten real minutes at 1x and twenty at 1/2x.
        this.wonderPace = Game.NORMAL_SIM_SPEED;
        // Exploration bitmap resolution: 42×42 cells (~19 units each), summarised
        // for the models as a 7×7 tile grid of 6×6 cells per tile (see
        // markExploration / explorationSummary).
        this.EXPLORE_GRID = 42;
        this.EXPLORE_TILES = 7;   // both set per match by applyMapSize (b1057)
        this.gameSpeed = 1;
        this.lastFrameTime = 0;
        this.clock = Game.newClock();
    }

    // ---- The match clock ----------------------------------------------------------
    // Every gameplay timer reads simMs: simulated time, advanced by simulateStep itself,
    // so it runs faster at 2x, stands still on a pause, and cannot depend on the frame
    // rate or on anything that is not the simulation. stepNo counts those steps.
    //
    // matchMs is real match time with pauses left out -- the clock a model lives on,
    // since it answers in real seconds. Durations reported TO a model are converted
    // back to it (realSecsSince). `rates` records how fast simMs ran against matchMs,
    // one entry per change (a speed change, a Wonder's 1x clamp, a pause), which is
    // all that conversion needs.
    static newClock() { return { stepNo: 0, simMs: 0, matchMs: 0, rates: [{ sim: 0, match: 0, rate: 1 }] }; }
    simNow() { return this.clock.simMs; }
    // Simulated ms per real ms right now: 0 paused, 1 while a Wonder stands, else speed.
    simRate() {
        if (this.pauseState === 'paused') return 0;
        // Lockstep, with the round's slice played: the world waits for the models, and so
        // does the match clock -- thinking past the slice is no time in the world.
        if (this.lockstepFrozen()) return 0;
        return this.effectiveSimSpeed();
    }
    // A tempo change, noted where the stepped world stands (lockstep: no part-steps).
    noteSimRate(rate) {
        const c = this.clock;
        if (rate !== c.rates[c.rates.length - 1].rate) c.rates.push({ sim: c.simMs, match: c.matchMs, rate });
    }
    // Once per tick, with the real time that tick covers.
    advanceMatchClock(wallMs) {
        const rate = this.simRate(), c = this.clock;
        if (!(rate > 0) || !(wallMs > 0)) return;
        // Simulated time budgeted so far includes what the accumulator holds but has not
        // stepped yet; that is the point on the sim timeline this moment corresponds to.
        if (rate !== c.rates[c.rates.length - 1].rate) c.rates.push({ sim: c.simMs + (this._simAccumulator || 0), match: c.matchMs, rate });
        c.matchMs += wallMs;
    }
    // The real (match) time at which the simulation stood at `simStamp`.
    matchMsAt(simStamp) {
        const r = this.clock.rates;
        let i = r.length - 1;
        while (i > 0 && r[i].sim > simStamp) i--;
        return r[i].match + (simStamp - r[i].sim) / r[i].rate;
    }
    // Real seconds since a sim-time stamp, for text a model reads.
    realSecsSince(simStamp) { return (this.clock.matchMs - this.matchMsAt(simStamp)) / 1000; }

    // ---- Random draws -------------------------------------------------------------
    // Every random choice a rule makes, keyed (js/simulation/rng.js): the value depends
    // on the match seed, WHO drew (the seat), WHAT for (the purpose) and which draw of
    // that pair it is -- never on how many draws anything else made first. `who` is a
    // unit, a building or an owner.
    rand(who, purpose) {
        if (!this._rng) this._rng = WarRng.keyed(this.mapSeed);
        return WarRng.draw(this._rng, this.rngOwnerKey(who) + ':' + purpose);
    }
    // Seats, not player ids: ids are still random until they are seeded (review #6
    // step 5), and a key must mean the same seat in every run of the match.
    rngOwnerKey(who) {
        if (!who) return 'world';
        const owner = (who === this.player || who.units) ? who : this.getOwner(who);
        if (!owner) return 'world';
        if (owner === this.player) return 'p';
        return owner.seat != null ? 's' + owner.seat : 'id:' + owner.id;
    }

    init() {
        this.sound = new WarAudio(this);
        this.ui = new UIManager(this);
        const container = document.getElementById('gameCanvas');
        this.renderer = new EngineRenderer(container); // the in-house engine (M6: only renderer)
        this.renderer.game = this; // back-reference (used for civ-aware placement/preview)
        this.terrain = new TerrainManager(this.renderer.scene, 800); // Quadrupled map size
        this.renderer.setTerrain(this.terrain);
        this.inputManager = new InputManager(this.renderer, this);
        this.aiManager = new AIManager(this);
        this.fogOfWar = null;

        // Start screen — unless we just cancelled a game and should land back on a
        // specific menu (set in confirmCancelGame before the reload).
        let returnTo = null;
        try { returnTo = sessionStorage.getItem('altertum_return'); sessionStorage.removeItem('altertum_return'); } catch (e) {}
        if (returnTo === 'arena') {
            this.ui.showStartScreen();
            this.ui.showArenaSetup();
        } else if (returnTo === 'mode') {
            this.ui.showStartScreen();
            this.ui.showGameModeSelection();
        } else {
            this.ui.showStartScreen();
        }
    }

    // Stop the current game (with confirmation). Arena: end the match and hand
    // off to the evaluation screen (winner by power score, like a manual end) —
    // the summary's own buttons lead on to a new arena or the menu from there.
    // Campaign: reload back to the former menu as before.
    cancelGame() {
        if (!this.gameStarted) return;
        const inArena = !!this.spectatorMode;
        this.ui.showConfirm(
            inArena ? t('dlg.quitArena') : t('dlg.quitNormal'),
            () => inArena ? this.endArenaManually() : this.confirmCancelGame(),
            { title: t('dlg.quitTitle'), confirmLabel: t('dlg.quitConfirm'), cancelLabel: t('dlg.keepPlaying') }
        );
    }

    // Results button: a LIVE snapshot of the standings in the summary layout.
    // Nothing stops — the match and the LLM pipeline keep running.
    //
    // A toggle, like Auto beside it: the same button that opened it closes it. It
    // used to be one-way, with a Back button inside the card doing the returning —
    // two controls for one piece of state, and the way out was somewhere other than
    // the way in.
    toggleArenaSnapshot() {
        if (!this.gameStarted || !this.spectatorMode) return;
        const el = document.getElementById('arenaSummaryScreen');
        if (el && el.classList.contains('snapshot') && el.classList.contains('active')) {
            this.ui.closeArenaSnapshot();
        } else {
            this.ui.resetChartCache();   // rebuild the graph once on entry
            this.ui.showArenaSummary(null, 'snapshot', { snapshot: true });
        }
    }

    confirmCancelGame() {
        // Halt the loop immediately, then do a full, clean reset via reload and
        // route back to the appropriate menu on the next load.
        this.gameStarted = false;
        if (this.ui && this.ui.teardownSpectatorUI) this.ui.teardownSpectatorUI();
        try { sessionStorage.setItem('altertum_return', this._showcaseCivilization ? 'start' : (this.spectatorMode ? 'arena' : 'mode')); } catch (e) {}
        this.reloadToMenu();
    }

    showCampaignSetup() {
        this.ui.showCampaignSetup();
    }

    // The setup screen's Start button — dispatch to the right starter by mode.
    startFromSetup() {
        if (this.ui._setupMode === 'campaign') return this.startCampaignFromSetup();
        return this.startArenaFromSetup();
    }

    showGameModeSelection() {
        this.ui.showGameModeSelection();
    }

    showTutorial() {
        this.ui.showTutorial();
    }

    showStartScreen() {
        this.ui.showStartScreen();
    }

    showArenaSetup() {
        this.ui.showArenaSetup();
    }

    // Start a Campaign (single-player) game from the setup screen: the human plays
    // the chosen civ against 1–5 opponents, each controlled by a model or the
    // rule-based AI. Opponents whose endpoints are unreachable fall back to
    // rule-based automatically (see OpenAIAIManager.demoteToRuleBased).
    startCampaignFromSetup() {
        const setup = this.ui.collectCampaignSetup();
        this.spectatorMode = false;
        this.player.civilization = setup.playerCiv;
        this.startGame('campaign', setup.opponents.length, setup.opponents);
    }

    // Start Arena from setup screen with per-player configuration
    // Starting an arena is a long sequence with exactly one thing catching failures:
    // nothing. showScreen('gameScreen') runs near the top, so the normal PLAYER hud is
    // on screen from that moment, and the two lines that hide it -- along with
    // setupSpectatorUI and the game loop -- are thousands of characters further down.
    // Anything that throws in between leaves a game that is "started", showing the
    // wrong interface, with no loop and no message. And because this is async and the
    // caller does not catch, it is a silent unhandled rejection: from the outside the
    // Start button simply stops working.
    //
    // Reported from a second machine on the LAN, where the library is empty and the
    // origin is not localhost -- both things this box never exercises. Whatever the
    // specific cause turns out to be, a half-started arena that says nothing is its own
    // bug, and it is the reason the report reads "then nothing happens".
    async startArenaFromSetup(spec = null) {
        if (this._arenaStarting) return;
        // From the arena setup (no spec: not a replay, Quick Match or preset), every seat
        // must show a green dot first (js/mcp-ui.js, docs/MCP-ARENA.md): a library seat
        // whose tool check passed, a rule-based seat, an MCP seat whose harness joined.
        if (!spec && this.ui && typeof this.ui.arenaStartBlocked === 'function') {
            const blocked = this.ui.arenaStartBlocked();
            if (blocked.length) { this.ui.showErrorMessage(t('ar.startBlocked', { seats: blocked.join(', ') })); return; }
            // Turn-based is an MCP seat's default, set as the seat is chosen; the arena
            // starts as it is set (asp67, 6 Dec: an MCP seat in real time).
        }
        this._arenaStarting = true;
        const cover=document.createElement('div');
        cover.className='arena-loading';cover.setAttribute('role','status');
        const crest=document.createElement('img');crest.src='favicon.svg';crest.alt='';
        const label=document.createElement('p');label.textContent=t('ar.loadingWorld');
        cover.append(crest,label);document.body.appendChild(cover);
        this._arenaCover=cover;
        try {
            // Let the opaque cover paint before synchronous terrain generation. Two frames,
            // or not at all if the browser draws none (Game.nextFrame).
            if (await Game.nextFrame()) await Game.nextFrame();
            return await this._startArenaFromSetup(spec);
        } catch (e) {
            console.error('[arena] start failed', e);
            this.gameStarted = false;
            this.spectatorMode = false;
            // Its MCP seats stay joined for the next try (6 Dec): not told the match is over.
            if (this.openAIAIManager && this.openAIAIManager.stop) {
                try { this.openAIAIManager.stop(null, { startFailed: true }); } catch (_) {}
            }
            const msg = (e && (e.message || e.toString())) || 'unknown error';
            if (this.ui) {
                this.ui.showArenaSetup();
                if (this.ui.showErrorMessage) this.ui.showErrorMessage(t('ar.startFailed', { msg }));
                else alert(t('ar.startFailed', { msg }));
            }
            return null;
        } finally {
            cover.remove();
            this._arenaCover = null;
            this._arenaStarting = false;
        }
    }

    async waitForArenaScene() {
        const renderer=this.renderer,started=performance.now();
        let frame=renderer._completedFrames || 0,stable=0;
        while(stable<3) {
            // No frame in a second: the browser is drawing nothing, so there is no scene to settle.
            if(!await Game.nextFrame(1000))return;
            if(performance.now()-started>15000) throw new Error('Scene preparation timed out.');
            if((renderer._completedFrames || 0)===frame)continue;
            frame=renderer._completedFrames;
            stable=renderer.grassStats?.uploaded>0?0:stable+1;
        }
    }

    // `spec` (Quick match, Rematch) is a match given whole: seats, seed, difficulty and
    // tempo. It is played as given and never written over the saved arena setup, so the
    // next ordinary match is still the one the user configured. Without one, the setup
    // screen decides, as before.
    async _startArenaFromSetup(spec = null) {
        const setup = spec ? JSON.parse(JSON.stringify(spec.setup)) : this.ui.collectArenaSetup();

        // Validate: every LLM slot must point at a model with an endpoint.
        for (let i = 0; i < setup.length; i++) {
            if (setup[i].type === 'llm' && !(setup[i].connection && setup[i].connection.endpoint)) {
                this.ui.showErrorMessage(t('ar.slotNeedsModel', { n: i + 1 }));
                return;
            }
        }

        this.spectatorMode = true;
        // Carry over the simulation speed chosen in the previous arena match (across series
        // rounds, rematches, or consecutive arena runs). Never start a new match paused.
        const validSpeed = v => [1, 1.5, 2, 4].includes(Number(v)) ? Number(v) : null;
        let savedSpeed = null;
        try { savedSpeed = typeof localStorage !== 'undefined' ? validSpeed(localStorage.getItem('war.arenaSimSpeed')) : null; } catch (e) { /* private window */ }
        const carriedSpeed = validSpeed(spec && spec.simSpeed) || validSpeed(this._lastArenaSimSpeed) || savedSpeed || Game.NORMAL_SIM_SPEED;
        this.setSimSpeed(carriedSpeed);
        // The Wonder's pace is a rule, not a tempo (b1021): a countdown second is always
        // a second at the 1x pace, whatever speed the match starts at. From b1236 to
        // b1261 it took the carried speed, so a match started at 2x needed twenty real
        // minutes and one started at 1/2x and set to 1x needed five.
        this.wonderPace = Game.NORMAL_SIM_SPEED;
        this.pauseState = 'running';
        if (this.ui) {
            this.ui._simSpeedWarned = (carriedSpeed !== Game.NORMAL_SIM_SPEED);
            if (typeof this.ui.updateSimSpeedButton === 'function') this.ui.updateSimSpeedButton();
        }
        this.ui.showScreen('gameScreen');
        this.gameStarted = false;
        // The visible game container can now be measured beneath the overlay.
        const width=this.renderer.container.clientWidth,height=this.renderer.container.clientHeight;
        if(width>0 && height>0)this.renderer.setSize(width,height);

        // Clear scene
        this.renderer.clearScene();

        // Reset player resources (still needed for UI, even in spectator mode)
        this.player.resources = new ResourceManager(() => {
            if (this.ui) this.ui.refreshActiveMenu();
        });
        this.player.units = [];
        this.player.buildings = [];
        this.player.pendingBuildings = [];
        this.player.age = 'stone';
        this.player.researchedTechs = {};
        this.player.unlockedBuildings = {};
        this.player.unlockedUnits = {};
        this.player.currentResearch = null;
        this.player.currentAgeUpgrade = null;
        this.player.seat = 0; // the human always wears team badge 0 (charcoal)
        this.player.workerHarvestBonus = 1.0;
        this.player.trainSpeedBonus = 1.0;
        this.player.miningBonus = 1.0;
        this.player.healthBonus = 1.0;
        this.player.healPowerBonus = 0;       // tech bonuses held on the owner: a new match starts without them
        this.player.rangedBuildingBonus = 0;
        this.player.attackBonus = 1.0;
        this.player.workerSpeedBonus = 1.0;
        this.player.workerBuildSpeedBonus = 1.0;
        this.player.techCostMultiplier = 1;
        this.player.buildingHealthMultiplier = 1;

        // Calculate spawn positions (one per arena participant, 2–4)
        const mapSize = this.applyMapSize((spec && spec.mapSize) || (this.ui.setupMapSize && this.ui.setupMapSize()));
        const numPlayers = setup.length;
        // Filled once the map seed is known (b1076): the layout is drawn from it.
        const spawnPositions = [];

        // Regenerate the map FIRST (with the chosen difficulty) so resource counts
        // reflect it and the per-TC clearResourcesNear below acts on fresh nodes.
        this.difficulty = (spec && spec.difficulty) || (typeof localStorage !== 'undefined' && localStorage.getItem('difficulty')) || 'easy';
        this.terrain.difficulty = this.difficulty;
        // Blank means "pick one for me", NOT "run unseeded". Terrain falls through to
        // Math.random when seed is null, so a blank field used to produce a layout that
        // could never be played again — and the transcript recorded null, which answered
        // "did you type a seed" rather than "what map was this". Mint one instead: every
        // match is reproducible and every transcript carries the seed that made it.
        const incomingSeries = (spec && spec.series && spec.series.total > 1) ? spec.series : null;
        const freshSeriesTotal = (!spec && this.ui && typeof this.ui.setupSeriesCount === 'function') ? this.ui.setupSeriesCount() : 1;
        const lockedSeed = incomingSeries ? (incomingSeries.schedule?.[incomingSeries.round - 1]?.mapSeed ?? incomingSeries.seed)
            : ((spec && spec.seed) || (this.ui.setupSeed && this.ui.setupSeed()) || Game.mintSeed());
        this.terrain.seed = lockedSeed;
        this.mapSeed = this.terrain.seed;
        if (incomingSeries) {
            this.arenaSeries = incomingSeries;
        } else if (freshSeriesTotal > 1) {
            const stamped = setup.map((s, i) => Object.assign({}, JSON.parse(JSON.stringify(s)), {
                seriesKey: typeof UIManager !== 'undefined' && UIManager.seriesKeyOf ? UIManager.seriesKeyOf(s, i) : ('seat:' + i)
            }));
            this.arenaSeries = {
                id: 'series-' + Date.now(),
                seed: lockedSeed,
                // Freeze the plan after minting the root seed, before any match runs.
                schedule: this.ui.setupSeriesSchedule?.(lockedSeed),
                total: freshSeriesTotal,
                round: 1,
                baseSetup: stamped,
                matches: [],
                stopped: false,
                autoAdvance: true
            };
            setup.forEach((s, i) => { s.seriesKey = stamped[i].seriesKey; });
        } else {
            this.arenaSeries = null;
        }
        const badgeEl = typeof document !== 'undefined' ? document.getElementById('arenaSeriesBadge') : null;
        if (badgeEl) {
            if (this.arenaSeries) {
                const lbl = typeof t === 'function' ? t('series.badgeLabel') : 'Match';
                badgeEl.innerHTML = `<span class="sb-series-lbl">${lbl}</span><span class="sb-series-num">${this.arenaSeries.round} / ${this.arenaSeries.total}</span>`;
                badgeEl.style.display = '';
            } else {
                badgeEl.style.display = 'none';
                badgeEl.innerHTML = '';
            }
        }
        // Continuing an MCP series match: notify the hub before turns begin so each
        // connected harness stays joined and receives fresh Turn 1 rules + new civ.
        if (incomingSeries && incomingSeries.round > 1 && typeof WarMcpLink === 'function') {
            setup.forEach((slot, i) => {
                const c = slot && slot.type === 'llm' ? slot.connection : null;
                if (!c || c.provider !== 'mcp' || !c.mcpToken) return;
                try {
                    const link = WarMcpLink.shared(String(c.endpoint || 'http://127.0.0.1:8765'));
                    if (typeof link.prepareNextMatch === 'function') {
                        link.prepareNextMatch(c.mcpToken, i + 1, incomingSeries.round, incomingSeries.total, slot.civ);
                    }
                } catch (e) { /* hub unavailable */ }
            });
        }
        // WAR Platform's jittered layout and every seat's identical home (b1076, see
        // TerrainManager.arenaSpawns / homeDiscs). Stone and gold follow each seat's
        // offset (scatterShifted), so they stay identical too.
        spawnPositions.push(...TerrainManager.arenaSpawns(this.terrain.seed, numPlayers, mapSize));
        this.terrain.jitteredSpawns = true;
        // What this match IS, kept so Rematch can play it again -- same seats, same map,
        // same tempo. The harness reads the round mode from here rather than from the
        // setup screen, which a Quick match does not use.
        this.arenaSpec = {
            setup: JSON.parse(JSON.stringify(setup)),
            seed: this.terrain.seed,
            difficulty: this.difficulty,
            mapSize,
            turnBased: spec ? !!spec.turnBased : !!(this.ui.turnBasedEnabled && this.ui.turnBasedEnabled()),
            // World milliseconds per round, or null: lockstep is an option of turn-based.
            lockstepSliceMs: Game.lockstepSliceMs(spec ? spec.lockstepSliceMs : (this.ui.lockstepSliceMs && this.ui.lockstepSliceMs())),
            roundTimeoutMs: (spec && spec.roundTimeoutMs) || (this.ui.roundTimeoutMs ? this.ui.roundTimeoutMs() : null),
            preset: (spec && spec.preset) || null
        };
        // The lineup card, on the cover while the map is built. One frame is yielded so
        // it paints before terrain generation blocks the thread.
        if (this._arenaCover && this.ui.renderArenaLineup) {
            this.ui.renderArenaLineup(this._arenaCover, setup, null, this.arenaSpec);
            if (await Game.nextFrame()) await Game.nextFrame();
        }
        // Stone and gold are laid out ROTATIONALLY around the Town Centers, so the
        // generator needs the spawns before it runs (they are already computed above).
        this.terrain.spawns = spawnPositions;
        this._battles = []; // fresh match, no carried-over engagements
        this.resetTimeline();  // ...and a fresh graph
        // Lockstep needs a round to freeze the world between, and rounds need a model
        // seat: an all-rule-based match simply runs.
        if (this.arenaSpec.turnBased && this.arenaSpec.lockstepSliceMs && setup.some(s => s.type === 'llm')) {
            this._lockstep = { sliceMs: this.arenaSpec.lockstepSliceMs, budget: 0 };   // frozen until round one has run
        } else this.arenaSpec.lockstepSliceMs = null;
        this.terrain.generateTerrain();
        this.renderer.setTerrain(this.terrain);

        // Create AI players based on setup
        this.aiManager.resetSeats();
        for (let i = 0; i < numPlayers; i++) {
            // A rule-based seat plays the anchor style and the level its slot names
            // (AI_PROFILES, AI_LEVEL_IDS); a model's seat is classic, should it be demoted.
            const ai = this.aiManager.addAIPlayer(setup[i].civ, setup[i].type === 'ki' ? setup[i].level : undefined, setup[i].type === 'ki' ? setup[i].profile : undefined);
            ai.seat = i; // arena slot order → team badge (must be set BEFORE any create*)
            const spawn = spawnPositions[i];

            // Create town center
            const townCenter = createBuilding('town_center', spawn.x, spawn.z, ai.id, ai.civilization, { age: ai.age });
            if (townCenter) {
                // Clear any resource node sitting on/under the TC so harvesters don't
                // insta-drop (start TCs are placed at fixed spawns without a check).
                if (this.terrain) this.terrain.clearResourcesNear(spawn.x, spawn.z, this.resourceClearance('town_center') + 3);
                ai.buildings.push(townCenter);
                this.renderer.addBuilding(townCenter);
            }

            // Create initial workers
            for (let w = 0; w < 3; w++) {
                const worker = createUnit('worker', spawn.x + (this.rand(ai, 'start-workers') - 0.5) * 10, spawn.z + (this.rand(ai, 'start-workers') - 0.5) * 10, ai.id, ai.civilization, 'stone');
                if (worker) {
                    ai.units.push(worker);
                    this.renderer.addUnit(worker);
                }
            }
            // The people standing there, counted now (b1264), as the campaign's start
            // does: a model's opening state is built before the first step derives it,
            // and read population 0 beside three workers.
            ai.resources.updatePopulation(Game.populationOf(ai.units));

            // Apply civ bonus
            const civ = getCivilization(ai.civilization);
            if (civ.bonus && civ.bonus.effect) {
                civ.bonus.effect(ai);
            }
        }

        // Setup OpenAI controllers for LLM players. Stop any prior manager first so
        // a previous match's in-flight requests can't bleed into this one.
        if (this.openAIAIManager) this.openAIAIManager.stop();
        this.openAIAIManager = new OpenAIAIManager(this);
        await this.openAIAIManager.initFromSetup(setup);
        // Again from the transcript header, now that each server has said what it is:
        // the card shows what the record says.
        if (this._arenaCover && this.ui.renderArenaLineup) {
            const rec = this.openAIAIManager.transcripts;
            this.ui.renderArenaLineup(this._arenaCover, setup, rec && rec.matchMeta, this.arenaSpec);
        }

        // Mark LLM-controlled AI players
        for (let i = 0; i < setup.length; i++) {
            if (setup[i].type === 'llm') {
                const ai = this.aiManager.aiPlayers[i];
                this.aiManager.markAsOpenAIControlled(ai.id);
            }
        }

        // Setup fog of war (natural fog for spectator mode, entities always visible)
        if (this.fogOfWar) this.fogOfWar.destroy(); // drop the previous game's fog overlay
        this.fogOfWar = new FogOfWarManager(this);

        // Open on the whole island, square to the screen -- the analyzer's opening shot,
        // and for the same reason. A match nobody has watched yet has no interesting
        // place to point at, so point at all of it.
        //
        // What this replaces was a distance in disguise. camera.position.set() is a
        // compatibility shim that turns the eye's distance from the target into a zoom
        // level, and (0, 205, 265) is 335 away, which lands on a half-height of 101 on a
        // map that runs to 400. So an arena opened on a quarter of the width, centred on
        // the one part of the board where nothing happens at 00:00: both bases start off
        // screen and the viewer's first act is to zoom out and go looking for them. The
        // yaw was left at the play camera's 45 degrees as well, which stands a square map
        // up as a lozenge.
        this.renderer.frameWholeMap();

        // Setup spectator UI
        this.ui.setupSpectatorUI();

        // Setup minimap click handlers
        this.setupMinimapClickHandlers();

        // Update minimap
        this.updateMinimap();

        // Hide normal HUD (but keep minimap visible for spectator mode)
        document.getElementById('topHUD').style.display = 'none';
        document.getElementById('bottomHUD').style.display = 'none';
        const oppBar = document.getElementById('opponentsBar');
        if (oppBar) oppBar.style.display = 'none';

        await this.waitForArenaScene();
        this.gameStarted = true; this.arenaEndedAt = null;
        if (this._arenaCover && this.ui.floatArenaLineup) this.ui.floatArenaLineup(this._arenaCover);
        this.sound?.matchStart();
        // Frame progress belongs to this match, even on a rematch in the same page.
        this._framesDrawn = this._framesSeen = this._frameSeenAt = 0;
        this.lastFrameTime = Game.frameNow();
        this.wonderTimer = 0;
        this.wonderHeld = false;
        this.gameLoop();
    }

    // opponentConfigs (optional): Campaign per-opponent setup entries
    // ({ civ, type:'ki'|'llm', connection?, systemPrompt? }). When given, opponents
    // use these civs/controllers instead of the round-robin default.
    startGame(mode, numAI, opponentConfigs = null, visualShowcase = false) {
        this.ui.showScreen('gameScreen');
        this.gameStarted = true; this.arenaEndedAt = null;

        // In spectator mode, reset spectatorMode flag (it was set by startSpectatorMode)
        // spectatorMode is already true from startSpectatorMode()

        // Resize renderer now that container is visible
        setTimeout(() => {
            const width = this.renderer.container.clientWidth;
            const height = this.renderer.container.clientHeight;
            if (width > 0 && height > 0) {
                this.renderer.setSize(width, height);
                this.renderer.camera.aspect = width / height;
                this.renderer.camera.updateProjectionMatrix();
            }
        }, 100);

        // Clear scene
        this.renderer.clearScene();
        // ...and the seats of the match before. This start never emptied the list: a
        // campaign after another match kept that match's seats beside its own opponents,
        // with units and buildings that are in no scene (b1263).
        this.aiManager.resetSeats();

        // Reset player resources (still needed for UI, even in spectator mode)
        this.player.resources = new ResourceManager(() => {
            if (this.ui) this.ui.refreshActiveMenu();
        });
        this.player.units = [];
        this.player.buildings = [];
        this.player.pendingBuildings = [];
        this.player.age = 'stone';
        this.player.techCostMultiplier = 1;
        this.player.buildingHealthMultiplier = 1;
        this.player.researchedTechs = {};
        this.player.workerHarvestBonus = 1.0;
        this.player.trainSpeedBonus = 1.0;
        this.player.miningBonus = 1.0;
        this.player.healthBonus = 1.0;
        this.player.healPowerBonus = 0;       // tech bonuses held on the owner: a new match starts without them
        this.player.rangedBuildingBonus = 0;
        this.player.attackBonus = 1.0;
        this.player.workerSpeedBonus = 1.0;
        this.player.workerBuildSpeedBonus = 1.0;
        this.player.raidBonus = 0;            // the Viking's and the Maya's (b1270): they outlived
        this.player.farmBonus = 0;            // their match, for whatever was played next
        this.player.unlockedBuildings = {};
        this.player.unlockedUnits = {};
        this.player.currentResearch = null;
        this.player.currentAgeUpgrade = null;
        this.player.seat = 0; // the human always wears team badge 0 (charcoal)

        // Calculate spawn positions for all players
        // In spectator mode: 4 AI players only. In standard mode: 1 human + numAI
        const mapSize = this.applyMapSize(visualShowcase ? 800 : (this.ui.setupMapSize && this.ui.setupMapSize()));
        const halfSize = mapSize / 2 - 40; // Offset from edge
        const totalPlayers = this.spectatorMode ? numAI : (1 + numAI);
        const spawnPositions = [];
        
        // Distribute spawn points around the map
        for (let i = 0; i < totalPlayers; i++) {
            const angle = (i / totalPlayers) * Math.PI * 2 - Math.PI / 2; // Start from top
            const radius = halfSize * 0.85; // 85% of half-size
            spawnPositions.push({
                x: WarMath.cos(angle) * radius,
                z: WarMath.sin(angle) * radius
            });
        }

        // Regenerate the map with the chosen difficulty (fresh resources each game,
        // scaled by difficulty) before placing Town Centers / clearing nodes under them.
        this.difficulty = visualShowcase ? ({summer:'easy',winter:'medium',desert:'hard'}[this._showcaseTerrain] || 'easy') : ((typeof localStorage !== 'undefined' && localStorage.getItem('difficulty')) || 'easy');
        this.terrain.difficulty = this.difficulty;
        this.terrain.seed = visualShowcase ? 'greek-coast-01' : ((this.ui.setupSeed && this.ui.setupSeed()) || Game.mintSeed());
        this.mapSeed = this.terrain.seed;
        // Stone and gold are laid out ROTATIONALLY around the Town Centers, so the
        // generator needs the spawns before it runs (they are already computed above).
        if (visualShowcase) spawnPositions[0] = { x: 0, z: -348 };
        this.terrain.spawns = spawnPositions;
        this.terrain.jitteredSpawns = false;   // the campaign keeps its even circle (b1076: the arena's is jittered)
        this._battles = []; // fresh match, no carried-over engagements
        this.resetTimeline();  // ...and a fresh graph
        this.terrain.generateTerrain();
        this.renderer.setTerrain(this.terrain);

        // In standard mode, create player town center at first spawn position
        if (!this.spectatorMode) {
            // Re-apply civ bonus (was set in selectCiv, but startGame may be called directly)
            const civ = getCivilization(this.player.civilization);
            if (civ.bonus) {
                civ.bonus.effect(this.player);
            }

            const playerSpawn = spawnPositions[0];
            const townCenter = createBuilding('town_center', playerSpawn.x, playerSpawn.z, 'player', this.player.civilization, { age: this.player.age });
            if (this.terrain) this.terrain.clearResourcesNear(playerSpawn.x, playerSpawn.z, this.resourceClearance('town_center') + 3);
            this.player.buildings.push(townCenter);
            this.renderer.addBuilding(townCenter);

            // Create initial workers near player town center
            for (let i = 0; i < 3; i++) {
                const worker = createUnit('worker', 
                    playerSpawn.x + (this.rand(this.player, 'start-workers') - 0.5) * 10, 
                    playerSpawn.z + (this.rand(this.player, 'start-workers') - 0.5) * 10, 
                    'player', this.player.civilization, 'stone');
                this.player.units.push(worker);
                this.renderer.addUnit(worker);
            }
            // Update population counter after creating workers
            this.player.resources.updatePopulation(Game.populationOf(this.player.units));
        }

        // Add AI opponents at their spawn positions
        const civIds = Object.keys(CIVILIZATIONS);
        const aiStartIndex = this.spectatorMode ? 0 : 1; // In spectator mode, AI starts at spawn 0
        const aiCivs = this.spectatorMode 
            ? civIds // Use all civs in spectator mode
            : civIds.filter(id => id !== this.player.civilization);
        
        for (let i = 0; i < numAI; i++) {
            const aiCiv = (opponentConfigs && opponentConfigs[i] && opponentConfigs[i].civ)
                ? opponentConfigs[i].civ
                : aiCivs[i % aiCivs.length];
            const ai = this.aiManager.addAIPlayer(aiCiv);
            // Seat → team badge: campaign opponents start at 1 (the human is 0);
            // the legacy spectator path through here starts at 0. Set BEFORE create*.
            ai.seat = aiStartIndex + i;

            // Create AI town center at their spawn position
            const aiSpawn = spawnPositions[aiStartIndex + i];
            const aiTC = createBuilding('town_center', aiSpawn.x, aiSpawn.z, ai.id, aiCiv, { age: ai.age });
            if (this.terrain) this.terrain.clearResourcesNear(aiSpawn.x, aiSpawn.z, this.resourceClearance('town_center') + 3);
            ai.buildings.push(aiTC);
            this.renderer.addBuilding(aiTC);

            // Create AI workers near their town center
            for (let j = 0; j < 3; j++) {
                const aiWorker = createUnit('worker', 
                    aiSpawn.x + (this.rand(ai, 'start-workers') - 0.5) * 10, 
                    aiSpawn.z + (this.rand(ai, 'start-workers') - 0.5) * 10, 
                    ai.id, aiCiv, 'stone');
                ai.units.push(aiWorker);
                this.renderer.addUnit(aiWorker);
            }
            // Exactly what the human player does above, and it was missing here. The
            // population field is DERIVED from the unit list rather than incremented, so
            // until something derives it the seat reads as empty. Only the per-tick
            // refresh ever did, which left a window in which three workers were standing
            // on the map under a population of 0 — and every model's opening snapshot
            // fell inside it.
            ai.resources.updatePopulation(Game.populationOf(ai.units));
            // Its civilization's bonus, as the arena's start gives every seat (b1270).
            // Only the human got one here, so a campaign Persian gathered, a Yamato
            // researched and a Roman built at no bonus at all.
            const civ = getCivilization(aiCiv);
            if (civ && civ.bonus && civ.bonus.effect) civ.bonus.effect(ai);
        }

        // Initialize OpenAI-powered AI controllers for all AI players (async).
        // Stop any prior manager first so an old match's requests don't bleed in.
        if (this.openAIAIManager) this.openAIAIManager.stop();
        this.openAIAIManager = new OpenAIAIManager(this);
        if (opponentConfigs) {
            // Campaign: each opponent is explicitly a model or the rule-based AI.
            // Build controllers from the setup, then mark ONLY the LLM ones so the
            // rule-based brain keeps driving the rule-based opponents.
            this.openAIAIManager.initFromSetup(opponentConfigs).then(() => {
                for (let i = 0; i < opponentConfigs.length; i++) {
                    if (opponentConfigs[i].type === 'llm') {
                        const ai = this.aiManager.aiPlayers[i];
                        if (ai) this.aiManager.markAsOpenAIControlled(ai.id);
                    }
                }
                console.log('[Game] Campaign AI controllers ready');
                if (this.ui.updateOpponentsPanel) this.ui.updateOpponentsPanel();
            }).catch(err => {
                console.error('[Game] Campaign AI init failed:', err);
            });
        } else {
            // No explicit opponent configs (defensive fallback — every live caller
            // passes them): all opponents stay rule-based. The legacy models.json
            // round-robin path that used to live here was unreachable and removed.
            if (this.ui.updateOpponentsPanel) this.ui.updateOpponentsPanel();
        }

        // Position camera
        if (this.spectatorMode) {
            // Top-down overview for spectator
            this.renderer.cameraPosition = { x: 0, y: 120, z: 120 };
            this.renderer.camera.position.set(0, 120, 120);
            this.renderer.cameraTarget.set(0, 0, 0);
            this.renderer.camera.lookAt(this.renderer.cameraTarget);
        } else {
            // Position camera to show player's starting area
            const playerSpawn = spawnPositions[0];
            this.renderer.cameraPosition = { x: playerSpawn.x, y: 80, z: playerSpawn.z + 80 };
            this.renderer.camera.position.set(playerSpawn.x, 80, playerSpawn.z + 80);
            this.renderer.cameraTarget.set(playerSpawn.x, 0, playerSpawn.z);
            this.renderer.camera.lookAt(this.renderer.cameraTarget);
        }

        if (visualShowcase) this.prepareVisualShowcase();
        else this.sound?.matchStart();

        // Initialize fog of war
        if (this.fogOfWar) this.fogOfWar.destroy(); // drop the previous game's fog overlay
        this.fogOfWar = new FogOfWarManager(this);
        if (!this.spectatorMode) {
            this.fogOfWar.revealStartingArea();
        }

        // Update minimap
        this.updateMinimap();
        
        // Setup minimap click handlers
        this.setupMinimapClickHandlers();
        
        // Setup spectator UI if in spectator mode
        if (this.spectatorMode) {
            this.ui.setupSpectatorUI();
        }
        
        // Start game loop
        this.lastFrameTime = Game.frameNow();
        this.gameLoop();
    }
    
    // Center the spectator camera on an AI player's base (same as clicking its
    // town center on the minimap). Triggered by clicking a leaderboard card.
    focusCameraOnAI(aiId) {
        const ai = this.aiManager.aiPlayers.find(a => a.id === aiId);
        if (!ai) return;
        const target = ai.buildings.find(b => b.type === 'town_center')
            || ai.buildings[0] || (ai.units && ai.units[0]);
        if (!target) return;
        this.disableActionCam(); // deliberate focus wins over the auto-director
        this.renderer.cameraTarget.set(target.x, 0, target.z);
        this.renderer.moveCameraTo(target.x, target.z);
    }

    setupMinimapClickHandlers() {
        const canvas = document.getElementById('minimapCanvas');
        // This runs on EVERY match start but the canvas element persists across
        // matches — without this guard the listeners stacked up, one more per game.
        if (this._minimapHandlersInstalled) return;
        this._minimapHandlersInstalled = true;

        // Prevent context menu on right-click
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        
        canvas.addEventListener('mousedown', (e) => {
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;

            // Convert minimap pixel to world coordinates. Use the DISPLAYED size
            // (rect.width/height), not the canvas buffer size — the minimap is
            // CSS-scaled (e.g. smaller in spectator mode), so a fixed 300 would
            // misplace clicks.
            const terrainData = this.terrain.getMinimapData();
            const worldX = (x / rect.width) * terrainData.size - terrainData.size / 2;
            const worldZ = (y / rect.height) * terrainData.size - terrainData.size / 2;

            if (e.button === 0) {
                // Left click: move camera to clicked position (manual input wins
                // over the spectator action camera)
                this.disableActionCam();
                this.renderer.cameraTarget.set(worldX, 0, worldZ);
                this.renderer.moveCameraTo(worldX, worldZ);
            } else if (e.button === 2) {
                // Right click: move selected units to clicked position
                this.ui.choosePlayerFormation(e, (shape, units) => this.moveUnits(worldX, worldZ, shape, units));
            }
        });
    }

    gameLoop(frameTime) {
        if (!this.gameStarted) return;
        this._framesDrawn = (this._framesDrawn || 0) + 1; // the background driver steps in when these stop
        this.initBackgroundDriver(); // idempotent; first call spins up the worker
        // The renderer's own frame moves the world, before it draws (frameStep below).
        // A stand-in without one -- the bench realm -- is driven from here. Asked for
        // `true` itself: a stand-in answers any property with a function.
        if (!(this.renderer && this.renderer.movesWorld === true)) this.tick(frameTime);
        requestAnimationFrame(t => this.gameLoop(t));
    }

    // The world's share of a drawn frame, called by the renderer BEFORE it draws (b1315).
    // As two separate loops the draw came first, so units were shown where they stood a
    // frame ago while the camera had already moved for this one. Even frames hid it; with
    // frames 3 to 38 ms apart (a model on the same card) a rider in close-up was thrown
    // 110 pixels back and forth (measured on a recording, 29 Nov 2026).
    frameStep(frameTime) {
        if (!this.gameStarted) return;
        // A rule that throws is still reported, and the frame is still drawn.
        try { this.tick(frameTime); }
        catch (e) { setTimeout(() => { throw e; }, 0); }
    }

    // The clock the simulation is paced by: the browser's monotonic clock, the one the
    // animation frames are stamped with. Date.now() is whole milliseconds and moves when
    // the system clock is set.
    static frameNow() {
        return (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
            ? performance.now() : Date.now();
    }

    // A browser frame or the timeout, whichever comes first; resolves true if a frame came.
    // A window that is minimized or covered can draw no frames at all while document.hidden
    // stays false: waiting on requestAnimationFrame alone hung an arena start at "Preparing
    // the arena..." for good (app browser pane, 9 Dec 2026).
    static nextFrame(timeoutMs = 300) {
        return new Promise(resolve => {
            let done = false, timer = null;
            const finish = drawn => { if (done) return; done = true; clearTimeout(timer); resolve(drawn); };
            timer = setTimeout(() => finish(false), timeoutMs);
            requestAnimationFrame(() => finish(true));
        });
    }

    // How long without a drawn frame before the background driver runs the world.
    static get FRAME_STALL_MS() { return 1000; }

    // One logic tick: advance the simulation by the real time elapsed since the
    // previous tick. Driven by requestAnimationFrame while the tab is visible and
    // by the background worker while it is hidden — both paths share
    // lastFrameTime, so interleaved calls simply split the elapsed time between
    // them (no double-simulation possible).
    //
    // A frame is paced by its own timestamp, the moment the browser began it, not by
    // the clock read here. This tick runs after the renderer has drawn in the same
    // frame, so a clock read here was late by however long that picture took -- and a
    // frame drawn slower than the one before gave its units a longer step, the next a
    // shorter one: units slipped forward and back against a smoothly following camera
    // (the close-up jitter, measured on two recordings on 28 Nov 2026).
    tick(frameTime) {
        const currentTime = Date.now();   // wall clock: the timeline and the info card
        const clockNow = (typeof frameTime === 'number' && Number.isFinite(frameTime)) ? frameTime : Game.frameNow();
        let elapsed = clockNow - this.lastFrameTime;
        // Keep the FULL elapsed time, but cap a single catch-up so an extreme gap (the
        // machine slept) cannot freeze the tab replaying it.
        const MAX_CATCHUP = 2000; // ms of real time we'll replay in one tick at most
        // A frame stamped a moment before a background tick ran does not wind the clock
        // back (that time would be simulated twice); a mark from another clock altogether
        // is simply replaced.
        if (elapsed > 0 || elapsed < -MAX_CATCHUP) this.lastFrameTime = clockNow;
        if (!(elapsed > 0)) elapsed = 0;
        const simTime = Math.min(elapsed, MAX_CATCHUP);

        // Lockstep: the match clock follows the steps a slice actually takes (below), not
        // the frames -- a slice ends mid-frame, and counting that frame whole drifted it
        // by a few milliseconds a round.
        const lockRate = this._lockstep ? this.simRate() : 0;
        if (!this._lockstep) this.advanceMatchClock(simTime);
        else if (lockRate > 0) this.noteSimRate(lockRate);
        // Ambient motion and daylight follow elapsed time, not the fast-forward
        // multiplier for units/research. They still stop with an actual pause.
        this._environmentSeconds = (this._environmentSeconds || 0)
            + (this.pauseState === 'paused' ? 0 : simTime / 1000);

        // The model harness runs on wall time on purpose: models answer in real seconds.
        if (this.openAIAIManager) {
            this.openAIAIManager.update(simTime);
        }

        // The simulation: whole fixed steps, the remainder carried to the next tick (it
        // is also how far the renderer smooths between the last two steps). Everything
        // that decides the game runs inside stepOnce, so the frame rate cannot reach it.
        this._simAccumulator = (this._simAccumulator || 0) + this.simBudget(simTime);
        let steps = 0;
        while (this._simAccumulator >= Game.SIM_STEP_MS && this.gameStarted) {
            // Lockstep: only the steps the round granted, never one more.
            if (this._lockstep) {
                if (this._lockstep.budget < Game.SIM_STEP_MS) break;
                this._lockstep.budget -= Game.SIM_STEP_MS;
            }
            this.stepOnce();
            this._simAccumulator -= Game.SIM_STEP_MS;
            steps++;
        }
        if (this._lockstep && lockRate > 0) this.clock.matchMs += steps * Game.SIM_STEP_MS / lockRate;
        // A spent slice leaves no part-step behind: the next slice starts on a clean step.
        if (this._lockstep && this._lockstep.budget < Game.SIM_STEP_MS) this._simAccumulator = 0;

        // Presentation from here down.
        this.sampleTimeline(currentTime);
        // Keep the selection card current. Throttled to ~400ms.
        if (currentTime - (this._infoTick || 0) >= 400) {
            this._infoTick = currentTime;
            if (this.ui && this.ui.refreshUnitInfo) this.ui.refreshUnitInfo();
        }
        // HUD/minimap work is pointless while the tab is hidden (background ticks).
        const hidden = (typeof document !== 'undefined') && document.hidden;
        if (!hidden) {
            this.updateProgressBar();
            this.ui.updateResources(this.player.resources);
            this.ui.updateAge(this.player.age);
            // Rival intel footer (campaign): refreshed every ~2s.
            this._oppPanelTimer = (this._oppPanelTimer || 0) + simTime;
            if (this._oppPanelTimer >= 2000) {
                this._oppPanelTimer = 0;
                if (this.ui.updateOpponentsPanel) this.ui.updateOpponentsPanel();
            }
            if (!this.minimapUpdateTimer) this.minimapUpdateTimer = 0;
            this.minimapUpdateTimer += simTime;
            if (this.minimapUpdateTimer >= 500) {
                this.minimapUpdateTimer = 0;
                this.updateMinimap();
            }
        }
    }

    // ---- The simulation step (review #6 step 9) ------------------------------------------
    // One fixed quantum of simulated time. Every rule runs in here and nowhere else, so a
    // match is the same sequence of steps whatever drives it: tick() in a browser at any
    // frame rate, a hidden tab's worker, or advanceSim() with the world frozen between
    // model turns. 50 ms: the Platform's headless server already steps by it, so the
    // browser and the server run identical step sequences; and every periodic timer in
    // the rules (attack 1000, tower 1500, defense 600, acquire 150, discovery 250, think
    // 2000) is a whole number of steps, so none of them loses a remainder.
    static get SIM_STEP_MS() { return 50; }

    // A hash of the rule state -- every seat's resources, research, units and buildings,
    // the nodes and the step -- recorded with every arena input so a re-simulation can be
    // certified step by step (review #9). The same projection the golden-trace harness
    // pins; 16 hex characters.
    stateHash() {
        const ref = v => (v && (v.id || v.handle)) || null;
        const fields = ['id', 'type', 'x', 'z', 'health', 'maxHealth', 'task', 'isMoving', 'isAttacking',
            'targetX', 'targetZ', 'attackTimer', 'carryingResource', 'harvestAmount', 'buildProgress',
            'underConstruction', 'isProducing', 'productionType', 'productionProgress', 'foodAmount'];
        const project = e => Object.assign(Object.fromEntries(fields.filter(k => e[k] !== undefined).map(k => [k, e[k]])),
            { attackTarget: ref(e.attackTarget), harvestTarget: ref(e.harvestTarget), buildTarget: ref(e.buildTarget) });
        const text = JSON.stringify({
            step: this.clock ? this.clock.stepNo : 0,
            seats: this.aiManager.aiPlayers.map(p => ({
                id: p.id, age: p.age, eliminated: !!p._eliminated,
                resources: ['food', 'wood', 'stone', 'gold', 'population', 'maxPopulation'].map(k => p.resources[k]),
                research: Object.keys(p.researchedTechs || {}).sort(),
                units: p.units.map(project), buildings: p.buildings.map(project),
            })),
            nodes: ((this.terrain && this.terrain.resources) || []).map(r => [r.type, r.x, r.z, r.amount]),
        });
        return (typeof warSha256 === 'function' ? warSha256(text) : '').slice(0, 16);
    }

    // Finer than stateHash, for finding WHERE a re-simulation leaves its recording (b1048).
    // stateHash says only "the world differs"; a match that diverged on 3 October did so
    // in 270 steps of plain simulation with every seat's view identical, and nothing
    // recorded could say what differed. Per seat: its resources, age and research in one
    // hash, and every unit and building as four one-byte hashes -- where it stands, its
    // health, its orders and targets, its timers and cargo -- so a replay can name the
    // entity and the kind of field. FNV-1a: a diagnostic, not a seal (stateHash is that).
    // The two map sizes (b1057). 800 is the map every match was played on until now:
    // 7x7 tiles of ~114 units, each 6x6 exploration cells. 1200 keeps the tile and the
    // cell the same size and has more of them, 11x11 -- so the island grows, and what a
    // tile, a cell, a food bush per tile mean stays what it was.
    static get MAP_SIZES() { return { 800: { tiles: 7, grid: 42 }, 1200: { tiles: 11, grid: 66 } }; }
    static mapSizeOf(v) { const n = Number(v); return Game.MAP_SIZES[n] ? n : 800; }
    // What a new arena or campaign is played on when the setup has no choice saved
    // (b1080, asp67: "it works very well"). mapSizeOf keeps 800 for anything unnamed --
    // a replay names its size, and older transcripts were all 800.
    static get DEFAULT_MAP_SIZE() { return 1200; }
    // Size the world for a match, before its map is generated or its fog is made:
    // the island (WarIsland), the terrain's size and tile grid, and the exploration grid.
    applyMapSize(value) {
        const size = Game.mapSizeOf(value), p = Game.MAP_SIZES[size];
        WarIsland.setMapSize(size);
        this.terrain.size = size;
        this.terrain.numTiles = size / this.terrain.gridSize;
        this.terrain.tiles = p.tiles;
        this.EXPLORE_GRID = p.grid;
        this.EXPLORE_TILES = p.tiles;
        this.mapSize = size;
        return size;
    }

    stateDigest() {
        const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
        const hex = (n, w) => n.toString(16).padStart(8, '0').slice(-w);
        const ref = v => (v && (v.id || v.handle)) || null;
        const ent = e => Game.DIGEST_GROUPS.map(g => hex(fnv(JSON.stringify(g(e, ref))), 2)).join('');
        const seats = {};
        for (const p of this.aiManager.aiPlayers) {
            const u = p.units.map(e => (e.handle != null ? e.handle : e.id) + ':' + ent(e)).join(',');
            const b = p.buildings.map(e => e.id + ':' + ent(e)).join(',');
            seats[p.id] = {
                r: hex(fnv(JSON.stringify(['food', 'wood', 'stone', 'gold', 'population', 'maxPopulation'].map(k => p.resources[k])
                    .concat([p.age, !!p._eliminated, Object.keys(p.researchedTechs || {}).sort()]))), 8),
                // The lists in one hash each, for the checkpoints that carry no detail.
                uh: hex(fnv(u), 8), bh: hex(fnv(b), 8), u, b,
            };
        }
        const nodes = hex(fnv(JSON.stringify(((this.terrain && this.terrain.resources) || []).map(r => [r.type, r.x, r.z, r.amount]))), 8);
        return { seats, nodes };
    }
    // The four field groups of a digested entity, in order: position, health, orders and
    // targets, timers and cargo. Shared with the replay, which names the group that differs.
    static get DIGEST_GROUPS() {
        return [
            e => [e.x, e.z],
            e => [e.health, e.maxHealth],
            (e, ref) => [e.task, e.isMoving, e.isAttacking, e.targetX, e.targetZ, ref(e.attackTarget), ref(e.harvestTarget), ref(e.buildTarget)],
            e => [e.type, e.attackTimer, e.carryingResource, e.harvestAmount, e.buildProgress, e.underConstruction,
                  e.isProducing, e.productionType, e.productionProgress, e.foodAmount],
        ];
    }
    static get DIGEST_GROUP_NAMES() { return ['position', 'health', 'orders', 'timers/cargo']; }
    // Steps between checkpoints in a transcript: ten seconds of game time. Every
    // CHECKPOINT_DETAIL_EVERY-th (the first, seventh, ...) carries the per-entity detail; the rest only each seat's
    // hashes. Per entity, every ten seconds, was about 3 MB over a 40-minute match.
    static get CHECKPOINT_STEPS() { return 200; }
    static get CHECKPOINT_DETAIL_EVERY() { return 6; }

    // ---- Lockstep (an option of turn-based play) ------------------------------------
    // The slice is the most simulated time the world plays past the state a round's seats
    // were sent. When a round is asked the slice starts over -- a whole number of steps --
    // and the world plays it at the chosen tempo while the seats think. If every move is
    // in sooner, the round ends there and the next is asked on the current world; if not,
    // the world stops at the slice's end and waits (b1090; until b1089 it stood still
    // through the thinking and played the whole slice after the moves). So no model ever
    // answers a state older than one slice, however long it takes: the precise form of
    // slowing the game down. The tempo buttons only decide how fast a slice plays on
    // screen. null when off.
    static lockstepSliceMs(v) {
        const n = Math.round(Number(v) / Game.SIM_STEP_MS) * Game.SIM_STEP_MS;
        return n >= Game.SIM_STEP_MS && n <= 60000 ? n : null;
    }
    lockstepFrozen() { return !!this._lockstep && this._lockstep.budget < Game.SIM_STEP_MS; }
    grantLockstep() { if (this._lockstep) this._lockstep.budget += this._lockstep.sliceMs; }
    // A round asked: the slice starts over from the world as it stands, whatever was left.
    restartLockstep() { if (this._lockstep) this._lockstep.budget = this._lockstep.sliceMs; }

    stepOnce() {
        const dt = Game.SIM_STEP_MS;
        // Presentation only: the renderer notes where units stood, to smooth between steps.
        if (this.renderer && this.renderer.beginSimStep) this.renderer.beginSimStep();
        // Population first: the brain below and the state a model is sent both read it.
        this.aiManager.aiPlayers.forEach(ai => {
            ai.resources.updatePopulation(Game.populationOf(ai.units));
        });
        // The rule-based brain thinks on simulated time, like the world it commands.
        this.aiManager.update(dt);
        this.simulateStep(dt);
        // Separation and building clearance, on simulated time (review #6 step 2).
        WarPositionRules.apply(this.getAllUnits(), this.getAllBuildings(), dt / 1000);
        // What each model has found, sampled every step.
        if (this.openAIAIManager && this.openAIAIManager.observeStep) this.openAIAIManager.observeStep();
        this.keepUnitsAshore();
        this.pruneBattles();   // time-driven: a quiet map must still let fights expire
        // With the step's own length: a Wonder hold cannot run while the world stands still.
        this.checkWinConditions(dt);
        // A checkpoint for re-simulation, at the step's end where a replay compares (b1048).
        if (this.clock.stepNo % Game.CHECKPOINT_STEPS === 0 && this.openAIAIManager && this.openAIAIManager.noteCheckpoint) {
            this.openAIAIManager.noteCheckpoint();
        }
    }

    // The frozen-step driver: advance exactly `simMs` of simulated time -- a whole number
    // of steps -- with no wall clock involved, and stop if the match ends. What a
    // lockstep round or a benchmark calls between model turns; the world does not move
    // while they think. The match clock counts the same time as real match time, at the
    // current rate, so what models are told in seconds stays consistent.
    advanceSim(simMs) {
        const steps = simMs / Game.SIM_STEP_MS;
        if (!Number.isInteger(steps) || steps < 0) throw new RangeError('advanceSim takes a whole number of ' + Game.SIM_STEP_MS + ' ms steps');
        const rate = this.simRate() || 1;
        let done = 0;
        for (; done < steps && this.gameStarted; done++) {
            this.advanceMatchClock(Game.SIM_STEP_MS / rate);
            this.stepOnce();
        }
        return done;
    }

    // How far the next step is along, 0..1 -- for presentation smoothing only.
    simAlpha() {
        return Math.max(0, Math.min(1, (this._simAccumulator || 0) / Game.SIM_STEP_MS));
    }

    // Background-tab driver: browsers pause requestAnimationFrame in hidden tabs
    // and clamp page timers to once a MINUTE after ~5 min (intensive throttling),
    // which used to freeze a running match the moment you switched tabs. Timers
    // inside a dedicated Web Worker are exempt from that clamp, so a tiny inline
    // worker posts a tick every 250ms; we act on it only while the tab is hidden
    // and a match is running. Rendering (the renderer's own rAF loop) stays
    // paused — the SIMULATION and the models' turns keep going. When the tab
    // becomes visible again the pending rAF fires and the normal loop resumes.
    // Limits: a discarded/suspended tab or a sleeping machine still pauses play.
    initBackgroundDriver() {
        if (this._bgDriverTried) return;
        this._bgDriverTried = true;
        try {
            const src = "setInterval(function(){ postMessage(0); }, 250);";
            const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
            this._bgWorker = new Worker(url);
            URL.revokeObjectURL(url);
            // Hidden, or visible but drawing no frames (a minimized or covered window can
            // report visible while the browser draws nothing: 9 Dec 2026, a match stood at
            // turn 0). Both clocks share lastFrameTime, so nothing is simulated twice.
            this._bgWorker.onmessage = () => {
                if (!this.gameStarted || typeof document === 'undefined') return;
                const now = Game.frameNow();
                if (this._framesDrawn !== this._framesSeen || !this._frameSeenAt) {
                    this._framesSeen = this._framesDrawn; this._frameSeenAt = now;
                }
                const stalled = now - this._frameSeenAt > Game.FRAME_STALL_MS;
                if (document.hidden || stalled) this.tick();
            };
        } catch (e) {
            // e.g. blocked by CSP — the game still runs, it just pauses when hidden.
            console.warn('[Game] Background driver unavailable (worker blocked):', e);
            this._bgWorker = null;
        }
    }

    // One fixed simulation slice (dt ≤ 100ms). Called once for a normal 60fps frame,
    // or several times to replay a long/throttled frame without losing time.
    simulateStep(dt) {
        // The clock first, so everything this step stamps carries this step's time.
        this.clock.simMs += dt;
        this.clock.stepNo++;
        // Unit work + movement (movement is the teleport-sensitive part — keep dt small)
        if(this._standingOrders)this._standingOrders.update(dt);
        this.measureFormationLead();
        this.updateWorkerTasks(dt);
        this.updateEngineerTasks(dt);
        this.updateUnitMovement(dt);
        // Timed production / economy
        this.updateProduction(dt);
        this.updateFarmRegeneration(dt);
        // Combat
        this.updateCombat(dt);
        this.updateHealing(dt);
        this.updateTowerAttack(dt);
        this.updateTrebuchetAttack(dt);
        this.updateAutoDefense(dt);
        // Vision
        if (this.fogOfWar) this.fogOfWar.update(dt);
        // Timed progression (research + age-up) — these must advance in step with real
        // time so the leaderboard age never lags behind the actual game.
        this.updateResearchProgress(dt);
        this.updateAgeUpgradeProgress(dt);
    }

    // A jitter recorder lived here: it sampled every moving unit every 200ms and
    // filed an episode whenever one walked a long way and arrived nowhere -- the
    // signature of a unit shoved out of a building ring, walking back in, and shoved
    // out again once a frame. asp67 could not catch one by hand because a pinned unit
    // frees itself in about five seconds.
    //
    // It did its job. It measured the formation work, it survived a classifier bug of
    // its own (a task-change escape hatch that swallowed the very fault it was built
    // for), and after that was fixed it read 0 pinned across three consecutive
    // matches. Removed rather than left switched off: a sampler that runs every tick
    // for a fault nobody can reproduce is a cost with no reader.
    //
    // If it is ever needed again, the shape worth rebuilding is path-against-progress
    // over a ~2s window, with clampSlot's own numbers deciding whether the unit was
    // aimed somewhere it may not stand -- that last part is what finally caught it.
    // See git history: game.dumpJitter().

    preparePlayerUnits(units) {
        const manager = this.openAIAIManager;
        for (const unit of units) {
            manager.releaseUnitForOrders(unit);
            unit.formationAxis = null;
            this.clearRetaliation(unit);
        }
    }

    formPlayerOrder(units, x, z, formation, target = null) {
        if (!units.length) return;
        this.player.id = 'player';
        return this.setStandingOrder(this.openAIAIManager, this.player, units, {x,z}, {
            // Guard applies throughout travel and after arrival. A named enemy
            // remains the attack objective; once gone, the army holds its area.
            mode:'guard', formation:formation || '', matchSpeed:formation ? 'slowestUnit' : '', target
        });
    }

    moveUnits(targetX, targetZ, formation, orderedUnits) {
        // In spectator mode, no unit control
        if (this.spectatorMode) return;

        // Only move player-owned selected units
        const selectedUnits = (orderedUnits || this.renderer.selectedUnits || this.player.units.filter(u => u.selected))
            .filter(u => u.owner === 'player' && u.health > 0 && this.player.units.includes(u));
        this.preparePlayerUnits(selectedUnits);
        
        selectedUnits.forEach(unit => {
            // Check if clicking DIRECTLY on a resource node (within small radius)
            const resourceNode = this.findResourceNodeAtPosition(targetX, targetZ);
            
            if (unit.type === 'worker' && resourceNode && resourceNode.isFarm) {
                // Assign worker to farm (dedicated farm worker)
                // First, unassign from any previous farm
                if (unit.farmRef && unit.farmRef.assignedWorker === unit) {
                    unit.farmRef.assignedWorker = null;
                }
                // Cancel any other worker assigned to this farm
                if (resourceNode.farmRef.assignedWorker && resourceNode.farmRef.assignedWorker !== unit) {
                    const oldWorker = resourceNode.farmRef.assignedWorker;
                    oldWorker.task = null;
                    oldWorker.farmRef = null;
                    oldWorker.isMoving = false;
                }
                unit.task = 'farm_work';
                unit.farmRef = resourceNode.farmRef;
                resourceNode.farmRef.assignedWorker = unit;
                // Move worker to the farm
                unit.isMoving = true;
                unit.targetX = resourceNode.farmRef.x + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                unit.targetZ = resourceNode.farmRef.z + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                unit.harvestTarget = null;
                unit.carryingResource = false;
            } else if (unit.type === 'worker' && resourceNode) {
                // Send worker to harvest this specific resource
                unit.task = 'harvesting';
                unit.harvestTarget = resourceNode;
                unit.isMoving = true;
                unit.targetX = resourceNode.x;
                unit.targetZ = resourceNode.z;
                unit.carryingResource = false;
                unit.harvestAmount = 0;
                unit.isHarvesting = false;
                unit.harvestTimer = 0;
            } else if (unit.type === 'worker' && this.hasPendingBuildings()) {
                // Send worker to build
                const pendingBuilding = this.player.pendingBuildings[0];
                unit.task = 'building';
                unit.buildTarget = pendingBuilding;
                unit.isMoving = true;
                unit.targetX = pendingBuilding.x;
                unit.targetZ = pendingBuilding.z;
            } else {
                // Move units to the clicked position - clear any existing task
                unit.task = null;
                unit.isMoving = true;
                unit.targetX = targetX;
                unit.targetZ = targetZ;
                unit.isAttacking = false;
                unit.attackTarget = null;
                unit.isHarvesting = false;
                unit.harvestTarget = null;
                unit.harvestTimer = 0;
                unit.carryingResource = false;
                unit.buildTarget = null;
                unit.isBuilding = false;
            }
        });
        this.formPlayerOrder(selectedUnits.filter(u => !u.task), targetX, targetZ, formation);
        if(selectedUnits.length)this.sound?.notify(selectedUnits.some(u=>u.task==='harvesting'||u.task==='farm_work'||u.task==='building')?'commandAction':'command');
    }
    
    // Find a resource node at a specific position (within small radius)
    findResourceNodeAtPosition(x, z) {
        let nearest = null;
        let minDist = 4; // Forgiving click radius, still choose the closest node.
        
        // Check terrain resources
        if (this.terrain && this.terrain.resources) {
            this.terrain.resources.forEach(resource => {
                if (resource.amount <= 0 || (this.fogOfWar && !this.fogOfWar.isPositionVisible(resource.x, resource.z))) return;
                const dx = resource.x - x;
                const dz = resource.z - z;
                const dist = Math.sqrt(dx*dx + dz*dz);
                if (dist < minDist) {
                    minDist = dist;
                    nearest = resource;
                }
            });
        }
        
        // Check farms (only player-owned farms)
        const farms = this.getAllBuildings().filter(b => b.type === 'farm' && b.foodAmount > 0 && b.owner === 'player' && !b.underConstruction);
        farms.forEach(farm => {
            const dx = farm.x - x;
            const dz = farm.z - z;
            const dist = Math.sqrt(dx*dx + dz*dz);
            if (dist < minDist) {
                minDist = dist;
                nearest = {
                    type: 'food',
                    x: farm.x,
                    z: farm.z,
                    amount: farm.foodAmount,
                    isFarm: true,
                    farmRef: farm
                };
            }
        });
        
        return nearest;
    }
    
    hasPendingBuildings() {
        return this.player.pendingBuildings && this.player.pendingBuildings.length > 0;
    }

    attackTarget(target, formation, orderedUnits) {
        // In spectator mode, no attacks
        if (this.spectatorMode || !target || target.health <= 0) return;

        // Attack a unit or building
        const selectedUnits = (orderedUnits || this.renderer.selectedUnits || this.player.units.filter(u => u.selected))
            .filter(u => u.owner === 'player' && u.health > 0 && this.player.units.includes(u));
        this.preparePlayerUnits(selectedUnits);
        selectedUnits.forEach(u => { u.task = null; });
        this.formPlayerOrder(selectedUnits, target.x, target.z, formation, target);
        if(selectedUnits.length)this.sound?.notify('commandAction');
    }

    // Priests are pacifist medics. An attack order marches the given support
    // units along as ESCORTS: they move toward the fight (jittered so they
    // don't stack) and heal via updateHealing, but never take a target and
    // never engage. Used by LLM and rule-based attack paths; human right-click
    // orders use the standing-order support slots and healing machinery.
    escortSupportUnits(units, x, z) {
        let n = 0;
        (units || []).forEach(u => {
            if (!u || u.unitType !== 'support' || u.health <= 0) return;
            this.clearRetaliation(u);
            u.isAttacking = false;
            u.attackTarget = null;
            u.attackMove = null;
            u.task = null;
            u.isMoving = true;
            // Formed up with the army when the order carried a shape, scattered around
            // the target when it did not. The random spread was the only behaviour they
            // had, and it undid the formation for exactly the units standing closest to
            // the fighting.
            const off = u.formationOffset;
            u.targetX = x + (off ? off.x : (this.rand(u, 'escort') - 0.5) * 4);
            u.targetZ = z + (off ? off.z : (this.rand(u, 'escort') - 0.5) * 4);
            n++;
        });
        return n;
    }

    // Combat execution for all units (player + AI)
    // Rock-paper-scissors damage multiplier (resolved in the simulation, so the
    // LLM action surface stays small — army composition is what matters).
    // cavalry > ranged > infantry > cavalry; infantry raze buildings; archers don't.
    combatMultiplier(attacker, target) {
        if (!attacker || !target) return 1.0;
        const a = attacker.unitType;
        const targetIsBuilding = (target.type && BUILDING_DEFS[target.type]) || target.isWonder;
        if (targetIsBuilding) {
            // A civilization's raid bonus (the Vikings', b1059) on top, soldiers only.
            const raid = (a === 'infantry' || a === 'cavalry' || a === 'ranged') ? 1 + this.raidBonusOf(attacker) : 1;
            if (a === 'infantry') return 1.5 * raid;
            if (a === 'cavalry') return 1.0 * raid;
            // Fire Arrows (academy, iron age): +30% of this against buildings.
            if (a === 'ranged') return 0.5 * (1 + this.rangedBuildingBonusOf(attacker)) * raid;
            return 0.5; // workers/support
        }
        const t = target.unitType;
        // hard counters
        if (a === 'cavalry' && t === 'ranged') return 1.5;
        if (a === 'ranged' && t === 'infantry') return 1.5;
        if (a === 'infantry' && t === 'cavalry') return 1.5;
        // soft inverse (countered)
        if (a === 'ranged' && t === 'cavalry') return 0.75;
        if (a === 'infantry' && t === 'ranged') return 0.75;
        if (a === 'cavalry' && t === 'infantry') return 0.75;
        return 1.0;
    }

    // ---- Retaliation focus-fire -------------------------------------------
    // LLM replies take up to ~30s, so ordered armies must defend themselves
    // between turns: when a unit besieging a target takes damage, its whole
    // squad (units on the SAME original target) switches to the damage dealer,
    // kills it, advances to the next attacker in line, and only returns to the
    // original target when none are left. One dealer at a time — a unit never
    // re-switches while its current one lives — so alternating ranged hits
    // can't ping-pong the squad.
    clearRetaliation(unit) {
        if (!unit) return;
        unit._origTarget = null;
        unit._retalQueue = null;
    }

    noteRetaliation(victim, attacker) {
        if (Game.engineerIgnoresHit(victim, attacker)) return;   // nor its formation (b1110)
        if (victim?._standingOrder) {
            this._standingOrders?.retaliate(victim, attacker);
            return;
        }
        if (victim && victim.type === 'worker') { this.workerSelfDefense(victim, attacker); return; }
        if (!victim || !victim.unitType || victim.unitType === 'support') return;
        if (!victim.isAttacking || !victim.attackTarget) return;
        if (!attacker || attacker.health <= 0) return;
        if (victim.attackTarget === attacker) return; // already fighting back
        if (!victim._origTarget) victim._origTarget = victim.attackTarget;
        victim._retalQueue = victim._retalQueue || [];
        if (!victim._retalQueue.includes(attacker)) victim._retalQueue.push(attacker);
        // Still pounding the original target → take up the FIRST living dealer
        // now and pull the squad along. Already retaliating → it just queues.
        if (victim.attackTarget === victim._origTarget) {
            const first = victim._retalQueue.find(a => a && a.health > 0);
            if (first) {
                victim.attackTarget = first;
                this.spreadRetaliation(victim, first);
            }
        }
    }

    // A worker hit by a unit fights back against THAT unit -- the retaliation the army
    // has, without the army's habit of joining a fight nearby. It saves what it was
    // doing (gathering, farming, building, a scouting trip) and goes back to it when the
    // attacker falls or is out of reach (SELF_DEFENSE_LEASH from where it was hit).
    // Buildings and towers are not answered: a worker cannot fight a tower, and walking
    // up to one only gets it killed. A worker already defending itself keeps its
    // attacker; one under a standing order is left to it.
    static get SELF_DEFENSE_LEASH() { return 30; }
    workerSelfDefense(w, attacker) {
        if (!w || w.health <= 0 || w._standingOrder || !(w.attack > 0)) return;
        if (!attacker || attacker.health <= 0 || !attacker.unitType || attacker.owner === w.owner) return;
        if (w.isAttacking && w.attackTarget && w.attackTarget.health > 0) return;
        w._draftReturn = { task: w.task, harvestTarget: w.harvestTarget || null, farmRef: w.farmRef || null,
            buildTarget: w.buildTarget || null, repairTarget: w.repairTarget || null,
            targetX: w.targetX, targetZ: w.targetZ, isMoving: !!w.isMoving };
        if (w.farmRef && w.farmRef.assignedWorker === w) w.farmRef.assignedWorker = null;
        w.farmRef = null; w.isHarvesting = false;
        w.task = null;
        this.clearRetaliation(w);
        w._selfDefense = { x: w.x, z: w.z };
        w.isAttacking = true; w.attackTarget = attacker; w.attackMove = null; w.attackTimer = 0;
    }

    // Focus fire: squadmates on the same original target join in. Units may
    // join from the shared siege target or from a DEAD retaliation target —
    // never off a LIVING one (that would reopen the ping-pong).
    spreadRetaliation(unit, target) {
        const owner = this.getOwner(unit);
        const orig = unit._origTarget;
        if (!owner || !owner.units || !orig) return;
        owner.units.forEach(w => {
            if (w === unit || !w.unitType || w.unitType === 'support' || w.type === 'worker') return;
            if (!w.isAttacking || w.attackTarget === target) return;
            const onOrig = w.attackTarget === orig;
            const onDeadRetal = w._origTarget === orig && w.attackTarget && w.attackTarget.health <= 0;
            if (!onOrig && !onDeadRetal) return;
            w._origTarget = orig;
            w._retalQueue = w._retalQueue || [];
            const qi = w._retalQueue.indexOf(target);
            if (qi > 0) w._retalQueue.splice(qi, 1);
            if (qi !== 0) w._retalQueue.unshift(target); // squad focus = queue head
            w.attackTarget = target;
        });
    }

    // The current dealer fell: next living one in line, else back to the
    // original siege target, else null (the normal nearby scan takes over).
    nextRetaliationTarget(unit) {
        const q = unit._retalQueue;
        if (q) {
            while (q.length) {
                const cand = q[0];
                if (cand && cand.health > 0) {
                    this.spreadRetaliation(unit, cand);
                    return cand;
                }
                q.shift();
            }
        }
        const orig = unit._origTarget;
        this.clearRetaliation(unit);
        return (orig && orig.health > 0) ? orig : null;
    }

    attackRangeAgainst(unit, target) {
        // Share the mesh stand-off with pursuit checks: attacking a wall from
        // outside the building is productive combat, not a stalled chase.
        const building = target.isWonder || !!(target.type && BUILDING_DEFS[target.type]);
        const reach = (unit.range > 1 ? unit.range : 1.5) + (building ? (target.isWonder ? 4.6 * Game.WONDER_SCALE : 3.5) : 0);
        // Building footprints must not let archers fire from beyond tower reach.
        return unit.unitType === 'ranged'
            ? Math.min(reach, (typeof BUILDING_DEFS !== 'undefined' && BUILDING_DEFS.tower?.range) || 18) : reach;
    }

    // An enemy fighter this soldier can strike from where it stands while the unit it is
    // after is out of reach (b1451). Answering whoever hit it keeps an army on one target
    // (noteRetaliation, updateAutoDefense, StandingOrders.threatFor), but the soldier also
    // walked past everyone else on the way: in a match of 19 December, 28 defenders ran at
    // one archer behind the enemy's front and dealt 50 damage to the 29 soldiers they
    // passed, who dealt them 2062. Its target does not change: once nobody is in reach it
    // goes after it again, so hits from two sides still cannot make an army turn to and fro.
    //
    // Not for a building or a Wonder as the target (an army sent at one keeps going, and a
    // tower is answered by the whole group), not for the unit an order named, and a worker
    // fights only whoever hit it. Workers, priests and engines in reach stop nobody. A
    // scout and an army sent at a Wonder strike only those who attack them.
    fighterInReach(unit, fighters) {
        const focus = unit.attackTarget, g = unit._standingOrder;
        if (!focus.unitType || unit.type === 'worker' || (g && g.target === focus)) return null;
        const only = g && (g.mode === 'scout' || (g.target && g.target.isWonder)) ? g.threats || [] : null;
        const reach = this.attackRangeAgainst(unit, focus) + 1e-6;   // the same against any unit
        let best = null, bestD = reach;
        for (const e of fighters) {
            const dx = e.x - unit.x, dz = e.z - unit.z;
            if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
            if (e.owner === unit.owner || e.health <= 0 || (only && !only.includes(e))) continue;
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d <= bestD && (!best || d < bestD)) { best = e; bestD = d; }
        }
        return best;
    }

    updateCombat(deltaTime) {
        // Iterate a SNAPSHOT: destroyTarget() splices renderer.units mid-loop, and a
        // live-array forEach then skips the unit that slides into the freed index —
        // after every kill one unit silently missed its combat tick. Units that die
        // during this pass are skipped by the health guard instead.
        const all = this.getAllUnits().slice();
        const fighters = all.filter(u => u.attack > 0 && u.type !== 'worker' && u.unitType !== 'support' && u.unitType !== 'siege');
        all.forEach(unit => {
            if (unit.health <= 0) return;
            if(unit._standingOrder?.mode==='scout'&&!unit._standingOrder.threats?.length)return;
            // Skip workers - they don't attack unless explicitly ordered
            if (unit.type === 'worker' && !unit.isAttacking) return;
            // A siege engine has no attack of its own and never engages (b1110); its
            // throw is updateTrebuchetAttack's.
            if (unit.unitType === 'siege') {
                if (unit.isAttacking || unit.attackTarget) { unit.isAttacking = false; unit.attackTarget = null; }
                return;
            }
            // Self-defense ends with its attacker: dead, gone, or out of reach of where
            // the worker was hit. It never looks for the next enemy.
            if (unit._selfDefense) {
                const t = unit.attackTarget, sd = unit._selfDefense;
                if (!t || t.health <= 0 || WarMath.hypot(t.x - sd.x, t.z - sd.z) > Game.SELF_DEFENSE_LEASH) {
                    unit._selfDefense = null;
                    this.resumeWorkerAfterCombat(unit);
                    return;
                }
            }

            // Drop a dead/destroyed target — the retaliation ladder decides what
            // comes next: the next living damage dealer in line, then the
            // original siege target, and only then the nearby re-acquire scan.
            if (unit.isAttacking && unit.attackTarget && unit.attackTarget.health <= 0) {
                unit.attackTarget = this.nextRetaliationTarget(unit);
                if (!unit.attackTarget) unit._acquireTimer = 150;
            }

            if(unit._standingOrder&&!unit.attackTarget){unit.isAttacking=false;return;}

            // Pending retaliation state with no live target (any path that nulled
            // the target) resolves through the ladder before the generic scan.
            if (unit.isAttacking && !unit.attackTarget && (unit._retalQueue || unit._origTarget)) {
                unit.attackTarget = this.nextRetaliationTarget(unit);
            }

            // No target but ordered to fight: acquire the nearest enemy, but ONLY
            // within a reasonable radius — units never hunt clear across the map, so
            // the group stays together instead of one unit wandering off after a
            // far-away enemy (and none get "left behind" at an old corpse). On an
            // attack-move, if nothing is in range they keep marching to the objective.
            if (unit.isAttacking && !unit.attackTarget) {
                // Target scans are O(all units + all buildings) — running one per unit
                // per SUB-STEP melted frames in big battles (catch-up frames run up to
                // 20 sub-steps). Scan at most every 150ms per unit; between scans the
                // unit keeps marching on its attack-move. First scan is immediate.
                unit._acquireTimer = (unit._acquireTimer == null) ? 150 : unit._acquireTimer + deltaTime;
                if (unit._acquireTimer >= 150) {
                    unit._acquireTimer -= 150;   // carry the remainder: cadence-proof
                    const aggro = (unit.range > 1 ? unit.range + 20 : 24);
                    const found = this.findNearestEnemyInRange(unit, aggro, true);
                    if (found) {
                        unit.attackTarget = found;
                    } else if (unit._draftReturn) {
                        // Drafted worker and the area is clear: skip the march to
                        // the rally point — straight back to the economy job.
                        unit.isAttacking = false;
                        this.resumeWorkerAfterCombat(unit);
                        return;
                    } else if (this.returnFromDefense(unit)) {
                        // A drafted soldier, the threats gone: back to where it was (b1110).
                        return;
                    } else if (!unit.attackMove) {
                        // Plain attack and nothing nearby (verified by a real scan):
                        // stop instead of chasing far off.
                        unit.isAttacking = false;
                        this.clearRetaliation(unit);
                        this.resumeWorkerAfterCombat(unit); // clears any stale worker combat state
                        return;
                    }
                }
                if (!unit.attackTarget) {
                    if (unit.attackMove) {
                        const dx = unit.attackMove.x - unit.x;
                        const dz = unit.attackMove.z - unit.z;
                        const dist = Math.sqrt(dx*dx + dz*dz);
                        if (dist > 1.5) {
                            unit.isMoving = true;
                            const moveSpeed = this.moveSpeedOf(unit, deltaTime) * deltaTime / 1000 * 3;
                            unit.x += (dx / dist) * moveSpeed;
                            unit.z += (dz / dist) * moveSpeed;
                            this.renderer.updateUnitPosition(unit);
                        } else {
                            // Reached the objective with nothing left to fight: hold —
                            // except drafted workers, who return to their economy job,
                            // and drafted soldiers, who go back to where they were (b1110).
                            if (this.returnFromDefense(unit)) return;
                            unit.isMoving = false;
                            unit.attackMove = null;
                            unit.isAttacking = false;
                            this.clearRetaliation(unit);
                            this.resumeWorkerAfterCombat(unit);
                        }
                    }
                    return; // no target yet — either marching or awaiting the next scan
                }
            }

            // Friendly-fire backstop: never damage a same-owner entity, even if a
            // bad order slipped one through. Drop it and re-acquire next tick.
            if (unit.isAttacking && unit.attackTarget &&
                unit.attackTarget.owner != null && unit.attackTarget.owner === unit.owner) {
                unit.attackTarget = null;
                this.clearRetaliation(unit);
                if (!unit.attackMove) unit.isAttacking = false;
            }

            // If unit has an attack target
            if (unit.isAttacking && unit.attackTarget) {
                let currentTarget = unit.attackTarget;
                const dx = currentTarget.x - unit.x;
                const dz = currentTarget.z - unit.z;
                const dist = Math.sqrt(dx*dx + dz*dz);
                
                // Determine attack range (melee = 1.5, ranged = unit.range).
                // For buildings, add a radius so units strike from OUTSIDE the mesh.
                // Wonders are NOT in BUILDING_DEFS (civ-unique buildings) — without
                // the isWonder check they were treated as units, so melee attackers
                // burrowed to 1.5 of the monument's CENTER, deep inside the walls.
                const attackRange = this.attackRangeAgainst(unit, currentTarget);
                
                const passing = dist > attackRange + 1e-6 ? this.fighterInReach(unit, fighters) : null;
                if (passing) currentTarget = passing;   // strike it and stay; attackTarget is kept (b1451)
                else if (dist > attackRange + 1e-6) {
                    // Move towards target — or, while still well short of it, towards
                    // this unit's slot in the marching formation, so an army crosses the
                    // map as a shape instead of as a converging blob. FORM_DROP is where
                    // the shape stops mattering: inside it a unit is closing to fight and
                    // aims at what it is fighting, which is what "march only" means.
                    const FORM_DROP = 12;
                    const off = unit.formationOffset;
                    let ax = currentTarget.x, az = currentTarget.z;
                    if (off && dist > attackRange + FORM_DROP) {
                        // The slot travels with the target, so a fleeing enemy is chased
                        // in formation rather than by a shape aimed at where it used to be.
                        // Clamped to LAND, like a move order's slot: an approach slot in
                        // the water is a unit walking at the sea while keepUnitsAshore
                        // shoves it back, once a tick, for as long as the order stands.
                        const slot = this.clampSlot(currentTarget.x + off.x, currentTarget.z + off.z);
                        const aim = this.formationAim(unit, slot.x, slot.z);
                        ax = aim.x; az = aim.z;
                    } else if (off) {
                        unit.formationOffset = null;   // arrived: ranks dissolve
                        unit.formationAxis = null;
                        unit.formationGroup = null;
                        unit.marchSpeed = null;
                    }
                    const adx = ax - unit.x, adz = az - unit.z;
                    const adist = Math.sqrt(adx * adx + adz * adz) || 1;

                    unit.isMoving = true;
                    unit.targetX = currentTarget.x;
                    unit.targetZ = currentTarget.z;

                    const moveSpeed = Math.min(this.moveSpeedOf(unit, deltaTime) * deltaTime / 1000 * 3,
                        off && dist > attackRange + FORM_DROP ? adist : dist - Math.max(0, attackRange - .2));
                    unit.x += (adx / adist) * moveSpeed;
                    unit.z += (adz / adist) * moveSpeed;
                    this.renderer.updateUnitPosition(unit);
                }
                // Arrival and striking must share a tick. Stopping exactly at the
                // boundary and waiting until the next tick let friendly separation
                // push attackers just outside it forever, starving attackTimer.
                // The small inward stand-off above resists those nudges; epsilon
                // only covers coordinate rounding, not extra weapon reach.
                if (WarMath.hypot(currentTarget.x-unit.x,currentTarget.z-unit.z) <= attackRange + 1e-6) {
                    // In range - attack!
                    unit.formationOffset = null;   // fighting now; the march shape is over
                    unit.isMoving = false;
                    unit.attackTimer = (unit.attackTimer || 0) + deltaTime;
                    
                    // Attack every 1 second
                    if (unit.attackTimer >= 1000) {
                        unit.attackTimer -= 1000;   // carry the remainder: cadence-proof

                        // Deal damage (with rock-paper-scissors counter bonus)
                        const dealt = unit.attack * this.combatMultiplier(unit, currentTarget);
                        currentTarget.health -= dealt;
                        this.recordBattleDamage(unit, currentTarget, dealt);
                        // Remember who hit this target & when, for the auto-defense reflex.
                        currentTarget._lastAttacker = unit;
                        currentTarget._lastDamageTime = this.simNow();
                        // A besieging squad answers back: focus-fire the dealer.
                        this.noteRetaliation(currentTarget, unit);

                        // Combat visuals: arrows for ranged shots, a hit flash on the
                        // victim, and a (throttled) battle ping for spectators.
                        if (unit.range > 1) {
                            // A burning arrow at a building once Fire Arrows is researched.
                            const atBuilding = (currentTarget.type && BUILDING_DEFS[currentTarget.type]) || currentTarget.isWonder;
                            const fire = atBuilding && unit.unitType === 'ranged' && this.rangedBuildingBonusOf(unit) > 0;
                            this.renderer.spawnProjectile(
                                { x: unit.x, y: 1.5, z: unit.z },
                                { x: currentTarget.x, y: 1.1, z: currentTarget.z }, fire ? 'fireArrow' : 'arrow', unit);
                        }
                        this.renderer.flashHit(currentTarget);
                        this.notifyCombat(currentTarget.x, currentTarget.z, unit, currentTarget, dealt);

                        // Visual feedback on health bar
                        if (currentTarget.healthBar) {
                            currentTarget.healthBar.material.color.setHex(0xff0000);
                            setTimeout(() => {
                                if (currentTarget.healthBar) {
                                    const hp = currentTarget.health / currentTarget.maxHealth;
                                    if (hp > 0.6) currentTarget.healthBar.material.color.setHex(0x00ff00);
                                    else if (hp > 0.3) currentTarget.healthBar.material.color.setHex(0xffff00);
                                    else currentTarget.healthBar.material.color.setHex(0xff0000);
                                }
                            }, 100);
                        }
                        
                        // Check if target died
                        if (currentTarget.health <= 0) {
                            this.destroyTarget(currentTarget);
                            // The killer walks the SAME retaliation ladder as its
                            // squadmates (next dealer → original siege target),
                            // and only then falls back to the re-acquire scan —
                            // otherwise whoever landed the killing blow dropped
                            // out of the ladder and stood down mid-siege.
                            // One struck in passing was not the target: go on after that.
                            if (!passing) {
                                unit.attackTarget = this.nextRetaliationTarget(unit);
                                if (!unit.attackTarget) unit._acquireTimer = 150;
                            }
                        }
                    }
                }
            }
        });
    }

    // Support units (priests): pacifist medics. Every army sweep skips them
    // (rule-based, LLM attack actions, auto-defense) — instead they seek the
    // nearest wounded FRIENDLY unit: walk over when idle, then channel a steady
    // heal standing beside it. Explicit move orders are respected — a marching
    // priest heals whatever it happens to pass without stopping, and resumes
    // seeking once idle. Per the unit description they heal OTHER units only —
    // never themselves, never buildings (that's what repair is for).
    healingRange() { return 10.5; } // Three times the original 3.5-unit healing reach.

    // The finished enemy tower whose firing range covers (x, z), if any. A priest does not
    // walk into one for a patient (b1103, asp67: "charging into towers all the time").
    enemyTowerCovering(ownerId, x, z) {
        for (const b of this.getAllBuildings()) if (b.type === 'tower' && b.owner !== ownerId && b.health > 0
            && !b.underConstruction && WarMath.hypot(b.x - x, b.z - z) <= (b.range || 6)) return b;
        return null;
    }

    updateHealing(deltaTime) {
        const HEAL_SEARCH = 24;  // how far a priest looks for patients
        const HEAL_RANGE  = this.healingRange(); // close enough to channel the heal
        const HEAL_RATE   = 6;   // HP per second
        this.getAllUnits().forEach(u => {
            if (u.unitType !== 'support' || u.health <= 0) return;
            if (u.isAttacking) return; // an explicit attack order wins (safety)

            const owner = this.getOwner(u);
            if (!owner || !owner.units) return;

            // A walk to a patient (below) is for that patient (b1103, asp67): it ends when
            // the patient dies, is whole again or is within reach. It used to run on to
            // the spot where the patient had stood -- under the tower that had just killed
            // it, where the priest was shot in turn.
            const walk = u._healWalk;
            if (walk) {
                const p = walk.patient;
                if (!u.isMoving || u._standingOrder || u.targetX !== walk.x || u.targetZ !== walk.z) u._healWalk = null;
                else if (p.health <= 0 || p.health >= p.maxHealth || !owner.units.includes(p)
                    || WarMath.hypot(p.x - u.x, p.z - u.z) <= HEAL_RANGE) { u.isMoving = false; u._healWalk = null; }
            }

            let patient = null, best = HEAL_SEARCH;
            owner.units.forEach(o => {
                if (o === u || o.health <= 0 || o.health >= o.maxHealth || o.unitType === 'siege') return;
                const d = WarMath.hypot(o.x - u.x, o.z - u.z);
                if (d < best) { best = d; patient = o; }
            });
            if (!patient) return;

            if (best <= HEAL_RANGE) {
                // Priests channel at 80% since the Heilkunde split — the temple
                // tech (bonus.healPower 0.2) buys the last fifth back.
                const healMult = 0.8 + (owner.healPowerBonus || 0);
                const beforeHeal = patient.health;
                patient.health = Math.min(patient.maxHealth,
                    patient.health + (HEAL_RATE * healMult * deltaTime) / 1000);
                // Credit the ACTUAL restore, not the channel rate — the maxHealth
                // clamp truncates the last tick, and a priest should not be reported
                // healing more than it really put back.
                this.recordBattleHealing(u, patient.health - beforeHeal);
                if(patient.health>beforeHeal)this.sound?.emit('heal',patient,.18);
                // Soft green sparkle on the patient while the heal channels.
                u._healFxTimer = (u._healFxTimer || 0) + deltaTime;
                if (u._healFxTimer >= 900) {
                    u._healFxTimer = 0;
                    this.renderer.spawnDust(patient.x, 1.2, patient.z, 6, 0x8ef0a8);
                }
            } else if (!u.isMoving && !u._standingOrder && !this.enemyTowerCovering(u.owner, patient.x, patient.z)) {
                // A formation owns its priests' movement. Heal within reach while
                // marching/holding; do not alternate patient pursuit with the slot.
                // Idle with someone hurt nearby: walk over (generic mover drives it).
                u.isMoving = true;
                u.targetX = patient.x + (this.rand(u, 'heal-walk') - 0.5) * 2;
                u.targetZ = patient.z + (this.rand(u, 'heal-walk') - 0.5) * 2;
                u._healWalk = { patient, x: u.targetX, z: u.targetZ };
            }
        });
    }

    // Nearest living enemy entity (unit, and optionally building) within `range`.
    findNearestEnemyInRange(unit, range, includeBuildings = true) {
        let nearest = null;
        let minDist = range;
        this.renderer.units.forEach(o => {
            if (o.owner === unit.owner || o.health <= 0) return;
            const d = WarMath.hypot(o.x - unit.x, o.z - unit.z);
            if (d < minDist) { minDist = d; nearest = o; }
        });
        if (includeBuildings) {
            this.renderer.buildings.forEach(b => {
                if (b.owner === unit.owner || b.health <= 0 || Game.hiddenSite(b)) return;
                const d = WarMath.hypot(b.x - unit.x, b.z - unit.z);
                if (d < minDist) { minDist = d; nearest = b; }
            });
        }
        return nearest;
    }
    
    // Trebuchets (b1110, asp67): each throws one stone every reloadMs at the nearest
    // enemy tower or tower site within its range, and hits nothing else -- not the
    // worker building the site, nor any unit. A loaded engine waits loaded, so a tower
    // site begun in its reach is hit at once. The hit is the tower owner's alarm like
    // any other (_lastAttacker), so local soldiers answer the engine (updateAutoDefense).
    // A trebuchet's stone lands, and does its damage, when it arrives (b1110, asp67: "a
    // tower registers the damage at the moment the boulder leaves the trebuchet not at
    // the moment it hits the tower"). It leaves the sling TREB_RELEASE_MS into the swing
    // and flies a time set by the distance -- in simulation ms, so the renderer's boulder
    // touches down on the same tick. A stone in the air lands even if its engine is
    // destroyed meanwhile, credited to that engine; on a tower already fallen it lands
    // on nothing.
    static get TREB_RELEASE_MS() { return 380; }
    static boulderFlightMs(dist) {
        // 1.5x the first boulder's pace (asp67): dist/24 s at the normal speed, at least 0.6 s.
        return Math.max(0.6, dist / 24) * 1000 * Game.NORMAL_SIM_SPEED;
    }
    landBoulders() {
        if (!this._boulders || !this._boulders.length) return;
        const now = this.simNow();
        const still = [];
        for (const s of this._boulders) {
            if (s.landAt > now) { still.push(s); continue; }
            const target = s.target;
            if (!target || !(target.health > 0)) continue;
            target.health -= s.dmg;
            this.recordBattleDamage(s.from, target, s.dmg);
            target._lastAttacker = s.from;
            target._lastDamageTime = now;
            this.renderer.flashHit(target);
            this.notifyCombat(target.x, target.z, s.from, target, s.dmg);
            if (target.health <= 0) this.destroyTarget(target);
        }
        this._boulders = still;
    }

    updateTrebuchetAttack(deltaTime) {
        this.landBoulders();
        const all = this.getAllBuildings();
        // The engines: standing trebuchets, and advanced ones on wheels -- which throw
        // only while they stand (b1110, asp67).
        const engines = all.filter(t => Game.isTrebuchetBuilding(t.type) && !t.underConstruction && t.health > 0)
            .concat(this.getAllUnits().filter(u => u.unitType === 'siege' && u.health > 0));
        for (const t of engines) {
            const reload = t.reloadMs || 6000;
            if (t.isMoving) {
                t._aim = null;
                t.attackTimer = Math.min(reload, (t.attackTimer || 0) + deltaTime);
                continue;
            }
            let target = null, best = Infinity;
            for (const b of all) {
                if (!b || b.type !== 'tower' || b.owner === t.owner || !(b.health > 0)) continue;
                const d = WarMath.hypot(b.x - t.x, b.z - t.z);
                if (d <= (t.range || 27) && d < best) { best = d; target = b; }
            }
            // What it aims at, for the renderer to turn it toward (units turn the same
            // way to their attack target). Read by nothing in the rules.
            t._aim = target;
            t.attackTimer = (t.attackTimer || 0) + deltaTime;
            if (t.attackTimer < reload) continue;
            if (!target) { t.attackTimer = reload; continue; }
            t.attackTimer -= reload;
            const dmg = t.siegeAttack || t.attack || 150;
            // The throw: the stone is in the air now, and does its damage where it lands
            // (landBoulders). _throwAt drives the renderer's swing.
            const now = this.simNow(), releaseAt = now + Game.TREB_RELEASE_MS;
            const landAt = releaseAt + Game.boulderFlightMs(best);
            (this._boulders || (this._boulders = [])).push({ from: t, target, dmg, landAt });
            t._throwAt = now;
            const away = best || 1;
            this.renderer.spawnProjectile({ x: t.x + (target.x - t.x) / away * 2, y: 7, z: t.z + (target.z - t.z) / away * 2 },
                { x: target.x, y: 3, z: target.z }, 'boulder', t, { releaseAt, landAt });
        }
    }

    // Tower auto-attack: a finished tower looses a volley at the closest enemies
    // in range, so a tower line is a real deterrent without erasing an army.
    updateTowerAttack(deltaTime) {
        const towers = this.getAllBuildings().filter(b => b.type === 'tower' && !b.underConstruction && b.health > 0);
        const units = this.getAllUnits().slice(); // snapshot: volleys kill mid-loop
        const sites = this.getAllBuildings().filter(b => Game.isTrebuchetBuilding(b.type) && b.underConstruction);
        towers.forEach(tower => {
            if (!tower.attackTimer) tower.attackTimer = 0;
            tower.attackTimer += deltaTime;
            if (tower.attackTimer < 1500) return; // fire every 1.5s
            tower.attackTimer -= 1500;   // carry the remainder: cadence-proof

            const range = tower.range || 6;
            // Volley width and bite both scale with the tower's epoch (TOWER_POWER).
            // tower.age morphs on age-up, so a watchtower raised in the stone age
            // grows into a proper iron fortress on its own.
            const power = towerPower(tower.age);
            const dmg = tower.attack || power.attack;

            // Hit the CLOSEST enemies in range — 2 arrows in the stone age up to 5
            // in iron, so one tower thins a wave instead of erasing it outright.
            const inRange = [];
            units.forEach(unit => {
                if (!unit || unit.owner === tower.owner || unit.health <= 0) return;
                const dx = unit.x - tower.x, dz = unit.z - tower.z;
                const d = Math.sqrt(dx * dx + dz * dz);
                if (d <= range) inRange.push({ unit, d });
            });
            // And trebuchet sites, begun or not -- a tower sees an unstarted one that is
            // hidden from everyone else (b1110, asp67: "Towers can see and attack
            // trebuchet building sites"). A site set beside an enemy tower, or a tower
            // raised beside a site, no longer deadlocks the pair: the tower ends it, and
            // one not yet begun was not paid for.
            for (const site of sites) {
                if (site.owner === tower.owner || !(site.health > 0) || !site.underConstruction) continue;
                const d = WarMath.hypot(site.x - tower.x, site.z - tower.z);
                if (d <= range) inRange.push({ unit: site, d });
            }
            inRange.sort((a, b) => a.d - b.d);
            if(inRange.length && power.arrows > 0) this.sound?.projectile(tower, 'arrow');
            inRange.slice(0, power.arrows).forEach(({ unit }) => {
                unit.health -= dmg;
                this.recordBattleDamage(tower, unit, dmg);
                // Credit the shooter: the casualty report names the tower, and
                // the auto-defense reflex knows what to retaliate against.
                unit._lastAttacker = tower;
                unit._lastDamageTime = this.simNow();
                // Besieging squads turn on the tower shooting them (a site has none).
                if (!unit.underConstruction) this.noteRetaliation(unit, tower);

                // Combat visuals: a stone from the tower top + flash + battle ping.
                this.renderer.spawnProjectile(
                    { x: tower.x, y: 4.6, z: tower.z },
                    { x: unit.x, y: 1.0, z: unit.z }, 'stone');
                this.renderer.flashHit(unit);
                this.notifyCombat(unit.x, unit.z, tower, unit, dmg);

                // Brief red flash on the struck unit's health bar.
                if (unit.healthBar) {
                    unit.healthBar.material.color.setHex(0xff0000);
                    setTimeout(() => {
                        if (unit.healthBar) {
                            const hp = unit.health / unit.maxHealth;
                            unit.healthBar.material.color.setHex(hp > 0.6 ? 0x00ff00 : hp > 0.3 ? 0xffff00 : 0xff0000);
                        }
                    }, 100);
                }
                if (unit.health <= 0) this.destroyTarget(unit);
            });
        });
    }
    
    // Priority of a threatened entity (defend the most important first).
    threatPriority(ent) {
        if (ent.isWonder) return 3;
        if (ent.type === 'town_center') return 2;
        if (ent.type && BUILDING_DEFS[ent.type]) return 1;
        return 0;
    }

    // Auto-defense reflex for AI players (rule-based AND LLM): when something on home
    // soil is taking fire, rally idle military to repel the attacker; if there is no
    // army at all, nearby workers grab tools and defend. The human keeps full manual
    // control (not included here).
    updateAutoDefense(deltaTime) {
        this._autoDefTimer = (this._autoDefTimer || 0) + deltaTime;
        if (this._autoDefTimer < 600) return; // throttle (~0.6s) so we don't re-task every frame
        this._autoDefTimer -= 600;   // carry the remainder: cadence-proof
        const now = this.simNow();

        this.aiManager.aiPlayers.forEach(owner => {
            if (!owner || !owner.units) return;

            // Recent threats: our entities hit in the last 4s by a still-living enemy.
            const threats = [];
            const scan = (ent) => {
                if (!ent || ent.health <= 0) return;
                if (!ent._lastDamageTime || now - ent._lastDamageTime > 4000) return;
                const atk = ent._lastAttacker;
                if (!atk || atk.health <= 0) return;
                if (this.getOwner(atk) === owner) return; // ignore friendly/self
                if (Game.engineerIgnoresHit(ent, atk)) return;   // a tower on an engineer or its site (b1110)
                threats.push({ ent, atk });
            };
            owner.buildings.forEach(scan);
            owner.units.forEach(scan);
            // DAMAGE-triggered, never PROXIMITY-triggered. Do not "improve" this into
            // waking on nearby hostiles; the gap is load-bearing and a model has
            // already stood in it.
            //
            // A 9b model, its army dead and attack_target refusing workers by rule,
            // read the one line in the vocabulary that says move_units accepts
            // {"worker":N} "to place a unit on an exact spot" — and placed
            // ninety-three of them on an enemy Wonder. It could not declare an
            // attack, so it built the conditions for one and waited for somebody
            // else to swing. The defender, Sonnet, read it exactly right from the
            // other side: sixty-six enemy workers in sight, logged as "only enemy
            // workers visible (no threat)", and it waited too — because striking
            // first was the only thing that could turn that crowd into an army.
            // A third player's lone scout hit the Wonder, this draft fired on the
            // damage, and the fight neither of them had chosen began.
            //
            // Waking on proximity would erase both halves at once: no gambit for the
            // attacker, no restraint worth having for the defender. The stand-off is
            // the feature. Confirmed intended by asp67 (2026-07-21) — outplaying the
            // harness is how a small model shows its class, and stays fair game as
            // long as it is not a glitch that makes the game unfair.
            if (!threats.length) return;

            threats.sort((a, b) => this.threatPriority(b.ent) - this.threatPriority(a.ent));
            const primary = threats[0];
            const atk = primary.atk;

            const military = owner.units.filter(u => u.type !== 'worker' && u.unitType !== 'support' && u.unitType !== 'siege' && u.health > 0);
            // Idle/free military engage; units already attacking keep their orders.
            //
            // ...and only military within reach of the trouble. This used to be every
            // idle unit on the map, so a scratch on an outlying farm set the whole army
            // walking from wherever it stood — and at speeds of 0.9-2.2 that means
            // singles and pairs arriving across a minute or more, one at a time, into
            // whatever mass did the raiding. Feeding an army piecemeal into a deathball
            // is the worst way to spend it.
            //
            // The radius is tiered by WHAT is being hit, reusing threatPriority (the
            // ladder already exists) and expressed in BATTLE_RADIUS, which is already
            // this game's unit of "at this fight" — one notion of scale, not two:
            //
            //   wonder (3)        no limit. Existential, and the ALL HANDS draft below
            //                     is load-bearing for the stand-off described above.
            //   town_center (2)   2x — the heart of a base; the region answers.
            //   any building (1)  1.5x — a farm or barracks draws its neighbourhood.
            //   a unit (0)        1x — whoever is already standing at that fight.
            //
            // Deliberately NOT a judgement about whether the defence can win: choosing
            // to commit or to write the farm off is the model's call, and the harness
            // does not make it. This only decides who counts as local.
            const REACH = { 3: Infinity, 2: Game.BATTLE_RADIUS * 2,
                            1: Game.BATTLE_RADIUS * 1.5, 0: Game.BATTLE_RADIUS };
            const reach = REACH[this.threatPriority(primary.ent)];
            let defenders = military.filter(u => !u._standingOrder && !u.isAttacking &&
                !Game.engineerKeepsBuilding(u, now) &&
                WarMath.hypot(u.x - primary.ent.x, u.z - primary.ent.z) <= reach);
            // Workers are never drafted here (1 Oct 2026). They used to be: all of them
            // for a Wonder raid, from anywhere on the map, and those within 28 when the
            // seat had no army -- which pulled scouts off their trips and builders off
            // their sites to answer fights they were not part of. A worker now fights
            // only for itself, against whoever hits it (Game.workerSelfDefense), and goes
            // back to its job after.
            const hands = [];
            const wonderRaid = !!primary.ent.isWonder;
            const usingWorkers = false;

            // Priests march to a DEFENSE exactly as they march to an attack. This was
            // the one order path that never called escortSupportUnits, so the clergy
            // stood at home while the army rode out — the single case that contradicted
            // "they march with an attack and heal wounded units from the back".
            // It sits ABOVE the no-defenders return on purpose: `defenders` holds only
            // units mobilizing THIS tick, so once the army is swinging that list is
            // empty and a priest trained mid-raid would never be sent. Escort whenever
            // a defense exists on site — forming now, or already fighting. No force
            // means no escort: a lone medic walking into a raid is a free kill.
            // Two exclusions, both because this reflex re-runs every ~600ms while the
            // raid lasts: a priest already marching to THIS fight keeps its jittered
            // rally point instead of being handed a new one every tick (the twitch the
            // drafted-worker note above warns about), and a priest tending another live
            // battle is not recalled off an ongoing assault to answer a scratch at home.
            //
            // Only priests within the same REACH as the soldiers (b1104, asp67), and to
            // the side of what is hit away from the attacker, not onto the attacker. The
            // escort had no reach: in asp67's match of 17 October a Greek tower shot a
            // Roman scout deep in Greek land, the scout fought back, and both Roman
            // priests idle at their temple ~750 away walked across the map to the
            // tower's own coordinates and died under it. Nobody had ordered them; the
            // model saw them go and ordered them home too late.
            const defenceOnSite = defenders.length > 0 || military.some(u =>
                u.isAttacking && WarMath.hypot(u.x - atk.x, u.z - atk.z) <= Game.BATTLE_RADIUS);
            if (defenceOnSite) {
                const ent = primary.ent, away = WarMath.hypot(ent.x - atk.x, ent.z - atk.z) || 1;
                const rally = this.clampSlot(ent.x + (ent.x - atk.x) / away * Game.ESCORT_BEHIND,
                    ent.z + (ent.z - atk.z) / away * Game.ESCORT_BEHIND);
                this.escortSupportUnits(owner.units.filter(u =>
                    u.unitType === 'support' && u.health > 0 && !u._standingOrder &&
                    WarMath.hypot(u.x - ent.x, u.z - ent.z) <= reach &&
                    !(u.isMoving && WarMath.hypot(u.targetX - rally.x, u.targetZ - rally.z) < 12) &&
                    !this.tendingOtherBattle(u, atk)), rally.x, rally.z);
            }

            // Whether anything answered, marked on what is being hit. ABOVE the
            // no-defenders return, and that placement is the whole point: "no defenders
            // in range" tells a model its army is out of position while its base is being
            // taken apart. Read into threats.underAttack, beside the hit itself; it was an
            // UNDER ATTACK line in recentEvents until b1042, which said again what
            // threats already lists.
            // "None" is nothing of the owner's fighting here, by whatever order (b1045). It
            // counted only the idle soldiers this reflex sends, so guards, patrols and
            // holds fighting the raider in front of it were reported as nobody.
            primary.ent._defense = { at: now, none: !defenceOnSite };

            if (!defenders.length) return;

            // defenders can MIX military and drafted workers now (a wonder raid pulls
            // both), so the economy bookkeeping is per unit, not per batch.
            defenders.forEach(d => {
                if (d.type === 'worker') {
                    // Remember the economy job so the worker RETURNS to it after
                    // the fight (resumeWorkerAfterCombat) instead of idling in a
                    // tangled pile at the battle site.
                    d._draftReturn = { task: d.task, harvestTarget: d.harvestTarget || null, farmRef: d.farmRef || null };
                    if (d.farmRef && d.farmRef.assignedWorker === d) d.farmRef.assignedWorker = null;
                    d.farmRef = null;
                    d.isHarvesting = false;
                    d.carryingResource = false;
                }
                // An engineer on a trebuchet job keeps it, to take up again after the fight
                // (b1110, asp67: "after retaliation, the engineer needs to return to
                // building the trebuchet").
                if (Game.engineerBusy(d) && !d._engineerJob)
                    d._engineerJob = { task: d.task, target: d.task === 'building' ? d.buildTarget : d.repairTarget };
                d.task = null;
                d.isBuilding = false;   // off the site: no building pose in the fight (b1110)
                // A soldier remembers where it was -- standing, or walking to -- and goes
                // back there when the fight is over (b1110, asp67). Kept from its first
                // draft through any later ones, until an order sends it elsewhere.
                if (d.type !== 'worker' && !d._defendReturn)
                    d._defendReturn = d.isMoving && Number.isFinite(d.targetX) ? { x: d.targetX, z: d.targetZ, token: d._orderToken }
                        : { x: d.x, z: d.z, token: d._orderToken };
                this.clearRetaliation(d); // fresh draft, fresh focus
                d.isAttacking = true;
                d.attackTarget = atk;
                // Small spread on the rally point so a worker mob doesn't try to
                // occupy one exact spot when the fight ends (the old jam).
                d.attackMove = { x: atk.x + (this.rand(d, 'defend-rally') - 0.5) * 5, z: atk.z + (this.rand(d, 'defend-rally') - 0.5) * 5 };
                d.attackTimer = 0;
                d.isMoving = true;
                d.targetX = atk.x;
                d.targetZ = atk.z;
            });
        });
    }

    // A soldier drafted by auto-defense goes back to where it was when the draft took it
    // (b1110, asp67: "retaliating units need to return to their origin from where they
    // started the retaliation after eliminating the threats, except if an order has
    // changed their target location"). It used to march on to the rally point at the
    // attacker's position and stand there. A new order -- a standing order, or any order
    // that re-tokened it -- cancels the return. True when it was sent back.
    returnFromDefense(unit) {
        const ret = unit._defendReturn, job = unit._engineerJob;
        if (!ret) return false;
        unit._defendReturn = null;
        unit._engineerJob = null;
        if (unit._standingOrder || unit._orderToken !== ret.token) return false;
        unit.isAttacking = false;
        unit.attackTarget = null;
        unit.attackMove = null;
        this.clearRetaliation(unit);
        // An engineer goes back to its trebuchet, if there is still work on it.
        const t = job && job.target;
        if (t && t.health > 0 && (job.task === 'building' ? t.underConstruction : t.health < t.maxHealth)) {
            this.sendEngineer(unit, t, job.task);
            return true;
        }
        unit.targetX = ret.x; unit.targetZ = ret.z;
        unit.isMoving = WarMath.hypot(unit.x - ret.x, unit.z - ret.z) > 0.5;
        return true;
    }

    // Is this unit already tending a live engagement somewhere OTHER than the one at
    // (atk)? Reuses the battle ledger so auto-defense can tell "idle at home" from
    // "healing at the front" without inventing a second piece of bookkeeping.
    tendingOtherBattle(unit, atk) {
        const now = this.simNow();
        return (this._battles || []).some(b =>
            (now - b.lastAt) < Game.BATTLE_QUIET_MS &&
            WarMath.hypot(b.x - atk.x, b.z - atk.z) > Game.BATTLE_RADIUS &&
            WarMath.hypot(unit.x - b.x, unit.z - b.z) <= Game.BATTLE_RADIUS);
    }

    // A worker's fight is over: send it back to the economy job it was drafted
    // from (or the nearest surviving node of that type). Also clears combat
    // state for non-drafted workers so none is left half-fighting, half-gathering.
    // A worker the model assigned WHILE it was building or fighting. Both jobs end at a
    // moment the harness knows and the model cannot predict, so the order is held on the
    // unit and applied here — at the two places that already decide what a freed worker
    // does next, and which already restore a saved task (_formerTask, _draftReturn).
    // This is one more writer to a slot the engine was reading anyway.
    //
    // Returns true when it fired, so the caller skips its own restore.
    //
    // A superseded order does not fire: every later command bumps _orderToken (see
    // releaseUnitForOrders and both attack paths), and a queue that outlived its token
    // belongs to a plan the model has already replaced. A worker that dies takes its
    // queue with it — nothing to assign, nothing to clean up.
    applyQueuedAssign(unit) {
        const q = unit && unit._queuedAssign;
        if (!q) return false;
        unit._queuedAssign = null;
        if (q.token !== unit._orderToken) return false;
        // A farm to man (b1279): assign_workers "farm" for a worker that was building,
        // fighting or carrying a load home. Not if the farm fell meanwhile, or somebody
        // else stands on it by now: then there is nothing to walk to, as with a dry node.
        if (q.farm) {
            const f = q.farm, farmer = this.farmFarmer(f);
            if (!(f.health > 0) || f.underConstruction || (farmer && farmer !== unit)) return false;
            if (unit.farmRef && unit.farmRef !== f && unit.farmRef.assignedWorker === unit) unit.farmRef.assignedWorker = null;
            unit._formerTask = null;
            unit.task = 'farm_work';
            unit.farmRef = f;
            f.assignedWorker = unit;
            unit.harvestTarget = null;
            unit.buildTarget = null;
            unit.repairTarget = null;
            unit.isHarvesting = false;
            unit.carryingResource = false;
            unit.harvestAmount = 0;
            unit.isMoving = true;
            unit.targetX = f.x + (this.rand(unit, 'farm-spot') - 0.5) * 3;
            unit.targetZ = f.z + (this.rand(unit, 'farm-spot') - 0.5) * 3;
            return true;
        }
        // The node can run dry while the worker is busy. Then there is nowhere to walk
        // to, so let the normal restore have it and the idle pass find it a job.
        if (!q.node || q.node.amount <= 0) return false;
        if (unit.farmRef && unit.farmRef.assignedWorker === unit) unit.farmRef.assignedWorker = null;
        unit.farmRef = null;
        unit._formerTask = null;
        unit.task = 'harvesting';
        unit.harvestTarget = q.node;
        unit.buildTarget = null;
        unit.repairTarget = null;
        unit.isHarvesting = false;
        unit.carryingResource = false;
        unit.harvestAmount = 0;
        unit.isMoving = true;
        unit.targetX = q.node.x + (this.rand(unit, 'node-spot') - 0.5) * 2;
        unit.targetZ = q.node.z + (this.rand(unit, 'node-spot') - 0.5) * 2;
        return true;
    }

    resumeWorkerAfterCombat(unit) {
        if (unit.type !== 'worker') return;
        const r = unit._draftReturn;
        unit._draftReturn = null;
        unit.attackMove = null;
        unit.isAttacking = false;
        unit.attackTarget = null;
        if (this.applyQueuedAssign(unit)) return;   // ordered onward while it was fighting
        if (!r) return;
        // The job it was on when it was hit comes first: a site to build, a building to
        // mend. A worker borrowed from a node or a field keeps that node in harvestTarget
        // (its way back after the build is _formerTask), and the node used to win here:
        // the worker went back to chopping and the site stood forgotten (b1439, asp67).
        // Built or mended, releaseBuilder or the repair's end takes it on from there.
        if (r.task === 'building' && r.buildTarget && r.buildTarget.health > 0 && r.buildTarget.underConstruction) {
            unit.task = 'building';
            unit.buildTarget = r.buildTarget;
            unit.isMoving = true;
            unit.targetX = r.buildTarget.x;
            unit.targetZ = r.buildTarget.z;
            return;
        }
        if (r.task === 'repairing' && r.repairTarget && r.repairTarget.health > 0 && !r.repairTarget.underConstruction
            && r.repairTarget.health < r.repairTarget.maxHealth) {
            unit.task = 'repairing';
            unit.repairTarget = r.repairTarget;
            unit.isMoving = true;
            unit.targetX = r.repairTarget.x;
            unit.targetZ = r.repairTarget.z;
            return;
        }
        // A load still in hand goes home first (b1033). Sent back to its node instead, the
        // worker arrived full -- and a full worker does not gather (the arrival needs empty
        // hands), so it stood at the node for good with the stone it was carrying (asp67).
        // It walks to the nearest finished Town Center, as a full worker does, and the
        // delivery sends it back to its node or field from there.
        if (unit.carryingResource && (r.harvestTarget || r.farmRef)) {
            const owner = this.getOwner(unit);
            let tc = null, best = Infinity;
            for (const b of (owner && owner.buildings) || []) {
                if (b.type !== 'town_center' || b.underConstruction || !(b.health > 0)) continue;
                const d = WarMath.hypot(b.x - unit.x, b.z - unit.z);
                if (d < best) { best = d; tc = b; }
            }
            if (tc) {
                if (r.farmRef && r.farmRef.health > 0 && !r.farmRef.assignedWorker) {
                    unit.farmRef = r.farmRef;
                    r.farmRef.assignedWorker = unit;
                } else if (r.harvestTarget) unit.harvestTarget = r.harvestTarget;
                unit.task = 'carrying';
                unit.isHarvesting = false;
                unit.isMoving = true;
                unit.targetX = tc.x;
                unit.targetZ = tc.z;
                return;
            }
        }
        if (r.farmRef && r.farmRef.health > 0 && !r.farmRef.assignedWorker) {
            unit.task = 'farm_work';
            unit.farmRef = r.farmRef;
            r.farmRef.assignedWorker = unit;
            unit.isMoving = true;
            unit.targetX = r.farmRef.x + (this.rand(unit, 'farm-spot') - 0.5) * 3;
            unit.targetZ = r.farmRef.z + (this.rand(unit, 'farm-spot') - 0.5) * 3;
            return;
        }
        if (r.harvestTarget && r.harvestTarget.amount > 0) {
            unit.task = 'harvesting';
            unit.harvestTarget = r.harvestTarget;
            unit.isHarvesting = false;
            unit.harvestTimer = 0;
            unit.isMoving = true;
            unit.targetX = r.harvestTarget.x + (this.rand(unit, 'node-spot') - 0.5) * 2;
            unit.targetZ = r.harvestTarget.z + (this.rand(unit, 'node-spot') - 0.5) * 2;
            return;
        }
        if (r.harvestTarget) {
            // The node ran dry during the fight: nearest discovered same-type node.
            unit.harvestTarget = r.harvestTarget;
            this.retargetDepletedWorker(unit, this.getOwner(unit));
            return;
        }
        // A scout picks its trip up where it left it. It was lost before: the worker
        // stood idle at the fight. (A builder or a repairer went back to its job above.)
        if (r.task === 'scouting' && Number.isFinite(r.targetX) && Number.isFinite(r.targetZ)) {
            unit.task = 'scouting';
            unit.isMoving = true;
            unit.targetX = r.targetX;
            unit.targetZ = r.targetZ;
        }
    }

    // Find nearest enemy unit to a given unit
    findNearestEnemyUnit(unit) {
        let nearest = null;
        let minDist = Infinity;
        
        this.renderer.units.forEach(other => {
            if (other.owner === unit.owner) return;
            if (other.health <= 0) return;
            const dx = other.x - unit.x;
            const dz = other.z - unit.z;
            const dist = Math.sqrt(dx*dx + dz*dz);
            if (dist < minDist) {
                minDist = dist;
                nearest = other;
            }
        });
        
        return nearest;
    }
    
    // Destroy a target (unit or building)
    // Called whenever damage lands. Purely presentational: spawns a throttled
    // battle ring in the world (max one per ~35-unit area / 5s), queues a minimap
    // ping, and records the event for the spectator action camera. No game effect.
    notifyCombat(x, z, attacker, target, damage) {
        if (this.sound) this.sound.combat(attacker, target);
        const now = Date.now();
        // Camera urgency is independent of the throttled visual pings below.
        if (this._actionCam && this.spectatorMode) {
            if (!this._director && typeof Director !== 'undefined') this._director = new Director(this);
            if (this._director) this._director.observeCombat(attacker, target, damage, now, x, z);
        }
        // World ring — throttled per coarse map cell so a melee doesn't strobe.
        this._pingCells = this._pingCells || {};
        const key = Math.round(x / 35) + ':' + Math.round(z / 35);
        if (!this._pingCells[key] || now - this._pingCells[key] > 5000) {
            this._pingCells[key] = now;
            this.renderer.spawnBattleRing(x, z);
        }
        // Minimap ping (drawn by updateMinimap, expires after 4s).
        this._combatPings = this._combatPings || [];
        this._combatPings.push({ x, z, until: now + 4000 });
        if (this._combatPings.length > 30) this._combatPings.shift();
        // Feed for the spectator action camera. THROTTLED PER CELL, like the battle
        // ring above it and for a sharper reason: every damage tick was pushed, so a
        // twenty-unit melee filled a 120-entry buffer in about a second and evicted
        // every other fight on the map. A second battle then did not exist as far as
        // the camera was concerned -- and "cut between two brawls" failed exactly when
        // one of them was big, which is when it matters. Found by staging two fights
        // and watching the director report one.
        //
        // One event per 25-unit cell per 350ms. That also makes the count a better
        // measure of a fight than raw ticks were: it now counts how much GROUND is
        // being fought over and for how long, instead of how many swings landed, so a
        // dense scrum no longer outranks a wide assault simply by hitting more often.
        this._combatEvents = this._combatEvents || [];
        this._camCells = this._camCells || {};
        const ck = Math.round(x / 25) + ':' + Math.round(z / 25);
        if (!this._camCells[ck] || now - this._camCells[ck] > 350) {
            this._camCells[ck] = now;
            this._combatEvents.push({ x, z, t: now });
            // Age, not count, is what the director reads (it filters to the last 6s);
            // the cap is only a backstop against a match nobody is watching.
            if (this._combatEvents.length > 400) this._combatEvents.shift();
        }
    }

    // Spectator action camera: toggled from the status bar. When on, the renderer
    // eases the camera toward the hottest recent fight and drifts gently when the
    // map is quiet. Any manual camera action switches it off — the user always wins.
    // Whatever the spectator currently has selected, as a camera subject — or null.
    // Derived from the selection rather than remembered separately: the selection is
    // what "the thing I am watching" means, and a second copy of that fact is how the
    // info card ended up showing one unit while the camera followed something else.
    _selectionAsCamSubject() {
        if (this.selectedBuilding && this.selectedBuilding.health > 0) {
            return { kind: 'ent', ent: this.selectedBuilding };
        }
        for (const ai of this.aiManager.aiPlayers) {
            const u = ai.units.find(x => x.selected && x.health > 0);
            if (u) return { kind: 'units', units: [u] };
        }
        return null;
    }

    // How much simulation the clock may advance right now. Both gates live here
    // rather than at the tick's source, so anything driving the sub-step loop obeys
    // both of them.
    //
    // SPEED multiplies game time against wall time. It is forced back to 1x while any
    // Wonder stands, and the reason is subtler than it looks: the hold is accumulated
    // from deltaTime, so it scales WITH the sim and the march-versus-wonder race is
    // preserved. What does not scale is a model's thinking time — at 2x a slow seat
    // gets half the decisions inside the same countdown. The decision budget is what
    // decides that race, so it is the thing to protect.
    //
    // TURN-BASED does not touch this. The match keeps running at the chosen speed while
    // seats think; fairness there comes from every seat reading the same snapshot and
    // every move landing at the same instant (see OpenAIAIManager.flushRound), not from
    // holding the world still.
    // Short, readable, and unmistakably machine-picked so nobody wonders whether they
    // typed it. Any string works — terrain hashes it — so this only has to be unique
    // enough that two matches minutes apart do not collide.
    static mintSeed() {
        return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); // rng-exempt: mints the seed itself
    }

    simBudget(ms) {
        return ms * this.simRate();
    }

    // Pause takes effect only once nothing is in flight; the AI manager makes that call
    // (it is the only thing that knows) and flips us to 'paused'.
    requestPause() {
        if (this.pauseState === 'running') {
            this.pauseState = 'pausing';
            if (this.openAIAIManager) this.openAIAIManager.noteMatchEvent({ kind: 'pauseRequested' });
        }
        if (this.ui && this.ui.updateSimSpeedButton) this.ui.updateSimSpeedButton();
    }
    resumeSim() {
        if (this.pauseState !== 'running' && this.openAIAIManager) this.openAIAIManager.noteMatchEvent({ kind: 'resumed' });
        this.pauseState = 'running';
        // Elapsed time is measured from lastFrameTime, which has been advancing all
        // through the pause. Without this the first tick back would hand the sim the
        // entire pause as one catch-up and the match would jump.
        this.lastFrameTime = Game.frameNow();
        if (this.ui && this.ui.updateSimSpeedButton) this.ui.updateSimSpeedButton();
    }
    isPaused() { return this.pauseState === 'paused'; }

    // Any Wonder on the map at all, finished or still going up — a rival can already
    // be marching at one that is half-built, so the race starts before it completes.
    anyWonderStanding() {
        const list = (this.renderer && this.renderer.buildings) || [];
        for (const b of list) if (b.isWonder && b.health > 0) return true;
        return false;
    }

    // 1 | 1.5 | 2 | 4. Returns what actually took effect, which is 1 while a Wonder stands.
    setSimSpeed(mult) {
        const before = this.simSpeed;
        this.simSpeed = [1, 1.5, 2, 4].includes(mult) ? mult : 1;
        if (this.simSpeed !== before && this.openAIAIManager && this.openAIAIManager.noteInput) this.openAIAIManager.noteInput('speed', null, { speed: this.simSpeed });
        // Requested and effective: a standing Wonder holds the match at 1x.
        if (this.simSpeed !== before && this.openAIAIManager) this.openAIAIManager.noteMatchEvent(
            { kind: 'speed', requested: mult, speed: this.simSpeed, effective: this.effectiveSimSpeed() });
        if (this.ui && this.ui.updateSimSpeedButton) this.ui.updateSimSpeedButton();
        return this.effectiveSimSpeed();
    }

    // A standing Wonder holds the match at 1x at most (b1021): 2x falls back to it, 1/2x
    // stays where it is.
    effectiveSimSpeed() {
        const set = this.simSpeed || 1;
        return this.anyWonderStanding() ? Math.min(set, Game.NORMAL_SIM_SPEED) : set;
    }
    // How long a Wonder must stand, in game ms.
    wonderHoldMs() { return (this.wonderRequired || 600) * 1000 * (this.wonderPace || 1); }

    toggleActionCam() {
        this._actionCam = !this._actionCam;
        // A fresh start each time it is switched on: shot history, per-player
        // airtime and the anti-repeat window all describe a viewing session, and
        // carrying them across a manual takeover would make the first shot back
        // an argument with a session nobody was watching.
        if (this._director) this._director.reset();
        // Switching it ON adopts whatever is already selected. "Follow the selected
        // unit" has to mean the same thing whichever order you do it in, and this
        // used to clear the subject unconditionally — so picking a unit and THEN
        // pressing Auto silently started a tour instead, while the unit stayed
        // selected and its card stayed on screen. Only the other order worked.
        this._camFollow = this._actionCam ? this._selectionAsCamSubject() : null;
        // Each session of auto-camera starts following again. A knob clicked during the
        // LAST session was an instruction about that session; carrying it over would
        // leave the fog pinned to a seat for reasons nobody can see any more.
        this._minimapFogManual = false;
        this._fogShotKey = null;
        // Handing control back hands the map back too: a fog left soloed on whichever
        // seat the camera happened to stop on is not a state anyone chose.
        if (!this._actionCam && this.minimapFogSeat != null) {
            this.minimapFogSeat = null;
            if (this.ui && this.ui.refreshMinimapFogKnobs) this.ui.refreshMinimapFogKnobs();
            this.updateMinimap();
        }
        const btn = document.getElementById('actionCamBtn');
        if (btn) btn.classList.toggle('sb-on', this._actionCam);
    }

    disableActionCam() {
        if (this._actionCam) this.toggleActionCam();
        if (this.renderer && this.renderer.cancelCameraMove) this.renderer.cancelCameraMove();
        // The replay has its own auto-camera toggle. Manual gestures must release
        // that too, or the next recorded turn steals the camera back.
        const screen = document.getElementById('analyzeScreen');
        if (screen && screen.classList.contains('active') && this.ui && this.ui.analyzer) {
            this.ui.analyzer.autoCam = false;
            this.ui.updateAnalyzerAutoCamButton();
        }
    }

    // The director's shot for this frame: { x, z, yaw, pitch, halfH, cut }.
    //
    // What stood here returned { x, z, zoom } and the renderer eased toward it
    // every frame. No yaw and no pitch meant the angle never changed in a whole
    // match, and easing toward the newest point meant every change of subject was
    // a PAN -- seconds of empty grass at constant speed between the things worth
    // watching. Both are properties of the SHAPE of the answer, which is why this
    // moved to js/director.js and started answering with shots instead: a subject,
    // a pose, a motion and a duration, cut between and moved within.
    //
    // The helpers stayed here (_resolveCamSubject, _subjectZoom,
    // _biggestArmyCluster). They answer "where is this subject", which is a
    // question about the game, not about the camera, and the director calls them.
    directorPose() {
        if (this._dirDebug === undefined) {
            this._dirDebug = /[?&]dir=1(&|$)/.test(location.search);
        }
        if (!this._director) this._director = new Director(this);
        const now = Date.now();
        const pose = this._director.update(now);
        if (this._dirDebug) this._director.renderDebug(now);
        this.followMinimapFogToShot();
        return pose;
    }

    // While the director is driving, the minimap shows the map of whoever is on
    // screen: solo the seat a single-seat shot is about, open it back up to every seat
    // for the shots that belong to nobody -- the overview, a brawl, two seats meeting.
    // Watching a raid through the raider's own fog is a different thing from watching
    // it through God's, and the director already knows which seat it picked.
    //
    // Spectator only. It moves the same field a click on the knobs moves and nothing
    // else, so it cannot touch game state, model state or the transcript.
    //
    // Only on a CHANGE of shot, not every frame: this runs from directorPose(), which
    // the renderer calls sixty times a second, and repainting the minimap at that rate
    // to set a field to the value it already holds is a cost that does not announce
    // itself.
    followMinimapFogToShot() {
        if (!this._actionCam || !this.spectatorMode) return;
        const shot = this._director && this._director.shot;
        const key = shot ? shot.key : null;
        let want = shot && shot.seat != null ? shot.seat : null;
        // With the model's view on, a shot about nobody keeps the seat it shows (b1314).
        // "Every seat" on the minimap is how a viewer ENDS that view, so opening the map
        // up for an overview or a brawl switched the view off at the first such shot --
        // it followed one or two seats and then was gone. A seat's shot still moves it.
        if (want == null && this.ui && this.ui.seatViewOn && this.ui.seatViewOn()) want = this.minimapFogSeat;
        if (key === this._fogShotKey && want === this._fogShotSeat) return;
        this._fogShotKey = key;
        this._fogShotSeat = want;
        this._minimapFogManual = false;
        if (this.minimapFogSeat === want) return;
        this.minimapFogSeat = want;
        if (this.ui && this.ui.refreshMinimapFogKnobs) this.ui.refreshMinimapFogKnobs();
        this.updateMinimap();
    }

    // Desired camera half-height for a director/follow subject: tight on a lone
    // unit, framed to the bounding radius of a group, medium on a building.
    _subjectZoom(subject) {
        if (!subject) return 34;
        if (subject.kind === 'ent') return (subject.ent && subject.ent.isWonder) ? 60 : 30;
        const live = (subject.units || []).filter(u => u.health > 0);
        if (live.length <= 1) return 17; // a single followed unit → close-up
        const cx = live.reduce((a, u) => a + u.x, 0) / live.length;
        const cz = live.reduce((a, u) => a + u.z, 0) / live.length;
        let r = 0;
        live.forEach(u => { r = Math.max(r, WarMath.hypot(u.x - cx, u.z - cz)); });
        return Math.max(22, Math.min(60, r * 1.5 + 14));
    }

    // Spectator click-to-inspect: pick the entity whose on-screen dot is
    // nearest the click (units win ties inside a building footprint), show its
    // stat card, and — when the action cam is on — follow it. Empty ground
    // clears the selection. Mirrors a player match's select-to-inspect.
    spectatorPick(clientX, clientY) {
        // Not on the analyzer screen. anMountStage turns spectatorMode ON so the replay
        // inherits the full spectator camera — which also arms the renderer's
        // click-to-inspect (it calls this whenever spectatorMode is set and the pointer
        // did not move). That ran on every click in the replay, AFTER the analyzer's own
        // capture-phase pick, and did two wrong things at once:
        //
        //   _clearSpectatorSelection() wiped the flag the analyzer had just set, without
        //   clearing renderer.selectedUnits — so the state read as one unit selected and
        //   no unit flagged, which is not a state selectUnit can produce;
        //
        //   and then it looked for a replacement among aiManager.aiPlayers, where a
        //   replay's entities do not live. They exist only in renderer.units. So it found
        //   nothing, cleared the selection and returned.
        //
        // The stat card survived because it is DOM, which is exactly why this presented
        // as a rendering fault and cost three rounds of ring size and ring colour work
        // before anyone looked at the flag.
        //
        // Same delegation rule as discoveryAt: on that screen the analyzer owns picking,
        // through anPickAt.
        const anScreen = document.getElementById('analyzeScreen');
        if (anScreen && anScreen.classList.contains('active')) return;
        const rnd = this.renderer;
        if (!rnd || !rnd.worldToScreen || !rnd.canvas) return;
        const rect = rnd.canvas.getBoundingClientRect();
        const px = clientX - rect.left, py = clientY - rect.top;
        let best = null, bestIsUnit = false, bestIsNode = false, bestScore = Infinity;
        const consider = (ent, isUnit, anchorY, radius, isNode = false) => {
            if (!ent || (isNode ? !(ent.amount > 0) : ent.health <= 0)) return;
            const s = rnd.worldToScreen(ent.x, anchorY, ent.z);
            if (!s) return;
            const d = WarMath.hypot(s.x - px, s.y - py);
            if (d > radius) return;
            // A unit standing on a building wins; a resource node yields to both.
            const score = d - (isUnit ? 8 : 0) + (isNode ? 6 : 0);
            if (score < bestScore) { bestScore = score; best = ent; bestIsUnit = isUnit; bestIsNode = isNode; }
        };
        // Resource nodes too (b1034): a tree, a stone or gold deposit, berries.
        ((this.terrain && this.terrain.resources) || []).forEach(n => consider(n, false, 0.5, 22, true));
        this.aiManager.aiPlayers.forEach(o => {
            // Anchor buildings at the GROUND BASE (y≈0), not the elevated centre:
            // in the isometric view the base is where a human instinctively
            // clicks, and the mesh centre projects well above it. Generous radius
            // since footprints are large.
            o.buildings.forEach(b => consider(b, false, 0.5, 60));
            o.units.forEach(u => consider(u, true, 1.2, 26));
        });
        this._clearSpectatorSelection();
        if (!best) {
            this._camFollow = null;
            this.ui.updateUnitInfo(null, null);
            return;
        }
        if (bestIsNode) {
            this._camFollow = null;
            this.ui.updateUnitInfo(null, null, best);
        } else if (bestIsUnit) {
            best.selected = true;
            this.ui.updateUnitInfo(best, null);
            this._camFollow = { kind: 'units', units: [best] };
        } else {
            this.selectedBuilding = best;
            this.ui.updateUnitInfo(null, best);
            this._camFollow = { kind: 'ent', ent: best };
        }
    }

    _clearSpectatorSelection() {
        this.getAllUnits().forEach(u => { if (u.selected) u.selected = false; });
        this.selectedBuilding = null;
    }

    // The most watch-worthy thing a player owns right now.
    _pickCamSubject(ai) {
        const wonder = ai.buildings.find(b => b.isWonder && b.health > 0);
        if (wonder) return { kind: 'ent', ent: wonder };
        const cluster = this._biggestArmyCluster(ai);
        if (cluster) return { kind: 'units', units: cluster };
        const site = [...ai.buildings].reverse().find(b => b.underConstruction && b.health > 0);
        if (site) return { kind: 'ent', ent: site };
        const tc = ai.buildings.find(b => b.type === 'town_center' && b.health > 0);
        if (tc) return { kind: 'ent', ent: tc };
        if (ai.buildings.length) return { kind: 'ent', ent: ai.buildings[0] };
        if (ai.units.length) return { kind: 'units', units: [ai.units[0]] };
        return null;
    }

    // Densest 40x40 cell of a player's military — "the army", camped or marching.
    _biggestArmyCluster(ai) {
        const mil = ai.units.filter(u => u.type !== 'worker' && u.health > 0);
        if (mil.length < 2) return null;
        const cells = new Map();
        mil.forEach(u => {
            const key = Math.round(u.x / 40) + ':' + Math.round(u.z / 40);
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key).push(u);
        });
        let best = null;
        cells.forEach(list => { if (!best || list.length > best.length) best = list; });
        return best;
    }

    // Live position of a tour subject; null once it died/finished (advance tour).
    _resolveCamSubject(subject) {
        if (!subject) return null;
        if (subject.kind === 'ent') {
            const e = subject.ent;
            return (e && e.health > 0) ? { x: e.x, z: e.z } : null;
        }
        const live = (subject.units || []).filter(u => u.health > 0);
        if (!live.length) return null;
        return {
            x: live.reduce((a, u) => a + u.x, 0) / live.length,
            z: live.reduce((a, u) => a + u.z, 0) / live.length
        };
    }

    // ---- Battle ledger -------------------------------------------------------
    // A model never watches a fight: the state is a snapshot and the shooting
    // happens while it is thinking. Damage, healing and losses accumulate into
    // location-clustered ENGAGEMENTS, serialized per player as "battles".
    //
    // CUMULATIVE per engagement, not per turn. A fight outlasts several turns
    // (a 5v5 runs 20-40s, a turn is 5-20s), and with the history compressed a
    // model cannot re-assemble per-turn fragments — it would only ever see
    // splinters of a battle it is trying to decide about.
    //
    // This also replaces the per-unit LOSS/KILL prose: two events per death
    // flooded the 14-slot recentEvents buffer in any real battle and evicted the
    // UNDER ATTACK warnings along with everything else.
    // Radius that counts as ONE fight. Sized off the map, not guessed: a base rings
    // its Town Center at 18-46 units (executeBuildStructure) so opposite corners of
    // one village sit ~92 apart, and a Wonder reaches 90 on its own. A tighter
    // radius shatters a single city assault — squads spread across the village
    // razing different buildings — into several unreadable "battles". Rival bases
    // spawn 400+ apart, so 90 unifies one siege while never merging two of them.
    static get BATTLE_RADIUS() { return 90; }
    // How far behind what it defends, away from the attacker, a defence's priests rally
    // (b1104): out of the fight's front, within healing reach (10.5) of it.
    static get ESCORT_BEHIND() { return 6; }
    static get BATTLE_QUIET_MS() { return 10000; }   // no blows for this long → the fight is over
    // ...but keep reporting it long after. A slow model can spend 20-30s on a turn,
    // so a short window meant the only record of a fight could expire between the
    // last blow and that player's next look at the board. MATCH time (b1110): it was
    // counted on the simulation's clock, which runs ahead of the match's -- about 3.7x
    // at 2x speed in asp67's match of 24 October, where a fight was gone 33 s after its
    // last blow, and two trebuchets lost between turns 50 s apart were never reported.
    static get BATTLE_KEEP_MS() { return 120000; }
    // Engagements held at once, across every player. Sized against KEEP_MS: entries
    // now linger nearly 5x longer, so the old cap of 4 would have run out of room in
    // any busy match and started dropping live fights to make space. 16 since b1110,
    // when KEEP_MS became match time and entries lived as much again longer at speed.
    static get BATTLE_MAX() { return 16; }

    _battleAt(x, z, open) {
        const now = this.simNow();
        const R = Game.BATTLE_RADIUS;
        this.pruneBattles();
        const near = this._battles.filter(e =>
            (now - e.lastAt) <= Game.BATTLE_QUIET_MS && WarMath.hypot(e.x - x, e.z - z) <= R);
        let b = near[0] || null;
        // Two fronts that grow together are ONE battle — models routinely split an
        // army across a village and then regroup on one spot, and separate buckets
        // would keep reporting halves of a fight that has become a single mass.
        for (let i = 1; i < near.length; i++) {
            this._mergeBattleInto(b, near[i]);
            const idx = this._battles.indexOf(near[i]);
            if (idx >= 0) this._battles.splice(idx, 1);
        }
        if (!b && open) {
            b = { x, z, startedAt: now, lastAt: now, sides: {} };
            this._battles.push(b);
            // Evict the STALEST, not the earliest inserted. At a two-minute window a
            // long siege is easily the oldest entry while still being the live one,
            // and shift() would have dropped it to make room for a fresh skirmish.
            while (this._battles.length > Game.BATTLE_MAX) {
                let stalest = 0;
                for (let i = 1; i < this._battles.length; i++) {
                    if (this._battles[i].lastAt < this._battles[stalest].lastAt) stalest = i;
                }
                this._battles.splice(stalest, 1);
            }
        }
        return b || null;
    }

    // Retire engagements nobody has touched in a while — kept well past the last
    // blow so a slow model still gets a turn to read how the fight ended.
    //
    // TIME-driven, and that is the point: this used to live inside _battleAt, which
    // only runs when a blow lands. So the moment the map went quiet — exactly when a
    // battle has just finished — nothing pruned, and the last entries rode along in
    // every state for the rest of the match. The one caller that reads _battles
    // outside combat (the state serializer) never filtered by age either.
    pruneBattles() {
        // Match time, not the simulation's (b1110): see BATTLE_KEEP_MS.
        const nowMatch = this.clock.matchMs;
        this._battles = (this._battles || []).filter(b => (nowMatch - this.matchMsAt(b.lastAt)) <= Game.BATTLE_KEEP_MS);
    }

    _mergeBattleInto(dst, src) {
        if (!dst || !src || dst === src) return;
        dst.startedAt = Math.min(dst.startedAt, src.startedAt);
        dst.lastAt = Math.max(dst.lastAt, src.lastAt);
        Object.entries(src.sides).forEach(([ownerId, s]) => {
            const d = dst.sides[ownerId] || (dst.sides[ownerId] = { involved: {}, lost: {} });
            Object.entries(s.involved).forEach(([type, e]) => {
                const t = d.involved[type] ||
                    (d.involved[type] = { ids: new Set(), dmgUnits: 0, dmgBuildings: 0, healed: 0 });
                e.ids.forEach(id => t.ids.add(id));
                t.dmgUnits += e.dmgUnits; t.dmgBuildings += e.dmgBuildings; t.healed += e.healed;
            });
            Object.entries(s.lost).forEach(([type, n]) => { d.lost[type] = (d.lost[type] || 0) + n; });
        });
        Object.entries(src.hit || {}).forEach(([ownerId, ids]) => {
            const hit = dst.hit || (dst.hit = {});
            const d = hit[ownerId] || (hit[ownerId] = new Set());
            ids.forEach(id => d.add(id));
        });
        Object.entries(src.struck || {}).forEach(([ownerId, byType]) =>
            Object.entries(byType).forEach(([type, ids]) => ids.forEach(id => this._noteStruck(dst, ownerId, type, id))));
    }

    // Who was struck, per owner and type (b1447). `involved` holds who struck or healed,
    // and the models' report was made of it alone: a village cut down without a blow back
    // read "9 workers involved, 24 lost", in half of all reports. The report joins the two
    // (OpenAIAIManager.battleSideJson). Kept beside the sides, as `hit` is: the chronicle
    // and the battle rings go on counting a side from its first blow.
    _noteStruck(battle, ownerId, type, id) {
        const all = battle.struck || (battle.struck = {}), mine = all[ownerId] || (all[ownerId] = {});
        (mine[type] || (mine[type] = new Set())).add(id);
    }

    _battleEntry(battle, ownerId, type) {
        const side = battle.sides[ownerId] || (battle.sides[ownerId] = { involved: {}, lost: {} });
        return side.involved[type] ||
            (side.involved[type] = { ids: new Set(), dmgUnits: 0, dmgBuildings: 0, healed: 0 });
    }

    // Damage OPENS an engagement — it is what a battle is made of. Attributed by
    // the attacker's own type, so towers and drafted workers show up as themselves.
    recordBattleDamage(attacker, target, amount) {
        if (!attacker || !target || !(amount > 0) || attacker.owner == null) return;
        // An easy rule-based seat keeps the peace until somebody strikes it (AIManager.atPeace).
        const struck = this.aiManager && this.aiManager.aiPlayers.find(p => p.id === target.owner);
        if (struck && struck.level === 'easy') struck._provoked = true;
        const b = this._battleAt(target.x, target.z, true);
        if (!b) return;
        const e = this._battleEntry(b, attacker.owner, attacker.type);
        e.ids.add(attacker.id);
        // Who was struck, per owner (b1040): a side's units that died without striking
        // back were in no count, so the chronicle told "lost 3 of 0". Kept beside the
        // sides, not in them. By type as well since b1447, for the models' report.
        if (target.owner != null && target.id != null) {
            const hit = b.hit || (b.hit = {});
            (hit[target.owner] || (hit[target.owner] = new Set())).add(target.id);
            this._noteStruck(b, target.owner, target.type, target.id);
        }
        // Razing a building is not the same achievement as killing an army, so the
        // two are never summed — infantry hit buildings at 1.5x and ranged at 0.5x,
        // which would make a siege look like a won field battle.
        const isBuilding = target.isWonder || !!(target.type && BUILDING_DEFS[target.type]);
        if (isBuilding) e.dmgBuildings += amount; else e.dmgUnits += amount;
        b.lastAt = this.simNow();
        // Drift toward where the blows land so a rolling fight stays ONE engagement.
        b.x += (target.x - b.x) * 0.05;
        b.z += (target.z - b.z) * 0.05;
    }

    // Healing only JOINS a fight, never opens one — otherwise priests topping units
    // up between battles would spawn phantom engagements across the map.
    recordBattleHealing(healer, amount) {
        if (!healer || !(amount > 0) || healer.owner == null) return;
        const b = this._battleAt(healer.x, healer.z, false);
        if (!b) return;
        const e = this._battleEntry(b, healer.owner, healer.type);
        e.ids.add(healer.id);
        e.healed += amount;
    }

    recordBattleLoss(victim) {
        if (!victim || victim.owner == null) return;
        const b = this._battleAt(victim.x, victim.z, false);
        if (!b) return;
        const side = b.sides[victim.owner] || (b.sides[victim.owner] = { involved: {}, lost: {} });
        side.lost[victim.type] = (side.lost[victim.type] || 0) + 1;
        if (victim.id != null) this._noteStruck(b, victim.owner, victim.type, victim.id);   // never more lost than involved
    }

    // Rolling per-player battle report. Serialized into the LLM game state as
    // "recentEvents" so a model learns about losses, kills and raids it can't
    // otherwise see (the state is a snapshot; deaths between turns were silent).
    // `ttl` is how many state builds the entry survives, defaulting to the 2 that
    // everything here has always used. A CONTACT passed 1 (until b1042): it is a sighting at a
    // moment, and a moment restated next turn reads as a second sighting -- the model
    // would see one scout twice and count two. What it saw stays in its own history,
    // which is where "where have they been roaming" is actually answered.
    logPlayerEvent(ownerObj, text, ttl) {
        if (!ownerObj) return;
        ownerObj.events = ownerObj.events || [];
        // "seq" is the state-build counter this event was logged under, and it is what
        // expires the event later. Wall-clock cannot do that job: turns are seconds
        // apart at 1x, a quarter of that at 4x, and a minute apart for a slow model, so
        // any fixed number of seconds means something different for every player in the
        // same match. A turn count means the same thing for all of them.
        ownerObj.events.push({ at: this.simNow(), seq: ownerObj._turnSeq || 0, text,
                               ttl: (typeof ttl === 'number' && ttl > 0) ? ttl : 2 });
        if (ownerObj.events.length > 14) ownerObj.events.shift();
    }

    // A durable record of buildings a player has lost, read back for the same window
    // the battle ledger uses.
    //
    // The prose LOSS line above already says it — but into recentEvents, which expires
    // by DISPLACEMENT, not time: 14 slots, of which the model is shown 8, and busiest
    // precisely while things are being destroyed. So the notice was routinely evicted
    // before the owner's next turn, and a building simply vanished from
    // friendlyBuildings with nothing left pointing at it. Unit deaths were moved out of
    // that buffer into the battle ledger for exactly this reason; buildings were left
    // behind. The battle ledger does count them, but as a bare type tally inside an
    // engagement — and only when one was already open near the spot, since
    // recordBattleLoss will not start one.
    noteBuildingLoss(ownerObj, building, killerOwner) {
        if (!ownerObj || !building) return;
        const list = ownerObj._lostBuildings || (ownerObj._lostBuildings = []);
        list.push({
            at: this.simNow(),
            type: building.type,
            wonder: !!building.isWonder,
            x: Math.round(building.x),
            z: Math.round(building.z),
            to: (killerOwner && killerOwner !== ownerObj) ? this.ownerName(killerOwner) : null
        });
        // Bound the array; the AGE rule lives at the read side so a quiet map cannot
        // leave a stale entry sitting in the state (the mistake the battle ledger made).
        if (list.length > 25) list.splice(0, list.length - 25);
    }

    // How a player is REFERRED TO in anything a model reads: battles, UNDER ATTACK
    // and LOSS/KILL events, recentLosses.to, the Wonder countdown.
    //
    // This used to answer with the civilization, which is exactly wrong for the
    // benchmark case: a controlled run gives all four seats the SAME civ, so three
    // different rivals all came back "greek" and no report could be attributed to
    // anyone. The seat id is the key the model already holds — gameStats.opponents[].id,
    // enemyBuildings[].owner, enemyUnits[].owner — so naming seats by it is what makes
    // "who is hitting me" joinable with "who is where". The civ is still one lookup
    // away in gameStats.opponents.
    ownerName(o) { return this.seatLabel(o); }

    // The ONE name a rival has in everything a model reads, and the only thing that
    // changed: ai.id is untouched, every `entity.owner === ai.id` still compares raw
    // ids, and nothing about identity moved. This is a label applied at the boundary.
    //
    // "ai_3naqjagyz" was chosen for a real reason -- a controlled run gives all four
    // seats the SAME civ, so "greek" named three rivals at once and no battle report
    // could be attributed. The id fixed that and cost readability: a closing statement
    // about ai_3naqjagyz means nothing to anyone watching. civ + seat keeps the
    // property that mattered (greek-1 .. greek-4 are still four distinct rivals) and
    // reads as words.
    //
    // Takes an owner OBJECT or a raw id string, because half the call sites hold one
    // and half hold the other. Unresolvable ids fall through unchanged rather than
    // becoming "an enemy" -- losing information is worse than an ugly token.
    //
    // NOT the model's display name. That is the most readable option and it would tell
    // every seat which models it is playing against, which is a change to what the
    // benchmark measures rather than a change to how it reads.
    seatLabel(o) {
        if (!o) return 'an unknown force';
        if (o === this.player || o === 'player') return 'player';
        const list = (this.aiManager && this.aiManager.aiPlayers) || [];
        const ai = (typeof o === 'string') ? list.find(a => a.id === o) : o;
        if (!ai) return typeof o === 'string' ? o : 'an enemy';
        const seat = (ai.seat != null) ? ai.seat + 1 : (list.indexOf(ai) + 1);
        return `${ai.civilization || 'seat'}-${seat > 0 ? seat : '?'}`;
    }

    destroyTarget(target) {
        // isWonder: civ-unique buildings (pyramid/firetemple/…) are NOT in
        // BUILDING_DEFS — without this a razed Wonder took the UNIT removal path,
        // stayed in its owner's buildings list forever and blocked them from ever
        // building another Wonder ("already building or holding a Wonder").
        const isBuilding = target.isWonder || (target.type && BUILDING_DEFS[target.type]);
        if (isBuilding) this.refundUnstartedSite(target);   // a trebuchet site never begun (b1110)

        // Battle report for both sides, before any list surgery. Specific types
        // on BOTH ends ("your warrior was eliminated by X's tower"), so a model
        // reads exactly what it lost and what killed it — workers, military and
        // buildings alike all die through here.
        const victimOwner = isBuilding ? this.getOwnerByBuilding(target) : this.getOwner(target);
        const killerOwner = target._lastAttacker ? this.getOwner(target._lastAttacker) : null;
        const at = `(${Math.round(target.x)}, ${Math.round(target.z)})`;
        const label = isBuilding ? (target.isWonder ? 'Wonder' : target.type) : target.type;
        const killer = target._lastAttacker;
        const killerLabel = killer ? (killer.isWonder ? 'Wonder' : killer.type) : null;
        // Unit casualties go to the battle ledger (aggregated per engagement, for
        // BOTH sides). They used to be two prose events per death, which flooded the
        // 14-slot recentEvents buffer in any real fight and evicted the UNDER ATTACK
        // warnings with it. BUILDINGS still get prose: losing one is rare, singular
        // and strategically distinct, so it deserves to be said out loud.
        if (target.isWonder) this.noteWonder(target, 'lost');
        this.recordBattleLoss(target);
        if (isBuilding) {
            if (victimOwner) {
                // No LOSS/KILL prose line since b1042: the loss is in lostBuildings and
                // the battle; the kill in the battle and in enemyBuildings, where it no
                // longer stands once its spot is seen.
                this.noteBuildingLoss(victimOwner, target, killerOwner);
            }
        }

        // (The population cap is re-derived AFTER the list surgery below, once
        // this building is really gone — see recomputeMaxPopulation.)

        if (isBuilding) {
            // Capture visibility before removal, then let sound use the actual falling pieces.
            const visible = target.mesh?.visible !== false;
            if (target.owner === 'player') {
                this.removeBuilding(target);
            } else {
                // AI building
                const ai = this.aiManager.aiPlayers.find(a => a.buildings.includes(target));
                if (ai) {
                    const idx = ai.buildings.indexOf(target);
                    if (idx > -1) ai.buildings.splice(idx, 1);
                }
                this.renderer.killBuilding(target); // crumble + dust instead of popping away
            }
            this.sound?.buildingLost(target, visible);
        } else {
            if (target.owner === 'player') {
                this.removeUnit(target);
            } else {
                // AI unit
                const ai = this.aiManager.aiPlayers.find(a => a.units.includes(target));
                if (ai) {
                    const idx = ai.units.indexOf(target);
                    if (idx > -1) ai.units.splice(idx, 1);
                    // Update at removal, before another command or snapshot can read
                    // the old count. Headless matches do not run the browser HUD tick.
                    ai.resources.updatePopulation(Game.populationOf(ai.units));
                }
                this.renderer.killUnit(target); // tip over + fade instead of vanishing
            }
        }

        // Losing a house/Town Center takes its population slots with it. Re-derive
        // the cap from what is LEFT standing (never subtract) — run after the list
        // surgery above so the wreck is already out of the count.
        if (isBuilding && victimOwner) this.recomputeMaxPopulation(victimOwner);

        // A Town Center just fell (razed or demolished — destroyOwnBuilding comes
        // through here too). Run this AFTER the list surgery above so the wreck no
        // longer counts as a drop-off.
        if (isBuilding && target.type === 'town_center' && victimOwner) {
            this.onTownCenterLost(victimOwner);
        }
    }

    // Keep an owner's economy honest after a Town Center dies.
    //   - One still standing: re-aim every hauler at the nearest SURVIVING
    //     drop-off, so nobody marches on to deliver into a crater.
    //   - None left: the delivery economy is pointless, so idle every worker
    //     whose job ends at a drop-off (harvesting, hauling, farming). They stop
    //     hauling to a hole / mining into a full pack and read as IDLE — free to
    //     be re-tasked (e.g. to rebuild). Goods in hand are lost, same as the
    //     fill-up-with-no-Town-Center path already does.
    // Builders are spared (one may be putting up the replacement Town Center), as
    // are repairers, scouts and drafted fighters — their work still means something.
    onTownCenterLost(owner) {
        if (!owner || !owner.units || !owner.buildings) return 0;
        const drops = owner.buildings.filter(b => b.type === 'town_center' && !b.underConstruction && b.health > 0);
        if (drops.length) {
            owner.units.forEach(u => {
                if (u.type !== 'worker' || u.health <= 0) return;
                if (u.task !== 'carrying' || !u.carryingResource) return;
                let best = null, bd = Infinity;
                drops.forEach(tc => { const d = WarMath.hypot(tc.x - u.x, tc.z - u.z); if (d < bd) { bd = d; best = tc; } });
                if (best) { u.targetX = best.x; u.targetZ = best.z; u.isMoving = true; }
            });
            return 0;
        }
        let idled = 0;
        owner.units.forEach(u => {
            if (u.type !== 'worker' || u.health <= 0) return;
            if (u.task === 'building' || u.isBuilding) return;   // may be rebuilding the Town Center
            if (u.task === 'repairing') return;
            if (u.isAttacking || u.attackTarget) return;         // drafted defenders keep fighting
            const economic = u.task === 'harvesting' || u.task === 'carrying' || u.task === 'farm_work' || !!u.farmRef;
            if (!economic) return;
            if (u.farmRef && u.farmRef.assignedWorker === u) u.farmRef.assignedWorker = null;
            u.farmRef = null;
            u.task = null;
            u.harvestTarget = null;
            u.isHarvesting = false;
            u.harvestTimer = 0;
            u.carryingResource = false;
            u.carryingResourceType = null;
            u.harvestAmount = 0;
            u.isMoving = false;
            u.targetX = u.x;
            u.targetZ = u.z;
            idled++;
        });
        if (idled) console.log(`[Game] ${this.ownerName(owner)} lost its last Town Center — ${idled} worker(s) idled (nowhere to deliver).`);
        return idled;
    }

    // The mirror of onTownCenterLost: a Town Center stands again, so the delivery
    // economy can restart. Anyone still holding goods walks them to the new
    // centre, and idle hands go back onto fields that lost their farmhand when
    // the drop-off vanished — a farm only produces while a worker is assigned,
    // and NO model action can staff one (the builder normally becomes its
    // farmer), so without this a rebuilt base would leave its fields dead.
    onTownCenterBuilt(owner) {
        if (!owner || !owner.units || !owner.buildings) return 0;
        const drops = owner.buildings.filter(b => b.type === 'town_center' && !b.underConstruction && b.health > 0);
        if (!drops.length) return 0;
        const nearestTC = (x, z) => drops.reduce((best, tc) =>
            (!best || WarMath.hypot(tc.x - x, tc.z - z) < WarMath.hypot(best.x - x, best.z - z)) ? tc : best, null);
        const busy = u => u.isAttacking || u.attackTarget || u.isBuilding || u.task === 'building' || u.task === 'repairing';
        let resumed = 0;

        // Still holding goods with nowhere to put them → deliver to the new centre.
        owner.units.forEach(u => {
            if (u.type !== 'worker' || u.health <= 0 || busy(u)) return;
            if (!u.carryingResource || !(u.harvestAmount > 0)) return;
            const tc = nearestTC(u.x, u.z);
            if (!tc) return;
            u.task = 'carrying';
            u.targetX = tc.x;
            u.targetZ = tc.z;
            u.isMoving = true;
            resumed++;
        });

        // Idle hands back onto unmanned fields.
        owner.buildings.forEach(f => {
            if (f.type !== 'farm' || f.underConstruction || f.health <= 0) return;
            if (f.assignedWorker && f.assignedWorker.health > 0 && f.assignedWorker.farmRef === f) return;
            const hand = this.idleHandFor(owner, f);   // the nearest, and none from afar (b1501)
            if (!hand) return;
            f.assignedWorker = hand;
            hand.farmRef = f;
            hand.task = 'farm_work';
            hand.isMoving = true;
            hand.targetX = f.x + (this.rand(hand, 'farm-spot') - 0.5) * 3;
            hand.targetZ = f.z + (this.rand(hand, 'farm-spot') - 0.5) * 3;
            resumed++;
        });

        if (resumed) console.log(`[Game] ${this.ownerName(owner)} has a Town Center again — ${resumed} worker(s) back to work.`);
        return resumed;
    }

    isResourceNode(x, z) {
        return this.terrain.resources.some(r => 
            Math.abs(r.x - x) < 3 && Math.abs(r.z - z) < 3
        );
    }

    selectUnit(unit) {
        this.renderer.selectUnit(unit);
        this.updateUnitInfo(unit, null); // routes through the menu-refresh hook
    }

    selectBuilding(building) {
        // Deselect previous building first
        if (this.selectedBuilding && this.selectedBuilding !== building) {
            if (this.selectedBuilding.mesh) {
                this.selectedBuilding.mesh.children.forEach(child => {
                    if (child.material && child.material.emissive) {
                        child.material.emissive.setHex(0x111111);
                    }
                });
            }
            this.selectedBuilding.selected = false;
        }
        
        this.renderer.deselectAll();
        building.selected = true;
        this.selectedBuilding = building;
        
        if (building.mesh) {
            building.mesh.children.forEach(child => {
                if (child.material && child.material.emissive) {
                    // Use brighter highlight for selected building
                    child.material.emissive.setHex(0x555555);
                }
            });
        }
        this.updateUnitInfo(null, building); // routes through the menu-refresh hook
    }

    buildStructure(buildingType) {
        const civForBuild = getCivilization(this.player.civilization);
        const buildingDef = getBuildingDef(buildingType) ||
            (civForBuild?.uniqueBuildings || []).find(b => b.id === buildingType);
        if (!buildingDef) return;

        // Wonder: Iron-age, one at a time, hold 600s (wonderRequired) to win.
        if (buildingDef.type === 'wonder') {
            const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
            const reqAge = buildingDef.requiredAge || 'iron';
            if (ageOrder.indexOf(this.player.age) < ageOrder.indexOf(reqAge)) {
                this.ui.showErrorMessage(t('msg.wonderNeedsAge', { age: this.ui.getAgeName(reqAge) }));
                return;
            }
            if (this.player.buildings.some(b => b.isWonder)) {
                this.ui.showErrorMessage(t('msg.wonderAlready'));
                return;
            }
            if (!this.player.resources.hasResources(buildingDef.cost)) {
                this.ui.showErrorMessage(t('msg.notEnough'));
                return;
            }
            this.renderer.isPlacingBuilding = true;
            this.renderer.placingBuildingType = buildingType;
            this.player.pendingBuildings = [{ type: buildingType, def: buildingDef, x: 0, z: 0 }];
            this.renderer.showBuildingPreview(buildingType, 0, 0);
            this.ui.showBuildingPlacementHint(buildingDef.name);
            return;
        }

        // Check if building requires a tech
        if (buildingDef.requiresTech && !this.player.researchedTechs[buildingDef.requiresTech]) {
            const civ = getCivilization(this.player.civilization);
            const tech = civ.techTree[buildingDef.requiresTech];
            this.ui.showErrorMessage(t('msg.needsTech', { tech: tg(tech?.name || buildingDef.requiresTech) }));
            return;
        }

        // Check max farm limit
        if (buildingType === 'farm') {
            const existingFarms = this.player.buildings.filter(b => b.type === 'farm').length;
            if (existingFarms >= 15) {
                this.ui.showErrorMessage(t('msg.maxFarms'));
                return;
            }
        }

        if (!this.player.resources.hasResources(buildingCost(buildingDef, this.player.age))) {
            this.ui.showErrorMessage(t('msg.notEnough'));
            return;
        }

        // Start building placement mode
        this.renderer.isPlacingBuilding = true;
        this.renderer.placingBuildingType = buildingType;
        this.player.pendingBuildings = [{
            type: buildingType,
            def: buildingDef,
            x: 0,
            z: 0
        }];
        
        // Show building preview
        this.renderer.showBuildingPreview(buildingType, 0, 0);
        
        this.ui.showBuildingPlacementHint(buildingDef.name);
    }
    
    confirmBuildingPlacement(x, z) {
        if (!this.player.pendingBuildings || this.player.pendingBuildings.length === 0) return;
        
        const pendingBuilding = this.player.pendingBuildings[0];
        
        // Check if position is valid
        if (!this.renderer.isValidBuildingPosition(x, z, pendingBuilding.type)) {
            this.ui.showErrorMessage(t('msg.badPos'));
            this.cancelBuildingPlacement();
            return;
        }
        if (pendingBuilding.type === 'tower' && this.towerSiteBlockedBy(this.player.id || 'player', x, z)) {
            this.ui.showErrorMessage(t('msg.towerNearEnemyTC', { n: Game.TOWER_TC_EXCLUSION }));
            this.cancelBuildingPlacement();
            return;
        }

        // A trebuchet is built by an engineer (b1110).
        if (Game.isTrebuchetBuilding(pendingBuilding.type)) {
            const engineer = this.pickEngineer(this.player, { x, z });
            if (!engineer) {
                this.ui.showErrorMessage(t('msg.needsEngineer'));
                this.cancelBuildingPlacement();
                return;
            }
            // Paid now, returned if destroyed before work begins (b1110): refundUnstartedSite.
            const cost = buildingCost(pendingBuilding.def, this.player.age);
            this.player.resources.spendResources(cost);
            const site = createBuilding(pendingBuilding.type, x, z, 'player', this.player.civilization, { underConstruction: true, age: this.player.age });
            site._prepaid = { ...cost };
            this.addBuilding(site);
            this.sendEngineer(engineer, site, 'building');
            this.cancelBuildingPlacement();
            return;
        }
        // Pick a builder before spending (only idle workers build; a busy worker is
        // borrowed only at the population cap and resumes its task afterwards).
        const pick = this.pickBuilder(this.player, { x, z });
        if (pick.error === 'no_workers') {
            this.ui.showErrorMessage(t('msg.noBuilder'));
            this.cancelBuildingPlacement();
            return;
        }
        if (pick.error === 'no_idle') {
            this.ui.showErrorMessage(t('msg.noIdleBuilder'));
            this.cancelBuildingPlacement();
            return;
        }

        // Spend resources
        this.player.resources.spendResources(buildingCost(pendingBuilding.def, this.player.age));

        // Create a construction site and send the chosen worker to build it
        const building = createBuilding(pendingBuilding.type, x, z, 'player', this.player.civilization, { underConstruction: true, age: this.player.age });
        this.addBuilding(building);
        this.applyBuilder(pick, building);
        this.sound?.notify('command');
        // Borrowed a gatherer (no one was idle): say so — it returns by itself.
        if (pick.restore) this.ui.showInfoMessage(t('msg.builderBorrowed'));

        // Remove from pending
        this.player.pendingBuildings.shift();
        
        // Cancel placement mode
        this.cancelBuildingPlacement();
        
        this.ui.closeMenus();
    }
    
    cancelBuildingPlacement() {
        this.renderer.isPlacingBuilding = false;
        this.renderer.placingBuildingType = null;
        this.renderer.removeBuildingPreview();
        this.player.pendingBuildings = [];
        this.ui.hideBuildingPlacementHint();
    }

    trainUnit(unitType, trainerId = null) {
        const unitDef = getUnitDefFor(this.player.civilization, unitType);
        if (!unitDef) return;

        // Check population limit
        if (Game.populationFull(this.player)) {
            this.ui.showErrorMessage(t('msg.popLimit'));
            return;
        }

        // A unit behind a research of its own (b1060).
        const gate = typeof unitTechMissing === 'function' ? unitTechMissing(this.player, unitType) : null;
        if (gate) {
            const tech = getCivilization(this.player.civilization).techTree[gate];
            this.ui.showErrorMessage(t('msg.unitNeedsTech', { tech: tech ? tg(tech.name) : gate }));
            return;
        }

        // Buildings (finished) that can train this unit.
        const trainers = this.player.buildings.filter(b => {
            if (b.underConstruction) return false;
            if (b.type === 'town_center' && unitType === 'worker') return true;
            return b.trainOptions && b.trainOptions.includes(unitType);
        });

        if (trainers.length === 0) {
            this.ui.showErrorMessage(t('msg.noTrainBuilding'));
            return;
        }

        // Epoch gate: a bronze warrior must not come out of a neolithic barracks.
        // (The LLM path already checks its train tiers; this human path didn't.)
        const unitTier = unitDef.tier || unitDef.requiredAge;
        if (unitTier) {
            const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
            if (ageOrder.indexOf(unitTier) > ageOrder.indexOf(this.player.age)) {
                this.ui.showErrorMessage(t('msg.unitNeedsAge', { age: this.ui.getAgeName(unitTier) }));
                return;
            }
        }

        // The train menu passes the id of the building it was opened for: honour
        // that choice — the unit spawns at the producing building, so with several
        // Town Centers (or barracks/stables/archery ranges) it must be the one the
        // player actually selected, not the first free one in build order. If the
        // chosen building is busy, say so instead of silently producing elsewhere.
        let trainingBuilding = null;
        const requested = trainerId ? trainers.find(b => b.id === trainerId) : null;
        if (requested) {
            if (requested.isProducing) {
                this.ui.showErrorMessage(t('msg.buildingBusy'));
                return;
            }
            trainingBuilding = requested;
        } else {
            // No building context (or it no longer exists): first FREE trainer —
            // never silently overwrite a building mid-production.
            trainingBuilding = trainers.find(b => !b.isProducing);
        }
        if (!trainingBuilding) {
            this.ui.showErrorMessage(t('msg.buildingBusy'));
            return;
        }

        if (!this.player.resources.hasResources(unitDef.cost)) {
            this.ui.showErrorMessage(t('msg.notEnough'));
            return;
        }

        this.player.resources.spendResources(unitDef.cost);
        trainingBuilding.isProducing = true;
        trainingBuilding.productionType = unitType;
        trainingBuilding.productionDuration = 5000;
        trainingBuilding.productionProgress = 0;
        this.sound?.notify('command');

        this.ui.closeMenus();
    }

    researchTech(techId, researchBuilding) {
        const civ = getCivilization(this.player.civilization);
        const tech = civ.techTree[techId];
        if (!tech) return;

        // Check if already researched (one-time purchase)
        if (this.player.researchedTechs[techId]) {
            this.ui.showErrorMessage(t('msg.alreadyResearched'));
            return;
        }

        // Check if currently researching
        if (this.player.currentResearch) {
            this.ui.showErrorMessage(t('msg.researching'));
            return;
        }

        // Check if researching at the correct building
        if (tech.researchAt !== researchBuilding?.type) {
            this.ui.showErrorMessage(t('msg.techNotHere'));
            return;
        }

        // Check prerequisites
        if (tech.requires) {
            for (const req of tech.requires) {
                if (!this.player.researchedTechs[req]) {
                    const reqTech = civ.techTree[req];
                    this.ui.showErrorMessage(t('msg.prereqNotResearched', { tech: tg(reqTech?.name || req) }));
                    return;
                }
            }
        }

        // Check age requirement
        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        if (tech.requiredAge && ageOrder.indexOf(tech.requiredAge) > ageOrder.indexOf(this.player.age)) {
            this.ui.showErrorMessage(t('msg.techLaterAge'));
            return;
        }

        const costMultiplier = this.player.techCostMultiplier || 1;
        const adjustedCost = {
            food: Math.floor((tech.cost.food || 0) * costMultiplier),
            wood: Math.floor((tech.cost.wood || 0) * costMultiplier),
            stone: Math.floor((tech.cost.stone || 0) * costMultiplier),
            gold: Math.floor((tech.cost.gold || 0) * costMultiplier)
        };

        if (!this.player.resources.hasResources(adjustedCost)) {
            this.ui.showErrorMessage(t('msg.notEnough'));
            return;
        }

        this.player.resources.spendResources(adjustedCost);
        
        // Start research progress
        this.player.currentResearch = {
            techId: techId,
            building: researchBuilding,
            progress: 0,
            duration: tech.researchTime || 15000
        };
        this.sound?.notify('command');
        
        this.ui.closeMenus();
    }

    completeResearch(techId, tech, owner) {
        owner = owner || this.player;
        
        // Mark as researched
        owner.researchedTechs[techId] = true;
        
        // Apply tech effect
        this.applyTechEffect(techId, tech, owner);
        
        // Update research options on buildings (only for human player)
        if (owner === this.player) {
            this.updateBuildingResearchOptions();
        }
        
        // Clear current research
        owner.currentResearch = null;
    }

    applyTechEffect(techId, tech, owner) {
        owner = owner || this.player;
        
        // Apply stat bonuses to existing units
        if (tech.bonus) {
            this.applyBonusToUnits(tech.bonus, tech.appliesTo, owner);
        }
        
        // Apply unlocks
        if (tech.unlocks) {
            if (tech.unlocks.buildings) {
                for (const bldg of tech.unlocks.buildings) {
                    owner.unlockedBuildings[bldg] = true;
                }
            }
            if (tech.unlocks.unitTypes) {
                for (const unit of tech.unlocks.unitTypes) {
                    owner.unlockedUnits[unit] = true;
                }
            }
        }
        
        // Apply special bonuses
        if (tech.bonus) {
            if (tech.bonus.harvestRate && tech.appliesTo === 'worker') {
                // To hundredths: 1.1 + 0.1 is 1.2000000000000002, and a seat reads this figure.
                owner.workerHarvestBonus = Math.round(((owner.workerHarvestBonus || 1) + tech.bonus.harvestRate) * 100) / 100;
            }
            if (tech.bonus.buildSpeed && tech.appliesTo === 'worker') {
                owner.workerBuildSpeedBonus = (owner.workerBuildSpeedBonus || 1) + tech.bonus.buildSpeed;
            }
            if (tech.bonus.speed && tech.appliesTo === 'worker') {
                owner.workerSpeedBonus = (owner.workerSpeedBonus || 1) + tech.bonus.speed;
            }
            if (tech.bonus.trainSpeed) {
                owner.trainSpeedBonus = (owner.trainSpeedBonus || 1) + tech.bonus.trainSpeed;
            }
            if (tech.bonus.healPower) {
                owner.healPowerBonus = (owner.healPowerBonus || 0) + tech.bonus.healPower;
            }
            // Fire Arrows: ranged units' damage against buildings (combatMultiplier).
            if (tech.bonus.buildingDamage && tech.appliesTo === 'ranged') {
                owner.rangedBuildingBonus = (owner.rangedBuildingBonus || 0) + tech.bonus.buildingDamage;
            }
        }
    }

    // One unit, one tech bonus — shared by the research-time retrofit
    // (applyBonusToUnits) and the spawn-time catch-up (applyResearchedBonusesToUnit).
    applyBonusToOneUnit(bonus, appliesTo, unit) {
        // A siege engine takes no soldier's or worker's tech (b1110): an attack bonus
        // would give it a weapon, a health bonus would break its flat engine health.
        if (unit && unit.unitType === 'siege') return;
        // Track Reading (b1467): scouts only, a flat sight that replaces every multiplier.
        if (appliesTo === 'scouts') {
            if (bonus.scoutSight && Game.isScout(unit)) unit.scoutSight = bonus.scoutSight;
            return;
        }
        // 'all_units' bonuses hit workers AND military alike (Greek Farsight).
        if (appliesTo === 'all_units') {
            if (bonus.visionRange) unit.visionBonus = (unit.visionBonus || 1) + bonus.visionRange;
            return;
        }
        if (unit.type === 'worker' && appliesTo === 'worker') {
            if (bonus.speed) unit.speed *= (1 + bonus.speed);
            if (bonus.harvestRate) unit.harvestRate *= (1 + bonus.harvestRate);
            // Not buildSpeed (b1267). A site advances by the worker's own speed times its
            // owner's bonus (updateWorkerTasks), and the research already raises the
            // owner's: raised here as well, Pottery's +25% built 56% faster.
        } else if (appliesTo === 'all_military' || appliesTo === unit.unitType) {
            if (bonus.attack) unit.attack += bonus.attack;
            if (bonus.health) {
                unit.health = Math.min(unit.health + bonus.health, unit.maxHealth + bonus.health);
                unit.maxHealth += bonus.health;
            }
            if (bonus.range) unit.range = unit.unitType === 'ranged'
                ? Math.min((typeof BUILDING_DEFS !== 'undefined' && BUILDING_DEFS.tower?.range) || 18, unit.range + bonus.range)
                : unit.range + bonus.range;
            if (bonus.speed) unit.speed *= (1 + bonus.speed);
        }
    }

    // A freshly trained unit gets every already-researched bonus applied, so
    // "Quick Hands" & co. hold for the WHOLE eligible population — createUnit
    // bakes raw def stats, which silently split the roster into fast veterans
    // and slow recruits after a research.
    applyResearchedBonusesToUnit(unit, owner) {
        if (!unit || !owner || !owner.researchedTechs) return;
        const civ = getCivilization(owner.civilization || this.player.civilization);
        if (!civ || !civ.techTree) return;
        Object.keys(owner.researchedTechs).forEach(techId => {
            if (!owner.researchedTechs[techId]) return;
            const tech = civ.techTree[techId];
            if (tech && tech.bonus) this.applyBonusToOneUnit(tech.bonus, tech.appliesTo, unit);
        });
    }

    applyBonusToUnits(bonus, appliesTo, owner) {
        owner = owner || this.player;
        owner.units.forEach(unit => {
            this.applyBonusToOneUnit(bonus, appliesTo, unit);
        });
        
        // Also update health bars in renderer
        owner.units.forEach(unit => {
            if (unit.healthBar) {
                const hp = unit.health / unit.maxHealth;
                if (hp > 0.6) unit.healthBar.material.color.setHex(0x00ff00);
                else if (hp > 0.3) unit.healthBar.material.color.setHex(0xffff00);
                else unit.healthBar.material.color.setHex(0xff0000);
            }
        });
    }

    updateBuildingResearchOptions() {
        const civ = getCivilization(this.player.civilization);
        const techs = civ.techTree || {};
        
        this.player.buildings.forEach(building => {
            if (building.canResearch) {
                building.researchOptions = Object.keys(techs).filter(techId => {
                    const tech = techs[techId];
                    return tech.researchAt === building.type;
                });
            }
        });
    }

    upgradeAge(newAge) {
        const ages = ['stone', 'neolithic', 'bronze', 'iron'];
        const currentIdx = ages.indexOf(this.player.age);
        const newIdx = ages.indexOf(newAge);

        if (newIdx <= currentIdx) return;

        // Check if currently upgrading
        if (this.player.currentAgeUpgrade) {
            this.ui.showErrorMessage(t('msg.upgradeRunning'));
            return;
        }

        // Shared cost table (civilizations.js) — same numbers the AI/LLM players pay.
        const cost = AGE_COSTS[newAge];
        if (!this.player.resources.hasResources(cost)) {
            this.ui.showErrorMessage(t('msg.notEnough'));
            return;
        }

        this.player.resources.spendResources(cost);
        
        // Start age upgrade progress (30 seconds base)
        this.player.currentAgeUpgrade = {
            targetAge: newAge,
            progress: 0,
            duration: 30000  // 30 seconds for age upgrade
        };
        this.sound?.notify('command');

        this.ui.closeMenus();
    }

    completeAgeUpgrade(targetAge, owner) {
        owner = owner || this.player;
        owner.age = targetAge;

        // Update train options for all military buildings based on new age
        if (owner === this.player) {
            this.updateMilitaryTrainOptions();
        } else {
            // Update AI building train options
            owner.buildings.forEach(building => {
                const options = getTrainOptionsForBuilding(building.type, targetAge, owner.civilization);
                if (options.length > 0) {
                    building.trainOptions = options;
                }
            });
        }

        // Upgrade existing field units to match new age tier
        this.upgradeFieldUnits(targetAge, owner);

        // Morph existing buildings to the new epoch (look + HP)
        this.morphBuildingsToAge(owner.buildings, targetAge);

        // Unlock new units and buildings
        this.unlockAgeUnits(targetAge, owner);

        // Clear current age upgrade
        owner.currentAgeUpgrade = null;
    }

    // Advance every one of an owner's buildings to a new epoch: rescale HP and
    // rebuild the mesh so a Stone-Age tippy becomes a Neolithic hut, etc.
    morphBuildingsToAge(buildings, newAge) {
        if (!buildings) return;
        buildings.forEach(b => {
            if (upgradeBuildingToAge(b, newAge) && this.renderer && b.mesh) {
                this.renderer.rebuildBuildingMesh(b);
            }
        });
    }

    updateMilitaryTrainOptions() {
        const age = this.player.age;
        this.player.buildings.forEach(building => {
            const options = getTrainOptionsForBuilding(building.type, age, this.player.civilization);
            if (options.length > 0) {
                building.trainOptions = options;
            }
        });
    }

    upgradeFieldUnits(newAge, owner) {
        owner = owner || this.player;
        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        const newIdx = ageOrder.indexOf(newAge);

        owner.units.forEach(unit => {
            if (unit.type === 'worker') return; // Workers don't upgrade
            if (unit.currentTier === newAge) return; // Already at this tier

            const upgradePath = UNIT_UPGRADE_PATHS[unit.type];
            if (!upgradePath) return;

            // Find the upgrade target for the new age
            let upgradedType = null;
            for (let i = 0; i <= newIdx; i++) {
                const ageKey = ageOrder[i];
                if (upgradePath[ageKey]) {
                    upgradedType = upgradePath[ageKey];
                }
            }

            if (upgradedType && upgradedType !== unit.type) {
                // Civ-aware: an ageing-up Persian rider must become Persia's OWN
                // heavy cavalry, not the shared one.
                const newDef = getUnitDefFor(owner.civilization, upgradedType);
                if (newDef) {
                    // REALLY remove the unit from the renderer before re-adding:
                    // scene.remove() is a legacy no-op shim, and renderer.units IS
                    // the simulation list (getAllUnits) — the old remove+add pair
                    // duplicated every upgraded veteran, giving it one combat tick
                    // PER COPY each frame: triple-listed champions moved (and hit)
                    // at 3x and "flew over the map".
                    this.renderer.removeUnit(unit);

                    // Upgrade the unit
                    unit.type = upgradedType;
                    unit.name = newDef.name;
                    unit.health = newDef.health;
                    unit.maxHealth = newDef.health;
                    unit.speed = newDef.speed;
                    unit.attack = newDef.attack;
                    unit.range = newDef.range;
                    unit.visionBonus = 1; // reset with the def stats — the catch-up below re-applies it
                    unit.currentTier = newAge;

                    // The raw def stats above just wiped every researched bonus
                    // (Bushido, Iron Working, …) — re-apply them, same catch-up
                    // a freshly trained unit gets, so an age-up never weakens
                    // a veteran relative to a new recruit.
                    this.applyResearchedBonusesToUnit(unit, owner);

                    // Recreate mesh with new type
                    this.renderer.addUnit(unit);
                }
            } else {
                // No upgrade needed, just update tier
                unit.currentTier = newAge;
            }
        });
    }

    unlockAgeUnits(age, owner) {
        owner = owner || this.player;
        switch(age) {
            case 'neolithic':
                // Unlock farms, basic upgrades
                break;
            case 'bronze':
                // Unlock warriors, advanced military
                break;
            case 'iron':
                // Unlock champions, best units
                break;
        }
    }

    showTrainMenu() {
        const selectedBuilding = this.player.buildings.find(b => b.selected);
        this.ui.showTrainMenu(selectedBuilding);
    }

    showResearchMenu() {
        const selectedBuilding = this.player.buildings.find(b => b.selected);
        this.ui.showResearchMenu(selectedBuilding);
    }

    showBuildMenu() {
        // The build menu always shows the full catalogue — selection never filters it.
        this.ui.showBuildMenu();
    }

    showUpgradeMenu() {
        this.ui.showUpgradeMenu();
    }

    closeMenus() {
        this.ui.closeMenus();
    }

    updateUnitInfo(unit, building) {
        this.ui.updateUnitInfo(unit, building);
        // Selection just changed — rebuild any open build/train/research menu NOW
        // (forced past the throttle) so a freshly selected building's card fills
        // instantly instead of waiting for the next economy refresh tick.
        if (this.ui) this.ui.refreshActiveMenu(true);
    }

    addUnit(unit) {
        this.player.units.push(unit);
        this.renderer.addUnit(unit);
        this.player.resources.updatePopulation(Game.populationOf(this.player.units));
    }

    removeUnit(unit) {
        const idx = this.player.units.indexOf(unit);
        if (idx > -1) {
            this.player.units.splice(idx, 1);
            this.renderer.killUnit(unit); // animated death (tip over + fade)
            this.player.resources.updatePopulation(Game.populationOf(this.player.units));
        }
    }

    addBuilding(building) {
        this.player.buildings.push(building);
        this.renderer.addBuilding(building);

        // Population slots come from what STANDS: a construction site contributes
        // nothing until completeConstruction re-derives the cap. Placing an
        // already-finished building (spawn/debug) re-derives it right away.
        if (!building.underConstruction) this.recomputeMaxPopulation(this.player);
    }

    // Owner (player or AI) that owns a given building
    getOwnerByBuilding(building) {
        if (this.player.buildings.includes(building)) return this.player;
        return this.aiManager.aiPlayers.find(a => a.buildings.includes(building)) || null;
    }

    // A worker with nothing to do (available to build without disrupting the economy)
    isIdleWorker(u) {
        return u && u.type === 'worker' && u.health > 0 &&
            !u.isBuilding && u.task !== 'building' &&
            u.task !== 'harvesting' && u.task !== 'carrying' && u.task !== 'farm_work' &&
            !u.isHarvesting && !u.carryingResource && !u.farmRef;
    }

    // Shared labor triage — which worker hurts least to pull off its task?
    //   0 idle · 1-4 gatherers (fattest stockpile first, surplus labor is the
    //   most expendable) · 5 repairers · 6 farmers (steady food goes last) ·
    //   7 SCOUTS. Builders and FIGHTING workers return Infinity: never pulled.
    //
    // Scouts used to sit at 5, ahead of repairers and farmers, on the reasoning that a
    // scout is doing nothing productive. That reads the cost backwards. A gatherer
    // pulled from a node loses one trip; a scout pulled mid-journey loses the ENTIRE
    // walk it has already made, and the tile it was sent to is never reached at all.
    // The model then watches an explore it was told succeeded quietly produce nothing,
    // with no way to find out why. Last resort now: taken only when the alternative is
    // not building.
    // Used by pickBuilder (construction) and assign_workers (harvest orders) so
    // both kinds of pull follow one policy. Scouts/repairers need explicit
    // tiers — isIdleWorker() counts both as free.
    workerPullRank(owner, u) {
        if (u.task === 'building' || u.isBuilding) return Infinity;
        if (u.isAttacking || u.attackTarget || u.attackMove) return Infinity;
        if (u.task === 'repairing') return 5;
        if (u.farmRef || u.task === 'farm_work') return 6;
        if (u.task === 'scouting') return 7;
        if ((u.task === 'harvesting' || u.task === 'carrying') && u.harvestTarget) {
            const stockOrder = ['food', 'wood', 'stone', 'gold']
                .sort((a, b) => (owner.resources[b] || 0) - (owner.resources[a] || 0));
            return 1 + stockOrder.indexOf(u.harvestTarget.type); // 1 fattest … 4 leanest
        }
        return 0; // idle (or aimless)
    }

    // Decide who builds `site`: price every worker in SECONDS — the walk there, plus
    // what interrupting its current task costs — and take the cheapest. Idle workers
    // build outright; anyone else is borrowed and resumes its former task afterwards
    // (applyBuilder saves it). Builders and fighting workers are never pulled.
    //
    // This was a strict tier sort: best workerPullRank first, distance only breaking
    // ties INSIDE that tier. Distance therefore could not compete with rank at all, and
    // when the best tier held exactly one worker, "the closest of the pool" was that
    // worker no matter where it stood. Observed live: a scout that had finished
    // exploring — arrived scouts are cleared to task=null, so they rank 0, idle — was
    // walked ~200s across an 800-unit map for a 25s building while farmers and gatherers
    // stood around the site untouched. Nothing malfunctioned; that was the tier sort
    // working as designed, which is why it needed replacing rather than patching.
    //
    // Both costs are time, so they belong in one unit instead of in a ranking that
    // cannot see one of them. Units cover speed*3 u/s (see the movement loop).
    pickBuilder(owner, site, opts = {}) {
        const workers = (owner.units || []).filter(u => u.type === 'worker' && u.health > 0);
        if (!workers.length) return { error: 'no_workers' };
        // Seconds of value destroyed by interrupting each workerPullRank. A gatherer
        // loses the trip it is on; a farmer a steadier income. A scout is priced far
        // above the rest because it loses the whole walk it has ALREADY made and never
        // reaches its tile — so it is taken only when the alternative is a very long
        // trek or not building at all.
        const PULL_SECS = [0, 4, 6, 8, 10, 14, 18, 45];
        let best = null, bestRank = Infinity, bestCost = Infinity;
        for (const u of workers) {
            const rank = this.workerPullRank(owner, u);
            if (rank === Infinity) continue;   // building or fighting: never pulled
            if (opts.skip && opts.skip(u)) continue;   // the caller's own exclusions
            const walk = WarMath.hypot(u.x - site.x, u.z - site.z) / (((u.speed || 1) * 3) || 3);
            const cost = walk + (PULL_SECS[rank] || 0);
            if (cost < bestCost) { bestCost = cost; best = u; bestRank = rank; }
        }
        if (!best) return { error: 'no_idle' };
        // What it was doing, so the caller can say so. "A worker was pulled off its
        // task" is true and useless: off WHICH task decides whether the model should
        // expect its scout to arrive, its farm to keep producing, or nothing at all.
        const wasDoing = best && (best.task === 'scouting' ? 'scouting'
            : (best.farmRef || best.task === 'farm_work') ? 'farming'
            : best.task === 'repairing' ? 'repairing'
            : (best.harvestTarget ? 'gathering' : null));
        return { worker: best, restore: bestRank > 0, wasDoing };
    }

    // Configure the chosen worker to build `site`, remembering its task if borrowed.
    applyBuilder(pick, site) {
        const w = pick && pick.worker;
        if (!w) return false;
        if (pick.restore) {
            w._formerTask = { task: w.task, harvestTarget: w.harvestTarget, farmRef: w.farmRef };
        } else {
            w._formerTask = null;
        }
        if (w.farmRef && w.farmRef.assignedWorker === w) w.farmRef.assignedWorker = null;
        w.farmRef = null;
        w.task = 'building';
        w.buildTarget = site;
        w.isMoving = false;
        w.isHarvesting = false;
        w.carryingResource = false;
        return true;
    }

    // Convenience pick+apply. Returns 'assigned' | 'borrowed' | 'no_idle' | 'no_workers'.
    assignBuilderTo(owner, site, opts = {}) {
        const pick = this.pickBuilder(owner, site, opts);
        if (pick.error) return pick.error;
        this.applyBuilder(pick, site);
        return pick.restore ? 'borrowed' : 'assigned';
    }

    // Repairs are locked while a building is under fire: only 10 seconds after
    // the LAST hit may workers patch it up — no heal-tanking a live siege.
    // Returns the remaining lockout in ms (0 = repairs allowed).
    repairBarrierMsLeft(building) {
        if (!building || !building._lastDamageTime) return 0;
        return Math.max(0, 10000 - (this.simNow() - building._lastDamageTime));
    }

    // Assign specific workers to a friendly building: finish its construction if it
    // is a site, otherwise repair it if damaged. Returns 'building' | 'repairing' | null.
    assignWorkersToBuilding(workers, building) {
        if (!building || !workers || !workers.length) return null;
        // Engineers take trebuchet work (b1110): building one is theirs alone.
        const engineers = workers.filter(u => u && u.type === 'engineer' && u.health > 0);
        let engineerTask = null;
        if (engineers.length && Game.trebuchetWork(building)) {
            const task = building.underConstruction ? 'building' : 'repairing';
            if (task === 'building' || building.health < building.maxHealth) {
                engineers.forEach(e => this.sendEngineer(e, building, task));
                engineerTask = task;
            }
        }
        // A villager does not build a trebuchet (b1110), though it may mend one.
        if (Game.isTrebuchetBuilding(building.type) && building.underConstruction) return engineerTask;
        const usable = workers.filter(u => u && u.type === 'worker' && u.health > 0);
        if (!usable.length) return engineerTask;

        if (building.underConstruction) {
            usable.forEach(w => {
                if (w.farmRef && w.farmRef.assignedWorker === w) w.farmRef.assignedWorker = null;
                w._formerTask = null;
                w.farmRef = null;
                w.task = 'building';
                w.buildTarget = building;
                w.repairTarget = null;
                w.isMoving = false;
                w.isHarvesting = false;
                w.carryingResource = false;
            });
            return 'building';
        }

        if (building.health < building.maxHealth) {
            usable.forEach(w => {
                if (w.farmRef && w.farmRef.assignedWorker === w) w.farmRef.assignedWorker = null;
                w._formerTask = null;
                w.farmRef = null;
                w.task = 'repairing';
                w.repairTarget = building;
                w.buildTarget = null;
                w.isMoving = false;
                w.isHarvesting = false;
                w.carryingResource = false;
            });
            return 'repairing';
        }
        return null;
    }

    // ---- Engineers (b1110, asp67) ------------------------------------------------
    // Only an engineer builds a trebuchet; engineers and villagers mend one. The job is
    // the engineer's own small state machine -- walk to it, build or mend at a
    // villager's rate, return -- not the villager economy's. While on a job it is out
    // of its formation: the formation neither fights with it nor waits for it, and its
    // slot recovery walks it back when the job is done.
    static trebuchetWork(b) {
        return !!(b && (Game.isTrebuchetBuilding(b.type) || b.unitType === 'siege'));
    }
    static engineerBusy(u) {
        return !!(u && u.type === 'engineer' && (u.task === 'building' || u.task === 'repairing'));
    }
    // An engineer building a trebuchet that has not itself been hit in the last 4 s
    // (auto-defense's own window) stays on the site when a fight breaks out near it --
    // drafts and a group's retaliation pass it by (b1110, asp67: "An engineer actively
    // building a trebuchet while not taking direct damage should finish the build first,
    // before joining the tower retaliation event"). Hit itself, it fights back, then
    // goes back to the site.
    static engineerKeepsBuilding(u, now) {
        return !!(u && u.type === 'engineer' && u.task === 'building' &&
            !(u._lastDamageTime != null && now - u._lastDamageTime <= 4000 && !Game.engineerIgnoresHit(u, u._lastAttacker)));
    }
    // An engineer ignores a tower's arrows, as a villager does (b1110, asp67: "engineers
    // ignoring the towers sounds reasonable"): it neither turns on the tower nor drops its
    // site, no draft answers the hit, and a formation it belongs to is not set on the
    // tower by it ("Else the entire formation leaves the build site and charges the tower
    // to get wiped"). Replayed, asp67's match of 24 October (17:24): an engineer with its
    // trebuchet 52% built was hit by a tower, dropped the site, attacked the tower and
    // died; another, its trebuchet done, did the same. The same for the site it builds,
    // which towers shoot since b1110: its arrows there drafted the idle soldiers nearby.
    static engineerIgnoresHit(victim, attacker) {
        if (!victim || !attacker || !attacker.type || !BUILDING_DEFS[attacker.type]) return false;
        return victim.type === 'engineer' || (Game.isTrebuchetBuilding(victim.type) && !!victim.underConstruction);
    }
    // The nearest engineer free for a trebuchet job at (x, z): not fighting, not on a
    // job already.
    pickEngineer(owner, at) {
        let best = null, bestD = Infinity;
        for (const u of (owner && owner.units) || []) {
            if (u.type !== 'engineer' || !(u.health > 0) || u.isAttacking || Game.engineerBusy(u)) continue;
            const d = WarMath.hypot(u.x - at.x, u.z - at.z);
            if (d < bestD) { bestD = d; best = u; }
        }
        return best;
    }
    sendEngineer(e, target, task) {
        e.formationAxis = null; e.formationGroup = null; e.marchSpeed = null; e.formationOffset = null;
        e.attackTarget = null; e.isAttacking = false; this.clearRetaliation(e);
        e.task = task;
        e.buildTarget = task === 'building' ? target : null;
        e.repairTarget = task === 'repairing' ? target : null;
        e.isBuilding = false;
        e.isMoving = false;
    }
    endEngineerJob(e) {
        e.task = null; e.buildTarget = null; e.repairTarget = null;
        e.isBuilding = false; e.isMoving = false;
    }
    // A trebuchet site destroyed before its engineer added the first hit point is paid
    // back in full (b1110, asp67: "A trebuchet building site only gets its cost applied
    // after the first hitpoint has been added by the builder"). Paid on placing, so the
    // seat's resources show it spent and cannot be spent twice -- the first draft took
    // the cost only when work began, the seat spent the money meanwhile, and the site was
    // given up at the engineer's first stroke ("the first stroke with his hammer did not
    // build but destroy his civilization's trebuchet building site").
    refundUnstartedSite(site) {
        if (!site || !site._prepaid || !Game.hiddenSite(site)) return;
        const owner = this.getOwner(site), cost = site._prepaid;
        site._prepaid = null;
        if (!owner || !owner.resources) return;
        // Straight back to the stockpile: addResource would count it as gathered.
        for (const k of ['food', 'wood', 'stone', 'gold']) if (cost[k]) owner.resources[k] += cost[k];
        if (owner.resources.onResourcesChanged) owner.resources.onResourcesChanged();
        this.logPlayerEvent(owner, `Your ${site.type} site at (${Math.round(site.x)}, ${Math.round(site.z)}) was destroyed before your engineer began it; its cost was returned.`);
    }
    // Every trebuchet site gets an engineer without an order (b1110, asp67: "Engineers
    // should always finish build sites in their vicinity first before anything else,
    // except retaliation" ... "not build sites already being built ... The closest
    // engineer not already building starts to build. No extra order needed."). A site
    // no engineer is working -- or coming back to after a fight -- takes the closest
    // engineer that is free (not building or mending, not fighting, not walking home
    // from a defence) within ENGINEER_VICINITY, whatever its order. More than one
    // engineer on a site, or one from further off, only by an order (build_structure
    // on it, or repair_building). In asp67's match of 23 October a Viking site stood at
    // 86% for 45 minutes after its engineer fell, while a new engineer idled 25 away.
    // Not further, idle or not: in the match of 24 October an idle engineer was sent
    // at any distance, and each one the Vikings trained walked from their academy to
    // their site in the Greek base, 550 away, and died there -- four, unordered.
    static get ENGINEER_VICINITY() { return 40; }
    staffTrebuchetSites() {
        for (const b of this.getAllBuildings()) {
            if (!Game.isTrebuchetBuilding(b.type) || !b.underConstruction || !(b.health > 0)) continue;
            const owner = this.getOwner(b), units = (owner && owner.units) || [];
            if (units.some(u => u && u.health > 0 && u.type === 'engineer' &&
                ((u.task === 'building' && u.buildTarget === b) || (u._engineerJob && u._engineerJob.target === b)))) continue;
            let best = null, bestD = Infinity;
            for (const e of units) {
                if (!e || e.type !== 'engineer' || !(e.health > 0) || e.isAttacking || Game.engineerBusy(e) || e._defendReturn) continue;
                const d = WarMath.hypot(b.x - e.x, b.z - e.z);
                if (d <= Game.ENGINEER_VICINITY && d < bestD) { bestD = d; best = e; }
            }
            if (best) this.sendEngineer(best, b, 'building');
        }
    }
    updateEngineerTasks(dt) {
        this.staffTrebuchetSites();
        for (const e of this.getAllUnits()) {
            if (e.type !== 'engineer' || !(e.health > 0)) continue;
            // Not building while it fights, nor once off the job: the flag drives the
            // building animation, and an engineer kept it 60 away from its site (asp67).
            if (e.isAttacking || !Game.engineerBusy(e)) {
                if (e.isBuilding && !Game.engineerBusy(e) || e.isAttacking) e.isBuilding = false;
                continue;
            }
            const building = e.task === 'building', t = building ? e.buildTarget : e.repairTarget;
            const done = !t || !(t.health > 0)
                || (building ? !t.underConstruction : (t.underConstruction || t.health >= t.maxHealth));
            if (done) { this.endEngineerJob(e); continue; }
            if (WarMath.hypot(t.x - e.x, t.z - e.z) > 3.5) {
                e.isBuilding = false; e.isMoving = true; e.targetX = t.x; e.targetZ = t.z;
                continue;
            }
            e.isMoving = false; e.isBuilding = true;
            if (building) {
                // As a villager builds (updateWorkerTasks, State 4): health grows with the
                // work -- from nothing to full for a trebuchet, which starts at 0 (b1110).
                const before = Math.min(1, (t.buildProgress || 0) / (t.buildTime || 10000));
                t.buildProgress = (t.buildProgress || 0) + dt * (e.buildSpeed || 1);
                const pct = Math.min(1, t.buildProgress / (t.buildTime || 10000));
                const grows = Game.isTrebuchetBuilding(t.type) ? 1 : 0.8;
                t.health = Math.min(t.maxHealth, t.health + t.maxHealth * grows * (pct - before));
                if (t.buildProgress >= (t.buildTime || 10000)) {
                    this.completeConstruction(t);
                    // The engine joins its engineer's formation, as a unit trained into it
                    // would (b1110, asp67: "A built trebuchet needs to behave like a unit, so
                    // it needs to be added to formation"). Rolled off alone, seats moved it
                    // alone, and the first tower it hit drew the whole town onto it.
                    if (t._engine && e._standingOrder && this._standingOrders) this._standingOrders.join(e._standingOrder, t._engine);
                    this.endEngineerJob(e);
                }
            } else if (this.repairBarrierMsLeft(t) <= 0) {
                t.health = Math.min(t.maxHealth, t.health + dt / 1000 * 50);
                if (t.health >= t.maxHealth) this.endEngineerJob(e);
            }
        }
    }

    // Remove one of `owner`'s own units (e.g. to free population). Cleans up any
    // farm assignment first. Works for the human player and AI players.
    deleteOwnUnit(unit) {
        if (!unit) return false;
        if (unit.farmRef && unit.farmRef.assignedWorker === unit) unit.farmRef.assignedWorker = null;
        unit.health = 0;
        this.destroyTarget(unit);
        return true;
    }

    // What a demolished finished building returns of its price (b1440); a site returns
    // more, by how little of it was built. Paid by destroy_building alone:
    // OpenAIAIManager.demolitionRefund.
    static get DEMOLITION_KEEP() { return 0.25; }
    // The refund itself, as an amount of each resource: (1 - built) + built * the share kept
    // of the price, all of an unbegun trebuchet site's. Asked by the order that pays it and
    // by the check of who is out (wayToFighter), so the two cannot disagree.
    static demolitionValue(owner, building) {
        const out = { food: 0, wood: 0, stone: 0, gold: 0 };
        let full = null, share = 1;
        if (building._prepaid && Game.hiddenSite(building)) full = building._prepaid;
        else {
            const civ = getCivilization(owner.civilization);
            const def = getBuildingDef(building.type) || ((civ && civ.uniqueBuildings) || []).find(b => b.id === building.type);
            const built = building.underConstruction ? Math.min(1, Math.max(0, (building.buildProgress || 0) / (building.buildTime || 10000))) : 1;
            full = def ? buildingCost(def, owner.age) : null;
            share = (1 - built) + built * Game.DEMOLITION_KEEP;
        }
        if (full) for (const k of Object.keys(out)) out[k] = Math.floor((full[k] || 0) * share + 1e-9);
        return out;
    }

    // Demolish one of `owner`'s own buildings and free any farmer. The population
    // bonus is reversed inside destroyTarget (one source for demolition AND
    // combat destruction — it used to be missed entirely when a house fell in war).
    destroyOwnBuilding(building) {
        if (!building) return false;
        // Free a farmer tied to this building.
        if (building.assignedWorker) {
            const w = building.assignedWorker;
            if (w.farmRef === building) { w.farmRef = null; w.task = null; }
            building.assignedWorker = null;
        }
        building.health = 0;
        this.destroyTarget(building);
        return true;
    }

    // Clamp a destination to solid ground (off the beach lip / ocean). Land is
    // within ±size/2; the beach starts ~26 units in, so a 30-unit margin keeps
    // units on grass.
    // Units had NO bounds check at all: isWalkable existed but nothing ever called
    // it, and the six separate places that step a unit's position each moved it
    // freely — so anything chasing, fleeing or gathering could walk off the beach
    // and stand in the sea. One corrective pass, after every sub-step has run,
    // covers all six paths and any future one; clamping at each call site would
    // cover today's and quietly miss tomorrow's.
    keepUnitsAshore() {
        const t = this.terrain;
        if (!t || !t.landLimit) return;
        const seen = new Set();
        const sweep = p => {
            if (!p || !p.units || seen.has(p)) return;
            seen.add(p);
            for (const u of p.units) {
                const cheb = Math.max(Math.abs(u.x), Math.abs(u.z));
                const lim = t.landLimit(u.x, u.z);
                if (cheb <= lim) continue;      // ashore — the common case, no work
                const k = lim / cheb;
                u.x *= k; u.z *= k;
            }
        };
        sweep(this.player);
        ((this.aiManager && this.aiManager.aiPlayers) || []).forEach(sweep);
    }

    // Somewhere a unit can actually STAND. A formation hands out fixed slots, and a
    // slot nobody can occupy is not a slot -- it is a unit walking at a place it will
    // be shoved out of, once a frame, for as long as the order stands. That is the
    // jitter asp67 saw: a rank marching into a base, pinned and vibrating, going
    // nowhere. And with matchSpeed holding the group to its slowest member, units that
    // never arrive are a formation that never arrives.
    //
    // Two things make a spot unstandable. The coast, which clampToMap's square box
    // already keeps well clear of (its +/-370 sits inside a shoreline that runs 390 to
    // 416) -- kept anyway, since it costs nothing and the box is not the coast.
    //
    // And BUILDINGS, which is the one that was actually biting. EngineRenderer pushes
    // every unit out of a radial clearance ring around every building each frame; a
    // slot inside one is a tug of war between the mover and the push-out that neither
    // wins. Resolved the same way the renderer resolves it -- straight out along the
    // radius -- and with the same numbers, because a slot cleared by a different rule
    // than the one enforcing it is a slot that is only sometimes legal.
    //
    // Farms are excluded there, so they are excluded here.
    static get UNIT_BUILDING_CLEARANCE() { return 4.5; }
    // Wonders are 1.5x their old size (28 Sep 2026): the mesh, the ring units are kept
    // out of, the reach needed to hit one, and the ground it needs to stand on. With
    // towers 15 apart (TOWER_SPACING), at most five towers can reach one attacker at a
    // Wonder -- three on the nearest ring -- where thirteen could before, so an army that
    // commits has a chance, and the Wonder reads as the landmark it is.
    static get WONDER_SCALE() { return 1.5; }
    static get WONDER_CLEARANCE() { return 7.0 * Game.WONDER_SCALE; }
    static get TOWER_SPACING() { return 15; }
    // The two trebuchet sites (b1110); buildings.js's isTrebuchetBuilding, here too for
    // the rules that run without it.
    static isTrebuchetBuilding(type) { return type === 'trebuchet' || type === 'trebuchet_advanced'; }
    // A trebuchet site on which no work has begun is unseen by every other seat
    // (b1110, asp67): not in their state, not a target for their units, not in their
    // contacts or fog. Placed, it was destroyed before its builder arrived -- one seat
    // wiped out the other's sites over and over. It appears as a site the moment the
    // first swing lands, and can be fought from then on.
    static hiddenSite(b) {
        return !!(b && Game.isTrebuchetBuilding(b.type) && b.underConstruction && !(b.buildProgress > 0));
    }
    // The population a list of units takes: every unit but the advanced trebuchet,
    // which was built as a building and takes no unit slot (b1110).
    static populationOf(units) {
        let n = 0;
        for (const u of units || []) if (u && u.unitType !== 'siege') n++;
        return n;
    }
    // The people on the way: one for every building of the owner that is training a unit
    // that will take a slot. They hold their slots from the order on (b1266, asp67). The
    // cap used to be checked against the living alone, and only when the order came: a
    // seat at 9 of 10 with three free trainers stood at 12 of 10 a few seconds later.
    static populationInTraining(owner) {
        let n = 0;
        for (const b of (owner && owner.buildings) || []) {
            if (!b || !b.isProducing || !b.productionType) continue;
            const def = getUnitDefFor(owner.civilization, b.productionType);
            if (!def || def.unitType !== 'siege') n++;
        }
        return n;
    }
    // Is every slot taken, by somebody alive or somebody in training? The one test every
    // order to train a unit meets: a model's, the rule-based brain's and the human's.
    static populationFull(owner) {
        const r = owner && owner.resources;
        return !!r && (r.population || 0) + Game.populationInTraining(owner) >= (r.maxPopulation || 0);
    }
    // No tower within this of an enemy Town Center, on that Town Center's side of the
    // map (b1110, asp67). A chain of towers walked across a whole map and the last two
    // went up 12 from the enemy Town Center, killing its workers at the door and its
    // soldiers as they were trained (23 Oct 2026). "Its side": the spot is nearer that
    // Town Center than any of the builder's own, so a forward Town Center cannot be
    // planted to deny the other side towers at home.
    static get TOWER_TC_EXCLUSION() { return 200; }
    // The enemy Town Center that forbids a tower of this owner at (x, z), or null.
    towerSiteBlockedBy(ownerId, x, z) {
        let own = Infinity, enemy = null, enemyD = Infinity;
        for (const b of this.getAllBuildings()) {
            if (!b || b.type !== 'town_center' || !(b.health > 0)) continue;
            const d = WarMath.hypot(b.x - x, b.z - z);
            if (b.owner === ownerId) { if (d < own) own = d; }
            else if (d < enemyD) { enemyD = d; enemy = b; }
        }
        return enemy && enemyD <= Game.TOWER_TC_EXCLUSION && enemyD < own ? enemy : null;
    }
    static get WONDER_BUILD_GAP() { return 11 * Game.WONDER_SCALE; }

    // How far a new building must stand from an existing one. `base` is the caller's own
    // gap (the placement paths grew up with slightly different ones, and the rule-based
    // AI's are recorded in the golden traces); on top of it, one rule for everybody: a
    // Wonder, new or standing, keeps WONDER_BUILD_GAP, and a tower keeps TOWER_SPACING
    // from every other tower. Shared by the models' placement, the rule-based AI and the
    // human player's, so the three can never disagree about where a tower may go.
    static buildingGap(base, newType, newIsWonder, existing) {
        let gap = base;
        if (newIsWonder || (existing && existing.isWonder)) gap = Math.max(gap, Game.WONDER_BUILD_GAP);
        if (newType === 'tower' && existing && existing.type === 'tower') gap = Math.max(gap, Game.TOWER_SPACING);
        return gap;
    }

    clampSlot(x, z) {
        const p = this.clampToMap(x, z);
        const t = this.terrain;
        let { x: sx, z: sz } = (t && t.clampToLand) ? t.clampToLand(p.x, p.z) : p;

        // One pass out of each ring, nearest first. A slot wedged between two rings can
        // still end up inside one -- the unit is then pushed the last step by the
        // renderer and stands beside its rank instead of in it, which is a formation
        // slightly out of shape rather than a formation that never gets there.
        const blds = this.getAllBuildings ? this.getAllBuildings() : [];
        for (const b of blds) {
            if (!b || b.health <= 0 || b.type === 'farm') continue;
            const clr = (b.isWonder ? Game.WONDER_CLEARANCE : Game.UNIT_BUILDING_CLEARANCE) + 0.5;
            const dx = sx - b.x, dz = sz - b.z;
            const d = WarMath.hypot(dx, dz);
            if (d >= clr) continue;
            if (d < 0.01) { sx = b.x + clr; continue; }   // dead centre: any direction out
            sx = b.x + (dx / d) * clr;
            sz = b.z + (dz / d) * clr;
        }
        return { x: sx, z: sz };
    }

    clampToMap(x, z, margin = 30) {
        const half = (this.terrain ? this.terrain.size : 800) / 2 - margin;
        return {
            x: Math.max(-half, Math.min(half, x)),
            z: Math.max(-half, Math.min(half, z))
        };
    }

    // Minimum distance a building's CENTER must keep from a resource node, so a
    // walkable ring is left around the node for harvesters to reach it. Scales with
    // the building's footprint (Town Centers / Wonders are larger).
    resourceClearance(buildingType, isWonder) {
        const half = isWonder ? 5 * Game.WONDER_SCALE : buildingType === 'town_center' ? 5 : 3.5;
        return half + 4.5; // ~2 node radius + ~2.5 worker gap
    }

    // True if placing `buildingType` at (x,z) would sit on/too near any live resource.
    isTooCloseToResource(x, z, buildingType, isWonder) {
        const res = this.terrain && this.terrain.resources;
        if (!res) return false;
        const clr = this.resourceClearance(buildingType, isWonder);
        for (const r of res) {
            if (r.amount !== undefined && r.amount <= 0) continue; // depleted node won't block
            if (WarMath.hypot(r.x - x, r.z - z) < clr) return true;
        }
        return false;
    }

    // Sight radius of a single unit. Cavalry sees 50% farther (22.5 vs 15) — the
    // scouting edge mounted units are supposed to have. Used consistently by the
    // human fog overlay, both AI visibility checks and the exploration tracker.
    // unit.visionBonus is a researched multiplier (e.g. Greek Farsight = 1.2),
    // applied per unit so this hot path never has to look up the owner.
    unitVision(unit) {
        // A siege engine sees as the standing one does, 20 around itself (b1110).
        if (unit && unit.unitType === 'siege') return 20;
        // A scout after Track Reading (b1467) sees its flat scoutSight, whatever else it has.
        if (unit && unit.scoutSight > 0) return unit.scoutSight;
        return (unit && unit.unitType === 'cavalry' ? 22.5 : 15) * ((unit && unit.visionBonus) || 1);
    }

    // The scouts (b1467): what Track Reading gives its flat sight to. The Maya's walking
    // scout is 'scout'; every other civilization's is the scout_cavalry.
    static isScout(unit) {
        return !!unit && (unit.type === 'scout_cavalry' || unit.type === 'scout');
    }

    // A trebuchet's watch (b1110): TREBUCHET_TOWER_REVEAL around each enemy tower or tower
    // site within its watch radius. Empty for anything without a watch.
    towerWatchCircles(e) {
        const out = [];
        if (!e || !(e.watch > 0)) return out;
        for (const t of this.getAllBuildings())
            if (t && t.type === 'tower' && t.owner !== e.owner && t.health > 0
                && WarMath.hypot(t.x - e.x, t.z - e.z) <= e.watch)
                out.push({ x: t.x, z: t.z, r: TREBUCHET_TOWER_REVEAL });
        return out;
    }

    // Shared sight radii for fog, model spotting, and exploration. Construction
    // sites grant no vision; completed wonders are long-range landmarks.
    // Everything a building sees, as circles: its own sight around itself and, for a
    // finished trebuchet (b1110, asp67), TREBUCHET_TOWER_REVEAL around each enemy tower
    // or tower site within its watch -- and nothing else of what lies between, so a
    // trebuchet is no lookout. Every vision path reads this (fog, seat vision, the
    // vision index, contacts, exploration), so they agree.
    buildingSightCircles(b) {
        const r = this.buildingVision(b);
        if (!(r > 0)) return [];
        const out = [{ x: b.x, z: b.z, r }];
        if (Game.isTrebuchetBuilding(b.type)) for (const c of this.towerWatchCircles(b)) out.push(c);
        return out;
    }

    buildingVision(b) {
        if (!b || b.underConstruction) return 0;
        if (b.type === 'tower') return 80;
        if (b.isWonder) return 60;
        if (b.type === 'town_center') return 40;
        return 20;
    }

    // The population cap is DERIVED from what an owner actually has standing —
    // never accumulated. A running +/- drifted, and badly: an addition ABOVE the
    // hard cap was silently clamped away, but the later demolition still
    // subtracted its bonus in FULL. Overbuild to a true 160 slots (stored as
    // 100), lose enough buildings, and the cap was driven below the truth — even
    // to 0 with Town Centers still standing. Recomputing from the buildings
    // cannot drift, and it self-heals any total already corrupted.
    recomputeMaxPopulation(owner) {
        if (!owner || !owner.resources) return 0;
        let slots = 0;
        (owner.buildings || []).forEach(b => {
            if (!b || b.underConstruction || b.health <= 0) return;
            const def = (typeof getBuildingDef === 'function') ? getBuildingDef(b.type) : null;
            if (def && def.popBonus) slots += def.popBonus;
        });
        owner.resources.maxPopulation = Math.min(MAX_POPULATION_CAP, slots);
        return owner.resources.maxPopulation;
    }

    // ---- Match timeline (for the end-of-match graph) -------------------------
    // A uniform 5-second sample of every player, taken here rather than mined from
    // the transcripts on purpose: transcripts exist only for LLM seats (a mixed
    // match would have holes exactly where you want to compare), their memory ring
    // caps at 300 turns, and each model is sampled at its OWN cadence — a 1.6s model
    // would carry fifteen times the points of a 25s one, which is not a plottable
    // axis. One clock, every seat, no cap.
    //
    // ~1200 samples for a 100-minute match; a few hundred KB at worst.
    static get TIMELINE_MS() { return 5000; }

    // A wonder's life is the win condition running: raised, then held, then either
    // won with or lost. On the graph that is the single most explanatory event a
    // match produces — a player pouring an economy into one building, and an
    // opponent deciding to spend an army removing it.
    noteWonder(building, event) {
        if (!building || !building.isWonder || !this._timeline) return;
        const owner = this.getOwnerByBuilding(building);
        if (!owner) return;
        this._timeline.wonders.push({
            t: Math.max(0, Math.round((Date.now() - this._timeline.t0) / 1000)),
            id: owner.id, event
        });
    }

    resetTimeline() {
        this._environmentSeconds = 0;
        this.clock = Game.newClock();   // a new match starts at simulated time zero
        this._simAccumulator = 0;       // ...and no part-step carried over from the last one
        this._rng = WarRng.keyed(this.mapSeed);   // ...and at the first draw of every key
        // ...and the brain's discovery beat from zero. The manager lives as long as the
        // page, so this carried over from the last match, and a Rematch scanned the map
        // on a different beat than the match it repeats. (Think clocks are per seat.)
        if (this.aiManager) this.aiManager.discoveryTimer = 0;
        // ...and the auto-defense beat and the contact scan's rotation, for the same reason
        // (b1083). The defense reflex runs every 600 ms on a game-level timer; a second
        // match in the same page started it part-way through the last match's beat, so its
        // rallies fell on different steps than a fresh page, which a re-simulation is. A
        // match played after another one stopped replaying at its first fight.
        this._autoDefTimer = 0;
        this._contactTurnIdx = 0;
        this._lockstep = null;          // a match that wants lockstep sets it after this
        this._standingOrders = null;
        this._timeline = { t0: Date.now(), samples: [], ages: [], exhausted: [], wonders: [] };
        // Handles are per MATCH: without this they keep climbing across restarts in one
        // session, and a transcript's ids stop starting at 1.
        if (typeof resetUnitHandles === 'function') resetUnitHandles();
        this._tlLast = 0;
        this._tlAge = {};        // playerId -> last age seen
        this._tlDry = {};        // playerId -> {type: true} once its discovered nodes ran out
    }

    // Discovered nodes of each type that still hold something, for THIS player.
    // Live amount rather than the remembered one: the marker answers "was there
    // anything left to gather", which is a fact about the world, not about belief.
    discoveredNodeCounts(owner) {
        const out = { food: 0, wood: 0, stone: 0, gold: 0 };
        const idx = owner && owner._knownResIdx;
        if (!idx) return out;
        ((this.terrain && this.terrain.resources) || []).forEach((r, i) => {
            if (r.amount > 0 && out[r.type] !== undefined && idx.has(i)) out[r.type]++;
        });
        return out;
    }

    sampleTimeline(now) {
        if (!this._timeline) this.resetTimeline();
        const tl = this._timeline;
        if (now - this._tlLast < Game.TIMELINE_MS) return;
        this._tlLast = now;
        const t = Math.round((now - tl.t0) / 1000);
        const players = (this.aiManager && this.aiManager.aiPlayers) || [];
        const row = { t, p: {} };
        players.forEach(ai => {
            const g = (ai.resources && ai.resources.gathered) || { food: 0, wood: 0, stone: 0, gold: 0 };
            const alive = ai.buildings.length > 0 || ai.units.length > 0;
            row.p[ai.id] = {
                f: Math.round(g.food || 0), w: Math.round(g.wood || 0),
                s: Math.round(g.stone || 0), o: Math.round(g.gold || 0),
                pw: Math.round((this.ui && this.ui.spectatorPowerScore) ? this.ui.spectatorPowerScore(ai) : 0),
                al: alive ? 1 : 0
            };
            // An eliminated player still "knows" the nodes they scouted, and the
            // survivors go on draining them — which drew ran-dry markers on a seat
            // that had been gone for an hour. A corpse has no news to report.
            if (!alive) return;
            // Age advances: the dotted verticals that turn the graph from a
            // description into an explanation.
            if (this._tlAge[ai.id] !== ai.age) {
                if (this._tlAge[ai.id] !== undefined) tl.ages.push({ t, id: ai.id, age: ai.age });
                this._tlAge[ai.id] = ai.age;
            }
            // ...and the moment a player's OWN known supply of a type ran dry, which
            // is what a collapsing share in the composition strip actually means.
            const disc = this.discoveredNodeCounts(ai);
            // "Ran dry" is a TRANSITION from having some to having none, and the flag
            // starts true — already dry, nothing to report — for exactly that reason.
            //
            // Defaulting to {} instead made never-discovered look identical to
            // just-exhausted, and the "t > 0" guard was a wrong proxy for the difference:
            // it only silenced the very first sample, so the second one fired. Every
            // match therefore opened with "stone ran out" and "gold ran out" for every
            // player five seconds in, before anyone had mined a thing — in one 78-minute
            // match, four of the nine markers were that. The model-facing version of this
            // notice already required a previous non-zero count; the graph's copy never
            // got the same fix, and drifted.
            //
            // Starting true is also simply truthful: a player who has discovered no stone
            // HAS no stone supply, and there is no news in that. The first discovery
            // flips it false through the branch below, and only then can it ran-dry.
            if (!this._tlDry[ai.id]) {
                this._tlDry[ai.id] = { food: true, wood: true, stone: true, gold: true };
            }
            ['food', 'wood', 'stone', 'gold'].forEach(k => {
                const dry = disc[k] === 0;
                if (dry && !this._tlDry[ai.id][k]) {
                    this._tlDry[ai.id][k] = true;
                    tl.exhausted.push({ t, id: ai.id, type: k });
                } else if (!dry) {
                    this._tlDry[ai.id][k] = false;   // found more — it can happen again
                }
            });
        });
        tl.samples.push(row);
    }

    // The A1..G7 label for a world position, on the same grid map.exploration uses
    // and explore() takes. Map geometry, so it lives here rather than in the LLM
    // harness: the spectator's coordinate flag reads it too, and two copies of the
    // same bucketing would eventually disagree about where a tile boundary is.
    tileLabelAt(x, z) {
        const T = this.EXPLORE_TILES || 7;
        const size = (this.terrain && this.terrain.size) || 800;
        const cell = size / T, half = size / 2;
        const col = Math.min(T - 1, Math.max(0, Math.floor((x + half) / cell)));
        const row = Math.min(T - 1, Math.max(0, Math.floor((z + half) / cell)));
        return String.fromCharCode(65 + col) + (row + 1);
    }

    // Spectator probe: WHO actually knows this spot? The rendered fog cannot
    // answer that — in spectator mode it is the UNION of every player's sight
    // and it never fades, so lit ground only proves SOMEONE has been there.
    // This reports per-player knowledge instead: for a resource node, the very
    // set that drives a model's harvest/assign choices (_knownResIdx); for bare
    // ground, that player's explored bitmap.
    discoveryAt(x, z) {
        // A recorded match has no live players to ask, so the analyzer answers for
        // itself from the transcript — same return shape, so the spectator flag needs
        // no idea which mode it is in.
        const an = this.ui && this.ui.analyzer;
        const onAnalyzer = an && an.order && an.order.length
            && document.getElementById('analyzeScreen')
            && document.getElementById('analyzeScreen').classList.contains('active');
        if (onAnalyzer && an.current()) return an.discoveryAt(x, z, an.current()._sec);
        const players = (this.aiManager && this.aiManager.aiPlayers) || [];
        const res = (this.terrain && this.terrain.resources) || [];
        let idx = -1, best = 6;
        res.forEach((r, i) => {
            if (r.amount !== undefined && r.amount <= 0) return;
            const d = WarMath.hypot(r.x - x, r.z - z);
            if (d < best) { best = d; idx = i; }
        });
        // Report civ AND seat: two players can field the SAME civilization, so
        // the seat badge is the only conclusive identifier.
        const idOf = p => ({ civ: p.civilization, seat: p.seat });
        // Return WHAT it is, not a sentence about it: this used to hand back
        // "food node" as English prose, which the spectator flag then printed
        // untranslated no matter the UI language. The engine names the thing; the
        // UI decides the words.
        if (idx >= 0) {
            const knowers = players.filter(p => p._knownResIdx && p._knownResIdx.has(idx)).map(idOf);
            return { kind: 'node', res: res[idx].type, knowers };
        }
        const G = this.EXPLORE_GRID;
        const size = (this.terrain && this.terrain.size) || 800;
        const cell = size / G, half = size / 2;
        const gx = Math.floor((x + half) / cell), gz = Math.floor((z + half) / cell);
        const knowers = players.filter(p =>
            p._explored && gx >= 0 && gx < G && gz >= 0 && gz < G && p._explored[gz * G + gx] === 1
        ).map(idOf);
        return { kind: 'ground', knowers };
    }

    // The speed a unit walks at RIGHT NOW. Normally its own, which techs and age
    // upgrades keep raising over a match. `marchSpeed` is a per-order override, set by
    // the optional matchSpeed parameter on move_units/attack_target so a mixed force
    // arrives together instead of strung out between its cavalry and its crossbowmen.
    //
    // Held BESIDE `speed`, never written over it. Overwriting would have to be undone,
    // and the undo would land on top of whatever a tech had raised the real speed to in
    // the meantime -- so a march would quietly cancel a research bonus. Clearing an
    // override cannot do that.
    // How far along its own lane the FOREMOST member of each formation has got.
    //
    // "In position" cannot be judged from a unit alone: every unit in a marching
    // formation is far from its final slot for the whole march, so distance-to-slot
    // says nothing. What DOES say something is the comparison -- a formed-up body has
    // every member equally far from its own slot, because the slots move with the
    // destination. A unit that is further from its slot than its neighbours is the one
    // out of place, whether it started at the back of a half-turn or is still opening
    // out from the huddle at the start of a march.
    //
    // One pass over the units per tick, keyed by the group stamped on them at order
    // time. Cheap, and it is the only place the word "group" exists after the order.
    measureFormationLead() {
        const info = this._formLead || (this._formLead = new Map());
        info.clear();
        const alongOf = (u) => (u.x - u.targetX) * u.formationAxis.x
                             + (u.z - u.targetZ) * u.formationAxis.z;
        const all = this.getAllUnits();
        // A member already PAST its own slot is walking back to it, toward the body
        // (b1110, asp67): the formation comes to meet it. It is not the lead. It was, and
        // that made the whole body "trailing" -- released to each unit's own speed, out
        // of step -- while the one coming to meet it was held back.
        const oncoming = a => a > Game.FORMATION_IN_PLACE;
        all.forEach(u => {
            if (!u || !u.formationAxis || !u.formationGroup) return;
            if (Game.engineerBusy(u)) return;   // away building or mending (b1110)
            const a = alongOf(u);
            let cur = info.get(u.formationGroup);
            if (cur === undefined) {
                cur = { lead: oncoming(a) ? -Infinity : a, trailing: 0, trailingSpeed: Infinity, n: 0, cx: 0, cz: 0, target: null,
                        charging: false, fastest: 0 };
                info.set(u.formationGroup, cur);
            } else if (a > cur.lead && !oncoming(a)) cur.lead = a;
            cur.n++; cur.cx += u.x; cur.cz += u.z;
            cur.fastest = Math.max(cur.fastest, u.speed || 1);
            if (!cur.target && u.attackTarget && u.attackTarget.health > 0) cur.target = u.attackTarget;
        });
        // Second pass, because "trailing" is measured against the lead the first pass
        // found. Who is still out of place decides whether the ones who are NOT have to
        // wait for them.
        all.forEach(u => {
            if (!u || !u.formationAxis || !u.formationGroup) return;
            const g = info.get(u.formationGroup);
            if (g && !Game.engineerBusy(u) && alongOf(u) < g.lead - Game.FORMATION_IN_PLACE) {
                g.trailing++;
                // The slowest one catching up: the body must stay slower than it.
                g.trailingSpeed = Math.min(g.trailingSpeed, u.speed || 1);
                if (u.unitType === 'siege') g.siegeGap = Math.max(g.siegeGap || 0, g.lead - alongOf(u));
            }
        });
        // A body waits standing for a trebuchet once it has fallen FORMATION_SIEGE_WAIT
        // behind, until it is back in place (b1110). Without the margin a trebuchet
        // nudged half a unit back stopped the whole body, which started again a moment
        // later: stop-and-go every few seconds, a crowd rather than a formation (asp67).
        const sw = this._siegeWait || (this._siegeWait = new Map());
        info.forEach((g, gid) => {
            const gap = g.siegeGap || 0, was = sw.get(gid);
            g.waitForSiege = was ? gap > Game.FORMATION_IN_PLACE : gap > Game.FORMATION_SIEGE_WAIT;
            sw.set(gid, g.waitForSiege);
        });
        for (const gid of sw.keys()) if (!info.has(gid)) sw.delete(gid);
        // Closest point of approach. A body held to its slowest member cannot catch
        // anything quicker than that member, and marching further in the same shape
        // does not change it: the distance falls to a minimum, then grows for the rest
        // of the pursuit. That minimum is the moment the approach has failed and the
        // fast units should be let off the leash to run the quarry down -- which is
        // what the shape was escorting them to do.
        //
        // Sticky, and per body: once a chase is on it stays on for that order, or the
        // charge would call itself off the instant it started closing again.
        const chase = this._formChase || (this._formChase = new Map());
        const seen = new Set();
        info.forEach((g, gid) => {
            seen.add(gid);
            if (!g.n || !g.target) return;
            const d = WarMath.hypot(g.cx / g.n - g.target.x, g.cz / g.n - g.target.z);
            const now = this.simNow();
            const st = chase.get(gid) || { min: d, minAt: now, charging: false };
            // A real gain, not noise: two units of jitter must not keep resetting the
            // clock and hold the charge off forever.
            if (d < st.min - 0.25) { st.min = d; st.minAt = now; }
            // ...but only break the shape if breaking it can achieve something. If the
            // quarry is quicker than the quickest unit here, the charge catches nothing
            // and costs the formation -- it drags the body apart across the map, which
            // is the exact outcome the shape exists to prevent. A hopeless chase is
            // better conducted in good order. Its own top speed, not its current pace:
            // assume it can run, and only let go when we can still outrun it.
            const tgt = g.target.speed;
            g.tgtSpeed = (typeof tgt === 'number' && tgt > 0) ? tgt : 0;
            const canCatch = !g.tgtSpeed || g.fastest > g.tgtSpeed + Game.FORMATION_CHASE_MARGIN;
            // STOPPED GAINING, not "losing ground". Waiting for the gap to grow only
            // catches a quarry that runs away from us; one running ALONGSIDE at our own
            // pace holds the distance flat forever, so the minimum never moves, the
            // gap never exceeds it, and the horse stays leashed against something it
            // could have caught. The clock since the last real gain covers both: a
            // quarry pulling away stops improving it immediately, and so does one
            // matching us exactly.
            const sounding = canCatch && !st.charging
                && (now - st.minAt) > Game.FORMATION_STALL_MS;
            if (sounding) st.charging = true;
            chase.set(gid, st);
            g.charging = st.charging;
            // Cut the OTHER leash. Releasing a unit from the pace is only half of it:
            // formationAim clamps every unit's aim to its own slot, and on an attack
            // that slot is the target PLUS an offset. So a charger sprints to a spot
            // beside the quarry and stops dead there -- released, gaining, and then
            // snapping back into place, which is what asp67 watched it do.
            //
            // A charge leaves the formation altogether: no slot, no lane, no shared
            // pace. The march speed has to go with the rest or moveSpeedOf finds a
            // unit with no group and holds it to the pace anyway.
            if (sounding) {
                all.forEach(u => {
                    if (!u || u.formationGroup !== gid) return;
                    if (!((u.speed || 1) > g.tgtSpeed + Game.FORMATION_CHASE_MARGIN)) return;
                    u.formationOffset = null;
                    u.formationAxis = null;
                    u.formationGroup = null;
                    u.marchSpeed = null;
                });
            }
        });
        chase.forEach((_, gid) => { if (!seen.has(gid)) chase.delete(gid); });
    }

    // How long the approach may go without gaining ground before it is called off.
    static get FORMATION_STALL_MS() { return 3000; }

    // How much faster than the quarry the fastest chaser has to be before the charge is
    // worth sounding. Matching its speed is not catching it.
    static get FORMATION_CHASE_MARGIN() { return 0.05; }

    // Close enough to its place to be held to the march pace again. Half a rank.
    static get FORMATION_IN_PLACE() { return 1.0; }
    // How far behind the lead a member runs at its own speed; nearer, it closes on a ramp
    // from the body's pace (moveSpeedOf, b1110). Twice FORMATION_IN_PLACE: a member in
    // place by that test still closes the last of the gap, a little faster than the body.
    static get FORMATION_CATCH_UP() { return 2.0; }
    // How far behind its place a trebuchet falls before the body stops to wait (b1110).
    static get FORMATION_SIEGE_WAIT() { return 4; }

    // What the formed-up part of a body does while the rest is still finding its
    // place: it eases off, to a fraction of the march pace.
    //
    // Without this the SLOWEST unit can never form up, and the slowest unit is exactly
    // the one the pace is set to. Releasing it to "its own speed" hands it the pace it
    // was already being held to -- it gains nothing on the ranks ahead and marches out
    // of position for the whole approach. Every other unit could catch up and it could
    // not, which is the one case the release existed to cover.
    static get FORMATION_REFORM_PACE() { return 0.6; }

    // How near its slot a member counts as standing in it (the standing orders' arrival test).
    static get FORMATION_AT_SLOT() { return 1.6; }

    // Has any part of this formation stopped in its slots? Once per step per order: every
    // member asks while moving.
    formationSettled(order) {
        const step = this.clock ? this.clock.stepNo : 0;
        if (order._settledStep === step) return order._settled;
        order._settledStep = step;
        order._settled = order.units.some(p => p.health > 0 && p._standingOrder === order && !p.isMoving && (() => {
            const s = order.slots.get(p);
            return !!s && WarMath.hypot(p.x - s.x, p.z - s.z) <= Game.FORMATION_AT_SLOT;
        })());
        return order._settled;
    }

    moveSpeedOf(unit, deltaTime) {
        if (!unit) return 1.0;
        const wasStanding = !!unit._formWait;   // last step's answer (see the siege wait below)
        unit._formWait = false;
        const own = unit.speed || 1.0;
        const m = unit.marchSpeed;
        if (!(typeof m === 'number' && m > 0)) return own;
        const pace = Math.min(m, own);
        const order=unit._standingOrder;
        // Joining a formation that has stopped: at its own top speed (asp67, b1050). The
        // shared pace is for marching in unison. Measured on 4 Oct: a chariot (speed 2)
        // crept 82 units to an army of 68 standing in its slots at 0.54 -- the march's
        // 0.9, cut again to 60% because a priest was healing -- for over a minute.
        if (order && !order.fighting && order.slots && this.formationSettled(order)) {
            const slot = order.slots.get(unit);
            if (!slot || WarMath.hypot(unit.x - slot.x, unit.z - slot.z) > Game.FORMATION_AT_SLOT) return own;
        }
        // matchSpeed sets the pace of the FORMATION, not a leash on every unit. A unit
        // out of its place runs at its own speed until it FINDS that place, and is held
        // to the pace again the moment it has.
        //
        // Released on arrival, not on a budget. What stood here handed each unit a debt
        // in world units and drew it down by the distance it should have been gaining --
        // which a blocked unit pays off while standing still, arriving nowhere with
        // nothing left to spend. Measured on a half-turn: the debt hit zero after four
        // seconds and the melee spent the rest of the march in the wrong order, frozen,
        // looking exactly like congestion and caused by arithmetic. A unit that cannot
        // get through now keeps trying for as long as it takes.
        const ax = unit.formationAxis, g = (this._formLead && unit.formationGroup != null)
            ? this._formLead.get(unit.formationGroup) : undefined;
        let ramp = 0;
        if (ax && g) {
            // The chase is on -- but only for the ones who can win it. A unit no
            // faster than the quarry adds nothing by breaking ranks and subtracts a
            // formation, so the horse goes and the foot keeps marching in good order
            // behind it. Authoritative while charging: this returns for both answers,
            // because the out-of-place test below would otherwise release the very
            // units this is holding back (the chargers race ahead, which makes
            // everyone left behind look out of place, which is exactly what they now
            // are and exactly what they should not sprint to fix).
            if (g.charging) {
                return own > (g.tgtSpeed || 0) + Game.FORMATION_CHASE_MARGIN ? own : pace;
            }
            const along = (unit.x - unit.targetX) * ax.x + (unit.z - unit.targetZ) * ax.z;
            // Past its slot, walking back to it as the body comes on (b1110): at its own
            // speed, and nobody waits for it -- the two are closing anyway.
            if (along > Game.FORMATION_IN_PLACE) return own;
            // Behind the lead it catches up on a ramp (b1110, asp67: "a formation forming
            // close to a trebuchet turns into a jitter dance"): the body's pace at the lead,
            // its own speed FORMATION_CATCH_UP behind it, in proportion between. It was a
            // switch at FORMATION_IN_PLACE -- the body's pace inside, its own speed outside
            // -- and a unit a rank back in a crowd was shoved across it by its neighbours'
            // separation every few steps: measured in asp67's match of 25 October (20:37),
            // an archer marching beside its trebuchet at 0.096 lunged one step at its own
            // 1.1 every 0.3 s, and so did every unit near the line.
            const behind = g.lead - along;
            if (behind >= Game.FORMATION_CATCH_UP) return own;   // still finding its place
            if (behind > 0) ramp = behind / Game.FORMATION_CATCH_UP;
            // Standing for a trebuchet, one close behind the lead stands with the rest:
            // closing on a lead that does not move, the ramp would inch it on for ever.
            // With slack (b1113): one walking in stands once within half a rank, one
            // standing walks again only from FORMATION_CATCH_UP back. A single line at
            // FORMATION_IN_PLACE was crossed both ways by the neighbours' separation nudges:
            // in asp67's match of 26 October (13:11) a Greek wedge standing for its
            // trebuchet flipped its soldiers between the standing and the walking pose 73
            // times in one second, ten of twelve twitching on the spot (asp67's video).
            if (g.trailing > 0 && g.waitForSiege
                && behind <= (wasStanding ? Game.FORMATION_CATCH_UP : Game.FORMATION_IN_PLACE / 2)) ramp = 0;
        }
        const held = s => ramp > 0 ? s + (own - s) * ramp : s;
        // The regrouping slowdowns hold back the units IN place, so others can close up;
        // a unit still finding its place is released above, before them (b1050). The
        // priest check stood first and slowed the stragglers too, the very units it waits for.
        // A priest temporarily leaves its lane to heal, but remains part of the
        // marching body. Keep the existing regrouping pace until it returns.
        if(order&&!order.fighting&&order.units.some(p=>p.health>0&&p._standingOrder===order&&p._healingFormation))
            return held(pace * Game.FORMATION_REFORM_PACE);
        // In place, but the body is not: hold back so the stragglers can close. The
        // slowest of them is running at exactly this pace, so anything at or above
        // it leaves that one behind permanently.
        // Slower than every member catching up, too (b1110): one slower than the march's
        // pace -- it joined after the pace was set -- never closed on a body at 60% of it.
        // A trebuchet catching up (b1110, asp67): the body stands until it is in place,
        // then marches on with it. Held to 60% of a trebuchet's 0.16 it crept at 0.1 --
        // slower than the engine it waited for, "so slow that it looks comical" -- and
        // closed the gap at 0.064 instead of the trebuchet's whole 0.16.
        if (ax && g && g.trailing > 0 && g.waitForSiege) { if (!ramp) unit._formWait = true; return held(0); }
        if (ax && g && g.trailing > 0) return held(Math.min(pace, g.trailingSpeed) * Game.FORMATION_REFORM_PACE);
        return held(pace);
    }

    // Where a unit marching in formation should be heading RIGHT NOW.
    //
    // Aiming straight at its own slot is not enough. Every unit starts from roughly the
    // same spot, so the paths to five slots a few units apart are very nearly parallel:
    // measured on a 385-unit march, a five-man line was 1 unit wide at the start and
    // only reached its full 16 in the last stretch. The army crossed the map as a column
    // and fanned out at the door.
    //
    // So aim at the unit's LANE instead -- the line through its slot along the axis of
    // march -- a short step ahead of wherever it has got to. The lateral error is then a
    // real distance to be walked off at full speed, which happens in the first seconds,
    // and the shape holds for the whole march instead of assembling on arrival.
    static get FORMATION_LOOKAHEAD() { return 10; }

    formationAim(unit, slotX, slotZ) {
        const ax = unit && unit.formationAxis;
        if (!ax) return { x: slotX, z: slotZ };
        const rx = unit.x - slotX, rz = unit.z - slotZ;
        // Negative while the unit is still short of its slot along the march.
        const along = rx * ax.x + rz * ax.z;
        const step = Math.min(0, along + Game.FORMATION_LOOKAHEAD);
        return { x: slotX + ax.x * step, z: slotZ + ax.z * step };
    }

    // ---- Cross-seat contact ---------------------------------------------------
    // One scan, two consumers: the sighting seat's memory of enemy units, and a feed the
    // spectator camera can cut to. They ask the same question -- who has eyes on whom --
    // and asking it twice would be two scans that could disagree.
    //
    // The memory replaced CONTACT and CONTACT LOST lines in recentEvents (asp67, b1042).
    // Those were moments, gone next turn, and capped at four a turn; what they MEANT was
    // left to the model to carry, and models did not. A fight's enemies stand still, the
    // watcher died, the lines stopped -- and space-bunny wrote "their field army is dead"
    // ten turns running over a living army of 9 to 17. A unit seen is now remembered as it
    // was last seen, the way a node and a building are: where, how hurt, what it carried,
    // how long ago, and where this pass through sight began, which with the last-seen spot
    // is a heading. See noteUnitSighting and sweepUnitMemory.
    //
    // Reported ONLY where the seat can actually see: the same vision radii its own fog
    // uses. A sighting of something a seat could not have seen would be the harness
    // handing it a free scout.
    //
    // How far a thing must have gone between coming into sight and its last sighting for
    // the first spot to be worth stating. Below this the two are one coordinate said
    // twice -- something sitting on the edge of vision -- not a heading.
    //
    // The number is measured, not chosen. Across a real match the nineteen
    // sighted-then-lost pairs fall in two clumps and nothing lies between them: TWELVE
    // at exactly 0.0, then 5.8, 6.4, 10.0, 13.2, 14.0, 15.1, 36.2. Three: clear of the
    // +/-1 that integer coordinates can invent, and clear of the smallest real movement
    // by nearly a factor of two.
    static get CONTACT_FLAP_DIST() { return 3; }
    static get CONTACT_CAMERA_RANGE() { return 100; }

    // ONE seat per call, cycling. The scan is O(my things x their things) and at four
    // seats of 200 it measured 11.9ms done all at once -- a 12ms stall inside a 16ms
    // frame, four times a second, for a spectator convenience. Round-robin at the same
    // 4Hz gives each seat a look once a second and costs a quarter of that per tick.
    //
    // Nothing is lost to the delay: the fastest unit in the game covers 2.2 units in
    // that second, against vision radii of 12 to 60. A contact cannot slip through a
    // gap that small.
    // ---- Enemy unit memory (asp67, b1042) -------------------------------------
    // Per seat, by unit id: the last time each enemy unit was seen, as it was then. Fed by
    // the contact scan (about once a second per seat, so a scout passing between two turns
    // is still remembered) and refreshed exactly when a state is built. The state shows
    // the UNIT_MEMORY_SHOWN most useful of them; the rest stay here and step in when those
    // leave the list.
    //
    // A record is forgotten only for what the seat itself could know:
    //   - its owner is defeated (public);
    //   - it was seen to die: in sight at the last look, gone now with its spot in sight;
    //   - this seat's own units killed it (its battle report counts that).
    // Anything else that died stays remembered as last seen -- the seat never saw it go,
    // so its fate is unknown, and dropping it would tell the seat that it died.
    //
    // A record is UNLOCATED -- out of the list, still in the opponent's tally -- once its
    // last-seen spot, having been out of sight, is seen again without it. A unit walking
    // out of vision that is still being watched keeps its spot: that is where it left, and
    // with the spot it came into sight at, the way it went.
    static get UNIT_MEMORY_SHOWN() { return 50; }
    // A match-long map is a leak; past this the oldest sightings go first.
    static get UNIT_MEMORY_MAX() { return 400; }

    noteUnitSighting(viewer, t, now) {
        const mem = viewer._unitMemory || (viewer._unitMemory = new Map());
        const key = String(t.id);
        let r = mem.get(key);
        if (!r) mem.set(key, r = { id: t.id, e: t, owner: t.owner });
        if (!r.visible) { r.sx = t.x; r.sz = t.z; }     // this pass through sight begins here
        r.x = t.x; r.z = t.z; r.type = t.type || 'unit';
        r.hp = Math.round((t.health / (t.maxHealth || t.health || 1)) * 100);
        r.carrying = this.observedWorkerLoad(t);
        r.at = r.t = now; r.visible = true; r.located = true; r.spotHidden = false;
    }

    // Everything remembered and not in `sighted` (ids seen this look). `see` is the
    // seat's vision now. `t` on a record is when it was last looked at, for the merge.
    sweepUnitMemory(viewer, sighted, see, now) {
        const mem = viewer._unitMemory;
        if (!mem) return;
        const seats = (this.aiManager && this.aiManager.aiPlayers) || [];
        mem.forEach((r, key) => {
            if (sighted.has(key)) return;
            const o = r.owner === 'player' ? this.player : seats.find(a => a.id === r.owner);
            if (o && this.isPlayerEliminated && this.isPlayerEliminated(o)) { mem.delete(key); return; }
            const spotSeen = see(r.x, r.z);
            if (!(r.e.health > 0)) {
                const killer = r.e._lastAttacker;
                if ((r.visible && spotSeen) || (killer && killer.owner === viewer.id)) { mem.delete(key); return; }
            }
            r.visible = false; r.t = now;
            if (!spotSeen) r.spotHidden = true;
            else if (r.spotHidden) r.located = false;
        });
        if (mem.size > Game.UNIT_MEMORY_MAX) {
            [...mem.entries()].sort((a, b) => a[1].at - b[1].at)
                .slice(0, mem.size - Game.UNIT_MEMORY_MAX).forEach(([k]) => mem.delete(k));
        }
    }

    // A state build looks at a copy -- building a state must not change the world -- and
    // its commit lays the copy over what the scan has learnt since: a record the scan
    // touched after the build wins, one the build dropped stays dropped.
    copyUnitMemory(viewer) {
        return new Map([...(viewer._unitMemory || [])].map(([k, r]) => [k, Object.assign({}, r)]));
    }

    mergeUnitMemory(built, live, builtAt) {
        (live || new Map()).forEach((r, k) => {
            const b = built.get(k);
            if (b ? r.t > b.t : r.t > builtAt) built.set(k, r);
        });
        return built;
    }

    // The seat's enemyUnits: in sight first, then the most recently seen, located only.
    rememberedUnits(viewer) {
        const mem = viewer._unitMemory;
        if (!mem) return [];
        const seats = (this.aiManager && this.aiManager.aiPlayers) || [];
        return [...mem.values()].filter(r => r.located)
            .sort((a, b) => (b.visible - a.visible) || (b.at - a.at))
            .slice(0, Game.UNIT_MEMORY_SHOWN)
            .map(r => {
                const moved = r.sx !== undefined && WarMath.hypot(r.x - r.sx, r.z - r.sz) >= Game.CONTACT_FLAP_DIST;
                // Its type's reach, as the seat can know it: the owner's civilization shows in
                // the unit, the owner's research does not.
                const o = r.owner === 'player' ? this.player : seats.find(a => a.id === r.owner);
                const def = o && typeof getUnitDefFor === 'function' ? getUnitDefFor(o.civilization, r.type) : null;
                const reach = def && def.range >= 3 ? { reach: Math.round(def.range * 10) / 10 } : {};
                return Object.assign(
                    { id: r.id, type: r.type, x: Math.round(r.x), z: Math.round(r.z), owner: this.seatLabel(r.owner), healthPct: r.hp }, reach,
                    r.carrying !== undefined ? { carrying: r.carrying } : {},
                    { visible: !!r.visible },
                    r.visible ? {} : { secondsAgo: Math.max(0, Math.round(this.realSecsSince(r.at))) },
                    moved ? { sightedAt: [Math.round(r.sx), Math.round(r.sz)] } : {});
            });
    }

    // One rival's remembered units, located or not, by type, with how old the newest and
    // oldest sighting are -- what keeps a 30-strong army that slipped away from being
    // forgotten along with its last position.
    unitMemoryTally(viewer, ownerId) {
        const mem = viewer._unitMemory;
        if (!mem) return null;
        const counts = {};
        let first = Infinity, last = -Infinity;
        mem.forEach(r => {
            if (r.owner !== ownerId) return;
            counts[r.type] = (counts[r.type] || 0) + 1;
            if (r.at < first) first = r.at;
            if (r.at > last) last = r.at;
        });
        if (!Object.keys(counts).length) return null;
        const age = at => Math.max(0, Math.round(this.realSecsSince(at)));
        return { counts, newest: age(last), oldest: age(first) };
    }

    // Observable cargo only: never consult a task, destination or harvest target.
    observedWorkerLoad(unit) {
        if (unit.type !== 'worker') return undefined;
        if (!unit.carryingResource || !(unit.harvestAmount > 0)) return 'empty';
        return ['food', 'wood', 'stone', 'gold'].includes(unit.carryingResourceType)
            ? unit.carryingResourceType : 'unknown';
    }

    detectContacts() {
        const players = (this.aiManager && this.aiManager.aiPlayers) || [];
        if (players.length < 2) return;
        this._contactTurnIdx = ((this._contactTurnIdx || 0) + 1) % players.length;
        const only = players[this._contactTurnIdx];
        const cam = [];

        // Vision sources per seat, built once: living units and FINISHED buildings,
        // the same rule the fog uses (a construction plot sees nothing).
        const eyes = new Map();
        players.forEach(p => {
            const list = [];
            (p.units || []).forEach(u => {
                if (!(u.health > 0)) return;
                list.push({ e: u, r: this.unitVision(u) });
                if (u.watch) for (const c of this.towerWatchCircles(u)) list.push({ e: { x: c.x, z: c.z, type: u.type, owner: u.owner }, r: c.r });
            });
            (p.buildings || []).forEach(b => {
                if (b.health > 0 && !b.underConstruction)
                    for (const c of this.buildingSightCircles(b))
                        list.push({ e: c.x === b.x && c.z === b.z ? b : { x: c.x, z: c.z, type: b.type, owner: b.owner }, r: c.r });
            });
            eyes.set(p, list);
        });

        players.forEach(viewer => {
            if (viewer !== only) return;
            const now = this.simNow();
            const sighted = new Set();
            const myEyes = eyes.get(viewer) || [];
            // The seat's vision for the sweep, as the state builder sees it.
            const see = typeof buildVisionTest === 'function' ? buildVisionTest(this, viewer, true)
                : (x, z) => myEyes.some(s => WarMath.hypot(s.e.x - x, s.e.z - z) <= s.r);
            if (!myEyes.length) { this.sweepUnitMemory(viewer, sighted, () => false, now); return; }

            // One circle around everything this seat owns, so a rival on the far side of
            // the map is dismissed in a single hypot instead of one per unit I own. At
            // 200 units a side that is the difference between a quarter of a million
            // distance checks a second and a few thousand: the inner loop only runs for
            // rivals that are plausibly close to SOMETHING of mine.
            let cx = 0, cz = 0;
            myEyes.forEach(s => { cx += s.e.x; cz += s.e.z; });
            cx /= myEyes.length; cz /= myEyes.length;
            let reach = 0;
            myEyes.forEach(s => {
                const d = WarMath.hypot(s.e.x - cx, s.e.z - cz) + Math.max(s.r, Game.CONTACT_CAMERA_RANGE);
                if (d > reach) reach = d;
            });

            players.forEach(other => {
                if (other === viewer) return;
                const targets = [];
                (other.units || []).forEach(u => { if (u.health > 0) targets.push(u); });
                (other.buildings || []).forEach(b => { if (b.health > 0 && !Game.hiddenSite(b)) targets.push(b); });
                const pairBest = { dist: Infinity, x: 0, z: 0, target: null, mine: null, hit: false };

                targets.forEach(t => {
                    // Cheap rejection first: outside the circle round everything I own,
                    // no eye of mine can see it and no unit of mine is near it.
                    if (WarMath.hypot(t.x - cx, t.z - cz) > reach) return;
                    // Both answers in one pass: the CLOSEST of my things to it (the
                    // camera's question, which counts near misses nobody saw) and
                    // whether any of them could actually see it (the event's question).
                    // No early exit -- breaking on the first seeing eye leaves `best` a
                    // partial minimum, and the camera would then read a distance that
                    // is merely the first one tried.
                    let best = Infinity, sawAt = null, nearMine = null;
                    for (const src of myEyes) {
                        const d = WarMath.hypot(src.e.x - t.x, src.e.z - t.z);
                        // Prefer a UNIT over a building at equal distance: the shot is
                        // "from the thing that walked into them", and a barracks did not
                        // walk anywhere.
                        if (d < best || (d === best && nearMine && nearMine.type &&
                                         BUILDING_DEFS[nearMine.type] && !BUILDING_DEFS[src.e.type])) {
                            best = d; nearMine = src.e;
                        }
                        if (sawAt === null && d <= src.r) sawAt = d;
                    }
                    if (sawAt !== null && !t.isWonder && !(t.type && BUILDING_DEFS[t.type])) {
                        this.noteUnitSighting(viewer, t, now);
                        sighted.add(String(t.id));
                    }
                    // The camera cuts to ONE thing. Keeping every pair inside 100
                    // built 417 throwaway objects a scan in a big fight, to choose one
                    // from — so keep only the closest for this pair of seats.
                    if (best <= Game.CONTACT_CAMERA_RANGE && best < pairBest.dist) {
                        pairBest.dist = best; pairBest.x = t.x; pairBest.z = t.z;
                        pairBest.target = t; pairBest.mine = nearMine; pairBest.hit = true;
                    }
                });
                if (pairBest.hit) {
                    cam.push({ viewer, other, dist: pairBest.dist, x: pairBest.x, z: pairBest.z,
                               target: pairBest.target, mine: pairBest.mine, at: Date.now() });
                }
            });

            this.sweepUnitMemory(viewer, sighted, see, now);
        });

        // Kept PER VIEWER, because only one was scanned: overwriting the whole feed
        // each tick would leave the camera looking at a single seat's contacts and
        // blind to the other three until their turn came round.
        this._contactFeedBy = this._contactFeedBy || {};
        this._contactFeedBy[only.id] = cam;
        this._contactFeed = Object.keys(this._contactFeedBy)
            .reduce((all, k) => all.concat(this._contactFeedBy[k]), [])
            .sort((a, b) => a.dist - b.dist);
    }

    // ---- Exploration tracking (per player) ------------------------------------
    // A coarse "ground I have ever seen" bitmap per player, marked every
    // discovery sweep (250ms) around every living unit and building. Aggregated
    // into a 7×7 tile summary that the LLM state exposes as map.exploration —
    // small enough to send every turn, granular enough to steer scouting
    // toward genuinely dark parts of the map.
    markExploration(owner) {
        if (!owner) return;
        const G = this.EXPLORE_GRID;
        if (!owner._explored || owner._explored.length !== G * G) owner._explored = new Uint8Array(G * G);
        const size = (this.terrain && this.terrain.size) || 800;
        const cell = size / G;
        const half = size / 2;
        const grid = owner._explored;
        const mark = (x, z, range) => {
            const cr = Math.ceil(range / cell);
            const cx = Math.floor((x + half) / cell);
            const cz = Math.floor((z + half) / cell);
            for (let dz = -cr; dz <= cr; dz++) {
                for (let dx = -cr; dx <= cr; dx++) {
                    const gx = cx + dx, gz = cz + dz;
                    if (gx < 0 || gx >= G || gz < 0 || gz >= G) continue;
                    const wx = (gx + 0.5) * cell - half;
                    const wz = (gz + 0.5) * cell - half;
                    if (WarMath.hypot(wx - x, wz - z) <= range) grid[gz * G + gx] = 1;
                }
            }
        };
        (owner.units || []).forEach(u => {
            if (!(u.health > 0)) return;
            mark(u.x, u.z, this.unitVision(u));
            if (u.watch) for (const c of this.towerWatchCircles(u)) mark(c.x, c.z, c.r);
        });
        (owner.buildings || []).forEach(b => {
            if (b.health > 0) for (const c of this.buildingSightCircles(b)) mark(c.x, c.z, c.r);
        });
    }

    // Percent (0-100) of each map tile this player has ever seen, as a 7×7
    // row-major grid: out[row][col], row 0 = north edge (z=-half), col 0 =
    // west edge (x=-half). Finer than the old 3×3 compass so models can aim
    // scouts at genuinely dark tiles instead of whole map ninths.
    explorationSummary(owner) {
        const T = this.EXPLORE_TILES;
        const out = Array.from({ length: T }, () => new Array(T).fill(0));
        if (!owner || !owner._explored) return out;
        const G = this.EXPLORE_GRID, S = G / T; // 6 bitmap cells per tile side
        for (let tz = 0; tz < T; tz++) {
            for (let tx = 0; tx < T; tx++) {
                let seen = 0;
                for (let z = tz * S; z < (tz + 1) * S; z++) {
                    for (let x = tx * S; x < (tx + 1) * S; x++) seen += owner._explored[z * G + x];
                }
                out[tz][tx] = Math.round((seen / (S * S)) * 100);
            }
        }
        return out;
    }

    // Persistent first-contact memory: has `viewer` ever SEEN any unit or
    // building of each rival? Drives the discovery gate on rival army/building
    // counts (epochs stay public — heralds announce age-ups). Monotonic: once
    // met, always met. The human viewer uses its fog (what was actually shown
    // on screen); AI viewers use the same live vision as their discovery.
    updateRivalContacts(viewer) {
        if (!viewer) return;
        if (!viewer._metRivals) viewer._metRivals = new Set();
        const isHuman = viewer === this.player;
        // Built only if some rival is still unmet: most calls find everyone met.
        let see = null;
        const canSee = (x, z) => isHuman
            ? !!(this.fogOfWar && this.fogOfWar.isPositionVisible(x, z))
            : (see || (see = buildVisionTest(this, viewer)))(x, z);
        const consider = (owner, key) => {
            if (owner === viewer || viewer._metRivals.has(key)) return;
            const spotted = (owner.units || []).some(u => u.health > 0 && canSee(u.x, u.z)) ||
                            (owner.buildings || []).some(b => b.health > 0 && canSee(b.x, b.z));
            if (spotted) viewer._metRivals.add(key);
        };
        this.aiManager.aiPlayers.forEach(o => consider(o, o.id));
        if (!this.spectatorMode && this.player) consider(this.player, 'player');
    }

    // Centre of this player's least-explored map tile (7×7 — the same grid the
    // models see) — where a scout learns the most. Ties break in reading order
    // (NW corner first); callers add jitter so repeated picks spread within
    // the tile.
    leastExploredSection(owner) {
        const sum = this.explorationSummary(owner);
        const T = this.EXPLORE_TILES;
        const size = (this.terrain && this.terrain.size) || 800;
        const tile = size / T;
        let br = 0, bc = 0;
        for (let r = 0; r < T; r++) {
            for (let c = 0; c < T; c++) {
                if (sum[r][c] < sum[br][bc]) { br = r; bc = c; }
            }
        }
        return {
            name: `tile[${br}][${bc}]`,
            pct: sum[br][bc],
            x: Math.round((bc + 0.5) * tile - size / 2),
            z: Math.round((br + 0.5) * tile - size / 2)
        };
    }

    // A finished trebuchet site becomes a trebuchet on wheels, where it stands (b1110,
    // asp67): the simple engine, or the advanced one from a trebuchet_advanced site;
    // with the damage the site took, facing as the site did. The site leaves without a
    // collapse or a loss -- nothing was destroyed.
    mobilizeTrebuchet(site) {
        const owner = this.getOwnerByBuilding(site);
        if (!owner || typeof createUnit !== 'function') return false;
        const unit = createUnit(trebuchetTierOf(site.type).unit, site.x, site.z, site.owner, site.civilization, site.age);
        if (!unit) return false;
        unit.health = site.health >= site.maxHealth - 0.5 ? unit.maxHealth : Math.max(1, Math.min(unit.maxHealth, site.health));
        unit._spawnDir = site._drawRY != null ? site._drawRY : (site.rotationY || 0);
        site.underConstruction = false;
        site.buildProgress = site.buildTime || 0;
        const i = owner.buildings.indexOf(site);
        if (i > -1) owner.buildings.splice(i, 1);
        this.renderer.removeBuilding(site);
        owner.units.push(unit);
        this.renderer.addUnit(unit);
        if (owner.resources) owner.resources.updatePopulation(Game.populationOf(owner.units));
        site._engine = unit;
        // The site is gone, and "gone" is read off the health everywhere: by whoever was
        // attacking it, by a stone in flight, and by every seat that remembers it. It
        // kept its health (b1110-b1264), so attackers went on shooting the empty spot
        // and its "death" was booked as a lost trebuchet. The engine has the damage; no
        // loss is noted, because destroyTarget never runs for it.
        site.health = 0;
        return true;
    }

    // Finish a construction site: full HP, becomes functional, grants pop bonus.
    completeConstruction(building) {
        if (!building || !building.underConstruction) return;
        // A trebuchet rolls off the site as a unit on wheels (b1110).
        if (Game.isTrebuchetBuilding(building.type) && this.mobilizeTrebuchet(building)) return;
        this.noteWonder(building, 'built');   // no-op unless it IS a wonder
        building.underConstruction = false;
        building.buildProgress = building.buildTime || 0;
        // A site finishes with the damage it took while going up (b1110); an undamaged
        // one at full health (the tolerance absorbs the sum of the steps' rounding).
        if (building.health >= building.maxHealth - 0.5) building.health = building.maxHealth;
        const owner = this.getOwnerByBuilding(building);
        // Re-derive the cap from everything standing (never accumulate).
        if (owner) this.recomputeMaxPopulation(owner);
        // Populate train options for military buildings (barracks/stable/archery_range)
        // for THIS owner's age — otherwise LLM/freshly-built buildings can't train.
        if (typeof getTrainOptionsForBuilding === 'function') {
            const opts = getTrainOptionsForBuilding(building.type, owner ? owner.age : 'stone', building.civilization);
            if (opts && opts.length) building.trainOptions = opts;
        }
        if (this.renderer && this.renderer.onBuildingCompleted) {
            this.renderer.onBuildingCompleted(building);
        }
        this.sound?.completed('built', building);
        // A drop-off exists again: wake the economy that stalled without one.
        if (building.type === 'town_center' && owner) this.onTownCenterBuilt(owner);
    }

    // An owner's construction site with NO live worker building it (its builder was
    // killed or deleted, so it would otherwise sit half-built forever). Returns the
    // one nearest `unit` and within SITE_VICINITY of it, or null if there is none.
    findOrphanedConstruction(owner, unit) {
        if (!owner || !owner.buildings) return null;
        const units = owner.units || [];
        let best = null, bestD = Infinity;
        for (const b of owner.buildings) {
            if (!b.underConstruction || b.health <= 0) continue;
            if (Game.isTrebuchetBuilding(b.type)) continue;   // an engineer's job, never a villager's (b1110)
            const hasBuilder = units.some(u => u && u.health > 0 && u.type === 'worker' &&
                u.task === 'building' && u.buildTarget === b);
            if (hasBuilder) continue;
            if (!unit) return b;
            const d = WarMath.hypot(b.x - unit.x, b.z - unit.z);
            if (d <= Game.SITE_VICINITY && d < bestD) { bestD = d; best = b; }
        }
        return best;
    }

    // How far a worker goes unasked to a site nobody builds (b1455, asp67) or to a farm
    // nobody works (b1501): about 12 s of walking. Beyond it the site or the farm waits for
    // an order. An engineer has ENGINEER_VICINITY.
    static get SITE_VICINITY() { return 150; }

    // The idle worker nearest `site` (or farm): who takes it up unasked (b1454). It was whichever
    // idle worker came first in the list, from any distance: in a match of 19 December 2026
    // a scout resting beside the enemy's base walked 674 units for a tower, and died on the
    // way, while another stood idle at 189.
    idleHandFor(owner, site) {
        let best = null, bestD = Infinity;
        for (const u of (owner && owner.units) || []) {
            if (u.type !== 'worker' || u.health <= 0 || u.task || u.isMoving || u.farmRef) continue;
            if (u.isAttacking || u.attackTarget || u.attackMove) continue;
            const d = WarMath.hypot(u.x - site.x, u.z - site.z);
            if (d <= Game.SITE_VICINITY && d < bestD) { bestD = d; best = u; }
        }
        return best;
    }

    // Send a worker to (continue) building a site.
    assignWorkerToSite(unit, site) {
        unit.task = 'building';
        unit.buildTarget = site;
        unit.isBuilding = false;
        unit.isMoving = true;
        unit.targetX = site.x;
        unit.targetZ = site.z;
    }

    // Free a worker after it finishes (or loses) a build: resume former task if it
    // was borrowed, become the farmer if it built a farm, otherwise go idle.
    releaseBuilder(unit, site) {
        unit.isBuilding = false;
        // State 4's walk raises isMoving now, so drop it here: without this a
        // builder released mid-walk (site destroyed under it) would keep the flag,
        // fall through to State 1 once its task is cleared, and march off after
        // whatever stale targetX it happened to be carrying. Every restore branch
        // below re-raises it WITH a fresh target of its own.
        unit.isMoving = false;
        unit.task = null;
        unit.buildTarget = null;

        if (this.applyQueuedAssign(unit)) return;   // ordered onward while it was building

        if (unit._formerTask) {
            const f = unit._formerTask;
            unit._formerTask = null;
            if (f.task === 'farm_work' && f.farmRef && f.farmRef.health > 0) {
                f.farmRef.assignedWorker = unit;
                unit.task = 'farm_work';
                unit.farmRef = f.farmRef;
                unit.isMoving = true;
                unit.targetX = f.farmRef.x + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                unit.targetZ = f.farmRef.z + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                return;
            }
            if ((f.task === 'harvesting' || f.task === 'carrying') && f.harvestTarget) {
                unit.task = 'harvesting';
                unit.harvestTarget = f.harvestTarget;
                unit.isMoving = true;
                unit.targetX = f.harvestTarget.x;
                unit.targetZ = f.harvestTarget.z;
                unit.carryingResource = false;
                return;
            }
            return; // former task was idle -> stay idle
        }

        // An idle worker that just finished a farm becomes its farmer
        if (site && site.health > 0 && !site.underConstruction && site.type === 'farm' && !site.assignedWorker) {
            site.assignedWorker = unit;
            unit.task = 'farm_work';
            unit.farmRef = site;
            unit.isMoving = true;
            unit.targetX = site.x + (this.rand(unit, 'farm-spot') - 0.5) * 3;
            unit.targetZ = site.z + (this.rand(unit, 'farm-spot') - 0.5) * 3;
            return;
        }
        // A worker that just finished building looks for ANOTHER unfinished site with
        // no builder (e.g. one whose worker was killed/deleted) and continues it,
        // instead of going idle — so abandoned construction still gets completed.
        const orphan = this.findOrphanedConstruction(this.getOwner(unit), unit);
        if (orphan) { this.assignWorkerToSite(unit, orphan); return; }
        // Otherwise an idle builder simply goes idle again.
    }

    removeBuilding(building) {
        const idx = this.player.buildings.indexOf(building);
        if (idx > -1) {
            this.player.buildings.splice(idx, 1);
            this.renderer.killBuilding(building); // animated collapse (crumple + dust)
        }
    }

    // Get the resource pool for a unit or building's owner
    getOwnerResources(entity) {
        if (entity.owner === 'player') return this.player.resources;
        const ai = this.aiManager.aiPlayers.find(a => a.units.includes(entity) || a.buildings.includes(entity));
        return ai ? ai.resources : null;
    }

    // Get the owner data (player or AI) for a unit or building
    // Fire Arrows: the attacker's owner's bonus against buildings, found by owner id.
    rangedBuildingBonusOf(unit) {
        const owner = !unit ? null : unit.owner === 'player' ? this.player
            : (this.aiManager && this.aiManager.aiPlayers.find(a => a.id === unit.owner));
        return (owner && owner.rangedBuildingBonus) || 0;
    }
    // A civilization bonus against buildings for every soldier (b1059, the Vikings' Raid).
    raidBonusOf(unit) {
        const owner = !unit ? null : unit.owner === 'player' ? this.player
            : (this.aiManager && this.aiManager.aiPlayers.find(a => a.id === unit.owner));
        return (owner && owner.raidBonus) || 0;
    }

    getOwner(entity) {
        if (entity.owner === 'player') return this.player;
        return this.aiManager.aiPlayers.find(a => a.units.includes(entity) || a.buildings.includes(entity));
    }

    // Get all units on the map (player + AI)
    getAllUnits() {
        return this.renderer.units;
    }

    // Get all buildings on the map (player + AI)
    getAllBuildings() {
        return this.renderer.buildings;
    }

    update(deltaTime) {
        this.aiManager.update(deltaTime);
    }

    // A worker's node ran dry: send it to the nearest node of the SAME type that
    // its owner has actually DISCOVERED; it only goes idle when none is left.
    // Discovery honours each owner's own knowledge — fog exploration for the human
    // player, the _knownResIdx scouting memory for AI players (rule-based and LLM
    // alike) — so nobody walks to a node they have never seen.
    retargetDepletedWorker(unit, owner) {
        const wantType = unit.harvestTarget && unit.harvestTarget.type;
        // Say it once per node, to the owner only. A model that assigned workers to a
        // node its state still listed -- because the state reports what the player
        // BELIEVES, and belief lags what its own crew has just walked in on -- got an
        // "OK", then nothing, and no way to find out why. The workers went and looked,
        // which is exactly the evidence that corrects knownAmount, so telling the owner
        // leaks nothing it has not already earned.
        const node = unit.harvestTarget;
        if (node && wantType && owner && this.logPlayerEvent) {
            if (!owner._dryNodesTold) owner._dryNodesTold = new Set();
            const key = wantType + '@' + Math.round(node.x) + ',' + Math.round(node.z);
            if (!owner._dryNodesTold.has(key)) {
                owner._dryNodesTold.add(key);
                // Who emptied it decides what there is to say (b1459). Another seat's crew, out
                // of sight: the seat's memory was behind the world, and its workers found out.
                // Its own crew: nothing was "already" empty, yet that is what it was told, and
                // in five matches replayed all 208 such reports were of this kind. DeepSeek
                // asked in its survey why its orders went to dead nodes; they had been full.
                const how = node.emptiedBy === unit.owner ? 'is used up: your own workers took the last of it'
                    : 'was already exhausted when your workers reached it';
                this.logPlayerEvent(owner, `The ${wantType} at (${Math.round(node.x)}, ${Math.round(node.z)}) `
                    + `${how} — they are moving on to the nearest `
                    + `${wantType} you have discovered, or going idle if you have none left.`);
            }
        }
        // Continue nearest to the DEPLETED NODE, not to wherever the worker
        // happens to stand (often the Town Center mid-delivery — measuring from
        // there sent miners to a "nearest to base" node far across the map
        // instead of the next rock in their quarry).
        const fromX = unit.harvestTarget ? unit.harvestTarget.x : unit.x;
        const fromZ = unit.harvestTarget ? unit.harvestTarget.z : unit.z;
        unit.task = null;
        unit.harvestTarget = null;
        unit.isHarvesting = false;
        unit.harvestTimer = 0;
        if (!wantType || !this.terrain || !this.terrain.resources) return;

        const isHuman = owner === this.player;
        let best = null, bestDist = Infinity;
        this.terrain.resources.forEach((r, idx) => {
            if (r.type !== wantType || r.amount === undefined || r.amount <= 0) return;
            const known = isHuman
                ? (!this.fogOfWar || this.fogOfWar.isPositionVisible(r.x, r.z))
                : !!(owner._knownResIdx && owner._knownResIdx.has(idx));
            if (!known) return;
            const d = WarMath.hypot(r.x - fromX, r.z - fromZ);
            if (d < bestDist) { bestDist = d; best = r; }
        });
        if (!best) return; // nothing of this type discovered & left → idle

        unit.task = 'harvesting';
        unit.harvestTarget = best;
        unit.isMoving = true;
        unit.targetX = best.x + (this.rand(unit, 'node-spot') - 0.5) * 2;
        unit.targetZ = best.z + (this.rand(unit, 'node-spot') - 0.5) * 2;
    }

    updateWorkerTasks(deltaTime) {
        this.getAllUnits().forEach(unit => {
            if (unit.type !== 'worker') return;
            // A fighting worker belongs to updateCombat (same rule as
            // updateUnitMovement) — the economy mover otherwise drives it a
            // SECOND time per tick toward the combat targetX, doubling its
            // chase speed and shoving it onto the enemy's exact spot.
            if (unit.isAttacking) return;

            // Get owner's resources and buildings
            const owner = this.getOwner(unit);
            if (!owner) return;
            const resources = owner.resources;
            const buildings = owner.buildings;
            
            // --- STATE MACHINE: moving, harvesting, carrying, dropping ---
            
            // State 1: Moving to target (resource, town center, or move command).
            // Builders and repairers are EXCLUDED: they do their own walking in
            // States 4/4b, toward a live buildTarget/repairTarget rather than the
            // targetX/targetZ this state chases. `isMoving` doubles as this state's
            // SELECTOR, which is why applyBuilder sets it false — that was the only
            // way to hand a worker to State 4, and the renderer (which reads the
            // same flag for animation) therefore saw a builder as idle and hovered
            // it to the site with frozen legs. Naming the task here lets the walk
            // states raise isMoving honestly without being hijacked back into this
            // one, where a stale targetX would drag them the wrong way entirely.
            // No-op for today's states: a builder always arrived here with
            // isMoving false anyway.
            if (unit.isMoving && unit.task !== 'building' && unit.task !== 'repairing') {
                // A node can run dry WHILE we walk to it -- usually our own crew
                // finishes it. The depletion check in State 2 only fires once a worker
                // has ARRIVED and started harvesting, so until now a crew dispatched to
                // a node that emptied mid-journey walked the whole way to bare ground,
                // stood there a tick, and only then looked for somewhere else to go.
                // Across a desert map that is a long march for nothing.
                //
                // Carriers are exempt: they are walking to the Town Center with a load
                // and their harvestTarget is only where they mean to return afterwards.
                if (unit.task === 'harvesting' && !unit.carryingResource && unit.harvestTarget
                    && !unit.harvestTarget.isFarm && unit.harvestTarget.amount !== undefined
                    && unit.harvestTarget.amount <= 0) {
                    this.retargetDepletedWorker(unit, owner);
                    return;
                }
                const dx = unit.targetX - unit.x;
                const dz = unit.targetZ - unit.z;
                const dist = Math.sqrt(dx*dx + dz*dz);
                
                // Carriers target the town-center CENTER and "arrive" as soon as they
                // touch its drop radius — so they unload wherever they reach it (any
                // side), instead of all funnelling to one fixed drop point.
                const arrivalThreshold = (unit.task === 'carrying') ? 5.5 :
                                         (unit.task === 'harvesting') ? 2 : 0.5;
                
                if (dist > arrivalThreshold) {
                    unit.isMoving = true; // the mover owns the flag, not whichever caller assigned the task
                    const moveSpeed = this.moveSpeedOf(unit, deltaTime) * deltaTime / 1000 * 3;
                    unit.x += (dx / dist) * moveSpeed;
                    unit.z += (dz / dist) * moveSpeed;
                    this.renderer.updateUnitPosition(unit);
                } else {
                    // Arrived at target. Only PLAIN moves snap onto the exact point —
                    // harvesters and carriers used to be teleported ONTO their target
                    // (the node center ±1 / the TC center), which put workers INSIDE
                    // rocks, gold and bushes while mining, and inside the TC for a
                    // frame when delivering.
                    unit.isMoving = false;
                    if (arrivalThreshold <= 0.5) {
                        unit.x = unit.targetX;
                        unit.z = unit.targetZ;
                    }

                    // If harvesting task and at resource, start harvesting — from the
                    // node's RIM: if the stop position landed inside the node's visual
                    // radius, project it outward along the approach direction (every
                    // assignment path funnels through here, so one fix covers all).
                    if (unit.task === 'harvesting' && unit.harvestTarget && !unit.carryingResource) {
                        const n = unit.harvestTarget;
                        if (!n.isFarm) {
                            const RIM = { stone: 2.1, gold: 1.9, food: 1.45, wood: 0.9 };
                            const rim = RIM[n.type] || 1.2;
                            let rx = unit.x - n.x, rz = unit.z - n.z;
                            let rd = WarMath.hypot(rx, rz);
                            if (rd < rim) {
                                if (rd < 0.01) { // dead-center: spread by a stable per-unit angle
                                    const a = ((unit.id || '').length * 2.4 + n.x * 0.13 + n.z * 0.17) % 6.283;
                                    rx = WarMath.cos(a); rz = WarMath.sin(a); rd = 1;
                                }
                                unit.x = n.x + (rx / rd) * rim;
                                unit.z = n.z + (rz / rd) * rim;
                            }
                        }
                        unit.isHarvesting = true;
                        unit.harvestTimer = 0;
                    }
                    // A scout that has arrived has finished scouting. explore sets this
                    // task and nothing cleared it, so the worker stayed labelled a scout
                    // for the rest of the match: counted under workers.scouting, never
                    // under workers.idle, and refused by assign_workers from:"idle" --
                    // while isIdleWorker(), and therefore pickBuilder, considered the
                    // very same worker free. Two classifiers, one question, which is the
                    // trap the farm-worker counting comment in buildGameStateJSON was
                    // written about.
                    //
                    // The rule-based manager has cleared this for years (ai.js
                    // manageWorkers, step a) -- so the workaround existed and was applied
                    // to exactly the players nobody is measuring. Doing it here covers
                    // every owner, and leaves that one as a backstop for its other case:
                    // a scout that never arrives at all.
                    // ...unless it is on a route, which goes on to its next tile (b1084). Arriving
                    // anywhere else -- a build site, a node, a move -- ends the route.
                    if (unit._route && this.continueRoute(unit)) { this.renderer.updateUnitPosition(unit); return; }
                    if (unit.task === 'scouting') unit.task = null;
                    this.renderer.updateUnitPosition(unit);
                }
                // While moving, skip other task logic
                return;
            }
            
            // State 2: Harvesting at resource (not moving)
            if (unit.task === 'harvesting' && unit.isHarvesting && unit.harvestTarget) {
                // Node emptied (e.g. by another worker) while we stood on it: walk
                // on to the nearest DISCOVERED node of the same type (idle if none).
                if (!unit.harvestTarget.isFarm && unit.harvestTarget.amount !== undefined && unit.harvestTarget.amount <= 0) {
                    this.retargetDepletedWorker(unit, owner);
                    return;
                }
                unit.harvestTimer = (unit.harvestTimer || 0) + deltaTime;
                // Harvest bonuses (civ + techs) apply ONCE, to the AMOUNT per trip.
                // They used to scale the tick time AND the amount — Persia's "20%"
                // compounded to 1.44x (and stacked further with harvest techs).
                const harvestTime = 2000;

                if (unit.harvestTimer >= harvestTime) {
                    // Collect resource - store it on the worker, don't add to resources yet
                    const resourceType = unit.harvestTarget.type;
                    const base = 10 * (owner.workerHarvestBonus || 1);
                    // A farm bonus (the Maya's maize, b1060) is food the farm did not have
                    // to give: the farm depletes by the base, the worker carries more.
                    const amount = unit.harvestTarget.isFarm ? base * (1 + (owner.farmBonus || 0)) : base;
                    
                    // If harvesting from a farm, reduce farm's food amount
                    if (unit.harvestTarget.isFarm && unit.harvestTarget.farmRef) {
                        unit.harvestTarget.farmRef.foodAmount = Math.max(0, unit.harvestTarget.farmRef.foodAmount - base);
                    } else if (unit.harvestTarget.amount !== undefined) {
                        // Finite nodes: deplete by what was taken. When empty, drop the
                        // node (mesh removed; node kept in place so fog indices hold).
                        unit.harvestTarget.amount = Math.max(0, unit.harvestTarget.amount - amount);
                        if (unit.harvestTarget.amount <= 0 && this.terrain) {
                            unit.harvestTarget.emptiedBy = unit.owner;   // for retargetDepletedWorker's report
                            this.terrain.depleteResourceNode(unit.harvestTarget);
                            // The crew that emptied it KNOWS. A seat's belief about a node
                            // is otherwise refreshed only by having something standing near
                            // it at the moment a snapshot is built -- so a lone worker that
                            // drained the last of one and walked off to deliver left its own
                            // seat still believing the node full. The state then listed it,
                            // assign_workers accepted on that same belief, and the next crew
                            // was sent the whole way back to bare ground. Which is exactly
                            // the report this came from.
                            //
                            // Leaks nothing: this miner was standing on the node. Only its
                            // OWN owner is corrected, so a rival draining a remembered node
                            // out of sight stays fogged, which is what knownAmount is for.
                            if (owner && owner._knownResAmt && this.terrain.resources) {
                                // depleteResourceNode keeps the node in the array (fog
                                // indices are positional), so this index stays valid.
                                const ni = this.terrain.resources.indexOf(unit.harvestTarget);
                                if (ni >= 0) owner._knownResAmt[ni] = 0;
                            }
                        }
                    }

                    // Store resource on worker - will be added to owner's resources when delivered
                    unit.carryingResource = true;
                    unit.carryingResourceType = resourceType;
                    unit.harvestAmount = amount;
                    unit.isHarvesting = false;
                    unit.harvestTimer = 0;
                    
                    // Now move to the CLOSEST town center to drop off (outside building mesh)
                    let closestTC = null;
                    let closestDist = Infinity;
                    buildings.forEach(b => {
                        // Only deliver to FINISHED town centers — a site still under
                        // construction is not a valid drop-off point yet.
                        if (b.type === 'town_center' && !b.underConstruction) {
                            const dx = b.x - unit.x;
                            const dz = b.z - unit.z;
                            const d = Math.sqrt(dx*dx + dz*dz);
                            if (d < closestDist) {
                                closestDist = d;
                                closestTC = b;
                            }
                        }
                    });
                    if (closestTC) {
                        // Head straight for the Town Center; the worker drops as soon
                        // as it reaches the drop radius from whatever side it approaches.
                        unit.targetX = closestTC.x;
                        unit.targetZ = closestTC.z;
                        unit.isMoving = true;
                        unit.task = 'carrying';
                    } else {
                        // No finished Town Center to deliver to (destroyed, or the only
                        // one is still under construction): the goods have nowhere to
                        // go. Drop them and go IDLE — before this, the worker froze in a
                        // state no branch processed (task 'harvesting' but not
                        // isHarvesting, still carrying), which the owner's state
                        // reported as "returning" forever, hiding a usable worker.
                        unit.carryingResource = false;
                        unit.carryingResourceType = null;
                        unit.harvestAmount = 0;
                        unit.task = null;
                        unit.harvestTarget = null;
                    }
                }
                return;
            }
            
            // State 3: Carrying resource to town center (handled by isMoving above)
            // When isMoving completes and task is 'carrying', drop off and return
            if (unit.task === 'carrying' && unit.carryingResource && !unit.isMoving) {
                // Worker has arrived at drop point (isMoving=false means they reached target)
                // NOW add the harvested resource to owner's resources
                if (unit.carryingResourceType && unit.harvestAmount > 0) {
                    resources.addResource(unit.carryingResourceType, unit.harvestAmount);
                }
                
                // Clear carried resource
                unit.carryingResource = false;
                unit.carryingResourceType = null;
                unit.harvestAmount = 0;

                // The load is banked, so this is the third place a worker becomes free —
                // beside finishing a build and finishing a fight, and served by the same
                // slot. assign_workers "whenCarrying": "deliverLoad" parks the new job
                // here so the walk home is not thrown away: the model gets the worker it
                // asked for AND the resources it had already earned.
                if (this.applyQueuedAssign(unit)) return;

                // Return to resource to continue harvesting
                if (unit.harvestTarget) {
                    // For farms, check if farm still has food
                    const hasMoreResources = unit.harvestTarget.isFarm 
                        ? (unit.harvestTarget.farmRef && unit.harvestTarget.farmRef.foodAmount > 0)
                        : (unit.harvestTarget.amount > 0);
                    
                    if (hasMoreResources) {
                        unit.targetX = unit.harvestTarget.x + (this.rand(unit, 'node-spot') - 0.5) * 2;
                        unit.targetZ = unit.harvestTarget.z + (this.rand(unit, 'node-spot') - 0.5) * 2;
                        unit.isMoving = true;
                        unit.task = 'harvesting';
                    } else if (!unit.harvestTarget.isFarm) {
                        // Node ran dry while we were delivering: continue on the
                        // nearest discovered node of the same type (idle if none).
                        this.retargetDepletedWorker(unit, owner);
                    } else {
                        // Empty farm wrapper: idle (the farm branch below may still
                        // re-assign a dedicated farmhand).
                        unit.task = null;
                        unit.harvestTarget = null;
                    }
                }
                // Its farm was razed while it carried the load home: it is no dead farm's
                // farmer (b1268). The tie stayed, so it was idle for nobody who asked,
                // was reported to its model as farming, and was never given a farm again.
                if (unit.farmRef && !(unit.farmRef.health > 0)) {
                    if (unit.farmRef.assignedWorker === unit) unit.farmRef.assignedWorker = null;
                    unit.farmRef = null;
                }
                // If worker is assigned to a farm, return to it instead
                if (unit.farmRef && unit.farmRef.assignedWorker === unit && unit.farmRef.health > 0) {
                    unit.task = 'farm_work';
                    unit.isMoving = true;
                    unit.targetX = unit.farmRef.x + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                    unit.targetZ = unit.farmRef.z + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                }
                // Nothing resumed the job (harvestTarget was cleared mid-carry and there
                // is no farm): become idle. Without this the worker lingered with
                // task='carrying' and empty hands — a state no branch processes, which
                // the game state reported as "returning" forever.
                if (unit.task === 'carrying') {
                    unit.task = null;
                    unit.harvestTarget = null;
                }
                return;
            }
            
            // State 4: Building construction — walk to the site, then build it up.
            if (unit.task === 'building' && unit.buildTarget) {
                const site = unit.buildTarget;

                // Site finished (maybe by another worker), destroyed, or gone -> release
                if (!site || site.health <= 0 || !site.underConstruction) {
                    this.releaseBuilder(unit, site);
                    return;
                }

                const dx = site.x - unit.x;
                const dz = site.z - unit.z;
                const dist = Math.sqrt(dx * dx + dz * dz);
                const reach = 3.5;

                // Walk to the site (handled inline so it doesn't fight the move state)
                if (dist > reach) {
                    unit.isBuilding = false;
                    // A mover OWNS the flags its motion implies. applyBuilder sets
                    // isMoving=false when it hands out the job and nothing here ever
                    // set it back, so the renderer saw isHarvesting/isBuilding/isMoving
                    // all false, picked 'idle', and the builder slid to the site with
                    // frozen legs — it hovered. (Harvesting only escaped this because
                    // its assigner happens to set isMoving itself; the animation
                    // depended on which caller remembered.) Facing reads isMoving too.
                    unit.isMoving = true;
                    const moveSpeed = this.moveSpeedOf(unit, deltaTime) * deltaTime / 1000 * 3;
                    unit.x += (dx / dist) * moveSpeed;
                    unit.z += (dz / dist) * moveSpeed;
                    this.renderer.updateUnitPosition(unit);
                    return;
                }

                // At the site: contribute build progress (multiple workers stack)
                unit.isBuilding = true;
                unit.isMoving = false; // arrived — drop the walk flag the mover raised
                const rate = (unit.buildSpeed || 1.0) * (owner.workerBuildSpeedBonus || 1.0);
                const before = Math.min(1, (site.buildProgress || 0) / (site.buildTime || 10000));
                site.buildProgress = (site.buildProgress || 0) + deltaTime * rate;
                const pct = Math.min(1, site.buildProgress / (site.buildTime || 10000));
                // Health grows WITH the work, from 20% at the first stake to full at the
                // last (b1110). It used to be lifted to that curve each step, so whatever
                // damage a site took was put back by the builder's next swing: a site
                // with a worker on it could not be damaged at all, and a forward tower
                // could only be stopped by killing the builder.
                site.health = Math.min(site.maxHealth, site.health + site.maxHealth * 0.8 * (pct - before));

                if (site.buildProgress >= (site.buildTime || 10000)) {
                    this.completeConstruction(site);
                    this.releaseBuilder(unit, site);
                }
                return;
            }

            // State 4b: Repairing a damaged building — walk to it, then heal it over time.
            if (unit.task === 'repairing' && unit.repairTarget) {
                const b = unit.repairTarget;
                // Gone, destroyed, or already at full health -> done
                if (!b || b.health <= 0 || b.underConstruction || b.health >= b.maxHealth) {
                    unit.isBuilding = false;
                    unit.isMoving = false; // same reason as releaseBuilder: don't leak the walk flag into State 1
                    unit.task = null;
                    unit.repairTarget = null;
                    this.applyQueuedAssign(unit);   // ordered onward while it was mending (b1449)
                    return;
                }
                const dx = b.x - unit.x;
                const dz = b.z - unit.z;
                const dist = Math.sqrt(dx * dx + dz * dz);
                const reach = 3.5;
                if (dist > reach) {
                    unit.isBuilding = false;
                    unit.isMoving = true; // same as the build walk above — the mover owns the flag
                    const moveSpeed = this.moveSpeedOf(unit, deltaTime) * deltaTime / 1000 * 3;
                    unit.x += (dx / dist) * moveSpeed;
                    unit.z += (dz / dist) * moveSpeed;
                    this.renderer.updateUnitPosition(unit);
                    return;
                }
                // Repair barrier: a building hit within the last 10s cannot be
                // patched. The worker STAYS on the job (task/repairTarget kept)
                // and resumes automatically the moment the barrier lifts.
                if (this.repairBarrierMsLeft(b) > 0) {
                    unit.isBuilding = false;
                    unit.isMoving = false; // standing by at the wall, not walking on the spot
                    return;
                }
                // At the building: restore health (~50 HP/s, workers stack).
                unit.isBuilding = true;
                unit.isMoving = false; // arrived — drop the walk flag the mover raised
                b.health = Math.min(b.maxHealth, b.health + deltaTime / 1000 * 50);
                if (b.health >= b.maxHealth) {
                    b.health = b.maxHealth;
                    unit.isBuilding = false;
                    unit.task = null;
                    unit.repairTarget = null;
                    this.applyQueuedAssign(unit);
                }
                return;
            }

            // State 5: Farm worker — stays at farm, harvests food when available, carries to TC
            if (unit.task === 'farm_work' && unit.farmRef) {
                const farm = unit.farmRef;
                // Verify farm still exists and is valid
                if (!farm || farm.health <= 0) {
                    // Farm destroyed
                    if (farm && farm.assignedWorker === unit) {
                        farm.assignedWorker = null;
                    }
                    // Idle, and its seat decides what it does next (b1268). It used to be
                    // sent to the nearest node of any kind within 50, discovered by its
                    // seat or not: the rules chose for the seat and looked through the
                    // fog to do it.
                    unit.task = null;
                    unit.farmRef = null;
                    unit.harvestTarget = null;
                    return;
                }
                
                // Don't farm a field that is still being built — wait by the site.
                if (farm.underConstruction) {
                    unit.isMoving = false;
                    return;
                }

                // Re-assign worker to farm if temporarily unassigned (e.g., during carrying state)
                if (!farm.assignedWorker) {
                    farm.assignedWorker = unit;
                }

                // No finished Town Center = nowhere to put the food, so don't work
                // the field at all: release it and go IDLE. Farming on regardless
                // only filled the pack with produce that had to be thrown away.
                if (!buildings.some(b => b.type === 'town_center' && !b.underConstruction && b.health > 0)) {
                    if (farm.assignedWorker === unit) farm.assignedWorker = null;
                    unit.farmRef = null;
                    unit.task = null;
                    unit.isMoving = false;
                    unit.isHarvesting = false;
                    unit.harvestTimer = 0;
                    unit.carryingResource = false;
                    unit.carryingResourceType = null;
                    unit.harvestAmount = 0;
                    return;
                }

                // If farm has food to harvest and worker is not carrying
                if (farm.foodAmount >= 10 && !unit.carryingResource && !unit.isMoving) {
                    // Harvest from farm
                    unit.harvestTimer = (unit.harvestTimer || 0) + deltaTime;
                    // Same single application as node harvesting: bonus on AMOUNT only.
                    const harvestTime = 2000;

                    if (unit.harvestTimer >= harvestTime) {
                        const base = 10 * (owner.workerHarvestBonus || 1);
                        const amount = base * (1 + (owner.farmBonus || 0));   // maize (b1060), as above
                        farm.foodAmount = Math.max(0, farm.foodAmount - base);
                        
                        unit.carryingResource = true;
                        unit.carryingResourceType = 'food';
                        unit.harvestAmount = amount;
                        unit.harvestTimer = 0;
                        
                        // Move to nearest town center
                        let closestTC = null;
                        let closestDist = Infinity;
                        buildings.forEach(b => {
                            if (b.type === 'town_center' && !b.underConstruction) {
                                const dx = b.x - unit.x;
                                const dz = b.z - unit.z;
                                const d = Math.sqrt(dx*dx + dz*dz);
                                if (d < closestDist) {
                                    closestDist = d;
                                    closestTC = b;
                                }
                            }
                        });
                        if (closestTC) {
                            unit.targetX = closestTC.x;
                            unit.targetZ = closestTC.z;
                            unit.isMoving = true;
                            unit.task = 'carrying';
                        } else {
                            // Backstop: the last Town Center fell between the check
                            // above and this harvest tick. Drop the load and idle —
                            // holding it froze the farmhand in a state NO branch
                            // processes (task 'farm_work' while carrying), so it
                            // never delivered again even once a new centre went up.
                            unit.carryingResource = false;
                            unit.carryingResourceType = null;
                            unit.harvestAmount = 0;
                            if (farm.assignedWorker === unit) farm.assignedWorker = null;
                            unit.farmRef = null;
                            unit.task = null;
                            unit.isMoving = false;
                        }
                    }
                    return;
                }
                
                // If carrying food to TC, the carrying state handler will take over
                // When returning from TC drop-off, re-assign to farm
                if (unit.task === 'carrying' && unit.carryingResource && !unit.isMoving) {
                    resources.addResource(unit.carryingResourceType, unit.harvestAmount);
                    unit.carryingResource = false;
                    unit.carryingResourceType = null;
                    unit.harvestAmount = 0;
                    
                    // Return to farm
                    unit.task = 'farm_work';
                    unit.isMoving = true;
                    unit.targetX = farm.x + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                    unit.targetZ = farm.z + (this.rand(unit, 'farm-spot') - 0.5) * 3;
                    return;
                }
                
                // Worker is idle at farm (waiting for food to regenerate)
                // Stay near the farm
                if (!unit.isMoving) {
                    const dx = farm.x - unit.x;
                    const dz = farm.z - unit.z;
                    const dist = Math.sqrt(dx*dx + dz*dz);
                    if (dist > 3) {
                        unit.isMoving = true;
                        unit.targetX = farm.x + (this.rand(unit, 'farm-spot') - 0.5) * 2;
                        unit.targetZ = farm.z + (this.rand(unit, 'farm-spot') - 0.5) * 2;
                    }
                }
            }
            
            // State 6: Idle worker — first resume any abandoned construction site
            // (its builder died/was deleted), then auto-assign to unassigned farms.
            if (!unit.task && !unit.isMoving && !unit.farmRef) {
                const orphanSite = this.findOrphanedConstruction(owner, unit);
                // The nearest idle hand goes, which need not be this one (b1454).
                const hand = orphanSite && this.idleHandFor(owner, orphanSite);
                if (hand) this.assignWorkerToSite(hand, orphanSite);
                if (hand === unit) return;
                // Farms need a drop-off to be worth working. Without a finished Town
                // Center this auto-assign fought the farm branch's release — it
                // re-hired the very hand that had just walked off the field, so the
                // pair oscillated and the worker kept "attending" a farm whose
                // produce could never be delivered. Stay idle until a centre stands
                // (onTownCenterBuilt re-staffs the fields the moment one does).
                if (!buildings.some(b => b.type === 'town_center' && !b.underConstruction && b.health > 0)) return;
                // Check for unassigned, FINISHED farms (not still under construction)
                const unassignedFarms = owner.buildings.filter(b =>
                    b.type === 'farm' && !b.assignedWorker && !b.underConstruction
                );
                if (unassignedFarms.length > 0) {
                    // Find nearest unassigned farm
                    let nearestFarm = null;
                    let nearestDist = Infinity;
                    unassignedFarms.forEach(farm => {
                        const dx = farm.x - unit.x;
                        const dz = farm.z - unit.z;
                        const d = Math.sqrt(dx*dx + dz*dz);
                        if (d < nearestDist) {
                            nearestDist = d;
                            nearestFarm = farm;
                        }
                    });
                    
                    // As with a site nobody builds: only within SITE_VICINITY, and the nearest
                    // idle hand goes (b1501, asp67). There was no limit, and villagers walked
                    // across the map to a farm, one of them 608 units, and died on the way.
                    if (nearestFarm && this.idleHandFor(owner, nearestFarm) === unit) {
                        nearestFarm.assignedWorker = unit;
                        unit.task = 'farm_work';
                        unit.farmRef = nearestFarm;
                        unit.isMoving = true;
                        unit.targetX = nearestFarm.x + (this.rand(unit, 'farm-spot') - 0.5) * 2;
                        unit.targetZ = nearestFarm.z + (this.rand(unit, 'farm-spot') - 0.5) * 2;
                    }
                }
            }
        });
    }
    
    updateUnitMovement(deltaTime) {
        // Handle movement for non-worker units (military units moving to right-click target)
        this.getAllUnits().forEach(unit => {
            if (unit.type === 'worker') return; // Workers handled in updateWorkerTasks
            if (unit.isAttacking) return; // Attacking units handled in updateCombat
            
            if (unit.isMoving && unit.targetX !== undefined) {
                const dx = unit.targetX - unit.x;
                const dz = unit.targetZ - unit.z;
                const dist = Math.sqrt(dx*dx + dz*dz);
                
                if (dist > 0.5) {
                    // targetX/Z is already this unit's SLOT; the lane aim only decides
                    // the route to it. Without a formation the aim is the slot itself,
                    // which is the straight line this has always walked.
                    const aim = this.formationAim(unit, unit.targetX, unit.targetZ);
                    const adx = aim.x - unit.x, adz = aim.z - unit.z;
                    const adist = Math.sqrt(adx * adx + adz * adz) || 1;
                    const moveSpeed = Math.min(adist, this.moveSpeedOf(unit, deltaTime) * deltaTime / 1000 * 3);
                    unit.x += (adx / adist) * moveSpeed;
                    unit.z += (adz / adist) * moveSpeed;
                    this.renderer.updateUnitPosition(unit);
                } else {
                    // Arrived at target - stop moving
                    unit.isMoving = false;
                    unit.x = unit.targetX;
                    unit.z = unit.targetZ;
                    if(!unit._standingOrder){unit.formationAxis = null;unit.formationGroup = null;}
                    // ...and the pace with it. matchSpeed belongs to the march; a unit
                    // that kept it after arriving was held to the old body's slowest
                    // member for the rest of its life, with no group left that could
                    // ever release it again.
                    if(!unit._standingOrder)unit.marchSpeed = null;
                    if (unit._route) this.continueRoute(unit);   // a scouting route's next tile (b1084)
                    this.renderer.updateUnitPosition(unit);
                }
            }
        });
    }

    // A scouting route (explore with "then", b1084): on arriving at the point its explore
    // aimed at, the unit takes the next tile, aimed NOW at the darkest part of it for its
    // owner -- the same aim a fresh explore of that tile would get. Runs in the step, so a
    // replay walks the same route. Arriving anywhere else means a later order sent it
    // there, and the route is over. Returns true when the unit set off again.
    continueRoute(unit) {
        const r = unit._route;
        if (!r) return false;
        unit._route = null;
        if (!r.stops.length || unit.targetX !== r.aimX || unit.targetZ !== r.aimZ) return false;
        const owner = this.getOwner(unit), mgr = this.openAIAIManager;
        if (!owner || !mgr || !mgr.pointInTile) return false;
        const [next, ...rest] = r.stops;
        const p = mgr.pointInTile(this, next.row, next.col, this.unitVision(unit), owner);
        unit.targetX = p.x; unit.targetZ = p.z;
        unit.isMoving = true;
        if (unit.type === 'worker') unit.task = 'scouting';
        unit._route = { stops: rest, aimX: p.x, aimZ: p.z };
        return true;
    }
    
    updateProduction(deltaTime) {
        this.getAllBuildings().forEach(building => {
            if (building.underConstruction) return; // sites can't produce until finished
            if (building.isProducing && building.productionType) {
                building.productionProgress += deltaTime;
                
                // Get owner for train speed bonus
                const owner = this.getOwner(building);
                const trainSpeedBonus = (owner && owner.trainSpeedBonus) || 1;
                const duration = building.productionDuration / trainSpeedBonus;
                
                if (building.productionProgress >= duration) {
                    // Create the unit clearly OUTSIDE the building's footprint (bigger
                    // buildings push the unit further out) so it never spawns half-hidden
                    // inside the mesh.
                    const spawnAngle = this.rand(building, 'train-exit') * Math.PI * 2;
                    const footRadius = building.isWonder ? 5 * Game.WONDER_SCALE : building.type === 'town_center' ? 5 : 3.5;
                    const spawnDist = footRadius + 3 + this.rand(building, 'train-exit') * 1.5; // clear of the mesh + a little spread
                    const spawnX = building.x + WarMath.cos(spawnAngle) * spawnDist;
                    const spawnZ = building.z + WarMath.sin(spawnAngle) * spawnDist;
                    
                    // Determine the age/tier for the unit
                    const age = (owner && owner.age) || 'stone';
                    
                    const unit = createUnit(building.productionType, 
                        spawnX, spawnZ, building.owner, building.civilization, age);
                    if (unit) {
                        // Add to owner's unit list
                        if (building.owner === 'player') {
                            this.player.units.push(unit);
                            this.player.resources.updatePopulation(Game.populationOf(this.player.units));
                        } else {
                            const ai = this.aiManager.aiPlayers.find(a => a.buildings.includes(building));
                            if (ai) {
                                ai.units.push(unit);
                                ai.resources.updatePopulation(Game.populationOf(ai.units));
                            }
                        }
                        this.renderer.addUnit(unit);
                        this.sound?.completed('trained', building, owner, {name:unit.name});
                    }
                    // Reset production
                    building.isProducing = false;
                    building.productionType = null;
                    building.productionProgress = 0;
                }
            }
        });
    }
    
    // The worker actually WORKING this farm, or null — the ONE place "is this farm
    // manned" is decided. updateFarmRegeneration gates regen on it and the LLM game
    // state reports it, so the two can never drift apart and tell a model its farm
    // is fine while it quietly grows nothing. assignedWorker alone is not enough:
    // the hand may since have been pulled onto a resource by assign_workers,
    // drafted to fight, or killed — and a farm with a deserted post feeds no one.
    farmFarmer(farm) {
        if (!farm || farm.type !== 'farm' || farm.underConstruction || farm.health <= 0) return null;
        const w = farm.assignedWorker;
        if (!w || w.health <= 0) return null;
        if (w.task !== 'farm_work' && w.task !== 'carrying') return null;
        if (w.farmRef !== farm) return null;
        return w;
    }

    updateFarmRegeneration(deltaTime) {
        // Farms regenerate food over time, but only if a worker is assigned
        const farms = this.getAllBuildings().filter(b => b.type === 'farm' && !b.underConstruction);
        farms.forEach(farm => {
            if (!farm.regenTimer) farm.regenTimer = 0;

            // Post deserted (pulled away, drafted, or dead)? Drop the stale claim so
            // the farm reads as unmanned EVERYWHERE, and grow nothing.
            const worker = this.farmFarmer(farm);
            if (!worker) {
                farm.assignedWorker = null;
                return;
            }
            
            farm.regenTimer += deltaTime;
            
            // Age-based regeneration rates (per tick):
            // Stone: +10 food / 3s, Neolithic: +15 / 3s, Bronze: +20 / 3s, Iron: +25 / 3s
            const age = farm.owner === 'player' ? this.player.age : 
                        (this.aiManager.aiPlayers.find(a => a.buildings.includes(farm))?.age || 'stone');
            const ageBonus = { stone: 10, neolithic: 15, bronze: 20, iron: 25 };
            const regenAmount = ageBonus[age] || 10;
            
            // Accumulate ticks properly (don't lose partial time)
            while (farm.regenTimer >= 3000) {
                farm.regenTimer -= 3000;
                if (farm.foodAmount < farm.maxFoodAmount) {
                    farm.foodAmount = Math.min(farm.maxFoodAmount, farm.foodAmount + regenAmount);
                }
            }
        });
    }
    
    updateResearchProgress(deltaTime) {
        // Handle human player research
        if (this.player.currentResearch) {
            const research = this.player.currentResearch;
            research.progress += deltaTime;
            
            if (research.progress >= research.duration) {
                const civ = getCivilization(this.player.civilization);
                const tech = civ.techTree[research.techId];
                this.completeResearch(research.techId, tech, this.player);
                this.sound?.completed('research', null, this.player, {name:tech?.name||research.techId});
            }
        }
        
        // Handle AI player research
        this.aiManager.aiPlayers.forEach(ai => {
            if (!ai.currentResearch) return;
            
            const research = ai.currentResearch;
            research.progress += deltaTime;
            
            if (research.progress >= research.duration) {
                const civ = getCivilization(ai.civilization);
                const tech = civ?.techTree?.[research.techId];
                this.completeResearch(research.techId, tech, ai);
                this.sound?.completed('research', null, ai, {name:tech?.name||research.techId});
            }
        });
    }
    
    updateAgeUpgradeProgress(deltaTime) {
        // Handle human player age upgrade
        if (this.player.currentAgeUpgrade) {
            const upgrade = this.player.currentAgeUpgrade;
            upgrade.progress += deltaTime;
            
            if (upgrade.progress >= upgrade.duration) {
                this.completeAgeUpgrade(upgrade.targetAge, this.player);
                this.sound?.completed('research', null, this.player, {kind:'age',age:upgrade.targetAge});
            }
        }
        
        // Handle AI player age upgrades
        this.aiManager.aiPlayers.forEach(ai => {
            if (!ai.currentAgeUpgrade) return;
            
            const upgrade = ai.currentAgeUpgrade;
            upgrade.progress += deltaTime;
            
            if (upgrade.progress >= upgrade.duration) {
                this.completeAgeUpgrade(upgrade.targetAge, ai);
                this.sound?.completed('research', null, ai, {kind:'age',age:upgrade.targetAge});
            }
        });
    }
    
    updateProgressBar() {
        const progressBar = document.getElementById('productionProgressBar');
        const progressFill = document.getElementById('progressFill');
        const progressText = document.getElementById('progressText');
        
        if (!progressBar || !progressFill || !progressText) return;
        
        // Check for age upgrade progress first (highest priority)
        if (this.player.currentAgeUpgrade) {
            const upgrade = this.player.currentAgeUpgrade;
            const percentage = Math.min(100, Math.floor((upgrade.progress / upgrade.duration) * 100));
            progressBar.style.display = 'flex';
            progressFill.style.width = percentage + '%';
            progressFill.style.background = 'linear-gradient(90deg, #ffd700, #ff8c00)';
            progressText.textContent = t('hud.ageUpProgress', { pct: percentage });
            return;
        }
        
        // Check for research progress
        if (this.player.currentResearch) {
            const research = this.player.currentResearch;
            const percentage = Math.min(100, Math.floor((research.progress / research.duration) * 100));
            const civ = getCivilization(this.player.civilization);
            const tech = civ.techTree[research.techId];
            progressBar.style.display = 'flex';
            progressFill.style.width = percentage + '%';
            progressFill.style.background = 'linear-gradient(90deg, #4ecca3, #0f3460)';
            progressText.textContent = t('hud.researchProgress', { name: tech ? tg(tech.name) : '…', pct: percentage });
            return;
        }
        
        let maxProgress = 0;
        let isProducing = false;
        let unitName = '';
        
        // Find the building with the highest production progress
        this.player.buildings.forEach(building => {
            if (building.isProducing && building.productionType) {
                isProducing = true;
                const trainSpeedBonus = this.player.trainSpeedBonus || 1;
                const duration = building.productionDuration / trainSpeedBonus;
                const progress = building.productionProgress / duration;
                
                if (progress > maxProgress) {
                    maxProgress = progress;
                    unitName = building.productionType;
                }
            }
        });
        
        if (isProducing) {
            progressBar.style.display = 'flex';
            const percentage = Math.min(100, Math.floor(maxProgress * 100));
            progressFill.style.width = percentage + '%';
            progressFill.style.background = 'linear-gradient(90deg, #e94560, #c23152)';
            progressText.textContent = t('hud.productionProgress', { pct: percentage });
        } else {
            progressBar.style.display = 'none';
        }
    }
    
    // A-G / 1-7 in the gutters beside the minimap, so "explore C5" in the decision
    // log can be found on the map without counting squares.
    //
    // The labels are read back OUT of tileLabelAt at each tile's centre instead of
    // being regenerated from 65+i. Same result today, but tileLabelAt is what the
    // models are actually given — deriving from it means the gutter cannot come to
    // disagree with the grid, whatever happens to EXPLORE_TILES or the map size.
    buildMinimapGutters() {
        const cols = document.getElementById('mmCols');
        const rows = document.getElementById('mmRows');
        if (!cols || !rows || cols.childElementCount) return;   // built once
        const T = this.EXPLORE_TILES || 7;
        const size = (this.terrain && this.terrain.size) || 800;
        const centre = i => -(size / 2) + (i + 0.5) * (size / T);
        for (let i = 0; i < T; i++) {
            const c = document.createElement('span');
            c.textContent = (this.tileLabelAt(centre(i), 0).match(/^[A-Z]+/) || [''])[0];
            cols.appendChild(c);
            const r = document.createElement('span');
            r.textContent = this.tileLabelAt(0, centre(i)).replace(/^[A-Z]+/, '');
            rows.appendChild(r);
        }
    }

    // ---- Spectator viewing aid: ONE seat's map knowledge, as a fog grid -------
    //
    // Returns the same 0/1/2 grid the human fog uses (0 never found, 1 found once,
    // 2 in sight right now) at fogOfWar's resolution, but for a single AI seat.
    // Purely a way to LOOK at the match: nothing here is written back, no model's
    // state reads it, nothing recorded changes. The seats play on unaware.
    //
    // It takes TWO sources, because neither one alone is what a seat has found:
    //
    //   tier 2 — computeAIFogGrid, which sweeps vision around living units and
    //     FINISHED buildings. That is all it does: measured on a running match it
    //     writes 713 twos and, by construction, not one single 1. Drawn from it
    //     alone the map goes black the instant a scout walks on, which is the
    //     opposite of "what this model has found".
    //
    //   tier 1 — FogOfWarManager.seatExplored(seat), "ground this seat has ever
    //     seen", accumulated by the very same 500ms sweep that builds the union
    //     fog drawn beside it, at the very same resolution.
    //
    // That last part is the whole point. This first read tier 1 off _explored, the
    // coarse bitmap markExploration keeps for every seat — which is the honest
    // discovery record and is what map.exploration is summed out of, but is 42
    // cells a side against this fog's 400, about nineteen world units each. Drawn
    // at map scale a scout's thin trail came out as a column of squares next to a
    // union view of the identical ground that was smooth. Same sweep, same grid,
    // same shapes: the solo view now differs from the union only in whose sweep it
    // counted, which is the one thing it is supposed to be saying.
    seatDiscoveryGrid(seat) {
        const fow = this.fogOfWar;
        const om = this.openAIAIManager;
        if (!fow || !om || !this.aiManager) return null;
        const ai = (this.aiManager.aiPlayers || []).find(a => a.seat === seat);
        if (!ai) return null;

        // No cache, and no reuse of a per-turn copy. Measured at the real 800 map
        // size: 0.04ms opening game, 0.23ms at 60 units and 6 towers, 0.59ms with
        // 200 units — against the 1.05ms updateMinimap already spends on the redraw
        // that consumes it, twice a second. Caching this would buy a fifth of a
        // millisecond and pay for it in staleness.
        const N = fow.numTiles;
        const grid = om.computeAIFogGrid(ai, this, N);

        const seen = fow.seatExplored(seat);
        if (seen && seen.length === grid.length) {
            // Never over-write a 2: in sight now outranks seen once.
            for (let i = 0; i < grid.length; i++) if (grid[i] === 0 && seen[i]) grid[i] = 1;
        }
        return grid;
    }

    updateMinimap() {
        this.buildMinimapGutters();
        const canvas = document.getElementById('minimapCanvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 300;
        canvas.height = 300;

        const terrainData = this.terrain.getMinimapData();
        const scale = 300 / terrainData.size;

        // WHOSE fog. Null (the default) is every seat's put together -- which is
        // already what the spectator's own fogGrid accumulates, since updateFog
        // reveals around every player in spectator mode. A seat number is one of the
        // knobs beside the minimap held down: draw that seat's discovery alone.
        const soloGrid = (this.minimapFogSeat != null) ? this.seatDiscoveryGrid(this.minimapFogSeat) : null;

        // "Has the viewer found this?" for every dot drawn below -- the same >= 1
        // test isPositionVisible makes, asked of whichever grid is in force. Kept as
        // one closure so a solo view can never hide the ground and then draw a rival
        // standing on it.
        const known = (() => {
            if (!this.fogOfWar) return () => true;
            if (!soloGrid) return (x, z) => this.fogOfWar.isPositionVisible(x, z);
            const N = this.fogOfWar.numTiles, cell = this.fogOfWar.gridSize;
            const half = terrainData.size / 2;
            return (x, z) => {
                const gx = Math.floor((x + half) / cell), gz = Math.floor((z + half) / cell);
                if (gx < 0 || gx >= N || gz < 0 || gz >= N) return false;
                return soloGrid[gz * N + gx] >= 1;
            };
        })();

        // WHOSE fog you are looking at, said on the map itself rather than only by
        // which knob is pressed: the panel wears a frame in that seat's badge colour.
        //
        // The band itself used to be tinted the same colour as well. It read as a
        // rendering fault rather than a legend -- a green map going faintly purple
        // looks like something has gone wrong with the map, not like an answer to
        // "whose is this". The frame says the same thing at the edge, where nothing
        // has to be discoloured to carry it.
        let soloFrame = null;
        if (soloGrid && typeof getTeamBadge === 'function') {
            const badge = getTeamBadge(this.minimapFogSeat);
            if (badge && badge.fill) soloFrame = badge.fill;
        }

        // Themed ground color (summer/winter/desert), tuned so every node color
        // keeps contrast: wood #228B22, stone #808080, gold #FFD700, food #8B4513.
        const MINIMAP_GROUND = { easy: '#4a8c3f', medium: '#5c7480', hard: '#8f7448' };
        const ground = MINIMAP_GROUND[this.terrain.difficulty] || MINIMAP_GROUND.easy;
        ctx.fillStyle = ground;
        ctx.fillRect(0, 0, 300, 300);

        // Draw fog of war overlay FIRST (so resources appear on top)
        if (this.fogOfWar) {
            const fogGrid = soloGrid || this.fogOfWar.fogGrid;
            const numTiles = this.fogOfWar.numTiles;
            const minimapSize = 300;
            const tilesPerPixel = numTiles / minimapSize;
            
            // The ground is one colour, so the picture is written whole instead of being
            // read back from the canvas first, which Chrome warns about.
            const imageData = ctx.createImageData(minimapSize, minimapSize);
            const data = imageData.data;
            const lit = [1, 3, 5].map(i => parseInt(ground.slice(i, i + 2), 16));
            const dim = lit.map(v => Math.floor(v * 0.7));
            
            for (let py = 0; py < minimapSize; py++) {
                for (let px = 0; px < minimapSize; px++) {
                    // Sample the center fog tile for this minimap pixel
                    const gx = Math.min(Math.floor(px * tilesPerPixel + tilesPerPixel / 2), numTiles - 1);
                    const gz = Math.min(Math.floor(py * tilesPerPixel + tilesPerPixel / 2), numTiles - 1);
                    const idx = gz * numTiles + gx;
                    const fogValue = fogGrid[idx];
                    
                    const pixelIdx = (py * minimapSize + px) * 4;
                    
                    data[pixelIdx + 3] = 255;
                    if (fogValue === 0) continue;   // unexplored: black, as on the playing field
                    // Explored but out of sight is the ground dimmed; in sight, the ground itself.
                    const c = fogValue === 1 ? dim : lit;
                    data[pixelIdx] = c[0];
                    data[pixelIdx + 1] = c[1];
                    data[pixelIdx + 2] = c[2];
                }
            }
            
            ctx.putImageData(imageData, 0, 0);
        }

        // The 7x7 explore grid. Drawn over the ground but UNDER the entities, so a
        // unit dot is never crossed by a line — the grid is a reference, not a reading.
        // Interior lines only; the panel border already closes the outside.
        const gridT = this.EXPLORE_TILES || 7;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.17)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 1; i < gridT; i++) {
            // +0.5 so a 1px line lands on a pixel instead of straddling two and
            // smearing into a soft 2px band.
            const at = Math.round((i * 300) / gridT) + 0.5;
            ctx.moveTo(at, 0); ctx.lineTo(at, 300);
            ctx.moveTo(0, at); ctx.lineTo(300, at);
        }
        ctx.stroke();
        ctx.restore();

        // Draw resources (only in explored/visible areas) - drawn AFTER fog so they stay visible
        terrainData.resources.forEach(resource => {
            if (resource.amount !== undefined && resource.amount <= 0) return; // depleted
            const x = (resource.x + terrainData.size / 2) * scale;
            const z = (resource.z + terrainData.size / 2) * scale;

            // Only draw resources within minimap bounds
            if (x < 0 || x > 300 || z < 0 || z > 300) return;
            
            // Check fog of war - only show resources in explored areas
            if (!known(resource.x, resource.z)) return;
            
            switch(resource.type) {
                case 'wood': ctx.fillStyle = '#228B22'; break;
                case 'stone': ctx.fillStyle = '#808080'; break;
                case 'gold': ctx.fillStyle = '#FFD700'; break;
                case 'food': ctx.fillStyle = '#8B4513'; break;
            }
            ctx.fillRect(x - 1, z - 1, 2, 2);
        });

        // Draw player buildings (only in explored/visible areas)
        // In spectator mode, skip player (no human player exists)
        // The minimap speaks the WORLD's color language: every owner draws in
        // its civilization color. Player dots used to be a hardcoded blue —
        // Greece's blue — no matter which civ the human actually played.
        if (!this.spectatorMode) {
            const myCiv = getCivilization(this.player.civilization);
            const myColor = '#' + ((myCiv && myCiv.color) || 0x4ecca3).toString(16).padStart(6, '0');
            this.player.buildings.forEach(building => {
                const x = (building.x + terrainData.size / 2) * scale;
                const z = (building.z + terrainData.size / 2) * scale;
                ctx.fillStyle = myColor;
                ctx.fillRect(x - 3, z - 3, 6, 6);
            });

            // Draw player units (only in visible areas)
            this.player.units.forEach(unit => {
                const x = (unit.x + terrainData.size / 2) * scale;
                const z = (unit.z + terrainData.size / 2) * scale;
                ctx.fillStyle = myColor;
                ctx.fillRect(x - 2, z - 2, 4, 4);
            });
        }

        // Draw AI players (only in visible areas) — in the colour the world view tints
        // them: their civ's, or their seat's when two seats share a civ (js/identity.js).
        this.aiManager.aiPlayers.forEach(ai => {
            const civ = getCivilization(ai.civilization);
            const colorHex = typeof WarIdentity !== 'undefined' ? WarIdentity.hex(ai.id, ai.civilization, ai.seat)
                : '#' + (civ?.color || 0xff0000).toString(16).padStart(6, '0');
            const unitColor = colorHex;
            const buildingColor = colorHex;

            ai.buildings.forEach(building => {
                if (!known(building.x, building.z)) return;
                const x = (building.x + terrainData.size / 2) * scale;
                const z = (building.z + terrainData.size / 2) * scale;
                ctx.fillStyle = buildingColor;
                ctx.fillRect(x - 3, z - 3, 6, 6);
            });

            ai.units.forEach(unit => {
                if (!known(unit.x, unit.z)) return;
                const x = (unit.x + terrainData.size / 2) * scale;
                const z = (unit.z + terrainData.size / 2) * scale;
                ctx.fillStyle = unitColor;
                ctx.fillRect(x - 2, z - 2, 4, 4);
            });
        });

        // Combat pings on top: pulsing red rings where damage landed recently,
        // so a spectator glancing at the minimap never misses a fight.
        if (this._combatPings && this._combatPings.length) {
            const now = Date.now();
            this._combatPings = this._combatPings.filter(p => p.until > now);
            const pulse = 2.5 + WarMath.sin(now / 120) * 1.5;
            ctx.strokeStyle = 'rgba(255, 70, 40, 0.9)';
            ctx.lineWidth = 1.5;
            this._combatPings.forEach(p => {
                // A solo view that blacks out the ground must not ring a fight on
                // it: this seat has not found that place, so it has not seen this.
                if (!known(p.x, p.z)) return;
                const x = (p.x + terrainData.size / 2) * scale;
                const z = (p.z + terrainData.size / 2) * scale;
                ctx.beginPath();
                ctx.arc(x, z, pulse, 0, Math.PI * 2);
                ctx.stroke();
            });
        }

        // Last, over everything: the soloed seat's colour around the edge.
        if (soloFrame) {
            ctx.save();
            ctx.strokeStyle = soloFrame;
            ctx.lineWidth = 3;
            ctx.strokeRect(1.5, 1.5, 297, 297);
            ctx.restore();
        }
    }

    checkWinConditions(deltaTime = 16) {
        this.sound?.matchEvents();
        // Arena/spectator mode has no human player: decide between the AIs.
        if (this.spectatorMode) {
            this.checkArenaEnd(deltaTime);
            return;
        }

        // Check if player built and holds a wonder
        const playerWonders = this._showcaseCivilization ? [] : this.player.buildings.filter(b =>
            (b.isWonder || b.type === 'pyramid' || b.type === 'akropolis' ||
             b.type === 'firetemple' || b.type === 'shrine') && !b.underConstruction
        );

        if (playerWonders.length > 0) {
            const required = this.wonderHoldMs(), pace = this.wonderPace || 1;
            this.wonderTimer += deltaTime;
            // Spectacular one-time announcement the moment the Wonder is finished.
            if (!this._wonderAnnounced) {
                this._wonderAnnounced = true;
                this.ui.announceWonder(playerWonders[0]);
            }
            // Live victory countdown overlay.
            this.ui.showWonderTimer(Math.max(0, required - this.wonderTimer) / pace, required / pace);
            if (this.wonderTimer >= required) {
                this.ui.hideWonderTimer();
                this.ui.showVictory();
                this.gameStarted = false;
                return;
            }
        } else {
            this.wonderTimer = 0;
            if (this._wonderAnnounced) { this._wonderAnnounced = false; this.ui.hideWonderTimer(); }
        }

        // An opponent's Wonder wins the campaign for it, as it wins the arena (b1270): the
        // same hold, counted on the same field. The count only ever ran in spectator
        // mode, so an opponent that built and held one got nothing, and the
        // secondsUntilYouWin its model read never moved.
        const hold = this.wonderHoldMs();
        for (const ai of this.aiManager.aiPlayers) {
            const stands = !this.isPlayerEliminated(ai) && ai.buildings.some(b => b.isWonder && !b.underConstruction);
            ai._wonderHold = stands ? (ai._wonderHold || 0) + deltaTime : 0;
            if (ai._wonderHold >= hold) {
                this.ui.hideWonderTimer();
                this.ui.showDefeat();
                this.gameStarted = false;
                return;
            }
        }

        // Check if all AI players are defeated — SAME elimination rule as the arena
        // (isPlayerEliminated: no unit that can fight and no way left to get one).
        // Previously campaign required razing every last
        // unit/building, so games dragged on hunting one fleeing worker while the
        // identical board state would already have ended an arena match.
        const activeAI = this.aiManager.aiPlayers.filter(ai => !this.isPlayerEliminated(ai));

        if (activeAI.length === 0 && this.aiManager.aiPlayers.length > 0) {
            this.ui.showVictory();
            this.gameStarted = false;
            return;
        }

        // Check if player is defeated (skip in spectator mode) — same rule.
        if (!this.spectatorMode && this.isPlayerEliminated(this.player)) {
            this.ui.showDefeat();
            this.gameStarted = false;
            return;
        }
    }

    // Who is out (asp67, 31 Dec 2026, b1583): "As long as a seat can legally obtain a
    // fighting unit it is still in, as soon as the route to a fighting unit is blocked and
    // no more fighting units are on the map, the seat is out."
    //
    // One rule for everything that asks: arena win detection, the campaign, retiring a
    // defeated model's pipeline, the scoreboards. It used to be a list of cases (1 Oct,
    // b1054, b1269), and each case asked for one price instead of the whole way: a worker
    // with the price of a house kept a seat in that could never pay for a barracks after
    // it, and so did the price of a barracks its seat had never researched. In 12 of 554
    // recorded matches a seat was held in like that, for up to 22 minutes; none of them
    // ever had a fighting unit again.
    isPlayerEliminated(ai) {
        if (!ai || ai._eliminated) return true;
        return !this.hasFighter(ai) && !this.wayToFighter(ai);
    }

    // A unit that can fight, on the field or paid for and in training. Not a worker, not a
    // priest, not a trebuchet, which answers towers and nothing else.
    hasFighter(ai) {
        if ((ai.units || []).some(u => u && u.health > 0 && u.type !== 'worker'
            && u.unitType !== 'support' && u.unitType !== 'siege')) return true;
        return (ai.buildings || []).some(b => b && b.health > 0 && !b.underConstruction && b.isProducing
            && Game.isFighterId(ai.civilization, b.productionType));
    }
    static isFighterId(civilization, id) {
        const def = id ? getUnitDefFor(civilization, id) : null;
        return !!def && def.type !== 'worker' && def.type !== 'support' && def.type !== 'siege';
    }

    // The fighting units a building trains for this owner at its age (civ uniques in,
    // excluded units out).
    militaryOptions(ai, type) {
        return (getTrainOptionsForBuilding(type, ai.age || 'stone', ai.civilization) || [])
            .filter(id => Game.isFighterId(ai.civilization, id));
    }

    // What a civilization's way to a fighting unit can lead through: the buildings that
    // train one, the research that opens those buildings and units, the buildings that
    // research is done in, and what feeds them all -- a Town Center, a house, a farm.
    static fighterRoad(civilization) {
        const known = Game._fighterRoads || (Game._fighterRoads = {});
        if (known[civilization]) return known[civilization];
        const civ = getCivilization(civilization), tree = (civ && civ.techTree) || {};
        const fighters = type => (getTrainOptionsForBuilding(type, 'iron', civilization) || [])
            .filter(id => Game.isFighterId(civilization, id));
        const buildings = new Set(), techs = new Set();
        const needTech = id => {
            if (!id || !tree[id] || techs.has(id)) return;
            techs.add(id);
            (tree[id].requires || []).forEach(needTech);
            needBuilding(tree[id].researchAt || 'town_center');
        };
        const needBuilding = type => {
            const def = getBuildingDef(type);
            if (!def || buildings.has(type) || (def.requiresTech && !tree[def.requiresTech])) return;
            buildings.add(type);
            needTech(def.requiresTech);
        };
        ['town_center', 'house', 'farm'].forEach(needBuilding);
        const trainers = Object.keys(BUILDING_TRAIN_TIERS).filter(type => fighters(type).length);
        trainers.forEach(needBuilding);
        for (const type of trainers) for (const id of fighters(type)) needTech(getUnitDefFor(civilization, id).requiresTech);
        return known[civilization] = { tree, trainers: trainers.filter(type => buildings.has(type)),
            buildings: Array.from(buildings), techs: Array.from(techs) };
    }

    // Can this seat still get a fighting unit by anything the rules let it do? A search
    // through its legal steps -- research, the next age, a building, a worker, demolishing
    // -- with what it has, every step paid from what the steps before it left.
    //   - With a Town Center and a worker it can gather: whatever still lies on the map (or
    //     grows on a farm) is no limit. Without both, its stockpile is all there will be.
    //   - A site counts as its building while the seat has a worker to finish it.
    //   - A research or an age under way is paid for and comes, whatever falls meanwhile;
    //     the next age needs no building at all.
    //   - Room is one population slot, a house or a Town Center: a full one can be emptied.
    //   - Demolishing returns part of a price (b1440), all of an unbegun site's. Only a
    //     model's seat has that order, and never for its last Town Center.
    // Returns those steps, the last one the training, or null.
    wayToFighter(ai) {
        if (!ai || !ai.resources) return null;
        const KINDS = ['food', 'wood', 'stone', 'gold'], AGES = ['stone', 'neolithic', 'bronze', 'iron'];
        // Is any of it left on the map? A bare board has no nodes to run out of.
        const nodes = this.terrain && this.terrain.resources, onMap = [];
        const gatherable = i => onMap[i] !== undefined ? onMap[i]
            : (onMap[i] = !nodes || !nodes.length || nodes.some(n => n.type === KINDS[i] && !(n.amount <= 0)));
        // Nearly every seat, nearly always, and asked at every step of a match: a Town
        // Center, a worker, and food and wood to gather. Barracks, militia and their
        // research cost nothing else, for every civilization
        // (tests/elimination-routes.test.cjs), so there is nothing to search.
        if ((ai.buildings || []).some(b => b && b.type === 'town_center' && b.health > 0 && !b.underConstruction)
            && (ai.units || []).some(u => u && u.type === 'worker' && u.health > 0) && gatherable(0) && gatherable(1)) return ['gather'];

        const list = cost => KINDS.map(k => (cost && cost[k]) || 0);
        const road = Game.fighterRoad(ai.civilization), ownTechs = ai.researchedTechs || {};
        const standing = (ai.buildings || []).filter(b => b && b.health > 0);
        const workers = (ai.units || []).filter(u => u && u.health > 0 && u.type === 'worker');
        const demolishes = !!(this.aiManager && this.aiManager.openAIControlled && this.aiManager.openAIControlled.has(ai.id));

        const bank = list(ai.resources), kept = {};
        const pay = (from, amounts, sign) => from.map((v, i) => v + sign * amounts[i]);
        let spare = [0, 0, 0, 0];
        // One building of each kind that matters stays, a finished one before a site and
        // then the one worth least; the others are worth what demolishing them returns.
        for (const b of standing) {
            const it = { done: !b.underConstruction, back: demolishes ? list(Game.demolitionValue(ai, b)) : [0, 0, 0, 0] };
            if (!road.buildings.includes(b.type)) { spare = pay(spare, it.back, 1); continue; }
            const had = kept[b.type], sum = x => x.back.reduce((n, v) => n + v, 0);
            const better = !had || (it.done !== had.done ? it.done : sum(it) < sum(had));
            if (had) spare = pay(spare, better ? had.back : it.back, 1);
            if (better) kept[b.type] = it;
        }
        // Goods on the way to a Town Center that stands.
        if (kept.town_center && kept.town_center.done) for (const u of workers) {
            const i = u.carryingResource && u.harvestAmount > 0 ? KINDS.indexOf(u.carryingResourceType) : -1;
            if (i >= 0) spare[i] += u.harvestAmount;
        }

        const first = { steps: [], bank: pay(bank, spare, 1),
            age: AGES.indexOf((ai.currentAgeUpgrade && ai.currentAgeUpgrade.targetAge) || ai.age || 'stone'),
            techs: new Set(road.techs.filter(id => ownTechs[id] || (ai.currentResearch && ai.currentResearch.techId === id))),
            stands: new Set(Object.keys(kept)),
            worker: workers.length > 0 || standing.some(b => !b.underConstruction && b.isProducing && b.productionType === 'worker') };
        const open = [first], seen = new Set();
        while (open.length) {
            const s = open.pop(), key = s.steps.slice().sort().join();
            if (seen.has(key)) continue;   // the same steps in another order: the same place
            seen.add(key);
            const has = type => s.stands.has(type) && (s.worker || !kept[type] || kept[type].done);
            if (s.worker && has('town_center')) s.bank = s.bank.map((v, i) => gatherable(i) || (i === 0 && has('farm')) ? Infinity : v);
            const can = cost => cost.every((v, i) => s.bank[i] >= v);

            if (has('house') || has('town_center')) for (const type of road.trainers) {
                if (!has(type)) continue;
                for (const id of this.militaryOptions({ civilization: ai.civilization, age: AGES[s.age] }, type)) {
                    const def = getUnitDefFor(ai.civilization, id);
                    if ((!def.requiresTech || s.techs.has(def.requiresTech)) && can(list(def.cost))) return s.steps.concat('train ' + id);
                }
            }

            const next = [];
            const step = (id, cost, change) => { if (can(cost)) next.push({ id, cost, change }); };
            for (const id of road.techs) {
                const tech = road.tree[id];
                if (s.techs.has(id) || !has(tech.researchAt || 'town_center') || AGES.indexOf(tech.requiredAge || 'stone') > s.age
                    || (tech.requires || []).some(r => !(s.techs.has(r) || ownTechs[r]))) continue;
                step('research ' + id, list(tech.cost).map(v => Math.floor(v * (ai.techCostMultiplier || 1))), n => n.techs.add(id));
            }
            if (s.age < AGES.length - 1) step('age ' + s.age, list(AGE_COSTS[AGES[s.age + 1]]), n => { n.age++; });
            if (s.worker) for (const type of road.buildings) {
                const def = getBuildingDef(type);
                if (s.stands.has(type) || s.steps.includes('demolish ' + type) || (def.requiresTech && !s.techs.has(def.requiresTech))
                    || AGES.indexOf(effectiveBuildingAge(ai.civilization, def)) > s.age) continue;
                step('build ' + type, list(buildingCost(def, AGES[s.age])), n => n.stands.add(type));
            } else if (has('town_center')) step('worker', list(getUnitDefFor(ai.civilization, 'worker').cost), n => { n.worker = true; });
            // A step that costs nothing it could run short of closes no other way: take it.
            const free = next.find(n => n.cost.every((v, i) => !v || s.bank[i] === Infinity));
            if (!free && demolishes) for (const type of Object.keys(kept))
                if (type !== 'town_center' && s.stands.has(type) && kept[type].back.some(v => v > 0))
                    step('demolish ' + type, kept[type].back.map(v => -v), n => n.stands.delete(type));
            for (const n of free ? [free] : next) {
                const to = { steps: s.steps.concat(n.id), bank: pay(s.bank, n.cost, -1), age: s.age,
                    techs: new Set(s.techs), stands: new Set(s.stands), worker: s.worker };
                n.change(to);
                open.push(to);
            }
        }
        return null;
    }

    // Decide the arena: a held wonder, last player standing, or wipeout.
    checkArenaEnd(deltaTime) {
        const players = this.aiManager.aiPlayers;
        if (!players || players.length === 0) return;

        // Defeat is terminal for the seat. Finishing old work must not resurrect
        // a player whose controller has already been retired.
        players.forEach(ai => {
            if (this.isPlayerEliminated(ai)) ai._eliminated = true;
            if (ai._eliminated && !ai._cleared) this.clearEliminatedSeat(ai);
        });

        const required = this.wonderHoldMs();
        let wonderHolder = null;
        players.forEach(ai => {
            if (ai._eliminated) { ai._wonderHold = 0; return; }
            // isWonder, set on every Wonder by createBuilding: the list of the four Wonder
            // types beside it was redundant, and blind to any new civilization's (b1056).
            const hasWonder = ai.buildings.some(b => b.isWonder && !b.underConstruction);
            if (hasWonder) {
                ai._wonderHold = (ai._wonderHold || 0) + deltaTime;
                if (ai._wonderHold >= required) wonderHolder = ai;
            } else {
                ai._wonderHold = 0;
            }
        });
        if (wonderHolder) { this.endArena(wonderHolder, 'wonder'); return; }

        const alive = players.filter(ai => !this.isPlayerEliminated(ai));
        if (alive.length === 1 && players.length > 1) { this.endArena(alive[0], 'last_standing'); return; }
        if (alive.length === 0) { this.endArena(null, 'mutual_destruction'); return; }
    }

    // A defeated seat leaves the board (asp67, b1053), as in Age of Empires: everything it
    // still has is removed, with the usual death and collapse. Elimination used to set a
    // flag and nothing else, so a seat out at 85 minutes still stood on the map at 193 --
    // ten buildings and three units, listed in the other seats' states, attacked, and its
    // workers, on a "hold" order it gave while it lived, attacking rival workers.
    // Quiet: no battle losses, no lost-building notes, no Town Center handling -- nothing
    // here was destroyed by anyone. Once, at the step the seat is found eliminated.
    clearEliminatedSeat(ai) {
        if (!ai || ai._cleared) return;
        ai._cleared = true;
        for (const u of ai.units.slice()) {
            if (u.farmRef && u.farmRef.assignedWorker === u) u.farmRef.assignedWorker = null;
            u.health = 0; u.isAttacking = false; u.attackTarget = null; u.isMoving = false;
            if (this.renderer && this.renderer.killUnit) this.renderer.killUnit(u);
        }
        ai.units.length = 0;
        if (ai.resources && ai.resources.updatePopulation) ai.resources.updatePopulation(0);
        for (const b of ai.buildings.slice()) {
            b.health = 0;
            if (this.renderer && this.renderer.killBuilding) this.renderer.killBuilding(b);
        }
        ai.buildings.length = 0;
        ai.currentAgeUpgrade = null;
    }

    seriesNextOpts() {
        const s = this.arenaSeries;
        if (!s || s.stopped || !(s.round < s.total)) return null;
        return { seriesContinues: true, series: { round: s.round, nextRound: s.round + 1, total: s.total } };
    }

    finishSeriesMcpSeats() {
        const s = this.arenaSeries;
        if (!s || !Array.isArray(s.baseSetup) || typeof WarMcpLink !== 'function') return;
        for (const slot of s.baseSetup) {
            const c = slot && slot.type === 'llm' ? slot.connection : null;
            if (!c || c.provider !== 'mcp' || !c.mcpToken) continue;
            try {
                WarMcpLink.shared(String(c.endpoint || 'http://127.0.0.1:8765'))
                    .over(c.mcpToken, { seriesEndedEarly: true }, { seriesContinues: false });
            } catch (e) { /* hub gone */ }
        }
    }

    // Stop the match and hand off to the benchmark summary screen.
    endArena(winnerAi, reason) {
        if (!this.gameStarted) return; // guard against double-trigger
        this.sound?.notify(winnerAi?'victory':'defeat',true,{civilization:winnerAi?.civilization});
        this.gameStarted = false;
        // When play stopped: a seat's silence ends here, not when the results are drawn
        // after the closing questions (ui.seatMetrics).
        this.arenaEndedAt = Date.now();
        // Ask whoever is still standing for a closing statement BEFORE stop(), which
        // aborts every controller's in-flight request. The question carries its own
        // abort handle so it survives that, but firing first keeps the order honest:
        // the last thing asked of a model is asked while the match is still its match.
        // Fire-and-forget — the summary must not wait on an endpoint, and the recorder
        // files a late reply in the right place regardless.
        // Declared up here rather than beside finish(), where it used to live, because
        // the progress callback below reads it and collectFinalWords fires that callback
        // synchronously for the opening (0, n). From further down `ended` would still be
        // in its temporal dead zone at that moment, the read would throw into a catch
        // that swallows it, and the wait card would never appear at all.
        let ended = false;
        let pending = null;
        const seriesOpts = this.seriesNextOpts();
        if (this.openAIAIManager && this.openAIAIManager.collectFinalWords) {
            try {
                pending = this.openAIAIManager.collectFinalWords(reason, winnerAi,
                    (done, total) => {
                        // Skipping aborts the questions, and every abort settles a tick
                        // LATER, counting itself done on the way out. Those late ticks
                        // used to rebuild the wait card on top of the summary the skip
                        // had just put up -- rebuilt holding a button wired to
                        // _skipFinalWords, which finish() had set to null a moment
                        // before. A full-screen overlay at z-index 9000 whose only
                        // control did nothing: the match was over, the results were
                        // right there behind it, and the screen could not be dismissed.
                        if (ended) return;
                        if (this.ui.finalWordsProgress) this.ui.finalWordsProgress(done, total);
                    }, seriesOpts);
            } catch (e) { console.warn('[arena] final words failed', e); }
        }
        // Halt the LLM pipeline so finished-match requests stop spending quota and
        // can't spawn late units into the scene behind the summary. The closing
        // questions carry their own abort handle and survive this.
        if (this.openAIAIManager) this.openAIAIManager.stop(seriesOpts);

        // Guarded: the wait can now end two ways -- the answers arriving, or somebody
        // giving up on them -- and both must not run the ending twice. (`ended` is
        // declared above, where the progress callback can see it.)
        const finish = () => {
            if (ended) return;
            ended = true;
            this._skipFinalWords = null;
            if (this.ui.hideFinalWordsWait) this.ui.hideFinalWordsWait();
            if (this.ui.teardownSpectatorUI) this.ui.teardownSpectatorUI();
            this.ui.showArenaSummary(winnerAi, reason);
        };
        // The way out. A match ended on purpose is worth the wait; a match ended BECAUSE
        // an endpoint is broken is not, and there the wait is spent on the very thing
        // that failed. Aborts the questions rather than only hiding the note, so nothing
        // keeps running behind the summary.
        this._skipFinalWords = () => {
            try {
                if (this.openAIAIManager && this.openAIAIManager.cancelFinalWords) {
                    this.openAIAIManager.cancelFinalWords();
                }
            } catch (e) { console.warn('[arena] could not cancel final words', e); }
            finish();
        };
        // This used to be fire-and-forget, with the summary up before a single answer
        // was back. Every closing statement takes an endpoint round trip, and a wonder
        // ending asks EVERY seat at once -- so a match that ended that way recorded one
        // reply out of three, the winner's among the missing, and whoever downloaded the
        // transcript promptly got a hole where the best part of the record should be.
        //
        // So: wait. The board stays up behind a note saying what is being waited for,
        // because a screen that looks finished and does not move reads as a hang. Bounded
        // by askFinalWord's own 60s timeout, so a dead endpoint cannot stall the summary.
        if (pending && typeof pending.then === 'function') {
            pending.catch(() => null).then(finish);
            return;
        }
        finish();
    }

    // Triggered by the spectator "Auswertung" button: end now, winner = best score.
    endArenaManually() {
        if (!this.spectatorMode || !this.gameStarted) return;
        const players = this.aiManager.aiPlayers;
        const alive = players.filter(ai => !this.isPlayerEliminated(ai));
        const pool = alive.length ? alive : players;
        let winner = null, best = -Infinity;
        pool.forEach(ai => {
            const p = this.ui.spectatorPowerScore(ai);
            if (p > best) { best = p; winner = ai; }
        });
        const reason = alive.length === 1 ? 'last_standing' : 'manual';
        this.endArena(winner, reason);
    }
}
// The speed a match starts at, labelled 1x (b1020; it was 1 until then).
Game.NORMAL_SIM_SPEED = 2;

// The one game instance, created by js/boot.js when the page loads. Declared here so
// every rule file can name it; this file itself touches no browser API at load, so it
// runs as it is in a bare VM (tests, the Platform's headless server).
let game;
