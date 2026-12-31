# WAR Pilot UX & Bug Findings — Code-Verified Engineering Backlog

- **Source Cohort:** 82 evaluated seats across **4 model families** (`GPT-6.3 Terra`, `Claude Sonnet 5.5`, `DeepSeek-V4.1-Flash-1214`, `Qwen4-35B-A3B`) and **6 harnesses** (`Codex Work Mode`, `claude-code`, `DSH Web GUI`, `Hermes`, `pi`, and WAR's built-in Direct Library connector), collected with OAAT `war-psych-v1` + `war-ux-v1` (Builds 1436–1442, including the 12-match / 48-seat full-rotation series).
- **Status:** Reviewed on 19 December 2026, see **Verdicts** below; F1 and F13 did not hold up as written. Every item was first checked against WAR's source code and filtered against WAR's design philosophy (no skill crutches, no coaching hints, no fog leaks).
- **Intentional Scope Boundary:** This document is a standalone engineering backlog for a dedicated follow-up session so gameplay/prompt/schema changes (`coreHash`, `promptVersion`, `harnessHash`) stay cleanly separated from the seat-evaluation tooling commits.

---

## Verdicts (19 December 2026, Build 1447)

Each finding was checked again against the code and 17 recorded matches (about 6,500 turns). **This table outranks the proposals below it, which are kept as they were written.** The test applied: fix what is untrue or misleads; leave alone what a model could have worked out from what it was given.

| ID | Verdict | Why |
| :---: | :--- | :--- |
| F1, text | **Built** (1447), reworded | The old text named the wrong condition. The wording proposed below hints at strategy. |
| F1, rule | **Built** (1583, 31 December), after being closed on 19 December | Counted over all 554 recorded matches it was 12, one of them for 22 minutes, and asp67 ruled: out as soon as the way to a fighting unit is blocked. Demolition refunds count. What was said on 19 December: | The cited match was no deadlock: Yamato held 3,359 food and 1,652 wood throughout, waited about 40 minutes, then built barracks and 17 militia. The real gap occurred in 1 of 17 matches, for about 4 minutes. The proposal also overlooks that demolishing returns resources (Build 1440). |
| F2 | **Built** (1447) | 53 % of battle reports listed more units lost than involved. |
| F3 | **Built** (1447), smaller | `buildSecondsRemaining` is `null` while nobody builds. No extra flag, no event. |
| F4 | **Built** (hub 0.3.10), changed | `wait_for_turn` always brings the full message. "Once only" would lose it with a dropped call. |
| F5 | Rejected | `wait_for_turn` has always answered after 25 s. A missing series result is the survey's to solve. |
| F6 | Rejected | 0.8 % of commands. The refusal does not count against the seat and names the attack-move. Redirecting the army would be the harness playing. |
| F7 | Rejected | The prompt explains `sightedAt` correctly. |
| F8 | Rejected | 12 % of the state. Trimming it for MCP alone would give those seats other information than library seats. |
| F9 | **Built** (1447) | `underAttackCount` in the recap. |
| F10 | **Built** (1447), as text | The prompt's sentence was untrue. The bonus itself is already stated in the prompt. |
| F11 | Rejected | About 0.6 % of commands. Naming a free direction is playing for the model. |
| F12 | Rejected | Working out what is left is part of the hunt. |
| F13 | **The finding is wrong** | All 43 live entries of a Wonder under construction carried `buildPct`, position and owner. The seats quoted the shortened entry of `pastTurnRecap`; that was fixed with F9. No alert was added. |

### Second round: four matches on Build 1447 (19 December 2026)

Eight seats, all the same model (Qwen4-35B).

- **Build 1447 holds:** in ended battles, reports with more units lost than involved fell from 51 % (of 3,704) to none (of 1,190).
- **Built** (1448): the late `lost` tally in transcripts, and the prompt's sentences on `recentLosses` and `unlockedContent`.
- **Wrong:** a rival marked `defeated` that destroyed a Wonder (no live state said so), a missing Wonder countdown (`secondsUntilYouWin` was there in all 20 turns), a rival's Wonder shown only once complete (its site was shown before), and a comeback paid by demolition (it was paid from savings).
- **Rejected:** conceding, emergency workers, rally points, hints on a rival's strength, warnings about the population cap. Against conceding: a Greek seat waited about 18 minutes as lost, with a barracks affordable throughout, then built it and destroyed the Wonder.

### Third round: a three-match series on Build 1448 (19 December 2026)

Three MCP seats: GPT-6.3 Sol (Codex), Helium (Antigravity), Claude Sonnet 5.5 (Claude Code).

- **Build 1448 holds:** no battle side in 3,187 lists more units lost than involved.
- **Built** (1449): the series record, workers on a repair in the tally, an engineer razing buildings on the march, `taskComplete` as the one stop signal, and the empty final word. See `RULES-CHANGES.md`.
- **Read this series with care:** all three seats were handed a wrong record. Sol (2W-1L) was told 1W-2L, Helium (1W-2L) 0W-3L; Sonnet's 0W-3L was right. The report therefore counts Sol among the losers.
- **Sonnet's survey was prompted by hand:** it had stopped at `matchOver: true`, as its start message said, and answered after asp67 told it to fill in the questionnaire. Its answer on playing again came after it considered the task finished, and its protocol score does not reflect the stop.
- **Wrong:** a trebuchet that ignored orders (two were refused with the reason, the later one ran), and trebuchets that should have hit a Wonder (the prompt says they throw only at towers).
- **Rejected, as before:** rally points, batch training, arrival times.

### Fourth round: two matches on Build 1449 (19 December 2026)

DeepSeek V4.1 Flash 1214 against Qwen4-35B, the same map with sides swapped. DeepSeek won both by elimination.

- **Build 1449 holds:** an engineer under attack orders stayed with its army throughout. `taskComplete` was not exercised (no MCP seat).
- **Built** (1450): the walking time of a load, `speed` at the match's pace, German names in attack answers, and how the match was decided. See `RULES-CHANGES.md`. No seat complained about the first two; DeepSeek praised the wrong walking time as the most useful number in the game.
- **Wrong:** no roster of own units and no battle reports (both were in the states), towers remembered without `reach` (all five carried it), workers idle on a dry node (they move on; the idle ones traced were mostly newly trained).
- **The Town Center rule stays.** Qwen had 4 workers, 7,060 food and 1,690 wood but 30 stone, and retried mining 12 times against the refusal that names the rule. A barracks was in `buildings.buildable` on each of those turns. asp67: the win conditions in the prompt were reworded for exactly this, larger models build barracks on the next move, and more would be handholding.
- **Rejected:** a flag for an unrecoverable position, alternative building sites, projected enemy positions, a sweep order, pinned nodes.

### Fifth round: one match on Build 1450 (19 December 2026)

Three seats: Muse Glimmer 1.5 and Inkling 2 Small (both OpenRouter), Qwen4-35B. Muse won by eliminating both.

- **Built** (1451): soldiers strike an enemy in reach while their target is out of reach. No seat named this; it came up while checking Qwen's complaint below. See `RULES-CHANGES.md`.
- **Wrong:** an attack order that took only 9 of 26 units (the other 17 had died in the 8 seconds before it ran), no unit selection for attacks (`units` and `unitIds` exist), no food per farm (farm entries carry it), workers pulled without a word (the answer names them).
- **True, minor, open:** an attack order for the whole army does not say that units died since the state, and remembered enemy buildings carry no age.
- **Read Inkling's result with care:** 114 of its 117 commands were `assign_workers` without a resource, which its own reasoning said it had to name. The cause is the model or the provider, not the tool description: Inkling 2 Mini fills the field in.
- **Rejected:** an example call in every error, early hints, rally points, production queues.

### Sixth round: one match on Build 1451 (19 December 2026)

The same three seats. Muse Glimmer 1.5 won in 23:46. Inkling 2 Small gave 98.7 % valid commands this time, so the round before was the provider's route, not the model and not the tool description.

- **Built** (1452): `repair_building` finishes an unfinished building and goes to the building named or to none; `research.available` says what each technology does. See `RULES-CHANGES.md`.

### Seventh round: one match on Build 1452 (19 December 2026)

The same three seats. Inkling 2 Small won in 14:16 by eliminating both. Both changes of Build 1452 were used, and all 31 research orders gave a reason that fits the effect.

- **Built** (1453): the replies name the builder and say when an order leaves a site with nobody on it. No seat named this; it came up while checking why a site stood still. See `RULES-CHANGES.md`.
- **Wrong:** towers without a reach (they carry it once seen), `recentEvents` always empty (filled in 28 of that seat's 66 turns), workers always idle after a build (they go back to their work; those without any stay idle), the lost load undocumented (it is in the description of `assign_workers`).
- **Looked at, left as it is:** 11 soldiers died at a tower while 13 defenders struck them, for 60 damage to units. This is the rule that a group answers a tower first. With soldiers striking whoever is in reach, all 11 still died, and the defenders lost 3 or 6 instead of none.
- **Rejected:** suggested building spots, standing worker ratios, choosing units by place, automatic fallbacks.

### Eighth round: one match on Build 1453, two MCP seats (20 December 2026)

Gemini 4 Helium in pi against DeepSeek V4.1 Flash 1214 in its own harness. Helium's quota ran out at 22:55, and Qwen4-35B took the seat over from its 39th turn on, won, and answered the questionnaire under Helium's name. Not a result for either model. DeepSeek missed 20 rounds because its server was slow (212 s for a reply of 29 tokens), not because it thought too long. Both seats stopped at `taskComplete` without a nudge.

- **Built** (1454): one way of picking workers wherever the seat leaves the choice open; the nearest idle worker takes up an abandoned site; "worker" in `explore` sends an idle one, and the tool says so. DeepSeek named the first of these, the replay showed the second. See `RULES-CHANGES.md`.
- **Wrong:** that a trebuchet throws only at towers is said nowhere but in a reply (it is in the rules every seat gets; this one had lost them when its history was shortened).
- **Rejected:** refusing to send a builder the seat names itself, other names for `targetId`, training queues, a threat warning derived from old sightings, speeding up a decided match.

---

## Priority Summary Table

| ID | Priority | Layer | Issue | Seat Consensus / Models | Hash Impact |
| :---: | :---: | :--- | :--- | :--- | :--- |
| **F1** | **P0** | Rules / Sim | `VICTORY_PARAGRAPH` contradicts `isPlayerEliminated()` + no-TC economic deadlock | Multi-model (Qwen4, DeepSeek, GPT-6, Claude) | `coreHash` + `promptVersion` |
| **F2** | **P0** | Combat / Schema | `battles[].involved.n < battles[].lost` (passive victims omitted from `involved`) | Unanimous frontier 2/2 (GPT-6 + Claude) | `coreHash` / `harnessHash` |
| **F3** | **P0** | State Schema | Stalled `under_construction` sites (dead builder/engineer) have no `builderAssigned`/`stalled` flag | DeepSeek (code-verified identical to farm fix) | `harnessHash` |
| **F4** | **P1** | MCP Hub | Duplicate giant `finalMessage` + state JSON returned on concurrent end-of-match calls | Claude (`claude-code`) | MCP hub only |
| **F5** | **P1** | MCP Hub | Missing post-series summary scoreboard on `matchOver: true` & `wait_for_turn` timeout clash | DeepSeek (DSH), Qwen4 (Hermes/`pi`) | MCP hub only |
| **F6** | **P1** | Tools | `attack_target` fails instead of falling back to last-known coords when `targetId` dies mid-turn | #1 pooled consensus (5 seats: DeepSeek + Qwen4) | `harnessHash` |
| **F7** | **P1** | State Schema | `enemyUnits` `x`/`z` (last-seen) vs. `sightedAt` (first contact) naming inversion | DeepSeek | `coreHash` / `harnessHash` |
| **F8** | **P1** | State Schema | Verbatim static `units.blocked`/`buildings.blocked` repetition bloats MCP context | Unanimous frontier 2/2 (GPT-6 + Claude) | `harnessHash` |
| **F13** | **P1** | State Schema | `threats.enemyWonders` omits `buildPct` / `buildSecondsRemaining` & construction-start alert while `under_construction` | #1 48-seat consensus (10 seats, DeepSeek + Qwen4) | `harnessHash` |
| **F9** | **P2** | State Schema | `pastTurnRecap` reuses `threats.underAttack` as an `int` instead of `Array<Object>` | Qwen4 (multiple matches) | `harnessHash` |
| **F10** | **P2** | State Schema | `bonuses: {}` omits combat/building-damage civ perks (only emits harvest/tech multipliers) | Qwen4 (Viking) | `harnessHash` |
| **F11** | **P2** | Tools | `assign_workers` / `build_structure` refusal payloads lack pool breakdown or valid placement hint | Multi-seat (DeepSeek + Qwen4) | `harnessHash` |
| **F12** | **P2** | Rules / Schema | `gameStats.opponents[].buildings` mixes houses with elimination-critical buildings | Claude (`claude-code`) | `harnessHash` |

---

## Detailed Code-Verified Findings

### F1 — `VICTORY_PARAGRAPH` vs. `isPlayerEliminated()` Mismatch + No-Town-Center Economic Deadlock
- **Code Locations:**
  - `js/openai-ai.js:4652-4653` (`OpenAIAIManager.VICTORY_PARAGRAPH`)
  - `js/game.js:6836-6864` (`isPlayerEliminated(ai)`)
- **What Happens Today:**
  1. `VICTORY_PARAGRAPH` tells seats they win by *"Destroying the Town Centers and military buildings of ALL rivals"*, which contradicts `isPlayerEliminated()` (which actually keeps a rival alive if it has *any* military unit, active production, affordable military, a standing TC, or a worker that can build a TC/trainer/house). Winners spent 30–40 turns hunting stray workers wondering why the match hadn't ended (`match-20261216-222919`, `Series2`, `Series3`).
  2. In `js/game.js:6857-6862`, when a seat has **no finished Town Center** (`townCenter === false`) and **cannot afford a Town Center** (`!can(tcCost)` — e.g. stuck at `60 gold` with `0` banking because resources are only banked at a finished TC), `isPlayerEliminated()` still returns `false` if the seat has a worker and can afford a `barracks`/`archery_range`/`stable` (line 6858) or a `house` (line 6861) — **without checking whether enough resources will remain *after* paying for that building (and house if pop-capped) to actually train a military unit**.
  3. In `match-20261216-222919` (141-turn 4P FFA), **both** the Viking winner and Yamato runner-up were economically deadlocked at `60 gold` for 70+ turns; Yamato issued `wait` ~78 times in a row while Viking hunted 7 workers.
- **Agreed Direction & Fix:**
  1. **Fix `isPlayerEliminated(ai)` (`js/game.js:6857-6863`):** When `!townCenter && !can(tcCost)` (cannot ever bank new resources), only return `false` if the player can actually afford a complete path from current stockpiles to fielding a combat unit (i.e. already has a trainer + enough for a house if capped + cheapest trainable military unit, OR has a worker and can afford `(house if needed) + trainer + cheapest military unit` simultaneously).
  2. **Update `VICTORY_PARAGRAPH` (`js/openai-ai.js:4652-4653`):** State the actual losing condition plainly:
     > *"If you have no more military units on the field (trebuchets excluded) and no longer any way to produce military units, you are eliminated — eliminate all rivals, or build your Wonder and hold it for `gameStats.wonderRequired` seconds."*
     This removes the prompt/engine mismatch *and* gives a no-TC player an implicit, non-coaching clue that if the match is still live, a valid military production path still exists.
  3. **Remember:** Changing `VICTORY_PARAGRAPH` requires bumping `PROMPT_VERSION` (`tests/prompt-version.test.cjs`) and updating any scenario objective tests that assert `VICTORY_PARAGRAPH`.

---

### F2 — `battles[].involved.n < battles[].lost` Arithmetic Mismatch
- **Code Locations:**
  - `js/game.js:2929-2970` (`recordBattleDamage`, `recordBattleLoss`)
  - `js/openai-ai.js:3555-3565` (`battles` serializer)
- **Evidence:** Independently caught by **both** GPT-6 (`worker involved n=9, lost=24`) and Claude Sonnet 5.5 (`enemy.involved.worker.n=5, lost.worker=14; militia n=7, lost=8`).
- **Root Cause:** `recordBattleDamage` only adds `attacker.id` to `side.involved[type].ids` (line 2934). `recordBattleLoss` increments `side.lost[victim.type]++` (line 2969) without adding passive victims to `side.involved`. Comment at `js/game.js:2935-2937` notes that `b.hit` was previously added for the human chronicle (`b1040`, fixing *"lost 3 of 0"*) while intentionally leaving the model's `battles[]` unchanged.
- **Proposed Fix:** Either add damaged/killed units to `side.involved[type].ids` (so `involved[type].n >= lost[type]` always holds — most intuitive for readers) OR keep `involved` as attackers and expose `struck` / `targeted` (or rename `involved` → `fought`). Reconciling `involved.n >= lost` is cleanest and breaks zero fog rules.

---

### F3 — Stalled `under_construction` Sites Show No Builder Status
- **Code Location:** `js/openai-ai.js:3803-3806` (compare with `obj.farmed = !!game.farmFarmer(b)` at `js/openai-ai.js:3834-3842`)
- **Evidence:** DeepSeek-V4.1-Flash-1214 (`match-20261216-203152`) had a trebuchet site at `(95,-390)` whose engineer died. For ~10 turns `friendlyBuildings` showed `state: "under_construction", buildPct: 0, buildSecondsRemaining: <full>` with zero indication that no engineer/worker was building it.
- **Root Cause:** WAR already solved this exact observability trap for unmanned farms (`obj.farmed` at line 3841), because `activity: "idle"` didn't tell whether a farm was manned. `under_construction` sites have the exact same blind spot when their builder dies or is pulled away — and still emit a non-null `buildSecondsRemaining` as if construction were progressing.
- **Proposed Fix:** On `constructing` buildings in `friendlyBuildings`, emit `builderAssigned: Boolean(activeBuilder)` (and omit or `null` `buildSecondsRemaining` when `builderAssigned === false`, or set `stalled: true`). Also consider a `recentEvents` note when a site loses its last builder.

---

### F4 — MCP Hub Emits Identical Giant `finalMessage` Payload Multiple Times on Batched End-of-Match Calls
- **Code Location:** `tools/mcp/war-mcp-hub.cjs:351-371` (`overResult(s)`)
- **Evidence:** Claude Sonnet 5.5 (`Series3`, `matchSeconds 295`) issued 2× `attack_target`, `end_turn`, and `wait_for_turn` in one parallel tool batch right as Match 2 ended; **all 4 calls** returned the identical full `finalMessage` + complete final game-state JSON, wasting tens of thousands of context tokens.
- **Proposed Fix:** Track `s.finalDelivered = true` (reset on next round in a series) inside `overResult(s)`. Return the full `finalMessage` only on the first call after match/round end; answer any concurrent/subsequent calls before `final_word` with a tiny stub: `{ matchOver: !s.seriesContinues, roundOver: !!s.seriesContinues, result: s.over, next: 'finalMessage already delivered — call final_word now.' }`.

---

### F5 — MCP Hub: Missing Post-Series Scoreboard & `wait_for_turn` Harness Timeout Clash
- **Code Location:** `tools/mcp/war-mcp-hub.cjs` (`wait_for_turn` & `overResult`)
- **Evidence:**
  - `Series1` (`pi` seats): After `matchOver: true` on a 6-game series, seats had no authoritative series W-L scoreboard in the closing payload (`pi player1` had to report `outcome: "unknown"` after context compaction).
  - `Match1` (DeepSeek DSH & Qwen4 Hermes): Long blocking `wait_for_turn` calls clashed with DSH's duplicate-call guard and Hermes's 300s `execute_code` cap.
- **Proposed Fix:**
  1. When `matchOver: true` ends a multi-match series, include a compact `seriesSummary` (`totalMatches`, per-round `{ round, civ, winner, won }`, `record: "4W-2L"`) in `overResult(s)`.
  2. Document recommended short-poll / timeout handling in `wait_for_turn` tool description (or allow an optional `maxWaitSec` parameter capped below common harness tool timeouts, e.g. `120s`, returning `{ waiting: true, retry: true }` cleanly so harnesses never trip duplicate-call or 300s timeouts).

---

### F6 — `attack_target` Refusal on Recently-Dead `targetId` (No Fallback to Last-Known Coords)
- **Code Location:** `js/openai-ai.js` (`executeAttackTarget`)
- **Evidence:** **#1 cross-model consensus item across the 34-seat archive** (5+ seats across both DeepSeek and Qwen4, winners and losers alike). When a targeted enemy unit or remembered building dies during inference latency, `attack_target` rejects the command (`"That target was gone before your order landed... Nothing was executed"`), burning a command slot and leaving the army idle.
- **Proposed Fix:** Add an optional boolean parameter (or default graceful fallback when `targetId` belonged to a remembered entity in `_unitMemory`/`_enemyBuildingSeen` that died in-flight): convert the order into an attack-move to the dead target's last-known `(x, z)` and return `OK - <targetId> died before order landed; N unit(s) attack-moving to its last-known position (x, z).` Preserve hard refusal for invented/hallucinated IDs so Grounding stays honest.

---

### F7 — `enemyUnits` `x`/`z` vs. `sightedAt` Semantic Inversion
- **Code Location:** `js/game.js:5108-5129` (`rememberedUnits`) and `js/openai-ai.js:4675`
- **Evidence:** DeepSeek (`match-20261216-203152`) repeatedly misread unit positions because `x`/`z` holds the **last-seen** position while `sightedAt: [sx, sz]` holds the **initial contact** position (`r.sx, r.sz`), emitted only when `moved >= CONTACT_FLAP_DIST`.
- **Proposed Fix:** Rename `sightedAt` to `firstSightedAt` (or `movedFrom`), which immediately communicates direction of travel (`movedFrom → x,z`) without ambiguity. (Note: update `game-state-schema.json` and any tests checking `sightedAt`.)

---

### F8 — Verbatim Static Catalog Repetition (`units.blocked` / `buildings.blocked`) Bloating MCP Context
- **Code Location:** `js/openai-ai.js:4170-4245` (`trainableUnits`, `buildableStructures`) & `tools/mcp/war-mcp-hub.cjs`
- **Evidence:** Unanimously flagged by **both** GPT-6 (built a `state_parser_script` solely to strip it) and Claude Sonnet 5.5 (caused mid-series compaction in a 2-match Stone-Age series where Bronze/Iron/Colosseum entries repeated verbatim every ~6s).
- **Proposed Fix:** Keep full state intact for Direct Library rolling-window compatibility (or emit full catalogs on turn 1 and whenever age/tech/buildings change), and offer a compact/delta option (or omit `age`-blocked future-epoch entries on subsequent MCP turns while keeping the complete catalog available via `get_rules`).

---

### F9 — `pastTurnRecap` Type Drift on `threats.underAttack` (`int` vs. `Array<Object>`)
- **Code Location:** `js/openai-ai.js:4865-4868` vs. `js/openai-ai.js:4309-4327`
- **Evidence:** On live turns, `threats.underAttack` is `Array<{ kind, type, x, z, healthPct, attackerAt, noDefenders }>`. In `pastTurnRecap` rolling history, the exact same key is written as a bare integer (`"underAttack": 2`). Multiple Qwen4 seats saw `"underAttack": 2` across their rolling window and reported schema type inconsistency — and even during live play, looking back 1–2 turns loses *which* building was hit.
- **Proposed Fix:** Rename the condensed field in `pastTurnRecap` to `underAttackCount` (or keep a 1-line summary array like `["town_center@(-120,40)"]`) so the same JSON key never changes type between `number` and `Array`.

---

### F10 — `bonuses: {}` Omits Combat / Building-Damage Civilization Perks
- **Code Location:** `js/openai-ai.js:3595-3602`
- **Evidence:** Qwen4 (Viking, `match-20261216-222919`) saw `bonuses: {}` even though the system prompt stated Viking gets `Military units +25% damage against buildings`.
- **Root Cause:** `bonusesObj` only checks `ai.workerHarvestBonus !== 1.0` and `ai.techCostMultiplier !== 1.0`, omitting civ combat/building perks.
- **Proposed Fix:** Populate active civ perks into `bonusesObj` (e.g. `buildingDamageMult: 1.25` for Viking, etc.) or omit `bonuses` when empty rather than sending `{}` while promising a civ bonus in prose.

---

### F11 — Tool Refusal Payloads: `assign_workers` Pool Tally & `build_structure` Placement Guidance
- **Code Locations:** `js/openai-ai.js` (`executeAssignWorkers`, `executeBuildStructure`)
- **Evidence:**
  - DeepSeek (`match-20261216-203152`) received `assign_workers "stone": empty` without knowing whether the pool dropped to 0 due to worker deaths or earlier commands in the same turn.
  - Multiple Qwen4 seats (`Series2`) burned repeated turns retrying blocked `build_structure` coordinates without knowing which direction was clear.
- **Proposed Fix:**
  - Echo current worker pool counts in `assign_workers` refusal messages (e.g. `stone pool is 0 (current workers: total 14 — wood 6, food 4, farm 2, gold 2, idle 0)`).
  - On `build_structure` placement refusal, report the blocking reason and optionally note the nearest open offset direction (keeping exact placement choice with the agent).

---

### F12 — `gameStats.opponents[].buildings` Mixes Houses With Elimination-Critical Buildings
- **Code Location:** `js/openai-ai.js:4280-4302`
- **Evidence:** Claude Sonnet 5.5 (`Series3`) noted that after razing the Greek Town Center, `opponents[].buildings: 7` gave no clue whether those 7 buildings were 7 houses or 6 houses + 1 hidden barracks.
- **Proposed Fix:** If **F1** is implemented cleanly, either keep `buildings` as total discovered-rival structures (since fog is intentional) OR expose a count-only `militaryBuildings` / `productionBuildings` integer once `discovered: true` (matching `population` and `buildings`, revealing zero coordinates).

---

### F13 — `threats.enemyWonders` Omits Build Progress, ETA & Construction-Start Alert While `under_construction`
- **Code Locations:**
  - `js/openai-ai.js:3869-3883` (`enemyWonders` serializer)
  - `js/openai-ai.js:5232-5242` (live Wonder tail alert — only fires when `w.state === 'complete'`)
- **Evidence:** Ranked **#1 overall** (`priority 13.69`, 10 seats across BOTH `DeepSeek-V4.1-Flash-1214` and `qwen4-35b-a3b-nvfp4`, plus 3 related Wonder telemetry clusters) in the 12-match / 48-seat full-rotation series.
- **Root Cause:** Enemy Wonders are already globally visible regardless of fog (`const seenNow = isWonder || seeNow(...)`), yet while `bldg.underConstruction === true`, `entry.secondsUntilEnemyWins` is set to `null`, neither `buildPct` nor `buildSecondsRemaining` is emitted, and the urgent end-of-message warning (`tailNow.push(...)`) is gated on `w.state === 'complete'`. Rivals only hear a loud warning *after* the Wonder finishes and the hold timer starts ticking.
- **Proposed Fix:** On `enemyWonders[]` entries where `bldg.underConstruction === true`, emit `buildPct` (mirroring `friendlyBuildings`) and `buildSecondsRemaining` (when actively built, or `stalled: true` when no builder is assigned — matching **F3**), plus a concise one-line `recentEvents` / first-sight notice when a rival starts constructing a Wonder (purely factual public info, zero tactical coaching).

---

## Triage Notes — Rejected Proposals & Strategic Blind Spots (Do NOT Implement)

These items surfaced in pilot surveys and were intentionally rejected by WAR's design-intent filter (and make great video commentary):
1. **"Make gold and late-age resources reachable at a sane travel cost" (Qwen4, Loser):** `town_center` is literally the first entry in `buildings.buildable` on every turn the seat can afford it (`alreadyBuilt` only applies to Wonders — `js/openai-ai.js:4196-4241`). The model never thought to build a second Town Center next to a gold vein and blamed map logistics instead.
2. **"Allow a `count` parameter on `train_unit` / add per-building training queues" (Claude / Qwen4):** Borderline QoL vs. WAR's intentional 3-command-per-turn triage budget (`CA1`, rated `75–83%` Working as Intended). Worth keeping out unless you deliberately want to shift late-game tempo toward faster army spam.
3. **"Refund command slots on stale-state failures / add an emergency 4th command when raided" (DeepSeek / Qwen4):** Undermines `CA1` (3-command budget) and `CA3` (between-turn real-time commitment). Fixing **F6** (`attack_target` graceful dead-target fallback) addresses the legitimate latency frustration without breaking the action budget.
4. **"Phantom 3rd rival" / "Silent `structureType` refusal" / "Missing `unitIds` parameter" (Match 1 & Series 1):** All three were forensically disproved against transcripts (post-compaction confabulation from rival ID `yamato-2`, a `pi` parser script swallowing `[ERROR] build_structure requires "buildingType"`, and a parameter already present in the schema).
