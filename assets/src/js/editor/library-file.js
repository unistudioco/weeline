/**
 * Library files (Q-051 stage 1): a motion or a whole section saved as a
 * `.weeline.json` file, and read back onto any page of any site. The format
 * the motion library's catalogue serves, and what members upload to share.
 *
 *   {
 *     "weeline": "library", "format": 1,
 *     "kind": "motion" | "section",
 *     "title": "Hero reveal",
 *     "requires": { "weeline": "1.1.0", "pro": false },
 *     "motion": { …a Motion Spec… }           kind "motion"
 *     "elements": [ …Elementor elements… ]    kind "section"
 *   }
 *
 * A motion is a Motion Spec (spec/README.md) without element ids: those mean
 * nothing on another page. Each child says instead where it sat and what it
 * was, `ref: { path: [ 0, 2 ], kind: "heading" }` (path: child indexes down
 * from the element exported, kind: a widget's name or the element type).
 * Imported, each child goes to the element at the same place if it is of the
 * same kind, otherwise to the next unused element of that kind in page order
 * (first heading to first heading); a child with neither is left out and
 * reported, never forced onto another kind. The write is the Spec's: validated,
 * one undo step.
 *
 * A section is the elements as Elementor copies them, motion included. Its
 * images go as placeholders (a media control is written as its default when
 * imported) and dynamic tags are dropped: both point at this site's content.
 * Imported, it gets new ids and lands after the element right-clicked, in
 * one undo step.
 *
 * Validation on import: a file that is not a library file, of another format,
 * too large, or too deep is refused whole. A section's motion settings are
 * cleaned again when the page is saved (Spec\SaveGuard), like any other.
 */
import { __, sprintf } from '../lib/i18n.js';
import { historyStep } from './elementor.js';
import { read, write } from '../spec/index.js';
import { fields, has } from '../spec/fields.js';

export const FORMAT = 1;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ELEMENTS = 500;
const MAX_DEPTH = 12;

const toast = ( message ) => window.setTimeout( () => window.elementor?.notifications?.showToast?.( { message } ), 0 );
const kindOf = ( c ) => {
	const m = c?.model;
	return 'widget' === m?.get?.( 'elType' ) ? m.get( 'widgetType' ) : m?.get?.( 'elType' ) || '';
};
export const kids = ( c ) => Array.from( c?.children || [] );
const version = () => window.weeline?.version || '';

/** The element's own title in the Navigator, or its kind: the file's title. */
function titleOf( c ) {
	const own = c?.model?.get?.( 'settings' )?.get?.( '_title' );
	if ( own ) return String( own );
	const kind = kindOf( c );
	return kind ? kind.charAt( 0 ).toUpperCase() + kind.slice( 1 ) : __( 'Motion', 'weeline' );
}

/** Whether a Spec node (or any child) uses a field Weeline Pro claims. */
function usesPro( node ) {
	const list = fields();
	let pro = false;
	const walk = ( n ) => {
		list.forEach( ( f, path ) => {
			if ( f.pro && has( n, path ) ) pro = true;
		} );
		( n.children || [] ).forEach( walk );
	};
	walk( node );
	return pro;
}

/** Where `c` sits under `root`: child indexes, or null when it is not inside. */
function pathOf( c, root ) {
	const path = [];
	for ( let at = c; at && at.id !== root.id; at = at.parent ) {
		const parent = at.parent;
		if ( ! parent || parent === at ) return null;
		path.unshift( kids( parent ).findIndex( ( k ) => k.id === at.id ) );
	}
	return path;
}

const lookup = ( id ) => {
	try {
		return window.elementor.getContainer( String( id ) );
	} catch ( e ) {
		return null;
	}
};

// ── export ──────────────────────────────────────────────────────────────────

/**
 * A motion file of one element (and, for a Timeline, every element inside it
 * with motion).
 *
 * @param {Object} container
 * @return {Object|null}
 */
