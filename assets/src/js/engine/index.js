/**
 * Weeline's declarative engine: starts and stops every motion type.
 *
 * Reads animation intent from data attributes, so the markup stays free of
 * bespoke JS. Each type runs on the motion kit, in its own module; this file
 * keeps a list of types, starts them, tears them down, and keeps the editor
 * and carousels in step.
 *
 * Built-in types (free):
 *
 *   data-weeline-timeline          Timelines            engine/timelines.js
 *   data-weeline-sticky            Sticky               engine/sticky.js
 *   data-weeline-motion / -split   entrances            engine/entrances.js
 *   data-weeline-trigger(-anim)    hover / click        engine/interactions.js
 *   data-weeline-loop              Then Loop            engine/loop.js
 *   data-weeline-mouse             Mouse Track, 3D Tilt, Magnetic   engine/mouse.js
 *   data-weeline-velocity-skew     Velocity Skew        engine/velocity.js
 *   data-weeline-scroll            Scroll Effects       engine/scroll-effects.js
 *   data-weeline-draw              SVG Draw             engine/draw.js
 *   data-weeline-animated-text     Animated Text widget engine/animated-text.js
 *
 * Mouse, Velocity Skew, Scroll Effects, SVG Draw and Animated Text are imported only when a page has their attribute
 * (lazyType()): a separate chunk, so a page without them never downloads it.
 *
 * Extensions (Weeline Pro, other plugins) add their own types with
 * registerType() — Scroll Scenes, Scroll Keyframes, Keyframes… — exactly the
 * way the built-ins below are registered. A type nobody registered is simply
 * not started: its element is never hidden by the engine (the first-paint hold
 * is lifted after the first pass whatever happens), so with Pro switched off
 * a Pro effect becomes no animation, never missing content.
 *
 * Elementor's V4 (atomic) elements cannot carry attributes written at render
 * time; their motion arrives in the motion map instead (engine/map.js), which
 * is written onto them as the same attributes before the first pass.
 *
 * The markup's attributes are rendered afresh on every page view; only the
 * stored Elementor settings are permanent.
 */

import { queryScoped, twinOf } from './dom.js';
import { splitText } from '../kit/index.js';
import { hydrateMap } from './map.js';
import { initEntrances, destroyEntrances } from './entrances.js';
import { initSticky, destroySticky } from './sticky.js';
import { initLoops, destroyLoops } from './loop.js';
import { initTimelines, destroyTimelines, extendTimelines } from './timelines.js';
import { timelineDraw } from './timeline-draw.js';
import { initInteractions, destroyInteractions } from './interactions.js';

/**
 * The registered types, run in `order` (low first), then in the order they
 * were registered.
 *
 * @type {Array<{ name: string, order: number, init: Function, destroy: Function, scoped: boolean, copies: string[], hold: boolean }>}
 */
const types = [];

/**
 * Register a motion type.
 *
 * @param {string}   name             Unique name ('timelines', 'scroll-scenes', …).
 * @param {Object}   type
 * @param {Function} type.init        ( root ) → start every instance in root.
 * @param {Function} type.destroy     ( root ) → tear down every instance in root.
 * @param {number}   [type.order]     When it starts relative to the others (default 50).
 *                                    Timelines claim their children first (10);
 *                                    entrances follow (40); SVG Draw (45, it only
 *                                    touches the shapes' strokes, no transform
 *                                    layer: Pro's scrubbed draw registers beside
 *                                    it); Animated Text (46, its own inner spans); Scroll Effects (55),
 *                                    below Pro's scroll types (60, 70); loops (80),
 *                                    then Mouse (90) and Velocity Skew (95).
 * @param {boolean}  [type.scoped]    Also started inside a re-rendered subtree
 *                                    in the Elementor editor's canvas and in a
 *                                    carousel's copy. Default true; Sticky says
 *                                    false: a pin has no place in the canvas. On
 *                                    the page, initScoped() starts every type.
 * @param {string[]} [type.copies]    Instance properties a carousel copy keeps
 *                                    in time with its original (`_weelineEntrance`…).
 * @param {boolean}  [type.hold]      Its init() may return a promise (a lazy
 *                                    type's import): the first-paint hold is kept
 *                                    until it settles, so what it hides is posed
 *                                    before it shows (SVG Draw). The page's 1.5 s
 *                                    failsafe still lifts the hold.
 */
