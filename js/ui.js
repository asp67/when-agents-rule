// UI Manager for game menus and interfaces
class UIManager {
    choosePlayerFormation(event, issue) {
        const pending=this._pendingFormation;
        this.closeFormationPicker?.();
        if (this.game.spectatorMode) return;
        const units = (this.game.renderer.selectedUnits || this.game.player.units.filter(u => u.selected))
            .filter(u => u.owner === 'player' && u.health > 0 && this.game.player.units.includes(u));
        const military = units.filter(u => u.type !== 'worker' && u.unitType !== 'support');
        if (military.length < 2) { issue(undefined, units); return; }
        if(event.fromTouch){this.showPlayerFormationPicker(event,issue,units);return;}
        const sameSelection=pending&&units.length===pending.units.length&&units.every(u=>pending.units.includes(u));
        if(sameSelection&&Date.now()-pending.time<=350&&event.target===pending.target
            &&Math.hypot(event.clientX-pending.x,event.clientY-pending.y)<=6){
            issue('',units); // one order, no formation, normal automatic Guard
            return;
        }
        // Briefly defer the picker so it cannot intercept the second right click.
        const cancel=()=>{
            clearTimeout(timer);this._pendingFormation=null;this.closeFormationPicker=null;
            document.removeEventListener('pointerdown',outside,true);
            document.removeEventListener('keydown',key,true);
        };
        const outside=e=>{if(e.button!==2||e.target!==event.target)cancel();};
        const key=e=>{if(e.key==='Escape')cancel();};
        const timer=setTimeout(()=>{
            cancel();
            const selected=this.game.renderer.selectedUnits||this.game.player.units.filter(u=>u.selected);
            if(this.game.gameStarted&&!this.game.spectatorMode&&units.every(u=>u.health>0&&this.game.player.units.includes(u)&&selected.includes(u)))
                this.showPlayerFormationPicker(event,issue,units);
        },350);
        this._pendingFormation={units,time:Date.now(),x:event.clientX,y:event.clientY,target:event.target};
        this.closeFormationPicker=cancel;
        document.addEventListener('pointerdown',outside,true);
        document.addEventListener('keydown',key,true);
    }

    showPlayerFormationPicker(event, issue, units) {
        const menu = document.createElement('div');
        menu.className = 'player-formation-picker';
        menu.setAttribute('role', 'dialog');
        menu.setAttribute('aria-label', t('formation.choose'));
        const title = document.createElement('strong'); title.textContent = t('formation.choose'); menu.append(title);
        const hint = document.createElement('small'); hint.textContent = t('formation.pace'); menu.append(hint);
        const previous = document.activeElement;
        const close = () => {
            menu.remove(); document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('keydown', keyboard, true);
            this.closeFormationPicker = null;
            if (previous?.isConnected) previous.focus({preventScroll:true});
        };
        const outside = e => { if (!menu.contains(e.target)) close(); };
        const keyboard = e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
            if (['ArrowDown','ArrowUp','Tab'].includes(e.key)) {
                e.preventDefault(); e.stopPropagation();
                const buttons = [...menu.querySelectorAll('button')], i = buttons.indexOf(document.activeElement);
                buttons[(i + ((e.key === 'ArrowUp' || e.shiftKey) ? -1 : 1) + buttons.length) % buttons.length].focus();
            }
        };
        for (const shape of [...OpenAIAIManager.FORMATIONS, 'none']) {
            const button = document.createElement('button'); button.type = 'button';
            button.textContent = t('formation.' + shape);
            button.onclick = () => {
                close();
                if (!this.game.gameStarted || this.game.spectatorMode) return;
                const living = units.filter(u => u.health > 0 && this.game.player.units.includes(u));
                if (living.length) issue(shape === 'none' ? '' : shape, living);
            };
            menu.append(button);
        }
        document.body.append(menu);
        menu.style.left = Math.max(8, Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8)) + 'px';
        menu.style.top = Math.max(8, Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8)) + 'px';
        menu.addEventListener('contextmenu', e => e.preventDefault());
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', keyboard, true);
        this.closeFormationPicker = close;
        menu.querySelector('button').focus({preventScroll:true});
    }

    // EINE Literalstelle fuer die Prompt-Version. Die Instanz kopiert sie sich,
    // und die Startseite kommt ohne Instanz an sie heran -- der UIManager
    // entsteht erst beim window-load-Ereignis, lange nachdem der Startbildschirm
    // steht. Beim Hochzaehlen also nur hier anfassen.
    // The civilizations, from their data (b1056). Every list of them in this file was
    // written out by hand -- five copies of the names, two of the colours, three of the
    // ids -- so a new civilization would have been missing from half the screens.
    static civIds() { return typeof CIVILIZATIONS !== 'undefined' ? Object.keys(CIVILIZATIONS) : ['egyptian', 'greek', 'persian', 'yamato', 'roman', 'viking', 'maya']; }
    civNames() {
        const out = {};
        for (const id of UIManager.civIds()) {
            const key = 'civ.' + id + '.name', label = t(key);
            out[id] = label && label !== key ? label : ((typeof getCivilization === 'function' && getCivilization(id).name) || id);
        }
        return out;
    }
    // The colour a civilization's units wear on the map (civ.color), so a chip in the
    // lineup matches the army: the hand-written map here had Greece green and Yamato
    // purple, while their units were blue and pink.
    civColors() {
        const out = {};
        for (const id of UIManager.civIds()) {
            const c = typeof getCivilization === 'function' ? getCivilization(id).color : null;
            out[id] = typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : '#aaaaaa';
        }
        return out;
    }
    // A building's type, the shared ones and every civilization's Wonder (and the
    // legacy names an old transcript may carry).
    static isBuildingType(type) {
        const t0 = String(type || '');
        if (!t0) return false;
        if (typeof BUILDING_DEFS !== 'undefined' && BUILDING_DEFS[t0]) return true;
        // A unit is never a building, whatever its name holds ('simple_trebuchet').
        if (typeof UNIT_DEFS !== 'undefined' && UNIT_DEFS[t0]) return false;
        if (/^(market|wonder|range)$/.test(t0)) return true;
        if (typeof CIVILIZATIONS !== 'undefined')
            for (const id of Object.keys(CIVILIZATIONS))
                if ((CIVILIZATIONS[id].uniqueBuildings || []).some(b => b.id === t0)) return true;
        return /town_center|barracks|temple|academy|house|farm|stable|tower|range|trebuchet/.test(t0);
    }

    static get ARENA_PROMPT_VERSION() { return 'agents-rule-v119'; }

    constructor(game) {
        this.game = game;
        this.activeMenu = null;
        // Bump when the canonical default prompt changes. On mismatch the shared
        // template is refreshed and slots that merely carried a COPY of the old
        // template are re-derived; genuine per-slot edits are preserved.
        this.ARENA_PROMPT_VERSION = UIManager.ARENA_PROMPT_VERSION;
        // Last resort only: the match a hosted copy opens with is the one flagged
        // default in samples/index.json, and this is what it falls back to if that
        // index cannot be read at all. Kept in step with that flag, so the two can
        // never name different matches. samples/ holds several now; the full set and
        // its metadata are in that index, which is what a picker has to read because
        // GitHub Pages cannot list a directory.
        this.SAMPLE_MATCH = '2026-08-26_deepseek-v4-glm5.3-qwen3.8-gpt5.6_103min.jsonl';
    }

    showScreen(screenId) {
        this.closeFormationPicker?.();
        if(this.game.renderer && this.game.renderer.cancelPointerGesture) this.game.renderer.cancelPointerGesture();
        document.querySelectorAll('.screen').forEach(screen => {
            screen.classList.remove('active');
        });
        document.getElementById(screenId).classList.add('active');
        this.applyViewPreferences();
        this.renderCameraControls();
        if (typeof this.msCloseHelp === 'function') this.msCloseHelp();
        if (typeof this.msSyncNav === 'function') this.msSyncNav(screenId);
    }

    // Called by setUiLang() after static [data-i18n] elements are re-translated.
    // Re-render the dynamic (JS-built) content that data-i18n can't reach.
    onLanguageChanged() {
        // Re-open the currently active action menu so its labels refresh.
        const am = this.activeMenu;
        if (am === 'build') this.showBuildMenu();
        else if (am === 'train') this.showTrainMenu();
        else if (am === 'research') this.showResearchMenu();
        else if (am === 'upgrade') this.showUpgradeMenu();

        const active = (id) => { const el = document.getElementById(id); return el && el.classList.contains('active'); };
        if (this._arenaConfig && active('modelLibraryScreen')) this.renderArenaLibrary();
        if (this._benchPage) this._benchPage.onLanguageChanged();
        if (this._seasonPage) this._seasonPage.onLanguageChanged();
        // renderSetupOptions too, not just the slots. It builds the difficulty table and
        // the campaign civ picker by writing t() straight into innerHTML, which no
        // data-i18n attribute can reach — so those two were the only things on the setup
        // screen that stayed in the previous language until the page was reloaded.
        // Calling the parent rather than renderDifficultyTable covers the civ names as
        // well, and covers whatever dynamic control is added there next.
        if (this._arenaConfig && active('arenaSetupScreen')) {
            this.renderSetupOptions();
            this.renderArenaSlots();
            this.updateLibrarySummary();
            // The diff button's label and the panel's empty-message are written by JS,
            // so they are the same kind of thing renderSetupOptions was missing.
            this.renderTemplateDiff();
        }

        // Refresh live HUD bits immediately (they also refresh each tick).
        try {
            if (this.game && this.game.player) {
                this.updateResources(this.game.player.resources);
                this.updateAge(this.game.player.age);
            }
        } catch (e) {}
        // The Town Center banners are TEXTURES with the civ name painted into them, so
        // they are the one piece of text on screen that no DOM pass can reach. The
        // renderer re-bakes them once its cache is empty.
        try {
            const rnd = this.game && this.game.renderer;
            if (rnd && rnd.invalidateBanners) rnd.invalidateBanners();
        } catch (e) {}

        // Force the spectator panels to rebuild on next update.
        this._lastLogSig = null;
        // The fog knobs' tooltips name a seat, so data-i18n-title cannot reach them.
        this.refreshMinimapFogKnobs();
        if (this._sampleIndex) this.anFillSamplePicker(this._sampleIndex);
        this.renderCameraControls();
        if (active('analyzeScreen')) this.anRender();
        if (typeof this.msOnLanguageChanged === 'function') this.msOnLanguageChanged();
    }

    // Presentation settings stay separate from model settings and match exports.
    viewPreferences() {
        if (this._viewPreferences) return this._viewPreferences;
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem('warViewPreferencesV1')) || {}; } catch (e) {}
        const layout = ['balanced', 'watch', 'read', 'compare', 'custom'].includes(saved.layout) ? saved.layout : 'balanced';
        return this._viewPreferences = {
            layout,
            split: Number.isFinite(saved.split) ? Math.max(20, Math.min(80, saved.split)) : 52,
            text: saved.text === 'compact' ? 'compact' : 'comfortable',
            rate: [0.5, 1, 2, 4].includes(saved.rate) ? saved.rate : 1,
            // One switch for the story layer (review #11 + U2): 'all' (true), 'key' (Tactics & Errors), or false.
            intent: saved.intent === 'key' ? 'key' : (saved.intent !== false),
            // UI size (the graphics card at the minimap): the HUD at 100 / 85 / 72 %, for
            // small screens where it crowds the map.
            // 'auto' (build 1220): as large as the window allows, which is the regular size
            // on a large screen. Whoever picked a size keeps it; a saved 'regular' that
            // nobody picked was only the old default, and follows the window now.
            uiScale: ['auto', 'medium', 'small'].includes(saved.uiScale) || (saved.uiScale === 'regular' && saved.uiScalePicked === true) ? saved.uiScale : 'auto',
            uiScalePicked: saved.uiScalePicked === true,
            // Broadcast mode is how a watched match opens (b1011); analyze mode -- the
            // decisions log, the leaderboard, the controls -- is a click away, and the
            // last choice is kept.
            broadcast: saved.broadcast !== false,
            // The race chart (overhaul step D5) is off until someone asks for it: a new
            // panel over the map must not turn up in a recording by itself.
            race: saved.race === true,
            // The Bench view (overhaul steps D2 to D4): the same rule.
            bench: saved.bench === true,
            // The comparison lower third of broadcast mode (overhaul step D7): the same rule.
            compare: saved.compare === true,
            // The second camera (overhaul step B3): the same rule.
            second: saved.second === true,
            // The seat cards in the order of their power, as always, or of their Index (step D1).
            lbSort: saved.lbSort === 'index' ? 'index' : 'power'
        };
    }
    static get UI_SCALES() { return { regular: 1, medium: 0.85, small: 0.72 }; }
    // The window the regular size is made for, and the least the HUD is ever shrunk to.
    // On a smaller window 'auto' shrinks the HUD by the same share, so that what fits at
    // 1600 x 900 fits there too: 0.85 at 1366 x 768, 0.8 at 1280 x 720.
    static get UI_FIT() { return { width: 1600, height: 900, least: 0.6 }; }
    static uiFit(width, height) {
        const F = UIManager.UI_FIT;
        if (!(width > 0) || !(height > 0)) return 1;
        return Math.max(F.least, Math.min(1, Math.round(100 * Math.min(width / F.width, height / F.height)) / 100));
    }
    // The size the HUD is drawn at, as a number: the chosen step, or what the window allows.
    uiScaleValue() {
        const p = this.viewPreferences();
        if (p.uiScale !== 'auto') return UIManager.UI_SCALES[p.uiScale] || 1;
        return typeof window !== 'undefined' ? UIManager.uiFit(window.innerWidth, window.innerHeight) : 1;
    }
    // With 'auto' the size follows the window while it is being resized, a moment after it stops.
    watchWindowForUiFit() {
        if (this._uiFitWatch || typeof window === 'undefined' || !window.addEventListener) return;
        this._uiFitWatch = () => {
            clearTimeout(this._uiFitTimer);
            this._uiFitTimer = setTimeout(() => { if (this.viewPreferences().uiScale === 'auto') this.applyViewPreferences(); }, 150);
        };
        window.addEventListener('resize', this._uiFitWatch);
    }
    // A screen position given to a panel that is itself zoomed by the UI size (b1110):
    // its "top" is counted in its own shrunken pixels, so a measured screen offset is
    // divided back out -- or at Medium/Small the panel lands too high, over what it
    // was placed below.
    zoomedPx(px) {
        return px / this.uiScaleValue();
    }
    setUiScale(value) {
        if (value !== 'auto' && !UIManager.UI_SCALES[value]) return;
        this.viewPreferences().uiScale = value;
        this.viewPreferences().uiScalePicked = true;
        this.saveViewPreferences();
        this.applyViewPreferences();
        const sel = document.querySelector('#cameraControls select[data-ui-scale]');
        if (sel) sel.value = value;
    }

    saveViewPreferences() {
        try { localStorage.setItem('warViewPreferencesV1', JSON.stringify(this.viewPreferences())); } catch (e) {}
    }

    applyViewPreferences() {
        const p = this.viewPreferences();
        document.body.dataset.reading = p.text;
        const root = document.documentElement;
        if (root && root.style) root.style.setProperty('--ui-scale', String(this.uiScaleValue()));
        this.watchWindowForUiFit();
        const body = document.getElementById('anBody');
        if (body) {
            body.dataset.layout = p.layout;
            body.style.gridTemplateRows = p.split + '% 6px auto minmax(0, 1fr)';
        }
        const seam = document.getElementById('anSeam');
        if (seam) seam.setAttribute('aria-valuenow', Math.round(p.split));
    }

    setReadingSize(value) {
        if (!['compact', 'comfortable'].includes(value)) return;
        this.viewPreferences().text = value;
        this.saveViewPreferences();
        this.applyViewPreferences();
        this.game.renderer.onWindowResize();
    }

    anSetLayout(value) {
        const splits = { balanced: 52, watch: 70, read: 28, compare: 40 };
        if (!Object.prototype.hasOwnProperty.call(splits, value) && value !== 'custom') return;
        const p = this.viewPreferences();
        p.layout = value;
        if (Object.prototype.hasOwnProperty.call(splits, value)) p.split = splits[value];
        this.saveViewPreferences();
        this.applyViewPreferences();
        this.game.renderer.onWindowResize();
    }

    anSetReplayRate(value) {
        const rate = Number(value);
        if (![0.5, 1, 2, 4].includes(rate)) return;
        const playing = !!this._anPlayTimer;
        this.anStopPlay();
        this.viewPreferences().rate = rate;
        this.saveViewPreferences();
        if (playing) this.anTogglePlay();
        else this.anRender();
    }

    anScrubPreview(value) {
        const a = this.analyzer, out = document.getElementById('anTimelinePosition');
        if (a && out) out.textContent = t('view.position', { n: Number(value) + 1, total: a.order.length });
    }
    anScrub(value) {
        const index = Number(value);
        if (!Number.isInteger(index) || !this.analyzer) return;
        this.anStopPlay();
        if (this.anResimSeekEntry(index)) return;
        this.analyzer.seek(index);
        this.anRender();
        const slider = document.getElementById('anTimeline');
        if (slider) slider.focus({ preventScroll: true });
    }

    anRenderWorkspaceTools(has) {
        const tools = document.getElementById('anWorkspaceTools');
        if (!tools) return;
        tools.hidden = !has;
        if (!has) return;
        const esc = s => this.escapeHtml(String(s));
        if (this._anToolsLanguage !== getUiLang()) {
            this._anToolsLanguage = getUiLang();
            const options = keys => keys.map(k => `<option value="${k}">${esc(t('view.' + k))}</option>`).join('');
            tools.innerHTML = `<label>${esc(t('view.layout'))}<select id="anLayout" onchange="game.ui.anSetLayout(this.value)">${options(['balanced','watch','read','compare','custom'])}</select></label>
                <label>${esc(t('view.text'))}<select id="anReadingSize" onchange="game.ui.setReadingSize(this.value)">${options(['comfortable','compact'])}</select></label>
                <label>${esc(t('view.replayRate'))}<select id="anReplayRate" onchange="game.ui.anSetReplayRate(this.value)">${[0.5,1,2,4].map(n => `<option value="${n}">${n.toLocaleString(getUiLang())}</option>`).join('')}</select></label>
`;
            // The timeline sits above the panels it moves through (the decisions, the log,
            // the charts), not up here among the view settings.
            const bar = document.getElementById('anTimelineBar');
            // Held while dragged (b1032): a replay redraws the panels every frame, and the
            // thumb was put back under the pointer each time.
            if (bar) bar.innerHTML = `<label class="an-timeline-label">${esc(t('view.timelineAll'))}<span class="an-timeline-wrap"><input id="anTimeline" type="range" min="0" step="1"
                onpointerdown="game.ui._anScrubbing = true" oninput="game.ui.anScrubPreview(this.value)" onchange="game.ui._anScrubbing = false; game.ui.anScrub(this.value)"><span id="anSwimlane" class="an-swimlane"></span></span></label>
                <output id="anTimelinePosition" for="anTimeline"></output>`;
            if (!this._anScrubRelease) {
                this._anScrubRelease = () => { this._anScrubbing = false; };
                document.addEventListener('pointerup', this._anScrubRelease, true);
                document.addEventListener('pointercancel', this._anScrubRelease, true);
            }
        }
        const p = this.viewPreferences(), a = this.analyzer;
        document.getElementById('anLayout').value = p.layout;
        document.getElementById('anReadingSize').value = p.text;
        document.getElementById('anReplayRate').value = p.rate;
        const slider = document.getElementById('anTimeline');
        slider.max = a.order.length - 1;
        this.anRenderSwimlane(a);
        if (this._anScrubbing) return;
        slider.value = a.cursor;
        const position = t('view.position', { n: a.cursor + 1, total: a.order.length });
        slider.setAttribute('aria-valuetext', position);
        document.getElementById('anTimelinePosition').textContent = position;
    }

    // U4: Clickable Event Swimlane ticks overlaid onto the Analyze Transcript scrubber
    // (errors/hallucinations, battles, plan rewrites, age-ups, Wonders).
    anRenderSwimlane(a) {
        const host = document.getElementById('anSwimlane');
        if (!host) return;
        // A file with nothing to mark shows no marks, not those of the file before it.
        if (!a || !a.order || a.order.length < 2) { host.innerHTML = ''; this._anSwimSig = null; return; }
        const sig = (a.fileName || '') + ':' + a.order.length;
        if (this._anSwimSig === sig) return;
        this._anSwimSig = sig;
        const total = a.order.length - 1, ticks = [];
        const add = (idx, kind, label) => {
            if (idx < 0 || idx > total) return;
            ticks.push({ idx, pct: (idx / total) * 100, kind, label });
        };
        const nearestIdx = sec => {
            let best = 0, diff = Infinity;
            for (let i = 0; i < a.order.length; i++) {
                const s = a.order[i]._sec;
                if (s == null) continue;
                const d = Math.abs(s - sec);
                if (d < diff) { diff = d; best = i; }
            }
            return best;
        };
        // Entry-level errors & plan rewrites (thinned to <= 90 markers so scrubber stays crisp)
        let lastErr = -99, lastPlan = -99;
        for (let i = 0; i < a.order.length; i++) {
            const r = a.order[i];
            if (!r) continue;
            if (r.type) continue;                    // a marker is no turn of a model
            if (a.hasError(r) && i - lastErr >= Math.max(1, Math.floor(total / 70))) {
                lastErr = i;
                add(i, 'error', `#${i + 1} · ${r.name || r.playerId || ''} (${t('log.rejected')})`);
            } else if (r._planNew && i - lastPlan >= Math.max(2, Math.floor(total / 50))) {
                lastPlan = i;
                add(i, 'plan', `#${i + 1} · ${r.name || r.playerId || ''} (${t('log.plan')})`);
            }
        }
        // Chapter-level major milestones (battles, ages, wonders)
        for (const ch of a.chapters || []) {
            if (!ch || ch.t == null) continue;
            const k = ch.kind === 'wonder' || ch.kind === 'wonder-raised' || ch.kind === 'wonder-countdown' || ch.kind === 'wonder-lost' ? 'wonder'
                : ch.kind === 'battle' ? 'battle'
                : ch.kind === 'age' ? 'age' : null;
            if (k) add(nearestIdx(ch.t), k, ch.text || k);
        }
        host.innerHTML = ticks.map(tk =>
            `<button type="button" class="an-swim-tick is-${tk.kind}" style="left:${tk.pct.toFixed(2)}%" title="${this.escapeHtml(tk.label)}" onclick="event.preventDefault(); event.stopPropagation(); game.ui.anScrub(${tk.idx})"></button>`
        ).join('');
    }

    renderCameraControls() {
        const box = document.getElementById('cameraControls');
        if (!box) return;
        // The two cards (camera options, sound) close on any press outside them, as a
        // menu does, not only on their own toggle. Capture phase, so the map canvas
        // swallowing its own pointer events cannot keep a card open; opening one card
        // closes the other the same way.
        if (!this._cameraCardsDismiss) {
            this._cameraCardsDismiss = e => {
                document.querySelectorAll('#cameraControls details.camera-more[open]').forEach(d => {
                    if (!d.contains(e.target)) d.open = false;
                });
            };
            document.addEventListener('pointerdown', this._cameraCardsDismiss, true);
        }
        const analyzer = document.getElementById('analyzeScreen');
        const inAnalyzer = !!(analyzer && analyzer.classList.contains('active'));
        const dock = document.getElementById(inAnalyzer ? 'anCameraDock' : 'mapToolsDock');
        if (dock && box.parentElement !== dock) dock.appendChild(box);
        const watching=!!(this.game.spectatorMode || inAnalyzer);
        // Auto names the tier it settled on, so the menu follows the renderer's choice.
        const r0=this.game.renderer;
        if(!r0.onQualityChange) r0.onQualityChange=()=>this.renderCameraControls();
        const state=[getUiLang(),watching,inAnalyzer,!!r0.panMode,r0.qualityChoice,r0.graphicsQuality].join(':');
        if(this._cameraControlsLanguage===state) return;
        this._cameraControlsLanguage=state;
        const wasOpen=!!box.querySelector('details[open]');
        if(this.game.renderer.updatePointerCursor) this.game.renderer.updatePointerCursor();
        const esc = s => this.escapeHtml(String(s));
        const svg = path => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
        const icons = {
            pan:'M8 13V7a1.5 1.5 0 0 1 3 0v5-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v6c0 4-2 7-6 7h-1c-2 0-3-1-4-3l-4-5a1.5 1.5 0 0 1 2-2l2 2',
            overview:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
            selection:'M8 3H3v5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M8 12h8 M12 8v8',
            zoomIn:'M5 12h14 M12 5v14', zoomOut:'M5 12h14',
            more:'M5 9l7 7 7-7', reset:'M4 10a8 8 0 1 1 1 8 M4 4v6h6',
            turnLeft:'M8 5L3 10l5 5 M3 10h11a6 6 0 0 1 6 6',
            turnRight:'M16 5l5 5-5 5 M21 10H10a6 6 0 0 0-6 6'
        };
        const button = action => `<button type="button" ${action==='pan'?`aria-pressed="${!!this.game.renderer.panMode}"`: ''} title="${esc(t('view.'+action))}" aria-label="${esc(t('view.'+action))}" onclick="game.ui.cameraAction('${action}')">${svg(icons[action])}</button>`;
        box.setAttribute('aria-label',t('view.camera'));
        box.innerHTML = ['overview','selection','zoomIn','zoomOut'].map(button).join('')
            + `<details class="camera-more"><summary title="${esc(t('art.cameraOptions'))}" aria-label="${esc(t('art.cameraOptions'))}">${svg(icons.more)}</summary>
                <div class="camera-popover"><div class="camera-secondary">${(watching?['reset','turnLeft','turnRight']:['pan','reset','turnLeft','turnRight']).map(button).join('')}</div>
                <label title="${esc(t('art.qualityTip'))}">${esc(t('art.quality'))}<select onchange="game.ui.setGraphicsQuality(this.value)">${['auto','cinematic','balanced','low'].map(k=>`<option value="${k}">${esc(k==='auto'&&r0.qualityChoice==='auto'?t('art.autoNow',{tier:t('art.'+r0.graphicsQuality)}):t('art.'+k))}</option>`).join('')}</select></label>
                <label title="${esc(t('art.lightTip'))}">${esc(t('art.light'))}<select onchange="game.renderer.setVisualStyle ? game.renderer.setVisualStyle(this.value) : (game.renderer.visualStyle=this.value)"><option value="film">${esc(t('art.film'))}</option><option value="cinematic">${esc(t('art.atmospheric'))}</option><option value="classic">${esc(t('art.simple'))}</option></select></label>
                ${inAnalyzer ? '' : `<label title="${esc(t('art.uiSizeTip'))}">${esc(t('art.uiSize'))}<select data-ui-scale onchange="game.ui.setUiScale(this.value)">${['auto','regular','medium','small'].map(k=>`<option value="${k}">${esc(t('art.ui_'+k))}</option>`).join('')}</select></label>`}
                <label class="cam-chk">${esc(t('art.cloudShadows'))}<input type="checkbox" ${r0.cloudShadows!==false?'checked':''} onchange="game.renderer.cloudShadows=this.checked"></label>
                <label class="cam-chk">${esc(t('art.weatherMotes'))}<input type="checkbox" ${r0.weatherMotes!==false?'checked':''} onchange="game.renderer.weatherMotes=this.checked"></label>
                ${watching && !inAnalyzer ? `<label class="cam-chk">${esc(t('art.thinkingPulse'))}<input type="checkbox" ${r0.tcThinkingPulse!==false?'checked':''} onchange="game.renderer.tcThinkingPulse=this.checked"></label>` : ''}</div></details>`;
        // The analyzer leaves out what does nothing there: UI size scales the live game's
        // panels, none of which it shows, and the thinking pulse follows live requests, which
        // a recording has none of.
        if(wasOpen) box.querySelector('details').open=true;
        box.querySelector('select').value = r0.qualityChoice || r0.graphicsQuality || 'balanced';
        box.querySelectorAll('select')[1].value = this.game.renderer.visualStyle || 'cinematic';
        const scaleSel = box.querySelector('select[data-ui-scale]');
        if (scaleSel) scaleSel.value = this.viewPreferences().uiScale;
        if (this.game.sound) {
            this.wireMuteKey();
            this.game.sound.onChange = () => this.refreshSoundIcon();
            const levels = this.game.sound.levels;
            box.insertAdjacentHTML('beforeend', `<details class="camera-more audio-controls">
                <summary class="audio-summary" title="${esc(t('audio.title') + ' (M)')}" aria-label="${esc(t('audio.title'))}">${svg(this.soundIconPath())}</summary>
                <div class="camera-popover audio-popover">
                    <label>${esc(t('audio.mute'))}<input type="checkbox" ${!this.game.sound.enabled?'checked':''} onchange="game.ui.toggleSound(this)"></label>
                    ${['master','ambience','effects','work','movement'].map(key=>`<label>${esc(t('audio.'+key))}<input aria-label="${esc(t('audio.'+key))}" type="range" min="0" max="100" value="${Math.round(levels[key]*100)}" oninput="game.sound.setLevel('${key}',Number(this.value)/100)"></label>`).join('')}
                    <p class="audio-note">${esc(t('audio.note'))}</p><p class="audio-error" role="status"></p>
                </div></details>`);
        }
    }

    async toggleSound(input) {
        const error = input.closest('.audio-popover').querySelector('.audio-error');
        input.disabled = true;
        try { await this.game.sound.setEnabled(!input.checked); error.textContent = ''; }
        catch (_) { error.textContent = t('audio.unavailable'); }
        finally { input.checked = !this.game.sound.enabled; input.disabled = false; this.refreshSoundIcon(); }
    }

    // The speaker says whether sound is on: waves when it plays, a cross when muted.
    soundIconPath() {
        return this.game.sound && this.game.sound.enabled
            ? 'M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14'
            : 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6 M22 9l-6 6';
    }
    refreshSoundIcon() {
        document.querySelectorAll('.audio-summary path').forEach(p => p.setAttribute('d', this.soundIconPath()));
        document.querySelectorAll('.audio-popover input[type="checkbox"]').forEach(c => { c.checked = !(this.game.sound && this.game.sound.enabled); });
    }
    // M mutes and unmutes, wherever the game is, except while typing (review #12).
    wireMuteKey() {
        if (this._muteKeyWired) return;
        this._muteKeyWired = true;
        document.addEventListener('keydown', e => {
            if ((e.key !== 'm' && e.key !== 'M') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
            const el = e.target;
            if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
            const sound = this.game.sound;
            if (!sound) return;
            e.preventDefault();
            sound.setEnabled(!sound.enabled)
                .then(() => this.showNotice(t(sound.enabled ? 'audio.onNotice' : 'audio.offNotice'), 'info'),
                      () => this.showNotice(t('audio.unavailable'), 'error'))
                .finally(() => this.refreshSoundIcon());
        });
    }

    // 'auto', or a tier that stays as picked. Remembered across reloads (overhaul step F2).
    setGraphicsQuality(value) {
        this.game.renderer.setQualityChoice(value);
        this.renderCameraControls();
    }

    cameraAction(action) {
        const r = this.game.renderer;
        if (!r) return;
        if(action==='pan') {
            r.cancelPointerGesture();
            r.panMode=!r.panMode;
            this.renderCameraControls();
            const hand=document.querySelector('#cameraControls button[aria-pressed]');
            if(hand) hand.focus();
            return;
        }
        // Spectator picks set entity.selected directly; campaign/replay also keep
        // a selectedUnits list. Use the flags rendered by all three modes.
        const valid = ent => ent && !(ent.health <= 0)
            && Number.isFinite(ent.x) && Number.isFinite(ent.z);
        const units = (r.units || []).filter(u => u.selected && valid(u));
        const candidate = this.game.selectedBuilding;
        const building = valid(candidate) && (r.buildings || []).includes(candidate)
            && (candidate.selected || (this._infoSubject && this._infoSubject.building === candidate))
            ? candidate : null;
        // A previous building reference can survive selecting a unit or group.
        const point = units.length ? {
            x: units.reduce((sum, u) => sum + u.x, 0) / units.length,
            z: units.reduce((sum, u) => sum + u.z, 0) / units.length
        } : building;
        if (action === 'selection' && !point) { this.showInfoMessage(t('view.noSelection')); return; }
        this.game.disableActionCam();
        r.setCameraView(action, point);
    }

    updateAnalyzerAutoCamButton() {
        const btn = document.querySelector('[data-an-auto-camera]');
        if (btn && this.analyzer) {
            btn.classList.toggle('is-on', this.analyzer.autoCam);
            btn.setAttribute('aria-pressed', !!this.analyzer.autoCam);
        }
    }

    // Native modality keeps focus inside the dialog and restores it to the opener.
    // Keep keyboard events away from the camera and replay shortcuts underneath.
    mountDialog(dialog) {
        document.querySelectorAll('dialog.ui-dialog').forEach(old => {
            old.close();
            old.remove();
        });
        dialog.classList.add('ui-dialog');
        dialog.addEventListener('keydown', e => e.stopPropagation());
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        dialog.addEventListener('mousedown', e => {
            if (e.target === dialog) dialog.close();
        });
        if (this.game && this.game.renderer) this.game.renderer.keysPressed = {};
        document.body.appendChild(dialog);
        dialog.showModal();
    }

    // Reusable confirmation dialog. Calls onConfirm() if the user confirms.
    showConfirm(message, onConfirm, opts = {}) {
        const overlay = document.createElement('dialog');
        overlay.id = 'confirmOverlay';
        overlay.className = 'confirm-overlay';
        overlay.setAttribute('aria-labelledby', 'confirmTitle');
        overlay.setAttribute('aria-describedby', 'confirmMessage');
        overlay.innerHTML = `
            <div class="confirm-dialog">
                <h3 class="confirm-title" id="confirmTitle">${opts.title || t('dlg.quitTitle')}</h3>
                <p class="confirm-message" id="confirmMessage">${message}</p>
                <div class="confirm-actions">
                    <button type="button" class="menu-btn confirm-cancel" autofocus>${opts.cancelLabel || t('dlg.keepPlaying')}</button>
                    ${opts.altLabel ? `<button type="button" class="menu-btn confirm-alt">${opts.altLabel}</button>` : ''}
                    <button type="button" class="menu-btn confirm-ok">${opts.confirmLabel || t('dlg.quitConfirm')}</button>
                </div>
            </div>`;
        overlay.querySelector('.confirm-cancel').onclick = () => overlay.close();
        // An optional third choice (b1469: the extra body's Add), between the two.
        const alt = overlay.querySelector('.confirm-alt');
        if (alt) alt.onclick = () => { overlay.close(); if (opts.onAlt) opts.onAlt(); };
        overlay.querySelector('.confirm-ok').onclick = () => {
            overlay.close();
            if (onConfirm) onConfirm();
        };
        this.mountDialog(overlay);
    }

    showStartScreen() {
        this.showScreen('startScreen');
    }

    showGameModeSelection() {
        this.showScreen('gameModeScreen');
    }

    showArenaSetup() {
        this._setupMode = 'arena';
        this.showScreen('arenaSetupScreen');
        this.populateArenaSetup();
    }

    // Campaign uses the SAME setup screen as the Arena, but configured for a human
    // player: a "You" civ picker, a 1–5 opponent-count selector, and opponent slots
    // (each a civilization + a model or the rule-based AI).
    showCampaignSetup() {
        this._setupMode = 'campaign';
        this.showScreen('arenaSetupScreen');
        this.populateArenaSetup();
    }

    // Return to whichever setup screen the user came from (Arena or Campaign).
    backToSetup() {
        if (this._setupMode === 'campaign') this.showCampaignSetup();
        else this.showArenaSetup();
    }

    // Build the setup screen from the saved config(s). The model library and the
    // prompt template are shared between Arena and Campaign; only the participant
    // slots and a couple of campaign-only controls differ.
    // Config is kept in memory so navigating to/from the library page preserves edits.
    async populateArenaSetup() {
        if (!this._setupMode) this._setupMode = 'arena';
        if (!this._arenaConfig) this._arenaConfig = await this.loadArenaConfig();
        const campaign = this._setupMode === 'campaign';
        if (campaign && !this._campaignConfig) this._campaignConfig = this.loadCampaignConfig();
        this.applySetupLabels(campaign);
        this.renderSetupOptions();
        this.renderArenaSlots();
        this.updateLibrarySummary();
        const ta = document.getElementById('arenaSharedPrompt');
        if (ta) ta.value = this._arenaConfig.prompt || this.getArenaDefaultPrompt();
        this.renderTemplateDiff();
    }

    // Swap the screen's heading/subtitle/section-2/start-button text between the
    // Arena and Campaign wording. We move the data-i18n key (not just textContent)
    // so a later language switch re-translates to the correct mode's strings.
    applySetupLabels(campaign) {
        const set = (id, key) => { const el = document.getElementById(id); if (el) { el.setAttribute('data-i18n', key); el.textContent = t(key); } };
        set('setupTitle', campaign ? 'cmp.title' : 'ar.title');
        set('setupSubtitle', campaign ? 'cmp.subtitle' : 'ar.subtitle');
        set('setupStep2H', campaign ? 'cmp.step2.h' : 'ar.step2.h');
        set('setupStep2P', campaign ? 'cmp.step2.p' : 'ar.step2.p');
        set('setupStartBtn', campaign ? 'cmp.start' : 'ar.start');
        const quick = document.getElementById('quickMatchBtn');
        if (quick) quick.style.display = campaign ? 'none' : '';
        if (typeof this.msSyncNav === 'function') this.msSyncNav('arenaSetupScreen');
    }

    // Render the setup options row: a participant/opponent count picker for both
    // modes (Campaign 1–5 opponents, Arena 2–4 participants) plus, in Campaign
    // only, the "You play" civ picker.
    renderSetupOptions() {
        const campaign = this._setupMode === 'campaign';
        const presets = document.getElementById('arenaPresets');
        if (presets) {
            presets.hidden = campaign;
            document.getElementById('undoArenaPreset').hidden = !this._beforePreset;
        }
        const row = document.getElementById('campaignSetupRow');
        if (row) row.style.display = '';
        const civField = document.getElementById('playerCivField');
        if (civField) civField.style.display = campaign ? '' : 'none';
        if (campaign) {
            const civNames = this.civNames();
            const civSel = document.getElementById('campaignPlayerCiv');
            if (civSel) civSel.innerHTML = Object.keys(civNames).map(c => `<option value="${c}" ${this._campaignConfig.playerCiv === c ? 'selected' : ''}>${civNames[c]}</option>`).join('');
            // The human is seat 0 — show their team badge next to "You play".
            const dot = document.getElementById('playerCivDot');
            if (dot) dot.innerHTML = this.teamDotHtml(0, 12);
        }
        // Count label text differs (Opponents vs Participants).
        const lbl = document.getElementById('setupCountLabel');
        if (lbl) { const key = campaign ? 'cmp.count' : 'ar.count'; lbl.setAttribute('data-i18n', key); lbl.textContent = t(key); }
        // The description swaps with it — "how many seats" and "how many rivals" are not
        // the same sentence, and a hint left describing the other mode is worse than none.
        const cHint = document.getElementById('setupCountHint');
        if (cHint) { const k = campaign ? 'cmp.countHint' : 'ar.countHint'; cHint.setAttribute('data-i18n', k); cHint.textContent = t(k); }
        this.renderDifficultyTable();
        const opts = campaign ? [1, 2, 3, 4, 5] : [2, 3, 4];
        const cur = this.setupSlotCount();
        const cntSel = document.getElementById('setupCount');
        if (cntSel) cntSel.innerHTML = opts.map(n => `<option value="${n}" ${cur === n ? 'selected' : ''}>${n}</option>`).join('');
        // Optional map seed (per mode config): same seed => identical map, for fair
        // A/B comparisons between models. Empty = a fresh random map every game.
        const seedEl = document.getElementById('setupSeed');
        if (seedEl) seedEl.value = (campaign ? this._campaignConfig.seed : this._arenaConfig.seed) || '';
        const serEl = document.getElementById('setupSeriesCount');
        if (serEl) {
            serEl.value = this.seriesChoice();
            const field = serEl.closest('.arena-field');
            if (field) field.style.display = campaign ? 'none' : '';
        }
        const autoSaveEl = document.getElementById('setupAutoSave');
        if (autoSaveEl) {
            autoSaveEl.checked = this.autoSaveTranscriptsEnabled();
            const field = autoSaveEl.closest('.arena-field');
            if (field) field.style.display = campaign ? 'none' : '';
        }
        const evalSurveyEl = document.getElementById('setupEvalSurvey');
        if (evalSurveyEl) {
            evalSurveyEl.checked = this.postMatchSurveyEnabled();
            const field = evalSurveyEl.closest('.arena-field');
            if (field) field.style.display = campaign ? 'none' : '';
        }
        const sizeEl = document.getElementById('setupMapSize');
        if (sizeEl) sizeEl.value = String(this.setupMapSize());
        // Map/difficulty lives on the setup screens (shared global setting).
        const diffEl = document.getElementById('setupDifficulty');
        if (diffEl) {
            if (typeof getDifficulty === 'function') diffEl.value = getDifficulty();
            diffEl.disabled = false;
            diffEl.title = '';
        }
        // Turn-based is an ARENA setting: it only means anything when seats are
        // competing for turns, so the campaign screen hides it entirely.
        const tbWrap = document.getElementById('setupTurnBased');
        if (tbWrap) {
            tbWrap.checked = !!(this._arenaConfig && this._arenaConfig.turnBased);
            const field = tbWrap.closest('.arena-field');
            if (field) field.style.display = campaign ? 'none' : '';
        }
        const rt = document.getElementById('setupRoundTimeout');
        if (rt) rt.value = this.roundTimeoutSeconds();
        const ls = document.getElementById('setupLockstep');
        if (ls) ls.value = String(this.lockstepSliceMs() || '');
        this.syncRoundTimeoutEnabled();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    setTurnBased(on) {
        if (this._arenaConfig) { this._arenaConfig.turnBased = !!on; this.saveSetup(); }
        this.syncRoundTimeoutEnabled();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    turnBasedEnabled() { return !!(this._arenaConfig && this._arenaConfig.turnBased); }

    // Lockstep, an option of turn-based: world milliseconds per round, or null (off).
    lockstepSliceMs() {
        const v = this._arenaConfig && this._arenaConfig.lockstepSliceMs;
        return (typeof Game !== 'undefined' && Game.lockstepSliceMs) ? Game.lockstepSliceMs(v) : (Number(v) > 0 ? Number(v) : null);
    }
    setLockstep(v) {
        if (!this._arenaConfig) return;
        this._arenaConfig.lockstepSliceMs = Number(v) > 0 ? Number(v) : null;
        this.saveSetup();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    // The deadline is only meaningful in turn-based mode, so the input follows the
    // checkbox rather than sitting there implying it does something in real time.
    syncRoundTimeoutEnabled() {
        const on = this.turnBasedEnabled();
        // Both subfields belong to turn-based: the deadline, and lockstep, which needs
        // rounds to freeze the world between.
        for (const id of ['setupRoundTimeout', 'setupLockstep']) {
            const el = document.getElementById(id);
            if (!el) continue;
            el.disabled = !on;
            const wrap = el.closest('.arena-subfield');
            if (wrap) wrap.classList.toggle('is-off', !on);
        }
    }

    // Seconds a seat gets to answer before the round resolves without it. Stored in
    // seconds because that is the unit on screen and in clock.secondsToAnswer; the one
    // conversion to ms lives in roundTimeoutMs() so the number the model is told and
    // the number that is enforced cannot drift apart.
    static get ARENA_TIMEOUT_DEFAULT_SEC() { return 120; }

    roundTimeoutSeconds() {
        const def = UIManager.ARENA_TIMEOUT_DEFAULT_SEC;
        const n = parseInt(this._arenaConfig && this._arenaConfig.roundTimeoutSec, 10);
        return (n && n > 0) ? n : def;
    }

    roundTimeoutMs() { return this.roundTimeoutSeconds() * 1000; }

    setRoundTimeout(v) {
        if (!this._arenaConfig) return;
        const lo = (typeof OpenAIAIManager !== 'undefined' ? OpenAIAIManager.ROUND_TIMEOUT_MIN_MS / 1000 : 10);
        const hi = (typeof OpenAIAIManager !== 'undefined' ? OpenAIAIManager.ROUND_TIMEOUT_MAX_MS / 1000 : 900);
        const n = parseInt(v, 10);
        this._arenaConfig.roundTimeoutSec = isFinite(n) && n > 0
            ? Math.min(hi, Math.max(lo, n))
            : UIManager.ARENA_TIMEOUT_DEFAULT_SEC;
        this.saveSetup();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    commitRoundTimeout(el) {
        this.setRoundTimeout(el && el.value);
        if (el) el.value = this.roundTimeoutSeconds();   // show what was actually stored
    }

    // The map size (b1057): 800 or 1200, per mode like the seed. Stored as a number.
    setSetupMapSize(v) {
        const cfg = this._setupMode === 'campaign' ? this._campaignConfig : this._arenaConfig;
        if (cfg) { cfg.mapSize = Game.mapSizeOf(v); this.saveSetup(); }
    }
    setupMapSize() {
        const cfg = this._setupMode === 'campaign' ? this._campaignConfig : this._arenaConfig;
        // Large unless a size was chosen and saved (b1080).
        return cfg && cfg.mapSize != null ? Game.mapSizeOf(cfg.mapSize) : Game.DEFAULT_MAP_SIZE;
    }

    setSetupSeed(v) {
        const cfg = this._setupMode === 'campaign' ? this._campaignConfig : this._arenaConfig;
        if (cfg) { cfg.seed = String(v || '').trim(); this.saveSetup(); }
        this.renderSeriesPlan();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    // The active mode's map seed, or null for a random map.
    setupSeed() {
        const cfg = this._setupMode === 'campaign' ? this._campaignConfig : this._arenaConfig;
        const s = cfg && typeof cfg.seed === 'string' ? cfg.seed.trim() : '';
        return s || null;
    }

    // Stratified multi-difficulty blocks (`2x2`, `full`) start at the chosen
    // difficulty, swap seats & civs inside each block, and step up one difficulty
    // (wrapping Hard -> Easy) with a fresh map seed + fresh civilizations per block.
    // `swap` rotates all seats on a single map/difficulty.
    seriesMode() {
        if (this._setupMode === 'campaign') return '1';
        const cfg = this._arenaConfig;
        if (!cfg) return '1';
        const m = cfg.seriesMode;
        if (m === '1' || m === 'swap' || m === '2x2' || m === 'full') return m;
        if (m === '2x2em' || m === '2x2mh') return '2x2';
        if (cfg.seriesFull === true) return 'full';
        if (cfg.seriesMaps === 2 || cfg.seriesMaps === 3) return 'maps' + cfg.seriesMaps;
        const n = parseInt(cfg.seriesCount, 10);
        return (isFinite(n) && n >= 2 && n <= 4) ? String(n) : '1';
    }
    setupSeriesMaps() {
        const m = this.seriesMode();
        if (m === 'full' || m === 'maps3') return 3;
        if (m === '2x2' || m === 'maps2') return 2;
        return 1;
    }
    fullRotation() {
        return this.seriesMode() === 'full';
    }
    isStratifiedSeries() {
        const m = this.seriesMode();
        return m === '2x2' || m === 'full';
    }
    setupSeriesCount() {
        if (this._setupMode === 'campaign') return 1;
        const seats = this.setupSlotCount(), m = this.seriesMode();
        if (m === 'full' || m === 'maps3') return 3 * seats;
        if (m === '2x2' || m === 'maps2') return 2 * seats;
        if (m === 'swap') return seats;
        const n = parseInt(m, 10);
        return (isFinite(n) && n >= 1 && n <= 4) ? n : 1;
    }
    seriesChoice() {
        const m = this.seriesMode();
        if (m === '1' || m === 'swap' || m === '2x2' || m === 'full') return m;
        // Map legacy saved configs cleanly onto the 4 dropdown choices.
        if (m === 'maps2') return '2x2';
        if (m === 'maps3') return 'full';
        return 'swap';
    }
    // Presets only edit the draft. Keep a single undo point across both
    // shortcuts and never copy the roster, credentials or prompts into it.
    applyArenaPreset(choice) {
        const cfg = this._arenaConfig;
        if (!cfg || this._setupMode === 'campaign') return;
        if (choice === 'undo') {
            if (!this._beforePreset) return;
            for (const [k,v] of Object.entries(this._beforePreset)) {
                if (v === undefined) delete cfg[k];
                else cfg[k] = v;
            }
            this._beforePreset = null;
        } else {
            const norm = (choice === 'maps3' || choice === '2x2em' || choice === '2x2mh') ? '2x2' : choice;
            if (norm !== '2x2' && norm !== 'full') return;
            const keys = ['seriesMode','seriesFull','seriesMaps','seriesCount','turnBased','roundTimeoutSec','lockstepSliceMs','seed'];
            if (!this._beforePreset) this._beforePreset = Object.fromEntries(keys.map(k => [k,cfg[k]]));
            Object.assign(cfg, { turnBased: true, roundTimeoutSec: 180, lockstepSliceMs: 5000,
                seed: this.setupSeed() || 'war-01' });
            this.setSeriesChoice(norm);
        }
        this.saveSetup();
        this.renderSetupOptions();
        this.renderArenaSlots();
    }

    setSeriesChoice(v) {
        const cfg = this._arenaConfig;
        if (!cfg) return;
        const seats = this.setupSlotCount();
        const norm = (v === '2x2em' || v === '2x2mh') ? '2x2' : v;
        if (norm === '1' || norm === 'swap' || norm === '2x2' || norm === 'full') {
            cfg.seriesMode = norm;
            cfg.seriesFull = norm === 'full';
            cfg.seriesMaps = norm === 'full' ? 3 : norm === '2x2' ? 2 : 1;
            cfg.seriesCount = norm === '1' ? 1 : norm === 'swap' ? seats : cfg.seriesMaps * seats;
        } else if (norm === 'maps2' || norm === 'maps3') {
            delete cfg.seriesMode;
            cfg.seriesFull = false;
            cfg.seriesMaps = norm === 'maps3' ? 3 : 2;
            cfg.seriesCount = 1;
        } else {
            delete cfg.seriesMode;
            cfg.seriesFull = false;
            cfg.seriesMaps = 1;
            cfg.seriesCount = Math.min(4, Math.max(1, parseInt(norm, 10) || 1));
        }
    }
    setSetupSeriesCount(v) {
        if (!this._arenaConfig) return;
        this.setSeriesChoice(v);
        this.saveSetup();
        // Also refresh the MCP prompts and hub registration with the new total.
        this.renderArenaSlots();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    // Keep each slot's chosen civilization across blocks. Slots set to 'random'
    // stay 'random' in the preview and draw fresh unused civilizations at runtime
    // whenever a new difficulty block starts in startNextSeriesMatch().
    static blockCivsFor(baseCivs, pass, seats) {
        const k = Math.max(1, Number(seats) || 2);
        const pool = UIManager.civIds();
        return Array.isArray(baseCivs) && baseCivs.length >= k
            ? baseCivs.slice(0, k)
            : pool.slice(0, k);
    }

    setupSlotCivs() {
        const seats = this.setupSlotCount();
        const slots = this._arenaConfig && Array.isArray(this._arenaConfig.slots) ? this._arenaConfig.slots : null;
        if (!slots || slots.length < seats) return null;
        const civs = slots.slice(0, seats).map(s => s && s.civ).filter(Boolean);
        return civs.length === seats ? civs : null;
    }

    setupSeriesSchedule(seed) {
        const seats = this.setupSlotCount(), m = this.seriesMode();
        const strat = this.isStratifiedSeries();
        const multiMap = strat || m === 'maps2' || m === 'maps3';
        const levels = ['easy', 'medium', 'hard'];
        const first = typeof getDifficulty === 'function' ? getDifficulty() : 'easy';
        const start = Math.max(0, levels.indexOf(first));
        const blockLevels = m === '2x2' ? [levels[start], levels[(start + 1) % 3]]
            : m === 'full' ? [levels[start], levels[(start + 1) % 3], levels[(start + 2) % 3]]
            : null;
        const baseCivs = strat ? this.setupSlotCivs() : null;
        return Array.from({ length: this.setupSeriesCount() }, (_, i) => {
            // A complete pass of the seats steps to the next difficulty block / seed.
            const pass = Math.floor(i / seats);
            const map = multiMap ? 1 + pass : 1;
            const difficulty = blockLevels ? blockLevels[pass % blockLevels.length] : first;
            const mapSeed = map === 1 || seed == null ? seed : seed + '-map' + map;
            const item = { round: i + 1, map, mapSeed, difficulty, rotation: i % seats };
            if (strat) item.civs = UIManager.blockCivsFor(baseCivs, pass, seats);
            return item;
        });
    }

    renderSeriesPlan() {
        const plan = document.getElementById('arenaSeriesPlan');
        if (!plan) return;
        const total = this.setupSeriesCount();
        plan.hidden = total < 2;
        const mode = this.seriesMode(), choice = this.seriesChoice();
        const full = mode === 'full', strat = this.isStratifiedSeries();
        const label = document.querySelector('label[for="setupDifficulty"]');
        if (label) {
            label.dataset.i18n = strat ? 'ar.seriesFirst' : 'ar.fDifficulty';
            label.textContent = t(label.dataset.i18n);
        }
        if (this._setupMode === 'campaign') return;
        const seats = this.setupSlotCount();
        const select = document.getElementById('setupSeriesCount');
        if (select) {
            const labels = {
                '1':    t('ar.series1'),
                'swap': t('ar.seriesSwap', { n: seats }),
                '2x2':  seats === 2 ? t('ar.series2x2', { n: seats * 2 }) : t('ar.series2x2N', { n: seats * 2 }),
                'full': seats === 2 ? t('ar.seriesFull2', { n: seats * 3 }) : t('ar.fullRotation', { n: seats * 3 })
            };
            for (const [val, lbl] of Object.entries(labels)) {
                const opt = select.querySelector(`option[value="${val}"]`);
                if (opt) { opt.textContent = lbl; opt.removeAttribute('title'); }
            }
            select.value = choice;
            // Native <select> popups ignore <option title> and show select/ancestor title
            // over every hovered item, so keep one clean 4-line legend on the field instead.
            select.removeAttribute('title');
            const field = select.closest && select.closest('.f-series');
            if (field) {
                field.title = [
                    `${labels['1']} — ${t('ar.series1Tip').replace(/^[^—]+—\s*/, '')}`,
                    `${labels['swap']} — ${t('ar.seriesSwapTip').replace(/^[^—]+—\s*/, '')}`,
                    `${labels['2x2']} — ${t('ar.series2x2Tip').replace(/^[^—]+—\s*/, '')}`,
                    `${labels['full']} — ${t('ar.seriesFullTip').replace(/^[^—]+—\s*/, '')}`
                ].join('\n');
            }
        }
        if (plan.hidden) return;
        const schedule = this.setupSeriesSchedule(this.setupSeed());
        const esc = s => this.escapeHtml(String(s));
        const civNames = this.civNames();
        const players = Array.from({ length: seats }, (_, i) => i);
        const blocks = new Map();
        for (const r of schedule) {
            const key = r.map + '/' + r.difficulty;
            if (!blocks.has(key)) blocks.set(key, []);
            blocks.get(key).push(r);
        }
        const rows = Array.from(blocks.values(), block => {
            const first = block[0], last = block[block.length - 1];
            const seed = first.mapSeed ?? t('ar.seriesAuto', { n: first.map });
            const paths = players.map(i =>
                `<td data-label="${esc(t('ar.seriesPlayer', { n: i + 1 }))}">${block.map(r => (i + r.rotation) % seats + 1).join(' → ')}</td>`);
            const terrain = { easy: 'summer', medium: 'winter', hard: 'desert' }[first.difficulty];
            const level = strat ? `<td class="series-level ${terrain}" data-label="${esc(t('ar.fDifficulty'))}">${esc(t('art.terrain.' + terrain))}</td>` : '';
            const civList = strat && Array.isArray(first.civs)
                ? `<td data-label="${esc(t('ar.seriesCivs'))}">${esc(first.civs.map(c => c === 'random' ? t('ar.civRandom') : (civNames[c] || c)).join(' / '))}</td>` : '';
            return `<tr><th scope="row" data-label="${esc(t('ar.fSeries'))}">${first.round}–${last.round}</th><td>${esc(seed)}</td>${level}${civList}${paths.join('')}</tr>`;
        });
        const balanced = total % seats === 0;
        plan.classList.toggle('is-partial', !balanced);
        const descKey = full ? 'ar.seriesFull' : strat ? 'ar.seriesStrat' : balanced ? 'ar.seriesEven' : 'ar.seriesPartial';
        plan.innerHTML = `<p><b>${esc(t('ar.seriesTotal', { n: total }))}</b> ${esc(t(descKey))}</p>
            <div class="series-plan-scroll"><table><thead><tr><th>${esc(t('ar.fSeries'))}</th><th>${esc(t('series.mapSeed'))}</th>${strat ? '<th>' + esc(t('ar.fDifficulty')) + '</th><th>' + esc(t('ar.seriesCivs')) + '</th>' : ''}
            ${players.map(i => `<th>${esc(t('ar.seriesPlayer', { n: i + 1 }))}</th>`).join('')}</tr></thead>
            <tbody>${rows.join('')}</tbody></table></div>`;
    }

    // Auto-save every completed arena match's transcript (.jsonl), enabled by default.
    autoSaveTranscriptsEnabled() {
        if (this._setupMode === 'campaign') return false;
        return !(this._arenaConfig && this._arenaConfig.autoSaveTranscripts === false);
    }
    setAutoSaveTranscripts(on) {
        if (!this._arenaConfig) return;
        this._arenaConfig.autoSaveTranscripts = !!on;
        this.saveSetup();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    // Opt-in post-match / post-series seat evaluation surveys (Q1 war-psych-v1 + Q2 war-ux-v1).
    // Strictly OFF by default so standard arena matches spend zero extra tokens or time.
    postMatchSurveyEnabled() {
        if (this._setupMode === 'campaign') return false;
        return !!(this._arenaConfig && this._arenaConfig.postMatchSurvey === true);
    }
    setPostMatchSurvey(on) {
        if (!this._arenaConfig) return;
        this._arenaConfig.postMatchSurvey = !!on;
        this.saveSetup();
        if (typeof this.msSyncSetupOptions === 'function') this.msSyncSetupOptions();
    }

    setCampaignPlayerCiv(v) { if (this._campaignConfig) { this._campaignConfig.playerCiv = v; this.saveSetup(); } }
    // Set the participant/opponent count for the active mode (clamped per mode).
    setSetupCount(v) {
        const campaign = this._setupMode === 'campaign';
        const n = campaign
            ? Math.min(5, Math.max(1, parseInt(v, 10) || 3))
            : Math.min(4, Math.max(2, parseInt(v, 10) || 4));
        if (campaign) this._campaignConfig.count = n; else this._arenaConfig.count = n;
        const sel = document.getElementById('setupCount');
        if (sel && sel.value !== String(n)) sel.value = String(n);
        this.saveSetup();
        this.renderArenaSlots();
    }

    // Active participant-slot array for the current setup mode.
    setupSlots() { return this._setupMode === 'campaign' ? this._campaignConfig.slots : this._arenaConfig.slots; }
    // How many of those slots are actually in play (Campaign `count` opponents,
    // Arena `count` participants — defaults to 4 if unset).
    setupSlotCount() { return this._setupMode === 'campaign' ? this._campaignConfig.count : (this._arenaConfig.count || 4); }

    saveSetup() { this.saveArenaConfig(); this.saveCampaignConfig(); }

    // The Benchmark page (js/bench-page.js, b1092), made on first use.
    benchPage() { return this._benchPage || (this._benchPage = new BenchPage(this)); }

    // Open the dedicated model-library page. It remembers the page it was opened from
    // and goes back there (b1098): the arena or campaign setup, or the Benchmark page.
    // `keepReturn` is for coming back INTO the library (the Benchmark page opened from
    // a library card returns here), which must not make the library return to itself.
    async showModelLibrary({ keepReturn = false } = {}) {
        if (!this._arenaConfig) this._arenaConfig = await this.loadArenaConfig();
        if (!keepReturn) {
            const from = document.querySelector('.screen.active');
            if (from && from.id !== 'modelLibraryScreen') this._libReturn = from.id;
        }
        this.showScreen('modelLibraryScreen');
        this.renderArenaLibrary();
    }
    leaveModelLibrary() {
        if (this._libReturn === 'benchScreen') this.benchPage().returnFromLibrary();
        else this.backToSetup();
    }

    // Reflect the model count on the arena setup screen's library summary.
    updateLibrarySummary() {
        const el = document.getElementById('libSummaryCount');
        if (el && this._arenaConfig) {
            const n = this._arenaConfig.models.length;
            el.textContent = t('ar.libCount', { n });
        }
        if (typeof this.msSyncNav === 'function') this.msSyncNav();
    }

    // Get default system prompt for Arena players
    // Canonical default LLM prompt: the single source of truth lives in
    // OpenAIAIManager.defaultSystemPrompt(), so the text shown and stored here is
    // exactly what the harness serves. Placeholders {{civilization}}, {{bonus}},
    // {{players}} and {{terrain}} are resolved per match when the prompt is built.
    getArenaDefaultPrompt() {
        return OpenAIAIManager.defaultSystemPrompt();
    }

    // ----------------------------------------------------------------
    // Arena model-library config
    // ----------------------------------------------------------------
    nextArenaModelId() { this._arenaModelSeq = (this._arenaModelSeq || 0) + 1; return this._arenaModelSeq; }
    // Gives the models their list ids for this session, and returns the way from the id
    // each was SAVED under to its new one. A seat names its model by id, the ids are list
    // positions counted anew on every load, and nothing led from the old ones to the new
    // (to b1281): after one model was deleted, every later one moved into the seat of the
    // model before it at the next reload. Seats set to D and C came back as B and D.
    rekeyArenaModels(models) {
        const was = new Map();
        models.forEach(m => {
            const saved = m.id;
            m.id = this.nextArenaModelId();
            if (saved != null && !was.has(saved)) was.set(saved, m.id);
            this.normalizeArenaModel(m);
        });
        return was;
    }
    // Which model a saved seat means: by the model's own uid where the seat carries one
    // (every save since b1282 writes it), else by the id it was saved under. A seat whose
    // model is gone is rule-based -- never the model that happens to stand in its place.
    resolveSlotControl(slot, models, was) {
        if (!slot || slot.control === 'ki' || slot.control == null) return 'ki';
        if (typeof slot.controlUid === 'string' && slot.controlUid) {
            const m = models.find(x => x.uid === slot.controlUid);
            return m ? m.id : 'ki';
        }
        return was && was.has(slot.control) ? was.get(slot.control) : 'ki';
    }
    // Written with every save: the uid of each seat's model beside its id.
    stampSlotUids(slots, models) {
        (slots || []).forEach(sl => {
            const m = sl.control === 'ki' ? null : (models || []).find(x => x.id === sl.control);
            if (m && m.uid) sl.controlUid = m.uid; else delete sl.controlUid;
        });
    }
    // `id` is a list position, re-keyed on every load; `uid` (b1092) is the entry's own,
    // kept with it for good, so what is recorded against a model -- its benchmark
    // results -- still finds it after the list changes or travels in an export.
    static newModelUid() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

    static get MODEL_COMPANIES() {
        return ['Anthropic', 'DeepSeek', 'Google', 'Meta', 'Mistral', 'OpenAI', 'Qwen', 'xAI', 'Zhipu / GLM', 'Independent (Derivative)', 'Agent Harnesses'];
    }
    static inferModelCompany(m) {
        if (!m) return 'Independent (Derivative)';
        if (m.company && String(m.company).trim()) return String(m.company).trim();
        if (m.provider === 'mcp') return 'Agent Harnesses';
        const s = `${m.model || ''} ${m.name || ''} ${m.endpoint || ''}`.toLowerCase();
        if (m.provider === 'anthropic' || /claude|anthropic/.test(s)) return 'Anthropic';
        if (/deepseek|r1\b|v3\b|v4\b/.test(s)) return 'DeepSeek';
        if (m.provider === 'google' || /gemini|gemma|google/.test(s)) return 'Google';
        if (/qwen|qwq/.test(s)) return 'Qwen';
        if (/llama|meta\b/.test(s)) return 'Meta';
        if (/mistral|mixtral|ministral|codestral|devstral|magistral/.test(s)) return 'Mistral';
        if (/glm|zhipu|chatglm/.test(s)) return 'Zhipu / GLM';
        if (/grok|\bxai\b/.test(s)) return 'xAI';
        if (/gpt-|o1\b|o3\b|o4\b|openai/.test(s)) return 'OpenAI';
        return 'Independent (Derivative)';
    }

    makeArenaModel(opts = {}) {
        return {
            id: this.nextArenaModelId(),
            uid: UIManager.newModelUid(),
            name: opts.name || '',
            company: opts.company || '',
            pinned: !!opts.pinned,
            endpoint: opts.endpoint || '',
            model: opts.model || '',
            modelVersion: opts.modelVersion || '',
            quantization: opts.quantization || '',
            provider: opts.provider || 'auto', // auto | openai | anthropic | ollama | google
            maxTokens: opts.maxTokens || '',   // '' = use the default (8192)
            // Sampling knobs. '' means "don't send it", so the provider's own default for
            // that model applies — which is NOT the same as sending a number that happens
            // to match it today. All three are left blank by default.
            // Parameters this endpoint has been observed to refuse (see noteModelRejection).
            rejectedParams: opts.rejectedParams || {},
            // Extended thinking. One field, read against the resolved provider: an effort
            // word for OpenAI, a token budget for Anthropic and Google, on/off for Ollama.
            // '' = don't ask for it at all.
            reasoning: opts.reasoning != null ? opts.reasoning : '',
            // Raw JSON merged into the request body. The escape hatch for whatever this
            // harness does not model — kept as the typed TEXT so an unfinished edit is
            // still there when you come back to it, and parsed on the way out.
            extraBody: opts.extraBody != null ? opts.extraBody : '',
            temperature: opts.temperature != null ? opts.temperature : '',
            topP: opts.topP != null ? opts.topP : '',
            topK: opts.topK != null ? opts.topK : '',
            // Extensions, not OpenAI parameters. Empty stays empty on purpose: an
            // endpoint that does not know them rejects the whole request, so they
            // travel only when someone deliberately fills them in.
            minP: opts.minP != null ? opts.minP : '',
            presencePenalty: opts.presencePenalty != null ? opts.presencePenalty : '',
            repetitionPenalty: opts.repetitionPenalty != null ? opts.repetitionPenalty : '',
            // Per-model context budget in tokens. Sizes the rolling chat history sent
            // each turn (bigger budget = longer memory for big-context models) and is
            // also used as Ollama's num_ctx. '' = default (65536). Lower = much faster.
            contextSize: opts.contextSize || '',
            // false = full multi-turn rolling history (Option C, cacheable, richer).
            // true  = minimize tokens: compact one-line move history (Option A).
            minimizeTokens: opts.minimizeTokens || false,
            toolFallback: opts.toolFallback || false,
            maxContext: opts.maxContext || null, // discovered model max (for the ↺ button/prefill)
            language: opts.language || 'en',   // language the model reasons/answers in (independent of GUI)
            availableModels: [],
            availableModelContext: {},          // model id -> context length, from the last test (runtime only)
            _status: null,
            _expanded: false,
            auth: { type: 'none', key: '', username: '', password: '', headers: [], accessToken: '', refreshToken: '', tokenExp: 0, authorizeUrl: '', tokenUrl: '', clientId: '', scope: '' }
        };
    }

    // A blank field means "do not send this parameter", which is different from sending
    // a number that matches the provider's current default. parseFloat rather than a
    // truthiness test because 0 is a legitimate value for temperature and top_p — "|| null"
    // would silently discard the most deliberate setting a user can pick. Out-of-range is
    // clamped, not dropped, so a typed 5 becomes the ceiling instead of vanishing.
    // What each difficulty actually changes, READ OFF the generator's own table rather
    // than restated here — a summary that is maintained by hand is a summary that ends up
    // lying, and this one would lie quietly. Ratios are against easy because that is what
    // a player compares; the scatter base cancels out, so only the multipliers are needed.
    // A resource with no entry (gold) is unchanged, which the row then says.
    // The select's value as it goes out: only what the dropdown offers is sent, so a
    // server that does not say gets nothing from here (b1030).
    selectReasoning(m) {
        return (m.reasoning == null || (this.thinkingFor(m) && !this.thinkingFor(m).source)) ? '' : String(m.reasoning);
    }
    // Parse the passthrough. Returns { value, error } — an object or null, plus a message
    // when the text is present and unusable, so the card can say so instead of the request
    // failing later for a reason that looks like the endpoint's fault.
    parseExtraBody(text) {
        const s = String(text == null ? '' : text).trim();
        if (!s) return { value: null, error: null };
        let v;
        try { v = JSON.parse(s); }
        catch (e) { return { value: null, error: t('ar.extraBodyBad') }; }
        if (!v || typeof v !== 'object' || Array.isArray(v)) return { value: null, error: t('ar.extraBodyNotObject') };
        const blocked = Object.keys(v).filter(k =>
            typeof OpenAIAIManager !== 'undefined' && OpenAIAIManager.EXTRA_BODY_PROTECTED.includes(k));
        if (blocked.length) return { value: null, error: t('ar.extraBodyProtected', { keys: blocked.join(', ') }) };
        return { value: v, error: null };
    }

    difficultyRows() {
        if (typeof DIFFICULTY_MODS === 'undefined') return [];
        const KEYS = ['food', 'wood', 'stone', 'gold'];
        const easy = DIFFICULTY_MODS.easy || {};
        const num = n => (Math.round(n * 1000) / 1000);
        return ['easy', 'medium', 'hard'].map(id => {
            const m = DIFFICULTY_MODS[id] || {};
            const parts = KEYS.map(k => {
                const base = easy[k] == null ? 1 : easy[k];
                const mine = m[k] == null ? 1 : m[k];
                const r = base ? mine / base : 1;
                return r === 1 ? null : `${t('resPlain.' + k)} ×${num(r)}`;
            }).filter(Boolean);
            return { id, name: t('ar.diffShort.' + id), parts };
        });
    }

    renderDifficultyTable() {
        const host = document.getElementById('setupDifficultyTable');
        if (!host) return;
        const cur = (typeof getDifficulty === 'function') ? getDifficulty() : 'easy';
        const rows = this.difficultyRows();
        if (!rows.length) { host.textContent = ''; return; }
        host.innerHTML = rows.map(r => {
            const what = r.parts.length ? r.parts.join(', ') : t('ar.diffBaseline');
            return `<div class="diff-row${r.id === cur ? ' is-current' : ''}">`
                 + `<b>${this.escapeHtml(r.name)}</b><span>${this.escapeHtml(what)}</span></div>`;
        }).join('') + `<div class="diff-note">${this.escapeHtml(t('ar.diffNote'))}</div>`;
    }

    numOrNull(v, lo, hi, intOnly) {
        if (v === '' || v == null) return null;
        let n = intOnly ? parseInt(v, 10) : parseFloat(v);
        if (!isFinite(n)) return null;
        n = Math.min(hi, Math.max(lo, n));
        return intOnly ? n : Math.round(n * 100) / 100;
    }

    // Called by the arena when an endpoint refuses a parameter mid-match. Stored on the
    // library entry so the card can say so, and so a later match does not spend a request
    // rediscovering it. Observed behaviour, not a guess from the model id — which is the
    // only sort of capability claim this file is willing to make.
    // What an endpoint told us about itself, kept on the library entry beside the
    // parameters it has refused. Same reasoning as noteModelRejection: an observation
    // that cost a round trip is worth more than the round trip, and rediscovering it
    // every match is how a cheap probe becomes an expensive one.
    //
    // Overwrites rather than merges. A rejection accumulates -- an endpoint that refused
    // top_k still refuses it -- but a capability report describes the server as it is
    // NOW, and a server whose model or flags changed must not carry its old answer
    // forward under a new configuration.
    noteModelCapabilities(libraryId, caps) {
        if (libraryId == null || !caps) return;
        // A probe that identified nothing is not a finding, it is a failed probe -- the
        // endpoint was down, or is a stack we do not know. Storing it would erase a good
        // answer from last week because the server happens to be off this minute.
        if (!caps.stack) return;
        const cfg = this._arenaConfig;
        const m = cfg && (cfg.models || []).find(x => x.id === libraryId);
        if (!m) return;
        m.capabilities = caps;
        this.saveArenaConfig();
        if (document.getElementById('modelLibraryList')) this.renderArenaLibrary();
    }

    // One line for the card: what this endpoint is, and the two things that decide
    // whether a seat will work at all -- can it call tools, and can its thinking be
    // steered. Silent when nothing was learned, so an unprobed or unknown endpoint
    // shows no worse than it did before there was a probe.
    capabilitySummary(m) {
        const c = m && m.capabilities;
        if (!c || !c.stack) return '';
        const bits = [c.stack];
        if (c.tools === false) bits.push('NO TOOL SUPPORT');
        else if (c.tools === true) bits.push('tools' + (c.parallelTools ? ' (parallel)' : ''));
        if (c.toolParser) bits.push(c.toolParser);
        if (c.reasoningControl === 'reasoning_effort') bits.push('thinking: graded');
        else if (c.reasoningControl === 'enable_thinking') bits.push('thinking: on/off only');
        else if (c.reasoningControl === 'think') bits.push('thinking: on/off only');
        if (c.contextLength) bits.push((c.contextLength / 1024).toFixed(0) + 'k ctx');
        return bits.join(' · ') + (c.note ? ' — ' + c.note : '');
    }

    noteModelRejection(libraryId, flags) {
        if (libraryId == null || !flags) return;
        const cfg = this._arenaConfig;
        const m = cfg && (cfg.models || []).find(x => x.id === libraryId);
        if (!m) return;
        m.rejectedParams = Object.assign({}, m.rejectedParams);
        let changed = false;
        Object.keys(flags).forEach(k => { if (!m.rejectedParams[k]) { m.rejectedParams[k] = true; changed = true; } });
        if (!changed) return;
        this.saveArenaConfig();
        if (document.getElementById('modelLibraryList')) this.renderArenaLibrary();
    }

    // EXPERIMENTAL — rolling inference. How many requests this model may keep in the
    // air at once. Clamped to 1..4 in one place so a hand-edited config, an old stored
    // entry and the picker cannot disagree; 1 is ordinary play and the default.
    laneCountOf(m) {
        const n = parseInt(m && m.lanes, 10);
        return (n >= 1 && n <= 4) ? n : 1;
    }

    normalizeArenaModel(m) {
        const def = this.makeArenaModel();
        m.availableModels = Array.isArray(m.availableModels) ? m.availableModels : [];
        if (typeof m.uid !== 'string' || !/^[a-z0-9]{6,24}$/.test(m.uid)) m.uid = UIManager.newModelUid();
        m.provider = m.provider || 'auto';
        m.language = (m.language && I18N[m.language]) ? m.language : 'en';
        // Older configs baked the auto "Unnamed model N" into the stored name in
        // whatever language was active. Strip those so the name is shown live in the
        // current GUI language (custom user names are kept).
        if (typeof m.name === 'string' && m.name.trim()) {
            const prefixes = Object.keys(I18N).map(l => I18N[l] && I18N[l]['ar.unnamed']).filter(Boolean);
            const baked = prefixes.some(p => new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\d*$').test(m.name.trim()));
            if (baked) m.name = '';
        }
        if (m.maxTokens == null) m.maxTokens = '';
        ['temperature', 'topP', 'topK', 'minP', 'presencePenalty', 'repetitionPenalty',
         'reasoning', 'extraBody', 'modelVersion', 'quantization', 'company'].forEach(k => { if (m[k] == null) m[k] = ''; });
        m.pinned = !!m.pinned;
        if (!m.rejectedParams || typeof m.rejectedParams !== 'object') m.rejectedParams = {};
        if (m.contextSize == null) m.contextSize = '';
        m.minimizeTokens = !!m.minimizeTokens;
        m.toolFallback = !!m.toolFallback;
        m.lanes = this.laneCountOf(m);
        if (m.maxContext == null) m.maxContext = null;
        m.availableModelContext = {}; // runtime-only; never trust stored values
        m.auth = Object.assign({}, def.auth, m.auth || {});
        delete m.auth.clientSecret;   // the client-credentials form left in b1024
        if (!Array.isArray(m.auth.headers)) m.auth.headers = [];
        // Runtime-only fields must never be restored from storage: a connection's
        // test result (the green ✓ / red ✗ badge) is meaningless across reloads, so
        // always start with a clean, untested status.
        m._status = null;
        m._expanded = false; // always start collapsed for a clean overview
        this.settleReasoning(m);
        return m;
    }

    async loadArenaConfig() {
        this._arenaModelSeq = 0;
        this._arenaIdWas = null;
        let cfg = null;
        try {
            const s = localStorage.getItem('arenaConfigV2');
            if (s) cfg = JSON.parse(s);
        } catch (e) {}

        if (!cfg || !Array.isArray(cfg.models)) {
            // First run: start with one empty model card ready to be configured.
            // Default Arena mode: single match, turn-based ON, 120s answer time, Lockstep OFF.
            const models = [this.makeArenaModel({})];
            cfg = {
                models,
                slots: UIManager.civIds().slice(0, 4).map((civ, i) => ({ civ, control: models[i] ? models[i].id : 'ki' })),
                prompt: this.getArenaDefaultPrompt(),
                turnBased: true,
                roundTimeoutSec: UIManager.ARENA_TIMEOUT_DEFAULT_SEC,
                lockstepSliceMs: null,
                seriesMode: '1',
                seriesMaps: 1,
                seriesCount: 1,
                seriesFull: false
            };
        } else {
            // Re-key ids deterministically and normalize; the way back is kept for the
            // seats below and for the campaign's opponents (loadCampaignConfig).
            this._arenaIdWas = this.rekeyArenaModels(cfg.models);
        }

        // Shared template saved under an older default: replace it with the
        // current canonical text. Keep the OLD stored template around so slot
        // prompts that are mere copies of it can be told apart from real edits.
        const oldTemplate = cfg.prompt;
        if (localStorage.getItem('arenaPromptVersion') !== this.ARENA_PROMPT_VERSION || !cfg.prompt) {
            cfg.prompt = this.getArenaDefaultPrompt();
        }

        // Always exactly 4 slots; remap controls onto valid model ids.
        const civs = UIManager.civIds().slice(0, 4);
        const ids = cfg.models.map(m => m.id);
        if (!Array.isArray(cfg.slots) || cfg.slots.length !== 4) {
            cfg.slots = civs.map((civ, i) => ({ civ, control: cfg.models[i] ? cfg.models[i].id : 'ki', prompt: null }));
        } else {
            cfg.slots.forEach((s, i) => {
                if (!s.civ) s.civ = civs[i];
                // The model this seat was saved with, wherever it stands in the list now.
                // (A first-run setup made above has no way back and keeps its ids.)
                if (this._arenaIdWas) s.control = this.resolveSlotControl(s, cfg.models, this._arenaIdWas);
                else if (s.control !== 'ki' && !ids.includes(s.control)) s.control = 'ki';
                // DERIVE-unless-edited: null means the slot follows the shared
                // template (always the current one). A stored prompt that merely
                // equals the template — including the OLD template it was copied
                // from before a version bump — is re-derived; real edits survive.
                if (typeof s.prompt !== 'string' || !s.prompt.trim() ||
                    s.prompt === cfg.prompt || s.prompt === oldTemplate) s.prompt = null;
            });
        }
        // Number of participants actually in play (2–4; the pool is always 4 slots).
        cfg.count = Math.min(4, Math.max(2, parseInt(cfg.count, 10) || 4));
        // Optional map seed (persisted with the config).
        cfg.seed = typeof cfg.seed === 'string' ? cfg.seed : '';
        // Always start participant slots collapsed (and diff panels closed) for a
        // clean overview on load.
        cfg.slots.forEach(s => { s._collapsed = true; s._diffOpen = false; });
        return cfg;
    }

    // A clean, serialisable copy of the catalogue (drops runtime-only fields like
    // cached tokens, test status and expand state). Real secrets ARE kept.
    serializeArenaConfig() {
        const clone = JSON.parse(JSON.stringify(this._arenaConfig));
        clone.models.forEach(m => { if (m.auth) { delete m.auth._token; delete m.auth._tokenExp; } m._status = null; delete m._expanded; delete m.availableModelContext; });
        this.stampSlotUids(clone.slots, clone.models);
        return clone;
    }

    saveArenaConfig() {
        if (!this._arenaConfig) return;
        try {
            localStorage.setItem('arenaConfigV2', JSON.stringify(this.serializeArenaConfig()));
            localStorage.setItem('arenaPromptVersion', this.ARENA_PROMPT_VERSION);
        } catch (e) {}
    }

    // Campaign config: the human's civ, opponent count (1–5) and a pool of 5
    // opponent slots (civ + control). Models and the prompt template are shared
    // with the Arena config, so only these campaign-specific fields are stored here.
    loadCampaignConfig() {
        let cc = null;
        try { const s = localStorage.getItem('campaignConfigV1'); if (s) cc = JSON.parse(s); } catch (e) {}
        const civs = ['greek', 'persian', 'yamato', 'egyptian', 'greek'];
        if (!cc || !Array.isArray(cc.slots)) {
            cc = { playerCiv: 'egyptian', count: 3, slots: civs.map(c => ({ civ: c, control: 'ki', prompt: null })) };
        }
        // Always keep a pool of exactly 5 slots so raising the count never adds blanks.
        while (cc.slots.length < 5) cc.slots.push({ civ: civs[cc.slots.length] || 'greek', control: 'ki', prompt: null });
        cc.slots = cc.slots.slice(0, 5);
        // DERIVE-unless-edited (mirrors loadArenaConfig): empty or template-equal
        // prompts become null so campaign opponents follow the current default too.
        const tmpl = (this._arenaConfig && this._arenaConfig.prompt) || this.getArenaDefaultPrompt();
        cc.slots.forEach(s => {
            if (typeof s.prompt !== 'string' || !s.prompt.trim() || s.prompt === tmpl) s.prompt = null;
            s._diffOpen = false; // diff panels always start closed
        });
        cc.playerCiv = cc.playerCiv || 'egyptian';
        cc.count = Math.min(5, Math.max(1, parseInt(cc.count, 10) || 3));
        cc.seed = typeof cc.seed === 'string' ? cc.seed : '';
        // The model each opponent was saved with, in the (shared) library as it is now.
        const lib = this._arenaConfig ? this._arenaConfig.models : [];
        cc.slots.forEach(s => {
            if (!s.civ) s.civ = 'greek';
            s.control = this.resolveSlotControl(s, lib, this._arenaIdWas);
            s._collapsed = true; // start collapsed for a clean overview
        });
        return cc;
    }

    saveCampaignConfig() {
        if (!this._campaignConfig) return;
        try {
            const clone = JSON.parse(JSON.stringify(this._campaignConfig));
            clone.slots.forEach(s => { delete s._collapsed; });
            this.stampSlotUids(clone.slots, this._arenaConfig ? this._arenaConfig.models : []);
            localStorage.setItem('campaignConfigV1', JSON.stringify(clone));
        } catch (e) {}
    }

    // True if any model carries a secret (key/password/token/client secret/header value).
    configHasSecrets() {
        const models = (this._arenaConfig && this._arenaConfig.models) || [];
        return models.some(m => {
            const a = m.auth || {};
            if ((a.key || a.password || a.accessToken || a.refreshToken || '').trim && (a.key || a.password || a.accessToken || a.refreshToken || '').trim()) return true;
            return Array.isArray(a.headers) && a.headers.some(h => h && (h.value || '').trim());
        });
    }

    // Export the whole catalogue (models + slots + prompt) to a downloaded JSON
    // file. The file contains API keys/passwords in plain text, so we warn first.
    exportModelCatalog() {
        if (!this._arenaConfig) return;
        const doExport = () => this._downloadCatalog();
        if (this.configHasSecrets()) {
            this.showConfirm(
                t('dlg.exportSecretsBody'),
                doExport,
                { title: t('dlg.exportTitle'), confirmLabel: t('dlg.exportConfirm'), cancelLabel: t('dlg.cancel') }
            );
        } else {
            doExport();
        }
    }

    _downloadCatalog() {
        try {
            const cfg = this.serializeArenaConfig();
            // rejectedParams is kept in localStorage on purpose — it saves a wasted
            // request every match — but it must NOT travel. It is an observation about
            // one endpoint on one machine, and "http://localhost:11434" in this catalogue
            // is a different server on yours. Shipping it would silently suppress
            // parameters that the recipient's endpoint accepts perfectly well, with only
            // a small tag to explain why. The settings a user CHOSE are exported; what
            // the harness merely learned is not.
            (cfg.models || []).forEach(m => { delete m.rejectedParams; });
            const payload = Object.assign({ app: 'When Agents Rule', kind: 'model-catalog', version: 2 }, cfg);
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'when-agents-rule-models.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.showInfoMessage(t('ar.exportDone'));
        } catch (e) {
            this.showErrorMessage(t('ar.exportFailed'));
        }
    }

    // Export a shareable copy with all API keys, passwords, tokens, header values, and MCP seat codes redacted.
    exportRedactedCatalog() {
        if (!this._arenaConfig) return;
        try {
            const cfg = this.serializeArenaConfig();
            (cfg.models || []).forEach(m => {
                delete m.rejectedParams;
                if (m.mcpToken) m.mcpToken = 'seat-redacted';
                if (m.auth) {
                    if (m.auth.key) m.auth.key = '';
                    if (m.auth.password) m.auth.password = '';
                    if (m.auth.accessToken) m.auth.accessToken = '';
                    if (m.auth.refreshToken) m.auth.refreshToken = '';
                    m.auth.tokenExp = 0;
                    if (Array.isArray(m.auth.headers)) {
                        m.auth.headers = m.auth.headers.map(h => ({ name: h.name || '', value: '' }));
                    }
                }
            });
            const payload = Object.assign({ app: 'When Agents Rule', kind: 'model-catalog', version: 2, redacted: true }, cfg);
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'when-agents-rule-models-redacted.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.showInfoMessage(t('ms.exportRedactedDone'));
        } catch (e) {
            this.showErrorMessage(t('ar.exportFailed'));
        }
    }

    // Open a file picker and load a catalogue JSON, replacing the current one.
    importModelCatalog() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.json';
        input.onchange = () => {
            const file = input.files && input.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => this._applyImportedCatalog(reader.result);
            reader.onerror = () => this.showErrorMessage(t('ar.importFailed'));
            reader.readAsText(file);
        };
        input.click();
    }

    _applyImportedCatalog(text) {
        let data;
        try { data = JSON.parse(text); } catch (e) { this.showErrorMessage(t('ar.importFailed')); return; }
        if (!data || !Array.isArray(data.models)) { this.showErrorMessage(t('ar.importInvalid')); return; }

        const apply = () => {
            // Re-key ids and normalise the imported models, then rebuild a valid config.
            this._arenaModelSeq = 0;
            const cfg = { models: data.models, slots: data.slots, prompt: data.prompt };
            const was = this.rekeyArenaModels(cfg.models);
            if (typeof cfg.prompt !== 'string' || !cfg.prompt.trim()) cfg.prompt = this.getArenaDefaultPrompt();
            const civs = UIManager.civIds().slice(0, 4);
            const ids = cfg.models.map(m => m.id);
            if (!Array.isArray(cfg.slots) || cfg.slots.length !== 4) {
                cfg.slots = civs.map((civ, i) => ({ civ, control: cfg.models[i] ? cfg.models[i].id : 'ki', prompt: null }));
            } else {
                cfg.slots.forEach((s, i) => {
                    if (!s.civ) s.civ = civs[i];
                    s.control = this.resolveSlotControl(s, cfg.models, was);
                    // DERIVE-unless-edited (mirrors loadArenaConfig): catalogues
                    // exported under the old copy-in model carry template copies —
                    // re-derive those; only genuine per-slot edits stay stored.
                    if (typeof s.prompt !== 'string' || !s.prompt.trim() ||
                        s.prompt === cfg.prompt || s.prompt === this.getArenaDefaultPrompt()) s.prompt = null;
                });
            }
            // The campaign's opponents name models of the library that is being replaced.
            // Each keeps its model if the imported catalogue holds it (by uid) and is
            // rule-based otherwise: its id would mean whatever now stands at that place.
            if (this._campaignConfig) {
                this.stampSlotUids(this._campaignConfig.slots, (this._arenaConfig && this._arenaConfig.models) || []);
                this._campaignConfig.slots.forEach(sl => { sl.control = sl.controlUid ? this.resolveSlotControl(sl, cfg.models, null) : 'ki'; });
            }
            this._arenaConfig = cfg;
            this._beforePreset = null;
            this.saveArenaConfig();
            this.saveCampaignConfig();
            this.renderArenaLibrary();
            this.renderArenaSlots();
            this.updateLibrarySummary();
            this.showInfoMessage(t('ar.importDone', { n: cfg.models.length }));
        };

        // Importing replaces the existing catalogue — confirm if there's anything to lose.
        const existing = (this._arenaConfig && this._arenaConfig.models) || [];
        if (existing.length) {
            this.showConfirm(
                t('dlg.importBody', { n: data.models.length }),
                apply,
                { title: t('dlg.importTitle'), confirmLabel: t('dlg.importConfirm'), cancelLabel: t('dlg.cancel') }
            );
        } else {
            apply();
        }
    }

    getArenaModel(id) { return (this._arenaConfig?.models || []).find(m => m.id === id); }

    // The label a model wears in the list. Shared with the sort, so the order you
    // see is the order of the text you see — deriving it twice is how a list ends
    // up sorted by something the reader cannot see.
    modelDisplayName(m, n) {
        return (m.name && m.name.trim()) ? m.name : `${t('ar.unnamed')} ${n || m.id}`;
    }

    // A VIEW setting, not a property of the catalog. It lives in its own storage key
    // rather than in _arenaConfig because the config is what export writes to a file:
    // a colleague importing your catalog should get your models, not your sort order.
    libSortMode() {
        try {
            const v = localStorage.getItem('libSort');
            if (v === 'company' || v === 'name' || v === 'added' || v === 'ready') return v;
            return 'company';
        } catch (e) { return 'company'; }
    }

    setLibSort(mode) {
        const clean = (mode === 'company' || mode === 'name' || mode === 'added' || mode === 'ready') ? mode : 'company';
        try { localStorage.setItem('libSort', clean); }
        catch (e) { /* private browsing: the choice still applies to this session */ }
        this.renderArenaLibrary();
        this.renderArenaSlots();   // the seat pickers follow the same order
    }

    // Hidden below two models: there is no order to choose between, and a control
    // that cannot change anything still asks to be understood.
    renderLibSortBar(count) {
        if (count < 2) return '';
        const mode = this.libSortMode();
        const btn = (key, label) => `<button class="lib-sort-btn${mode === key ? ' on' : ''}" `
            + `onclick="game.ui.setLibSort('${key}')">${this.escapeHtml(label)}</button>`;
        return `<span class="lib-sort-label">${this.escapeHtml(t('ar.sortBy'))}</span>`
             + btn('company', t('ms.sortCompany'))
             + btn('name', t('ar.sortName'))
             + btn('added', t('ar.sortAdded'))
             + btn('ready', t('ms.sortReady'));
    }

    orderedModels() {
        const rows = (this._arenaConfig.models || []).map((m, i) => ({ m, n: i + 1 }));
        const mode = this.libSortMode();
        const byName = (a, b) => this.modelDisplayName(a.m, a.n).localeCompare(
            this.modelDisplayName(b.m, b.n), undefined, { sensitivity: 'base', numeric: true });
        if (mode === 'name') {
            rows.sort(byName);
        } else if (mode === 'company') {
            rows.sort((a, b) => UIManager.inferModelCompany(a.m).localeCompare(UIManager.inferModelCompany(b.m), undefined, { sensitivity: 'base' }) || byName(a, b));
        } else if (mode === 'ready') {
            const rank = m => {
                if (m.provider === 'mcp') {
                    if (typeof WarMcpLink === 'function' && m.mcpToken) {
                        const st = WarMcpLink.shared(this.mcpHub ? this.mcpHub(m) : m.endpoint).status(m.mcpToken);
                        if (st.joined) return 0;
                        if (st.hub) return 1;
                    }
                    return 2;
                }
                if (m._check && m._check.ok) return 0;
                if (m._status && m._status.cls === 'ok') return 1;
                if (m._status && m._status.cls === 'err') return 3;
                return (m.endpoint && m.model) ? 2 : 4;
            };
            rows.sort((a, b) => (rank(a.m) - rank(b.m)) || byName(a, b));
        }
        return rows;
    }

    // --- Rendering ---
    renderArenaLibrary() {
        if (typeof this.msRenderArenaLibrary === 'function') return this.msRenderArenaLibrary();
        const list = document.getElementById('modelLibraryList');
        if (!list) return;
        // The way back names where it leads.
        const back = document.getElementById('libBackBtn');
        if (back) back.textContent = t(this._libReturn === 'benchScreen' ? 'ar.backToBench' : 'ar.backToArena');
        const picker = document.getElementById('libPresetPicker');
        if (picker) { picker.innerHTML = this.presetOptionsHtml(); picker.setAttribute('aria-label', t('ar.addPreset')); }
        const models = this._arenaConfig.models;
        const rows = this.orderedModels();
        const bar = document.getElementById('libSortBar');
        if (bar) bar.innerHTML = this.renderLibSortBar(models.length);
        list.innerHTML = rows.length
            ? rows.map(r => this.renderModelCard(r.m, r.n)).join('')
            : `<p class="lib-empty">${t('ar.libEmpty')}</p>`;
        // The hub hears the arena's MCP seats with their addresses as they are now: a new
        // address, or an entry just made an MCP seat, was listed only once the setup was
        // drawn again, and its harness's join was refused (asp67, 27 Oct, Antigravity).
        // Not during a match: its seats keep the addresses it started with.
        if (!(this.game && this.game.gameStarted) && typeof this.refreshSeatReadiness === 'function') this.refreshSeatReadiness();
    }

    // The card's way to this model's benchmark results: enabled once it has any (b1092).
    benchButton(m) {
        const n = typeof BenchPage === 'undefined' ? 0 : this.benchPage().countFor(m.uid);
        return `<button class="test-btn bench-lib-btn" ${n ? '' : 'disabled'} onclick="game.ui.benchPage().open({ history: ${this.jsArg(m.uid)} })"
            title="${this.escapeHtml(t(n ? 'bench.libTip' : 'bench.libNone'))}">${this.escapeHtml(t('bench.libBtn', { n }))}</button>`;
    }

    // The provider choices, shared by every card. "MCP seat": an agent harness plays the
    // seat over the local WAR MCP hub (js/mcp-ui.js, docs/MCP-ARENA.md).
    providerOptionsHtml(m) {
        const provSel = (v) => (m.provider || 'auto') === v ? 'selected' : '';
        return `
                    <option value="auto" ${provSel('auto')}>${t('ar.provAuto')}</option>
                    <option value="openai" ${provSel('openai')}>OpenAI-compatible (OpenAI, vLLM, LM Studio, LiteLLM, Groq, OpenRouter …)</option>
                    <option value="anthropic" ${provSel('anthropic')}>Anthropic (Claude)</option>
                    <option value="ollama" ${provSel('ollama')}>Ollama</option>
                    <option value="google" ${provSel('google')}>Google (Gemini)</option>
                    ${typeof this.renderMcpCard === 'function' ? `<option value="mcp" ${provSel('mcp')}>${t('ar.provMcp')}</option>` : ''}`;
    }

    renderModelCard(m, n) {
        // An MCP seat has its own card: no endpoint, sampling or thinking to set.
        if (m.provider === 'mcp' && typeof this.renderMcpCard === 'function') return this.renderMcpCard(m, n);
        const e = (s) => this.escapeHtml(s == null ? '' : String(s));
        // Default (unnamed) models show a LIVE translated fallback, never a baked-in
        // name, so the label follows the current GUI language.
        const displayName = this.modelDisplayName(m, n);
        const sel = (v) => m.auth.type === v ? 'selected' : '';
        const status = m._status ? `<span class="test-status ${m._status.cls}" id="modelStatus-${m.id}">${e(m._status.text)}</span>`
                                 : `<span class="test-status" id="modelStatus-${m.id}"></span>`;
        // What the endpoint said about itself when it was last tested. Empty until a
        // probe has run and empty for a stack we do not recognise, so a card is never
        // worse off than it was before this line existed. The two facts that earn the
        // space: whether tool calls work at all, and whether this model's thinking can
        // be dialled or only switched -- the second is the difference between tuning a
        // seat and discovering, slowly, that it has no knob.
        const capText = this.capabilitySummary(m);
        const capLine = capText ? `<div class="model-caps">${e(capText)}</div>` : '';
        // ONE control, not two. A <select> listing everything the endpoint returned
        // sat next to a free-text box for the same value -- and against OpenRouter that
        // select is several hundred entries, in whatever order the API answered, with no
        // way to filter and no way to type. Picking a model meant scrolling a wall of
        // ids looking for one you already knew the name of.
        //
        // A text input backed by a <datalist> does the whole job: typing filters on
        // SUBSTRING, so "qwen" finds "qwen/qwen3-max" where a native select's type-ahead
        // only ever matches from the first character -- which is useless when every id
        // begins with a vendor. Any id can still be typed by hand, which is what the
        // manual box was for, so nothing is lost by removing it.
        //
        // Stateless on purpose. renderModelCard rebuilds this HTML on every change, so a
        // custom dropdown widget would have its open state wiped mid-interaction; the
        // browser owns the popup here and survives the re-render.
        const modelIds = [...new Set(m.availableModels || [])]
            .sort((a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' }));
        // Held for the filter, so typing never re-reads the DOM or the config.
        (this._mdlIds || (this._mdlIds = {}))[m.id] = modelIds;
        // Say which of three situations this is: nothing discovered yet, a value that
        // came from the list, or one that did not. The last case used to be a "(manual)"
        // option appended to the select, and it is the one worth keeping -- a typo and a
        // deliberate Ollama tag look identical otherwise.
        const modelNote = !modelIds.length
            ? `<span class="mdl-note">${e(t('ar.modelLoadHint'))}</span>`
            : (m.model && !modelIds.includes(m.model)
                ? `<span class="mdl-note warn">${e(t('ar.modelNotListed'))}</span>`
                : `<span class="mdl-note">${e(t('ar.modelPickHint', { n: modelIds.length }))}</span>`);
        const langOpts = (window.I18N_LANGS || []).map(l => `<option value="${l.code}" ${(m.language || 'en') === l.code ? 'selected' : ''}>${e((window.I18N_MODEL_LANG_NAME || {})[l.code] || l.label)}</option>`).join('');
        const expanded = !!m._expanded;
        const badge = m._status ? `<span class="mc-status ${m._status.cls}" title="${e(m._status.text)}">${m._status.cls === 'ok' ? '✓' : (m._status.cls === 'err' ? '✗' : '⏳')}</span>` : '';
        const authLabels = { none: t('ar.authNone'), bearer: 'API key', header: 'Header', basic: 'Basic', oauth: 'OAuth2' };
        const provLabels = { auto: t('ar.provAuto'), openai: 'OpenAI', anthropic: 'Anthropic', ollama: 'Ollama', google: 'Google' };
        const provPlaceholders = {
            auto: 'https://api.example.com/v1',
            openai: 'https://api.openai.com/v1',
            anthropic: 'https://api.anthropic.com/v1',
            ollama: 'http://localhost:11434',
            google: 'https://generativelanguage.googleapis.com/v1beta'
        };
        const provSel = (v) => (m.provider || 'auto') === v ? 'selected' : '';
        // Show Ollama-specific server advice when this model talks to Ollama.
        const isOllama = (typeof OpenAIAIManager !== 'undefined') && OpenAIAIManager.resolveProvider(m) === 'ollama';
        // Show the value the endpoint would actually apply, per provider, instead of the
        // word "provider's". Where there is no single honest number (real OpenAI has no
        // top_k, Anthropic applies no top_p unless asked, Google's topK varies by model)
        // samplingDefaults returns null and the generic wording stands.
        const _defs = (typeof OpenAIAIManager !== 'undefined')
            ? OpenAIAIManager.samplingDefaults(OpenAIAIManager.resolveProvider(m))
            : { temperature: null, topP: null, topK: null };
        const defPh = {
            temperature: _defs.temperature != null ? _defs.temperature : t('ar.samplingDefault'),
            topP: _defs.topP != null ? _defs.topP : t('ar.samplingDefault'),
            topK: _defs.topK != null ? _defs.topK : t('ar.samplingDefault')
        };
        // What this endpoint has actually REFUSED in a past match. Observed, never
        // guessed from the model name — the only kind of capability claim worth showing.
        const rejected = (m.rejectedParams && typeof m.rejectedParams === 'object') ? m.rejectedParams : {};
        const REJ_LABEL = { omitTemperature: t('ar.fTemperature'), omitTopP: t('ar.fTopP'),
                            omitTopK: t('ar.fTopK'), omitReasoning: t('ar.fReasoning') };
        const rejectedTag = (flag) => rejected[flag]
            ? ` <span class="param-rejected" title="${this.escapeHtml(t('ar.paramRejectedTitle'))}">${t('ar.paramRejected')}</span>` : '';
        // Extended thinking looks different on every provider, so the control does too:
        // an effort word for OpenAI, a token budget for Anthropic and Google, on/off for
        // Ollama. Rendering the wrong one would invite a value the endpoint cannot use.
        const _prov = (typeof OpenAIAIManager !== 'undefined') ? OpenAIAIManager.resolveProvider(m) : 'openai';
        const _setF = `game.ui.setModelField(${m.id},'reasoning',this.value)`;
        const _opt = (v, label, sel) => `<option value="${v}" ${String(sel) === String(v) ? 'selected' : ''}>${label}</option>`;
        let reasoningControl, reasoningHintKey, reasoningHintVars = {};
        // What the server reported for THIS model (b1028); a different model or address
        // means it has not been asked yet, and the old control stands until it is.
        const th = this.thinkingFor(m);
        // A budget reads as tokens; Google's -1 lets the model decide.
        const _lvl = v => /^-1$/.test(v) ? t('ar.thinkAuto') : /^\d+$/.test(v) ? t('ar.thinkTokens', { n: v }) : v;
        if (th) {
            if (!th.source || th.unsupported) {
                // Disabled and saying so (asp67, b1030). Nothing is sent from here: a
                // value set before is moved to the extra request body (settleReasoning).
                reasoningHintKey = !th.source ? 'ar.thinkNotProvidedHint' : 'ar.thinkNoneHint';
                reasoningHintVars = { src: th.source };
                reasoningControl = `<select disabled><option>${t('ar.thinkNotSupported')}</option></select>`;
            } else {
                reasoningHintKey = th.send === 'anthropic' ? 'ar.reasoningHintAnthropic' : th.send === 'google' ? 'ar.reasoningHintGoogle' : 'ar.thinkFromHint';
                reasoningHintVars = { src: th.source };
                const def = th.def ? t('ar.thinkDefault', { v: _lvl(th.def) }) : t('ar.reasoningOff');
                // A budget typed before the dropdown existed stays one of its choices.
                const offValue = th.canOff ? (th.send === 'google' ? '0' : 'off') : null;
                const levels = th.levels.concat(m.reasoning && /^-?\d+$/.test(m.reasoning) && !th.levels.includes(String(m.reasoning))
                    && String(m.reasoning) !== offValue ? [String(m.reasoning)] : []);
                reasoningControl = `<select onchange="${_setF}">${_opt('', e(def), m.reasoning)}${
                    levels.map(v => _opt(e(v), e(_lvl(v)), m.reasoning)).join('')}${
                    th.canOn ? _opt('on', t('ar.reasoningOn'), m.reasoning) : ''}${offValue ? _opt(offValue, t('ar.reasoningNo'), m.reasoning) : ''}</select>`;
            }
        } else if (_prov === 'openai') {
            reasoningHintKey = 'ar.reasoningHintOpenai';
            // Both dialects on one control: the effort words reach OpenAI's own reasoning
            // models, on/off reaches a Qwen behind vLLM or SGLang. Which one is sent
            // follows from which value is picked.
            reasoningControl = `<select onchange="${_setF}">${_opt('', t('ar.reasoningOff'), m.reasoning)}${
                OpenAIAIManager.REASONING_EFFORTS.map(v => _opt(v, v, m.reasoning)).join('')}${
                _opt('on', t('ar.thinkOn'), m.reasoning)}${_opt('off', t('ar.thinkOff'), m.reasoning)}</select>`;
        } else if (_prov === 'ollama') {
            reasoningHintKey = 'ar.reasoningHintOllama';
            reasoningControl = `<select onchange="${_setF}">${_opt('', t('ar.reasoningOff'), m.reasoning)}${
                _opt('on', t('ar.reasoningOn'), m.reasoning)}${_opt('off', t('ar.reasoningNo'), m.reasoning)}</select>`;
        }
        // Two Anthropic rules that a request cannot satisfy silently. Said here, on the
        // card, rather than discovered as a 400 mid-match — or worse, as a temperature
        // that appears to be set and is not.
        const extraBodyErr = this.parseExtraBody(m.extraBody).error;
        const _cap = parseInt(m.maxTokens, 10) || 8192;
        const _budget = parseInt(m.reasoning, 10);
        const _warn = [];
        if (_prov === 'anthropic' && isFinite(_budget) && _budget > 0) {
            if (typeof OpenAIAIManager !== 'undefined'
                && OpenAIAIManager.anthropicThinkingBudget(Math.max(1024, _budget), _cap) == null) {
                _warn.push(t('ar.thinkNeedsHeadroom', { cap: _cap, min: 1024 }));
            } else if (m.temperature !== '' || m.topP !== '' || m.topK !== '') {
                _warn.push(t('ar.thinkOverridesSampling'));
            }
        }
        const thinkingConflicts = _warn.length
            ? `<p class="auth-hint think-conflict">${_warn.map(w => this.escapeHtml(w)).join(' ')}</p>` : '';
        const rejectedNames = Object.keys(rejected).filter(k => REJ_LABEL[k]).map(k => REJ_LABEL[k]);
        const rejectedNote = rejectedNames.length
            ? `<p class="auth-hint param-rejected-note">${this.escapeHtml(t('ar.paramRejectedNote', { list: rejectedNames.join(', ') }))}</p>`
            : '';
        const epPlaceholder = provPlaceholders[m.provider || 'auto'] || provPlaceholders.auto;
        const sub = e(m.model || m.endpoint || t('ar.notConfigured'));
        const advanced = this._modelAdvanced || (this._modelAdvanced = new Map());
        const advancedOpen = advanced.has(m.id) ? advanced.get(m.id)
            : !!(extraBodyErr || rejectedNames.length);
        return `
        <div class="model-card ${expanded ? 'expanded' : 'collapsed'}">
            <div class="model-card-header">
                <button type="button" class="model-card-toggle" id="modelToggle-${m.id}"
                    aria-expanded="${expanded}" aria-controls="modelBody-${m.id}"
                    onclick="game.ui.toggleArenaModel(${m.id})">
                <span class="mc-toggle">▶</span>
                <span class="mc-name">${e(displayName)}</span>
                <span class="mc-sub">${sub}</span>
                <span class="mc-auth">${provLabels[m.provider || 'auto']}</span>
                <span class="mc-auth">${authLabels[m.auth.type] || ''}</span>
                ${badge}
                </button>
                <button class="model-remove" title="${t('ar.removeModel')}" onclick="event.stopPropagation(); game.ui.removeArenaModel(${m.id})">✕</button>
            </div>
            <div class="model-card-body" id="modelBody-${m.id}">
            <section class="model-section" aria-labelledby="modelConnection-${m.id}">
            <h3 id="modelConnection-${m.id}">${t('view.connection')}</h3>
            <div class="model-card-top">
                <div class="arena-field"><label>${t('ar.fName')}</label>
                    <input type="text" value="${e(m.name)}" oninput="game.ui.setModelField(${m.id},'name',this.value)" placeholder="${t('ar.fNamePh')}"></div>
                <div class="arena-field" style="flex:2"><label>${t('ar.fEndpoint')}</label>
                    <input type="text" value="${e(m.endpoint)}" oninput="game.ui.setModelField(${m.id},'endpoint',this.value)" placeholder="${epPlaceholder}"></div>
            </div>
            <div class="arena-field"><label>${t('ar.fProvider')}</label>
                <select onchange="game.ui.setModelProvider(${m.id}, this.value)">${this.providerOptionsHtml(m)}</select>
            </div>
            <div class="arena-field"><label>${t('ar.fAuth')}</label>
                <select onchange="game.ui.setAuthType(${m.id}, this.value)">
                    <option value="none" ${sel('none')}>${t('ar.authNone')}</option>
                    <option value="bearer" ${sel('bearer')}>${t('ar.authBearer')}</option>
                    <option value="header" ${sel('header')}>${t('ar.authHeader')}</option>
                    <option value="basic" ${sel('basic')}>${t('ar.authBasic')}</option>
                    <option value="oauth" ${sel('oauth')}>${t('ar.authOauth')}</option>
                </select>
            </div>
            ${this.renderAuthFields(m)}
            <div class="model-test-row">
                <button class="test-btn" onclick="game.ui.testArenaModel(${m.id})">${t('ar.test')}</button>
                <button class="test-btn" onclick="game.ui.checkArenaModel(${m.id})" title="${e(t('ar.checkTip'))}">${t('ar.check')}</button>
                ${this.benchButton(m)}
                ${status}
            </div>
            ${capLine}
            </section>
            <section class="model-section" aria-labelledby="modelBudgets-${m.id}">
            <h3 id="modelBudgets-${m.id}">${t('view.budgets')}</h3>
            <div class="model-select-row">
                <div class="arena-field" style="flex:1 1 340px"><label>${t('ar.fModelSelect')}${modelNote}</label>
                    <div class="mdl-combo">
                        <input type="text" class="mdl-input" id="mdlIn-${m.id}" value="${e(m.model)}"
                            placeholder="model-id" autocomplete="off" spellcheck="false"
                            oninput="game.ui.mdlType(${m.id}, this.value)"
                            onfocus="game.ui.mdlShow(${m.id})"
                            onkeydown="game.ui.mdlKey(event, ${m.id})">
                        <button type="button" class="mdl-caret" tabindex="-1"
                            onclick="game.ui.mdlToggle(${m.id})">▾</button>
                        <div class="mdl-pop" id="mdlPop-${m.id}" hidden></div>
                    </div></div>
                <div class="arena-field" style="flex:0 0 150px"><label>${t('ar.fMaxTokens')}</label>
                    <input type="number" min="64" step="64" value="${e(m.maxTokens)}" oninput="game.ui.setModelField(${m.id},'maxTokens',this.value)" placeholder="8192"></div>
                <div class="arena-field" style="flex:0 0 210px"><label>${t('ar.fContextBudget')}</label>
                    <div class="ctx-budget-row">
                        <input type="number" min="512" step="512" value="${e(m.contextSize)}" oninput="game.ui.setModelField(${m.id},'contextSize',this.value)" placeholder="65536">
                        <button class="ctx-max-btn" title="${t('ar.ctxMaxTitle')}" onclick="game.ui.resetModelContextToMax(${m.id})">${t('ar.ctxMax')}</button>
                    </div></div>
                <div class="arena-field" style="flex:0 0 170px"><label>${t('ar.fModelLang')}</label>
                    <select onchange="game.ui.setModelField(${m.id},'language',this.value)">${langOpts}</select></div>
            </div>
            <div class="model-select-row sampling-row">
                <div class="arena-field" style="flex:0 0 230px"><label>${t('ar.fReasoning')}${rejectedTag('omitReasoning')}</label>
                    ${reasoningControl}</div>
                <div class="arena-field" style="flex:0 1 190px"><label>${t('ar.fModelVersion')}</label>
                    <input type="text" value="${e(m.modelVersion)}" oninput="game.ui.setModelField(${m.id},'modelVersion',this.value)" placeholder="${e(t('ar.fModelVersionPh'))}" spellcheck="false"></div>
                <div class="arena-field" style="flex:1 1 230px"><label>${t('ar.fQuantization')}</label>
                    <input type="text" list="warQuantPresets" value="${e(m.quantization)}" oninput="game.ui.setModelField(${m.id},'quantization',this.value)" placeholder="${e(t('ar.fQuantizationPh'))}" spellcheck="false"></div>
            </div>
            <p class="auth-hint">${t('ar.modelSpecHint')}</p>
            <p class="auth-hint">${t(reasoningHintKey, reasoningHintVars)}</p>
            ${thinkingConflicts}
            <p class="auth-hint">${t('ar.maxTokensHint')}</p>
            <p class="auth-hint">${t('ar.contextBudgetHint')}</p>
            <label class="ctx-mini-toggle"><input type="checkbox" ${m.minimizeTokens ? 'checked' : ''} onchange="game.ui.setModelBool(${m.id},'minimizeTokens',this.checked)"> ${t('ar.minimizeTokens')}</label>
            <p class="auth-hint">${t('ar.minimizeTokensHint')}</p>
            <p class="auth-hint">${t('ar.modelLangHint')}</p>
            </section>
            <details class="model-advanced" ${advancedOpen ? 'open' : ''}
                ontoggle="if(this.isConnected) game.ui.setModelAdvanced(${m.id},this.open)">
            <summary>${t('view.advanced')}</summary>
            <div class="model-section">
            <div class="model-select-row sampling-row">
                <div class="arena-field" style="flex:0 0 150px"><label>${t('ar.fTemperature')}${rejectedTag('omitTemperature')}</label>
                    <input type="number" min="0" max="2" step="0.05" value="${e(m.temperature)}" oninput="game.ui.setModelField(${m.id},'temperature',this.value)" placeholder="${e(defPh.temperature)}"></div>
                <div class="arena-field" style="flex:0 0 150px"><label>${t('ar.fTopP')}${rejectedTag('omitTopP')}</label>
                    <input type="number" min="0" max="1" step="0.05" value="${e(m.topP)}" oninput="game.ui.setModelField(${m.id},'topP',this.value)" placeholder="${e(defPh.topP)}"></div>
                <div class="arena-field" style="flex:0 0 150px"><label>${t('ar.fTopK')}${rejectedTag('omitTopK')}</label>
                    <input type="number" min="1" step="1" value="${e(m.topK)}" oninput="game.ui.setModelField(${m.id},'topK',this.value)" placeholder="${e(defPh.topK)}"></div>
            </div>
            <div class="model-select-row sampling-row">
                <div class="arena-field" style="flex:0 0 150px"><label>${t('ar.fMinP')}${rejectedTag('omitMinP')}</label>
                    <input type="number" min="0" max="1" step="0.01" value="${e(m.minP)}" oninput="game.ui.setModelField(${m.id},'minP',this.value)" placeholder="${e(t('ar.samplingDefault'))}"></div>
                <div class="arena-field" style="flex:0 0 150px"><label>${t('ar.fPresencePenalty')}${rejectedTag('omitPresencePenalty')}</label>
                    <input type="number" min="-2" max="2" step="0.1" value="${e(m.presencePenalty)}" oninput="game.ui.setModelField(${m.id},'presencePenalty',this.value)" placeholder="${e(t('ar.samplingDefault'))}"></div>
                <div class="arena-field" style="flex:0 0 150px"><label>${t('ar.fRepetitionPenalty')}${rejectedTag('omitRepetitionPenalty')}</label>
                    <input type="number" min="0" max="2" step="0.05" value="${e(m.repetitionPenalty)}" oninput="game.ui.setModelField(${m.id},'repetitionPenalty',this.value)" placeholder="${e(t('ar.samplingDefault'))}"></div>
            </div>
            <p class="auth-hint">${t('ar.samplingHint')}</p>
            <p class="auth-hint">${t('ar.samplingExtraHint')}</p>
            ${rejectedNote}
            <div class="model-select-row"><div class="arena-field">
                <label class="extra-body-label">${t('ar.fExtraBody')}
                    <select class="extra-body-presets" onchange="game.ui.pickExtraBodyPreset(${m.id}, this.value); this.value=''">
                        <option value="">${t('ar.extraBodyPresets')}</option>
                        ${UIManager.EXTRA_BODY_PRESETS.map((p, i) => `<option value="${i}">${e(p)}</option>`).join('')}
                    </select></label>
                <textarea class="extra-body${extraBodyErr ? ' is-bad' : ''}" rows="2" spellcheck="false"
                    oninput="game.ui.setModelField(${m.id},'extraBody',this.value)"
                    placeholder='{"chat_template_kwargs": {"enable_thinking": true}}'>${e(m.extraBody)}</textarea>
            </div></div>
            <p class="auth-hint${extraBodyErr ? ' extra-body-err' : ''}">${extraBodyErr ? this.escapeHtml(extraBodyErr) : t('ar.extraBodyHint')}</p>
            <label class="ctx-mini-toggle"><input type="checkbox" ${m.toolFallback ? 'checked' : ''} onchange="game.ui.setModelBool(${m.id},'toolFallback',this.checked)"> ${t('ar.toolFallback')}</label>
            <p class="auth-hint">${t('ar.toolFallbackHint')}</p>
            <div class="model-select-row"><div class="arena-field">
                <label>${t('ar.fLanes')} <span class="xp-tag">${t('ar.experimental')}</span></label>
                <select onchange="game.ui.setModelLanes(${m.id},this.value)">
                    ${[1, 2, 3, 4].map(n => `<option value="${n}"${this.laneCountOf(m) === n ? ' selected' : ''}>${n === 1 ? t('ar.lanesOff') : t('ar.lanesN').replace('{n}', n)}</option>`).join('')}
                </select>
            </div></div>
            <p class="auth-hint">${t('ar.lanesHint')}</p>
            ${this.laneCountOf(m) > 1 ? `<p class="auth-hint lanes-warn">${t('ar.lanesWarn')}</p>` : ''}
            ${isOllama ? `<p class="auth-hint ollama-hint">${t('ar.ollamaHint')}</p>` : ''}
            </div></details>
            </div>
        </div>`;
    }

    renderAuthFields(m) {
        const e = (s) => this.escapeHtml(s == null ? '' : String(s));
        const a = m.auth;
        if (a.type === 'none') return `<p class="auth-hint">${t('ar.authNoneHint')}</p>`;
        if (a.type === 'bearer') {
            return `<div class="arena-field"><label>${t('ar.fKey')}</label>
                <input type="text" class="secret-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${e(a.key)}" oninput="game.ui.setAuthField(${m.id},'key',this.value)" placeholder="sk-…"></div>`;
        }
        if (a.type === 'basic') {
            return `<div class="auth-grid">
                <div class="arena-field"><label>${t('ar.fUser')}</label>
                    <input type="text" value="${e(a.username)}" oninput="game.ui.setAuthField(${m.id},'username',this.value)"></div>
                <div class="arena-field"><label>${t('ar.fPass')}</label>
                    <input type="text" class="secret-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${e(a.password)}" oninput="game.ui.setAuthField(${m.id},'password',this.value)"></div>
            </div>`;
        }
        if (a.type === 'header') {
            const rows = (a.headers.length ? a.headers : [{ name: '', value: '' }]).map((h, idx) => `
                <div class="header-row">
                    <input type="text" value="${e(h.name)}" oninput="game.ui.setAuthHeaderField(${m.id},${idx},'name',this.value)" placeholder="${t('ar.fHeaderName')}">
                    <input type="text" class="secret-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${e(h.value)}" oninput="game.ui.setAuthHeaderField(${m.id},${idx},'value',this.value)" placeholder="${t('ar.fHeaderVal')}">
                    <button class="hr-del" title="${t('ar.removeModel')}" onclick="game.ui.removeAuthHeader(${m.id},${idx})">✕</button>
                </div>`).join('');
            return `<div class="arena-field"><label>${t('ar.fHeaders')}</label>
                <div class="header-rows">${rows}</div>
                <button class="hdr-add-btn" onclick="game.ui.addAuthHeader(${m.id})" style="margin-top:8px">${t('ar.addHeader')}</button>
            </div>`;
        }
        if (a.type === 'oauth') {
            // A button, not credentials (b1024). OpenRouter needs nothing else; any other
            // server needs the three values its admin hands out, and to know our callback.
            const openRouter = OpenAIAIManager.isOpenRouter(m.endpoint);
            const session = a.accessToken
                ? `<span class="test-status ok">${t('ar.oauthLoggedIn')}</span> <button class="test-btn" onclick="game.ui.oauthLogout(${m.id})">${t('ar.oauthLogout')}</button>`
                : `<button class="test-btn oauth-login" onclick="game.ui.oauthLogin(${m.id})">${t(openRouter ? 'ar.oauthLoginOR' : 'ar.oauthLogin')}</button>`;
            // Which login server (b1025): a known one fills in what it needs by itself.
            const server = `<div class="arena-field"><label>${t('ar.oauthServer')}</label>
                <select onchange="game.ui.setOAuthServer(${m.id}, this.value)">
                    <option value="openrouter" ${openRouter ? 'selected' : ''}>OpenRouter</option>
                    <option value="other" ${openRouter ? '' : 'selected'}>${t('ar.oauthOther')}</option>
                </select></div>`;
            if (openRouter) return `${server}<p class="auth-hint">${t('ar.oauthHintOR')}</p><div class="model-test-row">${session}</div>`;
            return `${server}<p class="auth-hint">${t('ar.oauthHint')}</p>
            <div class="auth-grid">
                <div class="arena-field full"><label>${t('ar.fAuthorizeUrl')}</label>
                    <input type="text" value="${e(a.authorizeUrl)}" oninput="game.ui.setAuthField(${m.id},'authorizeUrl',this.value)" placeholder="https://auth.example.com/oauth/authorize"></div>
                <div class="arena-field full"><label>${t('ar.fTokenUrl')}</label>
                    <input type="text" value="${e(a.tokenUrl)}" oninput="game.ui.setAuthField(${m.id},'tokenUrl',this.value)" placeholder="https://auth.example.com/oauth/token"></div>
                <div class="arena-field"><label>${t('ar.fClientId')}</label>
                    <input type="text" value="${e(a.clientId)}" oninput="game.ui.setAuthField(${m.id},'clientId',this.value)"></div>
                <div class="arena-field"><label>${t('ar.fScope')}</label>
                    <input type="text" value="${e(a.scope)}" oninput="game.ui.setAuthField(${m.id},'scope',this.value)"></div>
                <div class="arena-field full"><label>${t('ar.oauthCallback')}</label>
                    <input type="text" readonly value="${e(OpenAIAIManager.oauthCallbackUrl())}" onclick="this.select()"></div>
            </div>
            <div class="model-test-row">${session}</div>`;
        }
        return '';
    }

    renderArenaSlots() {
        if (typeof this.msRenderArenaSlots === 'function') return this.msRenderArenaSlots();
        this.renderSeriesPlan();
        const list = document.getElementById('arenaSlotsList');
        if (!list) return;
        const civNames = this.civNames();
        const civColor = this.civColors();
        const e = (s) => this.escapeHtml(s == null ? '' : String(s));
        // Same order as the library, and the same labels: modelDisplayName was the
        // third copy of "name, or 'Unnamed N'" in this file, and three copies of one
        // rule is how two of them come to disagree.
        const modelRows = this.orderedModels();
        const campaign = this._setupMode === 'campaign';
        const slotTitle = (i) => campaign ? t('cmp.opp', { n: i + 1 }) : t('ar.slot', { n: i + 1 });
        list.innerHTML = this.setupSlots().slice(0, this.setupSlotCount()).map((slot, i) => {
            // "Random" (asp67, 28 Oct): drawn anew when the match starts (resolveRandomCivs).
            const civOpts = `<option value="random" ${slot.civ === 'random' ? 'selected' : ''}>🎲 ${e(t('ar.civRandom'))}</option>`
                + Object.keys(civNames).map(c => `<option value="${c}" ${slot.civ === c ? 'selected' : ''}>${civNames[c]}</option>`).join('');
            const modelOpts = modelRows.map(({ m: mm, n: mn }) => `<option value="${mm.id}" ${slot.control === mm.id ? 'selected' : ''}>${e(this.modelDisplayName(mm, mn))}</option>`).join('');
            const isLLM = slot.control !== 'ki';
            const promptBlock = isLLM ? `
                <div class="arena-field slot-prompt">
                    <label>${t('ar.slotPrompt')}</label>
                    <textarea id="slotPromptTa${i}" rows="6" class="arena-prompt-textarea" oninput="game.ui.setSlotPrompt(${i}, this.value)" placeholder="System prompt …">${e(slot.prompt != null ? slot.prompt : (this._arenaConfig.prompt || ''))}</textarea>
                    <div class="slot-prompt-btns">
                        <button class="hdr-add-btn" onclick="game.ui.resetSlotPrompt(${i})">${t('ar.slotPromptReset')}</button>
                        <button class="hdr-add-btn" id="slotDiffBtn${i}" style="${slot.prompt != null ? '' : 'display:none'}" onclick="game.ui.toggleSlotDiff(${i})">${slot._diffOpen ? t('ar.slotDiffHide') : t('ar.slotDiffShow')}</button>
                    </div>
                    ${(slot._diffOpen && slot.prompt != null) ? `<div class="slot-diff" id="slotDiff${i}">${this.renderSlotDiffHtml(slot)}</div>` : ''}
                </div>` : '';
            const collapsed = slot._collapsed !== false; // default collapsed
            // Compact summary shown on the collapsed header: civ + who controls it.
            // modelDisplayName, so the collapsed seat header carries the SAME label as
            // the dropdown below it and the library behind it. It used to print a bare
            // "Unnamed model" with no ordinal, which meant three seats driven by three
            // different unconfigured models all read identically — on the one screen
            // whose job is to tell you who is playing what.
            const ctrlRow = isLLM ? modelRows.find(r => r.m.id === slot.control) : null;
            const ctrlName = ctrlRow ? this.modelDisplayName(ctrlRow.m, ctrlRow.n) : this.ruleBasedName(campaign ? 'standard' : slot.profile);
            // The effort the seat will play at, as the lineup card will show it (b1358).
            const ctrlEffort = ctrlRow ? this.shownReasoning(this.selectReasoning(ctrlRow.m), ctrlRow.m.extraBody) : null;
            // Arena only: which anchor style the rule-based seat plays. Campaign keeps the
            // classic opponent until an opponent-strength choice is decided for it.
            const profile = this.profileId(slot.profile);
            const styleField = (!isLLM && !campaign) ? `
                        <div class="arena-field"><label>${t('ar.fStyle')}</label>
                            <select onchange="game.ui.setSlotProfile(${i}, this.value)" title="${e(t('ar.styleNote'))}">${(typeof AIManager !== 'undefined' ? AIManager.profileIds() : ['standard']).map(id =>
                                `<option value="${id}" ${profile === id ? 'selected' : ''} title="${e(t('ar.styleHint.' + id))}">${e(t('ar.style.' + id))}</option>`).join('')}</select>
                            <p class="arena-hint slot-style-hint">${e(t('ar.styleHint.' + profile))}</p></div>` : '';
            const body = `
                <div class="arena-slot-body">
                    <div class="arena-field-row">
                        <div class="arena-field"><label>${t('ar.fCiv')}</label>
                            <select onchange="game.ui.setSlotCiv(${i}, this.value)">${civOpts}</select></div>
                        <div class="arena-field"><label>${t('ar.fControl')}</label>
                            <select onchange="game.ui.setSlotControl(${i}, this.value)">
                                <option value="ki" ${slot.control === 'ki' ? 'selected' : ''}>${t('ar.controlKi')}</option>
                                ${modelOpts}
                            </select></div>${styleField}
                    </div>
                    ${promptBlock}
                </div>`;
            // Seat → team badge: arena slots are seats 0-3; campaign opponents
            // start at seat 1 (the human is seat 0, shown next to the civ picker).
            const seat = campaign ? i + 1 : i;
            return `
            <div class="arena-slot ${collapsed ? 'collapsed' : 'expanded'}${isLLM ? ' has-prompt' : ''}" style="--civ:${civColor[slot.civ] || '#888'}">
                <div class="arena-slot-head" onclick="game.ui.toggleArenaSlot(${i})">
                    <span class="arena-slot-caret">▶</span>
                    ${this.teamDotHtml(seat, 12)}
                    <span class="arena-slot-title">${slotTitle(i)}</span>
                    <span class="arena-slot-summary">${slot.civ === 'random' ? '🎲 ' + e(t('ar.civRandom')) : (civNames[slot.civ] || slot.civ)} · ${e(ctrlName)}${ctrlEffort ? ' · ' + e(t('lu.reasoning', { v: ctrlEffort })) : ''}</span>
                    <span class="slot-prompt-badge" id="slotPromptBadge${i}" title="${t('ar.promptEditedTitle')}" style="${isLLM && slot.prompt != null ? '' : 'display:none'}">✎ ${t('ar.promptEdited')}</span>
                    ${(!campaign && typeof this.seatPlayCopyHtml === 'function') ? this.seatPlayCopyHtml(slot) : ''}
                    ${(!campaign && typeof this.seatReadyHtml === 'function') ? this.seatReadyHtml(slot, i) : ''}
                </div>
                ${collapsed ? '' : body}
            </div>`;
        }).join('');
        this._afterSlotsRendered();
    }

    // Slot markup is built with the slot's OWN state; the derived case depends on the
    // template as well, so it is stamped on afterwards by the one function that knows.
    _afterSlotsRendered() {
        this.refreshDerivedSlotBadges();
        // How to start a match with MCP seats, under the seats (js/mcp-ui.js).
        if (typeof this.renderMcpArenaNote === 'function') this.renderMcpArenaNote();
        // The readiness dots (js/mcp-ui.js): checks still missing start now.
        if (typeof this.refreshSeatReadiness === 'function') this.refreshSeatReadiness();
    }

    toggleArenaSlot(i) {
        const s = this.setupSlots()[i];
        if (s) { s._collapsed = s._collapsed === false; this.renderArenaSlots(); }
    }

    // --- Handlers ---
    setModelField(id, field, value) { const m = this.getArenaModel(id); if (m) { m[field] = value; this.saveArenaConfig(); } }
    setModelBool(id, field, value) { const m = this.getArenaModel(id); if (m) { m[field] = !!value; this.saveArenaConfig(); } }

    // Extra request body presets (b1469, asp67): picked from a list instead of typed.
    // Each is shown as the exact text it puts in the field. A blank field just takes
    // it; a filled one asks first: Replace, Add (merged, one level deep, as the
    // request merges it: the preset's keys win) or Cancel.
    static EXTRA_BODY_PRESETS = [
        '{"enable_thinking": true}',
        '{"reasoning_effort": "high"}',
        '{"chat_template_kwargs": {"enable_thinking": true, "reasoning_effort": "high"}}',
    ];
    static mergeExtraBody(into, add) {
        const plain = v => v && typeof v === 'object' && !Array.isArray(v);
        const out = Object.assign({}, into);
        for (const [k, v] of Object.entries(add)) out[k] = plain(v) && plain(out[k]) ? Object.assign({}, out[k], v) : v;
        return out;
    }
    pickExtraBodyPreset(id, index) {
        const m = this.getArenaModel(id), preset = UIManager.EXTRA_BODY_PRESETS[index];
        if (!m || preset == null) return;
        const set = text => { m.extraBody = text; this.saveArenaConfig(); this.renderArenaLibrary(); };
        const current = String(m.extraBody || '').trim();
        if (!current) { set(preset); return; }
        const parsed = this.parseExtraBody(current);
        const canAdd = !parsed.error && parsed.value;
        this.showConfirm(this.escapeHtml(t(canAdd ? 'ar.extraBodyPresetAsk' : 'ar.extraBodyPresetAskBad')), () => set(preset), {
            title: this.escapeHtml(t('ar.extraBodyPresetTitle')),
            confirmLabel: t('ar.extraBodyReplace'), cancelLabel: t('dlg.cancel'),
            ...(canAdd ? { altLabel: t('ar.extraBodyAdd'),
                onAlt: () => set(JSON.stringify(UIManager.mergeExtraBody(parsed.value, JSON.parse(preset)))) } : {}),
        });
    }

    // Re-renders, unlike setModelBool: the warning line under the picker only exists
    // above one lane, so the card has to be redrawn for it to appear or go.
    setModelLanes(id, value) {
        const m = this.getArenaModel(id);
        if (!m) return;
        m.lanes = this.laneCountOf({ lanes: value });
        this.saveArenaConfig();
        this.renderArenaLibrary();
    }

    // Fill the context budget with the model's maximum context window. The
    // endpoint's own answers win: first the per-model context map captured during
    // the last connection test, then a live Ollama /api/show — authoritative for
    // local models, and tried under 'auto' too, because the URL heuristic misses
    // Ollama servers on custom ports/proxies (a non-Ollama server just 404s and
    // we fall through). The built-in table of known commercial windows is the
    // last resort, so a table guess can never mask the real loaded context.
    async resetModelContextToMax(id) {
        const m = this.getArenaModel(id);
        if (!m) return;
        const explicit = m.provider && m.provider !== 'auto';
        const prov = explicit ? m.provider : OpenAIAIManager.detectProvider(m.endpoint);
        let max = (m.availableModelContext && m.availableModelContext[m.model]) || null;
        if (!max && (m.model || '').trim() && (prov === 'ollama' || !explicit)) {
            max = await OpenAIAIManager.fetchOllamaContext(m.endpoint, m.model, this.cleanAuth(m.auth));
        }
        if (!max) max = OpenAIAIManager.knownContextWindow(m.model, prov);
        if (max && max >= 512) {
            m.contextSize = max;
            m.maxContext = max;
            this.saveArenaConfig();
            this.renderArenaLibrary();
        } else {
            // Couldn't detect — flag it on the model's status line so the user knows.
            m._status = { cls: 'err', text: t('ar.ctxMaxUnknown') };
            this.renderArenaLibrary();
        }
    }
    setAuthField(id, field, value) { const m = this.getArenaModel(id); if (m) { m.auth[field] = value; this.saveArenaConfig(); } }
    setAuthHeaderField(id, idx, field, value) {
        const m = this.getArenaModel(id); if (!m) return;
        if (!m.auth.headers[idx]) m.auth.headers[idx] = { name: '', value: '' };
        m.auth.headers[idx][field] = value; this.saveArenaConfig();
    }
    // What an answer from the login popup means for the login that is waiting (b1303):
    // null if it is not for it (no answer at all, or one that carries another login's
    // state), else the answer. A code must come with this login's state: a server that
    // follows OAuth sends back the state it was given, and an answer without it is refused
    // by name instead of taken. It was taken, the check reading "no state, or the right one".
    // OpenRouter is left as it was: its login is its own flow, whether it returns the
    // state is not something this could be tried against, and the code it hands back is
    // bound to this login by PKCE either way (as every server's is).
    static oauthAnswer(d, pkce, openRouter) {
        if (!d || d.type !== 'war-oauth') return null;
        if (d.state && d.state !== pkce.state) return null;
        if (d.code && !d.state && !openRouter) return { error: 'noState' };
        return d;
    }
    // The login popup (b1024): opened on the click itself, sent to the login page once
    // the PKCE pair is made, and answered by oauth-callback.html with the code.
    async oauthLogin(id) {
        const m = this.getArenaModel(id);
        if (!m) return;
        const a = m.auth, openRouter = OpenAIAIManager.isOpenRouter(m.endpoint);
        const fail = msg => { m._status = { cls: 'err', text: '✗ ' + msg }; this.renderArenaLibrary(); };
        if (!openRouter && !(a.authorizeUrl && a.tokenUrl && a.clientId)) return fail(t('ar.oauthNeedFields'));
        // Before anything is awaited: a popup opened later is no longer the click's own,
        // and the browser blocks it.
        const win = window.open('', 'warOAuth', 'width=520,height=720');
        if (!win) return fail(t('ar.oauthBlocked'));
        let pkce;
        try {
            pkce = await OpenAIAIManager.oauthPkce();
            win.location.href = OpenAIAIManager.oauthAuthorizeUrl(a, m.endpoint, pkce);
        } catch (err) { try { win.close(); } catch (e) {} return fail(t('ar.oauthFailed', { e: err.message })); }
        m._status = { cls: 'pending', text: t('ar.oauthWaiting') };
        this.renderArenaLibrary();
        const result = await new Promise(resolve => {
            let bc = null, timer = null;
            const onMsg = ev => { if (ev.origin === location.origin) take(ev.data); };
            const done = r => { clearTimeout(timer); window.removeEventListener('message', onMsg); try { if (bc) bc.close(); } catch (e) {} resolve(r); };
            const take = d => {
                const r = UIManager.oauthAnswer(d, pkce, openRouter);
                if (r) done(r.error === 'noState' ? { error: t('ar.oauthNoState') } : r);
            };
            window.addEventListener('message', onMsg);
            try { bc = new BroadcastChannel('war-oauth'); bc.onmessage = ev => take(ev.data); } catch (e) {}
            timer = setTimeout(() => done({ error: t('ar.oauthTimeout') }), 300000);
        });
        if (!result.code) return fail(t('ar.oauthFailed', { e: result.error || '—' }));
        try {
            Object.assign(a, await OpenAIAIManager.oauthExchange(a, m.endpoint, result.code, pkce));
            m._status = null;   // the card now says "Logged in" itself
            this.saveArenaConfig();
            this.renderArenaLibrary();
        } catch (err) { fail(t('ar.oauthFailed', { e: err.message })); }
    }
    // A known login server fills in the endpoint and dialect its preset carries; another
    // server leaves them to the user. A login belongs to its server, so switching ends it.
    setOAuthServer(id, key) {
        const m = this.getArenaModel(id);
        if (!m) return;
        const known = UIManager.MODEL_PRESETS.cloud.find(p => p.key === key && p.auth === 'oauth');
        if (known) {
            Object.assign(m, { endpoint: known.endpoint, provider: known.provider });
            if (!(m.name || '').trim()) m.name = known.name;
        } else if (OpenAIAIManager.isOpenRouter(m.endpoint)) m.endpoint = '';
        Object.assign(m.auth, { accessToken: '', refreshToken: '', tokenExp: 0 });
        m._status = null;
        this.saveArenaConfig();
        this.renderArenaLibrary();
    }
    oauthLogout(id) {
        const m = this.getArenaModel(id);
        if (!m) return;
        Object.assign(m.auth, { accessToken: '', refreshToken: '', tokenExp: 0 });
        m._status = null;
        this.saveArenaConfig();
        this.renderArenaLibrary();
    }
    setAuthType(id, type) { const m = this.getArenaModel(id); if (m) { m.auth.type = type; if (type === 'header' && !m.auth.headers.length) m.auth.headers.push({ name: '', value: '' }); this.saveArenaConfig(); this.renderArenaLibrary(); } }
    addAuthHeader(id) { const m = this.getArenaModel(id); if (m) { m.auth.headers.push({ name: '', value: '' }); this.saveArenaConfig(); this.renderArenaLibrary(); } }
    removeAuthHeader(id, idx) { const m = this.getArenaModel(id); if (m) { m.auth.headers.splice(idx, 1); this.saveArenaConfig(); this.renderArenaLibrary(); } }
    // ---- model combobox ---------------------------------------------------
    // A native <datalist> was tried first and is the wrong tool at this size: the
    // browser owns the popup's position and height, and with 405 ids it rendered
    // detached from the field, the full height of the page, over the hint line. None
    // of that is reachable from CSS. So the popup is ours.
    //
    // Safe to own, because nothing re-renders while it is open: setModelField saves
    // without redrawing, and only picking a value calls chooseArenaModel. That was
    // the objection to a custom widget, and it does not apply here.
    mdlIds(id) { return (this._mdlIds && this._mdlIds[id]) || []; }

    // Every term must appear, in any order, anywhere. "qwen 27" finds
    // qwen/qwen3.5-27b; "claude" finds anthropic/claude-opus-4, which no prefix match
    // ever will, because every id on OpenRouter starts with a vendor nobody searches
    // by. Ranked so a hit on the MODEL name outranks one on the vendor -- typing
    // "gemma" should not bury google/gemma-3 under everything google ships.
    mdlMatch(id, q) {
        const ids = this.mdlIds(id);
        const terms = String(q || '').toLowerCase().split(/[\s\/]+/).filter(Boolean);
        if (!terms.length) return ids.slice(0, 400);
        const hits = [];
        for (const one of ids) {
            const low = one.toLowerCase();
            const slash = low.indexOf('/');
            const tail = slash >= 0 ? low.slice(slash + 1) : low;
            if (!terms.every(term => low.includes(term))) continue;
            hits.push([tail.startsWith(terms[0]) ? 0 : (low.startsWith(terms[0]) ? 1 : 2), one]);
        }
        hits.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
        return hits.map(h => h[1]).slice(0, 400);
    }

    mdlShow(id) {
        const pop = document.getElementById('mdlPop-' + id);
        const inp = document.getElementById('mdlIn-' + id);
        if (!pop || !inp) return;
        // An open box starts unfiltered even when the field holds a value: the value
        // is what you picked last time, not what you are looking for now.
        this._mdlQ = (this._mdlQ || {});
        const list = this.mdlMatch(id, this._mdlQ[id] || '');
        this._mdlOpen = id;
        this._mdlSel = Math.max(0, list.indexOf(inp.value));
        this.mdlPaint(id, list);
        pop.hidden = false;
        if (!this._mdlAway) {
            this._mdlAway = (ev) => {
                if (this._mdlOpen == null) return;
                const box = document.getElementById('mdlPop-' + this._mdlOpen);
                const field = document.getElementById('mdlIn-' + this._mdlOpen);
                if (box && !box.contains(ev.target) && ev.target !== field
                    && !(ev.target.classList && ev.target.classList.contains('mdl-caret'))) {
                    this.mdlClose();
                }
            };
            document.addEventListener('mousedown', this._mdlAway, true);
        }
    }

    mdlPaint(id, list) {
        const pop = document.getElementById('mdlPop-' + id);
        if (!pop) return;
        const e = (x) => this.escapeHtml(String(x == null ? '' : x));
        if (!list.length) { pop.innerHTML = `<div class="mdl-none">${e(t('ar.modelNoMatch'))}</div>`; return; }
        // The vendor greyed and the model name bright: on a list where every line
        // starts with the same eleven characters, that is the difference between
        // scanning and reading.
        pop.innerHTML = list.map((one, i) => {
            const cut = one.indexOf('/');
            const head = cut >= 0 ? one.slice(0, cut + 1) : '';
            const tail = cut >= 0 ? one.slice(cut + 1) : one;
            return `<div class="mdl-row${i === this._mdlSel ? ' on' : ''}" data-v="${e(one)}"
                onmousedown="game.ui.mdlPick(${id}, this.getAttribute('data-v'))"
                >${head ? `<span class="mdl-v">${e(head)}</span>` : ''}${e(tail)}</div>`;
        }).join('');
        const on = pop.querySelector('.mdl-row.on');
        if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
    }

    mdlType(id, value) {
        this.setModelField(id, 'model', value);
        (this._mdlQ || (this._mdlQ = {}))[id] = value;
        this._mdlSel = 0;
        const list = this.mdlMatch(id, value);
        const pop = document.getElementById('mdlPop-' + id);
        if (pop) { pop.hidden = false; this._mdlOpen = id; this.mdlPaint(id, list); }
    }

    mdlToggle(id) {
        const pop = document.getElementById('mdlPop-' + id);
        if (pop && !pop.hidden) { this.mdlClose(); return; }
        const inp = document.getElementById('mdlIn-' + id);
        if (inp) inp.focus();
        this.mdlShow(id);
    }

    mdlClose() {
        if (this._mdlOpen == null) return;
        const pop = document.getElementById('mdlPop-' + this._mdlOpen);
        if (pop) pop.hidden = true;
        this._mdlOpen = null;
    }

    mdlKey(ev, id) {
        const pop = document.getElementById('mdlPop-' + id);
        const open = pop && !pop.hidden;
        const list = this.mdlMatch(id, (this._mdlQ && this._mdlQ[id]) || '');
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
            ev.preventDefault();
            if (!open) { this.mdlShow(id); return; }
            const step = ev.key === 'ArrowDown' ? 1 : -1;
            this._mdlSel = Math.min(list.length - 1, Math.max(0, (this._mdlSel || 0) + step));
            this.mdlPaint(id, list);
        } else if (ev.key === 'Enter') {
            if (open && list[this._mdlSel || 0]) { ev.preventDefault(); this.mdlPick(id, list[this._mdlSel || 0]); }
        } else if (ev.key === 'Escape') {
            if (open) { ev.preventDefault(); this.mdlClose(); }
        }
    }

    mdlPick(id, value) {
        if (this._mdlQ) this._mdlQ[id] = '';
        this.mdlClose();
        const inp = document.getElementById('mdlIn-' + id);
        if (inp) inp.value = value;
        this.chooseArenaModel(id, value);   // saves and redraws, which is fine once closed
    }

    chooseArenaModel(id, value) { const m = this.getArenaModel(id); if (m) { m.model = value; this.saveArenaConfig(); this.renderArenaLibrary(); this.discoverArenaThinking(id); } }

    // The thinking options the server reported for this entry's current model and
    // address, or null when it has not been asked about them (b1028).
    thinkingFor(m) {
        if (!m || typeof OpenAIAIManager === 'undefined') return null;
        const prov = OpenAIAIManager.resolveProvider(m);
        if (prov === 'anthropic' || prov === 'google') return OpenAIAIManager.thinkingByProtocol(m) || { source: null };
        const th = m.thinking;
        return th && th.model === m.model && th.endpoint === m.endpoint && th.provider === (m.provider || 'auto') ? th : null;
    }
    // Ask the server what the chosen model offers, and fill the thinking dropdown from it.
    // A value the model no longer offers is cleared rather than sent to be ignored.
    async discoverArenaThinking(id) {
        const m = this.getArenaModel(id);
        if (!m || !m.model || !m.endpoint) return;
        const asked = { model: m.model, endpoint: m.endpoint, provider: m.provider || 'auto' };
        const th = await OpenAIAIManager.discoverThinking({ endpoint: m.endpoint.trim(), auth: this.cleanAuth(m.auth), model: m.model, provider: m.provider || 'auto' });
        if (m.model !== asked.model || m.endpoint !== asked.endpoint || (m.provider || 'auto') !== asked.provider) return;
        m.thinking = Object.assign({}, th, asked);
        if (th.source && m.reasoning && !this.thinkingAllows(th, m.reasoning)) m.reasoning = '';
        this.settleReasoning(m);
        this.saveArenaConfig();
        if (document.getElementById('modelLibraryList')) this.renderArenaLibrary();
    }
    // A value chosen before its server was known not to offer one (b1030). It used to be
    // sent all the same; it now moves, in the exact form it was sent in, into the extra
    // request body, where it stays visible and editable. Nothing changes on the wire.
    settleReasoning(m) {
        const th = this.thinkingFor(m);
        if (!th || (th.source && !th.unsupported) || m.reasoning === '' || m.reasoning == null) return false;
        const prov = OpenAIAIManager.resolveProvider(m);
        const r = OpenAIAIManager.reasoningFor(prov, m.reasoning);
        const extra = this.parseExtraBody(m.extraBody);
        if (extra.error) return false;   // leave it; it is not sent (slotToSetupEntry) and the card says why
        const into = Object.assign({}, extra.value || {});
        const put = (k, v) => { if (!(k in into)) into[k] = v; };
        if (r && r.kind === 'effort') put('reasoning_effort', r.value);
        // Nested keys merge into what the body already has there, unless it says itself.
        else if (r && r.kind === 'enableThinking') {
            const kw = Object.assign({}, into.chat_template_kwargs);
            if (!('enable_thinking' in kw)) kw.enable_thinking = r.value;
            into.chat_template_kwargs = kw;
        }
        else if (r && r.kind === 'think') put('think', r.value);
        else if (r && r.kind === 'budget' && prov === 'anthropic') put('thinking', { type: 'enabled', budget_tokens: r.value });
        else if (r && r.kind === 'budget' && prov === 'google') {
            const gc = Object.assign({}, into.generationConfig);
            if (!('thinkingConfig' in gc)) gc.thinkingConfig = { thinkingBudget: r.value };
            into.generationConfig = gc;
        }
        if (r) m.extraBody = JSON.stringify(into);
        m.reasoning = '';
        return true;
    }
    thinkingAllows(th, v) {
        const s = String(v).toLowerCase();
        if (th.send === 'anthropic' || th.send === 'google') return /^-?\d+$/.test(s);   // a budget
        return th.levels.includes(s) || (th.canOn && (s === 'on' || s === 'true')) || (th.canOff && (s === 'off' || s === 'false'));
    }
    setModelProvider(id, value) {
        const m = this.getArenaModel(id);
        if (!m) return;
        if (typeof this.mcpProviderSwitched === 'function') this.mcpProviderSwitched(m, value);
        m.provider = value;
        this.settleReasoning(m); this.saveArenaConfig(); this.renderArenaLibrary();
        if (value !== 'mcp') this.discoverArenaThinking(id);
    }

    toggleArenaModel(id) {
        const m = this.getArenaModel(id);
        if (m) {
            m._expanded = !m._expanded;
            this.renderArenaLibrary();
            const btn = document.getElementById('modelToggle-' + id);
            if (btn) btn.focus({ preventScroll: true });
        }
    }

    setModelAdvanced(id, open) {
        if (!this._modelAdvanced) this._modelAdvanced = new Map();
        this._modelAdvanced.set(id, !!open);
    }

    // Connection presets: the plumbing only -- endpoint, dialect, auth type. The model id
    // is always the user's choice, from the list Test connection returns. Alphabetical
    // within each group, so no provider is placed first. Ports are the servers' own
    // defaults (llama.cpp's is 8080, which is why WAR's serve.cjs is not).
    static get MODEL_PRESETS() {
        return {
            local: [
                { key: 'llamacpp', name: 'llama.cpp', endpoint: 'http://localhost:8080/v1', provider: 'openai' },
                { key: 'lmstudio', name: 'LM Studio', endpoint: 'http://localhost:1234/v1', provider: 'openai' },
                { key: 'ollama', name: 'Ollama', endpoint: 'http://localhost:11434', provider: 'ollama' },
                { key: 'sglang', name: 'SGLang', endpoint: 'http://localhost:30000/v1', provider: 'openai' },
                { key: 'vllm', name: 'vLLM', endpoint: 'http://localhost:8000/v1', provider: 'openai' },
            ],
            cloud: [
                { key: 'anthropic', name: 'Anthropic', endpoint: 'https://api.anthropic.com/v1', provider: 'anthropic', auth: 'bearer' },
                { key: 'google', name: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta', provider: 'google', auth: 'bearer' },
                { key: 'openai', name: 'OpenAI', endpoint: 'https://api.openai.com/v1', provider: 'openai', auth: 'bearer' },
                // The login button rather than a key to copy (b1025).
                { key: 'openrouter', name: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1', provider: 'openai', auth: 'oauth' },
            ],
        };
    }

    presetOptionsHtml() {
        const P = UIManager.MODEL_PRESETS, e = s => this.escapeHtml(String(s));
        const group = (label, list) => `<optgroup label="${e(label)}">`
            + list.map(p => `<option value="${e(p.key)}">${e(p.name)}</option>`).join('') + '</optgroup>';
        return `<option value="">${e(t('ar.addPreset'))}</option>` + group(t('ar.presetLocal'), P.local) + group(t('ar.presetCloud'), P.cloud);
    }

    addArenaModel(presetKey) {
        if (presetKey === 'mcp') {
            const m = this.makeArenaModel({ name: 'MCP Seat', endpoint: 'http://127.0.0.1:8765', provider: 'mcp', company: 'Agent Harnesses' });
            m.harness = 'claude-code';
            if (typeof this.mcpNewToken === 'function') m.mcpToken = this.mcpNewToken();
            m._expanded = true;
            this._arenaConfig.models.push(m);
            this._msSelectedModelId = m.id;
            this._msEditing = true;
            this.saveArenaConfig();
            this.renderArenaLibrary();
            this.renderArenaSlots();
            this.updateLibrarySummary();
            return;
        }
        const P = UIManager.MODEL_PRESETS, preset = presetKey ? P.local.concat(P.cloud).find(p => p.key === presetKey) : null;
        const m = this.makeArenaModel(preset ? { name: preset.name, endpoint: preset.endpoint, provider: preset.provider } : {});
        if (preset && preset.auth) m.auth.type = preset.auth;
        m._expanded = true; // open the new one so it can be configured right away
        this._arenaConfig.models.push(m);
        this._msSelectedModelId = m.id;
        this._msEditing = true;
        this.saveArenaConfig();
        this.renderArenaLibrary();
        this.renderArenaSlots();
        this.updateLibrarySummary();
        if (!preset) return;
        // A local server needs no key, so its connection can be tested at once, which
        // also lists the models it serves. A cloud entry waits for the user's key.
        if (P.local.includes(preset)) {
            this.showInfoMessage(t('ar.presetTesting', { name: preset.name }));
            this.testArenaModel(m.id);
        } else this.showInfoMessage(t(preset.auth === 'oauth' ? 'ar.presetLogin' : 'ar.presetKey', { name: preset.name }));
    }

    duplicateArenaModel(id) {
        const src = this.getArenaModel(id);
        if (!src || !this._arenaConfig) return null;
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = this.nextArenaModelId();
        copy.uid = UIManager.newModelUid();
        copy.name = ((src.name && src.name.trim()) ? src.name.trim() : this.modelDisplayName(src)) + ' (Copy)';
        copy.pinned = false;
        copy._status = null;
        copy._check = null;
        copy._expanded = true;
        copy.availableModelContext = {};
        if (copy.auth) { delete copy.auth._token; delete copy.auth._tokenExp; }
        if (copy.provider === 'mcp' && typeof this.mcpNewToken === 'function') copy.mcpToken = this.mcpNewToken();
        this._arenaConfig.models.push(copy);
        this._msSelectedModelId = copy.id;
        this.saveArenaConfig();
        this.renderArenaLibrary();
        this.renderArenaSlots();
        this.updateLibrarySummary();
        this.showInfoMessage(t(copy.provider === 'mcp' ? 'ms.duplicatedMcp' : 'ms.duplicated', { name: copy.name }));
        return copy;
    }

    // Ask before deleting a model (guards against an accidental ✕ misclick).
    removeArenaModel(id) {
        const m = this.getArenaModel(id);
        if (!m) return;
        const name = (m.name && m.name.trim()) ? m.name : t('ar.unnamed');
        this.showConfirm(
            t('dlg.deleteModelBody', { name: this.escapeHtml(name) }),
            () => this.doRemoveArenaModel(id),
            { title: t('dlg.deleteModelTitle'), confirmLabel: t('dlg.deleteModelConfirm'), cancelLabel: t('dlg.cancel') }
        );
    }

    doRemoveArenaModel(id) {
        const cfg = this._arenaConfig;
        cfg.models = cfg.models.filter(m => m.id !== id);
        cfg.slots.forEach(s => { if (s.control === id) s.control = 'ki'; });
        // The model library is SHARED with Campaign — sweep its opponent slots too,
        // or they keep pointing at the deleted model until the next full reload.
        if (this._campaignConfig) {
            this._campaignConfig.slots.forEach(s => { if (s.control === id) s.control = 'ki'; });
            this.saveCampaignConfig();
        }
        this.saveArenaConfig();
        this.renderArenaLibrary();
        this.renderArenaSlots();
        this.updateLibrarySummary();
    }

    setSlotCiv(i, value) { const s = this.setupSlots()[i]; if (s) { s.civ = value; this.saveSetup(); this.renderArenaSlots(); } }
    setSlotProfile(i, value) {
        const s = this.setupSlots()[i];
        if (!s) return;
        s.profile = this.profileId(value);
        this.saveSetup(); this.renderArenaSlots();
    }
    // A known anchor style (AI_PROFILES in ai.js), else the classic one.
    profileId(value) {
        return (typeof AI_PROFILES !== 'undefined' && value && AI_PROFILES[value]) ? value : 'standard';
    }
    // "Rule-based AI", with its style when it plays anything but the classic one.
    ruleBasedName(profile, base = t('ar.controlKi')) {
        const id = this.profileId(profile);
        return id === 'standard' ? base : base + ' · ' + t('ar.style.' + id);
    }
    setSlotControl(i, value) {
        const s = this.setupSlots()[i];
        if (!s) return;
        const before = s.control;
        s.control = (value === 'ki') ? 'ki' : Number(value);
        // DERIVE-unless-edited: switching the controlling model never touches the
        // slot's prompt. A derived slot (null) keeps following the template — the
        // old behavior seeded a full template COPY here, which lit the ✎ edited
        // badge although nothing was edited. A real edit survives model changes.
        this.saveSetup();
        if (s.control !== before && typeof this.mcpEnsureTurnBased === 'function') this.mcpEnsureTurnBased(i);
        this.renderArenaSlots(); // show/hide the per-slot prompt editor
    }
    // Line-based LCS diff (zero-dependency). Returns ops over the two texts:
    // {t:'same'|'add'|'del', s:line} — 'add' = line only in the edited text,
    // 'del' = template line the edit removed. Inputs are ~130 lines, so the
    // O(n·m) table is trivial (runs comfortably on every keystroke).
    diffLines(aText, bText) {
        const a = String(aText).split('\n'), b = String(bText).split('\n');
        const n = a.length, m = b.length;
        const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
        for (let i = n - 1; i >= 0; i--)
            for (let j = m - 1; j >= 0; j--)
                L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
        const ops = [];
        let i = 0, j = 0;
        while (i < n && j < m) {
            if (a[i] === b[j]) { ops.push({ t: 'same', s: a[i] }); i++; j++; }
            else if (L[i + 1][j] >= L[i][j + 1]) { ops.push({ t: 'del', s: a[i] }); i++; }
            else { ops.push({ t: 'add', s: b[j] }); j++; }
        }
        while (i < n) ops.push({ t: 'del', s: a[i++] });
        while (j < m) ops.push({ t: 'add', s: b[j++] });
        return ops;
    }

    // Unified-diff-style HTML for an edited slot vs. the CURRENT shared template:
    // changed lines ±2 context, hunks separated by ⋯ — so the panel answers
    // "what exactly does this opponent do differently?" without the full wall.
    renderSlotDiffHtml(slot) {
        const base = this._arenaConfig.prompt || '';
        return this.renderPromptDiffHtml(base, slot.prompt != null ? slot.prompt : base, 'ar.slotDiffEmpty');
    }

    // The same diff, against whichever pair of texts. Written for slot-vs-template
    // and now also used for template-vs-default: an edited shared prompt is the one
    // every seat inherits, so if any text on this screen deserves a visible diff it
    // is that one, and it was the only one without.
    renderPromptDiffHtml(baseText, editedText, emptyKey) {
        const ops = this.diffLines(baseText || '', editedText || '');
        if (!ops.some(o => o.t !== 'same')) return `<div class="diff-empty">${t(emptyKey)}</div>`;
        const esc = (s) => this.escapeHtml(s);
        const CTX = 2;
        const show = new Array(ops.length).fill(false);
        ops.forEach((o, k) => {
            if (o.t === 'same') return;
            for (let d = -CTX; d <= CTX; d++) {
                const x = k + d;
                if (x >= 0 && x < ops.length) show[x] = true;
            }
        });
        let added = 0, removed = 0;
        ops.forEach(o => { if (o.t === 'add') added++; else if (o.t === 'del') removed++; });
        let html = `<div class="ms-diff-head"><span>${this.escapeHtml(t('ms.diffSummary'))}</span><span><strong style="color:var(--ms-green,#8ad697)">+${added}</strong> / <strong style="color:var(--ms-danger,#ee8878)">−${removed}</strong></span></div>`, gap = false;
        ops.forEach((o, k) => {
            if (!show[k]) { gap = true; return; }
            if (gap) { html += `<div class="diff-sep">⋯</div>`; gap = false; }
            const cls = o.t === 'add' ? 'diff-add' : o.t === 'del' ? 'diff-del' : 'diff-ctx';
            const sign = o.t === 'add' ? '+' : o.t === 'del' ? '−' : '&nbsp;';
            html += `<div class="${cls}"><span>${sign}</span><span>${esc(o.s) || '&nbsp;'}</span></div>`;
        });
        return html;
    }

    // Toggle the read-only diff panel under an edited slot's prompt. On open,
    // scroll the textarea to the first line that differs, so the user lands
    // directly on their edit.
    toggleSlotDiff(i) {
        const s = this.setupSlots()[i];
        if (!s) return;
        s._diffOpen = !s._diffOpen;
        this.renderArenaSlots();
        if (s._diffOpen && s.prompt != null) {
            const ops = this.diffLines(this._arenaConfig.prompt || '', s.prompt);
            let line = 0, first = -1;
            for (const o of ops) {
                if (o.t !== 'same' && first < 0) first = line;
                if (o.t !== 'del') line++; // 'same'/'add' advance the edited-text line counter
            }
            const ta = document.getElementById('slotPromptTa' + i);
            if (ta && first > 0) {
                const lh = parseFloat(getComputedStyle(ta).lineHeight) || 18;
                ta.scrollTop = Math.max(0, (first - 1) * lh);
            }
        }
    }

    // DERIVE-unless-edited: the slot stores a prompt ONLY while it differs from
    // the shared template. Typing the template text back (or resetting) returns
    // the slot to derived (null), so future default updates flow through. The
    // ✎ badge, the diff button and an open diff panel all track the state live
    // while typing.
    setSlotPrompt(i, value) {
        const s = this.setupSlots()[i];
        if (!s) return;
        const base = (this._arenaConfig.prompt || '').trim();
        const val = String(value);
        s.prompt = (val.trim() && val.trim() !== base) ? val : null;
        const edited = s.prompt != null;
        const badge = document.getElementById('slotPromptBadge' + i);
        if (badge) badge.style.display = edited ? '' : 'none';
        const diffBtn = document.getElementById('slotDiffBtn' + i);
        if (diffBtn) diffBtn.style.display = edited ? '' : 'none';
        const panel = document.getElementById('slotDiff' + i);
        if (panel) {
            if (edited) panel.innerHTML = this.renderSlotDiffHtml(s);
            else { panel.style.display = 'none'; s._diffOpen = false; }
        }
        this.saveSetup();
    }
    resetSlotPrompt(i) {
        const s = this.setupSlots()[i];
        if (!s) return;
        s.prompt = null; // back to derived: follows the shared template/default
        this.saveSetup();
        this.renderArenaSlots();
    }
    // Does the shared template still say what the build shipped? Trimmed, because a
    // trailing newline is not an edit anybody meant to make.
    templateEdited() {
        const cur = ((this._arenaConfig && this._arenaConfig.prompt) || '').trim();
        return !!cur && cur !== this.getArenaDefaultPrompt().trim();
    }

    // Badge, diff button, reset button and an open diff panel, all from one state.
    // Mirrors what setSlotPrompt does for a slot, so the template behaves like the
    // thing it is: another editable prompt, with the same tells.
    renderTemplateDiff() {
        const edited = this.templateEdited();
        const badge = document.getElementById('tmplPromptBadge');
        const btn = document.getElementById('tmplDiffBtn');
        const reset = document.getElementById('tmplResetBtn');
        const panel = document.getElementById('tmplDiff');
        if (badge) badge.style.display = edited ? '' : 'none';
        if (reset) reset.style.display = edited ? '' : 'none';
        if (btn) {
            btn.style.display = edited ? '' : 'none';
            btn.textContent = this._tmplDiffOpen ? t('ar.slotDiffHide') : t('ar.slotDiffShow');
        }
        if (panel) {
            const open = edited && this._tmplDiffOpen;
            panel.style.display = open ? '' : 'none';
            if (open) {
                panel.innerHTML = this.renderPromptDiffHtml(
                    this.getArenaDefaultPrompt(), (this._arenaConfig && this._arenaConfig.prompt) || '',
                    'ar.tmplDiffEmpty');
            }
        }
        this.refreshDerivedSlotBadges();
        if (typeof this.msSyncPromptAlerts === 'function') this.msSyncPromptAlerts();
    }

    toggleTemplateDiff() { this._tmplDiffOpen = !this._tmplDiffOpen; this.renderTemplateDiff(); }

    // The template alone. resetArenaPrompts also clears every per-slot prompt, which
    // is the right button when you want a clean slate and the wrong one when you only
    // want the default text back under the per-seat edits you meant to keep.
    resetTemplatePrompt() {
        if (!this._arenaConfig) return;
        this._arenaConfig.prompt = this.getArenaDefaultPrompt();
        const ta = document.getElementById('arenaSharedPrompt');
        if (ta) ta.value = this._arenaConfig.prompt;
        this._tmplDiffOpen = false;
        this.saveSetup();
        this.renderArenaSlots();
        this.renderTemplateDiff();
    }

    // A slot that follows the template inherits whatever the template says, so when
    // the template is edited those slots are running non-default text without having
    // been touched. They said nothing at all before, which is how a line nobody
    // remembered adding rode into a benchmark on every seat at once.
    //
    // Badges only -- no innerHTML rebuild. This runs on every keystroke in the
    // template, and redrawing the slot list under the cursor would be its own bug.
    refreshDerivedSlotBadges() {
        const tmplEdited = this.templateEdited();
        (this.setupSlots() || []).forEach((s, i) => {
            const badge = document.getElementById('slotPromptBadge' + i);
            if (!badge) return;
            const own = s.prompt != null;
            const derived = !own && tmplEdited && s.control && s.control !== 'ki';
            badge.style.display = (own || derived) ? '' : 'none';
            badge.textContent = '\u270e ' + t(own ? 'ar.promptEdited' : 'ar.slotFollowsEdited');
            badge.title = t(own ? 'ar.promptEditedTitle' : 'ar.slotFollowsEditedTitle');
            badge.classList.toggle('is-derived', derived);
        });
    }

    onTemplatePromptInput(value) {
        if (!this._arenaConfig) return;
        this._arenaConfig.prompt = value;
        this.saveArenaConfig();
        this.renderTemplateDiff();
    }
    applyTemplateToAllSlots() {
        const tmpl = (document.getElementById('arenaSharedPrompt') || {}).value || this._arenaConfig.prompt || '';
        this._arenaConfig.prompt = tmpl;
        this.setupSlots().forEach(s => { s.prompt = null; }); // every slot follows the template again
        this.saveSetup();
        this.renderArenaSlots();
        this.renderTemplateDiff();
    }

    // One real request with a synthetic tool history (OpenAIAIManager.checkToolCalling),
    // using exactly the settings a match would send. Reports; changes nothing.
    async checkArenaModel(id) {
        const m = this.getArenaModel(id);
        if (!m) return;
        const entry = this.slotToSetupEntry({ civ: 'greek', control: id });
        const statusEl = () => document.getElementById('modelStatus-' + id);
        if (!entry.connection) { this.showErrorMessage(t('ar.checkNeedsEndpoint')); return; }
        if (!entry.connection.model) { this.showErrorMessage(t('ar.checkNeedsModel')); return; }
        m._status = { cls: 'pending', text: t('ar.checking') };
        if (statusEl()) { statusEl().className = 'test-status pending'; statusEl().textContent = t('ar.checking'); }
        const r = await OpenAIAIManager.checkToolCalling(entry.connection);
        m._check = { ok: r.ok, code: r.code, via: r.via || null, latencyMs: r.latencyMs, at: Date.now() };
        const text = t('ar.check_' + r.code, { s: (r.latencyMs / 1000).toFixed(1), tool: r.tool || '', status: r.status || '', detail: r.detail || '', keys: r.keys || '' });
        m._status = { cls: r.ok ? 'ok' : 'err', text };
        const el = statusEl();
        if (el) { el.className = 'test-status ' + (r.ok ? 'ok' : 'err'); el.textContent = text; el.title = r.detail || ''; }
        if (!r.ok) this.showErrorMessage(text);
        if (typeof this.msRenderArenaLibrary === 'function') this.msRenderArenaLibrary(true);
        return r;
    }

    async testArenaModel(id) {
        const m = this.getArenaModel(id);
        if (!m) return;
        m.endpoint = OpenAIAIManager.normalizeLocalEndpoint(m.endpoint);
        const testedEndpoint = m.endpoint;
        const statusEl = document.getElementById('modelStatus-' + id);
        m._status = { cls: 'pending', text: t('ar.testing') };
        if (statusEl) { statusEl.className = 'test-status pending'; statusEl.textContent = t('ar.testing'); }
        const res = await OpenAIAIManager.testConnection((m.endpoint || '').trim(), this.cleanAuth(m.auth), m.provider || 'auto');
        // Do not overwrite an address edited while the request was in flight.
        if (m.endpoint !== testedEndpoint) return;
        if (res.ok) {
            if (res.endpoint) m.endpoint = res.endpoint;
            m.availableModels = res.models || [];
            // Fill the id only when there is nothing to choose between. A typed id that
            // the list does not report (an Ollama tag, a routing alias) is deliberate and
            // already flagged "not in the list"; overwriting it on every test threw it
            // away. And with an empty field and many models, the first one alphabetically
            // is a guess -- the picker shows the count and lets the user choose.
            if (!m.model && m.availableModels.length === 1) m.model = m.availableModels[0];
            // Remember each model's context window (when the endpoint reports it) for
            // the ↺ button. Keep an empty budget at the default, capped to the model's max.
            m.availableModelContext = res.contextById || {};
            const detected = m.availableModelContext[m.model] || OpenAIAIManager.knownContextWindow(m.model, res.provider);
            if (detected) m.maxContext = detected;
            if ((m.contextSize === '' || m.contextSize == null) && detected) m.contextSize = Math.min(65536, detected);
            const n = m.availableModels.length;
            const provNote = res.provider ? ` [${res.provider}]` : '';
            m._status = { cls: 'ok', text: n ? t('ar.testOk', { prov: provNote, n }) : t('ar.testOkNoList', { prov: provNote }) };
            // Ask the endpoint what it can do, now that we know it answers at all. It is
            // a handful of GETs against routes that either exist or 404 -- measured at 6
            // to 33ms across llama.cpp, SGLang and vLLM -- and it never throws, so the
            // worst case is the blank card this button already produced. Deliberately
            // AFTER the status is set: the connection test is what the user pressed, and
            // its result must not wait on an extra.
            try {
                const caps = await OpenAIAIManager.probeCapabilities(
                    { endpoint: (m.endpoint || '').trim(), auth: this.cleanAuth(m.auth), model: m.model });
                if (caps && caps.stack) this.noteModelCapabilities(id, caps);
            } catch (e) { /* a probe that fails leaves the card as it was */ }
            if (m.model) this.discoverArenaThinking(id);
        } else {
            // errorCode maps to a localized ar.err.* message; fall back to the raw
            // (English) error string for anything unmapped.
            const msg = res.errorCode ? t('ar.err.' + res.errorCode, { detail: res.errorDetail || '' }) : res.error;
            m._status = { cls: 'err', text: '✗ ' + msg };
        }
        this.saveArenaConfig();
        this.renderArenaLibrary();
    }

    // Strip a model's auth object down to the fields its type needs.
    cleanAuth(auth) {
        if (!auth || !auth.type || auth.type === 'none') return { type: 'none' };
        if (auth.type === 'bearer') return { type: 'bearer', key: (auth.key || '').trim() };
        if (auth.type === 'basic') return { type: 'basic', username: auth.username || '', password: auth.password || '' };
        if (auth.type === 'header') return { type: 'header', headers: (auth.headers || []).filter(h => h && h.name).map(h => ({ name: h.name.trim(), value: (h.value || '').trim() })) };
        if (auth.type === 'oauth') return { type: 'oauth', accessToken: (auth.accessToken || '').trim(), refreshToken: auth.refreshToken || '', tokenExp: auth.tokenExp || 0,
            authorizeUrl: (auth.authorizeUrl || '').trim(), tokenUrl: (auth.tokenUrl || '').trim(), clientId: (auth.clientId || '').trim(), scope: (auth.scope || '').trim() };
        return { type: 'none' };
    }

    // Convert one participant slot into the engine's setup entry. A slot pointing at
    // the rule-based AI becomes type 'ki'. A slot pointing at a model with no endpoint
    // stays an 'llm' seat WITHOUT a connection, so the arena refuses to start and says
    // which seat -- it used to turn into 'ki' here, which made that check unreachable
    // and started a match of rule-based seats under model names. The campaign, whose
    // opponents are allowed a rule-based stand-in, substitutes it visibly instead.
    slotToSetupEntry(slot) {
        const cfg = this._arenaConfig;
        if (slot.control === 'ki') {
            // The classic style is the entry it always was; any other names its style.
            const profile = this.profileId(slot.profile);
            return profile === 'standard' ? { civ: slot.civ, type: 'ki' } : { civ: slot.civ, type: 'ki', profile };
        }
        const m = cfg.models.find(mm => mm.id === slot.control);
        if (!m || !(m.endpoint || '').trim()) return { civ: slot.civ, type: 'llm', connection: null, unconfigured: true };
        // An MCP seat: its harness plays over the hub. The model is as the user stated it.
        if (m.provider === 'mcp') return {
            civ: slot.civ, type: 'llm',
            systemPrompt: ((slot.prompt && slot.prompt.trim()) ? slot.prompt : (cfg.prompt || '')).trim(),
            connection: { name: (m.name || '').trim() || (this.mcpHarnessName ? this.mcpHarnessName(m.harness) : 'MCP'),
                endpoint: m.endpoint.trim(), provider: 'mcp', model: (m.model || '').trim() || 'harness',
                modelVersion: (m.modelVersion || '').trim() || null, quantization: (m.quantization || '').trim() || null,
                reasoning: (m.reasoning || '').trim() || null,
                mcpToken: m.mcpToken, harness: m.harness || 'other', language: m.language || 'en', libraryId: m.id, lanes: 1 }
        };
        return {
            civ: slot.civ,
            type: 'llm',
            systemPrompt: ((slot.prompt && slot.prompt.trim()) ? slot.prompt : (cfg.prompt || '')).trim(),
            connection: {
                name: (m.name || m.model || m.endpoint).trim(),
                endpoint: m.endpoint.trim(),
                model: (m.model || '').trim(),
                modelVersion: (m.modelVersion || '').trim() || null,
                quantization: (m.quantization || '').trim() || null,
                provider: m.provider || 'auto',
                maxTokens: (() => { const n = parseInt(m.maxTokens, 10); return (n && n >= 64) ? n : null; })(),
                // null = omit. parseFloat so 0 survives: temperature 0 is a real, useful
                // setting and "|| null" would have thrown it away as falsy.
                temperature: this.numOrNull(m.temperature, 0, 2),
                topP: this.numOrNull(m.topP, 0, 1),
                topK: this.numOrNull(m.topK, 1, 1000, true),
                minP: this.numOrNull(m.minP, 0, 1),
                presencePenalty: this.numOrNull(m.presencePenalty, -2, 2),
                repetitionPenalty: this.numOrNull(m.repetitionPenalty, 0, 2),
                // Only what the dropdown offers is sent: a server that does not say gets nothing
                // from here (b1030), and an entry not yet asked keeps the old mapping.
                reasoning: this.selectReasoning(m),
                // How the server reads the value, when it said (b1028); null keeps the old mapping.
                thinkingSend: (this.thinkingFor(m) && this.thinkingFor(m).send) || null,
                extraBody: this.parseExtraBody(m.extraBody).value,
                contextSize: (() => { const n = parseInt(m.contextSize, 10); return (n && n >= 512) ? n : null; })(),
                maxContext: (() => { const n = parseInt(m.maxContext, 10); return (n && n >= 512) ? n : null; })(),
                minimizeTokens: !!m.minimizeTokens,
                toolFallback: !!m.toolFallback,
                language: m.language || 'en',
                // EXPERIMENTAL: overlapping requests for this seat. 1 is normal play.
                lanes: this.laneCountOf(m),
                // So a parameter the endpoint refuses mid-match can be recorded against
                // the entry it came from rather than being relearned every match.
                libraryId: m.id,
                // "Check tool calls" result for this entry, if run this session; recorded
                // in the transcript header so a reader knows the seat was verified.
                preflight: m._check ? { ok: m._check.ok, code: m._check.code, via: m._check.via, latencyMs: m._check.latencyMs } : null,
                auth: this.cleanAuth(m.auth)
            }
        };
    }

    // Quick match: one library model against the rule-based AI, on a fresh map, in real
    // time at normal speed. The model is the first that can play: one whose tool-call
    // check passed if any has, else the first with an endpoint and a model id that has
    // not failed one. Played as a one-off spec, so the saved arena setup is untouched.
    quickMatchModel() {
        const ms = ((this._arenaConfig && this._arenaConfig.models) || [])
            .filter(m => (m.endpoint || '').trim() && (m.model || '').trim());
        return ms.find(m => m._check && m._check.ok) || ms.find(m => !m._check) || null;
    }

    quickMatch() {
        const m = this.quickMatchModel();
        if (!m) { this.showModelLibrary(); this.showErrorMessage(t('ar.quickNeedsModel')); return null; }
        const ta = document.getElementById('arenaSharedPrompt');
        if (ta) { this._arenaConfig.prompt = ta.value; this.saveArenaConfig(); }
        const setup = [this.slotToSetupEntry({ civ: 'greek', control: m.id }),
                       this.slotToSetupEntry({ civ: 'persian', control: 'ki' })];
        return this.game.startArenaFromSetup({ setup, difficulty: 'easy', turnBased: false, preset: 'quick-match' });
    }

    // Rematch: the match that just ended, again -- same seats and settings, same map
    // seed, same tempo. Leaving the results screen deletes its transcripts as usual.
    //
    // `swap` (b1164): the same match with the models' seats traded. Map, civilizations and
    // every rule-based seat stay where they were, so the two matches differ only in which
    // model sat where: the season table reads them as a pair and takes the seat out of the
    // difference (js/eval/season.js).
    async rematchArena(swap = false) {
        this.clearSeriesTimer();
        if (this.game && this.game.arenaSeries) {
            this.game.arenaSeries.stopped = true;
            if (this.game.finishSeriesMcpSeats) this.game.finishSeriesMcpSeats();
            this.game.arenaSeries = null;
        }
        const spec = this.game.arenaSpec;
        if (!spec) return this.leaveArenaSummary(false);
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        try { if (rec) await rec.purge(); } catch (e) { /* starting anyway */ }
        const carried = Object.assign({}, spec, { simSpeed: this.game.simSpeed });
        return this.game.startArenaFromSetup(swap ? Object.assign({}, carried, { setup: UIManager.swapModelSeats(spec.setup) }) : carried);
    }
    // The model seats moved on by one among themselves: with two models, a straight trade.
    // A seat keeps its civilization; a rule-based seat keeps everything.
    static swapModelSeats(setup) {
        const list = (setup || []).map(s => Object.assign({}, s));
        const at = list.map((s, i) => (s.type === 'llm' ? i : -1)).filter(i => i >= 0);
        if (at.length < 2) return list;
        const players = at.map(i => list[i]);
        at.forEach((i, k) => { list[i] = Object.assign({}, players[(k + 1) % at.length], { civ: setup[i].civ }); });
        return list;
    }

    // Stable participant identifier across rotated seats & civs in a multi-match Arena Series.
    static seriesKeyOf(entry, baseIdx) {
        if (entry && entry.seriesKey) return entry.seriesKey;
        // The same library entry can play twice. Keep the two participants
        // distinct and keep connection details (especially MCP tokens) private.
        if (entry && entry.type === 'llm') return 'llm:' + baseIdx;
        return 'ki:' + ((entry && entry.profile) || 'standard') + ':' + baseIdx;
    }

    // Rotate ALL participants by `roundIdx` spawn corners on a fixed-seed map.
    // Each spawn slot keeps its original civilization (or uses `blockCivs[i]` when
    // stepping into a fresh stratified difficulty block), so every participant plays
    // each spawn corner AND each civilization in the block once.
    static rotateSeriesSetup(baseSetup, roundIdx, blockCivs) {
        const src = Array.isArray(baseSetup) ? baseSetup : [];
        const k = src.length;
        if (!k) return [];
        const r = ((Math.floor(Number(roundIdx) || 0) % k) + k) % k;
        const civs = Array.isArray(blockCivs) && blockCivs.length === k ? blockCivs : null;
        return src.map((slot, i) => {
            const from = ((i - r) % k + k) % k;
            const mover = src[from];
            return Object.assign({}, JSON.parse(JSON.stringify(mover)), {
                civ: civs && civs[i] && civs[i] !== 'random' ? civs[i] : slot.civ,
                seriesKey: UIManager.seriesKeyOf(mover, from)
            });
        });
    }

    // Opens the match that just ended in the transcript analyzer, without a download
    // and a file picker in between. The analyzer keeps the text in memory; the stored
    // copy goes as it would on any other exit from the results screen.
    async watchInAnalyzer() {
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        if (!rec || !rec.hasData()) return;
        const name = `${rec.matchId || 'match'}-transcripts.jsonl`;
        let text;
        try { text = await (await rec.exportBlob()).text(); }
        catch (e) { console.warn('[analyzer] export failed', e); this.showErrorMessage(t('an.badFile')); return; }
        // The stored copy stays: the analyzer's Back leads to the results screen again
        // (build 1177), where the transcript can still be saved and another moment opened.
        // It goes when the results screen is left for good, as the notice there says.
        this.anOpen();
        this._anFromSummary = true;
        this.anBackLabel();
        this.anStopPlay();
        try { this.analyzer.load(text, name); }
        catch (e) { console.warn('[analyzer] load failed', e); this.showErrorMessage(t('an.badFile')); return; }
        this._anFramed = false;
        this.resetChartCache();
        this.anRender();
    }

    // ---- Lineup card -----------------------------------------------------------
    // Who plays, served by what, checked or not, and on which contract: the facts that
    // decide how a result may be read, shown before the first turn rather than found
    // in the header afterwards. Built from the setup first, then again from the
    // transcript header once each server has named itself, so it shows what the
    // record will say. `servedBy` undefined means the server has not been asked yet.
    lineupRows(setup, header) {
        return (setup || []).map((s, i) => {
            if (s.type !== 'llm') return { civ: s.civ, seat: i, rule: true, profile: s.profile || 'standard' };
            const p = header && header.players && header.players[i];
            const st = (p && p.settings) || null, c = s.connection || {};
            const pick = (fromHeader, fromSetup) => (st ? fromHeader : fromSetup);
            return {
                civ: s.civ, seat: i,
                name: (p && p.name) || c.name || '?',
                // The same public form the header records: a local file path is cut to
                // its file name, so a user folder never appears on screen.
                model: (p && p.model) || (c.model && typeof OpenAIAIManager !== 'undefined'
                    ? OpenAIAIManager.publicModelId(c.model) : c.model) || null,
                servedBy: st ? (st.servedBy || null) : undefined,
                // The protocol the seat speaks, which is not who serves it (b1026).
                protocol: pick(st && st.provider, typeof OpenAIAIManager !== 'undefined'
                    ? OpenAIAIManager.resolveProvider(c) : c.provider) || null,
                preflight: pick(st && st.preflight, c.preflight) || null,
                context: pick(st && st.contextBudget, c.contextSize) || null,
                reasoning: this.shownReasoning(pick(st && st.reasoning, c.reasoning), pick(st && st.extraBody, c.extraBody)),
                soft: !!pick(st && st.toolFallback, c.toolFallback),
                lanes: pick(st && st.lanes, c.lanes) || 1
            };
        });
    }

    // The effort a seat is shown with (b1358, asp67): a "reasoning_effort" in the extra
    // body trumps the select. The extra body is merged into the request after the
    // select's value, so that is the one the server gets. chat_template_kwargs' is read
    // before a top-level one. Display only: what is sent is not changed here.
    shownReasoning(reasoning, extraBody) {
        let x = extraBody;
        if (typeof x === 'string') x = this.parseExtraBody(x).value;
        const ok = v => v != null && v !== '' && typeof v !== 'object';
        if (x && typeof x === 'object') {
            const k = x.chat_template_kwargs;
            if (k && typeof k === 'object' && ok(k.reasoning_effort)) return String(k.reasoning_effort);
            if (ok(x.reasoning_effort)) return String(x.reasoning_effort);
        }
        return ok(reasoning) ? String(reasoning) : null;
    }

    renderArenaLineup(host, setup, header, spec) {
        if (!host) return null;
        const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
        let card = host.querySelector('.arena-lineup');
        if (!card) { card = el('div', 'arena-lineup'); host.appendChild(card); }
        card.textContent = '';
        const head = el('div', 'lu-head');
        head.append(el('span', 'lu-title', t('lu.title')));
        const meta = [];
        if (spec && spec.preset === 'quick-match') meta.push(t('lu.quick'));
        meta.push(spec && spec.turnBased ? t('lu.turnBased') : t('lu.realTime'));
        if (spec && spec.turnBased && spec.lockstepSliceMs) meta.push(t('lu.lockstep', { n: spec.lockstepSliceMs / 1000 }));
        if (spec && spec.seed) meta.push(t('lu.seed', { seed: spec.seed }));
        head.append(el('span', 'lu-meta', meta.join(' · ')));
        card.append(head);
        this.lineupRows(setup, header).forEach(r => {
            const row = el('div', 'lu-seat');
            const badge = el('span', 'lu-badge');
            badge.innerHTML = this.teamDotHtml ? this.teamDotHtml(r.seat, 9) : '';
            const who = el('div', 'lu-who');
            who.append(el('span', 'lu-name', r.rule ? this.ruleBasedName(r.profile, t('lu.rule')) : r.name),
                       el('span', 'lu-civ', t('civ.' + r.civ + '.name')));
            if (!r.rule && r.model && r.model !== r.name) who.append(el('span', 'lu-model', r.model));
            const tags = el('div', 'lu-tags');
            const tag = (text, cls, tip) => { const e = el('span', 'lu-tag' + (cls ? ' ' + cls : ''), text); if (tip) e.title = tip; tags.append(e); };
            if (r.rule) tag(t('lu.ruleTag'), 'quiet');
            else {
                const PROTOCOL = { openai: 'OpenAI', anthropic: 'Anthropic', ollama: 'Ollama', google: 'Google' };
                if (r.protocol) tag(t('lu.protocol', { p: PROTOCOL[r.protocol] || r.protocol }), 'quiet');
                if (r.servedBy === undefined) tag(t('lu.asking'), 'quiet');
                else if (r.servedBy) tag(t('lu.served', { s: r.servedBy }));
                if (r.preflight && r.preflight.ok) tag(t('lu.checked'), 'ok');
                else if (r.preflight) tag(t('lu.checkFailed', { code: this.checkFailWhy(r.preflight) }), 'warn');
                else tag(t('lu.unchecked'), 'quiet', t('lu.uncheckedTip'));
                if (r.context) tag(t('lu.ctx', { n: r.context >= 1024 ? Math.round(r.context / 1024) + 'k' : r.context }));
                if (r.reasoning) tag(t('lu.reasoning', { v: r.reasoning }));
                if (r.soft) tag(t('lu.soft'), 'warn', t('lu.softTip'));
                if (r.lanes > 1) tag(t('lu.lanes', { n: r.lanes }), 'warn');
            }
            row.append(badge, who, tags);
            card.append(row);
        });
        return card;
    }

    // Once the match runs, the card leaves the cover and stays over the opening
    // seconds, then fades. It takes no input it needs: a click only dismisses it early.
    floatArenaLineup(host) {
        const card = host && host.querySelector('.arena-lineup');
        if (!card) return;
        document.querySelectorAll('.arena-lineup.floating').forEach(e => e.remove());
        card.classList.add('floating');
        document.body.appendChild(card);
        const gone = () => { card.classList.add('fading'); setTimeout(() => card.remove(), 700); };
        card.addEventListener('click', gone, { once: true });
        setTimeout(gone, 7000);
    }

    // Collect the setup the arena engine expects (first `count` participants, 2–4).
    collectArenaSetup() {
        const cfg = this._arenaConfig;
        const ta = document.getElementById('arenaSharedPrompt');
        if (ta) cfg.prompt = ta.value;
        this.saveArenaConfig();
        const n = Math.min(4, Math.max(2, cfg.count || 4));
        return this.resolveRandomCivs(cfg.slots.slice(0, n).map(slot => this.slotToSetupEntry(slot)));
    }

    // Seats set to "Random" get a civilization drawn as the match starts: one no other seat
    // of this match has, while any is left, so each match starts with a new set (asp67,
    // 28 Oct). The slot keeps "Random"; the match and its transcript get the drawn one.
    resolveRandomCivs(entries, taken = []) {
        const all = Object.keys(this.civNames());
        const used = new Set(taken.concat(entries.filter(x => x && x.civ !== 'random').map(x => x.civ)));
        entries.forEach(x => {
            if (!x || x.civ !== 'random') return;
            const free = all.filter(c => !used.has(c));
            const pool = free.length ? free : all;
            x.civ = pool[Math.floor(Math.random() * pool.length)];
            used.add(x.civ);
        });
        return entries;
    }

    // Collect the campaign setup: the human's civ + the chosen opponents.
    collectCampaignSetup() {
        const ta = document.getElementById('arenaSharedPrompt');
        if (ta) this._arenaConfig.prompt = ta.value;
        this.saveSetup();
        const cc = this._campaignConfig;
        const opponents = this.resolveRandomCivs(cc.slots.slice(0, cc.count).map(slot => this.slotToSetupEntry(slot)), [cc.playerCiv].filter(Boolean));
        const substituted = [];
        opponents.forEach((o, i) => {
            if (!o.unconfigured) return;
            opponents[i] = { civ: o.civ, type: 'ki', substituted: true };
            substituted.push(i + 1);
        });
        if (substituted.length) this.showInfoMessage(t('ar.slotSubstituted', { n: substituted.join(', ') }));
        return { playerCiv: cc.playerCiv, opponents };
    }

    // Reset the template AND every per-slot prompt to the current default
    // (slots become derived — they follow the template from here on).
    resetArenaPrompts() {
        const def = this.getArenaDefaultPrompt();
        if (this._arenaConfig) {
            this._arenaConfig.prompt = def;
            this._arenaConfig.slots.forEach(s => { s.prompt = null; });
        }
        if (this._campaignConfig) this._campaignConfig.slots.forEach(s => { s.prompt = null; });
        const ta = document.getElementById('arenaSharedPrompt');
        if (ta) ta.value = def;
        this._tmplDiffOpen = false;
        this.saveSetup();
        this.renderArenaSlots();
        this.renderTemplateDiff();
    }

    showTutorial() {
        this.showScreen('tutorialScreen');
    }

    updateResources(resources) {
        document.getElementById('foodRes').textContent = `${t('res.food')}: ${Math.floor(resources.food)}`;
        document.getElementById('woodRes').textContent = `${t('res.wood')}: ${Math.floor(resources.wood)}`;
        document.getElementById('stoneRes').textContent = `${t('res.stone')}: ${Math.floor(resources.stone)}`;
        document.getElementById('goldRes').textContent = `${t('res.gold')}: ${Math.floor(resources.gold)}`;
        document.getElementById('popRes').textContent = `${t('res.pop')}: ${resources.population}/${resources.maxPopulation}`;
    }

    updateAge(age) {
        const key = 'age.' + age;
        document.getElementById('currentAge').textContent = t(key) !== key ? t(key) : age;
    }

    // Re-render whatever the info card is currently showing.
    //
    // updateUnitInfo only ever ran on a selection EVENT, so the card was a snapshot
    // taken the moment you clicked: watch a building being attacked and its health
    // never moved. Called from the game tick now, throttled.
    //
    // Two things it must not trample. showErrorMessage/showInfoMessage borrow this
    // same element for a few seconds and restore what was there — refreshing during
    // that window would cut the message short AND make it restore stale markup. And
    // a subject that has died should release the card rather than freeze on a
    // corpse's last numbers.
    refreshUnitInfo() {
        if (this._infoBorrowed) return;
        const s = this._infoSubject;
        if (!s || (!s.unit && !s.building && !s.node)) return;
        if (s.node) { this.updateUnitInfo(null, null, s.node.amount > 0 ? s.node : null); return; }
        const ent = s.unit || s.building;
        if (ent.health <= 0) { this.updateUnitInfo(null, null); return; }
        this.updateUnitInfo(s.unit, s.building);
    }

    updateUnitInfo(unit, building, node = null) {
        this._infoSubject = { unit: unit || null, building: building || null, node: node || null };
        const infoDiv = document.getElementById('unitInfo');
        // Broadcast mode shows the card only while something is picked (b1034).
        if (infoDiv) infoDiv.classList.toggle('has-subject', !!(unit || building || node));
        // A picked resource node is ringed on the ground while its card is up (b1036).
        if (this.game && this.game.renderer) this.game.renderer.selectedNode = node || null;
        const spectator = this.game && this.game.spectatorMode;
        // In spectator every entity belongs to a rival civ — lead with the SEAT
        // BADGE (the same mark worn on flags and shown in the leaderboard) plus the
        // civ name in the civ colour, so the card says WHOSE unit/building this is
        // even when two seats share a civ. The old plain "●" only carried colour,
        // which is identical across same-civ seats — you had to zoom to the flag.
        const ownerLine = (ent) => {
            if (!spectator || !ent || typeof getCivilization !== 'function') return '';
            const civ = getCivilization(ent.civilization);
            if (!civ) return '';
            const col = this.identityHex(ent.owner, ent.civilization, ent.seat);
            const badge = (ent.seat != null && this.teamDotHtml) ? this.teamDotHtml(ent.seat, 9) : '●';
            return `<span style="color:${col};font-weight:bold;">${badge} ${tg(civ.name)}</span><br>`;
        };
        // What a trebuchet does, either engine (b1110): it throws at towers only.
        const siegeLines = (e) => `🏹 ${t('ui.engine.' + (e.advanced ? 'advanced' : 'simple'))}<br>`
            + `⚔️ ${t('ui.throw', { dmg: e.siegeAttack || e.attack, s: Math.round((e.reloadMs || 6000) / 1000) })}<br>`
            + `🎯 ${t('ui.range')}: ${+(e.range || 0).toFixed(1)}<br>`
            + `👁️ ${t('ui.watch', { n: e.watch || 0 })}<br>`;
        if (unit) {
            let html = ownerLine(unit);
            html += `<strong>${tg(unit.name)}</strong> <em>${this.getUnitTypeDescription(unit.unitType)}</em><br>`;
            html += `❤️ ${t('ui.health')}: ${Math.floor(unit.health)}/${unit.maxHealth}<br>`;
            if (unit.unitType === 'siege') {
                html += siegeLines(unit);
                html += `💨 ${t('ui.speed')}: ${unit.speed}<br>`;
                infoDiv.innerHTML = html;
                this.renderSpectatorSoundCaption(infoDiv);
                return;
            }
            html += `⚔️ ${t('ui.attack')}: ${unit.attack}<br>`;
            html += `💨 ${t('ui.speed')}: ${unit.speed}<br>`;
            if (unit.range > 1) {
                html += `🎯 ${t('ui.range')}: ${unit.range}<br>`;
            }
            infoDiv.innerHTML = html;
        } else if (building) {
            let html = ownerLine(building);
            html += `<strong>${tg(building.name)}</strong><br>`;
            html += `❤️ ${t('ui.health')}: ${Math.floor(building.health)}/${building.maxHealth}<br>`;
            // A site shows how far along it is (b1110); a tower its volley, a trebuchet
            // its throw. Every building used to show its name and health only.
            if (building.underConstruction) {
                const pct = Math.round(Math.min(1, (building.buildProgress || 0) / (building.buildTime || 10000)) * 100);
                html += `🏗️ ${t('ui.underConstruction', { pct })}<br>`;
            } else if (building.type === 'tower') {
                const arrows = typeof towerPower === 'function' ? towerPower(building.age).arrows : 1;
                html += `⚔️ ${t('ui.volley', { n: arrows, dmg: building.attack })}<br>`;
                html += `🎯 ${t('ui.range')}: ${building.range}<br>`;
            } else if (typeof isTrebuchetBuilding === 'function' && isTrebuchetBuilding(building.type)) {
                html += siegeLines(building);
            }
            html += `<em>${this.getBuildingTypeDescription(building.type)}</em>`;
            infoDiv.innerHTML = html;
        } else if (node) {
            // A resource node: what it is and how much is left (b1034).
            infoDiv.innerHTML = `<strong>${t('res.' + node.type)}</strong><br>${t('ui.remaining', { n: Math.max(0, Math.floor(node.amount)) })}`;
        } else {
            infoDiv.innerHTML = spectator
                ? `<p style="color:#4ecca3;font-weight:bold;">${t('spec.hint')}</p>`
                : `<p>${t('hud.selectHint')}</p>`;
        }
        this.renderSpectatorSoundCaption(infoDiv);
    }

    // ---- Chronicle captions (review #11) -------------------------------------
    // A visual setting, not an audio one: sound captions appear only while sound
    // plays, which is the wrong place for "who just lost their Town Center". Notable
    // entries (weight 2+) are shown one at a time, five seconds each, in the order they
    // happened; a backlog is thinned to the decisive ones rather than played late.
    captionsOn() { return this.intentOn(); }   // one button: Intent shows both
    // U2: 3-state Intent filter: 'all' (default) -> 'key' (Tactics & Errors) -> 'off'
    intentMode() {
        const v = this.viewPreferences().intent;
        if (v === false || v === 'off') return 'off';
        if (v === 'key') return 'key';
        return 'all';
    }
    intentOn() { return this.intentMode() !== 'off'; }
    // A bubble's point was in view within the last frames (see drawIntentOverlay).
    intentBubblesInView() { return this.intentOn() && Date.now() - (this._intentInViewAt || 0) < 400; }
    toggleIntentLayer() {
        const p = this.viewPreferences();
        const cur = this.intentMode();
        const next = cur === 'all' ? 'key' : cur === 'key' ? false : true;
        p.intent = next;
        this.saveViewPreferences();
        if (!this.intentOn()) { this._chronicleQueue = []; clearTimeout(this._chronicleTimer); this._chronicleTimer = null; document.getElementById('chronicleCaption')?.remove(); }
        this.refreshIntentButton();
    }
    refreshIntentButton() {
        const btn = document.getElementById('intentBtn');
        if (!btn) return;
        const mode = this.intentMode(), on = mode !== 'off';
        btn.classList.toggle('sb-on', on);
        btn.classList.toggle('sb-key', mode === 'key');
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.textContent = mode === 'key' ? t('spec.intentKey') : t('spec.intent');
        btn.title = mode === 'key' ? t('spec.intentKeyTitle') : t('spec.intentTitle');
    }
    // One overlay over the canvas, redrawn every frame while anything is showing: the
    // camera moves, so positions are projected fresh each time.
    startIntentOverlay(hostEl = null) {
        this.stopIntentOverlay();
        const host = hostEl || (this.game.renderer && this.game.renderer.container);
        if (!host) return;
        const ov = document.createElement('div');
        ov.id = 'intentOverlay';
        ov.className = 'intent-overlay';
        ov.innerHTML = '<svg class="intent-svg" aria-hidden="true"></svg><div class="intent-bubbles"></div>';
        host.appendChild(ov);
        const svg = ov.firstChild, box = ov.lastChild, NS = 'http://www.w3.org/2000/svg';
        const tick = () => {
            if (!this._intentRaf) return;
            this._intentRaf = requestAnimationFrame(tick);
            this.drawIntentOverlay(svg, box, NS);
        };
        this._intentRaf = requestAnimationFrame(tick);
    }
    placeBroadcastIntents(svg,box,frame,panels,view) {
        const {vw,vh,top}=view, n=frame.bubbles.length;
        // offsetWidth ignores the CSS scale on the card. Read all transformed
        // sizes together, before writing any positions or drawing leader lines.
        const cards=Array.from(box.children,(el,i)=>{
            const q=el.getBoundingClientRect();
            const b=frame.bubbles[i];
            const prev=box._broadcastPositions?.[i];
            const previous=b && prev && prev.seat===b.seat && prev.text===b.text &&
                Math.hypot(prev.x-b.x,prev.y-b.ay)<48 ? prev.rect : null;
            return {el,b,previous,w:Math.ceil(q.width),h:Math.ceil(q.height),plan:!b,
                x:b ? b.x : el.dataset.slot==='1' ? vw : 0, y:b ? b.ay : top,
                away:b?.away, tall:b?.lift || b?.action==='train_unit' || b?.action==='research_tech'};
        });
        // Keep the edge plans in their slots when the corners are free.
        const ordered=cards.slice(n).concat(cards.slice(0,n));
        const layout=IntentLayer.broadcastLayout(ordered,panels,view);
        box._broadcastPositions=frame.bubbles.map((b,i)=>({
            seat:b.seat,text:b.text,x:b.x,y:b.ay,rect:layout[i+ordered.length-n]
        }));
        ordered.forEach((card,i)=>{
            const q=layout[i], el=card.el;
            if (card.plan) {
                el.style.left=q.left+'px';
                el.style.top=q.top+'px';
                return;
            }
            el.style.left=(q.left+q.right)/2+'px';
            el.style.top=(q.bottom+view.lift)+'px';
            if (card.away) return;

            // Link the nearest edge to the event, stopping short of the unit.
            const x=Math.max(q.left,Math.min(q.right,card.x));
            const y=Math.max(q.top,Math.min(q.bottom,card.y));
            const dx=card.x-x,dy=card.y-y,len=Math.hypot(dx,dy);
            if (len<40) return;
            const b=card.b;
            // Keep the pointer off roofs, nameplates and the ring itself.
            const reach=Math.min(80,len*.5,Math.max(20,len-view.unit*(card.tall?9:2.5)));
            const line=document.createElementNS('http://www.w3.org/2000/svg','line');
            line.setAttribute('class','intent-leader');
            line.setAttribute('x1',x); line.setAttribute('y1',y);
            line.setAttribute('x2',x+reach*dx/len); line.setAttribute('y2',y+reach*dy/len);
            line.setAttribute('stroke',b.color);
            line.setAttribute('opacity',b.opacity*.78);
            svg.appendChild(line);
        });
    }

    drawIntentOverlay(svg, box, NS = 'http://www.w3.org/2000/svg') {
        const layer = this.intentLayer, r = this.game.renderer;
        svg.innerHTML = '';
        if (r && r.worldToScreen) this.drawStrategic(svg, NS);
        if (r && r.worldToScreen) this.drawSeatGhosts(svg, NS);
        if (r && r.worldToScreen && this.intentOn()) this.drawEvalMarks(svg, NS);
        if (!layer || !r || !r.worldToScreen || !this.intentOn() || this._intentMarksOnly) { box.innerHTML = ''; return; }
        // The marks themselves lie on the ground, drawn by the renderer (intentMarks);
        // only the bubbles are screen-space.
        // A point behind the camera still has a direction to pin its bubble to.
        const f = layer.frame((x, z) => r.worldToScreen(x, 0, z) || (r.offscreenDirection ? r.offscreenDirection(x, 0, z) : null), Date.now(),
            { focus: r.cameraTarget, w: r.canvas.clientWidth, h: r.canvas.clientHeight, mode: this.intentMode() });
        const broadcast = this.broadcastOn && this.broadcastOn();
        const canJump = !broadcast && typeof this.openTranscriptTurn === 'function';
        box.innerHTML = f.bubbles.map(b => {
            const vCls = b.refused ? (' is-refused' + (b.verdict ? ' is-' + b.verdict : '')) : '';
            const jump = canJump && b.refused && b.turnNum != null
                ? ` is-clickable" onclick="game.ui.openTranscriptTurn(${this.jsArg(b.seat)}, ${Number(b.turnNum)})" title="${this.escapeHtml(t('bench.open'))}"`
                : '"';
            return '<div class="intent-bubble' + (b.summary ? ' summary' : '') + (b.lines ? ' merged' : '') + vCls + jump + ' style="left:' + Math.round(b.x) + 'px;top:' + Math.round(b.y) + 'px;opacity:'
                + b.opacity.toFixed(2) + ';--seat:' + b.band + '">' + this.chronicleSeatHtml(b.seat)
                + (b.lines ? b.lines.map(l => '<span class="intent-line' + (l.summary ? ' summary' : '') + (l.refused ? ' is-refused' : '') + '">' + this.intentBodyHtml(Object.assign({ seat: b.seat }, l)) + '</span>').join('') : this.intentBodyHtml(b))
                + '</div>';
        }).join('')
            + (f.plans || []).map(q => '<div class="intent-bubble intent-plan" data-slot="' + q.slot + '" style="opacity:' + q.opacity.toFixed(2) + ';--seat:' + q.band + '">'
                + this.chronicleSeatHtml(q.seat) + ' <span class="intent-call">' + this.escapeHtml(t('log.plan')) + '</span>'
                + (q.objective ? '<span class="intent-objective">\u{1F3AF} ' + this.escapeHtml(q.objective) + '</span>' : '')
                + (q.steps.length ? '<ol class="intent-steps">' + q.steps.map(x => '<li>' + this.escapeHtml(x) + '</li>').join('') + '</ol>' : '')
                + '</div>').join('');
        if (!box.children.length) { box._broadcastPositions=null; return; }
        // Laid out again with the sizes the bubbles were actually drawn at. Every bubble is
        // kept inside the view: one whose point is off screen rests on the edge in the
        // direction it lies, so a seat acting out of shot is still heard from. A bubble
        // near an edge keeps its width rather than squeezing into a column. Then stacked
        // -- the layer can only estimate sizes, and an estimate too small let one bubble
        // cover another's reason.
        //
        // A bubble stands 18px above its point (the CSS transform), so its top is
        // y - 18 - h. The top margin clears whatever bar runs along the top -- the arena's
        // status bar, the game's resource bar, the broadcast board -- measured, not assumed:
        // a fixed 56px let bubbles slip under a status bar that the UI size and its own
        // wrapping make taller.
        const els = box.children, pad = 6, LIFT = 18;
        const vw = box.clientWidth || r.canvas.clientWidth, vh = box.clientHeight || r.canvas.clientHeight;
        const top0 = box.getBoundingClientRect().top;
        let TOP = 56;
        for (const sel of ['.spectator-statusbar', '#topHUD', '.broadcast-board']) {
            const el = document.querySelector(sel);
            if (!el || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
            const q = el.getBoundingClientRect();
            if (q.height > 0 && q.top - top0 < vh * 0.25) TOP = Math.max(TOP, q.bottom - top0 + pad);
        }
        // For the auto camera: a bubble whose own point is in view is being read, and the
        // director holds its shot for it (Director.readingHold).
        if (f.bubbles.some(b => b.x >= 0 && b.x <= vw && b.ay >= 0 && b.ay <= vh)) this._intentInViewAt = Date.now();
        // The panels over the map -- the decisions on the left, the leaderboard and the
        // minimap on the right, the transcript and the unit card -- are not free ground: a
        // bubble under one was unreadable. One that would meet a panel is moved out beside
        // it, toward the middle of the view; before stacking, and again after, since
        // stacking can raise a bubble into one.
        const ov = box.getBoundingClientRect();
        // Shown: drawn with a width, and either in the flow of a shown parent or fixed to
        // the window. A fixed element has no offsetParent, shown or not, so asking for one
        // alone dropped the unit card and the comparison strip from this list (b1307),
        // which is the mistake the top bar's own check below already knew of. The second
        // camera's picture was not on the list at all.
        const panels = ['aiDecisionLog', 'spectatorLeaderboard', 'minimap', 'transcriptViewer', 'unitInfo', 'benchMatrix', 'raceChart', 'compareStrip', 'secondCam']
            .map(id => document.getElementById(id))
            .filter(el => el && el.offsetWidth > 0 && (el.offsetParent !== null || getComputedStyle(el).position === 'fixed'))
            .map(el => { const q = el.getBoundingClientRect();
                return { left: q.left - ov.left, right: q.right - ov.left, top: q.top - ov.top, bottom: q.bottom - ov.top }; });
        if (broadcast) {
            for (const id of ['broadcastWonder','chronicleCaption','cameraControls']) {
                const q=document.getElementById(id)?.getBoundingClientRect();
                if (q?.width && q.height) panels.push({left:q.left-ov.left,right:q.right-ov.left,
                    top:q.top-ov.top,bottom:q.bottom-ov.top});
            }
            return this.placeBroadcastIntents(svg,box,f,panels,{
                vw,vh,top:TOP,pad,lift:LIFT,unit:r._halfH>0 ? vh/(2*r._halfH) : 0,
                sources:f.shapes.map(s=>s.from)
            });
        }
        // The plans: slot 0 on the left edge, slot 1 on the right, under the top bar -- or
        // beside a panel standing there. Placed first, and then free ground no more: the
        // turn's bubbles keep off them as they keep off the panels.
        // In a narrow view the panels can push both into the same gap: the second then
        // goes below the first.
        const plansPlaced = [], fixed = panels.slice();
        for (const el of box.querySelectorAll('.intent-plan')) {
            const right = el.dataset.slot === '1';
            el.style.top = TOP + 'px';
            el.style.left = pad + 'px';
            const q = el.getBoundingClientRect(), w = q.width, h = q.height;
            let x = right ? vw - pad - w : pad, y = TOP;
            for (const p of fixed) if (y < p.bottom && y + h > p.top && x < p.right && x + w > p.left) x = right ? p.left - pad - w : p.right + pad;
            for (const p of plansPlaced) if (x < p.right && x + w > p.left && y < p.bottom && y + h > p.top) y = p.bottom + pad;
            el.style.left = Math.round(x) + 'px';
            el.style.top = Math.round(y) + 'px';
            const rect = { left: x, right: x + w, top: y, bottom: y + h };
            plansPlaced.push(rect); panels.push(rect);
        }
        if (f.bubbles.length) {
            const boxes = f.bubbles.map((b, k) => {
                const w = els[k].offsetWidth, h = els[k].offsetHeight;
                const x = vw > w + 2 * pad ? Math.max(pad + w / 2, Math.min(vw - pad - w / 2, b.x)) : b.x;
                // On a building or a resource the bubble's bottom goes where its top was.
                const ay = b.ay - (b.lift ? h : 0);
                const y = vh > h + TOP + pad + LIFT ? Math.max(TOP + LIFT + h, Math.min(vh - pad + LIFT, ay)) : ay;
                return { x, y, w, h };
            });
            // Off the panels: beside one, or above it where neither side is free
            // (IntentLayer.clear). It gives the point back too, since "above" moves it.
            const view = { vw, pad, lift: LIFT, top: TOP };
            const avoid = (bx, y) => {
                const c = IntentLayer.clear(bx, y, panels, view);
                bx.x = vw > bx.w + 2 * pad ? Math.max(pad + bx.w / 2, Math.min(vw - pad - bx.w / 2, c.x)) : c.x;
                return c.y;
            };
            boxes.forEach(bx => { bx.y = avoid(bx, bx.y); });
            const ys = IntentLayer.stack(boxes, 4, TOP + LIFT);
            boxes.forEach((bx, k) => { ys[k] = avoid(bx, ys[k]); });
            boxes.forEach((bx, k) => { els[k].style.left = Math.round(bx.x) + 'px'; els[k].style.top = Math.round(ys[k]) + 'px'; });
        }
    }
    // The decisions log's names for actions, and the detail it puts after one ("(Wood)",
    // "(Militia)"). Shared with the intent bubbles, which name a command the same way
    // when the model gave no reason for it.
    logActionNames() {
        return {
            train_unit: t('log.train_unit'),
            research_tech: t('log.research_tech'),
            upgrade_age: t('log.upgrade_age'),
            build_structure: t('log.build_structure'),
            move_units: t('log.move_units'),
            attack_target: t('log.attack_target'),
            wait: t('log.wait'),
            self_heal: t('log.self_heal'),
            paused: t('log.paused'),
            resumed: t('log.resumed'),
            defeated: t('log.defeated'),
            explore: t('log.explore'),
            round_missed: t('log.round_missed'),
            lane_answer_dropped: t('log.lane_answer_dropped'),
            assign_workers: t('log.assign_workers'),
            delete_unit: t('log.delete_unit'),
            destroy_building: t('log.destroy_building'),
            // Failure tags. These render in the log exactly like an action does, so
            // they belong in the same table — they were emitted as pre-baked English
            // strings and stayed English in every language.
            no_action_provided: t('log.no_action_provided'),
            plan_only: t('log.plan_only'),
            command_limit: t('log.command_limit'),
            malformed_action: t('log.malformed_action'),
            reply_truncated: t('log.reply_truncated'),
            tool_call_failed: t('log.tool_call_failed'),
            request_failed: t('log.request_failed'),
            fallback_rule_based: t('log.fallback_rule_based')
        };
    }
    logDetail(pp, playerId) {
        pp = pp || {};
        const hasT = pp.targetX !== undefined && pp.targetZ !== undefined;
        return pp.unitType ? ` (${this.logDetailName('unit', pp.unitType, playerId)})`
            : pp.buildingType ? ` (${this.logDetailName('building', pp.buildingType, playerId)})`
            : pp.techId ? ` (${this.logDetailName('tech', pp.techId, playerId)})`
            : pp.resourceType ? ` (${this.logDetailName('resource', pp.resourceType, playerId)})`
            : hasT ? ` (→ ${Math.round(pp.targetX)}, ${Math.round(pp.targetZ)})`
            : '';
    }
    // The call a bubble stands for, after the model's name: the decision log's own icon for
    // the action, then just what was called -- the unit, the building, the research, the
    // age, the resource, the tile or the target. Empty for a bubble with no call.
    // What one call's bubble says after the model's name: the call, a cross if refused,
    // and the reason. A command given without a reason is named by its call alone; the
    // old line repeated it ("Units moved (→ 120, -40)") under the chip.
    intentBodyHtml(b) {
        let vBadge = '';
        if (b.refused) {
            const v = b.verdict || 'avoidable';
            const key = v === 'invalid' ? 'intent.hallucination' : v === 'contended' ? 'intent.contended' : 'intent.constraint';
            vBadge = ' <span class="intent-verdict is-' + this.escapeHtml(v) + '" title="' + this.escapeHtml(t('spec.intentRefused')) + '">' + this.escapeHtml(t(key)) + '</span>';
        }
        // A list of allowed values comes joined by "|" with no space ("expected
        // food|wood|stone|..."): one unbroken word wider than the card, which ran out
        // past its edge. A break opportunity after each bar wraps it at the values.
        const errLine = b.refused && b.errorText
            ? '<span class="intent-err-line">' + this.escapeHtml(b.errorText).replace(/\|/g, '|<wbr>') + '</span>'
            : '';
        return this.intentCallHtml(b) + vBadge
            + (b.summary && this.intentCallHtml(b) ? '' : ' <span class="intent-reason">' + this.escapeHtml(b.summary ? this.intentSummaryText(b) : b.text) + '</span>')
            + errLine;
    }
    intentCallHtml(b) {
        if (!b || !b.action) return '';
        const label = this.logActionNames()[b.action];
        if (!label) return '';
        const icon = label.split(' ')[0], what = this.intentCallText(b);
        return ' <span class="intent-call">' + icon + (what ? ' ' + this.escapeHtml(what) : '') + '</span>';
    }
    intentCallText(b) {
        const p = b.params || {}, seat = b.seat, name = (kind, id) => id ? this.logDetailName(kind, id, seat) : '';
        const where = p.tile ? String(p.tile).toUpperCase()
            : (p.targetX !== undefined && p.targetZ !== undefined ? Math.round(p.targetX) + ', ' + Math.round(p.targetZ) : '');
        const plain = key => { const s = t(key); return s.includes(' ') ? s.slice(s.indexOf(' ') + 1) : s; };   // without its icon
        switch (b.action) {
            case 'train_unit': return name('unit', p.unitType);
            case 'build_structure': return name('building', p.buildingType);
            case 'research_tech': return name('tech', p.techId);
            case 'delete_unit': return (p.count > 1 ? p.count + '× ' : '') + name('unit', p.unitType || 'worker');
            case 'destroy_building': return name('building', p.buildingType);
            case 'explore': return where;
            case 'assign_workers': return (p.count ? p.count + ' → ' : '→ ') + (p.resourceType ? name('resource', p.resourceType) : where);
            case 'upgrade_age': {
                const order = ['stone', 'neolithic', 'bronze', 'iron'];
                const ai = ((this.game.aiManager && this.game.aiManager.aiPlayers) || []).find(a => a.id === seat);
                const next = ai ? order[order.indexOf(ai.age) + 1] : null;
                return next ? plain('age.' + next) : '';
            }
            case 'move_units':
            case 'attack_target': {
                // The target by id, alive or not: a target that fell since is still named.
                const buildings = this.game.getAllBuildings ? this.game.getAllBuildings() : [];
                const units = this.game.getAllUnits ? this.game.getAllUnits() : [];
                const hit = list => p.targetId ? list.find(e => e && String(e.id) === String(p.targetId)) : null;
                const building = hit(buildings), unit = building ? null : hit(units);
                if (building || unit) return name(building ? 'building' : 'unit', (building || unit).type);
                return where ? '→ ' + where : '';
            }
            default: return '';
        }
    }
    // A bubble for a command given without a reason: named as the log names it.
    intentSummaryText(b) {
        if (!b.action) return b.text;
        const name = this.logActionNames()[b.action];
        if (!name) return b.text;
        const detail = this.logDetail(b.params, b.seat);
        return name + (detail || (b.params && b.params.tile ? ' (' + b.params.tile + ')' : ''));
    }

    // ---- The model's view (overhaul step B1) ---------------------------------
    // One key, V, flips the 3-D view between everything and what one seat knows: its
    // fog, the rivals it can see, and ghosts where it only remembers. The seat is the
    // one the minimap's knob shows; with none pressed, the first model seat. The knob
    // and the view then stay together: another knob moves the view, the same knob again
    // (every seat) ends it. js/seat-view.js does the work; this is the switch.
    seatViewOn() { return !!(this.seatView && this.seatView.on()); }
    toggleSeatView(on = !this.seatViewOn()) {
        const g = this.game;
        if (!this.seatView || !g.spectatorMode || !g.gameStarted) return false;
        if (on) {
            let seat = g.minimapFogSeat;
            if (seat == null) {
                const ctrls = (g.openAIAIManager && g.openAIAIManager.aiControllers) || [], ais = (g.aiManager && g.aiManager.aiPlayers) || [];
                const first = ais.find(a => ctrls.some(c => c.id === a.id)) || ais[0];
                seat = first ? first.seat : null;
            }
            if (seat == null || !this.seatView.set(seat)) { this.seatView.set(null); this.refreshSeatView(); return false; }
            // The minimap shows the same seat, held there as a knob pressed by hand is. If the
            // view pressed the knob itself, it lets go of it again when it is switched off.
            this._seatViewKnob = g.minimapFogSeat == null;
            g.minimapFogSeat = seat; g._minimapFogManual = true;
            this.refreshMinimapFogKnobs();
            if (g.updateMinimap) g.updateMinimap();
        } else {
            this.seatView.set(null);
            if (this._seatViewKnob) {
                g.minimapFogSeat = null; g._minimapFogManual = false;
                this.refreshMinimapFogKnobs();
                if (g.updateMinimap) g.updateMinimap();
            }
            this._seatViewKnob = false;
        }
        this.refreshSeatView();
        return this.seatViewOn();
    }
    // Called on a timer: the view follows the knob, and its fog follows the seat's units.
    updateSeatView() {
        if (!this.seatViewOn()) return;
        const seat = this.game.minimapFogSeat;
        if (seat == null) { this.seatView.set(null); this._seatViewKnob = false; this.refreshSeatView(); return; }       // "every seat" on the minimap ends the view
        if (seat !== this.seatView.seat) { this.seatView.set(seat); this.refreshSeatView(); }
        else this.seatView.refresh();
    }
    // The badge that says whose eyes these are, mounted flush above the minimap so it stays
    // anchored directly to the visibility toggle and never obscures the map.
    refreshSeatView() {
        let el = document.getElementById('seatViewBadge');
        const eye = document.getElementById('mmEyeBtn');
        if (!this.seatViewOn()) {
            if (eye) {
                eye.classList.remove('on');
                eye.setAttribute('aria-pressed', 'false');
                eye.title = t('view.eyeBtnTip');
                eye.style.removeProperty('--seat-bg');
                eye.style.removeProperty('--seat-ink');
            }
            if (el) el.remove();
            return;
        }
        const ai = this.seatView.ai(), ctrls = (this.game.openAIAIManager && this.game.openAIAIManager.aiControllers) || [];
        const ctrl = ai && ctrls.find(c => c.id === ai.id);
        const who = (ctrl && ctrl.model && ctrl.model.name) || this.anCivName(ai && ai.civilization);
        const tb = (typeof getTeamBadge === 'function' && ai) ? getTeamBadge(ai.seat) : null;
        const seatBg = (tb && tb.fill) || this.identityHex(ai.id, ai.civilization, ai.seat);
        if (eye) {
            const hex = String(seatBg || '').replace('#', '');
            const lum = hex.length === 6 ? (0.2126 * parseInt(hex.slice(0, 2), 16) + 0.7152 * parseInt(hex.slice(2, 4), 16) + 0.0722 * parseInt(hex.slice(4, 6), 16)) : 128;
            eye.classList.add('on');
            eye.setAttribute('aria-pressed', 'true');
            eye.style.setProperty('--seat-bg', seatBg);
            eye.style.setProperty('--seat-ink', lum > 140 ? '#171a18' : '#f4f1e6');
        }
        const host = (typeof document.querySelector === 'function' && document.querySelector('.minimap')) || document.body;
        if (!el) {
            el = document.createElement('div');
            el.id = 'seatViewBadge'; el.className = 'seat-view-badge';
            el.setAttribute('role', 'status');
            host.appendChild(el);
        } else if (el.parentNode && el.parentNode !== host) {
            host.appendChild(el);
        }
        el.style.setProperty('--seat', this.legibleColor(this.identityHex(ai.id, ai.civilization, ai.seat)));
        el.style.setProperty('--seat-bg', seatBg);
        el.innerHTML = this.teamDotHtml(ai.seat, 10) + '<span>' + this.escapeHtml(t('view.badge', { who })) + '</span>';
        const st = typeof this.seatView.stats === 'function' ? this.seatView.stats() : null;
        const tipParts = [who];
        if (st) {
            tipParts.push(t('view.exploredPct', { pct: st.exploredPct }));
            tipParts.push(st.staleCount ? t('view.staleGhosts', { n: st.staleCount, s: st.oldestSec }) : t('view.noGhosts'));
        }
        tipParts.push('V');
        el.title = tipParts.join(' · ');
        if (eye) eye.title = tipParts.join(' · ');
    }
    // U3: Model View renders remembered enemy units & buildings as 3D translucent ghosts
    // (_fade = 0.4, matching the Transcript Viewer) with each unit's real-time last-seen age
    // and steady observed travel heading (from sightedAt -> lastSeen, never leaking hidden motion).
    drawSeatGhosts(svg, NS) {
        if (!this.seatViewOn()) return;
        const r = this.game.renderer;
        if (typeof this.seatView.realityGhosts !== 'function') return;
        const ghosts = this.seatView.realityGhosts();
        if (!ghosts.length) return;
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'seat-ghosts');
        const ais = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        for (const q of ghosts) {
            const p = r.worldToScreen(q.x, 0, q.z);
            if (!p) continue;
            const owner = ais.find(a => a.id === q.owner);
            const tb = (owner && typeof getTeamBadge === 'function') ? getTeamBadge(owner.seat) : null;
            const color = (tb && tb.fill) || (owner ? this.legibleColor(this.identityHex(owner.id, owner.civilization, owner.seat)) : '#cfd8e3');
            if (q.heading) {
                const tp = r.worldToScreen(q.x + q.heading.dx * 4.5, 0, q.z + q.heading.dz * 4.5);
                if (tp) {
                    const sdx = tp.x - p.x, sdy = tp.y - p.y, slen = Math.hypot(sdx, sdy);
                    if (slen > 6) {
                        const ux = sdx / slen, uy = sdy / slen;
                        const len = Math.min(28, Math.max(14, slen));
                        const x2 = p.x + ux * len, y2 = p.y + uy * len;
                        const ln = document.createElementNS(NS, 'line');
                        ln.setAttribute('x1', p.x.toFixed(1)); ln.setAttribute('y1', p.y.toFixed(1));
                        ln.setAttribute('x2', x2.toFixed(1)); ln.setAttribute('y2', y2.toFixed(1));
                        ln.setAttribute('class', 'seat-ghost-tether');
                        ln.setAttribute('stroke', color);
                        g.appendChild(ln);
                        const ah = 5, aw = 3.5;
                        const head = document.createElementNS(NS, 'polygon');
                        head.setAttribute('points',
                            `${x2.toFixed(1)},${y2.toFixed(1)} `
                            + `${(x2 - ux * ah - uy * aw).toFixed(1)},${(y2 - uy * ah + ux * aw).toFixed(1)} `
                            + `${(x2 - ux * ah + uy * aw).toFixed(1)},${(y2 - uy * ah - ux * aw).toFixed(1)}`);
                        head.setAttribute('fill', color);
                        head.setAttribute('class', 'seat-ghost-real');
                        g.appendChild(head);
                    }
                }
            }
            if (q.ageSec != null) {
                const lbl = document.createElementNS(NS, 'text');
                lbl.setAttribute('x', p.x.toFixed(1)); lbl.setAttribute('y', (p.y - 12).toFixed(1));
                lbl.setAttribute('text-anchor', 'middle');
                lbl.setAttribute('class', 'seat-ghost-age');
                lbl.textContent = q.ageSec + 's';
                g.appendChild(lbl);
            }
        }
        svg.appendChild(g);
    }

    // Evaluation marks in the world (overhaul step B4): a tick where a plan step was
    // carried out, an arrow from the responders to the threat their order answers, and a
    // plate over a finished battle with what each side lost. What they say comes from the
    // ledger and the chronicle (js/eval/marks.js); here they are placed and drawn. Part of
    // the story layer: the Intent switch hides them with the rest.
    evalMarkPlace(m) {
        const ai = ((this.game.aiManager && this.game.aiManager.aiPlayers) || []).find(a => a.id === m.id);
        if (!ai) return null;
        const L = this.intentLayer, by = m.by || {};
        if (m.kind === 'answer') {
            // From the fighting units, where the order sent some; a tower or a repair stands at the threat.
            const sent = by.action === 'attack_target' || by.action === 'move_units';
            return { at: m.to, from: sent && L ? L.centroid((ai.units || []).filter(u => u.type !== 'worker')) : null };
        }
        if (by.x != null && by.z != null) return { at: { x: by.x, z: by.z }, from: null };
        // An order that names no place: the building that carries it out, as the intent layer finds it.
        const at = L ? L.home(ai, by.action, { unitType: by.name, techId: by.name }) : null;
        return at ? { at, from: null } : null;
    }
    drawEvalMarks(svg, NS) {
        const M = this.evalMarks, r = this.game.renderer;
        if (!M || !M.marks.length || !this.game.spectatorMode || !this.game.gameStarted) return;
        const items = M.frame((x, z) => r.worldToScreen(x, 0, z), m => this.evalMarkPlace(m));
        if (!items.length) return;
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'eval-marks');
        const el = (tag, attrs, parent = g) => {
            const e = document.createElementNS(NS, tag);
            for (const k in attrs) e.setAttribute(k, attrs[k]);
            parent.appendChild(e);
            return e;
        };
        const ais = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        const ink = id => { const ai = ais.find(a => a.id === id); return ai ? this.legibleColor(this.identityHex(ai.id, ai.civilization, ai.seat)) : '#e8eef7'; };
        // The civilization's name without the emblem in front of it: the plate has the seat's colour for that.
        const who = id => { const ai = ais.find(a => a.id === id); return ai ? String(this.civNames()[ai.civilization] || ai.civilization).replace(/^[^\p{L}]+/u, '') : '?'; };
        // A line of text on a dark plate, centred on x, its top at `top` or lower. The marks'
        // plates stand UNDER their point: the intent bubbles stand above it, and the two
        // used to lie on top of each other. A plate that would cover one already placed
        // (two steps carried out at the same building) goes under it.
        const placed = [], H = 22, GAP = 3;
        const plate = (parent, x, top, parts, cls) => {
            const w = Math.max(40, parts.reduce((n, p) => n + p.text.length, 0) * 6.6 + 16);
            let y = top, moved = true;
            while (moved) {
                moved = false;
                for (const q of placed) if (x - w / 2 < q.x1 && x + w / 2 > q.x0 && y < q.y1 + GAP && y + H > q.y0 - GAP) { y = q.y1 + GAP; moved = true; }
            }
            placed.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + H });
            el('rect', { x: (x - w / 2).toFixed(1), y: y.toFixed(1), width: w.toFixed(1), height: H, rx: 5, class: 'eval-plate ' + cls }, parent);
            const text = el('text', { x: x.toFixed(1), y: (y + 15).toFixed(1), 'text-anchor': 'middle', class: 'eval-text' }, parent);
            for (const p of parts) { const s = el('tspan', p.fill ? { fill: p.fill } : {}, text); s.textContent = p.text; }
        };
        const ticks = [];   // one tick per place, however many steps were carried out there
        for (const m of items) {
            const mg = el('g', { opacity: m.opacity.toFixed(2), class: 'eval-mark eval-' + m.kind });
            if (m.kind === 'step') {
                // The tick is for a step that is carried out: all it commits to. An order that
                // did part of one is named as that, without a tick (scale v3).
                const whole = !(m.of > 1) || m.met >= m.of;
                if (whole && !ticks.some(q => Math.abs(q.x - m.x) < 8 && Math.abs(q.y - m.y) < 8)) {
                    ticks.push({ x: m.x, y: m.y });
                    el('circle', { cx: m.x.toFixed(1), cy: (m.y + 20).toFixed(1), r: 11, class: 'eval-tick', stroke: ink(m.id) }, mg);
                    el('path', { d: `M${(m.x - 5).toFixed(1)} ${(m.y + 20).toFixed(1)} l3.5 4 l6.5 -8`, class: 'eval-tick-mark' }, mg);
                }
                plate(mg, m.x, m.y + 36, [{ text: (whole ? t('mark.step') : t('mark.stepPart', { met: m.met, of: m.of })) + ' ' }, { text: m.text, fill: '#ffffff' }], 'is-step');
            } else if (m.kind === 'answer') {
                if (m.from) {
                    const dx = m.x - m.from.x, dy = m.y - m.from.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
                    el('line', { x1: m.from.x.toFixed(1), y1: m.from.y.toFixed(1), x2: (m.x - ux * 12).toFixed(1), y2: (m.y - uy * 12).toFixed(1), class: 'eval-arrow' }, mg);
                    el('polygon', { points: [[m.x, m.y], [m.x - ux * 14 - uy * 7, m.y - uy * 14 + ux * 7], [m.x - ux * 14 + uy * 7, m.y - uy * 14 - ux * 7]]
                        .map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), class: 'eval-arrow-head' }, mg);
                }
                plate(mg, m.x, m.y + 16, [{ text: who(m.id) + ' ', fill: ink(m.id) },
                    { text: m.wonder ? t('mark.answerWonder') : t('mark.answer', { what: m.what.map(x => tg(String(x).replace(/_/g, ' '))).join(', ') }) }], 'is-answer');
            } else {
                const parts = [{ text: '⚔ ' }];
                m.sides.forEach((s, k) => { if (k) parts.push({ text: ' · ' }); parts.push({ text: t('mark.lost', { who: who(s.id), n: s.lost }), fill: ink(s.id) }); });
                plate(mg, m.x, m.y + 16, parts, 'is-battle');
            }
        }
        svg.appendChild(g);
    }

    // The strategic zoom layer (review #12): bases, armies with their counts, and live
    // battles, fading in as the view widens. Drawn under the intent arrows.
    drawStrategic(svg, NS) {
        const L = this.strategicLayer, r = this.game.renderer;
        if (!L || !r) return;
        const fade = StrategicLayer.fade(r._halfH || 0);
        if (fade <= 0) return;
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'strat');
        g.setAttribute('opacity', fade.toFixed(2));
        const at = (x, z) => r.worldToScreen(x, 0, z);
        const el = (tag, attrs, parent = g) => {
            const e = document.createElementNS(NS, tag);
            for (const k in attrs) e.setAttribute(k, attrs[k]);
            parent.appendChild(e);
            return e;
        };
        // The seat's badge exactly as the leaderboard shows it: its fill, its rim.
        const badge = (seat, id, x, y, size) => {
            const b = typeof getTeamBadge === 'function' ? getTeamBadge(seat) : null;
            const d = (b && typeof TEAM_BADGE_SHAPES !== 'undefined' && TEAM_BADGE_SHAPES[b.shape]) || 'M3.5 12 A8.5 8.5 0 1 1 20.5 12 A8.5 8.5 0 1 1 3.5 12 Z';
            el('path', { d, transform: `translate(${x - size / 2},${y - size / 2}) scale(${size / 24})`,
                fill: (b && b.fill) || this.identityHex(id, null, seat), stroke: (b && b.rim) || '#222',
                'stroke-width': '2', 'vector-effect': 'non-scaling-stroke' });   // screen pixels, whatever the size
            return b;
        };
        const text = (x, y, s, size) => {
            const tx = document.createElementNS(NS, 'text');
            tx.setAttribute('x', x); tx.setAttribute('y', y); tx.setAttribute('font-size', size);
            tx.setAttribute('text-anchor', 'middle'); tx.setAttribute('class', 'strat-n');
            tx.textContent = s;
            g.appendChild(tx);
        };
        // A battle's ring lies on the ground like every other ring (b1008): the same
        // on-screen size as before (16-30 px across the view's height at any zoom), but a
        // circle in the world projected through the camera, not a disc facing it.
        const worldPerPx = (2 * (r._halfH || 30)) / Math.max(1, (r.canvas && r.canvas.clientHeight) || 600);
        for (const b of L.battles) {
            const p = at(b.x, b.z);
            if (!p) continue;
            const R = (16 + Math.min(14, Math.sqrt(b.n) * 2)) * worldPerPx, pts = [];
            for (let k = 0; k < 32; k++) {
                const q = at(b.x + Math.cos(k * Math.PI / 16) * R, b.z + Math.sin(k * Math.PI / 16) * R);
                if (q) pts.push(q.x.toFixed(1) + ' ' + q.y.toFixed(1));
            }
            if (pts.length < 32) continue;
            el('path', { d: 'M' + pts.join('L') + 'Z', class: 'strat-battle' });
            text(p.x, p.y + 5, '\u2694', 15);
        }
        // A marker: a short white line rising at 45 degrees from the spot, and at its end
        // the seat's flag -- the very flag on its flag poles, the same cloth, colour and
        // badge, folding in the same wind, a little darker and a little see-through so it
        // sits in the lit world. An army's flag adds the military icon in its upper-left
        // corner and the number of its units beneath. Every marker is the same size.
        const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        const fold = u => (!reduced && r.flagFold) ? r.flagFold(u) : 0;
        const flag = (m, army) => {
            const p = at(m.x, m.z);
            if (!p) return;
            const len = StrategicLayer.POLE_PX / Math.SQRT2, q = { x: p.x + len, y: p.y - len };
            el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'strat-pole-halo' });
            el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'strat-pole' });
            el('circle', { cx: p.x, cy: p.y, r: 2.5, class: 'strat-foot' });
            // The building flag is 0.85 x 0.55. Its fold is across the cloth; seen from
            // the camera's height, about half of it shows as a rise and fall.
            const W = 21.6, H = 14, N = 10, top = q.y - H;
            // One group, so the slices fade as one cloth and their seams never show.
            const cloth = el('g', { class: 'strat-flag' });
            const lift = u => fold(u) * W * 0.45;
            const url = r.flagImageURL ? r.flagImageURL(m.id, m.civ, m.seat, army) : null;
            const edge = [];
            for (let i = 0; i <= N; i++) edge.push([q.x + i / N * W, lift(i / N)]);
            for (let i = 0; i < N; i++) {
                const [x0, d0] = edge[i], [x1, d1] = edge[i + 1], dy = (d0 + d1) / 2;
                const w = x1 - x0 + (i < N - 1 ? 0.6 : 0);   // overlap the seams
                if (url) {
                    // One slice of the flag image, raised or lowered with its fold.
                    const slice = el('svg', { x: x0, y: top + dy, width: w, height: H, viewBox: `${i * 256 / N} 0 ${256 / N * w / (W / N)} 128`, preserveAspectRatio: 'none' }, cloth);
                    const img = document.createElementNS(NS, 'image');
                    img.setAttribute('href', url); img.setAttribute('width', 256); img.setAttribute('height', 128);
                    img.setAttribute('preserveAspectRatio', 'none');
                    slice.appendChild(img);
                } else el('rect', { x: x0, y: top + dy, width: w, height: H, fill: this.identityHex(m.id, m.civ, m.seat) }, cloth);
            }
            el('path', { class: 'strat-cloth', d: 'M' + edge.map(([x, d]) => x + ' ' + (top + d)).join('L')
                + 'L' + edge.slice().reverse().map(([x, d]) => x + ' ' + (q.y + d)).join('L') + 'Z' }, cloth);
            if (!url) badge(m.seat, m.id, q.x + W / 2, q.y - H / 2 + lift(0.5), 7);
            if (army) text(q.x + W / 2, q.y + lift(0.5) + 11, String(m.n), 11);
        };
        for (const b of L.bases) flag(b, false);
        // An army's flag follows its units every frame: the groups are rebuilt four times
        // a second, but their centre is taken here from where the units stand now, so the
        // flag glides with a marching army instead of jumping after it.
        for (const a of L.armies) {
            const live = (a.units || []).filter(u => u.health > 0);
            flag(live.length ? Object.assign({}, a, { x: live.reduce((s, u) => s + u.x, 0) / live.length,
                z: live.reduce((s, u) => s + u.z, 0) / live.length }) : a, true);
        }
        svg.appendChild(g);
    }

    stopIntentOverlay() {
        if (this._intentRaf) cancelAnimationFrame(this._intentRaf);
        this._intentRaf = null;
        document.getElementById('intentOverlay')?.remove();
    }
    chronicleSeatName(id) {
        const g = this.game, ai = ((g.aiManager && g.aiManager.aiPlayers) || []).find(a => a.id === id);
        if (!ai) return String(id || '?');
        const ctrl = ((g.openAIAIManager && g.openAIAIManager.aiControllers) || []).find(c => c.id === id);
        return (ctrl && ctrl.model && ctrl.model.name) || this.anCivName(ai.civilization);
    }
    chronicleSeatHtml(id) {
        const ai = ((this.game.aiManager && this.game.aiManager.aiPlayers) || []).find(a => a.id === id);
        return (ai ? this.teamDotHtml(ai.seat, 9) + ' ' : '') + '<b>' + this.escapeHtml(this.chronicleSeatName(id)) + '</b>';
    }
    // `seat` names a seat as HTML: the live game's by default, the analyzer's for a
    // recorded match (b1146).
    chronicleText(e, seat = id => this.chronicleSeatHtml(id)) {
        const who = seat(e.seats && e.seats[0]);
        // A civilization's own building (its Wonder: akropolis, pyramid, ...) is not in the
        // shared table; its name is in the civilization's.
        const bname = type => {
            let d = typeof getBuildingDef === 'function' ? getBuildingDef(type) : null;
            if (!d && typeof CIVILIZATIONS !== 'undefined') for (const c of Object.values(CIVILIZATIONS)) { d = (c.uniqueBuildings || []).find(u => u.id === type); if (d) break; }
            return this.escapeHtml(d && d.name ? tg(d.name) : String(type || ''));
        };
        const by = e.by ? seat(e.by) : null;
        // Every value of the record goes in escaped (b1281): t() fills its words in as they
        // are, and in the analyzer the record is a line of somebody's file.
        const val = v => this.escapeHtml(v == null ? '' : v);
        const sides = () => (e.seats || []).map(id => t('chr.battleSide', { who: seat(id), lost: val(((e.sides || {})[id] || {}).lost || 0), of: val(((e.sides || {})[id] || {}).involved || 0) })).join(' · ');
        switch (e.kind) {
            case 'contact': return t('chr.contact', { a: who, b: seat(e.seats[1]) });
            case 'clash': return t('chr.clash', { who: (e.seats || []).map(id => seat(id)).join(' · ') });
            case 'battle': return t('chr.battle', { s: val(e.seconds), lines: sides() });
            // The analyzer lists a fight at its start, so it is not "over after".
            case 'battle-start': return t('an.chFight', { s: val(e.seconds), lines: sides() });
            case 'building-lost': case 'town-center-lost': case 'wonder-lost':
                return t(by ? 'chr.lostBy' : 'chr.lost', { who, what: bname(e.building), by });
            case 'age': return t('chr.age', { who, age: this.escapeHtml(this.getAgeName(e.age)) });
            case 'wonder-raised': return t('chr.wonderRaised', { who, what: bname(e.building), n: val(e.required) });
            case 'wonder-countdown': return t('chr.wonderCountdown', { who, n: val(e.seconds) });
            case 'elimination': return t('chr.elimination', { who });
            case 'speed': return t('chr.speed', { n: val(this.simSpeedLabel(e.speed)) });
            case 'pause': return t('chr.pause');
            case 'resume': return t('chr.resume');
            default: return this.escapeHtml(e.kind);
        }
    }
    chronicleCaption(e) {
        if (!this.game.spectatorMode || !this.captionsOn() || e.weight < 2) return;
        this._chronicleQueue = this._chronicleQueue || [];
        this._chronicleQueue.push(e);
        // Never more than a few behind: past that, keep only the decisive ones.
        if (this._chronicleQueue.length > 3) this._chronicleQueue = this._chronicleQueue.filter(x => x.weight >= 3).slice(-3);
        if (!this._chronicleTimer) this.nextChronicleCaption();
    }
    nextChronicleCaption() {
        this._chronicleTimer = null;
        const e = (this._chronicleQueue || []).shift();
        let el = document.getElementById('chronicleCaption');
        if (!e) { if (el) el.remove(); return; }
        if (!el) {
            el = document.createElement('div');
            el.id = 'chronicleCaption';
            el.className = 'chronicle-caption';
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
            document.body.appendChild(el);
        }
        const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
        // Under the status bar, whose height depends on the window's width.
        // Under the status bar, whose height depends on the window's width. In broadcast
        // mode the bar is gone and the caption is a lower third (CSS).
        const bar = document.querySelector('#spectatorHUD .spectator-statusbar');
        const below = bar ? bar.getBoundingClientRect().bottom : 0;
        el.style.top = below > 0 && !this.broadcastOn() ? Math.round(this.zoomedPx(below + 8)) + 'px' : '';
        el.dataset.weight = String(e.weight);
        el.innerHTML = '<span class="chr-t">' + mmss(e.t || 0) + '</span> ' + this.chronicleText(e);
        // Restart the fade for each caption.
        el.classList.remove('chr-in'); void el.offsetWidth; el.classList.add('chr-in');
        this._chronicleTimer = setTimeout(() => this.nextChronicleCaption(), document.hidden ? 0 : 5000);
    }

    showSpectatorSoundCaption(event) {
        if(!this.game.spectatorMode)return;
        // What the chronicle tells, it tells whether or not sound is on; not twice.
        if(this.captionsOn()&&['elimination','warning','wonderLost','ageUp'].includes(event.kind))return;
        const civ=typeof getCivilization==='function'?getCivilization(event.civilization):null;
        const message=t('audio.caption.'+event.kind,{
            who:civ?tg(civ.name):(event.civilization||''),
            name:event.name?tg(event.name):'',
            age:event.age?this.getAgeName(event.age):'',seconds:event.seconds??''
        });
        this._soundCaption={message,started:Date.now()};
        clearTimeout(this._soundCaptionTimer);
        const refresh=()=>this.updateUnitInfo(this._infoSubject?.unit,this._infoSubject?.building);
        refresh();
        this._soundCaptionTimer=setTimeout(()=>{
            this._soundCaption=null;this._soundCaptionTimer=null;
            if(this.game.spectatorMode)refresh();
        },4000);
    }

    renderSpectatorSoundCaption(infoDiv) {
        if(!this.game.spectatorMode||!this._soundCaption||!infoDiv)return;
        const elapsed=Date.now()-this._soundCaption.started;
        if(elapsed>=4000)return;
        const caption=document.createElement('p');
        caption.className='spectator-sound-caption';
        caption.textContent=this._soundCaption.message;
        caption.style.animationDelay=`-${elapsed}ms`;
        infoDiv.appendChild(caption);
    }

    getUnitTypeDescription(type) {
        const key = 'utype.' + type;
        return t(key) !== key ? t(key) : '';
    }

    getBuildingTypeDescription(type) {
        const key = 'btype.' + type;
        return t(key) !== key ? t(key) : '';
    }

    showBuildMenu() {
        this.closeMenus();
        const menu = document.getElementById('buildMenu');
        const content = document.getElementById('buildMenuContent');

        let html = '';

        // ALWAYS the full catalogue, regardless of what is selected. This used to
        // switch to a per-building subset (TC selected → no tower/town center/
        // wonder; barracks/stable selected → tower only), which read as "the build
        // list sometimes doesn't appear". Locked entries render greyed with a 🔒
        // and their unlock condition instead of being hidden.
        const buildings = this.getDefaultBuildings();

        buildings.forEach(b => {
            const canAfford = this.game.player.resources.hasResources(b.cost);
            const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
            // Per-civ EFFECTIVE age: Egypt's stable unlocks with a bronze tech,
            // so its card must say Bronze even though the def says neolithic.
            const effAge = (typeof effectiveBuildingAge === 'function')
                ? effectiveBuildingAge(this.game.player.civilization, b) : b.requiredAge;
            const isLocked = effAge && ageOrder.indexOf(effAge) > ageOrder.indexOf(this.game.player.age);
            const ageLabel = effAge ? ` (${this.getAgeName(effAge)})` : '';
            
            // Check if building requires a tech
            let techLocked = false;
            let techName = '';
            if (b.requiresTech) {
                const civ = getCivilization(this.game.player.civilization);
                const tech = civ.techTree[b.requiresTech];
                techLocked = !this.game.player.researchedTechs[b.requiresTech];
                techName = tech ? tech.name : b.requiresTech;
            }
            
            const hardLocked = isLocked || techLocked;            // not resource-related
            const disabledClass = (!canAfford || hardLocked) ? 'disabled' : '';
            const action = `game.buildStructure('${b.id}')`;
            const clickHandler = canAfford && !hardLocked ? action : '';
            const lockIcon = hardLocked ? '🔒 ' : '';
            const techLabel = techLocked ? ` (${t('menu.needTech', { tech: tg(techName) })})` : '';

            html += `
                <div class="menu-item ${disabledClass}" onclick="${clickHandler}" data-locked="${hardLocked ? 1 : 0}" data-action="${action}" data-cost='${JSON.stringify(b.cost)}'>
                    <h4>${lockIcon}${tg(b.name)}${ageLabel}${techLabel}</h4>
                    <p>${tg(b.description)}</p>
                    <p class="cost">🍖${b.cost.food} 🌲${b.cost.wood} 🪨${b.cost.stone} 🥇${b.cost.gold}</p>
                </div>
            `;
        });

        content.innerHTML = html;
        menu.classList.remove('hidden');
        this.activeMenu = 'build';
    }

    showTrainMenu(building = null) {
        this.closeMenus();
        const menu = document.getElementById('trainMenu');
        const content = document.getElementById('trainMenuContent');
        
        let html = '';
        
        if (!building) {
            building = this.game.player.buildings.find(b => b.selected) || null;
        }

        if (building && building.canTrain) {
            const civ = getCivilization(this.game.player.civilization);
            // Use dynamic train options based on current age for military buildings
            let trainOptions = building.trainOptions || [];
            
            // For barracks, stable, archery_range - get options based on current age
            if (['barracks', 'stable', 'archery_range'].includes(building.type)) {
                trainOptions = getTrainOptionsForBuilding(building.type, this.game.player.age, this.game.player.civilization);
                // Sync the building's trainOptions
                building.trainOptions = trainOptions;
            }
            
            trainOptions.forEach(unitId => {
                const unitDef = getUnitDefFor(this.game.player.civilization, unitId);
                if (unitDef) {
                    // A unit behind its own research shows locked, with the research named (b1060).
                    const gate = typeof unitTechMissing === 'function' ? unitTechMissing(this.game.player, unitId) : null;
                    const gateTech = gate && civ.techTree[gate];
                    const canAfford = !gate && this.game.player.resources.hasResources(unitDef.cost);
                    const tierLabel = unitDef.tier ? ` (${this.getAgeName(unitDef.tier)})` : '';
                    // Pass THIS building's instance id: with several Town Centers /
                    // barracks the unit must be produced (and spawn) at the one whose
                    // menu the player is using, not at the first free one found.
                    const action = `game.trainUnit('${unitId}', '${building.id}')`;
                    // Combat-relevant stats so the pick isn't blind: HP, attack,
                    // speed, range (support units heal — no attack figure shown).
                    const isSupport = unitDef.type === 'support';
                    const stats = [
                        `❤️${unitDef.health}`,
                        ...(isSupport ? [] : [`⚔️${unitDef.attack}`]),
                        `💨${unitDef.speed}`,
                        ...(unitDef.range > 1 ? [`🎯${unitDef.range}`] : [])
                    ].join('  ');
                    const statsTitle = [
                        t('ui.health'),
                        ...(isSupport ? [] : [t('ui.attack')]),
                        t('ui.speed'),
                        ...(unitDef.range > 1 ? [t('ui.range')] : [])
                    ].join(' · ');
                    html += `
                        <div class="menu-item ${canAfford ? '' : 'disabled'}" onclick="${canAfford ? action : ''}" data-locked="0" data-action="${action}" data-cost='${JSON.stringify(unitDef.cost)}'>
                            <h4>${tg(unitDef.name)}${tierLabel}</h4>
                            <p>${tg(unitDef.description)}</p>
                            <p class="unit-stats" title="${statsTitle}">${stats}</p>
                            <p class="cost">🍖${unitDef.cost.food} 🌲${unitDef.cost.wood} 🪨${unitDef.cost.stone} 🥇${unitDef.cost.gold}</p>
                            ${gate ? `<p class="cost">🔒 ${tg(gateTech ? gateTech.name : gate)}</p>` : ''}
                        </div>
                    `;
                }
            });
        } else {
            html = `<p>${t('menu.trainHint')}</p>`;
        }

        content.innerHTML = html;
        menu.classList.remove('hidden');
        this.activeMenu = 'train';
    }

    showResearchMenu(building = null) {
        this.closeMenus();
        const menu = document.getElementById('researchMenu');
        const content = document.getElementById('researchMenuContent');
        
        let html = '';
        
        if (!building) {
            building = this.game.player.buildings.find(b => b.selected) || null;
        }

        if (building && building.canResearch) {
            const civ = getCivilization(this.game.player.civilization);
            const techs = civ.techTree || {};
            
            // Get techs that can be researched at this building
            const buildingType = building.type;
            const currentAge = this.game.player.age;
            const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
            const currentAgeIndex = ageOrder.indexOf(currentAge);
            
            // Check if currently researching at this building
            const currentResearch = this.game.player.currentResearch;
            const isResearching = currentResearch && currentResearch.building === building;
            
            if (isResearching) {
                const tech = civ.techTree[currentResearch.techId];
                const percentage = Math.min(100, Math.floor((currentResearch.progress / currentResearch.duration) * 100));
                html += `
                    <div class="menu-item" style="background: rgba(78, 204, 163, 0.2); border: 2px solid #4ecca3;">
                        <h4>🪶 ${tech ? tg(tech.name) : t('ui.researching')} (${this.getAgeName(tech?.requiredAge || '')})</h4>
                        <p>${tech ? tg(tech.description) : ''}</p>
                        <div class="progress-bar aq-progress">
                            <div class="progress-fill aq-progress-fill" style="width: ${percentage}%;"></div>
                        </div>
                        <p class="aq-progress-text">${percentage}% ${t('ui.complete')}</p>
                    </div>
                `;
            }
            
            Object.keys(techs).forEach(techId => {
                const tech = techs[techId];
                
                // Skip if currently researching this tech
                if (currentResearch && currentResearch.techId === techId) return;
                
                // Only show techs that can be researched at this building
                if (tech.researchAt !== buildingType) return;
                
                // Check if tech requires a higher age than current
                if (tech.requiredAge) {
                    const requiredAgeIndex = ageOrder.indexOf(tech.requiredAge);
                    if (requiredAgeIndex > currentAgeIndex) return; // Tech locked - player hasn't reached this age yet
                }
                
                // Check if already researched (one-time purchase - gray out)
                const alreadyResearched = this.game.player.researchedTechs[techId];
                
                // Check prerequisites
                let prereqMet = true;
                let missingPrereq = '';
                if (tech.requires && tech.requires.length > 0) {
                    for (const req of tech.requires) {
                        if (!this.game.player.researchedTechs[req]) {
                            prereqMet = false;
                            const reqTech = techs[req];
                            missingPrereq = reqTech ? tg(reqTech.name) : req;
                            break;
                        }
                    }
                }
                
                const costMultiplier = this.game.player.techCostMultiplier || 1;
                const adjustedCost = {
                    food: Math.floor((tech.cost.food || 0) * costMultiplier),
                    wood: Math.floor((tech.cost.wood || 0) * costMultiplier),
                    stone: Math.floor((tech.cost.stone || 0) * costMultiplier),
                    gold: Math.floor((tech.cost.gold || 0) * costMultiplier)
                };
                const canAfford = this.game.player.resources.hasResources(adjustedCost);
                
                const ageLabel = tech.requiredAge ? ` (${this.getAgeName(tech.requiredAge)})` : '';
                const prereqLabel = tech.requires && tech.requires.length > 0 ? ` (${t('menu.needTech', { tech: missingPrereq })})` : '';
                const timeLabel = tech.researchTime ? ` (${Math.floor(tech.researchTime / 1000)}s)` : '';
                
                // Determine disabled state
                const isDisabled = alreadyResearched || !canAfford || !prereqMet || isResearching;
                const disabledClass = isDisabled ? 'disabled' : '';
                
                // Research button text
                let statusText = '';
                if (alreadyResearched) {
                    statusText = t('menu.researched');
                } else if (!prereqMet) {
                    statusText = t('menu.prereqMissing');
                } else if (!canAfford) {
                    statusText = t('menu.notAfford');
                } else if (isResearching) {
                    statusText = t('menu.inProgress');
                }
                
                const action = `game.researchTech('${techId}', game.player.buildings.find(b => b.selected))`;
                const clickHandler = !isDisabled ? action : '';
                const hardLocked = !!(alreadyResearched || !prereqMet || isResearching); // not resource-related

                html += `
                    <div class="menu-item ${disabledClass}" onclick="${clickHandler}" data-locked="${hardLocked ? 1 : 0}" data-action="${action}" data-cost='${JSON.stringify(adjustedCost)}'>
                        <h4>${tg(tech.name)}${ageLabel}${timeLabel}</h4>
                        <p>${tg(tech.description || tech.effect)}</p>
                        <p class="cost">🍖${adjustedCost.food} 🌲${adjustedCost.wood} 🪨${adjustedCost.stone} 🥇${adjustedCost.gold}</p>
                        ${statusText ? `<p style="color: ${alreadyResearched ? '#4ecca3' : '#e94560'}; font-size: 0.85em;">${statusText}</p>` : ''}
                        ${prereqLabel && !alreadyResearched ? `<p style="color: #ffa500; font-size: 0.8em;">${prereqLabel}</p>` : ''}
                    </div>
                `;
            });
            
            if (!html) {
                html = `<p>${t('menu.noResearchAvail')}</p>`;
            }
        } else {
            // No building selected - show hint
            html = `<p>${t('menu.researchHint')}</p>`;
        }

        content.innerHTML = html;
        menu.classList.remove('hidden');
        this.activeMenu = 'research';
    }

    showUpgradeMenu() {
        this.closeMenus();
        const menu = document.getElementById('upgradeMenu');
        const content = document.getElementById('upgradeMenuContent');
        
        // Costs come from the shared AGE_COSTS table (civilizations.js) — this menu
        // previously showed (and gated affordability on) HIGHER numbers than the
        // engine actually charges, blocking the human while AI players advanced.
        const ages = [
            { id: 'stone', name: t('age.stone'), cost: null },
            { id: 'neolithic', name: t('age.neolithic'), cost: AGE_COSTS.neolithic },
            { id: 'bronze', name: t('age.bronze'), cost: AGE_COSTS.bronze },
            { id: 'iron', name: t('age.iron'), cost: AGE_COSTS.iron }
        ];

        let html = '';
        const currentAgeIndex = ages.findIndex(a => a.id === this.game.player.age);
        
        // Check if currently upgrading age
        if (this.game.player.currentAgeUpgrade) {
            const upgrade = this.game.player.currentAgeUpgrade;
            const percentage = Math.min(100, Math.floor((upgrade.progress / upgrade.duration) * 100));
            const targetAge = ages.find(a => a.id === upgrade.targetAge);
            html += `
                <div class="menu-item" style="background: rgba(255, 215, 0, 0.2); border: 2px solid #ffd700;">
                    <h4>${t('menu.upgradeInProgress')}</h4>
                    <p>${targetAge?.name || '...'}</p>
                    <div class="progress-bar aq-progress">
                        <div class="progress-fill aq-progress-fill is-gold" style="width: ${percentage}%;"></div>
                    </div>
                    <p class="aq-progress-text is-gold">${percentage}% ${t('ui.complete')}</p>
                </div>
            `;
        }
        
        ages.forEach((age, index) => {
            if (index > currentAgeIndex && age.cost) {
                const canAfford = this.game.player.resources.hasResources(age.cost);
                const isUpgrading = this.game.player.currentAgeUpgrade;
                const disabledClass = (!canAfford || isUpgrading) ? 'disabled' : '';
                const action = `game.upgradeAge('${age.id}')`;
                const clickHandler = canAfford && !isUpgrading ? action : '';
                const statusText = isUpgrading ? t('menu.upgradeInProgress') : (!canAfford ? t('menu.notAfford') : '');

                html += `
                    <div class="menu-item ${disabledClass}" onclick="${clickHandler}" data-locked="${isUpgrading ? 1 : 0}" data-action="${action}" data-cost='${JSON.stringify(age.cost)}'>
                        <h4>${age.name}</h4>
                        <p class="cost">🍖${age.cost.food} 🌲${age.cost.wood} 🪨${age.cost.stone} 🥇${age.cost.gold}</p>
                        ${statusText ? `<p style="color: ${isUpgrading ? '#ffd700' : '#e94560'}; font-size: 0.85em;">${statusText}</p>` : ''}
                    </div>
                `;
            }
        });

        content.innerHTML = html;
        menu.classList.remove('hidden');
        this.activeMenu = 'upgrade';
    }

    getAgeName(ageId) {
        const key = 'ageName.' + ageId;
        return t(key) !== key ? t(key) : ageId;
    }

    closeMenus() {
        document.querySelectorAll('.menu-panel').forEach(menu => {
            menu.classList.add('hidden');
        });
        this.activeMenu = null;
    }
    
    // Update each open menu item's affordability (enabled/disabled + click) WITHOUT
    // rebuilding the DOM — so an item you're hovering flips to enabled the instant you
    // can afford it, with no flicker. Items locked for non-resource reasons (tech, age,
    // prereq, already-researched, in-progress) carry data-locked="1" and stay disabled.
    refreshMenuAffordability() {
        const panel = document.querySelector('.menu-panel:not(.hidden)');
        if (!panel) return;
        const res = this.game.player.resources;
        panel.querySelectorAll('.menu-item[data-cost]').forEach(item => {
            if (item.dataset.locked === '1') return;
            let cost; try { cost = JSON.parse(item.dataset.cost); } catch (e) { return; }
            const afford = res.hasResources(cost);
            const action = item.dataset.action || '';
            if (afford) {
                item.classList.remove('disabled');
                if (action) item.setAttribute('onclick', action);
            } else {
                item.classList.add('disabled');
                item.setAttribute('onclick', '');
            }
        });
    }

    // force=true: a discrete user action changed what the menu should show (e.g.
    // selecting a building), so rebuild NOW — skip the anti-flicker throttle and
    // the hover guard. Periodic/economy-driven calls pass no force and stay lazy.
    refreshActiveMenu(force) {
        if (!this.activeMenu) return;

        // 1) Always keep affordability live in-place (cheap, no flicker, works while
        //    hovering) — so a user waiting for resources sees the item enable itself.
        this.refreshMenuAffordability();

        // 2) A FULL rebuild is only needed when the item SET changes (e.g. a new tech
        //    or age unlocks something, or the selected building changed). Rebuilding
        //    replaces the DOM, so outside a forced refresh never do it while the
        //    cursor is over the menu (flicker/false clicks), and throttle it.
        if (!force) {
            const panel = document.querySelector('.menu-panel:not(.hidden)');
            if (panel && panel.matches(':hover')) return;
            const now = Date.now();
            if (this._lastMenuRefresh && (now - this._lastMenuRefresh) < 250) return;
            this._lastMenuRefresh = now;
        }

        switch(this.activeMenu) {
            case 'build':
                this.showBuildMenu();
                break;
            case 'train':
                this.showTrainMenu();
                break;
            case 'research':
                this.showResearchMenu();
                break;
            case 'upgrade':
                this.showUpgradeMenu();
                break;
        }
    }

    getDefaultBuildings() {
        const allBuildings = [
            BUILDING_DEFS.town_center,
            BUILDING_DEFS.house,
            BUILDING_DEFS.barracks,
            BUILDING_DEFS.archery_range,
            BUILDING_DEFS.stable,
            BUILDING_DEFS.farm,
            BUILDING_DEFS.tower,
            BUILDING_DEFS.academy,
            BUILDING_DEFS.temple,
            // The two trebuchet sites (b1110): the simple engine, and from the iron age
            // the advanced one at +20%.
            BUILDING_DEFS.trebuchet,
            BUILDING_DEFS.trebuchet_advanced
        ];
        // Your civilization's Wonder (Iron age). Hidden once one already exists.
        const civ = getCivilization(this.game.player.civilization);
        const wonderDef = (civ?.uniqueBuildings || []).find(b => b.type === 'wonder');
        const hasWonder = this.game.player.buildings.some(b => b.isWonder);
        if (wonderDef && !hasWonder) {
            allBuildings.push({
                id: wonderDef.id,
                name: '🏛️ ' + tg(wonderDef.name),
                cost: wonderDef.cost,
                description: wonderDef.description ? tg(wonderDef.description) : t('wonder.descFallback', { s: (this.game.wonderRequired || 600) }),
                requiredAge: wonderDef.requiredAge || 'iron'
            });
        }
        // Show the WHOLE catalogue: entries locked by age or an unresearched tech
        // stay in the list and render greyed with a 🔒 + their unlock condition
        // (the menu renderer handles that). Only buildings this civilization can
        // NEVER unlock (required tech absent from its tech tree) are dropped.
        return allBuildings.filter(b => !(b.requiresTech && !(civ?.techTree || {})[b.requiresTech]));
    }

    showVictory() {
        this.game.sound?.notify('victory',true);
        document.getElementById('endTitle').textContent = t('end.victory');
        document.getElementById('endTitle').className = 'victory';
        document.getElementById('endMessage').textContent = t('end.victoryMsg');
        this.showScreen('endScreen');
    }

    showDefeat() {
        this.game.sound?.notify('defeat',true);
        document.getElementById('endTitle').textContent = t('end.defeat');
        document.getElementById('endTitle').className = 'defeat';
        document.getElementById('endMessage').textContent = t('end.defeatMsg');
        this.showScreen('endScreen');
    }

    showBuildingPlacementHint(buildingName) {
        const infoDiv = document.getElementById('unitInfo');
        this._infoBorrowed = true;   // held until the placement is finished or cancelled
        infoDiv.innerHTML = `<p style="color: #4ecca3; font-weight: bold;">${t('msg.buildHint', { name: tg(buildingName) })}</p>`;
    }

    hideBuildingPlacementHint() {
        const infoDiv = document.getElementById('unitInfo');
        this._infoBorrowed = false;
        infoDiv.innerHTML = `<p>${t('hud.selectHint')}</p>`;
    }

    showErrorMessage(message) { this.showNotice(message, 'error'); }
    showInfoMessage(message) { this.showNotice(message, 'info'); }

    // One place for transient messages. On the game screen they borrow the unit card,
    // where the player is looking. Everywhere else that card lays out at 0x0 -- so a
    // failed start, an import result or an analyzer load error used to be written
    // somewhere nobody could see. Off the HUD they go to a page-level live region.
    // Text only: a message can carry an exception's own words, never markup.
    showNotice(message, kind) {
        const raw = String(message == null ? '' : message);
        const isError = kind === 'error';
        // Several translations already open with their own icon; add one only if not.
        const text = /^(⚠️|✅|❌)/.test(raw) ? raw : (isError ? '⚠️ ' : '✅ ') + raw;
        const infoDiv = document.getElementById('unitInfo');
        if (infoDiv && infoDiv.getClientRects && infoDiv.getClientRects().length) {
            // Borrowed: hold the periodic refresh off until we hand the card back, and
            // re-render on release rather than restoring the markup we captured — by
            // then it is seconds stale.
            this._infoBorrowed = true;
            infoDiv.innerHTML = `<p style="color: ${isError ? '#e94560' : '#4ecca3'}; font-weight: bold;">${this.escapeHtml(text)}</p>`;
            clearTimeout(this._infoBorrowTimer);
            this._infoBorrowTimer = setTimeout(() => {
                this._infoBorrowed = false;
                this.refreshUnitInfo();
                if (!this._infoSubject || (!this._infoSubject.unit && !this._infoSubject.building)) {
                    this.updateUnitInfo(null, null);
                }
            }, isError ? 3000 : 2500);
            return;
        }
        const el = document.getElementById('appNotice');
        if (!el) return;
        el.className = 'app-notice ' + (isError ? 'is-error' : 'is-info');
        el.setAttribute('role', isError ? 'alert' : 'status');
        el.textContent = text;
        el.hidden = false;
        clearTimeout(this._noticeTimer);
        // Long enough to read a sentence twice; an error stays a little longer.
        this._noticeTimer = setTimeout(() => { el.hidden = true; }, isError ? 8000 : 4000);
        if (!el._wired) {
            el._wired = true;
            el.addEventListener('click', () => { clearTimeout(this._noticeTimer); el.hidden = true; });
        }
    }

    // Single-player footer: shows who controls each rival (model name or rule-based),
    // so the player knows what they're up against. Hidden in the arena (it has its
    // own spectator dashboard). Refreshed when an opponent falls back to rule-based.
    updateOpponentsPanel() {
        const el = document.getElementById('opponentsBar');
        if (!el) return;
        const ais = this.game.aiManager ? this.game.aiManager.aiPlayers : [];
        if (this.game.spectatorMode || !this.game.gameStarted || !ais.length) { el.style.display = 'none'; return; }
        const mgr = this.game.openAIAIManager;
        const civNames = this.civNames();
        const civColor = this.civColors();
        const ageNames = { stone: t('age.stone'), neolithic: t('age.neolithic'), bronze: t('age.bronze'), iron: t('age.iron') };
        const met = (this.game.player && this.game.player._metRivals) || new Set();
        const rows = ais.map(ai => {
            const ctrl = (mgr && mgr.aiControllers) ? mgr.aiControllers.find(c => c.id === ai.id) : null;
            const who = ctrl
                ? ((ctrl.model && ctrl.model.name && ctrl.model.name.trim()) ? ctrl.model.name : t('ar.unnamed'))
                : t('opp.ruleBased');
            const civ = civNames[ai.civilization] || ai.civilization;
            const color = civColor[ai.civilization] || '#888';
            // Same intel rule as the models get: the rival's EPOCH is public
            // (heralds announce age-ups), army/building counts only appear once
            // the player has actually seen one of its units or buildings.
            const intel = met.has(ai.id)
                ? `⚔️ ${ai.units.filter(u => u.type !== 'worker').length} · 👷 ${ai.units.filter(u => u.type === 'worker').length} · 🏛️ ${ai.buildings.length}`
                : `<i class="opp-unscouted">${t('opp.unscouted')}</i>`;
            return `<span class="opp-row"><b style="color:${color}">${this.escapeHtml(civ)}</b>: ${this.escapeHtml(who)} · ${ageNames[ai.age] || ai.age} · ${intel}</span>`;
        }).join('');
        el.innerHTML = `<span class="opp-title">${t('opp.title')}</span>${rows}`;
        el.style.display = '';
    }

    // --- Wonder victory countdown ---
    showWonderTimer(remainingMs, requiredMs) {
        const el = document.getElementById('wonderTimer');
        if (!el) return;
        el.classList.remove('hidden');
        const secs = Math.ceil(remainingMs / 1000);
        const sEl = document.getElementById('wonderSeconds');
        if (sEl) sEl.textContent = secs;
        const fill = document.getElementById('wonderFill');
        if (fill) fill.style.width = Math.max(0, Math.min(100, (1 - remainingMs / requiredMs) * 100)) + '%';
        el.classList.toggle('wt-urgent', secs <= 10); // red, faster pulse in the final stretch
    }

    hideWonderTimer() {
        const el = document.getElementById('wonderTimer');
        if (el) { el.classList.add('hidden'); el.classList.remove('wt-urgent'); }
    }

    // Big one-time "Wonder built!" flash — it's a momentous event.
    announceWonder(wonder) {
        const name = (wonder && wonder.name) ? tg(wonder.name) : t('wonder.generic');
        const holdSecs = this.game && this.game.wonderRequired ? this.game.wonderRequired : 600;
        const div = document.createElement('div');
        div.className = 'wonder-announce';
        div.innerHTML = `
            <div class="wa-inner">
                <div class="wa-emoji">🏛️</div>
                <div class="wa-title">${t('wonder.built', { name: this.escapeHtml(name) })}</div>
                <div class="wa-sub">${t('wonder.holdMsg', { s: holdSecs })}</div>
            </div>`;
        document.body.appendChild(div);
        setTimeout(() => div.classList.add('wa-out'), 3200);
        setTimeout(() => div.remove(), 4100);
    }

    // ----------------------------------------------------------------
    // Spectator mode UI
    // ----------------------------------------------------------------
    setupSpectatorUI() {
        // Spectator layout tweaks (lower minimap, taller leaderboard) live in CSS.
        document.body.classList.add('spectator-mode');
        // A watched match opens with the auto camera on (b1022).
        if (!this.game._actionCam) this.game.toggleActionCam();
        // A watched match opens in broadcast mode unless the viewer last chose analyze
        // mode (b1011). After this setup, so the board finds the seats in place.
        if (this.viewPreferences().broadcast) setTimeout(() => {
            if (document.body.classList.contains('spectator-mode') && !this.broadcastOn()) this.toggleBroadcast(true, false);
        }, 0);

        // Hide normal HUD elements
        const topHUD = document.getElementById('topHUD');
        const bottomHUD = document.getElementById('bottomHUD');
        if (topHUD) topHUD.style.display = 'none';
        if (bottomHUD) bottomHUD.style.display = 'none';

        const actionBar = document.getElementById('actionBar');
        if (actionBar) actionBar.style.display = 'none';

        const progressBar = document.getElementById('productionProgressBar');
        if (progressBar) progressBar.style.display = 'none';

        // Show spectator dashboard pieces
        const spectatorHUD = document.getElementById('spectatorHUD');
        if (spectatorHUD) spectatorHUD.style.display = 'block';
        const leaderboard = document.getElementById('spectatorLeaderboard');
        if (leaderboard) leaderboard.style.display = 'flex';
        const aiDecisionLog = document.getElementById('aiDecisionLog');
        if (aiDecisionLog) aiDecisionLog.style.display = 'flex';

        // #unitInfo lives inside the now-hidden bottomHUD, and a child of a
        // display:none parent never renders — the click-to-inspect card was
        // invisible. Float it out to the body as a bottom-centre spectator card.
        const infoDiv = document.getElementById('unitInfo');
        if (infoDiv) {
            infoDiv.classList.add('spectator-card');
            document.body.appendChild(infoDiv);
            infoDiv.innerHTML = `<p style="color: #4ecca3; font-weight: bold;">${t('spec.hint')}</p>`;
        }

        // Wire the decision-log scroll → toggle the "to top" arrow (once).
        const entriesEl = document.getElementById('aiLogEntries');
        if (entriesEl && !entriesEl._topBtnWired) {
            entriesEl.addEventListener('scroll', () => this.updateDecisionLogTopBtn());
            entriesEl._topBtnWired = true;
        }

        // Per-seat fog knobs beside the minimap.
        this.buildMinimapFogKnobs();

        // Mark arena start for the clock
        this.arenaStartTime = Date.now();
        this._lastLogSig = null;

        // Clear any intervals from a previous arena run so they don't stack up
        if (this._spectatorIntervals) this._spectatorIntervals.forEach(id => clearInterval(id));
        this._spectatorIntervals = [];

        // The chronicle (review #11): it only reads the match, four times a second, and
        // keeps running in a hidden tab so the transcript misses nothing.
        this.chronicle = typeof MatchChronicle === 'function' ? new MatchChronicle(this.game) : null;
        this._chronicleQueue = [];
        if (this.chronicle) {
            this.chronicle.subscribe(e => { this.chronicleCaption(e); this.broadcastSlate(e); if (this.evalMarks && this.intentOn()) this.evalMarks.battle(e); });
            this._spectatorIntervals.push(setInterval(() => { if (this.chronicle) this.chronicle.update(); }, 250));
        }
        this.refreshIntentButton();
        // The intent layer (review #11): each model's newest orders as arrows and its own
        // reason beside them, drawn over the 3-D view. Read from the turn logs; the match
        // does not know it is there.
        this.intentLayer = typeof IntentLayer === 'function' ? new IntentLayer(this.game) : null;
        if (this.intentLayer) {
            this._spectatorIntervals.push(setInterval(() => { if (this.intentLayer && this.intentOn()) this.intentLayer.poll(); }, 250));
            this.startIntentOverlay();
            if (this.game.renderer) this.game.renderer.intentMarks = () => (this.intentLayer && this.intentOn()) ? this.intentLayer.worldMarks(Date.now(), this.intentMode()) : null;
        }
        this.refreshIntentButton();
        // The strategic zoom layer (review #12), regrouped four times a second.
        // The second camera (overhaul step B3): the renderer asks every frame where it
        // stands; which fight it is on is settled four times a second.
        if (this.updateSecondCam) {
            this._second = null;
            if (this.game.renderer) this.game.renderer.secondView = now => this.secondViewPose(now);
            this.refreshSecondCam();
            this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.updateSecondCam(); }, 250));
        }
        // The model's view (overhaul step B1): off at the start of every match.
        this.seatView = typeof SeatView === 'function' ? new SeatView(this.game) : null;
        if (this.seatView) this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) { this.updateSeatView(); if (this.seatViewOn()) this.refreshSeatView(); } }, SeatView.REFRESH_MS));
        this._mmLensMode = 'fog';
        this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.renderMinimapLens(); }, 600));
        // Evaluation marks (overhaul step B4): what the ledger has just judged, where it happened.
        this.evalMarks = typeof EvalMarks === 'function' ? new EvalMarks() : null;
        if (this.evalMarks) this._spectatorIntervals.push(setInterval(() => {
            const ledger = !document.hidden && this.intentOn() ? this.evalLedger() : null;
            if (ledger) this.evalMarks.poll(ledger.profile());
        }, 500));
        this.strategicLayer = typeof StrategicLayer === 'function' ? new StrategicLayer(this.game) : null;
        if (this.strategicLayer) this._spectatorIntervals.push(setInterval(() => { if (this.strategicLayer && !document.hidden) this.strategicLayer.poll(); }, 250));

        // Initial paint
        this.updateSpectatorPlayerList();
        this.updateDecisionLog();
        this.updateArenaStatus();
        // The race chart, if it was left on. A new match starts it from an empty cache.
        if (this._chartSigs) delete this._chartSigs.raceChartBox;
        this.refreshRaceChart();
        this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.updateRaceChart(); }, 1000));
        if (this.refreshBenchView) {
            this._benchSig = null; this._benchEvidence = null;
            this.refreshBenchView();
            this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.updateBenchView(); }, 1500));
            this._cmp = null;
            this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.updateCompare(); }, 500));
        }

        // Periodic refresh
        // Skip dashboard DOM work while the tab is hidden — the background driver
        // keeps the SIMULATION running, but nobody is looking at the leaderboard.
        this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.updateSpectatorPlayerList(); }, 1500));
        this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.updateDecisionLog(); }, 1000));
        // The viewer follows the match live; renderTranscriptViewer no-ops unless a
        // model is actually being watched and its turn count has moved.
        this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.renderTranscriptViewer(); }, 1000));
        // Live graph while the Results card is open over a running match. Polled at
        // 1s but rebuilt only when a new sample landed — samples arrive every 5s, so
        // a faster poll would redraw identical data. Costs ~2ms when it does fire,
        // which is an eighth of a frame and invisible against the 3D scene still
        // rendering underneath.
        this._spectatorIntervals.push(setInterval(() => {
            if (document.hidden) return;
            const el = document.getElementById('arenaSummaryScreen');
            if (el && el.classList.contains('snapshot') && el.classList.contains('active')) {
                // Re-render the card itself, not just the graph: duration, the
                // leader banner, scores, ages and unit counts all move underneath.
                // The grid holds no inputs, so rebuilding it costs nothing a reader
                // would notice — and the chart's own guard keeps the expensive half
                // from redoing work when no sample has landed.
                this.showArenaSummary(null, 'snapshot', { snapshot: true });
            }
        }, 1000));
        this._spectatorIntervals.push(setInterval(() => { if (!document.hidden) this.updateArenaStatus(); }, 1000));
    }

    // ---- Per-seat minimap fog knobs (spectator) ------------------------------
    // One knob per seat in the gutter left of the minimap, wearing that seat's own
    // team badge so the knob and the leaderboard row name the same player. Press
    // one: the minimap draws ONLY what that model has discovered. Press it again:
    // back to every seat at once, which is the default and what the panel showed
    // before this existed.
    //
    // A viewing aid, and only that. It sets one number on the game object that
    // nothing but updateMinimap reads -- no seat's state changes, no request is
    // made, no transcript records that anybody looked. Which model the spectator
    // is squinting at is not part of the match.
    buildMinimapFogKnobs() {
        const host = document.getElementById('mmFog');
        if (!host) return;
        const ais = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        this.game.minimapFogSeat = null;                 // every new match starts open
        this.game._fogShotKey = undefined;
        this.game._fogShotSeat = undefined;
        this.game._minimapFogManual = false;
        const eyeSvg = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
        const heatSvg = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>';
        host.innerHTML = `<button type="button" id="mmEyeBtn" class="mm-eye-btn" aria-pressed="false" title="${this.escapeHtml(t('view.eyeBtnTip'))}" onclick="game.ui.toggleSeatView()">${eyeSvg}</button>`
            + ais.map(ai =>
                `<button type="button" class="mm-fog-knob" data-seat="${ai.seat}" aria-pressed="false"
                    onclick="game.ui.toggleMinimapFogSeat(${ai.seat})">${this.teamDotHtml(ai.seat, 8)}</button>`
            ).join('')
            + `<button type="button" id="mmLensBtn" class="mm-lens-btn" data-mode="fog" title="${this.escapeHtml(t('mm.lensTip'))}" onclick="game.ui.cycleMinimapLens()">${heatSvg}</button>`;
        this.refreshMinimapFogKnobs();
    }
    cycleMinimapLens() {
        const order = ['fog', 'heat', 'gaps'];
        const cur = this._mmLensMode || 'fog';
        this._mmLensMode = order[(order.indexOf(cur) + 1) % order.length];
        const btn = document.getElementById('mmLensBtn');
        if (btn) {
            btn.dataset.mode = this._mmLensMode;
            btn.classList.toggle('on', this._mmLensMode !== 'fog');
            btn.title = t('mm.lens_' + this._mmLensMode);
        }
        this.renderMinimapLens();
    }
    // U3: Transparent overlay canvas over #minimapCanvas (0 edits to rules file js/game.js).
    // Draws Order Heatmap (spatial density of LLM orders) or Memory Gaps (stale ghosts vs reality).
    renderMinimapLens() {
        const canvas = document.getElementById('mmLensCanvas'), base = document.getElementById('minimapCanvas');
        if (!canvas || !base) return;
        const w = base.width || 180, h = base.height || 180;
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);
        const mode = this._mmLensMode || 'fog';
        if (mode === 'fog' || !this.game || !this.game.spectatorMode) return;
        const size = (this.game.terrain && this.game.terrain.size) || 800;
        const toPx = (x, z) => [((x / size) + 0.5) * w, ((z / size) + 0.5) * h];
        const ais = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        const focusSeat = this.game.minimapFogSeat;
        if (mode === 'heat') {
            const ctrls = (this.game.openAIAIManager && this.game.openAIAIManager.aiControllers) || [];
            const G = this.game.EXPLORE_TILES || 7, cell = size / G;
            for (const c of ctrls) {
                if (!c || !c.aiPlayer || (focusSeat != null && c.aiPlayer.seat !== focusSeat)) continue;
                const col = this.legibleColor(this.identityHex(c.id, c.aiPlayer.civilization, c.aiPlayer.seat));
                for (const turn of (c.turnLog || []).slice(-60)) {
                    for (const call of (turn.toolCalls || [])) {
                        let p = null; try { p = JSON.parse(call.args || '{}'); } catch (e) {}
                        if (!p) continue;
                        let wx = null, wz = null;
                        if (Number.isFinite(Number(p.targetX)) && Number.isFinite(Number(p.targetZ)) && p.targetX !== '') {
                            wx = Number(p.targetX); wz = Number(p.targetZ);
                        } else if (p.tile) {
                            const m = /^([A-Z])(\d{1,2})$/i.exec(String(p.tile).trim());
                            if (m) { wx = -size / 2 + (m[1].toUpperCase().charCodeAt(0) - 65 + 0.5) * cell; wz = -size / 2 + (Number(m[2]) - 0.5) * cell; }
                        }
                        if (wx == null || wz == null) continue;
                        const [px, py] = toPx(wx, wz);
                        const grad = ctx.createRadialGradient(px, py, 1, px, py, 11);
                        grad.addColorStop(0, col + '77');
                        grad.addColorStop(1, col + '00');
                        ctx.fillStyle = grad;
                        ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2); ctx.fill();
                    }
                }
            }
        } else if (mode === 'gaps') {
            const liveUnits = this.game.getAllUnits ? this.game.getAllUnits() : [];
            const byId = new Map();
            for (const u of liveUnits) if (u && u.health > 0) byId.set(String(u.id), u);
            for (const ai of ais) {
                if (!ai || ai._eliminated || (focusSeat != null && ai.seat !== focusSeat) || !ai._unitMemory) continue;
                ai._unitMemory.forEach((r, k) => {
                    if (!r || r.visible || r.located === false || r.x == null || r.z == null) return;
                    const [gx, gy] = toPx(r.x, r.z);
                    const real = byId.get(String(r.id != null ? r.id : k));
                    if (real) {
                        const [rx, ry] = toPx(real.x, real.z);
                        ctx.strokeStyle = 'rgba(240,160,142,0.75)';
                        ctx.lineWidth = 1.2;
                        ctx.setLineDash([2, 2]);
                        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(rx, ry); ctx.stroke();
                        ctx.setLineDash([]);
                    }
                    ctx.fillStyle = 'rgba(240,160,142,0.85)';
                    ctx.beginPath(); ctx.arc(gx, gy, 2.8, 0, Math.PI * 2); ctx.fill();
                });
            }
        }
    }

    toggleMinimapFogSeat(seat) {
        const g = this.game;
        // Keep the viewer's choice for this shot. Auto Camera resumes filter
        // following at the next subject change; manual camera keeps it pinned.
        g._minimapFogManual = true;
        g.minimapFogSeat = (g.minimapFogSeat === seat) ? null : seat;
        this.refreshMinimapFogKnobs();
        // Repaint now rather than at the next 500ms tick -- a knob that answers half
        // a second late reads as a knob that did not take.
        if (g.updateMinimap) g.updateMinimap();
    }

    // Pressed state and tooltips. Separate from the builder because the titles name
    // the seat (its model, or its civilization for a rule-based one) and so cannot be
    // a static data-i18n-title -- onLanguageChanged calls this to re-render them.
    refreshMinimapFogKnobs() {
        const host = document.getElementById('mmFog');
        if (!host) return;
        const g = this.game;
        const ais = (g.aiManager && g.aiManager.aiPlayers) || [];
        const ctrls = (g.openAIAIManager && g.openAIAIManager.aiControllers) || [];
        host.setAttribute('aria-label', t('mm.fogGroup'));
        // The eye and the layer button have no seat's name, but the language changes them too.
        if (this.seatView) this.refreshSeatView();
        const lens = document.getElementById('mmLensBtn');
        if (lens) lens.title = t(this._mmLensMode && this._mmLensMode !== 'fog' ? 'mm.lens_' + this._mmLensMode : 'mm.lensTip');
        // What to call a seat: its model, or its civilization when a rule-based one
        // has no model to name. Two seats can end up with the SAME name -- four
        // Egypts, or one model in two chairs, which is exactly the match you would
        // run to compare two prompts -- and then the name alone does not say which
        // knob is which. Number those, and only those.
        const nameOf = ai => {
            const ctrl = ai && ctrls.find(c => c.id === ai.id);
            return (ctrl && ctrl.model && ctrl.model.name) || this.anCivName(ai && ai.civilization);
        };
        const tally = {};
        ais.forEach(a => { const n = nameOf(a); tally[n] = (tally[n] || 0) + 1; });

        host.querySelectorAll('.mm-fog-knob').forEach(btn => {
            const seat = Number(btn.dataset.seat);
            const on = (g.minimapFogSeat === seat);
            btn.classList.toggle('on', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            const ai = ais.find(a => a.seat === seat);
            const n = nameOf(ai);
            const who = (tally[n] > 1) ? `${n} #${seat + 1}` : n;
            btn.title = on ? t('mm.fogAll') : t('mm.fogSolo', { who: who });
        });
    }

    // Stop spectator refresh timers (call when leaving the arena)
    teardownSpectatorUI() {
        clearTimeout(this._soundCaptionTimer);this._soundCaptionTimer=null;this._soundCaption=null;
        clearTimeout(this._chronicleTimer); this._chronicleTimer = null; this._chronicleQueue = [];
        document.getElementById('chronicleCaption')?.remove();
        document.getElementById('compareStrip')?.remove();
        if (this.game.renderer) this.game.renderer.secondView = null;
        this._second = null;
        { const sc = document.getElementById('secondCam'); if (sc) sc.style.display = 'none'; }
        if (this.seatView) this.seatView.set(null);          // the renderer gets its own fog and every entity back
        document.getElementById('seatViewBadge')?.remove();
        this._mmLensMode = 'fog';
        this.renderMinimapLens();
        this.stopIntentOverlay();
        if (this.game.renderer) this.game.renderer.intentMarks = null;
        if (this.broadcastOn()) this.toggleBroadcast(false, false);
        document.querySelector('.spectator-sound-caption')?.remove();
        document.body.classList.remove('spectator-mode');
        // Leave the arena with the minimap open again, so a campaign started next
        // does not inherit a seat number from a match that is over.
        this.game.minimapFogSeat = null;
        if (this._spectatorIntervals) this._spectatorIntervals.forEach(id => clearInterval(id));
        this._spectatorIntervals = [];
        if (this.closeLbFlyout) this.closeLbFlyout(); // no flyout floating over the summary
    }


    // Collapse the leaderboard to its first two lines per seat: the model banner and
    // the rank line. What goes is the detail you can re-open for — the two stat rows,
    // the power bar and the advice box — so at four seats the panel gives back most of
    // its height without losing who is winning or what they are called.
    //
    // The class lives on the LIST, not on the cards, because updateSpectatorPlayerList
    // replaces the cards' innerHTML every 1.5s and anything set on them would be gone
    // by the next tick. Same arrangement as the decision log.
    toggleLeaderboard() {
        const list = document.getElementById('spectatorPlayerList');
        const toggle = document.getElementById('lbToggle');
        if (!list) return;
        list.classList.toggle('collapsed');
        const off = list.classList.contains('collapsed');
        if (toggle) toggle.textContent = off ? '▶' : '▼';
        if (this.refreshBenchView) this.refreshBenchView();
    }
    toggleDecisionLog() {
        const entries = document.getElementById('aiLogEntries');
        const toggle = document.getElementById('aiLogToggle');
        const filter = document.getElementById('aiLogFilter');
        if (entries) {
            entries.classList.toggle('collapsed');
            const off = entries.classList.contains('collapsed');
            if (toggle) toggle.textContent = off ? '▶' : '▼';
            if (filter) filter.classList.toggle('collapsed', off);
            document.getElementById('aiDecisionLog')?.classList.toggle('collapsed', off);
            entries.scrollTop = 0;
            this.updateDecisionLog();
        }
    }

    // ---- KI-Log filtering ---------------------------------------------------
    // Two independent filters that AND together: a player and a free-text term.
    // Both narrow the SOURCE list before the 160-entry render cap, so filtering
    // reaches back through the whole history rather than only the visible slice.
    logFilter() {
        if (!this._logFilter) this._logFilter = { players: new Set(), text: '', tags: new Set() };
        return this._logFilter;
    }

    // ---- Tags on the decision feed (overhaul step D6) -------------------------
    // What became of a logged command, by the harness's own rule (verdictFor) applied
    // to what the entry already carries: its result text and its outcome code. So the
    // tag on a card and the verdict in the transcript are the same judgement, and the
    // harness was not touched to get it. A rejected card used to look the same whether
    // the model had misread the state or had simply been beaten to a busy barracks.
    //
    //   mistake  refused for a reason the state had shown; the tag is the reason's code
    //   invalid  not a callable command at all
    //   timing   refused on something no state could have warned of: not scored
    //   again    the same mistake as in one of this seat's last two decisions
    //   plan     a reply that stated a plan and gave no command
    logVerdict(entry) {
        if (!entry || entry.isAdvice || entry.isControl || typeof entry.result !== 'string') return null;
        if (typeof OpenAIAIManager === 'undefined' || typeof OpenAIAIManager.verdictFor !== 'function') return null;
        const code = String(entry.outcomeCode || '').replace(/^log\.out\./, '');
        return { code, verdict: OpenAIAIManager.verdictFor(entry.result, code) };
    }
    // Every seat's mistakes by decision, so a card can tell whether its own is a repeat.
    logMistakeIndex(log) {
        const index = new Map();
        for (const entry of log) {
            const v = this.logVerdict(entry);
            if (!v || !v.code || entry.move == null || (v.verdict !== 'avoidable' && v.verdict !== 'invalid')) continue;
            const key = entry.playerId + '|' + entry.move;
            if (!index.has(key)) index.set(key, new Set());
            index.get(key).add(v.code);
        }
        return index;
    }
    // What the scorer found an order to be good for: the home threat or Wonder it answered.
    // By seat, turn, action and the order's place among the turn's orders of that action.
    logEvidenceIndex(log) {
        const seats = this.evalSeats(), found = new Map();
        if (!seats) return found;
        const key = (id, turn, action, k) => id + '|' + turn + '|' + action + '|' + k;
        const mark = new Map();
        for (const id in seats) {
            const p = seats[id];
            for (const e of (p.tactical && p.tactical.list) || []) if (e.answer) {
                const k = key(id, e.answer.turn, e.answer.action, e.answer.k);
                mark.set(k, Object.assign(mark.get(k) || {}, { threat: e.kind, after: e.answeredAfter }));
            }
        }
        if (!mark.size) return found;
        // The log is newest first; a card's place among its turn's cards is counted oldest first.
        const seen = new Map();
        for (let i = log.length - 1; i >= 0; i--) {
            const e = log[i];
            if (!e || e.isAdvice || e.isControl || e.action === 'plan_only' || e.move == null) continue;
            const at = e.playerId + '|' + e.move + '|' + e.action, k = (seen.get(at) || 0) + 1;
            seen.set(at, k);
            const m = mark.get(at + '|' + k);
            if (m) found.set(e, m);
        }
        return found;
    }
    logTags(entry, index, evidence) {
        const base = this.logVerdictTags(entry, index), found = evidence && evidence.get(entry);
        if (!found) return base;
        const tags = base.slice();
        if (found.threat) tags.push({ kind: 'answers', group: 'answers', label: t('log.tagAnswers'),
            tip: t(found.threat === 'wonder' ? 'log.tagAnswersWonderTip' : 'log.tagAnswersTip', { n: (found.after || 0) + 1 }) });
        return tags;
    }
    logVerdictTags(entry, index) {
        if (entry && entry.action === 'plan_only') return [{ kind: 'plan', group: 'plan', label: t('log.tagPlan'), tip: t('log.tagPlanTip') }];
        const v = this.logVerdict(entry);
        if (!v || v.verdict === 'ok') return [];
        if (v.verdict === 'contended') return [{ kind: 'timing', group: 'timing', label: t('log.tagTiming'), tip: t('log.tagTimingTip') }];
        if (v.verdict === 'invalid') return [{ kind: 'invalid', group: 'mistake', label: t('log.tagInvalid'), tip: t('log.tagInvalidTip') }];
        if (v.verdict !== 'avoidable') return [];
        const tags = [{ kind: 'mistake', group: 'mistake', label: v.code || t('log.tagMistake'), tip: t('log.tagMistakeTip') }];
        const before = n => index && index.get(entry.playerId + '|' + (entry.move - n));
        if (v.code && entry.move != null && [1, 2].some(n => before(n) && before(n).has(v.code)))
            tags.push({ kind: 'again', group: 'mistake', label: t('log.tagAgain'), tip: t('log.tagAgainTip') });
        return tags;
    }
    setLogTagFilter(group) {
        const f = this.logFilter();
        if (f.tags.has(group)) f.tags.delete(group); else f.tags.add(group);
        this._lastLogSig = null;
        this.renderLogTagChips();
        this.updateDecisionLog();
    }
    // Three chips beside the seat chips, and they work the same way: independent
    // toggles, none on means no filter.
    renderLogTagChips() {
        const el = document.getElementById('aiLogTags');
        if (!el) return;
        const on = this.logFilter().tags;
        const sig = [...on].sort().join(',') + '#' + getUiLang();
        if (sig === this._logTagChipSig) return;
        this._logTagChipSig = sig;
        el.innerHTML = [['mistake', 'log.chipMistakes'], ['timing', 'log.chipTiming'], ['plan', 'log.chipPlan'], ['answers', 'log.chipAnswers']].map(([group, key]) =>
            `<button class="ai-log-chip ai-log-tagchip is-${group}${on.has(group) ? ' is-on' : ''}" onclick="game.ui.setLogTagFilter('${group}')"`
            + ` aria-pressed="${on.has(group)}" title="${this.escapeHtml(t('log.chipTip'))}">${this.escapeHtml(t(key))}</button>`).join('');
    }

    // Independent on/off toggles rather than a radio group: watching two rivals at
    // once is the point during a fight, and switching back and forth loses the
    // interleaving that makes a conflict readable. No selection means no filter,
    // so turning the last one off returns to showing everyone.
    setLogPlayerFilter(playerId) {
        const f = this.logFilter();
        if (f.players.has(playerId)) f.players.delete(playerId);
        else f.players.add(playerId);
        this._lastLogSig = null;   // filter changed → force a rebuild
        this.renderLogPlayerChips();
        this.updateDecisionLog();
    }

    setLogTextFilter(text) {
        this.logFilter().text = String(text || '').trim().toLowerCase();
        this._lastLogSig = null;
        this.updateDecisionLog();
    }

    // One chip per seat, badge + civ name, so the picker reads the same way the
    // entries do. Rebuilt only when the roster changes — otherwise every 1s tick
    // would blow away the focus/active state.
    renderLogPlayerChips() {
        const el = document.getElementById('aiLogPlayers');
        if (!el) return;
        const players = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        const on = this.logFilter().players;
        // Player ids are per-match. A selection carried into the NEXT match would
        // match nobody and silently hide the whole log, so drop anything that is not
        // on the current roster.
        if (on.size && players.length) {
            const live = new Set(players.map(p => p.id));
            [...on].forEach(id => { if (!live.has(id)) on.delete(id); });
        }
        const sig = players.map(p => `${p.id}:${p.seat}`).join('|')
            + '#' + [...on].sort().join(',') + '#' + getUiLang();
        if (sig === this._logChipSig) return;
        this._logChipSig = sig;
        el.innerHTML = players.map(p => {
            const isOn = on.has(p.id);
            const civ = this.escapeHtml(tg((getCivilization(p.civilization) || {}).name || p.civilization));
            // Badge + civ ICON only: the names wrapped the row onto two lines for no
            // information gain, since the badge already identifies the seat. The full
            // name stays as the tooltip.
            const icon = this.civIcon(p.civilization);
            // aria-pressed, not aria-checked: these are independent toggles, not a
            // radio group, and a screen reader should say so.
            return `<button class="ai-log-chip${isOn ? ' is-on' : ''}" data-player="${this.escapeHtml(p.id)}"
                        onclick="game.ui.setLogPlayerFilter(${this.jsArg(p.id)})"
                        aria-pressed="${isOn}" aria-label="${civ}" title="${civ}">${this.teamDotHtml(p.seat, 9)}<span class="ai-log-chip-icon">${icon || civ}</span></button>`;
        }).join('');
    }

    // The civ's emoji, taken from the localized display name ("⚔️ Greeks" -> "⚔️"),
    // which is where this project already keeps them. Falls back to '' if a
    // translation ever drops the prefix, and callers then show the name instead.
    civIcon(civKey) {
        const full = (t(`civ.${civKey}.name`) || '').trim();
        const first = full.split(/\s+/)[0] || '';
        return (first && !/[\p{L}\p{N}]/u.test(first)) ? first : '';
    }

    // Everything the reader can SEE for an entry, lowercased — so searching matches
    // the words on screen (localized action label, detail, reason, outcome) rather
    // than the internal codes behind them.
    logHaystack(entry, actionLabel, detail, tags) {
        const parts = [
            // The tags are on the card, so a search finds them: "cannotAfford", "timing".
            (tags || []).map(x => x.label).join(' '),
            actionLabel, detail, entry.civName && tg(entry.civName), entry.action,
            entry.reason, this.renderOutcome(entry), entry.error, entry.result,
            // The "✗ rejected" marker is rendered from the UI language but was not
            // searchable, so searching "abgelehnt" in a German UI matched only the
            // few entries whose outcome text happened to contain the word — never
            // the category itself. It is on screen, so it belongs in the haystack.
            entry.failed ? t('log.rejected') : '',
            entry.isAdvice ? t('log.advice') : ''
        ];
        const p = entry.params || {};
        Object.keys(p).forEach(k => {
            const v = p[k];
            if (v !== null && typeof v === 'object') return;
            parts.push(`${k} ${v}`);
        });
        return parts.filter(Boolean).join(' ').toLowerCase();
    }

    // Composite "power" rating used to rank players on the leaderboard
    spectatorPowerScore(ai) {
        const ageIdx = { stone: 0, neolithic: 1, bronze: 2, iron: 3 }[ai.age] || 0;
        const hasTC = ai.buildings.some(b => b.type === 'town_center');
        const military = ai.units.filter(u => u.type !== 'worker').length;
        const workers = ai.units.filter(u => u.type === 'worker').length;
        const res = ai.resources.food + ai.resources.wood + ai.resources.stone + ai.resources.gold;
        let score = ageIdx * 220 + military * 45 + workers * 16 + ai.buildings.length * 32 + res * 0.04;
        if (!hasTC) score *= 0.15; // heavily demote players who lost their town center
        return Math.round(score);
    }

    updateArenaStatus() {
        // The Wonder lock engages and releases DURING a match, not on a click, so the
        // button has to be repainted on the same beat as the clock.
        this.updateSimSpeedButton();
        // Clock
        const clockEl = document.getElementById('arenaClock');
        if (clockEl && this.arenaStartTime) {
            const t = Math.max(0, Math.floor((Date.now() - this.arenaStartTime) / 1000));
            const mm = String(Math.floor(t / 60)).padStart(2, '0');
            const ss = String(t % 60).padStart(2, '0');
            clockEl.textContent = `${mm}:${ss}`;
        }

        const players = this.game.aiManager ? this.game.aiManager.aiPlayers : [];
        const alive = players.filter(ai => !this.game.isPlayerEliminated(ai)).length;
        const aliveEl = document.getElementById('arenaAlive');
        if (aliveEl) aliveEl.innerHTML = `<b>${alive}</b> / ${players.length} ${t('spec.alive')}`;

        // Wonder progress: show the furthest-along held Wonder among the AIs.
        const wEl = document.getElementById('arenaWonder');
        if (this.broadcastOn()) this.renderBroadcast();
        else this.tickLeaderboardTimers();
        if (wEl) {
            // One countdown per seat holding a Wonder, closest to winning first (b1101).
            const holds = this.wonderHolds();
            if (holds.length) {
                wEl.style.display = 'flex';
                wEl.innerHTML = '<span class="sb-sep"></span>' + holds.map(({ ai, hold, reqMs }, i) => {
                    const pct = Math.min(100, Math.round((hold / reqMs) * 100));
                    const civ = getCivilization(ai.civilization);
                    const col = this.legibleColor(this.identityHex(ai.id, ai.civilization, ai.seat));
                    return `<span class="sb-wonder-entry">${i ? '' : '\u{1F3DB}️ '}<span style="color:${col};font-weight:700">${civ ? tg(civ.name) : ai.civilization}</span>${i ? '' : ' ' + t('wonder.generic')} <span class="sb-wonder-track"><span class="sb-wonder-fill" style="width:${pct}%"></span></span> ${Math.floor(hold / 1000)}/${Math.round(reqMs / 1000)}s</span>`;
                }).join('<span class="sb-wonder-sep">·</span>');
            } else {
                wEl.style.display = 'none';
            }
        }
    }

    // The furthest-along held Wonder: who holds it, for how long, of how long needed.
    wonderLead() {
        const all = this.wonderHolds(), first = all[0];
        return { lead: first ? first.ai : null, leadHold: first ? first.hold : 0, reqMs: first ? first.reqMs : (this.game.wonderRequired || 600) * 1000 };
    }
    // Every seat holding a finished Wonder, closest to winning first (b1101). Several can
    // count down at once -- two did, 17 s apart, on 15 Oct -- and the screen showed only
    // the leader's. The hold is the seat's own (Game.checkArenaEnd: one per player), so a
    // seat with two Wonders is one countdown, the one its first Wonder started.
    wonderHolds() {
        const players = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        // In countdown time (b1021): seconds at the 1x pace, as the countdown shows them.
        const pace = this.game.wonderPace || 1, reqMs = (this.game.wonderRequired || 600) * 1000;
        return players.filter(ai => !ai._eliminated && ai.buildings.some(b => b.isWonder && !b.underConstruction))
            .map(ai => ({ ai, hold: (ai._wonderHold || 0) / pace, reqMs }))
            .sort((a, b) => b.hold - a.hold);
    }

    // ---- Broadcast mode (review #11) ---------------------------------------------
    // For a stream or a recording: the operator's controls go (decision log, advice,
    // tempo, the inspect card), a scoreboard and lower-third captions come, and a held
    // Wonder becomes a countdown in its seat's colour. Esc or the button brings the
    // controls back. Nothing about the match changes.
    broadcastOn() { return document.body.classList.contains('broadcast-mode'); }
    // `remember`: a switch the viewer made is kept as their choice for the next match;
    // the arena opening or closing it (setupSpectatorUI, teardownSpectatorUI) is not.
    toggleBroadcast(on = !this.broadcastOn(), remember = true) {
        if (remember) { this.viewPreferences().broadcast = !!on; this.saveViewPreferences(); }
        document.body.classList.toggle('broadcast-mode', !!on);
        const btn = document.getElementById('broadcastBtn');
        if (btn) { btn.classList.toggle('sb-on', !!on); btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
        if (on) {
            if (!document.getElementById('broadcastBoard')) {
                const board = document.createElement('div');
                board.id = 'broadcastBoard'; board.className = 'broadcast-board';
                const wonder = document.createElement('div');
                wonder.id = 'broadcastWonder'; wonder.className = 'broadcast-wonder'; wonder.hidden = true;
                // The way out: the bar's broadcast button, green because broadcast is on,
                // at the right end of the scoreboard, across from the clock.
                const exit = document.createElement('button');
                exit.id = 'broadcastExit'; exit.className = 'sb-end sb-on broadcast-exit'; exit.type = 'button';
                // The way to analyze mode (b1011): the decisions log, the leaderboard and
                // the controls. The bar's 📺 brings broadcast mode back.
                exit.textContent = '\u{1F50D}'; exit.title = t('spec.broadcastExit');
                exit.setAttribute('aria-label', t('spec.broadcastExit'));
                exit.onclick = () => this.toggleBroadcast(false);
                this._broadcastExit = exit;
                // Beside it, icon only: the auto camera and the intent layer, the two things
                // a broadcast may still want to switch. Green while on, as in the bar.
                const icon = (id, glyph, title, onclick) => {
                    const b = document.createElement('button');
                    b.id = id; b.type = 'button'; b.className = 'sb-end broadcast-ctl';
                    b.textContent = glyph; b.title = title; b.setAttribute('aria-label', title);
                    b.onclick = () => { onclick(); this.renderBroadcast(); };
                    return b;
                };
                // The way out of the arena (b1107): the bar's Quit, icon only, at the far left of
                // the board before the clock (b1109; renderBroadcast keeps it there). Without it
                // the only exit was through analyze mode, which a broadcast then remembered, so
                // the next match opened in analyze mode -- wrong for a recording.
                const quit = document.createElement('button');
                quit.id = 'broadcastQuit'; quit.type = 'button'; quit.className = 'sb-end sb-quit broadcast-ctl';
                quit.textContent = '✕'; quit.title = t('spec.quitTitle'); quit.setAttribute('aria-label', t('spec.quitTitle'));
                quit.onclick = () => this.game.cancelGame();
                this._broadcastQuit = quit;
                const ctl = document.createElement('span');
                ctl.className = 'broadcast-ctls';
                // And the two overlays that either mode can carry: the Bench panels and the
                // race chart. The bar's buttons are gone here, so these and B / R switch them.
                ctl.append(icon('broadcastAuto', '\u{1F3AC}', t('spec.actionCamTitle'), () => this.game.toggleActionCam()),
                    icon('broadcastIntent', '\u{1F3AF}', t('spec.intentTitle'), () => this.toggleIntentLayer()),
                    icon('broadcastBench', '\u{1F4CA}', t('spec.benchTitle'), () => { if (this.toggleBenchView) this.toggleBenchView(); }),
                    icon('broadcastRace', '\u{1F4C8}', t('spec.raceTitle'), () => this.toggleRaceChart()),
                    icon('broadcastCompare', '\u2696\uFE0F', t('spec.compareTitle'), () => { if (this.toggleCompare) this.toggleCompare(); }),
                    icon('broadcastSecond', '\u{1F3A5}', t('spec.secondTitle'), () => { if (this.toggleSecondCam) this.toggleSecondCam(); }), exit);
                this._broadcastCtl = ctl;
                document.body.append(board, wonder);
            }
            // The bar's own speed control, moved beside the clock: the same button, menu
            // and picks (all found by id), so the tempo is set from the broadcast without
            // a second control to keep in step. It goes back where it was on exit.
            const speed = document.getElementById('simSpeedWrap');
            if (speed && !this._broadcastSpeed) this._broadcastSpeed = { el: speed, parent: speed.parentNode, next: speed.nextSibling };
            // Esc in an open dialog (the quit confirmation) closes the dialog; it must not
            // also leave broadcast mode, which would be remembered for the next match.
            this._broadcastKeys = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); this.toggleBroadcast(false); } };
            document.addEventListener('keydown', this._broadcastKeys, true);
            this.renderBroadcast();
        } else {
            if (this._broadcastKeys) document.removeEventListener('keydown', this._broadcastKeys, true);
            this._broadcastKeys = null;
            const sp = this._broadcastSpeed;
            if (sp && sp.parent) { sp.el.classList.remove('is-open'); sp.parent.insertBefore(sp.el, sp.next && sp.next.parentNode === sp.parent ? sp.next : null); }
            this._broadcastSpeed = null;
            ['broadcastBoard', 'broadcastWonder', 'broadcastExit', 'broadcastSlate'].forEach(id => document.getElementById(id)?.remove());
            this._broadcastExit = null;
            this._broadcastCtl = null;
            this._broadcastQuit = null;
        }
        if (this.game.renderer && this.game.renderer.onWindowResize) this.game.renderer.onWindowResize();
        // The overlays stay through the switch and move to the new mode's places.
        if (this.refreshBenchView) { this._benchTop = null; this.refreshBenchView(); }
        else if (this.updateBenchView) { this._benchTop = null; this.updateBenchView(); }
        if (this.updateCompare) this.updateCompare();          // the lower third belongs to broadcast mode: it comes and goes with it
    }
    // U1: Track per-seat thinking elapsed time without touching harness code.
    // Resets cleanly whenever pending drops OR turnLog.length advances (fast back-to-back turns).
    thinkElapsedMs(ctrl, now = Date.now()) {
        if (!ctrl || !ctrl.id) return 0;
        const map = this._thinkSince || (this._thinkSince = new Map());
        if (ctrl.pending && !ctrl.paused) {
            const turns = (ctrl.turnLog && ctrl.turnLog.length) || 0;
            const prev = map.get(ctrl.id);
            if (!prev || prev.turns !== turns) map.set(ctrl.id, { at: now, turns });
            return Math.max(0, now - map.get(ctrl.id).at);
        }
        map.delete(ctrl.id);
        return 0;
    }
    compactNum(n) {
        const v = Math.floor(Number(n) || 0);
        if (v >= 10000) return Math.round(v / 1000) + 'k';
        if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
        return String(v);
    }
    // How full a seat's thinking bar is, 0 to 100. Turn-based: the share of the round's
    // time limit gone. Real time has no limit, so the bar is full from the start and only
    // pulses (b1346, asp67): it filled over a guessed 30 seconds, then sat full anyway.
    thinkBarPct(mgr, thinkMs, timeoutMs) {
        if (!mgr || !mgr.turnBased) return 100;
        return Math.min(100, Math.round((thinkMs / timeoutMs) * 100));
    }

    tickLeaderboardTimers() {
        const listEl = document.getElementById('spectatorPlayerList');
        const mgr = this.game && this.game.openAIAIManager;
        if (!listEl || !mgr || !mgr.aiControllers) return;
        const timeoutMs = (mgr.roundTimeoutMs && mgr.roundTimeoutMs()) || 90000;
        let stateChanged = false;
        for (const card of listEl.querySelectorAll('.lb-card[data-ai]')) {
            const aiId = card.dataset.ai;
            const ctrl = mgr.aiControllers.find(c => c.id === aiId);
            if (!ctrl) continue;
            const thinking = !!ctrl.pending && !ctrl.paused && !ctrl.defeated;
            const hadThinking = card.classList.contains('is-thinking');
            if (thinking !== hadThinking) { stateChanged = true; continue; }
            if (!thinking) continue;
            const thinkMs = this.thinkElapsedMs(ctrl);
            const thinkPct = this.thinkBarPct(mgr, thinkMs, timeoutMs);
            const thinkUrg = !!(mgr.turnBased && thinkPct >= 78);
            const pill = card.querySelector('.lb-think');
            if (pill) {
                pill.classList.toggle('is-urgent', thinkUrg);
                const secEl = pill.querySelector('.lb-think-sec');
                if (secEl) secEl.textContent = Math.floor(thinkMs / 1000) + 's';
            }
            const fill = card.querySelector('.lb-edge-fill.is-thinking');
            if (fill) {
                fill.style.width = thinkPct + '%';
                fill.classList.toggle('is-urgent', thinkUrg);
            }
        }
        if (stateChanged) this.updateSpectatorPlayerList();
    }
    toggleLbAdvice(aiId) {
        const open = this._adviceOpen || (this._adviceOpen = new Set());
        if (open.has(aiId)) open.delete(aiId);
        else open.add(aiId);
        this.updateSpectatorPlayerList();
        if (open.has(aiId)) {
            const inp = document.querySelector(`.lb-advice-input[data-ai="${CSS.escape(aiId)}"]`);
            if (inp) inp.focus();
        }
    }
    // One pill per seat, in seat order: badge, name, age, army, workers, buildings, and
    // how often a spectator's advice reached that model -- a broadcast must not hide that
    // a model was coached.
    // When a seat went out, in match seconds, as the chronicle told it; -1 for a seat that
    // was out before the chronicle began. Losers rank by this, the last one out first:
    // what an eliminated seat has left on the map is scrap, not a placing.
    eliminatedAt(ai) {
        const e = this.chronicle && this.chronicle.entries.find(x => x.kind === 'elimination' && x.seats && x.seats[0] === ai.id);
        return e ? e.t : -1;
    }
    // The order of the standings: the living first and among them by power; the fallen by
    // how long they lasted, then by what they left.
    rankOrder(a, b) {
        return (b.alive - a.alive) || (a.alive ? 0 : this.eliminatedAt(b.ai) - this.eliminatedAt(a.ai));
    }
    // Each seat's place as the leaderboard sorts it.
    seatRanks() {
        const ais = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        const rows = ais.map(ai => ({ ai, id: ai.id, alive: !this.game.isPlayerEliminated(ai), score: this.spectatorPowerScore(ai) }));
        rows.sort((a, b) => this.rankOrder(a, b) || (b.score - a.score));
        return new Map(rows.map((r, i) => [r.id, i + 1]));
    }
    renderBroadcast() {
        const board = document.getElementById('broadcastBoard');
        if (!board) return;
        const g = this.game, ais = [...((g.aiManager && g.aiManager.aiPlayers) || [])].sort((a, b) => a.seat - b.seat);
        const ctrls = (g.openAIAIManager && g.openAIAIManager.aiControllers) || [];
        const ranks = this.seatRanks();
        const clock = document.getElementById('arenaClock');
        // Only the seat cards are rebuilt each tick (b1013). The board used to be rebuilt
        // whole, which detached the speed control and the buttons beside the cards every
        // second: the hover dropped and an open speed menu closed under the pointer. The
        // clock is a text update; the speed control and the buttons stay attached.
        let clockEl = board.querySelector(':scope > .bb-clock'), cardsEl = board.querySelector(':scope > .bb-cards');
        if (!clockEl || !cardsEl) {
            board.innerHTML = '<span class="bb-clock"></span><span class="bb-cards"></span>';
            clockEl = board.children[0]; cardsEl = board.children[1];
        }
        clockEl.textContent = clock ? clock.textContent : '';
        if (this._broadcastSpeed && clockEl.nextSibling !== this._broadcastSpeed.el) clockEl.after(this._broadcastSpeed.el);
        if (this._broadcastCtl && this._broadcastCtl.parentNode !== board) board.appendChild(this._broadcastCtl);
        if (this._broadcastQuit && board.firstChild !== this._broadcastQuit) board.prepend(this._broadcastQuit);
        const mgr = g.openAIAIManager, timeoutMs = (mgr && mgr.roundTimeoutMs && mgr.roundTimeoutMs()) || 90000;
        cardsEl.innerHTML = ais.map(ai => {
            const ctrl = ctrls.find(c => c.id === ai.id);
            const advised = (ctrl && ctrl.stats && ctrl.stats.advisedTurns) || 0;
            const out = g.isPlayerEliminated(ai);
            const mil = ai.units.filter(u => u.type !== 'worker' && u.health > 0).length, wk = ai.units.filter(u => u.type === 'worker' && u.health > 0).length;
            const r = ai.resources || {}, bank = k => Math.floor(r[k] || 0);
            const rank = ranks.get(ai.id);
            const thinkMs = this.thinkElapsedMs(ctrl);
            const thinkPct = ctrl && ctrl.pending ? this.thinkBarPct(mgr, thinkMs, timeoutMs) : 0;
            const thinkUrg = mgr && mgr.turnBased && thinkPct >= 78;
            const thinkSec = thinkMs >= 1000 ? Math.floor(thinkMs / 1000) + 's' : '';
            const sub = '<span class="bb-sub">' + (rank ? '<span class="lb-rank bb-rank rank-' + rank + '" title="' + this.escapeHtml(t('spec.bbRank', { n: rank })) + '">' + rank + '</span>' : '')
                + '<span class="bb-civ">' + this.escapeHtml(this.anCivName(ai.civilization)) + '</span>'
                + ' <span class="bb-n">\u{1F356} ' + bank('food') + '</span> <span class="bb-n">\u{1F332} ' + bank('wood') + '</span>'
                + ' <span class="bb-n">\u{1FAA8} ' + bank('stone') + '</span> <span class="bb-n">\u{1F947} ' + bank('gold') + '</span>'
                + (ctrl && ctrl.pending ? '<span class="bb-think' + (thinkUrg ? ' is-urgent' : '') + '" title="' + this.escapeHtml(t('spec.thinking')) + '"><span class="dot" style="animation-delay:-'
                    + (Date.now() % 1100) + 'ms"></span>' + (thinkSec ? '<span class="bb-think-t">' + thinkSec + '</span>' : '') + '</span>' : '')
                + '</span>';
            const tb = typeof getTeamBadge === 'function' ? getTeamBadge(ai.seat) : null;
            const band = (tb && tb.fill) || this.identityHex(ai.id, ai.civilization, ai.seat);
            const thinkBar = ctrl && ctrl.pending
                ? '<span class="bb-think-bar' + (thinkUrg ? ' is-urgent' : '') + (!mgr || !mgr.turnBased ? ' is-rt' : '') + '" style="width:' + thinkPct + '%"></span>'
                : '';
            return '<span class="bb-seat' + (out ? ' out' : '') + (ctrl && ctrl.pending ? ' is-thinking' : '') + '" style="--seat:' + band + '"><span class="bb-main">' + this.chronicleSeatHtml(ai.id)
                + ' <span class="bb-age">' + this.escapeHtml(this.getAgeName(ai.age)) + '</span>'
                + ' <span class="bb-n" title="' + this.escapeHtml(t('spec.bbArmy')) + '">\u2694\uFE0F ' + mil + '</span>'
                + ' <span class="bb-n" title="' + this.escapeHtml(t('spec.bbWorkers')) + '">\u{1F477} ' + wk + '</span>'
                + ' <span class="bb-n" title="' + this.escapeHtml(t('spec.bbBuildings')) + '">\u{1F3DB}\uFE0F ' + ai.buildings.filter(b => b.health > 0).length + '</span>'
                + ' <span class="bb-n" title="' + this.escapeHtml(t('spec.bbHousing', { used: Math.floor(r.population || 0), max: Math.floor(r.maxPopulation || 0) })) + '">\u{1F3E0} ' + Math.floor(r.maxPopulation || 0) + '</span>'
                + (advised ? ' <span class="bb-advised" title="' + this.escapeHtml(t('sum.coachedTip')) + '">' + this.escapeHtml(t('spec.bbAdvised', { n: advised })) + '</span>' : '')
                + '</span>' + sub + thinkBar + '</span>';
        }).join('');
        // The speed control rides beside the clock (moved there by toggleBroadcast); the
        // redraw above detached it, so it is put back each time, like the controls below.
        if (this._broadcastCtl) {   // states follow the bar's
            const on = (id, v) => { const b = document.getElementById(id); if (b) { b.classList.toggle('sb-on', !!v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); } };
            on('broadcastAuto', this.game._actionCam);
            on('broadcastIntent', this.intentOn());
            on('broadcastBench', !!this.benchOn && this.benchOn());
            on('broadcastRace', this.raceOn());
            on('broadcastCompare', !!this.compareOn && this.compareOn());
            on('broadcastSecond', !!this.secondOn && this.secondOn());
        }
        const w = document.getElementById('broadcastWonder');
        if (!w) return;
        // One countdown per seat holding a Wonder, closest to winning first (b1101).
        const holds = this.wonderHolds();
        w.hidden = !holds.length;
        if (!holds.length) return;
        // Under the scoreboard, which wraps to more rows on a narrow screen.
        const below = board.getBoundingClientRect().bottom;
        if (below > 0) w.style.top = Math.round(this.zoomedPx(below + 8)) + 'px';
        const colorOf = ai => { const b = typeof getTeamBadge === 'function' ? getTeamBadge(ai.seat) : null;
            return this.intentLayer ? this.intentLayer.colorOf(ai) : ((b && b.fill) || '#e9c46a'); };
        w.style.setProperty('--seat', colorOf(holds[0].ai));
        w.innerHTML = holds.map(({ ai, hold, reqMs }) => {
            const left = Math.max(0, Math.ceil((reqMs - hold) / 1000));
            return '<div class="bw-row" style="--seat:' + colorOf(ai) + '"><div class="bw-line">\u{1F3DB}\uFE0F ' + t('spec.bbWonder', { who: this.chronicleSeatHtml(ai.id),
                t: Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') }) + '</div>'
                + '<div class="bw-track"><div class="bw-fill" style="width:' + Math.min(100, Math.round(100 * hold / reqMs)) + '%"></div></div></div>';
        }).join('');
    }
    // A decisive moment gets a brief band of light across the screen: never more than
    // one every third of a second, and none at all for a viewer who asked for less motion.
    broadcastSlate(e) {
        if (!this.broadcastOn() || !e || e.weight < 3) return;
        if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const now = Date.now();
        if (now - (this._lastSlate || 0) < 334) return;
        this._lastSlate = now;
        let el = document.getElementById('broadcastSlate');
        if (!el) { el = document.createElement('div'); el.id = 'broadcastSlate'; el.className = 'broadcast-slate'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
        el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    }

    // WebVTT captions for a recording of the match: the chronicle's notable entries on
    // the wall clock from the match's start, shifted by the recording's own offset
    // (seconds of video before the match began). Plain text; no markup reaches a player.
    chronicleVtt(entries, startAt, offsetSec = 0) {
        const stamp = s => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
            return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + sec.toFixed(3).padStart(6, '0'); };
        const plain = html => { const d = document.createElement('div'); d.innerHTML = html; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };
        const shown = (entries || []).filter(e => e.weight >= 2 && Number.isFinite(e.at));
        const cues = shown.map((e, i) => {
            const start = (e.at - startAt) / 1000 + offsetSec;
            const next = shown[i + 1] ? (shown[i + 1].at - startAt) / 1000 + offsetSec : Infinity;
            const end = Math.min(start + 5, Math.max(start + 1, next));
            return stamp(start) + ' --> ' + stamp(end) + '\n' + plain(this.chronicleText(e));
        });
        return 'WEBVTT\n\n' + cues.join('\n\n') + (cues.length ? '\n' : '');
    }
    downloadChronicleVtt() {
        const chr = this.chronicle;
        if (!chr || !chr.entries.length) return;
        const input = document.getElementById('vttOffset');
        const offset = input ? Number(String(input.value).replace(',', '.')) || 0 : 0;
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        const blob = new Blob([this.chronicleVtt(chr.entries, this.arenaStartTime || chr.entries[0].at, offset)], { type: 'text/vtt' });
        const a = document.createElement('a'), url = URL.createObjectURL(blob);
        a.href = url; a.download = ((rec && rec.matchId) || 'match') + '-captions.vtt';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    // Localized display name for a decision-log id (techId 'stable', unitType
    // 'warrior', …) — the same names the menus show via tg(). Tech and
    // unique-unit defs are per-civ, so resolve through the acting player's civ
    // first, then any civ that defines the id; unknown ids stay raw.
    logDetailName(kind, id, playerId) {
        const aiPlayers = (this.game.aiManager && this.game.aiManager.aiPlayers) || [];
        const ai = aiPlayers.find(a => a.id === playerId);
        const civ = ai ? getCivilization(ai.civilization) : null;
        if (kind === 'tech') {
            let def = (civ && civ.techTree) ? civ.techTree[id] : null;
            if (!def) {
                for (const key of Object.keys(CIVILIZATIONS)) {
                    const tree = CIVILIZATIONS[key].techTree;
                    if (tree && tree[id]) { def = tree[id]; break; }
                }
            }
            return def ? tg(def.name) : id;
        }
        if (kind === 'unit') {
            const def = ai ? getUnitDefFor(ai.civilization, id) : getUnitDef(id);
            return def ? tg(def.name) : id;
        }
        if (kind === 'building') {
            const def = getBuildingDef(id);
            return def ? tg(def.name) : id;
        }
        if (kind === 'resource') {
            const label = t('res.' + id);
            // res.* labels carry a leading emoji ('🍖 Food'); the log action
            // has its own icon already, so show only the word.
            return label === 'res.' + id ? id : label.replace(/^[^ ]+ /, '');
        }
        return id;
    }

    // A quick controls reference, opened by the "?" button in either HUD. Content
    // is mode-aware: the same mouse buttons do different things in the arena (watch
    // + inspect) versus a player match (select + command), so each gets its own
    // rows; the camera controls are shared. Verified against input.js and the
    // renderer's key/mouse handlers.
    // The gap between "the match is decided" and the summary. Every seat is being
    // asked for a closing statement and each one is an endpoint round trip, so this can
    // run to a minute. A board that has stopped moving with nothing said reads as a
    // hang -- especially with the wonder timer sitting at zero -- so name what is being
    // waited for and count the answers as they land.
    //
    // Doubles as the show: the first call builds it. total 0 means nobody is being
    // asked (an all-rule-based match), and then there is nothing honest to display.
    finalWordsProgress(done, total) {
        if (!total) { this.hideFinalWordsWait(); return; }
        let el = document.getElementById('finalWordsWait');
        if (!el) {
            el = document.createElement('div');
            el.id = 'finalWordsWait';
            el.className = 'fw-wait';
            document.body.appendChild(el);
        }
        const isSurvey = !!(this.game && this.game.openAIAIManager && this.game.openAIAIManager._closingPhase === 'survey');
        const titleKey = isSurvey ? 'arena.evalSurvey' : 'arena.finalWords';
        const countKey = isSurvey ? 'arena.evalSurveyCount' : 'arena.finalWordsCount';
        el.innerHTML = '<div class="fw-card"><div class="fw-title">'
            + this.escapeHtml(t(titleKey)) + '</div><div class="fw-count">'
            + this.escapeHtml(t(countKey, { done: done, n: total }))
            // Falls back to simply closing the card. The hook is null once the ending
            // has run, and `null && null()` is a button that is visibly there and does
            // nothing -- which is how this became an undismissable screen rather than a
            // stray overlay. A control the user can see must always do something, even
            // if by then all that is left to do is get out of the way.
            + '</div><button class="fw-skip" onclick="game._skipFinalWords ? game._skipFinalWords() : game.ui.hideFinalWordsWait()">'
            + this.escapeHtml(t('arena.finalWordsSkip')) + '</button></div>';
    }

    hideFinalWordsWait() {
        const el = document.getElementById('finalWordsWait');
        if (el && el.parentNode) el.parentNode.removeChild(el);
    }

    showControlsCard(mode) {
        this.hideControlsCard();
        const row = (k, v) => `<div class="ck">${k}</div><div class="cv">${v}</div>`;
        const touch=!!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        const spectator=mode==='arena';
        const specific=touch ? [
            [t('help.tap'),t(spectator?'help.act.inspect':'help.act.select')],
            [t('help.dragTouch'),t('help.act.pan')],
            [t(spectator?'help.holdTouch':'help.holdRelease'),t(spectator?'help.act.coord':'help.act.command')]
        ] : (spectator ? [
            [t('help.lmb'),t('help.act.inspect')],
            [t('help.lmbDrag'),t('help.act.pan')],
            [t('help.rmbHold'),t('help.act.coord')]
        ] : [
            [t('help.lmb'),t('help.act.select')],
            [t('help.lmbDrag'),t('help.act.box')],
            [t('help.rmb'),t('help.act.command')],
            [t('help.rmbDouble'),t('help.act.quickCommand')],
            [t('help.rmbDrag'),t('help.act.pan')],
            [t('help.panTool'),t('help.act.pan')]
        ]);
        const camera=touch ? [
            [t('help.pinch'),t('help.act.zoom')],
            [t('help.twist'),t('help.act.rotate')]
        ] : [
            ['W A S D / ↑ ↓ ← →',t('help.act.pan')],
            [t('help.mmb'),t('help.act.rotate')],
            [t('help.wheel'),t('help.act.zoom')]
        ];
        const grid = specific.map(([k, v]) => row(k, v)).join('')
            + `<div class="controls-sub">${t('help.camera')}</div>`
            + camera.map(([k, v]) => row(k, v)).join('')
            + `<div class="controls-sub">${t('audio.title')}</div>` + row('M', t('help.act.mute'));
        const el = document.createElement('dialog');
        el.className = 'controls-overlay';
        el.id = 'controlsOverlay';
        el.setAttribute('aria-labelledby', 'controlsTitle');
        el.innerHTML = `<div class="controls-card">
                <div class="controls-head"><span id="controlsTitle">${t('help.title')}</span><button type="button" class="controls-close" autofocus onclick="game.ui.hideControlsCard()" aria-label="${t('help.close')}">✕</button></div>
                <div class="controls-grid">${grid}</div>
            </div>`;
        this.mountDialog(el);
    }
    hideControlsCard() {
        const el = document.getElementById('controlsOverlay');
        if (el) { el.close(); el.remove(); }
    }

    // Localize a harness action outcome into the ENTRY'S MODEL language for the log
    // (the "Reassigned…", "Cannot afford…" bodies). Returns null when it can't —
    // English model, no structured code, or that code not translated yet — so the
    // caller shows the raw English body. This is the "game's voice in the model's
    // language" half; the reason (the model's own words) is already in that language,
    // and the headline stays in the UI language as chrome.
    renderOutcome(entry) {
        const lang = entry && entry.lang;
        const code = entry && entry.outcomeCode;
        if (!lang || lang === 'en' || !code) return null;
        if (typeof hasI18n !== 'function' || !hasI18n(lang, code)) return null;
        const p = entry.outcomeParams || {};
        const v = Object.assign({}, p);
        const EMO = { food: '🍖', wood: '🌲', stone: '🪨', gold: '🥇' };
        // resPlain.*, NOT res.*: the UI's res.* carry an emoji for the HUD, and these
        // words go inside a sentence. They used to be the same key, so whichever i18n
        // block merged last won — which silently stripped the emoji off the German,
        // Spanish and Chinese resource bar while English kept it.
        const resName = r => (hasI18n(lang, 'resPlain.' + r) ? tIn(lang, 'resPlain.' + r) : r);
        // Generic localization for the common primitive params, so the ~60 terse
        // rejection codes need no per-code case: any age id → the localized age
        // name, and a bare resource id → the resource word.
        const AGES = ['stone', 'neolithic', 'bronze', 'iron'];
        ['age', 'reqAge', 'minAge', 'effAge', 'targetAge', 'curAge'].forEach(k => {
            if (AGES.includes(v[k])) v[k] = tIn(lang, 'age.' + v[k]);
        });
        if (AGES.includes(v.res) === false && hasI18n(lang, 'resPlain.' + v.res)) v.res = tIn(lang, 'resPlain.' + v.res);
        // "from" used to be localized here — resPlain, then pull, then the raw token —
        // because it sat inside a German sentence ("Aus Leerlauf konnten keine Arbeiter
        // abgezogen werden") where an English word would have looked dropped in.
        // Those sentences are gone. What replaced them quotes "from" as what it is, the
        // API value the model typed, beside the state field that reports it — and there
        // the translation actively lied: „Leerlauf": leer (workers.idle ist 0) names the
        // same field twice, once in a word the model cannot send. An identifier stays an
        // identifier in every language.
        // Pull breakdown {idle:3, wood:2}: resource keys get the resource word, the
        // rest (idle/scout/repair/farm) their own label; unknown keys pass through.
        const pulledClause = obj => Object.keys(obj || {}).map(k =>
            `${obj[k]} ${EMO[k] ? resName(k) : (hasI18n(lang, 'pull.' + k) ? tIn(lang, 'pull.' + k) : k)}`
        ).join(', ') || '—';
        switch (code) {
            case 'log.out.reassigned':
                v.res = resName(p.res); v.near = tIn(lang, 'log.near.' + (p.near || 'tc')); v.pulled = pulledClause(p.pulled); break;
            case 'log.out.notDiscovered':
                v.res = resName(p.res); break;
            case 'log.out.farmManned':
                v.pulled = pulledClause(p.pulled);
                v.remaining = (p.left > 0) ? tIn(lang, 'log.out.farmLeft', { left: p.left }) : ''; break;
            case 'log.out.cannotAfford':
                v.what = p.age ? tIn(lang, 'age.' + p.age) : tgIn(lang, p.whatName || '');
                break;
            case 'log.out.trainUnit':
                v.unit = tgIn(lang, p.unitName || ''); break;
            case 'log.out.buildStarted':
                v.building = tgIn(lang, p.buildingName || ''); break;
            case 'log.out.researchStarted':
                v.tech = tgIn(lang, p.techName || ''); break;
            case 'log.out.researchedElsewhere':
                v.tech = tgIn(lang, p.techName || ''); v.host = tgIn(lang, p.hostName || ''); break;
            case 'log.out.ageUpStarted':
                v.age = tIn(lang, 'age.' + p.age); break;
            // farmAllManned / populationLimit: params already primitive
        }
        return tIn(lang, code, v);
    }

    compactDecisionEntries(log) {
        // A fast seat must not displace a slower seat's latest response. Keep all
        // commands from each latest turn; advice and delayed outcomes do not replace it.
        const latest = new Map(), fallback = new Map();
        for (const entry of log) {
            if (entry.isAdvice) continue;
            if (!fallback.has(entry.playerId)) fallback.set(entry.playerId, entry);
            const turn=entry.round??entry.move;
            if (turn != null && (!latest.has(entry.playerId)||turn>latest.get(entry.playerId))) latest.set(entry.playerId, turn);
        }
        return log.filter(entry => !entry.isAdvice && (latest.has(entry.playerId)
            ? (entry.round??entry.move) === latest.get(entry.playerId)
            : entry === fallback.get(entry.playerId)));
    }

    updateDecisionLog() {
        const entriesEl = document.getElementById('aiLogEntries');
        const countEl = document.getElementById('aiLogCount');
        if (!entriesEl || !this.game.openAIAIManager) return;

        const log = this.game.openAIAIManager.decisionLog;
        this.renderLogPlayerChips();
        this.renderLogTagChips();
        const f = this.logFilter();
        const filtering = !!(f.players.size || f.text || f.tags.size);
        const compact = entriesEl.classList.contains('collapsed');

        if (log.length === 0) {
            if (countEl) countEl.textContent = '';
            if (this._lastLogSig !== 'empty:' + getUiLang()) {
                entriesEl.innerHTML = `<div class="ai-log-empty" style="color:#6b7488;font-size:0.8em;padding:14px 8px;text-align:center;">${t('log.empty')}</div>`;
                this._lastLogSig = 'empty:' + getUiLang();
            }
            return;
        }

        // Only rebuild when the log actually changed (avoids re-triggering the
        // entry animation every second, which looks like flicker). The active
        // filter is part of the signature: without it, typing in the search box
        // would not repaint until the next decision arrived.
        const sig = [getUiLang(), this.game.openAIAIManager.decisionLogRevision, log.length, (log[0] ? log[0].timestamp : 0),
                     [...f.players].sort().join(','), f.text, [...f.tags].sort().join(','), compact].join(':');
        if (sig === this._lastLogSig) return;
        this._lastLogSig = sig;

        const actionNames = this.logActionNames();

        // playerId → seat for the team-badge chip on each entry: entries only
        // carry the civ name, which is ambiguous once two seats play the same civ.
        const seatOf = {};
        ((this.game.aiManager && this.game.aiManager.aiPlayers) || []).forEach(a => { seatOf[a.id] = a.seat; });

        // Decorate + filter in one pass over the WHOLE log, capping only after the
        // filters have run — so a search reaches the entire history, not just the
        // 160 entries that would have been rendered anyway.
        const view = [];
        const mistakes = this.logMistakeIndex(log), evidence = this.logEvidenceIndex(log);
        for (const entry of compact ? this.compactDecisionEntries(log) : log) {
            if (f.players.size && !f.players.has(entry.playerId)) continue;
            const tags = this.logTags(entry, mistakes, evidence);
            if (f.tags.size && !tags.some(x => f.tags.has(x.group))) continue;
            const pp = entry.params || {};
            const actionLabel = entry.isAdvice ? t('log.advice')
                : (actionNames[entry.action] || this.escapeHtml(entry.action));
            const detail = this.logDetail(pp, entry.playerId);
            if (f.text && !this.logHaystack(entry, actionLabel, detail, tags).includes(f.text)) continue;
            view.push({ entry, actionLabel, detail, tags });
            if (view.length >= 160) break;
        }

        if (countEl) countEl.textContent = filtering || compact ? `(${view.length}/${log.length})` : `(${log.length})`;

        if (view.length === 0) {
            entriesEl.innerHTML = `<div class="ai-log-empty" style="color:#6b7488;font-size:0.8em;padding:14px 8px;text-align:center;">${t('log.noMatches')}</div>`;
            entriesEl.scrollTop = 0;
            this.updateDecisionLogTopBtn();
            return;
        }

        let html = '';
        const now = Date.now();
        view.forEach(({ entry, actionLabel, detail, tags }, idx) => {
            // The head used to say how long ago the move was taken. Two things wrong
            // with that: the panel already carries the match clock, so "when" was
            // answered above -- and the number did not actually tick. This list only
            // repaints when the log CHANGES, so a card sat there reading "5s" for as
            // long as the seat took to move again.
            //
            // Move number and answer time do not age, and they are the two things a
            // reader wants from a card: which turn to open in the transcript, and how
            // long the seat thought about it. Entries that are not a model's move --
            // a pause, a piece of advice, an attack landing -- have neither, so those
            // keep the relative time and the tooltip says which of the two it is.
            const secondsAgo = Math.floor((now - entry.timestamp) / 1000);
            let timeStr;
            // The ROUND when there is one, the seat's own reply count when there is not.
            // In turn-based play every card of a round carries the same number, so the
            // column reads straight down; in an unrestricted game there are no rounds and
            // each model's count drifts on its own, which is the honest thing to show.
            const headNo = (entry.round != null) ? entry.round : entry.move;
            if (headNo) {
                // One decimal below ten seconds. The quick seats answer in 1.6s and the
                // slow ones in 118s; rounding the fast end to whole seconds would flatten
                // the only part of the range where a tenth still means something.
                const secs = entry.latencyMs != null ? entry.latencyMs / 1000 : null;
                const ms = secs == null ? '' : (secs < 10 ? secs.toFixed(1) : Math.round(secs)) + 's';
                timeStr = `<b class="log-move">#${headNo}</b>${ms ? ' ' + ms : ''}`;
                timeStr = `<span class="log-time" title="${t(entry.round != null ? 'log.roundTip' : 'log.headTip', { n: headNo })}">${timeStr}</span>`;
            } else {
                timeStr = `<span class="log-time" title="${t('log.agoTip')}">`
                    + `${secondsAgo < 5 ? t('log.now') : secondsAgo + 's'}</span>`;
            }
            const civColor = this.legibleColor(entry.color);
            const newCls = idx === 0 ? ' is-new' : '';
            // Stable per-entry id so we can pin the reader's scroll to one entry.
            if (entry._uid == null) entry._uid = (this._logUid = (this._logUid || 0) + 1);
            const key = entry._uid;

            // Spectator advice gets its own highlighted entry style.
            if (entry.isAdvice) {
                html += `
                    <div class="ai-log-entry is-advice${newCls}" data-key="${key}" style="border-left-color: ${civColor}">
                        <div class="log-line1">
                            ${timeStr}
                            ${this.teamDotHtml(seatOf[entry.playerId], 9)}
                            <span class="log-civ" style="color: ${civColor}">${this.escapeHtml(tg(entry.civName))}</span>
                            <span class="log-action">${t('log.advice')}</span>
                        </div>
                        <span class="log-reason">“${this.escapeHtml(entry.reason)}”</span>
                    </div>
                `;
                return;
            }

            // actionLabel/detail were computed during the filter pass above.
            // The entry's own flag, nothing else. This used to also sniff the action
            // NAME for "failed" or a warning emoji — so a lost turn was styled red only
            // if its tag happened to be spelled a certain way. Localising the tags
            // stripped the emoji out of malformed_action / reply_truncated /
            // no_action_provided and they silently went black, while tool_call_failed
            // and request_failed kept their red purely because the word "failed" is in
            // them. Every one of those is a turn the model lost; they all set failed
            // now, and styling reads the fact instead of guessing from the label.
            const isError = !!entry.failed;
            // The outcome body in the model's language (null → raw English fallback).
            const locOutcome = this.renderOutcome(entry);
            const rejection = locOutcome || entry.error || (entry.result && String(entry.result).replace(/^\[ERROR\]\s*/, '')) || t('log.rejected');

            const linked = this.logEntryLinkable(entry);
            html += `
                <div class="ai-log-entry${isError ? ' is-error' : ''}${newCls}${linked ? ' is-linked' : ''}" data-key="${key}"${
                    linked ? ` onclick="game.ui.openTranscriptAt(${key})" title="${t('log.openTranscript')}"` : ''
                } style="border-left-color: ${civColor}">
                    <div class="log-line1">
                        ${timeStr}
                        ${this.teamDotHtml(seatOf[entry.playerId], 9)}
                        <span class="log-civ" style="color: ${civColor}">${this.escapeHtml(tg(entry.civName))}</span>
                        <span class="log-action">${actionLabel}${this.escapeHtml(detail)}${entry.failed ? ` <span class="log-x">✗ ${t('log.rejected')}</span>` : ''}</span>
                    </div>
                    ${tags.length ? `<div class="log-tags">${tags.map(x => `<span class="log-tag is-${x.kind}" title="${this.escapeHtml(x.tip)}">${this.escapeHtml(x.label)}</span>`).join('')}</div>` : ''}
                    ${entry.reason ? `<span class="log-reason">“${this.escapeHtml(entry.reason)}”</span>` : ''}
                    ${entry.failed ? `<span class="log-error">⚠ ${this.escapeHtml(rejection)}</span>` : ''}
                    ${!entry.failed && (!entry.reason || f.text) && (locOutcome || entry.result) ? `<span class="log-outcome">${this.escapeHtml(locOutcome || entry.result.replace(/^OK\s*-\s*/, ''))}</span>` : ''}
                </div>
            `;
        });

        // Scroll anchoring: if the reader has scrolled into the history, pin the
        // entry they're looking at so the list stays put as new entries arrive at
        // the top (and old ones drop off the cap). Only at the very top do we keep
        // following the newest decisions. A raw pixel-delta is unreliable once the
        // 40-cap starts dropping entries from the bottom, so we anchor on an entry.
        const atTop = entriesEl.scrollTop <= 4;
        const prevTop = entriesEl.scrollTop;
        let anchorKey = null, anchorOffset = 0;
        if (!atTop) {
            const kids = entriesEl.children;
            for (let i = 0; i < kids.length; i++) {
                const el = kids[i];
                if (el.offsetTop + el.offsetHeight > prevTop) { // first (partly) visible entry
                    anchorKey = el.getAttribute('data-key');
                    anchorOffset = el.offsetTop - prevTop;
                    break;
                }
            }
        }

        entriesEl.innerHTML = html;

        if (atTop) {
            entriesEl.scrollTop = 0;
        } else if (anchorKey != null) {
            const el = entriesEl.querySelector(`[data-key="${anchorKey}"]`);
            // Anchor still present → restore its exact position; otherwise it fell
            // off the bottom of the cap, so keep the previous offset as a fallback.
            entriesEl.scrollTop = el ? (el.offsetTop - anchorOffset) : prevTop;
        } else {
            entriesEl.scrollTop = prevTop;
        }
        this.updateDecisionLogTopBtn();
    }

    // Show/hide the "scroll to top" arrow based on the log's scroll position.
    updateDecisionLogTopBtn() {
        const entriesEl = document.getElementById('aiLogEntries');
        const btn = document.getElementById('aiLogTopBtn');
        if (!entriesEl || !btn) return;
        btn.classList.toggle('visible', entriesEl.scrollTop > 24);
    }

    scrollDecisionLogTop() {
        const entriesEl = document.getElementById('aiLogEntries');
        if (entriesEl) entriesEl.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // Text from anywhere, safe as text AND inside a quoted attribute. It left quotes alone
    // (to b1280) while standing guard in some sixty attribute values, so a model name, a
    // seat id or a line of a transcript that held a quote closed the attribute it was put
    // in and wrote the next one itself.
    escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
    // A value as ONE string argument of an inline handler: onclick="f(${this.jsArg(v)})".
    // Escaping for HTML is not enough there, because the parser undoes it before the code
    // runs: f('&#39;);evil();(&#39;') is f('');evil();('') by the time it is a script. So
    // the value is first written as a string of the language (quotes, backslashes and line
    // ends escaped), and only then made safe for the attribute it stands in.
    jsArg(value) {
        return this.escapeHtml(JSON.stringify(String(value == null ? '' : value)));
    }

    // Compact token counts for the summary: 830 -> "830", 12480 -> "12.5k", 1.2M.
    fmtTokens(n) {
        n = Math.max(0, Math.round(n || 0));
        if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
        if (n >= 100000) return Math.round(n / 1000) + 'k';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
        return String(n);
    }

    // Team-badge chip: the UI twin of the ownership mark worn on building
    // flags and unit chests — same per-seat fill, SHAPE and contrast rim,
    // drawn as a tiny inline SVG. Returns '' when the seat is unknown so
    // callers can inline it unconditionally.
    //
    // Every caller passes the size it wants for its row; BADGE_UI_SCALE then
    // multiplies them ALL in one place, so the whole UI's badges resize together
    // without touching ten call sites. Bumped to 2 because at the base 9–12px the
    // shapes were hard to tell apart in a same-civ match (e.g. 4× Egypt), where
    // the seat badge is the ONLY thing distinguishing players. The in-world flags
    // and unit chests are a separate engine path (EngineUnits.badgeParts) and are
    // unaffected.
    teamDotHtml(seat, px = 11) {
        const BADGE_UI_SCALE = 2;
        px = Math.round(px * BADGE_UI_SCALE);
        const b = (typeof getTeamBadge === 'function') ? getTeamBadge(seat) : null;
        if (!b) return '';
        // Rim lifted to ~66% gray on the dark dashboard (near-black #222222 sinks
        // in); shape paths both come from the shared TEAM_BADGE_SHAPES so the DOM
        // chip and the world banner can never disagree. See civilizations.js.
        const rim = (typeof teamBadgeRimOnDark === 'function') ? teamBadgeRimOnDark(b) : b.rim;
        const d = (typeof TEAM_BADGE_SHAPES !== 'undefined' && TEAM_BADGE_SHAPES[b.shape])
            || (typeof TEAM_BADGE_SHAPES !== 'undefined' ? TEAM_BADGE_SHAPES.circle : '');
        return `<svg class="team-dot" style="width:${px}px;height:${px}px" viewBox="0 0 24 24" fill="${b.fill}" stroke="${rim}" stroke-width="2.4" stroke-linejoin="round"><title>${t('ui.teamColor')}</title><path d="${d}"/></svg>`;
    }

    // Lighten very dark civ colors (e.g. Yamato navy) so text/accents stay
    // legible on the dark dashboard background.
    legibleColor(hex) {
        if (!hex) return '#cdd6e8';
        let h = String(hex).replace('#', '');
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        if (h.length !== 6) return '#cdd6e8';
        const r = parseInt(h.slice(0, 2), 16);
        const g = parseInt(h.slice(2, 4), 16);
        const b = parseInt(h.slice(4, 6), 16);
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (lum >= 0.42) return '#' + h;
        const f = 0.55; // blend toward white
        const to2 = v => Math.round(v).toString(16).padStart(2, '0');
        return '#' + to2(r + (255 - r) * f) + to2(g + (255 - g) * f) + to2(b + (255 - b) * f);
    }

    updateSpectatorPlayerList() {
        const listEl = document.getElementById('spectatorPlayerList');
        if (!listEl || !this.game.aiManager) return;

        // Don't rebuild the list while the user is typing advice into a card —
        // re-rendering innerHTML would wipe the input and drop focus.
        this._adviceDrafts = this._adviceDrafts || {};
        const ae = document.activeElement;
        if (ae && ae.classList && ae.classList.contains('lb-advice-input')) return;

        const ageNames = {
            stone: t('age.stone'),
            neolithic: t('age.neolithic'),
            bronze: t('age.bronze'),
            iron: t('age.iron')
        };
        const civNames = this.civNames();

        const profiles = this.evalSeats();
        // Build a ranked snapshot
        const rows = this.game.aiManager.aiPlayers.map(ai => {
            const civ = getCivilization(ai.civilization);
            const colorHex = this.identityHex(ai.id, ai.civilization, ai.seat);
            const workers = ai.units.filter(u => u.type === 'worker').length;
            const military = ai.units.filter(u => u.type !== 'worker').length;
            const alive = !this.game.isPlayerEliminated(ai);

            let modelName = t('spec.rulebased');
            let thinking = false;
            let isLLM = false;
            let adviceCount = 0;
            let paused = false;
            let objective = '';
            let health = null;
            let thinkMs = 0;
            if (this.game.openAIAIManager && this.game.openAIAIManager.aiControllers) {
                const controller = this.game.openAIAIManager.aiControllers.find(c => c.id === ai.id);
                if (controller && controller.model) {
                    modelName = controller.model.name;
                    thinking = !!controller.pending;
                    thinkMs = this.thinkElapsedMs(controller);
                    isLLM = true;
                    adviceCount = (controller.pendingAdvice && controller.pendingAdvice.length) || 0;
                    paused = !!controller.paused;
                    objective = String(controller.objective || '').trim();
                    if (controller.stats) health = this.seatMetrics(controller);
                    // An MCP seat whose harness has made no call for longer than a round:
                    // it stopped or waits for its user (Hermes at its tool-call limit,
                    // Claude Code asking what to do), and someone has to tell it to go on.
                    if (health && controller.model.provider === 'mcp' && controller.model.mcpToken && typeof WarMcpLink === 'function') {
                        const mgr = this.game.openAIAIManager;
                        const quiet = mgr.mcpLink(controller.model.endpoint).quietMs(controller.model.mcpToken);
                        if (quiet != null && quiet > mgr.roundTimeoutMs()) health.harnessIdleMs = quiet;
                    }
                }
            }

            return { ai, civ, colorHex, workers, military, alive, modelName, thinking, thinkMs, isLLM, adviceCount, paused, objective, health,
                profile: isLLM && profiles ? profiles[ai.id] : null, score: this.spectatorPowerScore(ai) };
        });

        // Sort: alive first, the fallen by how long they lasted; then by power, or by the Index where the viewer asked for that
        // (overhaul step D1). A seat without an Index, a rule-based one or one that has not
        // decided yet, comes after those that have one, in the order of its power.
        const byIndex = this.lbSort() === 'index';
        const indexOf = r => (r.profile && r.profile.index && r.profile.index.value != null ? r.profile.index.value : -1);
        rows.sort((a, b) => this.rankOrder(a, b) || (byIndex ? indexOf(b) - indexOf(a) : 0) || (b.score - a.score));
        this.renderLbSort(rows.some(r => indexOf(r) >= 0));
        const maxScore = Math.max(1, ...rows.filter(r => r.alive).map(r => r.score));

        const countEl = document.getElementById('lbCount');
        if (countEl) {
            const aliveN = rows.filter(r => r.alive).length;
            countEl.textContent = `${aliveN}/${rows.length}`;
        }

        const mgr = this.game.openAIAIManager;
        const timeoutMs = (mgr && mgr.roundTimeoutMs && mgr.roundTimeoutMs()) || 90000;
        const adviceOpen = this._adviceOpen || (this._adviceOpen = new Set());

        let html = '';
        rows.forEach((r, idx) => {
            const rank = idx + 1;
            const ai = r.ai;
            const isLeader = r.alive && rank === 1 && rows.filter(x => x.alive).length > 1;
            const pct = r.alive ? Math.round((r.score / maxScore) * 100) : 0;
            const thinkPct = r.thinking ? this.thinkBarPct(mgr, r.thinkMs, timeoutMs) : 0;
            const thinkUrg = !!(mgr && mgr.turnBased && thinkPct >= 78);
            const showAdvice = adviceOpen.has(ai.id) || !!(this._adviceDrafts[ai.id]);
            const civShort = civNames[ai.civilization] || ai.civilization;
            const ageShort = ageNames[ai.age] || ai.age;
            const statusTag = !r.alive ? `<span class="lb-tag-elim">${t('spec.defeated')}</span>`
                : (r.paused ? `<span class="lb-tag-paused">${t('spec.paused')}</span>`
                : (r.thinking ? `<span class="lb-think${thinkUrg ? ' is-urgent' : ''}" onclick="event.stopPropagation(); game.ui.toggleTranscriptViewer(${this.jsArg(ai.id)})" title="${this.escapeHtml(t('spec.transcript'))}"><span class="dot"></span><span class="lb-think-sec">${Math.floor(r.thinkMs / 1000)}s</span></span>` : ''));
            const profileBlock = r.profile ? this.seatProfileHtml(r.profile, { health: r.health, paused: r.paused }) : ((r.isLLM && r.health && r.alive) ? this.seatHealthHtml(r.health, r.paused) : '');

            html += `
                <div class="lb-card is-compact rank-${rank}${isLeader ? ' leader' : ''}${r.alive ? '' : ' eliminated'}${r.paused ? ' paused' : ''}${r.thinking ? ' is-thinking' : ''}" style="--civ: ${this.legibleColor(r.colorHex)}" data-ai="${ai.id}" onclick="game.focusCameraOnAI(${this.jsArg(ai.id)})" title="${t('spec.cardHint')}">
                    <div class="lb-fly-tab" title="${t('spec.flyTabTitle')}" onclick="event.stopPropagation(); game.ui.openLbFlyout(${this.jsArg(ai.id)})">◀</div>
                    <div class="lb-head-row" title="${this.escapeHtml(r.modelName + ' · ' + civShort + ' · ' + ageShort)}">
                        <span class="lb-rank">${rank}</span>
                        ${this.teamDotHtml(ai.seat, 10)}
                        <span class="lb-model-name">${this.escapeHtml(r.modelName)}</span>
                    </div>
                    <div class="lb-sub-row">
                        <span class="lb-meta-civ" title="${this.escapeHtml(civShort + ' · ' + ageShort)}">${this.escapeHtml(civShort)} · ${this.escapeHtml(ageShort)}</span>
                        <span class="lb-sub-right">
                            ${statusTag}
                            <span class="lb-actions">
                                ${r.isLLM ? `<button class="lb-spy${this._transcriptFor === ai.id ? ' is-on' : ''}" onclick="event.stopPropagation(); game.ui.toggleTranscriptViewer(${this.jsArg(ai.id)})" title="${t('spec.transcript')}">🔎</button>` : ''}
                                ${(r.isLLM && r.alive) ? `<button class="lb-adv-btn${showAdvice ? ' is-on' : ''}" onclick="event.stopPropagation(); game.ui.toggleLbAdvice(${this.jsArg(ai.id)})" title="${t('spec.advicePlaceholder')}">💬${r.adviceCount ? `<b>${r.adviceCount}</b>` : ''}</button>` : ''}
                                ${(r.isLLM && r.alive) ? `<button class="lb-pause${r.paused ? ' is-paused' : ''}" onclick="event.stopPropagation(); game.ui.togglePauseModel(${this.jsArg(ai.id)})" title="${r.paused ? t('spec.resume') : t('spec.pause')}">${r.paused ? '▶' : '⏸'}</button>` : ''}
                            </span>
                        </span>
                    </div>
                    ${profileBlock}
                    <div class="lb-empire">
                        <div class="lb-emp-grp">
                            <span class="lb-stat">\u{1F465} ${ai.resources.population}/${ai.resources.maxPopulation}</span>
                            <span class="lb-stat" title="${this.escapeHtml(t('spec.bbWorkers'))}">\u{1F477} ${r.workers}</span>
                            <span class="lb-stat" title="${this.escapeHtml(t('spec.bbArmy'))}">\u2694\uFE0F ${r.military}</span>
                            <span class="lb-stat" title="${this.escapeHtml(t('spec.bbBuildings'))}">\u{1F3DB}\uFE0F ${ai.buildings.length}</span>
                        </div>
                        <div class="lb-emp-grp lb-emp-res">
                            <span class="lb-stat">\u{1F356} ${this.compactNum(ai.resources.food)}</span>
                            <span class="lb-stat">\u{1F332} ${this.compactNum(ai.resources.wood)}</span>
                            <span class="lb-stat">\u{1FAA8} ${this.compactNum(ai.resources.stone)}</span>
                            <span class="lb-stat">\u{1F947} ${this.compactNum(ai.resources.gold)}</span>
                        </div>
                    </div>
                    ${(r.isLLM && r.alive && showAdvice) ? `
                    <div class="lb-advice" onclick="event.stopPropagation()">
                        <input class="lb-advice-input" type="text" maxlength="400"
                            data-ai="${this.escapeHtml(ai.id)}"
                            placeholder="${t('spec.advicePlaceholder')}"
                            value="${this.escapeHtml(this._adviceDrafts[ai.id] || '')}"
                            oninput="game.ui.onAdviceInput(${this.jsArg(ai.id)}, this.value)"
                            onkeydown="if(event.key==='Enter'){event.preventDefault();game.ui.sendAdvice(${this.jsArg(ai.id)});}">
                        <button class="lb-advice-send" title="${t('spec.adviceSend')}" onclick="game.ui.sendAdvice(${this.jsArg(ai.id)})">➤</button>
                    </div>` : ''}
                    <div class="lb-edge-track" title="${r.thinking ? this.escapeHtml(t('spec.thinking')) : ''}">
                        <div class="lb-edge-fill${r.thinking ? (' is-thinking' + (thinkUrg ? ' is-urgent' : '') + (!mgr || !mgr.turnBased ? ' is-rt' : '')) : ''}" style="width:${r.thinking ? thinkPct : 0}%"></div>
                    </div>
                </div>
            `;
        });

        listEl.innerHTML = html;

        // Keep an open achievements flyout live: refresh its content and keep it
        // anchored to its card (rank order can shuffle cards around).
        if (this._lbFlyoutAi) {
            const flyAi = this.game.aiManager.aiPlayers.find(a => a.id === this._lbFlyoutAi);
            if (flyAi) { this.renderLbFlyout(flyAi); this.positionLbFlyout(); }
            else this.closeLbFlyout();
        }
    }

    // ---- The race chart (overhaul step D5) ------------------------------------
    // The summary's own line chart, small and live beside the minimap: who stood where
    // over the match so far, with every age-up and Wonder marked as the summary marks
    // them, and a tick wherever a seat changed its plan. Same samples, same thinning to
    // 300 points, and the same signature check, so it redraws only when a sample or a
    // plan change has arrived.
    raceOn() { return !!this.viewPreferences().race; }
    toggleRaceChart(on = !this.raceOn()) {
        this.viewPreferences().race = !!on;
        this.saveViewPreferences();
        this.refreshRaceChart();
        if (this.broadcastOn() && this.renderBroadcast) this.renderBroadcast();   // its icon on the board follows
    }
    setRaceMode(mode) {
        this._raceMode = mode === 'gathered' ? 'gathered' : 'power';
        this.updateRaceChart();
    }
    refreshRaceChart() {
        const on = this.raceOn(), panel = document.getElementById('raceChart'), btn = document.getElementById('raceBtn');
        if (btn) { btn.classList.toggle('sb-on', on); btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
        if (panel) panel.style.display = on ? '' : 'none';
        // Said on the body too: in broadcast mode the caption keeps clear of the chart.
        if (document.body && document.body.classList) document.body.classList.toggle('race-view', on);
        this.updateRaceChart();
    }
    // A seat's plan revisions as marks on the chart's clock (from unscored qualitative plan.history).
    racePlanMarks() {
        const marks = [], seats = this.evalSeats() || {};
        for (const id in seats) {
            const hist = seats[id].plan && seats[id].plan.history;
            for (const h of hist || []) if (h.sec != null) marks.push({ id, t: h.sec });
        }
        return marks;
    }
    updateRaceChart() {
        if (!this.raceOn() || !document.getElementById('raceChart')) return;
        this.renderSummaryChart({ el: { box: 'raceChartBox', main: 'raceChartMain', title: 'raceTitle', gathered: 'raceModeGathered', power: 'raceModePower' },
            mode: this._raceMode || 'power', marks: this.racePlanMarks(), sigKey: 'race' });
        const box = document.getElementById('raceChartBox'), wait = document.getElementById('raceWait');
        if (box && wait) wait.style.display = box.style.display === 'none' ? '' : 'none';
    }

    // ---- The evaluation profile on the seat cards (overhaul step D1) ----------
    // What the ledger has worked out for the match being watched, by seat id. The
    // ledger is fed by the transcript recorder as lines are written (js/eval/ledger.js),
    // so these are the numbers the exported file gives. null when nothing is recorded.
    evalSeats() {
        const ledger = this.evalLedger();
        if (!ledger) return null;
        const byId = {};
        for (const s of ledger.profile().seats) byId[s.id] = s;
        return byId;
    }

    // The ledger of the match being watched. The file gets the five-second timeline as
    // one line at the end, so while the match runs the ledger is shown the timeline as it
    // stands: the object that line will be written from.
    evalLedger() {
        const tr = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        if (!tr || !tr.ledger) return null;
        if (tr.ledger.preview && this.game._timeline) tr.ledger.preview(this.game._timeline);
        return tr.ledger;
    }

    // Five Scale v4 pillars (grounding, macro, spatial, tactical, strategy) plus WAR Score.
    // Tooltips surface the raw transcript facts behind every bar.
    evalTips(p) {
        const share = v => v == null ? '–' : (v * 100).toFixed(v > 0.9995 || v < 0.0005 ? 0 : 1) + ' %';
        const g = p.grounding || {}, m = p.macro || {}, sp = p.spatial || {}, ta = p.tactical, st = p.strategy, top = (g.mistakes || [])[0];
        const chances = ta ? (ta.episodes || 0) + (ta.wonders || 0) : 0;
        const okNonWait = g.okNonWait != null ? g.okNonWait : ((g.ok || 0) - (g.waits || 0));
        return {
            grounding: !g.rated ? (g.waits ? t('eval.groundingWaits', { n: g.waits }) : t('eval.groundingNone'))
                : t('eval.groundingTip', { ok: okNonWait, judged: g.rated, pct: share(g.rate), contended: g.contended || 0 })
                    + (g.waits ? ' ' + t('eval.waits', { n: g.waits }) : '')
                    + (top ? ' ' + t('eval.mistakes', { code: top.code, n: top.n, repeated: g.repeated || 0 }) : ''),
            macro: m.score == null ? t('eval.groundingNone')
                : t('eval.macroTip', {
                    dev: m.devScore == null ? '–' : Math.round(m.devScore),
                    idle: share(m.avgIdle),
                    bw: share(m.bwUtil),
                    waits: m.passiveWaits || 0
                }),
            spatial: sp.score == null ? t('eval.groundingNone')
                : t('eval.spatialTip', {
                    exp: sp.maxExplored == null ? '–' : Math.round(sp.maxExplored) + '%',
                    disc: sp.discovered || 0,
                    opp: sp.opponents || 0,
                    errs: sp.spatialErrors || 0
                }),
            tactical: !ta ? '' : (!ta.judged && !ta.battles) ? t('eval.groundingNone') : (!chances && !ta.battles) ? t('eval.tacticalNone')
                : t('eval.tacticalTip', {
                    atOnce: ta.atOnce != null ? ta.atOnce : 0, episodes: ta.episodes || 0,
                    answered: ta.answered != null ? ta.answered : 0, lost: ta.lost != null ? ta.lost : 0,
                    wonderAnswered: ta.wonderAnswered != null ? ta.wonderAnswered : 0, wonders: ta.wonders || 0,
                    battles: ta.battles || 0, destroyed: ta.destroyed != null ? ta.destroyed : 0,
                    unitsLost: ta.unitsLost != null ? ta.unitsLost : 0
                }),
            strategy: !st ? '' : !st.samples ? t('eval.strategyNone')
                : (st.final && st.rank != null ? t('eval.strategyPlaced', { rank: st.rank, of: st.of }) + ' ' : '')
                    + t('eval.strategyTip', {
                        dom: st.trajDom == null ? '–' : Math.round(st.trajDom),
                        share: share(st.powerShare), even: share(st.evenShare), lead: share(st.leadShare),
                        destroyed: st.destroyed, lost: st.lost
                    })
                    + (st.final ? '' : ' ' + t('eval.strategyLive')),
            index: !p.index || p.index.value == null ? t('eval.groundingNone')
                : t('eval.indexTip', { n: p.index.of, parts: p.index.parts })
        };
    }

    // Which way the seat cards are ordered: by power, as always, or by WAR Score.
    lbSort() { return this.viewPreferences().lbSort === 'index' ? 'index' : 'power'; }
    setLbSort(sort) {
        this.viewPreferences().lbSort = sort === 'index' ? 'index' : 'power';
        this.saveViewPreferences();
        this._lbSortSig = null;
        this.updateSpectatorPlayerList();
    }
    renderLbSort(any) {
        const el = document.getElementById('lbSort');
        if (!el) return;
        const sort = this.lbSort(), sig = [any, sort, getUiLang()].join(':');
        if (sig === this._lbSortSig) return;
        this._lbSortSig = sig;
        el.style.display = any ? '' : 'none';
        el.innerHTML = [['power', 'spec.sortPower'], ['index', 'spec.sortIndex']].map(([key, label]) =>
            `<button class="lb-sort-btn${sort === key ? ' is-on' : ''}" aria-pressed="${sort === key}" title="${this.escapeHtml(t('spec.sortTip'))}"`
            + ` onclick="event.stopPropagation(); game.ui.setLbSort('${key}')">${this.escapeHtml(t(label))}</button>`).join('');
    }

    seatProfileHtml(p, opts = null) {
        if (!p || !p.decisions) return '';
        const esc = s => this.escapeHtml(String(s)), tips = this.evalTips(p);
        const dimsList = (typeof WarEval !== 'undefined' && WarEval.SCORED)
            ? WarEval.SCORED : ['grounding', 'macro', 'spatial', 'tactical', 'strategy'];
        const bar = key => {
            const score = p[key] && p[key].score;
            return `<span class="lb-dim is-${key}${score == null ? ' is-empty' : ''}" title="${esc(tips[key] || '')}">`
                + `<span class="lb-dim-name">${esc(t('eval.short.' + key))}</span>`
                + `<span class="lb-dim-track"><i style="width:${score == null ? 0 : Math.round(score)}%"></i></span>`
                + `<b>${score == null ? '–' : Math.round(score)}</b></span>`;
        };
        const spark = typeof this.benchSeatSparkSvg === 'function' ? this.benchSeatSparkSvg(p.id) : '';
        const sparkHtml = spark
            ? `<span class="lb-spark" role="button" tabindex="0" onclick="event.stopPropagation(); game.ui.toggleBenchFull(true)" title="${esc(t('bench.b.openTip'))}">${spark}</span>`
            : '';
        const warVal = p.index && p.index.value != null ? Math.round(p.index.value) : '–';
        const index = `<span class="lb-dim lb-index${p.warmup ? ' is-warmup' : ''}" title="${esc(tips.index || '')}">`
            + `<span class="lb-dim-name">${esc(t('eval.indexShort'))}</span>`
            + `<b>${warVal}</b>`
            + (p.warmup ? `<small>${esc(t('bench.early'))}</small>` : '')
            + `</span>`;
        const m = p.macro || {}, b = m.batch || null, sh = b && b.shares ? b.shares : null;
        const segs = sh ? [['c3', sh.three], ['c2', sh.two], ['c1', sh.one], ['j0', sh.justified0], ['p0', sh.passive0]]
            .filter(([, v]) => v > 0)
            .map(([cls, v]) => `<i class="bb-batch-seg is-${cls}" style="width:${(v * 100).toFixed(1)}%"></i>`).join('') : '';
        const batchTip = b ? t('bench.batchTip', { c3: b.three, c2: b.two, c1: b.one, j0: b.justified0, p0: b.passive0 }) : '';
        const batchEl = segs ? `<span class="bb-batch is-compact" title="${esc(batchTip)}">${segs}</span>` : '';
        const e = p.efficiency || {};
        const okD = m.okPerDecision == null ? null : m.okPerDecision.toFixed(1) + ' ' + t('bench.unitOkDec');
        const lat = e.latencyMs && e.latencyMs.median != null
            ? (e.latencyMs.median >= 1000 ? (e.latencyMs.median / 1000).toFixed(1) + 's' : Math.round(e.latencyMs.median) + 'ms') : null;
        const outOk = e.outputPerValidOrder == null ? null : Math.round(e.outputPerValidOrder) + ' ' + t('bench.unitOutOk');
        const meta = [okD, lat, outOk].filter(Boolean).join(' · ');
        // Deduplicated health alerts folded into the footer so latency isn't repeated twice
        const h = opts && opts.health, paused = !!(opts && opts.paused);
        const warns = [];
        if (h) {
            if (h.roundsMissed) warns.push(`<span class="lb-warn warn" title="${esc(t('sh.missedTip'))}">${esc(t('sh.missed', { n: h.roundsMissed }))}</span>`);
            if (h.timeouts || h.networkErrors) warns.push(`<span class="lb-warn bad" title="${esc(t('sh.errorsTip'))}">${esc(t('sh.errors', { n: h.timeouts + h.networkErrors }))}</span>`);
            if (h.contextOverflows) warns.push(`<span class="lb-warn warn" title="${esc(t('sh.overflowTip'))}">${esc(t('sh.overflow', { n: h.contextOverflows }))}</span>`);
            if (!paused && h.harnessIdleMs) warns.push(`<span class="lb-warn bad" title="${esc(t('sh.idleTip'))}">${esc(t('sh.idle', { n: Math.round(h.harnessIdleMs / 1000) }))}</span>`);
            if (!paused && h.silentMs > 60000) warns.push(`<span class="lb-warn bad" title="${esc(t('sh.silentTip'))}">${esc(t('sh.silent', { n: Math.round(h.silentMs / 1000) }))}</span>`);
        }
        const foot = (batchEl || meta || warns.length)
            ? `<div class="lb-foot">${batchEl}${meta ? `<span>${esc(meta)}</span>` : ''}${warns.join('')}</div>`
            : '';
        return `<div class="lb-profile${sparkHtml ? ' has-spark' : ''}" onclick="event.stopPropagation(); game.ui.toggleBenchFull && game.ui.toggleBenchFull(true)">${dimsList.filter(k => p[k]).map(bar).join('')}${sparkHtml}${index}</div>${foot}`;
    }

    // ---- Leaderboard achievement flyout --------------------------------------
    // Click a card → flyout with that player's achievements (age, completed
    // researches, unit and building breakdown). One at a time; clicking the same
    // card toggles it, any click elsewhere closes it.
    openLbFlyout(aiId) {
        const ai = this.game.aiManager.aiPlayers.find(a => a.id === aiId);
        if (!ai) return;
        if (this._lbFlyoutAi === aiId) { this.closeLbFlyout(); return; } // toggle
        this._lbFlyoutAi = aiId;
        if (!this._lbFlyoutEl) {
            const el = document.createElement('div');
            el.className = 'lb-flyout';
            document.body.appendChild(el);
            this._lbFlyoutEl = el;
            // Auto-close on any press elsewhere. Capture phase, so it runs before
            // the pressed element's own handlers; only presses inside the flyout
            // or on a flyout TAB (whose own onclick opens/toggles) are exempt —
            // a press on the card body counts as "elsewhere" and closes it.
            document.addEventListener('mousedown', (e) => {
                if (!this._lbFlyoutAi) return;
                if (this._lbFlyoutEl && this._lbFlyoutEl.contains(e.target)) return;
                if (e.target.closest && e.target.closest('.lb-fly-tab')) return;
                this.closeLbFlyout();
            }, true);
        }
        this.renderLbFlyout(ai);
        this._lbFlyoutEl.style.display = 'block';
        this.positionLbFlyout();
    }

    renderLbFlyout(ai) {
        const el = this._lbFlyoutEl;
        if (!el) return;
        const civ = getCivilization(ai.civilization);
        const controller = (this.game.openAIAIManager && this.game.openAIAIManager.aiControllers)
            ? this.game.openAIAIManager.aiControllers.find(c => c.id === ai.id) : null;
        const model = controller ? controller.model.name : t('spec.rulebased');
        const ageNames = { stone: t('age.stone'), neolithic: t('age.neolithic'), bronze: t('age.bronze'), iron: t('age.iron') };
        const civKey = 'civ.' + ai.civilization + '.name';
        const civName = t(civKey) !== civKey ? t(civKey) : ai.civilization;
        const esc = s => this.escapeHtml(s);

        // Completed researches — each chip carries the tech's own description as a
        // hover tip, mirroring the build-menu cards in player mode.
        const techs = Object.keys(ai.researchedTechs || {}).map(id => {
            const def = civ && civ.techTree && civ.techTree[id];
            return { name: def ? tg(def.name) : id, desc: def ? tg(def.description || '') : '' };
        });

        const current=ai.currentResearch;
        const currentDef=current&&civ?.techTree?.[current.techId];
        const progress=current?Math.max(0,Math.min(100,Math.round(current.progressPercent??(current.duration?current.progress/current.duration*100:0)))):0;
        const currentChip=current?`<span class="lb-fly-chip is-researching" title="${esc(currentDef?tg(currentDef.description||''):'')}">⏳ ${esc(currentDef?tg(currentDef.name):current.techId)} · ${progress}%</span>`:'';
        const researchChips=techs.map(x=>`<span class="lb-fly-chip" title="${esc(x.desc)}">${esc(x.name)}</span>`).join('')+currentChip;

        // Units grouped by class; the tip describes the class (utype.* strings,
        // the same short descriptions used on selected-unit cards).
        const unitIcons = { worker: '👷', infantry: '⚔️', ranged: '🏹', cavalry: '🐎', support: '✚', siege: '🪨' };
        const unitGroups = {};
        ai.units.forEach(u => {
            const k = u.type === 'worker' ? 'worker' : (u.unitType || 'infantry');
            unitGroups[k] = (unitGroups[k] || 0) + 1;
        });
        // The chip's LABEL, not only its tip. Techs and buildings on this panel go
        // through tg() and the resource rows through resPlain.*, so the unit column was
        // the only one still showing a raw English key while everything around it
        // changed language. tg() cannot help here: these are unit CLASSES, not unit
        // defs, and the class exists only as this grouping. uclass.* is the head half of
        // the utype.* line the tooltip already carries, so chip and tip name the same
        // thing in the same words.
        const uclass = k => { const key = 'uclass.' + k; return t(key) !== key ? t(key) : k; };
        const unitChips = Object.entries(unitGroups)
            .map(([k, n]) => `<span class="lb-fly-chip" title="${esc(this.getUnitTypeDescription(k))}">${unitIcons[k] || '⚔️'} ${esc(uclass(k))} ×${n}</span>`).join('');

        // Buildings grouped by type; an "uc:" key prefix separates sites still
        // under construction from finished ones (rendered with a 🏗 marker). Each
        // chip's tip is the building's description, like the build menu.
        const bGroups = {};
        ai.buildings.forEach(b => {
            const def = (typeof getBuildingDef === 'function') ? getBuildingDef(b.type) : null;
            const name = b.isWonder ? tg(b.name) : (def ? tg(def.name) : b.type);
            const key = (b.underConstruction ? 'uc:' : 'ok:') + name;
            if (!bGroups[key]) bGroups[key] = { n: 0, desc: def ? tg(def.description || '') : (b.isWonder ? tg(b.description || '') : '') };
            bGroups[key].n++;
        });
        const bChips = Object.entries(bGroups)
            .map(([k, g]) => {
                const uc = k.startsWith('uc:');
                return `<span class="lb-fly-chip" title="${esc(g.desc)}">${uc ? '🏗 ' : ''}${esc(k.slice(3))} ×${g.n}</span>`;
            }).join('');

        // Resource nodes as THIS SEAT understands them. Read from _lastNodeCounts — the
        // copy buildGameStateJSON keeps of the very number the model was handed — and not
        // recomputed here. Two reasons, both load-bearing:
        //
        // knownAmount() ADDS to _knownResIdx whenever a node is currently visible. Calling
        // it from a render tick would teach the seat a node it was never told about, and a
        // node learned because a human opened a panel is the harness playing the game.
        //
        // And a freshly computed count would not be what the seat read. "Known" is a fact
        // about the seat, so it updates when the seat takes its turn, not when we redraw.
        //
        // Deliberately NOT game.discoveredNodeCounts(), which counts LIVE amounts for the
        // results graph: a node a rival drains out of this seat's sight still counts here
        // at its last-seen amount, which is exactly the belief the model is acting on.
        // Zeros are shown rather than omitted — "this seat has found no gold" is the whole
        // point of the panel, and an absent row would read as "not applicable".
        // Always four chips, zeros included. "This seat has found no gold" is the most
        // telling reading the panel offers, and a sentence in place of the row said less
        // than a 0 while breaking the format around it.
        //
        // WHICH number counts as "known" depends on the kind of seat, because the two
        // kinds do not know things the same way — one source each, chosen to match how
        // that seat actually decides:
        //
        // A model seat reasons from a snapshot it was handed, so its knowledge is
        // _lastNodeCounts, the copy buildGameStateJSON keeps of the very number it read.
        // Before its first turn it has been told nothing, and four zeros say precisely
        // that. It is NOT recomputed here: knownAmount() ADDS to _knownResIdx whenever a
        // node is visible, so calling it from a render tick would teach a seat about a
        // node because a human opened a panel.
        //
        // A rule-based seat is never handed a state; it queries the world each tick, so
        // discoveredNodeCounts — its own scouted set, live amounts — IS its knowledge.
        // Showing it zeros for a tidy layout would have printed a plain falsehood about a
        // seat that had scouted half the map.
        //
        // And deliberately NOT discoveredNodeCounts for MODEL seats: that reads live
        // amounts, while a node a rival drains out of a model's sight has to keep
        // counting at its last-seen value, because that is the belief it still acts on.
        const known = controller
            ? (ai._lastNodeCounts || { food: 0, wood: 0, stone: 0, gold: 0 })
            : this.game.discoveredNodeCounts(ai);
        const nodeChips = ['food', 'wood', 'stone', 'gold'].map(k =>
            `<span class="lb-fly-chip">${esc(t('res.' + k))} ×${known[k] || 0}</span>`).join('');

        const colorHex = ai ? this.identityHex(ai.id, ai.civilization, ai.seat) : '#' + ((civ && civ.color) || 0xffffff).toString(16).padStart(6, '0');
        const obj = controller && String(controller.objective || '').trim();
        const planArr = controller && Array.isArray(controller.plan) ? controller.plan.filter(Boolean) : [];
        const planSec = (obj || planArr.length)
            ? `<div class="lb-fly-sec"><div class="lb-fly-h">🎯 ${esc(t('log.plan'))}</div>`
                + `<div class="lb-fly-body lb-fly-plan">${obj ? `<div class="lb-fly-obj">${esc(obj)}</div>` : ''}`
                + (planArr.length ? `<ol class="lb-fly-steps">${planArr.slice(0, 6).map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '')
                + `</div></div>`
            : '';
        el.innerHTML = `
            <div class="lb-fly-head" style="--civ:${this.legibleColor(colorHex)}">
                <b>${esc(model)}</b><span>${esc(civName)} · ${ageNames[ai.age] || ai.age}</span>
            </div>
            ${planSec}
            <div class="lb-fly-sec"><div class="lb-fly-h">🪶 ${t('spec.flyResearch')}</div>
                <div class="lb-fly-body">${researchChips || `<i>${t('spec.flyNone')}</i>`}</div></div>
            <div class="lb-fly-sec"><div class="lb-fly-h">👥 ${t('spec.flyUnits', { n: ai.units.length })}</div>
                <div class="lb-fly-body">${unitChips || `<i>${t('spec.flyNone')}</i>`}</div></div>
            <div class="lb-fly-sec"><div class="lb-fly-h">🏛️ ${t('spec.flyBuildings', { n: ai.buildings.length })}</div>
                <div class="lb-fly-body">${bChips || `<i>${t('spec.flyNone')}</i>`}</div></div>
            <div class="lb-fly-sec"><div class="lb-fly-h" title="${esc(t('spec.flyNodesTip'))}">⛏️ ${t('spec.flyNodes')}</div>
                <div class="lb-fly-body">${nodeChips}</div></div>`;
    }

    positionLbFlyout() {
        const el = this._lbFlyoutEl;
        if (!el || !this._lbFlyoutAi) return;
        const card = document.querySelector(`.lb-card[data-ai="${CSS.escape(this._lbFlyoutAi)}"]`);
        if (!card) { this.closeLbFlyout(); return; }
        const r = card.getBoundingClientRect();
        el.style.right = (window.innerWidth - r.left + 10) + 'px';
        el.style.left = 'auto';
        el.style.top = Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, r.top)) + 'px';
    }

    closeLbFlyout() {
        this._lbFlyoutAi = null;
        if (this._lbFlyoutEl) this._lbFlyoutEl.style.display = 'none';
    }

    onAdviceInput(aiId, value) {
        this._adviceDrafts = this._adviceDrafts || {};
        this._adviceDrafts[aiId] = value;
    }

    sendAdvice(aiId) {
        this._adviceDrafts = this._adviceDrafts || {};
        // Exact-match the card's input (data-ai) — never a substring query, so
        // advice can't be read from or routed to the wrong model's card.
        const input = document.querySelector(`.lb-advice-input[data-ai="${CSS.escape(aiId)}"]`);
        // The draft is the source of truth (kept in sync on every keystroke); fall
        // back to the live input value only if no draft exists yet.
        const text = (this._adviceDrafts[aiId] || (input ? input.value : '') || '').trim();
        if (!text) return;
        const ok = this.game.openAIAIManager && this.game.openAIAIManager.addAdvice(aiId, text);
        this._adviceDrafts[aiId] = '';
        if (input) { input.value = ''; input.blur(); }
        if (ok) this.updateSpectatorPlayerList();
    }

    // Spectator play/pause for a model. Resuming is instant; pausing asks first,
    // since a paused model skips its turns and falls behind (a real disadvantage).
    togglePauseModel(aiId) {
        const mgr = this.game.openAIAIManager;
        if (!mgr) return;
        if (mgr.isPaused(aiId)) {
            mgr.setPaused(aiId, false);
            this.updateSpectatorPlayerList();
            return;
        }
        const ctrl = mgr.aiControllers.find(c => c.id === aiId);
        const name = ctrl && ctrl.model ? ctrl.model.name : '';
        this.showConfirm(
            t('dlg.pauseBody', { name: this.escapeHtml(name) }),
            () => { mgr.setPaused(aiId, true); this.updateSpectatorPlayerList(); },
            { title: t('dlg.pauseTitle'), confirmLabel: t('dlg.pauseConfirm'), cancelLabel: t('dlg.cancel') }
        );
    }

    // ----------------------------------------------------------------
    // Arena benchmark summary
    // ----------------------------------------------------------------
    summaryReasonText(reason) {
        const key = 'sum.reason.' + reason;
        return t(key) !== key ? t(key) : t('sum.reason.gameover');
    }

    // The live seat-health strip (review #11): how the seat's endpoint is doing right now,
    // from the same metrics the results screen shows. Only what has happened is shown --
    // nothing before the first answer, no rate before the first command.
    seatHealthHtml(m, paused = false) {
        const bits = [];
        const esc = s => this.escapeHtml(String(s));
        const lat = m.latLate || m.avgLatency;
        if (lat) bits.push(`<span class="sh-lat${lat > 60000 ? ' bad' : lat > 20000 ? ' warn' : ''}" title="${esc(t('sh.latencyTip'))}">\u23F1 ${(lat / 1000).toFixed(1)}s</span>`);
        if (m.attempted) bits.push(`<span class="${m.successRate < 0.5 ? 'warn' : ''}" title="${esc(t('sh.successTip'))}">\u2713 ${Math.round(m.successRate * 100)}%</span>`);
        if (m.roundsMissed) bits.push(`<span class="warn" title="${esc(t('sh.missedTip'))}">${esc(t('sh.missed', { n: m.roundsMissed }))}</span>`);
        if (m.timeouts || m.networkErrors) bits.push(`<span class="bad" title="${esc(t('sh.errorsTip'))}">${esc(t('sh.errors', { n: m.timeouts + m.networkErrors }))}</span>`);
        if (m.contextOverflows) bits.push(`<span class="warn" title="${esc(t('sh.overflowTip'))}">${esc(t('sh.overflow', { n: m.contextOverflows }))}</span>`);
        if (!paused && m.harnessIdleMs) bits.push(`<span class="bad" title="${esc(t('sh.idleTip'))}">${esc(t('sh.idle', { n: Math.round(m.harnessIdleMs / 1000) }))}</span>`);
        if (!paused && m.silentMs > 60000) bits.push(`<span class="bad" title="${esc(t('sh.silentTip'))}">${esc(t('sh.silent', { n: Math.round(m.silentMs / 1000) }))}</span>`);
        return bits.length ? `<div class="lb-health">${bits.join('')}</div>` : '';
    }

    // One seat's metrics from its controller's counters: the results screen and the live
    // seat-health strip (review #11) read the same function, so they cannot disagree.
    seatMetrics(controller) {
        const st = controller.stats;
        const lat = st.latencies;
        const avg = lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : 0;
        const ctxOv = st.contextOverflows || 0;
        // Rounds the seat was asked but did not answer inside the deadline. The
        // counter existed and was never read, so the fair number was collected
        // and thrown away while an unfair one (see the deadline-abort branch in
        // sendToOpenAI) was displayed in its place.
        const missed = st.roundsMissed || 0;
        // Turns lost to a rate limit the retry could not clear. Same standing as
        // a context overflow or a missed round: really lost, so not "answered" —
        // but caused by how fast the ACCOUNT is being driven, not by the model,
        // so it must not read as the endpoint being unreachable.
        const rlLost = st.rateLimitLost || 0;
        const responded = Math.max(0, st.requests - st.timeouts - st.networkErrors - ctxOv - missed - rlLost);
        // Context overflows are lost turns caused by the HARNESS's budgeting,
        // not the endpoint — count them visibly but keep them out of the
        // model's reliability score (both numerator and denominator).
        // Missed rounds leave BOTH sides, exactly like context overflows: the
        // harness cut the request, so it is neither evidence for nor against the
        // endpoint. Latency is reported as latency — that is what the mode is for.
        const reliabilityBase = Math.max(0, st.requests - ctxOv - missed - rlLost);
        // An outage, described rather than judged. A seat can lead a match on
        // tech, have its endpoint go from 8s to 58s and stop, be dismantled over
        // a stretch where it answers four rounds to the others' thirteen -- and
        // the card will say "defeated" with no hint that it went quiet.
        //
        // The numbers only. Whether it would have survived is not the harness's
        // to say: it may have had thirty workers and nothing to fight with, and
        // deciding that is picking the winner of an argument the summary cannot
        // see.
        const lats = (lat || []).slice();
        const med = (arr) => arr.length ? arr.slice().sort((a, b) => a - b)[arr.length >> 1] : 0;
        // Measured to the end of play, not to now: the results are drawn after the closing
        // questions, and a final word that took three minutes made the winner "silent for
        // the last 4 min" (asp67, 27 Oct, Hermes). The closing question is not a turn.
        // And a seat that was eliminated stops at its elimination: Egypt, out at 29:41 of a
        // 79-minute match, was "silent for the last 50 min" (asp67, 28 Oct).
        const until = Math.min((this.game && !this.game.gameStarted && this.game.arenaEndedAt) || Date.now(), controller.defeatedAt || Infinity);
        // Without the time the user had the seat paused: OpenCode, paused for most of its
        // last nine minutes, was "silent for the last 9 min" (asp67, 28 Oct).
        const pauses = (controller._pauseLog || []).concat(controller._pausedAt ? [[controller._pausedAt, until]] : []);
        const pausedMs = st.lastAnswerAt ? pauses.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, until) - Math.max(a, st.lastAnswerAt)), 0) : 0;
        const silentMs = st.lastAnswerAt ? Math.max(0, until - st.lastAnswerAt - pausedMs) : 0;
        return {
            decisions: st.requests, responded,
            // Split late from early, so a degrading endpoint reads as a CHANGE
            // rather than as a wide min-max range that could be a single blip.
            latEarly: lats.length >= 6 ? med(lats.slice(0, -3)) : 0,
            latLate: lats.length >= 6 ? med(lats.slice(-3)) : 0,
            silentMs,
            avgLatency: avg,
            minLatency: lat.length ? Math.min(...lat) : 0,
            maxLatency: lat.length ? Math.max(...lat) : 0,
            timeouts: st.timeouts, networkErrors: st.networkErrors, parseFails: st.parseFails,
            networkAtMs: st.networkAtMs || [],
            // Subset of parseFails: replies cut off mid-JSON by the model's
            // output-token cap. Broken out because it has a fix the others
            // don't — raise maxTokens for that model.
            truncated: st.truncatedReplies || 0,
            noAction: st.noActionReturns || 0,
            planOnly: st.planOnlyUpdates || 0,
            // Turns a human's advice reached this seat's prompt, and times the
            // harness changed its request mid-match. Beside the result, not in
            // it: a coached or adapted run is a different run, and says so.
            advisedTurns: st.advisedTurns || 0,
            adaptations: st.adaptations || 0,
            // EXPERIMENTAL, rolling inference. Orders dropped because the thing
            // had appeared after the board that lane was given. NOT an error and
            // not in the error total: nothing was refused and nothing was spent.
            // It belongs beside `lanes` in the header as the other half of one
            // trade — the decision rate a seat gained, and what that cost it.
            laneDropped: st.laneDropped || 0,
            laneDuplicates: st.laneDuplicates || 0,
            laneDuplicatesBy: st.laneDuplicatesBy || {},
            // Rounds a single-lane seat would have forfeited. Not an error and not
            // a credit either -- the seat played the round on its own answer. It
            // sits with the other two because all three are the SAME trade priced
            // three ways: what staggering bought, and what it threw away to buy it.
            laneCount: st.laneCount || 1,
            laneRescued: st.laneRescued || 0,
            contextOverflows: ctxOv, roundsMissed: missed,
            rateLimited: st.rateLimited || 0, rateLimitLost: rlLost,
            invalidActions: st.invalidActions, rejected: st.actionsRejected,
            contended: st.actionsContended || 0,
            // How much each turn carried. Reported BESIDE the success rate and
            // never inside it: scoring per command already means a seat sending
            // three and getting two right reads 67% while a seat sending one
            // safe command reads 100%. Without this figure the second looks
            // simply better, when what it did was less.
            commandsPerTurn: (st.turnsExecuted || 0)
                ? st.actionsAttempted / st.turnsExecuted : 0,
            maxCommands: OpenAIAIManager.MAX_COMMANDS_PER_TURN,
            finalWord: controller._finalWord || null,
            promptTokens: st.promptTokens || 0, completionTokens: st.completionTokens || 0,
            attempted: st.actionsAttempted, succeeded: st.actionsSucceeded,
            // Contended attempts leave the DENOMINATOR, not just the numerator.
            // A model whose only failures were a busy barracks made no mistake,
            // so it should read 1.0 — docking it would score tempo as error, and
            // the models that contend with themselves most are the busy ones.
            successRate: (() => {
                const judged = st.actionsAttempted - (st.actionsContended || 0);
                return judged > 0 ? st.actionsSucceeded / judged : 0;
            })(),
            // Format fidelity: prose-only replies (no JSON action) are format
            // failures too — they just get their own counter.
            formatOk: responded > 0 ? (responded - st.parseFails - (st.noActionReturns || 0)) / responded : 0,
            reliability: reliabilityBase ? 1 - (st.timeouts + st.networkErrors) / reliabilityBase : 0,
            reasonRate: st.actionsAttempted ? st.reasonsGiven / st.actionsAttempted : 0,
            actionCounts: st.actionCounts,
            workersTrained: st.workersTrained || 0
        };
    }

    // Transparent 0-100 strategical-soundness composite (see legend on screen).
    computeSoundness(rep) {
        const m = rep.metrics;
        if (!m) return 0;
        const distinct = Object.keys(m.actionCounts).length;
        const diversity = Math.min(distinct / 6, 1);
        const progression = Math.min(1,
            (rep.ageIdx / 3) * 0.5 +
            Math.min(Math.max(rep.buildings - 1, 0), 5) / 5 * 0.3 +
            Math.min(rep.military, 10) / 10 * 0.2);
        const score = 100 * (
            0.34 * m.successRate +
            0.20 * progression +
            0.18 * m.formatOk +
            0.15 * m.reliability +
            0.13 * diversity);
        return Math.round(Math.max(0, Math.min(100, score)));
    }

    computeBehaviorTags(rep) {
        const m = rep.metrics;
        const tags = [];
        const avgS = m.avgLatency / 1000;
        if (avgS > 0 && avgS < 8) tags.push({ t: t('tag.fast'), cls: 'good' });
        else if (avgS >= 30) tags.push({ t: t('tag.slow'), cls: 'warn' });
        if (m.timeouts >= 2) tags.push({ t: t('tag.timeouts'), cls: 'bad' });
        if (m.responded > 0 && m.formatOk >= 0.95) tags.push({ t: t('tag.formatLoyal'), cls: 'good' });
        else if (m.responded > 0 && m.formatOk < 0.7) tags.push({ t: t('tag.formatIssues'), cls: 'bad' });
        if (m.invalidActions >= 2) tags.push({ t: t('tag.inventsActions'), cls: 'bad' });
        if (m.attempted >= 3 && m.successRate >= 0.8) tags.push({ t: t('tag.efficient'), cls: 'good' });
        else if (m.attempted >= 3 && m.successRate < 0.5) tags.push({ t: t('tag.manyFails'), cls: 'warn' });
        // Loud, because it changes what every other number on the card MEANS. A seat
        // that answered a third of its rounds did not play a third as well -- it played
        // a different match from the one the ranking describes.
        const missedShare = m.decisions ? (m.roundsMissed || 0) / m.decisions : 0;
        if ((m.roundsMissed || 0) >= 3 && missedShare >= 0.1) {
            tags.push({ t: t('tag.roundsMissed', { n: m.roundsMissed,
                                                   pct: Math.round(missedShare * 100) }), cls: 'bad' });
        }
        if (m.silentMs >= 120000) {
            tags.push({ t: t('tag.wentSilent', { m: Math.round(m.silentMs / 60000) }), cls: 'bad' });
        }
        const distinct = Object.keys(m.actionCounts).length;
        if (distinct >= 5) tags.push({ t: t('tag.versatile'), cls: 'good' });
        else if (m.attempted >= 4 && distinct <= 2) tags.push({ t: t('tag.monotonous'), cls: 'warn' });
        const ac = m.actionCounts;
        // Villagers are train_unit calls now, so they have to be subtracted out of the
        // military side and added to the economic one. Left alone, every worker a model
        // trained would have scored as aggression and flipped this tag for exactly the
        // players it describes worst.
        const workers = m.workersTrained || 0;
        const mil = Math.max(0, (ac.train_unit || 0) - workers) + (ac.attack_target || 0) + (ac.move_units || 0);
        const eco = workers + (ac.assign_workers || 0) + (ac.build_structure || 0);
        if (mil > eco && mil > 0) tags.push({ t: t('tag.aggressive'), cls: 'neutral' });
        else if (eco > mil && eco > 0) tags.push({ t: t('tag.ecoFocus'), cls: 'neutral' });
        if (!tags.length) tags.push({ t: '—', cls: 'neutral' });
        return tags;
    }

    // The conditions this match ran under: the transcript header and the seat
    // contracts, read through WarConditions -- the one place the comparability rule
    // lives. null when nothing was recorded (no model seats, or file:// hosting).
    matchConditions() {
        const mgr = this.game && this.game.openAIAIManager;
        const header = mgr && mgr.transcripts && mgr.transcripts.matchMeta;
        if (!header || typeof WarConditions === 'undefined') return null;
        const contract = mgr.contract || null;
        return { header, contract, seat: id => WarConditions.seat(header, contract, id) };
    }

    showArenaSummary(winnerAi, reason, opts = {}) {
        const game = this.game;
        // snapshot: a LIVE look at the standings mid-match (Results button). The
        // same rendering, but no winner is declared, terminal navigation is
        // hidden and a Back button returns to the still-running game.
        const snapshot = !!opts.snapshot;
        const players = game.aiManager ? game.aiManager.aiPlayers : [];

        const durationMs = this.arenaStartTime ? (Date.now() - this.arenaStartTime) : 0;
        const dmin = Math.floor(durationMs / 60000);
        const dsec = Math.floor((durationMs % 60000) / 1000);
        const durStr = `${String(dmin).padStart(2, '0')}:${String(dsec).padStart(2, '0')}`;

        const civNames = this.civNames();
        const ageNames = { stone: t('ageName.stone'), neolithic: t('ageName.neolithic'), bronze: t('ageName.bronze'), iron: t('ageName.iron') };

        const reports = players.map(ai => {
            const civ = getCivilization(ai.civilization);
            const colorHex = this.identityHex(ai.id, ai.civilization, ai.seat);
            const controller = (game.openAIAIManager && game.openAIAIManager.aiControllers)
                ? game.openAIAIManager.aiControllers.find(c => c.id === ai.id) : null;
            const alive = !game.isPlayerEliminated(ai);
            const rep = {
                ai, isWinner: ai === winnerAi, alive,
                ageIdx: { stone: 0, neolithic: 1, bronze: 2, iron: 3 }[ai.age] || 0,
                civName: civNames[ai.civilization] || ai.civilization,
                ageName: ageNames[ai.age] || ai.age,
                color: this.legibleColor(colorHex),
                isLLM: !!controller,
                model: controller ? controller.model.name : t('spec.rulebased'),
                // Config snapshot for the results export (self-describing runs).
                // Deliberately NO endpoint/keys — results files get shared.
                modelConfig: controller ? {
                    provider: controller.model.provider || 'auto',
                    modelId: OpenAIAIManager.publicModelId(controller.model.model) || '',
                    contextBudget: controller.model.contextSize || 65536,
                    minimizeTokens: !!controller.model.minimizeTokens,
                    language: controller.model.language || 'en'
                } : null,
                workers: ai.units.filter(u => u.type === 'worker').length,
                military: ai.units.filter(u => u.type !== 'worker').length,
                buildings: ai.buildings.length,
                food: Math.floor(ai.resources.food), wood: Math.floor(ai.resources.wood),
                stone: Math.floor(ai.resources.stone), gold: Math.floor(ai.resources.gold),
                power: this.spectatorPowerScore(ai)
            };
            if (controller && controller.stats) {
                rep.metrics = this.seatMetrics(controller);
                rep.soundness = this.computeSoundness(rep);
                rep.tags = this.computeBehaviorTags(rep);
            }
            return rep;
        });

        reports.sort((a, b) => (b.isWinner - a.isWinner) || this.rankOrder(a, b) || (b.power - a.power));

        // Winner banner — or, in snapshot mode, the CURRENT leader (no crown).
        const wEl = document.getElementById('summaryWinner');
        if (snapshot) {
            const lead = reports[0];
            wEl.innerHTML = lead ? `
                <div class="winner-card snapshot" style="--civ:${lead.color}">
                    <div class="winner-crown">📊</div>
                    <div class="winner-text">
                        <div class="winner-model">${this.escapeHtml(lead.model)}</div>
                        <div class="winner-civ">${this.teamDotHtml(lead.ai.seat, 10)}${lead.civName} · ${t('sum.snapLeader')}</div>
                    </div>
                    <div class="winner-score">${lead.power}<span>${t('sum.points')}</span></div>
                </div>` : '';
        } else if (winnerAi) {
            const wr = reports.find(r => r.ai === winnerAi);
            wEl.innerHTML = `
                <div class="winner-card" style="--civ:${wr.color}">
                    <div class="winner-crown">\u{1F451}</div>
                    <div class="winner-text">
                        <div class="winner-model">${this.escapeHtml(wr.model)}</div>
                        <div class="winner-civ">${this.teamDotHtml(wr.ai.seat, 10)}${wr.civName} · ${wr.isLLM ? 'LLM' : t('spec.rulebased')}</div>
                    </div>
                    <div class="winner-score">${wr.power}<span>${t('sum.points')}</span></div>
                </div>`;
        } else {
            wEl.innerHTML = `<div class="winner-card draw"><div class="winner-text"><div class="winner-model">${t('sum.noWinner')}</div><div class="winner-civ">${t('sum.reason.mutual_destruction')}</div></div></div>`;
        }

        document.getElementById('summarySub').innerHTML =
            `${this.summaryReasonText(reason)} &nbsp;·&nbsp; ${t('sum.duration')} ${durStr} &nbsp;·&nbsp; ${t('sum.models', { n: players.length })}`;

        let html = '';
        reports.forEach((r, idx) => {
            const rank = idx + 1;
            const m = r.metrics;
            if (!r.isLLM || !m) {
                html += `
                    <div class="sum-card${r.isWinner ? ' winner' : ''}${r.alive ? '' : ' dead'}" style="--civ:${r.color}">
                        <div class="sum-card-head">
                            <span class="sum-rank">${rank}</span>
                            <div class="sum-id"><div class="sum-model">${this.escapeHtml(r.model)}</div><div class="sum-civ">${this.teamDotHtml(r.ai.seat, 9)}${r.civName}</div></div>
                            <span class="sum-power">${r.power}</span>
                        </div>
                        <div class="sum-note">${t('sum.ruleNote')}</div>
                        <div class="sum-final">${r.ageName} · \u{1F477} ${r.workers} · ⚔️ ${r.military} · \u{1F3DB}️ ${r.buildings}${r.alive ? '' : ` · <b style="color:#ff6b81">${t('spec.defeated')}</b>`}</div>
                    </div>`;
                return;
            }
            const avgS = m.avgLatency / 1000;
            const errTotal = m.timeouts + m.networkErrors + m.parseFails + (m.noAction || 0) + m.invalidActions + m.rejected + (m.contextOverflows || 0);
            const assist = ((m.advisedTurns || 0) ? `<span class="sum-tag warn" title="${t('sum.coachedTip')}">${t('sum.coached', { n: m.advisedTurns })}</span>` : '')
                + ((m.adaptations || 0) ? `<span class="sum-tag neutral" title="${t('sum.adaptedTip')}">${t('sum.adapted', { n: m.adaptations })}</span>` : '');
            const tagsHtml = assist + r.tags.map(t => `<span class="sum-tag ${t.cls}">${t.t}</span>`).join('');
            const cond = this.matchConditions();
            const condId = cond ? WarConditions.id(cond.seat(r.ai.id)) : null;
            const condHtml = cond ? `<div class="sum-cond" title="${this.escapeHtml(t('sum.condTip'))}">${t('sum.condId', { id: condId || t('sum.condNone') })} · ${t('sum.exploratory')}</div>` : '';
            const topActions = Object.entries(m.actionCounts).sort((a, b) => b[1] - a[1]).slice(0, 6)
                .map(([k, v]) => `<span class="sum-chip">${this.escapeHtml(String(k).replace(/_/g, ' '))}·${this.escapeHtml(v)}</span>`).join('');
            html += `
                <div class="sum-card${r.isWinner ? ' winner' : ''}${r.alive ? '' : ' dead'}" style="--civ:${r.color}">
                    <div class="sum-card-head">
                        <span class="sum-rank">${rank}</span>
                        <div class="sum-id"><div class="sum-model">${this.escapeHtml(r.model)}</div><div class="sum-civ">${this.teamDotHtml(r.ai.seat, 9)}${r.civName}${r.alive ? '' : ` · <b style="color:#ff6b81">${t('spec.defeated')}</b>`}</div></div>
                        <span class="sum-power" title="${t('sum.endScore')}">${r.power}</span>
                    </div>
                    <div class="sum-tags">${tagsHtml}</div>
                    ${condHtml}
                    <div class="sum-metrics">
                        <div class="sum-metric"><span>⏱ ${t('sum.mResponse')}</span><b>${avgS.toFixed(1)}s</b><i>${(m.minLatency / 1000).toFixed(1)}–${(m.maxLatency / 1000).toFixed(1)}s</i></div>
                        ${(m.latLate && m.latEarly && m.latLate >= m.latEarly * 3)
                            ? `<div class="sum-metric bad"><span>\u{1F4C9} ${t('sum.slowdown')}</span><b>${(m.latEarly / 1000).toFixed(1)}s \u2192 ${(m.latLate / 1000).toFixed(1)}s</b><i>${t('sum.slowdownHint')}</i></div>`
                            : ''}
                        <div class="sum-metric"><span>\u{1F9E0} ${t('sum.mDecisions')}</span><b>${m.decisions}</b><i>${t('sum.mAnswered', { n: m.responded })}${(m.roundsMissed || 0) ? ` · ${t('sum.missedRounds', { n: m.roundsMissed })}` : ''} · ${t('sum.perTurn', { n: (m.commandsPerTurn || 0).toFixed(1), max: m.maxCommands || 3 })}</i></div>
                        <div class="sum-metric"><span>✅ ${t('sum.mSuccess')}</span><b>${Math.round(m.successRate * 100)}%</b><i>${m.succeeded}/${m.attempted - (m.contended || 0)}${(m.contended || 0) ? ` · ${t('sum.contended', { n: m.contended })}` : ''}</i></div>
                        <div class="sum-metric"><span>\u{1F4CB} ${t('sum.mFormat')}</span><b>${Math.round(m.formatOk * 100)}%</b><i>${t('sum.mJsonOk')}</i></div>
                        <div class="sum-metric"><span>\u{1F4AC} ${t('sum.mReasons')}</span><b>${Math.round(m.reasonRate * 100)}%</b><i>${t('sum.mOfMoves')}</i></div>
                        <div class="sum-metric"><span>\u{1FA99} ${t('sum.mTokens')}</span><b>${this.fmtTokens(m.promptTokens + m.completionTokens)}</b><i>${(m.promptTokens + m.completionTokens) ? t('sum.mTokSplit', { p: this.fmtTokens(m.promptTokens), c: this.fmtTokens(m.completionTokens) }) : t('sum.mTokNone')}</i></div>
                        <div class="sum-metric${errTotal ? ' err' : ''}"><span>⚠️ ${t('sum.mErrors')}</span><b>${errTotal}</b><i>${t('sum.errBreak', { to: m.timeouts, net: this.netErrLabel(m), parse: m.parseFails, cut: m.truncated || 0, na: m.noAction || 0, inv: m.invalidActions, rej: m.rejected, ctx: m.contextOverflows || 0 })}</i></div>
                        ${(m.laneCount || 1) > 1
                            ? `<div class="sum-metric" title="${t('sum.laneTip')}"><span>\u{1F500} ${t('sum.mLanes')}</span><b>${m.laneRescued || 0}</b><i>${t('sum.laneBreak', { lanes: m.laneCount, dup: m.laneDuplicates || 0, drop: m.laneDropped || 0 })}</i></div>`
                            : ''}
                    </div>
                    <div class="sum-actions">${topActions || `<span class="sum-chip">${t('sum.noActions')}</span>`}</div>
                    ${m.finalWord ? `<div class="sum-word"><span class="sum-word-h">\u{1F5E3}\uFE0F ${t('sum.finalWord')}</span><p>${this.escapeHtml(m.finalWord.text || m.finalWord.error || t('sum.finalWordNone'))}</p></div>` : ''}
                    <div class="sum-final">${r.ageName} · \u{1F477} ${r.workers} · ⚔️ ${r.military} · \u{1F3DB}️ ${r.buildings} · \u{1F356}${r.food} \u{1F332}${r.wood} \u{1FAA8}${r.stone} \u{1F947}${r.gold}</div>
                </div>`;
        });
        document.getElementById('summaryGrid').innerHTML = html;

        // The match heuristic, folded away (overhaul step D8): one row per model seat and
        // the weights it is made of. It summarizes a match and is no part of the profile.
        const legacyRows = reports.filter(r => r.isLLM && r.metrics).map(r => `
                <div class="sum-sound" style="--civ:${r.color}">
                    <span class="sum-sound-name">${this.teamDotHtml(r.ai.seat, 9)}${this.escapeHtml(r.model)}</span>
                    <div class="sum-sound-bar"><div class="sum-sound-fill" style="width:${r.soundness}%"></div></div>
                    <div class="sum-sound-val">${r.soundness}<span>${t('sum.strategySuffix')}</span></div>
                </div>`).join('');
        const legacyBox = document.getElementById('summaryLegacy'), legacyEl = document.getElementById('summaryLegacyRows');
        if (legacyEl) legacyEl.innerHTML = legacyRows;
        if (legacyBox) legacyBox.hidden = !legacyRows;
        document.getElementById('summaryLegend').textContent = t('sum.legend');
        this.renderSummaryConditions();

        // Keep the computed report so the spectator can save it to a file (a
        // snapshot export is correctly labeled by its reason; a real match end
        // re-renders and overwrites this with the final report).
        this._lastSummary = {
            reports, reason, durStr, playerCount: players.length,
            mapSeed: game.mapSeed || null,
            difficulty: game.difficulty || 'easy'
        };

        // Append the outcome and the curve to the transcript, so one file carries the
        // conditions, every exchange, the result and the graph — a match can be handed
        // on and read end to end without a second download. The markdown export stays
        // exactly as it was for anyone who wants only that.
        //
        // Guarded on !snapshot: the Results button opens this mid-match with numbers
        // that are not final, and a second results line would leave a reader guessing
        // which one counts.
        //
        // The evaluation profile travels in the results line (overhaul step D8). It
        // depends on the placement and the timeline, which are these two lines, so it is
        // worked out as it will stand once they are written: a reader who scores the
        // exported file arrives at the numbers the file carries.
        const ledger = this.evalLedger(), canScore = !!ledger && typeof WarEval !== 'undefined';
        if (!snapshot) {
            const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
            if (rec && rec.hasData && rec.hasData()) {
                try {
                    const results = this.publicResults(this._lastSummary), timeline = this.publicTimeline();
                    if (canScore) {
                        const carried = WarEval.publicProfile(ledger.profileWith(results, timeline));
                        if (carried.seats.length) results.profile = carried;
                    }
                    // The scores over the match go into the file too (build 1221): the profile
                    // as it stood every half minute, so the history can be read later without
                    // the scorer. Worked out with the timeline that is written beside it.
                    let scores = null;
                    if (canScore && typeof ledger.history === 'function') {
                        try { if (ledger.preview) ledger.preview(timeline); scores = ledger.history(); if (!scores.samples.length) scores = null; }
                        catch (e) { console.warn('[transcript] score history failed', e); }
                    }
                    rec.finish([results, timeline, scores]);
                    // And the match joins the season table (overhaul step D9): who sat where
                    // under which conditions, the placement and the scores. Kept in this
                    // browser, forgettable on the Season page; no prompt and no reply is in it.
                    this._seasonKept = false;
                    if (results.profile && typeof SeasonPage !== 'undefined' && typeof WarSeason !== 'undefined' && typeof WarConditions !== 'undefined') {
                        const entry = WarSeason.entryFrom({ header: rec.matchMeta, contract: this.game.openAIAIManager.contract || null, results, profile: results.profile, activity: ledger.profile().seats, source: 'played' },
                            { conditions: WarConditions });
                        this._seasonKept = SeasonPage.keep(entry);
                    }
                }
                catch (e) { console.warn('[transcript] summary tail failed', e); }
            }
        }
        // For the saved results and the report card: the profile as the ledger now has it
        // (final after a real end, the running one in a snapshot).
        if (canScore) {
            const now = WarEval.publicProfile(ledger.profile());
            this._lastSummary.profile = now.seats.length ? now : null;
        }

        // Snapshot: Back returns to the running game; hide the terminal
        // navigation so a live match can't be abandoned by accident. A real end
        // (also when it fires WHILE a snapshot is open) restores the buttons.
        // A snapshot carries NO buttons at all: the Results toggle that opened it
        // closes it, and saving mid-match saves a partial run nobody wants — that
        // belongs at the end, where the numbers are final.
        const newBtn = document.getElementById('summaryNewArenaBtn');
        const menuBtn = document.getElementById('summaryMenuBtn');
        const saveBtn = document.getElementById('summarySaveBtn');
        const rematchBtn = document.getElementById('summaryRematchBtn');
        if (rematchBtn) rematchBtn.style.display = (snapshot || !this.game.arenaSpec) ? 'none' : '';
        // The swapped rematch needs two model seats to trade; the Season button, a match that was kept for it.
        const swapBtn = document.getElementById('summaryRematchSwapBtn'), seasonBtn = document.getElementById('summarySeasonBtn');
        const models = ((this.game.arenaSpec && this.game.arenaSpec.setup) || []).filter(s => s.type === 'llm').length;
        if (swapBtn) swapBtn.style.display = (snapshot || models < 2) ? 'none' : '';
        if (seasonBtn) seasonBtn.style.display = (snapshot || !this._seasonKept) ? 'none' : '';
        if (newBtn) newBtn.style.display = snapshot ? 'none' : '';
        if (menuBtn) menuBtn.style.display = snapshot ? 'none' : '';
        if (saveBtn) saveBtn.style.display = snapshot ? 'none' : '';
        const sumBar = document.getElementById('summaryButtons');
        if (sumBar) sumBar.style.display = snapshot ? 'none' : '';

        // Snapshot: OVERLAY the running game — gameScreen stays active underneath
        // and the .snapshot variant has a translucent backdrop, so the live match
        // shimmering through makes it unmistakable that this is an in-game stat
        // view. A real end keeps the normal exclusive screen switch.
        const sumEl = document.getElementById('arenaSummaryScreen');
        if (snapshot) {
            sumEl.classList.add('snapshot', 'active');
        } else {
            sumEl.classList.remove('snapshot');
            this.showScreen('arenaSummaryScreen');
        }
        this.updateSnapshotBtn();
        // Get the tail of the match onto disk before the download button can be
        // pressed, or the last few turns of each player would be missing from it.
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        if (rec && !snapshot) { try { rec.flushAll(); } catch (e) {} }
        this.updateTranscriptOffer(snapshot);
        if (!snapshot && rec && rec.hasData && rec.hasData() && this.autoSaveTranscriptsEnabled() && this._lastAutoSavedMatchId !== rec.matchId) {
            this._lastAutoSavedMatchId = rec.matchId;
            this.downloadTranscripts({ auto: true });
        }
        if (!snapshot && this.game && this.game.arenaSeries) {
            this.recordSeriesMatch(this._lastSummary, rec);
            this.renderSeriesSummary();
        } else {
            const sEl = document.getElementById('summarySeries');
            if (sEl) { sEl.style.display = 'none'; sEl.innerHTML = ''; }
            this.clearSeriesTimer();
        }
        if (this.updateSeatEvaluationSummary) this.updateSeatEvaluationSummary(snapshot, rec);
        if (this.updateSummaryProfile) this.updateSummaryProfile();
        if (this.updateSummaryReel) this.updateSummaryReel();
        this.renderSummaryChart();
    }

    // ---- Multi-Match Arena Series summary & flow ----------------------------------
    clearSeriesTimer() {
        if (this._seriesTimer) { clearInterval(this._seriesTimer); this._seriesTimer = null; }
        this._seriesCountdown = null;
    }

    recordSeriesMatch(summary, rec) {
        const series = this.game && this.game.arenaSeries;
        if (!series || !summary) return;
        const mapSeed = rec?.matchMeta?.mapSeed ?? this.game.arenaSpec?.seed
            ?? series.schedule?.[series.round - 1]?.mapSeed ?? series.seed ?? null;
        const setup = (this.game.arenaSpec && this.game.arenaSpec.setup) || [];
        const results = this.publicResults(summary);
        const profile = summary.profile || null;
        let entry = null;
        if (profile && typeof WarSeason !== 'undefined') {
            entry = WarSeason.entryFrom({
                header: (rec && rec.matchMeta) || { matchId: 'series-r' + series.round, mapSeed, players: [] },
                contract: (this.game.openAIAIManager && this.game.openAIAIManager.contract) || null,
                results, profile, activity: rec?.ledger?.profile?.()?.seats, source: 'series'
            }, { conditions: typeof WarConditions !== 'undefined' ? WarConditions : null });
        }
        const bySeat = new Map();
        for (const s of (entry && entry.seats) || []) {
            if (s && s.seat != null) bySeat.set(s.seat, s);
        }
        const profBySeat = new Map();
        const ledger = this.evalLedger ? this.evalLedger() : null;
        for (const ps of (profile && profile.seats) || []) {
            if (ps && ps.seat != null) profBySeat.set(ps.seat, ps);
        }
        const effOf = ps => {
            if (!ps) return null;
            const e = ps.efficiency || {}, tok = e.tokens || null, g = ps.grounding || {}, m = ps.macro || {};
            const tr = ledger && typeof ledger.trace === 'function' ? ledger.trace(ps.id) : null;
            const errMap = {};
            for (const x of (g.errors || [])) {
                if (x && x.code) errMap[x.code] = (errMap[x.code] || 0) + 1;
            }
            const topErrors = Object.entries(errMap).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([code, n]) => ({ code, n }));
            return {
                decisions: ps.decisions || 0,
                promptTokens: tok ? (tok.promptTotal || 0) : null,
                completionTokens: tok ? (tok.completionTotal || 0) : null,
                thinkingMsTotal: e.thinkingMsTotal || 0,
                latMedian: e.latencyMs ? e.latencyMs.median : null,
                latP90: e.latencyMs ? e.latencyMs.p90 : null,
                tokPerDec: tok ? (e.tokensPerDecision != null ? e.tokensPerDecision : (ps.decisions ? (tok.promptTotal + tok.completionTotal) / ps.decisions : null)) : null,
                outPerOk: tok ? (e.outputPerValidOrder != null ? e.outputPerValidOrder : tok.completionPerOk) : null,
                okPerMin: e.effectiveOrdersPerMin != null ? e.effectiveOrdersPerMin : null,
                okPerDecision: m.okPerDecision != null ? m.okPerDecision : null,
                parallelRate: m.parallelRate != null ? m.parallelRate : null,
                ...UIManager.requestsLost(e),
                loops: tr && tr.judged ? (tr.counts.loop || 0) : null,
                topErrors
            };
        };
        const seats = (summary.reports || []).map((rep, idx) => {
            const seatIdx = rep.ai && rep.ai.seat != null ? rep.ai.seat : idx;
            const slot = setup[seatIdx] || {};
            const sKey = UIManager.seriesKeyOf(slot, seatIdx);
            const ev = bySeat.get(seatIdx);
            const eff = effOf(profBySeat.get(seatIdx));
            if (ev) {
                return Object.assign({}, ev, {
                    seriesKey: sKey, seat: seatIdx, civ: rep.ai ? rep.ai.civilization : slot.civ,
                    warmup: !!profBySeat.get(seatIdx)?.warmup,
                    rank: idx + 1, of: (summary.reports || []).length,
                    eff
                });
            }
            return {
                seriesKey: sKey, name: rep.model || '?', model: rep.isLLM ? (rep.modelConfig && rep.modelConfig.modelId) || rep.model : 'rule-based',
                via: rep.isLLM ? 'raw' : 'rule', seat: seatIdx, civ: rep.ai ? rep.ai.civilization : slot.civ,
                rank: idx + 1, of: (summary.reports || []).length, winner: !!rep.isWinner,
                scores: { grounding: null, macro: null, spatial: null, tactical: null, strategy: null, index: null },
                eff
            };
        });
        // Players may have identical display names. Use their original slot
        // numbers so the labels follow them as they change seats.
        const names = seats.map(s => s.name);
        seats.forEach((s, i) => {
            if (names.indexOf(s.name) === names.lastIndexOf(s.name)) return;
            const start = series.baseSetup?.findIndex((slot, j) => UIManager.seriesKeyOf(slot, j) === s.seriesKey);
            if (start >= 0) s.name = names[i] + ' · #' + (start + 1);
        });
        series.matches = (series.matches || []).filter(m => m.round !== series.round);
        series.matches.push({
            round: series.round,
            matchId: (rec && rec.matchMeta && rec.matchMeta.matchId) || ('series-' + series.round),
            mapSeed,
            difficulty: rec?.matchMeta?.difficulty ?? this.game.arenaSpec?.difficulty ?? this.game.difficulty ?? null,
            scale: entry?.scale ?? null,
            // Use the same comparison eligibility as Season. Unknown and
            // assisted runs can still be inspected in the per-round view.
            setupId: entry?.setupId ?? null,
            comparable: !!entry?.setupId && !entry.assisted && !entry.incomplete &&
                entry.seats.length === setup.length && entry.seats.every(s => s.cond),
            duration: summary.durStr || null,
            outcome: summary.reason || null,
            seats
        });
    }

    seriesMcpStatus(series) {
        if (!series || !Array.isArray(series.baseSetup) || typeof WarMcpLink !== 'function') return [];
        const out = [];
        for (const slot of series.baseSetup) {
            const c = slot && slot.type === 'llm' ? slot.connection : null;
            if (!c || c.provider !== 'mcp' || !c.mcpToken) continue;
            const link = WarMcpLink.shared(String(c.endpoint || 'http://127.0.0.1:8765'));
            const st = link.status(c.mcpToken);
            const q = typeof link.quietMs === 'function' ? link.quietMs(c.mcpToken) : null;
            // Listening if joined and polled within the last 40s (wait_for_turn polls every ~25s)
            const listening = !!(st.hub && st.joined && (q == null || q < 40000));
            const nextRound = Math.min(series.total, series.round + 1);
            const resumePrompt = `Continue playing our WAR series (Match ${nextRound}/${series.total}) with the MCP server war, seat code ${c.mcpToken}: call wait_for_turn now (or join with ${c.mcpToken} first if asked), and keep doing what its tools ask until one of them answers taskComplete: true.`;
            out.push({ name: c.name || c.mcpToken, token: c.mcpToken, listening, joined: !!st.joined, hub: !!st.hub, quietMs: q, resumePrompt });
        }
        return out;
    }

    renderSeriesSummary() {
        const el = document.getElementById('summarySeries');
        const series = this.game && this.game.arenaSeries;
        if (!el || !series || typeof WarSeason === 'undefined') return;
        this.clearSeriesTimer();
        const agg = WarSeason.poolSeries(series.matches || []);
        const done = series.matches.length;
        const levels = [...new Set((series.schedule || []).map(r => r.difficulty).filter(Boolean))];
        const metaText = levels.length >= 3
            ? t('series.fullMeta', { seed: series.seed })
            : levels.length === 2
                ? t('series.stratMeta', { seed: series.seed, levels: levels.map(l => t('ar.diffShort.' + l)).join(' / ') })
                : t(series.schedule?.some(r => r.map > 1) ? 'series.multiMeta' : 'series.meta', { seed: series.seed });
        const more = !series.stopped && series.round < series.total;
        const civNames = this.civNames();
        const esc = s => this.escapeHtml(String(s == null ? '' : s));
        const fmt = v => v == null ? '–' : Math.round(v);

        const rows = agg.models.map(m => {
            const sp = m.spread && m.spread.index;
            const rng = sp && sp.n >= 2 ? `<small>${Math.round(sp.min)}–${Math.round(sp.max)}</small>` : '';
            const p = m.pooled || {};
            const pillars = [p.grounding, p.macro, p.spatial, p.tactical, p.strategy].map(fmt).join(' · ');
            const pillarsTip = [
                `${t('eval.grounding')}: ${fmt(p.grounding)}`,
                `${t('eval.macro')}: ${fmt(p.macro)}`,
                `${t('eval.spatial')}: ${fmt(p.spatial)}`,
                `${t('eval.tactical')}: ${fmt(p.tactical)}`,
                `${t('eval.strategy')}: ${fmt(p.strategy)}`
            ].join(' · ');
            const places = (m.places || []).map(x => x.rank).join(' · ') || '–';
            const civs = (m.civs || []).map(c => (civNames[c] || c).slice(0, 3)).join(' · ') || '–';
            const civsFull = (m.civs || []).map((c, i) => (civNames[c] || c) + (m.seats && m.seats[i] != null ? ` (#${m.seats[i] + 1})` : '')).join(' · ') || t('series.colCivsTip');
            return `<tr>
                <th scope="row" title="${esc(m.model && m.model !== m.name ? m.name + ' · ' + m.model : t('series.colModelTip'))}">${esc(m.name)}</th>
                <td class="sr-war" title="${esc(t('series.colPooledTip'))}">${fmt(p.index)}${rng}</td>
                <td class="sr-pillars" title="${esc(pillarsTip)}">${pillars}</td>
                <td class="sr-pl" title="${esc(t('series.colRatingTip'))}">${m.plRating}</td>
                <td title="${esc(t('series.colPlacesTip'))}">${places}</td>
                <td title="${esc(t('series.colFirstsTip'))}">${m.firsts}/${m.matches}</td>
                <td title="${esc(civsFull)}">${esc(civs)}</td>
            </tr>`;
        }).join('');

        const mcpList = more ? this.seriesMcpStatus(series) : [];
        const quietMcp = mcpList.filter(x => !x.listening);
        const mcpBar = mcpList.length ? `<div class="series-mcp-bar" id="seriesMcpBar">${mcpList.map(x => {
            const copy = !x.listening && typeof this.mcpCopyBtn === 'function'
                ? ' ' + this.mcpCopyBtn(x.resumePrompt, { label: t('series.copyResume'), stop: true }) : '';
            return `<span class="series-mcp-pill ${x.listening ? 'ok' : 'warn'}"><span class="seat-dot"></span>${esc(x.name)} · ${esc(t(x.listening ? 'series.mcpReady' : 'series.mcpQuiet'))}${copy}</span>`;
        }).join('')}</div>` : '';

        const titleKey = more ? 'series.title' : 'series.complete';
        const boardBtn = `<button type="button" class="menu-btn back-btn" id="seriesBoardBtn" onclick="game.ui.openLiveSeriesBoard()">${esc(t('series.openBoard'))}</button>`;
        const actions = more
            ? `<span class="series-countdown" id="seriesCountdown"></span>
               <button type="button" class="menu-btn" onclick="game.ui.startNextSeriesMatch()">${esc(t('series.nextNow', { next: series.round + 1, n: series.total }))}</button>
               <button type="button" class="menu-btn back-btn" id="seriesPauseBtn" onclick="game.ui.toggleSeriesAutoPause()">${esc(t(series.autoAdvance ? 'series.pause' : 'series.resume'))}</button>
               ${boardBtn}
               <button type="button" class="menu-btn back-btn" onclick="game.ui.endSeriesEarly()">${esc(t('series.endEarly'))}</button>`
            : `${boardBtn}
               <button type="button" class="menu-btn" onclick="game.ui.downloadSeriesReport()">${esc(t('series.saveJson'))}</button>`;

        el.innerHTML = `
            <div class="series-head">
                <h3>${esc(t(titleKey, { r: done, n: series.total }))}</h3>
            </div>
            <p class="series-meta">${esc(metaText)}</p>
            <details class="series-results"${el.querySelector?.('.series-results')?.open ? ' open' : ''}>
                <summary>${esc(t('series.boardSummarySec'))}</summary>
            <div class="series-table-wrap">
                <table class="series-table">
                    <thead><tr>
                        <th title="${esc(t('series.colModelTip'))}">${esc(t('series.colModel'))}</th>
                        <th title="${esc(t('series.colPooledTip'))}">${esc(t('series.colPooled'))}</th>
                        <th title="${esc(t('series.colPillarsTip'))}">${esc(t('series.colPillars'))}</th>
                        <th title="${esc(t('series.colRatingTip'))}">${esc(t('series.colRating'))}</th>
                        <th title="${esc(t('series.colPlacesTip'))}">${esc(t('series.colPlaces'))}</th>
                        <th title="${esc(t('series.colFirstsTip'))}">${esc(t('series.colFirsts'))}</th>
                        <th title="${esc(t('series.colCivsTip'))}">${esc(t('series.colCivs'))}</th>
                    </tr></thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
            </details>
            ${mcpBar}
            <div class="series-actions">${actions}</div>`;
        el.style.display = '';

        if (more && series.autoAdvance) {
            this._seriesCountdown = 12;
            const initialQuietKey = quietMcp.map(x => x.token).join(',');
            const tick = () => {
                const cd = document.getElementById('seriesCountdown');
                const nowMcp = this.seriesMcpStatus(series);
                const nowQuiet = nowMcp.filter(x => !x.listening);
                const nowKey = nowQuiet.map(x => x.token).join(',');
                if (nowKey !== initialQuietKey) { this.renderSeriesSummary(); return true; }
                if (nowQuiet.length > 0) {
                    if (cd) cd.textContent = t('series.waitingMcp', { seats: nowQuiet.map(x => x.name).join(', ') });
                    return false;
                }
                if (cd) cd.textContent = t('series.autoNext', { next: series.round + 1, n: series.total, s: this._seriesCountdown });
                return false;
            };
            tick();
            this._seriesTimer = setInterval(() => {
                const nowQuiet = this.seriesMcpStatus(series).filter(x => !x.listening);
                if (nowQuiet.length > 0) { tick(); return; }
                this._seriesCountdown--;
                if (this._seriesCountdown <= 0) {
                    this.clearSeriesTimer();
                    this.startNextSeriesMatch();
                } else tick();
            }, 1000);
        }
    }

    toggleSeriesAutoPause() {
        const series = this.game && this.game.arenaSeries;
        if (!series) return;
        series.autoAdvance = !series.autoAdvance;
        this.renderSeriesSummary();
    }

    endSeriesEarly() {
        const series = this.game && this.game.arenaSeries;
        if (!series) return;
        this.clearSeriesTimer();
        series.stopped = true;
        if (this.game.finishSeriesMcpSeats) this.game.finishSeriesMcpSeats();
        this.renderSeriesSummary();
    }

    async startNextSeriesMatch() {
        const series = this.game && this.game.arenaSeries;
        const spec = this.game && this.game.arenaSpec;
        if (!series || !spec || series.stopped || series.round >= series.total) return;
        this.clearSeriesTimer();
        const nextRound = series.round + 1;
        const planned = series.schedule?.[nextRound - 1];
        // When stepping into a new stratified block that still has 'random' civ slots,
        // draw fresh civilizations not used in earlier blocks and lock them across all
        // swap rounds of this block so both seats play the same drawn civ pair.
        if (planned && planned.map > 1 && Array.isArray(planned.civs) && planned.civs.includes('random')) {
            const all = UIManager.civIds();
            const used = new Set((series.baseSetup || []).map(s => s && s.civ).filter(c => c && c !== 'random'));
            for (const r of (series.schedule || [])) {
                if (r.map < planned.map && Array.isArray(r.civs)) {
                    for (const c of r.civs) if (c && c !== 'random') used.add(c);
                }
            }
            for (const c of planned.civs) if (c && c !== 'random') used.add(c);
            const inBlock = new Set(planned.civs.filter(c => c && c !== 'random'));
            const resolved = planned.civs.map(c => {
                if (c !== 'random') return c;
                let pool = all.filter(x => !used.has(x));
                if (!pool.length) pool = all.filter(x => !inBlock.has(x));
                if (!pool.length) pool = all;
                const pick = pool[Math.floor(Math.random() * pool.length)];
                used.add(pick);
                inBlock.add(pick);
                return pick;
            });
            for (const r of (series.schedule || [])) {
                if (r.map === planned.map) r.civs = resolved.slice();
            }
        }
        const nextSetup = UIManager.rotateSeriesSetup(series.baseSetup, planned?.rotation ?? nextRound - 1, planned?.civs);
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        try { if (rec) await rec.purge(); } catch (e) { /* starting anyway */ }
        const nextSeries = Object.assign({}, series, { round: nextRound });
        return this.game.startArenaFromSetup(Object.assign({}, spec, {
            setup: nextSetup,
            seed: planned?.mapSeed ?? series.seed,
            difficulty: planned?.difficulty ?? spec.difficulty,
            simSpeed: this.game.simSpeed,
            series: nextSeries
        }));
    }

    buildSeriesReportPayload() {
        const series = this.game && this.game.arenaSeries;
        if (!series || typeof WarSeason === 'undefined') return null;
        return {
            kind: 'war-series-report/1',
            scale: typeof WarEval !== 'undefined' ? WarEval.SCALE : null,
            seed: series.seed,
            schedule: series.schedule?.map(({ round, map, mapSeed, difficulty, rotation, civs }) => civs
                ? { round, map, mapSeed, difficulty, rotation, civs: civs.slice() }
                : { round, map, mapSeed, difficulty, rotation }),
            totalMatches: series.total,
            completedMatches: (series.matches || []).length,
            pooled: WarSeason.poolSeries(series.matches || []),
            matches: series.matches || []
        };
    }

    openLiveSeriesBoard() {
        const payload = this.buildSeriesReportPayload();
        if (payload && typeof this.toggleSeriesBoard === 'function') this.toggleSeriesBoard(payload);
    }

    downloadSeriesReport() {
        const series = this.game && this.game.arenaSeries;
        const payload = this.buildSeriesReportPayload();
        if (!series || !payload) return;
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `war-series-${series.seed}-${(series.matches || []).length}of${series.total}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // ---- In-match transcript viewer ------------------------------------------
    // One panel, re-targeted rather than one per model: the spyglass on another
    // card swaps whose exchange is shown instead of stacking a second window over
    // the match. Read the recorder's ring, but mount only a small page: even
    // in-memory turns become expensive once their full replies enter the DOM.
    // Which log entries have an exchange behind them. Spectator advice and the
    // harness's own pause/resume/defeat notices are written without a model turn,
    // so there is nothing to open.
    // ---- Simulation speed -------------------------------------------------------
    // The button shows what is running and opens a small menu of all three speeds. It
    // used to cycle, which meant 1x -> 2x could only be reached THROUGH 1.5x — the
    // match actually simulated at a speed nobody asked for on the way past.
    //
    // Hover opens it; a click pins it open, which is the only route on a touch screen.
    // A speed as the viewer reads it: relative to the normal pace (Game.NORMAL_SIM_SPEED
    // is 1×), so the multipliers 1 | 2 | 4 read ½ | 1 | 2.
    // The normal pace, also on a page that does not load game.js (the Platform's viewer
    // drives this file with a stand-in game; b1031).
    static normalSimSpeed() { return (typeof Game !== 'undefined' && Game.NORMAL_SIM_SPEED) || 2; }
    // The requests of a seat that came to nothing, as the comparison boards count them
    // (b1305): those that failed and the rounds it missed. NOT the ones the game cut off
    // itself. When a match ends every seat is asked for its closing words and the turn
    // request it still had out is aborted; the same happens to a seat that is eliminated
    // while it thinks. The harness files both as `request_cancelled`, and they were added
    // in here: a seat that was thinking when the match ended showed one lost request
    // more than one that had just answered. They are kept apart, for the tip to name.
    static requestsLost(e) {
        const failed = (e && e.failedRequests) || 0, missed = (e && e.missedRounds) || 0, cancelled = (e && e.cancelledRequests) || 0;
        return { lost: failed + missed, failed, cancelled, missed };
    }
    simSpeedLabel(v) {
        const d = Number(v) / UIManager.normalSimSpeed();
        return d === 0.5 ? '½' : d.toLocaleString(typeof getUiLang === 'function' ? getUiLang() : 'en');
    }

    toggleSimSpeedMenu() {
        const wrap = document.getElementById('simSpeedWrap');
        if (!wrap) return;
        wrap.classList.toggle('is-open');
        if (!this._simSpeedOutside) {
            this._simSpeedOutside = (e) => {
                if (!wrap.contains(e.target)) wrap.classList.remove('is-open');
            };
            document.addEventListener('click', this._simSpeedOutside);
        }
    }

    // Confirmed ONCE per match on the first speed-up, not on every pick. Speeding up
    // changes what a result means, so it deserves a warning — but a dialog on every
    // press is friction, and slowing back down never needs one.
    pickSimSpeed(mult) {
        const wrap = document.getElementById('simSpeedWrap');
        if (wrap) wrap.classList.remove('is-open');
        // 0 is not a speed, it is the pause request. Kept on this control because that
        // is where a spectator looks for "how fast is this going", and stopped is a
        // point on that scale — but it never touches simSpeed, so the speed the match
        // was running at is still there when it resumes.
        if (mult === 0) { this.game.requestPause(); this.updateSimSpeedButton(); return; }
        const wasPaused = this.game.pauseState !== 'running';
        if (wasPaused) this.game.resumeSim();
        const cur = this.game.simSpeed || 1;
        // Resuming at the speed it was already set to is a real change (paused -> that
        // speed), so the early-out only applies when nothing at all would happen.
        if (mult === cur && !wasPaused) return;
        const apply = () => {
            this.game.setSimSpeed(mult);
            this.game._lastArenaSimSpeed = this.game.simSpeed;
            try { if (typeof localStorage !== 'undefined') localStorage.setItem('war.arenaSimSpeed', String(this.game.simSpeed)); } catch (e) { /* private window */ }
            this.updateSimSpeedButton();
        };
        if (mult > cur && !this._simSpeedWarned) {
            this._simSpeedWarned = true;
            this.showConfirm(t('spec.simSpeedWarn'), apply, {
                title: t('spec.simSpeedWarnTitle'),
                confirmLabel: t('spec.simSpeedGo'),
                cancelLabel: t('dlg.keepPlaying')
            });
            return;
        }
        apply();
    }

    updateSimSpeedButton() {
        const btn = document.getElementById('simSpeedBtn');
        if (!btn || !this.game) return;
        const set = this.game.simSpeed || 1;
        const eff = this.game.effectiveSimSpeed ? this.game.effectiveSimSpeed() : set;
        const locked = eff !== set;   // showing a speed that is NOT the one running
        // Whether a Wonder is holding the tempo at all — which is a different question
        // from whether the DISPLAYED number is wrong. At 2x or 4x the two coincide and
        // the struck button said so, but at 1x "chosen" and "running" agree, so every
        // signal went quiet: the control looked entirely normal while three of its five
        // options were unreachable. The state has to be readable at 1x too.
        const heldByWonder = (typeof this.game.anyWonderStanding === 'function')
            ? this.game.anyWonderStanding() : locked;
        const pstate = this.game.pauseState || 'running';
        // "Pausing" is its own face, not a spinner for politeness: between the press and
        // the stop the match really is still running, and saying "paused" then would be
        // the button lying about the world for as long as a slow endpoint takes.
        if (pstate === 'paused')       btn.textContent = `⏸ ${t('spec.simPaused')}`;
        else if (pstate === 'pausing') btn.textContent = `⏳ ${t('spec.simPausing')}`;
        // Locked: lead with the speed that is RUNNING and keep the choice beside it,
        // struck through. The class alone said "not this" without ever saying what
        // instead, so the control answered "what did I pick" while the only question
        // being asked of it was "how fast is this going".
        else if (locked)               btn.innerHTML = `⏱ ${this.simSpeedLabel(eff)}×`
                                           + `<span class="sb-speed-set">${this.simSpeedLabel(set)}×</span>`;
        else                           btn.textContent = `⏱ ${this.simSpeedLabel(set)}×`;
        btn.classList.toggle('sb-on', set !== UIManager.normalSimSpeed() || pstate !== 'running');
        btn.classList.toggle('is-paused', pstate !== 'running');
        // Say WHY it is not running at the chosen speed, rather than silently lying.
        btn.classList.toggle('is-locked', locked && pstate === 'running');
        btn.title = pstate === 'pausing' ? t('spec.simPausingTitle')
            : pstate === 'paused' ? t('spec.simPausedTitle')
            // Two different sentences, because "returns to 1x once it falls" is not a
            // thing to tell someone already running at 1x.
            : locked ? t('spec.simSpeedLocked', { s: this.simSpeedLabel(set) })
            : heldByWonder ? t('spec.simSpeedHeld')
            : t('spec.simSpeedTitle');
        // Repainted on the arena clock's beat, so the decimal separator follows a
        // language switch mid-match without its own hook.
        document.querySelectorAll('#simSpeedMenu .sb-speed-opt').forEach(o => {
            const v = parseFloat(o.dataset.speed);
            if (v === 0) {
                o.textContent = `⏸ ${t('spec.simPause')}`;
                o.classList.toggle('is-active', pstate !== 'running');
                return;
            }
            o.textContent = `${this.simSpeedLabel(v)}×`;
            // While paused, no SPEED is the active one — the match is stopped, and
            // highlighting 4x there would say it is running at 4x.
            o.classList.toggle('is-active', v === set && pstate === 'running');
            // Anything above 1x is out of reach while a Wonder stands. The menu offered
            // all four as though the choice were open, which is where the control was
            // least honest: this is the exact moment a spectator opens it to speed
            // through a hold. Still clickable — the pick is remembered for when the
            // Wonder falls — but no longer pretending to be available now.
            const held = heldByWonder && v > UIManager.normalSimSpeed();
            o.classList.toggle('is-held', held);
            o.title = held ? t('spec.simSpeedHeldOpt') : '';
        });
    }

    logEntryLinkable(entry) {
        if (!entry || entry.isAdvice) return false;
        if (['advice', 'paused', 'resumed', 'defeated'].includes(entry.action)) return false;
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        return !!(rec && rec.turnsFor(entry.playerId) > 0);
    }

    // Jump from a decision-log entry to the exchange that produced it.
    //
    // The two records are matched on TIME rather than a shared id, because no single
    // counter is correct for both: the log entry for a failed parse is written inside
    // parseResponse, BEFORE the transcript turn exists, and the entry for an executed
    // action just after it. Turns are seconds apart while those two writes are
    // milliseconds apart, so nearest-in-time is unambiguous — and it stays correct if
    // either side is reordered later, which a stamped counter would not.
    openTranscriptAt(key) {
        const mgr = this.game.openAIAIManager;
        const entry = ((mgr && mgr.decisionLog) || []).find(e => e._uid === Number(key));
        if (!entry) return;
        const turns = (mgr && mgr.transcripts) ? mgr.transcripts.recent(entry.playerId) : [];
        let best = null, bestD = Infinity;
        turns.forEach(x => {
            const d = Math.abs((x.at || 0) - entry.timestamp);
            if (d < bestD) { bestD = d; best = x; }
        });
        // Choose the page BEFORE rendering; a log jump must not build every turn
        // merely to locate one card near the bottom of the recorder's ring.
        this._transcriptFor = entry.playerId;
        this._tvWindowEnd = best ? best.turn : null;
        this._tvPinned = best ? best.turn : null;
        this._tvRendered = null;
        this.renderTranscriptViewer();
        this.updateSpectatorPlayerList();
        if (best) this.tvJumpTo(best.turn);
    }

    // Stop holding the requested turn. Called whenever the reader says, by some other
    // action, that they are done with it.
    tvUnpin() { this._tvPinned = null; }

    // Scroll a turn into view and flash it: in a list where every entry looks alike,
    // landing near the right one is not the same as finding it.
    tvJumpTo(turn) {
        const body = document.getElementById('tvBody');
        if (!body) return;
        const el = body.querySelector(`.tv-turn[data-key="${turn}"]`);
        if (!el) return;
        // Same measure the section-mirroring uses: rects, not offsetTop, which is
        // relative to whichever ancestor happens to be positioned.
        const gap = el.getBoundingClientRect().top - body.getBoundingClientRect().top;
        body.scrollTop = Math.max(0, body.scrollTop + gap - 8);
        el.classList.remove('tv-jumped');
        void el.offsetWidth;                  // restart the flash when re-clicked
        el.classList.add('tv-jumped');
        this.updateTranscriptTopBtn();
    }

    toggleTranscriptViewer(aiId) {
        // A different seat, or none: whatever turn was being held belonged to the old one.
        this.tvUnpin();
        this._tvWindowEnd = null;
        this._transcriptFor = (this._transcriptFor === aiId) ? null : aiId;
        this._tvRendered = null;            // different model → full rebuild
        this.renderTranscriptViewer();
        this.updateSpectatorPlayerList();   // repaint the spyglass active states
    }

    // Mirrors the decision log's arrow: the viewer is a deep scroller once a match
    // runs long, and having anchored the scroll there must be a fast way back to the
    // newest turn.
    updateTranscriptTopBtn() {
        const body = document.getElementById('tvBody');
        const btn = document.getElementById('tvTopBtn');
        if (!body || !btn) return;
        btn.classList.toggle('visible', body.scrollTop > 24 || this._tvWindowEnd != null);
    }

    scrollTranscriptTop() {
        this.tvUnpin();
        this._tvWindowEnd = null;
        this.renderTranscriptViewer();
        const body = document.getElementById('tvBody');
        if (body) body.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // Fixed-size pages keep a long arena's DOM and section-toggle work bounded.
    // Hold by turn identity, not offset: new answers cannot shift an older page.
    tvPageSize() { return 8; }

    tvPage(direction) {
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        const turns = rec ? rec.recent(this._transcriptFor) : [];
        if (!turns.length) return;
        const current = this._tvRendered;
        const key = current && current.keys[current.keys.length - 1];
        const found = turns.findIndex(e => e.turn === key);
        const end = found < 0 ? turns.length : found + 1;
        const next = Math.max(1, Math.min(turns.length, end + direction * this.tvPageSize()));
        this.tvUnpin();
        this._tvWindowEnd = next === turns.length ? null : turns[next - 1].turn;
        this._tvRendered = null;
        this.renderTranscriptViewer();
    }

    // Fill a state section's <pre> on first open, from the ring. The JSON never sits
    // in the document until someone asks for it.
    tvFillState(d) {
        const pre = d && d.querySelector('pre');
        if (!pre || pre.dataset.filled) return;
        const r = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        let entry = (r ? r.recent(this._transcriptFor) : [])
            .find(x => String(x.turn) === d.dataset.turn);
        // The ring above belongs to the LIVE recorder. The analyzer has no live match
        // behind it -- it is reading a file -- so that lookup found nothing and this
        // section sat empty for every transcript ever opened here, which reads as a
        // broken panel rather than as a panel with nothing to say. The record on screen
        // carries its own state; anDetailHtml is already drawing numbers out of it.
        if (!entry && this.analyzer && this.analyzer.order) {
            const c = this.analyzer.order[this.analyzer.cursor];
            if (c && String(c.turn) === d.dataset.turn) entry = c;
        }
        if (!entry || !entry.state) return;
        pre.textContent = JSON.stringify(entry.state, null, 1);
        pre.dataset.filled = '1';
    }

    closeTranscriptViewer() {
        this._transcriptFor = null;
        this.renderTranscriptViewer();
        this.updateSpectatorPlayerList();
    }

    // One turn's markup. The state's <pre> is left EMPTY and filled on first open:
    // a match-long transcript holds hundreds of 4KB JSON blobs, and putting them all
    // in the document is what made a rebuild cost seconds. Nobody reads more than a
    // couple of them.
    // Which section TYPES are open, not which instances. Collapsing "Reply" once
    // means every reply is collapsed, including on turns that have not arrived yet —
    // a reader who does not care about a section does not care about it four turns
    // from now either, and having new entries always arrive fully expanded both
    // surprised the reader and made every insert the tallest it could be.

    // Walk a seat's turns oldest-first, carrying the standing objective and plan onto
    // each. Idempotent: called on every render over the same ring, and re-stamping a
    // record with the same values costs nothing.
    tvCarryPlan(turns) {
        if (!Array.isArray(turns) || !turns.length) return;
        const ordered = turns.slice().sort((a, b) => (a.turn || 0) - (b.turn || 0));
        let obj = null, plan = null;
        ordered.forEach(e => {
            const p = e.parsed || {};
            const hadObj = typeof p.objective === 'string' && p.objective.trim();
            const rawPlan = Array.isArray(p.plan) ? p.plan
                : (typeof p.plan === 'string' && p.plan.trim() ? [p.plan] : null);
            if (hadObj) obj = p.objective.trim();
            if (rawPlan && rawPlan.length) plan = rawPlan.slice();
            e._objective = obj;
            e._plan = plan;
            e._objectiveNew = !!hadObj;
            e._planNew = !!(rawPlan && rawPlan.length);
        });
    }
    tvSectionPrefs() {
        if (!this._tvSecOpen) {
            this._tvSecOpen = { 'tv-reason': true, 'tv-reply': true, 'tv-result': true, 'tv-state': false };
        }
        return this._tvSecOpen;
    }

    // Remember an open/closed section so the next repaint honours it.
    tvSecSet(cls, open) {
        this.tvSectionPrefs()[cls] = !!open;
    }

    // The plan a turn was working to, as text for a tv-sec. Reads the CARRIED-FORWARD
    // values when a caller has resolved them (_objective/_plan) and the turn's own
    // fields otherwise: objective and plan persist across turns — "omit to keep current"
    // — so about nine turns in ten restate neither while very much having both, and
    // reading only the line would show a blank plan that is not blank.
    tvPlanText(e) {
        const obj = (e._objective != null) ? e._objective : (e.parsed && e.parsed.objective);
        const raw = (e._plan != null) ? e._plan : (e.parsed && e.parsed.plan);
        const steps = Array.isArray(raw) ? raw : (typeof raw === 'string' && raw.trim() ? [raw] : []);
        if (!obj && !steps.length) return '';
        const lines = [];
        if (obj) lines.push('\uD83C\uDFAF ' + obj);
        steps.forEach((x, i) => lines.push((i + 1) + '. ' + x));
        // Said only when true, and it is the one thing worth noticing: the turn the
        // model changed its mind is the turn to read.
        if (e._planNew || e._objectiveNew) lines.push('(' + t('an.rewritten') + ')');
        return lines.join('\n');
    }

    // opts.skipPlan: the analyzer renders its own richer plan card above this block and
    // must not print it twice.
    tvTurnHtml(e, opts) {
        const esc = s => this.escapeHtml(String(s == null ? '' : s));
        const pref = this.tvSectionPrefs();
        // ontoggle writes the choice back. Without it _tvSecOpen was read but never
        // written, so opening Reasoning by hand lasted until the next repaint — which
        // during playback is one second. The preference is per SECTION KIND and lives on
        // the UI, so it holds across turns, across seats and across transcripts: open
        // Reasoning once and you can follow reasoning all the way through a match.
        const keep = cls => ` ontoggle="game.ui.tvSecSet('${cls}', this.open)"`;
        const sec = (cls, label, text) => text
            ? `<details class="tv-sec ${cls}"${pref[cls] ? ' open' : ''}${keep(cls)}><summary>${label}</summary><pre>${esc(text)}</pre></details>`
            : '';
        // A section with nothing in it used to render as nothing at all, so a turn where
        // the model answered with pure reasoning and no reply simply lost its Reply block
        // — and a run of those reads as the viewer being broken rather than as the model
        // having said nothing. An empty answer is the single most useful thing to know
        // about such a turn, so it is stated.
        const emptySec = (cls, label, note) =>
            `<details class="tv-sec ${cls} is-empty"${pref[cls] ? ' open' : ''}${keep(cls)}><summary>${label}</summary><pre>${esc(note)}</pre></details>`;
        // With tool calls the whole answer arrives in tool_calls and content is empty,
        // so a turn that acted perfectly rendered as "the model returned nothing here"
        // while the Harness block below carried every word of substance. The calls ARE
        // the reply — reading them as an absence made the viewer look broken on exactly
        // the turns that went best.
        // BOTH when both arrived. Letting content win hid the calls of any model that
        // writes a sentence beside them — and a model narrating what it is about to do
        // is exactly the kind that a reader wants to watch, so hiding half of it there
        // would be the worst place to hide anything.
        const toolText = this.toolCallsAsText(e.assistant && e.assistant.tool_calls);
        const replyText = [(e.assistant && e.assistant.content) || '', toolText]
            .filter(x => x && String(x).trim()).join('\n\n');
        const hadReasoning = !!(e.assistant && e.assistant.reasoning);
        const replySec = replyText
            ? sec('tv-reply', t('spec.tvReply'), replyText)
            : (e.assistant ? emptySec('tv-reply', t('spec.tvReply'),
                 hadReasoning ? t('spec.tvReplyEmptyThought') : t('spec.tvReplyEmpty')) : '');
        const tok = e.tokens ? `${e.tokens.prompt}→${e.tokens.completion} tok` : '';
        const ms = e.latencyMs != null ? `${(e.latencyMs / 1000).toFixed(1)}s` : '';
        const act = e.parsed && e.parsed.action ? e.parsed.action : null;
        const failed = TranscriptAnalyzer.failed(e.harnessResult);
        const state = e.state
            ? `<details class="tv-sec tv-state"${pref['tv-state'] ? ' open' : ''}${keep('tv-state')} data-turn="${esc(e.turn)}"><summary>${t('spec.tvState')}</summary><pre></pre></details>`
            : '';
        return `
            <div class="tv-turn${failed ? ' is-error' : ''}" data-key="${esc(e.turn)}">
                <div class="tv-turn-head">
                    <span class="tv-n">#${esc(e.turn)}</span>
                    ${act ? `<span class="tv-act">${esc(act)}</span>` : ''}
                    <span class="tv-meta">${esc(ms)}${ms && tok ? ' · ' : ''}${esc(tok)}</span>
                </div>
                ${sec('tv-reason', t('spec.tvReasoning'), e.assistant && e.assistant.reasoning)}
                ${(opts && opts.skipPlan) ? '' : sec('tv-plan', t('spec.tvPlan'), this.tvPlanText(e))}
                ${replySec}
                ${sec('tv-result', t('spec.tvResult'), e.harnessResult)}
                ${state}
            </div>`;
    }

    renderTranscriptViewer() {
        const el = document.getElementById('transcriptViewer');
        const body = document.getElementById('tvBody');
        if (!el || !body) return;
        const id = this._transcriptFor;
        if (!id) {
            el.style.display = 'none';
            if (body.firstChild) body.replaceChildren();
            this._tvRendered = null;
            this._tvWindowEnd = null;
            return;
        }
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        const turns = rec ? rec.recent(id) : [];
        const lang = typeof getUiLang === 'function' ? getUiLang() : 'en';
        const prev = this._tvRendered;
        const same = prev && prev.id === id && prev.source === rec && prev.lang === lang;
        // A retained page's newest turn can eventually fall out of the memory ring.
        // In that case show the oldest available page, not an unrelated live jump.
        const found = this._tvWindowEnd == null ? -1 : turns.findIndex(e => e.turn === this._tvWindowEnd);
        const end = this._tvWindowEnd == null ? turns.length
            : found >= 0 ? found + 1 : Math.min(this.tvPageSize(), turns.length);
        const start = Math.max(0, end - this.tvPageSize());
        const page = turns.slice(start, end);
        if (this._tvWindowEnd != null) this._tvWindowEnd = page.at(-1)?.turn ?? null;
        const keys = page.map(e => e.turn);
        const first = turns[0]?.turn, last = turns.at(-1)?.turn;
        const resultChanged = same && page.some(e => prev.results.get(e.turn) !== e.harnessResult);
        const pageChanged = !same || keys.length !== prev.keys.length || keys.some((k,i) => k !== prev.keys[i]);
        const ringChanged = !same || first !== prev.first || last !== prev.last || turns.length !== prev.total;
        // No markup, sorting, layout reads or scroll writes on the one-second idle beat.
        const windowChanged = !same || prev.windowEnd !== this._tvWindowEnd;
        if (!pageChanged && !ringChanged && !resultChanged && !windowChanged) return;
        if (ringChanged) this.tvCarryPlan(turns);
        el.style.display = '';
        const ai = ((this.game.aiManager && this.game.aiManager.aiPlayers) || []).find(a => a.id === id);
        const title = `${this.teamDotHtml(ai && ai.seat, 11)}<span>${this.escapeHtml(
            turns.at(-1)?.name || (ai && ai.civilization) || id)}</span>`;
        const head = document.getElementById('tvTitle');
        if (head && head.innerHTML !== title) head.innerHTML = title;
        const cnt = document.getElementById('tvCount');
        const count = turns.length ? `${turns.length}` : '';
        if (cnt && cnt.textContent !== count) cnt.textContent = count;
        if (!body._tvBound) {
            body.addEventListener('scroll', () => {
                // Reading down the current page holds it as fresh turns arrive.
                if (body.scrollTop > 4 && this._tvWindowEnd == null && this._tvRendered) {
                    this._tvWindowEnd = this._tvRendered.keys.at(-1) ?? null;
                    const latest = document.getElementById('tvLatest');
                    if (latest) latest.disabled = false;
                }
                this.updateTranscriptTopBtn();
            });
            // 'toggle' does not bubble, so capture it. Fills a state section the first
            // time it is opened, from the ring — the JSON never sits in the document
            // until someone actually asks for it.
            body.addEventListener('toggle', (ev) => {
                const d = ev.target;
                if (!d || !d.classList || !d.classList.contains('tv-sec')) return;
                const cls = [...d.classList].find(c => c !== 'tv-sec');
                if (!cls) return;
                if (d.classList.contains('tv-state') && d.open) this.tvFillState(d);

                // Echo check, NOT a re-entrancy flag: 'toggle' fires asynchronously, so
                // a flag set and cleared around the cascade is already false by the time
                // the cascade's own events land. Each then re-entered as if the reader
                // had clicked it — one click produced 153 events and nudged the scroll
                // 51 times, which is where the drift came from. If this section already
                // matches the stored preference it IS one of those echoes.
                const pref = this.tvSectionPrefs();
                if (pref[cls] === d.open) return;
                pref[cls] = d.open;

                // Mirror across every turn, holding the clicked section still: the
                // others change height around it, and the reader is looking at THIS one.
                const gap = d.getBoundingClientRect().top - body.getBoundingClientRect().top;
                body.querySelectorAll(`.${cls}`).forEach(o => {
                    if (o === d || o.open === d.open) return;
                    o.open = d.open;
                    if (d.open && o.classList.contains('tv-state')) this.tvFillState(o);
                });
                const moved = (d.getBoundingClientRect().top - body.getBoundingClientRect().top) - gap;
                if (moved) body.scrollTop += moved;
            }, true);
            body._tvBound = true;
        }

        if (!same) {
            body.replaceChildren();
            body.scrollTop = 0;
        }
        if (!page.length && (!same || prev.keys.length)) {
            body.innerHTML = `<div class="tv-empty">${t('spec.tvEmpty')}</div>`;
        } else if (page.length) {
            if (same && !prev.keys.length) body.replaceChildren();
            const wanted = new Set(keys.map(String));
            for (const node of [...body.children]) if (!wanted.has(node.dataset.key)) node.remove();
            // Reuse existing cards, including each <pre>'s own reading position.
            // At most eight full replies can be mounted, even on the initial open.
            let cursor = body.firstElementChild;
            for (const entry of page.slice().reverse()) {
                let node = [...body.children].find(n => n.dataset.key === String(entry.turn));
                if (!node) {
                    const container = document.createElement('div');
                    container.innerHTML = this.tvTurnHtml(entry);
                    node = container.firstElementChild;
                } else if (prev.results.get(entry.turn) !== entry.harnessResult) {
                    // Harness results arrive after record(); the old count-only guard
                    // hid them until the entire panel was reopened.
                    const result = node.querySelector('.tv-result');
                    if (result) result.querySelector('pre').textContent = entry.harnessResult || '';
                    else if (entry.harnessResult) {
                        const container = document.createElement('div');
                        container.innerHTML = `<details class="tv-sec tv-result"${this.tvSectionPrefs()['tv-result'] ? ' open' : ''}><summary>${t('spec.tvResult')}</summary><pre></pre></details>`;
                        container.firstElementChild.querySelector('pre').textContent = entry.harnessResult;
                        node.insertBefore(container.firstElementChild, node.querySelector('.tv-state'));
                    }
                    node.classList.toggle('is-error', TranscriptAnalyzer.failed(entry.harnessResult));
                }
                if (node !== cursor) body.insertBefore(node, cursor);
                cursor = node.nextElementSibling;
            }
            if (this._tvWindowEnd == null && this._tvPinned == null) body.scrollTop = 0;
        }
        this._tvRendered = { id, source: rec, lang, keys, first, last, total: turns.length, windowEnd: this._tvWindowEnd,
            results: new Map(page.map(e => [e.turn, e.harnessResult])) };
        const labels = { tvOlder: 'spec.tvOlder', tvNewer: 'spec.tvNewer', tvLatest: 'spec.tvLatest' };
        for (const [key,label] of Object.entries(labels)) {
            const button = document.getElementById(key);
            if (button && button.textContent !== t(label)) button.textContent = t(label);
        }
        const older = document.getElementById('tvOlder'), newer = document.getElementById('tvNewer');
        const latest = document.getElementById('tvLatest'), range = document.getElementById('tvRange');
        if (older) older.disabled = start === 0;
        if (newer) newer.disabled = end === turns.length;
        if (latest) latest.disabled = !turns.length || (this._tvWindowEnd == null && this._tvPinned == null);
        if (range) {
            const text = page.length ? `#${keys[0]}–${keys.at(-1)}` : '';
            if (range.textContent !== text) range.textContent = text;
        }
        this.updateTranscriptTopBtn();
    }

    // ---- Match transcripts ---------------------------------------------------
    // Recorded for every player of every match, offered here, and deleted when this
    // screen is left. The point of the short life is that nothing accumulates on
    // disk unasked — and that the offer appears at the one moment it is relevant,
    // so it needs no separate management screen to discover or clean up.
    updateTranscriptOffer(snapshot) {
        const btn = document.getElementById('summaryTranscriptBtn');
        const note = document.getElementById('summaryTranscriptNote');
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        // A snapshot is a mid-match peek: the match continues and so does recording,
        // so nothing is offered or deleted here.
        const show = !!(rec && rec.hasData() && !snapshot);
        if (btn) btn.style.display = show ? '' : 'none';
        const watch = document.getElementById('summaryAnalyzeBtn');
        if (watch) watch.style.display = show ? '' : 'none';
        if (note) {
            note.style.display = show ? '' : 'none';
            if (show) note.textContent = t('sum.transcriptNote', { turns: rec.turnsRecorded() });
        }
    }

    async downloadTranscripts(opts = null) {
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        if (!rec || !rec.hasData()) return;
        if (typeof document === 'undefined' || !document.body || typeof document.body.appendChild !== 'function'
            || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
        try {
            const blob = await rec.exportBlob();
            const a = document.createElement('a');
            const url = URL.createObjectURL(blob);
            const ser = this.game && this.game.arenaSeries;
            const roundTag = ser && ser.total > 1 ? `-r${ser.round}of${ser.total}` : '';
            const filename = `${rec.matchId || 'match'}${roundTag}-transcripts.jsonl`;
            a.href = url;
            a.download = filename;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            if (opts && opts.auto) {
                const note = document.getElementById('summaryTranscriptNote');
                if (note) {
                    note.style.display = '';
                    note.textContent = t('sum.transcriptAutoSaved', { file: filename, turns: rec.turnsRecorded() });
                }
            }
        } catch (e) {
            console.warn('[transcript] download failed', e);
        }
    }

    // Leaving the results screen for good: the transcripts go with it, exactly as
    // the notice said. Awaited BEFORE a reload, because an async delete started
    // during unload is not reliably finished — and begin() purges again next match
    // as the backstop for the paths that never reach here at all (a crash, a tab
    // closed outright).
    async leaveArenaSummary(toMainMenu) {
        this.clearSeriesTimer();
        if (this.game && this.game.arenaSeries && !this.game.arenaSeries.stopped && this.game.arenaSeries.round < this.game.arenaSeries.total) {
            this.game.arenaSeries.stopped = true;
            if (this.game.finishSeriesMcpSeats) this.game.finishSeriesMcpSeats();
        }
        const rec = this.game.openAIAIManager && this.game.openAIAIManager.transcripts;
        try { if (rec) await rec.purge(); } catch (e) { /* leaving anyway */ }
        if (toMainMenu) this.game.reloadToMenu();
        else this.game.showArenaSetup();
    }

    // Back from a snapshot overlay to the (still running) match.
    closeArenaSnapshot() {
        const sumEl = document.getElementById('arenaSummaryScreen');
        if (sumEl) sumEl.classList.remove('snapshot', 'active');
        const gs = document.getElementById('gameScreen');
        if (gs && this.game && this.game.gameStarted) gs.classList.add('active');
        this.updateSnapshotBtn();
    }

    // Light the Results button while its card is up, the way Auto lights while the
    // director camera runs — the toggle has to show which way it is currently set.
    // Called when the Results card is opened, so the chart rebuilds once on entry
    // and then only when new samples land.
    // Clears EVERY target's cached signature. It was one field, and when the chart
    // gained a second target the reset kept clearing a name nothing read any more — a
    // forced redraw that silently stopped forcing anything.
    resetChartCache() { this._chartSigs = {}; }

    updateSnapshotBtn() {
        const btn = document.getElementById('arenaSnapshotBtn');
        const el = document.getElementById('arenaSummaryScreen');
        if (!btn) return;
        btn.classList.toggle('sb-on', !!(el && el.classList.contains('snapshot')
            && el.classList.contains('active')));
    }

    // ---- End-of-match graph --------------------------------------------------
    // Hand-rolled SVG. A chart library would be the single largest dependency in a
    // project whose README leads with a zero-dependency badge — and a line chart
    // with axes is under a hundred lines of path building.
    //
    // Two views over the same samples:
    //   gathered — cumulative resources DELIVERED, summed. Monotonic, so growth is
    //              growth. Held stockpiles would measure hoarding instead: a player
    //              turning resources into army shows a FALLING balance, and the
    //              winner often ends poorest.
    //   power    — the leaderboard's composite. "Who was winning", against "who
    //              built the bigger economy". The gap between one player's two
    //              curves is itself worth seeing.
    setChartMode(mode) {
        this._chartMode = mode;
        this.renderSummaryChart();
    }

    // A player's line colour: the SEAT badge, not the civilization.
    //
    // A proper model comparison gives every seat the same civ so balance cannot
    // explain the result — and civ colours would then paint all four lines
    // identically, exactly when the graph matters most. The seat badge is already
    // the thing that distinguishes players everywhere else in this UI for the same
    // reason (see the note on teamDotHtml about 4×Egypt), so the line now wears the
    // badge you are reading beside it.
    //
    // Through legibleColor because seat 0's charcoal #222222 would vanish against
    // the dark chart — the same reason teamBadgeRimOnDark exists. Falls back to the
    // civ colour if a seat is somehow unknown.
    // legibleColor is tuned for TEXT: it blends 55% toward white below 0.42
    // luminance, which small type needs. A 2.2px stroke does not — it stays
    // readable far darker, and washing it out costs the saturation that tells four
    // lines apart. Seat 2's emerald (#009E60, luminance 0.406) landed just under
    // that threshold and came out a pale mint. This rescues only genuinely dark
    // fills, and blends less when it does.
    chartInk(hex) {
        const h = String(hex || '').replace('#', '');
        if (h.length !== 6) return this.legibleColor(hex);
        const [r, g, b] = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16));
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (lum >= 0.28) return '#' + h;                 // already carries on dark
        const f = 0.45;
        const to2 = v => Math.round(v).toString(16).padStart(2, '0');
        return '#' + to2(r + (255 - r) * f) + to2(g + (255 - g) * f) + to2(b + (255 - b) * f);
    }

    // A seat's colour everywhere in the UI: its civilization's, or its seat's when two
    // seats share a civilization (js/identity.js).
    identityHex(ownerId, civ, seat) {
        if (typeof WarIdentity !== 'undefined') return WarIdentity.hex(ownerId, civ, seat);
        const def = typeof getCivilization === 'function' ? getCivilization(civ) : null;
        return '#' + ((def && def.color) || 0xffffff).toString(16).padStart(6, '0');
    }

    chartColor(ai) {
        const b = (typeof getTeamBadge === 'function') ? getTeamBadge(ai && ai.seat) : null;
        if (b && b.fill) return this.chartInk(b.fill);
        const civ = (typeof getCivilization === 'function') ? getCivilization(ai.civilization) : null;
        return this.legibleColor('#' + ((civ && civ.color) || 0xffffff).toString(16).padStart(6, '0'));
    }

    chartValue(row, id, mode) {
        const p = row.p && row.p[id];
        if (!p) return 0;
        return mode === 'power' ? (p.pw || 0) : (p.f || 0) + (p.w || 0) + (p.s || 0) + (p.o || 0);
    }

    // Drawn for the results screen and, with a `src`, for a transcript loaded off disk.
    // Parameterised rather than copied: a second chart implementation would be a second
    // place for the age markers, the ran-dry ticks and the dead-player scrim to drift,
    // and this file has been fixing exactly that class of bug all week.
    //
    // src (all optional): { timeline, players, mode, el, playheadSeconds, sigKey }.
    // Omitted, it reads the live match and the summary screen's boxes.
    renderSummaryChart(src) {
        const S = src || {};
        const el = S.el || {
            box: 'summaryChart', main: 'chartMain', strips: 'chartStrips', legend: 'chartLegend',
            title: 'chartTitle', gathered: 'chartModeGathered', power: 'chartModePower'
        };
        const box = document.getElementById(el.box);
        if (!box) return;
        const tl = S.timeline || (this.game && this.game._timeline);
        const all = (tl && tl.samples) || [];
        if (all.length < 2) { box.style.display = 'none'; return; }  // a dot says nothing
        // The plot is ~900px wide, so anything past a few hundred points lands
        // inside the same pixel. Without this a 100-minute match built 477KB of SVG
        // and took 7ms a redraw; thinned it is ~2ms and flat no matter how long the
        // match runs — which is what makes a live refresh free.
        const CAP = 300;
        const stride = Math.max(1, Math.ceil(all.length / CAP));
        const samples = stride === 1 ? all : all.filter((_, i) => i % stride === 0 || i === all.length - 1);
        // Only {id, seat, civilization} is ever read, so a transcript header's player
        // list stands in for live aiPlayers without adapting anything.
        const players = (S.players || (this.game.aiManager && this.game.aiManager.aiPlayers) || [])
            .filter(a => samples.some(r => r.p && r.p[a.id]));
        if (!players.length) { box.style.display = 'none'; return; }
        box.style.display = '';

        const mode = (S.mode != null ? S.mode : this._chartMode) || 'gathered';
        // Cheap guard so the live refresh can poll every second and pay for itself
        // only when a sample actually landed (they arrive every 5s). Also stops the
        // rebuild from wiping the reader's mode selection mid-glance.
        // The playhead moves without the data changing, so it belongs in the signature
        // or a scrub would repaint nothing. Cached per target box: two charts on two
        // screens sharing one signature would each suppress the other's redraw.
        const sig = all.length + ':' + mode + ':' + players.length + ':' + getUiLang()
            + ':' + (S.marks ? S.marks.length : 0)
            + ':' + (S.playheadSeconds == null ? '-' : S.playheadSeconds)
            + ':' + (S.sigKey || 'live');
        this._chartSigs = this._chartSigs || {};
        if (sig === this._chartSigs[el.box]) return;
        this._chartSigs[el.box] = sig;
        const gBtn = document.getElementById(el.gathered);
        const pBtn = document.getElementById(el.power);
        if (gBtn && pBtn) {
            gBtn.textContent = t('sum.chartGathered'); pBtn.textContent = t('sum.chartPower');
            gBtn.classList.toggle('is-on', mode === 'gathered');
            pBtn.classList.toggle('is-on', mode === 'power');
        }
        const titleEl = document.getElementById(el.title);
        if (titleEl) titleEl.textContent =
            t(mode === 'power' ? 'sum.chartTitlePower' : 'sum.chartTitleGathered');

        const W = 900, H = 300, ML = 62, MR = 14, MT = 12, MB = 26;
        const tMax = samples[samples.length - 1].t || 1;
        let vMax = 0;
        samples.forEach(r => players.forEach(pl => {
            vMax = Math.max(vMax, this.chartValue(r, pl.id, mode));
        }));
        if (vMax <= 0) vMax = 1;
        const X = s => ML + (s / tMax) * (W - ML - MR);
        const Y = v => H - MB - (v / vMax) * (H - MT - MB);
        const esc = v => this.escapeHtml(String(v));
        const mmss = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        const nice = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1000 ? Math.round(v / 1000) + 'k' : String(Math.round(v));
        // res.* carries an emoji for the HUD; the chart wants the bare word.
        const resWord = k => String(t('res.' + k)).replace(/^\S+\s*/, '');

        let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" preserveAspectRatio="none" role="img">';
        for (let i = 0; i <= 4; i++) {
            const v = (vMax / 4) * i, y = Y(v).toFixed(1);
            svg += '<line class="c-grid" x1="' + ML + '" y1="' + y + '" x2="' + (W - MR) + '" y2="' + y + '"/>';
            svg += '<text class="c-ylab" x="' + (ML - 8) + '" y="' + (Y(v) + 3.5).toFixed(1) + '" text-anchor="end">' + esc(nice(v)) + '</text>';
        }
        for (let i = 0; i <= 4; i++) {
            const s = Math.round((tMax / 4) * i);
            svg += '<text class="c-xlab" x="' + X(s).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(mmss(s)) + '</text>';
        }
        // Age advances go BEHIND the lines, in the advancing player's colour — the
        // thing that turns the graph from a description into an explanation. Each
        // carries the age's own icon so "they advanced" also says WHICH age, and the
        // icons stagger by seat: simultaneous advances would otherwise stack on top
        // of one another exactly when the race is closest and you most want to read
        // the order.
        ((tl && tl.ages) || []).forEach(a => {
            const pl = players.find(p => p.id === a.id);
            if (!pl) return;
            const x = X(a.t).toFixed(1);
            const lane = MT + 9 + ((pl.seat || 0) % 4) * 11;
            svg += '<line class="c-age" x1="' + x + '" y1="' + (lane + 3) + '" x2="' + x + '" y2="' + (H - MB)
                + '" stroke="' + esc(this.chartColor(pl)) + '"/>';
            // t('age.x') reads "🏺 Stone Age"; the marker wants only the glyph.
            const icon = String(t('age.' + a.age) || '').trim().split(/\s+/)[0];
            svg += '<text class="c-ageicon" x="' + x + '" y="' + lane + '" text-anchor="middle">'
                + esc(icon) + '</text>';
        });
        // Wonders get a SOLID line and their own band along the bottom — the win
        // condition starting and stopping deserves to outrank an age advance, and
        // keeping the two glyph bands apart means neither can land on the other.
        ((tl && tl.wonders) || []).forEach(w => {
            const pl = players.find(p => p.id === w.id);
            if (!pl) return;
            const x = X(w.t).toFixed(1);
            const lost = w.event === 'lost';
            svg += '<line class="c-wonder' + (lost ? ' is-lost' : '') + '" x1="' + x + '" y1="' + MT
                + '" x2="' + x + '" y2="' + (H - MB - 13) + '" stroke="' + esc(this.chartColor(pl)) + '"/>';
            svg += '<text class="c-wondericon" x="' + x + '" y="' + (H - MB - 3)
                + '" text-anchor="middle">' + (lost ? '💥' : '🏛️') + '</text>';
        });
        // Marks a caller adds, as short ticks standing on the time axis in the seat's
        // colour, one row per seat so two seats' ticks never hide each other. The race
        // chart puts a seat's plan changes here (overhaul step D5).
        (S.marks || []).forEach(m => {
            const pl = players.find(p => p.id === m.id);
            if (!pl || !(m.t >= 0) || m.t > tMax) return;
            const x = X(m.t).toFixed(1), y = H - MB - 1 - ((pl.seat || 0) % 4) * 7;
            svg += '<line class="c-mark" x1="' + x + '" y1="' + y + '" x2="' + x + '" y2="' + (y - 6)
                + '" stroke="' + esc(this.chartColor(pl)) + '"/>';
        });
        players.forEach(pl => {
            const pts = samples.map(r => X(r.t).toFixed(1) + ',' + Y(this.chartValue(r, pl.id, mode)).toFixed(1)).join(' ');
            svg += '<polyline class="c-line" points="' + pts + '" stroke="' + esc(this.chartColor(pl)) + '"/>';
        });
        // Where the reader is standing. Last, so it draws over the plot rather than
        // under it, and clamped into the axis so a snapshot a second past the final
        // sample cannot park it off the edge.
        if (S.playheadSeconds != null) {
            const px = X(Math.max(0, Math.min(tMax, S.playheadSeconds))).toFixed(1);
            svg += '<line class="c-playhead" x1="' + px + '" y1="' + MT + '" x2="' + px + '" y2="' + (H - MB) + '"/>'
                + '<circle class="c-playhead-dot" cx="' + px + '" cy="' + MT + '" r="3.5"/>';
        }
        document.getElementById(el.main).innerHTML = svg + '</svg>';

        // Composition strips: one per player, each band a resource's SHARE of that
        // player's cumulative haul. Normalised to 100% because the magnitude is
        // already plotted above, and because a shortage should read the same whether
        // a player gathered 10k or 100k. Cumulative never falls, so running dry shows
        // as a band being squeezed while the others keep growing.
        const RES = [['f', 'food'], ['w', 'wood'], ['s', 'stone'], ['o', 'gold']];
        const SW = 900, SH = 46;
        let strips = '';
        players.forEach(pl => {
            let bands = '';
            const below = samples.map(() => 0);
            RES.forEach(([k, name]) => {
                const top = [], bot = [];
                samples.forEach((r, i) => {
                    const p = r.p[pl.id] || {};
                    const tot = (p.f || 0) + (p.w || 0) + (p.s || 0) + (p.o || 0);
                    const share = tot > 0 ? (p[k] || 0) / tot : 0;
                    const x = (ML + (r.t / tMax) * (SW - ML - MR)).toFixed(1);
                    const y0 = (SH - below[i] * SH).toFixed(1);
                    below[i] += share;
                    top.push(x + ',' + (SH - below[i] * SH).toFixed(1));
                    bot.push(x + ',' + y0);
                });
                bands += '<polygon class="c-band c-' + name + '" points="' + top.join(' ') + ' ' + bot.reverse().join(' ') + '"/>';
            });
            ((tl && tl.exhausted) || []).filter(e => e.id === pl.id).forEach(e => {
                const x = (ML + (e.t / tMax) * (SW - ML - MR)).toFixed(1);
                bands += '<line class="c-dry" x1="' + x + '" y1="0" x2="' + x + '" y2="' + SH + '"/>';
            });
            // A cumulative haul can only freeze, so an eliminated player's bands go
            // perfectly horizontal — indistinguishable from a beautifully steady
            // economy. Scrim the dead stretch so a corpse reads as one, keeping the
            // final mix faintly visible rather than cutting the strip short.
            const gone = samples.find(r => r.p[pl.id] && r.p[pl.id].al === 0);
            if (gone) {
                const gx = ML + (gone.t / tMax) * (SW - ML - MR);
                bands += '<rect class="c-dead" x="' + gx.toFixed(1) + '" y="0" width="'
                    + Math.max(0, SW - MR - gx).toFixed(1) + '" height="' + SH + '"/>'
                    + '<line class="c-gone" x1="' + gx.toFixed(1) + '" y1="0" x2="'
                    + gx.toFixed(1) + '" y2="' + SH + '"/>';
            }
            strips += '<div class="chart-strip"><span class="strip-name">'
                + '<i class="strip-swatch" style="background:' + esc(this.chartColor(pl)) + '"></i>'
                + this.teamDotHtml(pl.seat, 10) + '<span>'
                + esc(tg((getCivilization(pl.civilization) || {}).name || pl.civilization))
                + '</span></span><svg viewBox="0 0 ' + SW + ' ' + SH + '" class="strip-svg" preserveAspectRatio="none">'
                + bands + '</svg></div>';
        });
        const stripsEl = document.getElementById(el.strips);
        if (stripsEl) stripsEl.innerHTML = strips;

        const legendEl = document.getElementById(el.legend);
        if (legendEl) legendEl.innerHTML =
            RES.map(([, name]) => '<span class="c-key"><i class="c-sw c-' + name + '"></i>' + esc(resWord(name)) + '</span>').join('')
            + '<span class="c-key"><i class="c-sw c-agekey"></i>' + esc(t('sum.chartAge')) + '</span>'
            + '<span class="c-key">🏛️ ' + esc(t('sum.chartWonder')) + '</span>'
            + '<span class="c-key">💥 ' + esc(t('sum.chartWonderLost')) + '</span>'
            + '<span class="c-key"><i class="c-sw c-drykey"></i>' + esc(t('sum.chartDry')) + '</span>'
            + '<span class="c-key"><i class="c-sw c-deadkey"></i>' + esc(t('sum.chartDead')) + '</span>';
    }

    // Build a human-readable Markdown report of the last match.
    // The results, as data rather than prose, for the transcript tail.
    //
    // A WHITELIST, and not for tidiness: a report object carries `ai`, the live
    // aiPlayer, whose units and buildings hold references back into the game.
    // JSON.stringify on one would either hit a circular reference or quietly embed a
    // slice of the running match in a file meant to be handed to someone else. Every
    // field here is named on purpose, so a field added to reports later is missing from
    // the record rather than leaking into it — the same rule the per-seat settings block
    // already follows (see OpenAIAIManager.publicModelSettings).
    // ---- Transcript analyzer -------------------------------------------------
    // The reading end of the round trip: a match is recorded, downloaded, handed on,
    // and opened here. Nothing in it touches the live game — it renders a file.

    AN_EL() {
        return { box: 'anChartBox', main: 'anChartMain', strips: 'anChartStrips',
                 legend: 'anChartLegend', title: 'anChartTitle',
                 gathered: 'anModeGathered', power: 'anModePower' };
    }

    anOpen() {
        this.anLoadSampleIndex();
        this.analyzer = this.analyzer || new TranscriptAnalyzer(this);
        // A series counting down to its next match waits while its last one is read: the
        // countdown ran on under the analyzer, and the next match started beneath it.
        // Back at the results it starts over (anClose).
        this.clearSeriesTimer();
        this._anFromSummary = false;         // opened from the menu, unless watchInAnalyzer says otherwise
        this.anBackLabel();
        this.showScreen('analyzeScreen');
        this.anRender();
    }

    // Back leads to where the analyzer was opened from: a match's results screen, when a
    // moment or a decision was opened from there, else the choice of game mode. From the
    // results it used to lead to the game modes too, and the results were gone.
    anClose() {
        // In showcase mode there is nowhere to go back TO -- the analyzer is the whole
        // app -- so this is the one exit and it stays shut.
        if (typeof WAR_DEMO_ONLY !== 'undefined' && WAR_DEMO_ONLY) return;
        this.anStopPlay(); this.anResimStop(false); this.anUnmountStage();
        const toResults = !!this._anFromSummary;
        this._anFromSummary = false;
        this.anBackLabel();
        this.showScreen(toResults ? 'arenaSummaryScreen' : 'gameModeScreen');
        if (toResults) this.renderSeriesSummary();   // a series' countdown, from its start
    }
    // The Back button says where it leads.
    anBackLabel() {
        const b = document.querySelector('.an-back');
        if (!b) return;
        const key = this._anFromSummary ? 'an.backResults' : 'common.back';
        b.setAttribute('data-i18n', key);
        b.textContent = t(key);
    }

    anLoadFile(input) {
        const f = input && input.files && input.files[0];
        if (!f) return;
        const fr = new FileReader();
        // The picker is emptied once the file is in hand: a browser reports no change when
        // the same file is picked again, so a transcript saved anew under its old name, or
        // one opened again after a sample, did nothing.
        const done = () => { try { input.value = ''; } catch (e) {} };
        fr.onload = () => {
            done();
            this.anStopPlay();   // a new file starts stopped, wherever the old one was
            this.analyzer = this.analyzer || new TranscriptAnalyzer(this);
            try { this.analyzer.load(String(fr.result || ''), f.name); }
            catch (e) { console.warn('[analyzer] load failed', e); this.showErrorMessage(t('an.badFile')); return; }
            this._anFramed = false;  // a new match gets its own opening shot
            this.resetChartCache();
            this.anRender();
        };
        fr.onerror = () => { done(); this.showErrorMessage(t('an.badFile')); };
        fr.readAsText(f);
    }

    // Loads the match that ships in samples/. Called by the showcase boot, and only
    // there: anyone running a clone has that file on disk and opens it with the picker
    // like any other transcript, so a button for it was an action with nothing to do
    // that the ordinary one did not already do.
    //
    // Deliberately the SAME load path as a hand-picked file. No special-casing, so the
    // bundled match exercises exactly what a visitor's own match would.
    //
    // fetch() needs an http(s) origin. Opened straight off disk as file:// this throws,
    // which is the one failure someone poking at a clone is actually likely to hit, so
    // it is reported with the fix rather than swallowed into the console.
    // The samples/ folder is listed by samples/index.json, because GitHub Pages
    // cannot enumerate a directory and a hosted copy has no other way to learn what is
    // there. Read once per session; even one bundled match remains selectable after
    // opening a local transcript. The picker counts entries rather than hardcoding it.
    anLoadSampleIndex() {
        if (this._sampleIndex) return Promise.resolve(this._sampleIndex);
        return fetch('samples/index.json')
            .then(r => (r.ok ? r.json() : null))
            .then(ix => {
                const list = (ix && Array.isArray(ix.matches)) ? ix.matches : [];
                this._sampleIndex = list;
                this.anFillSamplePicker(list);
                return list;
            })
            .catch(e => { console.warn('[analyzer] sample index unavailable', e); return []; });
    }

    // One line per match, from the metadata already in the index: nothing here is
    // derived from the transcript, so adding a match is an index entry and a file.
    anFillSamplePicker(list) {
        const sel = document.getElementById('anSampleSel');
        if (!sel) return;
        if (!list || !list.length) { sel.style.display = 'none'; return; }
        const esc = v => this.escapeHtml(String(v == null ? '' : v));
        // A menu of things to DO, not a label for what is loaded. The first entry is a
        // permanent placeholder and the control returns to it after every pick, which
        // settles two complaints at once. It used to open already showing a match it had
        // not loaded -- and picking that same one did nothing, because a select only
        // fires change when the value actually changes. And once you loaded your own
        // file it carried on naming an example in the middle of the header, as if that
        // were what you were looking at.
        //
        // Nothing is lost by not showing the loaded match here: anRender already puts
        // the file name first in anMeta, right beside this control.
        sel.innerHTML = `<option value="">${esc(t('an.samplesPick'))} (${list.length})</option>`
            + list.map(m => {
                const day = m.date ? new Date(m.date).toISOString().slice(0, 10) : '';
                const tempo = m.turnBased ? t('an.turnBased') + (m.lockstepSliceMs ? ' · ' + t('lu.lockstep', { n: m.lockstepSliceMs / 1000 }) : '') : t('an.realTime');
                const bits = [day, m.duration, tempo, m.winner].filter(Boolean);
                return `<option value="${esc(m.file)}">${esc(bits.join(' \u00b7 '))}</option>`;
              }).join('');
        sel.value = '';
        sel.style.display = '';
    }

    // Back to the placeholder straight away, before the load even starts. The value
    // has to CHANGE for a change event to fire, so without this, picking the match you
    // just picked is silence -- which is exactly what it was.
    anPickSample(sel) {
        if (!sel) return;
        const file = sel.value;
        sel.value = '';
        if (file) this.anLoadSample(file);
    }

    async anLoadLinkedMatch(matchId, moment = null) {
        // Resolve public IDs through the catalogue; never treat URL input as a path.
        const list = await this.anLoadSampleIndex();
        const match = list.find(m => m.matchId === matchId);
        if (!match) {
            this.showErrorMessage(t('an.sampleFail'));
            return;
        }
        await this.anLoadSample(match.file);
        if (moment) this.anApplyMoment(moment);
    }

    // ---- Tale of the tape (review #11) -----------------------------------------------
    // The seats side by side: what each was, how it was set up, how often it was helped,
    // and how it finished. A row appears only when some seat has something to say in it.
    anTaleHtml() {
        const a = this.analyzer;
        if (!a || !a.taleOfTheTape) return '';
        const rows = a.taleOfTheTape();
        if (rows.length < 2) return '';
        const esc = s => this.escapeHtml(String(s == null ? '' : s));
        const cell = v => (v == null || v === '' || v === false || v === 0) ? '<td class="tt-none">–</td>' : '<td>' + v + '</td>';
        const line = (key, fn) => {
            const vals = rows.map(fn);
            if (vals.every(v => v == null || v === '' || v === false || v === 0)) return '';
            return '<tr><th scope="row">' + esc(t(key)) + '</th>' + vals.map(cell).join('') + '</tr>';
        };
        const k = n => n >= 1024 ? Math.round(n / 1024) + 'k' : n;
        const head = '<tr><th></th>' + rows.map(r => '<th scope="col">' + this.teamDotHtml(r.seat, 8) + ' '
            + esc(r.rule ? this.ruleBasedName(r.profile || 'standard', t('lu.rule')) : (r.name || r.model || '?')) + '</th>').join('') + '</tr>';
        const body = [
            line('tt.model', r => r.model ? esc(r.model) : null),
            line('tt.civ', r => esc(t('civ.' + r.civ + '.name'))),
            line('tt.served', r => r.servedBy || r.provider ? esc([r.provider, r.servedBy].filter(Boolean).join(' · ')) : null),
            line('tt.context', r => r.context ? esc(k(r.context)) : null),
            line('tt.maxTokens', r => r.maxTokens ? esc(k(r.maxTokens)) : null),
            line('tt.temperature', r => r.temperature != null ? esc(r.temperature) : null),
            line('tt.reasoning', r => r.reasoning ? esc(r.reasoning) : null),
            line('tt.lanes', r => r.lanes > 1 ? esc(r.lanes) : null),
            line('tt.toolFallback', r => r.toolFallback ? esc(t('tt.yes')) : null),
            line('tt.ownPrompt', r => r.ownPrompt ? esc(t('tt.yes')) : null),
            line('tt.turns', r => r.turns || null),
            line('tt.missed', r => r.missed || null),
            line('tt.advised', r => r.advised ? '<span class="tt-warn">' + r.advised + '</span>' : null),
            line('tt.paused', r => r.paused ? '<span class="tt-warn">' + r.paused + '</span>' : null),
            line('tt.adaptations', r => Object.keys(r.adaptations).length
                ? '<span class="tt-warn">' + Object.entries(r.adaptations).map(([kind, n]) => esc(kind) + ' ×' + n).join(', ') + '</span>' : null),
            line('tt.result', r => r.rank == null ? null : esc(t('tt.rank', { n: r.rank })) + (r.winner ? ' 🏆' : r.alive === false ? ' ✕' : '')),
        ].join('');
        return '<details class="an-tale"><summary>' + esc(t('tt.title')) + '</summary><div class="an-tale-scroll"><table class="an-tale-table">'
            + head + body + '</table></div></details>';
    }

    // ---- Moment links (review #11) ---------------------------------------------------
    // ?match=<id>&t=1:04:30&seat=2&turn=17 opens a published sample at that moment: the
    // seat's view (seats count from 1, as the badges do), that seat's n-th turn, or the
    // last record AT OR BEFORE the time -- never a later one, which would show a board
    // from after the moment the link names. Plain query strings, so a link works on a
    // plain-http LAN host as well as on the hosted page.
    static parseMomentTime(v) {
        const s = String(v == null ? '' : v).trim().replace(/s$/i, '');
        if (!s) return null;
        if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
        const parts = s.split(':');
        if (parts.length < 2 || parts.length > 3 || parts.some(p => !/^\d+$/.test(p))) return null;
        return parts.reduce((a, p) => a * 60 + Number(p), 0);
    }
    static formatMomentTime(sec) {
        sec = Math.max(0, Math.floor(sec));
        const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
        return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
    }
    anApplyMoment({ t: time = null, seat = null, turn = null } = {}) {
        const a = this.analyzer;
        if (!a || !a.order || !a.order.length) return false;
        const n = Number(seat);
        const s = Number.isInteger(n) && n >= 1 ? [...a.seats.values()].find(x => x.seat === n - 1) : null;
        a.seatFilter = s ? s.id : null;
        const k = Number(turn), sec = UIManager.parseMomentTime(time);
        const own = s ? s.turns.filter(r => !r.type) : [];   // its turns, not the markers filed with them
        if (s && Number.isInteger(k) && k >= 1 && own[k - 1]) a.seek(a.order.indexOf(own[k - 1]));
        else if (sec != null && s) {
            // In a seat's view, that seat's own last record at or before the time -- not a
            // rival's later one, which would show another seat's board under this seat's name.
            let rec = null;
            for (const r of s.turns) { if (r._sec <= sec) rec = r; else break; }
            a.seek(a.order.indexOf(rec || s.turns[0]));
        }
        else if (sec != null) a.seekSeconds(sec);
        this.anRender();
        return true;
    }
    // A link to the moment on screen -- offered only for a published sample, because only
    // a sample's link opens anywhere but on this machine.
    anMomentLink() {
        const a = this.analyzer, h = a && a.header;
        if (!h || !h.matchId || !(this._sampleIndex || []).some(m => m.matchId === h.matchId)) return null;
        const rec = a.current ? a.current() : a.order[a.cursor];
        const url = new URL(location.href);
        const keep = url.searchParams.get('full');
        url.search = '';
        url.hash = '';
        url.searchParams.set('match', h.matchId);
        if (rec && Number.isFinite(rec._sec)) url.searchParams.set('t', UIManager.formatMomentTime(rec._sec));
        const s = a.seatFilter ? a.seats.get(a.seatFilter) : null;
        if (s) {
            url.searchParams.set('seat', String(s.seat + 1));
            const k = rec ? s.turns.filter(r => !r.type).indexOf(rec) : -1;   // a marker has no turn number
            if (k >= 0) url.searchParams.set('turn', String(k + 1));
        }
        if (keep) url.searchParams.set('full', keep);
        return url.toString();
    }
    async copyText(text) {
        try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* not a secure context, or refused */ }
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
        return ok;
    }
    async anCopyLink() {
        const link = this.anMomentLink();
        if (!link) return;
        const ok = await this.copyText(link);
        this.showNotice(ok ? t('an.linkCopied') : t('an.copyManual', { text: link }));
    }
    // Which events a chapter filter shows: 'key' the notable and decisive (weight 2 and 3),
    // 'fights', 'buildings' (lost, Town Centers, Wonders), 'all'; and only the picked
    // seat's, when the list is filtered to one.
    anChapterShown(c, f) {
        const a = this.analyzer;
        if (a && a.seatFilter && !((c.ids || [c.id]).includes(a.seatFilter))) return false;
        if (f === 'key') return c.weight == null || c.weight >= 2;
        if (f === 'fights') return c.kind === 'battle';
        if (f === 'buildings') return /lost$|^wonder/.test(c.kind);
        return true;
    }
    anSetChFilter(f) { this._anChFilter = f; this.anRender(); }
    // A seat as the analyzer names it, with its team mark (not in plain text: the mark
    // carries a label for screen readers, which a copied chapter would read out).
    anChapterSeatHtml(id, plain = false) {
        const s = this.analyzer && this.analyzer.seats.get(id);
        return (s && !plain ? this.teamDotHtml(s.seat, 9) + ' ' : '') + '<b>' + this.escapeHtml(s ? (s.name || s.model || s.civ) : String(id || '?')) + '</b>';
    }
    // A chapter's line: the chronicle's own words where there is a record, in the
    // reader's language; the plain text otherwise.
    anChapterHtml(c, plain = false) {
        if (!c.ev) return this.escapeHtml(c.text || '');
        const e = c.ev.kind === 'battle' ? Object.assign({}, c.ev, { kind: 'battle-start' }) : c.ev;
        return this.chronicleText(e, id => this.anChapterSeatHtml(id, plain));
    }
    anChapterPlain(c) {
        if (!c.ev) return String(c.text || '');
        return this.anChapterHtml(c, true).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    }
    // YouTube chapters from the analyzer's chapters: the first at 0:00, each at least ten
    // seconds after the one before, every time shifted by the video's own offset (the
    // seconds of video before the match began). Said, not guessed: the offset is asked.
    anChaptersText(offsetSec = 0) {
        const a = this.analyzer;
        const out = [];
        let last = -Infinity;
        // The highlights: every minor fight and lost house would bury a video's chapters.
        for (const c of ((a && a.chapters) || []).filter(x => x.weight == null || x.weight >= 2)) {
            const at = Math.max(0, Math.floor(c.t + offsetSec));
            if (at - last < 10) continue;
            const line = (c.icon ? c.icon + ' ' : '') + this.anChapterPlain(c).replace(/\s+/g, ' ').trim();
            if (!line.trim()) continue;
            out.push([at, line]); last = at;
        }
        // YouTube wants the first chapter at 0:00: one that begins within the first ten
        // seconds is moved there; otherwise a "Start" chapter opens the list.
        if (out.length && out[0][0] > 0 && out[0][0] < 10) out[0][0] = 0;
        else if (!out.length || out[0][0] > 0) out.unshift([0, t('an.chStart')]);
        return out.map(([at, line]) => UIManager.formatMomentTime(at) + ' ' + line).join('\n');
    }
    async anCopyChapters() {
        const input = document.getElementById('anChapterOffset');
        const offset = input ? Number(String(input.value).replace(',', '.')) || 0 : 0;
        const text = this.anChaptersText(offset);
        const ok = await this.copyText(text);
        this.showNotice(ok ? t('an.chaptersCopied', { n: text.split('\n').length }) : t('an.copyManual', { text }));
    }

    anLoadSample(file0) {
        // A call with no file of its own means "open the default", and the default is a
        // flag in the index -- so this has to WAIT for the index. It did not: anOpen()
        // starts that fetch without awaiting it and the hosted auto-open called this on
        // the next line, every time finding _sampleIndex still unset and falling through
        // to SAMPLE_MATCH. The flag decided nothing on the one path that reads it, and
        // the bug was invisible while the constant and the flag happened to agree.
        // Resolving to an explicit file rather than calling back in with none keeps a
        // failed fetch from recursing: on a network error _sampleIndex stays unset.
        if (!file0 && !this._sampleIndex) {
            return this.anLoadSampleIndex().then(list => this.anLoadSample(
                (list.find(m => m.default) || list[0] || {}).file || this.SAMPLE_MATCH));
        }
        // Say what is happening while it happens. The placeholder underneath reads "load
        // a .jsonl file the Arena saved", which is right for someone who opened an empty
        // analyzer -- and exactly wrong for the seconds a hosted copy spends fetching
        // four megabytes on its own. A visitor's entire first impression was the page
        // announcing it was empty and implying that fixing it was their job.
        const empty = document.getElementById('anEmpty');
        if (empty) empty.textContent = t('an.loadingSample');
        // Put the placeholder back either way, so a file loaded later that turns out to
        // be unreadable shows its own message rather than this one, frozen mid-load.
        const restore = () => { if (empty) empty.textContent = t('an.empty'); };
        // samples/ now holds more than one match, so the name lives in one place. The
        // set and its metadata are listed in samples/index.json, which is what a picker
        // has to read: GitHub Pages cannot list a directory.
        const list = this._sampleIndex || [];
        const file = file0
            || (list.find(m => m.default) || list[0] || {}).file
            || this.SAMPLE_MATCH;
        this._sampleFile = file;
        return fetch('samples/' + file)
            .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
            .then(text => {
                this.anStopPlay();   // a fresh load starts stopped, as a file load does
                this.analyzer = this.analyzer || new TranscriptAnalyzer(this);
                this.analyzer.load(text, file);
                this._anFramed = false;
                this.resetChartCache();
                this.anRender();
                restore();
            })
            .catch(e => {
                console.warn('[analyzer] sample load failed', e);
                restore();
                this.showErrorMessage(t('an.sampleFail'));
            });
    }


    // Play: filtered steps at the saved reading rate. It walks anStep(1), so it follows whatever
    // filter and seat are set — playing the Combat filter jumps fight to fight rather
    // than crawling through every worker reassignment in between.
    //
    // Stops itself at the end. anStep clamps at the last visible record, so without
    // that check it would sit there re-rendering the same turn once a second forever.
    anTogglePlay() {
        if (this._anPlayTimer) { this.anStopPlay(); this.anRender(); return; }
        const a = this.analyzer;
        if (!a || !a.order || !a.order.length) return;
        this._anPlayTimer = setInterval(() => {
            // Nobody watches a hidden tab, and setInterval does not care that nobody is
            // looking -- unlike rAF it keeps firing at full rate in the background. Left
            // alone, tabbing away runs a whole stage rebuild, a fog pass and a detail
            // re-render once a second for no one, and the match plays itself to the end
            // while the reader is elsewhere. Two of these in a background tab were enough
            // to be felt in a game running in another one: separate origins get separate
            // renderer processes, but they share the GPU.
            //
            // Checked here rather than on a visibilitychange listener because this also
            // covers a timer that was already running when the tab went away, and needs
            // no teardown of its own.
            if (document.visibilityState === 'hidden') {
                this.anStopPlay();
                this.anRender();   // so the button reads as stopped when they come back
                return;
            }
            const before = this.analyzer ? this.analyzer.cursor : -1;
            this.anStep(1);
            if (!this.analyzer || this.analyzer.cursor === before) {
                this.anStopPlay();
                this.anRender();   // repaint the button as stopped
            }
        }, 1000 / this.viewPreferences().rate);
        this.anRender();
    }

    anStopPlay() {
        if (this._anPlayTimer) { clearInterval(this._anPlayTimer); this._anPlayTimer = null; }
    }

    // ---- Re-simulated replay (review #9) --------------------------------------
    // The match again, from its recorded inputs, through the real rules in a worker
    // (js/resim-worker.js), with every recorded world hash checked on the way. It is a
    // separate mode beside the snapshots, not a smoother version of them: every frame
    // comes from the rules, nothing is interpolated, and the hash chain certifies it.
    // Offered when the rules and the harness running here are the ones that made the
    // recording, or when a rule checkpoint holds the ones that did (b1144); otherwise the
    // snapshots are all there is, and the chip says so.
    // Returns null (the rules running here), a checkpoint ({commit, build, ...} from
    // rules/checkpoints.json), or why there is no replay: 'noInputs' or 'rulesChanged'.
    async anResimCheck() {
        const a = this.analyzer;
        if (!a || !a.inputs || !a.inputs.length) return 'noInputs';
        if (!a.contract || typeof WarConditions === 'undefined') return 'rulesChanged';
        if (!this._anHashes) this._anHashes = WarConditions.sourceHashes();
        const h = await this._anHashes;
        if (h.coreHash && h.coreHash === a.contract.coreHash && h.harnessHash === a.contract.harnessHash) return null;
        const index = await this.anCheckpoints();
        const v = index && (index.versions || []).find(x => x.coreHash === a.contract.coreHash && x.harnessHash === a.contract.harnessHash);
        return v ? Object.assign({ repo: index.repo }, v) : 'rulesChanged';
    }
    // The rule checkpoints: every pushed version of the rules and the commit that holds it
    // (tools/rules-checkpoints.cjs). Read once per page; no index (a page opened from
    // disk) means no checkpoints, not an error.
    anCheckpoints() {
        if (!this._anCheckpoints) {
            const tag = document.querySelector('script[src^="js/game.js"]'), v = tag ? (tag.getAttribute('src').split('?')[1] || '') : '';
            this._anCheckpoints = fetch('rules/checkpoints.json' + (v ? '?' + v : ''))
                .then(r => (r.ok ? r.json() : null)).catch(() => null);
        }
        return this._anCheckpoints;
    }
    async anResimOffer() {
        const why = await this.anResimCheck();
        const btn = document.getElementById('anResimBtn');
        if (!btn || !why) return;
        if (typeof why === 'object') { btn.title = t('an.resimCheckpoint', { b: why.build }); return; }
        btn.disabled = true;
        btn.title = t(why === 'noInputs' ? 'an.resimNoInputs' : 'an.resimRulesChanged');
    }
    async anResimStart(fromStep = 0) {
        const a = this.analyzer;
        if (!a) return;
        const why = await this.anResimCheck();
        if (typeof why === 'string') { this.showErrorMessage(t(why === 'noInputs' ? 'an.resimNoInputs' : 'an.resimRulesChanged')); return; }
        const checkpoint = why;   // null: the rules running here
        const prev = this._anResim;
        this.anStopPlay();
        this.anResimStop(false);
        // The scripts exactly as this page loaded them, ?v= included; the worker runs and
        // hashes those very texts.
        const urls = {};
        document.querySelectorAll('script[src]').forEach(el => {
            const src = el.getAttribute('src') || '';
            urls[src.split('?')[0]] = new URL(src, location.href).href;
        });
        const v = (urls['js/game.js'] || '').split('?')[1];
        urls['js/resim.js'] = new URL('js/resim.js' + (v ? '?' + v : ''), location.href).href;
        let worker;
        try { worker = new Worker('js/resim-worker.js' + (v ? '?' + v : '')); }
        catch (e) { this.showErrorMessage(t('an.resimFailed', { e: e.message || String(e) })); return; }
        // A restart to seek backward keeps the world on screen until the new run reaches
        // the step: the ids are seeded, so the same entities are simply moved on. Only a
        // fresh start clears the stage.
        const keep = !!(prev && prev.inputs === a.inputs && fromStep > 0);
        const rs = this._anResim = { worker, inputs: a.inputs, step: 0, target: fromStep, total: 0, busy: true,
            playing: prev ? prev.playing : true, speed: prev ? prev.speed : 4, status: 'loading', checked: 0,
            ents: keep ? prev.ents : new Map(), problem: null, seekTo: fromStep > 0 ? fromStep : null,
            marks: this.anResimMarks(a), checkpoint, loaded: null };
        rs.markAt = new Map(rs.marks.map(m => [m.idx, m.step]));
        worker.onmessage = e => this.anResimMessage(rs, e.data);
        worker.onerror = e => this.anResimMessage(rs, { type: 'error', problem: (e && e.message) || 'worker failed' });
        // A checkpoint's files are read at its commit; the page's own hash function checks
        // them against the recording before any of them runs. Left alone, the worker walks
        // on ahead and keeps keyframes, so later jumps are short (b1145).
        worker.postMessage(Object.assign(checkpoint
            ? { type: 'init', urls: {}, base: 'https://raw.githubusercontent.com/' + checkpoint.repo + '/' + checkpoint.commit + '/',
                sha256: urls['js/sha256.js'], recs: [a.header, a.contract].concat(a.inputs) }
            : { type: 'init', urls, recs: [a.header, a.contract].concat(a.inputs) },
            // The page's own sound code, whichever rules run: the worker's recorder is built on it.
            { indexAhead: true, audio: urls['js/audio.js'] || null }));
        if (this.game.renderer) {
            this.game.renderer.resimPlaying = true;   // units move here: let them animate
            // The analyzer's auto camera is the live director over this replay (b1010).
            this.game.renderer.poseSource = () => this.anDirectorPose();
            // Its age-up waves come from the replayed seats, and not while it jumps (b1032).
            this.game.renderer._ageSeen = null;
            this.game.renderer.ageSource = () => { const x = this._anResim; return x && x.seekTo == null && x.world ? x.world.aiManager.aiPlayers : null; };
        }
        if (this.game.sound) this.game.sound.replayPace = () => this.anResimSoundPace();
        if (!keep) this.anResimStage();
        this.anResimOverlays(rs);
        this.anResimHud(true);
    }
    // The replay sounds as the live match did (b1320): while it plays, at its speed, with
    // the viewer's own levels and mute. Not while paused or jumping, and not past 4x,
    // where the rules' sounds come too fast to be anything but noise. 0 is silence.
    anResimSoundPace() {
        const x = this._anResim;
        return x && x.playing && x.status === 'running' && x.seekTo == null && x.speed <= 4 ? x.speed : 0;
    }
    anResimStop(render = true) {
        const rs = this._anResim;
        if (!rs) return;
        this._anResim = null;
        if (this.game.renderer) { this.game.renderer.resimPlaying = false; this.game.renderer.poseSource = null; this.game.renderer.ageSource = null; }
        if (this.game.sound) this.game.sound.replayPace = null;
        this.anResimOverlaysOff(rs);
        try { rs.worker.terminate(); } catch (e) {}
        if (render) this.anRender();
    }
    // Where each recorded answer landed: the step of its batch input, and its turn record
    // in the list (same seat, same ask). Sorted by step, so the decision on screen
    // can follow the re-simulated world, and a decision picked in the list can be sought.
    anResimMarks(a) {
        const at = UIManager.askIndex(a.order);
        return (a.inputs || []).filter(x => x.kind === 'batch')
            .map(x => ({ step: x.step, idx: at.get(x.playerId + '#' + x.turnCount) }))
            .filter(m => m.idx != null).sort((p, q) => (p.step - q.step) || (p.idx - q.idx));
    }
    // Seat and number of the ask -> list index of the turn that answered it. The inputs
    // count every ask (turnCount), the records only the answers (turn), so a record's ask
    // is its turn plus the asks lost before it: a round missed or a request that failed.
    // A round missed while the harness was away was never asked. Joined by the turn number
    // alone, a seat that had missed eight rounds had the panel fifteen minutes off the world.
    static askIndex(order) {
        const lost = new Map(), index = new Map();
        for (const r of order) {
            if ((r.type !== 'round_missed' && r.type !== 'request_failed') || r.away) continue;
            if (!lost.has(r.playerId)) lost.set(r.playerId, []);
            lost.get(r.playerId).push(r.at);
        }
        order.forEach((r, i) => {
            if (r.type) return;
            const before = (lost.get(r.playerId) || []).filter(at => at < r.at).length;
            index.set(r.playerId + '#' + (r.turn + before), i);
        });
        return index;
    }
    // The step at which the decision at list index `i` was played (or the next one that was).
    anResimStepOf(i) {
        const rs = this._anResim;
        if (!rs || !rs.marks.length) return null;
        const m = rs.marks.find(x => x.idx === i) || rs.marks.find(x => x.idx > i);
        return m ? m.step : rs.total;
    }
    // Follow the world: the decision on screen is the latest one played by this step, the
    // camera goes where it points when the auto camera is on, and the daylight is the
    // live match's -- its clock interpolated between the decisions around this step.
    // Without that the stage kept whatever light the last match had left.
    anResimFollow(rs) {
        const a = this.analyzer;
        if (!a) return;
        // The daylight runs on the replayed world's own match clock, as the live game's
        // does (b1032). It was interpolated between the decisions' recorded times, which
        // are when each seat was ASKED; ordered by when the answers landed, a slow answer
        // could follow a later question, and the light ran backwards: night, day, night.
        if (Number.isFinite(rs.matchMs)) this.game._environmentSeconds = rs.matchMs / 1000;
        if (!rs.marks.length) return;
        let lo = 0, hi = rs.marks.length - 1, k = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (rs.marks[mid].step <= rs.step) { k = mid; lo = mid + 1; } else hi = mid - 1; }
        const m0 = rs.marks[k], m1 = rs.marks[k + 1];
        if (!Number.isFinite(rs.matchMs)) {
            const sec = m => (a.order[m.idx] && a.order[m.idx]._sec) || 0;
            this.game._environmentSeconds = !m0 ? (m1 ? sec(m1) * rs.step / Math.max(1, m1.step) : rs.step * 0.05)
                : (!m1 || m1.step === m0.step) ? sec(m0) + (rs.step - m0.step) * 0.05
                : sec(m0) + (sec(m1) - sec(m0)) * (rs.step - m0.step) / (m1.step - m0.step);
        }
        this.anResimIntents(rs, k);
        // A decision the reader picked stays picked while the world stands at its step:
        // another seat's decision played at the same step must not take the panel from it.
        const picked = rs.markAt ? rs.markAt.get(a.cursor) : undefined;
        if (m0 && picked === m0.step) return;
        if (m0 && a.cursor !== m0.idx) {
            a.seek(m0.idx);
            // The replay's camera is the director's (anDirectorPose); the jump to a
            // turn's hotspot is for reading single turns.
            this.anRender();
        }
    }

    // ---- The analyzer's director (b1010) ---------------------------------------
    // The live auto camera, over the re-simulated replay: fights, marches, scouts,
    // close-ups, cut and composed as in a live match. It used to jump from one turn's
    // hotspot to the next with no direction. The director reads a world: here, a view
    // of the game whose seats are the replay's entities (anResimDraw keeps it current),
    // whose speed is the replay's, and whose followed unit is the one picked on stage.
    anDirectorPose() {
        const rs = this._anResim, a = this.analyzer;
        if (!rs || !a || !a.autoCam || !rs.world || typeof Director !== 'function') return null;
        if (!rs.director) rs.director = new Director(rs.world);
        // A unit or building picked on stage is followed, as a click follows one live.
        const p = this._anPicked, prev = rs.world._camFollow;
        const want = p && p.ent ? (p.kind === 'unit' ? { kind: 'units', units: [p.ent] } : { kind: 'ent', ent: p.ent }) : null;
        const same = prev && want && (prev.ent || (prev.units && prev.units[0])) === p.ent;
        if (!same) rs.world._camFollow = want;   // the same object each frame: the director keys its shot on it
        return rs.director.update(Date.now());
    }
    anDirectorWorld(rs) {
        if (!rs.world) {
            const g = this.game, w = Object.create(g);
            Object.assign(w, { gameStarted: true, spectatorMode: true, _contactFeed: [], _camFollow: null,
                aiManager: { aiPlayers: [] }, openAIAIManager: null, _battles: [], simNow: () => 0,
                isPlayerEliminated: ai => !!(ai && ai._eliminated),
                effectiveSimSpeed: () => (this._anResim && this._anResim.speed) || 1 });
            rs.world = w;
        }
        return rs.world;
    }
    anResimMessage(rs, m) {
        if (rs !== this._anResim) return;   // a stopped run's late answer
        // A progress note arrives while the worker is still working toward the step asked
        // for; the run stays busy.
        if (m.type === 'progress') { rs.progress = m.step; rs.progressFrom = m.from; this.anResimHud(); return; }
        if (m.type === 'indexed') { rs.indexed = m.step; this.anResimHud(); return; }
        if (m.type === 'loading') { rs.loaded = { read: m.read, files: m.files }; this.anResimHud(); return; }
        rs.busy = false;
        if (m.type === 'error') {
            rs.status = 'failed'; rs.playing = false;
            rs.problem = m.problem === 'rules changed since recording' ? t('an.resimRulesChanged') : m.problem;
        } else if (m.type === 'ready') {
            rs.total = m.lastInputStep; rs.inputsTotal = m.inputs; rs.status = 'running';
            this.anResimLoop(rs);
        } else if (m.type === 'frame') {
            rs.step = m.step; rs.checked = m.checked;
            rs.matchMs = m.scene ? m.scene.matchMs : undefined;
            // The answer to a jump is the frame at its step: the worker lands a jump exactly,
            // either way, unless the world cannot get there. A frame for an earlier request,
            // still on its way when the jump was made, is not it.
            const landing = rs.seekTo != null && (m.step === rs.seekTo || !m.ok || m.ended);
            if (landing) rs.seekTo = null;
            rs.progress = null; rs.progressFrom = null;
            if (Number.isFinite(m.indexed)) rs.indexed = Math.max(rs.indexed || 0, m.indexed);
            // Back before a divergence, or from the end: the world plays again.
            if (m.ok && (rs.status === 'diverged' || rs.status === 'certified')) { rs.status = 'running'; rs.problem = null; }
            if (m.plots) this.game.renderer?.restoreGradedPlots?.(m.plots);
            this.anResimDraw(rs, m.scene, landing ? null : m.fx, landing);
            this.anResimFollow(rs);
            // A hash that differs is a divergence; anything else that stops it (the match
            // ending before an input, a seat no model played) is a replay that failed.
            if (!m.ok) { rs.status = m.divergedSeq != null ? 'diverged' : 'failed'; rs.problem = m.problem;
                         rs.divergedAt = m.divergedAt; rs.divergedSeq = m.divergedSeq; rs.playing = false; }
            else if (m.complete && m.step >= rs.total) { rs.status = 'certified'; rs.playing = false; }
        }
        this.anResimHud();
    }
    // Paced by the page's frames. The worker is asked for the next step only once it has
    // answered the last, so a speed the machine cannot keep plays as fast as it can
    // rather than queueing work.
    anResimLoop(rs) {
        let last = performance.now();
        const tick = now => {
            if (rs !== this._anResim) return;
            const dt = Math.min(250, now - last); last = now;
            // The target may run ahead of the world by about a second of play and no more.
            // It used to grow for as long as the worker was busy, so after a long seek the
            // next request was for everything played "meanwhile" -- a second freeze, the
            // units standing still until that was worked through too.
            // Not while a jump is under way: the jump's step is the target until it lands.
            if (rs.playing && rs.status === 'running' && rs.seekTo == null && document.visibilityState !== 'hidden') {
                const lead = Math.max(20, 20 * rs.speed);
                rs.target = Math.min(rs.total, Math.max(rs.target, Math.min(rs.target + dt / 50 * rs.speed, rs.step + lead)));
            }
            if (!rs.busy && rs.status === 'running' && (Math.floor(rs.target) > rs.step || !rs.ents.size)) {
                rs.busy = true;
                rs.worker.postMessage({ type: 'to', step: Math.floor(rs.target) });
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }
    anResimToggle() {
        const rs = this._anResim;
        if (!rs) return;
        if (rs.status === 'certified') { rs.status = 'running'; rs.playing = true; this.anResimSeek(0); return; }
        rs.playing = !rs.playing;
        this.anResimHud();
    }
    anResimSpeed(v) { if (this._anResim) this._anResim.speed = Number(v) || 1; }
    // A jump of any length, either way, sent at once: the worker takes the newest request
    // and lands it from its nearest keyframe (b1145). A jump back used to rebuild the match
    // from its first second, and a jump made while the worker walked toward another was
    // read only once it got there.
    anResimSeek(v) {
        const rs = this._anResim, step = Math.max(0, Math.round(Number(v) || 0));
        if (!rs) return;
        rs.target = step;
        if (Math.abs(step - rs.step) > 40) rs.seekTo = step;   // a jump: shown as one, with its progress
        // A replay that has ended, or stopped at a divergence, still takes a jump: the frame
        // that answers it sets the world playing again. Nothing was sent then, and the
        // slider moved while the stage stood still.
        if (rs.status === 'running' || rs.status === 'certified' || rs.status === 'diverged') { rs.busy = true; rs.worker.postMessage({ type: 'to', step }); }
        // Still loading: the first request, once it is ready, is for rs.target.
        this.anResimHud();
    }
    // The stage for a re-simulation: the recorded map, empty, and no fog. It is the
    // observer's view, as a spectator of the live match had it.
    anResimStage() {
        const r = this.game.renderer;
        if (!r) return;
        this.anUseIdentity();
        this._anPicked = null;
        r.clearScene();
        const terrain = this.anTerrain();
        this.game.terrain = terrain;
        r.setTerrain(terrain);
        this.anApplyFog({ seats: [], nodes: [], enemies: [] }, terrain);
        const fow = this.game.fogOfWar;
        if (fow && fow.fogGrid) { fow.fogGrid.fill(2); fow.updateFogTexture(); fow.fogDirty = true; }
        (terrain.resources || []).forEach(res => {
            if (!res.mesh) return;
            if (res.mesh.trunk) { res.mesh.trunk.visible = false; res.mesh.leaves.visible = false; }
            else res.mesh.visible = false;
        });
    }
    // One frame of the re-simulated world onto the stage. Entities persist by id and
    // move, rather than being rebuilt per frame; a building is rebuilt once when it
    // completes, because its scaffold is decided when it is created.
    anResimDraw(rs, scene, fx, jump = false) {
        const r = this.game.renderer;
        if (!r || !scene) return;
        const seen = new Set();
        // The director's view of this world: seats with their entities (anDirectorWorld).
        const world = this.anDirectorWorld(rs), seats = [];
        // Its fights and its clock, for the strategic layer's battle rings (b1032).
        const simNow = scene.simNow || 0;
        world.simNow = () => simNow;
        world._battles = (scene.battles || []).map(b => Object.assign({}, b, { sides: Object.fromEntries(Object.entries(b.sides || {})
            .map(([id, s]) => [id, { involved: Object.fromEntries(Object.entries(s.involved || {}).map(([k, v]) => [k, { ids: new Set(v.ids || []) }])) }])) }));
        const hurt = [];   // [entity, damage]: the replay has no hit events, so a drop in health is one
        const aims = [];   // [entity, the scene's target]: resolved once every entity is placed
        scene.seats.forEach(s => {
            const seat = { id: s.id, seat: s.seat, civilization: s.civilization, age: s.epoch, _eliminated: !!s.eliminated, units: [], buildings: [] };
            seats.push(seat);
            s.units.forEach(u => {
                const key = 'u' + u.id;
                seen.add(key);
                let ent = rs.ents.get(key);
                // An age-up upgrades field units to their next tier (upgradeFieldUnits):
                // the same unit, a new type. Rebuilt, so it looks what it now is.
                if (ent && ent.type !== u.type) { if (r.removeUnit) r.removeUnit(ent); else r.killUnit(ent); ent.health = 0; rs.ents.delete(key); ent = null; }
                if (!ent) {
                    ent = typeof createUnit === 'function' ? createUnit(u.type, u.x, u.z, s.id, s.civilization, s.epoch) : null;
                    if (!ent) return;
                    ent.seat = s.seat;
                    ent._appearanceId = u.id;
                    rs.ents.set(key, ent);
                    r.addUnit(ent);
                }
                const before = ent.health;
                // The rules' own maximum (research raises it), so the bar is a share of it.
                if (u.maxHealth > 0) ent.maxHealth = u.maxHealth;
                Object.assign(ent, { x: u.x, z: u.z, health: u.health, isMoving: u.isMoving, isAttacking: u.isAttacking, attackTimer: u.attackTimer || 0,
                    isHarvesting: u.isHarvesting, isBuilding: u.isBuilding, carryingResource: u.carryingResource,
                    carryingResourceType: u.carryingResourceType, attackTarget: null,
                    targetX: u.targetX == null ? undefined : u.targetX, targetZ: u.targetZ == null ? undefined : u.targetZ, task: u.task || null,
                    workSound: u.workSound || null });
                if (!jump && before > u.health) hurt.push([ent, before - u.health]);
                if (u.attackTarget) aims.push([ent, u.attackTarget]);
                seat.units.push(ent);
            });
            s.buildings.forEach(b => {
                const key = 'b' + b.id + (b.underConstruction ? ':site' : '');
                seen.add(key);
                let ent = rs.ents.get(key);
                if (!ent) {
                    ent = typeof createBuilding === 'function' ? createBuilding(b.type, b.x, b.z, s.id, s.civilization,
                        { instant: true, age: b.age || s.epoch, underConstruction: b.underConstruction }) : null;
                    if (!ent) return;
                    ent.seat = s.seat;
                    rs.ents.set(key, ent);
                    r.addBuilding(ent);
                } else if (b.age && ent.age !== b.age) {
                    // An age-up restyles every building of the seat (morphBuildingsToAge);
                    // the stage follows, as the live renderer does.
                    ent.age = b.age;
                    if (r.rebuildBuildingMesh) r.rebuildBuildingMesh(ent);
                }
                // The rules' own maximum: an age-up raises it (and the health with it).
                if (b.maxHealth > 0) ent.maxHealth = b.maxHealth;
                if (!jump && ent.health > b.health) hurt.push([ent, ent.health - b.health]);
                ent.health = b.health;
                ent.underConstruction = b.underConstruction;
                if (b.underConstruction) ent.buildProgress = b.buildProgress;
                seat.buildings.push(ent);
            });
        });
        // A target is the stage's own entity, as it is live (asp67, b1046). The scene sends
        // a plain copy each frame, and the director added each copy to the fight as a new
        // participant: frozen where the target stood then, never dying. A long fight for
        // a settlement collected hundreds, spread over everywhere it had been, and the
        // camera widened to hold them -- in waves, as fights lapsed and restarted, out to
        // the whole island.
        for (const [ent, at] of aims) {
            ent.attackTarget = rs.ents.get('u' + at.id) || rs.ents.get('b' + at.id) || rs.ents.get('b' + at.id + ':site') || null;
        }
        world.aiManager.aiPlayers = seats;
        // A hit, as the live game reports it to its director: who struck (the enemy whose
        // target stands there, else the nearest enemy fighting nearby) and where.
        if (rs.director && hurt.length) {
            const fighters = seats.flatMap(st => st.units.filter(u => u.isAttacking && u.attackTarget));
            const now = Date.now();
            for (const [ent, dmg] of hurt) {
                let by = null, best = 22;
                for (const f of fighters) {
                    if (f.owner === ent.owner) continue;
                    const onIt = Math.hypot(f.attackTarget.x - ent.x, f.attackTarget.z - ent.z) < 1.5;
                    const d = onIt ? 0 : Math.hypot(f.x - ent.x, f.z - ent.z);
                    if (d < best) { best = d; by = f; }
                }
                if (by) rs.director.observeCombat(by, ent, dmg, now, ent.x, ent.z);
            }
        }
        rs.ents.forEach((ent, key) => {
            if (seen.has(key)) return;
            rs.ents.delete(key);
            // After a jump, what is not there any more was not killed on screen: it is
            // simply not in the world at this step (a jump back un-builds and un-trains).
            if (jump && key[0] === 'u' && r.removeUnit) r.removeUnit(ent);
            else if (jump && key[0] === 'b' && r.removeBuilding) r.removeBuilding(ent);
            else if (key[0] === 'u') r.killUnit(ent);
            else if (key.endsWith(':site') && seen.has(key.slice(0, -5))) r.removeBuilding(ent);   // finished, not destroyed
            else r.killBuilding(ent);
            // Gone from the world: dead to the director too, which lets go of a fight's
            // participants only when their health says so (b1046). The scene's last look
            // at a unit that died between two frames still had it alive.
            ent.health = 0;
        });
        this.anResimFx(rs, fx);
        const nodes = new Set(scene.nodes.map(n => n.type + '@' + Math.round(n.x) + ',' + Math.round(n.z)));
        ((this.game.terrain && this.game.terrain.resources) || []).forEach(res => {
            if (!res.mesh) return;
            const on = nodes.has(res.type + '@' + Math.round(res.x) + ',' + Math.round(res.z));
            if (res.mesh.trunk) { res.mesh.trunk.visible = on; res.mesh.leaves.visible = on; }
            else res.mesh.visible = on;
        });
    }
    // What the rules showed since the last frame (the worker's fx): arrows and stones,
    // hit flashes, dust, battle rings, on the stage's own entities (b1032). A jump shows
    // none of what it skipped.
    anResimFx(rs, fx) {
        const r = this.game.renderer;
        if (!r || !fx || !fx.length) return;
        const ent = e => e ? rs.ents.get((e.b ? 'b' : 'u') + e.id) : null;
        for (const f of fx) {
            if (f.k === 'proj') { if (r.spawnProjectile) r.spawnProjectile(f.from, f.to, f.kind, ent(f.shooter) || undefined); }
            else if (f.k === 'hit') { const e = ent(f.e); if (e && r.flashHit) r.flashHit(e); else if (f.e && r.spawnBattleRing) r.spawnBattleRing(f.e.x, f.e.z); }
            else if (f.k === 'dust') { if (r.spawnDust) r.spawnDust(f.x, f.y, f.z, f.count, f.color); }
            else if (f.k === 'ring') { if (r.spawnBattleRing) r.spawnBattleRing(f.x, f.z); }
            else if (f.k === 'snd') this.anResimSound(rs, f);
        }
    }
    // A sound the replayed rules made (b1320; js/resim-worker.js, soundRecorder), played on
    // the page's own sound at the stage's camera: on the stage's entity when it is there,
    // so it follows it and is heard only while it lives, else where it happened.
    anResimSound(rs, f) {
        const sound = this.game.sound;
        if (!sound || !sound.active()) return;
        const ent = e => e && e.id != null
            ? rs.ents.get((e.b ? 'b' : 'u') + e.id) || (e.b ? rs.ents.get('b' + e.id + ':site') : null) || null : null;
        const at = e => e ? ent(e) || { x: e.x, z: e.z } : null;
        if (f.m === 'emit') sound.emit(f.kind, at(f.at), f.volume);
        else if (f.m === 'notify') sound.notify(f.kind, f.persist, f.caption);
        else if (f.m === 'completed') {
            // The seat as the stage has it, so a research is heard at its nearest building.
            const seat = f.owner != null ? ((this.anDirectorWorld(rs).aiManager.aiPlayers || []).find(s => s.id === f.owner) || null) : null;
            const owner = seat ? { civilization: f.civ, buildings: seat.buildings } : null;
            sound.completed(f.kind, f.e ? at(f.e) : null, owner, Object.assign({ civilization: f.civ, name: f.name }, f.detail));
        }
    }
    // The live overlays over the replay (b1032): the strategic layer -- army and base
    // flags, battle rings -- and each command's target marker as it is played. The
    // decision bubbles stay off (asp67): the list beside the stage reads them, and at
    // replay speed they would only flash past.
    anResimOverlays(rs) {
        const world = this.anDirectorWorld(rs), r = this.game.renderer;
        rs.saved = { strategic: this.strategicLayer, intent: this.intentLayer, marks: r ? r.intentMarks : null };
        rs.strategic = typeof StrategicLayer === 'function' ? new StrategicLayer(world) : null;
        rs.intent = typeof IntentLayer === 'function' ? new IntentLayer(world) : null;
        if (rs.intent) rs.intent._started = true;
        this.strategicLayer = rs.strategic;
        this.intentLayer = rs.intent;
        this._intentMarksOnly = true;
        if (r) r.intentMarks = () => (rs.intent && this.intentOn()) ? rs.intent.worldMarks() : null;
        this.startIntentOverlay(document.getElementById('anViewport'));
        rs.overlayTimer = setInterval(() => { if (rs.strategic) rs.strategic.poll(); if (rs.intent) rs.intent.poll(); }, 250);
    }
    anResimOverlaysOff(rs) {
        if (!rs || !rs.saved) return;
        clearInterval(rs.overlayTimer);
        this.stopIntentOverlay();
        this.strategicLayer = rs.saved.strategic;
        this.intentLayer = rs.saved.intent;
        if (this.game.renderer) this.game.renderer.intentMarks = rs.saved.marks;
        this._intentMarksOnly = false;
        rs.saved = null;
    }
    // The commands of the decisions played since the last frame, onto the intent layer.
    // A stretch played at once (a fast replay, a landing after a jump) shows each seat's
    // newest turn only.
    anResimIntents(rs, k) {
        const fed = rs.fedK == null ? -1 : rs.fedK;
        rs.fedK = k;
        if (!rs.intent || k <= fed || rs.seekTo != null) return;
        const a = this.analyzer, seats = (rs.world && rs.world.aiManager.aiPlayers) || [], last = new Map();
        rs.marks.slice(Math.max(fed + 1, k - 30), k + 1).forEach(m => {
            const rec = a.order[m.idx];
            if (rec && rec.playerId) last.set(rec.playerId, rec);
        });
        const now = Date.now();
        last.forEach((rec, id) => {
            const ai = seats.find(s => s.id === id);
            const calls = ((rec.assistant && rec.assistant.tool_calls) || [])
                .map(c => ({ name: c.function && c.function.name, args: c.function && c.function.arguments })).filter(c => c.name);
            if (ai && calls.length) rs.intent.add(ai, { toolCalls: calls, outcome: rec.harnessResult || '' }, now);
        });
    }
    // The controls are built once per run and then only updated, so a slider being
    // dragged is not rebuilt under the pointer.
    anResimHud(build = false) {
        const rs = this._anResim, hud = document.getElementById('anStageHud');
        if (!rs || !hud) return;
        const esc = s => this.escapeHtml(String(s == null ? '' : s));
        if (build || !document.getElementById('anResimTxt')) {
            hud.innerHTML = '<span class="an-chip is-on"' + (rs.checkpoint ? ' title="' + esc(t('an.resimCheckpoint', { b: rs.checkpoint.build })) + '"' : '') + '>'
                + esc(t('an.resimMode')) + (rs.checkpoint ? ' · ' + esc(t('an.resimRulesOf', { b: rs.checkpoint.build })) : '') + '</span>'
                + '<button id="anResimPlay" class="an-chip" onclick="game.ui.anResimToggle()"></button>'
                + '<select id="anResimSpeed" class="an-chip" onchange="game.ui.anResimSpeed(this.value)" aria-label="' + esc(t('an.resimSpeed')) + '">'
                + [1, 4, 16, 64].map(n => '<option value="' + n + '"' + (n === rs.speed ? ' selected' : '') + '>' + n + '×</option>').join('') + '</select>'
                // The auto camera works here too: it follows the decision being played.
                // No slider of its own: the timeline above the lists drives the replay.
                + '<button id="anResimAuto" data-an-auto-camera class="an-chip" onclick="game.ui.anToggleAutoCam()">' + esc(t('an.autoCam')) + '</button>'
                + '<span id="anResimTxt" class="an-cap-txt"></span>'
                + '<span id="anResimBar" class="an-resim-bar" hidden><i></i></span>'
                + '<button class="an-chip" onclick="game.ui.anResimStop()">' + esc(t('an.resimExit')) + '</button>';
        }
        // Steps are not seconds: a step is 50 ms of the rules' clock, and at normal speed 2
        // (b1020) a match second is 40 of them, so "/ 20" showed a 98-minute match as 197.
        // The world's own match clock where there is one, else its rate so far, else the
        // header's speed as js/resim.js reads it.
        const h = (this.analyzer && this.analyzer.header) || {};
        const perStep = rs.step > 0 && Number.isFinite(rs.matchMs) && rs.matchMs > 0 ? rs.matchMs / rs.step
            : 50 / (h.normalSimSpeed || h.wonderPace || (h.build >= 1020 ? 2 : 1));
        const clock = steps => {
            const sec = Math.floor((steps === rs.step && Number.isFinite(rs.matchMs) ? rs.matchMs : steps * perStep) / 1000);
            return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
        };
        const play = document.getElementById('anResimPlay');
        if (play) {
            play.textContent = rs.status === 'certified' ? '↺' : (rs.playing ? '❚❚' : '▶');
            play.setAttribute('aria-label', t(rs.status === 'certified' ? 'an.resimAgain' : rs.playing ? 'an.resimPause' : 'an.resimPlay'));
            play.disabled = rs.status === 'loading' || rs.status === 'failed' || rs.status === 'diverged';
        }
        const auto = document.getElementById('anResimAuto');
        if (auto && this.analyzer) {
            auto.classList.toggle('is-on', !!this.analyzer.autoCam);
            auto.setAttribute('aria-pressed', String(!!this.analyzer.autoCam));
        }
        const txt = document.getElementById('anResimTxt');
        if (txt) {
            const n = rs.inputsTotal || (rs.inputs ? rs.inputs.length : 0);
            txt.textContent = rs.seekTo != null && rs.status !== 'failed' && rs.status !== 'diverged'
                    ? t('an.resimSeeking', { t: clock(rs.progress != null ? rs.progress : rs.step), total: clock(rs.seekTo) })
                : rs.status === 'loading' && rs.loaded && rs.loaded.read < rs.loaded.files
                    ? t(rs.checkpoint ? 'an.resimFetching' : 'an.resimReading', { b: rs.checkpoint && rs.checkpoint.build, n: rs.loaded.read, m: rs.loaded.files })
                : rs.status === 'loading' ? t('an.resimLoading')
                : rs.status === 'failed' ? t('an.resimFailed', { e: rs.problem || '?' })
                : rs.status === 'diverged' ? t('an.resimDiverged', { t: clock(rs.divergedAt), s: rs.divergedAt, n: rs.divergedSeq })
                : rs.status === 'certified' ? t('an.resimCertified', { n })
                : t('an.resimStatus', { t: clock(rs.step), total: clock(rs.total), n: rs.checked, m: n });
            txt.classList.toggle('is-bad', rs.status === 'diverged' || rs.status === 'failed');
            // How far a jump lands at once: the worker's furthest keyframe.
            if (rs.status === 'running' && rs.seekTo == null && rs.indexed > rs.step + 2400)
                txt.textContent += ' · ' + t('an.resimIndexed', { t: clock(rs.indexed) });
        }
        // Every wait has a bar (asp67, 1 Nov): the files read, the match rebuilt from its
        // seed (no measure, so it runs), and a jump from where it began to where it goes.
        const bar = document.getElementById('anResimBar');
        if (bar) {
            const bad = rs.status === 'failed' || rs.status === 'diverged';
            let frac = null, busy = false;
            if (!bad && rs.status === 'loading') {
                if (rs.loaded && rs.loaded.read < rs.loaded.files) frac = rs.loaded.read / rs.loaded.files;
                else busy = true;
            } else if (!bad && rs.seekTo != null) {
                const from = rs.progressFrom != null ? rs.progressFrom : rs.step, at = rs.progress != null ? rs.progress : from;
                frac = rs.seekTo > from ? (at - from) / (rs.seekTo - from) : null;
                busy = frac == null;
            }
            bar.hidden = frac == null && !busy;
            bar.classList.toggle('is-busy', busy);
            bar.firstChild.style.width = frac == null ? '' : Math.round(100 * Math.max(0.02, Math.min(1, frac))) + '%';
        }
    }
    anSetMode(mode) {
        if (!this.analyzer) return;
        this.analyzer.mode = mode;
        this.resetChartCache();
        this.anRender();
    }

    anSetFilter(kind) { if (this.analyzer) { this.analyzer.filter = kind; this.anRender(); } }
    anSetSeat(id) {
        if (!this.analyzer) return;
        this.analyzer.seatFilter = (id === '*' || !id) ? null : id;
        // Picking is the menu's whole job, so it closes on the way out — including its
        // outside-click listener, which would otherwise sit armed for a stale menu.
        if (this._anSeatMenuAway) { document.removeEventListener('click', this._anSeatMenuAway); this._anSeatMenuAway = null; }
        if (this._anSeatMenuKeys) { document.removeEventListener('keydown', this._anSeatMenuKeys, true); this._anSeatMenuKeys = null; }
        this._anSeatMenuOpen = false;
        this.anRender();
    }
    // A deliberate jump takes over from playback rather than fighting it.
    // Focus follows the click, so arrows continue where the reader just was rather than
    // going back to panning the map.
    // While a re-simulation runs, choosing a decision -- in the list, on the timeline, by
    // stepping -- seeks the replay to the step it was played at; the panel then follows
    // the world there. Returns whether it did.
    anResimSeekEntry(i) {
        const a = this.analyzer, step = this._anResim ? this.anResimStepOf(i) : null;
        if (step == null || !a) return false;
        a.seek(i);
        this.anResimSeek(step);
        this.anRender();
        return true;
    }
    anSeek(i) {
        this.anStopPlay();
        if (this.anResimSeekEntry(i)) return;
        if (this.analyzer) { this.analyzer.seek(i); this.anRender(); }
        const list = document.getElementById('anList');
        if (list && list.focus) list.focus({ preventScroll: true });
    }
    anStep(d) {
        if (!this.analyzer) return;
        if (this._anResim) {
            const a = this.analyzer, before = a.cursor;
            a.step(d);
            const i = a.cursor;
            a.seek(before);
            if (this.anResimSeekEntry(i)) return;
        }
        this.analyzer.step(d); this.anRender();
    }

    // Free-text search over the turn list. Steps and playback both walk visible(),
    // so narrowing here narrows those too — which is the point: type "wonder", then
    // step through every turn that mentions it.
    anSetSearch(v) {
        if (!this.analyzer) return;
        const q = String(v || '').trim().toLowerCase();
        this._anSearchPending = q;
        clearTimeout(this._anSearchTimer);
        // One render per pause, not per keystroke. The list is every turn in the file —
        // 1116 of them in a real match, ~54ms to lay out — so a six-letter word cost six
        // full rebuilds and typing dragged behind the keys. The filtering itself is not
        // the expense (0.34ms a pass, warm); the rebuild is.
        this._anSearchTimer = setTimeout(() => {
            this._anSearchTimer = null;
            if (!this.analyzer || this.analyzer.textFilter === this._anSearchPending) return;
            this.analyzer.textFilter = this._anSearchPending;
            this.anRender();
        }, 120);
    }


    // One 24x24 box for every control icon, so a row of them cannot drift.
    anIcon(name) {
        const P = {
            prev: '<path d="M15 5l-7 7 7 7"/>',
            next: '<path d="M9 5l7 7-7 7"/>',
            chev: '<path d="M6 9.5l6 6 6-6"/>',
            play: '<path d="M8 5.2l11 6.8-11 6.8z" fill="currentColor" stroke="none"/>',
            pause: '<path d="M9 5h3.1v14H9zM16 5h3.1v14H16z" fill="currentColor" stroke="none"/>'
        };
        return '<svg class="an-svg" viewBox="0 0 24 24" aria-hidden="true" fill="none"'
            + ' stroke="currentColor" stroke-width="2.4" stroke-linecap="round"'
            + ' stroke-linejoin="round">' + (P[name] || '') + '</svg>';
    }

    // The seat menu. Open state lives on the instance rather than in the DOM because
    // the whole bar is rebuilt on every render — including once a second while playing
    // — and a class set on the old node would vanish with it.
    anSeatMenuToggle(ev) {
        if (ev) ev.stopPropagation();
        // Closing goes through the same door as every other close, so the outside-click
        // and key listeners come down rather than staying armed for a menu that is gone.
        if (this._anSeatMenuOpen) { this.anSeatMenuClose(); return; }
        this._anSeatMenuOpen = true;
        this.anRender();
        if (this._anSeatMenuOpen) {
            // Close on the next click anywhere else. Bound per opening and removed on
            // close, so it never accumulates.
            this._anSeatMenuAway = () => this.anSeatMenuClose();
            setTimeout(() => document.addEventListener('click', this._anSeatMenuAway, { once: true }), 0);
            // On the document, not on the bar: the filter bar sits outside .an-lower,
            // so the analyzer's own arrow handler never sees these keys — and without
            // this the arrows would fall through to the renderer and pan the camera
            // while the reader is choosing a seat.
            this._anSeatMenuKeys = (ev) => {
                const k = String(ev.key || '').toLowerCase();
                const opts = [...document.querySelectorAll('#analyzeScreen .an-seat-opt')];
                if (!opts.length) return;
                if (k === 'escape') {
                    ev.preventDefault(); ev.stopPropagation();
                    const btn = document.querySelector('#analyzeScreen .an-seat-btn');
                    this.anSeatMenuClose();
                    if (btn) btn.focus();
                    return;
                }
                if (k === 'arrowdown' || k === 'arrowup' || k === 'home' || k === 'end') {
                    ev.preventDefault(); ev.stopPropagation();
                    const at = opts.indexOf(document.activeElement);
                    let to;
                    if (k === 'home') to = 0;
                    else if (k === 'end') to = opts.length - 1;
                    else if (at < 0) to = 0;
                    else to = (at + (k === 'arrowdown' ? 1 : -1) + opts.length) % opts.length;
                    if (opts[to]) opts[to].focus();
                } else if (k === 'arrowleft' || k === 'arrowright') {
                    // Swallowed rather than acted on: stepping the transcript under an
                    // open menu moves the very thing being chosen for.
                    ev.preventDefault(); ev.stopPropagation();
                }
            };
            document.addEventListener('keydown', this._anSeatMenuKeys, true);
            const first = document.querySelector('#analyzeScreen .an-seat-opt.is-on')
                || document.querySelector('#analyzeScreen .an-seat-opt');
            if (first) first.focus();
        }
    }
    anSeatMenuClose() {
        if (this._anSeatMenuAway) { document.removeEventListener('click', this._anSeatMenuAway); this._anSeatMenuAway = null; }
        if (this._anSeatMenuKeys) { document.removeEventListener('keydown', this._anSeatMenuKeys, true); this._anSeatMenuKeys = null; }
        if (!this._anSeatMenuOpen) return;
        this._anSeatMenuOpen = false;
        this.anRender();
    }

    // A moment picked on the chart or a chapter: in a re-simulation, the replay goes there
    // too (b1032) -- it used to move only the list, and the next frame took it back.
    anJumpSec(sec) {
        this.anStopPlay();
        if (!this.analyzer) return;
        this.analyzer.seekSeconds(sec);
        if (!this.anResimSeekEntry(this.analyzer.cursor)) this.anRender();
    }

    // An event picked in the list (b1147, issue #4). The list names when things happened;
    // the decisions are when the seats were asked, and the last one before an event can be
    // a minute earlier: "35:13 wonder lost" opened the decision at 34:31, whose header still
    // read "wonder holds -- 9:40 to win". In a replay the world goes to the event's own
    // second. In the snapshots the panel says what it shows, offers the next decision, and
    // offers the replay from the event where there is one.
    // In a replay it lands EVENT_LEAD seconds early, so the event is seen happening: a
    // chronicle stamps a building lost after it fell, and at 35:14 the Akropolis was gone.
    anJumpEvent(sec) {
        this.anStopPlay();
        const a = this.analyzer;
        if (!a) return;
        const step = this._anResim ? this.anResimStepAtSec(Math.max(0, sec - UIManager.EVENT_LEAD)) : null;
        if (step != null) { this._anEvent = null; this.anResimSeek(step); return; }
        a.seekSeconds(sec);
        const ev = this._anEvent = { t: sec, cursor: a.cursor, playable: false };
        this.anRender();
        this.anResimCheck().then(why => {
            if (this._anEvent !== ev || typeof why === 'string') return;
            ev.playable = true;
            this.anRender();
        });
    }
    async anPlayEvent() {
        const ev = this._anEvent, a = this.analyzer;
        if (!ev || !a) return;
        this._anEvent = null;
        await this.anResimStart(this.anResimStepAtSec(Math.max(0, ev.t - UIManager.EVENT_LEAD), a) || 0);
    }
    static get EVENT_LEAD() { return 5; }
    // The step at a match second, from the recorded inputs: each "observe" input is the
    // step at which a seat was asked, and that turn's state carries the match second it
    // was asked at -- an exact pair, where a decision's batch landed later than its state
    // said. Between two pairs the clock runs evenly; past the last, at the header's speed.
    anResimStepAtSec(sec, a = this.analyzer) {
        if (!a || !a.inputs || !a.inputs.length) return null;
        if (!a._timeMap || a._timeMap.inputs !== a.inputs) {
            const at = UIManager.askIndex(a.order);
            const pairs = UIManager.timePairs(a.inputs.filter(x => x.kind === 'observe')
                .map(x => [a.order[at.get(x.playerId + '#' + x.turnCount)]?._sec, x.step]).filter(([s]) => Number.isFinite(s)));
            a._timeMap = { inputs: a.inputs, pairs };
        }
        const P = a._timeMap.pairs, h = a.header || {};
        const perSec = 1000 / (50 / (h.normalSimSpeed || h.wonderPace || (h.build >= 1020 ? 2 : 1)));
        if (!P.length) return Math.round(sec * perSec);
        let i = -1;
        for (let k = 0; k < P.length && P[k][0] <= sec; k++) i = k;
        if (i < 0) return Math.max(0, Math.round(P[0][1] - (P[0][0] - sec) * perSec));
        const [s0, t0] = P[i], next = P.slice(i + 1).find(p => p[0] > s0);
        const step = next ? t0 + (sec - s0) * (next[1] - t0) / (next[0] - s0) : t0 + (sec - s0) * perSec;
        return Math.max(0, Math.round(step));
    }
    // Which match second belongs to which step, from the seats' observations: [second, step],
    // in step order, the seconds never going back.
    //
    // A seat's observation is joined to its transcript record by the number of the ask
    // (askIndex). Until build 1414 it was the number of the turn, and a seat that lost turns
    // has fewer records than observations, so from the first loss on its marks claimed a
    // later second for an earlier step, by a round for every turn it lost. A recording that
    // does not note its losses still does. A harness seat that sat out ten
    // rounds was twenty minutes ahead of itself, and a jump to an event stopped at its
    // first false mark, that far before the event (asp67, 22 November 2026: "sometimes 20
    // or more minutes before the action"). So a mark is kept only if nothing after it
    // claims an earlier second, and of several at one step the earliest: time does not
    // run backwards, and whoever says otherwise has miscounted.
    static timePairs(pairs) {
        const sorted = pairs.slice().sort((p, q) => p[1] - q[1] || q[0] - p[0]), kept = [];
        let least = Infinity, step = null;
        for (let i = sorted.length - 1; i >= 0; i--) {
            const [sec, at] = sorted[i];
            if (sec > least || (at === step && sec >= least)) continue;
            kept.push(sorted[i]); least = sec; step = at;
        }
        return kept.reverse();
    }
    // The note over the decision panel after a jump to an event the snapshots cannot show
    // at its own second.
    anEventNoteHtml(r) {
        const ev = this._anEvent, a = this.analyzer;
        if (!ev || !r || !a || this._anResim || a.cursor !== ev.cursor || !(r._sec < ev.t - 1)) return '';
        const esc = s => this.escapeHtml(String(s == null ? '' : s));
        const mmss = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
        const vis = a.visible();
        const nextRec = vis.find(x => !x.type && x._sec >= ev.t);
        const next = nextRec ? a.order.indexOf(nextRec) : -1;
        return '<div class="an-ev-note" role="note">' + esc(t('an.evNote', { t: mmss(ev.t), d: mmss(r._sec) }))
            + (next >= 0 ? ' <button type="button" class="an-chip" onclick="game.ui.anSeek(' + next + ')">' + esc(t('an.evNext', { d: mmss(nextRec._sec) })) + '</button>' : '')
            + (ev.playable ? ' <button type="button" class="an-chip" onclick="game.ui.anPlayEvent()">' + esc(t('an.evPlay')) + '</button>' : '')
            + '</div>';
    }

    // A click on the plot becomes a moment. The SVG is a fixed 900x300 viewBox stretched
    // to whatever width the pane has, so the pixel is converted back through the same
    // margins the renderer used — otherwise the playhead lands where the reader did not
    // point, which is worse than not being clickable at all.
    anChartClick(ev) {
        const a = this.analyzer; if (!a || !a.timeline) return;
        const host = document.getElementById('anChartMain');
        const svg = host && host.querySelector('svg');
        if (!svg) return;
        const r = svg.getBoundingClientRect();
        if (!r.width) return;
        const ML = 62, MR = 14, W = 900;
        const vx = ((ev.clientX - r.left) / r.width) * W;
        const frac = Math.max(0, Math.min(1, (vx - ML) / (W - ML - MR)));
        const samples = a.timeline.samples || [];
        const tMax = samples.length ? (samples[samples.length - 1].t || 1) : a.durationSec();
        const sec = Math.round(frac * tMax);
        // In a replay the world goes to the second clicked, not to the decision before it.
        const step = this._anResim ? this.anResimStepAtSec(sec) : null;
        if (step != null) { this.anResimSeek(step); return; }
        a.seekSeconds(sec);
        if (!this.anResimSeekEntry(a.cursor)) this.anRender();
    }


    // Arrow keys belong to whatever the reader is pointing at. The renderer binds keydown
    // on DOCUMENT — which is right for a game where the map is the only thing there — so
    // in the analyzer the camera panned no matter where focus was, and pressing Down in
    // the turn list scrolled the map instead of the list. Worse, it did BOTH at once.
    //
    // Fixed by owning the keys in the lower deck rather than by touching the engine: a
    // CAPTURE listener on the reading half sees the event before it can bubble to
    // document, acts on it, and stops it there. Focus in the stage is untouched, so the
    // map keeps the full arena camera.
    anBindKeys() {
        const lower = document.querySelector('#analyzeScreen .an-lower');
        if (!lower || this._anKeysBound) return;
        this._anKeysBound = true;
        lower.addEventListener('keydown', (ev) => {
            const k = String(ev.key || '').toLowerCase();
            const arrows = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
            // An open seat menu owns the keyboard — but it is not bound HERE. The filter
            // bar sits outside .an-lower, so this listener never sees the menu's keys at
            // all; the real handling is a document-level one armed while it is open (see
            // anSeatMenuToggle). This is only the guard: never step the transcript underneath
            // an open menu, since that moves the very thing being chosen for.
            if (this._anSeatMenuOpen) return;
            if (arrows.indexOf(k) === -1) return;
            // Typing in a control is not navigating: a select needs its own arrows.
            const tag = (ev.target && ev.target.tagName) || '';
            if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
            ev.preventDefault();
            ev.stopPropagation();   // ...and never reaches the renderer's document handler
            // A key already held when focus moved in would otherwise pan forever, since
            // its keyup is about to be swallowed too.
            const r = this.game.renderer;
            if (r && r.keysPressed) arrows.forEach(a2 => { r.keysPressed[a2] = false; });
            if (k === 'arrowdown' || k === 'arrowright') this.anStep(1);
            else this.anStep(-1);
        }, true);
    }
    anRender() {
        const a = this.analyzer;
        const body = document.getElementById('anBody');
        const empty = document.getElementById('anEmpty');
        const meta = document.getElementById('anMeta');
        if (!body || !empty) return;
        const has = !!(a && a.order && a.order.length);
        this.anRenderWorkspaceTools(has);
        body.style.display = has ? '' : 'none';
        empty.style.display = has ? 'none' : '';
        if (meta) meta.innerHTML = '';
        if (!has) {
            // A file with a header but no turns is a match that recorded nothing, not a
            // broken file — say which it is rather than showing empty furniture.
            if (meta && a && a.fileName) meta.textContent = t('an.noTurns', { f: a.fileName, e: a.parseErrors });
            return;
        }
        const esc = s => this.escapeHtml(String(s == null ? '' : s));
        const mmss = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
        const st = a.stats();
        const h = a.header || {};

        const bits = [esc(a.fileName || ''), t('an.turns', { n: st.total })];
        if (st.markers) bits.push(t('an.missed', { n: st.markers }));
        if (h.mapSeed) bits.push('seed ' + esc(h.mapSeed));
        if (h.difficulty) bits.push(esc(h.difficulty));
        if (h.turnBased != null) bits.push(h.turnBased ? t('an.turnBased') : t('an.realTime'));
        if (h.turnBased && h.lockstepSliceMs) bits.push(esc(t('lu.lockstep', { n: h.lockstepSliceMs / 1000 })));
        if (h.simSpeed) bits.push(this.simSpeedLabel(h.simSpeed) + '×');
        if (h.promptVersion) bits.push(esc(h.promptVersion));
        const build = h.build || (a.results && a.results.build);
        if (build) bits.push('build ' + esc(build));
        // A human played in a Campaign match, so it is never a record of models alone.
        if (h.mode === 'campaign') bits.push('<b>' + esc(t('an.campaignMode')) + '</b>');
        // The seats' conditions ids, as the results screen showed them. A file from before
        // contracts were recorded says so rather than showing nothing.
        if (typeof WarConditions !== 'undefined' && h.schema) {
            const ids = a.contract ? [...new Set((a.contract.seats || []).map(s => WarConditions.id(WarConditions.seat(h, a.contract, s.playerId)) || '—'))] : [];
            bits.push(esc(t('sum.condId', { id: ids.length ? ids.join(' / ') : t('sum.condNone') })));
        }
        if (st.interventions) bits.push(esc(t('an.interventions', { n: st.interventions })));
        if (st.adaptations) bits.push(esc(t('an.adaptations', { n: st.adaptations })));
        bits.push(mmss(st.duration));
        if (st.parseErrors) bits.push(t('an.parseErrors', { n: st.parseErrors }));
        // An interrupted match has turns but no tail. Better to say so than to leave a
        // reader wondering why there is no graph.
        if (!a.results || !a.timeline) bits.push(t('an.partial'));
        if (meta) meta.innerHTML = bits.join(' · ');

        const cur = a.current();
        this.anRenderWonder(cur);

        const chartBox = document.getElementById('anChartBox');
        if (a.timeline) {
            chartBox.style.display = '';
            this.renderSummaryChart({
                timeline: a.timeline, players: a.chartPlayers(), mode: a.mode,
                el: this.AN_EL(), sigKey: 'an', playheadSeconds: cur ? cur._sec : null
            });
        } else {
            chartBox.style.display = 'none';
        }

        const F = [['all', t('an.fAll')], ['battles', t('an.fBattles')],
                   ['rejected', t('an.fRejected')], ['planned', t('an.fPlanned')],
                   ['missed', t('an.fMissed')]];
        let bar = F.map(function (kv) {
            return '<button class="an-chip' + (a.filter === kv[0] ? ' is-on' : '')
                + '" onclick="game.ui.anSetFilter(\'' + kv[0] + '\')">' + esc(kv[1]) + '</button>';
        }).join('');
        // The seat picker carries each seat's BADGE, not just its name. A native
        // <select> cannot hold one — options take text only — so two seats running the
        // same model read as one row repeated, and picking between them was guesswork.
        // The badge is the same mark the board and every other panel use, so the choice
        // is made on the thing the reader is already tracking rather than on a name.
        const seatRows = [...a.seats.values()].sort((x, y) => (x.seat || 0) - (y.seat || 0));
        const seatLabel = sm => esc(sm.name || sm.model || this.anCivName(sm.civ));
        const sel = (a.seatFilter && a.seatFilter !== '*') ? a.seats.get(a.seatFilter) : null;
        const face = sel
            ? this.teamDotHtml(sel.seat, 8) + '<span class="an-seat-label">' + seatLabel(sel) + '</span>'
            // No badge on 'All seats': it is the ABSENCE of a seat choice, and a row of
            // every mark reads as one seat that somehow owns all four.
            : '<span class="an-seat-label">' + esc(t('an.allSeats')) + '</span>';
        let menu = '<button type="button" role="option" aria-selected="' + (!sel)
            + '" class="an-seat-opt' + (sel ? '' : ' is-on')
            + '" onclick="game.ui.anSetSeat(\'*\')">'
            + '<span class="an-seat-label">' + esc(t('an.allSeats')) + '</span></button>';
        menu += seatRows.map(sm => {
            const on = a.seatFilter === sm.id;
            return '<button type="button" role="option" aria-selected="' + on
                + '" class="an-seat-opt' + (on ? ' is-on' : '')
                + '" onclick="game.ui.anSetSeat(' + this.jsArg(sm.id) + ')">'
                + this.teamDotHtml(sm.seat, 8)
                + '<span class="an-seat-label">' + seatLabel(sm) + '</span>'
                // The civ is what tells two seats on one model apart on the board.
                + '<i class="an-seat-civ">' + esc(this.anCivName(sm.civ)) + '</i></button>';
        }).join('');
        bar += '<span class="an-seat' + (this._anSeatMenuOpen ? ' is-open' : '') + '">'
            + '<button type="button" class="an-seat-btn" aria-haspopup="listbox"'
            + ' aria-expanded="' + (!!this._anSeatMenuOpen) + '"'
            + ' onclick="game.ui.anSeatMenuToggle(event)">'
            + face + this.anIcon('chev') + '</button>'
            + '<span class="an-seat-menu" role="listbox">' + menu + '</span></span>';
        const playing = !!this._anPlayTimer;
        // Icons, not glyphs: ‹ ▶ › are three different type designs and measured 19.7 /
        // 25.7 / 19.7px wide, so the row of them sat unequal and a pixel off the picker.
        // Drawn shapes in equal square buttons line up because they are the same box.
        bar += '<span class="an-nav">'
            + '<button class="an-chip an-ico" title="' + esc(t('an.prevStep'))
            + '" aria-label="' + esc(t('an.prevStep')) + '" onclick="game.ui.anStep(-1)">'
            + this.anIcon('prev') + '</button>'
            + '<button class="an-chip an-ico' + (playing ? ' is-on' : '') + '" title="'
            + esc(playing ? t('an.pause') : t('view.playRate', { n: this.viewPreferences().rate })) + '" aria-label="'
            + esc(playing ? t('an.pause') : t('view.playRate', { n: this.viewPreferences().rate })) + '" onclick="game.ui.anTogglePlay()">'
            + this.anIcon(playing ? 'pause' : 'play') + '</button>'
            + '<button class="an-chip an-ico" title="' + esc(t('an.nextStep'))
            + '" aria-label="' + esc(t('an.nextStep')) + '" onclick="game.ui.anStep(1)">'
            + this.anIcon('next') + '</button></span>';
        // Search, next to the step buttons and behaving like the arena's log search:
        // it narrows the list the steppers walk, so typing and then stepping moves
        // between matches. Rebuilt with the bar each render, so the value and the
        // caret are restored below rather than trusted to survive.
        const q = a.textFilter || '';
        // Search and its match count are ONE group, so a narrow panel wraps them
        // together. Loose in the bar the count orphaned onto a row of its own, reading
        // like a stray number with nothing to do with the box above it.
        bar += '<span class="an-find">'
            + '<input id="anSearch" class="an-search" type="search" autocomplete="off"'
            + ' value="' + esc(q) + '"'
            + ' data-i18n-ph="log.search" placeholder="' + esc(t('log.search')) + '"'
            + ' oninput="game.ui.anSetSearch(this.value)">'
            + (q ? '<span class="an-count">' + a.visible().length + '/' + a.order.length + '</span>' : '')
            + '</span>';
        // Focus and caret first, because setting innerHTML destroyed the input the
        // reader is typing into. Without this every keystroke lost focus after one
        // character — the search would look broken while working perfectly.
        const prevBox = document.getElementById('anSearch');
        const hadFocus = prevBox && document.activeElement === prevBox;
        const caret = hadFocus ? prevBox.selectionStart : null;
        document.getElementById('anFilters').innerHTML = bar;
        if (hadFocus) {
            const box = document.getElementById('anSearch');
            if (box) { box.focus(); try { box.setSelectionRange(caret, caret); } catch (e) {} }
        }

        const vis = a.visible();
        const rows = vis.map(r => {
            const i = a.order.indexOf(r);
            const sm = a.seats.get(r.playerId) || {};
            const on = r === cur ? ' is-cur' : '';
            if (r.type === 'round_missed') {
                return '<div class="an-row is-missed' + on + '" onclick="game.ui.anSeek(' + i + ')">'
                    + '<span class="an-t">' + esc(mmss(r._sec)) + '</span>'
                    + this.teamDotHtml(sm.seat, 8)
                    + '<span class="an-act">⏱ ' + esc(t('an.rowMissed')) + '</span></div>';
            }
            // A closing statement has no "parsed", so the ordinary label read it as
            // (malformed) — which is the one thing it is not. Its own row, like a missed
            // round: this is not a move and must not be dressed as one.
            if (r.type === 'final_word') {
                return '<div class="an-row is-final' + on + '" onclick="game.ui.anSeek(' + i + ')">'
                    + '<span class="an-t">' + esc(mmss(r._sec)) + '</span>'
                    + this.teamDotHtml(sm.seat, 8)
                    + '<span class="an-act">\uD83D\uDCAC ' + esc(t('an.rowFinal')) + '</span></div>';
            }
            // A batched turn is labelled by its first command with a count beside it —
            // three rows all reading "train unit" would say less than one saying +2.
            const cmds = a.commandsOf ? a.commandsOf(r) : [];
            const act = cmds.length ? cmds[0].action : (r.parsed && r.parsed.action);
            const more = cmds.length > 1 ? cmds.length - 1 : 0;
            const bad = a.hasError(r);
            // A turn with no game command is named for what it was -- a plan save, a
            // reply with no tool call, an empty reply -- and only a genuinely broken
            // one is still called malformed.
            const label = typeof act === 'string' ? act.replace(/_/g, ' ') : this.anTurnKindLabel(a.turnKind(r));
            const fight = !!(r.state && r.state.battles && r.state.battles.length);
            return '<div class="an-row' + on + (bad ? ' is-bad' : '') + '" onclick="game.ui.anSeek(' + i + ')">'
                + '<span class="an-t">' + esc(mmss(r._sec)) + '</span>'
                + this.teamDotHtml(sm.seat, 8)
                + '<span class="an-act">' + esc(label) + '</span>'
                + (more ? '<span class="an-more" title="' + esc(t('an.plusMore', { n: more })) + '">+' + more + '</span>' : '')
                + (fight ? '<span class="an-flag">⚔️</span>' : '')
                + (r._planNew ? '<span class="an-flag">🪶</span>' : '')
                + (bad ? '<span class="an-flag">✕</span>' : '') + '</div>';
        }).join('');
        document.getElementById('anList').innerHTML = rows
            || '<div class="an-none">' + esc(t('an.noneMatch')) + '</div>';
        const curEl = document.querySelector('#anList .is-cur');
        if (curEl && curEl.scrollIntoView) curEl.scrollIntoView({ block: 'nearest' });

        document.getElementById('anDetail').innerHTML = this.anDetailHtml(cur);
        this.anBindDetail();

        // The board, plus a caption naming whose view it is. A single seat is what that
        // model could see; the union is an overview no player ever had. Those are
        // different claims and the label says which is on screen.
        // The stage: the engine's own canvas, showing this moment.
        this.anMountStage();
        // A re-simulation belongs to the file it was started on; a new file ends it.
        if (this._anResim && this._anResim.inputs !== a.inputs) this.anResimStop(false);
        if (this._anResim) this.anResimHud();
        else this.anBuildStage(cur);
        const hud = document.getElementById('anStageHud');
        if (hud && !this._anResim) {
            const sn = a.seats.get(cur && cur.playerId) || {};
            hud.innerHTML = '<button class="an-chip' + (a.union ? ' is-on' : '')
                + '" onclick="game.ui.anToggleUnion()">' + esc(t('an.union')) + '</button>'
                + '<button data-an-auto-camera aria-pressed="' + !!a.autoCam + '" class="an-chip' + (a.autoCam ? ' is-on' : '')
                + '" onclick="game.ui.anToggleAutoCam()">' + esc(t('an.autoCam')) + '</button>'
                + '<span class="an-cap-txt">' + esc(a.union ? t('an.viewAll')
                    : t('an.viewSeat', { s: sn.name || sn.model || sn.civ || '?' })) + '</span>'
                + (a.inputs && a.inputs.length ? '<button id="anResimBtn" class="an-chip" onclick="game.ui.anResimStart()" title="'
                    + esc(t('an.resimTip')) + '">' + esc(t('an.resim')) + '</button>' : '');
            if (a.inputs && a.inputs.length) this.anResimOffer();
        }

        // The events: highlights by default, or fights, buildings, all (b1146); the seat
        // filter applies here too.
        const f = this._anChFilter || 'key';
        const shown = a.chapters.filter(c => this.anChapterShown(c, f));
        const chips = a.chapters.length ? '<div class="an-ch-filters" role="group">' + ['key', 'fights', 'buildings', 'all'].map(k =>
            '<button type="button" class="an-chip' + (k === f ? ' is-on' : '') + '" aria-pressed="' + (k === f) + '" onclick="game.ui.anSetChFilter(\'' + k + '\')"'
            + (k === 'key' ? ' title="' + esc(t('an.chKeyTip')) + '"' : '') + '>'
            + esc(t('an.ch_' + k)) + ' <span class="an-ch-n">' + a.chapters.filter(c => this.anChapterShown(c, k)).length + '</span></button>').join('') + '</div>' : '';
        const ch = shown.map(c => '<button class="an-chapter an-ch-' + esc(c.kind) + '" onclick="game.ui.anJumpEvent(' + Number(c.t) + ')">'
            + '<span class="an-t">' + esc(mmss(c.t)) + '</span>' + esc(c.icon) + ' <span class="an-ch-txt">' + this.anChapterHtml(c) + '</span>'
            + '</button>').join('') || (a.chapters.length ? '<div class="an-none">' + esc(t('an.noneMatch')) + '</div>' : '');
        const link = this.anMomentLink();
        const tools = '<div class="an-ch-tools">'
            + (link ? '<button type="button" class="an-chip" onclick="game.ui.anCopyLink()" title="' + esc(t('an.copyLinkTip')) + '">' + esc(t('an.copyLink')) + '</button>' : '')
            + (ch ? '<label class="an-ch-offset" title="' + esc(t('an.chOffsetTip')) + '">' + esc(t('an.chOffset')) + ' <input type="number" id="anChapterOffset" step="1" value="'
                + esc(this._anChapterOffset || 0) + '" onchange="game.ui._anChapterOffset=this.value"></label>'
                + '<button type="button" class="an-chip" onclick="game.ui.anCopyChapters()" title="' + esc(t('an.copyChaptersTip')) + '">' + esc(t('an.copyChapters')) + '</button>' : '')
            + '</div>';
        document.getElementById('anChapters').innerHTML = this.anTaleHtml()
            + (a.chapters.length ? '<div class="an-ch-title">' + esc(t('an.chapters')) + '</div>' + tools + chips + ch : (link ? tools : ''));
    }

    // ---- the stage: the real engine, showing a finished match -----------------
    // Not a second renderer and not a flat substitute. The engine's canvas is MOVED
    // here and moved back on the way out, so the analyzer inherits the arena's camera
    // wholesale — pan, rotate, zoom, edge-scroll — because the renderer binds those to
    // its own canvas rather than depending on the game loop. A 2D board stood here
    // first and told you nothing: positions without terrain, scale or elevation are
    // numbers, not a situation.

    // The arena's viewer binds this on its own scroll body; the analyzer reuses
    // tvTurnHtml but never wired the other half, so a State section here opened onto an
    // empty <pre> for every transcript ever loaded -- a panel that looks broken rather
    // than one with nothing to say.
    //
    // 'toggle' does not bubble, hence capture. No mirroring pass: the analyzer shows one
    // turn at a time, so there is exactly one section of each kind on screen. Bound once
    // -- #anDetail outlives the innerHTML rewrite anRender does on every step.
    anBindDetail() {
        const box = document.getElementById('anDetail');
        if (!box || box._anBound) return;
        box.addEventListener('toggle', (ev) => {
            const d = ev.target;
            if (d && d.classList && d.classList.contains('tv-state') && d.open) this.tvFillState(d);
        }, true);
        box._anBound = true;
    }

    anMountStage() {
        const cv = document.getElementById('gameCanvas');
        const host = document.getElementById('anViewport');
        if (!cv || !host) return;
        if (cv.parentElement !== host) {
            // Remember where it came from so the arena gets it back in the same slot.
            if (!this._anCanvasHome) {
                this._anCanvasHome = { parent: cv.parentElement, next: cv.nextSibling };
            }
            host.appendChild(cv);
            this._anPrevSpectator = this.game.spectatorMode;
        }
        // Spectator input: no orders to give in a recording.
        this.game.spectatorMode = true;
        this.game.renderer.replayMode = true;
        if(this.game.renderer.cancelPointerGesture) this.game.renderer.cancelPointerGesture();
        this.renderCameraControls();
        if (this.game.renderer && this.game.renderer.onWindowResize) this.game.renderer.onWindowResize();
        this.anBindPick();
        this.anBindKeys();
    }

    anUnmountStage() {
        if (typeof WarIdentity !== 'undefined') WarIdentity.use(null);   // back to the live match's seats
        const cv = document.getElementById('gameCanvas');
        const home = this._anCanvasHome;
        if (cv && home && home.parent) {
            home.parent.insertBefore(cv, home.next || null);
            this._anCanvasHome = null;
        }
        if (this._anPrevSpectator !== undefined) {
            this.game.spectatorMode = this._anPrevSpectator;
            this._anPrevSpectator = undefined;
            if(this.game.renderer.cancelPointerGesture) this.game.renderer.cancelPointerGesture();
            this.renderCameraControls();
        }
        // The arena builds its own fog at match start, but leaving ours installed
        // means a stale grid is on screen for the first frames of the next match.
        if (this.game.fogOfWar === this._anFog) this.game.fogOfWar = null;
        // Drop the cache as well. The guard in anApplyFog handles a manager that was
        // destroyed behind our back, but keeping no reference at all past the close is
        // what stops that situation existing: the next open builds a fresh one, which
        // costs a Float32Array and two canvases once per open and removes a whole class
        // of stale-object bug in exchange.
        this._anFog = null;
        const r = this.game.renderer;
        if (r) {
            r.replayMode = false;
            this._anPicked = null;
            this.game.selectedBuilding = null;
            if (r.clearScene) r.clearScene();
            if (r.onWindowResize) r.onWindowResize();
        }
    }


    // Click to inspect, as in the arena. input.js cannot serve this: it returns early on
    // spectatorMode, and its picker filters to owner 'player', which nothing in a
    // recorded match is. So the analyzer picks for itself — any owner, nearest first,
    // units before buildings because a unit standing on a plinth is the smaller target.
    //
    // Bound on the viewport rather than the canvas so the renderer keeps its own drag
    // handling untouched, and ignored after a drag so panning never selects.
    anBindPick() {
        const host = document.getElementById('anViewport');
        if (!host || this._anPickBound) return;
        this._anPickBound = true;
        let downAt = null;
        host.addEventListener('mousedown', (e) => {
            downAt = e.target.closest('.camera-controls') ? null : { x: e.clientX, y: e.clientY };
        }, true);
        host.addEventListener('mouseup', (e) => {
            if (!downAt) return;
            const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
            downAt = null;
            if (moved > 4 || e.button !== 0 || e.target.closest('.camera-controls')) return;   // that was a pan, not a pick
            this.anPickAt(e.clientX, e.clientY);
        }, true);
    }

    anPickAt(cx, cy) {
        const r = this.game.renderer;
        if (!r || !r.getWorldPositionFromScreen) return;
        const w = r.getWorldPositionFromScreen(cx, cy);
        if (!w) return;
        // Aim in PIXELS, not world units. Both hit tests below measure in world
        // units, which means the target shrinks on screen every time you zoom out --
        // and the analyzer opens on the whole island. On a tablet's stage that is 1.8
        // world units per pixel, so a unit's entire click radius came to about a pixel
        // and a half. A mouse on a tall desktop stage could just about land it, which
        // is why this looked like it worked; a fingertip never could, and picking was
        // the one gesture that did not survive the move to touch.
        //
        // Converted at the current zoom, so the tolerance is the same distance on
        // screen wherever the camera is. Never tighter than the old numbers.
        const perPx = (2 * r._halfH) / ((r.canvas && r.canvas.clientHeight) || r.H || 1);
        const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        const grab = (coarse ? 22 : 11) * perPx;      // a fingertip is not a cursor
        const u = r.pickUnitAt ? r.pickUnitAt(w.x, w.z, null, grab) : null;
        let pick = u, kind = 'unit';
        if (!pick && r.getBuildingsAtPosition) {
            const bs = r.getBuildingsAtPosition(w.x, w.z, Math.max(7, grab));
            pick = bs && bs[0]; kind = 'building';
        }
        r.deselectAll && r.deselectAll();
        this.game.selectedBuilding = null;
        if (!pick) { this._anPicked = null; this.anRenderPick(); return; }
        if (kind === 'unit' && r.selectUnit) r.selectUnit(pick);
        else { pick.selected = true; this.game.selectedBuilding = pick; }
        this._anPicked = { kind, ent: pick };
        this.anRenderPick();
    }


    // Age and civ ids are protocol values in the transcript; a human reading it wants
    // words. t('age.x') carries a leading glyph for the HUD, which these compact chips
    // have no room for, so it is stripped the way the results chart already does.

    // Split an '🍖 Food' style label into its icon and its word. Both already live
    // in i18n for every resource, the population and each age — the HUD prints them
    // whole — so the analyzer takes its icons from there rather than keeping a second
    // copy that can drift. The icon must be a PICTOGRAPH: a language whose label has no
    // icon would otherwise donate its first word as one ('Âge' for the French age).
    anSplitLabel(key) {
        if (typeof hasI18n !== 'function' || !hasI18n(getUiLang(), key)) return { icon: '', text: '' };
        const raw = String(t(key)).trim();
        const m = raw.match(/^(\p{Extended_Pictographic}[\p{Extended_Pictographic}\uFE0F\u200D]*)\s+([\s\S]+)$/u);
        return m ? { icon: m[1], text: m[2] } : { icon: '', text: raw };
    }
    anAgeName(id) {
        // hasI18n, not a truthiness check on t(): a missing key comes BACK as the key
        // itself, so `t(k) || id` would have shown "age.zzz" and looked deliberate.
        if (!id) return '';
        if (typeof hasI18n !== 'function' || !hasI18n(getUiLang(), 'age.' + id)) return String(id);
        return String(t('age.' + id)).trim().replace(/^\S+\s+/, '') || String(id);
    }

    anCivName(id) {
        if (!id) return '';
        // getCivilization falls back to a generic civ named "Völker" for an id it does
        // not know, so trusting its return would print a plausible civilization for a
        // typo or a transcript from a future build. Check the table itself first.
        const known = (typeof CIVILIZATIONS === 'object' && CIVILIZATIONS) ? !!CIVILIZATIONS[id] : false;
        if (!known) return String(id);
        const civ = getCivilization(id);
        return (civ && civ.name) ? tg(civ.name) : String(id);
    }

    // The wonder clock, in the header, because it is the one number that decides the
    // match and it appeared nowhere on this screen. Hidden until a wonder exists, so it
    // never takes up space claiming nothing.
    anRenderWonder(rec) {
        const box = document.getElementById('anWonder');
        if (!box) return;
        const a = this.analyzer;
        // Every seat's Wonder, closest to winning first (b1101): two once counted down 17 s
        // apart and the header named only the first seat it came to.
        const all = (a && rec) ? a.wonderStatuses(rec) : [];
        if (!all.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
        const esc = x => this.escapeHtml(String(x == null ? '' : x));
        const mmss = n => Math.floor(n / 60) + ':' + String(Math.round(n % 60)).padStart(2, '0');
        let cls = '';
        const parts = all.map((w, i) => {
            const who = (w.owner && (w.owner.name || w.owner.model)) || this.anCivName(w.owner && w.owner.civ);
            let label;
            if (w.building) {
                label = t('an.wonderBuilding', { s: w.buildSecs != null ? w.buildSecs : '?' });
            } else if (w.secs != null) {
                label = t('an.wonderHold', { t: mmss(w.secs) });
                // Under two minutes is the stretch people reopen a transcript to watch.
                if (w.secs <= 120) cls = ' is-urgent';
            } else {
                label = t('an.wonderStands');
            }
            return (i ? '' : '\uD83C\uDFDB\uFE0F ') + this.teamDotHtml(w.seat, 9) + ' '
                + '<b>' + esc(who) + '</b> ' + esc(label)
                // A stale reading says so: this seat was last heard from N seconds ago, so
                // its countdown is that old too.
                + (w.ageSec > 0 ? ' <i>' + esc(t('an.agoS', { n: w.ageSec })) + '</i>' : '');
        });
        box.style.display = '';
        box.className = 'an-wonder' + cls;
        // After a jump to a later event the clock is the decision's, not the event's: it
        // says so (issue #4: "wonder lost" opened under "wonder holds -- 9:40 to win").
        const ev = this._anEvent;
        const asOf = ev && !this._anResim && a.cursor === ev.cursor && rec._sec < ev.t - 1
            ? ' <i>' + esc(t('an.asOf', { t: mmss(rec._sec) })) + '</i>' : '';
        box.innerHTML = parts.join(' <span class="an-wonder-sep">·</span> ') + asOf;
    }
    anRenderPick() {
        const box = document.getElementById('anPick');
        if (!box) return;
        const p = this._anPicked;
        if (!p || !p.ent) { box.innerHTML = ''; box.style.display = 'none'; return; }
        const e = p.ent, esc = x => this.escapeHtml(String(x == null ? '' : x));
        const a = this.analyzer;
        const owner = (a && a.seats.get(e.owner)) || {};
        const hp = (e.maxHealth ? Math.round(100 * e.health / e.maxHealth) : null);
        const bits = [];
        if (e.age) bits.push(esc(this.anAgeName(e.age)));
        if (hp != null) bits.push(hp + '% hp');
        if (e.attack) bits.push('atk ' + e.attack);
        if (e.range) bits.push('rng ' + e.range);
        bits.push(Math.round(e.x) + ', ' + Math.round(e.z));
        // A remembered position says so, and when it was last seen — otherwise the card
        // would present a stale claim with the same confidence as a live one.
        const stale = e._anStale
            ? '<div class="an-pick-stale">' + esc(t('an.staleAt', { n: e._anLastSeen != null ? e._anLastSeen : '?' })) + '</div>'
            : '';
        box.style.display = '';
        // tg(), not the raw field. Unit and building names live in the data files as
        // GERMAN source strings — the live game's own info card has always run them
        // through tg(); this card was reading them straight, so every English, Spanish
        // and Chinese user got "Dorfbewohner".
        box.innerHTML = '<div class="an-pick-h">' + this.teamDotHtml(e.seat, 10) + ' '
            + esc(tg(e.name) || e.type) + '</div>'
            // The seat's own label is a user-typed nickname and must NOT be translated;
            // only the civ fallback is game content.
            + '<div class="an-pick-o">' + esc(owner.name || owner.model || this.anCivName(owner.civ)) + '</div>'
            + stale
            + '<div class="an-pick-n">' + bits.map(b => '<span>' + esc(b) + '</span>').join('') + '</div>';
    }
    // The map, rebuilt exactly. mapSeed + difficulty + player count is enough:
    // TerrainManager is pure data (its scene argument is ignored) and spawn positions
    // are plain trigonometry, so the island and every node land where they did.
    // The transcript's tile grid (TranscriptAnalyzer.tilesOf, b1057), here too where the
    // analyzer's script is not loaded.
    static anTilesOf(h) {
        if (typeof TranscriptAnalyzer !== 'undefined') return TranscriptAnalyzer.tilesOf(h);
        return (h && h.exploreTiles) || (h && h.mapSize === 1200 ? 11 : 7);
    }
    anTerrain() {
        const a = this.analyzer, h = (a && a.header) || {};
        const size = h.mapSize || 800;
        const key = [h.mapSeed, h.difficulty, (h.players || []).length, size].join('|');
        // The island first: walkability, the coast and the textures all read it (b1057).
        if (typeof TexGen !== 'undefined' && TexGen.setMapSize) TexGen.setMapSize(size);
        if (this._anTerrain && this._anTerrainKey === key) return this._anTerrain;
        const t = new TerrainManager(null, size);
        t.tiles = UIManager.anTilesOf(h);
        t.difficulty = h.difficulty || 'easy';
        t.seed = h.mapSeed || null;
        // The spawns exactly as the arena start computes them (Game._startArenaFromSetup):
        // 40 in from the edge, then 85 % of that, with the simulation's own trig. Stone
        // and gold are laid out around them, so a radius of 85 % of the half-size put
        // every rotated stone and gold node somewhere the match never had one -- found
        // when the re-simulated world's nodes did not all land on this map.
        const n = Math.max(1, (h.players || []).length), half = size / 2 - 40;
        const trig = typeof WarMath !== 'undefined' ? WarMath : Math;
        t.spawns = [];
        if (h.spawnLayout === 'jittered') {
            // The arena's layout since b1076, drawn from the same seed.
            t.spawns = TerrainManager.arenaSpawns(h.mapSeed, n, size);
            t.jitteredSpawns = true;
        } else for (let i = 0; i < n; i++) {
            const ang = (i / n) * Math.PI * 2 - Math.PI / 2, rad = half * 0.85;
            t.spawns.push({ x: trig.cos(ang) * rad, z: trig.sin(ang) * rad });
        }
        t.generateTerrain();   // spawns must be set first: stone and gold rotate onto them
        this._anTerrain = t; this._anTerrainKey = key;
        return t;
    }


    // Construction progress for a recorded building, 0..1.
    //
    // The engine grows a scaffold from buildProgress/buildTime while underConstruction,
    // and draws a health bar only once that clears. Forcing every building to 'complete'
    // therefore did two wrong things at once: it skipped the scaffold, and it fed the
    // bar a health value that is not damage at all. A site's HP tracks its progress by
    // health = maxHealth * (0.2 + 0.8 * pct), so a Wonder at 0% built sits at 20% HP —
    // and rendered as a FINISHED wonder about to collapse, in red, for the whole minute
    // it was going up. The most conspicuous building in the game, wearing the one status
    // that would make a reader reach for the replay.
    //
    // buildPct is authoritative and the owner's own snapshot carries it. A rival's does
    // not, so it is inverted out of healthPct through the same formula — exact for an
    // undamaged site, which a half-built one nearly always is.
    anBuildProgress(b) {
        if (typeof b.buildPct === 'number') return Math.max(0, Math.min(1, b.buildPct / 100));
        if (typeof b.healthPct === 'number') {
            return Math.max(0, Math.min(1, (b.healthPct / 100 - 0.2) / 0.8));
        }
        return 0;
    }

    // Apply a recorded building's condition to a freshly created entity: still going up,
    // or standing and damaged.
    anApplyBuildState(ent, b) {
        const rising = b.state === 'under_construction';
        ent.underConstruction = rising;
        if (rising) {
            const pct = this.anBuildProgress(b);
            ent.buildProgress = pct * (ent.buildTime || 10000);
            // The same curve the game uses while building, so the scaffold and the
            // entity's health agree with each other.
            ent.health = Math.max(1, (ent.maxHealth || 100) * (0.2 + 0.8 * pct));
        } else if (b.healthPct != null) {
            ent.health = Math.max(1, (ent.maxHealth || 100) * b.healthPct / 100);
        }
    }
    // Everything the reader is allowed to see at this moment, put into the engine.
    // Rebuilt per seek rather than diffed: a snapshot is a whole world, and matching
    // entities across an 8-to-900-second gap would be inventing continuity the file
    // does not claim.
    // The recording's seats name the colours while the analyzer shows it (review #12).
    anUseIdentity() {
        const h = this.analyzer && this.analyzer.header;
        if (typeof WarIdentity !== 'undefined') WarIdentity.use(((h && h.players) || []).map(p => ({ id: p.id, seat: p.seat, civ: p.civ })));
    }

    anBuildStage(rec) {
        const a = this.analyzer, r = this.game.renderer;
        if (!a || !r || !rec) return;
        this.anUseIdentity();
        // The live match's daylight at this moment. The page's own day clock is not
        // running here, so the stage used to keep whatever light the last match left.
        this.game._environmentSeconds = rec._sec || 0;
        const sc = a.scene(rec, a.union);
        if (!sc) return;

        // The picked entity belonged to the previous scene and has just been thrown
        // away, so the card must not keep describing it.
        this._anPicked = null;
        r.clearScene();
        const terrain = this.anTerrain();
        this.game.terrain = terrain;          // the renderer reads it for ground + nodes
        r.setTerrain(terrain);

        // Nodes: only the ones somebody had found by now. The engine already carries a
        // visibility handle per resource because fog toggles it, so this is the same
        // mechanism rather than a second one.
        const known = new Set(sc.nodes.map(n => n.type + '@' + Math.round(n.x) + ',' + Math.round(n.z)));
        (terrain.resources || []).forEach(res => {
            const seen = known.has(res.type + '@' + Math.round(res.x) + ',' + Math.round(res.z));
            if (!res.mesh) return;
            if (res.mesh.trunk) { res.mesh.trunk.visible = seen; res.mesh.leaves.visible = seen; }
            else res.mesh.visible = seen;
        });

        // Units and buildings, built through the game's own factories so they get the
        // right civ mesh, colour and stats instead of a hand-rolled lookalike.
        sc.seats.forEach(s => {
            // The epoch decides how a building LOOKS, and createBuilding defaults it to
            // 'stone' when nobody says otherwise — which is why an Iron-Age wonder stood
            // in a field of stone-age tents. Each seat carries its own epoch at this
            // moment, and they differ: one match had gpt-oss in iron while ornith was
            // still bronze.
            const age = s.epoch || 'stone';
            s.buildings.forEach(b => {
                const rising = b.state === 'under_construction';
                // Told at CREATION, because _composeBuilding builds the scaffold from
                // this flag when the entity is added — setting it afterwards is too late.
                const ent = (typeof createBuilding === 'function')
                    ? createBuilding(b.type, b.x, b.z, s.id, s.civilization,
                        { instant: true, age, underConstruction: rising }) : null;
                if (!ent) return;
                ent.seat = s.seat;
                this.anApplyBuildState(ent, b);
                r.addBuilding(ent);
            });
            s.units.forEach(u => {
                const ent = (typeof createUnit === 'function')
                    ? createUnit(u.type, u.x, u.z, s.id, s.civilization, age) : null;
                if (!ent) return;
                // createUnit resolves the seat from the LIVE game, which has no idea
                // about a recorded match — so the badge is set from the transcript.
                ent.seat = s.seat;
                if (u.healthPct != null) ent.health = Math.max(1, (ent.maxHealth || 100) * u.healthPct / 100);
                // Rebuilt factories allocate fresh handles on every seek. Use the
                // recorded identity for cosmetics so facial hair does not flicker.
                ent._appearanceId = u.id ?? '';
                ent.isAttacking = u.action === 'attacking';
                r.addUnit(ent);
            });
        });

        // Enemies, single-seat view only. Both kinds are drawn — a remembered position is
        // information the model had and acted on, so leaving it out shows less than the
        // model knew. What separates them is the FOG: only confirmed sightings get their
        // surroundings revealed below, so a remembered one stays in the dim explored tier
        // and reads as the stale claim it is. That is the game's own convention for
        // "I remember this", rather than a second fading mechanism beside it.
        if (!a.union) {
            sc.enemies.forEach(e => {
                const owner = a.seats.get(e.owner) || {};
                // The seats MAP has no epoch — only the scene's seat objects do — so this
                // read undefined and every rival building came out a stone-age hut, then
                // stayed one when it was seen again. The sighting now carries the age its
                // owner was in at the moment it was seen: current for something in view,
                // the age at last contact for something merely remembered.
                const oage = e.epochWhenSeen || 'stone';
                const isB = e.isBuilding || (e.healthPct !== undefined &&
                    UIManager.isBuildingType(e.type));
                // Translucent when the position is only remembered — for units as well as
                // buildings, which is what was missing: a stale unit stood there at full
                // strength looking like a live sighting.
                const fade = e.confirmed ? null : 0.4;
                if (isB) {
                    const rising = e.state === 'under_construction';
                    const ent = (typeof createBuilding === 'function')
                        ? createBuilding(e.type, e.x, e.z, e.owner, owner.civilization,
                            { instant: true, age: oage, underConstruction: rising }) : null;
                    if (ent) { ent.seat = owner.seat;
                              this.anApplyBuildState(ent, e);
                              ent._fade = fade; ent._anStale = !e.confirmed; r.addBuilding(ent); }
                } else {
                    const ent = (typeof createUnit === 'function')
                        ? createUnit(e.type, e.x, e.z, e.owner, owner.civilization, oage) : null;
                    if (ent) { ent.seat = owner.seat; ent._fade = fade;
                              ent._appearanceId = e.id ?? '';
                              ent._anStale = !e.confirmed; ent._anLastSeen = e.lastSeenSec; r.addUnit(ent); }
                }
            });
        }

        this.anApplyFog(sc, terrain);
        this.anRenderPick();

        // One framing per file, before anything else touches the camera: the whole board,
        // so the action is in frame wherever it is. (The analyzer used to open on the map
        // origin while the match happened three hundred units away, staring at empty sea.)
        // The auto camera, on by default since build 1177, then keeps the turn in view at
        // whatever zoom the reader chooses; during Playback it is the director.
        //
        // Guarded on `rec` because anOpen renders once before any transcript exists, and
        // spending the one framing on that empty frame would leave the real one unframed.
        if (rec && !this._anFramed) {
            const rend = this.game.renderer;
            if (rend && rend.frameWholeMap) rend.frameWholeMap();
            this._anFramed = true;
        }
        if (a.autoCam) this.anAimCamera(rec, sc);
    }


    // Fog, per seat, for the moment being read. Without this the stage showed the whole
    // island lit — which is not what any model saw, and quietly turns the honest view
    // into an omniscient one.
    //
    // Two tiers, because the transcript records two different things. EXPLORED comes
    // from map.exploration, the seat's own 7x7 record of where it has been — coarse, but
    // it is the seat's record rather than a guess. VISIBLE is revealed around what it
    // owns right now, which is what its vision actually covers at this instant.
    anApplyFog(sc, terrain) {
        const a = this.analyzer;
        if (!a || !sc) return;
        let fow = this._anFog;
        // A destroyed manager is not a reusable one. destroy() drops fogDisplayCanvas,
        // fogCanvas and the scratch canvas — and startArenaFromSetup calls destroy() on
        // whatever fog happens to be installed, which is OURS whenever a match is
        // started while this screen's fog is the one in place. Reusing the corpse threw
        // inside updateFogTexture on a null canvas, and because that throw came from
        // anApplyFog inside anBuildStage inside anRender, it took the whole analyzer
        // render with it: reopen the screen and the fog was missing for good. Checking
        // mapSize alone could not see it, since the corpse keeps its numbers.
        const alive = !!(fow && fow.fogDisplayCanvas && fow.fogCanvas);
        if (!alive || fow.mapSize !== terrain.size) {
            if (typeof FogOfWarManager !== 'function') return;
            // It reads game.terrain and game.renderer off the game, both of which are
            // pointed at the rebuilt map by the caller before this runs.
            fow = this._anFog = new FogOfWarManager(this.game);
        }
        this.game.fogOfWar = fow;
        // Opacity scales with how much of a tile the seat uncovered. The transcript only
        // ever knows the PERCENTAGE per tile — never which cells inside it — so a hard
        // explored/unexplored edge would be inventing detail the file does not have. A
        // graded veil says exactly what is known: this much of here has been seen.
        fow.gradedFog = true;
        fow.fogGrid.fill(0);

        {
            const half = terrain.size / 2, N = fow.numTiles, cell = fow.gridSize;
            // ONE seat's record, or every seat's added together. The union view used to
            // lift the fog outright, which threw away the most interesting thing on the
            // map: ground nobody ever walked. Cumulating instead matches what the arena
            // spectator shows — everything anyone found is lit, and what nobody found
            // stays dark, which for four models over an hour is a real answer about how
            // much of the island the match actually used.
            const rec = a.current();
            const grids = a.union
                ? (sc.seats || []).map(x => x.exploration).filter(Boolean)
                : [(rec && rec.state && rec.state.map && rec.state.map.exploration) || null].filter(Boolean);
            // Keys are A1..G7: letter is the column, digit the row, over a 7x7 grid.
            const SPAN = UIManager.anTilesOf(a.header), tile = terrain.size / SPAN;
            grids.forEach(exp => {
                Object.keys(exp).forEach(k => {
                    if (!(exp[k] > 0)) return;
                    const col = k.charCodeAt(0) - 65, row = parseInt(k.slice(1), 10) - 1;
                    if (col < 0 || col >= SPAN || !(row >= 0) || row >= SPAN) return;
                    const x0 = -half + col * tile, z0 = -half + row * tile;
                    const gx0 = Math.max(0, Math.floor((x0 + half) / cell));
                    const gz0 = Math.max(0, Math.floor((z0 + half) / cell));
                    const gx1 = Math.min(N - 1, Math.floor((x0 + tile + half) / cell));
                    const gz1 = Math.min(N - 1, Math.floor((z0 + tile + half) / cell));
                    // The fraction itself, not a flag. Clamped just under 1 so a fully
                    // swept tile still reads as explored-and-remembered rather than as
                    // being watched right now, which is what tier 2 means. Taken as a MAX
                    // across seats: two players who each swept half of a tile have not
                    // jointly swept all of it, and adding the percentages would claim so.
                    const frac = Math.min(0.97, Math.max(0, exp[k] / 100));
                    for (let gz = gz0; gz <= gz1; gz++) {
                        for (let gx = gx0; gx <= gx1; gx++) {
                            const i = gz * N + gx;
                            if (fow.fogGrid[i] < frac) fow.fogGrid[i] = frac;
                        }
                    }
                });
            });
            // A node it has found was seen, whatever the tile grid rounds to.
            sc.nodes.forEach(n => fow.reveal(n.x, n.z, 10));
            // ...and what it owns now is in sight now.
            (sc.seats || []).forEach(s => {
                s.units.forEach(u => fow.reveal(u.x, u.z, fow.unitVisionRange));
                s.buildings.forEach(b => fow.reveal(b.x, b.z, fow.buildingVisionRange));
            });
            // So is anything it can currently SEE of somebody else's — but not a
            // remembered one, whose whole point is that it sits in the dark.
            (sc.enemies || []).forEach(e => { if (e.confirmed) fow.reveal(e.x, e.z, 8); });
        }
        fow.updateFogTexture();
        fow.fogDirty = true;
    }
    // Auto mode points the camera at whatever the turn is ABOUT: a fight if there is
    // one, else the place the order names, else that seat's Town Center, else the
    // middle of its forces. Manual mode never moves it — the reader is steering.
    anAimCamera(rec, sc) {
        const r = this.game.renderer;
        if (!r || !r.moveCameraTo) return;
        const p = this.analyzer.cameraInterest(rec, sc);
        if (p) r.moveCameraTo(p.x, p.z);
    }

    anToggleAutoCam() {
        if (!this.analyzer) return;
        this.analyzer.autoCam = !this.analyzer.autoCam;
        if (this.analyzer.autoCam) this.anAimCamera(this.analyzer.current(),
            this.analyzer.scene(this.analyzer.current(), this.analyzer.union));
        this.anRender();
    }

    anToggleUnion() {
        if (!this.analyzer) return;
        this.analyzer.union = !this.analyzer.union;
        this.anRender();
    }

    // Drag the seam to decide how much room the action gets versus the reading.
    anSplitStart(ev) {
        const body = document.getElementById('anBody');
        if (!body) return;
        ev.preventDefault();
        const move = (e) => {
            const r = body.getBoundingClientRect();
            const y = (e.touches ? e.touches[0].clientY : e.clientY) - r.top;
            const pct = Math.max(20, Math.min(80, (y / r.height) * 100));
            const p = this.viewPreferences();
            p.split = pct; p.layout = 'custom';
            this.applyViewPreferences();
            if (this.game.renderer && this.game.renderer.onWindowResize) this.game.renderer.onWindowResize();
        };
        const up = () => {
            this.saveViewPreferences();
            this.anRenderWorkspaceTools(true);
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
            window.removeEventListener('touchmove', move);
            window.removeEventListener('touchend', up);
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('touchend', up);
    }

    anSplitKey(ev) {
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ev.key)) return;
        ev.preventDefault(); ev.stopPropagation();
        const p = this.viewPreferences();
        p.split = ev.key === 'Home' ? 20 : ev.key === 'End' ? 80
            : Math.max(20, Math.min(80, p.split + (ev.key === 'ArrowUp' ? -5 : 5)));
        p.layout = 'custom';
        this.saveViewPreferences(); this.applyViewPreferences();
        this.anRenderWorkspaceTools(true);
        this.game.renderer.onWindowResize();
    }


    // The name a command-less turn is shown under; see TranscriptAnalyzer.turnKind.
    anTurnKindLabel(kind) {
        const key = { plan: 'an.kindPlan', noAction: 'an.kindNoAction', empty: 'an.kindEmpty',
                      cancelled: 'an.kindCancelled', requestFailed: 'an.kindRequestFailed',
                      intervention: 'an.kindIntervention', adaptation: 'an.kindAdaptation',
                      matchEvent: 'an.kindMatchEvent' }[kind];
        return key ? t(key) : '(malformed)';
    }

    anDetailHtml(r) {
        return this.anEventNoteHtml(r) + this.anDetailBodyHtml(r);
    }
    anDetailBodyHtml(r) {
        if (!r) return '';
        const a = this.analyzer;
        const esc = s => this.escapeHtml(String(s == null ? '' : s));
        const mmss = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
        const s = a.seats.get(r.playerId) || {};
        const who = esc(s.name || s.model || s.civ || r.playerId);
        const head = '<div class="an-d-head">' + this.teamDotHtml(s.seat, 12) + ' ' + who
            + '<span class="an-d-t">' + esc(mmss(r._sec)) + '</span></div>';

        if (r.type === 'round_missed') {
            return head + '<div class="an-d-missed">⏱ ' + esc(r.note || t('an.rowMissed')) + '</div>';
        }
        // A human or the harness changed something the model did not choose. Shown as
        // recorded: the kind, and the advice text word for word.
        if (r.type === 'intervention' || r.type === 'adaptation' || r.type === 'match_event') {
            const label = this.anTurnKindLabel(a.turnKind(r));
            const extra = r.params ? r.params.join(', ') : (r.factor != null ? String(r.factor)
                : (r.speed != null ? this.simSpeedLabel(r.speed) + '× (' + this.simSpeedLabel(r.effective) + '×)' : (r.streak != null ? '×' + r.streak : '')));
            return head
                + '<div class="an-d-sec"><span class="an-d-tag">' + esc(label) + '</span>'
                + '<span class="an-d-cmd">' + esc(r.kind || '') + (extra ? ' · ' + esc(extra) : '') + '</span></div>'
                + (r.text ? '<pre class="an-d-final">' + esc(r.text) + '</pre>' : '');
        }
        // The last thing a model said. Shown whole and unstyled beyond a label, because
        // this is the one record in the file that is not data about play — it is the
        // model's own account of it, and it is worth reading as written. An action sent
        // here was never executed and is displayed as the text it is.
        if (r.type === 'final_word') {
            const oc = r.outcome === 'won' ? t('an.fwWon')
                : (r.outcome === 'defeated' ? t('an.fwDefeated') : t('an.fwLost'));
            return head
                + '<div class="an-d-sec"><span class="an-d-tag">' + esc(t('an.rowFinal')) + '</span>'
                + '<span class="an-d-cmd">' + esc(oc) + '</span></div>'
                + (r.text ? '<pre class="an-d-final">' + esc(r.text) + '</pre>'
                          : '<div class="an-d-missed">' + esc(r.error || t('an.fwSilent')) + '</div>')
                + (r.tokens ? '<div class="an-d-nums"><span>' + esc((r.tokens.prompt || 0) + '/'
                    + (r.tokens.completion || 0) + ' tok') + '</span></div>' : '');
        }

        // Standing objective and plan, CARRIED FORWARD. They persist across turns — "omit
        // to keep current" — so reading only this turn's record would blank them on the
        // ~11% of turns that simply did not restate them, showing an empty plan where
        // there is a plan. Flagged when THIS turn is the one that rewrote it, so a model
        // changing its mind is visible rather than just having a plan.
        let plan = '';
        if (r._objective || (r._plan && r._plan.length)) {
            plan = '<div class="an-d-plan">'
                + '<span class="an-d-tag">' + esc(t('an.planTag')) + '</span>'
                + (r._objective ? '<div class="an-d-obj">🎯 ' + esc(r._objective) + '</div>' : '')
                + ((r._plan && r._plan.length)
                    ? '<ol class="an-d-steps">' + r._plan.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>'
                    : '')
                + ((r._planNew || r._objectiveNew)
                    ? '<span class="an-d-newtag">' + esc(t('an.rewritten')) + '</span>' : '')
                + '</div>';
        }

        const p = r.parsed || {};

        const stt = r.state || {};
        const res = stt.resources || {};
        const wk = stt.workers || {};
        // The same icons the in-game HUD uses, so a figure here and a figure on the HUD
        // are recognised as the same thing. Only the workers had one, which made every
        // other number a letter to decode: F/W/S/G read as labels, not as food and wood
        // and stone and gold. Each carries its word as a tooltip, so an icon never has
        // to be guessed at.
        const num = [];
        const push = (txt, title) => num.push({ txt: String(txt), title: title || '' });
        const withIcon = (key, val) => {
            const L = this.anSplitLabel(key);
            push(L.icon ? L.icon + ' ' + val : L.text + ' ' + val, L.text);
        };
        if (stt.epoch && stt.epoch.currentEpoch) {
            const g = this.anSplitLabel('age.' + stt.epoch.currentEpoch);
            push(g.icon ? g.icon + ' ' + this.anAgeName(stt.epoch.currentEpoch)
                        : this.anAgeName(stt.epoch.currentEpoch), '');
        }
        if (res.population != null) {
            withIcon('res.pop', res.population + '/' + (res.maxPopulation != null ? res.maxPopulation : '?'));
        }
        ['food', 'wood', 'stone', 'gold'].forEach(k => {
            if (res[k] != null) withIcon('res.' + k, Math.round(res[k]));
        });
        if (wk.total != null) withIcon('res.workers', wk.total);
        if (Array.isArray(stt.friendlyUnits)) {
            // The MILITARY, not every unit. friendlyUnits counts workers too, so a sword
            // showing its length printed the headcount a second time — 3 workers beside
            // 3 "units" while the population read 3, which says six people. Population IS
            // workers plus military, so counting the non-workers makes the row add up.
            const mil = stt.friendlyUnits.filter(u => u.type !== 'worker').length;
            const L = this.anSplitLabel('res.military');
            push(L.icon ? L.icon + ' ' + mil : t('an.units', { n: mil }), L.text);
        }
        if (r.latencyMs) push(Math.round(r.latencyMs / 1000) + 's', '');
        if (r.tokens) push((r.tokens.prompt || 0) + '/' + (r.tokens.completion || 0) + ' tok', '');

        // Who else was on the board here, and how stale their picture is. The honest
        // answer to "what did this moment look like": one seat is current and the rest
        // were last heard from some seconds ago. That skew is a fact about the match —
        // seats snapshot on their own turns — not a gap to paper over, and it is the
        // reason nothing here is interpolated.
        const stale = a.staleness(r).map(x => {
            if (x.isCurrent) return '<span class="an-st is-cur">' + this.teamDotHtml(x.seat.seat, 8) + esc(t('an.now')) + '</span>';
            if (!x.last) return '<span class="an-st is-none">' + this.teamDotHtml(x.seat.seat, 8) + '—</span>';
            return '<span class="an-st">' + this.teamDotHtml(x.seat.seat, 8) + esc(t('an.agoS', { n: x.ageSec })) + '</span>';
        }).join('');

        // One block per command. A turn may carry up to MAX_COMMANDS_PER_TURN of them and
        // each is judged on its own, so each is shown with its OWN answer rather than
        // hidden behind the first one's.
        const cmdList = a.commandsOf ? a.commandsOf(r) : [];
        const cmdResults = a.resultsOf ? a.resultsOf(r) : [];
        const cmdBlocks = (cmdList.length ? cmdList : [p]).map((c, i) => {
            const nm = (c && typeof c.action === 'string') ? c.action
                : (cmdList.length ? '(malformed)' : this.anTurnKindLabel(a.turnKind(r)));
            const ps = Object.assign({}, (c && c.params) || {});
            const why = ps.reason; delete ps.reason;
            const res = cmdResults.length > 1 ? cmdResults[i] : (i === 0 ? cmdResults[0] : null);
            const isBad = typeof res === 'string' && res.indexOf('[ERROR]') === 0;
            const tag = cmdList.length > 1
                ? t('an.sentN', { i: i + 1, n: cmdList.length }) : t('an.sent');
            return '<div class="an-d-sec' + (isBad ? ' is-bad' : '') + '">'
                + '<span class="an-d-tag">' + esc(tag) + '</span>'
                + '<span class="an-d-cmd">' + esc(String(nm).replace(/_/g, ' ')) + '</span>'
                + (Object.keys(ps).length ? ' <code>' + esc(JSON.stringify(ps)) + '</code>' : '')
                + '</div>'
                + (why ? '<div class="an-d-reason">“' + esc(why) + '”</div>' : '');
        }).join('');

        // The numbers go DIRECTLY under the name, above everything variable. They used to
        // sit below the command, where the block above them changes height turn by turn —
        // so during playback the one row you want to watch was the one that moved most.
        // Pinned here it stays put and can be read while the rest scrolls beneath it.
        return head
            + '<div class="an-d-nums">' + num.map(x => '<span'
                + (x.title ? ' title="' + esc(x.title) + '"' : '') + '>' + esc(x.txt) + '</span>').join('')
            + '</div>'
            + '<div class="an-d-stale">' + stale + '</div>'
            + plan
            // Both blocks are labelled now. A target glyph suggests a plan; it does not
            // say so, and the command sat as a bare word with no clue what it was.
            + cmdBlocks
            + this.tvTurnHtml(r, { skipPlan: true });
    }

    publicResults(summary) {
        if (!summary) return null;
        const s = summary;
        return {
            type: 'results',
            at: Date.now(),
            outcome: s.reason || null,
            duration: s.durStr || null,
            playerCount: s.playerCount || 0,
            mapSeed: s.mapSeed || null,
            difficulty: s.difficulty || null,
            // Which build produced these numbers. The metrics below are what THIS
            // version reported; if a definition changes later a recomputation will
            // disagree, and that is correct — but only if the reader can tell which
            // rules were in force.
            build: UIManager.buildVersion(),
            promptVersion: this.ARENA_PROMPT_VERSION || null,
            ranking: (s.reports || []).map((r, i) => ({
                rank: i + 1,
                playerId: (r.ai && r.ai.id) || null,   // the id, never the object
                civ: (r.ai && r.ai.civilization) || null,
                civName: r.civName || null,
                model: r.model || null,
                isLLM: !!r.isLLM,
                isWinner: !!r.isWinner,
                alive: !!r.alive,
                power: r.power || 0,
                soundness: r.soundness || 0,
                age: r.ageName || null,
                workers: r.workers || 0, military: r.military || 0, buildings: r.buildings || 0,
                resources: { food: r.food || 0, wood: r.wood || 0, stone: r.stone || 0, gold: r.gold || 0 },
                modelConfig: r.modelConfig || null,     // already endpoint/key-free by design
                tags: (r.tags || []).map(x => x && x.t).filter(Boolean),
                metrics: r.metrics ? Object.assign({}, r.metrics, {
                    // Drop the raw latency array: hundreds of numbers per seat that the
                    // min/avg/max beside them already summarise.
                    latencies: undefined
                }) : null
            }))
        };
    }

    // The curve behind the result. Plain numbers already — samples every 5s plus the
    // three event arrays (age advances, exhausted node types, wonder events) that turn
    // the graph from a description into an explanation. Its "t" is seconds from the same
    // origin as every snapshot's clock.matchSeconds, so a replay can put a playhead on
    // the graph with no conversion and no drift.
    publicTimeline() {
        const tl = this.game && this.game._timeline;
        if (!tl) return null;
        return {
            type: 'timeline', t0: tl.t0 || null, intervalMs: Game.TIMELINE_MS,
            samples: tl.samples || [], ages: tl.ages || [],
            exhausted: tl.exhausted || [], wonders: tl.wonders || []
        };
    }

    // Which build is running, read off a loaded script rather than kept as a constant —
    // a constant is a second place to bump and would drift from the files it names.
    // A model's tool calls as the reply they are: one line per call, the tool it
    // reached for, then the arguments exactly as they arrived. Not prettified — a
    // reader hunting a malformed argument wants what came in, not a tidied version.
    toolCallsAsText(calls) {
        if (!Array.isArray(calls) || !calls.length) return '';
        return calls.map(c => {
            const f = (c && c.function) || {};
            let a = f.arguments;
            if (typeof a !== 'string') { try { a = JSON.stringify(a); } catch (err) { a = String(a); } }
            return (f.name || '?') + '  ' + (a || '');
        }).join('\n');
    }

    // Network failures, and WHEN they died. The count alone cannot tell a proxy
    // cutting every request at the same second from a flaky line, and those have
    // completely different fixes — one is a setting somebody owns, the other is not.
    // Shown as "4@101s" when they cluster, plain "4" when they scatter.
    netErrLabel(m) {
        const n = m.networkErrors || 0;
        const at = (m.networkAtMs || []).slice().sort((a, b) => a - b);
        if (!n || at.length < 2) return String(n);
        const med = at[Math.floor(at.length / 2)];
        const spread = at[at.length - 1] - at[0];
        // Within 20 % of the median is a cluster, not a coincidence.
        return (spread <= med * 0.2) ? `${n}@${Math.round(med / 1000)}s` : String(n);
    }

    static buildVersion() {
        try {
            const el = document.querySelector('script[src*="js/game.js"]');
            const m = el && String(el.getAttribute('src') || '').match(/[?&]v=(\d+)/);
            return m ? Number(m[1]) : null;
        } catch (e) { return null; }
    }

    renderSummaryConditions() {
        const box = document.getElementById('summaryConditions');
        if (!box) return;
        const cond = this.matchConditions();
        if (!cond) { box.hidden = true; return; }
        const h = cond.header, c = cond.contract || {}, esc = s => this.escapeHtml(String(s == null ? '' : s));
        const short = v => v ? esc(String(v).slice(0, 12)) : esc(t('sum.condNone'));
        const rows = [
            ['core', short(c.coreHash)], ['harness', short(c.harnessHash)], ['rules', esc(c.rulesId || t('sum.condNone'))],
            ['protocol', esc(WarConditions.protocolOf(h))], ['build', esc(h.build || '?')], ['mode', esc(h.mode || '?')]];
        box.innerHTML = '<summary>' + esc(t('sum.condTitle')) + '</summary>'
            + '<p>' + esc(t('sum.condTip')) + '</p>'
            + '<p class="sum-cond-rows">' + rows.map(([k, v]) => '<span><b>' + k + '</b> ' + v + '</span>').join(' · ') + '</p>';
        box.hidden = false;
    }

    buildResultsMarkdown(summary) {
        const { reports, reason, durStr, playerCount } = summary;
        const d = new Date();
        const pad = n => String(n).padStart(2, '0');
        const human = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

        const L = [];
        L.push(`# When Agents Rule — Arena Results`);
        L.push('');
        L.push(`- **Date:** ${human}`);
        L.push(`- **Outcome:** ${this.summaryReasonText(reason)}`);
        L.push(`- **Duration:** ${durStr}`);
        L.push(`- **Players:** ${playerCount}`);
        L.push(`- **Difficulty:** ${summary.difficulty || 'easy'}`);
        L.push(`- **Map seed:** ${summary.mapSeed ? `\`${summary.mapSeed}\` (map layout reproducible)` : 'random'}`);
        const cond = this.matchConditions();
        if (cond) {
            const c = cond.contract || {};
            L.push(`- **Conditions:** core \`${(c.coreHash || 'not recorded').slice(0, 12)}\` · harness \`${(c.harnessHash || 'not recorded').slice(0, 12)}\` · rules ${c.rulesId || 'not recorded'} · protocol ${WarConditions.protocolOf(cond.header)} · build ${cond.header.build || '?'} · mode ${cond.header.mode || '?'}`);
            L.push(`- **Status:** exploratory match. Seats with the same conditions id had the same declared conditions (simulation code, prompt template, tools, harness, rules, protocol); that is not an identical match.`);
        }

        const winner = reports.find(r => r.isWinner);
        L.push(`- **Winner:** ${winner ? `${winner.model} (${winner.civName}, ${winner.isLLM ? 'LLM' : 'rule-based'}) — ${winner.power} pts` : 'none (draw)'}`);
        L.push('');

        // The evaluation profile (Scale v4): how each model seat played, as the transcript scores it.
        const prof = summary.profile;
        if (prof && prof.seats && prof.seats.length) {
            const n = v => v == null ? '–' : String(Math.round(v));
            const pc = v => v == null ? '–' : (v * 100).toFixed(1) + ' %';
            L.push(`## Evaluation profile`);
            L.push('');
            L.push(`Scale ${prof.scale}. One match is one sample of a model against these opponents on this map. Methodology: docs/SCORING.md.`);
            L.push('');
            L.push(`| Seat | Grounding (20%) | Macro & Agency (25%) | Spatial (15%) | Tactical (15%) | Dominance (25%) | WAR Score |`);
            L.push(`|---|---:|---:|---:|---:|---:|---:|`);
            for (const s of prof.seats) {
                const g = s.grounding, m = s.macro || {}, sp = s.spatial || {}, ta = s.tactical, st = s.strategy;
                const thr = (ta.episodes || 0) + (ta.wonders || 0);
                const tacNote = !thr && !ta.battles ? 'no combat' : `${ta.battles || 0} battles, ${ta.atOnce != null ? (ta.atOnce + (ta.wonderAnswered || 0)) : '–'}/${thr} home raids`;
                L.push(`| ${String(s.name || s.model || s.id).replace(/\|/g, '/')} | ${n(g.score)} (${pc(g.rate)} of ${g.rated}) | `
                    + `${n(m.score)} (${pc(m.bwUtil)} bw, ${m.passiveWaits || 0} passive waits) | `
                    + `${n(sp.score)} (${sp.maxExplored == null ? '–' : Math.round(sp.maxExplored) + '%'} map, ${sp.discovered || 0}/${sp.opponents || 0} opp) | `
                    + `${n(ta.score)} (${tacNote}) | `
                    + `${n(st.score)} (${st.trajDom == null ? '–' : st.trajDom.toFixed(0)} dom${st.rank != null ? ', placed ' + st.rank : ''}) | `
                    + `${s.index.value == null ? '–' : s.index.value.toFixed(1)} |`);
            }
            L.push('');
            L.push(`WAR Score is the weighted average of Grounding (20%), Macro & Agency (25%), Spatial (15%), Tactical (15%), and Dominance (25%). Cognitive cost and early-to-late drift sit outside the score.`);
            L.push('');
        }

        L.push(`## Ranking`);
        L.push('');
        reports.forEach((r, idx) => {
            const rank = idx + 1;
            const flags = [r.isWinner ? '🏆 winner' : null, r.alive ? null : 'defeated'].filter(Boolean);
            L.push(`### ${rank}. ${r.model} — ${r.civName}${flags.length ? ` _(${flags.join(', ')})_` : ''}`);
            L.push('');
            L.push(`- Controller: ${r.isLLM ? 'LLM' : 'rule-based AI'}`);
            if (r.modelConfig) {
                const mc = r.modelConfig;
                L.push(`- Model config: provider ${mc.provider} · model \`${mc.modelId || 'auto'}\` · context budget ${mc.contextBudget} · history ${mc.minimizeTokens ? 'compact (minimize tokens)' : 'multi-turn'} · language ${mc.language}`);
            }
            if (r.metrics && (r.metrics.advisedTurns || r.metrics.adaptations)) {
                L.push(`- Assistance: ${r.metrics.advisedTurns || 0} turn(s) carried spectator advice · ${r.metrics.adaptations || 0} harness adaptation(s) of the request`);
            }
            if (cond && r.isLLM) L.push(`- Conditions id: \`${WarConditions.id(cond.seat(r.ai.id)) || 'not recorded'}\``);
            L.push(`- End power score: ${r.power}`);
            L.push(`- Final state: ${r.ageName} age · ${r.workers} workers · ${r.military} military · ${r.buildings} buildings`);
            L.push(`- Resources: ${r.food} food · ${r.wood} wood · ${r.stone} stone · ${r.gold} gold`);
            const m = r.metrics;
            if (r.isLLM && m) {
                L.push(`- Legacy match heuristic (not a capability score, not part of the profile): ${r.soundness}/100`);
                L.push(`- Decisions: ${m.decisions} (answered ${m.responded}${(m.roundsMissed || 0) ? ` · ${m.roundsMissed} missed the round deadline` : ''})`);
                // Only when it says something: a match where every reply carried one
                // command prints exactly what it always did.
                if ((m.commandsPerTurn || 0) > 1.05) L.push(`- Commands per turn: ${m.commandsPerTurn.toFixed(2)} (${m.attempted} commands over ${Math.round(m.attempted / m.commandsPerTurn)} turns)`);
                // Denominator MUST match the percentage, which excludes contended
                // attempts (see the successRate definition — a busy barracks is not the
                // model's mistake). Printing raw m.attempted here made "95% (374/402)"
                // where 374/402 is 93%: the fraction contradicted its own percentage
                // whenever contended > 0. Mirror the in-app summary (sum-metric) exactly.
                L.push(`- Success rate: ${Math.round(m.successRate * 100)}% (${m.succeeded}/${m.attempted - (m.contended || 0)}${(m.contended || 0) ? ` · ${m.contended} not scored (timing)` : ''})`);
                L.push(`- Format fidelity: ${Math.round(m.formatOk * 100)}%`);
                L.push(`- Reasoning rate: ${Math.round(m.reasonRate * 100)}%`);
                L.push(`- Reliability: ${Math.round(m.reliability * 100)}%`);
                L.push(`- Latency: avg ${(m.avgLatency / 1000).toFixed(1)}s (min ${(m.minLatency / 1000).toFixed(1)}s, max ${(m.maxLatency / 1000).toFixed(1)}s)`);
                L.push(`- Errors: timeouts ${m.timeouts} · network ${m.networkErrors} · parse ${m.parseFails} (of which truncated ${m.truncated || 0}) · no-action ${m.noAction || 0} · invalid ${m.invalidActions} · rejected ${m.rejected} · contended ${m.contended || 0} · context-overflows ${m.contextOverflows || 0} · rate-limited ${m.rateLimited || 0} (of which cost a turn ${m.rateLimitLost || 0})`);
            L.push(`- Tokens: ${(m.promptTokens + m.completionTokens) ? `${m.promptTokens} prompt + ${m.completionTokens} completion = ${m.promptTokens + m.completionTokens}` : 'not reported by endpoint'}`);
                if (r.tags && r.tags.length) L.push(`- Behavior: ${r.tags.map(x => x.t).join(', ')}`);
                const actions = Object.entries(m.actionCounts || {}).sort((a, b) => b[1] - a[1])
                    .map(([k, v]) => `${k}·${v}`).join(', ');
                if (actions) L.push(`- Actions used: ${actions}`);
            }
            L.push('');
        });

        L.push('---');
        L.push(`_Generated by When Agents Rule. Non-scientific testbed — tempo, map and sample size all affect outcomes._`);
        L.push('');
        return L.join('\n');
    }

    // Save the last match's results as results_<dateTime>.md (client-side download).
    downloadArenaResults() {
        if (!this._lastSummary) { this.showErrorMessage(t('sum.saveNoData')); return; }
        try {
            const md = this.buildResultsMarkdown(this._lastSummary);
            const d = new Date();
            const pad = n => String(n).padStart(2, '0');
            const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
            const blob = new Blob([md], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `results_${stamp}.md`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.showInfoMessage(t('sum.saveDone'));
        } catch (e) {
            this.showErrorMessage(t('sum.saveFailed'));
        }
    }

    // ---- Post-Match / Post-Series Seat Evaluation Report (Q1 + Q2) -----------
    _collectEvaluationBundle(rec) {
        const mgr = this.game && this.game.openAIAIManager;
        const curEvals = (mgr && Array.isArray(mgr._seatEvaluations)) ? mgr._seatEvaluations.slice() : [];
        const curProfile = (rec && rec.ledger && typeof rec.ledger.profile === 'function') ? rec.ledger.profile() : null;
        if (curProfile && rec) {
            curProfile._file = `${rec.matchId || 'match'}-transcripts.jsonl`;
            const meta = rec.matchMeta || {};
            const sum = this._lastSummary || null;
            const parseDurSec = (str) => {
                if (typeof str !== 'string') return null;
                const parts = str.trim().split(':').map(Number);
                if (parts.some(n => !Number.isFinite(n))) return null;
                if (parts.length === 2) return parts[0] * 60 + parts[1];
                if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
                return null;
            };
            curProfile.match = Object.assign({}, curProfile.match || {}, {
                matchId: meta.matchId || rec.matchId || null,
                startedAt: meta.startedAt || null,
                build: meta.build || null,
                promptVersion: meta.promptVersion || null,
                mapSeed: meta.mapSeed ?? null,
                difficulty: meta.difficulty || null,
                mapSize: meta.mapSize || null,
                mode: meta.mode || null,
                turnBased: meta.turnBased ?? null,
                winReason: (sum && sum.reason) || null,
                duration: (sum && sum.durStr) || null,
                durationSec: parseDurSec(sum && sum.durStr)
            });
            const contract = mgr && mgr.contract;
            if (contract && typeof contract === 'object') {
                curProfile.contract = {
                    schema: contract.schema || null,
                    rulesId: contract.rulesId || null,
                    coreHash: contract.coreHash || null,
                    harnessHash: contract.harnessHash || null
                };
            }
            const players = meta.players || [];
            for (const s of (curProfile.seats || [])) {
                const hp = players.find(p => (s.id && p.id === s.id) || (s.name && p.name === s.name));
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
        const series = this.game && this.game.arenaSeries;
        if (series && series.total > 1) {
            series._evalRecords = series._evalRecords || [];
            series._evalProfiles = series._evalProfiles || [];
            series._evalRecordedRounds = series._evalRecordedRounds || new Set();
            if (!series._evalRecordedRounds.has(series.round)) {
                series._evalRecordedRounds.add(series.round);
                for (const ev of curEvals) series._evalRecords.push(ev);
                if (curProfile) series._evalProfiles.push(curProfile);
            }
            return {
                evalRecords: series._evalRecords.slice(),
                telemetryProfiles: series._evalProfiles.slice(),
                baseId: `series-${series.total}m-${(rec && rec.matchId) || 'war'}`
            };
        }
        return {
            evalRecords: curEvals,
            telemetryProfiles: curProfile ? [curProfile] : [],
            baseId: (rec && rec.matchId) || 'match-war'
        };
    }

    updateSeatEvaluationSummary(snapshot, rec) {
        const card = document.getElementById('summaryEvalCard');
        if (snapshot || typeof WarSeatSurveyEngine === 'undefined') {
            if (card) card.style.display = 'none';
            return;
        }
        const bundle = this._collectEvaluationBundle(rec);
        const records = [];
        const q1aRecords = [];
        const missingSurveys = bundle.evalRecords.map(ev => WarSeatSurveyEngine.missingSurveyOf(ev)).filter(Boolean);
        // Named in the card too (b1458): a refused survey left the table one seat short.
        const missingHtml = list => list.map(m => `<p class="summary-eval-missing">${this.escapeHtml(t('sum.evalMissing', {
            seat: m.label || m.model || m.seat_id || '?', parts: m.missing.join(', '), why: m.error || t('sum.evalNoAnswer') }))}</p>`).join('');
        for (const ev of bundle.evalRecords) {
            if (ev && ev.q1 && typeof ev.q1 === 'object') records.push(ev.q1);
            if (ev && ev.q2 && typeof ev.q2 === 'object') records.push(ev.q2);
            if (ev && typeof ev.q1a === 'string' && ev.q1a.trim()) {
                const q1Meta = (ev.q1 && ev.q1.meta && typeof ev.q1.meta === 'object') ? ev.q1.meta : {};
                const q2Meta = (ev.q2 && ev.q2.meta && typeof ev.q2.meta === 'object') ? ev.q2.meta : {};
                q1aRecords.push({
                    schema: (typeof WarSeatSurveySpec !== 'undefined' && WarSeatSurveySpec.VERSIONS.q1a) || 'war-q1a-v1',
                    scope: ev.scope || (ev.q1 && ev.q1.scope) || 'match',
                    match_id: (ev.q1 && ev.q1.match_id) || ev.matchId || null,
                    seat_id: q1Meta.seat_id || q2Meta.seat_id || ev.seatId || null,
                    telemetry_seat_id: ev.seatId || null,
                    seat_mode: ev.seatMode || q1Meta.seat_mode || null,
                    captured_at: ev.at || null,
                    text: ev.q1a
                });
            }
        }
        if (!records.length) {
            this._lastEvalReport = null;
            if (card) {
                card.innerHTML = missingSurveys.length
                    ? `<div class="summary-eval-head"><strong>${this.escapeHtml(t('sum.evalCardTitle'))}</strong></div>${missingHtml(missingSurveys)}` : '';
                card.style.display = missingSurveys.length ? '' : 'none';
            }
            return;
        }
        let report;
        try {
            report = WarSeatSurveyEngine.evaluateResponses({
                records,
                q1aRecords,
                missingSurveys,
                telemetryProfiles: bundle.telemetryProfiles
            });
        } catch (e) {
            console.warn('[eval-survey] browser report build failed', e);
            this._lastEvalReport = null;
            if (card) card.style.display = 'none';
            return;
        }
        this._lastEvalReport = { report, baseId: bundle.baseId };

        // Auto-save the complete offline HTML report AND portable re-poolable JSON archive
        // once the single match or final series round finishes (staggered after transcript auto-save).
        const series = this.game && this.game.arenaSeries;
        const isFinalRound = !series || !(series.round < series.total);
        const htmlFilename = `war-seat-eval-${bundle.baseId}.html`;
        const autoSavedSummary = `${htmlFilename} + .json`;
        let autoSavedFile = (this._lastAutoSavedEvalId === bundle.baseId) ? autoSavedSummary : null;
        if (isFinalRound && this.postMatchSurveyEnabled() && this._lastAutoSavedEvalId !== bundle.baseId) {
            this._lastAutoSavedEvalId = bundle.baseId;
            autoSavedFile = autoSavedSummary;
            setTimeout(() => {
                try { this.downloadSeatEvalHtml({ auto: true }); }
                catch (e) { console.warn('[eval-survey] auto-save HTML failed', e); }
            }, 450);
            setTimeout(() => {
                try { this.downloadSeatEvalJson({ auto: true }); }
                catch (e) { console.warn('[eval-survey] auto-save JSON failed', e); }
            }, 950);
        }

        if (card) {
            const esc = s => this.escapeHtml(String(s == null ? '' : s));
            const rows = (report.seats || []).map(s => {
                const pos = s.q1 && s.q1.positiveExperience != null ? s.q1.positiveExperience.toFixed(1) : '-';
                const war = s.q1 && s.q1.taskPreference ? `${s.q1.taskPreference.warShare}%` : '-';
                const ux = s.q2 && s.q2.gameLayerUsability != null ? s.q2.gameLayerUsability.toFixed(1) : '-';
                const arch = (s.q1 && s.q1.archetype) || '-';
                const ws = s.telemetry && s.telemetry.warScore != null ? s.telemetry.warScore.toFixed(1) : '-';
                return `<tr><td><strong>${esc(s.label)}</strong></td><td>${esc(s.meta.outcome || '-')}</td>`
                    + `<td class="num">${esc(ws)}</td><td class="num">${esc(pos)}</td>`
                    + `<td class="num">${esc(war)}</td><td class="num">${esc(ux)}</td><td>${esc(arch)}</td></tr>`;
            }).join('');
            const savedNote = autoSavedFile
                ? `<p class="summary-eval-saved">${esc(t('sum.evalAutoSaved', { file: autoSavedFile }))}</p>`
                : '';
            card.innerHTML = `<div class="summary-eval-head"><strong>${esc(t('sum.evalCardTitle'))}</strong>`
                + `<div class="summary-eval-actions">`
                + `<button type="button" title="${esc(t('sum.evalDownloadHtmlTip'))}" onclick="game.ui.downloadSeatEvalHtml()">${esc(t('sum.evalDownloadHtml'))}</button>`
                + `<button type="button" title="${esc(t('sum.evalDownloadJsonTip'))}" onclick="game.ui.downloadSeatEvalJson()">${esc(t('sum.evalDownloadJson'))}</button>`
                + `<button type="button" title="${esc(t('sum.evalDownloadSheetsTip'))}" onclick="game.ui.downloadSeatEvalSheets()">${esc(t('sum.evalDownloadSheets'))}</button>`
                + `</div></div>`
                + savedNote
                + missingHtml(report.missingSurveys || [])
                + `<table class="summary-eval-table"><thead><tr><th>Seat</th><th>Outcome</th><th class="num">WAR</th>`
                + `<th class="num">Pos. Exp.</th><th class="num">WAR Pref</th><th class="num">Game UX</th><th>Archetype</th></tr></thead>`
                + `<tbody>${rows}</tbody></table>`;
            card.style.display = '';
        }
    }

    _downloadTextBlob(content, mime, filename) {
        if (typeof document === 'undefined' || !document.body || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    downloadSeatEvalHtml(opts = null) {
        if (!this._lastEvalReport || typeof WarSeatSurveyEngine === 'undefined') {
            if (!(opts && opts.auto)) this.showErrorMessage(t('sum.saveNoData'));
            return;
        }
        const html = WarSeatSurveyEngine.renderHtmlReport(this._lastEvalReport.report);
        this._downloadTextBlob(html, 'text/html;charset=utf-8', `war-seat-eval-${this._lastEvalReport.baseId}.html`);
        if (!(opts && opts.auto)) this.showInfoMessage(t('sum.saveDone'));
    }

    downloadSeatEvalJson(opts = null) {
        if (!this._lastEvalReport) {
            if (!(opts && opts.auto)) this.showErrorMessage(t('sum.saveNoData'));
            return;
        }
        const json = JSON.stringify(this._lastEvalReport.report, null, 2);
        this._downloadTextBlob(json, 'application/json;charset=utf-8', `war-seat-eval-${this._lastEvalReport.baseId}.json`);
        if (!(opts && opts.auto)) this.showInfoMessage(t('sum.saveDone'));
    }

    downloadSeatEvalSheets() {
        if (!this._lastEvalReport || typeof WarSeatSurveyEngine === 'undefined') { this.showErrorMessage(t('sum.saveNoData')); return; }
        const sheets = (this._lastEvalReport.report.seats || [])
            .map(s => WarSeatSurveyEngine.renderSeatAnswerSheet(s))
            .join('\n\n---\n\n');
        this._downloadTextBlob(sheets + '\n', 'text/markdown;charset=utf-8', `war-seat-eval-${this._lastEvalReport.baseId}-sheets.md`);
        this.showInfoMessage(t('sum.saveDone'));
    }
}

// Die Startseite ist der einzige Ort, an dem ein Zuschauer sieht, welchen Stand
// er vor sich hat. Gefuellt aus denselben zwei Quellen, die auch ins Transkript
// gehen (build und promptVersion), damit die Anzeige nicht davon abweichen kann,
// was tatsaechlich gelaufen ist. Kein data-i18n auf den Werten: applyI18n
// ueberschreibt textContent, ein Sprachwechsel wuerde sie sonst leeren.
(function stampVersions() {
    const fill = () => {
        const b = document.getElementById('stampBuild');
        const p = document.getElementById('stampPrompt');
        if (b) b.textContent = UIManager.buildVersion() || '?';
        if (p) p.textContent = UIManager.ARENA_PROMPT_VERSION;
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill);
    else fill();
})();
