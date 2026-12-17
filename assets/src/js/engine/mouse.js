/**
 * Weeline — Mouse effects (Interaction tab).
 *
 *   data-weeline-mouse="track: true; trackDir: with; trackStrength: 24;
 *                  trackRel: parent; trackSmooth: 0.6;
 *                  tilt: true; tiltMax: 10; tiltScale: 1.03; tiltSpeed: 0.4;
 *                  tiltGlare: true; tiltDepth: .some-child;
 *                  magnet: true; magnetStrength: 0.4; magnetReach: 60"
 *
 * Written by Elementor\InteractionTab::mouse_value(), already cleared of whatever
 * a pin or another layer owns (Elementor\Conflicts), so the three can run
 * together on one element:
 *
 *   Mouse Track  drifts with (or against) the pointer, measured over this
 *                element, its parent container, or the whole page — so the
 *                shapes in a hero react together while the pointer crosses it.
 *   3D Tilt      leans toward the pointer, with an optional glare and depth
 *                layers that drift the other way (the Omnivo creative tilt).
 *   Magnetic     pulled toward the pointer once it comes within reach, and
 *                let go on leave.
 *
 * Off on touch screens — a motion that follows a finger fights the page's
 * scrolling — and for visitors who prefer less motion.
 *
 * On the motion kit (G2, slice 6): each effect is a follower (values gliding
 * toward the pointer without a new animation per move).
 *
 * Loaded only on a page that has `data-weeline-mouse` (engine/index.js imports it
 * when the first one turns up), so other pages never download it.
 */
import { follower, set, whenMedia } from '../kit/index.js';
import { parseModuleAttr } from './dsl.js';
import { queryAll, eachSafely } from './dom.js';

const registry = new Map();

const finePointer = () => window.matchMedia?.( '(hover: hover) and (pointer: fine)' ).matches ?? false;
const reducedMotion = () => window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ?? false;

/** The area the pointer is measured over, for Mouse Track. */
function trackArea( el, rel ) {
    if ( 'page' === rel ) return window;
    if ( 'element' === rel ) return el;

    return el.parentElement?.closest( '.e-con' ) || el.parentElement || el;
}

/** Where the pointer sits in `area`, from -0.5 to 0.5 on each axis. */
function relativePointer( area, e ) {
    const r = area === window
        ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
        : area.getBoundingClientRect();

    return {
        x: ( e.clientX - r.left ) / Math.max( 1, r.width ) - 0.5,
        y: ( e.clientY - r.top ) / Math.max( 1, r.height ) - 0.5,
    };
}

function listen( record, target, event, handler, options ) {
    target.addEventListener( event, handler, options );
    record.cleanup.push( () => target.removeEventListener( event, handler, options ) );
}

function track( el, cfg, record ) {
    const strength = Number( cfg.trackStrength ) || 24;
    const sign     = 'against' === cfg.trackDir ? -1 : 1;
    const smooth   = cfg.trackSmooth !== undefined ? Number( cfg.trackSmooth ) : 0.6;
    const area     = trackArea( el, cfg.trackRel );

    const f = follower( el, [ 'x', 'y' ], { duration: smooth, ease: 'power3.out' } );
    record.cleanup.push( () => f.revert() );

    listen( record, area === window ? window : area, 'pointermove', ( e ) => {
        const p = relativePointer( area, e );
        f.to( 'x', p.x * 2 * strength * sign );
        f.to( 'y', p.y * 2 * strength * sign );
    }, { passive: true } );

    if ( area !== window ) {
        listen( record, area, 'pointerleave', () => { f.to( 'x', 0 ); f.to( 'y', 0 ); } );
    }
}

function tilt( el, cfg, record ) {
    const max   = Number( cfg.tiltMax ) || 10;
    const scale = cfg.tiltScale !== undefined ? Number( cfg.tiltScale ) : 1.03;
    const speed = cfg.tiltSpeed !== undefined ? Number( cfg.tiltSpeed ) : 0.4;

    // 3D depth for the lean: set, not animated (it comes first in the transform).
    const depth = set( el, { perspective: 1000 } );
    record.cleanup.push( () => depth?.revert?.() );

    const props = [ 'rotateX', 'rotateY' ].concat( 1 !== scale ? [ 'scale' ] : [] );
    const f = follower( el, props, { duration: speed, ease: 'power3.out' } );
    record.cleanup.push( () => f.revert() );

    // Depth layers drift twice the angle, the other way — Omnivo's tilt-inner.
    const layers = cfg.tiltDepth ? queryAll( el, String( cfg.tiltDepth ) ) : [];
    const lf     = layers.length ? follower( layers, [ 'x', 'y' ], { duration: speed, ease: 'power3.out' } ) : null;
    if ( lf ) record.cleanup.push( () => lf.revert() );

    let glare = null;

    if ( false !== cfg.tiltGlare ) {
        glare = document.createElement( 'span' );
        glare.className = 'weeline-tilt-glare';
        glare.setAttribute( 'aria-hidden', 'true' );
        el.classList.add( 'weeline-tilt' );
        el.appendChild( glare );
        record.cleanup.push( () => { glare.remove(); el.classList.remove( 'weeline-tilt' ); } );
    }

    listen( record, el, 'pointermove', ( e ) => {
        const p = relativePointer( el, e );

        f.to( 'rotateX', -p.y * max * 2 );
        f.to( 'rotateY', p.x * max * 2 );
        if ( 1 !== scale ) f.to( 'scale', scale );
        if ( lf ) { lf.to( 'x', p.x * -max * 2 ); lf.to( 'y', p.y * -max * 2 ); }

        if ( glare ) {
            glare.style.setProperty( '--weeline-tilt-glare-x', `${ ( p.x + 0.5 ) * 100 }%` );
            glare.style.setProperty( '--weeline-tilt-glare-y', `${ ( p.y + 0.5 ) * 100 }%` );
        }
    }, { passive: true } );

    listen( record, el, 'pointerleave', () => {
        f.to( 'rotateX', 0 );
        f.to( 'rotateY', 0 );
        if ( 1 !== scale ) f.to( 'scale', 1 );
        if ( lf ) { lf.to( 'x', 0 ); lf.to( 'y', 0 ); }
    } );
}

