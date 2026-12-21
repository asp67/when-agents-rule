// Civilizations data with unique bonuses, units, and technologies
// Research locations:
//   town_center  - Dorfzentrum (Altsteinzeit techs)
//   town_center  - Dorfzentrum (Jungsteinzeit techs: Akademie)
//   academy      - Akademie (alle späteren Techs)
//                  Hieß bis v512 "market". Das Gebäude handelt NICHT und hat es nie
//                  getan — es forscht. Modelle lasen den Namen und schlossen auf Handel,
//                  bauten es dafür und bekamen Waffen-Upgrades. Der Name war der Fehler.
//
// Tech format:
//   researchAt: 'town_center' | 'academy'  (building that can research this tech)
//   requiredAge: 'stone' | 'neolithic' | 'bronze' | 'iron'
//   requires: ['techId']  (prerequisite techs)
//   unlocks: { unitTypes: ['cavalry'], buildings: ['stable'] }  (what this tech unlocks)
//   bonus: { attack: +2, health: +10, speed: +0.1, range: +1, harvestRate: +0.25 }  (stat bonuses applied to matching units)
//   appliesTo: 'infantry' | 'cavalry' | 'ranged' | 'worker' | 'all' | 'all_military'  (which unit types get the bonus)

// SINGLE SOURCE OF TRUTH for epoch-advance costs. Referenced by the human menu
// (ui.js), the human charge path (game.js), the rule-based AI (ai.js) and the LLM
// harness (openai-ai.js state + action handler). These previously drifted apart —
// the human menu showed/gated on HIGHER costs than everyone actually paid, which
// broke the fair-arena premise. Never redefine these locally.
const AGE_COSTS = {
    neolithic: { food: 1000, wood: 800,  stone: 0,    gold: 0 },
    bronze:    { food: 2000, wood: 1500, stone: 400,  gold: 200 },
    iron:      { food: 4000, wood: 3000, stone: 1000, gold: 600 }
};

