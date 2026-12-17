/**
 * The Motion Spec's cleaners, one per value type — the JavaScript twin of
 * src/Spec/Clean.php. Same rules, same answers: a value cleaned here is the
 * value PHP keeps when the page is saved (tests/editor/run.mjs, "Spec: PHP
 * and JS clean alike"). Keep the two in step.
 *
 * Each cleaner answers { keep, value, code }:
 *   ''         fine as it is
 *   'clamped'  a number brought into its range
 *   'cleaned'  text that lost characters it may not hold, or a list that
 *              lost what it may not pick
 *   'invalid'  not a value of this type: refused
 *   'unknown'  not one of the choices: refused (kept when `lenient` and a
 *              plain word — an extension that is switched off may own it)
 */

export const TOKEN = /^[A-Za-z0-9_][A-Za-z0-9_.,:-]{0,63}$/;
export const NUMERIC = /^[-+]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/;
export const GLOBAL_COLOR = /^globals\/colors\?id=[A-Za-z0-9_-]{1,64}$/;

/** Limits every Spec shares (Clean::LIMITS); describe() prints PHP's. */
export const LIMITS = {
	children: 200,
	depth: 4,
	markers: 100,
	marker_name: 40,
	off: 20,
	selector: 200,
	text: 1000,
	position: 32,
	json: 65536,
};

/** Extension types' cleaners: type => { clean( value, field ) }. */
const types = new Map();

export function registerType( type, def ) {
	if ( 'string' === typeof type && def && 'function' === typeof def.clean ) types.set( type, def );
}

const ok = ( value ) => ( { keep: true, value, code: '' } );
const refused = () => ( { keep: false, value: null, code: 'invalid' } );
const changed = ( before, after ) => ( { keep: true, value: after, code: same( before, after ) ? '' : 'cleaned' } );

/** PHP's trim() set: space, tab, newline, return, NUL, vertical tab. */
const phpTrim = ( s ) => s.replace( /^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '' );

/** At most `max` characters (code points, as PHP's mb_substr counts them). */
const cut = ( s, max ) => {
	const chars = Array.from( s );
	return chars.length > max ? chars.slice( 0, Math.max( 0, max ) ).join( '' ) : s;
};

export const isObject = ( v ) => !! v && 'object' === typeof v && ! Array.isArray( v );

/** Whether two values are the same: numbers by value, the rest by their JSON. */
export function same( a, b ) {
	if ( 'number' === typeof a && 'number' === typeof b ) return a === b;
	if ( a && b && 'object' === typeof a && 'object' === typeof b ) return JSON.stringify( a ) === JSON.stringify( b );
	return a === b;
}

/** Free text: no script / style blocks, no tags, no control characters, at most `max` characters. */
export function text( value, max ) {
	let s = String( value );
	s = s.replace( /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '' );
	s = s.replace( /<[^>]*>/g, '' );
	s = s.replace( /[\x00-\x1F\x7F]/g, '' ); // eslint-disable-line no-control-regex
	return cut( s, max );
}

/**
 * A CSS selector: text without the characters that end a value or open markup,
 * spaces collapsed, at most `max` characters (a field's own `max_length`, e.g.
 * SVG Draw's 120, never above the global limit) — Clean::selector().
 */
