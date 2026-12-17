/**
 * Interactions on the motion kit (G2, slice 6): `data-weeline-trigger` with
 * its own animation in `data-weeline-trigger-anim` (Motion\InteractionTab).
 *
 * Hover plays the animation forward on enter and back on leave; Click plays
 * it, and a second click plays it back. Same behaviour as the earlier engine's
 * initInteractionTriggers():
 * - one or several animations (`[ {…}, {…} ]`) on one timeline, each starting
 *   with the one before (its own Sequence Position wins), its Delay after it —
 *   counted once (the earlier engine counted it twice: 0.4 s waited 0.8 s);
 * - each can split text (`type: 'split'`) or aim at a child (Target Selector);
 * - Triggered By: the element, its parent container, or a custom selector
 *   (the nearest ancestor that matches, then the first on the page);
 * - `media`: only while the device query matches;
 * - in the editor the same node is re-initialised after every control change:
 *   the old interaction is torn down first, never stacked.
 *
 * A Timeline's own hover / click is motion/timelines.js's (`on:`).
 */
import { timeline, set, splitText, whenMedia } from '../kit/index.js';
import { parseMotionAttr } from './dsl.js';
import { queryScoped, resolveTarget, killTransition, splitTarget, queryOne, closestOne, eachSafely } from './dom.js';
import { entranceParams } from './props.js';
import { createPlayer } from './player.js';

const TRIGGER = '[data-weeline-trigger]';

const splitType = ( config ) => {
    const type = config.splitType || config.type;
    return 'split' === type || ! type ? 'words,lines' : type;
};

/** The element whose hover / click plays an interaction. */
function triggerHost( el, config ) {
    // A selector that is not valid CSS finds nothing: the element is its own trigger.
    if ( config.trigger ) return closestOne( el.parentElement, config.trigger ) || queryOne( document, config.trigger ) || el;

    if ( 'parent' === config.on ) return el.parentElement?.closest( '.e-con' ) || el.parentElement || el;

    return el;
}

function build( el, triggerType, configs ) {
    // Split targets, kept across rebuilds (a re-split rebuilds the timeline).
    const splits = [];
    const targetsOf = ( config ) => {
        if ( 'split' !== config.type ) return resolveTarget( el, config, false );
        const nodes = [].concat( resolveTarget( el, config, false ) );
        return nodes.flatMap( ( node ) => {
            let split = splits.find( ( s ) => s.node === node );
            if ( ! split ) {
                split = { node, split: splitText( splitTarget( node ), { type: splitType( config ), mask: config.mask } ) };
                splits.push( split );
            }
            return split.split.pieces();
        } );
    };

    const player = createPlayer();
    let tl = null;
    const make = () => {
        tl = timeline( { autoplay: false } );
        let previousStart = 0;
        configs.forEach( ( config ) => {
            const targets = targetsOf( config );
            killTransition( targets );
            const positioned = undefined !== config.position && '' !== config.position && null !== config.position;
            const delay = Number( config.delay ) || 0;
            // Starts with the animation before (as before: '<'), its Delay after it.
            const start = positioned ? Number( config.position ) || 0 : previousStart + delay;
            const { params, drawing } = entranceParams( positioned ? config : { ...config, delay: 0 }, el );
            delete params.autoplay;
            if ( Object.keys( drawing ).length ) set( targets, drawing );
            tl.add( targets, params, start );
            // The earlier engine drew a `from` at once, so the element waits in it.
            const pose = Object.fromEntries( Object.entries( params ).filter( ( [ , v ] ) => v && 'object' === typeof v && 'from' in v ).map( ( [ k, v ] ) => [ k, v.from ] ) );
            if ( Object.keys( pose ).length ) set( targets, pose );
            previousStart = start + ( positioned ? delay : 0 ); // where it really begins
        } );
        player.attach( tl );
    };
    // A hover's start pose is written while it is built: one that fails part
    // way must not leave the element waiting in it with nothing to play it.
    try {
        make();
    } catch ( error ) {
        tl?.revert();
        splits.forEach( ( s ) => s.split.release() );
        throw error;
    }

    let first = true;
    splits.forEach( ( s ) => s.split.effect( () => {
        if ( first ) return;
        player.snapshot();
        tl.revert();
        make();
    } ) );
    first = false;

    const host = triggerHost( el, configs[ 0 ] || {} );
    const listeners = [];
    const bind = ( event, handler ) => {
        host.addEventListener( event, handler );
        listeners.push( [ event, handler ] );
    };

    if ( 'hover' === triggerType ) {
        bind( 'mouseenter', () => player.play() );
        bind( 'mouseleave', () => player.reverse() );
    } else if ( 'click' === triggerType ) {
        let played = false;
        bind( 'click', () => {
            if ( played && ! tl.reversed ) {
                player.reverse();
                played = false;
            } else {
                player.play();
                played = true;
            }
        } );
    }

    // "Hidden Until Triggered" with "Turn off on mobile": the page's CSS hides
    // the element only while this interaction exists (weeline-reveal-gated), so where
    // the media query does not match nothing hides it. Marked here, in the same
    // pass that poses it and before the engine lifts its first-paint hold, so it
    // never shows for a frame.
    const gated = el.classList.contains( 'weeline-reveal-gated' );
    if ( gated ) el.classList.add( 'weeline-reveal-live' );

    return () => {
        listeners.forEach( ( [ event, handler ] ) => host.removeEventListener( event, handler ) );
        tl.revert();
        if ( gated ) el.classList.remove( 'weeline-reveal-live' );
        splits.forEach( ( s ) => s.split.release() );
    };
}

/**
 * Bind every interaction in `root`. A node bound before is torn down first
 * (the editor re-initialises the same node after a control change).
 *
 * @param {Document|Element} [root]
 */
export function initInteractions( root = document ) {
    eachSafely( queryScoped( root, TRIGGER ), 'interaction', ( el ) => {
        const triggerType = el.getAttribute( 'data-weeline-trigger' );
        const raw = el.getAttribute( 'data-weeline-trigger-anim' );
        if ( ! raw ) return; // a Timeline's own trigger: motion/timelines.js

        el._weelineInteractionStop?.();

        let configs = parseMotionAttr( raw );
        if ( ! Array.isArray( configs ) ) configs = [ configs ];

        // One `media` gate for all of them: they share the element.
        const media = ( configs[ 0 ] || {} ).media;
        el._weelineInteractionStop = media
            ? whenMedia( String( media ), () => build( el, triggerType, configs ) )
            : build( el, triggerType, configs );
    } );
}

/** Unbind every interaction in `root`, putting the elements back. */
export function destroyInteractions( root = document ) {
    queryScoped( root, TRIGGER ).forEach( ( el ) => {
        el._weelineInteractionStop?.();
        delete el._weelineInteractionStop;
    } );
}
