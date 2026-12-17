/**
 * The SVG Draw bar (D-54, D-58): an element's Draw on its row of the
 * Timeline dock, beside its In bar, edited like it.
 *
 * Registered with registerPart( 'draw' ), the extension point Weeline
 * Pro's bars use (registry.js), so the core dock knows no more about it than
 * that a row may have no In. What it reads is the engine's map row
 * (engine/timeline-draw.js): `draw` [ start, end ], `drawEase`, `drawTime`
 * { runs, fixed }.
 *
 * What it writes, through the dock's one-undo-step gestures (commit.js):
 *   weeline_draw_delay     where the bar starts: after the In bar's start (on a
 *                     row with an In), else after the Timeline's start. No
 *                     new stored key: the Delay is the bar's place (D-58).
 *   weeline_draw_duration  the bar's length = runs × Duration + fixed (the stagger
 *                     across the shapes and a fill fade, which the length
 *                     keeps, as the In keeps what its stagger adds).
 *   weeline_draw_ease      from the dock's easing picker, the Draw's own choices.
 * Moving the element (its In bar, a group drag, nudge, align…) carries its
 * Draw with it, as the Delay is counted from the In. Resizing the In from
 * its start leaves the Draw where it is. A Draw-only row is moved by its
 * Draw bar: it stands for the element (span.js).
 *
 * Its colour is `--weeline-dock-draw`, the lime of the source dock's own palette
 * (dock.css says why).
 */
import { __ } from '../../lib/i18n.js';
import { optionLabel } from '../elementor.js';
import { editable } from './commit.js';
import { barEase } from './ease.js';
import { setting, write } from './glue.js';
import { icon } from './icons.js';
import { registerPart } from './registry.js';
import { lab } from './state.js';
import { round } from './util.js';

const LABEL = () => __( 'SVG Draw', 'weeline' );

/** The Draw's limits, from PHP (Vocabulary::export(), Elementor\Draw). */
function limits() {
	const d = window.weeline?.config?.vocab?.draw || {};
	return {
		delay: [ Number( d.delay?.min ?? 0 ), Number( d.delay?.max ?? 10 ) ],
		duration: [ Number( d.duration?.min ?? 0.1 ), Number( d.duration?.max ?? 10 ) ],
	};
}

const within = ( v, [ min, max ] ) => round( Math.min( max, Math.max( min, v ) ) );

/** Where the Draw's Delay counts from: the In bar's start, or the Timeline's. */
const baseOf = ( row ) => ( row.in ? row.in[ 0 ] : 0 );

/** The Delay that puts the bar's start at `t`. */
const delayAt = ( row, t, base = baseOf( row ) ) => within( t - base, limits().delay );

/** The Duration that makes the bar `length` long (see the top). */
function durationFor( row, length ) {
	const time = row.drawTime || { runs: 1, fixed: 0 };
	return within( ( length - ( Number( time.fixed ) || 0 ) ) / Math.max( 1, Number( time.runs ) || 1 ), limits().duration );
}

const dirName = ( c ) => optionLabel( c, 'weeline_draw_dir', setting( c, 'weeline_draw_dir' ) || 'in' ) || '';
const easeName = ( c ) => {
	const value = setting( c, 'weeline_draw_ease' ) || 'smooth';
	return optionLabel( c, 'weeline_draw_ease', value ) || value;
};

