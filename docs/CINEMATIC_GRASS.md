# Grass and ground cover

Build 1427. The file name and the internal quality key `cinematic` refer to
**High** graphics. The Cinematic lighting style is independent of grass.
Auto uses the active tier. Changing tier or map releases the tile buffers.

## What each tier draws

| Graphics | Summer | Winter and desert | Radius | Tile limit | Tuft share | Layers | Instanced pebbles |
|---|---|---|---:|---:|---:|---:|---|
| High | G, eight spread blades | B, five grouped blades | 150 | 108 | 100% | 3 | Close views |
| Balanced | F, six spread blades | B, five grouped blades | 110 | 60 | 50% | 1 | None |
| Low | C, painted | C, painted | — | — | — | — | None |

Low uses a repeating ground detail texture with dark roots and lighter tips.
The generator wraps brush marks over the edges and preserves the gravel mask.
Both detail sheets are prepared along with the map textures so switching tiers
uses the same sampler and ground draw. Low adds no grass geometry.

## Ground cover and placement

Grass is decorative. It never affects movement, resource amounts or the simulation.
The terrain moisture field sets the density. Dry soil stays bare. Ground height
thins high crests and fills the valleys. The blade tips follow the wind, with
travelling gusts disabled under reduced motion. Tufts receive scene shadows
and cast none.

In summer the blade bases fan out 0.15 world units from the tuft centre.
The two extra blades on High are shorter. Darker roots, local colour variation
and warm tips use the existing terrain sample. In fully dense patches a seeded
sequence spreads the centres within their original 2 × 2 cells, with slight
jitter to break up rows. Each layer continues the same sequence. Candidates
that would cross the map edge or leave dense grass keep their old coordinates.

Winter and desert keep the lower starting densities of 6% and 12%. A shared
world-space noise field groups straw and dry pebbles into patches. Each tuft
has a taller centre with shorter leaves leaning out, tinted by the snow or sand.
The grouping test leaves the surviving positions and turns intact.

The colour patches come from smooth noise at two sizes, read at the root.
Build 1424 used three repeating bands, which looked like a mown pitch from
town height. Since build 1426 the colours lean about a third less to green and
yellow, which puts the meadow nearer the ground it stands on.

On worn ground the grass gives out clump by clump, read at each tuft's root, so
a tuft stands or is gone as a whole. A few clumps hold well inside a path, and
those beside it turn toward the colour of the soil. The path itself has dark
trodden earth along its middle and pale dust at its sides, with clods and small
stones, and wanders a little within its width. The wear map is unchanged: where
and how fast a path forms is as before. Low and Simple lighting show no paths.
Since build 1427 the earth is laid on more thinly per land: 75% in summer, 90%
in winter and 50% in the desert (`EngineRenderer.WORN_TONE`).

Every standing building except a farm has a yard of the same bare earth: worn in
full along its walls, half from three units out, gone about where the grass is
back in full. It lives in its own channel of the ground map (green, beside the
wear in alpha), so it is there as long as the building stands and never grows
over. The shader draws it exactly as a path, with the same clods, stones and
thinning tufts, and lays it on a quarter more thinly (`YARD_SHOW`). Where a path
crosses a yard and is worn deeper, the path shows at full strength.

Grass and stones respect measured building footprints with room for entrances.
Round a building they thin out: the ground is bare up to 1.7 units from the
footprint, with round corners, and the full cover is back 4.5 units further
out along a wavy line. Each root decides from its own position, so a rebuilt
tile keeps its edge and a fallen building gives back exactly the roots it took.
Circular clearings have radii of 1.05 for trees and 1.8 for other nodes.
Placement consumes each candidate's style and sequence number before checking
these clearings, so a new building does not reshuffle its surroundings.

## Camera movement and regrowth

- A cut or a manual jump of more than 16 units gives the centre priority. The
  first available tufts appear at their established height. Later layers fill
  in by increasing the number drawn over 135 ms. The usual distance fade still
  applies. A cold destination may take several frames to finish.
- The director can pass the location of a likely next shot without calling
  its shot factory. For 1.2 seconds, spare time can prepare up to two base
  tiles per frame in a 3 × 3 area around that point. A narrow border around
  the current view can warm one extra tile per frame for pans and turns.
- When a resource disappears or a building is removed, only newly exposed
  roots rise over 350 ms. They use a temporary second draw. The tile returns
  to its single ordered tuft list when that growth finishes.
- Stones remain at their normal size. Their instance buffers are created only
  in the near band. The 60-unit half-height cutoff and the close-layer test
  together stop them at half-height 55.

## Rendering and limits

Each 16-unit tile has up to 1,024 candidates per layer. Four floats store a
root's position and its height times the cosine and sine of the turn. All
layers share a list. A shorter draw uses its first entries. The shader draws
one opaque triangle per blade, with face culling disabled just for the blades.
On the reverse face only the horizontal component of the normal changes sign.
A WebGL 1 driver without instancing omits the geometry.

The nearest tiles retain the distance fade of 52.5 units on High and 38.5 on
Balanced. A box test rejects tiles wholly outside the picture, with room for
terrain height, blade spread and wind. The base layer starts fading at camera
half-height 90 and disappears at 160. The extra layers fade between 30 and 55.
The cache holds at most 216 tiles.

The preparation budget is 4 ms, rising to 8 ms on a cut or when more than
24 visible tiles are missing. At least one layer can finish. Uploads and GPU
drawing are separate costs. Visible base layers come first. Layers ready in
the same frame share an upload. Partially filled close tiles can reserve
space for later layers and append just the new entries when they fit.

Whole hidden tiles are skipped until the fog revision changes. Any positive
fog value counts as explored, including partial exploration in the transcript
analyzer. A nearest-filtered visibility mask clips partially visible tiles in
the fragment shader. Shoreline decoration retains its separate visibility rule.

## Stones

Dry patches on High use a separate twelve-triangle instanced pebble mesh.
Pebbles are about 0.11–0.28 units across and 0.03–0.09 high. Winter has
no instanced pebble patches. The separate static scatter uses three shapes
of eight-triangle stone chips for loose stones and rubble beds. Larger
landmarks and resource models keep their own meshes. A mipmapped gravel
mask remains visible after the close-up geometry disappears.

## Checking the renderer

Run `node --test tests/*.test.cjs tests/sim/*.test.cjs`. The grass, placement,
lighting and ground scatter tests cover distribution, clearances, fog, cuts,
regrowth, both sides of each blade, uploads and buffer lifetime.

Inspect `game.renderer.grassStats` for tuft-bearing tiles (`patches`), draws
(`batches`), `tufts`, `triangles`, tuft list uploads (`uploaded`) and CPU
preparation time (`cpuMs`). Batches and triangles include instanced pebbles.
Static stone scatter is tracked separately. CPU time does not measure GPU time.

For a visual check, jump between unvisited locations and return, pan across
the edge of exploration, then remove a resource in view. Check the centre
immediately after a cut and the outline of the clearing during regrowth.
Switch tiers on the same view to check blade spacing and painted cover.
The older measurements in [PERFORMANCE.md](PERFORMANCE.md) describe their
respective builds.
