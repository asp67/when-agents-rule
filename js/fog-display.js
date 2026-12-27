// How the fog of war LOOKS: its colours, its soft edge, and the canvases the renderer
// uploads as the fog plane's texture. Presentation, not rules (build 1188): the fog's
// data and what it hides are js/fogofwar.js, a rule file; this file is outside the rules
// hash, so the fog can be redrawn without splitting comparable results.
//
// It adds three methods to FogOfWarManager, which that class calls when they are there:
//   initDisplay()   the canvases, when a manager is made
//   paintFog()      the grid drawn onto them, whenever the grid changed
//   dropDisplay()   the canvases let go, when a manager is destroyed
// Where this file is not loaded (a bare VM, a worker replaying a match) the fog is kept
// the same and never drawn.
(function () {
    if (typeof FogOfWarManager === 'undefined') return;

    // How far the reveal edge feathers, in WORLD units. Against a 15-unit unit
    // vision radius this is the difference between fog that is lit and fog that
    // is cut out with scissors.
    FogOfWarManager.FEATHER_WORLD = 8;   // 5 until build 1191: mist has no drawn line for an edge

    // How far the fog reaches PAST the map, and the width it fades out over. The
    // plane used to be exactly mapSize, so it stopped dead at ±400 while the coast
    // runs out to ~416 — a hard square cut across the beach, fogged land on the
    // inside and fully lit shore on the outside. Fading BEYOND the map rather than
    // inside it means no part of the playable area trades fog integrity for the
    // effect: units clamp to ~396 and resources are seeded inside 360, so
    // everything past 400 is shoreline and open water.
    FogOfWarManager.EDGE_MARGIN_WORLD = 60;

    // The shore is never under the fog (build 1211). Units keep to the map's square and
    // resources lie well inside it, so nobody walks the beach: the wet sand, the foam, the
    // reeds and the rocks of the coast lay under unexplored fog for a whole match and
    // nobody ever saw them. Measured from the land's line (WarIsland.TERRAIN_LAND, negative
    // is inland): the fog is whole further in than `whole` units, and gone from `gone`
    // units outward, which is the last stretch of dry beach and all of the sea.
    // What the fog HIDES is untouched. A unit or a building at the shore is hidden or shown
    // by the rules exactly as before; only the mist over the ground is taken away there.
    FogOfWarManager.SHORE = { whole: -26, gone: -9 };
    FogOfWarManager.SHORE_PIXELS = 384;   // the shore's picture, laid over the whole fog plane
    let shoreKey = null, shoreNoise = null;
    // How much of the fog is taken away at a place in the world: 0 inland, 1 at the shore and beyond.
    FogOfWarManager.shoreLift = (x, z) => {
        if (typeof WarIsland === 'undefined' || !WarIsland.coastSampler) return 0;
        const key = WarIsland.TERRAIN_SEED + ':' + WarIsland.COAST_CELLS + ':' + WarIsland.TERRAIN_WORLD;
        if (key !== shoreKey) { shoreKey = key; shoreNoise = WarIsland.coastSampler(WarIsland.TERRAIN_SEED); }
        const world = WarIsland.TERRAIN_WORLD, S = FogOfWarManager.SHORE;
        const h = Math.max(Math.abs(x), Math.abs(z)) + shoreNoise(x / world + 0.5, z / world + 0.5) - WarIsland.TERRAIN_LAND;
        const t = Math.max(0, Math.min(1, (h - S.whole) / (S.gone - S.whole)));
        return t * t * (3 - 2 * t);
    };

    // The fog's two tiers, [r, g, b, alpha]: land nobody has scouted, and land seen once
    // and out of sight now. A player needs the unscouted land dark: it is what they do
    // not know. A spectator watches every seat at once, and the land none of them has
    // scouted is most of the map for the first half hour: at 46,49,56 and 212 of 255 it
    // laid a near-black sheet over the frame (b1325, asp67's comparison with a rendered
    // town). For a spectator it is a lighter mist, still plainly not land in view. What
    // the fog HIDES is the same in both.
    // b1345 (asp67: "in some places hard to tell what is revealed and what not"): the
    // spectator's two tiers were one blue-grey at 150 and 72, and the land's own colours
    // showed through the unscouted mist, so it read as dim land. Unscouted is a thicker,
    // lighter cloud now; land seen and out of sight has no veil but is drawn in faded
    // colour (OUT_OF_SIGHT, the renderer's uSight), so the three read apart: colour in
    // sight, faded out of it, cloud where nobody has been.
    // b1484 (asp67: "The Fog of war is too dark ... make it much more like a fog than a veil.
    // light to medium gray"): one grey fog for both, drifting sheets with thin spots between
    // them (the shader's mist).
    // b1485 (asp67: the faded colour "helped with understanding that the state of this area
    // resembles the last remembered state"): a player sees land out of sight as a spectator
    // does, faded and without a veil, and it is faded more, to stand out beside a light fog.
    FogOfWarManager.FOG_TONES = {
        player: { unexplored: [150, 154, 162, 232], explored: [146, 149, 153, 0] },
        spectator: { unexplored: [150, 154, 162, 205], explored: [146, 149, 153, 0] }
    };
    // How much colour the land out of sight loses, 0 to 1 (the renderer's uSight).
    // It was a spectator's only, and .50, until build 1485.
    FogOfWarManager.OUT_OF_SIGHT = 0.65;
    FogOfWarManager.sightFade = game => (game ? FogOfWarManager.OUT_OF_SIGHT : 0);
    FogOfWarManager.fogTones = game => FogOfWarManager.FOG_TONES[game && game.spectatorMode ? 'spectator' : 'player'];

    const P = FogOfWarManager.prototype;

    P.initDisplay = function () {
        // Grid canvas: exact 1 texel per fog cell (the data, drawn by paintFog)
        this.fogCanvas = document.createElement('canvas');
        this.fogCanvas.width = this.numTiles;
        this.fogCanvas.height = this.numTiles;
        this.fogCtx = this.fogCanvas.getContext('2d');

        // Display canvas: the grid blur-upscaled 4×. Sampling the tiny grid canvas
        // directly gave hard-edged blocky reveal squares — the ugliest thing on
        // screen while spectating. Feathering it here costs one blurred drawImage
        // every fog update (~2/s) and turns the reveals into soft fog lobes.
        // ...and a margin of edge-extended cells around it, so the fog can fade out
        // past the map instead of being cut off at it. Composed at CELL resolution
        // first: blurring each of the nine pieces separately would fade every
        // piece's own border and seam the margin, so the whole thing is assembled
        // unblurred and then blur-upscaled in one pass.
        this._marginCells = Math.round(FogOfWarManager.EDGE_MARGIN_WORLD / this.gridSize);
        this.displayWorldSize = this.mapSize + 2 * FogOfWarManager.EDGE_MARGIN_WORLD;
        const cells = this.numTiles + 2 * this._marginCells;
        this._scratchCanvas = document.createElement('canvas');
        this._scratchCanvas.width = this._scratchCanvas.height = cells;
        this._scratchCtx = this._scratchCanvas.getContext('2d');

        this.fogDisplayCanvas = document.createElement('canvas');
        this.fogDisplayCanvas.width = cells * 4;
        this.fogDisplayCanvas.height = cells * 4;
        this.fogDisplayCtx = this.fogDisplayCanvas.getContext('2d');
        // Where the land is out of sight (b1345): opaque where no seat sees it now, feathered
        // as the fog is, for the renderer to fade the land's colour by.
        this.sightCanvas = document.createElement('canvas');
        this.sightCanvas.width = this.sightCanvas.height = this.numTiles;
        this.sightCtx = this.sightCanvas.getContext('2d');
        this.sightDisplayCanvas = document.createElement('canvas');
        this.sightDisplayCanvas.width = this.sightDisplayCanvas.height = this.fogDisplayCanvas.width / 2;   // a fade needs no sharper edge
        this.sightDisplayCtx = this.sightDisplayCanvas.getContext('2d');
    };

    // The shore as a picture over the fog plane: opaque where the fog is to go. Made once
    // for an island (the coast follows a fixed seed), not every time the fog is painted.
    P.shoreCanvas = function () {
        if (typeof WarIsland === 'undefined' || typeof document === 'undefined' || !this.displayWorldSize) return null;
        const D = this.displayWorldSize, key = [D, WarIsland.TERRAIN_LAND, WarIsland.TERRAIN_WORLD, WarIsland.COAST_CELLS].join(':');
        if (this._shoreKey === key) return this._shoreCanvas;
        this._shoreKey = key; this._shoreCanvas = null;
        const S = FogOfWarManager.SHORE_PIXELS, c = document.createElement('canvas');
        c.width = c.height = S;
        const ctx = c.getContext && c.getContext('2d');
        if (!ctx || !ctx.createImageData || !ctx.putImageData) return null;
        const img = ctx.createImageData(S, S);
        // The same way round as the fog's own grid: a column is x, a row is z.
        for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
            img.data[(py * S + px) * 4 + 3] = Math.round(255 * FogOfWarManager.shoreLift(((px + 0.5) / S - 0.5) * D, ((py + 0.5) / S - 0.5) * D));
        }
        ctx.putImageData(img, 0, 0);
        return (this._shoreCanvas = c);
    };

    P.paintFog = function () {
        const T = FogOfWarManager.fogTones(this.game);
        const imageData = this.fogCtx.createImageData(this.numTiles, this.numTiles);
        const data = imageData.data;
        const sight = this.sightCtx && FogOfWarManager.sightFade(this.game) > 0 ? this.sightCtx.createImageData(this.numTiles, this.numTiles) : null;

        let visible = false;
        for (let i = 0; i < this.fogGrid.length; i++) {
            const idx = i * 4;
            const fogValue = this.fogGrid[i];
            if (sight && fogValue < 2) sight.data.fill(255, idx, idx + 4);

            // GRADED mode, used when a caller knows a FRACTION rather than a tier —
            // the transcript analyzer only learns how much of each map tile a seat
            // uncovered (map.exploration is a percentage), never which cells. Opacity
            // then scales with that fraction: 0% discovered is full fog, 86% leaves 14%
            // of it. Off by default, so the live game's three tiers are untouched.
            if (this.gradedFog && fogValue > 0 && fogValue < 2) {
                const f = Math.max(0, Math.min(1, fogValue));
                for (let c = 0; c < 3; c++) data[idx + c] = Math.round(T.unexplored[c] + (T.explored[c] - T.unexplored[c]) * f);
                data[idx + 3] = Math.round(T.unexplored[3] * (1 - f));
            } else if (fogValue === 0) {
                // Unexplored - misty gray (conceals the area until scouted)
                for (let c = 0; c < 4; c++) data[idx + c] = T.unexplored[c];
            } else if (fogValue === 1) {
                // Explored but not currently visible - lighter gray haze
                for (let c = 0; c < 4; c++) data[idx + c] = T.explored[c];
            } else {
                visible = true;
                // Visible - transparent
                data[idx] = 0;     // R
                data[idx + 1] = 0; // G
                data[idx + 2] = 0; // B
                data[idx + 3] = 0; // Alpha (fully transparent)
            }
        }

        this.fogCtx.putImageData(imageData, 0, 0);
        this._feather(this.fogCanvas, this.fogDisplayCtx, this.fogDisplayCanvas.width, true);
        if (sight) {
            this.sightCtx.putImageData(sight, 0, 0);
            this._feather(this.sightCanvas, this.sightDisplayCtx, this.sightDisplayCanvas.width, false);
        }
        if (visible) this._clearSight(!!sight);
        this.fogDirty = true; // renderer re-uploads the display canvases next frame
    };

    // Blur alone casts a veil back over a scout, even across the lower
    // half of the model where the mist plane intersects it. Erase that
    // spill from both display layers. The nearest ring covers the linear
    // upsampling footprint. A short eased skirt keeps the edge soft.
    // Reuse the margin canvas after both blurs, never touch the rules grid.
    P._clearSight = function (spectator) {
        const n = this.numTiles, grid = this.fogGrid;
        const mask = this._clearMask || (this._clearMask = this._scratchCtx.createImageData(n,n));
        const pixels = mask.data;
        pixels.fill(0);
        for (let i=0; i<grid.length; i++) {
            if (grid[i] !== 2) continue;
            pixels[i*4+3]=255;
            const x=i%n, z=Math.floor(i/n);
            if (x && z && x<n-1 && z<n-1 && grid[i-1]===2 && grid[i+1]===2 &&
                grid[i-n]===2 && grid[i+n]===2) continue;
            for (let dz=Math.max(-3,-z); dz<=3 && z+dz<n; dz++) {
                for (let dx=Math.max(-3,-x); dx<=3 && x+dx<n; dx++) {
                    const k=4*(i+dz*n+dx)+3;
                    const t=Math.max(0,Math.min(1,(3.5-Math.sqrt(dx*dx+dz*dz))/2));
                    pixels[k]=Math.max(pixels[k],Math.round(255*t*t*(3-2*t)));
                }
            }
        }
        this._scratchCtx.putImageData(mask,0,0);
        const clear = (ctx,width) => {
            const margin=this._marginCells*width/this._scratchCanvas.width, inner=width-2*margin, far=width-margin, src=this._scratchCanvas;
            ctx.save();
            ctx.globalCompositeOperation='destination-out';
            ctx.imageSmoothingEnabled=true;
            ctx.drawImage(src,0,0,n,n,margin,margin,inner,inner);
            // The beach past the map's square as its rim says, like the fog itself in _feather: the
            // spill stayed there, and a straight line ran along the shore (build 1520).
            ctx.drawImage(src,0,0,n,1,margin,0,inner,margin);
            ctx.drawImage(src,0,n-1,n,1,margin,far,inner,margin);
            ctx.drawImage(src,0,0,1,n,0,margin,margin,inner);
            ctx.drawImage(src,n-1,0,1,n,far,margin,margin,inner);
            ctx.restore();
        };
        clear(this.fogDisplayCtx,this.fogDisplayCanvas.width);
        if (spectator) clear(this.sightDisplayCtx,this.sightDisplayCanvas.width);
    };

    // A grid canvas, one texel a fog cell, drawn soft onto a display canvas W across: the
    // margin past the map, the blur, the margin ramped away and (rub) the shore rubbed out.
    P._feather = function (src, d, W, rub) {

        // Feather: blur-upscale the cell grid onto the display canvas. One display
        // cell is 4px, so a ~3px blur bleeds roughly three quarters of a cell —
        // soft fog edges instead of hard tile stairsteps. ctx.filter is supported
        // in every current browser; if it ever isn't, the smoothed upscale alone
        // still softens the blocks.
        const sw = src.width, sh = src.height;
        const M = this._marginCells, S = this._scratchCanvas.width;
        const s = this._scratchCtx;
        // Compose grid + margin at cell resolution. The margin is the border row /
        // column STRETCHED outward: a uniformly dark margin would ring explored
        // coastline in shadow, and a clear one would cut back the same hard square
        // this exists to remove. Extending means the fog simply keeps saying
        // whatever the map's edge said, then stops mattering.
        s.save();
        s.imageSmoothingEnabled = false;
        s.clearRect(0, 0, S, S);
        s.drawImage(src, 0, 0, sw, sh, M, M, sw, sh);                       // the map
        s.drawImage(src, 0, 0, sw, 1, M, 0, sw, M);                         // top
        s.drawImage(src, 0, sh - 1, sw, 1, M, S - M, sw, M);                // bottom
        s.drawImage(src, 0, 0, 1, sh, 0, M, M, sh);                         // left
        s.drawImage(src, sw - 1, 0, 1, sh, S - M, M, M, sh);                // right
        s.drawImage(src, 0, 0, 1, 1, 0, 0, M, M);                           // corners
        s.drawImage(src, sw - 1, 0, 1, 1, S - M, 0, M, M);
        s.drawImage(src, 0, sh - 1, 1, 1, 0, S - M, M, M);
        s.drawImage(src, sw - 1, sh - 1, 1, 1, S - M, S - M, M, M);
        s.restore();

        // The radius is stated in WORLD units and converted here, so changing
        // gridSize or the upscale can't silently change how soft the fog reads.
        // At a flat 3px it feathered barely 1.5 world units against a 15-unit
        // vision radius, which is why the reveal edge looked cut rather than lit.
        const pxPerWorld = W / this.displayWorldSize;
        const blurPx = Math.max(1, Math.round(FogOfWarManager.FEATHER_WORLD * pxPerWorld));
        d.save();
        d.clearRect(0, 0, W, W);
        d.imageSmoothingEnabled = true;
        try { d.filter = `blur(${blurPx}px)`; } catch (e) {}
        d.drawImage(this._scratchCanvas, 0, 0, W, W);
        // Then ramp the margin away, so the plane's own edge has nothing left to
        // show. Four linear gradients; the corners get both and so fade sooner,
        // which is what a corner should do anyway.
        try { d.filter = 'none'; } catch (e) {}
        d.globalCompositeOperation = 'destination-out';
        const m = Math.round(FogOfWarManager.EDGE_MARGIN_WORLD * pxPerWorld);
        const ramp = (x0, y0, x1, y1, rx, ry, rw, rh) => {
            const g = d.createLinearGradient(x0, y0, x1, y1);
            g.addColorStop(0, 'rgba(0,0,0,1)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            d.fillStyle = g;
            d.fillRect(rx, ry, rw, rh);
        };
        ramp(0, 0, m, 0, 0, 0, m, W);                 // left
        ramp(W, 0, W - m, 0, W - m, 0, m, W);         // right
        ramp(0, 0, 0, m, 0, 0, W, m);                 // top
        ramp(0, W, 0, W - m, 0, W - m, W, m);         // bottom
        // ...and the fog is taken away along the shore (FogOfWarManager.SHORE), still by
        // 'destination-out': the shore's picture rubs out what lies under it.
        const shore = rub && this.shoreCanvas();
        if (shore) { d.imageSmoothingEnabled = true; d.drawImage(shore, 0, 0, W, W); }
        d.restore();
    };

    P.dropDisplay = function () {
        this.fogDisplayCanvas = null;
        this.fogCanvas = null;
        this._scratchCanvas = null;
        this._clearMask = null;
        this.sightCanvas = this.sightDisplayCanvas = null;
        this._shoreCanvas = null; this._shoreKey = null;
    };
})();
