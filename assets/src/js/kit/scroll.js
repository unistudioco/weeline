/**
 * Scroll scenes: a stretch of page scroll that drives something.
 *
 *     const s = scene( {
 *         trigger: el,             // element whose position defines the stretch
 *         start: 'top 85%',        // "<trigger edge> <viewport edge>", see parsePosition()
 *         end: 'bottom top',       // or '+=600' (from start), 'max', a number, a function
 *         endTrigger: other,       // measure `end` against another element
 *         pin: true,               // or an element: fixed at its line while active
 *         pinSpacing: true,        // reserve the pinned stretch in the page (default with pin)
 *         scrub: 0.6,              // animation follows the scroll; number = smoothing seconds
 *         animation: tl,           // paused Anime animation/timeline driven by the scene
 *         actions: 'play none none reverse', // onEnter onLeave onEnterBack onLeaveBack (without scrub)
 *         once: true,              // stop watching after the first enter
 *         snap: [ 0, 1 ],          // progress points to settle on after scrolling stops
 *         markers: true,           // debugging lines where it starts and ends
 *         painted: true,           // measure the trigger as painted, its animation at the start
 *         onEnter, onLeave, onEnterBack, onLeaveBack, onToggle, onUpdate, onRefresh,
 *     } );
 *
 * Written from Weeline's own behaviour and black-box measurement only
 * (clean-room rule).
 *
 * Design choices:
 * - **Pin = position: fixed + a spacer** that keeps the element's place (and,
 *   with pinSpacing, the extra scroll length). Not CSS `sticky`: sticky fails
 *   inside Elementor containers that clip overflow or carry a transform.
 * - **Measured in page order.** refreshScenes() releases every pin, then
 *   measures scenes from the top of the page down, applying each pin's spacing
 *   before measuring the next. A scene below a pinned section therefore always
 *   starts where it really is (the earlier engine's Sticky-below-a-track bug can't occur).
 * - **Layout positions, not painted ones.** A trigger is measured where layout
 *   puts it, ignoring transforms that an entrance may be playing at that moment.
 *   Except with `painted` (Scroll Keyframes): there the animation's own first
 *   pose is part of where the element is, so it is measured as painted with
 *   the animation at its start.
 * - **Scrub smoothing** is an exponential approach with time constant
 *   0.165 × scrub seconds (tuned in M1 by measurement against our pages).
 * - **Snap (owner's rule):** 0.1 s after scrolling stops, settle on the nearest
 *   snap point among all snapping scenes in range, on the side the page was
 *   travelling (only the nearest behind when nothing lies ahead); glide
 *   0.2–0.8 s by distance.
 * - Updates run on native scroll and on Lenis's scroll (same frame as Lenis).
 */
import { onFrame } from './clock.js';
import { scrollToTarget } from './scroll-to.js';

const SCRUB_TAU = 0.165; // seconds of smoothing per second of `scrub`
const scenes = [];
let listening = false;

// ── positions ────────────────────────────────────────────────────────────────

const EDGE = { top: 0, center: 0.5, bottom: 1, left: 0, right: 1 };

/** "top", "center", "80%", "120px", "-40", "top+=80", "bottom-=10%" → px within `size`. */
function edgeOffset( token, size ) {
    const m = String( token ).trim().match( /^([a-z]+|-?[\d.]+(?:px|%)?)(?:([+-])=(-?[\d.]+)(px|%)?)?$/ );
    if ( ! m ) return 0;
    const base = m[ 1 ];
    let px = base in EDGE ? EDGE[ base ] * size : ( base.endsWith( '%' ) ? parseFloat( base ) / 100 * size : parseFloat( base ) );
    if ( m[ 2 ] ) {
        const amount = '%' === m[ 4 ] ? parseFloat( m[ 3 ] ) / 100 * size : parseFloat( m[ 3 ] );
        px += '+' === m[ 2 ] ? amount : -amount;
    }
    return px;
}

/**
 * Where an element sits in the page by layout (transforms ignored).
 *
 * The offset chain counts everything down to the page's root except the
 * root's own margin — and WordPress's admin bar is exactly that: a
 * `margin-top: 32px` on <html> for anyone logged in. Left out, every scene on
 * the page started 32px early for them and each pin jumped as it engaged
 * (visitors, with no bar, never saw it). Measured, not assumed: the root's
 * padding and border are in the chain, its margin is not.
 */
