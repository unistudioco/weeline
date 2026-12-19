/**
 * Weeline — Scroll Effects (Scroll tab → Scroll Effects).
 *
 *   data-weeline-scroll="y: up 4 0 100; fade: in 4 20 80; relative: page;"
 *
 * Each row is `row: direction speed from to`. Rows: y (up|down), x (left|right),
 * fade and blur (in|out|in-out|out-in), rot (cw|ccw), scale (up|down|up-down|
 * down-up). speed is 0-10; from 0-99 and to 1-100 are percentages of the
 * viewport height. An optional `relative: page;` measures progress over the
 * whole document instead of the element's pass through the viewport. Unknown
 * rows, directions and keys (a Pro `keyframes:` key, `media:`) are ignored here.
 *
 * One element, ONE kit scene: a single paused timeline holds every row and the
 * scene scrubs it (`scrub` below) as the page scrolls. Nothing of ours runs per
 * frame. The scene seeks its first frame when it is created, so an element
 * starts at the pose its scroll position says (no flash, and a page opened
 * already scrolled is right at once).
 *
 * Progress p and the range
 * ------------------------
 * Viewport mode: p runs 0 -> 1 over the element's whole pass, from its top
 * entering at the viewport's bottom (0) to its bottom leaving at the top (1).
 * A row's `from`/`to` are positions in the viewport as a % of its height: the
 * row starts when the element's top reaches the line `100 - from` % down the
 * viewport (0 = the bottom edge) and ends when the element's bottom reaches the
 * line `100 - to` % down (100 = the top edge). 0..100 is the whole pass.
 * Before its range a row holds its first pose, after it its last. Page mode:
 * p is the document's scroll fraction and from/to are fractions of it.
 * The viewport height is read on every refresh, never once.
 *
 * Shapes: valueAt( row, dir, speed, q, vh ) is the ONE source of every value,
 * for the runtime and the tests; q is the row's own progress 0..1 and every
 * shape is piecewise linear with its break at q = 0.5 (rest), so the timeline
 * is built from valueAt() at q = 0, 0.5 and 1.
 *
 *   y, x     total travel T = speed x PX_PER_STEP px (not relative to the
 *            viewport), centred on rest (q = 0.5 is where layout puts the
 *            element). up/left: the element drifts up/left faster than the
 *            page: +T/2 -> -T/2. down/right: -T/2 -> +T/2.
 *   rot      D = speed x DEG_PER_STEP degrees in total, centred. cw: -D/2 -> +D/2.
 *   scale    a = speed x SCALE_PER_STEP.
 *            up      1 - a/2 -> 1 + a/2 (grows through the pass, 1 at rest)
 *            down    1 + a/2 -> 1 - a/2
 *            up-down 1 - a -> 1 -> 1 - a  (grows to rest, then shrinks: like fade in-out)
 *            down-up 1 + a -> 1 -> 1 + a
 *            (the value swings by a in every shape)
 *   fade     level = speed (0-10), d = level x FADE_PER_LEVEL, opacity:
 *            in      1 - d -> 1        out     1 -> 1 - d
 *            in-out  1 - d -> 1 -> 1 - d (fully visible at rest)
 *            out-in  1 -> 1 - d -> 1     (dips in the middle; it cannot also rest at 1)
 *   blur     b = speed x BLUR_PX_PER_LEVEL px, the same four shapes with
 *            in = b -> 0 (comes into focus), out = 0 -> b,
 *            in-out b -> 0 -> b (sharp at rest), out-in 0 -> b -> 0.
 *
 * Transforms go through the kit (translateX/Y, rotate, scale on the element's
 * one transform), opacity and filter are their own properties.
 *
 * The strengths match Elementor Pro 4.2.0's Scrolling Effects, per speed step
 * over the element's whole pass through the viewport (D-47): 100 px of travel,
 * 100 deg of rotation, 0.1 of scale, 0.1 of opacity per fade level and 1 px
 * per blur level. Two differences remain on purpose: a row's own Range
 * Start/End runs the full strength inside that range (Elementor Pro clamps the
 * pass, so a narrower range moves less), and Blur's level stops at 10
 * (Elementor Pro allows 15).
 *
 * Since the range picker a row may also say which point of the element each
 * end measures: `row: dir speed from to sp ep` (sp and ep % down the element;
 * left out, its top and its bottom, so an older attribute reads the same).
 * More keys after the rows:
 *
 *   ease-<row>: <easing>;   the row's easing (a name, cubic-bezier( … ) or
 *                           linear( … )); linear when left out
 *   amt-<row>: <number>;    the row's whole swing in its own unit instead of
 *                           speed × the step below (Weeline Pro's exact values:
 *                           px for y / x, degrees for rot / skew, a factor for
 *                           scale, opacity for fade, px for blur)
 *   smooth: 0-10;           the scrub's smoothing, 0.2 s a step (2 when left
 *                           out, 0.4 s; 0 follows the scroll exactly)
 *   origin: top-left;       the transform origin (ORIGINS)
 *
 * Skew leans the element: D = speed x DEG_PER_SKEW degrees in total, centred.
 *
 * Rows of an extension (Weeline Pro) come from `weeline.scrollEffects.extend()`
 * (api.js; the registry is engine/scroll-rows.js): each says its directions, its step and its
 * shape, and either a transform it drives or a CSS filter function. Filter
 * rows (Blur among them) each drive a custom property, `--weeline-sfx-<row>`,
 * and the element's `filter` reads them all, so two filters never overwrite
 * each other.
 *
 * Frontend and Preview only (the editor canvas runs it only under Live
 * Preview, D-45, decided where the engine registers it). Off for visitors who
 * prefer less motion: nothing is created and no style is written.
 *
 * Loaded only on a page that has `data-weeline-scroll` (engine/index.js imports it
 * when the first one turns up), so other pages never download it.
 */
