# Arena review

This local branch starts at main commit a2fa158. It contains an initial implementation of the rendering and evaluation proposals. It has no new runtime dependencies.

## Terrain-following alarms in build 1407

Trigger a damage alert beside a graded plot, then check both sides of the hill at close and overview zoom. The red pulse should spread from the actual hit without clipped patches, including when a neighbouring plot changes elevation. Both parts of the alert share one draw. Reduced motion holds their radii while the colour fades. Compare with `?relief=0` for the flat fallback.

## Try it locally

Run `node serve.cjs --host 127.0.0.1 --port 8097` from the checkout. The links below use only the local server. Press Ctrl+C in the terminal to stop it.

- [Replay with hills](http://127.0.0.1:8097/?match=match-20261205-185945) and [the flat control](http://127.0.0.1:8097/?match=match-20261205-185945&relief=0). Use Watch at 01:10 and zoom in on the Roman camp. Drag vertically with the middle mouse button to lower the camera and look across the ridge behind the tents. The full-island overhead shot makes small hills hard to see.
- [Greek showcase](http://127.0.0.1:8097/?showcase=1&civ=greek&age=iron). Inspect the horse profile and try the other civilizations. Since 1367, relief is on by default wherever WebGL supports vertex textures. Use `relief=0` for the flat control. Older `relief=1` links also show the new hills.
- Open Comparison in the replay. The recorded winner is Qwen4. Looped leads on final power and acceptance, Stock has the shortest median reply. Expand a failed-order cell and open a turn or its successor. The analyzer shows the seat's own record. The original technical board remains below the recap.

## What to compare

| Area | Implemented | Further checks and next work |
| --- | --- | --- |
| Models | Painted mouths for beardless faces, procedural mounts, articulated trot, contact dust | Check turns, stops, rein and saddle fit. Add secondary rider, mane and tail motion and distance meshes. |
| Ground | Rolling terrain by default with a level coast, aligned camera, picking, labels, shadows and fog, grass density and colour | Compare integrated GPU frame times across zoom levels, water, night, mobile and all themes. Watch tall structures and close shots for deformation. |
| Effects and towns | Ambient particle reservation and drop counters, stable upper floors on completed buildings | Profile construction detail, staged depletion, architecture, fire sockets, smoke, and transitions in crowded settlements. |
| Simulation | Stepped test timers, rematch reset, exact visibility spans, separation rejection | Validate archived replay compatibility, large maps, border crowds and additional runtime targets. |
| Results | Match and series summaries, raid exposure, response times and turn links | Add decision narratives, event framing, watch captions, export parity, mobile seat pinning and usability checks. |
| Experiment design | A declared setup fingerprint, benchmark presets, balanced rotations, paired map intervals, separate seed count and exclusions for missing evidence or assistance in new runs | Add held-out scenarios and explicit runtime metadata. |

## Reading the evidence in build 1383

Select two models in a series. Each category shows a recorded observation under both bars when the data cover every round used for that comparison. Change difficulty or switch models and check the counts. The overview tips use each individual model’s scored rounds, which can differ from the shared rounds.

Orders and raids are counted across the included games. Worker idleness averages the idle fraction over observed turns. The location counters cover different types of actions and are shown separately. A prompt raid response means a response on the decision that revealed a raid or the following decision. A model that faced no raids had no chance to respond. Average finish uses recorded placements in games of the same size, with first place best. These details explain part of play and leave the scoring formulas unchanged.

## Comparing three or four models in build 1382

Open a series recap and switch between all difficulties, Summer, Winter and Desert. Both the overview and the head-to-head comparison follow that choice. The numbered badge shows the starting seat in the first displayed match. Expand **Seat rotation and finishes** for the seat, civilization and placement in each round.

First places count only matches with a recorded placement. Category averages use available scores. Highest and lowest labels require the same scored rounds for every model in that category and a difference between the displayed averages. Mixed scoring scales suppress averages. Hover, tap or focus a score to see its meaning and sample size.

## Reading comparisons in build 1381

The two selectors identify Model A and Model B. Hover, tap or tab to a dotted label or score for an explanation. Press Escape to dismiss the tip. In the series view, the large score is the average for the rounds with two usable scores in that category. The fraction counts rounds in which that model scored higher. Tied rounds count in the denominator.

The rotation table names the model ahead and shows its lead in points. Its tip gives both averages and the number of rounds. When an interval lies on one side of zero the range is the size of the named model’s lead. When it crosses zero the endpoints name the two possible leaders. Reversing the selectors changes the order of the scores and preserves the actual leader. A dash never implies a zero score.

## Benchmark presets and rotation evidence in build 1380

The two arena shortcuts update the editable setup. **3 maps** applies three seeds at the chosen difficulty. **3 difficulties** applies the one-seed full rotation below. Both give models 180 seconds per turn, with at most five seconds of world time per turn. Rule-only games still run continuously. The controls retain the roster, civilizations, prompts, difficulty, map size and any entered seed. A blank seed becomes `war-01`. Use fixed civilizations and the same model configurations when repeating a series. **Undo preset** restores the affected fields from before the first shortcut in this session.

In the series comparison, **Does the lead hold up?** shows the average left-minus-right score on each map or difficulty. A positive gap favors the first player. Each cell requires both players to have a usable score in every round and to visit every seat exactly once. A missing cell leaves the individual round evidence available.

For each eligible category, calculate one paired difference per map by averaging the differences across seats. Use the existing two-sided Student t interval at 95% on those map means, with equal map weights and limits of ±100. Require at least three distinct seeds at one difficulty, the same recorded setup fingerprint and scoring scale, complete and unassisted model records, and measurable variation. The result is exploratory. The calculation assumes independent maps and approximately normal map-level differences. Three maps provide little evidence for either assumption. The intervals cover individual categories without adjustment for multiple comparisons. A label favoring a player describes the direction of that interval. It cannot establish a general model ranking. The one-seed difficulty rotation never receives a cross-map interval.

Verify with `node --test tests/eval-v41-series.test.cjs tests/recap.test.cjs tests/contract.test.cjs`. Reverse the model selectors and confirm that all signed gaps and interval endpoints reverse. Check the difficulty filter and an interrupted rotation. An older report without setup checks should only show descriptive results.

## Full rotation in build 1379

Choose **Full rotation** under **Series matches** to play one seed at all three difficulties. Each player takes every seat once per difficulty. Two players play six matches, three play nine and four play twelve. The selected starting difficulty goes first. The cycle follows Summer → Winter → Desert → Summer. A starting choice of Winter therefore puts Desert second and Summer last.

Civilizations stay with the starting seats. Difficulty changes resource availability while the seed and starting positions stay fixed. A full rotation balances exposure to each seat and difficulty. It cannot establish how well a model will do on other seeds.

The series report stores planned and observed difficulty separately. In the head-to-head panel, select a difficulty to compare only the shared rounds recorded at that level. The overall standings and detailed board still cover the whole series. Reports without recorded difficulty retain the overall comparison.

## Balanced series in build 1378

In Arena participants, choose two or three maps under **Series matches**. Each map gets one match per participant. Three players on two maps play six matches. The table shows the starting seat of each participant in each match. Each civilization stays with its seat. Random civilizations are drawn once at launch. Choose explicit civilizations if the same lineup should be used in a later series.

The first map uses the entered seed or a seed generated at launch. Subsequent layouts append `-map2` and `-map3`. The report keeps the first seed, the full planned schedule and the matches actually recorded. The round comparison labels each seed when several are present. A stopped series can have an incomplete rotation. One to four fixed matches still use a single map, with a warning when some players would visit some seats more often than others.

A complete rotation balances exposure to seat and civilization combinations. It cannot separate civilization effects from seat effects, cover every opponent arrangement, or establish that a lead will persist on unseen maps. Treat repeated matches on the same map as related observations. The launch change in `js/game.js` changes the rules fingerprint, so the Season view groups earlier builds separately.

To check the schedule, run `node --test tests/eval-v41-series.test.cjs tests/recap.test.cjs`. For a browser check, use three rule-based seats with seed `orchard` and two maps. Confirm that the opening positions repeat through round three and change in round four. The first participant should occupy seats 1, 2 and 3 on both maps.

## Match and series comparisons in build 1377

Choose two models in Comparison. The match highlights show the largest observed percentage-point difference in each model's favour among order acceptance, worker idleness, map coverage and time leading on power including ties. Lower idleness is better. These observations describe the recorded game. They do not determine the winner.

In a series, compare each side's largest positive mean category gap with the number of rounds it led. Expand **Compare individual rounds** for scores in selector order, starting seats and civilizations. Each category uses only shared rounds with both scores. The recap omits known warmups, untested combat and unrated orders where per-seat records establish that the evidence is absent. Older score-only exports cannot establish those exclusions. Distinct known scoring scales suppress the combined comparison. One seed cannot establish how the results transfer to other maps.

## Graded plots in build 1376

Build on a slope, destroy the settlement and let the ground recover. The flat centres and gentle transitions should remain unchanged. The grass, scatter and saplings still follow the live buildings and the usual wear and regrowth rules. Reusing the same site counts the footprint only once. Starting a new map clears the history.

The observer and each seat keep separate visual histories. In a re-simulated replay, seek past a destruction and back before construction. The worker restores former plots alongside the keyframe. The terrain remains visual and has no effect on movement, building placement or scoring.

## Exposed interiors in build 1375

Look down into a half-built Roman house or Greek tower. Rotate around the building and check the walls behind the windows. The inside uses the same material as the outside, with inward-facing lighting and softer light below the open edge. Check the thatch on a Neolithic town centre as the roof closes.

Compare a finished house beside one of the same model under construction. Only the unfinished opaque structure should draw both sides in the colour and shadow passes. At full progress the cut height resets to zero. The normal completion event removes the staging and reuses the same model buffers.

## Scaffolding in build 1374

Rotate around a town centre as it rises. Watch the doorway, steps and roof, then check that the temporary equipment disappears at completion.

| Age | Construction site |
| --- | --- |
| Stone | Four short stakes with a team marker |
| Neolithic | Open front, round poles on three sides, crossed fibre lashings and diagonal braces |
| Bronze | Round posts, continuous plank walkway and leaning ladder |
| Iron | Squared posts, iron bands at deck height and front corner braces |

Farms keep four stakes and gain a low bench from the Neolithic onward. Crop height never triggers raised scaffolding.

Run `node --test tests/resource-looks.test.cjs` to check scaffold clearance, post bases, walkway height and ladder contact for 20 renderer types across four ages and seven civilizations. These include variants outside the normal technology tree. The geometry test checks the model in local coordinates. Inspect slopes and nearby buildings separately in the arena.

## Head-to-head comparison in build 1372

Choose two players in Comparison. Check individual decisions against the recorded turns. For a series, compare the shared rounds and check the number of observations for each metric. Repeated games on a single map seed only describe those conditions. The comparison leaves game rules and scoring unchanged.

## Construction and terrain in build 1371

On a hillside, follow the actual structure from its footing to the roof. Check the transition from the level building plot to the surrounding terrain, and trace a movement order over a ridge to check that the middle of the arc stays level.

## Building and resource checks in build 1369

- In the Roman replay at 60:10, inspect the two sites beside the amphitheatre. The scaffold, platform, ladder and pennant share five static material batches including the contact shadow. The masonry walls rise separately with progress. The building still uses the original construction rules.
- In Explore civilizations, inspect the Roman Iron Age town centre and the balcony on the house. The tower openings, gate steps and balcony rails are decorative. The other civilizations share the site changes, the Stone Age tent seams and the woven door runners. Their later architecture remains a separate pass.
- Compare a stone node with a gold node in summer, winter and desert. Stone has wider shoulders. Ore has pointed peaks, a darker ground colour and gold seams. The remaining centre stays in place through both depletion stages. Bushes keep eight groups of three berries and 720 triangles in summer. The forest renderer reuses the resource chunk index when placing fallen logs.
- The local gallery at `C:\workspace\WAR-Review.html` compares the two builds using the same poses. The construction, town and resource studies are staged in the game engine. The replay tab uses the recorded match.

In the same 1280 × 720 Roman replay view on an RTX 5080, build 1368 drew 2,062,744 triangles in 1,079 calls and 1369 drew 2,067,698 in 1,061. After the test suite finished, two passes per version with 90 warm-up frames and 160 samples each gave median frame times of 3.5 and 3.5 ms for 1368 and 3.7 and 3.4 ms for 1369. The corresponding 95th percentiles were 4.2 and 4.0 ms, then 4.3 and 3.7 ms. The runs used film lighting, cinematic quality, a fixed camera and a synchronizing pixel read. Initial measurements during the test suite were more variable. These results cover one view on one device.

## Ground checks in build 1367

The height field is visual. Movement, paths, sight, construction eligibility and scores still use the simulation plane. The 800 and 1200 maps use the same height encoding, up to 8.16 world units with grades below 16%. The ground, shadows and screen picking sample the same triangles.

In local Chrome on an RTX 5080, the Roman town at 60:10 and 1280 × 720 took median frame times of 8.1 and 8.8 ms flat, 7.9 and 8.3 ms rolling. These were two alternating passes per mode with cinematic quality, film lighting, 40 warm-up frames, 60 measured frames and a synchronizing pixel read per frame. The visible geometry changes slightly with the terrain. This single scene does not establish a speedup or predict performance on other GPUs.

## Interpreting results

The profile remains v4.1. The recap uses the recorded victory and rated order counts from the ledger. Waiting and contested actions do not enter the acceptance rate. A successful command can still be a poor choice. No raids means the seat had no opportunity to demonstrate a response. Timing measures the whole deployment.

New contracts include a digest of declared settings and the model roster, a fixed civilization layout, timing, protocol, map size, difficulty, rule and harness hashes, and scoring scale. Each map seed is recorded separately. A different name or measured preflight speed does not change this digest. An unchanged digest cannot establish identical hardware or effective server settings. Older contracts retain their original grouping and cannot silently join a newly fingerprinted group. New, incomplete or assisted records stay out of pooled Season groups. Their individual game results are still visible. Changes to source files covered by the rules and harness hashes will issue new IDs.

## Reproduce

Run `node --test tests/*.test.cjs tests/sim/*.test.cjs` for the project suite. Run `node tools/bench/verify-optimization.cjs a2fa158` to isolate the two simulation optimizations. This loads code from the named local Git revision as the control, so use a trusted revision.

The latter runs 104 units marching toward the centre on two seeded boards. It compares the state hash, union fog and four seat grids on every 50 ms step across the control, each optimization alone and both together. It times only the advance call after 40 warmup steps. Timing is sensitive to concurrent load and excludes rendering. The first run measured p95 values of 10.079 and 10.012 ms for the control and 2.544 and 2.471 ms with both changes. These figures describe these boards on this host. They do not predict frame rates on another device.
