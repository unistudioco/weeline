/**
 * Following the selection and the canvas: which Timeline the dock shows,
 * when it shows, and redrawing it when the canvas rebuilds the Timeline.
 *
 * The dock follows the selected element's Timeline (itself or its parent);
 * a registered mode (registry.js) may follow something else instead. It
 * shows only in motion mode (the Motion panel is open, or the person asked
 * for the dock), and hides with Elementor's preview mode.
 *
 * It reads `_weelineTimelineMap` and `_weelineTimeline` off the Timeline's node in the
 * canvas and redraws on `weeline:timeline-built` (engine/timelines.js).
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 3866-4013 (update, frame), 5700-5735 (reopen, motionMode) and
 * 6340-6377 (start), with the editing tools' parts: the picked rows reset
 * with the Timeline (3889), the A-B range kept inside it (3978) and the
 * markers redrawn after an undo (4000). Scroll mode is a registered mode here.
 */
import { __ } from '../../lib/i18n.js';
import { optionLabel } from '../elementor.js';
import { mount } from './build.js';
import { playPending, release, seek, tick, togglePlay } from './clock.js';
import { listenTo, nameOf, nodeOf, selected, setting, timelineOf } from './glue.js';
import { applyHeight, reflectTools, show } from './layout.js';
import { markersRaw } from './markers.js';
import { modes } from './registry.js';
import { draw, markSelected } from './rows.js';
import { hooks, save, state, ui } from './state.js';

const hostNode = ( host ) => {
	const node = nodeOf( host );
	return node && node.isConnected ? node : null;
};

/** What the dock follows for a selection: [ host container, mode name ]. */
function follow( sel ) {
	const timeline = timelineOf( sel );
	if ( timeline ) return [ timeline, 'time' ];
	for ( const [ name, mode ] of modes ) {
		const host = mode.match?.( sel );
		if ( host ) return [ host, name ];
	}
	return [ null, 'time' ];
}

/** The words for a trigger: the free two, else whatever the control calls it. */
function triggerLabel( host, trigger ) {
	if ( 'load' === trigger ) return __( 'On load', 'weeline' );
	if ( 'visible' === trigger ) return __( 'In view', 'weeline' );
	return optionLabel( host, 'weeline_timeline_trigger', trigger ) || String( trigger || '' );
}

function showMessage( text, action ) {
	ui.body.hidden = true;
	ui.message.hidden = false;
	ui.messageText.textContent = text;
	ui.messageAction.hidden = ! action;
}

