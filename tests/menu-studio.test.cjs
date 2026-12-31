'use strict';
// Verification suite for Build 1471 Unified Menu Studio:
// 4 themes, Base Model Company grouping, synced sorting, Arena defaults (Single match,
// Turn-based 120s, Lockstep off), bespoke SVG icons, floating (?) help docs in 4 languages,
// Duplicate / Redacted export, Compare A/B 4-column parity editor, and XSS safety.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tags, runHandlers } = require('./lib/html-handlers.cjs');

const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function studioHarness(storeSeed = {}) {
    const store = Object.assign({}, storeSeed);
    const els = {};
    const docAttrs = {};
    const bodyClasses = new Set();
    const listeners = {};
    const mkEl = id => ({
        id,
        hidden: false,
        open: false,
        innerHTML: '',
        textContent: '',
        value: '',
        className: '',
        style: {},
        dataset: {},
        scrollTop: 0,
        isConnected: true,
        attributes: {},
        classList: {
            add(...cs) { cs.forEach(c => { this._s.add(c); }); },
            remove(...cs) { cs.forEach(c => { this._s.delete(c); }); },
            toggle(c, on) { if (on === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (on) this._s.add(c); else this._s.delete(c); },
            contains(c) { return this._s.has(c); },
            _s: new Set()
        },
        setAttribute(k, v) { this.attributes[k] = String(v); },
        getAttribute(k) { return this.attributes[k] || null; },
        removeAttribute(k) { delete this.attributes[k]; },
        querySelector(sel) {
            if (sel === '.ms-dbody') return this._dbody || (this._dbody = mkEl('dbody'));
            return null;
        },
        querySelectorAll() { return []; },
        closest() { return null; },
        addEventListener() {},
        insertAdjacentElement() {},
        appendChild() {},
        remove() { delete els[id]; },
        focus() {},
        showModal() { this.open = true; },
        close() { this.open = false; }
    });
    const document = {
        readyState: 'complete',
        documentElement: {
            lang: 'en',
            style: { setProperty() {} },
            setAttribute(k, v) { docAttrs[k] = String(v); },
            getAttribute(k) { return docAttrs[k] || null; }
        },
        body: {
            dataset: {},
            classList: {
                add: c => bodyClasses.add(c),
                remove: c => bodyClasses.delete(c),
                toggle: (c, on) => (on ? bodyClasses.add(c) : bodyClasses.delete(c)),
                contains: c => bodyClasses.has(c)
            },
            appendChild(el) { if (el && el.id) els[el.id] = el; }
        },
        getElementById: id => (els[id] = els[id] || mkEl(id)),
        querySelector: sel => (sel === '.screen.active' ? { id: 'arenaSetupScreen' } : null),
        querySelectorAll: () => [],
        createElement: tag => Object.assign(mkEl('el_' + tag + '_' + Math.random().toString(36).slice(2, 6)), { tagName: tag.toUpperCase() }),
        addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); }
    };
    const windowObj = {
        addEventListener: () => {},
        innerWidth: 1440,
        innerHeight: 900,
        crypto: globalThis.crypto
    };
    const scope = vm.createContext({
        console, Date, Math, Map, Set, JSON, URL, URLSearchParams, Blob,
        Game: { DEFAULT_MAP_SIZE: 1200, mapSizeOf: v => Number(v) === 800 ? 800 : 1200 },
        document, window: windowObj, navigator: { language: 'en', platform: 'Win32' },
        location: { origin: 'http://localhost:8099', href: 'http://localhost:8099/index.html', search: '' },
        localStorage: {
            getItem: k => (k in store ? store[k] : null),
            setItem: (k, v) => { store[k] = String(v); },
            removeItem: k => { delete store[k]; }
        },
        setTimeout: fn => { return 1; },
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {}
    });
    scope.globalThis = scope;
    vm.runInContext(require('./lib/icons.cjs'), scope);
    for (const f of ['js/i18n.js', 'js/civilizations.js', 'js/openai-ai.js', 'js/model-logos.js', 'js/ui.js', 'js/mcp-ui.js', 'js/menu-studio.js']) {
        vm.runInContext(read(f), scope, { filename: f });
    }
    const UI = vm.runInContext('UIManager', scope);
    const ui = new UI({ renderer: {}, sound: null, showStartScreen() {}, showArenaSetup() {}, showCampaignSetup() {} });
    ui.msInit();
    return { ui, UI, scope, store, els, docAttrs, bodyClasses };
}

