/**
 * Copy / Paste / Remove effects: `weeline.clipboard`, for the panel's
 * footer, its right-click group and its shortcuts (menu.js).
 *
 * The clipboard holds a Motion Spec (spec/README.md): Copy reads the
 * element's whole motion as one — all three tabs, global colours included —
 * and Paste writes it, so the target gets exactly the source's motion: a
 * setting the source left at its default goes back to the default on the
 * target too. Settings the target does not have (a Container's own on a
 * widget) are left out. A Spec is validated before it is written, so a
 * clipboard from another version or another site can only write what this
 * one accepts. Weeline Pro's settings travel because Pro claims them in
 * the Spec (`weeline_spec_schema`); a setting nobody claims is not
 * copied, and Paste puts it back to its default like any other.
 *
 * Kept in elementorCommon.storage like Elementor's own clipboard, so it
 * carries across pages and browser tabs of this site.
 *
 * Ported from ns-framework assets/dist/js/motion-panel.js
 * (@62ac893), its clipboard part (a hand-kept classic script there).
 */
import { __ } from '../lib/i18n.js';
import { SECTION, controlsOf, get, isAtomic, writeMany } from './elementor.js';
import { isType as isAtomicType } from './atomic.js';
import { nodeOf } from '../spec/index.js';
import { toSettings } from '../spec/map.js';
import { validate } from '../spec/validate.js';

const CLIPBOARD = 'weelineClipboard';
const TYPE = 'weeline-motion';
const NO_VALUE = [ 'section', 'tabs', 'tab', 'heading', 'raw_html', 'divider', 'deprecated_notice', 'alert', 'notice', 'button' ];

const clone = ( value ) => ( undefined === value ? value : JSON.parse( JSON.stringify( value ) ) );
const storage = () => window.elementorCommon?.storage;

/** The names of a container's Weeline controls that hold a value. */
function motionControls( container ) {
	const controls = container ? controlsOf( container ) : {};
	return Object.keys( controls ).filter( ( name ) => controls[ name ] && SECTION === controls[ name ].section && ! NO_VALUE.includes( controls[ name ].type ) );
}

function clipboard() {
	const data = storage()?.get( CLIPBOARD );
	return data && TYPE === data.type && data.spec && 'object' === typeof data.spec ? data : null;
}

function copyMotion( container ) {
	storage()?.set( CLIPBOARD, { type: TYPE, spec: Object.assign( { spec: 1 }, nodeOf( container ) ) } );

	// After the menu closes: a toast shown while the menu's action runs keeps
	// the menu from hiding, and the next right-click opens a second.
	window.setTimeout( () => {
		window.elementor?.notifications?.showToast?.( { message: __( 'Effects copied', 'weeline' ) } );
	}, 0 );
}

/**
 * The values Paste writes to one target: every Motion control it has — from
 * the Spec, or its default when the Spec has nothing for it — plus its
 * `__dynamic__` and `__globals__` with the Motion keys swapped for the
 * source's: an unlinked global is '' (how Elementor stores "not linked"); no
 * Motion setting takes a dynamic tag, so any on the target is removed.
 */
function pasteValues( target, settings ) {
	const controls = controlsOf( target );
	const want = settings.__globals__ || {};
	const dynamic = clone( get( target, '__dynamic__' ) || {} );
	const globals = clone( get( target, '__globals__' ) || {} );
	const changed = { dynamic: false, globals: false };
	const values = {};

	motionControls( target ).forEach( ( name ) => {
		values[ name ] = clone( Object.prototype.hasOwnProperty.call( settings, name ) ? settings[ name ] : controls[ name ].default );

		if ( dynamic[ name ] ) {
			delete dynamic[ name ];
			changed.dynamic = true;
		}

		if ( want[ name ] && globals[ name ] !== want[ name ] ) {
			globals[ name ] = want[ name ];
			changed.globals = true;
		} else if ( ! want[ name ] && globals[ name ] ) {
			globals[ name ] = '';
			changed.globals = true;
		}
	} );

	if ( changed.dynamic ) values.__dynamic__ = dynamic;
	if ( changed.globals ) values.__globals__ = globals;

	return values;
}

