/**
 * Motion kit setup: the engine, Weeline's defaults, reduced motion, and the
 * small set of tween functions every module uses.
 *
 * The kit is the ONLY place in Weeline that imports Anime.js (see
 * engineer plan §4.3). Modules import from
 * kit/index.js, never from 'animejs'.
 */
import { animate, createTimeline, engine, stagger as animeStagger, utils } from 'animejs';
import { ease, DEFAULT_EASE } from './ease.js';
import { startClock } from './clock.js';

// Seconds everywhere, like every duration Weeline stores. The unit is set
// before the defaults: switching it rescales the current default duration.
engine.timeUnit = 's';

/** Weeline's own defaults (the earlier engine's defaults: power3.out, 0.4s). */
export const DEFAULTS = Object.freeze( { duration: 0.4, ease: DEFAULT_EASE } );
engine.defaults.duration = DEFAULTS.duration;
engine.defaults.ease = DEFAULTS.ease;
// Overlapping animations on the same property both run, the later one
// writing last (what Weeline's code was built around). Pass `composition:
// 'replace'` where a new animation should cancel the old one.
engine.defaults.composition = 'none';

// prefers-reduced-motion: animations still finish (no half-states), but
// imperceptibly fast. Live, so changing the OS setting applies at once.
const reduced = window.matchMedia( '(prefers-reduced-motion: reduce)' );
const applyReduced = () => { engine.speed = reduced.matches ? 100 : 1; };
applyReduced();
reduced.addEventListener( 'change', applyReduced );

/** Whether the visitor asked for reduced motion. */
export const prefersReducedMotion = () => reduced.matches;

/**
 * Keep one animation at its own speed while reduced motion runs the rest
 * imperceptibly fast: a Timeline set to "Fade only" or "Play as designed".
 * Follows the OS setting live.
 *
 * @param {Object} anim An animation or timeline.
 * @return {() => void} Stop following (the animation keeps its last speed).
 */
export function atOwnSpeed( anim ) {
    const sync = () => { anim.speed = reduced.matches ? 1 / engine.speed : 1; };
    sync();
    reduced.addEventListener( 'change', sync );
    return () => reduced.removeEventListener( 'change', sync );
}

/** Normalise the params Weeline passes: resolve the ease, nothing else. */
function params( p = {} ) {
    return p.ease === undefined ? p : { ...p, ease: ease( p.ease ) };
}

// Params that write the transform (the kit's names, after engine/props RENAME).
const MOVES = new Set( [ 'x', 'y', 'z', 'translateX', 'translateY', 'translateZ', 'scale', 'scaleX', 'scaleY', 'scaleZ', 'rotate', 'rotateX', 'rotateY', 'skewX', 'skewY' ] );

/**
 * Off the pixel grid, in degrees. While Chrome draws an element whose transform
 * is only a move or a scale, it snaps the baselines of its text to whole
 * pixels: text that grows, slides or settles steps a pixel at a time and seems
 * to shiver (a Swing In also pops in its last frames, as its rotation reaches
 * 0). A turn Chrome counts as one stops that: below about 0.02° it doesn't
 * count (Skia's tolerance), and scaling down shrinks the angle it sees, so 0.05°,
 * half a pixel across a 600 px line, only while the move runs.
 *
 * Measured on frames (2026-12-14), frame-to-frame roughness of scaling text at
 * 2x: 4.4 → 0.3 (1x: 6.2 → 0.6). Not on an element Chrome draws on a layer of
 * its own (fixed, sticky, will-change: transform): there the turn made it worse
 * (4.4 → 11.6), and will-change itself only helped at 1x.
 */
export const OFF_GRID = 0.05;

/**
 * Whether Chrome draws `el` on a layer of its own (it, or an ancestor, is
 * fixed or sticky or set to will-change a transform): there the turn makes
 * text shiver more, not less.
 *
 * @param {Element} el
 * @return {boolean}
 */
function onOwnLayer( el ) {
    for ( let n = el; n && n.nodeType === 1; n = n.parentElement ) {
        const cs = getComputedStyle( n );
        if ( 'fixed' === cs.position || 'sticky' === cs.position || /transform/.test( cs.willChange ) ) return true;
    }
    return false;
}

