// Models side by side: one small bar chart a number, every model of the match, series or
// season in each of them, every bar as wide and as far from the next as in the other charts.
//
// Two sections that never mix. MEASURED is counted straight from the match (js/eval/ledger.js,
// _measured) and can be set beside another model's number. SCORED is what WAR's own formula
// makes of a match; it holds for this map, these opponents, these civilizations.
//
// Over several matches a bar is the mean of the matches, each match counting once, and the
// whisker runs from the lowest match to the highest. No DOM and no storage in here: it takes
// models with their matches and returns HTML.
(function (root, factory) {
    const api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.WarCompare = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    // In this order, by model and never by rank: a model keeps its colour in every chart.
    const INKS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];
    // More than eight models: one colour for all, the logo and the name tell them apart.
    const inkOf = (i, n) => n > INKS.length ? INKS[0] : INKS[i];
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const of = (n, total) => Number.isFinite(n) && total > 0 ? n / total : null;
    const kilo = v => v >= 9.95e6 ? (v / 1e6).toFixed(0) + 'M' : v >= 999500 ? (v / 1e6).toFixed(1) + 'M' : v >= 9950 ? (v / 1000).toFixed(0) + 'k' : v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(Math.round(v));
    const one = v => v.toFixed(1), pct = v => v === 0 ? '0 %' : v < .0995 ? (100 * v).toFixed(1) + ' %' : Math.round(100 * v) + ' %';
    const sum = a => a.reduce((x, y) => x + y, 0), fill = (s, ...v) => s.replace(/\{(\d)\}/g, (_, i) => v[i]);

    // Title, what is counted, why it is worth a look.
    const TEXT = {
        en: {
            calls: ['Tool calls per turn', 'only while a Town Center stands', 'How efficiently the model used the harness and its tools to reach its goals. Turns without a Town Center are left out: there may be nothing left to order.'],
            rejected: ['Rejected tool calls', 'share of all judged calls', 'How many tool calls failed because they were malformed or not usable in the given context. Each one is a wasted order.'],
            madeUp: ['Hallucinations', 'calls for things that do not exist', 'How often the model ordered a unit, building, place or command that does not exist. Shows how firmly it stays with the facts it was given.'],
            plans: ['Plans written', 'different plans per match', 'How often the model wrote down a new plan. Few plans can mean a steady course, many can mean quick adaptation or a lost thread.'],
            range: ['Range used', 'of units, buildings, techs in ages reached', 'How much of what its civilization offered the model really used, counted up to the highest age it reached. Shows whether it knows its options or repeats a few.'],
            ms: ['Latency per turn', 'seconds, median', 'How long a typical answer took, thinking included. In real time a slow answer meets a changed map. Depends on the hosting as well as on the model.'],
            out: ['Output tokens per turn', 'thinking included', 'How much the model wrote and thought for one turn. Drives waiting time and most of the price per answer.'],
            in: ['Input tokens per turn', 'prompt and game state', 'How much the model had to read for one turn. Grows with the length of the match and the size of its settlement.'],
            tokens: ['Tokens used', 'whole match', 'Everything the model read (dark) and wrote (bright), thinking included. Providers charge the two at different prices, so the cost needs both numbers.'],
            idle: ['Idle workers', 'share, only while a Town Center stands', 'How many workers stood around without an order. Shows how well the model keeps its whole economy in view.'],
            index: ['WAR Score', '0 to 100', 'All five skills below in one number, weighted the same way for every model. In a series this is the average of the matches; Pooled WAR on the scoreboard merges their raw data and can differ by a few points.'],
            grounding: ['Grounding', '0 to 100', 'How well the orders fit the rules and the real situation. Invented things and repeated mistakes cost extra.'],
            macro: ['Macro & Agency', '0 to 100', 'How well the model grew its economy, kept its workers busy and used its orders.'],
            spatial: ['Spatial', '0 to 100', 'How well the model scouted the map, found its rivals and chose places.'],
            tactical: ['Tactical', '0 to 100', 'What the model destroyed against what it lost, and how quickly it answered attacks.'],
            strategy: ['Strategy', '0 to 100', 'How much power the model held against its rivals during the match, and where it finished.'],
            title: 'Models side by side', series: 'all matches together', perMatch: 'average per match',
            measured: ['Measured', 'Counted directly from the match. Comparable between models.'], scored: ['Scored by WAR', 'WAR’s own formula. Valid for this setup: map, opponents, civilizations.'],
            up: 'higher is better', down: 'lower is better', none: 'no data', count: '{0} of {1}', turns: '{0} in {1} turns', split: 'input {0}, output {1}', parts: ['in', 'out'], span: 'lowest {0}, highest {1}, {2} matches',
            key: 'Bar = average of all matches, line = lowest to highest match. Tokens used = sum.'
        },
        de: {
            calls: ['Tool-Aufrufe pro Zug', 'nur solange ein Dorfzentrum steht', 'Wie effizient das Modell Harness und Tools genutzt hat, um seine Ziele zu erreichen. Züge ohne Dorfzentrum zählen nicht: Dann gibt es oft nichts mehr zu befehlen.'],
            rejected: ['Abgelehnte Tool-Aufrufe', 'Anteil aller gewerteten Aufrufe', 'Wie viele Tool-Aufrufe scheiterten, weil sie fehlerhaft oder in der Situation nicht anwendbar waren. Jeder davon ist ein verschenkter Befehl.'],
            madeUp: ['Halluzinationen', 'Aufrufe mit etwas, das es nicht gibt', 'Wie oft das Modell eine Einheit, ein Gebäude, einen Ort oder einen Befehl genannt hat, den es nicht gibt. Zeigt, wie fest es bei den gegebenen Fakten bleibt.'],
            plans: ['Geschriebene Pläne', 'verschiedene Pläne pro Partie', 'Wie oft das Modell einen neuen Plan notiert hat. Wenige können einen stetigen Kurs bedeuten, viele schnelle Anpassung oder einen verlorenen Faden.'],
            range: ['Genutzte Vielfalt', 'der Einheiten, Gebäude, Techniken erreichter Zeitalter', 'Wie viel vom Angebot seiner Zivilisation das Modell wirklich genutzt hat, gezählt bis zum höchsten erreichten Zeitalter. Zeigt, ob es seine Möglichkeiten kennt oder wenige wiederholt.'],
            ms: ['Latenz pro Zug', 'Sekunden, Median', 'Wie lange eine typische Antwort gedauert hat, Denken eingeschlossen. In Echtzeit trifft eine langsame Antwort auf eine veränderte Karte. Hängt auch vom Hosting ab.'],
            out: ['Ausgabetoken pro Zug', 'Denken eingeschlossen', 'Wie viel das Modell pro Zug geschrieben und gedacht hat. Bestimmt die Wartezeit und den größten Teil des Preises einer Antwort.'],
            in: ['Eingabetoken pro Zug', 'Prompt und Spielstand', 'Wie viel das Modell pro Zug lesen musste. Wächst mit der Länge der Partie und der Größe der Siedlung.'],
            tokens: ['Token insgesamt', 'ganze Partie', 'Alles, was das Modell gelesen (dunkel) und geschrieben hat (hell), Denken eingeschlossen. Anbieter berechnen beides zu verschiedenen Preisen, für die Kosten braucht man also beide Zahlen.'],
            idle: ['Untätige Arbeiter', 'Anteil, nur solange ein Dorfzentrum steht', 'Wie viele Arbeiter ohne Auftrag herumstanden. Zeigt, wie gut das Modell seine ganze Wirtschaft im Blick behält.'],
            index: ['WAR-Score', '0 bis 100', 'Alle fünf Fähigkeiten in einer Zahl, für jedes Modell gleich gewichtet. In einer Serie ist das der Durchschnitt der Partien; der WAR-Gesamtwert in der Rangliste fasst deren Rohdaten zusammen und kann um einige Punkte abweichen.'],
            grounding: ['Regelkenntnis', '0 bis 100', 'Wie gut die Befehle zu den Regeln und zur echten Lage passen. Erfundenes und wiederholte Fehler kosten extra.'],
            macro: ['Makro & Initiative', '0 bis 100', 'Wie gut das Modell seine Wirtschaft ausgebaut, Arbeiter beschäftigt und seine Befehle genutzt hat.'],
            spatial: ['Raum & Nebel', '0 bis 100', 'Wie gut das Modell die Karte erkundet, Gegner gefunden und Orte gewählt hat.'],
            tactical: ['Taktik', '0 bis 100', 'Was das Modell zerstört und was es verloren hat, und wie schnell es auf Angriffe geantwortet hat.'],
            strategy: ['Strategie', '0 bis 100', 'Wie viel Stärke das Modell im Lauf der Partie gegenüber seinen Gegnern hielt und welchen Platz es erreichte.'],
            title: 'Modelle im Vergleich', series: 'alle Partien zusammen', perMatch: 'Durchschnitt pro Partie',
            measured: ['Gemessen', 'Direkt aus der Partie gezählt. Zwischen Modellen vergleichbar.'], scored: ['Von WAR bewertet', 'WARs eigene Formel. Gilt für diesen Aufbau: Karte, Gegner, Zivilisationen.'],
            up: 'höher ist besser', down: 'niedriger ist besser', none: 'keine Daten', count: '{0} von {1}', turns: '{0} in {1} Zügen', split: 'Eingabe {0}, Ausgabe {1}', parts: ['Ein', 'Aus'], span: 'niedrigster {0}, höchster {1}, {2} Partien',
            key: 'Balken = Durchschnitt aller Partien, Linie = niedrigste bis höchste Partie. Token insgesamt = Summe.'
        },
        es: {
            calls: ['Llamadas por turno', 'solo con un Centro urbano en pie', 'Con qué eficiencia usó el modelo el arnés y sus herramientas para lograr sus objetivos. No cuentan los turnos sin Centro urbano: puede que no quede nada que ordenar.'],
            rejected: ['Llamadas rechazadas', 'parte de las llamadas evaluadas', 'Cuántas llamadas fallaron por estar mal formadas o no ser aplicables en ese contexto. Cada una es una orden perdida.'],
            madeUp: ['Alucinaciones', 'llamadas que nombran algo inexistente', 'Con qué frecuencia ordenó una unidad, un edificio, un lugar o un comando que no existe. Muestra si se atiene a los datos recibidos.'],
            plans: ['Planes escritos', 'planes distintos por partida', 'Con qué frecuencia anotó un plan nuevo. Pocos pueden indicar un rumbo firme; muchos, adaptación rápida o haber perdido el hilo.'],
            range: ['Variedad usada', 'de unidades, edificios y técnicas de las edades alcanzadas', 'Cuánto de lo que ofrecía su civilización usó de verdad, hasta la edad más alta alcanzada. Muestra si conoce sus opciones o repite unas pocas.'],
            ms: ['Latencia por turno', 'segundos, mediana', 'Cuánto tardó una respuesta típica, razonamiento incluido. En tiempo real, una respuesta lenta llega a un mapa que ya cambió. Depende también del servidor.'],
            out: ['Tokens de salida por turno', 'razonamiento incluido', 'Cuánto escribió y razonó el modelo en un turno. Determina la espera y la mayor parte del precio de cada respuesta.'],
            in: ['Tokens de entrada por turno', 'prompt y estado del juego', 'Cuánto tuvo que leer el modelo en un turno. Crece con la duración de la partida y el tamaño del asentamiento.'],
            tokens: ['Tokens en total', 'toda la partida', 'Todo lo que el modelo leyó (oscuro) y escribió (claro), razonamiento incluido. Los proveedores cobran cada parte a un precio distinto: para el coste hacen falta las dos cifras.'],
            idle: ['Trabajadores inactivos', 'parte, solo con un Centro urbano en pie', 'Cuántos trabajadores estaban sin orden. Muestra si el modelo controla toda su economía.'],
            index: ['WAR Score', '0 a 100', 'Las cinco capacidades en un número, con los mismos pesos para todos los modelos. En una serie es la media de las partidas; el WAR combinado de la clasificación une sus datos y puede variar unos puntos.'],
            grounding: ['Dominio de reglas', '0 a 100', 'Si las órdenes respetan las reglas y la situación real. Lo inventado y los errores repetidos cuestan más.'],
            macro: ['Macro e Iniciativa', '0 a 100', 'Cómo hizo crecer su economía, ocupó a sus trabajadores y aprovechó sus órdenes.'],
            spatial: ['Espacial', '0 a 100', 'Cómo exploró el mapa, encontró a sus rivales y eligió lugares.'],
            tactical: ['Táctica', '0 a 100', 'Lo que destruyó frente a lo que perdió, y con qué rapidez respondió a los ataques.'],
            strategy: ['Estrategia', '0 a 100', 'Cuánto poder mantuvo frente a sus rivales durante la partida y en qué puesto terminó.'],
            title: 'Modelos lado a lado', series: 'todas las partidas juntas', perMatch: 'media por partida',
            measured: ['Medido', 'Contado directamente en la partida. Comparable entre modelos.'], scored: ['Puntuado por WAR', 'Fórmula propia de WAR. Válida para esta configuración: mapa, rivales, civilizaciones.'],
            up: 'más es mejor', down: 'menos es mejor', none: 'sin datos', count: '{0} de {1}', turns: '{0} en {1} turnos', split: 'entrada {0}, salida {1}', parts: ['ent.', 'sal.'], span: 'mínimo {0}, máximo {1}, {2} partidas',
            key: 'Barra = media de todas las partidas, línea = de la partida más baja a la más alta. Tokens en total = suma.'
        },
        zh: {
            calls: ['每回合工具调用', '仅计城镇中心存在时', '模型为达成目标使用框架和工具的效率。没有城镇中心的回合不计入，因为可能已无事可下令。'],
            rejected: ['被拒绝的工具调用', '占全部已判定调用', '有多少工具调用因格式错误或不适用于当时情境而失败。每一次都是浪费的指令。'],
            madeUp: ['幻觉', '调用了不存在的对象', '模型下令使用不存在的单位、建筑、地点或命令的频率。体现它是否忠于所给事实。'],
            plans: ['写下的计划', '每局不同计划数', '模型写下新计划的频率。少可能意味着方向稳定，多可能意味着快速调整或失去头绪。'],
            range: ['使用范围', '已达时代的单位、建筑与科技', '模型实际用到了其文明所提供内容的多少，计至达到的最高时代。体现它是否了解自己的选择。'],
            ms: ['每回合延迟', '秒，中位数', '一次典型回复所需时间，含思考。实时对局中，回复慢时地图已经变化。也取决于部署环境。'],
            out: ['每回合输出词元', '含思考', '模型每回合写出和思考的量。决定等待时间和每次回复的大部分费用。'],
            in: ['每回合输入词元', '提示词与游戏状态', '模型每回合需要读取的量。随对局时长和聚落规模增长。'],
            tokens: ['词元总用量', '整局', '模型读取（深色）和写出（浅色）的全部内容，含思考。供应商对两者的定价不同，计算费用需要这两个数字。'],
            idle: ['闲置工人', '占比，仅计城镇中心存在时', '有多少工人没有任务。体现模型能否兼顾整个经济。'],
            index: ['WAR 评分', '0 至 100', '五项能力合成一个数字，所有模型权重相同。系列赛中为各局平均；排名表的综合 WAR 合并原始数据，可能相差几分。'],
            grounding: ['规则掌握', '0 至 100', '指令是否符合规则和实际局势。虚构内容和重复错误扣分更多。'],
            macro: ['运营与能动', '0 至 100', '发展经济、安排工人和利用指令的能力。'],
            spatial: ['空间与视野', '0 至 100', '侦察地图、发现对手和选择地点的能力。'],
            tactical: ['战术', '0 至 100', '摧毁与损失的对比，以及应对攻击的速度。'],
            strategy: ['战略', '0 至 100', '对局过程中相对对手的实力，以及最终名次。'],
            title: '模型并列比较', series: '所有对局合计', perMatch: '每局平均',
            measured: ['实测', '直接从对局中统计，可在模型之间比较。'], scored: ['WAR 评分项', 'WAR 自有公式，仅适用于本次设置：地图、对手、文明。'],
            up: '越高越好', down: '越低越好', none: '无数据', count: '{0} / {1}', turns: '{1} 回合中 {0} 个', split: '输入 {0}，输出 {1}', parts: ['输入', '输出'], span: '最低 {0}，最高 {1}，共 {2} 局',
            key: '柱 = 各局平均，线 = 最低至最高的一局。词元总用量 = 合计。'
        },
        'pt-BR': {
            calls: ['Chamadas por turno', 'só com um Centro da Cidade de pé', 'Com que eficiência o modelo usou o harness e suas ferramentas para alcançar os objetivos. Turnos sem Centro da Cidade ficam de fora: pode não haver mais nada para ordenar.'],
            rejected: ['Chamadas rejeitadas', 'parte de todas as chamadas avaliadas', 'Quantas chamadas de ferramentas falharam por estarem malformadas ou por não servirem naquela situação. Cada uma é uma ordem desperdiçada.'],
            madeUp: ['Alucinações', 'chamadas para algo que não existe', 'Com que frequência o modelo citou uma unidade, construção, lugar ou comando que não existe. Mostra se ele se mantém fiel aos fatos que recebeu.'],
            plans: ['Planos escritos', 'planos diferentes por partida', 'Com que frequência o modelo anotou um novo plano. Poucos planos podem indicar um rumo firme; muitos, adaptação rápida ou perda do fio.'],
            range: ['Variedade usada', 'de unidades, construções e tecnologias das eras alcançadas', 'Quanto do que a civilização oferecia o modelo realmente usou, contado até a era mais alta que alcançou. Mostra se ele conhece suas opções ou repete poucas.'],
            ms: ['Latência por turno', 'segundos, mediana', 'Quanto tempo levou uma resposta típica, com o raciocínio incluído. Em tempo real, uma resposta lenta encontra um mapa já mudado. Depende também da hospedagem do modelo.'],
            out: ['Tokens de saída por turno', 'raciocínio incluído', 'Quanto o modelo escreveu e raciocinou em um turno. Determina o tempo de espera e a maior parte do preço de cada resposta.'],
            in: ['Tokens de entrada por turno', 'prompt e estado do jogo', 'Quanto o modelo teve de ler em um turno. Cresce com a duração da partida e o tamanho do povoado.'],
            tokens: ['Tokens no total', 'partida inteira', 'Tudo o que o modelo leu (escuro) e escreveu (claro), raciocínio incluído. Os provedores cobram cada parte a um preço diferente: para o custo são necessários os dois números.'],
            idle: ['Trabalhadores ociosos', 'parte, só com Centro da Cidade de pé', 'Quantos trabalhadores ficaram parados sem ordem. Mostra se o modelo mantém toda a economia à vista.'],
            index: ['Pontuação WAR', '0 a 100', 'As cinco habilidades abaixo em um só número, com os mesmos pesos para todos os modelos. Em uma série, é a média das partidas; o WAR combinado da classificação junta os dados brutos e pode diferir em alguns pontos.'],
            grounding: ['Respeito às regras', '0 a 100', 'Quão bem as ordens respeitam as regras e a situação real. Coisas inventadas e erros repetidos custam mais.'],
            macro: ['Macro e iniciativa', '0 a 100', 'Quão bem o modelo desenvolveu a economia, manteve os trabalhadores ocupados e usou suas ordens.'],
            spatial: ['Espacial', '0 a 100', 'Quão bem o modelo explorou o mapa, encontrou os rivais e escolheu lugares.'],
            tactical: ['Tática', '0 a 100', 'O que o modelo destruiu em comparação com o que perdeu, e com que rapidez respondeu aos ataques.'],
            strategy: ['Estratégia', '0 a 100', 'Quanto poder o modelo teve diante dos rivais durante a partida e em que lugar terminou.'],
            title: 'Modelos lado a lado',
            series: 'todas as partidas juntas',
            perMatch: 'média por partida',
            measured: ['Medido', 'Contado diretamente na partida. Comparável entre modelos.'],
            scored: ['Avaliado pelo WAR', 'Fórmula própria do WAR. Vale para esta configuração: mapa, adversários, civilizações.'],
            up: 'quanto maior, melhor',
            down: 'quanto menor, melhor',
            none: 'sem dados',
            count: '{0} de {1}',
            turns: '{0} em {1} turnos',
            split: 'entrada {0}, saída {1}', parts: ['ent.', 'saí.'],
            span: 'mínimo {0}, máximo {1}, {2} partidas',
            key: 'Barra = média de todas as partidas, linha = da menor à maior partida. Tokens no total = soma.'
        }
    };
    const textOf = lang => Object.prototype.hasOwnProperty.call(TEXT, lang) ? TEXT[lang] : TEXT.en;

    // What a seat's profile contributes to the charts: small enough to be kept with a season entry.
    // A harness reports no tokens; those charts say so instead of drawing a zero.
    function facts(seat) {
        const m = seat && seat.measured;
        if (!m) return null;
        const e = seat.efficiency || {}, t = e.tokens, r = m.range;
        return {
            turns: m.turns, calls: m.calls, callTurns: m.callTurns, judged: m.judged, rejected: m.rejected, madeUp: m.madeUp, plans: m.plans,
            idle: Math.round(1000 * m.idleSum) / 1000, idleTurns: m.idleTurns,
            used: r ? sum(Object.values(r).map(x => x[0])) : null, open: r ? sum(Object.values(r).map(x => x[1])) : null,
            in: t ? t.promptTotal : null, out: t ? t.completionTotal : null, told: t ? t.n : null, ms: e.latencyMs ? e.latencyMs.median : null
        };
    }
    // One match of a kept entry (js/eval/season.js, a saved series). Entries kept before the
    // counts were taken still have refused calls, tokens and latency; the rest stays empty.
    function ofSeat(s) {
        const f = s.facts, st = s.stats, e = s.eff, sc = s.scores || {}, quiet = s.warmup || s.decisions === 0;
        const old = f ? null : {
            turns: st ? st.turns : null, judged: st && st.rated ? st.rated : null, rejected: st ? st.constraint + st.reference : null, madeUp: st ? st.reference : null,
            in: e ? e.promptTokens : null, out: e ? e.completionTokens : null, told: e ? e.decisions : null, ms: s.latencyMs
        };
        return Object.assign({}, f || old, { rank: s.rank, scores: quiet ? {} : {
            index: sc.index, grounding: sc.grounding, macro: sc.macro, spatial: sc.spatial, tactical: sc.tactical, strategy: sc.strategy } });
    }

    const count = (a, b) => (m, L) => fill(L.count, sum(m.map(x => x[a] || 0)), sum(m.map(x => x[b] || 0)));
    const total = f => f.in == null || f.out == null ? null : f.in + f.out;
    // better: 1 more is better, -1 less is better, 0 neither, it only describes the model.
    const MEASURED = [
        { key: 'calls', better: 0, of: f => of(f.calls, f.callTurns), text: v => v.toFixed(2) },
        { key: 'rejected', better: -1, of: f => of(f.rejected, f.judged), text: pct, note: count('rejected', 'judged'), least: .05 },
        { key: 'madeUp', better: -1, of: f => of(f.madeUp, f.judged), text: pct, note: count('madeUp', 'judged'), least: .05 },
        { key: 'plans', better: 0, of: f => f.plans, text: v => Number.isInteger(v) ? String(v) : one(v), note: (m, L) => fill(L.turns, sum(m.map(x => x.plans || 0)), sum(m.map(x => x.turns || 0))) },
        { key: 'range', better: 1, of: f => of(f.used, f.open), text: pct, note: count('used', 'open'), top: 1 },
        { key: 'idle', better: -1, of: f => of(f.idle, f.idleTurns), text: pct },
        { key: 'ms', better: -1, of: f => f.ms == null ? null : f.ms / 1000, text: v => v < 10 ? one(v) : v.toFixed(0) },
        { key: 'out', better: -1, of: f => of(f.out, f.told), text: kilo },
        { key: 'in', better: -1, of: f => of(f.in, f.told), text: kilo },
        // Neither way: a seat that falls early has read and written less.
        { key: 'tokens', better: 0, of: total, text: kilo, whole: true, parts: [f => f.in, f => f.out], note: (m, L) => fill(L.split, kilo(sum(m.map(x => x.in || 0))), kilo(sum(m.map(x => x.out || 0)))) }
    ];
    const SCORED = ['index', 'grounding', 'macro', 'spatial', 'tactical', 'strategy']
        .map(key => ({ key, better: 1, of: f => f.scores[key], text: v => v.toFixed(0), top: 100, lead: key === 'index' }));

    const niceTop = v => { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(x => n <= x + 1e-9) * p; };
    function values(spec, model) {
        const v = model.matches.map(spec.of).filter(x => x != null && isFinite(x));
        return v.length ? { mean: sum(v) / v.length, lo: Math.min(...v), hi: Math.max(...v), n: v.length } : null;
    }
    // Cut in the middle: the end of a model's name is its version.
    const brief = s => s.length > 20 ? s.slice(0, 13) + '…' + s.slice(-5) : s;
    // `mark` is a CSS class that carries the logo once for a whole file; `logo` an address.
    const face = (m, px) => m.mark ? `<i class="cmp-logo ${esc(m.mark)}" style="width:${px}px;height:${px}px"></i>`
        : m.logo ? `<img class="model-logo" src="${esc(m.logo)}" width="${px}" height="${px}" alt="">`
        : `<i class="cmp-dot" style="background:${m.ink};width:${px * .6}px;height:${px * .6}px"></i>`;

    // Every model in one chart, in the order they came in: the same place in every chart of the
    // page, so a model is found once and not again in each chart (asp67, b1528). A model
    // without this number keeps its place too.
    function chart(spec, models, L = TEXT.en) {
        const [title, unit, why] = spec.title ? [spec.title, spec.unit, ''] : L[spec.key];
        const most = Math.max(...models.map(m => m.matches.length));
        // A sum compares only models with the same number of matches, all of them counted.
        const add = spec.whole && most > 1 && models.every(m => { const v = values(spec, m); return m.matches.length === most && (!v || v.n === most); });
        const rows = models.map(m => {
            const v = values(spec, m), all = v && add ? v.mean * v.n : 0;
            // The two halves of a bar, of the same matches the bar is made of, so they add up to it.
            const told = v && spec.parts ? m.matches.filter(x => spec.of(x) != null) : [];
            const parts = told.length ? spec.parts.map(p => sum(told.map(p)) / (add ? 1 : told.length)) : null;
            return { m, parts, v: v && add ? { mean: all, lo: all, hi: all, n: 1 } : v };
        });
        const top = spec.top || niceTop(Math.max(spec.least || 0, ...rows.map(r => r.v ? r.v.hi : 0)));
        const y = v => (100 * Math.min(1, v / top)).toFixed(2) + '%';
        const bars = rows.map(({ m, v, parts }) => {
            const name = `${face(m, 22)}<em><span>${esc(brief(m.name))}</span></em></div>`;
            if (!v) return `<div class="cmp-bar is-none" title="${esc(m.name)}: ${esc(L.none)}"><div class="cmp-plot"><span>${esc(L.none)}</span></div><b>–</b><small>&nbsp;</small>${name}`;
            const note = spec.note ? spec.note(m.matches, L) : '';
            const tip = `${m.name}\n${title}: ${spec.text(v.mean)}` + (v.n > 1 ? '\n' + fill(L.span, spec.text(v.lo), spec.text(v.hi), v.n) : '') + (note ? '\n' + note : '');
            return `<div class="cmp-bar" title="${esc(tip)}"><div class="cmp-plot">`
                + (parts ? `<u class="is-under" style="height:${y(parts[0])};background:${m.ink}"></u><u class="is-over" style="bottom:${y(parts[0])};height:${y(parts[1])};background:${m.ink}"></u>`
                    : `<u style="height:${y(v.mean)};background:${m.ink}"></u>`)
                + (v.n > 1 ? `<s style="bottom:${y(v.lo)};height:${(100 * (Math.min(1, v.hi / top) - Math.min(1, v.lo / top))).toFixed(2)}%"></s>` : '')
                + `</div><b>${esc(spec.text(v.mean))}</b>${parts ? parts.map((p, i) => `<small>${esc(L.parts[i] + ' ' + spec.text(p))}</small>`).join('')
                    : `<small>${v.n > 1 ? esc(spec.text(v.lo).replace(' %', '') + '–' + spec.text(v.hi)) : '&nbsp;'}</small>`}${name}`;
        }).join('');
        const dir = spec.better ? `<span class="cmp-dir">${spec.better > 0 ? '↑ ' + L.up : '↓ ' + L.down}</span>` : '';
        const what = !spec.whole || most < 2 ? unit : add ? L.series : L.perMatch;
        const head = why ? `<b><span tabindex="0" role="button" aria-description="${esc(why)}" data-wr-help>${esc(title)}</span></b>` : `<b>${esc(title)}</b>`;
        return `<figure class="cmp-chart${spec.lead ? ' is-lead' : ''}${spec.parts ? ' is-split' : ''}"><figcaption>${head}<small>${esc(what)}</small>${dir}</figcaption><div class="cmp-bars">${bars}</div></figure>`;
    }
    // Wide enough for a column of the same width a model, in every chart of the page.
    const grid = (n, charts, three) => `<div class="cmp-grid${three ? ' is-three' : ''}" style="--w:${Math.max(216, 52 * n + 36)}px">${charts}</div>`;

    // models: [{ name, logo, ink, matches: [ofSeat(...), ...] }], in the order of the scoreboard
    function html(models, lang) {
        const list = models.filter(m => m.matches.length).map(m => m.ink ? m : Object.assign({}, m, { ink: inkOf(models.indexOf(m), models.length) })), L = textOf(lang);
        if (!list.length) return '';
        const part = (id, specs) => `<div class="cmp-part"><div class="cmp-head"><h4>${esc(L[id][0])}</h4><p>${esc(L[id][1])}</p></div>${grid(list.length, specs.map(s => chart(s, list, L)).join(''), id === 'scored')}</div>`;
        return `<div class="cmp">${part('measured', MEASURED)}${part('scored', SCORED)}`
            + (list.some(m => m.matches.length > 1) ? `<p class="cmp-key"><i></i> ${esc(L.key)}</p>` : '') + '</div>';
    }
    return { INKS, inkOf, TEXT, MEASURED, SCORED, facts, ofSeat, values, chart, grid, html, face, esc };
});
