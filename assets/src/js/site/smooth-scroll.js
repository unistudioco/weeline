/**
 * Optional Lenis smooth scrolling.
 *
 * Off by default; turned on with the `smooth_scroll` setting (Site\SiteMotion),
 * surfaced on window.weeline.config.smoothScroll. Honors
 * prefers-reduced-motion and never runs inside the Elementor editor canvas.
 *
 * Lenis is dynamically imported, so when the setting is off the library is
 * never fetched. When on, Lenis runs on the motion kit's frame loop
 * (adoptLenis): the smooth scroll, every animation and every scroll scene
 * advance in the same frame. It is exposed on window.weeline.lenis so
 * offcanvas/modal components can stop()/start() it, and announced with
 * `weeline:lenis` for anything that wants to listen to its scroll.
 */

import { adoptLenis } from '../kit/index.js';

/**
 * Start smooth scrolling when the site asks for it.
 *
 * @param {{ smoothScroll?: boolean, smoothScrollLerp?: string|number }} [cfg] window.weeline.config.
 * @return {Promise<void>}
 */
export async function initSmoothScroll( cfg = window.weeline?.config || {} ) {
    if ( ! cfg.smoothScroll ) return;
    if ( window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches ) return;
    if ( document.body?.classList.contains( 'elementor-editor-active' ) ) return;
    if ( window.weeline?.lenis ) return; // already initialised

    const { default: Lenis } = await import( 'lenis' );

    // Scroll Smoothness arrives already mapped to Lenis's 0–1 scale
    // (SiteMotion::smooth_scroll_lerp()); 0.1 is the long-standing default and
    // the fallback when the setting is absent.
    const lerp = Number( cfg.smoothScrollLerp ) || 0.1;

    // A textarea scrolls itself. Lenis takes every wheel event for the page otherwise,
    // so a long message could not be scrolled at all.
    const lenis = new Lenis( { lerp, smoothWheel: true, prevent: ( node ) => 'TEXTAREA' === node.nodeName } );

    document.documentElement.classList.add( 'lenis' );
    // A theme may set `html { scroll-behavior: smooth }`, which fights Lenis —
    // Lenis must own the scroll animation, so revert to instant native behavior.
    document.documentElement.style.scrollBehavior = 'auto';

    adoptLenis( lenis );

    window.weeline = window.weeline || {};
    window.weeline.lenis = lenis;
    document.dispatchEvent( new CustomEvent( 'weeline:lenis', { detail: lenis } ) );
}
