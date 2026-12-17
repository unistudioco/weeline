/**
 * Drawing the rows: the ruler, one row per child of the Timeline with its
 * bars, the end of the round, the playhead, and the footer's facts.
 *
 * The dock only READS the engine's map (`_weelineTimelineMap`): the bars are the
 * real times, loops cut short and all. A row's In bar, Loop bar and stagger
 * pieces are drawn here; whatever else a row carries (SVG Draw, draw-part.js;
 * Pro's Out bar, clips, keyframes) is drawn by the part registered for it
 * (registry.js), which appends to the same lane. A child with only an SVG
 * Draw has a row with no In bar (`in: null` in the map).
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 820-1283 (drawRows and its helpers), 3226-3340 (markActive,
 * drawPieces), 3340-3460 (loopName, markSelected, facts), with the editing
 * tools' marks: markers and the A-B band (951-970), the In bar's grips
 * (1057), the stagger grip (3294), and the picked rows (2783-2805, 3392).
 * Left out: scene heads, keyframes, tracks, the graph, clips, the Out bar
 * and the scroll range (Weeline Pro's).
 */
import { __, sprintf } from '../../lib/i18n.js';
import { sample } from '../curves.js';
import { optionLabel } from '../elementor.js';
import { barEase } from './ease.js';
import { editable } from './commit.js';
import { containerOf, effectOf, entranceOf, nameOf, reveal, rowNameOf, selected, setting } from './glue.js';
import { icon } from './icons.js';
import { drawMarkers } from './markers.js';
import { markPicked, pickedIds } from './picks.js';
import { buildBand, drawRange } from './range.js';
import { barFor, partEntries, partList, staggerEditorOf } from './registry.js';
import { hooks, lab, modeDef, nw, position, state, ui, x } from './state.js';
import { el, fmt, round, trim } from './util.js';

const MAX_PIECES = 40;

const line = ( cls ) => el( 'div', 'weeline-dock__line' + ( cls ? ' ' + cls : '' ) );

function lanesWidth( map ) {
	const end = map.round + ( map.repeat ? map.repeatDelay : 0 );
	const visible = Math.max( end, 1 ) + 1;
	// The lanes reach the dock's right edge whatever the content's length.
	const minimum = ui.body.clientWidth - nw();
	return Math.max( visible * state.pps, minimum );
}

/**
 * Where a row starts before the row above it has finished, the part that
 * overlaps is marked on the later bar: a cascade (each piece starting while
 * the one before is still moving) reads at a glance, and so do pieces laid
 * end to end. The label shows how much, when the mark is wide enough.
 */
function drawOverlaps() {
	// A mode's rows (a section's scroll animations) do not follow one another.
	if ( modeDef() ) return;
	let prev = null;

	Object.keys( ui.rows ).forEach( ( id ) => {
		const entry = ui.rows[ id ];
		const span = entry.row && entry.row.in;
		if ( ! entry.in || ! span ) return;

		if ( prev && span[ 0 ] > prev[ 0 ] ) {
			const to = Math.min( prev[ 1 ], span[ 1 ] );
			const much = to - span[ 0 ];

			if ( much > 0.02 ) {
				const mark = el( 'span', 'weeline-dock__overlap' );
				position( mark, span[ 0 ], to );
				// The bar keeps the pointer, so it carries the tooltip.
				entry.in.title = sprintf( __( 'Starts %ss before the row above ends', 'weeline' ), trim( much ) );
				if ( much * state.pps >= 34 ) mark.textContent = trim( much ) + 's';
				entry.in.parentNode.appendChild( mark );
			}
		}

		prev = span;
	} );
}

