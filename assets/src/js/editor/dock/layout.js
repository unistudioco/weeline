/**
 * Where the dock sits: docked under the canvas (the default) or floating,
 * moved by its header, resized by its top edge or corner, slid in and out;
 * and its zoom.
 *
 * Like Elementor's Structure panel: docked under the canvas by default; drag
 * its header (or the float button) and it floats — moved by its header,
 * resized by its top edge or corner, rounded. Dragged back to the bottom of
 * the canvas (or the dock button), it docks again.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 480-819 (show, defaultBox, clampBox, applyMode, setFloating,
 * dockZone, startMove, startCorner, applyHeight, reflectTools, setZoom) and
 * 4551-4600 (startResize), with the A-B tool's state (808). The Route and
 * Graph tools are Weeline Pro's.
 */
import { __, sprintf } from '../../lib/i18n.js';
import { icon } from './icons.js';
import { track } from './pointer.js';
import { PPS_MAX, PPS_MIN, hooks, lab, save, state, step, ui } from './state.js';
import { el } from './util.js';

const preview = () => document.getElementById( 'elementor-preview' );

function defaultBox() {
	const p = preview();
	const r = p ? p.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight, bottom: window.innerHeight };
	const w = Math.max( 520, Math.min( 1100, r.width - 48 ) );
	const h = Math.min( state.height, Math.max( 200, r.height - 120 ) );
	return { x: r.left + ( r.width - w ) / 2, y: r.bottom - h - 24, w, h };
}

/** Keep a floating dock wholly on screen. */
export function clampBox() {
	const b = state.box;
	if ( ! b ) return;
	b.w = Math.max( 420, Math.min( b.w, window.innerWidth - 16 ) );
	b.h = Math.max( 140, Math.min( b.h, window.innerHeight - 16 ) );
	b.x = Math.max( 8, Math.min( b.x, window.innerWidth - b.w - 8 ) );
	b.y = Math.max( 8, Math.min( b.y, window.innerHeight - b.h - 8 ) );
}

/**
 * Elementor animates the canvas wrapper's size (0.3s): turn that off for one
 * step, so the canvas changes size at once while the dock slides.
 */
function moving( docked ) {
	const p = preview();
	if ( ! p ) return;
	p.classList.add( 'weeline-dock-moving' );
	p.classList.toggle( 'weeline-dock-docked', docked );
	window.requestAnimationFrame( () => {
		window.requestAnimationFrame( () => p.classList.remove( 'weeline-dock-moving' ) );
	} );
}

export function applyHeight() {
	if ( ! ui.root ) return;
	ui.root.classList.toggle( 'is-collapsed', state.collapsed );
	const h = state.floating && state.box ? state.box.h : state.height;
	ui.root.style.height = state.collapsed ? '' : Math.round( h ) + 'px';
	ui.collapse.textContent = '';
	ui.collapse.appendChild( icon( state.collapsed ? 'up' : 'down', 14 ) );
	const label = state.collapsed ? __( 'Expand', 'weeline' ) : __( 'Collapse', 'weeline' );
	ui.collapse.setAttribute( 'aria-label', label );
	ui.collapse.setAttribute( 'title', label );
}

export function applyMode() {
	if ( ! ui.root ) return;
	const root = ui.root;
	const p = preview();

	root.classList.toggle( 'is-floating', state.floating );
	ui.floatBtn.textContent = '';
	ui.floatBtn.appendChild( icon( state.floating ? 'dock' : 'float', 15 ) );
	const label = state.floating ? __( 'Dock to the bottom', 'weeline' ) : __( 'Float the timeline', 'weeline' );
	ui.floatBtn.setAttribute( 'aria-label', label );
	ui.floatBtn.setAttribute( 'title', label );

	if ( state.floating ) {
		if ( ! state.box ) state.box = defaultBox();
		clampBox();
		root.classList.remove( 'is-overlay' );
		root.style.left = Math.round( state.box.x ) + 'px';
		root.style.top = Math.round( state.box.y ) + 'px';
		root.style.width = Math.round( state.box.w ) + 'px';
		if ( p ) moving( false );
	} else {
		root.style.left = '';
		root.style.top = '';
		root.style.width = '';
		if ( p && state.shown ) moving( true );
	}
	applyHeight();
}

