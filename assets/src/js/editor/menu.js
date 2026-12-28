/**
 * Where the Motion panel opens from: Elementor's right-click menu (a
 * Weeline group after Elementor's clipboard group) and the keyboard.
 *
 * Elementor's menu has no submenus and is long already, so the group is two
 * rows: the element's effects, and "More motion actions…", which opens the
 * rest (copy, paste, remove, export, import) as a menu of Weeline's own.
 *
 * ⌥M opens and closes the panel; ⌥⇧C, ⌥⇧V and ⌥⇧⌫ copy, paste and remove
 * the selected elements' effects. From the editor or the canvas, never while
 * typing. (⌥, not ⌘⌥: ⌘⌥C opens Chrome's inspector.)
 *
 * Ported from ns-framework assets/src/js/motion-editor/index.js
 * (@62ac893): watchCanvasPointer(), onKey(), openFor(), contextMenu().
 */
import { __ } from '../lib/i18n.js';
import { nameOf, selectedAll } from './elementor.js';
import { effectsOf, hasMotionSet } from './effects.js';
import { clipboardApi as clip } from './copy-paste.js';
import { libraryApi as library } from './library-file.js';
import { startAreaMenu, watchAddAreas } from './add-area.js';
import { menuAt } from './dock/menu.js';
import { viewOf } from './registry.js';
import { elementTypes } from './atomic.js';

let lastPointer = null;

/**
 * @typedef {Object} PanelHandle
 * @property {() => boolean}     isOpen
 * @property {( at?: Object, effect?: string ) => void} open
 * @property {() => void}        close
 * @property {() => Object|null} data   The panel's component.
 * @property {() => HTMLElement|null} root
 */

/** @type {PanelHandle|null} */
let panel = null;

/** The V4 panel button's link (Elementor\Atomic\Module::PANEL_LINK). */
const PANEL_LINK = 'weeline-motion';

const typing = ( t ) => t && ( t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test( t.tagName ) );

/**
 * Keys. A view registered with the panel hears the keys pressed inside the
 * panel first (Delete and the arrows in an editor of its own), caught here,
 * on the window and before anything else hears it, because Elementor's own
 * Delete would remove the whole element.
 */
function onKey( event ) {
	if ( event.target?.closest?.( '.weeline-library' ) ) return;
	const root = panel?.root();
	const d = panel?.data();
	if ( ! event.altKey && root && d && root.contains( event.target ) && ! typing( event.target ) ) {
		const view = viewOf( d.view );
		if ( view?.keys && true === view.keys.call( d, event ) ) {
			event.stopPropagation();
			return;
		}
	}
	if ( ! event.altKey || event.metaKey || event.ctrlKey || typing( event.target ) ) return;
	const list = window.elementor?.selection?.getElements?.() || [];

	if ( ! event.shiftKey && 'KeyM' === event.code ) {
		event.preventDefault();
		if ( panel?.isOpen() ) panel.close();
		else panel?.open();
		return;
	}
	if ( ! event.shiftKey || ! list.length ) return;
	if ( 'KeyC' === event.code ) {
		event.preventDefault();
		clip.copy( list[ 0 ] );
	} else if ( 'KeyV' === event.code && clip.has() ) {
		event.preventDefault();
		clip.paste( list );
	} else if ( 'Backspace' === event.code || 'Delete' === event.code ) {
		event.preventDefault();
		clip.reset( list );
	}
}

/** Remember where the canvas was right-clicked, in this window's coordinates; hear keys there too. */
function watchCanvasPointer() {
	const iframe = document.getElementById( 'elementor-preview-iframe' );
	const doc = iframe?.contentDocument;
	// Still being read: `preview:loaded` comes later and calls this again. An
	// element this window sees before the canvas's own scripts do is not an
	// `instanceof` anything for them (Chrome), so watching has to wait.
	if ( ! doc || 'loading' === doc.readyState || doc.__weelinePanel ) return;
	doc.__weelinePanel = true;
	doc.addEventListener( 'contextmenu', ( event ) => {
		const r = iframe.getBoundingClientRect();
		lastPointer = { x: r.left + event.clientX, y: r.top + event.clientY };
	}, true );
	doc.addEventListener( 'keydown', onKey, true );
	watchAddAreas( doc );
	// A Timeline was (re)built: the Sequence section reads its new map.
	doc.addEventListener( 'weeline:timeline-built', () => {
		const d = panel?.data();
		if ( d ) d.rev++;
	} );
}

