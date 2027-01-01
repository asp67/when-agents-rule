# Anchor styles

An anchor is a fixed opponent to measure a model against. WAR's rule-based AI plays in four styles, chosen per rule-based seat in the arena setup (**Style**). The numbers behind each style are in `AI_PROFILES` in `js/ai.js`.

| Style | Plays like |
|---|---|
| Standard | The classic rule-based AI. |
| Turtle | Big economy, up to three towers. Raises an army of 20, then saves for the next age. Attacks with 20 or more. |
| Legion | Trains the unit class that beats the army it has seen most of. Attacks with 12. |
| Raider | Thinks every second instead of every two. Trains soldiers early, attacks with 4, and goes for workers it can see first. |

Every style plays under the same fog as a model, and since build 1271 inside the same research and age gates: it builds a farm, a barracks or an archery range only once it has researched what unlocks it and reached its age. It acts only on what its own units and buildings have seen, and it searches the map by the same exploration summary a model is shown.

## Levels

A rule-based seat also has a **Level**, which goes with any style and any map. The numbers are in `EASY_KNOBS`, `NORMAL_KNOBS` and `HARD_KNOBS` in `js/ai.js`; the turn of a hard seat is `js/ai-hard.js`. Every level plays by the same rules, prices and sight.

| Level | Plays like |
|---|---|
| Easy | The same brain, slower and smaller, and it does not strike first. |
| Normal | The same brain, but it goes looking for the food it lacks and builds its farms and barracks before more workers when food is short. What the setup offers a new seat. |
| Hard | A larger economy and army, scouting, defence and retreat. |
| Classic | The rule-based AI as it was before levels, with no limit on its commands. What every calibration on this page measured. |

### Three commands a turn

Easy, Normal and Hard play with a model's hands (build 1592). Without a limit the rule-based AI gives 17 to 30 commands per minute of game time; recorded models give about three in real time and one or two in a turn-based match.

- **A turn holds three commands**, the same number a model has (`BOT_HAND`, `OpenAIAIManager.MAX_COMMANDS_PER_TURN`), and they are counted the same way. A unit trained, a building, a research or a new age is one each. Workers sent to one resource are one, however many go, and so are soldiers sent to one target.
- **Turn-based: one turn per round**, played at the round's close with everybody else's moves, in the same rotating order. The comparison is meant to be fair there.
- **Real time: one turn every two seconds** at the normal speed, half the classic pace (Raider one second, Easy two and a half to three). How long a model takes to answer differs from under 3 to 180 seconds and will change, so no fixed pace could match it.
- **A building trains one unit at a time**, and nothing waits in line, for models and rule-based seats alike. With one Town Center nobody gets more than one worker a turn, and with a minute or more between turns it stands idle most of the time. So then Hard founds a second one early, beside the gold (build 1593). Easy and Normal train one worker a turn at most.
- **With no model left to ask** in a turn-based match (all out, paused or away) there are no rounds, and these seats go by the real-time clock.
- **One difference remains:** a model decides on the state it was sent when the round opened, a rule-based seat on the board as it stands when the round closes.

- **Without a Town Center** these three found a new one if they can pay it. If they cannot, they turn what is left in store into soldiers and march with them (build 1594). Classic does nothing of its own then.

Classic keeps its own clock and its unlimited hands in both modes, so nothing recorded or measured with it changes.

### Measured at builds 1592 and 1593

Two rule-based seats of the same style, Greeks against Persians, seats swapped, all four styles on three map seeds: 24 matches per cell, 504 in all. A match that reached the time limit (40 minutes of game time in real time, 60 and 80 in rounds) was decided by the power score. "Rounds of a minute" means a minute of game time between two rounds; recorded models take about two.

| Wins of the first named, of 24 | Easy map | Medium map | Hard map |
|---|---|---|---|
| Hard against Normal, real time | 24 | 24 | 24 |
| Hard against Normal, rounds of a minute (1593) | 24 | 22 | 24 |
| Hard against Normal, rounds of two minutes (1593) | 23 | 24 | 23 |
| Normal against Easy, real time | 23 | 24 | 24 |
| Normal against Easy, rounds of a minute | 22 | 22 | 23 |
| Normal against Easy, rounds of two minutes | 20 | 23 | 22 |
| Normal against Classic, real time | 11 | 24 | 24 |

People after 10 minutes of game time (median; the last row is recorded model seats, in real time and turn-based together):

| | Easy map | Medium map | Hard map |
|---|---|---|---|
| Hard, real time | 62 | 57 | 43 |
| Normal, real time | 38 | 23 | 6 |
| Easy, real time | 13 | 11 | 6 |
| Hard / Normal / Easy, rounds of two minutes | 7 / 7 / 7 | 7 / 7 / 7 | 6 / 6 / 6 |
| Models | 8 | 7 | 4 |

