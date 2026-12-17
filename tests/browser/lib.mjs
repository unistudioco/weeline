/**
 * Shared harness for the browser suites (tests/browser/*.mjs, tests/admin/*.mjs).
 * Not a test itself: `npm run test:browser` skips it.
 *
 * Environment (process env wins over .dev.env, which bin/dev-site.sh writes):
 *   WEELINE_URL           site URL            (default http://127.0.0.1:8890, the cloud dev site)
 *   WEELINE_WP_PATH       WordPress directory (default /root/weeline-dev)
 *   WEELINE_MYSQL_SOCKET  MySQL socket of a Local (localwp.com) site; WP-CLI is told about it
 *   WEELINE_ADMIN         admin password (or user:password); when set, login() types it into
 *                            wp-login.php. When not, login() makes a WP-CLI auth-cookie session
 *                            for user 1 and destroys only that session at the end.
 *   PLAYWRIGHT_MODULE        path of a Playwright install, when `playwright` does not resolve
 *
 * Everything made here (pages, files, sessions) is removed by cleanup(), which also runs on
 * process exit, SIGINT and SIGTERM.
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '../..' );
const require = createRequire( import.meta.url );

const devEnv = fs.existsSync( path.join( ROOT, '.dev.env' ) ) ? fs.readFileSync( path.join( ROOT, '.dev.env' ), 'utf8' ) : '';
const FILE_ENV = Object.fromEntries( devEnv.split( '\n' ).map( ( l ) => l.match( /^([A-Z_]+)="?([^"]*)"?$/ ) ).filter( Boolean ).map( ( m ) => [ m[ 1 ], m[ 2 ] ] ) );
const get = ( k, d = '' ) => process.env[ k ] || FILE_ENV[ k ] || d;

export const SITE = get( 'WEELINE_URL', 'http://127.0.0.1:8890' ).replace( /\/$/, '' );
export const WP_PATH = get( 'WEELINE_WP_PATH', '/root/weeline-dev' );
export const SOCKET = get( 'WEELINE_MYSQL_SOCKET' );
const ADMIN = get( 'WEELINE_ADMIN' );
export const OUT = path.join( ROOT, 'test-results' );

/** Run WP-CLI against the site; returns trimmed stdout. Throws on a non-zero exit. */
export function wp( ...args ) {
	const base = [ `--path=${ WP_PATH }`, '--allow-root', '--quiet', ...args ];
	if ( SOCKET ) {
		const bin = execFileSync( 'sh', [ '-c', 'command -v wp' ], { encoding: 'utf8' } ).trim();
		return execFileSync( 'php', [ '-d', `mysqli.default_socket=${ SOCKET }`, '-d', 'memory_limit=1G', bin, ...base ], { encoding: 'utf8', maxBuffer: 64 << 20 } ).trim();
	}
	return execFileSync( 'wp', base, { encoding: 'utf8', maxBuffer: 64 << 20 } ).trim();
}

function playwright() {
	try {
		return require( process.env.PLAYWRIGHT_MODULE || 'playwright' );
	} catch ( e ) {
		return require( path.join( execFileSync( 'npm', [ 'root', '-g' ], { encoding: 'utf8' } ).trim(), 'playwright' ) );
	}
}

function cachedBrowser() {
	const roots = [ path.join( os.homedir(), 'Library', 'Caches', 'ms-playwright' ), path.join( os.homedir(), '.cache', 'ms-playwright' ) ];
	const found = [];
	const walk = ( dir, d ) => {
		if ( d > 5 || ! fs.existsSync( dir ) ) return;
		for ( const e of fs.readdirSync( dir, { withFileTypes: true } ) ) {
			const p = path.join( dir, e.name );
			if ( e.isFile() && [ 'Google Chrome for Testing', 'Chromium', 'chrome' ].includes( e.name ) ) found.push( p );
			else if ( e.isDirectory() && ! /^(ffmpeg|firefox|webkit|chromium_headless)/.test( e.name ) ) walk( p, d + 1 );
		}
	};
	roots.forEach( ( r ) => walk( r, 0 ) );
	return found.sort().reverse()[ 0 ];
}

