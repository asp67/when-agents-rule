# Measuring frame time

Two instruments, both switched on from the address bar. Neither changes what a match does.

## The live readout: `?perf=1`

Open the game with `?perf=1` added to the address and a small panel appears at the bottom
of the page, over whatever is on screen: a live match, the analyzer, a replay.

```
frame  16.7 ms   p95 18.2   p99 33.4   max 51.0   60 fps
build  4.1 ms   GPU 6.3 ms   2431 draws   412k tris
slow   3 of 600 over 33 ms
High   1920x1080
```

| Line | What it says |
|---|---|
| frame | Time from one frame to the next over the last 600 frames: the median, the slowest 5 % and 1 %, the worst one, and the frame rate the median stands for. |
| build | Time the page spends building and submitting one frame. `GPU` is what the graphics card reports for it, where the browser allows the question (`n/a` otherwise). Then draw calls and triangles of the last frame. |
| slow | Frames that took longer than 33 ms, the line below which a picture stops looking smooth. A gap of more than a second counts as a stall (the tab was away), not as a slow frame. |
| last | Graphics tier and the size of the picture being drawn. |

The strip under the text is the last 300 frames, one column each, with lines at 16.7 ms and
33 ms. A display that refreshes 60 times a second shows 16.7 ms however little a frame
costs, so the readout says whether the picture is smooth, not how much room is left. The
benchmark answers that.

## The benchmark: `?perf=bench`

Open the game with `?perf=bench`. It takes the page for half a minute to a few minutes,
depending on the machine, and ends with a table.

It draws the same frames everywhere: one late-game moment of a shipped match (157 units,
72 buildings, every forest standing), at 1920x1080 whatever the window is, along a fixed
path of five shots, once for each graphics tier and once more with Cinematic light. Every
frame is timed from the first call that builds it until the graphics card has finished it,
so the number is what a frame costs. 16.7 ms is the budget for 60 frames a second, 33 ms
for 30.

```
ms per frame                mean  median    p95    p99    fps  build    GPU  draws    tris  vs last
Low                         4.04    2.40   9.90  10.70    247   0.50   0.51    627    298k   +0.9 %
Balanced                    4.89    5.00  10.00  10.90    205   0.60   1.56   1179    593k   +3.7 %
High                       10.87   10.20  19.81  22.30     92   2.60   4.84   1860   1349k   -1.6 %
```

`vs last` compares the mean with the previous run on the same machine and appears from the
second run on. `Save report` writes everything, including the cost of each shot, to a JSON
file named after the build.

For numbers worth comparing:

- Close other things that use the graphics card, and plug a laptop in.
- Keep the window in front until the table appears.
- Run it twice. Two runs on a quiet machine should agree within about 5 %.

To run it on another computer on your network, start the server with
`node serve.cjs --host 0.0.0.0` and open `http://<this computer's address>:8088/?perf=bench`
there.

## What the look steps cost (builds 1174 to 1176)

Light and colour, contact shading and lived-in ground (overhaul steps A1 to A3) were built
before the office machines had been measured. On the development machine (RTX 5080, the
card 96 % busy with other work, so the absolute numbers are high and only the comparison
counts), build 1173 against build 1177, three runs each, taken in turn with the tab in front:

| ms per frame, mean of three runs | build 1173 | build 1177 | |
| --- | --- | --- | --- |
| Low | 4.19 | 4.58 | +9 % |
| Balanced | 5.03 | 5.40 | +7 % |
| High | 11.65 | 11.77 | +1 % |

The time the page spends building a frame did not change (0.5, 0.6 and 2.6 ms); the
difference is the graphics card's. Draw calls and triangles are the same in both builds.
On Low about half of it was the broad variation of the ground, six sines on every piece
of ground: build 1178 leaves that out on Low and came to 4.45 against 4.24 in two further
runs taken in turn, +5 %. The rest is the new light sum.

