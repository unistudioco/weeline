/**
 * The canvas driver: re-initialises an element's motion whenever Elementor
 * re-renders it in the editor canvas.
 *
 * Elementor re-renders an element's DOM on every control change. Without a
 * teardown first, split text, players and listeners would stack up. So this
 * hooks Elementor's per-element ready action and, for just that element:
 * tears its motion down, writes its attributes from its settings
 * (canvas/bridge.js) and starts its motion again (weeline.engine
 * destroyScoped / initScoped). In the canvas this is the only driver: the
 * frontend skips its page-wide start there (frontend.js), so nothing runs
 * twice.
 *
 * `frontend/element_ready/global` fires for EVERY element — once as the
 * canvas mounts and again on any control change of any element (Elementor
 * has no narrower hook). So the work is debounced per element: a slider
 * dragged in the panel costs one rebuild once it settles, not one per step.
 * A change that lands in one step (an undo or redo, the Timeline dock) is
 * re-initialised at once instead (flush()).
 *
 * A Timeline is built on its host from every child at once, so a child's
 * re-render rebuilds its host — once per frame however many children changed.
 *
 * Ported from ns-framework assets/src/js/modules/elementor-frontend.js
 * (@62ac893), the motion parts. The source's header, dividers, sliders and
 * nested canvases are not in it; Scroll Keyframes' and Scroll
 * Scenes' previews and the keyframe route are Weeline Pro's.
 */
import { apply, canvasAttributes, containerOf, signature, written } from './bridge.js';
import { motionNode } from '../lib/element.js';

// What a V4 element was last started with, on its motion node.
const SEEN = '_weelineCanvasSeen';

// Coalesce bursts of element_ready (slider drags, fast typing) into one rebuild.
const REINIT_DEBOUNCE_MS = 150;
const pending = new Map(); // element => timeout id

// Until when an element that re-renders is re-inited at once. Elementor
// re-renders about 230 ms after a settings command (measured on the source),
// so a single edit's own render lands inside this window.
let quickUntil = 0;

const engine = () => window.weeline?.engine;

function rebuild( node ) {
	engine()?.destroyScoped( node );
	standInsWithin( node );
	engine()?.initScoped( node );
}

/** The Timeline host an element plays inside, if any. */
const hostOf = ( el ) => el?.parentElement?.closest( '[data-weeline-timeline]' ) || null;

/**
 * Replay a Timeline after one of its children re-rendered: the child's own
 * teardown has just pulled its tween out of the sequence, so the host is
 * rebuilt — once per frame, and not at all when the host re-rendered too
 * (Elementor renders a container's children first, then the container,
 * whose own re-init rebuilds it).
 */
const timelineHosts = new Set();

function queueTimelineReplay( el ) {
	const host = hostOf( el );
	if ( ! host ) return;

	if ( ! timelineHosts.size ) {
		window.requestAnimationFrame( () => {
			timelineHosts.forEach( ( node ) => {
				if ( node.isConnected ) rebuild( node );
			} );
			timelineHosts.clear();
		} );
	}

	timelineHosts.add( host );
}

/**
 * Whether a V4 element's "ready" changes nothing: Elementor announces a V4
 * element twice for one edit (about 300 ms apart, the same wrapper and the
 * same node inside), and starting it again would play the edit twice — and
 * split text, torn down and split again mid-play, would stop. So a V4
 * element is started again only when its node, its motion or its text
 * changed. A classic element is re-rendered as new markup every time.
 *
 * @param {Element} el The element's wrapper.
 */
function unchanged( el ) {
	if ( ! el.hasAttribute( 'data-atomic' ) ) return false;
	const node = motionNode( el );
	const seen = node?.[ SEEN ];
	return !! seen && seen.text === node.textContent && seen.attrs === signature( el );
}

