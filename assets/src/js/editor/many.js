/**
 * Several elements in the Motion panel at once.
 *
 * With two or more elements selected the panel edits them all: the effects
 * any of them has, each with how many have it; a value they do not share
 * reads "Mixed" and is left alone until one is picked, which then goes to
 * all of them. Every change is one undo step (elementor.js `together`).
 *
 * This file decides without drawing: which elements, how their rows become
 * one, and the Gap between their starts. The panel (panel.js) shows it.
 */
import { __, _n, sprintf } from '../lib/i18n.js';
import { elementId } from '../lib/element.js';
import { controlsOf, get, hasMotion, replay, selectedAll, timelineOf, together, write } from './elementor.js';
import { add, canAdd, effectsOf, isOn, remove } from './effects.js';
import { fieldFor, kindOf, routeFor } from './registry.js';

/** The value of a row whose elements do not agree: no option has it. */
export const MIXED = '@mixed';

/** The row that spaces the starts of several elements. */
export const GAP_ROW = '@gap';

const isLocked = ( c ) => !! c.isLocked?.();

/** The selected elements the panel can edit, in page order. */
export function targetsNow() {
	const list = selectedAll();
	if ( list.length < 2 ) return list;
	return inPageOrder( list.filter( ( c ) => hasMotion( c ) && ! isLocked( c ) ) );
}

/** Page order: what comes first in the document comes first here. */
export function inPageOrder( list ) {
	const el = ( c ) => c.view?.el || null;
	return list.slice().sort( ( a, b ) => {
		const x = el( a );
		const y = el( b );
		if ( ! x || ! y || x === y ) return 0;
		return x.compareDocumentPosition( y ) & 4 /* DOCUMENT_POSITION_FOLLOWING */ ? -1 : 1;
	} );
}

/** The elements of `list` that have the effect (on, or hidden with the eye). */
export const having = ( list, id ) => list.filter( ( c ) => effectsOf( c ).some( ( e ) => e.id === id ) );

/**
 * The effects of several elements, as the list shows them: each kind once,
 * with how many have it. An effect they set differently goes by its kind's
 * name ("Appear"), as no one name is true of all.
 *
 * @param {Object[]} list
 * @return {Object[]} effectsOf()'s entries, plus `count`, `total` and `missing` (how many could still get it).
 */
export function effectsOfMany( list ) {
	const out = new Map();
	list.forEach( ( c ) => effectsOf( c ).forEach( ( e ) => {
		const had = out.get( e.id );
		if ( ! had ) {
			out.set( e.id, Object.assign( {}, e, { count: 1 } ) );
			return;
		}
		had.count++;
		had.off = had.off && e.off;
		if ( had.name !== e.name ) had.name = kindOf( e.id )?.label || had.name;
	} ) );
	return [ ...out.values() ].map( ( e ) => Object.assign( e, {
		total: list.length,
		missing: e.count < list.length ? list.filter( ( c ) => ! effectsOf( c ).some( ( x ) => x.id === e.id ) && canAdd( c, e.id ) ).length : 0,
	} ) );
}

/** "Add to the other 2": what the button beside a partly shared effect says. */
export const addToRestLabel = ( n ) => sprintf(
	/* translators: %d: how many of the selected elements do not have the effect yet. */
	_n( 'Add to the other %d', 'Add to the other %d', n, 'weeline' ),
	n
);

/**
 * Give an effect to the elements without it, set as on the first that has it.
 *
 * @param {Object[]} list
 * @param {string}   id
 */
export function addToRest( list, id ) {
	const from = having( list, id )[ 0 ];
	const kind = kindOf( id );
	if ( ! from || ! kind ) return;
	const rest = list.filter( ( c ) => ! having( [ c ], id ).length && canAdd( c, id ) );
	together( () => rest.forEach( ( c ) => {
		const values = {};
		const has = controlsOf( c );
		Object.keys( controlsOf( from ) ).forEach( ( name ) => {
			const value = kind.owns( name ) && has[ name ] && 'section' !== has[ name ].type ? get( from, name ) : undefined;
			if ( undefined !== value ) values[ name ] = value && 'object' === typeof value ? JSON.parse( JSON.stringify( value ) ) : value;
		} );
		add( c, { kind: id, values } );
	} ) );
}

/** Add an entry of the Add list to every element that can take it. */
export function addToAll( list, entry, valuesFor ) {
	const id = entry.kind;
	const can = list.filter( ( c ) => canAdd( c, id ) || ( 'appear' === id && isOn( c, id ) ) );
	const fresh = 'appear' === id ? can.filter( ( c ) => ! isOn( c, id ) ) : [];
	const starts = startsFor( fresh );
	together( () => can.forEach( ( c ) => {
		add( c, Object.assign( {}, entry, { values: Object.assign( {}, valuesFor( c ), starts.get( c.id ) ) } ) );
	} ) );
	return can;
}

