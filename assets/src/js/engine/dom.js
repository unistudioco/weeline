/**
 * DOM helpers shared by Weeline's runtimes (engine-independent).
 *
 * Moved verbatim from modules/motion-engine.js (G2), which imports them back
 * until the earlier engine is retired.
 */

// Descendants matching `selector`, PLUS `root` ITSELF when it matches — the
// engine is called both document-wide (root=document) and scoped to a single
// re-rendered element (root=that element, via the Elementor editor reinit
// hook). `root.querySelectorAll()` alone never returns `root`, so a scoped
// call whose attribute sits ON the scoped element (e.g. Weeline writes
// `data-weeline-motion*` onto the widget WRAPPER, which is exactly the element the
// reinit hook hands us) would be missed entirely. `document` has no `.matches`,
// so the optional-chain simply skips self there — document never self-matches.
export function queryScoped( root, selector ) {
    const nodes = Array.from( root.querySelectorAll( selector ) );
    if ( root.matches?.( selector ) ) nodes.unshift( root );
    return nodes.filter( outsideCopies( root ) );
}

// Selectors a buyer types into the panel (Target Selector, Triggered By, "stick
// within", 3D Tilt depth, SVG Draw target) reach the page as free text, and the
// browser throws a SyntaxError for one that is not valid CSS (`.card >`,
// `#1abc`, `[data-x`). Left alone that throw escapes the per-type start loop,
// so every LATER element of the type never started (an entrance among them
// could stay hidden). These helpers read a bad selector as one that matched
// nothing — the case every caller already handles — and say so once, so the
// buyer can find the typo, instead of throwing. Only a SyntaxError is read
// that way: any other error is a real bug and must stay loud.
//
// Fixed selectors the code writes itself never need these.
const warned = new Set();

function guarded( selector, run, none ) {
    const text = String( selector );
    try {
        return run( text );
    } catch ( error ) {
        if ( 'SyntaxError' !== error?.name ) throw error;
        if ( ! warned.has( text ) ) {
            warned.add( text );
            // eslint-disable-next-line no-console
            console.warn( `Weeline: "${ text }" is not a valid CSS selector; ignored.` );
        }
        return none;
    }
}

/**
 * Descendants of `root` matching a selector typed by a user; none when it is
 * not valid CSS.
 *
 * @param {Document|Element} root
 * @param {string}           selector
 * @param {string}           [shown]  What the warning names, when `selector` was reworded
 *                                    (`> .card` is queried as `:scope > .card`).
 * @return {Element[]}
 */
export function queryAll( root, selector, shown = selector ) {
    return guarded( shown, () => Array.from( root.querySelectorAll( selector ) ), [] );
}

/**
 * The first descendant of `root` matching a selector typed by a user; null when
 * nothing matches or it is not valid CSS.
 *
 * @param {Document|Element} root
 * @param {string}           selector
 * @return {Element|null}
 */
export function queryOne( root, selector ) {
    return guarded( selector, ( s ) => root.querySelector( s ), null );
}

/**
 * `el` or its nearest ancestor matching a selector typed by a user; null when
 * none does, when `el` is missing, or when it is not valid CSS.
 *
 * @param {Element|null|undefined} el
 * @param {string}                 selector
 * @return {Element|null}
 */
export function closestOne( el, selector ) {
    return el ? guarded( selector, ( s ) => el.closest( s ), null ) : null;
}

/**
 * Start `nodes` one by one so that one that throws never stops the ones after
 * it: the page is then as if that element had no motion. What it printed and
 * the reason stay in the console. `rescue` puts the failed element back to how
 * the page has it (an entrance must never be left in its start pose).
 *
 * @param {Element[]}                 nodes
 * @param {string}                    label   The motion's name, for the console.
 * @param {(el: Element) => void}     start
 * @param {(el: Element) => void}     [rescue]
 */
export function eachSafely( nodes, label, start, rescue ) {
    nodes.forEach( ( el ) => {
        try {
            start( el );
        } catch ( error ) {
            // eslint-disable-next-line no-console
            console.error( `Weeline: the "${ label }" motion failed`, error );
            rescue?.( el );
        }
    } );
}

// A loop carousel's copies of its slides (`.splide__slide--clone`) are started
// by the carousel that makes them — initMotionEngineCopy(), through the carousel —
// never by a scan from outside them. Splide clones a slide as it stands, so a
// copy made after the engine ran holds its original's starting pose (an
// entrance at opacity 0) with nothing to play it, and one made before would be
// started twice. A scan rooted INSIDE a copy (initMotionEngineCopy's own) takes
// everything in it.
export const COPY = '.splide__slide--clone';

