/**
 * Several rows selected together: Shift / Cmd / Ctrl click on a bar, or a
 * rubber band over the lanes. The picked rows are moved, aligned and nudged
 * as one.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 2765-2823 (pickedIds, markPicked, togglePick, pickOnly). What the
 * selection looks like (grey for the rest, the footer's tools) is rows.js's
 * `markFocus` and `facts`, reached through hooks.focus.
 */
import { hooks, state, ui } from './state.js';

/** The picked rows that are still drawn. */
export const pickedIds = () => Object.keys( state.picked ).filter( ( id ) => ui.rows[ id ] );

export function markPicked() {
	const many = pickedIds().length > 1;
	Object.keys( ui.rows ).forEach( ( id ) => {
		ui.rows[ id ].line.classList.toggle( 'is-picked', !! state.picked[ id ] && many );
	} );
	hooks.focus();
}

/** Shift / Cmd click: a row into the selection, or out of it. */
export function togglePick( id ) {
	// The first one starts from the row already selected.
	if ( ! pickedIds().length && state.selectedId && state.selectedId !== id && ui.rows[ state.selectedId ] ) {
		state.picked[ state.selectedId ] = true;
	}
	if ( state.picked[ id ] ) delete state.picked[ id ];
	else state.picked[ id ] = true;
	markPicked();
}

/** The selection is just this row (or nothing). */
export function pickOnly( id ) {
	state.picked = {};
	if ( id ) state.picked[ id ] = true;
	markPicked();
}
