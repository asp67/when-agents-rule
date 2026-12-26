// ---------------------------------------------------------------------------
// The public page's front page, and the moments it plays.
//
//   /                 the cover: what this is, one button, five moments of one match
//   /?watch=fall      straight into one of them (a link for a video or a post)
//   /?match=<id>      the analyzer, as ever; &play=1 with the match already playing
//
// Loaded directly after <body>, before the game's own scripts, so that the words, the
// buttons and a still picture stand there from the first paint on. That is why the words
// are here in four languages and not in js/i18n.js, which arrives seconds later. The game
// then takes over behind them (WarOpening.start, called by js/boot.js).
//
// A moment is a "take": a short stretch of a re-simulated match, kept as world data
// (openings/*.json, made by tools/opening-takes.cjs) and drawn by the analyzer's own stage,
// so light, shadows, sound and camera are the engine's, not a video's. Two things are
// chosen here and are cosmetic: the camera's way, and the hour (the match's own clock had
// deep night at some of these moments). What happens, and what is quoted, is the record.
// ---------------------------------------------------------------------------
(function () {
    'use strict';
    const REPO = 'https://github.com/asp67/when-agents-rule', VIDEO = 'https://www.youtube.com/watch?v=dnP8sLgj7Vg';
    const MATCH = 'match-20261202-140426';
    // Seats 0 to 2 of that match.
    const SEATS = [{ name: 'GPT-6.2 Sol', civ: 'viking' }, { name: 'Claude Opus 5.5', civ: 'roman' }, { name: 'Gemini 4 Carbon', civ: 'greek' }];

    // Steps of the match, as the takes count them; the page plays PACE of them a second.
    // `at` and `end` are match seconds, for a reader and for the analyzer; `on` is the round of
    // decisions after it, where the analyzer goes on: the reports before that do not know yet
    // how it ended, and showed a Wonder standing that had just fallen. `say`: from which
    // step, which seat, and its own words, as recorded with the order (map coordinates left
    // out); what it does is in WORDS below. `shots`: [step, x, z, half height, yaw, pitch],
    // `phone` for a narrow screen. `sun`: how high the sun stands at `peak`, in degrees,
    // going down.
    const PACE = 40;
    const MOMENTS = [
        { id: 'town', at: 1609, end: 1634, on: 1656, peak: 130420, sun: 24,
          say: [{ s: 0, seat: 0, q: 'Take a rival military objective with the assembled army.' }],
          shots: [[128700, 150, -334, 23, -.5, .42], [129300, 150, -333, 17, -.55, .38], [130000, 139, -346, 16, -.62, .36], [130420, 128, -358, 16, -.70, .35], [130720, 126, -358, 21, -.75, .36]] },
        { id: 'charge', at: 3249, end: 3275, on: 3369, peak: 261200, sun: 15,
          say: [{ s: 0, seat: 1, q: 'Greek trebuchet spotted near TC2; kill it with the full army' },
                { s: 260700, seat: 2, q: 'Launch 22-unit Mega-Legion in line formation onto Roman Town Center and defending Roman army' }],
          shots: [[259900, 268, -286, 24, -.4, .42], [260500, 262, -292, 20, -.46, .38], [260950, 254, -301, 15, -.55, .34], [261300, 256, -301, 15, -.6, .34], [261700, 251, -321, 18, -.7, .36], [261960, 250, -325, 21, -.75, .38]] },
        { id: 'raised', at: 4682, end: 4722, on: 4745, peak: 375049, sun: 34, wonder: { raised: 375049 },
          say: [{ s: 0, seat: 2, q: 'Construct Akropolis Wonder inside our 6-TC core as guaranteed 600s victory timer' },
                { s: 374600, seat: 1, q: 'Hit the Greek wonder site while it is still at 20% health' }],
          shots: [[374100, -348, -42, 23, -.3, .42], [375000, -349, -43, 16, -.45, .34], [375700, -347, -42, 23, -.62, .36]] },
        { id: 'fall', at: 5054, end: 5105, on: 5142, peak: 390129, sun: 8, wonder: { falls: 390129, left: 223 },
          say: [{ s: 0, seat: 0, q: 'Disrupt the rival Wonder before it can win.' },
                { s: 389727, seat: 2, q: 'Put 5 workers actively repairing Akropolis while 12 Champions sprint back' },
                { s: 390260, seat: 0, q: 'The Viking army destroyed the Akropolis and stopped the Greek Wonder countdown, but we lost most of the expedition in the process.' }],
          shots: [[388960, -337, -36, 23, -.45, .40], [389640, -339, -37, 21, -.50, .36], [390080, -346, -39, 15, -.60, .30], [390240, -346, -39, 15, -.62, .30], [391040, -344, -36, 27, -.78, .36]],
          phone: [[388960, -350, -50, 28, -.45, .38], [389640, -349, -50, 26, -.50, .36], [390080, -348, -49, 21, -.60, .32], [390240, -348, -49, 21, -.62, .32], [391040, -346, -48, 30, -.78, .36]] },
        { id: 'last', at: 5419, end: 5445, on: 5479, peak: 418900, sun: 4,
          say: [{ s: 0, seat: 0, q: 'Concentrate the surviving defenders at the remaining Town Center.' },
                { s: 418000, seat: 2, q: 'Smash Viking Town Center and Champion with 6 co-located Champions' }],
          shots: [[417100, 132, -169, 21, -.4, .42], [418300, 133, -171, 16, -.52, .36], [418760, 129, -174, 13, -.6, .34], [419140, 129, -174, 19, -.72, .36]] },
    ];
    // Behind the cover: the fight at the Wonder up to a moment before it falls, then again
    // from the start. How it ends is behind the button.
    const COVER = { id: 'fall', until: 389860, shots: [[388960, -362, -34, 24, -.45, .36], [391040, -362, -34, 21, -.62, .34]], phone: [[388960, -342, -71, 29, -.45, .36], [391040, -341, -68, 26, -.62, .34]] };

    const WORDS = {
        en: { kick: 'An arena for autonomous minds', lead: 'Three AI models lead rival peoples through four ages. They scout, trade blows and race to build a Wonder. Nobody plays for them.',
            sub: 'Three AI models lead rival peoples. Nobody plays for them.', watch: 'Watch the Wonder fall', analyzer: 'Open the analyzer', video: 'A match on YouTube', source: 'Source on GitHub',
            all: 'All moments', language: 'Language', again: 'Watch again', next: 'Next moment', onward: 'See how the match goes on', pause: 'Pause', play: 'Play', soundOn: 'Turn sound on', soundOff: 'Turn sound off',
            counting: 'Gemini’s Wonder wins in', fallen: 'The Wonder has fallen', building: 'Gemini’s Wonder is being built', failed: 'This moment could not be loaded.', noWebGL: 'This browser cannot draw the 3D world, so the pictures stay still.',
            civ: { viking: 'Vikings', roman: 'Romans', greek: 'Greeks' },
            town: { name: 'The Vikings take a Roman town', act: ['attacks the town'], end: 'Eight Vikings attacked and eight marched on. The Romans lost all nineteen people they had in the fight.' },
            charge: { name: 'The Greeks crush the Roman army', act: ['throws in its whole army', 'answers with the whole line'], end: 'Twenty-four Romans charged and none came back. The town behind them fell seconds later.' },
            raised: { name: 'The Greeks finish their Wonder', act: ['bets on the Wonder', 'sends one rider against it'], end: 'The Wonder stands. If nobody brings it down within ten minutes, the Greeks win.' },
            fall: { name: 'The Vikings bring it down', act: ['breaks the tower that guards the Wonder', 'calls its army home', 'after the match'], end: 'The champions came too late. The Wonder was three minutes and 43 seconds from winning.' },
            last: { name: 'The last Viking town falls', act: ['makes its last stand', 'closes in'], end: 'The last Viking town is gone. The Greeks win the match at 92:06.' } },
        de: { kick: 'Eine Arena für autonome Köpfe', lead: 'Drei KI-Modelle führen verfeindete Völker durch vier Zeitalter. Sie kundschaften, kämpfen und bauen um die Wette an einem Weltwunder. Niemand spielt für sie.',
            sub: 'Drei KI-Modelle führen verfeindete Völker. Niemand spielt für sie.', watch: 'Den Fall des Wunders ansehen', analyzer: 'Analyse öffnen', video: 'Ein Match auf YouTube', source: 'Quellcode auf GitHub',
            all: 'Alle Momente', language: 'Sprache', again: 'Noch einmal', next: 'Nächster Moment', onward: 'So geht das Match weiter', pause: 'Pause', play: 'Abspielen', soundOn: 'Ton einschalten', soundOff: 'Ton ausschalten',
            counting: 'Geminis Wunder siegt in', fallen: 'Das Wunder ist gefallen', building: 'Geminis Wunder wird gebaut', failed: 'Dieser Moment ließ sich nicht laden.', noWebGL: 'Dieser Browser kann die 3D-Welt nicht zeichnen, deshalb bleiben die Bilder stehen.',
            civ: { viking: 'Wikinger', roman: 'Römer', greek: 'Griechen' },
            town: { name: 'Die Wikinger nehmen eine römische Stadt', act: ['greift die Stadt an'], end: 'Acht Wikinger griffen an, acht zogen weiter. Die Römer verloren alle neunzehn Leute, die sie im Kampf hatten.' },
            charge: { name: 'Die Griechen zerschlagen das römische Heer', act: ['wirft sein ganzes Heer nach vorn', 'antwortet mit der ganzen Linie'], end: 'Vierundzwanzig Römer stürmten los, keiner kam zurück. Sekunden später fiel die Stadt hinter ihnen.' },
            raised: { name: 'Die Griechen vollenden ihr Wunder', act: ['setzt auf das Wunder', 'schickt einen Reiter dagegen'], end: 'Das Wunder steht. Reißt es niemand binnen zehn Minuten nieder, gewinnen die Griechen.' },
            fall: { name: 'Die Wikinger reißen es nieder', act: ['bricht den Turm, der das Wunder schützt', 'ruft sein Heer nach Hause', 'nach dem Match'], end: 'Die Champions kamen zu spät. Dem Wunder fehlten drei Minuten und 43 Sekunden zum Sieg.' },
            last: { name: 'Die letzte Wikingerstadt fällt', act: ['leistet den letzten Widerstand', 'schließt den Ring'], end: 'Die letzte Wikingerstadt ist gefallen. Die Griechen gewinnen das Match bei 92:06.' } },
        es: { kick: 'Una arena para mentes autónomas', lead: 'Tres modelos de IA guían a pueblos rivales a través de cuatro edades. Exploran, combaten y compiten por construir una Maravilla. Nadie juega por ellos.',
            sub: 'Tres modelos de IA guían a pueblos rivales. Nadie juega por ellos.', watch: 'Ver caer la Maravilla', analyzer: 'Abrir el analizador', video: 'Una partida en YouTube', source: 'Código en GitHub',
            all: 'Todos los momentos', language: 'Idioma', again: 'Ver otra vez', next: 'Siguiente momento', onward: 'Ver cómo sigue la partida', pause: 'Pausa', play: 'Reproducir', soundOn: 'Activar el sonido', soundOff: 'Desactivar el sonido',
            counting: 'La Maravilla de Gemini gana en', fallen: 'La Maravilla ha caído', building: 'La Maravilla de Gemini está en obras', failed: 'No se pudo cargar este momento.', noWebGL: 'Este navegador no puede dibujar el mundo 3D, así que las imágenes quedan fijas.',
            civ: { viking: 'Vikingos', roman: 'Romanos', greek: 'Griegos' },
            town: { name: 'Los vikingos toman una ciudad romana', act: ['ataca la ciudad'], end: 'Ocho vikingos atacaron y ocho siguieron la marcha. Los romanos perdieron a las diecinueve personas que tenían en el combate.' },
            charge: { name: 'Los griegos aplastan al ejército romano', act: ['lanza todo su ejército', 'responde con toda la línea'], end: 'Veinticuatro romanos cargaron y ninguno volvió. La ciudad a su espalda cayó segundos después.' },
            raised: { name: 'Los griegos terminan su Maravilla', act: ['apuesta por la Maravilla', 'envía un jinete contra ella'], end: 'La Maravilla está en pie. Si nadie la derriba en diez minutos, ganan los griegos.' },
            fall: { name: 'Los vikingos la derriban', act: ['rompe la torre que protege la Maravilla', 'llama a su ejército de vuelta', 'tras la partida'], end: 'Los campeones llegaron tarde. A la Maravilla le faltaban tres minutos y 43 segundos para ganar.' },
            last: { name: 'Cae la última ciudad vikinga', act: ['resiste por última vez', 'cierra el cerco'], end: 'La última ciudad vikinga ha caído. Los griegos ganan la partida en el 92:06.' } },
        zh: { kick: '自主心智的竞技场', lead: '三个 AI 模型带领敌对的民族走过四个时代。它们侦察、交战，争相建造奇观。没有人替它们操作。',
            sub: '三个 AI 模型带领敌对的民族。没有人替它们操作。', watch: '观看奇观倒塌', analyzer: '打开分析器', video: 'YouTube 上的一场对局', source: 'GitHub 源码',
            all: '全部时刻', language: '语言', again: '再看一次', next: '下一个时刻', onward: '看看对局如何继续', pause: '暂停', play: '播放', soundOn: '打开声音', soundOff: '关闭声音',
            counting: 'Gemini 的奇观获胜还需', fallen: '奇观已倒塌', building: 'Gemini 的奇观正在建造', failed: '无法加载这个时刻。', noWebGL: '此浏览器无法绘制 3D 世界，因此画面保持静止。',
            civ: { viking: '维京人', roman: '罗马人', greek: '希腊人' },
            town: { name: '维京人攻占一座罗马城镇', act: ['进攻城镇'], end: '八名维京人进攻，八人继续前进。罗马人失去了参战的全部十九人。' },
            charge: { name: '希腊人击溃罗马军队', act: ['投入全部军队', '以整条战线迎击'], end: '二十四名罗马人冲锋，无一归来。几秒后，他们身后的城镇陷落。' },
            raised: { name: '希腊人建成奇观', act: ['把赌注押在奇观上', '派出一名骑兵阻止'], end: '奇观已经矗立。如果十分钟内无人将其摧毁，希腊人获胜。' },
            fall: { name: '维京人将其摧毁', act: ['攻破守卫奇观的塔楼', '召回军队', '赛后'], end: '冠军勇士来得太晚。奇观距离获胜只差三分四十三秒。' },
            last: { name: '最后一座维京城镇陷落', act: ['作最后的抵抗', '合围'], end: '最后一座维京城镇消失了。希腊人在 92:06 赢得对局。' } },
        'pt-BR': {
            kick: 'Uma arena para mentes autônomas',
            lead: 'Três modelos de IA conduzem povos rivais por quatro eras. Eles exploram, trocam golpes e disputam quem ergue primeiro uma Maravilha. Ninguém joga por eles.',
            sub: 'Três modelos de IA conduzem povos rivais. Ninguém joga por eles.',
            watch: 'Ver a Maravilha cair',
            analyzer: 'Abrir o analisador',
            video: 'Uma partida no YouTube',
            source: 'Código-fonte no GitHub',
            all: 'Todos os momentos',
            language: 'Idioma',
            again: 'Assistir de novo',
            next: 'Próximo momento',
            onward: 'Ver como a partida continua',
            pause: 'Pausar',
            play: 'Reproduzir',
            soundOn: 'Ligar o som',
            soundOff: 'Desligar o som',
            counting: 'A Maravilha do Gemini vence em',
            fallen: 'A Maravilha caiu',
            building: 'A Maravilha do Gemini está em construção',
            failed: 'Não foi possível carregar este momento.',
            noWebGL: 'Este navegador não consegue desenhar o mundo em 3D, então as imagens ficam paradas.',
            civ: { viking: 'Vikings', roman: 'Romanos', greek: 'Gregos' },
            town: { name: 'Os vikings tomam uma cidade romana', act: ['ataca a cidade'], end: 'Oito vikings atacaram e oito seguiram em marcha. Os romanos perderam todas as dezenove pessoas que tinham no combate.' },
            charge: { name: 'Os gregos esmagam o exército romano', act: ['lança todo o seu exército', 'responde com toda a linha de batalha'], end: 'Vinte e quatro romanos avançaram e nenhum voltou. A cidade atrás deles caiu segundos depois.' },
            raised: { name: 'Os gregos terminam a sua Maravilha', act: ['aposta na Maravilha', 'envia um cavaleiro contra ela'], end: 'A Maravilha está de pé. Se ninguém a derrubar em dez minutos, os gregos vencem.' },
            fall: { name: 'Os vikings a derrubam', act: ['derruba a torre que protege a Maravilha', 'chama o seu exército de volta', 'depois da partida'], end: 'Os campeões chegaram tarde demais. Faltavam três minutos e 43 segundos para a Maravilha vencer.' },
            last: { name: 'Cai a última cidade viking', act: ['resiste pela última vez', 'fecha o cerco'], end: 'A última cidade viking se foi. Os gregos vencem a partida aos 92:06.' }
        },
    };

    const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const narrow = () => innerWidth < 760;
    // Where the camera stands at a step: eased between the two shots around it.
    function cameraAt(path, s) {
        let i = 0;
        while (i + 1 < path.length && path[i + 1][0] <= s) i++;
        const a = path[i], b = path[i + 1] || a, w = b === a ? 0 : Math.max(0, (s - a[0]) / (b[0] - a[0])), q = w * w * (3 - 2 * w);
        return [1, 2, 3, 4, 5].map(k => a[k] + (b[k] - a[k]) * q);
    }

    // The world of a take, frame by frame: each holds what changed since the one before.
    class Take {
        constructor(data) { this.d = data; this.rewind(); }
        rewind() { this.k = -1; this.units = new Map(); this.buildings = new Map(); this.nodes = []; this.battles = []; }
        get frames() { return this.d.frames; }
        // Frame k's scene, as the worker sent it (js/resim-worker.js, frame). In order only.
        next() {
            const f = this.d.frames[++this.k];
            for (const [list, kept] of [[f.u, this.units], [f.b, this.buildings]])
                for (const [id, d] of list || []) { if (d) kept.set(id, Object.assign({}, kept.get(id), d)); else kept.delete(id); }
            if (f.nodes) this.nodes = f.nodes;
            if (f.battles) this.battles = f.battles;
            const seats = this.d.seats.map(s => Object.assign({}, s, { units: [], buildings: [] })), by = new Map(seats.map(s => [s.seat, s]));
            this.units.forEach(u => by.get(u.o).units.push(u));
            this.buildings.forEach(b => by.get(b.o).buildings.push(b));
            return { seats, nodes: this.nodes, battles: this.battles, simNow: f.now, matchMs: f.ms };
        }
    }

    // A take on the analyzer's stage. `s` is the step, with fractions between two frames.
    class Stage {
        constructor(ui) { this.ui = ui; this.r = ui.game.renderer; this.rs = null; this.playing = true; }
        show(data, how) {
            const ui = this.ui, r = this.r;
            this.leave();
            this.how = how; this.over = false; this.free = false;
            this.take = new Take(data);
            ui.analyzer = ui.analyzer || new TranscriptAnalyzer(ui);
            ui.analyzer.load(data.lines.join('\n'), 'opening');
            ui.analyzer.autoCam = false;
            ui.anMountStage();
            // The shape anResimDraw keeps its entities in, with no worker behind it.
            const rs = this.rs = ui._anResim = { worker: { postMessage() {}, terminate() {} }, inputs: [], step: 0, target: 0, total: 0, busy: true, playing: true, speed: 2,
                status: 'running', checked: 0, ents: new Map(), problem: null, seekTo: null, marks: [], markAt: new Map(), checkpoint: null, loaded: null };
            r.resimPlaying = true; r.poseSource = null; r._ageSeen = null; r.ageSource = null;
            r._bannerFor = () => null;   // no town labels: this is a picture, not a board
            if (ui.game.sound) ui.game.sound.replayPace = () => (this.playing && !this.how.quiet ? 2 : 0);
            this.begin();
            let last = performance.now();
            const tick = now => {
                if (this.rs !== rs || ui._anResim !== rs) return;
                const dt = Math.min(100, now - last); last = now;
                if (this.playing && !this.over) this.advance(this.s + dt / 1000 * PACE);
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        }
        begin() {
            const F = this.take.frames;
            this.take.rewind(); this.rs.ents = new Map(); this.over = false;
            this.ui.anResimStage();
            if (this.take.d.plots && this.r.restoreGradedPlots) this.r.restoreGradedPlots(this.take.d.plots);
            this.s = F[0].s;
            this.draw(this.take.next(), null, true); this.aim();
            this.how.shown && requestAnimationFrame(() => requestAnimationFrame(() => this.how.shown()));
        }
        draw(scene, fx, jump) { this.rs.step = this.take.frames[this.take.k].s; this.rs.matchMs = scene.matchMs; this.light(); this.ui.anResimDraw(this.rs, scene, fx, jump); }
        advance(s) {
            const F = this.take.frames, T = this.take, end = Math.min(F[F.length - 1].s, this.how.until || Infinity);
            this.s = Math.min(s, end);
            while (T.k + 1 < F.length && F[T.k + 1].s <= this.s) this.draw(T.next(), F[T.k].fx, false);
            // Between two frames, a tenth of a second apart, units walk on in a straight line.
            const a = F[T.k], b = F[T.k + 1];
            if (b) {
                const q = (this.s - a.s) / (b.s - a.s);
                for (const [id, d] of b.u || []) {
                    const ent = this.rs.ents.get('u' + id), from = T.units.get(id);
                    if (!ent || !from || !d) continue;
                    if (d.x != null) ent.x = from.x + (d.x - from.x) * q;
                    if (d.z != null) ent.z = from.z + (d.z - from.z) * q;
                }
            }
            this.light(); this.aim();
            this.how.time && this.how.time(this.s);
            if (this.s >= end && !this.over) { this.over = true; this.how.end && this.how.end(); }
        }
        // The hour: the evening second at which the sun is as high as the moment wants it.
        light() {
            const m = this.how.moment;
            if (this.lit !== m) {
                const rest = this.r._sunRest || this.r.sunDir;
                this.lit = m; this.hour = 0;
                for (let t = 0; t < 360; t++) if (EngineSky.heavens(t, 'summer', rest).sun.el > m.sun) this.hour = t;
            }
            this.ui.game._environmentSeconds = this.hour + (this.s - m.peak) / PACE;
        }
        // Whoever takes the map takes the camera, until the moment starts again.
        aim() {
            if (this.free) return;
            const path = (narrow() && this.how.phone) || this.how.shots, [x, z, half, yaw, pitch] = cameraAt(path, this.s), r = this.r;
            r.cameraTarget.set(x, 0, z);
            r._halfH = half * (narrow() && !this.how.phone ? 1.25 : 1); r._yaw = yaw; r._pitch = pitch;
        }
        leave() {
            if (!this.rs) return;
            this.rs = null;
            delete this.r._bannerFor;
            this.ui.anResimStop(false);
        }
    }

    // ---- The page ------------------------------------------------------------------------
    let ui = null, stage = null, root = null, still = null, now = null, shown = -1, lang = 'en';
    const files = new Map();
    const W = () => WORDS[lang], momentOf = id => MOMENTS.find(m => m.id === id);
    const load = id => {
        if (!files.has(id)) files.set(id, fetch('openings/' + id + '.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { files.delete(id); throw e; }));
        return files.get(id);
    };
    const ICON = { pause: 'M8 5v14M16 5v14', play: 'M8 5l11 7-11 7z', on: 'M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14', off: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6 M22 9l-6 6' };
    const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
    const dot = seat => (ui && ui.teamDotHtml ? ui.teamDotHtml(seat, 15) : '');
    const phase = (...on) => ['op-live', 'op-over', 'op-front', 'op-fight'].forEach(c => document.body.classList.toggle(c, on.includes(c)));
    // Which part of the page the address asks for.
    const asked = () => { const q = new URLSearchParams(location.search); return q.has('match') ? 'analyzer' : momentOf(q.get('watch')) ? q.get('watch') : 'cover'; };
    // ?demo=1 and ?diag=1 stay in the address while a visitor moves about.
    function address(params) {
        const url = new URL(location.href), kept = ['demo', 'diag'].filter(k => url.searchParams.has(k)).map(k => [k, url.searchParams.get(k)]);
        url.search = ''; url.hash = '';
        for (const [k, v] of kept.concat(Object.entries(params))) url.searchParams.set(k, v);
        return url.pathname + url.search;
    }

    function build() {
        const w = W();
        if (root) root.remove();
        root = document.createElement('div');
        root.className = 'op-ui';
        const links = '<a href="' + esc(address({ match: MATCH, play: 1 })) + '" data-op="analyzer">' + esc(w.analyzer) + '</a>';
        root.innerHTML = '<header class="op-top"><button type="button" class="op-brand" data-op="cover">When Agents Rule</button><p>' + esc(w.sub) + '</p>'
            + '<nav><button type="button" data-op="cover">' + esc(w.all) + '</button>' + links + '</nav></header>'
            + '<section class="op-card"><p class="op-kick">' + esc(w.kick) + '</p><h1>When<br>Agents Rule</h1><p class="op-lead">' + esc(w.lead) + '</p>'
            + '<div class="op-go"><button type="button" data-op="watch" data-id="fall">' + esc(w.watch) + '</button>' + links + '</div>'
            + '<p class="op-more"><a href="' + VIDEO + '" target="_blank" rel="noopener">' + esc(w.video) + '</a><a href="' + REPO + '" target="_blank" rel="noopener">' + esc(w.source) + '</a>'
            + '<select aria-label="' + esc(w.language) + '">' + [['en', 'English'], ['de', 'Deutsch'], ['es', 'Español'], ['zh', '中文'], ['pt-BR', 'Português (Brasil)']].map(([k, n]) => '<option value="' + k + '"' + (k === lang ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></p></section>'
            + '<ol class="op-moments">' + MOMENTS.map(m => '<li><button type="button" data-op="watch" data-id="' + m.id + '"><img src="openings/' + m.id + '.jpg" alt="" width="480" height="270"><b>' + clock(m.at) + '</b><span>' + esc(w[m.id].name) + '</span></button></li>').join('') + '</ol>'
            + '<div class="op-wonder" role="status" hidden></div>'
            + '<section class="op-say"><div class="op-words" aria-live="polite"></div><div class="op-keys"><button type="button" data-op="pause"></button><button type="button" data-op="sound"></button></div><i class="op-line"><i></i></i></section>'
            + '<section class="op-end"><p></p><button type="button" data-op="again">' + esc(w.again) + '</button><button type="button" data-op="next">' + esc(w.next) + '</button><button type="button" data-op="onward">' + esc(w.onward) + '</button></section>';
        document.body.append(root);
        root.addEventListener('click', onClick);
        root.querySelector('select').addEventListener('change', e => { lang = e.target.value; if (typeof setUiLang === 'function') setUiLang(lang); else try { localStorage.setItem('uiLang', lang); } catch (_) {} build(); });
        shown = -1;
        keys();
        if (now) speak(now, stage && stage.rs ? stage.s : 0);
    }
    function picture(src, soft) {
        if (!still) { still = document.createElement('img'); still.className = 'op-still'; still.alt = ''; document.body.append(still); }
        still.classList.toggle('is-soft', !!soft);
        if (still.getAttribute('src') !== src) still.src = src;
    }
    function keys() {
        const paused = stage && !stage.playing, sound = ui && ui.game.sound, on = !!(sound && sound.enabled);
        const set = (op, icon, text) => { const b = root.querySelector('[data-op=' + op + ']'); b.innerHTML = svg(ICON[icon]); b.title = text; b.setAttribute('aria-label', text); };
        set('pause', paused ? 'play' : 'pause', paused ? W().play : W().pause);
        set('sound', on ? 'on' : 'off', on ? W().soundOff : W().soundOn);
    }
    // Who speaks at this step, and the Wonder's clock.
    function speak(m, s) {
        let i = 0;
        m.say.forEach((x, n) => { if (s >= x.s) i = n; });
        if (i !== shown) {
            shown = i;
            const x = m.say[i], p = SEATS[x.seat], box = root.querySelector('.op-words');
            box.innerHTML = '<div class="op-who">' + dot(x.seat) + '<b>' + esc(p.name) + '</b><span>' + esc(W().civ[p.civ]) + ', ' + esc(W()[m.id].act[i]) + '</span></div><q lang="en">' + esc(x.q) + '</q>';
            box.classList.remove('is-new'); void box.offsetWidth; box.classList.add('is-new');
        }
        const F = stage && stage.take && stage.take.frames, line = root.querySelector('.op-line > i');
        if (F) line.style.width = (100 * (s - F[0].s) / (F[F.length - 1].s - F[0].s)).toFixed(2) + '%';
        const box = root.querySelector('.op-wonder'), k = m.wonder;
        box.hidden = !k || !s;
        if (box.hidden) return;
        const left = k.falls ? k.left + (k.falls - s) / PACE : 600 - (s - k.raised) / PACE, down = k.falls && s >= k.falls;
        const text = down ? '<b>' + esc(W().fallen) + '</b>' : k.raised && s < k.raised ? '<span>' + esc(W().building) + '</span>' : '<span>' + esc(W().counting) + '</span> <b>' + clock(left) + '</b>';
        if (box._text !== text) { box._text = text; box.innerHTML = dot(2) + text; box.classList.toggle('is-down', !!down); }
    }

    function front() {
        now = null; shown = -1;
        document.body.classList.add('op');
        picture('openings/cover_' + (narrow() ? 'phone' : 'desktop') + '.jpg');
        phase('op-front');
        if (!stage) return;
        const m = momentOf(COVER.id);
        load(COVER.id).then(d => {
            if (now || asked() !== 'cover') return;
            stage.playing = true;
            stage.show(d, { moment: m, shots: COVER.shots, phone: COVER.phone, until: COVER.until, quiet: true, shown: () => document.body.classList.add('op-live'),
                // Back to the start under the still picture.
                end: () => { document.body.classList.remove('op-live'); setTimeout(() => { if (!now && stage.rs) stage.begin(); }, 1200); } });
        }).catch(() => {});   // the still picture stays
        keys();
    }
    function watch(id) {
        const m = now = momentOf(id);
        shown = -1;
        document.body.classList.add('op');
        picture('openings/' + id + '.jpg', true);
        phase('op-fight');
        root.querySelector('.op-end p').textContent = W()[id].end;
        speak(m, 0);
        if (!stage) return;
        load(id).then(d => {
            if (now !== m) return;
            stage.playing = true;
            stage.show(d, { moment: m, shots: m.shots, phone: m.phone, shown: () => { if (now === m) document.body.classList.add('op-live'); }, time: s => speak(m, s),
                end: () => { document.body.classList.add('op-over'); root.querySelector('.op-end [data-op=onward]').focus({ preventScroll: true }); } });
            window.dispatchEvent(new Event('resize'));
            keys();
        }).catch(e => { console.warn('[opening]', e); if (now === m) root.querySelector('.op-words').textContent = W().failed; });
    }
    function analyzer(query) {
        const q = new URLSearchParams(query), id = q.get('match') || MATCH;
        if (stage) stage.leave();
        now = null;
        document.body.classList.remove('op'); phase();
        ui.anOpen();
        window.dispatchEvent(new Event('resize'));
        ui.anLoadLinkedMatch(id, { t: q.get('t'), seat: q.get('seat'), turn: q.get('turn'), play: q.get('play') === '1' });
    }
    function route() {
        const to = asked();
        if (to === 'analyzer') { if (ui) analyzer(location.search); return; }
        if (ui) { ui.anStopPlay(); if (!stage.rs) ui.anResimStop(false); ui.showScreen('analyzeScreen'); }
        if (to === 'cover') front(); else watch(to);
    }
    function go(params) { history.pushState(null, '', address(params)); route(); }

    function onClick(e) {
        const b = e.target.closest('[data-op]');
        if (!b) return;
        const op = b.dataset.op;
        if (b.tagName === 'A') { if (e.ctrlKey || e.metaKey || e.shiftKey || !ui) return; e.preventDefault(); }
        if (op === 'watch') go({ watch: b.dataset.id });
        else if (op === 'cover') go({});
        else if (op === 'analyzer') go({ match: MATCH, play: 1 });
        else if (op === 'onward') go({ match: MATCH, t: clock(now.on), play: 1 });
        else if (op === 'next') go({ watch: MOMENTS[(MOMENTS.indexOf(now) + 1) % MOMENTS.length].id });
        else if (op === 'again') watch(now.id);
        else if (op === 'pause' && stage) { stage.playing = !stage.playing; keys(); }
        else if (op === 'sound' && ui && ui.game.sound) ui.game.sound.setEnabled(!ui.game.sound.enabled).catch(() => {}).finally(() => { keys(); ui.refreshSoundIcon(); });
    }

    // Called by js/boot.js once the game stands behind the page.
    function start(gameUi) {
        ui = gameUi; stage = new Stage(ui);
        document.getElementById('anViewport').addEventListener('pointerdown', () => { if (now) stage.free = true; });
        document.getElementById('anViewport').addEventListener('wheel', () => { if (now) stage.free = true; }, { passive: true });
        document.getElementById('anEmpty').style.display = 'none';
        document.getElementById('anBody').style.display = '';
        if (typeof getUiLang === 'function' && WORDS[getUiLang()]) lang = getUiLang();
        route();
        if (root) keys();
    }

    // `_stage` is for taking the still pictures in openings/ (the cover, the five thumbnails).
    const api = { start, MOMENTS, WORDS, COVER, Take, cameraAt, home: () => go({}), _stage: () => stage };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    window.WarOpening = api;
    if (typeof WAR_DEMO_ONLY === 'undefined' || !WAR_DEMO_ONLY) return;
    try { const saved = localStorage.getItem('uiLang'); if (WORDS[saved]) lang = saved; } catch (e) {}
    document.documentElement.lang = lang;
    build();
    if (asked() !== 'analyzer') route();
    window.addEventListener('popstate', route);
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && now) go({}); });
})();
