# Arena review

This local branch starts at main commit a2fa158. It contains an initial implementation of the rendering and evaluation proposals. It has no new runtime dependencies.

## Try it locally

Run `node serve.cjs --host 127.0.0.1 --port 8097` from the checkout. The links below use only the local server. Press Ctrl+C in the terminal to stop it.

- [Replay with hills](http://127.0.0.1:8097/?match=match-20261205-185945&relief=1) and [the flat control](http://127.0.0.1:8097/?match=match-20261205-185945). Use the same timestamp and camera. Try 60:01.
- [Greek showcase](http://127.0.0.1:8097/?showcase=1&civ=greek&age=iron&relief=1). Inspect the horse profile and try the other civilizations. The terrain option requires vertex texture support. Omit the option for flat ground.
- Open Comparison in the replay. The recorded winner is Qwen4. Looped leads on final power and acceptance, Stock has the shortest median reply. Expand a failed-order cell and open a turn or its successor. The analyzer shows the seat's own record. The original technical board remains below the recap.

## What to compare

| Area | Implemented | Further checks and next work |
| --- | --- | --- |
| Models | Painted mouths for beardless faces, procedural mounts, articulated trot, contact dust | Check turns, stops, rein and saddle fit. Add secondary rider, mane and tail motion and distance meshes. |
| Ground | Optional broad relief, aligned camera, picking, shadows and fog, grass density and colour | Compare integrated GPU frame times across zoom levels, water, night, mobile and all themes. Watch tall structures and close shots for deformation. |
| Effects and towns | Ambient particle reservation and drop counters, stable upper floors on completed buildings | Profile construction detail, staged depletion, architecture, fire sockets, smoke, and transitions in crowded settlements. |
| Simulation | Stepped test timers, rematch reset, exact visibility spans, separation rejection | Validate archived replay compatibility, large maps, border crowds and additional runtime targets. |
| Results | Match and series summaries, raid exposure, response times and turn links | Add decision narratives, event framing, watch captions, export parity, mobile seat pinning and usability checks. |
| Experiment design | A declared setup fingerprint, separate seed count and exclusions for missing evidence or assistance in new runs | Add controlled setup presets, balanced seed schedules, paired intervals, held-out scenarios, and explicit runtime metadata. |

## Interpreting results

The profile remains v4.1. The recap uses the recorded victory and rated order counts from the ledger. Waiting and contested actions do not enter the acceptance rate. A successful command can still be a poor choice. No raids means the seat had no opportunity to demonstrate a response. Timing measures the whole deployment.

New contracts include a digest of declared settings and the model roster, a fixed civilization layout, timing, protocol, map size, difficulty, rule and harness hashes, and scoring scale. Each map seed is recorded separately. A different name or measured preflight speed does not change this digest. An unchanged digest cannot establish identical hardware or effective server settings. Older contracts retain their original grouping and cannot silently join a newly fingerprinted group. New, incomplete or assisted records stay out of pooled Season groups. Their individual game results are still visible. Changes to source files covered by the rules and harness hashes will issue new IDs.

## Reproduce

Run `node --test tests/*.test.cjs tests/sim/*.test.cjs` for the project suite. Run `node tools/bench/verify-optimization.cjs a2fa158` to isolate the two simulation optimizations. This loads code from the named local Git revision as the control, so use a trusted revision.

The latter runs 104 units marching toward the centre on two seeded boards. It compares the state hash, union fog and four seat grids on every 50 ms step across the control, each optimization alone and both together. It times only the advance call after 40 warmup steps. Timing is sensitive to concurrent load and excludes rendering. The first run measured p95 values of 10.079 and 10.012 ms for the control and 2.544 and 2.471 ms with both changes. These figures describe these boards on this host. They do not predict frame rates on another device.