function layoutBox( el ) {
    let top = 0, left = 0;
    let fixed = false;
    for ( let n = el; n; n = n.offsetParent ) {
        top += n.offsetTop;
        left += n.offsetLeft;
        if ( 'fixed' === getComputedStyle( n ).position ) {
            top += window.scrollY;
            left += window.scrollX;
            fixed = true;
            break;
        }
    }
    if ( ! fixed ) {
        const root = getComputedStyle( document.documentElement );
        top += parseFloat( root.marginTop ) || 0;
        left += parseFloat( root.marginLeft ) || 0;
    }
    return { top, left, width: el.offsetWidth, height: el.offsetHeight };
}

/** Where an element is painted in the page (transforms included). */
function paintedBox( el ) {
    const r = el.getBoundingClientRect();
    return { top: r.top + window.scrollY, left: r.left + window.scrollX, width: r.width, height: r.height };
}

const maxScroll = () => Math.max( 0, document.documentElement.scrollHeight - window.innerHeight );

/**
 * A scroll position (px) from a position spec.
 *
 * @param {string|number|Function} spec  'top 85%' | 'top+=20 top' | '+=600' | 'max' | 600 | fn
 * @param {Element}                el    The element measured.
 * @param {number|null}            from  The start, for '+=N' ends.
 * @param {( el: Element ) => { top: number, height: number }} [boxOf] How the element is measured (layout by default).
 */
export function parsePosition( spec, el, from = null, boxOf = layoutBox ) {
    const value = 'function' === typeof spec ? spec() : spec;
    if ( 'number' === typeof value ) return value;
    const s = String( value ).trim();
    if ( 'max' === s ) return maxScroll();
    if ( /^[+-]=/.test( s ) ) {
        const n = parseFloat( s.slice( 2 ) );
        const px = s.endsWith( '%' ) ? n / 100 * window.innerHeight : n;
        return ( from ?? 0 ) + ( '+' === s[ 0 ] ? px : -px );
    }
    const [ elTok = 'top', vpTok = 'top' ] = s.split( /\s+/ );
    const box = boxOf( el );
    return box.top + edgeOffset( elTok, box.height ) - edgeOffset( vpTok, window.innerHeight );
}

// ── pins ─────────────────────────────────────────────────────────────────────

const PIN_PROPS = [ 'top', 'left', 'width', 'height', 'zIndex' ];
const SPACER_COPY = [ 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'justifySelf', 'gridArea', 'order', 'position', 'top', 'left', 'right', 'bottom', 'zIndex' ];

class Pin {
    constructor( el ) {
        this.el = el;
        this.spacer = document.createElement( 'div' );
        this.spacer.className = 'weeline-pin-spacer';
        this.saved = el.getAttribute( 'style' );
        this.state = '';
    }

    /** Wrap the element in its spacer (once) and size the spacer from the element's layout box. */
    wrap( box, spacing ) {
        if ( ! this.spacer.parentNode ) {
            const cs = getComputedStyle( this.el );
            SPACER_COPY.forEach( ( p ) => { this.spacer.style[ p ] = cs[ p ]; } );
            if ( 'static' === cs.position ) this.spacer.style.position = 'relative';
            this.spacer.style.boxSizing = 'border-box';
            // The author's own inline values: the pin writes these properties
            // while pinned and must put back exactly what was there.
            this.inline = {};
            PIN_PROPS.forEach( ( p ) => { this.inline[ p ] = this.el.style[ p ]; } );
            this.el.parentNode.insertBefore( this.spacer, this.el );
            this.spacer.appendChild( this.el );
            this.el.style.margin = '0';
            this.el.style.position = 'relative';
            this.el.style.inset = 'auto';
        }
        this.spacer.style.width = box.width + 'px';
        this.spacer.style.height = box.height + spacing + 'px';
        this.box = box;
    }

    /** Back to the element's own layout (the spacer stays, at its natural size). */
    release() {
        if ( this.inline ) {
            const s = this.el.style;
            s.position = 'relative';
            PIN_PROPS.forEach( ( p ) => { s[ p ] = this.inline[ p ]; } );
        }
        this.spacer.style.width = '';
        this.spacer.style.height = '';
        this.state = '';
    }

