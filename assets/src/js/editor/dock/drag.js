/**
 * The pointer gestures that edit: dragging a bar (its start) or one of its
 * grips (its length), several picked rows at once, the stagger grip, a
 * marker along the ruler, and the rubber band that picks rows.
 *
 * Every gesture follows the pointer with `track` (pointer.js), moves only the
 * drawn bars while it lasts (nothing redraws, nothing is written), and ends
 * in ONE Elementor settings command (commit.js), so one undo step. Edges lock
 * onto other bars, the playhead, markers and the A-B ends (magnet.js).
 *
 * `registerPart( name, { drag( entry ) -> [ from, to ] | null } )` lets a bar
 * Pro drew be dragged and resized the same way: the dock does the pointer,
 * and commit.js asks the part for the settings.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 4168-4330 (startDrag), 4331-4480 (startGroupDrag, startGroupResize),
 * 3133-3225 (slideRows, startMarquee), 3300-3341 (startStaggerDrag) and
 * 5859-5902 (startMarkerDrag). Left out, Weeline Pro's: clips, the
 * Out bar and its Loop edge, keyframe and track-key drags, a Scroll
 * Animation's span.
 */
import { __, sprintf } from '../../lib/i18n.js';
import { seek, tick } from './clock.js';
import { commit, editable, shiftRow, shiftRows } from './commit.js';
import { batch, reveal, setting, write } from './glue.js';
import { endDragMarks, guide, magnet, magnetTargets, settle, tip } from './magnet.js';
import { markersOf, writeMarkers } from './markers.js';
import { markPicked, pickOnly, pickedIds, togglePick } from './picks.js';
import { timeAt, track } from './pointer.js';
import { activeOf, barFor, partList, partOf } from './registry.js';
import { markActive } from './rows.js';
import { leadOf, leadPart } from './span.js';
import { MIN_DURATION, hooks, lab, nw, position, state, ui, x } from './state.js';
import { el, round } from './util.js';

/** A bar's span, by its part: the In from the map, a registered part's from `drag` (told which bar). */
function spanOf( entry, part, bar = null ) {
	if ( 'in' === part ) return entry.row.in;
	const span = partOf( part )?.drag?.( entry, bar );
	return Array.isArray( span ) && 2 === span.length ? span : null;
}

/** The earliest a bar's start may go: 0, or later where its part says (a Draw starts after its In). */
function floorOf( entry, part, bar = null ) {
	if ( 'in' === part ) return 0;
	const min = Number( partOf( part )?.limits?.( entry, bar )?.min );
	return Number.isFinite( min ) ? Math.max( 0, min ) : 0;
}

/** Every time on a row that moves with its element: its In and what its parts give the magnet. */
function rowEdges( entry ) {
	const out = entry.row.in ? [ entry.row.in[ 0 ], entry.row.in[ 1 ] ] : [];
	partList().forEach( ( part ) => {
		try {
			const more = part.magnet?.( entry );
			if ( Array.isArray( more ) ) more.forEach( ( t ) => Number.isFinite( t ) && out.push( t ) );
		} catch ( e ) {}
	} );
	return out;
}

/** Slide the drawn bars of these rows by delta (while dragging). */
function slideRows( ids, delta ) {
	ids.forEach( ( id ) => {
		ui.track.querySelectorAll( '.weeline-dock__line[data-id="' + id + '"] .weeline-dock__lane > *' ).forEach( ( n ) => {
			n.style.transform = delta ? 'translateX(' + ( delta * state.pps ) + 'px)' : '';
		} );
	} );
}

/**
 * A gesture is over: the lanes may redraw again. A Timeline the canvas rebuilt
 * meanwhile was not drawn (update() waits for `state.drag`): draw it now.
 */
function endGesture() {
	state.drag = null;
	if ( state.map && ui.mapDrawn !== state.map ) hooks.draw();
}