export function registerType( name, { init, destroy, order = 50, scoped = true, copies = [], hold = false } = {} ) {
    if ( ! name || 'function' !== typeof init || 'function' !== typeof destroy ) return;
    const existing = types.findIndex( ( t ) => t.name === name );
    const type = { name, order, init, destroy, scoped, copies, hold };
    if ( existing >= 0 ) types.splice( existing, 1, type );
    else types.push( type );
    types.sort( ( a, b ) => a.order - b.order );
}

/** The names of the registered types, in the order they run. */
export const typeNames = () => types.map( ( t ) => t.name );

registerType( 'timelines', { init: initTimelines, destroy: destroyTimelines, order: 10 } );
// SVG Draw inside a Timeline plays on the Timeline's clock (D-54): a free
// Timeline extension, through the seam Weeline Pro uses.
extendTimelines( timelineDraw );
registerType( 'sticky', { init: initSticky, destroy: destroySticky, order: 20, scoped: false } );
registerType( 'entrances', { init: initEntrances, destroy: destroyEntrances, order: 40, copies: [ '_weelineEntrance' ] } );
registerType( 'interactions', { init: initInteractions, destroy: destroyInteractions, order: 50 } );
registerType( 'loops', { init: initLoops, destroy: destroyLoops, order: 80, copies: [ '_weelineLoop' ] } );

/**
 * A type whose module is imported the first time `root` holds its selector.
 *
 * The earlier engine loaded these runtimes the same way, after every other
 * motion had started. A root torn down before the import arrives is left
 * alone when it does, so an editor re-render never starts a stale node.
 *
 * @param {string}   selector What the module acts on.
 * @param {Function} load     () → import( … ), a module with init( root ) / destroy( root ).
 * @return {{ init: Function, destroy: Function }} init() returns a promise while the module loads.
 */
function lazyType( selector, load ) {
    let module = null;
    let loading = null;
    const waiting = new Set();

    return {
        init( root ) {
            if ( ! queryScoped( root, selector ).length ) return undefined;
            if ( module ) {
                module.init( root );
                return undefined;
            }

            const wait = { root };
            waiting.add( wait );
            loading ??= load().then( ( m ) => ( module = m ) );
            // The promise settles once the module has started (or failed), for `hold` types.
            return loading.then( ( m ) => {
                if ( ! waiting.delete( wait ) ) return;
                try {
                    m.init( root );
                } catch ( error ) {
                    // eslint-disable-next-line no-console
                    console.error( `Weeline: the runtime for ${ selector } failed`, error );
                }
            }, ( error ) => {
                waiting.delete( wait );
                loading = null; // a failed fetch may be retried by the next init
                // eslint-disable-next-line no-console
                console.error( `Weeline: could not load the runtime for ${ selector }`, error );
            } );
        },
        destroy( root ) {
            waiting.forEach( ( wait ) => {
                if ( root === document || root === wait.root || root.contains?.( wait.root ) ) waiting.delete( wait );
            } );
            module?.destroy( root );
        },
    };
}

