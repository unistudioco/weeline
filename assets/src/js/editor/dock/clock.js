/**
 * The dock's clock: play, pause, scrub, step, and the playhead.
 *
 * The dock drives the Timeline through its handle (`_weelineTimeline`,
 * kit/handle.js: time, paused, progress, play, pause, isActive, timeScale,
 * restart), never the engine. While it has the clock (after a play, pause or
 * scrub) it sets `_weelineDockHold` on the Timeline's node, which tells the
 * engine's In View and off-screen watchers to leave the Timeline alone.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 3461-3639 (the clock) and 5631-5700 (playFrom, cueRow, playPending).
 * The A-B range in tick() (4 lines of 3574-3590) and togglePlay() (3514-3535).
 */
import { __ } from '../../lib/i18n.js';
import { playIcon } from './icons.js';
import { leadOf, wholeOf } from './span.js';
import { inRange, lab, modeDef, nw, state, ui, x } from './state.js';
import { el, fmt } from './util.js';

/** The Timeline's clock handle, or nothing while it is being rebuilt. */
export const tl = () => state.map && state.map.tl;

export function hold( on ) {
	state.held = on;
	if ( state.hostEl ) state.hostEl._weelineDockHold = on;
}

/** Give the clock back: the engine's watchers may play the Timeline again. */
export function release() {
	const timeline = tl();
	if ( timeline ) timeline.timeScale( 1 );
	if ( state.hostEl ) delete state.hostEl._weelineDockHold;
	state.held = false;
	state.playing = false;
}

/** Bring the Timeline into the canvas's view, so what plays can be seen. */
function ensureVisible() {
	const node = state.hostEl;
	if ( ! node || ! node.ownerDocument ) return;
	const view = node.ownerDocument.defaultView;
	const rect = node.getBoundingClientRect();
	if ( rect.bottom < 0 || rect.top > view.innerHeight ) node.scrollIntoView( { block: 'center' } );
}

/** The playhead to `t`: the Timeline held there, the canvas posed. */
export function seek( t ) {
	const timeline = tl();
	if ( ! timeline ) return;
	if ( ! state.held ) ensureVisible();
	hold( true );
	state.time = Math.max( 0, Math.min( t, state.map.round ) );
	state.playing = false;
	state.stopAt = null;
	timeline.pause();
	timeline.time( state.time );
}

export function togglePlay() {
	const timeline = tl();
	if ( ! timeline ) return;
	state.stopAt = null;
	state.pending = null;
	ensureVisible();
	hold( true );
	if ( timeline.paused() || ! timeline.isActive() ) {
		// With an A-B range on, play starts at A unless the playhead is inside it.
		const r = inRange();
		if ( r && ( timeline.time() < r.a || timeline.time() >= r.b - 0.01 ) ) {
			timeline.time( r.a, false );
			timeline.play();
		} else if ( timeline.progress() >= 1 && ! state.map.repeat ) {
			timeline.restart();
		} else {
			timeline.play();
		}
		state.playing = true;
	} else {
		state.playing = false;
		timeline.pause();
	}
}

/**
 * Step to the previous or next stop: the start, where each element starts,
 * the end. Both ways over the same stops, so Previous undoes Next; past
 * either end it stays there.
 *
 * @param {number} by 1 for next, -1 for previous.
 */
export function stepTo( by ) {
	const timeline = tl();
	if ( ! timeline ) return;
	const now = timeline.time();
	const stops = [ 0, state.map.round ];
	state.map.rows.forEach( ( r ) => {
		const lead = leadOf( r );
		if ( lead ) stops.push( lead[ 0 ] );
	} );
	stops.sort( ( a, b ) => a - b );

	const to = by > 0
		? stops.filter( ( t ) => t > now + 0.01 )[ 0 ]
		: stops.filter( ( t ) => t < now - 0.01 ).pop();
	seek( undefined === to ? ( by > 0 ? state.map.round : 0 ) : to );
}

/** Play from where one row starts to where it is done, then pause (playFrom()). */
function playPending() {
	const p = state.pending;
	window.clearTimeout( state.pendingTimer );
	state.pending = null;
	if ( p ) playFrom( p.id );
}

/**
 * The playhead and the clock's readouts, once a frame.
 */