test('inferModelCompany groups profiles accurately by base model maker with user override', () => {
    const { UI } = studioHarness();
    assert.equal(UI.inferModelCompany({ model: 'claude-sonnet-4.5', provider: 'anthropic' }), 'Anthropic');
    assert.equal(UI.inferModelCompany({ model: 'deepseek-r1-0528', provider: 'openai' }), 'DeepSeek');
    assert.equal(UI.inferModelCompany({ model: 'qwen/qwen3.5-27b', provider: 'openai' }), 'Qwen');
    assert.equal(UI.inferModelCompany({ model: 'meta-llama/llama-3.3-70b', provider: 'openai' }), 'Meta');
    assert.equal(UI.inferModelCompany({ name: 'Ollama', provider: 'ollama' }), 'Independent (Derivative)');
    assert.equal(UI.inferModelCompany({ name: 'llama.cpp', model: 'qwen4-9b' }), 'Qwen');
    assert.equal(UI.inferModelCompany({ name: 'Ollama', model: 'llama3.3:8b' }), 'Meta');
    assert.equal(UI.inferModelCompany({ model: 'gemini-2.5-pro', provider: 'google' }), 'Google');
    assert.equal(UI.inferModelCompany({ model: 'gpt-5-mini', provider: 'openai' }), 'OpenAI');
    assert.equal(UI.inferModelCompany({ model: 'mistral-large', provider: 'openai' }), 'Mistral');
    assert.equal(UI.inferModelCompany({ model: 'glm-5.3', provider: 'openai' }), 'Zhipu / GLM');
    assert.equal(UI.inferModelCompany({ model: 'grok-3', provider: 'openai' }), 'xAI');
    assert.equal(UI.inferModelCompany({ provider: 'mcp', harness: 'claude-code' }), 'Agent Harnesses');
    assert.equal(UI.inferModelCompany({ model: 'my-finetune-7b', provider: 'openai' }), 'Independent (Derivative)');
    // A bare version is no family: this was filed under DeepSeek before b1472.
    assert.equal(UI.inferModelCompany({ model: 'qwen4-35b-a3b', name: 'Flash v4', provider: 'openai' }), 'Qwen');
    assert.equal(UI.inferModelCompany({ model: 'nemotron-v4-r1', provider: 'openai' }), 'Independent (Derivative)');
    assert.equal(UI.inferModelCompany({ company: 'Custom Lab', model: 'gpt-5', provider: 'openai' }), 'Custom Lab');
});

test('first-run Arena config defaults to Single match, Turn-based ON, 120 s answer time, Lockstep OFF and persists edits', async () => {
    const h = studioHarness();
    const cfg = await h.ui.loadArenaConfig();
    assert.equal(cfg.turnBased, true);
    assert.equal(cfg.roundTimeoutSec, 120);
    assert.equal(cfg.lockstepSliceMs, null);
    assert.equal(cfg.seriesMode, '1');
    assert.equal(cfg.seriesCount, 1);

    h.ui._arenaConfig = cfg;
    assert.equal(h.ui.roundTimeoutSeconds(), 120);
    h.ui.setTurnBased(false);
    h.ui.setRoundTimeout(180);
    h.ui.setLockstep('5000');
    h.ui.setSetupSeriesCount('swap');

    // Reload from persisted storage -> user overrides stand
    const h2 = studioHarness(h.store);
    const reloaded = await h2.ui.loadArenaConfig();
    assert.equal(reloaded.turnBased, false);
    assert.equal(reloaded.roundTimeoutSec, 180);
    assert.equal(reloaded.lockstepSliceMs, 5000);
    assert.equal(reloaded.seriesMode, 'swap');
});

