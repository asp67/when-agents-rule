// ---------------------------------------------------------------------------
// The analyzer's screen (build 1486): what is where, and what is drawn when.
//
// It had grown panel by panel -- three rows of controls above the map, two play buttons,
// three clocks, the charts, events and match data stacked in one column -- until the match
// itself had a third of the page. One rule sorts it now:
//
//   the top     which match this is: its seats (each is also the seat filter), its clock's
//               end, and the way to another one
//   the map     what is on it: the whole world, or what one seat could see
//   under it    time: one Play button, one clock, one line to move along
//   beside it   reading, one thing at a time: decisions, events, charts, the match
//
// Two ways to move through a match share that one Play button. Playback runs it again
// through its own rules (anResim* in js/ui.js); where a recording cannot be run again, or
// a reader wants to go decision by decision, it steps through the recorded pictures.
// Which of the two is the speed menu's business: "4x" is Playback, "1 per second" is not.
//
// The methods extend UIManager, as js/menu-studio.js does. What is read from the file is
// in js/analyzer.js; the stage, the replay and the decision panel are in js/ui.js.
// ---------------------------------------------------------------------------
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const TABS = ['decisions', 'events', 'charts', 'match'];
    const FILTERS = [['all', 'an.fAll'], ['battles', 'an.fBattles'], ['rejected', 'an.fRejected'], ['planned', 'an.fPlanned'], ['missed', 'an.fMissed']];
    const SPEEDS = [1, 2, 4, 8, 16, 32], TOP = 64, RATES = [0.5, 1, 2, 4];
    // A second is over when it is, give or take the rounding of a step.
    const mmss = t => { const s = t + .05; return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
    const ICONS = {
        play: '<path d="M8 5.2l11 6.8-11 6.8z" fill="currentColor" stroke="none"/>',
        pause: '<path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z" fill="currentColor" stroke="none"/>',
        again: '<path d="M5 11a7 7 0 1 1 1.6 5.4M5 5v6h6"/>',
    };
    const icon = name => '<svg class="an-svg" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>';

    Object.assign(UIManager.prototype, {
        anEsc(s) { return this.escapeHtml(String(s == null ? '' : s)); },
        anSeatName(s) { return (s && (s.name || s.model || this.anCivName(s.civ))) || '?'; },

        // ---- The page as a whole --------------------------------------------------------
        anRender() {
            const a = this.analyzer, body = $('anBody'), empty = $('anEmpty');
            if (!body || !empty) return;
            const has = !!(a && a.order && a.order.length);
            body.style.display = has ? '' : 'none';
            empty.style.display = has ? 'none' : '';
            this.anRenderTop(has);
            if (!has) { this.anRenderEmpty(); return; }
            // A re-simulation belongs to the file it was started on; a new file ends it.
            if (this._anResim && this._anResim.inputs !== a.inputs) this.anResimStop(false);
            this.applyViewPreferences();
            const cur = a.current();
            this.anRenderWonder(cur);
            this.anRenderTab();
            this.anMountStage();
            if (!this._anResim || this._anResim.peek) this.anShowRecorded(cur);
            this.anRenderHud(cur);
            this.anAskReplay(a);
            this.anRenderDeck();
        },
        // The recorded picture of a decision, built once: opening a tab or typing in the
        // search box used to rebuild the whole stage under the reader.
        anShowRecorded(rec) {
            const a = this.analyzer, on = this._anStaged;
            if (on && on.rec === rec && on.union === a.union) return;
            this._anStaged = { rec, union: a.union };
            this.anBuildStage(rec);
        },

        // ---- The top: which match ---------------------------------------------------------
        anRenderTop(has) {
            const seats = $('anSeats'), note = $('anNotice'), a = this.analyzer, esc = s => this.anEsc(s);
            this.anBackLabel();
            const link = $('anCopyLinkBtn');
            if (link) link.hidden = !has || !this.anMomentLink();
            if (!seats) return;
            if (!has) { seats.innerHTML = '<h1 class="an-name">' + esc(t('anv.title')) + '</h1>'; if (note) note.hidden = true; return; }
            const won = ((a.results && a.results.ranking) || []).find(r => r.isWinner);
            const rows = [...a.seats.values()].sort((x, y) => (x.seat || 0) - (y.seat || 0));
            const html = rows.map(s => {
                const on = a.seatFilter === s.id, name = this.anSeatName(s), winner = won && won.playerId === s.id;
                const tip = t(on ? 'anv.everyone' : 'anv.only', { s: name }) + ' · ' + this.anCivName(s.civ) + (winner ? ' · ' + t('anv.winner') : '');
                return '<button type="button" class="an-who' + (on ? ' is-on' : a.seatFilter ? ' is-off' : '') + '" aria-pressed="' + on + '" title="' + esc(tip) + '" onclick="game.ui.anSetSeat(' + this.jsArg(on ? '*' : s.id) + ')">'
                    + this.teamDotHtml(s.seat, 13) + this.seatLogoHtml(s.seat, 24) + '<span>' + esc(name) + '</span>' + (winner ? '<i aria-label="' + esc(t('anv.winner')) + '">' + HudIcons.mark('trophy') + '</i>' : '') + '</button>';
            }).join('');
            if (seats._html !== html) { seats._html = html; seats.innerHTML = html; }
            // What a reader must know before trusting the picture; the rest is in the Match tab.
            const st = a.stats(), h = a.header || {}, warn = [];
            if (h.mode === 'campaign') warn.push(t('an.campaignMode'));
            if (!a.results || !a.timeline) warn.push(t('an.partial'));
            if (st.interventions) warn.push(t('an.interventions', { n: st.interventions }));
            if (st.parseErrors) warn.push(t('an.parseErrors', { n: st.parseErrors }));
            if (note) { note.hidden = !warn.length; note.textContent = warn[0] ? warn[0] + (warn.length > 1 ? ' +' + (warn.length - 1) : '') : ''; note.title = warn.join('\n'); }
        },
        // Nothing open yet: the choice of matches is the page.
        anRenderEmpty() {
            const a = this.analyzer, box = $('anEmpty');
            // A file with a header but no turns is a match that recorded nothing, not a broken
            // file: it says which it is.
            const said = a && a.fileName ? '<p class="an-said">' + this.anEsc(t('an.noTurns', { f: a.fileName, e: a.parseErrors })) + '</p>' : '';
            box.innerHTML = this._anLoading ? '<p class="an-said" role="status">' + this.anEsc(t('an.loadingSample')) + '</p>' : said + this.anMatchesHtml();
        },

        // ---- Another match ------------------------------------------------------------------
        // One line per match from the index beside the samples; adding one is an entry there.
        anMatchesHtml() {
            const esc = s => this.anEsc(s), list = this._sampleIndex || [], open = this.analyzer && this.analyzer.header && this.analyzer.header.matchId;
            const day = d => { try { return new Date(d).toLocaleDateString(getUiLang(), { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } };
            const rows = list.slice().sort((x, y) => (y.date || 0) - (x.date || 0)).map(m => {
                const pace = m.turnBased ? t('an.turnBased') + (m.lockstepSliceMs ? ' · ' + t('lu.lockstep', { n: m.lockstepSliceMs / 1000 }) : '') : t('an.realTime');
                const who = (m.players || []).slice().sort((x, y) => (x.seat || 0) - (y.seat || 0)).map(p => '<span>' + this.teamDotHtml(p.seat, 10) + esc(p.model === 'ki' && (!p.name || p.name === 'ki') ? t('opp.ruleBased') : p.name || p.model || p.civ) + (p.winner ? ' ' + HudIcons.mark('trophy') : '') + '</span>').join('');
                return '<li><button type="button" class="an-match"' + (open && m.matchId === open ? ' aria-current="true"' : '') + ' onclick="game.ui.anPickMatch(' + this.jsArg(m.file) + ')"><span class="an-match-who">' + (who || esc(m.winner)) + '</span>'
                    + '<span class="an-match-meta">' + [m.date ? day(m.date) : '', m.duration, pace].filter(Boolean).map(esc).join(' · ') + '</span></button></li>';
            }).join('');
            return '<label class="an-pick"><input type="file" accept=".jsonl,.json,.txt" onchange="game.ui.anLoadFile(this)"><b>' + esc(t('anv.own')) + '</b><span>' + esc(t('anv.ownTip')) + '</span></label>'
                + (rows ? '<h2>' + esc(t('anv.recorded', { n: list.length })) + '</h2><ol class="an-matches">' + rows + '</ol>' : '');
        },
        anMatchesOpen() {
            const d = $('anMatches');
            if (!d) return;
            const fill = () => { d.querySelector('.an-dialog-body').innerHTML = this.anMatchesHtml(); };
            fill();
            this.anLoadSampleIndex().then(fill);
            if (d.showModal && !d.open) d.showModal();
        },
        anMatchesClose() { const d = $('anMatches'); if (d && d.open) d.close(); },
        // Once the index is read, wherever it is shown.
        anFillSamplePicker() { if (this.benchInAnalyzer && this.benchInAnalyzer() && !(this.analyzer && this.analyzer.order && this.analyzer.order.length)) this.anRender(); },
        anPickMatch(file) { this.anMatchesClose(); if (file) this.anLoadSample(file); },

        // ---- The map: what is on it ------------------------------------------------------------
        // The whole world as it was (Playback), every seat's last report, or what the seat
        // that decided could see. The last two are different claims and say which they are.
        anRenderHud(cur) {
            const hud = $('anStageHud'), a = this.analyzer, rs = this._anResim, esc = s => this.anEsc(s);
            if (!hud || !a) return;
            const live = !!rs && !rs.peek, seat = this.anSeatName(a.seats.get(cur && cur.playerId));
            const view = live || (rs && rs.peek === 'jump') ? 'live' : a.union ? 'all' : 'seat', can = !!rs || this.anCanReplay();
            const opts = [['live', t('anv.viewLive')], ['all', t('anv.viewAll')], ['seat', t('anv.viewSeat', { s: seat })]].filter(([k]) => k !== 'live' || can);
            hud.innerHTML = '<select id="anView" class="an-pill" aria-label="' + esc(t('anv.view')) + '" title="' + esc(t(view === 'all' ? 'an.viewAll' : 'anv.view')) + '" onchange="game.ui.anSetView(this.value)">'
                + opts.map(([k, label]) => '<option value="' + k + '"' + (k === view ? ' selected' : '') + '>' + esc(label) + '</option>').join('') + '</select>'
                + '<button type="button" data-an-auto-camera class="an-pill' + (a.autoCam ? ' is-on' : '') + '" aria-pressed="' + !!a.autoCam + '"' + (this.anRecordedShots(a) ? ' title="' + esc(t('anv.autoRecorded')) + '"' : '') + ' onclick="game.ui.anToggleAutoCam()">' + esc(t('an.autoCam')) + '</button>';
        },
        // How many shots of the match's own auto camera the recording has (js/camera-log.js).
        anRecordedShots(a) {
            const lines = (a && a.camera) || [];
            if (!this._anShots || this._anShots.lines !== lines || this._anShots.of !== lines.length)
                this._anShots = { lines, of: lines.length, n: lines.filter(l => l && l.shot !== 'hand' && l.cut !== false).length };
            return this._anShots.n;
        },
        anSetView(v) {
            const a = this.analyzer, rs = this._anResim;
            if (!a) return;
            this.anStopPlay();
            if (v === 'live') {
                if (!rs) { this.anResimStart(this.anResimStepAtSec(this.anClockSec()) || 0); return; }
                if (rs.peek === 'view') {
                    // Back into the world: where it stood, or where the reader has gone since.
                    const moved = rs.peekAt !== a.cursor, step = moved ? this.anResimStepAtSec(this.anClockSec()) : rs.step;
                    rs.peek = 'jump'; rs.seekTo = rs.target = step; rs.busy = true;
                    rs.worker.postMessage({ type: 'to', step });
                }
            } else {
                a.union = v === 'all';
                if (rs) { rs.playing = false; rs.peek = 'view'; rs.peekAt = a.cursor; }
            }
            this.anRender();
        },

        // ---- Time: one Play button, one clock, one line ---------------------------------------
        // Whether this recording can be run again: asked once per file, in the background.
        anAskReplay(a) {
            if (this._anReplay && this._anReplay.inputs === a.inputs) return;
            const mine = this._anReplay = { inputs: a.inputs, why: a.inputs && a.inputs.length ? null : 'noInputs', known: false };
            this.anResimCheck().then(why => {
                if (this._anReplay !== mine) return;
                mine.known = true; mine.why = typeof why === 'string' ? why : null;
                this.anRenderHud(a.current()); this.anRenderDeck();
                if (this.anTab() === 'match') this.anRenderTab();
            });
        },
        // "1x" is the match at the pace it was played at. The replay counts in the rules' own
        // speed, of which a match has two as a rule and four when it was started at double:
        // the menu's 4x was the match's plain pace for the one and double for the other.
        // A match whose speed was changed on the way has the pace of the moment on the map.
        anPace() {
            const a = this.analyzer, rs = this._anResim;
            if (!a || this.anResimStepAtSec(0, a) == null) return UIManager.stepsPerSec(a && a.header) / 20;
            const { perSec, changes } = a._timeMap;
            if (!changes.length) return perSec / 20;
            const step = rs ? (rs.seekTo != null ? rs.seekTo : rs.step) : this.anResimStepAtSec((a.current() || {})._sec || 0, a);
            let pace = UIManager.stepsPerSec(a.header) / 20;
            for (const [at, speed] of changes) if (at <= step) pace = speed;
            return pace;
        },
        // Where Playback starts out: as it was watched if the camera of that is recorded, else
        // as fast as its sounds can still be told apart.
        anReplaySpeed() { const n = this._anSpeed || (this.anRecordedShots(this.analyzer) ? 1 : Math.max(1, 4 / this.anPace())); return this.anSpeeds().includes(n) ? n : this.anSpeeds().pop(); },
        // Only what the replay can hold: TOP is 1,280 steps a second, about half of what
        // this computer's class manages with nothing to draw.
        anSpeeds() { return SPEEDS.filter(n => n * this.anPace() <= TOP); },
        anCanReplay() { return !!(this._anReplay && !this._anReplay.why); },
        // Playback unless the reader chose to go decision by decision, or it cannot be had.
        anByDecision() { return this._anStepwise === true || !this.anCanReplay(); },
        // The match second on screen: the world's while Playback shows it, else the decision's.
        anClockSec() {
            const a = this.analyzer, rs = this._anResim, cur = a && a.current();
            if (!rs || rs.peek === 'view') return (cur && cur._sec) || 0;
            return this.anResimSecAtStep(rs.seekTo != null ? rs.seekTo : rs.peek ? rs.target : rs.step);
        },
        anPlay() {
            const rs = this._anResim;
            if (this._anPlayTimer) { this.anStopPlay(); this.anRenderDeck(); return; }
            if (rs && rs.peek === 'view') { if (this.anByDecision()) this.anTogglePlay(); else { rs.playing = true; this.anSetView('live'); } return; }
            if (rs) { this.anResimToggle(); return; }
            if (this.anByDecision()) this.anTogglePlay();
            else this.anResimStart(this.anResimStepAtSec(this.anClockSec()) || 0);
        },
        anSetSpeed(v) {
            const n = Number(String(v).slice(1)), rs = this._anResim, playing = !!this._anPlayTimer || !!(rs && rs.playing && !rs.peek);
            if (v[0] === 'x') {
                if (!this.anSpeeds().includes(n)) return;
                this.anStopPlay();
                this._anStepwise = false; this._anSpeed = n;
                if (rs) { rs.speed = n * this.anPace(); if (playing && rs.peek === 'view') { this.anPlay(); return; } } else if (playing) { this.anPlay(); return; }
            } else {
                this._anStepwise = true;
                if (rs && rs.peek !== 'view') { const go = rs.playing; this.anSetView('all'); this.anSetReplayRate(n); if (go) this.anTogglePlay(); return; }
                this.anSetReplayRate(n);
                return;
            }
            this.anRenderDeck();
        },
        // Any second of the match: the world goes there, or the last decision before it shows.
        anGoTo(sec) {
            const a = this.analyzer, rs = this._anResim;
            if (!a) return;
            this.anStopPlay();
            this._anEvent = null;
            const step = rs && rs.peek !== 'view' ? this.anResimStepAtSec(sec) : null;
            a.seekSeconds(sec);
            if (step != null) this.anResimSeek(step);
            this.anRender();
        },
        anTimelinePreview(v) { const out = $('anClock'); if (out) out.firstChild.textContent = mmss(Number(v)); },
        anTimelineRelease(v) { this._anScrubbing = false; this.anGoTo(Number(v)); },

        anRenderDeck() {
            const a = this.analyzer, deck = $('anDeck'), rs = this._anResim;
            if (!deck || !a || !a.order || !a.order.length) return;
            const esc = s => this.anEsc(s), total = a.durationSec(), at = Math.min(total, this.anClockSec());
            const live = !!rs && !rs.peek, over = live && rs.status === 'certified', bad = !!rs && (rs.status === 'failed' || rs.status === 'diverged');
            const playing = !!this._anPlayTimer || (!!rs && rs.peek !== 'view' && rs.playing && !bad);
            // Play, pause, or from the start.
            const play = $('anPlay'), face = over ? 'again' : playing ? 'pause' : 'play', label = t(over ? 'an.resimAgain' : playing ? 'an.pause' : 'an.resimPlay');
            if (play._face !== face) { play._face = face; play.innerHTML = icon(face); }
            play.setAttribute('aria-label', label); play.title = label;
            // The clock and the line. Neither moves under a reader who is dragging.
            const line = $('anTimeline'), clock = $('anClock');
            line.max = String(Math.max(1, Math.ceil(total)));
            if (!this._anScrubbing) { line.value = String(Math.round(at)); clock.firstChild.textContent = mmss(at); }
            line.setAttribute('aria-valuetext', mmss(at) + ' / ' + mmss(total));
            clock.lastChild.textContent = ' / ' + mmss(total);
            line.parentElement.style.setProperty('--at', (100 * at / Math.max(1, total)).toFixed(2) + '%');
            // How far a jump lands at once.
            line.title = rs && rs.indexed ? t('an.resimIndexed', { t: mmss(this.anResimSecAtStep(rs.indexed)) }) : '';
            line.parentElement.style.setProperty('--ready', (rs && rs.indexed ? Math.min(100, 100 * this.anResimSecAtStep(rs.indexed) / Math.max(1, total)) : 0).toFixed(2) + '%');
            this.anRenderSwimlane(a);
            // The speed menu, which also says why there is no Playback where there is none.
            const speed = $('anSpeed'), why = this._anReplay && this._anReplay.why, step = this.anByDecision(), rate = this.viewPreferences().rate, x = this.anReplaySpeed();
            const sig = [getUiLang(), why, step, rate, x].join(':');
            if (speed._sig !== sig) {
                speed._sig = sig;
                speed.title = t(why ? 'an.resim' + why[0].toUpperCase() + why.slice(1) : 'an.resimTip');
                const num = n => n.toLocaleString(getUiLang());
                speed.innerHTML = '<optgroup label="' + esc(t('an.resim') + (why ? ': ' + t('anv.not_' + why) : '')) + '">' + this.anSpeeds().map(n => '<option value="x' + n + '"' + (why ? ' disabled' : '') + (!step && n === x ? ' selected' : '') + '>' + n + '×</option>').join('') + '</optgroup>'
                    + '<optgroup label="' + esc(t('anv.byDecision')) + '">' + RATES.map(n => '<option value="d' + n + '"' + (step && n === rate ? ' selected' : '') + '>' + esc(t('anv.perSec', { n: num(n) })) + '</option>').join('') + '</optgroup>';
            }
            this.anRenderNote();
        },
        // What the reader is waiting for, over the map, with a bar; gone when there is nothing.
        anRenderNote() {
            const note = $('anNote'), rs = this._anResim;
            if (!note) return;
            let text = '', frac = null, bad = false;
            if (rs && rs.peek !== 'view') {
                if (rs.status === 'failed') { bad = true; text = t('an.resimFailed', { e: rs.problem || '?' }); }
                else if (rs.status === 'diverged') { bad = true; text = t('an.resimDiverged', { t: mmss(this.anResimSecAtStep(rs.divergedAt || rs.step)), s: rs.divergedAt, n: rs.divergedSeq }); }
                else if (rs.status === 'loading' && rs.loaded && rs.loaded.read < rs.loaded.files) {
                    frac = rs.loaded.read / rs.loaded.files;
                    text = t(rs.checkpoint ? 'an.resimFetching' : 'an.resimReading', { b: rs.checkpoint && rs.checkpoint.build, n: rs.loaded.read, m: rs.loaded.files });
                } else if (rs.status === 'loading') text = t('an.resimLoading');
                else if (rs.seekTo != null) {
                    const from = rs.progressFrom != null ? rs.progressFrom : rs.step, at = rs.progress != null ? rs.progress : from;
                    frac = rs.seekTo > from ? Math.max(0, (at - from) / (rs.seekTo - from)) : null;
                    text = t(rs.peek ? 'anv.catching' : 'anv.going', { t: mmss(this.anResimSecAtStep(rs.seekTo)), p: frac == null ? 0 : Math.floor(100 * frac) });
                }
            }
            note.hidden = !text;
            if (!text) return;
            note.classList.toggle('is-bad', bad);
            note.classList.toggle('is-busy', !bad && frac == null);
            note.firstChild.textContent = text;
            note.lastChild.style.setProperty('--done', frac == null ? '' : (100 * Math.min(1, frac)).toFixed(1) + '%');
        },
        // The marks along the line, at the second they happened: fights, ages and Wonders; and
        // while the list shows only the harness errors or the new plans, those instead.
        anRenderSwimlane(a) {
            const host = $('anSwimlane');
            if (!host) return;
            // A file with nothing to mark shows no marks, not those of the file before it.
            if (!a || !a.order || a.order.length < 2) { host.innerHTML = ''; this._anSwimSig = null; return; }
            const own = a.filter === 'rejected' || a.filter === 'planned' ? a.filter : '';
            const sig = [a.fileName, a.order.length, a.seatFilter, own, getUiLang()].join(':');
            if (this._anSwimSig === sig) return;
            this._anSwimSig = sig;
            const total = Math.max(1, a.durationSec()), ticks = [];
            const add = (sec, kind, label, call) => ticks.push('<button type="button" tabindex="-1" class="an-swim-tick is-' + kind + '" style="left:' + (100 * Math.min(total, sec) / total).toFixed(2) + '%" title="' + this.anEsc(mmss(sec) + ' · ' + label) + '" onclick="game.ui.' + call + '"></button>');
            if (own) a.order.forEach((r, i) => {
                if (r.type || (a.seatFilter && r.playerId !== a.seatFilter)) return;   // a marker is no turn of a model
                if (own === 'rejected' ? a.hasError(r) : r._planNew) add(r._sec, own === 'rejected' ? 'error' : 'plan', (r.name || r.playerId || '') + ' (' + t(own === 'rejected' ? 'log.rejected' : 'log.plan') + ')', 'anScrub(' + i + ')');
            });
            else for (const c of a.chapters || []) {
                if (!c || c.t == null || !this.anChapterShown(c, 'all')) continue;
                const kind = /^wonder/.test(c.kind) ? 'wonder' : c.kind === 'battle' ? 'battle' : c.kind === 'age' ? 'age' : null;
                if (kind) add(c.t, kind, this.anChapterPlain(c), 'anJumpEvent(' + Number(c.t) + ')');
            }
            host.innerHTML = ticks.join('');
        },

        // ---- Beside the map: one thing at a time ---------------------------------------------
        anTab() { const tab = this.viewPreferences().tab; return TABS.includes(tab) ? tab : 'decisions'; },
        anShowTab(tab) {
            const p = this.viewPreferences();
            if (!TABS.includes(tab)) return;
            const wide = p.side;
            p.tab = tab; p.side = true;
            this.saveViewPreferences(); this.applyViewPreferences();
            if (!wide) this.game.renderer.onWindowResize();
            this.anRenderTab();
        },
        anTabKey(ev) {
            const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
            if (!d) return;
            ev.preventDefault(); ev.stopPropagation();
            this.anShowTab(TABS[(TABS.indexOf(this.anTab()) + d + TABS.length) % TABS.length]);
            document.querySelector('#anTabs [aria-selected="true"]').focus();
        },
        anToggleSide() {
            const p = this.viewPreferences();
            p.side = !p.side;
            this.saveViewPreferences(); this.applyViewPreferences();
            this.game.renderer.onWindowResize();
            if (p.side) this.anRenderTab();
        },
        anRenderTab() {
            const a = this.analyzer, tab = this.anTab();
            if (!a || !a.order || !a.order.length) return;
            document.querySelectorAll('#anTabs [role="tab"]').forEach(b => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
            document.querySelectorAll('#anSide > [role="tabpanel"]').forEach(p => { p.hidden = p.id !== 'anTab_' + tab; });
            if (!this.viewPreferences().side) return;
            if (tab === 'decisions') this.anRenderDecisions(a);
            else if (tab === 'events') this.anRenderEvents(a);
            else if (tab === 'charts') this.anRenderCharts(a);
            else this.anRenderMatch(a);
        },

        // The decisions: a filter, a search, the list, and the one that is open.
        anRenderDecisions(a) {
            const esc = s => this.anEsc(s), cur = a.current(), sel = $('anFilterSel'), box = $('anSearch'), list = $('anList');
            const sig = [a.fileName, a.order.length, a.filter, a.seatFilter, a.textFilter, getUiLang()].join('\u0001');
            if (list._sig !== sig || list._of !== a.order) {
                list._sig = sig; list._of = a.order;
                const keep = a.filter;
                sel.innerHTML = FILTERS.map(([k, key]) => { a.filter = k; const n = a.visible().length; return '<option value="' + k + '"' + (k === keep ? ' selected' : '') + '>' + esc(HudIcons.plain(t(key))) + ' (' + n + ')</option>'; }).join('');
                a.filter = keep;
                if (document.activeElement !== box) box.value = a.textFilter || '';
                const at = new Map(a.order.map((r, i) => [r, i]));
                list.innerHTML = a.visible().map(r => this.anRowHtml(a, r, at.get(r))).join('') || '<div class="an-none">' + esc(t('an.noneMatch')) + '</div>';
            }
            const was = list.querySelector('.is-cur'), now = list.querySelector('[data-i="' + a.cursor + '"]');
            if (was !== now) { if (was) { was.classList.remove('is-cur'); was.removeAttribute('aria-current'); } if (now) { now.classList.add('is-cur'); now.setAttribute('aria-current', 'true'); } }
            // Kept in view without moving anything but the list.
            if (now) { const y = now.offsetTop - list.offsetTop; if (y < list.scrollTop || y + now.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = y - list.clientHeight / 3; }
            const detail = $('anDetail'), html = this.anDetailHtml(cur);
            if (detail._html !== html) { if (detail._rec !== cur) detail.scrollTop = 0; detail._html = html; detail._rec = cur; detail.innerHTML = html; }
            this.anBindDetail();
        },
        anRowHtml(a, r, i) {
            const esc = s => this.anEsc(s), seat = a.seats.get(r.playerId) || {};
            const row = (cls, act, flags = '', html = false) => '<button type="button" tabindex="-1" class="an-row' + cls + '" data-i="' + i + '" onclick="game.ui.anSeek(' + i + ')"><span class="an-t">' + esc(mmss(r._sec)) + '</span>' + this.teamDotHtml(seat.seat, 9) + '<span class="an-act">' + (html ? act : esc(act)) + '</span>' + flags + '</button>';
            if (r.type === 'round_missed') return row(' is-missed', HudIcons.mark('missed') + esc(t('an.rowMissed')), '', true);
            // A closing statement is no move, and must not be dressed as one (or as malformed).
            if (r.type === 'final_word') return row(' is-final', HudIcons.mark('talk') + esc(t('an.rowFinal')), '', true);
            // A batched turn is labelled by its first command with a count beside it. One with no
            // command is named for what it was; only a genuinely broken one is called malformed.
            const cmds = a.commandsOf(r), act = cmds.length ? cmds[0].action : (r.parsed && r.parsed.action), more = cmds.length - 1, bad = a.hasError(r);
            const flag = (sign, key) => '<span class="an-flag" title="' + esc(t(key)) + '">' + sign + '</span>';
            return row(bad ? ' is-bad' : '', typeof act === 'string' ? act.replace(/_/g, ' ') : this.anTurnKindLabel(a.turnKind(r)),
                (more > 0 ? '<span class="an-more" title="' + esc(t('an.plusMore', { n: more })) + '">+' + more + '</span>' : '')
                + (r.state && r.state.battles && r.state.battles.length ? flag(HudIcons.mark('army'), 'anv.inCombat') : '') + (r._planNew ? flag(HudIcons.mark('plan'), 'an.rewritten') : '') + (bad ? flag('✕', 'log.rejected') : ''));
        },

        // The events: the five heaviest first, then all of them by kind.
        anBigMoments(a) {
            const big = a.chronicle.length && typeof WarMoments !== 'undefined' ? WarMoments.pick(a.chronicle, 5).map(m => a.chapters.find(c => c.ev === m.event)).filter(Boolean) : [];
            // A file without a chronicle has its chapters, of which the decisive ones count.
            return big.length ? big : a.chapters.filter(c => c.weight === 3).slice(-5);
        },
        anRenderEvents(a) {
            const host = $('anChapters'), esc = s => this.anEsc(s), f = this._anChFilter || 'key';
            const sig = [a.fileName, a.order.length, a.seatFilter, f, getUiLang()].join('\u0001');
            if (host._sig === sig && host._of === a.order) return;
            host._sig = sig; host._of = a.order;
            const line = (c, cls = '') => '<button type="button" class="an-chapter an-ch-' + esc(c.kind) + cls + '" onclick="game.ui.anJumpEvent(' + Number(c.t) + ')"><span class="an-t">' + esc(mmss(c.t)) + '</span><i aria-hidden="true">' + esc(c.icon) + '</i><span class="an-ch-txt">' + this.anChapterHtml(c) + '</span></button>';
            const none = '<div class="an-none">' + esc(t('an.noneMatch')) + '</div>', big = a.seatFilter ? [] : this.anBigMoments(a);
            const chips = ['key', 'fights', 'buildings', 'all'].map(k => '<button type="button" class="an-chip' + (k === f ? ' is-on' : '') + '" aria-pressed="' + (k === f) + '" onclick="game.ui.anSetChFilter(\'' + k + '\')"' + (k === 'key' ? ' title="' + esc(t('an.chKeyTip')) + '"' : '') + '>' + esc(t('an.ch_' + k)) + ' <span class="an-ch-n">' + a.chapters.filter(c => this.anChapterShown(c, k)).length + '</span></button>').join('');
            host.innerHTML = !a.chapters.length ? none
                : (big.length ? '<h2>' + esc(t('anv.big')) + '</h2>' + big.map(c => line(c, ' is-big')).join('') + '<h2>' + esc(t('anv.events')) + '</h2>' : '')
                + '<div class="an-ch-filters" role="group">' + chips + '</div>' + (a.chapters.filter(c => this.anChapterShown(c, f)).map(c => line(c)).join('') || none)
                + '<details class="an-video"><summary>' + esc(t('anv.video')) + '</summary><p>' + esc(t('an.copyChaptersTip')) + '</p><label title="' + esc(t('an.chOffsetTip')) + '">' + esc(t('an.chOffset')) + ' <input type="number" id="anChapterOffset" step="1" value="' + esc(this._anChapterOffset || 0) + '" onchange="game.ui._anChapterOffset=this.value"></label>'
                + '<button type="button" class="an-chip" onclick="game.ui.anCopyChapters()">' + esc(t('an.copyChapters')) + '</button></details>';
        },

        anRenderCharts(a) {
            const box = $('anChartBox'), none = $('anNoChart');
            none.hidden = !!a.timeline;
            if (!a.timeline) { box.style.display = 'none'; return; }
            box.style.display = '';
            // Drawn at the panel's own width: a picture for 900 px squeezed into 450 squeezed its letters.
            const w = Math.round(Math.max(320, ($('anChartMain').clientWidth || 640)) / 20) * 20;
            this.renderSummaryChart({ timeline: a.timeline, players: a.chartPlayers(), mode: a.mode, el: this.AN_EL(), sigKey: 'an' + w, width: w, playheadSeconds: Math.round(this.anClockSec()) });
        },

        // The match: everything the file says about how it was set up, run and verified.
        anRenderMatch(a) {
            const esc = s => this.anEsc(s), h = a.header || {}, st = a.stats(), build = h.build || (a.results && a.results.build), rs = this._anResim, can = this._anReplay || {};
            const date = h.startedAt || h.at || h.date, rows = [];
            const row = (key, v, warn) => { if (v != null && v !== '') rows.push('<tr' + (warn ? ' class="is-warn"' : '') + '><th scope="row">' + esc(t('anv.m_' + key)) + '</th><td>' + esc(v) + '</td></tr>'); };
            row('state', !a.results || !a.timeline ? t('an.partial') : '', true);
            row('mode', h.mode === 'campaign' ? t('an.campaignMode') : '', true);
            row('date', date ? new Date(date).toLocaleString(getUiLang(), { dateStyle: 'long', timeStyle: 'short' }) : '');
            row('length', mmss(st.duration));
            row('pace', h.turnBased == null ? '' : (h.turnBased ? t('an.turnBased') : t('an.realTime')) + (h.turnBased && h.lockstepSliceMs ? ' · ' + t('lu.lockstep', { n: h.lockstepSliceMs / 1000 }) : ''));
            const limit = (a.markers || []).find(m => m.type === 'match_event' && m.kind === 'roundLimit');
            row('roundLimit', limit ? limit.rounds : '');
            row('speed', h.simSpeed ? this.simSpeedLabel(h.simSpeed) + '×' : '');
            row('difficulty', h.difficulty);
            row('turns', st.total);
            row('missed', st.markers || '');
            row('interventions', st.interventions || '', true);
            row('adaptations', st.adaptations || '');
            row('unreadable', st.parseErrors || '', true);
            row('build', build);
            row('prompt', h.promptVersion);
            row('carryWord', h.finalWordCarry ? t('ms.on') : '');
            row('seed', h.mapSeed);
            // The seats' conditions ids, as the results screen showed them. A file from before
            // contracts were recorded says so rather than showing nothing.
            if (typeof WarConditions !== 'undefined' && h.schema) {
                const ids = a.contract ? [...new Set((a.contract.seats || []).map(s => WarConditions.id(WarConditions.seat(h, a.contract, s.playerId)) || '—'))] : [];
                row('conditions', ids.length ? ids.join(' / ') : t('sum.condNone'));
            }
            row('file', a.fileName);
            const n = rs ? (rs.inputsTotal || (rs.inputs || []).length) : (a.inputs || []).length;
            row('playback', can.why ? t(can.why === 'noInputs' ? 'an.resimNoInputs' : 'an.resimRulesChanged')
                : !rs ? t('anv.verifyReady', { n }) : rs.status === 'certified' ? t('an.resimCertified', { n })
                : rs.status === 'diverged' ? t('an.resimDiverged', { t: mmss(this.anResimSecAtStep(rs.divergedAt || rs.step)), s: rs.divergedAt, n: rs.divergedSeq })
                : t('anv.verifying', { n: rs.checked || 0, m: n }), rs && rs.status === 'diverged');
            const shots = this.anRecordedShots(a);
            row('camera', shots ? t('anv.cameraShots', { n: shots }) : '');
            row('rules', rs && rs.checkpoint ? t('an.resimCheckpoint', { b: rs.checkpoint.build }) : '');
            const html = '<table class="an-facts"><tbody>' + rows.join('') + '</tbody></table>' + this.anTaleHtml(), host = $('anTab_match');
            if (host._html !== html) { host._html = html; host.innerHTML = html; }
        },
    });
})();