    /** Remove the spacer and restore the element's own style attribute. */
    destroy() {
        if ( this.spacer.parentNode ) {
            this.spacer.parentNode.insertBefore( this.el, this.spacer );
            this.spacer.remove();
        }
        if ( null === this.saved ) this.el.removeAttribute( 'style' );
        else this.el.setAttribute( 'style', this.saved );
    }

    /**
     * @param {'before'|'during'|'after'} state
     * @param {number} line     Viewport top (px) while pinned.
     * @param {number} distance Scroll px the pin lasts.
     * @param {string} z        z-index while pinned / after.
     */
    apply( state, line, distance, z ) {
        const s = this.el.style;
        if ( 'during' === state ) {
            s.position = 'fixed';
            s.top = line + 'px';
            s.left = this.spacer.getBoundingClientRect().left + 'px';
            s.width = this.box.width + 'px';
            s.height = this.box.height + 'px';
            s.zIndex = z;
        } else if ( state !== this.state ) {
            s.position = 'relative';
            s.left = this.inline.left;
            s.width = this.inline.width;
            s.height = this.inline.height;
            s.top = 'after' === state ? distance + 'px' : this.inline.top;
            s.zIndex = 'after' === state ? z : this.inline.zIndex;
        }
        this.state = state;
    }
}

// ── markers (Show Start / End Lines) ─────────────────────────────────────────

/** The viewport line of a position spec, in px from the top ('top 85%' → 85% of the height). */
function viewportLine( spec, fallback = 0 ) {
    const value = 'function' === typeof spec ? spec() : spec;
    const s = 'string' === typeof value ? value.trim() : '';
    if ( ! s || 'max' === s || /^[+-]=/.test( s ) ) return fallback;
    const [ , vpTok = 'top' ] = s.split( /\s+/ );
    return edgeOffset( vpTok, window.innerHeight );
}

/**
 * Debugging lines for one scene: two on the page where the trigger's edges
 * are ("start", "end") and two fixed on the screen at the lines they meet
 * ("scroll start", "scroll end"). The scene runs from when the page's start
 * line reaches the screen's start line until its end line reaches the
 * screen's end line. Not for visitors: a builder switches them on to see why
 * an animation starts where it does.
 */
class Markers {
    constructor() {
        const line = ( label, color, fixed ) => {
            const el = document.createElement( 'div' );
            el.className = 'weeline-scroll-marker';
            el.setAttribute( 'aria-hidden', 'true' );
            el.textContent = label;
            Object.assign( el.style, {
                position: fixed ? 'fixed' : 'absolute',
                left: '0',
                right: '0',
                height: '0',
                borderTop: `1px ${ fixed ? 'solid' : 'dashed' } ${ color }`,
                color,
                font: '11px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace',
                textAlign: fixed ? 'right' : 'left',
                padding: '0 8px',
                zIndex: '2147483000',
                pointerEvents: 'none',
            } );
            document.body.appendChild( el );
            return el;
        };
        this.lines = {
            start: line( 'start', '#1f9d55', false ),
            end: line( 'end', '#d93f3f', false ),
            scrollStart: line( 'scroll start', '#1f9d55', true ),
            scrollEnd: line( 'scroll end', '#d93f3f', true ),
        };
    }

    place( start, end, startLine, endLine ) {
        this.lines.start.style.top = `${ start + startLine }px`;
        this.lines.end.style.top = `${ end + endLine }px`;
        this.lines.scrollStart.style.top = `${ startLine }px`;
        this.lines.scrollEnd.style.top = `${ endLine }px`;
    }

    remove() {
        Object.values( this.lines ).forEach( ( el ) => el.remove() );
    }
}

// ── scenes ───────────────────────────────────────────────────────────────────

const ACTIONS = {
    play: ( a ) => a.play(),
    pause: ( a ) => a.pause(),
    resume: ( a ) => a.resume?.() ?? a.play(),
    reverse: ( a ) => a.reverse(),
    restart: ( a ) => a.restart(),
    reset: ( a ) => { a.pause(); a.seek( 0 ); },
    complete: ( a ) => { a.pause(); a.seek( a.duration ); },
    none: () => {},
};

