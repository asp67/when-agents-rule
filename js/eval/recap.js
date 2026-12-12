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
            evidence:["Does the lead hold up?", "Each map or difficulty shows the average point gap after both models played every seat. A dash means some scores or seats were missing.", "Score gap", "Approx. 95% interval", "Each map counts once. If the interval includes zero, the lead is unclear. With few maps these estimates are fragile. A dash means the gap was incomplete or showed too little variation to estimate uncertainty.", "An interval needs at least three maps with matching verified settings, complete rotations and measurable variation.", "Unclear", "Favors"],
            filter:'Head-to-head', all:'All difficulties', terrain:{easy:'Summer',medium:'Winter',hard:'Desert'},
            observed:['Higher order acceptance rate','Lower share of idle workers','Explored more of the map','Led or tied for power more often'],
            vs:'vs', edge:'Largest average lead', trace:'Compare individual rounds', round:'Round', setup:'Seat & civilization', maps:'Different map seeds', missingSeed:'Seed history incomplete',
            single:'One map seed. Results may differ on other maps.',
            traceHelp:'Each cell shows the two scores in selector order. Bold marks the higher score. A dash means no usable score.',
            muted:'Early sample. More decisions are needed for a direct comparison.', mixed:'Different scoring scales. Compare these rounds separately.',
            title:'Head to head', all:'All models and turn history', left:'Left model', right:'Right model',
            axes:['Following rules','Economy & production','Scouting & navigation','Combat & response','Control over time'],
            scale:'WAR categories · 0–100. Higher scores are better. The figures under each bar show one part of the evidence.',
            series:'Mean scores out of 100 for rounds both models played. Each round counts once. The figures below the bars count higher scores, excluding ties.',
            shared:'Shared rounds', led:'Ahead', early:'Early sample', unknown:'No comparable data',
            lead:'Power lead incl. ties', battles:'Battles', errors:'Recorded refusals', clear:'No rated orders refused', next:'Next turn, orders accepted', again:'Same issue again',
            reasons:['Insufficient resources','Building unavailable at this age','Unit unavailable at this age','Invalid map tile','No workers available to build','No workers available for farms','No workers to reassign','Target out of sight','Missing input','Unreadable command','Invalid reference','Requirement unmet'],
            tie:'Tie', gap:'pts', inspect:'Most frequent refusal', rounds:'Rounds with scores'
        },
        de: {
            evidence:["Bleibt der Vorsprung bestehen?", "Jede Spalte zeigt den mittleren Punktabstand, nachdem beide Modelle jeden Platz gespielt haben. Ein Strich steht für fehlende Werte oder Plätze.", "Punktabstand", "Ca. 95%-Intervall", "Jede Karte zählt einmal. Enthält das Intervall die Null, bleibt die Führung offen. Bei wenigen Karten ist die Schätzung unsicher. Ein Strich bedeutet fehlende Werte oder zu wenig Streuung.", "Ein Intervall benötigt mindestens drei Karten mit gleichen geprüften Einstellungen, vollständigen Rotationen und messbarer Streuung.", "Unklar", "Vorteil für"],
            filter:'Direktvergleich', all:'Alle Stufen', terrain:{easy:'Sommer',medium:'Winter',hard:'Wüste'},
            observed:['Höhere Annahmequote','Geringerer Anteil untätiger Arbeiter','Mehr von der Karte erkundet','Häufiger allein oder gemeinsam an der Spitze der Machtwertung'],
            vs:'zu', edge:'Größter mittlerer Vorsprung', trace:'Einzelne Runden vergleichen', round:'Runde', setup:'Platz & Zivilisation', maps:'Verschiedene Karten-Seeds', missingSeed:'Karten-Seeds unvollständig',
            single:'Ein Karten-Seed. Ob der Vorsprung auf anderen Karten bestehen bleibt, ist offen.',
            traceHelp:'Die Werte stehen in der Reihenfolge der Modellauswahl. Der höhere Wert ist fett. Ein Strich steht für fehlende Daten.',
            muted:'Wenig Daten. Für den Direktvergleich fehlen noch Entscheidungen.', mixed:'Unterschiedliche Wertungsskalen. Bitte die Runden einzeln vergleichen.',
            title:'Direktvergleich', all:'Alle Modelle und Zugverlauf', left:'Modell links', right:'Modell rechts',
            axes:['Regeln einhalten','Wirtschaft & Produktion','Erkundung & Navigation','Kampf & Reaktion','Kontrolle im Spielverlauf'],
            scale:'WAR-Kategorien · 0–100. Höhere Werte sind besser. Unter jedem Balken steht eine der zugrunde liegenden Beobachtungen.',
            series:'Durchschnittliche Punktzahl von 100 in gemeinsamen Runden. Jede Runde zählt einmal. Unter den Balken steht, wie oft das Modell vorn lag. Gleichstände zählen für keine Seite.',
            shared:'Gemeinsame Runden', led:'Vorn', early:'Wenig Daten', unknown:'Keine Vergleichsdaten',
            lead:'Stärkste Partei inkl. Gleichstand', battles:'Gefechte', errors:'Abgelehnte Befehle', clear:'Kein gewerteter Befehl abgelehnt', next:'Im Folgezug angenommen', again:'Gleicher Fehler erneut',
            reasons:['Ressourcen fehlen','Gebäude in diesem Zeitalter nicht verfügbar','Einheit in diesem Zeitalter nicht verfügbar','Ungültiges Kartenfeld','Keine Arbeiter zum Bauen verfügbar','Keine Arbeiter für Felder verfügbar','Keine Arbeiter zum Umverteilen','Ziel außer Sicht','Fehlende Angabe','Unlesbarer Befehl','Ungültiger Verweis','Voraussetzung fehlt'],
            tie:'Gleichstand', gap:'Pkt.', inspect:'Häufigster Ablehnungsgrund', rounds:'Runden mit Wertung'
        },
        es: {
            evidence:["¿Se mantiene la ventaja?", "Cada columna muestra la diferencia media de puntos tras jugar ambos modelos en cada posición. Una raya indica que faltan puntuaciones o posiciones.", "Diferencia", "Intervalo aprox. del 95 %", "Cada mapa cuenta una vez. Si el intervalo incluye el cero, la ventaja es incierta. Con pocos mapas la estimación es frágil. Una raya indica datos incompletos o variación insuficiente.", "El intervalo requiere al menos tres mapas con ajustes verificados idénticos, rotaciones completas y variación medible.", "Sin claridad", "Favorece a"],
            filter:'Comparación directa', all:'Todas las dificultades', terrain:{easy:'Verano',medium:'Invierno',hard:'Desierto'},
            observed:['Mayor tasa de aceptación','Menor proporción de trabajadores inactivos','Exploró más terreno','Lideró en poder con más frecuencia, incluidos los empates'],
            vs:'frente a', edge:'Mayor ventaja media', trace:'Comparar rondas individuales', round:'Ronda', setup:'Puesto y civilización', maps:'Semillas de mapa distintas', missingSeed:'Faltan semillas de mapa',
            single:'Solo se usó una semilla. No sabemos si la ventaja se mantiene en otros mapas.',
            traceHelp:'Cada celda muestra las puntuaciones en el orden de selección. La mayor aparece en negrita. Un guion indica que faltan datos.',
            muted:'Aún hay pocas decisiones para comparar.', mixed:'Escalas distintas. Compara estas rondas por separado.',
            title:'Comparación directa', all:'Todos los modelos e historial de turnos', left:'Modelo izquierdo', right:'Modelo derecho',
            axes:['Cumplimiento de reglas','Economía y producción','Exploración y navegación','Combate y reacción','Control durante la partida'],
            scale:'Categorías WAR · 0–100. Más puntos es mejor. Cada barra muestra un ejemplo de los datos utilizados.',
            series:'Puntuaciones medias sobre 100 en rondas compartidas. Cada ronda cuenta una vez. Debajo se indica cuántas veces quedó por delante cada modelo, sin contar empates.',
            shared:'Rondas compartidas', led:'Por delante', early:'Pocos datos', unknown:'Sin datos comparables',
            lead:'Liderazgo en poder con empates', battles:'Batallas', errors:'Órdenes rechazadas', clear:'Ninguna orden evaluada fue rechazada', next:'Órdenes aceptadas en el siguiente turno', again:'Se repitió el problema',
            reasons:['Recursos insuficientes','Edificio no disponible en esta edad','Unidad no disponible en esta edad','Casilla no válida','Sin trabajadores para construir','Sin trabajadores para granjas','Sin trabajadores para reasignar','Objetivo fuera de vista','Falta un parámetro','Orden ilegible','Referencia no válida','Requisito incumplido'],
            tie:'Empate', gap:'pts', inspect:'Motivo de rechazo más frecuente', rounds:'Rondas puntuadas'
        },
        zh: {
            evidence:["领先优势稳定吗？", "双方都轮换所有席位后，每列显示平均分差。横线表示分数或席位不完整。", "分差", "约 95% 区间", "每张地图只计一次。若区间包含零，则领先优势不明确。地图较少时，估计不稳定。横线表示数据不完整或差异波动过小。", "估算区间需要至少三张地图，设置相同且经过验证，席位轮换完整，分差存在可测的波动。", "尚不明确", "倾向于"],
            filter:'两两比较', all:'全部难度', terrain:{easy:'夏季',medium:'冬季',hard:'沙漠'},
            observed:['指令通过率更高','闲置工人的比例更低','探索了更多地图区域','实力领先或并列第一的时间占比更高'],
            vs:'对比', edge:'平均领先幅度最大', trace:'逐局比较', round:'局次', setup:'座位与文明', maps:'不同的地图种子数', missingSeed:'地图种子记录不完整',
            single:'只使用了一个地图种子，无法判断换地图后能否保持优势。',
            traceHelp:'每格按选择顺序显示双方得分。较高分用粗体标记，短横线表示缺少数据。',
            muted:'决策样本较少，暂时无法直接比较。', mixed:'评分尺度不同，请分开比较。',
            title:'直接对比', all:'所有模型和回合记录', left:'左侧模型', right:'右侧模型',
            axes:['遵守规则','经济和生产','侦察和导航','战斗和应对','全局控制'],
            scale:'WAR 分项得分为 0–100 分，越高越好。条形图下方显示一项相关实测数据。',
            series:'仅统计双方共同参与的对局，满分 100 分，每局权重相同。下方显示各模型得分领先的局数，不计平局。',
            shared:'共同对局', led:'领先', early:'数据较少', unknown:'无可比数据',
            lead:'实力领先（含并列）', battles:'战斗次数', errors:'被拒绝的指令', clear:'没有被拒绝的已评分指令', next:'下一回合接受的非等待指令', again:'同一问题再次出现',
            reasons:['资源不足','当前时代无法建造此建筑','当前时代无法训练此单位','地图格无效','没有工人可供建造','没有工人可供耕作','没有工人可供调配','目标不在视野内','缺少参数','无法解析指令','引用无效','未满足条件'],
            tie:'持平', gap:'分', inspect:'最常见的拒绝原因', rounds:'有评分的对局'
        }
    };
    const lang = () => copy[typeof getUiLang === 'function' ? getUiLang() : 'en'] || copy.en;
    const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
            return '<div class="wr-h'+j+'"><small>'+escape(j?b.name:a.name)+'</small><strong>'+title+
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
        const headers=data.blocks.map(b=>'<th scope="col">'+escape(data.byMap?b.seed:c.terrain[b.level])+'</th>').join('');
        const signed=v=>(v>0?'+':'')+v.toFixed(1);
        const cell=gap=>{
            if (gap==null) return '<td>—</td>';
            const v=tenth(gap);
            return '<td>'+(v===0 ? c.tie : '<strong class="wr-h'+(v>0?0:1)+'">'+signed(v)+'</strong>')+'</td>';
        };
        const rows=data.rows.map(({gaps,interval},i)=>{
            let range='—';
            if (interval) {
                const side=interval.lo>0 ? 0 : interval.hi<0 ? 1 : null;
                const label=side==null ? w[6] : '<strong class="wr-h'+side+'">'+w[7]+' '+escape(side?right.name:left.name)+'</strong>';
                range=label+'<small>'+signed(interval.lo)+' … '+signed(interval.hi)+'</small>';
            }
            return '<tr><th scope="row">'+c.axes[i]+'</th>'+gaps.map(cell).join('')+
                (hasInterval?'<td>'+range+'</td>':'')+'</tr>';
        }).join('');
        return '<details class="wr-evidence" open><summary>'+w[0]+'</summary>'+
            '<div class="wr-legend"><strong class="wr-h0">+ '+escape(left.name)+'</strong><strong class="wr-h1">− '+escape(right.name)+'</strong></div>'+
            '<p>'+w[1]+'</p><div tabindex="0" class="wr-scroll"><table><thead><tr><th scope="col">'+w[2]+'</th>'+headers+
            (hasInterval?'<th scope="col">'+w[3]+'</th>':'')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+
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
        const cell=(x,y)=>{
            const val=(v,win,side)=>v==null ? '–' : win ? '<b class="wr-h'+side+'">'+v.toFixed(1)+'</b>' : v.toFixed(1);
            const both=x!=null && y!=null;
            return '<td>'+val(x,both && x>y,0)+' / '+val(y,both && y>x,1)+'</td>';
        };
        const setup=(h,i)=>'<span class="wr-h'+i+'">'+
            (Number.isSafeInteger(h.seat) && h.seat>=0 ? '#'+(h.seat+1)+' ' : '')+escape(h.civ || '–')+'</span>';
        const seedLabel=(a,b)=>seeds.size>1 && a.seed!=null && a.seed===b.seed
            ? '<small class="wr-seed">'+escape(a.seed)+'</small>' : '';
        const levelLabel=(a,b)=>a.difficulty && a.difficulty===b.difficulty
            ? '<small class="wr-seed">'+c.terrain[a.difficulty]+'</small>' : '';
        const body=pair.shared.map(([a,b])=>'<tr><th scope="row">'+a.round+levelLabel(a,b)+seedLabel(a,b)+'</th><td class="wr-layout">'+
            setup(a,0)+setup(b,1)+'</td>'+
            axes.map(k=>cell(tenth(a.scores?.[k]),tenth(b.scores?.[k]))).join('')+'</tr>').join('');
        const legend='<div class="wr-legend"><strong class="wr-h0">'+escape(left.name)+
            '</strong><strong class="wr-h1">'+escape(right.name)+'</strong></div>';
        return '<p>'+scope+'</p><details class="wr-rounds"><summary>'+c.trace+'</summary>'+legend+'<p>'+c.traceHelp+
            '</p><div tabindex="0" class="wr-scroll"><table><thead><tr><th scope="col">'+c.round+'</th><th scope="col">'+c.setup+'</th>'+
            c.axes.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div></details>';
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
            const side=j=>{
                const v=j ? y : x;
                const note=r ? (r.n ? c.led+' · '+r.leads[j]+' / '+r.n : null) : facts[j][i];
                return '<div class="wr-side"><div class="wr-scale"><b>'+(v==null ? '–' : v.toFixed(1))+
                    '</b><span><i style="width:'+Math.min(100,Math.max(0,v||0))+'%"></i></span></div><small>'+
                    (v==null ? w[24] : note || '–')+'</small></div>';
            };
            const delta = caution ? c.early : gap==null ? c.unknown : gap===0 ? c.tie :
                (gap>0 ? '◀ ' : '')+Math.abs(gap).toFixed(1)+' '+c.gap+(gap<0 ? ' ▶' : '');
            return '<div class="wr-axis">'+side(0)+'<div class="wr-key">'+c.axes[i]+
                '<small>'+delta+'</small></div>'+side(1)+'</div>';
        });
        return highlights(a,b,pair)+(pair ? '<p>'+c.shared+' · '+pair.rounds+'</p>' : '')+rows.join('')+
            (pair ? rotationTable(pair,a,b)+roundTable(pair,a,b) : '')+
            (isSeries || (!a.example && !b.example) ? '' : '<div class="wr-inspect"><strong>'+c.inspect+'</strong><div>'+refusal(a)+refusal(b)+'</div></div>');
    }

    function duel(models,isSeries=false) {
        if(models.length<2) return '';
        const c=lang();
        const levels=isSeries ? Object.keys(c.terrain).filter(k=>models.some(s=>s.history.some(h=>h.difficulty===k))) : [];
        const filter=levels.length>1 ? '<label class="wr-filter">'+c.filter+'<select><option value="">'+c.all+'</option>'+
            levels.map(k=>'<option value="'+k+'">'+c.terrain[k]+'</option>').join('')+'</select></label>' : '';
        const picker=j=>'<select aria-label="'+(j ? c.right : c.left)+'">'+models.map((s,i)=>
            '<option value="'+i+'"'+(i===j?' selected':'')+'>'+escape((!isSeries && s.rank ? '#'+s.rank+' · ' : '')+s.name)+'</option>').join('')+'</select>';
        return '<div class="wr-duel" data-models="'+escape(JSON.stringify(models))+'" data-series="'+Number(isSeries)+'">'+
            '<div class="wr-pick">'+picker(0)+'<strong>'+c.title+'</strong>'+picker(1)+'</div>'+filter+
            '<div class="wr-panel" aria-live="polite">'+comparison(models[0],models[1],isSeries)+'</div>'+
            '<p>'+ (isSeries ? c.series : c.scale+' '+labels()[17])+'</p></div>';
    }

    root.document?.addEventListener?.('change',event=>{
        const el=event.target;
        if (!el.matches?.('.wr-pick select, .wr-filter select')) return;
        const host=el.closest('.wr-duel'), picks=host.querySelectorAll('.wr-pick select');
        const models=JSON.parse(host.dataset.models);
        const other=picks[0]===el ? picks[1] : picks[0];
        if (el.value===other.value) other.selectedIndex=Number(el.dataset.previous ?? (el===picks[0]?0:1));
        for (const p of picks) p.dataset.previous=p.value;
        host.querySelector('.wr-panel').innerHTML=comparison(models[picks[0].value],models[picks[1].value],host.dataset.series==='1',host.querySelector('.wr-filter select')?.value);
    });

    function html(ui, ledger) {
        const d = match(ledger);
        if (!d || d.seats.length < 2 || !d.seats.some(s => s.decisions)) return '';
        const w = labels(), esc = v => ui.escapeHtml(String(v ?? '—'));
        const name = s => esc(s.name);
        const hero = d.winner ? (d.outcome === 'wonder' ? w[2] : w[1])+' · '+name(d.winner) : w[23];
        const facts = [];
        function fact(label, s, value) {
            if (s) facts.push('<div><small>'+label+'</small><strong>'+name(s)+'</strong><b>'+value(s)+'</b></div>');
        }
        if (d.power && d.winner && d.power !== d.winner) fact(w[3],d.power,s=>s.power);
        else fact(w[6],d.explored,s=>percent(s.coverage));
        fact(w[4],d.accuracy,s=>percent(s.rate)+' · '+s.ok+'/'+s.rated);
        fact(w[5],d.fast,s=>seconds(s.median));
        const row = (label,fn) => '<tr><th scope="row">'+label+'</th>'+d.seats.map(s=>'<td>'+fn(s)+'</td>').join('')+'</tr>';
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
            return {round,scores,seat:h?.seat,civ:h?.civ ?? s?.civ,seed:m?.mapSeed,scale:m?.scale,difficulty,seatCount,setupId};
        };
        return models.map(s=>({name:s.name || s.model || '?',
            history:Array.isArray(s.history) ? s.history.map(entry) : []}));
    }

    function series(ui, payload) {
        const p = payload?.pooled?.models?.length ? payload.pooled : (typeof WarSeason !== 'undefined' && WarSeason.poolSeries(payload?.matches));
        if (!p || !p.models?.length) return '';
        const w = labels(), esc = x => ui.escapeHtml(String(x ?? '—'));
        const models=seriesModels(p.models,payload?.matches);
        const panel=models.filter(m=>m.history.length).length>=2 ? duel(models,true) : '';
        return '<section class="war-recap"><h3>'+w[18]+'</h3>'+panel+'<div class="wr-facts">'+p.models.map(s=>{
            const c=s.counts;
            return '<div><strong>'+esc(s.name || s.model)+'</strong><b>'+w[19]+' '+esc(s.firsts)+' / '+esc(s.matches)+'</b>'+
                '<small>'+w[20]+' · '+(Array.isArray(s.places)?s.places.map(place=>esc(typeof place === 'number' ? place : place?.rank)).join(' → '):'—')+'</small>'+
                '<small>'+w[7]+' · '+(c?.rated ? esc(c.okNonWait)+' / '+esc(c.rated):'—')+'</small></div>';
        }).join('')+'</div><p>'+w[21]+'</p></section>';
    }
    const api = {match,html,series,paired,seriesModels,rotationEvidence};
    if (typeof module !== 'undefined' && module.exports) module.exports=api;
    else root.WarRecap=api;
})(globalThis);
