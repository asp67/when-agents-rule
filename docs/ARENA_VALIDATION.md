# Arena review

This local branch starts at main commit a2fa158. It contains an initial implementation of the rendering and evaluation proposals. It has no new runtime dependencies.

## Results and share charts in build 1412

Finish a match with two to four recorded players. Players & timeline should be the first selected tab. Switch to Share chart, change the chart, then return to Players & timeline. Changing charts should keep Share chart selected. Series and standalone reports retain their existing opening view.

- Performance shows the game result and the WAR score separately. Check the percentage against accepted non-wait orders divided by rated orders. The denominator excludes contested or stale orders and a cutoff with no call. Median and P90 show recorded response times in the actual setup. P90 requires ten timed decisions.
- Output per accepted order includes all output recorded in the run, including failed attempts and waits. With incomplete token reports or no accepted order, the chart should show a dash. Token counts are not currency.
- Tool use separates invalid calls and rule violations. Repeat errors use all errors as the denominator, looking back two decisions for the same error code. Zero errors leave that rate undefined.
- Game skills uses the five existing category scores. Check that unobserved combat and unrated rule following do not receive a score. A single match cannot establish general model superiority.
- Check all three original scatterplots and save a PNG and an SVG. In each format the selected chart should open independently, show long model names, and distinguish multiple runs of the same model.

## Spectator sight test in build 1411

In Summer, Winter and Desert, follow a scout as it leaves a settlement. Explored ground outside sight should retain half its colour, with the same 11.52% dimming as in the comparison. Check that the visibility edge stays readable on snow and that re-entering sight restores full colour. The unscouted mist and the player view keep their previous settings.

## Podium markers and building health bars in build 1410

Check the standings in game and in saved HTML. First, second and third share the gold, silver and bronze gradients from Analyze. Tied ranks share the marker, and fourth stays neutral.

At a fixed camera angle, damage a building through smoke, fire and blaze, then repair it. The health bar should change fill and colour without moving. Its position accounts for the highest potential flame at every roof site, including when a crowded scene reaches the fire budget. Town-center banners stay above the reserved space. Farm food bars and unit health bars keep their original anchors.

## Fire continuity and series standings in build 1409

Watch a burning tower through a hit above 20% health and another below 20%. The amber impact tint should leave the existing roof light in place. Additional flames grow over 0.65 seconds on the environment clock. Pausing holds the transition. Reduced motion shows the settled effect.

Compare Standings with the pooled WAR board. The highest score comes first. Placement rating and then first-place finishes break ties, with equal results sharing rank. Seat labels refer to the first round in view. Change difficulty and verify both the scores and row order against the matching subset of rounds. Switching back to Head to head should keep the selected pair.

## Results navigation in build 1408

Open a completed two-model transcript. The overview shows the outcome, available highlights and five categories. Switch models, open Age timing or Orders & retries, then return to the overview. The same models should remain selected. Follow a turn into the analyzer and verify the seat and decision number. Check that the summary still offers rematch, saving and exit while the detailed player cards and charts appear under Players & timeline. Scores & costs opens the matrix and provides access to the full graphs.

For a series with three or four models, start in Standings. Pick a difficulty and compare a pair across Head to head, Rounds and, when supported by the schedule, Rotation. Verify that changing the view or refreshing the board preserves the pair and difficulty. Series totals cover the whole series. The between-round controls stay outside the expandable table.

Run `node tests/browser/recap-report.cjs` with local Playwright and Chromium. Verify offline views, keyboard explanations, print layout, and the absence of private transcript data. The saved report keeps the selected comparison. Live transcript links, model selection and full cost charts remain in the app.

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
| Models | Painted mouths for beardless faces, procedural mounts, articulated trot, contact dust, rider and tack animation, rolling chariot wheels | Compact unit meshes and moving siege wheels are in build 1398. Check large formations on integrated graphics. |
| Ground | Rolling terrain by default with a level coast, aligned camera, picking, labels, shadows and fog, grass density and colour | Compare integrated GPU frame times across zoom levels, water, night, mobile and all themes. Watch tall structures and close shots for deformation. |
| Effects and towns | Reserved particle capacity, stable upper floors, fitted fires, batched hearths, wall impacts and persistent fragments | Night lighting approved at half the original extra fill in build 1403. Check dense matches on integrated GPUs and phones, including charcoal and green seats. |
| Simulation | Stepped test timers, rematch reset, exact visibility spans, separation rejection | Validate archived replay compatibility, large maps, border crowds and additional runtime targets. |
| Results | Match and series summaries, pressure incidents, Watch captions, mobile pair labels and offline comparison reports | Check usability in long matches. Build 1401 covers age timing and order prerequisites. Build 1405 adds evidence of retries. Test further decisions only where state and outcomes provide independent evidence. |
| Experiment design | A declared setup fingerprint, benchmark presets, balanced rotations, paired map intervals, separate seed count and exclusions for missing evidence or assistance in new runs | Add held-out scenarios and explicit runtime metadata. |

