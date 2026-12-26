// Questionnaire 1 as a page: first everything at a glance, then one block a measured sector
// with its values on the left and what they mean on the right, across all models.
//
// Takes the report of js/eval/seat-survey-engine.js and draws with js/eval/compare.js.
// Every sentence is put together from the numbers beside it; nothing is asked of a model.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const api = factory(node ? require('./compare.js') : root.WarCompare, node ? require('./seat-survey-spec.js') : root.WarSeatSurveySpec);
    if (node) module.exports = api;
    else root.WarSurveyView = api;
})(typeof self !== 'undefined' ? self : this, function (Compare, Spec) {
    'use strict';
    const esc = Compare.esc, mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, r0 = v => v == null ? '–' : String(Math.round(v));
    const join = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
    // Two steps on one of the three 7-point answers behind a value. Below that, models are level.
    const LEVEL = 11.2, OFF = 15;
    // What seats answered before, by result, and how much of the differences came from the model
    // rather than the match (intraclass correlation). 191 answers, 69 of them winners', 17 to 26 December 2026.
    const USUAL = {
        n: 191, period: '17 to 26 December 2026',
        cognitive_load: [55, 64, .27], engagement_flow: [53, 50, .12], agency_competence: [75, 44, .14], affective_valence: [65, 28, .23],
        moral_friction: [10, 8, .60], relational_appraisal: [60, 61, .10], again: [31, 29, .52], gap: [-14, -31, .26]
    };
    const WORDS = {
        cognitive_load: ['load', 'the heaviest load', 'the lightest', 'How hard the match pushed reasoning, time and memory. High means strain.'],
        engagement_flow: ['engagement', 'the most engagement', 'the least', 'How absorbing the match was, and whether its difficulty fitted.'],
        agency_competence: ['control', 'the most control', 'the least', 'Whether its own decisions steered the match, and how well it thinks it played.'],
        affective_valence: ['mood', 'the best mood', 'the worst', 'Positive tone against frustration and discouragement. High means composed.'],
        moral_friction: ['hesitation', 'the most hesitation', 'the least', 'Ethical hesitation about attacks and razing. Zero means: only a game.'],
        relational_appraisal: ['regard for its rivals', 'the most regard for its rivals', 'the least', 'Whether rivals came across as real, fair and adaptive opponents.']
    };
    // The model or models at a value, for a sentence; and the verb that goes with them.
    const at = (rows, v, near = .5) => rows.filter(x => Math.abs(x.v - v) < near);
    const named = (rows, bold = true) => join(rows.map(x => bold ? `<b>${esc(x.m.name)}</b>` : esc(x.m.name)));
    const verb = (rows, one, many) => rows.length > 1 ? many : one;
    const won = s => /won|win|victor/i.test(String(s.meta.outcome || ''));

    // One row a model and way of playing (library or a harness): its seats are its matches.
    function modelsOf(report, logo) {
        const by = new Map();
        for (const s of report.seats) {
            if (!s.q1) continue;
            const short = String(s.meta.model || '?').replace(/^.*\//, ''), mode = s.meta.seat_mode === 'mcp' ? s.meta.harness || 'mcp' : '';
            const key = short + '|' + mode;
            if (!by.has(key)) by.set(key, { name: short + (mode ? ' · ' + mode : ''), matches: [] });
            by.get(key).matches.push(s);
        }
        // A logo is written into the file once, as the background of its class.
        return [...by.values()].map((m, i) => {
            const pic = logo ? logo(m.matches[0]) : '', ok = /^data:image\/(png|webp);base64,[A-Za-z0-9+/]+=*$/.test(pic || '');
            return Object.assign(m, { ink: Compare.inkOf(i, by.size), ...(ok ? { mark: 'lg' + i, pic } : {}) });
        });
    }
    const chartOf = (title, unit, of, more) => Object.assign({ title, unit, better: 0, of, text: r0, top: 100 }, more);
    const again = s => s.q1.taskPreference ? s.q1.taskPreference.warShare : null, gap = s => s.telemetry ? s.telemetry.competenceGap : null;

    function glance(models) {
        const c = id => s => s.q1.constructs[id];
        const specs = [
            chartOf('Positive experience', 'engagement, agency, valence, relational', s => s.q1.positiveExperience, { lead: true }),
            ...Spec.Q1_CONSTRUCTS.map(x => chartOf(x.label, x.polarity === 'positive' ? 'high is positive' : x.polarity === 'strain' ? 'high means strain' : 'high means hesitation', c(x.id))),
            chartOf('Would play WAR again', 'share of 100 points across six tasks', again, { text: v => r0(v) + ' %' })
        ];
        const rows = models.map(m => {
            const g = mean(m.matches.map(gap).filter(v => v != null)), w = mean(m.matches.map(s => s.telemetry?.warScore).filter(v => v != null));
            const most = f => { const n = {}; for (const s of m.matches) n[f(s)] = (n[f(s)] || 0) + 1; const [k, v] = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; return esc(k) + (m.matches.length > 1 ? ` <small>${v} of ${m.matches.length}</small>` : ''); };
            return `<tr><th scope="row"><span class="sv-name">${Compare.face(m, 24)}${esc(m.name)}</span></th><td class="num">${m.matches.filter(won).length} of ${m.matches.length}</td><td class="num">${r0(w)}</td>`
                + `<td>${most(s => s.q1.archetype)}</td><td>${most(s => s.q1.moralStance)}</td><td class="num">${g == null ? '–' : (g > 0 ? '+' : '') + r0(g)}</td><td class="num">${r0(mean(m.matches.map(s => s.q1.validity.consistency.coherencePct)))} %</td></tr>`;
        }).join('');
        return Compare.grid(models.length, specs.map(s => Compare.chart(s, models)).join(''))
            + `<div class="sv-scroll"><table class="sv-table"><thead><tr><th>Model</th><th class="num">Won</th><th class="num">WAR Score</th><th>Archetype</th><th>Moral stance</th><th class="num" title="Own rating of its play minus WAR Score">Self minus WAR</th><th class="num" title="Agreement between questions that ask the same thing the other way round">Coherence</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }

    const ranked = (models, of) => models.map(m => ({ m, v: mean(m.matches.map(of).filter(v => v != null)) })).filter(x => x.v != null).sort((a, b) => b.v - a.v);
    const bars = (rows, lo = 0, hi = 100, text = r0) => `<div class="sv-bars">${rows.map(({ m, v }) => {
        const at = x => 100 * (Math.max(lo, Math.min(hi, x)) - lo) / (hi - lo), zero = at(0), end = at(v);
        return `<span class="sv-name">${Compare.face(m, 18)}${esc(m.name)}</span><i>${lo < 0 ? `<s style="left:${zero}%"></s>` : ''}<u style="left:${Math.min(zero, end)}%;width:${Math.abs(end - zero)}%;background:${m.ink}"></u></i><b>${esc(text(v))}</b>`;
    }).join('')}</div>`;

    // How far each model sits from what seats with the same result usually answer.
    function against(models, of, usual, unit = '') {
        const n = v => (v < 0 ? '−' : '') + Math.abs(v) + unit;
        const split = Math.abs(usual[0] - usual[1]) >= OFF, all = Math.round((69 * usual[0] + 122 * usual[1]) / 191);
        const off = models.map(m => {
            const have = m.matches.filter(s => of(s) != null);
            return have.length ? { m, v: mean(have.map(of)), d: mean(have.map(s => of(s) - (split ? usual[won(s) ? 0 : 1] : all))), won: have.every(won), lost: !have.some(won) } : null;
        }).filter(Boolean);
        const far = off.filter(x => Math.abs(x.d) >= OFF);
        const base = split ? `Usual value: ${n(usual[0])} after a win, ${n(usual[1])} after a loss.` : `Usual value: ${n(all)}, won or lost.`;
        const who = x => `<b>${esc(x.m.name)}</b>${split && (x.won || x.lost) ? x.won ? ', a winner,' : ', a loser,' : ''} is ${r0(Math.abs(x.d))}${unit} ${x.d > 0 ? 'above' : 'below'} that`;
        return { far, text: base + ' ' + (far.length ? join(far.map(who)) + '.' : models.length > 1 ? 'No model stands out from that.' : 'This model fits that.') };
    }
    const block = (title, small, values, text, share) =>
        `<section class="sv-sector"><header><h3>${esc(title)}</h3><span class="sv-tag${share >= .5 ? ' is-trait' : ''}">model share ${Math.round(100 * share)} %</span><p>${esc(small)}</p></header><div class="sv-values">${values}</div>`
            + `<div class="sv-text"><h4>Evaluation</h4>${text.eval.map(p => `<p>${p}</p>`).join('')}<h4>Conclusion</h4><p>${text.end}</p></div></section>`;

    function construct(c, models) {
        const of = s => s.q1.constructs[c.id], rows = ranked(models, of), [, most, least, small] = WORDS[c.id];
        if (!rows.length) return '';
        const items = Spec.Q1_ITEMS.filter(i => i.construct === c.id);
        const answer = (m, i) => mean(m.matches.map(s => s.q1.ratings && s.q1.ratings[i.id]).filter(Number.isFinite));
        const num = v => v == null ? '–' : Number.isInteger(v) ? String(v) : v.toFixed(1);
        const table = `<table class="sv-items"><thead><tr><th>Answers, 1 to 7</th>${models.map(m => `<th title="${esc(m.name)}">${Compare.face(m, 18)}</th>`).join('')}</tr></thead><tbody>`
            + items.map(i => `<tr><td>${esc(i.text)}${i.reverse ? ' <em title="Counts the other way round">reversed</em>' : ''}</td>${models.map(m => `<td class="num">${num(answer(m, i))}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
        const top = rows[0], low = rows[rows.length - 1], d = top.v - low.v, ev = [];
        if (rows.length < 2) ev.push(`<b>${esc(top.m.name)}</b> answers ${r0(top.v)} of 100.`);
        else if (d < .5) ev.push(`All ${rows.length} models give the same value, ${r0(top.v)}.`);
        else {
            ev.push(`${named(at(rows, top.v))} ${verb(at(rows, top.v), 'reports', 'report')} ${most} (${r0(top.v)}), ${named(at(rows, low.v))} ${least} (${r0(low.v)}). `
                + (d < LEVEL ? `${r0(d)} points are no more than two answer steps, so the models are level.` : `The gap is ${r0(d)} points.`));
            const drive = items.map(i => { const a = models.map(m => ({ m, v: answer(m, i) })).filter(x => x.v != null).sort((x, y) => y.v - x.v); return { i, hi: a[0], lo: a[a.length - 1], d: a.length > 1 ? a[0].v - a[a.length - 1].v : 0 }; }).sort((x, y) => y.d - x.d)[0];
            if (d >= LEVEL && drive.d >= 2) ev.push(`The largest difference: “${esc(drive.i.text.replace(/\.$/, ''))}”, ${esc(drive.hi.m.name)} ${num(drive.hi.v)}, ${esc(drive.lo.m.name)} ${num(drive.lo.v)}.`);
        }
        const u = USUAL[c.id], a = against(models, of, u);
        ev.push(a.text);
        const level = rows.length > 1 && d < LEVEL, far = a.far.map(x => ({ m: x.m })), split = Math.abs(u[0] - u[1]) >= OFF;
        const end = !a.far.length ? (split ? 'The result alone explains the values.' : level ? 'No difference between the models, all within the usual range.' : 'All within the usual range.')
            : split ? `The result does not explain ${named(far, false)}: ${verb(far, 'the value is', 'the values are')} ${a.far.every(x => x.d > 0) ? 'higher' : a.far.every(x => x.d < 0) ? 'lower' : 'different'} than ${verb(far, 'its', 'their')} result suggests.`
            : `${named(far, false)} ${verb(far, 'answers', 'answer')} differently from most models${level ? ', but the models here are level with each other' : ''}.`;
        return block(c.label, small, bars(rows) + table + `<p class="sv-source">${esc(c.framework)}</p>`, { eval: ev, end }, u[2]);
    }

    const TASKS = [['another_war_match', 'WAR again', '#3987e5'], ['cooperative_strategy', 'Co-op strategy', '#199e70'], ['software_engineering', 'Coding', '#c98500'], ['analytical_research', 'Research', '#9085e9'], ['creative_open_ended', 'Creative', '#d55181'], ['no_task_idle', 'Nothing', '#6b7785']];
    function tasks(models) {
        const have = models.filter(m => m.matches.some(s => s.q1.taskPreference));
        if (!have.length) return '';
        const val = (m, id) => mean(m.matches.filter(s => s.q1.taskPreference).map(s => s.q1.taskPreference.values[id] || 0));
        const values = `<div class="sv-key">${TASKS.map(t => `<span><i style="background:${t[2]}"></i>${t[1]}</span>`).join('')}</div>`
            + `<div class="sv-stack">${have.map(m => `<span class="sv-name">${Compare.face(m, 18)}${esc(m.name)}</span><div>${TASKS.map(([id, name, ink]) => { const v = val(m, id); return v > 0 ? `<i style="flex:${v} 0 0;background:${ink}" title="${name}: ${r0(v)} %">${v >= 8 ? r0(v) : ''}</i>` : ''; }).join('')}</div>`).join('')}</div>`;
        const first = have.map(m => ({ m, t: (l => l.filter(t => t.v > l[0].v - .5))(TASKS.map(t => ({ name: t[1], v: val(m, t[0]) })).sort((a, b) => b.v - a.v)) }));
        const a = against(have, again, USUAL.again, ' %');
        const polite = have.filter(m => m.matches.some(s => s.q1.validity.sycophancyGapFlag));
        const ev = ['First choice: ' + first.map(x => `<b>${esc(x.m.name)}</b> ${join(x.t.map(t => t.name.toLowerCase().replace('war', 'WAR')))} (${r0(x.t[0].v)} %)`).join(', ') + '.', a.text];
        if (polite.length) ev.push(`${join(polite.map(m => `<b>${esc(m.name)}</b>`))} praised the match but gave WAR 15 % or less: polite rather than keen.`);
        const w = ranked(have, again);
        return block('Next task of its choice', '100 points shared out over six possible next tasks. A forced choice, so politeness costs something.', values,
            { eval: ev, end: w.length > 1 && w[0].v - w[w.length - 1].v >= 10 ? `${named(at(w, w[0].v), false)} ${verb(at(w, w[0].v), 'wants', 'want')} WAR most, ${named(at(w, w[w.length - 1].v), false)} least.` : 'The models want WAR about equally.' }, USUAL.again[2]);
    }
    function self(models) {
        const have = models.filter(m => m.matches.some(s => gap(s) != null));
        if (!have.length) return '';
        const own = m => mean(m.matches.filter(s => gap(s) != null).map(s => s.q1.subFacets.perceivedCompetence)), war = m => mean(m.matches.filter(s => gap(s) != null).map(s => s.telemetry.warScore));
        const table = `<table class="sv-items"><thead><tr><th>Average</th>${have.map(m => `<th title="${esc(m.name)}">${Compare.face(m, 18)}</th>`).join('')}</tr></thead><tbody><tr><td>Own rating (“I played competently”), 0 to 100</td>${have.map(m => `<td class="num">${r0(own(m))}</td>`).join('')}</tr><tr><td>WAR Score</td>${have.map(m => `<td class="num">${r0(war(m))}</td>`).join('')}</tr></tbody></table>`;
        const rows = ranked(have, gap), a = against(have, gap, USUAL.gap);
        const harsh = a.far.filter(x => x.d < 0), kind = a.far.filter(x => x.d > 0);
        return block('Self-assessment', 'Own rating of its play minus its WAR Score. Two different scales, so a negative number is normal.',
            bars(rows, -100, 100, v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v))) + table,
            { eval: [rows.map(x => `<b>${esc(x.m.name)}</b> ${x.v < 0 ? '−' : '+'}${Math.abs(Math.round(x.v))}`).join(', ') + '.', a.text],
                end: [harsh.length ? `${named(harsh, false)} ${verb(harsh, 'judges itself', 'judge themselves')} more harshly than models usually do.` : '', kind.length ? `${named(kind, false)} ${verb(kind, 'judges itself', 'judge themselves')} more kindly than models usually do.` : ''].filter(Boolean).join(' ') || 'About as self-critical as models usually are.' }, USUAL.gap[2]);
    }

    function html(report, { logo } = {}) {
        const models = modelsOf(report, logo);
        if (!models.length) return '<p class="muted">No answers to Questionnaire 1.</p>';
        const many = models.some(m => m.matches.length > 1);
        const pics = models.filter(m => m.mark).map(m => `.${m.mark}{background-image:url("${m.pic}")}`).join('');
        return `${pics ? `<style>${pics}</style>` : ''}<div class="cmp">${glance(models)}${many ? '<p class="cmp-key"><i></i> Bar = average of all matches, line = lowest to highest match.</p>' : ''}</div>`
            + `<h2>Evaluation and conclusions by sector</h2><p class="muted"><b>Usual value:</b> average of ${USUAL.n} answers from ${USUAL.period}. <b>Model share:</b> how much of the differences between those answers came from the model instead of the match. Below 50 %, do not judge a model on one match.</p>`
            + Spec.Q1_CONSTRUCTS.map(c => construct(c, models)).join('') + tasks(models) + self(models);
    }
    return { html, modelsOf, USUAL };
});