/**
 * Select the element right-clicked, which Elementor does not do: the panel and
 * the library work on what Elementor's own panel shows, never a second idea of
 * "the element".
 */
function select( container ) {
	// One of several selected: the panel edits them all, so the selection stays.
	if ( container && ! selectedAll().some( ( c ) => c.id === container.id ) ) {
		try {
			window.$e.run( 'document/elements/select', { container } );
		} catch ( e ) {}
	}
}

/** Open the panel on the element right-clicked. */
function openFor( view ) {
	select( view?.getContainer?.() );
	panel?.open( lastPointer || undefined );
}

/** Everything else for the element right-clicked, opened at (x, y). */
function openMore( view, x, y ) {
	const container = view.getContainer();
	const targets = clip.targets( view );
	const has = hasMotionSet( container );
	const items = [
		{ icon: 'copy', label: __( 'Copy effects', 'weeline' ), keys: '⌥⇧C', disabled: ! has, action: () => clip.copy( container ) },
		{ icon: 'paste', label: __( 'Paste effects', 'weeline' ), keys: '⌥⇧V', disabled: ! clip.has() || ! targets.length, action: () => clip.paste( targets ) },
		{ icon: 'trash', label: __( 'Remove effects', 'weeline' ), keys: '⌥⇧⌫', disabled: ! targets.some( ( c ) => hasMotionSet( c ) ), action: () => clip.reset( targets ) },
		'sep',
		// Library files (Q-051): a motion or a section to a file, and back.
		{ icon: 'export', label: __( 'Export motion', 'weeline' ), disabled: ! has, action: () => library.exportMotion( container ) },
	];
	if ( 'widget' !== container.model?.get?.( 'elType' ) ) items.push( { icon: 'export', label: __( 'Export section', 'weeline' ), action: () => library.exportSection( container ) } );
	items.push( { icon: 'import', label: __( 'Import motion or section…', 'weeline' ), action: () => library.pick( container ) } );
	menuAt( x, y, nameOf( container ), items );
}

/** The Weeline group: after Elementor's clipboard group. */
function contextMenu( groups, view ) {
	const model = view && ( view.model || ( view.options && view.options.model ) );
	if ( ! clip.typeHasMotion( model ) ) return groups;

	const actions = [
		{
			name: 'weeline_add',
			// Read each time the menu opens (Elementor calls a title function then).
			title: () => ( effectsOf( view.getContainer() ).length ? __( 'Edit motion effect', 'weeline' ) : __( 'Add motion effect', 'weeline' ) ),
			shortcut: '⌥M',
			callback: () => openFor( view ),
		},
		{
			name: 'weeline_more',
			title: __( 'More motion actions…', 'weeline' ),
			callback: () => {
				// In the row's place: Elementor's menu closes as this returns.
				const row = [ ...document.querySelectorAll( '.elementor-context-menu-list__item-weeline_more' ) ].find( ( n ) => n.offsetParent )?.getBoundingClientRect();
				openMore( view, row?.left ?? lastPointer?.x ?? 0, row?.top ?? lastPointer?.y ?? 0 );
			},
		},
	];
	const at = groups.findIndex( ( g ) => 'clipboard' === g.name );
	groups.splice( at > -1 ? at + 1 : groups.length, 0, { name: 'weeline', actions } );
	return groups;
}

/**
 * Hook the menu and the keys.
 *
 * @param {PanelHandle} handle
 */
export function startMenu( handle ) {
	panel = handle;
	window.elementor.hooks.addFilter( 'elements/widget/contextMenuGroups', contextMenu );
	window.elementor.hooks.addFilter( 'elements/container/contextMenuGroups', contextMenu );
	startAreaMenu( () => panel?.open( lastPointer || undefined ) );
	// V4 elements that hold others (Div Block, Flexbox…) have a hook of their
	// own type; V4 widgets are `widget`s.
	elementTypes().forEach( ( type ) => window.elementor.hooks.addFilter( `elements/${ type }/contextMenuGroups`, contextMenu ) );
	window.addEventListener( 'keydown', onKey, true );
	// A V4 element's "Edit motion" button (Elementor\Atomic\Module::panel_section()):
	// Elementor's notice draws it as a link to a new tab; it opens the panel instead.
	document.addEventListener( 'click', ( event ) => {
		const link = event.target?.closest?.( `a[href="#${ PANEL_LINK }"]` );
		if ( ! link ) return;
		event.preventDefault();
		event.stopPropagation();
		panel?.open();
	}, true );
	window.elementor.on( 'preview:loaded', watchCanvasPointer );
	watchCanvasPointer();
}
