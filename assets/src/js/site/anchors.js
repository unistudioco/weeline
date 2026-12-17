/**
 * Weeline — smooth anchor links (the `smooth_anchors` setting).
 *
 * A link to a section of the same page glides there and stops below the
 * sticky header, instead of jumping (Lenis turns the browser's own smooth
 * scrolling off) or tucking the heading under the header (the browser's own
 * never knows the header is there).
 *
 * The offset is the `smooth_anchors_offset` setting when set, otherwise the
 * height of the fixed or sticky header measured at the moment of the click —
 * so it follows a header that shrinks once the page has scrolled. Uses Lenis
 * when smooth scrolling is on, the motion kit's scroll otherwise (a visitor's
 * own scroll takes over at once). Visitors who prefer less motion still get
 * the offset, without the glide.
 *
 * The header is the theme's: the page's first <header>. Its bar is the
 * element Weeline's Sticky pinned inside it, if any (headerBar()).
 */
import { scrollToTarget } from '../kit/index.js';
import { adminBarOffset } from '../engine/dom.js';

/** The site header: the theme's first <header> in the page. */
const HEADER = 'header';

/** What Weeline's Sticky pins (engine/sticky.js). */
const STICKY_BAR = '[data-weeline-sticky]';

/**
 * The box that is the header's bar: the element pinned inside the header
 * when Sticky was put on a part of it (the main bar under a topbar),
 * otherwise the header itself. The header element then stays in the flow and
 * scrolls away, so measuring it would report a box that is off-screen.
 *
 * @param {HTMLElement} header
 * @return {HTMLElement}
 */
function headerBar( header ) {
    return header.querySelector( STICKY_BAR ) ?? header;
}

/**
 * How much of the top of the screen is covered while the target is in view:
 * the admin bar, plus the header's bar when it is pinned there.
 *
 * The BAR rather than the header (a Sticky pins a descendant while the
 * header scrolls away), and judged against the admin bar's bottom rather
 * than 0, which a header pinned below the admin bar never reaches.
 */
function headerOffset() {
    const header = document.querySelector( HEADER );
    const top    = adminBarOffset();

    if ( ! header ) return top;

    const bar  = headerBar( header );
    const rect = bar.getBoundingClientRect();
    const pos  = getComputedStyle( bar ).position;

    return ( 'fixed' === pos || 'sticky' === pos ) && rect.top <= top ? top + rect.height : top;
}

/**
 * Make same-page anchor links glide to their target.
 *
 * @param {{ offset?: number|null }} [cfg] window.weeline.config.anchors.
 */
export function initAnchors( cfg = {} ) {
    const fixed   = Number.isFinite( Number( cfg.offset ) ) && '' !== cfg.offset && null !== cfg.offset ? Number( cfg.offset ) : null;
    const instant = window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches;

    document.addEventListener( 'click', ( e ) => {
        // The browser's own ways of opening a link elsewhere (a new tab or window, a download) are left alone.
        if ( e.defaultPrevented || 0 !== e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) return;

        const link = e.target.closest?.( 'a[href*="#"]' );
        if ( ! link ) return;

        // Read as attributes: an <a> inside an SVG has no string .target.
        const target_window = link.getAttribute( 'target' );
        if ( ( target_window && '_self' !== target_window.toLowerCase() ) || link.hasAttribute( 'download' ) ) return;

        let url;

        try {
            url = new URL( link.href?.baseVal ?? link.href, window.location.href ); // An SVG link's href is an object holding the text.
        } catch ( err ) {
            return;
        }

        // The same page: address and query string. `?b=2#section` while on `?a=1` is another page, and navigates.
        if ( url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.search !== window.location.search || ! url.hash || '#' === url.hash ) return;
        // A tab's own link switches the tab; it is not a jump.
        if ( link.matches( '[role="tab"]' ) ) return;

        let target;

        try {
            target = document.querySelector( decodeURIComponent( url.hash ) );
        } catch ( err ) {
            return;
        }

        if ( ! target ) return;

        e.preventDefault();

        const offset = null !== fixed ? fixed : headerOffset();
        const top    = target.getBoundingClientRect().top + window.scrollY - offset;
        const lenis  = window.weeline?.lenis;

        if ( lenis ) {
            lenis.scrollTo( top, { immediate: instant, duration: 1.2 } );
        } else if ( instant ) {
            window.scrollTo( 0, top );
        } else {
            scrollToTarget( top, { duration: 1, ease: 'power3.inOut' } );
        }

        history.pushState( null, '', url.hash );
    } );
}