## Fire, ground colour and motion in build 1406

- Test a completed barracks on a hill from either side. Simple, Atmospheric and Cinematic lighting all show smoke below 70% health, fire below 45% and a blaze below 20%. The building's current foundation lifts the entire flame, smoke and embers together. Local lighting still uses coordinates relative to the building. A close-up hides the large red damage alert. It fades back to full strength between camera half-heights 18 and 60.
- Compare a sunny summer field at the same hour. Grass and its underlying ground share the quieter palette. Winter, desert, fog visibility, grass density and terrain relief are unchanged.
- Compare walking, stopping and fighting at normal and double speed. Foot soldiers ease into and out of a stride. Attack poses follow the interpolated simulation clock. These changes do not move the simulation or change timers.
- With WebGL 2, High quality, full scene resolution and close-up focus enabled, a moving unit can receive a short directional blur. The exposure is capped at 1.65 pixels either side at 1080p. A focused frame with eligible movement uses one additional colour resolve and up to 16 silhouette draws. The effect skips the inset, reduced motion, paused analysis, stationary figures, distant views and lower tiers. Check performance on the intended GPU in a dense match. The local comparison uses scripted trajectories at 30 frames per second.

## After a refusal in build 1405

In a match recap, look below upgrade timing. Compare the selected orders, their outcomes and the worker groups or resource shortfalls shown. Open a turn to inspect the recorded decision. Offline HTML retains the turn numbers and expandable cases. A summary without a decision log has no retry panel.

- The three additional local transcripts contain four accepted retries, all in one match. Two changed worker groups. Two orders were accepted later after a shortfall. No ability ranking follows from those cases.
- An engineer who was visible and idle in the original snapshot became unavailable before execution. Verify that this refusal is neutral on v4.3 and absent from the retry examples. Check the opposite case with an earlier order committing the engineer in the same reply.
- Across the 38 shipped matches and three local matches, removing the narrative text leaves the same retry evidence. Keep the local files outside the sample set.

## Downhill camera in build 1404

Approved after local playtesting.

The camera checks the crest ahead of the eye and raises the viewpoint only when the foreground needs clearance. The focus remains fixed. Low views also shorten the near plane as needed for the local slope, accounting for both lower corners, graded plots and wide screens. The terrain itself stays unchanged.

For an 800-unit map, aim at (-8, -86) with yaw 3.78 radians, pitch 5 degrees and half-height 12. Compare the lower edge and the valley beyond the ridge. The regression test samples 33 rays along the lower edge at multiple zoom levels, on both map sizes, before and after grading. The normal-tilt control retains the original clipping distance.

## Playtest graphics in build 1402

**Approved on 13 December 2026.** The player confirmed the changes to rubble, construction, cavalry movement, terrain shading and visibility worked as intended.

- All three lighting modes retain the fallen building for 180 seconds of environment time, including a 36-second fade. The last 40 ruins are retained. Rebuilding clears the plot. A pause stops the live clock. The full collapse uses merged fragments, with a small generic heap on the fallback path.
- During construction, reverse faces render behind exterior surfaces with a depth offset. The clipped shell keeps its interior materials. The Colosseum rises in horizontal courses. A finished building returns to normal culling.
- Cavalry measures speed from distance covered per display frame. The rider follows one complete stride, with a smaller vertical movement as speed rises. Hoof placement still follows distance.
- Hill lighting averages neighbouring slopes across tile boundaries. Detail texture contrast increases at distance and the horizon fade starts beyond the island in a centred overview. Terrain heights, picking and simulation coordinates are unchanged.
- The display clears blurred mist and spectator desaturation over visible cells, with a soft transition outside the opening. The game still uses its original visibility grid for units, resources and commands.

### Local rendering checks