/** An ease for a value that is on from the first moment of a move and off at its start. */
const started = ( progress ) => ( progress > 0 ? 1 : 0 );

/**
 * Add the off-grid turn to params that move elements, square again when the
 * move completes (at rest a turned image or hairline would stay a touch soft)
 * and at its very start: a hover played back rests there, and Anime tells no
 * step of a timeline that it has come back to it (Q-164).
 * Not for plain objects, a raw `transform` string, params that turn on the Z
 * axis themselves, or elements on a layer of their own.
 *
 * @param {*}      targets
 * @param {Object} p
 * @return {Object}
 */
function offGrid( targets, p ) {
    if ( ! p || 'object' !== typeof p || 'rotateZ' in p || 'transform' in p || ! Object.keys( p ).some( ( k ) => MOVES.has( k ) ) ) return p;
    const list = utils.$( targets );
    if ( ! list.length || ! list.every( ( el ) => el instanceof Element ) ) return p;
    // Pieces of one text share their ancestors: the first one answers for all.
    if ( onOwnLayer( list[ 0 ] ) ) return p;
    const turn = `${ OFF_GRID }deg`;
    const own = p.onComplete;
    return {
        ...p,
        rotateZ: { from: '0deg', to: turn, ease: started },
        onComplete: ( anim ) => {
            utils.set( list, { rotateZ: 0 } );
            if ( own ) own( anim );
        },
    };
}

/**
 * Animate `targets` to `props`.
 *
 * @param {*}      targets Elements, a selector, or a plain object.
 * @param {Object} props   Anime params (duration and delay in seconds).
 * @return {Object} The animation (play, pause, seek, revert, then…).
 */
export function to( targets, props ) {
    startClock();
    return animate( targets, offGrid( targets, params( props ) ) );
}

/**
 * Animate `targets` from `fromProps` to `toProps` (both explicit).
 *
 * Each property becomes Anime's `[from, to]` pair; a property only in
 * `fromProps` animates back to its current value.
 */
export function fromTo( targets, fromProps, toProps = {} ) {
    const p = { ...toProps };
    Object.keys( fromProps ).forEach( ( k ) => {
        p[ k ] = k in toProps ? { from: fromProps[ k ], to: toProps[ k ] } : { from: fromProps[ k ] };
    } );
    return to( targets, p );
}

/**
 * Set values at once, no animation.
 *
 * Anime writes `duration` and `composition` into the object it is given, so it
 * gets a copy: callers reuse their pose objects (a start pose set now, then
 * animated from), and those two keys would become properties to animate.
 */
export function set( targets, props ) {
    return utils.set( targets, { ...props } );
}

/**
 * Stop animations on `targets` (optionally only those touching `property`).
 * The values stay where they are.
 */
export function kill( targets, property ) {
    return utils.remove( targets, undefined, property );
}

/**
 * A timeline. Children are added with `tl.add( targets, props, position )`;
 * positions are in seconds or Anime's relative forms ('<', '+=0.2', labels).
 */
export function timeline( props = {} ) {
    startClock();
    const p = { ...props };
    // Inside a timeline, segments on the same property follow one another: a
    // later one starts where the earlier one ended ('replace'). With the
    // standalone default ('none') a later "back to 0" would start from the
    // value at build time and never move (found porting Then Loop, G2).
    p.defaults = params( { composition: 'replace', ...( p.defaults || {} ) } );
    const tl = createTimeline( p );
    // Steps take Weeline's ease names too ('expo.inOut', 'smooth'…), as to()
    // does: handed to Anime as they were, a name it doesn't know ran linear
    // (the Media preview's swap, found in G2).
    const add = tl.add.bind( tl );
    tl.add = ( a1, a2, a3 ) => add( a1, a2 && 'object' === typeof a2 && ! Array.isArray( a2 ) ? offGrid( a1, params( a2 ) ) : a2, a3 );
    // A set step gets a copy, as set() does: Anime writes into the object.
    const setStep = tl.set.bind( tl );
    tl.set = ( targets, props, position ) => setStep( targets, props ? { ...props } : props, position );
    return tl;
}