Two things this taught about measuring. A run taken while the tab is not in front, or
while something else is running on the machine, is worthless: the first run of build 1177
was taken in a background tab during a test run and came out 40 to 68 % slower than the
run before it. And a difference is only a difference between runs taken in turn on the
same machine in the same minutes.

What these steps cost on an office machine has not been measured.

## The draw-call diet (overhaul step A4)

A draw call costs the page time whatever it draws, and on an office machine the page's
time is the scarce one. Where the calls go, counted in the benchmark's scene on High
(the shadow pass draws every solid thing a second time and is not in these numbers):

| shot | solid | see-through | of the solid: buildings | units | grass |
| --- | --- | --- | --- | --- | --- |
| overview, the whole map | 1881 | 893 | 1385 (72 buildings, 19 each) | 598 (157 units, 4 each: the far model) | 0 |
| town | 769 | 195 | 345 (23, 15 each) | 94 (5 units, 19 each) | 3 |
| close-up | 426 | 123 | 253 (19, 13 each) | 62 (3, 21 each) | 17 |
| night town | 1103 | 213 | 403 (20, 20 each) | 281 (15, 19 each) | 302 |

So a building is some fifteen to twenty calls and a unit some nineteen, each twice where
shadows are cast; at the whole-map zoom every building is still drawn part by part.

**Step 1, build 1179: WebGL 2 and vertex array objects.** The context is WebGL 2 where the
browser has it, WebGL 1 otherwise (and with `?webgl=1`, to compare or to get around a
driver). The shaders are the same. A mesh is now pointed at once per program and
remembered in a vertex array object, so a draw is three calls to the card instead of
some ten. On the development machine the page's time building a frame went from about
2.6 to about 2.3 ms on High and stayed at half a millisecond on Low and Balanced, which
is inside what two runs differ by there: that machine's processor is not the one this is
for. Draw calls and triangles are unchanged. What it buys on an office machine has not
been measured.

**Step 2, build 1180: buildings.** A shadow has no material, so a building now casts as
one merged shape instead of once per material batch (six to eight draws each before). Its
dressing (jars, fences, lamps, a hearth) is merged per material and cached with the model
like the building itself, and is left out, with the worn patch before the door, from the
height where units become their far models and it is smaller than a pixel; the lamps and
hearths still light the night from there. The benchmark, build 1173 against build 1180,
two runs each taken in turn, the card quiet this time:

| | draw calls, median | | ms per frame, mean | | |
| --- | --- | --- | --- | --- | --- |
| | 1173 | 1180 | 1173 | 1180 | |
| Low | 627 | 627 | 1.94 | 1.88 | -3 % |
| Balanced | 1179 | 1092 | 2.24 | 2.24 | 0 % |
| High | 1860 | 1571 | 6.54 | 5.95 | -9 % |
| High, Cinematic light | 1866 | 1577 | 6.39 | 5.57 | -13 % |

That is the whole of steps A1 to A4 so far against the build before them: the look steps
and the diet together leave Low and Balanced where they were and make High faster. The
page's time building a frame went from 0.4, 0.5 and 1.8 ms to 0.3, 0.4 and 1.6.

**Step 3, build 1182: units.** A unit was a draw per material and bone, sixteen to twenty
of them and up to thirty-six on horseback, so that an arm could swing, and each again in
the shadow pass. Now every vertex carries the number of the bone it hangs on and the
shader moves it: a unit is a draw per material, nine to fourteen, and its shadow is one
draw. Nothing about how a unit looks or moves changes; the far model, the death pose and
the trebuchet's arm go the same way.

The benchmark's own shots have few units close by, so a view with an army in it was
measured as well: the benchmark's scene with three more of every unit beside it (628
units), the camera where they stand thickest, High, 150 frames each, build 1173 against
build 1182:

