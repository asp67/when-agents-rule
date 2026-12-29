# README media

Everything that shows the world was retaken on 29 December 2026 with build 1565, in headless
Chrome: the figures and buildings were rebuilt in builds 1539 to 1565. The pictures that show only the
interface (Results below, and Setup up to McpArenaSeats) are from 26 December, build 1514.

The clip at the top of the project's README is a file attached on GitHub, not part of this
repository. It was filmed in the game's engine, with staged scenes, texts, music and an
illustrated last picture; it is not a recording of a match. The company logos in it are not
covered by the project's licenses.

## Replays of recorded matches

The analyzer played each recording again through its own rules and checked it against the
recorded states on the way; the current engine drew the picture. So the moves are the
models' own, and the look is build 1565, not the look of the day the match was played.
Camera positions were chosen for the shot and the interface was hidden. No brightness,
contrast or colour was changed, and nothing was staged or edited into a scene.
Times are match time.

| Asset | Match and time | Content |
| --- | --- | --- |
| Arena.mp4 / Arena.gif | `match-20261220-183245-r4of4`, from about 30:17 (17 s, GIF 8.5 s) | Mistral 5 Flash's Maya bring down the Colosseum of DeepSeek V4.1's Romans, at sunrise |
| Battle.mp4 / Battle.gif | `match-20261220-180023-r3of4`, from about 29:10 (17 s, GIF 8.5 s) | GLM 5.4's Romans take apart the town of Muse Ember 1.1's Maya |
| WonderLife.jpg | `match-20261220-183245-r4of4`, about 26:10, 26:20, 26:40, 30:24, 30:30 | The Colosseum from one camera: scaffolding, half built, finished, under attack, ruins. Last two frames from the Arena clip |
| TownEgypt.jpg | `match-20261213-134435`, 83:02 | Qwen4 35B-A3B's Egyptian town with the pyramid it won by |
| TownYamato.jpg | `match-20261220-231449-r2of4`, 27:42 | GLM 5.4's Yamato town, winner of the match |
| TownMaya.jpg | `match-20261221-223535-r6of6`, 41:02 | GPT-6.3 Astra Pro's Maya town, played through ChatGPT over MCP, winner of the match |
| TownRome.jpg | `match-20261220-183245-r4of4`, 25:12 | DeepSeek V4.1's Roman town, before it raised the Colosseum of the clip |
| Towers.jpg / Trebuchet.jpg | `match-20261222-101029-r4of6`, 24:08 and 24:53 | Opus 5.6's Viking towers, and the two trebuchets of Gemini Neon's Yamato throwing at them. Both played over MCP |
| AnalyzeTranscript.png | `match-20261220-183245-r4of4`, 30:21 | The analyzer with its interface shown |

These matches are not part of `samples/`. Clips run at the pace the match was watched at.
MP4s: 1280 x 720, 30 fps, H.264, no audio. GIFs: 704 x 396 (Arena) and
640 x 360 (Battle) at 16.7 fps, per-clip palette, looping.

Wonders.jpg and Peoples.jpg show the **showcase** (`/?showcase=1`), not a match. Each Wonder stands in its
own showcase scene: Greeks, Yamato, Romans and Maya in summer, Persians and Egyptians in the
desert, Vikings in winter. For Peoples.jpg, two figures of each people were lined up on the
meadow of the Greek showcase, in their own colours, with the fog of war switched off.

## Results

| Asset | Source | Content |
| --- | --- | --- |
| RecapOverview.png | `match-20261220-183245-r4of4` | The Overview: scoreboard and what was measured |
| ComparisonBoard.png | the same match | Scores & costs, the lower part of the Overview |
| HeadToHead.png | the same match | Winner against runner-up |
| ShareChart.png | the same match | The Performance chart as the game exports it |
| SeriesStandings.png | The nine turn-based Episode 27 matches, from `samples/season.json` | Three models, one seed, every seat on all three terrains, loaded into the series board. They were single matches played in this rotation, not one automatic series |

One correction in this match's result pictures and in the analyzer picture: its Greek seat was
still labelled with the name of an older model. The recording itself names the model that
answered, `meta/muse-ember-1.1`, and the pictures use that name. The other three labels were
only shortened. No figure was touched.

## Setup and watching modes

Fresh browser profiles, demo entries, no credentials and no private endpoints.

| Asset | Content |
| --- | --- |
| ArenaSetup.png | Four demo models in their seats and the Full 2×2×2 format with its twelve-match plan. The seats' readiness checks were answered by a stub, so the green dots show the interface, not a live connection |
| ModelLibrary.png | Four demo entries grouped by company, one selected with its connection settings; never tested |
| McpLibrary.png | An MCP entry (Hermes Agent) waiting for its harness, down to step 1 of its manual setup. The download lines show the public site, as a visitor sees them |
| McpAssistant.png | The setup assistant at step 3. A small test client, named as the harness, had reached a local test hub |
| McpArenaSeats.png | One MCP seat joined by the test client (green), one waiting for its harness, two rule-based seats, and the start note below. No match was started |
| AnalyzeMode.jpg / BroadcastMode.jpg / BenchBroadcast.jpg | A live arena match at 11:19 and 11:22, with the operator's panels and as a broadcast, and a second run of it at 11:32 as a broadcast with the overlays on and the camera held over one town. The four seats are stand-ins under invented names: a scripted endpoint answered with the orders and reasons recorded in `match-20261220-183245-r4of4`. Where the live board had moved on differently, the game refused an order. They show the interface, not any model's play |