// Build 1526: a seed kept with the setup decided the map of 156 matches unnoticed.
test('a map seed lasts until the page is loaded again, and a preset of an older build leaves no lockstep behind', async () => {
    const saved = async arena => {
        const first = studioHarness();
        const cfg = Object.assign(JSON.parse(JSON.stringify(await first.ui.loadArenaConfig())), arena);
        const h = studioHarness({ arenaConfigV2: JSON.stringify(cfg) });
        h.ui._arenaConfig = await h.ui.loadArenaConfig();
        return h;
    };
    let h = await saved({ seed: 'war-01', lockstepSliceMs: 5000 });
    assert.equal(h.ui.setupSeed(), null, 'a saved seed does not come back');
    assert.equal(h.ui.lockstepSliceMs(), 5000, 'lockstep set by hand does');
    h.ui.setSetupSeed(' garden ');
    assert.equal(h.ui.setupSeed(), 'garden', 'a seed typed in now applies');
    const again = studioHarness(h.store);
    again.ui._arenaConfig = await again.ui.loadArenaConfig();
    assert.equal(again.ui.setupSeed(), null, '...until the next load');

    h = await saved({ seed: 'war-01', lockstepSliceMs: 5000, seriesMode: '2x2', turnBased: true, roundTimeoutSec: 180,
        beforePreset: { seriesMode: '1', turnBased: false, roundTimeoutSec: 120, lockstepSliceMs: null, seed: 'old' } });
    assert.equal(h.ui.lockstepSliceMs(), null, 'the preset of an older build had switched it on');
    assert.equal(h.ui.setupSeed(), null);
    h.ui.applyArenaPreset('undo');
    assert.equal(h.ui.setupSeed(), null, 'undo brings no old seed back');
    assert.equal(h.ui.roundTimeoutSeconds(), 120);
    assert.equal(h.ui.turnBasedEnabled(), false);

    // The campaign keeps its own seed, and lets go of it in the same way.
    const campaign = h.ui.loadCampaignConfig();
    campaign.seed = 'oak';
    h = studioHarness({ campaignConfigV1: JSON.stringify(campaign) });
    h.ui._arenaConfig = await h.ui.loadArenaConfig();
    assert.equal(h.ui.loadCampaignConfig().seed, '');
});

test('orderedModels syncs company, name, added, and ready sort modes identically', async () => {
    const h = studioHarness();
    h.ui._arenaConfig = await h.ui.loadArenaConfig();
    h.ui._arenaConfig.models = [
        h.ui.makeArenaModel({ name: 'Qwen Local', model: 'qwen3-32b', endpoint: 'http://localhost:8000/v1', provider: 'openai' }),
        h.ui.makeArenaModel({ name: 'Claude Sonnet', model: 'claude-sonnet-4', endpoint: 'https://api.anthropic.com/v1', provider: 'anthropic' }),
        h.ui.makeArenaModel({ name: 'DeepSeek R1', model: 'deepseek-r1', endpoint: 'http://localhost:8080/v1', provider: 'openai' })
    ];
    h.ui._arenaConfig.models[2]._check = { ok: true };

    h.ui.setLibSort('company');
    assert.deepEqual(h.ui.orderedModels().map(r => r.m.name), ['Claude Sonnet', 'DeepSeek R1', 'Qwen Local']);
    h.ui.setLibSort('name');
    assert.deepEqual(h.ui.orderedModels().map(r => r.m.name), ['Claude Sonnet', 'DeepSeek R1', 'Qwen Local']);
    h.ui.setLibSort('added');
    assert.deepEqual(h.ui.orderedModels().map(r => r.m.name), ['Qwen Local', 'Claude Sonnet', 'DeepSeek R1']);
    h.ui.setLibSort('ready');
    assert.equal(h.ui.orderedModels()[0].m.name, 'DeepSeek R1');
});

