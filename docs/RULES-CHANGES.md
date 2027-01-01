# Rules changes

A rules change alters what happens in a match: who wins a fight, how fast an economy grows, or what a model is told. Results from before and after such a change are not comparable. The contract fingerprint recorded in every transcript already separates them, because it hashes the simulation sources and the harness. This page says what changed, and why.

Most entries come from the determinism work: making a match replay exactly from its seed and its commands. Each step changes rules on purpose, and the golden traces in `tests/sim/` are re-recorded with it.

Newest first. The build is the `?v=` number on `js/game.js` in `index.html`.

## Build 1594: a rule-based seat without a Town Center founds a new one or fights with what it has (1 January 2027)

**Easy, Normal and Hard change, and only while they have no Town Center. Classic, the prompt and everything a model is sent are unchanged.** The simulation half of the fingerprint moves, so season results start anew.

Seen by asp67 in two matches of the day. A Normal seat stood for over an hour with 6 workers, 2 soldiers, 4480 food, 415 wood, 100 stone and 20 gold. In the second match a Hard seat stood with 20 workers, 6380 food, 2010 wood and 10 stone, and a Normal one could have paid for a new Town Center and never built it.

- **Why they stood still:** a Town Center costs 100 of everything, and without one nothing is delivered, so what was missing never came. Easy and Normal built nothing at all without a Town Center to build around, not even the Town Center, and trained no soldier with fewer than nine to fourteen workers. Hard founded a new one if it could pay, and otherwise held its price back for good. And every army waited for a size it could no longer reach.
- **A new Town Center comes first** if it can be paid and a worker is left: where the last one stood, or beside the nearest known node out of reach of the enemies the seat sees and the enemy buildings it knows. While no place is safe, its price stays in the store.
- **If it cannot be paid, the whole store becomes soldiers:** a building that trains them, houses to hold them, and everyone who can be paid. A full store raises a second and a third barracks, because a building trains one soldier at a time. The first seat above gets nine more soldiers that way, the second about sixty.
- **When no more can come, the army marches as it is** and does not turn back. Waiting wins nothing then.
- **The same limits as ever:** three commands a turn, the prices, sight and gates of everybody, and Easy's three soldiers at most.
- **Measured:** 96 matches of four seats, two with this brain and two with that of build 1593, at the same level and style. With a minute between turns, Normal lost its last Town Center 24 times on each side: the new brain founded another one 6 times and still won 5 of those matches, the old one neither ever. Seats without a Town Center stood still with a full store for 197 minutes in all before, and for none now. It is a way out of a standstill and no general gain in strength: the new brain won 50 of the 96. In real time a fallen Normal seat is still out after two minutes in the median, because the enemy is already there. Hard lost its last Town Center only twice on each side, so for Hard the evidence is the tests and the store of the match above.
- **Tests:** `tests/bot-without-town.test.cjs`.

## Build 1593: Hard founds a second Town Center early when turns are rare (1 January 2027)

**Only the level Hard changes, and only in turn-based matches with long rounds. Real time, the other levels, the prompt and everything a model is sent are unchanged.** The simulation half of the fingerprint moves together with build 1592.

- **Why:** a building trains one unit at a time and nothing waits in line. With a minute or more between turns, a seat with one Town Center therefore gets one worker a turn at most, whatever it can pay. Hard founded its second one only from the fourteenth worker on, and then lacked the gold: it starts with 50 of the 100, and its three commands were used up before it ever looked for a gold mine. In 12 matches it came once, at minute 36.
- **Now, with so few turns that not all its workers could be kept busy:** from the fourth worker on, one of them looks for gold, and that comes before buying. Its ways are as long as what a worker walks between two turns, and they start where gold and stone usually lie. From the sixth worker on, Hard saves for the second Town Center and founds it beside the gold.
- **Tried and left out:** the second one at home (won 14 of 48 against the one beside the gold), thirty workers instead of twenty (19 of 48), a second or third barracks earlier (24 of 48 each).
- **Measured:** new Hard against the Hard of build 1592, 72 matches each: 56 won with a minute between turns, 57 with 90 seconds, 40 with two minutes, which is no certain gain. Six real-time matches played again came out the same to the last number. More in `docs/ANCHORS.md`.
- **Tests:** `tests/bot-hand.test.cjs`.

## Build 1592: levels for the rule-based AI, and a model's three commands a turn (1 January 2027)

**The simulation half of the fingerprint moves, so season results start anew. The prompt and everything a model is sent are unchanged, and so is the rule-based AI as it was: it is the level called Classic.**

Levels by Erasmo Gusmão (pull request 8), the limit on commands by asp67.

- **Four levels for a rule-based seat**, beside its style: Easy, Normal, Hard and Classic. A new seat is offered Normal. A recording without a level was played at Classic, and so are the campaign and the seat of a model that was given up.
- **Three commands a turn for Easy, Normal and Hard**, counted as a model's are. The rule-based AI gave 17 to 30 commands per minute of game time, models one to three, and so it had 30 to 50 people while they were at their tenth command.
- **Turn-based:** one turn per round, at its close, in the same rotating order as the models. Classic goes by its own clock.
- **Real time:** one turn every two seconds at the normal speed instead of every second. Models answer in 3 to 180 seconds, so no fixed pace could be fair to all of them; real time is what the player chose.
- **Hard spends three commands differently from thirty:** it keeps as many workers as three commands a turn can spend for (all of them in real time, twenty with a minute between rounds), and when its store holds the next age and more, it raises soldiers first. If the best soldier cannot be paid, it trains a plainer one. Searching for the last enemies, it goes by where most of the army stands; the average of all soldiers never arrived while recruits set out from home.
- **Easy keeps to its rules:** its limit of soldiers counts those in training, and the first blow ends its peace even if it kills. Before, a first blow that killed left no trace.
- **The quick match** is played against Easy.
- **Names:** the live board, the results and the analyzer say style and level, "Rule-based · Turtle · Easy".
- **In the file:** each player's `profile` and `level` in the header (a replay seated every rule-based seat as Standard before), and two new inputs: `rounds` when rounds begin or end for these seats, `bot` for each of their turns. A match with them re-simulates like any other.
- **Measured:** `docs/ANCHORS.md`.
- **Tests:** `tests/bot-hand.test.cjs`, `tests/bot-levels.test.cjs`, `tests/sim/levels.test.cjs`.

## Build 1591: the replay shows priests and trebuchets at work (1 January 2027)

**No rule or prompt changed, and nothing a model is sent.** Neither half of the fingerprint moves. Only the replay's picture changes; a live match always showed this.

- **What was wrong:** the picture moves a priest's hand and a trebuchet's arm by timers of the rules (the healing, the throw, the target it aims at). The replay did not hand them over, so priests stood still while they healed, trebuchets never threw, and their stones flew on a time of their own. Everything drawn by the rules' clock stood still besides, because the page's own game does during a replay.
- **Now** the replay sends the timers, and its own clock drives the picture.
- **For older matches:** their replays show it too, as the worker adds the timers and not the recorded rules. No recording has to be made again.
- **Tests:** `tests/resim-worker.test.cjs`, `tests/resim-presentation.test.cjs`.

## Build 1590: a model's final word can go with it into the next match (1 January 2027)

**Off by default, and then nothing is different. Switched on, a model behind an API reads its own closing words in its next match: results with it are kept apart from results without it.** The harness half of the fingerprint moves; the simulation half, which season results go by, does not.

- **Why:** a seat in a harness keeps its session over a whole series and can learn from one match to the next. For a model behind an API every match is a new conversation, in which it knows nothing of the one before.
- **The switch** is in the arena setup, with the series (from two matches on): "Final word goes into the next match". It is settled with the first match and holds for the whole series.
- **What crosses over** is the closing statement and nothing else, word for word, up to 6,000 characters: no thinking, no orders, never a rival's words. It stands at the end of the system prompt, with the seat and the result it was written from, and stays the same all match long, so it is cached. Only the newest word goes on; an empty one leaves the one before it in place.
- **The model is told before it writes**, that a match follows, on the same map or another one, and that these words are all that will reach it there. Otherwise it would write for the audience and could not know.
- **Harness seats** are left alone. Their own session goes on.
- **In the file:** `finalWordCarry` in the header, the words themselves with each player (`carriedWord`), and `carriedOver` at the closing statement. The analyzer shows it among the conditions.
- **Tests:** `tests/final-word-carry.test.cjs`.

## Build 1589: Claude's real context (1 January 2027)

**No rule or prompt changed. A Claude seat with a large context set in the library now remembers more of its match.** The harness half of the fingerprint moves; the simulation half, which season results go by, does not.

- **What was wrong:** WAR took every Claude for a model with 200,000 tokens of context, and that ceiling is stronger than the budget in the library. With 262,144 set for three seats, Claude Opus 5.6 lost the older half of its match twice, and GPT-6.3 Astra and Gemini 4 Neon kept all of theirs.
- **Now** Claude counts a million from 4.6 on, and 200,000 up to 4.5. Anthropic's own model list is asked first. Cards that were stored with the old figure correct themselves when they load.
- **For older matches:** a Claude seat over the API with more than 200,000 set played with less memory than its rivals once its match grew long. In the three-way matches of 31 December 2026 that was after about 32 to 35 minutes, and in two of them once more later. A shorter match, or a smaller budget, is not affected.
- **Tests:** `tests/claude-api.test.cjs`.

## Build 1588: OpenAI's cache is marked by hand (31 December 2026)

**No rule or prompt changed. The model reads the same text as before; only the bill changes.** The harness half of the fingerprint moves; the simulation half, which season results go by, does not.

- **What was wrong:** OpenAI caches by itself up to the end of the newest message. In WAR that is the current state, which is a short recap one turn later, so nothing after the tools was ever read from the cache. In a match of 31 December GPT-6.3 Astra sent 5.45 million tokens in 125 turns and had 0.31 million of them from the cache: about $52, where about $12 would have done.
- **Now** the results of every turn carry a mark, as OpenAI's guide does for agents, and everything up to the last one is read from the cache.
- **Models from before GPT-5.6** do not know the marks. They are asked again without them.
- **Tests:** `tests/openai-responses.test.cjs`.

## Build 1587: Gemini's thinking counts as output (31 December 2026)

**No rule or prompt changed, and nothing a model is sent.** The harness half of the fingerprint moves; the simulation half, which season results go by, does not.

- **What was wrong:** Google reports the thinking tokens beside those of the answer, every other provider within them. WAR read only the answer, so a Gemini seat behind Google's own API looked thriftier than it was, the more the harder it thought.
- **Now** both are counted, as for everybody else.
- **For older matches:** the output tokens of such a seat are too low. Where the transcript carries Google's own numbers (`usageRaw`), the missing part is its `thoughtsTokenCount`. Seats played in a harness or over OpenRouter are not affected.
- **Tests:** `tests/claude-api.test.cjs`.

## Build 1586: OpenAI's own API is spoken to in its newer protocol (31 December 2026)

**What a seat behind `api.openai.com` is sent changed its form, not its content: the same system prompt, the same state, the same tools. The rules and the prompt (`agents-rule-v120`) are the same.** The harness half of the fingerprint moves; the simulation half, which season results go by, does not.

- **What was wrong:** on Chat Completions, OpenAI refuses GPT-6.3 Astra the tools together with a thinking level. A match answers a refused setting by leaving it out. A seat set to high would have played without a level, with only a note about it in the transcript.
- **Now** such a seat goes to `/v1/responses`, where it gets both. The address decides, not the model. Every other endpoint, OpenRouter and Azure included, gets the request it always got.
- **The same terms as for the other seats:** a model does not see its earlier thinking again, only its orders and what came of them. OpenAI is told not to rewrite the tools into its strict form, and not to store the exchange.
- **A readable summary of the thinking** goes into the transcript, as for Claude. OpenAI gives it only to verified organizations. Where it refuses, the seat plays on without the summary, at the same level.
- **The thinking menu** offers GPT-6 Astra what it takes: low, medium, high, xhigh and max.
- **"Check tool calls" no longer stops at a name.** Some endpoints call the reply cap `max_completion_tokens` and refuse `max_tokens`. A match learned that on its first turn, the check did not, and the arena waits for its green dot. A refused thinking level is still an error there: a green check would hide that the seat plays without it.
- **For older matches:** a transcript of a seat at OpenAI's own API shows in its `adaptations` whether the level was dropped.
- **Tests:** `tests/openai-responses.test.cjs`, `tests/check-tool-calls.test.cjs`.

## Build 1585: a seat may keep its plans between two matches (31 December 2026)

**What a harness seat is told between two matches of a series changed. The rules and the system prompt (`agents-rule-v120`) did not, and the rules fingerprint is the same.** It does not cover this text, so the build number in the transcript is what separates the series before and after.

- **What was wrong:** when a match of a series ends, `final_word` asks the seat what worked, what beat it and what it will adjust. The next match then opened with "Disregard all units, buildings, coordinates, enemy IDs, and plans from the previous match." A seat was asked for its lesson and told to drop it.
- **Now** it reads "Units, buildings, coordinates and enemy IDs from the previous match are no longer valid." It says what is gone, and neither tells a seat to forget its plans nor to learn from them.
- **Who it concerns:** seats a harness plays, from the second match of a series on, since build 1236. A model behind an API never read it: each of its matches is a new conversation.
- **For older series:** a harness seat that repeated a mistake in builds 1236 to 1584 had been told to disregard its plans. Those series do not show whether it learns from a match.
- **Tests:** `tests/eval-v41-series.test.cjs`.

## Build 1584: a first match without getting stuck (31 December 2026)

**No rule or prompt changed, and the rules fingerprint is the same.** WAR was downloaded and set up the way a newcomer does it, from an empty browser to the results page, and every place where that got stuck was noted and mended.

- **The start button was grey and led nowhere.** While a seat has no model, or no key, the bar beside it now has a button "Set up Slot 1" that opens that seat's entry, and for an empty one the list of services to choose from. The red dot of the seat does the same.
- **The first model added takes the empty seat.** The empty entry of a first start stayed in seat 1, and the new model sat beside it in the library.
- **The messages name what is missing.** OpenRouter without a key was shown as connected, because it lists its models to anybody. Ollama that is not running, Ollama without a model and a key not entered yet each say so now.
- **A check counts for the connection it ran against.** After a new key, or a server started since, the seat kept its old verdict until somebody asked again.
- **A model plays under its own name.** One added from the list of services was called "Ollama" or "OpenRouter" in the match, two of them alike. A name somebody typed in stays.
- **The built-in opponent has a name** on the results page, in the comparison and in the analyzer. The headline of a first match read "Winner · ki". Recordings are as before.
- **README and tutorial:** a way without git, a shorter download, the buttons as they are called today, and a starter model that exists.
- **Tests:** `tests/first-setup.test.cjs`.

## Build 1583: a seat is out once its way to a fighting unit is blocked (31 December 2026)

**Rules change (elimination); the rules fingerprint moves, so season results start anew. The prompt stays `agents-rule-v120`.** asp67, about a seat with one worker, nothing standing and 32 food that stayed in the match: "As long as a seat can legally obtain a fighting unit it is still in, as soon as the route to a fighting unit is blocked and no more fighting units are on the map, the seat is out." The system prompt has told the seats exactly that since build 1447; the game did not do it.

- **What was wrong:** the check was a list of cases, and each asked for one price instead of the whole way. A worker with the price of a house (30 food, 20 wood) kept a seat in that could never pay for barracks after it. The price of barracks, an archery range or a stable did so too if the seat had never researched them and had no Town Center left to do it in. A priest in training counted as an army on its way.
- **It also put seats out too early:** with barracks standing and the exact price of a house and a hoplite, a seat was out the moment it had paid for the house. The research of a building already paid for, an age under way, the next age itself and what demolishing returns were not counted at all.
- **Now the whole way is searched** (`wayToFighter`): everything the seat may still do, in any order, each step paid from what the steps before it left. Research, the next age (it needs no building), buildings, a worker, demolishing, and at the end the unit. It is in if one such way ends with a unit that can fight, and out if none does.
  - With a Town Center and a worker it can gather, so only what is used up on the whole map limits it. A farm grows food.
  - A site counts as its building while there is a worker to finish it.
  - One population slot is room: a full population can be thinned out with `delete_unit`. No slot at all, without a house or a Town Center, is a block.
  - What demolishing returns (build 1440) counts for the seats that have the order: the models'. The last Town Center cannot be demolished.
- **As before:** a trebuchet, a priest, a worker, a tower or a Wonder alone keeps nobody in; an engineer does. One rule decides everywhere: arena, series, campaign, benchmark, replay.
- **Checked against the game itself:** 3,752 random cornered seats. On 890 of those with a way, that way was walked with real orders, and each ended with a soldier. 2,611 without one were played on with random legal orders, and none came by a soldier.
- **Checked against the record:** 119,000 turns of 554 matches. 12 seats had been held in by the old check, from 20 seconds to 22 minutes. None of them, and no other seat the new check calls out, had a fighting unit again. Replayed from its recording, asp67's match of that night ends at 10:03 instead of 17:47, and is identical up to there.
- **The closing message** of an eliminated seat says "you had no unit that can fight and no way left to get one". It said that nothing it had left could build, which is not the question.
- **Tests:** `tests/elimination-routes.test.cjs`; `tests/elimination.test.cjs` runs on the real civilizations, buildings and units now.

## Build 1582: every model has its own logo in the survey report (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** asp67: "it looks like the report draws and shows only one logo for all participants." In a series of Mistral 5 Flash against Qwen4 both wore Qwen's logo in the survey report (OAAT), and the right ones in the match report.

- **The cause:** a questionnaire names only the model id. Two entries of the library can run under one id (here an older Qwen entry under the id the Mistral seat uses as well), and the report took the first one with a logo. The match report goes by the seat's name too.
- **The survey report goes by name and model now,** taken from the game's own record of the seat, not from what the model wrote about itself. A seat that nobody recorded still goes by its model id.
- **Test:** two entries under one model id with two logos, seats that change places between the rounds, and a model that writes a wrong seat and model into its answer.

## Build 1581: the towers stand tall again (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** asp67: "Did the towers shrink in height?" They had. Drawn after their cards (builds 1547 to 1562), the towers of the Iron Age had lost a quarter of their height (roof 8.9 to 6.7 model units, the mean of the seven peoples), while the barracks beside them had grown by a quarter: a tower stood lower than a barracks. Those of the Stone Age had lost 12 %, those of the Bronze Age 7 %.

- **Every tower is larger, in all directions, so that it keeps the shape of its card:** the Iron Age by 30 %, the Stone Age by 14 %, the Bronze Age by 4 to 7 %. The Neolithic towers and the Maya's of the Bronze Age had lost nothing and stay as they were. The mean roof is at 6.3, 5.7, 7.4 and 8.7 now; before the cards it was at 6.3, 5.7, 7.4 and 8.9.
- **Melee is as before.** A soldier strikes a tower from 4.8 to 5.0 from its middle; the ring that keeps units off a building ends at 4.5 and does not hold for the building a unit attacks. The widest tower reaches 3.9 at a soldier's height. Checked in the rules with every melee unit of all seven peoples, 696 soldiers from all sides, on open ground and with a house on each of the eight sides of the tower: all of them struck it.
- **A tower's arrows leave through its gallery.** They were drawn from one height for all towers, the middle of the building at 4.6: in the towers of the Bronze and Iron Age that is inside the roof in most cases. Each arrow starts at the edge of the open gallery of its own tower now. Of 2,016 flights tried on the larger towers, 13 touch the building; from the old point it was 1,138.
- **Tests:** a tower of the Iron Age is higher than the barracks of its people by 15 % at least, no tower comes near the ring, a swordsman reaches a tower from every side, and the arrows leave through the gallery.

## Build 1580: a standing camera stands still (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

Two more things went by the subject of a shot and not by the camera, found with the grass of build 1579. asp67: "Fix both."

- A close shot of somebody at work is filmed from where it began, and the camera turns after him. It also went up and down with
  the ground under his feet, by 1.9 units on average over a walk of 40. Now it keeps its height and looks up at him when he
  climbs a hill. It still gives way to somebody who walks right up to it. The analyzer shows such a shot the same way.
- Snow, blown sand and fireflies fell in a square around the subject. Once he had walked away they were dots in the distance and
  the air before the camera was empty. Close to the ground they now fall in the picture itself, up to 60 units out, and as many
  as before. Seen from above, and with the subject close by, nothing changes.
- The sound of what stands before a flat camera is there for one that looks slightly upward, too.

## Build 1579: the grass stays with the camera (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

asp67: "Grass is rendered in relation to the camera focused object and not the camera position. When the object walks away, the
grass in front of the camera starts to vanish." It was so: which patches are drawn, and how high, went by their distance from the
point looked at. A camera that stands still and follows somebody with its eyes lost the grass at its own feet once he was 70 to
150 units away.

- Close to the ground a patch now goes by its distance from the camera. However far the subject walks, the grass before the
  camera stays, on the default graphics and on High.
- As many patches as before at most, so a far hill has less grass while the camera stands in a meadow.
- Seen from above it goes by the point looked at, as it always did, and the picture is the same.

## Build 1578: a quieter light for those who fight (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

Since build 1488 whoever strikes or is struck carries a little light, so that fighters stand out at night and in the red of an alarm. asp67:
"When the units hit something, they illuminate and then slowly lose the glow ... it seems off."

- It is a third as strong: a fighter is 8 % brighter by day (it was 21 %) and 23 to 30 % at night (56 to 70 %).
- It fades in a quarter of a second (it was 1.25), and waits 1.2 seconds for the next blow (it was 2.5).

## Build 1577: nothing hangs in the air on a unit (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

asp67 found a Yamato warrior whose knot of hair stood above his hat, and asked for all units to be checked. The knot had stood
there since build 1542; the new head size of build 1575 has nothing to do with it. All 129 figures, in the clothes of every age,
were measured at three finenesses and in six poses for pieces that touch nothing leading to the body, and both trebuchets at rest.

- Closed for everybody to see: the Yamato knots and their cords, the crests of their helmets (they have a gilt holder now), the
  bow at their workers' brow, the arrows in every quiver seen from playing height (feathers without shafts), the owl and
  the lotus on the priests' staffs, the engineers' beams, the axle of the chariot (two posts carry the cab).
- Shields stood 3 to 5 % of a man's height before the fist. A wooden grip joins them.
- Small gaps at wreaths, plaques, tassels, brow discs, sword blades and pommels are closed too.
- The Persians' new beards (build 1576) showed one brown stripe down the chin at playing height, as the middle of the
  painting had no corner there. They show their curls at every distance now.
- `tests/figure-joints.test.cjs` holds it for every figure.

## Build 1576: small curls for Persian beards (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

asp67 found the Persians' beards flat beside those of Greeks and Vikings, and their pattern too large. The shape was the
same; the painting was one cut from the card, laid from ear to ear: two rows of curls as big as his eyes, all equally bright.

- The beard is put together from single curls of the priest's and the warrior's card now, eleven across and four rows,
  lightest over the chin and darker towards the ears. The sheet holds one half, the other is its mirror image.
- The moustache has strands of its own and is twice as thick. It is no taller, so the bared teeth still show in a fight.
- 108 triangles more for a Persian seen close up, none from afar.

## Build 1575: one head size for everyone (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

asp67 compared an Egyptian and a Greek warrior: the Egyptian's face looked natural, the Greek's huge. Skull and face have
always been the same shape for every unit, but there were three sizes, chosen by what is worn on the head (helmet .782,
headcloth .727, cap or bare .68), so the Greek's face was 7.6 % wider than the Egyptian's.

- Every head is measured from ear to ear now and as wide as the Egyptians': heads under helmets are 7 % smaller than
  before, heads under caps 7 % bigger.
- From nose to nape all heads are a tenth shallower. They were made narrower once and had kept their depth.
- Beards lean forward from the mouth down, so that they lie on the scarf as before and not in it, and in a fight the jaw of
  a man under a helmet reaches farther.
- The tests hold one face width for all units instead of three sizes.

## Build 1574: rope rings and baskets have an inner side (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

Reported by asp67 on the Persians' Town Center of the Neolithic Age: the ring of rope round the smoke hole had no
texture inside and one looked through it to the ground. Only the outer side of a face is drawn, and the ring was made
of outer sides alone.

- The smoke holes of all peoples' round Town Centers have a rope over the rim and down the inner side, and the dark lies at
  the foot of the ring instead of level with its rim.
- The same gap was on every tent of the Stone Age, Town Center and house, where the poles come out, and it is closed there.
- Empty baskets have a woven inside and a floor.
- Two quivers of the Mayas' Bronze Age archery range hung in the air beside the platform and stand on the ground now.
- A new test looks into rings and baskets from four sides and fails on the old shapes. 24 to 78 triangles more for each of
  the 30 designs touched, of 221.

## Build 1573: savanna on the desert map (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Looks only: nobody hides in the tall straw, nobody walks slower in it, and no model is told of it. Every tree stands where it stood and holds the wood it held.

- **The desert was the emptiest of the three maps.** Four or five large areas of it are savanna now, 35 % of the land: dense pale-gold straw about 1.6 times as high as the meadow, with bays and tongues at the edge, a bare spot now and then, and single stalks with an ear above the blades. Larger maps have more areas. The ground where the Town Centers start and the beach stay sand. Buildings, berries, stone and gold keep their clearings, and a trodden path runs through it as through a meadow.
- **The areas say which trees stand where.** Acacias stand in the straw, with a thorn tree now and then; palms and thorns stand on the sand, with a lone acacia now and then. Only the picture knows of kinds of tree. Where the areas lie comes from the map's seed and its starts, so the same map always looks the same.
- **One field a map says where it grows** (`js/engine/savanna.js`). The ground is painted from it and the blades are sown from it. So from far up, and on Low, which draws no grass, the painted straw stands for the blades. Laying it takes 0.11 to 0.18 seconds at the start of a match, and it stays while the match analyzer steps through the same map.
- **What it costs.** On a weak chip a picture full of savanna takes 47.6 ms instead of 23.0 on High from the usual height, and 23.6 instead of 16.1 on Balanced; the summer meadow takes 53 on High. At ground level it is 56.2 instead of 41.0, and 80 in summer. The whole map costs what it did.
- **Grass is drawn from the eye outward** on every map, so that what a near tuft hides need not be coloured. That saves about a twentieth at ground level.
- Steps in the savanna sound like steps in grass.

## Build 1572: bushes with leaves, photographed like the trees (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** What changed is how the bushes look and what they cost.

- **The bushes were the last plants drawn the old way**: smooth lumps with a leaf pattern painted on. There are three now, each modelled from sprays of leaves: the wild bush on open ground, the undergrowth at a tree's foot, and the berry bush. In winter snow lies on their boughs.
- **From afar each is a photograph of itself**, as the trees have been since build 1516, on a small sheet of its own taken at the start of a match. Close up the bush itself is drawn.
- **The berries are always real.** Eight clusters of five hang on a berry bush, and one goes after the other as it is picked. The bush is about a sixth wider than before, its berries are smaller and rounder, and its leaves are lighter than a tree's.
- **All photographs of a sheet are one draw.** They were one for every block of the map, and one more for its shadow. On a weak chip a full map takes 35.5 ms instead of 36.9 on Low and 39.7 instead of 42.4 on High, a town 18.1 instead of 19.6 and 40.5 instead of 42.6. Close up nothing is won: the bushes there have more leaves than before.
- **After a cut to a close picture** the trees and bushes right before the camera are there at once. Every block of the map waited for its turn, one a frame, and the photographs stood there blurred until then.
- A browser without WebGL 2 keeps the old bushes. Nothing else on the map has moved.

## Build 1571: the survey files go by the AutoSave switch (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- With AutoSave off, the two survey files (HTML and JSON) were saved all the same. They now follow the switch; the buttons under the results stay.
- Ending a series early saved no survey files, because they waited for the last round. They are now saved with the answers given up to then. MCP seats are asked after the last round only, so they have none in a series ended early.

## Build 1570: AutoSave keeps the results report (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **AutoSave** wrote the transcript and the survey, but not the results. It now also saves the HTML report behind "Save comparison": one for every match, and one over the whole series when it ends or is ended early. The file names carry the time of the match and the round, so that rematches no longer pile up as "(1)", "(2)".
- **"Save comparison" on the results screen** was meant to hold the full board "Scores & costs" since build 1465, but it never found the game and wrote the small table. It holds the board now. The button and AutoSave write the same file.

## Build 1569: boots and hooves that stand on their spot (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** What changed is how the walk looks.

- **On foot.** At 1x a boot was always down and slid all of the way; running at 2x it slid half of it. A boot now goes back under the body exactly as fast as the ground passes, and is lifted as soon as a leg this short reaches no farther. What is left is 3 to 5 % of the way at the game's usual speeds. At 1x a man takes 4.2 steps a second instead of 3.2 and leaves the ground for a moment between them; at 2x he takes 5.2.
- **On horseback.** The ponies had strides of their own and kept each hoof down for almost twice as long as the leg could follow, so it slid, and the hind legs dragged behind and came forward late. They now take the strides of the old horses, which were made after studies of real ones, scaled to their size: 2.1 strides a second at 1x, 2.8 in a gallop at 2x. The dust rises where the smaller horse's hoof comes down.
- Two tests hold it: a boot that is down does not slide at any speed of the game, and a pony's hocks bend with the old horse's.

## Build 1568: two entries in the seats' questionnaire (30 December 2026)

**No rule, prompt or model-facing text of a match changed, and the rules fingerprint is the same.** The questionnaire is asked after a match; its rated questions and its version stay as they are.

- "Helper artifacts used" had no entry for a script that gives orders. A seat that played more than half its turns with one could only call it a state parser. There is now `order_giving_script`.
- The report filed a seat under "Disengaged Friction" for a heavy load and little engagement, whether it had enjoyed the match or not. It now takes a seat whose tone was negative; the others count as "Balanced / Mixed". Older answers are sorted anew when a report is made.

## Build 1567: a node that ran out, and a hoard that counted as an army (30 December 2026)

**What a model reads changes, and so does the prompt: the version is now `agents-rule-v120`, and the score has a new scale, `v4.4`. Do not pool matches from before and after.** No unit behaves differently: the rules hash stays, so older matches still replay, while the harness hash moves.

- **Sending workers to a node that had just run out** was answered "No known resource node or owned farm matches these coordinates", about a node the state had listed a moment before, and it counted against the seat. That happened 17 times in 111 matches of December. The reply now says what is true, "the wood at (-488, 84) is used up", and when the state still showed something in it, that this does not count. Nobody is sent anywhere else instead. A node a rival emptied out of sight is still not given away: the workers set out, as before.
- **The number of nodes.** The prompt called the difference between `nodes.totalOnMap` and `nodes.discovered` "what is still out there to find". A node a rival empties out of sight stays in `discovered`, so late in a long match that count was the larger one and the difference made no sense. The prompt now says so, and that the difference is the least there is still to find. The numbers themselves are the same.
- **The power score counted a stockpile without end.** 33,089 food were worth as much as 29 soldiers, and on 29 December they put a seat with seven workers and six soldiers second of four. Each resource now counts up to the price of the dearest Wonder: 4,800 food, 4,800 wood, 4,250 stone, 2,650 gold. The live standings, the places in the results, the winner of a match ended by hand or by the round limit, and the Dominance part of the WAR Score all rest on it.
- **Older recordings keep their worth.** They hold the old power score and every seat's stock, so scoring them again takes the hoard off, and an order to a node that had run out is judged by the state recorded beside it. Over 61 matches of December the WAR Score of 39 of 135 seats changes, of 16 by a point or more, of 6 by three or more. Recorded places and power figures stay as they are. `samples/season.json` is scored anew.
- Scoring an older file again no longer takes its seats out of the Season comparison only because the scale has moved on since it was recorded. What is compared is still kept to one scale and one set of conditions.

## Build 1566: a replay shows what is left in every node (30 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- In a replayed match an emptied tree, bush or outcrop vanished, but the ground where it had stood stayed dark, and one half used up was drawn untouched. The stage passed on where the nodes stand and not what is left in them, and the shade, the grass and the stage a tree is felled to are drawn from that. Ten minutes into a match of 29 December, 64 spots of shade lay on bare ground. Live matches were never affected, and neither was anything recorded.
- The analyzer's still board had the same fault the other way round: it hid the nodes nobody had found yet, but shaded the ground under them. It now draws each node with the amount the states up to that moment listed.
- Two researches were described to human players with a percentage that was wrong: Philosophy gives 10 health and Bushido 2 attack, not 10 % and 15 %. Models were always told the right figures. Corrected in all five languages, outside the rules files, so that recorded matches keep replaying.

## Build 1565: the samurai takes his katana in both hands again (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

The samurai of the new figures swung a short sword in one hand like everybody else. He has his long blade
back, a hilt for two hands and the old model's three stances: low before the belly at rest, the blade
upright in a charge, drawn back over the shoulder and down for the blow. The steel of the Yamato blades
is painted anew; cut from the card, it had brown wood along its tip.

## Build 1564: heads that sit on their roofs, windows that glow evenly (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- On the Vikings' roofs the carved heads grow out of the wood: the ridge beam and the scroll of the stable, the eagles of the archery range and the academy, the small dragons of the great hall. The two lower dragons of the temple stand on the corners of its roof and look out over them, as on the card. No ground shows between their shingles any more, nor between the tiles of the other peoples' roofs.
- Lit windows no longer flicker by night. The paper of a window of the Yamato academy lay in the very plane of its wall, and so did other parts on many buildings of all seven peoples. When a building is put together, the smaller of two such faces now moves out by a hair.
- The fire bowl before the Roman temple stands on the step of its card, and the gilt ends under the roof of the Yamato shrine are the ends of rafters.

## Build 1563: the new look costs a weak graphics chip nothing more (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- The finished buildings and the units after their cards are drawn with two short programs of their own, as the land, the sea and the grass have been since build 1520. Nothing in them throws a pixel away, so the graphics card works out only the front one of the many walls and limbs behind each other. The picture is the same.
- Measured on an integrated graphics chip at Low, 24 buildings and 100 units in the picture, time for one frame: 24.9 ms (30.3 before this build, 25.0 with the models of build 1529), and closer in 22.4 ms (34.2 and 28.6).

## Build 1562: the Viking buildings after their cards (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- The Viking buildings follow the building atlas in all four ages: turf and hides first, then halls of logs and planks under shingles, dragon heads on the gables, and the great hall as their wonder. With them all seven peoples stand in the new look, units and buildings alike. The trebuchets keep their models.
- The hearth before the temple burns, and the light in the great hall's doorway comes from inside.

## Build 1561: whole shields, shadows for a flat camera, carved fur (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **Round shields showed a rim cut off at one side.** On the cards a shield stands turned, so its round face is an ellipse there, and it is cut out along that ellipse. The cut was laid round the middle of the *rim*; the painted face lies deeper in the shield, a little to the left and leaning. Each face is measured by itself now (`W.ROUNDS` in `js/engine/figurepeoples.js`), ten of them were off: Greeks, Persians, Vikings, Yamato and Maya.
- **With the camera held flat, shadows ended in a line across the ground.** The shadow map covers a box round the point the camera looks at. Seen from 5 or 6 degrees above the ground, the picture's lower edge shows ground far in front of that box. The box now grows and moves until it holds that ground (`EngineAtmosphere.shadowCamera`); from the usual heights nothing changes.
- The two foxes of the Yamato shrine have carved fur, a curl on the thigh, toes and a grooved tail, and they sit on dressed stone. The serpents of the Maya's pyramid have plates and scales on their heads.
- The boards of the Neolithic watchtowers faced inwards, so the towers looked open.
- `tests/flat-camera-shadow.test.cjs` checks the shadow's box at every pitch, distance and direction.

## Build 1560: the Yamato buildings after their cards (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **The Yamato's 32 buildings are drawn after their cards**, in all four ages: tents and round straw houses, then houses
  on stilts and the first tiles, then swept roofs of grey tiles with gilt ends, paper windows that glow in the evening,
  gates in the seat's colour and the two foxes before the Great Shrine. Rice stands between channels of water.

## Build 1559: the Persian buildings after their cards, and lamps for the buildings that stayed dark (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **The Persians' 32 buildings are drawn after their cards**, in all four ages: tents and straw domes with a woven band,
  then brick with stepped battlements, bands of rosettes, domes in the seat's colour and a griffin over the gate. Fires
  burn in the temple and, taller, in the great bowl on top of the fire temple.
- **Some buildings had no light at night.** The game lights the lamp on the left of a door, and a few buildings have only
  one on the right or in the middle: the Greeks' archery range, Bronze Age barracks and tower, and some of the newer
  peoples'. That one is lit now.

## Build 1558: the Maya buildings after their cards, and sun on the seats of the Colosseum (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **The Maya's 29 buildings are drawn after their cards**, in all four ages (they keep no stable): round houses under
  straw, then step pyramids with a stair between two red runners, sun faces in a ring of leaves, stepped frets in the
  seat's colour and the feathered serpents of El Castillo. Maize grows on their fields and in pots in the yards.
- **The seats of the Colosseum lay in shade where the sun should reach them.** The simpler shape that casts its shadow
  had coarser steps, which stood over the fine ones. A new test looks for this on every building.

## Build 1557: the obelisks are laid in stone (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- The obelisks of the pyramid and the academy, and the pyramid's door posts, each wore one stone drawn out over their
  whole height, which looked like wood. They are laid in courses now.

## Build 1556: the Egyptian buildings after their cards (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **The Egyptians' 32 buildings are drawn after their cards**, in all four ages: tents and thatched halls, then mud
  brick with the first glazed courses, then pylons, columns like bundles of papyrus and the winged sun over the gates.
  The two bowls before the temple burn. In the yards stand date palms, blue and white stalls, sundials and, beside the
  fields, a shaduf to lift the water. The trebuchets keep their models.
- **What is painted on them is the blue of the cards, not the seat's gold.** Gold on golden stone turned the glazed
  bricks olive. It holds for the Egyptians' own colour only, as with their figures' cloth; flags, rugs and badges stay
  gold, and where two seats play Egyptians the second one's buildings wear its own colour.
- A frame with twelve of them costs a little less than one with twelve Greek buildings (2.2 against 2.6 ms on the
  weak graphics chip, setting Low).

## Build 1555: the pieces of the buildings that every people uses (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- What the Greeks' buildings are put together from and other peoples need too (courses of stone, halls, thatch, hay,
  racks, the smooth body of a figure) moved into a file of its own, `js/engine/cardparts.js`. No building looks different.

## Build 1554: what falls stands in the light of the hour (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **A house that sank into the ground, and a soldier who fell, were drawn without the light of the scene.** At dusk and
  by night a white house shone as if it were noon while it came down. It showed on the Low setting, and on the others
  when more than four buildings fell at once. Both take the sun, the shadow and the evening like everything round them.

## Build 1553: the griffins of the Acropolis have faces and feathers (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **The two griffins on the roof of the Acropolis were plain gold.** They have a beak, an eye, feathers down the neck,
  wings of single feathers and rolled-up haunches and paws now, as on the card.
- **The horse in the gable of the Greek stable has its face back.** Half of it had been lost in the cutting. The laurel
  in the gables has real leaves, and the owl of the academy no longer hides its head under the stone.

## Build 1552: the Greek buildings after their cards, fires that burn on the temples (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **The Greeks have their new buildings,** all 32 in all four ages: tents of hides, thatched huts, then tiles over plaster
  and columns, and the Acropolis with its griffins as their Wonder. The key pattern, the gilt sun, the olive jars and the
  banners are painted anew at the size the game shows them; blue takes the colour of the seat.
- **Their yards belong to them too:** olive jars, a stall under a striped awning, round shields on a rail, spears, a
  target, a sundial, an altar, a bench, and lamps of bronze by night.
- **The fires on the temples burn.** The Roman temple had painted flames in the bowl on its roof and in the one before
  its door. Both are the game's own fire now, with smoke and light, and so are the two before the Greek temple's door.
- The other five peoples keep their buildings until theirs are done; the trebuchets keep theirs for good.

## Build 1551: solid horses in the stables, passages behind the arches (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **The horses in the stables are solid.** They were cut out of the card, and one stood in the middle of the dark with
  nothing behind it. They are the riders' own horses now, front, neck and body, in stalls of boards with room for them.
  The Roman stable of the Iron Age has two, the byre of the New Stone Age one.
- **The arches of the colosseum are no longer black by day.** Behind each lies a passage in the shade with a smaller arch
  at its back; by night they glow as before. The wall round the sand had arches painted on it that did not fit its
  shape; it has sixteen real ones now, and the sand reaches under them.
- **Buildings and figures stand in the same light.** The cards are painted for paper, too bright and too hard for the
  land. The figures' painting was softened for that, the buildings' was not. It is now, by the same formula, with a little
  less brightness and colour on top.

## Build 1550: beards without a grin (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **No strip of skin on a beard's upper edge.** The beards are painted from the cards, and on several of them the cut ran
  through the lower lip: a pale crescent from the middle to one side, from afar a crooked grin on a closed mouth. Each
  painting begins below the lip now. Greeks: brown, auburn, umber, black and white; Vikings: blond and grey.

## Build 1549: the first round of repairs on the Roman buildings, and fights that are heard (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.**

- **Fights are heard with a low camera.** How loud a thing is was measured from the ground in the middle of the picture.
  With the camera tilted flat that point lies far behind a fight in the foreground, so not one blow was heard (0 of 160 in
  the test fight, 76 now; the rest falls to the usual limit on sounds at once). In a flat view all the ground before the
  middle of the picture counts as near now. The usual view and steeper ones sound exactly as before.
- **An arm with a tool or a blade hangs** as the free one does, and the wrist alone turns the tip ahead (it was held up before
  the shoulder since build 1546).
- **The colosseum's top row is open** and its arches are the same inside and out; one horse in each stall, not two, and a
  smaller one in the first stable; wattle finer than its posts; doorways closed at the sides; tiles on the porches.
- **What stands in the yards is painted** like the buildings and belongs to its age: baskets and hides first, pots and
  spears later, shields, scrolls and an altar at the end. Rope, wattle, clay tablets, the sundial and scrolls are painted
  anew at the size they are needed (`tools/buildings/paint.py`).
- **Shadows** follow the building: the open rim of the town center's court drew a line of light into its shadow.
- **Explore civilizations** places no building before its age: no stable, archery range or academy in the Stone Age.

## Build 1548: the new figures and buildings beside builds 1537 and 1538 (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** The new look (builds 1530 to
1536 and 1539 to 1547) and the repairs of builds 1537 and 1538 are in one game now.

- **After a graphics crash the figures and buildings get their paintings back** too. The files stay in memory for it,
  about a megabyte for each people on the map, so the server is not needed.

## Build 1547: the Roman buildings after their cards (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only:

- **All the Romans' buildings are new, in all four ages** (32 designs, from the hide tent to the colosseum): every tile,
  stone and beam is a solid shape that wears its piece of the building cards' own painting. A building is one draw and one
  more for its window panes, where it had been four or five. The trebuchets keep their models, and so do the other six
  peoples until their own cards are built.
- **They stand on today's plots**, so what is near what, and what a click hits, stays as it was.
- **By night** their windows and lamps are lit as before: lamps from the Bronze Age on, torches before that.
- **When one falls it comes apart along its own tiles, stones and beams**, and leaves a sooty heap in its own colours.

## Build 1546: ears, clean faces, and weapons out of the grass (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only:

- **Swords, axes, clubs and hammers point ahead and a little up**, held at the belt with the forearm bent, as the old
  models held them. They had hung from the hand into the grass.
- **The crossbow is carried as before the new figures:** in the right hand, its nose ahead, the other arm free. To shoot he takes it
  in both hands, as he did.
- **Everybody has ears, at the height of his eyes.** The Egyptians under a headcloth had none, the Vikings under iron had
  theirs hidden in the hair, and all the others at the height of the mouth.
- **No more dark smudges beside faces and beards.** Men who share a painting shared its shadows too: the militia had the shadow
  of the worker's collar on his sleeves. Only a shadow that every wearer of a painting has is painted now, and none round a beard.
- **War horses look out past their face plate.** It had half an eye painted on it and covered half of the real one.
- The Vikings' shoulders no longer come through their furs.

## Build 1545: eyes on the enemy, heads that go with the run (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only:

- **In a fight every face stays on its enemy**, and the head goes with the blow. The heads swayed and looked about without
  end before, archers past their target. On the march a man looks where he goes, at work at his work; only who stands
  about looks to a side now and then.
- **At a run the head goes up and down with the man**, as the old models' heads did, and nods as he lands. It was held
  half still before, like a chicken's. Riders go up and down with their horses more, too.
- **Round shields**: the ring round the boss is even on the Vikings' and the Persians' shields, and the Yamato petals
  stand in the middle. The rings were drawn as the card shows them from the side.
- **No scarf shows through a beard** any more (Persians, the Greek priest and champion), and in a fight the beards of
  riders stay on their faces.

## Build 1544: the parrot's wings sit behind his head (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only: the open wings of
the macaw began half way down his body. They begin right behind the head now, as on a real one seen from above, and the
outer feathers fan out along the front edge.

## Build 1543: the scout's parrot in feathers (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only:

- **The scarlet macaw of the Maya scout is painted feather by feather** and rounded, where he was put together from strips
  of plain colour: a hooked beak, the bare white cheek with its fine lines, wings red, yellow, green and blue, a long tail.
- **He flies like a bird**: every flight feather is a blade of its own, the tips bend up as the wing comes down, and it is
  drawn up half closed, wrist first. On the shoulder his wings lie folded along his back.
- **He costs less**: he is on the sheet of the Maya now and is drawn together with the scout, 3 draws where it was 10.

## Build 1542: all seven peoples after their cards, and archers with elbows (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only:

- **Greeks, Persians, Vikings, Maya and Yamato are drawn after their cards**, like the Romans and Egyptians before them,
  with the clothes of the Stone Age and the Neolithic for their workers and militia. The Maya scout keeps his parrot.
  Trebuchets keep their models.
- **Full beards close and open.** Calm, moustache and beard meet; in a fight the lower beard goes down with the jaw and the
  moustache stays. The beard lies under the cheek guards, and over the scarf without being pushed aside.
- **Arms have an elbow and a round shoulder**, and are a little longer. An archer stretches the bow arm at the height of
  his shoulder and draws to the cheek, the elbow behind the hand. The string no longer runs through his arm.
- **The feet step round with the hip** when he turns to shoot, the foot under the bow first.
- **Quivers lie along the back** on every archer without a cape; they stood off it above the belt.
- **No more see-through spots**: a search looks at every figure of all peoples from all sides, standing and fighting, and is
  now one of the tests.
- **Both eyes look the same way** on the third calm face; the Roman archer's back lost a brown patch.
- **Speed**: 120 men on integrated graphics cost no more than the old models from the usual heights. Only right up close on
  High do they cost more, about 6 ms a frame.

## Build 1541: easier to click, and clothes that fit the age (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures and the mouse only:

- **A click takes what is under it.** It used to be compared with a point on the ground, so the roof, the crown of a
  tree or a man's head missed. Now the shapes on the screen decide, a near miss takes the nearest thing, and what counts
  is where the button went down: a unit that walks on meanwhile is still the one. Of all the visible points of a
  building 88 % select it in the usual view, before it was 46 %. The right button and the match analyzer do the same.
- **Workers and militia dress by the age.** Stone Age: a hide dyed in the seat's colour, fur and a rope for a belt.
  Neolithic: coarse cloth, still no gilding. From the Bronze Age on they are as they were. Romans and Egyptians so far.
- **The colours of the new figures are calmer**, nearer to the buildings and the land they stand on.
- **The faces are painted a tenth smaller** on the same heads.
- **The crossbow is carried low and ready**, its nose forward, no longer upright across the belly.
- **Small repairs**: the second beard on the chests of the Egyptian militia and slingers is gone, the engineer's beam and
  the quivers lie on the back again, and no boot comes through the hem when they run.

## Build 1540: what the second test game showed (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only:

- **Farmhands reap.** The rules have them cut for two seconds before they carry a load off, and the picture showed them
  standing still. That was so with the old models too. Now they bend over the crop with a sickle and an armful of straw.
  All seven peoples do; the sickle is flint, bronze or iron by the age.
- **The heads are smaller and squarer.** They were pears, wider at the jaw than at the brow. Now the sides are straight
  and the chin is flat, and the jaw is 17 % narrower. The bodies are as they were.
- **The lantern is open**: four bars, a candle, and at night the flame stands between them. It used to be one solid piece.
- **Riders lean into canter and gallop again**, and into bends, as they did before the new figures.
- **The clubs are the old ones**: slim, with a spike that changes with the age (flint, bronze, iron). Workers' axes are
  10 % smaller.
- **Nothing is hollow any more**: soles under boots and hooves, hair and a dark lining under the priest's hood, and the
  scouts' legs reach into their boots.

## Build 1539: what the first test game with the new figures showed (29 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only:

- **A worker's blow lands.** He is at his tree for two seconds of the game's time, which is one second at 1x and half a
  second at 2x. The swing ran by the clock on the wall and was cut off with the axe in the air. Now as many whole blows
  as fit into the trip are made: four at half speed, two at 1x, one at 2x. The chips fly when the tool lands. Workers of
  the other peoples swing the same way.
- **At 2x the figures run.** They take the steps of the old models, a trot for workers and a run for soldiers, scaled to
  their short legs: both boots leave the ground and the heel comes up behind. Before, one boot was always down and slid.
  Boots this short cannot cover the whole distance, so a little sliding is left. 1x is as it was.
- **The arms swing with the feet.** At 2x they were up to a fifth of a stride late.
- **Axe and club change with the age again**: a stone on a stick, a knapped flint, copper, iron.
- **The bowstring is on the inner side of the arm** and goes through no arm any more.
- **Arrows are arrows**: shaft, head and feathers, with the nose along the curve. Towers shoot them too, where a grey
  block flew before. Crossbows shoot bolts, slingers stones, axe throwers an axe that tumbles, and priests a small light.
- **Beards begin under the mouth** and lie over the collar.

## Build 1538: a replay starts at the first step, however busy the computer is (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** When the analyzer plays a
match again, the game's own frame loop ran for a moment before the replay took over, and it plays the real time
that has passed. On a very busy computer the world was then a few steps ahead, and the match was called diverged
though it was not. Now only the replay moves that world. Older matches gain by it too.

## Build 1537: the map comes back after a graphics crash, and nothing is asked past the round limit (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Both changes were written
by Erasmo Gusmao (GitHub: ErasmoGusmao), as pull requests 7 and 6. Builds 1530 to 1536 are on a branch of their own.

- **The map comes back when the browser takes the graphics card away**, for example when the driver restarts.
  Before, the match went on but the map stayed blank until the page was reloaded. The painted textures are kept in
  memory for it, 22 MB. Tried on a real card by ending the browser's graphics process in the middle of a match: the
  map was back after about three seconds, and the match never stopped. After a second crash right behind the first,
  Chrome gives no graphics back; then a notice says so and the match goes on.
- **Nothing is sent to a model after the last round.** With two lanes and a slow sign-in, a request that was still
  waiting when the last round closed was sent after the end. Repeats after a rate limit are held back too.
- **"Skip closing statements" also covers a model that is defeated before the limit.** It was still asked for one.
  With the questionnaire on, a harness seat keeps its closing message, because the questions follow it.
- If ending the match should ever fail at the limit, it is tried three times, and then the page says so instead of
  playing on past the limit.

## Build 1536: bigger horses on slimmer legs, and a clean shield rim (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only, for the
Romans and the Egyptians:

- **All five horses are 10 % bigger**, the chariot's too, and their legs are a quarter thinner. Riders keep their size.
- **The Egyptian round shield has one even rim.** It had two: the card's own, painted flat on the disc, and a modelled
  one over it that was twisted on its way round.
- The coats of the heavy cavalry's, the Egyptian scout's and the chariot's horse are clean. The painter had taken part
  of them from the fringe of a saddlecloth and from the gap between two legs.

## Build 1535: all Romans and all Egyptians after their cards (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only. Every unit
that the Romans (13) and the Egyptians (11) can train now has a figure after its character card; the trebuchets keep
their models, and so do the other peoples.

- **New for the Romans:** worker, engineer, priest, scout cavalry and heavy cavalry.
- **New for the Egyptians:** worker, militia, warrior, champion, slinger, crossbowman, elite archer, engineer, priest,
  scout cavalry and the chariot, whose wheels roll as far as it drives.
- **The Egyptians' cloth is teal** when they play in their own colour. That colour is gold, and half of what they wear
  is gold already, so yellow cloth hid the stripes. The badge on chest and back stays yellow. When two players both
  have the Egyptians, the cloth takes the colour of the seat, as with everyone else.
- The figures look the same in every age. The old workers and militia changed their tools with it.

## Build 1534: arms and boots to match the slimmer trunk (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only: arms and
boots of the seven Roman foot soldiers are a quarter thinner than on their cards, as the trunk is a fifth.

## Build 1533: slimmer Romans who do not waddle (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only, for the
seven Roman foot soldiers of build 1530.

- **Their trunks are a fifth narrower**, across and deep, arms and boots an eighth thinner. A trunk is now about as
  wide as the face above it, as on the channel's thumbnails; an archer's was a third wider.
- **They walk without rocking from side to side.** On the march a man leaned 3.6 degrees over each foot, on very
  short legs. It is less than half a degree now, and the trunk twists a third as much.
- The elite archer's quiver hangs on his cape and no longer in the air behind it, and the pilum is carried with its
  point a little outwards, clear of the crest.

## Build 1532: the Romans in the same light and at the same height as everyone else (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only, for the
eight Roman units of build 1530.

- **They no longer look lit by themselves, or cut out of paper.** Beside the other models they were 45 percent
  brighter, with 40 percent more contrast, and the side away from the sun was hardly darker than the other. Now the
  sun falls on them as on anything else, and the hard shadows of the painting are softer.
- **Nothing about them jumps.** A turn of more than 103 degrees used to happen in one picture. On models with a face
  and a back that looked like a card being flipped, so the figures turn round, in about a fifth of a second. A blow
  that ends with the enemy's death swings out, and a face turns grim over an eighth of a second and stays so for a
  second and a half after the fight.
- **The men on foot are 15 percent larger**, so a helmet is as high as any other people's helmet. The equites were
  tall enough already.
- **Militia and archers have smaller heads.** Cap and hair took up a quarter more room than a helmet.
- **The equites have a rider's body**: a slimmer trunk, thinner arms, legs along the pony's flanks.

## Build 1531: smaller heads, arms in step, and a pony with knees (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only, for the
eight Roman units of build 1530.

- **Heads are 15 percent smaller.** At their full size a marching army was all faces.
- **An arm swings with the foot of the other side.** Before, it ran a quarter of a step beside it.
- **The pony has longer legs with knees, hocks and fetlocks**, and it walks, trots, canters and gallops by the same
  footfalls as the other horses. The ground it covers in a second decides which, as before.
- **Three friendly faces instead of one**, and each man keeps his. On the march every head looks around a little.

## Build 1530: Roman soldiers after their character cards (28 December 2026)

**No rule, prompt or model-facing text changed, and the rules fingerprint is the same.** Pictures only, and so far
for eight Roman units: militia, warrior, legionary, champion, archer, crossbowman, elite archer and equites. The
other Roman units and the other peoples keep their models; the trebuchets keep theirs for good.

- **They look like the cards**: a pear on two short boots, no neck, a painted face. It is a friendly one, and a
  grim one only in a charge and in a fight. The badge is larger, and on the cape it sits high.
- **They walk with their feet alone.** At 2x they take under four steps a second where the old legs took seven,
  and the head stays almost level. The equites ride a pony that canters twice a second.
- **A blow lights up a figure's own colour** instead of turning it red: only its cloth takes a tint, and a blue man
  in red cloth would have changed sides. The other models still flash red as a whole.
- All eight share one painting (`units/roman.webp`), made from the cards by `tools/figures/`. The cards are not
  in the repository.

## Build 1529: no archer ship, and a new fingerprint without a new rule (28 December 2026)

**No rule, prompt or model-facing text changed, but the rules fingerprint did**: it is taken from the text of the
rule files, not from what they do. The season page groups matches by it, so matches from this build on stand
apart from earlier ones. Older matches still replay, each with the files it was played with.

- **Yamato's archer ship is gone.** It named no building and no age, and the game has no dock and no water to
  sail: since the first release nobody could train it, and no model was ever told of it. For all seven
  civilizations the units, buildings and training lists are the same but for this entry, and the golden traces
  hold without being recorded again.
- The minimap writes its ground instead of reading it back from the canvas, which Chrome warned about. The
  picture is the same.

## Build 1528: the same order in every chart, and no colour on a near tie (28 December 2026)

**No rule, prompt, score or rank changed.** Only how the results of a match, a series and a season are drawn.

- **Every bar chart keeps the models in one order**, the order of the scoreboard. Before, each chart put its best
  model at the left, so the models changed places from chart to chart. In a series the overall ranking counts, also
  when one difficulty is chosen. A model without a number, such as a harness without tokens, keeps its empty
  column where it stands. The saved comparison and the charts of the survey report follow.
- **"Highest" and "Lowest" in the category table go only to a model that stands clear of the next one**: by at
  least 5 points, and over several matches by more than twice the standard error of the difference from match to
  match. With two models every category had a green and a red value before, even at 97.7 against 96.3.

## Build 1527: Claude's effort levels, and its cache (28 December 2026)

**No rule and no prompt changed.** Only what a library seat sends to Claude, on Anthropic's own protocol. MCP
seats, every other model and other servers on that protocol get the requests they always got.

- **Reasoning effort is a level: low, medium, high, xhigh or max**, for Claude 4.6 and newer (4.6 has no
  xhigh). The menu offered token budgets before, which Claude refuses since 4.7. Without a level a model plays
  on its own default, which the menu now names: medium for Opus 5.6 and Sonnet 5.6. Claude 4.5 and older keep
  their budgets. A budget saved with a newer model is cleared.
- With a level chosen, the transcript shows Claude's thinking as a **summary**. Claude does not give out the
  thinking itself.
- **The part of a prompt that repeats is cached**: the rules, the tools and the history up to the seat's last
  reply. On 16 recorded DeepSeek seats, rebuilt as Claude requests, 78 to 91% of the prompt would be read from
  the cache, at a twentieth of the price for Opus 5.6.
- Cached tokens count as prompt tokens, in the statistics as in the sizing of the history. The split is in
  each turn's `usageRaw`.
- The survey after a match keeps the tool list for Claude and switches the tools off, as its documentation asks.
- **Claude over OpenRouter works on this protocol too** (`https://openrouter.ai/api/v1`, provider Anthropic).
  The browser blocked it before, over two headers OpenRouter does not accept from a page.

## Build 1526: no map seed and no lockstep that nobody set (28 December 2026)

**No rule, prompt or model-facing text changed.** The arena and campaign setup only.

- The buttons **2×2** and **Full 2×2×2** filled an empty seed field with `war-01` and switched on 5 s
  lockstep. They leave both alone now. With an empty field, every series draws new maps; the matches of
  one block still share theirs.
- **A map seed that was typed in lasts until the page is reloaded**, then the field is empty again. It was
  kept with the setup before, and one seed decided the map of 156 recorded matches over three weeks.
- Lockstep that one of the two buttons switched on in an older build is off again after the first load.
  Lockstep set by hand stays.
- **Series played with these buttons from build 1380 to 1525 ran in lockstep unless it was switched off
  by hand.** Those are not comparable with series from this build on; the board shows which is which.

## Build 1525: the saved comparison names the civilizations (27 December 2026)

**No rule, prompt or model-facing text changed.** A saved comparison left the pictures of the civilizations out, so its Civs row and its list of rounds did not say who played what. The names stand there now. Files saved before stay as they are.

## Build 1524: no boxes round the best values (27 December 2026)

**No rule, prompt or model-facing text changed.** Since build 1510 a frame meant for the WAR Score chart was drawn round every leading value: on the series board, the season page, the benchmark table and the live comparison. They are gold again, without a frame.

## Build 1523: the auto camera shows the sky (27 December 2026)

**No rule, prompt or model-facing text changed.** Only where the auto camera stands.

- **The sky is in the calm shots.** The lens shows the horizon only where the camera looks down by less than 10 degrees, and every shot but the close-ups looked down by 14 to 33: in 16 hours of recorded matches none of them had any sky. Scouts, armies on the march, two seats meeting and Wonders are now filmed from 6 degrees, with the subject in the lower third and as large as before. Towns, workers and building sites take turns: from above, then from low down. So do the close-ups.
- **A low sun or moon is looked at**: a calm shot may turn from its compass angle to have it in the picture, on one side of the middle and then on the other. An army or a scout is still filmed along its way.
- **Fights, a building under attack, the comparison of the towns and the overview are as they were.** So is any shot whose subject a tree, a building or a hill would hide from low down, and all of them on Low and in Simple lighting, where no sky is drawn.
- No shot is chosen for its sky: what is shown, when and for how long goes by the same rules as before ([ACTION_CAMERA.md](ACTION_CAMERA.md)).

## Build 1522: a town in a few draws (27 December 2026)

**No rule, prompt or model-facing text changed.** The picture is the same.

- **Finished buildings share their buffers**, as the woods do since build 1521: what is of one material and colour is one draw call for the whole town. The map takes 1,010 instead of 1,668 on Low, a town 240 instead of 413.
- A building that is going up, burning, being hit, lit by its lamps or fading is drawn by itself, as before, and so is a trebuchet. A new one joins the others within a frame or two.
- It helps where the processor is what limits: on a fast graphics card the whole map takes 4.1 instead of 5.6 ms a frame. On an integrated chip the gain is small, about 1 ms in a town on Low ([PERFORMANCE.md](PERFORMANCE.md)).

## Build 1521: woods in a few draws, and no lines on the ground (27 December 2026)

**No rule, prompt or model-facing text changed.**

- **What is drawn alike shares its buffers**: the trunks, bushes, rocks and berries of all blocks of the map are a few draw calls, not one for every material of every block. A town takes 413 instead of 717 on Low.
- **What is not there is not sent to the graphics card**: the logs and stumps of trees nobody has felled, picked berries, rubble. The picture is the same.
- **A trunk is a lighter one from far**, below 12 pixels to a unit of the world: the same course and thickness, a quarter to a half of the triangles. Close up it is drawn in full as before.
- **High: the faint dark lines across level ground are gone.** The shade in corners read the depth exactly between two rows of pixels, and took the ground for a slope wherever the rounding turned over.
- Measured on an integrated graphics chip at 1920x1080, a town: Low 25.0 to 20.9 ms a frame, Balanced 35.7 to 31.8, High 45.0 to 42.4 ([PERFORMANCE.md](PERFORMANCE.md)).

## Build 1520: what is hidden is no longer painted, and a beach of sand (27 December 2026)

**No rule, prompt or model-facing text changed.** Away from the shore the picture is the same.

- **The land and the sea are drawn after what stands on them**, and the land, the open sea and the grass have short programs of their own. The sea used to be painted under the whole island first and covered up again.
- The shade in corners (High only) is smoothed with four reads instead of sixteen. At the edge of the fog a tuft of grass stands or is gone as a whole.
- **The meadow gives out toward the shore tuft by tuft**, in tongues, with a few tufts on the sand; it was cut in a straight line ten units inside the map. The painted edge between grass and sand is ragged to match (`TexGen.beachOf`).
- **The beach has a sheet of its own** (`TexGen.beachSand`): grains, ripples lit by the sun or moon there is, bits of shell, a frayed line of weed above the waves. The inland gravel no longer lies on it. On every quality level; 2.5 ms on the integrated chip when the beach fills the picture, nothing in a town.
- Where a scout stands near the shore the mist is cleared past the map's square as well; it stopped there in a straight line.
- Measured on an integrated graphics chip at 1920x1080, a town: Low 38 to 23 ms a frame, Balanced 54 to 33, High 61 to 43 ([PERFORMANCE.md](PERFORMANCE.md)).

## Build 1519: trees drawn from photographs of themselves (27 December 2026)

**No rule, prompt or model-facing text changed.** The same trees stand in the same places.

- **Each kind of tree is photographed from 64 directions when a land is first drawn**, and a tree on the map is a hull of some 118 triangles that wears the photographs taken from nearest the camera. It was 1,500 to 3,000 triangles. Light, shadows, felling and the model's view work as before.
- **Oak, olive, cypress and spruce are new**, after photographs of real ones: the oak one broad dome of boughs, the cypress a narrow flame, the spruce with its snow lying along the branches. The oak is no wider than before. Young trees are small grown ones, and a kind stands in two shapes instead of four.
- **Trunks and limbs are each one piece** with roots at the foot, in place of cylinders whose joints gaped close up. The ash beside the Viking temple and the palm beside the Egyptian house are of the same make. Only crowns are photographed: trunks, bare trees and palms are drawn as they are at every distance.
- Before a photograph would be stretched the trees themselves are drawn, by how far each patch of wood is from the camera; on Low a little later than on Balanced and High. Without WebGL 2, or with `?photos=0`, every tree is drawn as in build 1515.
- Measured on an integrated graphics chip at 1920x1080 on Low, a frame: summer town 56 to 38 ms, whole map 70 to 52; winter town 43 to 36, whole map 55 to 48; desert about the same.
- (Builds 1516 to 1518 were trials of this and never published.)

## Build 1515: the legionary carries his pilum (26 December 2026)

**No rule, prompt or model-facing text changed.** Same health, attack, reach and pace.

- **The legionary holds a pilum instead of a sword.** He and the Roman warrior wore the same helmet and shield and could hardly be told apart. His own description already said "scutum and pilum".
- He carries it upright, so the point stands above the helmet, and he thrusts with it where he used to swing.

## Build 1514: the Comparison table says what it shows (26 December 2026)

**No rule, prompt or model-facing text changed.** Every score is the same.

- **WAR Score reads "weighted", no longer "mean of 5".** It has always been weighted: Grounding 20 %, Macro & Agency 25 %, Spatial 15 %, Tactical 15 %, Strategy 25 %. A plain average of the five gives another number.
- **"Cost" is now "Latency"** with "output tokens per order" under it. That is what the row shows; there was never a price in it.
- On the results screen the table fills the width again.

## Build 1513: tokens used, split into input and output (26 December 2026)

**No rule, prompt or model-facing text changed.** No number is counted differently.

- **Tokens used** shows both halves of a bar, input dark and output bright, with both numbers under the total: providers charge them at different prices.
- **Idle workers** stand before latency, so the charts on how a model played come first, then those on speed and tokens.

## Build 1512: the scene in the light of its sun and moon (26 December 2026)

**No rule, prompt or model-facing text changed.** The light at noon is the same as before.

- **The light takes the tone of what stands in the sky** (`EngineAtmosphere.TINT`): a low sun's gold, rosier in the morning, and a moon's silver. It changes the colour of the light, not its brightness. Strong at sunrise and sunset in summer and on snow, and by moonlight on snow; gentle in the desert and by moonlight in summer.
- **By moonlight things lose some of their colour, lamps do not.** Fires, lanterns, lit windows and the glow they throw on walls and ground are light of their own and keep their colour.
- **The morning sky no longer jumps.** With the sun 6 to 9 degrees up it went from rose to orange in one step, in every land.

## Build 1511: Brazilian Portuguese (26 December 2026)

**No rule, prompt or model-facing text changed.**

- **The interface speaks Brazilian Portuguese** (`js/i18n-pt.js`). Erasmo Gusmao (GitHub: ErasmoGusmao) proofread the whole text and chose the terms. Models are not told to answer in it: that list still has four languages.
- **Fixes found while proofreading**, in every language: the benchmark page shows how long it has been waiting for an answer again (it printed unfilled placeholders) and its button says "Open" again; the label of a counter-attack on the map names the attacked building in the language of the interface; a series with a single draw says "1 draw"; the tip on the places of the Season table says that it lists the newest twelve.

## Build 1510: models side by side, and a psych report by sector (26 December 2026)

**No rule, prompt or model-facing text changed.** The WAR Score and its scale (v4.3) are the same; old matches keep their scores.

- **Overview.** The results of a match and of a series open on one page: the scoreboard, bar charts of all models side by side, then scores and costs. In a series a bar is the average and its line runs from the lowest to the highest match. The comparison of two models has a tab of its own, Head to head.
- **Measured apart from scored.** Ten plain counts stand first: tool calls per turn, rejected calls, hallucinations, plans written, range used, latency, output and input tokens per turn, tokens used in total, idle workers. WAR's own scores follow in a section of their own. Every header says why its number is useful.
- **Tool calls per turn and idle workers count only while a finished Town Center stands** (`js/eval/ledger.js`, `_measured`). Without one there may be nothing left to order. The idle share inside Macro & Agency is computed as before.
- **Season table.** Each set of conditions has the same charts. An entry kept before this build lacks the new counts until its transcript is added again; the bundled samples have them.
- **OAAT report.** Charts and a compact table on top, then one block per sector with the values and answers beside their evaluation and conclusion across all models. The HTML report no longer names a most positive or most strained model on a tie, and drops the label "Self-Critical", which nearly every seat got.
- Logos from the model library stand beside the names, also in saved files. "Model logos" switches them off.

## Build 1509: an optional round limit (25 December 2026)

**No rule, prompt or model-facing text changed.** A match without a limit is played exactly as before.

- **Max rounds** in the arena setup, turn-based play only, empty by default. After that many rounds the
  match ends as a manual end does: the highest score wins and the transcript is saved. In a series it
  counts for each match.
- It caps the cost of tests and demos. It is **not a benchmark mode**: the models are told of two ways to
  win and not of the limit. The outcome stays `manual`, so the season and the recap leave these matches
  out of the win comparison. The benchmark formats switch the limit off.
- **Skip closing statements** ends a limited match without a last request to any seat, and without the
  seat survey. A harness on the hub is still told that the match is over.
- The transcript records the limit at the start (`match_event`, `roundLimit`) and in its results line
  when the limit ended the match.
- The broadcast board shows the round beside the clock in turn-based play.
- It lives in `js/round-limit.js`, outside the hashed rule and harness files, so the contract
  fingerprint is unchanged.

## Build 1508: leaving a benchmark format gives back your own settings (25 December 2026)

**No rule, prompt or model-facing text changed.** The arena setup only.

- The buttons **2×2** and **Full 2×2×2** switch on turn-based play, 180 s answer time and 5 s lockstep,
  and fill in a map seed. All of that stayed on after going back to a single match or a seat swap, so a
  single match could run in lockstep though nobody had set it. Leaving the format now restores what was
  set before.
- A value picked by hand inside the format stays. **Undo preset** works after a reload too.
- Inside the two formats nothing changed. Lockstep is off by default, as before.

## Build 1507: the logo of a model on its army (25 December 2026)

**No rule, prompt or model-facing text changed.** The picture only.

- A library entry can carry a **logo**, picked from a file. The picture is cut to a circle, shrunk to a
  few kilobytes and kept in this browser with the entry. The game ships no logos.
- It stands on the chest, the cape and the flags of the army that model plays, in place of the seat
  badge, and next to the model's name in the leaderboard, the results, the analyzer and the library.
  The sign over a Town Center shows both. Charts and the minimap keep the badge.
- A model without a logo, the rule-based AI and a human player keep the seat badge everywhere.
- **Model logos** in the preferences and the view options switches them all off, for recordings that
  should show no company's mark.
- A recording finds its logos by the recorded model and name in the viewer's own library. Nothing about
  logos is recorded or told to a model.
- A picture on a unit's back reads the right way round.

## Build 1506: the light on the water keeps its shape at every zoom (25 December 2026)

**No rule, prompt or model-facing text changed.** The picture only.

- A lit wave in the path of light is a flat streak at every zoom, tilt and distance and on every size
  of screen. It looked right only from close by; from farther out the light stood in specks.
- The path is evenly lit along its whole length, without duller bands.
- No sparkles in the soft edge of a close-up, where the lens turned each into a ring of dots.

## Build 1505: the far water shimmers like the near water (25 December 2026)

**No rule, prompt or model-facing text changed.** The picture only.

- Toward the horizon the lit waves in the path of light stood in blocks. They are fine, flat streaks
  now, with dark water between them, as in front.

## Build 1504: the water glows like the light above it (25 December 2026)

**No rule, prompt or model-facing text changed.** The picture only.

- **Sparkles** are a point of a pixel or so now, half as fast again, and a third fewer flash in a
  second. Each is brighter, with a breath of glow round it.
- **Glow.** The path of light carries the same glow the sky has round the sun or the moon, by the same
  formula, and its crests are as bright as the disc.
- Two sizes of wave no longer meet in a hard line where the finer one ends.

## Build 1503: shine and sparkle on the water (25 December 2026)

**No rule, prompt or model-facing text changed.** The picture only.

- **Shine.** In the path of light below the sun or the moon a wave is no longer one flat colour: deep
  at its foot, in the light's own colour above, and white where it mirrors the middle of the disc.
  Finer ripples break up the large patches.
- **Sparkle.** Here and there a wave throws the whole disc at the eye for the blink of one. The
  sparkles stay within the path, get fewer as the disc sinks, and go out with it. A viewer who asked
  the system for less motion sees none.
- The moon's path stays silver. Width, gathering and fading of both paths are as before.
- The light no longer lies on wet sand.

## Build 1502: arms with elbows, and riders who lean (25 December 2026)

**No rule, prompt or model-facing text changed.** The picture only. The time between two blows, the
range and the damage are as before.

- **Elbows.** Everyone bends the arm now: at work, in a fight, on the march and on horseback. The
  elbow works in one plane, and the shoulder turns out as little as it can, close to the body, where
  a blow has its force.
- **Work** is done with one hand: up beside the head, and down with the trunk behind it.
- **Blows** start beside the head, not behind it, and come from the hips. A spear is drawn back along
  the ribs and driven home.
- **The bow** is drawn by the elbow going back in line with the arrow while the trunk turns side on.
- **Shields** are held by the middle, behind the boss.
- **Riders** lean in at a canter and lie low over the neck at a gallop, the head up. The seat has the
  girth of the trunk. A spear no longer goes through the rider's leg, and both reins end in the left
  fist, whatever the horse's neck does.
- The charioteer wears shoulder pads, and the golden clasps of a cape sit on the tunic.
- For the graphics card a joint is three rows of numbers now instead of four, so 26 joints take less
  room than 21 did.

## Build 1501: idle villagers no longer cross the map for a farm (25 December 2026)

**One rule changed. No prompt or model-facing text changed.**

- **The rule.** An idle villager takes over an unmanned farm by itself only within 150 units, the
  distance that already holds for building sites, and only the nearest idle hand goes. There was no
  limit before. In replayed matches villagers walked up to 608 units to a farm nobody had sent them
  to, and some of them died on the way or soon after.
- An order still works at any distance (`assign_workers` with the farm). Whoever builds a farm still
  stays on it. Idle villagers and unmanned farms are in the game state, as before.
- Matches from before and after this build were not played under exactly the same rules.
- **The picture:** the automatic camera no longer sways between a trebuchet and its target. It forgot
  a shooter between two shots, because reloading takes longer than its memory lasted. Now everyone
  who fought in the last seven seconds stays in the picture, and small shifts no longer move it.

## Build 1500: units walk, trot and gallop by the ground they cover (24 December 2026)

**No rule, prompt or model-facing text changed.** The picture only: every unit moves as far and as fast as before.

- **Horses** walk, trot, canter and gallop. The ground covered in a second, as seen, decides, so the
  game speed counts too: beside men on foot at 1x a horse trots, on its own it canters, at 2x it
  gallops. On the attack it gallops at any speed.
- **Men on foot** walk, jog and run by the same measure. They walk with bending knees and ankles now,
  the heel first and the toes last. The run no longer drops the body at every step.
- **Villagers, priests and engineers** jog and never run. A priest jogs along when soldiers of his own
  formation charge. A formation that slows down for its latecomers does not count.
- Under a priest's robe only the toes show. Hips and knees no longer show the cut ends of the legs.
- While the match stands still between two turns, every unit keeps the gait it was in.

## Build 1499: the path of light goes down with the disc (24 December 2026)

**No rule, prompt or model-facing text changed.** The sea only, on Balanced and High.

- While the sun or the moon sinks into the sea, its path of light on the water dims with the part of
  the disc still above it, and from half the disc on it also narrows with what is left on the
  waterline. It is out the moment the last sliver is gone, where it had stayed lit for seconds after.
  Rising, the other way round.

## Build 1498: the light on the water gathers as sun and moon sink (24 December 2026)

**No rule, prompt or model-facing text changed.** The sea only, on Balanced and High.

- High sun or moon: their light lies evenly on the sea. On the way down it gathers below them, from
  about 40 degrees on: first a wide cone hardly brighter than the water around it, then narrower and
  brighter, until near the horizon it is the narrow path of Build 1497. Rising, the other way round.
- The wide faint cone shows toward the horizon only. Seen from above it would be loose specks.

## Build 1497: a path of light on the water (24 December 2026)

**No rule, prompt or model-facing text changed.** The sea only, on Balanced and High.

- The sun and the moon lay on the sea as a glitter across its whole width. They now draw a path of
  light right below them. It goes by which waves lean the right way: under a low body, and near the
  horizon, only the ones straight below it, so the path is as narrow as the disc; it widens toward
  the viewer and as the body climbs, and breaks up into single glints. The water beside it is calm.
- In the evening the sea takes on the colours of the sky.
- When sun or moon stand high, the sea is as it was.

## Build 1496: a smaller moon (23 December 2026)

**No rule, prompt or model-facing text changed.** The sky only.

- The moon and its halo are a fifth smaller, as the sun has been since Build 1495.

## Build 1495: darker nights, a sun that shrinks as it rises, and no jump in the sky (23 December 2026)

**No rule, prompt or model-facing text changed.** Light and sky only.

- **Darker nights.** Build 1488 had made the moon about 60% brighter, on snow half of that. On summer
  and desert land about 20% is left of it. The night in every land is another tenth darker, and the
  fog of war is a third darker at night. The day is unchanged.
- **The sun is a fifth smaller on the horizon** and shrinks as it rises, fastest at first, to the size
  of the moon; it grows again on its way down. The glow at its rim is tighter once it is white, or it
  would have hidden this.
- **No jump after sunset.** 23 seconds after the sun was gone, and again shortly before it rose, the
  clouds changed the side they are lit from in a single frame, which looked as if the sky had turned.
  That side now fades out with the sun and in with the moon, and the evening's red stays in the west.

## Build 1494: the sun keeps its shine down to the horizon (23 December 2026)

**No rule, prompt or model-facing text changed.** The sky only.

- In Build 1493 the glow all but ended about two degrees above the sea, and clouds covered the rest:
  the low sun was a flat disc. The glow now grows weaker and more orange on the way down, but stays
  until the last sliver, comes through the clouds, and the disc is brighter in the middle.

## Build 1493: the sun turns from a red-orange disc into white light (23 December 2026)

**No rule, prompt or model-facing text changed.** The sky only.

- The rising and setting sun had a dark ring: the glow began outside the disc and was brighter than
  its rim. The glow now lies over the disc as well, and the disc never darkens it.
- The sun is red-orange on the horizon, gold about two degrees up and white from four degrees. It
  used to stay yellow with an orange rim well above that. Its glow goes the same way, and white
  light burns through the clouds in front of it.

## Build 1492: the sun sets into the sea from every height (23 December 2026)

**No rule, prompt or model-facing text changed.** The sky only.

- The sun and its glow went out by the sun's height above a level horizon. The sea ends about 2,000
  units out, so from a high camera its edge lies up to five degrees lower, and the sun faded in the
  open sky. The sky now hangs from the edge of the sea the camera sees (`EngineSky.dip`); clouds,
  stars and the moon with it. When the sun sets, and the light on the ground, are as before.
- The moon is a cold silver disc at every height. It used to turn amber near the horizon.

## Build 1491: two signs of the race chart (23 December 2026)

**No rule, prompt or model-facing text changed.** Pictures only.

- A Wonder that fell is the Wonder's own tower, burnt and on fire. The broken column it had said
  nothing about a Wonder, and was hard to read at the size of the chart. It stays the sign of the
  order to raze a building.
- The Neolithic Age is a sickle with flint teeth. The golden wheat before it could not be told from
  the bronze shield of the next age at 18 px.
- In the race chart the first seats' age signs were cut off at the top edge. They stay inside it now,
  and are a quarter larger.

## Build 1490: the arena in one set of signs (23 December 2026)

**No rule, prompt or model-facing text changed.** Pictures and labels only.

- 63 sculpted icons (`js/arena-icons.js`, 194 KB) replace the emoji of the arena: seat cards, broadcast
  board and its buttons, bubbles for orders and plans, decision log, top bar, seat fly-out, results,
  selected unit, notices, line-up, race chart, strategic map, transcript analyzer. They share the
  materials and the light of the four resource icons of build 1481.
- The picture goes by the label's key (`HudIcons.KEY`), not by its emoji: crossed swords stood for the
  Greeks, a trained unit, the army and a new arena alike. Labels in `js/i18n.js` keep their emoji for
  the places that can only show text, such as the lists of a menu.
- The Vikings' sign is a horned helmet. Their helmets had no horns, and the units in the game wear none;
  as a sign it is the one everybody reads at once (asp67).
- `repair_building` has a name in the decision log and a picture in its bubble. The log used to print
  the command's own name and the bubble left it blank.
- The name tag over a Town Center and the flag of an army carry the same pictures.
- Refused orders keep their small text signs, so that a refusal does not outshine the order.

**Tests:** `tests/hud-icons.test.cjs`; tests that build the interface load the real icon files through
`tests/lib/icons.cjs`.

## Build 1489: lamps that stay small from above, and the sculpted icons in the arena (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves.

- **A group of workers at night is a group of lights again** (asp67: "a bright blob of light moving over the map"). From a half-height of 26 up, each lantern's glow had kept its width on the screen while the workers shrank under it, so the glows of a group lay on top of each other and the bloom spread them. The glow now shrinks with the worker up to a half-height of 60. From there it keeps its few pixels and loses strength instead, so that workers can still be found by it. Close by nothing changes.
- **The resource icons of build 1481 are in the arena.** Only the player's own row had them. The leaderboard's cards, the broadcast board, the fly-out, the results and the analyzer's decision row still wrote emoji.

**Tests:** `tests/draw-diet.test.cjs`, `tests/hud-icons.test.cjs`.

## Build 1488: watching a match, from closer, over calmer land, with light in the villages (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves.

Eight proposals were shown side by side; asp67 took six, two of them with changes.

- **The auto camera goes closer** (`js/director.js`). Steering by hand asp67 stands at a half-height of about 28; the auto camera stood at 24 and more for a fight, up to 80 for a town's workers, 62 for a town. Now a fight starts at 14, workers and towns end at 46, the sweep that compares the towns goes from 90 to 64, and a meeting, an army on the march and a building under attack come closer too. The economy shot goes to the largest group of workers instead of the middle of them all, which could be an empty field. A picture narrower than 16:9 steps back, by half at most. The view of the whole island, scouts, close-ups and Wonders are as they were, and so is a recorded camera when a match is played back.
- **From high up the land is calmer.** The light and shade of the hills outweighed the towns. From a half-height of 28 up to 72 they step back by about half of what was tried ("Half"). Nearby nothing changes.
- **Villages glow at night.** Each house throws a pool of light on the ground, drawn on the land's own grid so that no hill cuts it, and more windows are lit. It comes in as the camera rises; close by the night is as it was. **The moon is brighter**, by about 60% (half of that on snow, which would no longer have been night). The hours without a moon are as dark as before.
- **Fighters stand in the light, not in a red patch.** Whoever strikes or is struck carries a little light. The red of an alarm is at full strength only from far away; nearby an eighth of it is left by day and a third at night.
- **Quieter marks.** Order lines are thinner and less than half as bright, at every height. The bar over a field shows only below 30% food. The diamonds over carried goods are unchanged (asp67: they and the order lines are how one reads a model's tactics).
- **Two repairs.** The grass thins out toward the fog; it had ended in a staircase of map squares. Footsteps seen from close by raise fine low dust in place of one pale ball.

Skipped: larger people from high up, and longer winter sunsets. Simple lighting keeps its light, being the comparison it is. Frame time on a Radeon 890M: no measurable difference on High or Low.

**Tests:** `tests/watching.test.cjs`, `tests/grass.test.cjs`, `tests/air-and-mist.test.cjs`, `tests/occlusion.test.cjs`, `tests/fx-particles.test.cjs`.

## Build 1487: the analyzer's auto camera follows the recorded one, and a smaller moon (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves.

- **Playback shows what the match's own auto camera showed** (asp67), for every match watched with the auto camera on since build 1477: the same shots with the same cuts, at the simulation steps they were made at (`js/camera-replay.js`). The analyzer's own director takes over where nothing was recorded, where somebody steered by hand, and while a unit is picked on the map. Older matches play as before.
- Played faster than the match was, a shot stays on screen for two seconds at least and the ones in between are left out. A picture narrower than the recorded one steps back, so that a fight is not cut off at the sides.
- **1x follows the match's own speed.** A match switched from 4x to 2x on the way was played back at one pace throughout, so its second half ran twice as fast as it had been watched. The speed changes are in the recording. With a recorded camera Playback starts at 1x. (The four recordings of 28 October and 7 November named under build 1486 were switched to double speed in their first minute; their header has the speed they were started at.)
- **A window nobody could see is not followed.** While it was hidden nothing was drawn and the shot on screen ran on, once for six and a half minutes. It ends where the picture did, and the analyzer's own camera takes over.
- **The record is finer:** each point of a camera's path names its simulation step, and a close picture is written down four times a second. In files from builds 1477 to 1486 a close-up of a walking unit can be off by about a tenth of the picture's height.
- **The moon is 60% of the sun's size** (asp67), and its halo goes with it. It had kept its size when the sun was halved in build 1484, and was the larger of the two.

**Tests:** `tests/camera-replay.test.cjs`, `tests/camera-log.test.cjs`, `tests/analyzer-view.test.cjs`, `tests/sky.test.cjs`.

## Build 1486: a front page, and an analyzer with one row for the match, one for time and one panel to read (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves.

- **The public page has a front page** (`js/opening.js`): what this is, one button, and five moments of the match of 2 December. The world behind the words is live. A moment is a "take", world data cut from the re-simulated match with every recorded hash checked on the way (`tools/opening-takes.cjs`, `openings/`); the camera's path and the hour of day are chosen, what happens and what is quoted is the record. `?watch=fall` opens one directly. Links with `?match=` open the analyzer as before.
- **The local menu no longer flashes up on the public page.** What a copy of the page is gets decided in the head (`js/host.js`), before anything is drawn. `?demo=1` shows the public page on a private address.
- **The analyzer is decluttered** (asp67: "I still want all the information available, but the interface is a grown mess of iterations"). One row says which match, one row under the map is time, one panel beside it has four parts: Decisions, Events, Charts, Match. Everything the old screen said is still there. Gone are the four fixed layouts: the panel's edge can be dragged, or the panel hidden.
- **One Play button and one clock.** 1x is the pace a match was played at. The menu's "4x" had meant double pace in a match started at normal speed and plain pace in one started at double, and the clock counted the latter as twice as long as it was.
- **The pace is measured, not read from the header.** Four recordings of 28 October and 7 November say normal speed there and ran at double.
- **A link to a moment goes close to it,** and during a long jump the recorded picture of that moment is on the map until the replay gets there.
- **The analyzer's own example is the match of 2 December,** which can be played back.

**Tests:** `tests/opening.test.cjs`, `tests/analyzer-view.test.cjs`, `tests/host-classifier.test.cjs`, `tests/analyzer-housekeeping.test.cjs`, `tests/ui-workspace.test.cjs`, `tests/hostile-input.test.cjs`.

## Build 1485: land remembered is faded, a fog that drifts, no line in the sea (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves. The fog lies where it lay, and with every tree and mine taken away the picture of unscouted land is the same to the last pixel.

- **Land out of sight is drawn in faded colour** (asp67: it "helped with understanding that the state of this area resembles the last remembered state"). For a player build 1484 had put a bright haze there in place of the dark veil; a player now sees what a spectator sees, no veil and a third of the colour. For a spectator it was half of the colour, which was hard to see beside a light fog.
- **The fog is drifting sheets and no longer a surface** (asp67: "like a solid snow cover"). Its relief had a lit side and a far side. It has none now: three sheets one above the other pass at their own pace, and where they are thin the ground shows faintly through.
- **The dark line across the sea is gone** (asp67: "What is this line?"). The open sea lies a little below the island's own water, and the shade in corners of build 1479 took that step for a corner. The open sea is drawn after it now.

**Tests:** `tests/fog-sight.test.cjs`, `tests/air-and-mist.test.cjs`, `tests/lit-windows-corner-shade.test.cjs`.

## Build 1484: a smaller sun, a fog that is fog (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves. The fog lies where it lay and hides what it hid.

- **The sun is half the size** (asp67), and its halo and the last moments of its setting go by the smaller disc.
- **The fog of war is a light to medium grey fog** (asp67: "much more like a fog than a veil"). It was a dark sheet. It billows, with lighter crests and darker hollows, is torn at its edge, and turns a darker grey by night. Land seen once and out of sight lies in a thin haze of the same fog. The ghost light in it is as strong as in build 1483. Low has the same grey without the billows.

**Tests:** `tests/sky.test.cjs`, `tests/air-and-mist.test.cjs`, `tests/fog-sight.test.cjs`.

## Build 1483: the sky without a seam, the ghost light only where nobody has been (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves.

- **The seam in the sky is gone** (asp67). Clouds and stars were laid out by the bearing, which starts again in the north, and there they were cut from the horizon up. They close into a ring now.
- **The ghost light stays on unexplored land** (asp67). It also lay over land seen once and out of sight, at two thirds of its strength. That land has its grey veil and nothing else.
- **The light is half as strong** (asp67).

**Tests:** `tests/sky.test.cjs`, `tests/air-and-mist.test.cjs`.

## Build 1482: a sky, a charge, soft capes, a look for each people (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves. A charge is how the last steps to the enemy look; speed, reach and the moment of the blow are the rules' own, as before.

- **The sun and the moon cross a sky.** Both rise in the east and set in the west, on a straight line that leans 30 degrees from the upright from the horizon on (asp67). The sky burns until just before the last of the sun is gone, the moon comes up some 46 seconds later, and the sea mirrors all of it. The shadows follow the same body. Noon light is what it was. Drawn from Balanced up in the two lit styles, and only when the horizon is in the picture; Low has the new path without a sky, Simple lighting is unchanged.
- **Run and gallop on the attack.** A melee unit that closes in on its enemy breaks into a run with the weapon raised, a horse gallops, the lances come down.
- **Soft capes** that lag, stream and swing through. They cost no extra draw.
- **A shield for each people.** Rome keeps its scutum.
- **The samurai holds his sword with both hands, the jaguar warrior wears the jaguar's head and spots, and an archer has an arrow on the string**, which points where the arrow will fly.

Measured at 1600 × 900: about 1 ms more a frame while the horizon is in view, and 1.5 ms more than build 1478 with 120 soldiers charging at once.

**Tests:** `tests/sky.test.cjs`, `tests/charge-and-capes.test.cjs`.

## Build 1481: ghost light in the fog, icons without words, weapons held right (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** Neither the rules hash nor the harness hash moves.

- **A pale blue light in the fog of war**, faint and drifting, a little stronger along the edge. In the two lit styles, from Balanced up; on Low the fog is as it was.
- **The resource row is icons and numbers.** Four small sculptures and the player's own worker, all seven peoples drawn at one scale. The name is the tooltip and is read aloud by a screen reader.
- **Every weapon was checked in the hand** (asp67: the phalanx's spears ended at the hand). A spear now runs through the fist with a butt spike behind; spearmen, riders and the charioteer thrust instead of slashing or tipping the shaft backwards; the priest's staff stands upright as he heals; the sling is whirled twice and let go; the elite archer's quiver lies over the cape. The blow lands at the same moment as before.

**Tests:** `tests/weapon-grip.test.cjs`, `tests/hud-icons.test.cjs`, `tests/air-and-mist.test.cjs`.

## Builds 1479 and 1480: light and sound (23 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** The rules hash and the harness hash stay as they are. asp67 chose each of these from side-by-side comparisons.

- **Walls in the sun are clean (1479).** The shadow map read its depth from `gl_FragCoord`, which on some cards has only 11 bits: sunlit walls were striped. It now comes with full precision.
- **Lit windows by night (1479)**, where a building has panes. Greek buildings and the houses of Egypt and the Maya have none and stay dark.
- **Shade in corners and under eaves (1479)**, on High, from the scene's own depth.
- **A wide glow round lights (1480)** in the Cinematic style: the bright parts are halved six times and added back up. A worker's lantern has a halo and a pool of light, in as many draws as before. On High the colours get a finishing touch.
- **Distance (1480):** a far sound loses some of its brightness and nothing else.
- **Trebuchets and the fallen (1480):** the throw, the stone landing, and a soft tumble when someone falls. The renderer and the sound know of it, the rules do not, so replays of older matches have it too.
- **A living background (1480):** surf, birds, crickets, an owl, gusts. The wind steps back for them.

Measured on the game's own sound, before and after: quieter by 0.2 to 2.8 LU in eleven of thirteen scenes, 0.4 louder on a quiet day inland (the birds) and 1.0 at a siege, where the throw used to be silent.

**Tests:** `tests/lit-windows-corner-shade.test.cjs`, `tests/wide-glow-living-sound.test.cjs`.

## Build 1478: an MCP seat chooses between the full state and what changed (23 December 2026)

**No rule changes, no score, and nothing for library seats.** The prompt stays `agents-rule-v119`, and neither the rules hash nor the harness hash moves. MCP seats are offered something new, so do not pool their matches from before and after. **Restart the hub (0.4.0) and let the harness reload its tools.**

- **`wait_for_turn` takes `view`:** `"full"`, the default, or `"changes"`, only what differs from the last state the seat was sent. **`get_game_state`** gives the full state of the open turn again, free. Both views carry the same facts; `docs/MCP-ARENA.md` has the details.
- **Why** (asp67): a harness keeps every state in its context. Of 14 surveys from MCP seats in December, 11 complained of the size or the repetition; one seat counted 15 context compactions in six matches, and others had the state cut off or written to disk by their client. The choice is left to the seat, turn by turn, because managing its context is part of its play.
- **The transcript** gains a line of type `state_view` for each turn of an MCP seat: what it asked for, what it got, and how long each was. The turn's own line keeps the full state. An analyzer older than this build shows the lines as unknown markers.
- A mixed match gives the MCP seat a small edge: the changes point out what a library seat must notice by itself.

**Tests:** `tests/mcp-state-view.test.cjs`; every one of 14,366 recorded turns was rebuilt from its changes alone.

## Build 1477: the transcript records what the spectator camera showed (22 December 2026)

**Nothing in a match changes, no score, and nothing a model reads.** The transcript gains lines of type `camera`, one per shot of the auto camera (or per stretch steered by hand): when, how long, where the camera stood and went, why it cut and what it passed over, who was in the picture, which fights, and which decision bubbles could be read. `js/camera-log.js` documents the fields.

- **Why** (asp67): whoever cuts a video from an OBS recording had to search hours of picture for what the transcript names. `node tools/video/shotlist.cjs <transcript> --tape <recording>` now lists the best scenes with their tape times, the quotes that could be read with their speaker in the picture, and the bigger events no camera showed, which a replay can film.
- Matches recorded before this build have no such lines, and none can be made: the camera follows real time and its shot lengths are partly random.
- Outside the rules and the harness, so older matches keep their replays. An analyzer older than this build shows the lines as unknown markers.

**Tests:** `tests/camera-log.test.cjs`.

## Build 1467: Track Reading, a late research that lets scouts see 50 (21 December 2026)

**A rules change.** Every civilization gets one new research; nothing else plays differently, and the prompt stays `agents-rule-v119`. Do not pool matches from before and after.

- **`track_reading`** (Spurenlesen): at the academy, Iron Age, 500 food, 100 stone and 300 gold, 30 seconds. Once it is done, every scout of the seat sees 50: the `scout_cavalry`, or for the Maya their walking `scout`. The 50 replaces the scout's own sight and every other sight research (Greek Farsight, Viking Runestones), so it is the same 50 for every civilization. Without it a scout sees 22.5, or 27 with Farsight or Runestones. Scouts alive at the moment it completes get it at once, and scouts trained later have it from the start. Other units keep their sight. A seat reads it in `research.available` as `scout_cavalry sight 50, in place of any other sight`, and the unit catalogue then lists the scout's sight as 50.
- **Why** (asp67): once most of the map is known, a beaten seat's last unit can sit in a corner and wait. In December, 2 of 109 matches won by the last one standing lasted 27 and 35 minutes longer because of a single unit that the winner never found, and 4 more lasted 3 to 8 minutes longer. The price is set so that a seat buys it only when it has resources to spare or decides it wants to find a straggler.
- **Spectator view:** a single seat's fog drawn for spectators used 1.2 for cavalry and no research, and now uses the game's own sight. It changes nothing a seat reads.

**Tests:** `tests/track-reading.test.cjs`; `tests/tech-effects.test.cjs` now accepts a flat figure.

## Build 1466: an idle worker that went to a farm by itself is named as such (21 December 2026)

**No rule changes, and no score changes.** One reply is worded differently.

- **`assign_workers` with `"from": "idle"`** can take a worker that was idle in the state the seat read and has since gone to an unmanned farm by itself (the game puts idle hands on empty fields). It is still taken, as asked. The reply used to say "pulled: 1 idle, 1 farming", which a seat read as its source being ignored: 7 times in the medium series of 20 December 2026, 4 times on Build 1459. It now counts that worker as idle and adds that it had gone to an unmanned farm on its own since the state was read, and that the farm has no farmer now.

**Tests:** `tests/queued-worker-job.test.cjs`.

## Build 1463: each turn records which provider served it (20 December 2026)

**Nothing in a match changes, and no score.** The transcript gains one field.

- **`upstreamProvider`** on a turn is the provider a router names in its reply: OpenRouter's `"provider"`, for example `"Novita"`. One model id can be served by several providers, and they need not behave alike. In a match on Build 1462 one provider of GLM-5.4 left `resourceType` out of 45 of its 46 `assign_workers` orders, while the two others serving it left it out of none of 423; the transcript could tell them apart only by the price per token. The field is absent when the endpoint names no provider. It is not the seat setting `servedBy`, which is the endpoint's owner from its model list.

**Tests:** `tests/upstream-provider.test.cjs`.

## Build 1462: workers on their way to a new job count there, and the rules say what a Town Center is for (20 December 2026)

**No unit behaves differently, and no score changes.** What a model reads changes, and so does the prompt: the version is now `agents-rule-v119`, so do not pool matches from before and after. The rules hash does not move. The tool texts do not change, so a running MCP hub (0.3.11) need not be restarted.

Both come from a four-match series on Build 1459 (DeepSeek V4.1, GLM-5.4, Mistral 5 Flash and Muse, four seats each).

- **A worker carrying its last load home after an order with `"whenCarrying": "deliverLoad"` counts under its new job.** It counted under the old one until the load was banked. One seat sent 33 workers off food and wood to stone and gold that way; a round later the state still showed 11 on food and 6 on wood, so it sent "the remaining" food workers to gold, which took four off the stone it had just ordered, and its wood order was answered "all 6 are constructing or fighting" when nobody was. Such a worker is now in the new pool for the state, for `"from"`, for "pulled: … from" in the reply, and for which workers an order may take. A farm whose farmer is still delivering counts as manned.
- **A source whose workers went over to the resource asked for while the seat was thinking** is answered "all 6 are on stone by now", not "constructing or fighting".
- **The rules now say that gathered goods, farm food included, are banked only at a finished Town Center.** Seats learnt it from the refusal after losing their last one: 15 times in the series, and five surveys complained of it. It states the rule and gives no advice.

**Tests:** `tests/queued-worker-job.test.cjs`, `tests/prompt-version.test.cjs`.

## Build 1459: three replies that misled say what is the case (20 December 2026)

**No rule changes, and no score.** Models read different words, so matches from here on are not quite comparable with earlier ones.

- **A resource spot the seat's own workers have mined out** is now "is used up: your own workers took the last of it". It was "was already exhausted when your workers reached it", as if the order had gone to an empty spot. That sentence was written for a spot another seat had emptied out of sight, and stays for that. In five matches replayed, all 208 of these reports were of the first kind.
- **A unit asked for too early** names the age it needs, also for the units of one civilization (samurai, legionary, jaguar warrior and others). It was "cannot train samurai at your current tier".
- **A unit the civilization never has** is refused as such, with what the building does train. Rome has equites and no "cavalry"; one seat had asked for it five times in a match.
- **A repair for a building that fell while the model was thinking** says so, and that it does not count against the seat, as other orders have since build 1456.

**Tests:** `tests/used-up-node.test.cjs`, `tests/unit-refusals.test.cjs`, `tests/lost-since-shown.test.cjs`.

## Build 1458: the survey after a match keeps the whole match, and a missing one is named (20 December 2026)

**Nothing in a match changes, and no score.** Only the opt-in survey after it does. Surveys of long matches are not quite comparable with earlier ones: some seats answered without the opening of their match.

In a match of four models the report had three and did not mention the fourth. Mistral's survey had been refused.

- **The seat's whole conversation goes with the questions.** The size was read from a setting that does not exist, so every seat was held to 65,536 tokens, whatever its context size. In that match DeepSeek answered without the first 68 of its 292 messages, and Muse without 86 of 327.
- **Where it has to be shortened, whole turns go.** Messages went in pairs, and a turn has three or more, so the history could begin with the result of a call that was no longer in it. Mistral answers that with HTTP 400; the other models read it without complaint.
- **A refused survey is recorded in the provider's words**, not only as a number.
- **The report names a seat whose survey is missing**, and why.

**Tests:** `tests/survey-missing.test.cjs`, `tests/eval-survey.test.cjs`.

## Build 1457: enemy buildings are remembered as last seen, and two refusals say what is true (20 December 2026)

**What a model is told changes.** No unit behaves differently, and no score changes. The prompt and the tool texts are unchanged, so the prompt version stays and a running MCP hub need not be restarted.

All three come from a six-match series on Build 1456.

- **A rival building out of sight is listed as it last looked.** Between two turns a building was recorded only when it was discovered, so the state could repeat the first glimpse of it. One seat's units watched two towers being finished and 13 of them died there, while its state went on saying `under_construction`, 15 % built. The seat concluded that unfinished towers shoot; they do not. 24 of the series' 654 states held such an entry; replayed on this build, none does. What changes out of sight still stays unknown.
- **A building that falls in sight between two turns is forgotten then**, whoever razed it. It stayed listed unless somebody was still looking when the next state was built.
- **A research order without its building names what is missing:** "lamellar_armor: not started. It is researched in a finished academy building, and you have none. Your "academy" technology only allows building one." It said "researched at academy. None finished.", which was read as already researched. In 134 matches 20 orders got it, all from seats with the academy technology and no finished academy. A building still going up is said to be that.
- **A farm order with a source nobody can be taken from says so**, and lists who else could go: ""from" is "farm", and a worker on a farm is not taken off it for another farm. Not on a farm and free to go: food 6, wood 7." It said that all other workers "already man farms", whatever they did. The source named is still never widened.

**Tests:** `tests/enemy-building-memory.test.cjs`, `tests/research-host-missing.test.cjs`, `tests/assign-workers-farm.test.cjs`.

## Build 1456: the reply says when what you ordered was lost while you thought (20 December 2026)

**What a model is told changes, and one refusal is scored differently.** No unit behaves differently. The prompt and the tool texts are unchanged, so the prompt version stays and a running MCP hub need not be restarted.

In a match on Build 1455 a seat ordered its 16 workers to retreat. The order landed 64 seconds after the state it was based on, and all 16 were dead. The reply said "matched none of your units (skipped: worker (own none))", and the seat took it for a wrong handle, then for workers that cannot be moved at all. A barracks that had just fallen was answered with "requires barracks, not built" in the same way.

- **The reply adds one sentence** when the state the seat read still showed what the order needed and none of it is left: "The state you read still showed worker×16, lost before this order landed. This does not count against you." It covers orders to move, attack or explore with units, to build or repair without a worker left, and to train in a building that has fallen. What the same reply deleted or demolished itself is not called lost, and neither is a type the state never showed.
- **"You have no workers to build" counts against a seat only when the state showed no worker**, or the same reply deleted them. It also counted when the last ones shown were farming or building, or when the same reply had given workers another order. The refusal is given only when not one worker is alive, so a worker in the state means it died since. Harness and ledger read it the same way.

**Scores:** transcripts scored again can come out slightly higher in Grounding; the scale stays v4.3. Of 144 seats recorded between 16 and 20 December, 7 rise by 1.1 to 5.1 points.

**Tests:** `tests/lost-since-shown.test.cjs`, `tests/stale-check-parity.test.cjs`.

## Build 1455: nobody walks far to an abandoned site unasked (20 December 2026)

**A site whose builder is gone is taken up unasked only by a worker within 150 of it**, about 12 seconds of walking, for every player. This holds for the nearest idle worker and for a builder that has just finished another building. Beyond that the site waits for an order (`repair_building` at its coordinates), and the reply that took the builder off says only "Nobody is building there now." Engineers keep their 40. Nothing else changes; do not pool matches from before and after.

**Tests:** `tests/worker-choice.test.cjs`.

## Build 1454: the harness picks its workers by the same ladder everywhere (20 December 2026)

**Which worker goes changes, wherever the seat leaves that choice open; a worker named by number still goes.** The system prompt is unchanged, so the prompt version stays. One tool text changes, so an MCP hub that is running has to be restarted. Do not pool matches from before and after.

In a match on Build 1453 (two MCP seats) a tower took worker #2 as its builder, and the explore after it in the same reply named #2. The seat could not know whom the harness had picked, and spent a command of its next turn on the tower. Meanwhile the game sent an idle worker to the site by itself: the first in the list, a scout resting 674 units away beside the enemy's base. It died on the way; another worker stood idle at 189.

- **`explore` with `unitType: "worker"`** sends an idle worker, the nearest to the tile. Without an idle one it takes the worker whose work is cheapest to interrupt, as `build_structure` does (`Game.pickBuilder`). It was the first in the list, so it could empty a building site while others gathered. A builder goes only when nobody else is left. An explore that names nobody still sends soldiers first.
- **The tool text says so:** "worker" sends an idle one if you have one. The state counts idle workers and does not say which they are; the seat in that match considered the type, could not tell whom it would send, and guessed a number.
- **`build_structure` does not take a worker that the same reply sends somewhere by number**, as long as another can build.
- **An abandoned site is taken up by the nearest idle worker**, for every player. There was no limit to the distance until Build 1455.
- **The reply about an abandoned site names that worker:** "Nobody is building there now; your idle worker #13 at (-177, 144) goes by itself."

**Tests:** `tests/worker-choice.test.cjs`.

## Build 1453: the replies say who builds, and when an order takes the builder away (19 December 2026)

**Only replies change.** No order does anything else than before, and the system prompt and the tools are the same.

In a match on Build 1452 a seat ordered an archery range and, in the same reply, sent worker #11 to scout. The harness had just picked #11 to build. The build reply did not name the worker, the scouting reply said "no worker was idle, so one was pulled off gathering", and the site stood at 0 % for 40 seconds.

- **`build_structure` names the builder:** "worker #11 was pulled off gathering to build", "idle worker #4 is building it".
- **`explore`, `move_units` and `delete_unit` say when they leave a site with nobody on it:** "This took the builder off: archery_range at (-276, -140). Nobody is building there now." The order still stands. Nothing is said while another worker builds on.
- **`explore` says what the unit was taken from** (building, farming or gathering; it always said gathering). "No worker was idle" is said only when the seat left the choice to the harness.

**Tests:** `tests/builder-taken.test.cjs`.

## Build 1452: repair_building finishes a site, and research says what it does (19 December 2026)

**What a seat can order and what it is told change; fights and prices do not.** The system prompt is unchanged, so the prompt version stays. Do not pool matches from before and after.

**`repair_building` repairs or finishes.** Seats sent workers to "repair" a building that did not get finished. In the December recordings 23 such orders named an unfinished building of their own: 17 were refused, mostly with a note that sites finish by themselves. That is not so when the builder has died or was sent elsewhere and every other worker is busy.
- **At the coordinates of an unfinished building, the workers build on at it.** This holds for every kind, Wonders included. Further hands add to the builder already there, so a site goes up faster; they also stand in harm's way while they work (asp67: a fair trade). A trebuchet site still takes engineers only.
- **The order goes to the building named, or to none.** It went to the nearest *damaged* one within 12: three workers sent to finish a tower went to the academy beside it, which stood at 100 % when rounded. Of 226 orders with coordinates in December, 221 named a building to within 1; the reach is now 3. A trebuchet on wheels keeps 12, as it may have rolled on.
- **If that building is whole, or gone, the reply says so and nobody is sent.** It lists what is damaged or unfinished.
- **Without coordinates nothing changes:** the most damaged finished building, never a site.
- The human player's workers could already do both.

**`research.available` carries `effect`.** It named the price and the building, but not what the technology does, which the human player reads in the menu. Seats guessed: "speed" (Yamato, villagers only) was bought to help "scouts and army", "philosophy" (+10 health) to unlock siege engineering. The text is written from the data the rules apply, for example `workers +20% speed`, `infantry +3 attack` or `unlocks stable`.

**For the evaluation:** the new refusal code `noBuildingThere` is the seat's own error, unless its state still showed a building there. Verdicts on older transcripts do not change.

**Tests:** `tests/repair-or-finish.test.cjs`, `tests/tech-effects.test.cjs`. `tools/mcp/war-tools.json` is rebuilt for the tool's description.

## Build 1451: soldiers no longer walk past enemies they can strike (19 December 2026)

**A rules change.** Battles go differently, above all for a side defending itself. Do not pool matches from before and after.

Soldiers answer whoever hit them, and an army keeps to that one target so that hits from two sides do not make it turn to and fro. But they also walked past everyone else on the way. In a match on Build 1450, 28 defenders ran at an archer behind the enemy's front and passed its 29 comrades without striking one.

- **Now a soldier whose target is out of reach strikes the nearest enemy fighter it can reach.** It stays there while one is in reach and keeps its target, then goes after it again. This holds for every unit on every side: auto-defense, standing orders, rule-based seats and the human player.
- **Unchanged:**
  - A target in reach is struck first.
  - A building, a tower or a Wonder as the target is still gone after without stopping.
  - So is a unit an order names.
  - Workers, priests and trebuchets in reach stop nobody, and a worker fights only whoever hit it.
  - A scout, and an army sent at a Wonder, strike only those who attack them.
- **Measured** by replaying that battle from the recording (verified up to its start):

  | | Build 1450 | Build 1451 |
  |---|---|---|
  | Damage by the 28 defenders | 50 | 1,050 |
  | Damage by the 29 attackers | 2,062 | 1,858 |
  | Defenders lost | 24 | 21 |
  | Attackers lost | 1 | 13 |

  The attackers still win. A battle from another recorded match, 17 attackers against 6 defenders, ended with the same losses on both sides.
- **Hashes:** the rules hash moves, and recordings from earlier builds re-simulate only on their own build. The harness hash and the prompt version do not move. The golden traces `battle-40v40` and `wonder-siege` are recorded anew.

`tests/strike-in-reach.test.cjs`.

## Build 1450: walking times and speeds a seat can plan with (19 December 2026)

**Nothing plays differently.** Found in the surveys and transcripts of two matches on Build 1449 (DeepSeek V4.1 against Qwen4-35B). Seats read other numbers and will plan differently, so do not pool matches from before and after.

- **"Each load is a ~33s walk back ..., one way."** `assign_workers` gave this in game seconds, while every other time is in seconds of the seat's clock. It was four times too long at double speed (133 s for a walk of 33 s) and twice too long at normal speed, since July. DeepSeek planned its stone and a second Town Center with it.
- **`speed` follows the pace the match runs at**, as the ETAs always have. Since Build 1322 it was fixed at normal pace, and 116 of 121 recent matches ran at double speed: units covered twice what a seat read. Under a standing Wonder the match runs at normal pace, and `speed` says so. This applies to the unit catalog, a trebuchet site and the "all marching at N" note. The rules no longer name the trebuchets' speeds, which are in the state.
- **Attack answers name the target by its type** (`engaging "simple_trebuchet"`), as the state does. They used the German source name (`engaging "Tribok"`), in every language.
- **The closing message says how the match was decided:** elimination, a Wonder, or stopped early. It named only the winner, and a seat eliminated while a rival's Wonder was counting down wrote that the Wonder had won.
- **Hashes:** the rules hash does not move. The harness hash and the prompt version (`agents-rule-v118`) do.

`tests/shown-speed.test.cjs`, `tests/series-closing-message.test.cjs`.

## Build 1449: engineers march on, and the hub says when a seat is done (19 December 2026)

Found in the surveys and transcripts of a three-match series played over MCP by three models.

**What changes in a match.**

- **An engineer no longer razes buildings on its way.** Under an attack order it used to pick any building within reach of the route, as soldiers do. It needs about ten minutes for a barracks, and the trebuchets in its order stood waiting. A new order looked ignored: the engineer dropped the building and picked it again a second later. Now it attacks the order's target, what stands within 40 of where the order goes, and whatever attacks it. Soldiers raze what is beside the route, as before.
- **Workers sent to repair count as `building`** in the `workers` tally from the order on. While walking there, or waiting for the 10 s after the last hit, they were counted under their old resource or as `idle`, and `assign_workers` from that pool took them off the repair. `from: "building"` now takes them when the repair is done.

**What a harness seat is told (MCP hub 0.3.11; restart the hub).**

- **`taskComplete: true` is the only stop signal.** The start message, the hub's instructions and the closing message all said to stop at the end of the match, and the survey came after that: Claude Code stopped with "task completed" and answered the survey only when told to. `matchOver` is now plain information. Every answer before `taskComplete` names the next call, and `wait_for_turn` leads back to whatever is still open.
- **The signal always comes:** with no survey, a skipped one, or one whose page was closed. A page closed during a match is still a wait.
- **An empty `final_word`** is asked for once more. A second empty one is recorded as none.
- **The closing message** no longer tells a harness seat that it is the final message it will receive.

**Surveys.** The series record handed to a seat counted every earlier win as a loss (a 2W-1L seat was told 1W-2L), and lost whole rounds for players with equal names. Only surveys of a series are affected, which only MCP seats get.

**Hashes:** the rules hash and the harness hash move. The prompt version does not.

`tests/mcp-task-complete.test.cjs`, `tests/trebuchet.test.cjs`, `tests/survey-findings.test.cjs`, `tests/eval-v41-series.test.cjs`.

## Build 1448: a recording that ran ahead, and two prompt sentences (19 December 2026)

**Nothing plays differently.** Found while checking the surveys of the first four matches on Build 1447.

- **Transcripts show the losses the seat was sent.** The `lost` tally of a battle was recorded as it stood when the answer came in, not when the state was sent. An ongoing battle could therefore list deaths the seat had not read about. The seats always got the right numbers. In transcripts up to Build 1447, trust `lost` only for battles with `ongoing: false`.
- **"recentLosses"** is described as what it holds: buildings lost in the last two minutes. The prompt said "what you lost since last turn", and seats looked there for dead units. Those are counted in `battles`.
- **"unlockedContent"** is described as what it holds: buildings unlocked by techs. The prompt said "the BUILDINGS you may now place", but the Town Center and the tower need no tech and were missing from it. What may be placed is `buildings.buildable`.
- **Hashes:** the rules hash does not move. The harness hash and the prompt version (`agents-rule-v117`) do.

`tests/survey-findings.test.cjs`.

## Build 1447: six texts and numbers that misled a seat (19 December 2026)

**What a model is told changes; nothing plays differently.** The seats' surveys of 16 to 18 December were checked against the code and 17 recorded matches. `docs/PILOT_UX_FINDINGS.md` has the verdict on every finding, the rejected ones included.

- **Battle reports count who was struck.** `involved` held only units that struck or healed, so 53 % of reports listed more units lost than involved. Units and buildings that were struck now count. A seat that was struck and neither hit back nor lost anything sees the battle too.
- **A site nobody builds has no countdown.** `buildSecondsRemaining` is `null` while no worker or engineer is at the site, on the way to it or fighting on the way. It used to stay at the full number of seconds.
- **The recap of past turns** writes `underAttackCount`, where it wrote a number under the live list's name, and keeps `owner` and `buildPct` of a rival's Wonder. Seats read the shortened entry as the live one and reported the progress as missing.
- **"bonuses"** is described as what it is: two multipliers, for gathering and research costs. The prompt called it the civilization's effect, and it is empty for most civilizations.
- **The victory text** names the rule the match uses: a rival is out once it has no unit that can fight and no way left to get one. It said that destroying Town Centers and military buildings wins. The rule itself is unchanged.
- **MCP hub 0.3.10:** the closing message comes from `wait_for_turn` only. Every other late call gets a short note.
- **Hashes:** the rules hash, the harness hash and the prompt version (`agents-rule-v116`) move.

`tests/survey-findings.test.cjs`, `tests/mcp-hub.test.cjs`.

## Build 1440: demolishing your own building returns part of its price (16 December 2026)

**What changes in a match.** `destroy_building` used to return nothing. Many models demolished buildings anyway, apparently expecting a refund from other strategy games. Now it pays back:

| What is demolished | Returned |
|---|---|
| A finished building | 25 % of its price |
| A site nobody has started | 100 % |
| A site part-built | (1 - built) + built x 25 %, e.g. 70 % at 40 % built |

- **Only the reply says so.** The tool description, the rules and the system prompt do not mention it, on purpose (asp67): the question is whether a model that sees the first refund then pulls down what it needs for the build it is after, or whatever stands. The reply reads `OK - Destroyed your barracks at (x, z); 12 food, 37 wood returned.` (`nothing returned` when the share rounds to zero).
- **Only `destroy_building` pays.** A building razed by an enemy returns nothing. The refund goes straight to the stockpile and is not counted as gathered.
- **Price:** `buildingCost`, the same for every civilization and age, so starting buildings return the same as built ones. Amounts round down per resource. A trebuchet site not yet begun returns its prepaid cost in full, once.
- **Measured:** `war-eval` shows a DEMOLITION table where a seat demolished: how many, of what, and what it built next.
- **Hashes:** the rules hash and the harness hash move. The prompt version does not: no prompt text changed.

`tests/demolition-refund.test.cjs`.

## Build 1417: Persia's archers and gathering come down, and Egypt fights with slingers (14 December 2026)

On main since build 1421.

**What changes in a match.** In seven recorded matches of 13 December, Persia beat Egypt five times out of five. In scripted matches where both sides follow the same plan, Persia won 36 of 36.

| | Before | Now |
|---|---|---|
| Persian archer | attack 7, range 15, speed 1.1 | attack 6, range 13, speed 1.0 |
| Persia's free gathering bonus | +20 % | +10 % |
| Qanat (Persia, Stone Age, Town Center, needs Farm) | - | +10 % gathering for 100 food, 100 wood |
| Egypt's archery range in the Neolithic | archer and slinger | slinger |
| Egypt's slingers in the Iron Age | stay slingers | become crossbowmen for free, as archers do |

- **The archer weighed most.** Without any gathering bonus, Persia with the old archer still won 35 of 36. Its archer keeps the longest reach of the Neolithic bows.
- **Qanat** fills a gap: Persia was the only civilization with no bonus to research in the Stone Age. With it, Persia gathers +20 % as before, but pays for the second half.
- **Egypt's shared archer is gone** because the slinger beside it was cheaper and hit harder. Crossbowmen and elite archers stay in the Iron Age. Egypt's +2 ranged damage (Archery, at the academy) stays as it is.
- **Measured after the change**, same plan on both sides, six maps, sides swapped: Persia wins 24 of 36 against Egypt and Rome (36 before), and 37 of 48 against Greece, Yamato, the Vikings and the Maya (48 before). With no Persian advantage at all it won 19 of 36. The plan fights with archers only, so it shows the archers and the economy, not what infantry or cavalry would do.
- **Hashes:** the rules hash moves. The harness hash and the prompt version do not: the prompt quotes none of these values.

`tests/neolithic-balance.test.cjs`.

## Build 1415: "host" and "pop" are explained, and a lost base has no position (13 December 2026)

**What a model is told changes; nothing plays differently.** A Viking seat lost all its buildings with 80 of the 100 gold a Town Center costs. Without one it could gather nothing, but it had the food and wood for houses, barracks and an army. It waited about forty minutes instead.

- **"host" was never explained.** The state marks a unit `blockedBy: ["host"]` when the building that trains it is missing. The prompt listed the word without its meaning, and the seat read it as "no Town Center" for every unit. Several other recorded seats did the same. The prompt now says: no finished building of the kind that trains or researches it. `"pop"` gets its meaning too: no free population slot.
- **A wrong position is gone.** `map.yourSpawnArea` is the middle of the seat's buildings. With none standing it read (0, 0), the middle of the map, and the seat took that for its spawn. The field is now left out until a building stands again.
- **Not changed:** the refusal "No finished Town Center" is right as it is, and no text points the seat to the barracks. What to do is the model's decision.
- **Hashes:** the rules hash does not move. The harness hash and the prompt version (`agents-rule-v115`) do.

`tests/lost-base-state.test.cjs`.

## Build 1322: a seat reads speed in map units per second (4 December 2026)

**What a model is told changes; no unit moves differently.** A unit's `speed` reached the seats as the bare stat, a multiple of a worker's pace ("a worker is 1.0"), next to `sight` and `reach` in map units. Seats read it as map units per second.

- **The mistake it caused:** a seat 587 units from an enemy shrine with 256 s left reckoned its militia (1.1) would need 534 s, and gave up the attack. The march would have taken 89 s.
- **Why the stat is not per second:** the game moves a unit `speed × 3` map units per game second, and at normal pace a second of the seat's clock (its countdowns, its ETAs) is two game seconds.
- **What a seat reads now:** `speed × 3 × normal pace`, in map units per second, rounded to hundredths. A worker reads 6, the militia 6.6, the trebuchets 1.5 and 3. This applies to the unit catalog, a trebuchet site's `speed`, the "all marching at N" note of a speed-matched order and the trebuchet line of the rules. The rules now say `"speed" (map units per second)`.
- **Fixed at normal pace (until Build 1450, which follows the match's pace):** the figure is exact at normal pace and whenever a Wonder stands, which holds the game there. At a faster setting without a Wonder, the seat's seconds are shorter and units cover more per second than it reads. The Bench runs at pace 1, so it shows `speed × 3`.
- **Inside the game:** the stat itself is unchanged, so the rules hash does not move. The harness hash and the prompt version (`agents-rule-v114`) do.

`tests/shown-speed.test.cjs`.

## Build 1304: the harness file's comments say what it does (27 November 2026)

**The harness hash moves; nothing a seat is sent or how a reply is read has changed.** Comments only, in `js/openai-ai.js`: its head still said one action a reply, the tool list was introduced as "two tools", a note said tools were not yet offered to Anthropic, Google and Ollama seats, and another that Anthropic's tool turns were flattened to prose. All four described the harness of months ago. A comment is part of the file the hash is taken of, so the hash moves with it; the prompt version is the same (`tests/prompt-version.test.cjs`).

## Build 1302: a parameter refused with HTTP 422 is dropped as one refused with 400 (27 November 2026)

**The harness hash moves; a seat that no server refused plays as before.** When a server refuses a request because of a parameter it does not take (`min_p`, `top_k`, a reasoning setting), the harness leaves that parameter out and sends the request again, once, and notes the adaptation in the transcript. It did so for HTTP 400 only. Servers that validate the request body themselves, the FastAPI-based ones among them, answer 422 in the same words ("Extra inputs are not permitted"), and a seat on such a server lost every turn to the same refusal. 422 is now read as 400 is. What is dropped is still decided by the error's text, so a 422 that names no parameter remains an error, sent once. `tests/adapt-on-422.test.cjs`.

## Build 1301: three researches are described as what they do (27 November 2026)

**The rules hash moves; no match plays differently.** Three descriptions in the research menu did not say what the research does. Democracy (Greeks) said "Town Center -50% training time": every building of the seat trains 1.5 times as fast, a third less time. The Maya calendar said "Town Center +25% training speed": the quarter is right, and it is every building. Mining (Egypt) said "stone mining +25% more efficient": a worker's load of every resource grows by a quarter, as Agriculture's does, and the two add up. The effects stay: the balance was set on them (Egypt's cost surcharge counts Mining as a harvest research). The texts now read "All buildings +50% training speed", "All buildings +25% training speed" and "Villagers gather +25% more", and the two training researches carry `appliesTo: 'all_buildings'` where they carried `'town_center'`, a field nothing reads for them. A model is not shown these descriptions (its state lists a research by id, price and building), so nothing a model reads has changed; the hash moves because the texts live in a rule file. `tests/tech-descriptions.test.cjs` holds each description against the effect, measured.

## Build 1287: the harness and the ledger read a refusal the same way (27 November 2026)

**The harness hash moves; no recorded verdict changes.** Whether a refusal was the model's or the world moved while it thought (build 1236) is asked twice: by the harness as a match runs and by the ledger when it scores a transcript, each from a table of its own. `tests/stale-check-parity.test.cjs` now puts 57 cases to both. They differed in one: "already researching" against a state that says nothing of research, which the harness read as the world having moved. A state that shows no free research slot shows nothing to be wrong about; the harness now reads it as the ledger does. Every state the harness writes carries the research block, so no match is read differently.

The ledger also takes the building that trains a unit from the state's own unit list instead of a hand-kept table that lacked eight units of the civilizations (`tests/ledger-trainer-of.test.cjs`). No shipped match's scores change.

## Build 1280: the state schema describes every nested field the state carries (27 November 2026)

**The harness hash moves; nothing a model reads changes.** `game-state-schema.json` is the published contract of the state, and it is written by hand. Its tests compared top-level keys and a few nested shapes; the checker held an object to its property list only where the schema said `additionalProperties: false`. Between them the state had grown some twenty nested fields the contract never described, and the contract still described some that were gone.
- **Described now:** `friendlyUnits[].id` and the action `repairing`; `enemyUnits[].healthPct`, `carrying`, `visible`, `secondsAgo`, `sightedAt`; `gameStats.opponents[].defeated`, `population`, `seenAlive`, `seenSecondsAgo`; `friendlyBuildings[].farmed`; `becomesUnit` and `speed` on a trebuchet site; `requiresTech` and `role` on a unit; `clock.secondsToAnswer` and `worldSecondsPerRound`; `threats.underAttack[].noDefenders`; `ordersInProgress[].besieging` and `then`; the recap's `population` block and `enemySeen.entitiesVisible`.
- **Corrected:** `opponents[].units` (it is `population`), order mode `hold`, "does NOT pause while you think" (a lockstep match does), `map.yourBaseTile` (`yourBaseTiles`), `buildableStructures` (`buildings.buildable`), `allowSpill` (`whenCarrying`), a battle side's `lost` (empty, not absent, when none).
- **Removed from the state builder:** `bonuses.attack`, `health` and `mining`. No rule sets the three owner fields they read, so each was written as a key with no value and dropped by JSON: no model ever read one. The schema no longer lists them. This is the only change to `js/openai-ai.js`.
- **Tests:** `tests/lib/schema-check.cjs` has a strict mode in which every object described by its properties is described in full; `tests/state-contract.test.cjs` holds the newest shipped match and the states and recaps this build writes to it (both fail on the schema of b1279).

## Build 1279: assign_workers does for a farm what it says it does (27 November 2026)

**Rules change and harness change; both hashes move. The system prompt is unchanged, so the prompt version stays.** The farm branch of `assign_workers` was written before `whenCarrying` and before workers who are building or fighting could be queued, and never learned either.
- **`whenCarrying` was not read.** A carried load was destroyed whatever the model asked for, with `skipAssignment` and `deliverLoad` too, and the reply did not mention it. Now `skipAssignment` takes no carrying worker, `deliverLoad` lets it bank the load and man the farm after, and the default (`spillLoad`) says what was destroyed: "Returning workers spilled 10 wood they were carrying." Within a tier the empty-handed are taken first, as for every resource.
- **`from: "building"` or `"fighting"`** was answered "neither is ever pulled", where the description says such workers "are taken when that ends". They are now queued for the farm and go when the build or the fight ends, as for every resource; the reply says when, and `ordersInProgress` shows the order. A farm that falls meanwhile, or that somebody else mans first, drops the job (`Game.applyQueuedAssign`, the rules side of this).
- **`count`** is described as "Default 3"; for a farm the default has always been every unmanned farm. The description now says so: `Default 3, max 20; for "farm", every unmanned farm.` The behaviour is unchanged.
- One error named the wrong list (`one of your farms in "buildings"`; they are in `friendlyBuildings`).
- **Tests:** `tests/assign-workers-farm.test.cjs` (six of its seven fail on b1278). `tools/mcp/war-tools.json` is rebuilt for the description.

## Build 1278: the closing message names the population a seat reached (27 November 2026)

**Harness change; the harness hash moves.** The closing message tells a seat its high-water marks: "Peak: 12 buildings, 31 units, 14 workers, population 31/35, around 41:10." The population mark was read off `resources.population`, where the count stood until population became a block of its own. It has been undefined since, so the mark never rose and the clause was never written.

**Now** the mark is read off `population.used` and `population.capacityNow`, the numbers the seat was shown. Only the closing message changes; no turn does.
- **Tests:** `tests/closing-peak-population.test.cjs` (fails on b1277).

## Build 1277: a call to a tool that does not exist is answered as an unknown action (27 November 2026)

**Harness change; the harness hash moves.** A tool call whose name is none of the game's was counted with the calls whose arguments would not parse. Alone, the seat read "[ERROR] No valid action data received."; in a batch, "One of your calls could not be parsed, so that action was skipped ... Send complete arguments per call." The arguments were complete. The name was wrong and was never mentioned.

**Now** such a call is an unknown action: "[ERROR] Unknown action: gather_resources. Valid actions: ...", the answer a raw-JSON seat has always had for the same mistake. The verdict is `invalid` as before, and the transcript's outcome now carries the name that was called. A call whose arguments do not parse, or that has no name, is answered as before.
- **Tests:** `tests/unknown-tool-name.test.cjs` (two of its three fail on b1276).

## Build 1276: what a seat is told about how to answer is true for that seat (27 November 2026)

**Harness change; the harness hash moves. The default system prompt is unchanged, so the prompt version stays.** Models copy our notation back: a wrong form in a prompt or an error is a wrong form in the next reply. Two seats were told the other one's form.
- **A seat whose endpoint refused the tools array** (possible only with the tool fallback switched on) is sent no tools from then on. Its prompt still said "ACT BY CALLING THE TOOLS. They are the only way anything happens" and "Calling the tools is still the primary channel", and its errors said "Reply with ONE raw JSON object" where one object per action is read. It now reads "ACT BY WRITING RAW JSON OBJECTS ... this endpoint takes no tool calls" in place of the first, no "tools first" hint, and "Reply with one raw JSON object per action, up to 3".
- **A seat that calls tools**, cut at its output limit before a character of answer, was told that "a bare {"action":"wait","params":{"reason":"thinking"}} beats an empty turn". Raw JSON is not read from such a seat at all. It now reads `a bare call of "wait" with {"reason":"thinking"}`; a seat without tools keeps the JSON form.
- **Tests:** `tests/answer-format-texts.test.cjs` (all three fail on b1275); `tests/prompt-version.test.cjs` holds the default prompt where it was.

## Build 1275: a seat that answered has not missed the round, however many lanes it runs (27 November 2026)

**Harness change; the harness hash moves.** Turn-based play with more than one lane a seat (the experimental pipeline). At the round deadline every seat with a request out was recorded as missing the round. A seat with two lanes that has answered nearly always has its next request out already: whenever another seat ran late, it was booked a missed round, read "[TIMEOUT] ... this round was played without you" about a round it had played, and had that request cut. Its move still ran.

**Now** the deadline notes a seat only if it has a request out and has not answered the round. With one lane a seat, the two tests are the same and nothing changes.
- **Tests:** `tests/round-missed-lanes.test.cjs` (the first of its three fails on b1274).

## Build 1274: between the matches of a series, a library seat is not told to call tools it does not have (27 November 2026)

**Harness change; the harness hash moves.** Since build 1236 the closing message between two matches of a series says "share your thoughts ... via final_word ... and then immediately call wait_for_turn". Those are the MCP hub's tools. A harness that plays a seat has them and stays joined for the next match. A model behind an endpoint was sent the same words with the game's twelve commands and `plan`; told to call a tool it was never given, a tool-trained model answers with a call to nothing, and the closing statement is filed as empty.

**Now** the series words go to MCP seats only. A library seat reads which match ended ("MATCH 1 OF 3 HAS ENDED ...") and then the closing words of any match; its next match is a new conversation.
- **Tests:** `tests/series-closing-message.test.cjs` (the first of its three fails on b1273).

## Build 1273: a seat that missed a round is told so, in every history mode (27 November 2026)

**Harness change; the harness hash moves.** A seat whose answer does not arrive by the round deadline is told "[TIMEOUT] Your answer did not arrive within 120s ..., so this round was played without you", and an MCP seat whose harness went quiet "[AWAY] ...". The note was written to the move history, which only the token-saving mode reads (one user message with the history embedded). In the default mode, a rolling conversation, nothing carried it: a model there missed round after round without once reading that the limit exists or that it had run past it. MCP seats play through the same conversation and never read "[AWAY]".

**Now** the note stands at the head of the seat's next turn in the rolling conversation, once. It is kept until a reply to a request that carried it comes back, so a request that failed on the way does not use it up. The token-saving mode reads it in its move history as before. The words are unchanged.
- **Not comparable:** a model that is told can decide to think less; one that was not told could not.
- **Tests:** `tests/round-missed-told.test.cjs` (three of its four fail on b1272).

## Build 1272: a request's time limit covers the answer's body (27 November 2026)

**Harness change; the harness hash moves.** The limit on a model's request (`requestTimeout`; in turn-based play the round's deadline plus 15 s) was a timer cleared the moment `fetch()` resolved, which is when the headers arrive. The body was read afterwards with nothing watching. An endpoint that answers 200 at once and stalls, as an aggregator does when its upstream dies, held the seat's lane busy from then on. Turn-based play was rescued by the round deadline; a real-time match has no other guard, and the seat was never asked again.

**Now** the timer runs until the body is read, for the answer and for an error's text alike, and an abort while reading says what it is in the same words as one before the headers: the time limit, the round deadline, or the harness's own cancellation. The connection probes (`fetchWithTimeout`: the model list, the capability checks) keep their limit until the body is read as well.
- **Tests:** `tests/request-timeout-body.test.cjs` (three of its four fail on b1271). `tests/lib/stub-seat.cjs` is new: a model's seat in a real match whose endpoint is a function of the test's.

## Build 1271: the rule-based seats build inside the research and age gates (27 November 2026)

**Rules change; the rules hash moves.** asp67, 27 November. The rule-based brain's build function checked cost and spacing only and left the gates to whoever called it. The academy, the temple and the stable were asked for properly. The rest were not: an anchor raised farms and a barracks without the `farm` and `barracks` research a model's seat pays for first, and an archery range in the stone age, where it belongs to the next.

**Now** the gate is in the build function itself (`AIManager.mayBuild`: the unlocking tech and the age), for every caller. Nothing else in the brain changes: it already buys unlocking research first, so it researches what it needs and builds on.

**What it does to the anchors.** They are slower, by an amount that depends on the map. Standard style, the first finished barracks of each of 15 seats on nine maps, before and after:
- where wood was near, 178 to 241 s before and 238 to 556 s after;
- where the brain was short of wood anyway, 535 to 664 s before and 521 to 638 s after (some earlier: fewer farms were paid for in wood first);
- one seat that had no barracks in twelve minutes before has one at 710 s;
- the median of the other 14 goes from 237 s to 470 s, about 4 minutes to about 8. The first farm stands 35 to 90 s later.

Results against rule-based seats from before and after are not comparable. The calibration in `docs/ANCHORS.md` is of build 944 and says so; a new one follows.
- **Golden traces:** `opening-economy` is re-recorded (it diverged at 120 s, the first farm). `battle-40v40` and `wonder-siege` did not move.
- **Tests:** `tests/brain-gates.test.cjs` watches every building two pairs of anchors stand in fifteen minutes (fails on b1270 at 64 s: a farm without the tech), and that each has its house, farm and barracks by then.

## Build 1270: the campaign's opponents get their bonus, and their Wonder wins (27 November 2026)

**Rules change, campaign only; the rules hash moves.** Two things the arena's start and end did and the campaign's did not.
- **Bonus:** a civilization's bonus was applied to the human alone. A campaign Persian gathered, a Yamato researched, a Roman built, a Viking raided and a Maya farmed at no bonus; only Egypt and Greece had theirs, because building health is read from the data. Every opponent now gets its bonus at the start. The human's raid and farm bonuses are also reset there: they outlived their match, so a Maya played after a Viking raided at +25%.
- **Wonder:** an opponent's Wonder was never counted outside spectator mode. A model that built and held one won nothing, and the `secondsUntilYouWin` it read never moved. The hold is now counted for every opponent as the arena counts it, and at its end the human is defeated.

An arena match plays as before: nothing here is on its path.
- **Tests:** `tests/campaign-opponents.test.cjs` (three of its four fail on b1269).

## Build 1269: a seat is not kept in by a unit it may not train (27 November 2026)

**Rules change; the rules hash moves.** The elimination rule of 1 October keeps a seat in for "a finished building that can produce such a unit and pay for one now". It asked for the unit's price and its age, not for the research some units need of their own: the engineer behind Siege Engineering, the Maya's scout behind Scouting. A bronze-age seat left with an academy and a house, 60 food and 30 wood, was kept in: every order to train an engineer was refused for the research, the research could not be paid, and the match could not end by last standing until somebody found the academy.

**Now** such a unit counts when its research is done, or is under way (and so paid), or can be started this moment and paid together with the unit (`researchPriceIfStartable`: its age, its prerequisites, its building standing finished, no other research running). A seat that can still research its way back stays in.
- **Tests:** `tests/elimination-research-gate.test.cjs` (two of its four fail on b1268).

## Build 1268: a farmer whose farm is razed is idle (26 November 2026)

**Rules change; the rules hash moves.** Two paths, two wrong ends.
- Standing at the farm, the farmer was sent to the nearest node of any kind within 50, whether its seat had discovered that node or not. It was the one place where the rules both chose for a seat and looked through the fog to do it; a worker whose node runs dry goes on to a node of the same kind its seat has discovered, or stands idle.
- Carrying a load home at that moment, it was left without a task and still tied to the dead farm. It was idle for nobody who asked (`isIdleWorker`), its model read it under `workers.food` as a farmer, and no farm was ever given to it again (a probe: 150 s later, unchanged).

**Now** the farmer is idle in both cases, with no tie to the farm and no node chosen for it; a load it carries is banked first. What it does next is its seat's decision. A seat sees it in `workers.idle`. `findNearestResourceNode`, which only this used, is gone.
- **Tests:** `tests/razed-farm.test.cjs` (both fail on b1267).

## Build 1267: Pottery makes villagers build a quarter faster, once (26 November 2026)

**Rules change; the rules hash moves.** Egypt's Pottery says "villagers build +25% faster". The research raised the owner's build bonus and also each worker's own build speed, and a site advances by the product of the two: 56% faster (a probe: a 5000 ms house in 3200 ms, where +25% is 4000 ms). No other bonus is read twice; a worker's harvest and walking bonuses each have one reader.

**Now** the research raises the owner's bonus only. Egypt builds slower than it did; no other civilization has a build-speed tech.
- **Tests:** `tests/pottery-once.test.cjs` (fails on b1266), for a worker who was there at the research and one trained after it.

## Build 1266: a unit in training holds its population slot (26 November 2026)

**Rules change and harness change; both hashes move.** asp67, 26 November. The cap was compared with the units alive, and only when the order came. Production never looked again. A seat at 9 of 10 with three free trainers had three orders accepted and stood at 12 of 10 five seconds later; with three commands a turn a model's seat overshot by up to two every turn, the rule-based brain by one less than its free trainers, and both passed the ceiling of 100.

**Now** an order to train is refused when the units alive and the units already in training fill the slots (`Game.populationFull`). It is one test for a model's seat, the rule-based brain and the human.
- **What a model reads:** `population.used` is the slots occupied, as its description has always said: the living and those in training. It is the number the gate compares, so "No available population slots." never follows a state that showed a free one. `workers.total` and `friendlyUnits` still hold the living only; the unit in training is in `friendlyBuildings[].producing`. A unit list entry carries `blockedBy: ["pop"]` on the same test. The system prompt is unchanged, so the prompt version stays.
- **Scoring:** nothing changes in the ledger. Its stale-state check already read a refusal against `population.used` plus the trains ordered earlier in the same reply.
- **Not comparable:** an economy that trained past its houses was faster than one that cannot.
- **Tests:** `tests/population-in-training.test.cjs` (three of its five fail on b1265).

## Build 1265: a trebuchet site that rolled off is gone (26 November 2026)

**Rules change; the rules hash moves.** A finished trebuchet site becomes a unit on wheels (build 1110): the site leaves its owner's list and the scene. It kept its health, and "gone" is read off the health everywhere. Units ordered onto a site kept shooting the empty spot beside the engine (a probe: two archers for more than 30 s, 200 → 47), the site's "death" was then booked as a lost trebuchet in its owner's battle report, and the rule-based brain marched on a building it remembered and could never forget.

**Now** the site's health is 0 once the engine stands. Attackers drop it as they drop any target that is gone, and what they do next is the retaliation ladder's and the acquire scan's, as before; nothing is ordered onto the engine for them. The engine carries the damage the site took. No loss is noted.
- **Tests:** `tests/trebuchet.test.cjs`, "a site that rolled off is gone for those attacking it and those who remember it" (fails on b1264).

## Build 1264: a seat's opening state counts its three workers (26 November 2026)

**What a model is told on its first turn changes; the rules hash moves.** The population is derived by the rules step. The campaign's start has also derived it right after creating the workers; the arena's start never did. A model's opening state is built before the first step, so in every recorded arena match the first seat's turn 1 read `population.used: 0` beside `workers.total: 3`.

**Now** the arena's start counts the workers as soon as they stand there. Nothing a match does changes: the golden traces pass without being re-recorded.
- **Tests:** `tests/opening-population.test.cjs` (fails on b1263).

## Build 1263: who plays a seat is decided anew at every start (26 November 2026)

**Rules change; the rules hash moves.** The mark "a model plays this seat" was kept for the life of the page, and seat ids are seeded. On a seed played before (a series, a rematch), a rule-based seat could come to stand where a model had stood: its brain never ran and it discovered nothing. The campaign's start did not empty the seat list at all, so a campaign after another match kept that match's seats beside its own opponents, with units and buildings that are in no scene.

**Now** both start paths empty the seats and the marks (`AIManager.resetSeats`) before they create the new ones.
- **Tests:** `tests/match-carryover.test.cjs`: a seat a model played is the brain's again on the same seed, and a campaign after an arena match has only its own opponents (both fail on b1262). `tests/lib/campaign-realm.cjs` is new: the campaign's start path in a bare realm.

## Build 1262: the Wonder's countdown no longer follows the speed a match starts at (26 November 2026)

**Rules change; the rules hash moves.** Since build 1021 a Wonder must stand 1200 game seconds: its 600 countdown seconds are counted at the 1× pace (`wonderPace` 2), ten real minutes at 1×. Build 1236 let a new match start at the speed the match before was left at, and set the pace to that speed as well. A match started at 2× therefore needed 2400 game seconds, twenty real minutes at the 1× a standing Wonder holds the match to, while its seats were still told 600 seconds. A match started at ½× and then set to 1× needed five.

**Now** the speed still carries over, and the pace is `Game.NORMAL_SIM_SPEED` at every start, as before build 1236.
- **Recorded matches:** the three samples of 25 November (build 1261) carry `simSpeed 4, wonderPace 4`. No Wonder stood in any of them, so their results are what they would have been; a replay reads the pace from the header and plays them as recorded.
- **Tests:** `tests/wonder-pace.test.cjs` starts a match through the arena's own start path at each carried speed (fails on b1261). The older cases built a fixture and never took that path.

## Build 1240: the series badge in two lines (25 November 2026)

*Written on 27 November, from the commit (`a799582`); the build went out without an entry.*

**The rules hash moves; no rule changed.** The badge that shows "Match 2 / 4" was laid out in two lines. Its markup is written in `js/game.js`, a rule file, so the edit moved the rules hash from `44b347915c94b08f` to `83a62683d96eada8`. The harness hash is unchanged (`519a35f9ec0f4fbd`). By the fingerprint's rule, matches from build 1240 on are not comparable with those of builds 1236 to 1239, although the game plays the same.

`js/game.js` still holds a good deal of the page beside the rules: the minimap, the loading cover, the production bar, the series badge. Any edit to those moves the hash as this one did, until the file is split.

## Build 1236: an arena series on one seed; speed carries over; verdicts read against the state shown (24 November 2026)

*Written on 27 November, from the commit (`285a3b5`); the build went out without an entry.*

**Rules change and harness change; both hashes move** (rules `d0304003cd0c489c` → `44b347915c94b08f`, harness `190f02de13942527` → `519a35f9ec0f4fbd`).

**Rules:**
- **Arena series.** A setup may ask for two to four matches. All are played on one map seed, with the seats and civilizations rotated from round to round; the scores are pooled (`docs/SCORING.md`).
- **Speed carries over.** A match used to start at 1× whatever the match before was left at ("tempo is per match", the reasoning in the comment this build removed). It now starts at the speed of the match before: of the series round, the rematch, or the last arena match of this browser. A speed-up asks for no confirmation in a match that starts sped up.
- **The Wonder's pace followed that speed.** This was a defect, not a decision, and is corrected in build 1262: see there for what it did to the countdown.

**Harness:**
- **Verdicts.** A refusal is read against the state the seat was shown, less what its own earlier commands of the same reply used up. One whose command was valid in that state is `contended` and carries `stale: true`: the world moved while the model thought. An order to units whose handles were never in that state is `avoidable`. The ledger applies the same reading to older transcripts.
- **Closing message in a series.** Between rounds a seat is told that the next match follows and is asked for a short word on this one. The text names `final_word` and `wait_for_turn`, which only an MCP seat has; a library seat is sent the same words. That was a defect, corrected in build 1274.
- **MCP seats** stay joined from round to round and are sent the rules again with their new civilization.

**Recorded matches:** the three samples of 25 November are of build 1261 and carry all of this.

## Build 1188: the art is out of the rule files (22 November 2026)

**The rules hash moves, once; no rule changed.** The contract fingerprint hashes the files that decide what happens in a match (`js/manifest.js`). Two of them also held art. `js/engine/texgen.js` paints every texture, and was a rule file because it also held the island's size and where its shore runs. `js/fogofwar.js` holds what has been seen, and also drew the fog's picture. So repainting a roof, or softening the fog's edge, would have marked every earlier match as not comparable. Overhaul step A0 separates them before the look of the game is worked on.

**Now:**
- `js/simulation/island.js` (`WarIsland`) is a rule file: the map's size, the island's dimensions, and the coast's wobble, moved as they were. `js/terrain.js` and `js/game.js` read the island from it.
- `js/engine/texgen.js` is no longer a rule file. It paints, and reads the island from `WarIsland`, so the painted coast, the surf and the line a unit stops at are still one line.
- `js/fog-display.js` is new and not a rule file: the fog's colours, soft edge and canvases. `js/fogofwar.js` keeps the grid, who reveals it and what it hides; where the display is not loaded (a bare VM, a replay worker) the fog is kept the same and never drawn.
- The rules hash goes from `d13976c3e047f6dd` to `d0304003cd0c489c`. The harness hash is unchanged (`190f02de13942527`). By the fingerprint's rule, matches recorded from this build on are not comparable with earlier ones, although the game they play is the same; this is the one move the split costs, and later changes to textures or to the fog's picture will not move it again.

**What shows that nothing a match does changed:**
- The golden traces in `tests/sim/` were not re-recorded and pass: the opening economy, the 40 against 40 and the Wonder siege run to the same state at every checkpoint.
- Sixteen fingerprints taken on build 1187 and again on 1188 are identical: the island's dimensions, 4,096 samples of the coast, the table of where units may walk, and five generated maps, each on the 800 and the 1200 map. `tests/art-out-of-rules.test.cjs` pins twelve of them; `tests/rng.test.cjs` kept its three.
- **Tests:** `tests/art-out-of-rules.test.cjs` (the list of rule files, no rule file reads the painters or draws, the fog with and without its picture; fails on b1187).

After this build is pushed, `node tools/rules-checkpoints.cjs` adds the new version to `rules/checkpoints.json`, as after any rules change.

## Build 1148: what a model reads says "center", as its ids do (8 November 2026)

**Harness change; the harness hash moves.** In asp67's matches of 7 November DeepSeek V4.1 Flash wrote "Town Centre" in 21 reasons and all three closing statements. Nothing of ours says that: building ids, names and messages say `town_center` and "Town Center", and across all 324 recorded matches no model ever sent a `town_centre` id. But two pieces of model-facing text did use the British spelling: the `move_units` tile description ("the units go to the centre of that tile") and the move's result ("(centre of tile C5)").

**Now** both say "center", like the ids. The system prompt is unchanged (its command list shows parameter names, not descriptions), so the prompt version stays. The state schema's descriptions, the comments that said "town centre", a test message and one line of this file follow. Recorded model text is not touched.
- **Tests:** `tests/model-text-spelling.test.cjs` holds the default system prompt and the MCP tool definitions to American spelling (fails on b1147); `tests/move-units-tile.test.cjs` reads the new result.

## Build 1142: a command missing its required argument carries a code (1 November 2026)

**Harness change; the rules hash moves.** In asp67's match of 1 November (17:14, Strata against Hermes) Strata sent a `train_unit` with no arguments. It was refused with "train_unit requires "unitType" parameter." and no outcome code, so the Bench counted it as uncoded, which it cannot tell from a harness fault. The same held for `research_tech` without `techId`, and `build_structure` and `destroy_building` without `buildingType`.

**Now** all four are `missingParam` (class `reference`), with the action and the missing argument as its parameters. What the model is told is unchanged.
- **Tests:** `tests/missing-param-coded.test.cjs` (fails on b1141).

## Build 1141: a provider error that arrives as a 200 is the endpoint's failure, not the model's empty reply (1 November 2026)

**Rules change** (what a model is told and what goes on its record). OpenRouter answers HTTP 200 with `{"error": {...}}` and no `choices` when the model's provider fails. The harness read that body as a reply with nothing in it. In asp67's match of 1 November, Nemotron 3 Ultra (`:free`) got six of them, each back in 1–2 s with no token usage. Each was filed as the model's empty reply: a parse failure on its record, and "You returned an EMPTY reply" at the top of its next turn. Its closing statement was lost the same way and went on file as text `null`, error `null`.

**Now:**
- A 200 whose body carries an `error` and no answer is a failed request. It is counted as a network error, not a parse failure, and filed as `request_failed` with the provider's own message (and its name, when OpenRouter gives one). A `429` inside the body is a rate limit, as a 429 status already was. The self-heal, which drops replayed tool calls after repeated identical server refusals, does not count these: a provider having a bad hour is not a request the server cannot accept.
- A closing statement lost to one is on file as `provider error (<code>): <message>`. One that came back empty says so: `an empty answer (finish_reason …)`.
- **Tests:** `tests/provider-error-200.test.cjs` (all four fail on b1140).

## Build 1140: a harness still thinking over its turn is not "away" (28 October 2026)

**Rules change.** In asp67's match of 28 October (17:31, Strata against Hermes) every time-out was followed 1.5 s later by an "[AWAY]" for the same seat, sometimes two: seven rounds in all (Strata 4 of its 8 missed, Hermes 3 of its 10). Neither harness had stopped. Each had taken its turn and was still thinking over it when the round closed, so it had made no call for longer than a round, which is what b1139 took for "away". By construction every time-out turned into at least one more missed round.

**Now** the hub (0.3.2) tells the page when it hands a turn to the harness, and a quiet seat is away only when its harness never took the last turn sent to it. A seat still thinking is asked the next round like any other; the hub holds that turn, and the late `end_turn` answers "Too late … Your next turn is waiting", so it can still play the round with the time left. A harness that has stopped (OpenCode at its token limit) never takes its turn: it is away from the round after the one it missed, as before. With a hub older than 0.3.2, which does not report the hand-over, the rule is b1139's.

- **Tests:** `tests/mcp-pause-away.test.cjs` (the new case fails on b1139), `tests/mcp-seat.test.cjs`, `tests/mcp-hub.test.cjs`.

## Build 1139: an MCP seat that is paused hears so; one whose harness stops calling no longer holds up the rounds (28 October 2026)

**Rules change.** Two edge cases from asp67's match of 28 October (14:44), both with OpenCode:

- **A seat the user pauses.** Its harness was told nothing and polled "not your turn yet". A turn open at the moment of the pause stayed open: the harness's commands were answered "Queued … runs when the round closes", and none ran, since a paused seat is not settled and its answer is cleared on resume. **Now** pausing an MCP seat closes its open turn (cancelled by the harness, not counted against the model) and its hub answers every call with "Your seat is paused by the user: the match goes on without you, and nothing you send now runs. Call wait_for_turn: it hands you the next turn once you are resumed." Hub 0.3.1.
- **A harness that stops calling** (OpenCode ran into its token limit): every round waited the full 120 s for it, six rounds in a row. **Now** an MCP seat whose harness has made no call to the hub for longer than a round is **away**: it is not asked, the round does not wait for it, and each such round counts as missed, with "[AWAY] Your harness made no call to the game for longer than a round …" on file and in its next turn. Its harness's next call brings it back for the next round. A seat with a turn still out is never away: that turn ends by its deadline as before.
- **The results** leave the time a seat was paused out of its silence: OpenCode, paused for most of its last nine minutes, was "silent for the last 9 min".
- **Tests:** `tests/mcp-pause-away.test.cjs` (fails on b1138), `tests/mcp-hub.test.cjs` (a paused seat).

## Build 1137: explore with a named unit type sends that type or nothing (28 October 2026)

**Rules change.** An `explore` naming a `unitType` with none of that type free this turn used to send whatever stood idle and say so in brackets ("no idle "scout_cavalry" was free, so your champion was used instead"). Hermes wrote it into its own playbook as "the expensive one": its champions and crossbowmen walked off the line to scout. The harness was replacing the model's choice (asp67: refuse, send nothing).

**Now** a named type that the seat has none of answers `You have no "<type>" to explore with, so nothing was sent`, and one whose units are all scouting already this turn answers `Every "<type>" you have is already scouting this turn on an earlier command, so nothing was sent`. An `explore` naming no type still sends the farthest-seeing free soldier, as before.
- **Tests:** `tests/explore-named.test.cjs` (fails on b1136).

## Build 1136: units, towers and trebuchets carry their reach; the unit catalog carries the stats (28 October 2026)

**Rules change** (what a model is told; no rule of the game changed). In asp67's match of 28 October Hermes won its siege with trebuchets and quoted their reach as 80: the state carried no range for any unit, tower or trebuchet, and the trebuchet's 50 and 60 were only in the system prompt. asp67: the model should know what it has at its disposal.

**Now:**
- **"reach"** (how far it shoots, a priest: heals; only for a range of 3 or more, so melee carries none) on every unit in `friendlyUnits` (its own, research included), on every unit in `enemyUnits` (its type's reach for its owner's civilization; the owner's research is not visible), on towers in `friendlyBuildings` and `enemyBuildings`, and on the tower and both trebuchet sites in `buildings` (the engine the site becomes).
- **The unit catalog** (`units.trainable`, `units.blocked`) carries what a unit of that type trained now would have: `hp`, `attack`, `reach`, `sight` and `speed` (a worker is 1.0, the scale the trebuchet sites already used), from the civilization's definition with the seat's researched bonuses, as a unit gets them at spawn, and the sight the game gives it.
- The system prompt names the fields (`agents-rule-v112` → `agents-rule-v113`), and `game-state-schema.json` lists them. Its `enemyUnits` description still said "units currently in your sight, old positions are not kept", wrong since the unit memory of b1068: it now describes the memory.

## Build 1135: the system prompt says exactly when a remembered unit leaves enemyUnits (28 October 2026)

**Rules change** (what a model is told; no rule of the game changed). The prompt said a remembered unit "leaves this list when you look at its spot again and it is not there". The rule (`sweepUnitMemory`, since b1068) drops it only when its spot **has been out of the seat's sight and is then seen again** without it. A unit walking out of sight leaves at the edge of the seat's vision, so its spot usually stays in view, and it stays listed where it left, by design: that and `sightedAt` are what a seat extrapolates from. The sentence promised the opposite. In asp67's match of 27 October Hermes marched onto such a spot, found nobody, saw the archers still listed there, and concluded the listed position was a projection.

**Now** the sentence states the rule: "A remembered unit leaves this list when its spot has been out of your sight and is then seen again without it." Nothing else is added: what follows from it is the model's to work out (asp67). Prompt `agents-rule-v112`.

## Build 1128: trebuchets roll at 0.25 and 0.5 (27 October 2026)

**Rules change.** asp67: the trebuchets "take too long to traverse the map in a wonder scenario". A seat can build one at a staging point instead, so the faster pace is for engines left somewhere on the field when a Wonder goes up.

**Now:**
- `simple_trebuchet` rolls at 0.25 (was 0.16) and `advanced_trebuchet` at 0.5 (was 0.32). At the game's 3 map units per second for speed 1.0, that is 0.75 and 1.5 units a second: a quarter and a half of a worker's pace. The advanced engine stays twice as fast as the simple one.
- A formation with a trebuchet marches at its pace as before, so an army with a trebuchet now moves 56% faster.
- The unit and site descriptions say the new speeds, in all four languages. The system prompt does too (`agents-rule-v111`).
- **Tests:** `tests/trebuchet.test.cjs` checks the new speeds and the march pace they set.

## Build 1113: a formation standing for its trebuchet forms up without twitching (26 October 2026)

**Rules change.** asp67, with a screen recording of a running match: "Simple trebuchet catching up to the formation leads to this" -- a wedge whose soldiers twitch on the spot.

**What happened.** Replayed in asp67's match of 26 October (13:11), 48:50: a Greek wedge standing for its simple trebuchet, 18 behind. In one second ten of its twelve soldiers flipped between the standing and the walking pose 73 times. While a body stands for a trebuchet, a member within one rank of the lead stands and one further back walks in on b1110's ramp; a member walking in stopped as it crossed that one line, and its neighbours' separation nudged it back over, so it walked again: every step or two.

**Now** the line has slack: a member walking in stands once within half a rank of the lead, and one standing walks again only from two ranks back (`FORMATION_CATCH_UP`), more than a separation nudge moves it.

- Headless, a wedge forming up with its trebuchet 12 behind: 33 pose changes by 6 soldiers in one second before; now each soldier changes once, from walking in to standing.
- **Tests:** `tests/trebuchet.test.cjs` forms a wedge, a block and a line with the trebuchet behind; no member may change pose more than twice in 8 s, and all stand at the end. Fails on b1112.

## Build 1112: a building nobody is left to build is blocked by "builder" (26 October 2026)

**Rules change** (what a model is told). asp67: "seats that do no longer have a towncenter or villagers keep trying to build structures. I am assuming that the block condition does only include the necessary material but not the worker that is needed to build one?" It did: a building was listed as buildable by age, tech and cost, never by whether anyone could build it, and the seat learned otherwise only from "You have no workers to build ..." on every try.

**Now:**
- With no living worker, every building a worker builds, the Wonder included, carries `"builder"` in its `blockedBy`. A trebuchet carries it while the seat has no living engineer (only an engineer builds one).
- `"builder"` is a structural gate, like age, tech, host and alreadyBuilt: the entry moves to `buildings.blocked`. Workers or an engineer that are only busy do not block it; the executor's reply still says when none is free.
- The system prompt names the code (`agents-rule-v110`), and `game-state-schema.json` lists and explains it.
- **Tests:** `tests/builder-block.test.cjs`: with workers a tower is buildable and the trebuchet blocked by builder (no engineer); with none left the house, Town Center, tower, temple and Wonder are blocked by builder. Fails on b1111.

## Build 1111: a builder goes round a house between it and its site (26 October 2026)

**Rules change.** asp67, during the match of 26 October (11:37), with screenshots: two, then four workers "stuck at the edge of a building", "twitching front and back".

**What happened.** Replayed to the end of the saved match: four workers (two Roman, one Greek, one Egyptian), each sent to build, stood 3.66 to 3.69 from one of their own houses, inside its 4.5 clearance ring, walking 6 to 12 units in 10 s and getting nowhere. A builder walks straight at its site (State 4 in `updateWorkerTasks`), but b1110's push round a building read the unit's `targetX` to know where it was going, and a builder's `targetX` still held an old job's destination. Pointed elsewhere, the push did not fire, and the walk at a site behind the house and the push out of the ring cancelled, as before b1110.

**Now** the push reads where a unit really walks: an attacker its target, a builder its site, a repairer the building it mends, any other unit its move target.

- Headless, a worker sent to build a site behind a house, its old `targetX` pointing elsewhere: 2 of 60 stuck at 3.73 before, none now. Walks through the gap between two houses: none of 252 stuck, as with b1110 (25 before b1110).
- **Tests:** `tests/position-rules.test.cjs` adds the builder (fails on b1110). The economy golden `opening-economy` is re-recorded: the Persians have their seventh building up by 3:30, and a little less in stock after; the combat goldens are unchanged.

## Build 1110: no towers at an enemy Town Center, the trebuchet, and construction you can see and stop (23 October 2026)

**Rules change.** asp67, on the match of 23 October (Qwen3.8 Q2 against DeepSeek V4.1, build 1109): "While this is a smart approach, it is inherently unfair."

**What happened.** The Greeks walked a chain of 19 towers across the map, each going up within the cover of the last, and raised the last two 12 and 13 from the Egyptian Town Center. Replayed exactly:
- In the last quarter Greek towers killed 28 Egyptian workers, almost all at their own Town Center.
- Units from the Egyptian archery range "spawn under tower fire and die before they can act" (DeepSeek's own words).
- Egyptian food stayed between 0 and 95 for the last 15 minutes.
- Over the match, Greek towers killed about 161 Egyptians, more than all Greek units together (about 150).

Why it was unfair rather than strong:
- A tower went up in 12 s, inside one of the defender's 31-second turns.
- It could be placed anywhere.
- A site's damage was put back by its builder's next swing.

**Now** (asp67's rules):
- **No tower within 200 of an enemy Town Center, on that Town Center's side of the map.**
  - "Its side" means the spot is nearer that Town Center than any of the builder's own. A forward Town Center therefore cannot be planted to deny the other side towers at home.
  - The model is told why ("No tower may stand within 200 of an enemy Town Center on its side of the map."), and nothing is spent.
  - The rule applies to every seat: model, human and rule-based.
- **A tower takes 20 s to build** (it was 12).
- **A building still being built shows it.** Enemy buildings in the state carry `"state": "under_construction"` and `"buildPct"`, as last seen. Before, only Wonders did.
- **Damage to a site stays.**
  - A site's health now grows with the work, from 20% to full. It used to be lifted onto that curve every step, so a site with a worker on it could not be damaged at all.
  - A site finishes with the damage it took; an undamaged one finishes at full health, as before.
- **The trebuchet.** Siege Engineering is researched at the academy in the Bronze Age (150 wood, 100 gold; every civilization). It unlocks the trebuchet, a building a worker builds in 20 s.

  | | Simple (`trebuchet`) | Advanced (`trebuchet_advanced`, from the Iron Age) |
  |---|---|---|
  | Cost | 100 food, 200 wood, 100 stone, 50 gold | +20% (120, 240, 120, 60) |
  | Health (flat, no age or civilization multiplier) | 200 | 400 (both doubled from 100 / 200 by asp67) |
  | Range | 50 (a tower: 18; 27 until asp67 widened it, see below) | 60 (32.4, then 70, before) |
  | Damage | 150 every 6 s | 200 every 6 s |
  | Watch | 120 | 144 |

  - It throws only at the nearest enemy tower or tower site in reach: never a unit, never another building, never the worker building a site.
  - A loaded engine waits loaded, so a tower begun in its reach is hit at once.
  - It sees 20 around itself, and 20 around each enemy tower within its watch, and nothing else of what lies between.
  - It is never upgraded on age-up.
  - A hit on a tower is the tower owner's alarm like any other, so local soldiers ride out at the engine. Units are its counter; towers cannot reach it.
- **Trebuchets roll, and engineers build them.**
  - asp67: "The later variant has wheels, let's make it movable."
  - Then, after seats kept waiting for a standing engine to move: "add wheels to the simple trebuchet and let it move at the speed of the advanced trebuchet and double the speed of the advanced trebuchet."
  - A finished trebuchet site rolls off, where it stood and with the damage the site took, as a unit on wheels:
    - `simple_trebuchet` at 0.16, a fifth of the slowest unit;
    - or `advanced_trebuchet` at 0.32, from a `trebuchet_advanced` site.
    - asp67 doubled both speeds after testing (from 0.08 and 0.16).
  - In the Iron Age the seat chooses per build (asp67: "a basic trebuchet is cheaper and might be the better choice in some occasions"). The site's type decides the engine, never the age, and Siege Engineering unlocks both. The advanced site needs no research of its own.
  - Both join move orders and formations, taking a ranged slot. They throw only while they stand, and stay loaded while they move.
  - They have no attack of their own, so they never fight, and auto-defense never drafts them.
  - They take no population (decided by asp67). Engineers and workers repair them; priests do not heal them.
  - No tech reaches them, and they keep no seat alive. Their watch rides with them.
  - A move or attack order that names no units leaves them behind, as it leaves workers: at 0.16 they would hold any army they were swept into to a crawl. Named by id or type, they go.
  - attack_target naming only trebuchets is refused with what a trebuchet does instead.
  - The speeds are in the prompt, in the unit descriptions, and in the buildable entry (`becomesUnit`, `speed`).
- **The engineer** (asp67: "a weak melee fighting class but can build trebuchets ... a part of the natural formation").
  - Siege Engineering's description now says it "allows training engineers, who can build trebuchets".
  - The engineer: 50 food and 20 wood, a militia's price; 1 population; 50 health, attack 4, speed 1.0. It cost 50 food, 30 wood and 20 stone until asp67 cut it ("since so many engineers die to towers since seats need to learn how to build the trebuchet building site somewhere with a safe approach, let's remove the stone cost from the engineer and make him the same price as a militia").
  - It is infantry, so it fights, takes infantry techs and counts as military, and marches in the rear ranks with the priests.
  - It is the only builder of a trebuchet ("can build and repair trebuchets on site": its description, its prompt line, and a `role` in the model's trainable entry).
  - build_structure sends the nearest free engineer. It leaves its formation, builds, and walks back to its slot; while away, its formation neither fights with it nor waits for it.
  - Without one: "only an engineer builds a trebuchet ... Train one at the academy". A villager never builds a trebuchet, nor takes one up as an orphaned site.
  - Engineers and villagers both mend trebuchets.
  - Its model: a team tabard under a leather apron, a mallet in hand, a beam on the back.
- **A formation besieging a tower with a trebuchet does not charge it** (asp67: "make sure that until the trebuchet is destroyed, the formation does not charge into the tower to be annihilated"; "the soldiers need to stand at the trebuchet to defend it").
  - While an attack order's target is a standing tower and a trebuchet of the group lives, the group forms up around its trebuchets. That is at least 6 beyond the tower's reach, on the line from where the order started. Each trebuchet takes a slot 2 inside its own reach.
  - No member takes a tower as its target, and a tower's arrows send nobody at it. Mobile attackers are answered as ever, and the trebuchet is a member, so attacks on it are answered by the soldiers around it.
  - With the trebuchets gone, the order is the tower again, and the group goes in from the stand-off.
  - A tower target is now followed whether seen or not: it stands still, and it shoots farther (18) than a soldier sees (15).
  - The prompt says so.
- **A trebuchet site no one has worked on is unseen by the enemy** (asp67, watching one seat destroy the other's sites again and again, a 20-health site dying before its builder arrived).
  - Until the first swing it is in no other seat's state, so it cannot be named for attack_target, even by a guessed id.
  - It is not picked by their soldiers or their attack orders passing by ("make sure that an attack order in the vicinity does not attack the building site coincidentally").
  - It is not in their contacts, and not in the human player's fog.
  - From the first swing it is a site like any other, and can be fought.
  - Spectators see it throughout.
- **A stone does its damage where it lands** (asp67: "the tower registers the damage at the moment the boulder leaves the trebuchet not at the moment it hits the tower ... the trebuchet could be destroyed in between so it still needs to register").
  - A throw puts a stone in the air.
    - It leaves the sling 0.38 s into the swing.
    - It flies max(0.6, distance/24) s at the normal speed. That is 1.5 times the first boulder's pace, as asp67 asked.
  - The stone's damage, the tower owner's alarm and any kill credit all come when it lands.
  - It lands even if its trebuchet was destroyed meanwhile, credited to that engine. On a tower already fallen it lands on nothing.
  - The drawn boulder flies on the same simulation clock, so it touches down on the damage's tick and stops when the game is paused.
- **The throw is drawn** (presentation only; asp67: "Trebuchet is shooting an arrow, not a stone ... The arm of the trebuchet is not moving"). A trebuchet rests cocked: counterweight up front, the arm down and back, the stone in its sling on the ground behind. When it throws, the arm swings up and over the axle; the stone leaves the sling near the top as a round boulder on a high arc, and the arm sinks back to reload, with the stone back in the sling once it is down.
- **Both engines turn to their target as units do.** The rules record what each aims at; the renderer turns it with the units' steering rule. Each carries its flag on the front-left of its frame, so the flag turns and travels with it. The axle is in the owner's colour, and the ground runner other buildings carry is gone.
- **Info cards.** A clicked building now shows:
  - for a site, how far along it is;
  - for a tower, its volley and range;
  - for either trebuchet, its engine, throw, range and watch.

  Before, every building card showed only a name and health.
- **Defenders go home** (asp67: "retaliating units need to return to their origin from where they started the retaliation after eliminating the threats, except if an order has changed their target location").
  - A soldier drafted by auto-defense remembers where it stood, or where it was walking to.
  - When the threats are gone it walks back there. It used to march on to the rally point at the attacker's position and stay.
  - A new order in between (a standing order, or any order that re-tokens it) cancels the return.
  - Workers already went back to their jobs; formation members already go back to their slots.
  - An engineer attacked at its trebuchet goes back to the job instead (asp67: "after retaliation, the engineer needs to return to building the trebuchet"). The draft used to clear its job, so after the fight it stood idle by an unfinished site. One marching in a formation already took its job up again.
  - An engineer is no longer flagged as building while it fights or once it is off the job (asp67: "it is literally standing in the open still showing the building animation 60 units away from the build site"). The flag drives the building pose, and nothing cleared it.
- **Formations catch up the right way round** (asp67: "unit approaching formation ---> <--- Formation: neither should slow down; only when <--- moving formation <--- unit approaching formation, the formation needs to be slower than the approaching unit").
  - A member already past its own slot, walking back to meet the body, was taken for the formation's lead. It was held to 60% of the pace while the whole body was released to its members' own speeds, out of step.
  - Now it walks at its own speed and slows nobody.
  - A member catching up from behind finds the body at 60% of the slower of the march's pace and its own speed. One slower than the pace (it joined later) never closed the gap before.
- The rule-based seats do not research Siege Engineering (they build no trebuchets), and they obey the tower rule.
- "Explore Civilizations" shows the simple engine on wheels in the Bronze Age, and both side by side in the Iron Age, plus the engineer in the roster.
- **From asp67's 4-seat match of 23 October (22:12, Egypt's Wonder at 93 min):**
  - **A trebuchet site is never left without an engineer.** A Viking site stood at 86% for the last 45 minutes after its engineer fell, showing 1 s to go, while a newly trained engineer idled 25 away.
- **Battles and lost buildings stay in the state for two minutes of match time** (asp67's match of 24 October). The window was counted on the simulation's clock, which runs ahead of the match's: about 3.7x at 2x speed there, so a fight was dropped 33 s after its last blow. Replayed exactly, the Greek simple trebuchet killed by a Maya tower and the Viking one killed by Greek militia were both recorded, and both dropped before their owners' next turn, 50 s later; neither owner was ever told. Any fight that ended early in the gap between two turns went the same way, trebuchet or not. `recentLosses` (lost buildings) had the same fault. Both now count match time. With entries living as much again longer at speed, the cap on battles held at once goes from 8 to 16.
- **Any formation with a trebuchet leaves towers to it** (asp67, on the match of 24 October, 23:14: "formations charging the tower when the treb is ordered to attack"). The stand-off held only an attack aimed at a tower by its id. An attack-move to a point 25 from a Greek tower, three advanced trebuchets in the group, was shot at, and the whole group charged the tower and died at its foot. Now, while a trebuchet of the group lives, no member takes a tower as its target or answers one, whatever the order; members in a tower's reach take its arrows. With the trebuchets gone, towers are fought as before.
  - The reply to attack_target on a tower with trebuchets in the order said "engaging ... they are already in contact range" while the army stood off. It now says they stand off out of its reach while the trebuchets throw, and attack it once the trebuchets have fallen.
- **Trebuchets reach 50 and 70** (asp67: "the defence draft allows for 50 unit range of a simple trebuchet, and 70 for an advanced trebuchet. that should give some room to fight around the trebuchet and reduce the chaos significantly"). They reached 27 and 32.4: a simple trebuchet stood at 25 from a tower that reaches 18, its soldiers at no less than 24 -- a band of 1 for a formation four ranks deep, against engagement ranges of 48 and 64. Now the engines stand at 48 and 68, the soldiers beside them, with 30 to 50 of room outside the tower's reach; the automatic defence still drafts from 90 round a hit unit. The prompt's siege paragraph gives the new reaches.
- **The advanced trebuchet reaches 60, and a guard defends what is yours round its post** (asp67: "I want units on hold to stay on hold, but units on guard to guard units and buildings. So if we change the range of an advanced trebuchet to 60 it would hold at 58 and be inside the new guards range which I would set to 60. What iron age price buys then is a faster sturdier trebuchet with more time on target until the enemy can retaliate.")
  - Measured headless before the change: four champions on guard or hold beside a tower never answered a trebuchet throwing at it, the simple one at 48 or the advanced one at 68, with targets any or military. Nothing of theirs was hit; a trebuchet has no attack, so it is not military; the automatic defence drafts only units without an order.
  - Now a group on guard, at its post, goes after any enemy unit that has damaged one of its owner's units or buildings within 60 of the post, from within 60 of what it hit, whatever its targets setting. A hit counts for 7 s, longer than a trebuchet's 6 s reload, and the attacker is seen meanwhile. Members answer it from any slot, then return to the post.
  - The distance to the attacker is measured from what it hit, not from the post: a post is seldom on the tower's spot, and an advanced trebuchet 58 from a tower stood 62 from the guards 4 beside it.
  - Hold is unchanged: each unit answers only within 19 of its own spot.
  - The move_units mode description says so for guard. The prompt's siege paragraph gives reach 60.
  - Headless: the guards set off about 8 s after the engine rolls off its site (its first stone lands), kill either engine and are back at the post 30 s later; the tower stands. On hold nobody moves.
  - **Tests:** `tests/trebuchet.test.cjs` adds both engines against guard and hold; without the rule the guard watched the simple trebuchet unharmed (fails). The advanced engine's range assertions are 60.
- **A unit pressed against a building on its way past goes round it, the short way on its own side** (asp67: "did you fix the path quirk?", then on the match of 25 October, 22:00, at 62:16: "a greek Phalanx and Crossbowman get stuck at a tower. One tries to round the tower to the left and one to the right each nudging each other back again in an endless stalemate, preventing the formation from advancing").
  - Building clearance pushes a unit straight out from the building's centre. A unit walking into the ring slid round only by the sideways part of its own step: none for one walking dead at the centre, which stood about 3 from it for good (found in the guard probe: a guard on the far side of its tower never left), and the wrong way for one aimed a few degrees across the line.
  - Traced step by step in the 62:16 replay: both units 3.8 from their own tower, inside its 4.5 ring, each step's walk cancelled exactly by the push. The phalanx aimed 5 degrees to one side of the tower's centre, the crossbowman (on its formation lane) 12 degrees to the other, so each slid toward the other, and their separation held them there for the rest of the order.
  - Now a unit inside the ring, walking into it toward a point beyond the building, is also pushed round it as hard as it is pushed out: on its own side of the line from the building to where it is going, the short way. No unit on the other side of that line takes it, so none cross into each other. Exactly on the line, a fixed side.
  - Only on the way past a building: a unit headed for the building itself (a worker bringing its load to the Town Center) still stops at its edge.
  - The first draft (b1110, the same day) slid only units within about 3 degrees of the centre line; it fixed the dead-centre case and not the pair.
  - Measured: a champion marching through a tower got past after 8.3 s to 5 s from 0.001 to 0.1 off the line, never exactly on it; now in 2.5 s in every case. A guard body of ten around its own tower sent to a post past it: 17 of 36 (12 seeds, three shapes) left a unit at the tower's back with the first draft; none now.
  - **Tests:** `tests/position-rules.test.cjs` marches a champion dead-centre through a tower and 0.3 off it, and sends ten guard bodies past their tower (fails on the first draft). The three combat and economy goldens are re-recorded. The 40-v-40 ends as before. The siege still ends with Egypt out at 70 s, the attackers with one crossbowman and three heavy cavalry fewer. In the economy the Persians have one more research done at 6:00, and a little more in stock.
- **A trebuchet besieges a tower it meets on any move, also on the way to besiege another** (asp67, on the match of 25 October, 22:00, at 72:10: "trebuchet did not stop to attack a tower. I think we should change it so that the attack order mechanic works for move unit orders as well, since a trebuchet cannot really retaliate against a tower", and "If it only stops on towers it already knows when it starts moving, a trebuchet is a waste of resources").
  - Replayed: two Roman advanced trebuchets on an attack_target had taken up the siege of a Greek tower on their way, and marching to its stand-off they rolled past a second Greek tower at 4.7. Once a tower was the order's target, no other was looked for, until it fell.
  - The search was never limited to towers known at the start: it runs every scan, and a tower counts when discovered or in sight, the trebuchet's own tower watch included.
  - Now, on the way to besiege a tower, one nearer the engines that comes within SIEGE_NOTICE (6) beyond a trebuchet's reach is besieged first; the order goes back to the first after it falls, and then to its point (a stack of where to go back to). Once the engines are throwing at their tower, nothing draws them off it.
  - On every move but a scout's: march as before, and guard, hold and patrol while they travel; a guard or hold at its post keeps it. Scout starts no fight.
  - The move_units and attack_target descriptions say so.
  - **Tests:** `tests/trebuchet.test.cjs` adds an attack on a far tower with a second on the way (the second becomes the target and falls first, the trebuchet never in its reach, then the first falls) and a guard move past a tower (besieged, then the order is its post again and the group marches there); both fail on the old rules. The test of a formation that leaves a tower shooting it to its trebuchet now uses a scout order: guard, which it used to escape the siege, now besieges.
- **Formation members catch up on a ramp, not a switch** (asp67, on the match of 25 October, 20:37: "a formation forming close to a trebuchet turns into a jitter dance until they form and stand to wait for the trebuchet").
  - Traced step by step in the replay: a Persian archer marched beside its trebuchet in a body held to 0.096 (60% of the trebuchet's pace, the engine 3.1-3.5 behind, under the 4 that makes a body stand). It stood at the edge of "in place", 1.0 behind the lead; its neighbours' separation shoved it across that line, and it ran one step at its own 1.1 -- eleven times the body's pace -- and was in place again. Every 6 steps (0.3 s), and so did every member near the line.
  - Now a member behind the lead runs at the body's pace plus a share of the difference to its own speed, in proportion to how far behind it is: none at the lead, all of it 2 behind (`Game.FORMATION_CATCH_UP`) and further. While the body stands for a trebuchet, a member within a rank stands with it (a ramp toward a lead that does not move would inch it on for ever); one further back closes on the ramp.
  - Headless, fourteen soldiers marching in a block with a simple trebuchet: 2,983 lurching steps (a step over four times the body's) in 200 s before, none now; the body arrives a little further on. A line had 3, none now.
  - **Tests:** `tests/trebuchet.test.cjs` adds the march (1,244 lurching steps on the old code in 80 s; under 20 required, none now). `tests/standing-orders.test.cjs`: a member 0.02 behind the lead now runs a hair over the march pace (1.006 for one of speed 1.5), not exactly at it. The combat goldens are unchanged.
- **An attack on a tower moves on to the next** (asp67: "a trebuchet with an attack order and more than one tower in sight stops after destroying the first target ... if a tower is destroyed and another is within viewing distance, switch to that tower next"). When the tower an attack_target named falls, a formation with a trebuchet takes up the nearest enemy tower in sight within its trebuchets' watch (120 / 144), as soldiers go on to the next building.
- **A formation with a trebuchet besieges the towers in its way** (asp67, with a screenshot: forty soldiers attack-moved to buildings, "the trebuchet following them even driving through the firing range of the tower. All units kept attacking buildings while being decimated by the tower until finally they turned on the tower"; and "that should also be true when on march, the trebuchet picks up a tower in reach on route ... translating the order to a siege situation until the threat is dealt with and then returning to the regular attack order").
  - On a march (move_units march or any attack_target) with a living trebuchet, a known enemy tower (discovered or in sight) that covers an attack-move's point within a trebuchet's reach, or comes within SIEGE_NOTICE (6) beyond a trebuchet's reach of where it rolls, turns the order into a siege of that tower: the stand-off of an attack on the tower by id, from where the group stands. Once the tower falls the order goes back to its point, or the target it was attacking, and takes up the next tower the same way. Scout, guard, hold and patrol keep to their own rules.
  - While besieging, nothing inside the tower's reach draws a soldier in but what attacks it: in the test the house beside the tower had.
  - The attack-move reply names the tower when it is known at once; ordersInProgress carries "besieging" and "then" while a siege taken up on the way lasts; both tool descriptions say so.
- **Formations with trebuchets march as formations** (asp67: "currently they look like a flock of hooligans not a formation"). Measured headless with nine soldiers and two simple trebuchets:
  - Every trebuchet of a tower siege got the same slot, at its reach minus 2 on the line of approach, which was also the middle of the soldiers' formation: the engines stacked on one spot and shoved the soldiers about. In a plain march they were packed into the archers' ranks at a soldier's spacing of 2, though an engine is several times a soldier's width.
  - The body stopped for a trebuchet the moment it fell half a unit behind its place and set off again a moment later: twelve stops and starts on one approach to a tower.
  - Trebuchets alone in a screen got no slots at all (the 4-seat match of 25 October, 15:44): the screen shape returned early for a body without both melee and shot, before the trebuchets' row was placed, and told the seat "no ranged units, so it is a single rank". It now notes that and goes on, and says nothing when the body is engines only.
  - Now a formation's trebuchets march in a row of their own, SIEGE_SPACING (7) apart, SIEGE_GAP (5) behind its last rank, for all four shapes. At a tower they stand side by side on an arc just inside their reach, and the soldiers form up beside them, level with them and out of the tower's reach plus 6, on the side they already are: the infantry and the engines march abreast and neither passes through the other. The body waits for a trebuchet only once it is FORMATION_SIEGE_WAIT (4) behind, until it is back in place.
- **Replays run at the match's own normal pace** (no rules change). Exact replays of both b1110 matches of 24 October drifted, at steps 117000 and 138400. The live game's normal pace (`Game.NORMAL_SIM_SPEED`) is 2 since build 1020, and the bench realm builds its world at 1. This build added the first rule that reads the constant, the flight time of a trebuchet's stone, so in the replay every stone landed in half its live time and the defenders reacted early. Replayed at 2, every input of both matches re-simulates with every hash matching. `WarResim.spec` now takes the pace from the header (`normalSimSpeed`, recorded from this build on; before it, the Wonder pace, which starts equal to it), and `transcript-replay.cjs` builds its realm at that pace. The in-browser re-simulation was not affected: it loads the game as the page does.
- **A formation waits standing for its trebuchet** (asp67: "the formation walks so slow that it looks comical since they walk even slower than the trebuchet ... would it not be smarter to have the army just stand still until it caught up and then move along with the treb instead?"). The formed-up part of a body eases to 60% of the slower of its pace and its stragglers' speed so they can close up; behind a trebuchet at 0.16 that was 0.1, slower than the engine, and the gap closed at 0.064. With a trebuchet among the stragglers the body now stands until it is in place, closing the gap at its full speed, and then marches on with it at the shared pace. The waiting units are drawn standing, not walking on the spot. Other stragglers are waited for as before.
  - The replies to move_units and attack_target say so (asp67: "make sure the model facing tool reply reflects this"): a paced order with a trebuchet behind the rest adds "The others stand until simple_trebuchet #N has caught up, then march at its pace." Its "~Ns to arrive" was already the whole march, set by the trebuchet as the slowest member.
- **A formation spread over the map fights where its members are** (asp67, the same match, Greek move 136: "only one phalanx was at site and attacked the treb ... While the Maya warrior was standing idle the entire time. Only once the treb was destroyed, it joined the fight").
  - What happened: a Maya champion held at its post 13.5 from a Greek phalanx attacking the trebuchet beside it. Its hold order covered three more units still walking from home, ~700 away. A formation judged "near" from its centre: the centre lay far from the fight, so the phalanx was out of the leash. In the one scan the champion did take it on, the fight's anchor was set to that same centre, the leash measured from there released the phalanx, and the champion stood idle until the trebuchet fell.
  - asp67's guess was close: a hit on any unit, the trebuchet included, is answered by that unit's own formation, by the automatic defence for units on no order, and otherwise only by what another formation's own scan finds near it. That scan was what failed here.
  - Now "near the group" means within reach of its nearest member, and a fight is anchored at the middle of the members near it. For a group standing together both are the same as before: every recorded battle trace is unchanged.
- **Engineers ignore towers** (asp67: "engineers ignoring the towers sounds reasonable" ... "an engineer approaching a formation and taking tower damage must then also not trigger the formation's retaliation. Else the entire formation leaves the build site and charges the tower to get wiped"). Replayed exactly, asp67's match of 24 October (17:24): an engineer with its trebuchet 52% built was hit by a Greek tower, dropped the site, attacked the tower and died; another, its trebuchet done, did the same.
  - A tower's arrows on an engineer, or on the trebuchet site it is building, now start nothing: the engineer does not turn on the tower and keeps building, its formation is not set on the tower, and the automatic defence drafts nobody against it. Hits from units are answered as before.
  - The site is included because towers shoot sites since this build: their arrows on one drafted the idle soldiers nearby against the tower.
  - Not changed (asp67): a marching trebuchet does not stop for a tower in its reach, and nothing else steers it.
  - The prompt's siege paragraph now ends "An engineer finishes its trebuchet before following orders, unless a unit hits it." (asp67; it said "unless it is hit itself").
- **The context a seat is given is the context it gets** (asp67's match of 24 October, 21:12: both seats set to 32,768, prompts up to 32,959 tokens; it only worked because both servers have larger windows. On a real 32k server the request is refused, the turn is lost, and the budget shrinks to 70% for the rest of the match).
  - The estimate missed two things: the tool schemas sent with every request to a seat that calls tools (about 3k tokens), and the replayed tool calls of past turns with their per-call answers (a past turn really costs about 650-850 tokens, against the ~450 counted). Both are counted now.
  - No fixed characters-per-token figure is right for every tokenizer, chat template and the four languages a seat can play in (asp67). Every reply reports the prompt tokens the request took; the ratio to our estimate of that request scales every later estimate for that seat. It rises at once when we underestimated, so the next request fits, and eases down slowly.
- **Fewer history jumps, with a floor** (asp67: optimizations that help every user's endpoint, not ours). The rolling history keeps its start so a server can reuse its cache, and when it outgrows its budget it jumps forward once, which recomputes the whole prompt. Across four matches of 24 October a jump turn took a median 5-22 s longer than its neighbours for DeepSeek V4.1 and 2-16 s for Qwen3.8 (the very slowest turns, 80-105 s, were long reasoning, not jumps).
  - A jump now leaves the window 40% full instead of 60%: room for half as many turns again before the next one, about a third fewer jumps.
  - It never keeps fewer than the newest three past turns, or as many of the newest as fit (asp67: a small context, or a token limit far under it, must still leave 2-4 former turns). Before, the only floor was one turn.
  - Where the budget holds no more than about three turns, the window moves every turn, as it did; nothing can keep both the turns and a fixed start there.
- **Two refusals say what happened** (asp67's match of 24 October, 17:24). An attack naming two archers and a trebuchet, the archers dead by the time it landed, was refused with "A trebuchet does not attack" alone; it now adds "(no longer yours or already dead: 53, 56)". A seat with no engineer left was told "no engineer is free ... all fighting or on a trebuchet already" when it sent build_structure or repair_building to its unfinished site; it is now told it has none and to train one at the academy.
- **An engineer on a trebuchet job shows it in friendlyUnits, in a formation too** (asp67's match of 24 October, 15:14). Members of a standing group carry no "action" (the group reports once in ordersInProgress), so a Viking engineer walking from its formation to its site looked like any member. The seat took the site for unattended and sent a second engineer from its academy 700 away; the first was shot by the Greek tower beside the site on arrival. A building or mending engineer now always carries "action": "building" or "repairing".
- **A built trebuchet behaves like a unit in formations** (asp67: "A built trebuchet needs to behave like a unit, so it needs to be added to formation ... The two main issues are the seat moving the trebuchet as a single unit leaving it unprotected and engineers walking alone not being able to defend the trebuchet once a tower takes damage and the entire town charges the trebuchet").
  - A whole-army order (move_units or attack_target with "units" omitted) takes the trebuchets along like any unit; they were left home and moved only when named, so seats moved them alone. A category still takes only its own category ({"siege": N} takes trebuchets).
  - A trebuchet built by an engineer from a formation joins that formation when it rolls off its site, with a slot of its own; a formation held to its slowest member is then held to the trebuchet's pace. Built by an engineer on no order, it stands alone as before.
  - The prompt's siege paragraph is asp67's own text: it "moves when you name it or as part of a formation", and "Damaged trebuchets are repaired by engineers and villagers"; the "20% dearer" and the crossbowman's speed are dropped. The "units" parameter now reads "Omit for the whole army, trebuchets included; workers are left out", and build_structure adds that the finished trebuchet joins the engineer's formation.
  - Both trebuchets have twice the health: 200 and 400.
- **What engineers are told, from asp67's match of 24 October (12:18, Vikings against Greeks)** ("It shows the problems with the engineer"). The Vikings lost six of seven engineers. Their trebuchets now threw: two Greek towers fell to them.
  - The prompt said "a trebuchet site nobody is building takes your closest free engineer within 40". The seat read it as "build_structure needs an engineer within 40", and walked each engineer from its academy to the front alone (about 700, 140 s) before placing the site; two died on the way. The sentence now reads: build_structure sends your nearest free engineer from any distance; a free engineer within 40 takes over a site whose engineer fell.
  - The build_structure reply said "leaves its formation to build it ... and returns to its place after" for every engineer. One trained at the academy has no formation and simply stayed by its finished trebuchet, 20 from a Greek tower, until it was shot. Now an engineer on no order is told "walks there from (x, z) to build it ... and stays by the trebuchet after". The tool description says the same.
  - The engineer clause in the prompt now says the job is interrupted only when the engineer is hit itself.
- **train_unit for a trebuchet points to build_structure** (asp67's match of 24 October, 13:31: a seat asked train_unit for "trebuchet" and got only the training list). A building id now adds `"trebuchet" is a building: place it with build_structure, and your nearest free engineer builds it` (any building gets the first half). simple_trebuchet and advanced_trebuchet get `is not trained: it is what a finished "trebuchet" site becomes ...` instead of "no finished building can train it", whose list of training buildings also gains the academy (engineer).
- **No more trebuchet-site deadlock** (asp67: "Many times, while the trebuchet site is set, the enemy builds a tower right next to it. Creating a deadlock situation"). Towers could not touch a site, and the engineer could not build under the tower, so neither side could resolve it.
  - Towers shoot trebuchet sites in their reach, begun or not. A tower sees an unstarted site, which stays hidden from everything else.
  - A trebuchet site starts at 0 HP (0.01, shown as 0%) instead of 20%, and grows to full health with the work.
  - A site destroyed before its engineer adds the first hit point costs nothing: it is paid on placing, as every building is, and paid back in full if it falls before work begins; recentEvents says so. A first draft took the cost only when work began. The seat saw its resources untouched, spent them, and the site was given up at the engineer's first stroke (asp67: "the first stroke with his hammer did not build but destroy his civilization's trebuchet building site").
  - The build_structure reply and tool description say an enemy tower in reach destroys the site and that an unstarted one is paid back. Your own placement works the same way.
- **Engineers finish trebuchet sites first** (asp67, with a screenshot: "Engineer is not leaving formation to build the trebuchet"; then: "Engineers should always finish build sites in their vicinity first before anything else, except retaliation", "not build sites already being built ... The closest engineer not already building starts to build. No extra order needed. But an engineer can be sent to a trebuchet build site with a repair or build order").
  - What happened: the army's next order (bare, or `{"infantry": N}`) swept the engineer back into the formation as an infantryman, dropped its job without a word, and the site was never begun. Headless, every bare or category order did it, in the same turn or the next.
  - An order that takes an engineer on a trebuchet job (bare, by category, or by id) now leaves it on the job: it joins the order's group and takes its slot when the trebuchet stands. The reply says so: "engineer #7 finishes its trebuchet first, then joins this order".
  - A site no engineer is working, or coming back to after a fight, takes the closest free engineer (not building or mending, not fighting, not walking home from a defence) within 40, whatever its order. This covers the orphaned Viking site. An earlier draft also sent an idle engineer at any distance; in asp67's match of 24 October every engineer the Vikings trained then walked from their academy to their site in the Greek base, 550 away, and died there, four in a row and none of them ordered. From further than 40 an engineer goes only when ordered.
  - A site already being built gets no second engineer unasked. build_structure at your own unfinished trebuchet sends one more engineer and places and pays nothing; repair_building at a trebuchet site's coordinates sends free engineers to build it. Both tool descriptions say so.
  - Only a hit on the engineer itself interrupts the job, and it goes back to the site afterwards (asp67: "An engineer actively building a trebuchet while not taking direct damage should finish the build first, before joining the tower retaliation event"). Headless, a tower that shot the soldiers beside a building engineer pulled it off the site and onto the tower, where it died: on its own through the auto-defense draft, in a formation through the group's retaliation, which (unlike the group's follow-up scan) never skipped a busy engineer. Both now pass over an engineer that is building and has not been hit in the last 4 s, the window auto-defense itself uses.
  - The prompt's siege paragraph adds one sentence on this.
  - Who works on what is unchanged and was checked again (asp67: "engineers only build trebuchets, nothing else, villagers build everything except trebuchets. Engineers and villagers can repair trebuchets, buildings can only be repaired by villagers, that includes towers"). repair_building on a building with only engineers free now adds "Only villagers repair buildings; engineers mend trebuchets only." to its refusal, which said only "all are constructing".
  - **An attack to a point paces itself to the trebuchets it names.** The Vikings named their advanced trebuchet in an attack_target to the Egyptian Wonder with matchSpeed; the reply said "all marching at 1 (engineer pace)", and the army arrived with the trebuchet 150 behind. That branch shaped and paced only the fighters; it now shapes and paces fighters, priests and trebuchets as one body, as the attack-by-id branch already did.
  - **The replies say which trebuchets go along.** Neither attack reply counted or named them; each now ends with e.g. "advanced_trebuchet #92 goes with them; a trebuchet throws only at towers."
- **The prompt keeps the world; the tools keep their own behaviour** (asp67: "Is there anything in there that is actually part of the tool description?").
  - What an action does now lives in that action's tool description: the engineer sent by build_structure, the reason text never choosing assign_workers' resource, a new move_units order replacing the old one only for the units it names, the siege stand-off of attack_target, and what "units" and "unitIds" take.
  - The system prompt's "VALID ACTIONS & PARAMETERS" and "PARAMETER CONSTRAINTS" blocks are gone for seats that call tools: their schemas already say all of it, and the copy was paid on every turn.
  - A seat answering in raw JSON gets no schemas, so its prompt carries the full action reference instead, generated from the same action table as the schemas (about 1,500 tokens), so the two cannot drift apart.
- **The broadcast Wonder countdown stays under the seat cards at Medium and Small UI size** (asp67). Its position is measured from the scoreboard in screen pixels but applied to a panel the UI size zooms, so it was shrunk a second time and rose over the cards. The measured offset is now divided by the UI size. The chronicle caption under the status bar had the same fault and gets the same fix.

**Tests:**
- `tests/trebuchet.test.cjs` adds the orphaned site (an idle engineer finishes it; one on a guard order is left alone) and the paced attack to a point. Both fail on the old code, the second with the match's own "all marching at 1".
- `tests/trebuchet.test.cjs` adds two trebuchets alone in each of the four shapes: two places at least 6.5 apart, and no single-rank note.
- `tests/trebuchet.test.cjs` adds two towers 45 apart: the attack on the first moves on to the second, both fall, no soldier enters either reach (without the rule it stops after the first); the data tests read 50 and 70.
- `tests/trebuchet.test.cjs` adds an attack-move to a house 10 from a known tower (named in the reply, besieged, no soldier in its reach, then on to the house; an undiscovered tower is not besieged) and a march passing 25 from a known tower (besieged, "besieging" and "then" in ordersInProgress, no soldier in its reach, then on; without a trebuchet nothing changes).
- `tests/trebuchet.test.cjs` adds a line formation with two trebuchets, marching and besieging a tower: two places 7 apart, the row behind the last rank, one start and no stop-and-go (without the row both engines got places 2 apart; without the margin the body stopped and started 12 times); the stand-off test now checks the soldiers stand beside the trebuchet, the nearest within 8 but none in its place.
- `tests/transcript-replay.test.cjs` adds the replay's pace from a header: recorded, from the Wonder pace, and 1 before build 1020.
- `tests/trebuchet.test.cjs` adds a line formation with a trebuchet starting 30 behind it: the reply says the others stand until it has caught up, and its time is the trebuchet's own; the body stands while the trebuchet closes, then marches on with it (on the old code it crept forward).
- `tests/trebuchet.test.cjs` adds the champion holding at its post beside a trebuchet, its three group-mates still at home: it fights the attacker (it stood idle on the old code).
- `tests/trebuchet.test.cjs` adds an attack-move with an advanced trebuchet to a point inside a tower's reach: shot at, nobody goes for the tower while the trebuchet lives (the old rule charged it 44 s in), and the group fights the tower once the trebuchet is gone; the stand-off test checks the new reply.
- `tests/trebuchet.test.cjs` adds a tower shooting a formation's engineer while its soldiers guard outside its reach (neither the engineer nor the formation goes for the tower; without the rule the engineer does), and one shooting an engineer building beside idle soldiers (it builds on, nobody is drafted).
- `tests/history-window.test.cjs` adds a 32k seat with 200 past turns answered with tool calls: the whole request, schemas included, fits the budget; told by its server that it takes 1.6 tokens per estimated token, the next request fits in real tokens with fewer past turns (fails with the old counting), and one lighter reply eases the ratio down, not at once.
- `tests/history-window.test.cjs` adds budgets holding about 3, 2 and 17 turns: never fewer than 3, 2 and 3 past turns once there are that many (fails with a floor of one turn); the jump test now expects the 40% refill.
- `tests/trebuchet.test.cjs` adds the attack refusal naming a dead archer, and the two "no engineer" replies.
- `tests/trebuchet.test.cjs` adds an engineer walking from its formation to its site, shown as building (its soldiers still carry no action).
- `tests/trebuchet.test.cjs` adds a trebuchet built from a formation joining it at the formation's held pace, and a following bare order taking it along; the health checks read 200 / 400.
- `tests/trebuchet.test.cjs` adds train_unit for trebuchet, house, simple_trebuchet and advanced_trebuchet.
- `tests/trebuchet.test.cjs` adds the reply for an engineer on no order sent from 300 away, and the prompt's new sentence.
- `tests/trebuchet.test.cjs` adds: a site at 0 HP, paid once on placing, built at full health; a site still built after its owner spent everything meanwhile; and an enemy tower destroying an unstarted site (paid back, with the event) and a begun one (not). The tower test fails without towers shooting sites.
- `tests/trebuchet.test.cjs` adds a tower shooting the soldiers beside a building engineer, on its own and in a formation: the engineer never joins and the trebuchet gets built (both fail on the old code: it walked to the tower and died).
- `tests/enemy-building-memory.test.cjs` adds a battle at 2x speed: still reported a minute of match time on (fails on the old clock), gone after two.
- `tests/trebuchet.test.cjs` adds an idle engineer 320 from an unworked site, which stays home (it fails with the any-distance draft).
- `tests/trebuchet.test.cjs` adds: an order of each kind (bare, infantry, ids, attack) taking an engineer on its job, which builds the trebuchet and then stands in the order's place; engineers marching past a site 30 off (the closest one builds it, alone), 60 off (nobody), and past a site already being built (nobody); and build_structure and repair_building each sending a second engineer, with no second site and nothing paid.
- `tests/trebuchet.test.cjs` also covers the engines rolling off as `simple_trebuchet` (0.16) and `advanced_trebuchet` (0.32).
- It also covers the engineer: academy training only after Siege Engineering; refused without an engineer, with no villager sent; the engineer's rear slot; leaving to build, the site built, and back in its slot; engineers and villagers repairing together.
- `tests/trebuchet.test.cjs` also covers the advanced trebuchet: the conversion (place, damage, facing, no population); no throw while it moves and a stone the moment it stands; a bare order taking it along (it used to leave it home); a named order taking it into a formation as ranged at its pace; the attack_target refusal; repair; no healing; no tech; no auto-defense draft; no seat kept alive; and its watch.
- `tests/trebuchet.test.cjs` also checks the unstarted site: an attack order sweeping past leaves it at full health (on the old code it was destroyed); it is not acquired, not known, and its id names nothing; and after the first swing it can be found.
- `tests/trebuchet.test.cjs` adds an engineer attacked at its site, once on its own and once from a formation: it fights back and the trebuchet still gets built. Without the fix, the one on its own never returns to the site.
- `tests/trebuchet.test.cjs` adds a siege, with each engine. Four warriors and a trebuchet are ordered at a tower. No warrior ever enters the tower's reach or targets it; the trebuchet stands within its own reach; its stones land; the soldiers stand at the trebuchet; once it is destroyed, they go for the tower. Without the stand-off they charged to 3.8 from the tower.
- `tests/trebuchet.test.cjs` adds a stone in flight: the tower is untouched until it lands; the trebuchet destroyed mid-flight; the damage still lands, credited to it. The older throw tests now wait for the landing.
- `tests/sim/behaviours.test.cjs` adds a soldier drafted to a raided house 60 away: it walks back once the raider falls, or goes where a later order sends it. Without the return it stays at the house. The golden `battle-40v40` is re-recorded: same counts, health and buildings at every checkpoint; only positions moved from 25 s on, as the defenders walk home.
- `tests/standing-orders.test.cjs` adds the two formation cases. Both fail on the old code: the joiner was held back, and the body walked at 1.08 against a straggler at 1.0.
- `tests/trebuchet.test.cjs` covers:
  - the tech in every civilization;
  - flat health, the tiers and the +20% cost;
  - no age-up morph;
  - one stone every 6 s at the nearest tower in reach, with units, other buildings and out-of-reach towers untouched;
  - a tower site hit at once, its builder not, and the damage still standing after 3 s more building;
  - the tower owner's soldier answering the engine;
  - the watch (the tower and 20 around it seen, nothing between, a tower beyond the watch not);
  - the tower rule (refused, allowed when nearer home or beyond 200, and a forward Town Center denying nothing);
  - the model's error with nothing spent;
  - construction progress in the state.
- `tests/vision-index.test.cjs` now includes trebuchets and enemy towers, so the vision index, `isVisibleTo` and `isPositionVisibleToAI` must agree on the watch circles.
- The golden `opening-economy` is re-recorded. Its summaries are identical to the last resource; only the state hashes moved, with the construction health.

**Prompt.** The system prompt and the tool descriptions changed (the siege paragraph, the engineer, guard, and the siege on the way), so `ARENA_PROMPT_VERSION` is `agents-rule-v109`. The tool-schema tripwire in `tests/prompt-budget.json` rises from 2660 to 3390 tokens (measured about 3230). README: the tower creep of 23 October and the trebuchet, with two pictures (`TowerCreep.jpg`, since replaced, and `Screenshots/Trebuchet.jpg`).

## Build 1104: a defence's priests come only from near the fight, and stand behind what they defend (17 October 2026)

**Rules change (auto-defense).** asp67: "At one point, two priests still walk over the entire map into a tower even though the healing target is long dead. Was that an order which would be legitimate or did they pick a healing target half a map away and started walking into doom?"

**Neither.** In asp67's match of 17 October (b1103), replayed exactly, with every change of the two priests' destination recorded:
- Rome's priests #26 and #29 stood idle at their temple, with no order.
- A Greek tower shot a Roman scout deep in Greek land, and the scout fought back.
- Auto-defense counted that as a defence on site. It sent every idle priest Rome had to the attacker's position, which was the tower's own coordinates. The two walked about 750 units across the map and died under the tower.
- Gemini saw them go and ordered them home "so they do not wander into enemy territory alone". The order landed after they had died.
- They never had a patient. Patient picks in that match were short: 102 of 111 within 24. The longest were 97, by a formation's priests during an assault on a tower their group was fighting.

**Before.** Auto-defense limits which soldiers answer a hit, by what was hit:
- a unit: the battle radius (90);
- a building: 1.5 times that;
- a Town Center: 2 times;
- a Wonder: the whole map.

The priest escort beside it had no limit, and it sent the priests to the attacker.

**Now:**
- Only priests within that same reach of what was hit are sent.
- They rally 6 behind what is defended, on the side away from the attacker, moved onto legal ground (clear of building rings). That is within healing reach of it, not at the attacker.
- A Wonder raid still calls every priest, as it calls every soldier.

**Tests:** `tests/sim/behaviours.test.cjs` adds a scout shot by a tower 15 off, with one priest 55 away and one at home about 180 away. The near priest is sent to a point behind the scout and outside the tower's range; the one at home stays.
- On b1103 the near priest's rally point is the tower itself.
- On b1103 the home priest walks out too.

The combat goldens `battle-40v40` and `wonder-siege` are re-recorded and end as before. The 40-v-40 changes only in positions. In the siege Egypt still falls at 70 s, and the attackers keep two more heavy cavalry.

## Build 1103: a tower that attacks a group is fought by the whole group; priests stop when their patient dies (17 October 2026)

**Rules change (standing orders).** asp67: "There is still some jojoing when a large group of units passes a tower and some get dragged into the fight." And: "Priests do not stop when their healing target died thus charging into towers all the time."

**What happened with the towers.** Since b1101 only the members inside a tower's firing range answered it; the rest kept to their order. But one member fighting is enough to halt the whole group. So a big army stood at the tower's edge, waiting. The few inside the range fought the tower alone, and the rest were drawn in one volley at a time.

A test case on the real engine: 34 units on an attack-move to a Town Center pass an enemy tower 12 off their route. The tower shot the three lead riders. The army stood at the tower for over 80 s and lost 18 of 34; the tower survived at 452 of 3050.

**Now** (asp67: "If a group gets attacked by a tower, the whole group retaliates. Only if units outside the tower's reach take damage from other units, they retaliate against the damage dealers first and when they are not taking any more damage, the first part of the rule takes hold again and they join the tower fight."):
- A member inside the tower's range fights the tower.
- A member outside it fights a mobile attacker of the group within chase reach first. With none, it joins the tower fight. Members farther than chase reach (64) are not pulled across the map.
- A tower stays the group's fight while it shoots, while a member stands in its range, or while a member is on its way to it. Once none of that holds for 4.5 s, it is let go (b1101).
- An attack order still does not seek out a tower that has not shot at it (b1102).
- The same test case: all 30 fighters take the tower, it falls in about 12 s with no losses, and the army marches on and razes the Town Center.

**Priests.**
- A priest without an order walks to the nearest wounded within 24. It used to walk on to where the patient had stood, even after the patient died, often under the tower that had killed it. In asp67's match of 16 October (b1100), four priests did this at 12408 s. Now the walk ends when the patient dies, is whole again or is within reach.
- A priest no longer walks to a patient who stands in an enemy tower's range. With an order, it does once its group is fighting that tower. It still heals anyone it reaches from where it stands. In asp67's match of 15 October, priests went from a dead patient to the next wounded under the tower.

**asp67's match of 16 October (b1102): Rome's Wonder run on the Egyptian pyramid.** Replayed exactly on its own build:
- Rome's 23-unit group, sent at the pyramid, passed a tower.
- The tower took them one to three at a time. Never more than three were on it at once, and the group's fighting flag flipped 16 times.
- All four priests followed a patient under the tower and died there.
- 26 Romans died in about 55 s, and the tower stood.

The same scene on this build, from the same match (on the new rules, so it drifts; Rome arrives with 13 units, not 23):
- All 11 fighters take the tower at once, and it falls in 10 s.
- 5 die to it.
- The rest march on to the pyramid, where Egypt's archers and champions stop them.

**Tests:** `tests/standing-orders.test.cjs`:
- The volley test, the beyond-sight test and the b1085 test get back their whole-group expectations from before b1101.
- The b1101 test now checks that a member 32 off, outside the range, joins the tower fight and stays in it while on its way.
- A new test checks that a tower nobody fights any more leaves the group's threats.
- Two new priest tests: an idle priest stops when its patient dies and does not walk under a tower; a formation priest does not follow a patient under a tower its group is not fighting.
- Each of these fails on b1102.

The combat goldens `battle-40v40` and `wonder-siege` are re-recorded. Both end as before. The siege army keeps one more heavy cavalryman; the 40-v-40 assault is wiped out sooner.

## Build 1102: an attack order leaves towers beside its route alone (16 October 2026)

**Rules change (standing orders).** asp67: "a tower is a purely defensive building not a productive one, a group passing a tower that is out of range and attacking barracks, or a town center is much more productive."

**Before.** An attack order engages enemy buildings within 48 of its route. Towers counted as such buildings, so a passing army turned on a tower that had never shot at it and lost time and men there. In asp67's match of 16 October, 15 of the tower pulls from outside the tower's range came from this rule.

**Now** a tower is no longer one of the buildings an attack order engages on its way. A tower is still fought:
- as the order's own target: an army sent at a tower attacks it;
- by the members standing in its range once it shoots them (a threat, b1101). An army that attacks buildings next to a tower still brawls with it.

**The same match replayed on this build** (on the new rules, so it drifts from the original once the first decision changes): 2 tower pulls from outside the range instead of 121 on its own build, b1100. Both are members of an order sent at that very tower, walking up to it.

**Tests:** `tests/standing-orders.test.cjs` adds an attack order passing a tower 28 off (outside its range of 18) with a Town Center 33 off. Before the fix the group went for the nearer tower; now it takes the Town Center. With the Town Center gone it leaves the tower alone, and sent at the tower it attacks it. The combat golden `wonder-siege` is re-recorded. It ends as before: Egypt falls at 70 s, the siege army one cavalryman fewer. Its buildings fall in a different order, as the attackers no longer open on the tower.

## Build 1101: a tower is fought only from inside its range, and every Wonder countdown is on screen (16 October 2026)

**Rules change (standing orders).** asp67: units still attacked towers they passed outside the towers' range, when members of their formation had been killed at that tower before, even after the fight there was over. It happened most in the Wonder phase.

**What happened.** A tower that shot a member joined the group's threats and never left them: it stayed marked "seen" for good, and the clean-up kept towers on purpose. Two things then pulled members onto it from outside its range:
- **The fallback.** With no mobile attacker near, b1085's `threatFor` sent a member to the tower ("join the target list again").
- **The eligibility check.** It took any threat with no distance limit. On a Wonder run, where threats are the only targets allowed, a member up to the chase limit away (~96) took the tower.

In asp67's match of 15 October (b1100), replayed on its own build: **47 times** a member took a tower from outside its range, all on attack orders, none with the tower as the order's target, every one with the tower in the group's threats, at 18–88 units.

**Now** (asp67: "join the target list of the formation again" means the formation's order, never the tower):
- A tower is a member's fight only inside its firing range (18), the test the tower shoots by. That holds in `threatFor` and in the scan's eligibility check alike. The order's own target is unaffected: an army sent at a tower still attacks it.
- Outside the range a member answers a mobile attacker, or with none carries on with the order.
- A tower drops out of the group's threats once it has not shot any member for 4.5 s (three volleys) and no member stands in its range. It stays known, seen or not, while a member stands in its range.
- The same match replayed on this build: 10 such cases instead of 47.
  - 6 are members a step outside the range in the very second the tower shot them.
  - 4 are an attack order engaging enemy buildings within 48 of its route, which attack orders do with any building.

**Tests:** `tests/standing-orders.test.cjs` adds a member marching past a tower that had shot its group, outside its range, after the fight. Before the fix it turned on the tower in 70 of 120 scans; now it never does and marches on. The b1085 test and five older tower tests are updated; their "towers" had a range of 1, so they only ever passed through the old fallback. The combat goldens `battle-40v40` and `wonder-siege` are re-recorded. Both battles end as before: the siege still falls, with one cavalryman fewer and slightly more health left.

**Every Wonder countdown on screen.** In the same match (15 October) Egypt and Rome raised Wonders 17 s apart, and both counted down. The status bar, the broadcast countdown and the analyzer's header each showed only the leader's, so the second was invisible. Now each shows one countdown per seat holding a Wonder, closest to winning first, in the seat's colour.
- The hold is the seat's own, so a civilization with two Wonders is one countdown, as asp67 asked.
- `UIManager.wonderHolds()` lists them; `TranscriptAnalyzer.wonderStatuses()` does the same from each seat's snapshots.

## Build 1100: benchmark results go by model name and the checkpoint actually served (14 October 2026)

**No match rules change.** asp67: the Benchmark page is for people running their own endpoints, where one address serving different models over time is normal. Results were grouped by the library entry's internal id. The DGX's FP8 and NVFP4, both served as `Qwen3.8` on port 8024 under one library entry, would have shared one row.

**Now a result belongs to the model name it ran under plus the checkpoint the endpoint served:**
- At the start of every benchmark the page asks the endpoint which checkpoint it serves, the way "Test connection" asks: the same address handling, authentication and /v1 fallback, waiting at most 6 s.
  - vLLM names the checkpoint behind its alias (`root`: `nvidia/Qwen3.8-Flash-Next-NVFP4`).
  - Ollama is identified by name and digest.
  - Others, Strata included, by their model id.
- The answer is recorded with the run and in its replay bundle (`served`).
- Results, comparisons and head-to-heads show "*name* · *checkpoint*" and split by themselves when a different model sits behind the same address and name.
- Under the model dropdown the page shows what the endpoint serves now. If it differs from the checkpoint the entry was last benchmarked with, it says so: "Serves X now; last benchmarked with Y. Its results get a row of their own."
- A run recorded before this build, or from a server that would not say, goes by its name alone and is marked "checkpoint unknown". Its model's history offers "Which model?" to set the checkpoint by hand (suggesting the one its entry ran with); the run then moves to that model's row.
- A library card's "📊 Benchmarks" opens the row of the entry's latest run. A model's history lists the same name's other checkpoints as links.
- Every key in the page's buttons now travels in a data attribute, so a model name with a quote in it can no longer break one.

## Build 1099: benchmark statistics that fit the scores, and a build filter (13 October 2026)

**No match rules change.**

**Intervals.** Until now every mean score got Wilson's bound laid over it, as if every run were win or lose. asp67's ten fog searches by the FP8 (scores 0.65–0.91) read 0.78 [0.47–0.94]. Now:
- Win-or-lose scores keep Wilson's interval.
- Graded and partial scores get Student's t on the scores themselves, clamped to [0, 1]: the same run now reads 0.78 [0.71–0.85].
- A single graded run reads [0, 1].

**Totals.** "All scenarios" was a pooled mean over runs, so whichever scenario ran most decided it. The 0.13 gap asp67 saw between the FP8 and Q2 totals was mostly that: different mixes of scenarios. Now:
- Every scenario counts the same, and the interval comes from the scenarios' standard errors.
- Win-or-lose scenarios carry a Bernoulli spread (Agresti), so two wins do not read as certainty.
- In **Models compared** the total covers only the scenarios every model shown has run ("All shared scenarios (k)").

**Head to head.** Each model is compared against the best, on runs matched by scenario and board orientation in the order they were run, so both faced the same boards. The table shows the mean difference with Student's t interval, plus how many runs each was ahead, behind and even. asp67's fog searches: Q2 against FP8, +0.05 [−0.02, +0.11] over 10 matched runs, ahead 7 / behind 3. Not yet a difference.

**Build filter.** Results and a model's history can be limited to runs from a chosen build on, so runs from before a fix (b1097) stay out of a comparison without being deleted. The choice is remembered in the browser.

`WarBench.meanScore`, `tInterval` and `balancedScore` are covered by `tests/bench-stats.test.cjs`.

## Build 1098: the model library from the Benchmark page, and back to where it was opened (13 October 2026)

**No match rules change.** Agreed with asp67: the library belongs where a model is picked, not on the landing page.
- The Benchmark page has "Manage library →" under its model dropdown, beside the saved-results link.
- What is filled in on the page (model, scenarios, runs, time limit, prompt) is kept for the return, and the dropdown then lists the library as it was left.
- The library's back button returns to the page that opened it, and says where: "← Back to the benchmark" or "← Back to arena configuration" (campaign setup as before).
- Coming back into the library from the Benchmark page (opened from a card's "📊 Benchmarks") keeps the library's own way back.

## Build 1097: two WAR Bench bugs found in the first real model runs (13 October 2026)

**No match rules change; benchmark results before this build are biased.** asp67's first real benchmarks (Qwen3.8 FP8 twice, the Q2 Strata once) exposed two bugs in the bench, neither in the arena.

**1. A unit explored once was refused for the rest of the scenario.** The executor's "already sent this turn" check (`_exploreTurn` against the seat's `turnCount`) relies on the turn count advancing, which the arena does per request (`startTurn`). Scenario episodes never advanced it, so every turn was turn 0:
- a named unit (`unitIds`) explored in an earlier round was refused with "already scouting this turn";
- the auto-pick never chose it again.

It cost the FP8 runs 2 and 10 commands and the Q2 run 7. Both models explore in scenarios to find things, and in "Hold the ford" they did it with archers from the hold. Now each round is a new turn for both seats. `tests/bench-scenarios.test.cjs` sends a scout again two rounds later; the test fails on the old code.

**2. A failed request left no trace in the bundle, so the replay fell out of step.** The recording fetch kept only requests that got a reply. A dropped connection or the ceiling's abort (the FP8's first run had two, in "Hold the ford") was missing, and `war-bench verify` then served every later reply one round early and reported the run as different. Failed requests are now recorded with their error (Node's `recordingFetch`, the browser worker's), and the replay fails them again at the same point.

**Bundles now carry the bench core.** Each bundle embeds `js/bench-core.js` (not part of the core hash, which stays the game's rules), and `verify` replays on that core in a context of its own (`Realm` takes a `core`). A later fix to the bench, like this one, can no longer make an honest old run look forged. Bundles from before this build have no core; verify replays them on today's and adds a note saying a difference may be the bench's rather than the run's.

## Build 1096: benchmark results you can browse, compare and open from a file (13 October 2026)

**No match rules change.** asp67 found no way to look at earlier results except through one model, and no way to load a saved file and look at it.

**The Benchmark page now has three views:**
- **New benchmark.** The Start button names the model it will run ("▶ Benchmark *model*"). The dropdown opens on the model benchmarked last, and asp67's second run, meant for the Q2 seat, ran on the FP8: every recorded request went to the FP8 endpoint.
- **Results.** Every model with saved runs, sorted by mean score, with model and endpoint, number of benchmarks and runs, and the last run. "Open" shows a model's totals per scenario and its runs. With two or more models, **Models compared** draws one bar per model for each scenario and for all scenarios together, up to six models. The bars use the dark categorical order (validated against the panel surface), with a legend and a value on every bar; hovering a bar shows its interval. A scenario a model has not run says so. The page opens on this view when anything is saved.
- **Open a file.** It takes a results file (`.json`, as "Save results" writes it) or a replay bundle (`.warbench.jsonl.gz`, unpacked in the browser, or `.jsonl`).
  - A bundle, or a results file with one run, is **shown** without being stored, and "Keep in this browser" stores it.
  - A results file with several runs adds the ones this browser lacks.
  - A bundle is read back into the same per-episode summary as a run made here: outcomes, scores, parts, notes, answer times, tokens from the recorded replies, and unanswered rounds. It is matched to the library entry with the same name, endpoint and model.
- Bundles recorded from now on carry the run's date and prompt version.

## Build 1095: the fog search grades how far the search went (13 October 2026)

**No match rules change.** asp67: a model that searches a confined area should score less than one that actually goes places. Measured on b1094, it did not. Four scouts on routes that never left the tiles around home scored 0.74–0.87, above scouts sent far without routes (0.51–0.58), because routes counted fully however short they were.

**Now the grade has four parts:**
- **Right units:** unchanged.
- **New ground** (was "spread"): unchanged.
- **Reach** (new): map tiles the search came to see at least 10 % of, beyond those seen at the start, per round, against 2 per round.
- **Waypoints:** the share of explore orders with a route, multiplied by Reach, so a route counts only as far as the search went.

| Played as (min–max over 8 orientations) | Grade |
|---|---|
| Four scouts on four separate routes (the reference) | 0.96–1.00 |
| Scouts sent far, no routes | 0.61–0.64 |
| One `explore` a turn, unit left to the harness | 0.50–0.58 |
| Scouts on routes, all within two tiles of home | 0.45–0.47 |
| All four scouts marched to one spot | 0.40–0.41 |
| Random valid moves | 0.25–0.42 |
| The whole army marched to one spot | 0.27 |

**Supporting changes:**
- Measures `tilesReached` and `times` (a product).
- `WarBench.tileFor(variant, label)` turns a tile with the board.
- The test policies are turned with each orientation, as the reference is; b1094's comparison policies were written for one orientation only.
- The page's "How it searched" table shows the four parts.

## Build 1094: a benchmark scenario graded on how the model searches the fog (13 October 2026)

**No match rules change.** This adds a new WAR Bench scenario family, `fog-search`, with `search-01` "Find the hidden camp". It is asp67's idea: finding something in the fog, the task most models struggle with. Whether the camp is found is luck, so it is never the score. **How the search was run** is.

**The board.** On the 800 map, 4 scouts, 4 archers, 4 militia and 4 warriors stand by the Town Center in one corner. An enemy barracks with a house (the camp) is hidden in the fog on the far side. The run has 12 rounds of 10 s and ends early at the round the camp is first seen.

**The grade** is the mean of three parts, each from 0 to 1, kept per run:
- **Right units:** the scouts' share of all the ground the army covered.
- **Spread:** new ground uncovered per round, against 1.7 % of the map per round, the pace of four scouts on four separate routes.
- **Waypoints:** the share of carried-out `explore` orders that had a route (`then`).

| Played as (mean over 8 orientations) | Grade |
|---|---|
| Four scouts on four separate routes (the reference) | 0.98–1.0 |
| Scouts spread out, no routes | ~0.53 |
| One `explore` a turn, unit left to the harness | ~0.42 |
| All four scouts marched to one spot | ~0.39 |
| Random valid moves | ~0.31 |
| The whole army marched to one spot (even onto the camp's own tile) | ~0.16 |
| Doing nothing | 0 |

**What the scenario language gained** (`js/bench-core.js`):
- `graded`, a measure scored however the run ends, giving outcome "graded".
- `until`, a predicate that ends the run.
- `notes`, predicates recorded, never scored ("found" and its round).
- The predicate `seen`, read from the player's exploration bitmap.
- The measures `travelShare`, `exploredRate`, `orderShare` and `parts`.
- Explore tile labels and routes now turn with the board's eight orientations.
- Each round's outcomes carry their command position `n`.
- Scores gain `partsByScenario`. The paired bootstrap compares mean scores, not success rates, because a graded scenario has no successes.

**The page** shows a graded scenario as a bar of its mean score with the 95 % interval, adds a Graded column, and adds a "How it searched" table: the three parts, and how often the camp was found and in which round, marked as luck and not scored. `war-bench` prints and reports the mean score too.

## Build 1093: explore without a named unit takes an idle one (13 October 2026)

**Harness change.** `explore` with no `unitIds` and no `unitType` picks the unit itself: the farthest-seeing soldier. Its comment said "idle", but the code never checked. So a scout already on its way was picked again whenever it saw farthest. A seat that sent `explore` each turn without naming a unit re-aimed the same first rider every time and cut its route short, while the other riders stood at home.

**Now** the farthest-seeing soldier that is standing still goes first. A unit on its way (an earlier explore, its route, a march) is taken only when no soldier stands free.
- Named units (`unitIds`) and a named type (`unitType`) win outright, as before.
- The reply still names which unit went.
- Found while building the fog-search benchmark scenario, which would otherwise have scored this as the model's poor spreading.
- `tests/scout-idle-first.test.cjs` covers it; it fails on the old pick.

## Build 1092: the Benchmark page (13 October 2026)

**No match rules change.** A main-menu entry, "Benchmark a model", runs the WAR Bench scenarios against a library model in the browser (asp67's request).

**Setup:**
- Pick a model from the library, or one of two reference players: random valid moves, or doing nothing.
- Tick single scenarios or a whole family.
- Choose the runs per scenario. Run *i* turns the board to its *i*-th of eight orientations, so repeated runs are not one board replayed.
- Set a wall-clock limit per run (default 10 minutes, 0 for none). A run still going at the limit scores the advantage it built (b1091).
- Choose the system prompt: standard (pinned to the prompt version, comparable between models) or the arena prompt as edited. Either way only the victory paragraph becomes the scenario's objective.
- The seat plays exactly as the library entry is set up, through the arena's own conversion (`slotToSetupEntry`): endpoint, sampling, reasoning, extra body, maximum tokens (8192 when unset, as in the arena). It is strict, with no adaptation and no retry, as in Node.

**Running:**
- Each run plays in a worker of its own (`js/bench-worker.js`), and the world stands still while the model thinks.
- A progress bar shows the run, scenario, orientation, round, the last answer time and a ticking wait for the current answer. Stop ends the benchmark and keeps what finished.
- Rounds the model never answered are counted with their reasons (network errors, timeouts, unusable replies). The results say so first, so a dead endpoint never reads as a weak model.

**Results:**
- One row per scenario plus an all-scenarios row, as a stacked bar of success, partial and failure in the status colours, each with its mark (✓ ◐ ✗) and label.
- The mean score with its 95 % interval sits at the end of each bar.
- The table adds counts, success rate (Wilson interval), answer time, tokens per round, invalid commands (reference errors), unanswered rounds and time-limit stops.
- Saved automatically in this browser as a per-episode summary, without prompts or replies.
- "Save results" writes a JSON file that the page imports again.
- "Save replay bundle" writes the full `.warbench.jsonl.gz` (plain `.jsonl` without CompressionStream). `war-bench verify` checks and replays it in Node; `readLines` now reads both forms.

**Model library:**
- Every card gets a "📊 Benchmarks (n)" button, enabled once the model has results. It opens everything that model has run, added up per scenario, with the list of runs (deletable).
- A note appears when those runs span different builds or different settings.
- Library entries carry a permanent `uid`, because `id` is a list position re-keyed on every load. Results are found by the `uid`, which survives reordering and a catalogue export.

## Build 1091: WAR Bench runs in the browser too, and a scenario out of time scores its advantage (13 October 2026)

**No match rules change.** This build prepares the Benchmark page.

**One bench core.** `js/bench-core.js` now holds everything a benchmark scenario is made of: the scenario language (war-scenario-v1), its variants, predicates and measures; the frozen stage (seeded runtime, inert page, board setup, snapshot); the round loop; the model seat; the baselines; the outcome taxonomy; scoring; statistics; and the bundle format. Node's `tools/bench/*.cjs` and the browser load this same file, so both score a run with the same code.

**A browser worker.** `js/bench-worker.js` plays one episode per worker, in a fresh global, exactly as the Node realm does. `tests/bench-worker.test.cjs` runs it as a page would and checks every round's state hash and world hash against Node. A run the browser records verifies with `war-bench verify`, for baselines and for a model on the wire.

**Out of time** (asp67): a scenario that runs out of rounds, or out of a run's wall-clock limit, without winning and without failing explicitly, no longer counts as a plain loss. It scores the advantage it built: the scenario's new `partial` measure, capped at 0.9, so it is never a win.
- An explicit failure scores 0: losing the whole army, a broken hold, or the end judgement failing.
- Doing nothing still scores 0.
- `strike-01` measures the damage done to the target.
- `recover-01` measures the soldiers standing against the three required, while the Town Center stands.
- `ford-01` has no measure: a hold cut short has proven nothing.
- Measures are data, like predicates: `damage`, `share`, `gate`, `mean`.
- Scores gain `meanScore` (overall, by family, by scenario, with a 95 % interval) and an outcome tally (success, partial, failure).
- Bundles record an episode's partial score and `stopped: 'time'`. Verify replays a stopped episode to the same round.

## Build 1090: lockstep caps how old a state can get (11 October 2026)

**Lockstep changes; nothing else does.** asp67 set up a turn-based match with a 120 s answer time and 30 s lockstep. The world stood still while the models thought. After the moves, it played the 30 s slice, and only then was the next round asked. On screen every round took the thinking time *plus* the slice: impossible to play.

asp67's definition: lockstep exists so that no model ever answers a game state older than the setting.

**Now:**
- A round is asked on the world as it stands, and the slice starts over from there. The world plays on while the seats think.
- When every move is in, the round ends at once: the moves run and the next round is asked on the current world, with the slice restarted. That happens even if the slice is not used up.
- If the seats are still thinking at the slice's end, the world halts and waits for them, or for the answer deadline.
- So a state a model answers is never more than one slice old, and a round takes as long as its thinking, never longer.
- Fast rounds span less world time than the slice; slow ones span exactly the slice.
- In the test, with 7 s answers and a 5 s slice, a round took 8.5 s on screen instead of 13.5 s (the 1.5 s breather included).
- The setup field is now "Most world time per round (lockstep)", and its hint describes the new order in all four languages.

**Records and comparability:**
- The transcript header carries `lockstepMode: 'max-age'`.
- The contract protocol is `turn-based-lockstep-max-age-<slice>ms`, so these matches never compare with the earlier lockstep (`turn-based-lockstep-<slice>ms`).
- Nothing in the prompt changes. The state's `clock.worldSecondsPerRound` carries the same number, now an upper bound.
- `tests/sim/lockstep.test.cjs` covers the new order.

## Build 1089: prompt version v108, and the prompt pinned to its version (10 October 2026)

**No rules change; the prompt version.** asp67's arena of 10 October 18:08 ran on the old system prompt, with `agents-rule-v107` recorded.

The system prompt's command list is generated from the tool definitions. Since b1084 its explore line reads `explore: tile, then?, unitType?, unitIds?`. The version was not bumped with that change. A saved arena prompt is replaced by the default only when the version changes, so saved prompts kept the old line, `explore: tile, unitType?, unitIds?`. Those were the only seven characters that differed. The models still had `then` in their tool definitions and used it, but the prompt's own list did not show it.

**Now:**
- `UIManager.ARENA_PROMPT_VERSION` is **agents-rule-v108**. A saved prompt, and any slot prompt that was a plain copy of it, is replaced by the current default on the next load. Real edits are kept, as before.
- `tests/prompt-version.test.cjs` pins the default prompt's sha256 to the version (`tests/prompt-version.json`). Any change to the prompt text fails it until the version is bumped and both are recorded, including one that arrives through a tool parameter, as this one did.

## Build 1088: a chin and a smile (10 October 2026)

**No rules change; the unit faces.** asp67: the clean-shaven faces' chins were as wide as the whole head.

**The chin.** The Romans and the Maya had a jaw two thirds the width of the head, a shelf across the lower face. It is now a small rounded chin under the mouth, inside the head's outline.

**The mouth**, on every civilization:
- It was a flat dark slit the width of the lips, set in a raised skin lip, and read as a frown or a pout. It is now a short line with its two corners turned up.
- The lip surround is smaller, and drawn only where there is a beard, where it keeps the mouth legible against dark hair.

Checked in close-up and at play distance, clean-shaven (Maya, Romans) and bearded (Greek, Viking, Persian).

## Build 1087: the Viking hof's upper storey sits on its roof (10 October 2026)

**No rules change; a model fix.** asp67 saw the upper part of the Viking temple hovering. Its upper storey was a box whose walls ended at height 3.9. The lower roof slopes away from its ridge, and under those walls it stands at only 3.5, which left a gap along both long sides. The box now reaches down to 3.4, into the slope, and keeps its top at 4.9 under the upper roof.

## Build 1086: a rally point fills up instead of churning (10 October 2026)

**Rules change: where a standing order's units stand.** asp67 saw troops sent to a rally point one after the other, with no formation, shove each other about in a moving blob.

**The cause.** Each `move_units` order lays out slots for its own units. One unit's slot is the target point itself. So twelve single-unit orders to one spot all owned the same spot, and friendly separation pushed them off it while their orders walked them back. Measured on a board: twenty single-unit orders to one point still had about twelve units moving at any moment ninety seconds later. A single order for all twenty settled in two seconds.

**Now** a new order's slots avoid the places the same owner's other groups already hold (`StandingOrders.reservedSlots`): the slots of their members still on that order, kept 1.8 apart as slots within one order already were. A whole shape is moved onto open ground when it can be, and otherwise each unit takes the nearest free place. The rally point fills up as a cluster around the point and stands still.

Only the owner's own groups are counted. A unit that has been given a new order no longer holds its old slot.

**Tests.** `tests/rally-point.test.cjs`: twelve single-unit orders to one point. They must move less than 0.05 in ten seconds after arriving, hold distinct places, and stand within 8 of the point. On the old rule they moved 16.8 in those ten seconds.

## Build 1085: towers first only for those the tower can hit (10 October 2026)

**Rules change: retaliation under a standing order.** asp67 watched it happen. An army was sent at a tower. The head of the column walked into the tower's range and was shot, and from then on the whole group answered the tower: a tower always took the front of the group's shared threat queue. The rear, still forty units out, was shot by enemy archers. It walked on toward the tower without answering and was picked off before it arrived.

**Now a hit starts the decision for every member of the group, each from where it stands** (`StandingOrders.threatFor`):
- **Inside a tower's firing range:** the member stays on the tower. That is the same test the tower shoots by: `tower.range`, or 6 when it has none.
- **Outside it:** the member answers a mobile attacker of the group within chase reach (64). It takes the first one in the queue, so alternating hits still do not pull it to and fro.
- **Neither:** with no mobile attacker in reach, it joins the group's target list again, which is the tower.

The periodic scan asks the same question, so a member keeps its own answer instead of being pulled back to one shared focus. Every live threat counts as the group's own fight for leash and release purposes, not only the head of the queue. A mobile threat no member still pursues is dropped from the queue, wherever it stands in it.

Reproduced in the real rules (two militia at the tower, three archers 40 out under archer fire):
- **Before:** the archers died walking on, without a shot; the enemy archers lost nothing.
- **Now:** the militia stay on the tower and the archers turn on their attackers within one scan.

**Tests.**
- `tests/standing-orders.test.cjs` gains the head/tail case: the head stays on the tower, the tail answers the raider and then rejoins the tower. It fails on the old rule.
- The existing siege test now gives its stub tower a real range (18), which its units stand inside.

**Prompt.** Unchanged. "prioritizing towers until destroyed" still holds for the members a tower can hit.

## Build 1084: a scout takes a route of up to three tiles (10 October 2026)

**Command change: `explore` takes `"then"`.** Besides `"tile"`, a model may name up to two more tiles, visited in order: `{"tile":"C5","then":["D5","E6"]}`.

**Why.** On the large map a scout reached its tile and then stood still until its seat's next turn, often 15 to 60 seconds later. Each tile also cost a command slot.

**How a route runs.**
- Any unit may take a route, a worker too. asp67's ruling: the model decides; a worker sent on a three-tile loop goes.
- Each next tile is aimed when the unit reaches the one before it, at the darkest part of that tile for its owner. That is the same aim a fresh explore of the tile gets, so it heads for what is still unseen *then*.
- This runs in the simulation step (`Game.continueRoute`, called where workers and other units arrive), so Playback walks the same route.
- The last arrival ends exactly as a plain explore does: the unit stops there, and a worker is no longer counted as scouting.

**How a route ends early.** A route is held against the point its order aimed at. If the unit arrives anywhere else (a new order, a build it was pulled to, a node), the route is over. A new explore always replaces an old route.

**What the model is told.**
- The reply names the route: "…to scout tile C5 (~12s to arrive), then D5, then E6."
- `ordersInProgress` carries `{"order":"explore","unitIds":[…],"to":[x,z],"route":["D5","E6"],"secondsRemaining":…}` while tiles remain after the leg in progress. The last leg is a plain explore and is not listed.
- `game-state-schema.json` declares `route` and widens the `unitIds` and `order` wording.

**Refusals.** Nothing is sent when either applies:
- more than three tiles in all: new outcome code `exploreRouteTooLong`, classed *reference*;
- a bad label in `"then"`: `exploreBadTile`.

A list written as one string ("D5, E6") is read as the same list.

**Prompt.** The system prompt is unchanged. The tool definitions grow by about 35 tokens to about 2,630, so the tool-schema tripwire in `tests/prompt-budget.json` is raised from 2,600 to 2,660, recorded there.

**Tests.** `tests/explore-route.test.cjs`:
- a worker walks three tiles in order and ends as a plain explore does;
- a later order ends the route;
- too many tiles or a bad tile sends nothing;
- a soldier walks a route too.

## Build 1083: a second match plays like the first, and Playback (10 October 2026)

**No rules change; a determinism fix.** The transcript of the match played at 00:24 on 10 October stopped in the analyzer at step 34,137 (input 409): "diverged". So did the one from 11:35. The match before them, played first after a page load, replayed to the end.

**The cause.** Two game-level clocks were never reset between matches:
- the auto-defense reflex runs every 600 ms on `game._autoDefTimer`;
- the contact scan takes the seats in turn by `game._contactTurnIdx`.

A second match in the same page started both part-way through the last match's beat. A re-simulation is always a fresh page and starts them at zero.

In the 00:24 match the defense beat started 300 ms in. A Maya scout picked a fight with a Roman militia at the edge of the Roman base, and the Roman army answered it six steps earlier than the replay's did. Replayed with the beat started at 300 ms, the match passes the point where it stopped; every other phase stops there.

**The fix.** `resetTimeline()` resets both, as it already did the brain's discovery beat for the same reason. Matches recorded before this build that were not the first in their page may still stop at their first fight.

**Tests.** `tests/match-carryover.test.cjs` starts a match, plays an odd number of steps, then starts a second match in the same page. Every number the game, the brain and the harness keep must equal a fresh page's, and the two must play the same match. It names any field that carries over, not just these two.

**Playback.** The analyzer's "Re-simulate" is now **Playback** (Wiedergabe, Reproducción, 回放), in its chip, its mode label and its "unavailable" message.

**Tool.** `tools/bench/transcript-replay.cjs` passes the transcript's map size to the rebuilt match. It rebuilt every large-map transcript at 800 and diverged at step 0.

## Build 1082: the whole late-game map in a third of the frame (10 October 2026)

**No rules change; drawing only.** A late game on the large map, with most of it explored and the camera pulled back to show all of it, stuttered. Measured on the same scene: 65 % of the map explored along scout trails, 416 units, 76 buildings, four towns. Before, a frame was about 17,600 draw calls and 27 ms. Now it is about 4,200 draw calls and 7 ms. The fog, its texture and the minimap together cost under 4 ms twice a second, so they were not the cause.

**Resource nodes are drawn in chunks.**
- Every node in a 64-unit square is merged into one mesh per material.
- A tree was five draw calls: shadow, trunk, two branches and crown. The explored forests alone came to about 8,000 draw calls.
- A chunk is built the first time it has something to show.
- A node that is depleted, or still under fog, is not rebuilt out. Its vertices are collapsed to a point in place and restored when it shows again, so felling a tree costs one small buffer write.

**A unit seen from far away is one still mesh per material.**
- Past zoom 150 (the shadows are gone by 160), a unit's bone-groups are merged at their rest pose.
- Its small plain textures (skin, hair, leather, iron, feathers) are merged too, each painted its texture's average colour from a 64×1 palette.
- The seat colour, the badge and the shadow keep their own draws.
- About 4 draw calls a unit instead of 11 to 17. At that zoom a unit is two or three pixels tall.
- A unit still turns, bobs, flashes and fades. A death ghost snapshots whichever model was drawn.

**The draw loop sets only what changed** from the draw before: texture, tint, alpha, material and the rest.

Covered by `tests/resource-chunks.test.cjs`:
- the merge matches the existing one;
- a forest is a few draws;
- a felled or fogged tree collapses in place and comes back;
- a far unit keeps every vertex in at most five meshes.

## Build 1081: the patrol's start declared, and five tests from a contributor (8 October 2026)

**No rules change; a contract fix and tests.** From pull request #3 by baristahaus, written against build 1054 and brought onto this build by hand: the parts that still apply, with two tests adjusted to later decisions.

**The contract.**
- `ordersInProgress[].from` is declared in `game-state-schema.json`. The rules have put a patrol's origin there all along (`js/standing-orders.js`, patrol mode only), so a model can read the whole route. A reader built from the contract would never have learned it exists.
- `to` and `from` both say they hold exactly two numbers (`minItems`/`maxItems` 2). `items: integer` alone accepts a one-number array and leaves a missing z.
- `tests/lib/schema-check.cjs` checks the two length keywords, and `tests/contract.test.cjs` asserts they bite.

**New tests:**
- `host-classifier.test.cjs`: which hosts count as private, the check in `js/host.js` that hides the API-key screens on a public copy. It covers the lookalikes, such as `127.0.0.1.attacker.example` and `172.32.x`, and the `?full=1` opt-out.
- `state-contract.test.cjs`: the newest shipped sample emits every field the schema requires, and nothing it does not declare.
- `shipped-files.test.cjs`: every script `index.html` loads exists, carries a version tag and is loaded once, and no `js/` file goes unused.
- `roster-advancement.test.cjs`: the unit upgrade paths and the training tables agree. Two of its tests were adjusted here:
  - the scout cavalry is excepted, because it stays a scout by design (b1055);
  - the advancement table covers all seven civilizations.

**Not taken:**
- `match-determinism.test.cjs` duplicates `tests/rng.test.cjs`.
- The pull request's changelog entry and build number referred to build 1054.

## Build 1080: the large map by default (7 October 2026)

**Default change.** asp67: "it works very well".
- A new arena or campaign is played on the 1200 map unless a size was chosen and saved. The picker lists Large first.
- A replay still rebuilds the size its transcript names, and one that names none was played on 800.
- The Bench realm stays on 800, so its baselines and golden traces keep their meaning. The showcase stays on 800 too.

**One more refusal coded.** `move_units` with neither coordinates nor a tile now reports `moveNeedsCoords`, as the same mistake already did elsewhere. Seen on 7 October, a model wrote its coordinates into the reason and sent none. The Bench could not tell that from a harness fault.

## Build 1079: a formation faces its front at rest (7 October 2026)

**Look only.** Found by asp67: a standing formation and the way its men face fell apart.

A formation is laid out along its line of march, but a unit kept facing its last step once it stopped. Forming up close by, those last steps are sideways shuffles into the slots. Now a unit remembers its formation's front while it marches in formation, turns to it in place once it stands, and forgets it when a plain move order takes it elsewhere. A fight still turns it to its enemy.

**Measured** in the browser, an arena seat forming a line six units off: the six faced 18-157 degrees off the front before, and 0 after. On a long march they already arrived facing the front.

## Build 1078: buildings drawn in batches (7 October 2026)

**Performance only; nothing changes on screen.** Found by asp67: some of the new buildings caused lag.

**The cause:** every part of a building was its own draw call, and twice a frame with the shadow pass. Most models have 5-59 parts, but the Colosseum has 225, so one of them cost as much as a small town.

**The fix:** a finished building is now drawn the way units already were, as one merged mesh per material (texture, owner colour, authored tint, blending). Each model is built once and cached. Sites under construction keep their parts, because the growing shell needs its own.

**Measured** in a headless browser:

| Scene | Draw entries for buildings | Renderer time per frame |
|---|---|---|
| Roman Iron-age showcase | 619 → 137 | |
| Same, plus 16 Colosseums in view | 4251 → 281 | 6.84 → 2.68 ms |

A GPU pays driver time per draw call on top of that. A pixel diff of the showcase, old against new, shows the same picture.

## Build 1077: the Maya scout, and what scouts are for (7 October 2026)

**Prompt change (agents-rule-v107) and a unit rename.** asp67's question: how does a model know that scouts and cavalry are faster and see farther? It did not. The state lists a unit only by its id and cost, and the prompt said nothing about speed or sight.

- **The prompt now says so**, as asp67 worded it: "Cavalry and scouts see further than other units (22.5 against 15); scouts and cavalry are also the fastest units." It is one fact of the world among the others. The system prompt's tripwire went from 2450 to 2480 tokens for it.
- **The Maya's walking scout is `scout`**, shown as "Scout" (German "Kundschafter"). It was `spotter`. Its id now names its job, as `scout_cavalry`'s does. Its research is still `scouting`, now described as "Unlocks the scout at the barracks".
- **Older transcripts** that name a `spotter` still draw it with its parrot.

## Build 1076: jittered spawns, identical homes (7 October 2026)

**Rules change (the arena's map layout).** asp67's aims, on both map sizes:
- The WAR Platform's spawn layout, so no model can work out where its rivals start.
- Every seat starting from the same ground.

**The layout** is ported from the Platform (`platform/server/spawns.cjs` → `TerrainManager.arenaSpawns`):
- The whole layout turns by a random angle, and its centre moves up to 25 off the map's.
- Each seat's angle moves up to 4 degrees, and its distance (290-320) up to 12.
- Which seat gets which place is shuffled.
- A layout where one seat's rivals are more than 12% nearer, rank for rank, than another's is drawn again.
- Everything scales with the map, and it is drawn from the map seed on its own stream, so a replay rebuilds it.

**Every seat's home is identical to the pixel.** A disc around each Town Center, with the area of one map tile (radius about 58), takes in the Town Center's whole sight (40).
- The scatter that falls inside it is left out; its draws are still taken, so the rest of the map lands where it always did.
- One tile's normal count of food and wood is laid out instead, at one shared set of offsets turned with each seat's bearing to the map centre. Each copy must stand on land, or no seat gets it.
- Stone and gold already kept 95 away from every Town Center, and now follow each seat's offset (the Platform's shifted rotation), so they too are identical.

**Measured** over 25 seeds × 4 seats, as food bushes within Town Center sight at the start, gap between seats in one match:

| Setting | Before | After |
|---|---|---|
| Summer | 2.4 | 0 |
| Winter | 1.2 | 0 |
| Desert | 0.9 | 0 |

The amounts are unchanged, as asp67 asked: in the desert about half of all starts still see no food, but then every seat in that match sees none.

**Not changed:** the campaign keeps its even circle. Transcripts record `spawnLayout`, so the analyzer rebuilds older matches on their circle and new ones on their layout.

**Golden trace:** opening-economy was re-recorded (its map moved).

## Build 1075: the Vikings in brown-grey (7 October 2026)

**Look only.** At asp67's request, the Vikings' colour is a dark brown-grey (0x5e5248), like weathered wool and iron, instead of cyan. Tunics, shields, the Royal hall's shield row, the lineup chips and the buildings' accent all follow it.

## Build 1074: academy doors (7 October 2026)

**Look only.** Found by asp67: the academies' doors had the same fault as the Maya house's. The door trim measures from the ground, but the academy doors stand on a plinth, so every culture's trim lay across the doorway: pediments, lintels, torii beams, arches, posts.

- **Iron age:** the trim now sits over the door, on top of the 0.8-high stylobate.
  - On a door this wide the Roman arch springs a little lower, so its crown stays under the eaves.
  - The Roman houses' arches are unchanged.
- **Bronze age:** no trim. The columned porch is that academy's entrance, and under the porch roof there is no room for a trim over the door. Set over the door, pediments, arches and posts went through the porch roof.

## Build 1073: Maya stairs and the Iron-age house door (7 October 2026)

**Look only.** Found by asp67:

**Stairs instead of ramps.** The Maya Town Centers and temple had a ramp up the front, laid at the wrong angle. All of them, El Castillo included, now have a flight of real steps. Each step is a solid block from the ground to its tread.
- Each flight stands out in front of the terraces, as the Maya built them. A flight laid against the base would have had the stepped terraces poking through it.
- El Castillo keeps its balustrades along the same line.

**The Iron-age Maya house door.** The house stands on a platform in the Iron age, but its lintel was placed for a door on the ground, so it lay across the doorway. It now sits over the door.

## Build 1072: horses of many coats (7 October 2026)

**Look only.** asp67: every horse wore the same tan.

Horses now wear one of five coats from the beards' palette: the old tan, bay, black, grey-white and chestnut.
- The coat is picked per rider, like hair, from its stable identity, so a horse keeps its coat through redraws, age-ups and replays.
- A black horse has a black mane and tail, and a grey one a white mane and tail.
- Egypt's chariot horse is included.

## Build 1071: the Persian Town Center's roof (7 October 2026)

**Look only.** Found by asp67: the Bronze-age Persian Town Center's red roof sat low on its box, and the gold finial floated 0.8 above its tip. The roof now stands on a short drum, and its tip meets the finial. The Iron-age Town Center and the temple were already built this way.

## Build 1070: Rome in red, behind the scutum (7 October 2026)

**Look only; no rules change.** asp67: make the Romans more obviously Roman.

- **Colour:** the civilization's colour is a deep Roman red (0x8b1e1e) instead of Tyrian purple. It is less than half as bright as Persia's tomato red, so the two stay apart. Tunics, crests, the lineup chips and the buildings' accent follow it.
- **Shield:** Roman soldiers carry the scutum, a tall curved rectangle in the owner's colour with a gold edge, a gold boss, and gold wings above and below it. Everyone else keeps the round shield.

## Build 1069: houses of their own for the four originals (7 October 2026)

**Look only; no rules change.** Greece, Egypt, Persia and Yamato built the shared timber hut in the Bronze age and the shared plaster box in the Iron age. Only the palette and the door trim told them apart. Each now has its own pair:
- **Greeks:** a whitewashed house on a stone footing under a low tiled gable, with a columned porch and an amphora. Then a Cycladic white cube with a flat roof, a smaller cube on top, an outside stair, and door and shutters in the owner's colour.
- **Egyptians:** battered mudbrick with a reed sun shelter on the flat roof. Then two storeys with a roof-terrace parapet, a gold band, and a date palm by the door.
- **Persians:** a mudbrick cube under a dome with a glazed band. Then a house with a badgir (a windcatcher tower) and a glazed dome.
- **Yamato:** a minka on posts with a veranda, a paper door, and a steep thatched hip-and-gable roof with crossed finials. Then a machiya of dark timber with paper screens, two tiled roofs, and the noren in the owner's colour.

## Build 1068: a scarlet macaw, and Maya plumes in colour (7 October 2026)

**Look only.** asp67's notes, with a photo of a scarlet macaw for the parrot:

**The parrot is a scarlet macaw:**
- Each wing is three flat triangles: red coverts at the shoulder, a yellow band, then long blue flight feathers.
- The tail is a long red point over broader blue outer feathers.
- The team-coloured tail is gone, so the bird is all macaw.

**Maya plumes in colour:**
- A worker wears one bright green plume.
- A single-plumed soldier (militia and the other first-rank units, the spotter among them) wears one red plume.
- The many-plumed (soldiers of rank and the priest) wear a fan of red, green, yellow and blue.

## Build 1067: the parrot flies beside its spotter (7 October 2026)

**Look only.** asp67's notes on b1066:
- **The wings are flat triangles,** smaller than b1066's ovals: a broad one at the shoulder and a narrow, pointed one behind it for the tip.
- **No more circling.** When the spotter walks, the parrot lifts off and keeps pace beside it: 1.1 out on its left, at the same height as before (about 4.6), facing the way it walks, its wings beating. It lands back on the shoulder when the spotter stands.

## Build 1066: the parrot's wings (7 October 2026)

**Look only.** asp67's notes on b1065:
- **A quarter smaller in flight:** drawn 1.275 times its size instead of 1.7. Perched, it keeps its size.
- **Two real wings, bright green, one on each side.** Each is a broad inner wing with swept-back primaries. Folded, they lie flat along the body; in flight they swing out about 70 degrees and beat. b1065 had one small gold wing.

## Build 1065: the spotter's parrot takes flight (7 October 2026)

**Look only; no rules change.** asp67's idea: the parrot marks the spotter from afar.

- **While the spotter walks,** the macaw rises off its shoulder over about a second. It circles 1.8 out and about 4.6 up, banked along its path, wing beating, and is drawn 1.7 times larger so it reads at a playing zoom.
- **When the spotter stops,** the parrot glides back down to the shoulder.
- **How it works:** the bird has two bones of its own, the body and the wing. The renderer eases the lift per unit, and the replay's still frames keep it perched.

## Build 1064: the Maya grow maize (7 October 2026)

**Look only; no rules change.** asp67's suggestion: the Maya's fields grew wheat, as everyone's but Yamato's did.

They now grow maize. Each plant is a tall stalk with broad leaves arching out, a cob on its side and a tassel on top. The stalk and leaves are green, and the cob and tassel are the yellow tips.
- The plants stand taller and further apart than the grains: 7 rows of 8 in the Iron age, small clumps in the Bronze age.
- Romans and Vikings keep wheat, and Yamato keeps rice.

## Build 1063: temples of their own (7 October 2026)

**Look only; no rules change.** Found by asp67: the new civilizations' temples fell through to the generic sanctuary. That is a columned portico, which reads as a copy of the Greek temple.

- **Romans:** a round temple of Vesta. A podium with steps carries a ring of twelve columns around the round cella, under a conical tiled roof with a gold finial.
- **Vikings:** a hof. A stave-built hall with stacked shingle roofs and dragon heads, the sacred ash beside it, and an altar stone before it.
- **Maya:** a temple pyramid in the Tikal manner. Five narrow, steep terraces, a stair, the shrine and its high roof comb, so it stays distinct from the Maya's wide, low Town Center platform.

## Build 1062: the Roman door (7 October 2026)

**Look only; no rules change.** Found by asp67 in the showcase.

The Roman door trim of b1061 set a solid white disc on the lintel. It covered the doorway and reached up into the roof.
- It is now a real arch: two pilasters carry seven stones, with a keystone, over a round-topped opening.
- The arch is sized from the door, so it fits the house, the insula and the academy alike.
- The Roman house door now stands on the ground, under the arch, in both ages.

## Build 1061: the new civilizations look like themselves (7 October 2026)

**Look only; no rules change.** Found by asp67 in the civilization showcase.

**The Colosseum had its floor on the roof.** It was built from solid drums with the sand laid on top. It is now a ring of arcaded wall segments, with seating stepping down to an arena floor at ground level.

**The showcase showed the Maya with riders and a stable.**
- It built a fixed list of buildings and paraded a fixed list of shared units.
- Now it builds only what the civilization can build: the Maya have no stable.
- It shows every unit the civilization fields at that age, its own included. That is new for all seven: hoplites, samurai, legionaries, spotters.

**Town Centers, houses and academies were plain copies** with a different palette. In the Bronze and Iron ages, each new civilization now has its own:
- **Romans:**
  - Town Center: a domus around an atrium in the Bronze age, a castrum with gate towers and a domed principia in the Iron age.
  - House: a tiled cottage, then a two-storey insula.
  - Academy: a basilica library with an apse.
  - Door: an arch.
- **Vikings:**
  - Town Center: a turf longhouse with crossed gables, then a ring fort with a palisade around the hall.
  - House: a turf house.
  - Academy: a steep rune-masters' hall inside a ring of runestones.
  - Door: carved crossing posts.
- **Maya:**
  - Town Center: a council house on a stepped platform, then a palace with a corbel vault and a roof comb.
  - House: a stucco na under a tall thatch.
  - Academy: an observatory dome.
  - Door: a corbel lintel.
- **Stone and Neolithic:** the huts stay shared, as for the originals. Each civilization has a small marker: a standard, a shield or a stela.

## Build 1060: the Maya (7 October 2026)

**A seventh civilization, with no horses at all.** The Maya cannot train scout cavalry, cavalry or heavy cavalry, and have no horseback research, so they cannot build a stable.

**Their first scout walks** (asp67's design):
- **The spotter** is trained at the barracks from the Neolithic: 60 HP, 3 attack, speed 1.9, for 130 food.
- It sees 22.5, as far as a rider, and carries a parrot on its shoulder to show it.
- **It sits behind its own research, Scout trails:** 150 food / 100 wood / 50 gold at the Town Center, in the Neolithic. That is horseback's price plus the 50 gold the others pay for their stable. The Maya build no stable, so the gold is paid here.

**Bonus, Maize farming:** farms give 30% more food. The farm depletes by the base amount; the extra is food it did not have to give, so a field lasts just as long. Every civilization without the bonus multiplies by exactly 1.

**Own units:**
- **Jaguar warrior** (barracks, Bronze): 110 HP, 14 attack, speed 1.2, for 90 food / 20 wood / 40 gold.
- **Plumed archer** (archery range, Bronze): 60 HP, 9 attack, range 13, speed 1.2, for 80 food / 40 wood / 30 gold.

**Own techs:**
- Obsidian blades (Stone age, Town Center, needs barracks): infantry +3 attack.
- Scout trails: the spotter's gate, above.
- Maya calendar (Neolithic, academy): Town Center +25% training speed.
- Cotton armour (Bronze, academy): all military +15 HP. Iron working requires it.

**Wonder:** El Castillo, nine terraces with a stair up the front and the temple on top.

**A unit can now sit behind a research of its own** (`requiresTech` on the unit). Every path that trains reads it:
- The model's train command answers `[ERROR] spotter needs the research "scouting" first` and names the call. The outcome code is `unitNeedsTech`, classed as a constraint.
- The model's unit list shows the spotter under `units.blocked` with `blockedBy: ["tech"]` and `requiresTech`. No other unit's entry changes.
- The player's train menu shows it locked, naming the research.
- The rule-based AI skips it.

**Explore's automatic pick** is now the farthest-seeing idle soldier, taking the first of equals. It was "the first rider, else the first soldier": the same pick while only riders saw farther. Now the spotter is chosen too.

**Look:**
- Feathers instead of iron: soldiers wear a fan of plumes on a gold band and no helmet. Everyone else wears one plume on a cloth band, and priests wear a tall headdress.
- The Maya are clean-shaven.
- Buildings are white stucco under palm thatch, and the civilization's colour is jade green.

**The rule-based AI trains** jaguar warriors and plumed archers. It never fills a barracks with spotters, because a scout is not a soldier.

## Build 1059: the Vikings (7 October 2026)

**A sixth civilization, on the same pattern as the others.**

**Bonus, Raid:** every soldier (infantry, cavalry and ranged) does 25% more damage to buildings. It stacks with Fire Arrows. Workers and priests do not get it. The multiplier is new rule code, and every civilization without the bonus multiplies by exactly 1, as before.

**Own units:**
- **Berserker** (barracks, Bronze age): 90 HP, 15 attack, speed 1.3, for 70 food / 20 wood / 30 gold. The hardest blow of its age for its price, on the thinnest hide.
- **Axe thrower** (archery range, Neolithic): 60 HP, 9 attack, range 6, for 60 food / 40 wood. Half the archer's reach for half again its blow.

**Own techs:**
- Mead hall (Stone age, Town Center, needs barracks): infantry +3 attack.
- Runestones (Neolithic, academy): all units +20% sight.
- Shield wall (Bronze, academy): infantry +20 HP.
- Chain mail (Bronze, academy): all military +15 HP. Iron working requires it.

**Wonder:** the Royal hall, a long turf-roofed hall with dragon-head gables and a row of shields in the owner's colour.

**Look:**
- Soldiers wear an iron cap with a nose guard, and no horns. Everyone else wears a wool cap.
- Hair is blond or brown.
- Buildings are tarred timber under turf, and the civilization's colour is cyan.

**The rule-based AI trains** berserkers, and axe throwers until the Iron-age bows outrank them.

## Build 1058: the Romans (7 October 2026)

**A fifth civilization, playable in every arena seat.** Built on the pattern the four originals share: one bonus, two own units, four own techs (one of them +15 HP for all military), iron working, and the shared 15,500 Wonder.

**Bonus, Engineering:** villagers build 30% faster.

**Own units:**
- **Legionary** (barracks, Bronze age): 150 HP, 12 attack, speed 1.0, for 90 food / 30 stone / 40 gold. A warrior with 30 more health for 30 more resources.
- **Equites** (stable, Bronze age): 130 HP, 12 attack, speed 2.1, for 110 food / 45 gold. They take the shared cavalry's place: a little lighter, quicker and cheaper. The Iron-age heavy cavalry stays shared.

**Own techs:**
- Aqueduct (Stone age, Town Center, needs farm): villagers gather +15%.
- Roman roads (Neolithic, academy): all military +10% speed.
- Testudo (Bronze, academy): infantry +20 HP.
- Lorica segmentata (Bronze, academy): all military +15 HP. Iron working requires it.

**Wonder:** the Colosseum, three arcaded tiers around an open arena floor.

**Look:** soldiers wear the galea's crest across the helmet, and everyone else a laurel band. Romans are clean-shaven. Buildings are travertine under terracotta, and the civilization's colour is Tyrian purple.

**The rule-based AI trains** legionaries and equites.

**The four originals are unchanged,** and they stay the default arena lineup.

## Build 1057: a large map, as a match option (7 October 2026)

**New option; the 800 map is unchanged.** The setup screen has a map size beside the difficulty:
- **Standard:** 800 × 800 in 7 × 7 tiles, the map every match so far was played on.
- **Large:** 1200 × 1200 in 11 × 11 tiles.

**The large map has more tiles of the same size.** A tile is still about 114 units across, and an exploration cell about 18. Labels run A–K and 1–11.

**What grows with it:**
- The island: shore at 617 instead of 417. The coast keeps its wobble, and the ground's patches keep their size.
- The spawn circle: 476 from the centre instead of 306. Two seats start 952 apart instead of 612, four about 673 instead of 433, so marches take about 1.5 times as long.
- Food and wood: the same count per tile, so the map has 121/49 times as many.
- Stone and gold: scaled by the same factor, so they stay as dense (stone 40 → 99, gold 18 → 44 on easy). Each seat's share is still identical.
- The camera's zoom-out limit (520 → 780), so the whole island still fits.

**What a model is told:**
- The prompt says "a square {{mapSize}}x{{mapSize}} map", so 800x800 or 1200x1200 (prompt version agents-rule-v106).
- The explore tool no longer names "A-G, row 1-7"; it says a column letter, then a row number.
- Errors and the state already took the grid from the match.

**Transcripts** record `exploreTiles` next to `mapSize`. The analyzer and the replay rebuild the size a transcript names; older transcripts are all 800.

**Measured** in the browser with four rule-based seats on the large map: about 72 frames a second. The ground texture is 2048 instead of 1024, because WebGL1 cannot mipmap any size that is not a power of two; at 1536 the whole ground drew black.

## Build 1056: ready for more civilizations (7 October 2026)

**Rule-based AI change; no rules change for models.** Five places knew only the four civilizations by name. Each would have broken quietly once a fifth arrives.

**The rule-based AI now trains a civilization's own units.**
- Its picks named shared units only. Greece never trained a hoplite or a phalanx, Yamato never a samurai, and Egypt's stable chose the scout over its chariot.
- A civilization's own unit now wins when it belongs to at least the same age as the shared pick, and only when it can be paid for at once. A barracks waiting for a hoplite's stone and gold would otherwise train nothing.
- Persia is unchanged: its own units replace shared ones and were already picked.
- This changes how the Greek, Yamato and Egyptian baselines play.

**Egypt's and Greece's building HP bonus is read from data.** `buildingMaxHealth` matched the bonus by its name ("Pyramide", "Akropolis"). The bonus now carries `buildingHealth` (1.5 and 1.3); the values are unchanged.

**An unknown civilization's academy is no longer Yamato's.** The Iron academy's last branch was Yamato's torii and lantern, so any other civilization would have built them. Yamato now has its own branch; the fallback is a plain portico with a band in the player's colour.

**The UI takes its civilizations from the data.**
- Names, colours, the default arena slots, the showcase list and the analyzer's building test no longer list the four by hand.
- The Wonder check uses each Wonder's `isWonder` flag instead of a list of four types.
- **Visible change:** the lineup chips now wear the colour the army wears on the map. Greece's chips were green against blue units, Yamato's purple against pink, Persia's crimson against tomato red.

**Two tests could not see what they checked.** The hold-mode test read the keys of the unique-unit array (`0`, `1`, ...), so it never checked a unique unit. The Wonder text test asserted exactly four.

## Build 1055: the scout costs no gold, and stays a scout (7 October 2026)

**Rules change; `units.js` and `buildings.js` changed.** asp67's design: the scout cavalry is every civilization's first scout. It is cheap, weak and far-seeing, and meant to find gold and stone before a seat has mined any. Egypt has it too, beside its chariot, which is the fighter.

**The price was 100 food and 30 gold; it is now 150 food and 80 wood.**
- Every seat starts with 50 gold, and the stable costs exactly 50 (horseback costs none).
- With a 30-gold scout, the intended opening needed 80 gold: a seat had to mine gold before it could ride out to find it.

**The scout no longer becomes cavalry at the Iron age.**
- It stays a scout all match.
- Egypt and Greece cannot train cavalry, but their scouts became cavalry anyway.

**Its vision is unchanged:** 22.5, as for all cavalry, against 15 for everything else. That is what makes the later horseback units worth their price.

## Build 1054: producing needs a free population slot (4 October 2026)

**Rules change (elimination); `game.js` changed.**
- **What happened:** GLM had lost every building but an archery range. It had the bank for archers and not one population slot to train one, and the elimination check kept it in the match: "a finished building that can produce such a unit and pay for one now". The check never looked at the cap.
- **Now:** a trainer or a Town Center keeps a seat in only if it has room to train.
- **Without room,** a seat is in only if it can climb back:
  - a worker who can found a Town Center;
  - a worker who can build a house the seat may build (its tech researched);
  - a Town Center site to finish.
- **A seat with nothing but a trainer and a full bank is out.**
- **Unchanged:** any fighting unit, or a unit already in training, still keeps a seat in.

## Build 1053: a defeated seat leaves the board (4 October 2026)

**Rules change; `game.js` changed.** asp67's decision, as in Age of Empires.
- **Before:** elimination set a flag and nothing else. In the 4 October match, Yamato was out at 85 minutes and still stood on the map at 193 with ten buildings and three units. They were listed in GLM's state and could be attacked, and the defeated seats' workers kept fighting under a standing order.
- **Now:** at the step a seat is found eliminated, everything it still has is removed, with the usual death and collapse effects, and marked dead so whatever was targeting it lets go.
- **Quiet:** no battle losses, no lost-building notes and no Town Center handling are written. Nothing here was destroyed by anyone.
- **Other seats** forget the defeated seat's buildings, as they already forgot its units.
- **Only matches with three or more seats are affected.** With two, the first elimination ends the match.

## Build 1052: workers under orders, razed buildings, and a cache-friendly history (4 October 2026)

**Rules and harness change; the rules hash moves.** Three issues asp67 found in a 197-minute, four-seat match (4 October, 02:12).

**Workers under a standing order picked fights:**
- **What happened:** Greek workers attacked Egyptian and Yamato workers nobody had touched, and went on doing it after Greece was eliminated at 56.7 minutes.
- **Measured in the replay:** every one of them was under a `hold` order space-bunny had given before its elimination, still standing. Standing orders pick targets for every member with an attack, workers included, and a worker under an order was exempt from the self-defense rule that otherwise governs it.
- **Now:** a worker under any order never picks a fight. It answers only the unit that has hit it in the last 4 s, within its usual 30, and otherwise keeps its slot. That is the 1 October rule ("a worker fights only for itself"), now under orders too.

**A Town Center remembered standing after the seat's own army razed it:**
- **What happened:** GLM razed Persia's Town Center at (-170, 310) at 179 minutes and moved on before its next turn. Its state listed that Town Center as standing, at 100%, for ten minutes. At 189 minutes GLM attacked it by id, mistaking it for the new one Persia had built at (150, 330), and was told it "died in the seconds between the state you read and this command".
- **Now:**
  - a building destroyed by the seat's own units is forgotten, as units already were;
  - an attack by id on a building the seat only remembered, that has since fallen, is told so ("you remembered it, out of sight, and it has fallen since you last saw it"), not that it died while the model thought.

**Turns took about 100 s instead of about 18 once the history was full:**
- **What happened:** GLM's prompt reached the context budget (110k tokens) at minute 58. From that turn on, every turn took about 100 s, for the rest of the match.
- **The cause:** the rolling history took the newest turns that fit, so once full it dropped the oldest on every turn. The conversation's first message changed every turn, and the server's prefix cache could reuse nothing.
- **Now:** the window's start stays put while the history fits. When it overflows, the start jumps forward once, leaving 60% of the budget (`HISTORY_REFILL`): one full recompute per jump. For GLM's match that is about every 85 turns, instead of every turn.
- **The cost:** the model sees on average about 80% of the budget as history instead of 100%.

**Not changed here:** a defeated seat's units and buildings still stood in the world (elimination only set a flag). Build 1053 removes them.

## Build 1051: two more refusals carry their code (4 October 2026)

**Harness change; the rules hash moves.** In the 4 October match four refusals came back without an outcome code, so the Bench counted them as uncoded:
- `attack_target` with neither a target id nor coordinates is now `attackNeedsCoords`;
- `assign_workers` with neither a resource type nor coordinates is now `assignNeedsResource`.

Both codes already existed for these cases on other paths. The Bench's ratchet on uncoded refusals in the harness drops from 6 to 4.

## Build 1050: a latecomer joins a standing formation at full speed (4 October 2026)

**Rules change (movement); `game.js` changed.** asp67 watched a whole army stand in formation while one chariot, still on its way, crept toward it as if the formation were marching.

**Measured in a replay of that match (23:44, GLM's turn 252):**
- Egypt's chariot (speed 2) closed 82 units on 68 units standing in their slots at 0.54. That is 8 units per 5 seconds, against 30 for chariots moving freely.
- 0.54 is the march's shared pace (0.9, the slowest member's) cut again to 60% because a priest was off healing.

**The cause:** the pace rules ran in the wrong order.
- The slowdown "a priest is healing: the group regroups at 60%" stood first, before the release "a unit still finding its place runs at its own speed".
- So it slowed exactly the units the group was waiting for.
- And once a formation had arrived, nothing released a latecomer from the shared pace at all.

**Now:**
1. **If part of the formation stands in its slots and it is not fighting,** any member not yet in its slot moves at its own top speed.
2. **The chase rules** are unchanged.
3. **A unit still finding its place** runs at its own speed.
4. **Only then the regrouping slowdowns** (a healing priest, stragglers behind the body), for the units already in place.

While a formation marches, nobody stands in a final slot, so the shared pace holds as before.

## Build 1049: an unknown move mode is refused with a code (3 October 2026)

**Harness change; the rules hash moves.**
- **The refusal:** `move_units` with a mode or `targets` value that does not exist (space-bunny sent `mode: "attack"` in two matches) was refused with the right text but no outcome code, so the Bench counted it as uncoded.
- **Now:** it is `moveBadMode`, classed as a reference error: the command named something that is not there.

## Build 1048: checkpoints that say where a replay leaves its recording (3 October 2026)

**No rules change in play; `game.js` and the harness changed, so the rules hash moves.** Transcripts recorded before this build no longer re-simulate on it, as with any such change.

**Why.** asp67's 19:53 match is the first of the day that does not re-simulate. Its world hash differs at step 15109, in the first fight of the siege on Persia, after matching at step 14838. Nothing was input between the two, and every seat's view stayed identical. A whole-world hash per input could only say that something differed somewhere in those 270 steps. These were ruled out:
- wall-clock reads in the rules;
- the camera, sound or panels writing to units;
- spectator input reaching unit orders;
- the renderer's unit-list order and measured footprints;
- standing orders;
- the age-up that fell in the window.

The cause is still open.

**What changes:**
- **Every 200 steps (ten game seconds) a transcript records a `checkpoint`.** It carries no input: just the world hash and a digest (`Game.stateDigest`), taken at the end of the step, where a replay compares. Per seat, the digest holds:
  - a hash of resources, age and research;
  - its units and buildings, each as one hash.
- **Every sixth checkpoint (the first, seventh, …) adds per-entity detail:** every unit (by handle) and building as four one-byte hashes, for position, health, orders and targets, and timers and cargo.
- **A replay compares each checkpoint and names what differs:** the seat, the part (resources, units, buildings, nodes) and, at a detailed checkpoint, the entity and kind of field. `tools/bench/transcript-replay.cjs` also prints the replay's own values for those entities.
- **Measured on the 18:34 match:** 469 checkpoints add 305 KB to a 6.1 MB transcript.

## Build 1047: no zooming out to the island in the middle of a siege (3 October 2026)

**No rules change; spectator camera only.** asp67 watched it live, in the siege on Persia's Stone Age town (3 October, 19:53 match): the camera "zoomed out in waves" to the whole island, which then sat in a third of the screen. Build 1046 fixed a real bug of the same look in the analyzer, but not this one.

**The cause:** the wide calm shots cut in during the fight.
- **A siege counts as a fight only around a blow:** within 1.5 game seconds of one landing, or while an attacker is within reach. Militia running after villagers and walking between houses are out of reach most of the time.
- **In those gaps the calm shots won:** an age-up (GLM's, as the siege began) queued the compare sweep, every camp from above at half-height 90, and the overview, due every 75 seconds, followed it. Fight 24, compare 90, 90, 90, overview 496: each a cut, each wider.
- **Measured in a replay of the match.** The match itself stops re-simulating at the siege's first fight, so the siege could not be replayed exactly.

**The fix:**
- **The compare sweep and the overview wait** until no blow has landed anywhere for 10 seconds (scaled by the timelapse factor). They are deferred, not dropped. The closer calm shots still fill the gaps between blows.
- **The overview fits the island to the screen,** as the analyzer's opening shot does, instead of a fixed 62% of the map size, which on a wide monitor left the island in a third of the screen.

## Build 1046: the auto camera no longer zooms out of a long fight (3 October 2026)

**No rules change; spectator camera only.** asp67: in a long fight for a settlement, the auto camera zoomed out in waves, further each time, until the whole island sat in a third of the screen.

**The cause, in the analyzer's re-simulated mode:**
- **The stage handed its director copies, not entities.** Each frame's scene names a unit's target as a plain copy, and the stage passed it on as the unit's `attackTarget`. The director added each copy to the fight as a new participant: frozen where the target stood then, and never dying.
- **A unit gone from the scene kept its last health.** Its last look still had it alive, so the director never let go of it either.
- **The result:** a long fight collected a ghost for every frame, spread over everywhere it had been, and the camera widened to hold them all. When a fight lapsed and a new one started, the frame snapped back, then widened again.
- **Measured:** in a fight that only walked 50, the old stage left 52 participants instead of 2 and a frame of 56 instead of 24. It keeps growing with the ground a fight covers.
- **The live arena was not affected:** its director is handed real entities. Replaying asp67's 18:34 match through the live director, no fight framed wider than 59.

**The fix:**
- **Targets resolve to the stage's own entities,** once the whole scene is placed.
- **Whatever leaves the scene is marked dead** for the director.

**A backstop in the director, from a first diagnosis that was wrong** (participants walking away):
- a fight is framed on who is fighting now;
- its frame has a ceiling (half-height 90), as the other shots have;
- the zoom eases toward a new size instead of jumping.

## Build 1045: holding units defend what they stand under; "noDefenders" counts every fighter (3 October 2026)

**Harness and prompt change (prompt agents-rule-v105); `game.js` changed.**
- **Hold defends the owner's things, not only itself.** In build 1044 a holding unit answered only attacks on its own group. A swordsman hacking at the tower 5 from a holding militia was left to it: the militia's own reach is about 1.5, and nobody had hit it. Now an enemy attacking anything of the seat's (a unit, a building, a farm) is answered like an attacker: by every holding unit whose slot is within 19 of it, released the same way.
  - What burns more than 19 from their spots stays the model's call. Holding units are not pulled out to it.
- **`threats.underAttack[].noDefenders` counts every fighter on site** (asp67's review of build 1044). It counted only the idle soldiers the auto-defense reflex sends, so guards, patrols and holds fighting the raider right there were reported as nobody. The fault is older: build 1042 carried it over from the UNDER ATTACK line's "no defenders in range". It now uses the reflex's own on-site test: anyone of the owner's fighting near the raider.

## Build 1044: a "hold" mode for defenders (3 October 2026)

**Harness and prompt change (prompt agents-rule-v104).** asp67 saw defenders break formation and wander out of a Town Center's or a tower's reach into the open, after whatever shot them, ruining the defense.
- **The cause.** Guard picks up any enemy within 48 of its post and chases an attacker up to 64 (hard cap 96). A tower shoots 18.

**What `hold` does:**
- **A new `move_units` mode.** On the way it travels as guard does. At its post, each unit keeps to its own formation slot:
  - it attacks unprovoked only what is within its own attack range of that slot (plus 1);
  - it answers an attacker only within **19** of that slot;
  - it lets an attacker go the moment it backs off past that;
  - idle members wait in their own slots while others fight.
- **The leash is fixed at 19, one past the longest reach in the game.** Ranged units are capped at the tower's 18, so anything that can hit a holding unit from its slot is within its answer, and nothing can shoot it from where it may not go.
- **`tests/hold-mode.test.cjs` keeps watch on future range changes.** It measures every unit of every civilization with every range bonus its civilization can research, and every building that shoots, the way combat measures reach. If any of them reaches 19, the test fails.
- **The leash is per slot, not per group:** a unit at the end of a line answers what it can reach without the middle running out.
- **The trade-off, told to the model:** melee units on hold will not run down archers, so hold belongs under one's own towers.

**Also in this build:**
- **`commandLimit`** (a command past the per-turn cap) is now in the Bench taxonomy as a constraint. It was emitted as a literal, so the taxonomy test never saw it, and the Bench counted it as unknown.
- **Build 1043's one-line state is kept.** The A/B with build 1042 (same seed and seats, 3 October) found no difference in how the models read the state:
  - no parse failures and no commands naming things that are not there;
  - refusals were timing and cost only;
  - memory fields were quoted more often.

  Prompts at the same turn were 1.2k to 9.5k tokens smaller.

## Build 1043: the game state goes to the model on one line (3 October 2026)

**Harness change: what a model is sent.** An A/B asked by asp67, to decide which format becomes permanent. Build 1042's match (3 Oct, 17:05) was sent the state indented; this build sends the same JSON on one line, without whitespace.
- **Why:** indented JSON measured 1.9 times the characters of the same state.
- **Applies to:** the current-state message of every turn, and the final word's state.
- **Unchanged:**
  - earlier turns in the history were already one-line recaps;
  - transcripts store the state as an object;
  - the live transcript viewer and the transcript analyzer still show it indented.

## Build 1042: a seat remembers the enemy units it has seen (3 October 2026)

**Harness and prompt change (prompt agents-rule-v103); `game.js` changed.** Build 1041 made a lost contact always said, but a CONTACT line was still a moment, gone next turn, and what it meant was the model's to carry. asp67's design: enemy units are remembered the way nodes and buildings already are.

**The state:**
- **`enemyUnits` is the seat's memory.** `visible: true` is in sight now. `visible: false` is how and where the unit was last seen, with `secondsAgo`. Each entry carries its health, and a worker carries its cargo, as seen.
- **`sightedAt`** is where this pass through sight began, when the unit moved from there: with the last-seen spot, a heading.
- **Fifty are listed:** in sight first, then the most recently seen. The rest stay remembered and move up as listed ones leave.
- **A unit leaves the list** when its last-seen spot, having been out of sight, is seen again without it.
  - A unit walking out of a view still being watched keeps its spot.
- **It is forgotten only for what the seat could know:**
  - it was seen to die;
  - the seat's own units killed it;
  - its owner is defeated.
  - One that died unseen stays remembered: its fate is unknown, and dropping it would say it died.
- **`gameStats.opponents[]` adds `seenAlive`**, for rivals already met: the rival's units seen and not seen die, by type, including ones whose whereabouts were lost. **`seenSecondsAgo`** says how old those sightings are. A 30-strong army that slipped away is no longer forgotten with its last position.
- **`recentEvents` keeps only what became of orders.** These lines went:
  - CONTACT and CONTACT LOST: now the memory;
  - UNDER ATTACK: already `threats.underAttack`, which gains `noDefenders: true` when nothing answers;
  - LOSS and KILL of buildings: in `lostBuildings`, the battles and `enemyBuildings`.

**Attack by id:**
- **`attack_target` by `targetId` names only an enemy unit in sight, or a building.** A remembered unit is refused with its last-seen spot and age, and told that `targetX`/`targetZ` there sends an attack-move.
  - New outcome code `targetOutOfSight`, classed as reference.
  - By id, an army had followed a unit through the fog to wherever it went, which no scout had told the seat.
  - A unit in sight in the state the model answered is honoured as before.
- **Answering "not found" for a remembered unit that died unseen** would have told the seat it died, so that is refused the same way.

**How it is fed:**
- **The contact scan feeds it** about once a second per seat, so a scout passing between two turns is remembered.
- **The state build refreshes it** on a copy, which the commit merges with what the scan learnt meanwhile: building a state still changes nothing.

**Readers:**
- **The analyzer** draws only `visible` units as confirmed, and dates a remembered one by `secondsAgo`.
- **The Bench's random baseline** names only units in sight.
- **The history recap** counts in-sight units only.

**Cost, measured in two 30-minute four-seat realm matches** (rule-based seats observed through the harness, pretty-printed state as sent):

| | Median | p90 | Max |
|---|---|---|---|
| Added tokens | +0 | +1.7k / +2.2k | +2.9k |

- The median is +0 because most turns have no enemy known.
- The maximum is the 50-entry cap.
- A remembered entry costs about 47 tokens, 58 with `sightedAt`. An in-sight one gains about 11 (`healthPct`, `visible`).

## Build 1041: what a seat sees and what it only remembers (3 October 2026)

**Harness and prompt change (prompt agents-rule-v102); `game.js` changed.** asp67 asked whether models mixing up what is in sight and what is only remembered was our fault.

**It largely was.** In asp67's 3 October match, space-bunny wrote "their field army is dead" on ten turns while Egypt had 9 to 17 soldiers. The trigger was ours.
- **The cause.** A "CONTACT LOST" was left out when the unit had not moved while in sight (since build 671, 21 Aug: "one fact reported twice").
- **What that did in a fight.** Enemies stand still. When the watcher died, the seat got a sighting followed by silence: the units were simply gone, which reads as dead.
- **The model's part.** The same turn's battle report showed Egypt had lost nothing, and space-bunny did not read it.

**Changes:**
- **CONTACT LOST is always reported.** A unit that had not moved is reported "…last seen at (x, z), where it was sighted": the view of it ended, not the unit.
- **Remembered enemy buildings carry what was seen** (`visible: false`): health as last seen, taken on the turn it was in sight or when it was first discovered between turns.
  - A building destroyed out of sight stays listed until its spot is seen again, as a resource node keeps its last-seen amount.
  - Before, a remembered building reported its live health and vanished the moment it fell, both things the seat had not seen.
  - A Wonder stays public: its fall is known as its standing is.
- **Battle sides always carry `lost`**, `{}` when nothing was lost. An absent key had been the only sign.
- **The prompt says:**
  - "enemyBuildings" lists every rival building found, and `visible: false` is remembered as last seen and may have changed;
  - enemy units out of sight are not remembered;
  - a CONTACT LOST "where it was sighted" says nothing about whether the unit still lives.
- **Unchanged (asp67):** after contact, a rival's `population` and building count stay public, but not its unit or building types.

## Build 1040: a fight's card no longer says "lost 3 of 0" (3 October 2026)

**No rules change; `game.js` changed, so the rules hash moves.** The chronicle's fight card says what each side lost of how many took part (asp67 saw "lost x of 0").
- **The cause.** "How many" counted only what struck or healed in the fight. A side whose buildings or unarmed units were cut down without a blow back was lost from a count of 0.
- **The fix.** The battle record now also keeps what was struck, per owner (`hit`), beside its sides. The card counts striker and struck together.
- **Models are told the same as before:** `battles` in their state still reports what each side struck with, and what it lost.

## Build 1039: chopping and mining share one gap, 0.5 s (3 October 2026)

**No rules change.** For consistency (asp67), chopping and mining now both wait 0.5 s per map cell (b1038 had 0.55 s and 0.625 s).

## Build 1038: chopping and mining sound twice as often (3 October 2026)

**No rules change.** A work sound is spaced per kind of sound per 14-unit map cell, so twenty miners on one node shared a single click every 1.25 s, which sounded odd (asp67). Chopping now waits 0.55 s (was 1.1 s) and mining 0.625 s (was 1.25 s). Farm and berry harvesting (1.6 s) and building are unchanged, and the cap of 18 world sounds a second still holds.

## Build 1037: one selection colour, pale yellow (3 October 2026)

**No rules change.** The ring under a selected unit or building was green, and green is a seat's colour (asp67). It is now the pale yellow of the resource-node ring (b1036). All three use one tint, `EngineRenderer.SELECT_TINT`.

## Build 1036: a picked resource node is ringed (3 October 2026)

**No rules change.** While a resource node's info card is up (b1034), the node is ringed on the ground. It is the same ring as a command marker, in pale yellow, which is no seat's colour (asp67), and wide enough to take in a stone or gold deposit. It goes with the card, when the node runs dry, or when a new match starts.

## Build 1035: final words are asked with the seat's memory (3 October 2026)

**No rules change; a harness change** (the final word is unscored, so no metric moves).
- **The question.** asp67 asked whether the hallucination in final words came from what the models were given.
- **The answer was yes.** The closing question went out as one message: the final state, the match in numbers (added in build 564, after three of four models wrote that they never got started) and the question, with no objective, no plan and none of the seat's own turns. The post-mortems read like it: "likely while I was still building up my economy", "must not have scouted", "looking at the numbers".
- **Now it is built like a turn** (`buildTurnRequest` with `closing`). The standing objective and plan and the rolling history of the seat's own turns come first, sized to its context budget. The present message carries the final state, the match in numbers and the question; it does not ask for a move, and it has no Wonder countdown or advice.
- **It stays one seat's own view.** Nothing it did not see is added.
- **The `final_word` record gains `context`**: messages and characters sent, so a thin answer can be told from a thin context.
- The single-message form remains only for a seat whose final state could not be built.

## Build 1034: the inspect card in broadcast mode, and for resources (3 October 2026)

**No rules change.** `game.js` changed, so the rules hash moves, but only the spectator's click picker did.
- **Broadcast mode** hid the inspect card along with the operator panels (b1011), so a click picked a unit and showed nothing (asp67). The card now shows while something is picked and goes when a click lands on nothing. There is no hint card on the picture.
- **Resources can be clicked**, in every spectator view: a tree, a stone or gold deposit, berries. The card says what it is and how much is left. A unit or building on top of a node still wins the click.

## Build 1033: a worker takes its load home after a fight (3 October 2026)

**Rules change.** asp67 saw a worker carrying stone home get attacked. It killed the attacker, went back to its stone node still carrying the stone, and stood there.
- **The cause:** after the fight the worker resumed as a gatherer at its node. But a worker starts gathering only with empty hands, so it waited at the node for good.
- **Now:** a worker still carrying a load walks to the nearest finished Town Center first. The delivery then sends it back to its node or field as usual. The load is not banked on the spot.
- Builders and scouts already went back to their site or trip; that is unchanged.

## Build 1032: the re-simulated replay shows what a live match shows (3 October 2026)

**No rules change.** asp67 found the analyzer's re-simulation missing its indicators, its daylight running backwards, and its timeline flaky.
- **Effects.** The worker runs the rules with a silent renderer, so arrows, stones, hit flashes, dust and battle rings never reached the stage. It now records those calls and sends them with each frame, and the stage replays them on its own units. A long jump shows only its last two seconds, none of what it skipped.
- **The strategic layer** draws over the replay: base and army flags with their counts, and the battle marker. The battles come from the replayed world.
- **Command markers.** The intent layer's target markers are fed with each decision's commands as it takes effect. The decision bubbles stay off (asp67): the list beside the stage reads them, and at replay speed they would only flash.
- **Age-up waves** come from the replayed seats, but not during a jump.
- **Daylight runs on the replayed world's own match clock**, as live. It used to be interpolated between the decisions' recorded times. Those are when each seat was asked, while the decisions are ordered by when the answers took effect, so a slow answer could follow a later question and the light ran backwards: night, day, night, day.
- **The timeline:**
  - A moment picked on the power or resource chart, or a chapter, now moves the replay. Before, only the list moved, and the next frame took it back.
  - A decision picked in the list stays picked when another seat's decision took effect at the same step.
  - The slider is no longer reset under the pointer while it is dragged.

Checked on a stand-in-model match re-simulated in the browser (128 world hashes certified): the daylight never ran backwards, and battle rings, the battle marker, the army flag and command markers appeared with the fight.

## Build 1031: speed labels without game.js (3 October 2026)

**No rules change.** The speed labels (b1020) read the normal pace from `Game`. A page that drives `ui.js` without loading `game.js` would have thrown there; the Platform's viewer is one. They now fall back to the normal pace, 2.

## Build 1030: "Reasoning effort", always a dropdown (3 October 2026)

**No rules change. Nothing changes on the wire.** At asp67's request:
- **The field is named "Reasoning effort"** (Denkaufwand, Esfuerzo de razonamiento, 推理强度).
- **It is a dropdown in every case.** Where the server offers no choice it is disabled and reads "Not supported", and the note refers to Extra request body (Advanced settings).
- **Anthropic's and Google's own APIs** list their budgets instead of a number box:
  - Anthropic: 1024 to 32000 tokens.
  - Google: model decides, 1024 to 24576 tokens, or off.
  - A budget typed before stays one of the choices.
- **The same protocols on another server** (vLLM, Unsloth, a gateway) do not promise to read a budget, so they are "Not supported". asp67's GLM on vLLM via Anthropic's protocol is one of these.
- **A value set before on a server now "Not supported"** is not dropped and no longer sent unseen: it moves into the extra request body in the exact form it was sent in. For example, a 4096 budget becomes `{"thinking": {"type": "enabled", "budget_tokens": 4096}}`, and "off" becomes `chat_template_kwargs.enable_thinking: false`. What the extra body already says is kept.

## Build 1029: Extended thinking moves up to Model and budgets (3 October 2026)

**No rules change.** Now that its choices come from the server (b1028), the thinking field sits directly under the model choice instead of in Advanced settings.
- **Extra request body stays in Advanced settings.** For a server that does not say how its thinking is set, the note under the field refers to it there.
- **Advanced settings no longer opens by itself** for a thinking conflict; that warning now stands beside the field.

## Build 1028: the thinking dropdown asks the server (3 October 2026)

**No rules change.** asp67 asked for the thinking choices to be read from the server. Choosing a model, or a successful Test connection, now asks the server what that model offers. The dropdown lists exactly that, and each value is sent in the one form that server reads, because a key a server does not know is ignored without a word.

| server | where it says | sent as |
|---|---|---|
| OpenRouter | its model list, `reasoning.supported_efforts` / `mandatory` / `default_effort` | `reasoning: {effort}`, off = `effort: "none"` |
| Ollama | `/api/show`: `thinking.values`, or `capabilities` on versions without it. gpt-oss gets its documented levels by family | `think: level / true / false` |
| llama.cpp | `/props`: the levels its chat template compares `reasoning_effort` against; on/off if it reads `enable_thinking` | `chat_template_kwargs` |
| Unsloth Studio | `/v1/status`: `reasoning_effort_levels`, `reasoning_style`, `reasoning_always_on` | top-level `reasoning_effort` / `enable_thinking` |
| api.openai.com | the documented efforts | `reasoning_effort` |

- **Servers that do not say** (vLLM, SGLang, other gateways) read "Not provided by this server" and point to Extra request body.
  - A value chosen before is kept, marked "set earlier", still sent as before, and can be cleared.
- **A value the newly chosen model does not offer is cleared**, so nothing is sent only to be ignored.
- **Anthropic and Gemini** keep their thinking-budget field.
- **Until the server has been asked** (an entry not tested since), the dropdown is the old one.

Checked against the real OpenRouter list (332 of 466 models state their options) and a local Ollama 0.34.2.

## Build 1027: the match header asks the server too (3 October 2026)

**No rules change.** Build 1026 fixed only one of the two places that name a seat's server. The connection test stopped reporting the protocol as the server, but the match header has a probe of its own. That probe still answered "anthropic" for any seat on Anthropic's protocol, so the live lineup and the transcript kept recording asp67's vLLM GLM as Anthropic. It now asks the server like any other seat. Only Ollama's own protocol still names its server.

## Build 1026: the protocol is not the server (3 October 2026)

**No rules change. The recorded `servedBy` changes meaning for Anthropic- and Google-protocol seats.**
- **The bug.** A seat speaking Anthropic's or Google's protocol was recorded and shown as "served by anthropic" / "served by google", whoever ran it. asp67's GLM on vLLM, spoken to in Anthropic's protocol, appeared in the lineup as served by Anthropic.
- **`servedBy` now holds only what the server reports about itself** (`owned_by` in its model list), whatever protocol it speaks. The exception is Ollama, which only Ollama speaks.
  - The real Anthropic and Google APIs report no owner, so their `servedBy` is null.
  - The protocol is recorded, as before, in `provider`.
  - Transcripts from earlier builds keep the old meaning.
- **The lineup shows the protocol as a tag of its own**, "protocol Anthropic", beside "served by vllm".

## Build 1025: a known login server fills itself in (3 October 2026)

**No rules change.**
- **The OpenRouter preset** ("＋ Add from preset…") now starts on the login button instead of an API-key field. Its notice says to log in, then test the connection.
- **OAuth2 opens with a "Login server" choice:** OpenRouter, or another login server.
  - Picking OpenRouter fills in the endpoint and the dialect, and only the button remains.
  - Picking another server clears an OpenRouter endpoint and shows the server's fields.
  - Switching ends a login, because a login belongs to its server.
- The other cloud presets (Anthropic, Gemini, OpenAI) already filled in endpoint, dialect and API key, and are unchanged.

## Build 1024: OAuth2 is a login button (3 October 2026)

**No rules change.** The OAuth2 form asked for a pasted token, or a token URL, client ID, client secret and scope. asp67 found it too much for anyone who doesn't know OAuth.
- **OpenRouter:** with an openrouter.ai endpoint, OAuth2 shows only "🔑 Log in with OpenRouter". A popup opens OpenRouter's login, and WAR receives a key of its own. There is nothing to copy.
- **Any other login server** (a company gateway, Keycloak and the like): its authorize URL, token URL and client ID, then "🔑 Log in".
  - The card shows the callback address its admin registers.
  - The browser login uses PKCE, so there is no client secret.
  - Tokens are refreshed a minute before they run out.
- **What went:** the client-credentials fetch and its client secret. A secret saved in the library is deleted when the library loads. A token pasted under the old form keeps working and shows as logged in.
- **Anthropic and Gemini** keep API keys: neither offers a login third-party apps may use.

## Build 1023: sound on by default, effects softer (1 October 2026)

**No rules change.**
- **Sound is on by default.** The browser allows sound only after a gesture, so it starts with the first click or key press. A mute set before that holds for the page and across our own scene changes. A reload starts unmuted again.
- **Effects** are at 0.336, 0.8 of b1011's 0.42. An effects level saved at either earlier default (0.6 or 0.42) is read as "default" and gets the new one.

## Build 1022: the auto camera is on by default (1 October 2026)

**No rules change.** A watched match opens with the auto camera (🎬) on. Switching it off lasts for that match.

## Build 1021: the Wonder countdown runs at the 1× pace (1 October 2026)

**Rules change.** asp67 set the Wonder hold for the new speed names:
- **The countdown unit.** The countdown still shows 600 seconds, but each is a second at the 1× pace: 2 game seconds. A Wonder must therefore stand 1200 game seconds (it was 600).
  - At 1× a seat has ten real minutes.
  - At ½× a countdown second takes two real seconds.
- **The pace while a Wonder stands.** 2× falls back to 1×, and ½× stays ½× (until build 1020 every speed fell back to the old 1×).
- **What models are told.** `secondsUntilYouWin` and `secondsUntilEnemyWins` are both real seconds now. The owner's number used to be game seconds.
- **Transcripts** record `wonderPace` (game seconds per countdown second). A transcript from before this build has none and replays with 1, as it was played.
- **The Bench and the golden traces** stay at pace 1 (`Realm` `normalSpeed`), so their Wonder is still 600 game seconds.

## Build 1020: the old 2× is the new 1× (1 October 2026)

**The default pace doubles; the speeds themselves do not change.** asp67 renamed them:
- the old 2× is now **1×** and is where a match starts;
- the old 1× is **½×**;
- the old 4× is **2×**;
- 1.5× left the menu.

Transcripts record the multiplier as before. A match at the new default records `simSpeed: 2`, so it compares with the old 2× matches, not the old default ones. A standing Wonder still holds the match at the old 1×, which is now labelled ½×. The Bench and the golden traces stay at the old default pace (`Realm` option `normalSpeed`, default 1).

## Build 1019: a harvester's close-up is filmed from a standing camera (1 October 2026)

**No rules change.** In a close-up of a harvesting worker, the camera stays where the shot began. It turns to follow the worker instead of travelling beside it. As the worker walks to its drop-off it gets smaller in the frame, as it would for a camera on a tripod. Every other close-up (scouts, the head of a march, builders, fighters) still moves with its subject. The analyzer's autocam does the same.

## Build 1018: shoulder pads at 0.8 (1 October 2026)

**No rules change.** 0.7 of the old size was too small, so every unit's shoulder pads are now 0.8 of it.

## Build 1017: smaller shoulder pads (1 October 2026)

**No rules change.** Every unit's shoulder pads, the riders' included, are 0.7 of their old size. They sit where they did.

## Build 1016: shoulder pads for the militia (1 October 2026)

**No rules change.** The militia, the first infantry tier, was the last unit with a bare sleeve top. It now wears the leather shoulder pads too.

## Build 1015: shoulder pads for workers, archers and priests (1 October 2026)

**No rules change.** Close up, the top of a bare sleeve read as a flat disc. Workers and archers of every tier now wear the leather shoulder pads the elite archer had. Priests wear them in their robe's cloth.

## Build 1014: close-ups pulled back further (1 October 2026)

**No rules change.** A close-up now frames its unit at about a quarter of the screen height (b1013: half). Both the worker and the rider framing are twice as wide as in b1013, and the aim stays at the chest.

## Build 1013: the speed control stays open, and close-ups pulled back (1 October 2026)

**No rules change.**
- **Speed control in broadcast mode.** The board was rebuilt whole every second, which took the speed control and the buttons beside the cards out and put them back. The hover dropped and an open speed menu closed under the pointer. Now only the seat cards are rebuilt; the clock text is updated and the speed control stays attached.
- **Close-ups are framed wider.** A worker filled about three quarters of the screen height; it now fills about half (rider framing widened by the same 1.5×). The aim stays at the chest.

## Build 1012: the broadcast button in the bar gets its label (1 October 2026)

**No rules change.** In analyze mode the bar's button back to broadcast mode was an icon alone. The other buttons show an icon over a label, so it stood half their height. It now reads "📺 Broadcast" (Sendung, Emisión, 直播) at their height.

## Build 1011: broadcast mode by default, and quieter effects and ambience (1 October 2026)

**No rules change.**
- **Broadcast mode is how a watched match opens.** The button on its board (now 🔍) switches to analyze mode: the decisions log, the leaderboard and the controls. The bar's 📺 switches back. Esc still leaves broadcast mode.
- **The viewer's last choice is kept** for the next match. Opening or closing the arena does not count as a choice.
- **Audio defaults:**
  - Effects are 30 % lower (0.6 to 0.42).
  - Ambience is half (0.45 to 0.225).
  - Moving any one sound slider saves all five, so a saved effects or ambience level that still sits at the old default is read as "default" and gets the new one. A level set on purpose is kept.

## Build 1010: close-ups, and the live autocam in the analyzer (1 October 2026)

**No rules change.**
- **Close-ups.** The auto camera now and then shows one unit up close: low, from in front at a three-quarter angle, aimed at its chest so the face sits in the upper third. asp67 chose the framing on a posed preview.
  - **Calm phases:** a seat's lone scout, the front of its marching army, or a worker at work, at most every 30 s.
  - **Fights:** a fighter, briefly, once the battle has been shown from its usual angle twice, and not again in that fight for 15 s.
  - **Line of sight:** a close-up is taken only with a clear view. A woodcutter faces its tree, so the strip to the camera is checked against trees, resource nodes and buildings: the front view to either side first, then a profile. A subject seen from nowhere is passed by.
  - **Timing:** a close-up holds at least 2 s against anything of the same urgency. A running close-up no longer looks "gone" to the director, which had let the fight take the camera straight back.
  - **Camera:** it can aim above the ground (`lookY`) and come closer than the user's zoom (half-height 0.8). It follows a close-up's subject tightly and returns to the ground and the normal zoom range when the shot ends.
- **The analyzer's auto camera** over a re-simulated replay is now the live director: fights, marches, scouts and close-ups, cut and composed as in a live match. It used to jump from one turn's hotspot to the next.
  - **The replay world:** the replay scene carries where units are going and what they do, and a drop in health counts as a hit.
  - **Following:** a unit picked on stage is followed, as a click follows one live.
  - **Single turns** (not a replay) keep the hotspot aim.

## Build 1009: the minimap's seat knobs in broadcast mode (1 October 2026)

**No rules change.** The knobs beside the minimap that choose whose map knowledge it shows were still hidden in broadcast mode. They now stay, with the minimap's other controls (build 1003).

## Build 1008: the battle marker lies on the ground (1 October 2026)

**No rules change.** Zoomed out, a battle was marked with a dashed disc facing the camera, unlike every other ring, which lies on the ground. It is now a circle on the ground projected through the camera: the same on-screen size as before (16 to 30 px across at any zoom), foreshortened with the view.

## Build 1007: ground clutter grows in after a cut (1 October 2026)

**No rules change.** After a cut to a wide view, the grass and rubble filled in square by square. One 16x16 tile was built per frame, at full density, and appeared at full height. A wide cut needs about 100 tiles: 109 frames, about 1.8 s at 60 fps.
- **Only what is drawn is built:** a tile starts with its base layer, and its denser layers are built only when the camera is close enough to draw them.
- **A time budget instead of one tile:** 4 ms per frame, 8 ms while more than 24 tiles are missing, which is right after a cut.
- **New tiles grow in:** they rise out of the ground over 0.35 s instead of popping up.
- **Measured** (headless, three wide cuts): from 109 frames to 33 to 40 frames to fill. Close views still build all three layers.

## Build 1006: fields grow rice and wheat (1 October 2026)

**No rules change.** A bronze-age field now carries scattered clumps of plants on soft furrowed soil. An iron-age field is evenly filled, row on row, inside its fence.
- **Yamato fields grow rice:** slender upright blades in fresh green, on darker, wetter soil.
- **Persian, Greek and Egyptian fields grow wheat:** taller straw-yellow stalks with a golden ear.
- **How it is drawn:** the plants are one mesh per field look (`EngineMesh.crops`), shared by every field of that look, so a farm costs one extra draw.
- **Unchanged:** stone-age and neolithic fields, the farm's size and the food it gives.

## Build 1005: priests heal in a fight (1 October 2026)

**A rules change.** A priest under an order is placed by that order, on a stand just inside its healing reach (9.8 of 10.5) beside its patient. The stand was kept as long as the patient had moved less than 1. A soldier shuffling in a fight moves about that much, so the priest was left on a stand 10.5 away, a hair outside its reach, healing no one while it looked to be in range. The stand is now kept only while it still reaches the patient.
- **Measured** on a board where an army fights, with the priest in the army's attack order: heal ticks rose from 50 of 400 to 389 of 400. Ordered next to the army separately: from 54 to 392. A priest with no order, which was never affected, heals 400 of 400.
- **Golden traces:** `battle-40v40` and `wonder-siege`, both with priests, were re-recorded.

## Build 1004: who is still in the game, and workers who defend themselves (1 October 2026)

**A rules change.**
- **Who is still in:** asp67's rule. A seat is out once no unit on the field can fight or build something, and no building can actively produce such a unit, because it is unfinished or cannot pay for one. It is still in with any of these:
  - a unit that can fight: anything but workers and priests;
  - a unit already paid for and in training;
  - a finished building that can produce such a unit and pay for one now: a Town Center a worker, a trainer one of its units of this age (civilization uniques included);
  - a worker that can build something: a producing building's foundation to finish, the resources for a Town Center or a trainer, or a finished Town Center to gather into.
- **What changed against the old rule:**
  - An unfinished Town Center with no worker left no longer keeps a seat in.
  - A Town Center with no worker and no food for one no longer keeps a seat in.
  - Priests and towers never counted as an army and still do not.
  - A Wonder alone does not keep a seat in.
  - A foundation now counts while the seat has any worker, not only while one is assigned to it: a builder pulled away can be sent back.
  - The defeat message says why.
- **Workers defend themselves and nothing else:**
  - A worker hit by a unit fights back against that unit only. It never attacks towers or buildings.
  - It goes back to its job when the attacker falls or is more than 30 from where the worker was hit. Its job includes gathering, farming, building and its scouting trip; building and scouting were lost before, and the worker stood idle at the fight.
  - Workers are no longer drafted into fights they are not part of. Before, every worker on the map was drafted for a Wonder raid, and workers within 28 when the seat had no army, which pulled scouts off their trips.
- **Golden trace:** `wonder-siege` was re-recorded. It had workers drafted to the Wonder.

## Build 1003: speed and minimap controls in broadcast mode (1 October 2026)

**No rules change.**
- **Speed control:** broadcast mode now has a small version of the speed control right of the clock. It is the bar's own control, moved there, so it offers the same 1x to 4x and Pause, with the same Wonder lock, and on the Platform the same speed proposal. It goes back to the bar when broadcast mode ends.
- **Minimap controls:** the minimap keeps its controls (zoom, follow and the rest) in broadcast mode instead of hiding them.

## Build 1002: armies answer towers they cannot see, and stop yo-yoing (29 September 2026)

**A rules change.** A live Platform match (Yamato attacking Egypt's town, 4x tempo, five iron-age towers) was replayed from its checkpoint with the army's orders as they stood. Two failures showed, with four causes.
- **Towers out of sight:** a tower reaches 18 and a foot soldier sees 15. The standing order answered only attackers its seat could see, so a tower firing from 15 to 18 away was ignored: the army went on with its siege, or its march, under the arrows. A unit that did turn on its shooter dropped it again as out of sight, walked back to its slot, was shot, and turned again. **Now** an attacker that hits a member is seen by the group for 3 s after each hit. A tower stays seen until it falls, because it cannot move. Nothing else is seen through the fog.
- **Groups spread wide:** a model often adds fresh troops from home to an army at the front, so one group can stretch 300 units. The chase leash was measured from the group's middle, which then lay far from the fighting. A soldier 20 from the archer shooting it was told the archer had escaped, and walked back. **Now** a soldier answering an attacker is leashed to the spot where it took up the fight: it still cannot be lured across the map, but a far-away middle no longer calls it back.
- **Far members pulled across the map:** every member, however far, was sent at an attacker, and at a tower, only to be too far from it to keep it. **Now** only members within the chase radius (64) take it up.
- **Joining a fight from anywhere:** once one member was engaging, every member could pick a target at any distance. **Now** that reaches 96 at most, except for the order's own named target, which every member is marching to anyway.
- **Measured on the replayed live match (150 s at 4x):** tower damage went from 0 to 96. Seconds spent hit with no target went from 4 to 0. Soldiers taking up the same attacker again after dropping it went from 9 (with only the first fix) to 0. The only remaining releases are legitimate: an attacker more than 60 away, taken up again 13 to 17 s later once the march had brought it within reach. (Corrected: the first write-up read the replay's 50 ms steps as the match's 4x tempo and gave these as 54 to 69 s.)
- **Golden trace:** `battle-40v40` (towers and priests) was re-recorded with this change. The other traces are unchanged.

## Build 1001: a plan sent first no longer moves the refusal marks (29 September 2026)

**No rules change.** The harness numbers a turn's answers by game command ("Command 2/3: ..."), and a plan call is not one of them. The bubbles counted every call, the plan included, so when a model sent its plan first, which is common, each bubble read the answer of the command before it. The refusal cross (✗) and the explore's aim then went to the wrong command. Commands are now counted without the plan.

## Build 1000: whole plans, a quill, clearer bubbles, calmer snow and sand (29 September 2026)

**No rules change.** Everything here is display.
- **Plans:** a plan call's bubble said only "Plan". The plan is now shown whole, the objective and every step, in a bubble on the edge of the view: the left edge first, then the right, beside any panel standing there. It stays three times as long as a turn's bubble with the same text, and outlives the seat's later turns. At most two are shown. A seat's new plan replaces its own, and a third seat's replaces the oldest, in its place.
- **The quill:** research and plans are marked with a quill (🪶) instead of the microscope and the clipboard, in the decisions log, the bubbles, the analyzer, the research card and the leaderboard flyout. The analyzer's "Copy chapters" button keeps its clipboard.
- **Bubbles on buildings and resources:** a bubble that stands on a building or a resource now stands its own height higher, so its bottom is where its top was, and the ring and what it marks stay visible. This covers training and research at their building, a site being built, a resource being gathered, and a building attacked or repaired by id. A bubble slid along a path or resting on an edge is not lifted.
- **One card for calls out of view:** when two or more of a seat's calls point out of view, they become one card on the edge, one line per call in the turn's order. A call whose point is in view keeps its own bubble there.
- **Broadcast cards:** each seat's top line ends with its population slots, the cap from houses and Town Centers (🏠). The tooltip gives slots used and the cap.
- **Snow and sand:** since bloom, lit snow and sand came out of the tone curve at 0.97 and 0.96 in their brightest channel, past the top of the bloom's knee. That meant full bloom on near-white ground and washed-out detail. Dry ground is now a touch darker: ×0.89 on winter maps, ×0.91 on desert maps, bringing noon ground to about 0.88. Water, summer maps and everything else are unchanged. Measured on a zoomed frame around a Town Center, saturated pixels went from 4.3% to 0.75% on winter and from 2.8% to 0.9% on desert.

## Build 999: an order on a Wonder goes to the Wonder (29 September 2026)

**A rules change.** An army sent at a Wonder with `attack_target` got lost on the way. The march is a standing order, and every 150 ms it gave each soldier the nearest visible enemy within 48 units, unit or building alike. The named target was just one candidate among them, so a villager or a house nearer than the Wonder won, and the army ground its way through everything on the route.
- **What happens now:** while the named target is a living Wonder, finished or under construction, the only targets the army picks are the Wonder and whatever attacks it. Retaliation still comes first, towers ahead of mobile attackers, and afterwards the army goes back to the Wonder. Anything else it held from before is dropped.
- **Once the Wonder falls:** the assault carries on around it as with any named building.
- **The model is told:** the order's answer ends with "A Wonder is their only target: on the way they fight back only against what attacks them."
- **Unaffected:** orders on any other target, attack-moves to coordinates, and the human player's orders on anything but a Wonder. A human's attack order on a Wonder follows the same rule.

## Build 998: the minimap's row numbers line up in broadcast mode (29 September 2026)

**No rules change.** The 1-7 row labels beside the minimap stopped a fixed 45 px above the panel's bottom edge, to leave room for the camera toolbar under the map. Broadcast mode hides that toolbar and the panel shrinks, so the seven numbers were squeezed into a column 20% shorter than the map: up to 38 px off their rows at every UI size. The column is now exactly the map's height, whether the toolbar is shown or not. The letters were never affected. In normal spectator mode the numbers were 1-2 px off and are now exact.

## Build 997: broken tool-call markup is refused, not run (28 September 2026)

**A harness change.** GLM-5.3 writes tool calls in its own tag format, which the server turns into JSON. When its tags came out broken, the calls were cut apart in the wrong places. In one case a reason swallowed the whole next command as text, `…flowing<tool_call>train_unit<arg_key>reason</arg_key>…`: the first call ran with that reason, and the second never ran and was never mentioned. In another a key read `archer</arg_value><arg_key>reason`. It is rare: once in 185 GLM turns of a recorded match, and never from the other models.
- **What happens now:** a call whose arguments (keys or values) contain `<tool_call>`, `<arg_key>` or `<arg_value>` is not run. It is not repaired either, since the harness does not play for the model. It is answered: its arguments contain raw tool-call markup, nothing written inside it was run, including any command after the break, and each command must be its own tool call with plain JSON arguments.
- **Outcome code:** `rawToolMarkup`, classed as a malformed call (reference).
- **Display:** the decision log and the intent bubbles show such a reason only up to the first stray tag. The transcript keeps the raw arguments.
- **Unaffected:** ordinary reasons with angle brackets ("gold <3 per trip") run as before.

## Build 996: place and colour on the broadcast cards (28 September 2026)

**No rules change.** In broadcast mode, each seat card's bottom line now starts with the leaderboard's rank medallion (gold, silver, bronze), sorted as the leaderboard sorts. The cards themselves keep seat order. The seat's colour runs down the card's left side as a bar, as on the intent bubbles.

## Build 995: the lineup at the bottom, bubbles below the top bar (28 September 2026)

**No rules change.**
- **The lineup card:** as it floats over the opening of an arena match, it now sits at the bottom centre. In broadcast mode it sits above the caption row.
- **The bubbles:** they kept a fixed 56px from the top of the view and slipped under a top bar that the UI size and its own wrapping make taller. The top margin is now measured from the bars actually there: the arena's status bar, the game's resource bar and the broadcast board.

## Build 994: every command gets its bubble (28 September 2026)

**No rules change.** A command only got an intent bubble when it pointed at a place on the map. Otherwise only the first reason of a turn that pointed nowhere was shown, over the base. Training without a rally point, research, age-ups and waits never showed.
- **How big the gap was:** in a recorded 4-seat match, 132 of 372 turns lost at least one command from the map. By command: 128 of 306 trainings, all 44 researches, all 30 waits and all 11 age-ups.
- **What changed:** every command now gets its own bubble. One that points at a place gets its ring and its bubble there. One that points nowhere gets its bubble at the building that carries it out, and no ring: the building that trains the unit, the one the tech is researched at, or else the Town Center.
- **Result:** in that match, every command with a name now has a bubble.

## Build 993: the intent bubbles name their call (28 September 2026)

**No rules change.** After the model's name, every intent bubble now shows the call it stands for. The decision log's own icon for the action comes first, then just what was called:
- the unit, the building or the research;
- the next age;
- the workers and their resource ("3 → Wood");
- the tile or the coordinates;
- the attacked target's type.

A command given without a reason is named by the call alone, instead of repeating it underneath in italics. A turn that points nowhere, such as a training or a research, keeps its call on the bubble over its base.

## Build 992: the broadcast flash follows its caption (28 September 2026)

**No rules change.** In broadcast mode, a decisive moment's caption comes with a brief band of light. The band used to cross the middle of the picture while the caption stood at the bottom left. It now runs behind the caption, brightest where the caption starts, and scales with the UI size as the caption does.

## Build 991: stone and gold follow uneven spawns (28 September 2026)

**A rules change for callers with uneven spawns; WAR's own maps are unchanged, node for node.**

- **What changed:** stone and gold are laid out in one player's wedge and rotated onto every other player. That is exact only when the Town Centers sit evenly on a circle around the map's centre. A caller that jitters its spawns on purpose, like WAR Platform, which moves the circle's centre, each seat's radius and angle, and shuffles the seats, now sets `terrain.jitteredSpawns`. Each node is then rotated about the spawns' own centre, and every seat's copy is shifted by that seat's own spawn offset. Each spawn's place on the circle is found by its angle.
- **Constraints:** every copy must clear the keep-out around every Town Center and stand on land 15 units off the shore. It may reach 25 units past the symmetric disc. A node with no spot that suits every seat would be left out for all seats alike; in 180 measured maps none was.
- **Measured on 60 Platform maps per seat count:** the nearest three stone nodes differed between seats by a median of 11 / 20 / 18 % (2 / 3 / 4 seats), up to 49 % on the worst tenth; the nearest gold by 10 / 17 / 15 %. Both are now 0. Average distances moved by 3 % at most.
- **WAR itself:** the switch is off, so the arena, the campaign and the visual showcase keep the plain rotation. The pinned map fingerprints and golden traces are unchanged.

## Build 990: move_units takes a tile (28 September 2026)

**A harness change.** `move_units` accepts a map `tile` ("C5") as well as coordinates. Coordinates win; the tile is used only when no coordinates are given, and the units go to the centre of that tile. Neither field is required by the tool schema any more; a call with neither is refused with a message naming both. On the Platform, GLM-5.3 twice sent a scout-mode march with a tile instead of coordinates, carrying `explore`'s vocabulary over, and was refused for the shape.

## Build 989: a smaller UI uses the room it frees (28 September 2026)

**No rules change.** With a smaller UI size, the leaderboard still scrolled exactly where the full-size one did. Its height limit is taken from the window and reserves room for the minimap, and under the UI zoom both were shrunk together, so the limit shrank with the panel. The window is now divided back out: the leaderboard runs down to just above the minimap at every size, and scrolls only when its cards really do not fit. The transcript viewer's limits get the same correction. The leaderboard's spectator limit lives in antiquity.css, which loads last, and is corrected there.

## Build 988: a UI size setting (28 September 2026)

**No rules change.** The graphics card at the minimap has a third setting, UI size: Regular, Medium or Small (100, 85 or 72 %).

- **What scales:** the bars, panels, menus, the minimap with its tools, the broadcast board and the captions, each as a whole piece, with type, spacing and icons together. The map keeps its full resolution.
- **Bubbles** scale around the point they stand on, so their anchoring does not move.
- **The decision log** still fills the window's height.
- **Saved** with the other view settings, so it survives a reload.

## Build 987: a bigger Wonder, and towers kept apart (28 September 2026)

**A rules and harness change.**

- **The Wonder is 1.5x its old size.**
  - The mesh is drawn 1.5x.
  - The ring units are kept out of goes from 7 to 10.5 (`Game.WONDER_CLEARANCE`, and the same in `simulation/position-rules.js`).
  - The reach needed to hit it goes from +4.6 to +6.9, so melee still reaches the bigger walls (the pyramid's faces now stand at about 7.6).
  - Its resource clearance goes from 5 to 7.5.
  - Other buildings keep 16.5 from it (was 11). A new Wonder keeps 16.5 from them.
- **Towers keep 15 from other towers** (was 9, like any building).
- **One rule for everyone:** `Game.buildingGap` applies these for the models' placement, the rule-based AI's and the human player's. Every other gap is as before.
- **Why:** Wonders were easy to hold with a ring of towers. With the old numbers, up to 13 towers could reach one attacker at a Wonder; with these, at most 5 can (three on the nearest ring). An army that commits has a chance, and the Wonder reads as the landmark it is.
- **What the data showed first:** in September's matches, 13 of 14 winning Wonders never took damage. Towers decided it in one clear case (10 towers against squads of 3–4) and one borderline one (5 towers against 32 attack orders). Most attacks never reached their Wonder in force.
- **A tower that cannot be placed** because of the spacing now says so: "Towers must stand at least 15 apart; the nearest is N away." Before, the refusal only said "occupied".
- **Golden traces:** `wonder-siege` is re-recorded; units now stand further from the Wonder. The siege plays out the same way, with the same units falling at about the same checkpoints. `opening-economy` and `battle-40v40` are unchanged.
- **Comparability:** the rules and harness hashes move. Wonder and tower results from before this build are not comparable with results after it.

## Build 986: bubbles stay clear of the panels (28 September 2026)

**No rules change.** The panels over the map are not free ground for bubbles: the AI decisions on the left, the leaderboard and the minimap on the right, the transcript and the unit card. A bubble that would sit under one is moved out beside it, toward the middle of the view. This applies before stacking and again after, since stacking can raise a bubble into a panel. Before, bubbles pinned to the left or right edge ended up under the decisions panel or the leaderboard, unreadable.

## Build 985: auto camera and intent on the broadcast bar (28 September 2026)

**No rules change.** In broadcast mode, two small icon-only buttons sit left of the broadcast button: 🎬 auto camera and 🎯 intent. They switch the same things as the spectator bar's buttons, and are green while on.

## Build 984: the auto camera holds for reading and cuts calmer (28 September 2026)

**No rules change.** The auto camera (the director):

- **Holds for reading.** While any decision bubble's point is on screen, it does not cut away, and a shot that runs out is held on. A cut moved the bubbles, and three cuts under one bubble made it unreadable. Only a battle cuts through the hold. The hold ends 20 s after the shot's planned end at the latest, so a busy base cannot keep the camera forever. A bubble pinned to the edge for a point off screen does not count.
- **Cuts calmer.** A merely better calm shot may replace the one on screen only after 5 s (it was 1.5 s), and the calm shots (establishing, economy, following, scouting, overview and the rest) run about a third longer. Battle shots keep their pace.

## Build 983: the damage wave every second (27 September 2026)

**No rules change.** The red damage wave now fires on hits, at most once per ~35-unit patch of map each second. It used to fire at most every 5 s. Every hit asks for a wave (the renderer's hit flash), and the cooldown lives in the renderer, so `game.js` and the rules hash are unchanged. The old 5-second call from `notifyCombat` passes through the same cooldown, so the two never double up. On Platform the viewer's forwarded hit flashes take the same path.

## Build 982: the damage ping is the age-up wave in red (27 September 2026)

**No rules change.** The ping that marks a hit on a unit or building, the one red ring the map drew, is now exactly the age-up wave in red: the same ring, the same 2.4-second pulse out and fade, the same reach. For a building it starts from the walls. It replaces both the flat ring and build 980's smaller glow.

## Build 981: a battle wave on a building starts at its walls (27 September 2026)

**No rules change.** A battle ping is placed at the attacked target, so for a building it sat at the centre, and the first half of the wave ran inside the walls. The wave now starts at the building's footprint and runs out from there, with its inner ring trailing it from the walls as well. Pings in the open are unchanged.

## Build 980: a red battle wave; thinking on the broadcast cards (27 September 2026)

**No rules change.**

- **Battle ping:** where fighting starts, a red wave now runs out and fades, in the style of the age-up wave: a glowing ring with a warmer one inside it. It replaces the flat textured ring. It still shows through the fog, in every lighting style, and is a still glow with reduced motion.
- **Broadcast cards:** a seat whose model is thinking shows the leaderboard's pulsing green dot at the bottom right of its card. The pulse keeps its phase across the board's once-a-second rebuild.

## Build 979: Re-Simulate follows the match; one row of results buttons (27 September 2026)

**No rules change.** The Re-Simulate mode of the transcript analyzer, and the results screen:

- **The decision follows the world.** While the replay runs, the list, the detail panel and the timeline show the latest decision played by the current step. Each recorded answer is matched to its turn by seat and turn number. Before, they stayed on the first entry.
- **One timeline.** The timeline slider moved from the settings row to its own bar above the lists, the detail and the charts it steps through. In Re-Simulate it drives the replay: picking an entry there, in the list, or with the step buttons seeks to the step where that decision was played. The replay's own slider is gone.
- **Auto camera in Re-Simulate.** The chip is in the replay's bar. It aims at each decision as it is played, as in the snapshot mode.
- **Seeking.**
  - A long seek reports how far the rebuild has got.
  - Seeking backward keeps the current picture on screen until the replay reaches the new step; it used to clear the map.
  - After a seek, the replay plays on at once. The playback target used to grow while the worker was busy, so it then asked for everything played "meanwhile", which was a second freeze.
  - Seeking backward still replays from the start, so it takes as long as the replay needs to get there.
- **Daylight.** The analyzer's light follows the match clock at the moment on screen, in both modes. Its own day clock does not run, so the stage used to keep whatever light the last match had left, often night.
- **Epochs.** Buildings and units follow the age-ups: the replay's scene carries each building's age, and the stage restyles a building when it changes, as the live game does. A unit upgraded to a new tier is rebuilt as its new type. Before, each kept the look it had when first seen, so stone- and iron-age buildings stood side by side.
- **Results screen.** Every button in the bottom row has one size and one baseline, and the captions export is framed as one control of the same height. The menu styles the buttons borrowed set a 300 px minimum width and pushed half the row 18 px lower.

## Build 978: every bubble on screen, at the edge it comes from (27 September 2026)

**No rules change.** A bubble whose point is out of view now rests on the edge of the screen in its direction: left and right as before, and now also the top and bottom. A point behind the camera goes to the bottom edge on its side. Bubbles that pile against the top edge stack downward rather than off the screen. A seat acting out of shot is still heard from.

## Build 977: longer world time per round (27 September 2026)

**No rules change.** The lockstep setting ("world time per round") offers 30, 45 and 60 seconds as well as 1 to 20. The game already accepted slices up to 60 s; only the choices were missing.

## Build 976: smaller strategic flags, softer lines (27 September 2026)

**No rules change.** The strategic map's flags are 20 % smaller again, and their lines, with their shadows and foot dots, are drawn at 50 % opacity.

## Build 975: edge bubbles, true scout targets, a bank line on the broadcast cards (27 September 2026)

**No rules change.**

- **Bubbles at the screen edge:** a bubble near an edge used to be squeezed into a column of single words. It now keeps its width, sized to its text up to 260 px, and rests against the edge.
- **Scout targets:** an explore names a tile, and the harness sends the scout to the least-seen walkable part of it. The ring was drawn at the tile's centre, so it did not match where the scout went. Once the harness has answered, the ring and its bubble move to the scout's real target. The answer names the unit it sent, and that unit carries the target. A path is drawn from the scout when the order named none. A refused explore keeps its tile.
- **Broadcast cards:** each seat card has a second line: the civilization and the resources in the bank.

## Build 974: a scout sent this turn stays sent (27 September 2026)

**A rules and harness change.** Take a worker an explore sent earlier in the same turn. A later command of that turn no longer takes it back:

- **Gathering:** `assign_workers` without `from` no longer picks it.
- **Farms:** manning farms no longer picks it.
- **Building:** a builder is no longer borrowed from it (`pickBuilder` takes a `skip` test; only the harness passes one).

**Why:** the explore had already answered "OK - Sent your worker #N". Taking that worker back one command later meant the log showed a scout that never left. Replaying the saved matches of 27 September found this once (turn 21, 20:14 match). The default triage took "1 from wood, 1 scouting", and that scout had been sent one command earlier. A second explore already refused a worker sent earlier in the turn; now every command does.

**Unchanged:** a scout sent in an earlier turn is still the last resort it was.

**A new refusal:** when only this turn's scouts are left, the refusal says so, instead of blaming builders and fighters. Its code, `noWorkersScouting`, counts as a constraint in the Bench taxonomy, like `assignIdleTaken`: the seat sent that scout itself and could have counted.

**Unaffected:** the golden traces never hit this case, so they are unchanged.

## Build 973: arrows to the end, bubbles along the path, flags that glide (27 September 2026)

**No rules change.**

- **Arrows:** the dashed path to a target is drawn to its end, however long. It stopped after 90 dashes (about 200 units), so an arrow followed by the camera ended in mid-field. Only the dashes in view are drawn.
- **Bubbles:** when a target's ring is out of view but its path is not, the bubble slides along the path to the point nearest the centre of the view. A camera following the units, or cutting to part of a long march, now shows what they were told and why. Before, the bubble waited at the destination.
- **Flags:** an army's flag on the strategic map follows its units every frame. It was placed at the group's centre, recomputed four times a second, so it jumped after a marching army.

## Build 972: bubbles no longer cover each other's reasons, and name what they show (27 September 2026)

**No rules change.** Bubbles over nearby rings were stacked only when they stood within 150 px of each other sideways, but a bubble is up to 260 px wide. Two bubbles 150 to 260 px apart overlapped, and the later one hid the earlier one's reason. Stacking now counts each bubble's full width. The page also re-stacks with the sizes the bubbles were actually drawn at, instead of the estimate.

- **Commands without a reason:** their bubble names the command the way the decisions log does, with its detail. For example "🔁 Workers reassigned (Wood)" instead of "assign workers". The log and the bubble share one function for this, so they match in every language.
- **Strategic flags:** 80 % of their previous size, at 80 % opacity.

## Build 971: green when on, and a way out of broadcast mode (27 September 2026)

**No rules change.**

- **Intent and Broadcast buttons:** they turn green while on, like Speed and Auto. Intent is no longer dimmed while off.
- **Broadcast mode:** the broadcast button sits at the right end of the top scoreboard, green, across from the clock. One click turns broadcast mode off. It replaces the faint button in the corner.
- **Scoreboard layout:** the broadcast scoreboard now uses the full width. It was capped at half the screen and wrapped early.

## Build 970: smaller, quieter flags; parchment bubbles (27 September 2026)

**No rules change.**

- **Strategic flags:**
  - The line is half as long (50 px).
  - The flag is two-thirds the size.
  - The cloth is 20 % darker, because it is unlit and outshone the lit world, and drawn at 90 % opacity.
  - An army's military icon moves to the flag's upper-left corner, so it no longer covers the seat badge.
- **Decision bubbles:**
  - Parched parchment at 80 % opacity, with black text at full opacity.
  - Instead of an outline in the seat colour, a band in the seat's badge colour marks the left edge.

## Build 969: in turn-based matches, bubbles wait for the round (27 September 2026)

**No rules change.** In a turn-based match, a seat's rings and bubbles used to appear as soon as its model answered, before the round was played. Now they appear only when every seat has answered and the round fires, together with the decisions log and the captions. An answer the round drops is never drawn. Real-time matches are unchanged.

## Build 968: flags on the strategic map (27 September 2026)

**No rules change.** At wide zoom, Town Centers and armies now carry flags instead of bare badges.

- **The marker:** a white line rises at 45° from the Town Center or the army, 100 pixels long. At its end is the seat's flag.
- **The flag:** it is the flag from the seat's flag poles: the same cloth, colour and badge, baked from the same canvas. It folds with the same wind as the cloth shader, and only when graphics quality is High, like the 3-D flags.
- **Armies:** their flag adds the military icon used everywhere else (⚔️) over the badge. The unit count sits beneath the flag.
- **One size:** every flag is the same size. The count already says how big an army is.
- **Reduced motion:** with reduced motion switched on, the flags hold still.

## Build 967: a bubble for every ring, and a tidier spectator bar (27 September 2026)

**No rules change.**

- **A bubble for every ring.** Each target ring now has its own bubble, standing on the ring. It shows the reason that command gave, or names the command if it gave none. Before, a turn had one bubble, which carried only the first reason. Bubbles over nearby rings stack instead of covering each other. A turn that gives a reason but points nowhere shows that reason once, over its Town Center.
- **One button for the story layer.** The Intent button now also switches the match captions; the separate CC button is gone.
- **Button order.** The spectator bar now reads: Help, Speed, Auto, Intent, Broadcast, Results, Quit.

## Build 966: spectator fixes from the first test round (27 September 2026)

**No rules change.** Nothing a match does or tells a model is different. This build changes only what a spectator sees.

- **Decision marks lie on the ground.** A model's target is now a ring laid on the terrain, in perspective, like a selection ring. A dashed path leads to it from the units that were ordered. A refused order is a grey ring with a cross.
- **No mark without its bubble.** A seat shows one turn at a time: a new turn replaces the old marks and bubble together. A turn that points somewhere but gives no reason gets a bubble naming its commands (in italics).
- **One fade for all bubbles.** Every bubble holds for 6 to 11 s, longer for a longer reason. Then each fades over the same last 1.2 s.
- **Strategic pips.** At wide zoom, Town Centers and armies now show each seat's real badge, the fill and rim from the leaderboard. A base sits on a dark disc.
- **Settings order.** Graphics quality now lists High first, like the lighting list.
- **Controls card.** The card now lists M (mute and unmute).

## Build 965: Fire Arrows (27 September 2026)

**A rules change.** Every civilization gets a new academy technology in the Iron Age:

- **The tech:** Fire Arrows (Feuerpfeile), costing 50 food, 100 wood, 80 stone and 100 gold, researched in 30 s.
- **What it does:** ranged units deal 30 % more damage to buildings. Their building multiplier goes from 0.5 to 0.65; damage against units is unchanged.
- **How it looks:** once it is researched, arrows shot at buildings fly with a small flame at the tip.
- **Models:** they see it in `research.available` like any other tech, with its name and effect.
- **Rule-based players:** they may research it too. It sits last in every tree, so their earlier priorities are unchanged. The golden traces are unchanged, but anchor calibrations that reach the Iron Age with an academy may shift.
- **A bonus reset:** the human player's owner-held tech bonuses are now reset at every match start. This covers Fire Arrows, and also the temple's heal bonus, which used to carry over from one Campaign match to the next in the same page.

## Build 964: sound without the freeze, and an age-up wave (27 September 2026)

No change in what happens in a match or what a model is told.

- **No freeze on unmute:** turning sound on no longer freezes the page for about 3.4 s. Previously all 116 sounds were synthesized on that click. Each is now made the first time it plays, or in idle time, from the exact random state it used to start from. Every sound is sample-identical to before, and `tests/audio-lazy.test.cjs` checks it. The wind and fire loops start a moment after the click.
- **Announcements:** they play their four variants in turn instead of always the first.
- **New sounds:**
  - an age-up stinger;
  - in Campaign, a low horn when your own units or buildings are actually hit (at most once in twenty seconds; a sighting is not an attack).
- **Footsteps habituate:** a long march grows quieter, down to half, and recovers after a few seconds of quiet. Work sounds and everything else are unaffected.
- **Volume:** work sounds and footsteps have their own sliders (default 100 %, so the mix is unchanged). The speaker shows a cross while muted, and **M** mutes and unmutes anywhere except while typing.
- **The age-up wave:** when a seat reaches a new age, a golden ring runs out from its Town Center (Atmospheric and Cinematic lighting; a still glow for reduced motion).

## Build 963: the strategic zoom layer (27 September 2026)

No change in what happens in a match or what a model is told.

In the arena, zooming far out brings up a strategic layer. It fades in between half-heights 90 and 140, and is absent up close. It shows:
- a pip on every Town Center, in its seat's badge;
- each seat's fighting units gathered into groups, drawn as the seat's badge with the number of units in it (workers are not an army);
- a marker on every battle still being fought, taken from the battle ledger and gone once the fight has been quiet for ten seconds.

It uses the seat-true colours of build 962. It only reads the match and is regrouped four times a second.

## Build 962: seat-true colours (27 September 2026)

No change in what happens in a match or what a model is told. The fingerprint's core hash moves anyway, because the minimap is drawn in `js/game.js`. Results before and after are comparable in play, but the re-simulated replay (build 954) offers itself only to recordings made under the same core hash.

A seat still wears its civilization's colour when every civilization in the match is different. Once two seats share a civilization, every seat wears its seat badge's colour instead. The badges are the one palette made to be told apart, and a civilization's own colour could otherwise sit beside a badge's, such as Persian tomato next to seat 2's red. Seat 0 wears charcoal, since its white badge reads as undyed cloth.

These places all use the same helper (`js/identity.js`), so they cannot disagree: units, buildings, the minimap, the leaderboard and its flyout, the status bar's Wonder line, the inspect card and the results. The analyzer colours a recording by that recording's own seats.

## Build 961: strike-synced combat (27 September 2026)

No change in what happens in a match or what a model is told; the rules deal damage exactly as before.

- **The swing is the damage:** a fighter in range now swings on the rules' own attack timer. It winds up slowly and strikes fast, and the blow lands at the moment the damage is dealt, once a second.
- **Cavalry** draws the spear back and thrusts home on the blow.
- **Archers and crossbowmen** hold the bow arm on the target, draw through the cycle and release on the shot.
- **Priests** raise both hands while a heal is actually running.
- **Walking:** the stride follows the ground a unit really covers, so feet no longer skate.
- **Analyzer:** the snapshot view holds a single frame; the re-simulated replay animates, with its swings synced to the replayed attack timers.

## Build 960: a Cinematic lighting style (27 September 2026)

No change in what happens in a match or what a model is told. The lighting menu (camera options) now offers three styles: **Cinematic**, **Atmospheric** (the previous default, still the default) and **Simple**. The choice is remembered.

Cinematic is Atmospheric plus:
- **A minimal bloom:** a soft halo on the brightest parts of the picture, a little stronger at night. The finished frame is copied with its antialiasing intact, its bright parts are blurred at a quarter of the resolution and added back. It comes after the fog, so hidden ground cannot glow, and before the health bars, so they never do.
- **Burning buildings:** below 70 % health a building smokes, below 45 % it burns, below 20 % it blazes, with embers. Flames sit at fixed places on the roof, on the side facing the camera, and light the walls around them. At most twelve buildings burn at once, and only where the viewer can see.
- **Rubble:** soot and stones stay where a building fell. It smoulders at first and fades over three minutes of match time.

A viewer whose system asks for reduced motion gets steady flames and no embers.

## Build 959: tale of the tape and the live seat-health strip (27 September 2026)

No change in what happens in a match or what a model is told.

- **The tale of the tape:** the analyzer's **🥊 Tale of the tape** puts the seats side by side:
  - model, civilization, provider and server;
  - context, token cap, temperature, reasoning, lanes, tool fallback and an own system prompt;
  - turns, rounds missed, advice received, spectator pauses and each kind of harness adaptation, counted from the transcript's notes;
  - the result.

  A row appears only when some seat has something in it. A file from before the notes existed shows none.
- **The seat-health strip:** in the arena, each model's leaderboard card shows its recent answer time, command success, missed rounds, endpoint errors, context overflows and silence over a minute. A paused seat's silence is not shown. The numbers come from the same function the results screen uses (`seatMetrics`), and each appears only once it happened.
- **Moment links:** `turn=` now counts a seat's turns, not the markers filed beside them.

## Build 958: moment links and chapters (27 September 2026)

No change in what happens in a match or what a model is told.

- **Moment links:** `?match=<id>&t=1:04:30&seat=2&turn=17` opens a published sample in the analyzer at that moment. It shows the seat's view (seats count from 1), that seat's n-th turn, or the last record at or before the time. In a seat's view that is the seat's own record, never a rival's later one. The time reads h:mm:ss, m:ss or seconds.
- **Copy link:** the analyzer's **🔗 Copy link** makes such a link for the moment on screen. It is offered only for a published sample, because only those open anywhere else. The link is a plain query string, so it works on a plain-http LAN host too.
- **Copy chapters:** **📋 Copy chapters** copies the analyzer's chapters in YouTube's format. The first chapter is at 0:00 and each is at least 10 s after the last, all shifted by the video offset you give.

## Build 957: broadcast mode and captions for recordings (27 September 2026)

No change in what happens in a match or what a model is told.

- **Broadcast mode:** the **📺** button in the arena, left with Esc. It hides the operator's controls: the decision log, leaderboard, advice, tempo and the inspect card. In their place:
  - a scoreboard with every seat's age, army, workers and buildings;
  - an **advised ×n** badge on any seat a spectator's advice reached;
  - the chronicle as lower-third captions;
  - a held Wonder as a large countdown in its seat's colour.
- **Decisive moments:** a brief band of light, at most one every third of a second, and none when the viewer's system asks for reduced motion.
- **Captions for recordings:** the results screen offers the chronicle as WebVTT captions (**🎬 Captions (.vtt)**), timed on the wall clock (which a video runs on) and shifted by the recording's own offset.

## Build 956: the intent layer (27 September 2026)

No change in what happens in a match or what a model is told. In the arena, the **🎯 Intent** button (on by default, remembered) draws each model's newest orders over the 3-D view. It reads the turn logs only.

- **Arrows** run from the units an order moves to what it targets. A target is resolved exactly:
  - an entity id, to that entity;
  - a map tile, to its centre;
  - coordinates, to that point.

  The units come from the ids the model named, or, when it named none, from the whole army, as the tool defines it.
- **Markers:** a target whose units the harness chooses (an explore with no unit named) gets a marker without an arrow. A target that does not resolve gets nothing: no arrow is ever guessed.
- **Refused orders** are drawn as refused, grey and crossed out, as soon as the harness has answered.
- **Reasons:** each seat's reason is shown beside its order, verbatim up to 160 characters, one bubble per seat. Turns that land together, as in a turn-based round, are staggered 0.6 s apart.
- **Leaderboard:** each model's card now shows its current objective.

## Build 955: the match chronicle and captions (27 September 2026)

No change in what happens in a match or what a model is told. The chronicle (`js/chronicle.js`) only reads the match, and a test checks that a match with it and a match without it reach the same world.

It tells the match from the game's own records:
- two seats meeting;
- fighting breaking out, and how each fight ended per side;
- a building, Town Center or Wonder lost, and to whom;
- a new age;
- a Wonder raised and its last 120, 60, 30 and 10 seconds;
- an elimination;
- speed and pauses.

Every entry goes into the transcript as a `chronicle` line. The analyzer keeps these lines apart from the turns.

In the arena, notable entries appear as captions under the status bar, one at a time. The new **CC** button turns them off, and the choice is remembered. Captions no longer depend on sound. Sound captions stay for what you hear, except eliminations and Wonder warnings, which the chronicle now tells.

## Build 954: the re-simulated replay in the analyzer (27 September 2026)

No change in what happens in a match or what a model is told.

- **Re-simulate:** the analyzer offers a **Re-simulate** chip for a transcript with inputs (build 952 on). It plays the match again from its inputs through the real rules, in a worker, and checks every recorded world hash on the way. The stage shows the observer's view, unfogged, with play, pause, speed and a time slider. Seeking back rebuilds from the start. It ends with "Certified: all N recorded world hashes reached" or names the time and step where the world stopped being the recorded one.
- **When it is offered:** only when the rules (`coreHash`) and the harness (`harnessHash`) this page runs are the ones in the transcript's contract. The worker hashes the very texts it runs. Otherwise the chip is disabled: "Rules changed since recording: snapshot mode only."
- **One core:** `js/resim.js` is shared by the worker and by `tools/bench/transcript-replay.cjs`.
- **The analyzer's map:** the analyzer rebuilds a match's map from its seed, and it placed the spawns at 85 % of the half-size where the arena uses 85 % of (half-size − 40). Stone and gold are laid out around the spawns, so the analyzer drew them where no match had them: in the seven shipped samples, up to 11 of 31 known stone and gold nodes had no place on its map. It now uses the arena's own spawns, and all known nodes of all seven samples land on it. The replay found this, since its world's nodes did not all land on the analyzer's map.

## Build 953: input lines stay out of the analyzer's rows (27 September 2026)

Build 952's input lines have a type, and the analyzer listed every typed line as a marker row: hundreds of them a match. They are now kept apart for the re-simulation.

## Build 952: transcripts record their inputs (27 September 2026)

No change in what happens in a match or what a model is told. An arena transcript now also records every input that changes the world, each stamped with the simulation step it happened at and a short hash of the world right after it:

- **observe:** a seat was shown the board. This carries the seat's turn counter, which decides which scout an `explore` sends.
- **batch:** a seat's answer ran. This carries the whole envelope, the commands, objective and plan as parsed.
- **speed:** the tempo changed.
- **demote:** a seat fell back to the rule-based player.

`node tools/bench/transcript-replay.cjs <transcript.jsonl>` rebuilds the match from its header (map seed, difficulty, seats and anchor styles). It applies the inputs in order and checks each recorded hash. A match that reaches them all is certified: the rules produce the recorded world from the recorded inputs alone. Otherwise it names the step where the replay diverged. Transcripts from before this build have no inputs and say so. Multi-lane seats are not yet covered.

## Build 950: the match clock models read works again (27 September 2026)

From build 934 to build 949, every model was told `clock.matchSeconds: 0` on every turn. Build 934's single simulation clock measured the state's clock from the simulation's start while subtracting the timeline's wall-clock origin. Those are two different clocks, and the difference was always clamped to 0. One recorded match (build 945) shows 314 turns out of 314 at 0 seconds.

- **The fix:** the state now reads the match clock in real seconds. It stops while the game is paused and stands still in lockstep while the seats think.
- **Results:** matches from builds 934–949 were played with a broken match clock. Models could still see other time fields (`secondsRemaining`, round deadlines, ages of events), but not how long the match had run.
- **The analyzer:** it placed turns by this clock, so it stacked all the turns of those transcripts at 0 seconds. It now recognises such a file (every turn at 0, while the turns' own time stamps span more than a few seconds) and places the turns by their stamps from the match start instead. Healthy files are unchanged.

Found while building WAR Bench: a baseline's state read `matchSeconds: 0` after 20 simulated seconds.

## Build 949: strict seats for WAR Bench (27 September 2026)

No change for arena seats. A seat can now be marked strict (`controller._strict`), which WAR Bench's runner does. A strict seat gets no second chances: a refused request parameter is not adapted and retried, a rate limit is not retried, and a context overflow does not shrink the next request. A benchmark scores the request it declared, not one the harness repaired, so each of these is a failed round.

## Build 948: scenario prompts (27 September 2026)

No change in what an arena model is told: the default system prompt is byte-identical. Its victory paragraph is now a named constant, so a WAR Bench scenario (`war-scenario-v1`) can replace exactly that paragraph with its objective and leave everything else as it is (`OpenAIAIManager.scenarioSystemPrompt`).

## Build 947: one request builder (27 September 2026)

No change in what a model is sent. The request for a seat's turn is now built by one function, `buildTurnRequest`, which reads the seat and the state and changes nothing. The arena sends exactly what it builds, and WAR Bench will call the same function, so a bench request is the request the arena would have sent. `tests/bench-request.test.cjs` compares the two, byte for byte, over four turns with a growing history, an objective and a plan, and spectator advice. The harness fingerprint changes only because the file changed.

## Build 946: lockstep, an option of turn-based play (27 September 2026)

Turn-based play gives every model the same number of moves. The world still ran on while a round waited for the slowest answer, though, so a model that thought for two minutes acted on a board two minutes old. Lockstep closes that gap. It is set per match under the turn-based setting (**World time per round**: off, or 1, 2, 5, 10 or 20 seconds).

- **While models think:** the world stands still, and so does the match clock. Thinking time is no time in the game.
- **When all moves are in:** they run together, as in turn-based play. Then the world plays exactly one slice of simulated time, a whole number of 50 ms steps, and stops for the next round.
- **Every round spans the same world time,** however long the models take. It is the precise form of slowing a match down. The tempo buttons then only set how fast a slice plays on screen.
- **What models are told:** the state's clock carries `worldSecondsPerRound` in lockstep matches.
- **What the record says:** the header records `lockstepSliceMs`, and the contract's protocol becomes `turn-based-lockstep-<ms>ms`. A lockstep match is never compared with plain turn-based play, nor with a different slice.
- **When it applies:** lockstep needs a model seat to hold a round for, so an all-rule-based match simply runs. When every model seat is paused or defeated, the world plays on, slice after slice.

With lockstep off, nothing changes: the golden traces are untouched. `tests/sim/lockstep.test.cjs` drives the real round machinery with seats that answer after a set delay. It checks that the world never moves while a round waits, and that round *k* is asked and executed at exactly (*k* − 1) × slice of world time. It also checks that a seat answering in half a second and one answering in twenty get the same world time per round.

## Build 945: a rejected purchase says what it is short of (27 September 2026)

A model is now told what it lacks. "Cannot afford" for a unit, a building, a tech or an age-up now names the shortfall and what the seat holds, counted after the earlier commands of the same turn. For example: `Cannot afford tech "armor" - short of 30 stone, 105 gold (you have 75 stone, 0 gold after this turn's earlier commands).` Before, it said only "Cannot afford".

The trigger was a match in which GLM-5.3, playing Yamato, built a temple and researched Sword Armor (`armor`) in the same turn, paying for both from the same stone and gold. The temple was paid for first. The tech was rejected with a bare "Cannot afford", and the model asked for it again over four more turns. This changes what models are told, so the harness fingerprint changes. The rules of the game do not.

## Build 944: the rule-based army finds its rivals (27 September 2026)

When the rule-based AI has no enemy in sight, it sends its army out in search legs. Calibrating the anchor styles showed that these legs never reached anyone. In 48 matches of 45 minutes between rule-based seats, no seat was eliminated, and every army ended with all of its soldiers alive. There were three faults:

- **Legs cut short:** a leg was abandoned after 12 thinks (24 s). An army walks about 85 units in that time, so no longer leg was ever finished. The army turned round short of every far target and stayed within about 120 units of home. A leg is now abandoned only when the army has not got closer for about 12 s.
- **Legs too short:** leg length was capped at half the map, measured from the army's own base. In a two-seat match the rival base is about 612 units away, so no leg could reach it.
- **Blind search:** with 15-unit sight, a sweep that ignored where the army had already been could cross the map for half an hour without passing a base. A leg now heads for the least-explored tile of the same 7×7 exploration summary the models are shown (nearest first), so the army searches with no more than a model knows. A tile the army gave up on (unreachable) is not chosen again. The old sweep remains as the fallback when there is no summary.

Measured:

- **Search:** an 8-soldier army on the arena's two-seat spawns now sees the rival Town Center after about 10 minutes. With the old rules it never does (`tests/sim/anchors.test.cjs`).
- **Matches:** between rule-based seats, 83 of 96 matches now end by elimination, at a median of 24 minutes. The styles' calibration is in [ANCHORS.md](ANCHORS.md).
- **Golden trace:** the opening-economy trace changes from its 5.5-minute checkpoint, when the first army marches.

The rule-based AI now attacks where it used to wander. Campaign opponents and the arena's rule-based seats are much harder than in earlier builds.

## Build 943: anchor styles for the rule-based AI (27 September 2026)

The rule-based AI can now play in four named styles, chosen per seat in the arena setup (**Style**, under a rule-based seat's control):

- **Standard:** the classic rule-based AI, exactly as before. Its numbers moved into a table (`AI_PROFILES` in `js/ai.js`) without changing any of them. A 25-minute two-seat match and a four-seat match reproduce the previous build's state at every minute.
- **Turtle:** a larger economy and up to three towers. It raises an army of 20, then saves for the next age before spending more on soldiers or towers, and attacks with 20 or more.
- **Legion:** trains the unit class that beats the army it has seen most of (infantry beats cavalry, cavalry beats ranged, ranged beats infantry). It knows only what its own units and buildings have seen, and it attacks with 12.
- **Raider:** thinks every second instead of every two. It has fewer workers, trains soldiers early, attacks with 4, and goes for enemy workers it can see before anything else.

The styles are anchors: fixed opponents to measure models against. They are not part of the model contract, and a rules change can move any of them. So the contract line in each transcript lists rule-based seats under `anchors`, each keyed to the core hash it ran under and marked `contractIdentical: false`. Their order is decided by calibration (`tools/anchor-calibration.cjs`: seat-swapped pairs on the same maps), not by their names.

Two behaviour changes come with this:

- **Think timing:** each rule-based seat now keeps its own think timer, starting from zero. There used to be one timer for all rule-based seats, and it lived as long as the page.
- **Rematch:** the rule-based AI's 250 ms discovery timer now resets at every match start. Before this, a Rematch (and any second match in the same page) started both timers where the last match left them, so it was not the match it repeats. It now is: `tests/sim/anchors.test.cjs` plays a match and its Rematch in one page and compares them to a match in a fresh page.

## Build 941: a fixed simulation step (27 September 2026)

The simulation used to advance by however much time had passed since the last drawn frame, cut into sub-steps of up to 50 ms. So the sequence of steps, and with it every result, depended on the frame rate. It now advances in fixed 50 ms steps (`Game.stepOnce`). Frames only add real time to an accumulator, and the remainder carries to the next frame. Everything that decides the game runs inside a step:

- the rule-based brain;
- the simulation;
- unit spacing;
- model discovery;
- the shore clamp;
- the battle ledger;
- the win check.

What this changes:

- **Frame rate:** a match reaches exactly the same state at any frame rate, and in a hidden tab. Tested at 16, 25, 50, 125 and 250 ms frames.
- **Frozen-step driver:** `Game.advanceSim(ms)` runs the same steps with no clock at all, while the world waits for model turns. It reaches the same state as a framed run. It is the base for a lockstep arena mode and for the benchmark runner.
- **Timers:** every periodic timer is a whole number of 50 ms steps, so none of them loses a remainder any more. Those losses cost about 1% of attack and harvest rates at 60 fps. Periodic timers now carry their remainder anyway, so a future period that is not a multiple still keeps time. (The affected timers are attack 1 s, tower 1.5 s, defense 0.6 s, target acquisition 0.15 s, discovery 0.25 s and the AI's think 2 s.)
- **Browser and server:** the Platform's headless server already steps by 50 ms, so the two now run identical step sequences.
- **Drawing:** the world updates twenty times a second, and frames are drawn between the last two steps, so movement stays smooth at any display rate. This is presentation only. The analyzer, which shows recorded positions, is never smoothed.

Measured on the golden traces:

- **Fights:** end with the same winners, one or two units apart in losses.
- **Opening economy:** Greece ends identical, while Persia takes a different path, as a single rule-based run does when its timing shifts.

## Build 937: portable math (27 September 2026)

Rule code measures distances and angles with `Math.hypot`, `Math.sin`, `Math.cos` and `Math.atan2`. The language fixes `+ − × ÷` and `sqrt` to the last bit, but leaves these functions to each engine. Engines differ, and so do builds of the same engine: on 27 September 2026, Chrome 152 differed from Node 24 (both V8) in the last bit for 2–18% of `sin`, `cos` and `atan2` inputs. In a simulation, one last-bit difference in a distance can decide which unit reaches a target first, and from there a fight. So a match in the browser and the same match on a Node server could not stay identical, and neither could a transcript replayed in another browser.

Rule code now uses `js/simulation/math.js`. It is built from the exact operations only and follows the routines Node's V8 uses: fdlibm for `sin`, `cos` and `atan2`, and V8's own `hypot`. The effects:

- **In Node on x64:** results are bit-identical to before. A million sampled inputs per function match, and the golden traces pass unchanged.
- **Across machines:** the same Node 24.14.1 on ARM64 (the Platform server) differs from x64 in the last bit for about 0.5% of `sin`, `cos` and `atan2` inputs. `WarMath` gives the same bits on both, checked with one pinned fingerprint of 480,000 outputs.
- **In a browser:** the results are now Node's. In Chrome 152 that changes `sin`, `cos` and `atan2` in the last bit for a few percent of inputs.
- **Maps:** a map seed produces the same map in Chrome and in Node, checked bit for bit on three seeds.

The texture painters keep `Math`; they only paint. A test rejects the other functions in rule files.

## Build 936: ids are seeded (26 September 2026)

Unit, building and player ids come from the match's keyed draws: a prefix and eleven base-36 characters (`unit_01b9tq47n3o`). They used to be `unit_<milliseconds>_<random>`.

- **Repeatable:** the same match now produces the same ids. The same seed gave identical ids in a browser and in Node.
- **No clock:** the milliseconds in an old id told any model reading an enemy's id exactly when that unit was trained. A counter would have been repeatable too, but it would have told a model how many units a seat had made. So the new id carries neither.
- **Shorter:** 16–20 characters instead of 26–32 for every enemy unit and building in a model's state.

Ids are labels and decide nothing. The golden traces have identical counts at every checkpoint, and their whole state, ids aside, is identical over six minutes of play. What changes for a model is the text of the ids it reads and copies back.

With this step, a match makes no `Math.random` call from its start to its end. A test counts the calls, and it also compares the full state, ids included, across different leftover randomness.

## Build 935: every random choice is keyed to the match (26 September 2026)

The game's rules make many small random choices, and each one used to call the browser's shared generator:

- where a worker stands at its node or farm;
- where the rule-based AI and the model harness place a building;
- where a trained unit steps out of its building;
- where a scout heads, and where a start worker appears.

With one shared generator, the choices depended on everything drawn before them. One extra command from one model shifted every later choice for every seat, so no two runs of a match could line up.

Each choice is now a keyed draw from `js/simulation/rng.js`: a hash of the match seed, the seat that drew, what the draw is for, and how many draws that seat has made for that purpose. One seat's choices no longer depend on another seat's, and a whole match depends on its map seed and the commands given, nothing else. The spread of every choice is the same as before (uniform, the same ranges). Individual matches take different paths from before, because the values themselves are new.

The map generator and the texture painters each had their own copy of the same generator (mulberry32). Both now use the shared module, and their output is bit-identical: every existing map seed still produces its map.

Seed minting stays random, and so do unit, building and player ids until they are seeded as well (the next determinism step).

Measured on the golden traces:

- **40 v 40 and Wonder siege:** end with the same winner, with one or two units' difference in losses.
- **Opening economy:** a single six-minute run of two rule-based seats takes a different path. By minute six, Persia has trained 13 militia where the old values gave it none, which is the spread one run of a rule-based economy has.
- **Seed independence:** three runs with different leftover randomness now produce bit-identical unit positions. Only the map seed matters.

## Build 934: gameplay timers run on simulated time (26 September 2026)

The match now has one simulation clock, `game.clock`, which counts simulated steps and milliseconds. It runs faster at 2× and stands still on a pause. These timers read it instead of the computer's clock:

- **Auto-defense:** the window after a unit or building is hit (4 s).
- **Repair lock:** the lock after a building is hit (10 s).
- **Battle ledger:** when a fight counts as over (10 s without a blow), and how long it is kept for models to read (2 minutes).
- **Formation charge:** the timer that lets a formation break into a chase.
- **Model state:** the "under attack" window in the state a model receives (6 s).

Before, these ran on real time. So a pause aged them: after a long pause, a building was repairable at once, and a blow struck before the pause no longer drew a defense. At 2× they lasted twice as long in game terms as at 1×. Now a game second is a game second at any speed.

What a model is told stays in **real seconds**: "12s ago", `endedSecondsAgo`, `secondsElapsed` and the `secondsAgo` of a lost building. The clock records how fast simulated time ran against real time, so it converts between the two across speed changes and pauses.

Rule lengths quoted in the prompt ("repairs are locked until 10s after the last hit") are game seconds. At 1× that is the same as real seconds; at 2× the lock lasts 5 real seconds.

Camera, minimap pings and the timeline graph stay on real time; they decide nothing.

At 1× in a visible tab, simulated time and real time run together, and the golden traces did not change. `tests/sim/clock.test.cjs` covers pauses, 2× and the real-seconds conversion.

## Build 933: unit spacing moves into the simulation (26 September 2026)

Separation (units of one owner pushing apart) and building clearance (units pushed out of a building's footprint) decide where units stand, and so who reaches whom in a fight. They ran in the renderer, once per drawn frame, which made the display a rules input:

- **Hidden tab:** a hidden tab draws nothing, so its units did not separate or clear buildings at all while the match ran on in the background.
- **Frame rate:** a slow frame separated less. The push was capped at the strength of one 50 ms frame.
- **Pause:** units kept separating during a pause.

They now run in the simulation step, `js/simulation/position-rules.js`, called from `Game.tick` after every sub-step. The code is moved unchanged.

What changes:

- **Separation and clearance** now:
  - freeze with the world on a pause;
  - run in hidden tabs;
  - have the same strength at any frame rate.
- **Sub-steps:** the simulation's sub-steps are at most **50 ms** (were 100 ms), so no step is longer than the push is scaled for.
- **Model discovery:** what each model has discovered (resource nodes, enemy buildings) is sampled after every sub-step instead of once per frame.
  - A hidden tab ticks four times a second, so a unit grazing a node between two ticks used to leave it undiscovered.
  - This changes what models observe.
- **Contract fingerprint:** the renderer leaves the files the fingerprint hashes as rules (`CORE_FILES`). It no longer decides anything, so a visual change no longer splits comparable results.

Measured on the golden traces at 60 fps, where the old and new code differ least:

- **40 v 40 assault:** unchanged in every count.
- **Wonder siege:** a few hit points differ, and the same units die at the same times.
- **Opening economy:** from minute four, stockpiles differ by a few tens of wood or stone.

The larger effect is in hidden tabs, at low frame rates and during pauses. `tests/sim/position-step.test.cjs` covers those cases.

## Build 919: the rule-based AI loses two self-handicaps (26 September 2026)

- **Attack orders:** it re-issued its attack order to the whole army every 2-second think. Each re-issue reset every unit's swing timer, and a measured 10 v 10 lost about a fifth of its damage to this. Units already attacking the target are now left alone.
- **Clock:** it thought on wall time, so it kept thinking through a pause, and its strength depended on the speed setting. It now thinks on simulated time.

The rule-based AI plays stronger. Campaign opponents and the arena's rule-based seats are harder than in earlier builds.
