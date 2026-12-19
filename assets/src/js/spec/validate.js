/**
 * Motion Spec validation in the editor — the JavaScript twin of
 * src/Spec/Validator.php. Everything spec.write() and the clipboard write
 * passes here first; PHP cleans the page again when it is saved.
 *
 * What is refused is left out and reported; what can be brought into line
 * is, and reported. A part no field claims is left out ('unclaimed').
 */
import { __ } from '../lib/i18n.js';
import { asNumber, clean, engineAt, isObject, text, LIMITS } from './clean.js';
import { fields, put } from './fields.js';

export const ELEMENT = /^[A-Za-z0-9_-]{1,40}$/;
const RESERVED = [ 'spec', 'element', 'children' ];

/** What an issue code means, in words (Validator::message()). */
export function message( code ) {
	switch ( code ) {
		case 'clamped': return __( 'Out of range: brought to the nearest allowed value.', 'weeline' );
		case 'cleaned': return __( 'Characters that are not allowed were removed.', 'weeline' );
		case 'unknown': return __( 'Not one of the choices: left out.', 'weeline' );
		case 'unclaimed': return __( 'No part of Weeline (or an active extension) reads this: left out.', 'weeline' );
		case 'position': return __( 'This position text does not start at "at": "at" is used.', 'weeline' );
		case 'version': return __( 'Not a Motion Spec this version of Weeline reads.', 'weeline' );
		case 'limit': return __( 'Too many elements: the rest were left out.', 'weeline' );
		case 'depth': return __( 'Nested too deeply: left out.', 'weeline' );
		case 'not-found': return __( 'No such element inside this one: left out.', 'weeline' );
		case 'no-control': return __( 'This element does not have this setting: left out.', 'weeline' );
		case 'off': return __( 'Saved, but this part is switched off, so it does not play: set this switch (a type from its choices, or true).', 'weeline' );
		default: return __( 'Not a valid value: left out.', 'weeline' );
	}
}

export const issue = ( issues, path, code ) => issues.push( { path, code, message: message( code ) } );

function isRaw( path, all ) {
	for ( const f of all.values() ) if ( 'position' === f.base && path === f.raw ) return true;
	return false;
}

function opens( path, all ) {
	for ( const [ name, f ] of all ) {
		if ( name.startsWith( path + '.' ) || ( f.raw && f.raw.startsWith( path + '.' ) ) ) return true;
	}
	return false;
}

function walk( path, value, at, all, values, issues ) {
	const f = all.get( path );
	if ( f ) {
		if ( null === value ) {
			values.set( path, null );
			return;
		}
		if ( 'position' === f.base ) {
			values.set( path, value );
			return;
		}
		const c = clean( f, value );
		if ( c.code ) issue( issues, at + path, c.code );
		if ( c.keep ) values.set( path, c.value );
		return;
	}
	if ( isRaw( path, all ) ) {
		values.set( path, value );
		return;
	}
	if ( ( isObject( value ) || ( Array.isArray( value ) && ! value.length ) ) && opens( path, all ) ) {
		Object.keys( value ).forEach( ( key ) => walk( path + '.' + key, value[ key ], at, all, values, issues ) );
		return;
	}
	issue( issues, at + path, 'unclaimed' );
}

function position( values, at, all, issues ) {
	all.forEach( ( f, path ) => {
		if ( 'position' !== f.base ) return;
		if ( values.has( path ) && null !== values.get( path ) ) {
			const n = asNumber( values.get( path ) );
			if ( null === n ) {
				issue( issues, at + path, 'invalid' );
				values.delete( path );
			} else {
				const clamped = Math.min( 'number' === typeof f.max ? f.max : 600, Math.max( 'number' === typeof f.min ? f.min : 0, n ) );
				if ( clamped !== n ) issue( issues, at + path, 'clamped' );
				values.set( path, clamped );
			}
		}
		if ( ! values.has( f.raw ) ) return;
		const raw = values.get( f.raw );
		if ( 'string' !== typeof raw ) {
			issue( issues, at + f.raw, 'invalid' );
			values.delete( f.raw );
			return;
		}
		const cleaned = text( raw, LIMITS.position );
		if ( cleaned !== raw ) issue( issues, at + f.raw, 'cleaned' );
		const placed = values.has( path ) ? values.get( path ) : null;
		if ( values.has( path ) && ( null === placed || engineAt( cleaned ) !== placed ) ) {
			issue( issues, at + f.raw, 'position' );
			values.delete( f.raw );
			return;
		}
		values.set( f.raw, cleaned );
	} );
}

function children( list, at, depth, issues, count ) {
	if ( ! Array.isArray( list ) ) {
		issue( issues, at + 'children', 'invalid' );
		return null;
	}
	if ( depth + 1 >= LIMITS.depth ) {
		issue( issues, at + 'children', 'depth' );
		return null;
	}
	const out = [];
	for ( let i = 0; i < list.length; i++ ) {
		const child = list[ i ];
		const path = at + 'children.' + i + '.';
		if ( count.n >= LIMITS.children ) {
			issue( issues, at + 'children', 'limit' );
			break;
		}
		if ( ! isObject( child ) || 'string' !== typeof child.element || ! ELEMENT.test( child.element ) ) {
			issue( issues, path.slice( 0, -1 ), 'invalid' );
			continue;
		}
		count.n++;
		out.push( node( child, path, depth + 1, issues, count ) );
	}
	return out;
}

function node( given, at, depth, issues, count ) {
	const all = fields();
	const out = {};
	if ( Object.prototype.hasOwnProperty.call( given, 'element' ) ) {
		if ( 'string' === typeof given.element && ELEMENT.test( given.element ) ) out.element = given.element;
		else issue( issues, at + 'element', 'invalid' );
	}
	const values = new Map();
	Object.keys( given ).forEach( ( key ) => {
		if ( ! RESERVED.includes( key ) ) walk( key, given[ key ], at, all, values, issues );
	} );
	position( values, at, all, issues );
	values.forEach( ( value, path ) => put( out, path, value ) );
	if ( Object.prototype.hasOwnProperty.call( given, 'children' ) ) {
		const list = children( given.children, at, depth, issues, count );
		if ( list ) out.children = list;
	}
	return out;
}

/**
 * Validate a Spec.
 *
 * @param {*} spec
 * @return {{ ok: boolean, spec: Object, issues: { path: string, code: string, message: string }[] }}
 */
export function validate( spec ) {
	const issues = [];
	if ( ! isObject( spec ) ) {
		issue( issues, '', 'invalid' );
		return { ok: false, spec: { spec: 1 }, issues };
	}
	if ( 1 !== spec.spec ) {
		issue( issues, 'spec', 'version' );
		return { ok: false, spec: { spec: 1 }, issues };
	}
	const out = node( JSON.parse( JSON.stringify( spec ) ), '', 0, issues, { n: 0 } );
	return { ok: true, spec: Object.assign( { spec: 1 }, out ), issues };
}
