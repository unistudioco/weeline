/**
 * SVG outlines for the motion kit: draw a shape's stroke in or out.
 *
 * The ONLY file in Weeline that touches Anime.js's `svg.createDrawable`
 * (engine/draw.js and extensions go through the kit). A drawable shape is a
 * proxy that gets a `pathLength` of 1000 and takes a `draw` value, "start end",
 * both 0..1 along the path: "0 0" is nothing, "0 1" the whole outline, "1 1"
 * nothing again (drawn out from the start). Anime writes it as the shape's
 * `stroke-dasharray` and `stroke-dashoffset` attributes.
 *
 *     const shapes = drawable( els );
 *     const tl = timeline( { autoplay: false } );
 *     drawSegment( tl, shapes, { from: [ 0, 0 ], to: [ 0, 1 ], duration: 1.5 } );
 *     ...
 *     shapes.restore();                 // the shapes as they were found
 *
 * Also the kit's only door to Anime's motion paths and morphing, for
 * extensions (Weeline Pro's Motion Path and Morph):
 *
 *     to( el, { ...motionPath( pathEl ), duration: 2 } );   // follow a path, turning with it
 *     to( shape, { d: morphTo( otherPath ), duration: 1 } ); // a path/polygon/polyline becomes another
 *
 * Reach it as `window.weeline.kit.drawable` etc.
 */
import { svg } from 'animejs';
import { easeFunction } from './ease.js';
import { stagger } from './kit.js';

const clamp01 = ( n ) => Math.min( 1, Math.max( 0, n ) );

/** What a drawable shape has written on it, so it can be put back. */
const ATTRS = [ 'pathLength', 'stroke-dasharray', 'stroke-dashoffset', 'draw' ]; // `draw` is the value Anime passes through to the element

/**
 * Whether a shape has a stroke to draw: its computed `stroke` is neither none
 * nor fully transparent. A fill-only shape has no outline.
 *
 * @param {Element} shape
 * @return {boolean}
 */
export function hasStroke( shape ) {
    const stroke = window.getComputedStyle( shape ).stroke;
    if ( ! stroke || 'none' === stroke || 'transparent' === stroke ) return false;
    // rgba( r, g, b, 0 ): only the forms that carry an alpha (rgb( 0, 0, 0 ) is black).
    return ! /^(?:rgba|hsla)\([^)]*[,/]\s*0(?:\.0+)?%?\s*\)$/.test( stroke );
}

/**
 * An ease for a drawn fraction: Weeline's easing words, held to 0..1. An
 * overshoot, elastic or bounce curve leaves its range for a moment; the
 * fraction of an outline cannot, or a stray dash shows past the path's end.
 *
 * @param {string|Function|undefined} name
 * @return {( t: number ) => number}
 */
export function drawEase( name ) {
    const fn = easeFunction( name );
    return ( t ) => clamp01( fn( t ) );
}

/**
 * Make shapes drawable, standing at `pose`.
 *
 * @param {Element[]} shapes   SVG shapes (path, line, circle, rect, polyline, polygon, ellipse).
 * @param {number[]}  [pose]   [ start, end ] to stand at now (default fully drawn).
 * @return {{ items: Object[], pose: ( start: number, end: number ) => void, restore: () => void }}
 */
export function drawable( shapes, pose = [ 0, 1 ] ) {
    const saved = shapes.map( ( el ) => ( {
        el,
        attrs: ATTRS.map( ( name ) => el.getAttribute( name ) ),
        cap: el.style.getPropertyValue( 'stroke-linecap' ),
    } ) );
    const items = svg.createDrawable( shapes, clamp01( pose[ 0 ] ), clamp01( pose[ 1 ] ) );
    const set = ( start, end ) => items.forEach( ( item ) => item.setAttribute( 'draw', `${ clamp01( start ) } ${ clamp01( end ) }` ) );
    set( pose[ 0 ], pose[ 1 ] );

    return {
        items,
        pose: set,
        restore() {
            saved.forEach( ( { el, attrs, cap } ) => {
                ATTRS.forEach( ( name, i ) => ( null === attrs[ i ] ? el.removeAttribute( name ) : el.setAttribute( name, attrs[ i ] ) ) );
                if ( cap ) el.style.setProperty( 'stroke-linecap', cap );
                else el.style.removeProperty( 'stroke-linecap' );
                if ( ! el.getAttribute( 'style' ) ) el.removeAttribute( 'style' );
            } );
        },
    };
}