/** A press on a bar or on one of its grips. */
export function startDrag( event, bar ) {
	const line = bar.closest( '.weeline-dock__line' );
	const entry = line && ui.rows[ line.dataset.id ];
	if ( ! entry ) return;

	const part = bar.dataset.part;
	const grip = event.target.closest( '.weeline-dock__grip' );
	const mode = grip ? ( grip.classList.contains( 'weeline-dock__grip--start' ) ? 'start' : 'end' ) : 'move';
	const id = entry.container.id;

	// Shift / Cmd click: add the row to the selection, or take it out.
	if ( event.shiftKey || event.metaKey || event.ctrlKey ) {
		event.preventDefault();
		togglePick( id );
		return;
	}

	// A bar the free tools cannot move (a Then Loop, a bar of a mode that
	// does not say how): a press selects it, as a click does.
	const span = part && editable() ? spanOf( entry, part, bar ) : null;
	if ( ! span ) {
		if ( part ) {
			state.active = activeOf( id, bar );
			markActive();
		}
		reveal( entry.container );
		return;
	}

	// Dragging one of several selected rows moves them all (by the bar that
	// stands for the element: its In, or a Draw-only row's Draw bar); an edge
	// of one of them changes them all by as much.
	const group = pickedIds();
	if ( ( 'in' === part || part === leadPart( entry.row ) ) && group.length > 1 && state.picked[ id ] ) {
		if ( 'move' === mode ) startGroupDrag( event, entry, group );
		else startGroupResize( event, entry, group, part, mode, bar );
		return;
	}

	event.preventDefault();
	event.stopPropagation();

	state.drag = { part, mode, entry, from: span.slice(), now: span.slice(), x0: event.clientX, moved: false, bar };
	ui.drag = { line };
	bar.classList.add( 'is-dragging' );

	const targets = magnetTargets( { [ id ]: true } );
	const floor = floorOf( entry, part, bar );

	const move = ( e ) => {
		const d = state.drag;
		const dt = ( e.clientX - d.x0 ) / state.pps;
		if ( Math.abs( e.clientX - d.x0 ) > 2 ) d.moved = true;

		let a = d.from[ 0 ];
		let b = d.from[ 1 ];
		const len = d.from[ 1 ] - d.from[ 0 ];
		let lock = null;

		if ( 'move' === d.mode ) {
			const rawA = d.from[ 0 ] + dt;
			lock = magnet( [ rawA, rawA + len ], targets, e );
			a = Math.max( floor, settle( rawA, lock ) );
			b = a + len;
		} else if ( 'end' === d.mode ) {
			const rawB = d.from[ 1 ] + dt;
			lock = magnet( [ rawB ], targets, e );
			b = Math.max( a + MIN_DURATION, settle( rawB, lock ) );
		} else {
			const rawS = d.from[ 0 ] + dt;
			lock = magnet( [ rawS ], targets, e );
			a = Math.min( b - MIN_DURATION, Math.max( floor, settle( rawS, lock ) ) );
		}

		guide( lock );
		d.now = [ round( a ), round( b ) ];
		position( d.bar, a, b );

		const at = 'end' === d.mode ? b : a;
		tip( 'end' === d.mode ? lab( b - a ) : lab( at ), nw() + x( at ) );
	};

	const up = () => {
		bar.classList.remove( 'is-dragging' );
		endDragMarks();

		const d = state.drag;
		endGesture();

		if ( ! d.moved ) {
			// A click that never became a drag: it selects.
			position( d.bar, d.from[ 0 ], d.from[ 1 ] );
			state.active = activeOf( d.entry.container.id, d.bar );
			markActive();
			pickOnly( d.entry.container.id );
			reveal( d.entry.container );
			return;
		}

		pickOnly( d.entry.container.id );
		commit( d );
	};

	track( 'grabbing', move, up, true );
}

/** Several rows at once: the dragged bar sets the step, every row keeps its place. */
function startGroupDrag( event, entry, ids ) {
	event.preventDefault();
	event.stopPropagation();

	const from = leadOf( entry.row )[ 0 ];
	const earliest = Math.min( ...ids.map( ( i ) => ( leadOf( ui.rows[ i ].row ) ? leadOf( ui.rows[ i ].row )[ 0 ] : Infinity ) ) );
	const x0 = event.clientX;
	let delta = 0;
	ui.drag = { line: entry.line };
	state.drag = { group: true };

	const except = {};
	const edges = [];
	ids.forEach( ( i ) => {
		except[ i ] = true;
		edges.push( ...rowEdges( ui.rows[ i ] ) );
	} );
	const targets = magnetTargets( except );

	const move = ( e ) => {
		const raw = ( e.clientX - x0 ) / state.pps;
		const lock = magnet( edges.map( ( t ) => t + raw ), targets, e );
		const wanted = lock ? raw + lock.shift : settle( from + raw, null ) - from;
		guide( lock );
		delta = round( Math.max( -earliest, wanted ) );
		slideRows( ids, delta );
		tip( ( delta >= 0 ? '+' : '' ) + lab( delta ), nw() + x( from + delta ) );
	};

	const up = () => {
		endDragMarks();
		endGesture();
		if ( Math.abs( delta ) < 0.0005 ) {
			slideRows( ids, 0 );
			return;
		}
		// One undo step for all the rows.
		batch( () => {
			ids.forEach( ( id ) => {
				if ( ui.rows[ id ] ) shiftRow( ui.rows[ id ], delta );
			} );
		} );
	};

	track( 'grabbing', move, up, true );
}

