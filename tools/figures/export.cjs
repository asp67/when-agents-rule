// The shapes as numbers for bake.py, and where each piece lies on the sheet.
//   node tools/figures/export.cjs <work folder>
const W = __dirname + '/../../', OUT = process.argv[2], F = require(W + 'js/engine/figureshapes.js'), fs = require('fs');
const who = Object.keys(F.WHO).filter(k => k.startsWith('roman/')), A = F.layout(who);
fs.writeFileSync(OUT + '/fig.json', JSON.stringify({ atlas: A, units: who.map(k => ({ name: k, card: k.split('/')[1], cape: F.WHO[k].cape || null, parts: F.build(1, k).map(g => ({ name: g.name, chart: g.chart || g.name, copy: !!(g.copy || g.borrow), down: g.down || 0, back: g.back || 0, noocc: !!g.noocc, bone: g.bone, gate: g.gate, seat: g.seat, shine: g.shine || 0, hem: g.hem, P: g.P, N: g.NN, T: g.T, I: g.I, X: g.X })) })) }));
fs.writeFileSync(W + 'js/engine/figuresheets.js', '// Where each piece of a figure lies on its people\'s sheet (units/<people>.webp). Written by\n// tools/figures/export.cjs, not by hand.\nCardFigure.SHEETS = {\n    roman: ' + JSON.stringify(A) + '\n};\n');
console.log(A.W, A.H, who.length);