| | draw calls a frame | | ms a frame, median | | |
| --- | --- | --- | --- | --- | --- |
| | 1173 | 1182 | 1173 | 1182 | |
| 200 units in view (half-height 45) | 9516 | 4328 | 14.4 | 8.1 | -44 % |
| 256 units in view (half-height 90) | 11954 | 5503 | 17.3 | 9.9 | -43 % |

And the benchmark itself, one run each taken in turn: draw calls on Low 627 to 565, on
Balanced 1179 to 875, on High 1860 to 1321; a frame on High 6.88 to 6.16 ms.

The plan's target was under 900 draw calls with 400 units in view. This is not there: a
unit is still about eleven calls with its shadow, because each of its materials has its
own texture. Getting further means one texture for a unit's plain materials at the
distances where their grain cannot be seen (the far model already does this from the
whole-map height), which changes how units look at middle distance and so is a step to
look at, not only to measure.

**Step 4, builds 1183 and 1184: one shared texture at middle distance.** From a
camera half-height of 30 up (`EngineRenderer.MID_UNIT_HALF_H`), a unit's plain materials
(skin, hair, leather, iron, wood) can be drawn as one mesh that reads each part's average
colour from the palette texture, with the bones kept: a unit is then four or five draws
instead of eleven. It was built switched off (`renderer.unitPalette`) in build 1183, shown to asp67 as
side-by-side stills at half-heights 35, 60 and 100, and switched on in build 1184. The same army view as above, own textures
against the shared one, two runs each taken in turn on build 1183:

| | draw calls a frame | | ms a frame, median | | |
| --- | --- | --- | --- | --- | --- |
| | own | shared | own | shared | |
| 200 units in view (half-height 45) | 4330 | 3129 | 8.1 | 5.5 | -33 % |
| 256 units in view (half-height 90) | 5503 | 3855 | 10.1 | 6.7 | -34 % |

With it, 200 units are about a thousand of those calls; the other two thousand are the
town around them, which is where the diet would have to go on.

**Step 5, build 1185: the town.** A count of what the other two thousand calls were named
three things, and each was cut where nothing can be seen of the cut:

- *A worker's lantern* was six or seven draws and two more for its shadow, at every
  camera height, the whole-map view included: with a hundred workers at night, about nine
  hundred draws for something a hand's breadth wide. Up close it is drawn as it was. From
  the middle distance (`MID_UNIT_HALF_H`, where a unit shares one texture) its iron frame
  and its flame are drawn and it casts no shadow of its own. From where units are their
  far models (`FAR_UNIT_HALF_H`) only its light is drawn, the glow on the ground and
  around the flame, which is what is seen of it from there.
- *A building's dressing* (carts, jars, benches) was merged per tint in step 2, and each
  of those batches was drawn again for its shadow. It now casts as one shape, like the
  building, and only while it is drawn solid.
- *A forest chunk* was drawn into the shadow map once per material, five or so a chunk.
  Every solid part is now also in the chunk's one caster; a felled or fogged tree is
  collapsed in both.

A caster is made with `GLCore.createShadowBuffers`: positions, bones where there are any,
and indices. The shadow's program reads nothing else, so casters no longer hold normals
and texture coordinates on the card.

The army view again (628 units, High, night, so the lanterns count), build 1184 against
build 1185, two runs of 1185:

| | draw calls a frame | | ms a frame, median | | |
| --- | --- | --- | --- | --- | --- |
| | 1184 | 1185 | 1184 | 1185 | |
| 200 units in view (half-height 45) | 3129 | 2650 | 5.5 | 4.8 | -13 % |
| 256 units in view (half-height 90) | 3855 | 3120 | 6.7 | 6.0 | -10 % |

Against build 1173, before the diet, the same views were 9516 and 11954 calls and 14.4
and 17.3 ms: a third of the calls and a third of the time. The benchmark on build 1185,
one run: draw calls on Low 463, on Balanced 660, on High 1066 (build 1173: 627, 1179,
1860); a frame 1.92, 2.09 and 5.98 ms, High with Cinematic light 5.63.