export const drawPart = {
	get label() {
		return LABEL();
	},
	// In the footer's key only while a row has a Draw (the source's rule for
	// its keyframes key).
	get legend() {
		return { key: 'draw', label: LABEL(), optional: true };
	},
	// Copy / Paste keep it as the Motion Spec's `draw`, switched on.
	spec: { scope: [ 'draw' ] },

	draw( lane, row, entry, kit ) {
		if ( ! row.draw ) return;
		const c = entry.container;
		const bar = kit.el( 'div', 'weeline-dock__bar weeline-dock__bar--draw' );
		kit.position( bar, row.draw[ 0 ], row.draw[ 1 ] );
		if ( editable() ) bar.appendChild( kit.el( 'span', 'weeline-dock__grip weeline-dock__grip--start' ) );
		const name = kit.el( 'span', 'weeline-dock__bar-name' );
		name.appendChild( icon( 'scribble', 12 ) );
		name.appendChild( kit.el( 'span', '', { text: LABEL() } ) );
		bar.appendChild( name );
		if ( editable() ) bar.appendChild( kit.el( 'span', 'weeline-dock__grip weeline-dock__grip--end' ) );
		bar.dataset.part = 'draw';
		bar.title = [ LABEL(), dirName( c ), lab( row.draw[ 1 ] - row.draw[ 0 ] ) ].filter( Boolean ).join( ' · ' );

		// Sharing the row with the In: the shorter bar lies on top, so both
		// stay in reach (the longer one shows past the other's end). Under the
		// In, its name starts where the In ends, so it can be read.
		if ( row.in && row.draw[ 1 ] - row.draw[ 0 ] >= row.in[ 1 ] - row.in[ 0 ] ) {
			bar.classList.add( 'is-under' );
			const hidden = Math.min( row.in[ 1 ], row.draw[ 1 ] ) - row.draw[ 0 ];
			if ( hidden > 0 ) name.style.marginLeft = ( hidden * kit.state.pps ) + 'px';
		}

		lane.appendChild( bar );
		barEase( bar, c.id, 'draw', c );
	},

	span: ( row ) => row?.draw || null,
	drag: ( entry ) => entry.row.draw || null,
	limits: ( entry ) => ( { min: baseOf( entry.row ) } ),
	magnet: ( entry ) => ( entry.row.draw ? entry.row.draw.slice() : [] ),

	commit( d, settings ) {
		const row = d.entry.row;
		if ( ! row.draw ) return;
		if ( 'draw' === d.part ) {
			if ( d.now[ 0 ] !== d.from[ 0 ] ) settings.weeline_draw_delay = delayAt( row, d.now[ 0 ] );
			if ( 'move' !== d.mode ) settings.weeline_draw_duration = durationFor( row, d.now[ 1 ] - d.now[ 0 ] );
		} else if ( 'in' === d.part && 'start' === d.mode && row.in && d.now[ 0 ] !== d.from[ 0 ] ) {
			// The In's start moved on its own: the Draw stays where it is.
			settings.weeline_draw_delay = delayAt( row, row.draw[ 0 ], d.now[ 0 ] );
		}
	},

	shift( entry, delta, settings ) {
		// With an In, the Draw moves with it (its Delay counts from the In).
		if ( ! entry.row.in && entry.row.draw ) settings.weeline_draw_delay = delayAt( entry.row, entry.row.draw[ 0 ] + delta );
	},

	ease( entry ) {
		const c = entry.container;
		return {
			current: setting( c, 'weeline_draw_ease' ) || 'smooth',
			set: ( value ) => write( c, { weeline_draw_ease: value } ),
			title: LABEL(),
			defaults: false,
			key: 'weeline_draw_ease',
		};
	},

	remove: () => ( { weeline_draw: '' } ),

	timing( entry ) {
		const d = entry.row.draw;
		return d ? { at: d[ 0 ], length: round( d[ 1 ] - d[ 0 ] ) } : undefined;
	},

	pasteTiming( entry, data, settings, target ) {
		if ( ! entry.row.draw || ! data || ! Number.isFinite( data.at ) ) return;
		settings.weeline_draw_delay = delayAt( entry.row, data.at, target?.in ? target.in[ 0 ] : 0 );
		if ( Number.isFinite( data.length ) ) settings.weeline_draw_duration = durationFor( entry.row, data.length );
	},

	facts( entry ) {
		const row = entry.row;
		if ( ! row.draw ) return [];
		const c = entry.container;
		const out = [];
		if ( ! row.in ) out.push( { text: [ LABEL(), dirName( c ) ].filter( Boolean ).join( ' · ' ) } );
		out.push( { label: __( 'Draw', 'weeline' ), text: lab( row.draw[ 0 ] ) + ' → ' + lab( row.draw[ 1 ] ) } );
		out.push( { text: easeName( c ) } );
		return out;
	},
};

registerPart( 'draw', drawPart );
