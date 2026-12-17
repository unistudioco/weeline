/**
 * Whether an element can actually be seen (engine-independent).
 *
 * Moved verbatim from modules/motion-engine.js (G2, slice 4). Timelines use it
 * for When Visible, and to stop a repeating sequence while out of sight.
 */

// ── Shown: whether an element can actually be seen ──────────────────────────
// Reports one of:
//   gone    not one pixel on screen — scrolled away, or inside something
//           closed with display:none or no height (a Tab panel, a folded
//           Accordion item, a closed Popup or Offcanvas)
//   hidden  on screen but inside an `inert` item: a Swapper keeps every slide
//           stacked in place and marks all but the open one inert (announcing
//           each change with `weeline:visibility`), a folded Accordion panel is too
//   near    partly on screen, not yet far enough in to count as arrived
//   shown   far enough in — the same 85% line every entrance waits for
// The observer alone cannot tell a hidden Swapper slide from the open one.
export function watchShown( el, onChange ) {
    let near = false;
    let seen = false;
    let last = '';

    const report = () => {
        let state = 'gone';
        if ( near ) state = el.closest( '[inert]' ) ? 'hidden' : ( seen ? 'shown' : 'near' );
        if ( state === last ) return;
        last = state;
        onChange( state );
    };

    // By ratio, not isIntersecting: a folded panel's content touches the
    // viewport along a zero-height edge, which counts as intersecting.
    const watch = ( rootMargin, set ) => {
        const io = new IntersectionObserver( ( entries ) => {
            set( entries[ entries.length - 1 ].intersectionRatio > 0 );
            report();
        }, { rootMargin, threshold: [ 0, 0.01 ] } );
        io.observe( el );
        return io;
    };

    const observers = [
        watch( '0px', ( value ) => { near = value; } ),
        watch( '0px 0px -15% 0px', ( value ) => { seen = value; } ),
    ];

    const onVisibility = ( event ) => {
        if ( event.target?.contains?.( el ) ) report();
    };
    document.addEventListener( 'weeline:visibility', onVisibility );

    return () => {
        observers.forEach( ( io ) => io.disconnect() );
        document.removeEventListener( 'weeline:visibility', onVisibility );
    };
}
