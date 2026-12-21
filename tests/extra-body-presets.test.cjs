// Extra request body presets (b1469, asp67): three bodies picked from a list. A blank
// field takes the preset; a filled one asks Replace / Add / Cancel, and Add merges.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');

function card(extraBody) {
    const scope = vm.createContext({ URL, URLSearchParams, console, t: k => k,
        document: { getElementById: () => null }, I18N: { en: {} } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/openai-ai.js'), 'utf8') + '\nthis.Manager=OpenAIAIManager;', scope);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8') + '\nthis.UI = UIManager;', scope);
    const u = Object.create(scope.UI.prototype), m = { id: 1, extraBody };
    const asked = [];
    u.getArenaModel = () => m;
    u.saveArenaConfig = () => {};
    u.renderArenaLibrary = () => {};
    u.showConfirm = (message, onConfirm, opts) => asked.push({ message, onConfirm, opts });
    return { u, m, asked, UI: scope.UI };
}

test('the three presets, each a valid extra body', () => {
    const { u, UI } = card('');
    assert.deepEqual([...UI.EXTRA_BODY_PRESETS], [
        '{"enable_thinking": true}',
        '{"reasoning_effort": "high"}',
        '{"chat_template_kwargs": {"enable_thinking": true, "reasoning_effort": "high"}}']);
    for (const p of UI.EXTRA_BODY_PRESETS) assert.equal(u.parseExtraBody(p).error, null, p);
});

test('a blank field takes the preset without asking', () => {
    const { u, m, asked } = card('  ');
    u.pickExtraBodyPreset(1, '2');
    assert.equal(asked.length, 0);
    assert.equal(m.extraBody, '{"chat_template_kwargs": {"enable_thinking": true, "reasoning_effort": "high"}}');
});

test('a filled field asks: Replace puts the preset in, Add merges one level deep with the preset winning, Cancel leaves it', () => {
    const mine = '{"provider": {"ignore": ["X"]}, "chat_template_kwargs": {"enable_thinking": false, "foo": 1}}';
    const r = card(mine);
    r.u.pickExtraBodyPreset(1, '2');
    assert.equal(r.asked.length, 1);
    assert.equal(r.asked[0].opts.confirmLabel, 'ar.extraBodyReplace');
    assert.equal(r.asked[0].opts.altLabel, 'ar.extraBodyAdd');
    assert.equal(r.asked[0].opts.cancelLabel, 'dlg.cancel');
    assert.equal(r.m.extraBody, mine, 'nothing changes until a choice is made (Cancel)');
    r.asked[0].onConfirm();
    assert.equal(r.m.extraBody, '{"chat_template_kwargs": {"enable_thinking": true, "reasoning_effort": "high"}}');

    const a = card(mine);
    a.u.pickExtraBodyPreset(1, '2');
    a.asked[0].opts.onAlt();
    assert.deepEqual(JSON.parse(a.m.extraBody), { provider: { ignore: ['X'] },
        chat_template_kwargs: { enable_thinking: true, foo: 1, reasoning_effort: 'high' } });
    assert.equal(a.u.parseExtraBody(a.m.extraBody).error, null);
});

test('a field that is not a JSON object offers Replace and Cancel only', () => {
    const { u, m, asked } = card('{oops');
    u.pickExtraBodyPreset(1, '0');
    assert.equal(asked.length, 1);
    assert.equal(asked[0].opts.altLabel, undefined);
    assert.equal(asked[0].message, 'ar.extraBodyPresetAskBad');
    asked[0].onConfirm();
    assert.equal(m.extraBody, '{"enable_thinking": true}');
});
