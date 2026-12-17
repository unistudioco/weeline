/**
 * One frame loop for everything that moves.
 *
 * Anime.js normally runs its own requestAnimationFrame loop; here it doesn't
 * (`engine.useDefaultMainLoop = false`). Every frame, in this order:
 *   1. Lenis advances the smooth scroll (once it is handed over with adoptLenis),
 *   2. Anime advances every animation,
 *   3. frame subscribers run (scroll scenes' scrub smoothing, followers).
 * So a pinned element, the page's scroll position and a scrubbed animation are
 * always computed from the same frame: nothing trails a frame behind.
 *
 * Time comes from performance.now() via Anime, so pausing or speeding up the
 * engine (reduced motion) applies to `after()` timers as well.
 */
import { engine, createTimer } from 'animejs';

engine.useDefaultMainLoop = false;

const subscribers = new Set();
const early = new Set();
let last = 0;
let lenis = null;
let rafId = 0;

function frame( now ) {
    const delta = last ? now - last : 0;
    last = now;
    early.forEach( ( fn ) => fn( now, delta ) );
    if ( lenis ) lenis.raf( now );
    engine.update();
    subscribers.forEach( ( fn ) => fn( now ) );
    rafId = requestAnimationFrame( frame );
}

/** Start the loop (idempotent). */
export function startClock() {
    if ( ! rafId ) rafId = requestAnimationFrame( frame );
}

/**
 * Run `fn( now )` every frame, after Lenis and Anime have advanced.
 *
 * @param {( now: number ) => void} fn
 * @return {() => void} Unsubscribe.
 */
export function onFrame( fn ) {
    subscribers.add( fn );
    startClock();
    return () => subscribers.delete( fn );
}

/**
 * Run `fn( now, deltaMs )` at the very start of every frame, before Lenis and
 * Anime: for code that reads the page (boxes, pointer) and wants it as it was
 * left, before this frame's animations write to it — reads first, then writes.
 *
 * @param {( now: number, delta: number ) => void} fn
 * @return {() => void} Unsubscribe.
 */
export function onFrameStart( fn ) {
    early.add( fn );
    startClock();
    return () => early.delete( fn );
}

/**
 * Call `fn` after `seconds` of engine time (pauses and speeds up with the engine).
 *
 * @param {number}     seconds
 * @param {() => void} fn
 * @return {() => void} Cancel.
 */
export function after( seconds, fn ) {
    startClock();
    const timer = createTimer( { duration: Math.max( 0, seconds ), onComplete: fn } );
    return () => timer.cancel();
}

/**
 * Hand Lenis's frame to this loop. Until then Lenis keeps the loop it was given.
 *
 * @param {{ raf: ( time: number ) => void }} instance
 */
export function adoptLenis( instance ) {
    lenis = instance;
    startClock();
}
