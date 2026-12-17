/**
 * Writing a gesture back as the settings that produce it: a bar's new start
 * and length (commit), and moving whole elements by some seconds (shiftRow,
 * moveRows).
 *
 * Every write goes through Elementor's settings command (glue.js `write`), so
 * a gesture is one undo step; a gesture over several rows (moveRows) is one
 * step through `batch`.
 *
 * The stored values (kept exactly as the motion system they come from wrote them):
 *   weeline_position   Sequence Position: seconds from the Timeline's start, a
 *                 STRING, "1.25". The engine adds the element's own Delay to
 *                 it, so a bar that starts at 2s with a 0.5s Delay is
 *                 written as "1.5".
 *   weeline_duration   Duration: a NUMBER, seconds. A staggered In bar is longer
 *                 than one piece, so what the stagger adds beyond one
 *                 piece's Duration is kept when the bar is stretched.
 *   weeline_stagger_duration   the gap between pieces, seconds.
 *
 * Pro's parts join in through registerPart (registry.js): every part's
 * `commit( d, settings )` runs for each drag (`d.part` says which bar was
 * dragged: a part's own settings are added there, and Pro may add to or
 * replace what the free ones are for the In bar), and `shift( entry, delta,
 * settings )` for each element moved whole. A registered mode may own the
 * settings instead (its `commit( d )` and `shift( entry, delta )` return
 * them).
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 3021-3079 (shiftRows, moveRows, shiftRow) and 4481-4549 (commit):
 * the Animation In branch only. Scroll Keyframes, Scroll Scene, tracks, Out
 * and clips are Weeline Pro's, through the seams above.
 */
import { batch, setting, write } from './glue.js';
import { partList } from './registry.js';
import { MIN_DURATION, modeDef, ui } from './state.js';
import { round } from './util.js';

/** Whether the free tools may edit what the dock shows: a Timeline, or a mode that says how. */
export const editable = () => ! modeDef() || 'function' === typeof modeDef().commit;

/**
 * Run what Pro's parts do with a gesture's settings.
 *
 * @param {string}   hook     'commit' or 'shift'.
 * @param {Object}   subject  The drag, or the entry shifted.
 * @param {Object[]} args
 * @param {Object}   settings
 * @return {Object} The settings.
 */
function through( hook, subject, args, settings ) {
	partList().forEach( ( part ) => {
		try {
			part[ hook ]?.( subject, ...args, settings );
		} catch ( e ) {
			// A part that fails leaves the gesture as it was.
		}
	} );
	return settings;
}

/**
 * The settings a drag produces.
 *
 * @param {{ part: string, mode: string, entry: Object, from: number[], now: number[] }} d
 *        mode: 'move', 'start', 'end' or 'both' (a pasted span).
 * @return {Object}
 */
export function settingsOf( d ) {
	const c = d.entry.container;
	let settings = {};

	if ( 'function' === typeof modeDef()?.commit ) {
		settings = modeDef().commit( d ) || {};
	} else if ( 'in' === d.part ) {
		const delay = Math.max( 0, Number( setting( c, 'weeline_delay' ) ) || 0 );
		const duration = Number( setting( c, 'weeline_duration' ) ) || 0.8;
		const extra = Math.max( 0, ( d.from[ 1 ] - d.from[ 0 ] ) - duration );

		if ( d.now[ 0 ] !== d.from[ 0 ] ) settings.weeline_position = String( round( Math.max( 0, d.now[ 0 ] - delay ) ) );
		if ( 'move' !== d.mode ) settings.weeline_duration = round( Math.max( MIN_DURATION, ( d.now[ 1 ] - d.now[ 0 ] ) - extra ) );
	}

	return through( 'commit', d, [], settings );
}

/**
 * Write a drag back as the settings that produce it. One write, one undo step.
 *
 * @param {Object} d See settingsOf().
 */
export function commit( d ) {
	const settings = settingsOf( d );
	if ( Object.keys( settings ).length ) write( d.entry.container, settings );
}

/**
 * Move one element by `delta` seconds: its place in the sequence (its start,
 * minus its own Delay, never before 0).
 *
 * @param {Object} entry
 * @param {number} delta
 */
export function shiftRow( entry, delta ) {
	// A nested Timeline (`nested`) is placed by its own settings, not dragged.
	if ( entry.row.sceneHead || entry.row.nested ) return;

	let settings;
	if ( 'function' === typeof modeDef()?.shift ) {
		settings = modeDef().shift( entry, delta ) || {};
	} else {
		settings = {};
		// A row with no In (only an SVG Draw) moves through its part's `shift`.
		if ( entry.row.in ) {
			const delay = Math.max( 0, Number( setting( entry.container, 'weeline_delay' ) ) || 0 );
			const start = Math.max( 0, entry.row.in[ 0 ] + delta - delay );
			settings.weeline_position = String( round( start ) );
		}
	}

	through( 'shift', entry, [ delta ], settings );
	if ( Object.keys( settings ).length ) write( entry.container, settings );
}

/** Each row by its own delta (id -> seconds), as one undo step. */
export function moveRows( deltas ) {
	const ids = Object.keys( deltas ).filter( ( id ) => Math.abs( deltas[ id ] ) > 0.0005 );
	if ( ! ids.length ) return;
	batch( () => {
		ids.forEach( ( id ) => {
			const entry = ui.rows[ id ];
			if ( entry ) shiftRow( entry, deltas[ id ] );
		} );
	} );
}

/**
 * Whole elements by `delta` seconds, as one undo step.
 *
 * @param {string[]} ids
 * @param {number}   delta
 */
export function shiftRows( ids, delta ) {
	if ( ! delta ) return;
	const deltas = {};
	ids.forEach( ( id ) => {
		deltas[ id ] = delta;
	} );
	moveRows( deltas );
}
