/**
 * Weeline — Scroll Speed's lean, added on top of Scroll Effects' Skew.
 *
 * Both lean an element with the same skew when Scroll Speed's axis is the one
 * a Skew row turns (`skewX`): two animations writing one transform property
 * replace each other. So the row hands its value over: where Scroll Speed
 * runs on the element, the Skew row animates the CSS variable LEAN_BASE
 * instead (engine/scroll-effects.js), and Scroll Speed writes that value plus
 * its own lean, each frame (engine/velocity.js). The two add up.
 */
import { parseModuleAttr } from './dsl.js';

/** The variable a Skew row writes when Scroll Speed leans the same way (degrees). */
export const LEAN_BASE = '--weeline-lean-base';

/** Whether this document is the editor's canvas, where Scroll Speed never runs. */
function inCanvas() {
    try {
        return window.frameElement?.id === 'elementor-preview-iframe' || !! document.body?.classList.contains( 'elementor-editor-active' );
    } catch ( e ) {
        return false;
    }
}

/**
 * The skew Scroll Speed leans this element with, where it runs: 'skewY'
 * (its default), 'skewX', or '' (no Scroll Speed, no lean, the editor, or
 * a visitor who prefers less motion).
 *
 * @param {Element} el
 * @return {string}
 */
export function leanProp( el ) {
    const attr = el?.getAttribute?.( 'data-weeline-velocity-skew' );
    if ( ! attr || inCanvas() || window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ) return '';
    const cfg = parseModuleAttr( attr );
    const max = undefined === cfg.max ? 8 : Number( cfg.max );
    if ( ! ( max > 0 ) ) return '';
    return 'x' === String( cfg.axis ?? '' ).trim() ? 'skewX' : 'skewY';
}

/** The base a Skew row handed over (degrees), 0 when none. */
export function leanBase( el ) {
    const v = parseFloat( el.style.getPropertyValue( LEAN_BASE ) );
    return Number.isFinite( v ) ? v : 0;
}
