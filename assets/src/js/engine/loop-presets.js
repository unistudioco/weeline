/**
 * Weeline: Then Loop, what one cycle is (engine-independent).
 *
 * The presets, their origins and rest values, the loop's config as a spec,
 * its targets, start offsets and how many cycles fit. Moved verbatim out of
 * modules/loop-motion.js (G2, slice 3; the earlier builder left with Timelines in
 * slice 4). Building a loop is motion/loop.js's buildLoop(); deciding when it
 * plays is motion/loop.js (standalone) or motion/timelines.js (in a Timeline).
 *
 * A cycle is a list of segments `[at, length, vars, ease]`, `at` and `length`
 * as fractions of the cycle; every motion ends where it started. Property and
 * easing names are the attribute language's (`rotation`, 'sine.inOut'); the
 * kit translates them (motion/props.js, kit/ease.js).
 *
 * Vocabulary::LOOPS lists the properties each motion moves: keep in step.
 */

/** A random number in [min, max). */
export const random = ( min, max ) => min + Math.random() * ( max - min );

export const S  = 'sine.inOut';
export const SO = 'sine.out';
export const SI = 'sine.in';

/**
 * Out to one side, over to the other, and home: a smooth swing around rest.
 * Used for Drift, Swing, Rock, Bob's tilt and Tilt 3D.
 */
const sway = ( prop, value ) => [
    [ 0,    0.25, { [ prop ]: value },  SO ],
    [ 0.25, 0.5,  { [ prop ]: -value }, S ],
    [ 0.75, 0.25, { [ prop ]: 0 },      SI ],
];

/** There and back, half the cycle each way. */
const there = ( vars, rest ) => [
    [ 0,   0.5, vars, S ],
    [ 0.5, 0.5, rest, S ],
];

/**
 * A circle through where the element rests: x is a sine and y a cosine, each
 * quarter eased out or in so the speed never jumps.
 */
const circle = ( r, d ) => [
    [ 0,    0.25, { x: r * d },  SO ], [ 0.25, 0.25, { x: 0 },  SI ],
    [ 0.5,  0.25, { x: -r * d }, SO ], [ 0.75, 0.25, { x: 0 },  SI ],
    [ 0,    0.25, { y: -r },     SI ], [ 0.25, 0.25, { y: -2 * r }, SO ],
    [ 0.5,  0.25, { y: -r },     SI ], [ 0.75, 0.25, { y: 0 },  SO ],
];

/**
 * The motions. `a` is Strength (1-10), `d` the direction (1, or -1 reversed).
 * `opacity` is a FACTOR of the element's own opacity — an element styled at
 * half opacity breathes from there, not from 1.
 */
