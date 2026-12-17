/**
 * Text effects that change the characters themselves (Animated Text's scramble).
 *
 *     scramble( el, { text: 'New words', duration: 1.2 } );
 */
import { animate, scrambleText } from 'animejs';
import { ease } from './ease.js';
import { startClock } from './clock.js';

/**
 * Scramble `el`'s text into `text`.
 *
 * @param {Element} el
 * @param {{ text?: string, chars?: string, duration?: number, ease?: string, delay?: number, onComplete?: () => void }} [o]
 *        chars: the characters used while scrambling (Anime's sets, e.g. 'uppercase', 'A-Z0-9').
 */
export function scramble( el, o = {} ) {
    startClock();
    return animate( el, {
        innerHTML: scrambleText( { ...( o.text !== undefined ? { text: o.text } : {} ), ...( o.chars ? { chars: o.chars } : {} ) } ),
        duration: o.duration ?? 1,
        delay: o.delay ?? 0,
        ease: ease( o.ease ?? 'linear' ),
        ...( o.onComplete ? { onComplete: o.onComplete } : {} ),
    } );
}

/**
 * The same scramble as a step for a timeline (`tl.add( el, scrambleStep( … ), at )`),
 * so it pauses, resumes and is cancelled with everything else on it.
 *
 * @param {{ text?: string, chars?: string, duration?: number, ease?: string }} [o]
 * @return {Object} Animation params.
 */
export function scrambleStep( o = {} ) {
    return {
        innerHTML: scrambleText( { ...( o.text !== undefined ? { text: o.text } : {} ), ...( o.chars ? { chars: o.chars } : {} ) } ),
        duration:  o.duration ?? 1,
        ease:      ease( o.ease ?? 'linear' ),
    };
}