/** A waterfall of the pieces of a staggered In, inside its bar. */
function drawPieces( bar, lane, row ) {
	const p = row.pieces;
	const total = Math.max( 0.0001, row.in[ 1 ] - row.in[ 0 ] );
	const shown = Math.min( p.n, MAX_PIECES );

	for ( let i = 0; i < shown; i++ ) {
		// Spread evenly when there are more pieces than are drawn.
		const k = shown < p.n ? Math.round( i * ( p.n - 1 ) / ( shown - 1 ) ) : i;
		const piece = el( 'span', 'weeline-dock__piece' );
		// Where the engine starts it (a range, a grid, jitter: Pro's Stagger
		// Studio); before the map carried that, from the gap and the easing.
		const at = Array.isArray( p.starts ) && p.starts.length === p.n
			? p.starts[ k ]
			: ( p.ease && p.n > 1 ? pieceStart( p.ease, k / ( p.n - 1 ) ) * ( p.n - 1 ) : k ) * p.each;
		piece.style.left = ( at / total * 100 ) + '%';
		piece.style.width = Math.max( 0.5, p.dur / total * 100 ) + '%';
		piece.style.top = ( 6 + ( i % 6 ) * 2 ) + 'px'; // centred in the 24px bar
		bar.appendChild( piece );
	}

	bar.classList.add( 'has-pieces' );
	bar.title = sprintf( __( '%s pieces', 'weeline' ), p.n ) + ' · ' + sprintf( __( '%s apart', 'weeline' ), lab( p.each ) ) + ' · ' + sprintf( __( '%s each', 'weeline' ), lab( p.dur ) );

	// A handle at the last piece's start sets how far apart the pieces are.
	if ( editable() ) {
		const studio = !! staggerEditorOf();
		const grip = el( 'span', 'weeline-dock__stagger' + ( studio ? ' is-studio' : '' ), { title: studio ? __( 'Edit the stagger', 'weeline' ) : __( 'Drag to change how far apart the pieces start', 'weeline' ) } );
		const last = Array.isArray( p.starts ) && p.starts.length === p.n ? Math.max( ...p.starts ) : p.each * ( p.n - 1 );
		grip.style.left = x( row.in[ 0 ] + last ) + 'px';
		lane.appendChild( grip );
	}
}

/** Where along 0..1 a piece starts under a stagger easing: the curve's own value at `t`. */
function pieceStart( name, t ) {
	const css = window.weeline?.config?.easings?.[ name ];
	if ( ! css ) return t;
	let best = null;
	sample( css, 64 ).forEach( ( p ) => {
		if ( ! best || Math.abs( p[ 0 ] - t ) < Math.abs( best[ 0 ] - t ) ) best = p;
	} );
	return best ? best[ 1 ] : t;
}

/** The Then Loop's motion as the panel names it, from its own control. */
function loopName( container ) {
	const type = setting( container, 'weeline_loop' ) || 'float';
	const label = optionLabel( container, 'weeline_loop', type ) || type.charAt( 0 ).toUpperCase() + type.slice( 1 );
	return 'yes' === setting( container, 'weeline_loop_wave' ) ? label + ' · ' + __( 'wave', 'weeline' ) : label;
}

/** The row's name cell: a dot, the element's name, its effect. */
function nameCell( container, row ) {
	const name = el( 'button', 'weeline-dock__name', { type: 'button' } );
	name.appendChild( el( 'span', 'weeline-dock__dot' ) );
	const { name: label, kind } = rowNameOf( container );
	name.appendChild( el( 'span', 'weeline-dock__label', kind ? { text: label, title: kind + ': ' + label } : { text: label } ) );
	name.appendChild( el( 'span', 'weeline-dock__effect', { text: effectOf( container, row ) } ) );
	name.addEventListener( 'click', () => reveal( container ) );
	return name;
}

/**
 * Redraw, keeping the lanes where they were scrolled. Emptying the track and
 * then measuring (lanesWidth) clamps the scroll to the top-left, so every
 * edit low in a long Timeline jumped back to its first row.
 */
export function draw() {
	const body = ui.body;
	// Another Timeline starts from its own top. By id: Elementor re-renders an
	// edited Timeline as a new node.
	const host = state.hostEl && state.hostEl.getAttribute ? state.hostEl.getAttribute( 'data-id' ) : '';
	const same = ui.drawnHost === host;
	const top = same ? body.scrollTop : 0;
	const left = same ? body.scrollLeft : 0;
	ui.drawnHost = host;
	drawRows();
	if ( body.scrollTop !== top ) body.scrollTop = top;
	if ( body.scrollLeft !== left ) body.scrollLeft = left;
}

