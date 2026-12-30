// Save the visible comparison, not the underlying ledger. The board remains the
// sole source of scores, exclusions, rounding, active model choices and filters.
(function (root) {
    const text = {
        en: ['Save comparison', 'Offline HTML with model names, scores and turn references. No transcript or replay.',
            'Turn numbers refer to each model’s own decision history.', 'Could not save the comparison.'],
        de: ['Vergleich speichern', 'Offline-HTML mit Modellnamen, Werten und Zugnummern. Ohne Protokoll und Replay.',
            'Zugnummern beziehen sich auf die Entscheidungen des jeweiligen Modells.', 'Der Vergleich konnte nicht gespeichert werden.'],
        es: ['Guardar comparación', 'HTML sin conexión con nombres de modelos, resultados y turnos. Sin transcripción ni repetición.',
            'Los turnos corresponden al historial de decisiones de cada modelo.', 'No se pudo guardar la comparación.'],
        zh: ['保存对比', '离线 HTML 包含模型名称、得分及回合编号，不含对话记录或回放。',
            '回合编号对应各模型自己的决策记录。', '无法保存对比。'],
        'pt-BR': ['Salvar comparação', 'HTML offline com nomes dos modelos, pontuações e referências de turnos. Sem transcrição nem replay.', 'Os números dos turnos se referem ao histórico de decisões de cada modelo.', 'Não foi possível salvar a comparação.']
    };
    const language = value => Object.hasOwn(text,value) ? value : 'en';
    const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function button(lang, context) {
        const [save, note] = text[language(lang)];
        return '<div class="wr-save"><button type="button" class="wr-download" data-context="'+
            esc(context.filter(x=>x!=null && x!=='').join(' · '))+'" title="'+note+'">'+
            '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">'+
            '<path d="M8 1v9m-4-4 4 4 4-4M2 10v4h12v-4"/></svg>'+save+'</button><small>HTML</small><span role="alert"></span></div>';
    }

    // Keep responsive container rules and media queries, without embedding the
    // application's other styles, assets, fonts or any third-party stylesheets.
    function recapCSS(doc) {
        function collect(rules) {
            let out='';
            for (const rule of rules) {
                if (rule.selectorText) {
                    if (/\.(war-recap|wr-|cmp|bb\b|bb-|bg-chart|bt-|bf-kind|bm\b|bm-|bench-head|summary-profile-note|team-dot)/.test(rule.selectorText)) out+=rule.cssText+'\n';
                } else if (rule.cssRules && /^@(media|container)\b/.test(rule.cssText)) {
                    const inner=collect(rule.cssRules);
                    if (inner) out+=rule.cssText.split('{',1)[0]+'{'+inner+'}\n';
                }
            }
            return out;
        }
        const sheet=Array.from(doc.styleSheets).find(s=>s.href && /\/css\/styles\.css(?:\?|$)/.test(s.href));
        try { return sheet ? collect(sheet.cssRules) : ''; }
        catch (_) { return ''; } // Some file:// browsers deny access to linked sheets.
    }

    const layout=`
        *{box-sizing:border-box}
        body{max-width:1280px;padding:clamp(12px,3vw,36px);margin:auto;background:#18211e;color:#f3ecdc;font:15px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}
        body>header{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap;justify-content:space-between;border-bottom:1px solid #536259;padding:0 0 14px;color:#b9c9bf;font-size:13px}
        body>header strong{color:#efcc8d;letter-spacing:2px;text-transform:uppercase}
        .war-recap h3{margin:5px 0 14px}
        .wr-pick .wr-choice::after{display:none}
        .wr-pick label:hover .wr-choice{outline:0}
        .wr-turn{display:inline-block;color:#efd29a;white-space:nowrap;margin:2px 6px 2px 0}
        .wr-scroll{overflow:auto}
        .wr-scope{font-weight:600;display:inline-block;padding:4px 12px;color:#b7e5cd;background:#263f35;border-radius:4px;margin:6px 0 12px}
        .wr-tooltip{position:fixed;max-width:min(355px,90vw);background:#101b19;color:#fff4db;padding:12px;z-index:10;pointer-events:none}
        main > .bb,main > .wr-metrics{margin-top:10px;font-size:13px;overflow-x:auto}
        @media(max-width:900px){.bb-round-axis{flex-wrap:wrap;justify-content:flex-start;gap:0 8px}.bb-fig .bb-col{white-space:normal}}
        @media screen and (max-width:700px){main > .bb > *{min-width:800px}}
        .bb-head span.team-dot{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;flex:none}
        .bt-strip i,.wr-metrics .bm-cell{cursor:default}
        .wr-metrics .bm th[scope="row"]{width:150px}
        .wr-metrics .bm :is(th,td){min-width:120px}
        footer{border-top:1px solid #536259;margin:12px 0;padding-top:12px;color:#b9c9bf;font-size:13px}
        @media screen{[data-wr-away]{display:none!important}}
        @media print{
            body{max-width:none;padding:0}
            body,body *:not(.cmp u,.cmp s,.cmp-dot,.cmp-logo){background:white!important;color:#111!important;box-shadow:none!important;text-decoration:none!important}
            .wr-axis,.wr-pressure article,.wr-highlights,.bb-row,tr{break-inside:avoid}
            .wr-scroll,main > .bb{overflow:visible}
            .wr-scroll table,.wr-scroll table :is(th,td){min-width:0!important;font-size:10px}
            .cmp *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
            .cmp-chart{break-inside:avoid;border:1px solid #bbb}
            .cmp s,.cmp s::before,.cmp s::after{background:#111!important}
            .wr-tooltip{display:none}
            .wr-pick{position:static}
        }`;

    // Rebuild from a small set of display elements. In particular do not
    // serialize data-models, replay coordinates, event handlers or native selects.
    const tags=new Set('section div p small h3 h4 strong label span b i em u article time ol li details summary table thead tbody tr th td meter br s figure figcaption'.split(' '));
    const svgTags=new Set('svg g path circle line rect polygon polyline'.split(' '));
    const htmlAttrs=['class','scope','open','min','max','value','tabindex','aria-description','aria-hidden','role','title','data-wr-help'];
    const svgAttrs=['class','viewBox','preserveAspectRatio','aria-hidden','width','height','d','fill','stroke','stroke-width','stroke-dasharray','stroke-linejoin','stroke-linecap','vector-effect','cx','cy','r','x','y','x1','y1','x2','y2','points','rx','ry'];
    const safeColor=/^(?:#[0-9a-f]{3,8}|rgba?\(\s*[\d.\s,%\/]+\))$/i;
    const safeLen=/^[\d.]+(?:%|px)$/;
    function copySafeStyles(source, el) {
        const s=source.style;
        if (!s) return;
        if (typeof s.getPropertyValue==='function') {
            const n=s.getPropertyValue('--n').trim();
            if (/^\d+$/.test(n)) el.style.setProperty('--n',n);
            const civ=s.getPropertyValue('--civ').trim();
            if (safeColor.test(civ)) el.style.setProperty('--civ',civ);
            const w=s.getPropertyValue('--w').trim();
            if (safeLen.test(w)) el.style.setProperty('--w',w);
        }
        for (const prop of ['width','height','left','bottom']) {
            if (safeLen.test(s[prop])) el.style[prop]=s[prop];
        }
        if (safeColor.test(s.backgroundColor)) el.style.backgroundColor=s.backgroundColor;
        else if (safeColor.test(s.background)) el.style.background=s.background;
        if (safeColor.test(s.color)) el.style.color=s.color;
    }
    // A logo is written into the file once, as the background of a class of its own.
    let logos=[];
    function logo(source, doc) {
        const src=root.ModelLogos?.behind(source.getAttribute('src'));
        if (!src) return null;
        if (!logos.includes(src)) logos.push(src);
        const el=doc.createElement('i'), px=parseInt(source.getAttribute('width'),10) || 22;
        el.className='cmp-logo wr-logo-'+logos.indexOf(src);
        el.style.width=el.style.height=px+'px';
        return el;
    }
    function snapshot(source, doc, turn) {
        if (source.nodeType===3) return doc.createTextNode(source.data);
        if (source.nodeType!==1 || source.matches('.wr-save,.wr-levels,.wr-costs,select')) return null;
        if (source.matches('img.model-logo')) return logo(source,doc);
        // A sign that stands alone, a people in the Civs row, carries its name. The pictures
        // are not in the file, so the name is written out.
        if (source.matches('.res-ink') && source.getAttribute('role')==='img' && source.getAttribute('title'))
            return doc.createTextNode(source.getAttribute('title'));
        if (source.matches('button[data-turn]')) {
            const ref=doc.createElement('span');
            ref.className='wr-turn';
            ref.textContent=source.closest('.wr-pressure') ? turn+' '+source.dataset.turn : source.textContent;
            return ref;
        }
        const isSvg=svgTags.has(source.localName);
        if (!isSvg && !tags.has(source.localName)) return null;
        const el=isSvg && doc.createElementNS
            ? doc.createElementNS('http://www.w3.org/2000/svg',source.localName)
            : doc.createElement(source.localName);
        for (const attr of (isSvg ? svgAttrs : htmlAttrs)) {
            if (source.hasAttribute(attr)) el.setAttribute(attr,source.getAttribute(attr));
        }
        copySafeStyles(source,el);
        for (const node of source.childNodes) {
            const child=snapshot(node,doc,turn);
            if (child) el.append(child);
        }
        return el;
    }

    function snapshotMetrics(section, doc, turn, extraHtml) {
        const board=section.closest('.bf-body');
        const bb=board?.querySelector('.bb');
        if (bb) {
            const snapped=snapshot(bb,doc,turn);
            return snapped ? snapped.outerHTML : '';
        }
        if (extraHtml) {
            const tmp=doc.createElement('div');
            tmp.innerHTML=extraHtml;
            const extraBb=tmp.querySelector('.bb');
            if (extraBb) {
                const snapped=snapshot(extraBb,doc,turn);
                return snapped ? snapped.outerHTML : '';
            }
        }
        const sum=section.closest('#summaryProfile');
        if (!sum) return '';
        const parts=Array.from(sum.querySelectorAll(':scope > :is(.bench-head,.bm,.summary-profile-note)'));
        if (!parts.length) return '';
        const wrap=doc.createElement('div');
        wrap.className='wr-metrics';
        for (const node of parts) {
            const snapped=snapshot(node,doc,turn);
            if (snapped) wrap.append(snapped);
        }
        return wrap.childNodes.length ? wrap.outerHTML : '';
    }

    function report(section, {lang, turn, pressure, installHelp, installViews, metricsHtml: extraMetricsHtml, tag}) {
        const doc=section.ownerDocument, locale=language(lang);
        const duel=section.querySelector('.wr-duel');
        const series=duel.dataset.series==='1';
        const context=section.querySelector('.wr-download').dataset.context;
        const level=duel.querySelector('.wr-levels [aria-pressed=true]');
        logos=[];
        const copy=snapshot(section,doc,turn);
        const metricsHtml=snapshotMetrics(section,doc,turn,extraMetricsHtml);
        const timing=copy.querySelector('.wr-timing');
        if (timing) timing.id='upgrade-timing';
        const retries=copy.querySelector('.wr-retries');
        if (retries) retries.id='order-retries';
        const note=copy.querySelector('.wr-pressure p');
        if (note) note.textContent=pressure;
        if (level) {
            const scope=doc.createElement('div');
            scope.className='wr-scope';
            scope.textContent=level.textContent;
            copy.querySelector('.wr-duel').prepend(scope);
        }
        const title=Array.from(copy.querySelectorAll('.wr-choice'),el=>el.textContent).join(' ↔ ');
        const token=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
        const pics=logos.map((src,i)=>'.wr-logo-'+i+'{background-image:url("'+src+'")}').join('');
        const css=recapCSS(doc).replace(/<\/style/gi,'<\\/style');
        const html='<!doctype html><html lang="'+locale+'"><head><meta charset="utf-8">'+
            '<meta name="viewport" content="width=device-width,initial-scale=1">'+
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; style-src \'unsafe-inline\'; '+(pics?'img-src data:; ':'')+'script-src \'nonce-'+token+'\'">'+
            '<title>'+esc(title)+' · When Agents Rule</title><style>'+css+layout+pics+'</style></head>'+
            '<body><header><strong>When Agents Rule</strong><span>'+esc(context)+'</span></header><main>'+copy.outerHTML+metricsHtml+
            '</main><footer>'+text[locale][1]+(series?'':' '+text[locale][2])+'</footer>'+
            '<script nonce="'+token+'">('+installHelp.toString()+')(document);'+
            '('+installViews.toString()+')(document.querySelector(".war-recap"),document.documentElement.lang);<\/script></body></html>';
        const filename='war-'+(series?'series':'match')+'-'+title.replace(/[^\p{L}\p{N}._-]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,110)+(tag?'-'+tag:'')+'.html';
        return {html,filename};
    }

    function save(section, options) {
        const doc=section.ownerDocument, status=section.querySelector('.wr-save [role=alert]');
        status.textContent='';
        try {
            const {html,filename}=report(section,options);
            const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
            const link=doc.createElement('a');
            link.download=filename;
            link.href=url;
            doc.body.append(link);
            try { link.click(); }
            finally { link.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000); }
        } catch (error) {
            status.textContent=text[language(options.lang)][3];
            console.error(error);
        }
    }

    const api={button, report, save};
    if (typeof module!=='undefined' && module.exports) module.exports=api;
    else root.WarRecapReport=api;
})(typeof globalThis==='undefined'?window:globalThis);
