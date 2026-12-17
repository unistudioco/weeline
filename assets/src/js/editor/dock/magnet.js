/**
 * Magnetic edges, the guide line and the drag tooltip.
 *
 * While dragging, an edge within MAGNET_PX of another bar's start or end,
 * the playhead, the A-B ends, a marker or 0 locks onto it, with a guide line;
 * otherwise the grid snap applies. Snap off turns both off, and Alt held
 * while dragging ignores them for that move.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 4067-4130 (magnetTargets, magnet, guide, settle) and 4158-4166 (tip).
 * Left out: a scene head, keyframes and an Out bar as targets (Weeline
 * Pro's: its parts add theirs through `magnet` in registerPart).
 */
import { markersOf } from './markers.js';
import { partList } from './registry.js';
import { MAGNET_PX, nw, snapped, state, ui, x } from './state.js';
import { el } from './util.js';

/**
 * Every time an edge may lock onto.
 *
 * @param {Record<string, boolean>} except Rows being dragged (id -> true).
 * @return {number[]}
 */
export function magnetTargets( except ) {
	// The playhead only while it stands still (the dock holds the clock and is
	// not playing it): a Timeline running, by the dock's Play or on its own,
	// would pull an edge onto wherever the clock happens to be (Q-080).
	const out = state.held && ! state.playing ? [ 0, state.time ] : [ 0 ];
	Object.keys( ui.rows ).forEach( ( id ) => {
		if ( except[ id ] ) return;
		const entry = ui.rows[ id ];
		const r = entry.row;
		if ( r.sceneHead ) return;
		if ( r.in ) out.push( r.in[ 0 ], r.in[ 1 ] );
		// A part Pro drew (an Out bar, keyframes) may add its own times.
		partList().forEach( ( part ) => {
			try {
				const more = part.magnet?.( entry );
				if ( Array.isArray( more ) ) more.forEach( ( t ) => Number.isFinite( t ) && out.push( t ) );
			} catch ( e ) {}
		} );
	} );
	if ( state.rangeOn && state.range ) out.push( state.range.a, state.range.b );
	markersOf().forEach( ( m ) => out.push( m.t ) );
	return out;
}

/**
 * The nearest lock for any of `edges` (times being dragged), or null:
 * `shift` moves the dragged thing so that edge lands on `at`.
 *
 * @param {number[]}     edges
 * @param {number[]}     targets
 * @param {PointerEvent} [event]
 * @return {{ shift: number, at: number } | null}
 */
export function magnet( edges, targets, event ) {
	if ( ! state.snap || ( event && event.altKey ) ) return null;
	const limit = MAGNET_PX / state.pps;
	let best = null;
	edges.forEach( ( edge ) => {
		targets.forEach( ( target ) => {
			const shift = target - edge;
			if ( Math.abs( shift ) <= limit && ( ! best || Math.abs( shift ) < Math.abs( best.shift ) ) ) best = { shift, at: target };
		} );
	} );
	return best;
}

/** Where a magnet locked (a guide line down the track), or nothing. */
export function guide( lock ) {
	if ( ! ui.guide ) ui.guide = el( 'span', 'weeline-dock__guide' );
	if ( ! lock ) {
		ui.guide.remove();
		return;
	}
	if ( ! ui.guide.isConnected ) ui.track.appendChild( ui.guide );
	ui.guide.style.left = ( nw() + x( lock.at ) ) + 'px';
}

/** Grid snap unless an edge locked; `edge` is the dragged time. */
export const settle = ( edge, lock ) => ( lock ? edge + lock.shift : snapped( edge ) );

/** The drag's tooltip, over the row being dragged. */
export function tip( text, left ) {
	if ( ! ui.tip ) {
		ui.tip = el( 'span', 'weeline-dock__tip' );
		ui.track.appendChild( ui.tip );
	}
	ui.tip.textContent = text;
	ui.tip.style.left = left + 'px';
	ui.tip.style.top = ui.drag.line.offsetTop + 'px';
}

/** Take the guide and the tooltip away: a drag has ended. */
export function endDragMarks() {
	guide( null );
	if ( ui.tip ) {
		ui.tip.remove();
		ui.tip = null;
	}
}
