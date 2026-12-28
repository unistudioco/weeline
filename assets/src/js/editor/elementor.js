/**
 * The Motion panel's way into Elementor: the element, its settings and its
 * controls. The panel keeps no copy of any setting. It reads the element's
 * own settings model and writes through Elementor's settings command, so
 * every change is one undo step and the Weeline tabs in Elementor's panel
 * show the same values (one source of truth).
 *
 * Every Elementor call the panel makes is here, so a change in Elementor's
 * internals is fixed in one file. `weeline.editor` publishes the part
 * other code may use (editor.js).
 *
 * A V4 (atomic) element keeps its motion in one prop; editor/atomic.js shows
 * it here as the classic settings and controls it stands for, and turns a
 * write of settings back into that prop. Nothing past this file needs to
 * know which kind of element it has.
 *
 * Ported from ns-framework assets/src/js/motion-editor/elementor.js
 * (@62ac893). The media and icon pickers (cursor rows) are Weeline Pro's.
 */
import * as atomic from './atomic.js';

/** The Weeline section in the Advanced tab (Elementor\Module). */
export const SECTION = 'weeline_section_motion';

export function selected() {
	return selectedAll()[ 0 ] || null;
}

/** Every selected element (Ctrl / Cmd or Shift click), in the order they were picked. */
export function selectedAll() {
	try {
		return ( window.elementor?.selection?.getElements?.() || [] ).filter( Boolean );
	} catch ( e ) {
		return [];
	}
}

/** An element's name as the editor shows it: its own title, else its kind. */
export function nameOf( container ) {
	if ( ! container ) return '';
	const title = container.settings?.get?.( '_title' );
	if ( title ) return String( title );
	const type = container.model?.get?.( 'widgetType' );
	const widget = type && window.elementor?.widgetsCache?.[ type ];
	return String( ( widget && widget.title ) || container.label || type || '' );
}

// The settings that hold a widget's own words: a heading's title, a button's
// text, a text editor's content, an image box's or icon box's title.
const TEXT_SETTINGS = [ 'title', 'text', 'editor', 'title_text', 'heading', 'caption' ];

/**
 * An element's name for a list of rows (the dock): its own title, else the
 * words it shows (as the Navigator does: "Dock A", not "Heading"), else its
 * kind. Words are tags-free, one line, at most 40 characters.
 *
 * @return {{ name: string, kind: string }} kind: the widget's kind when the words stand in for it.
 */
export function rowNameOf( container ) {
	const name = nameOf( container );
	if ( ! container || container.settings?.get?.( '_title' ) ) return { name, kind: '' };
	for ( const key of TEXT_SETTINGS ) {
		let value = get( container, key );
		if ( value && 'object' === typeof value ) value = value.value;
		if ( 'string' !== typeof value || ! value ) continue;
		const doc = new DOMParser().parseFromString( value, 'text/html' );
		const words = ( doc.body.textContent || '' ).replace( /\s+/g, ' ' ).trim();
		if ( words ) return { name: words.length > 40 ? words.slice( 0, 39 ).trimEnd() + '…' : words, kind: name };
	}
	return { name, kind: '' };
}

/** The element's control definitions (Elementor's own, labels and all). */
export function controlsOf( container ) {
	if ( atomic.is( container ) ) return atomic.controls( container );
	return ( container && container.settings && container.settings.controls ) || {};
}

/** Whether the element has Weeline at all. */
export function hasMotion( container ) {
	const controls = controlsOf( container );
	return !! controls.weeline_type || Object.keys( controls ).some( ( n ) => SECTION === controls[ n ]?.section );
}

export function get( container, name ) {
	try {
		if ( atomic.is( container ) ) return atomic.settings( container )[ name ];
		return container.settings.get( name );
	} catch ( e ) {
		return undefined;
	}
}

/**
 * Write settings: one command, one undo step. `external` makes Elementor's
 * panel redraw the controls it shows.
 *
 * @param {Object}              container
 * @param {Record<string, any>} values
 */
export function write( container, values ) {
	if ( ! container || ! values || ! Object.keys( values ).length ) return;
	if ( gathered ) {
		gather( container, values );
		return;
	}
	window.$e.run( 'document/elements/settings', {
		container,
		settings: stored( container, values ),
		options: { external: true },
	} );
}

// While together() runs: the writes so far, one entry per element.
let gathered = null;

function gather( container, values ) {
	const { of, lead, list } = gathered;
	// Meant for the one the panel shows: for every element of the group that has the control.
	const all = lead && container.id === lead.id ? list : [ container ];
	const own = controlsOf( container );
	all.forEach( ( c ) => {
		const has = controlsOf( c );
		const mine = {};
		Object.keys( values ).forEach( ( name ) => {
			if ( c.id === container.id || has[ name ] || ! own[ name ] ) mine[ name ] = c.id === container.id ? values[ name ] : copyOf( values[ name ] );
		} );
		const at = of.get( c.id ) || { c, values: {} };
		Object.assign( at.values, mine );
		of.set( c.id, at );
	} );
}