// Mouse previews in the editor canvas, as before; Velocity Skew is frontend and
// Preview only, like Sticky.
registerType( 'mouse', { ...lazyType( '[data-weeline-mouse]', () => import( './mouse.js' ) ), order: 90 } );
registerType( 'velocity', { ...lazyType( '[data-weeline-velocity-skew]', () => import( './velocity.js' ) ), order: 95, scoped: false } );
// Scroll Effects: scoped by default for now; the canvas gate (Live Preview, D-45) is added with the panel work.
// SVG Draw: strokes are held off the path until the first pass, so the hold waits for this chunk.
registerType( 'draw', { ...lazyType( '[data-weeline-draw]', () => import( './draw.js' ) ), order: 45, hold: true } );
// Animated Text: acts only on the spans inside its own widget (never a transform
// layer of the widget element), so it sits beside SVG Draw, after the entrances
// (40) have posed the wrapper and before interactions (50). The widget prints its
// finished text, so the parts it animates are held (Site\SiteMotion, D-63) until
// the chunk has run init() and posed them.
registerType( 'animated-text', { ...lazyType( '[data-weeline-animated-text]', () => import( './animated-text.js' ) ), order: 46, hold: true } );
// `hold`: the first-paint hold waits for its chunk, which poses the element where the scroll is (Q-068).
registerType( 'scroll-effects', { ...lazyType( '[data-weeline-scroll]', () => import( './scroll-effects.js' ) ), order: 55, hold: true } );

// The Image widget's Reveal: its frame is held (Site\SiteMotion) until the chunk has posed it.
registerType( 'image', { ...lazyType( '[data-weeline-image]', () => import( './image.js' ) ), order: 47, hold: true } );
// Image Parallax: writes the CSS properties `scale` and `translate`, never a
// transform, so it adds to the layers above it (engine/parallax.js).
registerType( 'parallax', { ...lazyType( '[data-weeline-parallax]', () => import( './parallax.js' ) ), order: 56 } );

/** Run one type, so one broken type never stops the others. */
function run( type, fn, root ) {
    try {
        return fn( root );
    } catch ( error ) {
        // eslint-disable-next-line no-console
        console.error( `Weeline: the "${ type.name }" motion failed`, error );
    }
}

/**
 * Give the page back to the browser for a moment (input, a paint of what is
 * not held), then carry on: `scheduler.yield()` where there is one, so the
 * rest of the pass keeps its place in line; a new task otherwise.
 *
 * @return {Promise<void>}
 */
const yieldToPage = () => ( window.scheduler?.yield ? window.scheduler.yield() : new Promise( ( resolve ) => setTimeout( resolve, 0 ) ) );

/**
 * The browser's word splitter, made once before the first split. Anime makes
 * it the first time any text is split, and making it costs as much as all the
 * splitting after it (measured: 84 ms at a 4x slower phone CPU, inside a
 * 197 ms Timelines start). Made here, it is a task of its own.
 */
function warmSplitter() {
    if ( ! document.querySelector( '[data-weeline-split]' ) ) return;
    try {
        const probe = document.createElement( 'span' );
        probe.textContent = 'a b';
        splitText( probe, { type: 'words' } ).release();
    } catch ( e ) {}
}

/**
 * Start every motion on the page.
 *
 * Entrances have been hidden since the first paint (`weeline-motion-hold`, printed
 * by Site\SiteMotion); each now stands in its starting pose, so the hold is
 * lifted — whatever else failed. Only a `hold` type that is still loading its
 * module (SVG Draw) makes it wait until that has started.
 *
 * `{ chunked: true }` (the page's own start, frontend.js): the same pass, with
 * the page given back to the browser between the types, so it is never one
 * long task (measured on a phone-speed CPU: one 300 ms task, which held every
 * tap and scroll). The hold stays on until the last type has run, so nothing
 * shows in its final pose meanwhile. Returns a promise that settles when the
 * pass is done. Without it (the public `weeline.engine.init()`), the pass is
 * done when this returns, as it always was.
 *
 * @param {{ chunked?: boolean }} [options]
 * @return {Promise<void>|undefined}
 */
