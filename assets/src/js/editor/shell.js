/**
 * The Motion panel's shell: where it sits, how big it is and how it moves.
 * The same two places as Elementor's Structure panel:
 *
 * - floating: fixed over the editor, opened next to the cursor (or where it
 *   was left), dragged anywhere by its header, kept wholly on screen, resized
 *   by either side and the bottom;
 * - docked: dropped on the right edge (or its dock button), it joins
 *   Elementor's own row after the canvas (#elementor-editor-wrapper is a flex
 *   row: panel | canvas | Structure), the canvas narrows to make room, and
 *   its left edge resizes it.
 *
 * It goes away with Elementor's panel: the panel's hide button puts the
 * editor in preview mode (body.elementor-editor-preview), and the panel
 * comes back with it, as the Timeline dock does.
 *
 * Where it was, how big and whether it was docked is remembered
 * (localStorage, this browser only: a per-person convenience). What it shows
 * is not the shell's business: see panel.js.
 *
 * Ported from ns-framework assets/src/js/motion-editor/shell.js
 * (@62ac893).
 */

const STORE = 'weelinePanel';
const MARGIN = 12;   // from the window's edges, floating
const SNAP = 48;     // how near the right edge a drag docks
const WIDTH = 300;   // Structure's width
const MIN_WIDTH = 300; // no narrower: the rows, the fields and a docked Studio need it (owner, 2026-12-17)
const MAX_WIDTH = 560;
const MIN_HEIGHT = 330;

function load() {
	try {
		return JSON.parse( window.localStorage.getItem( STORE ) || '{}' ) || {};
	} catch ( e ) {
		return {};
	}
}

function save( state ) {
	try {
		window.localStorage.setItem( STORE, JSON.stringify( {
			docked: state.docked,
			box: state.box,
			width: state.width,
			height: state.height,
		} ) );
	} catch ( e ) {}
}

const finite = ( n ) => 'number' === typeof n && Number.isFinite( n );

/**
 * Elementor eases its canvas to a new width over 0.5s. While the panel docks,
 * undocks or is resized, that is off (panel.css, body.weeline-panel-moving):
 * otherwise the row overflows while the canvas catches up, and the panel and
 * Elementor's own panel are squeezed for half a second.
 */
let movingTimer = 0;
function moving( on ) {
	clearTimeout( movingTimer );
	if ( on ) {
		document.body.classList.add( 'weeline-panel-moving' );
	} else {
		// Two frames: the new width is laid out before transitions come back.
		window.requestAnimationFrame( () => window.requestAnimationFrame( () => {
			movingTimer = window.setTimeout( () => document.body.classList.remove( 'weeline-panel-moving' ), 0 );
		} ) );
	}
}

/**
 * @param {HTMLElement} root The panel (.weeline-panel), already in the document.
 * @param {{ onDock?: ( docked: boolean ) => void }} [hooks]
 */
