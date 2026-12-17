/**
 * An element's settings as PHP reads them at render: Elementor's
 * get_settings_for_display(), from the editor's settings model.
 *
 * The model holds every control's value, defaults included, like the PHP
 * side. What PHP adds is the conditions: a control whose condition is not met
 * reads as null (Controls_Stack::get_active_settings()), so a Loop's anchor
 * point left set while the loop is Float writes nothing. Elementor's own
 * JavaScript twin of that check decides it here
 * (elementor.helpers.isActiveControl()).
 */

/**
 * @param {Object} container An Elementor container (elementor.getContainer()).
 * @param {Object} [over]    Values to read instead of the model's (a preview of settings not written).
 * @return {Object|null} Setting name => value; null when the element has no settings.
 */
export function displaySettings( container, over ) {
	const model = atomicView( container ) || container?.settings;
	if ( ! model?.attributes ) return null;
	const values = over && 'object' === typeof over ? { ...model.attributes, ...over } : model.attributes;

	const controls = model.controls || {};
	const active = window.elementor?.helpers?.isActiveControl;
	const out = {};

	Object.keys( values ).forEach( ( key ) => {
		const control = controls[ key ];
		let on = true;
		if ( control && active ) {
			try {
				on = !! active.call( window.elementor.helpers, control, values, controls );
			} catch ( e ) {
				on = true;
			}
		}
		out[ key ] = on ? values[ key ] : null;
	} );

	return out;
}

/**
 * The editor's `weeline.atomic` (editor/atomic.js), from the canvas too: a
 * V4 element's settings are one prop, which it reads as classic settings.
 */
function atomic() {
	try {
		return window.top?.weeline?.atomic || window.weeline?.atomic || null;
	} catch ( e ) {
		return window.weeline?.atomic || null;
	}
}

/** A V4 element's settings model as classic settings and controls, or null. */
function atomicView( container ) {
	try {
		return atomic()?.view?.( container ) || null;
	} catch ( e ) {
		return null;
	}
}

/**
 * Whether a container is an Elementor Container (the conflict rule's
 * `$container`) — or a V4 element that holds others, which PHP treats as one
 * (Elementor\Atomic\Module::attributes_for()).
 */
export const isContainer = ( container ) => 'container' === container?.model?.get?.( 'elType' ) || !! atomic()?.isContainer?.( container );