export function setFloating( on ) {
	state.floating = on;
	applyMode();
	save();
	if ( state.map ) hooks.draw();
}

/**
 * In from the bottom, out to the bottom — over the canvas.
 *
 * The dock slides while laid OVER the bottom of the canvas (`is-overlay`),
 * and only once it is in place does the canvas give up that space; going,
 * the canvas takes the space back under the dock first, then the dock slides
 * away. Shrinking the canvas first showed the preview's empty background for
 * the length of the slide. The canvas changes size in one step either way
 * (`weeline-dock-moving` turns Elementor's 0.3s resize off), and its content is
 * top-aligned, so nothing visible moves.
 *
 * @param {boolean} visible
 */
export function show( visible ) {
	if ( ! ui.root || visible === state.shown ) return;
	state.shown = visible;

	const root = ui.root;
	window.clearTimeout( ui.moveTimer );

	// Floating: it fades and rises where it is; the canvas keeps its size.
	if ( state.floating ) {
		if ( visible ) {
			root.classList.remove( 'is-leaving' );
			root.classList.add( 'is-entering' );
			root.hidden = false;
			applyMode();
			void root.offsetHeight;
			window.requestAnimationFrame( () => root.classList.remove( 'is-entering' ) );
		} else {
			hooks.closeMenu();
			root.classList.add( 'is-leaving' );
			ui.moveTimer = window.setTimeout( () => {
				root.hidden = true;
				root.classList.remove( 'is-leaving' );
			}, 200 );
		}
		return;
	}

	if ( visible ) {
		root.classList.remove( 'is-leaving' );
		root.classList.add( 'is-overlay', 'is-entering' );
		root.hidden = false;
		applyHeight();
		void root.offsetHeight; // the start pose has to be drawn before it can move
		window.requestAnimationFrame( () => root.classList.remove( 'is-entering' ) );

		// Dock once the slide has really ended (a fixed delay could fire a
		// frame early, with the dock a pixel short of home).
		let docked = false;
		const arrive = ( event ) => {
			if ( event && ( event.target !== root || 'transform' !== event.propertyName ) ) return;
			if ( docked || ! state.shown ) return;
			docked = true;
			root.removeEventListener( 'transitionend', arrive );
			moving( true );
			root.classList.remove( 'is-overlay' );
		};
		root.addEventListener( 'transitionend', arrive );
		ui.moveTimer = window.setTimeout( arrive, 600 );
	} else {
		hooks.closeMenu();
		root.classList.add( 'is-overlay' );
		moving( false );
		void root.offsetHeight;
		root.classList.add( 'is-leaving' );
		ui.moveTimer = window.setTimeout( () => {
			root.hidden = true;
			root.classList.remove( 'is-leaving', 'is-overlay' );
		}, 230 );
	}
}

/** A strip at the bottom of the canvas: drop a floating dock there to dock it. */
function dockZone( on ) {
	const p = preview();
	if ( ! ui.zone ) {
		ui.zone = el( 'div', 'weeline-dock-dockzone' );
		ui.zone.appendChild( el( 'span', '', { text: __( 'Drop to dock', 'weeline' ) } ) );
	}
	if ( ! on ) {
		ui.zone.remove();
		return;
	}
	if ( p && ! ui.zone.isConnected ) p.appendChild( ui.zone );
}

function nearBottom( clientY ) {
	const p = preview();
	return !! p && clientY > p.getBoundingClientRect().bottom - 64;
}

/** Drag by the header: undock and move, or move a floating dock. */
export function startMove( event ) {
	const r = ui.root.getBoundingClientRect();
	let dx = event.clientX - r.left;
	const dy = event.clientY - r.top;
	const x0 = event.clientX;
	const y0 = event.clientY;
	let moved = false;
	let docking = false;

	track( 'grabbing', ( e ) => {
		if ( ! moved ) {
			if ( Math.abs( e.clientX - x0 ) + Math.abs( e.clientY - y0 ) < 6 ) return;
			moved = true;
			ui.root.classList.add( 'is-moving' );
			if ( ! state.floating ) {
				state.box = { x: r.left, y: r.top, w: Math.min( r.width, 1100 ), h: r.height };
				dx = Math.min( dx, state.box.w - 60 );
				state.floating = true;
				applyMode();
			}
		}
		state.box.x = e.clientX - dx;
		state.box.y = e.clientY - dy;
		clampBox();
		ui.root.style.left = Math.round( state.box.x ) + 'px';
		ui.root.style.top = Math.round( state.box.y ) + 'px';
		docking = nearBottom( e.clientY );
		dockZone( docking );
	}, () => {
		ui.root.classList.remove( 'is-moving' );
		dockZone( false );
		if ( ! moved ) return;
		if ( docking ) setFloating( false );
		else save();
	}, true );
}

