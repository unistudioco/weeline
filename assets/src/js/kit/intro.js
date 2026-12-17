/**
 * "Page intro": whether a page transition is still covering the page.
 *
 * A page transition marks `<html data-weeline-intro="pending">` in the server markup
 * and modules/page-transition.js fires `weeline:intro-done` once its overlay has
 * cleared. Entrances set to "Starts when: Page intro finished", and any entrance
 * waiting to scroll into view, hold until then. With no transition the attribute
 * is absent and they just play. A fallback timer means a failed intro script can
 * never leave the first screen hidden.
 *
 * Engine-independent: shared by every module that waits for the intro.
 */
const INTRO_FALLBACK = 6000;

/** Whether a page transition is still covering the page. */
export const introPending = () => 'pending' === document.documentElement.dataset.weelineIntro;

/**
 * Resolves once the page intro is over — at once when there is none.
 *
 * @return {Promise<void>}
 */
export function whenIntro() {
    if ( ! introPending() ) return Promise.resolve();
    return new Promise( ( resolve ) => {
        document.addEventListener( 'weeline:intro-done', () => resolve(), { once: true } );
        setTimeout( resolve, INTRO_FALLBACK );
    } );
}