class Scene {
    constructor( options ) {
        // Options left `undefined` (forwarded optional settings) keep the defaults.
        const given = Object.fromEntries( Object.entries( options ).filter( ( [ , v ] ) => undefined !== v ) );
        this.o = { start: 'top bottom', end: 'bottom top', actions: 'play none none none', ...given };
        this.trigger = this.o.trigger;
        this.pin = this.o.pin ? new Pin( true === this.o.pin ? this.trigger : this.o.pin ) : null;
        this.spacing = this.pin ? this.o.pinSpacing !== false : false;
        this.progress = 0;
        this.isActive = false;
        this.zone = 'before'; // as if the page were at its top
        this.shift = 0;       // px added to a pin's line (shiftPin)
        this.direction = 1;
        this.lastY = window.scrollY;
        this.smooth = { target: 0, current: 0 };
        this.entered = false;
        this.killed = false;
        this.markers = this.o.markers ? new Markers() : null;
        if ( this.o.animation && this.o.scrub ) this.o.animation.pause();
        if ( this.o.scrub && 'number' === typeof this.o.scrub && this.o.scrub > 0 ) {
            this.offFrame = onFrame( ( now ) => this.tickScrub( now ) );
        }
    }

    /** Measure start and end where the page lays them out now. */
    measure() {
        const o = this.o;
        const subject = this.pin ? this.pin.el : this.trigger;
        if ( this.pin ) this.pin.release();
        // `painted`: measured as painted with the animation at its start (a
        // Scroll Keyframes measuring the element it moves: its range begins
        // when the element, in its first pose, reaches the line).
        const anim = o.painted ? o.animation : null;
        const was = anim ? anim.currentTime : 0;
        if ( anim ) anim.seek( 0 );
        const boxOf = o.painted ? paintedBox : layoutBox;
        this.start = Math.round( parsePosition( o.start, this.pin ? this.pin.spacer : this.trigger, null, boxOf ) );
        const endEl = o.endTrigger || ( this.pin ? this.pin.spacer : this.trigger );
        this.end = Math.round( parsePosition( o.end, endEl, this.start, boxOf ) );
        if ( anim ) anim.seek( was );
        if ( this.end < this.start ) this.end = this.start;
        if ( ! Number.isFinite( this.start ) ) this.start = 0;
        if ( ! Number.isFinite( this.end ) ) this.end = this.start;
        this.distance = this.end - this.start;
        if ( this.pin ) {
            const box = layoutBox( subject );
            this.pin.wrap( box, this.spacing ? this.distance : 0 );
            this.line = layoutBox( this.pin.spacer ).top - this.start;
        }
        if ( this.markers ) {
            const startLine = viewportLine( o.start );
            this.markers.place( this.start, this.end, startLine, viewportLine( o.end, startLine ) );
        }
        o.onRefresh?.( this );
    }

    update() {
        if ( this.killed ) return;
        const y = window.scrollY;
        this.direction = y >= this.lastY ? 1 : -1;
        this.lastY = y;
        const p = this.distance > 0 ? Math.min( 1, Math.max( 0, ( y - this.start ) / this.distance ) ) : ( y >= this.start ? 1 : 0 );
        const zone = y < this.start ? 'before' : ( y > this.end ? 'after' : 'active' );
        this.progress = p;

        if ( this.pin ) this.pin.apply( 'active' === zone ? 'during' : zone, this.line + this.shift, this.distance, String( this.o.zIndex ?? 10 ) );

        // Crossings by zone, not by the last scroll step: a jump straight over
        // the scene (a page opened lower down, an anchor link, back navigation)
        // fires both of its callbacks in order, so an entrance the visitor has
        // scrolled past still plays and nothing stays hidden.
        if ( zone !== this.zone ) {
            const from = this.zone;
            this.zone = zone;
            const crossings = {
                'before>active': [ 'onEnter' ], 'active>after': [ 'onLeave' ], 'before>after': [ 'onEnter', 'onLeave' ],
                'after>active': [ 'onEnterBack' ], 'active>before': [ 'onLeaveBack' ], 'after>before': [ 'onEnterBack', 'onLeaveBack' ],
            }[ `${ from }>${ zone }` ] || [];
            for ( const which of crossings ) {
                this.isActive = 'onEnter' === which || 'onEnterBack' === which;
                this.fire( which );
                this.o.onToggle?.( this );
                if ( 'onEnter' === which && this.o.once ) {
                    this.entered = true;
                    this.kill( false );
                    return;
                }
            }
            this.isActive = 'active' === zone;
        }

        if ( this.o.animation && this.o.scrub ) {
            this.smooth.target = p;
            if ( ! this.offFrame ) this.seek( p );
        }
        this.o.onUpdate?.( this );
    }

