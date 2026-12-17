/**
 * The Motion Spec's table in the editor: the one PHP builds (src/Spec/
 * Fields.php, from the controls as Elementor registered them) and prints as
 * `weeline.config.spec` — never restated here.
 *
 * An extension's fields come with it (its `weeline_spec_schema` filter).
 * A script-only part can be added with register( path, field ); it is not
 * checked again at save (PHP does not know it), so prefer the filter.
 */

const RESERVED = [ 'spec', 'element', 'children' ];
const BASES = [ 'enum', 'number', 'int', 'bool', 'selector', 'text', 'color', 'slider', 'position', 'markers', 'off', 'json', 'effects', 'list' ];
const extra = new Map();

const config = () => window.weeline?.config?.spec || {};

let cache = null;
let cachedFrom = null;
let cachedSize = -1;

/** Every field, path => field (PHP's, then the ones registered here). */
export function fields() {
	const printed = config().fields;
	if ( cache && cachedFrom === printed && cachedSize === extra.size ) return cache;
	const out = new Map();
	( Array.isArray( printed ) ? printed : [] ).forEach( ( f ) => {
		if ( f && 'string' === typeof f.path ) out.set( f.path, f );
	} );
	extra.forEach( ( f, path ) => {
		if ( ! out.has( path ) ) out.set( path, f );
	} );
	cache = out;
	cachedFrom = printed;
	cachedSize = extra.size;
	return out;
}

export const field = ( path ) => fields().get( path ) || null;

/**
 * Claim a part from JavaScript: a field at `path` for the setting `key`.
 *
 * @param {string} path  Dotted words, not under spec / element / children.
 * @param {Object} def   { key, type, base?, default?, min?, max?, options?: [ { value, label } ], pro?, clean?( value, field ) }
 *                       A `list` names its choices as `options: [ 'desktop', 'tablet' ]`, strings, at least one.
 *                       They are kept the way PHP prints an enum's: [ { value, label } ].
 *                       A `json` field with `store: 'array'` keeps its value in the setting as
 *                       the array itself, not JSON text (a control that stores an array).
 * @return {boolean} Whether it was added.
 */
export function register( path, def ) {
	if ( 'string' !== typeof path || ! /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test( path ) || RESERVED.includes( path.split( '.' )[ 0 ] ) ) return false;
	if ( ! def || 'string' !== typeof def.key || ! /^[a-z][a-z0-9_]{0,63}$/.test( def.key ) || 'string' !== typeof def.type ) return false;
	const base = BASES.includes( def.type ) ? def.type : def.base;
	if ( ! BASES.includes( base ) || [ 'position', 'effects' ].includes( base ) ) return false;
	if ( fields().has( path ) && ! extra.has( path ) ) return false;
	let options = def.options;
	let d = undefined === def.default ? '' : def.default;
	if ( 'list' === base ) {
		// Fields::checked(): a list has no control to read its choices from, so it names them.
		if ( ! Array.isArray( options ) || ! options.length || options.some( ( o ) => 'string' !== typeof o || '' === o ) ) return false;
		options = [ ...new Set( options ) ].map( ( value ) => ( { value, label: value } ) );
		// Whatever the control calls its default, a list's is a list.
		if ( ! Array.isArray( d ) ) d = [];
	}
	const own = Object.assign( { setting_default: d, on: 'yes' }, def, { path, base, default: '' === d ? null : d, pro: !! def.pro }, undefined === options ? {} : { options } );
	// Fields::checked(): only a json field may keep its value as an array (`store: 'array'`).
	if ( 'array' !== own.store || 'json' !== base ) delete own.store;
	extra.set( path, own );
	return true;
}

// ── Dotted paths ─────────────────────────────────────────────────────────

const own = ( o, k ) => !! o && 'object' === typeof o && Object.prototype.hasOwnProperty.call( o, k );

export function has( node, path ) {
	let at = node;
	for ( const part of path.split( '.' ) ) {
		if ( ! own( at, part ) ) return false;
		at = at[ part ];
	}
	return true;
}

export function get( node, path ) {
	let at = node;
	for ( const part of path.split( '.' ) ) {
		if ( ! own( at, part ) ) return null;
		at = at[ part ];
	}
	return at;
}

export function put( node, path, value ) {
	const parts = path.split( '.' );
	const last = parts.pop();
	let at = node;
	parts.forEach( ( part ) => {
		if ( ! at[ part ] || 'object' !== typeof at[ part ] || Array.isArray( at[ part ] ) ) at[ part ] = {};
		at = at[ part ];
	} );
	at[ last ] = value;
}

/** Whether a path is one of `scope` or inside one. */
export const under = ( path, scope ) => scope.some( ( p ) => path === p || path.startsWith( p + '.' ) );