export function createShell( root, hooks = {} ) {
	const saved = load();
	const state = {
		docked: !! saved.docked,
		box: saved.box && finite( saved.box.x ) && finite( saved.box.y ) ? saved.box : null,
		width: finite( saved.width ) ? Math.min( MAX_WIDTH, Math.max( MIN_WIDTH, saved.width ) ) : WIDTH,
		height: finite( saved.height ) ? Math.max( MIN_HEIGHT, saved.height ) : null,
		open: false,
		away: false, // Elementor's panel is hidden (preview mode)
	};

	const drop = document.createElement( 'div' );
	drop.className = 'weeline-panel-drop';
	drop.hidden = true;
	document.body.appendChild( drop );

	[ 'w', 'e', 's' ].forEach( ( edge ) => {
		const handle = document.createElement( 'div' );
		handle.className = 'weeline-panel__resize weeline-panel__resize--' + edge;
		handle.dataset.edge = edge;
		handle.setAttribute( 'aria-hidden', 'true' );
		root.appendChild( handle );
	} );

	const wrapper = () => document.getElementById( 'elementor-editor-wrapper' );
	const previewing = () => document.body.classList.contains( 'elementor-editor-preview' );

	/** The width on the panel, and on the body for the canvas and the drop hint. */
	const size = () => {
		root.style.setProperty( '--weeline-panel-width', state.width + 'px' );
		document.body.style.setProperty( '--weeline-panel-dock-width', state.width + 'px' );
		root.style.height = ! state.docked && state.height ? state.height + 'px' : '';
		fit();
	};

	/**
	 * A floating panel ends inside the window: its tallest is the room below
	 * where it sits. The stylesheet's cap (the window less a margin) let a long
	 * Add list run off the bottom from the panel's usual place, 80px down.
	 * Docked, the stylesheet's own rule applies.
	 */
	const fit = () => {
		const top = state.box ? state.box.y : 80;
		root.style.maxHeight = state.docked ? '' : `calc(100vh - ${ Math.round( top + MARGIN ) }px)`;
	};

	/** Keep a floating panel wholly on screen. */
	const clamp = ( x, y ) => {
		const w = root.offsetWidth || state.width;
		const h = Math.min( root.offsetHeight || 400, window.innerHeight - 2 * MARGIN );
		return {
			x: Math.round( Math.min( Math.max( MARGIN, x ), window.innerWidth - w - MARGIN ) ),
			y: Math.round( Math.min( Math.max( MARGIN, y ), window.innerHeight - h - MARGIN ) ),
		};
	};

	const place = ( x, y ) => {
		const p = clamp( x, y );
		root.style.left = p.x + 'px';
		root.style.top = p.y + 'px';
		state.box = p;
		fit();
	};

	const defaultX = () => window.innerWidth - state.width - 24;

	/** Shown or not, docked or not: into Elementor's row, or over it. */
	const settle = () => {
		moving( true );
		const row = wrapper();
		const shown = state.open && ! state.away;
		root.hidden = ! shown;
		root.classList.toggle( 'is-docked', state.docked );
		// The canvas narrows for it (panel.css, body.weeline-panel-docked).
		document.body.classList.toggle( 'weeline-panel-docked', state.docked && shown );
		size();

		if ( state.docked && row ) {
			const preview = document.getElementById( 'elementor-preview' );
			if ( preview && preview.parentNode === row ) {
				if ( root.previousSibling !== preview ) row.insertBefore( root, preview.nextSibling );
			} else if ( root.parentNode !== row ) {
				row.appendChild( root );
			}
		} else if ( root.parentNode !== document.body ) {
			document.body.appendChild( root );
		}

		hooks.onDock?.( state.docked );
		// The canvas changed size: let Elementor and the preview reflow.
		window.dispatchEvent( new Event( 'resize' ) );
		moving( false );
	};

	const dock = ( on ) => {
		state.docked = !! on;
		settle();
		if ( ! state.docked ) place( state.box ? state.box.x : defaultX(), state.box ? state.box.y : 80 );
		save( state );
	};

	/**
	 * Open: docked where it was docked; floating next to the point given
	 * (the cursor of a right-click), or where it was left.
	 *
	 * @param {{ x: number, y: number }} [at]
	 */
	const open = ( at ) => {
		state.open = true;
		hooks.onOpen?.( true );
		state.away = previewing();
		settle();
		if ( ! state.docked ) {
			if ( at ) place( at.x + 12, at.y - 20 );
			else if ( state.box ) place( state.box.x, state.box.y );
			else place( defaultX(), 80 );
		}
		save( state );
	};

	const close = () => {
		state.open = false;
		hooks.onOpen?.( false );
		settle();
	};

	// Preview mode hides Elementor's panel: the Motion panel goes with it and
	// comes back with it.
	new MutationObserver( () => {
		const away = previewing();
		if ( away === state.away ) return;
		state.away = away;
		if ( state.open ) settle();
	} ).observe( document.body, { attributes: true, attributeFilter: [ 'class' ] } );

	/** Follow the pointer until it is let go. */
	const follow = ( target, event, move, done ) => {
		target.setPointerCapture( event.pointerId );
		const up = ( e ) => {
			target.removeEventListener( 'pointermove', move );
			target.removeEventListener( 'pointerup', up );
			target.removeEventListener( 'pointercancel', up );
			done( e );
		};
		target.addEventListener( 'pointermove', move );
		target.addEventListener( 'pointerup', up );
		target.addEventListener( 'pointercancel', up );
	};

	root.addEventListener( 'pointerdown', ( event ) => {
		if ( 0 !== event.button ) return;

		// Resizing by an edge.
		const handle = event.target.closest( '.weeline-panel__resize' );
		if ( handle ) {
			event.preventDefault();
			const edge = handle.dataset.edge;
			const r = root.getBoundingClientRect();
			const start = { x: event.clientX, y: event.clientY, w: r.width, h: r.height, left: r.left };
			root.classList.add( 'is-resizing' );
			moving( true );

			follow( handle, event, ( e ) => {
				if ( 's' === edge ) {
					const max = window.innerHeight - r.top - MARGIN;
					state.height = Math.round( Math.min( max, Math.max( MIN_HEIGHT, start.h + e.clientY - start.y ) ) );
				} else {
					const dx = 'w' === edge ? start.x - e.clientX : e.clientX - start.x;
					state.width = Math.round( Math.min( MAX_WIDTH, Math.max( MIN_WIDTH, start.w + dx ) ) );
					// Floating, the left edge moves; the right one stays put.
					if ( ! state.docked && 'w' === edge ) root.style.left = Math.round( start.left + start.w - state.width ) + 'px';
				}
				// The canvas follows through CSS alone; Elementor hears of it once, at the end.
				size();
			}, () => {
				root.classList.remove( 'is-resizing' );
				moving( false );
				if ( state.docked ) {
					window.dispatchEvent( new Event( 'resize' ) );
				} else {
					const box = root.getBoundingClientRect();
					place( box.left, box.top );
				}
				save( state );
			} );
			return;
		}

		// Dragging by the header: buttons in it stay buttons.
		const head = event.target.closest( '.weeline-panel__head' );
		if ( ! head || event.target.closest( 'button, input, select, a' ) ) return;
		event.preventDefault();

		const r = root.getBoundingClientRect();
		let dx = event.clientX - r.left;
		let dy = event.clientY - r.top;

		// A docked panel lifts off under the pointer.
		if ( state.docked ) {
			state.docked = false;
			settle();
			dx = Math.min( dx, 160 );
			dy = 20;
		}

		root.classList.add( 'is-dragging' );
		follow( head, event, ( e ) => {
			place( e.clientX - dx, e.clientY - dy );
			drop.hidden = window.innerWidth - e.clientX > SNAP;
		}, ( e ) => {
			root.classList.remove( 'is-dragging' );
			drop.hidden = true;
			if ( window.innerWidth - e.clientX <= SNAP ) dock( true );
			else save( state );
		} );
	} );

	// A floating panel stays on screen when the window shrinks.
	window.addEventListener( 'resize', () => {
		if ( state.open && ! state.docked && state.box ) place( state.box.x, state.box.y );
	} );

	size();

	return {
		open,
		close,
		dock,
		toggleDock: () => dock( ! state.docked ),
		get docked() {
			return state.docked;
		},
		get isOpen() {
			return state.open;
		},
	};
}