/** Note what a V4 element was started with (see unchanged()). */
function remember( el, over ) {
	if ( ! el.hasAttribute( 'data-atomic' ) ) return;
	const node = motionNode( el );
	if ( ! node ) return;
	if ( over ) {
		delete node[ SEEN ];
		return;
	}
	const attrs = written( el );
	node[ SEEN ] = { attrs, text: node.textContent };
	// Split text may split a frame later: its text (with the screen-reader copy) is what a repeat sees.
	window.requestAnimationFrame( () => {
		if ( node[ SEEN ]?.attrs === attrs ) node[ SEEN ].text = node.textContent;
	} );
}

/*
 * A selected V4 text widget is Elementor's inline editor: its node holds a
 * contenteditable editor (Tiptap) that reads back whatever is in it as the
 * element's text. Split text there would be saved — the words, the
 * screen-reader copy — and the editor would undo the split under the engine.
 * So while the editor is there, motion plays on a stand-in: a plain copy of
 * the editor's markup, in its place, the editor kept aside. A press in the
 * element (to type) or the next start puts the editor back; its text is never
 * touched.
 */
const EDITOR = ':scope > [contenteditable="true"]';
const ASIDE = '_weelineEditorAside';

/** Put an element's inline editor back, if motion set it aside. */
function restoreEditor( el ) {
	const node = motionNode( el );
	const aside = node?.[ ASIDE ];
	if ( ! aside ) return;
	delete node[ ASIDE ];
	engine()?.destroyScoped( el );
	if ( aside.standIn.isConnected ) aside.standIn.replaceWith( aside.editor );
	node.removeEventListener( 'pointerdown', aside.press, true );
}

/** Set a V4 element's inline editor aside for a stand-in, while it plays. */
function standIn( el ) {
	if ( ! el.hasAttribute( 'data-atomic' ) ) return;
	const node = motionNode( el );
	const editor = node?.querySelector?.( EDITOR );
	if ( ! editor || ! [ ...node.attributes ].some( ( a ) => a.name.startsWith( 'data-weeline-' ) ) ) return;

	const copy = node.ownerDocument.createElement( editor.tagName );
	copy.setAttribute( 'style', editor.getAttribute( 'style' ) || '' );
	copy.className = 'weeline-editor-stand-in';
	copy.innerHTML = editor.innerHTML;
	editor.replaceWith( copy );

	// A press to type: the editor comes back first, the caret where it was pressed.
	// The press itself landed on the stand-in, so the browser's own focus
	// goes nowhere: focus after it.
	const press = ( event ) => {
		restoreEditor( el );
		const doc = node.ownerDocument;
		window.setTimeout( () => {
			const range = doc.caretRangeFromPoint?.( event.clientX, event.clientY );
			editor.focus?.( { preventScroll: true } );
			if ( range && editor.contains( range.startContainer ) ) {
				const selection = doc.getSelection();
				selection?.removeAllRanges();
				selection?.addRange( range );
			}
		}, 0 );
	};
	node.addEventListener( 'pointerdown', press, true );
	node[ ASIDE ] = { editor, standIn: copy, press };
}

/** Stand-ins for the inline editors of the V4 elements a Timeline plays inside `root`. */
function standInsWithin( root ) {
	root.querySelectorAll?.( '[data-atomic]' ).forEach( ( el ) => {
		if ( ! motionNode( el )?.[ ASIDE ] ) standIn( el );
	} );
}

/** Tear down, write the attributes, start again — for one element. */
export function reinit( el, over ) {
	if ( ! el?.isConnected ) return;
	restoreEditor( el );
	engine()?.destroyScoped( el );
	apply( el, over );
	standIn( el );
	standInsWithin( el );
	engine()?.initScoped( el );
	remember( el, over );
	listen( el );

	// A Timeline host rebuilt itself just now; a child of one queues it.
	timelineHosts.delete( el );
	queueTimelineReplay( el );
}

/**
 * Re-init every element waiting out the debounce, now — for a change that
 * lands in one step, which would otherwise sit out the debounce and read
 * as lag.
 */
