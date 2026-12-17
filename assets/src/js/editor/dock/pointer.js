/**
 * Pointer plumbing the dock shares: following a drag to its end, the time
 * under the pointer, and scrubbing from the ruler.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * `track` (4132-4156), `timeAt` and `startScrub` (4014-4036). The bar drags
 * that use `track` too come with the editing tools (Q-021b).
 */
import { seek, tick } from './clock.js';
import { nw, state, ui } from './state.js';
import { el } from './util.js';

/**
 * Follow one drag to its end. A transparent shield covers the whole editor
 * meanwhile: the canvas is an iframe, and a pointer passing over it sends its
 * moves there, so the drag froze — resizing the dock upwards lost the cursor
 * as soon as it reached the canvas.
 *
 * `lazy`: only once the pointer moves. A click that never becomes a drag must
 * still reach what was clicked — a double-click on a row would otherwise land
 * its second click on the shield.
 *
 * @param {string}                  cursor
 * @param {(e: PointerEvent)=>void} onMove
 * @param {(e: PointerEvent)=>void} onUp
 * @param {boolean}                 [lazy]
 */
export function track( cursor, onMove, onUp, lazy ) {
	const shield = el( 'div', 'weeline-dock-shield' );
	shield.style.cursor = cursor || 'default';
	if ( ! lazy ) document.body.appendChild( shield );

	const move = ( e ) => {
		if ( ! shield.isConnected ) document.body.appendChild( shield );
		onMove( e );
	};
	const up = ( e ) => {
		window.removeEventListener( 'pointermove', move );
		window.removeEventListener( 'pointerup', up );
		window.removeEventListener( 'pointercancel', up );
		shield.remove();
		onUp( e );
	};

	window.addEventListener( 'pointermove', move );
	window.addEventListener( 'pointerup', up );
	window.addEventListener( 'pointercancel', up );
}

/** The time in a lane at a pointer position, seconds. */
export function timeAt( clientX ) {
	const rect = ui.track.getBoundingClientRect();
	return Math.max( 0, ( clientX - rect.left - nw() - 20 ) / state.pps );
}

/** A press on the ruler: the canvas is posed at that moment, and follows the pointer. */
export function startScrub( event ) {
	event.preventDefault();
	seek( timeAt( event.clientX ) );
	tick();
	track( 'ew-resize', ( e ) => {
		seek( timeAt( e.clientX ) );
		tick();
	}, () => {} );
}
