// ---------------------------------------------------------------------------
// Browser start-up. Split out of js/game.js (review #6 step 8) so the rules load in a
// bare VM without a boundary to cut at: this file builds the page's game and opens what a
// visitor is shown (which copy of the page this is, js/host.js has said). Loaded right
// after js/game.js, so its load handler still runs before showcase.js's.
// ---------------------------------------------------------------------------

// A renderer that cannot be built used to throw out of here and stop, leaving a page
// that LOOKED fine: the menus are DOM and kept working, so the app invited a match it
// could never draw. Pressing Start then walked into null.clearScene, which is what the
// report "the normal player UI appears and then nothing happens" actually was.
//
// The engine asks for plain WebGL 1, so a machine without it usually has hardware
// acceleration switched off, a blocklisted driver, or no GPU at all (a remote desktop
// session is the classic). None of that is something the page can fix -- but it can say
// so, instead of pretending and failing later.
function warNoWebGL(e) {
    console.error('[boot] renderer unavailable', e);
    const box = document.createElement('div');
    box.className = 'boot-error';
    const p1 = document.createElement('p');
    p1.textContent = t('boot.noWebGL');
    const p2 = document.createElement('p');
    p2.className = 'boot-why';
    p2.textContent = t('boot.noWebGLWhy');
    box.appendChild(p1); box.appendChild(p2);
    document.body.appendChild(box);
    document.body.classList.add('boot-failed');
}

window.addEventListener('load', () => {
    game = new Game();
    try {
        game.init();
    } catch (e) {
        // Only the machine's fault is handled here. Anything else is a bug in the game
        // and must keep its stack rather than be dressed up as a hardware notice.
        if (e && e.noWebGL) { warNoWebGL(e); return; }
        throw e;
    }
    if (WAR_DEMO_ONLY) {
        document.body.classList.add('demo-only');
    }
    const viewerParams = new URLSearchParams(location.search);
    // ?perf=bench takes the page for the frame benchmark (js/perf-bench.js): opening the
    // analyzer under it would have two things drawing with one renderer.
    if (viewerParams.get('perf') !== 'bench' && (viewerParams.has('match') || WAR_DEMO_ONLY)) {
        // The public page opens on its front page (js/opening.js), which is already on
        // screen by now and waits for the game. A link to a match goes straight to it.
        if (!viewerParams.has('match') && typeof WarOpening !== 'undefined') { WarOpening.start(game.ui); return; }
        game.ui.anOpen();
        if (viewerParams.has('match')) {
            // A moment in it, if the link names one (review #11).
            const moment = ['t', 'seat', 'turn', 'play'].some(k => viewerParams.has(k))
                ? { t: viewerParams.get('t'), seat: viewerParams.get('seat'), turn: viewerParams.get('turn'), play: viewerParams.get('play') === '1' } : null;
            game.ui.anLoadLinkedMatch(viewerParams.get('match'), moment);
        } else {
            game.ui.anLoadSample();
        }
    }
});
