/**
 * The Timeline dock: a panel under the Elementor canvas that shows one
 * Timeline's children as bars on its clock — Animation In, SVG Draw and Then
 * Loop per row, the round's Hold, Fade and Wait at the end. Click the ruler to see any
 * moment in the canvas; play, pause and step; zoom; float it or dock it.
 *
 * `window.weeline.dock`, in the editor's window:
 *
 *   open()               show the dock (what the panel's Timeline button does)
 *   close()              hide it, as its own close button does
 *   refresh()            follow the selection and redraw now
 *   isOpen()             whether it is showing
 *   time()               the playhead, seconds
 *   seekTo( t )          the playhead to t, the canvas posed there
 *   rowStart( id )       where an element's row starts on the clock, or null
 *   playFrom( id )       play one element's row; true when the dock had it
 *   playSpan( from, to ) play the shown Timeline from `from` to `to` seconds, then
 *                        stop; false when none is shown
 *   cueRow( id, play )   the playhead to a row's start before an edit lands
 *   motionMode( on )     the Motion panel opened or closed: dock follows
 *   registerPart, registerMode, registerTool, registerMenu, registerStagger
 *                        the extension points Weeline Pro uses (registry.js)
 *
 * The dock READS what plays from the Timeline's map in the canvas
 * (`_weelineTimelineMap`, engine/timelines.js) and drives it through its handle
 * (`_weelineTimeline`, kit/handle.js); it never touches Anime.js. While it holds
 * the clock it sets `_weelineDockHold` on the Timeline.
 *
 * Opens from the Motion panel's Timeline button and "Open in the Timeline",
 * the "Open Timeline Editor" button in Elementor's panel, and by itself with
 * the Motion panel (⌥M, the right-click menu) when a Timeline's element is
 * selected. Light or dark follows Elementor's UI Theme.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 5736-5775 (the API) and the whole of the free dock as ES modules;
 * see the other files here. The editing tools: drag.js (bars, grips,
 * stagger, marquee), commit.js (what a gesture writes), magnet.js, markers.js,
 * range.js (A-B), arrange.js, copy-paste.js (copy / paste / delete a part,
 * copy / paste timing), picks.js.
 */
import '../../../css/dock.css';
import { cueRow, playFrom, playSpan, seek, tick } from './clock.js';
import { close, motionMode, reopen, start, update } from './follow.js';
import { registerMenu, registerMode, registerPart, registerStagger, registerTool } from './registry.js';
import { leadOf } from './span.js';
// SVG Draw's bar, a part like the ones Weeline Pro registers (D-54).
import './draw-part.js';
import { state, ui } from './state.js';

/**
 * `weeline.dock`: the API, there from the moment the editor bundle runs,
 * so a script that depends on it (Weeline Pro's) can register its parts
 * at once. The dock itself starts later (startDock()).
 */
export const dockApi = {
	open: reopen,
	close,
	refresh: update,
	isOpen: () => !! state.shown,
	time: () => state.time,
	seekTo: ( t ) => {
		if ( ! state.map?.tl ) return false;
		seek( t );
		tick();
		return true;
	},
	rowStart: ( id ) => {
		const entry = ui.rows[ id ];
		const lead = entry?.row ? leadOf( entry.row ) : null;
		return lead ? lead[ 0 ] : null;
	},
	playFrom,
	playSpan,
	cueRow,
	motionMode,
	registerPart,
	registerMode,
	registerTool,
	registerMenu,
	registerStagger,
};

/** Start following the selection and the canvas (once Elementor is up). */
export { start as startDock } from './follow.js';