/**
 * Add one draw to a timeline: every shape goes `from` -> `to` ([ start, end ]
 * each, 0..1), one after another when `stagger` is above 0.
 *
 * @param {Object}   tl            A kit timeline.
 * @param {Object}   shapes        The result of drawable().
 * @param {Object}   o
 * @param {number[]} o.from        [ start, end ]
 * @param {number[]} o.to          [ start, end ]
 * @param {number}   [o.at]        Position in the timeline, seconds (default 0).
 * @param {number}   o.duration    Seconds each shape takes.
 * @param {string}   [o.ease]      An easing word (default smooth).
 * @param {number}   [o.stagger]   Seconds between shapes (default 0: together).
 * @return {number} Seconds the whole draw takes, stagger included.
 */
export function drawSegment( tl, shapes, { from, to, at = 0, duration, ease = 'smooth', stagger: gap = 0 } ) {
    const spread = shapes.items.length > 1 && gap > 0 ? ( shapes.items.length - 1 ) * gap : 0;
    const params = {
        draw: [ `${ clamp01( from[ 0 ] ) } ${ clamp01( from[ 1 ] ) }`, `${ clamp01( to[ 0 ] ) } ${ clamp01( to[ 1 ] ) }` ],
        duration,
        ease: drawEase( ease ),
    };
    if ( spread ) params.delay = stagger( gap );
    tl.add( shapes.items, params, at );
    return duration + spread;
}

/** Shapes whose outline can be followed (anything with a length). */
const isGeometry = ( el ) => 'undefined' !== typeof SVGGeometryElement && el instanceof SVGGeometryElement;
/** Shapes Anime can morph: their points are a `d` or a `points` list. */
const MORPHABLE = /^(path|polygon|polyline)$/i;

const warned = new Set();
const warnOnce = ( key, message ) => {
    if ( warned.has( key ) ) return;
    warned.add( key );
    // eslint-disable-next-line no-console
    console.warn( message );
};

/**
 * Tween values that move an element along an SVG shape and turn it with the
 * path: spread them into to()'s params (translateX, translateY, rotate).
 *
 * A missing or non-SVG element (a deleted path, a wrong selector upstream)
 * gives null and one warning, so the caller skips the motion instead of
 * throwing and stopping every motion after it.
 *
 * @param {Element|null} pathEl  An SVG shape (path, circle, rect…).
 * @param {number}       [offset] Where on the path to start, 0..1.
 * @return {{ translateX: Function, translateY: Function, rotate: Function }|null}
 */
export function motionPath( pathEl, offset = 0 ) {
    if ( ! isGeometry( pathEl ) ) {
        warnOnce( 'path:' + ( pathEl?.tagName || String( pathEl ) ), 'Weeline: a motion path needs an SVG shape (path, circle, rect…); ignored.' );
        return null;
    }
    return svg.createMotionPath( pathEl, clamp01( Number( offset ) || 0 ) ) || null;
}

/**
 * A tween value that morphs a path, polygon or polyline into the shape of
 * another one: use it as the `d` (path) or `points` (polygon, polyline) value.
 *
 * A target that is not a path, polygon or polyline gives null and one
 * warning. A shape being morphed that cannot be (a <circle>) keeps its own
 * shape and warns once, instead of Anime's throw stopping the animation.
 *
 * @param {Element|null} targetPathEl The shape to become.
 * @param {number}       [precision]  Points per unit of length (Anime's default 0.33; 0 = the raw points, same count needed).
 * @return {Function|null}
 */
export function morphTo( targetPathEl, precision = 0.33 ) {
    if ( ! isGeometry( targetPathEl ) || ! MORPHABLE.test( targetPathEl.tagName ) ) {
        warnOnce( 'morph:' + ( targetPathEl?.tagName || String( targetPathEl ) ), 'Weeline: a morph needs a target <path>, <polygon> or <polyline>; ignored.' );
        return null;
    }
    const value = svg.morphTo( targetPathEl, Math.max( 0, Number( precision ) || 0 ) );
    return ( el, ...rest ) => {
        try {
            return value( el, ...rest );
        } catch ( error ) {
            warnOnce( 'morph-from:' + el?.tagName, `Weeline: a <${ String( el?.tagName || '?' ).toLowerCase() }> cannot be morphed (use a path, polygon or polyline); it keeps its shape.` );
            const own = el?.getAttribute?.( 'path' === String( el?.tagName ).toLowerCase() ? 'd' : 'points' ) || '';
            return [ own, own ];
        }
    };
}
