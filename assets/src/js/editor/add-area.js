/**
 * Weeline in Elementor's "Drag widget here" areas: the one at the end of the
 * page, the ones "+" opens between two sections, and the empty slots of a
 * nested widget (Tabs, Accordion…).
 *
 * - A round button beside Elementor's own opens the motion library, and a
 *   section chosen there goes where that area is.
 * - The area's right-click menu gets a Weeline group: a container to animate,
 *   the library, and a section from a file.
 *
 * Elementor offers no way to add a button to an area, so the canvas is watched
 * for areas as they are drawn. An area without the button still works: the
 * right-click menu and the Motion panel open the same library.
 */
import LOGO from '../../../images/weeline-icon.svg?raw';
import { __, sprintf } from '../lib/i18n.js';
import { historyStep, nameOf } from './elementor.js';
import { kids, libraryApi as library, page } from './library-file.js';
import { openLibrary } from './library-open.js';

const AREA = '.elementor-add-new-section';
const BUTTON = 'weeline-library-button';

/** On the canvas, where the editor's stylesheet does not reach. Its size and shape are Elementor's. */
const STYLE = `
.elementor-editor-active .elementor-add-section-area-button.${ BUTTON },
.elementor-editor-active .elementor-add-section-area-button.${ BUTTON }:hover,
.elementor-editor-active .elementor-add-section-area-button.${ BUTTON }:focus { padding: 0; overflow: hidden; background: #fff; }
.${ BUTTON } svg { display: block; width: 100%; height: 100%; transition: filter .2s; }
.${ BUTTON }:hover svg { filter: brightness(1.12) saturate(1.1); }
.elementor-editor-active .elementor-add-section-area-button.${ BUTTON }:focus-visible { outline: 2px solid #2857f3; outline-offset: 2px; }
`;

let drawn = 0;

/**
 * Where something added from an area goes.
 *
 * @typedef {Object} Place
 * @property {Object}     parent The container it goes into.
 * @property {number}     at     Its place among that container's children.
 * @property {string}     label  The same, in words.
 * @property {() => void} done   Call it once something was added.
 */

/**
 * The place an area stands for, read from the canvas as it is now.
 *
 * @param {Element} node The area, or anything in it.
 * @return {Place|null}
 */
export function placeOf( node ) {
	const slot = node.closest( '.elementor-element[data-id]' );
	const parent = slot ? window.elementor.getContainer( slot.dataset.id ) : page();
	if ( ! parent ) return null;
	const all = kids( parent );
	// The children drawn before the area.
	const at = all.filter( ( c ) => c.view?.el && ( c.view.el.compareDocumentPosition( node ) & 4 ) ).length;
	let label = __( 'Goes at the end of the page', 'weeline' );
	if ( slot ) label = sprintf( /* translators: %s: an element's name */ __( 'Goes in: %s', 'weeline' ), nameOf( parent ) );
	else if ( all[ at ] ) label = sprintf( /* translators: %s: an element's name */ __( 'Goes before: %s', 'weeline' ), nameOf( all[ at ] ) );
	return {
		parent,
		at,
		label,
		// An area opened between two sections has done its job: it closes, as after Elementor's own Paste.
		done: () => node.closest( '.elementor-add-section-inline' )?.querySelector( '.elementor-add-section-close' )?.click(),
	};
}

function addButton( area ) {
	if ( area.querySelector( '.' + BUTTON ) ) return;
	const button = area.ownerDocument.createElement( 'button' );
	button.type = 'button';
	button.className = `elementor-add-section-area-button ${ BUTTON }`;
	button.title = __( 'Weeline Library', 'weeline' );
	button.setAttribute( 'aria-label', button.title );
	// An id of its own for each logo's gradient.
	button.innerHTML = LOGO.replaceAll( 'weeline-icon-grad', `weeline-library-grad-${ ++drawn }` );
	button.firstElementChild.setAttribute( 'aria-hidden', 'true' );
	button.addEventListener( 'click', ( event ) => {
		event.preventDefault();
		// A nested widget's slot opens Elementor's panel on a click.
		event.stopPropagation();
		openLibrary( placeOf( area ) );
	} );
	// After Elementor's buttons, before its "Drag widget here".
	area.insertBefore( button, area.querySelector( '.elementor-add-section-drag-title' ) );
}

/** Give every area on the canvas its button, now and as areas are drawn. */
export function watchAddAreas( doc ) {
	const style = doc.createElement( 'style' );
	style.textContent = STYLE;
	doc.head.appendChild( style );
	doc.querySelectorAll( AREA ).forEach( addButton );
	new MutationObserver( ( changes ) => {
		for ( const { addedNodes } of changes ) {
			for ( const node of addedNodes ) {
				if ( 1 !== node.nodeType ) continue;
				if ( node.matches( AREA ) ) addButton( node );
				else node.querySelectorAll( AREA ).forEach( addButton );
			}
		}
	} ).observe( doc.body, { childList: true, subtree: true } );
}

/**
 * An empty container at `place`, selected.
 *
 * @param {Place|null} place
 * @return {boolean} Whether it was added.
 */
function addContainer( place ) {
	if ( ! place ) return false;
	return historyStep( __( 'Add container', 'weeline' ), () => {
		const container = window.$e.run( 'document/elements/create', { container: place.parent, model: { elType: 'container' }, options: { at: place.at, edit: false } } );
		window.$e.run( 'document/elements/select', { container } );
		place.done();
	} );
}

/**
 * Add Weeline's group to an area's right-click menu.
 *
 * @param {() => void} openPanel Opens the Motion panel on the selected element.
 */
export function startAreaMenu( openPanel ) {
	window.elementor.hooks.addFilter( 'views/add-section/behaviors', ( behaviors, view ) => {
		const groups = behaviors?.contextMenu?.groups;
		if ( ! Array.isArray( groups ) ) return behaviors;
		const place = () => placeOf( view.el );
		const actions = [
			// A motion needs an element: this adds the one it goes on.
			{
				name: 'weeline_add_container',
				title: __( 'Add container with motion', 'weeline' ),
				isVisible: () => !! window.elementorCommon?.config?.experimentalFeatures?.container,
				callback: () => {
					if ( addContainer( place() ) ) openPanel();
				},
			},
			{ name: 'weeline_library', title: __( 'Add from Weeline Library…', 'weeline' ), callback: () => openLibrary( place() ) },
			{ name: 'weeline_import', title: __( 'Import section…', 'weeline' ), callback: () => library.pick( null, place() ) },
		];
		const at = groups.findIndex( ( g ) => 'paste' === g.name );
		groups.splice( at + 1, 0, { name: 'weeline', actions } );
		return behaviors;
	} );
}
