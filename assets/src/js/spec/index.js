/**
 * `weeline.spec` — the Motion Spec in the editor, and
 * `weeline.canvas.preview( id, spec )`. The format is documented in
 * README.md next to this file; PHP's side is src/Spec.php.
 *
 *   weeline.spec.version                    1
 *   weeline.spec.read( id, { children } )   an element's motion as a Spec
 *                                              (a Timeline with its children)
 *   weeline.spec.write( id, spec, { label, mode, strict } )
 *                                              validate, then write — every
 *                                              element in ONE undo step titled
 *                                              `label` → { ok, changed, issues, spec }
 *   weeline.spec.validate( spec )           → { ok, spec, issues }
 *   weeline.spec.describe()                 every field, effect, easing,
 *                                              loop, limit; what needs Pro
 *   weeline.spec.context( id )              the element's tree in the canvas
 *   weeline.spec.toSettings( node, options ) / fromSettings( settings )
 *   weeline.spec.register( path, field )    claim a part from JavaScript
 *   weeline.spec.registerType( type, { clean } )   an extension type's cleaner
 *   weeline.canvas.preview( id, spec )      play a Spec in the canvas without
 *                                              saving → stop()
 *
 * Everything here reads Elementor's own settings model and writes through
 * its settings command (editor/elementor.js), like the panel does. Nothing
 * here calls a server, a model or an outside service: Weeline has no AI
 * code (D-23); this is the format an assistant in Weeline Pro uses.
 */
import { __ } from '../lib/i18n.js';
import { controlsOf, get, historyStep, isAtomic, writeMany } from '../editor/elementor.js';
import { isObject, registerType as addType } from './clean.js';
import { fields, has, register as addField } from './fields.js';
import { fromSettings, toSettings } from './map.js';
import { issue, validate } from './validate.js';
import { context, settingsOf } from './context.js';

export const VERSION = 1;

const containerOf = ( id ) => {
	try {
		return ( id && window.elementor?.getContainer?.( String( id ) ) ) || null;
	} catch ( e ) {
		return null;
	}
};

const isTimeline = ( c ) => !! c && 'timeline' === get( c, 'weeline_type' );
const kidsOf = ( c ) => Array.from( c?.children || [] );

/** An element's own motion as a Spec node (no `spec`, no `children`). */
export const nodeOf = ( container ) => fromSettings( settingsOf( container ) );

/** The elements with motion inside a Timeline, in page order (Spec::inside()). */
function inside( container ) {
	const out = [];
	kidsOf( container ).forEach( ( child ) => {
		const node = nodeOf( child );
		const timeline = isTimeline( child );
		if ( Object.keys( node ).length ) {
			const entry = Object.assign( { element: child.id }, node );
			if ( timeline ) entry.children = inside( child );
			out.push( entry );
		}
		if ( ! timeline ) out.push( ...inside( child ) );
	} );
	return out;
}

/**
 * An element's motion as a Spec: its own settings and, for a Timeline, every
 * element inside it that has motion (a Timeline inside it brings its own).
 *
 * @param {string} id
 * @param {{ children?: boolean }} [options]
 * @return {Object|null}
 */
export function read( id, { children = true } = {} ) {
	const c = containerOf( id );
	if ( ! c ) return null;
	const spec = Object.assign( { spec: VERSION, element: c.id }, nodeOf( c ) );
	if ( children && isTimeline( c ) ) spec.children = inside( c );
	return spec;
}

/** Whether `c` is `host` or inside it. */
function within( c, host ) {
	let at = c;
	while ( at ) {
		if ( at === host || at.id === host.id ) return true;
		at = at.parent && at.parent !== at ? at.parent : null;
	}
	return false;
}

/** The elements a validated Spec names: [ [ container, node, path ] ], the host first. */
function plan( host, spec, issues ) {
	const out = [ [ host, spec, '' ] ];
	const walk = ( list, at ) => ( list || [] ).forEach( ( node, i ) => {
		const path = at + 'children.' + i;
		const c = containerOf( node.element );
		if ( ! c || ! within( c, host ) || c === host ) {
			issue( issues, path + '.element', 'not-found' );
			return;
		}
		out.push( [ c, node, path + '.' ] );
		walk( node.children, path + '.' );
	} );
	walk( spec.children, '' );
	return out;
}

const stable = ( v ) => JSON.stringify( v, ( k, x ) => ( isObject( x ) ? Object.keys( x ).sort().reduce( ( o, key ) => {
	o[ key ] = x[ key ];
	return o;
}, {} ) : x ) );

/**
 * What writing `node` changes on one element: only settings it has a control
 * for, only those whose value changes, `__globals__` merged into its own.
 *
 * @param {Object} c
 * @param {Object} node
 * @param {Object} [options] toSettings() options.
 * @param {Array}  [issues]  Settings the node names but the element lacks are reported here.
 * @param {string} [at]      The node's path, for issues.
 * @return {Object}
 */
export function settingsFor( c, node, options = {}, issues = null, at = '' ) {
	const values = toSettings( node, options );
	const controls = c ? controlsOf( c ) : {};
	const out = {};
	Object.keys( values ).forEach( ( key ) => {
		if ( '__globals__' === key ) return;
		if ( ! controls[ key ] ) return;
		if ( stable( get( c, key ) ) !== stable( values[ key ] ) ) out[ key ] = values[ key ];
	} );
	if ( issues ) {
		fields().forEach( ( f, path ) => {
			if ( ! controls[ f.key ] && ( has( node, path ) || ( f.raw && has( node, f.raw ) ) ) ) issue( issues, at + path, 'no-control' );
		} );
	}
	const want = values.__globals__;
	if ( want ) {
		const now = get( c, '__globals__' ) || {};
		const next = Object.assign( {}, now );
		let changed = false;
		Object.keys( want ).forEach( ( key ) => {
			if ( ! controls[ key ] ) return;
			if ( want[ key ] && now[ key ] !== want[ key ] ) {
				next[ key ] = want[ key ];
				changed = true;
			} else if ( ! want[ key ] && now[ key ] ) {
				next[ key ] = '';
				changed = true;
			}
		} );
		if ( changed ) out.__globals__ = next;
	}
	return out;
}