test('duplicateArenaModel creates distinct id, uid, and fresh MCP seat code; exportRedactedCatalog strips secrets', async () => {
    const h = studioHarness();
    h.ui._arenaConfig = await h.ui.loadArenaConfig();
    h.ui.showInfoMessage = () => {};
    const m = h.ui.makeArenaModel({ name: 'Claude MCP', provider: 'mcp', endpoint: 'http://127.0.0.1:8765' });
    m.mcpToken = 'seat-original123';
    m.harness = 'claude-code';
    const api = h.ui.makeArenaModel({ name: 'Secret API', provider: 'openai', endpoint: 'https://api.openai.com/v1', model: 'gpt-5' });
    api.auth = { type: 'bearer', key: 'sk-super-secret', password: 'pw', accessToken: 'tok', refreshToken: 'ref', headers: [{ name: 'X-Key', value: 'hdr-secret' }] };
    h.ui._arenaConfig.models = [m, api];

    const copy = h.ui.duplicateArenaModel(m.id);
    assert.ok(copy);
    assert.notEqual(copy.id, m.id);
    assert.notEqual(copy.uid, m.uid);
    assert.notEqual(copy.mcpToken, m.mcpToken);
    assert.match(copy.mcpToken, /^seat-/);
    assert.equal(copy.name, 'Claude MCP (Copy)');

    // Capture redacted export payload via Blob
    let exportedText = '';
    h.scope.Blob = function (parts) { exportedText = parts.join(''); };
    h.scope.URL.createObjectURL = () => 'blob:test';
    h.scope.URL.revokeObjectURL = () => {};
    h.ui.exportRedactedCatalog();
    const parsed = JSON.parse(exportedText);
    assert.equal(parsed.redacted, true);
    assert.equal(parsed.models[0].mcpToken, 'seat-redacted');
    assert.equal(parsed.models[1].auth.key, '');
    assert.equal(parsed.models[1].auth.password, '');
    assert.equal(parsed.models[1].auth.accessToken, '');
    assert.equal(parsed.models[1].auth.refreshToken, '');
    assert.equal(parsed.models[1].auth.headers[0].value, '');
    // Live in-memory secret must remain untouched!
    assert.equal(api.auth.key, 'sk-super-secret');
});

test('4 themes persist and apply data-war-theme attribute', () => {
    const h = studioHarness();
    for (const id of ['antiquity', 'verdant', 'purple', 'host']) {
        h.ui.msApplyTheme(id, false);
        assert.equal(h.docAttrs['data-war-theme'], id);
        assert.equal(h.store.warMenuThemeV1, id);
    }
    h.ui.msApplyTheme('unknown-theme', false);
    assert.equal(h.docAttrs['data-war-theme'], 'antiquity');
});

test('bespoke SVG icons render for all civs, difficulties, map sizes (4x4 & 2x2), and authentic seat badges without emojis', () => {
    const h = studioHarness();
    for (const c of ['random', 'egyptian', 'greek', 'persian', 'yamato', 'roman', 'viking', 'maya']) {
        const svg = h.ui.msCivIcon(c);
        assert.match(svg, /<svg viewBox="0 0 24 24">/);
        assert.doesNotMatch(svg, /[\u{1F300}-\u{1FAFF}]/u);
    }
    for (const d of ['easy', 'medium', 'hard']) assert.match(h.ui.msDiffIcon(d), /<svg viewBox="0 0 24 24">/);
    assert.match(h.ui.msMapSizeIcon('1200'), /M7\.5 3v18M12 3v18M16\.5 3v18/); // 4x4 grid
    assert.match(h.ui.msMapSizeIcon('800'), /M12 4v16M4 12h16/); // 2x2 grid
    for (let i = 0; i < 6; i++) {
        const badge = h.ui.msSeatBadge(i, true);
        assert.match(badge, /<svg viewBox="0 0 24 24"/);
        assert.ok(badge.includes(`>${i + 1}<`));
    }
});

