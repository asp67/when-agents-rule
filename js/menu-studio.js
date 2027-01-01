// ============================================================================
// When Agents Rule — Unified Menu Studio Engine (Build 1471)
// Extends UIManager.prototype with:
//   - 4 Themes (Antiquity, Verdant Green, Dark Purple, Host/Light)
//   - Bespoke SVG Icons (Civilizations, Difficulties, Map Sizes, Seat Badges)
//   - Floating (?) Detailed Help Frames (4-way smart placement + dialog top-layer)
//   - Persistent Global Nav Bar + Live Display & Sound Prefs Popover
//   - 2-Column Match Setup + Foldable Settings Rail + Sticky Runbar
//   - Synced Searchable Seat Controller Picker Modal
//   - Per-Seat Prompt Override & Live Red/Green Unified Diff Modals
//   - Editable 4-Column Side-by-Side Compare A/B Parity Workbench
//   - 3-Way Model Library (Cards / Rows / Matrix) + 5-Fold Live Inspector
// Uses delegated data-ms-* event handlers (zero inline handlers -> XSS-safe).
// ============================================================================
(function () {
    if (typeof UIManager !== 'function') return;

    const THEME_STORE = 'warMenuThemeV1';
    const THEMES = [
        { id: 'antiquity', dot: '#e4c78c', bg: '#141915', key: 'ms.theme.antiquity', subKey: 'ms.theme.antiquitySub' },
        { id: 'verdant',   dot: '#5cd6a3', bg: '#0c1713', key: 'ms.theme.verdant',   subKey: 'ms.theme.verdantSub' },
        { id: 'purple',    dot: '#caa2ff', bg: '#120e1b', key: 'ms.theme.purple',    subKey: 'ms.theme.purpleSub' },
        { id: 'host',      dot: '#3b82f6', bg: '#080a0f', key: 'ms.theme.host',      subKey: 'ms.theme.hostSub' }
    ];

    const MENU_SCREENS = new Set([
        'startScreen', 'gameModeScreen', 'arenaSetupScreen',
        'modelLibraryScreen', 'benchScreen', 'seasonScreen', 'tutorialScreen'
    ]);

    const UI_ICONS = {
        search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
        grid: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',
        list: '<path d="M3 6h18M3 12h18M3 18h18"/>',
        matrix: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18M9 4v16M15 4v16"/>',
        plus: '<path d="M4 12h16M12 4v16"/>',
        copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V3H3v13h2"/>',
        close: '<path d="m5 5 14 14m0-14L5 19"/>',
        down: '<path d="m5 9 7 7 7-7"/>',
        next: '<path d="m9 5 7 7-7 7"/>',
        back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
        bolt: '<path d="M13 2 4 14h7l-1 8 10-12h-7Z"/>',
        tune: '<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h6m4 0h8"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="11" cy="18" r="2"/>',
        book: '<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
        sliders: '<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h6m4 0h8"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="11" cy="18" r="2"/>',
        star: '<path d="m12 2 3.1 6.5 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z"/>',
        warn: '<path d="M12 3 2.5 19.5h19L12 3Z"/><path d="M12 9.5v4.5M12 17h.01"/>',
        check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
        backup: '<path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4"/>',
        compare: '<rect x="2" y="3" width="8" height="18" rx="1"/><rect x="14" y="3" width="8" height="18" rx="1"/>',
        server: '<rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><path d="M6 6.5h2M6 17.5h2"/>',
        cloud: '<path d="M6 18a5 5 0 0 1-.5-10 7 7 0 0 1 13 2 4 4 0 1 1 0 8Z"/>',
        mcp: '<path d="M9 8V3h6v5m-3 0v5M5 16v-3h14v3M2 16h6v5H2zm14 0h6v5h-6z"/>',
        custom: '<path d="M5 6h14v12H5zM2 9h3m14 0h3m-3 6h3M2 15h3"/>',
        code: '<path d="m7 6-5 6 5 6m10-12 5 6-5 6M14 3l-4 18"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
        map: '<path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3ZM9 3v15m6-12v15"/>',
        series: '<rect x="2" y="3" width="8" height="18" rx="1"/><rect x="14" y="3" width="8" height="18" rx="1"/>',
        record: '<path d="M3 3v18h18M8 16v-4m5 4V6m5 10V9"/>',
        prompt: '<path d="M3 4h18v13H9l-6 4ZM7 9h10m-10 4h6"/>',
        brain: '<rect x="5" y="5" width="14" height="14" rx="1"/><path d="M9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3"/>',
        trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/>',
        play: '<path d="M6 3v18l15-9Z"/>'
    };

    // Exact colored Civilization emblems from approved prototype (Greeks = Acropolis temple, Romans = SPQR Aquila Eagle)
    const CIV_SVGS = {
        random:   { color: 'var(--ms-sub)', svg: '<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" fill-opacity=".12"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/>' },
        egyptian: { color: '#e6be60',       svg: '<circle cx="12" cy="5.5" r="2.1" fill="currentColor" fill-opacity=".28"/><path d="M3 19L12 8.5L21 19Z" fill="currentColor" fill-opacity=".16"/><path d="M12 8.5L15.2 19"/>' },
        greek:    { color: '#7ab8f0',       svg: '<path d="M3 9L12 3.8L21 9Z" fill="currentColor" fill-opacity=".24"/><path d="M4 9h16M6.5 9v8.5M10.2 9v8.5M13.8 9v8.5M17.5 9v8.5M4 17.5h16M2.8 20h18.4"/>' },
        persian:  { color: '#e68c8c',       svg: '<path d="M7.5 4c4.8 1.8 6.8 4.4 6.8 8s-2 6.2-6.8 8" fill="currentColor" fill-opacity=".12"/><path d="M7.5 4v16"/><path d="M4.5 12h15m-3.2-3.2L19.5 12l-3.2 3.2"/>' },
        yamato:   { color: '#de96c8',       svg: '<path d="M3 6.2c5 1.5 13 1.5 18 0" stroke-width="2"/><path d="M5 10.2h14"/><path d="M7.8 7.6V20M16.2 7.6V20M12 7.6v2.6"/>' },
        roman:    { color: '#e67c70',       svg: '<path d="M10.8 7.2c.4-1.5 2-2 3-1l1.7.7-1.4.8" fill="currentColor" fill-opacity=".2"/><path d="M10.8 8.8C8.3 5.2 4.6 4.4 2.2 6.4c.9 2.3 2.5 3.9 4.7 4.7 1.3.5 2.7.8 3.9.9Z" fill="currentColor" fill-opacity=".24"/><path d="M13.2 8.8C15.7 5.2 19.4 4.4 21.8 6.4c-.9 2.3-2.5 3.9-4.7 4.7-1.3.5-2.7.8-3.9.9Z" fill="currentColor" fill-opacity=".24"/><path d="M10.8 8.8v4.2l1.2 1.8 1.2-1.8V8.8" fill="currentColor" fill-opacity=".28"/><path d="M7.5 15.8h9M12 14.8v6.2M9.5 21h5"/>' },
        viking:   { color: '#82cbb8',       svg: '<path d="M5.5 19L18.5 6M18.5 19L5.5 6"/><path d="M13.5 4.2c3.2.2 5.4 2.4 5.6 5.6L15 8.2Z" fill="currentColor" fill-opacity=".22"/><path d="M10.5 4.2C7.3 4.4 5.1 6.6 4.9 9.8L9 8.2Z" fill="currentColor" fill-opacity=".22"/>' },
        maya:     { color: '#9ad17b',       svg: '<path d="M9.2 5h5.6v3H9.2Z" fill="currentColor" fill-opacity=".22"/><path d="M7 8h10v3.5H7ZM5 11.5h14V15H5ZM3 15h18v4H3Z" fill="currentColor" fill-opacity=".12"/><path d="M10.5 8v11M13.5 8v11"/>' }
    };

    const DIFF_SVGS = {
        easy:   { color: '#9ad489', svg: '<circle cx="12" cy="7.5" r="3" fill="currentColor" fill-opacity=".25"/><path d="M12 2.2v1.6M17.2 7.5h1.6M5.2 7.5h1.6M15.8 3.8l1.1-1.1M8.2 3.8 7.1 2.7"/><path d="M2.5 19c3.2-3.5 6.3-4.6 9.5-2.6 3.2 2 6.3.9 9.5-2.4V20h-19Z" fill="currentColor" fill-opacity=".18"/>' },
        medium: { color: '#8fd0f7', svg: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8"/><path d="m9.5 5 2.5 2 2.5-2M9.5 19l2.5-2 2.5 2M5.2 11l2.8-1-.8-2.8M18.8 13l-2.8 1 .8 2.8M18.8 11l-2.8-1 .8-2.8M5.2 13l2.8 1-.8 2.8"/>' },
        hard:   { color: '#f2ac68', svg: '<circle cx="16.5" cy="6.5" r="2.8" fill="currentColor" fill-opacity=".26"/><path d="M2.5 18.5c3.5-5 7.5-5.5 11.5-2.2 2.5 2.1 5 2 7.5.2V20h-19Z" fill="currentColor" fill-opacity=".22"/><path d="M2.5 14.5c2.8-2.4 5.5-2.4 8.5-.4"/>' }
    };

    const MAP_GRID_SVGS = {
        '1200': '<rect x="3" y="3" width="18" height="18" rx="2" fill="currentColor" fill-opacity=".12"/><path d="M7.5 3v18M12 3v18M16.5 3v18M3 7.5h18M3 12h18M3 16.5h18" stroke-width="1.35"/>',
        '800': '<rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor" fill-opacity=".12"/><path d="M12 4v16M4 12h16" stroke-width="1.6"/>'
    };

    const SEAT_SHAPES_FALLBACK = [
        { fill: '#FFFFFF', rim: '#222222', shape: 'circle' },
        { fill: '#2979FF', rim: '#FFFFFF', shape: 'square' },
        { fill: '#FF3B30', rim: '#FFFFFF', shape: 'triangle' },
        { fill: '#00C853', rim: '#FFFFFF', shape: 'diamond' },
        { fill: '#00E5FF', rim: '#102028', shape: 'star' },
        { fill: '#FFD600', rim: '#222222', shape: 'cross' }
    ];
    const SEAT_SHAPE_MARK = {
        circle: '<circle cx="12" cy="12" r="8.2"/>',
        square: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/>',
        triangle: '<polygon points="12,3.4 21,19.4 3,19.4"/>',
        diamond: '<polygon points="12,2.8 21.2,12 12,21.2 2.8,12"/>',
        star: '<polygon points="12,2.8 14.8,8.7 21.2,9.5 16.5,14 17.7,20.4 12,17.3 6.3,20.4 7.5,14 2.8,9.5 9.2,8.7"/>',
        cross: '<polygon points="9.2,3.4 14.8,3.4 14.8,9.2 20.6,9.2 20.6,14.8 14.8,14.8 14.8,20.6 9.2,20.6 9.2,14.8 3.4,14.8 3.4,9.2 9.2,9.2"/>'
    };

    // Compare A/B parity field specifications (exact 4-column card layout + ? help keys)
    const PARITY_CORE = [
        { k: 'contextSize',    help: 'context',  labelKey: 'ar.fContextBudget', subKey: 'ms.cmp.ctxSub',   type: 'number', ph: '65536', min: 512, step: 512 },
        { k: 'maxTokens',      help: 'reply',    labelKey: 'ar.fMaxTokens',     subKey: 'ms.cmp.outSub',   type: 'number', ph: '8192',  min: 64,  step: 64 },
        { k: 'reasoning',      help: 'reason',   labelKey: 'ar.fReasoning',     subKey: 'ms.cmp.reasSub',  type: 'reasoning' },
        { k: 'minimizeTokens', help: 'history',  labelKey: 'ar.minimizeTokens', subKey: 'ms.cmp.histSub',  type: 'check' },
        { k: 'language',       help: 'language', labelKey: 'ar.fModelLang',     subKey: 'ms.cmp.langSub',  type: 'lang' }
    ];
    const PARITY_ADV = [
        { k: 'temperature',       help: 'sampling',    labelKey: 'ar.fTemperature',       subKey: 'ms.cmp.provDef', type: 'number', ph: '', min: 0, max: 2, step: 0.05 },
        { k: 'topP',              help: 'sampling',    labelKey: 'ar.fTopP',              subKey: 'ms.cmp.provDef', type: 'number', ph: '', min: 0, max: 1, step: 0.05 },
        { k: 'topK',              help: 'sampling',    labelKey: 'ar.fTopK',              subKey: 'ms.cmp.provDef', type: 'number', ph: '', min: 1, step: 1 },
        { k: 'minP',              help: 'samplingExt', labelKey: 'ar.fMinP',              subKey: 'ms.cmp.locExt',  type: 'number', ph: '', min: 0, max: 1, step: 0.01 },
        { k: 'presencePenalty',   help: 'samplingExt', labelKey: 'ar.fPresencePenalty',   subKey: 'ms.cmp.locExt',  type: 'number', ph: '', min: -2, max: 2, step: 0.1 },
        { k: 'repetitionPenalty', help: 'samplingExt', labelKey: 'ar.fRepetitionPenalty', subKey: 'ms.cmp.locExt',  type: 'number', ph: '', min: 0, max: 2, step: 0.05 },
        { k: 'toolFallback',      help: 'inlineJson',  labelKey: 'ar.toolFallback',       subKey: 'ms.cmp.fbSub',   type: 'check' },
        { k: 'lanes',             help: 'lanes',       labelKey: 'ar.fLanes',             subKey: 'ms.cmp.laneSub', type: 'lanes' },
        { k: 'extraBody',         help: 'extraBody',   labelKey: 'ar.fExtraBody',         subKey: 'ms.cmp.jsonSub', type: 'textarea' }
    ];
    const ALL_PARITY = PARITY_CORE.concat(PARITY_ADV);

    // Strip leading emojis from i18n labels when paired with bespoke SVG emblems
    function stripEmoji(str) {
        return String(str || '').replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D\s]+/u, '').trim() || String(str || '');
    }

    function modelKind(m) {
        if (!m) return 'custom';
        if (m.provider === 'mcp') return 'mcp';
        const ep = String(m.endpoint || '').trim().toLowerCase();
        if (m.provider === 'ollama' || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[a-z0-9-]+\.local\b|[a-z0-9-]+(:\d+)?(\/|$))/.test(ep)) return 'local';
        if (ep) return 'cloud';
        return 'custom';
    }

    function readStoredTheme() {
        try {
            const v = localStorage.getItem(THEME_STORE);
            if (THEMES.some(x => x.id === v)) return v;
        } catch (e) {}
        return 'antiquity';
    }

    // Apply saved theme immediately on script parse so there is zero flash
    if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.setAttribute('data-war-theme', readStoredTheme());
    }

    Object.assign(UIManager.prototype, {

        // ---- State Initialization & Event Wiring ----
        msInit() {
            if (this._msInited) return;
            this._msInited = true;
            this._msTheme = readStoredTheme();
            this._msOpenDrop = null;
            this._msActiveHelp = null;
            this._msLibView = 'cards';     // cards | rows | matrix
            this._msLibFilter = 'all';     // all | pinned | seats | local | cloud | mcp | issues
            this._msLibQuery = '';
            this._msFoldedCompanies = new Set();
            this._msOpenFolds = new Set(['insp:identity', 'insp:memory', 'setup:timing', 'setup:map', 'mcp:s1', 'mcp:s2', 'mcp:s3']);
            this._msSelectedModelId = null;
            this._msEditing = false;
            this._msCmpA = null;
            this._msCmpB = null;
            this._msCmpDiffOnly = false;
            this._msTargetSeat = -1;
            this._msDlg = null;

            this.msApplyTheme(this._msTheme, false);
            this.msWireEvents();
            this.msEnsureInitialLoad();
        },

        msEnsureInitialLoad() {
            if (this._arenaConfig) { this.msSyncNav(); return; }
            this.loadArenaConfig().then(cfg => {
                if (!this._arenaConfig) this._arenaConfig = cfg;
                this.msSyncNav();
            }).catch(() => {});
        },

        // ---- Theme Engine ----
        msGetTheme() { return this._msTheme || readStoredTheme(); },
        msApplyTheme(id, render = true) {
            const valid = THEMES.some(x => x.id === id) ? id : 'antiquity';
            this._msTheme = valid;
            if (typeof document !== 'undefined' && document.documentElement) {
                document.documentElement.setAttribute('data-war-theme', valid);
            }
            try { localStorage.setItem(THEME_STORE, valid); } catch (e) {}
            this._msOpenDrop = null;
            if (render) {
                this.msSyncNav();
                const pop = document.getElementById('warPrefsPop');
                if (pop && !pop.hidden) this.msRenderPrefsPop();
            }
        },

        msThemeDropdownHtml(dropId, alignRight = false, compact = true) {
            const e = s => this.escapeHtml(String(s || ''));
            const cur = THEMES.find(x => x.id === this.msGetTheme()) || THEMES[0];
            const open = this._msOpenDrop === dropId;
            return `<div class="ms-icondrop ${compact ? 'fit' : ''}" data-ms-drop="${dropId}">
                <button type="button" class="ms-icondrop-btn" data-ms-do="toggleDrop" data-ms-id="${dropId}" aria-expanded="${open}" aria-haspopup="listbox">
                    <span class="ms-icondrop-val"><span class="ms-swatch-dot" style="background:${cur.dot}"></span><span>${e(t(cur.key))}</span></span>
                    ${this.msUiIcon('down')}
                </button>
                ${open ? `<div class="ms-icondrop-menu ${alignRight ? 'right' : ''}" role="listbox">
                    ${THEMES.map(th => `<button type="button" class="ms-icondrop-opt ${th.id === cur.id ? 'on' : ''}" role="option" aria-selected="${th.id === cur.id}" data-ms-do="setTheme" data-ms-id="${th.id}">
                        <span class="ms-swatch-dot" style="background:${th.dot}"></span>
                        <span><strong>${e(t(th.key))}</strong><small>${e(t(th.subKey))}</small></span>
                    </button>`).join('')}
                </div>` : ''}
            </div>`;
        },

        // ---- Bespoke SVG Icons ----
        msBrandCrestSvg() {
            return `<svg class="ms-crest-svg" viewBox="0 0 64 64" aria-hidden="true">
                <path d="M9 10H55V33Q55 48 32 58Q9 48 9 33Z" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="2.2"/>
                <path d="M16 21L25 28L32 16L39 28L48 21L43 39H21Z" fill="currentColor"/>
                <path d="M22 44H42" stroke="currentColor" stroke-width="3"/>
                <path d="M32 28L35 32L32 36L29 32Z" fill="var(--ms-bg)"/>
            </svg>`;
        },
        msUiIcon(name, cls = '') {
            const fill = cls === 'filled' ? 'currentColor' : 'none';
            return `<svg class="ms-ui-ico${cls ? ' ' + cls : ''}" width="16" height="16" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICONS[name] || ''}</svg>`;
        },
        msCivIcon(id) {
            const c = CIV_SVGS[id] || CIV_SVGS.random;
            return `<span class="ms-civ-emblem" style="color:${c.color}" aria-hidden="true"><svg viewBox="0 0 24 24">${c.svg}</svg></span>`;
        },
        msDiffIcon(id) {
            const d = DIFF_SVGS[id] || DIFF_SVGS.easy;
            return `<span class="ms-diff-emblem" style="color:${d.color}" aria-hidden="true"><svg viewBox="0 0 24 24">${d.svg}</svg></span>`;
        },
        msMapSizeIcon(size) {
            const key = String(size) === '800' ? '800' : '1200';
            return `<span class="ms-grid-emblem" style="color:var(--ms-gold)" aria-hidden="true"><svg viewBox="0 0 24 24">${MAP_GRID_SVGS[key]}</svg></span>`;
        },
        msSeatBadge(seatIdx, showNum = true, compact = false) {
            const list = (typeof TEAM_BADGES !== 'undefined' && Array.isArray(TEAM_BADGES)) ? TEAM_BADGES : SEAT_SHAPES_FALLBACK;
            const b = list[((Number(seatIdx) || 0) % list.length + list.length) % list.length];
            const mark = SEAT_SHAPE_MARK[b.shape] || SEAT_SHAPE_MARK.circle;
            const svg = `<svg viewBox="0 0 24 24" fill="${b.fill}" stroke="${b.rim}" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${mark}</svg>`;
            if (compact) return `<span class="ms-seat-badge-sm" aria-hidden="true">${svg}</span>`;
            return `<span class="ms-seat-badge" title="${this.escapeHtml(t('ar.slot', { n: (Number(seatIdx) || 0) + 1 }))}">${svg}${showNum ? `<span>${(Number(seatIdx) || 0) + 1}</span>` : ''}</span>`;
        },
        msTileScene(kind) {
            let s = '<circle cx="240" cy="48" r="24" fill="currentColor" fill-opacity=".26"/>';
            for (let i = 0; i < 4; i++) s += `<path d="M${160 + i * 10} ${22 + i * 10}h${52 - i * 6}m${46 - i * 3} 0h34" opacity=".3"/>`;
            const ranges = [
                '0,122 52,94 78,100 120,71 148,80 189,43 214,74 238,61 262,78 302,44',
                '0,127 85,111 117,92 132,97 170,76 199,89 221,84 254,103 306,75',
                '0,126 92,119 150,111 186,115 235,95 256,99 304,78'
            ];
            ranges.forEach((p, i) => { s += `<polygon points="${p} 306,141 0,141" fill="currentColor" fill-opacity="${(0.07 + i * 0.04).toFixed(2)}" stroke-opacity=".42"/>`; });
            if (kind === 'local') {
                for (const [x, y, h] of [[255, 99, 46], [233, 108, 34], [274, 119, 48], [204, 118, 22], [282, 130, 32]]) {
                    s += `<path d="M${x} ${y}v-${h}"/>`;
                    for (let i = 1; i <= 5; i++) { const w = (i + 1) * h / 28; s += `<path d="M${x - w} ${y - h + h * i / 6}l${w} -${h / 5} ${w} ${h / 5}" stroke-opacity=".8"/>`; }
                }
            } else if (kind === 'mcp') {
                s += '<g transform="translate(178 49)" fill="currentColor" fill-opacity=".12" stroke-width="1"><path d="M-5 65h110v4H-5zm6-4h97v4H1zM0 21 50 0l50 21ZM3 22h94v5H3Z"/><path fill="none" d="m15 17 35-13 35 13Z"/>';
                for (let i = 0; i < 7; i++) s += `<path d="M${8 + 13 * i} 28h6v31h-6zm-1 0h8m-8 32h8"/>`;
                s += '</g>';
            } else if (kind === 'cloud') {
                for (const [x, y] of [[200, 30], [176, 43], [196, 53]]) s += `<path d="M${x} ${y}q7 -2 10 4 3-6 10-6" stroke-width="1.7"/>`;
            }
            return `<svg class="ms-tile-scene" viewBox="0 0 300 135" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" stroke="currentColor" stroke-width="1" fill="none">${s}</svg>`;
        },

        // ---- Floating Detailed (?) Help Frames ----
        msHelpDoc(id) {
            const titleKey = 'ms.help.' + id + '.t';
            const bodyKey = 'ms.help.' + id + '.b';
            const title = t(titleKey);
            const body = t(bodyKey);
            return {
                title: title !== titleKey ? title : id,
                body: body !== bodyKey ? body : ''
            };
        },
        msTipBtn(id) {
            const on = this._msActiveHelp && this._msActiveHelp.id === id;
            const doc = this.msHelpDoc(id);
            return `<button type="button" class="ms-tip-btn ${on ? 'on' : ''}" data-ms-do="help" data-ms-id="${this.escapeHtml(id)}" aria-expanded="${on}" aria-label="${this.escapeHtml(doc.title)}" title="${this.escapeHtml(t('ms.helpShow'))}">?</button>`;
        },
        msCloseHelp() {
            const box = document.getElementById('warFloatingHelp');
            if (box) {
                box.hidden = true;
                if (document.body && box.parentElement !== document.body) document.body.appendChild(box);
            }
            this._msActiveHelp = null;
            document.querySelectorAll('.ms-tip-btn.on').forEach(b => {
                b.classList.remove('on');
                b.setAttribute('aria-expanded', 'false');
            });
        },
        msOpenHelp(id, btnEl) {
            if (this._msActiveHelp && this._msActiveHelp.id === id && this._msActiveHelp.btnEl === btnEl) {
                this.msCloseHelp();
                return;
            }
            const doc = this.msHelpDoc(id);
            if (!doc.body || !btnEl) return;
            this.msCloseHelp();
            const inDlg = btnEl.closest && btnEl.closest('dialog');
            const openDlg = (inDlg && inDlg.open) ? inDlg : null;
            this._msActiveHelp = { id, btnEl, inDlg: openDlg };
            btnEl.classList.add('on');
            btnEl.setAttribute('aria-expanded', 'true');
            const box = document.getElementById('warFloatingHelp');
            if (!box) return;
            // Mount inside open <dialog> so top-layer stacking puts help cleanly ABOVE modal backdrop
            const host = openDlg || document.body;
            if (host && box.parentElement !== host) host.appendChild(box);
            const e = s => this.escapeHtml(String(s || ''));
            const paras = doc.body.split('\n\n').map(p => `<p>${e(p)}</p>`).join('');
            box.innerHTML = `<div class="ms-ft-head"><span class="ms-ft-title">${e(doc.title)}</span><button type="button" class="ms-btn icon" data-ms-do="closeHelp" aria-label="${e(t('ms.close'))}">${this.msUiIcon('close')}</button></div>
                <div class="ms-ft-body">${paras}</div>
                <div class="ms-ft-foot">${e(t('ms.helpFoot'))}</div>
                <div class="ms-ft-arrow"></div>`;
            box.classList.remove('below', 'onRight', 'onLeft');
            box.hidden = false;
            this.msPositionHelp();
        },
        msPositionHelp() {
            if (!this._msActiveHelp || !this._msActiveHelp.btnEl || !this._msActiveHelp.btnEl.isConnected) {
                this.msCloseHelp();
                return;
            }
            const box = document.getElementById('warFloatingHelp');
            if (!box || box.hidden) return;
            const r = this._msActiveHelp.btnEl.getBoundingClientRect();
            const owner = this._msActiveHelp.btnEl.closest('[data-help-group]');
            const or = owner ? owner.getBoundingClientRect() : r;
            const topBar = this._msActiveHelp.inDlg
                ? this._msActiveHelp.inDlg.querySelector('.ms-dhead')
                : document.getElementById('warGlobalNav');
            const headerBottom = ((topBar && !topBar.hidden) ? topBar.getBoundingClientRect().bottom : 0) + 10;
            const bw = box.offsetWidth, bh = box.offsetHeight, pad = 12;

            box.classList.remove('below', 'onRight', 'onLeft');
            const arrow = box.querySelector('.ms-ft-arrow');
            if (arrow) { arrow.style.left = ''; arrow.style.top = ''; }

            let left, top, mode = 'above';
            if (r.top - bh - 10 >= headerBottom) {
                mode = 'above';
                top = r.top - bh - 10;
                left = Math.max(pad, Math.min(window.innerWidth - bw - pad, r.left + r.width / 2 - bw / 2));
            } else if (r.right + 12 + bw <= window.innerWidth - pad) {
                mode = 'onRight';
                left = r.right + 12;
                top = Math.max(headerBottom, Math.min(window.innerHeight - bh - pad, r.top - 14));
            } else if (r.left - 12 - bw >= pad) {
                mode = 'onLeft';
                left = r.left - 12 - bw;
                top = Math.max(headerBottom, Math.min(window.innerHeight - bh - pad, r.top - 14));
            } else {
                mode = 'below';
                top = Math.min(window.innerHeight - bh - pad, Math.max(headerBottom, or.bottom + 8));
                left = Math.max(pad, Math.min(window.innerWidth - bw - pad, r.left + r.width / 2 - bw / 2));
            }

            if (mode !== 'above') box.classList.add(mode);
            box.style.left = Math.round(left) + 'px';
            box.style.top = Math.round(top) + 'px';
            if (arrow) {
                if (mode === 'above' || mode === 'below') {
                    arrow.style.left = Math.round(Math.max(14, Math.min(bw - 24, r.left + r.width / 2 - left - 5))) + 'px';
                } else {
                    arrow.style.top = Math.round(Math.max(14, Math.min(bh - 24, r.top + r.height / 2 - top - 5))) + 'px';
                }
            }
        },

        // ---- Global Persistent Navigation Bar & Prefs Popover ----
        msActiveScreenId() {
            const el = document.querySelector('.screen.active');
            return el ? el.id : 'startScreen';
        },
        msSyncNav(screenId) {
            if (!this._msInited) this.msInit();
            const nav = document.getElementById('warGlobalNav');
            if (!nav) return;
            const active = screenId || this.msActiveScreenId();
            const demoOnly = document.body && document.body.classList.contains('demo-only');
            const show = !demoOnly && MENU_SCREENS.has(active);
            nav.hidden = !show;
            if (document.body) document.body.classList.toggle('ms-nav-on', show);
            if (!show) {
                const pop = document.getElementById('warPrefsPop');
                if (pop) pop.hidden = true;
                return;
            }
            const e = s => this.escapeHtml(String(s || ''));
            const modelsList = (this._arenaConfig && Array.isArray(this._arenaConfig.models)) ? this._arenaConfig.models : [];
            const modelsCount = modelsList.length;
            const readyModelsCount = modelsList.filter(m => this.msModelStatusTuple(m)[0] === 'ok').length;
            const curTab = active === 'arenaSetupScreen' ? (this._setupMode === 'campaign' ? 'campaign' : 'arena')
                : active === 'modelLibraryScreen' ? 'library'
                : (active === 'startScreen' || active === 'gameModeScreen' || active === 'tutorialScreen') ? 'home'
                : '';
            const tab = (key, label, extra = '') =>
                `<button type="button" class="ms-nav-tab ${curTab === key ? 'on' : ''}" data-ms-do="nav" data-ms-id="${key}" ${curTab === key ? 'aria-current="page"' : ''}>${e(label)}${extra}</button>`;
            const langVal = typeof getUiLang === 'function' ? getUiLang() : 'en';
            const langOpts = (window.I18N_LANGS || [{ code: 'en', label: 'EN' }, { code: 'de', label: 'DE' }, { code: 'es', label: 'ES' }, { code: 'zh', label: '中文' }])
                .map(l => `<option value="${l.code}" ${l.code === langVal ? 'selected' : ''}>${e(l.code.slice(0, 2).toUpperCase())}</option>`).join('');
            const pop = document.getElementById('warPrefsPop');
            const prefsOpen = !!(pop && !pop.hidden);

            nav.innerHTML = `<div class="ms-nav-inner">
                <button type="button" class="ms-brand" data-ms-do="nav" data-ms-id="home">${this.msBrandCrestSvg()}<span>When Agents Rule</span></button>
                <nav class="ms-nav-tabs" aria-label="Main navigation">
                    ${tab('home', t('ms.nav.home'))}
                    ${tab('arena', t('ms.nav.arena'))}
                    ${tab('campaign', t('mode.campaign'))}
                    ${tab('library', t('ar.step1.h'), `<span class="ms-nav-count">${modelsCount}</span>`)}
                </nav>
                <div class="ms-nav-util">
                    ${this.msThemeDropdownHtml('theme-nav', true, true)}
                    <select data-i18n-lang data-ms-k="uiLang" aria-label="Language">${langOpts}</select>
                    <button type="button" class="ms-btn small ${prefsOpen ? 'on' : ''}" id="warPrefsBtn" data-ms-do="togglePrefs" aria-expanded="${prefsOpen}">⚙ <span>${e(t('ms.nav.prefs'))}</span></button>
                </div>
            </div>`;

            // Also sync Home screen live readiness pills & theme dropdown
            const arenaTotal = (this._arenaConfig && this._arenaConfig.count) ? this._arenaConfig.count : 4;
            const arenaBlocked = (this._arenaConfig && typeof this.arenaStartBlocked === 'function')
                ? (() => {
                    const prevMode = this._setupMode;
                    this._setupMode = 'arena';
                    const b = this.arenaStartBlocked();
                    this._setupMode = prevMode;
                    return b.length;
                })()
                : 0;
            const homeArenaReady = document.getElementById('msHomeArenaReady');
            if (homeArenaReady) homeArenaReady.textContent = t('ms.home.arenaReady', { ready: Math.max(0, arenaTotal - arenaBlocked), total: arenaTotal });
            const homeCnt = document.getElementById('msHomeModelCount');
            if (homeCnt) homeCnt.textContent = t('ms.home.libReady', { total: modelsCount, ready: readyModelsCount });
            const homeTheme = document.getElementById('msHomeThemeHost');
            if (homeTheme) homeTheme.innerHTML = this.msThemeDropdownHtml('theme-home', false, false);
        },

        msRenderPrefsPop() {
            const pop = document.getElementById('warPrefsPop');
            if (!pop) return;
            const e = s => this.escapeHtml(String(s || ''));
            const r0 = (this.game && this.game.renderer) || {};
            const vp = this.viewPreferences();
            const sound = this.game && this.game.sound;
            const levels = (sound && sound.levels) || { master: 0.8, ambience: 0.6, effects: 0.75, work: 0.6, movement: 0.55 };
            const qVal = r0.qualityChoice || r0.graphicsQuality || 'auto';
            const lVal = r0.visualStyle || 'cinematic';

            pop.innerHTML = `<div class="ms-spread"><strong>${e(t('ms.prefs.title'))}</strong><button type="button" class="ms-btn icon" data-ms-do="closePrefs" aria-label="${e(t('ms.close'))}">${this.msUiIcon('close')}</button></div>
                <h4>${e(t('ms.prefs.theme'))}</h4>
                ${this.msThemeDropdownHtml('theme-prefs', true, false)}
                <hr>
                <h4>${e(t('ms.prefs.display'))}</h4>
                <label class="ms-pref-row"><span>${e(t('art.quality'))}</span>
                    <select class="ms-select" data-ms-k="prefQuality">${['auto', 'cinematic', 'balanced', 'low'].map(k => `<option value="${k}" ${qVal === k ? 'selected' : ''}>${e(t('art.' + k))}</option>`).join('')}</select></label>
                <label class="ms-pref-row"><span>${e(t('art.light'))}</span>
                    <select class="ms-select" data-ms-k="prefLight">
                        <option value="film" ${lVal === 'film' ? 'selected' : ''}>${e(t('art.film'))}</option>
                        <option value="cinematic" ${lVal === 'cinematic' ? 'selected' : ''}>${e(t('art.atmospheric'))}</option>
                        <option value="classic" ${lVal === 'classic' ? 'selected' : ''}>${e(t('art.simple'))}</option>
                    </select></label>
                <label class="ms-pref-row"><span>${e(t('art.uiSize'))}</span>
                    <select class="ms-select" data-ms-k="prefScale">${['auto', 'regular', 'medium', 'small'].map(k => `<option value="${k}" ${vp.uiScale === k ? 'selected' : ''}>${e(t('art.ui_' + k))}</option>`).join('')}</select></label>
                <label class="ms-check"><input type="checkbox" data-ms-k="prefShadows" ${r0.cloudShadows !== false ? 'checked' : ''}><span>${e(t('art.cloudShadows'))}</span></label>
                <label class="ms-check"><input type="checkbox" data-ms-k="prefMotes" ${r0.weatherMotes !== false ? 'checked' : ''}><span>${e(t('art.weatherMotes'))}</span></label>
                <label class="ms-check" title="${e(t('art.logosTip'))}"><input type="checkbox" data-ms-k="prefLogos" ${this.logosOn() ? 'checked' : ''}><span>${e(t('art.logos'))}</span></label>
                <label class="ms-check"><input type="checkbox" data-ms-k="prefPulse" ${r0.tcThinkingPulse !== false ? 'checked' : ''}><span>${e(t('art.thinkingPulse'))}</span></label>
                ${sound ? `<hr>
                <h4>${e(t('audio.title'))}</h4>
                <label class="ms-check"><input type="checkbox" data-ms-k="prefMute" ${!sound.enabled ? 'checked' : ''}><span>${e(t('audio.mute'))}</span></label>
                ${['master', 'ambience', 'effects', 'work', 'movement'].map(k => `<label class="ms-pref-row"><span>${e(t('audio.' + k))}</span><input type="range" min="0" max="100" value="${Math.round((levels[k] || 0) * 100)}" data-ms-k="prefAud_${k}" ${!sound.enabled ? 'disabled' : ''}></label>`).join('')}` : ''}`;
        },

        // ---- Match Setup: Essential Pickers, Format Presets, Foldable Rail & Runbar ----
        msPromptComparability() {
            const slots = this.setupSlots().slice(0, this.setupSlotCount());
            const customSeats = [];
            slots.forEach((s, i) => {
                if (s && s.control !== 'ki' && s.prompt != null) customSeats.push(i + 1);
            });
            const editedTemplate = this.templateEdited();
            return { customSeats, editedTemplate, nonStandard: customSeats.length > 0 || editedTemplate };
        },

        msSyncSetupOptions() {
            if (!this._msInited) this.msInit();
            const campaign = this._setupMode === 'campaign';
            const e = s => this.escapeHtml(String(s || ''));
            const ess = document.getElementById('msSetupEssential');
            if (ess) {
                ess.classList.toggle('is-camp', campaign);
                const civNames = this.civNames();
                const diff = typeof getDifficulty === 'function' ? getDifficulty() : 'easy';
                const mapSize = String(this.setupMapSize());
                const countOpts = campaign ? [1, 2, 3, 4, 5] : [2, 3, 4];
                const curCount = this.setupSlotCount();

                const diffList = [
                    { id: 'easy',   label: stripEmoji(t('diff.easy')),   sub: t('ar.diffBaseline') },
                    { id: 'medium', label: stripEmoji(t('diff.medium')), sub: t('ms.diffMedSub') },
                    { id: 'hard',   label: stripEmoji(t('diff.hard')),   sub: t('ms.diffHardSub') }
                ];
                const curDiff = diffList.find(d => d.id === diff) || diffList[0];
                const diffOpen = this._msOpenDrop === 'diff';

                const sizeList = [
                    { id: '1200', label: stripEmoji(t('ar.mapLarge')),    sub: '11 × 11' },
                    { id: '800',  label: stripEmoji(t('ar.mapStandard')), sub: '7 × 7' }
                ];
                const curSize = sizeList.find(z => z.id === mapSize) || sizeList[0];
                const sizeOpen = this._msOpenDrop === 'mapsize';

                let youHtml = '';
                if (campaign && this._campaignConfig) {
                    const yCiv = this._campaignConfig.playerCiv || 'egyptian';
                    const yOpen = this._msOpenDrop === 'civ-you';
                    youHtml = `<div class="ms-field">
                        <span class="ms-field-label">${this.msSeatBadge(0, false, true)}<span>${e(t('cmp.you'))}</span></span>
                        <div class="ms-icondrop" data-ms-drop="civ-you">
                            <button type="button" class="ms-icondrop-btn" data-ms-do="toggleDrop" data-ms-id="civ-you" aria-expanded="${yOpen}">
                                <span class="ms-icondrop-val">${this.msCivIcon(yCiv)}<span>${e(stripEmoji(civNames[yCiv] || yCiv))}</span></span>
                                ${this.msUiIcon('down')}
                            </button>
                            ${yOpen ? `<div class="ms-icondrop-menu" role="listbox">${Object.keys(civNames).map(c =>
                                `<button type="button" class="ms-icondrop-opt ${c === yCiv ? 'on' : ''}" data-ms-do="pickCiv" data-ms-id="you|${c}">${this.msCivIcon(c)}<span>${e(stripEmoji(civNames[c]))}</span></button>`
                            ).join('')}</div>` : ''}
                        </div>
                    </div>`;
                }

                ess.innerHTML = `${youHtml}
                    <div class="ms-field">
                        <label class="ms-field-label" for="msCountSel">${e(t(campaign ? 'cmp.count' : 'ar.count'))}</label>
                        <select id="msCountSel" class="ms-select" data-ms-k="setupCount">${countOpts.map(n => `<option value="${n}" ${n === curCount ? 'selected' : ''}>${n}</option>`).join('')}</select>
                    </div>
                    <div class="ms-field" data-help-group="difficulty">
                        <span class="ms-field-label"><span>${e(t(this.isStratifiedSeries() && !campaign ? 'ar.seriesFirst' : 'ar.fDifficulty'))}</span>${this.msTipBtn('difficulty')}</span>
                        <div class="ms-icondrop" data-ms-drop="diff">
                            <button type="button" class="ms-icondrop-btn" data-ms-do="toggleDrop" data-ms-id="diff" aria-expanded="${diffOpen}">
                                <span class="ms-icondrop-val">${this.msDiffIcon(curDiff.id)}<span>${e(curDiff.label)}</span></span>
                                ${this.msUiIcon('down')}
                            </button>
                            ${diffOpen ? `<div class="ms-icondrop-menu" role="listbox">${diffList.map(d =>
                                `<button type="button" class="ms-icondrop-opt ${d.id === curDiff.id ? 'on' : ''}" data-ms-do="pickDiff" data-ms-id="${d.id}">${this.msDiffIcon(d.id)}<span><strong>${e(d.label)}</strong><small>${e(d.sub)}</small></span></button>`
                            ).join('')}</div>` : ''}
                        </div>
                    </div>
                    <div class="ms-field" data-help-group="mapSize">
                        <span class="ms-field-label"><span>${e(t('ar.fMapSize'))}</span>${this.msTipBtn('mapSize')}</span>
                        <div class="ms-icondrop" data-ms-drop="mapsize">
                            <button type="button" class="ms-icondrop-btn" data-ms-do="toggleDrop" data-ms-id="mapsize" aria-expanded="${sizeOpen}">
                                <span class="ms-icondrop-val">${this.msMapSizeIcon(curSize.id)}<span>${e(curSize.label)}</span></span>
                                ${this.msUiIcon('down')}
                            </button>
                            ${sizeOpen ? `<div class="ms-icondrop-menu right" role="listbox">${sizeList.map(z =>
                                `<button type="button" class="ms-icondrop-opt ${z.id === curSize.id ? 'on' : ''}" data-ms-do="pickMapSize" data-ms-id="${z.id}">${this.msMapSizeIcon(z.id)}<span><strong>${e(z.label)}</strong><small>${e(z.sub)}</small></span></button>`
                            ).join('')}</div>` : ''}
                        </div>
                    </div>`;
            }

            // Format preset strip (Arena only)
            const strip = document.getElementById('msPresetStrip');
            if (strip) {
                strip.hidden = campaign;
                if (!campaign) {
                    const ch = this.seriesChoice();
                    const seats = this.setupSlotCount();
                    strip.innerHTML = `<span class="ms-preset-lbl">${e(t('ms.format'))}</span>
                        <button type="button" class="ms-btn small ${ch === '1' ? 'on' : ''}" data-ms-do="setSeries" data-ms-id="1">${e(t('ar.series1'))}</button>
                        <button type="button" class="ms-btn small ${ch === 'swap' ? 'on' : ''}" data-ms-do="setSeries" data-ms-id="swap">${e(t('ar.seriesSwap', { n: seats }))}</button>
                        <button type="button" class="ms-btn small ${ch === '2x2' ? 'on' : ''}" data-ms-do="preset" data-ms-id="2x2">${e(t('ar.presetMaps'))}</button>
                        <button type="button" class="ms-btn small ${ch === 'full' ? 'on' : ''}" data-ms-do="preset" data-ms-id="full">${e(t('ar.presetFull'))}</button>
                        ${this._arenaConfig?.beforePreset ? `<button type="button" class="ms-btn small" data-ms-do="preset" data-ms-id="undo">${e(t('ar.presetUndo'))}</button>` : ''}`;
                }
            }

            // Show/hide Arena-only rail folds & update live fold summary subtexts
            const setVis = (id, vis) => { const el = document.getElementById(id); if (el) el.hidden = !vis; };
            setVis('msFoldTiming', !campaign);
            setVis('msFoldSeries', !campaign);
            setVis('msFoldRecord', !campaign);
            setVis('msCompareArenaTop', !campaign);
            setVis('msCompareArenaRun', !campaign);

            // Inject ? help buttons inside rail labels once
            document.querySelectorAll('[data-ms-help-slot]').forEach(slot => {
                const hid = slot.getAttribute('data-ms-help-slot');
                if (hid) slot.innerHTML = this.msTipBtn(hid);
            });

            // Live rail summaries
            const sumTiming = document.getElementById('msSumTiming');
            if (sumTiming) {
                if (this.turnBasedEnabled()) {
                    const ls = this.lockstepSliceMs();
                    sumTiming.textContent = `${t('an.turnBased')} · ${this.roundTimeoutSeconds()}s · ${ls ? (ls / 1000) + 's ' + t('ar.fLockstep') : t('ms.lockstepOffShort')}${this.maxRounds() ? ' · ' + t('ar.maxRoundsShort', { n: this.maxRounds() }) : ''}`;
                } else {
                    sumTiming.textContent = t('an.realTime');
                }
            }
            const sumMap = document.getElementById('msSumMap');
            if (sumMap) {
                const seed = this.setupSeed();
                const diff = typeof getDifficulty === 'function' ? getDifficulty() : 'easy';
                sumMap.textContent = `${seed ? t('lu.seed', { seed }) : t('ar.seedPh')} · ${stripEmoji(t('diff.' + diff))}`;
            }
            const sumSeries = document.getElementById('msSumSeries');
            if (sumSeries) {
                const total = this.setupSeriesCount();
                sumSeries.textContent = total === 1 ? t('ar.series1') : `${total} · ${this.seriesChoice()}${this.carryFinalWordEnabled() ? ' · ' + t('ar.carryWordShort') : ''}`;
            }
            const sumRecord = document.getElementById('msSumRecord');
            if (sumRecord) {
                sumRecord.textContent = `${t('ar.autoSaveOn')}: ${this.autoSaveTranscriptsEnabled() ? t('ms.on') : t('ms.off')} · ${t('ar.fEvalSurvey')}: ${this.postMatchSurveyEnabled() ? t('ms.on') : t('ms.off')}`;
            }
            this.msSyncPromptAlerts();
            this.msSyncRunbar();
        },

        msSyncPromptAlerts() {
            const p = this.msPromptComparability();
            const fold = document.getElementById('msFoldPrompts');
            if (fold) {
                fold.classList.toggle('severe', p.customSeats.length > 0);
                fold.classList.toggle('warn', p.customSeats.length === 0 && p.editedTemplate);
            }
            const sum = document.getElementById('msSumPrompts');
            if (sum) {
                if (p.customSeats.length) {
                    sum.textContent = t('ms.promptSevereSub', { seats: p.customSeats.join(', ') });
                    sum.style.color = 'var(--ms-danger)';
                } else if (p.editedTemplate) {
                    sum.textContent = t('ms.promptWarnSub');
                    sum.style.color = 'var(--ms-amber)';
                } else {
                    sum.textContent = `${this.ARENA_PROMPT_VERSION} · ${t('ms.promptStandard')}`;
                    sum.style.color = '';
                }
            }
            const alertBox = document.getElementById('msPromptAlertBox');
            if (alertBox) {
                if (p.nonStandard) {
                    alertBox.hidden = false;
                    alertBox.className = p.customSeats.length ? 'ms-notice err' : 'ms-notice';
                    alertBox.textContent = p.customSeats.length
                        ? t('ms.promptNonComparableSeats', { seats: p.customSeats.join(', ') })
                        : t('ms.promptNonComparableTmpl');
                } else {
                    alertBox.hidden = true;
                }
            }
            this.msSyncRunbar();
        },

        msSyncRunbar() {
            const sumEl = document.getElementById('msRunbarSummary');
            if (!sumEl || !this._arenaConfig) return;
            const e = s => this.escapeHtml(String(s || ''));
            const campaign = this._setupMode === 'campaign';
            const diff = typeof getDifficulty === 'function' ? getDifficulty() : 'easy';
            const size = this.setupMapSize();
            const p = this.msPromptComparability();
            const blocked = !campaign && typeof this.arenaStartBlocked === 'function' ? this.arenaStartBlocked() : [];
            const fix = blocked.length && typeof this.seatToSetUp === 'function' ? this.seatToSetUp() : -1;
            const total = this.setupSeriesCount();
            const timing = campaign ? '' : (this.turnBasedEnabled()
                ? `${t('an.turnBased')} · ${this.roundTimeoutSeconds()}s`
                : t('an.realTime'));

            sumEl.innerHTML = `<span class="ms-row" style="gap:6px">${this.msDiffIcon(diff)}<strong>${e(stripEmoji(t('diff.' + diff)))}</strong></span>
                <span class="ms-row" style="gap:5px">${this.msMapSizeIcon(size)}<span class="ms-sub">${size}</span></span>
                <span class="ms-sub">· ${campaign ? e(t('cmp.count')) + ': ' + this.setupSlotCount() : `${total}× · ${e(timing)}`}</span>
                ${p.nonStandard ? `<span class="ms-pill ${p.customSeats.length ? 'bad' : 'warn'}">${this.msUiIcon('warn')} ${e(t('ms.nonComparable'))}</span>` : ''}
                ${blocked.length ? `<span class="ms-pill bad">${e(t('ar.startBlocked', { seats: blocked.join(', ') }))}</span>` : ''}${fix >= 0
                    ? `<button type="button" class="ms-btn small primary" onclick="game.ui.openSeatModel(${Number(fix)})">${e(t('seat.setUp', { seat: t('ar.slot', { n: fix + 1 }) }))}</button>` : ''}`;
        },

        msRenderArenaSlots() {
            if (!this._msInited) this.msInit();
            this.renderSeriesPlan();
            const list = document.getElementById('arenaSlotsList');
            if (!list || !this._arenaConfig) return;
            const civNames = this.civNames();
            const civColors = this.civColors();
            const e = s => this.escapeHtml(s == null ? '' : String(s));
            const campaign = this._setupMode === 'campaign';
            const modelRows = this.orderedModels();
            const tmplEdited = this.templateEdited();
            const slots = this.setupSlots().slice(0, this.setupSlotCount());

            list.classList.add('ms-seats');
            list.innerHTML = slots.map((slot, i) => {
                const isLLM = slot.control !== 'ki';
                const ctrlRow = isLLM ? modelRows.find(r => r.m.id === slot.control) : null;
                const ctrlName = ctrlRow ? this.modelDisplayName(ctrlRow.m, ctrlRow.n) : stripEmoji(campaign ? this.ruleBasedName('standard') : this.ruleBasedName(slot.profile, undefined, this.slotLevel(slot)));
                const ctrlSub = ctrlRow
                    ? `${UIManager.inferModelCompany(ctrlRow.m)}${ctrlRow.m.quantization ? ' · ' + ctrlRow.m.quantization : ''}${ctrlRow.m.model ? ' · ' + ctrlRow.m.model : ''}`
                    : t('ms.ruleBasedAnchor');
                const seatNum = campaign ? i + 1 : i;
                const ownPrompt = isLLM && slot.prompt != null;
                const derivedEdited = isLLM && !ownPrompt && tmplEdited;
                const rowCls = ownPrompt ? 'has-custom-prompt' : (derivedEdited ? 'has-edited-template' : '');
                const dropId = 'civ-' + i;
                const dropOpen = this._msOpenDrop === dropId;
                const flipUp = i >= 2 && slots.length >= 3;
                const curCivLabel = slot.civ === 'random' ? stripEmoji(t('ar.civRandom')) : stripEmoji(civNames[slot.civ] || slot.civ);
                const profile = this.profileId(slot.profile);
                const level = this.slotLevel(slot);
                const levelPicker = (!isLLM && !campaign)
                    ? `<select class="ms-select" style="margin-top:5px;padding:4px 28px 4px 8px;min-height:30px;font-size:12px" data-ms-k="slotLevel_${i}" title="${e(t('ar.levelNote'))}" aria-label="${e(t('ar.level'))}">${(typeof AIManager !== 'undefined' ? AIManager.levelIds() : ['classic']).map(id =>
                        `<option value="${id}" ${level === id ? 'selected' : ''}>${e(t('ar.level') + ': ' + t('ar.level.' + id))}</option>`).join('')}</select>`
                    : '';
                const stylePicker = (!isLLM && !campaign)
                    ? `<select class="ms-select" style="margin-top:5px;padding:4px 28px 4px 8px;min-height:30px;font-size:12px" data-ms-k="slotStyle_${i}" title="${e(t('ar.styleNote'))}">${(typeof AIManager !== 'undefined' ? AIManager.profileIds() : ['standard']).map(id =>
                        `<option value="${id}" ${profile === id ? 'selected' : ''}>${e(t('ar.style.' + id))}</option>`).join('')}</select>`
                    : '';
                const promptBtn = isLLM ? (ownPrompt
                    ? `<button type="button" class="ms-prompt-tag severe" data-ms-do="seatPrompt" data-ms-id="${i}" title="${e(t('ar.promptEditedTitle'))}">${this.msUiIcon('warn')}<span>${e(t('ms.customPrompt'))}</span></button>`
                    : derivedEdited
                        ? `<button type="button" class="ms-prompt-tag warn" data-ms-do="seatPrompt" data-ms-id="${i}" title="${e(t('ar.slotFollowsEditedTitle'))}">${this.msUiIcon('warn')}<span>${e(t('ar.slotFollowsEdited'))}</span></button>`
                        : `<button type="button" class="ms-btn link" data-ms-do="seatPrompt" data-ms-id="${i}" title="${e(t('ms.promptBtn'))} · ${e(this.ARENA_PROMPT_VERSION)}">${e(t('ms.promptBtn'))} · ${e(this.ARENA_PROMPT_VERSION)}</button>`)
                    : '';

                return `<div class="ms-seat ${rowCls}" style="--seat-civ:${civColors[slot.civ] || 'var(--ms-gold)'}">
                    <div>${this.msSeatBadge(seatNum, true, false)}</div>
                    <div class="ms-icondrop" data-ms-drop="${dropId}">
                        <button type="button" class="ms-icondrop-btn" data-ms-do="toggleDrop" data-ms-id="${dropId}" aria-expanded="${dropOpen}">
                            <span class="ms-icondrop-val">${this.msCivIcon(slot.civ)}<span>${e(curCivLabel)}</span></span>
                            ${this.msUiIcon('down')}
                        </button>
                        ${dropOpen ? `<div class="ms-icondrop-menu ${flipUp ? 'up' : ''}" role="listbox">
                            <button type="button" class="ms-icondrop-opt ${slot.civ === 'random' ? 'on' : ''}" data-ms-do="pickCiv" data-ms-id="seat|${i}|random">${this.msCivIcon('random')}<span>${e(stripEmoji(t('ar.civRandom')))}</span></button>
                            ${Object.keys(civNames).map(c => `<button type="button" class="ms-icondrop-opt ${slot.civ === c ? 'on' : ''}" data-ms-do="pickCiv" data-ms-id="seat|${i}|${c}">${this.msCivIcon(c)}<span>${e(stripEmoji(civNames[c]))}</span></button>`).join('')}
                        </div>` : ''}
                    </div>
                    <div style="min-width:0">
                        <button type="button" class="ms-pick-seat" data-ms-do="openSeatPicker" data-ms-id="${i}">
                            <span class="ms-pick-seat-text"><strong>${e(ctrlName)}</strong><small>${e(ctrlSub)}</small></span>
                            ${this.msUiIcon('down')}
                        </button>
                        ${stylePicker}
                        ${levelPicker}
                    </div>
                    <div class="ms-seat-right">
                        <div class="ms-row ms-wrap" style="gap:6px">
                            ${(!campaign && typeof this.seatReadyHtml === 'function') ? this.seatReadyHtml(slot, i) : ''}
                            ${(!campaign && typeof this.seatPlayCopyHtml === 'function') ? this.seatPlayCopyHtml(slot) : ''}
                        </div>
                        ${promptBtn}
                    </div>
                </div>`;
            }).join('');

            this._afterSlotsRendered();
            this.msSyncPromptAlerts();
        },

        // ---- Studio Dialog Infrastructure (with Esc-closes-help-first) ----
        msOpenDialog(title, bodyHtml, sizeCls = '') {
            this.msCloseHelp();
            let dlg = this._msDlg;
            if (!dlg || !dlg.isConnected) {
                dlg = document.createElement('dialog');
                dlg.className = 'ms-dlg';
                dlg.addEventListener('cancel', ev => {
                    if (this._msActiveHelp) { ev.preventDefault(); this.msCloseHelp(); }
                });
                dlg.addEventListener('close', () => { this.msCloseHelp(); });
                dlg.addEventListener('mousedown', ev => {
                    if (ev.target === dlg) dlg.close();
                });
                dlg.addEventListener('keydown', ev => {
                    if (ev.key !== 'Escape') ev.stopPropagation();
                });
                document.body.appendChild(dlg);
                this._msDlg = dlg;
            }
            dlg.className = 'ms-dlg' + (sizeCls ? ' ' + sizeCls : '');
            dlg.innerHTML = `<div class="ms-dhead"><h2>${this.escapeHtml(title)}</h2><button type="button" class="ms-btn icon" data-ms-do="closeDlg" aria-label="${this.escapeHtml(t('ms.close'))}">${this.msUiIcon('close')}</button></div>
                <div class="ms-dbody">${bodyHtml}</div>`;
            if (!dlg.open) dlg.showModal();
            return dlg;
        },
        msCloseDialog() {
            this.msCloseHelp();
            if (this._msDlg && this._msDlg.open) this._msDlg.close();
        },

        // ---- Synced Searchable Seat Controller Picker Modal ----
        msOpenSeatPicker(seatIdx) {
            this._msTargetSeat = Number(seatIdx);
            const e = s => this.escapeHtml(String(s || ''));
            const mode = this.libSortMode();
            const title = (this._setupMode === 'campaign' ? t('cmp.opp', { n: this._msTargetSeat + 1 }) : t('ar.slot', { n: this._msTargetSeat + 1 })) + ' · ' + t('ms.chooseCtrl');
            const body = `<div class="ms-row ms-wrap">
                    <div class="ms-search" style="flex:1">${this.msUiIcon('search')}<input type="search" id="msSeatQuery" class="ms-input" placeholder="${e(t('ms.searchModelsPh'))}" autocomplete="off"></div>
                    <select class="ms-select fit" data-ms-k="libSort" aria-label="${e(t('ar.sortBy'))}">
                        <option value="company" ${mode === 'company' ? 'selected' : ''}>${e(t('ms.sortCompany'))}</option>
                        <option value="name" ${mode === 'name' ? 'selected' : ''}>${e(t('ar.sortName'))}</option>
                        <option value="added" ${mode === 'added' ? 'selected' : ''}>${e(t('ar.sortAdded'))}</option>
                        <option value="ready" ${mode === 'ready' ? 'selected' : ''}>${e(t('ms.sortReady'))}</option>
                    </select>
                </div>
                <div id="msSeatMatches" class="ms-stack" style="max-height:50vh;overflow:auto;gap:6px"></div>
                <div class="ms-spread" style="padding-top:6px;border-top:1px solid var(--ms-rule)">
                    <button type="button" class="ms-btn small" data-ms-do="openLibForSeat">${this.msUiIcon('book')}<span>${e(t('ar.libOpen'))}</span></button>
                    <button type="button" class="ms-btn small" data-ms-do="closeDlg">${e(t('dlg.cancel'))}</button>
                </div>`;
            this.msOpenDialog(title, body);
            this.msRenderSeatMatches('');
            const inp = document.getElementById('msSeatQuery');
            if (inp) inp.focus();
        },

        msRenderSeatMatches(q) {
            const host = document.getElementById('msSeatMatches');
            if (!host || !this._arenaConfig) return;
            const e = s => this.escapeHtml(String(s || ''));
            const slots = this.setupSlots();
            const curControl = slots[this._msTargetSeat] ? slots[this._msTargetSeat].control : 'ki';
            const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
            const matchText = txt => !terms.length || terms.every(w => txt.toLowerCase().includes(w));
            const rows = this.orderedModels().filter(({ m, n }) => {
                const hay = [this.modelDisplayName(m, n), UIManager.inferModelCompany(m), m.model, m.endpoint, m.modelVersion, m.quantization, m.harness, m.provider].join(' ');
                return matchText(hay);
            });
            const statusOf = m => {
                if (m.provider === 'mcp') {
                    if (typeof WarMcpLink === 'function' && m.mcpToken) {
                        const st = WarMcpLink.shared(this.mcpHub(m)).status(m.mcpToken);
                        if (st.joined) return ['ok', t('seat.ready')];
                        if (st.hub) return ['warn', t('seat.waitHarness')];
                    }
                    return ['dim', t('seat.hubDown')];
                }
                const check = this.currentCheck(m);
                if (check && check.ok) return ['ok', t('seat.ready')];
                if (this.keyMissing(m)) return ['warn', t('seat.why_noKey')];
                if (m._status && m._status.cls === 'err') return ['bad', this.connectionFailWhy(m._status)];
                if (m._status && m._status.cls === 'ok') return ['ok', t('ms.connected')];
                return (m.endpoint && m.model) ? ['dim', t('seat.unchecked')] : ['warn', t('ar.notConfigured')];
            };
            const itemBtn = ({ m, n }) => {
                const [tone, stText] = statusOf(m);
                const sub = [UIManager.inferModelCompany(m), m.provider === 'mcp' ? this.mcpHarnessName(m.harness) : (m.model || m.endpoint || t('ar.notConfigured')), m.quantization].filter(Boolean).join(' · ');
                return `<button type="button" class="ms-choice ${curControl === m.id ? 'on' : ''}" data-ms-do="pickSeatModel" data-ms-id="${m.id}">
                    <span><strong>${e(this.modelDisplayName(m, n))}</strong><small>${e(sub)}</small></span>
                    <span class="ms-status ${tone}"><span class="ms-dot"></span>${e(stText)}</span>
                </button>`;
            };
            let html = '';
            const kiLabel = stripEmoji(t('ar.controlKi'));
            if (matchText(kiLabel + ' rule-based ai ki')) {
                html += `<button type="button" class="ms-choice ${curControl === 'ki' ? 'on' : ''}" data-ms-do="pickSeatModel" data-ms-id="ki">
                    <span><strong>${e(kiLabel)}</strong><small>${e(t('ms.ruleBasedAnchor'))}</small></span>
                    <span class="ms-status ok"><span class="ms-dot"></span>${e(t('seat.ready'))}</span>
                </button>`;
            }
            if (this.libSortMode() === 'company') {
                const companies = [...new Set(rows.map(r => UIManager.inferModelCompany(r.m)))];
                html += companies.map(co =>
                    `<div class="ms-picker-grp">${e(co)}</div>` + rows.filter(r => UIManager.inferModelCompany(r.m) === co).map(itemBtn).join('')
                ).join('');
            } else {
                html += rows.map(itemBtn).join('');
            }
            host.innerHTML = html || `<p class="ms-sub">${e(t('ar.modelNoMatch'))}</p>`;
        },

        // ---- Per-Seat Prompt Override & Shared Template Diff Modals ----
        msOpenSeatPromptModal(seatIdx) {
            const i = Number(seatIdx);
            const slot = this.setupSlots()[i];
            if (!slot) return;
            const e = s => this.escapeHtml(String(s || ''));
            const base = this._arenaConfig.prompt || this.getArenaDefaultPrompt();
            const cur = slot.prompt != null ? slot.prompt : base;
            const title = (this._setupMode === 'campaign' ? t('cmp.opp', { n: i + 1 }) : t('ar.slot', { n: i + 1 })) + ' · ' + t('ar.slotPrompt');
            const body = `<div class="ms-notice err"><strong>${e(t('ms.comparabilityWarn'))}</strong> ${e(t('ms.promptModalWarn'))}</div>
                <textarea id="msSeatPromptTa" class="ms-textarea mono" rows="8" data-ms-seat="${i}">${e(cur)}</textarea>
                <div class="ms-row ms-wrap">
                    <button type="button" class="ms-btn primary" data-ms-do="saveSeatPrompt" data-ms-id="${i}">${e(t('ms.saveOverride'))}</button>
                    <button type="button" class="ms-btn" data-ms-do="resetSeatPromptModal" data-ms-id="${i}">${e(t('ar.slotPromptReset'))}</button>
                    <button type="button" class="ms-btn flat" data-ms-do="closeDlg">${e(t('dlg.cancel'))}</button>
                </div>
                <div class="ms-stack" style="gap:6px">
                    <span class="ms-eyebrow">${e(t('ms.diffVsTemplate'))}</span>
                    <div id="msSeatDiffBox" class="ms-diff-viewer">${this.renderPromptDiffHtml(base, cur, 'ar.slotDiffEmpty')}</div>
                </div>`;
            this.msOpenDialog(title, body, 'wide');
        },

        msOpenTemplateDiffModal() {
            const def = this.getArenaDefaultPrompt();
            const cur = (this._arenaConfig && this._arenaConfig.prompt) || def;
            const body = `<div class="ms-diff-viewer">${this.renderPromptDiffHtml(def, cur, 'ar.tmplDiffEmpty')}</div>
                <div class="ms-row">
                    <button type="button" class="ms-btn primary" data-ms-do="closeDlg">${this.escapeHtml(t('ms.close'))}</button>
                </div>`;
            this.msOpenDialog(t('ar.step3.h') + ' · ' + this.ARENA_PROMPT_VERSION, body, 'wide');
        },

        // ---- Editable 4-Column Side-by-Side Compare A/B Parity Workbench ----
        msNormParityVal(m, k) {
            if (k === 'contextSize') return String(m.contextSize || '65536');
            if (k === 'maxTokens') return String(m.maxTokens || '8192');
            if (k === 'lanes') return String(this.laneCountOf(m));
            if (typeof m[k] === 'boolean') return m[k] ? 'true' : 'false';
            return String(m[k] == null ? '' : m[k]).trim();
        },

        // The languages a model can be told to answer in. An interface language without a name
        // for the prompt (Portuguese) is not one of them.
        msModelLangs() {
            const names = window.I18N_MODEL_LANG_NAME;
            return (window.I18N_LANGS || [{ code: 'en', label: 'English' }]).filter(l => !names || names[l.code]);
        },
        msCmpControlHtml(m, side, spec) {
            const e = s => this.escapeHtml(s == null ? '' : String(s));
            const dk = `cmp_${side}_${spec.k}`;
            if (spec.type === 'check') {
                return `<label class="ms-check"><input type="checkbox" data-ms-k="${dk}" ${m[spec.k] ? 'checked' : ''}><span>${e(t(m[spec.k] ? 'ms.on' : 'ms.off'))}</span></label>`;
            }
            if (spec.type === 'lang') {
                const langs = this.msModelLangs();
                return `<select class="ms-select" data-ms-k="${dk}">${langs.map(l => `<option value="${l.code}" ${(m.language || 'en') === l.code ? 'selected' : ''}>${e((window.I18N_MODEL_LANG_NAME || {})[l.code] || l.label)}</option>`).join('')}</select>`;
            }
            if (spec.type === 'lanes') {
                const lv = this.laneCountOf(m);
                return `<select class="ms-select" data-ms-k="${dk}">${[1, 2, 3, 4].map(n => `<option value="${n}" ${lv === n ? 'selected' : ''}>${e(n === 1 ? t('ar.lanesOff') : t('ar.lanesN').replace('{n}', n))}</option>`).join('')}</select>`;
            }
            if (spec.type === 'textarea') {
                const err = this.parseExtraBody(m.extraBody).error;
                return `<div class="ms-stack" style="gap:3px"><textarea class="ms-textarea mono${err ? ' is-bad' : ''}" rows="2" placeholder="{}" data-ms-k="${dk}">${e(m.extraBody)}</textarea>${err ? `<small style="color:var(--ms-danger)">${e(err)}</small>` : ''}</div>`;
            }
            if (spec.type === 'reasoning') {
                const prov = typeof OpenAIAIManager !== 'undefined' ? OpenAIAIManager.resolveProvider(m) : (m.provider || 'openai');
                const claude = prov === 'anthropic' ? this.thinkingFor(m) : null;
                if (claude && claude.send === 'anthropic-effort') {
                    return `<select class="ms-select" data-ms-k="${dk}">${['', ...claude.levels].map(v => `<option value="${e(v)}" ${String(m.reasoning || '') === v ? 'selected' : ''}>${e(v || (claude.def ? t('ar.thinkDefault', { v: claude.def }) : t('ar.reasoningOff')))}</option>`).join('')}</select>`;
                }
                if (prov === 'anthropic') {
                    return `<input type="number" class="ms-input" min="0" step="256" value="${e(m.reasoning)}" placeholder="≥ 1024" data-ms-k="${dk}">`;
                }
                if (prov === 'google') {
                    return `<input type="number" class="ms-input" min="-1" step="256" value="${e(m.reasoning)}" placeholder="-1 / 0 / 2048" data-ms-k="${dk}">`;
                }
                const opts = prov === 'ollama'
                    ? [['', t('ar.reasoningOff')], ['on', t('ar.reasoningOn')], ['off', t('ar.reasoningNo')]]
                    : [['', t('ar.reasoningOff')], ['minimal', 'minimal'], ['low', 'low'], ['medium', 'medium'], ['high', 'high'], ['xhigh', 'xhigh'], ['on', t('ar.thinkOn')], ['off', t('ar.thinkOff')]];
                return `<select class="ms-select" data-ms-k="${dk}">${opts.map(([v, l]) => `<option value="${e(v)}" ${String(m.reasoning || '') === v ? 'selected' : ''}>${e(l)}</option>`).join('')}</select>`;
            }
            const rejKey = { temperature: 'omitTemperature', topP: 'omitTopP', topK: 'omitTopK', minP: 'omitMinP', presencePenalty: 'omitPresencePenalty', repetitionPenalty: 'omitRepetitionPenalty' }[spec.k];
            const rej = (rejKey && m.rejectedParams && m.rejectedParams[rejKey]) ? `<small style="color:var(--ms-danger)">${e(t('ar.paramRejected'))}</small>` : '';
            const ph = spec.ph || t('ar.samplingDefault');
            return `<div class="ms-stack" style="gap:2px"><input type="number" class="ms-input" ${spec.min != null ? `min="${spec.min}"` : ''} ${spec.max != null ? `max="${spec.max}"` : ''} step="${spec.step || 'any'}" value="${e(m[spec.k])}" placeholder="${e(ph)}" data-ms-k="${dk}">${rej}</div>`;
        },

        msCmpRowHtml(a, b, spec) {
            const e = s => this.escapeHtml(String(s || ''));
            const diff = this.msNormParityVal(a, spec.k) !== this.msNormParityVal(b, spec.k);
            if (this._msCmpDiffOnly && !diff) return '';
            const syncCell = diff
                ? `<div class="ms-cmp-sync">
                    <button type="button" class="ms-btn small" data-ms-do="cmpCopyField" data-ms-id="a2b|${spec.k}" title="${e(t('ms.cmp.copyA2B'))}">→</button>
                    <button type="button" class="ms-btn small" data-ms-do="cmpCopyField" data-ms-id="b2a|${spec.k}" title="${e(t('ms.cmp.copyB2A'))}">←</button>
                   </div>`
                : `<div class="ms-cmp-sync"><span class="ms-cmp-eq" title="${e(t('ms.cmp.match'))}">✓</span></div>`;
            return `<div class="ms-cmp-row ${diff ? 'is-diff' : ''}" data-help-group="${spec.help}">
                <div class="ms-cmp-label">
                    <div class="ms-cmp-title-row"><span>${e(t(spec.labelKey))}</span>${this.msTipBtn(spec.help)}</div>
                    <small>${e(t(spec.subKey))}</small>
                </div>
                <div class="ms-cmp-cell">${this.msCmpControlHtml(a, 'a', spec)}</div>
                ${syncCell}
                <div class="ms-cmp-cell">${this.msCmpControlHtml(b, 'b', spec)}</div>
            </div>`;
        },

        msSeatTagsFor(m) {
            const tags = [];
            if (this._arenaConfig && Array.isArray(this._arenaConfig.slots)) {
                this._arenaConfig.slots.slice(0, this._arenaConfig.count || 4).forEach((sl, i) => {
                    if (sl.control === m.id) tags.push('S' + (i + 1));
                });
            }
            if (this._campaignConfig && Array.isArray(this._campaignConfig.slots)) {
                this._campaignConfig.slots.slice(0, this._campaignConfig.count || 3).forEach((sl, i) => {
                    if (sl.control === m.id) tags.push('C' + (i + 1));
                });
            }
            return tags;
        },

        msOpenCompareModal(aId = null, bId = null, keepScroll = false) {
            const apiRows = this.orderedModels().filter(r => r.m.provider !== 'mcp');
            if (apiRows.length < 2) {
                this.showInfoMessage(t('ms.cmp.needTwo'));
                return;
            }
            if (aId != null) this._msCmpA = Number(aId);
            if (bId != null) this._msCmpB = Number(bId);
            const apiModels = apiRows.map(r => r.m);
            let a = apiModels.find(x => x.id === this._msCmpA) || apiModels[0];
            let b = apiModels.find(x => x.id === this._msCmpB && x.id !== a.id)
                || apiModels.find(x => x.id !== a.id && UIManager.inferModelCompany(x) === UIManager.inferModelCompany(a))
                || apiModels.find(x => x.id !== a.id);
            this._msCmpA = a.id;
            this._msCmpB = b.id;

            const e = s => this.escapeHtml(String(s || ''));
            const coreDiffs = PARITY_CORE.filter(sp => this.msNormParityVal(a, sp.k) !== this.msNormParityVal(b, sp.k)).length;
            const advDiffs = PARITY_ADV.filter(sp => this.msNormParityVal(a, sp.k) !== this.msNormParityVal(b, sp.k)).length;
            const totalDiffs = coreDiffs + advDiffs;

            // Active Arena API seat pairs for quick switching
            const arenaApis = (this._arenaConfig ? this._arenaConfig.slots.slice(0, this._arenaConfig.count || 4) : [])
                .map((sl, i) => ({ seat: i + 1, m: sl.control !== 'ki' ? this.getArenaModel(sl.control) : null }))
                .filter(x => x.m && x.m.provider !== 'mcp');
            const pairs = [];
            for (let i = 0; i < arenaApis.length; i++) {
                for (let j = i + 1; j < arenaApis.length; j++) {
                    if (arenaApis[i].m.id !== arenaApis[j].m.id) pairs.push([arenaApis[i], arenaApis[j]]);
                }
            }

            const colHead = (m, side) => {
                const tags = this.msSeatTagsFor(m);
                const opts = apiRows.map(r => `<option value="${r.m.id}" ${r.m.id === m.id ? 'selected' : ''}>${e(this.modelDisplayName(r.m, r.n))} (${e(UIManager.inferModelCompany(r.m))}${r.m.quantization ? ' · ' + e(r.m.quantization) : ''})</option>`).join('');
                return `<div class="ms-cmp-colhead">
                    <div class="ms-spread ms-wrap" style="gap:6px">
                        <span class="ms-eyebrow">${e(t('ms.cmp.modelSide', { side: side.toUpperCase() }))}</span>
                        <div class="ms-row" style="gap:5px">${tags.map(tg => `<span class="ms-pill gold">${e(tg)}</span>`).join('')}<button type="button" class="ms-btn link" data-ms-do="openModelFromModal" data-ms-id="${m.id}">${e(t('ms.open'))} →</button></div>
                    </div>
                    <select class="ms-select" data-ms-k="cmpPick_${side}" aria-label="Model ${side.toUpperCase()}">${opts}</select>
                    <div class="ms-cmp-meta">
                        <span>${e(m.provider || 'auto')}</span>
                        <span class="ms-mono">${e(m.model || t('ar.notConfigured'))}</span>
                        ${m.quantization ? `<span>${e(m.quantization)}</span>` : ''}
                    </div>
                </div>`;
            };

            const coreHtml = PARITY_CORE.map(sp => this.msCmpRowHtml(a, b, sp)).join('');
            const advHtml = PARITY_ADV.map(sp => this.msCmpRowHtml(a, b, sp)).join('');
            const advOpen = advDiffs > 0 || this._msOpenFolds.has('cmp:adv');

            const bodyHtml = `<div class="ms-spread ms-wrap" style="gap:10px">
                    <div class="ms-row ms-wrap" style="gap:10px">
                        ${totalDiffs === 0
                            ? `<span class="ms-pill ok">✓ ${e(t('ms.cmp.fullParity', { n: ALL_PARITY.length }))}</span>`
                            : `<span class="ms-pill warn">${this.msUiIcon('warn')} ${e(t('ms.cmp.diffCount', { n: totalDiffs, core: coreDiffs, adv: advDiffs }))}</span>`}
                        <label class="ms-check"><input type="checkbox" data-ms-k="cmpDiffOnly" ${this._msCmpDiffOnly ? 'checked' : ''}><span>${e(t('ms.cmp.diffOnly'))}</span></label>
                    </div>
                    <div class="ms-row ms-wrap" style="gap:6px">
                        ${totalDiffs > 0 ? `<button type="button" class="ms-btn small" data-ms-do="cmpSyncAll" data-ms-id="a2b">${e(t('ms.cmp.matchA2B'))}</button><button type="button" class="ms-btn small" data-ms-do="cmpSyncAll" data-ms-id="b2a">${e(t('ms.cmp.matchB2A'))}</button>` : ''}
                    </div>
                </div>
                ${pairs.length ? `<div class="ms-row ms-wrap" style="gap:6px"><span class="ms-sub">${e(t('ms.cmp.arenaPairs'))}</span>${pairs.slice(0, 4).map(([x, y]) =>
                    `<button type="button" class="ms-btn small ${(this._msCmpA === x.m.id && this._msCmpB === y.m.id) ? 'on' : ''}" data-ms-do="cmpPair" data-ms-id="${x.m.id}|${y.m.id}">${e(t('ar.slot', { n: x.seat }))} vs ${e(t('ar.slot', { n: y.seat }))}</button>`
                ).join('')}</div>` : ''}
                <div class="ms-cmp-head">
                    <div class="ms-cmp-corner">
                        <span class="ms-eyebrow">${e(t('ms.cmp.setting'))}</span>
                        <span class="ms-sub">${e(t('ms.cmp.clickHelp'))}</span>
                    </div>
                    ${colHead(a, 'a')}
                    <div class="ms-cmp-swap"><button type="button" class="ms-btn small" data-ms-do="cmpSwap" title="${e(t('ms.cmp.swap'))}">⇄</button></div>
                    ${colHead(b, 'b')}
                </div>
                <div class="ms-stack" style="gap:6px">
                    <div class="ms-spread" style="padding:2px 2px 0"><strong style="color:var(--ms-gold)">${e(t('ms.cmp.coreSec'))}</strong><span class="ms-sub">${coreDiffs ? coreDiffs + ' diff' : '✓ ' + e(t('ms.cmp.match'))}</span></div>
                    <div class="ms-cmp-rows">${coreHtml || `<div class="ms-notice good" style="text-align:center">✓ ${e(t('ms.cmp.coreMatch'))}</div>`}</div>
                </div>
                <details class="ms-fold" data-ms-fold="cmp:adv" ${advOpen ? 'open' : ''}>
                    <summary>${this.msUiIcon('tune')}<span class="ms-sum"><strong>${e(t('ms.cmp.advSec'))}</strong><small style="${advDiffs ? 'color:var(--ms-amber)' : ''}">${advDiffs ? e(t('ms.cmp.advDiff', { n: advDiffs })) : '✓ ' + e(t('ms.cmp.match'))}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                    <div class="ms-inside" style="padding-bottom:4px">
                        <div class="ms-cmp-rows">${advHtml || `<div class="ms-notice good" style="text-align:center">✓ ${e(t('ms.cmp.advMatch'))}</div>`}</div>
                    </div>
                </details>
                <p class="ms-sub" style="margin:0">${e(t('ms.cmp.safeNote'))}</p>`;

            if (keepScroll && this._msDlg && this._msDlg.open && this._msDlg.classList.contains('compare')) {
                const sc = this._msDlg.scrollTop;
                const dbody = this._msDlg.querySelector('.ms-dbody');
                if (dbody) dbody.innerHTML = bodyHtml;
                this._msDlg.scrollTop = sc;
                if (this._msActiveHelp) this.msPositionHelp();
            } else {
                this.msOpenDialog(t('ms.cmp.title'), bodyHtml, 'compare');
            }
        },

        // ---- Model Library Workspace (Cards / Rows / Matrix + 5-Fold Live Inspector) ----
        msFilteredModelRows() {
            const rows = this.orderedModels();
            const q = String(this._msLibQuery || '').trim().toLowerCase();
            const terms = q ? q.split(/\s+/).filter(Boolean) : [];
            const inSeatSet = new Set();
            if (this._arenaConfig && Array.isArray(this._arenaConfig.slots)) {
                this._arenaConfig.slots.slice(0, this._arenaConfig.count || 4).forEach(sl => { if (sl.control !== 'ki') inSeatSet.add(sl.control); });
            }
            if (this._campaignConfig && Array.isArray(this._campaignConfig.slots)) {
                this._campaignConfig.slots.slice(0, this._campaignConfig.count || 3).forEach(sl => { if (sl.control !== 'ki') inSeatSet.add(sl.control); });
            }
            const hasIssue = m => {
                if (m.provider === 'mcp') return !m.mcpToken;
                return !m.endpoint || !m.model || !!this.parseExtraBody(m.extraBody).error || (m._status && m._status.cls === 'err') || (m._check && !m._check.ok);
            };
            return rows.filter(({ m, n }) => {
                const f = this._msLibFilter;
                if (f === 'pinned' && !m.pinned) return false;
                if (f === 'seats' && !inSeatSet.has(m.id)) return false;
                if (f === 'local' && modelKind(m) !== 'local') return false;
                if (f === 'cloud' && modelKind(m) !== 'cloud') return false;
                if (f === 'mcp' && m.provider !== 'mcp') return false;
                if (f === 'issues' && !hasIssue(m)) return false;
                if (terms.length) {
                    const hay = [this.modelDisplayName(m, n), UIManager.inferModelCompany(m), m.model, m.endpoint, m.modelVersion, m.quantization, m.harness, m.provider].join(' ').toLowerCase();
                    if (!terms.every(w => hay.includes(w))) return false;
                }
                return true;
            });
        },

        msRenderArenaLibrary(preserveScroll = false) {
            if (!this._msInited) this.msInit();
            const list = document.getElementById('modelLibraryList');
            if (!list || !this._arenaConfig) return;
            const back = document.getElementById('libBackBtn');
            if (back) back.textContent = t(this._libReturn === 'benchScreen' ? 'ar.backToBench' : 'ar.backToArena');
            const picker = document.getElementById('libPresetPicker');
            if (picker) { picker.innerHTML = this.presetOptionsHtml(); picker.setAttribute('aria-label', t('ar.addPreset')); }

            const models = this._arenaConfig.models || [];
            if (!models.some(x => x.id === this._msSelectedModelId)) {
                this._msSelectedModelId = models[0] ? models[0].id : null;
            }
            const catEl = list.querySelector('.ms-catalog');
            const panEl = list.querySelector('.ms-panel-body');
            const catScroll = preserveScroll && catEl ? catEl.scrollTop : 0;
            const panScroll = preserveScroll && panEl ? panEl.scrollTop : 0;

            const e = s => this.escapeHtml(String(s || ''));
            const mode = this.libSortMode();
            const allRows = this.orderedModels();
            const visRows = this.msFilteredModelRows();
            const countOf = fk => {
                const prev = this._msLibFilter; this._msLibFilter = fk;
                const prevQ = this._msLibQuery; this._msLibQuery = '';
                const c = this.msFilteredModelRows().length;
                this._msLibFilter = prev; this._msLibQuery = prevQ;
                return c;
            };
            const filters = [
                ['all', t('ms.filter.all')], ['pinned', '★ ' + t('ms.filter.pinned')],
                ['seats', t('ms.filter.seats')], ['local', t('ar.presetLocal')],
                ['cloud', t('ar.presetCloud')], ['mcp', 'MCP'], ['issues', t('ms.filter.issues')]
            ];
            const isMatrix = this._msLibView === 'matrix';

            list.innerHTML = `<div class="ms-lib-toolbar">
                    <div class="ms-row ms-wrap" style="flex:1;gap:8px">
                        <div class="ms-search">${this.msUiIcon('search')}<input type="search" id="msLibSearch" class="ms-input" value="${e(this._msLibQuery)}" placeholder="${e(t('ms.searchModelsPh'))}" autocomplete="off"></div>
                        <select class="ms-select fit" data-ms-k="libSort" aria-label="${e(t('ar.sortBy'))}">
                            <option value="company" ${mode === 'company' ? 'selected' : ''}>${e(t('ms.sortCompany'))}</option>
                            <option value="name" ${mode === 'name' ? 'selected' : ''}>${e(t('ar.sortName'))}</option>
                            <option value="added" ${mode === 'added' ? 'selected' : ''}>${e(t('ar.sortAdded'))}</option>
                            <option value="ready" ${mode === 'ready' ? 'selected' : ''}>${e(t('ms.sortReady'))}</option>
                        </select>
                        <div class="ms-seg" role="group" aria-label="View mode">
                            <button type="button" class="${this._msLibView === 'cards' ? 'on' : ''}" data-ms-do="libView" data-ms-id="cards">${this.msUiIcon('grid')}<span>${e(t('ms.view.cards'))}</span></button>
                            <button type="button" class="${this._msLibView === 'rows' ? 'on' : ''}" data-ms-do="libView" data-ms-id="rows">${this.msUiIcon('list')}<span>${e(t('ms.view.rows'))}</span></button>
                            <button type="button" class="${this._msLibView === 'matrix' ? 'on' : ''}" data-ms-do="libView" data-ms-id="matrix">${this.msUiIcon('matrix')}<span>${e(t('ms.view.matrix'))}</span></button>
                        </div>
                    </div>
                    <div class="ms-row ms-wrap" style="gap:7px">
                        <button type="button" class="ms-btn primary" data-ms-do="openAddModal">${this.msUiIcon('plus')}<span>${e(t('ar.addModel').replace(/^[+＋]\s*/, ''))}</span></button>
                        <button type="button" class="ms-btn" data-ms-do="testVisible">${this.msUiIcon('check')}<span>${e(t('ms.testVisible'))}</span></button>
                        <button type="button" class="ms-btn" data-ms-do="openBackupModal">${this.msUiIcon('backup')}<span>${e(t('ms.backupBtn'))}</span></button>
                    </div>
                </div>
                <div class="ms-lib-filters">
                    ${filters.map(([fk, fl]) => {
                        const c = countOf(fk);
                        const issueCls = (fk === 'issues' && c > 0) ? ' has-issues' : '';
                        return `<button type="button" class="ms-btn small ${this._msLibFilter === fk ? 'on' : ''}${issueCls}" data-ms-do="libFilter" data-ms-id="${fk}">${e(fl)} <span class="ms-tnum" style="opacity:.72">${c}</span></button>`;
                    }).join('')}
                </div>
                <div class="ms-lib-workspace ${isMatrix ? 'is-matrix' : ''} ${this._msEditing ? 'is-editing' : ''}" id="msLibWs">
                    ${isMatrix
                        ? this.msRenderLibraryMatrixHtml(visRows)
                        : `<div class="ms-catalog ${this._msLibView === 'rows' ? 'is-dense' : ''}" id="msLibCatalog">${this.msRenderLibraryDirectoryHtml(visRows, allRows.length)}</div>
                           <aside class="ms-panel" id="msLibInspector">${this.msRenderLibraryInspectorHtml()}</aside>`}
                </div>`;

            if (preserveScroll) {
                const nc = list.querySelector('.ms-catalog');
                const np = list.querySelector('.ms-panel-body');
                if (nc) nc.scrollTop = catScroll;
                if (np) np.scrollTop = panScroll;
            }
            this.msSyncNav();
            if (!(this.game && this.game.gameStarted) && typeof this.refreshSeatReadiness === 'function') this.refreshSeatReadiness();
            this.msWatchMcpStatus();
        },

        // An MCP card's status is read when the library is drawn, and the hub answers a
        // moment after the page loads: a library opened at once said "hub not running" until
        // something else redrew it. It redraws when what its MCP cards say has changed, never
        // while the user is typing in it.
        msMcpStatusSig() {
            return (this._arenaConfig.models || []).filter(m => m.provider === 'mcp')
                .map(m => m.id + ':' + this.msModelStatusTuple(m)[1]).join('|');
        },
        msWatchMcpStatus() {
            if (typeof WarMcpLink !== 'function' || !this._arenaConfig) return;
            this._msMcpSig = this.msMcpStatusSig();
            for (const m of (this._arenaConfig.models || [])) {
                if (m.provider !== 'mcp' || !m.mcpToken) continue;
                const link = WarMcpLink.shared(this.mcpHub(m));
                if (link._libWatch) continue;
                link._libWatch = link.onChange(() => {
                    const screen = document.getElementById('modelLibraryScreen');
                    if (!screen || !screen.classList.contains('active')) return;
                    if (this.msMcpStatusSig() === this._msMcpSig) return;
                    const f = document.activeElement;
                    if (f && screen.contains(f) && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) return;
                    this.msRenderArenaLibrary(true);
                });
            }
        },

        msModelStatusTuple(m) {
            if (m.provider === 'mcp') {
                if (typeof WarMcpLink === 'function' && m.mcpToken) {
                    const st = WarMcpLink.shared(this.mcpHub(m)).status(m.mcpToken);
                    if (st.joined) return ['ok', t('seat.ready')];
                    if (st.hub) return ['warn', t('seat.waitHarness')];
                }
                return ['dim', t('seat.hubDown')];
            }
            const check = this.currentCheck(m);
            if (check && check.ok) return ['ok', t('lu.checked')];
            if (this.keyMissing(m)) return ['warn', t('seat.why_noKey')];
            if (check && !check.ok) return ['bad', this.checkFailWhy ? this.checkFailWhy(check) : t('seat.failed')];
            if (m._status && m._status.cls === 'ok') return ['ok', t('ms.connected')];
            if (m._status && m._status.cls === 'err') return ['bad', this.connectionFailWhy ? this.connectionFailWhy(m._status) : t('seat.failed')];
            if (m._status && m._status.cls === 'pending') return ['warn', t('ar.testing')];
            if (!m.endpoint || !m.model) return ['warn', t('ar.notConfigured')];
            return ['dim', t('seat.unchecked')];
        },

        msRenderLibraryDirectoryHtml(visRows, totalCount) {
            const e = s => this.escapeHtml(String(s || ''));
            if (!totalCount) {
                return `<div class="ms-stack" style="align-items:center;padding:42px 16px;text-align:center">
                    <p class="ms-sub">${e(t('ar.libEmpty'))}</p>
                    <button type="button" class="ms-btn primary" data-ms-do="openAddModal">${this.msUiIcon('plus')}<span>${e(t('ar.addModel').replace(/^[+＋]\s*/, ''))}</span></button>
                </div>`;
            }
            if (!visRows.length) {
                return `<div class="ms-stack" style="align-items:center;padding:36px 16px;text-align:center">
                    <p class="ms-sub">${e(t('ar.modelNoMatch'))}</p>
                    <button type="button" class="ms-btn small" data-ms-do="libClearFilter">${e(t('ms.clearFilters'))}</button>
                </div>`;
            }
            const dense = this._msLibView === 'rows';
            const tile = ({ m, n }) => {
                const sel = m.id === this._msSelectedModelId;
                const kind = modelKind(m);
                const kindIcon = kind === 'mcp' ? 'mcp' : kind === 'cloud' ? 'cloud' : kind === 'local' ? 'server' : 'custom';
                const kindLabel = kind === 'mcp' ? 'MCP' : kind === 'cloud' ? t('ar.presetCloud') : kind === 'local' ? t('ar.presetLocal') : 'Custom';
                const [tone, stLbl] = this.msModelStatusTuple(m);
                const tags = this.msSeatTagsFor(m);
                const sub = m.provider === 'mcp'
                    ? `${this.mcpHarnessName(m.harness)}${m.model ? ' · ' + m.model : ''}`
                    : (m.model || m.endpoint || t('ar.notConfigured'));
                const meta = [m.provider === 'mcp' ? 'MCP' : (m.provider || 'auto'), m.quantization, m.modelVersion].filter(Boolean).join(' · ');
                const kindHtml = `<span class="ms-tile-kind">${this.msUiIcon(kindIcon)}<span>${e(kindLabel)}</span></span>`;
                const inner = dense
                    ? `<span class="ms-stack" style="gap:2px"><div class="ms-tile-title">${this.msLogo(m, 22)}${e(this.modelDisplayName(m, n))}</div><small class="ms-sub">${e(UIManager.inferModelCompany(m))}</small></span><span class="ms-stack" style="gap:2px">${kindHtml}<div class="ms-tile-sub ms-mono">${e(sub)}</div></span>`
                    : `${this.msTileScene(kind)}${kindHtml}<div class="ms-tile-title">${this.msLogo(m, 22)}${e(this.modelDisplayName(m, n))}</div><div class="ms-tile-sub ms-mono">${e(sub)}</div>`;
                return `<article class="ms-tile is-${kind} ${sel ? 'sel' : ''}">
                    <button type="button" class="ms-pin-btn ${m.pinned ? 'on' : ''}" data-ms-do="togglePin" data-ms-id="${m.id}" title="${e(t('ms.filter.pinned'))}" aria-pressed="${!!m.pinned}">${this.msUiIcon('star', m.pinned ? 'filled' : '')}</button>
                    <button type="button" class="ms-tile-pick" data-ms-do="selectModel" data-ms-id="${m.id}">
                        ${inner}
                        <div class="ms-tile-tail">
                            <span class="ms-status ${tone}"><span class="ms-dot"></span>${e(stLbl)}</span>
                            ${meta ? `<span class="ms-pill">${e(meta)}</span>` : ''}
                            ${tags.map(tg => `<span class="ms-pill gold">${e(tg)}</span>`).join('')}
                        </div>
                    </button>
                </article>`;
            };

            if (this.libSortMode() === 'company') {
                const companies = [...new Set(visRows.map(r => UIManager.inferModelCompany(r.m)))];
                return companies.map(co => {
                    const group = visRows.filter(r => UIManager.inferModelCompany(r.m) === co);
                    const folded = this._msFoldedCompanies.has(co);
                    return `<section>
                        <button type="button" class="ms-co-head" data-ms-do="toggleCompany" data-ms-id="${e(co)}" aria-expanded="${!folded}">
                            ${this.msUiIcon(folded ? 'next' : 'down')}
                            <span>${e(co)} <small class="ms-tnum" style="color:var(--ms-sub);font-weight:400">${group.length}</small></span>
                        </button>
                        ${folded ? '' : `<div class="ms-tiles">${group.map(tile).join('')}</div>`}
                    </section>`;
                }).join('');
            }
            return `<div class="ms-tiles">${visRows.map(tile).join('')}</div>`;
        },

        msRenderLibraryMatrixHtml(visRows) {
            const e = s => this.escapeHtml(String(s || ''));
            return `<div class="ms-matrix-wrap"><div class="ms-matrix-scroll"><table class="ms-matrix-table">
                <thead><tr>
                    <th>${e(t('ms.company'))}</th><th>${e(t('ar.fName'))}</th><th>${e(t('ar.fProvider'))}</th>
                    <th>${e(t('ar.fContextBudget'))}</th><th>${e(t('ar.fMaxTokens'))}</th><th>${e(t('ar.fReasoning'))}</th>
                    <th>${e(t('ar.fTemperature'))}</th><th>${e(t('ar.minimizeTokens'))}</th><th>${e(t('ar.toolFallback'))}</th>
                    <th>${e(t('ar.fLanes'))}</th><th>${e(t('ms.status'))}</th><th></th>
                </tr></thead>
                <tbody>${visRows.map(({ m, n }) => {
                    const [tone, stLbl] = this.msModelStatusTuple(m);
                    const isMcp = m.provider === 'mcp';
                    return `<tr class="${m.id === this._msSelectedModelId ? 'sel' : ''}" data-ms-row-model="${m.id}">
                        <td>${e(UIManager.inferModelCompany(m))}</td>
                        <td>${this.msLogo(m, 18)}<strong>${e(this.modelDisplayName(m, n))}</strong><div class="ms-sub ms-mono">${e(m.model || '')}</div></td>
                        <td>${e(isMcp ? 'MCP' : (m.provider || 'auto'))}</td>
                        <td class="ms-tnum">${isMcp ? '—' : e(m.contextSize || '65536')}</td>
                        <td class="ms-tnum">${isMcp ? '—' : e(m.maxTokens || '8192')}</td>
                        <td>${e(m.reasoning || '—')}</td>
                        <td class="ms-tnum">${isMcp ? '—' : e(m.temperature !== '' ? m.temperature : '—')}</td>
                        <td>${isMcp ? '—' : (m.minimizeTokens ? e(t('ms.on')) : e(t('ms.off')))}</td>
                        <td>${isMcp ? '—' : (m.toolFallback ? e(t('ms.on')) : e(t('ms.off')))}</td>
                        <td class="ms-tnum">${isMcp ? '—' : this.laneCountOf(m)}</td>
                        <td><span class="ms-status ${tone}"><span class="ms-dot"></span>${e(stLbl)}</span></td>
                        <td>${isMcp ? '' : `<button type="button" class="ms-btn small" data-ms-do="compareFromModel" data-ms-id="${m.id}">${this.msUiIcon('compare')}<span>${e(t('ms.cmp.btn'))}</span></button>`}</td>
                    </tr>`;
                }).join('')}</tbody>
            </table></div></div>`;
        },

        msRenderLibraryInspectorHtml() {
            const m = this.getArenaModel(this._msSelectedModelId);
            const e = s => this.escapeHtml(s == null ? '' : String(s));
            if (!m) {
                return `<div class="ms-panel-body" style="display:grid;place-items:center"><p class="ms-sub">${e(t('ar.libEmpty'))}</p></div>`;
            }
            const idx = (this._arenaConfig.models || []).indexOf(m) + 1;
            const displayName = this.modelDisplayName(m, idx);
            const company = UIManager.inferModelCompany(m);
            const isMcp = m.provider === 'mcp';
            const [tone, stLbl] = this.msModelStatusTuple(m);
            const capText = !isMcp ? this.capabilitySummary(m) : '';
            const statusHtml = m._status
                ? `<span class="test-status ${m._status.cls}" id="modelStatus-${m.id}">${e(m._status.text)}</span>`
                : `<span class="test-status" id="modelStatus-${m.id}"></span>`;
            const apiCount = (this._arenaConfig.models || []).filter(x => x.provider !== 'mcp').length;

            // Header bar with quick actions
            const headHtml = `<div class="ms-panel-head">
                <div class="ms-spread ms-wrap" style="gap:6px">
                    <div class="ms-row" style="gap:6px">
                        <button type="button" class="ms-btn small ms-narrow" data-ms-do="backToCatalog">${this.msUiIcon('back')}</button>
                        <span class="ms-eyebrow">${e(company)}</span>
                    </div>
                    <span class="ms-status ${tone}"><span class="ms-dot"></span>${e(stLbl)}</span>
                </div>
                <h3>${e(displayName)}</h3>
                ${capText ? `<div class="ms-sub" style="margin-bottom:6px">${e(capText)}</div>` : ''}
                <div class="ms-row ms-wrap" style="margin-top:9px;gap:6px">
                    ${isMcp
                        ? `<button type="button" class="ms-btn primary small" data-ms-do="openMcpAssist" data-ms-id="${m.id}">${this.msUiIcon('mcp')}<span>${e(stripEmoji(t('mcp.as.open')))}</span></button>`
                        : `<button type="button" class="ms-btn primary small" data-ms-do="testModel" data-ms-id="${m.id}">${e(stripEmoji(t('ar.test')))}</button>
                           <button type="button" class="ms-btn small" data-ms-do="checkModel" data-ms-id="${m.id}" title="${e(t('ar.checkTip'))}">${e(stripEmoji(t('ar.check')))}</button>
                           ${this.benchButton(m)}
                           ${apiCount >= 2 ? `<button type="button" class="ms-btn small" data-ms-do="compareFromModel" data-ms-id="${m.id}">${this.msUiIcon('compare')}<span>${e(t('ms.cmp.btn'))}</span></button>` : ''}`}
                    <button type="button" class="ms-btn small" data-ms-do="dupModel" data-ms-id="${m.id}" title="${e(t('ms.duplicate'))}">${this.msUiIcon('copy')}<span>${e(t('ms.duplicate'))}</span></button>
                    <button type="button" class="ms-btn small" data-ms-do="assignModel" data-ms-id="${m.id}">${e(t('ms.assignSeat'))}</button>
                    <button type="button" class="ms-btn small danger" data-ms-do="removeModel" data-ms-id="${m.id}" title="${e(t('ar.removeModel'))}">${this.msUiIcon('trash')}</button>
                </div>
                <div style="margin-top:6px">${statusHtml}</div>
            </div>`;

            const bodyHtml = isMcp ? this.msRenderMcpInspectorBody(m) : this.msRenderApiInspectorBody(m);
            const footHtml = `<div class="ms-panel-foot">
                <span class="ms-sub">${e(t('ms.assignedTo'))}: ${e(this.msSeatTagsFor(m).join(', ') || t('ms.none'))}</span>
                <button type="button" class="ms-btn small" data-ms-do="leaveLib">${e(t(this._libReturn === 'benchScreen' ? 'ar.backToBench' : 'ar.backToArena'))}</button>
            </div>`;
            return headHtml + `<div class="ms-panel-body">${bodyHtml}</div>` + footHtml;
        },

        // In the lists; like everywhere outside the form below, only while logos are shown.
        msLogo(m, px) { return this.logosOn() ? ModelLogos.html(m.logo, px) : ''; },
        // The model's logo: what it looks like now, and the buttons to choose or remove it.
        msLogoField(m) {
            const e = s => this.escapeHtml(s), pic = ModelLogos.html(m.logo, 40);
            return `<div class="ms-field"><span class="ms-field-label">${e(t('ms.logo'))}</span>
                <div class="ms-row" style="gap:8px">
                    ${pic || '<span class="ms-logo-none" aria-hidden="true"></span>'}
                    <button type="button" class="ms-btn small" data-ms-do="logoPick" data-ms-id="${m.id}">${e(t(pic ? 'ms.logoChange' : 'ms.logoPick'))}</button>
                    ${pic ? `<button type="button" class="ms-btn small" data-ms-do="logoDrop" data-ms-id="${m.id}">${e(t('ms.logoDrop'))}</button>` : ''}
                </div>
                <small class="ms-sub">${e(t('ms.logoNote'))}</small></div>`;
        },

        msRenderMcpInspectorBody(m) {
            const e = s => this.escapeHtml(s == null ? '' : String(s));
            const shell = this.mcpShell();
            const conn = this.mcpConnect(m);
            const harnesses = this.mcpHarnesses();
            const harnessOpts = harnesses.map(h => `<option value="${h.id}" ${m.harness === h.id ? 'selected' : ''}>${e(h.name || t('mcp.otherHarness'))}</option>`).join('');
            const tab = (v, lbl) => `<button type="button" class="ms-btn small ${shell === v ? 'on' : ''}" data-ms-do="mcpShell" data-ms-id="${v}">${lbl}</button>`;

            return `<details class="ms-fold" data-ms-fold="insp:identity" open>
                <summary>${this.msUiIcon('mcp')}<span class="ms-sum"><strong>${e(t('mcp.title'))}</strong><small>${e(this.mcpHarnessName(m.harness))} · ${e(m.mcpToken || '')}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    <div class="ms-g2">
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fName'))}</label><input type="text" class="ms-input" value="${e(m.name)}" data-ms-m="${m.id}" data-ms-mf="name" placeholder="${e(this.mcpHarnessName(m.harness))}"></div>
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fProvider'))}</label><select class="ms-select" data-ms-m="${m.id}" data-ms-mf="provider">${this.providerOptionsHtml(m)}</select></div>
                    </div>
                    <div class="ms-g2">
                        <div class="ms-field"><label class="ms-field-label">${e(t('mcp.fHarness'))}</label><select class="ms-select" data-ms-m="${m.id}" data-ms-mf="harness">${harnessOpts}</select></div>
                        <div class="ms-field"><label class="ms-field-label">${e(t('mcp.fModel'))}</label><input type="text" class="ms-input" value="${e(m.model)}" data-ms-m="${m.id}" data-ms-mf="model" placeholder="${e(t('mcp.fModelPh'))}"></div>
                    </div>
                    ${this.msLogoField(m)}
                    <div class="ms-g3" data-help-group="archival">
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fModelVersion'))}</span>${this.msTipBtn('archival')}</span><input type="text" class="ms-input" value="${e(m.modelVersion)}" data-ms-m="${m.id}" data-ms-mf="modelVersion" placeholder="${e(t('ar.fModelVersionPh'))}"></div>
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fQuantization'))}</label><input type="text" class="ms-input" list="warQuantPresets" value="${e(m.quantization)}" data-ms-m="${m.id}" data-ms-mf="quantization" placeholder="${e(t('ar.fQuantizationPh'))}"></div>
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fReasoning'))}</label><input type="text" class="ms-input" list="warReasoningPresets" value="${e(m.reasoning)}" data-ms-m="${m.id}" data-ms-mf="reasoning" placeholder="high / medium / off"></div>
                    </div>
                    <div class="ms-g2" data-help-group="mcpHub">
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('mcp.fHub'))}</span>${this.msTipBtn('mcpHub')}</span><input type="text" class="ms-input mono" value="${e(this.mcpHub(m))}" data-ms-m="${m.id}" data-ms-mf="mcpEndpoint"></div>
                        <div class="ms-field"><label class="ms-field-label">${e(t('mcp.fSeat'))}</label>
                            <div class="ms-row" style="gap:6px"><code class="ms-mono" style="flex:1;padding:6px 8px;border:1px solid var(--ms-rule);border-radius:4px;background:var(--ms-deep);color:var(--ms-gold)">${e(m.mcpToken || '')}</code>
                            <button type="button" class="ms-btn small" data-ms-do="mcpRenew" data-ms-id="${m.id}" title="${e(t('mcp.newTokenTip'))}">${e(t('mcp.newToken'))}</button></div>
                        </div>
                    </div>
                    <p class="ms-sub" style="margin:0">${e(t('mcp.ownAddr'))} <code class="ms-mono">${e(this.mcpSeatUrl(m))}</code></p>
                </div>
            </details>
            <details class="ms-fold" data-ms-fold="mcp:s1" ${this._msOpenFolds.has('mcp:s1') ? 'open' : ''}>
                <summary>${this.msUiIcon('server')}<span class="ms-sum"><strong>${e(t('mcp.step1'))}</strong><small>${e(t('mcp.step1Hint'))}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    <div class="ms-row" style="gap:6px">${tab('ps', 'PowerShell')}${tab('sh', 'bash')}<button type="button" class="ms-btn small" data-ms-do="mcpCheckHub" data-ms-id="${m.id}">${e(t('mcp.checkHub'))}</button><span class="test-status" id="mcpHubStatus-${m.id}"></span></div>
                    ${this.mcpCode(this.mcpStartCommand(shell))}
                    ${this.mcpWhereNotes()}
                </div>
            </details>
            <details class="ms-fold" data-ms-fold="mcp:s2" ${this._msOpenFolds.has('mcp:s2') ? 'open' : ''}>
                <summary>${this.msUiIcon('code')}<span class="ms-sum"><strong>${e(t('mcp.step2'))}</strong><small>${e(conn.how)}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    ${this.mcpCode(conn.code)}
                    <p class="ms-sub" style="margin:0">${e(t('mcp.step2Self'))}</p>
                    ${this.mcpCode(this.mcpSelfSetup(m))}
                </div>
            </details>
            <details class="ms-fold" data-ms-fold="mcp:s3" ${this._msOpenFolds.has('mcp:s3') ? 'open' : ''}>
                <summary>${this.msUiIcon('play')}<span class="ms-sum"><strong>${e(t('mcp.step3'))}</strong><small>${e(t('mcp.step3Hint'))}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    ${this.mcpCode(this.mcpStartLine(m))}
                    <p class="ms-sub" style="margin:0">${e(t('mcp.step3Long'))}</p>
                    ${this.mcpCode(this.mcpKickoff(m))}
                </div>
            </details>`;
        },

        msRenderApiInspectorBody(m) {
            const e = s => this.escapeHtml(s == null ? '' : String(s));
            const modelIds = [...new Set(m.availableModels || [])].sort((a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' }));
            (this._mdlIds || (this._mdlIds = {}))[m.id] = modelIds;
            const modelNote = !modelIds.length
                ? `<span class="mdl-note">${e(t('ar.modelLoadHint'))}</span>`
                : (m.model && !modelIds.includes(m.model)
                    ? `<span class="mdl-note warn">${e(t('ar.modelNotListed'))}</span>`
                    : `<span class="mdl-note">${e(t('ar.modelPickHint', { n: modelIds.length }))}</span>`);
            const selAuth = v => (m.auth && m.auth.type === v) ? 'selected' : '';
            const langOpts = this.msModelLangs().map(l => `<option value="${l.code}" ${(m.language || 'en') === l.code ? 'selected' : ''}>${e((window.I18N_MODEL_LANG_NAME || {})[l.code] || l.label)}</option>`).join('');
            const prov = typeof OpenAIAIManager !== 'undefined' ? OpenAIAIManager.resolveProvider(m) : 'openai';
            const isOllama = prov === 'ollama';
            const defs = typeof OpenAIAIManager !== 'undefined' ? OpenAIAIManager.samplingDefaults(prov) : { temperature: null, topP: null, topK: null };
            const defPh = {
                temperature: defs.temperature != null ? defs.temperature : t('ar.samplingDefault'),
                topP: defs.topP != null ? defs.topP : t('ar.samplingDefault'),
                topK: defs.topK != null ? defs.topK : t('ar.samplingDefault')
            };
            const rejected = (m.rejectedParams && typeof m.rejectedParams === 'object') ? m.rejectedParams : {};
            const rejTag = flag => rejected[flag] ? ` <span class="ms-pill bad" title="${e(t('ar.paramRejectedTitle'))}">${e(t('ar.paramRejected'))}</span>` : '';
            const rejKeys = Object.keys(rejected).filter(k => rejected[k]);

            // Server-aware reasoning control: the levels the endpoint reported, else the dialect's own.
            const th = this.thinkingFor(m);
            const lvl = v => /^-1$/.test(v) ? t('ar.thinkAuto') : /^\d+$/.test(v) ? t('ar.thinkTokens', { n: v }) : v;
            const opt = (v, lbl) => `<option value="${e(v)}" ${String(m.reasoning || '') === String(v) ? 'selected' : ''}>${e(lbl)}</option>`;
            let reasoningControl = '';
            if (th) {
                if (!th.source || th.unsupported) {
                    reasoningControl = `<select class="ms-select" disabled><option>${e(t('ar.thinkNotSupported'))}</option></select>`;
                } else {
                    const defLbl = th.def ? t('ar.thinkDefault', { v: lvl(th.def) }) : t('ar.reasoningOff');
                    const offValue = th.canOff ? (th.send === 'google' ? '0' : 'off') : null;
                    const levels = th.levels.concat(m.reasoning && /^-?\d+$/.test(m.reasoning) && !th.levels.includes(String(m.reasoning)) && String(m.reasoning) !== offValue ? [String(m.reasoning)] : []);
                    reasoningControl = `<select class="ms-select" data-ms-m="${m.id}" data-ms-mf="reasoning">${opt('', defLbl)}${levels.map(v => opt(v, lvl(v))).join('')}${th.canOn ? opt('on', t('ar.reasoningOn')) : ''}${offValue ? opt(offValue, t('ar.reasoningNo')) : ''}</select>`;
                }
            } else if (prov === 'ollama') {
                reasoningControl = `<select class="ms-select" data-ms-m="${m.id}" data-ms-mf="reasoning">${opt('', t('ar.reasoningOff'))}${opt('on', t('ar.reasoningOn'))}${opt('off', t('ar.reasoningNo'))}</select>`;
            } else {
                const efforts = (typeof OpenAIAIManager !== 'undefined' && OpenAIAIManager.REASONING_EFFORTS) || ['minimal', 'low', 'medium', 'high', 'xhigh'];
                reasoningControl = `<select class="ms-select" data-ms-m="${m.id}" data-ms-mf="reasoning">${opt('', t('ar.reasoningOff'))}${efforts.map(v => opt(v, v)).join('')}${opt('on', t('ar.thinkOn'))}${opt('off', t('ar.thinkOff'))}</select>`;
            }

            // Anthropic thinking budget / sampling conflict alert
            const cap = parseInt(m.maxTokens, 10) || 8192;
            const bud = parseInt(m.reasoning, 10);
            const warns = [];
            if (prov === 'anthropic' && isFinite(bud) && bud > 0) {
                if (typeof OpenAIAIManager !== 'undefined' && OpenAIAIManager.anthropicThinkingBudget(Math.max(1024, bud), cap) == null) {
                    warns.push(t('ar.thinkNeedsHeadroom', { cap, min: 1024 }));
                } else if (m.temperature !== '' || m.topP !== '' || m.topK !== '') {
                    warns.push(t('ar.thinkOverridesSampling'));
                }
            }
            if (th && th.send === 'anthropic-effort' && m.reasoning && (m.temperature !== '' || m.topP !== '' || m.topK !== ''))
                warns.push(t('ar.thinkOverridesSampling'));
            const extraBodyErr = this.parseExtraBody(m.extraBody).error;
            const sampleActive = ['temperature', 'topP', 'topK', 'minP', 'presencePenalty', 'repetitionPenalty'].filter(k => String(m[k] || '').trim() !== '').length;
            const company = UIManager.inferModelCompany(m);
            const openId = k => this._msOpenFolds.has(k) ? 'open' : '';
            // The form in the order it is filled in: a cloud provider wants the key before the
            // model, a server of your own mostly none at all.
            const cloud = !!UIManager.cloudPresetOf(m);
            const authHtml = `<div class="ms-field"><label class="ms-field-label">${e(t('ar.fAuth'))}</label>
                    <select class="ms-select" data-ms-m="${m.id}" data-ms-mf="authType">
                        <option value="none" ${selAuth('none')}>${e(t('ar.authNone'))}</option>
                        <option value="bearer" ${selAuth('bearer')}>${e(t('ar.authBearer'))}</option>
                        <option value="header" ${selAuth('header')}>${e(t('ar.authHeader'))}</option>
                        <option value="basic" ${selAuth('basic')}>${e(t('ar.authBasic'))}</option>
                        <option value="oauth" ${selAuth('oauth')}>${e(t('ar.authOauth'))}</option>
                    </select>
                </div>
                ${this.renderAuthFields(m)}`;

            return `
            <details class="ms-fold" data-ms-fold="insp:identity" ${openId('insp:identity')}>
                <summary>${this.msUiIcon('server')}<span class="ms-sum"><strong>${e(t('ms.fold.identity'))}</strong><small>${e(m.model || m.endpoint || t('ar.notConfigured'))}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    <div class="ms-g2">
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fName'))}</label><input type="text" class="ms-input" value="${e(m.name)}" data-ms-m="${m.id}" data-ms-mf="name" placeholder="${e(t('ar.fNamePh'))}"></div>
                        <div class="ms-field" data-help-group="company"><span class="ms-field-label"><span>${e(t('ms.company'))}</span>${this.msTipBtn('company')}</span>
                            <input type="text" class="ms-input" list="warCompanyPresets" value="${e(m.company)}" data-ms-m="${m.id}" data-ms-mf="company" placeholder="${e(company)}"></div>
                    </div>
                    <div class="ms-g2">
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fProvider'))}</label><select class="ms-select" data-ms-m="${m.id}" data-ms-mf="provider">${this.providerOptionsHtml(m)}</select></div>
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fEndpoint'))}</label><input type="text" class="ms-input mono" value="${e(m.endpoint)}" data-ms-m="${m.id}" data-ms-mf="endpoint" placeholder="https://api.example.com/v1"></div>
                    </div>
                    ${cloud ? authHtml : ''}
                    <div class="ms-field">
                        <label class="ms-field-label">${e(t('ar.fModelSelect'))} ${modelNote}</label>
                        <div class="mdl-combo">
                            <input type="text" class="ms-input mono mdl-input" id="mdlIn-${m.id}" value="${e(m.model)}" placeholder="model-id" autocomplete="off" spellcheck="false" data-ms-mdl="${m.id}">
                            <button type="button" class="mdl-caret" tabindex="-1" data-ms-do="mdlToggle" data-ms-id="${m.id}">▾</button>
                            <div class="mdl-pop" id="mdlPop-${m.id}" hidden></div>
                        </div>
                    </div>
                    ${cloud ? '' : authHtml}
                    <div class="ms-g2" data-help-group="archival">
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fModelVersion'))}</span>${this.msTipBtn('archival')}</span><input type="text" class="ms-input" value="${e(m.modelVersion)}" data-ms-m="${m.id}" data-ms-mf="modelVersion" placeholder="${e(t('ar.fModelVersionPh'))}"></div>
                        <div class="ms-field"><label class="ms-field-label">${e(t('ar.fQuantization'))}</label><input type="text" class="ms-input" list="warQuantPresets" value="${e(m.quantization)}" data-ms-m="${m.id}" data-ms-mf="quantization" placeholder="${e(t('ar.fQuantizationPh'))}"></div>
                    </div>
                    ${this.msLogoField(m)}
                </div>
            </details>

            <details class="ms-fold" data-ms-fold="insp:memory" ${openId('insp:memory')}>
                <summary>${this.msUiIcon('brain')}<span class="ms-sum"><strong>${e(t('ms.fold.memory'))}</strong><small>${e(m.contextSize || '65536')} ctx · ${e(m.maxTokens || '8192')} out · ${e(m.reasoning || t('ar.reasoningOff'))}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    <div class="ms-g2">
                        <div class="ms-field" data-help-group="context">
                            <span class="ms-field-label"><span>${e(t('ar.fContextBudget'))}</span>${this.msTipBtn('context')}</span>
                            <div class="ms-row" style="gap:6px">
                                <input type="number" class="ms-input" min="512" step="512" value="${e(m.contextSize)}" data-ms-m="${m.id}" data-ms-mf="contextSize" placeholder="65536">
                                <button type="button" class="ms-btn small" data-ms-do="ctxMax" data-ms-id="${m.id}" title="${e(t('ar.ctxMaxTitle'))}">${e(t('ar.ctxMax'))}</button>
                            </div>
                        </div>
                        <div class="ms-field" data-help-group="reply">
                            <span class="ms-field-label"><span>${e(t('ar.fMaxTokens'))}</span>${this.msTipBtn('reply')}</span>
                            <input type="number" class="ms-input" min="64" step="64" value="${e(m.maxTokens)}" data-ms-m="${m.id}" data-ms-mf="maxTokens" placeholder="8192">
                        </div>
                    </div>
                    <div class="ms-g2">
                        <div class="ms-field" data-help-group="reason">
                            <span class="ms-field-label"><span>${e(t('ar.fReasoning'))}</span>${this.msTipBtn('reason')}${rejTag('omitReasoning')}</span>
                            ${reasoningControl}
                        </div>
                        <div class="ms-field" data-help-group="language">
                            <span class="ms-field-label"><span>${e(t('ar.fModelLang'))}</span>${this.msTipBtn('language')}</span>
                            <select class="ms-select" data-ms-m="${m.id}" data-ms-mf="language">${langOpts}</select>
                        </div>
                    </div>
                    ${warns.length ? `<div class="ms-notice err">${e(warns.join(' '))}</div>` : ''}
                    <div class="ms-row" data-help-group="history" style="gap:6px">
                        <label class="ms-check"><input type="checkbox" data-ms-m="${m.id}" data-ms-mb="minimizeTokens" ${m.minimizeTokens ? 'checked' : ''}><span>${e(t('ar.minimizeTokens'))}</span></label>
                        ${this.msTipBtn('history')}
                    </div>
                </div>
            </details>

            <details class="ms-fold" data-ms-fold="insp:sampling" ${openId('insp:sampling') || (rejKeys.length ? 'open' : '')}>
                <summary>${this.msUiIcon('tune')}<span class="ms-sum"><strong>${e(t('ms.fold.sampling'))}</strong><small>${sampleActive ? e(t('ms.nCustom', { n: sampleActive })) : e(t('ar.samplingDefault'))}${rejKeys.length ? ' · ' + rejKeys.length + ' ' + e(t('ar.paramRejected')) : ''}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    <div class="ms-g3" data-help-group="sampling">
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fTemperature'))}</span>${this.msTipBtn('sampling')}${rejTag('omitTemperature')}</span><input type="number" class="ms-input" min="0" max="2" step="0.05" value="${e(m.temperature)}" data-ms-m="${m.id}" data-ms-mf="temperature" placeholder="${e(defPh.temperature)}"></div>
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fTopP'))}</span>${rejTag('omitTopP')}</span><input type="number" class="ms-input" min="0" max="1" step="0.05" value="${e(m.topP)}" data-ms-m="${m.id}" data-ms-mf="topP" placeholder="${e(defPh.topP)}"></div>
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fTopK'))}</span>${rejTag('omitTopK')}</span><input type="number" class="ms-input" min="1" step="1" value="${e(m.topK)}" data-ms-m="${m.id}" data-ms-mf="topK" placeholder="${e(defPh.topK)}"></div>
                    </div>
                    <div class="ms-g3" data-help-group="samplingExt">
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fMinP'))}</span>${this.msTipBtn('samplingExt')}${rejTag('omitMinP')}</span><input type="number" class="ms-input" min="0" max="1" step="0.01" value="${e(m.minP)}" data-ms-m="${m.id}" data-ms-mf="minP" placeholder="${e(t('ar.samplingDefault'))}"></div>
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fPresencePenalty'))}</span>${rejTag('omitPresencePenalty')}</span><input type="number" class="ms-input" min="-2" max="2" step="0.1" value="${e(m.presencePenalty)}" data-ms-m="${m.id}" data-ms-mf="presencePenalty" placeholder="${e(t('ar.samplingDefault'))}"></div>
                        <div class="ms-field"><span class="ms-field-label"><span>${e(t('ar.fRepetitionPenalty'))}</span>${rejTag('omitRepetitionPenalty')}</span><input type="number" class="ms-input" min="0" max="2" step="0.05" value="${e(m.repetitionPenalty)}" data-ms-m="${m.id}" data-ms-mf="repetitionPenalty" placeholder="${e(t('ar.samplingDefault'))}"></div>
                    </div>
                    <div class="ms-row ms-wrap" style="gap:8px">
                        <button type="button" class="ms-btn small" data-ms-do="resetSampling" data-ms-id="${m.id}">${e(t('ms.resetSampling'))}</button>
                        ${rejKeys.length ? `<button type="button" class="ms-btn small" data-ms-do="clearRejected" data-ms-id="${m.id}">${e(t('ms.clearRefused'))}</button>` : ''}
                    </div>
                </div>
            </details>

            <details class="ms-fold" data-ms-fold="insp:exec" ${openId('insp:exec')}>
                <summary>${this.msUiIcon('bolt')}<span class="ms-sum"><strong>${e(t('ms.fold.exec'))}</strong><small>${m.toolFallback ? e(t('ar.toolFallback')) : e(t('ms.nativeTools'))} · ${this.laneCountOf(m)} lane(s)</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside">
                    <div class="ms-row" data-help-group="inlineJson" style="gap:6px">
                        <label class="ms-check"><input type="checkbox" data-ms-m="${m.id}" data-ms-mb="toolFallback" ${m.toolFallback ? 'checked' : ''}><span>${e(t('ar.toolFallback'))}</span></label>
                        ${this.msTipBtn('inlineJson')}
                    </div>
                    <div class="ms-field" data-help-group="lanes">
                        <span class="ms-field-label"><span>${e(t('ar.fLanes'))}</span><span class="ms-pill gold">${e(t('ar.experimental'))}</span>${this.msTipBtn('lanes')}</span>
                        <select class="ms-select" data-ms-m="${m.id}" data-ms-mf="lanes">
                            ${[1, 2, 3, 4].map(n => `<option value="${n}" ${this.laneCountOf(m) === n ? 'selected' : ''}>${e(n === 1 ? t('ar.lanesOff') : t('ar.lanesN').replace('{n}', n))}</option>`).join('')}
                        </select>
                    </div>
                    ${this.laneCountOf(m) > 1 ? `<div class="ms-notice">${e(t('ar.lanesWarn'))}</div>` : ''}
                    ${isOllama ? `<div class="ms-notice">${e(t('ar.ollamaHint'))}</div>` : ''}
                </div>
            </details>

            <details class="ms-fold" data-ms-fold="insp:extra" ${openId('insp:extra') || (extraBodyErr ? 'open' : '')}>
                <summary>${this.msUiIcon('code')}<span class="ms-sum"><strong>${e(t('ar.fExtraBody'))}</strong><small style="${extraBodyErr ? 'color:var(--ms-danger)' : ''}">${extraBodyErr ? e(extraBodyErr) : (m.extraBody && m.extraBody.trim() ? e(t('ms.jsonSet')) : e(t('ms.none')))}</small></span>${this.msUiIcon('down', 'ms-caret')}</summary>
                <div class="ms-inside" data-help-group="extraBody">
                    <div class="ms-spread ms-wrap" style="gap:8px">
                        <span class="ms-field-label"><span>${e(t('ar.fExtraBody'))}</span>${this.msTipBtn('extraBody')}</span>
                        <select class="ms-select fit" data-ms-m="${m.id}" data-ms-mf="extraPreset">
                            <option value="">${e(t('ar.extraBodyPresets'))}</option>
                            ${UIManager.EXTRA_BODY_PRESETS.map((p, idx) => `<option value="${idx}">${e(p)}</option>`).join('')}
                        </select>
                    </div>
                    <textarea class="ms-textarea mono${extraBodyErr ? ' is-bad' : ''}" rows="3" spellcheck="false" data-ms-m="${m.id}" data-ms-mf="extraBody" placeholder='{"chat_template_kwargs": {"enable_thinking": true}}'>${e(m.extraBody)}</textarea>
                    ${extraBodyErr ? `<div class="ms-notice err">${e(extraBodyErr)}</div>` : ''}
                </div>
            </details>`;
        },

        // ---- Add Model Preset Modal, Backup Modal, Assign-to-Seat Modal ----
        msOpenAddModal() {
            const e = s => this.escapeHtml(String(s || ''));
            const P = UIManager.MODEL_PRESETS;
            const grp = (title, items) => `<div class="ms-picker-grp">${e(title)}</div>
                <div class="ms-g2">${items.map(it => `<button type="button" class="ms-choice" data-ms-do="addPreset" data-ms-id="${e(it.key)}">
                    <span><strong>${e(it.name)}</strong><small class="ms-mono">${e(it.endpoint || it.sub || '')}</small></span>
                    ${this.msUiIcon('next')}
                </button>`).join('')}</div>`;
            const other = [
                { key: '',    name: t('ms.customEndpoint'), sub: t('ms.customEndpointSub') },
                { key: 'mcp', name: t('ar.provMcp'),        sub: 'http://127.0.0.1:8765/mcp' }
            ];
            this.msOpenDialog(t('ar.addModel'), grp(t('ar.presetLocal'), P.local) + grp(t('ar.presetCloud'), P.cloud) + grp(t('ms.presetOther'), other));
        },

        msOpenBackupModal() {
            const e = s => this.escapeHtml(String(s || ''));
            const body = `<p class="ms-sub" style="margin:0">${e(t('ms.backupDesc'))}</p>
                <button type="button" class="ms-choice" data-ms-do="doExportFull"><span><strong>${e(t('ms.exportFull'))}</strong><small>${e(t('ar.ioHint'))}</small></span>${this.msUiIcon('backup')}</button>
                <button type="button" class="ms-choice" data-ms-do="doExportRedacted"><span><strong>${e(t('ms.exportRedacted'))}</strong><small>${e(t('ms.exportRedactedSub'))}</small></span>${this.msUiIcon('copy')}</button>
                <button type="button" class="ms-choice" data-ms-do="doImport"><span><strong>${e(t('ar.import'))}</strong><small>${e(t('ms.importSub'))}</small></span>${this.msUiIcon('next')}</button>`;
            this.msOpenDialog(t('ms.backupBtn'), body);
        },

        msOpenAssignModal(modelId) {
            const m = this.getArenaModel(modelId);
            if (!m) return;
            const e = s => this.escapeHtml(String(s || ''));
            const civNames = this.civNames();
            if (!this._campaignConfig) this._campaignConfig = this.loadCampaignConfig();
            const mkList = (mode, slots, count, offset) => `<div class="ms-picker-grp">${e(t(mode === 'arena' ? 'ms.nav.arena' : 'mode.campaign'))}</div>
                <div class="ms-g2">${slots.slice(0, count).map((sl, i) => `<button type="button" class="ms-choice ${sl.control === m.id ? 'on' : ''}" data-ms-do="doAssign" data-ms-id="${mode}|${i}|${m.id}">
                    <span class="ms-row" style="gap:8px">${this.msSeatBadge(i + offset, true, false)}${this.msCivIcon(sl.civ)}<span><strong>${e(stripEmoji(civNames[sl.civ] || t('ar.civRandom')))}</strong><small>${e(sl.control === 'ki' ? t('ar.controlKi') : this.modelDisplayName(this.getArenaModel(sl.control) || m))}</small></span></span>
                </button>`).join('')}</div>`;
            const body = mkList('arena', this._arenaConfig.slots, this._arenaConfig.count || 4, 0)
                + mkList('campaign', this._campaignConfig.slots, this._campaignConfig.count || 3, 1);
            this.msOpenDialog(t('ms.assignSeat') + ' · ' + this.modelDisplayName(m), body);
        },

        async msTestVisibleModels() {
            const vis = this.msFilteredModelRows().map(r => r.m).filter(m => m.provider !== 'mcp' && (m.endpoint || '').trim());
            if (!vis.length) { this.showInfoMessage(t('ms.testVisibleNone')); return; }
            this.showInfoMessage(t('ms.testVisibleStart', { n: vis.length }));
            await Promise.all(vis.map(m => this.testArenaModel(m.id).catch(() => {})));
        },

        msOnLanguageChanged() {
            this.msCloseHelp();
            this.msSyncNav();
            const pop = document.getElementById('warPrefsPop');
            if (pop && !pop.hidden) this.msRenderPrefsPop();
        },

        // ---- Delegated Event Wiring (Zero Inline Handlers!) ----
        msWireEvents() {
            // 1. Floating Help dismissal rules (click another field, focus another field, Esc, scroll/resize)
            document.addEventListener('pointerdown', ev => {
                if (!this._msActiveHelp) return;
                if (ev.target.closest && ev.target.closest('#warFloatingHelp')) return;
                if (ev.target.closest && ev.target.closest('button[data-ms-do="help"]')) return;
                const grp = ev.target.closest && ev.target.closest('[data-help-group]');
                if (grp && grp.getAttribute('data-help-group') === this._msActiveHelp.id) return;
                this.msCloseHelp();
            }, true);

            document.addEventListener('focusin', ev => {
                if (!this._msActiveHelp) return;
                if (ev.target.closest && ev.target.closest('#warFloatingHelp')) return;
                if (ev.target.closest && ev.target.closest('button[data-ms-do="help"]')) return;
                const grp = ev.target.closest && ev.target.closest('[data-help-group]');
                if (grp && grp.getAttribute('data-help-group') === this._msActiveHelp.id) return;
                this.msCloseHelp();
            });

            document.addEventListener('keydown', ev => {
                if (ev.key === 'Escape') {
                    if (this._msActiveHelp) {
                        ev.preventDefault();
                        ev.stopPropagation();
                        this.msCloseHelp();
                        return;
                    }
                    if (this._msOpenDrop) {
                        const prev = this._msOpenDrop;
                        this._msOpenDrop = null;
                        this.msRefreshAfterDrop(prev);
                    }
                    const pop = document.getElementById('warPrefsPop');
                    if (pop && !pop.hidden) { pop.hidden = true; this.msSyncNav(); }
                }
            }, true);

            window.addEventListener('resize', () => { if (this._msActiveHelp) this.msPositionHelp(); });
            document.addEventListener('scroll', () => { if (this._msActiveHelp) this.msPositionHelp(); }, true);

            // Track open/close state of foldable <details class="ms-fold">
            document.addEventListener('toggle', ev => {
                const d = ev.target;
                if (d && d.matches && d.matches('details[data-ms-fold]')) {
                    const key = d.getAttribute('data-ms-fold');
                    if (d.open) this._msOpenFolds.add(key); else this._msOpenFolds.delete(key);
                }
            }, true);

            // Model ID combobox delegation (preserves mdlIn-ID / mdlPop-ID contract!)
            document.addEventListener('focusin', ev => {
                const inp = ev.target;
                if (inp && inp.dataset && inp.dataset.msMdl) this.mdlShow(Number(inp.dataset.msMdl));
            });
            document.addEventListener('keydown', ev => {
                const inp = ev.target;
                if (inp && inp.dataset && inp.dataset.msMdl) this.mdlKey(ev, Number(inp.dataset.msMdl));
            });

            // Click delegation
            document.addEventListener('click', ev => {
                // Dismiss Prefs popover on outside click
                const pop = document.getElementById('warPrefsPop');
                if (pop && !pop.hidden && !ev.target.closest('#warPrefsPop') && !ev.target.closest('#warPrefsBtn') && !ev.target.closest('[data-ms-do="togglePrefs"]')) {
                    pop.hidden = true;
                    this.msSyncNav();
                }
                // Dismiss open custom icon dropdown on outside click
                if (this._msOpenDrop && !ev.target.closest(`[data-ms-drop="${this._msOpenDrop}"]`)) {
                    const prev = this._msOpenDrop;
                    this._msOpenDrop = null;
                    this.msRefreshAfterDrop(prev);
                }
                // Matrix row click opens that profile in Cards inspector
                const tr = ev.target.closest && ev.target.closest('tr[data-ms-row-model]');
                if (tr && !ev.target.closest('button')) {
                    this._msSelectedModelId = Number(tr.dataset.msRowModel);
                    this._msLibView = 'cards';
                    this._msEditing = true;
                    this.renderArenaLibrary();
                    return;
                }

                const btn = ev.target.closest && ev.target.closest('button[data-ms-do]');
                if (!btn) return;
                const action = btn.dataset.msDo;
                const id = btn.dataset.msId || '';
                const n = Number(id);
                const parts = id.split('|');

                switch (action) {
                    case 'nav':
                        this.msCloseDialog();
                        if (id === 'home') this.game.showStartScreen();
                        else if (id === 'arena') { this.game.showArenaSetup(); document.querySelectorAll('#arenaSetupScreen .ms-roster, #arenaSetupScreen .ms-setup-rail').forEach(x => { x.scrollTop = 0; }); }
                        else if (id === 'campaign') { this.game.showCampaignSetup(); document.querySelectorAll('#arenaSetupScreen .ms-roster, #arenaSetupScreen .ms-setup-rail').forEach(x => { x.scrollTop = 0; }); }
                        else if (id === 'library') this.showModelLibrary();
                        else if (id === 'bench') this.benchPage().open();
                        else if (id === 'season') this.seasonPage().open();
                        break;
                    case 'togglePrefs': {
                        const p = document.getElementById('warPrefsPop');
                        if (!p) break;
                        const show = p.hidden;
                        p.hidden = !show;
                        if (show) this.msRenderPrefsPop();
                        this.msSyncNav();
                        break;
                    }
                    case 'closePrefs': {
                        const p = document.getElementById('warPrefsPop');
                        if (p) p.hidden = true;
                        this.msSyncNav();
                        break;
                    }
                    case 'toggleDrop': {
                        const prev = this._msOpenDrop;
                        this._msOpenDrop = (prev === id) ? null : id;
                        this.msRefreshAfterDrop(id);
                        if (prev && prev !== id) this.msRefreshAfterDrop(prev);
                        break;
                    }
                    case 'setTheme': this.msApplyTheme(id, true); break;
                    case 'help': {
                        const liveBtn = btn.isConnected ? btn : document.querySelector(`button[data-ms-do="help"][data-ms-id="${id}"]`);
                        this.msOpenHelp(id, liveBtn);
                        break;
                    }
                    case 'closeHelp': this.msCloseHelp(); break;
                    case 'closeDlg': this.msCloseDialog(); break;
                    case 'pickDiff':
                        if (typeof setDifficulty === 'function') setDifficulty(id);
                        this._msOpenDrop = null;
                        this.renderDifficultyTable();
                        this.renderSeriesPlan();
                        this.msSyncSetupOptions();
                        break;
                    case 'pickMapSize':
                        this.setSetupMapSize(id);
                        this._msOpenDrop = null;
                        this.msSyncSetupOptions();
                        break;
                    case 'pickCiv':
                        this._msOpenDrop = null;
                        if (parts[0] === 'you') { this.setCampaignPlayerCiv(parts[1]); this.msSyncSetupOptions(); }
                        else { this.setSlotCiv(Number(parts[1]), parts[2]); }
                        break;
                    case 'setSeries':
                        this.setSetupSeriesCount(id);
                        this.msSyncSetupOptions();
                        break;
                    case 'preset':
                        this.applyArenaPreset(id);
                        break;
                    case 'openSeatPicker':
                        this.msOpenSeatPicker(n);
                        break;
                    case 'pickSeatModel':
                        if (this._msTargetSeat >= 0) {
                            this.setSlotControl(this._msTargetSeat, id);
                            this._msTargetSeat = -1;
                        }
                        this.msCloseDialog();
                        break;
                    case 'openLibForSeat':
                        this.msCloseDialog();
                        this.showModelLibrary();
                        break;
                    case 'seatPrompt':
                        this.msOpenSeatPromptModal(n);
                        break;
                    case 'saveSeatPrompt': {
                        const ta = document.getElementById('msSeatPromptTa');
                        if (ta) this.setSlotPrompt(n, ta.value);
                        this.msCloseDialog();
                        this.renderArenaSlots();
                        break;
                    }
                    case 'resetSeatPromptModal':
                        this.resetSlotPrompt(n);
                        this.msCloseDialog();
                        break;
                    case 'openTmplDiff':
                        this.msOpenTemplateDiffModal();
                        break;
                    case 'compareArena': {
                        const seats = (this._arenaConfig ? this._arenaConfig.slots.slice(0, this._arenaConfig.count || 4) : [])
                            .map(sl => sl.control !== 'ki' ? this.getArenaModel(sl.control) : null)
                            .filter(x => x && x.provider !== 'mcp');
                        const uniq = [...new Map(seats.map(x => [x.id, x])).values()];
                        this.msOpenCompareModal(uniq[0] ? uniq[0].id : null, uniq[1] ? uniq[1].id : null);
                        break;
                    }
                    case 'compareFromModel':
                        this.msOpenCompareModal(n, null);
                        break;
                    case 'cmpSwap':
                        this.msOpenCompareModal(this._msCmpB, this._msCmpA, true);
                        break;
                    case 'cmpPair':
                        this.msOpenCompareModal(Number(parts[0]), Number(parts[1]), true);
                        break;
                    case 'cmpCopyField': {
                        const aM = this.getArenaModel(this._msCmpA), bM = this.getArenaModel(this._msCmpB);
                        if (!aM || !bM) break;
                        const src = parts[0] === 'a2b' ? aM : bM, dst = parts[0] === 'a2b' ? bM : aM;
                        dst[parts[1]] = src[parts[1]];
                        this.saveArenaConfig();
                        this.msOpenCompareModal(this._msCmpA, this._msCmpB, true);
                        if (this.msActiveScreenId() === 'modelLibraryScreen') this.msRenderArenaLibrary(true);
                        else if (this.msActiveScreenId() === 'arenaSetupScreen') this.renderArenaSlots();
                        break;
                    }
                    case 'cmpSyncAll': {
                        const aM = this.getArenaModel(this._msCmpA), bM = this.getArenaModel(this._msCmpB);
                        if (!aM || !bM) break;
                        const src = id === 'a2b' ? aM : bM, dst = id === 'a2b' ? bM : aM;
                        const provOf = m => typeof OpenAIAIManager !== 'undefined' ? OpenAIAIManager.resolveProvider(m) : (m.provider || 'openai');
                        let skippedReason = false;
                        ALL_PARITY.forEach(sp => {
                            if (sp.k === 'reasoning' && provOf(src) !== provOf(dst)) { skippedReason = true; return; }
                            dst[sp.k] = src[sp.k];
                        });
                        this.saveArenaConfig();
                        this.msOpenCompareModal(this._msCmpA, this._msCmpB, true);
                        if (this.msActiveScreenId() === 'modelLibraryScreen') this.msRenderArenaLibrary(true);
                        else if (this.msActiveScreenId() === 'arenaSetupScreen') this.renderArenaSlots();
                        this.showInfoMessage(t(skippedReason ? 'ms.cmp.syncedPartial' : 'ms.cmp.syncedAll', { name: this.modelDisplayName(dst) }));
                        break;
                    }
                    case 'openModelFromModal':
                        this.msCloseDialog();
                        this._msSelectedModelId = n;
                        this._msEditing = true;
                        this._msLibView = this._msLibView === 'matrix' ? 'cards' : this._msLibView;
                        if (this.msActiveScreenId() !== 'modelLibraryScreen') this.showModelLibrary();
                        else this.renderArenaLibrary();
                        break;
                    case 'libView':
                        this._msLibView = id;
                        this.msCloseHelp();
                        this.msRenderArenaLibrary(true);
                        break;
                    case 'libFilter':
                        this._msLibFilter = id;
                        this.msRenderArenaLibrary();
                        break;
                    case 'libClearFilter':
                        this._msLibFilter = 'all';
                        this._msLibQuery = '';
                        this.msRenderArenaLibrary();
                        break;
                    case 'toggleCompany':
                        if (this._msFoldedCompanies.has(id)) this._msFoldedCompanies.delete(id);
                        else this._msFoldedCompanies.add(id);
                        this.msRenderArenaLibrary(true);
                        break;
                    case 'togglePin': {
                        const m = this.getArenaModel(n);
                        if (m) { m.pinned = !m.pinned; this.saveArenaConfig(); this.msRenderArenaLibrary(true); }
                        break;
                    }
                    case 'selectModel':
                        this._msSelectedModelId = n;
                        this._msEditing = true;
                        this.msCloseHelp();
                        this.msRenderArenaLibrary(true);
                        break;
                    case 'backToCatalog':
                        this._msEditing = false;
                        this.msCloseHelp();
                        this.msRenderArenaLibrary(true);
                        break;
                    case 'openAddModal': this.msOpenAddModal(); break;
                    case 'addPreset':
                        this.msCloseDialog();
                        this._msLibFilter = 'all'; this._msLibQuery = '';
                        if (this._msLibView === 'matrix') this._msLibView = 'cards';
                        this.addArenaModel(id || undefined);
                        break;
                    case 'testVisible': this.msTestVisibleModels(); break;
                    case 'openBackupModal': this.msOpenBackupModal(); break;
                    case 'doExportFull': this.msCloseDialog(); this.exportModelCatalog(); break;
                    case 'doExportRedacted': this.msCloseDialog(); this.exportRedactedCatalog(); break;
                    case 'doImport': this.msCloseDialog(); this.importModelCatalog(); break;
                    case 'testModel': this.testArenaModel(n); break;
                    case 'checkModel': this.checkArenaModel(n); break;
                    case 'dupModel': this.duplicateArenaModel(n); break;
                    case 'assignModel': this.msOpenAssignModal(n); break;
                    case 'doAssign': {
                        const [mode, idxStr, midStr] = parts;
                        const targetSlots = mode === 'campaign' ? this._campaignConfig.slots : this._arenaConfig.slots;
                        const sl = targetSlots[Number(idxStr)];
                        if (sl) {
                            sl.control = Number(midStr);
                            this.saveSetup();
                            this.msCloseDialog();
                            this.msRenderArenaLibrary(true);
                            this.showInfoMessage(t('ms.assignedDone'));
                        }
                        break;
                    }
                    case 'removeModel': this.removeArenaModel(n); break;
                    case 'leaveLib': this.leaveModelLibrary(); break;
                    case 'logoPick': this.pickModelLogo(n); break;
                    case 'logoDrop': this.dropModelLogo(n); break;
                    case 'mdlToggle': this.mdlToggle(n); break;
                    case 'ctxMax': this.resetModelContextToMax(n); break;
                    case 'resetSampling': {
                        const m = this.getArenaModel(n);
                        if (m) {
                            ['temperature', 'topP', 'topK', 'minP', 'presencePenalty', 'repetitionPenalty'].forEach(k => { m[k] = ''; });
                            this.saveArenaConfig();
                            this.msRenderArenaLibrary(true);
                        }
                        break;
                    }
                    case 'clearRejected': {
                        const m = this.getArenaModel(n);
                        if (m) { m.rejectedParams = {}; this.saveArenaConfig(); this.msRenderArenaLibrary(true); }
                        break;
                    }
                    case 'openMcpAssist': this.openMcpAssistant(n); break;
                    case 'mcpRenew': this.mcpRenewToken(n); break;
                    case 'mcpShell': this.mcpSetShell(id); break;
                    case 'mcpCheckHub': this.mcpCheckHub(n); break;
                }
            });

            // Input delegation (live search, live prompt diff, non-destructive typing in Inspector)
            document.addEventListener('input', ev => {
                const el = ev.target;
                if (!el) return;
                if (el.id === 'msSeatQuery') { this.msRenderSeatMatches(el.value); return; }
                if (el.id === 'msLibSearch') {
                    this._msLibQuery = el.value;
                    const cat = document.getElementById('msLibCatalog');
                    if (cat) {
                        cat.innerHTML = this.msRenderLibraryDirectoryHtml(this.msFilteredModelRows(), (this._arenaConfig.models || []).length);
                    } else if (this._msLibView === 'matrix') {
                        const ws = document.getElementById('msLibWs');
                        if (ws) ws.innerHTML = this.msRenderLibraryMatrixHtml(this.msFilteredModelRows());
                    }
                    return;
                }
                if (el.id === 'msSeatPromptTa') {
                    const box = document.getElementById('msSeatDiffBox');
                    if (box) box.innerHTML = this.renderPromptDiffHtml(this._arenaConfig.prompt || '', el.value, 'ar.slotDiffEmpty');
                    return;
                }
                if (el.dataset && el.dataset.msMdl) {
                    this.mdlType(Number(el.dataset.msMdl), el.value);
                    return;
                }
                if (el.dataset && el.dataset.msK && el.dataset.msK.startsWith('prefAud_')) {
                    const key = el.dataset.msK.slice(8);
                    if (this.game && this.game.sound) this.game.sound.setLevel(key, Number(el.value) / 100);
                    return;
                }
                // Live typing inside Inspector text/number/textarea inputs (saves without tearing down focus!)
                if (el.dataset && el.dataset.msM && el.dataset.msMf) {
                    const mid = Number(el.dataset.msM), field = el.dataset.msMf;
                    if (el.tagName === 'SELECT') return; // handled in 'change'
                    if (field === 'mcpEndpoint') { this.mcpSetField(mid, 'endpoint', el.value); return; }
                    this.setModelField(mid, field, el.value);
                }
            });

            // Change delegation (selects, checkboxes, Compare A/B live parity edits, Prefs)
            document.addEventListener('change', ev => {
                const el = ev.target;
                if (!el || !el.dataset) return;
                const k = el.dataset.msK;
                if (k) {
                    const v = el.type === 'checkbox' ? el.checked : el.value;
                    if (k === 'uiLang') { if (typeof setUiLang === 'function') setUiLang(v); return; }
                    if (k === 'libSort') {
                        this.setLibSort(v);
                        if (this._msDlg && this._msDlg.open && document.getElementById('msSeatMatches')) {
                            this.msRenderSeatMatches((document.getElementById('msSeatQuery') || {}).value || '');
                        }
                        return;
                    }
                    if (k === 'setupCount') { this.setSetupCount(v); this.msSyncSetupOptions(); return; }
                    if (k.startsWith('slotStyle_')) { this.setSlotProfile(Number(k.slice(10)), v); return; }
                    if (k.startsWith('slotLevel_')) { this.setSlotLevel(Number(k.slice(10)), v); return; }
                    if (k === 'prefQuality') { this.setGraphicsQuality(v); return; }
                    if (k === 'prefLight') {
                        if (this.game && this.game.renderer) {
                            if (this.game.renderer.setVisualStyle) this.game.renderer.setVisualStyle(v);
                            else this.game.renderer.visualStyle = v;
                        }
                        return;
                    }
                    if (k === 'prefScale') { this.setUiScale(v); return; }
                    if (k === 'prefShadows') { if (this.game && this.game.renderer) this.game.renderer.cloudShadows = v; return; }
                    if (k === 'prefMotes') { if (this.game && this.game.renderer) this.game.renderer.weatherMotes = v; return; }
                    if (k === 'prefLogos') { this.setLogos(v); return; }
                    if (k === 'prefPulse') { if (this.game && this.game.renderer) this.game.renderer.tcThinkingPulse = v; return; }
                    if (k === 'prefMute') {
                        if (this.game && this.game.sound) {
                            this.game.sound.setEnabled(!v).finally(() => { this.refreshSoundIcon(); this.msRenderPrefsPop(); });
                        }
                        return;
                    }
                    if (k === 'cmpDiffOnly') { this._msCmpDiffOnly = v; this.msOpenCompareModal(this._msCmpA, this._msCmpB, true); return; }
                    if (k === 'cmpPick_a') { this.msOpenCompareModal(Number(v), this._msCmpB, true); return; }
                    if (k === 'cmpPick_b') { this.msOpenCompareModal(this._msCmpA, Number(v), true); return; }
                    if (k.startsWith('cmp_a_') || k.startsWith('cmp_b_')) {
                        const side = k.startsWith('cmp_a_') ? 'a' : 'b';
                        const fieldKey = k.slice(6);
                        const m = this.getArenaModel(side === 'a' ? this._msCmpA : this._msCmpB);
                        if (m) {
                            m[fieldKey] = fieldKey === 'lanes' ? this.laneCountOf({ lanes: v }) : v;
                            this.saveArenaConfig();
                            this.msOpenCompareModal(this._msCmpA, this._msCmpB, true);
                            if (this.msActiveScreenId() === 'modelLibraryScreen') this.msRenderArenaLibrary(true);
                            else if (this.msActiveScreenId() === 'arenaSetupScreen') this.renderArenaSlots();
                        }
                        return;
                    }
                }

                // Model Inspector select & checkbox changes
                if (el.dataset.msM) {
                    const mid = Number(el.dataset.msM);
                    if (el.dataset.msMb) {
                        this.setModelBool(mid, el.dataset.msMb, el.checked);
                        this.msRenderArenaLibrary(true);
                        return;
                    }
                    const f = el.dataset.msMf;
                    if (!f) return;
                    if (f === 'provider') { this.setModelProvider(mid, el.value); return; }
                    if (f === 'authType') { this.setAuthType(mid, el.value); return; }
                    if (f === 'harness') { this.mcpSetField(mid, 'harness', el.value); return; }
                    if (f === 'lanes') { this.setModelLanes(mid, el.value); return; }
                    if (f === 'extraPreset') { const val = el.value; el.value = ''; if (val !== '') this.pickExtraBodyPreset(mid, val); return; }
                    if (f === 'company' || f === 'name' || f === 'extraBody' || f === 'reasoning' || f === 'language' || f === 'contextSize' || f === 'maxTokens' || f === 'temperature' || f === 'topP' || f === 'topK') {
                        this.setModelField(mid, f, el.value);
                        this.msRenderArenaLibrary(true);
                    }
                }
            });
        },

        msRefreshAfterDrop(dropId) {
            if (dropId === 'theme-nav' || dropId === 'theme-home') this.msSyncNav();
            else if (dropId === 'theme-prefs') this.msRenderPrefsPop();
            else if (dropId === 'diff' || dropId === 'mapsize' || dropId === 'civ-you') this.msSyncSetupOptions();
            else if (String(dropId).startsWith('civ-')) this.renderArenaSlots();
        }
    });

    // Hook into DOMContentLoaded / load so Menu Studio initializes automatically with game.ui
    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('load', () => {
            setTimeout(() => {
                if (typeof game !== 'undefined' && game && game.ui && typeof game.ui.msInit === 'function') {
                    game.ui.msInit();
                }
            }, 0);
        });
    }
})();
