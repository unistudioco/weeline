/**
 * Building the dock: its header, messages, lanes and footer, and wiring them.
 *
 * The header reads left to right: previous / play / next, the time, repeat
 * and speed; then what plays (a chip); then the tools, all bare 26px icon
 * buttons with their words in the tooltip. Weeline Pro's tools
 * (registerTool) sit before Snap.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 417-627 (build, mount) and 4602-4972 (bind), with the editing tools'
 * wiring: the A-B button (455, 4609), the press on the track (4857-4898),
 * the ruler's right-click menu (4768), double-click (4611) and the keys
 * (4905-4965). Left out, Weeline Pro's: the Clips / Graph switch, Add
 * keyframe, Route, and the keyframe, track and clip handlers.
 */
import { __ } from '../../lib/i18n.js';
import { watchEditorTheme } from '../theme.js';
import { copyPart, deletePart, pastePart } from './copy-paste.js';
import { seek, stepTo, tick, togglePlay, release, tl } from './clock.js';
import { editable } from './commit.js';
import { nudge, startDrag, startMarkerDrag, startMarquee, startStaggerDrag } from './drag.js';
import { hasEasing, openEasing } from './ease.js';
import { entryOf, draw, markActive } from './rows.js';
import { reveal, write } from './glue.js';
import { icon, playIcon } from './icons.js';
import { applyHeight, applyMode, clampBox, reflectTools, setFloating, setZoom, show, startCorner, startMove, startResize } from './layout.js';
import { addMarker, openRulerMenu, renameMarker } from './markers.js';
import { closeMenu, currentMenu, openMenu } from './menu.js';
import { pickOnly } from './picks.js';
import { startScrub, timeAt, track } from './pointer.js';
import { startRange, toggleRange } from './range.js';
import { activeOf, barFor, changed, partList, staggerEditorOf, toolList } from './registry.js';
import { NAMES_MAX, NAMES_MIN, PPS_MAX, PPS_MIN, SPEEDS, hooks, save, snapped, state, step, ui } from './state.js';
import { el } from './util.js';
import { watchDockTips } from './tips.js';

function button( cls, label, content ) {
	const b = el( 'button', cls, { type: 'button', 'aria-label': label, title: label } );
	if ( 'string' === typeof content ) b.innerHTML = content;
	else if ( content ) b.appendChild( content );
	return b;
}

const sep = () => el( 'span', 'weeline-dock__sep', { 'aria-hidden': 'true' } );

/** The footer's key to the bars: what a colour means. */
function renderLegend() {
	if ( ! ui.legend ) return;
	ui.legend.textContent = '';
	const items = [
		[ 'in', __( 'Animation In', 'weeline' ) ],
		[ 'loop', __( 'Then Loop', 'weeline' ) ],
	];
	partList().forEach( ( part ) => {
		if ( part.legend?.key ) items.push( [ part.legend.key, part.legend.label || '' ] );
	} );
	items.push( [ 'end', __( 'End of round', 'weeline' ) ] );
	items.forEach( ( [ key, label ] ) => {
		const item = el( 'span', 'weeline-dock__legend-key weeline-dock__legend-key--' + key );
		item.appendChild( el( 'span', 'weeline-dock__swatch weeline-dock__swatch--' + key ) );
		item.appendChild( document.createTextNode( label ) );
		ui.legend.appendChild( item );
	} );
}

/** The tools Weeline Pro registered, in the header. */
function renderTools() {
	if ( ! ui.extra ) return;
	ui.extra.textContent = '';
	toolList().forEach( ( tool ) => {
		const content = 'string' === typeof tool.icon && tool.icon.startsWith( '<' ) ? tool.icon : icon( tool.icon || 'plus', 16 );
		const b = button( 'weeline-dock__btn weeline-dock__tool weeline-dock__tool--' + tool.id, tool.label || '', content );
		if ( tool.active?.() ) b.classList.add( 'is-on' );
		b.addEventListener( 'click', () => {
			tool.action?.( { state } );
			b.classList.toggle( 'is-on', !! tool.active?.() );
		} );
		ui.extra.appendChild( b );
	} );
}