/** Stagger helper; `ease` accepts Weeline names. */
export function stagger( value, options = {} ) {
    return animeStagger( value, options.ease === undefined ? options : { ...options, ease: ease( options.ease ) } );
}

/**
 * Pivot and 3D depth are how a motion is drawn, not part of it: animating them
 * makes a 3D flip stall and snap at the end. Take them out of each props object
 * and set them on `target` now, before the animation that uses them.
 *
 * @param {*}         target
 * @param {...Object} propsList Edited in place.
 */
export function holdDrawing( target, ...propsList ) {
    const drawing = {};
    propsList.forEach( ( p ) => [ 'transformOrigin', 'perspective' ].forEach( ( k ) => {
        if ( p && k in p ) {
            drawing[ k ] = p[ k ];
            delete p[ k ];
        }
    } ) );
    if ( Object.keys( drawing ).length ) set( target, drawing );
}

/**
 * Remove what `animation` wrote inline (and from the engine's own record of
 * the element's transform), handing the targets back to their stylesheet —
 * a clear of exactly those properties for exactly that animation's properties.
 *
 * @param {Object} animation An animation, timeline or `set()` result.
 */
export function cleanInline( animation ) {
    if ( animation ) utils.cleanInlineStyles( animation );
}

// Every transform part the engine keeps a record of, per element.
const TRANSFORM_PARTS = [ 'perspective', 'translateX', 'translateY', 'translateZ', 'rotate', 'rotateX', 'rotateY', 'rotateZ', 'scale', 'scaleX', 'scaleY', 'scaleZ', 'skewX', 'skewY' ];
// Names that mean "the transform" in what Weeline passes (the kit's and the earlier engine's).
const TRANSFORM_WORDS = new Set( [ 'transform', 'x', 'y', 'z', 'xPercent', 'yPercent', 'scale', 'scaleX', 'scaleY', 'rotate', 'rotation', 'rotationX', 'rotationY', 'rotateX', 'rotateY', 'skewX', 'skewY', 'transformPerspective', 'perspective', ...TRANSFORM_PARTS ] );
const kebab = ( name ) => name.replace( /[A-Z]/g, ( m ) => `-${ m.toLowerCase() }` );

/**
 * Stop the kit's animations on `targets` and remove the named inline styles,
 * leaving the targets as their stylesheet says (a clear of exactly those properties).
 *
 * Clearing the transform also empties the engine's own record of it: the
 * engine builds each transform it writes from that record, so wiping only the
 * inline style let a part from an interrupted move (a scale caught at 0.98)
 * come back with the next one.
 *
 * @param {*}      targets
 * @param {string} [props] Comma list ('transform,opacity,clipPath'…), or 'all'
 *                         for the whole style attribute.
 */
export function clearProps( targets, props = 'all' ) {
    const list = utils.$( targets );
    if ( ! list.length ) return;
    utils.remove( list );
    const names = 'all' === props ? null : String( props ).split( ',' ).map( ( n ) => n.trim() ).filter( Boolean );
    list.forEach( ( el ) => {
        if ( ! el?.style ) return;
        if ( ! names || names.some( ( n ) => TRANSFORM_WORDS.has( n ) ) ) {
            el.style.removeProperty( 'transform' );
            // Seed every part at rest with no inline value behind it, then
            // clean: the engine deletes each part from its record.
            const reset = utils.set( el, Object.fromEntries( TRANSFORM_PARTS.map( ( p ) => [ p, p.startsWith( 'scale' ) ? 1 : 0 ] ) ) );
            utils.cleanInlineStyles( reset );
            el.style.removeProperty( 'transform' );
        }
        if ( ! names ) {
            el.removeAttribute( 'style' );
            return;
        }
        names.filter( ( n ) => ! TRANSFORM_WORDS.has( n ) ).forEach( ( n ) => el.style.removeProperty( kebab( n ) ) );
    } );
}

export const { clamp, lerp, damp, random, mapRange, snap, round, wrap } = utils;
export { utils as tools };
