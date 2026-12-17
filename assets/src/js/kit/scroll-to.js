/**
 * Scroll the page to a position or an element: through Lenis when smooth
 * scrolling is on (so Lenis stays in charge of the scroll), an Anime tween on
 * the window otherwise.
 */
import { animate } from 'animejs';
import { ease, easeFunction } from './ease.js';
import { startClock } from './clock.js';

let current = null;

/**
 * Where `target` sits in page coordinates.
 *
 * @param {number|string|Element} target Pixels, a selector or an element.
 * @param {number}                offset Added to the result (negative = stop above).
 * @return {number|null}
 */
export function scrollPositionOf( target, offset = 0 ) {
    let y = null;
    if ( 'number' === typeof target ) y = target;
    else {
        const el = 'string' === typeof target ? document.querySelector( target ) : target;
        if ( el && el.getBoundingClientRect ) y = el.getBoundingClientRect().top + window.scrollY;
    }
    if ( null === y ) return null;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return Math.max( 0, Math.min( max, Math.round( y + offset ) ) );
}

/**
 * Scroll to `target`.
 *
 * @param {number|string|Element} target
 * @param {{ offset?: number, duration?: number, ease?: string, onComplete?: () => void }} [options]
 *        duration in seconds (default 0.8); 0 jumps.
 * @return {Promise<void>} Resolves when the scroll has arrived (or was interrupted).
 */
export function scrollToTarget( target, options = {} ) {
    const y = scrollPositionOf( target, options.offset || 0 );
    if ( null === y ) return Promise.resolve();
    const duration = options.duration ?? 0.8;
    const curve = ease( options.ease ?? 'in-out' );
    current?.cancel?.();
    current = null;

    return new Promise( ( resolve ) => {
        const done = () => {
            options.onComplete?.();
            resolve();
        };
        const lenis = window.weeline?.lenis;
        if ( lenis ) {
            lenis.scrollTo( y, { duration, immediate: 0 === duration, force: true, easing: easeFunction( options.ease ?? 'in-out' ), onComplete: done } );
            if ( 0 === duration ) done();
            return;
        }
        if ( 0 === duration ) {
            window.scrollTo( 0, y );
            done();
            return;
        }
        startClock();
        const proxy = { y: window.scrollY };
        current = animate( proxy, {
            y,
            duration,
            ease: curve,
            onUpdate: () => window.scrollTo( 0, proxy.y ),
            onComplete: done,
        } );
        // A user scroll (wheel, touch, keys) takes over at once.
        const stop = () => {
            current?.cancel?.();
            current = null;
            [ 'wheel', 'touchstart', 'keydown' ].forEach( ( e ) => window.removeEventListener( e, stop ) );
            resolve();
        };
        [ 'wheel', 'touchstart', 'keydown' ].forEach( ( e ) => window.addEventListener( e, stop, { passive: true, once: true } ) );
    } );
}