/**
 * What Magnetic pulls. A widget's wrapper spans its whole column, so pulling
 * it would drag a full-width box from its centre, far from the button you
 * see: on a widget it is the visible control inside — a button, an icon, a
 * link, an image — and on a Container the Container itself.
 */
const MAGNET_TARGETS = '.elementor-button, .elementor-icon, .elementor-social-icon, a[href], button, img, svg';

function magnetTarget( el ) {
    if ( el.classList.contains( 'e-con' ) ) return el;

    return el.querySelector( MAGNET_TARGETS ) || el;
}

// The pull glides; the release springs back. Both on every move: a follower
// keeps a move's duration and ease for the next one.
const PULL = { duration: 0.6, ease: 'power3.out' };
const RELEASE = { duration: 0.9, ease: 'elastic.out(1, 0.4)' };

function magnet( el, cfg, record ) {
    const strength = Number( cfg.magnetStrength ) || 0.4;
    const reach    = cfg.magnetReach !== undefined ? Number( cfg.magnetReach ) : 60;
    const target   = magnetTarget( el );

    if ( target !== el ) {
        target.style.transition = 'none';
        record.cleanup.push( () => { target.style.transition = ''; } );
    }

    const f = follower( target, [ 'x', 'y' ], PULL );
    record.cleanup.push( () => f.revert() );

    let pulled = false;

    // Measured against the element's resting box, so its own pull never moves
    // the target it is pulled toward.
    listen( record, window, 'pointermove', ( e ) => {
        const r  = target.getBoundingClientRect();
        const ox = Number( f.get( 'x' ) ) || 0;
        const oy = Number( f.get( 'y' ) ) || 0;
        const cx = r.left - ox + r.width / 2;
        const cy = r.top - oy + r.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;

        const inside = Math.abs( dx ) < r.width / 2 + reach && Math.abs( dy ) < r.height / 2 + reach;

        if ( inside ) {
            pulled = true;
            f.to( 'x', dx * strength, PULL );
            f.to( 'y', dy * strength, PULL );
        } else if ( pulled ) {
            pulled = false;
            f.to( 'x', 0, RELEASE );
            f.to( 'y', 0, RELEASE );
        }
    }, { passive: true } );
}

function build( el, cfg ) {
    const record = { cleanup: [] };

    // These effects own this element's transform now; Elementor's own
    // `transition: transform` would ease every frame a second time.
    el.style.transition = 'none';

    const teardown = () => {
        record.cleanup.slice().reverse().forEach( ( fn ) => fn() );
        el.style.transition = '';
    };

    // One effect that fails must not leave the others' listeners and styles behind.
    try {
        if ( cfg.track ) track( el, cfg, record );
        if ( cfg.tilt ) tilt( el, cfg, record );
        if ( cfg.magnet ) magnet( el, cfg, record );
    } catch ( error ) {
        teardown();
        throw error;
    }

    return teardown;
}

export function init( root = document ) {
    if ( ! finePointer() || reducedMotion() ) return;

    const scope = root === document ? document : root;
    const nodes = Array.from( scope.querySelectorAll( '[data-weeline-mouse]' ) );
    if ( root !== document && root.matches?.( '[data-weeline-mouse]' ) ) nodes.unshift( root );

    eachSafely( nodes, 'mouse', ( el ) => {
        if ( registry.has( el ) ) return;

        const cfg = parseModuleAttr( el.getAttribute( 'data-weeline-mouse' ) );

        // "Turn off on mobile": build only while the device query matches, and
        // tear down when it stops — the same convention as every motion type.
        registry.set( el, cfg.media ? whenMedia( String( cfg.media ), () => build( el, cfg ) ) : build( el, cfg ) );
    } );
}

export function destroy( root = document ) {
    registry.forEach( ( teardown, el ) => {
        if ( root !== document && root !== el && ! root.contains?.( el ) ) return;

        teardown();
        registry.delete( el );
    } );
}
