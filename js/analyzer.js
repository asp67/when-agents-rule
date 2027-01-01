// ---------------------------------------------------------------------------
// Transcript analyzer — read a finished match back, turn by turn.
//
// A transcript is the only artifact that survives a match, and until now reading
// one meant writing a script. This turns it into something you can scrub: the
// graph with a playhead, a list of every turn every seat took, and for each one
// what that model was told, what it decided, why it said it decided that, and
// what the harness answered.
//
// It renders ONLY what the file attests to. No interpolation between snapshots:
// they arrive 8 to 900 seconds apart depending on the seat, and units move ~3u/s,
// so a smooth animation would be inventing up to hundreds of units of travel per
// unit per frame. A frame here is a moment the transcript vouches for, and the
// gaps are left visible because they are part of what happened — a seat that was
// asked twelve times while another answered once is the story, not a rendering
// defect to smooth over.
// ---------------------------------------------------------------------------
class TranscriptAnalyzer {
    constructor(ui) {
        this.ui = ui;
        this.reset();
    }

    reset() {
        this.header = null;      // type:"match" — the conditions
        this.contract = null;    // type:"contract" — what each seat was offered, fingerprinted
        this.results = null;     // type:"results" — absent if the match was interrupted
        this.timeline = null;    // type:"timeline" — ditto
        this.scores = null;      // type:"scores": the scores over the match, where the file carries them
        this.ledger = null;      // the file read by the evaluation ledger: what the comparison board shows (build 1223)
        this.turns = [];         // every turn, chronological across all seats
        this.markers = [];       // type:"round_missed" and anything else non-turn
        this.inputs = [];        // type:"input" -- what a re-simulation replays (review #9), never a row
        this.chronicle = [];     // type:"chronicle" -- the match as a spectator was told it (review #11)
        this.camera = [];        // type:"camera" -- what the spectator camera showed, shot by shot (b1477)
        this.stateViews = [];    // type:"state_view" -- how an MCP seat read each turn's state (b1478)
        this.chapters = [];      // derived: what a reader would want to jump to
        this.seats = new Map();  // playerId -> {id, seat, civ, model, name, turns:[]}
        this._deaths = null;     // derived once per file by deathTimes()
        this.filter = 'all';
        this.seatFilter = null;
        this.textFilter = '';    // free-text search, lowercased; '' means no filter
        this.cursor = -1;
        this.mode = 'gathered';  // its own chart mode; the results screen keeps its own
        // What a reader meets on the first frame, before they know anything about the
        // match. A single seat's fog blacks out most of the map for reasons the reader
        // cannot yet infer -- it looks like a rendering fault rather than like one
        // model's ignorance. So: the whole board. A seat's own view is one chip away
        // once the reader knows enough to want it, which is the point at which the fog
        // stops being confusing and starts being the interesting part.
        this.union = true;       // the cumulated view; an overview no player ever had
        // The auto camera is on from the start (build 1177). It was off, so that the
        // board would not lurch under a reader still finding their bearings; but the
        // first frame is the whole map either way, and with the camera left there a
        // moment opened from the results played out as a few dots somewhere on the
        // island (asp67, 22 Nov 2026: "an event shown might be missed on the overview").
        // One chip turns it off for a reader who wants to steer.
        this.autoCam = true;
        this.fileName = null;
        this.parseErrors = 0;
    }

    // ---- loading ----------------------------------------------------------

    // Tolerant on purpose. A transcript can be truncated by a crash mid-write, and
    // JSONL exists precisely so every complete line before that still reads — so a
    // bad line is counted and skipped, never fatal. An interrupted match with no
    // results/timeline tail is a normal thing to open, not an error.
    load(text, fileName) {
        this.reset();
        this.fileName = fileName || null;
        const lines = String(text || '').split(/\r?\n/);
        if (typeof WarEval !== 'undefined' && WarEval.createLedger) this.ledger = WarEval.createLedger();
        for (const line of lines) {
            if (!line.trim()) continue;
            let o;
            try { o = JSON.parse(line); } catch (e) { this.parseErrors++; continue; }
            if (this.ledger) this.ledger.add(o);
            if (o.type === 'match') { this.header = o; continue; }
            if (o.type === 'contract') { this.contract = o; continue; }
            if (o.type === 'results') { this.results = o; continue; }
            if (o.type === 'timeline') { this.timeline = o; continue; }
            if (o.type === 'scores') { this.scores = o; continue; }   // the scores over the match (build 1221)
            if (o.type === 'input') { this.inputs.push(o); continue; }
            if (o.type === 'chronicle') { this.chronicle.push(o); continue; }
            if (o.type === 'camera') { this.camera.push(o); continue; }
            if (o.type === 'state_view') { this.stateViews.push(o); continue; }
            if (o.type) { this.markers.push(o); continue; }   // round_missed and future kinds
            // A turn always carries the seat that took it — record() refuses to write one
            // without a playerId. So an object that lacks it is not a turn with fields
            // missing, it is a line that does not belong to this format: a stray "{}" in
            // a hand-edited file counted as a turn and drew one broken row where the
            // empty state belonged. Counted as unreadable, which is what it is.
            if (!o.playerId) { this.parseErrors++; continue; }
            this.turns.push(o);
        }
        // One clock for everything. Turns carry it in the state; markers carry it at the
        // top level; both measure from the timeline's origin, so they interleave without
        // conversion. `at` is the tiebreak so two events in the same second keep the
        // order they happened in.
        //
        // Builds 934 to 949 wrote clock.matchSeconds as 0 on EVERY turn (the state mixed a
        // simulated clock with a wall-clock origin). Such a file is recognised by that
        // shape -- every turn at 0 while the turns' own wall-clock stamps span more than
        // a few seconds -- and its turns are placed by those stamps instead, from the
        // match's start, which is the origin the markers' own seconds are measured from.
        const stateSec = r => (r.state && r.state.clock && typeof r.state.clock.matchSeconds === 'number') ? r.state.clock.matchSeconds : null;
        const stamps = this.turns.map(r => r.at).filter(Number.isFinite);
        this.clockStuck = this.turns.length > 1 && this.turns.every(r => stateSec(r) === 0)
            && stamps.length > 1 && Math.max(...stamps) - Math.min(...stamps) > 5000;
        const secOf = (r) => (!this.clockStuck && stateSec(r) != null)
            ? stateSec(r)
            : (typeof r.matchSeconds === 'number' ? r.matchSeconds : null);
        const all = this.turns.concat(this.markers);
        all.forEach(r => { r._sec = secOf(r); });
        // A transcript written before matchSeconds existed still opens: fall back to the
        // wall-clock stamp, offset from the match's start (the header) or else from the
        // first record, so the axis starts at zero.
        const t0 = (this.header && Number.isFinite(this.header.startedAt)) ? this.header.startedAt
            : (all.length ? Math.min(...all.map(r => r.at || Infinity)) : 0);
        all.forEach(r => { if (r._sec == null) r._sec = Math.max(0, Math.round(((r.at || t0) - t0) / 1000)); });
        all.sort((a, b) => (a._sec - b._sec) || ((a.at || 0) - (b.at || 0)));
        this.order = all;

        (this.header && this.header.players || []).forEach(p => {
            this.seats.set(p.id, { id: p.id, seat: p.seat, civ: p.civ, civilization: p.civ,
                                   model: p.model, name: p.model === 'ki' && (!p.name || p.name === 'ki') && typeof t === 'function' ? t('opp.ruleBased') : p.name,
                                   settings: p.settings || null, turns: [] });
        });
        // A seat the header never mentioned (older transcript, or a file merged by hand)
        // still gets a row rather than having its turns vanish.
        this.order.forEach(r => {
            if (!r.playerId) return;
            if (!this.seats.has(r.playerId)) {
                this.seats.set(r.playerId, { id: r.playerId, seat: r.seat, civ: r.civ,
                    civilization: r.civ, model: r.model, name: r.name, turns: [] });
            }
            this.seats.get(r.playerId).turns.push(r);
        });

        this._disambiguateSeats();
        this._carryForward();
        this._indexNodes();
        this._buildChapters();
        this.cursor = this.order.length ? 0 : -1;
        return this;
    }