export function flush() {
	quickUntil = window.performance.now() + 1500;
	Array.from( pending ).forEach( ( [ el, timer ] ) => {
		window.clearTimeout( timer );
		pending.delete( el );
		reinit( el );
	} );
}

/**
 * Show an edit now: the element's attributes from its settings, and its
 * Timeline rebuilt, without waiting for Elementor's re-render (which then
 * re-inits at once, see quickUntil). The Timeline dock calls it after each
 * edit it makes.
 *
 * @param {Element} el
 */
export function rebuildNow( el ) {
	if ( ! el?.isConnected ) return;
	apply( el );
	const host = el.matches( '[data-weeline-timeline]' ) ? el : hostOf( el );
	if ( host ) rebuild( host );
}

/**
 * Play an element with settings it does not have (yet): written and started
 * as if they were its own, until the returned function puts it back.
 *
 * @param {Element} el
 * @param {Object}  settings Setting name => value, over the element's own.
 * @return {() => void} Restore the element's own motion.
 */
export function preview( el, settings ) {
	reinit( el, settings && 'object' === typeof settings ? settings : {} );
	return () => reinit( el );
}

/*
 * A selected V4 element is not re-rendered when its settings change (it is
 * Elementor's inline editor then), so no "ready" follows an edit of its
 * motion. The canvas hears its `weeline` prop itself: any write — the panel,
 * an undo, a paste, the API — starts it again, as a re-render would.
 */
const heard = new WeakSet();

function listen( el ) {
	if ( ! el.hasAttribute( 'data-atomic' ) ) return;
	const settings = containerOf( el )?.settings;
	if ( ! settings?.on || heard.has( settings ) ) return;
	heard.add( settings );
	const wrapper = () => {
		const view = containerOf( el )?.view?.el;
		return view?.isConnected ? view : el;
	};
	settings.on( 'change', ( model ) => {
		const changed = Object.keys( model?.changedAttributes?.() || {} );
		if ( changed.includes( 'weeline' ) ) {
			schedule( wrapper() );
		} else if ( changed.length ) {
			// Its text or style changed in the editor: show the editor, live.
			restoreEditor( wrapper() );
		}
	} );
}

function onElementReady( $el ) {
	if ( ! window.elementorFrontend?.isEditMode?.() ) return;

	const el = $el?.[ 0 ];
	if ( ! el ) return;
	listen( el );
	schedule( el );
}

/** Start an element again once its edits settle (see onElementReady). */
function schedule( el ) {
	if ( ! el?.isConnected ) return;

	const waiting = pending.get( el );
	if ( waiting ) window.clearTimeout( waiting );

	const run = () => {
		pending.delete( el );
		// Let the shapes go in the same step as the re-init: no frame between.
		holdDraw( el )();
		if ( ! unchanged( el ) ) reinit( el );
	};

	if ( window.performance.now() < quickUntil ) {
		run();
		return;
	}

	holdDraw( el, true );
	pending.set( el, window.setTimeout( run, REINIT_DEBOUNCE_MS ) );
}

// Shapes held off their paths while a re-render waits (holdDraw()).
const DRAW_HELD = '_weelineDrawHeld';
const DRAW_FAILSAFE = '_weelineDrawFailsafe';
// Longer than the debounce and Elementor's render together.
const DRAW_FAILSAFE_MS = 1000;

/**
 * Keep an SVG Draw's shapes undrawn while its re-render waits out the
 * debounce. Elementor's new markup is the finished drawing, so a drawing
 * that starts undrawn (`dir: in` / `in-out`) showed its whole outline for
 * the 150 ms of the debounce and the start after it, then vanished and was
 * drawn again (Q-073). As the page's first-paint hold does (SiteMotion::
 * draw_hold_css()), with inline values the engine's own replace.
 *
 * `hold` true holds them; either way it returns the function that lets
 * them go, called in the same step as the re-init (just before it, so the
 * engine's own values are never touched), so no frame comes between.
 *
 * @param {Element} el   The element's wrapper.
 * @param {boolean} hold Hold now.
 * @return {() => void} Let them go.
 */
