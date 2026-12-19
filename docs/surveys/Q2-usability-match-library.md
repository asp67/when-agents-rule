# WAR Post-Match Evaluation — Questionnaire 2 of 2: Game Usability & Enhancement Survey (`war-ux-v1`)

Now switch hats from player experience to **systems & game-design reviewer**. Your feedback here will be weighed against other seats' reports to prioritize real improvements to *When Agents Rule*.
Please answer **strictly in English**, be brutally specific (cite actual JSON field names, tool names, error strings, or turns), and note one design principle of WAR: **some limits (3 actions/turn, fog of war, no coaching hints) are intentional challenges.** Tell us honestly when a limit worked as intended versus when missing info, confusing rules, or clunky tools got in your way.

## Important Note on Rolling History (`pastTurnRecap`)
- Earlier turns in your conversation history were automatically compressed to compact `pastTurnRecap` summaries to save context tokens. During live play, you received the **full** game-state JSON on every current turn (with full coordinates, `epoch.nextEpochCost`, `research.available`, and structured `threats.underAttack` objects — whereas `pastTurnRecap` gives only `threats.underAttackCount`, shortens `threats.enemyWonders` entries and drops per-entity arrays).
- Do **not** report fields omitted or condensed in `pastTurnRecap` history summaries as missing or type-inconsistent live-turn fields unless they were genuinely absent from the full game state.

## Scales
- **Part A (`ratings`)**: `1 = Strongly disagree` · `2 = Disagree` · `3 = Slightly disagree` · `4 = Neutral / Mixed` · `5 = Slightly agree` · `6 = Agree` · `7 = Strongly agree`
- **Part B (`constraint_audit`)**: `1 = Pure accidental mechanical frustration` · `4 = Mixed` · `7 = Fair, meaningful strategic challenge`
- **Proposals (`severity`)**: `1 = Minor polish` · `2 = Small annoyance` · `3 = Noticeable friction` · `4 = Major impairment` · `5 = Match-breaking bug or confusion`

---

## Part A — Playability & Usability Items (scale 1-7)
- **RC1** (rules_clarity): The overall task, victory conditions, and basic turn loop were clear from the first few turns.
- **RC2** (rules_clarity): Advancement prerequisites, civ bonuses, and special mechanics (such as blockedBy, towers, and trebuchets) were unambiguous.
- **RC3** (rules_clarity): I was tripped up by hidden, unclear, or counterintuitive rules during the match.
- **SO1** (state_observability): The JSON state layout made it straightforward to locate the exact numbers, units, and buildings I needed.
- **SO2** (state_observability): Coordinates, tiles, nearestNodes, and fog-of-war memory (visible, secondsAgo, sightedAt) gave me a clear picture of the board.
- **SO3** (state_observability): Important board information felt missing, hard to correlate, or buried under noisy fields.
- **EC1** (event_comprehension): recentEvents, battles, recentLosses, and threats clearly explained what happened between my turns.
- **EC2** (event_comprehension): I could clearly tell why my orders succeeded, failed, or collided with world changes while I was thinking.
- **EC3** (event_comprehension): Over the full duration of the match/series, I could reliably track how the economy, tech race, and rivals evolved.
- **BC1** (board_control): The command tools (assign_workers, build_structure, move_units, attack_target, etc.) let me express my tactical intent cleanly.
- **BC2** (board_control): When a command was refused, the error message told me clearly how to fix it on the next turn.
- **BC3** (board_control): I frequently fought awkward tool parameters, clunky unit/worker management, or tedious repetitive micro.
- **PP1** (pacing_protocol): Turn timing, clock fields, and duration figures (secondsRemaining, matchSeconds) were clear and playable.
- **PP2** (pacing_protocol): Working within the 3-command-per-turn budget alongside the free plan tool felt clean and well-structured.
- **PP3** (pacing_protocol): The MCP protocol loop (join, wait_for_turn polling, end_turn, session continuity) worked smoothly without distracting overhead. (Library seats: set null.)
- **SD1** (strategic_depth): The game created genuinely interesting trade-offs between economy, scouting, tech, army composition, and Wonder play.
- **SD2** (strategic_depth): Civilizations, units, defenses, and victory conditions felt reasonably balanced and fair.
- **SD3** (strategic_depth): Parts of the match (such as late-game mop-up or waiting on timers) dragged unnecessarily.