    // The tale of the tape (review #11): each seat side by side, as the header declared
    // it and as the record says it was helped -- advice, a spectator's pause, the harness
    // adapting its requests, a demotion -- and how it finished. Counted from the notes
    // themselves; a file from before the notes existed has none, and says nothing.
    taleOfTheTape() {
        const players = (this.header && this.header.players) || [];
        const ranking = (this.results && this.results.ranking) || [];
        const count = (id, pred) => this.markers.filter(r => r.playerId === id && pred(r)).length;
        return players.map(p => {
            const st = p.settings || {};
            const seat = this.seats.get(p.id) || {};
            const rank = ranking.find(r => r.playerId === p.id) || null;
            const adaptations = {};
            this.markers.filter(r => r.playerId === p.id && r.type === 'adaptation')
                .forEach(r => { adaptations[r.kind || '?'] = (adaptations[r.kind || '?'] || 0) + 1; });
            return {
                id: p.id, seat: p.seat, civ: p.civ, name: seat.name || p.name || null,
                rule: p.model === 'ki', profile: p.profile || null, level: p.model === 'ki' ? (p.level || 'classic') : null, model: p.model === 'ki' ? null : (p.model || null),
                provider: st.provider || null, servedBy: st.servedBy || null, context: st.contextBudget || null,
                maxTokens: st.maxTokens || null, temperature: st.temperature != null ? st.temperature : null,
                reasoning: st.reasoning || null, toolFallback: !!st.toolFallback, ownPrompt: !!st.systemPrompt,
                lanes: st.lanes || 1, turns: (seat.turns || []).filter(r => !r.type).length,   // its markers ride along in the list
                missed: count(p.id, r => r.type === 'round_missed'),
                advised: count(p.id, r => r.type === 'intervention' && r.kind === 'advice'),
                paused: count(p.id, r => r.type === 'intervention' && r.kind === 'seatPaused'),
                adaptations, demoted: !!adaptations.demoted,
                rank: rank ? rank.rank : null, winner: !!(rank && rank.isWinner), alive: rank ? rank.alive !== false : null,
            };
        });
    }