function drawRuler( width ) {
	const rulerLine = line( 'weeline-dock__line--ruler' );
	const namesHead = rulerLine.appendChild( el( 'div', 'weeline-dock__name', { text: __( 'Elements', 'weeline' ) } ) );
	namesHead.appendChild( el( 'span', 'weeline-dock__names-grip', { title: __( 'Drag to widen the column', 'weeline' ), 'aria-hidden': 'true' } ) );
	const ruler = el( 'div', 'weeline-dock__ruler' );
	ruler.style.width = width + 'px';

	// Grid: one line a second, or every half second when zoomed in.
	const major = state.pps >= 160 ? 0.5 : ( state.pps >= 60 ? 1 : 2 );
	const minor = major / ( major >= 1 ? 4 : 5 );
	for ( let t = 0; x( t ) <= width; t = round( t + minor ) ) {
		const isMajor = Math.abs( t / major - Math.round( t / major ) ) < 1e-6;
		const notch = el( 'span', 'weeline-dock__tick' + ( isMajor ? ' weeline-dock__tick--major' : '' ) );
		notch.style.left = x( t ) + 'px';
		ruler.appendChild( notch );
		if ( isMajor ) {
			const label = el( 'span', 'weeline-dock__tick-label', { text: modeDef() ? lab( t ) : ( Math.round( t * 10 ) / 10 ) + 's' } );
			label.style.left = x( t ) + 'px';
			ruler.appendChild( label );
		}
	}
	rulerLine.appendChild( ruler );
	ui.track.appendChild( rulerLine );
	ui.ruler = ruler;

	// Named markers: a flag on the ruler, a line down the lanes. The A-B
	// range: a band on the ruler, a shade down the lanes.
	drawMarkers( ruler );
	buildBand( ruler );
	return major;
}

/** The end of a repeating round: Hold, Fade, and the Wait before the next. */
function drawRoundEnd( map, width ) {
	const roundLine = line( 'weeline-dock__line--round' );
	const roundName = el( 'div', 'weeline-dock__name' );
	roundName.appendChild( icon( 'loop', 12 ) );
	roundName.appendChild( el( 'span', 'weeline-dock__label', { text: __( 'End of round', 'weeline' ) } ) );
	roundLine.appendChild( roundName );

	const roundLane = el( 'div', 'weeline-dock__lane' );
	roundLane.style.width = width + 'px';
	let at = map.content;

	if ( map.hold > 0 ) {
		const hold = el( 'div', 'weeline-dock__bar weeline-dock__bar--hold is-locked', { text: __( 'Hold', 'weeline' ) } );
		position( hold, at, at + map.hold );
		roundLane.appendChild( hold );
		at += map.hold;
	}

	if ( map.fade > 0 ) {
		const fade = el( 'div', 'weeline-dock__bar weeline-dock__bar--fade is-locked', { text: __( 'Fade', 'weeline' ) } );
		position( fade, at, at + map.fade );
		roundLane.appendChild( fade );
	}

	if ( map.repeatDelay > 0 ) {
		const wait = el( 'div', 'weeline-dock__bar weeline-dock__bar--wait is-locked', { text: sprintf( __( 'Wait %ss', 'weeline' ), trim( map.repeatDelay ) ) } );
		position( wait, map.round, map.round + map.repeatDelay );
		roundLane.appendChild( wait );
	}

	roundLine.appendChild( roundLane );
	ui.track.appendChild( roundLine );

	const end = el( 'span', 'weeline-dock__end' );
	end.style.left = ( nw() + x( map.round ) ) + 'px';
	ui.track.appendChild( end );
}