export function outsideCopies( root ) {
    if ( root.closest?.( COPY ) ) return () => true;
    return ( node ) => ! node.closest( COPY );
}

/**
 * The element in `original` at the same place `el` holds in `copy` — Splide's
 * copies are deep clones, so the paths match.
 *
 * @param {Element} el       An element inside `copy` (or `copy` itself).
 * @param {Element} copy     A slide copy.
 * @param {Element} original The slide it was cloned from.
 * @return {Element|null}
 */
export function twinOf( el, copy, original ) {
    const path = [];
    for ( let node = el; node !== copy; node = node.parentElement ) {
        if ( ! node?.parentElement ) return null;
        path.unshift( Array.prototype.indexOf.call( node.parentElement.children, node ) );
    }
    return path.reduce( ( node, i ) => node?.children[ i ] ?? null, original );
}

// What Stagger moves one by one. A boxed Container keeps its elements inside
// `.e-con-inner`, so its own children were that one wrapper and the whole box
// came in at once; its elements are what a buyer means. Anything else: its
// direct children.
export function childrenOf( el ) {
    const elements = el.matches( '.e-con' )
        ? el.querySelectorAll( ':scope > .e-con-inner > .elementor-element, :scope > .elementor-element' )
        : [];

    return elements.length ? Array.from( elements ) : Array.from( el.children );
}

export function resolveTarget( el, config, isSplit ) {
    if ( config.selector ) {
        let sel = config.selector;
        if ( sel.startsWith( '>' ) ) sel = `:scope ${ sel }`;
        // A bad selector matches nothing, so the element itself moves, as it
        // does for one that matches nothing.
        const found = queryAll( el, sel, config.selector );
        return found.length > 0 ? found : el;
    }
    if ( config.closest ) return closestOne( el, config.closest ) || el;
    const hasStagger = config.stagger !== undefined || config.to?.stagger !== undefined || config.from?.stagger !== undefined;
    if ( hasStagger && ! isSplit ) return childrenOf( el );
    return el;
}

// Elementor's own `transition: transform .4s` kept easing every frame the motion kit wrote.
const isElement = ( node ) => !! node && 1 === node.nodeType && !! node.style;

export function killTransition( target ) {
    ( Array.isArray( target ) ? target : [ target ] ).forEach( ( node ) => {
        if ( isElement( node ) ) node.style.transition = 'none';
    } );
}

/**
 * The opacity a dimmed entrance waits at (`data-weeline-dim`, written by
 * EntranceTab::dim_level()), or '' when it is not one. While its text waits
 * for fonts to split, it stays dim instead of hidden, as the first-paint
 * hold drew it.
 *
 * @param {Element} el
 * @return {string}
 */
export function dimOf( el ) {
    const level = el.getAttribute( 'data-weeline-dim' ) || '';
    return /^0\.\d{1,2}$/.test( level ) ? level : '';
}

/**
 * A dimmed entrance that animates the element itself ends at the opacity the
 * page gives it, not at the hold's dim one: an animation with only a `from`
 * reads its end from the element, and while the hold is on that is the dim
 * level (Site\SiteMotion::dim_css()), so it went from dim to dim. The rest is
 * read with the attribute off for an instant: same task, nothing painted.
 *
 * @param {Element}  el      The element with the entrance.
 * @param {Element|Iterable<Element>} targets What the entrance animates.
 * @param {Object}   params  Its animation params (entranceParams()).
 */
export function dimRest( el, targets, params ) {
    const opacity = params.opacity;
    if ( ! dimOf( el ) || ! asList( targets ).includes( el ) || ! opacity || 'object' !== typeof opacity || 'to' in opacity ) return;
    opacity.to = restOpacity( el );
}

/**
 * The second half of the same seam: a dimmed entrance whose pieces (Split
 * Text) or children (a Reveal with a stagger or a Target Selector) carry the
 * dim. The hold still draws the element itself dim until it is lifted, and
 * the two multiplied (15% of 15%): the text all but vanished for the frames
 * between its pose and the lift. So the element is put back at rest, inline,
 * until the lift, when the hold's rule goes and the inline value with it.
 *
 * @param {Element}                  el      The element with the entrance.
 * @param {Element|Iterable<Element>} targets What the entrance animates.
 */
