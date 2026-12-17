/**
 * Layout animation: record where children are, change the layout (filter,
 * sort, show/hide), then animate everything from its old place to its new one.
 * Used by Gallery and Smart Loops filtering.
 *
 *     const layout = layoutOf( grid );
 *     layout.record();
 *     items.forEach( ( it ) => it.hidden = ! matches( it ) );
 *     layout.animate( { duration: 0.5, ease: 'smooth', stagger: 0.03 } );
 */
import { createLayout, stagger as animeStagger } from 'animejs';
import { ease } from './ease.js';
import { startClock } from './clock.js';

/** An enter / leave state: its properties, and its own timing if it has one. */
function state( o ) {
    const { duration, ease: e, delay, stagger, ...props } = o;
    return {
        ...props,
        ...( undefined !== duration ? { duration } : {} ),
        ...( undefined !== e ? { ease: ease( e ) } : {} ),
        ...( stagger ? { delay: animeStagger( stagger, { start: delay ?? 0 } ) } : ( undefined !== delay ? { delay } : {} ) ),
    };
}

/**
 * @param {Element} root
 * @param {{ children?: string, properties?: string[] }} [options] children: selector of the animated children.
 */
export function layoutOf( root, options = {} ) {
    const layout = createLayout( root, { ...( options.children ? { children: options.children } : {} ), ...( options.properties ? { properties: options.properties } : {} ) } );
    return {
        record: () => layout.record(),
        /**
         * @param {{ duration?: number, ease?: string, stagger?: number, enter?: Object, leave?: Object, onComplete?: Function }} [o]
         *        enter / leave: the state new items come from and removed items
         *        go to (e.g. { opacity: 0, scale: 0.9 }), each optionally with
         *        its own duration, ease, delay and stagger — items arriving
         *        later and softer than the ones moving, say.
         * @return {Object} The animation (a timeline: complete(), cancel()…).
         */
        animate( o = {} ) {
            startClock();
            return layout.animate( {
                duration: o.duration ?? 0.5,
                ease: ease( o.ease ?? 'smooth' ),
                ...( o.stagger ? { delay: animeStagger( o.stagger ) } : {} ),
                ...( o.enter ? { enterFrom: state( o.enter ) } : {} ),
                ...( o.leave ? { leaveTo: state( o.leave ) } : {} ),
                ...( o.onComplete ? { onComplete: o.onComplete } : {} ),
            } );
        },
        revert: () => layout.revert(),
    };
}