function drawRows() {
	const map = state.map;
	const track = ui.track;
	track.innerHTML = '';
	ui.rows = {};

	if ( ! map ) return;

	const width = lanesWidth( map );
	track.style.width = ( nw() + width ) + 'px';

	const major = drawRuler( width );
	ui.root.style.setProperty( '--weeline-dock-major', ( major * state.pps ) + 'px' );
	ui.root.style.setProperty( '--weeline-dock-pad', '20px' );
	ui.root.style.setProperty( '--weeline-dock-names', nw() + 'px' );

	const parts = partList();

	// One row per child.
	map.rows.forEach( ( row ) => {
		const container = containerOf( row.el );
		if ( ! container ) return;

		const id = container.id;
		const lineEl = line();
		lineEl.dataset.id = id;
		lineEl.appendChild( nameCell( container, row ) );

		const lane = el( 'div', 'weeline-dock__lane' );
		lane.style.width = width + 'px';

		// A child with no In of its own (only an SVG Draw) has no In bar: its
		// part's bar stands for it (span.js).
		let inBar = null;
		if ( row.in ) {
			// A nested Timeline (an extension's `nested` row) plays its own
			// sequence: its bar shows where, and is not dragged or eased here.
			inBar = el( 'div', 'weeline-dock__bar weeline-dock__bar--in' + ( row.nested ? ' is-locked' : '' ) );
			position( inBar, row.in[ 0 ], row.in[ 1 ] );
			// Edge handles: the bar's length (what the free tools can change here).
			if ( editable() && ! row.nested ) {
				inBar.appendChild( el( 'span', 'weeline-dock__grip weeline-dock__grip--start' ) );
				inBar.appendChild( el( 'span', 'weeline-dock__grip weeline-dock__grip--end' ) );
			}
			inBar.dataset.part = 'in';
			lane.appendChild( inBar );
			if ( ! row.nested ) barEase( inBar, id, 'in', container );

			// Staggered pieces: a waterfall inside the bar.
			if ( row.pieces && row.pieces.n > 1 ) drawPieces( inBar, lane, row );
		}

		if ( row.loop ) {
			const endless = ! Number.isFinite( row.loop[ 1 ] );
			const loopEnd = endless ? Math.max( map.round, row.loop[ 0 ] + 2 ) : row.loop[ 1 ];
			const loopBar = el( 'div', 'weeline-dock__bar weeline-dock__bar--loop' + ( endless ? ' is-endless' : '' ) );
			position( loopBar, row.loop[ 0 ], loopEnd );
			loopBar.textContent = loopName( container );
			loopBar.dataset.part = 'loop';
			// With nothing to end it, it runs forever: drawn to the round's end,
			// never making it longer.
			if ( endless ) loopBar.appendChild( el( 'span', 'weeline-dock__forever', { text: '∞', title: __( 'Loops until the page closes', 'weeline' ) } ) );
			lane.appendChild( loopBar );
		}

		lineEl.appendChild( lane );
		track.appendChild( lineEl );

		const entry = { line: lineEl, row, container, in: inBar, lane };
		ui.rows[ id ] = entry;

		// More on the row: whatever is registered (SVG Draw; Pro's Out bar, clips).
		parts.forEach( ( part ) => {
			try {
				part.draw?.( lane, row, entry, { el, x, position, lab, fmt, round, state } );
			} catch ( e ) {
				// A part that fails leaves the row as it is.
			}
		} );
	} );

	if ( map.repeat ) drawRoundEnd( map, width );

	// A part's key that says `optional` is shown only while a row has its bar
	// (the source does so for its keyframes key).
	parts.forEach( ( part ) => {
		if ( ! part.legend?.optional || ! ui.legend ) return;
		const key = ui.legend.querySelector( '.weeline-dock__legend-key--' + part.legend.key );
		if ( key ) key.hidden = ! map.rows.some( ( r ) => {
			try {
				return !! part.span?.( r );
			} catch ( e ) {
				return false;
			}
		} );
	} );

	drawOverlaps();

	// The rest of the dock's height: the names column and the lane grid carry
	// on to the bottom instead of stopping under the last row.
	const fill = line( 'weeline-dock__line--fill' );
	fill.appendChild( el( 'div', 'weeline-dock__name' ) );
	const fillLane = el( 'div', 'weeline-dock__lane' );
	fillLane.style.width = width + 'px';
	fill.appendChild( fillLane );
	track.appendChild( fill );

	// Playhead. In the ruler, the flag sticks to the top as the rows scroll.
	ui.playhead = el( 'span', 'weeline-dock__head-line' );
	ui.flag = el( 'span', 'weeline-dock__head-flag' );
	track.appendChild( ui.playhead );
	ui.ruler.appendChild( ui.flag );

	ui.mapDrawn = map;
	markSelected();
	markActive();
	markPicked();
	drawRange();
	hooks.tick();
}