export function initMotionEngine( { chunked = false } = {} ) {
    // data-weeline-started: a hold script that runs late (delayed by an optimisation
    // plugin) must not hide the page again (Site\SiteMotion::hold_script()).
    // It is also what keeps a Hidden Until Triggered element hidden once the
    // hold is off (Site\SiteMotion::critical_css()), so it is set in the same
    // synchronous step as the class comes off: no frame shows the element
    // between the two.
    const lift = () => {
        document.documentElement.classList.remove( 'weeline-motion-hold' );
        document.documentElement.setAttribute( 'data-weeline-started', '' );
    };
    const pending = [];
    const settle = () => {
        // A `hold` type still loading keeps the hold a moment longer (see registerType).
        if ( pending.length ) Promise.allSettled( pending ).then( lift );
        else lift();
    };
    const start = ( type ) => {
        const result = run( type, type.init, document );
        if ( type.hold && result && 'function' === typeof result.then ) pending.push( result );
    };
    if ( chunked ) {
        return ( async () => {
            try {
                hydrateMap();
                warmSplitter();
                for ( const type of [ ...types ] ) {
                    await yieldToPage();
                    start( type );
                }
            } finally {
                settle();
            }
        } )();
    }
    try {
        hydrateMap();
        types.forEach( start );
    } finally {
        settle();
    }
    return undefined;
}

/**
 * Start the motion inside a subtree (an element Elementor re-rendered, or one
 * an extension rebuilt after destroyMotionEngineScoped()).
 *
 * The twin of destroyMotionEngineScoped(): on the page it starts every type
 * the destroy stopped, so a rebuild leaves nothing off. In the editor canvas
 * types registered with `scoped: false` (Sticky) are left out: a pin has no
 * business running there, and the canvas never started one.
 *
 * @param {Element} root
 */
export function initMotionEngineScoped( root ) {
    if ( ! root ) return;
    const canvas = inEditorCanvas();
    types.forEach( ( type ) => ( type.scoped || ! canvas ) && run( type, type.init, root ) );
}

/**
 * Whether this document is the Elementor editor's canvas, where a type
 * registered with `scoped: false` (Sticky) never runs. The iframe's id is in
 * the markup from the start; `elementor-editor-active` comes later.
 */
function inEditorCanvas() {
    try {
        return window.frameElement?.id === 'elementor-preview-iframe'
            || !! document.body?.classList.contains( 'elementor-editor-active' );
    } catch ( e ) {
        return false;
    }
}

/**
 * Tear down every motion inside a subtree, so a re-init never stacks. Each
 * type puts its elements back as they were.
 *
 * @param {Element} root
 */
export function destroyMotionEngineScoped( root ) {
    if ( ! root ) return;
    // Same order as the start, as before: a Timeline lets go of its children
    // before their own types look at them.
    types.forEach( ( type ) => run( type, type.destroy, root ) );
}

/**
 * Start the motion in a carousel's copy of a slide, matched to the slide it
 * was cloned from (a carousel calls this whenever it makes its copies).
 *
 * The copy is the same card to the visitor, so it stands where its original
 * stands: an entrance the original has played is played in the copy too, one
 * still waiting for the scroll waits with it, one under way carries on from
 * the same moment. A loop keeps the same time.
 *
 * The carousel clones the slide as it stands, so text the original has split
 * arrives split; it is put back first, or splitting it again would split the
 * pieces.
 *
 * @param {Element} copy     The copy.
 * @param {Element} original The slide it was cloned from.
 */
export function initMotionEngineCopy( copy, original ) {
    if ( ! copy || ! original ) return;

    queryScoped( copy, '[data-weeline-split]' ).forEach( ( el ) => {
        twinOf( el, copy, original )?._weelineSplit?.unsplitCopy( el );
    } );

    // A copy starts what a re-rendered subtree starts in the canvas: no pin
    // (Sticky) in a carousel's copy.
    types.forEach( ( type ) => type.scoped && run( type, type.init, copy ) );

    const keys = [ ...new Set( types.flatMap( ( t ) => t.copies ) ) ];
    queryScoped( copy, '[data-weeline-motion], [data-weeline-split], [data-weeline-loop]' ).forEach( ( el ) => {
        const twin = twinOf( el, copy, original );
        if ( ! twin ) return;

        // Players and loops keep time with currentTime / seek().
        keys.forEach( ( key ) => {
            if ( el[ key ] && twin[ key ] ) el[ key ].seek( twin[ key ].currentTime );
        } );
    } );
}
