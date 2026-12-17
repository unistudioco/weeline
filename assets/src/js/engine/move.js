/**
 * One move on a kit timeline, written in the attribute language's names
 * (`autoAlpha`, `xPercent`, `rotationX`, `transformOrigin`…).
 *
 * Animated Text's Rotating Words and Split Reveal build their timelines from
 * these; the entrance player (engine/props.js) turns the same names into the
 * kit's for `data-weeline-motion`. autoAlpha is one rule here: while content moves,
 * it is hidden from the pointer and from assistive tech exactly when its
 * opacity is 0.
 */

import { set } from '../kit/index.js';
import { splitVars } from './props.js';

/**
 * autoAlpha: while an animation renders, each target is hidden exactly
 * when its opacity is 0. Pass as the animation's onRender.
 *
 * @param {Element|Element[]} targets
 * @return {() => void}
 */
export function hiddenAtZero( targets ) {
    const list = [].concat( targets );
    return () => list.forEach( ( t ) => {
        if ( ! t?.style ) return;
        if ( 0 === parseFloat( t.style.opacity ) ) t.style.visibility = 'hidden';
        else if ( 'hidden' === t.style.visibility ) t.style.removeProperty( 'visibility' );
    } );
}

/**
 * A pose in the attribute language's names, as the kit's.
 *
 * @param {Object} vars `autoAlpha`, `rotationX`, `transformOrigin`…
 * @return {{ pose: Object, drawing: Object, alpha: boolean }}
 *         drawing: pivot / perspective, set rather than animated;
 *         alpha:   it states autoAlpha (visibility follows opacity).
 */
export function kitPose( vars = {} ) {
    const v = { ...vars };
    const alpha = 'autoAlpha' in v;
    if ( alpha ) {
        v.opacity = v.autoAlpha;
        delete v.autoAlpha;
    }
    const { pose } = splitVars( v );
    const drawing = {};
    [ 'transformOrigin', 'perspective' ].forEach( ( k ) => {
        if ( k in pose ) {
            drawing[ k ] = pose[ k ];
            delete pose[ k ];
        }
    } );
    return { pose, drawing, alpha };
}

/**
 * One move on a kit timeline: `targets` from `from` to `rest`. With `from`
 * given it is written at once — a timeline step draws its start pose only on
 * its first frame, and the targets may already be showing. With autoAlpha on
 * either side, the targets are hidden from the pointer exactly at opacity 0.
 *
 * @param {Object}            tl      A kit timeline.
 * @param {Element|Element[]} targets
 * @param {Object|null}       from    The start pose, or null to go from where they are.
 * @param {Object}            rest    The end pose.
 * @param {Object}            params  duration, ease, delay…
 * @param {number}            at      When on the timeline.
 */
export function addMove( tl, targets, from, rest, params, at ) {
    const list = [].concat( targets ).filter( Boolean );
    if ( ! list.length ) return;
    const end = kitPose( rest );
    const step = { ...params };
    if ( end.alpha || ( from && 'autoAlpha' in from ) ) step.onRender = hiddenAtZero( list );
    if ( from ) {
        const start = kitPose( from );
        if ( Object.keys( start.drawing ).length ) set( list, start.drawing );
        set( list, start.pose );
        if ( start.alpha ) hiddenAtZero( list )();
        Object.keys( end.pose ).forEach( ( k ) => { step[ k ] = k in start.pose ? { from: start.pose[ k ], to: end.pose[ k ] } : end.pose[ k ]; } );
    } else {
        if ( Object.keys( end.drawing ).length ) set( list, end.drawing );
        Object.assign( step, end.pose );
    }
    tl.add( list, step, at );
}