export function motionFile( container ) {
	const spec = read( container?.id, { children: true } );
	if ( ! spec ) return null;
	delete spec.element;
	const portable = ( list ) => ( list || [] ).map( ( node ) => {
		const c = lookup( node.element );
		const out = { ...node, ref: { path: c ? pathOf( c, container ) : [], kind: kindOf( c ) } };
		delete out.element;
		if ( node.children ) out.children = portable( node.children );
		return out;
	} );
	if ( spec.children ) spec.children = portable( spec.children );
	return {
		weeline: 'library',
		format: FORMAT,
		kind: 'motion',
		title: titleOf( container ),
		requires: { weeline: version(), pro: usesPro( spec ) },
		motion: spec,
	};
}

/** Whether a setting's value is a media pick (an image, a video file). */
const isMedia = ( v ) => !! v && 'object' === typeof v && ! Array.isArray( v ) && 'string' === typeof v.url && ( 'id' in v || 'source' in v || 'size' in v );

/** An element as Elementor copies it, ids and site-only parts left out. */
function portableElement( json ) {
	const settings = { ...( json.settings || {} ) };
	delete settings.__dynamic__;
	Object.keys( settings ).forEach( ( key ) => {
		const v = settings[ key ];
		if ( isMedia( v ) ) settings[ key ] = { placeholder: true };
		else if ( Array.isArray( v ) && v.some( isMedia ) ) settings[ key ] = [];
	} );
	const out = { elType: json.elType, settings, elements: ( json.elements || [] ).map( portableElement ) };
	if ( json.widgetType ) out.widgetType = json.widgetType;
	if ( json.isInner ) out.isInner = true;
	return out;
}

/**
 * A section file: the element as Elementor copies it, its motion included.
 *
 * @param {Object} container
 * @return {Object|null}
 */
export function sectionFile( container ) {
	const json = container?.model?.toJSON?.( { remove: [ 'default', 'editSettings', 'defaultEditSettings' ] } );
	if ( ! json ) return null;
	const spec = read( container.id, { children: true } ) || {};
	let pro = usesPro( spec );
	// Motion anywhere inside, not only a Timeline's.
	const walk = ( c ) => kids( c ).forEach( ( k ) => {
		const s = read( k.id, { children: false } );
		if ( s && usesPro( s ) ) pro = true;
		walk( k );
	} );
	walk( container );
	return {
		weeline: 'library',
		format: FORMAT,
		kind: 'section',
		title: titleOf( container ),
		requires: { weeline: version(), pro },
		elements: [ portableElement( json ) ],
	};
}

/** Save a library file to the user's computer. */
export function download( file ) {
	if ( ! file ) return;
	const name = ( String( file.title || 'motion' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ) || 'motion' ) + '.weeline.json';
	const url = URL.createObjectURL( new Blob( [ JSON.stringify( file, null, 1 ) ], { type: 'application/json' } ) );
	const a = document.createElement( 'a' );
	a.href = url;
	a.download = name;
	document.body.appendChild( a );
	a.click();
	a.remove();
	window.setTimeout( () => URL.revokeObjectURL( url ), 1000 );
}

// ── import ──────────────────────────────────────────────────────────────────

/**
 * Check a parsed file. Returns the problem in plain words, or '' when it can
 * be used.
 *
 * @param {*} file
 * @return {string}
 */
export function problemOf( file ) {
	if ( ! file || 'object' !== typeof file || 'library' !== file.weeline ) return __( 'This is not a Weeline library file.', 'weeline' );
	if ( FORMAT !== file.format ) return __( 'This file was made by a newer Weeline. Update Weeline to use it.', 'weeline' );
	if ( 'motion' === file.kind ) return file.motion && 'object' === typeof file.motion ? '' : __( 'This file has no motion in it.', 'weeline' );
	if ( 'section' !== file.kind || ! Array.isArray( file.elements ) || ! file.elements.length ) return __( 'This file has nothing to add.', 'weeline' );
	let count = 0;
	let deep = 0;
	const walk = ( list, depth ) => list.forEach( ( el ) => {
		count++;
		deep = Math.max( deep, depth );
		if ( Array.isArray( el?.elements ) ) walk( el.elements, depth + 1 );
	} );
	walk( file.elements, 1 );
	if ( count > MAX_ELEMENTS || deep > MAX_DEPTH ) return __( 'This section is too large to add.', 'weeline' );
	const bad = ( list ) => list.some( ( el ) => ! el || 'object' !== typeof el || ! [ 'container', 'section', 'column', 'widget' ].includes( el.elType ) || ( 'widget' === el.elType && 'string' !== typeof el.widgetType ) || ( el.elements && ( ! Array.isArray( el.elements ) || bad( el.elements ) ) ) );
	return bad( file.elements ) ? __( 'This file has nothing to add.', 'weeline' ) : '';
}

