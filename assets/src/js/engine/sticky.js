/**
 * Sticky on the motion kit (G2, slice 2): `data-weeline-sticky`.
 *
 * Keeps an element fixed in the viewport while scrolling, released at a
 * boundary. Config from PHP (Module::sticky_value()):
 *   offset      px gap below the viewport top it sticks at
 *   offsetUp    optional second gap it glides to while scrolling up (offset
 *               applies scrolling down): tracks a reveal-on-scroll header
 *   boundary    CSS selector for a custom end element (absent: its parent)
 *   boundaryEnd 'top' hands off when the boundary reaches the pin line;
 *               otherwise it pins THROUGH the boundary (element bottom meets
 *               the boundary's bottom)
 *   pinSpacing  true reserves the pinned length in the page; false (a sidebar) doesn't
 *   zIndex      z-index while pinned and once released at the end (default 10:
 *               above content, below the header)
 *   media       only while this query matches
 *
 * Frontend + Preview only, never the editor canvas: it isn't started by the
 * editor's scoped re-init (a pinned element is the one being edited).
 *
 * Measured in page order with every other scene (kit/scroll.js), so a
 * Sticky below a horizontal track starts where it really is. The earlier engine's pin
 * measured it before the track's spacer existed and pinned ~900 px early,
 * outside its container (found in M1).
 */
import { scene, to, kill, whenMedia, queueRefresh } from '../kit/index.js';
import { parseMotionAttr } from './dsl.js';
import { outsideCopies, killTransition, adminBarFixedHeight, queryOne, eachSafely } from './dom.js';

const STICKY_Z = 10;

// Scroll distance (px) near either end of the pin within which the scroll-up
// shift unwinds back to the main offset, so the element settles to its anchor
// before releasing (a glide, not a snap).
const UNWIND = 350;

// Content that changes height after measuring (a Table of Contents built late,
// Read More opening, a late image) leaves the release point stale. Each Sticky
// watches its content and boundary, and a real change queues one re-measure.
// Its children are watched, not itself: while pinned its own box is locked.
function watchHeights( targets, onChange ) {
    if ( 'undefined' === typeof ResizeObserver || ! targets.length ) return () => {};
    const last = new WeakMap();
    const observer = new ResizeObserver( ( entries ) => {
        let changed = false;
        entries.forEach( ( entry ) => {
            const height = entry.borderBoxSize?.[ 0 ]?.blockSize ?? entry.contentRect.height;
            const before = last.get( entry.target );
            last.set( entry.target, height );
            if ( undefined !== before && Math.abs( height - before ) > 1 ) changed = true;
        } );
        if ( changed ) onChange();
    } );
    targets.forEach( ( t ) => observer.observe( t ) );
    return () => observer.disconnect();
}

function build( el, config ) {
    const parent = el.parentElement;
    killTransition( el );

    const offset = Number( config.offset ) || 0;
    const offsetUp = undefined !== config.offsetUp ? Number( config.offsetUp ) : null;
    const dual = null !== offsetUp && offsetUp !== offset;
    const line = () => offset + adminBarFixedHeight();

    let end;
    // A boundary that is not valid CSS finds nothing: it sticks within its parent.
    const boundary = config.boundary ? queryOne( document, config.boundary ) : null;
    let endTrigger;
    if ( boundary && 'top' === config.boundaryEnd ) {
        endTrigger = boundary;
        end = () => `top top+=${ line() }`;
    } else {
        const container = boundary || parent;
        end = () => {
            if ( ! container ) return '+=0';
            // Its own box, measured unpinned: the spacer holds its place.
            const host = el.closest( '.weeline-pin-spacer' ) || el;
            return '+=' + Math.max( 0, container.getBoundingClientRect().bottom - host.getBoundingClientRect().bottom );
        };
    }

    // Scrolling up, glide to the second offset; near either end of the pin,
    // back to the main one.
    let glide = null;
    let target = 'down';
    const proxy = { shift: 0 };
    const glideTo = ( sc, direction ) => {
        if ( direction === target ) return;
        target = direction;
        if ( glide ) kill( proxy );
        glide = to( proxy, {
            shift: 'up' === direction ? offsetUp - offset : 0,
            duration: 0.35,
            ease: 'power2.out',
            onUpdate: () => sc.shiftPin( proxy.shift ),
        } );
    };

    const sc = scene( {
        trigger: el,
        pin: true,
        pinSpacing: true === config.pinSpacing,
        start: () => `top top+=${ line() }`,
        end,
        endTrigger,
        zIndex: undefined !== config.zIndex ? config.zIndex : STICKY_Z,
        markers: !! config.markers,
        onUpdate: dual ? ( self ) => {
            if ( ! self.isActive ) return;
            const y = window.scrollY;
            const nearEdge = ( y - self.start ) < UNWIND || ( self.end - y ) < UNWIND;
            glideTo( self, -1 === self.direction && ! nearEdge ? 'up' : 'down' );
        } : undefined,
        onToggle: dual ? ( self ) => {
            if ( self.isActive ) return;
            kill( proxy );
            proxy.shift = 0;
            target = 'down';
            self.shiftPin( 0 );
        } : undefined,
    } );

    const unwatch = watchHeights( [ ...el.children, boundary || parent ].filter( Boolean ), queueRefresh );

    return () => {
        unwatch();
        kill( proxy );
        sc.kill();
        queueRefresh();
    };
}

/**
 * Start every Sticky in `root`. Called only from the page-wide start, never
 * the editor's scoped re-init.
 *
 * @param {Document|Element} [root]
 */
export function initSticky( root = document ) {
    eachSafely( Array.from( root.querySelectorAll( '[data-weeline-sticky]' ) ), 'sticky', ( el ) => {
        if ( ! outsideCopies( root )( el ) || el._weelineStickyStop ) return;
        const config = parseMotionAttr( el.getAttribute( 'data-weeline-sticky' ) );
        el._weelineStickyStop = config.media
            ? whenMedia( String( config.media ), () => build( el, config ) )
            : build( el, config );
    } );
}

/** Tear down every Sticky in `root`. */
export function destroySticky( root = document ) {
    const nodes = Array.from( root.querySelectorAll?.( '[data-weeline-sticky]' ) || [] );
    if ( root.matches?.( '[data-weeline-sticky]' ) ) nodes.unshift( root );
    nodes.forEach( ( el ) => {
        el._weelineStickyStop?.();
        delete el._weelineStickyStop;
    } );
}