Still not the plan's 900 calls with 400 units in view. What is left in a town is the
props (a draw and a shadow draw each), a building's pole and runner, and the units
themselves at four or five draws; and the frame still allocates its matrices anew.

**Step 6, build 1186: the scatter on open ground.** Bushes, pebbles and flower tufts,
some 500 to 770 a map, were a draw each and a shadow draw each, and each was looked up
in the fog every frame. They are now merged the way the forests are: every prop in a
square of 128 units (`EngineRenderer.PROP_CHUNK`) in one mesh per material, and one caster
for the square's shadow. A prop still under fog is collapsed in place and restored when
the ground around it is explored.

A pebble, a flower or a cap of snow is the plain white texture times a tint of its own,
a hundred and fifty greys for the pebbles alone, and a tint is set once per draw. Those
tints are put in a strip texture, one texel each, and the prop reads its texel
(`_propTintSlot`): the same colour to the eighth bit, in one draw for all of them. A
square is then three or four draws and a shadow draw, whatever stands in it.

Checked with stills of build 1185 against 1186 in all three lands, at four distances and
close on single pebbles: the pictures differ only where units and water move, and by a
row of pixels along the lower edge of two bushes.

The benchmark, build 1185 against build 1186, one run each, the card quiet:

| | draw calls, median | | ms per frame, mean | |
| --- | --- | --- | --- | --- |
| | 1185 | 1186 | 1185 | 1186 |
| Low | 463 | 412 | 1.92 | 1.95 |
| Balanced | 660 | 529 | 2.09 | 2.03 |
| High | 1066 | 959 | 5.98 | 5.77 |
| High, Cinematic light | | 965 | 5.63 | 5.63 |

A tenth to a fifth fewer draw calls, and no frame time that can be told from the noise
on this card; the triangles went up by a few thousand, because a square is drawn whole
when a corner of it is in view. In the army view the scatter was a small part: 2641 to
2571 draw calls with 200 units in view, 5.1 ms both. Where few props of a square are
explored the square costs more than they did: four draws for one bush instead of two.

Left of the diet: a building's pole and runner, the units at four or five draws, and
the matrices a frame allocates anew.

**Step 7, build 1187: a frame's matrices come from a row that is used again.** Counted
first: a frame with 200 units in view made some 5,200 matrices (a unit's place, its
pose, its ring and bar, every glow and mote) and threw them all away after the draw.
`M3D.scratch()` gives the same makers as the matrix library, but each result is the next
of a row of matrices that starts over with every frame; the row grows in blocks of 1,024
to the busiest frame and then stands (4,427 in that view).