export function update() {
	if ( ! mount() ) return;

	const sel = selected();
	const [ host, mode ] = follow( sel );

	if ( host && ( ! state.host || host.id !== state.host.id || mode !== state.mode ) ) {
		release();
		state.host = host;
		state.mode = mode;
		state.map = null;
		state.picked = {};
		ui.mapDrawn = null;
		ui.root.classList.toggle( 'is-' + mode, 'time' !== mode );
		reflectTools();
	}

	// The panel's hide button puts the editor in preview mode: the dock goes
	// with the panel.
	const previewing = document.body.classList.contains( 'elementor-editor-preview' );
	const wanted = state.motion && !! state.host && ! state.closed && ! previewing && !! hostNode( state.host ) && !! host;
	show( wanted );
	if ( ! wanted ) {
		if ( ! host ) {
			release();
			state.host = null;
			state.map = null;
		}
		return;
	}

	const node = hostNode( state.host );
	state.hostEl = node;
	listenTo( node.ownerDocument );
	ui.host.textContent = nameOf( state.host );

	// Only the map of the Timeline that is live there now: a rebuilt or
	// switched-off Timeline leaves no map, or one whose clock is gone.
	let map = null;
	if ( 'time' === state.mode ) {
		map = node._weelineTimelineMap || null;
		if ( map && ( map.tl !== node._weelineTimeline || ! node.hasAttribute( 'data-weeline-timeline' ) ) ) map = null;
	} else {
		map = modes.get( state.mode )?.map?.( state.host ) || null;
	}

	if ( ! map ) {
		const flag = setting( state.host, 'weeline_editor_preview' );
		const off = 'yes' !== ( undefined === flag || null === flag || '' === flag ? 'yes' : flag );
		showMessage(
			off
				? __( 'Live Preview in Editor is off for this element, so nothing plays here.', 'weeline' )
				: __( 'Waiting for the Timeline to start in the canvas…', 'weeline' ),
			off
		);
		ui.chip.textContent = '';
		state.map = null;
		return;
	}

	ui.message.hidden = true;
	ui.body.hidden = false;

	if ( map !== state.map ) {
		const wasHeld = state.held;
		const at = state.time;
		state.map = map;
		map.tl.timeScale( state.speed );

		// The editor rebuilt the Timeline (a child changed): stay on the
		// moment the dock was showing.
		if ( wasHeld ) {
			// A rebuild in the middle of playing (an edit's preview, whose
			// element Elementor renders more than once) plays on from the
			// same moment, to the same stop, once it is drawn (below): a
			// Timeline told to play before its first frame starts over.
			if ( state.playing ) state.resume = { at, stop: state.stopAt };
			node._weelineDockHold = true;
			state.playing = false;
			map.tl.pause();
			map.tl.time( Math.min( at, map.round ) );
		}

		let chip = 'time' === state.mode ? triggerLabel( state.host, map.trigger ) : '';
		if ( map.repeat ) chip += ( chip ? ' · ' : '' ) + __( 'Repeats', 'weeline' );
		ui.chip.textContent = chip;
		ui.chip.hidden = ! chip;

		if ( ! map.rows.length ) {
			showMessage( __( 'Nothing in this Timeline animates yet: give a child element an effect.', 'weeline' ), false );
		}

		// The A-B range stays inside the round.
		if ( state.range && state.range.b > map.round ) {
			state.range = { a: Math.min( state.range.a, Math.max( 0, map.round - 0.1 ) ), b: map.round };
		}

		if ( ! state.drag ) draw();

		// The rebuild an edit's preview was waiting for (cueRow()), or one
		// that came while playing: play on. Elementor renders an edited
		// element more than once: play when the rebuilds have settled (250ms
		// without another), so the preview never jumps when the last one
		// lands mid-play.
		if ( state.pending ) {
			state.resume = null;
			window.clearTimeout( state.pendingTimer );
			state.pendingTimer = window.setTimeout( playPending, 250 );
		} else if ( state.resume ) {
			const resume = state.resume;
			state.resume = null;
			seek( resume.at );
			togglePlay();
			state.stopAt = resume.stop;
		}
	} else if ( ! state.drag && ui.markersDrawn !== markersRaw() ) {
		// Markers never rebuild the Timeline (render_type none): an undo of
		// one only shows here.
		draw();
	} else if ( sel && sel.id !== state.selectedId ) {
		markSelected();
	}
}

function frame() {
	if ( ui.root && ! ui.root.hidden && ! state.collapsed && state.map && ! state.drag ) tick();
	window.requestAnimationFrame( frame );
}

/** Open the dock again after its close button (the Motion panel's Timeline button). */
export function reopen() {
	state.motion = true;
	state.closed = false;
	state.collapsed = false;
	save();
	applyHeight();
	update();
}

/** Close the dock, as its own button does. */
export function close() {
	state.closed = true;
	release();
	show( false );
	save();
}

/**
 * Motion mode on or off: the Motion panel opening (right-click, ⌥M) turns it
 * on, and the dock with it; closing the panel turns both off. The dock's own
 * close button still closes just the dock until the next time.
 *
 * @param {boolean} on
 */
export function motionMode( on ) {
	state.motion = !! on;
	if ( on ) {
		state.closed = false;
		save();
	}
	update();
}

let started = false;

/**
 * Start following. Runs once, in the editor's window; it does not wait for
 * the preview — update() does nothing until Elementor has one.
 */
export function start() {
	if ( started || ! window.elementor ) return;
	started = true;
	hooks.update = update;

	window.setInterval( update, 250 );

	// Preview mode (the panel's hide button) flips a body class: follow it at
	// once rather than on the next check.
	new window.MutationObserver( update ).observe( document.body, { attributes: true, attributeFilter: [ 'class' ] } );

	// A selection (from a click in the dock, the canvas, the Navigator) is
	// followed at once.
	window.$e?.commands?.on?.( 'run:after', ( component, command ) => {
		if ( /^document\/elements\/(select|deselect|toggle-selection|empty-selection|delete)/.test( command ) ) update();
	} );

	// The Timeline's "Open Timeline Editor" button in Elementor's panel.
	document.addEventListener( 'click', ( event ) => {
		if ( event.target.closest?.( '[data-weeline-timeline-open]' ) ) reopen();
	} );

	window.requestAnimationFrame( frame );
	update();
}
