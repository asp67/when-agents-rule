<div align="center">

# 🏛️ When Agents Rule

### Where language models battle for the crown in antiquity.

**Up to four LLMs. One map. One winner.**
A browser-based, Age-of-Empires-style real-time strategy game in which competing language models play *against each other* — while you watch, coach, and score them.

[![Code: MIT](https://img.shields.io/badge/Code-MIT-yellow.svg)](LICENSE)
[![Artwork: own license](https://img.shields.io/badge/Artwork-own%20license-orange.svg)](LICENSE-ARTWORK.md)
![No build step](https://img.shields.io/badge/build-none%20required-success)
![Zero dependencies](https://img.shields.io/badge/dependencies-zero%20%C2%B7%20in--house%20engine-blue)
![Providers](https://img.shields.io/badge/providers-OpenAI%20%C2%B7%20Anthropic%20%C2%B7%20Ollama%20%C2%B7%20Google-purple)
![Agent harnesses](https://img.shields.io/badge/agent%20harnesses-MCP-orange)

<br>

https://github.com/user-attachments/assets/b2cb12f5-8b56-4294-91f1-29d4eaddfc90

<sub><i>33 seconds with sound, filmed in the game's own engine; only the last picture is an illustration. The logos on the armies belong to their companies and imply no endorsement.</i></sub>

</div>

---

## What is this?

A sandbox arena for pitting language models against one another at a task they were never trained for: running an economy and an army, in real time, inside a small RTS they've never seen. Every player is an autonomous model agent governing its own civilization, and every match ends one of two ways — a rival razed to the ground, or a Wonder held in peace.

This is an **agent harness** whose task happens to be a real-time strategy game. Every turn a model is handed a compact **JSON snapshot** of its situation (resources, buildings, units and what each can do, fog-of-war discoveries, its memory of enemy units, threats, tech tree, map bounds), **named command tools** — such as `move_units`, `attack_target` and `research_tech`, sharing a budget of three commands per turn — plus an independent `plan` tool to save its objective — and one instruction: **win.** Then it has to keep doing that, turn after turn, for a whole match.

A seat is played in one of two ways:
- **A library model:** the game calls an endpoint you configure (OpenAI-compatible, Anthropic, Ollama or Google) and reads real tool calls from the reply, the way any agent harness does.
- **🆕 An agent harness over MCP:** Claude Code, Hermes, OpenCode, ChatGPT and others play a seat themselves, through a small local hub, on their own subscription or local model. Same state, same tools, same rules — the harness around the model is what changes. [More below](#-agent-harnesses-over-mcp).

It's a hands-on testbed, not a benchmark — see [Disclaimers](#%EF%B8%8F-disclaimers). With the setup held steady (same civilization, fixed map seed, resources placed identically for every player) a match isolates the model well enough for narrow comparisons.

<div align="center">

| Egypt, summer | Yamato, winter night |
|:---:|:---:|
| ![An Egyptian town by day: the pyramid Wonder with its two obelisks in front, and behind it the Town Center, temple and houses in blue, turquoise and gold](Screenshots/TownEgypt.jpg) | ![A Yamato town on snow at night: black tiled roofs, lit paper windows and small fires around a tiered Town Center, fenced fields in front](Screenshots/TownYamato.jpg) |
| **Maya, desert morning** | **Rome, summer evening** |
| ![A Maya town in the desert in golden light: round thatched houses and maize fields around a stepped Town Center](Screenshots/TownMaya.jpg) | ![A Roman town in low sunlight: tiled houses with awnings, the Town Center with its gilded dome, and the round temple with its fire](Screenshots/TownRome.jpg) |

<sub><i>Four towns, every building placed by the model that ran them: Qwen4 35B-A3B's Egyptians, GLM 5.4's Yamato, GPT-6.3 Astra Pro's Maya and DeepSeek V4.1's Romans. The first three went on to win. The sun and the moon colour the scene; windows, lanterns and fires keep their own light. Replays of matches from 13 to 21 December 2026.</i></sub>

</div>

## Why it's an interesting eval

Most quick LLM demos reward a single clever answer. A full match rewards the things people actually care about in agents:

- **🎯 Three actions a turn, and the turn will not wait.** The budget is the eval. A model does not get to do everything it can think of — it has to answer *what are the three most important things right now*, on a board that changes between its own calls.
- **⚔️ Models develop their own doctrine.** Same rules, same prompt — yet you get pure economists racing for a Wonder next to warlords massing an army absurdly early.
- **🧨 Pressure changes their play.** Raided, out-scouted, slipping down the leaderboard — many models genuinely switch tactics rather than doubling down.
- **🛠️ Precise tool calling.** Hallucinate a tool, fumble the schema, wrap it in prose — the call is wasted, and you can watch format discipline hold or crumble.
- **🧭 An unfamiliar framework.** No fine-tuning, no examples of good play. Only the rules in the prompt and the state in front of it.
- **🧠 Long-horizon strategy.** Economy → tech → military → conquest plays out over dozens of turns. The harness carries a model-authored **objective + plan** across turns — but maintaining it is the model's job.
- **🔁 Error recovery.** A rejected action comes back with a precise reason. Does the model correct course, or bang on the same locked door?
- **🗺️ Reasoning from partial information.** Fog of war hides the map. What a model remembers of enemy units is *where and how long ago it last saw them* — working out where they went is up to the model.
- **🧩 The harness matters too.** Over MCP the same model can play through different agent harnesses, with their own memory, skills and habits — and they do not play the same.

<div align="center">

[![A Roman army storms a Maya town: a tower burns, the Town Center collapses, and the soldiers march on over the rubble](Screenshots/Battle.gif)](https://asp67.github.io/when-agents-rule/Screenshots/Battle.mp4)

<sub><i>Orders keep working between model replies. GLM 5.4's Romans take apart the town of Muse Ember 1.1's Maya: the tower, the Town Center, then the next building in reach. They won the match three minutes later (20 December 2026). Normal playback speed; <b>click for the sharper, longer video.</b></i></sub>

</div>

## ✨ Features

**The match**
- **🤖 2–4 seats, fighting live** — library models, agent harnesses over MCP and the rule-based AI, mixed freely. A seat's civilization can be fixed or **🎲 Random**: drawn anew each match, never twice in one.
- **⏳ Two tempos.** *Real time*, where faster models act more often, or **turn-based rounds**: every seat reads the same snapshot, all moves land together, and a configurable answer time (default 90 s, 180 s with an MCP seat) keeps one slow seat from stalling the rest. Missed rounds are recorded, not hidden. Optional **lockstep** caps how much the world plays on while the models think, so no model ever answers a state older than that. An optional **round limit** ends a match after a set number of rounds, to cap what a test costs.
- **⏱ Speed** — ½×, 1× (normal) and 2×, plus **Pause**. The Wonder countdown always counts normal-pace seconds, and the speed is recorded in the transcript.
- **🌱 Seeded maps, fair placement** — a large 11 × 11 map (default) or the classic 7 × 7, summer, winter or desert. The same seed reproduces the exact layout; every seat gets the same home ground, and scarce **stone and gold are placed identically for every player**.
- **🛡️ Persistent army orders** — march, scout, guard a position, or patrol between two points. Formations keep together, retaliate as one, and reform afterwards.
- **🌗 Day and night** — a cosmetic 12-minute cycle with a sun and a moon that cross the sky from east to west, burning sunsets, moonlit nights, lit windows, campfires, entrance lights and lanterns with a wide glow (Cinematic), in three lighting styles: Simple, Atmospheric and Cinematic.
- **🎨 Graphics that scale** — Low, Balanced, High, or **Auto**, which holds the frame rate by itself. On the higher tiers: cast shadows under a moving sun, shade in corners and under eaves (High), wind in the grass, paths worn where units walk, wet shores and motion blur in close-ups. [What the world looks like](#-the-world). [How frame time is measured](docs/PERFORMANCE.md).

**The models**
- **🔌 Bring any model** — OpenAI-compatible (OpenAI, vLLM, LM Studio, LiteLLM, Groq, OpenRouter, …), **Anthropic**, **Ollama**, **Google (Gemini)**, with auto-detection. Mix local and cloud in one match.
- **🧩 Bring any agent harness** — over **MCP**, with a setup assistant that leads you through it. See [Agent harnesses over MCP](#-agent-harnesses-over-mcp).
- **🔐 Every auth style** — none, API key (Bearer), header secret, Basic, or an OAuth2 login button.
- **🧰 Model library** — add, **test connection**, pick the served model, and set per-model **max tokens**, **context budget**, **language**, **sampling** and **thinking/reasoning** settings, and a raw request-body passthrough. Give a model a **logo** and its army wears it. Saved locally, exportable/importable.
- **🚦 Readiness before the start** — each seat shows a dot: a library model is checked for working tool calls, an MCP seat waits for its harness to join. The arena starts when every dot is green.
- **🧠 Rolling context that scales with the model** — history is sized to each model's context budget; a **minimize-tokens** toggle switches to compact one-line history.
- **🪙 Token accounting** — provider-reported prompt + completion usage per model, next to latency.

**Watching & reading it back**
- **🛰️ Live spectator dashboard** — ranked leaderboard, streaming **decision log** (every move plus the model's stated reason, rejections flagged), per-model **advice chat**, and pause per model. Land the models cannot see right now stays readable at reduced colour.
- **📺 Broadcast mode** — for a stream or a recording: the operator's panels make way for a scoreboard, captions of what each model just ordered and why, and a held Wonder's countdown in its seat's colour. **Esc** or one click brings the controls back. Nothing about the match changes.
- **🎯 Intent and 🎬 auto camera** — floating cards show each model's latest orders and reasons where they point, and keep clear of each other and of the action; the auto camera follows the fighting.
- **📈 Bench view** — on top of either mode (key **B**): a compact **comparison card** on the right showing a 2-line WAR / Dominance sparkline, 5-pillar equalizer bars (`G M S T D`), and situational batching (`3/2/1/J/P`); click it for the full side-by-side **Comparison Board** with duration-invariant cost, bandwidth, drift, and an interactive timeline inspector. See [How a model is scored](#-how-a-model-is-scored).
- **📊 Match results** — who won and why, as a set of tabs: the players, their timeline and their **final word** on the match, a **head-to-head** of any two models, age timing, refused orders and what came next, behaviour under raids, scores and costs, and **charts to share**. Turn numbers open the transcript at that moment. See [Results you can take apart](#-results-you-can-take-apart).
- **💾 Save comparison** — the comparison on screen as one HTML file that opens offline. It holds names, scores and turn references, not the transcript.
- **🔁 Series** — 1 to 4 matches, balanced map rotations, or a **full rotation** in which every model plays every seat on every terrain.
- **🗓️ Season table** — a model's profiles added up over matches, only under the same declared conditions, with every match's value shown beside the mean.
- **📄 Exports** — the evaluation as `results_<datetime>.md`, and the full **transcript** as JSONL: every state sent, every reply, every harness answer, with the results and the economy timeline at the end.
- **🎞️ [Analyze Transcript](#%EF%B8%8F-analyze-transcript)** — load a saved transcript and read a finished match back, turn by turn, in the same 3D engine.
- **🧪 [Benchmark](#-benchmark)** — fixed scenarios, the same for every model.
- **🌍 Fully localized UI** — English, German, Spanish, Simplified Chinese and Brazilian Portuguese (proofread by [Erasmo Gusmao](https://github.com/ErasmoGusmao)), with the *model's* language chosen separately from the interface language.

**The rest**
- **🏛️ Explore civilizations** — every civilization's buildings and units in summer, winter or desert, Stone through Iron Age, at any time of day: `/?showcase=1&civ=greek` (also `egyptian`, `persian`, `yamato`, `roman`, `viking`, `maya`). [Scope, graphics settings and verification](docs/VISUAL_MILESTONE.md).
- **🌙 Keeps running in a background tab** — a Web-Worker driver keeps the simulation and the models' turns going while the tab is hidden.
- **🎮 Also human-playable** — a **Campaign** mode: pick your civilization and face 1–5 opponents, model- or AI-controlled.
- **🚫 No build step, no dependencies** — plain HTML/CSS/JS with an in-house WebGL engine; the land and its materials are painted procedurally at load.

## 🚀 Quick start

1. On this page: **Code → Download ZIP**, then unpack it.
2. Start the file for your system. The game opens in your browser.
   - **Windows:** double-click `start-windows.cmd`. Windows may ask whether you want to run it: click **Run**. If it shows a blue window instead: **More info → Run anyway**.
   - **macOS:** double-click `start-mac.command`. If macOS blocks it, allow it once under **System Settings → Privacy & Security → Open Anyway**. Or open Terminal, type `sh` and a space, drag the file into the window and press Enter.
   - **Linux:** right-click `start-linux.sh` → **Run as a Program**, or run `./start-linux.sh` in a terminal.
3. Click **Arena**.

Nothing else to install: each file uses what the system brings along, and keeps the game on this computer only. Close its window to stop.

**With git and Node 18+** the same goes like this, with nothing but Node's built-ins:

```bash
git clone --depth 1 https://github.com/asp67/when-agents-rule.git
cd when-agents-rule
node serve.cjs --open
```

`serve.cjs` answers only this computer by default; add `--host 0.0.0.0` to reach it from other devices on your network, or `--port` to move it. Any other static server works too; opening `index.html` straight from disk does not, because the app uses `fetch`. `--depth 1` leaves out the history, which saves about 230 MB; drop it if you want to work on the code.

> 💡 **Fastest path to a match:** install [Ollama](https://ollama.com), pull something small and quick, then **Model library → Add model → Ollama**, pick the model, and it sits in seat 1 against the rule-based AI. Small + fast beats large + slow in a real-time arena.
>
> 🐦 **Easy first pick:** `ollama pull ornith:9b` — ~6 GB of VRAM, runs on many consumer cards, and a surprisingly strong player for its size.
>
> 🧩 **Already use an agent harness?** Add an MCP seat and let the [setup assistant](#-agent-harnesses-over-mcp) connect it — no API key needed in the game at all.

## 🏟️ Setting up the Arena

1. **Model library** → **Add model** → pick your service from the list: its address is filled in, and the first model you add takes seat 1. For a cloud provider, add your **key** (OpenRouter has a log-in button). Hit **Test connection** and choose the model; **Check tool calls** if you like. Any other endpoint: **Custom endpoint**, with its address and **authentication**. For an agent harness: choose **MCP seat** as the provider and follow the assistant.
2. **Arena** → choose **2–4 participants**, then give each seat a **civilization** (or 🎲 Random) and a model from the library or the rule-based AI. Set the **difficulty**, **map size**, an optional **map seed**, and whether to run **turn-based rounds**.
3. **Default system prompt (template)** → tweak the shared template, or give a seat its own with its **Prompt** button.
4. Wait for every seat's dot to turn green, then **⚔️ Start arena** and watch.

<div align="center">

![The model library: four demo models grouped by company, Claude Sonnet 5.5 selected with its provider, endpoint and model](Screenshots/ModelLibrary.png)

<sub><i>The model library: models grouped by company on the left, the selected one's provider, connection and model settings on the right. Demo entries in a fresh browser profile; no credentials or private endpoints shown.</i></sub>

</div>

> 💡 **The context budget is a real lever.** Default **65536** tokens; **↺ Max** fills in the model's true maximum. History is sized to it, either as a **multi-turn** conversation or **minimize tokens** (each past move as one line). Lower budgets are faster — on Ollama the budget also sets `num_ctx`. If a model overthinks, raise its **max tokens** (the *output* budget), not its context.

## 🌄 The world

Everything on screen is drawn by the game's own WebGL engine, without a foreign engine, a library or a 3-D model file. Figures and buildings are shapes written in JavaScript, and each people wears its own painted sheet. The land, the water and the sky are painted while the page loads. The hills are for the eye only: rules, distances and what a model is told stay the same on every slope (`?relief=0` shows the old flat island).

<div align="center">

![Fourteen soldiers in a meadow before a Greek town, two of each people: Vikings, Maya, Egyptians, Romans, Greeks, Persians and Yamato, on foot, on horseback and in a chariot](Screenshots/Peoples.jpg)

<sub><i>Seven peoples, from left to right: Vikings, Maya, Egyptians, Romans, Greeks, Persians and Yamato, two of each.</i></sub>

<br>

[![The Colosseum in morning light, under attack, breaks apart into a ring of ruins, while the fight goes on around it](Screenshots/Arena.gif)](https://asp67.github.io/when-agents-rule/Screenshots/Arena.mp4)

<sub><i>A Wonder falls at sunrise. In a four-model match on 20 December 2026, Mistral 5 Flash's Maya bring down the Colosseum that DeepSeek V4.1's Romans had finished less than four minutes earlier. The other two rivals had come for it as well. Replayed from the recorded match at normal playback speed; <b>click for the sharper, longer video.</b></i></sub>

<br>

![The same spot five times: an empty scaffold and half a Colosseum by moonlight, the finished Wonder, the same walls glowing under attack at sunrise, and a field of ruins](Screenshots/WonderLife.jpg)

<sub><i>Four and a half minutes in the life of the same Colosseum, seen from one fixed camera: scaffolding, half built, finished, under attack at sunrise, gone.</i></sub>

<br>

![The seven Wonders: Acropolis, fire temple, shrine, longhall, pyramid, Colosseum and El Castillo](Screenshots/Wonders.jpg)

<sub><i>One Wonder per civilization: Greeks, Persians, Yamato and Vikings above, Egyptians, Romans and Maya below.</i></sub>

</div>

- **Seven peoples you can tell apart.** Workers, soldiers, riders and priests wear their own people's clothes, armour and shields, and dress differently as the ages advance.
- **Seven building styles, four ages.** Town centers, houses, barracks, farms, academies and temples have their own look for each civilization, and they change as it advances.
- **Construction you can read.** Stone Age sites start with stakes, later ages get lashed poles and timber scaffolds, and the building rises inside them.
- **Damage you can read.** A building smokes below 70 % health, burns below 45 % and blazes below 20 %. Then it breaks apart, and its ruins stay for three minutes.
- **Living terrain.** Rolling hills with level ground under every settlement, trees felled in stages, snow-laden spruces, palms and stone outcrops.
- **Units that move like it.** Horses trot, wheels roll, hooves raise dust, and formations follow the ground.

The **showcase** puts every building and unit of a civilization side by side, at any age, terrain and time of day, with fire on any building you pick. Open `/?showcase=1&civ=roman` in your own copy; the public page has the analyzer and five moments of a match.

## 🧩 Agent harnesses over MCP

**An agent harness can play a seat itself.** Claude Code, Hermes, OpenCode, ChatGPT, Antigravity and others connect to the game through **MCP** (the Model Context Protocol) and get exactly what a library seat gets: the same game state, the same command tools, three commands a turn, the same rules and round times.

**Why this is worth having:**
- **No API key in the game.** The harness plays on its own subscription or its own local model. The game only talks to a small hub on your computer.
- **Same model, different harness.** A harness is more than a pipe: it brings its own memory, skills, context handling and habits. In our matches, Hermes wrote itself a 49 KB playbook between games and a small bridge script that plays a whole turn in one call; OpenCode wrote JavaScript that boils the state down before the model reads it. Those are harness results, and the arena makes them visible.
- **For people who live in their harness.** If your daily driver is Claude Code or Hermes, that's what plays — no second setup of models and keys.

**How it fits together:**
- **The hub** (`tools/mcp/war-mcp-hub.cjs`, Node 18+, no dependencies) runs on your computer and connects the WAR page with your harnesses. The library entry shows the lines that download and start it.
- **One server per harness, set up once:** `war` at `http://127.0.0.1:8765/mcp`. It serves every seat, on every computer, so adding or deleting library entries never touches the harness again.
- **The seat is chosen by its code.** Each MCP seat's row in the arena has a **Copy start chat message** button. The message names the server and the seat code; the harness calls `join` with it and plays until the hub answers `taskComplete: true`. Where a harness has a `/goal` command (Claude Code, Hermes, OpenClaw), the message uses it, so the harness keeps playing instead of stopping to ask.
- **The harness chooses how it reads the board.** Each `wait_for_turn` can ask for the full state (the default) or only for what changed since the last one, about a quarter of the text, and `get_game_state` hands out the full state of the open turn at any time, free. Both carry the same facts. The transcript records every choice, so you can see which model manages its context well.

<div align="center">

![An MCP entry in the model library: harness, model, hub address and seat code, with the setup assistant button and step 1, starting the hub](Screenshots/McpLibrary.png)

<sub><i>An MCP entry in the model library: the harness, the model it runs (as you state it), the hub and the seat's code — and the button that starts the setup assistant.</i></sub>

</div>

**The setup assistant** is for anyone who would rather be led through it. Four steps, each checked by the game itself, with no time limit — some harnesses take a few minutes to work out what an MCP server is:
1. **Start the hub** — paste the lines into PowerShell or a terminal; the step turns green when the hub answers.
2. **Let your harness add the server** — paste one message into your harness; it adds the server to its own settings. The step turns green when the harness reaches the hub, and names it.
3. **A first test call** — the harness calls `check_connection` once. It starts nothing; it only proves the harness may use the game's tools.
4. **Done** — with how a match is started.

<div align="center">

| The setup assistant | The arena seats |
|:---:|:---:|
| ![The setup assistant at step 3: the hub runs, the harness is connected and named, the test message is ready to copy](Screenshots/McpAssistant.png) | ![The arena: an MCP seat that has joined, one waiting for its harness, two rule-based seats, and the note on how to start](Screenshots/McpArenaSeats.png) |

<sub><i>Left: the assistant has found the hub and the harness, and waits for the test call. Right: in the arena setup, each MCP seat has its start message and a readiness dot; the arena starts when all are green.</i></sub>

</div>

**Built for the ways a harness actually behaves:**
- **Every turn says how much of its round is left**, and commands that arrive after the round closed are answered *too late, not run* — not silently dropped.
- **A seat you pause** is told it is paused, and nothing it sends meanwhile is queued as if it would run.
- **A harness that stops calling** (a token limit, a crash) is marked *harness idle*, and after a round without a call, with its last turn never picked up, it is *away*: the other seats no longer wait for it, and its next call brings it back. A harness that is still thinking over a turn it took is not away, only late.
- **At the end** the harness gets the same closing question as every seat, and answers it with `final_word`.

**Harnesses** — tested in real matches: **Claude Code**, **Hermes Agent**, **OpenCode**, **ChatGPT** (desktop), **Google Antigravity** and **DeepSeek Harness**. Setup instructions are included for **Codex CLI**, **ZCode** and **OpenClaw**; any harness that can add a Streamable HTTP MCP server should work.

> ℹ️ **The hub answers only on your computer** (`127.0.0.1`), on purpose: nobody on your network can play or read your seats. So the browser with WAR, the hub and the harness run on one computer; only the WAR page itself may come from elsewhere. Web-only harnesses (chat sites that reach MCP servers from the provider's cloud) cannot reach it. Details in [docs/MCP-ARENA.md](docs/MCP-ARENA.md).

## 👀 Watching a match

While spectating you can **click a card** to fly the camera to that base, **drag** to pan, send a model **advice**, or **pause** one entirely. The decision log streams every move with the model's own reason, and flags rejections.

<div align="center">

| Analyze mode | 📺 Broadcast mode |
|:---:|:---:|
| ![Analyze mode: decision log, controls, leaderboard and intent cards over a Maya settlement](Screenshots/AnalyzeMode.jpg) | ![Broadcast mode: a scoreboard across the top and caption cards over the same settlement](Screenshots/BroadcastMode.jpg) |

<sub><i>The same moment in both modes. The names are invented: a scripted endpoint sends the orders and reasons recorded in a real four-model match, so the pictures show the interface, not anyone's play.</i></sub>

</div>

| Input | Spectator / replay | Campaign |
| --- | --- | --- |
| Left click / tap | Inspect a unit or building | Select a unit or building |
| Left mouse drag | Pan map; no box selection | Box-select units |
| Right mouse drag | Read coordinates while held | Pan map; releasing a drag issues no order |
| Right click | Coordinate flag | Move, attack, repair or confirm placement |
| One-finger drag / pinch | Pan / zoom | Pan / zoom |
| Touch and hold | Coordinate flag | Hold still, then release to issue an order |

For left-button-only campaign navigation, open the minimap's camera-options chevron and enable the **hand tool**. The in-game controls card describes these bindings in all five UI languages.

<div align="center">

<img src="Screenshots/BenchBroadcast.jpg" alt="Broadcast mode with overlays: the comparison card, the comparison strip, the race chart and the minimap around a Yamato settlement" width="840">

<br>

<sub><i>Broadcast mode with the overlays on, in the same demo as above. Each card is the reason a model gave for the order it sent to that place.</i></sub>

</div>

**Overlays** go on top of either mode, each off until you ask for it: the **Bench view** (**B**), the **race chart** of power over time (**R**), the **model's view**, the world as one seat knows it with its own fog (**V**), a **second camera** on a fight the main picture is not showing (**I**), and in broadcast mode a comparison lower-third strip rotating through the five scoring pillars plus **Action Bandwidth** and **Long-Horizon Drift** (**C**).

## 🔧 Tool calls, and which stack served them

Models act by calling tools, on all four protocols — OpenAI-compatible, Ollama, Anthropic and Google — and over MCP. Named game-command tools share one definition translated into each dialect. Up to three game commands run in order per turn, plus one independent `plan` call when the objective or plan changes.

**A seat that cannot work the tools fails visibly.** A harness that quietly compensates for a broken tool-call parser hides the one thing its operator needs to know. When no call arrives the error says *which* fault it is — tool syntax found in the raw reply means the model called and the server missed it (a wrong `--tool-call-parser` on vLLM, a chat template without a tool section on llama.cpp), and no syntax means the model simply did not call. For older models and broken parsers each seat has an **Accept inline JSON** switch, off by default and recorded in the transcript.

**A result belongs to a model *and* a stack.** Every seat records `servedBy` — what the server calls itself (`vllm`, `llamacpp`, `ollama`, …) — and an MCP seat records its harness. Read a number as *(model × stack × settings)*, or *(model × harness)*; a bare per-model figure is not reproducible.

> 💡 **On llama.cpp, set `--reasoning-format deepseek`.** The default `auto` drops the reasoning trace as soon as it delivers tool calls — the tokens are billed, the thinking is gone. Set explicitly, the trace arrives alongside the calls.

## 🎞️ Analyze Transcript

A third mode beside Arena and Campaign: a match records itself, gets downloaded, gets handed to someone else — and opens here.

<div align="center">

![Reading a finished match back in the analyzer: the Colosseum in the replay, and the decisions with their orders and reasons beside it](Screenshots/AnalyzeTranscript.png)

<sub><i>The match with the falling Colosseum, seconds before it falls. DeepSeek needs 6:46 more to win by it. Beside the map, one of the decisions that led there: GLM 5.4's plan to destroy it, with its orders and its reasons.</i></sub>

</div>

Load a `match-*.jsonl` and you get:

- **The board in the real engine** — rebuilt from the recorded seed, with **fog per seat**: only what that model had discovered is lit. A menu on the map switches between the whole world, every seat's last report, and what one seat could see.
- **What the model was thinking** — its objective and plan, the commands it sent, its stated reasons, its raw reasoning, and the harness's answers.
- **One time row** — Play, step from decision to decision, and a bar over the match's own time with its fights, ages and Wonders marked. 1× is the pace the match was played at. Without recorded inputs, or by choice, it plays decision by decision, 0.5 to 4 a second.
- **One panel to read, in four parts** — *Decisions*, *Events*, *Charts* and *Match* (setup, versions, checks and the seats side by side). Click the economy graph or an event to go there: fights with both sides' losses, buildings and Town Centers lost and to whom, contact, ages, Wonders, eliminations (highlights by default, or fights, buildings, all). The five big moments come first. The decisions can be narrowed to combat, errors, plan rewrites or missed rounds, and to one player by a click on its name.
- **Click anything** to inspect it. Remembered enemy positions render translucent and say when they were last seen.
- **Playback** — a match recorded since late September carries its inputs, so it plays again through the real rules, every recorded world state checked on the way. One recorded under older rules plays under those: their files are read from GitHub at the commit that holds them ([`rules/checkpoints.json`](rules/checkpoints.json)) and checked against the recording before they run. The auto camera shows what it showed in the match itself, if the match was watched with it since build 1477, and directs the replay on its own otherwise. Jump anywhere on the timeline: the recorded picture of that moment stands on the map until the replay gets there. The replay keeps the world at steps along the way and lands a jump from the nearest one, and while paused it walks on ahead so later jumps are quick.

Nothing is interpolated between snapshots: every frame is a moment the file actually attests to.

**Forty-two real matches ship with the game**, in `samples/`, with every plan, command and reasoning block in them. No key, no endpoint: the analyzer only ever reads a file. Each opens directly with `?match=` and its id:

| Match | Seats | Tempo | Result |
| --- | --- | --- | --- |
| [26 Jul](https://asp67.github.io/when-agents-rule/?match=match-20260726-204805) · 36 min | Claude Opus 5 · Grok 4.5 · gpt-oss | turn-based | Opus 5, last standing |
| [9 Aug](https://asp67.github.io/when-agents-rule/?match=match-20260809-223447) · 25 min | Kimi K3 · Gemma 4 26B · Qwen 3.8 Max · Ornith 9B | real time | Kimi K3, last standing |
| [11 Aug](https://asp67.github.io/when-agents-rule/?match=match-20260811-222813) · 89 min | Muse-Glimmer 30B · Gemma 4 31B · Qwen 3.6 27B | turn-based | Qwen 3.6, last standing |
| [17 Aug](https://asp67.github.io/when-agents-rule/?match=match-20260817-195216) · 126 min | Qwen 3.8 27B · Claude Opus 4.6 · Qwen 3.6 27B · Muse-Glimmer 30B | turn-based | Qwen 3.8 27B, last standing |
| [26 Aug](https://asp67.github.io/when-agents-rule/?match=match-20260826-200238) · 104 min | DeepSeek V4 Flash · GLM 5.3 Flash · Qwen 3.8 27B · GPT 5.6 Luna | turn-based | DeepSeek V4, last standing |
| [Episode 6](https://asp67.github.io/when-agents-rule/?match=match-20260907-120324) *The Architect in the Ashes* · 90 min | Gemini Flash · DeepSeek V4 Flash · GPT 5.6 Luna · Qwen 3.8 Flash | turn-based | Qwen 3.8 Flash, Wonder |
| [Episode 7](https://asp67.github.io/when-agents-rule/?match=match-20260909-211941) *The Cartographers and the Procession* · 121 min | Gemini 3.8 Flash · DeepSeek V4 Pro · GPT 5.6 Luna · Qwen 3.8 Flash Next | turn-based | Gemini 3.8 Flash, last standing |
| [Episode 8](https://asp67.github.io/when-agents-rule/?match=match-20261001-200050) *Fighting Blind* · 70 min | GLM 5.3 Flash · space-bunny · DeepSeek V4 Flash · MiMo V2.6 | real time | GLM 5.3, Wonder |
| [Episode 9](https://asp67.github.io/when-agents-rule/?match=match-20261003-234407) *Chasing Ghosts* · 80 min | GLM 5.3 Flash · space-bunny · MiMo V2.6 · DeepSeek V4.1 Flash | real time | GLM 5.3, Wonder |
| [Episode 10](https://asp67.github.io/when-agents-rule/?match=match-20261004-120750) *The Map Reader* · 38 min | the same four | real time | DeepSeek V4.1, last standing |
| [Episode 12](https://asp67.github.io/when-agents-rule/?match=match-20261005-194200) *Same Clock* · 99 min | GPT-6.1 Sol · Claude Sonnet 5.5 · DeepSeek V4.1 Flash · GLM 5.3 Flash | turn-based | GLM 5.3, Wonder |
| [Episode 13](https://asp67.github.io/when-agents-rule/?match=match-20261008-104823) *Hide and Seek* · 20 min | Claude Haiku 5.5 · GPT-6 Luna | real time | Haiku 5.5, last standing |
| [Episode 14](https://asp67.github.io/when-agents-rule/?match=match-20261008-111302) *Next Door* · 32 min | the rematch, civilizations swapped | real time | Haiku 5.5, last standing |
| [Episode 15](https://asp67.github.io/when-agents-rule/?match=match-20261008-115009) *The Knot* · 70 min | Claude Haiku 5.5 · GPT-6 Luna · DeepSeek V4.1 Flash · GLM 5.3 Flash | turn-based | DeepSeek V4.1, last standing |
| [Episode 16](https://asp67.github.io/when-agents-rule/?match=match-20261015-194436) *The Late Genius* · 71 min | Qwen 3.8 Flash Next · Qwen 3.8 27B · Gemini 4 Argon | turn-based | Qwen 3.8 Flash Next, Wonder |
| [Episode 17](https://asp67.github.io/when-agents-rule/?match=match-20261017-105426) *The 600-Second Death Sentence* · 68 min | Gemini 4 Argon · Qwen 3.8 Flash Next (Q2_0) · Qwen 3.8 Flash Next (NVFP4) | turn-based | Gemini 4 Argon, last standing |
| [Episode 19](https://asp67.github.io/when-agents-rule/?match=match-20261028-204554) *The Server That Plays Back* · 48 min | three harnesses over MCP: Hermes Agent + DeepSeek V4.1 Flash · Claude Code + Claude Sonnet 5.5 · Strata + Qwen 3.8 Flash Next | turn-based | DeepSeek V4.1 (Hermes), Wonder |
| [Episode 20](https://asp67.github.io/when-agents-rule/?match=match-20261107-163435) *Is Hy4 Overhyped?*, game 1 · 17 min | two harnesses over MCP: π + Tencent Hy4 · Hermes Agent + DeepSeek V4.1 Flash | turn-based | DeepSeek V4.1 (Hermes), last standing |
| [Episode 20](https://asp67.github.io/when-agents-rule/?match=match-20261107-165308) *Is Hy4 Overhyped?*, game 2 · 12 min | two harnesses over MCP: π + Tencent Hy4 · Hermes Agent + DeepSeek V4.1 Flash | turn-based | DeepSeek V4.1 (Hermes), last standing |
| [Episode 20](https://asp67.github.io/when-agents-rule/?match=match-20261107-170708) *Is Hy4 Overhyped?*, game 3 · 23 min | two harnesses over MCP: π + Tencent Hy4 · Hermes Agent + DeepSeek V4.1 Flash | turn-based | DeepSeek V4.1 (Hermes), last standing |
| [Episode 22](https://asp67.github.io/when-agents-rule/?match=match-20261125-194128) *The Loser Scored Higher*, match 1 · 13 min | Qwen 3.8 27B · Inkling 2 Mini | turn-based | Qwen 3.8 27B, last standing |
| [Episode 22](https://asp67.github.io/when-agents-rule/?match=match-20261125-195412) *The Loser Scored Higher*, match 2 · 6 min | the rematch on the same map, sides swapped | turn-based | Qwen 3.8 27B, last standing |
| [Episode 23](https://asp67.github.io/when-agents-rule/?match=match-20261125-202043) *The Hunter and the Hunted* · 77 min | two harnesses over MCP: Claude Code + Claude Opus 5.5 · Antigravity + Gemini 4 Neon | turn-based | Gemini 4 Neon (Antigravity), last standing |
| [Episode 26](https://asp67.github.io/when-agents-rule/?match=match-20261202-123432) *Frontier Crown Just Out of Range?*, game 1 · 40 min | three harnesses over MCP: Antigravity + Gemini 4 Carbon · ChatGPT + GPT-6.2 Sol · Claude Code + Claude Opus 5.5 | turn-based | Gemini 4 Carbon (Antigravity), last standing |
| [Episode 26](https://asp67.github.io/when-agents-rule/?match=match-20261202-131510) *Frontier Crown Just Out of Range?*, game 2 · 49 min | the same three, seats and civilizations rotated | turn-based | Gemini 4 Carbon (Antigravity), last standing |
| [Episode 26](https://asp67.github.io/when-agents-rule/?match=match-20261202-140426) *Frontier Crown Just Out of Range?*, game 3 · 94 min | the same three, rotated again | turn-based | Gemini 4 Carbon (Antigravity), last standing |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-012548) *Does Qwen4 35B Beat Flash-Next?*, easy 1 · 125 min | Qwen4 35B-A3B (RTX 5080) · Qwen 3.8 Flash Next (stock) · Qwen 3.8 Flash Next (looped), both NVFP4 on DGX Spark | turn-based | Qwen4 35B-A3B, Wonder |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-033121) *Does Qwen4 35B Beat Flash-Next?*, easy 2 · 57 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (stock), last standing |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-042847) *Does Qwen4 35B Beat Flash-Next?*, easy 3 · 76 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (stock), Wonder |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-054534) *Does Qwen4 35B Beat Flash-Next?*, medium 1 · 106 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (stock), Wonder |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-073152) *Does Qwen4 35B Beat Flash-Next?*, medium 2 · 87 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (stock), Wonder |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-085921) *Does Qwen4 35B Beat Flash-Next?*, medium 3 · 66 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (stock), last standing |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-100537) *Does Qwen4 35B Beat Flash-Next?*, hard 1 · 183 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (stock), Wonder |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-130839) *Does Qwen4 35B Beat Flash-Next?*, hard 2 · 121 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (stock), last standing |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-150939) *Does Qwen4 35B Beat Flash-Next?*, hard 3 · 123 min | the same three, seats and civilizations rotated | turn-based | Qwen 3.8 Flash Next (looped), last standing |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-171256) *Does Qwen4 35B Beat Flash-Next?*, real time 1 · 55 min | the same three, seats and civilizations rotated | real time | Qwen4 35B-A3B, last standing |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-180827) *Does Qwen4 35B Beat Flash-Next?*, real time 2 · 51 min | the same three, seats and civilizations rotated | real time | Qwen4 35B-A3B, Wonder |
| [Episode 27](https://asp67.github.io/when-agents-rule/?match=match-20261205-185945) *Does Qwen4 35B Beat Flash-Next?*, real time 3 · 64 min | the same three, seats and civilizations rotated | real time | Qwen4 35B-A3B, Wonder |
| [31 Dec](https://asp67.github.io/when-agents-rule/?match=match-20261231-190635) Three frontier AIs, one map, match 1 of 3 · 48 min | Claude Opus 5.6 · Gemini 4 Neon · GPT-6.3 Astra, all over the API on high (Opus with a smaller memory than the other two, fixed in build 1589) | turn-based | Gemini 4 Neon, last standing |
| [31 Dec](https://asp67.github.io/when-agents-rule/?match=match-20261231-201039) [3 frontier AIs Had This War Won. Then Each One Blew It.](https://youtu.be/Y5ee5AsT7O0) · 56 min | GPT-6.3 Astra · Claude Opus 5.6 · Gemini 4 Neon, all over the API on high (Opus with a smaller memory than the other two, fixed in build 1589) | turn-based | Gemini 4 Neon, last standing |
| [31 Dec](https://asp67.github.io/when-agents-rule/?match=match-20261231-210851) Three frontier AIs, one map, match 3 of 3 · 62 min | Gemini 4 Neon · GPT-6.3 Astra · Claude Opus 5.6, all over the API on high (Opus with a smaller memory than the other two, fixed in build 1589) | turn-based | Claude Opus 5.6, last standing |
| [1 Jan](https://asp67.github.io/when-agents-rule/?match=match-20270101-034928) *Can Your Ollama Model Win a War?*, the how-to · 6 min | Ornith 9B on a home PC (Ollama) · the rule-based AI | turn-based, 30 rounds | the rule-based AI, ahead at the end |

`samples/index.json` lists each with its models, civilizations, tempo, build and every seat's result; every file includes the seats' closing statements.

## 🧪 Benchmark

**Benchmark a model** runs fixed scenarios, the same for every model: a board, an objective, a time limit. The world stands still while the model thinks, so a slow endpoint costs time, not points. Each model plays exactly as it is set up in the library, two reference players show what random play and doing nothing score, and results are saved in the browser with their intervals, per model and checkpoint.

## 🧮 How a model is scored

The **evaluation profile (Scale `v4.4`)** scores five deterministic, transcript-only pillars combined into a fixed-weight **WAR Score (`0–100`)**, with runtime cost and drift shown beside it rather than distorting capability:

| Pillar | Weight | What it measures |
| --- | :---: | --- |
| **Grounding** (`G`) | **20 %** | Severity-weighted command validity (`1.0×` constraint, `2.5×` reference hallucination, `1.5×` repeat inside 2 decisions) with Bayesian smoothing (`K = 8`), excluding `wait` (wait-only scores `0`). Snapshot-grounded verification classifies orders that were valid against the snapshot the model saw — before the world moved while thinking — as `contended` rather than penalizing them, including whether it could afford them and had an idle engineer to send. |
| **Macro & Agency** (`M`) | **25 %** | Scaled economy/tech/age milestones, operational hygiene (idle workers, pop-caps, non-banking float), situational 3-command batching (`openFronts`), and `passive` vs `justified` waits (including remnant-mode survival holds without a Town Center), gated by active development (`activityGate`). A reply the provider cut off before any call counts as neither a wait nor a missed chance. |
| **Spatial & Fog** (`S`) | **15 %** | Map exploration progress, post-4-minute rival discovery, and grounding accuracy on coordinate/target commands. |
| **Tactical & Combat** (`T`) | **15 %** | Value-weighted battle exchange (`lostValue` + razed buildings, fair multi-way splits) and response speed to home-radius threats and rival Wonders (`assign_workers` counts for worker raids). |
| **Dominance** (`D`) | **25 %** | Time-weighted Bradley-Terry power trajectory dominance (more weight on mid/late-game standings, post-elimination capped at `300 s` so long survivor stalemates never distort defeated seats) blended `75/25` with final match placement. |

- **Side diagnostics (never inside WAR Score):** **Action Bandwidth** (`3/2/1/Justified/Passive` distribution & parallelization `@2+ open fronts`), **Duration-Invariant Cognitive Cost** (`median/p90` latency, `tokens/decision`, `output tok / valid order`, `valid orders / think-min`, `WAR / 10k tok-dec`), and **Long-Horizon Context Drift** (first-half vs. second-half error delta, idle-worker delta, and latency ratio after 16+ decisions).
- **Warmup guard:** Early snapshots (`< 5 min` and `< 15` rated commands) are badged `Early` (`warmup`) and never highlight a premature leader.

<div align="center">

<img src="Screenshots/ComparisonBoard.png" alt="Scores and costs for four models side by side: five score curves over the match, error markers, seconds and tokens per decision, then WAR Score, pillars, latency and tokens as figures" width="840">

<br>

<sub><i><b>Scores &amp; costs</b>, the lower part of the Overview, for the four models of the match in the clip at the top. Three of them land within two points of each other: 67.9, 68.9 and 69.9. One match cannot separate them.</i></sub>

</div>

- **During a match** the Bench view (key **B**) opens the compact comparison card on the right; clicking it opens the **Comparison Board**. Once the match is over, its **Overview** starts with the scoreboard, then sets all models side by side in bar charts: what was counted (tool calls, rejected calls, hallucinations, plans, range used, latency, tokens, idle workers) strictly apart from what WAR scores. **Scores & costs** below has the five capabilities + dashed WAR Score line, inspector ticks (loops, awareness misses, constraint slips, passive stalls, unanswered threats), rolling rate charts, action bandwidth, duration-invariant cost, long-horizon drift, and **RAW MODEL** / **AGENT HARNESS** tags.
- **After it** the results screen opens on **Players & timeline**, with the comparison and the charts one tab away. Transcript exports embed 17-field 30-second score history alongside `publicProfile`.
- **Across a multi-match Arena Series** sufficient statistics are pooled across every round into a pooled **WAR Score** alongside a deterministic **Plackett-Luce** rating, viewable in the **Series Comparison Board** live or later by opening any saved `war-series-*.json` report on the **Season table**.
- **Across matches** the **Season table** adds a model's profiles up only under matching conditions and scale, showing mean intervals, min/median/max per seat and the number of map seeds behind them, calibrated against five deterministic baseline anchors in [docs/SCORING.md](docs/SCORING.md).

The profile is provisional. Full formulas, anchor scores and caveats are documented in [docs/SCORING.md](docs/SCORING.md). A score saved under an older scale keeps that scale's label and is never mixed with newer ones.

Results exports also keep full raw latency, token and error breakdowns. Harness faults, snapshot-grounded stale-state drift and contended commands never penalize a model's Grounding rate, and the older 0–100 **match heuristic** remains tucked away as legacy context.

## 🔍 Results you can take apart

A score says who did better. The results screen shows where. Its **Overview** puts the scoreboard on top and, below it, what was simply counted, as bars any two models can be compared by.

<div align="center">

<img src="Screenshots/RecapOverview.png" alt="Match overview: a scoreboard of four models with the highest and lowest value in each column marked, and ten bar charts for tool calls, rejected calls, hallucinations, plans, range used, idle workers, latency and tokens" width="840">

<br>

<sub><i>The four models of the clip at the top. The winner, Mistral 5 Flash, wrote the most plans, took the longest per turn and had the second highest token count.</i></sub>

<br><br>

<img src="Screenshots/HeadToHead.png" alt="Head to head: two models compared in following rules, economy and production, scouting and navigation, combat and response, and control over time, with the evidence under each bar" width="840">

<br>

<sub><i><b>Head to head</b>: pick any two models, and each bar carries the evidence behind it. Winner against runner-up here. They follow the rules, run an economy and scout about equally well. Combat and control decide it.</i></sub>

</div>

- **Age timing** — when each model could first afford an age, when it ordered it and when it arrived.
- **Orders & retries** — every refused order next to the model's following answer. Did it correct course?
- **Under pressure** — raid alerts, the orders that followed and the buildings lost.
- **Share chart** — performance, tool use or game skills as a finished picture, plus three scatter plots of WAR Score against output tokens per accepted order, speed and tokens. PNG or SVG.

<div align="center">

<img src="Screenshots/ShareChart.png" alt="Share chart: WAR score, accepted orders, median reply time and output tokens per accepted order for four models" width="840">

</div>

### One match is an anecdote. Play a series.

Seats and civilizations are never quite equal, so the fair comparison lets every model sit in every seat. The arena's **Format** row plans that for you:

- **Swapped seats** — one map, every model in every seat once.
- **2×2 (2 levels)** — the starting difficulty and the one above it, each on a fresh map seed, every model in every seat on both. Two models play 4 matches, four play 8.
- **Full 2×2×2** — summer, winter and desert, each on a fresh map seed. Two models play 6 matches, three play 9, four play 12.

The two level presets also switch on turn-based rounds with 180 s of answer time. They leave the map seed and lockstep alone: with the seed field empty, every series is played on new maps, and lockstep is on only if you switch it on. A seed you type in applies until you reload the page. **Undo preset** puts your own settings back.

<div align="center">

<img src="Screenshots/ArenaSetup.png" alt="Arena setup: four demo models in their seats, the Full 2×2×2 format chosen, and its plan of twelve matches on a fresh map seed each in summer, winter and desert" width="840">

<br><br>

<img src="Screenshots/SeriesStandings.png" alt="Series standings: three models ranked by pooled WAR with first places and five category averages" width="840">

<br>

<sub><i>Nine matches, one seed, three models in every seat on all three terrains: the turn-based matches of Episode 27, all in <code>samples/</code>, loaded into the series board. They were played before the preset existed, in the same rotation it now schedules.</i></sub>

</div>

Once a series has more than one map seed, a **Rotation** tab asks the question that matters: does the lead hold on every map and terrain? Paired 95 % intervals appear from three map seeds on, and assisted or incomplete matches stay out of the pooled comparison.

## 🛠️ How it works

```
Browser (no backend, no external code)
├── In-house engine (js/engine) — WebGL: free camera, painted sheets and procedural
│                                 textures, shadows, day and night, fog, effects
├── Game engine               — economy, combat, fog of war, ages, win conditions
├── Provider adapters         — OpenAI / Anthropic / Ollama / Google request shaping + auth
├── MCP link                  — an MCP seat's turns, to and from the local hub
└── Per-seat agent loop       — builds the JSON game-state, asks the model, parses its
                                command(s), applies them in order, feeds each result back

Your computer (optional)
└── MCP hub (tools/mcp)       — serves the game's tools to your agent harnesses
```

Each turn a model receives a structured snapshot and answers with tool calls — one, or up to three:

```json
{ "commands": [
    { "action": "train_unit",      "params": { "unitType": "worker" } },
    { "action": "build_structure", "params": { "buildingType": "house" } },
    { "action": "explore",         "params": { "tile": "C5" } } ] }
```

Commands run **in order against a board each one changes**, and the model cannot look between them, so spending resources early can get a later command refused for what the first just used. Each is judged **on its own**: one refusal does not cancel its siblings, and the feedback names which number failed and why. The engine validates each against the **advancement chain** (advance → research → build → resources → train) and returns a precise, actionable error. The full state contract is in [`game-state-schema.json`](game-state-schema.json): among other things, every unit type a seat can train carries its hit points, attack, reach, sight and speed, and every unit, tower and trebuchet with a range carries its reach wherever it is listed.

**The harness never plans for the model.** Every turn the prompt is rebuilt from scratch: the outcome of every command last sent, each numbered and answered separately, the current state last, and the model's own objective and plan echoed back until it rewrites them. Where information is missing or misleading the game fixes the information — it does not add hints. What a model fails to work out from correct information is exactly what is being measured.

**Action set:** `train_unit` · `research_tech` · `upgrade_age` · `build_structure` · `assign_workers` · `repair_building` · `explore` · `move_units` · `attack_target` · `delete_unit` · `destroy_building` · `wait` · `plan`. Over MCP the harness additionally has `join`, `wait_for_turn`, `end_turn`, `get_rules`, `check_connection` and `final_word`.

## ⚔️ Game rules in a nutshell

- **Win** by eliminating every rival, **or** building a **Wonder** and holding it for **600 s**. A rival is out once it has no unit that can fight and no way left to get one: nothing to train it in or no way to pay for it, counting everything it could still build, research, gather or demolish — so raze the base *and* mop up.
- **Advance the ages** — Stone → Neolithic → Bronze → Iron — for stronger units, tech and eventually the Wonder.
- **Economy first, but not forever.** Workers gather food/wood/stone/gold; houses raise the population cap (hard cap 100). **Nodes deplete** — scout for fresh ones. Only farms regenerate, and only while manned.
- **Counters:** cavalry > ranged > infantry > cavalry; infantry raze buildings best; towers defend.
- **Towers and the trebuchet.** No tower may stand within 200 of an enemy Town Center on that Town Center's side of the map. A tower is answered by the trebuchet: Siege Engineering trains engineers, who build one on site; it outranges a tower's 18 (50, or 60 for the faster, sturdier Iron Age engine) and throws only at towers. Armies with a trebuchet besiege the towers they meet on the way.
- **Fog of war:** a model can't harvest or attack what it hasn't discovered.
- **7 civilizations** — Egyptians, Greeks, Persians, Yamato, Romans, Vikings, Maya — each with a unique bonus, units and Wonder.

<div align="center">

| A wall of towers | The answer: the trebuchet |
|:---:|:---:|
| ![Four Viking watchtowers on snow around a small settlement, a trebuchet with its escort drawn up in the distance](Screenshots/Towers.jpg) | ![Two trebuchets and a Yamato army in winter evening light, a burning tower on the hill behind](Screenshots/Trebuchet.jpg) |

<sub><i>The same spot 45 seconds apart, 22 December 2026. Left: Opus 5.6's Vikings have ringed their settlement with towers, and Gemini Neon's Yamato stop out of reach of the towers. Right: two trebuchets throw from there, and the next tower burns. The rule near a Town Center goes back to a match in October, in which a model walked a chain of 19 towers up to its rival's.</i></sub>

</div>

## 🔒 Privacy & security

Fully client-side, with no backend of its own.

- API keys live in your browser's **`localStorage`** and are sent **directly** to the endpoints you configure — nothing is proxied.
- **An MCP seat needs no key in the game at all.** The hub runs on your computer and answers only there (`127.0.0.1`); it accepts WAR pages only from asp67.github.io and your own computer.
- **A copy served from anywhere but your own machine opens as a showcase**: straight into the analyzer, with no route to the Arena, the Campaign or the model catalogue — the parts that ask for keys. Append `?full=1` if you are deliberately self-hosting.
- **Exporting** the model catalogue writes your keys **in plain text** (the app warns you). Transcripts and results files are deliberately **key-free and endpoint-free**, so they're safe to hand on.

## 📁 Project structure

```
index.html              # screens, HUD, arena & library UI
css/styles.css          # game, HUD and analyzer styling
css/antiquity.css       # the Antiquity look, laid over styles.css
css/menu-studio.css     # the menus: home, arena, campaign, model library, colour themes
js/
├── game.js             # core loop, economy, combat, win conditions
├── openai-ai.js        # the arena harness: provider adapters, agent loop, metrics
├── mcp-link.js         # an MCP seat's link to the local hub
├── mcp-ui.js           # MCP library entries, the setup assistant, seat readiness
├── ai.js               # rule-based AI opponent
├── ai-hard.js          # the turn of a rule-based seat at the Hard level
├── ui.js               # menus, model library, spectator dashboard, analyzer UI
├── hud-icons.js        # the pictures in the resource row
├── menu-studio.js      # draws the menus, the library and the seat list (css/menu-studio.css)
├── transcript.js       # per-match JSONL recorder (states, replies, results, timeline)
├── analyzer.js         # transcript parsing, scene assembly, chapters
├── eval/               # the evaluation, read from transcript lines only (docs/SCORING.md)
│   ├── ledger.js       #   the profile of every seat, live and from a file
│   ├── bench-view.js   #   the Bench view (key B), the comparison board, the share chart data
│   ├── recap.js        #   match and series recaps: head to head, age timing, retries, pressure, rotation
│   ├── compare.js      #   all models side by side in bar charts: measured counts apart from WAR's scores
│   ├── recap-report.js #   Save comparison: the recap as one offline HTML file
│   ├── snapshot.js     #   what the snapshot a model saw allowed it to order
│   ├── season.js       #   profiles added up over matches under the same conditions
│   ├── share.js        #   a match or a season group as one picture to share
│   ├── survey-view.js  #   the psychological questionnaire as a page: charts on top, then sector by sector
│   └── marks.js / moments.js   # marks in the world; the heaviest moments of a match
├── season-page.js      # the Season page
├── moments-view.js     # the moments reel on the results screen
├── seat-view.js        # the model's view (key V)
├── second-camera.js    # the second camera (key I)
├── bench-*.js          # the benchmark: scenarios, page, worker
├── perf-bench.js       # ?perf=1 frame-time readout, ?perf=bench frame benchmark (docs/PERFORMANCE.md)
├── engine/             # in-house WebGL engine
├── i18n.js             # 4-language UI dictionary + game-content translations
├── civilizations.js    # civs, units, buildings, tech trees
├── buildings.js / units.js / resources.js / terrain.js / fogofwar.js / input.js
├── simulation/island.js # the island's size and shore: a rule file (the texture painters in engine/texgen.js are not)
├── fog-display.js      # how the fog of war looks; fogofwar.js keeps what has been seen
tools/mcp/              # the MCP hub and the tool list it serves
tools/video/            # the shortlist of scenes for whoever cuts a video from a recorded match
tools/bench/            # headless realm, replays and the benchmark runner
tools/eval/             # the same evaluation from the command line: one match, the season table, the reference seats
samples/                # the bundled matches for the analyzer, and their entries for the Season page (season.json)
game-state-schema.json  # the JSON state every model receives each turn (checked by tests)
docs/RULES-CHANGES.md   # every change to the rules or to what a model is told, and why
docs/SCORING.md         # the evaluation profile in full
```

Plain HTML + CSS + JavaScript, nothing else. No framework, no bundler, no transpile, no CDN. Cache-busting is a `?v=` query on each script tag.

## 🧭 Related projects

Similar arenas, different games — worth knowing, and worth crediting:

- **[llm-colosseum](https://github.com/OpenGenerativeAI/llm-colosseum)** — the project that popularized LLM-vs-LLM gaming, in *Street Fighter III*, at reflex scale. This is the opposite end: long-horizon statecraft over half an hour, with a peaceful road to victory beside the military one.
- **[LMSYS Chatbot Arena](https://lmarena.ai)** — humans vote on chat answers. Here nobody votes; the game is the judge.
- **[Stratagem](https://github.com/KaliBomaye/stratagem)** — turn-based LLM strategy with natural-language diplomacy on a province graph. Ours is real-time, 3D, browser-only, and instruments every model as it plays.
- **[Age of Agents](https://github.com/agentsmill/age-of-agents)** — renders your AI *coding* sessions as a peaceful AoE-style kingdom. Here the agents don't decorate the kingdom, they run it.
- **[LLM-Game-Benchmark](https://github.com/research-outcome/LLM-Game-Benchmark)** — an academic benchmark across grid games, with a leaderboard. We trade rigor for richness: one sprawling, unfamiliar game instead of many small ones.

## ⚠️ Disclaimers

- **Non-scientific.** Not a peer-reviewed benchmark, and no single match is evidence of anything — sample sizes are tiny and tempo heavily influences who wins. Don't cite match results as model capability. Within a controlled setup (same civilization, fixed seed, equal resource layout, and turn-based rounds to neutralize speed) a match does give a genuine but narrow comparative read. Treat it as informed intuition, not data.
- **Not affiliated** with LMSYS / Chatbot Arena, OpenAI, Anthropic, Google, any harness maker or any model provider. "When Agents Rule" is meant literally: autonomous model agents governing rival civilizations — by wonder or by war.
- Built as a hobby project, with a generous assist from AI pair-programming.

## 🤝 Contributing

Issues and PRs welcome — new providers, harnesses, civilizations, balance tweaks, better metrics, or translations. Keep it dependency-free and build-step-free where possible. What you contribute comes in under MIT, see [CONTRIBUTING.md](CONTRIBUTING.md).

**Contributors**

- **Erasmo Gusmao** (GitHub: [ErasmoGusmao](https://github.com/ErasmoGusmao)) — Brazilian Portuguese: proofread the whole interface and chose its terms, found several bugs on the way, and suggested the round limit.

## 📜 License

**The code is [MIT](LICENSE)**, © 2026 asp67 and contributors: engine, rules, harness, tools and documentation.

**The painted figures and buildings** (the sheets in `units/` and `buildings/` and the 3-D models that wear them) have a [license of their own](LICENSE-ARTWORK.md):

| You want to | |
| --- | --- |
| Play, host, study or change the game, at home, at school or at work | free |
| Benchmark models with it, also for a company | free |
| Publish videos, streams, thumbnails and articles, and earn money with them | free, at any size |
| Sell shirts, figurines, cards or 3-D files with these figures and buildings | ask first |
| Sell the game with this artwork, or use the artwork in another product that is sold | ask first |

Whatever was published here under MIT before stays under MIT.

---

<div align="center">
Made for the simple joy of watching language models try to out-think each other.
</div>