/**
 * Several rows' edges at once. The dragged edge sets the step and every
 * selected bar of the same kind moves that edge by the same seconds: 0.4s,
 * 0.8s and 1.2s dragged +0.2s become 0.6s, 1.0s and 1.4s. A bar that would
 * go under the shortest length stops there on its own.
 */
function startGroupResize( event, entry, ids, part, mode, pressed ) {
	event.preventDefault();
	event.stopPropagation();

	const drags = [];
	ids.forEach( ( i ) => {
		const e = ui.rows[ i ];
		// The pressed bar on its own row; on the others, the bar of the same key.
		const bar = e && ( e === entry ? pressed : barFor( e, part, pressed?.dataset.key ) );
		const span = bar && ! e.row.sceneHead && ! e.row.nested && spanOf( e, part, bar );
		if ( ! span ) return;
		drags.push( { part, mode, entry: e, from: span.slice(), now: span.slice(), moved: false, bar, floor: floorOf( e, part, bar ) } );
	} );

	const lead = drags.find( ( d ) => d.entry === entry );
	if ( ! lead ) return;

	const edge = 'end' === mode ? 1 : 0;
	const x0 = event.clientX;
	let delta = 0;
	ui.drag = { line: entry.line };
	state.drag = { group: true };
	drags.forEach( ( d ) => d.bar.classList.add( 'is-dragging' ) );

	const except = {};
	ids.forEach( ( i ) => {
		except[ i ] = true;
	} );
	const targets = magnetTargets( except );

	const move = ( e ) => {
		const raw = lead.from[ edge ] + ( e.clientX - x0 ) / state.pps;
		const lock = magnet( [ raw ], targets, e );
		guide( lock );
		delta = round( settle( raw, lock ) - lead.from[ edge ] );

		drags.forEach( ( d ) => {
			let a = d.from[ 0 ];
			let b = d.from[ 1 ];
			if ( 'end' === mode ) b = Math.max( a + MIN_DURATION, b + delta );
			else a = Math.min( b - MIN_DURATION, Math.max( d.floor, a + delta ) );
			d.now = [ round( a ), round( b ) ];
			d.moved = d.now[ 0 ] !== d.from[ 0 ] || d.now[ 1 ] !== d.from[ 1 ];
			position( d.bar, a, b );
		} );

		// The step, then the dragged bar's new length.
		tip( ( delta >= 0 ? '+' : '' ) + lab( delta ) + ' · ' + lab( lead.now[ 1 ] - lead.now[ 0 ] ), nw() + x( lead.now[ edge ] ) );
	};

	const up = () => {
		endDragMarks();
		drags.forEach( ( d ) => d.bar.classList.remove( 'is-dragging' ) );
		endGesture();

		const changed = drags.filter( ( d ) => d.moved );
		if ( ! changed.length ) {
			drags.forEach( ( d ) => position( d.bar, d.from[ 0 ], d.from[ 1 ] ) );
			return;
		}
		// One undo step for the lot; the selection stays for the next edit.
		batch( () => changed.forEach( commit ) );
	};

	track( 'ew-resize', move, up, true );
}

/** Drag the stagger handle: the gap between pieces, the first piece fixed. */
export function startStaggerDrag( event, grip ) {
	const entry = ui.rows[ grip.closest( '.weeline-dock__line' )?.dataset.id ];
	if ( ! entry || ! entry.row.pieces ) return;
	event.preventDefault();
	event.stopPropagation();

	const row = entry.row;
	const p = row.pieces;
	const x0 = event.clientX;
	const t0 = row.in[ 0 ] + p.each * ( p.n - 1 );
	let each = p.each;
	let moved = false;
	ui.drag = { line: entry.line };
	state.drag = { stagger: true };

	const targets = magnetTargets( { [ entry.container.id ]: true } );

	const move = ( e ) => {
		if ( Math.abs( e.clientX - x0 ) > 2 ) moved = true;
		const raw = t0 + ( e.clientX - x0 ) / state.pps;
		const lock = magnet( [ raw ], targets, e );
		guide( lock );
		const t = Math.max( row.in[ 0 ], lock ? lock.at : raw );
		each = Math.round( ( t - row.in[ 0 ] ) / ( p.n - 1 ) * 1000 ) / 1000;
		grip.style.left = x( row.in[ 0 ] + each * ( p.n - 1 ) ) + 'px';
		tip( sprintf( __( '%s apart', 'weeline' ), lab( each ) ), nw() + x( row.in[ 0 ] + each * ( p.n - 1 ) ) );
	};

	const up = () => {
		endDragMarks();
		endGesture();
		if ( ! moved || each === p.each ) {
			grip.style.left = x( row.in[ 0 ] + p.each * ( p.n - 1 ) ) + 'px';
			return;
		}
		// Stored as the gap in seconds; the stagger switches on with it.
		const settings = { weeline_stagger_duration: each };
		if ( 'yes' !== setting( entry.container, 'weeline_stagger' ) ) settings.weeline_stagger = 'yes';
		write( entry.container, settings );
	};

	track( 'ew-resize', move, up, true );
}

