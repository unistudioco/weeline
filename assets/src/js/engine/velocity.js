/**
 * Weeline — Scroll Speed (Scroll tab): effects driven by how fast the page
 * scrolls, settling back to rest when it stops.
 *
 *   data-weeline-velocity-skew="max: 8; axis: x; stretch: 10; sens: 1.5;
 *                               settle: 1.2; ease: smooth; dir: reverse;"
 *
 *   max: 0-30       the lean (skew) at full speed, degrees; 0 for none
 *   axis: x         lean sideways (skewX) instead of up and down (skewY)
 *   stretch: 0-50   % taller at full speed, along the scroll (CSS `scale`)
 *   sens: 0.25-4    how fast a scroll reaches full speed (1: 1000 px/s)
 *   settle: 0.1-3   seconds back to rest after the scroll stops (0.8)
 *   ease: <easing>  the settle's curve (in-out)
 *   dir: reverse    lean against the scroll; `same`: one way, whichever way
 *   tilt: 0-30      degrees of turn at full speed (CSS `rotate`)    } written
 *   blur: 0-20      px of blur at full speed (`filter`, added on)    } by Weeline
 *   drift: 0-200    px it trails the scroll by (CSS `translate`)     } Pro
 *
 * Stretch, tilt and drift use the CSS properties `scale`, `rotate` and
 * `translate`, which the browser applies on top of `transform`: they add to
 * every other motion of the element. The lean is a skew in the transform;
 * with Scroll Effects' Skew on the same axis the two add up (engine/lean.js).
 *
 * One reader measures the page's speed each frame (`speed`, onSpeed() for
 * an extension's own effect); each element keeps its own peak and settle.
 * Ported from the Omnivo creative landing's velocity proxy.
 *
 * Frontend and Preview only. Off for visitors who prefer less motion.
 *
 * Loaded only on a page that has `data-weeline-velocity-skew` (engine/index.js
 * imports it when the first one turns up), so other pages never download it.
 */
import { follower, onFrame, whenMedia, clamp, easeFunction, noteBlur } from '../kit/index.js';
import { parseModuleAttr } from './dsl.js';
import { eachSafely } from './dom.js';
import { leanBase, leanProp } from './lean.js';

/** The page's scroll speed, shared by every speed-driven effect. */
export const speed = { v: 0, s: 0 };

const listeners = new Set();
const elements = new Set();
let source = null;

/** Start the reader once: each frame, the speed since the last (px/s ÷ 1000), or null when the page did not move. */
function start() {
    if ( source ) return;
    let lastY = window.scrollY;
    let lastT = 0;
    // `speed`'s ease back to rest, for onSpeed(): from the last peak over
    // BACK seconds on a sine in-out, worked out here (never a new animation
    // per frame: that stalled every other animation, found with the marquee).
    const BACK = 0.8;
    let peak = null;

    source = onFrame( ( now ) => {
        const y = window.scrollY;
        const dt = lastT ? ( now - lastT ) / 1000 : 0;
        const dy = y - lastY;
        lastT = now;
        lastY = y;
        const raw = dy && dt > 0 ? clamp( dy / dt, -4000, 4000 ) / 1000 : null;

        elements.forEach( ( frame ) => frame( raw, now ) );

        if ( null !== raw ) {
            const v = clamp( raw, -2, 2 );
            const s = Math.min( 1, Math.abs( v ) );
            if ( s > speed.s ) peak = { v, s, at: now };
        }
        if ( ! peak ) return;
        const t = Math.min( 1, ( now - peak.at ) / 1000 / BACK );
        const left = 1 - ( 1 - Math.cos( Math.PI * t ) ) / 2;
        speed.v = peak.v * left;
        speed.s = peak.s * left;
        if ( t >= 1 ) peak = null;
        listeners.forEach( ( listener ) => listener( speed ) );
    } );
}

function stopIfIdle() {
    if ( ! listeners.size && ! elements.size && source ) {
        source();
        source = null;
    }
}

