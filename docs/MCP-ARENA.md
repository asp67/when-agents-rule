# Agent Arena: MCP seats (design, 26 October 2026)

Status: built for WAR (hub 0.3.6 as of 27 November 2026). The Platform follows after its
anti-cheat work (spectator delay, fog-leak detector).

How to read this file: it began as the design agreed with asp67 on 26 October, and dated
sections were added below as the hub grew. "Architecture", "How a harness plays", the
harness table and "Records and results" were brought up to the hub as it is on 27 November
2026 (they still described a server per seat and left out series and `final_word`).
"Decisions", "Risks" and "Phases" are the design as written.

## Why

There is an open debate about harnesses: which agent harness plays best, and whether a
model gives cleaner results with a thin harness or a rich one. No strategy game measures it.
An MCP seat lets any agent harness (Claude Code, Codex, OpenCode, Hermes, ...) play a WAR
seat natively, on its own subscription: WAR never sees an API key.

The cleanest experiment holds the model fixed: a library seat running Qwen on a local
llama.cpp server, played by WAR's own loop, against an MCP seat whose harness (OpenCode,
Hermes, OpenClaw) is pointed at the same server. Same weights, same rules, same fog; only
the harness differs. "No harness" does not exist: a library seat runs WAR's own minimal,
fixed harness. The comparison is that fixed loop against agent loops.

## Decisions (asp67)

- An MCP seat is a model-library entry of its own type. The entry gives the user the
  commands to start the hub and to connect their harness, for PowerShell and bash.
- The arena setup lists each seat on one line, with a readiness dot on the right.
  The arena starts only when every dot is green. There is no timeout and no partial start:
  a seat that does not turn green means the user fixes it, or sets up the arena without it.
- One hub on HTTP (localhost); stdio only as a fallback for harnesses that cannot reach an
  HTTP MCP server.
- An arena with an MCP seat plays turn-based, with a round of **180 s** by default (asp67,
  26 Oct: "the longest turn that still makes sense; let's test it and see where we end").
  It stays a visible setting. Local models are often slower than harnesses, so the matches
  will tell which seats the limit actually binds.
  A default, not a rule (asp67, 6 Dec, build 1353: DeepSeek beside Hermes in real time):
  it is switched on as a seat is given to an MCP harness, and a user who switches it off
  keeps real time; Start no longer switches it back on. In real time the harness is asked
  again as soon as it ends a turn, its commands run at end_turn ("Queued" says so), and a
  turn the page stopped waiting for (the request timeout, 180 s) tells a late command so.
  Its first season (6 Dec, build 1356) played well; the harness's confusion came from two
  Hermes chats on one seat (Hermes sends every chat over one MCP session, so the hub sees
  one player: each chat's commands took the other's slots, each end_turn closed the other's
  turn). Start one chat per seat. Two fixes came of it (build 1357, hub 0.3.8): a failed
  Start no longer tells joined harnesses the match is over (it told them to stop before the
  first turn, and a new chat was opened), a stopped match tells them only once, and a join
  with its code under another name hears that the argument is `code`.
- Supported harnesses: the most popular ones, listed below. Setup should be as simple
  as the harness allows; where a harness can configure itself, the library also offers a
  prompt that asks the model in the harness to do it.

## Architecture

```
harness A (Claude Code) ──MCP over HTTP──┐
harness B (OpenCode)    ──MCP over HTTP──┤
harness C (stdio only)  ──stdio shim─────┤   WAR MCP hub  (one process, 127.0.0.1:8765)
                                         │     /mcp                one address for every harness
                                         │     /mcp/<seat-code>    a seat's own address (fallback)
WAR arena page (browser) ──WebSocket─────┘     /page               the running arena
```

