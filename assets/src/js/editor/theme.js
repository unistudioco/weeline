/**
 * Light or dark, as Elementor's own UI Theme is: Elementor turns its dark
 * stylesheet on and off through the <link>'s `media`.
 *
 * Ported from ns-framework assets/src/js/motion-editor/theme.js
 * (@62ac893).
 */

/** 'light' or 'dark', now. */
export function editorTheme() {
	const link = document.getElementById( 'e-theme-ui-dark-css' );
	const media = link ? ( link.getAttribute( 'media' ) || 'all' ) : 'none';
	if ( 'none' === media ) return 'light';
	if ( 'all' === media ) return 'dark';
	return window.matchMedia( media ).matches ? 'dark' : 'light';
}

/**
 * Call `apply( theme )` now and whenever Elementor's UI Theme changes,
 * including "auto" following the operating system.
 *
 * @param {( theme: 'light'|'dark' ) => void} apply
 */
export function watchEditorTheme( apply ) {
	const run = () => apply( editorTheme() );
	const link = document.getElementById( 'e-theme-ui-dark-css' );
	if ( link ) new MutationObserver( run ).observe( link, { attributes: true, attributeFilter: [ 'media' ] } );
	window.matchMedia( '(prefers-color-scheme: dark)' ).addEventListener( 'change', run );
	run();
}