export function selector( value, max = LIMITS.selector ) {
	let s = text( value, LIMITS.text );
	s = s.replace( /['";<{}\\`]/g, '' );
	s = s.replace( / {2,}/g, ' ' ).replace( /^ +| +$/g, '' );
	return cut( s, Math.max( 0, Math.min( max, LIMITS.selector ) ) );
}

/** Dsl::safe(): the characters that end a value in the engine's attribute language. */
const safe = ( s ) => String( s ).replace( /['";]/g, '' );

/**
 * When the engine starts an element with this Sequence Position text:
 * seconds, 0 for text that is not a number, null for none (it follows the
 * element before).
 */
export function engineAt( value ) {
	const s = phpTrim( safe( value ) );
	if ( '' === s ) return null;
	const at = NUMERIC.test( s ) ? Number( s ) : 0;
	return Number.isFinite( at ) ? at : 0;
}

/** Seconds as the dock writes them: to the millisecond, no trailing zeros. */
export function seconds( at ) {
	const s = String( Math.round( at * 1000 ) / 1000 );
	return '-0' === s ? '0' : s;
}

/** A value read as a number, or null. */
export function asNumber( value ) {
	if ( 'number' === typeof value ) return Number.isFinite( value ) ? value : null;
	if ( 'string' === typeof value ) {
		const s = phpTrim( value );
		if ( NUMERIC.test( s ) ) {
			const n = Number( s );
			return Number.isFinite( n ) ? n : null;
		}
	}
	return null;
}

/** Dsl::color(): hex, rgb()/hsl(), or a CSS custom property; '' otherwise. */
export function color( value ) {
	const s = phpTrim( String( value ) );
	if (
		/^#[0-9a-fA-F]{3,8}$/.test( s ) ||
		/^(rgb|rgba|hsl|hsla)\([0-9.,% \t\n\r\f\v/]+\)$/.test( s ) ||
		/^var\(--[a-zA-Z0-9_-]+\)$/.test( s )
	) return s;
	return '';
}

function enumValue( field, value, lenient ) {
	if ( 'string' !== typeof value ) return refused();
	const options = Array.isArray( field.options ) ? field.options.map( ( o ) => String( o.value ) ) : [];
	if ( options.includes( value ) || ( '' === value && '' === field.setting_default ) ) return ok( value );
	if ( ( lenient || ! options.length ) && TOKEN.test( value ) ) return ok( value );
	return { keep: false, value: null, code: 'unknown' };
}

/**
 * Some of the field's choices — Clean::choices(): only the allowed strings,
 * each once, in the order `options` lists them; empty is a value; anything
 * that is not a list is refused.
 */
function listValue( field, value ) {
	if ( ! Array.isArray( value ) ) return refused();
	const options = Array.isArray( field.options ) ? field.options.map( ( o ) => String( o.value ) ) : [];
	return changed( value, options.filter( ( option ) => value.includes( option ) ) );
}

function numberValue( field, value, whole ) {
	if ( '' === value ) {
		const d = field.setting_default;
		const empty = '' === d || undefined === d || null === d || ( isObject( d ) && ( '' === d.size || undefined === d.size ) );
		return empty ? ok( '' ) : refused();
	}
	let n = asNumber( value );
	if ( null === n ) return refused();
	let code = '';
	if ( whole && ! Number.isInteger( n ) ) {
		n = Math.trunc( n );
		code = 'clamped';
	}
	if ( 'number' === typeof field.min && n < field.min ) {
		n = field.min;
		code = 'clamped';
	}
	if ( 'number' === typeof field.max && n > field.max ) {
		n = field.max;
		code = 'clamped';
	}
	return { keep: true, value: n, code };
}

function colorValue( value ) {
	if ( isObject( value ) ) {
		const keys = Object.keys( value );
		return 1 === keys.length && 'string' === typeof value.global && GLOBAL_COLOR.test( value.global ) ? ok( { global: value.global } ) : refused();
	}
	if ( 'string' !== typeof value ) return refused();
	if ( '' === value ) return ok( '' );
	const c = color( value );
	return '' === c ? refused() : changed( value, c );
}

function markersValue( value ) {
	if ( ! Array.isArray( value ) ) return refused();
	const list = [];
	value.forEach( ( m ) => {
		if ( ! isObject( m ) ) return;
		const t = asNumber( m.t );
		if ( null === t ) return;
		list.push( {
			t: Math.round( Math.min( 600, Math.max( 0, t ) ) * 1000 ) / 1000,
			name: text( 'string' === typeof m.name ? m.name : '', LIMITS.marker_name ),
		} );
	} );
	list.sort( ( a, b ) => a.t - b.t );
	return changed( value, list.slice( 0, LIMITS.markers ) );
}

function offValue( value ) {
	if ( Array.isArray( value ) && ! value.length ) return ok( {} );
	if ( ! isObject( value ) ) return refused();
	const out = {};
	Object.keys( value ).forEach( ( kind ) => {
		const on = value[ kind ];
		if ( Object.keys( out ).length < LIMITS.off && /^[a-z0-9_-]{1,32}$/.test( kind ) && 'string' === typeof on && TOKEN.test( on ) ) out[ kind ] = on;
	} );
	return changed( value, out );
}

/**
 * Scroll Effects — Clean::effects(): a list of { type, dir, speed, range,
 * points, ease }, one per row in the rows' own order (the field's `rows` and
 * `eases`, printed by PHP).
 */
function effectsValue( field, value ) {
	if ( ! Array.isArray( value ) ) return refused();
	const rows = isObject( field.rows ) ? field.rows : {};
	const found = {};
	let dropped = false;
	let clamped = false;

	value.forEach( ( item ) => {
		const type = isObject( item ) && 'string' === typeof item.type ? item.type : '';
		if ( ! Object.prototype.hasOwnProperty.call( rows, type ) || Object.prototype.hasOwnProperty.call( found, type ) ) {
			dropped = true;
			return;
		}
		const directions = rows[ type ];
		let dir = Object.prototype.hasOwnProperty.call( item, 'dir' ) ? item.dir : directions[ 0 ];
		if ( 'string' !== typeof dir || ! directions.includes( dir ) ) {
			dir = directions[ 0 ];
			dropped = true;
		}

		let speed = 4;
		if ( Object.prototype.hasOwnProperty.call( item, 'speed' ) ) {
			const n = asNumber( item.speed );
			if ( null === n ) {
				dropped = true;
			} else {
				speed = Math.max( 0, Math.min( 10, n ) );
				clamped = clamped || speed !== n;
			}
		}

		const range = Array.isArray( item.range ) && 2 === item.range.length ? item.range : null;
		const from = asNumber( range ? range[ 0 ] : null );
		const to = asNumber( range ? range[ 1 ] : null );
		if ( Object.prototype.hasOwnProperty.call( item, 'range' ) && ( null === from || null === to ) ) dropped = true;

		const pts = Array.isArray( item.points ) && 2 === item.points.length ? item.points : null;
		const sp = asNumber( pts ? pts[ 0 ] : null );
		const ep = asNumber( pts ? pts[ 1 ] : null );
		const points = null !== pts && null !== sp && null !== ep;
		if ( Object.prototype.hasOwnProperty.call( item, 'points' ) && ! points ) dropped = true;

		let lo;
		let hi;
		if ( points ) {
			lo = phpRound( Math.min( 100, Math.max( 0, null === from ? 0 : from ) ) );
			hi = phpRound( Math.min( 100, Math.max( 0, null === to ? 100 : to ) ) );
		} else {
			lo = phpRound( Math.min( 99, Math.max( 0, null === from ? 0 : from ) ) );
			hi = phpRound( Math.min( 100, Math.max( 1, null === to ? 100 : to ) ) );
			if ( hi <= lo ) hi = lo + 1;
		}
		clamped = clamped || ( null !== from && lo !== from ) || ( null !== to && hi !== to );

		found[ type ] = { type, dir, speed: Math.round( speed * 1000 ) / 1000, range: [ lo, hi ] };

		if ( points ) {
			const a = phpRound( Math.min( 100, Math.max( 0, sp ) ) );
			const b = phpRound( Math.min( 100, Math.max( 0, ep ) ) );
			clamped = clamped || a !== sp || b !== ep;
			found[ type ].points = [ a, b ];
		}

		if ( Object.prototype.hasOwnProperty.call( item, 'ease' ) ) {
			const eases = Array.isArray( field.eases ) ? field.eases : [];
			if ( 'string' === typeof item.ease && eases.includes( item.ease ) ) found[ type ].ease = item.ease;
			else dropped = dropped || 'linear' !== item.ease;
		}
	} );

	const list = Object.keys( rows ).filter( ( row ) => Object.prototype.hasOwnProperty.call( found, row ) ).map( ( row ) => found[ row ] );
	return { keep: true, value: list, code: dropped ? 'cleaned' : ( clamped ? 'clamped' : '' ) };
}

/** PHP's round(): half away from zero. */
const phpRound = ( n ) => Math.sign( n ) * Math.round( Math.abs( n ) );

function jsonValue( value ) {
	let json;
	try {
		json = JSON.stringify( value );
	} catch ( e ) {
		return refused();
	}
	return 'string' === typeof json && new TextEncoder().encode( json ).length <= LIMITS.json ? ok( value ) : refused();
}

/**
 * Clean one Spec value for its field (a row of describe().fields).
 *
 * @param {Object}  field
 * @param {*}       value
 * @param {boolean} [lenient] Keep unknown plain-word choices.
 * @return {{ keep: boolean, value: *, code: string }}
 */
export function clean( field, value, lenient = false ) {
	let out;
	switch ( field.base ) {
		case 'enum': out = enumValue( field, value, lenient ); break;
		case 'number':
		case 'slider': out = numberValue( field, value, false ); break;
		case 'int': out = numberValue( field, value, true ); break;
		case 'bool': out = 'boolean' === typeof value ? ok( value ) : refused(); break;
		case 'selector': out = 'string' === typeof value ? changed( value, selector( value, field.max_length || LIMITS.selector ) ) : refused(); break;
		case 'text': out = 'string' === typeof value ? changed( value, text( value, field.max_length || LIMITS.text ) ) : refused(); break;
		case 'color': out = colorValue( value ); break;
		case 'markers': out = markersValue( value ); break;
		case 'off': out = offValue( value ); break;
		case 'json': out = jsonValue( value ); break;
		case 'effects': out = effectsValue( field, value ); break;
		case 'list': out = listValue( field, value ); break;
		default: out = refused();
	}

	const own = types.get( field.type ) || ( 'function' === typeof field.clean ? { clean: field.clean } : null );
	if ( out.keep && own ) {
		let value2;
		try {
			value2 = own.clean( out.value, field );
		} catch ( e ) {
			value2 = null;
		}
		if ( null === value2 || undefined === value2 ) return refused();
		if ( ! same( value2, out.value ) ) out = { keep: true, value: value2, code: out.code || 'cleaned' };
	}

	return out;
}