/** Take an effect off every element that has it. */
export function removeFromAll( list, id ) {
	together( () => having( list, id ).forEach( ( c ) => remove( c, id ) ) );
}

// ── Rows ─────────────────────────────────────────────────────────────────

/** Row types the panel draws itself, with a value it can compare and show as Mixed. */
const PLAIN = [ 'select', 'ease', 'choose', 'number', 'switch', 'text', 'color', 'media', 'popover', 'repeat' ];

const flat = ( rows ) => rows.flatMap( ( r ) => ( 'pair' === r.type ? [ r.a, r.b ] : [ r ] ) );

/** What a row shows, to compare with the same row of another element. */
const shown = ( r ) => JSON.stringify( [ 'number' === r.type ? String( r.number ?? '' ) : ( 'media' === r.type ? r.url : ( r.value ?? '' ) ), !! r.on ] );

/** Whether a row can be edited for several elements at once. */
function editable( r ) {
	if ( 'pair' === r.type ) return true;
	const route = routeFor( r.name );
	if ( route && ! route.def.many ) return false;
	if ( PLAIN.includes( r.type ) ) return true;
	return 'function' === typeof fieldFor( r.name, r.control )?.many;
}

/** Make a row say Mixed: no value of its own, so nothing is changed by looking at it. */
function mix( r ) {
	const word = __( 'Mixed', 'weeline' );
	r.mixed = true;
	if ( 'number' === r.type ) Object.assign( r, { number: '', placeholder: word } );
	else if ( [ 'select', 'ease', 'choose' ].includes( r.type ) ) r.value = MIXED;
	else if ( [ 'text', 'color' ].includes( r.type ) ) Object.assign( r, { value: '', placeholder: word } );
	else if ( 'switch' === r.type ) r.on = false;
	else if ( 'media' === r.type ) r.url = '';
	else if ( 'popover' === r.type ) r.on = true;
}

/**
 * The same rows of several elements as one list: the first element's, in its
 * order, each marked Mixed where another shows something else.
 *
 * @param {Object[]}                    list
 * @param {( c: Object ) => Object[]}   rowsOf The rows of one element.
 * @return {{ rows: Object[], left: number }} `left`: how many rows are for one element at a time.
 */
export function mergeRows( list, rowsOf ) {
	const own = rowsOf( list[ 0 ] );
	if ( list.length < 2 ) return { rows: own, left: 0 };
	const others = list.slice( 1 ).map( ( c ) => new Map( flat( rowsOf( c ) ).map( ( r ) => [ r.name, r ] ) ) );
	const rows = own.filter( editable );
	flat( rows ).forEach( ( r ) => {
		const same = others.map( ( m ) => m.get( r.name ) ).filter( Boolean );
		const ext = PLAIN.includes( r.type ) ? null : fieldFor( r.name, r.control );
		if ( ext ) Object.assign( r, ext.many( [ r, ...same ] ) );
		else if ( same.some( ( o ) => shown( o ) !== shown( r ) ) ) mix( r );
	} );
	// A row with no control of its own (a note, a try-out) is no setting to miss.
	return { rows, left: own.filter( ( r ) => ! rows.includes( r ) && '@' !== String( r.name ).charAt( 0 ) ).length };
}

// ── Gap: when each one starts ────────────────────────────────────────────

const round = ( n ) => Math.round( n * 1000 ) / 1000;
const numberOr = ( v, other ) => ( '' === String( v ?? '' ).trim() || ! Number.isFinite( Number( v ) ) ? other : Number( v ) );

/** The Timeline an element is a step of: its parent's or above, never itself. */
const hostOf = ( c ) => ( c.parent && c.parent !== c ? timelineOf( c.parent ) : null );

/** When the canvas's Timeline plays each element: id → [ start, end ]. */
function playedAt( host ) {
	const map = host?.view?.el?._weelineTimelineMap;
	const out = new Map();
	( map?.rows || [] ).forEach( ( r ) => Array.isArray( r.in ) && out.set( elementId( r.el ), r.in ) );
	return out;
}

/** The elements by the Timeline that plays them ('' for none): each spaced among its own. */
function byHost( list ) {
	const groups = new Map();
	list.forEach( ( c ) => {
		const host = hostOf( c );
		const key = host ? host.id : '';
		if ( ! groups.has( key ) ) groups.set( key, { host, list: [] } );
		groups.get( key ).list.push( c );
	} );
	return [ ...groups.values() ];
}

