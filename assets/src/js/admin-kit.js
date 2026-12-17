/**
 * The tools for a screen under the Weeline menu, so an add-on's page (Weeline
 * Pro's Licence screen) looks and behaves like Weeline → Settings without
 * copying its code. Script handle `weeline-admin-kit`; the settings screen's own
 * bundle (admin.js) depends on it too, so there is one copy of the look and one Alpine.
 *
 * A page enqueues its script with "weeline-admin-kit" as a dependency, calls
 * Admin\SettingsPage::enqueue_styles() for the look, and wraps its markup in
 * `<div class="weeline-admin">`. The kit puts its tools at `window.weeline.admin` and
 * fires "weeline:admin-ready" on window with the same object:
 *
 *   Alpine                    register x-data with Alpine.data() before it starts
 *   toast( message, icon )    a toast; icon `check`, `x` or `info`
 *   icon( name, size )        the screen's icons, as SVG strings
 *   ui                        the card, row and field markup the settings screen uses
 *
 * Alpine starts once the page has been parsed, after every script printed with
 * it has run (module scripts run in order, before DOMContentLoaded), so an add-on
 * registers its data first.
 */
import '../css/admin.css';
import Alpine from 'alpinejs';
import { icon, mountToasts, toast, ui } from './admin/ui.js';

const kit = Object.freeze( { Alpine, toast, icon, ui } );

// `window.weeline` in the admin is not the frontend's: keep whatever is already
// on it, as api.js does.
window.weeline = Object.assign( window.weeline || {}, { admin: kit } );
window.Alpine = Alpine;
window.dispatchEvent( new CustomEvent( 'weeline:admin-ready', { detail: kit } ) );

let started = false;
const start = () => {
	if ( ! started ) {
		started = true;
		mountToasts();
		Alpine.start();
	}
};
if ( 'complete' === document.readyState ) {
	start();
} else {
	// Module scripts run before DOMContentLoaded; "load" covers a kit that is added later.
	document.addEventListener( 'DOMContentLoaded', start, { once: true } );
	window.addEventListener( 'load', start, { once: true } );
}
