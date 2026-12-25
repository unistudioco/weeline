/**
 * Motion entrances on the motion kit (G2, slice 1).
 *
 * `data-weeline-motion` (a from / to / fromTo entrance) and `data-weeline-split`
 * (the same on split text), outside Timelines and Scroll Scenes, which still
 * build their own children until their slice moves. Same behaviour as the
 * motion engine's initStandaloneElements(), verified by scripts/motion-parity:
 *
 * - plays at once, when the page intro is over (`intro`), or when scrolled
 *   into view (`scroll`; start 'top 85%', toggle actions, scrub, pin);
 * - "scrolled into view" under a page transition starts watching the scroll
 *   only once the intro is over, so what is on screen at load plays as the
 *   page appears, not behind the cover;
 * - a clip-path reveal hands the element back unclipped once it has opened
 *   (a resting inset would crop its box-shadow), unless it replays;
 * - `media` builds it only while the query matches;
 * - split text animates its pieces, re-split when the element changes width
 *   without replaying (see player.js).
 *
 * `el._weelineEntrance` is the player: Then Loop and loop-carousel copies read it.
 */
import { scene, splitText, set, to, whenMedia, whenIntro, introPending, prefersReducedMotion } from '../kit/index.js';
import { parseMotionAttr } from './dsl.js';
import { queryScoped, resolveTarget, killTransition, splitTarget, queryOne, eachSafely, dimOf, dimRest, undimHeld } from './dom.js';
import { entranceParams, clearPose, handBackNone } from './props.js';
import { createPlayer } from './player.js';
import { atEnd, expectArrival } from './arrivals.js';

export const ENTRANCE_SELECTOR = '[data-weeline-motion], [data-weeline-split]';

const clearClip = ( targets ) => ( Array.isArray( targets ) ? targets : [ targets ] ).forEach( ( el ) => el?.style?.removeProperty( 'clip-path' ) );

/**
 * Build one element's entrance.
 *
 * @return {() => void} Teardown: puts the element back as it was.
 */
function build( child, config, isSplit ) {
    const player = createPlayer( { settles: true } );
    let dead = false;
    let split = null;
    let sc = null;
    let dimmed = false;
    let forget = null;
    const undim = () => {
        if ( dimmed ) child.style.removeProperty( 'opacity' );
        dimmed = false;
    };

    const teardown = () => {
        dead = true;
        sc?.kill();
        forget?.();
        player.animation?.revert();
        split?.release();
        child.style.removeProperty( 'visibility' );
        undim();
        delete child._weelineSplit;
        delete child._weelineEntrance;
    };

    const make = ( targets ) => {
        killTransition( targets );
        clearPose( targets );
        const { params, drawing, clips } = entranceParams( config, child );
        dimRest( child, targets, params );
        undimHeld( child, targets );
        if ( Object.keys( drawing ).length ) set( targets, drawing );
        if ( clips && ! config.toggleActions ) params.onComplete = () => clearClip( targets );
        const handBack = handBackNone( params, targets ); // before the start pose is written
        if ( handBack ) params.onRender = handBack;
        return to( targets, params ); // paused; its start pose is on the element now
    };

    // An entrance that fails part way must not leave the element in its start
    // pose (or hidden): put it back, then let the caller report it.
    try {
        if ( isSplit ) {
            let type = config.splitType || config.type;
            if ( 'split' === type || ! type ) type = 'words,lines';
            // The text element itself, not the widget wrapper (see splitTarget).
            split = splitText( splitTarget( child ), { type, mask: config.mask } );
            child._weelineSplit = split;
            split.effect( ( pieces ) => {
                // Before make(): its pose may put the element's own opacity back.
                undim();
                const anim = make( pieces );
                player.attach( anim );
                child.style.removeProperty( 'visibility' );
                // Before the next re-split reverts it: remember where it was.
                return () => {
                    player.snapshot();
                    anim.revert();
                };
            } );
            // Fonts still loading: the split (and the start pose) come a moment
            // later. Keep the text out of sight until then, never shown unposed;
            // a dimmed entrance (Dim In) waits dim, its start pose as a whole,
            // and under reduced motion (it only ever shows finished) as it is.
            if ( ! player.animation ) {
                const dim = dimOf( child );
                if ( ! dim ) {
                    child.style.visibility = 'hidden';
                } else if ( ! prefersReducedMotion() ) {
                    child.style.opacity = dim;
                    dimmed = true;
                }
            }
        } else {
            const targets = resolveTarget( child, config, false );
            player.attach( make( targets ) );
            forget = expectArrival( targets, () => atEnd( player.animation ) );
        }

        child._weelineEntrance = player;

        if ( config.scroll ) {
            const options = {
                trigger: config.trigger ? queryOne( document, config.trigger ) || child : child,
                start: config.start ?? 'top 85%',
                end: config.end,
                scrub: config.scrub,
                pin: config.pin,
                actions: config.toggleActions ?? 'play none none none',
                animation: player,
            };
            if ( ! config.scrub && introPending() ) whenIntro().then( () => { if ( ! dead ) sc = scene( options ); } );
            else sc = scene( options );
        } else if ( config.intro ) {
            whenIntro().then( () => { if ( ! dead ) player.play(); } );
        } else {
            player.play();
        }
    } catch ( error ) {
        teardown();
        throw error;
    }

    return teardown;
}

/**
 * Scroll Effects (engine/scroll-effects.js) write `data-weeline-scroll` too, but
 * they move the element alone and leave its entrance to play (PHP already
 * leaves out the properties they own, D-44). Their value starts with a row
 * name; a scroll animation of an extension (a scene that builds its own
 * children, keyframes) does not.
 */
const SCROLL_EFFECTS_VALUE = /^\s*(?:y|x|fade|blur|rot|scale|relative)\s*:/;

/** Whether an extension's scroll animation (not a Scroll Effect) holds the element. */
function inScrollScene( el ) {
    for ( let node = el; node; node = node.parentElement ) {
        if ( node.hasAttribute( 'data-weeline-scroll' ) ) {
            const value = node.getAttribute( 'data-weeline-scroll' ) || '';
            if ( ! SCROLL_EFFECTS_VALUE.test( value ) || /keyframes/.test( value ) ) return true;
        }
    }
    return false;
}

/**
 * Start every entrance in `root` (the document, or an element Elementor
 * re-rendered).
 *
 * @param {Document|Element} [root]
 */
export function initEntrances( root = document ) {
    eachSafely( queryScoped( root, ENTRANCE_SELECTOR ), 'entrance', ( child ) => {
        if ( inScrollScene( child ) || child.closest( '[data-weeline-timeline]' ) ) return;
        if ( child._weelineEntranceStop ) return; // already running: never stack

        const isSplit = child.hasAttribute( 'data-weeline-split' );
        const config = parseMotionAttr( child.getAttribute( isSplit ? 'data-weeline-split' : 'data-weeline-motion' ) );
        child._weelineEntranceStop = config.media
            ? whenMedia( String( config.media ), () => build( child, config, isSplit ) )
            : build( child, config, isSplit );
    }, ( child ) => {
        // Whatever build() could not undo (a throw before it began).
        clearPose( child );
        child.style.removeProperty( 'visibility' );
    } );
}

/**
 * Tear down every entrance in `root`, putting the elements back as they were.
 *
 * @param {Document|Element} [root]
 */
export function destroyEntrances( root = document ) {
    queryScoped( root, ENTRANCE_SELECTOR ).forEach( ( el ) => {
        el._weelineEntranceStop?.();
        delete el._weelineEntranceStop;
    } );
}