/**
 * Start reading the scroll speed (once), and call `fn` on every change.
 *
 * @param {Function} fn Called with `speed` after each update.
 * @return {Function} Stops calling `fn`.
 */
export function onSpeed( fn ) {
    listeners.add( fn );
    start();
    return () => {
        listeners.delete( fn );
        stopIfIdle();
    };
}

const num = ( v, fallback, min, max ) => {
    const n = Number( v );
    return undefined === v || '' === v || ! Number.isFinite( n ) ? fallback : clamp( n, min, max );
};

/** An element's settings, from its attribute. */
export function configOf( attr ) {
    const cfg = parseModuleAttr( attr || '' );
    const dir = String( cfg.dir ?? '' ).trim();
    return {
        max: num( cfg.max, 8, 0, 30 ),
        axis: 'x' === String( cfg.axis ?? '' ).trim() ? 'skewX' : 'skewY',
        stretch: num( cfg.stretch, 0, 0, 50 ) / 100,
        sens: num( cfg.sens, 1, 0.25, 4 ),
        settle: num( cfg.settle, 0.8, 0.1, 3 ),
        ease: easeFunction( String( cfg.ease ?? '' ).trim() || 'in-out' ),
        dir: [ 'reverse', 'same' ].includes( dir ) ? dir : 'follow',
        tilt: num( cfg.tilt, 0, 0, 30 ),
        blur: num( cfg.blur, 0, 0, 20 ),
        drift: num( cfg.drift, 0, 0, 200 ),
        media: cfg.media,
    };
}

/**
 * What an element shows at a signed speed `f` (-1..1, after the
 * sensitivity): the lean in degrees, and the CSS properties that add on.
 */
export function poseAt( c, f ) {
    // Down the page (f > 0) leans back, as a body does: -f "with the scroll".
    const sign = 'reverse' === c.dir ? 1 : -1;
    const lean = 'same' === c.dir ? -Math.abs( f ) : sign * f;
    const s = Math.abs( f );
    return {
        skew: lean * c.max,
        scale: c.stretch ? `1 ${ +( 1 + s * c.stretch ).toFixed( 4 ) }` : '',
        rotate: c.tilt ? `${ +( lean * c.tilt ).toFixed( 3 ) }deg` : '',
        // It trails: down the page it sits lower, catching up as it settles.
        translate: c.drift ? `0 ${ +( ( 'same' === c.dir ? s : ( 'reverse' === c.dir ? -f : f ) ) * c.drift ).toFixed( 2 ) }px` : '',
        blur: c.blur ? +( s * c.blur ).toFixed( 2 ) : 0,
    };
}

const BLUR = '--weeline-speed-blur';

/** Write a pose; returns the undo. The lean goes through `lean( deg )`. */
function apply( el, c, p, lean ) {
    if ( c.max > 0 ) lean( p.skew );
    if ( c.stretch ) el.style.scale = p.scale;
    if ( c.tilt ) el.style.rotate = p.rotate;
    if ( c.drift ) el.style.translate = p.translate;
    if ( c.blur ) {
        el.style.setProperty( BLUR, `${ p.blur }px` );
        // Added to whatever filter the element has (Scroll Effects' own read
        // CSS variables), and again if something writes the filter anew.
        if ( ! el.style.filter.includes( BLUR ) ) {
            noteBlur( el );
            el.style.filter = `${ el.style.filter } blur(var(${ BLUR }, 0px))`.trim();
        }
    }
}

function unapply( el, c ) {
    if ( c.stretch ) el.style.scale = '';
    if ( c.tilt ) el.style.rotate = '';
    if ( c.drift ) el.style.translate = '';
    if ( c.blur ) {
        el.style.removeProperty( BLUR );
        el.style.filter = el.style.filter.replace( `blur(var(${ BLUR }, 0px))`, '' ).trim();
        noteBlur( el, true );
    }
}