export function tick() {
	const timeline = tl();
	if ( ! ui.playhead || ! timeline ) return;

	// Between the canvas tearing a Timeline down and publishing the rebuilt
	// one, the old one reads 0: reading it then would lose the dock's moment,
	// and the rebuild would start over from the top.
	if ( state.hostEl && 'time' === state.mode && state.hostEl._weelineTimelineMap !== state.map ) return;

	let t = timeline.time();
	const playing = ! timeline.paused() && timeline.isActive();
	let running = state.playing && state.held;
	const ended = timeline.progress() >= 1;

	// A preview of one element (playFrom()) stops where that element is done.
	if ( null !== state.stopAt && undefined !== state.stopAt && running && ( t >= state.stopAt || ended ) ) {
		state.stopAt = null;
		state.playing = false;
		running = false;
		timeline.pause();
		t = timeline.time();
	}

	// An edit's preview waits for its rebuild (cueRow()); if none comes, play anyway.
	if ( state.pending && Date.now() - state.pending.since > 1500 ) playPending();

	// A-B: playing past B (or a repeat landing before A) goes back to A.
	const r = inRange();
	if ( r && running && ( t >= r.b || t < r.a - 0.05 || ended ) ) {
		timeline.time( r.a, false );
		if ( timeline.paused() || ! timeline.isActive() ) timeline.play();
		t = r.a;
	} else if ( running && ! state.map.repeat && ( ended || ( state.loop && state.map.endless && t >= state.map.round ) ) ) {
		// With an endless Then Loop the timeline never finishes (Q-065): the
		// repeated preview starts over where the round ends.
		if ( state.loop ) {
			// Repeat the preview of a Timeline that plays once.
			timeline.restart();
			t = 0;
		} else {
			state.playing = false;
		}
	}

	state.time = t;
	const left = nw() + x( Math.min( t, state.map.round + ( state.map.repeatDelay || 0 ) ) );
	ui.playhead.style.left = left + 'px';
	ui.flag.style.left = ( left - nw() ) + 'px';
	ui.flag.textContent = modeDef() ? lab( t ) : fmt( t );
	ui.flag.style.visibility = left - ui.body.scrollLeft < nw() ? 'hidden' : '';

	// Whoever edits along the clock (Weeline Pro's tracks) follows the
	// playhead while it is still — a scrub, a click on the ruler, a jump —
	// not on every frame of play.
	if ( ! playing && ui.timeSent !== t ) {
		ui.timeSent = t;
		window.dispatchEvent( new CustomEvent( 'weeline:dock-time', { detail: { t } } ) );
	}

	ui.time.textContent = '';
	ui.time.appendChild( document.createTextNode( modeDef() ? lab( t ) : fmt( t ) + 's' ) );
	ui.time.appendChild( el( 'span', 'weeline-dock__time-total', { text: ' / ' + lab( state.map.round ) } ) );

	if ( ui.playing !== playing ) {
		ui.playing = playing;
		ui.play.innerHTML = playIcon( playing );
		const label = playing ? __( 'Pause', 'weeline' ) : __( 'Play', 'weeline' );
		ui.play.setAttribute( 'aria-label', label );
		ui.play.setAttribute( 'title', label );
	}
}

/**
 * Play from where one row starts (the Motion panel's Preview, and its edits).
 * True when the dock is showing that row and played it; the caller
 * re-renders the element otherwise.
 *
 * @param {string} id An element's id.
 * @return {boolean}
 */
export function playFrom( id ) {
	const entry = state.shown && ui.rows[ id ];
	if ( ! entry || ! tl() ) return false;
	// Just this element: from where it starts to where it is done (its In and
	// what else it plays on its row, a Draw), then the dock pauses there.
	const whole = wholeOf( entry.row );
	const start = whole ? whole[ 0 ] : 0;
	const end = whole ? whole[ 1 ] : start;
	seek( Math.max( 0, start - 0.1 ) );
	togglePlay();
	state.stopAt = Number.isFinite( end ) ? Math.min( end + 0.05, state.map.round ) : null;
	tick();
	return true;
}

/**
 * Play the shown Timeline from `from` to `to` seconds, then stop there.
 *
 * @api Used by Weeline Pro; keep the signature (a change is announced in the changelog).
 *
 * @param {number} from
 * @param {number} to
 * @return {boolean} false when no Timeline is shown (nothing happens).
 */
export function playSpan( from, to ) {
	const a = Number( from );
	const b = Number( to );
	if ( ! state.shown || ! tl() || ! Number.isFinite( a ) || ! Number.isFinite( b ) ) return false;
	seek( Math.max( 0, a ) );
	togglePlay();
	state.stopAt = Math.min( Math.max( a, b ), state.map.round );
	tick();
	return true;
}

/**
 * Before an edit lands: the playhead to where the row starts, so the canvas
 * rebuilds the Timeline on the element's first pose (not its last); with
 * `play`, the row plays once the rebuilt Timeline is here (update()).
 *
 * @param {string}  id
 * @param {boolean} [play]
 * @return {boolean}
 */
export function cueRow( id, play ) {
	const entry = state.shown && ui.rows[ id ];
	if ( ! entry || ! tl() ) return false;
	seek( Math.max( 0, ( leadOf( entry.row ) ? leadOf( entry.row )[ 0 ] : 0 ) - 0.1 ) );
	state.pending = play ? { id, since: Date.now() } : null;
	tick();
	return true;
}

export { playPending };
