# Arena action camera

The director keeps its cinematic shots, but live action now has explicit priority:
decisive combat, other combat, imminent attacks, then ambient scenes.

- First damage wakes the director for its next rendered frame. Subsequent damage
  is aggregated independently of battle-ring and minimap throttles.
- Threats are checked every 100 ms. Actual attack targets and nearby enemies on
  attack-move routes qualify when the estimated time to attack range is at most
  two real seconds. Prediction accounts for range, building radius, march speed,
  target movement, and effective simulation speed. Distant orders and fleeing
  targets do not qualify just because an attack was ordered.
- Encounters keep an identity from approach to contact. Prediction and combat
  bypass the ambient contact-shot cooldowns, including repeat encounters between
  the same players. Combat frames include both sides.
- Fresh action interrupts ambient shots immediately. Competing live fights use
  a hold of 800 ms at 1x, reduced with simulation speed to a 300 ms minimum.
  Wonders and Town Centers near destruction can interrupt that hold.
- The current scene is rescored alongside challengers. Recent damage has a
  1.5 simulation-second window; surviving engaged opponents keep a fight live
  between hits. Finished encounters stop offering combat shots. A quiet ending
  can linger for at most its remaining shot hold, and fresh action interrupts it.
- Army size, recent hit activity, important targets and damage relative to
  remaining health affect priority. The near-destruction heuristic uses damage
  in the recent window; it is not an exact prediction of a kill.
- Manual follow remains authoritative. Cinematic timelapse settings retain
  ambient pacing but do not multiply urgent combat delays.

## How close it stands

Half the height of the picture at the point looked at, in world units (since build 1488):

| Shot | Half-height |
| --- | --- |
| A fight | 1.3 × its radius + 8, between 14 and 90 |
| Two seats meeting | 18 to 30, by the gap between them |
| A building under attack | 18 to 50, by the distance of the attacker |
| Workers | the largest group of them, 26 to 46 |
| A town | 46; 64 in the sweep that compares the towns |
| An army on the march | 1.4 × its radius + 16, at least 28; 20 when walking with it |
| A scout, a building site, a Wonder | 26, 34, 48 |
| The overview | the whole island |

A picture narrower than 16:9 steps back, up to one and a half times, for all but the last two rows, the scout and the walk.

## The sky

The lens is 20 degrees tall: the horizon is in the picture only where the camera looks down by less than 10. Since build 1523 the calm shots do (`DIR_SKY` in `js/director.js`):

| Shot | Looks down by | When |
| --- | --- | --- |
| A scout, a march, two seats meeting, a Wonder | 6 degrees | always |
| A building site, workers, a town | 6.5 to 7 | every second time, each seat for itself |
| A close-up | 5.5 | every second time |
| Any of them with a low sun or moon | 5 | when it stands -0.2 to 4.2 degrees high half way through the shot |

- The subject stands in the lower third, as large as before: the camera looks past it, at a point above it (`lookY`). The sharp line of the picture stays on the subject.
- With a low sun or moon the shot may leave the eight compass angles, a scout or a march by at most 50 degrees, a meeting not at all. The disc stands 7 degrees beside the middle, on alternate sides.
- `clearView` first asks whether the subject would be seen: at least 60 of 100 of its parts (75 for a lone unit, with where it will be a little later) past trees, buildings and hills. If not, an eighth of a turn to either side is tried, and then the old angle from above.
- Fights, a building under attack, the comparison sweep and the overview never change: from 25 degrees up a fighter hides 4 units of ground behind it, from 10 it hides 10.
- Nothing changes on Low or in Simple lighting, where no sky is drawn, and no shot scores higher for its sky.

## Diagnostics

Open the arena with `?dir=1` (or append `&dir=1`) to see shot candidates and
finished-encounter coverage totals. In the browser console,
`game._director.coverage` holds the most recent 200 finished encounters:

| Field | Meaning |
| --- | --- |
| `firstHit`, `lastHit` | Wall-clock timestamps of damage notifications |
| `firstCovered` | First rendered frame with a live attacking pair inside the central 90% of the viewport; null when missed |
| `latencyMs` | First coverage minus first damage, clamped to zero for advance coverage; null when missed |
| `visibleMs` | Sampled visible combat time, with per-frame gaps capped at 250 ms |

`game._director.staleCombatCuts` counts combat cuts whose first measured frame
contains no visible live attacking pair. `encounters` contains current records.
Metrics are reset with the director; nothing is logged remotely.

## The record in the transcript

Since build 1477 every shot of a watched arena match is one `camera` line in the match
transcript (`js/camera-log.js` lists the fields): when it ran, the camera's path, why it
cut there and what it passed over, who was in the picture, the fights seen and for how
long, and the decision bubbles that could be read. Stretches steered by hand are written
as `hand`.

### Played back

The analyzer's auto camera follows these lines during Playback (`js/camera-replay.js`,
build 1487): the same shots with the same cuts at the simulation steps they were made at.
The analyzer's own director takes over where the recording has no camera, for stretches
steered by hand, while the window was hidden and nothing was drawn, and while a unit is
picked on the map. Playback starts at the pace the match was watched at. Played faster, a
shot stays on screen for two seconds at least and the ones in between are left out. A
picture narrower than the recorded one steps back, up to one and a half times, so that a
fight is not cut off at the sides. The time a lockstep or paused match stood still for has
no steps and is left out.

### A shortlist for a video

```
node tools/video/shotlist.cjs <transcript.jsonl> --tape <recording.mp4> --json shots.json
```

This prints the best scenes with their times on the tape, the quotes that were readable
with their speaker in the picture, and the bigger events the main picture never showed.
The tape is lined up by matching its cuts with the recorded ones (needs ffmpeg); without
a match it falls back to the file's start time and says so. It knows where the camera
was, not whether a tree or a panel stood in the way: check the frames.

Projection checks verify framing, not occlusion by buildings or HUD panels.
Coverage is aggregate per encounter: one visible attacking pair does not mean
every participant is visible. A single camera still cannot cover every simultaneous
fight. The next-frame latency target assumes an actively rendering browser tab.

## Validation

Run `node --test tests/*.test.cjs`. The director tests cover urgent interruptions,
advance coverage, rejected false predictions, attack-move, 4x simulation,
timelapse, simultaneous fights, repeated encounters, decisive sieges, stale
damage, manual follow, and coverage retention.

For visual tuning, watch a live arena with `?dir=1` at 1x and 4x and inspect
coverage alongside short skirmishes and simultaneous assaults. Browser rendering
and real model matches remain necessary to tune the prediction horizon and framing;
the deterministic tests validate decisions rather than the cinematic appearance.
