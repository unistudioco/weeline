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
import { timeline, set, splitText, whenMedia, onFrame } from '../kit/index.js';
import { parseMotionAttr } from './dsl.js';
import { queryScoped, resolveTarget, killTransition, splitTarget, queryOne, closestOne, eachSafely } from './dom.js';
import { entranceParams, clearPose } from './props.js';
import { createPlayer } from './player.js';
import { hasArrived, isEntering } from './arrivals.js';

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

/** The start pose in an animation's params: what each `from` says. */
const startPose = ( params ) => Object.fromEntries( Object.entries( params ).filter( ( [ , v ] ) => v && 'object' === typeof v && 'from' in v ).map( ( [ k, v ] ) => [ k, v.from ] ) );

const TIMING = new Set( [ 'duration', 'delay', 'ease', 'composition' ] );

/** Whether two of the steps move the same property of the same element. */
function stepsMeet( steps ) {
    const seen = new Map();
    return steps.some( ( { targets, params } ) => [].concat( targets ).some( ( target ) => {
        const before = seen.get( target ) || new Set();
        const mine = Object.keys( params ).filter( ( k ) => ! TIMING.has( k ) );
        const meets = mine.some( ( k ) => before.has( k ) );
        mine.forEach( ( k ) => before.add( k ) );
        seen.set( target, before );
        return meets;
    } ) );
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
    let entering = []; // the targets an entrance moves too, when the timeline is built
    const make = () => {
        let previousStart = 0;
        const steps = configs.map( ( config ) => {
            const targets = targetsOf( config );
            killTransition( targets );
            const positioned = undefined !== config.position && '' !== config.position && null !== config.position;
            const delay = Number( config.delay ) || 0;
            // Starts with the animation before (as before: '<'), its Delay after it.
            const start = positioned ? Number( config.position ) || 0 : previousStart + delay;
            const { params, drawing } = entranceParams( positioned ? config : { ...config, delay: 0 }, el );
            delete params.autoplay;
            previousStart = start + ( positioned ? delay : 0 ); // where it really begins
            return { targets, params, drawing, start };
        } );
        entering = steps.flatMap( ( { targets } ) => targets ).filter( isEntering );
        // 'replace', the kit's rule on a timeline, lets a later step carry on
        // from an earlier one, but it also cuts short whatever else moves the
        // same property: the element's own entrance in a Timeline (Q-163). So
        // only where two steps do follow one another.
        tl = timeline( { autoplay: false, defaults: { composition: stepsMeet( steps ) ? 'replace' : 'none' } } );
        steps.forEach( ( { targets, params, drawing, start } ) => {
            if ( Object.keys( drawing ).length ) set( targets, drawing );
            tl.add( targets, params, start );
            // The earlier engine drew a `from` at once, so the element waits in it.
            const pose = startPose( params );
            if ( Object.keys( pose ).length ) set( targets, pose );
        } );
        player.attach( tl );
    };

    // An element still on its way in stands in its entrance's pose, not at
    // rest: the timeline, which goes back to the values it was built on, is
    // then built when it first plays, and plays once the entrance is over
    // (Q-163). One with a start pose of its own (Hidden Until Triggered)
    // needs that pose now, and never waits.
    const posed = configs.some( ( config ) => Object.keys( startPose( entranceParams( config, el ).params ) ).length );
    const arrived = () => posed || configs.every( ( config ) => 'split' === config.type || hasArrived( resolveTarget( el, config, false ) ) );
    const begin = () => {
        // A hover's start pose is written while it is built: one that fails part
        // way must not leave the element waiting in it with nothing to play it.
        try {
            make();
        } catch ( error ) {
            tl?.revert();
            tl = null;
            splits.splice( 0 ).forEach( ( s ) => s.split.release() );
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
    };
    if ( arrived() ) begin();

    // Frames are only watched between a hover or click and the end of the entrance.
    let stopWaiting = null;
    let broken = false;
    const forget = () => {
        stopWaiting?.();
        stopWaiting = null;
    };
    const play = () => {
        forget();
        if ( broken ) return;
        if ( ! arrived() ) {
            stopWaiting = onFrame( () => arrived() && play() );
            return;
        }
        try {
            if ( ! tl ) begin();
        } catch ( error ) {
            broken = true; // said once, as at the start (eachSafely)
            // eslint-disable-next-line no-console
            console.error( 'Weeline: an interaction failed', error );
            return;
        }
        player.play();
    };
    const back = () => {
        if ( stopWaiting ) forget();
        else if ( tl ) player.reverse();
    };

    const host = triggerHost( el, configs[ 0 ] || {} );
    const listeners = [];
    const bind = ( event, handler ) => {
        host.addEventListener( event, handler );
        listeners.push( [ event, handler ] );
    };

    if ( 'hover' === triggerType ) {
        bind( 'mouseenter', play );
        bind( 'mouseleave', back );
    } else if ( 'click' === triggerType ) {
        let played = false;
        bind( 'click', () => {
            if ( played && ! tl?.reversed ) {
                back();
                played = false;
            } else {
                play();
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
        forget();
        tl?.revert();
        // The revert puts back what was inline when it was built: at rest, but
        // the entrance's. One torn down before this left nothing, so nothing stays.
        clearPose( entering.filter( ( target ) => ! isEntering( target ) ) );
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