const registry = new Map();

export function init( root = document ) {
    if ( window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ) return;

    const scope = root === document ? document : root;
    const nodes = Array.from( scope.querySelectorAll( '[data-weeline-velocity-skew]' ) );
    if ( root !== document && root.matches?.( '[data-weeline-velocity-skew]' ) ) nodes.unshift( root );

    eachSafely( nodes, 'scroll speed', ( el ) => {
        if ( registry.has( el ) ) return;

        const c = configOf( el.getAttribute( 'data-weeline-velocity-skew' ) );

        const build = () => {
            const transition = el.style.transition;
            el.style.transition = 'none';
            // Handed over by a Skew row on the same axis (engine/lean.js).
            const handed = leanProp( el ) === c.axis;
            const skew = follower( el, [ c.axis ], { duration: 0, unit: 'deg' } );
            let written = null;
            const lean = ( deg ) => {
                const value = +( ( handed ? leanBase( el ) : 0 ) + deg ).toFixed( 3 );
                if ( value === written ) return;
                written = value;
                skew.set( c.axis, value );
            };

            let peak = null; // { f, at }
            let resting = true;
            const frame = ( raw, t ) => {
                if ( null !== raw ) {
                    const f = clamp( raw * c.sens, -1, 1 );
                    if ( ! peak || Math.abs( f ) >= Math.abs( peak.f * left( t ) ) ) peak = { f, at: t };
                }
                const f = peak ? peak.f * left( t ) : 0;
                if ( peak && ( t - peak.at ) / 1000 >= c.settle ) peak = null;
                if ( ! f && resting ) {
                    // At rest: only a handed-over Skew row still moves.
                    if ( handed && c.max > 0 ) lean( 0 );
                    return;
                }
                resting = ! f;
                if ( resting ) {
                    if ( c.max > 0 ) lean( 0 );
                    unapply( el, c );
                    return;
                }
                apply( el, c, poseAt( c, f ), lean );
            };
            // 1 at the peak, 0 when settled, on the settle's easing.
            const left = ( t ) => ( peak ? 1 - c.ease( Math.min( 1, ( t - peak.at ) / 1000 / c.settle ) ) : 0 );

            elements.add( frame );
            start();

            return () => {
                elements.delete( frame );
                stopIfIdle();
                skew.revert();
                unapply( el, c );
                el.style.transition = transition;
            };
        };

        registry.set( el, c.media ? whenMedia( String( c.media ), build ) : build() );
    } );
}

export function destroy( root = document ) {
    registry.forEach( ( teardown, el ) => {
        if ( root !== document && root !== el && ! root.contains?.( el ) ) return;

        teardown();
        registry.delete( el );
    } );
}

const posed = new Map();

/**
 * Editor only: hold an element as Scroll Speed shows it at a speed `f`
 * (-1..1: a full-speed scroll down is 1), or put it back with null. Weeline
 * Pro's "Try it" calls it (api.js: weeline.scrollSpeed.preview); Scroll
 * Speed itself never runs in the editor canvas.
 *
 * @param {Element} el
 * @param {?number} f
 * @param {string}  attr The attribute to pose with (the editor works it out from the settings).
 */
export function preview( el, f, attr ) {
    if ( ! el ) return;
    const was = posed.get( el );
    if ( was ) {
        was();
        posed.delete( el );
    }
    if ( null === f || undefined === f ) return;
    const c = configOf( attr || el.getAttribute( 'data-weeline-velocity-skew' ) || '' );
    const transition = el.style.transition;
    el.style.transition = 'none';
    const skew = follower( el, [ c.axis ], { duration: 0, unit: 'deg' } );
    apply( el, c, poseAt( c, clamp( Number( f ) || 0, -1, 1 ) ), ( deg ) => skew.set( c.axis, deg ) );
    posed.set( el, () => {
        skew.revert();
        unapply( el, c );
        el.style.transition = transition;
    } );
}