In Chrome WebGL, compare a Roman house and town center, Egyptian barracks, Yamato and Maya temples, Viking and Greek houses, and the Colosseum at 24%, 55%, 78% and 100%. Warm the renderer, hold time fixed, then move yaw from 0.43 to 0.43001 radians. Count pixels whose summed absolute RGB change exceeds 75 in the central 356 by 264 pixels of each 680 by 480 frame. The total fell from 20,348 to 43 across 32 comparisons. This estimates flicker and includes ordinary edge motion. The extra interior pass added 3 to 14 draw calls per visible open structure, zero at completion.

With one worker and a 15-unit sight radius, the maximum alpha across visible display samples fell to zero in both modes and in the spectator fade mask. At 64 units into unscouted land the values remained 205 for spectator mist, 212 for player mist and 255 for spectator desaturation. Check double-speed cavalry over the same 24 units at 30 frames per second. Inspect the island at maximum zoom and watch the frame rate when many buildings are under construction in a live match.

## Decision evidence and fairness in build 1401

In Comparison, look for Timing the upgrades. The first column uses the first eligible snapshot where every resource covered the price. Hover or tap it to see the amounts. The second uses the observation clock associated with the accepted upgrade. Only the match timeline supplies an exact completion time. Check the turns shows when a model actually saw the new age. A reply can arrive much later than its snapshot.