/** Drag a marker along the ruler; a click without moving goes to it. */
export function startMarkerDrag( event, flag ) {
	event.preventDefault();
	event.stopPropagation();

	const index = Number( flag.getAttribute( 'data-marker' ) );
	const list = markersOf();
	if ( ! list[ index ] ) return;

	const from = list[ index ].t;
	const x0 = event.clientX;
	let moved = false;
	let now = from;
	ui.drag = { line: ui.ruler.parentNode };
	const targets = magnetTargets( {} ).filter( ( t ) => Math.abs( t - from ) > 0.0005 );
	const lineEl = ui.track.querySelectorAll( '.weeline-dock__marker-line' )[ index ];

	const move = ( e ) => {
		if ( Math.abs( e.clientX - x0 ) > 2 ) moved = true;
		if ( ! moved ) return;
		const raw = Math.max( 0, from + ( e.clientX - x0 ) / state.pps );
		const lock = magnet( [ raw ], targets, e );
		guide( lock );
		now = round( Math.max( 0, settle( raw, lock ) ) );
		flag.style.left = x( now ) + 'px';
		if ( lineEl ) lineEl.style.left = ( nw() + x( now ) ) + 'px';
		tip( lab( now ), nw() + x( now ) );
	};

	const up = () => {
		endDragMarks();
		if ( ! moved ) {
			seek( from );
			tick();
			return;
		}
		list[ index ].t = now;
		writeMarkers( list );
	};

	track( 'grabbing', move, up, true );
}

/**
 * Rubber band on empty lane space: the rows whose bars it touches are
 * picked. A click instead shows that moment.
 */
export function startMarquee( event ) {
	event.preventDefault();
	const additive = event.shiftKey || event.metaKey || event.ctrlKey;
	const base = additive ? Object.assign( {}, state.picked ) : {};
	const x0 = event.clientX;
	const y0 = event.clientY;
	let box = null;
	let moved = false;

	const move = ( e ) => {
		if ( ! moved && Math.abs( e.clientX - x0 ) + Math.abs( e.clientY - y0 ) < 4 ) return;
		moved = true;
		state.drag = { marquee: true };
		if ( ! box ) {
			box = el( 'span', 'weeline-dock__marquee' );
			ui.track.appendChild( box );
		}

		const r = ui.track.getBoundingClientRect();
		const left = Math.min( x0, e.clientX );
		const top = Math.min( y0, e.clientY );
		const right = Math.max( x0, e.clientX );
		const bottom = Math.max( y0, e.clientY );
		box.style.left = ( left - r.left ) + 'px';
		box.style.top = ( top - r.top ) + 'px';
		box.style.width = ( right - left ) + 'px';
		box.style.height = ( bottom - top ) + 'px';

		const picked = Object.assign( {}, base );
		Object.keys( ui.rows ).forEach( ( id ) => {
			const shapes = ui.track.querySelectorAll( '.weeline-dock__line[data-id="' + id + '"] .weeline-dock__bar' );
			Array.prototype.some.call( shapes, ( n ) => {
				const b = n.getBoundingClientRect();
				const hit = b.right >= left && b.left <= right && b.bottom >= top && b.top <= bottom;
				if ( hit ) picked[ id ] = true;
				return hit;
			} );
		} );
		state.picked = picked;
		markPicked();
	};

	const up = () => {
		if ( box ) box.remove();
		if ( moved ) {
			endGesture();
			return;
		}
		if ( ! additive ) pickOnly( null );
		seek( timeAt( x0 ) );
		tick();
	};

	track( 'crosshair', move, up, true );
}

/**
 * Alt + arrow: nudge the picked rows (or the active one) by one snap step;
 * with Shift, ten.
 *
 * @param {number}  direction 1 or -1.
 * @param {boolean} big       Shift held.
 * @param {number}  step      The snap step, seconds.
 */
export function nudge( direction, big, step ) {
	if ( ! editable() ) return;
	let ids = pickedIds();
	if ( ! ids.length && state.active && ui.rows[ state.active.id ] ) ids = [ state.active.id ];
	if ( ! ids.length && state.selectedId && ui.rows[ state.selectedId ] ) ids = [ state.selectedId ];
	ids = ids.filter( ( id ) => leadOf( ui.rows[ id ].row ) );
	if ( ! ids.length ) return;
	const by = ( big ? 10 : 1 ) * step * direction;
	const first = Math.min( ...ids.map( ( i ) => leadOf( ui.rows[ i ].row )[ 0 ] ) );
	shiftRows( ids, round( Math.max( -first, by ) ) );
}