function build() {
	const root = el( 'section', 'weeline-dock', { 'aria-label': __( 'Timeline', 'weeline' ), tabindex: '-1' } );
	root.hidden = true;

	const resize = el( 'div', 'weeline-dock__resize', { title: __( 'Drag to resize', 'weeline' ) } );

	// Header: the scene's name and how it plays; the bar's room goes to the controls.
	const head = el( 'div', 'weeline-dock__head' );
	const scene = el( 'div', 'weeline-dock__scene' );
	const host = el( 'span', 'weeline-dock__host' );
	const chip = el( 'span', 'weeline-dock__chip' );
	scene.appendChild( host );
	scene.appendChild( chip );

	const transport = el( 'div', 'weeline-dock__transport' );
	const time = el( 'span', 'weeline-dock__time' );
	const back = button( 'weeline-dock__btn', __( 'Previous element', 'weeline' ), icon( 'back', 14 ) );
	const play = button( 'weeline-dock__play', __( 'Play', 'weeline' ), playIcon( false ) );
	const next = button( 'weeline-dock__btn', __( 'Next element', 'weeline' ), icon( 'next', 14 ) );
	const loop = button( 'weeline-dock__btn', __( 'Repeat the preview', 'weeline' ), icon( 'loop', 16 ) );
	const ab = button( 'weeline-dock__btn weeline-dock__ab', __( 'Loop a range (A–B). Shift-drag on the ruler to pick one, drag its ends to change it.', 'weeline' ), icon( 'ab', 16 ) );
	const speed = button( 'weeline-dock__btn weeline-dock__speed', __( 'Playback speed', 'weeline' ), '1x' );
	[ back, play, next, time, loop, ab, speed ].forEach( ( n ) => transport.appendChild( n ) );

	const tools = el( 'div', 'weeline-dock__tools' );
	const extra = el( 'span', 'weeline-dock__extra' );
	extra.style.display = 'contents';
	const snap = button( 'weeline-dock__btn weeline-dock__snap', __( 'Snap', 'weeline' ), icon( 'snap', 16 ) );
	const snapValue = el( 'span', 'weeline-dock__snap-value', { text: '0.05s' } );
	const zoomOut = button( 'weeline-dock__btn', __( 'Zoom out', 'weeline' ), icon( 'minus', 16 ) );
	const zoomIn = button( 'weeline-dock__btn', __( 'Zoom in', 'weeline' ), icon( 'plus', 16 ) );
	const floatBtn = button( 'weeline-dock__btn', __( 'Float the timeline', 'weeline' ), icon( 'float', 16 ) );
	const collapse = button( 'weeline-dock__btn', __( 'Collapse', 'weeline' ), icon( 'down', 16 ) );
	const close = button( 'weeline-dock__btn', __( 'Close', 'weeline' ), icon( 'close', 16 ) );
	[ extra, snap, zoomOut, zoomIn, sep(), floatBtn, collapse, close ].forEach( ( n ) => tools.appendChild( n ) );

	head.appendChild( transport );
	head.appendChild( sep() );
	head.appendChild( scene );
	head.appendChild( tools );

	// Messages: preview off, nothing animated, waiting.
	const message = el( 'div', 'weeline-dock__message' );
	message.hidden = true;
	const messageText = el( 'span' );
	const messageAction = button( 'weeline-dock__pill', __( 'Turn on Live Preview', 'weeline' ), __( 'Turn on Live Preview', 'weeline' ) );
	message.appendChild( messageText );
	message.appendChild( messageAction );

	// Body and footer.
	const body = el( 'div', 'weeline-dock__body' );
	const trackEl = el( 'div', 'weeline-dock__track' );
	body.appendChild( trackEl );

	const foot = el( 'div', 'weeline-dock__foot' );
	const facts = el( 'div', 'weeline-dock__facts' );
	const legend = el( 'div', 'weeline-dock__legend' );
	foot.appendChild( facts );
	foot.appendChild( legend );

	root.appendChild( resize );
	root.appendChild( el( 'div', 'weeline-dock__corner', { title: __( 'Drag to resize', 'weeline' ) } ) );
	root.appendChild( head );
	root.appendChild( message );
	root.appendChild( body );
	root.appendChild( foot );

	Object.assign( ui, {
		root, resize, host, chip, time, back, play, next, loop, ab, speed, snap, snapValue, floatBtn, head, zoomIn, zoomOut, collapse, close, extra, legend,
		message, messageText, messageAction, body, track: trackEl, facts, rows: {}, playhead: null, flag: null, mapDrawn: null,
	} );

	renderLegend();
	renderTools();
	bind();
	return root;
}

