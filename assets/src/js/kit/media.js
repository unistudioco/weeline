/**
 * Build something only while a media query matches, and take it down when it
 * stops matching (the per-breakpoint "Animate on" settings).
 *
 *     const stop = whenMedia( '(min-width: 1025px)', () => {
 *         const s = scene( … );
 *         return () => s.kill();     // the teardown
 *     } );
 */

/**
 * @param {string}                                  query
 * @param {() => ( (() => void) | {revert?: Function, kill?: Function} | void )} build
 * @return {() => void} Stop watching and tear down.
 */
export function whenMedia( query, build ) {
    const mq = window.matchMedia( query );
    let teardown = null;
    const down = () => {
        if ( ! teardown ) return;
        if ( 'function' === typeof teardown ) teardown();
        else teardown.revert?.() ?? teardown.kill?.();
        teardown = null;
    };
    const sync = () => {
        if ( mq.matches && ! teardown ) teardown = build() || ( () => {} );
        else if ( ! mq.matches ) down();
    };
    sync();
    mq.addEventListener( 'change', sync );
    return () => {
        mq.removeEventListener( 'change', sync );
        down();
    };
}
