/**
 * Followers: values that glide toward a moving target (cursor effects, tilt,
 * magnet, image trails), retargeted many times a second without creating a new
 * animation each time.
 *
 *     const f = follower( el, [ 'x', 'y' ], { duration: 0.6, ease: 'smooth' } );
 *     f.to( 'x', 120 );           // glide x toward 120
 *     f.to( 'x', 0, { duration: 0.9, ease: 'elastic.out(1, 0.4)' } ); // this move differently
 *     f.set( 'y', 0 );            // jump
 *     f.get( 'x' );               // where it is now
 *     f.revert();                 // stop and clear what it wrote
 *
 * Every move states its duration and ease — the follower's own unless the
 * move gives others — because Anime's animatable keeps whatever the last move
 * used: a jump (set) or one differently-timed move would otherwise change
 * every move after it.
 */
import { createAnimatable, utils } from 'animejs';
import { ease } from './ease.js';
import { startClock } from './clock.js';

/**
 * @param {*}                 target
 * @param {string[]}          props     Properties it drives.
 * @param {{ duration?: number, ease?: string, unit?: string }} [options]
 */
export function follower( target, props, options = {} ) {
    const baseEase = ease( options.ease ?? 'smooth' );
    const baseDuration = options.duration ?? 0.4;
    const params = { ease: baseEase };
    props.forEach( ( p ) => {
        params[ p ] = { duration: baseDuration, ...( options.unit ? { unit: options.unit } : {} ) };
    } );
    // Made on the first move, not before: until then the target is left
    // exactly as it was (no resting `translate(0px, 0px)` written at load).
    let animatable = null;
    const live = () => {
        if ( ! animatable ) {
            startClock();
            animatable = createAnimatable( target, params );
        }
        return animatable;
    };
    return {
        to: ( prop, value, move = {} ) => live()[ prop ]( value, move.duration ?? baseDuration, undefined === move.ease ? baseEase : ease( move.ease ) ),
        set: ( prop, value ) => live()[ prop ]( value, 0 ),
        get: ( prop ) => ( animatable ? animatable[ prop ]() : utils.get( [].concat( target )[ 0 ], prop, false ) ),
        revert: () => {
            animatable?.revert();
            animatable = null;
        },
    };
}