/** Floating: the corner sets width and height. */
export function startCorner( event ) {
	event.preventDefault();
	event.stopPropagation();
	const x0 = event.clientX;
	const y0 = event.clientY;
	const w0 = state.box.w;
	const h0 = state.box.h;

	track( 'nwse-resize', ( e ) => {
		state.box.w = w0 + ( e.clientX - x0 );
		state.box.h = h0 + ( e.clientY - y0 );
		clampBox();
		ui.root.style.width = Math.round( state.box.w ) + 'px';
		applyHeight();
	}, () => {
		save();
		if ( state.map ) hooks.draw();
	} );
}

/** The top edge: drag to set the dock's height. */
export function startResize( event ) {
	event.preventDefault();
	const y0 = event.clientY;
	const h0 = state.height;
	const max = Math.max( 160, window.innerHeight - 180 );
	const p = preview();
	let frame = 0;
	let wanted = h0;

	ui.root.classList.add( 'is-resizing' );
	// Elementor animates the canvas wrapper's size (0.3s): with it on, the
	// canvas trailed every move and the dock jumped about.
	if ( p ) p.classList.add( 'weeline-dock-moving' );

	if ( state.floating && state.box ) {
		const top0 = state.box.y;
		const fh0 = state.box.h;
		if ( p ) p.classList.remove( 'weeline-dock-moving' );
		track( 'ns-resize', ( e ) => {
			const h = Math.max( 140, fh0 + ( y0 - e.clientY ) );
			state.box.h = h;
			state.box.y = top0 + ( fh0 - h );
			ui.root.style.top = Math.round( state.box.y ) + 'px';
			applyHeight();
		}, () => {
			ui.root.classList.remove( 'is-resizing' );
			save();
		} );
		return;
	}

	track( 'ns-resize', ( e ) => {
		wanted = Math.min( max, Math.max( 140, h0 + ( y0 - e.clientY ) ) );
		if ( frame ) return;
		frame = window.requestAnimationFrame( () => {
			frame = 0;
			state.height = wanted;
			applyHeight();
		} );
	}, () => {
		if ( frame ) window.cancelAnimationFrame( frame );
		state.height = wanted;
		applyHeight();
		ui.root.classList.remove( 'is-resizing' );
		if ( p ) p.classList.remove( 'weeline-dock-moving' );
		save();
	} );
}

/** The tools as they stand: snap, repeat, zoom, speed. */
export function reflectTools() {
	const unit = lab( step() );
	ui.snap.classList.toggle( 'is-on', state.snap );
	ui.snap.setAttribute( 'aria-pressed', state.snap ? 'true' : 'false' );
	ui.loop.classList.toggle( 'is-on', state.loop );
	ui.loop.setAttribute( 'aria-pressed', state.loop ? 'true' : 'false' );
	ui.zoomOut.disabled = state.pps <= PPS_MIN;
	ui.zoomIn.disabled = state.pps >= PPS_MAX;
	ui.speed.textContent = state.speed + 'x';
	ui.snapValue.textContent = unit;
	const tip = sprintf( state.snap ? __( 'Snapping to %s', 'weeline' ) : __( 'Snap to %s', 'weeline' ), unit );
	ui.snap.setAttribute( 'title', tip );
	ui.snap.setAttribute( 'aria-label', tip );
	ui.ab.classList.toggle( 'is-on', state.rangeOn );
	ui.ab.setAttribute( 'aria-pressed', state.rangeOn ? 'true' : 'false' );
}

export function setZoom( pps ) {
	state.pps = Math.round( Math.min( PPS_MAX, Math.max( PPS_MIN, pps ) ) );
	reflectTools();
	if ( state.map ) hooks.draw();
	save();
}
