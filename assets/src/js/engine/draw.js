/**
 * Weeline — SVG Draw (Entrance tab → SVG Draw).
 *
 *   data-weeline-draw="start: view; dir: in; dur: 1.5; delay: 0; ease: smooth;
 *                 stagger: 0; fill: none; once: 1; target: .logo path;"
 *
 * Each shape inside the element is drawn by its stroke, from nothing to the
 * whole outline (`in`), the whole outline to nothing (`out`), or in and then
 * out (`in-out`). Which shapes: the `target` selector inside the element (a bad
 * selector matches nothing, it never throws), else every path, line, circle,
 * rect, polyline, polygon and ellipse in it. A shape with no stroke has no
 * outline to draw and is skipped; `data-weeline-draw-skipped="N"` on the element
 * says how many (the panel's "needs a stroke" note reads it). Unknown keys (a
 * Pro `scrub:`) are ignored here.
 *
 * What it owns: the shapes' `stroke-dasharray`, `stroke-dashoffset` and
 * `pathLength` (through the kit's drawable(), kit/svg.js) and, with
 * `fill: fade`, their inline `fill-opacity`. Never `fill`, never the element's
 * own transform, opacity or filter, so Draw conflicts with no other layer.
 *
 * Timing, one paused kit timeline per element:
 *   delay, then every shape draws for `dur` seconds, each `stagger` seconds
 *   after the one before (0 = together). With `fill: fade` the fill then fades
 *   in over FILL_FADE seconds (after the whole draw, not per shape). `out`
 *   runs the same backwards in order: the fill fades out, then the stroke is
 *   rubbed out from the start of the path ("0 1" -> "1 1", so in-out reads as
 *   one continuous stroke). `in-out` is `in` followed at once by `out`.
 *   The eases are the kit's words, held to 0..1 (an overshoot never leaves a
 *   stray dash).
 *
 * Start: `load` plays at the engine's first pass; `view` when the element
 * enters the viewport (the Entrance's own line, 'top 85%'), and `once: 0`
 * plays it again each time it enters again (a re-entry from below or above
 * both restart it; leaving back below rewinds it). `load` has no re-entry, so
 * it plays once whatever `once` says. A page intro delays `view` like it does
 * an entrance.
 *
 * No flash: Site\SiteMotion pushes the stroke of every shape (and, with
 * `fill: fade`, its fill) away under `.weeline-motion-hold` until the first pass,
 * for the directions that start by drawing in. This module is lazy, so the engine
 * waits for it before lifting the hold (registerType( …, { hold: true } ));
 * by then every shape stands in its real start pose, set here before the
 * release. The page's 1.5 s failsafe still lifts the hold if the chunk never
 * arrives, leaving the shapes drawn.
 *
 * Repeat (`repeat: loop | alternate; hold; rest; drawn: 1`, D-111): round
 * after round, see buildRounds(). Only here: inside a Timeline the Timeline's
 * own Repeat decides, and these keys are ignored.
 *
 * Reduced motion: nothing is created and nothing is written, every shape stays
 * fully drawn. `media:` not matching: the same, and it is built when the query
 * starts to match. destroy() puts every attribute and inline style back.
 *
 * Inside a Timeline (an element under `data-weeline-timeline`) the Draw is not
 * played here: the Timeline lays it out on its own clock, after the element's
 * In or from the Timeline's start (engine/timeline-draw.js, D-54), so it is
 * never played twice. `start` and `once` mean nothing there: the Timeline
 * decides when it plays.
 *
 * The tweens themselves are built by engine/draw-build.js, shared with the
 * Timeline.
 *
 * Loaded only on a page that has `data-weeline-draw` (engine/index.js).
 */
import { timeline, scene, whenMedia, whenIntro, introPending } from '../kit/index.js';
import { parseModuleAttr } from './dsl.js';
import { queryScoped, eachSafely } from './dom.js';
import { watchShown } from './shown.js';
import { addDraw, parseDraw } from './draw-build.js';

// The pieces shared with a Timeline's draw (engine/draw-build.js), as before.
export { FILL_FADE, SHAPES, parseDraw, selectShapes } from './draw-build.js';

