// ---------------------------------------------------------------------------
// Model logos: a picture kept with an entry of the model library (`m.logo`), shown on the
// cloth of its army instead of the seat badge, on the sign over its Town Center beside the
// badge, and next to its name.
//
// The game ships no logos. The player picks a file; it is cut to a small square in which
// the logo fills a circle on its own background, and only that square is kept, in this
// browser's model library. A seat without one wears its badge, as every seat did before.
//
// Presentation only: no rule, prompt or transcript knows about it. A recorded match names
// its models, and a logo is found by that name in the library of whoever looks at it.
// ---------------------------------------------------------------------------
var ModelLogos = {
    SIZE: 192,                      // side of the kept square, in pixels
    MAX_CHARS: 120000,              // of the data URL; a logo takes about a tenth of that
    PAPER: [244, 241, 232], INK: [28, 30, 36],
    _pics: new Map(),               // data URL -> { id, img, ready, url }

    // Only what fromFile() makes: an imported catalogue may hold anything.
    valid(s) {
        return typeof s === 'string' && s.length <= ModelLogos.MAX_CHARS
            && /^data:image\/(png|webp);base64,[A-Za-z0-9+/]+=*$/.test(s);
    },

    // ---- Whose logo -----------------------------------------------------------------
    // The library entry that plays a seat: by its uid in a running match, by the recorded
    // model and name while the analyzer shows a recording (js/identity.js holds its seats).
    _entry(seat) {
        const g = typeof game !== 'undefined' ? game : null, ui = g && g.ui;
        const models = (ui && ui._arenaConfig && ui._arenaConfig.models) || [];
        if (seat == null || !models.length) return null;
        const recorded = typeof WarIdentity !== 'undefined' ? WarIdentity._seats : null;
        if (recorded) return ModelLogos.match(recorded.find(s => s.seat === seat), models);
        // The arena counts its seats from 0; in a campaign seat 0 is the human.
        const setup = g.spectatorMode ? g.arenaSpec && g.arenaSpec.setup : [null].concat(ui._campaignSeats || []);
        const c = setup && setup[seat] && setup[seat].connection;
        return (c && c.libraryUid && models.find(m => m.uid === c.libraryUid)) || null;
    },
    // Two seats on one model are recorded as "Name #1" and "Name #2". The name decides
    // between entries of the same model; a harness seat that never said its model has
    // only its name.
    match(rec, models) {
        if (!rec) return null;
        const low = s => String(s || '').trim().toLowerCase();
        const name = low(rec.name).replace(/ #\d+$/, ''), model = low(rec.model) === 'harness' ? '' : low(rec.model);
        const own = models.filter(m => m.logo);
        const same = model ? own.filter(m => low(m.model) === model) : [];
        return same.find(m => low(m.name) === name) || same[0]
            || (name && own.find(m => low(m.name) === name)) || null;
    },
    // '' without one, and while logos are switched off (View options, for recordings).
    ofSeat(seat) {
        const ui = typeof game !== 'undefined' && game && game.ui;
        if (ui && ui.logosOn && !ui.logosOn()) return '';
        const m = ModelLogos._entry(seat);
        return m && ModelLogos.valid(m.logo) ? m.logo : '';
    },
    // The same for a player of a finished match, by the name and model it was recorded with.
    ofModel(rec) {
        const ui = typeof game !== 'undefined' && game && game.ui;
        if (!ui || (ui.logosOn && !ui.logosOn())) return '';
        const m = ModelLogos.match(rec, (ui._arenaConfig && ui._arenaConfig.models) || []);
        return m && ModelLogos.valid(m.logo) ? m.logo : '';
    },

    // ---- Drawing --------------------------------------------------------------------
    _pic(src) {
        let p = ModelLogos._pics.get(src);
        if (!p) {
            p = { id: ModelLogos._pics.size + 1, img: new Image(), ready: false, url: null };
            p.img.onload = () => { p.ready = true; };
            p.img.src = src;
            ModelLogos._pics.set(src, p);
        }
        return p;
    },
    // Names the picture a seat's cloth carries now, for the caches of painted cloth: ''
    // without a logo and until it is decoded, so the cloth is painted again once it is.
    key(seat) {
        const src = ModelLogos.ofSeat(seat), p = src ? ModelLogos._pic(src) : null;
        return p && p.ready ? 'logo' + p.id : '';
    },
    // The logo as a disc of radius r round (x, y). False: none to draw.
    draw(ctx, seat, x, y, r) {
        if (!ModelLogos.key(seat)) return false;
        const p = ModelLogos._pic(ModelLogos.ofSeat(seat));
        ctx.save();
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.save(); ctx.clip();
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(p.img, x - r, y - r, 2 * r, 2 * r);
        ctx.restore();
        ctx.lineWidth = r * .05; ctx.strokeStyle = 'rgba(30,25,20,.75)'; ctx.stroke();
        ctx.restore();
        return true;
    },
    // A round <img>, or '' without a logo. A short blob: address rather than the data URL:
    // the leaderboard is written anew several times a second.
    html(src, px) {
        const url = ModelLogos.url(src);
        return url ? `<img class="model-logo" src="${url}" width="${px}" height="${px}" alt="">` : '';
    },
    url(src) {
        if (!ModelLogos.valid(src)) return '';
        const p = ModelLogos._pic(src);
        if (!p.url) {
            const [head, body] = src.split(','), bin = atob(body), bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            p.url = URL.createObjectURL(new Blob([bytes], { type: head.slice(5, head.indexOf(';')) }));
        }
        return p.url;
    },
    // The kept picture behind such an address, for a page saved to a file.
    behind(url) {
        for (const [src, p] of ModelLogos._pics) if (p.url && p.url === url) return src;
        return '';
    },

    // ---- From a file ----------------------------------------------------------------
    async fromFile(file) {
        const url = URL.createObjectURL(file);
        try {
            const img = new Image();
            img.src = url;
            await img.decode();
            return ModelLogos.cut(img);
        } finally { URL.revokeObjectURL(url); }
    },
    // The kept square. Throws for a picture with nothing in it.
    cut(img) {
        const S = 400, canvas = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
        const w0 = img.naturalWidth || S, h0 = img.naturalHeight || S, k = S / Math.max(w0, h0), w = w0 * k, h = h0 * k;
        const src = canvas(S), sx = src.getContext('2d', { willReadFrequently: true });
        sx.imageSmoothingQuality = 'high';
        sx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
        const f = ModelLogos.frame(sx.getImageData(0, 0, S, S).data, S, w, h);
        if (!f) throw new Error('empty picture');
        const flat = canvas(S), fx = flat.getContext('2d'), bg = `rgb(${f.bg.join(',')})`;
        fx.fillStyle = bg; fx.fillRect(0, 0, S, S); fx.drawImage(src, 0, 0);
        const out = canvas(ModelLogos.SIZE), ox = out.getContext('2d'), z = ModelLogos.SIZE / (2 * f.r);
        ox.fillStyle = bg; ox.fillRect(0, 0, out.width, out.height);
        ox.imageSmoothingQuality = 'high';
        // Beyond the picture its own ground goes on, so one that is not quite even shows no box.
        const L = Math.ceil((S - w) / 2), T = Math.ceil((S - h) / 2), W = Math.floor(w) - 1, H = Math.floor(h) - 1;
        const X = (L + f.r - f.x) * z, Y = (T + f.r - f.y) * z, far = out.width;
        if (f.own) {
            ox.drawImage(flat, L, T, 1, H, X - far, Y, far + 1, H * z);
            ox.drawImage(flat, L + W - 1, T, 1, H, X + W * z - 1, Y, far + 1, H * z);
            ox.drawImage(flat, L, T, W, 1, X, Y - far, W * z, far + 1);
            ox.drawImage(flat, L, T + H - 1, W, 1, X, Y + H * z - 1, W * z, far + 1);
        }
        ox.drawImage(flat, L, T, W, H, X, Y, W * z, H * z);
        const data = out.toDataURL('image/webp', .92);      // a browser that cannot answers with PNG
        if (!ModelLogos.valid(data)) throw new Error('picture too large');
        return data;
    },
    // Where the logo is in a w x h picture centred on an S x S canvas, and what it stands on:
    // the circle { x, y, r } to cut out, the background, and whether that is the picture's own
    // up to its corners; null for an empty picture.
    //   A logo on a plain ground, or on none, is framed by its farthest point with a little
    //   air. One that reaches into the corners is a whole picture, and one whose own ground is
    //   a disc or a rounded square has its shape already: the circle inside it.
    frame(px, S, w, h) {
        const at = (x, y) => 4 * (Math.min(S - 1, Math.max(0, Math.round(y))) * S + Math.min(S - 1, Math.max(0, Math.round(x))));
        const left = (S - w) / 2, top = (S - h) / 2, inset = Math.max(2, Math.min(w, h) * .03);
        const edge = at(S / 2, top + inset);
        let bg;
        if (px[edge + 3] >= 128) bg = [px[edge], px[edge + 1], px[edge + 2]];
        else {
            // No ground of its own: paper, or ink under a logo that is itself nearly white.
            let sum = 0, n = 0;
            for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= 128) { sum += (px[i] + px[i + 1] + px[i + 2]) / 3; n++; }
            if (!n) return null;
            bg = sum / n > 205 ? ModelLogos.INK : ModelLogos.PAPER;
        }
        const mark = i => {
            const a = px[i + 3] / 255;
            return Math.max(Math.abs(px[i] - bg[0]), Math.abs(px[i + 1] - bg[1]), Math.abs(px[i + 2] - bg[2])) * a > 48;
        };
        const corners = [[left, top], [left + w, top], [left, top + h], [left + w, top + h]]
            .map(([x, y]) => at(x + (x < S / 2 ? inset : -inset), y + (y < S / 2 ? inset : -inset)));
        const sides = [edge, at(S / 2, top + h - inset), at(left + inset, S / 2), at(left + w - inset, S / 2)];
        const shaped = corners.every(i => px[i + 3] < 128) && sides.every(i => px[i + 3] >= 128);
        if (shaped || corners.some(mark)) return { x: S / 2, y: S / 2, r: Math.min(w, h) / 2, bg };
        let x0 = S, x1 = -1, y0 = S, y1 = -1;
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (mark(4 * (y * S + x))) {
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        if (x1 < x0) return null;
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        let far = 0;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (mark(4 * (y * S + x))) far = Math.max(far, (x - cx) ** 2 + (y - cy) ** 2);
        return { x: cx, y: cy, r: Math.max(8, Math.sqrt(far) / .86), bg, own: corners.every(i => px[i + 3] >= 128) };
    }
};
if (typeof module !== 'undefined' && module.exports) module.exports = ModelLogos;