import { timeline, scene, whenMedia, clamp, ease as kitEase } from '../kit/index.js';
import { LEAN_BASE, leanProp } from './lean.js';
import { parseModuleAttr } from './dsl.js';
import { killTransition, eachSafely } from './dom.js';
import { extraRows } from './scroll-rows.js';

// ── constants (one block: the strength of every row) ────────────────────────
export const PX_PER_STEP = 100;   // px of travel in total per speed step (x and y)
export const DEG_PER_STEP = 100;  // degrees of rotation in total per speed step
export const SCALE_PER_STEP = 0.1; // scale swing per speed step, the same in every shape
export const BLUR_PX_PER_LEVEL = 1; // blur px per level
export const FADE_PER_LEVEL = 0.1;  // opacity lost per level
export const DEG_PER_SKEW = 5;      // degrees of skew in total per speed step
const SMOOTH_STEP = 0.2; // smoothing seconds per step of `smooth`
const DEFAULT_SMOOTH = 2; // 0.4 s, what every row had before the setting

/** `origin:` keys and the transform origin each sets. */
export const ORIGINS = {
    'top-left': 'left top',
    top: 'center top',
    'top-right': 'right top',
    left: 'left center',
    right: 'right center',
    'bottom-left': 'left bottom',
    bottom: 'center bottom',
    'bottom-right': 'right bottom',
};

/** Row -> its allowed directions (the first is the default). */
const ROWS = {
    y: [ 'up', 'down' ],
    x: [ 'left', 'right' ],
    fade: [ 'in', 'out', 'in-out', 'out-in' ],
    blur: [ 'in', 'out', 'in-out', 'out-in' ],
    rot: [ 'cw', 'ccw' ],
    scale: [ 'up', 'down', 'up-down', 'down-up' ],
    skew: [ 'left', 'right' ],
};

/** The property each row drives, and how a value is written. Blur is a filter row (below). */
const PROP = {
    y: [ 'translateY', ( v ) => `${ v }px` ],
    x: [ 'translateX', ( v ) => `${ v }px` ],
    rot: [ 'rotate', ( v ) => `${ v }deg` ],
    scale: [ 'scale', ( v ) => v ],
    fade: [ 'opacity', ( v ) => v ],
    skew: [ 'skewX', ( v ) => `${ v }deg` ],
};