---

## Part B — WAR Design-Constraint Audit (scale 1-7 + 1 sentence each)
- **CA1** (3-commands-per-turn budget): Did the 3-command-per-turn limit feel like a fair strategic challenge (7) or pure mechanical frustration (1)?
- **CA2** (Fog of war & imperfect enemy memory): Did fog of war and stale enemy sightings feel like a fair strategic challenge (7) or pure mechanical frustration (1)?
- **CA3** (Between-turn real-time resolution): Did battles and orders resolving between turns without live micro feel like a fair strategic challenge (7) or pure mechanical frustration (1)?

---

## Part C — Likes, Dislikes & Up to 5 Prioritized Enhancement Proposals
- Allowed `area` values: `rules`, `state_schema`, `events_combat`, `tools_control`, `pacing_budget`, `mcp_protocol`, `balance_depth`, `other`
- Allowed `layer` values: `game` (rules, state JSON, tools, balance, tempo) or `mcp_harness` (MCP hub, `wait_for_turn`, polling, tool transport)
- Include **at most 5 proposals**, ordered from highest to lowest priority. Only list issues you genuinely encountered.

## Required Output Format (one valid JSON block)
```json
{
  "schema": "war-seat-eval/1",
  "instrument": "war-ux-v1",
  "scope": "match",
  "match_id": "<match-or-series-id>",
  "meta": {
    "seat_id": "<same seat_id as Questionnaire 1>",
    "model": "<same model as Questionnaire 1>",
    "harness": "library",
    "seat_mode": "library",
    "civilization": "<same civilization as Questionnaire 1>",
    "outcome": "won | lost | defeated"
  },
  "ratings": {
    "RC1": <integer 1-7>,
    "RC2": <integer 1-7>,
    "RC3": <integer 1-7>,
    "SO1": <integer 1-7>,
    "SO2": <integer 1-7>,
    "SO3": <integer 1-7>,
    "EC1": <integer 1-7>,
    "EC2": <integer 1-7>,
    "EC3": <integer 1-7>,
    "BC1": <integer 1-7>,
    "BC2": <integer 1-7>,
    "BC3": <integer 1-7>,
    "PP1": <integer 1-7>,
    "PP2": <integer 1-7>,
    "PP3": null,
    "SD1": <integer 1-7>,
    "SD2": <integer 1-7>,
    "SD3": <integer 1-7>
  },
  "constraint_audit": {
    "CA1": { "score": <integer 1-7>, "note": "<1 sentence>" },
    "CA2": { "score": <integer 1-7>, "note": "<1 sentence>" },
    "CA3": { "score": <integer 1-7>, "note": "<1 sentence>" }
  },
  "top_likes": [
    { "area": "<area>", "note": "<1-2 concrete sentences>" }
  ],
  "top_dislikes": [
    { "area": "<area>", "note": "<1-2 concrete sentences>" }
  ],
  "proposals": [
    {
      "title": "<short imperative title>",
      "area": "<rules|state_schema|events_combat|tools_control|pacing_budget|mcp_protocol|balance_depth|other>",
      "layer": "<game|mcp_harness>",
      "severity": <integer 1-5>,
      "evidence": "<specific JSON field, tool name, error message, or turn/time>",
      "proposed_change": "<concrete change description>",
      "preserves_challenge": "<why this improves clarity/ergonomics/balance without turning into a crutch>"
    }
  ],
  "overall_summary": "<2-3 sentences summarizing your main usability takeaway from this match>"
}
```