const copyOf = ( value ) => ( value && 'object' === typeof value ? JSON.parse( JSON.stringify( value ) ) : value );

/**
 * Run `fn` and make every write() in it one command, so one undo step for all
 * the elements it wrote to.
 *
 * @param {Function} fn     The writes.
 * @param {Object}   [lead] With `list`: what is written to this element goes to all of them.
 * @param {Object[]} [list]
 * @return {*} What `fn` returns.
 */
export function together( fn, lead = null, list = [] ) {
	if ( gathered ) return fn();
	gathered = { of: new Map(), lead, list };
	let entries = [];
	try {
		return fn();
	} finally {
		entries = [ ...gathered.of.values() ].filter( ( e ) => Object.keys( e.values ).length );
		gathered = null;
		if ( 1 === entries.length ) write( entries[ 0 ].c, entries[ 0 ].values );
		else if ( entries.length ) writeMany( entries.map( ( e ) => e.c ), Object.fromEntries( entries.map( ( e ) => [ e.c.id, e.values ] ) ) );
	}
}

/**
 * What is stored for classic settings: themselves on a classic element, the
 * `weeline` prop that holds them on a V4 element.
 *
 * @param {Object}              container
 * @param {Record<string, any>} values
 * @return {Record<string, any>}
 */
export function stored( container, values ) {
	return atomic.is( container ) ? { [ atomic.PROP ]: atomic.prop( container, values ) } : values;
}

/** Whether the element is a V4 (atomic) element with Weeline's prop. */
export const isAtomic = ( container ) => atomic.is( container );

/**
 * Whether the element holds others the way a Container does — a Container,
 * or a V4 element such as a Div Block or a Flexbox. PHP's twin is the
 * `$container` it passes on (Elementor\Module, Elementor\Atomic\Module).
 */
export const isContainer = ( container ) => 'container' === container?.model?.get?.( 'elType' ) || atomic.isContainer( container );

/**
 * Write settings on several elements in one command: one undo step for all
 * of them (`isMultiSettings`, the clipboard's paste).
 *
 * @param {Object[]}                            containers
 * @param {Record<string, Record<string, any>>} settings Element id => values.
 */
export function writeMany( containers, settings ) {
	if ( ! containers || ! containers.length ) return;
	const values = {};
	containers.forEach( ( c ) => {
		if ( settings[ c.id ] ) values[ c.id ] = stored( c, settings[ c.id ] );
	} );
	window.$e.run( 'document/elements/settings', {
		containers,
		settings: values,
		isMultiSettings: true,
		options: { external: true },
	} );
}

/**
 * Several writes as ONE undo step, under a history title of its own ("AI:
 * Hero timeline"): Elementor's `document/history/start-log` opens an item
 * with the title, the settings commands inside it join it as sub-items, and
 * `end-log` closes it.
 *
 * Elementor closes a settings command's history step lazily, and a command
 * that follows joins the step that is still open. So the waiting ones are
 * logged before the step opens (an edit just before keeps its own step) and
 * again before it closes (this step's writes land in it). With history off
 * (start-log returns nothing) the writes simply run.
 *
 * @param {string}     title The history item's title.
 * @param {() => void} fn    The writes.
 * @return {boolean} Whether the writes ran to the end.
 */
export function historyStep( title, fn ) {
	let log = null;
	endTransaction();
	try {
		log = window.$e.internal( 'document/history/start-log', { type: 'change', title: String( title || '' ) } );
	} catch ( e ) {}

	try {
		fn();
		endTransaction();
		if ( null !== log && undefined !== log ) window.$e.internal( 'document/history/end-log', { id: log } );
		return true;
	} catch ( e ) {
		if ( null !== log && undefined !== log ) {
			try {
				window.$e.internal( 'document/history/delete-log', { id: log } );
			} catch ( x ) {}
		}
		return false;
	}
}

/** Log the settings writes still waiting as transactions (see historyStep()). */
function endTransaction() {
	try {
		window.$e.internal( 'document/history/end-transaction' );
	} catch ( e ) {}
}

/**
 * Elementor's control condition: every key must hold. `name!` negates; a list
 * matches any of its values; a value that is itself a list (a multiple
 * select) matches when they share one.
 *
 * @param {Record<string, any>|undefined} condition
 * @param {( name: string ) => any}       read
 */
export function conditionOk( condition, read ) {
	if ( ! condition ) return true;
	return Object.keys( condition ).every( ( key ) => {
		const negate = key.endsWith( '!' );
		const name = negate ? key.slice( 0, -1 ) : key;
		const want = condition[ key ];
		const have = read( name );
		const wants = Array.isArray( want ) ? want : [ want ];
		const haves = Array.isArray( have ) ? have : [ have ];
		const match = Array.isArray( have ) && ! Array.isArray( want )
			? ( '' === want ? 0 === have.length : have.includes( want ) )
			: wants.some( ( w ) => haves.some( ( h ) => String( h ?? '' ) === String( w ?? '' ) ) );
		return negate ? ! match : match;
	} );
}