export function undimHeld( el, targets ) {
    const root = document.documentElement;
    if ( ! dimOf( el ) || asList( targets ).includes( el ) || ! root.classList.contains( 'weeline-motion-hold' ) ) return;
    const rest = String( restOpacity( el ) );
    el.style.opacity = rest;
    afterHold( () => {
        if ( rest === el.style.opacity ) el.style.removeProperty( 'opacity' );
    } );
}

const asList = ( targets ) => ( targets instanceof Element ? [ targets ] : Array.from( targets || [] ) );

/** The opacity the page gives a dimmed element: read with its attribute off for an instant (same task, nothing painted). */
function restOpacity( el ) {
    const level = el.getAttribute( 'data-weeline-dim' );
    el.removeAttribute( 'data-weeline-dim' );
    const rest = Number( getComputedStyle( el ).opacity );
    el.setAttribute( 'data-weeline-dim', level );
    return rest;
}

// Run once the first-paint hold is off: the engine's lift, or the failsafe.
// The observer's callback runs before the next paint.
const afterLift = [];
let liftWatch = null;
function afterHold( fn ) {
    const root = document.documentElement;
    const held = () => root.classList.contains( 'weeline-motion-hold' );
    if ( ! held() ) {
        fn();
        return;
    }
    afterLift.push( fn );
    if ( liftWatch ) return;
    liftWatch = new MutationObserver( () => {
        if ( held() ) return;
        liftWatch.disconnect();
        liftWatch = null;
        afterLift.splice( 0 ).forEach( ( run ) => run() );
    } );
    liftWatch.observe( root, { attributes: true, attributeFilter: [ 'class' ] } );
}

/**
 * The element whose text a split should cut up: from a widget wrapper down
 * through single-child wrappers to the element that holds the text (a
 * heading's `<h2>`, not the wrapper around it).
 *
 * Splitting the wrapper made the splitter repeat the `<h2>` inside every line,
 * and its screen-reader copy carried another `<h2>` with the same id: several
 * headings and duplicate ids where the page has one (found in G2, 2026-11-18).
 * Inside the text element, lines and words live within the one heading.
 *
 * In the editor canvas Elementor puts its overlay and a resize handle beside
 * the heading, so the wrapper had three children and was split whole: the
 * screen-reader copy then held a second `data-elementor-setting-key="title"`
 * heading, and typing into the heading did nothing (Q-138). Those are skipped.
 *
 * @param {Element} el
 * @return {Element}
 */
// What the Elementor editor adds beside a widget's own markup in the canvas:
// the hover overlay with its edit buttons, and the resize handle.
const EDITOR_CHROME = '.elementor-element-overlay, .ui-resizable-handle';

export function splitTarget( el ) {
    let node = el;
    for ( ;; ) {
        const kids = Array.from( node.children ).filter( ( k ) => ! k.matches( EDITOR_CHROME ) );
        const ownText = Array.from( node.childNodes ).some( ( n ) => 3 === n.nodeType && n.textContent.trim() );
        if ( 1 !== kids.length || ownText ) return node;
        node = kids[ 0 ];
    }
}

/**
 * The WordPress admin bar's height when it is fixed, else 0. For work done
 * once per refresh — where a pin starts — which must not depend on where the
 * page happened to be scrolled when it was measured. An absolute bar has
 * always scrolled away by the time anything below it reaches the top.
 *
 * @return {number}
 */
export function adminBarFixedHeight() {
    if ( ! document.body?.classList.contains( 'admin-bar' ) ) return 0;
    const bar = document.getElementById( 'wpadminbar' );
    return bar && 'fixed' === getComputedStyle( bar ).position ? bar.offsetHeight : 0;
}

/**
 * Pixels of the viewport's top edge the WordPress admin bar covers right now:
 * its live bottom edge, clamped at 0. For positioning something against the
 * screen as it is at this moment (a scroll target being computed). At 600 px
 * and below WordPress makes the bar `position: absolute`, so it scrolls away
 * with the page and this shrinks to 0; a fixed 46 px would leave a hole.
 * A page without the bar (logged out, a plugin hiding it) measures 0.
 *
 * @return {number}
 */
export function adminBarOffset() {
    if ( ! document.body?.classList.contains( 'admin-bar' ) ) return 0;
    const bar = document.getElementById( 'wpadminbar' );
    return bar ? Math.max( 0, Math.round( bar.getBoundingClientRect().bottom ) ) : 0;
}
