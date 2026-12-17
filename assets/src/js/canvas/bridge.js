/**
 * The canvas bridge: writes an element's Weeline attributes in the
 * Elementor editor's canvas, from its settings.
 *
 * Weeline writes its attributes onto the element's wrapper from
 * `elementor/frontend/before_render` (Elementor\Module), a PHP hook that
 * fires only when PHP prints the element — on the page and in Preview. The
 * canvas draws the document being edited in JavaScript and builds the
 * wrapper itself, so those attributes never reach it. The bridge rebuilds
 * them from the element's settings model, the way Elementor Pro previews its
 * own Motion Effects, and the scoped re-init that follows plays them
 * (canvas/driver.js).
 *
 * What it writes is what PHP writes (attributes/build.js, from the tables PHP
 * prints into the canvas as `weeline.config.canvas`), with the canvas's
 * two differences:
 *
 *   - "Live Preview in Editor" off: no Entrance, Loop, Hover / Click or
 *     Mouse for that element (Module::previews());
 *   - an entrance plays at once, not when scrolled into view or after a page
 *     intro, so nothing you edit is left hidden below the fold.
 *
 * The Scroll tab's attributes are written too, as on the page, but never run
 * here: Sticky and Scroll Speed are not started by a scoped re-init (their
 * engine types say `scoped: false`) — a pin would hold the very element you
 * are editing.
 *
 * An element the bridge does not know (no container: a template PHP
 * rendered around the document) keeps the attributes PHP gave it.
 *
 * Ported from ns-framework assets/src/js/modules/ (the motion editor bridge)
 * (@62ac893), the free part. Its legacy reader (normalize()), Customize,
 * custom curves, Animation Out, Keyframes, Clips and Cursor are not in it:
 * Weeline Pro adds its attributes through extend().
 */
import { attributes, context } from '../attributes/build.js';
import { displaySettings, isContainer } from '../attributes/settings.js';
import { elementId, motionNode } from '../lib/element.js';

/** What the bridge wrote on an element, so the next pass removes exactly that. */
const WROTE = '_weelineCanvasWrote';

/** A name that can be written (Module::attributes()). */
const NAME = /^[a-z][a-z0-9_.:-]*$/;

const extensions = [];
const mediaHooks = [];
const triggerHooks = [];

const config = () => window.weeline?.config?.canvas || {};

/**
 * The extensions' conflict rules: registered once, in the editor's window
 * (`weeline.conflicts.register`), read here.
 */
export function rules() {
	try {
		return window.top?.weeline?.conflicts?.rules?.() || [];
	} catch ( e ) {
		return [];
	}
}

/**
 * The extensions' effect values functions, the twin of `weeline_effect_values`:
 * registered once, in the editor's window (`weeline.conflicts.effectValues`),
 * so the canvas and the conflicts explainer read the same ones.
 */
export function effectValues() {
	try {
		return window.top?.weeline?.conflicts?.effectValueHooks?.() || [];
	} catch ( e ) {
		return [];
	}
}

/** The container Elementor keeps for a canvas element, or null. */
export function containerOf( el ) {
	const id = elementId( el );
	if ( ! id ) return null;
	try {
		return window.elementor?.getContainer?.( id ) || null;
	} catch ( e ) {
		return null;
	}
}

/**
 * Add attributes of an extension's own — the canvas twin of the
 * `weeline_resolve` filter.
 *
 * `fn( container, settings, attrs, context )` gets the element's Elementor
 * container, its display settings, the attributes so far (a copy) and what
 * Weeline worked out for the element, `{ resolved, media, container }`
 * (a copy; the fourth argument of the PHP filter: the conflict rule, the
 * media query every `media:` key carries, whether it is a Container). It
 * returns the attributes to add or change: name => value, null to remove one,
 * `class` for classes to add. Runs on every element, whatever its settings;
 * the "Live Preview in Editor" switch is `settings.weeline_editor_preview`.
 *
 * @param {Function} fn
 * @return {() => void} Remove it again.
 */