- **The pace of real time hardly slows Normal or Hard:** Hard still gives 16 to 22 commands per minute of game time and Normal up to 11, where a recorded model gives about three. In real time the level to begin with is Easy, at one to four.
- **Turn-based is where the limit works:** everybody has about as many people, and the better plan decides.
- **The early second Town Center of build 1593** won 56 of 72 matches against the Hard of build 1592 with a minute between turns, 57 with 90 seconds and 40 with two minutes, where it is no certain gain: with so few commands, they are what is short and not the workers. Its price: the army comes later. Against Normal, with a minute between turns, 23 of 72 matches ended by elimination within an hour of game time, where it was 33 before.
- **Long rounds end few matches:** with two minutes between rounds, 18 of 144 ended by elimination within 80 minutes of game time.

An anchor is therefore a style and a level. A file that names no level was played at Classic. A demoted model's seat plays Classic too, and so do the campaign's rule-based opponents.

## An anchor belongs to one build of the rules

A rules change can move any style. So a result against an anchor is keyed to the core hash of the rules it ran under. That is the `coreHash` in the transcript's contract line, where rule-based seats are listed under `anchors` with `contractIdentical: false`. Results against the same style under different core hashes are not comparable.

The styles are ordered by calibration, not by their names.

## Calibration

`tools/anchor-calibration.cjs` plays every pair of styles on the same maps as seat-swapped pairs. Each pairing is played twice per map seed: same two civilizations in the same two seats, with only the styles trading places. Whatever a seat, a spawn or a civilization is worth then falls on both styles alike.

A match ends when the game ends it, or after 45 minutes at the arena's default pace, which is 90 minutes of game time (since the run of build 1287; the run of build 944 stopped at 45 minutes of game time). A match reaching the limit is decided by the arena's power score, and within 5% it is a draw.

```
node tools/anchor-calibration.cjs --minutes 45 --seeds 8 --jobs 12 --out calibration.json
```

### Build 1287, core `400df7d1e3af1b7d…`

The first run of the styles that build inside the gates. 96 matches (8 map seeds × 6 pairings × both seatings), Greeks against Persians, 27 November 2026.

- **How matches ended:** 82 ended by elimination, at a median of 15 minutes at the arena's pace (30 of game time). 14 went to the time limit and were decided by the power score; none was a draw.
- **Seat effect:** seat 0 won 36 of the 82 eliminations (41 of all 96). The run below had it at 56 of 83; every pairing is still played both ways.

| Style | Points | Share | Elo-scale fit (Standard = 0) |
|---|---|---|---|
| Legion | 38 / 48 | 79% | +132 |
| Standard | 29 / 48 | 60% | 0 |
| Turtle | 27 / 48 | 56% | −29 |
| Raider | 2 / 48 | 4% | −522 |

Head to head (wins of the row over the column, over 16 games):

| | Standard | Turtle | Legion | Raider |
|---|---|---|---|---|
| **Standard** | | 8 | 6 | 15 |
| **Turtle** | 8 | | 3 | 16 |
| **Legion** | 10 | 13 | | 15 |
| **Raider** | 1 | 0 | 1 | |

How to read it:

- **Legion** leads: it beats Turtle 13 to 3. Its 10 to 6 over Standard is, at 16 games per pairing, not a reliable separation.
- **Standard and Turtle** are level (8 to 8 with each other).
- **Raider** remains the weakest by far, 2 points of 48.
- **Tiers:** Raider at the bottom is clear, as before. Above it the order is Legion, then Standard and Turtle together, and only Legion over Turtle is a clear step.
- **Why it moved:** the run does not say. The gates are one change of many between the two builds.

The Elo-scale column is a Bradley-Terry fit of the head-to-head record, a draw counted as half a win to each, set so that Standard is 0.

The full record, with every match, is in [`anchors/calibration-1287.json`](anchors/calibration-1287.json). Its minutes are not those of the run below: a minute here is two of game time, a minute there is one.

### Build 944, core `a3a843cc9bdcb857…`

The run: 96 matches (8 map seeds × 6 pairings × both seatings), Greeks against Persians.

- **How matches ended:** 83 ended by elimination, at a median of 22 minutes (24 over all 96). 13 went to the time limit.
- **Seat effect:** seat 0 won 56 of the 83 decisive games. This is why every pairing is played both ways.

| Style | Points | Share | Elo-scale fit (Standard = 0) |
|---|---|---|---|
| Turtle | 32 / 48 | 67% | +51 |
| Legion | 32 / 48 | 67% | +51 |
| Standard | 28 / 48 | 58% | 0 |
| Raider | 4 / 48 | 8% | −368 |

Head to head (wins over 16 games):

| | Standard | Turtle | Legion | Raider |
|---|---|---|---|---|
| **Standard** | | 7 | 8 | 13 |
| **Turtle** | 9 | | 8 | 15 |
| **Legion** | 8 | 8 | | 16 |
| **Raider** | 3 | 1 | 0 | |

How to read it:

- **Raider** is clearly the weakest style. It feeds small groups into larger armies.
- **Turtle and Legion** edge Standard by about 50 Elo points. At 16 games per pairing, that is not a reliable separation, and Turtle and Legion are tied with each other.
- **Tiers:** this build gives two clear tiers (Raider, and the other three) and a hint of a third.

The full record, with every match, is in [`anchors/calibration-944.json`](anchors/calibration-944.json). Fitted from that record the way the column of build 1287 is, the Elo-scale values come to +53, +53 and −383; the ones printed above are as published at the time.
