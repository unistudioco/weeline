/**
 * The Timeline dock's state: what is remembered (where it sits, how big, the
 * zoom), what it is following, and the one `ui` object build.js fills in
 * with the dock's nodes.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 36-230 (state, save, the time helpers), with the editing tools'
 * state (the A-B range, the selected rows, the cascade gap: 190-219).
 * What Pro brings (keyframes, clips, the graph, the route) is not in it.
 */
import { fmt } from './util.js';
import { modes } from './registry.js';

const STORE = 'weelineDock';

export const SNAP = 0.05;
export const SPEEDS = [ 1, 0.5, 0.25, 2 ];
export const NAMES_MIN = 232;
export const NAMES_MAX = 480;
export const PPS_MIN = 40;
export const PPS_MAX = 400;
/** The shortest a bar may be dragged to, seconds (the Duration control's own minimum). */
export const MIN_DURATION = 0.1;
/** How close an edge comes to a magnet before it locks, px. */
export const MAGNET_PX = 8;

function load() {
	try {
		return JSON.parse( window.localStorage.getItem( STORE ) || '{}' ) || {};
	} catch ( e ) {
		return {};
	}
}

const saved = load();

export const state = {
	// Motion mode: the dock shows only while the Motion panel is open (or the
	// Timeline's "Open Timeline Editor" asked), never just because a
	// Timeline's child was selected. Not remembered across loads.
	motion: false,
	closed: !! saved.closed,
	collapsed: !! saved.collapsed,
	floating: !! saved.floating,
	box: saved.box && 'object' === typeof saved.box ? saved.box : null, // { x, y, w, h } while floating
	height: Number( saved.height ) || 300,
	pps: Number( saved.pps ) || 110,
	// The Elements column's width: dragged, remembered, never under NAMES_MIN.
	names: Math.min( NAMES_MAX, Math.max( NAMES_MIN, Number( saved.names ) || NAMES_MIN ) ),
	snap: false !== saved.snap,
	// Cascade's gap: how long after the one before each row starts, seconds.
	cascade: Number.isFinite( Number( saved.cascade ) ) && Number( saved.cascade ) >= 0 ? Number( saved.cascade ) : 0.08,
	loop: false !== saved.loop,
	speed: 1,
	host: null, // Elementor container of what the dock follows
	hostEl: null, // its node in the canvas
	map: null,
	selectedId: null,
	held: false,
	// Playing because the dock said so. A Timeline that has run to its end
	// reports itself paused, so this, not paused(), is what Repeat goes by.
	playing: false,
	// Where a one-element preview stops (playFrom()), or null.
	stopAt: null,
	// An edit's preview, waiting for the rebuild: { id, since } (cueRow()).
	pending: null,
	pendingTimer: 0,
	// A play a rebuild interrupted, to pick up once drawn: { at, stop }.
	resume: null,
	time: 0,
	// The gesture in progress ({ ... } while a bar, grip or group is dragged):
	// nothing redraws the lanes meanwhile.
	drag: null,
	// The A-B loop range { a, b } (seconds) and whether it loops the preview.
	range: null,
	rangeOn: false,
	// Rows selected together (id -> true): moved, aligned and nudged as one.
	picked: {},
	shown: false,
	active: null, // { id, part } — the bar the menu acts on
	mode: 'time', // 'time' (a Timeline) or the name of a registered mode
	listening: null,
};

/** The dock's nodes (build.js) and what it drew (rows.js). */
export const ui = { rows: {} };

/** Late-bound calls between modules that would otherwise import each other. */
export const hooks = {
	update: () => {},
	draw: () => {},
	tick: () => {},
	closeMenu: () => {},
	// The footer's align / distribute / cascade tools (arrange.js) for several picked rows.
	arrange: ( box ) => {},
	// Mark which rows hold the focus and say what is selected (rows.js).
	focus: () => {},
};

export function save() {
	try {
		window.localStorage.setItem( STORE, JSON.stringify( {
			collapsed: state.collapsed,
			closed: state.closed,
			floating: state.floating,
			box: state.box,
			height: state.height,
			pps: state.pps,
			snap: state.snap,
			cascade: state.cascade,
			loop: state.loop,
			names: state.names,
		} ) );
	} catch ( e ) {}
}

/** The registered mode the dock follows, or null for a Timeline. */
export const modeDef = () => ( 'time' === state.mode ? null : modes.get( state.mode ) || null );

/** Snapping: 0.05s on the clock, or the mode's own step. */
export const step = () => modeDef()?.step || SNAP;

export const snapped = ( t ) => ( state.snap ? Math.round( t / step() ) * step() : t );

/** The A-B range that loops the preview now, or null. */
export const inRange = () => ( state.rangeOn && state.range ? state.range : null );

/** A time as the dock shows it: seconds, or what the mode says. */
export const lab = ( t ) => ( modeDef()?.label ? modeDef().label( t ) : fmt( t ) + 's' );

/** The Elements column's width, px: where the lanes start. */
export const nw = () => state.names;

/** Where a time sits in a lane, px. */
export const x = ( t ) => 20 + t * state.pps;

/** Put a bar between two times. */
export function position( node, a, b ) {
	node.style.left = x( a ) + 'px';
	node.style.width = Math.max( 6, ( b - a ) * state.pps ) + 'px';
}
