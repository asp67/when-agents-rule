'use strict';
// The rule-based seats' levels around the brain: the arena's setup, the names on screen,
// the record and its replay. What the levels DO is tests/sim/levels.test.cjs.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createMatch } = require('../tools/bench/realm.cjs');
const { replayTranscript } = require('../tools/bench/transcript-replay.cjs');
const root = path.resolve(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const plain = v => JSON.parse(JSON.stringify(v));

const scope = vm.createContext({ console, t: k => k, document: { getElementById: () => null }, window: {} });
vm.runInContext(['js/simulation/math.js', 'js/ai.js', 'js/ai-hard.js', 'js/analyzer.js'].map(read).join('\n') + require('./lib/icons.cjs') + read('js/ui.js')
    + '\nthis.UI = UIManager; this.TA = TranscriptAnalyzer;', scope);
const ui = () => Object.assign(Object.create(scope.UI.prototype), { _arenaConfig: { models: [], slots: [], prompt: '' } });

test('a slot carries its level into the match; a classic one stays the entry it always was, and an unchosen one is normal', () => {
    const u = ui(), slot = o => plain(u.slotToSetupEntry({ civ: 'greek', control: 'ki', ...o }));
    assert.deepEqual(slot({}), { civ: 'greek', type: 'ki', level: 'normal' });
    assert.deepEqual(slot({ level: 'normal' }), { civ: 'greek', type: 'ki', level: 'normal' });
    assert.deepEqual(slot({ level: 'classic' }), { civ: 'greek', type: 'ki' });
    assert.deepEqual(slot({ level: 'nonsense' }), { civ: 'greek', type: 'ki' });
    assert.deepEqual(slot({ level: 'hard' }), { civ: 'greek', type: 'ki', level: 'hard' });
    assert.deepEqual(slot({ level: 'easy', profile: 'turtle' }), { civ: 'greek', type: 'ki', profile: 'turtle', level: 'easy' });
    // The choice is kept with the slot.
    const s = { civ: 'greek', control: 'ki' };
    Object.assign(u, { setupSlots: () => [s], saveSetup() {}, renderArenaSlots() {} });
    u.setSlotLevel(0, 'hard'); assert.equal(s.level, 'hard');
    u.setSlotLevel(0, 'x'); assert.equal(s.level, 'classic');
});

test('names say the level they are given; series keys only one that is not classic', () => {
    const u = ui();
    assert.equal(u.ruleBasedName('standard', 'AI'), 'AI');
    assert.equal(u.ruleBasedName('standard', 'AI', 'classic'), 'AI · ar.level.classic');
    assert.equal(u.ruleBasedName('standard', 'AI', 'normal'), 'AI · ar.level.normal');
    assert.equal(u.ruleBasedName('turtle', 'AI', undefined), 'AI · ar.style.turtle');
    assert.equal(u.ruleBasedName('turtle', 'AI', 'hard'), 'AI · ar.style.turtle · ar.level.hard');
    assert.equal(u.lineupRows([{ civ: 'greek', type: 'ki', level: 'easy' }], null)[0].level, 'easy');
    assert.equal(u.lineupRows([{ civ: 'greek', type: 'ki' }], null)[0].level, 'classic');
    const key = e => scope.UI.seriesKeyOf(e, 1);
    assert.deepEqual([key({ type: 'ki' }), key({ type: 'ki', level: 'classic' }), key({ type: 'ki', level: 'hard' })], ['ki:standard:1', 'ki:standard:1', 'ki:standard/hard:1']);
});

test('the setup offers every level beside the style, in every language', () => {
    assert.match(read('js/menu-studio.js'), /\$\{stylePicker\}\s*\$\{levelPicker\}/);
    const c = vm.createContext({ console, document: { documentElement: {} }, localStorage: { getItem: () => null }, navigator: { language: 'en' } });
    vm.runInContext(read('js/i18n.js') + '\n' + read('js/i18n-pt.js') + '\nthis.I = I18N;', c);
    const langs = Object.keys(c.I);
    assert.ok(langs.length >= 5, langs.join());
    for (const l of langs) {
        const names = ['easy', 'normal', 'hard', 'classic'].map(k => c.I[l]['ar.level.' + k]);
        assert.ok(names.every(Boolean) && new Set(names).size === 4 && c.I[l]['ar.level'] && c.I[l]['ar.levelNote'], l);
    }
});

test('the analyzer reads the level, and a file from before levels as classic', () => {
    const seats = [{ id: 'a', seat: 0, civ: 'greek', model: 'ki', profile: 'turtle', level: 'hard' }, { id: 'b', seat: 1, civ: 'maya', model: 'ki', profile: 'standard' }, { id: 'c', seat: 2, civ: 'roman', model: 'm' }];
    const a = new scope.TA(ui());
    a.load(JSON.stringify({ type: 'match', players: seats }), 'x.jsonl');
    assert.deepEqual(plain(a.taleOfTheTape().map(r => r.level)), ['hard', 'classic', null]);
});

test('the results name a rule-based seat by its style and level, and an old file\'s by what it says', () => {
    const c = vm.createContext({ console, document: { documentElement: {} }, localStorage: { getItem: () => null }, navigator: { language: 'en' } });
    vm.runInContext(['js/i18n.js', 'js/simulation/math.js', 'js/eval/ledger.js', 'js/eval/recap.js'].map(read).join('\n') + '\nthis.E = WarEval; this.name = botName;', c);
    assert.deepEqual([{}, { level: 'hard' }, { profile: 'standard', level: 'classic' }, { profile: 'turtle', level: 'easy' }, { style: 'raider' }, { level: 'nonsense' }].map(s => c.name(s)),
        ['Rule-based AI', 'Rule-based AI · Hard', 'Rule-based AI · Classic', 'Rule-based AI · Turtle · Easy', 'Rule-based AI · Raider', 'Rule-based AI']);
    const ledger = c.E.createLedger();
    ledger.add({ type: 'match', matchId: 'm', players: [{ id: 'a', seat: 0, civ: 'greek', model: 'x', name: 'X' }, { id: 'b', seat: 1, civ: 'maya', model: 'ki', profile: 'legion', level: 'hard' }, { id: 'c', seat: 2, civ: 'roman', model: 'ki' }] });
    const seats = plain(ledger.profile().seats);
    assert.deepEqual(seats.map(s => [s.style, s.level]), [[undefined, undefined], ['legion', 'hard'], [undefined, undefined]]);
    for (const f of ['js/eval/bench-view.js', 'js/eval/recap.js', 'js/analyzer.js', 'js/analyzer-view.js']) assert.match(read(f), /botName\(/, f);
});

test('the quick match is played against an easy seat', () => {
    const u = ui(); let started = null;
    Object.assign(u, { quickMatchModel: () => ({ id: 7 }), game: { startArenaFromSetup: s => { started = s; return s; } } });
    scope.document.getElementById = () => null;
    u.quickMatch();
    assert.equal(started.setup[1].level, 'easy'); assert.equal(started.setup[1].type, 'ki');
});

test('results against bots of another level are not the same setup; earlier setups keep their id', () => {
    const c = vm.createContext({ console });
    vm.runInContext(['js/manifest.js', 'js/sha256.js', 'js/conditions.js'].map(read).join('\n') + '\nthis.W = WarConditions;', c);
    const id = (...levels) => c.W.experiment({ mapSeed: 's', players: [{ seat: 0, model: 'm', civ: 'greek', settings: {} },
        ...levels.map((level, i) => ({ seat: i + 1, model: 'ki', civ: 'maya', ...(level ? { level } : {}) }))] }, { seats: [] }, 'v').setupId;
    assert.equal(id('classic', 'classic'), id(null, null));
    assert.notEqual(id('hard', 'classic'), id('classic', 'classic'));
    assert.notEqual(id('hard', 'classic'), id('easy', 'classic'));
    assert.notEqual(id('normal', 'normal'), id('classic', 'classic'), 'normal is another setup');
    assert.equal(id('hard', 'classic'), id('classic', 'hard'), 'seats trading places are one setup');
});

// A match with one scripted model seat, as the transcript records it.
async function record(seats) {
    const m = await createMatch({ kind: 'arena', seats: ['greek', ...seats.map(s => ({ civ: 'persian', type: 'ki', ...s }))], seed: 'levels-replay', difficulty: 'medium' });
    const g = m.game, mgr = g.openAIAIManager, lines = [];
    mgr.transcripts = { matchId: 'test', noteInput: e => lines.push(e) };
    const c = m.scripted(m.seats[0]);
    for (let i = 0; i < 4; i++) {
        m.advance(45000);
        c.turnCount++; mgr.buildGameStateJSON(c);
        mgr.executeTurn(c, { commands: [{ action: 'assign_workers', params: { resourceType: 'wood', count: 2, from: 'idle' } }] });
    }
    const header = { type: 'match', mode: 'arena', mapSeed: g.mapSeed, difficulty: g.difficulty,
        players: m.seats.map((p, i) => ({ id: p.id, seat: i, civ: p.civilization, model: i ? 'ki' : 'scripted', ...(i ? { profile: p.profile, level: p.level } : {}) })) };
    return [header, ...lines];
}

test('a match with normal seats replays to every recorded hash, and not as classic', async () => {
    const recs = await record([{ level: 'normal' }, { level: 'normal', profile: 'legion' }]);
    const v = await replayTranscript(recs);
    assert.equal(v.ok, true, v.problem);
    const classic = [{ ...recs[0], players: recs[0].players.map(({ level, ...p }) => p) }, ...recs.slice(1)];
    assert.equal((await replayTranscript(classic)).ok, false, 'the two brains are two levels');
});

test('a match with easy and hard seats replays to every recorded hash, and not under another level', async () => {
    const recs = await record([{ level: 'hard' }, { level: 'easy', profile: 'turtle' }]);
    assert.deepEqual(recs[0].players.map(p => p.level), [undefined, 'hard', 'easy']);
    const v = await replayTranscript(recs);
    assert.equal(v.ok, true, v.problem);
    const swapped = [{ ...recs[0], players: recs[0].players.map(p => p.level === 'hard' ? { ...p, level: 'classic' } : p) }, ...recs.slice(1)];
    assert.equal((await replayTranscript(swapped)).ok, false, 'the level is part of the match');
});

test('a header without levels replays as classic', async () => {
    const recs = await record([{ profile: 'legion' }]);
    const old = [{ ...recs[0], players: recs[0].players.map(({ level, ...p }) => p) }, ...recs.slice(1)];
    const v = await replayTranscript(old);
    assert.equal(v.ok, true, v.problem);
});

// The recorder's header is a whitelist; the style was not on it, so a replay of a match
// with a turtle seated a standard bot instead.
test('the recorder writes a rule-based seat\'s style and level, and neither for a model', async () => {
    const c = vm.createContext({ console: { ...console, warn() {} }, navigator: {}, t: k => k });
    vm.runInContext(read('js/transcript.js') + '\nthis.R = TranscriptRecorder;', c);
    const rec = new c.R();
    await rec.begin('m', [{ id: 'a', seat: 0, civilization: 'greek', model: 'ki', profile: 'turtle', level: 'hard' }, { id: 'b', seat: 1, civilization: 'maya', model: 'x' }], {});
    const [bot, model] = plain(rec.matchMeta.players);
    assert.deepEqual([bot.profile, bot.level], ['turtle', 'hard']);
    assert.ok(!('profile' in model) && !('level' in model));
    const resim = vm.createContext({ console });
    vm.runInContext(read('js/resim.js') + '\nthis.S = WarResim;', resim);
    assert.deepEqual(plain(resim.S.spec({ mapSeed: 's', players: [bot, model] }).setup), [{ civ: 'greek', type: 'ki', profile: 'turtle', level: 'hard' }, { civ: 'maya', type: 'ki' }]);
});

test('the contract names a level only when it is not classic', async () => {
    const c = vm.createContext({ console, getCivilization: id => ({ name: id, color: 0, bonus: { description: 'x' } }) });
    vm.runInContext(['js/manifest.js', 'js/sha256.js', 'js/conditions.js', 'js/openai-ai.js'].map(read).join('\n') + '\nthis.W = WarConditions; this.M = OpenAIAIManager;', c);
    c.W.source = async f => c.W.lf(read(f));
    const bots = ['easy', 'classic', 'hard'].map((level, i) => ({ id: 'p' + i, civilization: 'greek', seat: i, profile: 'standard', level }));
    const mgr = new c.M({ difficulty: 'easy', spectatorMode: true, aiManager: { aiPlayers: bots } });
    mgr.aiControllers = [];
    mgr.transcripts = { matchId: 'm', addHeaderLine() {} };
    assert.deepEqual(plain((await mgr.writeContract()).anchors).map(a => a.level), ['easy', undefined, 'hard']);
});