/** Where a `view` draw starts: the Entrance's own line. */
export const VIEW_START = 'top 85%';

/** A Draw inside a Timeline plays on the Timeline's clock (engine/timeline-draw.js), never here. */
const inTimeline = ( el ) => !! el.parentElement?.closest( '[data-weeline-timeline]' );

/**
 * A Draw that repeats (D-111): one round on a looping timeline (the pass, the
 * Hold, the way back, the Rest; engine/draw-build.js), started like any Draw
 * (on load, or in view after a page intro), its Delay once before the first
 * round. It stands still while it cannot be seen and goes on when it can:
 * from where it was (Play Once) or from the start of a round (Every time).
 * Starts Drawn: the drawn pose from the first frame, the first round picking
 * up at its Hold.
 *
 * @return {() => void} teardown
 */
function buildRounds( el, cfg ) {
    const tl = timeline( { autoplay: false, loop: true } );
    const placed = addDraw( tl, el, cfg, 0, { rounds: true } );
    if ( ! placed.shapes ) {
        tl.revert();
        return placed.undo;
    }
    const from = cfg.drawn ? placed.passEnd : 0;
    tl.seek( from );

    let dead = false;
    let started = false;
    let visible = false;
    let away = false;
    let timer = 0;
    const begin = () => {
        if ( started || dead ) return;
        started = true;
        timer = setTimeout( () => {
            timer = 0;
            if ( ! dead && visible ) tl.play();
        }, cfg.delay * 1000 );
    };
    const stop = watchShown( el, ( state ) => {
        visible = 'shown' === state || 'near' === state;
        if ( 'gone' === state || 'hidden' === state ) {
            if ( 'gone' === state ) away = true;
            tl.pause();
            return;
        }
        if ( 'shown' !== state ) return;
        if ( ! started ) {
            if ( 'view' === cfg.start && ! introPending() ) begin();
            else if ( 'view' === cfg.start ) whenIntro().then( () => { if ( visible ) begin(); } );
        } else if ( ! timer ) {
            if ( away && ! cfg.once ) tl.seek( from );
            tl.play();
        }
        away = false;
    } );
    if ( 'load' === cfg.start ) {
        visible = true;
        begin();
    }

    return () => {
        dead = true;
        clearTimeout( timer );
        stop?.();
        tl.revert();
        placed.undo();
    };
}

/** One element's draw. @return {() => void} teardown */
function build( el, cfg ) {
    if ( 'off' !== cfg.repeat ) return buildRounds( el, cfg );
    const tl = timeline( { autoplay: false } );
    const placed = addDraw( tl, el, cfg, cfg.delay );
    if ( ! placed.shapes ) {
        tl.revert();
        return placed.undo;
    }
    tl.seek( 0 );

    let dead = false;
    let sc = null;
    if ( 'load' === cfg.start ) {
        tl.play();
    } else {
        const options = {
            trigger: el,
            start: VIEW_START,
            animation: tl,
            // Replaying: restart on every entry, rewind on leaving back below.
            actions: cfg.once ? 'play none none none' : 'restart none restart reset',
        };
        if ( introPending() ) whenIntro().then( () => { if ( ! dead ) sc = scene( options ); } );
        else sc = scene( options );
    }

    return () => {
        dead = true;
        sc?.kill();
        tl.revert();
        placed.undo();
    };
}

const registry = new Map();

export function init( root = document ) {
    if ( window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ) return;

    eachSafely( queryScoped( root, '[data-weeline-draw]' ), 'svg draw', ( el ) => {
        if ( registry.has( el ) || inTimeline( el ) ) return;

        const cfg = parseModuleAttr( el.getAttribute( 'data-weeline-draw' ) );
        const config = parseDraw( cfg );
        registry.set( el, cfg.media ? whenMedia( String( cfg.media ), () => build( el, config ) ) : build( el, config ) );
    } );
}

export function destroy( root = document ) {
    registry.forEach( ( teardown, el ) => {
        if ( root !== document && root !== el && ! root.contains?.( el ) ) return;

        teardown();
        registry.delete( el );
    } );
}
