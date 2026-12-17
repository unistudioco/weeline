/**
 * Easing for the motion kit: every easing name Weeline writes, as an Anime.js ease.
 *
 * What it accepts:
 * - Weeline's easing words (Helpers\Easing keys): smooth, in-out, expo, sharp,
 *   overshoot, elastic, bounce, linear. These name the curves Motion has always
 *   played, verified point by point (2026-11-17, 101 samples): identical, except
 *   the two expo curves, which use the textbook exponential (normalised to start
 *   at 0 and end at 1) and stay within 0.7% of the travel of before. Added with
 *   the Timeline's mirroring and presets: smooth-in, sharp-in and anticipate
 *   (the "in" curves of smooth, sharp and overshoot), and four springs.
 * - CSS curves: `cubic-bezier(x1, y1, x2, y2)` and `linear(...)`.
 * - The standard easing family names found in stored settings and markup
 *   (`power2.inOut`, `back.out(1.7)`, `elastic.out(1, 0.5)`, `sine.in`, `none`…).
 *   These are textbook curves (powers, sine, circle, exponential, back, elastic,
 *   bounce), mapped by their published definitions.
 * - Anime's own names (`out(4)`, `inOutSine`…) pass through.
 *
 * Anything unrecognised falls back to the kit's default ease, never throws.
 */
import { cubicBezier, eases, linear } from 'animejs';

export const DEFAULT_EASE = 'out(4)'; // Weeline's long-standing default (power3.out)

const expoOut = ( t ) => ( 1 - Math.pow( 2, -10 * t ) ) / ( 1 - Math.pow( 2, -10 ) );
const expoIn = ( t ) => 1 - expoOut( 1 - t );
const expoInOut = ( t ) => ( t < 0.5 ? expoIn( 2 * t ) / 2 : 0.5 + expoOut( 2 * t - 1 ) / 2 );

/**
 * A spring as an easing: the textbook damped spring (a mass on a spring with
 * friction, starting at rest), x(t) = 1 - e^(-k t)(cos(w t) + (k / w) sin(w t)),
 * timed to settle by the end of the animation's own duration, so a spring fits
 * a Timeline clip like any other easing. `damping` is the damping ratio (lower
 * bounces more), `decay` how fast the bounce dies away over that duration.
 * Scaled so it ends exactly on 1.
 *
 * Helpers\Easing::CURVES holds the same curves sampled as CSS linear(), for
 * hover motion; keep the two in step (tests/motion-kit checks them).
 *
 * @param {number} damping 0..1
 * @param {number} decay   e.g. 7: about 0.1% of the bounce left at the end
 * @return {( t: number ) => number}
 */
export function springCurve( damping, decay ) {
    const w = ( decay / damping ) * Math.sqrt( 1 - damping * damping );
    const raw = ( t ) => 1 - Math.exp( -decay * t ) * ( Math.cos( w * t ) + ( decay / w ) * Math.sin( w * t ) );
    const end = raw( 1 );
    return ( t ) => ( t >= 1 ? 1 : ( t <= 0 ? 0 : raw( t ) / end ) );
}

/** The named springs: damping ratio and decay. */
export const SPRINGS = {
    'spring-gentle': [ 0.8, 7 ],
    'spring-bouncy': [ 0.45, 7 ],
    'spring-snappy': [ 0.65, 9 ],
    'spring-wobbly': [ 0.25, 6 ],
};

/** Weeline's easing words → the curve each has always meant in Motion. */
const WORDS = {
    smooth:       'out(5)',
    'smooth-in':  'in(5)',
    'in-out':     'inOut(3)',
    expo:         expoInOut,
    sharp:        expoOut,
    'sharp-in':   expoIn,
    overshoot:    'outBack(1.7)',
    anticipate:   'inBack(1.7)',
    elastic:      'outElastic(1, 0.5)',
    bounce:       'outBounce',
    linear:       'linear',
    ...Object.fromEntries( Object.entries( SPRINGS ).map( ( [ k, v ] ) => [ k, springCurve( ...v ) ] ) ),
};