/**
 * The elements a motion file's children go to under `root`: by place when
 * the kind matches there, otherwise the next unused element of that kind.
 *
 * @return {{ spec: Object, missed: number }}
 */
export function matchMotion( root, motion ) {
	// Every element under root, in page order.
	const all = [];
	const collect = ( c ) => kids( c ).forEach( ( k ) => {
		all.push( k );
		collect( k );
	} );
	collect( root );
	const used = new Set();
	let missed = 0;
	const at = ( path ) => {
		let c = root;
		for ( const i of path || [] ) {
			c = kids( c )[ i ];
			if ( ! c ) return null;
		}
		return c === root ? null : c;
	};
	const place = ( list ) => ( list || [] ).map( ( node ) => {
		const ref = node.ref || {};
		let c = at( ref.path );
		if ( ! c || used.has( c.id ) || ( ref.kind && kindOf( c ) !== ref.kind ) ) c = all.find( ( k ) => ! used.has( k.id ) && kindOf( k ) === ref.kind ) || null;
		if ( ! c ) {
			missed++;
			return null;
		}
		used.add( c.id );
		const out = { ...node, element: c.id };
		delete out.ref;
		if ( node.children ) out.children = place( node.children );
		return out;
	} ).filter( Boolean );
	const spec = { ...motion, spec: motion.spec || 1 };
	delete spec.element;
	if ( motion.children ) spec.children = place( motion.children );
	return { spec, missed };
}

/** Give every element of a section new ids and its media their defaults. */
function fresh( el ) {
	const uid = () => window.elementorCommon?.helpers?.getUniqueId?.() || Math.random().toString( 16 ).slice( 2, 9 );
	const type = 'widget' === el.elType ? el.widgetType : el.elType;
	const controls = ( 'widget' === el.elType ? window.elementor?.widgetsCache?.[ type ]?.controls : window.elementor?.config?.elements?.[ type ]?.controls ) || {};
	const settings = { ...( el.settings || {} ) };
	Object.keys( settings ).forEach( ( key ) => {
		if ( settings[ key ] && true === settings[ key ].placeholder ) {
			const d = controls[ key ]?.default;
			settings[ key ] = d && 'object' === typeof d ? JSON.parse( JSON.stringify( d ) ) : { url: '', id: '' };
		}
	} );
	delete settings.__dynamic__;
	return { ...el, id: uid(), settings, elements: ( el.elements || [] ).map( fresh ) };
}

/** The page itself: what holds its top-level elements. */
export const page = () => window.elementor?.documents?.getCurrent?.()?.container || lookup( 'document' );

/**
 * Use a library file at `container`: a motion goes onto it, a section is
 * added after it, or at the end of the page when there is no container. Given
 * a place (add-area.js), a section goes there instead.
 * Returns what happened, in plain words, for the toast, and the ids of the
 * elements a section added.
 *
 * @param {Object|null} container
 * @param {Object}      file
 * @param {import('./add-area.js').Place|null} [place]
 * @return {{ ok: boolean, message: string, added?: string[] }}
 */
