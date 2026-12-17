/**
 * Weeline — the canvas entry: motion in the Elementor editor's canvas
 * (the preview iframe) while you edit. Loaded there only, after the frontend
 * (Elementor\EditorAssets, handle `weeline-canvas`).
 *
 * Adds `weeline.canvas` to the canvas's `window.weeline` (the
 * frontend's; the editor's window has its own, see api.js):
 *
 *   weeline.config.canvas        what PHP prints for it: `vocab`
 *                                   (Vocabulary::export()) and `mobileQuery`
 *                                   (what "Turn off on mobile" runs under)
 *   weeline.canvas.extend( fn )  attributes of an extension's own, the
 *                                   canvas twin of `weeline_resolve`:
 *                                   fn( container, settings, attrs, context )
 *                                   returns name => value to add (null
 *                                   removes); context is { resolved, media,
 *                                   container } (canvas/bridge.js)
 *   weeline.canvas.mediaQuery( fn ) the canvas twin of `weeline_media_query`:
 *                                   fn( query, settings ) returns the query an
 *                                   element's motion runs under; returns a
 *                                   function that removes it
 *   weeline.canvas.timelineTrigger( fn ) the canvas twin of an extension's Timeline
 *                                   trigger: fn( trigger, settings ) returns the
 *                                   `key: value;` fields for data-weeline-timeline ('' for
 *                                   none; any answer stops the default autoplay);
 *                                   returns a function that removes it
 *   weeline.canvas.attributes( settings, { container } )
 *                                   what PHP writes on the page for these
 *                                   display settings (attributes/build.js)
 *   weeline.canvas.attributesOf( container, over? )
 *                                   what the canvas writes on an element, the
 *                                   extensions' attributes included; `over`:
 *                                   settings to read in place of its own
 *   weeline.canvas.settings( container )
 *                                   an element's display settings, as PHP
 *                                   reads them at render (attributes/settings.js)
 *   weeline.canvas.preview( el, settings ) → restore()
 *                                   play an element with settings it does not
 *                                   have yet; restore() puts its own back
 *   weeline.canvas.apply( el )   write an element's attributes now
 *   weeline.canvas.flush()       re-init what waits out the debounce, now
 *   weeline.canvas.rebuild( el ) an edit shown now, its Timeline rebuilt
 *   weeline.canvas.replay( el )  play an element's motion again from the start
 *
 * The conflict rules (`weeline.conflicts.register`) and the effect values
 * functions (`weeline.conflicts.effectValues`, the twin of
 * `weeline_effect_values`) are registered once, in the editor's window; the
 * canvas reads them from there (canvas/bridge.js), so the canvas and the
 * conflicts explainer agree.
 *
 * From the editor's window: document.getElementById( 'elementor-preview-iframe' )
 * .contentWindow.weeline.canvas.
 */
import { attributes } from './attributes/build.js';
import { displaySettings } from './attributes/settings.js';
import { apply, canvasAttributes, effectValues, extend, mediaQuery, mediaQueries, rules, timelineTrigger, timelineTriggers } from './canvas/bridge.js';
import { flush, preview, rebuildNow, reinit, startDriver } from './canvas/driver.js';

const weeline = window.weeline || ( window.weeline = {} );

weeline.canvas = Object.assign( weeline.canvas || {}, {
	extend,
	mediaQuery,
	timelineTrigger,
	attributes: ( settings, { container = false } = {} ) => {
		const { vocab, mobileQuery } = weeline.config?.canvas || {};
		return attributes( settings, { vocab, container, mobileQuery, rules: rules(), effectValues: effectValues(), mediaQueries: mediaQueries(), timelineTriggers: timelineTriggers() } );
	},
	settings: ( container ) => displaySettings( container ),
	attributesOf: ( container, over ) => canvasAttributes( container, over ) || {},
	preview,
	apply,
	flush,
	rebuild: rebuildNow,
	replay: ( el ) => reinit( el ),
} );

startDriver();
