/**
 * Weeline — the frontend entry.
 *
 * Sets up `window.weeline` (api.js), then starts every motion on the page
 * on DOMContentLoaded. Module scripts run in order before that event (while
 * readyState is already 'interactive'), so an extension enqueued after this
 * one (Weeline Pro) has registered its types and Timeline extensions by
 * then, and the first pass includes them.
 *
 * Enqueued on pages that use motion (Elementor\Module), on every page while
 * a site-wide feature — smooth scrolling, smooth anchor links — is on
 * (Site\SiteMotion), and in the Elementor editor's canvas
 * (Elementor\EditorAssets), where the canvas entry drives it instead.
 */
import '../css/frontend.css';
import { weeline, emit } from './api.js';
import { initSmoothScroll } from './site/smooth-scroll.js';
import { initAnchors } from './site/anchors.js';

/**
 * Whether this document is the Elementor editor's canvas. The iframe's id is
 * in the markup from the start; `elementor-editor-active` is added by the
 * editor later, so it alone is not enough this early.
 */
function onEditorCanvas() {
	return window.frameElement?.id === 'elementor-preview-iframe'
		|| !! document.body?.classList.contains( 'elementor-editor-active' );
}

function start() {
	// In the editor canvas the page-wide start is skipped: there the canvas
	// entry re-initialises each element as Elementor renders it
	// (canvas/driver.js), so a motion never starts twice. The site-wide
	// features stay out too: a smooth scroll or a hijacked link would be in
	// the way of editing.
	if ( onEditorCanvas() ) {
		emit( 'ready' );
		return;
	}
	// The first pass in pieces (engine/index.js), so the page answers taps and
	// scrolls while it runs; 'ready' still means the first pass is done.
	const pass = weeline.engine.init( { chunked: true } );
	initSmoothScroll( weeline.config );
	if ( weeline.config.anchors?.enabled ) initAnchors( weeline.config.anchors );
	Promise.resolve( pass ).then( () => emit( 'ready' ), () => emit( 'ready' ) );
}

/**
 * Whether DOMContentLoaded has already fired. Module scripts run while
 * readyState is already 'interactive' but before DOMContentLoaded, so
 * readyState alone cannot tell: navigation timing records when the event
 * started (0 until then).
 */
function parsed() {
	if ( 'complete' === document.readyState ) return true;
	if ( 'loading' === document.readyState ) return false;
	const nav = performance.getEntriesByType?.( 'navigation' )?.[ 0 ];
	return !! nav && nav.domContentLoadedEventStart > 0;
}

// The first pass waits for DOMContentLoaded, so every module script after
// this one (Weeline Pro's, which depends on it) has registered its types
// first (N-13). A script that runs after the event (delayed by an
// optimisation plugin) starts at once; `load` is the backstop when the
// browser cannot say.
if ( parsed() ) {
	start();
} else {
	let started = false;
	const once = () => {
		if ( started ) return;
		started = true;
		start();
	};
	document.addEventListener( 'DOMContentLoaded', once, { once: true } );
	window.addEventListener( 'load', once, { once: true } );
}
