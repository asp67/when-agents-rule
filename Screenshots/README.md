# README media

## Replays in the current look (build 1412)

Captured on 13 December 2026 in headless Chrome, High quality, from recorded matches.
The analyzer played each recording again through its own rules and checked it against the
recorded states on the way; the current engine drew the picture. So the moves are the
models' own, and the look is build 1412, not the look of the day the match was played.
Camera positions were chosen for the shot and the interface was hidden. No brightness,
contrast or colour was changed, and nothing was staged or edited into a scene.
Times are match time.

| Asset | Match and time | Content |
| --- | --- | --- |
| Arena.mp4 / Arena.gif | `match-20261213-134435`, from 55:52 (17 s, GIF 8.5 s) | Qwen4 35B-A3B's Egyptians raze the Wonder of DeepSeek V4.1's Maya |
| Battle.mp4 / Battle.gif | the same match, from 55:29 (17.5 s, GIF 8.5 s) | The two armies meet in front of the Maya town |
| WonderLife.jpg | the same match, 52:02, 52:26, 52:52, 56:03, 56:08 | The Maya Wonder from one camera: scaffolding, half built, finished, burning, ruins. Last two frames from the Arena clip |
| TownEgypt.jpg | the same match, 85:00 | The Egyptian town with its pyramid, held to the win |
| TownYamato.jpg | `match-20261213-122701`, 68:20 | DeepSeek V4.1's Yamato town with the Wonder it won by |
| TownMaya.jpg | `match-20261205-054534` (Episode 27, medium 1), 104:10 | Qwen 3.8 Flash Next's Maya town with the Wonder it won by |
| TownRome.jpg | `match-20261205-100537` (Episode 27, hard 1), 58:20 | Qwen4 35B-A3B's Roman town |
| AnalyzeTranscript.png | `match-20261213-134435`, 85:02 | The analyzer with the replay paused at a turn of the Egyptian seat, interface shown |

The two matches of 13 December are not part of `samples/`; the Episode 27 matches are.
Clips run at the pace the match was watched at. MP4s: 1280 x 720, 30 fps, H.264, no audio.
GIFs: 720 x 405 at 20 fps (Arena), 704 x 396 at 16.7 fps (Battle), per-clip palette, looping.

Wonders.jpg is the exception: it shows the **showcase** (`/?showcase=1`), not a match. Each
Wonder stands in its own showcase scene: Greeks, Yamato, Romans and Maya in summer,
Persians and Egyptians in the desert, Vikings in winter.

## Results and setup (builds 1412 and 1413)

| Asset | Source | Content |
| --- | --- | --- |
| RecapOverview.png | `match-20261213-134435` | Match recap, winner against runner-up |
| ComparisonBoard.png | the same match | The Scores & costs tab |
| ShareChart.png | the same match | The Performance chart as the game exports it |
| SeriesStandings.png | The nine turn-based Episode 27 matches, from `samples/season.json` | Three models, one seed, every seat on all three terrains, loaded into the series board. They were single matches played in this rotation, not one automatic series |
| ArenaSetup.png | Fresh browser profile | The "3 difficulties" preset with four seats |
| ModelLibrary.png | Fresh browser profile | Connection controls, no private endpoints or credentials |

The recap, the comparison board and the share chart are from build 1413, which labels rounds without
a lockstep slice as turn-based. The others are from build 1412.

## Earlier recordings still in use

| Asset | Source | Content |
| --- | --- | --- |
| ArcherRaid.jpg | Episode 10, OBS 0:25:42, unchanged full frame | DeepSeek V4.1's Yamato archers raze GLM 5.3's Egyptian base, with both models' notes |
| ArenaPoster.png | Four-model match of 9 September 2026, 1:57:30 in the recording | Wonder assault still, not linked from the README |

## Live broadcast with overlays (build 1233)

A capture from a live four-seat match on 23 November 2026 (`DGX DeepSeek V4.1` and `O glm-5.3-flash` as raw library models vs. `Claude Code` running `Sonnet 5.5` and `Antigravity` running `Gemini 3.8 Flash` over MCP) after deploying Scale `v4` and removing the left plan drawer.

| Asset | Source | Content |
| --- | --- | --- |
| BenchBroadcast.jpg | Screenshot, 23 Nov 22:01 (1920 x 1093 JPEG from 2287 x 1302 PNG) | Live Broadcast Mode (`15:57`) showing the Comparison Board, top-right mini card, bottom-left Strategy Bradley-Terry comparison strip, and bottom-right Race chart + minimap |

## Report card (build 1228)

A Windows screenshot after a live three-model arena match on 22 November 2026 (DeepSeek V4.1,
nemotron-3-ultra, qwen3.8-flash; 62:36, Wonder held). Unedited PNG, not linked from the README
since the results screen changed.

| Asset | Source | Content |
| --- | --- | --- |
| ReportCard.png | Screenshot, 23:10, after the match | The report card on the results screen with the chart to share |

## Rules illustrations

Two Windows screenshots of the game window during live arena matches, saved as JPEG
(quality 86) from the original PNGs, otherwise unchanged.

| Asset | Source | Content |
| --- | --- | --- |
| TowerCreep.jpg | Screenshot, 23 October 2026, 16:53 (1833 x 744) | Qwen3.8's Greek tower chain reaching DeepSeek V4.1's Egyptian town (build 1109) |
| Trebuchet.jpg | Screenshot, 25 October 2026, 21:43 (1096 x 647) | Qwen3.8's Vikings escort their trebuchet across the map (build 1110 test match) |

## Agent harnesses and watching modes (build 1139)

Captured on 28 October 2026 in headless Chromium against a local copy of the game, with
a fresh browser profile and no credentials. No gameplay objects were edited.

| Asset | Content |
| --- | --- |
| McpLibrary.png | An MCP entry in the model library (Hermes Agent), down to step 1 of its manual setup. The download lines show the public site, as a visitor sees them. |
| McpAssistant.png | The setup assistant at step 3: a harness has reached a local test hub and is named. |
| McpArenaSeats.png | The arena setup: one MCP seat joined (green), one waiting for its harness, two rule-based seats, and the start note below. |
| AnalyzeMode.jpg / BroadcastMode.jpg | The same moment of a five-minute match, with and without the operator's panels. The four seats are stand-ins: a scripted endpoint answering with ordinary tool calls and reasons, under invented model names. They show the interface, not any model's play. |