- **One hub, many seats.** A single process serves every MCP seat of every arena, at one
  address, `http://127.0.0.1:8765/mcp`. A harness names its seat by the code it passes to
  `join` (the library entry's code, given in the start message), and the MCP session carries
  the seat from then on; two Claude Code windows with two codes are two seats. Each entry
  also has an address of its own, `/mcp/<seat-code>`, for a harness that sends no session id
  (see the last section, hub 0.3.0).
- **The page stays the match.** The arena runs, renders and records in the browser as
  today. The hub only relays: the seat's fogged state out, its commands in. A transcript
  replays the same way whatever sent the commands.
- **stdio fallback.** `node war-mcp-hub.cjs --stdio --token <seat-code>` speaks MCP on
  stdio and forwards to the running hub. For harnesses that only launch servers themselves.
- **The seat code travels in the start message** (as `join`'s `code`), in the URL of a seat's
  own address, or as an argument (stdio), never as an environment variable: DeepSeek Harness
  strips variables named like `TOKEN` from the servers it starts.
- **Names.** The server is named `war`: harnesses build tool names from it (`mcp__war__join`,
  `mcp_war_join`). No hyphens, which are not safe everywhere. Until hub 0.3.0 each seat had
  a server of its own (`war_seat_N`); the self-setup message asks a harness to remove those.
- **Dependency-free.** The hub is one program, `war-mcp-hub.cjs`, with a minimal MCP server
  written by hand (JSON-RPC: tools/list, tools/call, prompts/list, prompts/get), a small HTTP
  server and a WebSocket endpoint, and beside it the tool list it reads at start,
  `war-tools.json` (written by `build-tools.cjs` from the game's own tables). A seat's own
  address is stateless (the 2026-07-28 revision needs no session handshake); the shared
  address hands out an `Mcp-Session-Id` and goes by it.
- **Node.** The hub needs Node 18 or newer, installed. The library gives the PowerShell and
  bash lines that fetch the two files and start it. (A zip with a portable node.exe, as the
  Platform connector has, was planned here and is not built.)
- **Localhost only, and Chrome asks once.** The hub binds 127.0.0.1. Tested 26 October in asp67's
  Chrome: from https://asp67.github.io the status fetch and the WebSocket both work once the user
  allows Chrome's "wants to use local services / devices on your local network" prompt (Local
  Network Access); from a local page (http://localhost) there is no prompt. The hub answers
  preflights with `Access-Control-Allow-Private-Network: true`. The arena setup must say before
  the first contact that Chrome will ask, and to click Allow; after a refused prompt the MCP
  seat's dot is red and says "hub not running" (for a page the hub refuses: "hub not running,
  or it refuses this page's address"), and a line beside it explains Chrome's prompt.
  (Claude's embedded browser blocks the request outright, ERR_BLOCKED_BY_CLIENT: not a user path.)
- The library checks run when the arena setup opens and again when a seat's entry changes.
- An MCP seat's line also shows its start line for this match (step 3), with a copy button.
- **Start arena** is enabled only when every dot is green.
- The checks stay valid until Start: a library seat that went red after turning green
  blocks the start again.

## How a harness plays

The match runs turn-based by default (agents take minutes per turn; the world waits for every seat); in real time it does not wait.
The hub offers these tools to the harness, generated from the same `ACTIONS` table and
`defaultSystemPrompt()` as the library seats, so their texts cannot drift apart:

- `join`: claims the seat, by the seat code in the start message, and returns how to play a
  turn. The rules (our system prompt, filled for this seat) come with the seat's first turn;
  before it the hub has none. (A harness that joins again later gets them with `join`.)
- `wait_for_turn`: blocks until this seat's turn, then returns the state JSON a library seat
  would get. It returns `{"waiting": true}` after ~25 s so no harness's tool timeout cuts it
  off (Hermes's examples use 30 s); the agent simply calls it again. Called while the seat's
  turn is open, it ends that turn. Its argument `view` chooses how the state comes: `full`
  (the default) or `changes` (see below).
- `get_game_state` (hub 0.4.0): the full state of the open turn, as it began. Free: no command,
  and the turn stays open.
- the game actions, same schemas, same descriptions, same error texts as a library seat's:
  `train_unit`, `research_tech`, `upgrade_age`, `build_structure`, `assign_workers`,
  `repair_building`, `explore`, `move_units`, `attack_target`, `delete_unit`,
  `destroy_building`, `wait`. At most three per turn, enforced in the hub: a fourth is
  answered with an error that names `end_turn`. `plan` is free and does not count. The
  commands of a turn are carried out when the round closes, and their results come with the
  next turn.
- `end_turn`: hands the turn back. A turn also ends when the round runs out, and when the
  harness calls `wait_for_turn` instead.
- `get_rules`: the rules again, for a harness that compacted its context (from the first turn on).
- `final_word`: when the match has ended and `wait_for_turn` handed over its closing message,
  the agent's answer to it. Nothing is executed; it is recorded with the match.
- `check_connection`: for setting up only (see the setup assistant below). In a match it does
  nothing and uses no command.

**Full state or changes** (hub 0.4.0 and later). A harness keeps every state it was sent in its
context, so the unchanged parts pile up. With `wait_for_turn({"view": "changes"})` it gets only
what differs from the last state it was sent: about 28% of the text over 14,366 recorded turns.

- The choice is made anew with every call. Without one, the state is full.
- The facts are the same: the full state can be rebuilt from the changes, but for the order of
  a list's entries. `clock`, `resources`, `population`, `workers`, `threats` and `recentEvents`
  are always whole.
- "noLongerListed" says that something left the state, never why: an enemy may be dead or only
  forgotten.
- The changes name the `matchSeconds` of the state they build on, always the last one handed to
  the harness; a turn it never picked up does not count.
- The state is full whatever was asked on the first turn of a match, after `join`, and where the
  changes would be longer. The answer says so.
- The transcript has a `state_view` line for each turn of an MCP seat: `view` (`full`, `changes`,
  or `again` for `get_game_state`), `asked` where that differs, `since`, `chars`, `fullChars`
  and the hub's version. The turn's own line keeps the full state either way.
- What it means for comparison: MCP seats have the same choice among themselves. A library seat
  does not have it, and changes point out what a library seat must notice by itself, so in a
  mixed match that is a small edge for the MCP seat. Matches with `state_view` lines should not
  be pooled with MCP matches from before. The contract fingerprint does not tell them apart,
  because the hub is no part of it.

**A series of matches** (hub 0.3.3 and later). The arena can play several matches in a row
with the same seats. Between two of them `wait_for_turn` returns
`{"roundOver": true, "matchOver": false, "seriesContinues": true}`: the seat stays joined,
the agent answers the closing message with `final_word` if it was given one, and calls
`wait_for_turn` again for the next match, whose first turn brings the rules for its new
civilization. `{"matchOver": true}` comes only when the single match, or the whole series,
has ended.

**When a harness is done** (hub 0.3.11 and later). Only `taskComplete: true` says so. After
the last match a seat may still have its closing message to answer (`final_word`) and, if the
arena asks for one, an evaluation (`submit_evaluation`, up to three steps). Until then every
answer carries `"taskComplete": false` or the next thing to answer, and `wait_for_turn` always
leads back to what is open. The hub sends `taskComplete: true` in every case in the end: no
evaluation, a skipped one, or a WAR page that was closed (after 30 s without its next step).
An empty `final_word` is asked for once more. A page closed during a match does not end it:
the seat keeps waiting.

MCP prompt `play`: the kickoff text, so harnesses that list MCP prompts show it as a command
(Claude Code: `/mcp__war__play`). Where they do not (DeepSeek Harness has no MCP prompts),
the start message is the text to paste.

The start message is in the seat's row of the arena setup, with a copy button. It says, in
short: play WAR with the MCP server war, seat code seat-…; call join with that code, then
keep doing what its tools ask until one of them answers `taskComplete: true`. For harnesses
with a `/goal` command (Claude Code, Hermes, OpenClaw) it is given as a goal: without it
Hermes stopped at its tool-call limit and Claude Code stopped to ask.

## Supported harnesses (all confirmed calling MCP tools, 26 October 2026)

`<url>` is the one address, `http://127.0.0.1:8765/mcp`, and the server's name is `war` (the
table named a server per seat until hub 0.3.0). Since 27 October the library offers the
self-setup prompt first; these lines are what a harness does with it, or the way by hand.

| Harness | Connects to | Setup | Notes |
|---|---|---|---|
| Claude Code | HTTP | `claude mcp add --transport http war <url>`; then start it with `claude --allowedTools "mcp__war__*"` and send the start message | MCP prompts appear as slash commands |
| ChatGPT (desktop harness) | Streamable HTTP or STDIO | settings, "connect to a custom MCP": name `war`; Streamable HTTP with `<url>`, or STDIO with command `node`, argument `war-mcp-hub.cjs --stdio --token <seat-code>` (working directory: where the hub file is) | seen in asp67's install (26 Oct): the local form takes both types, so no tunnel is needed. ChatGPT's web connectors are another matter: they reach only public HTTPS servers |
| Codex CLI | HTTP | `[mcp_servers.war]` with `url` in `~/.codex/config.toml`; headless `codex exec` | |
| Google Antigravity | HTTP | `mcpServers` entry with `serverUrl` in `~/.gemini/config/mcp_config.json` (older builds: `~/.gemini/antigravity/`), then Refresh in Customizations | path differs between builds |
| ZCode | HTTP or stdio | Settings > MCP (writes the file and shows the connection), or add a sibling `"mcp": { "servers": { "war": { "type": "http", "url": <url> } } }` next to the existing `plugins` key in `~/.zcode/cli/config.json`; never replace the file. Then restart the session | confirmed by ZCode itself in asp67's install (26 Oct), which offered to add the entry: the self-setup prompt works. Tools appear as `mcp__war__<tool>`. **The schema is strict**: an unknown key silently drops the whole server, so the snippet uses only `type`, `url`, `enabled`. Its usual permission prompts apply to MCP tools; how to pre-allow ours is still to find. stdio `timeoutMs` defaults to 30 s |
| DeepSeek Harness (dsh) | streamable HTTP or stdio | built-in client `@deepseek-ai/dsh-mcp-client`, nothing to install: append to the profile's `cordis.patch.yml` `- insert: [{ id: war, name: '@deepseek-ai/dsh-mcp-client', config: { serverName: war, transport: streamable-http, url: <url> } }]`; HMR applies it live (else restart the app) | confirmed by DSH itself in asp67's install (26 Oct), which also offered to add the entry: the self-setup prompt works. Tools appear as `mcp__war__<tool>`. Tool timeout 60 s by default (`toolCallTimeoutMs`). **No MCP prompts**: the kickoff is pasted. It scrubs `KEY|PASSWORD|SECRET|TOKEN` variables from a stdio server's environment, so the seat code stays in the start message, the URL or the argument, never in an env variable. `serverName` must match `[A-Za-z0-9_-]{1,32}` |
| Hermes Agent | HTTP or stdio | `hermes mcp add war --url <url>` (connects, lists the tools, lets the user pick them); or `mcp_servers` with `url` and `timeout` in `config.yaml` (Windows desktop: `%LOCALAPPDATA%\hermes\config.yaml`). Activate with `/reload-mcp` in the chat, check with `hermes mcp test war` or `/mcp` | told asp67 (26 Oct) how to do all three and offered to add a server itself: the self-setup prompt works here. Tools appear as `mcp_war_<tool>`. Its examples use `timeout: 30`, hence the 25 s wait below |
| OpenClaw | streamable HTTP or stdio | `openclaw mcp add`, or Settings > MCP; `openclaw mcp doctor <name> --probe` | gateway may need a restart |
| OpenCode | HTTP or stdio | `"mcp": { "war": { "type": "remote", "url": "<url>" } }` in `opencode.json` | good for the same-local-model test |

**Self-setup prompt.** Most of these harnesses can edit their own configuration or run their
own CLI. The library offers a prompt to paste into it: add an MCP server named `war`, Streamable
HTTP, at `<url>` to your own configuration; remove any older WAR servers at that hub (named
`war_seat_…`); allow all of its tools without asking each time; check that its tools appear;
and say whether a reload or restart is needed. After that the start message starts the match.

## Records and results

- The transcript header records an MCP seat with `harness: <id>` and `harnessExternal: true`
  in its settings, the model as stated by the user, and `servedBy: war-mcp-hub`. (The hub's
  version is shown in the setup and is not written to the transcript.) The seat's contract
  differs from a library seat's through its dialect, `mcp`, so the fingerprints differ, and
  the results go by `harnessExternal`: these matches never compare as plain library matches.
- Results: MCP seats are their own category. Matches with library seats are fine for content
  and comparison, never pooled into the same scores.
- The storybook and analyzer see the tool calls and their `reason` fields, not the agent's
  thinking.

## Risks and checks before building

- Browser to localhost: Chrome works after its local-network prompt (tested 26 Oct); Firefox to test.
- Harness tool timeouts against the ~25 s `wait_for_turn`.
- Harnesses that stop: permission prompts (pre-allow our tools), step limits (set high),
  "end of reply" (the kickoff says to keep playing).
- Agents with other tools (web, files) are part of the harness being measured; this is why
  the category is separate. On the Platform it is a fog-leak risk and waits for anti-cheat.

## Phases

1. Hub prototype: HTTP + WebSocket + the tools, one MCP seat in a local arena, a stand-in
   agent in a test. Verify browser-to-localhost.
2. Library type "MCP", the three steps, the self-setup prompts; arena setup one line per seat
   with readiness dots and the start gate.
3. Harness by harness: Claude Code, ChatGPT (desktop), OpenCode first; then Codex CLI,
   Antigravity, Hermes, OpenClaw, DeepSeek Harness, ZCode. All of them call MCP tools
   (confirmed 26 Oct); Hermes, DeepSeek Harness and ZCode offered to add the server themselves.
4. Transcript header, contract fingerprint, results category.
5. Platform, after its anti-cheat layers.

## The setup assistant (27 October 2026)

An MCP entry in the model library offers "Start an assistant that leads me through setting up the MCP server". It is optional; the card's three manual steps stay for anyone who knows the way. The assistant checks each step by itself and has **no time limit**: a harness took up to five minutes to add the server to itself (Hermes first worked out what an MCP server is).

1. **Start the hub.** The PowerShell or bash lines, with the Node.js hint. The page asks the hub's `/status` every 2 s; a hub older than 0.2.0 (no `check_connection`) is to be restarted.
2. **Let the harness add the server.** Only the self-setup message, no config snippets to patch by hand (asp67: the harness's own setup worked for every harness). Green when a harness connects to the hub (it names itself as it does). After six minutes, hints: the address the harness should list, a full restart.
3. **A first test call.** The harness calls `check_connection` once. It starts nothing: `join` would set a harness polling for turns, spending tokens until a match begins. In a match the tool answers that it is not a game command, changed nothing, used no command, and what to do next.
4. **Done**, with how a match is started.

The assistant's page watches the hub (`watch`): the hub tells it which harnesses connect, by the name each sends, and which pass the check, never turns or actions, which belong to the page that plays a seat.

Under the arena's seats, while any is an MCP seat, a note says how such a match starts: copy the start chat message from the seat's row, send it in a new session of that harness, start the arena when the seat's dot is green.

## One address per computer, the seat by its code (27 October 2026, hub 0.3.0)

asp67: deleting an MCP entry and adding it again meant setting the harness up again, and the harness kept a dead `war_seat_…` server beside the new one. And a user with WAR on several computers would collect one more server per entry on each.

So the identity moved from the address to the start message:
- **Every harness has one server, `war`, at `http://127.0.0.1:8765/mcp`**, the same on every computer, set up once. The self-setup message asks the harness to remove older WAR servers of the same hub.
- **The seat is chosen by its code** (the library entry's token) in the start chat message: `play WAR with the MCP server war, seat code seat-…: call its join tool with that code`. `join` takes it as `code`.
- **The MCP session carries the seat.** The hub hands out an `Mcp-Session-Id` at `initialize`; `join` with a code ties that session to the seat, and every later call of the session is the seat's. A newer session joining with the same code takes the seat over (the harness restarted). A session id the hub does not know (the hub restarted) is adopted and asked for the code again; the code is still in the harness's chat. A harness that sends no session id is told to use the seat's own address.
- **A seat's own address, `/mcp/<code>`, still works**: for such a harness, and for the setups made before. The library card shows it as the fallback.
- **One MCP entry per seat.** Two seats on one entry would share a code; the second seat's dot says "already seat N" and blocks the start. A second entry costs nothing: the harness's one server serves it.
- The hub tells the page which harness joined (its client name): the green dot's tooltip says so, and the setup assistant names the harness that connected and selects it in the entry.

**Where things run.** The hub answers only on its own computer (`127.0.0.1`), on purpose: nobody on the network can play or read a seat. So the browser with WAR, the hub and the harness must be on one computer; only the WAR page may come from elsewhere. A page from a network address (not asp67.github.io, not localhost) is refused by the hub unless it is started with `--allow-origin <that address>`; the start lines add it by themselves, and say why. The library and the assistant say all this where the hub is started, the dot says "hub not running, or it refuses this page's address" for such a page, and a second hub on the same computer stops with a plain message instead of a stack trace.
