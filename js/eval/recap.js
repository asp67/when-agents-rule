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
    function paired(a,b) {
        function indexed(model) {
            const map = new Map();
            for (const h of model.history || []) {
                if (!Number.isSafeInteger(h?.round) || h.round<1) continue;
                map.set(h.round,map.has(h.round) ? null : h);
            }
            return map;
        }
        const left=indexed(a), right=indexed(b), shared=[];
        for (const [round,l] of left) if (l && right.get(round)) shared.push([l,right.get(round)]);
        const rows=axes.map(key=>{
            let n=0, x=0, y=0, ahead=0, behind=0;
            for (const [l,r] of shared) {
                const u=number(l.scores?.[key]), v=number(r.scores?.[key]);
                if (u==null || v==null) continue;
                x+=u; y+=v; n++;
                if (u>v) ahead++;
                if (u<v) behind++;
            }
            return {n, values:n ? [x/n,y/n] : [null,null], leads:[ahead,behind]};
        });
        return {rounds:shared.length,rows};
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

    function comparison(a,b,isSeries) {
        const c=lang(), w=labels(), pair=isSeries ? paired(a,b) : null;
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
            const [x,y]=values.map(v=>v==null ? null : Math.round(v*10)/10);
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
        return (pair ? '<p>'+c.shared+' · '+pair.rounds+'</p>' : '')+rows.join('')+
            (isSeries || (!a.example && !b.example) ? '' : '<div class="wr-inspect"><strong>'+c.inspect+'</strong><div>'+refusal(a)+refusal(b)+'</div></div>');
    }

    function duel(models,isSeries=false) {
        if(models.length<2) return '';
        const c=lang();
        const picker=j=>'<select aria-label="'+(j ? c.right : c.left)+'">'+models.map((s,i)=>
            '<option value="'+i+'"'+(i===j?' selected':'')+'>'+escape((!isSeries && s.rank ? '#'+s.rank+' · ' : '')+s.name)+'</option>').join('')+'</select>';
        return '<div class="wr-duel" data-models="'+escape(JSON.stringify(models))+'" data-series="'+Number(isSeries)+'">'+
            '<div class="wr-pick">'+picker(0)+'<strong>'+c.title+'</strong>'+picker(1)+'</div>'+
            '<div class="wr-panel" aria-live="polite">'+comparison(models[0],models[1],isSeries)+'</div>'+
            '<p>'+ (isSeries ? c.series : c.scale+' '+labels()[17])+'</p></div>';
    }

    root.document?.addEventListener?.('change',event=>{
        const el=event.target;
        if (!el.matches?.('.wr-pick select')) return;
        const host=el.closest('.wr-duel'), picks=host.querySelectorAll('select');
        const models=JSON.parse(host.dataset.models);
        const other=picks[0]===el ? picks[1] : picks[0];
        if (el.value===other.value) other.selectedIndex=Number(el.dataset.previous ?? (el===picks[0]?0:1));
        for (const p of picks) p.dataset.previous=p.value;
        host.querySelector('.wr-panel').innerHTML=comparison(models[picks[0].value],models[picks[1].value],host.dataset.series==='1');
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
    function series(ui, payload) {
        const p = payload?.pooled?.models?.length ? payload.pooled : (typeof WarSeason !== 'undefined' && WarSeason.poolSeries(payload?.matches));
        if (!p || !p.models?.length) return '';
        const w = labels(), esc = x => ui.escapeHtml(String(x ?? '—'));
        const models=p.models.map(s=>({name:s.name || s.model || '?', history:Array.isArray(s.history) ?
            s.history.map(h=>({round:h?.round,scores:Object.fromEntries(axes.map(k=>[k,number(h?.scores?.[k])]))})) : []}));
        const panel=models.filter(m=>m.history.length).length>=2 ? duel(models,true) : '';
        return '<section class="war-recap"><h3>'+w[18]+'</h3>'+panel+'<div class="wr-facts">'+p.models.map(s=>{
            const c=s.counts;
            return '<div><strong>'+esc(s.name || s.model)+'</strong><b>'+w[19]+' '+esc(s.firsts)+' / '+esc(s.matches)+'</b>'+
                '<small>'+w[20]+' · '+(Array.isArray(s.places)?s.places.map(place=>esc(typeof place === 'number' ? place : place?.rank)).join(' → '):'—')+'</small>'+
                '<small>'+w[7]+' · '+(c?.rated ? esc(c.okNonWait)+' / '+esc(c.rated):'—')+'</small></div>';
        }).join('')+'</div><p>'+w[21]+'</p></section>';
    }
    const api = {match,html,series,paired};
    if (typeof module !== 'undefined' && module.exports) module.exports=api;
    else root.WarRecap=api;
})(globalThis);
