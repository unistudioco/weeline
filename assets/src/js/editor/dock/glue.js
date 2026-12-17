/**
 * The dock's way into Elementor and into the canvas.
 *
 * Reads what the panel's elementor.js reads (the selection, an element's
 * settings), and writes through Elementor's own settings command, so undo,
 * history and saving see every change. The canvas is another window: its
 * `weeline.canvas` (canvas.js) rebuilds what the dock changed.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 231-389 (selected, timelineOf, presetOf, effectOf, entranceOf, write,
 * soon, listenTo, reveal) and 2985-3020 (batch; its history step is now
 * elementor.js historyStep(), shared with weeline.spec.write()).
 */
import { __, sprintf } from '../../lib/i18n.js';
import { get, historyStep, nameOf, optionLabel, rowNameOf, selected, timelineOf, write as writeSettings } from '../elementor.js';
import { partOf } from './registry.js';
import { leadPart } from './span.js';
import { hooks, state, ui } from './state.js';
import { invalid } from './util.js';
import { elementId } from '../../lib/element.js';

export { nameOf, rowNameOf, selected, timelineOf };
export const setting = get;

/** The element of a node in the canvas. */
export function containerOf( node ) {
	const id = elementId( node );
	try {
		return id && window.elementor ? window.elementor.getContainer( id ) : null;
	} catch ( e ) {
		return null;
	}
}

/** An element's node in the canvas. */
export function nodeOf( container ) {
	const view = container?.view;
	return view?.el ? view.el : null;
}

/** The canvas's `weeline.canvas` (canvas.js), or null while it loads. */
export function canvasApi() {
	const frame = document.getElementById( 'elementor-preview-iframe' );
	try {
		return frame?.contentWindow?.weeline?.canvas || null;
	} catch ( e ) {
		return null;
	}
}

/** The preset's own name: Fade Up, Blur In… */
export function presetOf( container ) {
	const key = setting( container, 'weeline_effect' ) || 'fade-up';
	const labels = window.weeline?.config?.vocab?.labels || {};
	return labels[ key ] || optionLabel( container, 'weeline_effect', key ) || '';
}

/**
 * The row's label: always the effect, so rows compare like for like. A Split
 * Text entrance says so first; Reveal is the plain case and doesn't. A row
 * with no In (only an SVG Draw) is named by the part that stands for it.
 */
export function effectOf( container, row ) {
	if ( row.nested ) return __( 'Timeline', 'weeline' );
	if ( ! row.in ) return partOf( leadPart( row ) )?.label || '';
	const effect = presetOf( container );
	return row.split ? sprintf( __( 'Split · %s', 'weeline' ), effect ) : effect;
}

/** The bottom bar's fuller account: Split Text by words + lines · mask each line · Fade Up. */
export function entranceOf( container, row ) {
	if ( row.nested ) return __( 'Timeline · its own sequence, played as one step', 'weeline' );
	if ( ! row.split ) return [ __( 'Reveal', 'weeline' ), presetOf( container ) ].join( ' · ' );
	const by = {
		'words,lines': __( 'words + lines', 'weeline' ),
		words: __( 'words', 'weeline' ),
		lines: __( 'lines', 'weeline' ),
		chars: __( 'characters', 'weeline' ),
	};
	const masks = {
		lines: __( 'line', 'weeline' ),
		words: __( 'word', 'weeline' ),
		chars: __( 'character', 'weeline' ),
	};
	const split = setting( container, 'weeline_split_by' ) || 'words,lines';
	const mask = setting( container, 'weeline_split_mask' ) || '';
	const parts = [ sprintf( __( 'Split Text by %s', 'weeline' ), by[ split ] || split ) ];
	if ( masks[ mask ] ) parts.push( sprintf( __( 'mask each %s', 'weeline' ), masks[ mask ] ) );
	parts.push( presetOf( container ) );
	return parts.join( ' · ' );
}

let redrawQueued = false;

/** Redraw on the next frame, however many times it is asked for. */
export function redrawSoon() {
	if ( redrawQueued ) return;
	redrawQueued = true;
	window.requestAnimationFrame( () => {
		redrawQueued = false;
		hooks.update();
	} );
}

/**
 * After an edit: have the canvas rebuild what changed now, not after its
 * debounce (canvas.flush()), show it before Elementor re-renders the element
 * (canvas.rebuild()), and redraw on the next frame rather than at the next
 * 250ms check.
 */
export function soon( container ) {
	try {
		const canvas = canvasApi();
		canvas?.flush?.();
		const node = container && nodeOf( container );
		if ( node ) canvas?.rebuild?.( node );
	} catch ( e ) {}
	redrawSoon();
}

/**
 * Write settings: one Elementor command, one undo step. Never a value the
 * dock computed and that is not a number (see invalid()).
 *
 * @param {Object}              container
 * @param {Record<string, any>} settings
 */
export function write( container, settings ) {
	if ( ! window.$e || ! container ) return;
	const clean = {};
	Object.keys( settings ).forEach( ( key ) => {
		if ( ! invalid( settings[ key ] ) ) clean[ key ] = settings[ key ];
	} );
	if ( ! Object.keys( clean ).length ) return;
	writeSettings( container, clean );
	soon( container );
}

/**
 * Several writes as ONE undo step: a gesture that changes more than one
 * element (a group drag, Paste timing, Align) must undo in one go. Without
 * it, a Delete straight after a drag joined the drag's step, and one undo
 * brought nothing back (see elementor.js historyStep()).
 *
 * @param {() => void} fn The writes.
 */
export function batch( fn ) {
	historyStep( __( 'Timeline', 'weeline' ), fn );
}

/** A Timeline rebuilt in the canvas: redraw from its new map at once. */
export function listenTo( doc ) {
	if ( ! doc || doc === state.listening ) return;
	if ( state.listening ) state.listening.removeEventListener( 'weeline:timeline-built', redrawSoon );
	doc.addEventListener( 'weeline:timeline-built', redrawSoon );
	state.listening = doc;
}

/**
 * Select an element. Only that: the Motion panel follows the selection, so
 * Elementor's own panel is left as it is.
 *
 * @param {Object} container
 */
export function reveal( container ) {
	if ( ! window.$e || ! container ) return;

	try {
		window.$e.run( 'document/elements/select', { container } );
	} catch ( e ) {}

	// Selecting may move the keyboard to Elementor's panel; the dock's own
	// keys (space, arrows) should still act on what was just clicked.
	window.setTimeout( () => {
		if ( ui.root && state.shown ) ui.root.focus( { preventScroll: true } );
	}, 0 );
}
