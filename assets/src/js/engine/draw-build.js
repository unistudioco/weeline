/**
 * SVG Draw's tweens on a kit timeline: what engine/draw.js plays on an
 * element's own clock, and what engine/timeline-draw.js lays out on a
 * Timeline's (D-54). One builder, so a Draw plays the same wherever it runs.
 *
 * Part of the main engine bundle (a Timeline is laid out in the engine's
 * first pass, before any lazy chunk could arrive); engine/draw.js, the
 * standalone runtime, stays a chunk of its own and imports this.
 *
 * The rules (`data-weeline-draw`, the timing, what is owned, the fill fade) are
 * written up at the top of engine/draw.js.
 */
import { drawable, drawSegment, hasStroke, clamp } from '../kit/index.js';
import { queryAll } from './dom.js';

/** Seconds the fill takes to fade in (or out), after (before) the stroke. */
export const FILL_FADE = 0.5;

export const SHAPES = 'path, line, circle, rect, polyline, polygon, ellipse';
/** Shapes in these are definitions, never artwork. */
const NOT_ARTWORK = 'defs, clipPath, mask, marker, pattern';
const DIRS = [ 'in', 'out', 'in-out' ];
const REPEATS = [ 'off', 'loop', 'alternate' ];

/**
 * Read a parsed `data-weeline-draw` attribute: every value inside the range the
 * controls offer (Elementor\Draw), unknown or missing ones at their default.
 *
 * @param {Object} cfg parseModuleAttr() of the attribute.
 * @return {{ start: string, dir: string, dur: number, delay: number, ease: string, stagger: number, fill: string, once: boolean, repeat: string, hold: number, rest: number, drawn: boolean, target: string }}
 */
export function parseDraw( cfg = {} ) {
    const num = ( v, min, max, fallback ) => ( Number.isFinite( v ) ? clamp( v, min, max ) : fallback );
    const dir = DIRS.includes( cfg.dir ) ? cfg.dir : 'in';
    const repeat = REPEATS.includes( cfg.repeat ) ? cfg.repeat : 'off';
    return {
        start: 'load' === cfg.start ? 'load' : 'view',
        dir,
        dur: num( cfg.dur, 0.1, 10, 1.5 ),
        delay: num( cfg.delay, 0, 10, 0 ),
        ease: 'string' === typeof cfg.ease && cfg.ease ? cfg.ease : 'smooth',
        stagger: num( cfg.stagger, 0, 2, 0 ),
        fill: 'fade' === cfg.fill ? 'fade' : 'none',
        // Off only when written off; a missing key keeps the default (once).
        once: ! ( 0 === cfg.once || false === cfg.once ),
        // Repeat (D-111): the rounds, how long the end pose stays, the wait before the next.
        repeat,
        hold: num( cfg.hold, 0, 30, 1.5 ),
        rest: num( cfg.rest, 0, 30, 0.5 ),
        drawn: 'off' !== repeat && 'in' === dir && ( 1 === cfg.drawn || true === cfg.drawn ),
        target: undefined === cfg.target ? '' : String( cfg.target ).trim(),
    };
}

/**
 * Whether a node is a shape that can be outlined (an SVGGeometryElement). Not
 * `instanceof`: the Elementor editor builds an element's markup in its own
 * window and moves it into the canvas, so the nodes there belong to another
 * window's classes and `instanceof` is false for every one of them.
 */
const isShape = ( node ) => 1 === node?.nodeType && 'function' === typeof node.getTotalLength && 'function' === typeof node.getPointAtLength;

/**
 * The shapes a draw acts on, in document order.
 *
 * @param {Element} el
 * @param {string}  target A selector inside el, or '' for every shape.
 * @return {SVGGeometryElement[]}
 */
export function selectShapes( el, target ) {
    // A bad selector matches nothing (queryAll says so once).
    const found = queryAll( el, target || SHAPES );
    // A target may name a group: its shapes are meant.
    const shapes = new Set();
    found.forEach( ( node ) => {
        if ( isShape( node ) ) shapes.add( node );
        else if ( node.querySelectorAll ) node.querySelectorAll( SHAPES ).forEach( ( s ) => shapes.add( s ) );
    } );
    return [ ...shapes ].filter( ( s ) => isShape( s ) && ! s.closest( NOT_ARTWORK ) );
}

/**
 * How long a draw lasts, from its settings and its number of shapes: each
 * pass (in, out) is the Duration plus the stagger across the shapes, and a
 * fill fade adds FILL_FADE per pass. `runs` and `fixed` let the Timeline dock
 * turn a bar's length back into a Duration: length = runs × dur + fixed.
 *
 * @param {Object} cfg    parseDraw()'s result.
 * @param {number} shapes How many shapes are drawn.
 * @return {{ length: number, runs: number, fixed: number }}
 */
export function drawLength( cfg, shapes ) {
    const runs = ( 'out' !== cfg.dir ? 1 : 0 ) + ( 'in' !== cfg.dir ? 1 : 0 );
    const spread = shapes > 1 && cfg.stagger > 0 ? ( shapes - 1 ) * cfg.stagger : 0;
    const fixed = runs * spread + ( 'fade' === cfg.fill ? runs * FILL_FADE : 0 );
    return { length: runs * cfg.dur + fixed, runs, fixed };
}