test('all 21 floating (?) help docs exist and are non-empty in all 4 languages', () => {
    const h = studioHarness();
    const ids = [
        'company', 'archival', 'context', 'reply', 'reason', 'language', 'history',
        'sampling', 'samplingExt', 'inlineJson', 'lanes', 'extraBody', 'mcpHub',
        'difficulty', 'mapSize', 'seed', 'turnBased', 'timeout', 'lockstep', 'autosave', 'survey'
    ];
    for (const lang of ['en', 'de', 'es', 'zh']) {
        h.scope.setUiLang(lang);
        for (const id of ids) {
            const doc = h.ui.msHelpDoc(id);
            assert.ok(doc.title.length > 3 && doc.title !== id, `${lang}.${id}.t`);
            assert.ok(doc.body.length > 25, `${lang}.${id}.b`);
        }
    }
});

test('Compare A/B renders 4-column card layout with ? help buttons on every setting and handles hostile model data safely', async () => {
    const h = studioHarness();
    h.ui._arenaConfig = await h.ui.loadArenaConfig();
    const payload = `"><zzqtag onerror="xssFired(1)">'`;
    const m1 = h.ui.makeArenaModel({ name: 'Model A ' + payload, provider: 'openai', endpoint: 'http://localhost:8000/v1', model: 'qwen/' + payload, contextSize: '32768', maxTokens: '4096' });
    const m2 = h.ui.makeArenaModel({ name: 'Model B', provider: 'anthropic', endpoint: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4', contextSize: '65536', maxTokens: '8192', reasoning: '2048' });
    h.ui._arenaConfig.models = [m1, m2];
    h.ui._arenaConfig.slots = [
        { civ: 'greek', control: m1.id, prompt: 'Custom override ' + payload },
        { civ: 'roman', control: m2.id, prompt: null },
        { civ: 'persian', control: 'ki', prompt: null },
        { civ: 'egyptian', control: 'ki', prompt: null }
    ];

    // Render Setup, Library, and Compare A/B
    h.ui.msRenderArenaSlots();
    h.ui.msRenderArenaLibrary();
    h.ui.msOpenCompareModal(m1.id, m2.id);

    const cmpHtml = h.ui._msDlg.innerHTML;
    assert.match(cmpHtml, /class="ms-cmp-head"/);
    assert.equal((cmpHtml.match(/class="ms-cmp-row\b/g) || []).length, 14, '5 core + 9 advanced parity rows');
    assert.equal((cmpHtml.match(/data-ms-do="help"/g) || []).length, 14, 'every setting row has a ? help button');
    assert.match(cmpHtml, /class="ms-cmp-cell"/);

    // Check XSS inertness across all rendered Menu Studio HTML surfaces
    for (const [label, html] of [
        ['slots', h.els.arenaSlotsList.innerHTML],
        ['library', h.els.modelLibraryList.innerHTML],
        ['compare', cmpHtml]
    ]) {
        assert.ok(html.includes('zzqtag'), label + ' contains escaped hostile text');
        const foreign = tags(html).filter(el => el.tag.startsWith('zzq') || el.attrs.some(a => a.name.startsWith('zzq')));
        assert.deepEqual(foreign, [], label + ': hostile text became markup');
        const { fired, broken } = runHandlers(html);
        assert.deepEqual(fired, [], label + ': hostile handler ran');
        assert.deepEqual(broken, [], label + ': hostile handler broke');
    }

    // Check prompt comparability alert + red/green unified diff
    const comp = h.ui.msPromptComparability();
    assert.deepEqual(Array.from(comp.customSeats), [1]);
    assert.equal(comp.nonStandard, true);
    const diff = h.ui.renderPromptDiffHtml('line1\nline2', 'line1\nline2-edited', 'ar.slotDiffEmpty');
    assert.match(diff, /class="diff-add"/);
    assert.match(diff, /class="diff-del"/);
    assert.match(diff, /\+1.*−1/);
});
