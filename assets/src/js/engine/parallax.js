/**
 * Weeline — Image Parallax (Scroll tab → Image Parallax): a picture drifts
 * inside its frame as the page scrolls, so it seems to lie behind the page.
 *
 *   data-weeline-parallax="on: image; strength: 12; dir: slow;"
 *
 *   on: image        every picture in the element (or the element, when it is one)
 *   on: background   a Container's background image
 *   on: frame        the Image widget: its media moves inside its own frame
 *   strength: 2-40   how far it drifts each way, % of the frame's size (12)
 *   dir: slow        it trails the page (the default)
 *        fast        it runs ahead of the page
 *        left/right  it drifts sideways
 *   media: '…'       only while this query matches
 *
 * The picture is drawn larger by twice the strength, so its edge never comes
 * into the frame, and it stands in the middle when the frame is in the middle
 * of the screen. The page's layout never changes: only what is painted.
 *
 * How each kind is framed:
 *
 *   image       an `<img>` has no frame of its own, and wrapping it would
 *               break the layout around it. So it is its own frame: scaled and
 *               moved with the CSS properties `scale` and `translate`, which
 *               add to the `transform` every other motion writes, with a mask
 *               that moves the other way and so stands still on the page. A
 *               mask, not a clip-path: the Clip entrances use that one.
 *   background  the background is drawn on a layer behind the content, larger
 *               than the Container and clipped to it. On a classic element
 *               Elementor's own background styles paint the layer (its class
 *               names for one), so hover and device settings keep working; on
 *               a V4 element the layer copies the computed background.
 *   frame       the frame clips, so its media is simply scaled and moved.
 *
 * No animation is made: one scene per picture writes its place as the page
 * scrolls, only while it is on screen. Off for visitors who prefer less
 * motion: nothing is written.
 *
 * Loaded only on a page that has `data-weeline-parallax` (engine/index.js).
 * The drift is ported from the NS Framework's Image widget (@62ac893,
 * motion-modules/image.js).
 */
import { scene, whenMedia, clamp } from '../kit/index.js';
import { parseModuleAttr } from './dsl.js';
import { eachSafely, queryScoped } from './dom.js';

const ATTR = 'data-weeline-parallax';
const DIRS = [ 'slow', 'fast', 'left', 'right' ];

/** An element's settings, from its attribute. */
export function configOf( attr ) {
    const cfg = parseModuleAttr( attr || '' );
    const n = Number( cfg.strength );
    const dir = String( cfg.dir ?? '' ).trim();
    const on = String( cfg.on ?? '' ).trim();
    return {
        on: [ 'background', 'frame' ].includes( on ) ? on : 'image',
        k: ( undefined === cfg.strength || '' === cfg.strength || ! Number.isFinite( n ) ? 12 : clamp( n, 2, 40 ) ) / 100,
        dir: DIRS.includes( dir ) ? dir : 'slow',
        media: cfg.media,
    };
}

/**
 * Where the picture stands at `p` (0: the frame's top enters at the bottom of
 * the screen, 1: its bottom has left at the top), as a share of the frame's size.
 *
 * @return {{ x: number, y: number }} -k … k on the axis it moves along.
 */
export function driftAt( c, p ) {
    const t = ( clamp( p, 0, 1 ) * 2 - 1 ) * c.k;
    if ( 'left' === c.dir ) return { x: -t, y: 0 };
    if ( 'right' === c.dir ) return { x: t, y: 0 };
    return { x: 0, y: 'fast' === c.dir ? -t : t };
}

const pct = ( n ) => `${ +( n * 100 ).toFixed( 3 ) }%`;
const zoomOf = ( c ) => 1 + c.k * 2;

/** One scene over the frame's whole pass; `place( drift )` runs when it moves. */
function follow( trigger, c, place ) {
    let last = null;
    const sc = scene( {
        trigger,
        start: 'top bottom',
        end: 'bottom top',
        onUpdate: ( self ) => {
            if ( self.progress === last ) return;
            last = self.progress;
            place( driftAt( c, last ) );
        },
    } );
    // A re-measure moves the scene without a scroll: the next update places it.
    place( driftAt( c, sc.progress ) );
    return () => sc.kill();
}

// ── an <img> ────────────────────────────────────────────────────────────────

const IMG = 'weeline-parallax-img';

/*
 * A rule rather than inline styles: a Timeline clears an element's inline
 * `scale` and `translate` before it builds its entrance. The place itself is
 * in custom properties, which nothing else writes.
 */
const RULE = `.${ IMG }{scale:var(--weeline-px-zoom)!important;translate:var(--weeline-px-at,0 0)!important;`
    + [ '-webkit-mask', 'mask' ].map( ( m ) => `${ m }-image:var(--weeline-px-mask,linear-gradient(#000,#000))!important;${ m }-repeat:no-repeat!important;`
        + `${ m }-size:calc(100%/var(--weeline-px-zoom)) calc(100%/var(--weeline-px-zoom))!important;${ m }-position:var(--weeline-px-window,50% 50%)!important;` ).join( '' )
    + '}';

