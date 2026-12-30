// CardPeoples -- the units of the Greeks, Persians, Vikings, Maya and Yamato: who wears what, and the
// shapes only they need: a crest from brow to nape, beards, the hats of the East, horns, feathers.
//
// The names are charts on their people's sheet, painted by tools/figures/<people>.py. What a word in
// here means is in figureshapes.js (WHO) and figurewear.js, which call this. Pictures only.
(function (root) {
    if (typeof module !== 'undefined' && typeof require !== 'undefined') require('./figurewear.js');
    const W = root.CardWear, { D, lerp, key, norm, cross, add, smooth, along, ringAt } = W.kit, PI = Math.PI;
    const P = root.CardPeoples = {};
    const beard = (hue, drop = 8, o = {}) => ({ hue, jaw: true, tash: 1, drop, ...o });

    W.KNOT = { chart: 'knotwork', from: ['v.elite_archer:B', 8, 299, 21, 21], r: 17 };
    // ---------- the Greeks ----------
    const CORINTH = { bowl: 'bowl.bronze', band: 'band.corinth', cheek: 'cheek.greek' }, ATTIC = { bowl: 'bowl.laurel', band: 'band.attic', cheek: 'cheek.greek', tall: true };
    P.WHO = {
        'greek/worker': { hair: 'full', locks: 'brown', curls: true, mop: 'mop.brown', brow: { chart: 'band.meander', high: 23 }, feather: 'feather.green', beard: beard('brown'), torso: 'tunic.meander', belt: true, hem: 'hem.meander', arm: 'arm.meander', foot: 'boot', held: 'axe', lamp: true },
        'greek/militia': { cap: 'cap.cream', feather: 'feather.red', hair: 'full', locks: 'auburn', curls: true, beard: beard('auburn', 0), torso: 'vest.greek', belt: 'belt.blue', hem: 'hem.meander', arm: 'arm.meander', foot: 'boot', held: 'club' },
        'greek/warrior': { helmet: { bowl: 'bowl.bronze', band: 'band.rivets', plain: true }, hair: 'full', locks: 'brown', curls: true, scarf: 1, soft: true, torso: 'plate.muscle', belt: true, skirt: 'skirt.white', arm: 'arm.armband', foot: 'boot', shield: 'round.star', held: 'sword', blade: 'blade.bronze', cape: 'cape.meander' },
        'greek/champion': { helmet: ATTIC, crest: 'long', crested: 'crest.stripe', hair: 'low', locks: 'umber', beard: beard('umber', 10), scarf: 2, soft: true, torso: 'plate.muscle', belt: 'belt.gold', skirt: 'skirt.pteruges', arm: 'arm.armband', foot: 'boot', shield: 'round.lion', held: 'sword', blade: 'blade.bronze', cape: 'cape.meander' },
        'greek/hoplite': { helmet: CORINTH, crest: 'long', hair: 'low', locks: 'black', beard: beard('black'), scarf: 1, soft: true, torso: 'plate.muscle', belt: 'belt.gold', hem: 'hem.hoplite', arm: 'arm.hoplite', foot: 'greave', shield: 'round.star', held: 'lance', tip: 'tip.gilt', cape: 'cape.hoplite' },
        'greek/phalanx': { helmet: ATTIC, crest: 'long', crested: 'crest.cream', hair: 'low', locks: 'black', beard: { hue: 'black', tash: 1.3 }, scarf: 1, soft: true, torso: 'plate.scales', belt: 'belt.plates', skirt: 'skirt.pteruges', arm: 'arm.armband', foot: 'boot', shield: 'round.star', held: 'lance', tip: 'tip.gilt', cape: 'cape.meander' },
        'greek/archer': { cap: 'cap.meander', feather: 'feather.red', hair: 'full', locks: 'auburn', curls: true, beard: beard('auburn', 2), torso: 'tunic.strap', belt: true, hem: 'hem.meander', arm: 'arm.strap', foot: 'boot', held: 'bow', quiver: 'quiver.meander' },
        'greek/crossbowman': { helmet: CORINTH, crest: 'long', hair: 'low', locks: 'black', beard: beard('black'), torso: 'vest.leather', belt: true, buckle: false, hem: 'hem.leather', arm: 'arm.meander', foot: 'boot', held: 'crossbow', quiver: 'quiver.meander' },
        'greek/elite_archer': { helmet: CORINTH, crest: 'long', hair: 'low', locks: 'black', beard: beard('black'), scarf: 2, soft: true, torso: 'plate.muscle', belt: true, hem: 'hem.elite', arm: 'arm.leather', foot: 'boot', held: 'bow.gilt', quiver: 'quiver.sun', cape: 'cape.branches' },
        'greek/scout_cavalry': { mount: true, cap: 'cap.blue', hair: 'full', locks: 'brown', curls: true, beard: beard('brown', 2), scarf: 1, soft: true, torso: 'tunic.plain', belt: true, buckle: false, hem: 'hem.plain', arm: 'arm.skin', foot: 'boot', held: 'lance', tip: 'tip.gilt', cape: 'cape.hoplite', coat: 'palomino', saddle: 'saddle.meander' },
        'greek/engineer': { cap: 'cap.engineer', hair: 'full', locks: 'brown', curls: true, beard: beard('brown'), torso: 'apron.greek', belt: true, pockets: true, hem: 'hem.apron.greek', arm: 'arm.meander', foot: 'boot', held: 'hammer', beam: true },
        'greek/priest': { hair: 'full', locks: 'white', curls: true, mop: 'mop.white', wreath: 'leaf.olive', face: 'old', beard: beard('white', 20), scarf: 1, soft: true, robe: 'robe.greek', arm: 'arm.toga', wide: true, foot: 'boot', held: 'staff.owl' },

        // ---------- the Persians ----------
        ...(() => {
            const FELT = { dome: 'felt', bowl: 'cap.felt', band: 'band.rosette', soft: true }, DIAMOND = { ...FELT, band: 'band.diamond' }, CROWN = { dome: 'crown', bowl: 'polos.gold', lid: 'lid.gold', band: 'band.griffin', disc: true, cheek: 'cheek.persian', shine: 1 };
            const full = { hair: 'full', locks: 'black', curls: true, beard: beard('black', 12, { rows: 4 }) }, low = { hair: 'low', locks: 'black', curls: true, beard: beard('black', 12, { rows: 4 }) }, coat = { arm: 'arm.persian', foot: 'boot', belt: true, buckle: 'rosette' };
            return {
                'persian/worker': { helmet: FELT, ...full, ...coat, feather: 'feather.green', torso: 'tunic.persian', hem: 'hem.diamond', held: 'axe', lamp: true },
                'persian/militia': { helmet: DIAMOND, ...full, ...coat, feather: 'feather.red', torso: 'vest.persian', hem: 'hem.flaps', held: 'club' },
                'persian/warrior': { helmet: { ...FELT, dome: 'tall' }, ...full, ...coat, buckle: true, scarf: 2, soft: true, torso: 'scale.bronze', hem: 'hem.diamond', shield: 'round.rosette', held: 'sword', cape: 'cape.diamond' },
                'persian/champion': { helmet: CROWN, ...low, ...coat, scarf: 2, soft: true, torso: 'scale.persian', hem: 'hem.champion', foot: 'greave', shield: 'round.griffin', held: 'sword', cape: 'cape.griffin' },
                'persian/archer': { helmet: DIAMOND, ...full, ...coat, feather: 'feather.red', torso: 'tunic.sling', hem: 'hem.diamond', held: 'bow', quiver: 'quiver.rosette' },
                'persian/crossbowman': { helmet: { ...FELT, bowl: 'cap.ribbed' }, ...full, ...coat, buckle: false, torso: 'vest.lamellar', hem: 'hem.lamellar', held: 'crossbow', quiver: 'quiver.rosette' },
                'persian/elite_archer': { helmet: { dome: 'cone', bowl: 'cone.stripe', band: 'band.griffin', disc: true, cheek: 'cheek.persian' }, ...low, ...coat, scarf: 1, scarfed: 'scarf.diamond', soft: true, torso: 'scale.persian', hem: 'hem.lames', held: 'bow.gilt', quiver: 'quiver.griffin', cape: 'cape.fringe' },
                'persian/scout_cavalry': { mount: true, helmet: FELT, ...full, ...coat, buckle: false, torso: 'tunic.persian', hem: 'hem.diamond', held: 'lance', tip: 'tip.gilt', coat: 'palomino', saddle: 'saddle.diamond' },
                'persian/cavalry': { mount: true, helmet: { dome: 'iron', bowl: 'dome.iron', band: 'band.griffin', disc: true, cheek: 'cheek.persian', guard: 'guard.scale', shine: .5 }, ...low, curls: false, ...coat, buckle: false, scarf: 1, soft: true, torso: 'scale.persian', hem: 'hem.scales', arm: 'arm.scales', held: 'lance', tip: 'tip.gilt', cape: 'cape.rosette', saddle: 'saddle.rosette' },
                'persian/heavy_cavalry': { mount: true, helmet: { ...CROWN, guard: 'guard.scale' }, ...low, curls: false, ...coat, buckle: false, scarf: 1, soft: true, torso: 'scale.persian', hem: 'hem.scales', arm: 'arm.scales', held: 'lance', tip: 'tip.gilt', cape: 'cape.rosette', coat: 'night', bard: true, saddle: 'saddle.barded' },
                'persian/engineer': { helmet: FELT, ...full, ...coat, buckle: true, torso: 'apron.persian', pockets: true, hem: 'hem.apron.persian', held: 'hammer', beam: true },
                'persian/priest': { helmet: { dome: 'crown', bowl: 'polos.cream', lid: 'lid.cream', band: 'band.palmette', soft: true }, ...full, scarf: 1, scarfed: 'scarf.palmette', soft: true, robe: 'robe.persian', arm: 'arm.magus', wide: true, foot: 'boot', held: 'staff.lotus' }
            }; })(),

        // ---------- the Vikings ----------
        ...(() => {
            const SOCK = { dome: 'sock', bowl: 'cap.wool', band: 'cap.roll', roll: 7, soft: true }, SPANGEN = { dome: 'iron', bowl: 'bowl.spangen', band: 'band.iron', nose: 'nose.iron', knob: 5, shine: .25 }, GILT = { dome: 'iron', bowl: 'bowl.ridge', band: 'band.knot', nose: 'nose.gilt', knob: 6, shine: .25 }, HORNED = { ...GILT, horns: true };
            const man = (locks, drop = 10, o) => ({ hair: 'full', locks, flips: true, beard: beard(locks, drop, { tash: 1.45, ...o }) }), low = (...a) => ({ ...man(...a), hair: 'low' }), braids = { braids: 2, long: 24 }, cloth = { belt: true, hem: 'hem.knot', arm: 'arm.knot', foot: 'boot' };
            return {
                'viking/worker': { helmet: SOCK, ...man('blond', 14), ...cloth, torso: 'tunic.wool', held: 'axe', lamp: true },
                'viking/militia': { helmet: { dome: 'felt', bowl: 'cap.leather', band: 'cap.edge', roll: 4, soft: true }, ...man('ginger'), beard: { hue: 'ginger', tash: 1.8 }, ...cloth, torso: 'vest.viking', held: 'club' },
                'viking/warrior': { helmet: SPANGEN, ...low('ginger', 8), ...cloth, scarf: 1, soft: true, torso: 'vest.studs', hem: 'hem.studs', shield: 'round.knot', held: 'sword', cape: 'cape.knot' },
                'viking/champion': { helmet: HORNED, ...low('grey', 14, braids), ...cloth, mantle: 'fur.white', torso: 'mail.knot', hem: 'hem.mail', shield: 'round.raven', held: 'sword', cape: 'cape.knot' },
                'viking/berserker': { helmet: HORNED, ...low('ginger', 12, braids), ...cloth, mantle: 'fur.brown', torso: 'vest.dark', hem: 'hem.strips', held: 'waraxe', cape: 'cape.knot' },
                'viking/archer': { helmet: { dome: 'felt', bowl: 'cap.wool', band: 'cap.knot', roll: 3, soft: true }, ...man('blond', 2), ...cloth, feather: 'feather.red', torso: 'tunic.sling', arm: 'arm.brace', held: 'bow', quiver: 'quiver.laced' },
                'viking/crossbowman': { helmet: SPANGEN, ...low('blond', 6), ...cloth, torso: 'vest.quilted', buckle: false, hem: 'hem.quilted', held: 'crossbow', quiver: 'quiver.laced' },
                'viking/elite_archer': { helmet: { ...GILT, nose: false, disc: W.KNOT }, ...low('ginger', 10, braids), ...cloth, mantle: 'fur.brown', torso: 'vest.quilted', hem: 'hem.tabs', arm: 'arm.leather', held: 'bow.gilt', quiver: 'quiver.knot', cape: 'cape.braid' },
                'viking/axe_thrower': { helmet: SOCK, ...man('blond', 12), ...cloth, torso: 'vest.viking', held: 'throwaxe' },
                'viking/scout_cavalry': { mount: true, helmet: SOCK, ...man('blond', 8), ...cloth, buckle: false, torso: 'tunic.wool', arm: 'arm.brace', held: 'lance', coat: 'palomino', saddle: 'saddle.knot' },
                'viking/cavalry': { mount: true, helmet: { ...SPANGEN, nose: 'nose.gilt' }, ...low('ginger', 6), ...cloth, buckle: false, scarf: 1, soft: true, torso: 'mail.scales', hem: 'hem.mailed', arm: 'arm.mail', held: 'lance', cape: 'cape.knot', saddle: 'saddle.knot' },
                'viking/heavy_cavalry': { mount: true, helmet: GILT, ...low('ginger', 10, braids), ...cloth, buckle: false, mantle: 'fur.brown', torso: 'mail.scales', hem: 'hem.mailed', arm: 'arm.banded', held: 'lance', cape: 'cape.braid', coat: 'night', bard: true, saddle: 'saddle.trapper' },
                'viking/engineer': { helmet: SOCK, ...man('ginger', 12), ...cloth, mantle: 'fur.brown', torso: 'apron.viking', pockets: true, hem: 'hem.apron.viking', held: 'hammer', beam: true },
                'viking/priest': { hood: 'hood.wool', face: 'old', beard: beard('white', 20, { tash: 1.5, braids: 1, long: 26 }), mantle: 'fur.brown', robe: 'robe.viking', arm: 'arm.rune', wide: true, foot: 'boot', held: 'staff.raven' }
            }; })(),

        // ---------- the Maya ----------
        ...(() => {
            const man = { hair: 'full', locks: 'dark', mop: 'mop.dark', plugs: true, foot: 'boot' }, sash = { belt: 'sash.red', buckle: false, knot: 'sash.red' }, gold = { chart: 'band.gold', high: 18 };
            const G = 'plume.green', R = 'plume.red', Y = 'plume.gold';
            // Rows of feathers, from the brow to the nape. n of them, up to arc degrees to each side; long, wide; r: how far
            // from the middle of the head they begin, z: how far before it; back: how far they lean; droop: how their tips hang.
            // The last row stands before the hair as it is seen from behind.
            const fan = (long, wide, hues, droop = .2) => [{ n: 9, arc: 100, r: 52, z: 2, long, wide, back: .55, droop, hue: hues[0] }, { n: 8, arc: 88, r: 50, z: -34, long: long * .96, wide, back: .8, droop, mid: true, hue: hues[1] }, { n: 7, arc: 80, r: 12, z: -74, long: long + 34, wide: wide * 1.15, back: .3, droop, hue: hues[2] }];
            const FAN = {
                three: [{ n: 3, arc: 30, r: 46, z: -30, long: 84, wide: 20, back: .35, droop: .1, hue: [G, Y, G] }],
                short: [...fan(52, 19, [[G], [G], [G]]), { n: 4, arc: 62, r: 58, z: 24, long: 44, wide: 14, back: .5, droop: .1, hue: [R] }],
                wide: fan(64, 20, [[G, G, R, G, G, G, R, G, G], [G], [G, G, R, G, R, G, G]]),
                grand: fan(76, 21, [[G, R, G, R, G, R, G, R, G], [R, G], [G, R, G, G, G, R, G]]),
                long: fan(88, 18, [[G], [G], [G]], .75),
                sun: fan(76, 21, [[R, Y, R, Y, R, Y, R, Y, R], [G], [R, Y, G, G, G, Y, R]], .4) };
            return {
                'maya/worker': { ...man, ...sash, brow: { chart: 'band.step', high: 24 }, feather: 'feather.green', torso: 'tunic.maya', hem: 'hem.step', arm: 'arm.step', held: 'axe', lamp: true },
                'maya/militia': { ...man, ...sash, mop: null, dome: 'cap.weave', brow: { chart: 'band.reed', high: 24 }, feather: 'feather.red', torso: 'vest.maya', hem: 'hem.step', arm: 'arm.step', held: 'club' },
                'maya/warrior': { ...man, ...sash, knot: null, brow: { chart: 'band.temple', high: 24 }, plumes: FAN.three, mantle: { chart: 'cape.steps', back: 97, side: 124, front: 124, open: .9, wide: 1.10, out: 17 }, torso: 'quilt.gold', hem: 'hem.quilt', panel: 'flap.temple', arm: 'arm.wrist', shield: 'round.temple', held: 'macuahuitl' },
                'maya/champion': { ...man, ...sash, knot: null, brow: gold, plumes: FAN.grand, plaque: 'plaque.mask', beads: [[69, 164, 8], [85, 153, 9.4]], mantle: { chart: 'cape.band', back: 128, side: 132, front: 134, open: .3, wide: 1.06 }, torso: 'vest.umber', hem: 'hem.mask', panel: 'flap.mask', boss: 'plaque.jade', arm: 'arm.armlet', shield: 'round.face', held: 'macuahuitl', cape: 'cape.temple' },
                'maya/scout': { ...man, plugs: false, brow: { chart: 'band.maize', high: 24 }, feather: 'feather.red', torso: 'tunic.poncho', belt: 'sash.green', buckle: false, knot: 'sash.green', hem: 'hem.poncho', arm: 'arm.poncho', held: 'club', bags: true, parrot: true },
                'maya/jaguar_warrior': { ...man, ...sash, mop: null, knot: null, hat: { form: 'jaguar' }, collar: 'collar.jade', torso: 'vest.umber', hem: 'hem.jade', arm: 'arm.pelt', shield: 'round.step', held: 'macuahuitl', cape: 'cape.jaguar' },
                'maya/archer': { ...man, ...sash, brow: { chart: 'band.field', high: 24 }, feather: 'feather.red', torso: 'tunic.reed', hem: 'hem.reed', panel: 'flap.sign', arm: 'arm.lace', held: 'bow', quiver: 'quiver.cross' },
                'maya/crossbowman': { ...man, brow: gold, plumes: FAN.short, plaque: 'plaque.fret', torso: 'vest.hide', belt: 'belt.hide', buckle: false, hem: 'hem.hide', arm: 'arm.hide', held: 'crossbow', quiver: 'quiver.cross' },
                'maya/elite_archer': { ...man, brow: gold, plumes: FAN.wide, plaque: 'plaque.fret', scarf: 1, soft: true, torso: 'plate.maya', belt: 'belt.plates', buckle: false, hem: 'hem.fret', panel: 'flap.fret', arm: 'arm.goldcuff', held: 'bow.gilt', quiver: 'quiver.fret', cape: 'cape.stairs' },
                'maya/plumed_archer': { ...man, brow: { chart: 'band.sun', high: 21 }, plumes: FAN.long, plaque: 'disc.sun', mantle: { chart: 'feathers', back: 76, side: 108, front: 118, open: .75, wide: 1.16, tuft: 6, out: 32 }, torso: 'tunic.leaf', belt: 'belt.maya', buckle: false, boss: 'plaque.belt', hem: 'hem.plumed', panel: 'flap.leaf', arm: 'arm.greencuff', held: 'bow.carved', quiver: 'quiver.sign' },
                'maya/engineer': { ...man, mop: null, helmet: { dome: 'felt', bowl: 'cap.turban', band: 'cap.fold', roll: 5, soft: true }, tied: 'cap.turban', feather: 'feather.red', torso: 'apron.maya', pockets: true, belt: 'belt.apron', buckle: false, hem: 'hem.apron.maya', arm: 'arm.mason', held: 'hammer', beam: 'across' },
                'maya/priest': { ...man, face: 'old', brow: gold, plumes: FAN.sun, plaque: 'plaque.sign', beads: [[60, 157, 9.4]], robe: 'robe.maya', arm: 'arm.sun', wide: true, held: 'staff.sun' }
            }; })(),

        // ---------- the Yamato ----------
        ...(() => {
            const man = { hair: 'full', locks: 'black', foot: 'boot' }, tash = { beard: { hue: 'black', tash: 1.45 } }, goatee = { beard: { hue: 'black', tash: 1.45, chin: 'tuft' } }, rope = { belt: 'belt.rope', buckle: false, knot: 'belt.rope' }, cord = { belt: 'belt.cord', buckle: false, knot: 'belt.cord' };
            const kabuto = o => ({ helmet: { dome: 'kabuto', bowl: 'bowl.kabuto', band: 'band.kabuto', laced: 'guard.laced', shine: .4, ...o }, hair: 'low', locks: 'black', foot: 'boot' }), HORNS = { crest: 'horns', flaps: 'flap.laced' }, MUM = { chart: 'mum', from: ['y.samurai:F', 0, 290, 19, 19], r: 15 }, STRAW = { form: 'straw', plume: [8, 30, -8] };
            return {
                'yamato/worker': { ...man, ...rope, mop: 'mop.black', topknot: 'mop', brow: { chart: 'band.cloth', high: 21, tie: 'short', bow: true }, feather: 'feather.green', torso: 'kimono.wave', hem: 'hem.wave', arm: 'arm.kimono', held: 'axe', lamp: true },
                'yamato/militia': { ...man, ...rope, hat: STRAW, feather: 'feather.red', torso: 'vest.yamato', hem: 'hem.vest', arm: 'arm.linen', held: 'club' },
                'yamato/warrior': { ...man, ...cord, ...tash, hat: { form: 'jingasa' }, topknot: 'hat', scarf: 1, soft: true, torso: 'lamellar.red', hem: 'hem.lamellar', arm: 'arm.black', shield: 'round.petals', held: 'sword', cape: 'cape.sun' },
                'yamato/champion': { ...kabuto({ crest: 'sun', flaps: 'flap.blossom' }), beard: { hue: 'grey', tash: 1.55 }, scarf: 1, soft: true, torso: 'lamellar.gold', belt: 'belt.cord', buckle: 'disc', hem: 'hem.gold', arm: 'arm.black', shield: 'round.blossom', held: 'sword', cape: 'cape.crane' },
                'yamato/samurai': { ...kabuto(HORNS), ...goatee, ...rope, sode: 'sode.laced', torso: 'lamellar.black', hem: 'hem.laced', arm: 'arm.black', held: 'katana' },
                'yamato/archer': { ...man, ...cord, hat: STRAW, topknot: 'hat', feather: 'feather.red', torso: 'vest.blue', hem: 'hem.blue', arm: 'arm.laced', held: 'bow', quiver: 'quiver.hide' },
                'yamato/crossbowman': { helmet: { dome: 'pot', bowl: 'bowl.black', band: 'band.cord', guard: 'guard.black', disc: { chart: 'disc.gold', from: ['y.crossbowman:F', 0, 270, 18, 16], r: 16 } }, topknot: 'pot', hair: 'low', locks: 'black', foot: 'boot', ...tash, ...cord, torso: 'vest.quilt', hem: 'hem.quilt', arm: 'arm.quilt', held: 'crossbow', quiver: 'quiver.hide' },
                'yamato/elite_archer': { ...kabuto(HORNS), ...goatee, scarf: 1, soft: true, torso: 'lamellar.black', belt: 'belt.cord', buckle: false, knot: 'gold', hem: 'hem.laced', arm: 'arm.brocade', held: 'bow.gilt', quiver: 'quiver.mum', cape: 'cape.pines' },
                'yamato/scout_cavalry': { mount: true, ...man, ...goatee, dome: 'cap.black', brow: { chart: 'band.black', high: 13 }, topknot: 'mop', torso: 'kimono.plain', belt: true, buckle: false, hem: 'hem.plain', arm: 'arm.kimono', held: 'lance', coat: 'palomino', saddle: 'saddle.mum', tassels: true },
                'yamato/cavalry': { mount: true, ...kabuto({ disc: MUM }), ...tash, scarf: 1, soft: true, torso: 'scale.pale', belt: 'belt.cord', buckle: false, hem: 'hem.pale', arm: 'arm.pale', held: 'lance', cape: 'cape.mum', saddle: 'saddle.waves', tassels: true },
                'yamato/heavy_cavalry': { mount: true, ...kabuto(HORNS), ...goatee, scarf: 1, soft: true, torso: 'lamellar.gold', belt: 'belt.cord', buckle: false, hem: 'hem.gold', arm: 'arm.gold', held: 'lance', tip: 'tip.gilt', cape: 'cape.mum', coat: 'night', bard: true, saddle: 'saddle.gold', tassels: true },
                'yamato/engineer': { ...man, ...goatee, hat: { form: 'straw' }, topknot: 'hat', torso: 'apron.yamato', pockets: true, belt: 'belt.rope', buckle: false, hem: 'hem.apron.yamato', arm: 'arm.mum', held: 'hammer', beam: true },
                'yamato/priest': { ...man, locks: 'grey', face: 'old', beard: { hue: 'grey', chin: 'point' }, hat: { form: 'eboshi' }, robe: 'robe.yamato', arm: 'arm.sleeve', wide: true, held: 'staff.rings' }
            }; })()
    };

    // ---------- on the head ----------
    // The crest of the Greeks, from brow to nape: a brush, thick as a hand, on a gilt ridge.
    W.crestLong = (k, w) => {
        const n = k.near ? 14 : 7, C = [0, 229, -3], A = t => lerp(-58, 122, t) * D, Q = [[-1, 0], [-1, .5], [-1, .92], [-.5, 1.02], [.5, 1.02], [1, .92], [1, .5], [1, 0], [-1, 0]], V = [0, ...k.lin(n), 1];
        const at = (a, r, x) => [x, C[1] + r * Math.cos(a), C[2] - r * Math.sin(a)], tall = t => 40 + 6 * Math.sin(PI * t) + 3 * t;
        k.grid({ name: 'crest', chart: w.crested || 'crest.long', w: 190, h: 200, k: 1, cols: 8, v: V, keep: true, flip: true, noocc: true, bone: 'head', gate: 'none', seat: w.crested === 'crest.cream' ? 'own' : 'seat', at: (u, i) => { const j = Math.max(0, Math.min(n, i - 1)), [s, f] = Q[Math.round(u * 8)], q = i === j + 1 ? 1 : 0, t = j / n; return at(A(t), 60 + tall(t) * f * (k.near && j % 2 ? .985 : 1), q ? s * lerp(9, 16, f) : 0); } });
        k.tube('ridge', t => at(lerp(-60, 124, t) * D, 61.5, 0), 4.4, k.near ? 14 : 8, { up: [1, 0, 0], wide: 1, m: 5, mid: [0, 200, 0] });
        k.ball('knob', at(-60 * D, 63, 0), [0, .3, 1], 8.5, { deep: .8, big: true });
    };
    W.FEATHER['feather.red'] = (t, s) => ['g.militia:L', lerp(24, 117, t) - s * .46 - 6 * Math.sin(t * PI) * .5, lerp(251, 304, t) + 6 * Math.sin(t * PI) + s * .78];
    // Whiskers of every colour. jaw: a shell from ear to ear, under both his mouths, drop: how much farther down
    // than the jaw it hangs; tash: how big the moustache is (over rows of curls
    // it is twice as thick, but no taller, or it would hide the bared teeth); chin: a tuft of its own; braids: that many, with
    // gilt rings. No higher than the lower teeth of the fighting face, as in figurewear.js.
    W.whiskers = (k, b, wear = {}) => {
        const hair = { chart: 'beard.' + b.hue, w: 74, h: 44, k: 1.3, c: 8, c2: 5, keep: true, bone: 'head', src: () => ['R', -15, 192] }, drop = b.drop || 0, low = b.jaw ? { ...hair, bone: 'jaw' } : hair;
        if (b.jaw) {
            // Closed: from under the moustache, and up the cheeks to the hair. In a fight it goes down with
            // the jaw and bares the mouth, which is painted lower on these men (bake.py, mouthlow).
            // Where a helmet covers the cheeks, it grows under the plates and comes out below them.
            const tuck = !!wear.helmet?.cheek, E = 82, top = a => key([[0, 194], [9, 194.5], [18, 196], [27, 199], [36, 199], [44, 203], [60, 210], [E, 224]], Math.abs(a))[0], low = a => key([[0, 158 - drop], [22, 160 - drop * .92], [42, 167 - drop * .7], ...(tuck ? [[52, 184], [E, 198]] : [[60, 175 - drop * .3], [E, 188]])], Math.abs(a))[0], V = k.near ? [[0, -1], [.05, 5], [.28, 8.5], [.62, 13], [.90, 13.5], [1, 8], [.93, -4]] : [[0, -1], [.1, 6], [.62, 13], [.97, 11], [.93, -4]], n = V.length - 1;
            // rows: a Persian's beard is rows of small tight curls, eleven from ear to ear. The painting is half of it, from
            // the chin to the ear, with half of his moustache beside it (tools/figures/persian.py, curlrows).
            const R = b.rows, wave = u => !k.near ? 0 : R ? Math.cos((2 * u - 1) * PI * 11) : Math.cos(u * PI * 14);
            k.grid({ name: 'jaw', ...hair, borrow: false, cols: R ? (k.near ? 22 : 10) : k.N(18, 10), v: k.lin(n), flip: false, gate: 'none', seat: 'own', noocc: true, bone: 'jaw', at: (u, j) => { const a = (u * 2 - 1) * E, [t, off] = V[j], y = lerp(top(a), low(a), t), [x, z] = k.headR(Math.max(y, 178)), tuft = !R && j > 2 && j < n ? 1.6 * wave(u) : 0, free = (off + drop * .5 * t * Math.cos(a * D) + tuft) * (Math.abs(a) > E - 1 ? .1 : 1), o = tuck ? lerp(free, Math.min(free, (x + 5) * Math.min(1, 1 - (188 - y) * .007) - x - 2.4), smooth((Math.abs(a) - 37) / 9) * smooth((y - 170) / 8)) : free; const [s, c] = k.side(a * D); return [(x + o) * s, y - (j === n - 1 ? (R ? .8 : 1.5) * wave(u) : 0), (z + o) * c]; }, uv: (u, j) => R ? [.02 + .80 * Math.abs(2 * u - 1), .02 + .96 * Math.min(1, V[j][0] * (j === n ? 1.07 : 1))] : [.02 + .96 * u, Math.min(1, V[j][0] * (j === n ? 1.05 : .94))] }); }
        if (b.chin) { const R = { tuft: [[[0, 187, 62.5], [0, 183, 68], [0, 174, 73], [0, 162, 73.5], [0, 152, 71], [0, 148, 69.5]], [[3, 1.6], [10, 6], [12.5, 8], [9, 7], [4, 4], [.5, .5]]], point: [[[0, 185, 62.5], [0, 180, 69.5], [0, 168, 75.5], [0, 151, 76.5], [0, 136, 74.5], [0, 126, 72.5]], [[4, 1.6], [16, 7], [19, 10], [14, 9], [7, 6], [.5, .5]]] }[b.chin];
            k.sweep('chin', R[0], R[1], { ...low, borrow: true, uv: (u, v) => [.05 + .9 * v, .68 + .28 * Math.abs(2 * u - 1)] }); }      // on these men's painting the hair runs along the moustache, and so along the tuft too
        if (b.tash) { const B = b.jaw ? Math.max(1.25, b.tash) : b.tash, thick = b.jaw ? 1.3 : 1, [TALL, DEEP, OUT, UP] = b.rows ? [1.12, 2.1, 2.4, 1] : [1, 1, 0, 0], S = k.near ? [-1, -.8, -.55, -.28, 0, .28, .55, .8, 1] : [-1, -.55, 0, .55, 1];
            k.sweep('tash', S.map(s => { const e = Math.abs(s), y = 198.5 + UP - 3 * e - (B > 1 ? 5 : 9) * e ** 3 + (B > 1 ? 5 * e ** 6 : 0), x = 30 * B * s; return [x, y, k.faceZ(x, y) + 2.8 + OUT]; }), S.map(s => { const e = Math.abs(s); return [TALL * B * thick * key([[0, 3.6], [.28, 5.6], [.55, 5.1], [.8, 3.6], [1, .6]], e)[0], DEEP * key([[0, 3], [.28, 4.8], [.8, 3.4], [1, .6]], e)[0]]; }), { ...hair, borrow: b.jaw, noocc: b.jaw, A: [0, 1, 0], c: 6, c2: 4, uv: b.rows ? (u, v) => [.875 + .11 * Math.abs(2 * u - 1), .03 + .94 * Math.abs(2 * v - 1)] : (u, v) => [.1 + .8 * v, .15 + .5 * u] }); }
        for (let i = 0; i < (b.braids || 0); i++) { const x0 = b.braids > 1 ? (i ? 17 : -17) : 0, x1 = x0 * 1.15, y = 162 - drop, z = 76 + drop * .4, L = b.long || 26, at = t => [lerp(x0, x1, t), y - L * t, z + 3 * Math.sin(t * PI) - 3 * t], n = k.near ? 6 : 3;
            k.sweep('braid' + i, [...k.lin(n)].map(at), k.lin(n).map((t, j) => [lerp(8.6, 5.4, t) * (j % 2 ? 1.08 : .94), lerp(7, 5, t) * (j % 2 ? 1.05 : .95)]), { ...low, borrow: true, c: 7, c2: 5, uv: (u, v) => [.3 + .4 * u, .1 + .85 * v] });
            k.sweep('tassel' + i, [at(1), add(at(1), [0, -5, -1]), add(at(1), [0, -12, -2])], [[5, 4.6], [7, 6], [.6, .6]], { ...low, borrow: true, c: 6, c2: 4, uv: (u, v) => [.3 + .4 * u, .5 + .45 * v] });
            k.tube('beardring' + i, t => { const a = t * 2 * PI, q = at(.93); return [q[0] + 6.4 * Math.sin(a), q[1], q[2] + 6 * Math.cos(a)]; }, 3, k.near ? 10 : 6, { m: 4, closed: true, noocc: true, bone: low.bone, up: [.0001, 1, 0], wide: 1.3 }); }
    };
    // Curls all round, for those whose cards live from their bushy hair.
    W.curls = (k, w) => {
        const L = k.near ? [[96, 190, 14], [120, 185, 15], [146, 181, 15.5], [180, 179, 16], [108, 208, 14], [134, 203, 15], [164, 200, 15]] : k.far ? [] : [[100, 194, 18], [140, 188, 20]];
        for (const [i, [a, y, r]] of L.entries()) { const s = Math.sin(a * D), c = Math.cos(a * D), R = y > 196 ? 58 : 56; k.ball('lock' + i, [R * s, y, R * c - 1], [s, -.15, c], r, { chart: 'curl.' + w.locks, from: ['R', -15, 192, 1, 1], deep: .72, mirror: a < 180, big: true }); }
    };
    // Hair that flicks out at its ends, as the Vikings have it.
    W.flips = (k, w) => {
        const L = k.near ? [[88, 208, 1], [106, 196, 1.1], [126, 190, 1.1], [147, 186, 1], [169, 184, .9]] : k.far ? [] : [[98, 202, 1.4], [140, 190, 1.4]];
        for (const [i, [a, y, b]] of L.entries()) for (const m of [-1, 1]) { const s = Math.sin(a * D) * m, c = Math.cos(a * D), P = [[50, 8], [61, 1], [71, -6], [81, -6], [89, 1], [92, 6]];
            k.sweep('flick' + i + m, P.map(([r, h]) => [r * s, y + h * b, r * c - 1]), [[6, 9], [9, 13], [9, 12], [7.5, 9], [4, 5], [.4, .5]].map(r => r.map(x => x * b)), { chart: 'hair.' + w.locks, borrow: true, A: [0, 1, 0], c: 7, c2: 4, bone: 'head', uv: (u, v) => [.18 + .3 * ((i * .37) % 1) + .12 * Math.abs(2 * u - 1), .15 + .75 * v], src: () => ['R', -15, 192] }); }
    };
    // Discs of jade in the ears.
    W.plugs = (k, w) => k.ball('plug', [59, 199, 3], [1, 0, .25], 16.5, { chart: 'plug.jade', from: ['m.worker:L', 34, 191, 18, 19], deep: .5, mirror: true, big: true });
    // A crown of long feathers, each a leaf of its own, round the top of the head from ear to ear.
    W.plumes = (k, w) => { const T = k.near ? [0, .14, .42, .72, .92, 1] : k.far ? [0, .55, 1] : [0, .3, .75, 1], used = new Set();
        for (const [r, f] of w.plumes.entries()) if (!f.mid || !k.far) for (let i = 0; i < f.n; i++) { const e = f.n > 1 ? i / (f.n - 1) * 2 - 1 : 0, a0 = e * f.arc * D, chart = f.hue[i % f.hue.length], droop = f.droop || .18, L = f.long * (1 - .10 * (i % 2)), wide = t => f.wide * key([[0, .30], [.14, .62], [.42, .98], [.72, 1], [.92, .62], [1, .04]], t)[0];
            const at = t => { const a = a0 + Math.sign(e) * droop * .55 * t * t * Math.min(1, Math.abs(e) * 3), R = f.r + L * t; return [R * Math.sin(a), 224 + R * Math.cos(a) - droop * L * .42 * t * t, f.z - f.back * (1 + .8 * Math.abs(Math.sin(a0))) * L * t * (1 - .25 * t) - 5 * (i % 2)]; };
            k.sweep('plume' + r + '_' + i, T.map(at), T.map(t => [wide(t), t > .95 ? .3 : 2.4 * (1 - .4 * t)]), { chart, borrow: used.has(chart), w: 44, h: 120, k: 1.1, A: [Math.cos(a0), -Math.sin(a0), 0], c: 4, c2: 4, keep: true, bone: 'head', seat: chart === 'plume.green' ? 'seat' : 'own', uv: (u, v) => [.5 + .48 * Math.cos(u * 2 * PI), v], src: () => ['R', -15, 192] }); used.add(chart); } };
    // A tablet with a sign on it, before the brow or on the belt: its edges are its outermost painting, pulled back.
    W.slab = (k, name, chart, [x, y, z], [w, h, d], o = {}) => { const X = [-1, -1, 0, 1, 1], Y = [1, 1, 0, -1, -1];
        k.grid({ name, chart, w: 2 * w + 8, h: 2 * h + 8, k: 1.7, cols: 4, v: [0, .08, .5, .92, 1], keep: true, flip: false, bone: 'head', gate: 'none', seat: 'own', shine: .8, noocc: true, ...o, at: (u, j) => { const i = Math.round(u * 4), back = i % 4 === 0 || j % 4 === 0; return [x + w * X[i] * (back ? 1.03 : 1), y + h * Y[j] * (back ? 1.03 : 1), z - (o.lean || 0) * h * Y[j] - (back ? d : i === 2 && j === 2 ? -1.5 : 0)]; }, uv: (u, j) => [[.01, .08, .5, .92, .99][Math.round(u * 4)], [.01, .08, .5, .92, .99][j]], src: () => ['R', -15, 192] }); };
    W.plaque = (k, w) => { if (w.plaque === 'disc.sun') { k.ball('plaque', [0, 267, 69], [0, .3, 1], 25, { chart: w.plaque, from: ['m.plumed_archer:F', 0, 255, 24, 24], deep: .3, big: true, noocc: true }); k.tube('plaquerim', t => { const a = t * 2 * PI; return [25 * Math.sin(a), 266 + 24 * Math.cos(a), 68 - 7.5 * Math.cos(a)]; }, 3.6, k.near ? 16 : 9, { closed: true, m: 4, mid: [0, 267, 40] }); }
        else W.slab(k, 'plaque', w.plaque, [0, 276, 77], w.plaque === 'plaque.fret' ? [27, 20, 19] : [21, 27, 20], { lean: .32 }); };
    // The ends of a turban, knotted at the back.
    W.tied = (k, w) => { const o = { chart: w.tied, borrow: true, A: [1, 0, 0], bone: 'head', seat: 'auto', keep: true, src: () => ['R', -15, 192] };
        k.sweep('turbanknot', [[-24, 246, -61], [-21, 247, -70], [0, 246, -78], [21, 247, -70], [24, 246, -61]], [[3, 5], [15, 11], [19, 14], [15, 11], [3, 5]], { ...o, A: [0, 1, 0], c: 9, c2: 6, uv: (u, v) => [.1 + .2 * u, .3 + .4 * v] });
        k.sweep('turbanend', [[0, 244, -72], [0, 238, -82], [1, 218, -86], [1, 196, -82], [1, 194, -81]], [[8, 5], [13, 6], [18, 5], [22, 4], [20, 1]], { ...o, c: 8, c2: 5, uv: (u, v) => [.3 + .2 * Math.abs(2 * u - 1), .2 + .7 * v] }); };
    // A cord, red as on the cards, or whatever chart says.
    const CORD = { chart: 'cord.red', seat: 'seat', w: 90, h: 14, uv: (u, j) => [.04 + .92 * Math.abs(j / 6 % 2 - 1), u], gate: 'none', shine: 0, m: 5, noocc: true, src: () => ['R', -15, 192] };
    // Hair tied up on the crown, through the hat if he has one on.
    W.topknot = (k, w) => { const [c, a, r] = { mop: [[0, 296.5, -50.5], [0, .62, -.78], 25], hat: [[0, 316, -23], [0, .9, -.44], 21], pot: [[0, 303, -24], [0, .75, -.66], 20] }[w.topknot], n = norm(a), foot = add(c, n, -.55 * r), e = [1, 0, 0], f = norm(cross(n, e));
        k.ball('topknot', c, n, r, { chart: 'topknot', from: ['y.worker:B', 0, 283, 33, 25], deep: .95, big: true, round: true }); if (!k.far) k.tube('knotcord', t => { const b = t * 2 * PI; return [0, 1, 2].map(i => foot[i] + r * .84 * (e[i] * Math.sin(b) + f[i] * Math.cos(b))); }, 4, k.near ? 14 : 8, { ...CORD, closed: true, mid: foot, up: n }); };
    // A headband tied before the brow, its two ends standing up.
    W.browbow = (k, w) => { const o = { chart: w.brow.chart, borrow: true, bone: 'head', seat: 'auto', keep: true, c: 8, c2: 5, uv: (u, v) => [.1 + .1 * v, .1 + .8 * Math.abs(2 * u - 1)], src: () => ['R', -15, 192] };
        k.sweep('bowknot', [[-10, 262, 70], [-8, 262, 75.5], [0, 262, 81.5], [8, 262, 75.5], [10, 262, 70]], [[3, 3], [9, 7], [11, 8], [9, 7], [3, 3]], { ...o, A: [0, 1, 0] });
        for (const s of [-1, 1]) k.sweep('bowend' + s, [[4 * s, 263, 76.5], [15 * s, 269, 74.5], [27 * s, 277, 66.5], [33 * s, 280, 61.5]], [[4, 3], [8, 4], [10, 4], [3, 1]], { ...o, A: [-.4 * s, 1, 0] }); };
    W.hats = (k, w) => { if (w.topknot) W.topknot(k, w); if (w.brow?.bow) W.browbow(k, w); if (w.plugs) W.plugs(k, w); if (w.plumes) W.plumes(k, w); if (w.plaque) W.plaque(k, w); if (w.tied) W.tied(k, w); if (w.flips && w.hair) W.flips(k, w); if (w.curls && w.hair) W.curls(k, w); if (w.hat) HATS[w.hat.form](k, w.hat, w); };
    const HATS = P.HATS = {};
    // The head of a jaguar over his own: the pelt down to the nape, the muzzle above his brow, its fangs beside his face.
    HATS.jaguar = k => {
        const T = k.near ? [[0, .93, 0], [.05, 1.02, 1], [.25, 1.05, 0], [.48, 1.0, 0], [.68, .84, 0], [.85, .58, 0], [.96, .27, 0], [1, .01, 0]] : [[0, .93], [.05, 1.02], [.4, 1.03], [.72, .8], [.93, .37], [1, .01]], n = T.length, low = a => key([[0, 250], [28, 247], [46, 232], [62, 206], [84, 194], [130, 184], [180, 178]], Math.abs(a) / D)[0];
        k.grid({ name: 'pelthood', chart: 'pelt.hood', w: 400, h: 130, k: 1, cols: k.N(24, 14), v: k.vs(T.map(t => [t[0] * 105, t[1] * 60])), closed: true, flip: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => { const a = (u * 2 - 1) * PI, [t, f] = T[j], c = Math.cos(a), tuft = j === 0 || j === 1 ? (Math.round(u * 24) % 2 ? 2.5 : -2.5) * smooth(.4 - c) : 0; return [82 * f * Math.sin(a), lerp(low(a), 322, t) - tuft, (c > 0 ? 77 : 84) * f * c - 5]; } });
        k.sweep('snout', [[0, 278, 46], [0, 279, 62], [0, 278, 82], [0, 276, 96], [0, 274, 100]], [[40, 25], [41, 25], [37, 22], [27, 16], [2, 1]], { chart: 'snout', w: 130, h: 56, k: 1.2, A: [1, 0, 0], c: 12, c2: 7, keep: true, bone: 'head', src: () => ['R', -15, 192] });
        k.ball('jagnose', [0, 287, 96], [0, .35, 1], 13, { chart: 'jag.nose', from: ['m.jaguar_warrior:F', 0, 298, 16, 8], deep: .6, oval: .7, big: true, noocc: true });
        for (const s of [-1, 1]) { k.ball('jageye' + s, [35.5 * s, 301, 60.5], [.35 * s, .25, 1], 11, { chart: 'jag.eye', from: ['m.jaguar_warrior:F', 47, 300, 9, 9], deep: .55, big: true, noocc: true });
            k.sweep('fang' + s, [[29 * s, 264, 84], [30 * s, 258, 86], [30 * s, 246, 86], [29 * s, 234, 84]], [[8, 7], [8.4, 7.4], [5.6, 5], [.4, .4]], { chart: 'fang', borrow: s > 0, w: 30, h: 40, k: 1.2, c: 7, c2: 5, keep: true, bone: 'head', src: () => ['R', -15, 192] }); }
        k.ball('jagear', [56, 312, -4], [.35, .3, 1], 21, { chart: 'jag.ear', from: ['m.jaguar_warrior:F', 67, 300, 18, 18], deep: .55, mirror: true, big: true }); };

    // A hat turned about its axis, wide of the head: rows [how far up from the rim, how wide there], and inside it is dark.
    const wideHat = (k, chart, { rim, lean, z, h, r, rows, cuts }) => { const R = k.near ? rows : rows.filter((q, i, L) => i % 2 === 0 || i === L.length - 1), at = (a, t, f) => { const q = r * f * Math.cos(a); return [r * f * Math.sin(a), rim + lean * q + h * t, q + z - 6 * t]; }, A = u => (u * 2 - 1) * PI;
        k.grid({ name: 'widehat', chart, w: 460, h: 110, k: 1, cols: k.N(26, 14), v: k.vs(R.map(q => [q[0] * h, q[1] * r])), closed: true, bone: 'head', gate: 'none', seat: 'auto', at: (u, j) => at(A(u), R[j][0], R[j][1]) });
        k.grid({ name: 'hatin', chart: 'inside', w: 40, h: 12, cols: k.N(20, 12), v: [0, 1], keep: true, closed: true, noocc: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => at(A(u), j ? (k.near ? .62 : k.far ? .47 : .56) : .01, j ? .02 : .985), uv: u => [u, .5], src: () => ['R', -15, 192] });
        return at; };
    const CONE = [[1, .01], [.95, .14], [.80, .36], [.58, .60], [.34, .81], [.13, .95], [0, 1]];
    HATS.straw = k => { const o = { rim: 243, lean: .33, z: -6, h: 72, r: 101, rows: CONE }, at = wideHat(k, 'hat.straw', o); k.tube('hatrim', t => at(t * 2 * PI, 0, 1), 4.6, k.N(26, 14), { ...CORD, chart: 'hat.rim', closed: true, mid: [0, 260, 0] }); };
    HATS.jingasa = k => { const at = wideHat(k, 'hat.black', { rim: 236, lean: .27, z: -5, h: 74, r: 90, rows: [[1, .01], [.97, .18], [.86, .42], [.66, .66], [.40, .85], [.16, .96], [0, 1]] });
        k.tube('hatrim', t => at(t * 2 * PI, 0, 1.01), 5.6, k.N(26, 14), { ...CORD, closed: true, mid: [0, 260, 0] }); k.ball('hatdisc', at(0, .62, k.far ? .64 : .705), [0, .72, .7], 17, { chart: 'disc.gold', from: ['y.crossbowman:F', 0, 270, 18, 16], deep: .3, big: true, noocc: true });
        for (const s of [-1, 1]) k.ball('hatknot' + s, at(s * 88 * D, .02, 1.03), [s, .2, 0], 9.5, { chart: 'cord.knot', seat: 'seat', from: ['y.warrior:L', 30, 238, 9, 9], big: true, noocc: true }); };
    // The tall cap of a priest, with two red cords round it that are tied behind.
    HATS.eboshi = k => { const low = a => key([[0, 247], [40, 242], [75, 234], [100, 216], [125, 199], [180, 190]], Math.abs(a) / D)[0], R = [[1, .01, -8], [.98, 16, -8], [.90, 27, -7], [.70, 40, -5], [.45, 52, -4], [.22, 62, -4], [.06, 68, -4], [0, 69, -4]], at = (a, t, r, z) => [r * Math.sin(a), lerp(low(a), 352, t), r * Math.cos(a) * (Math.cos(a) > 0 ? .97 : 1.05) + z], A = u => (u * 2 - 1) * PI;
        k.grid({ name: 'eboshi', chart: 'hat.black', w: 460, h: 110, k: 1, cols: k.N(22, 12), v: k.vs(R.map(r => [r[0] * 120, r[1]])), closed: true, bone: 'head', gate: 'none', seat: 'own', at: (u, j) => at(A(u), ...R[j]) });
        for (const [i, y] of [[0, 262], [1, 274]].entries()) k.tube('eboshicord' + i, t => { const a = A(t), Y = y[1] - 9 * Math.cos(a) * -1 - 4, T = (Y - low(a)) / (352 - low(a)), r = key(R.map(q => q.slice(0, 2)).reverse(), T)[0]; return [(r + 1.5) * Math.sin(a), Y, (r + 1.5) * Math.cos(a) * (Math.cos(a) > 0 ? .97 : 1.05) - 4]; }, 3.8, k.N(22, 12), { ...CORD, closed: true, mid: [0, 260, 0] });
        const o = { ...CORD, uv: (u, j) => [.1 + .1 * j, u] }; for (const s of [-1, 1]) { k.tube('eboshiloop' + s, t => { const a = t * 2 * PI; return [s * (13 - 12 * Math.cos(a)), 254 + 8 * Math.sin(a), -69 - 3 * Math.sin(a / 2)]; }, 3.4, 8, { ...o, mid: [0, 254, 0] }); k.tube('eboshiend' + s, t => [s * (2 + 12 * t), 252 - 40 * t, -70 - 8 * Math.sin(t * PI * .8)], 3.6, 5, { ...o, mid: [0, 254, 0] }); } };
    // A flat thing anywhere: middle c, half as wide along e, half as high along f, and as thick as d.
    const plate = (k, name, chart, c, e, f, [w, h, d], o = {}) => { const n = norm(cross(e, f)), X = [-1, -1, 0, 1, 1], Y = [1, 1, 0, -1, -1];
        for (const back of [0, 1]) k.grid({ name: name + (back ? 'back' : ''), chart, borrow: !!back, w: 2 * w + 6, h: 2 * h + 6, k: 1.5, cols: 4, v: [0, .08, .5, .92, 1], keep: true, flip: !!back, bone: 'head', gate: 'none', seat: 'auto', shine: .4, noocc: true, ...o, ...(back ? { borrow: true } : {}), at: (u, j) => { const i = Math.round(u * 4), edge = i % 4 === 0 || j % 4 === 0, q = edge ? 0 : (back ? -1 : 1) * d; return [0, 1, 2].map(m => c[m] + e[m] * w * X[i] * (edge ? 1.05 : 1) + f[m] * h * Y[j] * (edge ? 1.05 : 1) + n[m] * q); }, uv: (u, j) => [[.01, .08, .5, .92, .99][Math.round(u * 4)], [.01, .08, .5, .92, .99][j]], src: () => ['R', -15, 192] }); };
    // The helmet of the samurai: a peak over the brow, a laced guard round the neck in three steps, two flaps
    // turned out beside the face, and on the brow a crescent of gilt horns or a rising sun.
    const kabuto = (k, h, foot, R) => { const { near, N } = k, gold = { chart: 'gold', borrow: true, keep: true, c: 5, c2: 4, bone: 'head', shine: 1, uv: (u, v) => [.05 + .9 * v, u], src: () => ['R', -15, 192] };
        const peak = (a, t) => { const r = R + 1 + 17 * t * Math.cos(a / 72 / D * PI / 2) ** .6; return [r * Math.sin(a), foot(a) + 3 - 8 * t, r * Math.cos(a)]; }, B = u => (u * 2 - 1) * 70 * D;
        k.grid({ name: 'peak', chart: h.bowl, borrow: true, w: 10, h: 10, cols: N(12, 7), v: [0, .5, 1], keep: true, bone: 'head', gate: 'none', seat: 'auto', shine: .4, at: (u, j) => { const p = peak(B(u), j ? 1 : 0); return j === 2 ? peak(B(u), 0).map((x, i) => x - (i === 1 ? 6 : 0)) : p; }, uv: (u, j) => [.1 + .3 * u, .6 + .1 * j] });
        k.tube('peakrim', t => peak(B(t), 1), 3.4, N(12, 7), { m: 4 });
        const lo = a => key([[66, 212], [78, 200], [105, 188], [140, 181], [180, 178]], 180 - Math.abs(180 - a))[0], out = a => key([[66, 10], [82, 26], [110, 35], [180, 34]], 180 - Math.abs(180 - a))[0], A = u => lerp(66, 294, u), T = near ? [[0, 0], [.33, 4], [.34, 0], [.66, 4], [.67, 0], [1, 3]] : [[0, 0], [.5, 2], [1, 3]];
        const pt = (a, t, e = 0) => { const w = a * D, r = R - 1 + out(a) * t ** .9 + e; return [r * Math.sin(w), lerp(foot(w) + 2, lo(a), t), r * Math.cos(w)]; }, m = N(22, 12);
        k.grid({ name: 'shikoro', chart: h.laced, w: 340, h: 74, k: 1.1, cols: m, v: T.map(t => t[0]), keep: true, bone: 'head', gate: 'none', seat: 'auto', shine: .3, at: (u, j) => pt(A(u), T[j][0], T[j][1]) });
        k.grid({ name: 'guardin', chart: 'inside', w: 40, h: 12, cols: m, v: [0, 1], keep: true, flip: true, bone: 'head', gate: 'none', seat: 'own', noocc: true, at: (u, j) => pt(A(u), j, j ? -1 : -3), uv: (u, j) => [u, .5], src: () => ['R', -15, 192] });
        k.tube('guardrim', t => { const i = Math.round(t * m); return i === 0 || i === m ? pt(A(t), .06, 1) : pt(A((i - 1) / (m - 2)), 1, 2); }, 3.8, m, { m: 4, mid: [0, 200, 0] });
        if (h.flaps) for (const s of [-1, 1]) plate(k, 'flap' + s, h.flaps, [76 * s, 243, 20], norm([.84, 0, -.54 * s]), norm([-.24 * s, 1, .06]), [20, 23, 3.4], { borrow: s > 0 });
        const front = R + 5;
        if (h.crest) k.sweep('crestfoot', [[0, 251, R - 6], [0, 256, R - 1], [0, 270, front + 2], [0, 282, front + (h.crest === 'sun' ? 15 : 14)]], [[6, 3], [6, 3], [5, 3], [4, 2]], { ...gold, A: [1, 0, 0], c: 5 });
        if (h.crest === 'horns') { const n = near ? 12 : 6, C = t => { const a = lerp(-112, 112, t) * D, r = 52; return [r * Math.sin(a), 322 - r * Math.cos(a), front + 6 - .22 * (52 - r * Math.cos(a))]; };
            k.sweep('crescent', k.lin(n).map(C), k.lin(n).map(t => [key([[0, .5], [.2, 3], [.5, 4], [.8, 3], [1, .5]], t)[0], key([[0, .5], [.12, 6], [.32, 13], [.5, 12], [.68, 13], [.88, 6], [1, .5]], t)[0]]), { ...gold, A: [0, 0, 1], c: 6 }); k.ball('crestmum', [0, 280, front + 10], [0, .12, 1], 18, { chart: 'mum', from: ['y.samurai:F', 0, 290, 19, 19], deep: .35, big: true, noocc: true }); }
        if (h.crest === 'sun') { k.ball('crestsun', [0, 284, front + 7], [0, .15, 1], 21, { chart: 'crest.sun', from: ['y.champion:F', 0, 272, 19, 19], deep: .5, big: true, noocc: true });
            for (let i = 0; i < 11; i++) { const a = lerp(-104, 104, i / 10) * D, d = [Math.sin(a), Math.cos(a), -.18], p = r => [r * d[0], 284 + r * d[1], front + 3 + r * d[2]], L = i % 2 ? 46 : 53; k.sweep('sunray' + i, [p(17), p(20), p(L), p(L + 1.5)], [[4, 3], [4.4, 3.4], [6.6, 3.4], [4, 1]], { ...gold, c: 4, A: [d[1], -d[0], 0] }); } } };
    // Hats with a band all round. The rows: how high, from the band to the top, and how wide there.
    const FORMS = {
        felt: { R: 65, band: 24, top: 315, back: 6, rows: [[1, .01], [.97, .25], [.88, .50], [.73, .74], [.50, .94], [.24, 1.03], [0, 1]] },
        tall: { R: 65, band: 26, top: 326, back: 5, rows: [[1, .01], [.97, .22], [.90, .48], [.77, .74], [.55, .93], [.25, 1.02], [0, 1]] },
        cone: { R: 61, band: 26, top: 334, back: 3, knob: 10, rows: [[1, .05], [.84, .20], [.60, .48], [.35, .75], [.15, .92], [0, 1]] },
        iron: { R: 61, band: 20, top: 303, back: 2, knob: 11, rows: [[1, .05], [.95, .28], [.80, .58], [.55, .84], [.25, .98], [0, 1]] },
        crown: { R: 59, band: 23, top: 316, back: 3, flat: .24, rows: [[1, 1.22], [.96, 1.21], [.5, 1.07], [0, 1]] } };
    // the Vikings' stocking cap; its tip falls to one side (below)
    FORMS.sock = { R: 66, band: 21, top: 306, back: 10, tip: true, rows: [[1, .01], [.97, .25], [.88, .52], [.73, .76], [.50, .95], [.24, 1.05], [0, 1.02]] };
    FORMS.kabuto = { R: 62, band: 11, top: 304, back: 4, knob: 6.5, rows: FORMS.iron.rows }; FORMS.pot = { R: 63, band: 17, top: 300, back: 5, rows: FORMS.felt.rows };
    P.FORMS = FORMS;
    W.dome = (k, h) => {
        const F = FORMS[h.dome], R = F.R, B = h.high || F.band, foot = a => k.RIM(R * Math.cos(a)), rows = k.near ? F.rows : F.rows.filter((r, i, L) => i % 2 === 0 || i === L.length - 1), A = u => (u * 2 - 1) * PI;
        const at = (a, t, f) => { const z = R * f * Math.cos(a); return [R * f * Math.sin(a), lerp(foot(a) + B, F.top + (F.flat || 0) * z, t), z - F.back * t]; };
        k.grid({ name: 'crown', chart: h.bowl, w: 330, h: 84, k: 1, cols: k.N(22, 12), v: k.vs(rows.map(r => [r[0] * (F.top - 245), R * r[1]])), closed: true, bone: 'head', gate: 'none', seat: 'auto', shine: h.shine || 0, at: (u, j) => at(A(u), rows[j][0], rows[j][1]) });
        if (F.flat) k.grid({ name: 'lid', chart: h.lid, w: 90, h: 90, k: 1, cols: k.N(22, 12), v: k.lin(k.near ? 3 : 2), keep: true, closed: true, flip: true, bone: 'head', gate: 'none', seat: 'auto', noocc: true, at: (u, j) => { const t = 1 - j / (k.near ? 3 : 2), p = at(A(u), 1, 1.22 * Math.max(t, .02)); return [p[0], p[1] - 7 * smooth((1 - t) * 3), p[2]]; }, uv: (u, j) => { const t = 1 - j / (k.near ? 3 : 2); return [.5 + .49 * t * Math.sin(A(u)), .5 - .49 * t * Math.cos(A(u))]; } });
        // of cloth it is rolled up, without any metal
        if (h.roll) { const Q = k.near ? [[0, -.5], [.12, .75], [.5, 1], [.88, .75], [1, -.4]] : [[0, 0], [.5, 1], [1, -.3]], e = h.roll; k.grid({ name: 'band', chart: h.band, w: 390, h: 32, k: 1, cols: k.N(22, 12), v: k.vs(Q.map(q => [q[0] * (B + e), q[1] * e])), closed: true, flip: true, bone: 'head', gate: 'none', seat: 'auto', at: (u, j) => { const a = A(u), r = R + Q[j][1] * e; return [r * Math.sin(a), foot(a) - e * .4 + Q[j][0] * (B + e * .5), r * Math.cos(a)]; } }); }
        if (F.tip) { const T = [[4, 290, -14], [26, 307, -20], [51, 306, -24], [71, 291, -24], [81, 270, -22], [83, 254, -20], [82, 249, -19]]; k.sweep('socktip', T, [[24, 24], [27, 26], [23, 22], [18.5, 18], [15, 14.5], [9, 9], [.5, .5]], { chart: h.bowl, borrow: true, A: [0, 0, 1], bone: 'head', seat: 'auto', c: 10, c2: 6, uv: (u, v) => [.55 + .22 * Math.abs(2 * u - 1), .25 + .6 * v], src: () => ['R', -15, 192] }); }
        if (h.nose) k.sweep('noseguard', [[0, foot(0) + B, R + 2], [0, foot(0) + B - 2, R + 5], [0, foot(0), R + 7], [0, 228, R + 9], [0, 217, R + 10], [0, 215.5, R + 9.5]], [[6, 1], [8, 3], [7, 3.2], [6.6, 3.2], [7.6, 3], [6, .6]], { chart: h.nose, w: 34, h: 60, k: 1.2, A: [1, 0, 0], c: 6, c2: 4, keep: true, bone: 'head', shine: .8, src: () => ['R', -15, 192] });
        if (h.horns) for (const s of [-1, 1]) { const H = [[52, 262, -3], [68, 264, -3], [86, 271, -3], [99, 287, -2], [104, 306, 0], [100, 325, 2], [96, 333, 3]];
            k.sweep('horn' + s, H.map(p => [p[0] * s, p[1], p[2]]), [[18, 18], [17, 17], [15.5, 15.5], [13, 13], [9.5, 9.5], [5, 5], [.5, .5]], { chart: 'horn', w: 60, h: 96, k: 1.1, borrow: s > 0, A: [0, 0, 1], c: 10, c2: 6, keep: true, bone: 'head', src: () => ['R', -15, 192] });
            for (const [x, r] of [[60, 19], [71, 18]]) k.tube('horncup' + s + x, t => { const a = t * 2 * PI, y = lerp(263, 265.5, (x - 60) / 11); return [s * (x - .22 * r * Math.cos(a)), y + r * Math.cos(a), -3 + r * Math.sin(a)]; }, 3.6, k.near ? 14 : 8, { closed: true, m: 4, up: [1, .001, 0] }); }
        if (!h.roll) k.grid({ name: 'band', chart: h.band, w: 390, h: 26, k: 1.1, cols: k.N(22, 12), v: [0, 1], closed: true, bone: 'head', gate: 'none', seat: 'auto', shine: .6, at: (u, j) => { const a = A(u), r = R + (j ? 1 : 2.5); return [r * Math.sin(a), foot(a) + (j ? 0 : B), r * Math.cos(a)]; } });
        if (!h.roll) for (const [n, e] of [['rim', 0], ['brow', 1]]) k.tube(n, t => { const a = A(t), r = R + 1.5; return [r * Math.sin(a), foot(a) + e * B, r * Math.cos(a)]; }, e ? 3.6 : 4.2, k.N(22, 12), { closed: true, m: 4 });
        if (h.disc) k.ball('medallion', [0, foot(0) + B * .62, R + 2], [0, .1, 1], h.disc.r || 13.5, { chart: h.disc.chart || 'rosette', from: h.disc.from || W.ROSETTE, deep: .4, big: true, noocc: true });
        if (h.laced) kabuto(k, h, foot, R);
        const knob = h.knob ?? F.knob; if (knob) { k.ball('knob', [0, F.top - (k.near ? 0 : 1.5), -F.back], [0, 1, 0], knob, { deep: .9, big: true }); if (k.near) k.tube('collarknob', t => { const a = t * 2 * PI; return [knob * Math.sin(a), F.top - 3, knob * Math.cos(a) - F.back]; }, 2.8, 10, { closed: true, m: 4 }); }
    };
    W.ROSETTE = ['p.elite_archer:F', 1, 288, 13, 13];

    // ---------- on the body ----------
    W.trims = (k, w) => { if (w.mantle) W.mantle(k, w.mantle, w.mount); if (w.knot) W.knot(k, w.knot); if (w.beads) W.beads(k, w.beads); if (w.boss) W.slab(k, 'beltplate', w.boss, [0, 84, 77], [w.boss === 'plaque.belt' ? 24 : 18, 17, 9], { bone: 'body' }); if (w.bags) W.bags(k); if (w.sode) W.sode(k, w.sode); };
    // The laced plates on the shoulders of a samurai. They go with his arms (figureshapes.js has the arm they lie on).
    W.sode = (k, chart) => { const A = [-61, 149, 6], d = norm([-29, -52, 3]), e = [d[1], -d[0], 0].map((x, i, v) => x / Math.hypot(...v)), R = k.near ? [[-4, 24], [2, 33], [14, 38], [15, 36], [27, 41], [28, 39], [40, 44], [40, 38]] : [[-4, 24], [2, 33], [20, 39], [40, 44], [40, 38]];
        for (const back of [0, 1]) k.grid({ name: back ? 'sodein' : 'sode', chart: back ? 'inside' : chart, w: 130, h: 62, k: 1.3, cols: k.N(10, 6), v: k.vs(R), keep: true, flip: !back, mirror: true, noocc: !!back, bone: 'armR', gate: 'none', seat: back ? 'own' : 'auto', shine: .3, at: (u, j) => { const a = lerp(4, 176, u) * D, [s, r] = R[j]; return [0, 1, 2].map(i => A[i] + d[i] * s + (r - back * 2.5) * (e[i] * Math.sin(a) + (i === 2 ? 1 : 0) * Math.cos(a))); }, ...(back ? { uv: u => [u, .5], src: () => ['R', -15, 192] } : {}) }); };
    // Strings of jade beads. Each: how far from his middle, how high at the sides, how thick a bead is.
    W.beads = (k, L) => { for (const [i, [r, y, b]] of L.entries()) { const m = k.near ? 3 * Math.round(r * 5.1 / b / 2) : 14; k.tube('beads' + i, t => { const a = t * 2 * PI, c = Math.cos(a); return [r * Math.sin(a), y - (c > 0 ? 15 : 9) * c * c, (c > 0 ? 1.06 : .98) * r * c]; }, b, m, { chart: 'jade', w: 90, h: 26, gate: 'none', shine: 1, bone: 'body', closed: true, m: 6, mid: [0, y, 0], r: t => k.near ? (Math.round(t * m) % 3 ? 1 : .55) : .9, src: () => ['R', -15, 192] }); } };
    // The knot of a sash, a little to his left, and its two ends.
    W.knot = (k, chart) => { const o = { chart, borrow: true, bone: 'body', seat: 'auto', keep: true, src: () => ['R', -15, 192] }, X = 22, Z = 66; k.sweep('sashknot', [[X - 11, 83, Z - 2], [X - 9, 83, Z + 2], [X, 83, Z + 5], [X + 9, 83, Z + 2], [X + 11, 83, Z - 2]], [[2, 3], [9, 6], [11, 7.5], [9, 6], [2, 3]], { ...o, A: [0, 1, 0], c: 8, c2: 5, uv: (u, v) => [.1 + .1 * v, .1 + .8 * Math.abs(2 * u - 1)] });
        for (const [i, [x, y]] of [[X - 7, 46], [X + 8, 52]].entries()) k.sweep('sashend' + i, [[X, 82, Z + 1], [lerp(X, x, .4), 74, Z + 5], [x, 60, Z + 7.5], [x, y, Z + 9], [x, y - 1, Z + 8]], [[4, 3], [6.5, 3], [8.5, 2.8], [9, 2.6], [8, .6]], { ...o, A: [1, 0, 0], c: 6, c2: 4, uv: (u, v) => [.3 + .1 * v, .1 + .8 * Math.abs(2 * u - 1)] }); };
    // What a scout has with him: a satchel on one side, a gourd of water on the other.
    W.bags = k => { W.slab(k, 'satchel', 'satchel', [-45, 82, 64], [21, 21, 20], { bone: 'body', rigid: [-45, 82, 50], shine: .5 });
        const [x, z] = [45, 58], rigid = [x, 82, z]; k.sweep('gourd', [[60, .5], [61, 9], [68, 18], [78, 21.5], [88, 19], [96, 10], [99, 7], [103, 10.5], [107, 9.5], [108, .5]].map(r => [x, r[0], z]), [.5, 9, 18, 21.5, 19, 10, 7, 10.5, 9.5, .5], { chart: 'gourd', w: 120, h: 62, k: 1.1, c: 11, c2: 7, keep: true, bone: 'body', rigid, src: () => ['R', -15, 192] }); };
    // A fur about the shoulders, longest behind, ending in tufts; or a short cape of cloth or feathers. back, side,
    // front: how far down it goes; open: how far it stands open before his chest; out: how far the badge stands off his back on it.
    W.mantle = (k, spec, rides) => { const { chart, back = 121, side = 139, front = 151, open: gap = 1, wide: W0 = 1, tuft: tufts } = typeof spec === 'string' ? { chart: spec, tuft: 5 } : spec;
        const R = k.near ? [[0, 40], [.06, 54], [.22, 69], [.48, 80], [.78, 87], [1, 87], [1.02, 80], [.95, 70]] : [[0, 40], [.22, 69], [.6, 83], [1, 87], [.95, 70]], n = R.length - 1;
        k.grid({ name: 'mantle', chart, noocc: true, w: 420, h: 72, k: 1, cols: k.N(33, 14), v: k.vs(R.map(r => [r[0] * 46, r[1]])), closed: true, flip: false, bone: 'body', gate: 'none', seat: 'own', at: (u, j) => { const a = (u * 2 - 1) * PI, c = Math.cos(a), s2 = Math.sin(a) ** 2, [t, r] = R[j], open = gap * key([[0, 1], [22, .95], [44, .35], [62, 0]], Math.abs(a) / D)[0], top = 173 - 3 * s2 - 17 * open, low = c > 0 ? lerp(front, side, s2) + 5 * open : lerp(back, side, s2), tuft = k.near && tufts && j > 2 && j < n ? (j === n - 1 || j === n - 2 ? tufts : 1.5) * (Math.round(u * 33) % 2 ? 1 : -.6) : 0, wide = r * lerp(1, W0, t) * (1 - .10 * Math.max(0, c) * t - .24 * open - .02 * Math.max(0, -c)); const over = tufts === 5 ? (rides ? 1.4 : 1) * s2 * key([[0, 0], [.22, 5], [.6, 9], [1, 6]], t)[0] : 0; return [(wide * 1.02 + over * .35) * Math.sin(a), lerp(top, low, t) - tuft + over, wide * .93 * c - 1]; } });      // over: a fur lies on the round of the shoulders
    };
    // What the card's round shields look like from their side: the middle of the boss, the disc, the rim's outer edge (middle, half width, half height, how far its top leans over).
    // The disc lies deeper than the rim, so on the card its middle is further to the left: each is measured by itself, or the picture on it loses its left edge.
    W.ROUNDS = { 'round.star': ['g.warrior:L', [-6, 102], [-1.8, 101.5, 44, 49.5, 2], [1, 101, 53, 58, 2]], 'round.lion': ['g.champion:L', [-14, 92], [-7.5, 91, 40, 51.5, 2], [-3, 91.5, 50.5, 62.5, 2], true],
        'round.rosette': ['p.warrior:L', [-44.7, 85.5], [-31.5, 83.5, 28, 46, 1.5], [-28, 83.5, 38, 56.5, 2], false, [.80, 1.10]], 'round.knot': ['v.warrior:L', [-5.2, 104], [3.8, 99.5, 37.9, 52.3], [7.3, 99.5, 50, 65]], 'round.raven': ['v.champion:L', [7.3, 98], [7.3, 98, 45, 61.5, 2.5], [11, 98, 55.5, 71.5, 2.5], true], 'round.griffin': ['p.champion:L', [-37.9, 89.8], [-37.9, 89.8, 33.5, 64.5, .8], [-35.3, 90, 43.7, 76.5, 0], true, [.80, 1.18]],
        'round.temple': ['m.warrior:L', [-15.5, 87.8], [-15.5, 87.8, 29.2, 40, 4], [-14.5, 88, 41, 51.5, 3], true, [.84, 1.08]], 'round.face': ['m.champion:L', [-2.2, 100.6], [-2.2, 100.6, 36.8, 53.6, 5.5], [1, 99.5, 46, 61.5, 6], true, [.84, 1.16]], 'round.step': ['m.jaguar_warrior:L', [-20, 98.3], [-20, 98.3, 29.8, 48.5, 4.5], [-14.5, 96, 42, 62, 4], true, [.84, 1.16]],
        'round.petals': ['y.warrior:L', [-11.7, 93.3], [-5.6, 93.2, 34, 45, 3.2], [-3, 92.5, 41.8, 53.2, 3], false, [.86, 1.10]], 'round.blossom': ['y.champion:L', [-11, 97], [-11, 97, 33.5, 44.5, 4.5], [-7, 97, 41.5, 52.5, 3], true, [.90, 1.12]] };
    // Quivers on the card's back: the axis from foot to mouth, and half how wide the mouth is.
    W.QUIVERS = { 'quiver.meander': ['g.crossbowman:B', [38, 85], [70, 165], 23, 'plain'], 'quiver.sun': ['g.elite_archer:B', [-45, 97], [-72, 200], 28], 'quiver.rosette': ['p.archer:B', [-13, 60], [13, 145], 22, 'plain'], 'quiver.laced': ['v.crossbowman:B', [30, 80], [62, 150], 23, 'plain'], 'quiver.knot': ['v.elite_archer:B', [8, 112], [55, 207], 24], 'quiver.griffin': ['p.elite_archer:B', [-22, 118], [-66, 198], 27],
        'quiver.cross': ['m.archer:B', [-20, 92], [15, 162], 21, 'plain'], 'quiver.fret': ['m.elite_archer:B', [-38, 100], [-62, 188], 27], 'quiver.sign': ['m.plumed_archer:B', [-15, 85], [-58, 160], 25, 'plain'],
        'quiver.hide': ['y.archer:B', [0, 68], [-27, 143], 23, 'plain'], 'quiver.mum': ['y.elite_archer:B', [-17, 98], [-57, 192], 27] };

    // ---------- in the hands ----------
    // An axe for war. bone: 'held' in the right hand, 'sheaf' in the left.
    const waraxe = (k, X, Z, y0, y1, big, bone) => { const { sweep, near } = k, y = y1 - 17 * big;
        sweep('haft' + bone, [y0, y0 + 2, (y0 + y1) / 2, y1 - 2, y1].map(h => [X, h, Z]), [2, 6.4, 6.4, 6.2, 2], { chart: 'haft', borrow: bone === 'sheaf', w: 30, h: 110, c: 7, c2: 4, keep: true, bone, src: along('worker:R', [13, 92], [60, 71], 8) });
        k.box('axehead' + bone, [-12, -9, 8, 22, 40, 50, 52].map(z => [X, y - .10 * z * big, Z + z * big]), [[9, 7], [11, 9], [11.5, 9], [15, 7], [28, 4.6], [35, 1.6], [34, .4]].map(r => [r[0] * big, r[1]]), [0, 1, 0], { chart: 'axehead.rune', borrow: bone === 'sheaf', w: 150, h: 80, k: 1.2, bone, shine: 1, src: () => ['R', -15, 192] }); };
    // A blade of wood set with teeth of obsidian on both edges.
    const macuahuitl = (k, X, Z, haft) => { const { sweep, near } = k; haft(76, 122, 6.8);
        k.box('paddle', [[X, 112, Z], [X, 116, Z], [X, 204, Z], [X, 209, Z]], [[6.5, 6], [9.5, 7.2], [12, 7.2], [10, 5.6]], [0, 0, 1], { chart: 'paddle', w: 90, h: 110, k: 1.1, bone: 'held', src: () => ['R', -15, 192] });
        const n = near ? 12 : 6; for (const s of [-1, 1]) sweep('teeth' + s, k.lin(n).map(t => [X, lerp(121, 205, t), Z + s * (9 + 2.5 * t)]), k.lin(n).map((t, i) => [i === 0 || i === n ? 3 : i % 2 ? 15 : 7, i % 2 ? 5.6 : 5]), { chart: 'obsidian', borrow: s > 0, w: 40, h: 90, k: 1, A: [0, 0, 1], c: 4, c2: 4, keep: true, bone: 'held', shine: .7, src: () => ['R', -15, 192] });
        k.ball('pommel', [X, 76, Z], [0, -1, 0], 8.5, { bone: 'held', chart: 'peg', from: ['m.warrior:L', -40, 60, 8, 8], big: true, noocc: true }); };
    W.arms = (k, w, { X, Z, haft }) => {
        if (w.held === 'macuahuitl') macuahuitl(k, X, Z, haft);
        // the sword of a samurai: long, one edge, its back bent a little, and a hilt for two hands
        if (w.held === 'katana') { const C = [[127, 3.4, 8], [131, 3.6, 8.6], [156, 3.4, 8.6], [184, 3.2, 8.4], [211, 3, 8], [229, 2.6, 6.8], [240, .4, .6]], bend = y => 18 * ((y - 127) / 113) ** 2;
            k.sweep('katana', C.map(c => [X, c[0], Z - bend(c[0]) + 3]), C.map(c => [c[1], c[2]]), { chart: 'blade', w: 30, h: 72, k: 1.2, c: 4, c2: 4, keep: true, shine: 1, bone: 'held', A: [1, 0, 0], src: along('warrior:F', [-89, 62.5], [-117.2, 6.5], [[0, 8.8], [.1, 9.8], [.66, 10.2], [.93, 2.6], [1, .2]]) });
            k.sweep('tsuka', [48, 50, 88, 122, 124].map(y => [X, y, Z]), [2, 6.4, 6, 6.6, 2], { chart: 'haft', w: 30, h: 110, c: 7, c2: 4, keep: true, bone: 'held', src: along('worker:R', [13, 92], [60, 71], 8) });
            k.sweep('tsuba', [121, 121.5, 128, 128.5].map(y => [X, y, Z]), [6, 14.5, 14.5, 5], { chart: 'gold', borrow: true, c: 10, c2: 7, keep: true, bone: 'held', shine: 1, uv: (u, v) => [.05 + .9 * Math.abs(2 * u - 1), v], src: () => ['R', -15, 192] }); }
        if (w.held === 'waraxe') waraxe(k, X, Z, 66, 212, 1.12, 'held');
        if (w.held === 'throwaxe') { waraxe(k, X, Z, 78, 178, .82, 'held'); waraxe(k, -X, Z, 78, 178, .82, 'sheaf'); }
    };
    // On top of a priest's staff; the shaft and its rings are the same for all.
    W.staffs = {
        'staff.rings': ({ ball, tube, near, X, Z, knob, shaft }) => { const ring = (name, c, r, q, turn = 0) => tube(name, t => { const a = t * 2 * PI; return [c[0] + r * Math.sin(a) * Math.cos(turn), c[1] + r * Math.cos(a), c[2] + r * Math.sin(a) * Math.sin(turn)]; }, q, near ? 14 : 8, { bone: 'pilum', closed: true, noocc: true, m: 5, mid: [c[0], c[1], c[2] - 60] });
            shaft(226); for (const [y, r] of [[30, 8], [218, 8.5]]) knob(y, r, 4.6); ring('greatring', [X, 250, Z], 23, 5.4); ball('finial', [X, 276.5, Z], [0, 1, 0], 9, { bone: 'pilum', deep: 1, big: true, noocc: true });
            for (const s of [-1, 1]) for (const [i, y, turn] of [[0, 222, .5], [1, 212, 1.2]]) ring('ring' + s + i, [X + 15 * s, y, Z + 5 * i], 10.5, 3, turn * s); },
        'staff.sun': ({ sweep, ball, up, X, Z, knob, shaft }) => {
            shaft(212); for (const [y, r] of [[30, 8], [168, 8], [204, 9]]) knob(y, r, 4.4);
            sweep('jadering', up([[176], [178], [186], [194], [196]]), [7, 12, 14, 12, 7], { chart: 'jade', borrow: true, uv: (u, v) => [.1 + .8 * Math.abs(2 * u - 1), .2 + .6 * v], c: 10, c2: 6, keep: true, bone: 'pilum', shine: 1, src: () => ['R', -15, 192] });
            for (const s of [1, -1]) ball('sunface' + s, [X, 242, Z + 2 * s], [0, 0, s], 24, { chart: 'sunface', from: ['m.priest:F', -103, 232, 20, 24], bone: 'pilum', deep: .42, big: true, noocc: true });
            for (let i = 0; i < 10; i++) { const a = (i + .5) / 10 * 2 * PI, d = [Math.sin(a), Math.cos(a), 0], p = r => [X + r * d[0], 242 + r * d[1], Z]; sweep('ray' + i, [p(20), p(24), p(35), p(36)], [[5, 4], [5.4, 4.4], [5, 4], [1, 1]], { chart: 'gold', borrow: true, A: [d[1], -d[0], 0], c: 4, c2: 4, keep: true, bone: 'pilum', shine: 1, uv: (u, v) => [.05 + .5 * v, u], src: () => ['R', -15, 192] }); } },
        'staff.raven': ({ sweep, up, near, X, Z }) => {
            const oak = { chart: 'oak', w: 40, h: 190, k: 1, c: 9, c2: 5, keep: true, bone: 'pilum', src: () => ['R', -15, 192] };
            sweep('staff', up([1, 3, 30, 60, 90, 120, 150, 180, 206, 210, 228, 232, 240, 242].map(y => [y])), [1, 9, 7.6, 8.8, 7.4, 8.6, 7.4, 8.6, 8, 12, 12.5, 10.5, 11.5, 1], oak);
            const B = [[-37, 256, 7, 2.4], [-24, 264, 11, 6], [-10, 271, 15.5, 13], [3, 279, 16, 15], [13, 290, 13, 13], [18, 299, 10.5, 10.5], [23, 304, 10, 9.6], [30, 305, 7, 7], [39, 302, 3.6, 3.8], [47, 299, .4, .4]];
            sweep('raven', B.map(b => [X, b[1], Z + b[0]]), B.map(b => [b[2], b[3]]), { chart: 'raven', w: 110, h: 100, k: 1.2, A: [1, 0, 0], c: 12, c2: 7, keep: true, bone: 'pilum', shine: 1, src: () => ['R', -15, 192] });
            for (const s of [-1, 1]) sweep('ravenleg' + s, [[X + 6 * s, 268, Z + 2], [X + 7 * s, 252, Z + 3], [X + 7 * s, 240, Z + 4]], [[4, 4], [2.8, 2.8], [3.4, 5]], { chart: 'raven', borrow: true, bone: 'pilum', shine: 1, c: 5, c2: 3, uv: (u, v) => [.4 + .1 * u, .4 + .1 * v], src: () => ['R', -15, 192] }); },
        'staff.lotus': ({ sweep, up, knob, shaft }) => {
            shaft(238); for (const [y, r] of [[30, 8], [214, 8.5], [224, 10.5], [234, 8]]) knob(y, r, 4.4);
            const L = [[236, 6.5], [244, 9], [254, 15], [266, 17.5], [278, 18], [288, 21], [297, 27], [302, 29], [304, 24], [300, 14], [303, 6], [304, .5]];
            sweep('lotus', up(L.map(b => [b[0]])), L.map(b => [b[1], b[1]]), { chart: 'lotus', w: 110, h: 84, k: 1.3, c: 14, c2: 7, keep: true, bone: 'pilum', shine: 1, src: () => ['R', -15, 192] }); },
        'staff.owl': ({ sweep, ball, near, X, Z, up, pole, knob, shaft, box }) => {
            shaft(230); for (const [y, r] of [[30, 8], [216, 8.5]]) knob(y, r, 4.6);
            box('capital', [-19, -17, 17, 19].map(x => [X + x, 232, Z]), [[5, 7], [8, 9], [8, 9], [5, 7]], [0, 1, 0], { chart: 'capital', w: 60, h: 40, k: 1.2, bone: 'pilum', shine: 1, src: () => ['R', -15, 192] });
            for (const s of [-1, 1]) for (const e of [-1, 1]) ball('volute' + s + e, [X + 19 * s, 228, Z + 5 * e], [0, 0, e], 9, { bone: 'pilum', deep: .5, big: true, noocc: true });
            const B = [[237, 9, 8], [241, 13, 12], [254, 18, 16], [266, 19, 17], [276, 16, 14], [281, 15, 13], [288, 18, 15], [296, 18.5, 15], [303, 15, 12], [306, 9, 7], [307, .5, .5]];
            sweep('owl', up(B.map(b => [b[0]])), B.map(b => [b[1], b[2]]), { chart: 'owl', w: 110, h: 84, k: 1.3, c: 12, c2: 7, keep: true, bone: 'pilum', shine: 1, src: () => ['R', -15, 192] });
            for (const s of [-1, 1]) sweep('eartuft' + s, [[X + 9 * s, 300, Z + 3], [X + 14 * s, 308, Z + 4], [X + 19 * s, 312, Z + 5]], [[5, 4], [4, 3], [.4, .4]], { chart: 'owl', borrow: true, bone: 'pilum', shine: 1, c: 5, c2: 4, uv: (u, v) => [.2 + .1 * u, .5 + .1 * v], src: () => ['R', -15, 192] });
            sweep('owlbeak', [[X, 293, Z + 13], [X, 289, Z + 19], [X, 284, Z + 19]], [[4, 3], [3, 3], [.4, .4]], { chart: 'owl', borrow: true, bone: 'pilum', shine: 1, c: 5, c2: 4, uv: (u, v) => [.6 + .1 * u, .6 + .1 * v], src: () => ['R', -15, 192] }); }
    };
    if (typeof module !== 'undefined') module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);