function holdDraw( el, hold = false ) {
	const release = () => {
		window.clearTimeout( el[ DRAW_FAILSAFE ] );
		( el[ DRAW_HELD ] || [] ).forEach( ( shape ) => {
			shape.style.removeProperty( 'stroke-dasharray' );
			shape.style.removeProperty( 'stroke-dashoffset' );
		} );
		delete el[ DRAW_HELD ];
	};
	if ( ! hold ) return release;
	release();
	try {
		if ( window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ) return release;
		const helpers = engine()?.helpers;
		const value = canvasAttributes( containerOf( el ) )?.[ 'data-weeline-draw' ];
		if ( ! helpers || ! value ) return release;
		const cfg = helpers.dsl.parseModuleAttr( value );
		if ( 'out' === helpers.draw.parseDraw( cfg ).dir ) return release;
		const shapes = helpers.draw.selectShapes( el, cfg.target );
		shapes.forEach( ( shape ) => {
			shape.style.setProperty( 'stroke-dasharray', '100000' );
			shape.style.setProperty( 'stroke-dashoffset', '100000' );
		} );
		el[ DRAW_HELD ] = shapes;
		// Never left held: a re-render whose re-init does not come (nothing changed) lets go.
		el[ DRAW_FAILSAFE ] = window.setTimeout( release, DRAW_FAILSAFE_MS );
	} catch ( e ) {
		release();
	}
	return release;
}

/**
 * An undo or redo lands in one step: rebuild at once. Elementor's command
 * bus belongs to the editor's window (the canvas's own `$e` is undefined).
 */
function hearCommands() {
	let bus;
	try {
		bus = window.top?.$e;
	} catch ( e ) {
		return;
	}
	bus?.commands?.on?.( 'run:after', ( component, command ) => {
		if ( 'document/history/undo' === command || 'document/history/redo' === command ) {
			window.setTimeout( flush, 0 );
		}
	} );
}

let started = false;

function register() {
	const hooks = window.elementorFrontend?.hooks;
	if ( started || ! hooks?.addAction ) return;
	started = true;
	hooks.addAction( 'frontend/element_ready/global', onElementReady );
	hearCommands();
	watchDrawRenders();
}

/**
 * Elementor announces a re-rendered element a frame or two after its new
 * markup is in the page, and that markup is the finished drawing. A
 * MutationObserver runs before the browser paints: new SVG markup inside an
 * element with SVG Draw is held at once (holdDraw()), until the re-init
 * that follows lets it go — or a moment later, should none follow.
 */
function watchDrawRenders() {
	if ( ! window.MutationObserver || ! document.body ) return;
	const hasShapes = ( node ) => 1 === node.nodeType && ( 'svg' === node.localName || !! node.querySelector?.( 'svg' ) );
	new window.MutationObserver( ( records ) => {
		const seen = new Set();
		records.forEach( ( r ) => {
			if ( ! [ ...r.addedNodes ].some( hasShapes ) ) return;
			const wrapper = r.target.closest?.( '.elementor-element[data-weeline-draw]' );
			if ( wrapper && ! seen.has( wrapper ) ) {
				seen.add( wrapper );
				holdDraw( wrapper, true );
			}
		} );
	} ).observe( document.body, { childList: true, subtree: true } );
}

/**
 * Start driving the canvas.
 *
 * In the canvas, `elementorFrontend.hooks` exists only once the editor's
 * window has called elementorFrontend.init(), after the canvas's own
 * DOMContentLoaded; init() announces itself with the window event
 * `elementor/frontend/init`, before any element renders.
 */
export function startDriver() {
	if ( window.elementorFrontend?.hooks?.addAction ) {
		register();
		return;
	}
	window.addEventListener( 'elementor/frontend/init', register, { once: true } );
}