const FAMILY = { sine: 'Sine', circ: 'Circ', back: 'Back', elastic: 'Elastic', bounce: 'Bounce' };
const POWER = { quad: 2, cubic: 3, quart: 4, quint: 5, strong: 5 };
const DIR = { in: 'in', out: 'out', inout: 'inOut' };
const EXPO = { in: expoIn, out: expoOut, inout: expoInOut };

const cache = new Map();

/**
 * Turn a family name (`power2.inOut`, `back.out(1.7)`, `none`) into an Anime ease.
 *
 * @param {string} name
 * @return {string|Function|null}
 */
function fromFamily( name ) {
    if ( 'none' === name ) return 'linear';
    const m = name.match( /^([a-z]+)(\d)?(?:\.(in|out|inout))?(?:\((.*)\))?$/i );
    if ( ! m ) return null;
    const family = m[ 1 ].toLowerCase();
    const dir = DIR[ ( m[ 3 ] || 'out' ).toLowerCase() ];
    const args = m[ 4 ] ? `(${ m[ 4 ] })` : '';
    if ( 'power' === family ) return `${ dir }(${ Number( m[ 2 ] || 1 ) + 1 })`; // power1 = quadratic
    if ( POWER[ family ] ) return `${ dir }(${ POWER[ family ] })`;
    if ( 'expo' === family ) return EXPO[ ( m[ 3 ] || 'out' ).toLowerCase() ];
    if ( 'linear' === family ) return 'linear';
    if ( FAMILY[ family ] ) return `${ dir }${ FAMILY[ family ] }${ args }`;
    return null;
}

/** Anime parses its own strings; make sure one exists before handing it over. */
function animeKnows( name ) {
    const base = name.replace( /\(.*$/, '' );
    return base in eases || 'linear' === base;
}

/**
 * The Anime ease for anything Weeline writes.
 *
 * @param {string|Function|undefined} name
 * @return {string|Function}
 */
export function ease( name ) {
    if ( 'function' === typeof name ) return name;
    if ( 'string' !== typeof name || '' === name.trim() ) return DEFAULT_EASE;
    const key = name.trim();
    if ( cache.has( key ) ) return cache.get( key );

    let out = null;
    if ( key in WORDS ) {
        out = WORDS[ key ];
    } else if ( key.startsWith( 'cubic-bezier(' ) ) {
        const n = key.slice( 13, -1 ).split( ',' ).map( Number );
        out = 4 === n.length && n.every( Number.isFinite ) ? cubicBezier( ...n ) : null;
    } else if ( key.startsWith( 'linear(' ) ) {
        out = linear( ...key.slice( 7, -1 ).split( ',' ).map( ( s ) => s.trim() ) );
    } else if ( animeKnows( key ) ) {
        out = key;
    } else {
        out = fromFamily( key );
    }
    if ( null === out ) out = DEFAULT_EASE;
    cache.set( key, out );
    return out;
}

/**
 * The same ease as a plain `( t ) => value` function, for code outside Anime
 * that needs the curve itself (Lenis's scrollTo, tests).
 *
 * @param {string|Function|undefined} name
 * @return {( t: number ) => number}
 */
export function easeFunction( name ) {
    const e = ease( name );
    if ( 'function' === typeof e ) return e;
    if ( 'linear' === e ) return ( t ) => t;
    const m = e.match( /^(\w+)(?:\((.*)\))?$/ );
    const make = m && eases[ m[ 1 ] ];
    if ( ! make ) return ( t ) => t;
    if ( undefined !== m[ 2 ] ) return make( ...m[ 2 ].split( ',' ).map( Number ) );
    const probe = make( 0.5 );
    return 'function' === typeof probe ? make() : make;
}