export const LOOP_PRESETS = {
    float:   ( a, d ) => there( { y: -a * 2 * d }, { y: 0 } ),
    drift:   ( a, d ) => sway( 'x', a * 2 * d ),
    orbit:   ( a, d ) => circle( a * 1.5, d ),
    figure8: ( a, d ) => {
        const h = a;
        const x = circle( a * 2, d ).slice( 0, 4 );
        const y = [ -h, 0, h, 0, -h, 0, h, 0 ].map( ( v, i ) => [ i * 0.125, 0.125, { y: v * d }, i % 2 ? SI : SO ] );
        return [ ...x, ...y ];
    },
    bob:     ( a, d ) => [ ...there( { y: -a * 1.6 * d }, { y: 0 } ), ...sway( 'rotation', a * 0.5 * d ) ],

    pulse:     ( a ) => there( { scale: 1 + a * 0.01 }, { scale: 1 } ),
    breathe:   ( a ) => there( { scale: 1 + a * 0.008, opacity: 1 - a * 0.06 }, { scale: 1, opacity: 1 } ),
    heartbeat: ( a ) => {
        const k = a * 0.02;
        return [
            [ 0,    0.08, { scale: 1 + k },       'power2.out' ],
            [ 0.08, 0.08, { scale: 1 },           'power2.in' ],
            [ 0.16, 0.08, { scale: 1 + k * 0.7 }, 'power2.out' ],
            [ 0.24, 0.14, { scale: 1 },           'power2.inOut' ],
        ];
    },
    jelly: ( a ) => {
        const k = a * 0.025;
        return [ 1, -0.7, 0.4, -0.2 ].map( ( f, i ) => [ i * 0.12, 0.12, { scaleX: 1 + k * f, scaleY: 1 - k * f }, i ? S : 'power2.out' ] )
            .concat( [ [ 0.48, 0.14, { scaleX: 1, scaleY: 1 }, 'power2.out' ] ] );
    },

    spin:   ( a, d ) => [ [ 0, 1, { rotation: 360 * d }, 'none' ] ],
    wiggle: ( a, d ) => there( { rotation: a * 0.6 * d }, { rotation: 0 } ),
    swing:  ( a, d ) => sway( 'rotation', a * 1.5 * d ),
    rock:   ( a, d ) => sway( 'rotation', a * 0.8 * d ),
    tilt:   ( a, d ) => [ ...sway( 'rotationY', a * 1.5 * d ), ...there( { rotationX: -a * 0.6 }, { rotationX: 0 } ) ],

    shake: ( a, d ) => [ -1, 1, -1, 1, -0.5, 0 ].map( ( f, i ) => [ i * 0.05, 0.05, { x: f * a * 0.8 * d }, S ] ),
    bounce: ( a, d ) => {
        const h = a * 3 * d;
        const k = a * 0.008;
        return [
            [ 0,    0.18, { y: -h },        'power2.out' ],
            [ 0.18, 0.18, { y: 0 },         'power2.in' ],
            [ 0.36, 0.06, { scaleX: 1 + k, scaleY: 1 - k }, 'power2.out' ],
            [ 0.42, 0.1,  { y: -h * 0.3 },  'power2.out' ],
            [ 0.42, 0.08, { scaleX: 1, scaleY: 1 }, 'power2.out' ],
            [ 0.52, 0.1,  { y: 0 },         'power2.in' ],
        ];
    },
    tada: ( a, d ) => {
        const r = a * 0.6 * d;
        return [
            [ 0,    0.08, { scale: 0.94, rotation: -r }, 'power1.out' ],
            [ 0.08, 0.06, { scale: 1.06, rotation: r },  S ],
            [ 0.14, 0.06, { rotation: -r }, S ],
            [ 0.2,  0.06, { rotation: r },  S ],
            [ 0.26, 0.06, { rotation: -r }, S ],
            [ 0.32, 0.08, { scale: 1, rotation: 0 }, 'power1.out' ],
        ];
    },
    blink: ( a ) => there( { opacity: 1 - a * 0.08 }, { opacity: 1 } ),
};

/** Where a motion pivots unless Anchor Point says otherwise. */
export const PRESET_ORIGIN = {
    swing:  [ '50%', '0%' ],
    rock:   [ '50%', '100%' ],
    bounce: [ '50%', '100%' ],
    jelly:  [ '50%', '100%' ],
};

/** What each looped property rests at. Opacity rests at the element's own. */
export const REST = { x: 0, y: 0, rotation: 0, rotationX: 0, rotationY: 0, skewX: 0, skewY: 0, scale: 1, scaleX: 1, scaleY: 1 };

/** A Conflicts property name and the motion properties it stands for. */
export const SKIP_PROPS = { scale: [ 'scale', 'scaleX', 'scaleY' ], skew: [ 'skewX', 'skewY' ] };

/**
 * The element's own opacity, read once — when its first opacity segment
 * starts, after the entrance has landed.
 */
const baseOpacity = new WeakMap();
export const opacityOf = ( target ) => {
    if ( ! baseOpacity.has( target ) ) {
        const read = Number( getComputedStyle( target ).opacity );
        baseOpacity.set( target, Number.isFinite( read ) && read > 0 ? read : 1 );
    }
    return baseOpacity.get( target );
};

/**
 * A loop's config as everything needed to build and schedule it, or null when
 * it moves nothing.
 *
 * @param {Object} config Parsed `data-weeline-loop`.
 */
