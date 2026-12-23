// The interface writes its pictures through js/hud-icons.js (build 1490). A test that builds
// js/ui.js in a context of its own puts the real thing in front of it: the source of both files.
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
module.exports = read('js/arena-icons.js') + '\n' + read('js/hud-icons.js') + '\n';
