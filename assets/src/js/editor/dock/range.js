/**
 * The A-B loop range: a band on the ruler with a handle at each end, and a
 * shade down the lanes. With it on, the preview loops between A and B
 * (clock.js `togglePlay` and `tick`). Shift-drag on the ruler picks a new
 * one, a handle moves its end, the band moves the whole range. The range is
 * the preview's, kept only while the dock is open: nothing is stored.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 963-970 (building), 1284-1325 (drawRange, toggleRange, setRange)
 * and 4039-4067 (startRange); `inRange` (3510) is in state.js.
 */
import { seek, tick } from './clock.js';
import { reflectTools } from './layout.js';
import { timeAt, track } from './pointer.js';
import { nw, snapped, state, ui, x } from './state.js';
import { el, round } from './util.js';

/** The band and the shade, built once per draw and placed by drawRange(). */
export function buildBand( ruler ) {
	ui.band = el( 'span', 'weeline-dock__band' );
	ui.band.appendChild( el( 'span', 'weeline-dock__band-handle weeline-dock__band-handle--a', { text: 'A', 'data-end': 'a' } ) );
	ui.band.appendChild( el( 'span', 'weeline-dock__band-handle weeline-dock__band-handle--b', { text: 'B', 'data-end': 'b' } ) );
	ruler.appendChild( ui.band );
	ui.shade = el( 'span', 'weeline-dock__shade' );
	ui.track.appendChild( ui.shade );
}

export function drawRange() {
	if ( ! ui.band ) return;
	const r = state.range;
	const on = state.rangeOn && r;
	ui.band.hidden = ! on;
	ui.shade.hidden = ! on;
	if ( ! on ) return;

	ui.band.style.left = x( r.a ) + 'px';
	ui.band.style.width = Math.max( 2, ( r.b - r.a ) * state.pps ) + 'px';
	ui.shade.style.left = ( nw() + x( r.a ) ) + 'px';
	ui.shade.style.width = Math.max( 2, ( r.b - r.a ) * state.pps ) + 'px';
}

/** Turn the A-B loop on or off; on with no range picks one around the playhead. */
export function toggleRange() {
	const end = state.map ? state.map.round : 1;
	if ( ! state.rangeOn && ! state.range ) {
		const a = Math.min( state.time, Math.max( 0, end - 0.5 ) );
		state.range = { a: round( a ), b: round( Math.min( end, a + Math.max( 0.5, Math.min( 1.5, end - a ) ) ) ) };
	}
	state.rangeOn = ! state.rangeOn;
	reflectTools();
	drawRange();
}

export function setRange( a, b ) {
	const end = state.map ? state.map.round : Infinity;
	const lo = Math.max( 0, Math.min( a, b ) );
	let hi = Math.min( end, Math.max( a, b ) );
	if ( hi - lo < 0.1 ) hi = Math.min( end, lo + 0.1 );
	state.range = { a: round( lo ), b: round( hi ) };
	state.rangeOn = true;
	reflectTools();
	drawRange();
}

/** A press on the band, a handle, or Shift on the ruler. */
export function startRange( event ) {
	event.preventDefault();
	event.stopPropagation();

	const handle = event.target.closest( '.weeline-dock__band-handle' );
	const onBand = ! handle && event.target.closest( '.weeline-dock__band' ) && ! event.shiftKey;
	const t0 = timeAt( event.clientX );
	const from = state.range ? { a: state.range.a, b: state.range.b } : { a: t0, b: t0 };
	const mode = handle ? handle.getAttribute( 'data-end' ) : ( onBand ? 'move' : 'new' );

	const move = ( e ) => {
		const t = snapped( timeAt( e.clientX ) );
		if ( 'new' === mode ) setRange( snapped( t0 ), t );
		else if ( 'a' === mode ) setRange( Math.min( t, from.b - 0.1 ), from.b );
		else if ( 'b' === mode ) setRange( from.a, Math.max( t, from.a + 0.1 ) );
		else {
			const d = t - snapped( t0 );
			const len = from.b - from.a;
			const end = state.map ? state.map.round : Infinity;
			const a = Math.min( Math.max( 0, from.a + d ), end - len );
			setRange( a, a + len );
		}
	};
	const up = () => {
		if ( state.range ) seek( state.range.a );
		tick();
	};
	track( 'ew-resize', move, up );
}