- [5 December](http://127.0.0.1:8097/?match=match-20261205-100537) · Compare Qwen4 and Qwen3.8 Looped. Both requested all three advances at the first documented eligible opportunity. Qwen4 led by 1:55 at Bronze and Looped by 7:35 at Iron. Open turn 51, move to 52 and then 53. Check the age requirement, the upgrade at 20% and the later accepted order for the same unit. The order was too early in the original view. The example itself adds no penalty. Acceptance does not prove production finished.
- [8 October](http://127.0.0.1:8097/?match=match-20261008-115009) · Compare GPT6 Luna and DeepSeek V4.1 Flash. Expand both turn lists. Luna had the Bronze resources on turn 87 and submitted plans with empty command arrays on turns 87–89. DeepSeek hit its output cap before a call on turn 93. This turn is excluded from opportunity and passive wait counts. The game clock and the actual finish stay visible.
- Scale v4.2 excludes verified stale orders from rejection statistics and removes expired slots from otherwise unused command opportunities. It distinguishes spending twice within one reply from a changed world. Read SCORING.md before pooling results. The provided sample season has been recomputed from the original transcripts.
- The 38 local matches contain 11,031 decisions across 116 seats. There were 196 confirmed upgrades, 182 with sufficient evidence of the first affordable decision, 170 immediate orders and four verified early training requests with a later accepted order. The 68 provider cutoffs before calls are across all decisions, not just age advances. Replacing the content of recorded plans, reasons and assistant prose while preserving the structured fields left the upgrade evidence unchanged. These are coverage checks on the bundled sample, not performance estimates for the models.

The comparison makes no claim about motive or which move caused a victory. Missing order results, ambiguous identifiers, timestamps that disagree or absent prices limit what can be shown. Existing series summaries do not reconstruct turn-by-turn decisions. See `tests/decision-timing.test.cjs` and `tests/stale-check-parity.test.cjs`.

## Offline comparisons in build 1400

Open Comparison, select two models and choose **Save comparison**. In a series, choose a difficulty first. Reopen the resulting HTML without the game. The report fixes the current pair and filter and includes the standings, explanations and expandable evidence. The separately labelled entire-series totals still cover every round. The report includes displayed model names, game identifiers, map seeds where shown, turn numbers and summaries. It omits the raw transcript and replay. Share accordingly. Turn references identify a decision within a model’s own history. To change the pair or watch a turn, reopen the original comparison.

The file uses the board’s rendered results without recalculating the scores. The only script it carries displays explanations. On a narrow screen tall enough for the controls, the two names stay above the score columns. Run the game through the local server so the browser allows the report to copy the board styles. The downloaded file itself opens directly.

- In the 5 December replay ending in 100537, compare Qwen4 and Qwen3.8 Looped. Check turns 57, 58 and 59 in the saved file. The recorded winner is a different model and remains in the heading.
- For the local four-model example, compare the three October rounds together and then winter alone. Seats stayed fixed. The winter view covers one game and cannot isolate a terrain effect.
- Run `node tests/browser/recap-report.cjs` with Playwright available. The optional test covers two- and four-model series, all four interface languages, the selected pair, filters, keyboard explanations, narrow layouts, markup in names, omitted transcript data, offline requests and turn labels. The local browser pass also checked the three saved examples with touch input at 390 × 844.

## Night lighting in build 1399

**Build 1403 approved on 13 December 2026.** The original enhancement made units look self-lit. The approved setting keeps half the extra light on units at every distance, including dusk and dawn. Moon, terrain, building lights and daylight are unchanged.

Use Cinematic or Atmospheric lighting. Follow a formation through dusk and zoom out from the gate. The additional light on solid unit surfaces increases smoothly with nightfall and camera distance. It levels off at a camera half-height of 49. Snow and sand get a smaller increase to preserve the dark silhouettes. The shader uses the existing surface colour, normal, contact shading and view angle. Buildings, terrain, selection markers, hit flashes and remembered positions receive no extra fill. Simple lighting and noon retain the previous lighting. Visibility and simulation rules are unchanged.

The local review compares 80 staged units at a Roman town in summer, winter and desert. Each pair renders a single frozen draw list twice with the fill disabled and enabled. Seven Cinematic views per terrain cover wide, medium and close shots, a burning town, dusk and two noon controls. The eighth uses Atmospheric lighting and four Greek armies to check the seat colours, including charcoal. The 24 pairs had no WebGL errors. In a separate comparison against the previous renderer the draw counts matched for all 21 Cinematic scenes. The noon fill was zero. Five of six noon JPEG pairs matched byte for byte. The winter gate pair differed by at most 3 levels out of 255 on 93 of 1,296,000 pixels.

Chrome desktop, 1280 × 720, Cinematic, summer night, 80 units. Two runs per build in ABBA order. Each view had 12 warmup frames and three blocks of 40 frames per run. Times include a one-pixel readback and show the median of six block medians. Other tests ran concurrently. The ranges overlap, so these measurements do not establish a speedup.

| Scene | Build 1398 | Build 1399 |
| --- | ---: | ---: |
| Town fire | 4.98 ms | 4.80 ms |
| Broadcast view | 3.50 ms | 3.38 ms |

## Trebuchets and distant units in build 1398

In the Iron Age showcase, inspect the two models side by side. The Bronze Age wheel has a timber rim and six spokes, the Iron Age wheel a metal rim and eight spokes. Both use the same local centres during construction and after completion. The side stripe carries the seat colour. The duplicate pennant that remained behind in the air has been removed. Travel through a stop and watch the orientation of the spokes. This is a visual change only. Both sides share the same wheel angle. Turning in place does not roll the wheels.

- Close-ups keep the detailed round forms. The new medium and far versions reduce rounded surfaces and omit small details. The medium model shares the original skeleton and has its own reduced shadow. Seat colours, badges and the existing zoom thresholds are preserved. Siege models keep the moving version even at map zoom. In the showcase the simple and advanced models used 1,782 and 1,854 triangles up close, and 978 and 1,058 at both wider settings. The previous solid-wheel versions used 482 and 518 at all distances.
- The model builder generates the compact geometry once and drops the CPU copies after upload. The browser check cycled from close to medium to far and back with both models in the showcase. There were no WebGL errors. The model tests cover both wheel centres, roll angle, stop, replay jump, skeleton indices, seat markings, winding and reuse after the CPU copies are released.
- The local stress scene contains 192 moving units, 24 each of eight models, including 48 trebuchets. The counts below are for the units' material passes, excluding shadows and terrain. Timings cover full frames with pixel readback. Chrome desktop at 1280 × 720, Cinematic, fixed camera orientation, daylight, two runs per build in ABBA order. After 18 warmup frames per view, each run measured three blocks of 40 frames. Times are the median of six block medians. Other tests ran concurrently. These numbers apply to this scene and hardware.

| Camera half-height | Build 1397 triangles | Build 1398 triangles | Material draws | Frame time |
| --- | ---: | ---: | ---: | ---: |
| 36, playing zoom | 516,960 | 295,680 | 984 → 768 | 4.45 → 3.80 ms |
| 155, map zoom | 516,960 | 235,872 | 984 → 768 | 4.65 → 4.05 ms |

The first playing view took 95–96 ms before and 94 ms after. The first map view took 25–29 ms before and 20–23 ms after. Creating the 192 units took 100–104 ms before and 56–61 ms after. Only two cold samples per build were taken. Check integrated GPUs and mobile devices separately.

## Mounted movement in build 1397

Follow a rider from the side, during an S-turn and through a halt. Check that the seat stays in contact with the saddle and that the reins follow both the bridle and the hand. Inspect the Egyptian chariot from the side and behind to see how the hind legs clear the shafts. The longer cart is visual only. Unit positions, collision radii, speed and simulation events are unchanged.

- The trot still follows distance. The upper body pivots around the seat while the boots and thighs stay with the saddle. The mane flexes along its free edge, and the tail moves in two sections. Turns use a smoothed change of heading. The last stride eases to rest over about 0.17 seconds. An analyzer still, a replay jump or reduced motion clears the turn history. The far view keeps the existing merged silhouettes and skips the articulated pose.
- The chariot sits farther behind the horse. Its harness connects to the cart outside the legs, and the driver's hand receives both reins. The wheels use one shared rotation based on travel distance and radius. Both wheels follow the vehicle heading and speed, without independent motion for the inside wheel on a turn.
- The lighting and shadow shaders now accept 16 moving bones plus the identity matrix. Each model uploads only the matrices it uses. Mesh tests check the shadow bindings, hand and bridle connections, shoulder and saddle pivots, a halt and 96 samples of tail and hind-leg clearance at the front of the cart.
- Desktop spot check in Chrome, Cinematic, 1280 × 720, 42 mounted units including seven chariots, scripted straight movement. Two runs per build in ABBA order with 18 warmup frames per view, three blocks of 35 timed frames and a pixel readback per frame. Median of the six block medians for each view is shown below. The regression suite ran concurrently. Timings apply to this scene and hardware.

| Camera half-height | Build 1396 | Build 1397 | Unit material draws in both |
| --- | ---: | ---: | ---: |
| 16, close | 2.95 ms | 3.40 ms | 479 |
| 44, middle | 2.25 ms | 2.50 ms | 168 |
| 155, map | 1.80 ms | 1.75 ms | 168 |

## Building damage and collapse in build 1396

Use Cinematic style to watch a completed building fall. Compare a tiled Roman house, a Stone Age hut and El Castillo. Follow individual pieces through the dust until the roof and wall fragments stop. Rebuild on the plot to check clearance. Leave another site empty for three minutes of match time to check the fade and returning grass. The flattened ground remains.

- A hit identifies its target but supplies no contact point. The renderer picks an exposed edge toward the camera using the fire height samples. Early buildings use warmer chips and dust. A brief amber pulse leaves the wall texture visible. Dust spreads in three waves from sampled parts of the building.
- Small fittings travel with nearby pieces to reserve cuts for large sections. The limit stays at 110 pieces per building and four detailed collapses at once. Farms, unfinished sites, low quality, reduced motion and further simultaneous losses use the simpler animation. Cinematic keeps up to 40 ruins, combining the final positions by texture over successive frames. Changing styles, rebuilding, clearing a scene and expiration release these buffers.
- A local Chrome WebGL check created and cleared 213 non-farm variants including seven wonders. All broke into 34 to 110 pieces and settled into two to eight material batches. The check found no WebGL errors or outstanding debris buffers after reset. The mesh checks in `tests/fx-break.test.cjs` compare final moving and merged vertex positions.
- In five 1280 × 720 desktop trials per build, five buildings fell at once, including one fallback. Total draws for the sampled frame fell from 1,215 to 1,143 during collapse and from 350 to 320 at rest. The median time to start all five rose from 11.4 to 13.7 ms. Median frame times across the trial blocks were 3.50 and 3.44 ms during motion, 3.20 and 3.01 ms at rest. Timing ranges overlap. The test used a fixed camera and concurrent background work, so it does not establish a general frame rate improvement.

## Fire placement in build 1395

Choose **Preview fire on a building** in the showcase and rotate around the Bronze or Iron Age Maya temple. Inspect the ledge above the doorway from the side. The primary fire can sit below the highest point, and the width of the fire depends on the supporting surface. Check the flat roof around the Persian dome, the Maya palace, open courtyards, sloping roofs and watchtowers as well.

- A height grid derived from the upward faces of the cached shadow mesh covers the footprint. The first burn checks the space around each candidate in eight directions. Each building keeps up to three separated sites. Smaller flares sample their own surface heights and are omitted where space is tight. The health bar clears the crest even when only lower levels burn.
- Tests check the main and side anchors against the original triangles of both playable Maya temples. A separate geometry check across 241 models and eight seeds found all 10,356 distinct sampled anchors on mesh triangles. A local Chrome check toggled the flame material in 241 showcase cases at three angles each. Fire changed visible pixels in all 723 views at the sampled moment. The comparison covers summer daylight. It does not check every animation frame, seed or camera angle.
- In a local Chrome run across 234 models excluding wonders, sampling averaged 0.15 ms per model and choosing sites on its first fire averaged 0.44 ms. Additional buildings of a cached model averaged 0.13 ms to choose sites once. The full set of height grids used 5.54 MB excluding candidate objects. A single warm 720p test on the RTX 5080 with twelve blazing buildings showed 472 draws in both builds. The three 80-frame block medians spanned 3.4 to 3.7 ms before and 3.4 to 3.9 ms after. Other tests ran concurrently.

## Building fires in build 1394

In Explore civilizations, use **Preview fire on a building** to focus on one example of a building type. Choose **Off** to return to the previous position and zoom. This draws a blaze on the selected building in any lighting style. It leaves health, game rules and lighting settings unchanged. Normal match damage effects still use Cinematic lighting.

- The new fire material moves two layers of procedural noise through each source. A taller flame and lower flares change shape at different rates. The smaller hearth uses the same material. Flames blend over the roof, with additive light for the glow and sparks. The broad orange ground ring is gone.
- The highest sampled point anchors the main fire. The Roman Bronze Age town center and Colosseum use wider samples to reach the tiles around the atrium and the upper rim of the arena.
- Local WebGL check at 800 by 560 in summer daylight covered 241 combinations of civilization, age and showcase building type at three camera angles. Each check compared the frame with and without the flame material, keeping smoke, glow and lighting. All showed a visible pixel difference. This checks coverage at one animation time per view. Specific flames can still pass behind architecture.
- The same twelve-building stress scene as build 1393 took 472 total draws, down from 484. In two runs of each version on the same RTX 5080, the median of six 80-frame block medians was 3.6 ms for build 1393 and 3.7 ms for build 1394. Timing ranges overlapped and other checks were running concurrently. This is a desktop spot check only.

## Building fires in build 1393

The Cinematic style still shows smoke below 70% health, fire below 45% and a blaze below 20%. No simulation rules, damage thresholds or gameplay timers changed.

- Orbit a damaged house and a tall temple. The renderer samples nine vertical lines through each cached building mesh and chooses up to three elevated surfaces. The selected points stay fixed as the camera moves. Check that the health bar clears the flames and holds steady through flicker.
- Compare a healthy hearth, drifting smoke on an Egyptian town center, a Persian dome and a blazing Maya temple. Pause and resume the match. Reduced motion keeps the fire steady and removes the flying embers. Zooming out simplifies the fire and smoke.
- With instancing, smoke, flames and glow (including sparks) share up to three sprite draws across twelve damaged buildings and eight hearths. Ground glow and lighting are separate. The fallback draws individual quads. Fire instances use their own buffers, independent of the unit particle budget.
- In the twelve-building scene at 10% health, total draw calls fell from 1,113 to 484. Typical render time went from 3.7 to 3.3 ms per frame. Chrome on an RTX 5080, 1280 by 720, Cinematic, fixed camera and sunlight, weather off, no live agents. Each version ran three times in alternating order with 45 warmup frames per run. Each number is the median of nine 80-frame block medians, with a pixel readback every frame. This measures a crowded fire scene on one desktop GPU. The draw call reduction does not predict the speedup for an entire match.
- Next visual review covers impacts, dust, debris and the transition from a standing building to rubble.

## Temples in build 1392

Each civilization has a Bronze Age temple and an Iron Age upgrade. The comparison shows only the two playable ages. Temples still require the Bronze Age. Training, research, terrain pad dimensions and simulation rules remain unchanged.

- Inspect the Greek front door and pediment, the Egyptian gateway between the pylons and the Persian altar through all four arches. Compare the Roman staircase and the column capitals beneath the circular roof.
- Check the Yamato staircase, raised floor and veranda at both ends of the hall. On the Viking temple the runner and lantern follow the offset entrance. The roof above it clears the tops of the timber posts. Check the five Maya terraces and the relief on the sloped roof comb.
- Construction shows a 61.5% reveal. Group shows the temple beside an academy, a house and a farm. The 28 measured temple models match the previous width, depth and structural height. Scaffolding also accounts for projecting ornament.
- Across 14 playable models, triangles rose from 12,676 to 18,728 and batches from 152 to 164. The revised 112-temple stress scene uses eight copies of each playable model. Draw calls increased from 1,859 to 1,955. At 1280 by 720 in Chrome on an RTX 5080, the median of three run medians went from 4.6 to 5.2 ms per frame. Each run used 35 warmup frames and 80 timed frames with a fixed camera and pixel readback. The run ranges overlapped. This measures rendering without live agents.

## Farms and academies in build 1390

The comparison covers both buildings across seven civilizations and four ages. Stone Age academies are previews. The game still requires the Neolithic age and research. Legacy market records resolve to the academy.

- Follow the path from the carpet through the column gaps, past the Greek benches and Viking runestones. Compare the Roman reading room from behind and the sightlines around the Maya observatory. Check the clay tablets and shaded writing desks in earlier ages.
- In build 1391, check both Maya fields for green stalks and leaves, bright yellow ears at mid-height and finer straw-colored tassels above.
- Compare turned earth, planted beds, scattered crops and mature rows. Check the front gate, barrel, Yamato paddy banks and the curved maize leaves. The gate is visual only. Farm production, collision and terrain pad sizes are unchanged.
- Compare the front, rear and construction views at 61.5% progress. Group places three farms around an academy. The measured terrain extents matched build 1389 for all 56 models.
- Across the 56 designs, model triangles fell from 118,380 to 111,130. Batches rose from 465 to 482. The 112-building scene uses two copies of each. Draw calls increased from 1,552 to 1,586. At 1280 by 720 in Chrome on an RTX 5080, both versions measured 4.0 ms per frame at the median of three run medians. Each run used 35 warmup frames and 80 timed frames with a fixed camera and pixel readback. Live play and other GPUs may differ.

## Military buildings in build 1389

The gallery compares 112 combinations of building, civilization and age. The Stone Age range and stable are preview models. Maya cannot build a stable. Group shows all four models together for visual comparison regardless of unlocks.

- Check the Maya Iron Age palm roofs across all four designs, including the porch and ridge bindings. The other civilizations keep their original roof materials.
- Compare the original and revised silhouettes at the same camera angle. Check the barracks entrance and gable, the shaded range, and the two stable gates. Look for loft vents on the gable ends and check that later stable lamps hang from the porch.
- Inspect the Stone Age ladder opening, the Neolithic lookout rails and the four roof supports on the Bronze and Iron Age towers. Check the lower eaves on the Yamato towers. Entrance carpets follow the thresholds and ladder feet.
- Construction shows a 61.5% reveal. Check the scaffolding against the new roof projections and verify that the yard, lamps and banner arrive at completion.
- The 112 base models grew from 66,242 to 96,734 triangles and from 1,289 to 1,331 batches. The combined scene went from 1,946 to 1,988 draw calls. On an RTX 5080 in Chrome at 1280 × 720, the three run medians were 5.4, 4.8 and 5.2 ms before and 5.2, 5.4 and 5.8 ms after. Each run used 35 warmup frames and 80 measurements with one pixel read back per frame. The ranges overlap. These measurements cover a fixed view without live simulation load. Integrated graphics remain untested.

## Houses in build 1388

All seven civilizations have revised houses across four ages. Hide shelters remain shared in the Stone Age. The six existing yard layouts vary roof and wall tones deterministically without changing cached materials, team colors or simulation rules.

- Compare the Greek exterior stair and rooftop entrance, the Viking eaves and the Yamato veranda. Check Roman balcony supports from both sides. Entrance carpets now meet house thresholds.
- Select Street to check six neighboring houses. The construction views show 61.5% progress and exclude household props. Check the full reveal against the eaves and steps.
- Across 28 houses, base geometry rose from 17,304 to 21,184 triangles and model batches fell from 277 to 275. In a staged 112-house scene on an RTX 5080, Chrome at 1280 × 720, draw calls fell from 1,819 to 1,811. The median of three run medians went from 4.3 to 4.4 ms per frame. The 95th percentiles ranged from 5.0–5.7 ms before and 5.4–5.8 ms after. Each run used 35 warmup frames and 80 measurements with one pixel read back per frame. This measures a fixed view without live simulation load. Integrated graphics remain untested.

## Town centers in build 1387

The seven civilizations now have revised town centers in all four ages. Early settlements keep their shared hide shelter and round hut. The later halls and forts have distinct entrances, roof details and stairs. Lantern caps on buildings that use the shared rectangular lantern now cover all four posts.

- In the showcase, change the age and orbit the town center. Watch the entry carpet, lamp brackets, treads, rear walls and roof joins. Check the raised Yamato doorway, Persian arch, Roman courtyard, and the openings in the Maya roof comb.
- During construction, check the scaffolding against the widest eaves and frontmost steps. At completion check the entrance and its lamps. Surface tests cover coplanar faces on trim and roofs. The attachment test detects isolated bounding boxes, so it only supplements visual inspection.
- One finished town center of each design increased the combined model count from 24,178 to 37,758 triangles and 308 to 330 model batches. The same 1280 × 720 Chrome scene on an RTX 5080 went from 871 to 893 draw calls, with the median of three run medians at 2.5 ms for both versions. The 95th percentiles ranged from 3.6–3.9 ms before and 3.7–3.8 ms after. Each run used 35 warmup frames and 80 timed frames with one pixel read back per frame. Labels were hidden. This staged scene does not measure live simulation load or integrated graphics.

## Seven Wonders in build 1386

All seven civilization Wonders use procedural geometry and the existing material cache. The generic Wonder remains available. No game rules, placement radii or build times changed.

- Compare the entrance, back and overhead views in the Iron Age showcase. Look for an open Roman arch and the Viking end doors aligned with the carpet, four clear Maya stairways, and lanterns flanking the Yamato approach.
- At 61.5% construction, check scaffold clearance and the inside of partial walls. Once complete, check the open arcades from the inside and outside.
- For one of each finished model, triangle counts rose from 8,590 to 19,592 and model batches fell from 76 to 74. In one fixed Chrome scene with all seven models, cinematic settings at 1280 × 720 on an RTX 5080, the median of three run medians was 2.8 ms per frame for each version. The 95th percentiles ranged from 3.5–3.7 ms before and 3.7–3.8 ms after. Each run used 35 warmup frames and 80 measured frames with one pixel read back per frame. This measures rendering in a staged scene. Busy matches, mobile and integrated graphics still need separate testing.

## Broadcast tool calls in build 1385

In Broadcast, enable the intent layer and follow a group of workers or a building during several calls. Check the center of the shot, each visible destination, the route origins and the minimap while panning and changing zoom. Short pointers indicate the direction of visible events. Off-screen calls keep their existing grouping. Outside Broadcast the original positioning applies.

The layout measures cards after UI scaling. It first reserves the camera subject and action areas, then tries smaller clearances and packs from the top if necessary. Extremely crowded views can still run out of room for all the text. Tests in `tests/bubble-clear.test.cjs` exercise overlapping targets, plans, scaled cards, moving anchors and screen edges.

## Following an incident in build 1384

In the [December replay](http://127.0.0.1:8097/?match=match-20261205-100537), open Comparison and choose Qwen4 and Qwen3.8 Looped. Under pressure lists raids and rival Wonders in observation order. Select turn 57. Use the caption to advance to turns 58 and 59, then reopen Comparison. Check that the selected pair and turn are restored.

The model saw an archery range under attack, received a loss report and then issued a tower order. The existing evaluator counts that last order as a response within three decisions. A response alone does not establish intent or success. Times refer to observations and losses are the ledger’s recorded losses during the alert. The report distinguishes incomplete evidence from a complete response window with no matching order.

Opening an incident switches to the model’s own snapshots in Watch layout, including when a continuous replay is running. The camera centers on the reported location where available. Chronological comparisons refer to game time, since each model has its own turn numbers.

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

Build 1405 uses v4.3 for newly evaluated transcripts. Existing saved summaries retain their original scale. The recap uses the recorded victory and rated order counts from the ledger. Waiting and contested actions do not enter the acceptance rate. A successful command can still be a poor choice. No raids means the seat had no opportunity to demonstrate a response. Timing measures the whole deployment.

New contracts include a digest of declared settings and the model roster, a fixed civilization layout, timing, protocol, map size, difficulty, rule and harness hashes, and scoring scale. Each map seed is recorded separately. A different name or measured preflight speed does not change this digest. An unchanged digest cannot establish identical hardware or effective server settings. Older contracts retain their original grouping and cannot silently join a newly fingerprinted group. New, incomplete or assisted records stay out of pooled Season groups. Their individual game results are still visible. Changes to source files covered by the rules and harness hashes will issue new IDs.

## Reproduce

Run `node --test tests/*.test.cjs tests/sim/*.test.cjs` for the project suite. Run `node tools/bench/verify-optimization.cjs a2fa158` to isolate the two simulation optimizations. This loads code from the named local Git revision as the control, so use a trusted revision.

The latter runs 104 units marching toward the centre on two seeded boards. It compares the state hash, union fog and four seat grids on every 50 ms step across the control, each optimization alone and both together. It times only the advance call after 40 warmup steps. Timing is sensitive to concurrent load and excludes rendering. The first run measured p95 values of 10.079 and 10.012 ms for the control and 2.544 and 2.471 ms with both changes. These figures describe these boards on this host. They do not predict frame rates on another device.