/** Launch Chromium: Playwright's own build when installed, else one found in the ms-playwright cache. */
export async function launch( options = {} ) {
	const { chromium } = playwright();
	let exe = process.env.MOTION_PARITY_BROWSER || '';
	if ( ! exe ) {
		let own = '';
		try { own = chromium.executablePath(); } catch ( e ) { /* none */ }
		exe = own && fs.existsSync( own ) ? '' : cachedBrowser() || '';
	}
	return chromium.launch( Object.assign( exe ? { executablePath: exe } : {}, options ) );
}

// ── cleanup registry ────────────────────────────────────────────────────────
const pages = new Set();
const files = new Set(); // throw-away files (a test's mu-plugin) trackFile() was told about
const restores = []; // [ name, original JSON | null ] of every option overrideOption() changed
let session = null; // { token, logged, auth }
let cleaned = false;

/**
 * Delete every throw-away page and file and destroy the session this run made
 * (only that token). Idempotent.
 */
export function cleanup() {
	for ( const file of [ ...files ] ) {
		try { fs.rmSync( file, { force: true } ); files.delete( file ); } catch ( e ) { console.error( `cleanup: could not delete ${ file }: ${ e.message.split( '\n' )[ 0 ] }` ); }
	}
	while ( restores.length ) {
		const [ name, original ] = restores.pop();
		try {
			if ( null === original ) wp( 'option', 'delete', name );
			else wp( 'option', 'update', name, original, '--format=json' );
		} catch ( e ) { console.error( `cleanup: could not restore the option ${ name }: ${ e.message.split( '\n' )[ 0 ] }` ); }
	}
	for ( const id of [ ...pages ] ) {
		try { wp( 'post', 'delete', id, '--force' ); pages.delete( id ); } catch ( e ) { console.error( `cleanup: could not delete page ${ id }: ${ e.message.split( '\n' )[ 0 ] }` ); }
	}
	if ( session && session.token ) {
		try {
			wp( 'eval', `WP_Session_Tokens::get_instance( 1 )->destroy( ${ JSON.stringify( session.token ) } );` );
			session = null;
		} catch ( e ) { console.error( `cleanup: could not destroy the session: ${ e.message.split( '\n' )[ 0 ] }` ); }
	}
	cleaned = true;
}
process.on( 'exit', () => { if ( pages.size || files.size || session || restores.length ) cleanup(); } );
for ( const sig of [ 'SIGINT', 'SIGTERM' ] ) process.on( sig, () => { cleanup(); process.exit( 130 ); } );

/**
 * Write a throw-away file (a test's mu-plugin, say) and have cleanup() delete it,
 * also when the run fails or is stopped. Returns the path. The file is tracked
 * before it is written, so a half-written one is removed too.
 */
export function trackFile( file, contents ) {
	files.add( file );
	fs.writeFileSync( file, contents );
	return file;
}

/**
 * Set a site option for this run only; cleanup() puts back what was there (or deletes the option
 * if there was none). `change` is the new value, or a function of the current one (null when
 * unset) that returns it. For a test that needs a setting the site owner may have changed, e.g. the
 * site-wide smooth scrolling, which loads the frontend in <head> on every page.
 */
export function overrideOption( name, change ) {
	let original = null;
	try { original = wp( 'option', 'get', name, '--format=json' ); } catch ( e ) { /* not set */ }
	restores.push( [ name, original ] );
	const value = 'function' === typeof change ? change( null === original ? null : JSON.parse( original ) ) : change;
	wp( 'option', 'update', name, JSON.stringify( value ), '--format=json' );
}

function makeSession() {
	const out = wp( 'eval', '$exp = time() + 7200; $token = WP_Session_Tokens::get_instance( 1 )->create( $exp ); echo wp_json_encode( array( "token" => $token, "logged" => wp_generate_auth_cookie( 1, $exp, "logged_in", $token ), "auth" => wp_generate_auth_cookie( 1, $exp, "auth", $token ), "ln" => LOGGED_IN_COOKIE, "an" => AUTH_COOKIE ) );' );
	session = JSON.parse( out.slice( out.indexOf( '{' ) ) );
	return session;
}

