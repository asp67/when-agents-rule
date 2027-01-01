// LLM harness for non-human players: builds each model's per-turn game-state JSON,
// shapes provider-specific requests (OpenAI / Anthropic / Ollama / Google), parses
// the reply (up to MAX_COMMANDS_PER_TURN commands and a plan, as tool calls or as JSON),
// executes them, and feeds the outcomes back next turn.
// Controllers come from the setup screen via initFromSetup (Arena and Campaign).

class OpenAIAIManager {
    static _formationSeq = 0;
    constructor(game) {
        this.game = game;
        this.aiControllers = []; // One per AI player
        this.currentControllerIndex = 0;
        this.turnInterval = 1500; // Small breather between a model's own turns. The real
                                  // limiter is each model's own latency, so a fast model
                                  // naturally takes more turns — its speed is an intended
                                  // advantage. Each model runs its own pipeline (see update()).
        this.requestTimeout = 180000; // Abort a model request after this many ms. Generous so
                                      // slower local models (Ollama) get a chance; very large or
                                      // reasoning models on modest hardware may still exceed it —
                                      // use a smaller/faster model for the real-time arena.
        // Turn-based mode (see updateTurnBased). Off = independent pipelines, latency
        // is a real advantage. On = every seat reads the same board and every move
        // lands at the same instant, so the decision budget is identical and only
        // judgement varies.
        this.turnBased = false;
        this._roundPhase = 'ask';   // 'ask' -> 'wait' -> 'ask'
        this._roundNo = 0;          // stamped on each question; a reply from an older
                                    // round answers a board that is already gone
        this._roundStartedAt = 0;
        this._roundEndedAt = 0;
        this.pendingRequests = new Map(); // controllerId -> Promise
        this._orderSeq = 0; // monotonic token stamped on a unit each time it gets a new
                            // move/attack order, so a deferred attack-arrival report can
                            // tell which units are still on that order vs reassigned.
        this._stopped = false; // set true when the match ends/restarts: aborts in-flight
                               // requests and makes any late resolution a no-op, so the
                               // previous match's models can't mutate the next one.
        this.decisionLog = []; // Array of { timestamp, playerId, civName, action, reason }
        this.maxLogEntries = 400; // keep a deep decision history for the spectator log
        this.maxHistoryEntries = 400; // how many past moves we RETAIN in memory; how
                                 // many are actually SENT is chosen per turn by budget.
    }

    // Per-controller behavior metrics (reset each match)
    // Was this optional parameter actually SUPPLIED?
    //
    // A key present but blank is the model omitting it, not setting it — models
    // routinely send "from": "" or "targetX": " " to mean "no preference", having
    // been told the field is optional. The trim has to happen BEFORE the emptiness
    // test, which is where this kept going wrong: `v !== ''` passes a single space
    // through, and then "from" fails an enum it never meant to answer. For
    // coordinates it was worse than an error — Number(" ") is 0 and finite, so a
    // blank targetX was silently accepted as the map centre.
    // A model's own tool-call markup left inside a call's arguments (GLM's <tool_call>,
    // <arg_key>, <arg_value>): its tags came out broken and the server's parser cut the
    // calls apart in the wrong places. Seen 28 Sep 2026 as a reason that swallowed the
    // whole next command, and as a key reading 'archer</arg_value><arg_key>reason'.
    static get RAW_TOOL_MARKUP() { return /<\/?(?:tool_call|arg_key|arg_value)>/; }
    static hasRawToolMarkup(v) {
        if (typeof v === 'string') return OpenAIAIManager.RAW_TOOL_MARKUP.test(v);
        if (Array.isArray(v)) return v.some(x => OpenAIAIManager.hasRawToolMarkup(x));
        if (v && typeof v === 'object') return Object.keys(v).some(k => OpenAIAIManager.RAW_TOOL_MARKUP.test(k) || OpenAIAIManager.hasRawToolMarkup(v[k]));
        return false;
    }
    // For display only (the log, the bubbles): the text before the first stray tag.
    static clipRawToolMarkup(text) {
        const s = String(text == null ? '' : text), m = s.search(OpenAIAIManager.RAW_TOOL_MARKUP);
        return m < 0 ? s : s.slice(0, m).trim() + ' …';
    }
    static given(v) {
        return !(v === undefined || v === null || (typeof v === 'string' && v.trim() === ''));
    }

    // How many food/wood nodes each Town Center contributes to "nearestNodes".
    // Stone and gold ignore it — they are scarce enough to list whole.
    static get NEAREST_PER_ANCHOR() { return 10; }

    // The tool surface: one tool for each action, and `plan`. A turn is two different
    // things, up to MAX_COMMANDS_PER_TURN actions and at most one standing plan, and the
    // plan does not count as an action. (There were two tools once, one for the actions
    // and one for the plan, the vocabulary in the prompt alone; since the actions became tools of their
    // own the list below is the one place they are written, and the tools, the prompt's
    // list and the MCP hub's tools are all made from it.)
    //
    // Every action the dispatcher accepts, with its parameters. THE source: the tool
    // schemas below are generated from it, and a test holds it against the switch in
    // executeAction, so a case added there without an entry here fails loudly instead
    // of quietly becoming an action no model is ever offered.
    //
    // "reason" is on every one of them and is not decoration: it is what the decision
    // log shows a spectator, and the only place a model explains itself in its own
    // words.
    static get ACTIONS() {
        const S = (d) => ({ type: 'string', description: d });
        const N = (d) => ({ type: 'number', description: d });
        const I = (d) => ({ type: 'integer', description: d });
        const XZ = { targetX: N('Map X. Always together with targetZ.'),
                     targetZ: N('Map Z. Always together with targetX.') };
        const WHO = { units: { type: 'object', description: 'Object of {"type": count}, e.g. {"champion":3}, or a category like {"infantry":5} (categories only here, never in train_unit). Never an array. Omit for the whole army, trebuchets included; workers are left out: name them to take them. move_units takes {"worker":N} to put a villager on an exact spot; attack_target never takes workers.' },
                      unitIds: { type: 'array', items: { type: 'integer' }, description: 'An array of unit ids from friendlyUnits, e.g. [183, 12]: exactly those units and nothing else; wins over "units". Ids are never reused, so a missing one died. Use it when WHICH unit matters: "units" takes whichever are nearest the target.' },
                      matchSpeed: S('Optional. "slowestUnit" holds the whole group to its slowest member so they arrive together instead of strung out. Omit to let every unit run at its own speed, which is faster for the quick ones and arrives piecemeal.'),
                      formation: S('Optional shape for the MARCH. Every shape keeps the shooters out of the contact rank and the cavalry on the wings. "line" — two ranks of melee, shooters behind, the widest front. "wedge" — a filled triangle, melee at the point. "block" — four to five deep, melee across the front, shooters on both flanks behind it. "screen" — melee ranks, an empty rank, then the shooters. Reforms after combat; reassigned units leave the group. Implies matchSpeed "slowestUnit".') };
        return [
            ['train_unit', 'Train one unit at a building that can produce it.',
             Object.assign({ unitType: S('Unit id from units.trainable.') }, XZ), ['unitType']],
            ['research_tech', 'Start researching one technology.',
             { techId: S('Tech id from research.available.') }, ['techId']],
            ['upgrade_age', 'Advance to the next age. Costs are in epoch.nextEpochCost.', {}, []],
            ['build_structure', 'Place a new building. A worker is pulled to build it -- except a trebuchet (trebuchet, trebuchet_advanced): your nearest free engineer builds that, from any distance: one in a formation leaves it and returns to its place after, and the finished trebuchet joins that formation; one on no order stays by the trebuchet. An enemy tower in reach destroys the site; destroyed before its engineer begins, its cost is returned. Given at your own unfinished trebuchet, it sends one more engineer there and places and pays nothing.',
             Object.assign({ buildingType: S('Building type from buildings.buildable.') }, XZ), ['buildingType']],
            ['assign_workers', 'Move workers onto a resource.',
             Object.assign({ resourceType: S('food|wood|stone|gold|farm. May omit only when targetX/targetZ identify a known node or your farm unambiguously; the reason text never selects it.'),
                             count: I('How many. Default 3, max 20; for "farm", every unmanned farm.'),
                             from: S('Any key from "workers" — where to TAKE them. "building" and "fighting" are taken when that ends. Omit to take idle first, then your largest stockpile.'),
                             whenCarrying: S('spillLoad|deliverLoad|skipAssignment — what a chosen worker does if it is carrying. Default spillLoad: move now, the load is lost.') }, XZ), []],
            ['repair_building', 'Send workers to repair a damaged building or finish an unfinished one, at its coordinates. A damaged trebuchet takes free engineers too; a trebuchet site takes engineers only. Omit the coordinates to repair the most damaged one.',
             Object.assign({ count: I('How many workers (and engineers, for a trebuchet). Default 1, max 5.') }, XZ), []],
            ['explore', 'Send a unit to scout a map tile, or up to three in a row.',
             { tile: S('Tile label from map.exploration, e.g. "C5" — column letter, then row number.'),
               then: { type: 'array', items: { type: 'string' }, maxItems: 2, description: 'Up to 2 more tiles, visited in order after "tile". Optional.' },
               unitType: S('Which unit type to send; "worker" sends an idle one if you have one. Optional.'),
               unitIds: { type: 'array', items: { type: 'integer' }, description: 'Exact unit ids to send. Optional.' } }, ['tile']],
            ['move_units', 'Persistent movement order. Nearby combat interrupts march/guard/patrol; survivors regroup and resume. Scout never initiates combat. Incoming damage overrides all modes: fighters retaliate together, towers first; mobile threats obey chase limits. Regroup and resume afterward. A new order replaces it only for the units it names; "ordersInProgress" lists each order once with its unitIds. A formation slows its main body so priests and stragglers can rejoin. With a trebuchet, on any move but a scout (guard and hold until they reach their post), an enemy tower known or in sight that comes within the reach of a trebuchet on the way is besieged first (ordersInProgress shows "besieging"), then the order goes on.',
             Object.assign({mode:{type:'string',enum:['march','scout','guard','hold','patrol'],description:'Default march. Scout: travel without initiating combat; retaliate if attacked. Guard: travel then defend the position, chasing up to 64; there it also goes after whatever damages your units or buildings within 60 of it, trebuchets included, and returns. Hold: travel, then each unit keeps its spot: it attacks only what is within its own reach, and answers whatever attacks it or anything of yours only within 19 of its spot; melee units will not run down archers, so hold under your towers. Patrol: repeat between current group position and destination. New orders replace old ones for selected units.'},
                targets:{type:'string',enum:['any','military'],description:'Guard/patrol/march incidental targets: any enemy unit (default), or military only. Pursuit is bounded; explicit attack_target remains a commitment.'}}, XZ,
                { tile: S('Tile label from map.exploration, e.g. "C5". Used only when targetX/targetZ are not given: the units go to the center of that tile.') }, WHO), []],
            ['attack_target', 'Attack a unit or building by id, or attack-move to a position. Coordinates start a march; "ordersInProgress" in the state carries its secondsRemaining. On a tower, an order that includes a trebuchet stands the army at the trebuchet, out of the tower\'s reach, until the trebuchet falls; then the army attacks the tower. With a trebuchet along, a known enemy tower covering the point, or coming within the reach of a trebuchet on the way (also on the way to besiege another tower), is besieged so first, and the order goes on once it falls.',
             Object.assign({ targetId: S('Copy the exact string id from enemyBuildings or from an enemyUnits entry with "visible": true, including the unit_ or building_ prefix and full suffix. Do not shorten it or convert it to a number. Use this OR targetX/targetZ.') }, XZ, WHO), []],
            ['delete_unit', 'Delete your own units, e.g. to free population.',
             { unitType: S('Type from friendlyUnits. Default worker.'), count: I('How many. Default 1, max 20.') }, []],
            ['destroy_building', 'Demolish one of your own buildings.',
             Object.assign({ buildingType: S('Type from friendlyBuildings.') }, XZ), ['buildingType']],
            ['wait', 'Leave the game orders unchanged. Use when you have neither a game command nor a plan update this turn.', {}, []]
        ].map(([name, description, params, required]) => ({ name, description, params, required }));
    }

    // The actions in full, for a seat that answers in raw JSON (b1110): it receives no
    // tool schemas, so this is the only place it learns what each action and parameter
    // means. Generated from ACTIONS, as the schemas are, so the two cannot drift. A
    // parameter described the same way in several actions is described once.
    static actionReference() {
        const all = OpenAIAIManager.ACTIONS;
        const uses = new Map();
        for (const a of all) for (const [k, p] of Object.entries(a.params || {})) {
            const key = k + '|' + (p.description || '');
            uses.set(key, (uses.get(key) || 0) + 1);
        }
        const lines = ['ACTIONS (? = optional). Answer each with {"action": "<name>", "params": { ... }}; the plan with {"objective": "<1 line>", "plan": ["<step>"]}.'];
        const shared = new Map();
        for (const a of all) {
            const req = a.required || [], keys = Object.keys(a.params || {});
            lines.push(a.name + '(' + keys.map(k => k + (req.includes(k) ? '' : '?')).join(', ') + '): ' + a.description);
            for (const k of keys) {
                const prm = a.params[k], d = (prm.description || '') + (prm.enum ? ' (' + prm.enum.join('|') + ')' : '');
                if (uses.get(k + '|' + (prm.description || '')) > 1) { shared.set(k, d); continue; }
                lines.push('  ' + k + ': ' + d);
            }
        }
        lines.push('Parameters shared by several actions:');
        for (const [k, d] of shared) lines.push('  ' + k + ': ' + d);
        lines.push('  reason: One line, in your own words, why you are doing this. Every action takes it.');
        return lines.join('\n');
    }

    // The action list as the prompt shows it, generated from ACTIONS. Names and
    // parameters only: what each one MEANS is in the tool schema the model already
    // receives, and writing it twice is how a list drifts from the code it describes.
    static actionsBrief() {
        return OpenAIAIManager.ACTIONS.map(a => {
            const keys = Object.keys(a.params || {});
            if (!keys.length) return a.name + ': (no parameters)';
            const req = a.required || [];
            return a.name + ': ' + keys.map(k => k + (req.indexOf(k) >= 0 ? '' : '?')).join(', ');
        }).join('\n');
    }

    static get ACTION_NAMES() {
        if (!OpenAIAIManager._actionNames) {
            OpenAIAIManager._actionNames = new Set(OpenAIAIManager.ACTIONS.map(a => a.name));
        }
        return OpenAIAIManager._actionNames;
    }

    static get TOOLS() {
        const reason = { type: 'string', description: 'One line, in your own words, why you are doing this.' };
        const tools = OpenAIAIManager.ACTIONS.map(a => ({
            type: 'function',
            function: {
                name: a.name,
                description: a.description,
                parameters: {
                    type: 'object',
                    properties: Object.assign({}, a.params, { reason }),
                    required: a.required
                }
            }
        }));
        tools.push({ type: 'function', function: {
            name: 'plan',
            description: 'State your standing objective and plan. At most once per turn, '
                + 'and only when something changed — both persist across turns. '
                + 'You may call this together with up to ' + OpenAIAIManager.MAX_COMMANDS_PER_TURN
                + ' game-command tools in the SAME response. It uses none of those command slots. '
                + 'A plan-only update is valid, but does not execute the steps in the plan.',
            parameters: { type: 'object', properties: {
                objective: { type: 'string', description: 'One line.' },
                plan: { type: 'array', items: { type: 'string' },
                        description: 'Up to ' + OpenAIAIManager.PLAN_MAX_STEPS + ' short steps.' }
            }, required: [] } } });
        return tools;
    }

    // How THIS seat is supposed to answer, in one sentence, for use inside error
    // messages. Three different seats need three different answers, and getting it
    // wrong is not cosmetic: small models copy our notation straight back, so an
    // error telling a tool seat to "reply with ONE raw JSON object and no tool call"
    // is a wrong answer we dictated ourselves.
    // The sentence the system prompt opens its answer rules with, and what stands in its
    // place for a seat whose endpoint takes no tool calls (buildSystemPrompt).
    static get TOOLS_ONLY_LINE() { return 'ACT BY CALLING THE TOOLS. They are the only way anything happens: an action written as text in the message body is a wasted turn.'; }
    static get NO_TOOLS_LINE() { return 'ACT BY WRITING RAW JSON OBJECTS in your reply, one per line: this endpoint takes no tool calls, so wherever this text says to call a tool, write that call as an object instead (the shapes are under ACTIONS below). Anything else in the reply is a wasted turn.'; }
    // Does this seat answer through tool calls? False once its endpoint has refused the
    // tools array: it is sent none from then on.
    static callsTools(controller) {
        const m = (controller && controller.model) || {};
        return OpenAIAIManager.toolsSupported(OpenAIAIManager.resolveProvider(m)) && !(m._reqOpts && m._reqOpts.omitTools);
    }
    // The smallest valid answer, in the form THIS seat is read in (b1276). The advice to
    // a seat out of output tokens showed raw JSON to every seat, and raw JSON is not
    // read from a seat that calls tools.
    static bareWait(controller) {
        return OpenAIAIManager.callsTools(controller) ? 'a bare call of "wait" with {"reason":"thinking"}'
            : 'a bare {"action":"wait","params":{"reason":"thinking"}}';
    }
    static howToAnswer(controller) {
        const m = (controller && controller.model) || {};
        // ...and a model whose endpoint has REFUSED the tools array is in the same
        // position as a provider that never had one: the JSON is not a fallback for
        // it any more, it is the only channel it has.
        const tools = OpenAIAIManager.toolsSupported(OpenAIAIManager.resolveProvider(m))
            && !(m._reqOpts && m._reqOpts.omitTools);
        const json = '{"action":"wait","params":{"reason":"..."}}';
        // One object per action is read, up to the same number a tool seat may call
        // (b1276): "ONE raw JSON object" was the single-action advice this text
        // removed everywhere else.
        if (!tools) return 'Reply with one raw JSON object per action, up to ' + OpenAIAIManager.MAX_COMMANDS_PER_TURN + ', e.g. ' + json + '.';
        // The "nothing worth doing" hole, closed. A 9B seat ended 28 of 53 turns with
        // finish_reason "stop" after a median of 162 output tokens: it was not running
        // out of room, it thought briefly, judged the turn not worth a move and said
        // nothing at all. "Use the tools" gave it no way to express that, and wait
        // exists for precisely this. Stating it is the contract described accurately,
        // not a hint — every turn needs a call, including the empty one.
        const call = 'In ONE response, you may call "plan" once AND up to '
            + OpenAIAIManager.MAX_COMMANDS_PER_TURN + ' game-command tools. The plan uses no command slot. '
            + 'A plan-only update is valid; its steps are saved, not executed. '
            + 'If you have neither commands nor a plan update, call "wait" with {"reason":"..."}. '
            + 'Staying silent forfeits the turn.';
        return m.toolFallback
            ? call + ' If a call will not go through, one raw JSON object per action also works, e.g. ' + json + '.'
            : call;
    }

    // Which protocols this harness offers tools on: all of them, each in its own shape
    // (toolsFor). A seat whose endpoint refuses the tools array is another matter: it is
    // sent none from then on and answers in the prompt's JSON (callsTools).
    static toolsSupported(provider) {
        return provider === 'openai' || provider === 'ollama'
            || provider === 'anthropic' || provider === 'google'
            || provider === 'mcp';   // an MCP seat's harness calls the hub's tools (docs/MCP-ARENA.md)
    }

    // The same tools in each provider's dialect, all derived from TOOLS so the
    // schema exists once. Anthropic calls the schema input_schema; Google wraps
    // everything in functionDeclarations and wants no "type: function"; Ollama takes
    // the OpenAI shape unchanged.
    static toolsFor(provider) {
        const T = OpenAIAIManager.TOOLS;
        if (provider === 'anthropic') {
            return T.map(t => ({ name: t.function.name, description: t.function.description,
                                 input_schema: t.function.parameters }));
        }
        if (provider === 'google') {
            return [{ functionDeclarations: T.map(t => ({
                name: t.function.name, description: t.function.description,
                parameters: t.function.parameters })) }];
        }
        // Flat, and strict said out loud: left out, OpenAI rewrites a schema that fits into its
        // strict form, and this seat would be offered other tools than its opponents.
        if (provider === 'responses') {
            return T.map(t => ({ type: 'function', name: t.function.name, description: t.function.description,
                                 parameters: t.function.parameters, strict: false }));
        }
        return T;   // openai-compatible and Ollama
    }

    // A provider's tool calls in the OpenAI shape, so envelopeFromToolCalls never has
    // to learn a second one. Anthropic puts them in the content blocks as tool_use
    // with an "input" object; Google as parts with functionCall{name,args}. Both hand
    // over OBJECTS rather than JSON strings, which is strictly better -- there is no
    // string left for a missing brace to ruin.
    static toolCallsFrom(provider, data) {
        try {
            if (provider === 'anthropic') {
                const blocks = Array.isArray(data.content) ? data.content : [];
                const out = blocks.filter(b => b && b.type === 'tool_use')
                    .map(b => ({ id: b.id, type: 'function',
                                 function: { name: b.name, arguments: b.input } }));
                return out.length ? out : null;
            }
            if (provider === 'google') {
                const cand = (data.candidates || [])[0];
                const parts = (cand && cand.content && cand.content.parts) || [];
                const out = parts.filter(p => p && p.functionCall)
                    .map(p => ({ type: 'function',
                                 function: { name: p.functionCall.name, arguments: p.functionCall.args } }));
                return out.length ? out : null;
            }
            if (provider === 'responses') {
                const out = (data.output || []).filter(i => i && i.type === 'function_call')
                    .map(i => ({ id: i.call_id, type: 'function',
                                 function: { name: i.name, arguments: i.arguments } }));
                return out.length ? out : null;
            }
        } catch (e) { /* a recording or parsing fault must never cost the turn */ }
        return null;
    }

    // Tool calls -> the envelope everything downstream already handles. Same trick as
    // the flat-JSON extractor: build the shape here, and executeTurn, normalizeCommands,
    // the transcript's "parsed" field and the analyzer all stay untouched.
    //
    // arguments is a JSON STRING the model wrote, so it can break exactly the way an
    // inline object breaks. A broken one costs its own call and nothing else -- which
    // is the whole reason for going this way.
    // Each tool call answered with its OWN result. A turn resolves into one combined
    // outcome ("Command i/n: ..." per command), and that used to be replayed as the
    // result of the FIRST call, with the others told to look above. In 28% of
    // multi-call turns the first call was the plan, so the plan call "returned" the
    // game commands' results and the calls that made them got a pointer.
    //
    // Calls are matched to results in the order envelopeFromToolCalls built the
    // commands: game commands in call order, then calls it could not use. A plan call
    // is answered for what happened to it: saved, not applied because an earlier plan
    // call in the same reply already set those fields, or not applied because it held
    // neither field. Returns null when the counts do not line up -- a call too long to
    // replay was left out of the record -- and the caller keeps the combined answer.
    static resultsPerCall(toolCalls, outcome) {
        const text = String(outcome == null ? '' : outcome);
        const parts = text.split(/\n(?=Command \d+\/\d+: )/).map(x => x.replace(/^Command \d+\/\d+: /, ''));
        let objTaken = false, planTaken = false;
        const kinds = (toolCalls || []).map(c => {
            let args;
            try { args = JSON.parse((c && c.args) || '{}'); } catch (e) { return 'broken'; }
            if (!args || typeof args !== 'object') return 'broken';
            if (c.name === 'plan') {
                const obj = typeof args.objective === 'string' && !objTaken;
                const plan = Array.isArray(args.plan) && !planTaken;
                objTaken = objTaken || typeof args.objective === 'string';
                planTaken = planTaken || Array.isArray(args.plan);
                if (obj || plan) return 'plan';
                return (typeof args.objective === 'string' || Array.isArray(args.plan)) ? 'planRepeat' : 'planEmpty';
            }
            if (OpenAIAIManager.ACTION_NAMES.has(c.name) || typeof args.action === 'string') return 'command';
            return 'broken';
        });
        const commands = kinds.filter(k => k === 'command').length;
        const broken = kinds.filter(k => k === 'broken').length;
        const PLAN_REPEAT = 'Not applied: an earlier plan call in this reply already set the objective and plan.';
        const PLAN_EMPTY = 'Not applied: a plan call needs "objective" (text) and/or "plan" (a list of steps).';
        let ci = 0, bi = commands, planSaid = false;
        if (!commands && !broken) {
            // Plan-only: the whole outcome describes the plan save.
            return kinds.map(k => k === 'plan' && !planSaid ? (planSaid = true, text)
                : (k === 'planEmpty' ? PLAN_EMPTY : PLAN_REPEAT));
        }
        if (commands + broken !== parts.length) return null;
        return kinds.map(k => k === 'command' ? parts[ci++]
            : k === 'broken' ? parts[bi++]
            : k === 'plan' ? 'OK - Plan saved.'
            : k === 'planEmpty' ? PLAN_EMPTY : PLAN_REPEAT);
    }
    // The tool-role answers for one recorded turn. `pending` marks a turn that had not
    // resolved: every call then gets the same honest "not resolved" line.
    static answerCalls(toolCalls, outcome, pending) {
        const per = pending ? null : OpenAIAIManager.resultsPerCall(toolCalls, outcome);
        return toolCalls.map((c, k) => ({
            id: c.id, name: c.name,
            content: per ? String(per[k])
                : (pending || k === 0 ? String(outcome) : '(covered by the result of ' + toolCalls[0].name + ' above)')
        }));
    }

    static envelopeFromToolCalls(calls) {
        const cmds = [];
        const head = {};
        let broken = 0;
        for (const call of (calls || [])) {
            const fn = (call && call.function) || {};
            const name = String(fn.name || '').trim();
            let args = fn.arguments;
            if (typeof args === 'string') {
                try { args = JSON.parse(args); }
                catch (e) { broken++; continue; }
            }
            if (!args || typeof args !== 'object') { broken++; continue; }
            if (name === 'plan') {
                if (head.objective === undefined && typeof args.objective === 'string') head.objective = args.objective;
                if (head.plan === undefined && Array.isArray(args.plan)) head.plan = args.plan;
            } else if (OpenAIAIManager.ACTION_NAMES.has(name)) {
                // The tool NAME is the action. Everything else in the call is its
                // parameters, so nothing has to be unwrapped and nothing can disagree
                // about which action was meant.
                cmds.push({ action: name, params: args });
            } else if (typeof args.action === 'string') {
                // The old single-"action" shape, still accepted: a model that wraps
                // {action, params} meant the same thing, and refusing it would fail a
                // seat over a habit rather than over a decision.
                cmds.push({ action: args.action, params: args.params || args });
            } else if (name) {
                // A tool that does not exist, called with arguments that parsed (b1277):
                // an unknown action, and answered as one, by name. It was counted with
                // the broken calls, so the seat read "send complete arguments" about
                // arguments that were complete and never read the word that was wrong.
                cmds.push({ action: name, params: args });
            } else {
                broken++;
            }
        }
        for (let i = 0; i < broken; i++) cmds.push({ action: null, _unparsed: true });
        if (!cmds.length && head.objective === undefined && head.plan === undefined) {
            return { envelope: null, broken };
        }
        return { envelope: Object.assign({ commands: cmds }, head), broken };
    }

    // No tool call came back. Two very different faults look identical from here, and
    // they have different fixes: the MODEL did not call one, or the SERVER did not
    // recognise the call it made. The raw reply tells them apart -- tool syntax sitting
    // in the content means the model called and the parser missed it, which is a wrong
    // --tool-call-parser on vLLM or a chat template without a tool section on
    // llama.cpp. Saying which one saves an evening of looking in the wrong place.
    static toolSyntaxInText(text) {
        const t = String(text || '');
        if (!t) return null;
        const marker = [/<tool_call>/i, /<\/tool_call>/i, /<function[_ ]?call/i, /\bfunctools\[/i,
                        /"name"\s*:\s*"(?:action|plan)"/i, /<\|tool[_▁]call/i];
        const hit = marker.filter(re => re.test(t));
        return hit.length ? t.match(hit[0])[0].slice(0, 40) : null;
    }

    // ONE answer to "what is this worker doing". The state summary
    // (workers.onWood, workers.idle, ...) and assign_workers' "from" filter both read
    // it, because they were written separately and have now drifted twice.
    //
    // First over farms: counting only the task put a worker WALKING to a farm into
    // onFood here and into "farm" there, so the state advertised food workers the
    // executor would not hand over -- 22 rejected calls in a single match.
    //
    // Then over carryingResourceType. Seven places in game.js clear
    // carryingResource and leave the type string set, including the stop block in
    // moveUnits, which is exactly what puts a worker into the idle pool. Reading the
    // type WITHOUT the load as a gate turned such a worker into a wood gatherer for
    // the executor while the state still called it idle -- so a model asking for the
    // idle worker the state had just published was told there were none.
    //
    // The gate is the load, never the label. Returns exactly one of:
    //   'building' 'scouting' 'farm' 'food' 'wood' 'stone' 'gold' 'idle' 'moving'
    // The job a worker takes up once the load in its hands is delivered (assign_workers
    // "deliverLoad"), or null. The order is given and only waits for the drop-off, so that
    // is its job already (b1462). Counted under the old one, 17 of a seat's 40 workers stood
    // under food and wood a round after they had been sent to stone and gold: it sent "the
    // rest" of them again, which took four off the stone it had just ordered.
    static queuedJob(u) {
        const q = u && u._queuedAssign;
        if (!q || q.token !== u._orderToken || !(u.carryingResource || u.task === 'carrying')) return null;
        if (q.farm) return q.farm.health > 0 && !q.farm.underConstruction ? 'farm' : null;
        return q.node && q.node.amount > 0 ? q.node.type : null;   // run dry: it goes back to the old job
    }

    static workerJob(game, u) {
        if (!u || u.type !== 'worker') return null;
        // A repairer is a builder here from the order on (b1449). Only one hammering was, by
        // isBuilding: walking to the wall, or waiting out the repair barrier, it was counted
        // under its old node or as idle -- seven sent to mend a Town Center left the tally as
        // it was, and "from" took them off the repair as idle hands.
        if (u.task === 'building' || u.task === 'repairing' || u.isBuilding) return 'building';
        // Before every gathering test, and in the same order the candidate filter
        // in executeAssignWorkers rejects them: builders, then fighters. A worker
        // hitting back has no task, so isIdleWorker() -- which looks at no combat
        // flag -- called it idle and workers.idle offered a hand that could not be
        // taken. Counting it here as what it is costs the economy tallies nothing
        // they were entitled to and tells the model something it could not see at
        // all: that its villagers are under attack.
        if (u.isAttacking || u.attackTarget || u.attackMove) return 'fighting';
        if (u.task === 'scouting') return 'scouting';
        const next = OpenAIAIManager.queuedJob(u);
        if (next) return next;
        if (u.task === 'farm_work' || u.farmRef) return 'farm';
        const carrying = !!(u.carryingResource || u.task === 'carrying');
        if (carrying || u.task === 'harvesting' || u.isHarvesting || u.harvestTarget) {
            const rt = (u.harvestTarget && u.harvestTarget.type) || u.carryingResourceType;
            return (rt === 'food' || rt === 'wood' || rt === 'stone' || rt === 'gold')
                ? rt
                : 'moving';   // job not resolved yet (in transit)
        }
        return (game && game.isIdleWorker && game.isIdleWorker(u)) ? 'idle' : 'moving';
    }

    // Private request context: identities and order tokens never enter model JSON.
    rememberWorkerPools(controller) {
        controller._shownWorkerPools = this.workerPoolsOf(controller);
    }
    workerPoolsOf(controller) {
        return new Map(controller.aiPlayer.units
            .filter(u => u.type === 'worker' && u.health > 0)
            .map(u => [u, { job: OpenAIAIManager.workerJob(this.game, u), token: u._orderToken }]));
    }

    workerSourceMatches(ai, worker, from) {
        const seat = (this.aiControllers || []).find(c => c.aiPlayer === ai);
        const snapshot = seat && seat._shownWorkerPools;
        if (!snapshot) return OpenAIAIManager.workerJob(this.game, worker) === from;
        const seen = snapshot.get(worker);
        // Natural completion changes the job, but only an explicit order changes its
        // token. A newer order (including another call in this reply) wins.
        return !!seen && seen.job === from && seen.token === worker._orderToken;
    }

    static workerSource(value) {
        if (!OpenAIAIManager.given(value)) return null;
        const aliases = { onfood: 'food', onwood: 'wood', onstone: 'stone', ongold: 'gold', onfarms: 'farm', farms: 'farm' };
        const raw = String(value).toLowerCase().trim(), from = aliases[raw] || raw;
        return ['food','wood','stone','gold','farm','idle','scouting','moving','building','fighting'].includes(from) ? from : undefined;
    }

    newStats() {
        return {
            requests: 0,          // requests that returned or definitively failed
            latencies: [],        // ms per request that produced a response
            timeouts: 0,
            networkErrors: 0,
            contextOverflows: 0,  // request too big for the model's context (lost turn; endpoint fine)
            rateLimited: 0,       // 429 RESPONSES seen, retried or not (endpoint fine; the ACCOUNT is going too fast)
            rateLimitLost: 0,      // ...of those, TURNS the retry could not save. Two counters because one
                                   // cannot answer both questions: "how much am I being throttled" and "how
                                   // many turns did it actually cost me". A recovered 429 costs nothing.
            promptTokens: 0,      // cumulative token usage as reported by the provider
            completionTokens: 0,  // (0/0 when the endpoint doesn't report usage)
            parseFails: 0,        // response unusable: empty, truncated, or parser crashed
            truncatedReplies: 0,  // replies the PROVIDER stopped at the output cap, whether or
                                  // not anything usable survived. Not a subset of parseFails:
                                  // a reply cut mid-tool-call that still ran two actions is a
                                  // reply the model did not finish, and it used to read clean.
            noActionReturns: 0,   // model answered in prose with NO JSON action — nothing executed
            planOnlyUpdates: 0,  // successful planning turns, separate from game commands
            laneCount: 1,         // lanes this seat ran, so the summary can tell a clean
                                  // 2-lane pipeline from a seat that never had lanes at all
            laneRescued: 0,       // EXPERIMENTAL: rounds this seat PLAYED that a single-lane
                                  // seat would have forfeited -- one lane came back with
                                  // nothing playable and a sibling answered the round anyway.
                                  // The third benefit of staggering, after cadence and board
                                  // freshness, and the only one that pays out on the weak end
                                  // of the field: a reliable model has nothing to rescue.
                                  // Do NOT expect p^N. Measured 31%->24% and 64%->55% where
                                  // independence predicts 9% and 41% -- lane failures
                                  // CORRELATE, because one model meeting one prompt under one
                                  // overload spirals in both lanes at once.
            laneDropped: 0,       // EXPERIMENTAL: complete replies no round could take.
            laneDuplicates: 0,    // EXPERIMENTAL, rolling inference only. Orders dropped because
            laneDuplicatesBy: {}, // the thing had appeared after the board that lane was given.
                                  // Reported, never compensated: this is the price of the
                                  // pipeline, and it is also the instrument for choosing the
                                  // lane count. Blind siblings grow with N while the decision
                                  // gain grows sub-linearly, so the crossing point is where
                                  // these two curves meet — refund it and that signal is gone.
                                  // Measured at 7.8% of commands on the first two-lane match.
            actionsAttempted: 0,  // actions handed to executeAction
            turnsExecuted: 0,     // turns that ran at least one command. actionsAttempted
                                  // divided by this is commands-per-turn — reported beside
                                  // the success rate, never folded INTO it: a seat that
                                  // sends one safe command must not outrank one that sends
                                  // three and gets two right.
            actionsSucceeded: 0,  // executed OK
            actionsRejected: 0,   // understood but failed on a gate the state had SHOWN
                                  // the model — an avoidable mistake, and the only kind
                                  // successRate counts
            actionsContended: 0,  // understood but failed on something the state cannot
                                  // honestly forewarn (see UNFOREWARNED). Not scored:
                                  // held out of successRate's denominator entirely
            invalidActions: 0,    // unknown action name
            roundsMissed: 0,      // turn-based: rounds that resolved without this seat
                                  // because its answer ran past the deadline. A latency
                                  // fact, never an action — successRate cannot see it
            reasonsGiven: 0,      // decisions that included a non-empty reason
            actionCounts: {},     // attempted action name -> count
            workersTrained: 0     // train_unit attempts whose unitType was "worker".
                                  // actionCounts is keyed by action NAME, and since
                                  // villagers moved into train_unit that key alone can
                                  // no longer tell an economy move from a military one.
        };
    }

    // ---- Helpers for clear, complete error feedback to the model ----
    costString(cost) {
        const parts = [];
        ['food', 'wood', 'stone', 'gold'].forEach(r => { if (cost && cost[r]) parts.push(`${cost[r]} ${r}`); });
        return parts.length ? parts.join(', ') : 'nothing';
    }
    // Record a structured, localizable version of the outcome the decision log will
    // show in the MODEL's language. The English string the caller RETURNS is
    // unchanged and still goes to the model verbatim — this is display-only
    // metadata, read once per action in executeAction. Covered outcomes call this
    // right before returning; uncovered ones don't, and the log falls back to the
    // English text. See ui.renderOutcome / I18N_OUTCOMES.
    outcome(code, params) { this._pendingOutcome = { code, params: params || {} }; return true; }

    // Match-clock seconds, the clock the analyzer reads every transcript line against.
    matchSecondsNow() {
        const now = Date.now();
        return Math.max(0, Math.round((now - ((this.game && this.game._timeline && this.game._timeline.t0) || now)) / 1000));
    }
    // A transcript line saying that something the model did not choose changed what it
    // saw or did: a human's advice or pause, or the harness adapting its request. Written
    // and flushed at once rather than at match end, so a crash cannot lose it -- a result
    // whose record does not mark an assist reads as unassisted.
    noteChange(ai, entry) {
        try {
            const id = ai && (ai.id || ai);
            if (!this.transcripts || !id) return;
            this.transcripts.note(id, Object.assign({ at: Date.now(), matchSeconds: this.matchSecondsNow() }, entry));
            this.transcripts.flush(id);
        } catch (e) { /* recording must never break a turn */ }
    }
    // Step-stamped inputs (review #9): everything that changed an ARENA match's world --
    // a committed observation, a batch, a speed, a demotion -- at the step it took effect,
    // in order (seq), with the state hash it left. Enough to re-simulate the match and
    // certify it step by step. Not in Campaign, where a human's clicks are not recorded.
    noteInput(kind, playerId, payload = {}) {
        try {
            const g = this.game;
            if (!this.transcripts || !this.transcripts.matchId || !g || !g.clock || !g.spectatorMode) return;
            this._inputSeq = (this._inputSeq || 0) + 1;
            this.transcripts.noteInput(Object.assign({ type: 'input', kind, step: g.clock.stepNo, seq: this._inputSeq },
                playerId ? { playerId } : {}, payload, { stateHash: g.stateHash ? g.stateHash() : null }));
        } catch (e) { /* recording must never break a turn */ }
    }
    // A checkpoint every Game.CHECKPOINT_STEPS (b1048): no input, just the world as it
    // stands -- the whole-world hash noteInput adds, and the per-entity digest that lets a
    // re-simulation name what differs. Changes nothing; only recorded.
    noteCheckpoint() {
        const g = this.game;
        if (!this.transcripts || !this.transcripts.matchId || !g || !g.stateDigest) return;
        const digest = g.stateDigest();
        const n = Math.round(g.clock.stepNo / Game.CHECKPOINT_STEPS);
        if ((n - 1) % Game.CHECKPOINT_DETAIL_EVERY !== 0) for (const s of Object.values(digest.seats)) { delete s.u; delete s.b; }
        this.noteInput('checkpoint', null, { digest });
    }
    // The same for the match as a whole -- global pause and speed. It has no seat.
    noteMatchEvent(entry) {
        try {
            if (this.transcripts) this.transcripts.noteMatch(
                Object.assign({ type: 'match_event', at: Date.now(), matchSeconds: this.matchSecondsNow() }, entry));
        } catch (e) { /* recording must never break a turn */ }
    }
    // Counted on the seat, for the results: how often a human or the harness stepped in.
    countChange(controller, key) {
        const st = controller && controller.stats;
        if (st) st[key] = (st[key] || 0) + 1;
    }

    // Rejections the state cannot honestly forewarn, and which therefore must not count
    // against a model. Every OTHER rejection is now a gate the model was shown before it
    // acted — blockedBy, a published tally, or a rule in the system prompt — so trying
    // anyway is a real mistake and belongs in successRate. These four are not:
    //   trainerBusy        a trainer exists but is mid-production; flips every ~5s
    //   noWorkerIdleBuild  workers exist, all building or fighting; churns constantly
    //   noClearSpot        a placement search the model has no way to run
    //   assignAllCarrying  who is carrying a load is deliberately unpublished — it is
    //                      stale by the time an answer arrives (the carryingX lesson)
    // Each is something we CHOSE not to publish because publishing it would be a lie by
    // the time the model read it. Scoring a model for not knowing it would restore, in
    // the metric, exactly the unfairness the state was fixed to remove.
    //
    // A code that is not listed counts as avoidable. A metric that quietly forgives what
    // nobody has classified flatters every model equally and hides its own drift; being
    // counted is the error that gets noticed and fixed. Any new rejection outcome added
    // below must be triaged here.
    static get UNFOREWARNED() {
        // targetGone: the id WAS in the state this seat read, and the thing died while
        // it was thinking. Nothing in any snapshot could have warned it.
        // orderedUnitsGone: the same case seen from the other end. The HANDLES were in
        // friendlyUnits in the state this seat read, and every one of those units died
        // while it was thinking. A snapshot cannot forewarn that either.
        // assignIdleRaced: workers.idle said N when this seat read the state and says 0
        // now. Idle is the one worker pool that empties itself -- a dry node makes a
        // worker idle until the next pass reassigns it, 0.2-2s later -- so a seat that
        // asked for idle hands answered a true number that expired while it thought.
        // assignIdleFighting: the same pool emptied by an ambush. The seat could not
        // have known either; a worker hitting back is reclassified out of idle by
        // workerJob, and that happened after the snapshot went out.
        // Its sibling assignIdleTaken is deliberately NOT here: there the seat spent
        // the idle hands itself, earlier in the same reply, and could have counted.
        // laneResearchBusy: "research.current" said null when this seat read the state
        // and a different tech is running now. Only reachable with more than one lane --
        // a single-lane seat is the only thing that starts research, so a clash there is
        // its own doing and stays scored. Its sibling case, ordering the tech that is
        // now running, never arrives here at all: the intent is met, so it is reported
        // as the success it got.
        // assignFromRaced: workers.<pool> said N when this seat read the state and
        // says 0 now, and this reply's own calls do not account for all N. The
        // resource pools were assumed not to empty on their own -- true until a
        // sibling lane could empty them, and true again for the two cases that stay
        // scored: reading past a published zero, and spending the hands itself.
        return new Set(['trainerBusy', 'noWorkerIdleBuild', 'noClearSpot', 'assignAllCarrying',
                        'targetGone', 'orderedUnitsGone', 'assignIdleRaced', 'assignIdleFighting',
                        'laneResearchBusy', 'assignFromRaced']);
    }
    // ONE verdict per command, read by the results metrics and written to the transcript,
    // so the two can never disagree:
    //   ok          executed
    //   avoidable   refused on a gate the state had shown (actionsRejected)
    //   contended   refused on something no snapshot could forewarn (UNFOREWARNED)
    //   invalid     not a callable action: unknown name, wrong shape, unparsable call
    //   harnessFault the harness failed while carrying out a valid command
    static verdictFor(actionResult, code) {
        if (!String(actionResult || '').startsWith('[ERROR]')) return 'ok';
        // "not a string" is an invented shape rather than an invented name, but both are
        // the model failing to produce a callable action, and neither is a rejected move.
        if (/Unknown action/i.test(actionResult) || /must be the action NAME as a string/i.test(actionResult)) return 'invalid';
        return OpenAIAIManager.UNFOREWARNED.has(code) ? 'contended' : 'avoidable';
    }
    // Snapshot-grounded stale-state check: returns true when a command rejected live
    // was actually valid against the snapshot (`st`) the model received — minus any
    // resources/pop/entities consumed by earlier commands in the SAME turn (`priorCmds`).
    // Used both live (so actionsContended / transcript verdicts reflect world drift during
    // 5–180s think windows) and mirrored identically in WarEval (js/eval/ledger.js).
    static isStaleAgainstSnapshot(st, action, params, code, priorCmds = [], actionResult = '', requiredBuilding = null) {
        if (!st || typeof st !== 'object' || !code) return false;
        const p = params && typeof params === 'object' ? params : {};
        const prior = Array.isArray(priorCmds) ? priorCmds : [];
        const fb = Array.isArray(st.friendlyBuildings) ? st.friendlyBuildings : [];
        const fu = Array.isArray(st.friendlyUnits) ? st.friendlyUnits : [];
        const eu = Array.isArray(st.enemyUnits) ? st.enemyUnits : [];
        const eb = Array.isArray(st.enemyBuildings) ? st.enemyBuildings : [];
        const pop = st.population && typeof st.population === 'object' ? st.population : null;
        const wk = st.workers && typeof st.workers === 'object' ? st.workers : null;

        const hasFinishedTC = fb.some(b => b && b.type === 'town_center' && (!b.state || b.state === 'complete'));
        const unitCountByType = {};
        const unitHandles = new Set();
        let combatInState = 0;
        for (const u of fu) {
            if (!u) continue;
            const t = String(u.type || '').toLowerCase();
            if (t) unitCountByType[t] = (unitCountByType[t] || 0) + 1;
            if (u.id != null) unitHandles.add(String(u.id));
            if (u.handle != null) unitHandles.add(String(u.handle));
            if (t !== 'worker' && t !== 'priest' && t !== 'trebuchet') combatInState++;
        }
        const totalWorkers = wk && typeof wk.total === 'number' ? wk.total : (unitCountByType.worker || 0);

        switch (code) {
            case 'noEngineer':
                return typeof WarSnapshot !== 'undefined' && WarSnapshot.engineerAvailable(st, action, p, prior);
            case 'cannotAfford':
                return typeof WarSnapshot !== 'undefined' && WarSnapshot.affordable(st, action, p, prior);
            case 'populationHardCap':
            case 'populationLimit': {
                if (!pop || typeof pop.used !== 'number' || typeof pop.capacityNow !== 'number') return false;
                const priorTrains = prior.filter(c => c && c.action === 'train_unit' && c.ok !== false)
                    .reduce((s, c) => s + Math.max(1, Number((c.params && c.params.count) || 1) || 1), 0);
                return (pop.used + priorTrains) < pop.capacityNow;
            }
            case 'noTCTrain':
            case 'noTCWorkers':
                return hasFinishedTC;
            case 'unitBuildingNotBuilt': {
                let req = requiredBuilding;
                if (!req && actionResult) {
                    const m = String(actionResult).match(/requires ([a-z_]+), not built/i);
                    if (m) req = m[1];
                }
                if (req && fb.some(b => b && b.type === req)) return true;
                const ut = p.unitType ? String(p.unitType) : null;
                if (ut && st.units && Array.isArray(st.units.trainable)) {
                    if (st.units.trainable.some(x => x && (x === ut || x.id === ut || x.type === ut))) return true;
                }
                return false;
            }
            case 'buildingUnderConstr': {
                let req = requiredBuilding;
                if (!req && actionResult) {
                    const m = String(actionResult).match(/\[ERROR\]\s*([a-z_]+):\s*still under construction/i);
                    if (m) req = m[1];
                }
                return !!(req && fb.some(b => b && b.type === req && (!b.state || b.state === 'complete')));
            }
            case 'nothingToRepair':
            case 'noDamagedNear': {
                const damaged = fb.filter(b => b && b.healthPct != null && b.healthPct < 100);
                if (!damaged.length) return false;
                if (code === 'nothingToRepair') return true;
                const tx = Number(p.targetX), tz = Number(p.targetZ);
                if (Number.isFinite(tx) && Number.isFinite(tz)) {
                    return damaged.some(b => b.x != null && b.z != null && ((b.x - tx) * (b.x - tx) + (b.z - tz) * (b.z - tz)) <= 3600);
                }
                return true;
            }
            // The state still listed the node the order names (b1567): it ran out since.
            case 'assignNodeUsedUp':
                return !!OpenAIAIManager.nodeShownAt(st, p);
            // The state still showed a building there (b1452): it fell while the seat thought.
            case 'noBuildingThere':
                return fb.some(b => b && (b.x - Number(p.targetX)) * (b.x - Number(p.targetX)) + (b.z - Number(p.targetZ)) * (b.z - Number(p.targetZ)) <= 9);
            case 'noMilitaryMove':
            case 'noMilitaryAttack':
                return combatInState > 0;
            case 'moveNoMatch':
            case 'attackNoMatch': {
                if (Array.isArray(p.unitIds) && p.unitIds.length) {
                    return p.unitIds.some(id => unitHandles.has(String(id).replace(/^#/, '')));
                }
                if (p.units && typeof p.units === 'object') {
                    return Object.keys(p.units).some(k => {
                        const t = String(k).trim().toLowerCase();
                        return (unitCountByType[t] || 0) > 0 || (t === 'infantry' || t === 'cavalry' || t === 'ranged' ? combatInState > 0 : false);
                    });
                }
                return false;
            }
            case 'noUnitExplore': {
                if (Array.isArray(p.unitIds) && p.unitIds.length) {
                    return p.unitIds.some(id => unitHandles.has(String(id).replace(/^#/, '')));
                }
                const pt = p.unitType ? String(p.unitType).trim().toLowerCase() : null;
                if (pt) return (unitCountByType[pt] || 0) > 0;
                return fu.length > 0;
            }
            case 'noUnitDelete': {
                const priorDel = prior.some(c => c && c.action === 'delete_unit' && c.ok !== false);
                if (priorDel) return false;
                const ut = String(p.unitType || 'worker').trim().toLowerCase();
                return (unitCountByType[ut] || 0) > 0;
            }
            case 'noBuildingDestroy': {
                const priorDes = prior.some(c => c && c.action === 'destroy_building' && c.ok !== false);
                if (priorDes) return false;
                const bt = p.buildingType ? String(p.buildingType) : null;
                return !!(bt && fb.some(b => b && b.type === bt));
            }
            // Refused only when not one worker is left alive (b1456), so a worker in the state
            // means they died since -- whatever their job was, unless this reply deleted them.
            case 'noWorkersBuild':
                return totalWorkers > prior.filter(c => c && c.action === 'delete_unit' && c.ok !== false
                    && String((c.params && c.params.unitType) || 'worker').trim().toLowerCase() === 'worker')
                    .reduce((n, c) => n + Math.max(1, Number(c.params && c.params.count) || 1), 0);
            case 'noWorkersRepair':
            case 'noWorkersReassign':
            case 'noWorkersForFarms': {
                if (totalWorkers <= 0) return false;
                const free = wk ? ((wk.idle || 0) + (wk.food || 0) + (wk.wood || 0) + (wk.gold || 0) + (wk.stone || 0)) : totalWorkers;
                if (free <= 0) return false;
                // Only forgive as world-drift if no earlier command in the same turn already reassigned/consumed workers
                const priorWorkerCmd = prior.some(c => c && c.ok !== false
                    && (c.action === 'assign_workers' || c.action === 'build_structure' || c.action === 'repair_building'));
                return !priorWorkerCmd;
            }
            case 'targetNotFound':
            case 'targetOutOfSight': {
                const tid = p.targetId != null ? String(p.targetId) : '';
                if (!tid) return false;
                if (eu.some(u => u && String(u.id) === tid && u.visible !== false)) return true;
                if (eb.some(b => b && String(b.id) === tid)) return true;
                return false;
            }
            case 'assignFromEmpty': {
                const src = p.from || p.source;
                if (!src || !wk || typeof wk[src] !== 'number' || wk[src] <= 0) return false;
                const priorFrom = prior.some(c => c && c.action === 'assign_workers' && c.ok !== false);
                return !priorFrom;
            }
            case 'alreadyResearching': {
                // A state that says nothing of research shows no free slot either (b1287):
                // the ledger read this so, and the two are one question.
                if (st.research == null) return false;
                const running = !!(st.research && st.research.current);
                if (running) return false;
                const priorRes = prior.some(c => c && c.action === 'research_tech' && c.ok !== false);
                return !priorRes;
            }
            default:
                return false;
        }
    }
    // The resource node a state listed at an order's coordinates, with something in it. They
    // are rounded there, as inferWorkerResource reads them.
    static nodeShownAt(st, p) {
        const x = Number(p.targetX), z = Number(p.targetZ);
        return (st.nearestNodes || []).find(n => n && n.amount > 0 && WarMath.hypot(n.x - x, n.z - z) <= 1) || null;
    }
    // What the order needed stood in the state the seat read and is gone now: the sentence
    // that says so, or '' (b1456). "matched none of your units (own none)" and "requires
    // barracks, not built" told a seat whose base had just fallen that it had the name wrong.
    static lostSinceShown(st, ai, params, code, prior = [], requiredBuilding = null) {
        // What this same reply gave up itself was not lost to anyone.
        if (prior.some(c => c && c.ok !== false && (c.action === 'delete_unit' || c.action === 'destroy_building'))) return '';
        const say = what => ` The state you read still showed ${what}, lost before this order landed. This does not count against you.`;
        // A node is not lost to anybody: it ran out (b1567).
        if (code === 'assignNodeUsedUp') {
            const n = OpenAIAIManager.nodeShownAt(st, params);
            return n ? ` The state you read still showed ${n.amount} in it; it ran out before this order landed. This does not count against you.` : '';
        }
        // A repair for what fell since (b1459). Not a trebuchet: one gone from its site may be
        // finished and on its wheels.
        if (code === 'noBuildingThere') {
            const b = (st.friendlyBuildings || []).find(e => e && WarMath.hypot(e.x - Number(params.targetX), e.z - Number(params.targetZ)) <= 3);
            return b && !/trebuchet/.test(b.type) ? say(`your ${b.type} there`) : '';
        }
        const bld = code === 'unitBuildingNotBuilt' ? requiredBuilding : /^noTC(Train|Workers)$/.test(code) ? 'town_center' : null;
        if (bld) {
            return (st.friendlyBuildings || []).some(b => b && b.type === bld && (!b.state || b.state === 'complete'))
                && !(ai.buildings || []).some(b => b.type === bld && b.health > 0) ? say(`a finished ${bld}`) : '';
        }
        const shown = {};
        (st.friendlyUnits || []).forEach(u => { if (u && u.type) shown[u.type] = (shown[u.type] || 0) + 1; });
        const named = params.units && typeof params.units === 'object' ? Object.keys(params.units)
            : code === 'noUnitExplore' && params.unitType ? [params.unitType] : null;
        const types = /^noWorkers/.test(code) ? ['worker']
            : named && named.length ? named.map(t => String(t).trim().toLowerCase())
            : /^noMilitary/.test(code) ? Object.keys(shown).filter(t => t !== 'worker') : [];
        const lost = types.filter(t => shown[t] && !(ai.units || []).some(u => u.type === t && u.health > 0));
        return lost.length ? say(lost.map(t => `${t}×${shown[t]}`).join(', ')) : '';
    }

    static hasAnyShownFriendlyHandle(st, unitIds) {
        if (!st || !Array.isArray(st.friendlyUnits) || !Array.isArray(unitIds) || !unitIds.length) return true;
        const handles = new Set();
        for (const u of st.friendlyUnits) {
            if (!u) continue;
            if (u.id != null) handles.add(String(u.id));
            if (u.handle != null) handles.add(String(u.handle));
        }
        return unitIds.some(id => handles.has(String(id).replace(/^#/, '')));
    }
    // The command's outcome as the transcript records it: position, action, code, verdict.
    noteOutcome(controller, entry) {
        (controller._turnOutcomes || (controller._turnOutcomes = [])).push(entry);
        // The latest one alone, for a caller that runs commands one by one and keeps its
        // own record (the platform server's submit).
        controller._lastOutcome = entry;
    }
    takeOutcomes(controller) {
        const list = (controller._turnOutcomes || []).map((o, i) => Object.assign({ n: i + 1 }, o));
        controller._turnOutcomes = [];
        controller._turnPriorCmds = [];
        return list;
    }

    // haveString / haveObj lived here: the player's stock as a sentence and as an object,
    // built for the four affordability rejections and used nowhere else. Both are gone
    // with the tail they served. The state hands the model its own resources block and
    // the price of every unit, building, tech and age before it acts -- quoting either
    // back inside the refusal was the state read aloud, not information.
    //
    // Idle workers spent by an earlier call in THIS turn. Counted at each site that
    // takes one; an unaccounted site only ever undercounts, which fails safe -- the
    // rejection then falls back to stating the pool is empty rather than charging the
    // model for something it did not do.
    noteIdleTaken(ai, n) {
        if (!n) return;
        const c = (this.aiControllers || []).find(x => x.aiPlayer === ai);
        if (c) c._idleTaken = (c._idleTaken || 0) + n;
    }

    // The same tally for EVERY pool, so an empty one can say whether this reply emptied
    // it. Found the same way and kept on the seat for the same reason: the refusal that
    // reads it has no controller in scope and looks the player up.
    //
    // pulledCounts is what normalises the puller's own labels ("from wood", "farming")
    // into pool names; scouting is the one it renames, so it is put back here rather
    // than teaching a fourth vocabulary about the other three.
    notePulledFrom(ai, pulledFrom) {
        const counts = this.pulledCounts(pulledFrom);
        if (!counts || !Object.keys(counts).length) return;
        const c = (this.aiControllers || []).find(x => x.aiPlayer === ai);
        if (!c) return;
        const acc = c._pulledThisTurn || (c._pulledThisTurn = {});
        Object.keys(counts).forEach(k => {
            const pool = (k === 'scout') ? 'scouting' : k;
            acc[pool] = (acc[pool] || 0) + counts[k];
        });
    }
    // Convert a worker "pulledFrom" label map (idle / scouting / repairing / farming
    // / spare / "from wood") into the {idle,scout,repair,farm,spare,<resource>} shape
    // the log localizes (resource keys → the resource word, the rest → a pull label).
    pulledCounts(pulledFrom) {
        const out = {};
        Object.keys(pulledFrom || {}).forEach(k => {
            const key = k === 'scouting' ? 'scout' : k === 'repairing' ? 'repair' : k === 'farming' ? 'farm'
                : k.startsWith('from ') ? k.slice(5) : k;
            out[key] = (out[key] || 0) + pulledFrom[k];
        });
        return out;
    }
    // Which building type trains a given unit (for precise "build X first" messages)
    requiredBuildingForUnit(unitType, civilization = null) {
        if (unitType === 'worker') return 'town_center';
        if (typeof BUILDING_TRAIN_TIERS !== 'undefined') {
            for (const bld of Object.keys(BUILDING_TRAIN_TIERS)) {
                for (const list of Object.values(BUILDING_TRAIN_TIERS[bld])) {
                    if (Array.isArray(list) && list.includes(unitType)) return bld;
                }
            }
        }
        // Civ-unique units (Greek hoplite, Egypt's horse carriage) are NOT in the
        // shared tier table — they carry their own trainAt. Without this the staged
        // research→build→advance error chain was skipped for exactly the units a
        // model is least likely to understand, and they fell through to a bare
        // "no building available" instead.
        if (civilization && typeof getCivilization === 'function') {
            const u = ((getCivilization(civilization) || {}).uniqueUnits || [])
                .find(x => x.id === unitType);
            if (u && u.trainAt) return u.trainAt;
        }
        // Priests and workers come from buildings with a static trainOptions list
        // rather than an age-tiered one.
        if (typeof BUILDING_DEFS !== 'undefined') {
            for (const bld of Object.keys(BUILDING_DEFS)) {
                const def = getBuildingDef(bld);
                if (def && Array.isArray(def.trainOptions) && def.trainOptions.includes(unitType)) return bld;
            }
        }
        return null;
    }

    // ---- Map grid ("A1".."G7") -------------------------------------------------
    // Columns A..G run west→east (x), rows 1..7 north→south (z). One label instead
    // of a (row, col) pair or a pair of coordinate arrays: every intermediate form
    // we tried invited a transposition that was legal, silent and wrong — a mirrored
    // target is still a valid map position, so nothing could ever report it.
    tileLabel(row, col) {
        return String.fromCharCode(65 + col) + (row + 1);
    }

    // "c5" / "C5" → {row, col}, or null. Deliberately strict about SHAPE (letter then
    // digit) so "5C" fails loudly rather than being quietly reinterpreted.
    parseTile(label, T) {
        const m = /^\s*([A-Za-z])\s*(\d+)\s*$/.exec(String(label || ''));
        if (!m) return null;
        const col = m[1].toUpperCase().charCodeAt(0) - 65;
        const row = parseInt(m[2], 10) - 1;
        if (!(col >= 0 && col < T && row >= 0 && row < T)) return null;
        return { row, col };
    }

    // The centre of a tile label ("C5"), or null when it is not one. A move's
    // destination, so the plain centre -- explore's aim at unseen ground is a scouting
    // choice that belongs to explore.
    tileCentre(game, label) {
        const T = game.EXPLORE_TILES || 7;
        const t = this.parseTile(label, T);
        if (!t) return null;
        const size = (game.terrain && game.terrain.size) || 800, cell = size / T;
        return { x: -size / 2 + (t.col + 0.5) * cell, z: -size / 2 + (t.row + 0.5) * cell };
    }

    // Which tile is this world position in?
    tileAt(game, x, z) {
        return game.tileLabelAt(x, z);
    }

    // The tiles this player actually holds, busiest first, for error messages that
    // want to anchor the model ("your bases are in D1, G7"). Never a centroid: with
    // two bases that averages to a tile it owns nothing in.
    baseTilesString(ai, game) {
        const counts = {};
        (ai.buildings || []).forEach(b => {
            const k = this.tileAt(game, b.x, b.z);
            counts[k] = (counts[k] || 0) + 1;
        });
        const tiles = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
        return tiles.length ? tiles.join(', ') : '(you hold no tiles — you have no buildings left)';
    }

    // A point inside tile {row,col}, inset so the scout sits well within the tile
    // rather than straddling its border. Random rather than the centre on purpose:
    // one stop reveals only a few percent of a 114-unit tile, so repeated explores
    // of the same tile need to land in different parts of it to fill it in.
    pointInTile(game, row, col, inset, owner) {
        const T = game.EXPLORE_TILES || 7;
        const size = (game.terrain && game.terrain.size) || 800;
        const cell = size / T, half = size / 2;

        // Aim at the DARKEST cell this owner has in the tile, not at a random point in
        // it. The old aim was inset by the scout's own vision radius so it never stood
        // near an edge -- which put a tile's corner cells out of reach, since from an
        // inset corner the corner itself is vision*sqrt(2) away. One match sent 91
        // scouts at C5 and left it stuck at 34 of 36 cells for three hours of game
        // time, every reply ending "expect to send scouts there again".
        //
        // This is not the harness playing. The model asked to explore C5; walking to
        // the part of C5 it has not seen is what that order MEANS, where a random point
        // mostly re-swept ground it already had.
        //
        // Unwalkable cells are skipped: a scout aimed into the sea is held at the
        // shoreline by keepUnitsAshore and would leave that cell dark forever, which is
        // the same loop wearing different clothes.
        const G = game.EXPLORE_GRID || 42;
        const S = Math.max(1, Math.round(G / T));
        const cw = size / G;
        const seen = owner && owner._explored;
        if (seen) {
            let bestVal = Infinity, cands = [];
            for (let z = row * S; z < (row + 1) * S; z++) {
                for (let x = col * S; x < (col + 1) * S; x++) {
                    const cx = -half + (x + 0.5) * cw, cz = -half + (z + 0.5) * cw;
                    if (game.terrain && game.terrain.isWalkable && !game.terrain.isWalkable(cx, cz)) continue;
                    const v = seen[z * G + x] || 0;
                    if (v < bestVal) { bestVal = v; cands = [[cx, cz]]; }
                    else if (v === bestVal) cands.push([cx, cz]);
                }
            }
            // bestVal >= 1 means every reachable cell is already seen; fall through to
            // the old behaviour so a re-sweep for enemies still spreads out.
            if (cands.length && bestVal < 1) {
                const [cx, cz] = cands[Math.floor(game.rand(owner, 'explore') * cands.length)];
                // Jitter inside the cell so two scouts at one cell do not stack.
                return game.clampToMap(cx + (game.rand(owner, 'explore') - 0.5) * cw * 0.6,
                                       cz + (game.rand(owner, 'explore') - 0.5) * cw * 0.6);
            }
        }
        const pad = Math.min(inset || 0, cell / 2 - 1);
        const x0 = col * cell - half + pad, x1 = (col + 1) * cell - half - pad;
        const z0 = row * cell - half + pad, z1 = (row + 1) * cell - half - pad;
        return game.clampToMap(x0 + game.rand(owner, 'explore') * (x1 - x0), z0 + game.rand(owner, 'explore') * (z1 - z0));
    }

    // Every unit this civilization can EVER train: the id, the building that makes
    // it, and the earliest age it appears. Mirrors buildingTrains() deliberately —
    // per-age tier options first, static trainOptions as the fallback — so the
    // vocabulary we ADVERTISE cannot drift from the one the executor ACCEPTS.
    // Civ uniques and exclusions come along for free, because
    // getTrainOptionsForBuilding already resolves both (Egypt fields horse
    // carriages and NO generic cavalry; a model could not have known that).
    trainableUnitsFor(civilization) {
        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        // town_center is in here because the executor has always accepted
        // {"unitType":"worker"} — buildingTrains() special-cases it — while this list
        // advertised only the military hosts. The one action that could reach a
        // villager was therefore the only one a model was told about. Exactly the
        // drift the comment above warns against, on the line that warns about it.
        const hosts = ['town_center', 'barracks', 'archery_range', 'stable', 'temple', 'academy'];
        const seen = new Map();
        const civTree = ((typeof getCivilization === 'function'
            ? getCivilization(civilization) : null) || {}).techTree || {};
        hosts.forEach(bt => {
            const def = (typeof getBuildingDef === 'function') ? getBuildingDef(bt) : null;
            // A host this civilization can NEVER build advertises units it can never
            // train. Greece has no "horseback" tech, so it has no stable — yet this
            // list handed a Greek player scout_cavalry, cavalry and heavy_cavalry, and
            // trainableListString repeated them inside the very error that refuses one.
            // buildableStructures has always applied this filter; the unit vocabulary
            // never did, which is the same advertise/accept drift pointing outward.
            if (def && def.requiresTech && !civTree[def.requiresTech]) return;
            const floor = (def && def.requiredAge) || 'stone';
            ageOrder.forEach(age => {
                // A unit can't predate the building that trains it: the temple is a
                // bronze-age structure, so its priest is bronze, not stone.
                if (ageOrder.indexOf(age) < ageOrder.indexOf(floor)) return;
                let opts = (typeof getTrainOptionsForBuilding === 'function')
                    ? getTrainOptionsForBuilding(bt, age, civilization) : null;
                if (!opts || !opts.length) opts = (def && def.trainOptions) || [];
                opts.forEach(id => { if (!seen.has(id)) seen.set(id, { id, at: bt, age }); });
            });
        });
        return [...seen.values()];
    }

    // The trainable vocabulary as one line, grouped by the building that makes it.
    // This is what an [ERROR] owes the model when it guesses a unit name wrong.
    trainableListString(ai) {
        const list = this.trainableUnitsFor(ai.civilization);
        if (!list.length) return 'Your civilization trains no units.';
        const byHost = {};
        list.forEach(u => { (byHost[u.at] = byHost[u.at] || []).push(u.id); });
        const parts = Object.entries(byHost).map(([host, ids]) => `at ${host} — ${ids.join(', ')}`);
        return `Your civilization can train: ${parts.join('; ')}.`;
    }

    // True if a finished building of the right type/age can produce this unit.
    buildingTrains(b, unitType, age, civilization) {
        if (b.type === 'town_center') return unitType === 'worker';
        let opts = (typeof getTrainOptionsForBuilding === 'function') ? getTrainOptionsForBuilding(b.type, age, civilization || b.civilization) : null;
        if (!opts || !opts.length) opts = b.trainOptions || [];
        return opts.includes(unitType);
    }

    // --- Timing helpers: the model can't see the on-screen progress bars, so we
    // tell it how long timed actions take and how much is left. ---
    // Every duration the model is told is REAL seconds, not game seconds.
    //
    // The two were the same until the speed control existed, and then quietly stopped
    // being: matchSeconds, averageSecondsBetweenTurns and secondsToAnswer are all
    // measured with Date.now(), while build, research, travel and the Wonder hold are
    // game time. At 2x a model was told "60s to build" and given a turn every 10s, and
    // planned six turns of work into the three it actually had.
    //
    // Real seconds is the right unit to normalise ON, because it is the clock the
    // model's own cadence runs on — turn-counting is what these numbers are FOR.
    // effectiveSimSpeed, not simSpeed, so the Wonder lock is reflected: once one
    // stands the game really is back to 1x and everything really does take longer.
    realSecs(gameMs) {
        const sp = (this.game && this.game.effectiveSimSpeed) ? this.game.effectiveSimSpeed() : 1;
        return Math.max(0, Math.ceil((gameMs || 0) / 1000 / (sp || 1)));
    }

    secsLeft(progress, duration) {
        return this.realSecs((duration || 0) - (progress || 0));
    }
    // Seconds for a unit to walk to (tx,tz). Matches the game loop's speed*3 u/s.
    // Hold a group to its slowest member, or release it. Returns what to tell the model.
    //
    // Optional on purpose. Skipping it is not an oversight to be corrected -- it buys a
    // faster arrival for the quick half of a force and pays for it by arriving piecemeal,
    // and choosing that is a real decision about a real trade. The harness does not make
    // it; it just does what was asked and says which was done.
    //
    // The slowest is computed from `speed`, never from moveSpeedOf: reading the effective
    // speed would let one held march set the pace for the next one, and a force that was
    // slowed once would keep slowing itself for the rest of the game.
    // ---- Marching formations -------------------------------------------------
    // Slots in MARCH-RELATIVE coordinates: +f is the direction of travel, +r is to
    // its right. Rotated into world space by the caller, so a shape is defined once
    // and works whichever way the army is pointed.
    //
    // Shapes govern the approach; standing orders restore them after combat.
    // Distance between neighbouring slots. Chosen by looking at twenty real units
    // standing in each shape rather than at the arithmetic, because a number of world
    // units means nothing until two soldiers are that far apart on screen.
    //
    // Three constants have to stay in order here:
    //   SEPARATION_DIST         1.2  same-owner units shove each other below this
    //   FORMATION_SPACING       2    where neighbours are placed
    //   UNIT_BUILDING_CLEARANCE 4.5  how far a building pushes a unit out
    //
    // 2 sits 1.67x above the shove threshold, so a formed-up body never fights its own
    // separation -- which is the pinned-and-vibrating failure, manufactured on purpose.
    // It reads as a cohort rather than a scattering.
    //
    // What made 2 look wrong at first was not the distance. It was cavalry standing
    // shoulder to shoulder INSIDE a rank of foot, which no army has ever done; the
    // horse went to the wings and the spacing stopped being the problem. Worth
    // remembering before anyone widens this again to fix a look.
    //
    // At 4 the shapes were needlessly large -- a twenty-man line was 20 wide, wider
    // than most gaps between buildings, which is why lines snagged on clearance rings.
    static get FORMATION_SPACING() { return 2; }
    // A trebuchet's place in a formation (b1110): its own row, this far apart and this
    // far behind the last rank -- an engine is several times a soldier's width.
    static get SIEGE_SPACING() { return 7; }
    static get SIEGE_GAP() { return 5; }
    // "ranged_back" was the name of a shape and, to a model reading a list, the name
    // of the only shape that keeps its shooters out of the fight. Across 46 saved
    // transcripts it took 56% of every formation ever chosen, line took 41%, block one
    // pick, and wedge was never chosen ONCE. It did not win an argument about tactics;
    // it won because the other three sounded like they were missing something.
    //
    // They are not, and now they really are not: every shape keeps the shooters out of
    // the contact rank and puts the horse on the wings. What this one alone has is the
    // GAP -- an empty rank between the melee and the shooters -- so it is named for
    // that. A screen is a body put in front of another to keep it out of the first
    // clash, which is the whole idea.
    // Gates that mean "not yet", as against "not right now". A unit whose only
    // problem is money is still a trainable unit; one with no building to train it in
    // is not, however rich you are.
    static get STRUCTURAL_BLOCKS() { return ['age', 'tech', 'host', 'alreadyBuilt', 'builder']; }

    // Partition a state list (array, or the units' host->age->entries object) into the
    // things that can be ordered and the things that cannot, keyed { <openName>, blocked }.
    // How far a unit, tower or trebuchet shoots -- a priest: heals -- in map units, for the
    // state's "reach" wherever one is listed (asp67, 28 Oct: the trebuchet's 50 was only in
    // the prompt, and Hermes quoted it as 80). Contact weapons, melee at 0.5 to 2, carry none.
    static reachOf(range) { return (typeof range === 'number' && range >= 3) ? Math.round(range * 10) / 10 : null; }
    static withReach(range) { const r = OpenAIAIManager.reachOf(range); return r != null ? { reach: r } : {}; }
    // What a unit of this type would be if trained now, for the catalog (asp67, 28 Oct: "the
    // model should know what it has at its disposal"): its civilization's definition with
    // the seat's researched bonuses, as applyResearchedBonusesToUnit gives them at spawn,
    // and the sight the game gives it (unitVision). Speed in map units per second
    // (shownSpeed), so a seat can time a march against a countdown.
    catalogStats(ai, id, def) {
        if (!def) return {};
        const probe = { type: id, unitType: def.unitType || def.type, range: def.range, attack: def.attack || 0,
            health: def.health || 0, maxHealth: def.health || 0, speed: def.speed || 0, ...(def.visionBonus ? { visionBonus: def.visionBonus } : {}) };
        const g = this.game;
        if (g && typeof g.applyResearchedBonusesToUnit === 'function') { try { g.applyResearchedBonusesToUnit(probe, ai); } catch (e) { /* the definition's stats then */ } }
        const r1 = v => Math.round(v * 10) / 10;
        const sight = g && typeof g.unitVision === 'function' ? g.unitVision(probe) : null;
        return { hp: Math.round(probe.maxHealth), attack: r1(probe.attack), ...OpenAIAIManager.withReach(probe.range),
            ...(sight != null ? { sight: r1(sight) } : {}), speed: this.shownSpeed(probe.speed) };
    }

    // A unit's speed as a seat reads it: map units per second of the countdowns and ETAs it
    // is given (asp67, 4 Dec 2026). The stat itself is a multiple of a
    // worker's pace: the game loop moves a unit speed * 3 map units per game second, and at
    // normal pace a second of the seat's clock is NORMAL_SIM_SPEED game seconds (realSecs).
    // Shown as the bare stat, a militia's 1.1 read as map units per second: a seat 587 units
    // from a shrine with 256 s left reckoned 534 s and gave up a march of 89 s. At the pace
    // the match runs at now, as every ETA is (b1450). It was fixed at normal pace until then,
    // and matches are mostly played at twice that: seats planned with half the real speed.
    // The stat inside the game is unchanged.
    shownSpeed(speed) {
        const g = this.game;
        const pace = (g && g.effectiveSimSpeed ? g.effectiveSimSpeed() : 0) || (typeof Game !== 'undefined' && Game.NORMAL_SIM_SPEED) || 2;
        return Math.round((speed || 0) * 3 * pace * 100) / 100;
    }

    static splitByBlock(src, openName) {
        const isBlocked = e => (e.blockedBy || []).some(b => OpenAIAIManager.STRUCTURAL_BLOCKS.indexOf(b) >= 0);
        const strip = e => { const o = Object.assign({}, e); if (!(o.blockedBy || []).length) delete o.blockedBy; return o; };
        if (Array.isArray(src)) {
            return { [openName]: src.filter(e => !isBlocked(e)).map(strip),
                     blocked:    src.filter(isBlocked) };
        }
        const open = {}, blocked = {};
        Object.entries(src || {}).forEach(([host, byAge]) => {
            Object.entries(byAge || {}).forEach(([age, list]) => {
                const o = list.filter(e => !isBlocked(e)).map(strip);
                const b = list.filter(isBlocked);
                if (o.length) ((open[host] = open[host] || {})[age] = o);
                if (b.length) ((blocked[host] = blocked[host] || {})[age] = b);
            });
        });
        return { [openName]: open, blocked };
    }

    static get FORMATIONS() { return ['line', 'wedge', 'block', 'screen']; }

    // Old name, still answered. A model that learned "ranged_back" from anywhere gets
    // the shape rather than an error, and the transcripts already recorded under it
    // stay readable by the code that reads the new ones.
    static get FORMATION_ALIASES() { return { ranged_back: 'screen' }; }

    formationSlots(units, shape) {
        const S = OpenAIAIManager.FORMATION_SPACING;
        const out = new Map();
        // Use combat range for shooters; support belongs in the same ranks even
        // if its healing range changes. A formation slot never makes it a fighter.
        // An engineer (b1110) marches with the priests in the rear: weak, and there to
        // build, not to hold the line.
        const isRanged = u => u?.unitType === 'support' || u?.type === 'engineer' || ((u && u.range) || 0) > 1;
        // Every shape fills its ranged group front-first. Sort support last so
        // priests get the rear slots without a separate placement rule per shape.
        const isSupport = u => !!(u && (u.unitType === 'support' || u.type === 'engineer'));
        // Horse is its own arm. Every shape here sorted by "can it shoot", which put
        // cavalry shoulder to shoulder inside a rank of foot -- the one detail that
        // made a formed-up body look wrong on screen. They ride on the WINGS, level
        // with the front: what it looks like in every painting of a battle line, and
        // what their speed is actually for.
        const isCav = u => !!(u && u.unitType === 'cavalry');
        // Trebuchets march in a row of their own behind the body (b1110): packed into the
        // shooters' ranks at a soldier's spacing, two engines several times a soldier's
        // width overlapped each other and everyone beside them -- "a flock of hooligans,
        // not a formation" (asp67).
        const isSiege = u => !!(u && u.unitType === 'siege');
        let degenerate = null;
        const siege = units.filter(isSiege);
        units = units.filter(u => !isSiege(u));
        let cav   = units.filter(isCav);
        let melee = units.filter(u => !isRanged(u) && !isCav(u));
        const shot  = units.filter(isRanged)
            .sort((a, b) => (isSupport(a) ? 1 : 0) - (isSupport(b) ? 1 : 0));
        // Wings need a body to flank. An all-horse force has no foot to stand beside,
        // so there the horse IS the line and takes the shape it would otherwise escort.
        if (!melee.length) { melee = cav; cav = []; }
        const bodyN = melee.length + shot.length;

        // Fill `list` into `rows` ranks starting at rank `from`, centred on the axis of
        // march. Front rank first, so a half-filled formation is short at the BACK
        // rather than ragged at the front where it meets somebody.
        const ranks = (list, rows, from) => {
            if (!list.length) return 0;
            // Depth is asked for, width is earned. Three ranks of three men is a block;
            // three ranks of ONE man is a queue, and a queue is what a small force got,
            // because the rank count was taken literally however few there were to fill
            // it. A single file is the worst possible shape here: it is the longest way
            // to route a group past a building ring, and it is the shape that was seen
            // snagging on exclusion zones. So the requested depth is capped by what the
            // numbers can actually fill at a decent frontage.
            const useRows = Math.max(1, Math.min(rows,
                Math.ceil(list.length / OpenAIAIManager.FORMATION_MIN_WIDTH)));
            const w = Math.ceil(list.length / useRows);
            list.forEach((u, i) => {
                const row = Math.floor(i / w), col = i % w;
                // Each rank centres on its OWN count, so a short back rank sits behind
                // the middle of the one in front instead of hanging off its left.
                const inRow = Math.min(w, list.length - row * w);
                out.set(u, { f: -(from + row) * S, r: (col - (inRow - 1) / 2) * S });
            });
            return Math.ceil(list.length / w);   // ranks actually laid, not asked for
        };

        if (shape === 'line') {
            // Two deep. One rank is the widest front a given number of units can have,
            // which is what put outer slots into the sea and across half a village; two
            // halves the width for a shape that still reads as a line.
            //
            // Those two ranks are the MELEE, and the shooters form up behind them. What
            // stood here laid the whole army out in array order and never looked at what
            // anything was, so who screened whom came down to the order units happened
            // to sit in -- list the shooters first and both priests stood in the rank
            // that takes the charge. Same order, same shape, different casualties, and
            // nothing the model could see or control. A line is a line of TROOPS.
            const meleeRows = ranks(melee, 2, 0);
            ranks(shot, 2, meleeRows || 0);
        } else if (shape === 'wedge') {
            // A FILLED triangle, point forward: rank k holds k+1. Melee fills from the
            // point back, so the tip is what closes; the shooters land in the wide rear
            // ranks, which is where a triangle has room for them anyway.
            const order = melee.concat(shot);
            let i = 0, k = 0;
            while (i < order.length) {
                const wide = Math.min(k + 1, order.length - i);
                for (let j = 0; j < wide; j++) {
                    out.set(order[i + j], { f: -k * S, r: (j - (wide - 1) / 2) * S });
                }
                i += wide; k++;
            }
        } else if (shape === 'block') {
            // Deep and square-ish, with the shooters on BOTH flanks and the melee in
            // the middle: a column that can be hit from either side and answers with
            // its own edges. Five deep once there are enough to fill it, four below.
            const depth = bodyN >= 20 ? 5 : 4;
            const cols = Math.max(1, Math.ceil(bodyN / depth));
            // Column order from the outside in, so the shooters -- laid first -- take
            // the flanks and the melee fills what is left, the middle.
            const mid = (cols - 1) / 2;
            const byEdge = Array.from({ length: cols }, (_, c) => c)
                .sort((a, b) => Math.abs(b - mid) - Math.abs(a - mid));
            // Row 0 is the CONTACT rank and belongs to the melee across its whole
            // width, flanks included. Shooters take the flank columns from row 1 back.
            // Filling the flanks from row 0 put archers at the corners of the front
            // face, which is the first thing anything charging the block reaches -- the
            // shooters were on the flanks and in the contact line at the same time, and
            // only the second half of that was intended.
            // Row 0 is the CONTACT rank and belongs to the melee across its whole
            // width, flanks included; the shooters hold the flank columns from row 1
            // back. Filling the flanks from row 0 put archers on the corners of the
            // front face -- the first thing anything charging the block reaches. They
            // were on the flanks AND in the contact line, and only one of those was
            // the intention.
            const edge = Math.max(...Array.from({ length: cols }, (_, c) => Math.abs(c - mid)));
            const isFlank = (c) => Math.abs(Math.abs(c - mid) - edge) < 1e-6;
            const front = Array.from({ length: cols }, (_, c) => c)
                .sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))   // fill middle out
                .map(c => ({ c, row: 0 }));
            const behind = [];
            byEdge.forEach(c => { for (let row = 1; row < depth; row++) behind.push({ c, row }); });
            // Front to back, not column by column. Seats are laid out per column for
            // the outside-in ordering, but FILLED per row -- otherwise a body that does
            // not divide evenly leaves its empty seats wherever the last column happens
            // to be, which for the inner region is the middle. A block with a hole
            // punched through the centre of it is worse than one that is short at the
            // back, and the back is where a short rank belongs.
            const rowFirst = (a, b) => a.row - b.row || Math.abs(a.c - mid) - Math.abs(b.c - mid);
            const flank = behind.filter(s => isFlank(s.c)).sort(rowFirst);
            const inner = behind.filter(s => !isFlank(s.c)).sort(rowFirst);
            // Melee mans the front, then the middle; shooters take the flanks. Each
            // queue falls back to the other so a lopsided force still fills the shape
            // instead of leaving holes -- a melee-poor army gets a thinner melee front,
            // which is an honest picture of what it has rather than a hidden failure.
            const mQ = melee.slice(), sQ = shot.slice();
            const place = (u, s) => { if (u && s) out.set(u, { f: -s.row * S, r: (s.c - mid) * S }); };
            front.forEach(s => place(mQ.shift() || sQ.shift(), s));
            flank.forEach(s => place(sQ.shift() || mQ.shift(), s));
            inner.forEach(s => place(mQ.shift() || sQ.shift(), s));
        } else if (shape === 'screen') {
            // Three ranks of melee, an empty rank, three of shot. The gap is the point:
            // it is what stops the shooters being caught in the first contact, and it
            // is why this is not just "block with the archers at the back".
            const meleeRows = ranks(melee, 3, 0);
            ranks(shot, 3, (meleeRows || 0) + 1);
            // Everyone shoots, or nobody does: one body is not two, and a model that
            // asked for a screen and a firing line should be told it got one of them.
            // Said, not returned: the trebuchets' row and the wings below still have to be
            // placed (b1110: two trebuchets alone in a screen got no slots at all). Nothing
            // to say when there are no soldiers in it, only engines.
            if ((melee.length || shot.length) && (!melee.length || !shot.length)) {
                degenerate = shot.length ? 'every unit is ranged' : 'no ranged units';
            }
        } else {
            return { slots: null };
        }
        // Two columns of horse, one either side of whatever the body turned out to be,
        // starting level with its front rank. Placed AFTER the shape rather than inside
        // it, so all four shapes get wings from one rule instead of four.
        if (cav.length) {
            let maxR = 0;
            out.forEach(v => { maxR = Math.max(maxR, Math.abs(v.r)); });
            const lane = maxR + S;
            const left = Math.ceil(cav.length / 2);
            cav.forEach((u, i) => {
                const onLeft = i < left;
                out.set(u, { f: -(onLeft ? i : i - left) * S, r: (onLeft ? -1 : 1) * lane });
            });
        }
        // The trebuchets: one row, SIEGE_SPACING apart and centred, SIEGE_GAP behind the
        // last rank of whatever shape the body took, wings included -- one rule for all four
        // shapes. Last, so the engines' wide row does not push the horse outward.
        if (siege.length) {
            let back = 0;
            out.forEach(v => { back = Math.min(back, v.f); });
            const G = OpenAIAIManager.SIEGE_SPACING;
            siege.forEach((u, i) => out.set(u, { f: back - (out.size ? OpenAIAIManager.SIEGE_GAP : 0), r: (i - (siege.length - 1) / 2) * G }));
        }
        return degenerate ? { slots: out, degenerate } : { slots: out };
    }

    // Put a force into `shape` for the march to (tx, tz). Facing is the group's own
    // centroid toward the destination, so the shape is oriented by where it is going
    // rather than by any fixed compass direction. Returns per-unit world offsets.
    applyFormation(game, units, tx, tz, shape) {
        const want = OpenAIAIManager.FORMATION_ALIASES[String(shape || '').trim()]
            || String(shape || '').trim();
        if (!units || !units.length) return { applied: false, note: '' };
        if (!want) { units.forEach(u => { u.formationOffset = null; u.formationAxis = null; u.formationGroup = null; }); return { applied: false, note: '' }; }
        if (OpenAIAIManager.FORMATIONS.indexOf(want) < 0) {
            units.forEach(u => { u.formationOffset = null; u.formationAxis = null; u.formationGroup = null; });
            return { applied: false, bad: want,
                     note: ` (formation "${want}" is not a shape — valid: ${OpenAIAIManager.FORMATIONS.join(', ')}; this order marched unformed.)` };
        }
        const { slots, degenerate } = this.formationSlots(units, want);
        if (!slots) { units.forEach(u => { u.formationOffset = null; u.formationAxis = null; u.formationGroup = null; }); return { applied: false, note: '' }; }

        let cx = 0, cz = 0;
        units.forEach(u => { cx += u.x; cz += u.z; });
        cx /= units.length; cz /= units.length;
        let dx = tx - cx, dz = tz - cz;
        const d = WarMath.hypot(dx, dz);
        // Already standing on the destination: no direction to face, so no rotation to
        // apply. Point north rather than dividing by zero.
        if (d < 0.001) { dx = 0; dz = -1; } else { dx /= d; dz /= d; }
        // Right of the march direction.
        const rx = -dz, rz = dx;

        // One id for this body of troops, stamped on every member below. It is the
        // only thing that still says "these march together" once the order has been
        // given, and measureFormationLead needs it to know whose place a unit is out of.
        const gid = ++OpenAIAIManager._formationSeq;

        const offsets = new Map();
        units.forEach(u => {
            const s = slots.get(u) || { f: 0, r: 0 };
            offsets.set(u, { x: s.f * dx + s.r * rx, z: s.f * dz + s.r * rz });
            // The axis the lanes run along, so each unit can correct sideways into its
            // own lane immediately instead of drifting into it over the whole march.
            u.formationAxis = { x: dx, z: dz };
            u.formationGroup = gid;
        });
        const extra = degenerate ? ` (${degenerate}, so it is a single rank)` : '';
        return { applied: true, shape: want, offsets,
                 note: ` Marching in ${want} formation${extra}, ${units.length} unit(s) abreast of the line of advance.` };
    }

    // Narrowest a rank may be before depth is traded away for frontage.
    static get FORMATION_MIN_WIDTH() { return 3; }

    applyMatchSpeed(units, matchSpeed) {
        const want = String(matchSpeed || '').trim();
        if (!units || !units.length) return { applied: false, note: '' };
        if (!want) {                                   // no request: release any prior hold
            units.forEach(u => { u.marchSpeed = null; });
            return { applied: false, note: '' };
        }
        if (want !== 'slowestUnit') {
            // SAY so. An unknown value that is quietly dropped hands back exactly the
            // reply a correct one would have produced minus one clause, and a model has
            // no way to tell "ignored" from "done" -- it reads the order as matched and
            // plans around an arrival that is not coming. The one thing it needs is the
            // spelling, so give it the spelling.
            units.forEach(u => { u.marchSpeed = null; });
            return { applied: false, bad: want,
                     note: ` (matchSpeed "${want}" is not a value — the only one is "slowestUnit"; this order was NOT speed-matched and the units will arrive strung out.)` };
        }
        let slow = null, setter = null;
        units.forEach(u => {
            const s = (u && u.speed) || 1.0;
            if (slow === null || s < slow) { slow = s; setter = u; }
        });
        if (slow === null) return { applied: false, note: '' };
        units.forEach(u => { u.marchSpeed = slow; });
        // Name the pace AND who set it. "Matched speed" alone leaves a model unable to
        // tell a held march from an ignored parameter, and unable to see that one
        // crossbowman is what its cavalry is waiting for.
        return { applied: true, speed: slow, setter,
                 note: ` Matched to the slowest: all marching at ${this.shownSpeed(slow)} (${(setter && setter.type) || 'unit'} pace) so they arrive together.` };
    }

    travelEtaSec(unit, tx, tz) {
        // The speed it will ACTUALLY walk at, override included -- an ETA quoted from the
        // natural speed of a unit being held to a slower pace is a number that will not
        // happen, and the reply is the only clock the model has.
        const g = this.game;
        const base = (g && g.moveSpeedOf) ? g.moveSpeedOf(unit) : ((unit && unit.speed) || 1.0);
        const sp = ((base || 1.0) * 3) || 3;
        const d = WarMath.hypot(((unit && unit.x) || 0) - tx, ((unit && unit.z) || 0) - tz);
        return Math.max(1, this.realSecs((d / sp) * 1000));
    }

    // fetch() with an abort timeout so unreachable endpoints fail fast
    async fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
        return OpenAIAIManager.fetchWithTimeout(url, options, timeoutMs);
    }

    static async fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        // Never the thing that keeps a script alive (Node; a no-op in a page).
        if (t && typeof t.unref === 'function') t.unref();
        let res;
        try { res = await fetch(url, { ...options, signal: ctrl.signal }); }
        catch (e) { clearTimeout(t); throw e; }
        // The limit holds until the body is read, not until the headers arrive (b1272):
        // every caller reads the body next, and a server that answers and then stalls
        // left a "testing connection..." that never ended. Whoever reads no body leaves
        // the timer to run out, which aborts a request that is already over.
        for (const k of ['json', 'text', 'arrayBuffer', 'blob']) {
            if (!res || typeof res[k] !== 'function') continue;
            const read = res[k].bind(res);
            try { res[k] = async (...args) => { try { return await read(...args); } finally { clearTimeout(t); } }; }
            catch (e) { /* a response that takes no new methods: the timer runs out instead */ }
        }
        return res;
    }

    // ----------------------------------------------------------------
    // Flexible authentication for any OpenAI-compatible endpoint.
    // auth = { type: 'none'|'bearer'|'header'|'basic'|'oauth', ...creds }
    // ----------------------------------------------------------------
    static async buildAuthHeaders(auth, provider = 'openai', endpoint = '') {
        const headers = { 'Content-Type': 'application/json' };
        const a = auth || { type: 'none' };

        // Resolve a single primary credential string from the common auth types.
        const primaryKey = async () => {
            if (a.type === 'bearer') return (a.key || '').trim();
            if (a.type === 'oauth') return OpenAIAIManager.oauthAccessToken(a);
            return '';
        };
        const applyCustomHeaders = () => {
            if (a.type === 'header') (a.headers || []).forEach(h => { if (h && h.name) headers[h.name] = h.value || ''; });
        };

        // Anthropic Messages API: key goes in x-api-key, plus version + browser-access.
        //
        // AND in Authorization, because "Anthropic dialect" is not the same thing as
        // "api.anthropic.com". Anthropic itself authenticates with x-api-key; every
        // local or proxied server that SPEAKS the dialect -- Unsloth Studio, OpenRouter,
        // LiteLLM -- authenticates with a bearer token, and this branch used to send
        // x-api-key only and return before the bearer case could run. Measured against
        // Unsloth's /v1/messages: x-api-key alone is a 401, on every turn, for the whole
        // match. Sending both costs one header and is ignored by whichever server does
        // not want it; sending one costs the seat.
        if (provider === 'anthropic') {
            // OpenRouter speaks the dialect without these two and does not list them among
            // the headers a page may send: the browser then blocks every request (b1527,
            // measured on its /messages).
            if (!OpenAIAIManager.isOpenRouter(endpoint)) {
                headers['anthropic-version'] = '2023-06-01';
                headers['anthropic-dangerous-direct-browser-access'] = 'true';
            }
            const key = await primaryKey();
            if (key) {
                headers['x-api-key'] = key;
                if (!headers['Authorization']) headers['Authorization'] = `Bearer ${key}`;
            }
            applyCustomHeaders();
            return headers;
        }

        // Google Gemini: key in x-goog-api-key header (works on generativelanguage API).
        if (provider === 'google') {
            const key = await primaryKey();
            if (key) headers['x-goog-api-key'] = key;
            applyCustomHeaders();
            return headers;
        }

        // OpenAI-compatible (OpenAI, vLLM, LM Studio, LiteLLM, Together, Groq,
        // OpenRouter, DeepSeek, …) and Ollama: standard bearer/basic/header/oauth.
        if (!a.type || a.type === 'none') return headers;
        if (a.type === 'bearer') {
            if (a.key) headers['Authorization'] = `Bearer ${a.key}`;
        } else if (a.type === 'basic') {
            const raw = `${a.username || ''}:${a.password || ''}`;
            headers['Authorization'] = 'Basic ' + (typeof btoa === 'function' ? btoa(raw) : raw);
        } else if (a.type === 'header') {
            applyCustomHeaders();
        } else if (a.type === 'oauth') {
            const token = await primaryKey();
            if (token) headers['Authorization'] = `Bearer ${token}`;
        }
        return headers;
    }

    // ----------------------------------------------------------------
    // Provider adapters — speak OpenAI, Anthropic, Ollama, and Google
    // natively so any major inference endpoint works without a proxy.
    // ----------------------------------------------------------------
    static stripSlash(u) { return (u || '').replace(/\/+$/, ''); }
    static isLocalEndpoint(endpoint) {
        try {
            const u = new URL(endpoint);
            if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
            const h = u.hostname.toLowerCase();
            return h === 'localhost' || h.endsWith('.localhost') || h === '[::1]'
                || /^\[(?:f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/.test(h)
                || /^(?:10\.|127\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(h)
                    && /^\d+\.\d+\.\d+\.\d+$/.test(h);
        } catch (_) { return false; }
    }
    static normalizeLocalEndpoint(endpoint) {
        const value = (endpoint || '').trim();
        // Only supply a missing scheme for an unambiguous private/loopback address.
        // Explicit schemes, public hosts and custom paths remain the user's choice.
        if (value.includes('://') || value.startsWith('//')) return value;
        const candidate = 'http://' + value;
        return OpenAIAIManager.isLocalEndpoint(candidate) ? candidate : value;
    }
    static localV1Fallback(endpoint, provider) {
        if (provider !== 'openai' || !OpenAIAIManager.isLocalEndpoint(endpoint)) return null;
        const u = new URL(endpoint);
        if ((u.pathname && u.pathname !== '/') || u.search || u.hash) return null;
        return OpenAIAIManager.stripSlash(endpoint) + '/v1';
    }
    static ollamaRoot(endpoint) {
        return OpenAIAIManager.stripSlash(OpenAIAIManager.stripSlash(endpoint).replace(/\/(v1|api)$/i, ''));
    }
    static detectProvider(endpoint = '') {
        const e = endpoint.toLowerCase();
        if (e.includes('anthropic.com')) return 'anthropic';
        if (e.includes('generativelanguage.googleapis') || e.includes('/v1beta')) return 'google';
        if (/:11434(\/|$)/.test(e) || e.includes('/api/chat') || e.includes('ollama')) return 'ollama';
        return 'openai';
    }
    // OpenAI's own API is spoken to in its newer protocol, /v1/responses (b1586). On Chat
    // Completions it refuses GPT-6.3 Astra the tools together with a thinking level, and a
    // seat set to high would have played without it. Its address decides, not the model:
    // every current OpenAI model takes both. The gateways and servers that speak
    // "OpenAI-compatible" mean Chat Completions by it, and keep getting that.
    static speaksResponses(provider, endpoint) {
        // Read off the text: the bench plays seats where there is no URL to parse it with.
        return provider === 'openai' && /^https?:\/\/([a-z0-9-]+\.)*api\.openai\.com(:\d+)?(\/|$)/i.test(String(endpoint || '').trim());
    }
    static resolveProvider(model) {
        const p = (model && model.provider) || 'auto';
        return p === 'auto' ? OpenAIAIManager.detectProvider((model && model.endpoint) || '') : p;
    }

    // What each provider applies when we send nothing, so the input can show the value
    // you would actually get instead of the word "provider's". These are the providers'
    // DOCUMENTED API defaults, not something probed — a specific model can differ, and an
    // Ollama Modelfile can override all three, which the hint says.
    //
    // null means there is no single honest number: real OpenAI has no top_k at all,
    // Anthropic applies no top_p/top_k unless asked, and Google's topK varies by model.
    // Those keep the generic placeholder rather than being given a number we would be
    // making up.
    static samplingDefaults(provider) {
        switch (provider) {
            case 'anthropic': return { temperature: '1', topP: null, topK: null };
            case 'ollama':    return { temperature: '0.8', topP: '0.9', topK: '40' };
            case 'google':    return { temperature: '1', topP: '0.95', topK: null };
            default:          return { temperature: '1', topP: '1', topK: null };
        }
    }

    // Extended thinking, which every provider spells differently and gates differently.
    // One stored field per model, read against the resolved provider, because a model
    // entry has exactly one provider — and a value left over from a different one is
    // ignored rather than sent as nonsense.
    //
    //   openai     reasoning_effort: minimal | low | medium | high
    //              reasoning: { effort } at OpenAI itself (speaksResponses)
    //   anthropic  output_config: { effort }, or thinking: { type: 'enabled', budget_tokens: N }
    //              for Claude 4.5 and older
    //   google     generationConfig.thinkingConfig: { thinkingBudget: N }  (0 off, -1 auto)
    //   ollama     think: true | false
    static reasoningFor(provider, raw, send = null) {
        if (raw === '' || raw == null) return null;
        const s = String(raw).trim().toLowerCase();
        // Options read from the server (b1028) go out in the one form that server reads.
        // A key it does not know is ignored without a word, so this is never guessed.
        const sw = s === 'on' || s === 'true' ? true : s === 'off' || s === 'false' ? false : null;
        if (send === 'openrouter' && provider === 'openai')
            return { kind: 'patch', patch: { reasoning: sw === false ? { effort: 'none' } : sw === true ? { enabled: true } : { effort: s } } };
        if (send === 'llamacpp' && provider === 'openai')
            return sw === null ? { kind: 'kwargs', patch: { reasoning_effort: s } } : { kind: 'enableThinking', value: sw };
        if (send === 'unsloth' && provider === 'openai')
            return { kind: 'patch', patch: sw === null ? { reasoning_effort: s } : { enable_thinking: sw } };
        if (send === 'ollama' && provider === 'ollama') return { kind: 'think', value: sw === null ? s : sw };
        if (send === 'google' && provider === 'google' && sw === false) return { kind: 'budget', value: 0 };
        // Claude since 4.6 (b1527): an effort level, with adaptive thinking named beside it
        // because 4.6 to 4.8 do not think unless asked. "summarized" only decides whether
        // the reply carries a readable summary of the thinking, for the transcript: what
        // the model does and what it costs are the same without it.
        if (send === 'anthropic-effort' && provider === 'anthropic')
            return OpenAIAIManager.CLAUDE_EFFORTS.includes(s) ? { kind: 'patch', patch: {
                thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: s } } } : null;
        if (provider === 'openai') {
            // Two different things share this branch. OpenAI's own reasoning models take
            // reasoning_effort; a Qwen served through vLLM or SGLang ignores that entirely
            // and gates thinking on chat_template_kwargs.enable_thinking. "openai-
            // compatible" is a wire format, not a single vendor, so the control offers
            // both and the value picks which one is sent.
            if (OpenAIAIManager.REASONING_EFFORTS.includes(s)
                || (send === 'openai' && OpenAIAIManager.ASTRA_EFFORTS.includes(s))) return { kind: 'effort', value: s };
            if (s === 'on' || s === 'true') return { kind: 'enableThinking', value: true };
            if (s === 'off' || s === 'false') return { kind: 'enableThinking', value: false };
            return null;
        }
        if (provider === 'ollama') {
            if (s === 'on' || s === 'true') return { kind: 'think', value: true };
            if (s === 'off' || s === 'false') return { kind: 'think', value: false };
            return null;
        }
        const n = parseInt(s, 10);
        if (!isFinite(n)) return null;
        // Google takes 0 to switch thinking off and -1 to let the model decide, so its
        // floor is different from Anthropic's, which has a documented 1024 minimum.
        if (provider === 'google') return { kind: 'budget', value: Math.max(-1, n) };
        return { kind: 'budget', value: Math.max(OpenAIAIManager.ANTHROPIC_MIN_THINKING, n) };
    }
    // Everything about a seat that changes how it played, and nothing that identifies or
    // authenticates it. A transcript is meant to be handed to someone else, so this is a
    // WHITELIST: a field is absent unless it was named here, which means a setting added
    // later is missing from the record rather than a credential leaking into it.
    //
    // Deliberately absent:
    //   auth      — keys, tokens, passwords, headers. Never, in any form.
    //   endpoint  — private hostnames and, for some providers, a key in the query string.
    //               "servedBy" below carries what a reader actually needs from it -- WHO
    //               served the seat -- without the host, the port or the path.
    //
    // extraBody is free-form text the user typed, which is exactly where a stray key ends
    // up, so its values are redacted by name rather than trusted.
    // Ask an endpoint who is serving it. Never throws and never blocks a match: a
    // match that cannot start because a probe timed out would be a recording feature
    // costing a measurement, which is the wrong way round.
    // ---- What can this endpoint actually do? --------------------------------
    //
    // Not inferred from the URL. detectProvider matches an address, which is a guess
    // that holds until somebody runs vLLM on a custom port behind a proxy, or next
    // month's server ships -- and a wrong guess here is a seat that answers in a
    // format we cannot read, reported to its owner as a broken model.
    //
    // So ASK, and remember. Every stack publishes what it can do; no two agree on
    // where, and none of them is OpenAI, which publishes nothing at all:
    //
    //   llama.cpp  GET /props            -> chat_template_caps AND the whole Jinja
    //                                       template. The richest of the three.
    //   SGLang     GET /get_server_info  -> tool_call_parser / reasoning_parser BY
    //                                       NAME. A null parser means tool calls come
    //                                       back as unparsed text -- an operator's
    //                                       misconfiguration we can see before a match
    //                                       rather than after a forfeited turn.
    //   vLLM       GET /version          -> only that it is vLLM. It exposes 25 routes
    //                                       and not one of them names its tool parser.
    //                                       What it does have is /v1/chat/completions
    //                                       /render, which returns the token ids of the
    //                                       prompt it WOULD build -- ground truth, and
    //                                       better than any self-description.
    //   Ollama     GET /api/version, then POST /api/show -> capabilities: [tools, ...]
    //
    // Never throws, never blocks. An unknown stack returns nulls and everything carries
    // on exactly as before -- the probe can only ever ADD knowledge, so a server we have
    // never seen degrades to today's behaviour instead of to an error.
    static async probeCapabilities(conn, timeoutMs = 5000) {
        const out = { stack: null, tools: null, parallelTools: null, toolParser: null,
                      reasoningControl: null, contextLength: null, probedAt: Date.now(), note: null };
        try {
            const raw = OpenAIAIManager.stripSlash((conn && conn.endpoint) || '');
            if (!raw) return out;
            const root = OpenAIAIManager.stripSlash(raw.replace(/\/(v1|api)$/i, ''));
            let headers = { 'Content-Type': 'application/json' };
            try {
                const auth = (conn && conn.auth) || (conn && conn.apiKey ? { type: 'bearer', key: conn.apiKey } : { type: 'none' });
                headers = await OpenAIAIManager.buildAuthHeaders(auth, 'openai');
            } catch (e) { /* an unauthenticated probe is still worth trying */ }

            const get = async (path, opts) => {
                try {
                    const r = await OpenAIAIManager.fetchWithTimeout(root + path,
                        Object.assign({ method: 'GET', headers }, opts || {}), timeoutMs);
                    if (!r || !r.ok) return null;
                    return await r.json();
                } catch (e) { return null; }
            };

            // What a template LETS you steer is not what a server accepts: a model whose
            // template has no reasoning_effort cannot be dialled down at any layer, and
            // knowing that up front is worth more than a sweep that discovers it slowly.
            const fromTemplate = (tpl) => {
                if (!tpl || typeof tpl !== 'string') return null;
                if (/reasoning_effort/.test(tpl)) return 'reasoning_effort';
                if (/enable_thinking/.test(tpl)) return 'enable_thinking';
                return null;
            };

            const props = await get('/props');
            if (props && props.chat_template_caps) {
                const c = props.chat_template_caps || {};
                out.stack = 'llama.cpp';
                out.tools = !!c.supports_tools && !!c.supports_tool_calls;
                out.parallelTools = !!c.supports_parallel_tool_calls;
                out.reasoningControl = fromTemplate(props.chat_template);
                const g = props.default_generation_settings || {};
                out.contextLength = g.n_ctx || null;
                out.note = out.tools ? null : 'template declares no tool support';
                return out;
            }

            const si = await get('/get_server_info');
            if (si && Object.prototype.hasOwnProperty.call(si, 'tool_call_parser')) {
                out.stack = 'sglang';
                out.toolParser = si.tool_call_parser || null;
                out.tools = !!si.tool_call_parser;
                out.parallelTools = out.tools ? null : false;   // not declared; unknown when on
                out.reasoningControl = si.reasoning_parser ? 'reasoning_effort' : null;
                out.contextLength = si.context_length || null;
                out.note = out.tools ? null
                    : 'no --tool-call-parser configured: tool calls will arrive as plain text';
                return out;
            }

            const ver = await get('/version');
            if (ver && ver.version) {
                out.stack = 'vllm';
                // It will not name its parser, but it does state the window, and a seat
                // configured past it overflows every turn for a reason nobody can see.
                const mods = await get('/v1/models');
                const first = mods && mods.data && mods.data[0];
                if (first && first.max_model_len) out.contextLength = first.max_model_len;
                // It will not say. Tools are assumed present because the OpenAI route is,
                // and the handshake settles it if it matters; the render route is noted
                // because it is how the template can be read when we need the truth.
                out.tools = null;
                out.note = 'vLLM names no tool parser; use /v1/chat/completions/render to read the prompt';
                return out;
            }

            const oll = await get('/api/version');
            if (oll && oll.version) {
                out.stack = 'ollama';
                try {
                    const r = await OpenAIAIManager.fetchWithTimeout(root + '/api/show',
                        { method: 'POST', headers, body: JSON.stringify({ model: (conn && conn.model) || '' }) }, timeoutMs);
                    const show = (r && r.ok) ? await r.json() : null;
                    const caps = (show && show.capabilities) || [];
                    out.tools = caps.length ? caps.indexOf('tools') >= 0 : null;
                    out.reasoningControl = caps.indexOf('thinking') >= 0 ? 'think' : null;
                } catch (e) { /* the version alone still identifies the stack */ }
                return out;
            }
        } catch (e) { /* a probe that fails tells us nothing, and that is allowed */ }
        return out;
    }

    // ---- Thinking options, read from the server (b1028) --------------------------
    // What the chosen model offers, from the one place each server states it: OpenRouter's
    // model list (reasoning.supported_efforts), Ollama's /api/show (thinking.values),
    // llama.cpp's chat template (/props), Unsloth Studio's /v1/status, and OpenAI's own
    // documented efforts. Everything else (vLLM, SGLang, other gateways) does not say,
    // and returns source null: the card then says "not provided" rather than offer a key
    // the server would ignore in silence. Anthropic and Google: see thinkingByProtocol.
    // Never throws. { source, send, levels, canOn, canOff, def, unsupported }
    static async discoverThinking(conn, timeoutMs = 6000) {
        const none = { source: null };
        try {
            const endpoint = OpenAIAIManager.stripSlash((conn && conn.endpoint) || '');
            if (!endpoint || !conn.model) return none;
            const prov = OpenAIAIManager.resolveProvider(conn);
            if (prov === 'anthropic' || prov === 'google') return OpenAIAIManager.thinkingByProtocol(conn) || none;
            if (prov !== 'openai' && prov !== 'ollama') return none;
            let headers = { 'Content-Type': 'application/json' };
            try { headers = await OpenAIAIManager.buildAuthHeaders(conn.auth || { type: 'none' }, prov, endpoint); } catch (e) { /* unauthenticated is still worth asking */ }
            const root = OpenAIAIManager.stripSlash(endpoint.replace(/\/(v1|api)$/i, ''));
            const getJson = async (url, opts) => {
                try {
                    const r = await OpenAIAIManager.fetchWithTimeout(url, Object.assign({ method: 'GET', headers }, opts || {}), timeoutMs);
                    return r && r.ok ? await r.json() : null;
                } catch (e) { return null; }
            };
            const id = String(conn.model).replace(/^models\//, '');
            const found = (source, send, levels, canOn, canOff, def) => {
                levels = (levels || []).map(String).filter(v => v && v !== 'none');
                return { source, send, levels, canOn: !!canOn, canOff: !!canOff, def: def || null,
                         unsupported: !levels.length && !canOn && !canOff };
            };
            if (prov === 'ollama') {
                const show = await getJson(root + '/api/show', { method: 'POST', body: JSON.stringify({ model: conn.model }) });
                if (!show) return none;
                const th = show.thinking;
                if (th && Array.isArray(th.values))
                    return found('Ollama', 'ollama', th.values.filter(v => typeof v === 'string'), th.values.includes(true), th.values.includes(false), th.default);
                if (!(show.capabilities || []).includes('thinking')) return found('Ollama', 'ollama', [], false, false);
                // Ollama before thinking.values (0.34 does not send it): gpt-oss takes levels
                // and ignores true/false, per Ollama's own docs; the rest switch on and off.
                if (show.details && show.details.family === 'gptoss') return found('Ollama', 'ollama', ['low', 'medium', 'high'], false, false, 'medium');
                return found('Ollama', 'ollama', [], true, true);
            }
            if (OpenAIAIManager.isOpenRouter(endpoint)) {
                const list = await getJson(endpoint + '/models');
                const mdl = list && Array.isArray(list.data) ? list.data.find(x => x && x.id === id) : null;
                if (!mdl) return none;
                const r = mdl.reasoning;
                if (!r) return found('OpenRouter', 'openrouter', [], false, false);
                const efforts = Array.isArray(r.supported_efforts) ? r.supported_efforts : [];
                // A model without effort levels states only whether it thinks by default.
                const def = r.default_effort || (efforts.length ? null : r.default_enabled === false ? 'off' : r.default_enabled ? 'on' : null);
                return found('OpenRouter', 'openrouter', efforts, !efforts.length, !r.mandatory, def);
            }
            const props = await getJson(root + '/props');
            if (props && typeof props.chat_template === 'string') {
                const tpl = props.chat_template, sw = /enable_thinking/.test(tpl);
                const lv = OpenAIAIManager.templateEffortLevels(tpl);
                return found('llama.cpp', 'llamacpp', lv.levels, sw, sw, lv.def);
            }
            const st = await getJson(root + '/v1/status');
            if (st && ('reasoning_effort_levels' in st || 'supports_reasoning' in st)) {
                const sw = !!st.supports_reasoning && st.reasoning_style === 'enable_thinking';
                return found('Unsloth Studio', 'unsloth', st.supports_reasoning ? st.reasoning_effort_levels : [], sw, sw && !st.reasoning_always_on);
            }
            if (/(^|\.)api\.openai\.com$/i.test(new URL(endpoint).hostname))
                return /^gpt-6(\.\d+)?-astra/i.test(id)
                    ? found('OpenAI', 'openai', OpenAIAIManager.ASTRA_EFFORTS, false, false, 'medium')
                    : found('OpenAI', 'openai', OpenAIAIManager.REASONING_EFFORTS, false, false);
        } catch (e) { /* asking is optional; not knowing is the old behaviour */ }
        return none;
    }
    // The effort levels a Claude model takes (output_config.effort), by its name, or null for
    // one that takes a token budget: Claude 4.5 and older, and a name without a version. Per
    // platform.claude.com/docs/en/build-with-claude/effort, read 28 Dec 2026 (b1527). `def`
    // is what a request without a level gets. 4.6 to 4.8 do not think at all then, so no
    // level is named as theirs.
    static get CLAUDE_EFFORTS() { return ['low', 'medium', 'high', 'xhigh', 'max']; }
    static claudeEfforts(model) {
        if (!model) return { levels: OpenAIAIManager.CLAUDE_EFFORTS, def: null };   // none chosen yet
        const id = String(model).toLowerCase().replace(/\./g, '-');
        const m = /claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id);
        const v = m ? Number(m[2]) * 100 + Number(m[3] || 0) : 0;
        if (v < 406) return null;
        const medium = ['opus-505', 'opus-506', 'sonnet-506', 'haiku-505'].includes(m[1] + '-' + v);
        return { levels: OpenAIAIManager.CLAUDE_EFFORTS.filter(e => v > 406 || e !== 'xhigh'),
                 def: v < 500 || v > 506 ? null : medium ? 'medium' : 'high' };
    }
    // Is this Claude, asked where Claude's own request options are documented to work:
    // Anthropic's API, and OpenRouter's /messages for its Claude models?
    static isClaudeApi(endpoint, model) {
        let host = '';
        try { host = new URL(OpenAIAIManager.stripSlash(endpoint || '')).hostname; } catch (e) { return false; }
        return /(^|\.)api\.anthropic\.com$/i.test(host)
            || (OpenAIAIManager.isOpenRouter(endpoint) && /(^|\/)claude-/i.test(String(model || '')));
    }

    // Anthropic's and Google's own APIs document what they take, so they need no asking
    // (b1030): an effort level for Claude since 4.6 (b1527), a token budget for older Claude
    // models and for Gemini. The same protocol spoken by another server (vLLM, Unsloth, a
    // gateway) does not promise to read it: null there.
    static thinkingByProtocol(conn) {
        const prov = OpenAIAIManager.resolveProvider(conn);
        let host = '';
        try { host = new URL(OpenAIAIManager.stripSlash((conn && conn.endpoint) || '')).hostname; } catch (e) { return null; }
        const f = (source, send, levels, canOff) => ({ source, send, levels, canOn: false, canOff, def: null, unsupported: false });
        const claude = prov === 'anthropic' && OpenAIAIManager.isClaudeApi(conn.endpoint, conn.model)
            ? OpenAIAIManager.claudeEfforts(conn.model) : null;
        if (claude) return Object.assign(f('Anthropic', 'anthropic-effort', claude.levels, false), { def: claude.def });
        if (prov === 'anthropic' && /(^|\.)api\.anthropic\.com$/i.test(host))
            return f('Anthropic', 'anthropic', ['1024', '2048', '4096', '8192', '16000', '32000'], false);
        if (prov === 'google' && /(^|\.)generativelanguage\.googleapis\.com$/i.test(host))
            return f('Google', 'google', ['-1', '1024', '4096', '8192', '16384', '24576'], true);
        return null;
    }
    // The effort words a Jinja template compares reasoning_effort against, and the one it
    // falls back to -- the template is what consumes the value, so it is the list.
    static templateEffortLevels(tpl) {
        const levels = new Set(); let m, def = null;
        const cmp = /reasoning_effort\s*(?:==|!=)\s*['"]([A-Za-z_]+)['"]/g;
        while ((m = cmp.exec(tpl))) levels.add(m[1]);
        const inList = /reasoning_effort\s+(?:not\s+)?in\s*[\[(]([^\])]*)[\])]/g;
        while ((m = inList.exec(tpl))) m[1].replace(/['"]([A-Za-z_]+)['"]/g, (_, v) => levels.add(v));
        const d = /reasoning_effort\s*\|\s*default\(\s*['"]([A-Za-z_]+)['"]/.exec(tpl)
            || /reasoning_effort\s*=\s*['"]([A-Za-z_]+)['"]/.exec(tpl);
        if (d) { def = d[1]; levels.add(d[1]); }
        return { levels: [...levels], def };
    }

    static async probeServedBy(conn) {
        try {
            const prov = OpenAIAIManager.resolveProvider(conn);
            if (prov === 'mcp') return 'war-mcp-hub';   // the harness is recorded beside it
            // Only Ollama's own protocol names its server. Anthropic's and Google's are
            // spoken by vLLM, Unsloth and gateways too, so those are asked like the rest
            // (b1027: this returned the protocol, and the header recorded vLLM as Anthropic).
            if (prov === 'ollama') return prov;
            const r = await OpenAIAIManager.testConnection(
                conn.endpoint, conn.auth || (conn.apiKey ? { type: 'bearer', key: conn.apiKey } : { type: 'none' }),
                prov, 6000);
            if (!r || !r.ok) return null;
            // Prefer the entry for the model this seat actually plays; fall back to the
            // endpoint-wide value. On an aggregator the two differ and the specific one
            // is the one worth keeping.
            const id = String(conn.model || '').replace(/^models\//, '');
            return (r.ownedById && r.ownedById[id]) || r.servedBy || null;
        } catch (e) { return null; }
    }

    static publicModelSettings(conn, slot, sharedPrompt, servedBy) {
        const out = {
            provider: OpenAIAIManager.resolveProvider(conn),
            // An MCP seat (docs/MCP-ARENA.md): the agent harness that played it, outside
            // WAR's own loop, so its results are their own category. Its model is as the
            // user stated it; WAR cannot see it.
            ...(OpenAIAIManager.resolveProvider(conn) === 'mcp' ? { harness: conn.harness || 'other', harnessExternal: true } : {}),
            // The protocol above is not the service: vLLM, llama.cpp, LM Studio,
            // OpenRouter and Groq all speak "openai". This is what the server calls
            // itself, so a result can be read as (model x stack) rather than as a
            // property of the model alone. null = the endpoint did not say.
            servedBy: servedBy || null,
            maxTokens: conn.maxTokens || null,
            contextBudget: conn.contextSize || null,
            minimizeTokens: !!conn.minimizeTokens,
            // Recorded because it changes what a number MEANS: a seat allowed to fall
            // back is scored on a softer contract than one that is not.
            toolFallback: !!conn.toolFallback,
            language: conn.language || 'en',
            // The last "Check tool calls" result for this library entry, if one was run.
            preflight: conn.preflight || null
        };
        // EXPERIMENTAL — rolling inference. Recorded only when it is not 1, because at
        // 1 it describes ordinary play and belongs in no header. When it IS set it is
        // the single most important condition on the result: this seat answered as
        // often as its lane count allowed, so its turn count is not comparable with a
        // single-lane run of the same model, and neither is its tokens-per-game-second.
        if (conn.lanes > 1) out.lanes = conn.lanes;
        ['temperature', 'topP', 'topK', 'minP', 'presencePenalty', 'repetitionPenalty']
            .forEach(k => { if (conn[k] != null) out[k] = conn[k]; });
        if (conn.reasoning) out.reasoning = conn.reasoning;
        if (conn.modelVersion) out.modelVersion = String(conn.modelVersion).trim();
        if (conn.quantization) out.quantization = String(conn.quantization).trim();
        if (conn.extraBody) out.extraBody = OpenAIAIManager.redactSecrets(conn.extraBody);
        // Only when it DIFFERS from the shared template, which the match header carries
        // once. Every slot's systemPrompt is populated — it falls back to the template —
        // so storing it unconditionally would repeat several KB per seat and still not
        // say which seats were actually customised.
        //
        // The template itself is recorded because promptVersion cannot stand in for it:
        // that string is bumped when the BUILT-IN default changes, and says nothing about
        // a user who edited the prompt on the setup screen. Two matches can share a
        // version and have been given different instructions.
        const p = slot && slot.systemPrompt;
        if (p && p.trim() && p.trim() !== String(sharedPrompt || '').trim()) out.systemPrompt = p;
        return out;
    }

    // The model id as it may be PUBLISHED. Local backends take a file path where an
    // API takes a name, and a path carries the operator's username and folder layout
    // into a file meant to be handed to someone else — found in a published sample as
    // C:\\Users\\<name>\\ggufmodels\\Ornith-1.0-9B-Q8_0.gguf, 149 times over.
    //
    // Only the basename survives, which is the part that answers the question the id
    // exists to answer: WHICH model played. Nothing is redacted here — a reader still
    // gets a usable identifier, just not a tour of the machine.
    //
    // A slash alone is NOT a path: aggregator ids look like "anthropic/claude-opus-5"
    // and must survive untouched. The marks of a real path are a backslash, a leading
    // slash or tilde, or a drive letter.
    static publicModelId(id) {
        const s = String(id == null ? '' : id).trim();
        if (!s) return s;
        const looksLikePath = /\\/.test(s) || /^[~/]/.test(s) || /^[A-Za-z]:[\\/]/.test(s);
        if (!looksLikePath) return s;
        const base = s.split(/[\\/]/).filter(Boolean).pop();
        return base || s;
    }

    // Values under a key that looks like a credential are replaced, not dropped, so the
    // reader can see that something was set without being handed it.
    //
    // The name test alone caught "thinking_token_budget": 2000 — "token" as a unit
    // of measure, not as a password — and would equally have hidden max_tokens or
    // num_speculative_tokens. That cost is real: a transcript that redacts its own
    // sampling parameters cannot be reproduced from, which is most of what it is for.
    //
    // Exempting NUMBERS looked like the fix and was not. A self-hosted endpoint takes
    // whatever key its owner invents, and {"api_key": 12345678} — unquoted, so a JSON
    // number — is an entirely ordinary thing to type. "No credential is a number" is
    // false the moment the credential is chosen by the person writing the config.
    //
    // So the exemption is a WHITELIST of parameter names, the same principle as
    // publicModelSettings above: a name that is not listed here is redacted, which means
    // a parameter added later is missing from the record rather than a credential
    // leaking into it. Value type is not consulted at all — nothing about a value
    // distinguishes a budget from a key someone chose to make numeric.
    //
    // Names are compared with separators and case removed, so thinking_token_budget,
    // thinkingTokenBudget and thinking-token-budget are one entry.
    static get SAFE_PARAM_NAMES() {
        return new Set([
            'thinkingtokenbudget', 'tokenbudget', 'maxtokens', 'mintokens',
            // llama.cpp's cap on thinking, under both names it accepts. Note the word
            // ORDER differs from thinkingtokenbudget above, so that entry does not
            // cover them — and a budget of 1500 versus none is the difference between
            // a seat playing 81 of 82 rounds and 49, which makes it exactly the kind
            // of setting a transcript must carry.
            'reasoningbudgettokens', 'thinkingbudgettokens',
            'maxnewtokens', 'maxcompletiontokens', 'maxprompttokens',
            'numspeculativetokens', 'maxtokenstosample'
        ]);
    }

    static redactSecrets(obj) {
        const SECRET = /key|token|secret|password|passwd|auth|bearer|credential/i;
        const safe = (k) => OpenAIAIManager.SAFE_PARAM_NAMES.has(String(k).replace(/[^a-z0-9]/gi, '').toLowerCase());
        const walk = (v) => {
            if (!v || typeof v !== 'object') return v;
            if (Array.isArray(v)) return v.map(walk);
            const o = {};
            Object.keys(v).forEach(k => {
                o[k] = (SECRET.test(k) && !safe(k)) ? '[redacted]' : walk(v[k]);
            });
            return o;
        };
        return walk(obj);
    }

    static get REASONING_EFFORTS() { return ['minimal', 'low', 'medium', 'high']; }
    // GPT-6 Astra has no "minimal" and two levels above high, per
    // developers.openai.com/api/docs/models/gpt-6.3-astra, read 31 Dec 2026 (b1586).
    static get ASTRA_EFFORTS() { return ['low', 'medium', 'high', 'xhigh', 'max']; }

    // How many plan steps a model may keep. Stated in the prompt AND enforced on the
    // way in from this one place, because a cap advertised as one number and applied as
    // another is the quiet kind of lie: the model would write the tenth step, be told
    // nothing, and read back a plan missing its ending.
    //
    // Raised 5 -> 10 on measurement, not taste. Across 2825 plans in seven matches the
    // length histogram piled up hard against the ceiling: 37.8% of ALL plans were
    // exactly five steps, and per model it was minimax 94% at the cap, deepseek 94%,
    // Sonnet 90%, grok 86% — while gpt-oss averaged 1.3 steps and never once reached
    // it. Weak planners decay smoothly and never touch the limit; strong ones sit on
    // it. One model was already returning 5.24 steps on average and being cut. That is
    // a cap that binds only the models whose planning is worth reading.
    //
    // The price, measured against real token counts rather than guessed: the plan is
    // echoed once per turn and is NOT stored in conversation history, so it does not
    // compound — about +86 prompt tokens on a median 15,913 (+0.5%) and +83 completion
    // tokens on a median 563 (+15%), roughly +1% of a match's tokens overall. The real
    // cost is latency, since completion is generated serially: about +1.7s a turn for a
    // mid-speed endpoint, which at a 30s round deadline moves ~1.5% of turns past it.
    // Those now surface honestly as missed rounds rather than as invented unreliability.
    static get PLAN_MAX_STEPS() { return 10; }

    // How many commands one reply may carry. The game does not stop while a model
    // thinks: the slowest seat in the last match sat 43s between turns, so its orders
    // landed on a board 43 seconds older than the one it read. A short queue lets a slow
    // seat express a whole beat of play — build, then assign, then scout — instead of
    // spending three stale turns on it.
    //
    // Three, not more, for two measured reasons. The commands run in ORDER against a
    // board that each one changes, and the model cannot see between them; 29% of every
    // error in the last match was already a resource or population gate, which is
    // exactly the class that compounds when you spend before you look. And the reply
    // stays cheap: an action object is 38 tokens against a mean reply of 811, so three
    // of them add about 9% output — nowhere near the cap that truncates a turn.
    static get MAX_COMMANDS_PER_TURN() { return 3; }

    // How long to wait for a closing statement: the SAME budget a move gets. The 60s
    // it used to be was a compromise from before the skip button existed — a spectator
    // had to sit out whatever it cost, so it was kept short. Now nobody is trapped by
    // it, and a seat that thinks for three minutes on every move has no reason to be
    // cut off after one when finally asked an open question. Nothing waits on the
    // answer either: the summary is already on screen and the recorder files a late
    // one in the right place.
    finalWordTimeoutMs() { return this.requestAbortMs(); }

    // Does this parsed object order anything? Every acceptance gate in the parser used
    // to ask for a truthy .action, which a reply carrying only a "commands" list does
    // not have — so the batched shape parsed perfectly and was then thrown away as a
    // no-action turn. One predicate, used at every gate, so the two shapes cannot drift
    // apart again.
    static ordersSomething(p) {
        if (!p || typeof p !== 'object') return false;
        if (p.action) return true;
        return Array.isArray(p.commands) && p.commands.length > 0;
    }

    // Keys the passthrough may not touch. Everything else is fair game — the point of the
    // escape hatch is the parameters this file does NOT model, and there will always be
    // more of those than it can chase. But these carry the conversation itself and the
    // routing, and overwriting one does not customise the request, it breaks it.
    static get EXTRA_BODY_PROTECTED() {
        return ['messages', 'contents', 'input', 'model', 'system', 'systemInstruction', 'instructions', 'stream'];
    }

    // Merge a user-supplied object into a built body. Shallow at the top level, one level
    // deep for plain objects, so {"options":{"repeat_penalty":1.1}} adds to Ollama's
    // options rather than replacing num_ctx and the rest along with it.
    static mergeExtraBody(body, extra) {
        if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return body;
        Object.keys(extra).forEach(k => {
            if (OpenAIAIManager.EXTRA_BODY_PROTECTED.includes(k)) return;
            const v = extra[k], cur = body[k];
            const plain = x => x && typeof x === 'object' && !Array.isArray(x);
            body[k] = (plain(v) && plain(cur)) ? Object.assign({}, cur, v) : v;
        });
        return body;
    }
    // A 429, or a body that says so in words. Some gateways answer 200-with-an-error or
    // dress a quota refusal as a 503, so the text is checked too — but only for phrases
    // that cannot mean anything else.
    static isRateLimited(status, errorText) {
        if (status === 429) return true;
        if (status !== 503 && status !== 500) return false;
        return /rate.?limit|too many requests|quota exceeded|overloaded/i.test(String(errorText || ''));
    }

    // How long to wait before the one retry. Retry-After is authoritative when the
    // server sends it (seconds, or an HTTP date), otherwise a short default. Clamped at
    // both ends: zero would just re-hit the limit, and a server asking for two minutes
    // must not park a seat past a round deadline it cannot see.
    static retryAfterMs(headers, fallbackMs) {
        let ms = fallbackMs;
        try {
            const raw = headers && typeof headers.get === 'function' ? headers.get('Retry-After') : null;
            if (raw != null && String(raw).trim() !== '') {
                const secs = Number(raw);
                if (isFinite(secs)) ms = secs * 1000;
                else { const when = Date.parse(String(raw)); if (isFinite(when)) ms = when - Date.now(); }
            }
        } catch (e) { /* header unreadable — use the fallback */ }
        if (!isFinite(ms) || ms < 250) ms = 250;
        return Math.min(ms, OpenAIAIManager.RATE_LIMIT_MAX_WAIT_MS);
    }
    static get RATE_LIMIT_MAX_WAIT_MS() { return 8000; }

    static get ANTHROPIC_MIN_THINKING() { return 1024; }

    // Anthropic requires max_tokens to EXCEED the thinking budget, and the budget to be
    // at least 1024 — so a small reply cap makes thinking impossible rather than merely
    // cramped. Returns the budget to send, or null when the two settings cannot both be
    // honoured. The UI warns about the same condition; this is the backstop that stops a
    // request we already know will 400.
    static anthropicThinkingBudget(budget, maxTokens) {
        const room = (maxTokens || 0) - 1;
        const b = Math.min(budget, room);
        return b >= OpenAIAIManager.ANTHROPIC_MIN_THINKING ? b : null;
    }

    // Some endpoints REJECT a parameter rather than ignoring it, and say which in the
    // 400. OpenAI's reasoning models are the live case: they refuse max_tokens and want
    // max_completion_tokens, and refuse any temperature but the default. A model pointed
    // at one of those failed every single turn — total failure, not degraded play.
    //
    // Matched on the endpoint's own words, not on the model id. Gateways and Azure
    // deployments proxy these models under arbitrary names, so a name pattern would miss
    // exactly the setups people actually run, and would also mislabel an innocent model
    // called "o3-custom" on a server that is perfectly happy with max_tokens. The cost is
    // one rejected request the first time; the flag is then remembered for the match.
    //
    // Returns the flags to ADD, or null when the error is not one we know how to fix —
    // in which case it must surface unchanged rather than be retried blindly.
    // {} in the normal case, so spreading it adds nothing to the record. An object
    // rather than a value because the field should be ABSENT when there is nothing to
    // say, not present and null on every one of thousands of rows.
    static emptyReplyRaw(norm, usage, data) {
        try {
            const c = (norm && norm.content) || '', r = (norm && norm.reasoning) || '';
            if (c.trim() || r.trim()) return {};
            const out = (usage && usage.completion) || 0;
            if (!out) return {};   // nothing generated either: that is a real empty turn
            const ch = (data && Array.isArray(data.choices)) ? data.choices[0] : null;
            return { emptyRaw: ch
                ? JSON.stringify(ch).slice(0, 1200)
                : 'no choices[]; top-level keys: ' + Object.keys(data || {}).join(',') };
        } catch (e) { return {}; }
    }

    static adaptToApiError(opts, errorText, model) {
        const e = String(errorText || '');
        const add = {};
        // The three non-OpenAI parameters, same send-then-learn rule as top_k below:
        // they go out because most LOCAL endpoints take them, and the first endpoint
        // that says no gets them dropped for the rest of the match. Without this a
        // single filled-in field would cost every turn of a match against a hosted
        // provider, which is the failure the whole mechanism exists to prevent.
        [['omitMinP', /min_p|minP/i],
         ['omitPresencePenalty', /presence_penalty/i],
         ['omitRepetitionPenalty', /repetition_penalty/i]].forEach(([flag, re]) => {
            if (!opts[flag] && re.test(e)
                && /unsupported|not support|unrecognized|unknown|extra|not permitted|is not supported|must be/i.test(e)) {
                add[flag] = true;
            }
        });
        if (!opts.useMaxCompletionTokens && /max_completion_tokens/i.test(e)) {
            add.useMaxCompletionTokens = true;
        }
        // The readable summary of the thinking is for the transcript alone, and OpenAI gives it
        // only to a verified organization (b1586). Without it the model thinks just as long.
        if (!opts.omitReasoningSummary && /reasoning[ ._]summar/i.test(e)) {
            add.omitReasoningSummary = true;
        }
        // Models before GPT-5.6 cache by themselves and do not know the marks (b1588).
        if (!opts.omitCacheMarks && /prompt_cache_(options|breakpoint)/i.test(e)) {
            add.omitCacheMarks = true;
        }
        // Only when the complaint is ABOUT temperature — "unsupported value", "does not
        // support", "only the default (1)". A 400 that merely mentions the word while
        // objecting to something else must not silently drop a setting the user chose.
        if (!opts.omitTemperature && /temperature/i.test(e)
            && /unsupported|not support|only the default|must be|is not supported/i.test(e)) {
            add.omitTemperature = true;
        }
        // Same family of model refuses top_p as well. Without this, exposing top_p would
        // hand back the exact failure adaptToApiError was written to end.
        if (!opts.omitTopP && /top_p|topP/i.test(e)
            && /unsupported|not support|only the default|must be|is not supported/i.test(e)) {
            add.omitTopP = true;
        }
        // Real OpenAI answers "Unrecognized request argument supplied: top_k".
        if (!opts.omitTopK && /top_k|topK/i.test(e)
            && /unsupported|not support|unrecognized|unknown|extra|not permitted|is not supported/i.test(e)) {
            add.omitTopK = true;
        }
        // A non-reasoning model refuses the thinking parameter outright. Same rule:
        // stop sending it, say so in the library, do not guess from the model name.
        if (!opts.omitReasoning && /reasoning_effort|thinkingConfig|thinkingBudget|chat_template_kwargs|enable_thinking|\bthinking\b|\bthink\b/i.test(e)
            && /unsupported|not support|unrecognized|unknown|extra|not permitted|is not supported|invalid/i.test(e)) {
            add.omitReasoning = true;
        }
        // A model that cannot take tools AT ALL is not a parameter to drop, it is a
        // different contract: Ollama answers "<model> does not support tools" and
        // refuses the request outright, so the model never even loads. Dropping the
        // tools array is only survivable when the seat is allowed to answer in raw
        // JSON -- without that it would act with no channel at all and forfeit every
        // turn in silence, which is strictly worse than a visible error. So the switch
        // is thrown only for a fallback seat; for the others the error carries the
        // hint (see hintForApiError) naming the setting that would make it playable.
        if (!opts.omitTools && model && model.toolFallback
            && /\btools?\b/i.test(e)
            && /does not support|not supported|unsupported|does not accept/i.test(e)) {
            add.omitTools = true;
        }
        return Object.keys(add).length ? add : null;
    }

    // Turn an endpoint's refusal into an instruction the OPERATOR can act on. The raw
    // body is kept verbatim in front of it -- this only appends the missing half, which
    // is which switch in the model library answers that particular complaint.
    static hintForApiError(errorText, model) {
        const e = String(errorText || '');
        if (/\btools?\b/i.test(e) && /does not support|not supported|unsupported|does not accept/i.test(e)) {
            // Only worth saying when the operator can still act on it. With the flag
            // already set this same 400 is adapted away instead of thrown, so the
            // remaining case is always the one that needs the switch thrown.
            if (!(model && model.toolFallback)) {
                return 'no tool support -- enable "Tool fallback" for this model.';
            }
        }
        return '';
    }

    // Build {url, body} for one chat turn. `turns` is the user/assistant history
    // (no system message); the system prompt is passed separately.
    static buildChatRequest(provider, endpoint, modelId, systemPrompt, turns, opts = {}) {
        const built = OpenAIAIManager._buildChatRequest(provider, endpoint, modelId, systemPrompt, turns, opts);
        // Last word to the passthrough, so it can correct anything modelled above it.
        OpenAIAIManager.mergeExtraBody(built.body, opts.extraBody);
        return built;
    }

    // Claude caches only what a request marks, and what is read again costs a twentieth
    // (Opus 5.6) of what it costs to send (b1527). Two marks: the end of the system prompt, the
    // tools included, and the end of the seat's last reply. Not the end of the request: the
    // current state is replayed as a short recap next turn, so nothing after it repeats.
    static markClaudeCache(body) {
        const cache_control = { type: 'ephemeral' };   // lasts five minutes, renewed by each use
        if (body.system) body.system = [{ type: 'text', text: String(body.system), cache_control }];
        const reply = body.messages[body.messages.length - 2];
        if (!reply || reply.role !== 'assistant' || !reply.content || !reply.content.length) return;
        const blocks = Array.isArray(reply.content) ? reply.content : [{ type: 'text', text: String(reply.content) }];
        reply.content = blocks.map((b, i) => i === blocks.length - 1 ? Object.assign({}, b, { cache_control }) : b);
    }

    // OpenAI caches by itself only up to the end of the newest message, and that is the one
    // that changes: this turn's state is a short recap the next turn. In asp67's match of
    // 31 December, GPT-6.3 Astra read nothing of its history from the cache in 125 turns and
    // paid to write all of it again each time, $52 in place of about $12 (b1588). So the
    // marks are set by hand, after the results of every turn, as OpenAI's guide does for
    // agents. All of them stay in place: a mark that moved on would change what came before.
    static markOpenAICache(body) {
        body.prompt_cache_options = { mode: 'explicit' };
        body.input = body.input.map((item, i, all) => {
            if (item.type !== 'function_call_output') return item;
            const text = { type: 'input_text', text: item.output };
            const next = all[i + 1];
            if (next && next.type !== 'function_call_output') text.prompt_cache_breakpoint = { mode: 'explicit' };
            return Object.assign({}, item, { output: [text] });
        });
    }

    static _buildChatRequest(provider, endpoint, modelId, systemPrompt, turns, opts = {}) {
        // Left undefined when unset so each branch can OMIT it. Sending a hard-coded 0.7
        // for every model was the old behaviour and it silently overrode whatever default
        // the provider had chosen for that model.
        const temperature = opts.temperature != null ? Number(opts.temperature) : undefined;
        const topP = opts.topP != null ? Number(opts.topP) : undefined;
        const topK = opts.topK != null ? Number(opts.topK) : undefined;
        const minP = opts.minP != null ? Number(opts.minP) : undefined;
        const presencePenalty = opts.presencePenalty != null ? Number(opts.presencePenalty) : undefined;
        const repetitionPenalty = opts.repetitionPenalty != null ? Number(opts.repetitionPenalty) : undefined;
        const maxTokens = opts.maxTokens != null ? opts.maxTokens : 8192;
        const model = modelId || 'default';
        // Only ever add a key we actually have a value for.
        const put = (obj, key, val) => { if (val !== undefined && !Number.isNaN(val)) obj[key] = val; return obj; };
        // A caller without the library's page (tools/eval) names no form: Claude's is read off the model.
        const responses = OpenAIAIManager.speaksResponses(provider, endpoint);
        const send = opts.thinkingSend || (provider === 'anthropic'
            ? (OpenAIAIManager.thinkingByProtocol({ provider, endpoint, model: modelId }) || {}).send : responses ? 'openai' : null);
        const reasoning = opts.omitReasoning ? null : OpenAIAIManager.reasoningFor(provider, opts.reasoning, send);
        // Anthropic forbids temperature, top_p and top_k while extended thinking is on.
        // Suppressed here rather than left to 400, and the library says so on the card so
        // it does not look like the settings were quietly ignored.
        const thinkingSuppressesSampling = (provider === 'anthropic' && reasoning && reasoning.kind === 'budget');
        const claudeEffort = provider === 'anthropic' && reasoning && reasoning.kind === 'patch';

        if (provider === 'anthropic') {
            return {
                url: OpenAIAIManager.stripSlash(endpoint) + '/messages',
                body: (() => {
                    const b = {
                        model, max_tokens: maxTokens,
                        system: systemPrompt,
                        // Anthropic carries tool results as a tool_result BLOCK inside a
                        // user message, not as its own role, and its calls as tool_use
                        // blocks in the assistant's: toolTurnsForAnthropic writes both.
                        // (The turns were flattened to prose here until that dialect
                        // could be tried against a server.) A turn's thinking blocks are not
                        // sent back with its calls. Claude's documentation allows that with
                        // adaptive thinking (b1527); the model starts each turn without its
                        // earlier reasoning, as every other seat does.
                        messages: OpenAIAIManager.toolTurnsForAnthropic(turns)
                    };
                    const claude = OpenAIAIManager.isClaudeApi(endpoint, model);
                    if (!opts.omitTools) b.tools = OpenAIAIManager.toolsFor('anthropic');
                    // The questions after a match follow a history of calls. Claude's way to
                    // ask for text there is to keep the tools and switch their use off.
                    else if (claude && (turns || []).some(t => t.toolCalls && t.toolCalls.length)) {
                        b.tools = OpenAIAIManager.toolsFor('anthropic');
                        b.tool_choice = { type: 'none' };
                    }
                    if (claude) OpenAIAIManager.markClaudeCache(b);
                    if (claudeEffort) return Object.assign(b, reasoning.patch);   // takes no sampling either
                    if (thinkingSuppressesSampling) {
                        const budget = OpenAIAIManager.anthropicThinkingBudget(reasoning.value, maxTokens);
                        if (budget != null) { b.thinking = { type: 'enabled', budget_tokens: budget }; return b; }
                        // No room for a legal budget: send an ordinary request rather than
                        // one that is certain to be rejected, and let the sampling through.
                    }
                    put(b, 'temperature', opts.omitTemperature ? undefined : temperature);
                    put(b, 'top_p', opts.omitTopP ? undefined : topP);
                    put(b, 'top_k', opts.omitTopK ? undefined : topK);
                    return b;
                })()
            };
        }
        if (provider === 'ollama') {
            return {
                url: OpenAIAIManager.ollamaRoot(endpoint) + '/api/chat',
                body: {
                    model, stream: false,
                    ...(opts.omitTools ? {} : { tools: OpenAIAIManager.toolsFor('ollama') }),
                    ...(reasoning && reasoning.kind === 'think' ? { think: reasoning.value } : {}),
                    keep_alive: -1, // never auto-unload: the arena drives the model continuously
                    // Cap the context to a user-configurable size (default 65536).
                    // Ollama otherwise loads the model's FULL context (e.g. 128k for
                    // llama3.2), whose KV cache bloats VRAM and spills the model onto
                    // the CPU — making every turn crawl and time out. Lower this on
                    // smaller GPUs; raise it if your game state is large and you have
                    // the VRAM.
                    // Ollama spells the third one repeat_penalty, not repetition_penalty.
                    // Built by hand rather than by nesting six put() calls, which was
                    // already hard to read at three.
                    options: (() => {
                        const o = { num_predict: maxTokens,
                                    num_ctx: (opts.numCtx && opts.numCtx > 0) ? opts.numCtx : 65536 };
                        put(o, 'temperature', opts.omitTemperature ? undefined : temperature);
                        put(o, 'top_p', opts.omitTopP ? undefined : topP);
                        put(o, 'top_k', topK);
                        put(o, 'min_p', minP);
                        put(o, 'presence_penalty', presencePenalty);
                        put(o, 'repeat_penalty', repetitionPenalty);
                        return o;
                    })(),
                    // Ollama's native chat API takes the same role:"tool" message the
                    // OpenAI route does, so the same renderer serves both.
                    messages: [{ role: 'system', content: systemPrompt },
                               ...OpenAIAIManager.toolTurnsForOpenAI(turns, true)]
                }
            };
        }
        if (provider === 'google') {
            return {
                url: OpenAIAIManager.stripSlash(endpoint) + `/models/${encodeURIComponent(model)}:generateContent`,
                body: {
                    ...(opts.omitTools ? {} : { tools: OpenAIAIManager.toolsFor('google') }),
                    systemInstruction: { parts: [{ text: systemPrompt }] },
                    // Google wants functionCall/functionResponse parts. Not written here
                    // for the same reason as Anthropic above: untestable from this
                    // machine, so it keeps the prose form rather than an unverified one.
                    contents: OpenAIAIManager.flattenToolTurns(turns)
                        .map(t => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(t.content) }] })),
                    generationConfig: (() => {
                        const g = put(put(put({ maxOutputTokens: maxTokens },
                            'temperature', opts.omitTemperature ? undefined : temperature),
                            'topP', opts.omitTopP ? undefined : topP), 'topK', topK);
                        if (reasoning && reasoning.kind === 'budget') g.thinkingConfig = { thinkingBudget: reasoning.value };
                        return g;
                    })()
                }
            };
        }
        // openai-compatible (default). This is the path that reaches llama.cpp, vLLM,
        // SGLang, LM Studio, OpenRouter and everything behind it — which is to say very
        // nearly everything — so it is the one that gets the protocol properly.
        // store: OpenAI keeps every exchange for 30 days unless told not to.
        const body = responses
            ? { model, instructions: systemPrompt, input: OpenAIAIManager.toolTurnsForResponses(turns), store: false }
            : { model, messages: [{ role: 'system', content: systemPrompt },
                                  ...OpenAIAIManager.toolTurnsForOpenAI(turns)] };
        // Reasoning models on the real OpenAI API rename the reply cap and refuse any
        // temperature but the default. Both flags are set by adaptToApiError after the
        // endpoint has said so itself, never guessed from the model name.
        if (responses && !opts.omitCacheMarks) OpenAIAIManager.markOpenAICache(body);
        body[responses ? 'max_output_tokens' : opts.useMaxCompletionTokens ? 'max_completion_tokens' : 'max_tokens'] = maxTokens;
        if (!opts.omitTemperature) put(body, 'temperature', temperature);
        if (!opts.omitTopP) put(body, 'top_p', topP);
        // "openai-compatible" is not only OpenAI. vLLM, Groq, LM Studio, LiteLLM and
        // OpenRouter all accept top_k here and are a large part of who runs this; real
        // OpenAI is the one that does not. So it goes out by default and adaptToApiError
        // drops it for that endpoint the first time it is refused — the same
        // send-then-learn rule the rest of this file uses, rather than punishing every
        // local gateway for one provider's omission.
        if (!opts.omitTopK) put(body, 'top_k', topK);
        // Extensions rather than OpenAI parameters: vLLM, llama.cpp, LM Studio and
        // OpenRouter accept them, the hosted majors do not. put() drops an undefined,
        // so an untouched field costs a seat nothing -- and if an endpoint does refuse
        // one, adaptToApiError below learns it from the reply, exactly like top_k.
        if (!opts.omitMinP) put(body, 'min_p', minP);
        if (!opts.omitPresencePenalty) put(body, 'presence_penalty', presencePenalty);
        if (!opts.omitRepetitionPenalty) put(body, 'repetition_penalty', repetitionPenalty);
        // The tool surface goes out on every request. Not a toggle: a seat that cannot
        // work them is a finding, and hiding the contract would hide the finding. The
        // parse side decides what to do when nothing comes back.
        if (!opts.omitTools) {
            body.tools = responses ? OpenAIAIManager.toolsFor('responses') : OpenAIAIManager.TOOLS;
            body.tool_choice = 'auto';
        } else if (responses && (turns || []).some(t => t.toolCalls && t.toolCalls.length)) {
            // The questions after a match follow a history of calls: as for Claude, the tools
            // stay and their use is switched off.
            body.tools = OpenAIAIManager.toolsFor('responses');
            body.tool_choice = 'none';
        }
        if (reasoning && reasoning.kind === 'effort') {
            if (responses) body.reasoning = Object.assign({ effort: reasoning.value }, opts.omitReasoningSummary ? {} : { summary: 'auto' });
            else body.reasoning_effort = reasoning.value;
        }
        if (reasoning && reasoning.kind === 'patch') Object.assign(body, reasoning.patch);
        if (reasoning && reasoning.kind === 'kwargs') body.chat_template_kwargs = Object.assign({}, body.chat_template_kwargs, reasoning.patch);
        // Qwen and friends. Merged rather than assigned: a raw extra body may also carry
        // chat_template_kwargs, and clobbering it would lose whatever else was in there.
        if (reasoning && reasoning.kind === 'enableThinking') {
            body.chat_template_kwargs = Object.assign({}, body.chat_template_kwargs,
                { enable_thinking: reasoning.value });
        }
        // If this "OpenAI-compatible" endpoint is actually an Ollama server (user
        // pointed at :11434 / picked OpenAI-compat), ask it to keep the model
        // resident so it isn't unloaded between turns. Only do this for detected
        // Ollama hosts — real OpenAI (and stricter gateways) reject unknown params.
        if (OpenAIAIManager.detectProvider(endpoint) === 'ollama') body.keep_alive = -1;
        return {
            url: OpenAIAIManager.stripSlash(endpoint) + (responses ? '/responses' : '/chat/completions'),
            body
        };
    }

    // A provider error that arrived as a 200: OpenRouter answers so when the model's
    // provider fails ({"error": {...}} and no choices). Read as a reply it was the
    // model's EMPTY reply, a parse failure on its record and "You returned an EMPTY
    // reply" in its next turn (asp67's match of 1 Nov: Nemotron, six turns, each back in
    // 1-2 s with no usage, and its closing statement). { code, message } or null.
    static providerErrorIn(data) {
        if (!data || typeof data !== 'object' || !data.error) return null;
        if ((Array.isArray(data.choices) && data.choices.length) || data.candidates || data.content || data.message) return null;
        const e = data.error;
        const code = (e && typeof e === 'object' && e.code != null) ? e.code : null;
        const msg = (e && typeof e === 'object') ? (e.message || JSON.stringify(e)) : String(e);
        const who = e && e.metadata && e.metadata.provider_name ? ` (${e.metadata.provider_name})` : '';
        return { code, message: String(msg).slice(0, 300) + who };
    }

    // Normalize any provider's response to { content, reasoning, tool_calls, finish_reason }.
    static normalizeResponse(provider, data) {
        if (provider === 'anthropic') {
            const blocks = Array.isArray(data.content) ? data.content : [];
            return {
                content: blocks.filter(b => b.type === 'text').map(b => b.text).join('\n'),
                reasoning: blocks.filter(b => b.type === 'thinking').map(b => b.thinking || '').join('\n'),
                tool_calls: OpenAIAIManager.toolCallsFrom('anthropic', data),
                finish_reason: data.stop_reason
            };
        }
        if (provider === 'ollama') {
            const msg = data.message || {};
            return { content: msg.content, reasoning: msg.thinking, tool_calls: msg.tool_calls, finish_reason: data.done_reason };
        }
        if (provider === 'google') {
            const cand = (data.candidates || [])[0];
            const parts = (cand && cand.content && cand.content.parts) || [];
            return { content: parts.map(p => p.text || '').join(''), reasoning: null,
                     tool_calls: OpenAIAIManager.toolCallsFrom('google', data),
                     finish_reason: cand && cand.finishReason };
        }
        // OpenAI's Responses (b1586): a list of items instead of one message, told by its shape.
        if (!data.choices && Array.isArray(data.output)) {
            const texts = (type, field) => data.output.filter(i => i && i.type === type)
                .flatMap(i => i[field] || []).map(p => p.text || p.refusal || '').filter(Boolean).join('\n');
            const calls = OpenAIAIManager.toolCallsFrom('responses', data);
            const why = data.incomplete_details && data.incomplete_details.reason;
            return { content: texts('message', 'content'), reasoning: texts('reasoning', 'summary'), tool_calls: calls,
                     finish_reason: data.status !== 'incomplete' ? (calls ? 'tool_calls' : 'stop')
                         : why === 'max_output_tokens' ? 'length' : why || 'incomplete' };
        }
        const message = (data.choices && data.choices[0] && data.choices[0].message) || {};
        // Two spellings, and only one of them was read. OpenRouter and some gateways
        // say "reasoning"; llama.cpp and vLLM say "reasoning_content" — the OpenAI
        // convention their reasoning parsers follow. Reading only the first meant a
        // llama.cpp seat recorded reasoning 0 on every turn while the server was
        // faithfully sending thousands of characters of it, and the loss looked like
        // a server fault worth chasing rather than a field name worth reading.
        return { content: message.content,
                 reasoning: message.reasoning || message.reasoning_content,
                 tool_calls: message.tool_calls,
                 finish_reason: data.choices && data.choices[0] && data.choices[0].finish_reason };
    }

    // "The reply hit the output cap", spelled differently by every provider:
    // OpenAI and Ollama say "length", Anthropic "max_tokens", Google "MAX_TOKENS".
    // Matching only "length" (as the first cut of this check did) silently misses
    // two of the four and reports their truncations as ordinary malformed JSON.
    static hitTokenCap(finishReason) {
        return /^(length|max_tokens)$/i.test(String(finishReason || ''));
    }

    // The provider's OWN usage object, verbatim. extractUsage reduces it to a
    // prompt/completion pair, which drops reasoning-token accounting and anything
    // provider-specific — exactly the fields wanted when a reply stops far short of
    // the cap that was asked for.
    // Who actually served this answer, where a router says so: OpenRouter puts the
    // provider's name in every reply ("provider": "Novita"). One model id can be served by
    // several, and they do not behave alike (b1463): one provider of GLM-5.4 dropped
    // assign_workers' resourceType in 45 of 46 orders where two others dropped it in none
    // of 423, and the transcript could tell them apart only by the price per token.
    // A name, never an object; absent when the endpoint does not say.
    static upstreamProviderOf(data) {
        const p = data && data.provider;
        return (typeof p === 'string' && p.trim()) ? p.trim().slice(0, 80) : null;
    }

    static rawUsage(provider, data) {
        if (!data) return null;
        if (provider === 'ollama') {
            const { prompt_eval_count, eval_count, done_reason } = data;
            return (prompt_eval_count != null || eval_count != null)
                ? { prompt_eval_count, eval_count, done_reason } : null;
        }
        return data.usage || data.usageMetadata || null;
    }

    // Pull token usage out of a provider response (field names differ everywhere).
    // Returns { prompt, completion } or null when the provider didn't report usage.
    static extractUsage(provider, data) {
        try {
            if (provider === 'anthropic' && data.usage) {
                // input_tokens leaves out what the cache held or took in (b1527).
                const u = data.usage;
                return { prompt: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
                         completion: u.output_tokens || 0 };
            }
            if (provider === 'ollama') {
                if (data.prompt_eval_count != null || data.eval_count != null) {
                    return { prompt: data.prompt_eval_count || 0, completion: data.eval_count || 0 };
                }
                return null;
            }
            if (provider === 'google' && data.usageMetadata) {
                // Gemini counts its thinking beside the answer, everybody else within it (b1587).
                const u = data.usageMetadata;
                return { prompt: u.promptTokenCount || 0, completion: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
            }
            if (data.usage) { // openai-compatible
                const u = data.usage;   // the second names are the Responses protocol's
                return { prompt: u.prompt_tokens || u.input_tokens || 0, completion: u.completion_tokens || u.output_tokens || 0 };
            }
        } catch (e) {}
        return null;
    }

    // ---- OAuth login (b1024) ------------------------------------------------
    // A "Log in" button instead of credentials to fill in: the browser's own login
    // (authorization code with PKCE, no client secret), in a popup that comes back to
    // oauth-callback.html. OpenRouter needs nothing configured and hands back a
    // lasting key; any other OAuth server needs its authorize URL, token URL and client
    // ID, and its tokens are refreshed here as they run out.
    static isOpenRouter(endpoint) {
        try { return /(^|\.)openrouter\.ai$/i.test(new URL(endpoint).hostname); } catch (e) { return false; }
    }
    static oauthCallbackUrl() { return new URL('oauth-callback.html', location.href.split(/[?#]/)[0]).href; }
    static b64url(bytes) {
        let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); });
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    static async oauthPkce() {
        const verifier = OpenAIAIManager.b64url(crypto.getRandomValues(new Uint8Array(32)));
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
        return { verifier, challenge: OpenAIAIManager.b64url(new Uint8Array(digest)), state: OpenAIAIManager.b64url(crypto.getRandomValues(new Uint8Array(16))) };
    }
    // Where the popup goes: OpenRouter's login, or the configured server's.
    static oauthAuthorizeUrl(auth, endpoint, pkce) {
        const redirect = OpenAIAIManager.oauthCallbackUrl();
        if (OpenAIAIManager.isOpenRouter(endpoint)) {
            const u = new URL('https://openrouter.ai/auth');
            u.search = new URLSearchParams({ callback_url: redirect, code_challenge: pkce.challenge, code_challenge_method: 'S256', state: pkce.state });
            return u.href;
        }
        const u = new URL(auth.authorizeUrl);
        const q = { response_type: 'code', client_id: auth.clientId || '', redirect_uri: redirect,
            code_challenge: pkce.challenge, code_challenge_method: 'S256', state: pkce.state };
        if (auth.scope) q.scope = auth.scope;
        Object.entries(q).forEach(([k, v]) => u.searchParams.set(k, v));
        return u.href;
    }
    // The code from the callback, traded for what the requests will carry. Returns the
    // fields to store on the auth object.
    static async oauthExchange(auth, endpoint, code, pkce) {
        if (OpenAIAIManager.isOpenRouter(endpoint)) {
            const resp = await OpenAIAIManager.fetchWithTimeout('https://openrouter.ai/api/v1/auth/keys', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code, code_verifier: pkce.verifier, code_challenge_method: 'S256' })
            }, 15000);
            if (!resp.ok) throw new Error(`OpenRouter did not hand out a key (HTTP ${resp.status})`);
            const data = await resp.json();
            if (!data.key) throw new Error('OpenRouter answered without a key');
            return { accessToken: data.key, refreshToken: '', tokenExp: 0 };
        }
        return OpenAIAIManager.oauthTokenRequest(auth, { grant_type: 'authorization_code', code,
            redirect_uri: OpenAIAIManager.oauthCallbackUrl(), code_verifier: pkce.verifier });
    }
    static async oauthTokenRequest(auth, fields) {
        const body = new URLSearchParams(Object.assign({ client_id: auth.clientId || '' }, fields));
        const resp = await OpenAIAIManager.fetchWithTimeout(auth.tokenUrl, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
        }, 15000);
        if (!resp.ok) throw new Error(`OAuth token request failed (HTTP ${resp.status})`);
        const data = await resp.json();
        if (!data.access_token) throw new Error('OAuth response had no access_token');
        return { accessToken: data.access_token, refreshToken: data.refresh_token || fields.refresh_token || '',
                 tokenExp: data.expires_in ? Date.now() + data.expires_in * 1000 : 0 };
    }
    // The token a request carries: refreshed a minute before it runs out, when the
    // server gave a refresh token. One refresh at a time per auth object.
    static async oauthAccessToken(a) {
        const live = !a.tokenExp || Date.now() < a.tokenExp - 60000;
        if (live || !a.refreshToken || !a.tokenUrl) return (a.accessToken || '').trim();
        if (!a._refreshing) a._refreshing = OpenAIAIManager.oauthTokenRequest(a, { grant_type: 'refresh_token', refresh_token: a.refreshToken })
            .then(t => { Object.assign(a, t); }).finally(() => { a._refreshing = null; });
        await a._refreshing;
        return (a.accessToken || '').trim();
    }

    // Probe an endpoint: returns { ok, models:[], error }. Used by the setup UI's
    // "Test connection" button so beginners can verify auth and pick a model.
    // Failures return { ok:false, errorCode, errorDetail?, error } — errorCode maps
    // to an ar.err.* i18n key so the UI shows the message in the active GUI language
    // (these used to be hardcoded German regardless of language); `error` stays an
    // English fallback for logs/non-UI callers.
    // "Check tool calls": one real request that replays a short synthetic tool history
    // (a plan call and a wait call, with their results) and asks for one more call.
    // Test connection only lists models; this says, before a match, whether this
    // (model x server) can take part -- whether a tool call comes back, whether the chat
    // template accepts tool history, whether the server failed to parse a call the model
    // wrote. It uses the seat's own request settings and changes nothing: the result is
    // shown, and recorded in the transcript header as preflight.
    //
    // A seat with "Accept inline JSON" (toolFallback) is checked against ITS contract,
    // the same one a match holds it to (parseResponse): a tool call still passes, and
    // so does a JSON action written in the reply when no call came back; an endpoint
    // that refuses the tools array outright is asked once more without it, exactly as
    // adaptToApiError does on the seat's first turn. Without the flag nothing changes.
    static async checkToolCalling(conn, timeoutMs = 90000) {
        const provider = OpenAIAIManager.resolveProvider(conn);
        const soft = !!conn.toolFallback;
        const json = '{"action":"wait","params":{"reason":"tool check"}}';
        const plan = { id: 'check_plan_1', name: 'plan', args: JSON.stringify({ objective: 'Tool check', plan: ['Wait once'] }) };
        const wait = { id: 'check_wait_1', name: 'wait', args: JSON.stringify({ reason: 'Tool check' }) };
        const turns = [
            { role: 'user', content: 'Tool check, not a game. Save a plan.' },
            { role: 'assistant', content: null, toolCalls: [plan] },
            { role: 'tool', results: [{ id: plan.id, name: 'plan', content: 'OK - Plan saved.' }] },
            { role: 'user', content: 'Call wait once.' },
            { role: 'assistant', content: null, toolCalls: [wait] },
            { role: 'tool', results: [{ id: wait.id, name: 'wait', content: 'OK - Waited this turn.' }] },
            // The fallback seat's own rule, as its system prompt words it (howToAnswer).
            { role: 'user', content: soft
                ? 'Call the wait tool once more, with reason "tool check". If a call will not go through, one raw JSON object also works: ' + json
                : 'Call the wait tool once more, with reason "tool check". Do not answer in text.' }
        ];
        const system = 'This is a check of tool calling, not a game. Use the provided tools.';
        // No tools sent: no tool history either, and the only channel named.
        const bareTurns = [{ role: 'user', content: 'Tool check, not a game. This endpoint takes no tool calls: reply with one raw JSON object, ' + json }];
        const bareSystem = 'This is a check, not a game. Answer with one raw JSON object.';
        const started = Date.now();
        const names = {};   // what this endpoint wants said differently, learned from its refusal
        const send = async (sys, tns, omitTools) => {
            const headers = await OpenAIAIManager.buildAuthHeaders(conn.auth, provider, conn.endpoint);
            const req = OpenAIAIManager.buildChatRequest(provider, conn.endpoint, conn.model || 'default', sys, tns,
                { temperature: conn.temperature, topP: conn.topP, topK: conn.topK, minP: conn.minP,
                  reasoning: conn.reasoning, thinkingSend: conn.thinkingSend, extraBody: conn.extraBody, maxTokens: conn.maxTokens, numCtx: conn.contextSize,
                  ...names, omitTools });
            const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeoutMs);
            try {
                const r = await fetch(req.url, { method: 'POST', headers, mode: 'cors', body: JSON.stringify(req.body), signal: ctrl.signal });
                return { res: r, text: await r.text() };
            } finally { clearTimeout(timer); }
        };
        let res, text, noTools = false;
        try {
            ({ res, text } = await send(system, turns, false));
            // As a match does on its first turn (b1586): some endpoints call the reply cap
            // max_completion_tokens, and some give no summary of the thinking. The check stayed
            // red for them, with the arena waiting for its green dot. Only what leaves the play
            // alone is learned here. A setting the endpoint refuses outright, the thinking level
            // above all, stays an error in the server's words: a green check must not hide that
            // a seat plays without it.
            for (let i = 0; i < 2 && !res.ok; i++) {
                const fix = OpenAIAIManager.adaptToApiError(names, text, conn) || {};
                if (fix.useMaxCompletionTokens) names.useMaxCompletionTokens = true;
                else if (fix.omitReasoningSummary) names.omitReasoningSummary = true;
                else if (fix.omitCacheMarks) names.omitCacheMarks = true;
                else if (soft && fix.omitTools && !noTools) noTools = true;
                else break;
                ({ res, text } = noTools ? await send(bareSystem, bareTurns, true) : await send(system, turns, false));
            }
        } catch (e) {
            return { ok: false, code: e && e.name === 'AbortError' ? 'timeout' : 'network',
                     detail: String((e && e.message) || e).slice(0, 200), latencyMs: Date.now() - started };
        }
        const latencyMs = Date.now() - started;
        if (!res.ok) {
            const code = (res.status === 401 || res.status === 403) ? 'auth' : res.status === 404 ? 'notFound'
                : /template|role|alternat|jinja|tool/i.test(text) ? 'template' : 'http';
            return { ok: false, code, status: res.status, detail: String(text).slice(0, 300), latencyMs };
        }
        let data;
        try { data = JSON.parse(text); } catch (e) { return { ok: false, code: 'http', status: res.status, detail: String(text).slice(0, 300), latencyMs }; }
        const a = OpenAIAIManager.normalizeResponse(provider, data);
        const calls = a.tool_calls || [];
        if (calls.length) return { ok: true, code: 'ok', via: 'tool_call', tool: ((calls[0].function || {}).name) || calls[0].name || null, latencyMs };
        if (soft) {
            // The match's own reader, in the match's order: content, then reasoning.
            const reader = Object.create(OpenAIAIManager.prototype);
            let p = reader.extractActionFromText(a.content);
            if (!p) p = reader.extractActionFromText(a.reasoning);
            if (OpenAIAIManager.ordersSomething(p)) {
                const first = Array.isArray(p.commands) ? p.commands[0] : p;
                return { ok: true, code: noTools ? 'okNoTools' : 'okInline', via: 'content',
                         tool: (first && first.action) || null, latencyMs };
            }
        }
        const said = String(a.content || '') + '\n' + String(a.reasoning || '');
        const syntax = OpenAIAIManager.toolSyntaxInText(said);
        if (syntax) return { ok: false, code: 'parser', detail: syntax, latencyMs };
        if (/length|max_tokens|MAX_TOKENS/.test(String(a.finish_reason || ''))) return { ok: false, code: 'truncated', latencyMs };
        if (soft) {
            // Say what stood in the way, for the seat that already has the switch on:
            // "may need Accept inline JSON" would send its operator to a setting that is
            // set. JSON that is there but not an action is named with its own keys (a
            // model's trained {"name", "arguments"} is the common case) -- named, never
            // read: the reader takes the one shape the prompt asks for (asp67, 1 Dec).
            const reader = Object.create(OpenAIAIManager.prototype);
            for (const raw of reader.findJsonObjects(said)) {
                let o = null;
                try { o = JSON.parse(raw); } catch (e) { try { o = JSON.parse(reader.fixJsonString(raw)); } catch (e2) { o = null; } }
                if (o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length) {
                    return { ok: false, code: 'shape', keys: Object.keys(o).slice(0, 4).map(k => '"' + k + '"').join(', '),
                             detail: raw.slice(0, 200), latencyMs };
                }
            }
            return { ok: false, code: 'noAction', detail: String(a.content || '').slice(0, 200), latencyMs };
        }
        return { ok: false, code: 'noCall', detail: String(a.content || '').slice(0, 200), latencyMs };
    }

    static async testConnection(endpoint, auth, provider = 'auto', timeoutMs = 9000) {
        endpoint = OpenAIAIManager.normalizeLocalEndpoint(endpoint);
        if (!endpoint) return { ok: false, errorCode: 'noEndpoint', error: 'No endpoint URL set.' };
        const prov = provider === 'auto' ? OpenAIAIManager.detectProvider(endpoint) : provider;
        let headers;
        try {
            headers = await OpenAIAIManager.buildAuthHeaders(auth, prov, endpoint);
        } catch (e) {
            const detail = (e && e.message) || String(e);
            return { ok: false, errorCode: 'authFailed', errorDetail: detail, error: 'Authentication failed: ' + detail };
        }
        // Each provider lists models from a different path.
        let url = prov === 'ollama'
            ? OpenAIAIManager.ollamaRoot(endpoint) + '/api/tags'
            : OpenAIAIManager.stripSlash(endpoint) + '/models';
        try {
            let resp = await OpenAIAIManager.fetchWithTimeout(url, { headers, mode: 'cors' }, timeoutMs);
            let inferredEndpoint = null;
            const fallback = OpenAIAIManager.localV1Fallback(endpoint, prov);
            if (resp.status === 404 && fallback) {
                url = fallback + '/models';
                resp = await OpenAIAIManager.fetchWithTimeout(url, { headers, mode: 'cors' }, timeoutMs);
                inferredEndpoint = fallback;
            }
            if (!resp.ok) {
                const detail = `${resp.status} ${resp.statusText || ''}`.trim();
                const code = (resp.status === 401 || resp.status === 403) ? 'httpAuth' : 'http';
                return { ok: false, errorCode: code, errorDetail: detail, error: 'HTTP ' + detail, provider: prov };
            }
            const data = await resp.json();
            if (inferredEndpoint) {
                const entries = data && (data.data || data.models);
                if (!Array.isArray(entries) || !entries.every(m =>
                    typeof m === 'string' ? !!m.trim() : m && typeof (m.id || m.name) === 'string' && !!(m.id || m.name).trim())) {
                    return { ok: false, errorCode: 'http', errorDetail: 'Invalid model-list response',
                        error: 'The /v1 endpoint did not return a valid model list.', provider: prov };
                }
                endpoint = inferredEndpoint;
            }
            let models;
            const contextById = {};
            const ownedById = {};
            if (prov === 'ollama') {
                models = (data.models || []).map(m => m.name || m.model).filter(Boolean);
                // /api/tags doesn't carry context length; the ↺ button does /api/show.
            } else {
                const list = data.data || data.models || [];
                models = list.map(m => (typeof m === 'string' ? m : (m.id || m.name))).filter(Boolean)
                    .map(id => id.replace(/^models\//, '')); // strip Google's "models/" prefix
                // Capture each model's context window when the endpoint reports it
                // (field name varies: OpenRouter/vLLM/LM Studio/Google all differ).
                list.forEach(m => {
                    if (!m || typeof m !== 'object') return;
                    const id = String(m.id || m.name || '').replace(/^models\//, '');
                    // llama.cpp nests it: {"id":…,"owned_by":"llamacpp","meta":{"n_ctx":64000,
                    // "n_ctx_train":262144}}. Every path below was a TOP-LEVEL one, so a
                    // llama.cpp model reported nothing at all -- contextById stayed empty,
                    // maxContext stayed null, hardMax became Infinity, and the one guard
                    // that clamps a hand-set budget to what the server can actually serve
                    // was absent on exactly the endpoints most likely to be mis-set.
                    //
                    // meta.n_ctx is already PER SLOT: a server started with 128k and
                    // --parallel 2 reports 64000 here, not 128000. So nothing needs
                    // dividing, and /slots or /props would only re-fetch this same number.
                    //
                    // n_ctx_train is deliberately NOT a fallback. That is what the model
                    // was TRAINED to handle (262144 for this one), not what this server
                    // allocated -- taking it as the ceiling would license a budget four
                    // times larger than the slot, which is worse than having no ceiling.
                    const ctx = m.context_length || m.max_model_len || m.context_window ||
                                m.max_context_length || m.n_ctx || m.inputTokenLimit ||
                                m.max_input_tokens ||   // Anthropic's own list (b1589)
                                (m.meta && m.meta.n_ctx) ||
                                (m.limits && (m.limits.context_length || m.limits.max_context_tokens));
                    if (id && ctx && Number(ctx) >= 512) contextById[id] = Number(ctx);
                    // WHO is serving, not which protocol it speaks. The list was already
                    // being walked for the context window; this field sits right beside it.
                    if (id && typeof m.owned_by === 'string' && m.owned_by.trim()) {
                        ownedById[id] = m.owned_by.trim();
                    }
                });
            }
            // One value for the whole endpoint when every model agrees, which is the
            // normal case for a local server. A gateway serving many vendors disagrees,
            // and then the per-model map is the honest answer and the summary stays null.
            const eigner = Object.values(ownedById);
            const einig = eigner.length && eigner.every(x => x === eigner[0]) ? eigner[0] : null;
            // Who serves is what the server says, whatever protocol it speaks: vLLM or
            // Unsloth speaking Anthropic's protocol are not Anthropic (asp67, b1026 -- the
            // protocol used to be recorded here as the server). Only Ollama's own protocol
            // names its server, because nothing else speaks it.
            const servedBy = (prov === 'ollama') ? 'ollama' : einig;
            return { ok: true, models, provider: prov, contextById, ownedById, servedBy, endpoint };
        } catch (e) {
            if (e && e.name === 'AbortError') {
                return { ok: false, errorCode: 'timeout', error: 'Timed out — endpoint unreachable.', provider: prov };
            }
            const detail = (e && e.message) || String(e);
            // fetch() reports CORS rejection, connection refused, DNS failure and a
            // dropped tunnel as the SAME opaque "Failed to fetch" — deliberately, so
            // a page cannot probe the network by reading error types. That left this
            // message guessing out loud ("CORS? Endpoint offline?") and sent people
            // hunting for CORS problems they did not have.
            //
            // A no-cors request cannot be rejected BY cors: the browser returns an
            // opaque response instead. So if this second attempt resolves, the server
            // answered and the first failure was the CORS policy; if it throws too,
            // nothing is listening. It is a simple GET with no custom headers, so it
            // says nothing about whether the KEY is right — only whether the host is
            // there.
            let reachable = false;
            try {
                await OpenAIAIManager.fetchWithTimeout(url, { mode: 'no-cors' }, 4000);
                reachable = true;
            } catch (_) { /* genuinely unreachable */ }
            return reachable
                ? { ok: false, errorCode: 'cors', errorDetail: detail, provider: prov,
                    error: 'The endpoint answered but the browser blocked the response (CORS).' }
                : { ok: false, errorCode: 'offline', errorDetail: detail, provider: prov,
                    error: 'No response from the endpoint — it is not reachable.' };
        }
    }

    // Best-effort fallback table of known context windows, keyed by id substring.
    // Used when an endpoint doesn't report a model's context length.
    static knownContextWindow(modelId, provider) {
        const id = (modelId || '').toLowerCase();
        const tbl = [
            // Claude up to 4.5 has 200k, from 4.6 on a million (b1589, asp67). Every Claude
            // counted as 200k, and that ceiling is stronger than the budget in the library:
            // with 262k set for three seats, Opus 5.6 lost the older half of its match at
            // 128k tokens, twice in a match, and the other two kept all of theirs.
            [/claude-(?:instant|[123](?!\d)|(?:opus|sonnet|haiku)-4(?![-.]?[6-9](?!\d)))/, 200000],
            [/claude/, 1000000],
            [/gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-4-(?:1106|0125|0613-preview)|o1|o3|o4/, 128000],
            [/gpt-4/, 8192],
            [/gpt-3\.5/, 16385],
            [/gemini-1\.5|gemini-[2-9]|gemini-exp/, 1000000],
            [/gemini/, 32768],
            [/llama-?3|llama3/, 8192],
            [/mixtral|mistral/, 32768],
            [/qwen/, 32768],
            [/phi/, 16384],
            [/deepseek/, 65536]
        ];
        for (const [re, v] of tbl) if (re.test(id)) return v;
        if (provider === 'anthropic') return 200000; // no name to go by: the smaller of the two
        return null;
    }

    // Ask an Ollama server for a model's trained context length (/api/show).
    static async fetchOllamaContext(endpoint, model, auth) {
        try {
            const headers = await OpenAIAIManager.buildAuthHeaders(auth || { type: 'none' }, 'ollama');
            const resp = await OpenAIAIManager.fetchWithTimeout(
                OpenAIAIManager.ollamaRoot(endpoint) + '/api/show',
                { method: 'POST', headers, mode: 'cors', body: JSON.stringify({ name: model }) }, 8000);
            if (!resp.ok) return null;
            const d = await resp.json();
            const mi = d.model_info || {};
            for (const k in mi) { if (/\.context_length$/.test(k) && Number(mi[k]) >= 512) return Number(mi[k]); }
            return null;
        } catch (e) { return null; }
    }

    // ----------------------------------------------------------------
    // 2. Initialize from setup (per-player config; used by Arena AND Campaign)
    // ----------------------------------------------------------------
    // (The legacy models.json round-robin path — loadModels/initAndAssign/
    //  assignModelsToAIPlayers — became unreachable once Campaign switched to
    //  explicit per-opponent configs and was removed.)
    async initFromSetup(setup) {
        this.aiControllers = [];

        // Read the round mode from the saved arena config. A manager is built fresh per
        // match, so the flag has to be pulled in here or every new match silently
        // reverts to independent pipelines — which is a different benchmark.
        // An arena match carries its own spec (game.arenaSpec), which a Quick match or a
        // Rematch sets without touching the saved config; a Campaign reads the config.
        const spec = (this.game && this.game.spectatorMode && this.game.arenaSpec) || null;
        this.turnBased = spec ? !!spec.turnBased : !!(this.game && this.game.ui && this.game.ui.turnBasedEnabled
            && this.game.ui.turnBasedEnabled());
        this._roundTimeoutMs = (spec && spec.roundTimeoutMs) || ((this.game && this.game.ui && this.game.ui.roundTimeoutMs)
            ? this.game.ui.roundTimeoutMs() : OpenAIAIManager.ROUND_TIMEOUT_DEFAULT_MS);
        this._roundPhase = 'ask';
        this._roundNo = 0;
        this._roundStartedAt = 0;
        this._roundEndedAt = 0;

        // Two seats on the same model share a display name, so it is suffixed #1/#2.
        // This used to run AFTER the controllers were built, ~120 lines below — by which
        // time the transcript header had already been written with the raw names. The
        // file then contradicted itself: a results block ranking "gpt-oss #1" and "#2"
        // over a header listing "gpt-oss" twice, so every reader of the header saw two
        // seats wearing one name. Named once, here, ahead of both — and outside the
        // recorder's guard, so it cannot go stale from a previous match.
        const displayName = i => {
            const c = setup[i].connection;
            return c ? (c.name || c.model || `Player ${i + 1}`) : `Player ${i + 1}`;
        };
        const nameTally = {};
        setup.forEach((s2, i) => { const n = displayName(i); nameTally[n] = (nameTally[n] || 0) + 1; });
        const nameSeen = {};
        this._seatNames = setup.map((s2, i) => {
            const n = displayName(i);
            if (nameTally[n] < 2) return n;
            nameSeen[n] = (nameSeen[n] || 0) + 1;
            return `${n} #${nameSeen[n]}`;
        });
        // What each seat said after its last match, if this series carries it (b1590). Read
        // before the header, which records it, and before the prompt is built from it.
        const carrying = this.settleCarry();
        const carried = setup.map(s => this.carriedWord(s));
        // Transcript recording, always on. begin() purges whatever the previous match
        // left behind, so a crash or a "Hauptmenü" reload (which cannot be relied on to
        // finish an async delete during unload) still yields a clean slate here.
        if (typeof TranscriptRecorder !== 'undefined') {
            this.transcripts = this.transcripts || new TranscriptRecorder();
            const stamp = new Date();
            const pad = n => String(n).padStart(2, '0');
            const matchId = `match-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}`
                + `-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}`;
            const sharedPrompt = (this.game.ui && this.game.ui._arenaConfig
                && this.game.ui._arenaConfig.prompt) || null;
            // Asked once per seat, all at the same time, before the header is written.
            // Six seconds worst case for the whole match, and a failure is a null.
            const bedient = await Promise.all(setup.map(s => s.connection
                ? OpenAIAIManager.probeServedBy(s.connection) : Promise.resolve(null)));
            await this.transcripts.begin(matchId, setup.map((s, i) => {
                const ai = this.game.aiManager.aiPlayers[i];
                const c = s.connection;
                return {
                    id: ai && ai.id, civilization: s.civ, seat: ai && ai.seat,
                    // The model ID as configured, and NOTHING else. It used to fall back
                    // to the display name, so a seat with no id recorded "RTX ornith:9b"
                    // in a field called model while the request had actually said
                    // "default" and let the endpoint choose — a reader would take the
                    // nickname for an id. With an aggregator in front (OpenRouter,
                    // Ollama, LiteLLM) the id is the only thing that says WHICH of
                    // hundreds of models played, so it must not be guessable-looking
                    // when it is absent. null means none was configured.
                    model: c ? (OpenAIAIManager.publicModelId(c.model) || null) : 'ki',
                    // A rule-based seat's anchor style (AI_PROFILES) and level (AI_LEVEL_IDS);
                    // model seats have none. A file without a level predates levels: classic.
                    ...(c ? {} : { profile: (ai && ai.profile) || 'standard', level: (ai && ai.level) || 'classic' }),
                    // The name the results block will use, so the two agree.
                    name: c ? this._seatNames[i] : null,
                    ...(carried[i] ? { carriedWord: carried[i] } : {}),
                    settings: c ? OpenAIAIManager.publicModelSettings(c, s, sharedPrompt, bedient[i]) : null
                };
            }), {
                systemPrompt: sharedPrompt,
                // The conditions a result has to be read against. Two runs with
                // different values here are not comparable, and six months from now
                // this line is the only thing that will say which was which.
                mapSeed: (this.game.terrain && this.game.terrain.seed) || null,
                difficulty: this.game.difficulty || null,
                mapSize: (this.game.terrain && this.game.terrain.size) || null,
                exploreTiles: this.game.EXPLORE_TILES || null,
                // b1076: the arena's jittered starting layout with identical homes. Absent
                // in older transcripts, which were all played on the even circle.
                spawnLayout: (this.game.terrain && this.game.terrain.jitteredSpawns) ? 'jittered' : 'circle',
                turnBased: !!this.turnBased,
                roundTimeoutMs: this.turnBased ? this.roundTimeoutMs() : null,
                // Lockstep: world milliseconds per round. null = the world runs on while the
                // seats think. See WarConditions.protocolOf.
                lockstepSliceMs: (this.turnBased && this.game && this.game._lockstep) ? this.game._lockstep.sliceMs : null,
                // b1090: the slice is the most the world plays past the state the seats were
                // sent ('max-age'): it runs while they think, a round ends as soon as every
                // move is in, and it halts at the slice's end otherwise. Absent before, when
                // the world stood still through the thinking and played the whole slice
                // after the moves: a different game.
                lockstepMode: (this.turnBased && this.game && this.game._lockstep) ? 'max-age' : undefined,
                simSpeed: this.game.simSpeed || 1,
                // b1590: a library seat starts with its own final word from the match before.
                // In every match of such a series, its first included; absent otherwise.
                finalWordCarry: carrying || undefined,
                wonderRequired: this.game.wonderRequired || null,
                // Game seconds per countdown second; absent before build 1021, where it was 1.
                wonderPace: this.game.wonderPace || 1,
                // The normal pace the rules ran at, for a replay to run at the same (b1110).
                normalSimSpeed: (typeof Game !== 'undefined' && Game.NORMAL_SIM_SPEED) || null,
                promptVersion: (this.game.ui && this.game.ui.ARENA_PROMPT_VERSION) || null,
                // What kind of record this is. `schema` lets a reader tell "not recorded"
                // from "none happened" -- a file without it predates interventions,
                // adaptations and per-command outcomes, so their absence says nothing.
                // `build` is stamped here as well as in the results tail, because an
                // interrupted match has no tail. And a Campaign match, where a human
                // changed the world, must never pass for an arena run of models.
                schema: 'war-transcript/2',
                build: (typeof UIManager !== 'undefined' && UIManager.buildVersion) ? UIManager.buildVersion() : null,
                mode: this.game.spectatorMode ? 'arena' : 'campaign',
                humanSeat: this.game.spectatorMode ? null
                    : ((this.game.player && this.game.player.seat != null) ? this.game.player.seat : 0),
                // How the lineup was chosen: 'quick-match' when the one-click match picked
                // it, null when the user set it up. A Rematch keeps the original's value.
                preset: (this.game.spectatorMode && this.game.arenaSpec && this.game.arenaSpec.preset) || null
            });
        }

        for (let i = 0; i < setup.length; i++) {
            const ai = this.game.aiManager.aiPlayers[i];
            const playerSetup = setup[i];

            if (playerSetup.type === 'ki') {
                // Rule-based AI, no LLM controller needed
                console.log(`[OpenAIAI] Player ${i + 1} (${ai.civilization}): Using rule-based AI`);
                continue;
            }

            // LLM player. New setup carries a `connection` (endpoint + auth + model);
            // fall back to the legacy flat fields for safety.
            const conn = playerSetup.connection || {
                name: playerSetup.name,
                endpoint: playerSetup.endpoint,
                model: playerSetup.model,
                provider: playerSetup.provider,
                auth: playerSetup.apiKey ? { type: 'bearer', key: playerSetup.apiKey } : { type: 'none' }
            };

            const modelInfo = {
                id: `openai-ai-${i}`,
                name: (this._seatNames && this._seatNames[i]) || conn.name || conn.model || `Player ${i + 1}`,
                endpoint: conn.endpoint,
                provider: conn.provider || 'auto',
                auth: conn.auth || { type: 'none' },
                model: conn.model || 'default',
                // null anywhere below means "do not send it" — the provider's own default
                // then applies. That is not the same as sending a number that happens to
                // match it: an endpoint that rejects a parameter rejects it at any value,
                // and reasoning models reject temperature outright (see adaptToApiError).
                temperature: (conn.temperature == null) ? null : conn.temperature,
                topP: (conn.topP == null) ? null : conn.topP,
                topK: (conn.topK == null) ? null : conn.topK,
                minP: (conn.minP == null) ? null : conn.minP,
                presencePenalty: (conn.presencePenalty == null) ? null : conn.presencePenalty,
                repetitionPenalty: (conn.repetitionPenalty == null) ? null : conn.repetitionPenalty,
                reasoning: conn.reasoning == null ? '' : conn.reasoning,
                thinkingSend: conn.thinkingSend || null,
                extraBody: conn.extraBody || null,
                maxTokens: conn.maxTokens || 8192, // per-model cap on reply length (default 8192)
                contextSize: conn.contextSize || null, // context budget (tokens); also Ollama num_ctx (null = 65536)
                maxContext: conn.maxContext || null, // model's real max context — hard ceiling for the budget
                minimizeTokens: !!conn.minimizeTokens, // true = compact one-line history (Option A)
                toolFallback: !!conn.toolFallback, // true = accept inline JSON when no tool call arrives
                language: conn.language || 'en', // language the model reasons/answers in (independent of GUI)
                // EXPERIMENTAL. How many overlapping requests this seat may keep in the
                // air. 1 is today's behaviour exactly. See the lane pool below.
                lanes: Math.max(1, Math.min(4, Number(conn.lanes) || 1)),
                libraryId: conn.libraryId != null ? conn.libraryId : null,
                customSystemPrompt: playerSetup.systemPrompt || null,
                // An MCP seat's address on the hub, and the harness that plays it.
                mcpToken: conn.mcpToken || null,
                harness: conn.harness || null
            };

            // If no explicit model was chosen, discover one from the endpoint
            // (provider-aware: OpenAI /models, Anthropic /models, Ollama /api/tags).
            if ((!conn.model || conn.model === 'default') && modelInfo.provider !== 'mcp') {
                try {
                    const probe = await OpenAIAIManager.testConnection(conn.endpoint, modelInfo.auth, modelInfo.provider, 6000);
                    if (probe.ok && probe.models && probe.models.length) {
                        modelInfo.model = probe.models[0];
                        if (!conn.name) modelInfo.name = probe.models[0];
                    }
                } catch (err) {
                    console.warn(`[OpenAIAI] Could not discover models from ${conn.endpoint}:`, err.message);
                }
            }

            const controller = {
                id: ai.id,
                aiPlayer: ai,
                model: modelInfo,
                seriesKey: playerSetup.seriesKey || null,   // who it is, in whatever seat it sits
                carriedWord: carried[i],                    // its own words from the match before, or null
                lastTurnTime: 0,
                turnCount: 0,
                paused: false, // spectator can pause a model (e.g. when it runs out of quota)
                conversationHistory: [], // Stores {action, result} for feedback loop
                turnLog: [], // Rolling multi-turn pairs {user, assistant} for Option C
                _pendingTurnUser: null, // compact state for THIS turn, stored after the reply
                lastActionResult: null, // Most recent action result for next turn
                pendingAdvice: [], // Spectator advice to inject into the next prompt
                objective: '', // Model-authored standing goal ("why"), persists until it changes it
                plan: [], // Model-authored short ordered sub-goals, persists until rewritten
                pendingAttackReports: [], // open attack-move orders awaiting an arrival verdict
                stats: this.newStats() // Behavior/performance metrics for the summary
            };

            // ---- Lanes ---------------------------------------------------------
            // A LANE owns one request; the SEAT owns the match. Each lane is a facade
            // over the controller (Object.create), so anything it does not set itself
            // -- aiPlayer, conversationHistory, turnLog, stats, objective, plan -- is
            // read straight off the seat. One brain, several mouths.
            //
            // Per-turn scratch (_abort, _moveNo, _pendingTurnUser, _answeredVia...) is
            // written on the lane, so two overlapping requests cannot stamp over each
            // other's. That is the whole reason lanes are objects rather than a counter.
            //
            // Two kinds of field must NOT land on a lane:
            //   * endpoint health -- _failStreak, _sameErrStreak, _lastErrKey, _healStage.
            //     N lanes would each need their own N failures before the self-heal
            //     ladder fired, so a poisoned history would take N times as long to
            //     clear. The history is shared; its remedy has to be too.
            //   * anything a SEAT lookup reads back -- _moveNo, _moveMs, _sentIdle,
            //     _idleTaken. pushDecisionFor and noteIdleTaken find the controller by
            //     aiPlayer, which yields the seat and never a lane, so a value written
            //     on the lane would read as undefined there.
            // Both are written through `.seat`, which points at the controller from a
            // lane and at itself from the seat -- so the same line is correct either way.
            //
            // Lanes are built once and reused for the whole match. A lane rebuilt per
            // turn would drop the very fields above between turns.
            controller.seat = controller;
            controller.lanes = [];
            for (let i = 0; i < modelInfo.lanes; i++) {
                const lane = Object.create(controller);
                lane.laneNo = i;
                lane.busy = false;
                // Own property, deliberately. `lane.pendingLog || (lane.pendingLog = [])`
                // would otherwise resolve through the prototype and push a lane's held
                // entries into the seat's array -- where a sibling's kickoff clears them.
                lane.pendingLog = [];
                controller.lanes.push(lane);
            }
            if (controller.stats) controller.stats.laneCount = controller.lanes.length;
            // Kept as a read-only view so every existing reader -- including ui.js's
            // "thinking" dot -- keeps working without knowing lanes exist. The setter
            // is deliberately release-only: nothing may claim a lane through it.
            Object.defineProperty(controller, 'pending', {
                get() { return (this.lanes || []).some(l => l.busy); },
                set(v) { if (!v) (this.lanes || []).forEach(l => { l.busy = false; }); },
                enumerable: false, configurable: true
            });

            this.aiControllers.push(controller);
            console.log(`[OpenAIAI] Assigned model "${modelInfo.name}" (${modelInfo.endpoint}) to AI "${ai.civilization}" (${ai.id})`);
        }

        // Two seats can legitimately run the SAME library entry — one OpenRouter key,
        // (Colliding names were suffixed #1/#2 before the header was written, above.)

        console.log(`[OpenAIAI] Initialized ${this.aiControllers.length} LLM controllers from Arena setup`);
        // Not awaited: it only reads files this page already loaded, and the match need
        // not wait for its own fingerprint.
        this.writeContract().catch(e => console.warn('[OpenAIAI] contract not recorded', e));
    }

    // What one seat is offered. The system prompt is rendered per seat -- its edit, its
    // civilization, its language -- which is why this runs after the controllers exist.
    contractFor(controller) {
        const model = controller.model || {};
        const tools = (model._reqOpts && model._reqOpts.omitTools) ? null
            : OpenAIAIManager.toolsFor(model.provider || 'auto');
        return {
            system: this.buildSystemPrompt(controller.aiPlayer),
            template: model.customSystemPrompt || OpenAIAIManager.defaultSystemPrompt(),
            tools,
            shared: {
                dialect: model.provider || 'auto',
                limits: { commands: OpenAIAIManager.MAX_COMMANDS_PER_TURN, planSteps: OpenAIAIManager.PLAN_MAX_STEPS },
                history: model.minimizeTokens ? 'compact' : 'multi-turn',
                toolFallback: !!model.toolFallback,
                // Only where it is on, so that every other seat keeps the hash it had.
                ...(this.carrySeries(model) ? { finalWordCarry: true } : {}),
            },
        };
    }

    // The contract every seat was offered, fingerprinted, as a line right after the
    // header. Texts are stored once and named by their hash, so four seats on one
    // template cost one copy. familyHash leaves out what is seat-specific by design
    // (civilization, language); see WarConditions for the rule that reads it. Nothing
    // here comes from connection settings, so no endpoint, key or path can reach it.
    async writeContract() {
        if (typeof WarConditions === 'undefined' || !this.transcripts || !this.transcripts.matchId) return null;
        const { coreHash, harnessHash } = await WarConditions.sourceHashes();
        const texts = {};
        const keep = v => { if (v == null) return null; const k = WarConditions.hash(v); texts[k] = v; return k; };
        const seats = this.aiControllers.map(c => {
            const p = this.contractFor(c);
            const family = Object.assign({ template: WarConditions.hash(p.template),
                                           tools: p.tools ? WarConditions.hash(p.tools) : null, harnessHash }, p.shared);
            const exact = Object.assign({}, family, { system: WarConditions.hash(p.system),
                language: (c.model && c.model.language) || 'en', civilization: c.aiPlayer.civilization });
            return { playerId: c.aiPlayer.id, seat: c.aiPlayer.seat, system: keep(p.system), tools: keep(p.tools),
                     parts: exact,
                     familyHash: harnessHash ? WarConditions.hash(family) : null,
                     hash: harnessHash ? WarConditions.hash(exact) : null };
        });
        // The rule-based seats: anchors, not contracts. A tier is a yardstick for the
        // rules it ran under and nothing more -- a rules change can move it -- so each is
        // keyed to this core hash and says outright it is not contract-identical.
        const driven = new Set(this.aiControllers.map(c => c.aiPlayer));
        const anchors = ((this.game.aiManager && this.game.aiManager.aiPlayers) || [])
            .filter(ai => !driven.has(ai))
            .map(ai => ({ playerId: ai.id, seat: ai.seat, profile: ai.profile || 'standard',
                          ...(ai.level && ai.level !== 'classic' ? { level: ai.level } : {}), coreHash, contractIdentical: false }));
        const record = { type: 'contract', schema: WarConditions.SCHEMA, rulesId: WarConditions.RULES_ID,
                         coreHash, harnessHash, coreFiles: WarConditions.CORE_FILES, seats, anchors, texts };
        if (this.transcripts.matchMeta && typeof WarEval !== 'undefined') {
            record.experiment = WarConditions.experiment(this.transcripts.matchMeta, record, WarEval.SCALE);
        }
        this.contract = record;
        this.transcripts.addHeaderLine(record);
        return record;
    }

    // ----------------------------------------------------------------
    // 3. Build COMPACT game state JSON for a specific AI player
    //    Target: < 25,000 tokens (server limit: 32,000)
    // ----------------------------------------------------------------
    // The state a seat is sent, built and then committed. Two steps (review #6 step 7):
    // observe() only LOOKS -- it reads the world and returns the state together with
    // what the seat must remember for having been shown it, and changes nothing. So the
    // same moment can be observed twice with the same result, which a replay, a fork or
    // a spectator's preview all need. commitObservation() then records what was shown:
    // the turn counter, remembered enemy buildings, node counts and any "node emptied"
    // event, and the snapshot the executor later checks commands against. A turn does
    // both; nothing else should commit.
    buildGameStateJSON(controller) {
        const { state, pending } = this.observe(controller);
        this.commitObservation(controller, pending);
        return state;
    }

    commitObservation(controller, p) {
        const ai = controller.aiPlayer, game = this.game;
        // Events first: they carry the turn counter as it stood when they happened.
        if (game.logPlayerEvent) p.events.forEach(text => game.logPlayerEvent(ai, text));
        ai._turnSeq = p.turnSeq;
        if (!ai._knownResIdx) ai._knownResIdx = new Set();
        if (p.nodes.touched) {
            if (!ai._knownResAmt) ai._knownResAmt = Object.create(null);
            for (const [idx, amount] of p.nodes.seen) { ai._knownResIdx.add(idx); ai._knownResAmt[idx] = amount; }
        }
        ai._lastNodeCounts = p.lastNodeCounts;
        ai._knownEnemyBuildings = p.knownEnemyBuildings;
        if (p.unitMemory) ai._unitMemory = game.mergeUnitMemory(p.unitMemory, ai._unitMemory, p.unitMemoryAt);
        // Seen since this state was built (updateEnemyBuildingDiscovery), for the first time
        // or anew, is kept; what the build dropped stays dropped -- it only drops buildings
        // already gone.
        if (p.enemyBuildingSeen) {
            const before = p.enemyBuildingSeenBefore || new Map();
            for (const [bld, snap] of ai._enemyBuildingSeen || []) if (bld.health > 0 && (!p.enemyBuildingSeen.has(bld) || before.get(bld) !== snap)) p.enemyBuildingSeen.set(bld, snap);
            ai._enemyBuildingSeen = p.enemyBuildingSeen;
        }
        controller._sentIdle = p.sentIdle;
        controller._shownWorkers = p.shownWorkers;
        controller._shownWorkerPools = p.workerPools;
        controller.seat._idleTaken = 0;
        controller.seat._shownTargetIds = p.shownTargetIds;
        controller.seat._rememberedTargetIds = p.rememberedTargetIds;
        controller._shownTargetIds = p.shownTargetIds;
        controller._rememberedTargetIds = p.rememberedTargetIds;
        controller._shownState = p.shownState || null;
        controller._turnPriorCmds = [];
        controller._shownBuildings = p.shownBuildings;
        controller._shownResearched = p.shownResearched;
        controller._shownResearching = p.shownResearching;
        controller._shownAgeUpgrading = p.shownAgeUpgrading;
        if (controller.seat._peak) Object.assign(controller.seat._peak, p.peak);
        else controller.seat._peak = p.peak;
        // With the seat's turn counter: explore's scout choice reads it, so a replay sets it.
        this.noteInput('observe', ai.id, Object.assign({ turnCount: (controller.seat || controller).turnCount || 0 },
            controller.laneNo != null ? { lane: controller.laneNo } : {}));
    }

    observe(controller) {
        const ai = controller.aiPlayer;
        const game = this.game;
        // Everything this look would once have written, collected for the commit.
        const pending = { events: [], nodes: { touched: false, seen: new Map() } };
        const civ = getCivilization(ai.civilization);
        const ages = ['stone', 'neolithic', 'bronze', 'iron'];
        const ageOrder = ages;
        const currentAgeIndex = ageOrder.indexOf(ai.age);

        // --- Player identity ---
        const playerObj = {
            id: ai.id,
            civilization: ai.civilization,
            // The same German source string, sent every turn of every match. Kept as
            // a field (dropping it would change the state's shape for no gain) but
            // translated into the model's own language.
            civilizationName: (civ?.name && typeof tgIn === 'function')
                ? tgIn((controller.model && controller.model.language) || 'en', civ.name)
                : (civ?.name || ai.civilization),
            isHuman: false
        };

        // --- Epoch --- (costs come from the shared AGE_COSTS table in civilizations.js)
        const nextEpoch = currentAgeIndex < ages.length - 1 ? ages[currentAgeIndex + 1] : null;

        const epochObj = {
            currentEpoch: ai.age,
            nextEpoch: nextEpoch,
            nextEpochCost: nextEpoch ? AGE_COSTS[nextEpoch] : null,
            upgradeInProgress: ai.currentAgeUpgrade ? {
                targetEpoch: ai.currentAgeUpgrade.targetAge,
                progressPercent: Math.round((ai.currentAgeUpgrade.progress / ai.currentAgeUpgrade.duration) * 100),
                secondsRemaining: this.secsLeft(ai.currentAgeUpgrade.progress, ai.currentAgeUpgrade.duration)
            } : null
        };

        // --- Resources ---
        // Amounts only. Population used to live in here and did not belong: one object
        // carrying both stockpiles and head counts is the same trap the node counts fell
        // into, where a model read "gold: 18" as an amount because the object beside it
        // held amounts under the very same keys.
        const resourcesObj = {
            food: Math.floor(ai.resources.food),
            wood: Math.floor(ai.resources.wood),
            stone: Math.floor(ai.resources.stone),
            gold: Math.floor(ai.resources.gold)
        };

        // --- Population ---
        // capacityNow is what the houses and Town Centers standing right now allow;
        // capacityCeiling is the game's hard limit, which building more can never pass.
        // Two ceilings need names that say which one binds: a model anchoring on the 100
        // concludes it has room for ninety more and stops building houses.
        //
        // No "free" field. It was here (populationFree = capacity - used) and is gone on
        // purpose: subtracting two numbers that both stand right there is the model's
        // work, the same reason the undiscovered node count is not pre-computed either.
        // "used" is the slots occupied, as the schema says: the living and, since b1266,
        // those in training, who hold their slots from the order on. It is the number
        // the train gate compares, so a refusal never disagrees with the state it follows.
        const populationObj = {
            used: ai.resources.population + ((typeof Game !== 'undefined' && Game.populationInTraining) ? Game.populationInTraining(ai) : 0),
            capacityNow: ai.resources.maxPopulation,
            capacityCeiling: (typeof MAX_POPULATION_CAP !== 'undefined') ? MAX_POPULATION_CAP : 100
        };

        // --- Battle report: losses, kills and raids since a while back ---
        // (game.logPlayerEvent feeds this; without it deaths between turns were
        // completely invisible to the model.)
        //
        // Read LATE — see the node-exhaustion check further down, which logs an event of
        // its own while building this same state. Snapshotting here, where this section
        // reads, put that event one turn behind the number that caused it: the model
        // would see stone fall to zero with no explanation, and only be told why on the
        // following turn. Which is the exact frame that confused one in the first place.
        // This expired by DISPLACEMENT only — the last 8 of a 14-slot ring, with no
        // notion of age — which fails at both ends. The busy end was already known and
        // worked around: notices evicted by newer ones before the owner's next turn,
        // which is why building losses were moved into their own ledger. The quiet end
        // was not. One match left "your last discovered food node has been emptied" in
        // this list for THIRTY-TWO MINUTES, still labelled as news at "2755s ago",
        // beside a nodes.discovered.food that by then read 8. True when it fired,
        // false for most of the match it was shown in — and worse than never sending
        // it, because the model had no reason to distrust the one channel that exists
        // to tell it what changed.
        //
        // Keyed on the player's OWN turns, so it survives exactly as long as it is news
        // to THAT player: nothing expires before they have had a turn to read it, and
        // nothing outlives the turn after. Two rather than one so an event landing just
        // after a state was built is still seen. A wall-clock window cannot express
        // this — turn length belongs to the model, not to the game.
        // Expiry is per ENTRY now, not one window for everything: e.ttl state-builds,
        // defaulting to the 2 this has always used.
        const buildRecentEvents = () => {
            const seq = pending.turnSeq = (ai._turnSeq || 0) + 1;
            // Events found by this look are shown now and logged on commit; here they
            // take the shape logPlayerEvent will give them.
            const found = pending.events.map(text => ({ at: game.simNow(), seq: ai._turnSeq || 0, text, ttl: 2 }));
            return (ai.events || []).concat(found).filter(e => (e.seq || 0) >= seq - (e.ttl || 2)).slice(-8).map(e =>
                `${Math.max(0, Math.round(this.game.realSecsSince(e.at)))}s ago: ${e.text}`);
        };

        // --- Orders in progress: accepted, not yet carried out ---
        // The system prompt promises the state carries secondsRemaining "for anything
        // running", and a march was the one running thing it did not. Research and the
        // age upgrade each publish a countdown; an army crossing 600 units of map for
        // ninety seconds published nothing at all, so from one turn to the next there
        // was no way to tell an order still walking from an order that never took. The
        // action description covered the gap with an instruction -- "do not reissue it
        // while they are still marching" -- which is the harness deciding a turn for the
        // model because it withheld the fact the decision needs.
        //
        // Read off the UNITS, not off pendingAttackReports. attackMove is set by both
        // attack branches (coordinates and targetId), cleared by move_units and cleared
        // by the engine on arrival, so it is the order itself rather than the
        // bookkeeping kept alongside it for the arrival check -- and it cannot go stale,
        // because the same line that stops the unit walking unsets it.
        //
        // Grouped by order token: one attack is one entry however many units carry it,
        // and with a formation every unit walks to its own slot, so grouping by
        // destination would have split one army into twenty marches. The destination
        // reported is the mean of those slots, which is the point that was ordered.
        // Units already in contact drop out -- that is a fight, and "battles" has it.
        // Contact is a live target, not the isAttacking flag: executeAttackPosition sets
        // that flag on every unit the moment the order goes out, so an army 128 seconds
        // from the enemy already reads isAttacking true with attackTarget null. Same
        // predicate the arrival resolver uses, so both agree on what "engaged" means.
        // A plain move_units walk counts too. It is the same kind of fact -- an order
        // still running, with a time left -- and it had the same instruction standing
        // in for it ("let them march before re-issuing"). Recognised by a destination
        // this manager stamped that the unit is still walking to: any later order,
        // from the model or from the engine, overwrites targetX/targetZ and the match
        // fails, so the mark cannot outlive the walk.
        const NEAR = 1;
        const marchBy = new Map();
        ai.units.forEach(u => {
            if(u._standingOrder&&u._standingOrder.token===u._orderToken)return;
            const inContact = u.isAttacking && u.attackTarget && u.attackTarget.health > 0;
            let to = null, order = null;
            if (u.attackMove && !inContact) {
                to = u.attackMove; order = 'attack_target';
            } else if (u._moveOrderTo && u.isMoving && !u.task && !u.attackMove && !u.isAttacking
                       && WarMath.hypot(u.targetX - u._moveOrderTo.x, u.targetZ - u._moveOrderTo.z) < NEAR) {
                to = u._moveOrderTo; order = 'move_units';
            }
            if (!to) return;
            const row = marchBy.get(u._orderToken) || { n: 0, sx: 0, sz: 0, eta: 0, timed: true, order };
            row.n++; row.sx += to.x; row.sz += to.z;
            row.eta = Math.max(row.eta, this.travelEtaSec(u, to.x, to.z));
            marchBy.set(u._orderToken, row);
        });
        // Queued worker assignments, ordered while the worker was building or
        // fighting. Same block as the marches because it is the same kind of fact --
        // an order the harness accepted and has not finished -- and yesterday's lesson
        // says an accepted order the state does not show is a promise nobody keeps.
        //
        // A build has a clock, so it carries one. A fight does not, and inventing a
        // number for it would be worse than leaving the field out.
        const queuedBy = new Map();
        ai.units.forEach(u => {
            const q = u._queuedAssign;
            // Where it is going: a node, or since b1279 a farm to man. One row a place, so
            // two farms of one order are two rows and neither reads as a point between them.
            const at = q && (q.node || q.farm);
            if (!at || u.health <= 0 || q.token !== u._orderToken) return;
            const key = q.farm ? q.token + ':' + Math.round(at.x) + ',' + Math.round(at.z) : q.token;
            const row = queuedBy.get(key)
                     || { n: 0, sx: 0, sz: 0, eta: 0, timed: false, order: 'assign_workers' };
            row.n++; row.sx += at.x; row.sz += at.z;
            const site = u.buildTarget;
            if (site) {
                row.timed = true;
                row.eta = Math.max(row.eta, this.secsLeft(site.buildProgress, site.buildTime));
            } else if (u.carryingResource || u.task === 'carrying') {
                // A delivery has a clock too: the walk home. The reply already quotes it,
                // so the state has to agree — a countdown that exists in one place and not
                // the other is the reader's problem, not the walker's.
                const tc = (ai.buildings || [])
                    .filter(b => b.type === 'town_center' && !b.underConstruction)
                    .reduce((best, b) => {
                        const d = WarMath.hypot(b.x - u.x, b.z - u.z);
                        return (!best || d < best.d) ? { b, d } : best;
                    }, null);
                if (tc) { row.timed = true; row.eta = Math.max(row.eta, this.travelEtaSec(u, tc.b.x, tc.b.z)); }
            }
            queuedBy.set(key, row);
        });

        const ordersInProgress = [...marchBy.values(), ...queuedBy.values()].map(r => ({
            // The command that started it, spelled the way the model spelled it, so an
            // entry can be matched back to the order that made it. NOT "action": that
            // key already means a unit's activity in friendlyUnits, and one word for two
            // things is what this whole change is undoing.
            order: r.order,
            to: [Math.round(r.sx / r.n), Math.round(r.sz / r.n)],
            units: r.n,
            // Same word research and epoch use. One vocabulary for one idea, so a model
            // that learned to read a countdown once can read all of them. Absent on a
            // queued assignment waiting on a FIGHT, which has no clock to read.
            ...(r.timed === false ? {} : { secondsRemaining: r.eta })
        }));

        // A scouting route with tiles still to come (b1084): the leg it is on, and the
        // tiles after it. The last leg is a plain explore again, shown as one always was.
        ai.units.forEach(u => {
            const r = u._route;
            if (!r || !r.stops.length || u.health <= 0 || !u.isMoving || u.targetX !== r.aimX || u.targetZ !== r.aimZ) return;
            ordersInProgress.push({ order: 'explore', unitIds: [u.handle], to: [Math.round(r.aimX), Math.round(r.aimZ)],
                route: r.stops.map(s => s.label), secondsRemaining: this.travelEtaSec(u, r.aimX, r.aimZ) });
        });
        if(game._standingOrders)ordersInProgress.push(...game._standingOrders.summary(ai));

        // --- Battles: what actually happened in the fighting ---
        // A model cannot watch a fight — it decides between snapshots. Each entry is
        // ONE engagement (clustered by location), CUMULATIVE since it began, so the
        // same battle grows turn over turn instead of arriving as fragments. Only
        // engagements this player took part in; the numbers are stated and never
        // interpreted — "their 2 heavy cavalry dealt 1800 to my 3 archers" IS the
        // counter lesson, and drawing it is the model's job, not the harness's.
        const battleNow = game.simNow();
        const sideJson = OpenAIAIManager.battleSideJson;
        const tookPart = b => [...new Set([...Object.keys(b.sides), ...Object.keys(b.struck || {})])];
        const battles = (game._battles || [])
            .filter(b => tookPart(b).includes(String(ai.id)))
            .slice(-3)
            .map(b => {
                const enemy = tookPart(b)
                    .filter(oid => oid !== String(ai.id))
                    .map(oid => {
                        const foe = (game.aiManager && game.aiManager.aiPlayers.find(a => a.id === oid)) ||
                                    (oid === 'player' ? game.player : null);
                        return Object.assign({ owner: game.seatLabel(foe || oid) }, sideJson(b, oid));
                    });
                const quiet = battleNow - b.lastAt;
                const ongoing = quiet < Game.BATTLE_QUIET_MS;
                return {
                    at: [Math.round(b.x), Math.round(b.z)],
                    ongoing,
                    // Entries are held for two minutes so a slow model still gets a
                    // turn to read them — far too long for "not ongoing" to carry it
                    // alone, since that says the same at 11 seconds and at 110. Only
                    // present once the fight has ended, so a live one pays nothing.
                    // Stamps are simulated time; what a model is told is real seconds.
                    ...(ongoing ? {} : { endedSecondsAgo: Math.round(game.realSecsSince(b.lastAt)) }),
                    secondsElapsed: Math.max(0, Math.round((game.matchMsAt(b.lastAt) - game.matchMsAt(b.startedAt)) / 1000)),
                    you: sideJson(b, ai.id),
                    enemy
                };
            });

        // --- Bonuses (only non-default) ---
        const bonusesObj = {};
        if (ai.workerHarvestBonus !== 1.0) bonusesObj.harvest = ai.workerHarvestBonus;
        // attack, health and mining stood here (to b1279): three owner fields no rule ever
        // sets, so each was undefined, never equal to 1, and written as a key with no
        // value. JSON dropped them, which is why no model ever read one.
        if (ai.techCostMultiplier !== 1.0) bonusesObj.techCostMult = ai.techCostMultiplier;

        // --- Map summary (NO fog grid - too large) ---
        // The world is a square centred on (0,0). Coordinates run from -size/2 to
        // +size/2 on both axes; the model needs this to scout the whole map for
        // enemies rather than only its own corner.
        const halfMap = Math.round(game.terrain.size / 2);
        const mapObj = {
            size: game.terrain.size,
            bounds: { minX: -halfMap, maxX: halfMap, minZ: -halfMap, maxZ: halfMap },
            // Left out while nothing of the seat stands. It read (0, 0) then, the middle of the
            // map, and a seat that had lost its base took that for its spawn (b1415).
            ...(ai.buildings.length ? { yourSpawnArea: this.getAIBuildingCenter(ai) } : {}),
            // Which tiles you occupy, and how many buildings sit in each. Was a single
            // yourBaseTile derived from getAIBuildingCenter — a CENTROID, so a player
            // holding D1 and G7 was told "E4", a tile it has nothing in. Averaging
            // positions only names a real place when there is exactly one cluster;
            // with a second base, or a base rebuilt after the first fell, it points
            // at empty ground between them.
            // The world's node counts used to sit HERE as map.nodesLeftOnMap, while the
            // player's own counts sat at the top level as discoveredNodesOnMap. Two
            // numbers meant to be compared, in two different places, neither saying its
            // unit — and a model duly read "stone: 40, gold: 18" as amounts and declared
            // the map mined out while forty stone nodes stood on it. Both now live under
            // "nodes" (see below), where the container names the unit once and the two
            // populations sit side by side.
            //
            // This replaces the prose biome brief the prompt used to carry. That line
            // said "food is scarce"; the difficulty preset it described is literally a
            // multiplier on these counts — 98 food instead of 392 on a winter map, 49
            // and half the stone on a desert one. The number says the same thing, and
            // unlike the sentence it keeps saying it as the match wears on.
            yourBaseTiles: (() => {
                const out = {};
                ai.buildings.forEach(b => {
                    const k = this.tileAt(game, b.x, b.z);
                    out[k] = (out[k] || 0) + 1;
                });
                return out;
            })(),
            // Percent of each tile this player has ever seen, keyed by the same label
            // explore() takes: column A..G west→east, row 1..7 north→south.
            //
            // Was a 7x7 matrix plus two coordinate-edge arrays. That asked the model
            // to find a cell by position, pair [row][col] with the right axis array,
            // and do the arithmetic — and a transposition produced a mirrored target
            // that was still a legal map position, so it returned OK and the scout
            // walked somewhere pointless. Nothing could report it. One label per tile
            // removes the pairing, the arithmetic and the silent failure together.
            exploration: (() => {
                const seen = game.explorationSummary(ai);
                const T = seen.length || 1;
                const out = {};
                for (let r = 0; r < T; r++) {
                    for (let c = 0; c < T; c++) out[this.tileLabel(r, c)] = seen[r][c];
                }
                return out;
            })()
        };

        // --- Resources: what you know exists, and the nodes worth walking to ---
        //
        // This was one array of every node ever scouted. On a fully explored map that
        // is 1231 entries and 18,900 tokens — 95% of the whole state, re-sent every
        // turn forever, and 300 copies alive in the transcript ring. Two questions
        // were being asked of it and only two: "is more scouting worth it", which a
        // COUNT answers, and "where do I send this worker", which only the near ones
        // answer. The rest was paid for and never used.
        //
        // Nothing is taken away: assign_workers still resolves any discovered node by
        // coordinate (discoveredNodesOfType sees them all), so a remembered far node
        // stays targetable — it just is not recited every turn.
        // Every node of each type still standing in the world, found or not. Shipped
        // beside the discovered counts under "nodes" so the two are read together: the
        // gap between them is what is still out there unscouted. Deliberately NOT
        // pre-subtracted — that inference is the model's.
        const totalNodesOnMap = Object.assign({ food: 0, wood: 0, stone: 0, gold: 0 },
            (game.terrain && game.terrain.nodesLeftOnMap) ? game.terrain.nodesLeftOnMap() : {});
        const discoveredNodesOnMap = { food: 0, wood: 0, stone: 0, gold: 0 };
        const byType = { food: [], wood: [], stone: [], gold: [] };
        if (game.terrain && game.terrain.resources) {
            game.terrain.resources.forEach((res, idx) => {
                const k = this.knownAmount(ai, res, idx, game, pending.nodes);
                if (!k.known) return;        // undiscovered → hidden, must scout
                // Depleted as far as THIS player knows. A node it watched run dry
                // drops out; one a rival emptied out of sight stays listed at its
                // last-seen amount until someone looks again — the disappearance
                // would otherwise report enemy activity through fog.
                if (k.amount <= 0 || !byType[res.type]) return;
                discoveredNodesOnMap[res.type]++;
                byType[res.type].push({
                    type: res.type,
                    x: Math.round(res.x),
                    z: Math.round(res.z),
                    amount: k.amount
                });
            });
        }
        // The moment a type drops to zero, said out loud — computed HERE, from the very
        // number the model reads, and not from game.discoveredNodeCounts even though that
        // already detects the same crossing for the results graph. The two do not mean the
        // same thing: the graph counts LIVE amounts, this counts what THIS player knows,
        // and the difference is deliberate — a node a rival drains out of your sight stays
        // listed here at its last-seen amount. Firing from the live count would have
        // announced "your last known stone was exhausted" while the field directly beside
        // it still showed a node, which is worse than saying nothing.
        //
        // Why say it at all: a model watched its own stone count fall to zero while its
        // workers were returning stone, and concluded the harness had lost track of a node
        // rather than that the node was gone. A number that changes with no event behind
        // it is indistinguishable from a bug. Same lesson as the destroyed building.
        //
        // A fact, not a nudge — where to look next stays the model's call.
        const prevCounts = ai._lastNodeCounts;
        pending.lastNodeCounts = Object.assign({}, discoveredNodesOnMap);
        if (prevCounts) {
            ['food', 'wood', 'stone', 'gold'].forEach(k => {
                if (prevCounts[k] > 0 && discoveredNodesOnMap[k] === 0 && game.logPlayerEvent) {
                    // Says NODES, and only nodes. The first wording claimed "nothing you
                    // have discovered still holds food", which is plainly false beside two
                    // farms holding 300 each — listed in the very same state. This event
                    // knows one thing and must not speak for the rest of the economy.
                    // Naming the field ties the event to the number that moved, which is
                    // the whole point of having it.
                    pending.events.push(`Your last discovered ${k} node has been emptied — nodes.discovered.${k} is now 0.`);
                }
            });
        }
        // Nearest per TOWN CENTER, not globally nearest: with two bases the ten
        // closest overall can all sit around one of them and leave the other blind.
        // Anchored on Town Centers because that is exactly what assign_workers picks
        // when given no coordinates — so this lists the nodes the harness would
        // choose anyway, instead of the 1231 it would not.
        const tcAnchors = ai.buildings.filter(b => b.type === 'town_center' && !b.underConstruction);
        const anchors = tcAnchors.length ? tcAnchors
            : (ai.buildings.length ? [ai.buildings[0]] : (ai.units.length ? [ai.units[0]] : []));
        const nearby = new Map();
        // Stone and gold in FULL: 58 nodes between them on a whole map, and they are
        // the scarce ones — "where is the gold" is the question least worth truncating.
        byType.stone.concat(byType.gold).forEach(n => nearby.set(n.x + ',' + n.z, n));
        anchors.forEach(a => ['food', 'wood'].forEach(ty => {
            byType[ty]
                .map(n => ({ n, d: WarMath.hypot(a.x - n.x, a.z - n.z) }))
                .sort((p, q) => p.d - q.d)
                .slice(0, OpenAIAIManager.NEAREST_PER_ANCHOR)
                .forEach(({ n }) => nearby.set(n.x + ',' + n.z, n));
        }));
        const nearestNodes = [...nearby.values()];

        // --- Buildings (compact: friendly buildings with essentials + busy/idle) ---
        // Research and age-up are player-level in the engine (ai.currentResearch /
        // ai.currentAgeUpgrade) — attribute each to ONE finished host building so a
        // researching/advancing structure reads as busy. A building is BUSY when it
        // is producing a unit, still under construction, or hosting research/age-up;
        // otherwise it is idle (free to take a new order).
        let researchHostType = null;
        if (ai.currentResearch) {
            const rt = (civ?.techTree || {})[ai.currentResearch.techId];
            researchHostType = (rt && rt.researchAt) || 'town_center';
        }
        const ageUpActive = !!ai.currentAgeUpgrade; // hosted at a Town Center
        let researchAssigned = false, ageAssigned = false;

        // Seconds a finished Wonder must be held. Needed by BOTH the owner's view of
        // its own wonder and every rival's view of it — one definition, because the
        // two countdowns are the same clock read from opposite sides.
        const required = (game.wonderRequired || 600);
        const friendlyBuildings = ai.buildings.map(b => {
            const constructing = !!b.underConstruction;
            const producing = !!b.isProducing && !constructing;
            // Age-up and tech research are DIFFERENT tasks that can run AT THE SAME
            // TIME (executeResearchTech only guards on currentResearch, executeUpgradeAge
            // only on currentAgeUpgrade). They used to share the "researching" label, so
            // a Town Center advancing an epoch reported activity "researching" while
            // research.current was null — models read that as a contradiction and sat
            // waiting for a research that did not exist. Kept apart now, each bound to
            // ONE host building, each carrying its own countdown below.
            let researching = false, advancing = false;
            if (!constructing) {
                if (ageUpActive && !ageAssigned && b.type === 'town_center') { advancing = true; ageAssigned = true; }
                else if (researchHostType && !researchAssigned && b.type === researchHostType) { researching = true; researchAssigned = true; }
            }
            const busy = constructing || producing || researching || advancing;
            const activity = constructing ? 'under_construction'
                : producing ? 'producing'
                : advancing ? 'advancing_age'
                : researching ? 'researching' : 'idle';

            const obj = {
                type: b.type,
                x: Math.round(b.x),
                z: Math.round(b.z),
                healthPct: Math.round((b.health / b.maxHealth) * 100),
                ...OpenAIAIManager.withReach(((typeof getBuildingDef === 'function' && getBuildingDef(b.type)) || {}).range),
                state: constructing ? 'under_construction' : 'complete',
                busy: busy,
                activity: activity,
                producing: producing ? b.productionType : null
            };
            if (producing) {
                obj.producingSecondsRemaining = this.secsLeft(b.productionProgress, b.productionDuration);
            }
            if (constructing) {
                obj.buildPct = Math.round(Math.min(1, (b.buildProgress || 0) / (b.buildTime || 10000)) * 100);
                // No countdown where nobody builds (b1447): a site whose builder fell kept
                // its full number of seconds, turn after turn, as if it were under way.
                obj.buildSecondsRemaining = OpenAIAIManager.siteStaffed(ai, b) ? this.secsLeft(b.buildProgress, b.buildTime) : null;
            }
            // Say WHAT the host is busy with and WHEN it frees up, right here — a
            // model asking "when can this Town Center train again" should not have to
            // cross-reference research.current / epoch.upgradeInProgress to find out.
            if (researching && ai.currentResearch) {
                obj.researchingTech = ai.currentResearch.techId;
                obj.researchSecondsRemaining = this.secsLeft(ai.currentResearch.progress, ai.currentResearch.duration);
            }
            if (advancing && ai.currentAgeUpgrade) {
                obj.advancingTo = ai.currentAgeUpgrade.targetAge;
                obj.ageSecondsRemaining = this.secsLeft(ai.currentAgeUpgrade.progress, ai.currentAgeUpgrade.duration);
            }
            if (b.isWonder) {
                obj.wonder = true;
                // The owner used to get this boolean and nothing else, while every
                // rival was handed secondsUntilEnemyWins — the same clock, ticking on
                // ai._wonderHold, read only for the other side. So the one player whose
                // victory was running was the only one who could not see it.
                // Real seconds, as the rival's view of it below (b1021: the hold is no
                // longer 600 game seconds, so game seconds would disagree with it).
                obj.secondsUntilYouWin = constructing ? null : this.realSecs(game.wonderHoldMs() - (ai._wonderHold || 0));
                // And they were not told the rule that makes them a target. Every OTHER
                // building they own is fog-protected, so a model may reasonably infer
                // its Wonder is hidden too, tuck it in a corner, and be punished for a
                // belief the state invited. Stating the fact is not advice: what to do
                // about being visible is still entirely theirs to work out.
                obj.revealedToAll = true;
            }
            if (b.type === 'farm') {
                obj.food = Math.floor(b.foodAmount || 0);
                // A farm grows food ONLY while a worker mans it. "busy"/"activity"
                // above describe production and research, which a farm never does —
                // so they always read "idle" and say NOTHING about whether it works.
                // This flag is the farm's real status, straight from the same
                // predicate the simulation gates regrowth on.
                obj.farmed = !!game.farmFarmer(b);
            }

            return obj;
        });

        // Enemy buildings (compact: type + position). Buildings are static, so once
        // DISCOVERED they are remembered (ai._knownEnemyBuildings) and stay listed
        // even after your units look away — with "visible:false" marking a remembered
        // (last-seen) one vs a currently-in-sight "visible:true". A WONDER is an
        // existential threat and is ALWAYS revealed to everyone (ignores fog).
        const knownEnemyBuildings = pending.knownEnemyBuildings = new Set(ai._knownEnemyBuildings || []);
        // What each discovered building looked like when last seen (b1041), as a node
        // carries its last-seen amount. A remembered building used to report its LIVE
        // health, and one destroyed out of sight simply vanished: both are things the
        // seat had not seen. It is listed as last seen until its spot is seen again.
        const lastSeen = pending.enemyBuildingSeen = new Map(ai._enemyBuildingSeen || []);
        pending.enemyBuildingSeenBefore = new Map(lastSeen);   // to tell what was seen anew since (commitObservation)
        const listed = new Set();
        const enemyBuildings = [];
        const enemyWonders = [];
        // One visibility index for this state build; see buildVisionTest (ai.js).
        const seeNow = this.visionTestFor(ai, game);
        game.getAllBuildings().forEach(bldg => {
            if (ai.buildings.includes(bldg)) return;
            if (bldg.health <= 0) { knownEnemyBuildings.delete(bldg); return; } // destroyed
            if ((typeof Game !== 'undefined' && Game.hiddenSite && Game.hiddenSite(bldg))) return;   // an unstarted trebuchet site: unseen (b1110)
            const isWonder = bldg.isWonder;
            const seenNow = isWonder || seeNow(bldg.x, bldg.z);
            if (seenNow) knownEnemyBuildings.add(bldg);          // discover/refresh
            if (!seenNow && !knownEnemyBuildings.has(bldg)) return; // never discovered → hidden
            if (seenNow || !lastSeen.has(bldg)) lastSeen.set(bldg, OpenAIAIManager.buildingSighting(bldg, game));
            listed.add(bldg);
            const entry = Object.assign({}, lastSeen.get(bldg), { visible: !!seenNow });
            if (isWonder) {
                entry.isWonder = true;
                const ownerAi = game.aiManager.aiPlayers.find(a => a.buildings.includes(bldg));
                const held = bldg.underConstruction ? 0 : ((ownerAi && ownerAi._wonderHold) || 0);
                entry.state = bldg.underConstruction ? 'under_construction' : 'complete';
                entry.secondsUntilEnemyWins = bldg.underConstruction ? null : this.realSecs(game.wonderHoldMs() - held);
                enemyWonders.push(entry);
            }
            enemyBuildings.push(entry);
        });
        // Remembered and no longer standing: still where it was seen, as it was seen, until
        // that spot is in sight again and shows it gone. A Wonder's fall is public, as its
        // standing is.
        lastSeen.forEach((snap, bldg) => {
            if (listed.has(bldg)) return;
            if (bldg.isWonder || seeNow(snap.x, snap.z)) { lastSeen.delete(bldg); return; }
            // Destroyed by this seat's own units: it was there, so it knows (b1052), as for
            // units. GLM razed a Town Center and moved on before its next turn, and its
            // state listed that Town Center as standing, at 100%, for ten minutes.
            const killer = bldg.health <= 0 && bldg._lastAttacker;
            if (killer && killer.owner === ai.id) { lastSeen.delete(bldg); return; }
            // Its owner is out: a defeated seat leaves the board (b1053), and that is public.
            const owner = game.aiManager.aiPlayers.find(p => p.id === bldg.owner);
            if (owner && owner._eliminated) { lastSeen.delete(bldg); return; }
            enemyBuildings.push(Object.assign({}, snap, { visible: false }));
        });

        // --- Units (compact: friendly units with type + position, and for fighters
        //     what they are doing) ---
        //
        // WORKERS CARRY NO "action". It was the third translation table between the
        // same two vocabularies -- JOB_ACTION turned food/wood/stone/gold into
        // "harvesting", farm into "farm_work", fighting into "attacking" -- and those
        // invented words were what models typed into assign_workers' "from". Measured
        // across one match: 48% of worker actions read "returning", a word that names
        // no pool at all, and "returning" is exactly what four rejected calls sent.
        //
        // Aligning it with the job name would have fixed the leak and left a field that
        // says per unit what "workers" already says per pool. asp67: "remove action, it
        // is just a dublette of job." The pool tally answers how many; "from" moves them
        // by pool; neither needs a per-worker label. It cost 289 chars a state, 2.5% of
        // the whole thing, to restate a total and teach a wrong word.
        //
        // Fighters keep theirs. They have no pools, so nothing to collide with, and
        // marching-vs-attacking is a distinction the state cannot make any other way.
        const friendlyUnits = ai.units.map(u => {
            let action = 'idle';
            // isAttacking means "under a combat order", not "in contact". The engine
            // gates the whole attack-move loop on it -- the aggro scan AND the walk to
            // the objective -- so it goes up the moment the order is issued and stays up
            // for the entire march. The flag is load-bearing and correct; calling it
            // "attacking" in the state was not. An army two minutes from the enemy read
            // as fighting, which is the one thing a commander cannot check by looking.
            // A live target is the difference, and it is the same test ordersInProgress
            // and the arrival resolver use.
            if (u.isAttacking) {
                const inContact = u.attackTarget && u.attackTarget.health > 0;
                action = (!inContact && u.attackMove) ? 'marching' : 'attacking';
            }
            else if (u.task === 'harvesting') action = 'harvesting';
            else if (u.task === 'carrying' || u.carryingResource) action = 'returning';
            else if (u.task === 'building') action = 'building';
            else if (u.task === 'repairing') action = 'repairing';   // an engineer mending a trebuchet (b1110)
            else if (u.task === 'farm_work') action = 'farm_work';
            else if (u.isMoving) action = 'moving';

            return {
                // The one thing that makes a unit addressable. Without it "move a
                // crossbowman" resolves to whichever is nearest the DESTINATION, which is
                // the opposite of what you want when the point is to fetch a wounded one.
                id: u.handle,
                type: u.type,
                x: Math.round(u.x),
                z: Math.round(u.z),
                healthPct: Math.round((u.health / u.maxHealth) * 100),
                ...OpenAIAIManager.withReach(u.range),
                // Workers report jobs elsewhere; standing groups report intent once
                // in ordersInProgress instead of repeating it on every soldier.
                // Except an engineer away on a trebuchet job (b1110): in asp67's match of
                // 24 October (15:14) one walking from its formation to a site showed no
                // action, the seat took the site for unattended and sent a second engineer
                // 700 from its academy.
                ...(u.type === 'worker'||(u._standingOrder&&u._standingOrder.token===u._orderToken&&!OpenAIAIManager.engineerOnJob(u)) ? {} : { action })
            };
        });

        // --- Worker breakdown: a live tally of what your villagers are doing, so the
        //     model can rebalance the economy at a glance (counts workers only). ---
        //     "onX" counts EVERY worker whose job is X, at any point in the gather
        //     cycle — walking out, at the node, or carrying a load home. It used to
        //     count only those standing on a node, with the whole return leg dumped
        //     into an unattributed "returning" bucket, so three workers all on wood
        //     read as harvestingWood 1 / returning 2. The staffing figure a model
        //     rebalances from was understating itself by however long the walk is.
        //
        //     There was a "carryingX" here too — how many of each were holding a load
        //     — so a model could work out how many moved for free. It was removed
        //     because it cannot survive the trip: a gather round trip runs 12-32s and
        //     a reply takes 1.6-36s, so by the time the action lands the figure is a
        //     whole cycle old and describes different workers. Spilling is decided at
        //     EXECUTION now, via assign_workers' allowSpill, where the truth is known.
        // Keyed by the JOB NAME workerJob returns, which is also what assign_workers'
        // "from" takes. There used to be a table here renaming them on the way out --
        // food became onFood, farm became onFarms -- and "from" then asked for the
        // original name back. Models read workers.onStone, sent "onStone", and were
        // refused for spelling a word we had taught them: twelve times in one match,
        // and once with "returning" and "harvesting" lifted off friendlyUnits[].action
        // in the match before. That is not a model failing to read the schema, it is
        // the schema disagreeing with the state it describes.
        //
        // The comment further up records this pair drifting twice already, both times
        // over MEANING, both times fixed by sharing workerJob. This is the third, over
        // NAMING, and the fix is the same shape: one classifier, one word.
        const wk = {
            total: 0, idle: 0, building: 0, farm: 0, scouting: 0, moving: 0,
            fighting: 0, food: 0, wood: 0, stone: 0, gold: 0
        };
        ai.units.forEach(u => {
            if (u.type !== 'worker') return;
            wk.total++;
            wk[OpenAIAIManager.workerJob(this.game, u) || 'moving']++;
        });
        // What this snapshot PROMISED, kept for the executor. workers.idle flickers:
        // a worker whose node runs dry is idle until the next pass puts it on another
        // one, and measured on a six-worker seat that is 0.2-2s at a time, non-zero in
        // 28% of samples. A seat that reads "idle: 3", thinks for eight seconds and
        // asks for idle hands is not making a mistake -- it is answering a state that
        // expired while it thought, which is the definition of a contended turn and
        // not of a rejected one.
        // On the LANE, because it describes the snapshot THIS request was sent, and two
        // lanes are sent different ones. executeTurn republishes the answering lane's
        // value to the seat, which is where the executor's seat-lookup reads it.
        pending.sentIdle = wk.idle;
        // Keep both the published tally and private membership. Tasks may finish
        // during inference; identities let the executor fulfill that same source
        // request, while order tokens protect workers explicitly reassigned since.
        pending.shownWorkers = Object.assign({}, wk);
        pending.workerPools = this.workerPoolsOf(controller);
        // ...and the tally of how many of them this turn's own calls spend. A reply may
        // carry three commands; if the first builds and the second asks for idle hands,
        // the pool was emptied by the model, not by the clock. That is the one version
        // of this rejection the model can act on, so it has to be told apart from the
        // two it cannot -- see the empty-pool branch in executeAssignWorkers.
        //
        // Zeroed in executeTurn rather than here: it counts what the COMMANDS spend, and
        // with two lanes a sibling's state build would land between this turn's reply
        // and its commands running, resetting the tally the executor is about to fill.
        // Kept here too so a seat that never reaches executeTurn starts from zero.

        // Enemy units: what is in sight now, and what this seat remembers of the rest as
        // last seen (asp67, b1042) -- see game.noteUnitSighting. Refreshed here, so the
        // in-sight entries are exact; the scan between turns keeps the remembered ones.
        // On a copy, committed with the rest of what this look learnt.
        const lookedAt = pending.unitMemoryAt = game.simNow();
        const memory = { id: ai.id, _unitMemory: pending.unitMemory = game.copyUnitMemory(ai) };
        const sighted = new Set();
        game.getAllUnits().forEach(unit => {
            if (ai.units.includes(unit) || !(unit.health > 0)) return;
            if (!seeNow(unit.x, unit.z)) return;
            game.noteUnitSighting(memory, unit, lookedAt);
            sighted.add(String(unit.id));
        });
        game.sweepUnitMemory(memory, sighted, seeNow, lookedAt);
        const enemyUnits = game.rememberedUnits(memory);

        // --- Research (compact) ---
        const techs = civ?.techTree || {};

        // Researched tech IDs only
        const researchedTechIds = Object.keys(techs).filter(tid => ai.researchedTechs[tid]);

        // Current research
        const currentResearch = ai.currentResearch ? {
            techId: ai.currentResearch.techId,
            progressPercent: Math.round((ai.currentResearch.progress / ai.currentResearch.duration) * 100),
            secondsRemaining: this.secsLeft(ai.currentResearch.progress, ai.currentResearch.duration)
        } : null;

        // Available techs. Already filtered to what is researchable in principle —
        // not yet researched, age reached, prerequisites done — so the gates that can
        // still stand are the host building and the price. "host" was never reported:
        // a tech researched at a Market appeared here whether or not a Market existed,
        // and executeResearchTech refuses on exactly that. Same shape as the other two
        // vocabularies, so one reading habit covers all three.
        const availableTechs = Object.keys(techs)
            .filter(tid => {
                const t = techs[tid];
                if (ai.researchedTechs[tid]) return false;
                if (ageOrder.indexOf(t.requiredAge) > currentAgeIndex) return false;
                if (t.requires) {
                    for (const req of t.requires) {
                        if (!ai.researchedTechs[req]) return false;
                    }
                }
                return true;
            })
            .map(tid => {
                const t = techs[tid];
                const costMult = ai.techCostMultiplier || 1;
                const cost = {
                    food: Math.floor((t.cost.food || 0) * costMult),
                    wood: Math.floor((t.cost.wood || 0) * costMult),
                    stone: Math.floor((t.cost.stone || 0) * costMult),
                    gold: Math.floor((t.cost.gold || 0) * costMult)
                };
                const at = t.researchAt || 'town_center';
                const blockedBy = [];
                if (!ai.buildings.some(b => b.type === at && !b.underConstruction)) blockedBy.push('host');
                if (!ai.resources.hasResources(cost)) blockedBy.push('cost');
                return { id: tid, effect: OpenAIAIManager.techEffect(ai.civilization, tid, t), cost, researchAt: t.researchAt, blockedBy };
            });

        const researchObj = {
            researched: researchedTechIds,
            current: currentResearch,
            available: availableTechs
        };

        // --- Unlocked content ---
        // `units` used to be Object.keys(ai.unlockedUnits) and was structurally
        // always empty: exactly one tech in the whole game declares a unit unlock,
        // so for three civs out of four the field could never populate. It was the
        // only thing resembling a vocabulary for train_unit, and it never had one.
        // trainableUnits (below) replaces it with the real per-civ list.
        const unlockedContent = {
            buildings: Object.keys(ai.unlockedBuildings || {})
        };

        // Every buyable thing — tech, unit, structure — is described the same way: its
        // PRICE, which is a constant of the world, and the gates standing in the way
        // right now. An empty blockedBy means you can order it this turn.
        //
        // The price stays because it is what a plan is made of: "missing 50 gold" is
        // true for one tick, "costs 100 gold" is true all match, and only the second
        // lets a model work out what three of them would come to. The gates are here
        // because otherwise the only way to learn one is to attempt the buy and be
        // rejected — and rejections are SCORED (successRate is the heaviest term in
        // soundness), so the harness would be manufacturing the mistake it marks down.
        //
        // One list, not a boolean per gate: canAfford, readyToBuild, readyToTrain and
        // researched were each derivable from the others, and fields that must agree
        // are how a contract drifts apart.
        //
        // Gate names: "age" (epoch not reached), "tech" (unlock tech not researched),
        // The list in the prompt is presented as CLOSED, so it has to be complete: a
        // model that reads it as exhaustive and then meets an unlisted code has been
        // given wrong information by us, not made a mistake of its own. "pop" was
        // missing for months -- 187 occurrences in one 81-turn match, every one of them
        // a unit the seat could not train because it sat at the population cap.
        //
        // Emitted anywhere in trainableUnits / buildableStructures / research.available:
        //   age  tech  host  pop  cost  alreadyBuilt  builder
        // "host" (no finished building that trains/researches it), "alreadyBuilt" (the
        // Wonder, one per player), "pop" (at the population cap), "cost" (cannot pay),
        // "builder" (b1111: no unit left that could build it -- no worker, or for a
        // trebuchet no engineer; asp67: seats with no Town Center and no villager went on
        // ordering buildings, told each time "You have no workers to build ...").
        //
        // "pop" was left out of the first version on the grounds that population is
        // already in resources and the model can compare two numbers itself. That proved
        // too much — cost is equally derivable, and cost is listed. A match settled it:
        // one seat spent 227 of its 474 turns being told "Population limit reached" by
        // the executor while trainableUnits told it, on those same turns, that nothing at
        // all stood in the way. Half a model's match spent on a gate the state denied.
        // In that same match the Market techs DID say blockedBy ["host"] and the seat
        // ignored them 21 times: where the state warns, the error is the model's; where
        // it stays quiet, the error is ours.
        //
        // Still absent, and for a reason that does hold: whether a trainer is free this
        // instant. Production runs about five seconds and turns arrive every four, so a
        // snapshot of "busy" is stale before the answer comes back. The population cap is
        // not like that — it persists until a house finishes.
        const costOf = (cost) => ({
            food: (cost && cost.food) || 0, wood: (cost && cost.wood) || 0,
            stone: (cost && cost.stone) || 0, gold: (cost && cost.gold) || 0
        });
        const tooPoor = (cost) => !(cost && ai.resources.hasResources(cost));
        const standing = (type) => ai.buildings.some(b => b.type === type && !b.underConstruction);

        // Both vocabularies list everything the civ can EVER field, not only what is
        // reachable this minute, because a plan needs to see what it is building toward.
        // That only works if each entry also says what stands in the way — a list of the
        // possible, priced but ungated, invites exactly the rejected call the prices
        // were added to prevent.
        const AGES = ['stone', 'neolithic', 'bronze', 'iron'];
        const ageReached = (need) => AGES.indexOf(ai.age) >= AGES.indexOf(need || 'stone');
        const atPopCap = (typeof Game !== 'undefined' && Game.populationFull) ? Game.populationFull(ai)
            : (ai.resources.population || 0) >= (ai.resources.maxPopulation || 0);

        // --- Trainable units: the vocabulary for train_unit's "unitType" ---
        // Nested building → age → [{id, cost, blockedBy}]. The id stays a field of its
        // own rather than being folded into the token: an early version wrote
        // "militia(stone)" as one string to save a nesting level, and models duly
        // passed that whole string as the unitType — the harness had invented a token
        // that looked copyable and wasn't. An object with an explicit "id" cannot be
        // mistaken for one.
        const trainableUnits = {};
        this.trainableUnitsFor(ai.civilization).forEach(u => {
            const host = (trainableUnits[u.at] = trainableUnits[u.at] || {});
            const def = (typeof getUnitDefFor === 'function') ? getUnitDefFor(ai.civilization, u.id) : null;
            const blockedBy = [];
            // Structural gates first, money last — the order the executor reports them.
            // A unit's own research first of all (b1060: the Maya's spotter).
            const gate = def && def.requiresTech;
            if (gate && !(ai.researchedTechs && ai.researchedTechs[gate])) blockedBy.push('tech');
            if (!ageReached(u.age)) blockedBy.push('age');
            if (!standing(u.at)) blockedBy.push('host');
            // Units are the only thing that consumes population; buildings never do,
            // which is why this gate exists here and not in buildableStructures. Mirrors
            // the executor's own check exactly (>=, one head per unit).
            if (atPopCap) blockedBy.push('pop');
            if (tooPoor(def && def.cost)) blockedBy.push('cost');
            (host[u.age] = host[u.age] || []).push({
                id: u.id, cost: costOf(def && def.cost), blockedBy, ...(gate ? { requiresTech: gate } : {}), ...this.catalogStats(ai, u.id, def),
                // What it is for, where the name does not say it (b1110).
                ...(u.id === 'engineer' ? { role: 'builds and repairs trebuchets on site; marches with the army' } : {})
            });
        });

        // --- Buildable structures for THIS civ (some civs lack e.g. the stable) ---
        // Only lists what your civilization can EVER build; if a type is missing,
        // your civ does not have it (don't waste turns trying).
        const stdBuildings = ['town_center', 'house', 'farm', 'barracks', 'archery_range', 'stable', 'academy', 'tower', 'temple', 'trebuchet', 'trebuchet_advanced'];
        // Who could build at all: any living worker builds everything but a trebuchet,
        // which only an engineer builds (b1111, "builder" below).
        const hasWorker = ai.units.some(u => u.type === 'worker' && u.health > 0);
        const hasEngineer = ai.units.some(u => u.type === 'engineer' && u.health > 0);
        const buildableStructures = stdBuildings.map(t => {
            const def = (typeof getBuildingDef === 'function') ? getBuildingDef(t) : null;
            if (!def) return null;
            const reqTech = def.requiresTech || null;
            const civSupports = !reqTech || !!techs[reqTech];
            if (!civSupports) return null; // civ can never build this
            const techDone = !reqTech || !!ai.researchedTechs[reqTech];
            // requiredAge is the CIV-effective age (unlock tech may come later
            // than the def's own age — Egypt's stable is bronze, not neolithic).
            const reqAge = (typeof effectiveBuildingAge === 'function') ? effectiveBuildingAge(ai.civilization, def) : (def.requiredAge || 'stone');
            const blockedBy = [];
            if (!ageReached(reqAge)) blockedBy.push('age');
            if (!techDone) blockedBy.push('tech');
            // The price in THIS age (a trebuchet built in the iron age costs 20% more).
            const price = (typeof buildingCost === 'function') ? buildingCost(def, ai.age) : def.cost;
            if (!(isTrebuchetBuilding(t) ? hasEngineer : hasWorker)) blockedBy.push('builder');
            if (tooPoor(price)) blockedBy.push('cost');
            // What a trebuchet becomes, and how fast it rolls (b1110): seats took the
            // standing engine for a unit and waited for it to move.
            const treb = typeof isTrebuchetBuilding === 'function' && isTrebuchetBuilding(t) ? trebuchetTierOf(t) : null;
            return { type: t, requiredAge: reqAge, requiresTech: reqTech, cost: costOf(price), blockedBy,
                ...(treb ? { becomesUnit: treb.unit, speed: this.shownSpeed(treb.speed) } : {}), ...OpenAIAIManager.withReach(treb ? treb.range : def.range) };
        }).filter(Boolean);

        // The Wonder belongs in this list. It was in no vocabulary at all: a model's
        // entire knowledge of the win condition it can BUILD was the goal line and a
        // zero-parameter action, so its price, the age it needs, and even the name of
        // the thing were discoverable only by trying.
        //
        // Advertised as "wonder", not as this civ's id. The ids differ per
        // civilization — akropolis, pyramid, firetemple, shrine — so publishing them
        // would make the SAME move a different call for each seat, and a seat with an
        // obscure id a harder one. Every seat now sends build_structure "wonder".
        // builtAs carries the id it will answer to once it stands, because that is
        // what friendlyBuildings will call it and the two must be connectable.
        const wDef = this.wonderDefFor(ai.civilization);
        if (wDef) {
            const wAge = wDef.requiredAge || 'iron';
            const wBlocked = [];
            if (!ageReached(wAge)) wBlocked.push('age');
            if (ai.buildings.some(b => b.isWonder)) wBlocked.push('alreadyBuilt');
            if (!hasWorker) wBlocked.push('builder');
            if (tooPoor(wDef.cost)) wBlocked.push('cost');
            buildableStructures.push({
                type: 'wonder', builtAs: wDef.id, requiredAge: wAge, requiresTech: null,
                isWonder: true, cost: costOf(wDef.cost), blockedBy: wBlocked
            });
        }

        // --- Buildings you have LOST recently ---
        //
        // Replaces "pendingBuildings", which read ai.pendingBuildings — a field only
        // ever populated on the HUMAN player's two-step place-a-building flow. Models
        // call createBuilding directly, so it was [] for every model on every turn,
        // and a model hunting for a Wonder it had started reasoned its way through
        // that empty array before giving up.
        //
        // What it was actually looking for is this: a building it was told it started
        // had been destroyed, and destruction leaves no trace in a snapshot. Held for
        // the same window as the battle ledger — one constant, because it is the same
        // question ("what did I miss between turns?") — and filtered by age HERE so a
        // quiet map cannot serve a stale entry.
        const recentLosses = (ai._lostBuildings || [])
            .filter(l => game.realSecsSince(l.at) * 1000 <= Game.BATTLE_KEEP_MS)   // match time (b1110)
            .map(l => Object.assign(
                { type: l.type },
                l.wonder ? { wonder: true } : {},
                { x: l.x, z: l.z, secondsAgo: Math.round(game.realSecsSince(l.at)) },
                l.to ? { to: l.to } : {}
            ));

        // --- Opponents: ALL rivals — rule-based ones and, in campaign, the human
        // too (the old list was built from LLM controllers only, leaving blind
        // spots for everyone else). Epochs and defeat are PUBLIC match facts.
        // Army/building counts are scouting rewards — they appear only after
        // FIRST CONTACT (this player has seen any unit or building of that
        // rival; see game.updateRivalContacts).
        const met = ai._metRivals || new Set();
        const aiOpponents = [];
        const pushRival = (o, key) => {
            const entry = { id: game.seatLabel(o), civilization: o.civilization, age: o.age,
                discovered: met.has(key), defeated: game.isPlayerEliminated(o) };
            if (entry.discovered) {
                // NOT "units", and not "unitsTotal" either. The tools taught a vocabulary
                // — "units" are the fighting ones (attack_target refuses workers outright)
                // and "workers" are the villagers — and then this field used the same word
                // for everything a rival owns. A model reading "59 units" as 59 soldiers
                // was applying OUR rule correctly; we were the ones breaking it. Any name
                // containing "units" keeps that door open.
                //
                // "population" is the word the game already uses for exactly this, and the
                // seat reads its own as population.used — so the two are directly
                // comparable, in the vocabulary the model already holds.
                entry.population = (typeof Game !== 'undefined' && Game.populationOf) ? Game.populationOf(o.units) : o.units.length;
                entry.buildings = o.buildings.length;
                // What this seat has seen of them and not seen die, by type, located or
                // not, and how old those sightings are (b1042). An army that slipped away
                // leaves enemyUnits once its spot is seen empty; it is not forgotten here.
                const t = game.unitMemoryTally(memory, key);
                if (t) { entry.seenAlive = t.counts; entry.seenSecondsAgo = { newest: t.newest, oldest: t.oldest }; }
            }
            aiOpponents.push(entry);
        };
        game.aiManager.aiPlayers.forEach(o => { if (o !== ai) pushRival(o, o.id); });
        if (!game.spectatorMode && game.player) pushRival(game.player, 'player');

        // --- Threats (what is attacking YOU right now — go defend!) ---
        const nowMs = game.simNow();
        const underAttack = [];
        const scanHit = (ent, kind) => {
            if (!ent || ent.health <= 0) return;
            if (!ent._lastDamageTime || nowMs - ent._lastDamageTime > 6000) return;
            const atk = ent._lastAttacker;
            underAttack.push({
                kind, type: ent.type, x: Math.round(ent.x), z: Math.round(ent.z),
                healthPct: Math.round((ent.health / ent.maxHealth) * 100),
                attackerAt: atk ? { x: Math.round(atk.x), z: Math.round(atk.z), owner: game.seatLabel(atk.owner) } : null,
                // Nothing of yours answered (b1042; was the UNDER ATTACK line's tail).
                ...(ent._defense && ent._defense.none && nowMs - ent._defense.at <= 6000 ? { noDefenders: true } : {})
            });
        };
        ai.buildings.forEach(b => scanHit(b, 'building'));
        ai.units.forEach(u => scanHit(u, 'unit'));
        const threatsObj = {
            underAttack: underAttack,                       // your stuff currently taking fire — defend it
            enemyWonders: enemyWonders                       // existential: destroy these or you lose
        };

        // --- Clock ---
        //
        // The prompt tells a model "TIME PASSES between turns" and the state is full
        // of seconds — buildSecondsRemaining, secondsUntilEnemyWins, secondsAgo — but
        // nothing said how long a turn IS, so none of them could be converted into
        // decisions. A 40s build is thirteen turns for a 3s seat and one turn for a
        // 37s seat; both were told "40". That is not strategy separating them.
        //
        // An AVERAGE rather than the last gap: one retry or one long reasoning burst
        // makes a single sample useless to plan on. And no derived "turnsRemaining" —
        // that is the model's arithmetic to do, and it would bake in an assumption
        // that cadence holds when a slowing endpoint is exactly when it does not.
        // The match clock, in real seconds: stopped while paused, still in lockstep while
        // the seats think. It subtracted the timeline's wall-clock origin from the
        // simulation clock after review #6 step 3 moved battleNow onto simulated time --
        // two different clocks -- and so read 0 on every turn of every match from build
        // 934 to 949: 314 turns out of 314 in one recorded match.
        const clockObj = {
            matchSeconds: Math.max(0, Math.round(((game.clock && game.clock.matchMs) || 0) / 1000))
        };
        const gaps = (controller && controller.turnGaps) || [];
        // Omitted on the first turn: no interval has been observed yet, and seeding it
        // from the configured breather would be a guess wearing a measurement's clothes.
        if (gaps.length) {
            clockObj.averageSecondsBetweenTurns =
                Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length / 1000);
        }
        // Turn-based only, where a deadline actually exists. Publishing it is what lets
        // a model spend its thinking budget deliberately; enforcing it silently only
        // punished models for not guessing a number we already knew. Absent in
        // real-time mode rather than reported as null or infinity — there is no
        // deadline there, and a field that answers a question the mode never asks is
        // one more thing to reason past.
        if (this.turnBased) clockObj.secondsToAnswer = Math.round(this.roundTimeoutMs() / 1000);
        // Lockstep: the most the world plays per round, while the seats think.
        if (this.turnBased && this.game && this.game._lockstep) clockObj.worldSecondsPerRound = this.game._lockstep.sliceMs / 1000;

        // --- Game stats ---
        const gameStatsObj = {
            // wonderTimer/wonderHeld were dropped: they read game.wonderTimer and
            // game.wonderHeld, which belong to the HUMAN player's wonder — and
            // checkWinConditions returns early in spectator mode, so in an arena they
            // were permanently 0 and false for every seat. Tokens spent every turn to
            // imply a clock that never moved. The owner's real clock now rides on its
            // own wonder as secondsUntilYouWin.
            // NOT realSecs. Every other duration is converted to real seconds at the
            // speed currently running, which is right for them -- but this one describes
            // a clock that can only ever tick at 1x, because anyWonderStanding() forces
            // the match back to 1x the moment a Wonder exists. Quoting it at 4x told a
            // model it had to hold for 150s; it spent its economy on that promise, the
            // Wonder went up, the speed dropped, and the requirement became 600s. A
            // number invalidated by the one act it exists to describe.
            wonderRequired: required,
            opponents: aiOpponents
        };

        // Every target id this seat is being SHOWN this turn. When an attack later
        // fails with "not found", this is what separates a target that DIED in the
        // seconds the model spent thinking — which the state cannot forewarn and must
        // not be scored — from an id that was invented or dragged in from a stale turn,
        // which is a real mistake. Recorded here because this object is the only thing
        // the model saw.
        if (controller) {
            // Both of these are written HERE, on a lane, and read elsewhere off the
            // SEAT -- the target-gone check finds its controller from the aiPlayer, and
            // the closing question is asked of the seat. Written on the lane they would
            // never reach either reader: _shownTargetIds would read as undefined, so
            // "that target died while you were thinking" would stop firing and the model
            // would be charged for the harness's own timing; _peak would read as
            // undefined and the final word would lose its "Peak:" line entirely.
            // Both are true at ONE lane as well -- the lane, not the seat, has built
            // state ever since the pool landed.
            // Shown, but only as remembered (b1052): a target that is gone may have been
            // gone for a long time, so "it died while you were thinking" is not the reason.
            pending.rememberedTargetIds = new Set((enemyBuildings || []).filter(b => b && b.visible === false).map(b => String(b.id)));
            pending.shownTargetIds = new Set(
                [].concat((enemyUnits || []).filter(u => u && u.visible), enemyBuildings || [])
                  .map(e => String(e && e.id)).filter(x => x && x !== 'undefined'));

            // What this snapshot PROMISED about the player's own progress, for the
            // duplicate check in the executor. On the LANE, deliberately: two lanes are
            // sent different snapshots, and the whole question is what THIS one saw.
            //
            // A second lane is asked before the first lane's answer has landed, so it is
            // shown a board without that answer's building or tech on it. Ordering the
            // same thing is then the only reasonable reading of what it was given -- not
            // a mistake, and not something the model could have avoided. Measured over
            // one match: 4 of 13 builds and 3 of 10 rejections came from exactly this.
            const shownB = {};
            (friendlyBuildings || []).forEach(b => {
                const k = b && b.type; if (k) shownB[k] = (shownB[k] || 0) + 1;
            });
            pending.shownBuildings = shownB;
            pending.shownResearched = new Set(Object.keys(ai.researchedTechs || {}));
            // What the board said was RUNNING, which the completed set cannot answer.
            // null means "nothing running" and is the only value that makes a later
            // clash blind; absent (never recorded) is not null, so a caller without a
            // snapshot fails safe into the ordinary path.
            pending.shownResearching = ai.currentResearch ? ai.currentResearch.techId : null;
            pending.shownAgeUpgrading = !!ai.currentAgeUpgrade;
            // High-water marks, for the closing question only. Recorded here because
            // this is the one place a seat's whole picture is already assembled, which
            // is cheaper than re-reading the recorder at match end -- and it costs a
            // handful of comparisons on a path that just built several arrays.
            const pk = pending.peak = Object.assign({ buildings: 0, units: 0, workers: 0, pop: 0, maxPop: 0, at: 0 },
                controller.seat._peak || {});
            const nb = (friendlyBuildings || []).length, nu = (friendlyUnits || []).length;
            if (nb > pk.buildings || nu > pk.units) {
                pk.at = (clockObj && clockObj.matchSeconds) || pk.at;
            }
            if (nb > pk.buildings) pk.buildings = nb;
            if (nu > pk.units) pk.units = nu;
            if ((wk.total || 0) > pk.workers) pk.workers = wk.total || 0;
            // Off the population block (b1278). This read resources.population, where the
            // count stood until population became a block of its own; it has been
            // undefined since, so the mark never rose and the closing message never
            // named a population.
            if ((populationObj.used || 0) > pk.pop) {
                pk.pop = populationObj.used;
                pk.maxPop = populationObj.capacityNow;
            }
        }
        const state = {
            player: playerObj,
            clock: clockObj,
            epoch: epochObj,
            resources: resourcesObj,
            population: populationObj,
            recentEvents: buildRecentEvents(),
            // Omitted entirely in peacetime — this rides the per-turn channel, so a
            // quiet game should pay nothing for it.
            ...(battles.length ? { battles } : {}),
            ...(ordersInProgress.length ? { ordersInProgress } : {}),
            bonuses: bonusesObj,
            map: mapObj,
            // Counts of NODES, never amounts. The container carries the unit so the leaf
            // keys can stay food/wood/stone/gold — those strings travel straight into
            // assign_workers, and a "foodNodes" key here came back as
            // resourceType: "foodNodes" in the tool call. Naming the unit outside the
            // object is what lets both facts be stated without teaching a wrong word.
            nodes: {
                discovered: discoveredNodesOnMap,
                totalOnMap: totalNodesOnMap
            },
            nearestNodes: nearestNodes,
            friendlyBuildings: friendlyBuildings,
            // No tally of the above. There was one -- total / idle / busy /
            // underConstruction / producing / researching / advancingAge / farmsUnmanned
            // / byType -- and every field of it was a count of friendlyBuildings, which
            // is right there: type gives byType and total, busy and activity give the
            // four states, and farmed gives farmsUnmanned from the same predicate. It
            // was a second copy that could drift from the first, and it did: it shared
            // the key "buildings" with the buildable list below, so the list silently
            // won and the tally reached no model for a day without anything changing.
            //
            // Counting a thirty-entry list is work, and doing it for the model is the
            // one argument for keeping it -- an argument that helps the weakest seats
            // most, which is the difference this whole thing exists to measure.
            enemyBuildings: enemyBuildings,
            friendlyUnits: friendlyUnits,
            workers: wk,
            enemyUnits: enemyUnits,
            research: researchObj,
            unlockedContent: unlockedContent,
            // A list called "trainable" that holds things you cannot train is a lie the
            // model plans from, and the state is the worst place to keep one. Split on
            // the STRUCTURAL gates -- age, tech, host, alreadyBuilt, builder -- which is what
            // separates "not yet possible" from "possible, not right now".
            //
            // cost and pop stay on the available side, wearing their blockedBy. They
            // change every few seconds, and a list that shuffled entries in and out as
            // resources ticked would be a worse lie than the one being fixed.
            units: OpenAIAIManager.splitByBlock(trainableUnits, 'trainable'),
            buildings: OpenAIAIManager.splitByBlock(buildableStructures, 'buildable'),
            // Omitted in peacetime, like "battles": a match where nothing has been
            // destroyed should pay nothing for the field.
            ...(recentLosses.length ? { recentLosses } : {}),
            threats: threatsObj,
            gameStats: gameStatsObj
        };
        pending.shownState = state;
        return { state, pending };
    }

    // Helper: get center position of AI's buildings
    getAIBuildingCenter(ai) {
        if (ai.buildings.length === 0) return { x: 0, z: 0 };
        let sx = 0, sz = 0;
        ai.buildings.forEach(b => { sx += b.x; sz += b.z; });
        return { x: Math.round(sx / ai.buildings.length), z: Math.round(sz / ai.buildings.length) };
    }

    // ----------------------------------------------------------------
    // 4. Helper: Compute fog grid for AI
    // ----------------------------------------------------------------
    computeAIFogGrid(ai, game, numTiles) {
        const mapSize = game.terrain.size;
        const gridSize = 2;
        const halfSize = mapSize / 2;
        const grid = new Uint8Array(numTiles * numTiles); // 0=hidden, 1=explored, 2=visible

        // Vision ranges
        const unitVisionRange = 15;
        const buildingVisionRange = 12;
        const towerVisionRange = 60;

        // Reveal around AI's units
        ai.units.forEach(unit => {
            // The game's own sight (b1467): it had cavalry at 1.2x and no research, so a
            // seat's solo view drew less than the seat saw.
            const range = typeof game.unitVision === 'function' ? game.unitVision(unit) : unitVisionRange;
            this.revealGridArea(grid, numTiles, unit.x, unit.z, range, halfSize, gridSize, 2);
            if (unit.watch) for (const c of game.towerWatchCircles(unit))
                this.revealGridArea(grid, numTiles, c.x, c.z, c.r, halfSize, gridSize, 2);
        });

        // Reveal around AI's buildings — FINISHED ones only. A construction plot
        // grants no vision (same rule as the human fog): a tower's 60-radius
        // sweep is the reward for completing it, not for placing the stakes.
        ai.buildings.forEach(bldg => {
            if (bldg.underConstruction) return;
            for (const c of game.buildingSightCircles(bldg))
                this.revealGridArea(grid, numTiles, c.x, c.z, c.r, halfSize, gridSize, 2);
        });

        // Mark visible as explored (simplified - in real game this decays)
        // For AI we keep visible tiles as 2, rest as 0

        return grid;
    }

    revealGridArea(grid, numTiles, x, z, range, halfSize, gridSize, value) {
        const gx = Math.floor((x + halfSize) / gridSize);
        const gz = Math.floor((z + halfSize) / gridSize);
        const gridRange = Math.ceil(range / gridSize);

        for (let dx = -gridRange; dx <= gridRange; dx++) {
            for (let dz = -gridRange; dz <= gridRange; dz++) {
                const nx = gx + dx;
                const nz = gz + dz;
                if (nx < 0 || nx >= numTiles || nz < 0 || nz >= numTiles) continue;
                const dist = Math.sqrt(dx * dx + dz * dz) * gridSize;
                if (dist > range) continue;
                const idx = nz * numTiles + nx;
                if (grid[idx] < value) grid[idx] = value;
            }
        }
    }

    // ----------------------------------------------------------------
    // 5. Helper: Check if position is visible to AI
    // ----------------------------------------------------------------
    // isPositionVisibleToAI for a batch of questions: the same answers, from an index
    // built once (buildVisionTest in ai.js). Falls back to the linear check where ai.js
    // is not loaded.
    visionTestFor(ai, game) {
        if (typeof buildVisionTest === 'function') return buildVisionTest(game, ai, true);
        return (x, z) => !!this.isPositionVisibleToAI(ai, x, z, game);
    }

    isPositionVisibleToAI(ai, x, z, game) {
        const buildingVisionRange = 12;
        const towerVisionRange = 60;

        // Check against AI units
        for (const unit of ai.units) {
            const range = game.unitVision(unit); // cavalry sees 50% farther
            const dx = unit.x - x;
            const dz = unit.z - z;
            if (Math.sqrt(dx * dx + dz * dz) <= range) return 'visible';
            if (unit.watch) for (const c of game.towerWatchCircles(unit)) {
                const cx = c.x - x, cz = c.z - z;
                if (Math.sqrt(cx * cx + cz * cz) <= c.r) return 'visible';
            }
        }

        // Check against AI buildings (finished only — plots don't see)
        for (const bldg of ai.buildings) {
            if (bldg.underConstruction) continue;
            for (const c of game.buildingSightCircles(bldg)) {
                const dx = c.x - x;
                const dz = c.z - z;
                if (Math.sqrt(dx * dx + dz * dz) <= c.r) return 'visible';
            }
        }

        return null;
    }

    isAIOwned(building, ai) {
        return ai.buildings.includes(building);
    }

    isAIUnitOwned(unit, ai) {
        return ai.units.includes(unit);
    }

    // ----------------------------------------------------------------
    // 6. Helper: Get unit action JSON
    // ----------------------------------------------------------------
    // getUnitActionJSON lived here: a second unit-activity classifier, called from
    // nowhere. It carried the same isAttacking reading the list above just lost, so
    // leaving it meant the next reader could fix the copy nobody runs.

    // ----------------------------------------------------------------
    // 7. Canonical system prompt (SINGLE SOURCE OF TRUTH)
    // ----------------------------------------------------------------
    // The one and only default prompt text. The Arena/Campaign setup UI shows and
    // stores THIS text (ui.getArenaDefaultPrompt delegates here), per-slot edits
    // override it, and buildSystemPrompt() falls back to it — so the prompt the
    // user reads in the textarea is exactly the prompt the harness serves.
    // Placeholders resolved at match time: {{civilization}}, {{bonus}}, {{players}},
    // {{mapSize}} (b1057: 800 or 1200), {{actions}} (b1110: the full action reference,
    // for a seat answering in raw JSON; empty for one calling tools).
    // {{terrain}} (the preset's summer/winter/desert brief) is still SUBSTITUTED, so a
    // hand-edited prompt may use it, but the default no longer spends tokens on it.
    //
    // Design: rules of the WORLD, not a strategy recipe. The prompt states what
    // exists, what things do and how they interact; the live state JSON says what
    // is possible right now; action results correct mistakes. Strategy (build
    // orders, target priority, timing) is deliberately left to the model — that
    // is what the benchmark measures.
    // How a match is won, as the default prompt states it. Its own constant because a
    // WAR Bench scenario (review #8, war-scenario-v1) replaces exactly this paragraph
    // with its objective and changes nothing else the model is told.
    static get VICTORY_PARAGRAPH() {
        return 'You win by either:\nEliminating ALL rivals: a rival is out once it has no unit that can fight and no way left to get one, or Building your Wonder and holding it for gameStats.wonderRequired seconds.';
    }
    // `template` is the seat's own prompt when it has one (an edited arena prompt), else
    // the default; either way it must carry the victory paragraph exactly once.
    static scenarioSystemPrompt(objective, template = null) {
        const base = template != null ? String(template) : OpenAIAIManager.defaultSystemPrompt();
        if (base.split(OpenAIAIManager.VICTORY_PARAGRAPH).length !== 2) throw new Error('the victory paragraph is not in the prompt exactly once');
        return base.replace(OpenAIAIManager.VICTORY_PARAGRAPH, 'Your objective in this scenario:\n' + String(objective).trim());
    }

    static defaultSystemPrompt() {
        return `You ARE {{civilization}}, one of {{players}} rival commanders in a real-time strategy game on a square {{mapSize}}x{{mapSize}} map. All resources on the map are hidden in the fog of war until you have discovered them.
Every other player is your enemy. No human plays for you: you command by issuing actions. Your unique bonus: {{bonus}}.

${OpenAIAIManager.VICTORY_PARAGRAPH}

The LAST message carries your CURRENT state as JSON; decide from it and issue one to ${OpenAIAIManager.MAX_COMMANDS_PER_TURN} actions. TIME PASSES between turns — orders take real seconds, and the state carries secondsRemaining for anything running. Work already under way continues on its own and does not occupy your turn; re-issuing it wastes the turn.

- You never SEE a fight; it happens between your turns. "battles" reports each engagement, cumulative: both sides' composition, damage dealt to units and to buildings, priests' healing, and losses. Losing produces no error, so this is the only place you learn what beat you.
- Priests never fight. They march with an attack and heal wounded units from the back on their own.
- Cavalry and scouts see further than other units (22.5 against 15); scouts and cavalry are also the fastest units.
- Idle military auto-defend your home between turns, so you need not micro every raid. Auto-defense only repels; it never wins the game.
- "enemyUnits" is your memory of rival units: "visible": true is in sight now; "visible": false is how and where you LAST SAW it, "secondsAgo". It may have moved, been hurt or died since — you were not watching. "sightedAt" is where it came into your sight, so from there to x,z is the way it was going. A remembered unit leaves this list when its spot has been out of your sight and is then seen again without it; it is forgotten only when you see it die or your units kill it. Workers carry "carrying": empty, food, wood, stone, gold, or unknown, as last seen. The list holds the 50 most recent.
- "reach", wherever a unit, tower or trebuchet carries it, is how far it shoots (a priest: heals), in map units. A rival's unit carries its type's reach. Entries in "units" also carry what a unit of that type trained now would have: "hp", "attack", "sight" (map units) and "speed" (map units per second).
- "enemyBuildings" lists every rival building you have found. "visible": true is in sight now; "visible": false is remembered as you last saw it, and its health, or whether it still stands, may have changed since. A building still being built carries "state": "under_construction" and "buildPct".
- Resource nodes hold a finite amount and disappear when emptied.
- What workers gather, farm food included, is yours only once they deliver it to a finished Town Center. Without one, nothing gathered is banked.
- "nearestNodes" lists the 10 nearest food/wood per Town Center and every stone/gold node — of the ones you have DISCOVERED. A type missing from it is one you have not scouted, not one the map lacks.
- "workers" is the whole picture of your villagers: how many are idle, building, scouting, fighting, farming, and on each of food/wood/stone/gold. Those key names are what assign_workers' "from" takes. Individual workers in "friendlyUnits" carry no "action" -- the tally is the answer, and "from" moves them by pool. A task finishing while you think does not remove that worker from the source you saw; a newer explicit order takes precedence.
- "recentEvents" is the harness telling you what became of your orders since last turn — an attack that found nothing, a node that ran dry under your workers. Read it before repeating an order.
- "threats" carries "underAttack" (what is being hit right now; "noDefenders": true when nothing of yours is fighting there) and "enemyWonders" — the only warning you get that a rival is going for the Wonder win.
- "recentLosses" lists the BUILDINGS you lost in the last two minutes, and to whom. Units you lost are counted in "battles".
- "bonuses" holds two multipliers, each only while it is not 1: {"harvest": 1.25} means your workers carry 25% more per trip, "techCostMult" scales what research costs you. No other bonus is listed there.
- "nodes" holds COUNTS OF NODES, never amounts of resource. "nodes.discovered" counts the ones you have FOUND and not seen emptied; "nodes.totalOnMap" counts every one still standing in the world, found or not. A zero in discovered means unscouted, not absent. A node a rival empties out of your sight stays in discovered until you see the place again, so discovered can even be the larger number: what is still out there to find is AT LEAST totalOnMap minus discovered.
- Population: each unit occupies a population slot. "population.capacityNow" is what your standing Houses and Town Centers allow and is the limit that binds you today; Houses raise it by 5 and Town Centers by 10, never past "population.capacityCeiling" (${(typeof MAX_POPULATION_CAP !== 'undefined') ? MAX_POPULATION_CAP : 100}).
- "gameStats.opponents[].defeated" is a public true/false match status, even when "discovered" is false. Defeated rivals remain listed for history but are no longer competitors; do not search for or attack them to win. This status reveals no locations or terrain.
- "gameStats.opponents[].population" counts EVERYTHING a discovered rival owns, villagers included — the same measure as your own "population.used", and NOT an army size. Everywhere else in these tools "units" means fighters and "workers" means villagers; this one number does not follow that rule, which is why it is not called units. "seenAlive" counts by type the units of theirs you have seen and not seen die, including ones whose whereabouts you lost; "seenSecondsAgo" says how old those sightings are.
- "unlockedContent" lists the BUILDINGS your techs have unlocked; what you may place is "buildings.buildable". "research.researched" lists the TECHS you hold. Unlocked buildings and techs are not the same list and neither follows from the other by name: longbow unlocks the archery range, horseback unlocks the stable.
- siege_engineering (academy) allows training engineers: light foot soldiers who march in a formation's rear and can build and repair trebuchets on site; only an engineer builds a trebuchet. A finished trebuchet is a weak UNIT on wheels: build trebuchet for a simple_trebuchet (reach 50, sight 120), or from the iron age trebuchet_advanced for an advanced_trebuchet (reach 60, sight 144). It throws stone only at enemy towers and tower sites, outranging a tower's 18, and only while it stands; it sees nothing but enemy towers, moves when you name it or as part of a formation and takes no population. Damaged trebuchets are repaired by engineers and villagers. build_structure sends your nearest free engineer from any distance; if a site's engineer falls, a free engineer within 40 of it takes over unasked. An engineer finishes its trebuchet before following orders, unless a unit hits it.

${OpenAIAIManager.TOOLS_ONLY_LINE}

IN ONE RESPONSE you may call "plan" ONCE AND issue up to ${OpenAIAIManager.MAX_COMMANDS_PER_TURN} GAME COMMANDS. These budgets are independent: planning does not consume a command slot or require a separate turn.
  Example: plan + assign_workers + train_unit + research_tech is valid in ONE turn (four tool calls total).
  The command budget is shared across all game-command tools: three different commands, or the same command three times, both count as three.
  A plan-only turn is a successful plan update. Its steps are saved, not executed: issue game-command tool calls in the SAME response for anything you want done now.
  When you have neither game commands nor a plan update, call "wait". Staying silent forfeits the turn.
  Calls run IN ORDER on a board each one CHANGES, and you do not see between them, so put the cheap and certain moves first: spend resources or population in the first call and a later one can be refused for what the first just used.
  Each call is judged on its own — one refusal does not cancel the others, and you are told which call failed and why.
  Every action tool takes a "reason": one line, in your own words. It is what a spectator reads, and the only place you explain yourself.

"plan" saves your objective (one line) and plan (up to ${OpenAIAIManager.PLAN_MAX_STEPS} short steps). Call it only when something changed. Both persist across turns, so omit it to keep them and still issue up to ${OpenAIAIManager.MAX_COMMANDS_PER_TURN} game commands.

"units" and "buildings" each split in two: "units.trainable" / "buildings.buildable" are what you can order now, and "units.blocked" / "buildings.blocked" are what you cannot, each entry carrying "blockedBy" ("age", "tech", "host": no finished building of the kind that trains or researches it, "alreadyBuilt", or "builder": no worker left, or no engineer for a trebuchet) and, for buildings, "requiresTech" and "requiredAge". Entries on the open side carry "cost", and a "blockedBy" of "cost" or "pop" (no free population slot) when that is all that stands in the way.{{actions}}`;
    }

    // ----------------------------------------------------------------
    // 8. Build system prompt
    // ----------------------------------------------------------------
    // A directive appended to the system prompt telling the model which language
    // to think/answer in. The action JSON (keys, action names, enums) must stay
    // English so parsing still works. Empty for English (the default).
    languageDirective(controller) {
        const lang = (controller && controller.model && controller.model.language) || 'en';
        if (lang === 'en') return '';
        const names = { de: 'German (Deutsch)', es: 'Spanish (Español)', zh: 'Simplified Chinese (简体中文)' };
        const name = names[lang];
        if (!name) return '';
        return `\n\n## Language\nThink and write ALL natural-language text — especially every "reason" field — in ${name}. BUT keep all tool names, argument keys and enum values EXACTLY as specified (in English). Only the free-text values are translated.`;
    }

    buildSystemPrompt(ai) {
        const civ = getCivilization(ai.civilization);
        const controller = this.aiControllers.find(c => c.id === ai.id);
        const langDirective = this.languageDirective(controller);

        // The setup UI always passes a prompt (the canonical default, or the
        // user's per-slot edit); the static default is the safety net. Either
        // way the SAME placeholder resolution applies, so custom prompts can
        // use {{civilization}}/{{bonus}}/{{players}}/{{terrain}} too.
        const base = (controller && controller.model?.customSystemPrompt)
            ? controller.model.customSystemPrompt
            : OpenAIAIManager.defaultSystemPrompt();

        // The map's character, per difficulty preset. Same principle as the rest of
        // the prompt: state what the world IS, never what to do about it. The food
        // presets differ by 8x between Summer and Desert, and bushes alone cannot
        // reach the Iron age on Desert — noticing that and reaching for farms is
        // precisely the adaptation the arena is meant to measure, so it is not
        // spelled out here.
        const TERRAIN_BRIEF = {
            easy:   'The playing field is a summer valley: food and wood are both abundant.',
            medium: 'The playing field is a winter valley: food is scarce; wood and stone are normal.',
            hard:   'The playing field is a desert valley: food and wood are both extremely scarce, and stone is half as common.'
        };
        const terrain = TERRAIN_BRIEF[(this.game && this.game.difficulty)] || TERRAIN_BRIEF.easy;

        // Players in THIS match: all AI players, plus the human in campaign mode.
        const players = ((this.game && this.game.aiManager && this.game.aiManager.aiPlayers.length) || 0)
            + ((this.game && !this.game.spectatorMode) ? 1 : 0);

        // Both of these used to hand the model GERMAN, in the first two sentences it
        // reads, in every match: civ.name is the German source string ("Ägypter",
        // "Griechen", "Perser") and bonus.description is a German sentence
        // ("Technologie 30% günstiger"). Nothing pointed it out because every in-match
        // reply is JSON with English keys, and that format anchors the language all by
        // itself -- so the leak only ever surfaced in the ONE free-form answer of a
        // match. In match-20260811 four seats ran the same 9B model with language 'en'
        // and one answered its closing statement entirely in German, quoting its own
        // bonus line back word for word. Which seat mirrors it is chance; all four were
        // being fed it.
        //
        // The civ is now the ID. That is what state.player.civilization says, what
        // ownerName answers, and what every reference to a rival already looks like --
        // one name for one thing, and no mapping to learn between the prompt and the
        // state. The bonus is translated into the MODEL's language (not the UI's, which
        // is a different setting entirely and belongs to whoever is watching).
        const modelLang = (controller && controller.model && controller.model.language) || 'en';
        const intoModelLang = (str) => (str && typeof tgIn === 'function') ? tgIn(modelLang, str) : str;
        // A seat with the inline-JSON fallback switched on is told so, because the
        // section above now says the tools are the ONLY way anything happens -- true
        // for every other seat and false for this one. Leaving it out would hand a
        // model an instruction it cannot follow (that is why the switch is on) and
        // none it can. Appended per seat rather than put in the shared template: for
        // everyone else the sentence would be a licence to ignore the contract, which
        // is exactly what cost the last match.
        // ...and not to a seat that is sent no tools at all (b1276): its endpoint refused
        // the tools array, so "calling the tools is still the primary channel" is false
        // for it, and the line saying they are the only way is swapped below.
        const fallbackHint = (controller && controller.model && controller.model.toolFallback && OpenAIAIManager.callsTools(controller))
            ? '\n\nIF TOOL CALLING FAILS FOR YOU: this seat also accepts the same two shapes written as raw JSON objects in your reply text, one object per line — '
              + '{"action": "<ActionName>", "params": { … }} and {"objective": "<1 line>", "plan": ["<step>"]}. '
              + 'Calling the tools is still the primary channel; use this only when a call does not go through.'
            : '';

        // The action reference only where the tool schemas do not go (b1110): a seat that
        // calls tools has every action and parameter described in its schemas, and the
        // copy in the prompt was a fifth of the prompt, paid on every turn.
        const m = (controller && controller.model) || {};
        const toolSeat = OpenAIAIManager.toolsSupported(OpenAIAIManager.resolveProvider(m)) && !(m._reqOpts && m._reqOpts.omitTools);
        return (toolSeat ? base : base.split(OpenAIAIManager.TOOLS_ONLY_LINE).join(OpenAIAIManager.NO_TOOLS_LINE))
            .replace(/\{\{actions\}\}/g, toolSeat ? '' : '\n\n' + OpenAIAIManager.actionReference())
            .replace(/\{\{civilization\}\}/g, ai.civilization)
            .replace(/\{\{bonus\}\}/g, intoModelLang(civ?.bonus?.description) || 'None')
            .replace(/\{\{players\}\}/g, String(players || 2))
            .replace(/\{\{mapSize\}\}/g, String((this.game && this.game.terrain && this.game.terrain.size) || 800))
            .replace(/\{\{terrain\}\}/g, terrain)
            + fallbackHint + langDirective + OpenAIAIManager.carriedWordText(controller && controller.carriedWord);
    }

    // ---- The final word, carried into the seat's next match (b1590, asp67) ----
    // A seat behind an endpoint starts every match of a series as a new conversation. A
    // harness stays joined and remembers, so over a series only one of the two could learn
    // from what had beaten it. With the switch on, a library seat reads its own final word
    // in the next match. Off by default: a series without it is played as it always was.
    //
    // It goes by the player (seriesKey), not by the seat: seats and civilizations rotate.
    // It stands in the system prompt because that is the one text a seat sees on every turn:
    // past turns are replayed as short recaps, and the oldest ones go.
    static get CARRY_MAX_CHARS() { return 6000; }   // the final words of 31 December: 1,565 to 2,396

    // The setting is taken once, as the series begins. Changing it on the setup page between
    // two matches must not split a series into two different games.
    settleCarry() {
        const s = (this.game && this.game.spectatorMode && this.game.arenaSeries) || null, ui = this.game && this.game.ui;
        if (!s) return false;
        if (s.carryFinalWord == null) s.carryFinalWord = !!(ui && ui.carryFinalWordEnabled && ui.carryFinalWordEnabled());
        return s.carryFinalWord;
    }
    // The running series, if it carries this model's words: never for a harness, whose own
    // session goes on.
    carrySeries(model) {
        const s = this.game && this.game.arenaSeries;
        return s && s.carryFinalWord && model && OpenAIAIManager.resolveProvider(model) !== 'mcp' ? s : null;
    }
    carriedWord(slot) {
        const s = slot && slot.seriesKey && this.carrySeries(slot.connection), w = s && s.words && s.words[slot.seriesKey];
        if (!w || !(w.round < s.round)) return null;
        const g = this.game;
        return { round: w.round, total: s.total, civilization: w.civilization, outcome: w.outcome,
                 sameMap: w.mapSeed === g.mapSeed && w.difficulty === g.difficulty, text: w.text };
    }
    // Its answer itself, never its thinking: an endpoint that returned nothing else gives an
    // empty word. Then the one before stays, with the number of the match it was written after.
    keepFinalWord(controller, said, outcome) {
        const s = this.carrySeries(controller.model), text = String(said || '').trim(), max = OpenAIAIManager.CARRY_MAX_CHARS;
        if (!s || !controller.seriesKey || !text || !(s.round < s.total)) return false;
        (s.words || (s.words = {}))[controller.seriesKey] = {
            round: s.round, civilization: controller.aiPlayer.civilization, outcome,
            mapSeed: this.game.mapSeed, difficulty: this.game.difficulty,
            text: text.length > max ? text.slice(0, max) + ' …' : text };
        return true;
    }
    // Facts about the note, and no advice on what to do with it.
    static carriedWordText(w) {
        if (!w) return '';
        const how = { won: 'won it', lost: 'did not win it', defeated: 'were eliminated' }[w.outcome] || 'finished it';
        return `\n\n## Your own words from an earlier match\nThis match is part of a series of ${w.total}. You played match ${w.round} as ${w.civilization} and ${how}. `
            + 'That was a separate conversation. What you wrote when it ended is below, unchanged, and it is all you have of it.\n'
            + `Since then, starting positions and civilizations have been dealt anew: a civilization or player id named below may be someone else now, and the units and buildings are gone. The map is ${w.sameMap ? 'the same' : 'a different one'}.\n`
            + `--- your words after match ${w.round} ---\n${w.text}\n--- end of your words ---`;
    }


    // A compact but FAITHFUL summary of a turn's state, kept for Option C's replayed
    // history. The CURRENT turn always sends the full state JSON — this is only the
    // memory of PAST turns, so we distil the high-signal fields (resources, economy,
    // army, research, known nodes, enemy presence, and threats) rather than blindly
    // truncating the JSON (which dropped exactly the important late sections like
    // threats and enemy wonders). Bounded so many turns fit the budget.
    buildCompactState(gs) {
        if (!gs || typeof gs !== 'object') {
            try { return JSON.stringify({ pastTurnRecap: true, raw: String(gs).slice(0, 160) }); } catch (e) { return '{"pastTurnRecap":true}'; }
        }
        const r = gs.resources || {}, ep = gs.epoch || {}, wk = gs.workers || {}, th = gs.threats || {};
        const fu = Array.isArray(gs.friendlyUnits) ? gs.friendlyUnits : [];
        // Counted from friendlyBuildings. The live state's buildings tally (byType,
        // underConstruction) was retired and "buildings" became the buildable list, so
        // reading b.byType here replayed an empty {} into every past turn since 23 Aug.
        const fb = Array.isArray(gs.friendlyBuildings) ? gs.friendlyBuildings : [];
        const byType = {};
        let constructing = 0;
        for (const x of fb) {
            if (!x || typeof x.type !== 'string') continue;
            byType[x.type] = (byType[x.type] || 0) + 1;
            if (x.state === 'under_construction') constructing++;
        }
        // Already counts. This used to tally a 1231-entry array on every recap.
        // Reads gs.nodes.discovered since the node counts moved under "nodes" —
        // the same trap the harvesting* keys sprang after their split.
        const dn = (gs.nodes && gs.nodes.discovered) || null;
        const nodes = Object.assign({ food: 0, wood: 0, stone: 0, gold: 0 },
            (dn && typeof dn === 'object' && !Array.isArray(dn)) ? dn : {});
        const pop = gs.population || {};
        // The keys mirror the FULL state schema (resources / workers / buildings /
        // research / threats), so the model reads this past-turn recap exactly like
        // the live state it already knows — no new shorthand to learn. "pastTurnRecap"
        // flags it as condensed memory; counts replace the long per-entity arrays.
        const recap = {
            pastTurnRecap: true,
            epoch: {
                currentEpoch: ep.currentEpoch || (gs.player && gs.player.age) || 'unknown',
                advancingTo: ep.upgradeInProgress ? ep.upgradeInProgress.targetEpoch : null
            },
            resources: { food: r.food, wood: r.wood, stone: r.stone, gold: r.gold },
            population: { used: pop.used, capacityNow: pop.capacityNow },
            // Mirrors the live state's key names. The recap kept reading the old
            // harvesting* keys after the split and would have replayed four
            // undefineds into every past turn.
            workers: {
                total: wk.total, food: wk.food, wood: wk.wood,
                stone: wk.stone, gold: wk.gold,
                farm: wk.farm, building: wk.building, idle: wk.idle, scouting: wk.scouting
            },
            militaryUnitCount: fu.filter(u => u.type !== 'worker').length,
            buildingsByType: byType,
            buildingsUnderConstruction: constructing,
            currentResearch: gs.research && gs.research.current ? gs.research.current.techId : null,
            discoveredResourceNodeCounts: nodes,
            enemySeen: {
                // Deliberately avoids "units" for the same reason: this counts whatever
                // enemy figures are in view, fighters and villagers alike, and it is a
                // different number from gameStats.opponents[].population.
                entitiesVisible: Array.isArray(gs.enemyUnits) ? gs.enemyUnits.filter(u => u && u.visible !== false).length : 0,
                buildings: Array.isArray(gs.enemyBuildings) ? gs.enemyBuildings.length : 0
            },
            threats: {
                // A count under the live list's own name read as a change of type, and a
                // Wonder cut down to two keys as one without owner or progress (b1447):
                // seats reported both as missing from the live state, which has them.
                underAttackCount: Array.isArray(th.underAttack) ? th.underAttack.length : 0,
                enemyWonders: (Array.isArray(th.enemyWonders) ? th.enemyWonders : []).map(w => Object.assign(
                    { owner: w.owner, state: w.state }, w.buildPct != null ? { buildPct: w.buildPct } : {},
                    { secondsUntilEnemyWins: w.secondsUntilEnemyWins }))
            }
        };
        let s;
        try { s = JSON.stringify(recap); } catch (e) { s = '{"pastTurnRecap":true}'; }
        const MAX = 1200;
        return s.length > MAX ? s.slice(0, MAX - 1) + '…' : s;
    }

    // OPTION A: compressed one-line move history, newest kept, filled to `budget`
    // tokens, then rendered oldest-first. Returns '' when there's nothing to show.
    buildMoveHistoryText(controller, budget, est) {
        const hist = (controller.conversationHistory || []).filter(e => e && e.action && e.result);
        if (!hist.length || budget < 80) return '';
        const trim = (s) => { s = String(s).replace(/^\[ERROR\]\s*/, '').replace(/^OK\s*-\s*/, '').trim(); return s.length > 200 ? s.slice(0, 197) + '…' : s; };
        const header = `Your recent moves THIS match (oldest first) — keep a consistent strategy, finish multi-step plans you started, and learn from the results:\n`;
        let used = est(header);
        const picked = [];
        for (let i = hist.length - 1; i >= 0; i--) {
            const e = hist[i];
            const status = e.failed ? 'FAILED' : 'OK';
            const why = e.reason ? ` ("${String(e.reason).slice(0, 120)}")` : '';
            const line = `${e.action}${why} -> ${status}: ${trim(e.result)}`;
            const cost = est(line) + 1;
            if (used + cost > budget && picked.length) break; // always keep at least one
            used += cost; picked.push(line);
        }
        picked.reverse();
        return header + picked.map((l, i) => `${i + 1}. ${l}`).join('\n');
    }

    // OPTION C: rolling user/assistant pairs from the turn log, newest kept, filled to
    // `budget` tokens, returned oldest-first and flattened into chat turns.
    buildRollingTurns(controller, budget, est) {
        const log = controller.turnLog || [];
        if (!log.length || budget < 80) return [];
        // A window whose START stays put (b1052). Taking the newest turns that fit dropped
        // the oldest one on every turn once the budget was full, so the conversation's
        // first message changed every turn and the server's prefix cache could reuse
        // nothing: measured on 4 Oct, GLM's turns went from ~18 s to ~100 s the turn its
        // prompt reached the budget (110k tokens, minute 58), for the rest of a 197-minute
        // match. Now the start is kept while the window fits, and when it does not it moves
        // forward in one jump, to HISTORY_REFILL of the budget: one full recompute per jump.
        // A turn answered with tools is replayed with its calls, and each call is answered
        // in a message of its own (b1110): both are sent, so both are counted. The cost
        // counted only the state recap, the reply and the outcome, and in asp67's match of
        // 24 October (21:12) a seat set to a 32k context sent prompts of up to 33k tokens.
        const cost = p => est(p.user) + est(p.assistant) + est(p.outcome || '') + 16
            + (p.toolCalls && p.toolCalls.length ? est(JSON.stringify(p.toolCalls)) + 40 * p.toolCalls.length : 0);
        let start = Math.max(0, log.indexOf(controller._histAnchor));
        let used = 0;
        for (let i = start; i < log.length; i++) used += cost(log[i]);
        if (used > budget) {
            // Never fewer than the newest HISTORY_MIN_TURNS (b1110, asp67: with a small
            // context, or a token limit far under it, a share of the budget alone could
            // leave a single past turn). If not even those fit, as many of the newest as do.
            const newest = log.slice(-OpenAIAIManager.HISTORY_MIN_TURNS).reduce((a, p) => a + cost(p), 0);
            const target = Math.max(budget * OpenAIAIManager.HISTORY_REFILL, Math.min(budget, newest));
            while (start < log.length - 1 && used > target) { used -= cost(log[start]); start++; }
        }
        controller._histAnchor = log[start];
        const picked = log.slice(start);
        const turns = [];
        picked.forEach((p, j) => {
            // The OUTCOME of the previous turn's action is observed right before this
            // turn's state, so the model sees the consequence of each decision (e.g.
            // "REJECTED: no idle worker"), not just the decisions. This is what stops it
            // repeating a rejected command once the window fills.
            //
            // WHERE it is threaded depends on how the model answered. A turn that came
            // back as tool calls is answered in the TOOL channel; one that came back as
            // prose is answered as prose in the user turn, exactly as before.
            //
            // The evidence is the turn itself, which is why this needs no capability
            // negotiation and cannot guess wrong: a server that delivered tool_calls
            // demonstrably speaks the protocol, and one that did not, demonstrably does
            // not. Nothing is inferred from a URL and nothing has to be asked.
            //
            // It matters because a model trained on the tool loop attends to role:"tool"
            // as the channel the environment speaks in, while prose in a user turn is
            // just more prompt. Told "REJECTED: no idle worker" as narration, a
            // tool-trained model may weigh it as context; told the same thing as the
            // RESULT OF THE CALL IT MADE, it is being answered. The harness was partly
            // measuring whether a model reads narration, which is not the skill under
            // test.
            const prev = j > 0 ? picked[j - 1] : null;
            const prevOutcome = prev ? prev.outcome : null;
            const prevViaTools = !!(prev && prev.toolCalls && prev.toolCalls.length);

            if (prevOutcome && prevViaTools) {
                // Every call must be answered: an OpenAI-compatible server rejects a
                // conversation with a tool_call left dangling. Each call gets its OWN
                // result (resultsPerCall).
                turns.push({ role: 'tool', results: OpenAIAIManager.answerCalls(prev.toolCalls, prevOutcome) });
            }
            const userContent = ((prevOutcome && !prevViaTools)
                ? `RESULT of your previous action: ${prevOutcome}

` : '') + p.user;
            turns.push({ role: 'user', content: userContent });
            // The assistant turn carries the calls it actually made, so the exchange the
            // model is shown is the one that happened rather than a prose retelling of
            // it. Providers that cannot render them fall back to the text.
            if (p.toolCalls && p.toolCalls.length) {
                turns.push({ role: 'assistant', content: p.assistant || null, toolCalls: p.toolCalls });
            } else {
                turns.push({ role: 'assistant', content: p.assistant || '(no reply)' });
            }
        });

        // The MOST RECENT turn's calls have to be answered too, and nothing above does
        // it: the loop answers picked[j-1] when it reaches turn j, so the last one is
        // always left open. Its result is not missing -- the caller has always put it in
        // the current user message as prose -- but an assistant message carrying
        // tool_calls followed by a user message is a protocol violation, and a strict
        // OpenAI-compatible server rejects the whole request rather than the turn.
        //
        // That is a whole-match failure from a dangling id, so it is answered here and
        // the caller is told (via _prevViaTools on the controller) not to repeat it as
        // prose. Found by asserting the invariant -- every called id answered, no answer
        // without a call -- rather than by watching requests fail.
        const last = picked[picked.length - 1];
        if (last && last.toolCalls && last.toolCalls.length) {
            turns.push({ role: 'tool', results: last.outcome
                ? OpenAIAIManager.answerCalls(last.toolCalls, last.outcome)
                : OpenAIAIManager.answerCalls(last.toolCalls, '(this action had not resolved when the next state was built)', true) });
        }
        return turns;
    }

    // Did the last recorded turn answer with tool calls? The caller needs this BEFORE it
    // builds the current user message, to decide whether the previous result belongs in
    // that message as prose or has already been delivered through the tool channel --
    // and it cannot wait for buildRollingTurns, whose budget depends on that message's
    // length. Saying it twice is not harmless: the model would read one outcome as two
    // events, one of them unattributed.
    lastTurnUsedTools(controller) {
        const log = (controller && controller.turnLog) || [];
        const last = log[log.length - 1];
        return !!(last && last.toolCalls && last.toolCalls.length);
    }

    // Render the neutral turn list into OpenAI's tool protocol. Separate from the request
    // builder so the same turns can be FLATTENED instead for providers whose dialect is
    // not implemented here — the alternative is four hand-written dialects, two of which
    // nobody on this machine can test, inside the thing used to measure models.
    // `objectArgs` is the one place OpenAI and Ollama disagree, and it is not
    // cosmetic: OpenAI carries function arguments as a JSON STRING, Ollama's native API
    // wants the parsed OBJECT. Send a string to /api/chat and it answers
    //   400 "Value looks like object, but can't find closing '}' symbol"
    // which reads like malformed JSON and is in fact well-formed JSON in the wrong
    // shape. Caught by replaying one real exchange against all four servers; three
    // accepted it and this one did not.
    static toolTurnsForOpenAI(turns, objectArgs) {
        const out = [];
        const args = (s) => {
            if (!objectArgs) return s;
            try { return JSON.parse(s || '{}'); } catch (e) { return {}; }
        };
        (turns || []).forEach(t => {
            if (t.role === 'tool' && Array.isArray(t.results)) {
                // tool_name alongside the id: Ollama pairs a result to its call by NAME
                // and ignores tool_call_id, OpenAI does the reverse. Sending both costs a
                // few bytes and means one renderer serves both.
                t.results.forEach(r => out.push({
                    role: 'tool', tool_call_id: r.id, tool_name: r.name, content: String(r.content)
                }));
                return;
            }
            if (t.role === 'assistant' && t.toolCalls && t.toolCalls.length) {
                out.push({
                    role: 'assistant',
                    content: t.content || null,
                    tool_calls: t.toolCalls.map(c => ({
                        id: c.id, type: 'function',
                        function: { name: c.name, arguments: args(c.args) }
                    }))
                });
                return;
            }
            out.push({ role: t.role, content: String(t.content == null ? '' : t.content) });
        });
        return out;
    }

    // OpenAI's Responses (b1586): a call and its outcome are items of their own, paired by
    // call_id. The item's own id is left out on purpose: it would tie the call to thinking
    // that is not sent back, here as for every other seat.
    static toolTurnsForResponses(turns) {
        const out = [];
        (turns || []).forEach(t => {
            if (t.role === 'tool' && Array.isArray(t.results)) {
                t.results.forEach(r => out.push({ type: 'function_call_output', call_id: r.id, output: String(r.content) }));
                return;
            }
            const calls = (t.role === 'assistant' && t.toolCalls) || [];
            if (t.content || !calls.length) out.push({ role: t.role, content: String(t.content == null ? '' : t.content) });
            calls.forEach(c => out.push({ type: 'function_call', call_id: c.id, name: c.name, arguments: c.args || '{}' }));
        });
        return out;
    }

    // Anthropic's own dialect: calls are tool_use BLOCKS inside the assistant turn and
    // outcomes are tool_result blocks inside a user turn, paired by tool_use_id.
    //
    // This was left unwritten on purpose -- the comment in the anthropic branch said an
    // unverified wire format is worse than an honest older one, and nothing on this
    // machine could verify it. Unsloth Studio serves /v1/messages locally, so that
    // precondition is gone and the dialect can be written and checked instead of guessed.
    //
    // The merge pass at the end is not tidiness. Anthropic requires the roles to
    // ALTERNATE, and a tool_result user turn lands directly before the next user turn --
    // two user messages in a row, which is a 400. Merging their block lists is what the
    // real clients do, and it is invisible to the model: one turn carrying the outcomes
    // and the new orders, exactly as a person would write it.
    static toolTurnsForAnthropic(turns) {
        const out = [];
        (turns || []).forEach(t => {
            if (t.role === 'tool' && Array.isArray(t.results) && t.results.length) {
                out.push({ role: 'user', content: t.results.map(r => ({
                    type: 'tool_result', tool_use_id: r.id, content: String(r.content) })) });
                return;
            }
            if (t.role === 'assistant' && t.toolCalls && t.toolCalls.length) {
                const blocks = [];
                if (t.content) blocks.push({ type: 'text', text: String(t.content) });
                t.toolCalls.forEach(c => {
                    // args ride as a JSON STRING everywhere else; Anthropic wants the
                    // object. A call whose arguments will not parse still has to appear,
                    // or the tool_result answering it has no tool_use to pair with.
                    let input = {};
                    try { input = JSON.parse(c.args || '{}'); } catch (e) { input = {}; }
                    blocks.push({ type: 'tool_use', id: c.id, name: c.name, input });
                });
                out.push({ role: 'assistant', content: blocks });
                return;
            }
            out.push({ role: t.role === 'assistant' ? 'assistant' : 'user',
                       content: String(t.content == null ? '' : t.content) });
        });
        const merged = [];
        out.forEach(m => {
            const prev = merged[merged.length - 1];
            if (!prev || prev.role !== m.role) { merged.push(m); return; }
            const asBlocks = (c) => Array.isArray(c) ? c : [{ type: 'text', text: String(c) }];
            prev.content = asBlocks(prev.content).concat(asBlocks(m.content));
        });
        return merged;
    }

    // ...and the universal floor. Anything that cannot speak the protocol gets the
    // conversation it got before this existed: outcomes as prose in the user turn, calls
    // described in the assistant turn. Not a degraded mode to apologise for -- it is what
    // every provider has been served since the beginning, and it is why an unimplemented
    // dialect costs nothing instead of breaking a seat.
    static flattenToolTurns(turns) {
        const out = [];
        (turns || []).forEach(t => {
            if (t.role === 'tool' && Array.isArray(t.results)) {
                // EVERY result, not just the first. A turn is up to three calls and the
                // seats average close to that, so reporting results[0] threw away two
                // outcomes in three -- and the model was left to infer what its second
                // and third orders had done from the next game state alone.
                if (t.results.length) {
                    out.push({ role: 'user', content: t.results.length === 1
                        ? `RESULT of your previous action: ${t.results[0].content}`
                        : t.results.map((r, i) => `RESULT ${i + 1}/${t.results.length}`
                            + ` (${r.name}): ${r.content}`).join('\n') });
                }
                return;
            }
            if (t.role === 'assistant' && t.toolCalls && t.toolCalls.length) {
                const said = t.toolCalls.map(c => `${c.name}(${c.args})`).join(' ');
                out.push({ role: 'assistant', content: (t.content ? t.content + ' ' : '') + said });
                return;
            }
            out.push({ role: t.role, content: String(t.content == null ? '' : t.content) });
        });
        return out;
    }

    // ----------------------------------------------------------------
    // 9. Send request to OpenAI endpoint
    // ----------------------------------------------------------------
    // The request a seat's turn sends, built from the seat and the state alone: the
    // system prompt, the standing objective and plan, the present state, any spectator
    // advice and the rolling history sized to the context budget. It changes nothing --
    // advice is read, not consumed; the caller records what it sent -- so the arena and
    // the bench (review #8) build the very same request from the same inputs.
    //
    // `shrink` is the arena's self-healing context factor (_ctxShrink); the bench passes
    // 1. `reqOpts` are the request parameters; by default the model's own, with any
    // shape the endpoint was found to need (model._reqOpts). `withRequest: false` skips
    // the final wire request: the arena's send loop builds that itself, once per attempt,
    // inside its own error handling.
    //
    // `closing` ({ history, ask }) builds the final-word request (askFinalWord) on the
    // same context as a turn -- objective, plan, the rolling history of the seat's own
    // turns -- with the final state, the match in numbers and the closing question as
    // the present message (b1035). It used to be the final state alone, and models wrote
    // their post-mortems from a summary: "likely", "must not have", "looking at the numbers".
    buildTurnRequest(controller, gameState, { shrink = controller._ctxShrink || 1, reqOpts = null, withRequest = true, closing = null } = {}) {
        const model = controller.model;
        const ai = controller.aiPlayer;

        const systemPrompt = this.buildSystemPrompt(ai);

        // Assemble ONE coherent, chronological user message per turn. We rebuild the
        // model's context from scratch each turn (the providers here are stateless),
        // so the ordering must read as a single continuous session:
        //   recent moves (oldest -> newest)  ->  current state (LAST)  ->  advice.
        // (Previously the current state was placed FIRST and the history AFTER it,
        // which scrambled past/present and made the model answer a stale old result.)
        // ---- Rolling context sized to the model's context budget ----------------
        // The history window now scales with each model's context budget instead of a
        // fixed 20 moves, so big-context models actually remember more of the match.
        // Clamp the configured budget to the model's REAL max context if we discovered
        // it, so a too-high setting can't overflow.
        const hardMax = (model.maxContext && model.maxContext >= 512) ? model.maxContext : Infinity;
        const budget = Math.min(hardMax, (model.contextSize && model.contextSize >= 512) ? model.contextSize : 65536);
        const reserve = (model.maxTokens || 8192) + 1500;        // leave room for the reply + margin
        // Only use a conservative SLICE of the window for the prompt. We can't run the
        // model's tokenizer client-side, and dense JSON / non-English text tokenizes well
        // under 3.5 chars/token — overestimating capacity overflows the real limit and the
        // provider returns a 400 ("maximum context length …"), losing the turn. So we
        // estimate at a pessimistic ~3 chars/token AND keep a big headroom. `_ctxShrink`
        // ratchets this down further if an overflow ever still happens (self-healing).
        // ~3 characters a token, scaled by what this seat's own server has reported
        // (calibrateTokens, b1110): the right figure depends on the tokenizer, the
        // language the seat plays in and the chat template, none of which can be known here.
        const tokRatio = controller._tokRatio || 1;
        const est = (s) => Math.ceil(String(s || '').length / 3 * tokRatio);
        // The tool schemas go with every request to a seat that calls tools, and take their
        // share of the window like everything else (b1110): about 3k tokens, which the
        // budget never counted.
        const toolSeat = OpenAIAIManager.toolsSupported(OpenAIAIManager.resolveProvider(model)) && !(model._reqOpts && model._reqOpts.omitTools);
        const toolsCost = toolSeat ? est(JSON.stringify(OpenAIAIManager.TOOLS)) : 0;
        const inputBudget = Math.max(2000, Math.floor((budget - reserve) * 0.8 * shrink) - toolsCost);

        // (0) Standing objective/plan — frames every turn (sent in the present message).
        const head = [];
        if ((controller.objective && controller.objective.trim()) || (controller.plan && controller.plan.length)) {
            // "fields on any action" described the reply shape from before plan became
            // its own tool; the objective and plan now change only with a plan call.
            let s = `YOUR STANDING OBJECTIVE (you set this; it persists until you change it with a "plan" call — update it as your plan evolves):`;
            if (controller.objective && controller.objective.trim()) s += `\nGoal: ${controller.objective}`;
            if (controller.plan && controller.plan.length) {
                s += `\nPlan: ` + controller.plan.map((p, i) => `(${i + 1}) ${p}`).join('  ');
            }
            head.push(s);
        }

        // (tail) Everything framing the PRESENT turn: deferred attack outcomes, a note
        // on an unparseable previous reply, the current state JSON, and spectator advice.
        const tailNow = [];
        // A "RESULTS OF YOUR EARLIER ATTACK ORDER(S)" block used to be spliced in here.
        // It reported five verdicts and "battles" had grown to carry three of them: a
        // force that arrived and engaged is an entry with both sides' composition,
        // damage and losses, growing turn over turn. Saying it again in prose cost
        // tokens to tell the model what it was already reading.
        //
        // Not friendlyUnits[].action, which was the other half of this argument and is
        // wrong: "attacking" is stamped on every unit the moment an attack order goes
        // out, so it reads the same at the start of a two-minute march as it does in
        // the melee. Telling those apart is what the "marching" activity is for, and
        // the order behind it is in ordersInProgress.
        //
        // The two verdicts nothing else could carry -- arrived at an empty spot, never
        // arrived at all -- are now recentEvents lines, which is the channel for "what
        // became of your orders since last turn". They belong there and nowhere else:
        // both are non-events, and "battles" only exists when there WAS a fight.
        // A completed rival Wonder is a live loss timer, restated beside the state each
        // turn because a reply can take ~30s and the number moves the whole time.
        //
        // It used to shout — "⚠️ URGENT — YOU LOSE IN Ns … Send your ENTIRE army to
        // attack_target it THIS turn and keep them on it until it falls." That was the
        // harness playing the decisive turn of the match, every turn, on the one
        // decision that ends games. The countdown, the position, the targetId and the
        // HP are facts and stay; what to do about them is the whole thing being
        // measured. The consequence is stated as the RULE it is, not as a command.
        const enemyWonders = (gameState.threats && gameState.threats.enemyWonders) || [];
        const liveWonders = enemyWonders.filter(w => w.state === 'complete' && w.secondsUntilEnemyWins != null);
        if (liveWonders.length && !closing) {
            const worst = liveWonders.reduce((a, b) => (a.secondsUntilEnemyWins <= b.secondsUntilEnemyWins ? a : b));
            // The seat id, not the civ: a controlled benchmark runs four seats on the
            // SAME civ, so "greek has completed a Wonder" would name three rivals at
            // once. This is the id already carried by threats.enemyWonders[].owner and
            // gameStats.opponents[].id, so it can be joined with everything else.
            const who = worst.owner || 'a rival';
            tailNow.push(`${who} has completed a Wonder at (${worst.x}, ${worst.z}) [targetId "${worst.id}", ${worst.healthPct}% HP]. If it still stands in ${worst.secondsUntilEnemyWins}s, ${who} wins the match.`);
        }
        const lastHistResult = controller.conversationHistory.length ? String(controller.conversationHistory[controller.conversationHistory.length - 1].result) : null;
        // "choose the single best action for THIS turn" stood here, in the LAST
        // message, on every turn of every match. The system prompt has allowed three
        // commands since July; this line never learned, and it is the more persuasive
        // of the two by position alone -- last thing read, repeated hundreds of times.
        // Models were paraphrasing it back verbatim ("I need to find the single best
        // move") and then sending one command a turn. Measured over one match: the two
        // large seats ignored it and averaged 2.5 commands a turn, while the two small
        // ones followed it and sent one on 80% and 89% of their turns.
        //
        // It is the same fault as the Wonder countdown four lines above -- the harness
        // deciding the shape of a turn rather than describing the board -- and it sat
        // directly underneath that comment for a month. How many things to do is part
        // of what is being measured.
        // One line, no whitespace (b1043, an A/B asked by asp67): indented JSON was 1.9
        // times the characters for the same state. Transcripts keep the state object, and
        // both analyzers indent it for people.
        const stateJson = JSON.stringify(gameState);
        if (closing) {
            tailNow.push(`Here is your FINAL game state: the moment the match ended for you.\n\nGame State JSON:\n${stateJson}`);
            if (closing.history) tailNow.push(closing.history);
            tailNow.push(closing.ask);
        } else tailNow.push(`Here is your CURRENT game state. Decide what to do on THIS turn.\n\nGame State JSON:\n${stateJson}`);
        let advice = null;
        if (!closing && controller.pendingAdvice && controller.pendingAdvice.length) {
            advice = controller.pendingAdvice.join(' ');
            tailNow.push(`SPECTATOR ADVICE (a human observer suggests — weigh it, you still decide): ${advice}`);
        }


        // The result of the immediately previous action (rejection reason, parse error,
        // or OK + detail). The model MUST see this every turn or it will happily repeat
        // a rejected command forever.
        const prevResult = controller.lastActionResult || null;

        let turns;
        if (model.minimizeTokens) {
            // OPTION A — minimize tokens: a single user message whose embedded move
            // history is compressed to one line each, filled to the remaining budget.
            const fixed = [...head, ...tailNow].join('\n\n');
            const histBudget = inputBudget - est(systemPrompt) - est(fixed);
            const histText = this.buildMoveHistoryText(controller, histBudget, est);
            const parts = [...head];
            if (histText) parts.push(histText);
            // The move history already carries action outcomes; only surface a separate
            // note for a previous reply that isn't in it (e.g. an unparseable response).
            if (prevResult && prevResult !== lastHistResult) {
                parts.push(`Note on your previous response: ${prevResult}`);
            }
            parts.push(...tailNow);
            turns = [{ role: 'user', content: parts.join('\n\n') }];
        } else {
            // OPTION C — full multi-turn rolling conversation. Past pairs carry their
            // OUTCOMES (threaded in buildRollingTurns), and the present turn always
            // states the result of the previous action so a rejected command is never
            // silently repeated. The stable system-prompt prefix stays cacheable.
            const preface = [...head];
            // Prose only when the tool channel did not already carry it. A turn answered
            // with tool calls gets its result as the answer to those calls; repeating it
            // here would show the model the same outcome twice, once as a reply and once
            // as narration.
            if (prevResult && !this.lastTurnUsedTools(controller)) {
                preface.push(closing ? `RESULT of your last action: ${prevResult}`
                    : `RESULT of your PREVIOUS action — learn from it; do NOT repeat a rejected action, fix the cause first: ${prevResult}`);
            }
            // A round played without this seat, said on the turn after it (b1273): no
            // reply arrived, so there is no past pair to carry it and no tool call it
            // could answer. Kept until a reply to a request that carried it comes back.
            const missed = !closing ? (controller.seat || controller)._roundMissedNote : null;
            if (missed) preface.push(missed);
            controller._missedNoteSent = missed || null;
            const currentUser = [...preface, ...tailNow].join('\n\n');
            const pairBudget = inputBudget - est(systemPrompt) - est(currentUser);
            const pastTurns = this.buildRollingTurns(controller, pairBudget, est);
            turns = [...pastTurns, { role: 'user', content: currentUser }];
        }

        const provider = OpenAIAIManager.resolveProvider(model);
        const request = withRequest ? OpenAIAIManager.buildChatRequest(
            provider, model.endpoint, model.model || 'default', systemPrompt, turns, reqOpts || this.requestOptions(model)) : null;
        // The whole request at the plain 3 characters a token, for calibrateTokens to set
        // against the prompt tokens the server reports for it.
        // Counted as the budget above counts it: each message's text, not the messages as
        // JSON, where every quote in the state is escaped and counts twice. The two drifted
        // apart with every quote the state gained, and the units' stats of b1136 put a
        // seat's request over its budget (tests/history-window).
        const rawEst = (String(systemPrompt).length + (toolSeat ? JSON.stringify(OpenAIAIManager.TOOLS).length : 0)
            + turns.reduce((n, m) => n + OpenAIAIManager.turnText(m).length, 0)) / 3;
        return { systemPrompt, turns, provider, advice, request, rawEst };
    }

    // The text one message of a conversation sends. A replayed turn carries its calls as
    // toolCalls, their answers as a tool turn's results.
    static turnText(m) {
        return (typeof m.content === 'string' ? m.content : (m.content == null ? '' : JSON.stringify(m.content)))
            + (m.toolCalls ? JSON.stringify(m.toolCalls) : '') + (m.results ? JSON.stringify(m.results) : '');
    }

    // Tokens per estimated token, learned from the seat's own server (b1110). A context
    // set to 32k sent prompts of up to 33k tokens in asp67's match of 24 October (21:12):
    // the estimate missed the tool schemas and the replayed calls, and no fixed
    // characters-per-token figure holds across tokenizers and the four languages a seat
    // can play in (asp67). Every reply says how many prompt tokens the request took; the
    // ratio to our estimate of it scales every later estimate. Up at once when we
    // underestimated, so the next request fits; down only slowly, as it may cost a turn.
    calibrateTokens(controller, promptTokens, rawEst) {
        if (!(promptTokens > 0) || !(rawEst > 0) || !controller || !controller.seat) return;
        const seen = Math.max(0.5, Math.min(4, promptTokens / rawEst));
        const prev = controller._tokRatio || 1;
        controller.seat._tokRatio = seen > prev ? seen : prev * 0.8 + seen * 0.2;
    }

    // How full the history window is left after a jump (buildRollingTurns): the rest of the
    // budget is what the following turns append into before the next jump. 0.4 since b1110
    // (asp67), from 0.6: a jump recomputes the whole prompt, and in four matches of
    // 24 October a jump turn took a median 5-22 s longer than its neighbours for DeepSeek
    // V4.1 and 2-16 s for Qwen3.8. Leaving 40% instead of 60% makes room for half as many
    // turns again before the next jump -- a third fewer jumps -- at the cost of a shorter
    // memory right after one.
    static get HISTORY_REFILL() { return 0.4; }
    // ...but never fewer past turns than this after a jump, while they fit (b1110).
    static get HISTORY_MIN_TURNS() { return 3; }

    // The parameters a turn is sent with: the model's own, overlaid with any request
    // shape its endpoint was found to need this match (model._reqOpts).
    requestOptions(model) {
        return Object.assign(
            { temperature: model.temperature, topP: model.topP, topK: model.topK,
              minP: model.minP, presencePenalty: model.presencePenalty,
              repetitionPenalty: model.repetitionPenalty,
              reasoning: model.reasoning, thinkingSend: model.thinkingSend, extraBody: model.extraBody,
              maxTokens: model.maxTokens, numCtx: model.contextSize },
            model._reqOpts || {});
    }

    // The page's link to the WAR MCP hub, one per hub address (docs/MCP-ARENA.md). Created
    // on first use; a test may set this._mcpLinks to stand in for the hub.
    mcpLink(base) {
        const key = String(base || 'http://127.0.0.1:8765');
        this._mcpLinks = this._mcpLinks || new Map();
        let link = this._mcpLinks.get(key);
        if (!link) {
            if (typeof WarMcpLink !== 'function') throw new Error('the MCP link (js/mcp-link.js) is not loaded');
            link = WarMcpLink.shared(key);   // the one the arena setup's dots already use
            this._mcpLinks.set(key, link);
        }
        return link;
    }

    // One turn of an MCP seat, answered in the shape of an OpenAI chat completion so the
    // reply runs through the same parser, recording and executor as a library seat's.
    // The harness is sent what a library seat's request ends with -- the current turn's
    // message: header, state and advice -- plus, every turn, the result of its previous
    // commands: a library seat reads those as the answers to its tool calls, a harness
    // was only told "queued". A turn ended with no command is a wait, as a decision.
    async mcpExchange(controller, systemPrompt, turns, signal) {
        const model = controller.model || {};
        const link = this.mcpLink(model.endpoint);
        const last = turns && turns.length ? turns[turns.length - 1] : null;
        let text = last && typeof last.content === 'string' ? last.content : JSON.stringify(last ? last.content : '');
        const prev = controller.lastActionResult;
        if (prev && this.lastTurnUsedTools(controller) && !/RESULT of your PREVIOUS action/.test(text))
            text = `RESULT of your PREVIOUS turn's commands: ${prev}\n\n` + text;
        const turnNo = controller.turnCount || 0;
        // Turn-based: what is left of the round as the turn goes out. The hub counts it down
        // to when the harness picks the turn up and tells it (asp67, 27 Oct: Hermes answered
        // after 167 s of a 120 s round, and then a turn that had waited while it slept).
        const roundMs = this.turnBased ? this.roundTimeoutMs() : null;
        const timing = roundMs && this._roundStartedAt
            ? { roundMs, msLeft: Math.max(0, this._roundStartedAt + roundMs - Date.now()) } : null;
        let calls = await link.playTurn(model.mcpToken, turnNo, text, systemPrompt, signal, timing, !this.turnBased);
        if (!calls.some(c => c.name !== 'plan')) calls = calls.concat([{ name: 'wait', args: { reason: 'Ended the turn without a command.' } }]);
        const data = { choices: [{ index: 0, finish_reason: 'tool_calls', message: { role: 'assistant', content: null,
            tool_calls: calls.map((c, i) => ({ id: `mcp_${turnNo}_${i}`, type: 'function',
                function: { name: c.name, arguments: JSON.stringify(c.args || {}) } })) } }] };
        const raw = JSON.stringify(data);
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => JSON.parse(raw), text: async () => raw };
    }

    async sendToOpenAI(controller, gameState) {
        const model = controller.model;
        const ai = controller.aiPlayer;

        const { systemPrompt, turns, provider, advice, rawEst } = this.buildTurnRequest(controller, gameState, { withRequest: false });
        if (advice != null) {
            // Recorded exactly as delivered, at the moment it reaches the prompt.
            controller.seat.pendingAdvice = [];
            this.countChange(controller, 'advisedTurns');
            this.noteChange(controller.aiPlayer, { type: 'intervention', kind: 'advice', human: true, text: advice });
        }

        // Remember a compact snapshot of THIS turn; after the reply it becomes one
        // rolling history pair (Option C) so the next turn can replay it cheaply.
        controller._pendingTurnUser = this.buildCompactState(gameState);

        // ...and the FULL state for the transcript. Stored as the object rather than
        // the assembled prompt text on purpose: replayed history means the message
        // sent on turn N contains turns 1..N-1, so recording the whole payload every
        // turn would be quadratic — by turn 200 you would have written turn 1 two
        // hundred times. Keeping the per-turn delta lets any turn's full context be
        // reconstructed on demand instead.
        controller._transcriptState = gameState;

        console.log(`[OpenAIAI] ${ai.id}: provider=${provider}, turns=${turns.length}`);

        // Outside the try on purpose: the catch needs it, and `reqStart` below is
        // block-scoped to the try. Without an elapsed time a network failure is
        // undiagnosable — "Failed to fetch" reads the same whether a proxy cut the
        // connection at a fixed 100 s or the wifi blinked once.
        const tStart = Date.now();
        // Which move this is and how long it took are stamped onto the controller when
        // the reply lands, and read from there by every decision-log entry the turn
        // produces. Cleared first: a request that never comes back must not hand the
        // previous turn's numbers to the entry that reports its failure.
        controller._moveNo = null;
        controller._moveMs = null;
        try {
            // Build provider-specific auth headers + request (url, body).
            const auth = model.auth || (model.apiKey ? { type: 'bearer', key: model.apiKey } : { type: 'none' });
            let headers;
            try {
                headers = await OpenAIAIManager.buildAuthHeaders(auth, provider, model.endpoint);
            } catch (authErr) {
                console.error(`[OpenAIAI] Auth failed for ${ai.id}:`, authErr);
                headers = { 'Content-Type': 'application/json' };
            }

            // Request-shape flags live on the model config, so once an endpoint has
            // told us what it wants, every later turn of the match gets it right first
            // time. They are not persisted to the library: re-learning costs one request
            // per match and cannot go stale when a provider changes its mind.
            model._reqOpts = model._reqOpts || {};
            const reqOpts = () => this.requestOptions(model);
            // Learned refusals are worth keeping past the match: the library shows them,
            // so "this endpoint does not take top_k" survives as an observation rather
            // than being rediscovered at the cost of one request every single match.
            model._onLearn = model._onLearn || ((flags) => {
                if (this.game && this.game.ui && this.game.ui.noteModelRejection) {
                    this.game.ui.noteModelRejection(model.libraryId, flags);
                }
            });

            const reqStart = Date.now();
            let response, apiUrl, body;
            // At most two passes: the second only happens when the endpoint named a
            // parameter we know how to change. Anything else surfaces unchanged.
            // Three passes, but the two reasons to spend one are independent: a
            // parameter the endpoint refuses (learned once, below) and a rate limit.
            // Tracked as booleans rather than by attempt number, so a 429 on the first
            // pass cannot eat the one chance to adapt a bad parameter.
            let rateRetried = false, adapted = false;
            // Set by each attempt: what stops its clock, and what an abort of its handle
            // means. Both are used again where the body is read, below the loop.
            let stopClock = () => {}, abortedAs = err => err;
            for (let attempt = 0; attempt < 3; attempt++) {
                const req = OpenAIAIManager.buildChatRequest(
                    provider, model.endpoint, model.model || 'default', systemPrompt, turns, reqOpts());
                apiUrl = req.url; body = req.body;
                console.log(`[OpenAIAI] Sending ${provider} request to ${apiUrl} for ${ai.id}`);

                // Abort the request if the endpoint is slow/dead so the controller
                // never gets stuck "pending" for the rest of the match. The handle is
                // stored on the controller so stop() can abort it when the match ends.
                controller._answeredVia = null;   // per attempt, never carried over
                const controllerAbort = new AbortController();
                controller._abort = controllerAbort;
                controller._deadlineAbort = false;   // cleared per attempt; set only by noteRoundMissed
                controller._abortReason = null;      // ...and this only by the three harness aborts
                const hardAbortMs = this.requestAbortMs();
                const timeoutId = setTimeout(() => controllerAbort.abort(), hardAbortMs);
                // The limit runs until the BODY is read, not until the headers arrive (b1272).
                // fetch() resolves on the headers, and the timer was cleared right there: an
                // endpoint that answers 200 at once and then stalls -- an aggregator whose
                // upstream died -- held this lane busy for the rest of a real-time match,
                // where this limit is the only guard there is.
                stopClock = () => clearTimeout(timeoutId);
                // What an abort of this handle means, wherever it lands: in fetch() or while
                // the body is read.
                abortedAs = (fetchErr) => {
                    if (!fetchErr || fetchErr.name !== 'AbortError') return fetchErr;
                    // Two very different aborts land here. Reporting the request
                    // timeout for both produced "timed out after 180s" about a
                    // request that was thirty seconds old, because the round
                    // deadline — not this timeout — had fired.
                    if (controller._deadlineAbort) {
                        return new Error(`round deadline reached after ${Math.round(this.roundTimeoutMs() / 1000)}s — the harness cancelled the request`);
                    }
                    // Three other places abort this same handle — demoteToRuleBased,
                    // markDefeated and stop() — and none of them is a timeout. Saying
                    // so anyway put "timed out after 180s" on a request that had run
                    // 87 s, in the transcript AND in the model's next prompt: the
                    // harness blaming a model for its own bookkeeping.
                    if (controller._abortReason) {
                        const why = controller._abortReason;
                        controller._abortReason = null;
                        return new Error(`the harness cancelled this request (${why}) after ${Math.round((Date.now() - tStart) / 1000)}s — not a model timeout`);
                    }
                    return new Error(`timed out after ${Math.round(hardAbortMs / 1000)}s`);
                };
                try {
                    // An MCP seat (docs/MCP-ARENA.md): its harness plays it through the
                    // local hub, and its reply comes back in the shape an endpoint's
                    // would, so everything from here on is the library seats' code.
                    response = provider === 'mcp'
                        ? await this.mcpExchange(controller, systemPrompt, turns, controllerAbort.signal)
                        : await fetch(apiUrl, {
                        method: 'POST',
                        headers: headers,
                        mode: 'cors',
                        body: JSON.stringify(body),
                        signal: controllerAbort.signal
                    });
                } catch (fetchErr) {
                    stopClock();
                    throw abortedAs(fetchErr);
                }
                if (response.ok) break;

                let errorText;
                try { errorText = await response.text(); }
                catch (readErr) { throw abortedAs(readErr); }
                finally { stopClock(); }

                // RATE LIMIT. Not a broken endpoint and not a bad parameter — the
                // account is simply going too fast, which is precisely what happens when
                // several seats share one key. Worth its own handling because the shape
                // of this harness's traffic invites it: turn-based asks every seat in the
                // same millisecond (measured at 95-99% of requests inside 250ms of
                // another), so a burst limit does not cost one seat a turn, it costs the
                // whole round — every seat 429s together and the round flushes empty.
                //
                // One retry, because a second would push a seat past a deadline it
                // cannot see and turn a recoverable blip into a missed round anyway.
                // Strict seats (WAR Bench, controller._strict) get no second chances of
                // any kind: a benchmark scores the request it declared, not one the
                // harness repaired, so a rate limit or a refused parameter is a failed
                // turn like any other and is recorded as one.
                if (OpenAIAIManager.isRateLimited(response.status, errorText) && !rateRetried && !controller._strict) {
                    rateRetried = true;
                    if (controller.stats) controller.stats.rateLimited = (controller.stats.rateLimited || 0) + 1;
                    const waitMs = OpenAIAIManager.retryAfterMs(response.headers, 1200);
                    console.warn(`[OpenAIAI] ${ai.id}: rate limited (${response.status}) — retrying once in ${waitMs}ms`);
                    await new Promise(r => setTimeout(r, waitMs));
                    // The round may have moved on while we waited. Retrying into a
                    // question nobody is asking any more wastes a call and can only
                    // produce an answer roundStillOpen would throw away.
                    if (this._stopped || controller._deadlineAbort) {
                        throw new Error(`rate limited (${response.status}); the round moved on during backoff`);
                    }
                    continue;
                }

                // 422 as 400 (b1302): a server that validates the body itself (FastAPI:
                // vLLM, SGLang and others) refuses an unknown field with 422, in the same
                // words. Whether there is anything to leave out is the text's to say.
                const fix = ((response.status === 400 || response.status === 422) && !adapted && !controller._strict)
                    ? OpenAIAIManager.adaptToApiError(model._reqOpts, errorText, model) : null;
                // Hint FIRST: the spectator log truncates at 90 characters, and a
                // provider's error body will happily eat all of them on its own.
                const hint = !fix ? OpenAIAIManager.hintForApiError(errorText, model) : '';
                if (!fix) throw new Error(hint
                    ? `API error (${response.status}): ${hint} Server said: ${errorText}`
                    : `API error (${response.status}): ${errorText}`);
                adapted = true;
                Object.assign(model._reqOpts, fix);
                // From here to the end of the match this seat is sent a different request
                // than it started with. Said on file, not only in the console.
                this.countChange(controller, 'adaptations');
                this.noteChange(ai, { type: 'adaptation', kind: fix.omitTools ? 'toolsOmitted' : 'paramOmitted',
                                      params: Object.keys(fix) });
                try { model._onLearn(fix); } catch (e) { /* display only */ }
                console.warn(`[OpenAIAI] ${ai.id}: endpoint rejected a parameter, retrying with`,
                    Object.keys(fix).join(', '));
            }

            let data;
            try { data = await response.json(); }
            catch (readErr) { throw abortedAs(readErr); }
            finally { stopClock(); }
            // The endpoint failed, not the model: a request failure, with the provider's
            // own words on file. Not "API error (n)", so a provider having a bad hour does
            // not trip the self-heal, which is for a request the server cannot accept.
            const bodyErr = OpenAIAIManager.providerErrorIn(data);
            if (bodyErr) throw new Error(Number(bodyErr.code) === 429
                ? `API error (429): ${bodyErr.message}`
                : `provider error in a 200 reply${bodyErr.code != null ? ` (${bodyErr.code})` : ''}: ${bodyErr.message}`);
            const norm = OpenAIAIManager.normalizeResponse(provider, data);
            // Token accounting: latency tells you speed, this tells you COST.
            const usage = OpenAIAIManager.extractUsage(provider, data);
            if (usage && controller.stats) {
                controller.stats.promptTokens += usage.prompt;
                controller.stats.completionTokens += usage.completion;
            }
            if (usage) this.calibrateTokens(controller, usage.prompt, rawEst);
            // A reply cut short is worth saying out loud, with the numbers needed to
            // tell WHOSE limit did it. If the provider reports far fewer completion
            // tokens than we asked for, the cap was applied upstream (a proxy or a
            // server-side default), not by us — and if the JSON is cut while the
            // finish reason is NOT the cap, nothing capped it and the transport
            // truncated the body. Those need opposite fixes, so don't guess.
            const askedMax = model.maxTokens || 8192;
            if (OpenAIAIManager.hitTokenCap(norm && norm.finish_reason)) {
                // COUNTED HERE, once per reply, and not down in the malformed branch where
                // it used to live. There it only fired when the reply was a total loss, so
                // the case that actually costs a seat the most went unrecorded: a reply cut
                // mid-tool-call that still yielded one or two usable actions is a reply the
                // model did not finish, and it read as a clean turn.
                //
                // The seat that lost 39 rounds to a truncated tool call reported
                // truncated: 0 for the match that truncation ruined. asp67: "It is a model
                // weakness, that we should honestly report."
                //
                // The test is the PROVIDER's finish_reason, not our parser finding the JSON
                // cut. Those disagree in exactly one place and it matters: JSON cut while
                // the finish reason is NOT the cap means the transport truncated the body,
                // which is the network's fault and not the model's. That case keeps its
                // place in parseFails and stays out of this number.
                // controller.stats, not `s` — that binding is declared 160 lines below
                // this point and reading it here is a dead-zone throw that node --check
                // cannot see.
                if (controller.stats) {
                    controller.stats.truncatedReplies = (controller.stats.truncatedReplies || 0) + 1;
                }
                console.warn(`[OpenAIAI] ${ai.id}: reply stopped at a token cap — we asked max_tokens=${askedMax}, ` +
                    `provider reported completion=${usage ? usage.completion : 'n/a'}, content=${((norm && norm.content) || '').length} chars. ` +
                    `A completion far below the ask means the cap came from the endpoint, not from here.`);
            }
            // The number the transcript is about to file this exchange under, and the
            // wall time it cost. Both live on the controller because one move can be
            // reported from three places -- executeAction, a parse failure inside
            // parseResponse, an entry held for the next round flush -- and all three are
            // describing the same move.
            //
            // turnsFor + 1 is exactly what record() below is about to assign: the same
            // counter, read one call early because parseResponse writes its failure
            // entries before the turn exists. Nothing else runs for this seat in
            // between, so the log's #7 and the transcript's #7 cannot drift apart.
            controller._moveNo = ((this.transcripts && this.transcripts.turnsFor(ai.id)) || 0) + 1;
            controller._moveMs = Date.now() - reqStart;

            // The self-heal ladder resets HERE, where a reply demonstrably exists, and
            // not on any of the three exits below. Those distinguish how the reply
            // PARSED, which is a different question: the ladder is about the endpoint
            // refusing the request shape, and a reply of any kind proves it did not.
            // Resetting on the parse-clean exit alone left a streak counting across a
            // healthy turn, so two failures either side of a good answer read as four
            // and healed a seat that had nothing wrong with it.
            controller.seat._sameErrStreak = 0;
            controller.seat._lastErrKey = null;
            controller.seat._healStage = 0;

            const result = this.parseResponse(norm, controller);

            // Transcript: the exchange VERBATIM, for after-the-fact analysis. Separate
            // from turnLog below, which trims the reply to 600 chars, keeps content or
            // reasoning but never both, and stores the compact state rather than the
            // full one the model actually received. A pure observer — wrapped so a
            // recording fault can never cost a model its move.
            try {
                if (this.transcripts && controller._transcriptState != null) {
                    this.transcripts.record(controller.aiPlayer && controller.aiPlayer.id, {
                        at: Date.now(),
                        latencyMs: Date.now() - reqStart,
                        state: controller._transcriptState,
                        assistant: {
                            content: norm ? norm.content : null,
                            reasoning: norm ? norm.reasoning : null,
                            tool_calls: norm ? norm.tool_calls : null,
                            finish_reason: norm ? norm.finish_reason : null
                        },
                        parsed: result || null,
                        tokens: usage ? { prompt: usage.prompt, completion: usage.completion } : null,
                        // What we ASKED for, beside what came back. A truncation is
                        // only diagnosable as a pair: the cap we set is upstream of
                        // every explanation for why the reply stopped.
                        // publicModelId, not model.model: the REQUEST carried the full path
                        // (the endpoint needs it), the RECORD of it does not.
                        request: { maxTokens: askedMax, provider, model: OpenAIAIManager.publicModelId(model.model) || 'default' },
                        usageRaw: OpenAIAIManager.rawUsage(provider, data),
                        ...(OpenAIAIManager.upstreamProviderOf(data) ? { upstreamProvider: OpenAIAIManager.upstreamProviderOf(data) } : {}),
                        contentChars: ((norm && norm.content) || '').length,
                        // Which channel actually carried the move. Makes "does this
                        // model use the tools at this provider" a column instead of a
                        // guess -- and shows at once when a seat is living on the
                        // fallback rather than on the contract.
                        answeredVia: controller._answeredVia || null,
                        // EXPERIMENTAL — rolling inference. Which of the seat's lanes
                        // produced this, and how many it has. Without the pair, an N=3
                        // match and an N=2 match are indistinguishable in the archive
                        // and the experiment yields nothing: these two columns are what
                        // let a real match compute f(N) -- per-lane latency against the
                        // single-lane baseline -- and show whether the lanes held their
                        // spacing or drifted into phase. Omitted entirely at one lane,
                        // so ordinary transcripts do not grow a field that says 0 of 1.
                        ...(this.turnBased ? { askedInRound: controller.askedInRound } : {}),
                        ...(controller.lanes && controller.lanes.length > 1
                            ? { lane: controller.laneNo, lanes: controller.lanes.length,
                                askedInRound: controller.askedInRound }
                            : {}),
                        // Only when the reply came back empty although tokens were
                        // BILLED. Then the tokens existed and something between the
                        // server and us dropped them -- a model cannot write 940 tokens
                        // of nothing. Two such turns across every transcript so far, and
                        // both times the record could say only "nothing", never "what
                        // instead", which leaves the one question that decides the case
                        // -- did the split into reasoning and content go wrong? -- with
                        // no evidence at all.
                        //
                        // choices[0] and not the whole body: on an unfamiliar gateway the
                        // rest may hold anything, and this is written to a file that gets
                        // handed to other people. Without choices, only the KEY NAMES go
                        // in, never the values.
                        ...OpenAIAIManager.emptyReplyRaw(norm, usage, data)
                    }, controller.laneNo);   // which lane's turn this is
                }
                controller._transcriptState = null;
            } catch (e) { console.warn('[transcript] capture failed', e); }

            // Record this exchange for the rolling multi-turn history (Option C):
            // the compact state we showed + the model's (trimmed) reply.
            if (controller._pendingTurnUser != null) {
                const replyText = (norm && (norm.content || norm.reasoning)) ? String(norm.content || norm.reasoning) : '';
                // The CALLS, not just the prose. A tool result has to name the call it
                // answers, and the id only exists here -- one line further on the reply is
                // a 600-character string and the ids are gone. Kept trimmed: the arguments
                // are echoed back to the model as its own words, so they are worth having
                // exactly, but a runaway argument blob must not grow the history without
                // bound.
                // A call whose arguments are not valid JSON must NEVER enter the history.
                // It is replayed verbatim on every later turn, and an OpenAI-dialect
                // server parses the calls in the messages it RECEIVES, not just the ones
                // it emits: llama.cpp answers the whole request with HTTP 500 "Failed to
                // parse tool call arguments as JSON" and the seat is dead from then on.
                //
                // Measured 2026-08-23: one reply stopped at the server's token cap in the
                // middle of an argument -- {"tile":"C -- and froze a seat for 39
                // consecutive rounds, every one of them refused before the model saw it,
                // until the match ended. The harness had handled the truncation correctly
                // at the time: it skipped the unparsed call, ran the other two, and told
                // the model so. Then it stored the wreck and read it back forever.
                //
                // The 1200-char trim was the same hazard from the other end -- cutting
                // valid arguments mid-string produces invalid JSON -- so the cap now
                // decides WHETHER a call is kept, not how much of it to keep.
                //
                // A dropped call is missing from the replayed history and from nothing
                // else: the transcript keeps the reply verbatim, and the outcome line
                // still says what the turn did.
                const ARG_MAX = 1200;
                const calls = (norm && Array.isArray(norm.tool_calls)) ? norm.tool_calls : [];
                const toolCalls = [];
                let dropped = 0;
                calls.forEach((c, i) => {
                    const fn = (c && c.function) || {};
                    const raw = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments || {});
                    const args = String(raw || '{}');
                    if (args.length > ARG_MAX) { dropped++; return; }
                    try { JSON.parse(args); } catch (e) { dropped++; return; }
                    toolCalls.push({
                        // Some servers omit the id entirely. The protocol needs one to pair
                        // the answer with the call, so an absent id gets a synthetic one
                        // rather than an undefined that would break the pairing silently.
                        id: (c && c.id) || ('call_' + (controller.turnLog.length) + '_' + i),
                        name: fn.name || 'unknown',
                        args
                    });
                });
                if (dropped) {
                    console.warn(`[OpenAIAI] ${ai.id}: ${dropped} of ${calls.length} tool call(s) kept out of the ` +
                        `replayed history — arguments were not valid JSON or exceeded ${ARG_MAX} chars ` +
                        `(finish_reason=${norm && norm.finish_reason}). Replaying them would make every later ` +
                        `request unparseable to the endpoint.`);
                }
                // A turn answered with tool calls replays only its visible text, never its
                // reasoning. Replaying hidden reasoning as the model's own past reply was
                // decided by a paired run (tools/paired-history.cjs, 26 Sep 2026: Gemini 3.5
                // Flash on Episode 7's Gemini history, 40 turns x 2): same tool calls and no
                // loss of valid calls, but about 22% more completion tokens with it replayed
                // (2073 vs 1698 on average; 54 of 80 pairs higher, sign test p = 0.002).
                // Prose-only turns keep their fallback, which that run did not test.
                const replayed = toolCalls.length ? String((norm && norm.content) || '') : replyText;
                const logTurn = {
                    user: controller._pendingTurnUser,
                    assistant: replayed.replace(/\s+/g, ' ').trim().slice(0, 600),
                    toolCalls: toolCalls.length ? toolCalls : null,
                    outcome: null // filled by recordAction once this turn's action resolves
                };
                controller.turnLog.push(logTurn);
                // The model has read the note of a missed round this request carried.
                if (controller._missedNoteSent && controller.seat._roundMissedNote === controller._missedNoteSent) controller.seat._roundMissedNote = null;
                controller._missedNoteSent = null;
                // The lane keeps hold of the record it just wrote. Every outcome writer
                // used to reach for turnLog[length - 1] -- "the newest" -- which is this
                // turn's record only while one request exists at a time. With two lanes
                // the sibling can push between a reply landing and its action resolving,
                // and the outcome would then be stapled to the sibling's turn: the model
                // reads "you did X" followed by the result of Y, which is the history
                // poisoning the self-heal exists to undo, manufactured by us.
                controller._logTurn = logTurn;
                controller._pendingTurnUser = null;
                // .seat, not the lane. `turnLog.push` mutates the array the seat owns and
                // is therefore shared, but ASSIGNING would put a private copy on the lane
                // and the two lanes' histories would silently diverge from here on.
                if (controller.turnLog.length > 400) controller.seat.turnLog = controller.turnLog.slice(-400);
            }

            // Behavior metrics: time-to-answer + parse outcome
            const s = controller.stats;
            if (s) {
                s.requests++;
                s.latencies.push(Date.now() - reqStart);
                // WHEN, not just how long. A seat whose endpoint dies mid-match leaves
                // no other trace of the moment it went quiet: its turns simply stop
                // appearing, which is invisible on a card that only counts them.
                s.lastAnswerAt = Date.now();
            }

            // Stamp the harness's answer onto the transcript. executeAction does this
            // for every turn that RUNS — but a reply that never parsed never reaches
            // it, so the turns whose failure most needs explaining were the only ones
            // showing a blank where the answer goes. Every early return below routes
            // through here so none can forget.
            const stampResult = (msg) => {
                try {
                    if (this.transcripts) {
                        this.transcripts.noteResult(controller.aiPlayer && controller.aiPlayer.id, msg,
                                                    controller.laneNo);
                    }
                } catch (e) { /* recording must never break a turn */ }
                return null;
            };

            // The model ANSWERED, but with prose and no JSON action anywhere.
            // Fair-eval rule: nothing is executed and nothing is guessed (the old
            // keyword inference laundered format failures into valid-looking
            // moves). Counted separately from parse failures — the endpoint and
            // the reply are fine, the model just didn't issue an action.
            if (result && result.noAction) {
                this.registerNoActionReturn(controller,
                    OpenAIAIManager.hitTokenCap(norm && norm.finish_reason), askedMax);
                controller.seat._failStreak = 0;
                return stampResult(controller.lastActionResult);
            }

            // The model DID issue an action and the JSON carrying it broke. That is a
            // format fault it can fix, so unlike a prose reply it gets told — and it
            // counts as a parse failure, which formatOk already subtracts.
            if (result && result.malformed) {
                // parseFails only. The truncation itself is counted once per reply
                // where the provider reports it, above; counting it again here would
                // double every capped reply that also failed to parse.
                if (s) s.parseFails++;
                controller.seat.lastActionResult = result.truncated
                    ? `[ERROR] Your reply was CUT OFF before the JSON closed — you ran out of output tokens, so nothing was executed. Keep "reason", "objective" and "plan" to one short sentence each and always close the JSON.`
                    : `[ERROR] Your reply contained an "action" but was not valid JSON, so nothing was executed.${result.why ? ` The parser stopped here: ${result.why}.` : ''}${result.near ? ` Your reply up to that point ended: ...${result.near}` : ''}`;
                const lastMalformed = this.logTurnFor(controller);
                if (lastMalformed && lastMalformed.outcome == null) lastMalformed.outcome = controller.lastActionResult;
                controller.seat._failStreak = 0;
                return stampResult(controller.lastActionResult);
            }

            if (s && !result) s.parseFails++;

            // If parsing failed, store error feedback for next turn — and stamp it as
            // the OUTCOME of the turn pair we just pushed, so the rolling multi-turn
            // history (Option C) replays the failure too instead of a blind null.
            if (!result) {
                // Three unrelated failures used to share one sentence, and that sentence
                // told the model to "use the execute_action tool" -- a tool that appears
                // NOWHERE else in this codebase. The prompt asks for a raw JSON object.
                // A model cannot comply with an instruction to call something that does
                // not exist, and small models copy our notation back verbatim, so a
                // wrong name in an error is a wrong name in the next reply.
                //
                // The empty case is the one that matters. A 9B seat returned nothing on
                // 20 of its ~100 turns, every time with the completion budget exhausted:
                // it spent 8192 tokens deliberating and never wrote a character. That is
                // a LENGTH failure. Telling it to fix its JSON is advice it cannot act
                // on, because it never got as far as producing any.
                //
                // finish_reason is the provider's own word for it, so no guessing from
                // token arithmetic. Its absence is not proof of the opposite -- some
                // endpoints omit it -- hence the plainer empty-reply message as fallback.
                const rawReply = String((norm && (norm.content || norm.reasoning)) || '');
                const cappedOut = OpenAIAIManager.hitTokenCap(norm && norm.finish_reason);
                controller.seat.lastActionResult = rawReply.trim()
                    ? `[ERROR] Your last reply could not be parsed, so nothing was executed. ${OpenAIAIManager.howToAnswer(controller)}`
                    : (cappedOut
                        ? `[ERROR] You returned NOTHING: your reply hit the output limit of ${askedMax} tokens before a single character of answer was written, so nothing was executed. Your thinking is spent from that same budget. Decide faster and keep "reason", "objective" and "plan" to one short sentence each — ${OpenAIAIManager.bareWait(controller)} beats an empty turn.`
                        : `[ERROR] You returned an EMPTY reply, so nothing was executed. ${OpenAIAIManager.howToAnswer(controller)}`);
                const lastTurn = this.logTurnFor(controller);
                if (lastTurn && lastTurn.outcome == null) lastTurn.outcome = controller.lastActionResult;
                stampResult(controller.lastActionResult);
            }

            controller.seat._failStreak = 0; // endpoint reachable (parse problems aside)
            return result;
        } catch (err) {
            if(this._stopped||controller.defeated){
                this.recordRequestFailure(controller,'harness_cancelled',
                    'Request cancelled because the match ended or the seat was retired.',tStart,true);
                return null;
            }
            console.error(`[OpenAIAI] Request failed for ${ai.id}:`, err);
            // Context-length overflow (provider 400). The endpoint is FINE — our prompt
            // was just too big for this model. Ratchet the budget down so subsequent
            // turns fit, and DON'T count it as an endpoint failure (no demotion).
            // Every server words this differently and the ratchet only fires on a match,
            // so a phrasing missing from here is not a smaller bug than the overflow --
            // it IS the overflow, repeating every turn, filed as an endpoint fault.
            // OpenAI-family says "context length"/"maximum context"; llama.cpp says
            // neither, it says the request "exceeds the available context size" or that
            // the "input is too large to process". Those two cost a llama.cpp seat the
            // self-heal entirely: it would overflow, get counted against its reliability,
            // and overflow again on identical terms next turn.
            if (!controller._strict && /context length|context window|maximum context|context size|exceeds the available context|input is too large|prompt is too long|too many tokens|reduce the length/i.test(err.message || '')) {
                controller.seat._ctxShrink = Math.max(0.25, (controller._ctxShrink || 1) * 0.7);
                this.countChange(controller, 'adaptations');
                this.noteChange(ai, { type: 'adaptation', kind: 'contextShrunk',
                                      factor: Math.round(controller._ctxShrink * 1000) / 1000 });
                console.warn(`[OpenAIAI] ${ai.id}: context overflow — shrinking budget to ${Math.round(controller._ctxShrink * 100)}% and retrying next turn.`);
                controller.seat.lastActionResult = `[ERROR] Your previous request was too large for the model's context and was dropped; the history window has been trimmed. Continue normally.`;
                this.recordRequestFailure(controller, 'context_overflow', controller.seat.lastActionResult, tStart);
                // Count it — a lost turn is a lost turn. Tracked separately from
                // network errors (the endpoint is fine, our prompt was too big) so
                // the reliability metric stays honest without demoting the model.
                if (controller.stats) {
                    controller.stats.requests++;
                    controller.stats.contextOverflows = (controller.stats.contextOverflows || 0) + 1;
                }
                return null;
            }
            // OUR deadline, not their endpoint. Same standing as a context overflow
            // directly above: a lost turn caused by the harness, counted visibly and
            // kept out of the reliability score entirely.
            //
            // It used to be charged as an endpoint failure, and which KIND depended on
            // whether the provider had sent response headers yet — an HTTP detail that
            // says nothing about the model. In one match the same event was filed 44
            // times as "network error" for a seat behind an aggregator (headers early,
            // body streaming) and 3 times as "timeout" for a local seat (headers only
            // once generation finished). The first lost 12 points of reliability; the
            // second was labelled "Frequent timeouts" having never timed out.
            //
            // roundsMissed already counted this in noteRoundMissed, and it is the
            // honest number: the seat was asked and did not answer in time.
            if (controller._deadlineAbort) {
                controller._deadlineAbort = false;
                if (controller.stats) controller.stats.requests++;
                return null;
            }
            // A rate limit that outlived its retry. Counted where it can be seen and
            // acted on — split the key, slow the tempo — but kept out of the endpoint's
            // reliability, which is meant to answer "can this model be reached", not
            // "did the operator run four seats through one key".
            if (/rate limited \(|API error \(429\)/.test(err.message || '')) {
                if (controller.stats) {
                    controller.stats.requests++;
                    controller.stats.rateLimited = (controller.stats.rateLimited || 0) + 1;
                    // The turn is gone. It has to be subtracted from "answered" as well,
                    // or a seat that was throttled off the board reads as having replied
                    // to every question it was asked.
                    controller.stats.rateLimitLost = (controller.stats.rateLimitLost || 0) + 1;
                }
                controller.seat.lastActionResult = `[ERROR] The endpoint refused this turn with a rate limit and the retry did not clear it. Nothing was executed; continue normally.`;
                this.recordRequestFailure(controller, 'rate_limited', controller.seat.lastActionResult, tStart);
                return null;
            }
            // The move it was TRYING to make, and how long it hung before dying. The
            // pair is cleared at the start of every request and normally set when a
            // reply lands -- but a request that never returns is still an attempt at a
            // move, and the elapsed time is the whole diagnosis of what killed it.
            // Without them the log card fell back to "now", the one reading that says
            // nothing: a proxy cutting the connection at a fixed 100 s and a wifi blink
            // looked identical, and the card sat among numbered moves wearing no number.
            //
            // The number is the turn the transcript will file the NEXT reply under, so a
            // failure and the retry that succeeds both read #8. That is what happened:
            // two attempts at move 8, one of which did not come back.
            controller._moveNo = ((this.transcripts && this.transcripts.turnsFor(ai.id)) || 0) + 1;
            controller._moveMs = Date.now() - tStart;
            // Behavior metrics: classify the failure
            const s = controller.stats;
            if (s) {
                s.requests++;
                if (/timed out/i.test(err.message)) s.timeouts++;
                else {
                    s.networkErrors++;
                    // Kept so the card can say WHEN they die, not just how many. A
                    // tight cluster names the culprit; a spread exonerates it.
                    (s.networkAtMs = s.networkAtMs || []).push(Date.now() - tStart);
                }
            }
            // SELF-HEAL. The same endpoint error, over and over, is not a flaky network:
            // a network is flaky in different ways each time. It is the shape of a
            // request the server cannot accept, and the only part of a request this
            // harness carries forward from turn to turn is the replayed history. So when
            // an error repeats verbatim, the history is the suspect and the harness backs
            // it out rather than sending the same rejected shape until the match ends.
            //
            // Measured before this existed: one truncated tool call cost a seat 39
            // consecutive rounds, every request refused at the server. That specific
            // cause is fixed where it starts, above; this is the net under it, for the
            // next cause nobody has met yet.
            //
            // Two steps, cheapest first. The tool calls are the only structured thing we
            // replay -- everything else is a string, and a string cannot fail to parse --
            // so dropping just those keeps the whole move history and degrades the turn
            // into the prose form the harness already supports for non-tool models. Only
            // if that does not clear it does the history itself go.
            //
            // Transport failures are excluded on purpose. "Failed to fetch" says nothing
            // reached the server, so nothing we sent can be at fault, and throwing away a
            // seat's memory over a dropped wifi packet would be a worse bug than the one
            // being healed.
            const errKey = String(err.message || '').slice(0, 120);
            const fromServer = /API error \(\d+\)/.test(errKey);
            if (fromServer && errKey === controller._lastErrKey) {
                controller.seat._sameErrStreak = (controller._sameErrStreak || 1) + 1;
            } else {
                controller.seat._sameErrStreak = 1;
                controller.seat._healStage = 0;
            }
            controller.seat._lastErrKey = fromServer ? errKey : null;
            const HEAL_STRIP = 3, HEAL_DROP = 6;
            const log = controller.turnLog || [];
            let healed = null;
            if (fromServer && controller._sameErrStreak >= HEAL_DROP && (controller._healStage || 0) < 2 && log.length) {
                // .seat: the history is shared, so its remedy has to reach the seat. On
                // the lane this would clear one lane's VIEW and leave the sibling reading
                // the poisoned original -- a self-heal that heals half a seat, on the one
                // path where getting it wrong costs the rest of the match.
                controller.seat.turnLog = [];
                controller.seat._healStage = 2;
                healed = `the recorded history of this match was dropped after ${controller._sameErrStreak} identical endpoint errors`;
            } else if (fromServer && controller._sameErrStreak >= HEAL_STRIP && (controller._healStage || 0) < 1
                       && log.some(p => p.toolCalls && p.toolCalls.length)) {
                log.forEach(p => { p.toolCalls = null; });
                controller.seat._healStage = 1;
                healed = `the tool calls in your recorded history were dropped after ${controller._sameErrStreak} identical endpoint errors`;
            }
            if (healed) {
                console.warn(`[OpenAIAI] ${ai.id}: self-heal — ${healed}. Error was: ${errKey}`);
                this.countChange(controller, 'adaptations');
                this.noteChange(ai, { type: 'adaptation', kind: controller._healStage === 2 ? 'historyDropped' : 'toolCallsStripped',
                                      streak: controller._sameErrStreak });
                // The model is told, because the harness just changed what it remembers.
                // Stated as what happened, with no instruction attached: the board did not
                // move, and what to do about a thinner history is the model's business.
                controller.seat.lastActionResult =
                    `[NOTE] Your last ${controller._sameErrStreak} requests were refused by your endpoint with the same error, so `
                    + `${healed}. The game state is unchanged; nothing you ordered was undone.`;
                const hCiv = getCivilization(ai.civilization);
                this.pushDecisionFor(ai, {
                    playerId: ai.id,
                    civName: (hCiv && hCiv.name) || ai.civilization,
                    color: '#' + (((hCiv && hCiv.color) ?? 0xffffff)).toString(16).padStart(6, '0'),
                    action: 'self_heal', reason: healed, params: {}, failed: false, isControl: true,
                    lang: (controller.model && controller.model.language) || 'en',
                    outcomeCode: controller._healStage === 2 ? 'log.out.healDropped' : 'log.out.healStripped',
                    outcomeParams: { n: controller._sameErrStreak }
                }, controller);
            }

            // In a PLAYER game (not the arena benchmark), an unreachable endpoint
            // hands this opponent to the rule-based AI so the player still faces a
            // real opponent. The arena keeps failures as-is (they're part of the eval).
            controller.seat._failStreak = (controller._failStreak || 0) + 1;
            if (!this.game.spectatorMode && controller._failStreak >= 2) {
                this.demoteToRuleBased(controller);
                return null;
            }
            // On file as a MARKER, the same way a missed round is. Until now a request
            // that never came back left NOTHING in the transcript — record() only runs
            // once a response exists — so a match ruined by a proxy read afterwards as a
            // match with fewer turns, and the elapsed time that identifies the culprit
            // was nowhere at all.
            if (this.transcripts) {
                try {
                    const t0 = (this.game && this.game._timeline && this.game._timeline.t0) || Date.now();
                    this.transcripts.note(ai && ai.id, {
                        type: 'request_failed',
                        at: Date.now(),
                        round: this._roundNo,
                        matchSeconds: Math.max(0, Math.round((Date.now() - t0) / 1000)),
                        elapsedMs: Date.now() - tStart,
                        message: String(err && err.message || err).slice(0, 200)
                    });
                } catch (e) { /* recording must never cost a turn */ }
            }

            // Log network failures to decision log
            const civ = getCivilization(ai.civilization);
            const civName = civ?.name || ai.civilization;
            const colorHex = '#' + (civ?.color || 0xffffff).toString(16).padStart(6, '0');
            this.pushDecisionFor(ai, {
                playerId: ai.id,
                civName: civName,
                color: colorHex,
                action: 'request_failed',
                // The elapsed time is the whole diagnosis. Failures clustered at one
                // value are something between the browser and the model cutting the
                // connection — Cloudflare's tunnel gives up at 100 s by default and
                // reports it as a plain fetch failure; scattered values are a real
                // network fault.
                reason: `Request to model failed: ${err.message.substring(0, 90)}`,
                params: {}, failed: true
            }, controller);
            return null;
        }
    }

    recordRequestFailure(controller, category, message, startedAt, cancelled=false) {
        const ai=controller.aiPlayer,now=Date.now();
        controller._moveNo=((this.transcripts&&this.transcripts.turnsFor(ai.id))||0)+1;
        controller._moveMs=Math.max(0,now-startedAt);
        try {
            this.transcripts?.note(ai.id,{type:cancelled?'request_cancelled':'request_failed',
                at:now,round:this._roundNo,askedInRound:controller.askedInRound,category,
                matchSeconds:Math.max(0,Math.round((now-(this.game?._timeline?.t0||now))/1000)),
                elapsedMs:controller._moveMs,message});
        } catch(e) { /* diagnostics must not interrupt the round */ }
        if(cancelled)return;
        const civ=getCivilization(ai.civilization);
        this.pushDecisionFor(ai,{playerId:ai.id,civName:civ?.name||ai.civilization,
            color:'#'+(civ?.color??0xffffff).toString(16).padStart(6,'0'),
            action:'request_failed',reason:message,params:{},failed:true,error:message},controller);
    }

    // A reply arrived but carried no JSON action: count it as its own outcome
    // (a valid RETURN — it keeps its latency — but a wasted turn) and tell the
    // model unambiguously that nothing was done.
    registerPlanUpdate(controller) {
        controller._planOnly = false;
        if (controller.stats) controller.stats.planOnlyUpdates = (controller.stats.planOnlyUpdates || 0) + 1;
        const result = 'OK - Plan saved. No game commands were issued. You may call plan once AND up to '
            + OpenAIAIManager.MAX_COMMANDS_PER_TURN + ' game-command tools in the same response; saved plan steps are not executed automatically.';
        controller.seat.lastActionResult = result;
        const ai = controller.aiPlayer, civ = getCivilization(ai.civilization);
        // Called at execution time, including after the round's pending logs drained.
        this.commitDecision({ playerId: ai.id, civName: civ?.name || ai.civilization,
            color: '#' + (civ?.color || 0xffffff).toString(16).padStart(6, '0'),
            action: 'plan_only', move: controller._moveNo, latencyMs: controller._moveMs,
            reason: controller.seat.objective || (controller.seat.plan || []).join(' → '),
            params: {}, failed: false });
        const turn = this.logTurnFor(controller);
        if (turn && turn.outcome == null) turn.outcome = result;
        try {
            if (this.transcripts) this.transcripts.noteResult(ai.id, result, controller.laneNo);
        } catch (e) { /* recording must never break a turn */ }
    }

    registerNoActionReturn(controller, cappedOut, askedMax) {
        const s = controller.stats;
        if (s) s.noActionReturns = (s.noActionReturns || 0) + 1;

        // RAN OUT OF ROOM outranks every other reading of a silent turn, and it has to
        // be said first because it is the only one the model can act on. A reasoning
        // model that spends its whole budget thinking arrives here looking exactly like
        // one that chatted instead of calling a tool -- no tool call, a reply that will
        // not parse -- and was told "you called no tool at all", which is true and
        // useless: it never got as far as calling anything, and it cannot fix its
        // formatting when formatting was never the problem.
        //
        // The other message that says this properly is one branch over, and unreachable
        // from here: it fires only on an EMPTY reply, and a model that filled 8000
        // tokens with reasoning has a very non-empty one.
        //
        // The one fact the model does not otherwise have is that thinking is charged to
        // the same budget as the answer. Nothing tells it the size of that budget --
        // max_tokens is applied to the stream and never appears in the prompt -- so
        // this is the only channel through which it can learn the shape of the limit
        // it keeps hitting.
        if (cappedOut) {
            if (s) s.cappedOutTurns = (s.cappedOutTurns || 0) + 1;
            // Two sentences, both facts, and the second is the only one the model could
            // not have known: max_tokens is applied to the stream and never appears in
            // the prompt, so nothing else tells it that thinking is charged to the same
            // allowance as the answer.
            //
            // What went with them: "Think in fewer words, decide sooner, and call a tool
            // while you still have room", and an offer of the wait call. Both are advice
            // about how to behave, and one seat spent its entire 4096-token budget
            // looping the phrase "respect the 4096 token limit" after reading it. That
            // is one quant misbehaving, not proof of harm — but a model that has just
            // proved it cannot stop writing is the worst possible audience for a
            // sentence telling it to write less, and the wait call is described in the
            // tool list it already has.
            controller.seat.lastActionResult =
                `[ERROR] NO ACTION: output limit of ${askedMax || 'the configured amount'} tokens reached before a tool call, so the turn was forfeited. `
                + `Reasoning is spent from that same budget; there is no separate allowance for it.`;
            const cappedTurn = this.logTurnFor(controller);
            if (cappedTurn && cappedTurn.outcome == null) cappedTurn.outcome = controller.lastActionResult;
            return;
        }
        // Two faults look identical from here and have different fixes. When tool
        // syntax was found in the raw reply the model DID call and the server missed
        // it -- a wrong --tool-call-parser on vLLM, or a chat template without a tool
        // section on llama.cpp. That is an operator's problem, and saying so keeps a
        // model from being told to fix something it did correctly.
        const miss = controller._toolContractMiss;
        controller._toolContractMiss = null;
        if (miss) {
            controller.seat.lastActionResult = (typeof miss === 'string')
                ? `[ERROR] NO ACTION: your reply carried tool-call syntax (${miss}) but the server did not deliver it as a tool call, so nothing could be executed. This is a SERVER setting, not your mistake — the operator has to fix the tool-call parser or the chat template.`
                : `[ERROR] NO ACTION was taken this turn: you called no tool at all. ${OpenAIAIManager.howToAnswer(controller)}`;
        } else controller.seat.lastActionResult = `[ERROR] NO ACTION was taken this turn: nothing executable arrived. ${OpenAIAIManager.howToAnswer(controller)} Plain prose wastes the turn.`;
        const lastTurn = this.logTurnFor(controller);
        if (lastTurn && lastTurn.outcome == null) lastTurn.outcome = controller.lastActionResult;
    }

    // ----------------------------------------------------------------
    // 10. Parse LLM response (primary: plain JSON, fallback: tool_calls)
    // ----------------------------------------------------------------
    // `norm` is the provider-normalized shape: { content, reasoning, tool_calls, finish_reason }
    parseResponse(norm, controller) {
        const ai = controller.aiPlayer;
        const civ = getCivilization(ai.civilization);
        const civName = civ?.name || ai.civilization;
        const colorHex = '#' + (civ?.color || 0xffffff).toString(16).padStart(6, '0');

        const logFailure = (reason) => {
            this.pushDecisionFor(ai, {
                playerId: ai.id,
                civName: civName,
                color: colorHex,
                action: 'tool_call_failed',
                reason: `Tool call could not be interpreted: ${reason}`,
                params: {}, failed: true
            }, controller);
        };

        // The model replied in prose without any JSON action: the decision log
        // shows the model's OWN words under a no-action tag — not a guessed move,
        // not a parse error.
        const logNoAction = (text) => {
            this.pushDecisionFor(ai, {
                playerId: ai.id,
                civName: civName,
                color: colorHex,
                action: 'no_action_provided',
                reason: String(text).replace(/\s+/g, ' ').trim().slice(0, 220),
                params: {}, failed: true
            }, controller);
        };

        // A reply that CONTAINS an action but would not parse is a MALFORMED action,
        // not prose — the model decided, and the JSON carrying the decision broke.
        // Logged under its own tag because "no action provided" was simply untrue,
        // and an untrue log entry is worse than none.
        const logMalformed = (text, cut) => {
            this.pushDecisionFor(ai, {
                playerId: ai.id,
                civName: civName,
                color: colorHex,
                action: cut ? 'reply_truncated' : 'malformed_action',
                reason: String(text).replace(/\s+/g, ' ').trim().slice(0, 220),
                params: {}, failed: true
            }, controller);
        };

        try {
            const message = norm || {};
            if (message.content == null && message.reasoning == null && !message.tool_calls) {
                console.warn(`[OpenAIAI] No message content in response`);
                logFailure('No message content in response');
                return null;
            }

            console.log(`[OpenAIAI] Response for ${ai.civilization}:`, {
                has_content: !!message.content,
                has_reasoning: !!message.reasoning,
                finish_reason: message.finish_reason,
                content_preview: (message.content || '').substring(0, 200)
            });

            // 1) tool_calls — the contract, and therefore FIRST. A reply carrying
            //    both used the channel it was offered; letting content win would
            //    score it as though it had ignored the tools. EVERY call is read:
            //    taking only [0] would throw away two of three actions.
            const toolCalls = message.tool_calls;
            if (toolCalls && toolCalls.length > 0) {
                const vonTools = OpenAIAIManager.envelopeFromToolCalls(toolCalls);
                if (vonTools.broken) controller._toolArgsBroken = vonTools.broken;
                if (OpenAIAIManager.ordersSomething(vonTools.envelope)) {
                    controller._answeredVia = 'tool_call';
                    return vonTools.envelope;
                }
                // Calls arrived but not one carried a usable action: that is a
                // malformed action, not silence, and it is logged as one.
                // "plan" alone is a real answer: the model set its standing goal and
                // chose no move. Discarding the envelope threw the plan away too and
                // then told the model its reply held no valid JSON, which was untrue
                // twice over.
                const e = vonTools.envelope;
                if (e && (e.objective !== undefined || e.plan !== undefined)) {
                    controller._answeredVia = 'tool_call';
                    controller._planOnly = true;
                    return e;
                }
                logMalformed(JSON.stringify(toolCalls).slice(0, 220), false);
                return { noAction: true };
            }

            // 2) Tools were offered and nothing came back. Whether the inline JSON
            //    below is even looked at is the seat's own setting, and OFF is the
            //    default on purpose: a seat that quietly falls back keeps playing
            //    while its operator never learns the parser does not fit, which is
            //    the harness compensating for a fault instead of showing it.
            const vertrag = OpenAIAIManager.toolsSupported(
                OpenAIAIManager.resolveProvider(controller.model || {}));
            if (vertrag && !(controller.model && controller.model.toolFallback)) {
                const marker = OpenAIAIManager.toolSyntaxInText(message.content || message.reasoning);
                controller._toolContractMiss = marker || true;
                logMalformed('no tool call' + (marker ? ' (server did not parse: ' + marker + ')' : ''), false);
                return { noAction: true };
            }
            controller._answeredVia = 'content';

            // 3) Structured JSON in content; then in reasoning. Reasoning models
            //    (e.g. Qwen3) leave content empty and put the answer in
            //    message.reasoning, so we must look there too.
            let parsed = this.extractActionFromText(message.content);
            if (!parsed) parsed = this.extractActionFromText(message.reasoning);
            if (OpenAIAIManager.ordersSomething(parsed)) {
                console.log(`[OpenAIAI] Parsed action:`, parsed);
                return parsed;
            }

            // 3) Prose with NO JSON action anywhere. The old harness guessed an
            //    action from keywords here — charitable, but unfair: other
            //    agentic harnesses aren't that forgiving, and acting on inferred
            //    intent laundered format failures into valid-looking moves. Now:
            //    log the model's own words, execute nothing, report a no-action
            //    turn (counted separately in the results).
            const freeText = (message.content || message.reasoning || '').toString().trim();
            if (freeText) {
                // Split BEFORE the prose verdict. Silence is the right answer to a
                // model that chose not to act; it is the wrong answer to one whose
                // JSON broke, which then repeats the same fault every turn with
                // nothing to correct. Saying "your JSON was malformed" is the error
                // channel doing its job, not a crutch — the same call as the
                // bracket-stripping hint executeAction already gives.
                // An opening brace AND an "action" key: that is a JSON attempt, not
                // prose. The quote class has to include CURLY quotes — a model that
                // smart-quotes its keys is the commonest way to produce unparseable
                // JSON, and matching only straight quotes sent exactly that case
                // down the prose path, which is the bug this split exists to fix.
                const looksLikeAction = freeText.includes('{') &&
                    /["'“”‘’]?\s*action\s*["'“”‘’]?\s*:/i.test(freeText);
                if (looksLikeAction) {
                    const cut = OpenAIAIManager.hitTokenCap(message.finish_reason);
                    // Hand back the parser's OWN complaint. "Not valid JSON" invites a
                    // model to rewrite a shape it already had right; the position and
                    // the token it choked on point at the one character to fix. A
                    // stray unescaped quote inside "plan" is the common case and looks
                    // nothing like a shape error from the inside.
                    let why = '', near = '';
                    if (!cut) {
                        const cands = this.findJsonObjects(freeText);
                        const raw = cands.length ? cands[cands.length - 1] : freeText;
                        try { JSON.parse(raw); } catch (e) { why = String((e && e.message) || e).slice(0, 160); }
                        // The text the parser had already accepted when it stopped. This
                        // replaces a sentence that used to GUESS the cause — it named
                        // unescaped quotes, and across a 165-turn match not one of the 52
                        // failures was a quote: every one was a single missing '}' closing
                        // a command object, which the guess pointed away from. An excerpt
                        // cannot be wrong about which character broke it, and it covers
                        // the quote case too, by showing the quote.
                        const at = /position (\d+)/.exec(why);
                        if (at) {
                            const i = Math.min(raw.length, parseInt(at[1], 10));
                            near = raw.slice(Math.max(0, i - 70), i);
                        }
                    }
                    console.warn(`[OpenAIAI] Malformed action JSON${cut ? ' — reply hit the output-token cap' : ''}, nothing executed:`,
                        freeText.slice(0, 160));
                    logMalformed(freeText, cut);
                    return { malformed: true, truncated: cut, why, near };
                }
                console.warn(`[OpenAIAI] Reply without JSON action — nothing executed:`, freeText.substring(0, 160));
                logNoAction(freeText);
                return { noAction: true };
            }

            // Truncated reasoning model with no usable output (OpenAI 'length',
            // Anthropic 'max_tokens', Google 'MAX_TOKENS').
            if (['length', 'max_tokens', 'MAX_TOKENS'].includes(message.finish_reason)) {
                logFailure('Response truncated (token limit) before an action was produced');
                return null;
            }

            console.warn(`[OpenAIAI] Could not extract action from response`);
            logFailure('No valid JSON found in response');
            return null;
        } catch (err) {
            // NOTE: log only what's in scope. Referencing an undefined identifier here
            // used to throw a ReferenceError INSIDE this catch, which escaped into
            // sendToOpenAI's catch and was miscounted as an endpoint failure — enough
            // of those could demote a perfectly healthy model to rule-based.
            console.error('[OpenAIAI] Failed to parse response:', err, norm);
            logFailure('Unexpected error parsing response');
            return null;
        }
    }

    // ----------------------------------------------------------------
    // 10a. Helper: Extract a valid action object from arbitrary model text
    //      Handles plain JSON, markdown fences, and JSON embedded anywhere
    //      in prose / chain-of-thought (picks the LAST valid action object).
    // ----------------------------------------------------------------
    extractActionFromText(text) {
        if (!text || typeof text !== 'string') return null;
        const t = text.trim();
        if (!t) return null;

        // Direct parse
        try {
            const p = JSON.parse(t);
            if (OpenAIAIManager.ordersSomething(p)) return p;
        } catch (e) { /* fall through */ }

        // Balanced-brace scan, and now EVERY top-level object counts, in order --
        // one per action is the documented shape. Taking only the last one was right
        // while a turn was a single object; it would throw away two of three now.
        //
        // The envelope is assembled HERE rather than further down on purpose: what
        // executeTurn, normalizeCommands and the transcript's "parsed" field see keeps
        // exactly the shape they already handle, so nothing downstream -- the analyzer
        // included -- has to learn a second one, and transcripts recorded before this
        // stay readable by the same code that reads the new ones.
        const objs = this.findJsonObjects(t);
        const cmds = [];
        const head = {};
        let brokenAfter = 0;
        for (const raw of objs) {
            let p = null;
            try { p = JSON.parse(raw); }
            catch (e) {
                try { p = JSON.parse(this.fixJsonString(raw)); } catch (e2) { p = null; }
            }
            if (!p || typeof p !== 'object') {
                // Counted only once a real command has been read. Before that, "nothing
                // parsed" is the honest verdict, and the caller's message names the
                // parser position -- worth more than a vague note about a fragment.
                if (cmds.length && /["']?(?:action|commands)["']?\s*:/.test(raw)) brokenAfter++;
                continue;
            }
            // The undocumented wrapper stays welcome: an extra frame is not a mistake,
            // and 3,719 recorded replies are shaped that way.
            if (Array.isArray(p.commands)) {
                p.commands.forEach(c => { if (c && typeof c.action === 'string') cmds.push(c); });
            } else if (typeof p.action === 'string') {
                cmds.push(p);
            }
            // First one wins: a model that states its objective twice meant it once.
            if (head.objective === undefined && typeof p.objective === 'string') head.objective = p.objective;
            if (head.plan === undefined && Array.isArray(p.plan)) head.plan = p.plan;
        }
        if (cmds.length) {
            // Named, not dropped. A silently skipped fragment is the harness deciding
            // for the model, and it would never learn which object it broke.
            for (let i = 0; i < brokenAfter; i++) cmds.push({ action: null, _unparsed: true });
            if (cmds.length === 1 && head.objective === undefined && head.plan === undefined) return cmds[0];
            return Object.assign({ commands: cmds }, head);
        }

        // Markdown code fence
        const fence = t.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
        if (fence && fence[1]) {
            const inner = this.extractActionFromText(fence[1]);
            if (inner) return inner;
        }
        return null;
    }

    // Return every balanced top-level { ... } substring (string-aware).
    findJsonObjects(text) {
        const objs = [];
        let from = 0, versuche = 0;
        // Restart instead of running to the end. One object that never closes used to
        // take every later one with it: its missing brace left the depth counter above
        // zero, the next object's brace only raised it further, and from there nothing
        // was emitted at all. That is what made one bad brace cost a whole turn even
        // when the reply carried three separate objects.
        //
        // Nothing is repaired here. A span that does not close is DROPPED and the scan
        // begins again at the next {. Every object handed back is still fully balanced
        // and still has to parse on its own -- the broken one stays broken and stays
        // reported.
        while (from < text.length && versuche < 64) {
            versuche++;
            const auf = text.indexOf('{', from);
            if (auf < 0) break;
            const ende = OpenAIAIManager.balancedEnd(text, auf);
            if (ende < 0) { from = auf + 1; continue; }   // schliesst nicht: naechstes { versuchen
            objs.push(text.slice(auf, ende + 1));
            from = ende + 1;
        }
        return objs;
    }

    // Index of the } that closes the { at `start`, or -1 when it never closes.
    // String-aware, because a brace inside a "reason" is text and not structure --
    // and reasons are where these models put their braces most often.
    static balancedEnd(text, start) {
        let depth = 0, inStr = false, esc = false;
        for (let i = start; i < text.length; i++) {
            const ch = text[i];
            if (inStr) {
                if (esc) esc = false;
                else if (ch === '\\') esc = true;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') { inStr = true; continue; }
            else if (ch === '{') depth++;
            else if (ch === '}') { depth--; if (depth === 0) return i; }
        }
        return -1;
    }

    // ----------------------------------------------------------------
    // 10b. Helper: Fix common JSON issues
    // ----------------------------------------------------------------
    fixJsonString(jsonStr) {
        let fixed = jsonStr;
        // Remove trailing commas before } or ]
        fixed = fixed.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']');
        // Fix unquoted keys: "key": -> "key": (already quoted) or key: -> "key":
        fixed = fixed.replace(/(\w+)\s*:/g, '"$1":');
        // Remove single-line comments
        fixed = fixed.replace(/\/\/.*$/gm, '');
        // Remove multi-line comments
        fixed = fixed.replace(/\/\*[\s\S]*?\*\//g, '');
        return fixed;
    }

    // ----------------------------------------------------------------
    // 11. Execute the parsed action for the AI player
    // ----------------------------------------------------------------
    // One reply, one to MAX_COMMANDS_PER_TURN commands. The single-action shape stays
    // exactly as valid as it ever was — a bare {"action":"wait"} is a complete reply —
    // so this is additive and a model that ignores it loses nothing.
    //
    // Commands run IN ORDER against the live board, which each one changes. That is the
    // honest arrangement: a model that spends its stone on a tower and then orders a
    // wall it can no longer afford is told so, on that command, and keeps the tower.
    // The alternative — validating all three against the state the model read — would
    // let impossible combinations through and lie about what happened.
    // A seat's answer, run -- and recorded as an input once it has (review #9).
    executeTurn(controller, envelope) {
        try { return this.executeTurnBody(controller, envelope); }
        finally {
            const ai = controller && controller.aiPlayer;
            if (ai) this.noteInput('batch', ai.id, Object.assign(controller.laneNo != null ? { lane: controller.laneNo } : {},
                { turnCount: (controller.seat || controller).turnCount || 0,
                  envelope: JSON.parse(JSON.stringify(envelope == null ? null : envelope)) }));
        }
    }
    executeTurnBody(controller, envelope) {
        // Publish this LANE's view of the turn onto the seat. Two of the executor's
        // inputs are found by seat lookup (from the aiPlayer, with no controller in
        // scope) and so can only be read off the seat -- but the values belong to the
        // request being run, and with two lanes the seat holds whichever built state
        // last. Republishing here is what keeps a rejection judged against the state
        // the model was actually shown. A no-op at one lane: same object twice.
        const seat = controller.seat || controller;
        if (controller._sentIdle !== undefined) seat._sentIdle = controller._sentIdle;
        seat._idleTaken = 0;
        seat._pulledThisTurn = {};
        if (controller._shownWorkers) seat._shownWorkers = controller._shownWorkers;
        seat._shownWorkerPools = controller._shownWorkerPools;
        // What THIS reply has already done, so the duplicate check can tell a board that
        // changed under the seat from a seat that changed it itself. A reply may carry
        // three commands: "build barracks, build barracks" is a deliberate pair, and the
        // second must not be read as blind just because the first moved the count. Same
        // line the idle pool already draws between assignIdleRaced and assignIdleTaken.
        controller._builtThisTurn = {};
        controller._startedResearchThisTurn = false;
        controller._startedAgeThisTurn = false;

        const cmds = this.normalizeCommands(envelope);
        if (!cmds.length) {
            // executeAction returns immediately when there is no "action", so a
            // plan-only envelope would lose its objective there. Taken here instead.
            if (envelope && (envelope.objective !== undefined || envelope.plan !== undefined)) {
                if (typeof envelope.objective === 'string' && envelope.objective.trim()) {
                    controller.seat.objective = envelope.objective.trim();
                }
                if (Array.isArray(envelope.plan) && envelope.plan.length) {
                    controller.seat.plan = envelope.plan.slice(0, OpenAIAIManager.PLAN_MAX_STEPS);
                }
                this.registerPlanUpdate(controller); return;
            }
            this.executeAction(controller, envelope); return;
        }
        if (cmds.length === 1) {
            // Nothing to combine: leave the single-command path byte-for-byte as it was,
            // including its transcript stamp, its feedback wording and its own counting.
            this.executeAction(controller, cmds[0]);
            return;
        }
        // Counted once for the whole turn, before _batch is set — executeAction skips
        // its own count while a batch is running, so this is the only increment.
        if (controller.stats) controller.stats.turnsExecuted++;
        controller._batch = { results: [] };
        this._namedInReply = OpenAIAIManager.unitsNamedIn(cmds);   // for the builder pick (b1454)
        try {
            for (const c of cmds) {
                if (this._stopped || controller.defeated) break;
                if (!c || typeof c.action !== 'string' || !c.action.trim()) {
                    this.logExecutionFailure(controller, 'malformed_action', 'No valid command name in this reply.');
                    // Counted, not skipped in silence. A malformed entry is a real
                    // mistake and the only way the model learns is being told which one.
                    if (controller.stats) controller.stats.invalidActions++;
                    this.noteOutcome(controller, { action: null, code: c && c._unparsed ? 'unparsedCall' : 'notACommand', verdict: 'invalid' });
                    controller._batch.results.push(c && c._unparsed
                        ? '[ERROR] One of your calls could not be parsed, so that action was skipped — the others ran. Send complete arguments per call.'
                        : '[ERROR] Not a command object: an action needs an "action" name as a string.');
                    continue;
                }
                try { this.executeAction(controller, c); }
                catch (err) {
                    console.error('[OpenAIAI] Command failed for ' + controller.id + ':', err);
                    this.logExecutionFailure(controller, 'tool_call_failed', 'That command could not be carried out.');
                    // The command threw inside the harness; whatever executeAction noted
                    // for it before failing is replaced by the fault itself.
                    if (controller._turnOutcomes && controller._turnOutcomes.length === controller._batch.results.length + 1) controller._turnOutcomes.pop();
                    this.noteOutcome(controller, { action: c.action, code: 'executionFailed', verdict: 'harnessFault' });
                    controller._batch.results.push('[ERROR] That command could not be carried out.');
                }
            }
        } finally {
            for (let i = cmds.length; i < envelope.commands.length; i++) {
                controller._batch.results.push(this.rejectExcessCommand(controller, i));
                const extra = envelope.commands[i];
                this.noteOutcome(controller, { action: (extra && typeof extra.action === 'string') ? extra.action : null,
                                               code: 'commandLimit', verdict: 'avoidable' });
            }
            const results = controller._batch.results;
            controller._batch = null;
            this._namedInReply = null;
            // Numbered, so the model can tell WHICH of its commands failed. An
            // unlabelled list of three answers is a puzzle, not feedback — and the
            // position is the whole point when the second failed because the first
            // spent the resource.
            const combined = results.map((r, i) =>
                'Command ' + (i + 1) + '/' + results.length + ': ' + r).join('\n');
            controller.seat.lastActionResult = combined;
            if (controller.turnLog && controller.turnLog.length) {
                const lastTurn = this.logTurnFor(controller);
                if (lastTurn && lastTurn.outcome == null) lastTurn.outcome = combined;
            }
            const outcomes = this.takeOutcomes(controller);   // drained every turn, recorder or not
            try {
                if (this.transcripts) this.transcripts.noteResult(
                    controller.aiPlayer && controller.aiPlayer.id, combined, controller.laneNo, outcomes);
            } catch (e) { /* recording must never break a turn */ }
        }
    }

    // Share the limit verdict with the platform server; never dispatch excess calls.
    rejectExcessCommand(controller, index) {
        const error = 'Command ' + (index + 1) + ' was not executed: maximum '
            + OpenAIAIManager.MAX_COMMANDS_PER_TURN + ' game commands per turn. Only the first '
            + OpenAIAIManager.MAX_COMMANDS_PER_TURN + ' were considered; a plan uses no command slot.';
        this.logExecutionFailure(controller, 'command_limit', error);
        if (controller.stats) {
            const st = controller.stats;
            st.actionsAttempted = (st.actionsAttempted || 0) + 1;
            st.actionsRejected = (st.actionsRejected || 0) + 1;
        }
        return '[ERROR] ' + error;
    }

    // What did this reply actually order? Returns [] when the reply carries no command
    // list at all, which means the caller should treat it as the single-action shape.
    normalizeCommands(envelope) {
        if (!envelope || typeof envelope !== 'object') return [];
        const raw = envelope.commands;
        if (!Array.isArray(raw) || !raw.length) return [];
        const out = raw.slice(0, OpenAIAIManager.MAX_COMMANDS_PER_TURN);
        // objective and plan are properties of the TURN, not of any one command, and
        // they are absorbed inside executeAction. Carried onto the first command so a
        // batched reply keeps its standing goal — without this the feature would go
        // silently dead for exactly the models that used the new shape.
        const first = out[0];
        if (first && typeof first === 'object') {
            const carried = Object.assign({}, first);
            if (envelope.objective !== undefined && carried.objective === undefined) carried.objective = envelope.objective;
            if (envelope.plan !== undefined && carried.plan === undefined) carried.plan = envelope.plan;
            out[0] = carried;
        }
        return out;
    }
    // What a rejected purchase is short of, counted against the stock as it stands NOW:
    // after this turn's earlier commands have paid. A model spending one budget twice
    // in one turn (a temple, then a tech, from the same stone and gold) read only
    // "Cannot afford" and tried the tech again next turn, and the turn after; the
    // state it had planned from still showed enough.
    shortfall(ai, cost) {
        const r = ai && ai.resources;
        if (!r || !cost) return '';
        const short = ['food', 'wood', 'stone', 'gold']
            .filter(k => (cost[k] || 0) > (r[k] || 0))
            .map(k => `${Math.ceil((cost[k] || 0) - (r[k] || 0))} ${k}`);
        if (!short.length) return '';
        const have = ['food', 'wood', 'stone', 'gold'].filter(k => cost[k]).map(k => `${Math.floor(r[k] || 0)} ${k}`);
        return ` - short of ${short.join(', ')} (you have ${have.join(', ')} after this turn's earlier commands)`;
    }

    // The names a model may put a position under that are not ours: refused with the right
    // names rather than ignored. Only for actions that take targetX/targetZ, and only when
    // neither is given -- a stray "x" beside a real targetX changes nothing.
    static misnamedCoordinates(action, params) {
        if (!params || typeof params !== 'object') return null;
        const def = (OpenAIAIManager.ACTIONS || []).find(a => a.name === action);
        if (!def || !def.params || !('targetX' in def.params)) return null;
        if (OpenAIAIManager.given(params.targetX) || OpenAIAIManager.given(params.targetZ)) return null;
        const wrong = ['x', 'y', 'z', 'X', 'Y', 'Z', 'posX', 'posY', 'posZ', 'targetY', 'target_x', 'target_z',
            'position', 'pos', 'coords', 'coordinates', 'location', 'point', 'target'].filter(k => k in params && k !== 'target' || (k === 'target' && params.target && typeof params.target === 'object'));
        if (!wrong.length) return null;
        const sent = wrong.map(k => `"${k}"`).join(' and ');
        // Coded where it is answered (executeAction: log.out.misnamedCoords).
        const msg = `[ERROR] ${action} takes a position as "targetX" and "targetZ" (the map's x and z); you sent ${sent}, which ${wrong.length === 1 ? 'is not one of its parameters' : 'are not its parameters'}. Nothing was done. Send "targetX" and "targetZ"`
            + (action === 'build_structure' ? ', or leave out every coordinate to build near your Town Center.' : '.');
        return msg;
    }

    executeAction(controller, actionData, validationError = null) {
        const ai = controller.aiPlayer;
        const game = this.game;

        // Counted here rather than in executeTurn so the single-action path — which
        // reaches executeAction directly — is in the denominator too.
        if (controller.stats && !controller._batch) controller.stats.turnsExecuted++;
        if (!actionData || !actionData.action) {
            console.warn(`[OpenAIAI] No action data for ${ai.id}`);
            controller.seat.lastActionResult = `[ERROR] No valid action data received.`;
            this.logExecutionFailure(controller, 'malformed_action', 'No valid action data received.');
            return;
        }

        const { action, params } = actionData;
        const civ = getCivilization(ai.civilization);
        const civName = civ?.name || ai.civilization;
        const colorHex = '#' + (civ?.color || 0xffffff).toString(16).padStart(6, '0');
        console.log(`[OpenAIAI] ${ai.id} (${ai.civilization}) executing: ${action}`, params?.reason || '');
        
        // Track action result for feedback
        let actionResult = null;

        // Log the decision (kept as a reference so we can flag it if it fails)
        const logEntry = {
            timestamp: Date.now(),
            playerId: ai.id,
            civName: civName,
            color: colorHex,
            // The move that ordered this, and what it cost to get. A batched reply
            // writes several entries carrying the same pair, which is the point: it
            // shows at a glance that three commands came out of one inference.
            move: controller._moveNo,
            latencyMs: controller._moveMs,
            action: action,
            reason: OpenAIAIManager.clipRawToolMarkup(params?.reason || ''),
            params: params || {},
            failed: false,
            error: null
        };
        // The log renders this entry's outcome body in the MODEL's language; record
        // which language, and clear any structured outcome from the previous action.
        logEntry.lang = (controller && controller.model && controller.model.language) || 'en';
        this._pendingOutcome = null;
        this.commitDecision(logEntry);
        // Trim log
        if (this.decisionLog.length > this.maxLogEntries) {
            this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        }

        // Persist the model's standing objective/plan if it set one this turn. These
        // live on the controller and are replayed at the TOP of every prompt, so a
        // multi-step intent (and its surviving sub-goals) outlasts the move history.
        // Wholesale-replace semantics: the model rewrites them when they change.
        //
        // Read from BOTH placements. The prompt called these "params" while its Format
        // line showed only action/params — so models put them beside "action", which is
        // the more natural JSON shape and what every reply in testing did. Reading
        // params.* alone discarded them in silence: no error, no log, the objective
        // simply never existed. This feature had never once fired for those models.
        const src = actionData || {};
        const objRaw = (params && params.objective !== undefined) ? params.objective : src.objective;
        const planRaw = (params && params.plan !== undefined) ? params.plan : src.plan;
        if (typeof objRaw === 'string' && objRaw.trim()) {
            controller.seat.objective = objRaw.trim().slice(0, 300);
        }
        // A plan sent as one string is kept as a single step rather than dropped. Its
        // intent is unambiguous; splitting "[1] a, [2] b" into steps would be the
        // harness inventing structure the model did not commit to.
        const planArr = Array.isArray(planRaw) ? planRaw
            : (typeof planRaw === 'string' && planRaw.trim()) ? [planRaw] : null;
        if (planArr) {
            controller.seat.plan = planArr
                .filter(s => typeof s === 'string' && s.trim())
                .slice(0, OpenAIAIManager.PLAN_MAX_STEPS)
                .map(s => s.trim().slice(0, 120));
        }

        // Behavior metrics: count the attempted action
        if (controller.stats) {
            const st = controller.stats;
            st.actionsAttempted++;
            // Key by a STRING always. An object here was used as a key directly, so a
            // model that sent {"action":{"type":"assign_workers",...}} put a chip
            // reading "[object Object]" in the results next to the real actions — a
            // shape error wearing the costume of an action the game has.
            st.actionCounts[typeof action === 'string' ? action : '(malformed)'] =
                (st.actionCounts[typeof action === 'string' ? action : '(malformed)'] || 0) + 1;
            // Counted as ATTEMPTED, matching actionCounts — the eco/military split is
            // about what the model chose to do, not whether it could afford it.
            if (action === 'train_unit' && String(params && params.unitType).toLowerCase() === 'worker') {
                st.workersTrained++;
            }
            if (params && typeof params.reason === 'string' && params.reason.trim()) st.reasonsGiven++;
        }

        // A position sent under another name ("x"/"z", "position", ...). It was ignored, and
        // build_structure then placed the building somewhere of its own choosing: in
        // asp67's match of 27 October (00:30) Sonnet 5.5 sent {"x": "150", "z": "-348"} 23
        // times, got a Town Center at (187, -438) and an OK, and so never learned the
        // names -- until, with no Town Center left to place beside, it was told only "No
        // Town Center found for placement reference" and concluded it could not rebuild.
        const coordError = OpenAIAIManager.misnamedCoordinates(action, params);

        // Broken tool-call markup in the arguments: not run and not repaired (the harness
        // does not play for the model) -- told, so it sends the commands again. Checked
        // before the argument checks, so WAR and the Platform answer it the same way.
        const prevActive = this._activeController;
        this._activeController = controller;
        try {
        if (OpenAIAIManager.hasRawToolMarkup(params)) {
            this.outcome('log.out.rawToolMarkup', {});
            actionResult = `[ERROR] ${action}: its arguments contain raw tool-call markup (<tool_call>, <arg_key>, <arg_value>), so this call was cut apart: nothing written inside it was run, including any command after the break. Send each command as its own tool call with plain JSON arguments.`;
        }
        else if (validationError) actionResult = `[ERROR] ${action}: ${validationError}`;
        else if (coordError) { this.outcome('log.out.misnamedCoords', { action }); actionResult = coordError; }
        else switch (action) {
            case 'train_unit':
                if (params?.unitType) {
                    actionResult = this.executeTrainUnit(ai, game, params.unitType, params || {});
                } else {
                    // Coded (b1142), as attack/move were: asp67's match of 1 Nov had a train_unit sent
                    // with no arguments, and the Bench counted it as uncoded.
                    this.outcome('log.out.missingParam', { action: 'train_unit', param: 'unitType' });
                    actionResult = `[ERROR] train_unit requires "unitType" parameter.`;
                }
                break;

            case 'research_tech':
                if (params?.techId) {
                    actionResult = this.executeResearchTech(ai, game, params.techId, controller);
                } else {
                    this.outcome('log.out.missingParam', { action: 'research_tech', param: 'techId' });
                    actionResult = `[ERROR] research_tech requires "techId" parameter.`;
                }
                break;

            case 'upgrade_age':
                actionResult = this.executeUpgradeAge(ai, game, controller);
                break;

            case 'build_structure':
                if (params?.buildingType) {
                    actionResult = this.executeBuildStructure(ai, game, params.buildingType, params?.targetX, params?.targetZ, controller);
                } else {
                    this.outcome('log.out.missingParam', { action: 'build_structure', param: 'buildingType' });
                    actionResult = `[ERROR] build_structure requires "buildingType" parameter.`;
                }
                break;

            case 'move_units':
                // Coordinates win; a tile is the fallback when none are given. Models
                // reached for "tile" here on their own, carrying explore's vocabulary
                // over to a scout-mode march, and were refused for the shape.
                if (params?.targetX !== undefined && params?.targetZ !== undefined) {
                    actionResult = this.executeMoveUnits(ai, game, params.units, params.targetX, params.targetZ, params.unitIds, params.matchSpeed, params.formation, params.mode, params.targets);
                } else if (OpenAIAIManager.given(params?.tile)) {
                    const T = game.EXPLORE_TILES || 7, lastCol = String.fromCharCode(64 + T);
                    const at = this.tileCentre(game, params.tile);
                    actionResult = at
                        ? this.executeMoveUnits(ai, game, params.units, at.x, at.z, params.unitIds, params.matchSpeed, params.formation, params.mode, params.targets)
                        : `[ERROR] "${params.tile}" is not a map tile. Use a COLUMN LETTER then a ROW NUMBER: A-${lastCol} and 1-${T}, e.g. "C5", or give "targetX" and "targetZ".`;
                    if (at && !/^\[ERROR\]/.test(actionResult)) actionResult += ` (center of tile ${String(params.tile).trim().toUpperCase()})`;
                } else {
                    // Coded (b1080): it was one of the harness's uncoded refusals, so the Bench
                    // could not tell it from a harness fault. Seen 7 Oct: a model wrote its
                    // coordinates into the reason and sent none.
                    this.outcome('log.out.moveNeedsCoords', {});
                    actionResult = `[ERROR] move_units requires "targetX" and "targetZ" parameters, or a "tile" label from map.exploration.`;
                }
                break;

            case 'attack_target':
                if (params?.targetId) {
                    actionResult = this.executeAttackTarget(ai, game, params.targetId, params.units, params.unitIds, params.matchSpeed, params.formation);
                } else if (params?.targetX !== undefined && params?.targetZ !== undefined) {
                    actionResult = this.executeAttackPosition(ai, game, params.targetX, params.targetZ, params.units, params.unitIds, params.matchSpeed, params.formation);
                } else {
                    // Coded (b1051): it counted as uncoded in the Bench.
                    this.outcome('log.out.attackNeedsCoords', {});
                    actionResult = `[ERROR] attack_target requires "targetId" or ("targetX" and "targetZ") parameters.`;
                }
                break;

            case 'assign_workers':
                actionResult = this.executeAssignWorkers(ai, game, params || {});
                break;

            case 'repair_building':
                actionResult = this.executeRepairBuilding(ai, game, params || {});
                break;

            case 'explore':
                actionResult = this.executeExplore(ai, game, params || {});
                break;

            case 'delete_unit':
                actionResult = this.executeDeleteUnit(ai, game, params || {});
                break;

            case 'destroy_building':
                if (params?.buildingType) {
                    actionResult = this.executeDestroyBuilding(ai, game, params.buildingType, params?.targetX, params?.targetZ);
                } else {
                    this.outcome('log.out.missingParam', { action: 'destroy_building', param: 'buildingType' });
                    actionResult = `[ERROR] destroy_building requires "buildingType" parameter.`;
                }
                break;

            case 'wait':
                actionResult = `OK - Waited this turn.`;
                break;

            default: {
                // The commonest miss by far: the model copies the action list's
                // notation into the JSON — "wait()" rather than "wait". The name is
                // right and only the punctuation is wrong, so say exactly that
                // instead of a flat "unknown", which reads as "that action does not
                // exist" and sends a model hunting for a different one.
                // An object here means the reply was wrapped one level too deep — the
                // whole action put in "action", or a bare params bag. "[object Object]"
                // told the model none of that and sent it looking for a different action
                // name, which was never the problem.
                if (action && typeof action === 'object') {
                    const inner = !Array.isArray(action) && typeof action.action === 'string' ? action.action : null;
                    const type = !Array.isArray(action) && typeof action.type === 'string' ? action.type : null;
                    actionResult = `[ERROR] "action" must be the action NAME as a string, not ${Array.isArray(action) ? 'an array' : 'an object'}. `
                        + (inner ? `You nested the whole reply inside it — send {"action":"${inner}","params":{...}} at the top level. `
                           : type ? `You sent {"type":"${type}",...} — the key is "action", and its parameters go in "params". `
                           : `Send {"action":"<name>","params":{...}}. `)
                        + `Received: ${JSON.stringify(action).slice(0, 120)}`;
                    break;
                }
                const bare = String(action).replace(/\s*\(.*\)\s*$/, '').trim();
                const KNOWN = ['train_unit', 'research_tech', 'upgrade_age',
                    'build_structure', 'assign_workers',
                    'repair_building', 'explore', 'move_units', 'attack_target',
                    'delete_unit', 'destroy_building', 'wait'];
                actionResult = (bare !== action && KNOWN.includes(bare))
                    ? `[ERROR] Unknown action "${action}". You meant "${bare}" — the "action" value is the bare name with NO brackets or parameter list. Send {"action":"${bare}","params":{...}} and put the parameters in "params".`
                    : `[ERROR] Unknown action: ${action}. Valid actions: ${KNOWN.join(', ')}.`;
                break;
            }
        }

        // Safety net: EVERY action must yield a feedback string so the model always
        // learns the outcome and can't silently repeat a no-op. If a handler ever
        // returns nothing, synthesize a result instead of dropping it (which would
        // leave the model with no idea its command did anything).
        if (actionResult == null || actionResult === '') {
            actionResult = `[ERROR] Action "${action}" produced no result.`;
        }

        // Behavior metrics + flag the log entry if the action was rejected.
        // _pendingOutcome is cleared at the top of this method and not consumed until
        // below, so the code read here always belongs to THIS action.
        if (actionResult) {
            const rejected = actionResult.startsWith('[ERROR]');
            const code = String((this._pendingOutcome && this._pendingOutcome.code) || '')
                .replace(/^log\.out\./, '');
            let verdict = OpenAIAIManager.verdictFor(actionResult, code);
            let stale = false;
            const snap = controller._shownState || (controller.seat && controller.seat._shownState) || null;
            const prior = controller._turnPriorCmds || (controller._turnPriorCmds = []);
            if (verdict === 'avoidable' && snap) {
                const reqBld = (code === 'unitBuildingNotBuilt' || code === 'buildingUnderConstr') && params && params.unitType
                    ? this.requiredBuildingForUnit(params.unitType, ai && ai.civilization) : null;
                if (OpenAIAIManager.isStaleAgainstSnapshot(snap, action, params || {}, code, prior, actionResult, reqBld)) {
                    verdict = 'contended';
                    stale = true;
                    actionResult += OpenAIAIManager.lostSinceShown(snap, ai, params || {}, code, prior, reqBld);
                }
            } else if (verdict === 'contended' && code === 'orderedUnitsGone' && snap
                && params && Array.isArray(params.unitIds) && params.unitIds.length
                && !OpenAIAIManager.hasAnyShownFriendlyHandle(snap, params.unitIds)) {
                verdict = 'avoidable';
            }
            prior.push({ action, params: params || {}, ok: verdict === 'ok' });
            if (controller.stats) {
                const st = controller.stats;
                if (verdict === 'invalid') st.invalidActions++;
                else if (verdict === 'contended') st.actionsContended++;
                else if (verdict === 'avoidable') st.actionsRejected++;
                else st.actionsSucceeded++;
            }
            this.noteOutcome(controller, stale ? { action, code: code || null, verdict, stale: true } : { action, code: code || null, verdict });
            if (rejected) {
                logEntry.failed = true;
                logEntry.error = actionResult.replace(/^\[ERROR\]\s*/, '');
            }
        }
        } finally {
            this._activeController = prevActive;
        }

        // Store a COMPACT, human-readable record of this decision for the feedback
        // loop: the action, the model's own stated reason, and the outcome. One
        // short sentence per move keeps a long history affordable
        // while preserving the "why" across a multi-step plan.
        if (actionResult) {
            logEntry.result = actionResult; // so the spectator log can show the outcome
            // Attach the structured outcome a covered handler recorded, for the log's
            // model-language rendering (the English `result`/`error` remain the fallback).
            if (this._pendingOutcome) {
                logEntry.outcomeCode = this._pendingOutcome.code;
                logEntry.outcomeParams = this._pendingOutcome.params;
                this._pendingOutcome = null;
            }
            controller.conversationHistory.push({
                action: action,
                reason: (params && params.reason) ? String(params.reason) : '',
                result: actionResult,
                failed: !!logEntry.failed
            });
            // Retain a deep history (bounded for memory). How MUCH of it is actually
            // sent each turn is decided at request time by the model's context budget
            // (buildMoveHistoryText), not by this cap.
            if (controller.conversationHistory.length > this.maxHistoryEntries) {
                // .seat, for the same reason as turnLog's trim. This runs as the LANE
                // (flushRound executes the move as whichever lane answered), and an
                // assignment there would put a private copy on that lane while its
                // sibling kept the seat's -- one shared history becoming two, silently,
                // at whatever moment the 400th action happens to be recorded.
                controller.seat.conversationHistory = controller.conversationHistory.slice(-this.maxHistoryEntries);
            }
            controller.seat.lastActionResult = actionResult;
            // One command of several: executeTurn owns the turn-level bookkeeping and
            // stamps the combined answer once at the end. noteResult SEALS the turn, so
            // a second call here would find nothing open and commands 2 and 3 would
            // vanish from the transcript without a word.
            if (controller._batch) { controller._batch.results.push(actionResult); return; }
            // Attach this outcome to the matching rolling-history turn (Option C) so the
            // multi-turn replay shows the result of each past decision, not just the
            // decision — otherwise the model can't tell a command keeps being rejected.
            if (controller.turnLog && controller.turnLog.length) {
                const lastTurn = this.logTurnFor(controller);
                if (lastTurn && lastTurn.outcome == null) lastTurn.outcome = actionResult;
            }
            // Same for the transcript: the harness's answer is the other half of the
            // exchange, and it arrives after the reply was recorded.
            const outcomes = this.takeOutcomes(controller);   // drained every turn, recorder or not
            try {
                if (this.transcripts) this.transcripts.noteResult(
                    controller.aiPlayer && controller.aiPlayer.id, actionResult, controller.laneNo, outcomes);
            } catch (e) { /* recording must never break a turn */ }
        }
    }


    // ----------------------------------------------------------------
    // 12b. The last word
    // ----------------------------------------------------------------
    // One closing question per seat, asked once: when it is knocked out, or when the
    // match ends for whoever is still standing. Its answer is recorded and nothing else
    // — it is never parsed, never executed, and never scored.
    //
    // Not scored is the whole point, and it cuts both ways. A model that writes a
    // paragraph of reflection must not be charged for the tokens in its format fidelity,
    // and a model that answers a farewell with one more attack order must not be charged
    // for an action that could never have run. Both are worth reading; only one of them
    // is a sentence. So this path touches controller.stats nowhere at all.
    //
    // Deliberately NOT announced in the system prompt. A model meeting this question
    // cold tells you more than one that has been told to expect it — and it keeps the
    // prompt, and its version, exactly where they were.
    // What this seat lived through, for the closing question only.
    //
    // A defeated player is handed a snapshot of its own wreckage and nothing else, and
    // models read that as never having started. In one match three of four wrote
    // exactly that -- one of them while it had commanded a 59-unit army twenty minutes
    // earlier, and another while six of its buildings were still standing. The state is
    // honest; it is just the last frame of a film nobody was shown.
    //
    // Its OWN history only. Naming what the rivals had would be omniscience it never
    // scouted, and a post-mortem written from what a player actually knew is worth more
    // than one written from our records -- "I was fighting partially blind" is a real
    // observation, and it only appears if the model is reasoning from its own view.
    //
    // Nothing here is scored: the closing word carries no weight in any metric.
    matchHistoryText(controller, ai) {
        const tl = this.game && this.game._timeline;
        const mmss = v => Math.floor(v / 60) + ':' + String(Math.max(0, Math.round(v % 60))).padStart(2, '0');
        // Models quote our wording back verbatim, so '1 buildings' would end up in a
        // published post-mortem.
        const pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
        const pk = controller && controller._peak;
        const lines = [];
        if (pk && (pk.buildings || pk.units)) {
            lines.push(`- Peak: ${pl(pk.buildings, 'building')}, ${pl(pk.units, 'unit')}, ${pl(pk.workers, 'worker')}`
                + (pk.pop ? `, population ${pk.pop}/${pk.maxPop || '?'}` : '')
                + ` \u2014 around ${mmss(pk.at || 0)}.`);
        }
        lines.push(`- At the end: ${pl((ai.buildings || []).length, 'building')}, ${pl((ai.units || []).length, 'unit')}.`);
        if (tl) {
            const ages = (tl.ages || []).filter(e => e.id === ai.id);
            lines.push(ages.length
                ? `- Ages reached: ${ages.map(e => `${e.age} at ${mmss(e.t)}`).join(', ')}.`
                : `- Ages reached: none \u2014 you finished in the ${ai.age} age you started in.`);
            const won = (tl.wonders || []).filter(e => e.id === ai.id);
            if (won.length) lines.push(`- Your Wonder: ${won.map(e => `${e.event} at ${mmss(e.t)}`).join(', ')}.`);
            const dry = (tl.exhausted || []).filter(e => e.id === ai.id);
            if (dry.length) lines.push(`- Your discovered nodes ran out: ${dry.map(e => `${e.type} at ${mmss(e.t)}`).join(', ')}.`);
        }
        if (!lines.length) return '';
        return 'YOUR MATCH IN NUMBERS \u2014 you lived through this; the state above is only the final moment.\n'
            + lines.join('\n');
    }

    // How the match was decided, for the closing message (b1450). It said only who won: a
    // seat eliminated while a rival's Wonder was counting down wrote that the Wonder had won.
    howItEnded(extra) {
        const { reason, won, winner } = extra || {};
        if (reason === 'wonder') return won ? ' Your Wonder stood for the required time.'
            : ` ${winner || 'The winner'} held a Wonder for the required time.`;
        if (reason === 'last_standing') return won ? ' Every rival has been eliminated.'
            : ' You were eliminated: you had no unit that can fight and no way left to get one.';
        if (reason === 'mutual_destruction') return ' Nobody was left standing.';
        if (reason === 'manual') return ' The match was stopped before anyone had met a win condition; the highest power score decided it.';
        return '';
    }

    async askFinalWord(controller, kind, extra) {
        if (!controller || controller._finalWordAsked) return null;
        controller._finalWordAsked = true;
        const model = controller.model, ai = controller.aiPlayer;
        if (!model || !ai || !model.endpoint) return null;

        // The board it is looking at as it answers. A bare "you lost" invites a bare
        // reply; the state it lost ON is what makes the answer worth keeping.
        //
        // Kept as the OBJECT as well as the rendered text. The model has always been
        // shown this -- it is why a closing statement can quote its own final food pile
        // to the last digit -- but it was rendered, sent and dropped, so the transcript
        // ended at the last MOVE and the analyzer's final frame was a board minutes
        // short of the ending it is captioned with. Recording it costs one state per
        // seat, once, and makes the last frame the actual last frame.
        let stateText = '', stateJson = null;
        try {
            stateJson = this.buildGameStateJSON(controller);
            stateText = this.buildCompactState(stateJson) || '';
        }
        catch (e) { /* a closing question is not worth failing over */ }

        // The civ ID, not getCivilization().name: that name is the German source string
        // ("Ägypter"), while ai.civilization is exactly what the model has been reading
        // in you.civilization all match. Model-facing text uses the identifier the model
        // holds — the same reason ownerName answers with the seat id.
        const seriesOpts = (extra && extra.seriesOpts)
            || (this.game && typeof this.game.seriesNextOpts === 'function' ? this.game.seriesNextOpts() : null);
        const cont = !!(seriesOpts && seriesOpts.seriesContinues);
        const ser = cont && seriesOpts.series ? seriesOpts.series : null;
        const roundTag = ser ? `MATCH ${ser.round} OF ${ser.total}` : 'THIS MATCH';
        const nextTag = ser ? `Match ${ser.nextRound || (ser.round + 1)} of ${ser.total}` : 'the next match';
        const who = ai.civilization;
        const head = (kind === 'defeated')
            ? `${cont ? roundTag : 'THE MATCH'} IS OVER FOR YOU. You have been defeated as ${who}: nothing you have left can fight, build, or train a unit that could.`
            : `${cont ? roundTag : 'THE MATCH'} HAS ENDED. ${extra && extra.won ? `You WON as ${who}.` : `You did not win.${extra && extra.winner ? ` ${extra.winner} took it.` : ''}`}${this.howItEnded(extra)}`;
        // The series words are for a seat a harness plays (b1274): final_word and
        // wait_for_turn are the hub's tools, and its harness stays joined for the next
        // match. A model behind an endpoint has neither, and its next match is a new
        // conversation: it reads which match ended, and the closing words of any match.
        const viaHub = cont && OpenAIAIManager.resolveProvider(model) === 'mcp';
        // Told before it answers: what it writes reaches it in its next match (b1590).
        const carries = cont && !viaHub ? this.carrySeries(model) : null;
        const ahead = carries && carries.schedule && carries.schedule[carries.round];
        const sameMap = !ahead || (ahead.mapSeed === this.game.mapSeed && (ahead.difficulty || this.game.difficulty) === this.game.difficulty);
        const ask = viaHub
            ? [head,
                `DO NOT STOP PLAYING: ${nextTag} of this series starts next (with a rotated spawn seat and civilization).`,
                `No game command from this message will execute for ${roundTag.toLowerCase()}.`,
                `Briefly share your thoughts on ${roundTag.toLowerCase()} via final_word — what worked, what beat you, what you will adjust — and then immediately call wait_for_turn to play ${nextTag}.`].join(' ')
            : [head,
                // A harness may still be handed something after it (an evaluation), and one
                // told "the final message" took its job as done there (b1449, asp67).
                carries ? 'This is the final message you will receive in this match; it is closing and NOTHING you reply will be executed. '
                    + `${nextTag} of this series follows, ${sameMap ? 'on the same map' : 'on a different map'}, with starting positions and civilizations dealt anew. `
                    + 'It will be a new conversation, in which you remember nothing of this one. What you write now will be shown to you there, word for word '
                    + `(up to ${OpenAIAIManager.CARRY_MAX_CHARS} characters), and it is all that will reach you.` :
                (OpenAIAIManager.resolveProvider(model) === 'mcp' ? 'The' : 'This is the final message you will receive; the')
                    + ' game is closing and NOTHING you reply will be executed.',
                'No action is expected and none will be carried out. There is nothing to play for and nothing to score.',
                'If you have anything to say about how this went — what you were trying to do, what beat you, what you would',
                'do differently — say it now, in your own words. Answer however you like.'].join(' ');
        const history = this.matchHistoryText(controller, ai);
        // The same context as a turn (b1035): its objective and plan and the rolling
        // history of its own turns, sized to its budget, then the final state, the
        // numbers and the question. Only what this seat saw and did, as every turn.
        // The single message stays as the fallback, for a state that could not be built.
        let req, provider, turns;
        try {
            if (!stateJson) throw new Error('no final state');
            const built = this.buildTurnRequest(controller, stateJson, { closing: { history, ask }, reqOpts: this.requestOptions(model) });
            req = built.request; provider = built.provider; turns = built.turns;
        } catch (e) {
            provider = OpenAIAIManager.resolveProvider(model);
            turns = [{ role: 'user', content: (stateText ? stateText + '\n\n' : '') + (history ? history + '\n\n' : '') + ask }];
            req = OpenAIAIManager.buildChatRequest(provider, model.endpoint, model.model || 'default', this.buildSystemPrompt(ai), turns, this.requestOptions(model));
        }
        const auth = model.auth || (model.apiKey ? { type: 'bearer', key: model.apiKey } : { type: 'none' });
        let headers;
        try { headers = await OpenAIAIManager.buildAuthHeaders(auth, provider, model.endpoint); }
        catch (e) { headers = { 'Content-Type': 'application/json' }; }

        // Its OWN abort handle, NOT controller._abort. endArena calls stop() immediately,
        // which aborts whatever handle each controller holds — hanging this on the same
        // one would have it cancel itself at exactly the moment it is asked.
        const abort = new AbortController();
        // Reachable from outside, so the wait can be abandoned. The handle was private
        // and the only way out was the timeout, which is the right bound for an ending
        // somebody wanted and far too long for one they are escaping.
        (this._finalWordAborts || (this._finalWordAborts = [])).push(abort);
        const timer = setTimeout(() => abort.abort(), this.finalWordTimeoutMs());
        const t0 = Date.now();
        let text = '', said = '', tokens = null, error = null;
        try {
            // An MCP seat (docs/MCP-ARENA.md): the same closing message goes to its harness,
            // which answers with its final_word tool, within the same time limit.
            const expectSurvey = !cont && this.postMatchSurveyActive();
            if (OpenAIAIManager.resolveProvider(model) === 'mcp') {
                const last = turns && turns.length ? turns[turns.length - 1] : null;
                const msg = last && typeof last.content === 'string' ? last.content : JSON.stringify(last ? last.content : '');
                text = String(await this.mcpLink(model.endpoint).finalWord(model.mcpToken, msg, abort.signal, Object.assign({}, seriesOpts || {}, { expectSurvey })) || '').trim();
                if (!text) error = abort.signal.aborted ? 'no answer within ' + Math.round(this.finalWordTimeoutMs() / 1000) + 's' : 'no final word';
            } else {
            const res = await fetch(req.url, {
                method: 'POST', headers,
                body: JSON.stringify(req.body), signal: abort.signal
            });
            if (!res.ok) {
                error = 'HTTP ' + res.status;
            } else {
                const data = await res.json();
                const bodyErr = OpenAIAIManager.providerErrorIn(data);
                if (bodyErr) error = 'provider error' + (bodyErr.code != null ? ` (${bodyErr.code})` : '') + ': ' + bodyErr.message;
                const norm = OpenAIAIManager.normalizeResponse(provider, data);
                said = String((norm && norm.content) || '').trim();
                text = said || String((norm && norm.reasoning) || '').trim();
                // An empty closing statement on file says why, not just null.
                if (!text && !error) error = 'an empty answer' + (norm && norm.finish_reason ? ` (finish_reason ${norm.finish_reason})` : '');
                // extractUsage, not norm.usage: field names differ per provider and that
                // static is where the mapping already lives (input_tokens, promptTokenCount,
                // prompt_tokens...). Reading norm.usage recorded null for every provider.
                tokens = OpenAIAIManager.extractUsage(provider, data) || null;
            }
            }
        } catch (e) {
            error = (e && e.name === 'AbortError') ? 'no answer within '
                + Math.round(this.finalWordTimeoutMs() / 1000) + 's' : String(e && e.message || e);
        } finally {
            clearTimeout(timer);
        }

        const kept = !!carries && !error && this.keepFinalWord(controller, said, (kind === 'defeated') ? 'defeated' : ((extra && extra.won) ? 'won' : 'lost'));
        // On file as a MARKER, like a missed round: note() appends without touching the
        // turn counter, so a closing statement can never be mistaken for a move or
        // inflate the decision count. finish() writes the tail under its own key and
        // exportBlob orders header -> turns -> tail, so this lands in the right place
        // whether it arrives before or after the summary.
        try {
            if (this.transcripts) {
                this.transcripts.note(ai.id, {
                    type: 'final_word', kind, at: Date.now(),
                    latencyMs: Date.now() - t0,
                    outcome: (kind === 'defeated') ? 'defeated' : ((extra && extra.won) ? 'won' : 'lost'),
                    text: text || null, tokens: tokens || null, error: error || null,
                    // Whether its next match starts with it. Only in a series that carries them.
                    ...(carries ? { carriedOver: kept } : {}),
                    // How much of its match it was shown (b1035): the messages sent and
                    // their characters, so a thin post-mortem can be told from a thin context.
                    context: { messages: turns.length, chars: turns.reduce((n, m) => n + String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')).length, 0) },
                    // Same shape and same key as every turn's snapshot, so anything that
                    // already reads a state off a record reads this one without knowing
                    // it is the last.
                    state: stateJson || null,
                    // The seconds this board is FROM. A final_word is not a turn and
                    // carries no turn number, so without this the analyzer can only file
                    // it at the moment the request returned -- which is however long the
                    // model took to write its closing statement, not when the match ended.
                    matchSeconds: (stateJson && stateJson.clock && stateJson.clock.matchSeconds != null)
                        ? stateJson.clock.matchSeconds : null
                });
            }
        } catch (e) { /* recording must never break the ending */ }

        // Keep it for the summary. It went to the transcript and nowhere else, so the
        // only way to read a model's last word was to export the match and open the
        // analyzer -- for the one screen everybody actually looks at, at the moment they
        // are most curious about it. endArena now waits for these before showing the
        // summary, so it is on hand by the time the cards render.
        const fwOutcome = (kind === 'defeated') ? 'defeated' : ((extra && extra.won) ? 'won' : 'lost');
        controller._finalWord = {
            text: text || null,
            outcome: fwOutcome,
            error: error || null
        };
        // Snapshot the exact rolling conversation used for final_word so opt-in post-match
        // library surveys (Q1a -> Q1 -> Q2) continue seamlessly in the seat's own context.
        controller._finalWordContext = {
            systemPrompt: this.buildSystemPrompt(ai),
            turns: Array.isArray(turns) ? turns.slice() : [],
            outcome: fwOutcome,
            stateJson: stateJson || null
        };

        // If an MCP seat is eliminated mid-match on a single match (or final series round) while
        // post-match surveys are enabled, run its evaluation immediately while its harness is still open.
        if (kind === 'defeated' && !cont && OpenAIAIManager.resolveProvider(model) === 'mcp' && this.postMatchSurveyActive()) {
            const scope = (this.game && this.game.arenaSeries && this.game.arenaSeries.total > 1) ? 'series' : 'match';
            controller._seatEvalPromise = this.runSeatEvaluation(controller, { scope, outcome: 'defeated' })
                .catch(e => { console.warn('[OpenAIAI] defeated MCP seat evaluation failed', e); return null; });
        }

        if (text) {
            console.log(`[OpenAIAI] final word from ${ai.id}: ${text.slice(0, 200)}`);
            const c2 = getCivilization(ai.civilization);
            this.commitDecision({
                timestamp: Date.now(), playerId: ai.id,
                civName: (c2 && c2.name) || ai.civilization,
                color: '#' + (((c2 && c2.color) ?? 0xffffff)).toString(16).padStart(6, '0'),
                action: 'final_word', reason: text.slice(0, 400), params: {}, failed: false,
                lang: model.language
            });
            if (this.decisionLog.length > this.maxLogEntries) this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        }
        return text || null;
    }

    // Ask every seat that has not been asked yet. Returns a promise so a caller can
    // wait, but nothing has to: the recorder places a late answer correctly either way.
    // Drop every closing question still in flight. Used when a match is ended because
    // an endpoint is misbehaving: the answers are not worth waiting on precisely
    // because the thing being asked is the thing that is broken.
    cancelFinalWords() {
        const list = this._finalWordAborts || [];
        this._finalWordAborts = [];
        list.forEach(a => { try { a.abort(); } catch (e) { /* already settled */ } });
        // Release any MCP seat waiting inside submit_evaluation so harnesses exit cleanly on Skip.
        for (const c of (this.aiControllers || [])) {
            const m = c && c.model;
            if (m && OpenAIAIManager.resolveProvider(m) === 'mcp' && m.mcpToken && c._evalActive) {
                c._evalActive = false;
                try { this.mcpLink(m.endpoint).finishEvaluation(m.mcpToken, 'Post-match evaluation skipped.'); }
                catch (e) { /* hub gone */ }
            }
        }
        return list.length;
    }

    // ---- Opt-in post-match / post-series seat evaluation (Q1a -> Q1 -> Q2) ----
    postMatchSurveyActive() {
        if (typeof WarSeatSurveySpec === 'undefined') return false;
        return !!(this.game && this.game.ui && typeof this.game.ui.postMatchSurveyEnabled === 'function'
            && this.game.ui.postMatchSurveyEnabled());
    }

    _seatEvalMetaHint(prompt, { matchId, seatId, model, harness, seatMode, civ, outcome, seriesRecord, viaTool }) {
        const lines = [
            '',
            '### Exact Metadata Values for Your JSON `meta` Block (use these exact values)',
            `- \`match_id\`: \`"${matchId}"\``,
            `- \`meta.seat_id\`: \`"${seatId}"\``,
            `- \`meta.model\`: \`"${model}"\``,
            `- \`meta.harness\`: \`"${harness}"\``,
            `- \`meta.seat_mode\`: \`"${seatMode}"\``,
            `- \`meta.civilization\`: \`"${civ}"\``,
            `- \`meta.outcome\`: \`"${outcome}"\``
        ];
        if (seriesRecord) lines.push(`- \`meta.series_record\`: \`"${seriesRecord}"\``);
        lines.push(viaTool
            ? '- Submit strictly valid JSON in `response` via `submit_evaluation` (no game tool calls).'
            : '- Respond with strictly valid JSON inside a single ```json ... ``` fence (no game tool calls).');
        return prompt + '\n' + lines.join('\n');
    }

    _seriesMetaForSeat(controller, currentOutcome) {
        const ser = this.game && this.game.arenaSeries;
        if (!ser || !(ser.total > 1)) return null;
        // The participant, as recordSeriesMatch files it: by its series key, not by its name.
        // Names are not unique (equal ones are filed as "name · #2"), and seats change every
        // round. Until b1449 the winner was read from a field the ledger does not have, so
        // every earlier win was handed to the seat as a loss: a 2W-1L seat was told 1W-2L.
        const seat = controller && controller.aiPlayer ? controller.aiPlayer.seat : null;
        const setup = (this.game.arenaSpec && this.game.arenaSpec.setup) || [];
        const key = (seat != null && setup[seat] && typeof UIManager !== 'undefined') ? UIManager.seriesKeyOf(setup[seat], seat) : null;
        const name = (controller && controller.model && (controller.model.name || controller.model.model)) || '';
        const civs = [];
        let wins = 0, losses = 0, current = false;
        for (const r of (ser.matches || [])) {
            const seatRec = (r.seats || []).find(s => s && (key && s.seriesKey ? s.seriesKey === key : s.name === name));
            if (!seatRec) continue;
            if (r.round === ser.round) current = true;
            if (seatRec.civ) civs.push(seatRec.civ);
            if (seatRec.winner) wins++; else losses++;
        }
        // Include the current (just-finished) final round if not yet recorded into ser.matches
        if (!current) {
            const curCiv = controller && controller.aiPlayer && controller.aiPlayer.civilization;
            if (curCiv) civs.push(curCiv);
            if (currentOutcome === 'won') wins++; else losses++;
        }
        const seriesOutcome = wins > losses ? 'series_won' : (wins < losses ? 'series_lost' : 'series_tied');
        return {
            civList: civs.join(', ') || (controller.aiPlayer && controller.aiPlayer.civilization) || 'unknown',
            record: `${wins}W-${losses}L`,
            outcome: seriesOutcome
        };
    }

    // The seat's own conversation, shortened only where the questionnaires would not fit
    // beside it in the model's context. Until b1458 this read "contextBudget", which a seat's
    // model does not have (it is contextSize): every seat was held to 65,536 tokens, and the
    // history of a long match was cut for no reason.
    _trimTurnsForSurvey(systemPrompt, baseTurns, model, tokRatio = 1) {
        const hardMax = (model && model.maxContext >= 512) ? Number(model.maxContext) : Infinity;
        const contextBudget = Math.min(hardMax, (model && model.contextSize >= 512) ? Number(model.contextSize) : 65536);
        const maxTokens = Number(model && model.maxTokens) || 8192;
        const est = s => Math.ceil(String(s || '').length / 3 * (tokRatio || 1));
        const surveyHeadroom = Math.min(
            Math.floor(contextBudget * 0.35),
            Math.max(12000, Math.min(maxTokens, 16384) + 6000)
        );
        const target = Math.max(2500, Math.floor((contextBudget - surveyHeadroom) * 0.85) - est(systemPrompt));
        const turns = baseTurns.slice();
        const cost = list => list.reduce((n, m) => n + est(OpenAIAIManager.turnText(m)), 0);
        let total = cost(turns);
        // Whole turns go, the oldest first: up to the next message of the user's. A turn is a
        // state, the calls and their results, so taking messages in pairs left a history
        // that began with a result nobody had asked for. Mistral refuses that (HTTP 400,
        // "Unexpected role 'tool' after role 'system'"); the others read it in silence.
        // What ends the match stays.
        while (total > target) {
            const next = turns.findIndex((m, i) => i > 0 && m.role === 'user');
            if (next < 0) break;
            total -= cost(turns.splice(0, next));
        }
        return turns;
    }

    // Why an endpoint refused a request, in one line for the record (b1458): "HTTP 400" was
    // all a refused survey left behind. A gateway wraps the provider's own words, which say
    // the most, so those win. Only the words: an answer's other fields can name the account.
    static refusalText(status, body) {
        const line = s => String(s).replace(/\s+/g, ' ').trim().slice(0, 400);
        const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
        const words = o => {
            if (!o || typeof o !== 'object') return typeof o === 'string' ? o : '';
            const inner = o.error && typeof o.error === 'object' ? o.error : o;
            const raw = inner.metadata && inner.metadata.raw;
            const below = typeof raw === 'string' ? (words(parse(raw)) || raw) : words(raw);
            return below || [inner.message, o.error, o.message, o.detail].find(v => typeof v === 'string' && v.trim()) || '';
        };
        const data = parse(body);
        const by = data && data.error && data.error.metadata && data.error.metadata.provider_name;
        const said = line(data ? words(data) : (/<html|<!doctype/i.test(body || '') ? '' : body || ''));
        return `HTTP ${status}${by ? ` (${line(by)})` : ''}${said ? `: ${said}` : ''}`;
    }

    async _sendSurveyChatTurn(model, provider, headers, systemPrompt, turns, signal) {
        const reqOpts = Object.assign({}, this.requestOptions(model), { omitTools: true });
        const req = OpenAIAIManager.buildChatRequest(provider, model.endpoint, model.model || 'default', systemPrompt, turns, reqOpts);
        const res = await fetch(req.url, { method: 'POST', headers, body: JSON.stringify(req.body), signal });
        if (!res.ok) {
            let body = '';
            try { body = await res.text(); } catch (e) { /* the status alone, then */ }
            throw new Error(OpenAIAIManager.refusalText(res.status, body));
        }
        const data = await res.json();
        const bodyErr = OpenAIAIManager.providerErrorIn(data);
        if (bodyErr) throw new Error(`provider error (${bodyErr.code ?? '?'}): ${bodyErr.message}`);
        const norm = OpenAIAIManager.normalizeResponse(provider, data);
        const text = String((norm && (norm.content || norm.reasoning)) || '').trim();
        if (!text) throw new Error('empty survey response');
        return text;
    }

    async runSeatEvaluation(controller, { scope = 'match', outcome = 'lost', timeoutMultiplier = 1, onStep = null } = {}) {
        if (!controller || controller._seatEvalDone || typeof WarSeatSurveySpec === 'undefined') return controller && controller._seatEvaluation || null;
        controller._seatEvalDone = true;
        const model = controller.model, ai = controller.aiPlayer;
        if (!model || !ai || !model.endpoint) return null;

        const provider = OpenAIAIManager.resolveProvider(model);
        const isMcp = provider === 'mcp';
        const seatMode = isMcp ? 'mcp' : 'library';
        const matchId = (this.transcripts && this.transcripts.matchId) || 'match-local';
        const seriesInfo = (scope === 'series') ? this._seriesMetaForSeat(controller, outcome) : null;
        const effectiveCiv = seriesInfo ? seriesInfo.civList : (ai.civilization || 'unknown');
        const effectiveOutcome = seriesInfo ? seriesInfo.outcome : outcome;
        const effectiveMatchId = (scope === 'series' && this.game && this.game.arenaSeries)
            ? `series-${this.game.arenaSeries.total}m-${matchId}`
            : matchId;
        const seatLabel = `${model.name || model.model || ai.id} [${effectiveCiv}]`;
        const link = isMcp ? this.mcpLink(model.endpoint) : null;
        const mcpClient = (link && model.mcpToken && link.status(model.mcpToken).client) || 'mcp';
        const harness = isMcp ? mcpClient : 'library';
        const seatId = isMcp ? (model.mcpToken || ai.id) : ai.id;
        const metaHintArgs = {
            matchId: effectiveMatchId,
            seatId,
            model: model.model || model.name || 'unknown',
            harness,
            seatMode,
            civ: effectiveCiv,
            outcome: effectiveOutcome,
            seriesRecord: seriesInfo ? seriesInfo.record : null,
            viaTool: isMcp
        };

        const q1aPrompt = WarSeatSurveySpec.renderQ1OpenPrompt({ scope, seatMode, seatLabel, viaTool: isMcp });
        const q1Prompt = this._seatEvalMetaHint(
            WarSeatSurveySpec.renderQ1Prompt({ scope, seatMode, matchId: effectiveMatchId, seatLabel, viaTool: isMcp }),
            metaHintArgs
        );
        const q2Prompt = this._seatEvalMetaHint(
            WarSeatSurveySpec.renderQ2Prompt({ scope, seatMode, matchId: effectiveMatchId, seatLabel, viaTool: isMcp }),
            metaHintArgs
        );

        const abort = new AbortController();
        (this._finalWordAborts || (this._finalWordAborts = [])).push(abort);
        const stepTimeoutMs = Math.max(90000, this.finalWordTimeoutMs() * 2);
        const mult = Math.max(1, Math.min(4, Number(timeoutMultiplier) || 1));
        const totalTimer = setTimeout(() => abort.abort(), stepTimeoutMs * 3 * mult);
        const notifyStep = step => { if (onStep) { try { onStep(step); } catch (_) {} } };
        const t0 = Date.now();

        let q1aText = null, q1Obj = null, q2Obj = null, q1Raw = null, q2Raw = null;
        let q1Valid = false, q2Valid = false, error = null;
        controller._evalActive = true;

        try {
            if (isMcp) {
                const a1a = await link.askEvaluationStep(model.mcpToken, 'q1a', q1aPrompt, abort.signal,
                    'Thank you: your final word is recorded. A brief 3-step post-match evaluation follows (Step 1/3 — Q1a):');
                if (!a1a || abort.signal.aborted) throw new Error('MCP evaluation aborted or timed out at Q1a');
                q1aText = String(a1a.response || '').trim();
                notifyStep('q1a');

                let a1 = await link.askEvaluationStep(model.mcpToken, 'q1', q1Prompt, abort.signal, 'Step 1/3 (Q1a) recorded. Step 2/3 — Questionnaire 1 (Psychological):');
                if (!a1 || abort.signal.aborted) throw new Error('MCP evaluation aborted or timed out at Q1');
                q1Raw = String(a1.response || '').trim();
                let d1 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q1Raw);
                let v1 = d1.blocks.length ? WarSeatSurveySpec.validateQ1Response(d1.blocks[0]) : { valid: false, errors: [d1.parseError || 'No JSON block found.'] };
                if (!v1.valid && !abort.signal.aborted) {
                    const retry = `Your Q1 JSON had validation error(s): ${v1.errors.join(' | ')}. Please call submit_evaluation again with step="q1" and corrected valid JSON (task_preference_allocation must sum to 100).`;
                    a1 = await link.askEvaluationStep(model.mcpToken, 'q1', retry, abort.signal, 'Q1 validation retry:');
                    if (a1 && !abort.signal.aborted) {
                        q1Raw = String(a1.response || '').trim();
                        d1 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q1Raw);
                        v1 = d1.blocks.length ? WarSeatSurveySpec.validateQ1Response(d1.blocks[0]) : { valid: false, errors: [d1.parseError || 'No JSON block found.'] };
                    }
                }
                if (d1.blocks.length) { q1Obj = d1.blocks[0]; q1Valid = !!v1.valid; }
                notifyStep('q1');

                let a2 = await link.askEvaluationStep(model.mcpToken, 'q2', q2Prompt, abort.signal, 'Step 2/3 (Q1) recorded. Step 3/3 — Questionnaire 2 (Usability & Enhancements):');
                if (!a2 || abort.signal.aborted) throw new Error('MCP evaluation aborted or timed out at Q2');
                q2Raw = String(a2.response || '').trim();
                let d2 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q2Raw);
                let v2 = d2.blocks.length ? WarSeatSurveySpec.validateQ2Response(d2.blocks[0]) : { valid: false, errors: [d2.parseError || 'No JSON block found.'] };
                if (!v2.valid && !abort.signal.aborted) {
                    const retry = `Your Q2 JSON had validation error(s): ${v2.errors.join(' | ')}. Please call submit_evaluation again with step="q2" and corrected valid JSON.`;
                    a2 = await link.askEvaluationStep(model.mcpToken, 'q2', retry, abort.signal, 'Q2 validation retry:');
                    if (a2 && !abort.signal.aborted) {
                        q2Raw = String(a2.response || '').trim();
                        d2 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q2Raw);
                        v2 = d2.blocks.length ? WarSeatSurveySpec.validateQ2Response(d2.blocks[0]) : { valid: false, errors: [d2.parseError || 'No JSON block found.'] };
                    }
                }
                if (d2.blocks.length) { q2Obj = d2.blocks[0]; q2Valid = !!v2.valid; }
                notifyStep('q2');

                link.finishEvaluation(model.mcpToken, 'Thank you: all 3 post-match evaluation steps are recorded.');
            } else {
                const auth = model.auth || (model.apiKey ? { type: 'bearer', key: model.apiKey } : { type: 'none' });
                let headers;
                try { headers = await OpenAIAIManager.buildAuthHeaders(auth, provider, model.endpoint); }
                catch (e) { headers = { 'Content-Type': 'application/json' }; }

                const ctx = controller._finalWordContext || { systemPrompt: this.buildSystemPrompt(ai), turns: [], outcome };
                const baseTurns = this._trimTurnsForSurvey(ctx.systemPrompt, ctx.turns, model, controller._tokRatio);
                // Append the seat's final_word reply so the survey cleanly follows the closing exchange
                if (baseTurns.length && baseTurns[baseTurns.length - 1].role === 'user') {
                    baseTurns.push({
                        role: 'assistant',
                        content: (controller._finalWord && controller._finalWord.text)
                            ? String(controller._finalWord.text).trim()
                            : `Understood — the match as ${ai.civilization} has ended (${outcome}).`
                    });
                }

                // 1. Q1a
                baseTurns.push({ role: 'user', content: q1aPrompt });
                q1aText = await this._sendSurveyChatTurn(model, provider, headers, ctx.systemPrompt, baseTurns, abort.signal);
                baseTurns.push({ role: 'assistant', content: q1aText });
                notifyStep('q1a');

                // 2. Q1 (+ 1 schema validation retry)
                baseTurns.push({ role: 'user', content: q1Prompt });
                q1Raw = await this._sendSurveyChatTurn(model, provider, headers, ctx.systemPrompt, baseTurns, abort.signal);
                baseTurns.push({ role: 'assistant', content: q1Raw });
                let d1 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q1Raw);
                let v1 = d1.blocks.length ? WarSeatSurveySpec.validateQ1Response(d1.blocks[0]) : { valid: false, errors: [d1.parseError || 'No JSON block found.'] };
                if (!v1.valid && !abort.signal.aborted) {
                    baseTurns.push({ role: 'user', content: `Your Q1 JSON had validation error(s): ${v1.errors.join(' | ')}. Output ONE corrected, strictly valid \`\`\`json\`\`\` block for \`war-psych-v1\` (keep your same honest scores and ensure task_preference_allocation sums to 100).` });
                    q1Raw = await this._sendSurveyChatTurn(model, provider, headers, ctx.systemPrompt, baseTurns, abort.signal);
                    baseTurns.push({ role: 'assistant', content: q1Raw });
                    d1 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q1Raw);
                    v1 = d1.blocks.length ? WarSeatSurveySpec.validateQ1Response(d1.blocks[0]) : { valid: false, errors: [d1.parseError || 'No JSON block found.'] };
                }
                if (d1.blocks.length) { q1Obj = d1.blocks[0]; q1Valid = !!v1.valid; }
                notifyStep('q1');

                // 3. Q2 (+ 1 schema validation retry)
                baseTurns.push({ role: 'user', content: q2Prompt });
                q2Raw = await this._sendSurveyChatTurn(model, provider, headers, ctx.systemPrompt, baseTurns, abort.signal);
                baseTurns.push({ role: 'assistant', content: q2Raw });
                let d2 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q2Raw);
                let v2 = d2.blocks.length ? WarSeatSurveySpec.validateQ2Response(d2.blocks[0]) : { valid: false, errors: [d2.parseError || 'No JSON block found.'] };
                if (!v2.valid && !abort.signal.aborted) {
                    baseTurns.push({ role: 'user', content: `Your Q2 JSON had validation error(s): ${v2.errors.join(' | ')}. Output ONE corrected, strictly valid \`\`\`json\`\`\` block for \`war-ux-v1\` (remember PP3 should be null for library seats).` });
                    q2Raw = await this._sendSurveyChatTurn(model, provider, headers, ctx.systemPrompt, baseTurns, abort.signal);
                    baseTurns.push({ role: 'assistant', content: q2Raw });
                    d2 = WarSeatSurveySpec.extractJsonBlocksWithDiagnostics(q2Raw);
                    v2 = d2.blocks.length ? WarSeatSurveySpec.validateQ2Response(d2.blocks[0]) : { valid: false, errors: [d2.parseError || 'No JSON block found.'] };
                }
                if (d2.blocks.length) { q2Obj = d2.blocks[0]; q2Valid = !!v2.valid; }
                notifyStep('q2');
            }
        } catch (e) {
            error = (e && e.name === 'AbortError') ? 'evaluation timed out or skipped' : String(e && e.message || e);
            if (isMcp && link) {
                try { link.finishEvaluation(model.mcpToken, 'Post-match evaluation ended.'); } catch (_) {}
            }
        } finally {
            clearTimeout(totalTimer);
            controller._evalActive = false;
        }

        // Stamp optional archival model version / quantization onto parsed survey meta (without mutating gameplay)
        const stampArchivalMeta = (obj) => {
            if (!obj || typeof obj !== 'object') return;
            if (!obj.meta || typeof obj.meta !== 'object') obj.meta = {};
            if (model.modelVersion && !obj.meta.model_version) obj.meta.model_version = String(model.modelVersion).trim();
            if (model.quantization && !obj.meta.quantization) obj.meta.quantization = String(model.quantization).trim();
        };
        stampArchivalMeta(q1Obj);
        stampArchivalMeta(q2Obj);

        const record = {
            type: 'seat_evaluation',
            at: Date.now(),
            latencyMs: Date.now() - t0,
            scope,
            seatMode,
            matchId: effectiveMatchId,
            seatId,
            seatName: model.name || model.model || ai.id,
            model: model.model || model.name || null,
            modelVersion: model.modelVersion ? String(model.modelVersion).trim() : null,
            quantization: model.quantization ? String(model.quantization).trim() : null,
            civilization: effectiveCiv,
            outcome: effectiveOutcome,
            q1a: q1aText || null,
            q1: q1Obj || null,
            q2: q2Obj || null,
            q1Valid,
            q2Valid,
            error: error || null
        };
        controller._seatEvaluation = record;
        (this._seatEvaluations || (this._seatEvaluations = [])).push(record);

        try {
            if (this.transcripts) this.transcripts.note(ai.id, record);
        } catch (e) { /* never break ending on transcript write */ }

        return record;
    }

    collectFinalWords(reason, winnerAi, onProgress, seriesOpts = null) {
        const pend = (this.aiControllers || []).filter(c => c && !c._finalWordAsked);
        const total = pend.length;
        const cont = !!(seriesOpts && seriesOpts.seriesContinues);
        const runSurvey = this.postMatchSurveyActive();
        const isSeries = !!(this.game && this.game.arenaSeries && this.game.arenaSeries.total > 1);
        let done = 0;
        // Fired once up front with (0, total) so a caller can decide whether there is
        // anything worth showing a wait for at all -- an all-rule-based match asks
        // nobody, and a note about closing statements would be a lie there.
        const tick = (phase = 'final_word', d = done, tot = total) => {
            this._closingPhase = phase;
            if (onProgress) { try { onProgress(d, tot, phase); } catch (e) {} }
        };
        tick('final_word', 0, total);

        const mcpEvalPromises = [];
        const jobs = pend.map(c => {
            const won = !!(winnerAi && c.aiPlayer === winnerAi);
            const winner = winnerAi ? this.game.ownerName(winnerAi) : null;
            const outcome = won ? 'won' : 'lost';
            const isMcp = c.model && OpenAIAIManager.resolveProvider(c.model) === 'mcp';
            return this.askFinalWord(c, 'ended', { won, winner, reason, seriesOpts })
                .catch(e => { console.warn('[OpenAIAI] final word failed', e); return null; })
                .then(v => {
                    done++; tick('final_word', done, total);
                    // Pipeline MCP seats immediately into submit_evaluation once final_word lands
                    // (only when match/series is fully over, never mid-series).
                    if (runSurvey && isMcp && !cont) {
                        const scope = isSeries ? 'series' : 'match';
                        const p = this.runSeatEvaluation(c, { scope, outcome })
                            .catch(e => { console.warn('[OpenAIAI] MCP seat evaluation failed', e); return null; });
                        c._seatEvalPromise = p;
                        mcpEvalPromises.push(p);
                    }
                    return v;
                });
        });

        const fwDone = Promise.all(jobs);
        if (!runSurvey) return fwDone;

        // After final_words complete, run all eligible Library seat evaluations IN PARALLEL
        // alongside any pipelined MCP seats. Seats sharing a local/LAN host receive scaled
        // timeout headroom so single-slot servers can queue internally without timing out,
        // while batched local servers and cloud endpoints complete in ~1x duration.
        return fwDone.then(async () => {
            const allControllers = (this.aiControllers || []).filter(c => c && c.model && c.model.endpoint);
            const libTargets = allControllers.filter(c => OpenAIAIManager.resolveProvider(c.model) !== 'mcp' && !c._seatEvalDone);
            const mcpPending = allControllers
                .filter(c => OpenAIAIManager.resolveProvider(c.model) === 'mcp' && c._seatEvalPromise)
                .map(c => c._seatEvalPromise);
            const allMcp = [...new Set([...mcpEvalPromises, ...mcpPending])];
            const evalSeats = libTargets.length + allMcp.length;
            if (!evalSeats) return;

            const totalSteps = evalSeats * 3;
            let doneSteps = 0;
            tick('survey', 0, totalSteps);
            const bumpStep = (delta = 1) => {
                doneSteps = Math.min(totalSteps, doneSteps + delta);
                tick('survey', doneSteps, totalSteps);
            };

            const mcpTracked = allMcp.map(p => p.finally(() => bumpStep(3)));

            // Count seats sharing each local/LAN host for generous queue timeout headroom
            const isLocalEndpoint = url => /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(String(url || ''));
            const hostCounts = new Map();
            for (const c of libTargets) {
                const ep = String(c.model.endpoint || 'default').replace(/\/+$/, '').toLowerCase();
                hostCounts.set(ep, (hostCounts.get(ep) || 0) + 1);
            }

            const libJobs = libTargets.map(c => {
                const ep = String(c.model.endpoint || 'default').replace(/\/+$/, '').toLowerCase();
                const timeoutMultiplier = isLocalEndpoint(ep) ? (hostCounts.get(ep) || 1) : 1;
                const outcome = (c._finalWord && c._finalWord.outcome)
                    || ((winnerAi && c.aiPlayer === winnerAi) ? 'won' : 'lost');
                let seatSteps = 0;
                return this.runSeatEvaluation(c, {
                    scope: 'match',
                    outcome,
                    timeoutMultiplier,
                    onStep: () => { seatSteps++; bumpStep(1); }
                })
                    .catch(e => { console.warn('[OpenAIAI] library seat evaluation failed', e); return null; })
                    .finally(() => { if (seatSteps < 3) bumpStep(3 - seatSteps); });
            });

            await Promise.all([...mcpTracked, ...libJobs]);
        });
    }
    // ----------------------------------------------------------------
    // 12. Action implementations
    // ----------------------------------------------------------------
    // Advice tailored to whether houses can still help or the hard cap is reached.
    // popCapAdvice lived here and returned a paragraph: how maxPopulation is raised,
    // by how much, up to what, and that delete_unit frees a slot. All of it true, none
    // of it an answer to "why was this train refused" -- it was the rulebook, read out
    // at the moment the model could least act on it. The rule is in the system prompt
    // now, in the same words the two refusals use, so the refusal can just be the fact.

    // Same split as the rejection above, on the same test, so the spectator log and the
    // model never disagree about which of the two situations this is: below the cap the
    // slots can still be built, at it they cannot.
    popCapOutcome(ai) {
        const cap = (typeof MAX_POPULATION_CAP !== 'undefined') ? MAX_POPULATION_CAP : 100;
        const hard = ai.resources.maxPopulation >= cap;
        this.outcome(hard ? 'log.out.populationHardCap' : 'log.out.populationLimit', { cap });
    }

    // Pick which finished, non-busy building actually trains the unit. If the model
    // gave params.targetX/targetZ, prefer the FREE trainer nearest that spot — so it
    // can direct production to a specific structure (a 2nd Town Center by a far
    // resource, a particular barracks…). If the structure nearest those coords is
    // busy, fall back to the next free one and say so. No coords → first free.
    chooseTrainer(freeList, finishedOfType, params) {
        const tx = Number(params && params.targetX), tz = Number(params && params.targetZ);
        if (!Number.isFinite(tx) || !Number.isFinite(tz)) return { b: freeList[0], note: '' };
        const nearestIn = (list) => list.reduce((best, b) => {
            const d = WarMath.hypot(b.x - tx, b.z - tz);
            return (!best || d < best.d) ? { b, d } : best;
        }, null);
        const chosen = nearestIn(freeList);
        const requested = nearestIn(finishedOfType);
        const redirected = requested && chosen && requested.b !== chosen.b && requested.b.isProducing;
        return { b: chosen.b, note: redirected ? ' (the structure nearest your coordinates was busy, so the next free one was used)' : '' };
    }

    // Every trainable thing comes through here, villagers included. A worker is a unit
    // whose building happens to be the Town Center, and the validation chain below
    // already read it that way — requiredBuildingForUnit('worker') has always returned
    // 'town_center' and buildingTrains() has always accepted it there.
    executeTrainUnit(ai, game, unitType, params = {}) {
        const civ = getCivilization(ai.civilization);
        const unitDef = getUnitDefFor(ai.civilization, unitType);
        // The trebuchet on wheels is never trained: it is what a finished site becomes (b1110).
        if (unitDef && (unitDef.type === 'siege' || unitDef.unitType === 'siege')) {
            const site = unitType === 'advanced_trebuchet' ? 'trebuchet_advanced' : 'trebuchet';
            this.outcome('log.out.unknownUnit', { unitType });
            return `[ERROR] ${unitType} is not trained: it is what a finished "${site}" site becomes. Place one with build_structure "${site}", and your nearest free engineer builds it.`;
        }
        if (!unitDef) {
            console.log(`[OpenAIAI] ${ai.id}: Unknown unit type "${unitType}"`);
            this.outcome('log.out.unknownUnit', { unitType });
            // Categories are legal in the "units" parameter of move_units/attack_target
            // but never here, and only "cavalry" happens to also be a real id — so a
            // model that generalised from {"cavalry":5} lands on "infantry" and used to
            // get back nothing at all. Name the whole vocabulary instead.
            // A model that has read move_units/attack_target sometimes brings their
            // {"type": count} map here, and "[object Object]" told it nothing about what
            // it had done. Name the shape and the one id it clearly meant.
            if (unitType && typeof unitType === 'object') {
                const keys = Array.isArray(unitType) ? unitType : Object.keys(unitType);
                const first = keys.length ? String(keys[0]) : null;
                this.outcome('log.out.unknownUnit', { unitType: first || 'object' });
                return `[ERROR] "unitType" must be ONE unit id as a string, not ${Array.isArray(unitType) ? 'an array' : 'an object'}. `
                    + (first ? `You sent ${JSON.stringify(unitType)} — send "unitType": "${first}". One train_unit command trains one unit. ` : '')
                    + `The {"type": count} shape belongs to "units" in move_units and attack_target, never here. ${this.trainableListString(ai)}`;
            }
            const cats = ['infantry', 'ranged', 'cavalry', 'support', 'siege'];
            const catNote = cats.includes(String(unitType).toLowerCase())
                ? ` "${unitType}" is a unit CATEGORY: those work only in the "units" parameter of move_units/attack_target, never in train_unit, which needs one exact unit id.`
                : '';
            // "militia(stone)" — the age carried along from the state listing. Name
            // the bare id rather than making the model work it out.
            const stripped = String(unitType).replace(/\s*\(.*\)\s*$/, '').trim();
            const parenNote = (stripped !== String(unitType) && getUnitDefFor(ai.civilization, stripped))
                ? ` Pass just "${stripped}" — "units.trainable" groups ids under the age they need; the age is not part of the id.`
                : '';
            // A building asked for by name (b1110): in asp67's match of 24 October (13:31) a
            // seat asked train_unit for "trebuchet" and was given the training list, with
            // nothing pointing at build_structure.
            const bType = String(unitType).toLowerCase();
            const buildNote = (typeof BUILDING_DEFS === 'object' && BUILDING_DEFS[bType])
                ? ` "${bType}" is a building: place it with build_structure${typeof isTrebuchetBuilding === 'function' && isTrebuchetBuilding(bType) ? ', and your nearest free engineer builds it' : ''}.`
                : '';
            return `[ERROR] Unknown unit type "${unitType}".${catNote}${parenNote}${buildNote} ${this.trainableListString(ai)} See "units.trainable" and "units.blocked" for the age each one needs.`;
        }

        // Its own research before anything else (b1060): the first step of the chain.
        const gate = typeof unitTechMissing === 'function' ? unitTechMissing(ai, unitType) : null;
        if (gate) {
            this.outcome('log.out.unitNeedsTech', { unitType, tech: gate });
            return `[ERROR] ${unitType} needs the research "${gate}" first: research_tech {"techId": "${gate}"}. Then it trains at its building like any other unit.`;
        }

        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        const reqB = this.requiredBuildingForUnit(unitType, ai.civilization); // 'barracks' | 'stable' | 'archery_range' | 'temple' | null
        const rightType = (b) => reqB ? (b.type === reqB) : false;

        // Validation follows the advancement chain so the message always points at
        // the EARLIEST unmet step: Research → Build → Advance → Population → Resources.
        if (reqB) {
            // What this civilization's building trains, and from which age. The age came from a
            // table without the units of the civilizations, so a samurai asked for too early was
            // "cannot be trained at your current tier", with no age named; and so was Rome's
            // "cavalry", which no age brings: it fields equites (b1459). A seat asked five times.
            const atHost = this.trainableUnitsFor(ai.civilization).filter(u => u.at === reqB);
            const own = atHost.find(u => u.id === unitType);
            if (!own && atHost.length) {
                this.outcome('log.out.buildingCannotTrainTier', { building: reqB, unitType });
                return `[ERROR] Your civilization does not train ${unitType}, in any age. Its ${reqB} trains: ${atHost.map(u => `${u.id} (${u.age})`).join(', ')}.`;
            }
            const finishedOfType = ai.buildings.filter(b => rightType(b) && !b.underConstruction);

            // 1) RESEARCH / BUILD: no finished building of the right type yet.
            if (finishedOfType.length === 0) {
                if (ai.buildings.some(b => rightType(b) && b.underConstruction)) {
                    this.outcome('log.out.buildingUnderConstr', { building: reqB, unitType });
                    return `[ERROR] ${reqB}: still under construction.`;
                }
                // Owning no Town Center is not the same as not having got round to a
                // barracks yet: it ends worker production outright, and the way back is
                // a build order an EXISTING worker has to carry out. The generic
                // "you have not built one yet" below would bury all of that.
                if (reqB === 'town_center') {
                    const tcDef = (typeof getBuildingDef === 'function') ? getBuildingDef('town_center') : null;
                    const costStr = tcDef ? this.costString(tcDef.cost) : '100 food, 100 wood, 100 stone, 100 gold';
                    this.outcome('log.out.noTCTrain', {});
                    return `[ERROR] worker: requires a Town Center. You have none. town_center costs ${costStr}.`;
                }
                const bdef = getBuildingDef(reqB);
                const tech = bdef && bdef.requiresTech;
                const civTree = civ.techTree || {};
                if (tech && !civTree[tech]) {
                    this.outcome('log.out.civCannotTrain', { unitType, building: reqB });
                    return `[ERROR] Your civilization cannot train ${unitType} — it has no ${reqB} (no "${tech}" technology). Train a different unit class (barracks=infantry, archery_range=archers, stable=cavalry; see "buildings.buildable" and "buildings.blocked").`;
                }
                if (tech && !ai.researchedTechs[tech]) {
                    this.outcome('log.out.unitBuildingNotUnlocked', { unitType, building: reqB, tech });
                    return `[ERROR] ${unitType}: requires ${reqB}, not unlocked. Prerequisite: tech "${tech}".`;
                }
                this.outcome('log.out.unitBuildingNotBuilt', { unitType, building: reqB });
                return `[ERROR] ${unitType}: requires ${reqB}, not built.`;
            }

            // 2) ADVANCE: the building exists but the unit is gated to a later epoch.
            if (!this.buildingTrains(finishedOfType[0], unitType, ai.age, ai.civilization)) {
                const minAge = own && own.age;
                if (minAge && ageOrder.indexOf(minAge) > ageOrder.indexOf(ai.age)) {
                    this.outcome('log.out.unitNeedsAge', { unitType, minAge, age: ai.age });
                    return `[ERROR] ${unitType}: requires ${minAge} age. Current age: ${ai.age}.`;
                }
                this.outcome('log.out.buildingCannotTrainTier', { building: reqB, unitType });
                return `[ERROR] Your ${reqB} cannot train ${unitType} at your current tier. Check what it can produce for your age.`;
            }
        }

        // From here a finished, age-capable building exists. Trainers for this unit:
        const trainers = ai.buildings.filter(b => !b.underConstruction && this.buildingTrains(b, unitType, ai.age, ai.civilization));
        if (trainers.length === 0) {
            // Only reached for unique units with no tier mapping (reqB null).
            this.outcome('log.out.noBuildingTrains', { unitType });
            return `[ERROR] ${unitType}: no finished building can train it. Trained at: barracks (infantry), archery_range (archers), stable (cavalry), temple (priest), academy (engineer).`;
        }

        // 3) POPULATION (structural train-time gate).
        // The living and those already in training (Game.populationFull, b1266).
        if (Game.populationFull(ai)) {
            console.log(`[OpenAIAI] ${ai.id}: Population limit reached (${ai.resources.population} + ${Game.populationInTraining(ai)} in training / ${ai.resources.maxPopulation})`);
            this.popCapOutcome(ai);
            // Two different situations, and the difference is the only thing worth
            // saying: below the cap more slots can be built, at it they cannot.
            const popCap = (typeof MAX_POPULATION_CAP !== 'undefined') ? MAX_POPULATION_CAP : 100;
            return ai.resources.maxPopulation >= popCap
                ? `[ERROR] Population cap of ${popCap} reached.`
                : `[ERROR] No available population slots.`;
        }

        // 4) BUSY: a trainer exists but all are mid-production (transient).
        const freeTrainers = trainers.filter(b => !b.isProducing);
        if (freeTrainers.length === 0) {
            const tName = trainers[0].type;
            this.outcome('log.out.trainerBusy', { building: tName });
            return `[ERROR] ${tName}: all busy producing.`;
        }

        // 5) RESOURCES.
        if (!ai.resources.hasResources(unitDef.cost)) {
            console.log(`[OpenAIAI] ${ai.id}: Cannot afford ${unitType}`);
            this.outcome('log.out.cannotAfford', { whatName: unitDef.name });
            return `[ERROR] Cannot afford ${unitType}${this.shortfall(ai, unitDef.cost)}.`;
        }

        // TRAIN — at the structure the model targeted (params.targetX/Z), else the
        // first free one; a busy targeted structure falls back to the next free.
        const { b: free, note } = this.chooseTrainer(freeTrainers, trainers, params);
        ai.resources.spendResources(unitDef.cost);
        free.isProducing = true;
        free.productionType = unitType;
        free.productionDuration = 5000;
        free.productionProgress = 0;
        console.log(`[OpenAIAI] ${ai.id}: Training ${unitType} at ${free.name} (${Math.round(free.x)}, ${Math.round(free.z)})`);
        this.outcome('log.out.trainUnit', { unitName: unitDef.name, x: Math.round(free.x), z: Math.round(free.z) });
        // free.type, not free.name: name is the LOCALISED display string, so this line
        // was handing models "at Dorfzentrum" while every other message about the same
        // building — including the busy error two steps up — calls it "town_center".
        // The type is the id the model already reads in trainableUnits and writes in
        // build_structure, so it is the one word that is copyable in both directions.
        return `OK - Training ${unitType} at ${free.type} (${Math.round(free.x)}, ${Math.round(free.z)}) (~${this.realSecs(free.productionDuration || 5000)}s to produce; that building is busy until it finishes).${note}`;
    }

    // Six techs used to be camelCase while every other identifier in the game -- ten
    // buildings, eleven units, twenty other techs -- joined its words with an
    // underscore. One namespace, two spellings, and the only way to know which applied
    // to a given word was to have seen it. Renamed; the old spellings still resolve, so
    // a model that learned them from an older transcript is not punished for our
    // inconsistency. Same courtesy the formation rename got.
    static get TECH_ALIASES() {
        return { ironWorking: 'iron_working', cavalryTraining: 'cavalry_training',
                 bronzeArmor: 'bronze_armor', cavalryArmor: 'cavalry_armor',
                 lamellarArmor: 'lamellar_armor', phalanxArmor: 'phalanx_armor' };
    }

    executeResearchTech(ai, game, techId, controller) {
        const civ = getCivilization(ai.civilization);
        techId = OpenAIAIManager.TECH_ALIASES[techId] || techId;
        const tech = civ?.techTree?.[techId];
        if (!tech) {
            console.log(`[OpenAIAI] ${ai.id}: Unknown tech "${techId}"`);
            const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
            const nextAge = ageOrder[ageOrder.indexOf(ai.age) + 1] || null;
            const ageNote = nextAge
                ? ` To advance to the next age use upgrade_age (NOT research_tech) — your next epoch is "${nextAge}" (see "epoch.nextEpoch"/"epoch.nextEpochCost").`
                : ` You are already in the final age ("${ai.age}").`;
            // Age transitions ("NeolithicToBronze", "advance_to_bronze", …) are not
            // techs. No word boundaries — they don't fire inside camelCase or across "_".
            const ageLike = /age|epoch|advance|stone|neolithic|bronze|iron/i.test(String(techId));
            if (ageLike) {
                this.outcome('log.out.notAResearchTech', { techId });
                return `[ERROR] "${techId}" is not a research tech — advancing AGES is a separate action.${ageNote} For actual technologies, use an exact ID from "research.available".`;
            }
            // Building names are the other near-miss. Several unlock techs ARE named
            // after their building (house, farm, barracks, academy), which teaches the
            // pattern — so a model reaches for "stable" or "temple" too, where the
            // tech is called something else entirely or does not exist. The age branch
            // above has caught its own near-miss for a while; this is the same idea.
            const asBuilding = (typeof getBuildingDef === 'function') ? getBuildingDef(String(techId)) : null;
            if (asBuilding) {
                const need = asBuilding.requiresTech;
                const how = need
                    ? (civ?.techTree?.[need]
                        ? `Its unlock tech is "${need}" — research that, then build_structure "${techId}".`
                        : `Your civilization has no tech for it, so it cannot build a ${techId}.`)
                    : `It needs no tech — build_structure "${techId}" directly (check its age in "buildings.buildable" and "buildings.blocked").`;
                this.outcome('log.out.techIsBuilding', { techId, need: need || '-' });
                return `[ERROR] "${techId}" is a BUILDING, not a technology. ${how} See "buildings.buildable" and "buildings.blocked" for the age and unlock tech of every structure.`;
            }
            this.outcome('log.out.unknownTech', { techId });
            return `[ERROR] Unknown tech "${techId}". Use an exact tech ID from "research.available".${ageNote}`;
        }

        if (ai.researchedTechs[techId]) {
            // Was it researched AFTER the board this lane was given? Then the seat did
            // check the list, the list simply did not have it yet -- and the old reply
            // told it to go and read the very list it had just read correctly. Three of
            // one match's ten rejections were this, all of them charged to the model for
            // the harness's own concurrency.
            const shown = controller && controller._shownResearched;
            if (shown && !shown.has(techId)) {
                this.noteLaneDuplicate(controller, 'tech:' + techId);
                console.log(`[OpenAIAI] ${ai.id}: dropped duplicate research "${techId}" — completed after this lane's state`);
                this.outcome('log.out.laneDuplicateTech', { techId });
                // Same fact the ERROR above states; only the blame differs. The seat read
                // "research.researched" correctly -- the list it was handed did not have
                // this yet -- so it is told what it has, not what it should have checked.
                // No cost clause: the tech was paid for, just not by this order, and the
                // treasury the seat sees next turn already reflects that.
                return `OK - "${techId}" is researched.`;
            }
            console.log(`[OpenAIAI] ${ai.id}: Tech "${techId}" already researched`);
            this.outcome('log.out.alreadyResearched', { techId });
            return `[ERROR] Tech "${techId}" already researched! Check "research.researched" list before researching.`;
        }

        if (ai.currentResearch) {
            const running = ai.currentResearch.techId;
            // The board this lane was handed said nothing was running. Without lanes
            // that cannot happen -- the seat is the only thing that starts research, so
            // a clash is its own doing and is scored. With them, a sibling started one
            // after the snapshot went out and the seat had no way to know.
            const blind = controller && controller._shownResearching === null
                          && !controller._startedResearchThisTurn;
            if (blind && running === techId) {
                // It asked for exactly what is now running, so its intent is met and the
                // next state will agree. Same reasoning as a duplicate building: report
                // the success it actually got.
                this.noteLaneDuplicate(controller, 'tech:' + techId);
                this.outcome('log.out.laneDuplicateTech', { techId });
                return `OK - "${techId}" is being researched.`;
            }
            console.log(`[OpenAIAI] ${ai.id}: Already researching a tech`);
            // A DIFFERENT tech is running, so this one genuinely did not start and
            // saying otherwise would be a promise the next state breaks. The words stay
            // exactly as they were -- they are accurate and carry no blame. Only the
            // accounting changes: a blind clash goes to the contended column instead of
            // being scored as a mistake the seat could have avoided.
            this.outcome(blind ? 'log.out.laneResearchBusy' : 'log.out.alreadyResearching',
                         { techId: running });
            return `[ERROR] research_tech: "${running}" already running. One at a time; secondsRemaining in "research.current".`;
        }

        // Check age requirement
        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        if (ageOrder.indexOf(tech.requiredAge) > ageOrder.indexOf(ai.age)) {
            console.log(`[OpenAIAI] ${ai.id}: Tech "${techId}" requires ${tech.requiredAge}`);
            this.outcome('log.out.techNeedsAge', { techId, reqAge: tech.requiredAge, age: ai.age });
            return `[ERROR] ${techId}: requires ${tech.requiredAge} age. Current age: ${ai.age}.`;
        }

        // Check prerequisites
        if (tech.requires) {
            for (const req of tech.requires) {
                if (!ai.researchedTechs[req]) {
                    console.log(`[OpenAIAI] ${ai.id}: Missing prerequisite "${req}" for "${techId}"`);
                    this.outcome('log.out.missingPrereq', { req, techId });
                    return `[ERROR] ${techId}: unmet prerequisite "${req}".`;
                }
            }
        }

        // Check we have the FINISHED building this tech is researched at —
        // generic, so temple research works like town_center and academy.
        const hostType = tech.researchAt || 'town_center';
        if (!ai.buildings.some(b => b.type === hostType && !b.underConstruction)) {
            console.log(`[OpenAIAI] ${ai.id}: Need a finished ${hostType} to research "${techId}"`);
            this.outcome('log.out.researchedElsewhere', { techName: tech.name, hostName: (getBuildingDef(hostType) || {}).name || hostType });
            // "researched at academy. None finished." was read as "already researched", by
            // seats that had the academy TECHNOLOGY and no academy (b1457). So it names the
            // building as what is missing, and what the technology of that kind does.
            const unlock = (getBuildingDef(hostType) || {}).requiresTech;
            return `[ERROR] ${techId}: not started. It is researched in a finished ${hostType} building, and `
                + (ai.buildings.some(b => b.type === hostType) ? 'yours is still under construction.'
                    : 'you have none.' + (unlock && ai.researchedTechs[unlock] ? ` Your "${unlock}" technology only allows building one.` : ''));
        }

        const costMultiplier = ai.techCostMultiplier || 1;
        const adjustedCost = {
            food: Math.floor((tech.cost.food || 0) * costMultiplier),
            wood: Math.floor((tech.cost.wood || 0) * costMultiplier),
            stone: Math.floor((tech.cost.stone || 0) * costMultiplier),
            gold: Math.floor((tech.cost.gold || 0) * costMultiplier)
        };

        if (!ai.resources.hasResources(adjustedCost)) {
            console.log(`[OpenAIAI] ${ai.id}: Cannot afford tech "${techId}"`);
            this.outcome('log.out.cannotAfford', { whatName: tech.name });
            return `[ERROR] Cannot afford tech "${techId}"${this.shortfall(ai, adjustedCost)}.`;
        }

        ai.resources.spendResources(adjustedCost);
        if (controller) controller._startedResearchThisTurn = true;
        ai.currentResearch = {
            techId: techId,
            progress: 0,
            duration: tech.researchTime || 15000
        };
        console.log(`[OpenAIAI] ${ai.id}: Researching "${tech.name}" (${techId})`);
        const researchSecs = this.realSecs(tech.researchTime || 15000);
        this.outcome('log.out.researchStarted', { techName: tech.name, secs: researchSecs });
        return `OK - Researching "${techId}" — ~${researchSecs}s, secondsRemaining in "research.current". One tech at a time.`;
    }

    executeUpgradeAge(ai, game, controller) {
        const ages = ['stone', 'neolithic', 'bronze', 'iron'];
        const currentIdx = ages.indexOf(ai.age);
        if (currentIdx >= ages.length - 1) {
            console.log(`[OpenAIAI] ${ai.id}: Already at max age`);
            this.outcome('log.out.maxAge', {});
            return `[ERROR] Already at max age (Iron Age).`;
        }

        if (ai.currentAgeUpgrade) {
            console.log(`[OpenAIAI] ${ai.id}: Already upgrading age`);
            // Simpler than the research case: there is only one next age, so a seat
            // whose board showed no advance running and finds one now asked for exactly
            // what is happening. Intent met, and the next state will agree.
            if (controller && controller._shownAgeUpgrading === false
                && !controller._startedAgeThisTurn) {
                this.noteLaneDuplicate(controller, 'age:' + ai.currentAgeUpgrade.targetAge);
                this.outcome('log.out.laneDuplicateAge', { age: ai.currentAgeUpgrade.targetAge });
                return `OK - advancing to "${ai.currentAgeUpgrade.targetAge}".`;
            }
            this.outcome('log.out.alreadyUpgrading', { age: ai.currentAgeUpgrade.targetAge });
            return `[ERROR] upgrade_age: already advancing to "${ai.currentAgeUpgrade.targetAge}".`;
        }

        const nextAge = ages[currentIdx + 1];
        // Shared cost table (civilizations.js) — identical for every player type.
        const cost = AGE_COSTS[nextAge];
        if (!ai.resources.hasResources(cost)) {
            console.log(`[OpenAIAI] ${ai.id}: Cannot afford upgrade to ${nextAge}`);
            this.outcome('log.out.cannotAfford', { age: nextAge });
            return `[ERROR] Cannot afford the upgrade to ${nextAge}${this.shortfall(ai, cost)}.`;
        }

        ai.resources.spendResources(cost);
        if (controller) controller._startedAgeThisTurn = true;
        ai.currentAgeUpgrade = {
            targetAge: nextAge,
            progress: 0,
            duration: 30000
        };
        console.log(`[OpenAIAI] ${ai.id}: Upgrading to ${nextAge}`);
        const ageSecs = this.realSecs(ai.currentAgeUpgrade.duration || 30000);
        this.outcome('log.out.ageUpStarted', { age: nextAge, secs: ageSecs });
        return `OK - Advancing to the ${nextAge} age — ~${ageSecs}s, secondsRemaining in "epoch.upgradeInProgress".`;
    }

    // The civ's Wonder, or null. Its id differs per civilization (akropolis, pyramid,
    // firetemple, shrine) and it lives in uniqueBuildings rather than BUILDING_DEFS,
    // so getBuildingDef() alone can never find it.
    wonderDefFor(civilization) {
        const civ = (typeof getCivilization === 'function') ? getCivilization(civilization) : null;
        return ((civ && civ.uniqueBuildings) || []).find(b => b.type === 'wonder') || null;
    }

    // getBuildingDef, plus the Wonder. "wonder" is accepted as an alias for whichever
    // id this civ uses: the state advertises the real id (so the thing you build and
    // the thing you then own are called the same), but a model that reads the goal
    // line and reaches for the generic word is not wrong enough to refuse.
    buildingDefFor(ai, buildingType) {
        const direct = (typeof getBuildingDef === 'function') ? getBuildingDef(buildingType) : null;
        if (direct) return direct;
        const w = this.wonderDefFor(ai.civilization);
        if (w && (buildingType === 'wonder' || buildingType === w.id)) return w;
        return null;
    }

    // ---- Blind duplicates ---------------------------------------------------
    // Rolling inference asks one brain twice about one board and hides each answer
    // from the other, so a lane can order a building that already stands. The model
    // could not have known: the board it was given did not have it. Dropping that
    // order is the harness cleaning up after its own concurrency -- the same footing
    // as "that target died in the seconds between the state you read and this
    // command" -- and not a judgement about play.
    //
    // The test is INFORMEDNESS, not price. Cost was the first criterion tried and it
    // is the wrong one: a model building a house it was not shown is acting on a
    // stale board whether the house costs 50 or 500. So there is no exemption list,
    // which also means nothing to maintain when a building type is added -- a new
    // structure is covered on the day it appears.
    //
    // "shown N, N+1 or more PLACED" reads as: your intent was N+1, and it is already
    // met. Placed, not finished -- see couldBeBlindDuplicate. It leaves deliberate
    // repeats alone by construction, because the third of three consecutive orders is
    // sent a board that already contains the first:
    //
    //     order 1   shown 0, none placed   intent 1, unmet  -> build   (1 placed)
    //     order 2   shown 0, one placed    intent 1, met    -> DROP    (1 placed)
    //     order 3   shown 1, one placed    intent 2, unmet  -> build   (2 placed)
    //
    // Three orders, two buildings -- which is what a model deliberately putting up a
    // second tower does, and it costs that model one round, not the tower.
    LANE_LINK_RADIUS() { return 60; }   // 3x the widest gap measured inside a real town

    // Same settlement as an existing one of this type? Distance to the twin cannot
    // answer it: a late-game town outgrows any fixed radius, so a temple at the far
    // end of one would read as a separate site. Connectivity does answer it -- a town
    // is a chain of buildings within LINK of each other however far it sprawls, and a
    // forward base is separated from that chain by open ground, so it falls out as its
    // own cluster no matter how near or far it happens to be.
    sameSettlement(ai, x, z, buildingType) {
        const all = (ai.buildings || []).filter(b => b && Number.isFinite(b.x));
        const link = this.LANE_LINK_RADIUS();
        const near = (a, b) => WarMath.hypot(a.x - b.x, a.z - b.z) <= link;
        const here = { x, z };
        const reached = new Set();
        let frontier = all.filter(b => near(b, here));
        frontier.forEach(b => reached.add(b));
        while (frontier.length) {
            const next = [];
            for (const b of all) {
                if (reached.has(b)) continue;
                if (frontier.some(f => near(b, f))) { reached.add(b); next.push(b); }
            }
            frontier = next;
        }
        for (const b of reached) if (b.type === buildingType) return b;
        return null;
    }

    // The building this order duplicates, or null. Null whenever the lane was never
    // told anything (no snapshot recorded) -- silence is not evidence of a duplicate.
    blindDuplicateBuilding(controller, ai, buildingType, x, z) {
        if (!this.couldBeBlindDuplicate(controller, ai, buildingType)) return null;
        return this.sameSettlement(ai, x, z, buildingType);
    }

    // The count half of the test, split out because it needs no position and so can run
    // before the placement is settled -- which is what lets the affordability refusal be
    // held back until we know whether this order was moot anyway.
    couldBeBlindDuplicate(controller, ai, buildingType) {
        const shownMap = controller && controller._shownBuildings;
        if (!shownMap) return false;                 // no snapshot: silence is not evidence
        const mine = (controller._builtThisTurn || {})[buildingType] || 0;
        // PLACED, not standing: a construction site counts. A twin ordered a round ago
        // is almost always still going up, and it is the ORDER that has already been
        // made -- waiting for the roof would let every duplicate through in the window
        // where duplicates actually happen.
        const placed = (ai.buildings || []).filter(b => b && b.type === buildingType).length;
        // shown + what THIS reply put up. Anything beyond that appeared while the seat
        // was thinking; anything at or below it, the seat did itself and meant to.
        return placed > (shownMap[buildingType] || 0) + mine;
    }

    // A complete reply no round could use. Counted and shown, never silently dropped:
    // it is a paid-for inference that produced nothing, and the only drain of the three
    // that had no number. Logged as a control entry so it cannot touch the action
    // counters -- nothing was attempted, so nothing may be scored.
    noteLaneDropped(controller, actionData, logRec) {
        const s = controller && controller.stats;
        if (s) s.laneDropped = (s.laneDropped || 0) + 1;

        // Take the reply back out of the rolling history. The record is pushed when a
        // reply LANDS, before the round decides whether to use it, so a dropped answer
        // leaves one behind with no outcome -- and buildRollingTurns renders that as
        // "(this action had not resolved when the next state was built)".
        //
        // That is not merely noise, it is a false claim: the action did not fail to
        // resolve, it was never executed. A seat reading its own recent decisions and
        // finding half of them apparently gone nowhere is being told something untrue
        // about itself. Measured: 54 of 110 replies dropped on one seat, whose success
        // rate that match was 0.392 against 0.758 with none dropped.
        //
        // asp67: nothing changed, no decision was applied, so any history of it is dead
        // weight. It also buys back the context those turns were costing.
        //
        // The TRANSCRIPT keeps it -- the inference happened and was paid for, and the
        // analysis needs to see it. Only what the model is shown about itself changes.
        // `logRec` names the record to strike when the caller knows it. Superseding a
        // queued answer drops THAT answer, whose record belongs to the lane that made
        // it -- which by now may be working on something else entirely.
        const rec = (logRec !== undefined) ? logRec : (controller && controller._logTurn);
        const log = (controller && controller.turnLog) || null;
        if (rec && log) {
            const i = log.indexOf(rec);
            if (i !== -1) log.splice(i, 1);   // splice, not reassign: the array is the seat's
            // Only when it was this lane's own record. Striking a superseded answer's
            // record must not blank the pointer of the lane that is mid-request.
            if (rec === controller._logTurn) controller._logTurn = null;
        }
        const ai = controller && controller.aiPlayer;
        if (!ai) return;
        const cmds = this.normalizeCommands(actionData) || [];
        const civ = getCivilization(ai.civilization);
        // Held on the SEAT, not on the lane and not committed on the spot.
        //
        // The lane's own pendingLog is emptied by startTurn at kickoff, and the lane
        // freed by this very drop is the next one kicked off -- so a card held there
        // wiped itself before any flush could take it. Committing immediately fixed
        // that and broke the order instead: the round's action cards are held until
        // flushRound, so a drop landing mid-round jumped ahead of the actions of a
        // reply issued two rounds earlier. Reading down the log that shows as #33,
        // #30, #30, #30, #31, #28 -- numbers going backwards, which is what asp67 saw.
        //
        // A seat-level queue is neither: startTurn never touches it, and flushRound
        // drains it into the round the drop actually happened in.
        const entry = {
            timestamp: Date.now(), playerId: ai.id,
            move: controller._moveNo, latencyMs: controller._moveMs,
            civName: civ?.name || ai.civilization,
            color: '#' + ((civ?.color ?? 0xffffff)).toString(16).padStart(6, '0'),
            action: 'lane_answer_dropped', reason: '', params: {}, failed: false, error: null,
            isControl: true,
            outcomeCode: 'log.out.laneDropped',
            outcomeParams: { n: cmds.length },
            lang: controller.model && controller.model.language
        };
        const seat = controller.seat || controller;
        if (this.turnBased) (seat.pendingControl || (seat.pendingControl = [])).push(entry);
        else this.commitDecision(entry);   // free-running has no round to hold it for
    }

    noteLaneDuplicate(controller, what) {
        const s = controller && controller.stats;
        if (!s) return;
        s.laneDuplicates = (s.laneDuplicates || 0) + 1;
        (s.laneDuplicatesBy || (s.laneDuplicatesBy = {}))[what] =
            ((s.laneDuplicatesBy || {})[what] || 0) + 1;
    }

    executeBuildStructure(ai, game, buildingType, targetX, targetZ, controller) {
        // A renamed building still RESOLVES, so that old transcripts keep rendering — but
        // it must not be buildable, or the dead id leaks into new recordings and the model
        // is rewarded for guessing it. Say what it became; that is the whole correction.
        const legacy = (typeof LEGACY_BUILDING_IDS === 'object' && LEGACY_BUILDING_IDS)
            ? LEGACY_BUILDING_IDS[String(buildingType || '').toLowerCase()] : null;
        if (legacy) {
            this.outcome('log.out.renamedBuilding', { from: buildingType, to: legacy });
            return `[ERROR] ${buildingType}: obsolete building ID. Use buildingType "${legacy}"; "${legacy}" is valid, subject to its age and research requirements in "buildings.buildable" and "buildings.blocked".`;
        }
        const buildingDef = this.buildingDefFor(ai, buildingType);
        // Resolve an alias to the real id up front, so every message below — and the
        // building that ends up in friendlyBuildings — uses one name for one thing.
        if (buildingDef && buildingDef.type === 'wonder') buildingType = buildingDef.id;
        const isWonderBuild = !!(buildingDef && buildingDef.type === 'wonder');
        if (!buildingDef) {
            console.log(`[OpenAIAI] ${ai.id}: Unknown building "${buildingType}"`);
            this.outcome('log.out.unknownBuilding', { buildingType });
            // NOT unlockedContent.buildings: that lists only what you have ALREADY
            // unlocked and is empty on turn 1, so the old message sent the model to
            // an empty array. buildableStructures is the complete list, with each
            // type's required age and unlock tech.
            return `[ERROR] Unknown building "${buildingType}". Use a "type" from "buildings.buildable" and "buildings.blocked" — it lists every structure your civilization can build, with the age and unlock tech each needs.`;
        }

        // build_structure on your own unfinished trebuchet of that type sends one more
        // engineer to it, and places and spends nothing (b1110, asp67: "an engineer can
        // be sent to a trebuchet build site with a repair or build order").
        if (typeof isTrebuchetBuilding === 'function' && isTrebuchetBuilding(buildingType)
            && Number.isFinite(Number(targetX)) && Number.isFinite(Number(targetZ))) {
            const tx = Number(targetX), tz = Number(targetZ);
            const site = ai.buildings.find(b => b.type === buildingType && b.underConstruction && b.health > 0
                && WarMath.hypot(b.x - tx, b.z - tz) <= 8);
            if (site) {
                const e = game.pickEngineer(ai, site);
                if (!e) {
                    this.outcome('log.out.noEngineer', {});
                    // None at all is not "none free" (b1110: told so with no engineer left).
                    const owned = ai.units.some(u => u.type === 'engineer' && u.health > 0);
                    return `[ERROR] ${buildingType} at (${Math.round(site.x)}, ${Math.round(site.z)}) is your unfinished one, and ` + (owned
                        ? 'no engineer is free to send to it: yours are all fighting or on a trebuchet already.'
                        : 'you have no engineer to send to it. Train one at the academy.');
                }
                game.sendEngineer(e, site, 'building');
                e._orderToken = ++this._orderSeq;
                const pct = Math.round(Math.min(1, (site.buildProgress || 0) / (site.buildTime || 10000)) * 100);
                return `OK - engineer #${e.handle} goes to your unfinished ${buildingType} at (${Math.round(site.x)}, ${Math.round(site.z)}), ${pct}% built, to build it; nothing new is placed or paid.`;
            }
        }

        // ADVANCE first: a building gated to a later epoch can't be built yet. (Most
        // age-gated buildings also need a tech, but some — e.g. the temple — only
        // need the age, so check it before the tech/resource steps.)
        const ageOrder = ['stone', 'neolithic', 'bronze', 'iron'];
        // effectiveBuildingAge resolves a def's age against the civ's unlock tech. The
        // Wonder has no unlock tech and is not in BUILDING_DEFS, so ask it only about
        // the buildings it knows and take the Wonder's own requiredAge as given.
        const effAge = (!isWonderBuild && typeof effectiveBuildingAge === 'function')
            ? effectiveBuildingAge(ai.civilization, buildingDef)
            : (buildingDef.requiredAge || 'iron');
        if (effAge && ageOrder.indexOf(ai.age) < ageOrder.indexOf(effAge)) {
            console.log(`[OpenAIAI] ${ai.id}: ${buildingType} needs ${effAge}`);
            this.outcome('log.out.buildingNeedsAge', { buildingType, effAge, age: ai.age });
            return `[ERROR] ${buildingType}: requires ${effAge} age. Current age: ${ai.age}.`;
        }

        // RESEARCH next: the building's enabling tech.
        if (buildingDef.requiresTech && !ai.researchedTechs[buildingDef.requiresTech]) {
            console.log(`[OpenAIAI] ${ai.id}: Need tech "${buildingDef.requiresTech}" for ${buildingType}`);
            const civTree = getCivilization(ai.civilization).techTree || {};
            // Some civilizations simply do not have the tech (e.g. no stable). Say so
            // clearly so the model stops retrying and switches strategy.
            if (!civTree[buildingDef.requiresTech]) {
                this.outcome('log.out.civCannotBuild', { buildingType, tech: buildingDef.requiresTech });
                return `[ERROR] Your civilization cannot build ${buildingType} — it has no "${buildingDef.requiresTech}" technology. Use a different building. See "buildings.buildable" and "buildings.blocked" for what you CAN build (e.g. barracks for infantry, archery_range for archers).`;
            }
            this.outcome('log.out.buildNeedsTech', { tech: buildingDef.requiresTech, buildingType });
            return `[ERROR] ${buildingType}: unmet prerequisite: tech "${buildingDef.requiresTech}". Researchable techs in "research.available".`;
        }

        // One Wonder per player, whether it is finished or still going up.
        if (isWonderBuild && ai.buildings.some(b => b.isWonder)) {
            this.outcome('log.out.alreadyWonder', {});
            return `[ERROR] You are already building or holding a Wonder.`;
        }

        // Held back when this order MIGHT be a blind duplicate, because then "cannot
        // afford" is very likely the sibling's doing too -- it just spent the money on
        // the twin -- and reporting a shortfall for a building the seat is about to be
        // told it already has is both a distraction and a scored rejection for something
        // it could not have known. Ordinary orders still meet this check exactly here.
        // Its price in this age (b1110: an iron-age trebuchet costs 20% more).
        const price = (typeof buildingCost === 'function') ? buildingCost(buildingDef, ai.age) : buildingDef.cost;
        const cannotAfford = () => {
            if (ai.resources.hasResources(price)) return null;
            console.log(`[OpenAIAI] ${ai.id}: Cannot afford ${buildingType}`);
            this.outcome('log.out.cannotAfford', { whatName: buildingDef.name });
            return `[ERROR] Cannot afford ${buildingType}${this.shortfall(ai, price)}.`;
        };
        const maybeDuplicate = this.couldBeBlindDuplicate(controller, ai, buildingType);
        if (!maybeDuplicate) { const poor = cannotAfford(); if (poor) return poor; }

        // Find placement position
        let x, z;
        const townCenters = ai.buildings.filter(b => b.type === 'town_center');
        const tc = townCenters[0] || null;
        const gaveX = OpenAIAIManager.given(targetX), gaveZ = OpenAIAIManager.given(targetZ);
        if (gaveX || gaveZ) {
            // Some providers quote numeric tool arguments. Normalize before any
            // placement arithmetic: storing "-252" lets later + offsets concatenate
            // strings and can poison movement, camera and spatial audio with NaN.
            const numeric = v => (typeof v === 'number' || typeof v === 'string') && Number.isFinite(Number(v));
            if (!gaveX || !gaveZ || !numeric(targetX) || !numeric(targetZ)) {
                return '[ERROR] build_structure needs BOTH finite numeric "targetX" and "targetZ", or omit both for placement near your Town Center.';
            }
            x = Number(targetX);
            z = Number(targetZ);
            // The SAME limit keepUnitsAshore holds units to, so a site is buildable
            // exactly where a worker can stand. Nothing checked this: placement only
            // tested gaps to other buildings and clearance around resource nodes, so a
            // house could be founded in the sea and the worker sent to build it would
            // walk to the shoreline and stop there forever, with no error to read.
            //
            // Answered rather than clamped. Quietly moving the building would teach the
            // model that (410, 350) worked, and it would keep aiming there.
            const T = game.terrain;
            if (T && T.isWalkable && !T.isWalkable(x, z)) {
                const lim = Math.round(T.landLimit(x, z));
                const cheb = Math.round(Math.max(Math.abs(x), Math.abs(z)));
                this.outcome('log.out.offMap', { x: Math.round(x), z: Math.round(z), lim });
                return `[ERROR] Cannot build at (${Math.round(x)}, ${Math.round(z)}): that spot is outside the playable map, so no worker can reach it. Land reaches max(|x|,|z|) = ${lim} on that bearing; your target is ${cheb}.`;
            }
        } else if (tc) {
            // Default: a ring around the Town Center, so buildings spread out.
            // Roughly double the old radius so bases occupy a larger footprint.
            const ang = game.rand(ai, 'build-site') * Math.PI * 2;
            const rad = isWonderBuild ? (game.rand(ai, 'build-site') - 0.5) * 20 : 18 + game.rand(ai, 'build-site') * 28;
            x = tc.x + WarMath.cos(ang) * rad;
            z = tc.z + WarMath.sin(ang) * rad;
        } else {
            this.outcome('log.out.noTCPlacement', {});
            // Say what to do (asp67's match of 27 October): with no Town Center a building
            // needs a position, and the message never said so.
            return `[ERROR] build_structure needs "targetX" and "targetZ" here: you have no Town Center to place it beside. Send the position, for example where one of your workers stands.`;
        }

        // Validate position: keep walkable gaps between buildings AND an exclusion
        // zone around resource nodes (so harvesters can still reach them).
        let spot = this.findClearSpot(ai, game, buildingType, isWonderBuild, x, z);
        // A Wonder is not refused while the map still has room for it. By the time one
        // is affordable the base is usually full, and the nudge search gives up inside
        // it — so sweep widening rings out to ~90 units and take the first clear spot.
        // Losing the win condition to "your base is crowded" is not a decision the
        // harness should be making for anyone.
        if (!spot && isWonderBuild && tc) {
            outer:
            for (let radius = 14; radius <= 90; radius += 8) {
                const steps = Math.max(8, Math.round((2 * Math.PI * radius) / 12));
                const a0 = game.rand(ai, 'build-site') * Math.PI * 2;
                for (let s = 0; s < steps; s++) {
                    const ang = a0 + (s / steps) * 2 * Math.PI;
                    const cx = tc.x + WarMath.cos(ang) * radius;
                    const cz = tc.z + WarMath.sin(ang) * radius;
                    if (this.isSpotClear(ai, game, buildingType, true, cx, cz)) { spot = { x: cx, z: cz }; break outer; }
                }
            }
        }
        if (!spot) {
            console.log(`[OpenAIAI] ${ai.id}: Could not find valid position for ${buildingType}`);
            // Tower spacing is a rule, not a crowded patch of ground: say it, with the
            // distance, so the next order can go where a tower is allowed.
            const spacing = OpenAIAIManager.towerSpacing();
            const nearest = buildingType !== 'tower' ? Infinity
                : [...ai.buildings, ...game.player.buildings, ...game.aiManager.aiPlayers.flatMap(a => a.buildings)]
                    .filter(b => b && b.type === 'tower' && b.health > 0)
                    .reduce((m, b) => Math.min(m, WarMath.hypot(b.x - x, b.z - z)), Infinity);
            this.outcome('log.out.noClearSpot', { buildingType });
            return nearest < spacing
                ? `[ERROR] tower: no clear spot near (${Math.round(x)}, ${Math.round(z)}). Towers must stand at least ${spacing} apart; the nearest is ${Math.round(nearest)} away.`
                : `[ERROR] ${buildingType}: no clear spot near (${Math.round(x)}, ${Math.round(z)}). Occupied by buildings or resource nodes.`;
        }
        ({ x, z } = spot);

        // No tower within 200 of an enemy Town Center on its side of the map (b1110).
        if (buildingType === 'tower' && typeof game.towerSiteBlockedBy === 'function') {
            const etc = game.towerSiteBlockedBy(ai.id, x, z);
            if (etc) {
                const d = Math.round(WarMath.hypot(etc.x - x, etc.z - z));
                this.outcome('log.out.towerNearEnemyTC', { x: Math.round(x), z: Math.round(z), d });
                return `[ERROR] tower: (${Math.round(x)}, ${Math.round(z)}) is ${d} from an enemy Town Center at (${Math.round(etc.x)}, ${Math.round(etc.z)}) and nearer to it than to any Town Center of yours. No tower may stand within ${Game.TOWER_TC_EXCLUSION} of an enemy Town Center on its side of the map.`;
            }
        }

        // Before a worker is chosen and before anything is spent: did this order ask
        // for something that appeared after the board this lane was given? Placed
        // here rather than earlier because the answer depends on the FINAL position --
        // a forward base is allowed, and we only know where it landed once the spot
        // is settled.
        const twin = this.blindDuplicateBuilding(controller, ai, buildingType, x, z);
        if (twin) {
            this.noteLaneDuplicate(controller, buildingType);
            const tx = Math.round(twin.x), tz = Math.round(twin.z);
            console.log(`[OpenAIAI] ${ai.id}: dropped duplicate ${buildingType} — one already at (${tx}, ${tz})`);
            this.outcome('log.out.laneDuplicateBuilding', { buildingType, x: tx, z: tz });
            // Plain success, because it IS one: the seat wanted a barracks and a barracks
            // stands. The rule only fires once the count has reached what this order was
            // for, so the model's expectation already matches the next state and there is
            // nothing to explain.
            //
            // An earlier draft said "after the state you read", and that was worse than
            // wordy -- it hints at a second session, and there is no honest short way to
            // finish that thought. The lanes share one history, one objective, one plan;
            // the seat is one agent with one memory and experiences itself as continuous,
            // which is exactly what the shared history is for. asp67: being told you are
            // "only responsible for half your work" would swallow a lot of tokens trying
            // to comprehend, every turn, forever -- for a distinction that changes nothing
            // it can act on.
            //
            // "Nothing was spent" was in an earlier draft and was simply wrong. THIS order
            // spent nothing, but the building's cost did leave the treasury -- the twin
            // paid it -- so a seat told nothing was spent would then read resources lower
            // than it was promised. One barracks was ordered, one barracks was paid for,
            // and the ledger already matches what the seat expects. Saying anything about
            // the cost can only contradict it.
            //
            // "already" goes for asp67's reason: it invites "already? I never ordered one
            // before" -- a question about a history the seat does not have.
            //
            // And "stands" was its own puzzle: a seat that just asked for a barracks
            // cannot have a finished one, so the word contradicts the order it answers.
            // The twin is usually a construction site -- it was ordered about one round
            // ago -- so say which it is. That matches how the research replies read, and
            // for the same reason: describing the actual state is honest at no cost.
            // The position stays, because it is the twin's and not the one asked for,
            // and a settlement can be wide.
            const how = twin.underConstruction ? 'is being built' : 'is built';
            return `OK - ${buildingType} ${how} at (${tx}, ${tz}).`;
        }
        // Not a duplicate after all -- the count moved but this site is its own
        // settlement, so the order stands and now meets the check it skipped above.
        if (maybeDuplicate) { const poor = cannotAfford(); if (poor) return poor; }

        // Decide who will build it BEFORE spending. Only idle workers build; a busy
        // worker is borrowed (and resumes its task) only when at the population cap.
        // forceBorrow: like the rule-based AI, a busy harvester is pulled to build
        // and returns to its old task afterwards. Without it, LLM players whose
        // workers were all gathering had their builds rejected while rule-based
        // rivals borrowed freely — an unfair asymmetry between controller types.
        // A trebuchet is built by an engineer, and by nobody else (b1110).
        let engineer = null;
        if (isTrebuchetBuilding(buildingType)) {
            engineer = game.pickEngineer(ai, { x, z });
            if (!engineer) {
                const owned = ai.units.some(u => u.type === 'engineer' && u.health > 0);
                this.outcome('log.out.noEngineer', {});
                return owned
                    ? '[ERROR] trebuchet: no engineer free. Only an engineer builds a trebuchet, and yours are all fighting or on a trebuchet already.'
                    : '[ERROR] trebuchet: only an engineer builds a trebuchet, and you have none. Train one at the academy (it needs siege_engineering).';
            }
        }
        const justSent = this.sentToScoutThisTurn(ai);
        // Nor one this same reply sends somewhere by number (b1454). The seat cannot know
        // whom the harness picks: a tower took worker #2, the explore after it named #2, and
        // the site stood empty. Only when nobody else can build is such a one taken.
        const named = this._namedInReply || new Set();
        let pick = engineer ? { engineer, restore: false }
            : game.pickBuilder(ai, { x, z }, { forceBorrow: true, skip: u => justSent(u) || named.has(Number(u.handle)) });
        if (pick.error && named.size) pick = game.pickBuilder(ai, { x, z }, { forceBorrow: true, skip: justSent });
        if (pick.error === 'no_workers') {
            this.outcome('log.out.noWorkersBuild', { buildingType });
            return `[ERROR] You have no workers to build ${buildingType}.`;
        }
        const scoutsKept = ai.units.filter(u => u.type === 'worker' && u.health > 0 && justSent(u)).length;
        if (pick.error === 'no_idle' && scoutsKept) {
            this.outcome('log.out.noWorkersScouting', { n: scoutsKept });
            return `[ERROR] ${buildingType}: no worker available. ${scoutsKept} ${scoutsKept === 1 ? 'was' : 'were'} sent to scout earlier this turn and ${scoutsKept === 1 ? 'is' : 'are'} not pulled back; the rest are constructing or fighting.`;
        }
        if (pick.error === 'no_idle') {
            this.outcome('log.out.noWorkerIdleBuild', { buildingType });
            return `[ERROR] ${buildingType}: no worker available. All are constructing or fighting; neither is ever pulled.`;
        }

        // Measured before applyBuilder sends it walking, and reported below when it is
        // material: the reply used to quote the build time alone, so a builder with a
        // long trek ahead of it was announced as "~25s" and then took minutes, with
        // nothing in the answer to explain the gap.
        // pick.restore is set only when the builder was pulled off a task, so its
        // absence means this build just spent an idle hand.
        if (!pick.restore && !pick.engineer) this.noteIdleTaken(ai, 1);
        const walkSecs = (pick.worker || pick.engineer) ? this.travelEtaSec(pick.worker || pick.engineer, x, z) : 0;
        ai.resources.spendResources(price);
        if (controller) {
            const mine = controller._builtThisTurn || (controller._builtThisTurn = {});
            mine[buildingType] = (mine[buildingType] || 0) + 1;
        }
        // Place a construction site and send the chosen worker to build it (pop bonus
        // is granted on completion via game.completeConstruction).
        const building = createBuilding(buildingType, x, z, ai.id, ai.civilization, { underConstruction: true, age: ai.age });
        // Returned if destroyed before its engineer begins (b1110): game.refundUnstartedSite.
        if (pick.engineer) building._prepaid = { ...price };
        ai.buildings.push(building);
        game.renderer.addBuilding(building);
        if (pick.engineer) game.sendEngineer(pick.engineer, building, 'building');
        else {
            if (pick.worker) pick.worker._orderToken = ++this._orderSeq;
            game.applyBuilder(pick, building);
        }

        console.log(`[OpenAIAI] ${ai.id}: Started ${buildingDef.name} at (${Math.round(x)}, ${Math.round(z)})`);
        const secs = this.realSecs(building.buildTime || 10000);
        this.outcome('log.out.buildStarted', { buildingName: buildingDef.name, x: Math.round(x), z: Math.round(z), secs });
        // The old build_wonder reply ended "defend it, rivals will rush it!" — an order
        // with an exclamation mark. The hold time is the part that was a fact.
        const tail = (walkSecs >= 5 ? ` The builder is ~${walkSecs}s of walking away, so construction begins after it arrives.` : '')
            + (isWonderBuild
            // Raw seconds, for the same reason as gameStats.wonderRequired above: by
            // the time this sentence is true the match is already back at 1x.
            ? ` This is your Wonder: once complete it must stand for ${(game.wonderRequired || 600)}s for you to win the match.`
            : '');
        // In a formation it leaves it and comes back; on no order it walks there and stays
        // (b1110). The reply said "leaves its formation ... returns to its place" for both,
        // and an engineer trained at the academy, with no formation, stood by its finished
        // trebuchet 20 from an enemy tower until it was shot (asp67's match of 24 October).
        const who = !pick.engineer ? '' : pick.engineer._standingOrder
            ? `engineer #${pick.engineer.handle} leaves its formation to build it (~${secs}s) and returns to its place after.`
            : `engineer #${pick.engineer.handle} walks there from (${Math.round(pick.engineer.x)}, ${Math.round(pick.engineer.z)}) to build it (~${secs}s) and stays by the trebuchet after.`;
        if (pick.engineer)
            return `OK - Construction of "${buildingType}" started at (${Math.round(x)}, ${Math.round(z)}); ${who} Its cost is returned if the site is destroyed before the engineer begins.${tail}`;
        // The builder is named (b1453): a seat sent worker #11 to scout two commands after
        // the harness had picked #11 to build, and could not know it was the same one.
        return pick.restore
            ? `OK - Construction of "${buildingType}" started at (${Math.round(x)}, ${Math.round(z)}); worker #${pick.worker.handle} was pulled off ${pick.wasDoing || 'its task'} to build (~${secs}s) and will return afterwards${pick && pick.wasDoing === 'scouting' ? ' — that scout will NOT reach the tile you sent it to' : ''}.${tail}`
            : `OK - Construction of "${buildingType}" started at (${Math.round(x)}, ${Math.round(z)}); idle worker #${pick.worker.handle} is building it (~${secs}s).${tail}`;
    }

    // Placement validation: nudge (x, z) until it keeps a walkable gap to EVERY
    // existing building (11 to Town Centers/Wonders, 9 otherwise) and stays outside
    // every live resource node's clearance ring. Up to 40 nudge attempts; returns
    // {x, z} or null. The Wonder used to skip validation entirely and could land on
    // top of the base.
    // The rules' building gap (Game.buildingGap: Wonders and tower spacing) when the
    // rules are loaded; the plain gap where they are not (a harness loaded on its own).
    static buildingGap(base, newType, newIsWonder, b) {
        return (typeof Game !== 'undefined' && Game.buildingGap) ? Game.buildingGap(base, newType, newIsWonder, b) : base;
    }
    static towerSpacing() { return (typeof Game !== 'undefined' && Game.TOWER_SPACING) || 15; }
    findClearSpot(ai, game, buildingType, isWonderBuild, x, z) {
        const reqGap = b => OpenAIAIManager.buildingGap((b.type === 'town_center' || b.isWonder) ? 11 : 9, buildingType, isWonderBuild, b);
        const resClr = game.resourceClearance(buildingType, isWonderBuild);
        let valid = false;
        let attempts = 0;
        while (!valid && attempts < 40) {
            valid = true;
            const allBuildings = [...ai.buildings, ...game.player.buildings, ...game.aiManager.aiPlayers.flatMap(a => a.buildings)];
            for (const b of allBuildings) {
                const dx = x - b.x;
                const dz = z - b.z;
                const need = reqGap(b);
                const d = Math.sqrt(dx * dx + dz * dz);
                if (d < need) {
                    valid = false;
                    const dd = d || 1;
                    x = b.x + (dx / dd) * (need + 1) + (game.rand(ai, 'build-site') - 0.5) * 3;
                    z = b.z + (dz / dd) * (need + 1) + (game.rand(ai, 'build-site') - 0.5) * 3;
                    break;
                }
            }
            // Ashore. The nudges above push a candidate away from buildings and
            // nodes with no idea where the coast is, so a crowded base could walk a
            // site straight off the edge on its own -- the explicit-target check
            // upstream would never see it, because the model never named this spot.
            const T = game.terrain;
            if (valid && T && T.isWalkable && !T.isWalkable(x, z)) {
                valid = false;
                if (T.clampToLand) {
                    const c = T.clampToLand(x, z);
                    // A little inland of the waterline, not exactly on it, so the next
                    // pass has room to nudge without falling straight back out.
                    x = c.x * 0.98; z = c.z * 0.98;
                }
            }
            if (!valid) { attempts++; continue; }
            // Resource exclusion: shove the candidate out of any node's clearance ring.
            const nodes = (game.terrain && game.terrain.resources) || [];
            for (const r of nodes) {
                if (r.amount !== undefined && r.amount <= 0) continue;
                const dx = x - r.x;
                const dz = z - r.z;
                const d = Math.sqrt(dx * dx + dz * dz);
                if (d < resClr) {
                    valid = false;
                    const dd = d || 1;
                    x = r.x + (dx / dd) * (resClr + 1) + (game.rand(ai, 'build-site') - 0.5) * 3;
                    z = r.z + (dz / dd) * (resClr + 1) + (game.rand(ai, 'build-site') - 0.5) * 3;
                    break;
                }
            }
            attempts++;
        }
        return valid ? { x, z } : null;
    }

    // One candidate, judged in place (no nudging): far enough from every building,
    // outside every live node's clearance ring, and on solid map ground.
    // Constants mirror findClearSpot — keep the two in sync.
    isSpotClear(ai, game, buildingType, isWonderBuild, x, z) {
        if (game.clampToMap) {
            const c = game.clampToMap(x, z);
            if (Math.abs(c.x - x) > 0.5 || Math.abs(c.z - z) > 0.5) return false; // off-map
        }
        const reqGap = b => OpenAIAIManager.buildingGap((b.type === 'town_center' || b.isWonder) ? 11 : 9, buildingType, isWonderBuild, b);
        const allBuildings = [...ai.buildings, ...game.player.buildings, ...game.aiManager.aiPlayers.flatMap(a => a.buildings)];
        for (const b of allBuildings) {
            if (WarMath.hypot(x - b.x, z - b.z) < reqGap(b)) return false;
        }
        const resClr = game.resourceClearance(buildingType, isWonderBuild);
        for (const r of (game.terrain && game.terrain.resources) || []) {
            if (r.amount !== undefined && r.amount <= 0) continue;
            if (WarMath.hypot(x - r.x, z - r.z) < resClr) return false;
        }
        return true;
    }

    // Resolve an optional { type: count } selection into concrete units for a
    // move/attack order. No map → the WHOLE army (all non-worker units). With a
    // map, take the `count` units of each named type CLOSEST to (dx,dz) — clamp
    // to what the player actually owns and skip types it doesn't, reporting the
    // delta in `note`; never hard-fail on a too-big count or an unowned type.
    // Types match a unit's specific id-type ("champion") OR its category
    // ("cavalry"), like delete_unit. Support units (priests) are split out so
    // callers escort them rather than send them to fight. Because the no-map
    // case returns every priest in `support`, escortSupportUnits(sel.support,…)
    // escorts the whole clergy on a full-army order and only the named priests
    // on a detachment — no special-casing needed.
    selectOrderedUnits(ai, unitsMap, dx, dz, ids) {
        // Workers are a THIRD bucket, not combat: move_units takes them along, attack
        // never does. Naming "worker" explicitly is how a model puts a unit on an
        // exact spot now that explore works in whole tiles — but omitting "units"
        // still means the army alone, so a bare move order never drags the economy
        // across the map.
        const split = (arr) => ({
            combat: arr.filter(u => u.type !== 'worker' && u.unitType !== 'support' && u.unitType !== 'siege'),
            support: arr.filter(u => u.type !== 'worker' && u.unitType === 'support'),
            workers: arr.filter(u => u.type === 'worker'),
            // A trebuchet on wheels (b1110): its own bucket, as it never fights. A whole-army
            // order takes it along with the rest (it was left home until asp67 asked for it
            // to march with the army, which then goes at its pace).
            siege: arr.filter(u => u.unitType === 'siege')
        });
        // Explicit handles win outright. "the nearest N of this type" cannot express
        // "that one", which is how a model that had correctly found its dying crossbowman
        // and an idle healer ended up moving a different, healthy crossbowman that was
        // already standing at the temple — and reissuing the same order, because nothing
        // in the reply said which unit had moved.
        if (Array.isArray(ids) && ids.length) {
            const byHandle = new Map();
            ai.units.forEach(u => { if (u.health > 0) byHandle.set(Number(u.handle), u); });
            const picked = [], missing = [];
            ids.forEach(raw => {
                const n = Number(raw);
                const u = byHandle.get(n);
                if (u) { if (!picked.includes(u)) picked.push(u); } else missing.push(raw);
            });
            let note = '';
            // A handle is never reused, so an unknown one is a unit that DIED rather than
            // a different unit wearing its number. Say that, instead of quietly moving
            // whoever happens to be nearby.
            if (missing.length) note = ` (no longer yours or already dead: ${missing.join(', ')})`;
            note += this.engineerJobNote(picked);
            // missing/alive travel with the selection so a caller can tell "some of the
            // named units died" from "all of them did". They are different situations
            // and only one of them is the model's mistake.
            return Object.assign(split(picked), { note, missing, alive: picked.length });
        }
        const hasMap = unitsMap && typeof unitsMap === 'object' && !Array.isArray(unitsMap) && Object.keys(unitsMap).length > 0;
        if (!hasMap) {
            // Trebuchets included (b1110, asp67): one left home by every army order was
            // moved by the seat on its own, and died alone.
            const army = ai.units.filter(u => u.type !== 'worker' && u.health > 0);
            return Object.assign(split(army), { note: this.engineerJobNote(army) });
        }
        const live = ai.units.filter(u => u.health > 0);

        const chosen = new Set();
        const clamped = [], skipped = [];
        for (const rawType of Object.keys(unitsMap)) {
            const type = String(rawType).trim().toLowerCase();
            const want = Math.floor(Number(unitsMap[rawType]));
            if (!Number.isFinite(want) || want <= 0) { skipped.push(`${rawType} (bad count)`); continue; }
            const pool = live.filter(u => !chosen.has(u) &&
                ((u.type || '').toLowerCase() === type || (u.unitType || '').toLowerCase() === type));
            if (!pool.length) { skipped.push(`${rawType} (own none)`); continue; }
            pool.sort((a, b) => WarMath.hypot(a.x - dx, a.z - dz) - WarMath.hypot(b.x - dx, b.z - dz));
            const take = Math.min(want, pool.length);
            if (want > pool.length) clamped.push(`${rawType} ${want}->${pool.length}`);
            for (let i = 0; i < take; i++) chosen.add(pool[i]);
        }
        let note = '';
        if (clamped.length) note += ` (clamped to what you own: ${clamped.join(', ')})`;
        if (skipped.length) note += ` (skipped: ${skipped.join(', ')})`;
        note += this.engineerJobNote([...chosen]);
        return Object.assign(split([...chosen]), { note });
    }

    // An engineer finishes a trebuchet site before anything else but a fight (b1110,
    // asp67: "Engineers should always finish build sites in their vicinity first before
    // anything else, except retaliation"). An order that takes one on a job keeps it on
    // the job: it joins the order's group and takes its slot when the trebuchet stands.
    // asp67 had watched one stand in its formation beside an unstarted site -- the
    // army's next order had swept it back in as an infantryman, and the job was gone
    // without a word.
    static engineerOnJob(u) {
        return typeof Game !== 'undefined' && !!Game.engineerBusy && Game.engineerBusy(u);
    }
    engineerJobNote(units) {
        const eng = (units || []).filter(u => OpenAIAIManager.engineerOnJob(u));
        if (!eng.length) return '';
        const one = eng.length === 1;
        return ` (${eng.map(u => 'engineer #' + u.handle).join(', ')} finish${one ? 'es its' : ' their'} trebuchet first, then join${one ? 's' : ''} this order)`;
    }

    // "crossbowman #183 from (305, -30)" for one unit; a capped list for several. Capped
    // because a whole-army order can carry ninety units and the point is that the model
    // can check the pick, not that it re-reads its own roster.
    describeMoved(units) {
        if (!units.length) return '0 unit(s)';
        if (units.length === 1) {
            const u = units[0];
            return `${u.type} #${u.handle} from (${Math.round(u.x)}, ${Math.round(u.z)})`;
        }
        const CAP = 6;
        const shown = units.slice(0, CAP).map(u => `${u.type} #${u.handle}`).join(', ');
        const rest = units.length - CAP;
        return `${units.length} unit(s) — ${shown}${rest > 0 ? `, and ${rest} more` : ''}`;
    }

    // An order may take the builder off a site; the order stands, and the reply says which
    // site nobody builds any more (b1453). mannedSites before the order, the note after it.
    mannedSites(ai) {
        return ai.buildings.filter(b => b.underConstruction && b.health > 0 && OpenAIAIManager.siteStaffed(ai, b));
    }

    // An idle worker goes to such a site by itself, and the note names it (b1454): "nobody is
    // building there" had a seat spend its next command on a site a worker was walking to.
    leftSitesNote(ai, manned) {
        const left = manned.filter(b => b.underConstruction && b.health > 0 && !OpenAIAIManager.siteStaffed(ai, b));
        if (!left.length) return '';
        const next = left.find(b => !isTrebuchetBuilding(b.type));   // a trebuchet waits for an engineer
        const hand = next && this.game.idleHandFor(ai, next);
        return ` This took the builder off: ${left.map(b => `${b.type} at (${Math.round(b.x)}, ${Math.round(b.z)})`).join(', ')}. Nobody is building there now`
            + (hand ? `; your idle worker #${hand.handle} at (${Math.round(hand.x)}, ${Math.round(hand.z)}) goes ${left.length > 1 ? `to the ${next.type} ` : ''}by itself.` : '.');
    }

    // Every unit the commands of one reply name by number.
    static unitsNamedIn(cmds) {
        const ids = (cmds || []).flatMap(c => (c && c.params && Array.isArray(c.params.unitIds)) ? c.params.unitIds : []);
        return new Set(ids.map(Number).filter(Number.isFinite));
    }

    // Human-readable tally of a player's non-worker force, for mismatch feedback.
    // Every handle the model named is dead. That is the targetGone situation exactly:
    // the ids WERE in friendlyUnits in the state this seat read, and the units died
    // while it was thinking, so no snapshot could have warned it.
    //
    // Deliberately does NOT suggest dropping unitIds to send whatever is left. The
    // model named those units; the ones still standing may be reserved for a different
    // order in the same turn, and auto-substituting is the harness deciding who fights.
    // Idle military auto-defend anyway. It states the facts and stops.
    // A paced body with a trebuchet behind it stands until the trebuchet has caught up
    // (game.moveSpeedOf, b1110), and the reply says so (asp67): "~Ns to arrive" was
    // already the whole march, set by the trebuchet, but nothing said why the rest of
    // the army stood still.
    siegeWaitNote(units, tx, tz, pace) {
        if (!pace || !pace.applied) return '';
        const live = (units || []).filter(u => u && u.health > 0);
        const siege = live.filter(u => u.unitType === 'siege'), rest = live.filter(u => u.unitType !== 'siege');
        if (!siege.length || !rest.length) return '';
        const far = Math.max(...rest.map(u => WarMath.hypot(u.x - tx, u.z - tz)));
        const behind = siege.filter(u => WarMath.hypot(u.x - tx, u.z - tz) > far + 3);
        if (!behind.length) return '';
        return ` The others stand until ${behind.map(u => u.type + ' #' + u.handle).join(', ')} ${behind.length === 1 ? 'has' : 'have'} caught up, then march at ${behind.length === 1 ? 'its' : 'their'} pace.`;
    }

    // The trebuchets an attack takes along, said (b1110): they are not in the count of
    // units attacking, and the reply named only the fighters and the priests.
    siegeAlongNote(siege) {
        if (!siege || !siege.length) return '';
        return ` ${siege.map(u => u.type + ' #' + u.handle).join(', ')} go${siege.length === 1 ? 'es' : ''} with them; a trebuchet throws only at towers.`;
    }

    // attack_target naming only trebuchets on wheels (b1110). They have no attack: they
    // throw at enemy towers by themselves, once they stand within reach.
    // `note` names the units of the order that died before it landed (b1110): in asp67's
    // match of 24 October (17:24) two archers and a trebuchet were named, the archers
    // fell meanwhile, and the refusal spoke of the trebuchet alone.
    siegeCannotAttack(note = '') {
        this.outcome('log.out.siegeCannotAttack', {});
        return `[ERROR] A trebuchet does not attack: it throws by itself at any enemy tower within its range once it stands still. Move it there with move_units.${note}`;
    }

    orderedUnitsGone(ai, missing) {
        this.outcome('log.out.orderedUnitsGone', { ids: missing.join(', ') });
        return `[ERROR] Every unit you named is gone: ${missing.join(', ')} died between the state you read `
             + `and this command. Nothing was executed and this does not count against you. Handles are never `
             + `reused, so one that is missing always means that unit died. Your surviving military: `
             + `${this.forceComposition(ai)}.`;
    }

    // Did the model name handles, and did every one of them turn out to be gone?
    allNamedUnitsGone(unitIds, sel) {
        return Array.isArray(unitIds) && unitIds.length > 0
            && sel && (sel.alive === 0) && (sel.missing || []).length > 0;
    }

    forceComposition(ai) {
        const counts = {};
        ai.units.forEach(u => { if (u.type !== 'worker' && u.health > 0) counts[u.type] = (counts[u.type] || 0) + 1; });
        const parts = Object.entries(counts).map(([t, n]) => `${t}×${n}`);
        return parts.length ? parts.join(', ') : '(no military)';
    }

    executeMoveUnits(ai, game, unitsMap, targetX, targetZ, unitIds, matchSpeed, formation, mode='march', targets='any') {
        // Coded (b1049): a mode or targets that does not exist is a reference error -- it
        // was refused with the right text but no code, so the Bench counted it uncoded.
        if(!['march','scout','guard','hold','patrol'].includes(mode)||!['any','military'].includes(targets)){
            this.outcome('log.out.moveBadMode', { mode: String(mode), targets: String(targets) });
            return '[ERROR] mode must be march, scout, guard, hold or patrol; targets must be any or military.';
        }
        // Validate the destination first so bad coords never strand units at NaN.
        const mx = Number(targetX), mz = Number(targetZ);
        if (!Number.isFinite(mx) || !Number.isFinite(mz)) {
            this.outcome('log.out.moveNeedsCoords', {});
            return `[ERROR] move_units needs numeric "targetX" and "targetZ" (map coordinates inside map.bounds). Got targetX=${JSON.stringify(targetX)}, targetZ=${JSON.stringify(targetZ)}.`;
        }
        // Keep the destination on solid ground (no marching into the ocean).
        ({ x: targetX, z: targetZ } = game.clampToMap(mx, mz));

        // Optional {type:count} detachment; a move order repositions the whole
        // named force, priests included (they come along on a move as always).
        const sel = this.selectOrderedUnits(ai, unitsMap, targetX, targetZ, unitIds);
        const unitsToMove = [...sel.combat, ...sel.support, ...sel.workers, ...(sel.siege || [])];
        if (unitsToMove.length === 0) {
            if (this.allNamedUnitsGone(unitIds, sel)) return this.orderedUnitsGone(ai, sel.missing);
            const ownsMilitary = ai.units.some(u => u.type !== 'worker' && u.health > 0);
            if (ownsMilitary) {
                this.outcome('log.out.moveNoMatch', {});
                return `[ERROR] move_units matched none of your units${sel.note}. Name unit types you actually own (e.g. {"champion":3}, or {"worker":1} to place a worker exactly), or omit "units" to move your whole army. Your military: ${this.forceComposition(ai)}.`;
            }
            // Two different mistakes shared one sentence. A model that NAMED a type
            // it no longer owns was told how omitting "units" behaves — advice about
            // a call it did not make. One asked for {"militia":1} with its last
            // militia dead and got a lecture on omission while 93 workers stood idle
            // beside it, which was the only piece of the answer that mattered.
            const named = (unitsMap && Object.keys(unitsMap).length > 0)
                || (Array.isArray(unitIds) && unitIds.length > 0);
            const workers = ai.units.filter(u => u.type === 'worker' && u.health > 0).length;
            const alt = workers
                ? `Name {"worker":N} to move workers instead — you have ${workers}`
                : `Train military units first`;
            this.outcome('log.out.noMilitaryMove', {});
            return named
                ? `[ERROR] move_units matched none of your units: you have no military units left${sel.note}. ${alt}.`
                : `[ERROR] You have no military units to move — omitting "units" moves your army, and you have none. ${alt}.`;
        }

        // A shape only holds if everyone keeps pace, so asking for one asks for the
        // pace too -- unless the model said otherwise, in which case it said otherwise.
        const form = this.applyFormation(game, unitsToMove, targetX, targetZ, formation);
        const pace = this.applyMatchSpeed(unitsToMove, matchSpeed || (form.applied ? 'slowestUnit' : ''));

        // One token for the whole order, minted here rather than inside the loop. Per
        // unit it still did its original job -- a unit whose token changed has left its
        // old attack report -- but it also made every unit its own group, and the state
        // reported a move of three workers as three marches of one.
        const orderToken = ++this._orderSeq;
        const manned = this.mannedSites(ai);
        let eta = 0;
        unitsToMove.forEach(unit => {
            if (OpenAIAIManager.engineerOnJob(unit)) { unit._orderToken = orderToken; return; }   // finishes first (b1110)
            game.clearRetaliation(unit);
            // A worker may be carrying, mid-harvest, or standing on a farm. Setting
            // task=null alone would leave the farm's assignedWorker pointing at a unit
            // that has walked away, so the farm would look manned and grow nothing.
            if (unit.type === 'worker') this.releaseUnitForOrders(unit);
            unit.isMoving = true;
            // Each unit walks to its OWN slot, so the group arrives as a shape rather
            // than as everybody converging on one point. Clamped: a slot off the edge
            // of the map is not somewhere a unit can stand.
            // clampSlot ALWAYS, not only when a formation supplied an offset. Without a
            // formation the raw point went straight through, so "move my worker to my
            // Town Center" -- which is what a model types when it means "go build it" --
            // aimed the unit at a spot inside a building. The mover then walked it in
            // while the renderer's clearance push shoved it out, once per frame, and a
            // worker spent a minute shivering on the ring before anything broke the tie.
            // A lone unit is not entitled to stand somewhere a formation slot may not.
            const off = form.offsets && form.offsets.get(unit);
            const dest = game.clampSlot(targetX + (off ? off.x : 0), targetZ + (off ? off.z : 0));
            unit.targetX = dest.x;
            unit.targetZ = dest.z;
            // Measured to the SLOT, which is the trip this unit is actually making.
            eta = Math.max(eta, this.travelEtaSec(unit, dest.x, dest.z));
            // Where this unit was SENT, so the state can publish the walk that is
            // still running. Self-expiring: any later order overwrites targetX/targetZ,
            // and the reader below only counts a unit whose target still matches this.
            unit._moveOrderTo = { x: dest.x, z: dest.z };
            unit.formationOffset = null;   // a plain move has no target to approach
            unit.formationGroup = null;
            unit.isAttacking = false;
            unit.attackTarget = null;
            unit.attackMove = null;
            unit.task = null;
            unit._orderToken = orderToken;
        });

        game.setStandingOrder?.(this,ai,unitsToMove,{x:targetX,z:targetZ},{mode,targets,formation,matchSpeed});
        console.log(`[OpenAIAI] ${ai.id}: Moving ${unitsToMove.length} units to (${Math.round(targetX)}, ${Math.round(targetZ)})`);
        this.outcome('log.out.moveUnits', { count: unitsToMove.length, x: Math.round(targetX), z: Math.round(targetZ), eta });
        // Naming the units is what makes a wrong pick VISIBLE. Without it the reply for
        // moving the wrong crossbowman and the right one are the same sentence, so a model
        // has no way to notice and simply reissues.
        return `OK - ${mode}: Moving ${this.describeMoved(unitsToMove)} to (${Math.round(targetX)}, ${Math.round(targetZ)})${sel.note}${form.note}${pace.note}${this.siegeWaitNote(unitsToMove, targetX, targetZ, pace)} — ~${eta}s to arrive.${this.leftSitesNote(ai, manned)}`;
    }

    wasShownTarget(ai, targetId) {
        const active = this._activeController && this._activeController.aiPlayer === ai ? this._activeController : null;
        if (active && active._shownTargetIds) return active._shownTargetIds.has(String(targetId));
        const ctrl = this.aiControllers.find(c => c.aiPlayer === ai);
        return !!(ctrl && ctrl._shownTargetIds && ctrl._shownTargetIds.has(String(targetId)));
    }

    targetOutOfSight(ai, targetId) {
        const mem = ai._unitMemory && ai._unitMemory.get(String(targetId));
        this.outcome('log.out.targetOutOfSight', { targetId });
        const where = mem ? ` It was last seen at (${Math.round(mem.x)}, ${Math.round(mem.z)}), ${Math.max(0, Math.round(this.game.realSecsSince(mem.at)))}s ago: targetX/targetZ there sends an attack-move that fights whatever is still there.`
            : ' targetX/targetZ sends an attack-move that fights whatever is there.';
        return `[ERROR] "${targetId}" is out of your sight. targetId names only an enemy unit you can see now ("visible": true) or a building.${where}`;
    }

    executeAttackTarget(ai, game, targetId, unitsMap, unitIds, matchSpeed, formation) {
        // Find target in all units and buildings
        let target = null;
        target = game.getAllUnits().find(u => (u.id || '') === targetId);
        if (!target) {
            target = game.getAllBuildings().find(b => (b.id || '') === targetId && (ai.buildings.includes(b) || !(typeof Game !== 'undefined' && Game.hiddenSite && Game.hiddenSite(b))));
        }

        if (!target) {
            // Was it there when the model decided? The state it answered is the only
            // fair reference. A unit it read, aimed at, and lost while it was thinking
            // is the harness's timing, not the model's error — the old message even
            // told it to go and read the very list it had just read correctly.
            const wasShown = this.wasShownTarget(ai, targetId);
            const mem = ai._unitMemory && ai._unitMemory.get(String(targetId));
            if (!wasShown && mem) return this.targetOutOfSight(ai, targetId);
            const ctrlR = this.aiControllers.find(c => c.aiPlayer === ai);
            const remembered = !!(ctrlR && ctrlR._rememberedTargetIds && ctrlR._rememberedTargetIds.has(String(targetId)));
            if (wasShown && remembered) {
                this.outcome('log.out.targetGone', { targetId });
                return `[ERROR] "${targetId}" is no longer there: you remembered it, out of sight, and it has fallen since you last saw it. Nothing was executed and this does not count against you. targetX/targetZ sends an attack-move that fights whatever stands there now.`;
            }
            if (wasShown) {
                console.log(`[OpenAIAI] ${ai.id}: Target "${targetId}" died before the order landed`);
                this.outcome('log.out.targetGone', { targetId });
                return `[ERROR] That target was gone before your order landed — it died in the seconds between the state you read and this command. Nothing was executed and this does not count against you. Targets you can see may die while you think. targetId names one exact entity; targetX/targetZ sends an attack-move that fights whatever is there.`;
            }
            console.log(`[OpenAIAI] ${ai.id}: Target "${targetId}" not found`);
            this.outcome('log.out.targetNotFound', { targetId });
            return `[ERROR] Target "${targetId}" not found.`;
        }

        // A unit out of sight is a last-seen spot, not a lock (b1042). By id the army would
        // follow it through the fog to wherever it went, which no scout told the seat; and
        // answering "not found" for a remembered one that died unseen would tell it that.
        // In sight in the state it answered is honoured as before: the unit walking off
        // while the model thought is the harness's timing.
        if (!this.isOwnedByAI(target, ai) && !(BUILDING_DEFS[target.type] || target.isWonder) && !this.wasShownTarget(ai, targetId)
            && !this.visionTestFor(ai, game)(target.x, target.z)) {
            return this.targetOutOfSight(ai, targetId);
        }

        // Friendly-fire guard: a model must not attack its own units/buildings.
        if (this.isOwnedByAI(target, ai)) {
            console.log(`[OpenAIAI] ${ai.id}: Refused self-attack on "${target.name || target.type}"`);
            this.outcome('log.out.targetIsOwn', { target: target.name || target.type });
            return `[ERROR] Target "${target.type}" is your own ${target.type}.`;
        }

        // Optional {type:count} detachment closest to the target; no map → the
        // whole combat force. Support units are split out to escort, not fight.
        const sel = this.selectOrderedUnits(ai, unitsMap, target.x, target.z, unitIds);
        const unitsToAttack = sel.combat;

        if (unitsToAttack.length === 0) {
            if (this.allNamedUnitsGone(unitIds, sel)) return this.orderedUnitsGone(ai, sel.missing);
            if ((sel.siege || []).length) return this.siegeCannotAttack(sel.note);
            console.log(`[OpenAIAI] ${ai.id}: No units to attack with`);
            const ownsCombat = ai.units.some(u => u.type !== 'worker' && u.unitType !== 'support' && u.health > 0);
            if (ownsCombat) {
                this.outcome('log.out.attackNoMatch', {});
                return `[ERROR] attack matched none of your COMBAT units${sel.note}. Your military: ${this.forceComposition(ai)}.`;
            }
            const priestNote = ai.units.some(u => u.unitType === 'support')
                ? ' Priests never fight — on an attack they escort your army and heal, but you have no COMBAT units to send.' : '';
            this.outcome('log.out.noMilitaryAttack', {});
            return `[ERROR] No military units available to attack.${priestNote}`;
        }

        // The clergy marches in the shape with everyone else. They are still split out
        // of unitsToAttack -- a priest never engages -- but a body that walks together
        // has to be SHAPED together, and escorting them separately left them wandering
        // to a random spot within two units of the target while the army formed up.
        const marching = unitsToAttack.concat((sel.support || []).filter(u => u && u.health > 0), (sel.siege || []).filter(u => u && u.health > 0));
        const form = this.applyFormation(game, marching, target.x, target.z, formation);
        const pace = this.applyMatchSpeed(marching, matchSpeed || (form.applied ? 'slowestUnit' : ''));
        // One token for the whole order, minted here rather than inside the loop. Per
        // unit it still did its original job -- a unit whose token changed has left its
        // old attack report -- but it also made every unit its own group, and the state
        // reported one army marching on one target as N marches of one unit.
        const orderToken = ++this._orderSeq;
        unitsToAttack.forEach(unit => {
            if (OpenAIAIManager.engineerOnJob(unit)) { unit._orderToken = orderToken; return; }   // finishes first (b1110)
            game.clearRetaliation(unit); // a fresh model order overrides the reflex
            unit.isAttacking = true;
            unit.attackTarget = target;
            // These units aim at the TARGET, not at targetX, so a slot cannot be baked
            // into a destination the way a plain move's is. It rides along instead and
            // updateCombat aims at target+slot until the unit is close enough to fight,
            // where it is dropped -- the shape is the approach and nothing more.
            unit.formationOffset = (form.offsets && form.offsets.get(unit)) || null;
            // attack-move: if the target dies or slips away, keep pushing to its
            // last position and aggro whatever's nearby (enemies move).
            unit.attackMove = { x: target.x, z: target.z };
            unit.attackTimer = 0;
            unit.isMoving = true;
            unit.targetX = target.x;
            unit.targetZ = target.z;
            unit.task = null;
            unit._orderToken = orderToken;
        });
        // Priests march along as healers (never engage) — the whole clergy on a
        // full-army order, only the named priests on a detachment.
        const escorted = game.escortSupportUnits(sel.support, target.x, target.z);
        const escortNote = escorted ? ` ${escorted} priest(s) escort to heal (they stand back, never engage).` : '';
        // standing-orders.js holds a Wonder order to the Wonder: nothing on the way is
        // picked on, only what attacks the army is answered. Said, so the model knows
        // why its army walked past a villager.
        const wonderNote = target.isWonder ? ' A Wonder is their only target: on the way they fight back only against what attacks them.' : '';
        const siegeNote = this.siegeAlongNote((sel.siege || []).filter(u => u && u.health > 0));
        game.setStandingOrder?.(this,ai,marching,{x:target.x,z:target.z},{mode:'march',target,formation,matchSpeed});

        console.log(`[OpenAIAI] ${ai.id}: ${unitsToAttack.length} units attacking "${target.name || target.type}"`);
        this.outcome('log.out.attackDispatched', { count: unitsToAttack.length, target: target.name || target.type });
        // "attacking" was a lie for as long as the walk takes. Setting isAttacking only
        // gives the order; the units then cross the map, and a model told "37 units
        // attacking" reads the absence of damage as a tough enemy rather than as an army
        // that has not arrived. The position branch of this same action has always said
        // "attack-moving (~Ns)" — this one said the fight had started.
        //
        // Same threshold the arrival resolver uses (ENGAGE = 30), so "engaging" here and
        // "engaged" there mean the same thing.
        const nearest = unitsToAttack.reduce((best, u) => {
            const d = WarMath.hypot(u.x - target.x, u.z - target.z);
            return (best === null || d < best.d) ? { u, d } : best;
        }, null);
        // A tower with trebuchets in the order (b1110): the army stands off while they throw,
        // so "engaging ... in contact range" would tell the model the opposite of what
        // happens (asp67's match of 24 October, 23:14, was told it at 27-35 from the tower).
        if (target.type === 'tower' && (sel.siege || []).some(u => u && u.health > 0)) {
            this.outcome('log.out.attackDispatched', { count: unitsToAttack.length, target: target.name || target.type });
            return `OK - ${unitsToAttack.length} unit(s) ORDERED against "${target.type}": they stand off out of its reach while the trebuchets throw, and attack it once the trebuchets have fallen.${sel.note}${form.note}${pace.note}${this.siegeWaitNote(marching, target.x, target.z, pace)}${escortNote}${siegeNote}`;
        }
        // The type, as the state lists it, not target.name: that is the German source string,
        // and English seats were told "engaging Tribok" (b1450).
        const inContact = nearest && nearest.d <= 30;
        if (inContact) {
            this.outcome('log.out.attackEngaging', { count: unitsToAttack.length, target: target.name || target.type });
            return `OK - ${unitsToAttack.length} unit(s) engaging "${target.type}" — they are already in contact range.${sel.note}${pace.note}${escortNote}${siegeNote}${wonderNote}`;
        }
        // The LAST unit to arrive, not the NEAREST one. Quoting the closest unit's eta
        // for a force spread across the map promises the moment the fight STARTS as
        // though it were the moment the army is there -- and a model that reissues on
        // that clock is reissuing at its vanguard while the rest is still walking.
        const eta = unitsToAttack.reduce((m, u) => Math.max(m, this.travelEtaSec(u, target.x, target.z)), 0);
        this.outcome('log.out.attackMarching', { count: unitsToAttack.length, target: target.name || target.type, eta });
        // "You will be told when they arrive" outlived the thing that told them, and
        // a promise the harness no longer keeps is worse than no promise. The clock is
        // in "ordersInProgress" now, and it counts down every turn instead of once.
        return `OK - ${unitsToAttack.length} unit(s) ORDERED to attack "${target.type}" and now MARCHING there (~${eta}s). They have not fought anything yet.${sel.note}${form.note}${pace.note}${this.siegeWaitNote(marching, target.x, target.z, pace)}${escortNote}${siegeNote}${wonderNote}`;
    }

    executeAttackPosition(ai, game, targetX, targetZ, unitsMap, unitIds, matchSpeed, formation) {
        const controller = this.aiControllers.find(c => c.aiPlayer === ai);

        const mx = Number(targetX), mz = Number(targetZ);
        if (!Number.isFinite(mx) || !Number.isFinite(mz)) {
            this.outcome('log.out.attackNeedsCoords', {});
            return `[ERROR] attack needs numeric "targetX"/"targetZ" (or a "targetId"). Got targetX=${JSON.stringify(targetX)}, targetZ=${JSON.stringify(targetZ)}.`;
        }
        // Keep the attack-move objective on solid ground.
        ({ x: targetX, z: targetZ } = game.clampToMap(mx, mz));
        // clampToMap keeps orders on solid ground, but it did so SILENTLY: a model
        // asking for (400, 100) -- a legal coordinate on the 800x800 map it is told
        // about -- was answered "moving to (370, 100)" with no account of the
        // difference, and could only conclude it had been misunderstood. The margin is
        // real and stays; being quiet about it does not.
        const offNote = (Math.abs(targetX - mx) > 0.5 || Math.abs(targetZ - mz) > 0.5)
            ? ` Your (${Math.round(mx)}, ${Math.round(mz)}) lies outside the area units may be sent to, so the nearest point inside it was used.`
            : '';

        // Optional {type:count} detachment closest to the destination; no map →
        // the whole combat force. Support units split out to escort, not fight.
        const sel = this.selectOrderedUnits(ai, unitsMap, targetX, targetZ, unitIds);
        const unitsToAttack = sel.combat;
        if (unitsToAttack.length === 0) {
            if (this.allNamedUnitsGone(unitIds, sel)) return this.orderedUnitsGone(ai, sel.missing);
            if ((sel.siege || []).length) return this.siegeCannotAttack(sel.note);
            const ownsCombat = ai.units.some(u => u.type !== 'worker' && u.unitType !== 'support' && u.health > 0);
            if (ownsCombat) {
                this.outcome('log.out.attackNoMatch', {});
                return `[ERROR] attack matched none of your COMBAT units${sel.note}. Your military: ${this.forceComposition(ai)}.`;
            }
            const priestNote = ai.units.some(u => u.unitType === 'support')
                ? ' Priests never fight — on an attack they escort your army and heal, but you have no COMBAT units to send.' : '';
            this.outcome('log.out.noMilitaryAttack', {});
            return `[ERROR] No military units available to attack.${priestNote}`;
        }

        // Two rejections stood here: coordinates sitting on a resource node, and
        // coordinates sitting on something of the player's own. Both are gone, because
        // both misread the order. targetX/targetZ is a DESTINATION, not a target --
        // the army marches there and engages whatever it meets on the way and around
        // it. Nothing about that requires an enemy to be standing on the exact point.
        //
        // The refusals were worse than strict, they were wrong about what the model
        // had asked. One live seat sent its army to sweep an unexplored sector for a
        // rival's last two buildings and was told "(-140, 175) is a wood resource node,
        // not an attack target. Workers gather it with assign_workers" -- a lecture
        // about harvesting, in answer to a reconnaissance in force, because a tree
        // happened to grow at the coordinate it named. The order was good and the
        // harness threw it away.
        //
        // Own ground is the same mistake read the other way: attack-moving onto your
        // own Town Center is how you send the army home to defend it, and the seed
        // loop below already skips friendly entities, so nothing is targeted that
        // should not be. What is actually AT the destination is answered on arrival:
        // an empty spot writes "found no target there" into recentEvents.
        //
        // attack_target with a targetId still refuses your own things. That one names
        // a target, and you cannot attack your own.

        // Seed an initial target if an enemy is already near the spot; either way the
        // units attack-MOVE to the location and engage whatever they meet on the way.
        const token = ++this._orderSeq;
        let nearest = null, minDist = 40;
        for (const entity of [...game.getAllUnits(), ...game.getAllBuildings()]) {
            if (this.isOwnedByAI(entity, ai) || entity.health <= 0 || (typeof Game !== 'undefined' && Game.hiddenSite && Game.hiddenSite(entity))) continue;
            const d = WarMath.hypot(entity.x - targetX, entity.z - targetZ);
            if (d < minDist) { minDist = d; nearest = entity; }
        }
        // Shaped and paced as one body with its priests and trebuchets, as the targetId
        // branch does (b1110). This one shaped and paced the fighters alone: in asp67's
        // match of 23 October a Viking order naming its advanced trebuchet was "matched
        // to the slowest: all marching at 1 (engineer pace)", and the army reached the
        // Wonder with the trebuchet 150 behind at 0.32.
        const siegeGoing = (sel.siege || []).filter(u => u && u.health > 0);
        const marching = unitsToAttack.concat((sel.support || []).filter(u => u && u.health > 0), siegeGoing);
        const form = this.applyFormation(game, marching, targetX, targetZ, formation);
        const pace = this.applyMatchSpeed(marching, matchSpeed || (form.applied ? 'slowestUnit' : ''));
        unitsToAttack.forEach(unit => {
            if (OpenAIAIManager.engineerOnJob(unit)) { unit._orderToken = token; return; }   // finishes first (b1110)
            game.clearRetaliation(unit); // a fresh model order overrides the reflex
            unit.isAttacking = true;
            unit.attackTarget = nearest || null;
            const off = (form.offsets && form.offsets.get(unit)) || null;
            // Both branches need it: attackMove for the march when nothing is in the
            // way, formationOffset for the approach when something already is.
            const am = off ? game.clampSlot(targetX + off.x, targetZ + off.z) : { x: targetX, z: targetZ };
            unit.attackMove = { x: am.x, z: am.z };
            unit.formationOffset = off;
            unit.attackTimer = 0;
            unit.isMoving = true;
            unit.targetX = (nearest ? nearest.x : am.x);
            unit.targetZ = (nearest ? nearest.z : am.z);
            unit.task = null;
            unit._orderToken = token;
        });
        if (controller) {
            controller.seat.pendingAttackReports = controller.seat.pendingAttackReports || [];
            controller.pendingAttackReports.push({ token, tx: targetX, tz: targetZ, units: unitsToAttack.slice(), startTime: Date.now() });
        }
        // Priests march along as healers (never engage) — the whole clergy on a
        // full-army order, only the named priests on a detachment.
        const escorted = game.escortSupportUnits(sel.support, targetX, targetZ);
        const escortNote = escorted ? ` ${escorted} priest(s) escort to heal (they stand back, never engage).` : '';
        game.setStandingOrder?.(this,ai,marching,{x:targetX,z:targetZ},{mode:'march',attack:true,formation,matchSpeed});
        // With trebuchets along, a known enemy tower in their reach of the point is
        // besieged first, then the order goes on (b1110, StandingOrders.besiegeGuard).
        const so = game._standingOrders, grp = marching.length ? marching[0]._standingOrder : null;
        const guard = so && grp && so.besiegeGuard ? so.besiegeGuard(grp) : null;
        const guardNote = guard ? ` A tower at (${Math.round(guard.x)}, ${Math.round(guard.z)}) covers that point within your trebuchets' reach: the army besieges it first (the trebuchets throw out of its reach, the soldiers stand beside them) and goes on to (${Math.round(targetX)}, ${Math.round(targetZ)}) once it falls.` : '';

        // The LAST unit to arrive, not the first one in the list. This quoted
        // unitsToAttack[0], so a mixed force was promised its scout cavalry's eta and
        // the model read the missing damage as a tough enemy rather than as an army
        // still walking -- the same lie "units attacking" used to tell, one field over.
        // move_units has always taken the max; these two now agree.
        const eta = unitsToAttack.concat(siegeGoing).reduce((m, u) => Math.max(m, this.travelEtaSec(u, targetX, targetZ)), 0);
        this.outcome('log.out.attackMoving', { count: unitsToAttack.length, x: Math.round(targetX), z: Math.round(targetZ), eta });
        return `OK - ${unitsToAttack.length} unit(s) attack-moving to (${Math.round(targetX)}, ${Math.round(targetZ)}) (~${eta}s).${sel.note}${form.note}${pace.note}${this.siegeWaitNote(marching, targetX, targetZ, pace)}${escortNote}${this.siegeAlongNote(siegeGoing)}${offNote}${guardNote}`;
    }

    // Each frame, close out open attack-move orders once they resolve.
    //
    // Only two of the five outcomes are written anywhere, and both go to recentEvents
    // as the harness's answer to "what became of my order". The other three -- engaged,
    // in contact, destroyed on the way -- are dropped: each is a FIGHT, and a fight is
    // already a "battles" entry naming composition, damage and losses, cumulative and
    // growing. The two that survive are the ones where nothing happened, and nothing
    // happening is exactly what no other block can report.
    updateAttackReports(now) {
        const ARRIVE = 7, ENGAGE = 30, MAXWAIT = 120000;
        for (const controller of this.aiControllers) {
            const reports = controller.pendingAttackReports;
            if (!reports || !reports.length) continue;
            const ai = controller.aiPlayer;
            for (let i = reports.length - 1; i >= 0; i--) {
                const r = reports[i];
                // Close the report. With a message, it lands in recentEvents on the next
                // state build; without one, the order simply stops being tracked.
                const resolve = (msg) => {
                    if (msg) this.game.logPlayerEvent(ai, msg);
                    reports.splice(i, 1);
                };
                const onOrder = r.units.filter(u => u.health > 0 && ai.units.includes(u) && u._orderToken === r.token);
                if (onOrder.length === 0) {
                    // Wiped out on the way, or reassigned. Neither is written: the deaths
                    // are in the battle that caused them, and a superseded order is not an
                    // outcome at all.
                    reports.splice(i, 1);
                    continue;
                }
                // Engaged, or arrived beside a live enemy: both are a fight, and a fight
                // reports itself. Close the order and write nothing.
                const eng = onOrder.find(u => u.isAttacking && u.attackTarget && u.attackTarget.health > 0);
                if (eng) { resolve(null); continue; }
                const arrived = onOrder.some(u => WarMath.hypot(u.x - r.tx, u.z - r.tz) <= ARRIVE) || onOrder.every(u => !u.isMoving);
                if (arrived) {
                    const enemyNear = [...this.game.getAllUnits(), ...this.game.getAllBuildings()]
                        .some(e => e.health > 0 && !this.isOwnedByAI(e, ai) && !(typeof Game !== 'undefined' && Game.hiddenSite && Game.hiddenSite(e)) && WarMath.hypot(e.x - r.tx, e.z - r.tz) <= ENGAGE);
                    // The one arrival worth a line. No fight starts, so no battle entry is
                    // ever written, and the order's own units go quiet in the state -- from
                    // the model's side an empty clearing and a march still in progress look
                    // identical. Stated as what was found, with no advice attached.
                    resolve(enemyNear ? null
                        : `Your attack force reached (${Math.round(r.tx)}, ${Math.round(r.tz)}) and found no target there.`);
                    continue;
                }
                // Two minutes and still walking. Also invisible from the state: the units
                // are alive and somewhere, and the model has no way to tell a long march
                // from one that will never finish.
                if (now - r.startTime > MAXWAIT) {
                    resolve(`Your attack force has not reached (${Math.round(r.tx)}, ${Math.round(r.tz)}) — blocked or fighting on the way.`);
                }
            }
        }
    }

    // logArrival lived here: it wrote an "Attack outcome" card into the spectator log
    // for each of the five arrival verdicts, with its own outcome codes because the
    // executeAction side-channel could not reach a result that resolves on a later tick.
    // Gone with the verdicts. What is left of them is two recentEvents lines, which the
    // spectator reads in the state panel like everything else the harness reports.

    // Resources are hidden until SCOUTED. Update the AI's discovery memory and
    // return the discovered (visible-or-remembered) nodes of a given type.
    // Short summary of what this AI has ACTUALLY discovered, by type — used to
    // ground a rejected harvest/assign so the model stops chasing a resource it
    // only imagines (it cannot see the rendered map; only "discoveredNodesOnMap").
    discoveredResourceSummary(ai, game) {
        const counts = {};
        const list = (game.terrain && game.terrain.resources) || [];
        list.forEach((res, idx) => {
            // Believed amount, so this summary agrees with discoveredNodesOnMap rather than
            // naming a type the state does not list (or omitting one it does).
            const k = this.knownAmount(ai, res, idx, game);
            if (k.known && k.amount > 0) {
                counts[res.type] = (counts[res.type] || 0) + 1;
            }
        });
        const parts = ['food', 'wood', 'stone', 'gold']
            .filter(t => counts[t])
            .map(t => `${t} (${counts[t]})`);
        return parts.length ? parts.join(', ') : 'nothing yet';
    }

    // How much this player BELIEVES is in a node. Live while the node is in sight,
    // otherwise the amount as last seen.
    //
    // Reading the live amount for a node out of sight leaked: a rival draining a
    // remembered node showed up as the number ticking down, and emptying it made the
    // node vanish from the list — enemy activity, in a place the player cannot see,
    // for free. Fog has to mean the contents are stale too, not just the position.
    //
    // Seeing a node refreshes what is remembered of it. A command acting on the world
    // writes that straight away; an observation passes a `sink` and the refresh is
    // recorded when the observation is committed, so a look changes nothing.
    knownAmount(ai, res, idx, game, sink = null) {
        if (sink) sink.touched = true;
        else {
            if (!ai._knownResIdx) ai._knownResIdx = new Set();
            if (!ai._knownResAmt) ai._knownResAmt = Object.create(null);
        }
        if (this.isPositionVisibleToAI(ai, res.x, res.z, game)) {
            const amount = Math.floor(res.amount);   // refresh what we can see
            if (sink) sink.seen.set(idx, amount);
            else { ai._knownResIdx.add(idx); ai._knownResAmt[idx] = amount; }
            return { amount, visible: true, known: true };
        }
        const known = !!(ai._knownResIdx && ai._knownResIdx.has(idx)) || !!(sink && sink.seen.has(idx));
        const remembered = sink && sink.seen.has(idx) ? sink.seen.get(idx) : (ai._knownResAmt && ai._knownResAmt[idx]);
        return {
            amount: known ? (remembered != null ? remembered : Math.floor(res.amount)) : 0,
            visible: false, known
        };
    }

    discoveredNodesOfType(ai, game, resourceType) {
        const out = [];
        const list = (game.terrain && game.terrain.resources) || [];
        list.forEach((res, idx) => {
            const k = this.knownAmount(ai, res, idx, game);
            // BELIEVED amount, not the live one: otherwise a node the state still
            // lists (because the player last saw it full) would be refused here as
            // "not discovered", and the model gets two contradictory answers.
            if (k.known && res.type === resourceType && k.amount > 0) out.push(res);
        });
        return out;
    }

    // True only if a unit is ACTIVELY fighting a live target (so we must not pull it
    // off to scout). A unit merely marching to a stale attack-move objective — no
    // living target — is NOT fighting and may be redirected; otherwise a cavalry
    // with a leftover attack flag was skipped and explore silently picked a worker,
    // leaving the cavalry standing still while move_units (no such filter) worked.
    isInCombat(u) {
        return !!(u && u.isAttacking && u.attackTarget && u.attackTarget.health > 0);
    }

    // Pick the best scout. A free MILITARY unit is the right scout — it doesn't cost
    // you economy and (cavalry especially) is fast with extra vision. So:
    //   1) an idle cavalry unit (fastest + widest sight),
    //   2) any other idle military unit (not in combat),
    //   3) an idle worker, 4) a non-building worker,
    //   5) last resort: any non-combat unit, then anything at all.
    // Workers are only used when no military is free — and military that is busy
    // fighting is never pulled.
    //
    // If `preferredType` is given (a unit id like "scout_cavalry" OR a category
    // like "cavalry"), an idle unit of that type is chosen when one exists; if
    // none is free we fall back to the automatic logic below.
    // Which turn is this seat on? Used to tell "free" from "already sent scouting by
    // an earlier command in THIS turn", which are different things and used not to be.
    _turnOf(ai) {
        const c = this.aiControllers.find(x => x.aiPlayer === ai);
        return c ? c.turnCount : -1;
    }

    // A unit an explore sent earlier in THIS turn. The explore has already told the model
    // "OK - Sent your worker #N", so a later command of the same reply must not quietly
    // take that worker back: not to build (pickBuilder), not to gather or man a farm
    // (assign_workers). Measured on 27 Sep 2026: explore, explore, then assign_workers
    // without "from" -- the default triage took "1 from wood, 1 scouting", the scout
    // sent one command earlier, which never left the base while the log said it had.
    // The same rule pickScout already applies to a second explore. A scout sent in an
    // EARLIER turn stays the last resort it always was.
    //
    // Scored like assignIdleTaken, not forgiven: the seat sent that scout itself earlier
    // in the same reply and could have counted (tools/bench/taxonomy.cjs: constraint).
    sentToScoutThisTurn(ai) {
        const turn = this._turnOf(ai);
        // Only a unit an explore actually marked: one never sent has no _exploreTurn,
        // and must not match a seat whose turn is not a number.
        return u => u._exploreTurn != null && u._exploreTurn === turn;
    }

    // A reply may carry three explore commands. pickScout used to answer all three with
    // the SAME unit -- best scout, then best scout again -- so command 2 quietly
    // retargeted the unit command 1 had just sent west, and command 3 retargeted it
    // again. The model reads three OKs and believes three tiles are being swept; one
    // unit is walking north. Observed live across several models.
    //
    // A unit already sent this turn is therefore not available to the next command. Not
    // the harness choosing: it is refusing to silently undo an order the model has
    // already been told succeeded.
    pickScout(ai, preferredType = null, at = null) {
        const turn = this._turnOf(ai);
        const notSentYet = (u) => u._exploreTurn !== turn;
        // Which worker (b1454): an idle one, the nearest; else the one whose work is cheapest
        // to interrupt, as for a build (Game.pickBuilder). Neither takes a builder or a
        // fighter. It was the first in the list, so "worker" could empty a building site
        // while others gathered.
        const pickWorker = () => {
            const to = at || { x: 0, z: 0 };
            let best = null, bestD = Infinity;
            for (const u of ai.units) {
                if (u.type !== 'worker' || u.health <= 0 || !notSentYet(u) || OpenAIAIManager.workerJob(this.game, u) !== 'idle') continue;
                const d = WarMath.hypot(u.x - to.x, u.z - to.z);
                if (d < bestD) { bestD = d; best = u; }
            }
            return best || this.game.pickBuilder(ai, to, { skip: u => !notSentYet(u) }).worker || null;
        };
        if (preferredType) {
            const pt = String(preferredType).trim().toLowerCase();
            const worker = pt === 'worker' ? pickWorker() : null;
            if (worker) return worker;
            const ofType = ai.units.filter(u =>
                (u.type || '').toLowerCase() === pt || (u.unitType || '').toLowerCase() === pt);
            const ofTypeFree = ofType.filter(notSentYet);
            if (ofTypeFree.length) {
                // The model explicitly named this unit, so honor it even if it is
                // fighting — but still prefer a non-fighting one of that type first.
                const free = ofTypeFree.filter(u => !this.isInCombat(u));
                const pool = free.length ? free : ofTypeFree;
                const idle = pool.find(u => u.type === 'worker' ? this.game.isIdleWorker(u) : !u.isMoving);
                return idle || pool[0];
            }
            // requested type isn't present → fall through to the automatic pick
        }

        // Priests are excluded from the auto-pick: a healer wandering the dark
        // alone is a wasted (and soon dead) medic. Explicit unitType still wins.
        const idleMilitary = ai.units.filter(u => u.type !== 'worker' && u.unitType !== 'support' && u.unitType !== 'siege' && !this.isInCombat(u) && notSentYet(u));
        // The farthest-seeing idle soldier, the first of equals (b1060). That was "the
        // first rider, else the first soldier", the same pick while only riders saw
        // farther; the Maya's spotter walks and sees as far.
        // Idle means idle (b1093): a unit still on its way somewhere -- an earlier
        // explore, its route, a march -- is picked only when no soldier stands free. It
        // used to be picked first whenever it saw farthest, so a seat sending "explore"
        // each turn without naming a unit re-aimed the same rider every time and cut
        // its route short, while the other three riders stood at home.
        const sight = u => (this.game && this.game.unitVision) ? this.game.unitVision(u) : (u.unitType === 'cavalry' ? 22.5 : 15);
        const farthest = list => { let far = null; for (const u of list) if (!far || sight(u) > sight(far)) far = u; return far; };
        const far = farthest(idleMilitary.filter(u => !u.isMoving)) || farthest(idleMilitary);
        if (far) return far;

        const worker = pickWorker();
        if (worker) return worker;

        return ai.units.find(u => u.unitType !== 'support' && !this.isInCombat(u) && notSentYet(u)) ||
               ai.units.find(u => u.type !== 'worker' && u.unitType !== 'support' && notSentYet(u)) || null;
    }

    // Did `scout` satisfy the model's explicit unit choice? (id or category match)
    scoutMatchesChoice(scout, preferredType) {
        if (!preferredType || !scout) return true; // no choice made → nothing to satisfy
        const pt = String(preferredType).trim().toLowerCase();
        return (scout.type || '').toLowerCase() === pt || (scout.unitType || '').toLowerCase() === pt;
    }

    // Strip a unit of its current job (harvesting/farm/combat) so it can cleanly
    // take a new order. Critically clears isHarvesting + harvest timers — leaving
    // those set made a pulled worker keep "harvesting" instead of scouting/moving.
    releaseUnitForOrders(u) {
        if (!u) return;
        if (u.farmRef && u.farmRef.assignedWorker === u) u.farmRef.assignedWorker = null;
        u.farmRef = null;
        u.harvestTarget = null;
        u.isHarvesting = false;
        u.harvestTimer = 0;
        u.harvestAmount = 0;
        u.carryingResource = false;
        u.isAttacking = false;
        u.attackTarget = null;
        u.attackMove = null;
        u._origTarget = null;  // retaliation ladder ends with the combat job
        u._retalQueue = null;
        // The BUILD job too. This cleared every other kind of work and left the build
        // state standing, so a worker pulled off a construction site kept buildTarget
        // and isBuilding while its task went null. That worker is then a phantom
        // builder: workerJob reports it as "building" so the state counts it and
        // assign_workers would queue it, workerPullRank returns Infinity so nothing may
        // pull it, and State 4 will not run for it because State 4 needs the task. It
        // also loses the renderer's clearance exemption, which is keyed on the task —
        // so it is a builder to every tally and to nothing that moves it.
        u.buildTarget = null;
        u.isBuilding = false;
        u.repairTarget = null;
        u._formerTask = null;  // no task to come back to: this IS the new job
        u.marchSpeed = null;   // a new job walks at its own speed, not the last march's
        u.formationOffset = null;
        u.formationGroup = null;
        u._orderToken = ++this._orderSeq; // reassigned → drops out of any prior attack report
    }

    // dispatchScoutToward lived here: it auto-picked a frontier tile and sent a scout
    // when the model called explore() bare, or named a resource it had never found.
    // Removed — map.exploration gives the model the same grid this used, so choosing
    // where to look is its job. game.leastExploredSection() survives for the
    // rule-based AI, which still scouts on its own.

    // Without a finished Town Center gathered goods can never be delivered —
    // say so instead of letting the model burn turns on pointless harvesting.
    noTownCenterAdvice(ai) {
        if (ai.buildings.some(b => b.type === 'town_center' && !b.underConstruction)) return null;
        const tcDef = (typeof getBuildingDef === 'function') ? getBuildingDef('town_center') : null;
        const costStr = tcDef ? Object.entries(tcDef.cost || {}).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${k}`).join(', ') : 'its cost';
        this.outcome('log.out.noTCWorkers', {});
        return `[ERROR] No finished Town Center. Gathered resources are delivered to a Town Center; none are banked without one. town_center costs ${costStr}.`;
    }

    // executeHarvestResource lived here. Removed: it was assign_workers with the
    // options taken away — one worker, no count, and the targetX/targetZ the prompt
    // advertised were never even passed to it, so a model aiming at a chosen node
    // silently got the one nearest its worker. assign_workers already prefers idle
    // workers (workerPullRank scores idle 0), so nothing it guaranteed was lost.

    // Normalize/validate a gatherable resource type. Returns the canonical lower-
    // case type ('food'|'wood'|'stone'|'gold') or null if it isn't a real resource
    // — so a stray "house"/"barracks" is rejected instead of triggering a pointless
    // "no house discovered, scouting…" reply.
    normalizeResourceType(resourceType) {
        const rt = (resourceType || '').toString().trim().toLowerCase();
        return ['food', 'wood', 'stone', 'gold'].includes(rt) ? rt : null;
    }

    nearestNodeTo(unit, nodes) {
        let best = null, bd = Infinity;
        nodes.forEach(n => { const d = WarMath.hypot(n.x - unit.x, n.z - unit.z); if (d < bd) { bd = d; best = n; } });
        return best || nodes[0];
    }

    // Reassign workers OFF their current tasks onto a new job (harvest a type).
    // assign_workers {"resourceType":"farm"} — put workers back on UNMANNED farms.
    // A farm regrows food only while a hand stands on it, and pulling every worker
    // onto one resource is a legitimate call that silently darkens every farm you
    // own. Before this there was no way to SEE that (a farm's "activity" always
    // reads "idle") and no way to undo it: farms were only ever staffed by the
    // worker who built one, or by the idle-worker sweep — which never fires while
    // every hand is busy. Same pull triage as the resource path, so a rescue
    // disturbs the economy exactly as predictably as any other reassignment.
    // What a chosen worker does if it is carrying: the one question of assign_workers
    // with three answers, read here for every resource and for farms (b1279).
    // { value } or { error }; the outcome is noted for an error.
    readWhenCarrying(params) {
        const CARRY = ['spillLoad', 'deliverLoad', 'skipAssignment'];
        let whenCarrying = 'spillLoad';
        if (OpenAIAIManager.given(params.whenCarrying)) {
            const v = String(params.whenCarrying).trim();
            const hit = CARRY.find(k => k.toLowerCase() === v.toLowerCase());
            if (!hit) {
                this.outcome('log.out.assignBadCarry', {});
                return { error: `[ERROR] assign_workers "whenCarrying": expected ${CARRY.join('|')}. Got ${JSON.stringify(params.whenCarrying)}.` };
            }
            whenCarrying = hit;
        } else if (OpenAIAIManager.given(params.allowSpill)) {
            const v = typeof params.allowSpill === 'string'
                ? params.allowSpill.trim().toLowerCase() : params.allowSpill;
            if (v === true || v === 'true') whenCarrying = 'spillLoad';
            else if (v === false || v === 'false') whenCarrying = 'skipAssignment';
            else {
                this.outcome('log.out.assignBadSpill', {});
                return { error: `[ERROR] assign_workers "allowSpill": expected true or false. Got ${JSON.stringify(params.allowSpill)}.` };
            }
        }
        return { value: whenCarrying };
    }

    executeAssignFarmers(ai, game, params) {
        const from = OpenAIAIManager.workerSource(params.from);
        if (from === undefined) return '[ERROR] assign_workers: invalid "from" worker pool.';
        const noTC = this.noTownCenterAdvice(ai);
        if (noTC) return noTC;
        const carry = this.readWhenCarrying(params);
        if (carry.error) return carry.error;
        const whenCarrying = carry.value;
        const carrying = u => !!(u.carryingResource || u.task === 'carrying');

        const farms = ai.buildings.filter(b => b.type === 'farm' && !b.underConstruction && b.health > 0);
        if (farms.length === 0) {
            const site = ai.buildings.some(b => b.type === 'farm' && b.underConstruction);
            this.outcome(site ? 'log.out.farmUnderConstr' : 'log.out.noFinishedFarms', {});
            return site
                ? `[ERROR] Your farm is still under construction — the worker building it stays on as its farmer once it finishes. Nothing to staff yet.`
                : `[ERROR] You own no finished farms. Build one with build_structure {"buildingType":"farm"} (needs the "farm" research); its builder stays on as the farmer. Farms regrow food indefinitely — berry bushes do not.`;
        }
        // A farm whose farmer is still delivering its last load has one (b1462).
        const coming = new Set(ai.units.filter(u => u.health > 0 && OpenAIAIManager.queuedJob(u) === 'farm').map(u => u._queuedAssign.farm));
        const open = farms.filter(f => !game.farmFarmer(f) && !coming.has(f));
        if (open.length === 0) {
            this.outcome('log.out.farmAllManned', { count: farms.length });
            return `OK - All ${farms.length} of your farm(s) are already manned; nothing to do. A farm only regrows food while its worker stands on it.`;
        }

        // Which farm first? An explicit target picks one; otherwise the shortest
        // delivery loop wins — same rule as the resource path.
        const gaveX = OpenAIAIManager.given(params.targetX);
        const gaveZ = OpenAIAIManager.given(params.targetZ);
        if (gaveX || gaveZ) {
            const tx = Number(params.targetX), tz = Number(params.targetZ);
            if (!gaveX || !gaveZ || !Number.isFinite(tx) || !Number.isFinite(tz)) {
                this.outcome('log.out.farmNeedsCoords', {});
                return `[ERROR] assign_workers to "farm" takes BOTH numeric "targetX" and "targetZ" (one of your farms in "friendlyBuildings"), or neither — then your unmanned farms are staffed nearest-Town-Center first.`;
            }
            open.sort((a, b) => WarMath.hypot(a.x - tx, a.z - tz) - WarMath.hypot(b.x - tx, b.z - tz));
        } else {
            const tcs = ai.buildings.filter(b => b.type === 'town_center' && !b.underConstruction);
            const dTC = f => tcs.reduce((m, tc) => Math.min(m, WarMath.hypot(f.x - tc.x, f.z - tc.z)), Infinity);
            open.sort((a, b) => dTC(a) - dTC(b));
        }
        const want = Math.max(1, Math.min(params.count || open.length, open.length));

        // Workers who are building or fighting, named as the source, are taken when that
        // ends: held on the worker and fired at game.applyQueuedAssign, as for every
        // resource (b1279). This branch answered "neither is ever pulled".
        if (from === 'building' || from === 'fighting') {
            const pool = ai.units.filter(u => u.type === 'worker' && u.health > 0 && this.workerSourceMatches(ai, u, from));
            if (!pool.length) {
                this.outcome('log.out.assignFromEmpty', { from, field: from });
                return `[ERROR] assign_workers "${from}": empty (workers.${from} is 0).`;
            }
            const take = pool.slice(0, want), token = ++this._orderSeq;
            let secs = 0;
            take.forEach((w, i) => {
                w._orderToken = token; w._queuedAssign = { token, farm: open[i] };
                const b = w.buildTarget;
                if (b) secs = Math.max(secs, this.secsLeft(b.buildProgress, b.buildTime));
                const liveJob = OpenAIAIManager.workerJob(game, w);
                if (liveJob !== 'building' && liveJob !== 'fighting') game.applyQueuedAssign(w);
            });
            const waiting = take.filter(w => w._queuedAssign).length;
            const when = !waiting ? ' Their previous task has finished, so they go now.' : (from === 'building' && secs > 0)
                ? ` They finish building in ~${secs}s and go then.`
                : ` They go when the ${from === 'building' ? (take.some(w => w.task === 'repairing') ? 'repair' : 'build') : 'fight'} ends.`;
            this.outcome('log.out.assignQueued', { count: take.length, res: 'farm', from, secs: secs || 0 });
            return `OK - ${take.length} worker(s) queued for a farm at ${take.map((w, i) => `(${Math.round(open[i].x)}, ${Math.round(open[i].z)})`).join(', ')}.${when}`;
        }

        // Never cannibalize a farm to feed a farm, and never take a builder or a
        // fighter — the same exclusions the resource path applies.
        const isFighting = u => u.isAttacking || u.attackTarget || u.attackMove;
        const justSent = this.sentToScoutThisTurn(ai);
        const free = ai.units.filter(u =>
            u.type === 'worker' && u.health > 0 &&
            u.task !== 'building' && !u.isBuilding && !isFighting(u) && !u.farmRef && !justSent(u)
            && OpenAIAIManager.queuedJob(u) !== 'farm');
        const candidates = from === null ? free : free.filter(u => this.workerSourceMatches(ai, u, from));
        // Nobody in the pool the seat named, while others could go: that, and not "the rest
        // already man farms" (b1457). A seat asked for "farm" workers with thirteen gathering
        // and was told every other hand was on a farm. A source named is never widened.
        if (candidates.length === 0 && from !== null && free.length) {
            const jobs = {};
            free.forEach(u => { const j = OpenAIAIManager.workerJob(game, u); jobs[j] = (jobs[j] || 0) + 1; });
            this.outcome('log.out.noWorkersForFarms', { open: open.length });
            return `[ERROR] No worker sent to your ${open.length} unmanned farm(s): "from" is "${from}", and `
                + (from === 'farm' ? 'a worker on a farm is not taken off it for another farm.' : 'no worker there can be taken.')
                + ` Not on a farm and free to go: ${Object.keys(jobs).sort().map(j => `${j} ${jobs[j]}`).join(', ')}.`;
        }
        if (candidates.length === 0) {
            const kept = ai.units.filter(u => u.type === 'worker' && u.health > 0 && justSent(u)).length;
            if (kept) {
                this.outcome('log.out.noWorkersScouting', { n: kept });
                return `[ERROR] No workers can be spared for your ${open.length} unmanned farm(s): ${kept} ${kept === 1 ? 'was' : 'were'} sent to scout earlier this turn and ${kept === 1 ? 'is' : 'are'} not pulled back; the rest are constructing, fighting, or already man farms.`;
            }
            const building = ai.units.filter(u => u.type === 'worker' && (u.task === 'building' || u.isBuilding)).length;
            const fighting = ai.units.filter(u => u.type === 'worker' && isFighting(u)).length;
            this.outcome('log.out.noWorkersForFarms', { open: open.length });
            return `[ERROR] No workers can be spared for your ${open.length} unmanned farm(s): ${building} are constructing, ${fighting} are fighting (neither is ever pulled), and the rest already man farms.`;
        }
        let chosen = candidates;
        if (whenCarrying === 'skipAssignment') {
            chosen = candidates.filter(u => !carrying(u));
            if (!chosen.length) {
                this.outcome('log.out.assignAllCarrying', { n: candidates.length, res: 'farm' });
                return `[ERROR] All ${candidates.length} available worker(s) are carrying a load.`;
            }
        }
        // Within a tier the empty-handed first, as for every resource: taking a loaded
        // worker destroys the load.
        const rank = u => game.workerPullRank(ai, u);
        chosen.sort((a, b) => (rank(a) - rank(b)) || ((carrying(a) ? 1 : 0) - (carrying(b) ? 1 : 0)));

        let manned = 0, deferred = 0, deferSecs = 0;
        const deferToken = ++this._orderSeq;
        const spilled = {};      // resource -> amount destroyed by pulling a loaded worker
        const pulledFrom = {};
        for (const f of open.slice(0, want)) {
            const w = chosen[manned];
            if (!w) break;
            const r = rank(w);
            const next = OpenAIAIManager.queuedJob(w);
            const label = next ? `from ${next}` : r === 0 ? 'idle' : r === 5 ? 'repairing' : r === 6 ? 'farming'
                : r === 7 ? 'scouting'
                : (w.harvestTarget ? `from ${w.harvestTarget.type}` : 'spare');
            pulledFrom[label] = (pulledFrom[label] || 0) + 1;
            // deliverLoad: it walks on to the drop-off and mans the farm once the load is
            // banked (game.applyQueuedAssign). It counts: the model asked for N farmers
            // and is getting N, some of them a walk later.
            if (whenCarrying === 'deliverLoad' && carrying(w)) {
                w._orderToken = deferToken;
                w._queuedAssign = { token: deferToken, farm: f };
                const tc = ai.buildings.filter(b => b.type === 'town_center' && !b.underConstruction)
                    .reduce((best, b) => { const d = WarMath.hypot(b.x - w.x, b.z - w.z);
                                           return (!best || d < best.d) ? { b, d } : best; }, null);
                if (tc) deferSecs = Math.max(deferSecs, this.travelEtaSec(w, tc.b.x, tc.b.z));
                deferred++; manned++;
                continue;
            }
            // Taken now, and what it carried is destroyed: said in the reply, as for every
            // resource. It used to go without a word.
            if (carrying(w) && w.harvestAmount > 0) {
                const rt = w.carryingResourceType || (w.harvestTarget && w.harvestTarget.type) || 'resources';
                spilled[rt] = (spilled[rt] || 0) + w.harvestAmount;
            }
            w._formerTask = null;
            w._orderToken = deferToken;
            w._queuedAssign = null;
            w.task = 'farm_work';
            w.farmRef = f;
            f.assignedWorker = w;
            w.harvestTarget = null;
            w.buildTarget = null;
            w.repairTarget = null;
            w.isHarvesting = false;
            w.carryingResource = false;
            w.harvestAmount = 0;
            w.isMoving = true;
            w.targetX = f.x + (game.rand(w, 'farm-spot') - 0.5) * 3;
            w.targetZ = f.z + (game.rand(w, 'farm-spot') - 0.5) * 3;
            manned++;
        }
        this.noteIdleTaken(ai, pulledFrom['idle'] || 0);
        this.notePulledFrom(ai, pulledFrom);
        const src = Object.entries(pulledFrom).map(([k, n]) => `${n} ${k}`).join(', ');
        const left = open.length - manned;
        const short = left > 0 ? ` ${left} farm(s) still stand unmanned — you ran out of spare workers.` : '';
        this.outcome('log.out.farmManned', { count: manned, pulled: this.pulledCounts(pulledFrom), left: Math.max(0, open.length - manned) });
        const spillTxt = Object.keys(spilled).length
            ? ` Returning workers spilled ${Object.entries(spilled).map(([r, n]) => `${n} ${r}`).join(', ')} they were carrying.`
            : '';
        const deferTxt = deferred
            ? ` ${deferred} of them ${deferred === 1 ? 'is' : 'are'} carrying and ${deferred === 1 ? 'goes' : 'go'} after the drop-off (~${deferSecs}s).`
            : '';
        return `OK - Sent ${manned} worker(s) to man ${manned} farm(s) — pulled: ${src}. Each regrows food only while its worker stays on it.${deferTxt}${spillTxt}${short}`;
    }

    inferWorkerResource(ai, game, params) {
        const x=params.targetX,z=params.targetZ;
        if(typeof x!=='number'||typeof z!=='number'||!Number.isFinite(x)||!Number.isFinite(z))
            return {error:'Supply resourceType, or both numeric targetX and targetZ identifying a known resource node or your farm.'};
        // State coordinates are rounded to integers; one world unit covers that
        // rounding, not a search radius that chooses a resource for the model.
        const types=new Set();
        for(const type of ['food','wood','stone','gold'])
            for(const node of this.discoveredNodesOfType(ai,game,type))
                if(WarMath.hypot(node.x-x,node.z-z)<=1)types.add(type);
        for(const farm of ai.buildings||[])
            if(farm.type==='farm'&&farm.health>0&&WarMath.hypot(farm.x-x,farm.z-z)<=1)types.add('farm');
        // Nothing there any more, and this seat knows it: its own crew took the last of it, or
        // it is in sight and empty (b1567). "No known resource node matches these coordinates"
        // denied a node the state had listed a moment before. One a rival emptied out of sight
        // is still believed in, so it is found above and the order goes out.
        if(!types.size){
            const nodes=(game.terrain&&game.terrain.resources)||[];
            for(let i=0;i<nodes.length;i++){
                if(WarMath.hypot(nodes[i].x-x,nodes[i].z-z)>1)continue;
                const k=this.knownAmount(ai,nodes[i],i,game);
                if(k.known&&k.amount<=0)return {usedUp:{res:nodes[i].type,x:Math.round(nodes[i].x),z:Math.round(nodes[i].z)}};
            }
        }
        if(types.size!==1)return {error:types.size?'Coordinates match more than one resource type; specify resourceType.':'No known resource node or owned farm matches these coordinates; specify resourceType or use known node coordinates.'};
        return {resourceType:[...types][0]};
    }

    executeAssignWorkers(ai, game, params) {
        if(params.resourceType===undefined){
            const inferred=this.inferWorkerResource(ai,game,params);
            if(inferred.usedUp){
                const at=inferred.usedUp;
                this.outcome('log.out.assignNodeUsedUp',at);
                return `[ERROR] assign_workers: the ${at.res} at (${at.x}, ${at.z}) is used up.`;
            }
            if(inferred.error){this.outcome('log.out.assignNeedsResource',{});return '[ERROR] assign_workers: '+inferred.error;}   // coded (b1051)
            params={...params,resourceType:inferred.resourceType};
        }
        // "farm" is a JOB, not a node type: it staffs your own farms rather than
        // sending workers to a spot on the map. Routed before normalizeResourceType
        // so the gatherable vocabulary stays
        // exactly food|wood|stone|gold.
        const raw = String(params.resourceType || '').toLowerCase().trim();
        if (raw === 'farm' || raw === 'farms') return this.executeAssignFarmers(ai, game, params);

        const resourceType = this.normalizeResourceType(params.resourceType);
        if (!resourceType) {
            this.outcome('log.out.assignNeedsResource', {});
            return `[ERROR] assign_workers requires a "resourceType": food|wood|stone|gold to gather, or "farm" to man your own farms. (To construct a building, use build_structure instead.)`;
        }
        const noTC = this.noTownCenterAdvice(ai);
        if (noTC) return noTC;
        const count = Math.max(1, Math.min(params.count || 3, 20));

        // Discovered nodes? If not, nothing is reassigned — and no scout goes out on
        // the model's behalf: a failed action must not quietly play a turn for it.
        const discovered = this.discoveredNodesOfType(ai, game, resourceType);
        if (discovered.length === 0) {
            const have = this.discoveredResourceSummary(ai, game);
            this.outcome('log.out.notDiscovered', { res: resourceType });
            return `[ERROR] ${resourceType}: none discovered. Discovered so far: ${have}. A resource exists for you only once one of your units has seen it.`;
        }

        // Which node? Explicit targetX/targetZ picks the discovered node nearest
        // that point; otherwise the node nearest ANY finished Town Center wins —
        // the shortest delivery loop is the fastest economy.
        const gaveX = OpenAIAIManager.given(params.targetX);
        const gaveZ = OpenAIAIManager.given(params.targetZ);
        let node;
        let nodeNote;
        if (gaveX || gaveZ) {
            const tx = Number(params.targetX), tz = Number(params.targetZ);
            if (!gaveX || !gaveZ || !Number.isFinite(tx) || !Number.isFinite(tz)) {
                this.outcome('log.out.assignNeedsCoords', { res: resourceType });
                return `[ERROR] assign_workers takes BOTH numeric "targetX" and "targetZ" (a ${resourceType} node from "nearestNodes", or any other you have scouted), or neither — then the node nearest your Town Center is used.`;
            }
            node = this.nearestNodeTo({ x: tx, z: tz }, discovered);
            nodeNote = 'nearest your target';
        } else {
            const tcs = ai.buildings.filter(b => b.type === 'town_center' && !b.underConstruction);
            let bd = Infinity;
            node = discovered[0];
            for (const n of discovered) {
                for (const tc of tcs) {
                    const d = WarMath.hypot(n.x - tc.x, n.z - tc.z);
                    if (d < bd) { bd = d; node = n; }
                }
            }
            nodeNote = 'nearest your Town Center';
        }

        // Pull order, cheapest disruption first: idle hands, then gatherers from
        // Optional SOURCE. Omitted, the triage below picks as it always has (idle
        // first, then the fattest stockpile down). Given, the MODEL chooses where the
        // workers come from — which is what makes workers.onX worth reading at all:
        // deciding to thin out food is worth nothing if the pick then takes them
        // off gold. It is parsed here, above the candidate filter, because the filter
        // needs to know what was asked for before it can decide who is eligible.
        // Same classifier as the state summary -- see OpenAIAIManager.workerJob. Only
        // these six are addressable sources; builders, scouts and workers in transit
        // map to null and stay out of every pool, which is also what the candidate
        // filter above already enforces for builders and fighters.
        // No table. workerJob names the pool, the state publishes it under that name,
        // and "from" takes it back unchanged -- so a model reading workers.stone: 6
        // writes from: "stone" and is right the first time.
        // Every pool the state reports is addressable, including the two that are busy
        // now and free later (see the queue below). "total" is a sum, not a pool.
        const FROMS = ['food', 'wood', 'stone', 'gold', 'farm', 'idle',
                       'scouting', 'moving', 'building', 'fighting'];
        // The names the state used to publish still work. Breaking a model that learned
        // them buys nothing, and they were our spelling before they were its mistake.
        const from = OpenAIAIManager.workerSource(params.from);
        if (from !== null && !FROMS.includes(from)) {
            this.outcome('log.out.assignBadFrom', {});
            // The tail here read "omit it to use ingame worker selection, which takes idle
            // workers first, then your largest stockpile" -- word for word the description
            // of the "from" parameter the model is handed every single turn. Saying it
            // again inside the refusal is not help, it is the schema read back.
            return `[ERROR] assign_workers "from": expected ${FROMS.join('|')}. Got ${JSON.stringify(params.from)}.`;
        }
        // Same source and destination is only a no-op WITHOUT coordinates. With them the
        // model is naming a NODE — take the workers already on gold and move them to the
        // gold deposit nearest this point — which is a relocation, and the only way to
        // express one. This rejected exactly that: a model moving six gold workers off a
        // node at (341,27) onto one at (-124,103) to cut the walk, which is a better
        // decision than most, was told it wanted a job they already had. And the advice
        // made it worse: omitting "from" takes idle workers first and then the largest
        // stockpile, which is not the far-node crew it was trying to move.
        const relocating = OpenAIAIManager.given(params.targetX) || OpenAIAIManager.given(params.targetZ);
        if (from !== null && from === resourceType && !relocating) {
            this.outcome('log.out.assignFromSame', { res: resourceType });
            return `[ERROR] "from" and "resourceType" are both "${resourceType}" with no target, which would move workers onto the job they already have. A move needs somewhere to move to: "targetX"/"targetZ" for a different ${resourceType} node, or a "from" that differs from "resourceType".`;
        }

        // building and fighting are pools with a LATER availability, not forbidden
        // ones. Refusing them read as policy and was really the harness declining to
        // represent a delay it can already measure -- every site publishes
        // buildSecondsRemaining. The order is held on the worker and fires at
        // game.applyQueuedAssign, the one place that decides what a freed worker does
        // next; a later command supersedes it through _orderToken, and a worker that
        // dies takes it along, which is the whole of the cleanup.
        if (from === 'building' || from === 'fighting') {
            const pool = ai.units.filter(u => u.type === 'worker' && u.health > 0
                && this.workerSourceMatches(ai, u, from));
            if (!pool.length) {
                this.outcome('log.out.assignFromEmpty', { from, field: from });
                return `[ERROR] assign_workers "${from}": empty (workers.${from} is 0).`;
            }
            const take = pool.slice(0, count);
            const token = ++this._orderSeq;
            take.forEach(w => {
                w._orderToken = token; w._queuedAssign = { token, node, resourceType };
                const liveJob = OpenAIAIManager.workerJob(game, w);
                if (liveJob !== 'building' && liveJob !== 'fighting') game.applyQueuedAssign(w);
            });
            // A build has a clock and a fight does not. Say which, rather than inventing
            // a number for the one that cannot have one.
            let secs = 0;
            take.forEach(w => { const b = w.buildTarget;
                if (b) secs = Math.max(secs, this.secsLeft(b.buildProgress, b.buildTime)); });
            const waiting = take.filter(w => w._queuedAssign).length;
            const when = !waiting ? ' Their previous task has finished, so they go now.' : (from === 'building' && secs > 0)
                ? ` They finish building in ~${secs}s and go then.`
                : ` They go when the ${from === 'building' ? (take.some(w => w.task === 'repairing') ? 'repair' : 'build') : 'fight'} ends.`;
            this.outcome('log.out.assignQueued',
                         { count: take.length, res: resourceType, from, secs: secs || 0 });
            return `OK - ${take.length} worker(s) queued for ${resourceType} at `
                 + `(${Math.round(node.x)}, ${Math.round(node.z)}) — the node ${nodeNote}.${when}`;
        }

        // Triage, when the model does not name a source: idle workers first, then
        // the fattest stockpile down to the leanest (surplus labor is the most
        // expendable), then scouts, then repairers, then farmers — steady food is
        // the last thing to cannibalize. Builders and fighting workers (also by
        // auto-retaliation) are never pulled, nor are workers already on the
        // requested resource: assign_workers ADDS to it.
        //
        // Except when the model asked for a relocation. "from gold, to gold, at
        // (x,z)" means move the gold crew to a different gold node, and the crew it
        // means is precisely the one this filter drops — so the pool came out empty
        // BY CONSTRUCTION, and the diagnosis below then blamed the only other
        // exclusions it knew about and reported six walking miners as "constructing
        // or fighting". Letting the guard through without this was fixing the lock
        // and leaving the door.
        const isFighting = u => u.isAttacking || u.attackTarget || u.attackMove;
        const onSameRes = u => {
            const next = OpenAIAIManager.queuedJob(u);
            if (next) return next === resourceType;
            return (u.task === 'harvesting' || u.task === 'carrying')
                && u.harvestTarget && u.harvestTarget.type === resourceType;
        };
        const sameNodeMove = relocating && from !== null && from === resourceType;
        const justSent = this.sentToScoutThisTurn(ai);
        let candidates = ai.units.filter(u =>
            u.type === 'worker' && u.health > 0 &&
            u.task !== 'building' && !u.isBuilding && !isFighting(u) && !justSent(u) &&
            (sameNodeMove || !onSameRes(u)));
        if (candidates.length === 0) {
            const kept = ai.units.filter(u => u.type === 'worker' && u.health > 0 && justSent(u)).length;
            if (kept) {
                this.outcome('log.out.noWorkersScouting', { n: kept });
                return `[ERROR] No workers could be reassigned: ${kept} ${kept === 1 ? 'was' : 'were'} sent to scout earlier this turn and ${kept === 1 ? 'is' : 'are'} not pulled back; the rest already harvest ${resourceType}, are constructing, or are fighting.`;
            }
            // Not a blocker when they are the ones being moved — reporting them as
            // one would name a reason that did not apply.
            const already = sameNodeMove ? 0 : ai.units.filter(u => u.type === 'worker' && onSameRes(u)).length;
            const building = ai.units.filter(u => u.type === 'worker' && (u.task === 'building' || u.isBuilding)).length;
            const fighting = ai.units.filter(u => u.type === 'worker' && isFighting(u)).length;
            this.outcome('log.out.noWorkersReassign', { already, res: resourceType, building, fighting });
            return `[ERROR] No workers could be reassigned: ${already} already harvest ${resourceType}, ${building} are constructing, ${fighting} are fighting (builders and fighting workers are never pulled).`;
        }

        if (from !== null) {
            const pool = candidates.filter(u => this.workerSourceMatches(ai, u, from));
            if (!pool.length) {
                const there = ai.units.filter(u => u.type === 'worker' && u.health > 0 && this.workerSourceMatches(ai, u, from));
                const onIt = there.length;
                // A table used to live here translating the source name into the state
                // field that reports it -- food into onFood, farm into onFarms -- because
                // the two had different names. They have one name now, so "workers." and
                // the source is the field, and there is nothing left to get wrong.
                // And say which of the two situations it is. "0 are on it, and none of
                // those can be pulled" read as two separate reasons and left the real
                // one — that there is simply nobody there — impossible to pick out.
                if (from === 'idle') {
                    // "idle" is the one pool that empties itself, and this refusal used to
                    // explain that in a sentence and a half: the state showed N, they were
                    // picked up again, and by the way here is what omitting "from" would do.
                    // All of it prose, and the first half of it usually not even true.
                    //
                    // Four different things end up here and only two of them are the
                    // model's doing. The controller is not a parameter; found the way
                    // pushDecisionFor finds it, from the player this action belongs to.
                    const ctl = (this.aiControllers || []).find(x => x.aiPlayer === ai);
                    const sent = ctl ? (ctl._sentIdle || 0) : null;   // null: cannot tell
                    const taken = (ctl && ctl._idleTaken) || 0;
                    const ambushed = ai.units.filter(u => u.type === 'worker' && isFighting(u)).length;
                    // 1. The state said none and it was asked anyway. Nothing expired; the
                    //    seat read past a zero, and that is a plain misread of a published
                    //    field — the same one the four resources get, in the same words.
                    if (sent === 0) {
                        this.outcome('log.out.assignFromEmpty', { from, field: from });
                        return `[ERROR] assign_workers "idle": empty (workers.idle is 0).`;
                    }
                    // 2. It spent the idle hands itself, in an earlier call of this same
                    //    reply. Worth naming: it is the one version of this rejection the
                    //    seat could have counted before sending.
                    if (taken > 0) {
                        this.outcome('log.out.assignIdleTaken', { n: taken });
                        return `[ERROR] assign_workers "idle": empty, ${taken} taken by earlier calls this turn.`;
                    }
                    // 3. Its villagers are under attack. workerJob reclassifies a worker
                    //    hitting back as 'fighting', so an ambush empties workers.idle
                    //    between the snapshot and the order arriving.
                    if (ambushed > 0) {
                        this.outcome('log.out.assignIdleFighting', { n: ambushed });
                        return `[ERROR] assign_workers "idle": empty, ${ambushed} worker(s) under attack.`;
                    }
                    // 4. Otherwise the count we published had already expired when the model
                    //    read it, which is OUR staleness. The bare fact and no apology: a
                    //    seat that answered a number we gave it does not need to be told the
                    //    number moved, and saying it in prose invited the reading that it had
                    //    done something wrong.
                    this.outcome('log.out.assignIdleRaced', {});
                    return `[ERROR] assign_workers "idle": empty.`;
                }
                // The four resources and the farms do not empty themselves between the
                // snapshot and the order -- true of a seat that is the only thing moving
                // its villagers, and false of a pipelined one. A sibling can clear every
                // hand off wood after this board went out, and then "workers.wood is 0"
                // contradicts the number the seat was actually shown and charges it for
                // reading correctly. So these pools get the split idle already has.
                if (onIt === 0) {
                    const ctl = (this.aiControllers || []).find(x => x.aiPlayer === ai);
                    const shown = (ctl && ctl._shownWorkers) ? (ctl._shownWorkers[from] || 0) : null;
                    const mine = (ctl && ctl._pulledThisTurn && ctl._pulledThisTurn[from]) || 0;
                    // The board showed hands here, and this reply did not account for all
                    // of them, so something else emptied it while the seat was thinking.
                    // Bare fact, no apology -- the wording assignIdleRaced already settled
                    // for exactly this situation one pool over.
                    if (shown !== null && shown > 0 && mine < shown) {
                        this.outcome('log.out.assignFromRaced', { from });
                        return `[ERROR] assign_workers "${from}": empty.`;
                    }
                    // shown 0: read past a published zero. mine >= shown: spent by its own
                    // earlier calls this reply. Both are the seat's, and both keep the
                    // reading the message always gave.
                    this.outcome('log.out.assignFromEmpty', { from, field: from });
                    return `[ERROR] assign_workers "${from}": empty (workers.${from} is 0).`;
                }
                // They can also have gone over to the resource asked for while the seat was
                // thinking. That was reported as constructing or fighting too (b1462).
                const already = sameNodeMove ? 0 : there.filter(onSameRes).length;
                if (already === onIt) {
                    this.outcome('log.out.noWorkersReassign', { already, res: resourceType, building: 0, fighting: 0 });
                    return `[ERROR] assign_workers "${from}": all ${onIt} are on ${resourceType} by now.`;
                }
                this.outcome('log.out.assignFromBusy', { from, n: onIt });
                return already
                    ? `[ERROR] assign_workers "${from}": ${already} are on ${resourceType} by now, the other ${onIt - already} are constructing or fighting.`
                    : `[ERROR] assign_workers "${from}": all ${onIt} are constructing or fighting.`;
            }
            candidates = pool;   // STRICT: an explicit source is not quietly widened
        }

        // Spilling is a POLICY the model states and the harness applies here, where
        // the truth is known. It cannot be planned from the state: a gather round trip
        // runs 12-32s and a reply takes 1.6-36s, so any count of who is carrying is a
        // whole cycle stale by the time the order arrives, describing different
        // workers. What the model CAN say is what it wants done when the moment comes.
        const carrying = u => !!(u.carryingResource || u.task === 'carrying');
        // ONE question with THREE answers: what should a chosen worker do if it is
        // carrying? Two of them existed as a boolean and the third did not, which is
        // why the third is the one a commander actually wants -- keep the load, take
        // the worker anyway, just not this second.
        //
        // A second boolean would have been able to contradict the first (allowSpill
        // false plus deliverFirst true has no meaning, and somebody would send it).
        // An enum cannot: the answers are mutually exclusive because they are answers.
        //
        // allowSpill stays as a silent alias. It is the spelling every model has seen
        // so far, and breaking it buys nothing.
        const carry = this.readWhenCarrying(params);
        if (carry.error) return carry.error;
        const whenCarrying = carry.value;
        if (whenCarrying === 'skipAssignment') {
            const free = candidates.filter(u => !carrying(u));
            if (!free.length) {
                const held = candidates.length;
                this.outcome('log.out.assignAllCarrying', { n: held, res: resourceType });
                return `[ERROR] All ${held} available worker(s) are carrying a load.`;
            }
            candidates = free;
        }

        // Tier policy lives in game.workerPullRank — the same triage that picks
        // builders, so every kind of pull disturbs the economy the same way. Within a
        // tier, take the ones NOT carrying first: reassigning destroys a full load, and
        // an empty-handed worker at the same node costs nothing to move. The tiers
        // used to rank a loaded worker and an empty one identically, so a request for
        // three could destroy three loads while three empty ones stood beside them.
        // This runs on LIVE state, which is why it works where a state count could not.
        const rank = u => game.workerPullRank(ai, u);
        const loaded = u => carrying(u) ? 1 : 0;
        candidates.sort((a, b) => (rank(a) - rank(b)) || (loaded(a) - loaded(b)));

        let moved = 0, deferred = 0, deferSecs = 0, walker = null, tookFarm = 0;
        const deferToken = ++this._orderSeq;
        const pulledFrom = {};
        const spilled = {};      // resource -> amount destroyed by pulling a loaded worker
        for (const w of candidates) {
            if (moved >= count) break;
            walker = w;
            const r = rank(w);
            const next = OpenAIAIManager.queuedJob(w);
            // Shown idle, and since gone to an unmanned farm by itself (game rule: idle hands
            // take up an empty field). It is taken as the seat asked, but "pulled: 1 idle,
            // 1 farming" read as the pool being ignored (Mistral, 20 Dec 2026, b1466).
            const wentToFarm = from === 'idle' && !next && r === 6;
            if (wentToFarm) tookFarm++;
            const label = next ? (next === 'farm' ? 'farming' : `from ${next}`)
                : (r === 0 || wentToFarm) ? 'idle' : r === 5 ? 'repairing' : r === 6 ? 'farming' : r === 7 ? 'scouting' : `from ${w.harvestTarget.type}`;
            pulledFrom[label] = (pulledFrom[label] || 0) + 1;
            // deliverLoad: this one keeps walking to the drop-off and takes the new job
            // the moment the load is banked. The order is held on the unit and fires at
            // game.applyQueuedAssign, the same slot the build and fight queues use --
            // the delivery point is simply a third place a worker becomes free.
            //
            // It still counts against `count`: the model asked for N workers on wood and
            // is getting N, some of them a walk later. Reporting it as "fewer than
            // requested" would be the harness calling a delay a shortfall.
            if (whenCarrying === 'deliverLoad' && carrying(w)) {
                w._orderToken = deferToken;
                w._queuedAssign = { token: deferToken, node, resourceType };
                const tc = ai.buildings.filter(b => b.type === 'town_center' && !b.underConstruction)
                    .reduce((best, b) => { const d = WarMath.hypot(b.x - w.x, b.z - w.z);
                                           return (!best || d < best.d) ? { b, d } : best; }, null);
                if (tc) deferSecs = Math.max(deferSecs, this.travelEtaSec(w, tc.b.x, tc.b.z));
                deferred++; moved++;
                continue;
            }
            // A carried load is destroyed by the reassignment. Sorted last, so this
            // only happens once the free workers run out — but it is a real cost and
            // the model can only learn it from being told.
            if ((w.carryingResource || w.task === 'carrying') && w.harvestAmount > 0) {
                const rt = w.carryingResourceType || (w.harvestTarget && w.harvestTarget.type) || 'resources';
                spilled[rt] = (spilled[rt] || 0) + w.harvestAmount;
            }
            if (w.farmRef && w.farmRef.assignedWorker === w) w.farmRef.assignedWorker = null;
            w.farmRef = null;
            w._formerTask = null;
            w._orderToken = deferToken;
            w._queuedAssign = null;
            w.task = 'harvesting';
            w.harvestTarget = node;
            w.buildTarget = null;
            w.repairTarget = null;
            w.isMoving = true;
            w.targetX = node.x + (game.rand(w, 'node-spot') - 0.5) * 2;
            w.targetZ = node.z + (game.rand(w, 'node-spot') - 0.5) * 2;
            w.isHarvesting = false;
            w.carryingResource = false;
            w.harvestAmount = 0;
            moved++;
        }
        this.noteIdleTaken(ai, pulledFrom['idle'] || 0);
        this.notePulledFrom(ai, pulledFrom);
        const src = Object.entries(pulledFrom).map(([k, n]) => `${n} ${k}`).join(', ');
        const short = moved < count
            ? (whenCarrying === 'skipAssignment'
                ? ` Fewer than requested: only ${moved} were empty-handed at that moment, and "whenCarrying": "skipAssignment" left the rest gathering.`
                : from !== null
                    ? ` Fewer than requested: only ${moved} could be taken from "${from}".`
                    : ` Fewer than requested: the others are constructing or fighting (never pulled), already on ${resourceType}, or you don't have that many workers.`)
            : '';
        // What the reassignment actually COST. Workers carrying a load drop it, and
        // the free ones are taken first — so this only appears when more were asked
        // for than were empty-handed, with allowSpill left at its default. The amount
        // is the fact; noticing that allowSpill:false would have avoided it is the
        // play, and that is the model's to make.
        // "Dropped" was wrong and teachable-wrong: it implies the load is lying on the
        // ground and could be fetched. It is destroyed (harvestAmount = 0), and a model
        // reading "dropped" could reasonably send someone back for it.
        const spillTxt = Object.keys(spilled).length
            ? ` Returning workers spilled ${Object.entries(spilled).map(([r, n]) => `${n} ${r}`).join(', ')} they were carrying.`
            : '';
        // Who is coming later, and when. The order was accepted in full, so the count
        // above already includes them; without this line the difference between a
        // worker walking to the node and one still walking home would be invisible
        // until ordersInProgress showed it a turn later.
        const deferTxt = deferred
            ? ` ${deferred} of them are carrying and go after the drop-off (~${deferSecs}s).`
            : '';
        const farmTxt = tookFarm
            ? ` ${tookFarm} of them had gone to an unmanned farm on ${tookFarm === 1 ? 'its' : 'their'} own since the state you read, and ${tookFarm === 1 ? 'that farm has' : 'those farms have'} no farmer now.`
            : '';
        // Gathering is a ROUND TRIP: walk out, gather, carry it back to a Town Center.
        // The state gives node coordinates and nothing about what distance costs, and
        // models were picking far nodes as if delivery were free. Report the haul on
        // the turn the choice is made — cheaper than an eta on every node every turn,
        // and it lands exactly where the decision happens.
        const tcs = ai.buildings.filter(b => b.type === 'town_center' && !b.underConstruction);
        const nearTC = tcs.reduce((best, b) => {
            const d = WarMath.hypot(b.x - node.x, b.z - node.z);
            return (!best || d < best.d) ? { b, d } : best;
        }, null);
        // On the seat's clock and at the worker's own speed, like every ETA (b1450). It was
        // game seconds: "133 s" for a walk of 33 s at the speed most matches are played at.
        const haul = nearTC ? ` Each load is a ~${this.travelEtaSec({ x: node.x, z: node.z, speed: walker && walker.speed }, nearTC.b.x, nearTC.b.z)}s walk back to your nearest Town Center, one way.` : '';
        this.outcome('log.out.reassigned', { count: moved, res: resourceType, x: Math.round(node.x), z: Math.round(node.z), near: (gaveX || gaveZ) ? 'target' : 'tc', pulled: this.pulledCounts(pulledFrom), deferred });
        return `OK - Reassigned ${moved} worker(s) to harvest ${resourceType} at (${Math.round(node.x)}, ${Math.round(node.z)}) — the node ${nodeNote} — pulled: ${src}.${farmTxt}${deferTxt}${spillTxt}${haul}${short}`;
    }

    // Put workers on a building of their own: mend a damaged one, or build on at an
    // unfinished one (b1452; asp67: models sent "repair troops" to a site that did not get
    // finished). Free. game.assignWorkersToBuilding tells the two apart, for the human
    // player's workers too. Hands add up on both, and stand in harm's way while they do.
    executeRepairBuilding(ai, game, params) {
        // A trebuchet on wheels is mended like a building (b1110).
        const engines = ai.units.filter(u => u.unitType === 'siege' && u.health > 0 && u.health < u.maxHealth);
        const own = ai.buildings.filter(b => b.health > 0);
        const damaged = own.filter(b => !b.underConstruction && b.health < b.maxHealth).concat(engines);
        const trebSite = b => b.underConstruction && typeof isTrebuchetBuilding === 'function' && isTrebuchetBuilding(b.type);
        const at = b => `${b.type} at (${Math.round(b.x)}, ${Math.round(b.z)})`;
        const built = b => Math.round(Math.min(1, (b.buildProgress || 0) / (b.buildTime || 10000)) * 100);
        // What an order could go to, for a refusal.
        const open = () => {
            const list = damaged.map(b => `${at(b)} ${Math.round(b.health / b.maxHealth * 100)}% HP`)
                .concat(own.filter(b => b.underConstruction).map(b => `${at(b)} ${built(b)}% built`));
            return list.length ? ` Damaged or unfinished now: ${list.join('; ')}.` : ' Nothing of yours is damaged or unfinished.';
        };
        let target;
        const gaveX = OpenAIAIManager.given(params.targetX);
        const gaveZ = OpenAIAIManager.given(params.targetZ);
        if (gaveX || gaveZ) {
            const tx = Number(params.targetX), tz = Number(params.targetZ);
            if (!gaveX || !gaveZ || !Number.isFinite(tx) || !Number.isFinite(tz)) {
                this.outcome('log.out.repairNeedsCoords', {});
                return `[ERROR] repair_building needs BOTH numeric "targetX" and "targetZ" (of YOUR building), or omit both to repair your most damaged one.`;
            }
            // The building that stands THERE, damaged, unfinished or whole, and no other
            // (b1452). It was the nearest damaged one within 12: a seat that named its
            // unfinished tower had three workers sent to the academy beside it, and one
            // whose building had just fallen would have had a neighbour mended. Of 226
            // such orders in December, 221 named a building to within 1. Only a trebuchet
            // on wheels may have rolled on since the state was read.
            const near = (list, reach) => list.map(b => ({ b, d: WarMath.hypot(b.x - tx, b.z - tz) }))
                .filter(e => e.d <= reach).sort((a, b) => a.d - b.d)[0];
            const hit = near(own, 3) || near(engines, 12);
            if (!hit) {
                this.outcome('log.out.noBuildingThere', { x: Math.round(tx), z: Math.round(tz) });
                return `[ERROR] No building of yours at (${Math.round(tx)}, ${Math.round(tz)}).${open()}`;
            }
            target = hit.b;
            if (!target.underConstruction && target.health >= target.maxHealth) {
                this.outcome('log.out.noDamagedNear', { x: Math.round(target.x), z: Math.round(target.z) });
                return `[ERROR] Your ${at(target)} is finished and undamaged.${open()}`;
            }
        } else if (damaged.length === 0) {
            this.outcome('log.out.nothingToRepair', {});
            return `[ERROR] None of your buildings are damaged — nothing to repair.` + (own.some(b => b.underConstruction)
                ? ` To finish an unfinished one, give its coordinates.${open()}` : '');
        } else {
            target = damaged.reduce((a, b) => (a.health / a.maxHealth <= b.health / b.maxHealth ? a : b));
        }
        // A trebuchet site takes engineers to build it (b1110, asp67: "an engineer can be
        // sent to a trebuchet build site with a repair or build order").
        if (trebSite(target)) {
            const site = target;
            const count = Math.max(1, Math.min(params.count || 1, 5));
            const engineers = ai.units.filter(u => u.type === 'engineer' && u.health > 0 && !u.isAttacking && !Game.engineerBusy(u))
                .sort((a, b) => WarMath.hypot(a.x - site.x, a.z - site.z) - WarMath.hypot(b.x - site.x, b.z - site.z)).slice(0, count);
            if (!engineers.length) {
                this.outcome('log.out.noEngineer', {});
                const owned = ai.units.some(u => u.type === 'engineer' && u.health > 0);
                return `[ERROR] ${at(site)} is a site: only engineers build it, and ` + (owned
                    ? 'none is free (all fighting or on a trebuchet already).' : 'you have none. Train one at the academy.');
            }
            engineers.forEach(e => { game.sendEngineer(e, site, 'building'); e._orderToken = ++this._orderSeq; });
            return `OK - ${engineers.map(e => 'engineer #' + e.handle).join(', ')} go${engineers.length === 1 ? 'es' : ''} to build your ${at(site)}, ${built(site)}% built.`;
        }
        const count = Math.max(1, Math.min(params.count || 1, 5));
        // A trebuchet is mended by engineers as well as villagers (b1110).
        const siegeJob = typeof Game !== 'undefined' && Game.trebuchetWork && Game.trebuchetWork(target);
        const workers = ai.units
            .filter(u => (u.type === 'worker' && u.health > 0 && u.task !== 'building' && !u.isBuilding)
                || (siegeJob && u.type === 'engineer' && u.health > 0 && !u.isAttacking && !Game.engineerBusy(u)))
            .sort((a, b) => WarMath.hypot(a.x - target.x, a.z - target.z) - WarMath.hypot(b.x - target.x, b.z - target.z))
            .slice(0, count);
        if (workers.length === 0) {
            this.outcome('log.out.noWorkersRepair', {});
            // Only villagers repair buildings, towers included; engineers mend only
            // trebuchets (b1110). Said, when engineers are all this seat could have sent.
            const engNote = !siegeJob && ai.units.some(u => u.type === 'engineer' && u.health > 0)
                ? ` Only villagers ${target.underConstruction ? 'build' : 'repair'} buildings; engineers ${target.underConstruction ? 'build' : 'mend'} trebuchets only.` : '';
            return `[ERROR] No workers available to ${target.underConstruction ? 'build' : 'repair'} (all are constructing).${engNote}`;
        }
        // Counted BEFORE assignWorkersToBuilding retasks them, or they all read as
        // repairers and the idle ones among them would go unnoticed.
        this.noteIdleTaken(ai, workers.filter(w => OpenAIAIManager.workerJob(game, w) === 'idle').length);
        workers.forEach(w => {
            if (w.farmRef && w.farmRef.assignedWorker === w) w.farmRef.assignedWorker = null;
            w.farmRef = null;
        });
        workers.forEach(w => { w._orderToken = ++this._orderSeq; });
        const mode = game.assignWorkersToBuilding(workers, target);
        if (!mode) { this.outcome('log.out.repairFailed', {}); return `[ERROR] Could not start the repair (the building may have just been destroyed).`; }
        if (mode === 'building') {
            this.outcome('log.out.siteManned', { count: workers.length, type: target.type, x: Math.round(target.x), z: Math.round(target.z), pct: built(target) });
            return `OK - ${workers.length} worker(s) go to build your unfinished ${at(target)}, ${built(target)}% built. ` + (target.type === 'farm'
                ? 'One stays on as its farmer; any others idle when it is finished.'
                : 'They idle when it is finished — reassign them to resources afterwards.');
        }
        const pct = Math.round(target.health / target.maxHealth * 100);
        const barrier = game.repairBarrierMsLeft ? game.repairBarrierMsLeft(target) : 0;
        const barrierNote = barrier > 0
            ? ` NOTE: it is still under fire — repairs are locked until 10s after the LAST hit; the workers wait on site and start automatically.`
            : '';
        this.outcome('log.out.repairStarted', { count: workers.length, type: target.type, x: Math.round(target.x), z: Math.round(target.z), pct });
        const engineersSent = workers.filter(w => w.type === 'engineer').length;
        if (engineersSent) return `OK - ${workers.length - engineersSent} worker(s) and ${engineersSent} engineer(s) repairing your ${target.type} at (${Math.round(target.x)}, ${Math.round(target.z)}), currently ${pct}% HP.${barrierNote} The engineers return to their formation when it is whole.`;
        return `OK - ${workers.length} worker(s) repairing your ${target.type} at (${Math.round(target.x)}, ${Math.round(target.z)}), currently ${pct}% HP.${barrierNote} They idle when it is fully repaired — reassign them to resources afterwards.`;
    }

    executeExplore(ai, game, params) {
        const T = game.EXPLORE_TILES || 7;
        const lastCol = String.fromCharCode(64 + T);
        // Optional: name a unit to scout with (id like "scout_cavalry" or a category
        // like "cavalry"/"worker"); omit it to auto-pick the best scout.
        // move_units and attack_target take {type: count}, so a model writing
        // {"worker": 1} here is using the vocabulary as taught. It used to be handed to
        // String(), which yields "[object Object]" -- and that went straight into the
        // reply the model reads, ninety-one times in one match, inside the sentence
        // meant to explain which scout it got instead. Accept the map, take the type.
        const rawType = params.unitType;
        const preferredType = (rawType && typeof rawType === 'object' && !Array.isArray(rawType))
            ? (Object.keys(rawType)[0] || null)
            : (rawType ? String(rawType).trim() : null);
        const raw = params.tile;
        const gave = OpenAIAIManager.given(raw);

        // Coordinates used to be the input here. Catch them by name: a model that
        // sends targetX/targetZ has the right intent and the wrong shape, and saying
        // so beats a generic "tile required".
        if (!gave && (params.targetX !== undefined || params.targetZ !== undefined)) {
            this.outcome('log.out.exploreNeedsTile', {});
            return `[ERROR] explore takes a map "tile", not coordinates. Pass one label from "map.exploration" — column A-${lastCol} then row 1-${T}, e.g. "tile":"C5". Your tiles: ${this.baseTilesString(ai, game)}.`;
        }
        if (!gave) {
            this.outcome('log.out.exploreNeedsTile', {});
            return `[ERROR] explore needs a "tile": one label from "map.exploration" — column A-${lastCol} then row 1-${T}, e.g. "tile":"C5". "map.exploration" gives the percent of each tile you have already seen. Your tiles: ${this.baseTilesString(ai, game)}.`;
        }

        const t = this.parseTile(raw, T);
        if (!t) {
            this.outcome('log.out.exploreBadTile', { tile: String(raw), lastCol, rows: T });
            return `[ERROR] "${raw}" is not a map tile. Use a COLUMN LETTER then a ROW NUMBER: A-${lastCol} and 1-${T}, e.g. "C5" (not "5C", and not coordinates). The tiles and how much of each you have seen are in "map.exploration".`;
        }
        // A route (b1084): up to two more tiles, walked in order. Each is aimed when the
        // unit reaches the one before it (Game.continueRoute), so it heads for what is
        // still dark THEN. A list written as one string ("D5, E6") is the same list.
        const thenRaw = OpenAIAIManager.given(params.then)
            ? (Array.isArray(params.then) ? params.then : String(params.then).split(/[^A-Za-z0-9]+/).filter(Boolean)) : [];
        if (thenRaw.length > 2) {
            this.outcome('log.out.exploreRouteTooLong', { n: thenRaw.length + 1 });
            return `[ERROR] explore visits at most 3 tiles: "tile" and up to 2 in "then". You gave ${thenRaw.length + 1}, so nothing was sent. Send the rest on its next turn, or with another unit.`;
        }
        const then = [];
        for (const r of thenRaw) {
            const s = this.parseTile(r, T);
            if (!s) {
                this.outcome('log.out.exploreBadTile', { tile: String(r), lastCol, rows: T });
                return `[ERROR] "${r}" in "then" is not a map tile, so nothing was sent. Use a COLUMN LETTER then a ROW NUMBER: A-${lastCol} and 1-${T}, e.g. "C5".`;
            }
            then.push({ row: s.row, col: s.col, label: this.tileLabel(s.row, s.col) });
        }

        // Explicit handles win outright, exactly as they do for move_units and
        // attack_target. Models reached for this unprompted -- six times across 394
        // explores, with reasons like "Militia #11 idle at base" -- and the parameter
        // was dropped without a word, which is the vocabulary being inconsistent rather
        // than the model being wrong.
        const turn = this._turnOf(ai);
        const ids = (Array.isArray(params.unitIds) && params.unitIds.length) ? params.unitIds : null;
        let scout = null, named = null;
        if (ids) {
            const byHandle = new Map();
            ai.units.forEach(u => { if (u.health > 0) byHandle.set(Number(u.handle), u); });
            const picked = [], missing = [];
            ids.forEach(raw => {
                const u = byHandle.get(Number(raw));
                if (u) { if (!picked.includes(u)) picked.push(u); } else missing.push(raw);
            });
            // Every handle dead is the same situation attack_target already recognises:
            // they were in the state this seat read and died while it was thinking.
            if (!picked.length) return this.orderedUnitsGone(ai, missing);
            scout = picked.find(u => u._exploreTurn !== turn) || null;
            if (!scout) {
                this.outcome('log.out.exploreAlreadySent', {});
                return `[ERROR] ${picked.length === 1 ? 'That unit is' : 'Those units are'} already scouting `
                     + `this turn on an earlier command, so nothing was sent. Name a different unit, or send `
                     + `this tile next turn.`;
            }
            named = missing.length ? ` (no longer yours or already dead: ${missing.join(', ')})` : '';
        } else {
            // A named type is the model's choice: with none of it free, nothing goes. It
            // used to fall back to whatever stood idle and say so in brackets -- Hermes's
            // champions and crossbowmen walked off the line to scout (asp67, 28 Oct: the
            // harness does not replace the model's choice). The automatic pick stays for
            // an explore that names no type.
            if (preferredType) {
                const pt = String(preferredType).trim().toLowerCase();
                const ofType = ai.units.filter(u => u.health > 0
                    && ((u.type || '').toLowerCase() === pt || (u.unitType || '').toLowerCase() === pt));
                if (!ofType.length) {
                    this.outcome('log.out.noUnitExplore', {});
                    return `[ERROR] You have no "${preferredType}" to explore with, so nothing was sent. `
                         + `Name a unit you have with unitIds or another unitType, or name none to send any free soldier.`;
                }
                if (!ofType.some(u => u._exploreTurn !== turn)) {
                    this.outcome('log.out.exploreAlreadySent', {});
                    return `[ERROR] Every "${preferredType}" you have is already scouting this turn on an earlier command, `
                         + `so nothing was sent. Name another unit with unitIds or another unitType, or send this tile next turn.`;
                }
            }
            scout = this.pickScout(ai, preferredType, this.tileCentre(game, t.label || this.tileLabel(t.row, t.col)));
        }
        if (!scout) {
            // Distinguish "you own nothing that can scout" from "the one that could is
            // already going somewhere else this turn". The second used to read as the
            // first, which is a different problem with a different answer.
            const anyLeft = ai.units.some(u => u.health > 0 && u.unitType !== 'support' && u._exploreTurn === turn);
            this.outcome('log.out.noUnitExplore', {});
            return anyLeft
                ? `[ERROR] Every unit that could scout is already going somewhere else this turn on an earlier `
                  + `command, so nothing was sent. One explore per free unit per turn; name unitIds to choose who goes.`
                : `[ERROR] No unit available to explore.`;
        }
        const wasBusy = scout.type === 'worker' && (!this.game.isIdleWorker(scout) || scout.task === 'repairing');
        const wasDoing = (scout.isBuilding || scout.task === 'building') ? 'building'
            : scout.task === 'repairing' ? 'repairing'
            : (scout.farmRef || scout.task === 'farm_work') ? 'farming' : 'gathering';
        const manned = this.mannedSites(ai);
        const missedChoice = preferredType && !this.scoutMatchesChoice(scout, preferredType);

        // Aim somewhere inside the tile, inset by the scout's own sight radius so it
        // reveals ground rather than hugging the border.
        const vision = game.unitVision ? game.unitVision(scout) : 15;
        const { x: tx, z: tz } = this.pointInTile(game, t.row, t.col, vision, ai);
        const eta = this.travelEtaSec(scout, tx, tz);
        this.releaseUnitForOrders(scout); // cleanly drop any harvest/farm/combat job
        scout.task = scout.type === 'worker' ? 'scouting' : null;
        scout.isMoving = true;
        scout.targetX = tx;
        scout.targetZ = tz;
        scout._exploreTurn = turn;   // a later command this turn must not retarget it
        // The rest of the route, held against the point this order aims at: the unit goes
        // on only if it arrives THERE, so any later order that sends it elsewhere ends
        // the route without having to know about it. Always written, so a new explore
        // replaces an old route.
        scout._route = { stops: then, aimX: tx, aimZ: tz };

        // Report what the tile is at NOW. A tile is ~114 units across and a scout
        // sees ~15, so one pass moves it a few percent: without this the model sends
        // a scout, sees the number barely move, and concludes explore did nothing.
        const sum = game.explorationSummary ? game.explorationSummary(ai) : null;
        const pct = (sum && sum[t.row] && sum[t.row][t.col]) | 0;
        const label = this.tileLabel(t.row, t.col);
        // "No worker was idle" answers a seat that left the pick to the harness; one that
        // named the unit is told only what it was taken from (b1453).
        const pulled = wasBusy ? ` (${ids ? 'it was pulled off' : 'no worker was idle, so one was pulled off'} ${wasDoing} — give it a job again once it arrives)` : '';
        const choiceNote = missedChoice ? ` (no idle "${preferredType}" was free, so your ${scout.type} was used instead)` : '';
        // WHICH unit went. With several explores in one turn the model has to be able to
        // tell them apart, and the handle is the name it already uses everywhere else.
        const who = scout.handle != null ? ` #${scout.handle}` : '';
        this.outcome('log.out.exploreSent', { tile: label, pct, eta });
        const route = then.length ? `, then ${then.map(s => s.label).join(', then ')}` : '';
        return `OK - Sent your ${scout.type}${who}${named || ''} to scout tile ${label} (~${eta}s to arrive)${route}. ${label} is ${pct}% explored so far; one pass uncovers only part of a tile, so expect to send scouts there again.${pulled}${choiceNote}${this.leftSitesNote(ai, manned)}`;
    }

    executeDeleteUnit(ai, game, params) {
        const raw = (params.unitType || 'worker').toString().trim();
        const type = raw.toLowerCase();
        const count = Math.max(1, Math.min(params.count || 1, 20));

        // Match on either the unit id ("militia") OR its category ("infantry"),
        // case-insensitively — the model often passes the category or a label it
        // saw rather than the exact id.
        let pool = ai.units.filter(u =>
            (u.type || '').toLowerCase() === type ||
            (u.unitType || '').toLowerCase() === type);

        if (pool.length === 0) {
            // Honest, actionable feedback: tell the model exactly what it owns.
            const counts = {};
            ai.units.forEach(u => { counts[u.type] = (counts[u.type] || 0) + 1; });
            const have = Object.entries(counts).map(([t, n]) => `${t}×${n}`).join(', ') || '(no units)';
            this.outcome('log.out.noUnitDelete', { raw, have });
            return `[ERROR] You have no "${raw}" unit to delete. Your units: ${have}. Pass one of those "type" values (the "type" field shown for each unit in "friendlyUnits").`;
        }

        // Cull the least valuable first: idle workers before working ones, and
        // otherwise the weakest unit (lowest attack + HP) so you keep your best.
        pool.sort((a, b) => {
            if (a.type === 'worker' && b.type === 'worker') {
                return (this.game.isIdleWorker(a) ? 0 : 1) - (this.game.isIdleWorker(b) ? 0 : 1);
            }
            const sa = (a.attack || 0) + (a.maxHealth || 0);
            const sb = (b.attack || 0) + (b.maxHealth || 0);
            return sa - sb;
        });

        const manned = this.mannedSites(ai);
        let removed = 0;
        const removedTypes = {};
        for (let i = 0; i < pool.length && removed < count; i++) {
            removedTypes[pool[i].type] = (removedTypes[pool[i].type] || 0) + 1;
            game.deleteOwnUnit(pool[i]);
            removed++;
        }
        const what = Object.entries(removedTypes).map(([t, n]) => `${n} ${t}`).join(', ');
        this.outcome('log.out.deleted', { what });
        return `OK - Deleted ${what}, freeing population.${this.leftSitesNote(ai, manned)}`;
    }

    executeDestroyBuilding(ai, game, buildingType, targetX, targetZ) {
        let pool = ai.buildings.filter(b => b.type === buildingType);
        if (pool.length === 0) {
            this.outcome('log.out.noBuildingDestroy', { buildingType });
            // Say what you DO own, the way delete_unit does — destroy_building acts on
            // your OWN structures, so the answer is always in friendlyBuildings.
            const counts = {};
            ai.buildings.forEach(b => { counts[b.type] = (counts[b.type] || 0) + 1; });
            const have = Object.entries(counts).map(([t, n]) => `${t}×${n}`).join(', ') || '(none)';
            return `[ERROR] You have no "${buildingType}" to destroy. Your buildings: ${have}. Pass one of those "type" values (the "type" field shown for each entry in "friendlyBuildings"). To attack an ENEMY building use attack_target instead.`;
        }
        let victim = pool[0];
        if (targetX !== undefined && targetZ !== undefined) {
            let bd = Infinity;
            pool.forEach(b => { const d = WarMath.hypot(b.x - targetX, b.z - targetZ); if (d < bd) { bd = d; victim = b; } });
        }
        const wasTC = victim.type === 'town_center';
        const remainingTC = ai.buildings.filter(b => b.type === 'town_center').length;
        if (wasTC && remainingTC <= 1) {
            this.outcome('log.out.refuseDestroyLastTC', {});
            return `[ERROR] Refusing to destroy your last Town Center — that would eliminate you.`;
        }
        const refund = this.demolitionRefund(ai, game, victim);
        game.destroyOwnBuilding(victim);
        this.outcome('log.out.destroyed', { buildingType, x: Math.round(victim.x), z: Math.round(victim.z) });
        const back = ['food', 'wood', 'stone', 'gold'].filter(k => refund[k] > 0).map(k => `${refund[k]} ${k}`).join(', ');
        return `OK - Destroyed your ${buildingType} at (${Math.round(victim.x)}, ${Math.round(victim.z)}); ${back ? back + ' returned' : 'nothing returned'}.`;
    }

    // A seat that demolishes its own building gets part of the price back (b1440, asp67):
    // a quarter of a finished building, all of a site nobody has started, and between the
    // two by how far it was built -- (1 - built) + built * 0.25. Said in the reply to
    // destroy_building and nowhere else: not in the tools, the rules or the system prompt.
    // Many models demolish to get resources back, which the game never did; whether they
    // notice that it now does, and then pull down what they need rather than whatever
    // stands, is the thing to watch. Only this command pays: a building razed by an enemy
    // returns nothing. The price is buildingCost, the one price every player pays, so the
    // starting buildings nobody paid for return the same as any other. Straight to the
    // stockpile, as refundUnstartedSite does: addResource would count it as gathered.
    // A trebuchet site not begun is that refund already (its _prepaid, in full); it is
    // taken here so it is said once and paid once.
    demolitionRefund(ai, game, building) {
        const out = Game.demolitionValue(ai, building);
        if (building._prepaid && Game.hiddenSite(building)) building._prepaid = null;
        if (!ai.resources) return out;
        for (const k of Object.keys(out)) if (out[k] > 0) ai.resources[k] += out[k];
        if (ai.resources.onResourcesChanged) ai.resources.onResourcesChanged();
        return out;
    }

    isOwnedByAI(entity, ai) {
        return entity.owner === ai.id ||
               ai.units.includes(entity) ||
               ai.buildings.includes(entity);
    }

    // Has this AI actually discovered any enemy worth attacking? Mirrors the
    // fog-of-war filtering used to build the game state: an enemy counts only if
    // it is currently visible — EXCEPT enemy wonders, which are always revealed
    // to everyone, so a known wonder counts even with zero scouting.
    // attackTargetHint and its only caller hasVisibleEnemies lived here. The hint was
    // appended to every attack rejection, in one of two forms. With enemies in sight:
    // "To list valid targets, read enemyUnits and enemyBuildings in the game state …
    // Attack one of those coordinates, or pass its exact id as params.targetId."
    // Without: "No known enemy units or buildings. enemyUnits and enemyBuildings list
    // only what one of your own units has seen."
    //
    // The first is the schema and the state read back, phrased as an instruction. The
    // second is the fog rule, which the system prompt already states — "enemyUnits is
    // what you can SEE right now; an empty list means nothing is in sight, not that
    // nothing exists" — and an empty enemyUnits in the state says the rest. Six
    // rejections carried it; each of them now names its own failure and stops.

    // ----------------------------------------------------------------
    // 13. Independent per-model update loop
    //     Every controller runs its OWN pipeline: it fires its next request
    //     as soon as its previous one returns (plus a small breather), fully
    //     concurrent with the others. No global turn order and no concurrency
    //     cap — so a faster model genuinely takes more turns. That speed is a
    //     real, intended advantage when comparing models.
    // ----------------------------------------------------------------
    // ---- Turn-based rounds -----------------------------------------------------
    // Off, seats run independent pipelines and a faster model genuinely takes more
    // turns — a real advantage, and an intended one when the question is "which model
    // plays this better in real time".
    //
    // On, the match becomes a board game played on a moving board. Every live seat is
    // handed the SAME state at the same instant and thinks in parallel; the match keeps
    // running while they do; and every answer is held until the LAST one arrives, then
    // applied together. So each seat gets exactly one move per round no matter how long
    // it took, and answering in 3s buys no earlier effect than answering in 30s.
    // Decisions-per-game-second becomes identical for every seat and latency stops
    // being the variable. A round costs the SLOWEST seat's reply, not the sum.
    //
    // The board is deliberately NOT frozen while seats think. Freezing would make every
    // move land on exactly the state it was chosen for, but it also means a 30s round
    // buys 5s of game — a match would take hours of wall clock, and a spectator watches
    // a still image. Running on costs both accuracy equally: all four read the same
    // snapshot and all four act on it the same number of seconds later.
    // Default only. The real value is per-match and set on the setup screen — a fixed
    // ceiling locked slow local models out of turn-based mode altogether, which is the
    // one mode where their slowness is supposed to stop mattering.
    static get ROUND_TIMEOUT_DEFAULT_MS() { return 90000; }
    static get ROUND_TIMEOUT_MIN_MS() { return 10000; }
    static get ROUND_TIMEOUT_MAX_MS() { return 900000; }
    roundTimeoutMs() {
        const n = Number(this._roundTimeoutMs);
        return (isFinite(n) && n > 0) ? n : OpenAIAIManager.ROUND_TIMEOUT_DEFAULT_MS;
    }

    // The hard abort for ONE model request. In turn-based mode the round deadline is
    // the authority, because it is the number we hand the model in
    // clock.secondsToAnswer and the one noteRoundMissed enforces. A fixed 180s below
    // that cut seats off while their own state promised them 240 -- the harness
    // contradicting itself, and the model paying for the difference with the turn.
    //
    // The margin matters: the round deadline must fire FIRST so the abort is reported
    // as what it is. Without it the two would race, and a missed round could be
    // announced as "timed out" -- which reads as a dead endpoint and sends anyone
    // debugging it after the wrong thing entirely.
    //
    // Real-time mode has no deadline, so the fixed guard stands: there the timeout is
    // the only thing stopping a dead endpoint from hanging a seat for the whole match.
    requestAbortMs() {
        if (!this.turnBased) return this.requestTimeout;
        return Math.max(this.requestTimeout, this.roundTimeoutMs() + 15000);
    }

    // A seat ran past the round deadline. Three things follow, and the first is the one
    // that was missing: the model is TOLD. It reads this on its next turn, alongside the
    // deadline itself in clock.secondsToAnswer, so it can decide to think less — which
    // it cannot do about a limit nobody mentioned.
    //
    // The in-flight request is aborted rather than left to land. Not aborting would
    // measure the seat's true latency, which is worth something, but each round would
    // then ask again while the last one was still running and a genuinely slow endpoint
    // would stack requests without bound. The cost is that this turn's latency is
    // censored at the timeout instead of recorded.
    //
    // It is NOT an action, so it never touches actionsAttempted or successRate. Missing
    // a deadline is a latency fact, and the mode exists precisely to stop latency being
    // scored as judgement.
    // An MCP seat whose harness has made no call to the hub for longer than a round is away
    // (asp67, 28 Oct): OpenCode hit its token limit and every round waited the full 120 s for
    // it, six times. An away seat is not asked, the round does not wait for it, and each round
    // counts as missed; its harness's next call brings it back. A turn still out decides
    // itself by its deadline, so a seat with one is never away.
    mcpAway(c) {
        const m = c && c.model;
        if (!m || m.provider !== 'mcp' || !m.mcpToken || this.seatBusy(c)) return false;
        let link = null;
        try { link = this.mcpLink(m.endpoint); } catch (e) { return false; }
        const q = link && typeof link.quietMs === 'function' ? link.quietMs(m.mcpToken) : null;
        if (q == null || q <= this.roundTimeoutMs()) return false;
        // Quiet because it is still thinking over the turn it took (asp67's match of 28 Oct,
        // 17:31: every time-out was followed by one or two rounds "away", seven in all, while
        // Strata and Hermes were mid-thought). Asked, it finds the next turn waiting at the
        // hub when it ends the late one. A harness that stopped never takes its turn.
        const took = typeof link.tookLastTurn === 'function' ? link.tookLastTurn(m.mcpToken) : null;
        return took !== true;
    }

    noteRoundMissed(controller, away = false) {
        const secs = Math.round(this.roundTimeoutMs() / 1000);
        if (controller.stats) controller.stats.roundsMissed = (controller.stats.roundsMissed || 0) + 1;
        // A round away is a round the seat owed, so it counts as asked too (b1470). A late
        // answer is counted there when its aborted request comes back; an away round has no
        // request, and the card took 53 away rounds off a total that never held them: Qwen,
        // 57 answers, read "answered 4, 95 % missed" (asp67's match of 21 Dec, 10:39).
        if (away && controller.stats) controller.stats.requests++;
        // Flag it BEFORE aborting: the rejection this causes is about to surface in
        // sendToOpenAI's catch, which otherwise cannot tell our own scissors from a
        // failing endpoint and used to bill the model for both.
        // Cut only the lanes that were asked THIS round. The handle is written per
        // request, so it lives on the lane -- reaching for controller._abort would find
        // nothing, and the deadline would be announced to the log while the request it
        // was meant to cancel ran happily on. A lane still working on an earlier round's
        // question is deliberately left alone: it is mid-pipeline, not overdue.
        for (const l of (controller.lanes || [])) {
            if (!l.busy || l.askedInRound !== this._roundNo) continue;
            l._deadlineAbort = true;
            // Refuse this lane's answer even if the reply beats the abort home: the seat
            // has already been recorded as missing this round and the board moved on.
            l.missed = true;
            try { if (l._abort) l._abort.abort(); } catch (e) { /* already settled */ }
        }
        const msg = away
            ? `[AWAY] Your harness made no call to the game for longer than a round (${secs}s), so this round was played without you, and the next ones are until it calls again.`
            : `[TIMEOUT] Your answer did not arrive within ${secs}s of the state being sent, so this round was played without you. Every round gives every player the same ${secs}s; see clock.secondsToAnswer.`;
        controller.conversationHistory.push({
            action: 'round_missed', reason: '', result: msg, failed: true
        });
        // ...and held for the seat's next turn in the rolling conversation (b1273). The
        // move history above is read by the token-saving mode alone; in the default mode
        // nothing carried this, so "the model is TOLD" was true of one mode of two.
        (controller.seat || controller)._roundMissedNote = msg;
        const civ = getCivilization(controller.aiPlayer.civilization);
        this.commitDecision({
            timestamp: Date.now(), playerId: controller.aiPlayer.id,
            civName: civ?.name || controller.aiPlayer.civilization,
            color: '#' + ((civ?.color ?? 0xffffff)).toString(16).padStart(6, '0'),
            action: 'round_missed', reason: '', params: {}, failed: true,
            // Same head as every other lost turn: which move went missing, and the
            // time the seat was given for it. A card reading "now" beside a column of
            // numbered moves is the one entry a reader cannot place.
            move: ((this.transcripts && this.transcripts.turnsFor(controller.aiPlayer.id)) || 0) + 1,
            latencyMs: this.roundTimeoutMs(),
            // The ROUND this belongs to. A miss is logged when the deadline expires,
            // which is `secs` after the round opened — by then the other seats have long
            // since acted and later rounds have scrolled past, so the entry sits nowhere
            // near the turn it explains and reads as a seat skipped in silence. The
            // number is the only thing that pairs them up again.
            round: this._roundNo,
            error: msg.replace(/^\[(TIMEOUT|AWAY)\]\s*/, ''), lang: controller.model && controller.model.language,
            outcomeCode: 'log.out.roundMissed', outcomeParams: { secs, round: this._roundNo }
        });
        // Every other writer trims; this one did not, so a long match let the log grow
        // past its own cap through exactly the entries worth keeping least.
        if (this.decisionLog.length > this.maxLogEntries) this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        // On file as a MARKER, not a turn. record() would increment the turn counter and
        // make a skipped round indistinguishable from a move, inflating turnsFor() and
        // the decision count with it — so note() appends without touching either.
        //
        // The absence was unreadable in the other direction too. One seat in a real match
        // had 871 seconds between snapshots, and nothing on file said whether it had been
        // asked twenty times and missed them all or simply thought once. Those are
        // opposite conclusions about a model, and a transcript meant to be handed on
        // should not leave the reader to guess between them.
        if (this.transcripts) {
            const t0 = (this.game && this.game._timeline && this.game._timeline.t0) || Date.now();
            this.transcripts.note(controller.aiPlayer && controller.aiPlayer.id, {
                type: 'round_missed',
                at: Date.now(),
                round: this._roundNo,
                // Same clock as every state snapshot and the timeline graph, so a reader
                // can place the gap on the curve without converting anything.
                matchSeconds: Math.max(0, Math.round((Date.now() - t0) / 1000)),
                deadlineSeconds: secs,
                ...(away ? { away: true } : {}),
                note: msg
            });
        }
    }

    // Is the question this answer was given to still the one on the table? Both halves
    // are load-bearing: the number catches an answer overtaken by a later round, and
    // the phase catches the round that resolved WITHOUT this seat — a timeout flush
    // leaves the number untouched, so the number alone would let that answer through.
    roundStillOpen(round) { return this._roundPhase === 'wait' && round === this._roundNo; }

    // ---- Lane pool ----------------------------------------------------------
    // At one lane these are exactly the old `controller.pending` boolean, spelled
    // out. At more than one they are the only place that knows the difference.
    // The rolling-history record THIS request wrote, for the outcome to be attached to.
    // Falls back to the newest record, which is the same thing whenever a seat has only
    // one request in the air -- and is all there is to go on when the caller is a seat
    // rather than a lane.
    logTurnFor(c) {
        const log = (c && c.turnLog) || [];
        if (c && c._logTurn && log.indexOf(c._logTurn) !== -1) return c._logTurn;
        return log[log.length - 1];
    }

    seatBusy(c) { return !!(c && c.lanes && c.lanes.some(l => l.busy)); }
    freeLane(c) { return (c && c.lanes && c.lanes.find(l => !l.busy)) || null; }
    releaseLanes(c) { if (c && c.lanes) c.lanes.forEach(l => { l.busy = false; }); }

    // Has this seat put an answer on the table for the round now open? THIS, not
    // "is a request out", is what a round waits for. At one lane the two are the
    // same sentence; at more than one a seat almost always has a request out --
    // that is the point of the pipeline -- and asking the old question would leave
    // every round hanging until the deadline.
    seatAnswered(c) { return !!c && c.answeredRound === this._roundNo; }

    // Is there anything left to WAIT for from this seat this round? Answered counts, and
    // so does having run out of ways to answer: no fresh ask left in the budget and no
    // request still in the air.
    //
    // The round predicate used to be "is a request out", and a request that FAILED
    // cleared that instantly, so a seat with a broken endpoint simply contributed
    // nothing and the round moved on. Asking "has it answered" instead lost that: a
    // seat whose every request 400s never answers, so every round sat until the
    // deadline -- 150s of a frozen game per round, for an endpoint that was refusing
    // in two seconds. Answered OR out of options restores it without giving up what
    // the lane pipeline needs.
    seatSettled(c) {
        if (this.seatAnswered(c)) return true;
        return !(c._kickoffBudget > 0) && !this.seatBusy(c);
    }

    // How far apart two lanes of one seat should be kicked off: the seat's own
    // recent reply time divided by its lane count, so N lanes land evenly spaced
    // rather than in a clump. Measured, never configured -- an endpoint that slows
    // down as the context grows (+77% across a match is normal here) would make any
    // constant wrong by the second half.
    // Spacing between a seat's lane kickoffs BEFORE any of its own latencies are known.
    // Only turn 1 has no measurement to go on, and turn 1 is the worst moment to guess
    // small: every lane opens on the same untouched board, so N identical full-context
    // prefills race each other for N answers to one question.
    LANE_COLD_START_STAGGER() { return 10000; }

    laneStagger(c) {
        const cap = (c.lanes || []).length || 1;
        const lat = (c.laneLatencies || []).slice().sort((a, b) => a - b);
        const med = lat.length ? lat[Math.floor(lat.length / 2)] : 0;
        // The old cold-start fallback was `(this.turnInterval * cap) / cap` -- the lane
        // count cancels, so it returned turnInterval whatever N was, and a 3-lane seat
        // opened all three inside 3s of match start. asp67 caught it watching the box:
        // three concurrent prefills of the same turn-1 state, which is the one board on
        // which the extra lanes cannot even disagree. Prefill is compute-bound and does
        // NOT batch, so that burst is paid in full and buys nothing.
        if (!med) return Math.max(this.turnInterval, this.LANE_COLD_START_STAGGER());
        return Math.max(this.turnInterval, med / cap);
    }

    // Reply-level failures only: a request that came back with nothing playable in it.
    // Deliberately NOT invalidActions/actionsRejected -- those are per-command verdicts
    // on a reply that DID answer, and a seat whose answer was merely wrong was never in
    // danger of losing the round. This is the counter a rescue is measured against.
    laneFailTotal(c) {
        const s = c.stats;
        if (!s) return 0;
        return (s.timeouts || 0) + (s.networkErrors || 0) + (s.parseFails || 0)
             + (s.truncatedReplies || 0) + (s.noActionReturns || 0)
             + (s.contextOverflows || 0);
    }

    // Top up each seat's pipeline. Called at round open AND every tick while a round
    // is open, because the second lane of a seat must start PART WAY through a round,
    // not at its edge -- starting both at the same instant would have them land
    // together and buy nothing.
    fillLanes(live, now) {
        for (const c of live) {
            // NOT gated on whether the seat has already answered. That skip was the
            // drain: a seat that answered early sat with a free lane doing nothing
            // while the round waited on the OTHER seat, and by the time the next round
            // opened the pipeline had emptied. Both lanes then started together, landed
            // together, and emptied together -- 13 of 38 rounds asking both at once,
            // with landings 0s apart between two-minute droughts.
            //
            // A pipeline is full or it is not a pipeline. A lane that comes free takes
            // fresh work at once; its answer serves whichever round is open when it
            // lands. One answer per round is still enforced, but at the ANSWER, where
            // it belongs -- not by leaving hardware idle.
            if (!(c._kickoffBudget > 0)) continue;   // this round's asks are spent -- see below
            if (!this.freeLane(c)) continue;         // every lane in the air
            // The stagger applies whenever this seat ALREADY has a request out -- we are
            // topping a pipeline up, not starting one, and the new lane has to land in
            // the gap rather than beside its sibling.
            //
            // Asking instead how many lanes are free reads one lane too late: the moment
            // the first starts, exactly one is free, so the test was never true and both
            // launched in the same tick. They then landed together, the round took the
            // first answer and binned the second, and the seat paid two inferences per
            // round for one turn of play -- 14 requests over 7 rounds, measured.
            // At one lane a busy lane means no free lane, so this never runs.
            // Unconditional. Gating on "is a lane already busy" fails in exactly the
            // case that matters: when BOTH lanes have come free, busy is 0, the test is
            // skipped, and the pair is launched back to back -- so they land together,
            // free together, and launch together again. Self-reinforcing, and measured
            // at 13 of 38 rounds asking both lanes at once, with landings 0s apart
            // bracketed by two-minute droughts. What the gate is for is the SPACING
            // between one seat's consecutive asks, which has nothing to do with how
            // many are in the air at the time.
            if (c.lanes.length > 1 && c._lastKickoff
                && (now - c._lastKickoff) < this.laneStagger(c)) continue;
            c._kickoffBudget--;
            this.startTurn(c, now);
        }
    }

    // How many fresh asks a seat may open in the round about to start: enough to fill
    // its lanes, counting the ones already working on an earlier round's question.
    //
    // At one lane that is exactly one, which is what stops a seat whose request just
    // errored from being handed another the same round -- a failing endpoint would
    // otherwise be retried until the deadline, which is how a poisoned history once
    // cost 39 consecutive rounds. At two lanes it is two on the first round (both
    // empty, both prime) and one thereafter (one lands, one is still thinking).
    resetKickoffBudget(live) {
        for (const c of live) {
            // The lane count, flat -- not "minus the ones already working". Subtracting
            // them was right while a seat could only be asked before it answered; now a
            // lane that frees mid-round must be able to take work, and the old figure
            // was exactly zero in that case. Which re-drained the pipeline it was meant
            // to keep full.
            //
            // What it still bounds is a seat with a broken endpoint: at most `lanes`
            // fresh asks per round, so a refusing seat cannot be retried in a loop
            // until the deadline. That is the whole job this number has left.
            c._kickoffBudget = (c.lanes || []).length;
        }
    }

    // Stop every request this seat has out. The abort handle is written per REQUEST
    // and therefore lives on the lane -- reaching for controller._abort would find
    // nothing and cancel nothing, which is how a retired seat kept talking.
    abortLanes(c, reason) {
        if (!c) return;
        c._abortReason = reason;
        for (const l of (c.lanes || [])) {
            l._abortReason = reason;
            try { if (l._abort) l._abort.abort(); } catch (e) { /* already settled */ }
        }
        this.releaseLanes(c);
    }

    updateTurnBased(now, pausing) {
        const active = this.aiControllers.filter(c => {
            if (this.isControllerDefeated(c)) { if (!c.defeated) this.markDefeated(c); return false; }
            return !c.paused;
        });
        const away = active.filter(c => this.mcpAway(c));
        const live = away.length ? active.filter(c => !away.includes(c)) : active;
        const game = this.game, lockstep = !!(game && game._lockstep);
        // While there is a model to play a round with, the limited rule-based seats play it
        // too, one turn each (flushRound). With none left they go by their own clock again.
        this.setBotRounds(live.length > 0);
        // Lockstep with no model seat left to wait for (all paused, all rule-based, all
        // defeated): the world plays slice after slice rather than standing still forever.
        if (!live.length) { if (lockstep && game.lockstepFrozen()) game.grantLockstep(); return; }

        if (this._roundPhase === 'wait') {
            // Keep the pipelines full while the round runs. A seat whose second lane
            // is still free is mid-priming; it must get going now, not at the next
            // round edge, or its lanes never spread apart.
            this.fillLanes(live, now);
            if (live.some(c => !this.seatSettled(c))) {
                if (now - this._roundStartedAt <= this.roundTimeoutMs()) return;
                // One unreachable endpoint must not stall the other three: release
                // them, let the round resolve, and the slow seat simply misses it.
                // Missing seats are told so on their next turn — a deadline enforced
                // in silence is one a model cannot budget against.
                // "Has not answered", not only "has a request out" (b1275): with more
                // than one lane a seat that answered nearly always has the next request
                // out already, and it was booked a missed round, told so, and had that
                // request cut, whenever another seat ran late.
                live.filter(c => this.seatBusy(c) && !this.seatAnswered(c)).forEach(c => this.noteRoundMissed(c));
                // Only the lanes that owed THIS round are released; noteRoundMissed has
                // just cut them. A lane still working an earlier round's question is
                // mid-pipeline and is left alone -- releasing it would free a slot the
                // request still occupies, and the next kickoff would overwrite it.
            }
            this.flushRound(live);
            this._roundPhase = 'ask';
            this._roundEndedAt = now;
            return;
        }
        // A pause asked for mid-round is honoured HERE, at the boundary: the round that
        // was already asked has just flushed above, and the next one is simply not
        // opened. Pausing therefore always lands between rounds, never inside one.
        if (pausing) return;
        // The same breather real-time turns get, so four fast endpoints cannot spin
        // rounds quicker than the game can show them.
        if (this._roundEndedAt && now - this._roundEndedAt < this.turnInterval) return;
        this._roundNo++;
        this._roundStartedAt = now;
        this._roundPhase = 'wait';
        away.forEach(c => this.noteRoundMissed(c, true));
        // Clearing first matters for a seat that was paused mid-round: its answer to a
        // question two rounds old must not be waiting in the queue when it comes back.
        // answeredRound goes with it -- it is the round's own tally of who has spoken.
        live.forEach(c => { c.queuedAction = null; c.answeredRound = null; });
        // Watermark for the rescue counter. Comparing totals across the round beats
        // hooking each failure path: timeouts, truncation, parse breaks and prose-only
        // replies all end a lane's turn the same way, and a counter that has to be
        // wired into six call sites is a counter that misses the seventh one added later.
        live.forEach(c => { c._failMark = this.laneFailTotal(c); });
        this.resetKickoffBudget(live);
        this.fillLanes(live, now);
        // Lockstep (b1090, asp67): the seats have the world as it stands, and the slice
        // starts over from here. The world plays on while they think and halts at the
        // slice's end if they are still thinking, so the state a seat answers is never
        // older than one slice. When every move is in sooner, the round simply ends
        // there (above) and the next one is asked on the current world. Until b1089 the
        // world stood still through the thinking and played the slice after the moves,
        // so a round took the thinking time PLUS the slice on screen.
        if (lockstep) game.restartLockstep();
    }

    // Where a round takes effect. Every move runs here, back to back, with no
    // simulation in between — that is what makes them simultaneous, and it is the
    // whole point of the mode. JS still has to run them in SOME order, and the first
    // mover wins a contested build spot, so the order rotates by round instead of
    // permanently favouring seat one.
    // A rescue: this seat lost a lane to a failure during the round and still has an
    // answer to play, so a round it would have forfeited on one lane is a round it gets
    // to act in. Called from flushRound, where "did the seat answer" is finally true or
    // false -- queuedAction is what flushRound is about to spend.
    //
    // Single-lane seats are excluded by construction rather than by a flag: with one lane
    // a failure means no queuedAction, so the condition cannot hold. The explicit length
    // check is belt and braces, and it is what makes that reasoning readable.
    //
    // Its own method because flushRound executes the round, and a counter that can only
    // be exercised by running a whole match is a counter nobody checks. This one cannot
    // be tested by a normal match at all: the seats that would rescue are the flaky ones,
    // and a healthy pairing produces zero -- which is indistinguishable from broken.
    notePipelineRescues(live) {
        let n = 0;
        for (const c of live) {
            if (!c.stats || (c.lanes || []).length < 2) continue;
            if (!c.queuedAction) continue;
            if (this.laneFailTotal(c) > (c._failMark || 0)) {
                c.stats.laneRescued = (c.stats.laneRescued || 0) + 1;
                n++;
            }
        }
        return n;
    }

    flushRound(live) {
        this.notePipelineRescues(live);
        // Held failures first, so a seat that contributed nothing still appears in its
        // round rather than vanishing from it.
        for (const c of live) {
            // Control entries first: a dropped answer happened DURING the round, before
            // the moves below run at its close. commitDecision unshifts, so committing
            // it first is what puts it under them where it belongs.
            if (c.pendingControl && c.pendingControl.length) {
                for (const e of c.pendingControl) this.commitDecision(e);
                c.pendingControl = [];
            }
            for (const lane of (c.lanes || [])) {
                if (!lane.pendingLog || !lane.pendingLog.length) continue;
                for (const e of lane.pendingLog) this.commitDecision(e);
                lane.pendingLog = [];
            }
        }
        const queued = live.filter(c => c.queuedAction).concat(this.botsInRound().map(bot => ({ bot })));
        if (queued.length > 1) queued.push(...queued.splice(0, this._roundNo % queued.length));
        for (const c of queued) {
            if (c.bot) { if (!this._stopped) this.playBotTurn(c.bot); continue; }
            const action = c.queuedAction;
            // Run it AS the lane that produced it, not as the seat. Everything the
            // executor reads about "this turn" -- the history record to hang the outcome
            // on, the idle count the state advertised -- was written by that lane, and
            // the seat sees whichever lane wrote last. The seat is the fallback for a
            // single-lane seat, where the two are the same object anyway.
            // A facade over the answering lane carrying that answer's own context, so
            // the lane's newer request -- already in flight by now -- is neither read
            // from nor written over. Falls through to the lane, and past it to the seat,
            // for everything the answer does not pin.
            let actor = c.answeringLane || c;
            if (c.answeringLane && c.answerContext) {
                actor = Object.assign(Object.create(c.answeringLane), c.answerContext);
            }
            c.queuedAction = null;
            c.answeringLane = null;
            c.answerContext = null;
            if (this._stopped || c.defeated) continue;
            try { this.executeTurn(actor, action); }
            catch (err) {
                console.error(`[OpenAIAI] Queued action failed for ${c.id}:`, err);
                this.logExecutionFailure(actor, 'tool_call_failed', 'This reply could not be executed.');
            }
        }
    }

    // ---- Rule-based seats in a round (asp67, 1 January 2027) -------------------
    // Turn-based is the mode that makes a comparison fair, and there an easy, normal or
    // hard rule-based seat plays as a model does: one turn a round, three commands, taken
    // in the same rotation (AIManager.roundTurn). Classic keeps its own clock.
    // Both calls change the world, so both are recorded as inputs for the replay.
    setBotRounds(on) {
        const brain = this.game && this.game.aiManager;
        if (!brain || !brain.setRounds || !!brain.rounds === on || !brain.limitedSeats().length) return;
        brain.setRounds(on);
        this.noteInput('rounds', null, { on });
    }
    botsInRound() {
        const brain = this.game && this.game.aiManager;
        if (!brain || !brain.rounds) return [];
        return brain.limitedSeats().filter(ai => !this.game.isPlayerEliminated(ai));
    }
    playBotTurn(ai) {
        this.game.aiManager.roundTurn(ai);
        this.noteInput('bot', null, { bot: ai.id, round: this._roundNo });
    }

    async update(deltaTime) {
        if (this.aiControllers.length === 0) return;
        const now = Date.now();

        // Continuously record what each model has discovered. Discovery used to be
        // sampled only at a model's own turn, but the fog reveals as units MOVE — so
        // a scout could sweep past a node (revealing it on the map) and move on
        // between turns, leaving the model thinking it never found it. Scan a few
        // times a second so "seen on the map" always equals "known to the model".
        if (this._stopped) return; // match ended/restarted — issue no more turns

        // PAUSE, in two beats. Beat one: stop opening anything new but keep updating,
        // so answers already in flight arrive and — in turn-based — the round they
        // belong to still flushes. Beat two: once no seat is waiting on a reply and no
        // reply is waiting to be applied, the world is genuinely idle and freezes.
        //
        // Returning early on the press instead would strand every queued move: in
        // turn-based they sit in queuedAction and only flushRound can spend them, so
        // the gate has to let the round finish rather than jump the fence.
        const pausing = !!(this.game && this.game.pauseState !== 'running');
        if (pausing) {
            const busy = this.aiControllers.some(c => this.seatBusy(c) || c.queuedAction);
            if (!busy) {
                this.game.pauseState = 'paused';
                this.noteMatchEvent({ kind: 'paused' });
                if (this.game.ui && this.game.ui.updateSimSpeedButton) this.game.ui.updateSimSpeedButton();
                return;   // no messages sent, no turns issued, no time passing
            }
        }

        // Discovery runs per simulation step (observeStep, called from Game.tick).
        this.updateAttackReports(now);

        if (this.turnBased) { this.updateTurnBased(now, pausing); return; }

        for (const controller of this.aiControllers) {
            if (this.isControllerDefeated(controller)) {                       // out of the match
                if (!controller.defeated) this.markDefeated(controller);       // stop it (once)
                continue;
            }
            if (controller.paused) continue;                                  // spectator paused it
            if (pausing) continue;                                            // pause requested: open nothing new
            if (!this.freeLane(controller)) continue;                          // every lane busy
            if (now - controller.lastTurnTime < this.turnInterval) continue;  // small breather
            // Free-running has no round edge to space lanes against, so the stagger is
            // the only thing keeping a seat's lanes apart. Without it they clump on the
            // 1.5s breather, land together, and cost N times the tokens for one turn's
            // worth of play. Inert at one lane, where the seat has nothing to clump with.
            if (controller.lanes.length > 1
                && (now - controller._lastKickoff) < this.laneStagger(controller)) continue;
            this.startTurn(controller, now);
        }
    }

    // A defeated model must stop sending requests. "Defeated" uses the SAME rule as
    // arena win detection (game.isPlayerEliminated): no unit that can fight and no way
    // left to get one — so controller-stop and the last-player-standing check never
    // disagree.
    isControllerDefeated(controller) {
        const ai = controller && controller.aiPlayer;
        if (!ai) return true;
        if (this.game && typeof this.game.isPlayerEliminated === 'function') {
            return this.game.isPlayerEliminated(ai);
        }
        return ai.units.length === 0 && ai.buildings.length === 0; // fallback
    }

    // Player game only: an LLM opponent whose endpoint is unreachable is handed to
    // the rule-based AI so the human still has a real opponent. Removes the LLM
    // controller and lets aiManager drive that player from now on.
    demoteToRuleBased(lane) {
        // Called from inside the send path, so what arrives is a LANE. Retiring a seat
        // is a seat operation: the identity filter below compares against the objects in
        // aiControllers, and a lane is never one of them -- it would match nothing, log
        // the handover, and leave the LLM controller in the list still firing requests.
        const controller = (lane && lane.seat) || lane;
        if (!controller || controller._demoted) return;
        controller._demoted = true;
        const ai = controller.aiPlayer;
        this.noteChange(ai, { type: 'adaptation', kind: 'demoted' });
        if (ai) this.noteInput('demote', ai.id);
        this.aiControllers = this.aiControllers.filter(c => c !== controller);
        this.abortLanes(controller, 'handed to the rule-based AI');
        if (ai) {
            this.game.aiManager.openAIControlled.delete(ai.id); // rule-based brain takes over
            const civ = getCivilization(ai.civilization);
            this.commitDecision({
                timestamp: Date.now(), playerId: ai.id,
                civName: civ?.name || ai.civilization,
                color: '#' + ((civ?.color ?? 0xffffff)).toString(16).padStart(6, '0'),
                action: 'fallback_rule_based', reason: '', params: {}, failed: true, error: null, isControl: true
            });
            if (this.decisionLog.length > this.maxLogEntries) this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        }
        if (this.game.ui && this.game.ui.updateOpponentsPanel) this.game.ui.updateOpponentsPanel();
        console.log(`[OpenAIAI] ${ai && ai.id}: endpoint unreachable — handed to the rule-based AI.`);
    }

    // Permanently retire a defeated controller: abort its in-flight request, mark it
    // so any late resolution is dropped, and note it once in the spectator log.
    markDefeated(lane) {
        const controller = (lane && lane.seat) || lane;   // seat operation; see demoteToRuleBased
        if (!controller) return;
        controller.defeated = true;
        // A seat out of the match is not silent: its silence ends here (ui.seatMetrics).
        if (!controller.defeatedAt) controller.defeatedAt = Date.now();
        if (controller.aiPlayer) controller.aiPlayer._eliminated = true;
        // Before the abort below, and deliberately fire-and-forget: this seat is out, so
        // nothing in the match is waiting on its answer.
        try { this.askFinalWord(controller, 'defeated'); } catch (e) { /* never block a retirement */ }
        this.abortLanes(controller, 'seat defeated');
        controller.seat.pendingAttackReports = [];
        controller.seat.pendingControl = [];      // a held card outlives nothing
        controller.seat.answerContext = null;
        const ai = controller.aiPlayer;
        if (ai) {
            const civ = getCivilization(ai.civilization);
            this.commitDecision({
                timestamp: Date.now(), playerId: ai.id,
                civName: civ?.name || ai.civilization,
                color: '#' + ((civ?.color ?? 0xffffff)).toString(16).padStart(6, '0'),
                action: 'defeated', reason: '', params: {}, failed: true, error: null, isControl: true
            });
            if (this.decisionLog.length > this.maxLogEntries) this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        }
        console.log(`[OpenAIAI] ${controller.id} defeated — controller stopped.`);
    }

    // Halt this manager for good: abort in-flight requests and make any late
    // resolution a no-op. Called when a match ends or a new one starts, so the
    // previous match's slow requests can't spend more quota or spawn stray units
    // into the next match's shared scene.
    // startFailed (6 Dec): the arena's Start failed and its setup is shown again for another
    // try. Its MCP seats stay joined and waiting for that try: an "over" told their harnesses
    // the match was over and to stop playing, before it had begun (asp67: Hermes heard "The
    // match is over. Stop playing" three times between joining and the season's first turn).
    stop(seriesOpts = null, { startFailed = false } = {}) {
        this._stopped = true;
        // The harnesses hear it once: a stopped manager is stopped again as the next match
        // starts (game.js), and a second "over", sent then, reached a harness that had joined
        // that next match. A failed start's manager tells them nothing, then or later.
        const tellMcp = !this._mcpTold && !startFailed;
        this._mcpTold = true;
        for (const c of this.aiControllers) {
            this.abortLanes(c, 'match stopped');
            // An MCP seat's harness is waiting on the hub: tell it the match is over, so
            // its wait_for_turn ends the loop instead of waiting on (docs/MCP-ARENA.md).
            // The shared link, not only one this match has used: a match quit before the
            // seat's first turn never registered one, and its harness heard nothing.
            // A seat asked for its final word has had the closing message, which ends the
            // match for it; a bare "over" after it would only cut that short.
            if (tellMcp && c.model && c.model.provider === 'mcp' && c.model.mcpToken && !c._finalWordAsked) {
                const base = String(c.model.endpoint || 'http://127.0.0.1:8765');
                const link = (this._mcpLinks && this._mcpLinks.get(base))
                    || (typeof WarMcpLink === 'function' ? WarMcpLink.shared(base) : null);
                if (link) {
                    try { link.over(c.model.mcpToken, { defeated: !!c.defeated }, seriesOpts); }
                    catch (e) { /* the hub is gone: nothing waits on it */ }
                }
            }
            c.pendingAttackReports = [];     // drop unresolved arrival reports
            c.pendingControl = [];           // ...and any card held for a round that will not come
            c.answerContext = null;
        }
        this.pendingRequests.clear();
    }

    // Persistently remember every resource node any of a model's units/buildings
    // has had within vision range (matches the fog-of-war the spectator sees).
    // Runs EVERY frame, in lockstep with the fog reveal — a 500ms sample used to
    // miss a fast unit that only grazed a node's vision radius for a moment, so
    // the node showed on the map (fog reveals per-frame) but never entered the
    // model's known set. The `.has(idx)` skip keeps this cheap: each node is
    // distance-checked only until it is first discovered, then skipped forever.
    // Discovery, once per simulation sub-step. It ran once per update, which is once
    // per drawn frame: what a model knew depended on the frame rate and on whether the
    // spectator's tab was visible. A hidden tab ticks four times a second, and a unit
    // grazing past a node between two ticks never found it.
    observeStep() {
        if (this._stopped || this.aiControllers.length === 0) return;
        this.updateResourceDiscovery(Date.now());
        this.updateEnemyBuildingDiscovery();
    }

    updateResourceDiscovery(now) {
        const resources = (this.game.terrain && this.game.terrain.resources) || [];
        if (!resources.length) return;
        for (const controller of this.aiControllers) {
            const ai = controller.aiPlayer;
            if (!ai) continue;
            if (!ai._knownResIdx) ai._knownResIdx = new Set();
            const see = this.visionTestFor(ai, this.game);
            for (let idx = 0; idx < resources.length; idx++) {
                if (ai._knownResIdx.has(idx)) continue;        // already known — skip
                const r = resources[idx];
                if (see(r.x, r.z)) ai._knownResIdx.add(idx);
            }
        }
    }

    // One side of an engagement as the models read it: everyone who struck, healed or was
    // struck (b1447), with what they dealt. "lost" is always said, {} when nothing (b1041):
    // an absent key was the only sign a side had lost nothing, and a model could miss it.
    static battleSideJson(b, ownerId) {
        const side = b.sides[ownerId] || {}, fought = side.involved || {}, struck = (b.struck && b.struck[ownerId]) || {};
        const involved = {};
        for (const type of new Set([...Object.keys(fought), ...Object.keys(struck)])) {
            const e = fought[type] || { ids: [] };
            const o = { n: new Set([...e.ids, ...(struck[type] || [])]).size };
            if (e.dmgUnits > 0) o.dmgUnits = Math.round(e.dmgUnits);
            if (e.dmgBuildings > 0) o.dmgBuildings = Math.round(e.dmgBuildings);
            if (e.healed > 0) o.healed = Math.round(e.healed);
            involved[type] = o;
        }
        // A copy (b1448): the state is sent at once but recorded when the answer is in, and the
        // ledger's own object went on counting, so a transcript held deaths the seat never read.
        return { involved, lost: Object.assign({}, side.lost) };
    }

    // What a research does, for "research.available" (b1452). It carried the price and the
    // host but not the effect, which the human player reads in the research menu: seats
    // guessed from the name, and one bought "speed" for its scouts and army (it is the
    // villagers'). Written from the data the rules apply, in the ids the state uses, so it
    // cannot say something else than what happens.
    static techEffect(civId, techId, tech) {
        const parts = [];
        const opens = ((tech.unlocks && tech.unlocks.buildings) || []).slice();
        const units = (typeof getCivilization === 'function' && typeof getUnitDefFor === 'function' && typeof OpenAIAIManager.prototype.trainableUnitsFor === 'function')
            ? OpenAIAIManager.prototype.trainableUnitsFor(civId).map(u => u.id).filter(id => (getUnitDefFor(civId, id) || {}).requiresTech === techId) : [];
        for (const id of ((tech.unlocks && tech.unlocks.unitTypes) || []).concat(units)) if (!opens.includes(id)) opens.push(id);
        if (opens.length) parts.push('unlocks ' + opens.join(', '));
        const b = tech.bonus;
        if (b) {
            const who = { all_military: 'all military units', all_units: 'all units', all_buildings: 'all buildings', worker: 'workers', ranged: 'ranged units' }[tech.appliesTo] || tech.appliesTo;
            const pc = v => '+' + Math.round(v * 100) + '%';
            const gains = [];
            if (b.attack) gains.push('+' + b.attack + ' attack');
            if (b.health) gains.push('+' + b.health + ' health');
            if (b.range) gains.push('+' + b.range + ' range');
            if (b.speed) gains.push(pc(b.speed) + ' speed');
            if (b.harvestRate) gains.push(pc(b.harvestRate) + ' carried per trip');
            if (b.buildSpeed) gains.push(pc(b.buildSpeed) + ' building speed');
            if (b.trainSpeed) gains.push(pc(b.trainSpeed) + ' training speed');
            if (b.visionRange) gains.push(pc(b.visionRange) + ' sight');
            if (b.buildingDamage) gains.push(pc(b.buildingDamage) + ' damage to buildings');
            if (gains.length) parts.push(who + ' ' + gains.join(', '));
            // Priests heal at 0.8 of the full rate until this is held (Game.updateHealing).
            if (b.healPower) parts.push('priests heal ' + pc(b.healPower / 0.8) + ' per second');
            // Track Reading (b1467): named by the scout ids this civilization trains.
            if (b.scoutSight) {
                const scouts = (typeof OpenAIAIManager.prototype.trainableUnitsFor === 'function' && typeof Game !== 'undefined' && Game.isScout)
                    ? OpenAIAIManager.prototype.trainableUnitsFor(civId).map(u => u.id).filter(id => Game.isScout({ type: id })) : [];
                parts.push((scouts.length ? scouts.join(', ') : 'scouts') + ' sight ' + b.scoutSight + ', in place of any other sight');
            }
        }
        return parts.join('; ');
    }

    // Is anybody building this site: at it, on the way, or fighting off an attacker and
    // coming back to it (a worker's self-defense, an engineer's job kept through a fight)?
    static siteStaffed(ai, site) {
        return (ai.units || []).some(u => u && u.health > 0 && (
            (u.task === 'building' && u.buildTarget === site)
            || (u._engineerJob && u._engineerJob.target === site)
            || (u._selfDefense && u._draftReturn && u._draftReturn.task === 'building' && u._draftReturn.buildTarget === site)));
    }

    // An enemy building as a seat sees it: what the state lists, taken at the moment of
    // seeing (b1041). Remembered entries repeat it until the building is seen again.
    static buildingSighting(b, game) {
        return { id: b.id, type: b.type, x: Math.round(b.x), z: Math.round(b.z),
                 owner: game.seatLabel(b.owner), healthPct: Math.round((b.health / b.maxHealth) * 100),
                 ...OpenAIAIManager.withReach(((typeof getBuildingDef === 'function' && getBuildingDef(b.type)) || {}).range),
                 // A site still being built, and how far along, as last seen (b1110): a
                 // forward tower going up is something the other side can answer.
                 ...(b.underConstruction ? { state: 'under_construction',
                     buildPct: Math.round(Math.min(1, (b.buildProgress || 0) / (b.buildTime || 10000)) * 100) } : {}) };
    }

    // Does what is remembered of a building still hold, in the two things that change?
    static sightingStands(snap, b) {
        if (!snap || snap.healthPct !== Math.round((b.health / b.maxHealth) * 100)) return false;
        if (!b.underConstruction) return snap.state !== 'under_construction';
        return snap.state === 'under_construction'
            && snap.buildPct === Math.round(Math.min(1, (b.buildProgress || 0) / (b.buildTime || 10000)) * 100);
    }

    // Persistently remember every ENEMY BUILDING a model has seen, as it last looked
    // (buildings are static, so a discovered base should stay known even after your
    // units look away — just like resources). Enemy UNITS are deliberately NOT remembered:
    // they move, so a stale position would mislead. Runs every frame; drops a
    // remembered building once it is destroyed/removed.
    updateEnemyBuildingDiscovery() {
        const all = this.game.getAllBuildings();
        for (const controller of this.aiControllers) {
            const ai = controller.aiPlayer;
            if (!ai) continue;
            if (!ai._knownEnemyBuildings) ai._knownEnemyBuildings = new Set();
            let see = null;   // built only if there is something to ask it
            const seen = ai._enemyBuildingSeen;
            for (const b of all) {
                if (ai.buildings.includes(b)) continue;            // own building
                if (b.health <= 0) { ai._knownEnemyBuildings.delete(b); continue; } // gone
                // Known, and still as remembered: nothing to look at. One that has changed
                // is remembered anew if it is in sight (b1457): two towers were watched
                // being finished between turns, and the state kept calling them 15% built.
                // A Wonder is public: every state shows it as it is.
                if (ai._knownEnemyBuildings.has(b)
                    && (b.isWonder || OpenAIAIManager.sightingStands(seen && seen.get(b), b))) continue;
                if ((typeof Game !== 'undefined' && Game.hiddenSite && Game.hiddenSite(b))) continue;   // an unstarted trebuchet site (b1110)
                if (b.isWonder || (see || (see = this.visionTestFor(ai, this.game)))(b.x, b.z)) {
                    ai._knownEnemyBuildings.add(b);
                    // As it looked at that moment (b1041): seen between turns, it is
                    // remembered from here, not from whenever the next state is built.
                    if (!ai._enemyBuildingSeen) ai._enemyBuildingSeen = new Map();
                    ai._enemyBuildingSeen.set(b, OpenAIAIManager.buildingSighting(b, this.game));
                }
            }
            // Fallen, with its spot in sight: forgotten then, not only if a state happens
            // to be built while somebody still stands there (b1457).
            if (seen) for (const [b, snap] of seen) {
                if (b.health <= 0 && (see || (see = this.visionTestFor(ai, this.game)))(snap.x, snap.z)) seen.delete(b);
            }
        }
    }

    // Spectator pause/resume: a paused model issues no more requests (useful when a
    // model has exhausted its API quota). Returns the new paused state.
    setPaused(aiId, paused) {
        const controller = this.aiControllers.find(c => c.id === aiId);
        if (!controller) return null;
        if (!!controller.paused !== !!paused) {
            this.noteChange(controller.aiPlayer, { type: 'intervention', kind: paused ? 'seatPaused' : 'seatResumed', human: true });
        }
        // When it was paused, for the results' silence (ui.seatMetrics): a seat the user
        // paused is not silent (asp67, 28 Oct: OpenCode, paused 9 minutes, was tagged so).
        if (paused && !controller.paused) controller._pausedAt = Date.now();
        if (!paused && controller.paused && controller._pausedAt) {
            (controller._pauseLog || (controller._pauseLog = [])).push([controller._pausedAt, Date.now()]);
            controller._pausedAt = null;
        }
        // An MCP seat: its open turn is closed, not left to collect commands that would
        // never run, and its harness is told it is paused (asp67, 28 Oct).
        const mcp = controller.model && controller.model.provider === 'mcp' && controller.model.mcpToken;
        if (mcp && paused && !controller.paused) this.abortLanes(controller, 'the seat was paused');
        if (mcp && !!controller.paused !== !!paused) {
            try { this.mcpLink(controller.model.endpoint).setPaused(controller.model.mcpToken, !!paused); }
            catch (e) { /* no hub: nothing waits on it */ }
        }
        controller.paused = !!paused;
        const ai = controller.aiPlayer;
        const civ = ai ? getCivilization(ai.civilization) : null;
        this.commitDecision({
            timestamp: Date.now(),
            playerId: aiId,
            civName: civ?.name || (ai ? ai.civilization : aiId),
            color: '#' + ((civ?.color ?? 0xffffff)).toString(16).padStart(6, '0'),
            action: paused ? 'paused' : 'resumed',
            reason: '',
            params: {},
            failed: false,
            error: null,
            isControl: true
        });
        if (this.decisionLog.length > this.maxLogEntries) this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        console.log(`[OpenAIAI] ${aiId} ${paused ? 'paused' : 'resumed'} by spectator`);
        return controller.paused;
    }

    isPaused(aiId) {
        const controller = this.aiControllers.find(c => c.id === aiId);
        return !!(controller && controller.paused);
    }

    // Queue spectator advice for a model; injected into its next prompt.
    addAdvice(aiId, text) {
        const controller = this.aiControllers.find(c => c.id === aiId);
        if (!controller) return false;
        const t = String(text || '').trim();
        if (!t) return false;
        if (!controller.pendingAdvice) controller.seat.pendingAdvice = [];
        const advice = t.slice(0, 400);
        controller.pendingAdvice.push(advice);
        console.log(`[OpenAIAI] Advice queued for ${aiId}: ${advice}`);

        // Surface it in the decision log so the spectator can SEE that their advice
        // was queued (it is attached to this model's next prompt).
        const ai = controller.aiPlayer;
        const civ = ai ? getCivilization(ai.civilization) : null;
        this.commitDecision({
            timestamp: Date.now(),
            playerId: aiId,
            civName: civ?.name || (ai ? ai.civilization : aiId),
            color: '#' + ((civ?.color ?? 0xffffff)).toString(16).padStart(6, '0'),
            action: 'advice',
            reason: advice,
            params: {},
            failed: false,
            error: null,
            isAdvice: true
        });
        if (this.decisionLog.length > this.maxLogEntries) {
            this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        }
        return true;
    }

    // A harness result the model never asked to be published early.
    //
    // A reply that FAILS is known the moment it lands; a reply that succeeds is not
    // applied until every seat has answered. Logging each at its own moment put a fast
    // seat's rejection eighty seconds ahead of the round it belonged to, sitting alone
    // between two blocks -- and read, reasonably, as that seat being served first.
    // Nothing was executed early; only the log said so.
    //
    // In turn-based mode a failure is therefore held with its round and released by
    // flushRound, beside the commands it belongs next to, sharing their timestamp.
    // Real-time has no rounds and is untouched: there, "when it happened" IS the round.
    //
    // The moment the reply actually arrived is not lost -- the transcript records it
    // per turn as latencyMs, which is where a fairness question should be answered
    // anyway, rather than from the spacing of a viewer's log.
    pushDecisionFor(ai, entry, lane) {
        const c = (this.aiControllers || []).find(x => x.aiPlayer === ai);
        // Same stamp executeAction takes, for the entries written when a reply arrived
        // but would not parse. Null on the failure path -- the pair is cleared per
        // request and only set once a reply exists -- and the log then falls back to
        // saying how long ago the entry was written.
        //
        // From the LANE when the caller has one. The pair belongs to a request, and a
        // seat running two would otherwise stamp every card with whichever lane
        // answered most recently -- so half the log would carry the wrong move number
        // and the wrong inference time, which is exactly what those two fields exist
        // to make trustworthy.
        const src = lane || c;
        if (src && entry.move === undefined) { entry.move = src._moveNo; entry.latencyMs = src._moveMs; }
        // Held on the LANE that produced it when the caller knows which one -- every
        // caller inside the send path does, because there `controller` IS the lane. A
        // seat-wide list would let one lane's kickoff clear entries its sibling had
        // already written. Falls back to the seat for any caller without a lane.
        if (this.turnBased && c) { const b = lane || c; (b.pendingLog || (b.pendingLog = [])).push(entry); return; }
        this.commitDecision(entry);
    }

    // Stamped HERE, not where the entry was built: a held entry that kept its arrival
    // time would land in the right block wearing a timestamp eighty seconds older than
    // its neighbours, which is the same false impression in smaller print.
    logExecutionFailure(controller, action, error) {
        const ai=controller.aiPlayer,civ=getCivilization(ai.civilization);
        this.commitDecision({playerId:ai.id,civName:civ?.name||ai.civilization,
            color:'#'+(civ?.color??0xffffff).toString(16).padStart(6,'0'),
            move:controller._moveNo,latencyMs:controller._moveMs,
            action,reason:'',params:{},failed:true,error,lang:controller.model?.language||'en'});
    }
    commitDecision(entry) {
        this.decisionLogRevision=(this.decisionLogRevision||0)+1;
        entry.timestamp = Date.now();
        // ...and the round, for the same reason and in the same place. In turn-based
        // play the card's number should be the ROUND, not the seat's reply count.
        //
        // Those two used to be the same number: one lane, one reply per round, so
        // "replies so far" and "rounds so far" advanced together and #38 was honestly
        // both. Two things pulled them apart -- a reply that fails to parse still burns
        // a reply number, and a pipelined seat produces more replies than there are
        // rounds. Read as a round number, which is how it reads, the column then looks
        // scrambled: 33, 30, 30, 30, 31, 28.
        //
        // asp67's call: turn-based games carry the turn, unrestricted games carry each
        // model's own count and are allowed to drift -- there are no rounds there to
        // carry instead. The reply ordinal is not lost either way; the transcript keeps
        // it as `turn` alongside `askedInRound`.
        if (this.turnBased && entry.round === undefined) entry.round = this._roundNo;
        this.decisionLog.unshift(entry);
        if (this.decisionLog.length > this.maxLogEntries) {
            this.decisionLog = this.decisionLog.slice(0, this.maxLogEntries);
        }
    }

    // Fire a single turn for one controller on the first free lane it has.
    startTurn(controller, now = Date.now()) {
        // Both callers already check, but a seat with every lane in the air must never
        // silently overwrite one: that is the failure the pool exists to make impossible.
        const lane = this.freeLane(controller);
        if (!lane) return;
        // Real turn-to-turn cadence, MEASURED before lastTurnTime is overwritten.
        // This is the model's own thinking time plus the breather plus any scheduling
        // delay it met — the only number that converts the state's seconds into
        // decisions, and it differs ~12x between a 1.6s seat and a 36s one. Kept as a
        // short rolling window rather than a lifetime mean: a cadence that degrades
        // (a slowing endpoint, a growing context) should be reflected, not averaged
        // away against turns from ten minutes ago.
        if (controller.lastTurnTime) {
            const gaps = controller.turnGaps || (controller.turnGaps = []);
            gaps.push(now - controller.lastTurnTime);
            if (gaps.length > 10) gaps.shift();
        }
        controller.lastTurnTime = now;
        controller._lastKickoff = now;   // what the stagger measures from
        controller.turnCount++;
        lane.busy = true;
        lane.askedInRound = this._roundNo;
        // When this lane's BOARD was built. The round picks between competing answers
        // by which one saw the world later, so it needs the moment each was sent, not
        // the moment each came back.
        lane.askedAt = now;
        lane.missed = false;             // set only by noteRoundMissed, and only on this round's lanes
        // Which request owns the lane. An aborted request settles a tick or two after
        // the abort, and its .finally must not free a slot a NEWER request has since
        // taken -- that would put two live requests on one lane and quietly break the
        // only mutex the pool has. Same shape as the order token in the executor.
        const token = (lane.token = (lane.token || 0) + 1);
        // Anything still held here belongs to a round that has already resolved without
        // it -- the same reason a late ANSWER is dropped rather than replayed. The stats
        // already counted it; only the log line goes. Per LANE: a sibling's kickoff must
        // not clear entries this seat's other request has already written.
        lane.pendingLog = [];

        const tag = controller.lanes.length > 1 ? ` lane ${lane.laneNo + 1}/${controller.lanes.length}` : '';
        console.log(`[OpenAIAI] Turn #${controller.turnCount} for ${controller.id} (${controller.aiPlayer.civilization})${tag}`);

        // From here down the LANE is the controller: every per-request field the send
        // path writes lands on it, and everything else falls through to the seat.
        const gameState = this.buildGameStateJSON(lane);

        const promise = this.sendToOpenAI(lane, gameState)
            .then(actionData => {
                if (this._stopped || controller.defeated) return; // ended or defeated mid-flight — drop it
                if (!actionData) {
                    console.warn(`[OpenAIAI] No action returned for ${controller.id}`);
                    return;
                }
                // The seat's own reply time, for the stagger. Only real answers count:
                // an aborted request settles fast and would shrink the spacing that the
                // abort is evidence of needing.
                const lat = controller.laneLatencies || (controller.laneLatencies = []);
                lat.push(Date.now() - now);
                if (lat.length > 10) lat.shift();

                if (this.turnBased) {
                    // Hold it for flushRound. Arriving first must not mean taking
                    // effect first. An answer to a round that has already resolved
                    // (this seat timed out and the others moved on without it) is
                    // dropped rather than replayed onto a board it never saw.
                    //
                    // A lane asked in an EARLIER round is not stale, it is mid-pipeline,
                    // and its answer is exactly what the current round is waiting for --
                    // so the test is no longer "were you asked this round" but "has this
                    // seat answered yet, and were you cut for missing a deadline".
                    // The round takes the answer built on the LATEST board it is offered.
                    //
                    // "First to land" was arbitrary: the winner is whichever lane happened
                    // to finish first, which for a fast seat is dominated by latency
                    // variance rather than by anything meaningful. Measured over 72
                    // competing pairs, it already kept the fresher answer 86% of the time
                    // by luck -- this makes the remaining 14% deliberate. It matters far
                    // more the slower the seat: at two lanes on a 63s model the boards are
                    // ~32s apart, against ~2.5s on a 8s one.
                    //
                    // It costs nothing. The round closes when it closes; this only chooses
                    // between answers already in hand by then. Still exactly one action per
                    // seat per round -- the superseded one becomes the dropped one, counted
                    // and struck from history like any other.
                    const supersedes = this.seatAnswered(controller)
                        && controller.answerContext
                        && lane.askedAt > controller.answerContext._askedAt;
                    if (supersedes) {
                        this.noteLaneDropped(lane, controller.queuedAction,
                                             controller.answerContext._logTurn);
                    }
                    if (this._roundPhase === 'wait' && !lane.missed
                        && (!this.seatAnswered(controller) || supersedes)) {
                        controller.queuedAction = actionData;
                        controller.answeredRound = this._roundNo;
                        // WHICH lane answered. flushRound runs the move later, and it has
                        // to run it as that lane: the outcome belongs on the history
                        // record that lane wrote, and the idle counts it is judged
                        // against came from the state that lane was sent.
                        controller.answeringLane = lane;
                        // Everything the executor will need about THIS answer, pinned now.
                        //
                        // The lane is handed straight back to the pipeline and may open a
                        // new request before flushRound runs. That request clears _moveNo
                        // and _moveMs at its start and rebuilds every "what was I shown"
                        // field for its own board -- so by execution time the lane no
                        // longer describes the answer being executed. The visible symptom
                        // was cards arriving with no inference time on them; the quiet one
                        // was the duplicate and raced-pool checks judging an order against
                        // a snapshot it never saw.
                        //
                        // The lane was never the right owner of this. An answer's context
                        // belongs to the answer.
                        controller.answerContext = {
                            _moveNo: lane._moveNo, _moveMs: lane._moveMs,
                            _shownBuildings: lane._shownBuildings,
                            _shownResearched: lane._shownResearched,
                            _shownResearching: lane._shownResearching,
                            _shownAgeUpgrading: lane._shownAgeUpgrading,
                            _shownWorkers: lane._shownWorkers,
                            _shownWorkerPools: lane._shownWorkerPools,
                            _sentIdle: lane._sentIdle,
                            _logTurn: lane._logTurn,
                            _askedAt: lane.askedAt
                        };
                    } else {
                        // A complete, valid, paid-for inference that no round will take.
                        // It used to vanish here, which made the log look misaligned --
                        // failures were still written by parseResponse on their way out,
                        // so a lane seat showed every one of its refusals and only the
                        // successes a round happened to use. Measured on one match: 11 of
                        // 50 replies, every one carrying real commands.
                        //
                        // Logged as a control entry, not an action: nothing was executed,
                        // so it must not touch the action counters. It is the third drain
                        // beside blind duplicates and truncated replies, and the only one
                        // that was invisible.
                        // the LANE, not the seat: _moveNo and _moveMs are per-request,
                        // so the card would otherwise arrive with no move number and no
                        // inference time -- the two fields that place it in the log.
                        this.noteLaneDropped(lane, actionData);
                    }
                    return;
                }
                this.executeTurn(lane, actionData);
            })
            .catch(err => {
                console.error(`[OpenAIAI] Turn failed for ${controller.id}:`, err);
            })
            .finally(() => {
                if (lane.token !== token) return;   // a newer request already owns this lane
                lane.busy = false;
                this.pendingRequests.delete(`${controller.id}:${lane.laneNo}`);
            });

        this.pendingRequests.set(`${controller.id}:${lane.laneNo}`, promise);
    }
}