/** Filter rows: the CSS filter function each drives, and its unit. */
const FILTERS = {
    blur: [ 'blur', 'px' ],
};

const dirsOf = ( row ) => ROWS[ row ] || extraRows.get( row )?.dirs || null;
const cssVar = ( row ) => `--weeline-sfx-${ row }`;

/**
 * Read the rows of a parsed `data-weeline-scroll` attribute.
 *
 * @param {Object} cfg parseModuleAttr() of the attribute.
 * @return {Array<{ row: string, dir: string, speed: number, from: number, to: number, sp: number, ep: number, ease: string, amount: ?number }>}
 */
export function parseRows( cfg ) {
    const rows = [];
    [ ...Object.keys( ROWS ), ...extraRows.keys() ].forEach( ( row ) => {
        const value = cfg?.[ row ];
        if ( 'string' !== typeof value ) return;
        const [ dir, speed, from, to, sp, ep ] = value.trim().split( /\s+/ );
        if ( ! dirsOf( row ).includes( dir ) ) return;
        const num = ( n, min, max, fallback ) => ( Number.isFinite( parseFloat( n ) ) ? clamp( parseFloat( n ), min, max ) : fallback );
        // Points given: any range (the points keep its start before its end, rangeInP());
        // the older form keeps its start below its end, as it always did.
        const points = undefined !== sp && undefined !== ep;
        const start = num( from, 0, points ? 100 : 99, 0 );
        const amount = parseFloat( cfg[ `amt-${ row }` ] );
        rows.push( {
            row,
            dir,
            speed: num( speed, 0, 10, 4 ),
            from: start,
            to: points ? num( to, 0, 100, 100 ) : Math.max( num( to, 1, 100, 100 ), Math.min( 100, start + 1 ) ),
            sp: points ? num( sp, 0, 100, 0 ) : 0,
            ep: points ? num( ep, 0, 100, 100 ) : 100,
            ease: 'string' === typeof cfg[ `ease-${ row }` ] ? cfg[ `ease-${ row }` ].trim() : '',
            amount: Number.isFinite( amount ) ? amount : null,
        } );
    } );
    return rows;
}

/**
 * The value of a row at its own progress q (0..1): px for y and x, degrees
 * for rot and skew, a factor for scale, opacity for fade, px for blur; an
 * extension's row in its own unit.
 *
 * @param {string}  row    y | x | rot | scale | fade | blur | skew, or an extension's
 * @param {string}  dir    One of the row's directions.
 * @param {number}  speed  0-10 (the level for fade and blur).
 * @param {number}  q      0..1
 * @param {number}  vh     Viewport height in px (no row's value depends on it now; kept for the signature).
 * @param {?number} amount The whole swing in the row's unit, instead of speed × its step (`amt-`).
 * @return {number}
 */
export function valueAt( row, dir, speed, q, vh, amount = null ) {
    const t = clamp( q, 0, 1 );
    // -1 at q = 0, 0 at rest (q = 0.5), +1 at q = 1.
    const c = ( t - 0.5 ) * 2;
    // 1 at the ends, 0 at rest.
    const ends = Math.abs( c );
    const swing = ( step ) => ( null === amount || ! Number.isFinite( amount ) ? speed * step : amount );
    switch ( row ) {
        case 'y':
            return ( 'up' === dir ? -1 : 1 ) * c * swing( PX_PER_STEP ) / 2;
        case 'x':
            return ( 'left' === dir ? -1 : 1 ) * c * swing( PX_PER_STEP ) / 2;
        case 'rot':
            return ( 'cw' === dir ? 1 : -1 ) * c * swing( DEG_PER_STEP ) / 2;
        case 'skew':
            return ( 'left' === dir ? 1 : -1 ) * c * swing( DEG_PER_SKEW ) / 2;
        case 'scale': {
            const a = swing( SCALE_PER_STEP );
            if ( 'up' === dir ) return 1 + c * a / 2;
            if ( 'down' === dir ) return 1 - c * a / 2;
            return 'up-down' === dir ? 1 - ends * a : 1 + ends * a;
        }
        case 'fade': {
            const d = clamp( swing( FADE_PER_LEVEL ), 0, 1 );
            if ( 'in' === dir ) return 1 - d * ( 1 - t );
            if ( 'out' === dir ) return 1 - d * t;
            // in-out: full at rest, dim at both ends; out-in: full at both ends, dim in the middle.
            return 'in-out' === dir ? 1 - d * ends : 1 - d * ( 1 - ends );
        }
        case 'blur': {
            const b = Math.max( 0, swing( BLUR_PX_PER_LEVEL ) );
            if ( 'in' === dir ) return b * ( 1 - t );
            if ( 'out' === dir ) return b * t;
            return 'in-out' === dir ? b * ends : b * ( 1 - ends );
        }
        default: {
            const def = extraRows.get( row );
            if ( ! def ) return 0;
            const v = Number( def.value( dir, swing( def.step ), t ) );
            return Number.isFinite( v ) ? v : 0;
        }
    }
}