/** When an element starts, in the setting the Gap writes: Position in a Timeline, Delay elsewhere. */
function startOf( c, host, played ) {
	const delay = numberOr( get( c, 'weeline_delay' ), 0 );
	if ( ! host ) return delay;
	const at = played.get( c.id );
	return numberOr( get( c, 'weeline_position' ), at ? round( Math.max( 0, at[ 0 ] - delay ) ) : 0 );
}

/**
 * The gap the elements have now: 0 together, a number when each starts that
 * much after the one before, null when they are not evenly spaced.
 */
export function gapOf( list ) {
	let gap = null;
	for ( const group of byHost( list ) ) {
		const played = playedAt( group.host );
		const starts = group.list.map( ( c ) => startOf( c, group.host, played ) );
		for ( let i = 1; i < starts.length; i++ ) {
			const step = round( starts[ i ] - starts[ i - 1 ] );
			if ( step < 0 || ( null !== gap && Math.abs( gap - step ) > 0.002 ) ) return null;
			gap ??= step;
		}
	}
	return gap ?? 0;
}

/** Start each element `gap` seconds after the one before it on the page; the first stays where it is. */
export function setGap( list, gap ) {
	const step = Math.max( 0, Number( gap ) || 0 );
	together( () => byHost( list ).forEach( ( { host, list: own } ) => {
		const first = startOf( own[ 0 ], host, playedAt( host ) );
		own.forEach( ( c, i ) => {
			const at = round( first + step * i );
			write( c, host ? { weeline_position: String( at ) } : { weeline_delay: at } );
		} );
	} ) );
}

/**
 * Where elements that just got an Appear start, so they play together: in a
 * Timeline an empty Position means "after the one before", so they are all
 * given the place the first of them would have had.
 *
 * @return {Map<string, Object>} Element id → the values to write.
 */
function startsFor( list ) {
	const out = new Map();
	byHost( list ).forEach( ( { host, list: own } ) => {
		if ( ! host || own.length < 2 ) return;
		const played = playedAt( host );
		const before = [ ...( host.view?.el?._weelineTimelineMap?.rows || [] ) ]
			.filter( ( r ) => Array.isArray( r.in ) && own[ 0 ].view?.el && r.el.compareDocumentPosition( own[ 0 ].view.el ) & 4 )
			.map( ( r ) => played.get( elementId( r.el ) )?.[ 1 ] || 0 );
		const at = String( round( before.length ? before[ before.length - 1 ] : 0 ) );
		own.forEach( ( c ) => {
			if ( '' === String( get( c, 'weeline_position' ) ?? '' ).trim() ) out.set( c.id, { weeline_position: at } );
		} );
	} );
	return out;
}

/** The Gap row, for an effect whose elements start one after another. */
export function gapRow( list ) {
	const gap = gapOf( list );
	const r = {
		name: GAP_ROW,
		type: 'number',
		label: __( 'Gap', 'weeline' ),
		help: __( 'The time between one element’s start and the next, in page order. 0 plays them together.', 'weeline' ),
		placeholder: '',
		unit: 's',
		min: 0,
		max: 2,
		step: 0.05,
		track: true,
		number: gap,
		value: gap,
	};
	if ( null === gap ) mix( r );
	return r;
}

// ── Preview ──────────────────────────────────────────────────────────────

/** Play them: each Timeline once, from the first of its elements; the rest each on its own. */
export function replayAll( list ) {
	byHost( list ).forEach( ( { host, list: own } ) => {
		if ( ! host ) {
			own.forEach( ( c ) => replay( c ) );
			return;
		}
		const played = playedAt( host );
		const first = own.slice().sort( ( a, b ) => ( played.get( a.id )?.[ 0 ] ?? 0 ) - ( played.get( b.id )?.[ 0 ] ?? 0 ) )[ 0 ];
		replay( first );
	} );
}

/** The Timeline every element is in (or is), or null when they do not share one. */
export function sharedTimeline( list ) {
	const hosts = new Set( list.map( ( c ) => timelineOf( c ) ) );
	return 1 === hosts.size ? [ ...hosts ][ 0 ] : null;
}

/** "3 elements". */
export const countLabel = ( n ) => sprintf(
	/* translators: %d: how many elements are selected. */
	_n( '%d element', '%d elements', n, 'weeline' ),
	n
);

/** Said when some of the selected elements cannot be edited here. */
export const skippedLabel = ( n ) => ( n > 0 ? sprintf(
	/* translators: %d: how many of the selected elements the panel leaves out. */
	_n( '%d selected element is locked or has no motion settings, and is left as it is.', '%d selected elements are locked or have no motion settings, and are left as they are.', n, 'weeline' ),
	n
) : '' );
