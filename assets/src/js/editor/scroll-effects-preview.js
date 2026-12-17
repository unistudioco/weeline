/**
 * Scroll Effects' "Preview at": a row with no control (`@sfx_preview`) that
 * holds the selected element in the canvas at a point of its scroll range,
 * whatever the canvas's own scroll. It poses through the canvas's
 * `weeline.scrollEffects.preview( el, progress, attr )` (engine/scroll-effects.js),
 * with the attribute worked out from the settings (`weeline.canvas.attributesOf`),
 * so it shows with Live Preview off too.
 *
 * The pose is put back when another element is selected or the panel is
 * closed. Elementor draws an element again on a setting change; the canvas
 * says so (`frontend/element_ready/global`) and the new markup is posed a
 * frame later. Weeline Pro's On Scroll Studio poses the element itself while
 * it is open, so this one stands aside then.
 */
import { __ } from '../lib/i18n.js';
import { get, selected } from './elementor.js';
import { on, registerField, registerRoute } from './registry.js';

export const PREVIEW_ROW = '@sfx_preview';

const isOn = ( c ) => 'yes' === get( c, 'weeline_scroll_fx' );
const studioOpen = () => !! window.weelineProScrollStudio?.isOpen?.();

/** The selected element's canvas window, when the canvas can pose it. */
function canvasOf( c ) {
	const win = c?.view?.el?.ownerDocument?.defaultView;
	return win?.weeline?.scrollEffects?.preview && win.weeline.canvas?.attributesOf ? win : null;
}

/**
 * The `data-weeline-scroll` the canvas would write with Live Preview on,
 * extensions' keys included (Weeline Pro's exact amounts).
 */
function attrOf( win, c ) {
	return win.weeline.canvas.attributesOf( c, { weeline_editor_preview: 'yes' } )[ 'data-weeline-scroll' ] || '';
}

let at = null;
let posedEl = null;
const hooked = new WeakSet();

function release() {
	if ( posedEl ) posedEl.ownerDocument?.defaultView?.weeline?.scrollEffects?.preview( posedEl, null );
	posedEl = null;
}

function stop() {
	at = null;
	release();
}

function run() {
	const c = selected();
	const win = canvasOf( c );
	if ( null === at || ! win || ! isOn( c ) || studioOpen() ) return;
	follow( win );
	if ( posedEl && posedEl !== c.view.el ) release();
	posedEl = c.view.el;
	win.weeline.scrollEffects.preview( posedEl, at / 100, attrOf( win, c ) );
}

/** Pose again when Elementor has drawn the selected element again. */
function follow( win ) {
	const hooks = win.elementorFrontend?.hooks;
	if ( hooked.has( win ) || ! hooks?.addAction ) return;
	hooked.add( win );
	hooks.addAction( 'frontend/element_ready/global', ( $scope ) => {
		const el = $scope?.[ 0 ] || $scope;
		if ( ! el?.nodeType || null === at ) return;
		window.requestAnimationFrame( () => {
			if ( el === selected()?.view?.el ) run();
		} );
	} );
}

export function registerScrollEffectsPreview() {
	registerField( ( name ) => PREVIEW_ROW === name, {
		row: ( c ) => ( isOn( c ) && canvasOf( c ) ? {
			type: 'number',
			label: __( 'Preview at', 'weeline' ),
			block: true,
			unit: '%',
			min: 0,
			max: 100,
			step: 1,
			track: true,
			slider: false,
			number: null === at ? 0 : at,
			value: null === at ? 0 : at,
		} : null ),
	} );
	const set = ( c, name, value ) => {
		const n = Number( value );
		at = Number.isFinite( n ) ? Math.max( 0, Math.min( 100, n ) ) : 0;
		run();
	};
	registerRoute( PREVIEW_ROW, { set, setNumber: set } );
	on( 'select', stop );
	on( 'close', stop );
	on( 'change', run );
}