/** Whether a control shows for the element now. */
export function visible( container, name ) {
	const control = controlsOf( container )[ name ];
	if ( ! control ) return false;
	return conditionOk( control.condition, ( n ) => get( container, n ) );
}

/**
 * A select's options as [ value, label ] pairs, its option groups flattened
 * (the effect library comes in groups).
 */
export function optionsOf( control ) {
	if ( ! control ) return [];
	const out = [];
	const seen = new Set();
	// A control can carry the same options twice — flat in `options` and
	// grouped in `groups` (the Preset list): each value once.
	const add = ( options ) => {
		Object.keys( options || {} ).forEach( ( value ) => {
			if ( seen.has( value ) ) return;
			seen.add( value );
			const o = options[ value ];
			out.push( [ value, String( 'object' === typeof o && o ? ( o.title || o.label || value ) : o ) ] );
		} );
	};
	// Elementor's groups mix plain options ('none' => 'No entrance') with
	// option groups ({ label, options }), in a list or keyed.
	if ( control.groups && 'object' === typeof control.groups ) {
		const entries = Array.isArray( control.groups ) ? control.groups.map( ( g, i ) => [ String( i ), g ] ) : Object.entries( control.groups );
		entries.forEach( ( [ key, group ] ) => {
			if ( group && 'object' === typeof group && group.options ) add( group.options );
			else if ( 'string' === typeof group && ! seen.has( key ) ) {
				seen.add( key );
				out.push( [ key, group ] );
			}
		} );
	}
	add( control.options );
	return out;
}

/**
 * A control's choices on an element, as [ value, label ] pairs — optionsOf()
 * for `weeline.editor`, which names the control the way get() and write()
 * do. An unknown control has none.
 *
 * @param {Object} container An Elementor container.
 * @param {string} name      The control's name.
 * @return {Array<[string, string]>}
 */
export function controlOptions( container, name ) {
	return optionsOf( controlsOf( container )[ name ] );
}

/** The label a select or choose shows for a value. */
export function optionLabel( container, name, value ) {
	const found = controlOptions( container, name ).find( ( [ v ] ) => String( v ) === String( value ) );
	return found ? found[ 1 ] : '';
}

/** The element's Timeline, when it is one or sits in one. */
export function timelineOf( container ) {
	let c = container;
	while ( c ) {
		if ( 'timeline' === get( c, 'weeline_type' ) ) return c;
		c = c.parent && c.parent !== c ? c.parent : null;
		if ( c && 'document' === c.type ) return null;
	}
	return null;
}

/** The Timeline dock's API, once the dock is there (Q-021). */
export function dock() {
	return window.weeline?.dock || null;
}

/**
 * Play the element's motion again. In a Timeline the Timeline plays it: the
 * dock, when it is showing, plays from where this element starts (it holds
 * the Timeline still otherwise, so a re-render would show nothing). Anything
 * else is re-rendered, as after any edit, and the canvas plays it from the
 * start.
 */
export function replay( container ) {
	try {
		if ( timelineOf( container ) && dock()?.playFrom?.( container.id ) ) return;
		// A V4 element re-renders in place, and the canvas starts it again only
		// when something changed (canvas/driver.js): ask the canvas to play it.
		const el = container.view?.el;
		const canvas = el?.ownerDocument?.defaultView?.weeline?.canvas;
		if ( atomic.is( container ) && canvas?.replay ) {
			canvas.replay( el );
			return;
		}
		if ( container.render ) container.render();
		else container.view?.render?.();
	} catch ( e ) {}
}

/**
 * Show a control in Elementor's own panel: the element's editor, its
 * Advanced tab, the Weeline section, the inner tab the control sits in.
 * For what the Motion panel does not edit itself.
 *
 * @param {Object}   container
 * @param {string}   name
 * @param {Function} [unfold] Unfolds the section's controls first (summary.js).
 */
export function reveal( container, name, unfold ) {
	if ( atomic.is( container ) ) return;
	try {
		unfold?.();
		window.$e.run( 'panel/editor/open', { model: container.model, view: container.view } );
		const page = window.elementor.getPanelView().getCurrentPageView();
		page.activateTab?.( 'advanced' );
		page.activateSection?.( SECTION );
		page.render?.();
		const controls = controlsOf( container );
		const tab = controls[ name ]?.inner_tab;
		window.setTimeout( () => {
			const panel = document.getElementById( 'elementor-panel' );
			if ( tab ) panel?.querySelector( `.elementor-control-${ tab } .elementor-panel-tab-heading, .elementor-control-${ tab }` )?.click();
			const row = panel?.querySelector( `.elementor-control-${ name }` );
			row?.scrollIntoView( { block: 'center' } );
			row?.classList.add( 'elementor-control-weeline-flash' );
			window.setTimeout( () => row?.classList.remove( 'elementor-control-weeline-flash' ), 1200 );
		}, 60 );
	} catch ( e ) {}
}