export function extend( fn ) {
	if ( 'function' !== typeof fn ) return () => {};
	extensions.push( fn );
	return () => {
		const at = extensions.indexOf( fn );
		if ( at > -1 ) extensions.splice( at, 1 );
	};
}

/**
 * The canvas twin of the PHP filter `weeline_media_query`: change the
 * query an element's motion runs under, as Weeline Pro's Apply On does on
 * the page. `fn( query, settings )` gets the query so far (from "Turn off on
 * mobile" and earlier functions) and the element's display settings, and
 * returns the query to use ('' = everywhere). Every `media:` key and the
 * "Hidden Until Triggered" gate follow it, as they do on the page.
 *
 * @param {Function} fn
 * @return {() => void} Remove it again.
 */
export function mediaQuery( fn ) {
	if ( 'function' !== typeof fn ) return () => {};
	mediaHooks.push( fn );
	return () => {
		const at = mediaHooks.indexOf( fn );
		if ( at > -1 ) mediaHooks.splice( at, 1 );
	};
}

/**
 * The canvas twin of an extension's Timeline trigger (Weeline Pro's On
 * Scroll…): `fn( trigger, settings )` gets the Timeline's trigger value and
 * its display settings, and returns the `key: value;` fields to write in
 * `data-weeline-timeline` for it ('' for none). While any function answers, the
 * Timeline does not get free's default autoplay, so the editor preview does
 * not play a trigger it cannot show.
 *
 * @api Used by Weeline Pro; keep the signature (a change is announced in the changelog).
 *
 * @param {Function} fn
 * @return {() => void} Remove it again.
 */
export function timelineTrigger( fn ) {
	if ( 'function' !== typeof fn ) return () => {};
	triggerHooks.push( fn );
	return () => {
		const at = triggerHooks.indexOf( fn );
		if ( at > -1 ) triggerHooks.splice( at, 1 );
	};
}

/** The registered Timeline trigger functions, in order (a copy). */
export function timelineTriggers() {
	return triggerHooks.slice();
}

/** The registered media query functions, in order (a copy). */
export function mediaQueries() {
	return mediaHooks.slice();
}

/**
 * The attributes the canvas writes for one element.
 *
 * @param {Object} container An Elementor container.
 * @param {Object} [over]    Settings to use instead of the element's own (a preview).
 * @return {Record<string, string>|null}
 */
export function canvasAttributes( container, over ) {
	const s = displaySettings( container, over );
	const { vocab, mobileQuery } = config();
	if ( ! s || ! vocab ) return null;

	const options = { vocab, container: isContainer( container ), canvas: true, mobileQuery, rules: rules(), effectValues: effectValues(), mediaQueries: mediaQueries(), timelineTriggers: timelineTriggers() };
	const ctx = context( s, options );
	const attrs = attributes( s, { ...options, context: ctx } );

	extensions.forEach( ( fn ) => {
		try {
			const more = fn( container, s, { ...attrs }, JSON.parse( JSON.stringify( ctx ) ) );
			Object.keys( more && 'object' === typeof more ? more : {} ).forEach( ( name ) => {
				const value = more[ name ];
				if ( null === value || undefined === value ) {
					delete attrs[ name ];
				} else if ( 'class' === name && 'string' === typeof value ) {
					attrs.class = ( ( attrs.class || '' ) + ' ' + value ).trim();
				} else if ( NAME.test( name ) && [ 'string', 'number', 'boolean' ].includes( typeof value ) ) {
					attrs[ name ] = String( value );
				}
			} );
		} catch ( error ) {
			// eslint-disable-next-line no-console
			console.error( 'Weeline: a canvas extension failed', error );
		}
	} );

	return attrs;
}

/** Whether a container is a V4 component instance (Elementor's `e-component`). */
const isInstance = ( c ) => 'e-component' === c?.model?.get?.( 'widgetType' );