    fire( which ) {
        this.o[ which ]?.( this );
        const anim = this.o.animation;
        if ( ! anim || this.o.scrub ) return;
        const idx = { onEnter: 0, onLeave: 1, onEnterBack: 2, onLeaveBack: 3 }[ which ];
        const action = String( this.o.actions ).split( /\s+/ )[ idx ] || 'none';
        ( ACTIONS[ action ] || ACTIONS.none )( anim );
    }

    /**
     * Move a pinned element's line by `px` while it is pinned (a Sticky's
     * second offset gliding under a reveal-on-scroll header). Pass 0 to return.
     */
    shiftPin( px ) {
        this.shift = px;
        if ( this.pin && 'during' === this.pin.state ) {
            this.pin.state = '';
            this.pin.apply( 'during', this.line + this.shift, this.distance, String( this.o.zIndex ?? 10 ) );
        }
    }

    seek( p ) {
        const a = this.o.animation;
        this.length = a.duration;
        a.seek( p * a.duration );
    }

    tickScrub( now ) {
        const dt = this.lastTick ? Math.min( 0.1, ( now - this.lastTick ) / 1000 ) : 0;
        this.lastTick = now;
        const s = this.smooth;
        // An animation rebuilt to another length (its text split again) stands elsewhere now.
        if ( s.current === s.target && ! ( this.length !== undefined && this.o.animation?.duration !== this.length ) ) return;
        const k = 1 - Math.exp( -dt / ( this.o.scrub * SCRUB_TAU ) );
        s.current += ( s.target - s.current ) * k;
        if ( Math.abs( s.target - s.current ) < 1e-5 ) s.current = s.target;
        this.seek( s.current );
    }

    /**
     * Stop watching. With `revert` the pin's spacer is removed and the
     * element's style restored; without it the element stays where it is.
     */
    kill( revert = true ) {
        this.killed = true;
        this.offFrame?.();
        this.markers?.remove();
        const i = scenes.indexOf( this );
        if ( i >= 0 ) scenes.splice( i, 1 );
        if ( revert && this.pin ) this.pin.destroy();
    }
}

// ── page-wide ────────────────────────────────────────────────────────────────

const docOrder = ( a, b ) => {
    const na = a.pin ? a.pin.spacer.isConnected ? a.pin.spacer : a.pin.el : a.trigger;
    const nb = b.pin ? b.pin.spacer.isConnected ? b.pin.spacer : b.pin.el : b.trigger;
    if ( na === nb ) return 0;
    return na.compareDocumentPosition( nb ) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
};

/** Re-measure every scene, top of the page down, then put each in its state for the current scroll. */
export function refreshScenes() {
    const heightBefore = document.documentElement.scrollHeight;
    scenes.forEach( ( s ) => s.pin?.release() );
    [ ...scenes ].sort( docOrder ).forEach( ( s ) => s.measure() );
    [ ...scenes ].forEach( ( s ) => {
        // isActive is kept: callbacks fire only if the re-measure really moved
        // the scene across its start or end, never just because of a resize.
        s.lastY = window.scrollY;
        // A scrubbed animation keeps gliding from where it is: refreshes happen
        // mid-scroll (lazy images, fonts), and a jump there would be visible.
        s.update();
    } );
    // With the page's height before and after: whether this refresh moved
    // anything below it (a pin taking or giving back its length).
    document.dispatchEvent( new CustomEvent( 'weeline:scenes-refreshed', {
        detail: { heightBefore, heightAfter: document.documentElement.scrollHeight },
    } ) );
}

let queued = 0;
/** Refresh on the next frame (collapses bursts of changes into one). */
export function queueRefresh() {
    cancelAnimationFrame( queued );
    queued = requestAnimationFrame( refreshScenes );
}