/** The bar a menu or shortcut acts on. */
export function markActive() {
	ui.track.querySelectorAll( '.weeline-dock__bar.is-active' ).forEach( ( bar ) => bar.classList.remove( 'is-active' ) );

	const a = state.active;
	const entry = a && ui.rows[ a.id ];
	if ( entry ) {
		// A part with several bars on a row marks the one pressed (its `data-key`).
		const bar = ( a.key ? barFor( entry, a.part, a.key ) : null ) || entry.line.querySelector( '.weeline-dock__bar--' + a.part );
		bar?.classList.add( 'is-active' );
	}

	// The footer tells a part which of its bars is marked (`facts( entry, bar )`).
	if ( ui.facts ) facts();
}

/**
 * With a row selected (or several picked), every other row's bars go grey:
 * the colours stay on what is being worked on. With the Timeline itself
 * selected, or nothing, everything keeps its colours.
 */
function markFocus() {
	if ( ! ui.root ) return;
	const picked = pickedIds();
	const focus = {};
	if ( picked.length > 1 ) picked.forEach( ( id ) => {
		focus[ id ] = true;
	} );
	else if ( state.selectedId && ui.rows[ state.selectedId ] ) focus[ state.selectedId ] = true;
	ui.root.classList.toggle( 'has-focus', Object.keys( focus ).length > 0 );
	Object.keys( ui.rows ).forEach( ( id ) => {
		ui.rows[ id ].line.classList.toggle( 'is-focus', !! focus[ id ] );
	} );
}

/** Mark the row of the element selected in Elementor. */
export function markSelected() {
	const sel = selected();
	state.selectedId = sel ? sel.id : null;

	Object.keys( ui.rows ).forEach( ( id ) => {
		ui.rows[ id ].line.classList.toggle( 'is-selected', id === state.selectedId );
	} );

	markFocus();
	facts();
}

/** The footer: what the selected row plays, or a hint. */
export function facts() {
	const box = ui.facts;
	box.textContent = '';

	// Several rows picked: the footer offers align, distribute and cascade.
	if ( pickedIds().length > 1 ) {
		hooks.arrange( box );
		return;
	}

	const entry = state.selectedId && ui.rows[ state.selectedId ];
	if ( ! entry ) {
		box.appendChild( el( 'span', '', { text: __( 'Select a row to see its timing. Click the ruler to scrub; press space to play.', 'weeline' ) } ) );
		return;
	}

	const row = entry.row;
	box.appendChild( el( 'b', '', { text: nameOf( entry.container ) } ) );

	const part = ( label, text ) => {
		const span = el( 'span' );
		span.appendChild( document.createTextNode( label + ' ' ) );
		span.appendChild( el( 'code', '', { text } ) );
		box.appendChild( span );
	};

	// A mode's rows (a section's scroll animations) are not entrances: their parts say what they are.
	if ( row.in && ! modeDef() ) {
		box.appendChild( el( 'span', '', { text: entranceOf( entry.container, row ) } ) );
		part( __( 'In', 'weeline' ), lab( row.in[ 0 ] ) + ' → ' + lab( row.in[ 1 ] ) );
		const ease = setting( entry.container, 'weeline_ease' ) || '';
		box.appendChild( el( 'span', '', { text: '' === ease ? __( 'Default', 'weeline' ) : optionLabel( entry.container, 'weeline_ease', ease ) || ease } ) );
	}
	if ( row.loop ) part( __( 'Loop until', 'weeline' ), Number.isFinite( row.loop[ 1 ] ) ? lab( row.loop[ 1 ] ) : __( 'forever', 'weeline' ) );

	// What the registered parts add (SVG Draw's span and easing).
	const a = state.active;
	partEntries().forEach( ( [ name, def ] ) => {
		// The row's marked bar, when it is one of this part's.
		const bar = a && a.id === entry.container.id && a.part === name ? barFor( entry, name, a.key ) : null;
		let more = [];
		try {
			more = def.facts?.( entry, bar ) || [];
		} catch ( e ) {
			more = [];
		}
		more.forEach( ( item ) => {
			if ( item?.label ) part( item.label, item.text );
			else if ( item?.text ) box.appendChild( el( 'span', '', { text: item.text } ) );
		} );
	} );
}

/** The row an element is on, or null. */
export const entryOf = ( node ) => {
	const found = node?.closest?.( '.weeline-dock__line' );
	return found ? ui.rows[ found.dataset.id ] || null : null;
};

hooks.draw = draw;
hooks.focus = () => {
	markFocus();
	facts();
};
