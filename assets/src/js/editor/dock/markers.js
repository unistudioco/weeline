/**
 * Markers: named moments on the ruler.
 *
 * A flag on the ruler (drag it, double-click to rename, right-click for the
 * rest) and a dashed line down the lanes. Bars snap to them (magnet.js). Kept
 * on the Timeline in its hidden `weeline_timeline_markers` control, in the dock's
 * own units, and never played on the page.
 *
 * The stored value is a JSON string, `[{"t":1.2,"name":"Click"}]` (seconds,
 * sorted by time, a name of up to 40 characters), or '' for none. It is
 * stored data: Elementor keeps it with the Timeline in the page's
 * `_elementor_data`, so its shape never changes.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 951-961 (drawing), 5784-5858 and 5903-5931 (markersRaw, markersOf,
 * writeMarkers, addMarker, deleteMarker, renameMarker, openRulerMenu); the
 * drag is in drag.js (5859-5902, startMarkerDrag).
 */
import { __, sprintf } from '../../lib/i18n.js';
import { copyTiming, pasteTiming, timingClip } from './copy-paste.js';
import { setting } from './glue.js';
import { write as writeSettings } from '../elementor.js';
import { menuAt } from './menu.js';
import { timeAt } from './pointer.js';
import { hooks, lab, nw, snapped, state, ui, x } from './state.js';
import { el, round } from './util.js';

const MAX_NAME = 40;

/** The stored value as it is: a string. */
export function markersRaw() {
	const raw = state.host ? setting( state.host, 'weeline_timeline_markers' ) : '';
	return 'string' === typeof raw ? raw : '';
}

/**
 * The markers, as { t, name } in time order of storage. Whatever is stored
 * that is not a marker is left out.
 *
 * @return {{ t: number, name: string }[]}
 */
export function markersOf() {
	try {
		const list = JSON.parse( markersRaw() || '[]' );
		if ( ! Array.isArray( list ) ) return [];
		return list
			.filter( ( m ) => m && Number.isFinite( Number( m.t ) ) )
			.map( ( m ) => ( { t: Math.max( 0, Number( m.t ) ), name: String( m.name || '' ).slice( 0, MAX_NAME ) } ) );
	} catch ( e ) {
		return [];
	}
}

/**
 * Saved without rebuilding the Timeline: nothing on the page reads them. One
 * Elementor command, so one undo step.
 *
 * @param {{ t: number, name: string }[]} list
 */
export function writeMarkers( list ) {
	if ( ! state.host || ! window.$e ) return;
	list.sort( ( a, b ) => a.t - b.t );
	const value = list.length ? JSON.stringify( list.map( ( m ) => ( { t: round( m.t ), name: m.name } ) ) ) : '';
	writeSettings( state.host, { weeline_timeline_markers: value } );
	hooks.draw();
}

/** Put the flags on the ruler and the lines down the lanes (called by the ruler's drawing). */
export function drawMarkers( ruler ) {
	ui.markersDrawn = markersRaw();
	markersOf().forEach( ( m, i ) => {
		const flag = el( 'span', 'weeline-dock__marker', { 'data-marker': String( i ), title: ( m.name ? m.name + ' · ' : '' ) + lab( m.t ) } );
		flag.style.left = x( m.t ) + 'px';
		flag.appendChild( el( 'span', 'weeline-dock__marker-name', { text: m.name || __( 'Marker', 'weeline' ) } ) );
		ruler.appendChild( flag );
		const mark = el( 'span', 'weeline-dock__marker-line' );
		mark.style.left = ( nw() + x( m.t ) ) + 'px';
		ui.track.appendChild( mark );
	} );
}

export function addMarker( t ) {
	const list = markersOf();
	t = round( Math.max( 0, t ) );
	if ( list.some( ( m ) => Math.abs( m.t - t ) < 0.001 ) ) return;
	list.push( { t, name: sprintf( __( 'Marker %s', 'weeline' ), list.length + 1 ) } );
	writeMarkers( list );
	const index = markersOf().findIndex( ( m ) => Math.abs( m.t - t ) < 0.001 );
	if ( index > -1 ) renameMarker( index );
}

export function deleteMarker( index ) {
	const list = markersOf();
	list.splice( index, 1 );
	writeMarkers( list );
}

/** An input over the marker's name: Enter keeps it, Escape leaves it. */
export function renameMarker( index ) {
	const flag = ui.ruler && ui.ruler.querySelector( '.weeline-dock__marker[data-marker="' + index + '"]' );
	const list = markersOf();
	if ( ! flag || ! list[ index ] ) return;

	const input = el( 'input', 'weeline-dock__marker-input', { type: 'text', value: list[ index ].name, maxlength: String( MAX_NAME ), 'aria-label': __( 'Marker name', 'weeline' ) } );
	flag.appendChild( input );
	input.focus();
	input.select();

	let done = false;
	const finish = ( keep ) => {
		if ( done ) return;
		done = true;
		const name = input.value.trim();
		input.remove();
		if ( keep && name !== list[ index ].name ) {
			list[ index ].name = name;
			writeMarkers( list );
		}
		ui.root.focus( { preventScroll: true } );
	};

	input.addEventListener( 'keydown', ( event ) => {
		event.stopPropagation();
		if ( 'Enter' === event.key ) finish( true );
		else if ( 'Escape' === event.key ) finish( false );
	} );
	input.addEventListener( 'blur', () => finish( true ) );
	input.addEventListener( 'pointerdown', ( event ) => event.stopPropagation() );
}

/**
 * The ruler's right-click menu: add a marker where it was pressed; on a
 * marker, rename or delete it. Copy and paste timing (copy-paste.js) are on
 * a Timeline's ruler too.
 */
export function openRulerMenu( clientX, clientY ) {
	const t = snapped( timeAt( clientX ) );
	const found = document.elementFromPoint( clientX, clientY )?.closest?.( '.weeline-dock__marker' );
	const index = found ? Number( found.getAttribute( 'data-marker' ) ) : -1;
	const list = markersOf();
	const title = index > -1 && list[ index ] ? ( list[ index ].name || __( 'Marker', 'weeline' ) ) + ' · ' + lab( list[ index ].t ) : lab( t );

	let items;
	if ( index > -1 ) {
		items = [
			{ icon: 'edit', label: __( 'Rename', 'weeline' ) + '…', action: () => renameMarker( index ) },
			{ icon: 'trash', label: __( 'Delete marker', 'weeline' ), danger: true, action: () => deleteMarker( index ) },
		];
	} else {
		items = [ { icon: 'flag', label: __( 'Add marker here', 'weeline' ), keys: 'M', action: () => addMarker( t ) } ];
		if ( 'time' === state.mode ) {
			items.push(
				'sep',
				{ icon: 'copy', label: __( 'Copy this Timeline’s timing', 'weeline' ), action: copyTiming },
				{ icon: 'paste', label: __( 'Paste timing onto this Timeline', 'weeline' ), action: pasteTiming, disabled: ! timingClip() }
			);
		}
	}
	menuAt( clientX, clientY, title, items );
}