const CIVILIZATIONS = {
    egyptian: {
        name: "Ägypter",
        color: 0xffd700,
        bonus: {
            name: "Pyramide",
            description: "+50% Wandstärke für alle Gebäude außer dem Wunder",
            buildingHealth: 1.5,   // read by buildingMaxHealth (units.js)
            effect: (game) => {
                game.buildingHealthMultiplier = 1.5;
            }
        },
        // Egypt's stable fields chariots only — the generic cavalry line
        // belongs to the horse-breeding civilizations.
        // Its bow line starts with the slinger, which was better and cheaper than the shared
        // archer beside it (b1417, asp67). The Iron-age crossbow and elite archer stay.
        excludedUnits: ['cavalry', 'heavy_cavalry', 'archer'],
        uniqueUnits: [
            {
                id: 'priest',
                name: 'Priester',
                cost: { food: 50, wood: 0, stone: 0, gold: 30 },
                health: 60,
                speed: 1.2,
                attack: 3,
                range: 10.5,
                type: 'support',
                tier: 'bronze',  // mirrors the shared def — getUnitDefFor returns THIS one
                description: 'Heilt andere Einheiten in der Nähe'
            },
            {
                id: 'slinger',
                name: 'Schleuderer',
                cost: { food: 60, wood: 20, stone: 0, gold: 0 },
                health: 45,
                speed: 1.0,
                attack: 6,
                range: 12,
                type: 'ranged',
                tier: 'neolithic',
                trainAt: 'archery_range',
                description: 'Starker Bogenschütze'
            },
            {
                id: 'horse_carriage',
                name: 'Pferdewagen',
                cost: { food: 60, wood: 20, stone: 40, gold: 40 },
                health: 100,
                speed: 2.0,
                attack: 8,
                range: 2,
                type: 'cavalry',
                tier: 'bronze',      // trainable from the Bronze age on…
                trainAt: 'stable',   // …at the stable (unlocked by the horseback tech)
                description: 'Speerkämpfer im Wagen hinter dem Pferd'
            }
        ],
        // WONDER COSTS ARE ONE VECTOR, NOT FOUR (see every civ's uniqueBuildings).
        // Equal SUMS are not equal prices: the map carries 270k food across 540
        // nodes (and farms regrow, so food is renewable) and 191k wood across 638
        // nodes, but only 36k stone across 36 nodes and 36k gold across just 18.
        // Gold and stone are the hard caps; food and wood are not. So a wonder
        // wanting 4000 gold and 2000 wood cost FAR more than one wanting 2000 gold
        // and 4000 wood, though both sum to 6000 — and the old table lived that
        // bug: by the raw sum Persia's Fire Temple was the bargain at 14500, but
        // weighted by scarcity it was DEARER than Yamato's, because 4000 of it was
        // gold. Weighted prices ran 6701 (Yamato) to 9973 (Greece), a 49% spread,
        // and disagreed with the sum about who was cheapest.
        //
        // No fixed weighting can fix that — scarcity moves with difficulty, tier
        // and map. An IDENTICAL vector makes the weighting irrelevant: the same
        // bill cannot be unfairly shaped. {4500, 4500, 4000, 2500} = 15500 is the
        // rounded average of the four the designers already chose, so overall
        // wonder difficulty is unchanged; only the unfairness is gone.
        //
        // Egypt alone pays ~6.5% more, and pays it PROPORTIONALLY (x1.06-x1.067 on
        // every resource) so the surcharge cannot smuggle a harder MIX back in.
        // It earns that as the only civ with an economy tech suite — Agriculture
        // and Mining (+25% harvest each) plus Pottery — while Greece has no worker
        // techs at all, Persia and Rome one small harvest tech each, and Yamato
        // only move speed.
        uniqueBuildings: [
            {
                id: 'pyramid',
                name: 'Pyramide',
                cost: { food: 4800, wood: 4800, stone: 4250, gold: 2650 }, // 16500
                health: 1500,
                type: 'wonder',
                requiredAge: 'iron',
                buildTime: 60000,
                description: 'Weltwunder - im Bau ~60s, danach 600s halten zum Sieg!'
            }
        ],
        techTree: {
            // === Altsteinzeit - am Dorfzentrum ===
            house: {
                name: 'Haus',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Haus-Bau frei (+5 Bevölkerung)',
                researchTime: 15000,  // 15 seconds
                unlocks: { buildings: ['house'] }
            },
            farm: {
                name: 'Farm',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Farm-Bau frei (Nahrungsproduktion)',
                researchTime: 15000,  // 15 seconds
                unlocks: { buildings: ['farm'] }
            },
            barracks: {
                name: 'Kaserne',
                cost: { food: 100, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Kaserne-Bau frei (Infanterie-Ausbildung)',
                researchTime: 15000,  // 15 seconds
                unlocks: { buildings: ['barracks'] }
            },
            agriculture: {
                name: 'Landwirtschaft',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: ['farm'],
                description: 'Dorfbewohner ernten +25% mehr',
                researchTime: 15000,  // 15 seconds
                bonus: { harvestRate: 0.25 },
                appliesTo: 'worker'
            },
            pottery: {
                name: 'Töpferei',
                cost: { food: 80, wood: 40, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Dorfbewohner bauen +25% schneller',
                researchTime: 15000,  // 15 seconds
                bonus: { buildSpeed: 0.25 },
                appliesTo: 'worker'
            },
            longbow: {
                name: 'Langbogen',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Bogenschützenstand frei',
                researchTime: 15000,  // 15 seconds
                unlocks: { buildings: ['archery_range'] }
            },
            // === Jungsteinzeit - am Dorfzentrum ===
            academy: {
                name: 'Akademie',
                cost: { food: 200, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet die Akademie frei für weitere Forschung',
                unlocks: { buildings: ['academy'] }
            },
            // === Jungsteinzeit - an der Akademie ===
            mining: {
                name: 'Bergbau',
                cost: { food: 50, wood: 50, stone: 50, gold: 0 },
                researchAt: 'academy',
                requiredAge: 'neolithic',
                requires: ['academy'],
                // Every resource, as Agriculture: a worker's load of anything grows by a
                // quarter. It said "stone mining" until build 1301; the effect is what the
                // surcharge above was set against, so the text was made to fit it.
                description: 'Dorfbewohner ernten +25% mehr',
                researchTime: 20000,  // 20 seconds
                bonus: { harvestRate: 0.25 },
                appliesTo: 'worker'
            },
            archery: {
                name: 'Bogenschützen-Ausbildung',
                cost: { food: 100, wood: 100, stone: 0, gold: 50 },
                researchAt: 'academy',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Bogenschützen +2 Angriff',
                researchTime: 20000,  // 20 seconds
                bonus: { attack: 2 },
                appliesTo: 'ranged'
            },
            // === Bronzezeit - an der Akademie ===
            bronze_armor: {
                name: 'Bronzerüstung',
                cost: { food: 0, wood: 0, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Alle Militäreinheiten +15 Gesundheit',
                researchTime: 25000,  // 25 seconds
                bonus: { health: 15 },
                appliesTo: 'all_military'
            },
            // Reuses the id 'horseback' on purpose: the stable's requiresTech and
            // every unlock gate key on that id, so Egypt's late chariot route
            // works through the exact same plumbing as Persia's and Yamato's.
            // Horseback is the same deal for every civ: neolithic, at the Town Center,
            // no prerequisite. It used to sit behind the MARKET for Egypt and Yamato,
            // which made the stable a four-step chain (research academy, build academy,
            // research horseback, build stable) costing ~1300 against a barracks' 450 —
            // and worse, while the academy tech was unresearched horseback was correctly
            // absent from research.available, so a model reading "stable requires
            // horseback" was chasing a tech that appeared nowhere. A dead end, not a
            // plan. Levelled here rather than papered over in the state.
            //
            // What stays civ-specific is the LINE, not the gate: everyone gets the
            // scout, Egypt still rides its bronze-age horse_carriage instead of generic
            // cavalry, and Greece gets the scout and nothing above it.
            horseback: {
                name: 'Pferdezucht',
                cost: { food: 150, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet Stall und Kundschafter frei',
                researchTime: 15000,
                unlocks: { buildings: ['stable'], unitTypes: ['horse_carriage'] }
            },
            // === Bronzezeit - am Tempel ===
            healing: {
                name: 'Heilkunde',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'temple',
                requiredAge: 'bronze',
                requires: [],
                description: 'Stellt die volle Heilkraft der Priester wieder her',
                researchTime: 20000,
                bonus: { healPower: 0.2 }
            },
            // === Eisenzeit - an der Akademie ===
            iron_working: {
                name: 'Eisenverarbeitung',
                cost: { food: 0, wood: 0, stone: 200, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: ['bronze_armor'],
                description: 'Alle Militäreinheiten +3 Angriff',
                researchTime: 30000,  // 30 seconds
                bonus: { attack: 3 },
                appliesTo: 'all_military'
            },
            // === Eisenzeit - an der Akademie: Brandpfeile (every civilization) ===
            // +30% damage for ranged units against buildings (the 0.5 building multiplier
            // becomes 0.65). Fire arrows are drawn at buildings once it is researched.
            fire_arrows: {
                name: 'Feuerpfeile',
                cost: { food: 50, wood: 100, stone: 80, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Fernkampfeinheiten +30% Schaden gegen Gebäude',
                researchTime: 30000,  // 30 seconds
                bonus: { buildingDamage: 0.3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Spurenlesen (every civilization, b1467) ===
            // asp67: a late, costly buy for a seat that wants to find the last stragglers
            // on a map it has long since mapped. Every scout (scout_cavalry, the Maya's
            // walking scout) then sees 50, flat: in place of its own sight and of any other
            // sight research (Farsight, Runestones), so it is the same 50 for everyone.
            track_reading: {
                name: 'Spurenlesen',
                cost: { food: 500, wood: 0, stone: 100, gold: 300 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Späher sehen 50 weit',
                researchTime: 30000,  // 30 seconds
                bonus: { scoutSight: 50 },
                appliesTo: 'scouts'
            },
            // === Bronzezeit - an der Akademie: Belagerungsbau (every civilization, b1110) ===
            // Allows training engineers, who build the trebuchet: the answer to towers.
            siege_engineering: {
                name: 'Belagerungsbau',
                cost: { food: 0, wood: 150, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Erlaubt das Ausbilden von Pionieren, die Triboke bauen können',
                researchTime: 30000,  // 30 seconds
                unlocks: { buildings: ['trebuchet', 'trebuchet_advanced'] }
            }
        }
    },
    greek: {
        // Scout only: the stable exists for scouting, not as a second army line.
        excludedUnits: ['cavalry', 'heavy_cavalry'],
        name: "Griechen",
        color: 0x4169e1,
        bonus: {
            name: "Akropolis",
            description: "Alle Gebäude außer dem Wunder haben +30% mehr Gesundheit",
            buildingHealth: 1.3,   // read by buildingMaxHealth (units.js)
            effect: (game) => {
                game.buildingHealthMultiplier = 1.3;
            }
        },
        uniqueUnits: [
            {
                id: 'hoplite',
                name: 'Hoplite',
                cost: { food: 80, wood: 0, stone: 50, gold: 30 },
                health: 150,
                speed: 0.9,
                attack: 10,
                range: 1,
                type: 'infantry',
                tier: 'neolithic',
                trainAt: 'barracks',
                description: 'Schwerer Infanterist mit Schild'
            },
            {
                id: 'phalanx',
                name: 'Phalanx',
                cost: { food: 60, wood: 0, stone: 40, gold: 20 },
                health: 100,
                speed: 0.8,
                attack: 8,
                range: 2,
                type: 'infantry',
                tier: 'bronze',
                trainAt: 'barracks',
                description: 'Speerträger, stark gegen Kavallerie'
            }
        ],
        uniqueBuildings: [
            {
                id: 'akropolis',
                name: 'Akropolis',
                // Shared wonder vector — see the Egyptian block for why. Its 1500
                // used to become 1950 through Akropolis; wonders are exempt now,
                // so this number is what actually stands on the field.
                cost: { food: 4500, wood: 4500, stone: 4000, gold: 2500 }, // 15500
                health: 1500,
                type: 'wonder',
                requiredAge: 'iron',
                buildTime: 60000,
                description: 'Weltwunder - im Bau ~60s, danach 600s halten zum Sieg!'
            }
        ],
        techTree: {
            // === Altsteinzeit - am Dorfzentrum ===
            house: {
                name: 'Haus',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Haus-Bau frei (+5 Bevölkerung)',
                researchTime: 15000,
                unlocks: { buildings: ['house'] }
            },
            farm: {
                name: 'Farm',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Farm-Bau frei (Nahrungsproduktion)',
                researchTime: 15000,
                unlocks: { buildings: ['farm'] }
            },
            barracks: {
                name: 'Kaserne',
                cost: { food: 100, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Kaserne-Bau frei (Infanterie-Ausbildung)',
                researchTime: 15000,
                unlocks: { buildings: ['barracks'] }
            },
            // Greece had no horseback at all, so no stable and no mounted unit of any
            // kind. It gets the scout for map presence and nothing above it — see
            // excludedUnits — which leaves it the infantry civ it was.
            horseback: {
                name: 'Pferdezucht',
                cost: { food: 150, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet Stall und Kundschafter frei',
                researchTime: 15000,
                unlocks: { buildings: ['stable'] }
            },
            falx: {
                name: 'Falx-Schwerter',
                cost: { food: 100, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: ['barracks'],
                description: 'Infanterie +3 Angriff',
                researchTime: 15000,
                bonus: { attack: 3 },
                appliesTo: 'infantry'
            },
            farsight: {
                name: 'Weitblick',
                cost: { food: 100, wood: 50, stone: 0, gold: 30 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Alle Einheiten +20% Sichtweite',
                researchTime: 20000,
                bonus: { visionRange: 0.2 },
                appliesTo: 'all_units'
            },
            longbow: {
                name: 'Langbogen',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Bogenschützenstand frei',
                researchTime: 15000,
                unlocks: { buildings: ['archery_range'] }
            },
            // === Jungsteinzeit - am Dorfzentrum ===
            academy: {
                name: 'Akademie',
                cost: { food: 200, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet die Akademie frei für weitere Forschung',
                researchTime: 20000,
                unlocks: { buildings: ['academy'] }
            },
            // === Jungsteinzeit - an der Akademie ===
            philosophy: {
                name: 'Philosophie',
                cost: { food: 200, wood: 0, stone: 0, gold: 150 },
                researchAt: 'academy',
                requiredAge: 'neolithic',
                requires: ['academy'],
                description: 'Alle Militäreinheiten +10% Gesundheit (+10 HP)',
                researchTime: 20000,
                bonus: { health: 10 },
                appliesTo: 'all_military'
            },
            // === Bronzezeit - an der Akademie ===
            democracy: {
                name: 'Demokratie',
                cost: { food: 300, wood: 0, stone: 0, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: ['philosophy'],
                // Every building of the seat trains 1.5 times as fast: a third less time.
                // It said "Town Center -50% training time" until build 1301.
                description: 'Alle Gebäude +50% Ausbildungstempo',
                researchTime: 25000,
                bonus: { trainSpeed: 0.5 },
                appliesTo: 'all_buildings'
            },
            phalanx_armor: {
                name: 'Phalanx-Rüstung',
                cost: { food: 0, wood: 50, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Infanterie +20 Gesundheit',
                researchTime: 25000,
                bonus: { health: 20 },
                appliesTo: 'infantry'
            },
            // === Bronzezeit - am Tempel ===
            healing: {
                name: 'Heilkunde',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'temple',
                requiredAge: 'bronze',
                requires: [],
                description: 'Stellt die volle Heilkraft der Priester wieder her',
                researchTime: 20000,
                bonus: { healPower: 0.2 }
            },
            // === Eisenzeit - an der Akademie ===
            iron_working: {
                name: 'Eisenverarbeitung',
                cost: { food: 0, wood: 0, stone: 200, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: ['phalanx_armor'],
                description: 'Alle Militäreinheiten +3 Angriff',
                researchTime: 30000,
                bonus: { attack: 3 },
                appliesTo: 'all_military'
            },
            // === Eisenzeit - an der Akademie: Brandpfeile (every civilization) ===
            // +30% damage for ranged units against buildings (the 0.5 building multiplier
            // becomes 0.65). Fire arrows are drawn at buildings once it is researched.
            fire_arrows: {
                name: 'Feuerpfeile',
                cost: { food: 50, wood: 100, stone: 80, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Fernkampfeinheiten +30% Schaden gegen Gebäude',
                researchTime: 30000,  // 30 seconds
                bonus: { buildingDamage: 0.3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Spurenlesen (every civilization, b1467) ===
            // asp67: a late, costly buy for a seat that wants to find the last stragglers
            // on a map it has long since mapped. Every scout (scout_cavalry, the Maya's
            // walking scout) then sees 50, flat: in place of its own sight and of any other
            // sight research (Farsight, Runestones), so it is the same 50 for everyone.
            track_reading: {
                name: 'Spurenlesen',
                cost: { food: 500, wood: 0, stone: 100, gold: 300 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Späher sehen 50 weit',
                researchTime: 30000,  // 30 seconds
                bonus: { scoutSight: 50 },
                appliesTo: 'scouts'
            },
            // === Bronzezeit - an der Akademie: Belagerungsbau (every civilization, b1110) ===
            // Allows training engineers, who build the trebuchet: the answer to towers.
            siege_engineering: {
                name: 'Belagerungsbau',
                cost: { food: 0, wood: 150, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Erlaubt das Ausbilden von Pionieren, die Triboke bauen können',
                researchTime: 30000,  // 30 seconds
                unlocks: { buildings: ['trebuchet', 'trebuchet_advanced'] }
            }
        }
    },
    persian: {
        name: "Perser",
        color: 0xff6347,
        bonus: {
            name: "Satrapie",
            // +20% until b1417; the other 10% is the research qanat now (asp67).
            description: "Dorfbewohner sammeln 10% mehr Ressourcen",
            effect: (game) => {
                game.workerHarvestBonus = 1.1; // +10% carried per trip (applied ONCE, to the amount)
            }
        },
        // Persia rides where the others march. It is the only civ with no
        // infantry tech whatsoever — its champion never gains a point of attack
        // or health — so the cavalry line IS its high-tier army, and it is
        // priced below everyone else's to earn that role: 150 against the shared
        // rider's 170, 270 against the shared heavy cavalry's 310 and a
        // champion's 350. Every entry repeats its shared `tier`: getUnitDefFor
        // returns THESE defs now, and the age gates read the tier off them.
        uniqueUnits: [
            {
                id: 'archer',
                name: 'Persischer Bogenschütze',
                // The longest reach of the Neolithic bows, on a little more health. At
                // 7 attack, range 15 and speed 1.1 it beat every other one at any price,
                // and Persia won every test match (b1417, asp67).
                cost: { food: 70, wood: 30, stone: 0, gold: 0 },
                health: 50,
                speed: 1.0,
                attack: 6,
                range: 13,
                type: 'ranged',
                tier: 'neolithic',
                description: 'Bogenschütze mit großer Reichweite'
            },
            {
                id: 'cavalry',
                name: 'Kavallerist',
                // health was 120 against the shared rider's 140 at an identical
                // price — the cavalry civ silently fielded the worst horsemen in
                // the game, because the charge read the shared def and the spawn
                // read this one. Back to parity, and cheaper.
                cost: { food: 110, wood: 0, stone: 0, gold: 40 },
                health: 140,
                speed: 2.0,
                attack: 12,
                range: 1,
                type: 'cavalry',
                tier: 'bronze',
                description: 'Schneller Reiter'
            },
            {
                id: 'heavy_cavalry',
                name: 'Kataphrakt',
                cost: { food: 160, wood: 0, stone: 40, gold: 70 },
                health: 200,
                speed: 1.8,
                attack: 18,
                range: 1,
                type: 'cavalry',
                tier: 'iron',
                description: 'Gepanzerter Reiter, Persiens Elite'
            }
        ],
        uniqueBuildings: [
            {
                id: 'firetemple',
                name: 'Feuertempel',
                // Shared wonder vector — see the Egyptian block for why. Its gold
                // fell 4000 -> 2500: on a map with 18 gold nodes that was the
                // heaviest wonder in the game, not the cheapest as the sum claimed.
                cost: { food: 4500, wood: 4500, stone: 4000, gold: 2500 }, // 15500
                health: 1500,
                type: 'wonder',
                requiredAge: 'iron',
                buildTime: 60000,
                description: 'Weltwunder - im Bau ~60s, danach 600s halten zum Sieg!'
            }
        ],
        techTree: {
            // === Altsteinzeit - am Dorfzentrum ===
            house: {
                name: 'Haus',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Haus-Bau frei (+5 Bevölkerung)',
                researchTime: 15000,
                unlocks: { buildings: ['house'] }
            },
            farm: {
                name: 'Farm',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Farm-Bau frei (Nahrungsproduktion)',
                researchTime: 15000,
                unlocks: { buildings: ['farm'] }
            },
            // The only civilization without a Stone-age research of its own until b1417.
            qanat: {
                name: 'Qanat',
                cost: { food: 100, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: ['farm'],
                description: 'Dorfbewohner ernten +10% mehr',
                researchTime: 15000,
                bonus: { harvestRate: 0.1 },
                appliesTo: 'worker'
            },
            barracks: {
                name: 'Kaserne',
                cost: { food: 100, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Kaserne-Bau frei (Infanterie-Ausbildung)',
                researchTime: 15000,
                unlocks: { buildings: ['barracks'] }
            },
            horseback: {
                name: 'Pferdezucht',
                cost: { food: 150, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet Stall und Kavallerie frei',
                researchTime: 15000,
                unlocks: { buildings: ['stable'] }
            },
            longbow: {
                name: 'Langbogen',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Bogenschützenstand frei',
                researchTime: 15000,
                unlocks: { buildings: ['archery_range'] }
            },
            // === Jungsteinzeit - am Dorfzentrum ===
            academy: {
                name: 'Akademie',
                cost: { food: 200, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet die Akademie frei für weitere Forschung',
                researchTime: 20000,
                unlocks: { buildings: ['academy'] }
            },
            // === Jungsteinzeit - an der Akademie ===
            cavalry_training: {
                name: 'Kavallerie-Ausbildung',
                cost: { food: 150, wood: 50, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'neolithic',
                requires: ['horseback'],
                description: 'Kavallerie +2 Angriff, +10 Gesundheit',
                researchTime: 20000,
                bonus: { attack: 2, health: 10 },
                appliesTo: 'cavalry'
            },
            // === Bronzezeit - an der Akademie ===
            cavalry_armor: {
                name: 'Kavallerie-Rüstung',
                cost: { food: 0, wood: 0, stone: 200, gold: 150 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: ['cavalry_training'],
                description: 'Kavallerie +25 Gesundheit',
                researchTime: 25000,
                bonus: { health: 25 },
                appliesTo: 'cavalry'
            },
            // Persia's ONE all_military tech. It had none at all, and health is
            // the only armour in this game — so its infantry and archers never
            // grew a single hit point while every rival's attack climbed every
            // age, i.e. they got relatively WEAKER over a match. Priced at
            // Egypt's Bronze Armor exactly: identical effect, identical bill.
            immortals: {
                name: 'Unsterbliche',
                cost: { food: 0, wood: 0, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Alle Militäreinheiten +15 Gesundheit',
                researchTime: 25000,
                bonus: { health: 15 },
                appliesTo: 'all_military'
            },
            // === Bronzezeit - am Tempel ===
            healing: {
                name: 'Heilkunde',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'temple',
                requiredAge: 'bronze',
                requires: [],
                description: 'Stellt die volle Heilkraft der Priester wieder her',
                researchTime: 20000,
                bonus: { healPower: 0.2 }
            },
            archery: {
                name: 'Bogenschützen-Ausbildung',
                cost: { food: 100, wood: 100, stone: 0, gold: 50 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Bogenschützen +2 Angriff',
                researchTime: 25000,
                bonus: { attack: 2 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie ===
            siege: {
                name: 'Belagerungswaffen',
                cost: { food: 0, wood: 200, stone: 150, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: ['archery'],
                description: 'Bogenschützen +2 Reichweite, +3 Angriff',
                researchTime: 30000,
                bonus: { range: 2, attack: 3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Brandpfeile (every civilization) ===
            // +30% damage for ranged units against buildings (the 0.5 building multiplier
            // becomes 0.65). Fire arrows are drawn at buildings once it is researched.
            fire_arrows: {
                name: 'Feuerpfeile',
                cost: { food: 50, wood: 100, stone: 80, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Fernkampfeinheiten +30% Schaden gegen Gebäude',
                researchTime: 30000,  // 30 seconds
                bonus: { buildingDamage: 0.3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Spurenlesen (every civilization, b1467) ===
            // asp67: a late, costly buy for a seat that wants to find the last stragglers
            // on a map it has long since mapped. Every scout (scout_cavalry, the Maya's
            // walking scout) then sees 50, flat: in place of its own sight and of any other
            // sight research (Farsight, Runestones), so it is the same 50 for everyone.
            track_reading: {
                name: 'Spurenlesen',
                cost: { food: 500, wood: 0, stone: 100, gold: 300 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Späher sehen 50 weit',
                researchTime: 30000,  // 30 seconds
                bonus: { scoutSight: 50 },
                appliesTo: 'scouts'
            },
            // === Bronzezeit - an der Akademie: Belagerungsbau (every civilization, b1110) ===
            // Allows training engineers, who build the trebuchet: the answer to towers.
            siege_engineering: {
                name: 'Belagerungsbau',
                cost: { food: 0, wood: 150, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Erlaubt das Ausbilden von Pionieren, die Triboke bauen können',
                researchTime: 30000,  // 30 seconds
                unlocks: { buildings: ['trebuchet', 'trebuchet_advanced'] }
            }
        }
    },
    yamato: {
        name: "Yamato",
        color: 0xff69b4,
        bonus: {
            name: "Schrein",
            description: "Technologie 30% günstiger",
            effect: (game) => {
                game.techCostMultiplier = 0.7;
            }
        },
        uniqueUnits: [
            {
                id: 'samurai',
                name: 'Samurai',
                cost: { food: 100, wood: 50, stone: 0, gold: 50 },
                health: 130,
                speed: 1.3,
                attack: 14,
                range: 1,
                type: 'infantry',
                tier: 'bronze',
                trainAt: 'barracks',
                description: 'Elitewarrior mit starkem Schwert'
            },
            {
                id: 'archer_ship',
                name: 'Bogenschiffs',
                cost: { food: 150, wood: 150, stone: 0, gold: 50 },
                health: 200,
                speed: 1.5,
                attack: 8,
                range: 12,
                type: 'ranged',
                description: 'Schiff mit Bogenschützen'
            }
        ],
        uniqueBuildings: [
            {
                id: 'shrine',
                name: 'Schrein',
                // Shared wonder vector — see the Egyptian block for why.
                cost: { food: 4500, wood: 4500, stone: 4000, gold: 2500 }, // 15500
                health: 1500,
                type: 'wonder',
                requiredAge: 'iron',
                buildTime: 60000,
                description: 'Weltwunder - im Bau ~60s, danach 600s halten zum Sieg!'
            }
        ],
        techTree: {
            // === Altsteinzeit - am Dorfzentrum ===
            house: {
                name: 'Haus',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Haus-Bau frei (+5 Bevölkerung)',
                researchTime: 15000,
                unlocks: { buildings: ['house'] }
            },
            farm: {
                name: 'Farm',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Farm-Bau frei (Nahrungsproduktion)',
                researchTime: 15000,
                unlocks: { buildings: ['farm'] }
            },
            barracks: {
                name: 'Kaserne',
                cost: { food: 100, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Kaserne-Bau frei (Infanterie-Ausbildung)',
                researchTime: 15000,
                unlocks: { buildings: ['barracks'] }
            },
            bushido: {
                name: 'Bushido',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: ['barracks'],
                description: 'Alle Militäreinheiten +15% Angriff (+2 ATK)',
                researchTime: 15000,
                bonus: { attack: 2 },
                appliesTo: 'all_military'
            },
            // === Bronzezeit - am Tempel ===
            healing: {
                name: 'Heilkunde',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'temple',
                requiredAge: 'bronze',
                requires: [],
                description: 'Stellt die volle Heilkraft der Priester wieder her',
                researchTime: 20000,
                bonus: { healPower: 0.2 }
            },
            speed: {
                name: 'Schnelle Hände',
                cost: { food: 100, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Dorfbewohner +20% Bewegungsgeschwindigkeit',
                researchTime: 15000,
                bonus: { speed: 0.2 },
                appliesTo: 'worker'
            },
            longbow: {
                name: 'Langbogen',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Bogenschützenstand frei',
                researchTime: 15000,
                unlocks: { buildings: ['archery_range'] }
            },
            // === Jungsteinzeit - am Dorfzentrum ===
            academy: {
                name: 'Akademie',
                cost: { food: 200, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet die Akademie frei für weitere Forschung',
                researchTime: 20000,
                unlocks: { buildings: ['academy'] }
            },
            // === Jungsteinzeit - an der Akademie ===
            horseback: {
                name: 'Pferdezucht',
                cost: { food: 150, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet Stall und Kavallerie frei',
                researchTime: 15000,
                unlocks: { buildings: ['stable'] }
            },
            // === Bronzezeit - an der Akademie ===
            armor: {
                name: 'Schwertrüstung',
                cost: { food: 0, wood: 100, stone: 150, gold: 150 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: ['bushido'],
                description: 'Infanterie +20 Gesundheit',
                bonus: { health: 20 },
                appliesTo: 'infantry'
            },
            // Yamato's two all_military techs (Bushido, Iron Working) are BOTH
            // attack, and Sword Armor covers infantry only — so its archers and
            // cavalry never grew a hit point, and health is the only armour in
            // this game. Same effect and same bill as Egypt's Bronze Armor; the
            // Shrine's -30% still comes off on top, as it does for every Yamato
            // tech.
            lamellar_armor: {
                name: 'Lamellenrüstung',
                cost: { food: 0, wood: 0, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Alle Militäreinheiten +15 Gesundheit',
                researchTime: 25000,
                bonus: { health: 15 },
                appliesTo: 'all_military'
            },
            // === Eisenzeit - an der Akademie ===
            iron_working: {
                name: 'Eisenverarbeitung',
                cost: { food: 0, wood: 0, stone: 200, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: ['armor'],
                description: 'Alle Militäreinheiten +3 Angriff',
                bonus: { attack: 3 },
                appliesTo: 'all_military'
            },
            // === Eisenzeit - an der Akademie: Brandpfeile (every civilization) ===
            // +30% damage for ranged units against buildings (the 0.5 building multiplier
            // becomes 0.65). Fire arrows are drawn at buildings once it is researched.
            fire_arrows: {
                name: 'Feuerpfeile',
                cost: { food: 50, wood: 100, stone: 80, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Fernkampfeinheiten +30% Schaden gegen Gebäude',
                researchTime: 30000,  // 30 seconds
                bonus: { buildingDamage: 0.3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Spurenlesen (every civilization, b1467) ===
            // asp67: a late, costly buy for a seat that wants to find the last stragglers
            // on a map it has long since mapped. Every scout (scout_cavalry, the Maya's
            // walking scout) then sees 50, flat: in place of its own sight and of any other
            // sight research (Farsight, Runestones), so it is the same 50 for everyone.
            track_reading: {
                name: 'Spurenlesen',
                cost: { food: 500, wood: 0, stone: 100, gold: 300 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Späher sehen 50 weit',
                researchTime: 30000,  // 30 seconds
                bonus: { scoutSight: 50 },
                appliesTo: 'scouts'
            },
            // === Bronzezeit - an der Akademie: Belagerungsbau (every civilization, b1110) ===
            // Allows training engineers, who build the trebuchet: the answer to towers.
            siege_engineering: {
                name: 'Belagerungsbau',
                cost: { food: 0, wood: 150, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Erlaubt das Ausbilden von Pionieren, die Triboke bauen können',
                researchTime: 30000,  // 30 seconds
                unlocks: { buildings: ['trebuchet', 'trebuchet_advanced'] }
            }
        }
    },
    // Rome (b1058): the builders. Workers raise every building 30% faster, the
    // legion is the strongest line infantry of its age, and the equites take the
    // shared cavalry's place in the Bronze age. Balanced on the existing pattern:
    // one bonus, two own units, four own techs (one +15 HP for all military), iron
    // working, the shared 15,500 Wonder.
    roman: {
        excludedUnits: ['cavalry'],   // the equites ride in its place
        name: "Römer",
        // A deep Roman red (b1070; Tyrian purple before), well darker than Persia's
        // bright tomato red (0xff6347) so the two read apart.
        color: 0x8b1e1e,
        bonus: {
            name: "Ingenieurskunst",
            description: "Dorfbewohner bauen 30% schneller",
            workerBuildSpeed: 1.3,
            effect: (owner) => {
                owner.workerBuildSpeedBonus = 1.3;
            }
        },
        uniqueUnits: [
            {
                id: 'legionary',
                name: 'Legionär',
                // A warrior with 30 more health for 30 more resources (warrior: 120 HP,
                // 12 attack, 130), short of the samurai's reach and pace.
                cost: { food: 90, wood: 0, stone: 30, gold: 40 },
                health: 150,
                speed: 1.0,
                attack: 12,
                range: 1,
                type: 'infantry',
                tier: 'bronze',
                trainAt: 'barracks',
                description: 'Schwerer Infanterist mit Scutum und Pilum'
            },
            {
                id: 'equites',
                name: 'Equites',
                // In the shared cavalry's place (140 HP, 12 attack, 2.0, 170): a little
                // lighter and quicker, and cheaper.
                cost: { food: 110, wood: 0, stone: 0, gold: 45 },
                health: 130,
                speed: 2.1,
                attack: 12,
                range: 1,
                type: 'cavalry',
                tier: 'bronze',
                trainAt: 'stable',
                description: 'Römische Reiter, schnell und wendig'
            }
        ],
        uniqueBuildings: [
            {
                id: 'colosseum',
                name: 'Kolosseum',
                cost: { food: 4500, wood: 4500, stone: 4000, gold: 2500 }, // 15500, the shared vector
                health: 1500,
                type: 'wonder',
                requiredAge: 'iron',
                buildTime: 60000,
                description: 'Weltwunder - im Bau ~60s, danach 600s halten zum Sieg!'
            }
        ],
        techTree: {
            house: {
                name: 'Haus',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Haus-Bau frei (+5 Bevölkerung)',
                researchTime: 15000,
                unlocks: { buildings: ['house'] }
            },
            farm: {
                name: 'Farm',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Farm-Bau frei (Nahrungsproduktion)',
                researchTime: 15000,
                unlocks: { buildings: ['farm'] }
            },
            barracks: {
                name: 'Kaserne',
                cost: { food: 100, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Kaserne-Bau frei (Infanterie-Ausbildung)',
                researchTime: 15000,
                unlocks: { buildings: ['barracks'] }
            },
            longbow: {
                name: 'Langbogen',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Bogenschützenstand frei',
                researchTime: 15000,
                unlocks: { buildings: ['archery_range'] }
            },
            horseback: {
                name: 'Pferdezucht',
                cost: { food: 150, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet Stall und Kavallerie frei',
                researchTime: 15000,
                unlocks: { buildings: ['stable'] }
            },
            academy: {
                name: 'Akademie',
                cost: { food: 200, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet die Akademie frei für weitere Forschung',
                researchTime: 20000,
                unlocks: { buildings: ['academy'] }
            },
            aqueduct: {
                name: 'Aquädukt',
                cost: { food: 100, wood: 80, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: ['farm'],
                description: 'Dorfbewohner ernten +15% mehr',
                researchTime: 15000,
                bonus: { harvestRate: 0.15 },
                appliesTo: 'worker'
            },
            roads: {
                name: 'Römerstraßen',
                cost: { food: 150, wood: 100, stone: 50, gold: 0 },
                researchAt: 'academy',
                requiredAge: 'neolithic',
                requires: ['academy'],
                description: 'Alle Militäreinheiten +10% Tempo',
                researchTime: 20000,
                bonus: { speed: 0.1 },
                appliesTo: 'all_military'
            },
            testudo: {
                name: 'Testudo',
                cost: { food: 0, wood: 50, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Infanterie +20 Gesundheit',
                researchTime: 25000,
                bonus: { health: 20 },
                appliesTo: 'infantry'
            },
            lorica: {
                name: 'Lorica Segmentata',
                cost: { food: 0, wood: 0, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Alle Militäreinheiten +15 Gesundheit',
                researchTime: 25000,
                bonus: { health: 15 },
                appliesTo: 'all_military'
            },
            healing: {
                name: 'Heilkunde',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'temple',
                requiredAge: 'bronze',
                requires: [],
                description: 'Stellt die volle Heilkraft der Priester wieder her',
                researchTime: 20000,
                bonus: { healPower: 0.2 }
            },
            iron_working: {
                name: 'Eisenverarbeitung',
                cost: { food: 0, wood: 0, stone: 200, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: ['lorica'],
                description: 'Alle Militäreinheiten +3 Angriff',
                researchTime: 30000,
                bonus: { attack: 3 },
                appliesTo: 'all_military'
            },
            fire_arrows: {
                name: 'Feuerpfeile',
                cost: { food: 50, wood: 100, stone: 80, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Fernkampfeinheiten +30% Schaden gegen Gebäude',
                researchTime: 30000,
                bonus: { buildingDamage: 0.3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Spurenlesen (every civilization, b1467) ===
            // asp67: a late, costly buy for a seat that wants to find the last stragglers
            // on a map it has long since mapped. Every scout (scout_cavalry, the Maya's
            // walking scout) then sees 50, flat: in place of its own sight and of any other
            // sight research (Farsight, Runestones), so it is the same 50 for everyone.
            track_reading: {
                name: 'Spurenlesen',
                cost: { food: 500, wood: 0, stone: 100, gold: 300 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Späher sehen 50 weit',
                researchTime: 30000,  // 30 seconds
                bonus: { scoutSight: 50 },
                appliesTo: 'scouts'
            },
            // === Bronzezeit - an der Akademie: Belagerungsbau (every civilization, b1110) ===
            // Allows training engineers, who build the trebuchet: the answer to towers.
            siege_engineering: {
                name: 'Belagerungsbau',
                cost: { food: 0, wood: 150, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Erlaubt das Ausbilden von Pionieren, die Triboke bauen können',
                researchTime: 30000,  // 30 seconds
                unlocks: { buildings: ['trebuchet', 'trebuchet_advanced'] }
            }
        }
    },
    // The Vikings (b1059): raiders. Their soldiers hit buildings 25% harder, the
    // berserker trades armour for the hardest blow of its age, and the axe thrower
    // is a short-reach ranged unit with a heavy hand. The same pattern as the rest:
    // one bonus, two own units, four own techs, iron working, the 15,500 Wonder.
    viking: {
        name: "Wikinger",
        color: 0x5e5248,   // dark brown-grey (b1075; cyan before): weathered wool and iron
        bonus: {
            name: "Raubzug",
            description: "Militäreinheiten +25% Schaden gegen Gebäude",
            buildingDamage: 0.25,   // read by combatMultiplier (game.js) through owner.raidBonus
            effect: (owner) => {
                owner.raidBonus = 0.25;
            }
        },
        uniqueUnits: [
            {
                id: 'berserker',
                name: 'Berserker',
                // The hardest blow of the Bronze age for its price, on the thinnest hide:
                // warrior 120 HP / 12 attack for 130, samurai 130 / 14 for 200.
                cost: { food: 70, wood: 20, stone: 0, gold: 30 },
                health: 90,
                speed: 1.3,
                attack: 15,
                range: 1,
                type: 'infantry',
                tier: 'bronze',
                trainAt: 'barracks',
                description: 'Wilder Krieger: harter Schlag, wenig Rüstung'
            },
            {
                id: 'axe_thrower',
                name: 'Axtwerfer',
                // Half the archer's reach for half again its blow (archer: 40 HP, 6
                // attack, range 12, 90).
                cost: { food: 60, wood: 40, stone: 0, gold: 0 },
                health: 60,
                speed: 1.1,
                attack: 9,
                range: 6,
                type: 'ranged',
                tier: 'neolithic',
                trainAt: 'archery_range',
                description: 'Wirft Äxte auf kurze Distanz'
            }
        ],
        uniqueBuildings: [
            {
                id: 'longhall',
                name: 'Königshalle',
                cost: { food: 4500, wood: 4500, stone: 4000, gold: 2500 }, // 15500, the shared vector
                health: 1500,
                type: 'wonder',
                requiredAge: 'iron',
                buildTime: 60000,
                description: 'Weltwunder - im Bau ~60s, danach 600s halten zum Sieg!'
            }
        ],
        techTree: {
            house: {
                name: 'Haus',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Haus-Bau frei (+5 Bevölkerung)',
                researchTime: 15000,
                unlocks: { buildings: ['house'] }
            },
            farm: {
                name: 'Farm',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Farm-Bau frei (Nahrungsproduktion)',
                researchTime: 15000,
                unlocks: { buildings: ['farm'] }
            },
            barracks: {
                name: 'Kaserne',
                cost: { food: 100, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Kaserne-Bau frei (Infanterie-Ausbildung)',
                researchTime: 15000,
                unlocks: { buildings: ['barracks'] }
            },
            longbow: {
                name: 'Langbogen',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Bogenschützenstand frei',
                researchTime: 15000,
                unlocks: { buildings: ['archery_range'] }
            },
            horseback: {
                name: 'Pferdezucht',
                cost: { food: 150, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet Stall und Kavallerie frei',
                researchTime: 15000,
                unlocks: { buildings: ['stable'] }
            },
            academy: {
                name: 'Akademie',
                cost: { food: 200, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet die Akademie frei für weitere Forschung',
                researchTime: 20000,
                unlocks: { buildings: ['academy'] }
            },
            mead_hall: {
                name: 'Methalle',
                cost: { food: 100, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: ['barracks'],
                description: 'Infanterie +3 Angriff',
                researchTime: 15000,
                bonus: { attack: 3 },
                appliesTo: 'infantry'
            },
            runestones: {
                name: 'Runensteine',
                cost: { food: 100, wood: 50, stone: 0, gold: 30 },
                researchAt: 'academy',
                requiredAge: 'neolithic',
                requires: ['academy'],
                description: 'Alle Einheiten +20% Sichtweite',
                researchTime: 20000,
                bonus: { visionRange: 0.2 },
                appliesTo: 'all_units'
            },
            shield_wall: {
                name: 'Schildwall',
                cost: { food: 0, wood: 50, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Infanterie +20 Gesundheit',
                researchTime: 25000,
                bonus: { health: 20 },
                appliesTo: 'infantry'
            },
            chainmail: {
                name: 'Kettenhemd',
                cost: { food: 0, wood: 0, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Alle Militäreinheiten +15 Gesundheit',
                researchTime: 25000,
                bonus: { health: 15 },
                appliesTo: 'all_military'
            },
            healing: {
                name: 'Heilkunde',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'temple',
                requiredAge: 'bronze',
                requires: [],
                description: 'Stellt die volle Heilkraft der Priester wieder her',
                researchTime: 20000,
                bonus: { healPower: 0.2 }
            },
            iron_working: {
                name: 'Eisenverarbeitung',
                cost: { food: 0, wood: 0, stone: 200, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: ['chainmail'],
                description: 'Alle Militäreinheiten +3 Angriff',
                researchTime: 30000,
                bonus: { attack: 3 },
                appliesTo: 'all_military'
            },
            fire_arrows: {
                name: 'Feuerpfeile',
                cost: { food: 50, wood: 100, stone: 80, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Fernkampfeinheiten +30% Schaden gegen Gebäude',
                researchTime: 30000,
                bonus: { buildingDamage: 0.3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Spurenlesen (every civilization, b1467) ===
            // asp67: a late, costly buy for a seat that wants to find the last stragglers
            // on a map it has long since mapped. Every scout (scout_cavalry, the Maya's
            // walking scout) then sees 50, flat: in place of its own sight and of any other
            // sight research (Farsight, Runestones), so it is the same 50 for everyone.
            track_reading: {
                name: 'Spurenlesen',
                cost: { food: 500, wood: 0, stone: 100, gold: 300 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Späher sehen 50 weit',
                researchTime: 30000,  // 30 seconds
                bonus: { scoutSight: 50 },
                appliesTo: 'scouts'
            },
            // === Bronzezeit - an der Akademie: Belagerungsbau (every civilization, b1110) ===
            // Allows training engineers, who build the trebuchet: the answer to towers.
            siege_engineering: {
                name: 'Belagerungsbau',
                cost: { food: 0, wood: 150, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Erlaubt das Ausbilden von Pionieren, die Triboke bauen können',
                researchTime: 30000,  // 30 seconds
                unlocks: { buildings: ['trebuchet', 'trebuchet_advanced'] }
            }
        }
    },
    // The Maya (b1060): no horses, so no stable and no cavalry of any kind. Their first
    // scout walks: the spotter, trained at the barracks behind its own research, which
    // costs the 50 gold the others pay for their stable (asp67's design). Maize farms
    // feed them; the jaguar warrior and the plumed archer fight for them.
    maya: {
        excludedUnits: ['scout_cavalry', 'cavalry', 'heavy_cavalry'],
        name: "Maya",
        color: 0x2e8b57,
        bonus: {
            name: "Maisanbau",
            description: "Farmen liefern 30% mehr Nahrung",
            farmYield: 0.3,   // read by the farm harvest (game.js) through owner.farmBonus
            effect: (owner) => {
                owner.farmBonus = 0.3;
            }
        },
        uniqueUnits: [
            {
                // 'scout' (b1077; 'spotter' before): its name says what it is for, as
                // scout_cavalry's does -- a model knows a unit by its id alone.
                id: 'scout',
                name: 'Kundschafter',
                // The walking scout: as far-sighted as a rider (vision 22.5), nearly as
                // quick, weak, and paid in food (the scout cavalry: 100 HP, 8 attack,
                // speed 2.2, 150 food and 80 wood).
                cost: { food: 130, wood: 0, stone: 0, gold: 0 },
                health: 60,
                speed: 1.9,
                attack: 3,
                range: 1,
                type: 'infantry',
                role: 'scout',
                visionBonus: 1.5,
                requiresTech: 'scouting',
                tier: 'neolithic',
                trainAt: 'barracks',
                description: 'Schneller Kundschafter mit Papagei, sieht weit'
            },
            {
                id: 'jaguar_warrior',
                name: 'Jaguarkrieger',
                // Between the warrior (120 / 12, 130) and the samurai (130 / 14, 200).
                cost: { food: 90, wood: 20, stone: 0, gold: 40 },
                health: 110,
                speed: 1.2,
                attack: 14,
                range: 1,
                type: 'infantry',
                tier: 'bronze',
                trainAt: 'barracks',
                description: 'Elitekrieger im Jaguarfell'
            },
            {
                id: 'plumed_archer',
                name: 'Federbogenschütze',
                // A Bronze-age bow ahead of the Iron crossbow (60 HP, 12 attack, 13.5, 190):
                // quicker and tougher than the archer, lighter than what comes after.
                cost: { food: 80, wood: 40, stone: 0, gold: 30 },
                health: 60,
                speed: 1.2,
                attack: 9,
                range: 13,
                type: 'ranged',
                tier: 'bronze',
                trainAt: 'archery_range',
                description: 'Schneller, zäher Bogenschütze'
            }
        ],
        uniqueBuildings: [
            {
                id: 'el_castillo',
                name: 'El Castillo',
                cost: { food: 4500, wood: 4500, stone: 4000, gold: 2500 }, // 15500, the shared vector
                health: 1500,
                type: 'wonder',
                requiredAge: 'iron',
                buildTime: 60000,
                description: 'Weltwunder - im Bau ~60s, danach 600s halten zum Sieg!'
            }
        ],
        techTree: {
            house: {
                name: 'Haus',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Haus-Bau frei (+5 Bevölkerung)',
                researchTime: 15000,
                unlocks: { buildings: ['house'] }
            },
            farm: {
                name: 'Farm',
                cost: { food: 100, wood: 50, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Farm-Bau frei (Nahrungsproduktion)',
                researchTime: 15000,
                unlocks: { buildings: ['farm'] }
            },
            barracks: {
                name: 'Kaserne',
                cost: { food: 100, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Kaserne-Bau frei (Infanterie-Ausbildung)',
                researchTime: 15000,
                unlocks: { buildings: ['barracks'] }
            },
            longbow: {
                name: 'Langbogen',
                cost: { food: 50, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: [],
                description: 'Schaltet Bogenschützenstand frei',
                researchTime: 15000,
                unlocks: { buildings: ['archery_range'] }
            },
            academy: {
                name: 'Akademie',
                cost: { food: 200, wood: 150, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet die Akademie frei für weitere Forschung',
                researchTime: 20000,
                unlocks: { buildings: ['academy'] }
            },
            obsidian: {
                name: 'Obsidianklingen',
                cost: { food: 100, wood: 100, stone: 0, gold: 0 },
                researchAt: 'town_center',
                requiredAge: 'stone',
                requires: ['barracks'],
                description: 'Infanterie +3 Angriff',
                researchTime: 15000,
                bonus: { attack: 3 },
                appliesTo: 'infantry'
            },
            scouting: {
                name: 'Kundschafterpfade',
                cost: { food: 150, wood: 100, stone: 0, gold: 50 },
                researchAt: 'town_center',
                requiredAge: 'neolithic',
                requires: [],
                description: 'Schaltet den Kundschafter an der Kaserne frei',
                researchTime: 15000
            },
            calendar: {
                name: 'Maya-Kalender',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'neolithic',
                requires: ['academy'],
                description: 'Alle Gebäude +25% Ausbildungstempo',   // every building, not the Town Center alone (b1301)
                researchTime: 20000,
                bonus: { trainSpeed: 0.25 },
                appliesTo: 'all_buildings'
            },
            cotton_armor: {
                name: 'Baumwollrüstung',
                cost: { food: 0, wood: 0, stone: 150, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Alle Militäreinheiten +15 Gesundheit',
                researchTime: 25000,
                bonus: { health: 15 },
                appliesTo: 'all_military'
            },
            healing: {
                name: 'Heilkunde',
                cost: { food: 150, wood: 0, stone: 0, gold: 100 },
                researchAt: 'temple',
                requiredAge: 'bronze',
                requires: [],
                description: 'Stellt die volle Heilkraft der Priester wieder her',
                researchTime: 20000,
                bonus: { healPower: 0.2 }
            },
            iron_working: {
                name: 'Eisenverarbeitung',
                cost: { food: 0, wood: 0, stone: 200, gold: 200 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: ['cotton_armor'],
                description: 'Alle Militäreinheiten +3 Angriff',
                researchTime: 30000,
                bonus: { attack: 3 },
                appliesTo: 'all_military'
            },
            fire_arrows: {
                name: 'Feuerpfeile',
                cost: { food: 50, wood: 100, stone: 80, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Fernkampfeinheiten +30% Schaden gegen Gebäude',
                researchTime: 30000,
                bonus: { buildingDamage: 0.3 },
                appliesTo: 'ranged'
            },
            // === Eisenzeit - an der Akademie: Spurenlesen (every civilization, b1467) ===
            // asp67: a late, costly buy for a seat that wants to find the last stragglers
            // on a map it has long since mapped. Every scout (scout_cavalry, the Maya's
            // walking scout) then sees 50, flat: in place of its own sight and of any other
            // sight research (Farsight, Runestones), so it is the same 50 for everyone.
            track_reading: {
                name: 'Spurenlesen',
                cost: { food: 500, wood: 0, stone: 100, gold: 300 },
                researchAt: 'academy',
                requiredAge: 'iron',
                requires: [],
                description: 'Späher sehen 50 weit',
                researchTime: 30000,  // 30 seconds
                bonus: { scoutSight: 50 },
                appliesTo: 'scouts'
            },
            // === Bronzezeit - an der Akademie: Belagerungsbau (every civilization, b1110) ===
            // Allows training engineers, who build the trebuchet: the answer to towers.
            siege_engineering: {
                name: 'Belagerungsbau',
                cost: { food: 0, wood: 150, stone: 0, gold: 100 },
                researchAt: 'academy',
                requiredAge: 'bronze',
                requires: [],
                description: 'Erlaubt das Ausbilden von Pionieren, die Triboke bauen können',
                researchTime: 30000,  // 30 seconds
                unlocks: { buildings: ['trebuchet', 'trebuchet_advanced'] }
            }
        }
    }
};

// Default civilization (fallback)
const DEFAULT_CIV = {
    name: "Völker",
    color: 0x888888,
    bonus: null,
    uniqueUnits: [],
    uniqueBuildings: [],
    techTree: {}
};

function getCivilization(id) {
    return CIVILIZATIONS[id] || DEFAULT_CIV;
}

// Team badges — the per-SEAT ownership marks (building flags, unit chests,
// UI chips). Civ colors can't tell players apart once two seats pick the same
// civilization, so ownership gets its own channel keyed by seat: arena slot
// order; in campaign the human is seat 0, opponents follow. Each seat pairs a
// COLOR with a SHAPE (double-coded, so it survives color blindness and any
// backdrop), and every fill ships with a contrast rim — white-on-gold (and
// charcoal-on-shadow) is unreadable without one. Entries 5-6 only ever appear
// in 5-6 player campaigns. Shape names are interpreted by
// EngineUnits.badgeParts (world) and ui.teamDotHtml (chips).
// Six seats, six saturated hues that stay apart from each other AND from the
// terrain. These are the player's identity everywhere: the DOM chip, the flag over
// a building, the chest of a unit, the Town Center banner — and the line on the
// end-of-match graph, which is why they had to be pulled apart properly.
//
// The old set (charcoal, white, emerald, ice blue, purple, amber) was chosen when
// the badge only ever appeared beside a civ name. As chart lines four of them read
// as grey / white / pale green / pale blue: technically distinct, useless at a
// glance. That matters most in exactly the match you would run to compare models —
// every seat the same civ, so the seat colour is the ONLY thing telling them apart.
//
// Shapes stay in their original order. They are the backstop for red/green colour
// blindness, and they are also what makes a badge readable at unit scale in-world
// where a 6px mark has more silhouette than hue.
const TEAM_BADGES = [
    { fill: '#FFFFFF', rim: '#222222', shape: 'circle' },   // white
    { fill: '#2979FF', rim: '#FFFFFF', shape: 'square' },   // blue
    { fill: '#FF3B30', rim: '#FFFFFF', shape: 'triangle' }, // red
    { fill: '#00C853', rim: '#222222', shape: 'diamond' },  // green
    { fill: '#00E5FF', rim: '#222222', shape: 'star' },     // cyan
    { fill: '#FFD600', rim: '#222222', shape: 'cross' }     // yellow
];

function getTeamBadge(seat) {
    if (seat == null || seat < 0) return null;
    return TEAM_BADGES[seat % TEAM_BADGES.length];
}

// SVG path data for each badge SHAPE, in a 24×24 box. SINGLE SOURCE, shared by the
// DOM chip (ui.teamDotHtml) and the 2D-canvas drawer below (the Town Center map
// banner), so the marks can never drift apart between the UI and the world label.
// The circle is expressed as two arcs so every shape is one uniform <path>/Path2D.
const TEAM_BADGE_SHAPES = {
    circle:   'M3.5 12 A8.5 8.5 0 1 1 20.5 12 A8.5 8.5 0 1 1 3.5 12 Z',
    square:   'M4.5 4.5 H19.5 V19.5 H4.5 Z',
    triangle: 'M12 3 L21.5 20.5 L2.5 20.5 Z',
    diamond:  'M12 2 L22 12 L12 22 L2 12 Z',
    star:     'M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z',
    cross:    'M5.2 2 L12 8.8 L18.8 2 L22 5.2 L15.2 12 L22 18.8 L18.8 22 L12 15.2 L5.2 22 L2 18.8 L8.8 12 L2 5.2 Z'
};

// The rim to use on a DARK backdrop. The near-black #222222 rim (square, diamond,
// cross) sinks into a dark panel, so a light-filled badge looks edge-shifted; lift
// it to a ~66% gray. Used by the UI chip and the banner (both dark); the in-world
// flags/unit chests keep the true rim — they sit on bright terrain.
function teamBadgeRimOnDark(badge) {
    return (badge && badge.rim === '#222222') ? '#575757' : (badge ? badge.rim : '#000000');
}

// Draw a seat's team badge centered at (cx,cy) at `size` px onto a 2D canvas — the
// world twin of ui.teamDotHtml, used on the Town Center banner. onDark lifts the
// near-black rim as above (the banner's backdrop is a dark plate).
function drawTeamBadgeOnCanvas(ctx, seat, cx, cy, size, onDark = true) {
    const b = getTeamBadge(seat);
    if (!b || !ctx || typeof Path2D === 'undefined') return;
    const d = TEAM_BADGE_SHAPES[b.shape] || TEAM_BADGE_SHAPES.circle;
    const s = size / 24;
    ctx.save();
    ctx.translate(cx - 12 * s, cy - 12 * s);
    ctx.scale(s, s);
    const p = new Path2D(d);
    ctx.fillStyle = b.fill;
    ctx.fill(p);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;                       // in 24-box units, so it scales with s — matches the SVG chip
    ctx.strokeStyle = onDark ? teamBadgeRimOnDark(b) : b.rim;
    ctx.stroke(p);
    ctx.restore();
}