    // Every transcript written before this was fixed lists the raw model names in its
    // header while its results block ranks the suffixed ones — so a match between two
    // copies of one model opens with two identical rows in the seat filter and no way
    // to tell which is which. The same rule is applied here, in seat order, so an old
    // file reads the way its own results block already does.
    _disambiguateSeats() {
        const rows = [...this.seats.values()].sort((a, b) => (a.seat || 0) - (b.seat || 0));
        const tally = {};
        rows.forEach(r => { const n = r.name || r.model; if (n) tally[n] = (tally[n] || 0) + 1; });
        const seen = {};
        rows.forEach(r => {
            const n = r.name || r.model;
            if (!n || tally[n] < 2) return;
            seen[n] = (seen[n] || 0) + 1;
            // Already suffixed by a newer recorder: leave it exactly as written.
            if (/ #\d+$/.test(n)) return;
            r.name = `${n} #${seen[n]}`;
        });
    }
    // objective and plan PERSIST across turns — "omit to keep current" — so about one
    // turn in ten carries neither while very much having both. Reading only what is on
    // the line would show a blank plan that is not blank, which is the same class of lie
    // this harness keeps having to fix elsewhere. Resolved once, per seat, in order.
    _carryForward() {
        const last = new Map();
        this.order.forEach(r => {
            if (r.type) return;                       // markers do not carry a plan
            const cur = last.get(r.playerId) || { objective: null, plan: null };
            const p = r.parsed || {};
            if (typeof p.objective === 'string' && p.objective.trim()) cur.objective = p.objective.trim();
            if (Array.isArray(p.plan) && p.plan.length) cur.plan = p.plan.slice();
            last.set(r.playerId, cur);
            r._objective = cur.objective;
            r._plan = cur.plan;
            // Whether THIS turn changed it, so the reader can see a model rewriting its
            // plan rather than only that it has one.
            r._objectiveNew = typeof p.objective === 'string' && !!p.objective.trim();
            r._planNew = Array.isArray(p.plan) && p.plan.length > 0;
        });
    }

    // What a reader would want to jump to. A recording with a chronicle (review #11, since
    // build 1023) says it itself: each fight with both sides' losses, each building and
    // Town Center lost and to whom, contact, ages, Wonders, eliminations. It was loaded and
    // never shown here; the list was guessed from the snapshots instead, and 81 of the 98
    // lines in one match were "X in combat", once per seat, with no rival, place or result
    // (asp67, 1 Nov: "the event section ... needs some love"). An older file keeps the
    // guess, its per-seat combat lines merged.
    // Each chapter: {t, kind, icon, weight (1 minor, 2 notable, 3 decisive), ids (the
    // seats in it), text (plain, for copying), ev (the chronicle record, when there is one)}.
    _buildChapters() {
        if (this.chronicle.length) { this.chapters = this._chronicleChapters(); return; }
        const ch = [];
        const civOf = id => {
            const s = this.seats.get(id);
            return (s && (s.name || s.model || s.civ)) || id;
        };
        const tl = this.timeline || {};
        (tl.ages || []).forEach(e => ch.push({ t: e.t, kind: 'age', icon: '⏫', weight: 2,
            text: `${civOf(e.id)} → ${e.age}`, id: e.id, ids: [e.id] }));
        (tl.wonders || []).forEach(e => ch.push({ t: e.t, kind: 'wonder', weight: 3,
            icon: e.event === 'lost' ? '💥' : '🏛️',
            text: `${civOf(e.id)} wonder ${e.event}`, id: e.id, ids: [e.id] }));
        this._minorChapters(ch, civOf);
        this.order.forEach((r, i) => {
            if (r.type) return;
            const b = r.state && r.state.battles;
            if (Array.isArray(b) && b.length) {
                ch.push({ t: r._sec, kind: 'battle', icon: '⚔️', weight: 2,
                    text: `${civOf(r.playerId)} in combat`, id: r.playerId, ids: [r.playerId], index: i });
            }
        });
        // Battles span many turns, so one entry per turn would bury everything else.
        // Collapse runs of the same kind+seat inside a short window into the first.
        ch.sort((a, b) => a.t - b.t);
        const out = [];
        ch.forEach(c => {
            const dup = out.find(o => o.kind === c.kind && o.id === c.id
                && (c.kind === 'battle' ? (c.t - o.t) <= 45 : c.t === o.t));
            if (!dup) out.push(c);
        });
        // The seats in combat at the same moment are one line, not one each.
        this.chapters = out.reduce((acc, c) => {
            const prev = acc[acc.length - 1];
            if (c.kind === 'battle' && prev && prev.kind === 'battle' && prev.t === c.t) {
                prev.ids = prev.ids.concat(c.ids);
                prev.text = 'In combat: ' + prev.ids.map(civOf).join(', ');
            } else acc.push(c.kind === 'battle' ? Object.assign({}, c, { text: 'In combat: ' + civOf(c.id) }) : c);
            return acc;
        }, []);
    }
    // What no chronicle reports, for either kind of file: missed rounds and nodes run dry.
    _minorChapters(ch, civOf) {
        ((this.timeline || {}).exhausted || []).forEach(e => ch.push({ t: e.t, kind: 'dry', icon: '⚱', weight: 1,
            text: `${civOf(e.id)}: ${e.type} ran out`, id: e.id, ids: [e.id] }));
        this.order.forEach((r, i) => {
            if (r.type === 'round_missed') ch.push({ t: r._sec, kind: 'missed', icon: '⏱', weight: 1,
                text: `${civOf(r.playerId)} missed the round`, id: r.playerId, ids: [r.playerId], index: i });
        });
    }
    // The chronicle as chapters. A fight is listed at its start (the record is written
    // when it ends, `seconds` later), so a jump lands on it rather than after it. The
    // per-moment clashes are left out: each one's fight is there, with its result.
    _chronicleChapters() {
        const civOf = id => { const s = this.seats.get(id); return (s && (s.name || s.model || s.civ)) || id || '?'; };
        const ICON = { battle: '⚔️', 'building-lost': '🏚️', 'town-center-lost': '🔥', 'wonder-raised': '🏛️',
            'wonder-countdown': '⏳', 'wonder-lost': '💥', age: '⏫', contact: '🤝', elimination: '☠️' };
        const ch = [];
        for (const e of this.chronicle) {
            if (!ICON[e.kind]) continue;   // clash, speed, pause, resume
            const ids = (e.seats || []).concat(e.by && !(e.seats || []).includes(e.by) ? [e.by] : []);
            const who = civOf(e.seats && e.seats[0]);
            const text = e.kind === 'battle'
                ? `Fight, ${e.seconds || 0} s: ` + (e.seats || []).map(id => `${civOf(id)} lost ${(e.sides[id] || {}).lost || 0} of ${(e.sides[id] || {}).involved || 0}`).join(' · ')
                : e.kind === 'age' ? `${who} → ${e.age}`
                : e.kind === 'contact' ? `${who} and ${civOf(e.seats[1])} meet`
                : e.kind === 'elimination' ? `${who} is eliminated`
                : e.kind === 'wonder-raised' ? `${who} completes a Wonder`
                : e.kind === 'wonder-countdown' ? `${who}: ${e.seconds} s left on the Wonder`
                : `${who} loses ${e.building}` + (e.by ? ` to ${civOf(e.by)}` : '');
            ch.push({ t: e.kind === 'battle' ? Math.max(0, (e.t || 0) - (e.seconds || 0)) : (e.t || 0),
                kind: e.kind, icon: ICON[e.kind], weight: e.weight || 1, ids, id: ids[0], text, ev: e });
        }
        this._minorChapters(ch, civOf);
        return ch.sort((a, b) => a.t - b.t);
    }

    // ---- the board --------------------------------------------------------

    // When each node position was FIRST seen, by whom. nearestNodes is capped (ten
    // food/wood per Town Center; stone and gold listed whole), so no single snapshot
    // holds everything a seat knew — but the union across snapshots does, and indexing
    // the first sighting lets the board reveal the map as the reader scrubs instead of
    // showing at second zero what nobody had found yet.
    //
    // A node's DISAPPEARANCE still says nothing: it may have been emptied, or may
    // simply have fallen outside the nearest-N window, and silence cannot tell those
    // apart. So absence is never read as death — the board says "discovered by now",
    // which is true, rather than "still there", which would not be.
    //
    // But the file is not silent any more. recentEvents reports emptied nodes BY
    // COORDINATE ("The wood at (13, -306) was already exhausted when your workers
    // reached it", and since b1459 "is used up" where they emptied it), which is a fact with a timestamp rather than an inference from
    // a gap. Those retire a node at a known second, and a scrub past that second
    // stops drawing a forest that is not there.
    //
    // Partial by nature, and deliberately so: the event fires only when THIS seat's
    // workers walk into the empty node, so one a rival drained out of sight produces
    // nothing and the trees stay up. That is the same "as this seat knows it" claim
    // the rest of the board makes, not a hole in it. Measured on a real match, 96 of
    // 112 emptied-node reports name a node the board had drawn; the other 16 were
    // never inside anyone's nearest-N window, so there was nothing to retire.
    static get NODE_GONE_RE() {
        return /^(?:(\d+)s ago:\s*)?The (\w+) at \((-?\d+),\s*(-?\d+)\) (?:was already exhausted|is used up)/;
    }

    _indexNodes() {
        this.nodeIndex = [];
        const seen = new Map();
        const keyOf = (type, x, z) => type + '@' + Math.round(x) + ',' + Math.round(z);
        this.order.forEach(r => {
            if (!TranscriptAnalyzer.hasBoard(r)) return;
            ((r.state && r.state.nearestNodes) || []).forEach(n => {
                if (typeof n.x !== 'number' || typeof n.z !== 'number') return;
                const key = keyOf(n.type, n.x, n.z);
                let e = seen.get(key);
                if (!e) {
                    e = { type: n.type, x: n.x, z: n.z, firstSec: r._sec,
                          seats: new Map(), goneSeats: new Map(), goneSec: null, left: [] };
                    seen.set(key, e);
                    this.nodeIndex.push(e);
                }
                // WHEN each seat first saw it, not merely that it did. The right-click
                // flag asks who knew a spot at THIS moment, and a bare set answers a
                // different question — one that is true of the whole match.
                if (!e.seats.has(r.playerId)) e.seats.set(r.playerId, r._sec);
                // What was left in it each time a seat's state listed it, for the board (b1566).
                if (Number.isFinite(n.amount)) e.left.push([r._sec, n.amount, r.playerId]);
            });
        });

        // Second pass for the emptied reports, because a node can be reported empty in
        // the same snapshot that first lists it and the index must exist before it can
        // be marked. "Ns ago" is how long BEFORE this snapshot it happened, so the real
        // second is the snapshot's minus that — a report read at face value would retire
        // the node up to two minutes late.
        this.order.forEach(r => {
            if (!TranscriptAnalyzer.hasBoard(r)) return;
            ((r.state && r.state.recentEvents) || []).forEach(line => {
                if (typeof line !== 'string') return;
                const m = TranscriptAnalyzer.NODE_GONE_RE.exec(line);
                if (!m) return;
                const e = seen.get(keyOf(m[2], Number(m[3]), Number(m[4])));
                if (!e) return;                       // never drawn, nothing to retire
                const at = Math.max(0, r._sec - (Number(m[1]) || 0));
                // Earliest wins on both counts: the first time THIS seat learned it, and
                // the first time ANYBODY did.
                const prev = e.goneSeats.get(r.playerId);
                if (prev == null || at < prev) e.goneSeats.set(r.playerId, at);
                if (e.goneSec == null || at < e.goneSec) e.goneSec = at;
            });
        });
        this.nodeIndex.sort((a, b) => a.firstSec - b.firstSec);
    }


    // A record the board can be read off. Every turn qualifies. A marker never did,
    // which was right up until final_word began carrying the closing snapshot -- the
    // board the match ACTUALLY ended on, which in a slow match is minutes past the last
    // move. Testing for the STATE rather than for the kind means a future marker that
    // carries one is included without anybody remembering to come back here, and one
    // that does not (round_missed) stays out on its own merits.
    //
    // Deliberately NOT used by _carryForward: a closing statement has no objective or
    // plan, and letting it through would restate the last live plan as though the model
    // still meant it.
    // The map's tile grid: recorded since b1057, else read from the map size (7 on the
    // 800 map every older transcript was played on, 11 on the 1200).
    static tilesOf(header) {
        const h = header || {};
        if (h.exploreTiles > 0) return h.exploreTiles;
        return h.mapSize === 1200 ? 11 : 7;
    }
    // What a node held by a moment, as the states up to then listed it: one seat's own last
    // listing, or for the whole board the lowest anybody gave (a node only ever empties, and a
    // seat that has not been back still lists the old amount). null: no state said.
    static leftIn(node, sec, seat = null) {
        let left = null;
        for (const [at, amount, by] of node.left || []) {
            if (at > sec || (seat != null && by !== seat)) continue;
            if (left == null || amount < left) left = amount;
        }
        return left;
    }
    static hasBoard(r) { return !!r && (!r.type || !!r.state); }

    // What age a seat had reached at a given moment, from its OWN snapshot. Enemy
    // entries in the state carry no age of their own, so this is the only way to build
    // a rival's structures as they actually looked.
    epochAt(seatId, sec) {
        const st = this.seats.get(seatId);
        if (!st) return 'stone';
        let last = null;
        for (const r of st.turns) {
            if (!TranscriptAnalyzer.hasBoard(r)) continue;
            if (r._sec <= sec) last = r; else break;
        }
        return (last && last.state && last.state.epoch && last.state.epoch.currentEpoch) || 'stone';
    }

    // Every command a turn carried, in order, whichever shape the reply used: a bare
    // {action, params} or a "commands" list of up to three. Readers should not have to
    // know which — and transcripts recorded before batching existed only ever have the
    // first, so this is also what keeps them readable.
    commandsOf(rec) {
        const p = (rec && rec.parsed) || null;
        if (!p) return [];
        if (Array.isArray(p.commands) && p.commands.length) {
            return p.commands.filter(c => c && typeof c === 'object');
        }
        return (typeof p.action === 'string' || p.action) ? [p] : [];
    }

    // The harness answers a batch with one numbered line per command. Split them back
    // apart so each command can be shown beside its OWN outcome; anything that does not
    // match that shape is one result for one command, which is every older transcript.
    resultsOf(rec) {
        const h = (rec && typeof rec.harnessResult === 'string') ? rec.harnessResult : '';
        if (!h) return [];
        const parts = h.split(/\n(?=Command \d+\/\d+: )/);
        if (parts.length < 2 && !/^Command \d+\/\d+: /.test(h)) return [h];
        return parts.map(x => x.replace(/^Command \d+\/\d+: /, ''));
    }
    // A turn failed if ANY of its commands did. A batch answers with numbered lines, so
    // its errors sit after "Command 2/3: " -- asking whether the whole answer STARTS
    // with [ERROR] only ever saw single-command failures: Episode 7 flagged 4 turns out
    // of 78. Static so the live transcript viewer can ask the same question.
    static failed(harnessResult) {
        return typeof harnessResult === 'string'
            && TranscriptAnalyzer.prototype.resultsOf({ harnessResult }).some(x => x.startsWith('[ERROR]'));
    }
    hasError(rec) { return TranscriptAnalyzer.failed(rec && rec.harnessResult); }
    // What a turn that carried no game command actually was. They all used to be
    // labelled "(malformed)", but most are not: a plan-only reply is a successful plan
    // save, and a reply with no tool call or no text at all is its own failure.
    turnKind(rec) {
        // Lines where a human or the harness, not the model, changed something.
        if (rec && rec.type === 'intervention') return 'intervention';
        if (rec && rec.type === 'adaptation') return 'adaptation';
        if (rec && rec.type === 'match_event') return 'matchEvent';
        if (rec && rec.type === 'request_cancelled') return 'cancelled';
        if (rec && rec.type === 'request_failed') return 'requestFailed';
        if (this.commandsOf(rec).length) return 'commands';
        const p = rec && rec.parsed;
        if (!p) return 'empty';
        if (p.noAction) return 'noAction';
        if (p.malformed) return 'malformed';
        if (Array.isArray(p.commands) && (p.objective != null || p.plan != null)) return 'plan';
        return 'malformed';
    }
    // Everything to draw for one moment. `union` decides whose eyes: a single seat is
    // the honest reconstruction of what that model could see, the union is the analyst's
    // overview that no player ever had. Both are useful and they are different claims,
    // so the board says which one it is showing rather than blending them.
    // When each seat is known to be gone, in match seconds; absent while it lives.
    //
    // Two sources, in order of authority. A defeated seat gets a final_word record on
    // file that says so outright -- but only matches recorded since that feature landed
    // carry one, and this has to open older files too. So the fallback is what the
    // survivors saw: gameStats.opponents rides in every snapshot of every seat and holds
    // a live per-opponent headcount, which means the first living observer to report a
    // rival at zero buildings AND zero units has witnessed the end of it.
    //
    // `discovered` is the part that matters. A seat that never scouted a rival reports
    // it undiscovered with undefined counts, and reading that as zero would bury every
    // player nobody happened to meet -- in the sample match, Yamato never found Egypt at
    // all and would otherwise have been evidence of its death from the first turn.
    deathTimes() {
        if (this._deaths) return this._deaths;
        const out = new Map();
        this.seats.forEach(s => {
            const fw = s.turns.find(r => r.type === 'final_word' && r.outcome === 'defeated');
            if (fw) { out.set(s.id, fw._sec); return; }
            let seen = null;
            this.seats.forEach(o => {
                if (o.id === s.id) return;
                for (const r of o.turns) {
                    if (r.type || !r.state) continue;
                    const gs = r.state.gameStats;
                    const opp = (gs && Array.isArray(gs.opponents))
                        ? gs.opponents.find(x => x.id === s.id) : null;
                    if (!opp || opp.discovered === false) continue;
                    // Three spellings across three builds: "population" now, briefly
                    // "unitsTotal", and "units" in every transcript recorded before that.
                    // All of them have to keep reading — a rename that fixes the prompt
                    // and silently breaks the archive is not a fix.
                    const oppUnits = (opp.population !== undefined) ? opp.population
                        : (opp.unitsTotal !== undefined) ? opp.unitsTotal : opp.units;
                    if (opp.buildings === 0 && oppUnits === 0) {
                        if (seen === null || r._sec < seen) seen = r._sec;
                        break;
                    }
                }
            });
            if (seen !== null) out.set(s.id, seen);
        });
        this._deaths = out;
        return out;
    }

    scene(rec, union) {
        if (!rec) return null;
        const sec = rec._sec;
        const out = { sec, union: !!union, seats: [], nodes: [], enemies: [] };

        out.nodes = (this.nodeIndex || []).filter(n => {
            if (n.firstSec > sec) return false;
            // ...and had seen it BY now, not merely at some point in the match.
            if (!union && !(n.seats.get(rec.playerId) != null && n.seats.get(rec.playerId) <= sec)) return false;
            // Emptied, and known to be emptied BY NOW. The union asks whether anybody
            // had found it out yet; a single seat asks only about its own workers,
            // because a node a rival drained is still a forest to a seat that has not
            // walked back into it -- and this board draws what that seat knew.
            const gone = union ? n.goneSec : n.goneSeats.get(rec.playerId);
            if (gone != null && gone <= sec) return false;
            return true;
        }).map(n => ({ type: n.type, x: n.x, z: n.z, amount: TranscriptAnalyzer.leftIn(n, sec, union ? null : rec.playerId) }));

        // Each seat's latest snapshot at or before this moment, with its age. Nothing is
        // moved or guessed forward: a seat last heard from 200s ago is drawn where it was
        // 200s ago and labelled as such.
        const deaths = this.deathTimes();
        this.seats.forEach(s => {
            if (!union && s.id !== rec.playerId) return;
            let last = null;
            for (const r of s.turns) {
                if (!TranscriptAnalyzer.hasBoard(r)) continue;
                if (r._sec <= sec) last = r; else break;
            }
            if (!last) return;
            const st = last.state || {};
            // A razed civilisation owns nothing. Its last snapshot is frozen at whatever
            // it held when it stopped answering and nothing will ever refresh it, so
            // without this its buildings outlive it to the end of the match -- drawn on
            // the same screen as the seat that destroyed them, which is reporting them
            // gone. In the sample match that left six Egyptian buildings standing for the
            // last five minutes, 262 seconds after their owner's final snapshot.
            //
            // Its exploration survives, though. Ground it uncovered really was uncovered,
            // and the union fog is a record of what was seen, not of who is still alive
            // to remember seeing it.
            const died = deaths.get(s.id);
            const dead = died != null && died <= sec;
            out.seats.push({
                id: s.id, seat: s.seat, name: s.name || s.model || s.civ,
                civilization: s.civilization, ageSec: sec - last._sec, dead,
                isCurrent: s.id === rec.playerId,
                // Its OWN epoch at its OWN last snapshot: what its buildings looked like.
                epoch: (st.epoch && st.epoch.currentEpoch) || 'stone',
                // Its own record of where it has been, so the union view can add them up.
                exploration: (st.map && st.map.exploration) || null,
                units: dead ? [] : (Array.isArray(st.friendlyUnits) ? st.friendlyUnits : []),
                buildings: dead ? [] : (Array.isArray(st.friendlyBuildings) ? st.friendlyBuildings : [])
            });
        });

        // Enemies, from the selected seat only — in union mode each seat is already drawn
        // from its own snapshot, so repeating them as somebody else's sighting would
        // double the army.
        //
        // Two kinds, and the difference is the whole point. CONFIRMED is what the seat can
        // see this instant: a live position. REMEMBERED is where something was the last
        // time it was seen, which is a claim about the past. Since b1042 the harness keeps
        // that for units too ("visible": false with "secondsAgo"); for older transcripts,
        // whose enemyUnits held only what was in sight, sightings are accumulated here:
        // latest sighting per id wins, and being seen somewhere new replaces the old place
        // rather than adding a second ghost of the same unit.
        if (!union) {
            const st = rec.state || {};
            const seat = this.seats.get(rec.playerId);
            const remembered = new Map();
            if (seat) {
                for (const r of seat.turns) {
                    if (!TranscriptAnalyzer.hasBoard(r)) continue;
                    if (r._sec > sec) break;
                    ((r.state && r.state.enemyUnits) || []).forEach(u => {
                        if (typeof u.x !== 'number') return;
                        const at = u.visible === false ? r._sec - (u.secondsAgo || 0) : r._sec;
                        const had = remembered.get(String(u.id));
                        if (!had || at >= had.at) remembered.set(String(u.id), { e: u, at });
                    });
                }
            }
            // When each enemy BUILDING was last actually seen. The harness remembers
            // rivals' buildings indefinitely and hands them over with visible:false, but
            // never says when the sighting was — and a remembered structure has to be
            // drawn as it looked THEN, not as a stone-age hut and not as it looks now.
            const bLastSeen = new Map(), bFirstKnown = new Map();
            if (seat) {
                for (const r of seat.turns) {
                    if (!TranscriptAnalyzer.hasBoard(r)) continue;
                    if (r._sec > sec) break;
                    ((r.state && r.state.enemyBuildings) || []).forEach(b => {
                        const k = String(b.id);
                        if (!bFirstKnown.has(k)) bFirstKnown.set(k, r._sec);
                        if (b.visible !== false) bLastSeen.set(k, r._sec);
                    });
                }
            }
            const inSight = (st.enemyUnits || []).filter(u => u.visible !== false);
            const liveIds = new Set(inSight.map(u => String(u.id)));
            // Seen right now: the owner's age right now, so a rival that has aged up
            // since the last sighting is redrawn the moment it comes back into view.
            inSight.forEach(u => out.enemies.push(Object.assign({}, u, {
                confirmed: true, epochWhenSeen: this.epochAt(u.owner, sec) })));
            remembered.forEach((v, id) => {
                if (liveIds.has(id)) return;   // seen right now: already added as confirmed
                out.enemies.push(Object.assign({}, v.e, {
                    confirmed: false, lastSeenSec: v.at,
                    epochWhenSeen: this.epochAt(v.e.owner, v.at) }));
            });
            // Buildings carry their own confirmed flag from the harness.
            (st.enemyBuildings || []).forEach(b => {
                const k = String(b.id);
                const seenAt = (b.visible !== false) ? sec
                    : (bLastSeen.has(k) ? bLastSeen.get(k) : (bFirstKnown.has(k) ? bFirstKnown.get(k) : sec));
                out.enemies.push(Object.assign({}, b, {
                    confirmed: b.visible !== false, isBuilding: true, lastSeenSec: seenAt,
                    epochWhenSeen: this.epochAt(b.owner, seenAt) }));
            });
        }
        return out;
    }


    // Who knew this spot, at the moment being read. The game answers this from live
    // players' _knownResIdx and _explored, which a recorded match has none of — so the
    // spectator flag reported every square of ground as undiscovered by everyone.
    // Answered from the transcript instead, in the shape discoveryAt returns.
    discoveryAt(x, z, sec) {
        const idOf = s => ({ civ: s.civ, seat: s.seat });
        // A node first: it is the specific thing a reader right-clicks to check.
        let best = null, bestD = 6;
        (this.nodeIndex || []).forEach(n => {
            if (n.firstSec > sec) return;
            const d = Math.hypot(n.x - x, n.z - z);
            if (d < bestD) { bestD = d; best = n; }
        });
        if (best) {
            const knowers = [];
            this.seats.forEach(st => {
                const t0 = best.seats.get(st.id);
                if (t0 != null && t0 <= sec) knowers.push(idOf(st));
            });
            return { kind: 'node', res: best.type, knowers };
        }
        // Otherwise plain ground: whose exploration record covers this tile. Coarser
        // than the live game's per-cell grid because the transcript only records a
        // percentage per 7x7 tile — so this says who has been in this AREA.
        const size = (this.header && this.header.mapSize) || 800;
        const SPAN = TranscriptAnalyzer.tilesOf(this.header), half = size / 2, tile = size / SPAN;
        const col = Math.floor((x + half) / tile), row = Math.floor((z + half) / tile);
        const key = String.fromCharCode(65 + col) + (row + 1);
        const knowers = [];
        if (col >= 0 && col < SPAN && row >= 0 && row < SPAN) {
            this.seats.forEach(st => {
                let last = null;
                for (const r of st.turns) { if (!TranscriptAnalyzer.hasBoard(r)) continue; if (r._sec <= sec) last = r; else break; }
                const exp = last && last.state && last.state.map && last.state.map.exploration;
                if (exp && exp[key] > 0) knowers.push(idOf(st));
            });
        }
        return { kind: 'ground', knowers };
    }

    // The wonder clock at this moment, or null. Read from the OWNER's own snapshot
    // wherever possible — it carries secondsUntilYouWin, the same countdown a rival
    // sees as secondsUntilEnemyWins — so the header shows one authoritative number
    // rather than whichever seat happened to be selected.
    wonderStatus(rec) { return this.wonderStatuses(rec)[0] || null; }
    // Every seat's Wonder at this moment, from each seat's own last snapshot, closest to
    // winning first (b1101). A seat with two Wonders is one entry: its countdown is the
    // seat's, and a finished Wonder is shown before one still being built.
    wonderStatuses(rec) {
        if (!rec) return [];
        const sec = rec._sec;
        const out = [];
        this.seats.forEach(st => {
            let last = null;
            for (const r of st.turns) { if (!TranscriptAnalyzer.hasBoard(r)) continue; if (r._sec <= sec) last = r; else break; }
            const mine = last ? ((last.state && last.state.friendlyBuildings) || []).filter(b => b.wonder === true || b.isWonder === true) : [];
            if (!mine.length) return;
            const timed = mine.filter(b => typeof b.secondsUntilYouWin === 'number').sort((a, b) => a.secondsUntilYouWin - b.secondsUntilYouWin);
            const w = timed[0] || mine.find(b => b.state !== 'under_construction') || mine[0];
            out.push({ owner: st, seat: st.seat, building: w.state === 'under_construction',
                    secs: (typeof w.secondsUntilYouWin === 'number') ? w.secondsUntilYouWin : null,
                    buildSecs: (typeof w.buildSecondsRemaining === 'number') ? w.buildSecondsRemaining : null,
                    healthPct: w.healthPct, ageSec: sec - last._sec });
        });
        const rank = w => w.secs != null ? w.secs : w.building ? 1e9 + (w.buildSecs || 0) : 1e8;
        if (out.length) return out.sort((a, b) => rank(a) - rank(b));
        // Nobody's own snapshot has one; fall back to what the selected seat can see of
        // somebody else's.
        const st2 = (rec.state && rec.state.enemyBuildings) || [];
        const e = st2.find(b => b.isWonder === true);
        if (!e) return [];
        return [{ owner: this.seats.get(e.owner) || null, seat: (this.seats.get(e.owner) || {}).seat,
                 building: e.state === 'under_construction',
                 secs: (typeof e.secondsUntilEnemyWins === 'number') ? e.secondsUntilEnemyWins : null,
                 buildSecs: null, healthPct: e.healthPct, ageSec: 0, seen: true }];
    }
    // ---- selection -------------------------------------------------------


    // Everything about a turn a reader could reasonably search for, lowercased and
    // cached on the record. Cached because the filter runs on every keystroke over
    // every turn — 1116 of them in a real match — and rebuilding this each time turned
    // typing into a stutter.
    haystack(r) {
        if (r._hay != null) return r._hay;
        const seat = this.seats.get(r.playerId) || {};
        const bits = [r.name, r.model, seat.name, seat.model, r.civ,
                      // both spellings of an action: a reader types "train unit" as
                      // readily as "train_unit", and the list shows the spaced form.
                      ...this.commandsOf(r).flatMap(c => {
                          const a = String((c && c.action) || '');
                          return [a, a.replace(/_/g, ' '), JSON.stringify((c && c.params) || {})];
                      }),
                      r.harnessResult, r._objective,
                      Array.isArray(r._plan) ? r._plan.join(' ') : '',
                      // the model's own words, which the panel shows and a reader
                      // searching for a plan they remember will look for first
                      r.assistant,
                      // and the markers the row itself displays, so searching what is
                      // on screen works: an error row, a missed round, a fight
                      this.hasError(r) ? 'error' : '',
                      r.type === 'round_missed' ? 'missed round' : '',
                      (r.state && r.state.battles && r.state.battles.length) ? 'battle combat' : ''];
        r._hay = bits.filter(Boolean).join(' \u0001 ').toLowerCase();
        return r._hay;
    }
    visible() {
        const q = this.textFilter;
        return this.order.filter(r => {
            if (this.seatFilter && r.playerId !== this.seatFilter) return false;
            // AND, not OR: the chips narrow by kind and the search narrows within it,
            // so "Combat" plus "stone" means fights that mention stone.
            if (q && this.haystack(r).indexOf(q) === -1) return false;
            switch (this.filter) {
                case 'battles':  return !!(r.state && r.state.battles && r.state.battles.length);
                case 'rejected': return this.hasError(r);
                case 'missed':   return r.type === 'round_missed';
                case 'planned':  return !!r._planNew;
                default:         return true;
            }
        });
    }

    current() { return this.order[this.cursor] || null; }

    seek(index) {
        if (!this.order.length) return null;
        this.cursor = Math.max(0, Math.min(this.order.length - 1, index));
        return this.current();
    }

    // Nearest record at or before a point on the graph — how a click on the chart
    // becomes a selection. At-or-before rather than nearest so scrubbing never jumps
    // ahead of where the reader pointed.
    seekSeconds(sec) {
        if (!this.order.length) return null;
        let idx = 0;
        for (let i = 0; i < this.order.length; i++) {
            if (this.order[i]._sec <= sec) idx = i; else break;
        }
        return this.seek(idx);
    }

    step(delta) {
        const vis = this.visible();
        if (!vis.length) return this.current();
        const cur = this.current();
        let i = vis.indexOf(cur);
        if (i === -1) {
            // The cursor is on a record the filter hides: move to the neighbour in the
            // direction of travel rather than snapping to the top of the list.
            const at = cur ? cur._sec : 0;
            i = delta >= 0 ? vis.findIndex(r => r._sec > at) : -1;
            if (i === -1 && delta < 0) {
                for (let k = vis.length - 1; k >= 0; k--) if (vis[k]._sec < at) { i = k; break; }
            }
            if (i === -1) i = delta >= 0 ? 0 : vis.length - 1;
            return this.seek(this.order.indexOf(vis[i]));
        }
        const next = Math.max(0, Math.min(vis.length - 1, i + delta));
        return this.seek(this.order.indexOf(vis[next]));
    }


    // What this turn is ABOUT, in world coordinates — the camera's subject in auto
    // mode. Ordered by what a reader came for: a fight first, then the place the order
    // named, then that seat's Town Center, and only then the centre of mass of its
    // forces. Returns null when the snapshot shows nothing worth pointing at, which
    // leaves the camera where the reader last put it.
    cameraInterest(rec, sc) {
        if (!rec) return null;
        const st = rec.state || {};
        const b = (st.battles || [])[0];
        if (b && Array.isArray(b.at) && b.at.length === 2) return { x: b.at[0], z: b.at[1] };
        // The FIRST command that names a place. A turn may now carry three, and only
        // some of them point anywhere.
        for (const c of this.commandsOf(rec)) {
            const cp = (c && c.params) || {};
            if (typeof cp.targetX === 'number' && typeof cp.targetZ === 'number') {
                return { x: cp.targetX, z: cp.targetZ };
            }
        }
        const mine = (sc && sc.seats || []).find(x => x.isCurrent)
            || { buildings: st.friendlyBuildings || [], units: st.friendlyUnits || [] };
        const tc = (mine.buildings || []).find(x => /town_center/i.test(x.type || ''));
        if (tc) return { x: tc.x, z: tc.z };
        const us = mine.units || [];
        if (us.length) {
            return { x: us.reduce((n, u) => n + u.x, 0) / us.length,
                     z: us.reduce((n, u) => n + u.z, 0) / us.length };
        }
        return null;
    }
    // ---- derived readings -------------------------------------------------

    // How stale every OTHER seat is at the selected moment. The honest answer to "what
    // did the board look like here": one seat is current and the rest were last heard
    // from some seconds ago, which is a fact about the match, not a gap to paper over.
    staleness(rec) {
        if (!rec) return [];
        const out = [];
        this.seats.forEach(s => {
            let last = null;
            for (const r of s.turns) { if (r._sec <= rec._sec && !r.type) last = r; else if (r._sec > rec._sec) break; }
            out.push({ seat: s, last, ageSec: last ? (rec._sec - last._sec) : null,
                       isCurrent: s.id === rec.playerId });
        });
        return out.sort((a, b) => (a.seat.seat || 0) - (b.seat.seat || 0));
    }

    durationSec() {
        if (this.order.length) return this.order[this.order.length - 1]._sec;
        const s = this.timeline && this.timeline.samples;
        return (s && s.length) ? s[s.length - 1].t : 0;
    }

    // The seat list for the shared chart renderer, which reads only {id, seat, civilization}.
    chartPlayers() { return [...this.seats.values()]; }

    stats() {
        const perSeat = [...this.seats.values()].map(s => {
            const turns = s.turns.filter(r => !r.type);
            const missed = s.turns.filter(r => r.type === 'round_missed').length;
            const rejected = turns.filter(r => this.hasError(r)).length;
            const lat = turns.map(r => r.latencyMs || 0).filter(x => x > 0);
            return { seat: s, turns: turns.length, missed, rejected,
                     avgLatency: lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : 0 };
        });
        // `markers` used to count every non-turn line as a missed round; now that the file
        // also carries interventions and adaptations, count each kind for what it is.
        const kind = k => this.markers.filter(r => r.type === k).length;
        return { perSeat, total: this.turns.length, markers: kind('round_missed'),
                 interventions: kind('intervention'), adaptations: kind('adaptation'),
                 parseErrors: this.parseErrors, duration: this.durationSec() };
    }
}