/**
 * One row as timeline segments across the element's progress P (0..1): hold
 * the first pose until the row's range starts, run its shape, hold the last.
 * [ { at, length, from, to } ] in P, values straight from valueAt().
 */
function segments( r, p0, p1, vh ) {
    const v = ( q ) => valueAt( r.row, r.dir, r.speed, q, vh, r.amount );
    const span = p1 - p0;
    const mid = p0 + span / 2;
    const line = ( v0, v1, a, b ) => b - a > 1e-6 && { at: a, length: b - a, from: v0, to: v1 };
    // The shape bends at rest only when the middle is off the straight line.
    const bends = Math.abs( v( 0.5 ) - ( v( 0 ) + v( 1 ) ) / 2 ) > 1e-9;
    return [
        line( v( 0 ), v( 0 ), 0, p0 ),
        ...( bends ? [ line( v( 0 ), v( 0.5 ), p0, mid ), line( v( 0.5 ), v( 1 ), mid, p1 ) ] : [ line( v( 0 ), v( 1 ), p0, p1 ) ] ),
        line( v( 1 ), v( 1 ), p1, 1 ),
    ].filter( Boolean );
}

/**
 * Where each row's range sits in the element's progress P (see the header).
 * An end is the moment the element's point `pt` (% down it) reaches the line
 * `100 - from` % down the viewport; P runs over the pass, vh + h.
 */
function rangeInP( r, page, h, vh ) {
    if ( page ) return [ r.from / 100, Math.max( r.to / 100, r.from / 100 + 0.001 ) ];
    const pass = vh + h;
    const at = ( line, pt ) => ( line / 100 * vh + pt / 100 * h ) / pass;
    const p0 = at( r.from, r.sp );
    const p1 = at( r.to, r.ep );
    return [ p0, Math.max( p1, p0 + 0.001 ) ];
}

/** How a row's value is written: [ property, ( v ) => value ]. */
function writerOf( row ) {
    if ( PROP[ row ] ) return PROP[ row ];
    if ( FILTERS[ row ] ) return [ cssVar( row ), ( v ) => `${ v }${ FILTERS[ row ][ 1 ] }` ];
    const def = extraRows.get( row );
    if ( def?.transform ) return [ def.transform, ( v ) => `${ v }${ def.unit }` ];
    return [ cssVar( row ), ( v ) => `${ v }${ def?.unit || '' }` ];
}

/** The element's `filter` reading every filter row's property, or ''. */
function filterOf( rows ) {
    return rows.map( ( r ) => {
        const fn = FILTERS[ r.row ]?.[ 0 ] || extraRows.get( r.row )?.filter;
        return fn ? `${ fn }(var(${ cssVar( r.row ) }))` : '';
    } ).filter( Boolean ).join( ' ' );
}

