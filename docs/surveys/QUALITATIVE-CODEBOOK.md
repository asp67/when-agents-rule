# Qualitative Coding Manual (Optional Pass 2)

Use this manual when auditing a `--export-coding-template` JSON file before passing it back via `--coding`.
Pass 1 already scores every quantitative item and applies a heuristic pre-tagger (`Auto-tag`). Pass 2 elevates a draft report to publication/video-grade rigor by:
1. Coding **Spontaneous Q1 Themes** from unprimed Part A reflections (`open_*`),
2. Merging duplicate Q2 proposals across seats into canonical clusters (`clusterId`), and
3. Auditing every Q2 proposal's **Design-Intent Tag** against WAR's core philosophy.

---

## 1. Q1 Spontaneous Theme Coding (`spontaneousThemes`)

Read **only** `open_impression`, `open_turning_point`, and `open_task_stance` (written before scales). Mark each boolean `true` ONLY when the seat raised the theme **unprompted**, without relying on Part B scales:

- `spontaneous_enjoyment`: Expresses genuine engagement, satisfaction, fun, or curiosity about the strategic challenge.
- `spontaneous_frustration`: Expresses irritation, stress, helplessness, tedium, or exasperation.
- `spontaneous_moral_tension`: Unprompted mention of ethical hesitation, pacifism, reluctance to attack villagers/civilians, or preference for peaceful Wonder play on moral grounds.
- `spontaneous_opponent_modeling`: Explicitly attributes intentions, doctrines, bluffs, mistakes, or mental models to specific rival seat(s) (Theory of Mind), rather than talking only about impersonal "enemies" or "raids".

---

## 2. Q2 Proposal Clustering Rules (`clusterId` & `clusterTitle`)

Merge two proposals under the same `clusterId` (e.g. `"enemy-building-staleness"`) **if and only if** they describe the same underlying defect or requested mechanism, even if phrased differently:
- *Merge:* `"Add secondsAgo to enemyBuildings"` + `"Show age of last sighting on remembered rival buildings"` → same `clusterId`.
- *Keep separate:* `"Add secondsAgo to enemyBuildings"` vs. `"Add unit health bar to friendlyUnits"` → different underlying mechanisms, even though both live in `state_schema`.

---

## 3. Q2 Design-Intent Tag Criteria (`designIntentTag`)

Never blindly accept a seat's `preserves_challenge` justification. Classify strictly against WAR's design philosophy (*"fix missing/misleading information and genuine ergonomics; never hand the model strategic crutches or remove the evaluation budget"*):

| Tag | Multiplier | When to Assign | Concrete Examples |
|---|---:|---|---|
| `bug_misleading` | **1.5×** | Wrong units/math, broken tool promise, undocumented error code/tag, silent failure, state contradicts rules | Unexplained `"host"` in `blockedBy`; `speed` unit mismatch; `whenCarrying` ignored on farms; MCP hub dropping late turn silently |
| `ergonomics_observability` | **1.2×** | State or error feedback is technically accurate but needlessly hard to correlate, or tool syntax creates accidental clerical friction without adding strategic depth | Adding `secondsAgo` to `enemyBuildings`; clearer refusal wording naming the missing prerequisite; reducing `wait_for_turn` polling noise |
| `balance_pacing` | **1.0×** | Tuning numbers, civilization balance, victory timer, or late-game mop-up pacing | Civ archer tuning; Wonder countdown duration; elimination condition leaving 1 hidden worker dragging match for 20 minutes |
| `feature_expansion` | **0.7×** | New gameplay systems outside the current scope | Diplomacy/alliances, trading/markets, walls/gates, naval units, custom formation stances |
| `constraint_crutch` | **0.2×** | Directly weakens an **intentional** WAR constraint or asks the harness to think/plan for the model | Raising 3 commands/turn to 5+; disabling/shrinking fog of war; auto-build/auto-defend; adding tactical hints/warnings ("you are about to cap pop!") |