export function useFile( container, file, place = null ) {
	const problem = problemOf( file );
	if ( problem ) return { ok: false, message: problem };
	// Pro's fields are registered only while Pro runs.
	const proHere = [ ...fields().values() ].some( ( f ) => f.pro );
	const pro = !! file.requires?.pro && ! proHere;

	if ( 'motion' === file.kind ) {
		if ( ! container ) return { ok: false, message: __( 'Select an element on the page first.', 'weeline' ) };
		const { spec, missed } = matchMotion( container, file.motion );
		const result = write( container.id, spec, { label: sprintf( /* translators: %s: the file's title */ __( 'Import motion: %s', 'weeline' ), file.title || '' ) } );
		if ( ! result.ok ) return { ok: false, message: __( 'This motion could not be used here.', 'weeline' ) };
		const notes = [];
		if ( missed ) notes.push( sprintf( /* translators: %d: how many parts */ __( '%d part found no matching element.', 'weeline' ), missed ) );
		if ( pro ) notes.push( __( 'Some of it needs Weeline Pro.', 'weeline' ) );
		return { ok: true, message: [ __( 'Motion added.', 'weeline' ), ...notes ].join( ' ' ) };
	}

	const parent = place?.parent || ( container?.parent && container.parent !== container ? container.parent : page() );
	if ( ! parent ) return { ok: false, message: __( 'This section could not be added here.', 'weeline' ) };
	const after = container ? kids( parent ).findIndex( ( k ) => k.id === container.id ) : -1;
	const first = place ? place.at : after > -1 ? after + 1 : kids( parent ).length;
	const added = [];
	const done = historyStep( sprintf( /* translators: %s: the file's title */ __( 'Import section: %s', 'weeline' ), file.title || '' ), () => {
		file.elements.forEach( ( el, i ) => {
			const made = window.$e.run( 'document/elements/create', { container: parent, model: fresh( el ), options: { at: first + i, edit: false } } );
			added.push( ...[ made ].flat().map( ( c ) => c?.id ).filter( Boolean ) );
		} );
	} );
	if ( ! done ) return { ok: false, message: __( 'This section could not be added here.', 'weeline' ) };
	place?.done();
	return { ok: true, added, message: [ __( 'Section added.', 'weeline' ), pro ? __( 'Some of its motion needs Weeline Pro.', 'weeline' ) : '' ].filter( Boolean ).join( ' ' ) };
}

/** Ask for a file, then use it at `container`, or a section at `place`. */
export function pickFile( container, place = null ) {
	const input = document.createElement( 'input' );
	input.type = 'file';
	input.accept = '.json,application/json';
	input.addEventListener( 'change', () => {
		const f = input.files?.[ 0 ];
		if ( ! f ) return;
		if ( f.size > MAX_BYTES ) {
			toast( __( 'This file is too large.', 'weeline' ) );
			return;
		}
		f.text().then( ( text ) => {
			let file = null;
			try {
				file = JSON.parse( text );
			} catch ( e ) {}
			toast( useFile( container, file, place ).message );
		} );
	} );
	input.click();
}

/** What the library's cards offer beside Add (library-gallery.js): Weeline Pro's. */
export const cardActions = [];

/**
 * Give every item someone can add one more button.
 *
 * @param {Object}   action
 * @param {string}   action.id
 * @param {string}   action.icon  An icon of the panel's (weeline.panel.registerIcon).
 * @param {string}   action.label What the button does.
 * @param {string}   action.ask   What its text field asks for, such as a name; it starts as the item's title.
 * @param {number}   action.max   The most characters it takes.
 * @param {string}   action.done  The words on the button beside the field.
 * @param {Function} action.run   ( file, text, item ) → a promise of what happened, in words; refused, its message is shown.
 */
function registerCardAction( action ) {
	if ( action?.id && 'function' === typeof action.run && ! cardActions.some( ( a ) => a.id === action.id ) ) cardActions.push( action );
}

/** `weeline.library` (the editor): for the menu, the library's window, Weeline Pro and tests. */
export const libraryApi = {
	registerCardAction,
	motionFile,
	sectionFile,
	download,
	problemOf,
	useFile,
	pick: pickFile,
	exportMotion: ( c ) => download( motionFile( c ) ),
	exportSection: ( c ) => download( sectionFile( c ) ),
};