/** The paused timeline of every row, one duration-1 animation. */
function build( el, rows, page, h, vh ) {
    const tl = timeline( { autoplay: false, defaults: { ease: 'linear' } } );
    // A 3D turn needs depth, first in the transform: held all along the timeline.
    const depth = Math.max( 0, ...rows.map( ( r ) => extraRows.get( r.row )?.perspective || 0 ) );
    if ( depth ) tl.add( el, { perspective: [ `${ depth }px`, `${ depth }px` ], duration: 1 }, 0 );
    // Scroll Speed leaning the same way: the row hands its skew over (engine/lean.js).
    const handed = leanProp( el );
    rows.forEach( ( r ) => {
        const [ own, write ] = writerOf( r.row );
        const prop = handed && own === handed ? LEAN_BASE : own;
        const [ p0, p1 ] = rangeInP( r, page, h, vh );
        const inRange = ( s ) => s.at >= p0 - 1e-6 && s.at + s.length <= p1 + 1e-6 && s.from !== s.to;
        segments( r, p0, p1, vh ).forEach( ( s ) => {
            tl.add( el, { [ prop ]: [ write( s.from ), write( s.to ) ], duration: s.length, ease: inRange( s ) && r.ease ? kitEase( r.ease ) : 'linear' }, s.at );
        } );
    } );
    return tl;
}

/**
 * The styles an element's rows need beside the timeline: the origin, the
 * filter reading the filter rows, an extension row's own (a clip reveal's
 * clip-path). @return {Object} property => value
 */
function stylesOf( rows, cfg ) {
    const out = {};
    const origin = ORIGINS[ String( cfg.origin || '' ).trim() ];
    if ( origin ) out.transformOrigin = origin;
    const filter = filterOf( rows );
    if ( filter ) out.filter = filter;
    rows.forEach( ( r ) => {
        const def = extraRows.get( r.row );
        if ( ! def?.style ) return;
        const own = def.style( r.dir, `var(${ cssVar( r.row ) })` );
        if ( own && 'object' === typeof own ) Object.entries( own ).forEach( ( [ k, v ] ) => {
            if ( 'string' === typeof v && /^[a-zA-Z]+$/.test( k ) ) out[ k ] = v;
        } );
    } );
    return out;
}

/**
 * What the browser is told will change (`will-change`), so it draws the
 * element on a layer of its own and moves that layer: without it, Chrome
 * painted and rasterized the element again on every frame of the scroll
 * (measured: 23x the raster work on a page of moving images) and snapped it to
 * whole pixels, which reads as stepping. Only what the rows drive; a row that
 * only writes a style of its own (Pro's clip reveal) adds nothing.
 *
 * @param {Array} rows parseRows().
 * @return {string} '' when nothing.
 */
export function willChangeOf( rows ) {
    const out = new Set();
    rows.forEach( ( r ) => {
        const def = extraRows.get( r.row );
        if ( 'fade' === r.row ) out.add( 'opacity' );
        else if ( FILTERS[ r.row ] || def?.filter ) out.add( 'filter' );
        else if ( PROP[ r.row ] || def?.transform ) out.add( 'transform' );
    } );
    return [ ...out ].join( ', ' );
}

/** Write styles; the function returned puts the element's own back. */
function setStyles( el, styles ) {
    const before = {};
    Object.keys( styles ).forEach( ( k ) => {
        before[ k ] = el.style[ k ];
        el.style[ k ] = styles[ k ];
    } );
    return () => Object.keys( before ).forEach( ( k ) => {
        el.style[ k ] = before[ k ];
    } );
}

/** The scrub: `smooth` 0-10, 0.2 s a step; 0 follows the scroll exactly. */
function scrubOf( cfg ) {
    const n = parseFloat( cfg.smooth );
    const steps = Number.isFinite( n ) ? clamp( n, 0, 10 ) : DEFAULT_SMOOTH;
    return steps > 0 ? steps * SMOOTH_STEP : true;
}

const registry = new Map();
// Elements the editor holds at a pose (preview()): no scene starts on them.
const posed = new Map();

