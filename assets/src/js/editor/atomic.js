/**
 * Elementor V4 (atomic) elements in the editor: one stored prop, `weeline`,
 * seen by the rest of Weeline as the classic settings it stands for.
 *
 * A V4 element has no Elementor controls of ours; its whole motion is one
 * Motion Spec node in the prop `weeline` (`{ $$type: 'weeline-spec',
 * value: node }`, src/Elementor/Atomic/Module.php). Every Weeline control is
 * a Spec field (src/Spec/Fields.php), so the node holds everything the
 * classic settings hold. This file gives the panel, the dock, the clipboard
 * and the canvas that classic view:
 *
 *   controls( c )   the classic Weeline control definitions, borrowed from
 *                   Elementor's config: a Container's for a V4 element that
 *                   holds others (Div Block, Flexbox…), a widget's otherwise
 *                   — PHP's own split (Elementor\Atomic\Module::attributes_for())
 *   settings( c )   the node as settings, every field at its default unless
 *                   the node says otherwise (Spec::to_settings(), replace)
 *   prop( c, values )  settings to write, merged over the element's own, as
 *                   the prop value that stores them
 *
 * Elementor's own objects are never patched: editor/elementor.js, the only
 * file that reads or writes an element, asks here first.
 */
import { fields, has } from '../spec/fields.js';
import { fromSettings, toSettings } from '../spec/map.js';

export const PROP = 'weeline';
export const TYPE = 'weeline-spec';

/** The panel section classic elements keep their controls in (Elementor\Module). */
const SECTION = 'weeline_section_motion';
const RESERVED = [ 'spec', 'element', 'children' ];

const isObject = ( v ) => !! v && 'object' === typeof v && ! Array.isArray( v );
const clone = ( v ) => ( undefined === v ? v : JSON.parse( JSON.stringify( v ) ) );

/** An element type's config: a widget's or an element's. */
function configOf( model ) {
	if ( ! model?.get ) return null;
	const elType = model.get( 'elType' );
	const type = 'widget' === elType ? model.get( 'widgetType' ) : elType;
	const e = window.elementor;
	return e?.widgetsCache?.[ type ] || e?.config?.elements?.[ type ] || null;
}

/** Whether an element model is a V4 element with Weeline's prop. */
export function isType( model ) {
	return !! configOf( model )?.atomic_props_schema?.[ PROP ];
}

/** Whether a container is a V4 element with Weeline's prop. */
export function is( container ) {
	return !! container && isType( container.model );
}

/** A V4 element that holds others: it gets a Container's controls (Sticky, Wave…). */
export function isContainer( container ) {
	return is( container ) && 'widget' !== container.model.get( 'elType' );
}

/** The V4 element types that hold others (their context menu hook is their own). */
export function elementTypes() {
	const all = window.elementor?.config?.elements || {};
	return Object.keys( all ).filter( ( type ) => 'widget' !== type && all[ type ]?.atomic_props_schema?.[ PROP ] );
}

const borrowed = { container: null, widget: null };

/** The Weeline controls of a classic config's control list. */
function motionOf( controls ) {
	const out = {};
	Object.keys( controls || {} ).forEach( ( name ) => {
		const c = controls[ name ];
		if ( c && ( SECTION === name || SECTION === c.section ) ) out[ name ] = c;
	} );
	return out;
}

/** The classic control definitions a V4 element is edited with. */
export function controls( container ) {
	const kind = isContainer( container ) ? 'container' : 'widget';
	if ( borrowed[ kind ] && Object.keys( borrowed[ kind ] ).length ) return borrowed[ kind ];
	const e = window.elementor;
	let found = {};
	if ( 'container' === kind ) {
		found = motionOf( e?.config?.elements?.container?.controls );
	} else {
		const cache = e?.widgetsCache || {};
		const names = [ 'heading' ].concat( Object.keys( cache ) );
		for ( const name of names ) {
			if ( cache[ name ]?.atomic_props_schema ) continue;
			found = motionOf( cache[ name ]?.controls );
			if ( found.weeline_type ) break;
		}
	}
	borrowed[ kind ] = found;
	return found;
}

