/**
 * Browser check for the admin kit (N-06): a page an add-on puts under the
 * Weeline menu, the way Weeline Pro's Licence screen will, looks like
 * Weeline → Settings and runs on the same Alpine without copying a line of
 * its CSS or JS.
 *
 * A throw-away mu-plugin (written here, deleted by cleanup(), also when the run
 * fails) adds the submenu page. The page calls SettingsPage::enqueue_styles() and
 * enqueues a module script that depends on `weeline-admin-kit`; the script
 * registers an Alpine component with Alpine.data(), prints a card with a switch
 * (ui) and shows a toast. It runs before Alpine starts, so the component being
 * live is also the proof that Alpine starts after a dependent script.
 *
 *   node tests/admin/addon-page.mjs        (environment: see tests/browser/lib.mjs)
 *
 * Screenshots go to test-results/ (git-ignored). The site's settings are only
 * read, never saved.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, login, cleanup, trackFile, SITE, WP_PATH, OUT } from '../browser/lib.mjs';

fs.mkdirSync( OUT, { recursive: true } );

let failed = 0;
const check = ( ok, what ) => { console.log( ( ok ? 'ok    ' : 'FAIL  ' ) + what ); if ( ! ok ) { failed++; } };

const SLUG = 'weeline-test-addon-page';
const MU = path.join( WP_PATH, 'wp-content', 'mu-plugins' );

const PHP = `<?php
/** Throw-away: written by tests/admin/addon-page.mjs, deleted when it ends. */
defined( 'ABSPATH' ) || exit;

add_action( 'admin_menu', static function () {
	$hook = add_submenu_page( 'weeline', 'Weeline test add-on page', 'Test add-on page', 'manage_options', '${ SLUG }', static function () {
		echo '<div class="weeline-admin"><div class="wrap weeline-admin-wrap"><h1 class="screen-reader-text">Test add-on page</h1><div id="weeline-test-root"></div></div></div>';
	} );
	add_action( 'admin_enqueue_scripts', static function ( $suffix ) use ( $hook ) {
		if ( $suffix !== $hook ) {
			return;
		}
		\\Weeline\\Admin\\SettingsPage::enqueue_styles();
		wp_register_script( '${ SLUG }', WPMU_PLUGIN_URL . '/${ SLUG }.js', array( 'weeline-admin-kit' ), (string) time(), true );
		// A classic script runs while the page is parsed, before the kit's module: it can only wait for the event.
		wp_add_inline_script( '${ SLUG }', 'window.addEventListener( "weeline:admin-ready", function ( e ) { window.weelineTestEvent = e.detail; } );', 'before' );
		wp_enqueue_script( '${ SLUG }' );
	}, 20 );
}, 30 );

// WordPress hands over the inline scripts and the src tag in one string: only the src tag becomes a module.
add_filter( 'script_loader_tag', static function ( $tag, $handle ) {
	return '${ SLUG }' === $handle ? preg_replace( '/<script\\b([^>]*\\ssrc=)/', '<script type="module"$1', $tag, 1 ) : $tag;
}, 10, 2 );
`;

const JS = `const kit = window.weeline.admin;
const { Alpine, toast, ui } = kit;

Alpine.data( 'weelineTestCard', () => ( {
	values: { enabled: false },
	errors: {},
	hello() {
		toast( 'Hello from the add-on page', 'check' );
	},
} ) );

document.getElementById( 'weeline-test-root' ).innerHTML = \`
	<div x-data="weelineTestCard">
		\${ ui.card( 'test', 'Add-on card', 'A card built with the kit.',
			ui.switchRow( 'enabled', 'Enabled', 'A switch from the kit.' ),
			'<button type="button" class="weeline-btn weeline-primary" id="weeline-test-hello" @click="hello()">Say hello</button>' ) }
		<p id="weeline-test-state" x-text="values.enabled ? 'on' : 'off'"></p>
	</div>\`;
window.weelineTestReady = true;
`;

