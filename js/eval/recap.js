// Match facts only. Never infer victory from power, the WAR index or a row's position.
(function (root) {
    const number = x => Number.isFinite(x) ? x : null;
    const axes = ['grounding','macro','spatial','tactical','strategy'];
    // Pick a reproducible example, favouring the most frequent refusal.
    // Count orders, but link to the seat's actual recorded decision numbers.
    function example(g, turns) {
        const counts = new Map();
        for (const e of g.errors || []) {
            if (!Number.isSafeInteger(e.turn) || e.turn < 1) continue;
            const key = e.code || e.cls;
            const item = counts.get(key) || {code:e.code, cls:e.cls, turn:e.turn, count:0};
            item.count++;
            counts.set(key,item);
        }
        const item = [...counts.values()].sort((a,b)=>b.count-a.count || a.turn-b.turn)[0];
        if (!item) return null;
        const i = turns.findIndex(t=>t.turn===item.turn);
        const next = i>=0 && turns[i+1];
        if (next && Number.isSafeInteger(next.turn) && next.turn>0) {
            item.next = next.turn;
            const outcomes = next.outcomes || [];
            if (item.code && outcomes.some(o=>o.code===item.code && ['invalid','avoidable'].includes(o.verdict)))
                item.again = true;
            if (outcomes.length && outcomes.length===next.commands && outcomes.every(o=>o.action && o.verdict))
                item.accepted = outcomes.filter(o=>o.verdict==='ok' && o.action!=='wait').length;
        }
        return item;
    }
    function match(ledger) {
        if (!ledger || !ledger.results) return null;
        const rows = ledger.results.ranking || [];
        const seats = ledger.profile().seats.map(s => {
            const row = rows.find(r => r.id === s.id) || {};
            const g = s.grounding, e = s.efficiency, t = s.tactical;
            const judged = g.rated > 0;
            const turns = (ledger.seats?.get?.(s.id)?.turns || []).slice().sort((a,b)=>a.turn-b.turn);
            const nextTurn = {};
            for (let i=1;i<turns.length;i++) if (Number.isSafeInteger(turns[i].turn) && turns[i].turn>0)
                nextTurn[turns[i-1].turn]=turns[i].turn;
            const scores = axes.map(key=>s.decisions ? number(s[key]?.score) : null);
            // Do not display a prior alone as observed combat or rule following.
            if (!judged) scores[0] = null;
            if (!(t.exchange != null || (t.judged && (t.episodes || t.wonders)))) scores[3] = null;
            return {
                name: s.name || s.model || s.id, id: s.id, seat: s.seat, civ: s.civ,
                decisions: s.decisions, rank: number(row.rank), winner: !!row.winner,
                warmup: !!s.warmup, scores, battles: number(t.battles),
                lead: s.strategy?.leadShare==null ? null : number(100*s.strategy.leadShare),
                example: example(g,turns), nextTurn,
                power: number(row.power), ok: judged ? g.okNonWait : null, rated: judged ? g.rated : null,
                rate: judged ? 100*g.okNonWait/g.rated : null,
                coverage: number(s.spatial.maxExplored),
                idle: s.macro.idleTurns && Number.isFinite(s.macro.avgIdle) ? 100*s.macro.avgIdle : null,
                raids: t.judged ? t.episodes : null, replies: t.judged ? t.atOnce : null,
                median: number(e.latencyMs?.median), p90: number(e.latencyMs?.p90),
                tokens: number(e.outputPerValidOrder),
                errors: [...new Set((g.errors || []).map(x => x.turn).filter(x => Number.isSafeInteger(x) && x > 0))].sort((a,b) => a-b)
            };
        });
        const winners = seats.filter(s => s.winner);
        const winner = winners.length === 1 ? winners[0] : null;
        // A tie or missing observation cannot name a sole leader.
        function best(key, sign = 1) {
            if (seats.length < 2 || seats.some(s => s[key] == null || !s.decisions || s.warmup)) return null;
            const list = seats.slice().sort((a,b) => sign*(b[key]-a[key]));
            return list[0][key] === list[1][key] ? null : list[0];
        }
        return { seats, winner, outcome: ledger.results.outcome, power: best('power'),
            accuracy: best('rate'), fast: best('median',-1), explored: best('coverage') };
    }

    const words = {
        en: ['Match recap','Winner','Held the Wonder','Most power at the finish','Highest acceptance rate','Fastest median reply','Most ground explored','Orders accepted','Map explored','Idle workers','Immediate raid responses','No raids','Typical reply / slowest 10% from','Output tokens per accepted order','Final power','Review failed orders','Turn','One match. Orders exclude waits and contested actions. Reply times include the serving setup. A single raid gives little evidence.','Series recap','First places','Finishes','Repeated games on the same map are linked. Treat this as a description of this series.','Decisions','No recorded winner','Missing data','Next decision'],
        de: ['Spielbilanz','Sieger','Weltwunder gehalten','Höchste Stärke am Ende','Höchste Annahmequote','Schnellste Antwort im Median','Größtes erkundetes Gebiet','Angenommene Befehle','Karte erkundet','Untätige Arbeiter','Sofort auf Überfälle reagiert','Keine Überfälle','Median / langsamste 10 % ab','Ausgabetoken je angenommenem Befehl','Stärke am Ende','Fehler prüfen','Zug','Ein Spiel. Warten und umkämpfte Aktionen zählen nicht. Antwortzeiten hängen auch vom Server ab. Ein Überfall sagt wenig aus.','Serienbilanz','Erste Plätze','Plätze','Spiele auf derselben Karte hängen zusammen. Die Werte beschreiben diese Serie.','Entscheidungen','Kein Sieger verzeichnet','Fehlende Daten','Nächste Entscheidung'],
        es: ['Resumen de partida','Ganador','Defendió la Maravilla','Mayor poder final','Mayor tasa de aceptación','Respuesta mediana más rápida','Más terreno explorado','Órdenes aceptadas','Mapa explorado','Trabajadores inactivos','Respuestas inmediatas a incursiones','Sin incursiones','Mediana / 10 % más lento desde','Tokens de salida por orden aceptada','Poder final','Revisar errores','Turno','Una partida. Se excluyen esperas y órdenes disputadas. Los tiempos dependen del servidor. Una incursión aporta poca evidencia.','Resumen de serie','Primeros puestos','Puestos','Las partidas en el mismo mapa están relacionadas. Estos datos describen esta serie.','Decisiones','Sin ganador registrado','Sin datos','Siguiente decisión'],
        zh: ['对局回顾','获胜者','守住奇观','最终实力最高','指令接受率最高','回复中位时间最短','探索最多','已接受指令','地图探索率','闲置工人','遇袭后立即响应','未受袭','中位数 / 最慢 10% 起点','每条已接受指令的输出词元','最终实力','查看失败指令','回合','仅一局。排除等待和有争议的指令。回复时间也受服务器影响。一次袭击不足以得出结论。','系列赛回顾','第一名次数','名次','同一地图上的多局比赛相互关联。结果仅描述本系列赛。','决策次数','未记录获胜者','缺少数据','下一次决策']
    };
    const labels = () => words[typeof getUiLang === 'function' ? getUiLang() : 'en'] || words.en;
    const percent = v => v == null ? '—' : v.toFixed(1)+'%';
    const seconds = v => v == null ? '—' : (v/1000).toFixed(1)+' s';
    const copy = {
        en: {
            evidence:["Does the lead hold up?", "Each map or difficulty shows the average point gap after both models played every seat. A dash means some scores or seats were missing.", "Score gap", "Approx. 95% interval", "Each map counts once. If the range includes a tie, the lead is unclear. With few maps these estimates are fragile. A dash means the gap was incomplete or showed too little variation to estimate uncertainty.", "An interval needs at least three maps with matching verified settings, complete rotations and measurable variation.", "Unclear", "Favors"],
            filter:'Head-to-head', allLevels:'All difficulties', terrain:{easy:'Summer',medium:'Winter',hard:'Desert'},
            observed:['Higher order acceptance rate','Lower share of idle workers','Explored more of the map','Led or tied for power more often'],
            vs:'vs', edge:'Largest average lead', trace:'Compare individual rounds', round:'Round', setup:'Seat & civilization', maps:'Different map seeds', missingSeed:'Seed history incomplete',
            single:'One map seed. Results may differ on other maps.',
            traceHelp:'Each cell shows the two scores in selector order. Bold marks the higher score. A dash means no usable score.',
            muted:'Early sample. More decisions are needed for a direct comparison.', mixed:'Different scoring scales. Compare these rounds separately.',
            title:'Head to head', all:'All models and turn history', left:'Left model', right:'Right model',
            axes:['Following rules','Economy & production','Scouting & navigation','Combat & response','Control over time'],
            scale:'WAR categories · 0–100. Higher scores are better. The figures under each bar show one part of the evidence.',
            series:'Each shared round counts once in the average score. “Ahead” counts higher scores. The extra line shows one part of play across those rounds when both models have records.',
            shared:'Shared rounds', led:'Ahead', early:'Early sample', unknown:'No comparable data',
            lead:'Power lead incl. ties', battles:'Battles', errors:'Recorded refusals', clear:'No rated orders refused', next:'Next turn, orders accepted', again:'Same issue again',
            reasons:['Insufficient resources','Building unavailable at this age','Unit unavailable at this age','Invalid map tile','No workers available to build','No workers available for farms','No workers to reassign','Target out of sight','Missing input','Unreadable command','Invalid reference','Requirement unmet'],
            tie:'Tie', gap:'pts', inspect:'Most frequent refusal', rounds:'Rounds with scores'
        },
        de: {
            evidence:["Bleibt der Vorsprung bestehen?", "Jede Spalte zeigt den mittleren Punktabstand, nachdem beide Modelle jeden Platz gespielt haben. Ein Strich steht für fehlende Werte oder Plätze.", "Punktabstand", "Ca. 95%-Intervall", "Jede Karte zählt einmal. Enthält das Intervall die Null, bleibt die Führung offen. Bei wenigen Karten ist die Schätzung unsicher. Ein Strich bedeutet fehlende Werte oder zu wenig Streuung.", "Ein Intervall benötigt mindestens drei Karten mit gleichen geprüften Einstellungen, vollständigen Rotationen und messbarer Streuung.", "Unklar", "Vorteil für"],
            filter:'Direktvergleich', allLevels:'Alle Stufen', terrain:{easy:'Sommer',medium:'Winter',hard:'Wüste'},
            observed:['Höhere Annahmequote','Geringerer Anteil untätiger Arbeiter','Mehr von der Karte erkundet','Häufiger allein oder gemeinsam an der Spitze der Machtwertung'],
            vs:'zu', edge:'Größter mittlerer Vorsprung', trace:'Einzelne Runden vergleichen', round:'Runde', setup:'Platz & Zivilisation', maps:'Verschiedene Karten-Seeds', missingSeed:'Karten-Seeds unvollständig',
            single:'Ein Karten-Seed. Ob der Vorsprung auf anderen Karten bestehen bleibt, ist offen.',
            traceHelp:'Die Werte stehen in der Reihenfolge der Modellauswahl. Der höhere Wert ist fett. Ein Strich steht für fehlende Daten.',
            muted:'Wenig Daten. Für den Direktvergleich fehlen noch Entscheidungen.', mixed:'Unterschiedliche Wertungsskalen. Bitte die Runden einzeln vergleichen.',
            title:'Direktvergleich', all:'Alle Modelle und Zugverlauf', left:'Modell links', right:'Modell rechts',
            axes:['Regeln einhalten','Wirtschaft & Produktion','Erkundung & Navigation','Kampf & Reaktion','Kontrolle im Spielverlauf'],
            scale:'WAR-Kategorien · 0–100. Höhere Werte sind besser. Unter jedem Balken steht eine der zugrunde liegenden Beobachtungen.',
            series:'Jede gemeinsame Runde zählt einmal für den Mittelwert. „Vorn“ zählt höhere Punktzahlen. Die zusätzliche Zeile zeigt ein Beispiel aus diesen Runden, wenn für beide Modelle Daten vorliegen.',
            shared:'Gemeinsame Runden', led:'Vorn', early:'Wenig Daten', unknown:'Keine Vergleichsdaten',
            lead:'Stärkste Partei inkl. Gleichstand', battles:'Gefechte', errors:'Abgelehnte Befehle', clear:'Kein gewerteter Befehl abgelehnt', next:'Im Folgezug angenommen', again:'Gleicher Fehler erneut',
            reasons:['Ressourcen fehlen','Gebäude in diesem Zeitalter nicht verfügbar','Einheit in diesem Zeitalter nicht verfügbar','Ungültiges Kartenfeld','Keine Arbeiter zum Bauen verfügbar','Keine Arbeiter für Felder verfügbar','Keine Arbeiter zum Umverteilen','Ziel außer Sicht','Fehlende Angabe','Unlesbarer Befehl','Ungültiger Verweis','Voraussetzung fehlt'],
            tie:'Gleichstand', gap:'Pkt.', inspect:'Häufigster Ablehnungsgrund', rounds:'Runden mit Wertung'
        },
        es: {
            evidence:["¿Se mantiene la ventaja?", "Cada columna muestra la diferencia media de puntos tras jugar ambos modelos en cada posición. Una raya indica que faltan puntuaciones o posiciones.", "Diferencia", "Intervalo aprox. del 95 %", "Cada mapa cuenta una vez. Si el intervalo incluye el cero, la ventaja es incierta. Con pocos mapas la estimación es frágil. Una raya indica datos incompletos o variación insuficiente.", "El intervalo requiere al menos tres mapas con ajustes verificados idénticos, rotaciones completas y variación medible.", "Sin claridad", "Favorece a"],
            filter:'Comparación directa', allLevels:'Todas las dificultades', terrain:{easy:'Verano',medium:'Invierno',hard:'Desierto'},
            observed:['Mayor tasa de aceptación','Menor proporción de trabajadores inactivos','Exploró más terreno','Lideró en poder con más frecuencia, incluidos los empates'],
            vs:'frente a', edge:'Mayor ventaja media', trace:'Comparar rondas individuales', round:'Ronda', setup:'Puesto y civilización', maps:'Semillas de mapa distintas', missingSeed:'Faltan semillas de mapa',
            single:'Solo se usó una semilla. No sabemos si la ventaja se mantiene en otros mapas.',
            traceHelp:'Cada celda muestra las puntuaciones en el orden de selección. La mayor aparece en negrita. Un guion indica que faltan datos.',
            muted:'Aún hay pocas decisiones para comparar.', mixed:'Escalas distintas. Compara estas rondas por separado.',
            title:'Comparación directa', all:'Todos los modelos e historial de turnos', left:'Modelo izquierdo', right:'Modelo derecho',
            axes:['Cumplimiento de reglas','Economía y producción','Exploración y navegación','Combate y reacción','Control durante la partida'],
            scale:'Categorías WAR · 0–100. Más puntos es mejor. Cada barra muestra un ejemplo de los datos utilizados.',
            series:'Cada ronda compartida cuenta una vez en la media. Se indica en cuántas obtuvo más puntos cada modelo. La línea adicional muestra un aspecto del juego cuando hay datos de ambos modelos.',
            shared:'Rondas compartidas', led:'Por delante', early:'Pocos datos', unknown:'Sin datos comparables',
            lead:'Liderazgo en poder con empates', battles:'Batallas', errors:'Órdenes rechazadas', clear:'Ninguna orden evaluada fue rechazada', next:'Órdenes aceptadas en el siguiente turno', again:'Se repitió el problema',
            reasons:['Recursos insuficientes','Edificio no disponible en esta edad','Unidad no disponible en esta edad','Casilla no válida','Sin trabajadores para construir','Sin trabajadores para granjas','Sin trabajadores para reasignar','Objetivo fuera de vista','Falta un parámetro','Orden ilegible','Referencia no válida','Requisito incumplido'],
            tie:'Empate', gap:'pts', inspect:'Motivo de rechazo más frecuente', rounds:'Rondas puntuadas'
        },
        zh: {
            evidence:["领先优势稳定吗？", "双方都轮换所有席位后，每列显示平均分差。横线表示分数或席位不完整。", "分差", "约 95% 区间", "每张地图只计一次。若区间包含零，则领先优势不明确。地图较少时，估计不稳定。横线表示数据不完整或差异波动过小。", "估算区间需要至少三张地图，设置相同且经过验证，席位轮换完整，分差存在可测的波动。", "尚不明确", "倾向于"],
            filter:'两两比较', allLevels:'全部难度', terrain:{easy:'夏季',medium:'冬季',hard:'沙漠'},
            observed:['指令通过率更高','闲置工人的比例更低','探索了更多地图区域','实力领先或并列第一的时间占比更高'],
            vs:'对比', edge:'平均领先幅度最大', trace:'逐局比较', round:'局次', setup:'座位与文明', maps:'不同的地图种子数', missingSeed:'地图种子记录不完整',
            single:'只使用了一个地图种子，无法判断换地图后能否保持优势。',
            traceHelp:'每格按选择顺序显示双方得分。较高分用粗体标记，短横线表示缺少数据。',
            muted:'决策样本较少，暂时无法直接比较。', mixed:'评分尺度不同，请分开比较。',
            title:'直接对比', all:'所有模型和回合记录', left:'左侧模型', right:'右侧模型',
            axes:['遵守规则','经济和生产','侦察和导航','战斗和应对','全局控制'],
            scale:'WAR 分项得分为 0–100 分，越高越好。条形图下方显示一项相关实测数据。',
            series:'平均分中每局权重相同。“领先”表示得分更高的局数。双方都有记录时，附加行会显示这些对局中的一项实际表现。',
            shared:'共同对局', led:'领先', early:'数据较少', unknown:'无可比数据',
            lead:'实力领先（含并列）', battles:'战斗次数', errors:'被拒绝的指令', clear:'没有被拒绝的已评分指令', next:'下一回合接受的非等待指令', again:'同一问题再次出现',
            reasons:['资源不足','当前时代无法建造此建筑','当前时代无法训练此单位','地图格无效','没有工人可供建造','没有工人可供耕作','没有工人可供调配','目标不在视野内','缺少参数','无法解析指令','引用无效','未满足条件'],
            tie:'持平', gap:'分', inspect:'最常见的拒绝原因', rounds:'有评分的对局'
        }
    };
    const lang = () => copy[typeof getUiLang === 'function' ? getUiLang() : 'en'] || copy.en;
    const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    // Explanations stay with their values when the selected pair or language changes.
    const guidance={
        en:{
            observed:{
                facts:["{0} of {1} orders accepted ({2})", "Idle workers · {2} across {1} turns", "Location errors · {0} | Orders with a location · {1}", "Responded promptly to {0} of {1} raids", "Average finish · {0} of {1}"],
                notes:["Counts rated orders across these rounds. Waits and contested orders are excluded.", "Average share of idle workers across observed turns. Lower is better.", "The game counts location errors and orders that use a location separately. They cover different actions.", "A response counts on the decision that revealed the raid or the next one. Raids depend on the opponents.", "First place is best. The score also considers power during play."]
            },
            group:{"high": "Highest", "low": "Lowest", "places": "First-place finishes out of matches with a recorded placement.", "mean": "{0} averaged {1} out of 100. Scored matches · {2}.", "note": "Scores are averages out of 100. Highlights compare models only when the same matches count for everyone. Hover, tap or focus a score for details.", "schedule": "Seat rotation and finishes", "place": "Place", "seat": "Seat", "short": ["Rules", "Economy", "Scouting", "Combat", "Control"]},
            metrics:["Accepted orders divided by rated orders. Waiting and timing conflicts are excluded.", "Largest share of the map explored at any point in the match.", "Average share of workers idle at observed turns. Lower is better.", "Raids answered immediately out of all raids shown to the model.", "Typical reply time is the median. One in ten responses took about the second value or longer. The server affects both times.", "Output tokens spent per valid order. A lower value means less generated text per order.", "Power at the end of the match. The model with the most power can still lose."],
            model:'Model', map:'Map seed', how:'Scores run from 0 to 100. Higher is better. Hover, tap or focus an underlined value for an explanation.',
            axes:['How often orders respect the game rules. Invalid targets and repeated mistakes cost extra. Waiting earns no credit.',
                'How well the model develops its settlement, keeps workers busy and uses resources and production opportunities.',
                'How much terrain the model uncovers, which rivals it finds and how accurately it chooses locations.',
                'How much the model destroys compared with what it loses, and how it responds to raids and rival Wonders.',
                'How much power the model holds throughout the match and where it finishes.'],
            score:'{0} averaged {1} out of 100. It scored higher in {2} of {3} rounds with scores for both models. Ties count for neither model.',
            single:'{0} scored {1} out of 100. The figure below gives one part of the evidence.',
            gap:'{0} led {1} by {2} points.', tie:'The displayed scores are equal.',
            shared:'Rounds where both models played. Each category uses only rounds where both have a usable score.',
            missing:'A score is missing or there was too little evidence. This does not count as zero.',
            skipped:'A complete set of scores for every starting seat is missing. Check the individual rounds below.',
            seed:'A seed identifies the map layout. Both models took turns in the same starting positions.',
            block:'Average scores over {0} rounds on {1}. {2} scored {3} and {4} scored {5}.',
            round:'Round {0}. {1} scored {2} and {3} scored {4} out of 100.',
            intro:'Each cell names the model with the higher average and its lead in points. A dash means the rotation lacks usable scores.',
            ci:'The approximate 95% confidence interval estimates how large the average lead could be. Each map counts once. If either model could lead, both names appear.',
            unsure:'The range includes zero. These maps do not establish which model leads.',
            noCI:'An interval needs complete scores on at least three comparable maps and some variation in the gap.',
            lineup:'The number is the starting seat. The civilization stays with that seat while models rotate.',
            record:'First places out of matches played, then finishing positions in round order. Orders accepted counts valid orders out of those rated. Waits are excluded.',
            best:'The category with this model’s largest average lead. The fraction counts rounds it led in that category.',
            by:'by', range:'{0} to {1}', overall:'Entire series'
        },
        de:{
            observed:{
                facts:["{0} von {1} Befehlen angenommen ({2})", "Untätige Arbeiter · {2} über {1} Züge", "Ortsfehler · {0} | Befehle mit Ortsangabe · {1}", "Auf {0} von {1} Überfällen rasch reagiert", "Mittlerer Platz · {0} von {1}"],
                notes:["Alle gewerteten Befehle dieser Runden. Warten und umkämpfte Aktionen zählen nicht.", "Mittlerer Anteil untätiger Arbeiter über alle beobachteten Züge. Weniger ist besser.", "Die Zähler für Ortsfehler und Befehle mit Ortsangabe erfassen unterschiedliche Aktionen.", "Eine Reaktion zählt im Zug, in dem der Überfall sichtbar wurde, oder im nächsten. Die Zahl der Überfälle hängt vom Gegner ab.", "Platz eins ist der beste. Auch die Stärke im Spielverlauf fließt in die Wertung ein."]
            },
            group:{"high": "Höchster", "low": "Niedrigster", "places": "Erste Plätze als Anteil der Partien mit bekannter Platzierung.", "mean": "{0} erreichte im Mittel {1} von 100 Punkten in {2} gewerteten Partien.", "note": "Durchschnittswerte von 100 Punkten. Höchst- und Tiefstwerte sind nur markiert, wenn für alle dieselben Partien zählen. Für Details Werte antippen oder fokussieren.", "schedule": "Startplätze und Platzierungen", "place": "Platz", "seat": "Startplatz", "short": ["Regeln", "Wirtschaft", "Erkundung", "Kampf", "Kontrolle"]},
            metrics:["Angenommene Befehle geteilt durch bewertete Befehle. Warten und Zeitkonflikte zählen nicht.", "Größter Anteil der Karte, der im Spiel erkundet wurde.", "Mittlerer Anteil untätiger Arbeiter bei beobachteten Zügen. Weniger ist besser.", "Sofort beantwortete Überfälle im Verhältnis zu allen dem Modell gezeigten Überfällen.", "Typische Antwortzeit als Median. Jede zehnte Antwort dauerte etwa so lange wie der zweite Wert oder länger. Der Server beeinflusst beide Zeiten.", "Ausgabetokens pro gültigem Befehl. Ein kleinerer Wert bedeutet weniger erzeugten Text pro Befehl.", "Macht am Spielende. Auch das stärkste Modell kann verlieren."],
            model:'Modell',map:'Karten-Seed',how:'0 bis 100 Punkte. Mehr ist besser. Für Erklärungen unterstrichene Werte mit der Maus berühren, antippen oder per Tab auswählen.',
            axes:['Wie gut Befehle die Spielregeln einhalten. Ungültige Ziele und wiederholte Fehler kosten mehr. Warten gibt keine Punkte.',
                'Wie gut das Modell die Siedlung ausbaut, Arbeiter beschäftigt und Ressourcen und Produktionsmöglichkeiten nutzt.',
                'Wie viel Gelände das Modell erkundet, welche Gegner es findet und wie präzise es Orte auswählt.',
                'Schaden im Verhältnis zu eigenen Verlusten und Reaktionen auf Überfälle und gegnerische Weltwunder.',
                'Machtanteil im Spielverlauf und Platzierung am Ende.'],
            score:'{0} erreichte im Mittel {1} von 100 Punkten und lag in {2} von {3} gemeinsam gewerteten Partien vorn. Gleichstände zählen für keinen Spieler.',
            single:'{0} erreichte {1} von 100 Punkten. Darunter steht ein Teil der Bewertungsgrundlage.',
            gap:'{0} lag {2} Punkte vor {1}.',tie:'Die angezeigten Werte sind gleich.',
            shared:'Partien, an denen beide Modelle teilnahmen. Pro Kategorie zählen nur Partien mit zwei verwertbaren Werten.',
            missing:'Der Wert fehlt oder die Daten reichen nicht aus. Das zählt nicht als null Punkte.',
            skipped:'Für mindestens einen Startplatz fehlen verwertbare Werte. Die Einzelpartien stehen weiter unten.',
            seed:'Der Seed bestimmt das Kartenlayout. Beide Modelle wechseln sich auf denselben Startplätzen ab.',
            block:'Mittelwerte aus {0} Partien auf {1}. {2} erreichte {3} Punkte, {4} erreichte {5}.',
            round:'Partie {0}. {1} erreichte {2} und {3} erreichte {4} von 100 Punkten.',
            intro:'Jede Zelle nennt das im Mittel führende Modell und seinen Vorsprung in Punkten. Ein Strich bedeutet, dass Werte für die Rotation fehlen.',
            ci:'Das ungefähre 95%-Konfidenzintervall schätzt, wie groß der mittlere Vorsprung sein könnte. Jede Karte zählt einmal. Wenn beide Modelle vorn liegen könnten, erscheinen beide Namen.',
            unsure:'Der Bereich enthält null. Auf diesen Karten bleibt offen, welches Modell vorn liegt.',
            noCI:'Ein Intervall braucht vollständige Werte auf mindestens drei vergleichbaren Karten und messbare Streuung.',
            lineup:'Die Zahl bezeichnet den Startplatz. Beim Modellwechsel bleibt die Zivilisation am Platz.',
            record:'Erste Plätze von allen Partien, dann die Platzierungen in Spielreihenfolge. Angenommene Befehle im Verhältnis zu den gewerteten Befehlen, ohne Warten.',
            best:'Kategorie mit dem größten mittleren Vorsprung dieses Modells. Der Bruch zählt die Partien mit Führung in dieser Kategorie.',
            by:'mit',range:'{0} bis {1}',overall:'Gesamte Serie'
        },
        es:{
            observed:{
                facts:["{0} de {1} órdenes aceptadas ({2})", "Trabajadores inactivos · {2} en {1} turnos", "Errores de ubicación · {0} | Órdenes con ubicación · {1}", "Respuesta rápida a {0} de {1} incursiones", "Posición media · {0} de {1}"],
                notes:["Suma las órdenes evaluadas de estas rondas. Excluye esperas y órdenes disputadas.", "Proporción media de trabajadores inactivos en los turnos observados. Cuanto menos, mejor.", "Los errores de ubicación y las órdenes con ubicación se cuentan por separado porque abarcan acciones distintas.", "Cuenta una respuesta en el turno en que se detectó la incursión o en el siguiente. Las incursiones dependen de los rivales.", "El primer puesto es el mejor. La puntuación también tiene en cuenta el poder a lo largo de la partida."]
            },
            group:{"high": "Máximo", "low": "Mínimo", "places": "Primeros puestos entre las partidas con clasificación registrada.", "mean": "{0} promedió {1} de 100 puntos en {2} partidas puntuadas.", "note": "Medias sobre 100. Se resaltan los extremos solo si se comparan las mismas partidas para todos. Toca o enfoca un valor para ver los detalles.", "schedule": "Posiciones iniciales y resultados", "place": "Puesto", "seat": "Posición", "short": ["Reglas", "Economía", "Exploración", "Combate", "Control"]},
            metrics:["Órdenes aceptadas entre las evaluadas. No cuentan las esperas ni los conflictos de tiempo.", "Mayor porcentaje del mapa explorado en la partida.", "Porcentaje medio de trabajadores inactivos en los turnos observados. Cuanto menos, mejor.", "Incursiones atendidas de inmediato frente al total mostrado al modelo.", "Tiempo típico de respuesta según la mediana. Una de cada diez respuestas tardó al menos el segundo valor aproximadamente. El servidor influye en ambos.", "Tokens de salida por orden válida. Un valor bajo indica menos texto generado por orden.", "Poder al terminar la partida. El modelo con más poder puede perder."],
            model:'Modelo',map:'Semilla',how:'De 0 a 100 puntos. Más es mejor. Pasa el cursor, toca o enfoca un valor subrayado para ver su explicación.',
            axes:['Si las órdenes cumplen las reglas. Los objetivos inválidos y errores repetidos pesan más. Esperar no da puntos.',
                'Desarrollo del asentamiento, empleo de trabajadores, gasto de recursos y uso de la capacidad de producción.',
                'Terreno explorado, rivales descubiertos y precisión al elegir ubicaciones.',
                'Daños frente a pérdidas y reacción a incursiones y maravillas rivales.',
                'Cuota de poder a lo largo de la partida y posición final.'],
            score:'{0} obtuvo una media de {1} sobre 100. Superó al rival en {2} de {3} partidas con puntuación para ambos. Los empates no cuentan a favor de nadie.',
            single:'{0} obtuvo {1} de 100 puntos. Debajo se muestra una parte de la evidencia.',
            gap:'{0} superó a {1} por {2} puntos.',tie:'Las puntuaciones mostradas son iguales.',
            shared:'Partidas en las que jugaron ambos modelos. Cada categoría solo usa partidas con dos puntuaciones válidas.',
            missing:'Falta la puntuación o hay pocos datos. No cuenta como cero.',
            skipped:'Faltan datos de alguna posición inicial. Consulta las partidas individuales más abajo.',
            seed:'La semilla determina el mapa. Ambos modelos se turnan en las mismas posiciones iniciales.',
            block:'Medias de {0} partidas en {1}. {2} obtuvo {3} y {4} obtuvo {5}.',
            round:'Partida {0}. {1} obtuvo {2} y {3} obtuvo {4} sobre 100.',
            intro:'Cada celda indica qué modelo obtuvo la mejor media y por cuántos puntos. Una raya indica que faltan datos.',
            ci:'El intervalo de confianza aproximado del 95 % estima la ventaja media posible. Cada mapa cuenta una vez. Si ambos modelos podrían ir por delante, aparecen los dos nombres.',
            unsure:'El intervalo incluye el cero. No se puede determinar quién lleva ventaja.',
            noCI:'Se necesitan datos completos de al menos tres mapas comparables y variación en las diferencias.',
            lineup:'El número indica la posición inicial. La civilización permanece en ella al rotar los modelos.',
            record:'Primeros puestos de todas las partidas, luego posiciones finales en orden. Órdenes aceptadas de todas las evaluadas, sin esperas.',
            best:'Categoría con la mayor ventaja media del modelo. La fracción indica las partidas en las que superó al rival.',
            by:'por',range:'{0} a {1}',overall:'Toda la serie'
        },
        zh:{
            observed:{
                facts:["{1} 条指令中有 {0} 条获准（{2}）", "{1} 回合内平均闲置工人占比 {2}", "位置错误 {0} 次 | 位置指令 {1} 条", "{1} 次袭击中及时应对 {0} 次", "平均名次 · 第 {0} 名，共 {1} 名"],
                notes:["统计这些对局的全部计分指令，排除等待和冲突指令。", "各观测回合的闲置工人比例平均值，越低越好。", "位置错误和位置指令分别统计，涵盖的行动类型不同。", "发现袭击时或下一次决策时作出反应即为及时应对。袭击次数取决于对手。", "第一名最好。得分也考虑对局过程中的实力。"]
            },
            group:{"high": "最高", "low": "最低", "places": "获得第一名的次数与有排名记录的对局数。", "mean": "{0} 在 {2} 场有效对局中的平均分为 {1}，满分 100。", "note": "显示平均分，满分 100。仅当所有模型采用相同对局时标出最高和最低分。悬停、点按或聚焦分数可查看详情。", "schedule": "席位轮换和最终排名", "place": "名次", "seat": "席位", "short": ["规则", "经济", "侦察", "战斗", "控制"]},
            metrics:["接受指令占被评估指令的比例，不包括等待和时序冲突。", "本场比赛中探索地图的最高比例。", "观测回合中闲置工人的平均占比，越低越好。", "模型看到的突袭中立即应对的次数与总次数。", "典型响应时间为中位数。约十分之一的响应耗时达到或超过第二个数值。两者均受服务器影响。", "每条有效指令的输出词元数，越少表示生成文本越短。", "比赛结束时的实力。实力最强的模型也可能输掉比赛。"],
            model:'模型',map:'地图种子',how:'满分 100 分，越高越好。悬停、点按或用键盘聚焦带下划线的数值可查看解释。',
            axes:['指令遵守规则的情况。无效目标和重复错误扣分更多，等待不得分。','发展聚落、安排工人、利用资源和生产机会的能力。','探索地图、发现对手以及选择位置的准确性。','战果与自身损失的对比，以及应对突袭和敌方奇观的表现。','整场比赛的实力占比和最终排名。'],
            score:'{0} 平均得分为 {1}，满分 100。在双方均有有效得分的 {3} 局中领先 {2} 局。平局双方均不计领先。',
            single:'{0} 得分为 {1}，满分 100。下方显示部分依据。',
            gap:'{0} 领先 {1} 共 {2} 分。',tie:'显示分数相同。',
            shared:'双方共同参赛的对局。每个类别只统计双方均有有效得分的对局。',
            missing:'缺少得分或证据不足，不计作零分。',skipped:'部分起始席位缺少有效得分。请查看下方每局详情。',
            seed:'种子决定地图布局。两个模型轮流使用相同的起始位置。',
            block:'{1} 共 {0} 局的平均分。{2} 得 {3} 分，{4} 得 {5} 分。',round:'第 {0} 局。{1} 得 {2} 分，{3} 得 {4} 分，满分 100。',
            intro:'单元格显示平均分较高的模型及领先分数。横线表示轮换数据不完整。',
            ci:'近似 95% 置信区间用于估计平均领先幅度。每张地图只计一次。若双方都有可能领先，将显示双方名称。',
            unsure:'区间包含零，无法明确哪个模型领先。',noCI:'估算区间需要至少三张可比地图的完整得分，且分差有波动。',
            lineup:'数字为初始席位。模型轮换时，文明保持在原席位。',
            record:'第一名次数与总局数，随后依次列出每局排名。已接受指令占被评估指令的比例，不含等待。',
            best:'该模型平均领先最多的类别。分数表示在该类别中领先的局数与有效局数。',
            by:'领先',range:'{0} 至 {1}',overall:'整个系列'
        }
    };
    const help=()=>guidance[typeof getUiLang==='function'?getUiLang():'en'] || guidance.en;
    const fill=(text,...args)=>text.replace(/\{(\d+)\}/g,(_,n)=>args[n]);
    const explain=text=>' tabindex="0" role="button" aria-description="'+escape(text)+'" data-wr-help';
    const hint=(content,text)=>'<span'+explain(text)+'>'+content+'</span>';

    // Mount outside the scrolling board so a cell near an edge stays readable.
    function installHelp(doc) {
        let target, bubble, pinned=false;
        const find=el=>el?.closest?.('[data-wr-help]');
        function close() {
            bubble?.remove();
            bubble=target=null;
            pinned=false;
        }
        function show(el,lock=false) {
            if (!el || (pinned && !lock)) return;
            close();
            target=el;
            pinned=lock;
            bubble=doc.createElement('div');
            bubble.className='wr-tooltip';
            bubble.setAttribute('role','tooltip');
            bubble.textContent=el.getAttribute('aria-description');
            doc.body.append(bubble);
            position();
        }
        function position() {
            if (!target) return;
            if (!target.isConnected) return close();
            const box=target.getBoundingClientRect(), tip=bubble.getBoundingClientRect();
            const w=doc.documentElement.clientWidth, h=doc.documentElement.clientHeight;
            if (box.bottom<=0 || box.top>=h || box.right<=0 || box.left>=w) return close();
            const x=Math.min(w-tip.width-10,box.left+(box.width-tip.width)/2);
            const y=box.bottom+tip.height+18<h ? box.bottom+8 : box.top-tip.height-8;
            bubble.style.left=Math.max(10,x)+'px';
            bubble.style.top=Math.max(10,Math.min(h-tip.height-10,y))+'px';
        }
        doc.addEventListener('pointerover',e=>{
            const el=find(e.target);
            if (el && target!==el && e.pointerType!=='touch') show(el);
        });
        doc.addEventListener('pointerout',e=>{
            if (!pinned && target && target===find(e.target) && target!==find(e.relatedTarget)) close();
        });
        doc.addEventListener('focusin',e=>{ if (find(e.target)) show(find(e.target)); });
        doc.addEventListener('focusout',e=>{ if (target===e.target) close(); });
        doc.addEventListener('click',e=>{
            const el=find(e.target);
            if (el && !(pinned && target===el)) show(el,true);
            else close();
        },true);
        doc.addEventListener('keydown',e=>{
            if (target && e.key==='Escape') {
                close();
                e.stopPropagation();
            } else if (find(e.target) && (e.key==='Enter'||e.key===' ')) {
                e.preventDefault();
                find(e.target).click();
            }
        },true);
        doc.addEventListener('scroll',position,true);
        doc.defaultView?.addEventListener('resize',close);
    }
    if (root.document?.addEventListener) installHelp(root.document);

    const reasons = ['cannotAfford','buildingNeedsAge','unitNeedsAge','exploreBadTile','noWorkersBuild',
        'noWorkersForFarms','assignFromEmpty','targetOutOfSight','missingParam','unparsedCall'];

    // Duplicate round IDs are ambiguous. Never pair by list position or fill
    // missing pillars with zero. Pooled scores stay on the detailed board.
    function paired(a,b,difficulty) {
        function indexed(model) {
            const map = new Map();
            for (const h of model.history || []) {
                if (!Number.isSafeInteger(h?.round) || h.round<1) continue;
                map.set(h.round,map.has(h.round) ? null : h);
            }
            return map;
        }
        const left=indexed(a), right=indexed(b), shared=[];
        for (const [round,l] of left) {
            const r=right.get(round);
            if (!l || !r) continue;
            if (difficulty && (l.difficulty!==difficulty || r.difficulty!==difficulty)) continue;
            shared.push([l,r]);
        }
        shared.sort((x,y)=>x[0].round-y[0].round);
        const scales = new Set(shared.flat().map(h=>h.scale).filter(Boolean));
        const mixed = scales.size>1;
        const rows=axes.map(key=>{
            let n=0, x=0, y=0, ahead=0, behind=0;
            for (const [l,r] of shared) {
                const u=number(l.scores?.[key]), v=number(r.scores?.[key]);
                if (mixed || u==null || v==null) continue;
                x+=u; y+=v; n++;
                if (u>v) ahead++;
                if (u<v) behind++;
            }
            return {n, values:n ? [x/n,y/n] : [null,null], leads:[ahead,behind]};
        });
        return {rounds:shared.length,rows,shared,mixed};
    }

    function refusal(s) {
        const c=lang(), w=labels(), e=s.example;
        if (!e) return '<div>'+(s.rated && s.ok===s.rated ? c.clear : w[24])+'</div>';
        const index=reasons.indexOf(e.code);
        const reason=c.reasons[index>=0 ? index : e.cls==='reference' ? 10 : 11];
        const link=(k,label)=>Number.isSafeInteger(s.seat) && s.seat>=0 && Number.isSafeInteger(k) && k>0
            ? '<button type="button" data-seat="'+s.seat+'" data-turn="'+k+'" onclick="game.ui.openRecapTurn(Number(this.dataset.seat),Number(this.dataset.turn))">'+label+' '+k+'</button>' : '';
        return '<div><strong>'+reason+' · '+e.count+'×</strong><br>'+link(e.turn,w[16])+
            (e.next ? link(e.next,w[25])+'<small>'+
                (e.again ? c.again : e.accepted!=null ? c.next+' · '+e.accepted : '')+'</small>' : '')+'</div>';
    }

    // Compare observed percentages, independently of the composite scores.
    // Use the rounded values on screen. Never manufacture a lead from a tie.
    const tenth = x => number(x)==null ? null : Math.round(x*10)/10;
    function highlights(a,b,pair) {
        const c=lang();
        if (!pair && (a.warmup || b.warmup)) return '<p>'+c.muted+'</p>';
        if (!pair && (!a.decisions || !b.decisions)) return '';
        const metrics=['rate','idle','coverage','lead'];
        const leads=[null,null];
        const rows=pair ? pair.rows : metrics.map(k=>({values:[a[k],b[k]]}));
        rows.forEach(({values},i)=>{
            const [x,y]=values.map(tenth);
            if (x==null || y==null || x===y) return;
            const side=(!pair && metrics[i]==='idle' ? x<y : x>y) ? 0 : 1;
            const gap=Math.round(Math.abs(x-y)*10);
            if (!leads[side] || gap>leads[side].gap) leads[side]={i,gap,x,y};
        });
        if (!leads.some(Boolean)) return '';
        return '<div class="wr-highlights">'+leads.map((lead,j)=>{
            if (!lead) return '';
            const {i,gap,x,y}=lead, row=pair?.rows[i];
            const title=pair ? c.axes[i] : c.observed[i];
            const detail=pair ? c.edge+' · +'+(gap/10).toFixed(1)+' '+c.gap+' · '+c.led+' '+row.leads[j]+' / '+row.n
                : percent(j?y:x)+' '+c.vs+' '+percent(j?x:y);
            return '<div class="wr-h'+j+'"'+explain(pair?help().best+' '+help().axes[i]:[help().metrics[0],help().metrics[2],help().metrics[1],help().axes[4]][i])+'><small>'+escape(j?b.name:a.name)+'</small><strong>'+title+
                '</strong><span>'+detail+'</span></div>';
        }).join('')+'</div>';
    }

    // Collapse each complete seat rotation to one paired difference. A
    // difficulty change on the same seed never becomes another map sample.
    function rotationEvidence(pair, stats) {
        if (pair.mixed || !pair.rounds) return null;
        const seeds=new Set(), levels=new Set(), groups=new Map(), setups=new Set();
        const count=pair.shared[0][0].seatCount;
        if (!Number.isInteger(count) || count<2 || count>4) return null;
        let verified=true;
        for (const [a,b] of pair.shared) {
            if (a.seed==null || a.seed==='' || a.seed!==b.seed || !a.difficulty || a.difficulty!==b.difficulty ||
                a.seatCount!==count || b.seatCount!==count || a.seat===b.seat) return null;
            if (!a.setupId || a.setupId!==b.setupId || !a.scale || a.scale!==b.scale) verified=false;
            setups.add(a.setupId);
            const seed=String(a.seed);
            seeds.add(seed);
            levels.add(a.difficulty);
            const key=JSON.stringify([seed,a.difficulty]);
            if (!groups.has(key)) groups.set(key,{seed,level:a.difficulty,rounds:[]});
            groups.get(key).rounds.push([a,b]);
        }
        const byMap=levels.size===1;
        if (groups.size<2 || (!byMap && seeds.size!==1)) return null;
        const blocks=Array.from(groups.values());
        for (const block of blocks) {
            block.complete=block.rounds.length===count && [0,1].every(side=>{
                const seats=new Set(block.rounds.map(r=>r[side].seat));
                return seats.size===count && [...seats].every(i=>Number.isInteger(i) && i>=0 && i<count);
            });
        }
        const allow=verified && setups.size===1 && byMap && seeds.size>=3 && typeof stats?.interval==='function';
        const rows=axes.map(key=>{
            const gaps=blocks.map(({rounds,complete})=>{
                if (!complete) return null;
                let sum=0;
                for (const [a,b] of rounds) {
                    const x=number(a.scores[key]), y=number(b.scores[key]);
                    if (x==null || y==null) return null;
                    sum+=x-y;
                }
                return sum/count;
            });
            const estimate=allow && gaps.every(Number.isFinite) ? stats.interval(gaps,-100,100) : null;
            // Avoid implying certainty from identical or indistinguishable gaps.
            return {gaps,interval:estimate?.sd>0 ? estimate : null};
        });
        return {byMap,blocks,rows};
    }

    function rotationTable(pair,left,right) {
        const data=rotationEvidence(pair,typeof WarSeason==='undefined' ? null : WarSeason);
        if (!data) return '';
        const c=lang(), w=c.evidence;
        const hasInterval=data.rows.some(r=>r.interval);
        const h=help(), ci=h.ci;
        const short=[left,right].some(m=>String(m.name).length>22);
        const display=m=>short?h.model+(m===left?' A':' B'):m.name;
        const legend=short?'<div class="wr-legend">'+[left,right].map((m,i)=>
            '<strong class="wr-h'+i+'">'+display(m)+' · '+escape(m.name)+'</strong>').join('')+'</div>':'';
        const headers=data.blocks.map(b=>'<th scope="col">'+(data.byMap ?
            hint(h.map+' · '+escape(b.seed),h.seed) : c.terrain[b.level])+'</th>').join('');
        const endpoint=v=>v===0 ? '0' : display(v>0?left:right)+' +'+Math.abs(v).toFixed(1);
        function cell(gap,block,key) {
            if (gap==null) return '<td>'+hint('—',h.skipped)+'</td>';
            const v=tenth(gap), winner=v>0?left:right, other=v>0?right:left;
            const mean=j=>(block.rounds.reduce((sum,r)=>sum+r[j].scores[key],0)/block.rounds.length).toFixed(1);
            const detail=fill(h.block,block.rounds.length,data.byMap?block.seed:c.terrain[block.level],
                left.name,mean(0),right.name,mean(1));
            const label=v===0 ? c.tie : '<strong class="wr-h'+(v>0?0:1)+'">'+escape(display(winner))+
                '</strong> '+h.by+' '+Math.abs(v).toFixed(1)+' '+c.gap;
            const why=v===0 ? h.tie : fill(h.gap,winner.name,other.name,Math.abs(v).toFixed(1));
            return '<td>'+hint(label,why+' '+detail)+'</td>';
        }
        const rows=data.rows.map(({gaps,interval},i)=>{
            let range=hint('—',h.noCI);
            if (interval) {
                const side=interval.lo>0 ? 0 : interval.hi<0 ? 1 : null;
                const label=side==null ? w[6] : '<strong class="wr-h'+side+'">'+w[7]+' '+escape(display(side?right:left))+'</strong>';
                const bounds=side==null ? fill(h.range,endpoint(interval.lo),endpoint(interval.hi)) :
                    fill(h.range,Math.min(Math.abs(interval.lo),Math.abs(interval.hi)).toFixed(1),
                        Math.max(Math.abs(interval.lo),Math.abs(interval.hi)).toFixed(1))+' '+c.gap;
                const direction=side==null ? h.unsure : w[7]+' '+(side?right.name:left.name)+'.';
                range=hint(label+'<small>'+escape(bounds)+'</small>',direction+' '+ci);
            }
            return '<tr><th scope="row">'+hint(c.axes[i],h.axes[i])+'</th>'+
                gaps.map((gap,j)=>cell(gap,data.blocks[j],axes[i])).join('')+
                (hasInterval?'<td>'+range+'</td>':'')+'</tr>';
        }).join('');
        return '<details class="wr-evidence" open><summary>'+w[0]+'</summary>'+
            legend+'<p>'+h.intro+'</p><div tabindex="0" class="wr-scroll"><table><thead><tr><th scope="col">'+w[2]+'</th>'+headers+
            (hasInterval?'<th scope="col">'+hint(w[3],ci)+'</th>':'')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+
            (data.byMap?'<p>'+(hasInterval?w[4]:w[5])+'</p>':'')+'</details>';
    }

    function roundTable(pair,left,right) {
        if (!pair.rounds) return '';
        const c=lang(), seeds=new Set();
        let missing=false;
        for (const [a,b] of pair.shared) {
            if (a.seed==null || a.seed==='' || a.seed!==b.seed) missing=true;
            else seeds.add(a.seed);
        }
        const scope=missing ? c.missingSeed : seeds.size===1 ? c.single : c.maps+' · '+seeds.size;
        const cell=(x,y,round)=>{
            const val=(v,win,side)=>v==null ? '–' : win ? '<b class="wr-h'+side+'">'+v.toFixed(1)+'</b>' : v.toFixed(1);
            const both=x!=null && y!=null;
            const text=fill(help().round,round,left.name,x?.toFixed(1)??'—',right.name,y?.toFixed(1)??'—');
            return '<td>'+hint(val(x,both && x>y,0)+' / '+val(y,both && y>x,1),both?text:help().missing)+'</td>';
        };
        const setup=(h,i)=>'<span class="wr-h'+i+'">'+
            (Number.isSafeInteger(h.seat) && h.seat>=0 ? '#'+(h.seat+1)+' ' : '')+escape(h.civ || '–')+'</span>';
        const seedLabel=(a,b)=>seeds.size>1 && a.seed!=null && a.seed===b.seed
            ? '<small class="wr-seed">'+escape(a.seed)+'</small>' : '';
        const levelLabel=(a,b)=>a.difficulty && a.difficulty===b.difficulty
            ? '<small class="wr-seed">'+c.terrain[a.difficulty]+'</small>' : '';
        const body=pair.shared.map(([a,b])=>'<tr><th scope="row">'+a.round+levelLabel(a,b)+seedLabel(a,b)+'</th><td class="wr-layout">'+
            setup(a,0)+setup(b,1)+'</td>'+
            axes.map(k=>cell(tenth(a.scores?.[k]),tenth(b.scores?.[k]),a.round)).join('')+'</tr>').join('');
        const legend='<div class="wr-legend"><strong class="wr-h0">'+escape(left.name)+
            '</strong><strong class="wr-h1">'+escape(right.name)+'</strong></div>';
        return '<p>'+scope+'</p><details class="wr-rounds"><summary>'+c.trace+'</summary>'+legend+'<p>'+c.traceHelp+
            '</p><div tabindex="0" class="wr-scroll"><table><thead><tr><th scope="col">'+c.round+'</th><th scope="col">'+hint(c.setup,help().lineup)+'</th>'+
            c.axes.map((k,i)=>'<th scope="col">'+hint(k,help().axes[i])+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div></details>';
    }

    // Each indicator describes the exact rounds behind one category average.
    // Keep only the public counters needed by the recap, never the transcript.
    function recordedFacts(stats,rank,seatCount) {
        const s=stats || {};
        const count=v=>Number.isSafeInteger(v) && v>=0;
        const ratio=(n,d)=>count(n) && count(d) && n<=d && d>0 ? [n,d] : null;
        return {
            grounding:ratio(s.okNonWait,s.rated),
            macro:Number.isFinite(s.idleSum) && count(s.idleTurns) && s.idleTurns>0 &&
                s.idleSum>=0 && s.idleSum<=s.idleTurns ? [s.idleSum,s.idleTurns] : null,
            // Location errors and spatial orders use different action lists in the ledger.
            spatial:count(s.spatialErrors) && count(s.spatialOrders) && s.spatialOrders>0 ?
                [s.spatialErrors,s.spatialOrders] : null,
            tactical:s.tacJudged===true && count(s.atOnce) && count(s.episodes) && s.atOnce<=s.episodes ?
                [s.atOnce,s.episodes] : null,
            strategy:rank && seatCount>=2 && rank<=seatCount ? [rank,seatCount] : null
        };
    }

    function observation(history,key) {
        const rows=history.map(h=>h.observed?.[key]);
        if (!rows.length || rows.some(r=>!r)) return null;
        const n=rows.reduce((sum,r)=>sum+r[0],0), d=rows.reduce((sum,r)=>sum+r[1],0);
        const t=help().observed, i=axes.indexOf(key);
        if (key==='strategy' && rows.some(r=>r[1]!==rows[0][1])) return null;
        const value=key==='strategy' ? (n/rows.length).toFixed(1) : null;
        const text=key==='tactical' && !d ? labels()[11] :
            fill(t.facts[i],value??n,key==='strategy'?rows[0][1]:d,d?percent(100*n/d):'');
        return {text,tip:text+'. '+t.notes[i]};
    }

    function sharedObservations(pair,key) {
        const rounds=pair.shared.filter(row=>row.every(h=>number(h.scores?.[key])!=null));
        const facts=[0,1].map(j=>observation(rounds.map(row=>row[j]),key));
        return facts.every(Boolean) ? facts : null;
    }

    function comparison(a,b,isSeries,difficulty) {
        const c=lang(), w=labels(), pair=isSeries ? paired(a,b,difficulty) : null;
        if (pair?.mixed) return '<p>'+c.mixed+'</p>'+roundTable(pair,a,b);
        const caution=!isSeries && (a.warmup || b.warmup);
        const observations=s=>[
            s.rated ? percent(s.rate)+' · '+s.ok+' / '+s.rated+' '+w[7] : null,
            s.idle==null ? null : w[9]+' · '+percent(s.idle),
            s.coverage==null ? null : w[8]+' · '+percent(s.coverage),
            [s.battles==null ? '' : c.battles+' '+s.battles, s.raids==null ? '' :
                s.raids ? w[10]+' '+s.replies+' / '+s.raids : w[11]].filter(Boolean).join(' · '),
            [s.lead==null ? '' : c.lead+' '+percent(s.lead),s.power==null ? '' : w[14]+' '+s.power].filter(Boolean).join(' · ')
        ];
        const facts=isSeries ? null : [observations(a),observations(b)];
        const rows=axes.map((key,i)=>{
            const r=pair?.rows[i], values=r ? r.values : [a.scores[i],b.scores[i]];
            const [x,y]=values.map(tenth);
            const gap=x==null || y==null ? null : Math.round((x-y)*10)/10;
            const observed=r && r.n ? sharedObservations(pair,key) : null;
            const side=j=>{
                const v=j ? y : x;
                const note=r ? (r.n ? c.led+' · '+r.leads[j]+' / '+r.n : null) : facts[j][i];
                const h=help(), name=j?b.name:a.name;
                const text=v==null ? h.missing : r ? fill(h.score,name,v.toFixed(1),r.leads[j],r.n) :
                    fill(h.single,name,v.toFixed(1));
                const detail=observed ? '<div class="wr-observed">'+observed[j].text+'</div>' : '';
                const tip=text+' '+(observed ? observed[j].tip+' ' : '')+h.axes[i];
                return '<div class="wr-side"'+explain(tip)+'><div class="wr-scale"><b>'+(v==null ? '–' : v.toFixed(1))+
                    '</b><span><i style="width:'+Math.min(100,Math.max(0,v||0))+'%"></i></span></div><small>'+
                    (v==null ? w[24] : note || '–')+'</small>'+detail+'</div>';
            };
            const delta = caution ? c.early : gap==null ? c.unknown : gap===0 ? c.tie :
                (gap>0 ? '◀ ' : '')+Math.abs(gap).toFixed(1)+' '+c.gap+(gap<0 ? ' ▶' : '');
            const h=help();
            const info=caution ? c.muted : gap==null ? h.missing : gap===0 ? h.tie :
                fill(h.gap,gap>0?a.name:b.name,gap>0?b.name:a.name,Math.abs(gap).toFixed(1));
            return '<div class="wr-axis">'+side(0)+'<div class="wr-key"'+explain(h.axes[i]+' '+info)+'>'+c.axes[i]+
                '<small>'+delta+'</small></div>'+side(1)+'</div>';
        });
        return highlights(a,b,pair)+(pair ? '<p>'+hint(c.shared+' · '+pair.rounds,help().shared)+'</p>' : '')+rows.join('')+
            (pair ? rotationTable(pair,a,b)+roundTable(pair,a,b) : '')+
            (isSeries || (!a.example && !b.example) ? '' : '<div class="wr-inspect"><strong>'+c.inspect+'</strong><div>'+refusal(a)+refusal(b)+'</div></div>');
    }

    // Each player contributes at most one observation per round. Preserve the
    // distinction between a missing score and a zero, even in older reports.
    function groupResults(models,difficulty) {
        const rounds=new Map(), scales=new Set();
        const entries=models.map(model=>{
            const byRound=new Map();
            for (const h of model.history) {
                if (!Number.isSafeInteger(h.round) || h.round<1) continue;
                byRound.set(h.round,byRound.has(h.round)?null:h);
            }
            const history=[...byRound.values()].filter(h=>h && (!difficulty || h.difficulty===difficulty));
            for (const h of history) {
                rounds.set(h.round,h);
                if (h.scale) scales.add(h.scale);
            }
            const ranked=history.filter(h=>h.rank!=null);
            return {name:model.name,byRound,history,firsts:ranked.filter(h=>h.rank===1).length,ranked:ranked.length};
        });
        const mixed=scales.size>1;
        const columns=axes.map(key=>{
            const values=entries.map(({history})=>{
                const valid=mixed?[]:history.filter(h=>Number.isFinite(h.scores[key]));
                const mean=valid.length?tenth(valid.reduce((sum,h)=>sum+h.scores[key],0)/valid.length):null;
                return {mean,ids:valid.map(h=>h.round).sort((a,b)=>a-b).join(','),n:valid.length};
            });
            // A high or low label would be misleading across different subsets.
            const same=values.every(v=>v.n && v.ids===values[0].ids);
            const means=values.map(v=>v.mean);
            const hi=Math.max(...means), lo=Math.min(...means);
            for (const v of values) v.mark=!same || hi===lo?'':v.mean===hi?'high':v.mean===lo?'low':'';
            return values;
        });
        return {entries,columns,mixed,rounds:[...rounds.values()].sort((a,b)=>a.round-b.round)};
    }

    function groupTable(models,difficulty) {
        const {entries,columns,mixed,rounds}=groupResults(models,difficulty);
        const h=help(), t=h.group, c=lang(), w=labels();
        const head='<tr><th scope="col">'+t.seat+' · '+h.model+'</th><th scope="col">'+hint(w[19],t.places)+'</th>'+
            c.axes.map((title,i)=>'<th scope="col">'+hint(title,h.axes[i])+'</th>').join('')+'</tr>';
        const first=rounds[0]?.round;
        const body=entries.map((m,j)=>{
            const place=m.ranked?m.firsts+' / '+m.ranked:'—';
            const cells=columns.map((col,i)=>{
                const {mean,n,mark}=col[j];
                const value=n?mean.toFixed(1):'—';
                const fact=n && observation(m.history.filter(r=>Number.isFinite(r.scores[axes[i]])),axes[i]);
                const tip=mixed?c.mixed:n?fill(t.mean,m.name,value,n)+' '+(fact?fact.tip+' ':'')+h.axes[i]:h.missing;
                const tag=mark?'<em>'+t[mark]+'</em>':'';
                return '<td><span class="wr-metric '+mark+'"'+explain(tip)+'><small>'+t.short[i]+'</small>'+value+tag+'</span></td>';
            }).join('');
            const start=m.byRound.get(first)?.seat;
            const badge=Number.isInteger(start) && start>=0 && start<entries.length ?
                '<span class="wr-start"'+explain(t.seat+' '+(start+1)+' · '+c.round+' '+first)+'>'+String(start+1).padStart(2,'0')+'</span>' : '';
            return '<tr><th scope="row"><div>'+badge+escape(m.name)+'</div></th><td><small>'+w[19]+'</small>'+hint(place,t.places)+'</td>'+cells+'</tr>';
        }).join('');
        const matches=rounds.map(h=>{
            const level=h.difficulty?c.terrain[h.difficulty]:'';
            const cells=entries.map(m=>{
                const r=m.byRound.get(h.round);
                if (!r) return '<td>—</td>';
                const seat=Number.isSafeInteger(r.seat)?'#'+(r.seat+1):'—';
                return '<td><b>'+t.place+' '+(r.rank??'—')+'</b><small>'+t.seat+' '+seat+' · '+escape(r.civ||'—')+'</small></td>';
            }).join('');
            return '<tr><th scope="row">'+h.round+' · '+level+'<small>'+escape(h.seed??'—')+'</small></th>'+cells+'</tr>';
        }).join('');
        return '<table class="wr-group"><thead>'+head+'</thead><tbody>'+body+'</tbody></table>'+
            '<p>'+(mixed?c.mixed:t.note)+'</p><details class="wr-places"><summary>'+t.schedule+' · '+rounds.length+'</summary>'+
            '<div class="wr-scroll" tabindex="0"><table><thead><tr><th scope="col">'+c.round+'</th>'+
            entries.map(m=>'<th scope="col">'+escape(m.name)+'</th>').join('')+'</tr></thead><tbody>'+matches+'</tbody></table></div></details>';
    }

    function duel(models,isSeries=false) {
        if(models.length<2) return '';
        const c=lang();
        const levels=isSeries ? Object.keys(c.terrain).filter(k=>models.some(s=>s.history.some(h=>h.difficulty===k))) : [];
        const group=isSeries && models.length>=3;
        const buttons=group && levels.length>1 ? '<div class="wr-levels">'+['',...levels].map(k=>
            '<button type="button" data-level="'+k+'" aria-pressed="'+(!k)+'">'+(c.terrain[k]||c.allLevels)+'</button>').join('')+'</div>' : '';
        const filter=!group && levels.length>1 ? '<label class="wr-filter">'+c.filter+'<select><option value="">'+c.allLevels+'</option>'+
            levels.map(k=>'<option value="'+k+'">'+c.terrain[k]+'</option>').join('')+'</select></label>' : '';
        const picker=j=>'<label>'+help().model+' '+(j?'B':'A')+'<select aria-label="'+(j ? c.right : c.left)+'">'+models.map((s,i)=>
            '<option value="'+i+'"'+(i===j?' selected':'')+'>'+escape((!isSeries && s.rank ? '#'+s.rank+' · ' : '')+s.name)+'</option>').join('')+'</select>'+
            '<span class="wr-choice" aria-hidden="true">'+escape((!isSeries && models[j].rank?'#'+models[j].rank+' · ':'')+models[j].name)+'</span></label>';
        return '<div class="wr-duel" data-models="'+escape(JSON.stringify(models))+'" data-series="'+Number(isSeries)+'">'+
            buttons+(group?'<div class="wr-overview" aria-live="polite">'+groupTable(models)+'</div>':'')+
            '<div class="wr-pick">'+picker(0)+'<strong>'+c.title+'</strong>'+picker(1)+'</div>'+filter+
            '<p class="wr-guide">'+help().how+'</p>'+
            '<div class="wr-panel" aria-live="polite">'+comparison(models[0],models[1],isSeries)+'</div>'+
            '<p>'+ (isSeries ? c.series : c.scale+' '+labels()[17])+'</p></div>';
    }

    function updateComparison(host,changed) {
        const picks=host.querySelectorAll('.wr-pick select');
        const models=JSON.parse(host.dataset.models);
        const level=host.querySelector('.wr-levels [aria-pressed="true"]')?.dataset.level || host.querySelector('.wr-filter select')?.value;
        if (changed) {
            const other=picks[0]===changed ? picks[1] : picks[0];
            if (changed.value===other.value) other.selectedIndex=Number(changed.dataset.previous ?? (changed===picks[0]?0:1));
            for (const p of picks) {
                p.dataset.previous=p.value;
                p.nextElementSibling.textContent=p.selectedOptions[0].textContent;
            }
        } else {
            const overview=host.querySelector('.wr-overview');
            if (overview) {
                const open=overview.querySelector('details').open;
                overview.innerHTML=groupTable(models,level);
                overview.querySelector('details').open=open;
            }
        }
        host.querySelector('.wr-panel').innerHTML=comparison(models[picks[0].value],models[picks[1].value],host.dataset.series==='1',level);
    }

    root.document?.addEventListener?.('change',event=>{
        const el=event.target;
        if (el.matches?.('.wr-pick select, .wr-filter select')) updateComparison(el.closest('.wr-duel'),el.matches('.wr-pick select')?el:null);
    });
    root.document?.addEventListener?.('click',event=>{
        const el=event.target.closest?.('.wr-levels button');
        if (!el) return;
        for (const b of el.parentNode.children) b.setAttribute('aria-pressed',String(b===el));
        updateComparison(el.closest('.wr-duel'));
    },true); // the full-screen board stops click propagation at its boundary

    function html(ui, ledger) {
        const d = match(ledger);
        if (!d || d.seats.length < 2 || !d.seats.some(s => s.decisions)) return '';
        const w = labels(), esc = v => ui.escapeHtml(String(v ?? '—'));
        const name = s => esc(s.name);
        const hero = d.winner ? (d.outcome === 'wonder' ? w[2] : w[1])+' · '+name(d.winner) : w[23];
        const facts = [], metrics=help().metrics;
        const tips=new Map([w[7],w[8],w[9],w[10],w[12],w[13],w[14]].map((label,i)=>[label,metrics[i]]));
        function fact(label, s, value, tip) {
            if (s) facts.push('<div'+explain(tip)+'><small>'+label+'</small><strong>'+name(s)+'</strong><b>'+value(s)+'</b></div>');
        }
        if (d.power && d.winner && d.power !== d.winner) fact(w[3],d.power,s=>s.power,metrics[6]);
        else fact(w[6],d.explored,s=>percent(s.coverage),metrics[1]);
        fact(w[4],d.accuracy,s=>percent(s.rate)+' · '+s.ok+'/'+s.rated,metrics[0]);
        fact(w[5],d.fast,s=>seconds(s.median),metrics[4]);
        const row = (label,fn) => {
            const tip=tips.get(label);
            const cell=content=>tip ? hint(content,tip) : content;
            return '<tr><th scope="row">'+cell(label)+'</th>'+d.seats.map(s=>'<td>'+cell(fn(s))+'</td>').join('')+'</tr>';
        };
        const bar = v => v == null ? '—' : '<meter min="0" max="100" value="'+v+'"></meter> '+percent(v);
        const turn = (s,k,label) => '<button type="button" data-seat="'+s.seat+'" data-turn="'+k+'" onclick="game.ui.openRecapTurn(Number(this.dataset.seat),Number(this.dataset.turn))">'+label+' '+k+'</button>';
        const evidence = s => {
            if (!Number.isSafeInteger(s.seat) || s.seat < 0 || !s.errors.length) return '—';
            return '<details><summary>'+w[16]+' '+s.errors[0]+' ('+s.errors.length+')</summary>'+
                s.errors.map(k=>'<div>'+turn(s,k,w[16])+(s.nextTurn[k] ? turn(s,s.nextTurn[k],w[25]) : '')+'</div>').join('')+'</details>';
        };
        const models=d.seats.slice().sort((a,b)=>Number(b===d.winner)-Number(a===d.winner) ||
            (a.rank??Infinity)-(b.rank??Infinity));
        return '<section class="war-recap"><small>'+w[0]+'</small><h3>'+hero+'</h3>'+duel(models.map(({nextTurn,errors,...s})=>s))+
            '<details class="wr-all"><summary>'+lang().all+'</summary><div class="wr-facts">'+facts.join('')+
            '</div><div class="wr-scroll" tabindex="0"><table><thead><tr><th></th>'+d.seats.map(s=>'<th scope="col">'+(ui.teamDotHtml ? ui.teamDotHtml(s.seat,10)+' ' : '')+(s.rank?'#'+s.rank+' · ':'')+name(s)+'<small>'+esc(s.civ)+' · '+s.decisions+' '+w[22]+'</small></th>').join('')+'</tr></thead><tbody>'+
            row(w[7],s=>s.rated ? bar(s.rate)+' <small>'+s.ok+' / '+s.rated+'</small>' : '—')+
            row(w[8],s=>bar(s.coverage))+row(w[9],s=>percent(s.idle))+
            row(w[10],s=>s.raids==null?'—':s.raids===0?w[11]:s.replies+' / '+s.raids)+
            row(w[12],s=>seconds(s.median)+' / '+seconds(s.p90))+
            row(w[13],s=>s.tokens==null?'—':Math.round(s.tokens))+row(w[14],s=>s.power??'—')+
            (d.seats.some(s=>s.errors.length)?row(w[15],evidence):'')+
            '</tbody></table></div><p>'+w[17]+' &nbsp; — '+w[24]+'</p></details></section>';
    }
    // Older series can have only the pooled history. Use explicit round
    // and seat IDs when raw evidence is present. Never join by model name.
    function seriesModels(models,matches) {
        const rounds=new Map();
        for (const m of Array.isArray(matches) ? matches : []) {
            if (Number.isSafeInteger(m?.round)) rounds.set(m.round,rounds.has(m.round) ? null : m);
        }
        const entry=h=>{
            const round=h?.round, m=rounds.get(round);
            const seated=Number.isSafeInteger(h?.seat) && Array.isArray(m?.seats) ? m.seats.filter(s=>s?.seat===h.seat) : [];
            const s=seated.length===1 ? seated[0] : null, st=s?.stats;
            const scores=Object.fromEntries(axes.map(k=>[k,number(h?.scores?.[k])]));
            if (s?.warmup || s?.decisions===0 || (rounds.has(round) && !m) || seated.length>1) for (const k of axes) scores[k]=null;
            if ((st?.rated ?? s?.counts?.rated)===0) scores.grounding=null;
            if (st && st.destroyedEff===0 && st.lostEff===0 &&
                (st.tacJudged===false || (st.episodes===0 && st.wonders===0))) scores.tactical=null;
            const difficulty=['easy','medium','hard'].includes(m?.difficulty) ? m.difficulty : null;
            const seatCount=s && new Set(m.seats.map(p=>p?.seat)).size===m.seats.length ? m.seats.length : null;
            const setupId=m?.comparable===true && typeof m.setupId==='string' ? m.setupId : null;
            const place=h?.rank ?? s?.rank;
            const rank=Number.isSafeInteger(place) && place>0 ? place : null;
            const observed=recordedFacts(st,rank,seatCount);
            return {round,scores,rank,observed,seat:h?.seat,civ:h?.civ ?? s?.civ,seed:m?.mapSeed,scale:m?.scale,difficulty,seatCount,setupId};
        };
        return models.map(s=>({name:s.name || s.model || '?',
            history:Array.isArray(s.history) ? s.history.map(entry) : []}));
    }

    function series(ui, payload) {
        const p = payload?.pooled?.models?.length ? payload.pooled : (typeof WarSeason !== 'undefined' && WarSeason.poolSeries(payload?.matches));
        if (!p || !p.models?.length) return '';
        const w = labels(), esc = x => ui.escapeHtml(String(x ?? '—'));
        const models=seriesModels(p.models,payload?.matches);
        if (models.length>=3) {
            const start=m=>m.history.find(h=>h.round===1)?.seat;
            if (models.every(m=>Number.isInteger(start(m)))) models.sort((a,b)=>start(a)-start(b));
        }
        const panel=models.filter(m=>m.history.length).length>=2 ? duel(models,true) : '';
        return '<section class="war-recap"><h3>'+w[18]+'</h3>'+panel+'<h4>'+help().overall+'</h4><div class="wr-facts">'+p.models.map(s=>{
            const c=s.counts;
            return '<div'+explain(help().record)+'><strong>'+esc(s.name || s.model)+'</strong><b>'+w[19]+' '+esc(s.firsts)+' / '+esc(s.matches)+'</b>'+
                '<small>'+w[20]+' · '+(Array.isArray(s.places)?s.places.map(place=>esc(typeof place === 'number' ? place : place?.rank)).join(' → '):'—')+'</small>'+
                '<small>'+w[7]+' · '+(c?.rated ? esc(c.okNonWait)+' / '+esc(c.rated):'—')+'</small></div>';
        }).join('')+'</div><p>'+w[21]+'</p></section>';
    }
    const api = {match,html,series,paired,seriesModels,rotationEvidence,groupResults};
    if (typeof module !== 'undefined' && module.exports) module.exports=api;
    else root.WarRecap=api;
})(globalThis);