export function init( root = document ) {
    if ( window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ) return;

    const nodes = Array.from( root.querySelectorAll( '[data-weeline-scroll]' ) );
    if ( root !== document && root.matches?.( '[data-weeline-scroll]' ) ) nodes.unshift( root );

    eachSafely( nodes, 'scroll effects', ( el ) => {
        if ( registry.has( el ) || posed.has( el ) ) return;

        const cfg = parseModuleAttr( el.getAttribute( 'data-weeline-scroll' ) );
        const rows = parseRows( cfg );
        if ( ! rows.length ) return;
        const page = 'page' === cfg.relative;

        const make = () => {
            // Elementor gives containers `transition: transform .4s`; left on, the
            // browser eases every transform the scrub writes, so a page opened
            // inside a range showed opacity at its pose but x/y/rotate/scale
            // gliding in from rest. The scrub does its own smoothing.
            const transition = el.style.transition;
            killTransition( el );
            const styles = stylesOf( rows, cfg );
            const hint = willChangeOf( rows );
            if ( hint ) styles.willChange = hint;
            const unstyle = setStyles( el, styles );
            let size = `${ el.offsetHeight }|${ window.innerHeight }`;
            let tl = build( el, rows, page, el.offsetHeight, window.innerHeight );
            const sc = scene( {
                trigger: el,
                start: page ? 0 : 'top bottom',
                end: page ? () => Math.max( 1, document.documentElement.scrollHeight - window.innerHeight ) : 'bottom top',
                scrub: scrubOf( cfg ),
                animation: tl,
                // The viewport and the element's height set where each row sits:
                // read again whenever the page is measured again.
                onRefresh: ( s ) => {
                    const now = `${ el.offsetHeight }|${ window.innerHeight }`;
                    if ( now === size ) return;
                    size = now;
                    tl.revert();
                    tl = build( el, rows, page, el.offsetHeight, window.innerHeight );
                    tl.pause();
                    s.o.animation = tl;
                    s.seek( s.smooth.current );
                },
            } );

            return () => {
                sc.kill();
                tl.revert();
                unstyle();
                el.style.transition = transition;
            };
        };

        registry.set( el, cfg.media ? whenMedia( String( cfg.media ), make ) : make() );
    } );
}

export function destroy( root = document ) {
    registry.forEach( ( teardown, el ) => {
        if ( root !== document && root !== el && ! root.contains?.( el ) ) return;

        teardown();
        registry.delete( el );
    } );
}

/**
 * Editor only: pose an element at `progress` (0..1) of its Scroll Effects,
 * whatever the canvas's scroll, or put it back with null. The Motion panel's
 * "Preview at" and Weeline Pro's On Scroll Studio call it (api.js:
 * weeline.scrollEffects.preview). A running scene on the element stands
 * aside while it is posed (init() leaves a posed element alone) and starts
 * again after.
 *
 * @param {Element} el
 * @param {?number} progress 0..1, or null to put it back.
 * @param {string}  [attr]   The attribute to pose with (the editor works it
 *                           out from the settings: with Live Preview off the
 *                           canvas has none); the element's own when left out.
 * @param {string}  [row]    With a row: progress is that row's own range
 *                           (On Scroll Studio edits one row's range), the
 *                           others posed at the same scroll.
 */
export function preview( el, progress, attr, row ) {
    if ( ! el ) return;
    const was = posed.get( el );
    if ( was ) {
        was.undo();
        posed.delete( el );
    }
    if ( null === progress || undefined === progress ) {
        // Back to the scroll (init() reads the attribute: none, nothing runs).
        if ( was ) init( el );
        return;
    }
    if ( registry.has( el ) ) {
        registry.get( el )();
        registry.delete( el );
    }
    const cfg = parseModuleAttr( 'string' === typeof attr ? attr : el.getAttribute( 'data-weeline-scroll' ) || '' );
    const rows = parseRows( cfg );
    const transition = el.style.transition;
    killTransition( el );
    const unstyle = setStyles( el, stylesOf( rows, cfg ) );
    const page = 'page' === cfg.relative;
    const h = el.offsetHeight;
    const vh = window.innerHeight;
    const tl = build( el, rows, page, h, vh );
    let at = clamp( Number( progress ) || 0, 0, 1 );
    const own = row && rows.find( ( r ) => r.row === row );
    if ( own ) {
        const [ p0, p1 ] = rangeInP( own, page, h, vh );
        at = clamp( p0 + at * ( p1 - p0 ), 0, 1 );
    }
    tl.pause();
    tl.seek( at * tl.duration );
    posed.set( el, {
        undo: () => {
            tl.revert();
            unstyle();
            el.style.transition = transition;
        },
    } );
}
