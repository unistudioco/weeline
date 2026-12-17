/**
 * Align, distribute and cascade: two or more rows picked, the footer shows
 * the tools and the right-click menu of a picked bar lists them.
 *
 * Every tool moves whole elements (their Sequence Position, through
 * commit.js `moveRows`): one undo step for the lot.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 3080-3132 (arrange, ARRANGE, arrangeIcon) and 3389-3430 (the
 * footer's tools in facts).
 */
import { __, sprintf } from '../../lib/i18n.js';
import { moveRows } from './commit.js';
import { pickedIds } from './picks.js';
import { leadOf } from './span.js';
import { hooks, save, state, ui } from './state.js';
import { el, round } from './util.js';

/** [ name, label, the icon's shapes ] */
const arrangeList = () => [
	[ 'starts', __( 'Align starts', 'weeline' ), '<path d="M3 2.5v11"/><rect x="5" y="4" width="8" height="3" rx="1"/><rect x="5" y="9" width="5" height="3" rx="1"/>' ],
	[ 'ends', __( 'Align ends', 'weeline' ), '<path d="M13 2.5v11"/><rect x="3" y="4" width="8" height="3" rx="1"/><rect x="6" y="9" width="5" height="3" rx="1"/>' ],
	[ 'spread', __( 'Distribute', 'weeline' ), '<rect x="2" y="3" width="4" height="3" rx="1"/><rect x="6.5" y="6.5" width="4" height="3" rx="1"/><rect x="11" y="10" width="3" height="3" rx="1"/>' ],
	[ 'chain', __( 'One after another', 'weeline' ), '<rect x="1.5" y="3" width="5" height="3" rx="1"/><rect x="6.5" y="6.5" width="4" height="3" rx="1"/><rect x="10.5" y="10" width="4" height="3" rx="1"/>' ],
];

const CASCADE = '<rect x="1.5" y="2.5" width="7" height="2.5" rx="1"/><rect x="4" y="6.75" width="7" height="2.5" rx="1"/><rect x="6.5" y="11" width="7" height="2.5" rx="1"/>';

/** An arrange icon as a node. */
export function arrangeIcon( paths ) {
	const span = el( 'span', 'weeline-dock__icon' );
	span.setAttribute( 'aria-hidden', 'true' );
	span.style.display = 'inline-flex';
	span.innerHTML = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
	return span;
}

/**
 * Line the picked rows up. The rows move whole, in the order they start now.
 *
 * @param {string} how 'starts', 'ends', 'spread', 'cascade' or 'chain'.
 */
export function arrange( how ) {
	// Each row by the bar that stands for its element: its In, or a Draw-only row's Draw (span.js).
	const ids = pickedIds().filter( ( id ) => ! ui.rows[ id ].row.sceneHead && ! ui.rows[ id ].row.nested && leadOf( ui.rows[ id ].row ) );
	if ( ids.length < 2 ) return;

	const rows = ids
		.map( ( id ) => ( { id, a: leadOf( ui.rows[ id ].row )[ 0 ], b: leadOf( ui.rows[ id ].row )[ 1 ] } ) )
		.sort( ( p, q ) => p.a - q.a );
	const deltas = {};

	if ( 'starts' === how ) {
		const first = rows[ 0 ].a;
		rows.forEach( ( r ) => {
			deltas[ r.id ] = first - r.a;
		} );
	} else if ( 'ends' === how ) {
		const last = Math.max( ...rows.map( ( r ) => r.b ) );
		rows.forEach( ( r ) => {
			deltas[ r.id ] = last - r.b;
		} );
	} else if ( 'spread' === how ) {
		const from = rows[ 0 ].a;
		const gap = ( rows[ rows.length - 1 ].a - from ) / ( rows.length - 1 );
		rows.forEach( ( r, i ) => {
			deltas[ r.id ] = from + i * gap - r.a;
		} );
	} else if ( 'cascade' === how ) {
		// In the order they start now, each the cascade's gap after the one before.
		const at = rows[ 0 ].a;
		rows.forEach( ( r, i ) => {
			deltas[ r.id ] = at + i * state.cascade - r.a;
		} );
	} else if ( 'chain' === how ) {
		let end = rows[ 0 ].b;
		rows.forEach( ( r, i ) => {
			if ( 0 === i ) return;
			deltas[ r.id ] = end - r.a;
			end += r.b - r.a;
		} );
	}

	Object.keys( deltas ).forEach( ( id ) => {
		deltas[ id ] = round( deltas[ id ] );
	} );
	moveRows( deltas );
}

/** The right-click menu's items for picked rows. */
export const arrangeItems = () => arrangeList().map( ( [ how, label, paths ] ) => ( { icon: arrangeIcon( paths ), label, action: () => arrange( how ) } ) );

/** The footer's tools, in place of the row's facts while several rows are picked. */
function arrangeBar( box ) {
	box.appendChild( el( 'b', '', { text: sprintf( __( '%s selected', 'weeline' ), pickedIds().length ) } ) );
	const group = el( 'span', 'weeline-dock__arrange' );

	arrangeList().forEach( ( [ how, label, paths ] ) => {
		const b = el( 'button', 'weeline-dock__arrange-btn', { type: 'button', 'aria-label': label, title: label } );
		b.appendChild( arrangeIcon( paths ) );
		b.appendChild( el( 'span', '', { text: label } ) );
		b.addEventListener( 'click', () => arrange( how ) );
		group.appendChild( b );
	} );

	// Cascade: each starts this long after the one before.
	const cascade = el( 'span', 'weeline-dock__cascade' );
	const gap = el( 'input', 'weeline-dock__cascade-input', { type: 'number', min: '0', step: '0.01', value: String( state.cascade ), 'aria-label': __( 'Seconds between starts', 'weeline' ) } );
	gap.addEventListener( 'change', () => {
		const v = Number( gap.value );
		if ( Number.isFinite( v ) && v >= 0 ) {
			state.cascade = Math.round( v * 1000 ) / 1000;
			save();
		}
	} );
	gap.addEventListener( 'keydown', ( event ) => event.stopPropagation() );
	const go = el( 'button', 'weeline-dock__arrange-btn', { type: 'button', 'aria-label': __( 'Cascade', 'weeline' ), title: __( 'Cascade', 'weeline' ) } );
	go.appendChild( arrangeIcon( CASCADE ) );
	go.appendChild( el( 'span', '', { text: __( 'Cascade', 'weeline' ) } ) );
	go.addEventListener( 'click', () => {
		gap.dispatchEvent( new Event( 'change' ) );
		arrange( 'cascade' );
	} );
	cascade.appendChild( go );
	cascade.appendChild( gap );
	cascade.appendChild( el( 'span', 'weeline-dock__cascade-unit', { text: 's' } ) );
	group.appendChild( cascade );

	box.appendChild( group );
}

hooks.arrange = arrangeBar;