function needRule( doc ) {
    if ( doc.getElementById( 'weeline-parallax-css' ) ) return;
    const style = doc.createElement( 'style' );
    style.id = 'weeline-parallax-css';
    style.textContent = RULE;
    doc.head.appendChild( style );
}

/** Whether a transition of the picture's own would ease what is written each frame. */
function eases( cs ) {
    return /\b(all|translate|scale|mask)/.test( cs.transitionProperty ) && cs.transitionDuration.split( ',' ).some( ( d ) => parseFloat( d ) > 0 );
}

/** The window as an SVG with the picture's round corners, in its px; '' when they are square. */
function roundWindow( img, cs ) {
    const w = img.offsetWidth;
    const h = img.offsetHeight;
    const r = [ cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius ]
        .map( ( v ) => ( v.includes( '%' ) ? parseFloat( v ) / 100 * Math.min( w, h ) : parseFloat( v ) ) || 0 );
    if ( ! w || ! h || ! r.some( Boolean ) ) return '';
    // As CSS does: corners that do not fit are all made smaller together.
    const f = Math.min( 1, w / Math.max( 1, r[ 0 ] + r[ 1 ], r[ 2 ] + r[ 3 ] ), h / Math.max( 1, r[ 0 ] + r[ 3 ], r[ 1 ] + r[ 2 ] ) );
    const [ a, b, c, d ] = r.map( ( n ) => +( n * f ).toFixed( 2 ) );
    const path = `M${ a } 0H${ w - b }A${ b } ${ b } 0 0 1 ${ w } ${ b }V${ h - c }A${ c } ${ c } 0 0 1 ${ w - c } ${ h }H${ d }A${ d } ${ d } 0 0 1 0 ${ h - d }V${ a }A${ a } ${ a } 0 0 1 ${ a } 0Z`;
    return `url("data:image/svg+xml,${ encodeURIComponent( `<svg xmlns="http://www.w3.org/2000/svg" width="${ w }" height="${ h }" viewBox="0 0 ${ w } ${ h }" preserveAspectRatio="none"><path d="${ path }"/></svg>` ) }")`;
}

function onImage( img, c ) {
    const cs = getComputedStyle( img );
    const zoom = zoomOf( c );
    const transition = img.style.transition;
    if ( eases( cs ) ) img.style.transition = 'none';
    needRule( img.ownerDocument );
    img.style.setProperty( '--weeline-px-zoom', String( +zoom.toFixed( 4 ) ) );
    img.classList.add( IMG );

    let shape = '';
    let off = [ 0, 0 ];
    const corners = () => {
        // Scaled from another point than its middle (Scroll Effects' Origin on
        // a V4 image): moved back, so the edges stay out of the frame.
        const from = cs.transformOrigin.split( ' ' ).map( parseFloat );
        off = [ img.offsetWidth, img.offsetHeight ].map( ( size, i ) => ( size && Number.isFinite( from[ i ] ) ? ( from[ i ] / size - 0.5 ) * ( zoom - 1 ) : 0 ) );
        const next = roundWindow( img, cs );
        if ( next === shape ) return;
        shape = next;
        if ( next ) img.style.setProperty( '--weeline-px-mask', next );
        else img.style.removeProperty( '--weeline-px-mask' );
    };
    corners();
    const watch = 'undefined' === typeof ResizeObserver ? null : new ResizeObserver( corners );
    watch?.observe( img );

    // The mask is laid out on the unscaled picture, where the window is 1 / zoom
    // of it: at the full drift one way it touches one edge, the other way the other.
    const along = ( d ) => pct( 0.5 - d / ( 2 * c.k ) );
    const stop = follow( img, c, ( { x, y } ) => {
        img.style.setProperty( '--weeline-px-at', `${ pct( x + off[ 0 ] ) } ${ pct( y + off[ 1 ] ) }` );
        img.style.setProperty( '--weeline-px-window', `${ along( x ) } ${ along( y ) }` );
    } );

    return () => {
        stop();
        watch?.disconnect();
        img.classList.remove( IMG );
        [ 'zoom', 'at', 'window', 'mask' ].forEach( ( n ) => img.style.removeProperty( `--weeline-px-${ n }` ) );
        img.style.transition = transition;
    };
}

// ── the Image widget's own frame ────────────────────────────────────────────