/**
 * Add one element's draw to a kit timeline, starting at `at` seconds (the
 * caller has added any delay), and pose its shapes where the draw starts.
 *
 * @param {Object}  tl  A kit timeline.
 * @param {Element} el  The element carrying `data-weeline-draw`.
 * @param {Object}  cfg parseDraw()'s result.
 * @param {number}  at  Where the draw starts on `tl`, seconds.
 * @param {Object}  [o]
 * @param {boolean} [o.rounds] Lay out one Repeat round (cfg.repeat): the pass, Hold, the way back, Rest.
 * @return {{ start: number, end: number, passEnd: number, runs: number, fixed: number, shapes: number, undo: () => void }}
 *         Its span on `tl`, where the pass ends (the drawn pose of a Draw
 *         in), its timing (drawLength()) and how to put every shape back as
 *         it was (call after tl.revert()).
 */
export function addDraw( tl, el, cfg, at, { rounds = false } = {} ) {
    const all = selectShapes( el, cfg.target );
    const shapes = all.filter( hasStroke );
    if ( all.length > shapes.length ) el.setAttribute( 'data-weeline-draw-skipped', String( all.length - shapes.length ) );
    const forget = () => el.removeAttribute( 'data-weeline-draw-skipped' );
    // No shape to draw still has its timing: the Timeline dock shows the bar,
    // and the panel's note says why nothing is drawn.
    const timing = drawLength( cfg, Math.max( 1, shapes.length ) );
    const span = { start: at, end: at + timing.length, runs: timing.runs, fixed: timing.fixed, shapes: shapes.length };
    if ( ! shapes.length ) return { ...span, undo: forget };

    const fade = 'fade' === cfg.fill;
    const drawIn = 'out' !== cfg.dir;
    const drawOut = 'in' !== cfg.dir;
    // The fill each shape rests at, and what its inline style held, before anything is written.
    // The hold makes a fade fill transparent (Site\SiteMotion), so it is read with the hold off:
    // synchronously, with no paint in between, the shapes never show.
    const root = document.documentElement;
    const held = root.classList.contains( 'weeline-motion-hold' );
    if ( held ) root.classList.remove( 'weeline-motion-hold' );
    const rest = new Map( shapes.map( ( s ) => [ s, parseFloat( window.getComputedStyle( s ).fillOpacity ) ] ) );
    if ( held ) root.classList.add( 'weeline-motion-hold' );
    const inline = new Map( shapes.map( ( s ) => [ s, s.style.getPropertyValue( 'fill-opacity' ) ] ) );
    const level = ( s ) => ( Number.isFinite( rest.get( s ) ) ? rest.get( s ) : 1 );

    const handle = drawable( shapes, drawIn ? [ 0, 0 ] : [ 0, 1 ] );

    // The pass, as steps: a stroke from one dash to another, or a fill fade.
    const steps = [];
    if ( drawIn ) {
        steps.push( { stroke: [ [ 0, 0 ], [ 0, 1 ] ] } );
        if ( fade ) steps.push( { fill: [ () => 0, level ] } );
    }
    if ( drawOut ) {
        if ( fade ) steps.push( { fill: [ level, () => 0 ] } );
        steps.push( { stroke: [ [ 0, 1 ], [ 1, 1 ] ] } );
    }
    // A step the other way: what the pass undoes, in reverse order.
    const back = ( step ) => ( step.stroke ? { stroke: [ step.stroke[ 1 ], step.stroke[ 0 ] ] } : { fill: [ step.fill[ 1 ], step.fill[ 0 ] ] } );

    let t = at;
    // `instant`: no time and no stagger, a jump to the step's end (Loop's reset).
    const play = ( step, instant = false ) => {
        const duration = instant ? 0.001 : null;
        if ( step.fill ) {
            const [ from, to ] = step.fill;
            shapes.forEach( ( s ) => tl.add( s, { fillOpacity: [ from( s ), to( s ) ], duration: duration ?? FILL_FADE, ease: 'linear' }, t ) );
            t += duration ?? FILL_FADE;
        } else {
            const [ from, to ] = step.stroke;
            t += drawSegment( tl, handle, { from, to, at: t, duration: duration ?? cfg.dur, ease: instant ? 'linear' : cfg.ease, stagger: instant ? 0 : cfg.stagger } );
        }
    };
    steps.forEach( ( step ) => play( step ) );
    const passEnd = t;

    // Repeat (D-111), one round on `tl`, which the caller loops: the pass,
    // the Hold (its end pose stays), then back to the start pose (Alternate:
    // the pass backwards; Loop: at once), then the Rest. A call marks each
    // wait, so the round lasts through it.
    if ( rounds && 'off' !== cfg.repeat ) {
        t += cfg.hold;
        tl.call( () => {}, t );
        const undo = steps.slice().reverse().map( back );
        undo.forEach( ( step ) => play( step, 'loop' === cfg.repeat ) );
        t += cfg.rest;
        tl.call( () => {}, t );
    }

    // The real start pose, written now: the hold lets go right after this.
    if ( fade && drawIn ) shapes.forEach( ( s ) => s.style.setProperty( 'fill-opacity', '0' ) );

    return {
        ...span,
        end: t,
        passEnd,
        undo() {
            handle.restore();
            shapes.forEach( ( s ) => {
                if ( inline.get( s ) ) s.style.setProperty( 'fill-opacity', inline.get( s ) );
                else s.style.removeProperty( 'fill-opacity' );
                if ( ! s.getAttribute( 'style' ) ) s.removeAttribute( 'style' );
            } );
            forget();
        },
    };
}
