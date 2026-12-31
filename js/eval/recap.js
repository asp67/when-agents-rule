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
    // The evaluator may match a response after the first reported loss.
    // Keep decision order, including the observation that closed the alert.
    function incidents(tactical,turns) {
        const windowSize=root.WarEval?.RESPONSE_WINDOW;
        const unique=new Map();
        for (const t of turns) unique.set(t.turn,unique.has(t.turn)?null:t);
        const events=[];
        for (const e of tactical.list || []) {
            if (!['attack','wonder'].includes(e.kind) || !Number.isSafeInteger(e.decision)) continue;
            const start=e.decision-1, first=turns[start];
            if (!first || first.turn!==e.turn || !Number.isSafeInteger(e.turn) || e.turn<1) continue;
            const steps=new Map();
            function add(i,kind,detail) {
                const t=turns[i];
                if (!t || !Number.isSafeInteger(t.turn) || t.turn<1) return;
                if (!steps.has(i)) steps.set(i,{turn:t.turn,sec:number(t.sec),link:unique.get(t.turn)===t,items:[]});
                steps.get(i).items.push({kind,detail});
            }
            const targets=first.homeThreat?.targets;
            add(start,e.kind,targets ? [...new Set(targets.map(t=>t.type))] : e.what);
            if (e.kind==='attack') {
                const end=Math.min(turns.length-1,start+e.decisions);
                for (let i=start;i<=end;i++) {
                    const lost=turns[i].fallen?.map(f=>f.type);
                    if (lost?.length) add(i,'lost',lost);
                }
                if (e.outcome==='held') add(end,'held');
                if (e.outcome==='open') add(end,'open');
            }
            const answer=e.answer, idx=answer?.decision-1;
            if (answer && idx>=start && turns[idx]?.turn===answer.turn) {
                add(idx,'order',answer.action);
            } else {
                const observed=turns.slice(start,start+windowSize);
                const complete=tactical.judged && observed.length===windowSize && observed.every(t=>
                    Array.isArray(t.cmds) && t.commands===t.cmds.length && t.outcomes?.length===t.commands &&
                    t.outcomes.every(o=>o.verdict && !['unknown','harnessFault'].includes(o.verdict)));
                if (complete && !answer) add(start+windowSize-1,'none',windowSize);
                else add(start,'unknown');
            }
            const focus=e.kind==='attack' && targets?.length ? targets[0] : e.at;
            const point=Number.isFinite(focus?.x) && Number.isFinite(focus?.z) ? {x:focus.x,z:focus.z} : null;
            events.push({point,steps:[...steps].sort(([i],[j])=>i-j).map(([,s])=>s)});
        }
        return events;
    }

    const ages=['stone','neolithic','bronze','iron'];
    // Read one seat only, in decision order. An observation clock is not the
    // execution time. Only the match timeline can supply an exact arrival.
    function advancement(turns, timeline=[]) {
        if (!turns.length || turns.some((t,i)=>!Number.isSafeInteger(t.turn) || t.turn<1 ||
            !Number.isFinite(t.sec) || t.sec<0 || (i && (turns[i-1].turn>=t.turn || turns[i-1].sec>t.sec)))) return [];
        const stamp=t=>({turn:t.turn,sec:t.sec});
        const ok=(t,j,code)=>t.age?.aligned && t.outcomes?.[j]?.code===code &&
            t.outcomes[j].verdict==='ok' && !t.outcomes[j].stale;
        const rows=[];
        for (const [k,target] of ages.entries()) {
            if (!k) continue;
            const source=ages[k-1];
            const starts=turns.filter(t=>t.age?.current===source && t.age.next===target && t.age.advancing===null &&
                t.cmds.some((c,j)=>c.action==='upgrade_age' && ok(t,j,'ageUpStarted')));
            if (starts.length!==1) continue;
            const start=starts[0], index=turns.indexOf(start);
            const before=turns.slice(0,index+1);
            // A missing snapshot might have shown enough resources earlier.
            const complete=before.every((t,i)=>t.turn===i+1 && ages.includes(t.age?.current) &&
                ages.indexOf(t.age.current)<k && (t.age.current!==source ||
                    (t.age.next===target && t.age.advancing===null && typeof t.age.funded==='boolean')));
            const ready=complete && before.find(t=>!t.cutoff && t.age.current===source && t.age.funded);
            const after=turns.slice(index+1);
            const seen=after.find(t=>t.age?.current===target);
            const events=timeline.filter(e=>e.age===target);
            const arrival=events.length===1 ? number(events[0].sec) : null;
            if (events.length>1 || (arrival!=null && (arrival<start.sec || (seen && seen.sec<arrival) ||
                after.some(t=>t.sec>arrival && t.age?.current===source)))) continue;
            if (!seen && arrival==null) continue;
            const row={target, ready:ready ? {...stamp(ready),budget:ready.age.budget} : null, order:stamp(start), arrival,
                seen:seen ? stamp(seen) : null};
            // Keep the game clock intact. A provider cutoff cannot establish a
            // missed opportunity. A submitted plan with no game orders is distinct.
            row.excluded=before.filter(t=>t.age?.current===source && t.cutoff).map(stamp);
            row.plans=ready ? before.filter(t=>t.turn>=ready.turn && t.turn<start.turn && t.planOnly).map(stamp) : [];
            // First verified premature request per upgrade. The prerequisite
            // must be explicit, and the upgrade must already have started.
            const startSlot=start.cmds.findIndex((c,j)=>c.action==='upgrade_age' && ok(start,j,'ageUpStarted'));
            for (let i=index;i<turns.length;i++) {
                const t=turns[i];
                if (t.age?.current!==source || t.age.next!==target || (arrival!=null && t.sec>arrival) ||
                    (i>index && t.age.advancing!==target)) break;
                const c=t.cmds.find((cmd,j)=>cmd.needsAge===target && (i>index || j>startSlot));
                if (!c) continue;
                // Same unit type in the new age, with its own accepted result.
                // A different accepted order in a mixed batch proves nothing.
                const retry=turns.slice(i+1).find(r=>r.age?.current===target &&
                    r.cmds.some((other,j)=>other.action==='train_unit' && other.name===c.name && ok(r,j,'trainUnit')));
                const next=turns[i+1];
                const underway=next?.age?.current===source && next.age.advancing===target &&
                    next.age.progress!=null && next.age.progress<100 ? {...stamp(next),percent:next.age.progress} : null;
                row.blocked={unit:c.name, at:stamp(t), underway, retry:retry ? stamp(retry) : null};
                break;
            }
            rows.push(row);
        }
        return rows;
    }

    // Compare each refusal with the first matching request in the next
    // three decisions. A later success proves acceptance, never intent.
    function retries(turns) {
        const rows=[];
        const accepted={build_structure:'buildStarted',research_tech:'researchStarted',assign_workers:'reassigned'};
        const valid=t=>Number.isSafeInteger(t.turn) && t.turn>0 && Number.isFinite(t.sec) && t.sec>=0;
        const same=(a,b)=>a.action===b.action && a.retry && b.retry && a.retry.name===b.retry.name &&
            (a.action==='research_tech' || (a.x===b.x && a.z===b.z));
        if (turns.some((t,i)=>!valid(t) || (i && (turns[i-1].turn>=t.turn || turns[i-1].sec>t.sec)))) return rows;
        for (const [i,t] of turns.entries()) {
            if (!t.aligned) continue;
            for (const [k,c] of t.cmds.entries()) {
                const x=t.outcomes[k];
                if (!c.retry || x.stale || x.verdict!=='avoidable' ||
                    t.cmds.some((other,j)=>j!==k && same(c,other))) continue;
                if (!c.retry.gap && !(c.action==='assign_workers' &&
                    ['assignIdleTaken','assignFromEmpty','assignFromBusy'].includes(x.code))) continue;
                const row={...c.retry,action:c.action,x:c.x,z:c.z,turn:t.turn,reason:x.code};
                rows.push(row);
                let left=3;
                for (let j=i+1;j<turns.length && left;j++) {
                    const u=turns[j];
                    if (u.turn!==turns[j-1].turn+1) break;
                    if (u.cutoff) continue;
                    if (!u.planOnly && (!u.aligned || !u.cmds.length || u.outcomes.some(o=>
                        ['unknown','harnessFault'].includes(o.verdict)))) break;
                    left--;
                    const matches=u.cmds.filter(next=>same(c,next));
                    if (!matches.length) continue;
                    if (matches.length!==1) break;
                    const next=matches[0], y=u.outcomes[u.cmds.indexOf(next)];
                    if (y.stale || y.verdict==='contended') break;
                    const ok=y.verdict==='ok' && y.code===accepted[c.action];
                    if (!ok && !(y.verdict==='avoidable' && y.code===x.code &&
                        (x.code!=='cannotAfford' || next.retry.gap))) break;
                    row.next={...next.retry,turn:u.turn,ok};
                    break;
                }
            }
        }
        return rows;
    }

    function categoryScores(s) {
        const t=s.tactical || {};
        const scores = axes.map(key=>s.decisions ? number(s[key]?.score) : null);
        // Do not display a prior alone as observed combat or rule following.
        if (!(s.grounding?.rated>0)) scores[0] = null;
        if (!(t.exchange != null || (t.judged && (t.episodes || t.wonders)))) scores[3] = null;
        return scores;
    }

    // The built-in opponent is recorded as "ki". A newcomer's first match is against it, and
    // the headline read "Winner · ki".
    const seatName = s => s.model === 'ki' && (!s.name || s.name === 'ki')
        ? (typeof globalThis.t === 'function' ? globalThis.t('opp.ruleBased') : 'Rule-based AI') : s.name || s.model;

    function match(ledger) {
        if (!ledger || !ledger.results) return null;
        const rows = ledger.results.ranking || [];
        const seats = ledger.profile().seats.map(s => {
            const row = rows.find(r => r.id === s.id) || {};
            const g = s.grounding, e = s.efficiency, t = s.tactical;
            const judged = g.rated > 0;
            const recorded = ledger.seats?.get?.(s.id)?.turns || [];
            const turns = recorded.slice().sort((a,b)=>a.turn-b.turn);
            const nextTurn = {};
            for (let i=1;i<turns.length;i++) if (Number.isSafeInteger(turns[i].turn) && turns[i].turn>0)
                nextTurn[turns[i-1].turn]=turns[i].turn;
            const scores = categoryScores(s);
            return {
                name: seatName(s) || s.id, model: s.model, id: s.id, seat: s.seat, civ: s.civ,
                decisions: s.decisions, rank: number(row.rank), winner: !!row.winner,
                warmup: !!s.warmup, scores, index: number(s.index?.value), battles: number(t.battles),
                lead: s.strategy?.leadShare==null ? null : number(100*s.strategy.leadShare),
                example: example(g,turns), nextTurn, incidents: incidents(t,recorded),
                progress: advancement(turns,s.strategy?.ages), retries: retries(recorded),
                power: number(row.power), stale: g.stale || 0, ok: judged ? g.okNonWait : null, rated: judged ? g.rated : null,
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
        zh: ['对局回顾','获胜者','守住奇观','最终实力最高','指令接受率最高','回复中位时间最短','探索最多','已接受指令','地图探索率','闲置工人','遇袭后立即响应','未受袭','中位数 / 最慢 10% 起点','每条已接受指令的输出词元','最终实力','查看失败指令','回合','仅一局。排除等待和有争议的指令。回复时间也受服务器影响。一次袭击不足以得出结论。','系列赛回顾','第一名次数','名次','同一地图上的多局比赛相互关联。结果仅描述本系列赛。','决策次数','未记录获胜者','缺少数据','下一次决策'],
        'pt-BR': ['Resumo da partida', 'Vencedor', 'Manteve a Maravilha', 'Mais poder no final', 'Maior taxa de aceitação', 'Resposta mediana mais rápida', 'Mais terreno explorado', 'Ordens aceitas', 'Mapa explorado', 'Trabalhadores ociosos', 'Respostas imediatas a incursões', 'Nenhuma incursão', 'Resposta típica / 10% mais lentas a partir de', 'Tokens de saída por ordem aceita', 'Poder final', 'Rever ordens com falha', 'Turno', 'Uma partida. As ordens não incluem esperas nem ações disputadas. Os tempos de resposta também dependem do servidor. Uma única incursão diz pouco.', 'Resumo da série', 'Primeiros lugares', 'Colocações', 'Partidas repetidas no mesmo mapa estão relacionadas. Encare isto como uma descrição desta série.', 'Decisões', 'Nenhum vencedor registrado', 'Dados ausentes', 'Próxima decisão']
    };
    const labels = () => words[typeof getUiLang === 'function' ? getUiLang() : 'en'] || words.en;
    const percent = v => v == null ? '—' : v.toFixed(1)+'%';
    const seconds = v => v == null ? '—' : (v/1000).toFixed(1)+' s';
    const copy = {
        en: {
            evidence:["Does the lead hold up?", "Each map or difficulty shows the average point gap after both models played every seat. A dash means some scores or seats were missing.", "Score gap", "Approx. 95% interval", "Each map counts once. If the range includes a tie, the lead is unclear. With few maps these estimates are fragile. A dash means the gap was incomplete or showed too little variation to estimate uncertainty.", "An interval needs at least three maps with matching verified settings, complete rotations and measurable variation.", "Unclear", "Favors"],
            allLevels:'All difficulties', terrain:{easy:'Summer',medium:'Winter',hard:'Desert'},
            observed:['Higher order acceptance rate','Lower share of idle workers','Explored more of the map','Led or tied for power more often'],
            vs:'vs', edge:'Largest average lead', trace:'Compare individual rounds', round:'Round', setup:'Seat & civilization', maps:'Different map seeds', missingSeed:'Seed history incomplete',
            single:'One map seed. Results may differ on other maps.',
            traceHelp:'Each cell shows the two scores in selector order. Bold marks the higher score. A dash means no usable score.',
            muted:'Early sample. More decisions are needed for a direct comparison.', mixed:'Different scoring scales. Compare these rounds separately.',
            title:'Head to head', all:'All models and turn history', left:'Left model', right:'Right model',
            axes:['Following rules','Economy & production','Scouting & navigation','Combat & response','Control over time'],
            observationNote:'The figures under each bar show one part of the evidence.',
            series:'Each shared round counts once in the average score. “Ahead” counts higher scores. The extra line shows one part of play across those rounds when both models have records.',
            shared:'Shared rounds', led:'Ahead', early:'Early sample', unknown:'No comparable data',
            lead:'Power lead incl. ties', battles:'Battles', errors:'Recorded refusals', clear:'No rated orders refused', next:'Next turn, orders accepted', again:'Same issue again',
            reasons:['Insufficient resources','Building unavailable at this age','Unit unavailable at this age','Invalid map tile','No workers available to build','No workers available for farms','No workers to reassign','Target out of sight','Missing input','Unreadable command','Invalid reference','Requirement unmet'],
            tie:'Tie', gap:'pts', inspect:'Most frequent refusal', rounds:'Rounds with scores',
            naturalWins:'Natural wins', draws:'draws', draw:'draw',
            stratifiedNote:'{0} balanced worlds ({1} games, seat & civ swapped per difficulty). Descriptive evidence for this series.',
            winnerVsProfile:'{0} won on the board despite a lower Match Profile ({1} vs {2}) — natural victory always decides the match.'
        },
        de: {
            evidence:["Bleibt der Vorsprung bestehen?", "Jede Spalte zeigt den mittleren Punktabstand, nachdem beide Modelle jeden Platz gespielt haben. Ein Strich steht für fehlende Werte oder Plätze.", "Punktabstand", "Ca. 95%-Intervall", "Jede Karte zählt einmal. Enthält das Intervall die Null, bleibt die Führung offen. Bei wenigen Karten ist die Schätzung unsicher. Ein Strich bedeutet fehlende Werte oder zu wenig Streuung.", "Ein Intervall benötigt mindestens drei Karten mit gleichen geprüften Einstellungen, vollständigen Rotationen und messbarer Streuung.", "Unklar", "Vorteil für"],
            allLevels:'Alle Stufen', terrain:{easy:'Sommer',medium:'Winter',hard:'Wüste'},
            observed:['Höhere Annahmequote','Geringerer Anteil untätiger Arbeiter','Mehr von der Karte erkundet','Häufiger allein oder gemeinsam an der Spitze der Machtwertung'],
            vs:'zu', edge:'Größter mittlerer Vorsprung', trace:'Einzelne Runden vergleichen', round:'Runde', setup:'Platz & Zivilisation', maps:'Verschiedene Karten-Seeds', missingSeed:'Karten-Seeds unvollständig',
            single:'Ein Karten-Seed. Ob der Vorsprung auf anderen Karten bestehen bleibt, ist offen.',
            traceHelp:'Die Werte stehen in der Reihenfolge der Modellauswahl. Der höhere Wert ist fett. Ein Strich steht für fehlende Daten.',
            muted:'Wenig Daten. Für den Direktvergleich fehlen noch Entscheidungen.', mixed:'Unterschiedliche Wertungsskalen. Bitte die Runden einzeln vergleichen.',
            title:'Direktvergleich', all:'Alle Modelle und Zugverlauf', left:'Modell links', right:'Modell rechts',
            axes:['Regeln einhalten','Wirtschaft & Produktion','Erkundung & Navigation','Kampf & Reaktion','Kontrolle im Spielverlauf'],
            observationNote:'Unter jedem Balken steht eine der zugrunde liegenden Beobachtungen.',
            series:'Jede gemeinsame Runde zählt einmal für den Mittelwert. „Vorn“ zählt höhere Punktzahlen. Die zusätzliche Zeile zeigt ein Beispiel aus diesen Runden, wenn für beide Modelle Daten vorliegen.',
            shared:'Gemeinsame Runden', led:'Vorn', early:'Wenig Daten', unknown:'Keine Vergleichsdaten',
            lead:'Stärkste Partei inkl. Gleichstand', battles:'Gefechte', errors:'Abgelehnte Befehle', clear:'Kein gewerteter Befehl abgelehnt', next:'Im Folgezug angenommen', again:'Gleicher Fehler erneut',
            reasons:['Ressourcen fehlen','Gebäude in diesem Zeitalter nicht verfügbar','Einheit in diesem Zeitalter nicht verfügbar','Ungültiges Kartenfeld','Keine Arbeiter zum Bauen verfügbar','Keine Arbeiter für Felder verfügbar','Keine Arbeiter zum Umverteilen','Ziel außer Sicht','Fehlende Angabe','Unlesbarer Befehl','Ungültiger Verweis','Voraussetzung fehlt'],
            tie:'Gleichstand', gap:'Pkt.', inspect:'Häufigster Ablehnungsgrund', rounds:'Runden mit Wertung',
            naturalWins:'Echte Siege', draws:'Unentschieden', draw:'Unentschieden',
            stratifiedNote:'{0} ausgeglichene Welten ({1} Partien, Startplatz & Zivilisation je Stufe getauscht). Beschreibender Überblick für diese Serie.',
            winnerVsProfile:'{0} gewann das Spiel trotz niedrigerem Spielprofil ({1} gegen {2}) — der Sieg auf der Karte zählt immer.'
        },
        es: {
            evidence:["¿Se mantiene la ventaja?", "Cada columna muestra la diferencia media de puntos tras jugar ambos modelos en cada posición. Una raya indica que faltan puntuaciones o posiciones.", "Diferencia", "Intervalo aprox. del 95 %", "Cada mapa cuenta una vez. Si el intervalo incluye el cero, la ventaja es incierta. Con pocos mapas la estimación es frágil. Una raya indica datos incompletos o variación insuficiente.", "El intervalo requiere al menos tres mapas con ajustes verificados idénticos, rotaciones completas y variación medible.", "Sin claridad", "Favorece a"],
            allLevels:'Todas las dificultades', terrain:{easy:'Verano',medium:'Invierno',hard:'Desierto'},
            observed:['Mayor tasa de aceptación','Menor proporción de trabajadores inactivos','Exploró más terreno','Lideró en poder con más frecuencia, incluidos los empates'],
            vs:'frente a', edge:'Mayor ventaja media', trace:'Comparar rondas individuales', round:'Ronda', setup:'Puesto y civilización', maps:'Semillas de mapa distintas', missingSeed:'Faltan semillas de mapa',
            single:'Solo se usó una semilla. No sabemos si la ventaja se mantiene en otros mapas.',
            traceHelp:'Cada celda muestra las puntuaciones en el orden de selección. La mayor aparece en negrita. Un guion indica que faltan datos.',
            muted:'Aún hay pocas decisiones para comparar.', mixed:'Escalas distintas. Compara estas rondas por separado.',
            title:'Comparación directa', all:'Todos los modelos e historial de turnos', left:'Modelo izquierdo', right:'Modelo derecho',
            axes:['Cumplimiento de reglas','Economía y producción','Exploración y navegación','Combate y reacción','Control durante la partida'],
            observationNote:'Cada barra muestra un ejemplo de los datos utilizados.',
            series:'Cada ronda compartida cuenta una vez en la media. Se indica en cuántas obtuvo más puntos cada modelo. La línea adicional muestra un aspecto del juego cuando hay datos de ambos modelos.',
            shared:'Rondas compartidas', led:'Por delante', early:'Pocos datos', unknown:'Sin datos comparables',
            lead:'Liderazgo en poder con empates', battles:'Batallas', errors:'Órdenes rechazadas', clear:'Ninguna orden evaluada fue rechazada', next:'Órdenes aceptadas en el siguiente turno', again:'Se repitió el problema',
            reasons:['Recursos insuficientes','Edificio no disponible en esta edad','Unidad no disponible en esta edad','Casilla no válida','Sin trabajadores para construir','Sin trabajadores para granjas','Sin trabajadores para reasignar','Objetivo fuera de vista','Falta un parámetro','Orden ilegible','Referencia no válida','Requisito incumplido'],
            tie:'Empate', gap:'pts', inspect:'Motivo de rechazo más frecuente', rounds:'Rondas puntuadas',
            naturalWins:'Victorias naturales', draws:'empates', draw:'empate',
            stratifiedNote:'{0} mundos equilibrados ({1} partidas, asiento y civilización intercambiados por dificultad). Evidencia descriptiva de esta serie.',
            winnerVsProfile:'{0} ganó la partida pese a un perfil inferior ({1} frente a {2}): la victoria en el mapa siempre decide.'
        },
        zh: {
            evidence:["领先优势稳定吗？", "双方都轮换所有席位后，每列显示平均分差。横线表示分数或席位不完整。", "分差", "约 95% 区间", "每张地图只计一次。若区间包含零，则领先优势不明确。地图较少时，估计不稳定。横线表示数据不完整或差异波动过小。", "估算区间需要至少三张地图，设置相同且经过验证，席位轮换完整，分差存在可测的波动。", "尚不明确", "倾向于"],
            allLevels:'全部难度', terrain:{easy:'夏季',medium:'冬季',hard:'沙漠'},
            observed:['指令通过率更高','闲置工人的比例更低','探索了更多地图区域','实力领先或并列第一的时间占比更高'],
            vs:'对比', edge:'平均领先幅度最大', trace:'逐局比较', round:'局次', setup:'座位与文明', maps:'不同的地图种子数', missingSeed:'地图种子记录不完整',
            single:'只使用了一个地图种子，无法判断换地图后能否保持优势。',
            traceHelp:'每格按选择顺序显示双方得分。较高分用粗体标记，短横线表示缺少数据。',
            muted:'决策样本较少，暂时无法直接比较。', mixed:'评分尺度不同，请分开比较。',
            title:'直接对比', all:'所有模型和回合记录', left:'左侧模型', right:'右侧模型',
            axes:['遵守规则','经济和生产','侦察和导航','战斗和应对','全局控制'],
            observationNote:'条形图下方显示一项相关实测数据。',
            series:'平均分中每局权重相同。“领先”表示得分更高的局数。双方都有记录时，附加行会显示这些对局中的一项实际表现。',
            shared:'共同对局', led:'领先', early:'数据较少', unknown:'无可比数据',
            lead:'实力领先（含并列）', battles:'战斗次数', errors:'被拒绝的指令', clear:'没有被拒绝的已评分指令', next:'下一回合接受的非等待指令', again:'同一问题再次出现',
            reasons:['资源不足','当前时代无法建造此建筑','当前时代无法训练此单位','地图格无效','没有工人可供建造','没有工人可供耕作','没有工人可供调配','目标不在视野内','缺少参数','无法解析指令','引用无效','未满足条件'],
            tie:'持平', gap:'分', inspect:'最常见的拒绝原因', rounds:'有评分的对局',
            naturalWins:'自然胜场', draws:'平局', draw:'平局',
            stratifiedNote:'共 {0} 个均衡世界（{1} 局，各难度互换席位与文明）。仅作本系列赛的描述性记录。',
            winnerVsProfile:'{0} 虽然对局画像分数较低（{1} 对比 {2}），但赢得了实际对局——自然胜负始终决定结果。'
        },
        'pt-BR': {
            evidence: ['A vantagem se sustenta?', 'Cada mapa ou dificuldade mostra a diferença média de pontos depois que os dois modelos jogaram em todas as posições. Um traço significa que faltavam pontuações ou posições.', 'Diferença de pontos', 'Intervalo aprox. de 95%', 'Cada mapa conta uma vez. Se o intervalo inclui um empate, a vantagem é incerta. Com poucos mapas, essas estimativas são frágeis. Um traço significa que a diferença estava incompleta ou variou pouco demais para estimar a incerteza.', 'Um intervalo precisa de pelo menos três mapas com as mesmas configurações verificadas, rotações completas e variação mensurável.', 'Incerto', 'Favorece'],
            allLevels: 'Todas as dificuldades',
            terrain: { easy: 'Verão', medium: 'Inverno', hard: 'Deserto' },
            observed: ['Maior taxa de aceitação de ordens', 'Menor taxa de trabalhadores ociosos', 'Explorou mais do mapa', 'Liderou ou empatou em poder com mais frequência'],
            vs: 'contra',
            edge: 'Maior vantagem média',
            trace: 'Comparar rodadas individuais',
            round: 'Rodada',
            setup: 'Posição e civilização',
            maps: 'Sementes de mapa diferentes',
            missingSeed: 'Histórico de sementes incompleto',
            single: 'Uma única semente de mapa. Os resultados podem ser diferentes em outros mapas.',
            traceHelp: 'Cada célula mostra as duas pontuações na ordem da seleção. O negrito marca a maior. Um traço significa que não há pontuação utilizável.',
            muted: 'Amostra inicial. São necessárias mais decisões para uma comparação direta.',
            mixed: 'Escalas de pontuação diferentes. Compare estas rodadas separadamente.',
            title: 'Confronto direto',
            all: 'Todos os modelos e histórico de turnos',
            left: 'Modelo da esquerda',
            right: 'Modelo da direita',
            axes: ['Cumprimento das regras', 'Economia e produção', 'Exploração e navegação', 'Combate e reação', 'Controle ao longo do tempo'],
            observationNote: 'Os números abaixo de cada barra mostram só parte dos dados.',
            series: 'Cada rodada em comum conta uma vez na pontuação média. “À frente” conta as pontuações maiores. A linha extra mostra um aspecto do jogo nessas rodadas quando os dois modelos têm registros.',
            shared: 'Rodadas em comum',
            led: 'À frente',
            early: 'Amostra inicial',
            unknown: 'Sem dados comparáveis',
            lead: 'Liderança em poder, incl. empates',
            battles: 'Batalhas',
            errors: 'Recusas registradas',
            clear: 'Nenhuma ordem avaliada foi recusada',
            next: 'Ordens aceitas no turno seguinte',
            again: 'O mesmo problema de novo',
            reasons: ['Recursos insuficientes', 'Construção indisponível nesta era', 'Unidade indisponível nesta era', 'Quadrado do mapa inválido', 'Nenhum trabalhador disponível para construir', 'Nenhum trabalhador disponível para as fazendas', 'Nenhum trabalhador para redistribuir', 'Alvo fora da vista', 'Falta uma informação', 'Comando ilegível', 'Referência inválida', 'Requisito não cumprido'],
            tie: 'Empate',
            gap: 'pts',
            inspect: 'Recusa mais frequente',
            rounds: 'Rodadas com pontuação',
            naturalWins: 'Vitórias naturais',
            draws: 'empates',
            draw: 'empate',
            stratifiedNote: '{0} mundos equilibrados ({1} partidas, posição e civilização trocadas em cada dificuldade). Dados descritivos desta série.',
            winnerVsProfile: '{0} venceu no tabuleiro apesar de ficar atrás no perfil da partida ({1} contra {2}): a vitória natural sempre decide a partida.'
        }
    };
    const lang = () => copy[typeof getUiLang === 'function' ? getUiLang() : 'en'] || copy.en;
    const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    // Explanations stay with their values when the selected pair or language changes.
    const guidance={
        en:{
            pressure:{
                title:"Under pressure",
                note:"Times show when the model received each report. A matching order met the response criteria, even if a loss came first.",
                replay:" Select a turn to see the model’s view.",
                attack:"Raid",
                wonder:"Rival Wonder spotted",
                lost:"Loss reported",
                held:"Alert ended without a recorded loss",
                open:"Alert still open at the last observation",
                none:"No matching order in {0} decisions",
                unknown:"Incomplete response record",
                order:"Matching order",
                actions:{"attack_target": "Attack", "move_units": "Move units", "build_structure": "Build a tower", "repair_building": "Repair a building", "assign_workers": "Reassign workers"},
                more:"More incidents",
                view:"View turn"
            },
            observed:{
                facts:["{0} of {1} orders accepted ({2})", "Idle workers · {2} across {1} turns", "Location errors · {0} | Orders with a location · {1}", "Responded promptly to {0} of {1} raids", "Average finish · {0} of {1}"],
                notes:["Counts rated orders across these rounds. Waits and contested orders are excluded.", "Average share of idle workers across observed turns. Lower is better.", "The game counts location errors and orders that use a location separately. They cover different actions.", "A response counts on the decision that revealed the raid or the next one. Raids depend on the opponents.", "First place is best. The score also considers power during play."]
            },
            group:{"high": "Highest", "low": "Lowest", "places": "First-place finishes out of matches with a recorded placement.", "mean": "{0} averaged {1} out of 100. Scored matches · {2}.", "note": "Category scores are averages out of 100. Highlights compare models only when the same matches count for everyone, and mark a model only when it is clearly apart from the next one. Near ties stay unmarked. Hover, tap or focus a score for details.", "schedule": "Seat rotation and finishes", "place": "Place", "seat": "Seat", "short": ["Rules", "Economy", "Scouting", "Combat", "Control"]},
            standings:{"rank": "Rank", "pooled": "Pooled WAR", "order": "Ranked by pooled WAR across the selected rounds. Ties use the placement rating, then first places. Models still tied share a rank.", "tie": "Tied", "poolHelp": "Pooled WAR combines the underlying results across the selected rounds. Category columns show round averages."},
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
            by:'by', range:'{0} to {1}', overall:'Entire series',
            naturalWins:'Actual natural victories (Wonder or Last Standing), separate from the five descriptive Match Profile bars. Manual ends are excluded.'
        },
        de:{
            pressure:{
                title:"Unter Druck",
                note:"Die Zeit zeigt, wann das Modell die Meldung erhielt. Ein passender Befehl erfüllt die Kriterien für eine Reaktion, auch wenn der Verlust früher eintrat.",
                replay:" Wähle einen Zug für die Sicht des Modells.",
                attack:"Überfall",
                wonder:"Gegnerisches Weltwunder entdeckt",
                lost:"Verlust gemeldet",
                held:"Alarm beendet, kein Verlust verzeichnet",
                open:"Alarm bei der letzten Beobachtung noch aktiv",
                none:"Kein passender Befehl in {0} Entscheidungen",
                unknown:"Reaktion unvollständig erfasst",
                order:"Passender Befehl",
                actions:{"attack_target": "Angreifen", "move_units": "Einheiten bewegen", "build_structure": "Turm bauen", "repair_building": "Gebäude reparieren", "assign_workers": "Arbeiter neu zuweisen"},
                more:"Weitere Ereignisse",
                view:"Zug ansehen"
            },
            observed:{
                facts:["{0} von {1} Befehlen angenommen ({2})", "Untätige Arbeiter · {2} über {1} Züge", "Ortsfehler · {0} | Befehle mit Ortsangabe · {1}", "Auf {0} von {1} Überfällen rasch reagiert", "Mittlerer Platz · {0} von {1}"],
                notes:["Alle gewerteten Befehle dieser Runden. Warten und umkämpfte Aktionen zählen nicht.", "Mittlerer Anteil untätiger Arbeiter über alle beobachteten Züge. Weniger ist besser.", "Die Zähler für Ortsfehler und Befehle mit Ortsangabe erfassen unterschiedliche Aktionen.", "Eine Reaktion zählt im Zug, in dem der Überfall sichtbar wurde, oder im nächsten. Die Zahl der Überfälle hängt vom Gegner ab.", "Platz eins ist der beste. Auch die Stärke im Spielverlauf fließt in die Wertung ein."]
            },
            group:{"high": "Höchster", "low": "Niedrigster", "places": "Erste Plätze als Anteil der Partien mit bekannter Platzierung.", "mean": "{0} erreichte im Mittel {1} von 100 Punkten in {2} gewerteten Partien.", "note": "Kategoriewerte sind Durchschnittswerte von 100 Punkten. Höchst- und Tiefstwerte sind nur markiert, wenn für alle dieselben Partien zählen und der Abstand zum nächsten Modell deutlich ist. Knappe Werte bleiben unmarkiert. Für Details Werte antippen oder fokussieren.", "schedule": "Startplätze und Platzierungen", "place": "Platz", "seat": "Startplatz", "short": ["Regeln", "Wirtschaft", "Erkundung", "Kampf", "Kontrolle"]},
            standings:{"rank": "Rang", "pooled": "WAR gesamt", "order": "Die gepoolte WAR-Wertung der gewählten Runden bestimmt den Rang. Bei Gleichstand zählen zuerst die Platzierungswertung und dann die Anzahl erster Plätze. Bleibt der Gleichstand, teilen sich die Modelle den Rang.", "tie": "Ranggleich", "poolHelp": "Der WAR-Gesamtwert fasst die Rohdaten der gewählten Runden zusammen. Die Kategorien zeigen Rundendurchschnitte."},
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
            by:'mit',range:'{0} bis {1}',overall:'Gesamte Serie',
            naturalWins:'Tatsächliche Siege auf der Karte (Weltwunder oder Letzter Überlebender), getrennt von den fünf beschreibenden Profilbalken. Manuelle Abbrüche zählen nicht.'
        },
        es:{
            pressure:{
                title:"Bajo presión",
                note:"La hora indica cuándo el modelo vio cada aviso. Una orden puede cumplir los criterios de respuesta incluso después de una pérdida.",
                replay:" Selecciona un turno para ver el mapa y la decisión.",
                attack:"Incursión",
                wonder:"Maravilla rival detectada",
                lost:"Pérdida registrada",
                held:"Alerta finalizada sin pérdidas registradas",
                open:"Alerta activa en la última observación",
                none:"Sin orden correspondiente en {0} decisiones",
                unknown:"Registro de respuesta incompleto",
                order:"Orden correspondiente",
                actions:{"attack_target": "Atacar", "move_units": "Mover unidades", "build_structure": "Construir una torre", "repair_building": "Reparar un edificio", "assign_workers": "Reasignar trabajadores"},
                more:"Más incidentes",
                view:"Ver turno"
            },
            observed:{
                facts:["{0} de {1} órdenes aceptadas ({2})", "Trabajadores inactivos · {2} en {1} turnos", "Errores de ubicación · {0} | Órdenes con ubicación · {1}", "Respuesta rápida a {0} de {1} incursiones", "Posición media · {0} de {1}"],
                notes:["Suma las órdenes evaluadas de estas rondas. Excluye esperas y órdenes disputadas.", "Proporción media de trabajadores inactivos en los turnos observados. Cuanto menos, mejor.", "Los errores de ubicación y las órdenes con ubicación se cuentan por separado porque abarcan acciones distintas.", "Cuenta una respuesta en el turno en que se detectó la incursión o en el siguiente. Las incursiones dependen de los rivales.", "El primer puesto es el mejor. La puntuación también tiene en cuenta el poder a lo largo de la partida."]
            },
            group:{"high": "Máximo", "low": "Mínimo", "places": "Primeros puestos entre las partidas con clasificación registrada.", "mean": "{0} promedió {1} de 100 puntos en {2} partidas puntuadas.", "note": "Medias por categoría sobre 100. Se resaltan los extremos solo si se comparan las mismas partidas para todos y la distancia con el siguiente modelo es clara. Los casi empates quedan sin marcar. Toca o enfoca un valor para ver los detalles.", "schedule": "Posiciones iniciales y resultados", "place": "Puesto", "seat": "Posición", "short": ["Reglas", "Economía", "Exploración", "Combate", "Control"]},
            standings:{"rank": "Rango", "pooled": "WAR combinado", "order": "El WAR combinado de las rondas seleccionadas determina el orden. Los empates se resuelven por la valoración de puestos y después por primeros puestos. Si persiste el empate, se comparte el rango.", "tie": "Empate", "poolHelp": "El WAR combinado agrupa los datos de las rondas seleccionadas. Las categorías muestran medias por ronda."},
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
            by:'por',range:'{0} a {1}',overall:'Toda la serie',
            naturalWins:'Victorias naturales reales (Maravilla o Último en pie), separadas de las cinco barras descriptivas del perfil. Se excluyen finales manuales.'
        },
        zh:{
            pressure:{
                title:"面对威胁",
                note:"时间表示模型看到报告的时刻。符合响应条件的指令可能在损失之后才发出。",
                replay:"选择回合可查看地图快照和决策。",
                attack:"遭到袭击",
                wonder:"发现对手的奇观",
                lost:"报告损失",
                held:"警报结束，未记录到损失",
                open:"最后一次观测时警报仍在持续",
                none:"在 {0} 次决策中未发现相关指令",
                unknown:"应对记录不完整",
                order:"相关指令",
                actions:{"attack_target": "进攻", "move_units": "移动单位", "build_structure": "建造防御塔", "repair_building": "修复建筑", "assign_workers": "重新分配工人"},
                more:"更多事件",
                view:"查看回合"
            },
            observed:{
                facts:["{1} 条指令中有 {0} 条获准（{2}）", "{1} 回合内平均闲置工人占比 {2}", "位置错误 {0} 次 | 位置指令 {1} 条", "{1} 次袭击中及时应对 {0} 次", "平均名次 · 第 {0} 名，共 {1} 名"],
                notes:["统计这些对局的全部计分指令，排除等待和冲突指令。", "各观测回合的闲置工人比例平均值，越低越好。", "位置错误和位置指令分别统计，涵盖的行动类型不同。", "发现袭击时或下一次决策时作出反应即为及时应对。袭击次数取决于对手。", "第一名最好。得分也考虑对局过程中的实力。"]
            },
            group:{"high": "最高", "low": "最低", "places": "获得第一名的次数与有排名记录的对局数。", "mean": "{0} 在 {2} 场有效对局中的平均分为 {1}，满分 100。", "note": "各项显示平均分，满分 100。仅当所有模型采用相同对局、且与相邻模型差距明显时，才标出最高和最低分；接近的分数不标记。悬停、点按或聚焦分数可查看详情。", "schedule": "席位轮换和最终排名", "place": "名次", "seat": "席位", "short": ["规则", "经济", "侦察", "战斗", "控制"]},
            standings:{"rank": "排名", "pooled": "综合 WAR", "order": "按所选轮次的综合 WAR 得分排名。同分时先看名次评级，再看第一名次数。仍相同则并列。", "tie": "并列", "poolHelp": "综合 WAR 汇总所选轮次的原始数据。各项得分为每轮的平均值。"},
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
            by:'领先',range:'{0} 至 {1}',overall:'整个系列',
            naturalWins:'实际自然胜场（奇观或最后存活），与五项描述性对局画像分开展示。手动结束的对局不计入。'
        },
        'pt-BR': {
            pressure: { title: 'Sob pressão', note: 'Os tempos mostram quando o modelo recebeu cada relatório. Uma ordem de resposta é a que cumpriu os critérios, mesmo que uma perda tenha vindo antes.', replay: ' Selecione um turno para ver a visão do modelo.', attack: 'Incursão', wonder: 'Maravilha rival avistada', lost: 'Perda relatada', held: 'O alerta terminou sem perda registrada', open: 'Alerta ainda aberto na última observação', none: 'Nenhuma ordem de resposta em {0} decisões', unknown: 'Registro de resposta incompleto', order: 'Ordem de resposta', actions: { attack_target: 'Atacar', move_units: 'Mover unidades', build_structure: 'Construir uma torre', repair_building: 'Reparar uma construção', assign_workers: 'Redistribuir trabalhadores' }, more: 'Mais incidentes', view: 'Ver turno' },
            observed: { facts: ['{0} de {1} ordens aceitas ({2})', 'Trabalhadores ociosos · {2} em {1} turnos', 'Erros de local · {0} | Ordens com um local · {1}', 'Respondeu prontamente a {0} de {1} incursões', 'Colocação média · {0} de {1}'], notes: ['Conta as ordens avaliadas nestas rodadas. Esperas e ordens disputadas ficam de fora.', 'Proporção média de trabalhadores ociosos nos turnos observados. Menor é melhor.', 'O jogo conta separadamente os erros de local e as ordens que usam um local. Eles abrangem ações diferentes.', 'Uma resposta conta se vier na decisão que revelou a incursão ou na seguinte. As incursões dependem dos oponentes.', 'O primeiro lugar é o melhor. A pontuação também considera o poder durante o jogo.'] },
            group: { high: 'Maior', low: 'Menor', places: 'Primeiros lugares entre as partidas com colocação registrada.', mean: '{0} fez em média {1} de 100. Partidas pontuadas · {2}.', note: 'As pontuações por categoria são médias de 0 a 100. Os destaques só comparam modelos quando as mesmas partidas contam para todos e só aparecem quando a distância para o modelo seguinte é clara. Quase empates ficam sem marca. Passe o mouse, toque ou foque uma pontuação para ver os detalhes.', schedule: 'Rotação de posições e colocações', place: 'Colocação', seat: 'Pos. inicial', short: ['Regras', 'Economia', 'Exploração', 'Combate', 'Controle'] },
            standings: { rank: 'Posição', pooled: 'WAR combinado', order: 'Ordenados pelo WAR combinado nas rodadas selecionadas. Empates são decididos pelo rating de colocação e depois pelos primeiros lugares. Modelos ainda empatados dividem a posição.', tie: 'Empatado', poolHelp: 'O WAR combinado reúne os dados brutos das rodadas selecionadas. As colunas de categorias mostram as médias por rodada.' },
            metrics: ['Ordens aceitas divididas pelas ordens avaliadas. Esperas e conflitos de sincronia ficam de fora.', 'Maior proporção do mapa explorada em qualquer momento da partida.', 'Proporção média de trabalhadores ociosos nos turnos observados. Menor é melhor.', 'Incursões respondidas imediatamente entre todas as mostradas ao modelo.', 'O tempo de resposta típico é a mediana. Uma em cada dez respostas levou aproximadamente o segundo valor ou mais. O servidor afeta os dois tempos.', 'Tokens de saída gastos por ordem válida. Um valor menor significa menos texto gerado por ordem.', 'Poder no final da partida. O modelo com mais poder ainda pode perder.'],
            model: 'Modelo',
            map: 'Semente do mapa',
            how: 'As pontuações vão de 0 a 100. Maior é melhor. Passe o mouse, toque ou foque um valor sublinhado para ver uma explicação.',
            axes: ['Com que frequência as ordens respeitam as regras do jogo. Alvos inválidos e erros repetidos custam mais. Esperar não rende pontos.', 'Como o modelo desenvolve seu povoado, mantém os trabalhadores ocupados e usa recursos e oportunidades de produção.', 'Quanto terreno o modelo revela, quais rivais encontra e com que precisão escolhe os locais.', 'Quanto o modelo destrói em comparação com o que perde e como responde a incursões e Maravilhas rivais.', 'Quanto poder o modelo mantém ao longo da partida e em que lugar termina.'],
            score: '{0} fez em média {1} de 100. Teve a maior pontuação em {2} de {3} rodadas com pontuação para os dois modelos. Empates não contam para nenhum.',
            single: '{0} fez {1} de 100. O número abaixo mostra só parte dos dados.',
            gap: '{0} ficou à frente de {1} por {2} pontos.',
            tie: 'As pontuações exibidas são iguais.',
            shared: 'Rodadas em que os dois modelos jogaram. Cada categoria usa só as rodadas em que ambos têm pontuação utilizável.',
            missing: 'Falta uma pontuação ou não houve dados suficientes. Isto não conta como zero.',
            skipped: 'Falta um conjunto completo de pontuações para todas as posições iniciais. Veja as rodadas individuais abaixo.',
            seed: 'Uma semente identifica o traçado do mapa. Os dois modelos se revezaram nas mesmas posições iniciais.',
            block: 'Pontuações médias de {0} rodadas ({1}). {2} fez {3} e {4} fez {5}.',
            round: 'Rodada {0}. {1} fez {2} e {3} fez {4} de 100.',
            intro: 'Cada célula indica o modelo com a maior média e a vantagem dele em pontos. Um traço significa que faltam pontuações utilizáveis na rotação.',
            ci: 'O intervalo de confiança aproximado de 95% estima de quanto pode ser a vantagem média. Cada mapa conta uma vez. Se qualquer um dos modelos puder estar à frente, aparecem os dois nomes.',
            unsure: 'O intervalo inclui o zero. Estes mapas não determinam qual modelo está à frente.',
            noCI: 'Um intervalo precisa de pontuações completas em pelo menos três mapas comparáveis e de alguma variação na diferença.',
            lineup: 'O número é a posição inicial. A civilização permanece nela enquanto os modelos se revezam.',
            record: 'Primeiros lugares entre as partidas jogadas, seguidos das colocações na ordem das rodadas. “Ordens aceitas” conta as ordens válidas entre as avaliadas. Esperas ficam de fora.',
            best: 'A categoria com a maior vantagem média deste modelo. A fração conta as rodadas em que ele liderou essa categoria.',
            by: 'por',
            range: '{0} a {1}',
            overall: 'Série inteira',
            naturalWins: 'Vitórias naturais de fato (Maravilha ou último de pé), separadas das cinco barras descritivas do perfil da partida. Encerramentos manuais ficam de fora.'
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

    const timingCopy={
        en:{
            drift:'Orders excluded from error counts because the snapshot allowed them',fair:'The game clock keeps running during a token cutoff. A reply cut off before any call is excluded from decision opportunities and passive waits.',
            cap:'Token limit before a call · excluded',plan:'Plan submitted without game orders',
            resources:['Food','Wood','Stone','Gold'], cost:'Available / required', underway:'Upgrade still in progress · {0}%', first:'Reached earlier',
            title:'Timing the upgrades', ages:['Neolithic','Bronze','Iron'],
            ready:'Enough resources', order:'Order turn', reached:'Age reached',
            ahead:'{0} reached {1} {2} earlier.', same:'Both ordered each of these upgrades on their first eligible turn with enough resources.',
            later:'{0} had enough for {1} on turn {2}. The accepted upgrade came on turn {3}.',
            guide:'Game time (min:sec). The first two times come from the model’s observations. The last comes from the game clock. A dash means insufficient evidence.',
            tips:['First recorded turn covering every cost, excluding replies cut off before any call. Resources can change before an order runs.','Start of the decision that requested the accepted upgrade. This is not the execution time.','Completion recorded by the game. A later observation may show the result much later.'],
            caveat:'A gap can reflect different economies, observation times or other priorities. These examples do not change the score.',
            evidence:'Check the turns', started:'Upgrade accepted', visible:'New age visible',
            early:'An order came too soon', refused:'{0} required {1}. The training order was refused while the upgrade was underway.',
            accepted:'{1} was visible and a new order for {0} was accepted.', pending:'No later acceptance confirmed in that age.',
            scope:'First verified early request per upgrade. Acceptance does not confirm that training finished.'
        },
        de:{
            drift:'Aufgrund der Modellsicht nicht als Fehler gewertete Befehle',fair:'Die Spielzeit läuft weiter. Ein Abbruch am Tokenlimit vor dem ersten Aufruf zählt weder als Gelegenheit noch als passives Warten.',
            cap:'Tokenlimit vor dem Aufruf · ausgenommen',plan:'Plan ohne Spielbefehle abgegeben',
            resources:['Nahrung','Holz','Stein','Gold'], cost:'Verfügbar / benötigt', underway:'Aufstieg noch im Gange · {0} %', first:'Früher erreicht',
            title:'Zeitpunkt der Aufstiege', ages:['Jungsteinzeit','Bronzezeit','Eisenzeit'],
            ready:'Genug Rohstoffe', order:'Auftragszug', reached:'Erreicht',
            ahead:'{0} erreichte die {1} {2} früher.', same:'Beide beantragten jeden dieser Aufstiege im ersten auswertbaren Zug mit genügend Rohstoffen.',
            later:'{0} hatte in Zug {2} genug für die {1}. Der angenommene Auftrag kam in Zug {3}.',
            guide:'Spielzeit (Min:Sek). Die ersten beiden Zeiten stammen aus der Modellsicht, die letzte aus dem Spielverlauf. Ein Strich bedeutet fehlende Belege.',
            tips:['Erster Zug mit genügend Rohstoffen ohne Abbruch vor dem Aufruf. Bis zur Ausführung kann sich der Bestand ändern.','Beginn des Zuges mit dem angenommenen Auftrag. Der Befehl wurde erst später ausgeführt.','Vom Spiel erfasster Abschluss. Das Modell kann ihn erst später sehen.'],
            caveat:'Unterschiede können durch Wirtschaft, Beobachtungszeitpunkte oder andere Prioritäten entstehen. Diese Beispiele ändern die Wertung nicht.',
            evidence:'Züge prüfen', started:'Aufstieg angenommen', visible:'Neue Zeit sichtbar',
            early:'Ein Auftrag kam zu früh', refused:'{0} erfordert die {1}. Der Ausbildungsauftrag wurde während des Aufstiegs abgelehnt.',
            accepted:'Die {1} war sichtbar und ein neuer Auftrag für {0} wurde angenommen.', pending:'Keine spätere Annahme in dieser Zeit belegt.',
            scope:'Erster belegter Frühversuch je Aufstieg. Die Annahme belegt keine abgeschlossene Ausbildung.'
        },
        es:{
            drift:'Órdenes permitidas por el estado observado y excluidas de los errores',fair:'El reloj sigue corriendo. Si se alcanza el límite de tokens antes de la primera llamada, el turno no cuenta como oportunidad ni como espera pasiva.',
            cap:'Límite de tokens antes de la llamada · excluido',plan:'Plan enviado sin órdenes de juego',
            resources:['Alimento','Madera','Piedra','Oro'], cost:'Disponible / necesario', underway:'Avance en curso · {0} %', first:'Llegó antes',
            title:'Avance de edad', ages:['Neolítico','Edad del Bronce','Edad del Hierro'],
            ready:'Recursos suficientes', order:'Turno de la orden', reached:'Edad alcanzada',
            ahead:'{0} llegó antes a la siguiente etapa ({1}), con una ventaja de {2}.',same:'Ambos pidieron cada avance en el primer turno evaluable con recursos suficientes.',
            later:'{0} tenía recursos para avanzar ({1}) en el turno {2}. La orden aceptada llegó en el turno {3}.',
            guide:'Tiempo de juego (min:s). Los dos primeros tiempos reflejan la información del modelo y la última procede del juego. Una raya indica que faltan datos.',
            tips:['Primer turno con recursos suficientes sin corte antes de la llamada. Los recursos pueden cambiar antes de ejecutar la orden.','Inicio del turno de la orden aceptada, antes de su ejecución.','Momento en que el juego registró el avance. El modelo puede verlo más tarde.'],
            caveat:'Las diferencias pueden deberse a la economía, al momento de observación o a otras prioridades. Los ejemplos no afectan a la puntuación.',
            evidence:'Revisar turnos', started:'Avance aceptado', visible:'Nueva edad visible',
            early:'Una orden prematura', refused:'{0} requería esta etapa ({1}). La orden se rechazó mientras el avance estaba en curso.',
            accepted:'La nueva etapa ({1}) ya era visible y se aceptó otra orden para {0}.', pending:'No se confirmó otra orden aceptada durante esa edad.',
            scope:'Primer intento prematuro verificado por avance. La aceptación no confirma que la formación terminara.'
        },
        zh:{
            drift:'根据模型所见状态可执行，不计为错误的指令',fair:'游戏时间照常流逝。若在调用前达到输出上限，该回合不计入决策机会或被动等待。',
            cap:'调用前达到输出上限，已排除',plan:'只提交计划，未下达游戏指令',
            resources:['食物','木材','石头','黄金'], cost:'现有 / 所需', underway:'升级仍在进行中 · {0}%', first:'率先进入',
            title:'时代升级时机',ages:['新石器时代','青铜时代','铁器时代'],
            ready:'资源充足',order:'下令回合',reached:'进入时代',
            ahead:'{0}提前 {2} 进入{1}。',same:'双方均在首个资源充足且可评估的回合发出了相应的升级指令。',
            later:'{0}在第 {2} 回合已有足够资源进入{1}，在第 {3} 回合发出的升级指令获接受。',
            guide:'游戏时间（分:秒）。前两项取自模型看到的状态，最后一项取自游戏记录。横线表示证据不足。',
            tips:['首次资源充足的回合，调用前触及输出上限的回合除外。执行前资源可能变化。','获接受的升级指令所在回合的开始时间，并非执行时间。','游戏记录的升级完成时间。模型可能稍后才看到结果。'],
            caveat:'经济、观察时机或优先级均可能影响时间差。这些示例不影响评分。',
            evidence:'查看回合',started:'升级指令获接受',visible:'新时期可见',
            early:'指令过早',refused:'{0}需要{1}。升级尚未完成，训练指令被拒绝。',
            accepted:'已看到{1}，再次训练{0}的指令获接受。',pending:'没有证据表明本时代内后续同类指令获接受。',
            scope:'每次升级只列出首次证实的过早请求。接受指令不代表训练已经完成。'
        },
        'pt-BR': {
            drift: 'Ordens fora da contagem de erros porque eram válidas na situação que o modelo viu',
            fair: 'O relógio do jogo não para quando o limite de tokens corta uma resposta. Uma resposta cortada antes de qualquer chamada não conta como oportunidade de decisão nem como espera passiva.',
            cap: 'Limite de tokens antes de uma chamada · não contado',
            plan: 'Plano enviado sem ordens de jogo',
            resources: ['Comida', 'Madeira', 'Pedra', 'Ouro'],
            cost: 'Disponível / necessário',
            underway: 'Avanço ainda em andamento · {0}%',
            first: 'Chegou antes',
            title: 'O momento dos avanços de era',
            ages: ['Neolítico', 'Bronze', 'Ferro'],
            ready: 'Recursos suficientes',
            order: 'Turno da ordem',
            reached: 'Era alcançada',
            ahead: '{0} chegou primeiro à nova era ({1}), com {2} de vantagem.',
            same: 'Os dois pediram cada um destes avanços no primeiro turno possível com recursos suficientes.',
            later: '{0} já tinha recursos para avançar de era ({1}) no turno {2}. O avanço aceito veio no turno {3}.',
            guide: 'Tempo de jogo (min:s). Os dois primeiros tempos vêm das observações do modelo. O último vem do relógio do jogo. Um traço significa dados insuficientes.',
            tips: ['Primeiro turno registrado com recursos para todos os custos, sem contar respostas cortadas antes de qualquer chamada. Os recursos podem mudar antes de uma ordem ser executada.', 'Início da decisão que pediu o avanço aceito. Não é o momento da execução.', 'Conclusão registrada pelo jogo. Uma observação posterior pode mostrar o resultado bem mais tarde.'],
            caveat: 'Uma diferença pode refletir economias, momentos de observação ou prioridades diferentes. Estes exemplos não alteram a pontuação.',
            evidence: 'Verificar os turnos',
            started: 'Avanço aceito',
            visible: 'Nova era visível',
            early: 'Uma ordem veio cedo demais',
            refused: '{0} exigia a era seguinte ({1}). A ordem de treinamento foi recusada enquanto o avanço estava em andamento.',
            accepted: 'A nova era ({1}) estava visível e outra ordem para {0} foi aceita.',
            pending: 'Nenhuma aceitação posterior confirmada nessa era.',
            scope: 'Primeiro pedido prematuro verificado em cada avanço. A aceitação não confirma que o treinamento terminou.'
        }
    };
    function timing(a,b) {
        const players=[a,b], rows=players.map(p=>p.progress || []);
        if (!rows.some(r=>r.length)) return '';
        const c=timingCopy[uiLanguage()] || timingCopy.en;
        const clock=sec=>sec==null?'–':Math.floor(sec/60)+':'+String(Math.floor(sec%60)).padStart(2,'0');
        const stages=ages.slice(1).map((target,i)=>({name:c.ages[i],target,
            pair:rows.map(r=>r.find(p=>p.target===target))})).filter(s=>s.pair.some(Boolean));
        const tag=j=>'<b class="wr-h'+j+'">'+help().model+' '+(j?'B':'A')+'</b>';
        // Compare actual completion events only. A first sighting at the next
        // decision cannot stand in for the time the game finished an upgrade.
        const leads=[];
        for (const {name,pair} of stages) {
            if (!pair.every(p=>p?.arrival!=null)) continue;
            const gap=Math.floor(pair[0].arrival)-Math.floor(pair[1].arrival);
            if (!gap) continue;
            const side=gap<0?0:1;
            const lead={side,text:fill(c.ahead,tag(side),name,clock(Math.abs(gap)))};
            if (leads.at(-1)?.side===side) leads.pop();
            leads.push(lead);
        }
        const findings=leads.map(l=>l.text);
        const first=p=>p?.ready && p.ready.turn===p.order.turn;
        if (stages.every(s=>s.pair.every(first))) findings.push(c.same);
        else for (const {name,pair} of stages) pair.forEach((p,j)=>{
            if (p?.ready && !first(p)) findings.push(fill(c.later,tag(j),name,p.ready.turn,p.order.turn));
        });

        const evidence=(s,step,message)=>{
            const button=Number.isSafeInteger(s.seat) && s.seat>=0 ?
                '<button type="button" data-seat="'+s.seat+'" data-turn="'+step.turn+
                '" onclick="game.ui.openRecapIncident(this)">'+labels()[16]+' '+step.turn+'</button>' : '';
            return '<li><time>'+clock(step.sec)+'</time><span>'+message+'</span>'+button+'</li>';
        };
        const panel=(s,j)=>{
            const header=[c.ready,c.order,c.reached].map((x,i)=>'<th scope="col">'+hint(x,c.tips[i])+'</th>').join('');
            const body=stages.map(({name,pair})=>{
                const p=pair[j];
                const other=pair[1-j]?.arrival;
                const earlier=p?.arrival!=null && other!=null && Math.floor(p.arrival)<Math.floor(other);
                const budget=p?.ready?.budget;
                const amounts=budget ? ' '+c.cost+' · '+budget.map(([stock,needed],i)=>
                    needed ? c.resources[i]+' '+stock+' / '+needed : '').filter(Boolean).join(' · ') : '';
                const tips=[c.tips[0]+amounts,c.tips[1],(earlier?c.first+'. ':'')+c.tips[2]];
                return '<tr><th scope="row">'+name+'</th>'+[p?.ready?.sec,p?.order.sec,p?.arrival].map((sec,i)=>
                    '<td'+(i===2 && earlier?' class="wr-earlier"':'')+'>'+hint(clock(sec),sec==null?help().missing:tips[i])+'</td>').join('')+'</tr>';
            }).join('');
            const links=stages.map(({name,pair,target})=>{
                const p=pair[j];
                if (!p) return '';
                const prior=[...p.excluded.map(step=>[step,c.cap]),...p.plans.map(step=>[step,c.plan])];
                if (p.ready && !first(p) && !p.plans.some(step=>step.turn===p.ready.turn)) prior.push([p.ready,c.ready]);
                return '<article data-path="'+target+'"><strong>'+name+'</strong><ol>'+
                    prior.sort((a,b)=>a[0].turn-b[0].turn).map(([step,label])=>evidence(s,step,
                        (step.turn===p.ready?.turn && label!==c.ready?c.ready+' · ':'')+label)).join('')+
                    evidence(s,p.order,(first(p)?c.ready+' · ':'')+c.started)+
                    (p.seen?evidence(s,p.seen,c.visible):'')+'</ol></article>';
            }).join('');
            const count=rows[j].reduce((n,p)=>n+p.excluded.length,0);
            const plans=rows[j].reduce((n,p)=>n+p.plans.length,0);
            const notes=(count?'<p>'+c.cap+' × '+count+'</p>':'')+(plans?'<p>'+c.plan+' × '+plans+'</p>':'');
            return '<div class="wr-h'+j+'"><strong>'+help().model+' '+(j?'B':'A')+' · '+escape(s.name)+'</strong>'+
                '<table><thead><tr><th></th>'+header+'</tr></thead><tbody>'+body+'</tbody></table>'+
                notes+(links?'<details><summary>'+c.evidence+'</summary>'+links+'</details>':'')+'</div>';
        };
        const cases=[];
        for (const {name,pair,target} of stages) pair.forEach((p,j)=>{
            const f=p?.blocked;
            if (!f) return;
            const s=players[j], def=root.getUnitDefFor?.(s.civ,f.unit);
            const unit=escape(def?.name && root.tg ? root.tg(def.name) : f.unit.replaceAll('_',' '));
            cases.push('<article class="wr-h'+j+'" data-path="blocked-'+target+'"><strong>'+escape(s.name)+' · '+name+'</strong><ol>'+
                (p.order.turn!==f.at.turn ? evidence(s,p.order,c.started) : '')+
                evidence(s,f.at,(p.order.turn===f.at.turn?c.started+' · ':'')+fill(c.refused,unit,name))+
                (f.underway ? evidence(s,f.underway,fill(c.underway,f.underway.percent)) : '')+
                (f.retry ? evidence(s,f.retry,fill(c.accepted,unit,name)) : '')+
                '</ol>'+(f.retry?'':'<p>'+c.pending+'</p>')+'</article>');
        });
        const fair=rows.some(r=>r.some(p=>p.excluded.length)) ? '<p class="wr-fair">'+c.fair+'</p>' : '';
        return '<section class="wr-timing"><h4>'+c.title+'</h4>'+
            (findings.length?'<div class="wr-finding">'+findings.join(' ')+'</div>':'')+
            '<p>'+c.guide+'</p>'+fair+'<div class="wr-stages">'+players.map(panel).join('')+'</div><p>'+c.caveat+'</p>'+
            (cases.length?'<h4>'+c.early+'</h4>'+cases.join('')+'<p>'+c.scope+'</p>':'')+'</section>';
    }

    const retryCopy={
        en:{
            title:'After a refusal',guide:'Compare the first matching retry within three more decisions. These examples do not affect the score.',
            scope:'We match the same research, building at the same requested location, or resource at the same destination. Cutoffs before a call are skipped. A missing retry can mean priorities changed or the match ended.',
            changed:'Changed worker source',accepted:'Accepted later',blocked:'Same obstacle',unknown:'No confirmed retry',
            none:'No matching evidence for this model.',idle:'Idle',people:'Gather {0}',workers:'Workers from {0} · {1}',
            assignIdleTaken:'Idle workers used earlier in this reply',assignFromEmpty:'No workers in that group',assignFromBusy:'All workers in that group were busy',
            price:'{0} · {1} available, {2} needed',
            refused:'Refused',ok:'Accepted',more:'Other cases',why:'An accepted order can still take time to finish. The record cannot show why the model tried again.',
            source:'Workers requested from this group. The number is the requested count.',cost:'Resources in the model’s view after subtracting known costs of earlier accepted orders in the same reply.'
        },
        de:{
            title:'Nach einer Ablehnung',guide:'Der erste passende Folgeversuch innerhalb von drei weiteren Entscheidungen. Diese Beispiele ändern die Wertung nicht.',
            scope:'Gleiche Forschung, gleicher Gebäudetyp am selben gewünschten Ort oder gleicher Rohstoff am selben Ziel. Abbrüche vor dem ersten Aufruf zählen nicht. Prioritäten können wechseln oder die Partie kann enden.',
            changed:'Andere Arbeitergruppe gewählt',accepted:'Später angenommen',blocked:'Gleiches Hindernis',unknown:'Kein bestätigter Folgeversuch',
            none:'Für dieses Modell fehlen passende Belege.',idle:'Untätig',people:'{0} sammeln',workers:'Arbeiter aus Gruppe „{0}“ · {1}',
            assignIdleTaken:'Freie Arbeiter bereits in dieser Antwort eingesetzt',assignFromEmpty:'Keine Arbeiter in dieser Gruppe',assignFromBusy:'Alle Arbeiter dieser Gruppe waren beschäftigt',
            price:'{0} · {1} verfügbar, {2} benötigt',
            refused:'Abgelehnt',ok:'Angenommen',more:'Weitere Fälle',why:'Ein angenommener Auftrag kann noch laufen. Das Protokoll verrät nicht, warum das Modell es erneut versucht hat.',
            source:'Angeforderte Zahl und bisherige Tätigkeit der Arbeiter.',cost:'Vorrat in der Modellsicht abzüglich bekannter Kosten früherer angenommener Aufträge derselben Antwort.'
        },
        es:{
            title:'Tras un rechazo',guide:'Se compara el primer reintento equivalente en las tres decisiones siguientes. Estos ejemplos no afectan a la puntuación.',
            scope:'Misma investigación, mismo edificio y ubicación solicitada o mismo recurso y destino. Se omiten los cortes antes de una llamada. Pueden cambiar las prioridades o acabar la partida.',
            changed:'Cambió el grupo de trabajadores',accepted:'Aceptado después',blocked:'Mismo obstáculo',unknown:'Sin reintento confirmado',
            none:'Sin datos comparables para este modelo.',idle:'Inactivos',people:'Recoger {0}',workers:'Trabajadores de «{0}» · {1}',
            assignIdleTaken:'Los trabajadores inactivos ya recibieron órdenes en esta respuesta',assignFromEmpty:'No había trabajadores en ese grupo',assignFromBusy:'Todo el grupo estaba ocupado',
            price:'{0} · {1} disponibles, {2} necesarios',
            refused:'Rechazado',ok:'Aceptado',more:'Otros casos',why:'Una orden aceptada puede tardar en completarse. El registro no revela por qué se volvió a intentar.',
            source:'Cantidad solicitada y grupo de origen de los trabajadores.',cost:'Recursos observados tras deducir costes conocidos de órdenes anteriores aceptadas en la misma respuesta.'
        },
        zh:{
            title:'指令被拒之后',guide:'对比接下来三次决策中首次匹配的重试。这些例子不影响得分。',
            scope:'匹配相同研究、相同位置和类型的建筑，或相同目的地的同类资源。首次调用前被截断的回复不计入。没有重试可能是因为优先级变化或对局结束。',
            changed:'改派其他工人',accepted:'随后获接受',blocked:'同一障碍',unknown:'没有确认的重试',
            none:'此模型缺少可比较的记录。',idle:'空闲',people:'采集{0}',workers:'从{0}组调派 {1} 人',
            assignIdleTaken:'空闲工人已在同一回复中被调派',assignFromEmpty:'该组没有工人',assignFromBusy:'该组工人都在忙',
            price:'{0} · 可用 {1}，需要 {2}',
            refused:'被拒',ok:'获接受',more:'其他案例',why:'指令被接受后仍可能需要时间完成。记录无法说明重试的原因。',
            source:'请求的工人数和原分组。',cost:'模型看到的资源减去同一回复中先前获接受指令的已知成本。'
        },
        'pt-BR': {
            title: 'Depois de uma recusa',
            guide: 'Compare a primeira nova tentativa do mesmo tipo dentro das três decisões seguintes. Estes exemplos não afetam a pontuação.',
            scope: 'Comparamos a mesma pesquisa, a mesma construção no mesmo local pedido ou o mesmo recurso no mesmo destino. Cortes antes de uma chamada são ignorados. A falta de uma nova tentativa pode significar que as prioridades mudaram ou que a partida terminou.',
            changed: 'Mudou a origem dos trabalhadores',
            accepted: 'Aceita depois',
            blocked: 'Mesmo obstáculo',
            unknown: 'Nenhuma nova tentativa confirmada',
            none: 'Nenhum exemplo deste tipo para este modelo.',
            idle: 'Ociosos',
            people: 'Coletar {0}',
            workers: 'Trabalhadores do grupo “{0}” · {1}',
            assignIdleTaken: 'Os trabalhadores ociosos já foram usados antes nesta resposta',
            assignFromEmpty: 'Nenhum trabalhador nesse grupo',
            assignFromBusy: 'Todos os trabalhadores desse grupo estavam ocupados',
            price: '{0} · {1} disponíveis, {2} necessários',
            refused: 'Recusada',
            ok: 'Aceita',
            more: 'Outros casos',
            why: 'Uma ordem aceita ainda pode levar tempo para terminar. O registro não mostra por que o modelo tentou de novo.',
            source: 'Trabalhadores pedidos deste grupo. O número é a quantidade pedida.',
            cost: 'Recursos na visão do modelo depois de subtrair os custos conhecidos das ordens já aceitas na mesma resposta.'
        }
    };
    function retryPanel(a,b) {
        if (!a.retries?.length && !b.retries?.length) return '';
        const l=uiLanguage(), c=retryCopy[l] || retryCopy.en;
        const resources=(timingCopy[l] || timingCopy.en).resources;
        const resource=k=>k==='idle' ? c.idle : resources[['food','wood','stone','gold'].indexOf(k)];
        const panel=(s,j)=>{
            const rows=s.retries || [];
            const link=n=>Number.isSafeInteger(s.seat) && s.seat>=0 ?
                '<button type="button" data-seat="'+s.seat+'" data-turn="'+n+'" onclick="game.ui.openRecapTurn(Number(this.dataset.seat),Number(this.dataset.turn))">'+labels()[16]+' '+n+'</button>'
                : '<span>'+labels()[16]+' '+n+'</span>';
            const render=r=>{
                const next=r.next;
                const changed=next?.ok && r.from && r.from!==next.from;
                const status=!next ? c.unknown : !next.ok ? c.blocked : changed ? c.changed : c.accepted;
                const def=r.from ? null : r.action==='research_tech' ? root.getCivilization?.(s.civ)?.techTree?.[r.name] : root.getBuildingDef?.(r.name);
                const name=r.from ? fill(c.people,resource(r.name)) : escape(def?.name && root.tg ? root.tg(def.name) : r.name.replaceAll('_',' '));
                const site=r.action==='research_tech'?'':' <small>('+r.x+', '+r.z+')</small>';
                const line=(step,ok)=>{
                    const gap=step.gap;
                    const detail=step.from ? hint(fill(c.workers,resource(step.from),step.count),c.source)
                        : gap ? hint(fill(c.price,resource(gap.resource),gap.available,gap.required),c.cost) : '';
                    return '<div>'+link(step.turn)+'<span>'+(ok?c.ok:c.refused)+(detail?' · '+detail:'')+
                        (!ok && step.from ? '<small>'+c[r.reason]+'</small>' : '')+'</span></div>';
                };
                return '<article><b>'+name+site+'</b><strong class="'+(next?.ok?'wr-accepted':'')+'">'+status+'</strong>'+
                    line(r,false)+(next?line(next,next.ok):'')+'</article>';
            };
            // Show a change in the request first. Keep all other cases accessible.
            const main=rows.find(r=>r.next?.ok && r.from && r.from!==r.next.from) || rows.find(r=>r.next) || rows[0];
            const rest=rows.filter(r=>r!==main);
            return '<div class="wr-h'+j+'"><strong>'+escape(s.name)+'</strong>'+
                (main?render(main):'<p>'+c.none+'</p>')+
                (rest.length?'<details><summary>'+c.more+' · '+rest.length+'</summary>'+rest.map(render).join('')+'</details>':'')+'</div>';
        };
        return '<section class="wr-retries"><h4>'+hint(c.title,c.scope)+'</h4><p>'+c.guide+
            '</p><div class="wr-stages">'+panel(a,0)+panel(b,1)+'</div><p>'+c.why+'</p></section>';
    }

    function pressure(a,b) {
        const c=help().pressure, rows=[];
        for (const [j,s] of [a,b].entries()) {
            for (const event of s.incidents || []) rows.push({s,j,event,time:event.steps[0].sec??Infinity});
        }
        if (!rows.length) return '';
        rows.sort((a,b)=>a.time-b.time);
        function names(types,civ) {
            return (types||[]).map(id=>{
                const def=root.getBuildingDef?.(id) || root.getUnitDefFor?.(civ,id);
                return escape(def?.name && root.tg ? root.tg(def.name) : String(id).replaceAll('_',' '));
            }).join(', ');
        }
        function line({kind,detail},s) {
            let text=c[kind];
            if (kind==='order') text+=' · '+(Object.hasOwn(c.actions,detail)?c.actions[detail]:escape(detail));
            if (kind==='attack' || kind==='lost') {
                const targets=names(detail,s.civ);
                if (targets) text+=' · '+targets;
            }
            if (kind==='none') text=fill(text,detail);
            return '<span class="wr-event-'+kind+'">'+text+'</span>';
        }
        function card({s,j,event}) {
            const steps=event.steps.map(step=>{
                const sec=Math.floor(step.sec);
                const clock=step.sec==null || sec<0 ? '–' : Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
                const point=event.point;
                const where=point ? ' data-x="'+point.x+'" data-z="'+point.z+'"' : '';
                const label=c.view+' '+step.turn;
                const link=step.link && Number.isSafeInteger(s.seat) && s.seat>=0 ?
                    '<button type="button" data-seat="'+s.seat+'" data-turn="'+step.turn+'"'+where+
                    ' onclick="game.ui.openRecapIncident(this)">'+label+'</button>' : '';
                return '<li><time>'+clock+'</time><div>'+step.items.map(item=>line(item,s)).join('')+'</div>'+link+'</li>';
            });
            return '<article class="wr-h'+j+'"><strong>'+escape(s.name)+'</strong><ol>'+steps.join('')+'</ol></article>';
        }
        const rest=rows.length>2 ? '<details><summary>'+c.more+' · '+(rows.length-2)+'</summary>'+rows.slice(2).map(card).join('')+'</details>' : '';
        return '<section class="wr-pressure"><h4>'+c.title+'</h4><p>'+c.note+c.replay+'</p>'+rows.slice(0,2).map(card).join('')+rest+'</section>';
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

    // Natural outcome gap for one shared round (points per 100, excluding manual ends).
    function naturalRoundGap(a, b, count) {
        const out = a.outcome || b.outcome;
        if (out === 'manual' || out === 'stopped' || out === 'aborted') return null;
        if (out === 'mutual_destruction' || out === 'draw') return { gap: 0, side: 0 };
        if (a.rank == null || b.rank == null) return null;
        if (count === 2) {
            if (a.rank < b.rank) return { gap: 100, side: 1 };
            if (b.rank < a.rank) return { gap: -100, side: -1 };
            return { gap: 0, side: 0 };
        }
        const aw = a.rank === 1 ? 1 : 0, bw = b.rank === 1 ? 1 : 0;
        return { gap: (aw - bw) * 100, side: aw - bw };
    }

    // Collapse each complete seat rotation to one paired difference. Supports
    // same-difficulty multi-map rotations, single-seed multi-difficulty series,
    // and stratified 2x2x2 series (fresh seed + civ/seat swap per difficulty).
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
        const stratified=levels.size>1 && seeds.size>1;
        if (groups.size<2) return null;
        const blocks=Array.from(groups.values());
        let totalA=0, totalB=0, totalDraws=0;
        for (const block of blocks) {
            block.complete=block.rounds.length===count && [0,1].every(side=>{
                const seats=new Set(block.rounds.map(r=>r[side].seat));
                return seats.size===count && [...seats].every(i=>Number.isInteger(i) && i>=0 && i<count);
            });
            let aW=0, bW=0, dr=0, gapSum=0, allNatural=block.complete;
            for (const [a,b] of block.rounds) {
                const ng=naturalRoundGap(a,b,count);
                if (!ng) { allNatural=false; continue; }
                if (ng.side>0) aW++; else if (ng.side<0) bW++; else dr++;
                gapSum+=ng.gap;
            }
            block.wins=[aW,bW,dr];
            block.outcomeGap=allNatural ? gapSum/count : null;
            totalA+=aW; totalB+=bW; totalDraws+=dr;
        }
        const allow=verified && setups.size===1 && byMap && seeds.size>=3 && typeof stats?.interval==='function';
        const outcomeGaps=blocks.map(b=>b.outcomeGap);
        const outcomeEst=allow && outcomeGaps.every(Number.isFinite) ? stats.interval(outcomeGaps,-100,100) : null;
        const outcomes={gaps:outcomeGaps,wins:[totalA,totalB,totalDraws],interval:outcomeEst?.sd>0 ? outcomeEst : null};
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
        return {byMap,stratified,worlds:seeds.size,blocks,outcomes,rows};
    }

    function rotationTable(pair,left,right) {
        const data=rotationEvidence(pair,typeof WarSeason==='undefined' ? null : WarSeason);
        if (!data) return '';
        const c=lang(), w=c.evidence;
        const hasInterval=data.rows.some(r=>r.interval) || !!data.outcomes?.interval;
        const h=help(), ci=h.ci;
        const short=[left,right].some(m=>String(m.name).length>22);
        const display=m=>short?h.model+(m===left?' A':' B'):m.name;
        const legend=short?'<div class="wr-legend">'+[left,right].map((m,i)=>
            '<strong class="wr-h'+i+'">'+display(m)+' · '+escape(m.name)+'</strong>').join('')+'</div>':'';
        const blockTitle=b=>data.byMap ? h.map+' · '+escape(b.seed)
            : data.stratified ? c.terrain[b.level]+' · '+escape(b.seed)
            : c.terrain[b.level];
        const headers=data.blocks.map(b=>'<th scope="col">'+((data.byMap || data.stratified) ?
            hint(blockTitle(b),h.seed) : c.terrain[b.level])+'</th>').join('');
        const endpoint=v=>v===0 ? '0' : display(v>0?left:right)+' +'+Math.abs(v).toFixed(1);
        function cell(gap,block,key) {
            if (gap==null) return '<td>'+hint('—',h.skipped)+'</td>';
            const v=tenth(gap), winner=v>0?left:right, other=v>0?right:left;
            const mean=j=>(block.rounds.reduce((sum,r)=>sum+r[j].scores[key],0)/block.rounds.length).toFixed(1);
            const detail=fill(h.block,block.rounds.length,data.byMap?block.seed:data.stratified?(c.terrain[block.level]+' · '+block.seed):c.terrain[block.level],
                left.name,mean(0),right.name,mean(1));
            const label=v===0 ? c.tie : '<strong class="wr-h'+(v>0?0:1)+'">'+escape(display(winner))+
                '</strong> '+h.by+' '+Math.abs(v).toFixed(1)+' '+c.gap;
            const why=v===0 ? h.tie : fill(h.gap,winner.name,other.name,Math.abs(v).toFixed(1));
            return '<td>'+hint(label,why+' '+detail)+'</td>';
        }
        function outcomeRow() {
            if (!data.outcomes || !data.outcomes.gaps.some(g=>g!=null)) return '';
            const cells=data.blocks.map((b,j)=>{
                const gap=data.outcomes.gaps[j];
                if (gap==null) return '<td>'+hint('—',h.skipped)+'</td>';
                const [aw,bw,dr]=b.wins;
                const score=aw+'–'+bw+(dr?' ('+dr+' '+(dr===1 ? c.draw : c.draws)+')':'');
                const lbl=aw>bw ? '<strong class="wr-h0">'+escape(display(left))+'</strong> '+score
                    : bw>aw ? '<strong class="wr-h1">'+escape(display(right))+'</strong> '+bw+'–'+aw+(dr?' ('+dr+' '+(dr===1 ? c.draw : c.draws)+')':'')
                    : c.tie+' '+score;
                return '<td>'+hint(lbl,h.naturalWins)+'</td>';
            }).join('');
            let range='';
            if (hasInterval) {
                const iv=data.outcomes.interval;
                if (!iv) range='<td>'+hint('—',h.noCI)+'</td>';
                else {
                    const side=iv.lo>0 ? 0 : iv.hi<0 ? 1 : null;
                    const label=side==null ? w[6] : '<strong class="wr-h'+side+'">'+w[7]+' '+escape(display(side?right:left))+'</strong>';
                    const bounds=side==null ? fill(h.range,endpoint(iv.lo),endpoint(iv.hi)) :
                        fill(h.range,Math.min(Math.abs(iv.lo),Math.abs(iv.hi)).toFixed(1),Math.max(Math.abs(iv.lo),Math.abs(iv.hi)).toFixed(1))+' '+c.gap;
                    range='<td>'+hint(label+'<small>'+escape(bounds)+'</small>',ci)+'</td>';
                }
            }
            return '<tr class="wr-outcome-row"><th scope="row">'+hint(c.naturalWins,h.naturalWins)+'</th>'+cells+range+'</tr>';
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
        const foot=data.byMap ? '<p>'+(hasInterval?w[4]:w[5])+'</p>'
            : data.stratified ? '<p>'+fill(c.stratifiedNote,data.worlds,pair.rounds)+'</p>' : '';
        return '<details class="wr-evidence" open><summary>'+w[0]+'</summary>'+
            legend+'<p>'+h.intro+'</p><div tabindex="0" class="wr-scroll"><table><thead><tr><th scope="col">'+w[2]+'</th>'+headers+
            (hasInterval?'<th scope="col">'+hint(w[3],ci)+'</th>':'')+'</tr></thead><tbody>'+outcomeRow()+rows+'</tbody></table></div>'+
            foot+'</details>';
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
        return '<p class="wr-map-note">'+scope+'</p><div class="wr-roundlog"><details class="wr-rounds"><summary>'+c.trace+'</summary>'+legend+'<p>'+c.traceHelp+
            '</p><div tabindex="0" class="wr-scroll"><table><thead><tr><th scope="col">'+c.round+'</th><th scope="col">'+hint(c.setup,help().lineup)+'</th>'+
            c.axes.map((k,i)=>'<th scope="col">'+hint(k,help().axes[i])+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div></details></div>';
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
        if (pair?.mixed) return '<div class="wr-scores wr-mixed"><p>'+c.mixed+'</p></div>'+roundTable(pair,a,b);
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
        const drift=!isSeries && (a.stale || b.stale) ? '<p class="wr-fair">'+
            (timingCopy[uiLanguage()] || timingCopy.en).drift+' · '+help().model+' A '+(a.stale||0)+' · '+help().model+' B '+(b.stale||0)+'</p>' : '';
        let outcomeHead='';
        if (pair && pair.rounds) {
            let aw=0, bw=0, dr=0, ixA=0, ixB=0, ixN=0;
            for (const [ra,rb] of pair.shared) {
                const ng=naturalRoundGap(ra,rb,ra.seatCount || 2);
                if (ng) { if (ng.side>0) aw++; else if (ng.side<0) bw++; else dr++; }
                if (ra.index!=null && rb.index!=null) { ixA+=ra.index; ixB+=rb.index; ixN++; }
            }
            if (aw+bw+dr > 0) {
                const lead=aw>bw ? 0 : bw>aw ? 1 : -1;
                const mA=ixN ? ixA/ixN : null, mB=ixN ? ixB/ixN : null;
                const disagree=lead===0 && mA!=null && mB!=null && mA<mB ? fill(c.winnerVsProfile,escape(a.name),mA.toFixed(1),mB.toFixed(1))
                    : lead===1 && mA!=null && mB!=null && mB<mA ? fill(c.winnerVsProfile,escape(b.name),mB.toFixed(1),mA.toFixed(1)) : '';
                outcomeHead='<p class="wr-outcome-bar">'+hint('<strong>'+c.naturalWins+':</strong> '+
                    '<span class="wr-h0">'+escape(a.name)+' '+aw+'</span> · '+
                    '<span class="wr-h1">'+escape(b.name)+' '+bw+'</span>'+
                    (dr ? ' · '+dr+' '+(dr===1 ? c.draw : c.draws) : ''),help().naturalWins)+'</p>'+
                    (disagree ? '<p class="wr-callout">'+disagree+'</p>' : '');
            }
        }
        return '<div class="wr-scores">'+outcomeHead+highlights(a,b,pair)+(pair ? '<p>'+hint(c.shared+' · '+pair.rounds,help().shared)+'</p>' : '')+rows.join('')+'</div>'+drift+
            (pair ? rotationTable(pair,a,b)+roundTable(pair,a,b) : timing(a,b)+retryPanel(a,b)+pressure(a,b))+
            (isSeries || (!a.example && !b.example) ? '' : '<div class="wr-inspect"><strong>'+c.inspect+'</strong><div>'+refusal(a)+refusal(b)+'</div></div>');
    }

    // Each player contributes at most one observation per round. Preserve the
    // distinction between a missing score and a zero, even in older reports.
    // Does model a stand clear of model b, both with a score from the same rounds? A lead of
    // under 5 points is a near tie. Over several rounds the lead must also outgrow its own
    // ups and downs: more than twice the standard error of the round-by-round differences (b1528).
    const NEAR=5;
    function clear(a,b) {
        if (tenth(a.mean-b.mean)<NEAR) return false;
        const d=a.scores.map((x,i)=>x-b.scores[i]), n=d.length;
        if (n<2) return true;
        const gap=d.reduce((x,y)=>x+y,0)/n;
        const sd=Math.sqrt(d.reduce((x,y)=>x+(y-gap)**2,0)/(n-1));
        return gap>2*sd/Math.sqrt(n);
    }

    // `match`: one match, in the order it was won instead of the order of the scores.
    function groupResults(models,difficulty,match) {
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
            const result=model.standings?.[difficulty || 'all'];
            return {name:model.name,logo:logoOf(model,26),civ:model.civ,turns:model.turns,byRound,history,result,firsts:ranked.filter(h=>h.rank===1).length,ranked:ranked.length};
        });
        const mixed=scales.size>1;
        // Never order models by a score from a different selection of rounds.
        for (const m of entries) {
            if (mixed || !rounds.size || m.history.length!==rounds.size) m.result=null;
        }
        // Match poolSeries tie breakers, sharing ranks before its alphabetical fallback.
        const placed=m=>m.history[0]?.rank ?? Infinity;
        const compare=match ? (a,b)=>placed(a)-placed(b) || 0 : (a,b)=>b.result.index-a.result.index || b.result.rating-a.result.rating ||
            b.result.firsts-a.result.firsts;
        entries.sort((a,b)=>a.result && b.result ? compare(a,b) : Number(!!b.result)-Number(!!a.result));
        for (let i=0;i<entries.length && entries[i].result;i++) {
            const m=entries[i], prev=entries[i-1];
            if (prev && !compare(prev,m)) {
                m.rank=prev.rank;
                prev.tied=m.tied=true;
            } else m.rank=i+1;
        }
        if (match) for (const m of entries) { m.rank=m.history[0]?.rank ?? null; m.tied=false; }
        const columns=axes.map(key=>{
            const values=entries.map(({history})=>{
                const valid=mixed?[]:history.filter(h=>Number.isFinite(h.scores[key])).sort((a,b)=>a.round-b.round);
                const mean=valid.length?tenth(valid.reduce((sum,h)=>sum+h.scores[key],0)/valid.length):null;
                return {mean,ids:valid.map(h=>h.round).join(','),n:valid.length,scores:valid.map(h=>h.scores[key])};
            });
            // A high or low label would be misleading across different subsets.
            const same=values.every(v=>v.n && v.ids===values[0].ids);
            for (const v of values) v.mark='';
            if (same && values.length>1) {
                // Only a model that stands clear of the next one is marked; near ties stay plain.
                const order=values.slice().sort((a,b)=>b.mean-a.mean), n=order.length;
                if (clear(order[0],order[1])) order[0].mark='high';
                if (clear(order[n-2],order[n-1])) order[n-1].mark='low';
            }
            return values;
        });
        return {entries,columns,mixed,rounds:[...rounds.values()].sort((a,b)=>a.round-b.round)};
    }

    const compareApi=()=>root.WarCompare || (typeof require==='function' ? require('./compare.js') : null);
    const logoOf=(model,px)=>{
        const L=root.ModelLogos, src=L ? L.ofModel(model) : '';
        return !src ? '' : px ? L.html(src,px) : L.url(src);
    };
    // Every model side by side in bar charts (js/eval/compare.js), under the scoreboard.
    function charts(data,level) {
        const C=compareApi();
        return C ? C.html(data.map(m=>({...m,logo:logoOf(m),matches:m.matches.filter(x=>!level || x.level===level)})),uiLanguage()) : '';
    }
    const chartBox=data=>'<div class="wr-compare" data-compare="'+escape(JSON.stringify(data))+'">'+charts(data)+'</div>';

    function groupTable(models,difficulty,match) {
        const {entries,columns,mixed,rounds}=groupResults(models,difficulty,match);
        const h=help(), t=h.group, c=lang(), w=labels();
        const v=h.standings, ranked=entries.some(m=>m.rank);
        const head='<tr><th scope="col">'+(ranked?(match?t.place:hint(v.rank,v.order))+' · ':'')+h.model+'</th>'+
            (ranked?'<th scope="col">'+(match?hint(...match):hint(v.pooled,v.poolHelp))+'</th>':'')+(match?'':'<th scope="col">'+hint(w[19],t.places)+'</th>')+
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
            const seat=match ? '<small>'+escape(m.civ||'—')+' · '+m.turns+' '+w[22]+'</small>' : Number.isInteger(start) && start>=0 && start<entries.length ?
                '<small>'+t.seat+' '+(start+1)+' · '+c.round+' '+first+'</small>' : '';
            const position=m.rank ? (m.tied?'=':'')+m.rank : '—';
            const badge=ranked?'<span class="wr-rank'+(m.rank?' rank-'+m.rank:'')+'"'+
                (match?'':explain((m.tied?v.tie+' · ':'')+v.rank+' '+position+' · '+v.order))+'>'+position+'</span>':'';
            const score=ranked?'<td class="wr-pooled"><small>'+(match?match[0]:v.pooled)+'</small>'+
                hint(m.result?m.result.index.toFixed(1):'—',!m.result?h.missing:match?match[1]:v.poolHelp)+'</td>':'';
            return '<tr><th scope="row"><div>'+badge+''+m.logo+'<span class="wr-model">'+escape(m.name)+seat+'</span></div></th>'+
                score+(match?'':'<td class="wr-firsts"><small>'+w[19]+'</small>'+hint(place,t.places)+'</td>')+cells+'</tr>';
        }).join('');
        const table='<table class="wr-group"><thead>'+head+'</thead><tbody>'+body+'</tbody></table>';
        if (match) return table;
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
        return table+
            '<p>'+(ranked?v.order+' ':'')+(mixed?c.mixed:t.note)+'</p><details class="wr-places"><summary>'+t.schedule+' · '+rounds.length+'</summary>'+
            '<div class="wr-scroll" tabindex="0"><table><thead><tr><th scope="col">'+c.round+'</th>'+
            entries.map(m=>'<th scope="col">'+escape(m.name)+'</th>').join('')+'</tr></thead><tbody>'+matches+'</tbody></table></div></details>';
    }

    const uiLanguage=()=>typeof getUiLang==='function' ? getUiLang() : 'en';
    const saveButton=context=>root.WarRecapReport?.button(uiLanguage(),context) || '';
    function matchTable(models) {
        const C=compareApi(), L=C && (C.TEXT[uiLanguage()] || C.TEXT.en);
        return groupTable(models.map(s=>({name:s.name,model:s.model,civ:s.civ,turns:s.decisions,
            history:[{round:1,seat:s.seat,rank:s.rank,scores:Object.fromEntries(axes.map((k,i)=>[k,s.scores[i]]))}],
            standings:{all:s.index==null ? null : {index:s.index,rating:0,firsts:0}}
        })),null,L ? [L.index[0],L.index[2]] : ['WAR Score','']);
    }
    function duel(models,isSeries=false) {
        if(models.length<2) return '';
        const c=lang();
        const levels=isSeries ? Object.keys(c.terrain).filter(k=>models.some(s=>s.history.some(h=>h.difficulty===k))) : [];
        const buttons=levels.length>1 ? '<div class="wr-levels">'+['',...levels].map(k=>
            '<button type="button" data-level="'+k+'" aria-pressed="'+(!k)+'">'+(c.terrain[k]||c.allLevels)+'</button>').join('')+'</div>' : '';
        const picker=j=>'<label>'+help().model+' '+(j?'B':'A')+'<select aria-label="'+(j ? c.right : c.left)+'">'+models.map((s,i)=>
            '<option value="'+i+'"'+(i===j?' selected':'')+'>'+escape((!isSeries && s.rank ? '#'+s.rank+' · ' : '')+s.name)+'</option>').join('')+'</select>'+
            '<span class="wr-choice" aria-hidden="true">'+escape((!isSeries && models[j].rank?'#'+models[j].rank+' · ':'')+models[j].name)+'</span></label>';
        return '<div class="wr-duel" data-models="'+escape(JSON.stringify(models))+'" data-series="'+Number(isSeries)+'">'+
            buttons+'<div class="wr-overview" aria-live="polite">'+(isSeries ? groupTable(models) : matchTable(models))+'</div>'+
            '<div class="wr-pick">'+picker(0)+'<strong>'+c.title+'</strong>'+picker(1)+'</div>'+
            '<p class="wr-guide">'+help().how+'</p>'+
            '<div class="wr-panel" aria-live="polite">'+comparison(models[0],models[1],isSeries)+'</div>'+
            '<p class="wr-method">'+ (isSeries ? c.series : c.observationNote+' '+labels()[17])+'</p></div>';
    }

    // Also embedded in the offline report. Keep this function self-contained
    // and operate only on the already rendered, sanitised comparison.
    function installViews(section,locale,initial) {
        const duel=section?.querySelector('.wr-duel');
        if (!duel) return;
        const doc=section.ownerDocument;
        const panel=duel.querySelector('.wr-panel');
        const summary=section.closest('.summary-content');
        const board=section.closest('.bf-body');
        // Keep the full heading in downloaded reports and when identities differ.
        const winner=summary?.querySelector('#summaryWinner .winner-card:not(.draw,.snapshot) .winner-model');
        const heading=section.querySelector('h3');
        if (winner && heading && heading.textContent.endsWith(' · '+winner.textContent)) {
            heading.setAttribute('data-wr-away','');
        }
        const names={
            en:['Results','Overview','Head to head','Age timing','Orders & retries','Under pressure','All models','Rotation','Rounds','Scores & costs','Players & timeline','Series totals','Share chart'],
            de:['Ergebnisse','Überblick','Direktvergleich','Zeitalter','Aufträge & Korrekturen','Unter Druck','Alle Modelle','Rotation','Runden','Werte & Kosten','Spieler & Verlauf','Gesamtserie','Grafik teilen'],
            es:['Resultados','Resumen','Cara a cara','Edades','Órdenes y reintentos','Bajo presión','Todos los modelos','Rotación','Rondas','Puntos y costes','Jugadores y evolución','Serie completa','Compartir gráfico'],
            zh:['结果','概览','直接对比','时代升级','指令与重试','遭受攻击','所有模型','轮换','各轮结果','得分与成本','玩家与时间线','系列赛总计','分享图表'],
            'pt-BR': ['Resultados', 'Visão geral', 'Confronto direto', 'Avanços de era', 'Ordens e novas tentativas', 'Sob pressão', 'Todos os modelos', 'Rotação', 'Rodadas', 'Pontuações e custos', 'Jogadores e linha do tempo', 'Totais da série', 'Compartilhar gráfico']
        };
        const w=names[locale] || names.en;
        const nav=doc.createElement('nav');
        nav.className='wr-nav';
        nav.setAttribute('aria-label',w[0]);
        section.querySelector('.wr-nav')?.remove();
        duel.before(nav);
        const pages=new Map();
        const add=(key,label,...nodes)=>{
            const parts=nodes.filter(Boolean);
            if (parts.length) pages.set(key,{label,parts});
        };
        const totals=section.querySelector('.wr-totals');
        if (summary) add('players',w[10],...summary.querySelectorAll('#summaryReel,#summarySeatsSection,#summaryChart,.summary-details'));
        // The scoreboard, the charts, then scores and costs, on one page.
        const costs=board?.querySelector('.bb') || section.parentNode?.querySelector?.(':scope > :is(.bb,.wr-metrics)');
        section.querySelector('.wr-costs')?.remove();
        let title=null;
        if (costs) {
            title=doc.createElement('h4');
            title.className='wr-costs';
            title.textContent=w[9];
            section.append(title);
        }
        add('overview',w[1],duel.querySelector('.wr-overview'),section.querySelector('.wr-compare'),title,costs,
            ...(summary?.querySelectorAll('#summaryProfile > :is(.bench-head,.bm,.bench-evidence,.summary-profile-note,.summary-board-btn)') || []));
        add('duel',w[2],panel.querySelector('.wr-scores'),duel.querySelector('.wr-guide'),duel.querySelector('.wr-method'));
        add('timing',w[3],panel.querySelector('.wr-timing'));
        add('orders',w[4],panel.querySelector('.wr-retries'),panel.querySelector('.wr-inspect'));
        add('pressure',w[5],panel.querySelector('.wr-pressure'));
        add('models',w[6],section.querySelector('.wr-all'));
        add('rotation',w[7],panel.querySelector('.wr-evidence'));
        add('rounds',w[8],panel.querySelector('.wr-roundlog'));
        add('totals',w[11],totals);
        if (summary) add('share',w[12],summary.querySelector('#summaryProfile > .bf-share'));
        const shared=new Set(['duel','timing','orders','pressure','rotation','rounds']);
        const pick=duel.querySelector('.wr-pick');
        const notice=panel.querySelector(':scope > .wr-fair');
        const maps=panel.querySelector('.wr-map-note');
        const mixed=panel.querySelector('.wr-mixed');
        const levels=duel.querySelector('.wr-levels,.wr-scope');
        const hide=(node,off)=>node?.toggleAttribute('data-wr-away',off);
        const activate=key=>{
            if (!pages.has(key)) key=pages.keys().next().value;
            section.dataset.view=key;
            for (const [k,page] of pages) {
                page.btn.setAttribute('aria-pressed',String(k===key));
                for (const el of page.parts) hide(el,k!==key);
            }
            hide(maps,!['duel','rotation','rounds'].includes(key));
            hide(mixed,key!=='duel' && key!=='rounds');
            hide(pick,!shared.has(key));
            hide(levels,!shared.has(key) && key!=='overview');
            hide(notice,key!=='duel' && key!=='orders');
            hide(duel,!shared.has(key) && key!=='overview');
            if (key==='models') section.querySelector('.wr-all').open=true;
            if (key==='rounds') panel.querySelector('.wr-rounds').open=true;
            if (key==='rotation') panel.querySelector('.wr-evidence').open=true;
        };
        for (const [key,page] of pages) {
            const b=page.btn=doc.createElement('button');
            b.type='button';
            b.dataset.view=key;
            b.textContent=page.label;
            b.onclick=()=>{
                activate(key);
                if (board) board.scrollTop=0;
                else if (nav.getBoundingClientRect().top<0) nav.scrollIntoView({block:'start'});
            };
            nav.append(b);
        }
        // When the user follows a saved turn link, show its section first.
        const hash=doc.location?.hash;
        const anchor=!board && !summary && (hash==='#order-retries'?'orders':hash==='#upgrade-timing'?'timing':null);
        activate(anchor || initial);
    }

    function mount(host,state) {
        const section=host?.querySelector?.('.war-recap');
        if (!section?.querySelector?.('.wr-duel')) return;
        if (state?.pair?.length===2) {
            const duel=section.querySelector('.wr-duel');
            const picks=duel.querySelectorAll('.wr-pick select');
            const levels=duel.querySelectorAll('.wr-levels button');
            if (state.pair.every((v,i)=>picks[i]?.options[v])) {
                picks.forEach((p,i)=>{p.value=state.pair[i];});
                if (state.level) {
                    for (const b of levels) b.setAttribute('aria-pressed',String(b.dataset.level===state.level));
                }
                updateComparison(duel,picks[0],!!state.level);
            }
        }
        installViews(section,uiLanguage(),state?.view);
    }

    function remember(host) {
        const section=host?.querySelector?.('.war-recap');
        if (!section?.dataset?.view) return;
        return {view:section.dataset.view,
            pair:[...section.querySelectorAll('.wr-pick select')].map(p=>p.value),
            level:section.querySelector('.wr-levels [aria-pressed=true]')?.dataset.level};
    }

    function updateComparison(host,changed,restoreLevel=false) {
        const picks=host.querySelectorAll('.wr-pick select');
        const models=JSON.parse(host.dataset.models);
        const level=host.querySelector('.wr-levels [aria-pressed="true"]')?.dataset.level;
        if (changed) {
            const other=picks[0]===changed ? picks[1] : picks[0];
            if (changed.value===other.value) other.selectedIndex=Number(changed.dataset.previous ?? (changed===picks[0]?0:1));
            for (const p of picks) {
                p.dataset.previous=p.value;
                p.nextElementSibling.textContent=p.selectedOptions[0].textContent;
            }
        }
        if (!changed || restoreLevel) {
            const overview=host.querySelector('.wr-overview');
            if (overview) {
                const open=overview.querySelector('details').open;
                overview.innerHTML=groupTable(models,level);
                overview.querySelector('details').open=open;
            }
            const box=host.closest('.war-recap')?.querySelector('.wr-compare');
            if (box) box.innerHTML=charts(JSON.parse(box.dataset.compare),level);
        }
        host.querySelector('.wr-panel').innerHTML=comparison(models[picks[0].value],models[picks[1].value],host.dataset.series==='1',level);
        const section=host.closest('.war-recap');
        if (section?.querySelector('.wr-nav')) installViews(section,uiLanguage(),section.dataset.view);
    }

    const reportOptions=metricsHtml=>({lang:uiLanguage(), turn:labels()[16], pressure:help().pressure.note, installHelp, installViews, metricsHtml});
    const metricsOf=(ui,ledger)=>ledger && typeof ui?.benchBoardHtml==='function'
        ? ui.benchBoardHtml(ledger, ui.benchSeries?.(ledger), { mini: false, link: null }) : '';
    // The file behind "Save comparison", made without the page: AutoSave writes it while
    // the results may show another view, and a series' board need not be open at all.
    // Null where the button would not be there either (a single seat, no decisions).
    function offline(ui,{ledger,payload,tag}) {
        if (!root.WarRecapReport) return null;
        const host=root.document.createElement('div');
        host.innerHTML=payload ? ui.benchSeriesFullHtml(payload) : html(ui,ledger);
        const section=host.querySelector('.war-recap');
        if (!section?.querySelector('.wr-duel')) return null;
        return root.WarRecapReport.report(section,{...reportOptions(payload ? '' : metricsOf(ui,ledger)),tag});
    }

    root.document?.addEventListener?.('change',event=>{
        const el=event.target;
        if (el.matches?.('.wr-pick select')) updateComparison(el.closest('.wr-duel'),el);
    });
    root.document?.addEventListener?.('click',event=>{
        const download=event.target.closest?.('.wr-download');
        if (download) {
            const section=download.closest('.war-recap');
            // By name: `game` is a top-level let, which is never a property of window.
            const ui=typeof game==='undefined' ? null : game?.ui;
            const ledger=section?.closest('#summaryProfile') ? (ui?._summaryResultLedger || ui?.benchLedger?.()) : null;
            root.WarRecapReport.save(section, reportOptions(metricsOf(ui,ledger)));
            return;
        }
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
        const meta=ledger.match || {};
        const build=meta.build==null ? null : typeof t==='function' ? t('share.build',{n:meta.build}) : '#'+meta.build;
        const mode=meta.mode && typeof t==='function' ? t('bench.mode.'+meta.mode) : null;
        const save=saveButton([meta.matchId,build,mode,ledger.profile().scale,meta.promptVersion]);
        let callout='';
        if (d.winner && d.winner.index!=null && !d.winner.warmup) {
            const top=d.seats.filter(s=>s.index!=null && s.decisions && !s.warmup).sort((x,y)=>y.index-x.index)[0];
            if (top && top!==d.winner && top.index > d.winner.index) {
                callout='<p class="wr-callout">'+fill(lang().winnerVsProfile,name(d.winner),d.winner.index.toFixed(1),top.index.toFixed(1))+'</p>';
            }
        }
        const profiles=ledger.profile().seats, C=compareApi();
        const side=C ? models.filter(s=>s.decisions).map(s=>{
            const p=profiles.find(x=>x.id===s.id);
            return {name:s.name,model:s.model,
                ink:C.inkOf(d.seats.findIndex(x=>x.id===s.id),d.seats.length),
                matches:[C.ofSeat({facts:C.facts(p),rank:s.rank,warmup:s.warmup,decisions:s.decisions,
                    scores:{index:s.index,...Object.fromEntries(axes.map((k,i)=>[k,s.scores[i]]))}})]};
        }) : [];
        return '<section class="war-recap">'+save+'<small>'+w[0]+'</small><h3>'+hero+'</h3>'+callout+duel(models.map(({nextTurn,errors,...s})=>s))+chartBox(side)+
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
    function seriesModels(models,matches,season=typeof WarSeason==='undefined' ? null : WarSeason) {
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
            const outcome=m?.outcome || null;
            const index=number(h?.index ?? h?.scores?.index ?? s?.scores?.index);
            return {round,scores,index,rank,outcome,observed,seat:h?.seat,civ:h?.civ ?? s?.civ,seed:m?.mapSeed,scale:m?.scale,difficulty,seatCount,setupId};
        };
        // Pool each available difficulty once. Only numerical summaries travel
        // with the picker. A seat can belong to a different model every round.
        const out=models.map(s=>({name:seatName(s) || '?',model:s.model,
            history:Array.isArray(s.history) ? s.history.map(entry) : []}));
        const summary=s=>Number.isFinite(s?.pooled?.index) ?
            {index:s.pooled.index,rating:number(s.plRating)??1500,firsts:number(s.firsts)??0} : null;
        const levels=new Set(out.flatMap(m=>m.history.map(h=>h.difficulty)).filter(Boolean));
        for (const [i,m] of out.entries()) m.standings={all:summary(models[i])};
        if (levels.size>1 && season?.poolSeries) {
            for (const level of levels) {
                const subset=matches.filter(m=>m?.difficulty===level);
                const byKey=new Map(season.poolSeries(subset).models.map(m=>[m.key,summary(m)]));
                for (const [i,m] of out.entries()) m.standings[level]=byKey.get(models[i].key);
            }
        }
        return out;
    }

    function series(ui, payload) {
        const p = payload?.pooled?.models?.length ? payload.pooled : (typeof WarSeason !== 'undefined' && WarSeason.poolSeries(payload?.matches));
        if (!p || !p.models?.length) return '';
        const w = labels(), esc = x => ui.escapeHtml(String(x ?? '—'));
        const models=seriesModels(p.models,payload?.matches);
        const C=compareApi(), rounds=(payload?.matches || []).filter(m=>Array.isArray(m?.seats)).slice().sort((a,b)=>(a.round||0)-(b.round||0));
        const key=s=>s.seriesKey || (typeof WarSeason==='undefined' ? null : WarSeason.modelKey(s));
        const side=!C ? [] : p.models.map((m,i)=>({name:models[i].name,model:m.model,ink:C.inkOf(i,p.models.length),matches:rounds.flatMap(r=>{
            const seat=r.seats.find(s=>key(s)===m.key), h=models[i].history.find(x=>x.round===r.round);
            return seat && h ? [{...C.ofSeat({...seat,scores:{...h.scores,index:h.index}}),level:h.difficulty}] : [];
        })}));
        const panel=models.filter(m=>m.history.length).length>=2 ? duel(models,true)+(side.some(m=>m.matches.length) ? chartBox(side) : '') : '';
        const terrain=new Set(models.flatMap(m=>m.history.map(h=>h.difficulty)));
        const onlyLevel=terrain.size===1 ? lang().terrain[terrain.values().next().value] : null;
        const seed=payload.seed==null ? null : (typeof t==='function'?t('series.baseSeed'):help().map)+' '+payload.seed;
        const save=panel ? saveButton([onlyLevel,seed,payload.scale]) : '';
        return '<section class="war-recap">'+save+'<h3>'+w[18]+'</h3>'+panel+'<div class="wr-totals"><h4>'+help().overall+'</h4><div class="wr-facts">'+p.models.map(s=>{
            const c=s.counts;
            return '<div'+explain(help().record)+'><strong>'+esc(seatName(s))+'</strong><b>'+w[19]+' '+esc(s.firsts)+' / '+esc(s.matches)+'</b>'+
                '<small>'+w[20]+' · '+(Array.isArray(s.places)?s.places.map(place=>esc(typeof place === 'number' ? place : place?.rank)).join(' → '):'—')+'</small>'+
                '<small>'+w[7]+' · '+(c?.rated ? esc(c.okNonWait)+' / '+esc(c.rated):'—')+'</small></div>';
        }).join('')+'</div><p>'+w[21]+'</p></div></section>';
    }
    const api = {mount,remember,installViews,categoryScores,categoryLabels:()=>lang().axes,match,advancement,retries,html,series,offline,paired,seriesModels,rotationEvidence,groupResults};
    if (typeof module !== 'undefined' && module.exports) module.exports=api;
    else root.WarRecap=api;
})(globalThis);
