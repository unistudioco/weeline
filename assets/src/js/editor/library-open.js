/**
 * Opens the motion library's window (library-gallery.js), which is loaded the
 * first time someone asks for it: the editor carries only this.
 */
import { __ } from '../lib/i18n.js';

let loading = null;

/**
 * Open the library.
 *
 * @param {import('./add-area.js').Place|null} [place] Where a section goes: after the selection, or at the end of the page, without one.
 */
export function openLibrary( place = null ) {
	loading ??= import( './library-gallery.js' );
	return loading.then( ( m ) => m.open( place ) ).catch( () => {
		loading = null;
		window.elementor?.notifications?.showToast?.( { message: __( 'The library could not be opened. Reload the editor and try again.', 'weeline' ) } );
	} );
}