/** The canvas's `weeline.canvas`, or null while it loads. */
function canvasApi() {
	try {
		return document.getElementById( 'elementor-preview-iframe' )?.contentWindow?.weeline?.canvas || null;
	} catch ( e ) {
		return null;
	}
}

/** Keep a container's global-colour model in step with what was written (see copy-paste.js syncLinks). */
function syncGlobals( c ) {
	const model = c?.globals;
	if ( ! model?.clear || isAtomic( c ) ) return;
	model.clear( { silent: true } );
	model.set( c.settings.get( '__globals__' ) || {}, { silent: true } );
}

/**
 * Validate a Spec and write it: the element `id` gets the Spec's own motion,
 * each element named in `children` (it must be inside `id`) its node — all
 * through Elementor's settings command, as ONE undo step titled `label`.
 * A Spec's `element` is not needed: the host is `id` (so a copied Spec can
 * be written anywhere).
 *
 * @param {string} id
 * @param {Object} spec
 * @param {Object} [options]
 *        label   the undo step's title (default "Weeline")
 *        mode    'replace' (default: the Spec is the element's whole motion,
 *                anything it leaves out goes back to its default) or 'merge'
 *                (only what it names changes)
 *        strict  refuse to write anything when there are issues
 * @return {{ ok: boolean, changed: number, issues: Object[], spec: Object }}
 */
export function write( id, spec, { label = '', mode = 'replace', strict = false } = {} ) {
	const checked = validate( spec );
	const issues = checked.issues;
	const host = containerOf( id );
	if ( ! host ) issue( issues, 'element', 'not-found' );
	if ( ! checked.ok || ! host || ( strict && issues.length ) ) return { ok: false, changed: 0, issues, spec: checked.spec };

	const targets = plan( host, checked.spec, issues );
	const containers = [];
	const settings = {};
	targets.forEach( ( [ c, node, at ] ) => {
		const values = settingsFor( c, node, { mode }, issues, at );
		if ( Object.keys( values ).length ) {
			containers.push( c );
			settings[ c.id ] = values;
		}
	} );

	if ( strict && issues.length ) return { ok: false, changed: 0, issues, spec: checked.spec };
	if ( ! containers.length ) return { ok: true, changed: 0, issues, spec: checked.spec };

	const done = historyStep( label || __( 'Weeline', 'weeline' ), () => writeMany( containers, settings ) );
	containers.forEach( ( c ) => {
		if ( settings[ c.id ].__globals__ ) syncGlobals( c.lookup ? c.lookup() : c );
	} );
	try {
		canvasApi()?.flush?.();
	} catch ( e ) {}

	return { ok: done, changed: done ? containers.length : 0, issues, spec: checked.spec };
}

/**
 * Play a Spec in the canvas without writing it: each element it names gets
 * its node's settings over its own (`mode` as in write()), children first,
 * then the host, so a Timeline is rebuilt from what its children will be.
 * Nothing is written, the document does not change. The motion stays until
 * stop() is called or Elementor next redraws one of these elements.
 *
 * @param {string} id
 * @param {Object} spec
 * @param {{ mode?: string }} [options]
 * @return {() => void} stop(): every element back to its own motion.
 */
export function preview( id, spec, { mode = 'replace' } = {} ) {
	const checked = validate( spec );
	const host = containerOf( id );
	const canvas = canvasApi();
	if ( ! checked.ok || ! host || ! canvas?.preview ) return () => {};

	const targets = plan( host, checked.spec, [] );
	const stops = [];
	targets.slice( 1 ).concat( targets.slice( 0, 1 ) ).forEach( ( [ c, node ] ) => {
		const el = c.view?.el;
		if ( ! el ) return;
		const values = toSettings( node, { mode } );
		delete values.__globals__;
		try {
			stops.push( canvas.preview( el, values ) );
		} catch ( e ) {}
	} );

	let stopped = false;
	return () => {
		if ( stopped ) return;
		stopped = true;
		stops.reverse().forEach( ( stop ) => {
			try {
				stop?.();
			} catch ( e ) {}
		} );
	};
}

const clone = ( v ) => JSON.parse( JSON.stringify( v ) );

/**
 * Everything a writer of Specs may use: PHP's table and vocabulary
 * (`weeline.config.spec`, Spec::describe()), plus fields registered here.
 */
export function describe() {
	const printed = window.weeline?.config?.spec || {};
	const out = clone( printed );
	const known = new Set( ( out.fields || [] ).map( ( f ) => f.path ) );
	fields().forEach( ( f, path ) => {
		if ( known.has( path ) ) return;
		const row = clone( Object.assign( {}, f, { clean: undefined } ) );
		( out.fields = out.fields || [] ).push( row );
		if ( f.pro ) ( out.pro = out.pro || [] ).push( path );
	} );
	return out;
}

/** `weeline.spec` */
export const specApi = {
	version: VERSION,
	read,
	write,
	validate,
	describe,
	context,
	toSettings,
	fromSettings,
	register: addField,
	registerType: addType,
};