function onFrameOf( el, c ) {
    const frame = el.querySelector( '.weeline-image__frame' );
    const media = frame?.querySelector( '.weeline-image__media' );
    if ( ! media ) return () => {};
    media.style.scale = String( +zoomOf( c ).toFixed( 4 ) );
    const stop = follow( frame, c, ( { x, y } ) => {
        media.style.translate = `${ pct( x ) } ${ pct( y ) }`;
    } );
    return () => {
        stop();
        media.style.scale = '';
        media.style.translate = '';
    };
}

// ── a Container's background ────────────────────────────────────────────────

const HOST = 'elementor-motion-effects-element-type-background';
const COPIED = [ 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'backgroundColor', 'backgroundBlendMode' ];

function onBackground( el, c ) {
    const doc = el.ownerDocument;
    // Classic elements: Elementor's stylesheet paints the layer by these names.
    const atomic = el.classList.contains( 'e-atomic-element' );
    const cs = getComputedStyle( el );

    const before = { position: el.style.position, isolation: el.style.isolation, backgroundImage: el.style.backgroundImage };
    const clip = doc.createElement( 'div' );
    const layer = doc.createElement( 'div' );
    clip.className = 'weeline-parallax-bg' + ( atomic ? '' : ' elementor-motion-effects-container' );
    layer.className = 'weeline-parallax-bg__layer' + ( atomic ? '' : ' elementor-motion-effects-layer' );
    clip.setAttribute( 'aria-hidden', 'true' );
    // Behind the content, in front of the Container's own background colour.
    clip.style.cssText = 'position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none;z-index:-1;';
    const more = pct( -c.k );
    layer.style.cssText = `position:absolute;inset:${ 'left' === c.dir || 'right' === c.dir ? `0 ${ more }` : `${ more } 0` };background-attachment:scroll;will-change:transform;`;
    clip.appendChild( layer );

    const copy = () => {
        el.style.backgroundImage = before.backgroundImage;
        COPIED.forEach( ( p ) => { layer.style[ p ] = cs[ p ]; } );
        el.style.setProperty( 'background-image', 'none', 'important' );
    };

    if ( 'static' === cs.position ) el.style.position = 'relative';
    el.style.isolation = 'isolate';
    if ( atomic ) copy();
    else el.classList.add( HOST );
    el.appendChild( clip );
    if ( atomic ) window.addEventListener( 'resize', copy );

    // Elementor keeps every background inside a far-off classic Container
    // unloaded until it comes near: copied again when it says so.
    const lazy = atomic ? el.closest( '.e-parent:not(.e-lazyloaded)' ) : null;
    const loaded = lazy && new MutationObserver( () => {
        if ( ! lazy.classList.contains( 'e-lazyloaded' ) ) return;
        loaded.disconnect();
        copy();
    } );
    loaded?.observe( lazy, { attributeFilter: [ 'class' ] } );

    // In the editor's canvas the background can change under it, with no redraw.
    const editing = atomic && 'elementor-preview-iframe' === window.frameElement?.id ? setInterval( copy, 400 ) : 0;

    // The layer is larger than the Container, so its own % is a smaller step.
    const own = ( n ) => pct( n / zoomOf( c ) );
    const stop = follow( el, c, ( { x, y } ) => {
        layer.style.transform = `translate3d(${ own( x ) },${ own( y ) },0)`;
    } );

    return () => {
        stop();
        loaded?.disconnect();
        clearInterval( editing );
        window.removeEventListener( 'resize', copy );
        clip.remove();
        el.classList.remove( HOST );
        el.style.position = before.position;
        el.style.isolation = before.isolation;
        if ( atomic ) el.style.backgroundImage = before.backgroundImage;
    };
}

// ── start and stop ──────────────────────────────────────────────────────────

/** The pictures of an element: itself, or the ones in it that are not another element's. */
function picturesOf( el ) {
    if ( 'IMG' === el.tagName ) return [ el ];
    return Array.from( el.querySelectorAll( 'img' ) ).filter( ( img ) => img.closest( `[${ ATTR }]` ) === el );
}

function build( el, c ) {
    if ( 'background' === c.on ) return onBackground( el, c );
    if ( 'frame' === c.on ) return onFrameOf( el, c );
    const stops = picturesOf( el ).map( ( img ) => onImage( img, c ) );
    return () => stops.forEach( ( stop ) => stop() );
}

const registry = new Map();

export function init( root = document ) {
    if ( window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ) return;

    eachSafely( queryScoped( root, `[${ ATTR }]` ), 'image parallax', ( el ) => {
        if ( registry.has( el ) ) return;
        const c = configOf( el.getAttribute( ATTR ) );
        registry.set( el, c.media ? whenMedia( String( c.media ), () => build( el, c ) ) : build( el, c ) );
    } );
}

export function destroy( root = document ) {
    registry.forEach( ( teardown, el ) => {
        if ( root !== document && root !== el && ! root.contains?.( el ) ) return;
        teardown();
        registry.delete( el );
    } );
}
