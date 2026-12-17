/**
 * `weeline.spec.context( id )`: the element's tree as a writer of Specs
 * needs it to choreograph — each element's kind, name, visible text, image
 * alt text, where it sits and how big it is in the canvas, whether it already
 * has motion, and, for a Timeline, when each child plays (the engine's own
 * map, the one the dock draws). Read-only: it changes nothing.
 *
 * Positions are CSS pixels from the top left of the page in the canvas (its
 * scroll added back), rounded.
 */
import { controlsOf, get, nameOf } from '../editor/elementor.js';
import { fromSettings } from './map.js';
import { elementId } from '../lib/element.js';
import { fields } from './fields.js';

const MAX_NODES = 200;
const MAX_TEXT = 300;

const round = ( n ) => Math.round( n );
const seconds = ( n ) => Math.round( n * 1000 ) / 1000;

/** The canvas iframe's window and document, or nulls. */
function canvas() {
	const frame = document.getElementById( 'elementor-preview-iframe' );
	try {
		return { win: frame?.contentWindow || null, doc: frame?.contentDocument || null };
	} catch ( e ) {
		return { win: null, doc: null };
	}
}

/** The settings the table knows, read from Elementor's model. */
export function settingsOf( container ) {
	if ( ! container?.settings?.get ) return {};
	const controls = controlsOf( container );
	const out = {};
	fields().forEach( ( f ) => {
		// A field that is several settings (Scroll Effects) lists them all.
		( Array.isArray( f.keys ) ? f.keys : [ f.key ] ).forEach( ( key ) => {
			const value = get( container, key );
			if ( controls[ key ] || undefined !== value ) out[ key ] = value;
		} );
	} );
	const globals = get( container, '__globals__' );
	if ( globals && 'object' === typeof globals ) out.__globals__ = globals;
	return out;
}

/** What the engine plays when, for a Timeline host (`_weelineTimelineMap`). */
function timing( el ) {
	const map = el?._weelineTimelineMap;
	if ( ! map || ! Array.isArray( map.rows ) ) return null;
	return {
		content: seconds( Number( map.content ) || 0 ),
		round: seconds( Number( map.round ) || 0 ),
		// A child with only an SVG Draw has `in: null` and its `draw`.
		rows: map.rows.filter( ( r ) => elementId( r?.el ) && ( Array.isArray( r.in ) || Array.isArray( r.draw ) ) ).map( ( r ) => {
			const row = { element: elementId( r.el ), in: Array.isArray( r.in ) ? [ seconds( r.in[ 0 ] ), seconds( r.in[ 1 ] ) ] : null };
			if ( Array.isArray( r.draw ) ) row.draw = [ seconds( r.draw[ 0 ] ), seconds( r.draw[ 1 ] ) ];
			if ( Array.isArray( r.loop ) ) row.loop = [ seconds( r.loop[ 0 ] ), Number.isFinite( r.loop[ 1 ] ) ? seconds( r.loop[ 1 ] ) : null ];
			return row;
		} ),
	};
}

/**
 * @param {string} id An element id.
 * @return {Object|null} { element, canvas: { width, height, page }, tree, truncated }
 */
export function context( id ) {
	const root = window.elementor?.getContainer?.( id );
	if ( ! root ) return null;
	const { win, doc } = canvas();
	const scrollX = win?.scrollX || 0;
	const scrollY = win?.scrollY || 0;
	let count = 0;
	let truncated = false;

	const describe = ( c ) => {
		count++;
		const el = c.view?.el || null;
		const type = c.model?.get?.( 'elType' ) || c.type || '';
		const widget = c.model?.get?.( 'widgetType' ) || '';
		const out = { element: c.id, type };
		if ( widget ) out.widget = widget;
		out.name = nameOf( c );

		const r = el?.getBoundingClientRect?.();
		out.rect = r ? { x: round( r.left + scrollX ), y: round( r.top + scrollY ), width: round( r.width ), height: round( r.height ) } : null;
		out.visible = !! r && r.width > 0 && r.height > 0;

		if ( 'widget' === type && el ) {
			const words = String( el.innerText || el.textContent || '' ).replace( /\s+/g, ' ' ).trim();
			if ( words ) out.text = Array.from( words ).slice( 0, MAX_TEXT ).join( '' );
			const images = [ ...el.querySelectorAll( 'img' ) ].slice( 0, 10 ).map( ( img ) => ( { alt: img.getAttribute( 'alt' ) || '', width: round( img.getBoundingClientRect().width ), height: round( img.getBoundingClientRect().height ) } ) );
			if ( images.length ) out.images = images;
		}

		const motion = fromSettings( settingsOf( c ) );
		out.motion = Object.keys( motion ).length > 0;
		if ( 'timeline' === get( c, 'weeline_type' ) ) {
			const t = timing( el );
			if ( t ) out.timeline = t;
		}

		const kids = Array.from( c.children || [] );
		if ( kids.length ) {
			out.children = [];
			for ( const child of kids ) {
				if ( count >= MAX_NODES ) {
					truncated = true;
					break;
				}
				out.children.push( describe( child ) );
			}
		}
		return out;
	};

	const tree = describe( root );
	return {
		element: root.id,
		canvas: {
			width: round( doc?.documentElement?.clientWidth || 0 ),
			height: round( win?.innerHeight || 0 ),
			page: round( doc?.documentElement?.scrollHeight || 0 ),
		},
		tree,
		truncated,
	};
}
