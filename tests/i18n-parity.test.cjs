// Every UI string exists in all five languages. Spanish had silently lost the
// eight model-catalogue import/export strings, so those buttons fell back to a
// key or another language. The outcome tables (I18N_OUTCOMES, I18N_OUTCOMES_2)
// are the one deliberate exception: English shows the harness's own text
// verbatim, so only de/es/zh carry their keys (see the comment above them).
const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');

test('UI keys are present in every language', () => {
    const context = vm.createContext({ window: {}, navigator: { language: 'en' },
        localStorage: { getItem() { return null; }, setItem() {} },
        document: { documentElement: {}, querySelectorAll() { return []; }, addEventListener() {} } });
    const src = ['js/i18n.js', 'js/i18n-pt.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
    vm.runInContext(src + ';this.I = I18N; this.O = [I18N_OUTCOMES, I18N_OUTCOMES_2];', context);
    const I = context.I;
    const outcomeKeys = new Set();
    context.O.forEach(table => Object.values(table).forEach(d => Object.keys(d).forEach(k => outcomeKeys.add(k))));
    const langs = Object.keys(I);
    assert.deepEqual([...langs].sort(), ['de', 'en', 'es', 'pt-BR', 'zh']);
    const all = new Set();
    langs.forEach(l => Object.keys(I[l]).forEach(k => all.add(k)));
    const missing = [];
    for (const l of langs) {
        for (const k of all) {
            // No model answers in Portuguese, so it needs no outcome texts either.
            if ((l === 'en' || l === 'pt-BR') && outcomeKeys.has(k)) continue;
            if (!(k in I[l])) missing.push(l + ': ' + k);
        }
    }
    assert.deepEqual(missing, []);
});

const load = saved => {
    const context = vm.createContext({ window: {}, navigator: { language: 'en' },
        localStorage: { getItem: k => k === 'uiLang' ? saved : null, setItem() {} },
        document: { documentElement: {}, querySelectorAll() { return []; }, addEventListener() {} } });
    const src = ['js/i18n.js', 'js/i18n-pt.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
    vm.runInContext(src + ';this.I = I18N; this.G = I18N_GAME; this.L = I18N_LANGS; this.M = I18N_MODEL_LANG_NAME;', context);
    return context;
};

test('Brazilian Portuguese keeps placeholders, tags and game terms, and is remembered', () => {
    const c = load('pt-BR'), pt = c.I['pt-BR'];
    const marks = s => (s.match(/\{[^}]*\}|<[^>]*>|&\w+;/g) || []).sort().join(' ');
    for (const k of Object.keys(c.I.en)) assert.equal(marks(pt[k]), marks(c.I.en[k]), k);
    assert.deepEqual(Object.keys(c.G['pt-BR']).sort(), Object.keys(c.G.en).sort());
    assert.equal(c.getUiLang(), 'pt-BR');
    assert.equal(c.t('ms.nav.home'), 'Início');
    assert.equal(load('de').getUiLang(), 'de');
    // An interface language only: the prompt of a model does not know it.
    assert.deepEqual([...c.L].map(l => l.code).filter(l => !c.M[l]), ['pt-BR']);
});

test('no text shown on two pages shares one key', () => {
    // bench.waiting and bench.open were defined twice: the later text won and the benchmark
    // page showed "decision {k} of {n}" with the braces unfilled.
    const { I } = load(null);
    for (const l of Object.keys(I)) {
        assert.match(I[l]['bench.asking'], /\{s\}/, l);
        assert.match(I[l]['bench.waiting'], /\{k\}.*\{n\}|\{n\}.*\{k\}/, l);
        assert.notEqual(I[l]['bench.openRun'], I[l]['bench.open'], l);
    }
});