// Snap: after scrolling stops, the nearest snap point AHEAD in the direction
// the page was travelling, among the snapping scenes in range (the owner's
// rule decides between scenes; travel decides the side, as the earlier engine's default
// directional snap did). Only when nothing lies ahead, the nearest behind.
// Snapping to the nearest point either way pulled the page back against a
// slow scroll whenever it paused (found on 2672 with smooth scrolling).
let idle = 0;
let lastY = 0;
let travel = 1;
function settle() {
    const y = window.scrollY;
    const ahead = [];
    const all = [];
    scenes.forEach( ( s ) => {
        const points = s.o.snap;
        if ( ! points || ! points.length || y < s.start || y > s.end || ! s.distance ) return;
        points.forEach( ( at ) => {
            const target = Math.round( s.start + at * s.distance );
            all.push( target );
            if ( travel > 0 ? target >= y : target <= y ) ahead.push( target );
        } );
    } );
    const pool = ahead.length ? ahead : all;
    if ( ! pool.length ) return;
    const best = pool.reduce( ( b, t ) => ( Math.abs( t - y ) < Math.abs( b - y ) ? t : b ), pool[ 0 ] );
    if ( Math.abs( best - y ) < 1 ) return;
    scrollToTarget( best, { duration: Math.min( 0.8, Math.max( 0.2, Math.abs( best - y ) / 1000 ) ), ease: 'power1.inOut' } );
}

function onScroll() {
    const y = window.scrollY;
    if ( y !== lastY ) {
        travel = y > lastY ? 1 : -1;
        lastY = y;
    }
    // Over a copy: a `once` scene removes itself when it fires, and removing
    // from the list being walked skipped the scene after it (several entering
    // in the same scroll then waited for the next one — found in G2).
    [ ...scenes ].forEach( ( s ) => s.update() );
    if ( scenes.some( ( s ) => s.o.snap ) ) {
        clearTimeout( idle );
        idle = setTimeout( settle, 100 );
    }
}

function listen() {
    if ( listening ) return;
    listening = true;
    window.addEventListener( 'scroll', onScroll, { passive: true } );
    window.addEventListener( 'resize', queueRefresh );
    window.addEventListener( 'load', queueRefresh );
    document.fonts?.ready.then( queueRefresh );
    // Lenis is created asynchronously by the smooth-scroll setting.
    const hook = ( tries = 0 ) => {
        if ( window.weeline?.lenis ) window.weeline?.lenis.on( 'scroll', onScroll );
        else if ( tries < 100 ) setTimeout( () => hook( tries + 1 ), 100 );
    };
    hook();
    // Content that grows or shrinks (images, lazy sections) moves everything below it.
    new ResizeObserver( queueRefresh ).observe( document.body );
}

/**
 * Create a scroll scene (see the file header for options).
 *
 * @param {Object} options
 * @return {Scene}
 */
export function scene( options ) {
    listen();
    const s = new Scene( options );
    scenes.push( s );
    s.measure();
    s.update();
    if ( s.o.scrub ) {
        s.smooth.current = s.smooth.target;
        if ( s.o.animation ) s.seek( s.smooth.target );
    }
    queueRefresh(); // a new pin's spacing moves the scenes below it
    return s;
}

/**
 * One scene per element, with enter/leave callbacks grouped per frame: for
 * staggering a set of elements that enter together.
 *
 * @param {Element[]} elements
 * @param {{ start?: string, end?: string, once?: boolean, onEnter?: ( els: Element[] ) => void, onLeave?: ( els: Element[] ) => void, onEnterBack?: ( els: Element[] ) => void, onLeaveBack?: ( els: Element[] ) => void }} options
 * @return {Scene[]}
 */
export function batch( elements, options ) {
    const pending = { onEnter: [], onLeave: [], onEnterBack: [], onLeaveBack: [] };
    let flushQueued = false;
    const flush = () => {
        flushQueued = false;
        Object.keys( pending ).forEach( ( k ) => {
            if ( pending[ k ].length && options[ k ] ) options[ k ]( pending[ k ].splice( 0 ) );
            else pending[ k ].length = 0;
        } );
    };
    const collect = ( k ) => ( s ) => {
        pending[ k ].push( s.trigger );
        if ( ! flushQueued ) {
            flushQueued = true;
            requestAnimationFrame( flush );
        }
    };
    return Array.from( elements ).map( ( el ) => scene( {
        trigger: el,
        start: options.start,
        end: options.end,
        once: options.once,
        onEnter: collect( 'onEnter' ),
        onLeave: collect( 'onLeave' ),
        onEnterBack: collect( 'onEnterBack' ),
        onLeaveBack: collect( 'onLeaveBack' ),
    } ) );
}

/** Every live scene (for debugging and for the editor). */
export const allScenes = () => [ ...scenes ];
