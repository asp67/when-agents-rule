// The shapes as numbers for bake.py, one file a people, and where each piece lies on their sheet.
//   node tools/figures/export.cjs <work folder>
const W = __dirname + '/../../', OUT = process.argv[2], F = require(W + 'js/engine/figureshapes.js'), fs = require('fs');
const bird = k => ({ name: k + '+parrot', card: k.split('/')[0][0] + '.' + k.split('/')[1], cape: null, parts: F.WHO[k].parrot ? CardParrot.build(1).map(g => ({ name: g.name, chart: g.chart, copy: false, down: 0, back: 0, noocc: true, bone: g.bones[0], gate: 'none', seat: 'own', shine: 0, P: g.P, N: g.NN, T: g.T, I: g.I, X: null })) : [] });
const sheets = {};
for (const people of new Set(Object.keys(F.WHO).map(k => k.split('/')[0]))) {
    const who = Object.keys(F.WHO).concat(F.OLDER).filter(k => k.startsWith(people + '/')), A = sheets[people] = F.layout(who);
    fs.writeFileSync(OUT + '/' + people + '.json', JSON.stringify({ H: F.H, paint: F.PAINT, atlas: A, units: who.map(k => ({ name: k, card: (people === 'roman' ? '' : people[0] + '.') + k.split(/[/@]/)[1], cape: F.WHO[k].cape || null, parts: F.build(1, k).filter(g => !g.name.endsWith('~')).map(g => ({ name: g.name, chart: g.chart || g.name, copy: !!(g.copy || g.borrow), down: g.down || 0, back: g.back || 0, noocc: !!g.noocc, bone: g.bone, gate: g.gate, seat: g.seat, shine: g.shine || 0, hem: g.hem, P: g.P, N: g.NN, T: g.T, I: g.I, X: g.X })) })).concat(who.filter(k => F.WHO[k].parrot).map(bird)) }));
    console.log(people, A.W, A.H, who.length);
}
fs.writeFileSync(W + 'js/engine/figuresheets.js', '// Where each piece of a figure lies on its people\'s sheet (units/<people>.webp). Written by\n// tools/figures/export.cjs, not by hand.\nCardFigure.SHEETS = {\n' + Object.entries(sheets).map(([k, A]) => '    ' + k + ': ' + JSON.stringify(A)).join(',\n') + '\n};\n');