/** The node stored on the element (no `spec`), or {}. */
export function nodeOf( container ) {
	let raw = null;
	try {
		raw = container?.settings?.get?.( PROP );
	} catch ( e ) {}
	const value = isObject( raw ) && isObject( raw.value ) ? raw.value : {};
	const node = clone( value );
	RESERVED.forEach( ( key ) => delete node[ key ] );
	return node;
}

const seen = new WeakMap();

/**
 * The element's classic settings: every Weeline control, from the node
 * (Spec::to_settings(), replace mode: a field the node leaves out is at its
 * default), `__globals__` for linked colours.
 *
 * @param {Object} container
 * @return {Object}
 */
export function settings( container ) {
	let raw = null;
	try {
		raw = container.settings.get( PROP );
	} catch ( e ) {}
	const key = JSON.stringify( raw ?? null );
	const cached = seen.get( container );
	if ( cached && cached.key === key ) return cached.out;

	const out = toSettings( nodeOf( container ) );
	const defs = controls( container );
	Object.keys( defs ).forEach( ( name ) => {
		if ( ! Object.prototype.hasOwnProperty.call( out, name ) && undefined !== defs[ name ].default ) out[ name ] = clone( defs[ name ].default );
	} );
	if ( ! isObject( out.__globals__ ) ) out.__globals__ = {};
	seen.set( container, { key, out } );
	return out;
}

/** Delete `path` ("a.b.c") from `node`, and the objects it leaves empty. */
function drop( node, path ) {
	const parts = String( path ).split( '.' );
	const walk = ( at, i ) => {
		if ( ! isObject( at ) ) return;
		if ( i === parts.length - 1 ) {
			delete at[ parts[ i ] ];
			return;
		}
		walk( at[ parts[ i ] ], i + 1 );
		if ( isObject( at[ parts[ i ] ] ) && ! Object.keys( at[ parts[ i ] ] ).length ) delete at[ parts[ i ] ];
	};
	walk( node, 0 );
}

/** `b` over `a`, objects merged key by key. */
function merge( a, b ) {
	const out = clone( a ) || {};
	Object.keys( b ).forEach( ( key ) => {
		out[ key ] = isObject( out[ key ] ) && isObject( b[ key ] ) ? merge( out[ key ], b[ key ] ) : clone( b[ key ] );
	} );
	return out;
}

/**
 * The parts of the stored node no field here knows: an extension's that is
 * switched off (Weeline Pro). Kept through every edit, as PHP keeps them
 * at save (Validator, lenient).
 */
function unknownParts( node ) {
	const rest = clone( node );
	fields().forEach( ( f, path ) => {
		if ( has( rest, path ) ) drop( rest, path );
		if ( f.raw && has( rest, f.raw ) ) drop( rest, f.raw );
	} );
	return rest;
}

/**
 * The prop value that stores the element's settings with `values` written
 * over them (`{ spec: 1 }` alone for no motion).
 *
 * @param {Object}              container
 * @param {Record<string, any>} values Classic settings (`__globals__` merged
 *                                     key by key, as Elementor does; `__dynamic__`
 *                                     ignored: no Weeline setting takes a tag).
 * @return {Object}
 */
export function prop( container, values ) {
	const now = settings( container );
	const next = Object.assign( {}, now );
	Object.keys( values || {} ).forEach( ( key ) => {
		if ( '__dynamic__' === key ) return;
		if ( '__globals__' === key ) {
			next.__globals__ = Object.assign( {}, now.__globals__, values.__globals__ );
			return;
		}
		next[ key ] = values[ key ];
	} );
	const node = merge( unknownParts( nodeOf( container ) ), fromSettings( next ) );
	// No motion is an empty node, not null: Elementor logs no undo step for a prop set to null.
	return { $$type: TYPE, value: Object.assign( { spec: 1 }, node ) };
}

/** The element's settings model as the canvas reads it (attributes/settings.js). */
export function view( container ) {
	return is( container ) ? { attributes: settings( container ), controls: controls( container ) } : null;
}

/** `weeline.atomic` (internal: the canvas reads V4 elements through it). */
export const atomicApi = { is, isContainer, view, settings, controls };
