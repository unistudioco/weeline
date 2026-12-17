/**
 * Exposes the motion kit to the test runner (tests/kit/run.mjs).
 *
 * Ported from the ns-framework repository (the motion kit test harness,
 * @62ac893); the engine's runtimes join here as they are ported.
 */
import * as kit from '../../assets/src/js/kit/index.js';
import * as timelines from '../../assets/src/js/engine/timelines.js';
import * as interactions from '../../assets/src/js/engine/interactions.js';
import { createPlayer } from '../../assets/src/js/engine/player.js';
import '../../assets/src/js/api.js';
import { initSmoothScroll } from '../../assets/src/js/site/smooth-scroll.js';
import { initAnchors } from '../../assets/src/js/site/anchors.js';

window.kit = kit;
window.motionTimelines = timelines;
window.motionInteractions = interactions;
window.createPlayer = createPlayer;
// Smooth scrolling and anchor links: started by frontend.js, by hand here.
// Lenis itself is fetched only when initSmoothScroll() turns it on.
window.motionSite = { initSmoothScroll, initAnchors };
// engine/mouse.js, velocity.js, scroll-effects.js and draw.js are not imported here: the engine
// loads them on demand (the tests check that it does).
// Only the pure helpers of engine/scroll-effects.js, and only when a test asks
// (a dynamic import): a page that never asks never fetches the module, so the
// test that the engine loads it lazily stays honest.
window.loadScrollEffects = () => Promise.all( [
    import( '../../assets/src/js/engine/scroll-effects.js' ),
    import( '../../assets/src/js/engine/scroll-rows.js' ),
] ).then( ( [ { parseRows, valueAt, preview }, { extendRows } ] ) => {
    window.scrollEffects = { parseRows, valueAt, preview, extendRows };
} );
// The same for engine/draw.js: its pure helpers, fetched only when a test asks.
window.loadDraw = () => import( '../../assets/src/js/engine/draw.js' ).then( ( { parseDraw, selectShapes } ) => {
	window.drawModule = { parseDraw, selectShapes };
} );
// The same for engine/animated-text.js: the tests that run its init() and destroy()
// directly fetch it when they ask; the engine test (which checks that it loads
// only on a page with the widget) never calls this.
window.loadAnimatedText = () => import( '../../assets/src/js/engine/animated-text.js' ).then( ( m ) => {
	window.animatedText = m;
} );
window.kitReady = true;