/**
 * Keep a container's dynamic-tag and global-colour models in step with its
 * settings. Elementor builds both once, from `__dynamic__` / `__globals__`,
 * and its own dynamic and globals commands edit the model and write it back
 * over the setting — so a stale model would bring back a tag that a paste,
 * or the undo of one, removed.
 */
function syncLinks( container ) {
	if ( isAtomic( container ) ) return;
	[ 'dynamic', 'globals' ].forEach( ( kind ) => {
		const model = container && container[ kind ];
		if ( ! model || ! model.clear ) return;
		model.clear( { silent: true } );
		model.set( container.settings.get( '__' + kind + '__' ) || {}, { silent: true } );
	} );
}

/**
 * One settings command for every target, so the whole paste is one undo
 * step and undo puts back exactly what was there — dynamic tags and global
 * colours included. (Elementor's own dynamic and globals commands would each
 * log a step of their own.)
 */
function pasteMotion( targets, spec = clipboard()?.spec ) {
	if ( ! spec || ! targets.length ) return;
	const checked = validate( spec );
	if ( ! checked.ok ) return;
	const settings = toSettings( checked.spec );

	const multi = {};
	targets.forEach( ( target ) => {
		multi[ target.id ] = pasteValues( target, settings );
	} );

	writeMany( targets, multi );

	targets.forEach( ( target ) => {
		syncLinks( target.lookup ? target.lookup() : target );
		if ( target.panel ) target.panel.refresh();
	} );
}

/** The commands that read those models: each re-reads the setting first. */
const LINK_COMMANDS = [
	'document/dynamic/settings', 'document/dynamic/enable', 'document/dynamic/disable',
	'document/globals/settings', 'document/globals/enable', 'document/globals/disable', 'document/globals/unlink',
];

/**
 * On `elementor/commands/run/before`, which fires before the command is even
 * built: a dynamic command records its undo state from the model as it
 * starts, so syncing any later (a data hook) records a stale state — and
 * Elementor runs data hooks only while history is recording, so they would
 * also miss every undo and redo. This event fires for those too.
 */
export function hookLinkSync() {
	window.addEventListener( 'elementor/commands/run/before', ( event ) => {
		const detail = event.detail || {};
		const args = detail.args || {};
		if ( ! LINK_COMMANDS.includes( detail.command ) ) return;
		( args.containers || [ args.container ] ).forEach( ( container ) => {
			if ( container ) syncLinks( container.lookup ? container.lookup() : container );
		} );
	} );
}

/**
 * Whether an element type has Weeline, from its control config — the
 * menu is built while the element's view is still being constructed, before
 * its container (and so its settings) can be read.
 */
function typeHasMotion( model ) {
	if ( ! model || ! model.get ) return false;
	if ( isAtomicType( model ) ) return true;
	const type = 'widget' === model.get( 'elType' ) ? model.get( 'widgetType' ) : model.get( 'elType' );
	const cached = window.elementor?.widgetsCache?.[ type ];
	const controls = ( cached && cached.controls ) || {};
	return Object.keys( controls ).some( ( name ) => controls[ name ] && SECTION === controls[ name ].section );
}

/**
 * Every Motion control back to its default, on each target: what "Remove
 * effects" does. A paste of the empty Spec, so it is one undo step like a
 * paste.
 */
function resetMotion( targets ) {
	pasteMotion( targets, { spec: 1 } );
}

/**
 * The element right-clicked — or, when it is part of a multi-selection,
 * every selected element that has Weeline. Not the selection alone: it
 * can hold a different element than the one clicked.
 */
function targetsOf( view ) {
	const clicked = view.getContainer();
	const selection = window.elementor.selection.getElements();
	const inside = selection.some( ( item ) => item.id === clicked.id );
	return ( inside ? selection : [ clicked ] ).filter( ( item ) => motionControls( item ).length > 0 );
}

const withMotion = ( list ) => ( list || [] ).filter( ( item ) => item && motionControls( item ).length > 0 );

/** `weeline.clipboard` */
export const clipboardApi = {
	has: () => !! clipboard(),
	copy( container ) {
		if ( container && ! ( container.isLocked && container.isLocked() ) ) copyMotion( container );
	},
	paste: ( targets ) => pasteMotion( withMotion( targets ) ),
	reset: ( targets ) => resetMotion( withMotion( targets ) ),
	targets: targetsOf,
	typeHasMotion,
};