/**
 * Log a browser context in as the admin. Password from WEELINE_ADMIN when set, else a
 * WP-CLI auth-cookie session (one per run, shared by every context, destroyed by cleanup()).
 */
export async function login( context ) {
	if ( ADMIN ) {
		const [ user, pass ] = ADMIN.includes( ':' ) ? ADMIN.split( /:(.*)/s ) : [ 'admin', ADMIN ];
		const p = await context.newPage();
		await p.goto( `${ SITE }/wp-login.php` );
		await p.fill( '#user_login', user );
		await p.fill( '#user_pass', pass );
		await Promise.all( [ p.waitForNavigation(), p.click( '#wp-submit' ) ] );
		await p.close();
		return;
	}
	const s = session || makeSession();
	const domain = new URL( SITE ).hostname;
	await context.addCookies( [
		{ name: s.ln, value: s.logged, domain, path: '/' },
		{ name: s.an, value: s.auth, domain, path: '/' },
	] );
}

/**
 * A throw-away Elementor page (a draft on the canvas template) holding `data`
 * (the _elementor_data array). Returns { id, url }; url is the logged-in preview URL.
 * Removed by cleanup().
 */
export function tempPage( data, title = 'Weeline browser test' ) {
	const id = wp( 'post', 'create', '--post_type=page', '--post_status=draft', `--post_title=${ title }`, '--porcelain' ).split( /\s+/ ).pop();
	pages.add( id );
	const file = path.join( os.tmpdir(), `weeline-page-${ process.pid }-${ id }.json` );
	fs.writeFileSync( file, JSON.stringify( data ) );
	try {
		wp( 'post', 'meta', 'update', id, '_elementor_edit_mode', 'builder' );
		wp( 'post', 'meta', 'update', id, '_wp_page_template', 'elementor_canvas' );
		wp( 'eval', `update_post_meta( ${ Number( id ) }, '_elementor_data', wp_slash( file_get_contents( ${ JSON.stringify( file ) } ) ) );` );
	} finally {
		fs.unlinkSync( file );
	}
	return { id, url: `${ SITE }/?page_id=${ id }&preview=true` };
}

// ── flash watcher ───────────────────────────────────────────────────────────
/**
 * Per animation frame, from document start, look at every element matching `selector`:
 * a frame is a FLASH when `finished( el )` (the element looks like its final, visible state)
 * is true while `started( el )` (the runtime has taken over: it set its own inline state, a
 * class, an attribute...) is still false. `finished` and `started` are function SOURCES
 * (strings) because they run in the page. Result: { frames, flashes, first } from readFlash().
 *
 * `control: true` strips `weeline-motion-hold` from <html> every frame (only when present: a
 * classList.remove on an absent class still rewrites the attribute and loops a
 * MutationObserver over the document), so the hold cannot hide anything. A real watcher
 * must then see flashes > 0 for a held element, else its zero means nothing; and in either
 * mode `frames` must be > 0.
 *
 * Call before page.goto().
 */
export async function watchFlash( page, { selector, finished, started, control = false } ) {
	await page.addInitScript( `(()=>{
		const finished=(${ finished }), started=(${ started }), sel=${ JSON.stringify( selector ) }, control=${ control ? 'true' : 'false' };
		const w=window.__weelineFlash={frames:0,flashes:0,first:-1,seen:0};
		const tick=()=>{
			const root=document.documentElement;
			if(control&&root.classList.contains('weeline-motion-hold'))root.classList.remove('weeline-motion-hold');
			const els=document.querySelectorAll(sel);
			if(els.length){
				w.frames++; w.seen=els.length;
				let bad=false;
				els.forEach((el)=>{ try{ if(!started(el)&&finished(el))bad=true; }catch(e){} });
				if(bad){ w.flashes++; if(w.first<0)w.first=w.frames; }
			}
			requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	})();` );
}

/** Read the watcher's counters: { frames, flashes, first, seen }. */
export const readFlash = ( page ) => page.evaluate( () => window.__weelineFlash );
