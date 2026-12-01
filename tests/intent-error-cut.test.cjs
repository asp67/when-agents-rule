'use strict';
// A refused call's bubble shows its error in 96 characters. When the error ends with what
// the model sent ("... . Got \"x\"."), the cut takes the middle and keeps that end.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/intent-layer.js'), 'utf8') + '\n;this.IntentLayer = IntentLayer;', ctx);
const cut = s => ctx.IntentLayer.shortError(s);
const FROMS = 'food|wood|stone|gold|farm|idle|scouting|moving|building|fighting';   // the real list (openai-ai.js FROMS)

test('a long list keeps its Got, cut at a list bar', () => {
    const s = cut(`assign_workers "from": expected ${FROMS}. Got "lumber".`);
    assert.ok(s.length <= 96, s.length + ': ' + s);
    assert.ok(s.endsWith('Got "lumber".'), s);
    assert.ok(s.startsWith('assign_workers "from": expected food|'), s);
    assert.match(s, /\|… Got/, 'the middle goes at a bar');
});

test('a long sent value is capped, but Got stays', () => {
    const s = cut(`assign_workers "from": expected ${FROMS}. Got ${JSON.stringify({ type: 'resource', name: 'a very long invented value'.repeat(3) })}.`);
    assert.ok(s.length <= 96, s.length + ': ' + s);
    assert.match(s, /… Got \{"type":"resource"/);
});

test('short errors are untouched, and one without Got is cut at the end as before', () => {
    assert.equal(cut('assign_workers "allowSpill": expected true or false. Got "yes".'), 'assign_workers "allowSpill": expected true or false. Got "yes".');
    const long = 'x'.repeat(120);
    assert.equal(cut(long), 'x'.repeat(95) + '…');
});