export function loopSpec( config ) {
    const type   = String( config.type || '' );
    const amount = Math.min( 10, Math.max( 1, Number( config.amount ) || 5 ) );
    const dir    = config.reverse ? -1 : 1;
    const cycle  = Math.max( 0.2, Number( config.duration ) || 4 );
    const count  = Math.max( 0, parseInt( config.count, 10 ) || 0 );

    const skip = new Set();
    String( config.skip || '' ).split( ',' ).map( ( p ) => p.trim() ).filter( Boolean )
        .forEach( ( p ) => ( SKIP_PROPS[ p ] || [ p ] ).forEach( ( q ) => skip.add( q ) ) );

    let segments = null;

    if ( 'shimmer' === type ) {
        segments = [];
    } else if ( 'custom' === type ) {
        const to = { ...( 'object' === typeof config.to && config.to ? config.to : {} ) };
        const ease = config.ease || 'power2.inOut';
        const rest = {};
        Object.keys( to ).forEach( ( p ) => { rest[ p ] = 'opacity' === p ? null : ( REST[ p ] ?? 0 ); } );

        segments = 'one' === config.path
            ? [ [ 0, 1, to, ease ] ]
            : [ [ 0, 0.5, to, ease ], [ 0.5, 0.5, rest, ease ] ];
    } else if ( LOOP_PRESETS[ type ] ) {
        segments = LOOP_PRESETS[ type ]( amount, dir );
    }

    if ( ! segments ) return null;

    // Drop what a higher layer owns, then any segment left with nothing.
    segments = segments
        .map( ( [ at, length, vars, ease ] ) => {
            const kept = {};
            Object.keys( vars ).forEach( ( p ) => { if ( ! skip.has( p ) ) kept[ p ] = vars[ p ]; } );
            return [ at, length, kept, ease ];
        } )
        .filter( ( seg ) => Object.keys( seg[ 2 ] ).length );

    if ( 'shimmer' !== type && ! segments.length ) return null;

    const props = new Set();
    segments.forEach( ( seg ) => Object.keys( seg[ 2 ] ).forEach( ( p ) => props.add( p ) ) );

    const preset = PRESET_ORIGIN[ type ] || [];
    const ox     = config.originX || preset[ 0 ];
    const oy     = config.originY || preset[ 1 ];

    return {
        type,
        amount,
        dir,
        cycle,
        segments,
        props,
        custom:  'custom' === type,
        gap:     Math.max( 0, Number( config.gap ) || 0 ),
        runs:    count || Infinity,
        offset:  Math.max( 0, Number( config.offset ) || 0 ),
        random:  !! config.random,
        organic: !! config.organic && 'shimmer' !== type,
        origin:  ox || oy ? `${ ox || '50%' } ${ oy || '50%' }` : '',
        perspective: props.has( 'rotationX' ) || props.has( 'rotationY' ),
        play:    [ 'hover', 'hover-pause' ].includes( config.play ) ? config.play : '',
        wave:    undefined !== config.wave && '' !== config.wave ? Math.max( 0, Number( config.wave ) || 0 ) : null,
    };
}

/**
 * What the loop moves: the element, or with Wave Through Children its child
 * elements (inside a boxed Container's inner wrapper too).
 *
 * @param {Element} el   The element carrying the loop.
 * @param {Object}  spec loopSpec().
 * @return {Element[]}
 */
export function loopTargets( el, spec ) {
    if ( null === spec.wave ) return [ el ];

    const children = Array.from( el.querySelectorAll( ':scope > .elementor-element, :scope > .e-con-inner > .elementor-element' ) );

    return children.length ? children : [ el ];
}

/**
 * When target `index` starts, from the loop's own start: Start Offset, its
 * place in the wave, and Random Offset (up to one cycle more).
 */
export function loopStart( spec, index ) {
    return spec.offset
        + ( null !== spec.wave ? index * spec.wave : 0 )
        + ( spec.random ? random( 0, spec.cycle + spec.gap ) : 0 );
}

/**
 * How many whole cycles fit between `start` and `until`.
 */
export function loopFit( spec, start, until ) {
    if ( ! Number.isFinite( until ) ) return spec.runs;

    return Math.min( spec.runs, Math.floor( ( until - start + spec.gap ) / ( spec.cycle + spec.gap ) ) );
}

/**
 * Shimmer's band: a clipped layer over the element, the band sliding across
 * it. Its own elements, so the band moves by transform — no repaint of the
 * element underneath. Styled in assets/src/css/frontend.css (`.weeline-shimmer`).
 */
export function shimmerBand( target, amount ) {
    let box = target.querySelector( ':scope > .weeline-shimmer' );

    if ( ! box ) {
        box = document.createElement( 'span' );
        box.className = 'weeline-shimmer';
        box.setAttribute( 'aria-hidden', 'true' );
        box.appendChild( document.createElement( 'span' ) ).className = 'weeline-shimmer__band';
        target.appendChild( box );
    }

    const band = box.firstElementChild;
    band.style.opacity = String( Math.min( 1, 0.3 + amount * 0.07 ) );

    return band;
}
