/**
 * Opens the motion library's window (library-gallery.js), which is loaded the
 * first time someone asks for it: the editor carries only this.
 */
import { __ } from '../lib/i18n.js';

let loading = null;

/** Open the library. */
export function openLibrary() {
	loading ??= import( './library-gallery.js' );
	return loading.then( ( m ) => m.open() ).catch( () => {
		loading = null;
		window.elementor?.notifications?.showToast?.( { message: __( 'The library could not be opened. Reload the editor and try again.', 'weeline' ) } );
	} );
}
