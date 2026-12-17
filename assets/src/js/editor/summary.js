/**
 * The summary at the top of the Weeline section in Elementor's panel: the
 * element's effects by name, a button that opens the Motion panel, and a
 * switch that folds the section's controls away — the Motion panel edits
 * them. Folded is the default and a per-person choice (localStorage); "Edit
 * in the panel" unfolds on its way to a control.
 *
 * Elementor draws a section's controls as siblings of its heading, not
 * inside it, so folding marks the controls after the summary, up to the next
 * section, and hides what is marked.
 *
 * The markup is a raw HTML control, `weeline_summary` (Elementor\Module); this
 * fills it in whenever Elementor draws it and whenever the element's settings
 * change.
 *
 * Ported from ns-framework assets/src/js/motion-editor/summary.js
 * (@62ac893).
 */
import { __ } from '../lib/i18n.js';
import { selected } from './elementor.js';
import { effectsOf } from './effects.js';

const FOLD = 'weelineFolded';

/** Folded unless the person unfolded it. */
export function folded() {
	try {
		return '0' !== window.localStorage.getItem( FOLD );
	} catch ( e ) {
		return true;
	}
}

export function setFolded( on ) {
	try {
		window.localStorage.setItem( FOLD, on ? '1' : '0' );
	} catch ( e ) {}
	document.querySelectorAll( '#elementor-panel .weeline-panel-summary' ).forEach( fold );
}

/** Mark the summary's own section's controls, and hide or show them. */
function fold( node ) {
	const row = node.closest( '.elementor-control' );
	const on = folded();
	for ( let el = row && row.nextElementSibling; el; el = el.nextElementSibling ) {
		if ( el.classList.contains( 'elementor-control-type-section' ) ) break;
		el.classList.add( 'weeline-panel-fold-item' );
	}
	row?.parentElement?.classList.toggle( 'weeline-panel-folded', on );
	const more = node.querySelector( '.weeline-panel-summary__more' );
	if ( more ) {
		more.setAttribute( 'aria-expanded', on ? 'false' : 'true' );
		more.textContent = on ? __( 'Show all controls', 'weeline' ) : __( 'Hide the controls', 'weeline' );
	}
}

/** The effects' names, for the selected element. */
export function summary( container = selected() ) {
	return effectsOf( container ).map( ( e ) => ( e.off ? e.name + ' (' + __( 'hidden', 'weeline' ) + ')' : e.name ) );
}

function fill( node ) {
	fold( node );
	const list = node.querySelector( '.weeline-panel-summary__list' );
	if ( ! list ) return;
	const names = summary();
	list.textContent = names.length ? names.join( ' · ' ) : __( 'No effects yet', 'weeline' );
	list.classList.toggle( 'is-empty', ! names.length );
}

/**
 * @param {() => void} open Opens the Motion panel.
 */
export function watchSummary( open ) {
	const panel = document.getElementById( 'elementor-panel' );
	if ( ! panel ) return;

	panel.addEventListener( 'click', ( event ) => {
		const target = event.target.closest ? event.target : null;
		// The Timeline's "Open Timeline Editor" is motion mode too: the
		// Motion panel opens with the dock (the dock hears the click itself).
		if ( target?.closest( '[data-weeline-timeline-open]' ) ) {
			open();
			return;
		}
		if ( target?.closest( '.weeline-panel-summary__open' ) ) {
			event.preventDefault();
			open();
		} else if ( target?.closest( '.weeline-panel-summary__more' ) ) {
			event.preventDefault();
			setFolded( ! folded() );
		}
	} );

	let queued = false;
	const refresh = () => {
		if ( queued ) return;
		queued = true;
		window.requestAnimationFrame( () => {
			queued = false;
			panel.querySelectorAll( '.weeline-panel-summary' ).forEach( fill );
		} );
	};

	// Elementor draws the section when it opens; settings change it after.
	new MutationObserver( ( records ) => {
		if ( records.some( ( r ) => Array.prototype.some.call( r.addedNodes, ( n ) => 1 === n.nodeType && ( n.matches?.( '.weeline-panel-summary' ) || n.querySelector?.( '.weeline-panel-summary' ) ) ) ) ) refresh();
	} ).observe( panel, { childList: true, subtree: true } );
	window.$e?.commands?.on?.( 'run:after', ( component, command ) => {
		if ( /^document\/(elements\/settings|history\/(undo|redo))/.test( command ) ) refresh();
	} );
}