A scratch matrix is only good for its frame, so what is kept longer is not made of it.
Where a unit stands is written into storage the unit owns (`ue.mWorld`, `ue.mFlat`, an
unrigged part's `mOwn`), because its batches point at it and its ghost falls from it. A
flag, a rising shell and the damage rings are made as before. A pose is scratch when
the renderer asks for it (`opts.m3`), since it is copied into the unit's bones at once.

Checked in the page: the same frozen frame built with and without the row gives the
same 3,456 matrices, bit for bit, and after it nothing outside the frame's lists holds a
scratch matrix (87,000 objects walked, with ghosts falling; the search does find the
536 in the lists).

What it buys on this machine, the army view, four runs of each taken in turn in one
page:

| | unpooled | pooled |
| --- | --- | --- |
| building the frame's lists, ms | 0.97 to 1.33 | 0.83 to 0.89 |
| a frame, median ms | 4.6 to 4.9 | 4.5 to 5.0 |

About a fifth off the page's own part of a frame, 0.2 ms, which the whole frame does
not show on this card. The benchmark, one run: Low 1.95 to 1.83 ms, Balanced 2.03 to
1.92, High 5.77 to 5.57, which is inside what two runs differ by. The slow frames of the
benchmark (p99 of 14 ms on High against a median of 4) were suspected of being garbage
collection and are not: they are the same before and after, and belong to the shots
that draw more.

Short of the plan's "a frame allocates nothing": the matrices are no longer allocated,
the entries of the draw lists still are (an object each, and a tint for some), and by
the browser's coarse count they are the larger part of what a frame leaves behind.

## The scene in a picture of its own (overhaul step A10, build 1189)

The scene is drawn straight into the canvas, and still is whenever nothing else is
wanted. `js/engine/post.js` adds a second way: the scene into a multisampled target of
its own, then onto the canvas through one filter. It is used in two cases.

**A smaller scene.** When the quality governor takes resolution off (its steps are 0.85,
0.7 and 0.6), the canvas used to shrink and the browser stretched it back, which blurs
everything on it alike. Now the canvas keeps the display's resolution: the scene is
drawn smaller into the target, sharpened on its way up (`EnginePost.SHARPEN`), and the
health bars and banners that follow are drawn at the canvas's own size.
`renderer.postUpscale = false` gives the old way back, and WebGL 1 has only the old way.

**Focus.** `renderer.tiltShift` blurs a close-up toward the top and bottom of the
picture, full from a camera half-height of 14 down and gone from 28 up
(`EngineRenderer.FOCUS`), on High only. It was built switched off, shown to asp67 as
stills, and switched on in build 1190; `renderer.tiltShift = false` leaves every picture
sharp. A close-up on High therefore goes through the target now, at the cost in the
table below.

Checked in the page, 1920x1080, High. The same frozen frame drawn straight and through
the target at full size: 4 pixels of two million differ by more than 4 of 255, the
largest by 11, and the alpha the canvas ends up with is the same everywhere. With the
bloom, which then reads the target instead of copying the frame: 33 pixels, the largest
by 13.

What it costs on this card, in a light scene (0.6 to 1.0 ms a frame, three runs each, so
only differences of 0.2 ms and more mean anything):

| | ms a frame, median |
| --- | --- |
| straight into the canvas | 0.6 to 0.7 |
| through the target, full size | 0.8 |
| Cinematic light, the frame copied for the bloom | 0.8 |
| Cinematic light, the bloom reading the target | 0.8 to 1.1 |
| the old way at 0.7: the canvas shrunk | 0.7 to 1.0 |
| the new way at 0.7: the scene shrunk, sharpened up | 0.8 to 1.0 |
| a close-up, focus off / on | 0.6 to 0.7 / 0.7 to 0.8 |

So the target is one or two tenths of a millisecond here, which is why a picture at
full size does not go through it; and the bloom is no cheaper for reading the target
than for copying the frame, so the plan's "bloom without the frame copy" is true only
where the target is in use anyway. What the sharpened upscale and the pass cost on an
integrated card is not known: this machine never governs down, and the office machines
are unmeasured.

Not changed: when the governor steps, and by how much. Only how a step is drawn.

## Instanced grass (overhaul step A6, build 1202)

Grass was the largest single thing High drew, and no other tier drew any: a tile was its
own mesh, and a camera cut meant building and uploading up to a megabyte a tile. Since
build 1202 a tile is a list of places for one shared tuft (four numbers a tuft), drawn
instanced. The same change gave Balanced grass.

Measured in the showcase town (Greek, summer, noon), 1600 x 900, frames drawn by hand and
timed until a pixel was read back (so page and card together; the read-back itself costs
a millisecond or more in every row). Before is build 1201.

| tier, view (camera half-height) | frame before | after | draw calls before | after | grass draws before | after |
| --- | --- | --- | --- | --- | --- | --- |
| High, close (9) | 7.6 ms | 5.1 ms | 394 | 344 | 114 | 64 |
| High, near (22) | 9.2 ms | 8.5 ms | 722 | 633 | 196 | 108 |
| High, mid (32) | 9.1 ms | 8.3 ms | 697 | 594 | 232 | 129 |
| High, town (45) | 9.1 ms | 8.0 ms | 746 | 624 | 264 | 141 |
| Balanced, close (9) | 1.4 ms | 1.9 ms | 218 | 255 | 0 | 37 |
| Balanced, near (22) | 1.8 ms | 2.7 ms | 395 | 447 | 0 | 52 |
| Balanced, mid (32) | 1.6 ms | 2.2 ms | 329 | 381 | 0 | 52 |
| Balanced, town (45) | 2.3 ms | 2.1 ms | 347 | 399 | 0 | 52 |

The page's own share of a High frame about halved (near: 1.3 ms to 0.7 ms), most of it
from a second change in the same build: every tile in view was held against every
building and every resource site every frame to see whether its grass must be sown
again. Now a number is made of the town each frame and the tiles are looked at only
when it differs.

Balanced draws about 9,000 to 10,000 tufts (110,000 triangles) where High draws 48,000
to 87,000. What that costs an integrated card is not known: this machine has a fast one,
and the office machines are unmeasured. The governor steps down from Balanced to Low as
before if it does not hold the frame rate, and Low has no grass.

The frame meter counts an instanced draw as one draw and its triangles times its
instances (`?perf=1`). The card's own timer was not usable for this comparison: it
reported 8.6 ms for one view that the read-back timed at 8.5 ms for the whole frame,
and 1.0 ms for the same view a run later.

## What a town costs, and what was hidden (build 1520)

Each thing in the benchmark's town was taken out of the frame one at a time, on an integrated
graphics chip (AMD Radeon) at 1920x1080.

| Taken out, build 1519 | Low | High |
| --- | ---: | ---: |
| the frame as it is | 35.5 ms | 57.4 ms |
| land | 13.1 | 14.7 |
| open sea | 10.4 | 7.3 to 8.9 |
| trees | 6.7 | 7.9 |
| sun shadows | none on Low | 7.2 to 7.6 |
| corner shade | none on Low | 6.8 |
| grass | none on Low | 6.4 |

The sea was not even in the picture: it was drawn first, under the whole island. And because the
one long program can throw a pixel away (leaves, fog, half-built walls), the card had to work out
every pixel before it knew whether something stood in front of it. `EngineAtmosphere.plain` makes
the same program with all that settled beforehand, and `_drawPicture` draws solid things, trees,
land, corner shade, grass, sea, in that order. `game.renderer.plainGround = false` goes back to the
one program, to compare.

| Frame, 1519 to 1520 | Whole map | Town | Close-up |
| --- | ---: | ---: | ---: |
| Low | 51 to 33 ms | 38 to 23 | 31 to 17 |
| Balanced | 62 to 42 | 54 to 33 | 47 to 28 |
| High | 61 to 46 | 61 to 43 | 79 to 59 |

Of two million pixels fewer than fifty differ by more than two levels in 255, corner shade aside. The shade in corners: its
search costs 1.3 to 1.5 ms and its smoothing cost 3 to 3.6; four reads placed between texels do the work of
sixteen (6.4 to 3.6 ms in all), and 0.1 to 0.2 % of the pixels move by more than 8 levels. Fewer
search samples (8 for 14) gained nothing on top. The three programs are started together with the long one
and add 10 to 20 ms to the first start; one after another they added 0.8 s. (Those figures are from
before the beach got its sand in the same build: 2.5 ms where it fills the picture, 0.1 to 0.5 in a town.)

## Draw calls or triangles (build 1521)

On two real devices build 1520 gained about half of what the test chip had promised: a town on Low
went from 56 to 42 ms on a laptop (Intel Iris Xe) and from 59 to 45 on a tablet (Adreno 740). The
suspicion was the number of draw calls. It was half right. On the integrated chip, 760 draws fewer
for the same triangles saved 0.2 ms, while leaving the resources out saved 7. On a fast card, where
the processor is what limits, the same 760 draws were 2 ms of 7.5.

Both were cut. The batches of the map's blocks lie in shared buffers (`GLCore.toPage`), and one
entry of a draw list draws several ranges of them (`runs`). Ranges with nothing standing in them are
left out: a felled tree's log was sent for every tree, collapsed to a point. And a trunk of a few
pixels had up to 816 triangles; the lighter one has a quarter to a half.

| Frame, 1520 to 1521, integrated chip | Whole map | Town | Close-up |
| --- | ---: | ---: | ---: |
| Low | 39.9 to 35.2 ms | 25.0 to 20.9 | 17.2 to 15.9 |
| Balanced | 46.9 to 43.5 | 35.7 to 31.8 | 30.1 to 28.6 |
| High | 46.5 to 43.8 | 45.0 to 42.4 | 59.5 to 58.6 |
| Draw calls, Low | 2,382 to 1,668 | 717 to 413 | 423 to 331 |
| Triangles, Low | 2.39 to 1.57 million | 1.15 to 0.69 | 0.61 to 0.40 |

Both builds ran in turns in one browser. With the full trunks one to three pixels of a picture differed
from build 1520; the light trunks move 0.1 to 0.2 % of them by more than 8 levels in 255.

## Finished buildings in shared buffers (build 1522)

What buildings and units cost, measured by leaving them out (72 buildings, 157 units, 1920x1080, Low):

| | Draw calls | Integrated chip | Fast card |
| --- | ---: | ---: | ---: |
| Whole map | 1,668 | 33.6 ms | 5.4 ms |
| without buildings | 852 | 31.4 | 3.5 |
| without units | 1,057 | 31.5 | 3.6 |
| without either | 241 | 29.0 | 1.3 |

On the fast card nearly the whole frame is the processor handing over draws; on the integrated chip it
is a seventh. A finished building is now set down in the world once (`EngineMesh.placed`) in the
pages of build 1521. Each corner carries the height of its building's plot in the slot a unit uses for
its bone, because the plot's height was a value set per draw. A building changes to a draw of its own
while it is going up, hit, burning, lit by lamps or fading.

| Frame, 1521 to 1522 | Whole map | Town | Close-up |
| --- | ---: | ---: | ---: |
| Low, fast card, first run | 5.6 to 4.1 ms | 2.5 to 1.5 | 1.9 to 1.4 |
| second run | 5.9 to 6.3 | 2.6 to 1.6 | 2.1 to 1.5 |
| Balanced, fast card, first run | 5.6 to 3.9 | 3.1 to 2.0 | 2.3 to 1.9 |
| second run | 5.7 to 4.1 | 2.9 to 1.9 | 2.4 to 1.9 |
| High, fast card, first run | 5.7 to 4.3 | 3.1 to 3.5 | 3.5 to 3.3 |
| second run | 5.5 to 4.2 | 3.7 to 2.9 | 4.1 to 3.1 |
| Low, integrated chip | 35.9 to 35.1 | 20.3 to 19.2 | 15.4 to 15.1 |
| Balanced, integrated chip | 42.2 to 42.3 | 31.6 to 30.0 | 26.0 to 25.4 |
| High, integrated chip | 42.6 to 42.1 | 41.5 to 41.4 | 57.7 to 57.8 |
| Draw calls, Low | 1,668 to 1,010 | 413 to 240 | 331 to 213 |

Single values scatter on the fast card: in each run one of the nine rose, a different one each time. The
same frames at 64x36 pixels, where only the processor counts, fell in all nine, in both runs.

The price is graphics memory, some 40 MB for this town, and about a millisecond (at most six) once for
each building, one building a frame. Of the 900,000 pixels of a picture
at most sixty differ by more than 8 levels in 255, in summer, winter and desert, by day and by night.