/** Put the dock in the editor, once Elementor has its preview. */
export function mount() {
	const preview = document.getElementById( 'elementor-preview' );
	if ( ! preview || ui.root ) return !! ui.root;

	preview.appendChild( build() );
	watchEditorTheme( ( theme ) => ui.root.setAttribute( 'data-theme', theme ) );
	// The panel's tooltip, not the browser's.
	watchDockTips( ui.root );
	reflectTools();
	applyMode();
	return true;
}

function bind() {
	ui.play.addEventListener( 'click', togglePlay );
	ui.back.addEventListener( 'click', () => {
		stepTo( -1 );
		tick();
	} );
	ui.next.addEventListener( 'click', () => {
		stepTo( 1 );
		tick();
	} );

	ui.loop.addEventListener( 'click', () => {
		state.loop = ! state.loop;
		reflectTools();
		save();
	} );

	ui.ab.addEventListener( 'click', toggleRange );

	ui.speed.addEventListener( 'click', () => {
		state.speed = SPEEDS[ ( SPEEDS.indexOf( state.speed ) + 1 ) % SPEEDS.length ];
		if ( tl() ) tl().timeScale( state.speed );
		reflectTools();
	} );

	ui.snap.addEventListener( 'click', () => {
		state.snap = ! state.snap;
		reflectTools();
		save();
	} );

	ui.zoomIn.addEventListener( 'click', () => setZoom( state.pps * 1.25 ) );
	ui.zoomOut.addEventListener( 'click', () => setZoom( state.pps / 1.25 ) );

	// Trackpad pinch arrives as a wheel event with ctrlKey set (⌘ + wheel does
	// the same with a mouse): zoom around the pointer, so the moment under it
	// stays put. Plain wheel and two-finger swipes scroll.
	let pinch = null;
	ui.body.addEventListener( 'wheel', ( event ) => {
		if ( ! event.ctrlKey && ! event.metaKey ) return;
		event.preventDefault();
		const rect = ui.body.getBoundingClientRect();
		const cx = event.clientX - rect.left;
		if ( ! pinch ) {
			pinch = { pps: state.pps, t: Math.max( 0, ( ui.body.scrollLeft + cx - state.names - 20 ) / state.pps ), cx };
			window.requestAnimationFrame( () => {
				const p = pinch;
				pinch = null;
				setZoom( p.pps );
				ui.body.scrollLeft = Math.max( 0, state.names + 20 + p.t * state.pps - p.cx );
			} );
		}
		pinch.pps = Math.min( PPS_MAX, Math.max( PPS_MIN, pinch.pps * Math.exp( -event.deltaY * 0.01 ) ) );
	}, { passive: false } );

	ui.body.addEventListener( 'scroll', () => {
		ui.root.classList.toggle( 'is-scrolled', ui.body.scrollLeft > 0 );
		closeMenu();
	}, { passive: true } );

	// Keys go to the dock only while it has focus.
	ui.root.addEventListener( 'pointerdown', ( event ) => {
		if ( ! event.target.closest( 'input' ) ) ui.root.focus( { preventScroll: true } );
	} );

	ui.track.addEventListener( 'contextmenu', ( event ) => {
		if ( event.target.closest( '.weeline-dock__ruler' ) ) {
			event.preventDefault();
			openRulerMenu( event.clientX, event.clientY );
			return;
		}
		const entry = entryOf( event.target );
		if ( ! entry ) return;
		event.preventDefault();

		const bar = event.target.closest( '.weeline-dock__bar' );
		const part = bar && ! bar.classList.contains( 'is-locked' ) ? bar.dataset.part || null : null;
		if ( part ) {
			state.active = activeOf( entry.container.id, bar );
			markActive();
		}
		openMenu( event.clientX, event.clientY, entry, part, { t: snapped( timeAt( event.clientX ) ), bar: part ? bar : null } );
	} );

	// Double-click: a marker's name, or an In (or Draw) bar's easing.
	ui.track.addEventListener( 'dblclick', ( event ) => {
		const flag = event.target.closest( '.weeline-dock__marker' );
		if ( flag ) {
			renameMarker( Number( flag.getAttribute( 'data-marker' ) ) );
			return;
		}
		if ( event.target.closest( '.weeline-dock__name, .weeline-dock__ruler, .weeline-dock__bar-ease' ) ) return;
		const entry = entryOf( event.target );
		const bar = event.target.closest( '.weeline-dock__bar[data-part]' );
		if ( entry && bar && ! bar.classList.contains( 'is-locked' ) && hasEasing( bar.dataset.part ) ) openEasing( event.clientX, bar.getBoundingClientRect().top, entry, bar.dataset.part, bar );
	} );

	// A press on a bar selects its element and marks the bar.
	ui.track.addEventListener( 'click', ( event ) => {
		if ( event.target.closest( '.weeline-dock__bar-ease, .weeline-dock__name' ) ) return;
		const bar = event.target.closest( '.weeline-dock__bar' );
		const entry = bar && entryOf( bar );
		if ( ! entry ) return;
		if ( bar.dataset.part ) {
			state.active = activeOf( entry.container.id, bar );
			markActive();
		}
		reveal( entry.container );
	} );

	ui.collapse.addEventListener( 'click', () => {
		state.collapsed = ! state.collapsed;
		applyHeight();
		save();
	} );

	ui.close.addEventListener( 'click', () => {
		state.closed = true;
		release();
		show( false );
		save();
	} );

	ui.messageAction.addEventListener( 'click', () => {
		if ( state.host ) write( state.host, { weeline_editor_preview: 'yes' } );
	} );

	ui.resize.addEventListener( 'pointerdown', startResize );
	ui.floatBtn.addEventListener( 'click', () => setFloating( ! state.floating ) );

	ui.root.querySelector( '.weeline-dock__corner' ).addEventListener( 'pointerdown', ( event ) => {
		if ( state.floating && state.box ) startCorner( event );
	} );

	// The header moves the dock: anywhere on it but a control.
	ui.head.addEventListener( 'pointerdown', ( event ) => {
		if ( 0 !== event.button ) return;
		if ( event.target.closest( 'button, input' ) ) return;
		startMove( event );
	} );

	window.addEventListener( 'resize', () => {
		if ( state.floating && state.box ) {
			clampBox();
			applyMode();
		}
	} );

	// The lanes fill the dock's width (lanesWidth()); when the dock widens —
	// the Motion panel or Structure undocks, Elementor's panel hides — draw
	// them again, once a frame at most.
	if ( window.ResizeObserver ) {
		let lastWidth = 0;
		let queued = false;
		new window.ResizeObserver( () => {
			const w = ui.body.clientWidth;
			if ( queued || Math.abs( w - lastWidth ) < 2 ) return;
			lastWidth = w;
			queued = true;
			window.requestAnimationFrame( () => {
				queued = false;
				if ( state.map ) draw();
			} );
		} ).observe( ui.body );
	}

	// The Elements column: wider or narrower, never under NAMES_MIN.
	ui.track.addEventListener( 'pointerdown', ( event ) => {
		if ( 0 !== event.button || ! event.target.closest( '.weeline-dock__names-grip' ) ) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		const x0 = event.clientX;
		const w0 = state.names;
		let queued = false;
		track( 'col-resize', ( e ) => {
			state.names = Math.round( Math.min( NAMES_MAX, Math.max( NAMES_MIN, w0 + e.clientX - x0 ) ) );
			ui.root.style.setProperty( '--weeline-dock-names', state.names + 'px' );
			if ( queued ) return;
			queued = true;
			window.requestAnimationFrame( () => {
				queued = false;
				if ( state.map ) draw();
			} );
		}, () => {
			save();
			if ( state.map ) draw();
		} );
	}, true );

	// A press on the lanes: the stagger grip, a marker, a bar or its grip, the
	// A-B band, the ruler (scrub), or empty lane (the rubber band).
	ui.track.addEventListener( 'pointerdown', ( event ) => {
		if ( 0 !== event.button ) return;
		const grip = event.target.closest( '.weeline-dock__stagger' );
		if ( grip ) {
			const editor = staggerEditorOf();
			const entry = ui.rows[ grip.closest( '.weeline-dock__line' )?.dataset.id ];
			if ( editor && entry ) {
				// Pro's Stagger Studio: the handle opens it, nothing is dragged.
				event.preventDefault();
				event.stopPropagation();
				try {
					editor( entry.container, entry.row );
				} catch ( e ) {
					window.console?.error?.( e );
				}
				return;
			}
			startStaggerDrag( event, grip );
			return;
		}
		const flag = event.target.closest( '.weeline-dock__marker' );
		if ( flag && ! event.target.closest( '.weeline-dock__marker-input' ) ) {
			startMarkerDrag( event, flag );
			return;
		}
		const bar = event.target.closest( '.weeline-dock__bar' );
		if ( bar && ! bar.classList.contains( 'is-locked' ) ) {
			startDrag( event, bar );
			return;
		}
		if ( event.target.closest( '.weeline-dock__band' ) || ( event.shiftKey && event.target.closest( '.weeline-dock__ruler' ) ) ) {
			startRange( event );
			return;
		}
		if ( event.target.closest( '.weeline-dock__ruler' ) ) startScrub( event );
		else if ( event.target.closest( '.weeline-dock__lane' ) ) startMarquee( event );
	} );

	// Keyboard, while the dock has focus: space plays, arrows step, Alt +
	// arrows nudge, M adds a marker, Copy / Paste / Delete act on the active
	// bar (those three never reach Elementor's own shortcuts, which would
	// copy or delete the element), Escape lets go of what is marked.
	ui.root.addEventListener( 'keydown', ( event ) => {
		if ( event.target.closest( 'input' ) ) return;
		const mod = event.metaKey || event.ctrlKey;
		const key = String( event.key ).toLowerCase();

		if ( mod && ( 'c' === key || 'v' === key ) ) {
			event.preventDefault();
			event.stopPropagation();
			const entry = editable() && state.active && ui.rows[ state.active.id ];
			if ( entry && 'c' === key ) copyPart( entry, state.active.part, barFor( entry, state.active.part, state.active.key ) );
			if ( entry && 'v' === key ) pastePart( entry );
			return;
		}

		if ( 'delete' === key || 'backspace' === key ) {
			event.preventDefault();
			event.stopPropagation();
			const target = editable() && state.active && ui.rows[ state.active.id ];
			if ( target ) deletePart( target, state.active.part, barFor( target, state.active.part, state.active.key ) );
			return;
		}

		if ( 'Escape' === event.key ) {
			if ( currentMenu() ) return;
			state.active = null;
			markActive();
			pickOnly( null );
			return;
		}

		if ( editable() && event.altKey && ( 'arrowleft' === key || 'arrowright' === key ) ) {
			event.preventDefault();
			event.stopPropagation();
			nudge( 'arrowright' === key ? 1 : -1, event.shiftKey, step() );
			return;
		}

		if ( 'm' === key && ! mod && ! event.altKey ) {
			event.preventDefault();
			addMarker( state.time );
			return;
		}

		if ( ' ' === event.key ) {
			event.preventDefault();
			togglePlay();
		} else if ( 'ArrowLeft' === event.key || 'ArrowRight' === event.key ) {
			event.preventDefault();
			const by = event.shiftKey ? 1 : step();
			seek( state.time + ( 'ArrowRight' === event.key ? by : -by ) );
			tick();
		}
	} );
}

// Late registrations (Weeline Pro's scripts) redraw what they touch.
changed( () => {
	if ( ! ui.root ) return;
	renderLegend();
	renderTools();
	if ( state.map ) draw();
} );

hooks.tick = tick;