/** Whether a V4 element has motion of its own (its `weeline` prop holds more than the version). */
function ownMotion( c ) {
	const node = c?.settings?.get?.( 'weeline' )?.value;
	return !! node && 'object' === typeof node && Object.keys( node ).some( ( k ) => 'spec' !== k );
}

/**
 * Where an element's motion is written, and whose settings it is written from.
 *
 * A component instance prints no element of its own: when it has motion, its
 * component's outer element plays that, in place of the component's own
 * (as on the page: Elementor\Atomic\Module::before_render()). So the outer
 * element of an instance with motion is written from the instance, from
 * whichever of the two is started; an instance without motion leaves it to
 * the outer element's own.
 *
 * @param {Element} wrapper The element's wrapper in the canvas.
 * @param {Object}  [over]  Settings over its own (a preview).
 * @return {{ el: Element, from: Object|null, over: Object|undefined }|null} Null: not an element the bridge writes for.
 */
function source( wrapper, over ) {
	const container = containerOf( wrapper );
	if ( ! container ) return null;

	if ( isInstance( container ) ) {
		const root = container.children?.[ 0 ];
		const el = root?.view?.el ? motionNode( root.view.el ) : motionNode( wrapper );
		return over || ownMotion( container ) ? { el, from: container, over } : { el, from: root || null, over: undefined };
	}

	const el = motionNode( wrapper );
	if ( isInstance( container.parent ) && ownMotion( container.parent ) ) {
		return { el, from: container.parent, over: undefined };
	}
	return { el, from: container, over };
}

/**
 * What the canvas would write for an element now, as one string ('' for an
 * element it does not write for): to tell an edit from a repeat.
 *
 * @param {Element} wrapper The element's wrapper in the canvas.
 * @return {string}
 */
export function signature( wrapper ) {
	const src = source( wrapper );
	return src?.from ? JSON.stringify( canvasAttributes( src.from ) || {} ) : '';
}

/**
 * What apply() last wrote for an element, as signature() gives it ('' if it
 * has not written yet) — without working the attributes out again.
 *
 * @param {Element} wrapper The element's wrapper in the canvas.
 * @return {string}
 */
export function written( wrapper ) {
	return source( wrapper )?.el?.[ WROTE ]?.sig ?? '';
}

/** Take off what the bridge wrote last time. */
function clear( el ) {
	const wrote = el[ WROTE ];
	if ( ! wrote ) return;
	wrote.attrs.forEach( ( name ) => el.removeAttribute( name ) );
	wrote.classes.forEach( ( name ) => el.classList.remove( name ) );
	delete el[ WROTE ];
}

/**
 * Write (or clear) an element's attributes, from its settings — before the
 * scoped re-init that plays them.
 *
 * @param {Element} el     The element's wrapper in the canvas.
 * @param {Object}  [over] Settings to use instead of its own (a preview).
 * @return {boolean} Whether the element is one the bridge writes for.
 */
export function apply( wrapper, over ) {
	if ( ! wrapper ) return false;
	// A V4 widget's wrapper draws nothing: its motion goes on the element inside
	// (a component instance's, on its component's outer element: source()).
	const src = source( wrapper, over );
	if ( ! src ) return false;
	if ( ! src.from ) return true;

	const el = src.el;
	clear( el );

	const attrs = canvasAttributes( src.from, src.over );
	if ( ! attrs ) {
		el[ WROTE ] = { attrs: [], classes: [], sig: '{}' };
		return true;
	}

	const wrote = { attrs: [], classes: [], sig: JSON.stringify( attrs ) };

	Object.keys( attrs ).forEach( ( name ) => {
		if ( 'class' === name ) {
			attrs.class.split( /\s+/ ).filter( Boolean ).forEach( ( cls ) => {
				if ( el.classList.contains( cls ) ) return;
				el.classList.add( cls );
				wrote.classes.push( cls );
			} );
		} else {
			el.setAttribute( name, attrs[ name ] );
			wrote.attrs.push( name );
		}
	} );

	el[ WROTE ] = wrote;
	return true;
}