const browser = await launch();
try {
	// A leftover from a run that was killed: gone before this one starts.
	for ( const f of [ `${ SLUG }.php`, `${ SLUG }.js` ] ) { fs.rmSync( path.join( MU, f ), { force: true } ); }
	trackFile( path.join( MU, `${ SLUG }.js` ), JS );
	trackFile( path.join( MU, `${ SLUG }.php` ), PHP );

	const context = await browser.newContext( { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } );
	await login( context );
	const page = await context.newPage();
	const problems = [];
	// Gravatar and my.elementor.com are WordPress's and Elementor's own, blocked in the cloud sandbox.
	page.on( 'console', ( m ) => { if ( m.type() === 'error' && ! /ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/.test( m.text() ) ) { problems.push( m.text() ); } } );
	page.on( 'pageerror', ( e ) => problems.push( String( e ) ) );
	// Something already on window.weeline must survive the kit.
	await page.addInitScript( () => { window.weeline = { marker: 'kept' }; } );

	const look = () => page.evaluate( () => {
		const pick = ( q ) => {
			const el = document.querySelector( q );
			if ( ! el ) { return null; }
			const c = getComputedStyle( el );
			return [ c.fontFamily, c.fontSize, c.fontWeight, c.color, c.backgroundColor, c.borderRadius, c.borderTopColor, c.paddingTop ].join( ' | ' );
		};
		return { card: pick( '.weeline-scard' ), title: pick( '.weeline-scard-h h3' ), label: pick( '.weeline-slabel' ), help: pick( '.weeline-shelp' ), track: pick( '.weeline-switch input:not(:checked) + .weeline-switch__track' ), wrap: pick( '.weeline-admin-wrap' ), body: pick( 'body' ) };
	} );

	// The settings screen first: what the add-on page has to look like.
	await page.goto( `${ SITE }/wp-admin/admin.php?page=weeline` );
	await page.waitForSelector( '.weeline-scard' );
	const settingsLook = await look();
	check( await page.evaluate( () => Object.keys( window.weeline.admin ).sort().join() === 'Alpine,icon,toast,ui' && window.weeline.marker === 'kept' ), 'settings: window.weeline.admin has the kit, and what was on window.weeline is kept' );

	// The add-on page.
	await page.goto( `${ SITE }/wp-admin/admin.php?page=${ SLUG }` );
	await page.waitForSelector( '.weeline-scard' );
	check( await page.locator( `#adminmenu a[href$="page=${ SLUG }"]` ).count() === 1, 'the page is in the Weeline menu' );
	check( await page.locator( 'body.weeline-admin:not(.weeline-screen-settings)' ).count() === 1, 'body class weeline-admin, not the settings screen\'s' );
	check( await page.locator( '#weeline-settings-root, script[src*="/admin-"][src*="dist"]:not([src*="admin-kit"])' ).count() === 0, 'the settings bundle is not loaded here' );

	const pageLook = await page.evaluate( () => ( { ready: window.weelineTestReady === true, same: window.weelineTestEvent === window.weeline.admin, alpine: window.Alpine === window.weeline.admin.Alpine, marker: window.weeline.marker } ) );
	check( pageLook.ready && pageLook.same, 'weeline:admin-ready fired with window.weeline.admin' );
	check( pageLook.alpine && pageLook.marker === 'kept', 'one Alpine, window.weeline kept' );

	const addonLook = await look();
	for ( const key of [ 'card', 'title', 'label', 'help', 'track', 'wrap' ] ) {
		check( null !== addonLook[ key ] && addonLook[ key ] === settingsLook[ key ], `same computed ${ key }: ${ addonLook[ key ] }` );
	}
	check( addonLook.body === settingsLook.body, 'same computed body (the cream background)' );
	check( addonLook.card.includes( 'rgb(255, 255, 255)' ) && addonLook.card.includes( '16px' ) && addonLook.label.includes( 'rgb(29, 25, 25)' ), 'the card is the settings card (white, 16px radius, ink text)' );

	// The component is live: Alpine started after the script registered it.
	check( await page.locator( '#weeline-test-state' ).textContent() === 'off', 'component is live: state off' );
	const track = page.locator( '.weeline-switch__track' );
	const trackBefore = await track.evaluate( ( el ) => getComputedStyle( el ).backgroundColor );
	await page.locator( '#weeline-enabled' ).setChecked( true, { force: true } );
	check( await page.locator( '#weeline-test-state' ).textContent() === 'on', 'toggle: the component reacts (on)' );
	await page.waitForTimeout( 300 );
	const trackAfter = await track.evaluate( ( el ) => getComputedStyle( el ).backgroundColor );
	check( trackBefore !== trackAfter && trackAfter === 'rgb(32, 101, 245)', `toggle: the switch turns accent blue (${ trackBefore } -> ${ trackAfter })` );
	await page.locator( '#weeline-enabled' ).setChecked( false, { force: true } );
	check( await page.locator( '#weeline-test-state' ).textContent() === 'off', 'toggle: and off again' );

	// The toast.
	await page.click( '#weeline-test-hello' );
	await page.waitForSelector( '.weeline-toast--success' );
	await page.waitForTimeout( 500 );
	check( await page.locator( 'body > .weeline-toasts[role=status][aria-live=polite]' ).count() === 1, 'toast: in one live region' );
	check( ( await page.locator( '.weeline-toast' ).textContent() ).includes( 'Hello from the add-on page' ), 'toast: shows the message' );
	check( await page.locator( '.weeline-toast' ).evaluate( ( el ) => { const c = getComputedStyle( el ); return c.backgroundColor === 'rgb(29, 25, 25)' && c.position !== 'fixed' && getComputedStyle( el.parentElement ).position === 'fixed'; } ), 'toast: styled like the settings screen\'s' );
	await page.screenshot( { path: path.join( OUT, 'addon-page-nm.png' ), fullPage: true } );
	await page.click( '.weeline-toast__x' );
	check( await page.locator( '.weeline-toast' ).count() === 0, 'toast: the close button takes it away' );

	// Not enqueued where nothing asks for it.
	await page.goto( `${ SITE }/wp-admin/index.php` );
	check( await page.locator( 'script[src*="admin-kit"], link[href*="admin-kit"]' ).count() === 0 && await page.locator( 'body.weeline-admin' ).count() === 0, 'dashboard: the kit is registered, not loaded' );

	// The settings screen still works on its own page, without the add-on's script.
	await page.goto( `${ SITE }/wp-admin/admin.php?page=weeline` );
	await page.waitForSelector( '.weeline-scard' );
	check( await page.locator( `script[src*="${ SLUG }"]` ).count() === 0 && await page.evaluate( () => ! window.weelineTestReady ), 'settings: the add-on\'s script is not on it' );
	await page.click( '#weeline-section-scroll .weeline-reset' );
	await page.waitForSelector( '.weeline-toast--info' );
	check( await page.inputValue( '#weeline-smooth_scroll_speed' ) === '5', 'settings: Reset still works, with a kit toast' );

	check( problems.length === 0, 'no console errors' + ( problems.length ? ': ' + problems.join( ' | ' ) : '' ) );
} catch ( e ) {
	failed++;
	console.log( 'FAIL  ' + ( e && e.message ? e.message.split( '\n' )[ 0 ] : e ) );
} finally {
	await browser.close();
	cleanup();
}
const left = [ `${ SLUG }.php`, `${ SLUG }.js` ].filter( ( f ) => fs.existsSync( path.join( MU, f ) ) );
if ( left.length ) { failed++; console.log( 'FAIL  left behind: ' + left.join( ', ' ) ); }
console.log( failed ? `\n${ failed } failed` : '\nall passed' );
process.exit( failed ? 1 : 0 );
