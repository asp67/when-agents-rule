// Match facts only. Never infer victory from power, the WAR index or a row's position.
(function (root) {
    const number = x => Number.isFinite(x) ? x : null;
    function match(ledger) {
        if (!ledger || !ledger.results) return null;
        const rows = ledger.results.ranking || [];
        const seats = ledger.profile().seats.map(s => {
            const row = rows.find(r => r.id === s.id) || {};
            const g = s.grounding, e = s.efficiency, t = s.tactical;
            const judged = g.rated > 0;
            return {
                name: s.name || s.model || s.id, id: s.id, seat: s.seat, civ: s.civ,
                decisions: s.decisions, rank: number(row.rank), winner: !!row.winner,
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
            if (seats.length < 2 || seats.some(s => s[key] == null || !s.decisions)) return null;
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
                s.errors.map(k=>'<div>'+turn(s,k,w[16])+(k<s.decisions ? turn(s,k+1,w[25]) : '')+'</div>').join('')+'</details>';
        };
        return '<section class="war-recap"><small>'+w[0]+'</small><h3>'+hero+'</h3><div class="wr-facts">'+facts.join('')+
            '</div><div class="wr-scroll" tabindex="0"><table><thead><tr><th></th>'+d.seats.map(s=>'<th scope="col">'+(ui.teamDotHtml ? ui.teamDotHtml(s.seat,10)+' ' : '')+(s.rank?'#'+s.rank+' · ':'')+name(s)+'<small>'+esc(s.civ)+' · '+s.decisions+' '+w[22]+'</small></th>').join('')+'</tr></thead><tbody>'+
            row(w[7],s=>s.rated ? bar(s.rate)+' <small>'+s.ok+' / '+s.rated+'</small>' : '—')+
            row(w[8],s=>bar(s.coverage))+row(w[9],s=>percent(s.idle))+
            row(w[10],s=>s.raids==null?'—':s.raids===0?w[11]:s.replies+' / '+s.raids)+
            row(w[12],s=>seconds(s.median)+' / '+seconds(s.p90))+
            row(w[13],s=>s.tokens==null?'—':Math.round(s.tokens))+row(w[14],s=>s.power??'—')+
            (d.seats.some(s=>s.errors.length)?row(w[15],evidence):'')+
            '</tbody></table></div><p>'+w[17]+' &nbsp; — '+w[24]+'</p></section>';
    }
    function series(ui, payload) {
        const p = payload?.pooled?.models?.length ? payload.pooled : (typeof WarSeason !== 'undefined' && WarSeason.poolSeries(payload?.matches));
        if (!p || !p.models?.length) return '';
        const w = labels(), esc = x => ui.escapeHtml(String(x ?? '—'));
        return '<section class="war-recap"><h3>'+w[18]+'</h3><div class="wr-facts">'+p.models.map(s=>{
            const c=s.counts;
            return '<div><strong>'+esc(s.name || s.model)+'</strong><b>'+w[19]+' '+esc(s.firsts)+' / '+esc(s.matches)+'</b>'+
                '<small>'+w[20]+' · '+(Array.isArray(s.places)?s.places.map(place=>esc(typeof place === 'number' ? place : place?.rank)).join(' → '):'—')+'</small>'+
                '<small>'+w[7]+' · '+(c?.rated ? esc(c.okNonWait)+' / '+esc(c.rated):'—')+'</small></div>';
        }).join('')+'</div><p>'+w[21]+'</p></section>';
    }
    const api = {match,html,series};
    if (typeof module !== 'undefined' && module.exports) module.exports=api;
    else root.WarRecap=api;
})(globalThis);
