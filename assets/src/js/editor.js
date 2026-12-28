/**
 * Weeline — the editor entry: the Motion panel, in the Elementor editor's
 * window only (Elementor\EditorAssets). Not in the canvas, not on the site.
 *
 * Sets up `window.weeline` in the editor's window (the frontend's lives in
 * the canvas — two windows, two objects; see api.js):
 *
 *   weeline.config     the editor config from PHP (weeline_editor_config)
 *   weeline.panel      the Motion panel's extension points (editor/registry.js)
 *   weeline.editor     the panel's way into Elementor: selected, selectedAll
 *                         (every selected element), get, write, together( fn )
 *                         (the writes in it are one undo step), writeMany, controlsOf, visible, timelineOf, replay,
 *                         optionsOf( container, name ) (a select's choices as
 *                         [ value, label ] pairs, its groups flattened) and
 *                         optionLabel( container, name, value ) ('' for none),
 *                         isContainer( container ) (a Container, or a V4
 *                         element that holds others: Div Block, Flexbox…)
 *   weeline.clipboard  copy / paste / remove effects: has, copy, paste,
 *                         reset, targets, typeHasMotion
 *   weeline.conflicts  the conflicts explainer's extension points:
 *                         register, effectValues, warn, inUse, label, rules,
 *                         effectValueHooks, explain
 *                         (editor/conflicts.js)
 *   weeline.dock       the Timeline dock: open, close, refresh, play and
 *                         seek, and its extension points registerPart,
 *                         registerMode, registerTool, registerMenu
 *                         (editor/dock/)
 *   weeline.spec       the Motion Spec: read, write, validate, describe,
 *                         context, toSettings, fromSettings, register,
 *                         registerType (spec/, documented in spec/README.md)
 *   weeline.atomic     internal: V4 elements as classic settings, for the
 *                         canvas (editor/atomic.js)
 *   weeline.canvas     preview( id, spec ): play a Spec in the canvas
 *                         without saving (the canvas's own weeline.canvas
 *                         is another object, in the preview iframe)
 *
 * The panel is built once Elementor has started (`elementor:init`) and every
 * script has run (DOMContentLoaded comes after all module scripts), so an
 * extension enqueued after this one — Weeline Pro's, which depends on
 * `weeline-editor` — has made its register*() calls by then.
 */
import '../css/panel.css';
import { api, sharedRows } from './editor/registry.js';
import { ui } from './editor/ui.js';
import { registerFreeKinds } from './editor/effects.js';
import { registerFreePresets } from './editor/presets.js';
import { build, handle } from './editor/panel.js';
import { startMenu } from './editor/menu.js';
import { watchSummary } from './editor/summary.js';
import { clipboardApi, hookLinkSync } from './editor/copy-paste.js';
import { libraryApi } from './editor/library-file.js';
import { conflictsApi, startConflicts } from './editor/conflicts.js';
import { dockApi, startDock } from './editor/dock/index.js';
import { controlOptions, controlsOf, get, isContainer, optionLabel, replay, selected, selectedAll, timelineOf, together, visible, write, writeMany } from './editor/elementor.js';
import { preview, specApi } from './spec/index.js';
import { atomicApi } from './editor/atomic.js';

registerFreeKinds();
registerFreePresets();
sharedRows( [ 'weeline_mobile_off', 'weeline_editor_preview' ] );

const existing = window.weeline || {};

window.weeline = Object.assign( existing, {
	version: existing.config?.version || '',
	config: existing.config || {},
	panel: api( ui ),
	editor: { selected, selectedAll, get, write, writeMany, together, controlsOf, visible, timelineOf, replay, optionsOf: controlOptions, optionLabel, isContainer },
	clipboard: clipboardApi,
	library: libraryApi,
	conflicts: conflictsApi,
	dock: dockApi,
	spec: specApi,
	atomic: atomicApi,
	canvas: Object.assign( existing.canvas || {}, { preview } ),
} );

let started = false;

function start() {
	if ( started || ! window.elementor?.hooks ) return;
	started = true;
	startDock();
	build();
	startMenu( handle );
	watchSummary( () => handle.open() );
	hookLinkSync();
	startConflicts();
}

// Module scripts run while the document is already `interactive`, before
// DOMContentLoaded: readyState cannot tell "the scripts after this one have
// run" from "they have not", so wait for the event itself (or `load`, for a
// script added later than that).
const domReady = 'complete' === document.readyState
	? Promise.resolve()
	: new Promise( ( resolve ) => {
		document.addEventListener( 'DOMContentLoaded', resolve, { once: true } );
		window.addEventListener( 'load', resolve, { once: true } );
	} );
const elementorReady = window.elementor?.hooks
	? Promise.resolve()
	: new Promise( ( resolve ) => window.addEventListener( 'elementor:init', resolve, { once: true } ) );

Promise.all( [ domReady, elementorReady ] ).then( start );
