/**
 * The motion library's window (Q-051 stage 4) in the Elementor editor, with
 * Weeline Pro off:
 *
 *   PLAYWRIGHT_MODULE=… node tests/browser/library-gallery.mjs
 *
 * The service is a small server here, and a throw-away mu-plugin points
 * Weeline at it. Checked: nothing is asked for until the library opens, and no
 * request says which site asks; the tabs, search and category; previews on
 * hover and focus, and none for someone who turned animations off; a motion
 * added (one undo), the warning when it does not fit, a section added after
 * the selection and at the end of an empty selection; Pro items; the keyboard;
 * the round button and the right-click menu of Elementor's empty areas, at the
 * end of the page, between two sections and in a nested widget; an element's
 * menu in a short window; the service down, then back.
 */
import http from 'node:http';
import path from 'node:path';
import { cleanup, launch, login, tempPage, trackFile, wp, SITE, WP_PATH } from './lib.mjs';

let fail = 0;
const ok = ( name, cond, extra = '' ) => {
	console.log( `  ${ cond ? 'ok  ' : 'FAIL' }  ${ name } ${ cond ? '' : extra }` );
	if ( ! cond ) fail++;
};

// ── the service ─────────────────────────────────────────────────────────────
const child = ( at, kind, effect ) => ( { ref: { path: [ at ], kind }, entrance: { type: 'reveal', effect } } );
const files = {
	hero: { weeline: 'library', format: 1, kind: 'motion', title: 'Hero reveal', requires: { weeline: '1.1.0', pro: false }, motion: { spec: 1, entrance: { type: 'timeline' }, children: [ child( 0, 'heading', 'fade-down' ), child( 1, 'text-editor', 'fade-left' ), child( 2, 'button', 'zoom' ) ] } },
	single: { weeline: 'library', format: 1, kind: 'motion', title: 'Rise', requires: { weeline: '1.1.0', pro: false }, motion: { spec: 1, entrance: { type: 'reveal', effect: 'fade-up' } } },
	cards: { weeline: 'library', format: 1, kind: 'section', title: 'Feature cards', requires: { weeline: '1.1.0', pro: false }, elements: [ { elType: 'container', settings: {}, elements: [ { elType: 'widget', widgetType: 'heading', settings: { title: 'From the library', weeline_type: 'reveal', weeline_effect: 'fade-right' }, elements: [] } ] } ] },
};
const entry = ( id, kind, title, category, more = {} ) => ( { id, kind, title, category, tags: [], tier: 'free', requires: { weeline: '1.1.0', pro: false }, author: { name: 'Ada Example', url: 'https://example.com/ada' }, fits: [], preview: `previews/${ id }.mp4`, poster: `previews/${ id }.png`, avatar: '', ...more } );
const items = [
	entry( 'hero', 'motion', 'Hero reveal', 'hero', { fits: [ 'heading', 'text-editor', 'button' ], tags: [ 'intro' ], avatar: 'previews/hero.avatar.png' } ),
	entry( 'single', 'motion', 'Rise', 'text', { author: { name: 'No Link', url: '' } } ),
	entry( 'pinned', 'motion', 'Pinned story', 'scroll', { tier: 'pro' } ),
	entry( 'cards', 'section', 'Feature cards', 'cards' ),
];
const PNG = Buffer.from( 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64' );
const asked = [];
let down = false;
const server = http.createServer( ( request, response ) => {
	const url = new URL( request.url, 'http://service' );
	asked.push( { path: url.pathname + url.search, headers: request.headers } );
	if ( down ) {
		response.statusCode = 500;
		return response.end();
	}
	if ( '/library' === url.pathname ) {
		const id = url.searchParams.get( 'id' );
		response.setHeader( 'Content-Type', 'application/json' );
		return response.end( JSON.stringify( id ? { licensed: true, content: files[ id ] || null } : { format: 1, release: 'r', assets: `http://127.0.0.1:${ server.address().port }`, items } ) );
	}
	response.setHeader( 'Cache-Control', 'public, max-age=600' );
	response.setHeader( 'Content-Type', url.pathname.endsWith( '.png' ) ? 'image/png' : 'video/mp4' );
	response.end( PNG );
} );
await new Promise( ( resolve ) => server.listen( 0, '127.0.0.1', resolve ) );
const forget = () => wp( 'eval', 'Weeline\\Library\\Catalogue::forget();' );
trackFile( path.join( WP_PATH, 'wp-content/mu-plugins/weeline-library-gallery-test.php' ), `<?php\ndefine( 'WEELINE_LIBRARY_SERVER', 'http://127.0.0.1:${ server.address().port }/library' );\n` );
forget();

const w = ( id, widgetType, settings ) => ( { id, elType: 'widget', widgetType, settings, elements: [] } );
const box = ( id, elements ) => ( { id, elType: 'container', settings: { flex_direction: 'column' }, elements } );
const { id: postId } = tempPage( [
	box( 'cA', [ w( 'aH', 'heading', { title: 'A heading' } ), w( 'aT', 'text-editor', { editor: '<p>Some text</p>' } ), w( 'aB', 'button', { text: 'Go' } ) ] ),
	box( 'cB', [ w( 'bH', 'heading', { title: 'Alone' } ) ] ),
], 'Library gallery test' );

const browser = await launch();
const errors = [];
try {
	const context = await browser.newContext( { viewport: { width: 1440, height: 900 } } );
	await login( context );
	const page = await context.newPage();
	page.on( 'pageerror', ( e ) => errors.push( e.message ) );
	const openEditor = async () => {
		await page.goto( `${ SITE }/wp-admin/post.php?post=${ postId }&action=elementor`, { timeout: 90000 } );
		for ( let i = 0; i < 200; i++ ) {
			const ready = await page.evaluate( () => {
				const l = document.getElementById( 'elementor-loading' );
				return !! window.weeline?.library && !! window.elementor?.getContainer?.( 'cB' ) && ( ! l || 'none' === getComputedStyle( l ).display );
			} ).catch( () => false );
			if ( ready ) break;
			await page.waitForTimeout( 300 );
		}
	};
	await openEditor();

	const until = async ( fn ) => {
		for ( let i = 0; i < 40 && ! await fn(); i++ ) await page.waitForTimeout( 100 );
		return !! await fn();
	};
	const select = ( id ) => page.evaluate( ( i ) => window.$e.run( i ? 'document/elements/select' : 'document/elements/deselect-all', i ? { container: window.elementor.getContainer( i ) } : {} ), id );
	const effectOf = ( id ) => page.evaluate( ( i ) => window.weeline.spec.read( i, { children: false } )?.entrance?.effect || '', id );
	const typeOf = ( id ) => page.evaluate( ( i ) => window.weeline.spec.read( i, { children: false } )?.entrance?.type || '', id );
	const top = () => page.evaluate( () => window.elementor.documents.getCurrent().container.children.map( ( c ) => c.id ) );
	const undo = async () => {
		await page.evaluate( () => window.$e.run( 'document/history/undo' ) );
		await page.waitForTimeout( 300 );
	};
	const foot = () => page.locator( '.weeline-library__foot' ).innerText();
	const isOpen = () => page.evaluate( () => !! document.querySelector( '.weeline-library' )?.open );
	const shown = () => page.locator( '.weeline-library__card h3' ).allInnerTexts();
	const add = ( id ) => page.click( `[data-item="${ id }"] .weeline-library__add` );
	const open = async () => {
		await page.click( '.weeline-panel [aria-label="Library"]' );
		await page.waitForSelector( '.weeline-library[open] .weeline-library__card h3' );
	};

	// ── not before it is asked for ──
	await select( 'cA' );
	await page.keyboard.press( 'Alt+KeyM' );
	await page.waitForSelector( '.weeline-panel:not([hidden]) [aria-label="Library"]' );
	const loaded = () => page.evaluate( () => performance.getEntriesByType( 'resource' ).some( ( r ) => r.name.includes( 'library-gallery' ) ) );
	ok( 'closed: nothing asked for, the window not loaded', 0 === asked.length && ! await loaded(), JSON.stringify( asked ) );

	await open();
	ok( 'opened: the window is loaded, the catalogue asked for once', await loaded() && 1 === asked.filter( ( a ) => a.path.startsWith( '/library' ) ).length, JSON.stringify( asked.map( ( a ) => a.path ) ) );
	ok( 'an element selected: motions first', 'Hero reveal,Rise,Pinned story' === ( await shown() ).join(), ( await shown() ).join() );
	ok( 'it says where a motion goes', /Goes on: Container/.test( await foot() ), await foot() );
	const tip = page.locator( '.weeline-library__tip' );
	await page.focus( '[data-item="hero"] .weeline-library__help' );
	await tip.waitFor();
	const box1 = await tip.boundingBox();
	ok( 'the "?" says what a motion was made for', 'Made for a heading, text, and a button' === await tip.innerText() && box1.x >= 8 && box1.y >= 8 && box1.width > 100, `${ await tip.innerText() } ${ JSON.stringify( box1 ) }` );
	await page.focus( '.weeline-library__search input' );
	ok( 'and goes away', await until( async () => ! await tip.isVisible() ) );
	ok( 'nothing is said about one element\'s motion', 0 === await page.locator( '[data-item="single"] .weeline-library__help' ).count() );
	ok( 'the author\'s picture, or the figure in its place', 1 === await page.locator( '[data-item="hero"] .weeline-library__face img' ).count() && 0 === await page.locator( '[data-item="single"] .weeline-library__face img' ).count() && 1 === await page.locator( '[data-item="single"] .weeline-library__face svg' ).count() );
	const by = page.locator( '[data-item="hero"] .weeline-library__by a' );
	ok( 'the author links to their site, in a new tab', 'https://example.com/ada' === await by.getAttribute( 'href' ) && '_blank' === await by.getAttribute( 'target' ) && /noopener/.test( await by.getAttribute( 'rel' ) ) );
	ok( 'an author without a site is not a link', 'No Link' === await page.locator( '[data-item="single"] .weeline-library__by > span:last-child' ).innerText() );

	// ── find ──
	await page.fill( '.weeline-library__search input', 'INTRO hero' );
	ok( 'search: titles, tags and categories', 'Hero reveal' === ( await shown() ).join(), ( await shown() ).join() );
	await page.fill( '.weeline-library__search input', 'zzz' );
	ok( 'search: nothing matches, and the way back', /Nothing matches/.test( await page.locator( '.weeline-library__state' ).innerText() ) );
	await page.click( '.weeline-library__state button' );
	ok( 'categories: those of the tab only', 'All categories,Hero,Text,Scroll' === ( await page.locator( '.weeline-library__select option' ).allInnerTexts() ).join(), ( await page.locator( '.weeline-library__select option' ).allInnerTexts() ).join() );
	await page.selectOption( '.weeline-library__select select', 'text' );
	ok( 'category: filters', 'Rise' === ( await shown() ).join(), ( await shown() ).join() );
	await page.selectOption( '.weeline-library__select select', '' );

	// ── previews ──
	const plays = ( id ) => page.locator( `[data-item="${ id }"] iframe` ).count();
	const wanted = ( id ) => asked.filter( ( a ) => a.path === `/previews/${ id }.mp4` ).length;
	ok( 'no preview is loaded by itself', 0 === wanted( 'hero' ) + wanted( 'single' ) + wanted( 'pinned' ) );
	await page.hover( '[data-item="hero"] .weeline-library__media' );
	ok( 'hover: the preview is loaded and shown', await until( () => wanted( 'hero' ) > 0 ) && 1 === await plays( 'hero' ) );
	await page.hover( '.weeline-library__title' );
	ok( 'away: it stops', 0 === await plays( 'hero' ) );
	await page.focus( '.weeline-library__close' );
	await page.keyboard.press( 'Tab' );
	ok( 'keyboard focus: it plays', await until( async () => 1 === await plays( 'hero' ) ) );
	await page.emulateMedia( { reducedMotion: 'reduce' } );
	await page.hover( '[data-item="single"] .weeline-library__media' );
	await page.waitForTimeout( 500 );
	ok( 'animations off: hover plays nothing', 0 === wanted( 'single' ) && 0 === await plays( 'single' ) );
	await page.click( '[data-item="single"] .weeline-library__media' );
	const pressed = await until( () => wanted( 'single' ) > 0 );
	await page.click( '[data-item="single"] .weeline-library__media' );
	ok( 'animations off: a press plays it, another stops it', pressed && 0 === await plays( 'single' ) );
	await page.emulateMedia( { reducedMotion: 'no-preference' } );

	// ── Pro ──
	const locked = page.locator( '[data-item="pinned"] .weeline-library__media' );
	ok( 'a Pro item: the lock, no Add', 1 === await locked.locator( '.weeline-library__lock' ).count() && 0 === await page.locator( '[data-item="pinned"] .weeline-library__add' ).count() && 0 === await page.locator( '[data-item="hero"] .weeline-library__lock' ).count() );
	await page.hover( '[data-item="pinned"] .weeline-library__media' );
	ok( 'its preview plays too', await until( () => wanted( 'pinned' ) > 0 ) );
	ok( 'pressed, it leads to Weeline Pro\'s page, in a new tab', 'https://weeline.unistudio.co/pro/' === await locked.getAttribute( 'href' ) && '_blank' === await locked.getAttribute( 'target' ) && /noopener/.test( await locked.getAttribute( 'rel' ) ) );

	// ── a motion ──
	await add( 'hero' );
	await page.waitForFunction( () => ! document.querySelector( '.weeline-library' ).open );
	ok( 'a motion that fits: added at once, each part to its element', 'timeline' === await typeOf( 'cA' ) && 'fade-down' === await effectOf( 'aH' ) && 'fade-left' === await effectOf( 'aT' ) && 'zoom' === await effectOf( 'aB' ), `${ await typeOf( 'cA' ) } ${ await effectOf( 'aH' ) }` );
	await undo();
	ok( 'one undo takes it all back', 'timeline' !== await typeOf( 'cA' ) && '' === await effectOf( 'aH' ) && '' === await effectOf( 'aB' ), `${ await typeOf( 'cA' ) } ${ await effectOf( 'aH' ) }` );

	await select( 'cB' );
	await open();
	ok( 'opened again: the catalogue is not asked for again', 1 === asked.filter( ( a ) => /^\/library(?!.*\bid=)/.test( a.path ) ).length );
	await add( 'hero' );
	await page.waitForSelector( '.weeline-library__foot.is-asking' );
	ok( 'a motion that does not fit: it says so first', /2 of its 3 parts have no matching element in Container/.test( await foot() ) && await isOpen() && '' === await effectOf( 'bH' ), await foot() );
	await page.click( '.weeline-library__acts .weeline-library__quiet' );
	ok( 'cancelled: nothing is added', await isOpen() && 'timeline' !== await typeOf( 'cB' ) );
	await add( 'hero' );
	await page.waitForSelector( '.weeline-library__acts .weeline-library__primary' );
	await page.waitForFunction( () => document.activeElement?.matches( '.weeline-library__acts .weeline-library__primary' ) );
	await page.keyboard.press( 'Enter' );
	await page.waitForFunction( () => ! document.querySelector( '.weeline-library' ).open );
	ok( 'added anyway: what fits is there', 'timeline' === await typeOf( 'cB' ) && 'fade-down' === await effectOf( 'bH' ) );
	await open();
	ok( 'an element with motion: it says the motion is replaced', /Replaces the motion on: Container/.test( await foot() ), await foot() );
	await page.keyboard.press( 'Escape' );
	ok( 'Escape closes it', ! await isOpen() );

	// ── a section ──
	await select( 'cA' );
	await open();
	await page.click( '.weeline-library__tabs button:nth-child(2)' );
	ok( 'sections: their tab, and where one goes', 'Feature cards' === ( await shown() ).join() && /Goes after: Container/.test( await foot() ), await foot() );
	const before = await top();
	await add( 'cards' );
	await page.waitForFunction( () => ! document.querySelector( '.weeline-library' ).open );
	await page.waitForTimeout( 700 );
	const after = await top();
	ok( 'a section: right after the selected element', after.length === before.length + 1 && ! before.includes( after[ 1 ] ) && 'cB' === after[ 2 ], JSON.stringify( after ) );
	ok( 'a section: selected, its motion with it', after[ 1 ] === await page.evaluate( () => window.elementor.selection.getElements()[ 0 ]?.id ) && 'fade-right' === await page.evaluate( ( i ) => window.elementor.getContainer( i ).children[ 0 ].settings.get( 'weeline_effect' ), after[ 1 ] ) );
	await undo();
	ok( 'a section: one undo takes it away', JSON.stringify( before ) === JSON.stringify( await top() ), JSON.stringify( await top() ) );

	await select( '' );
	await open();
	ok( 'nothing selected: sections first, at the end of the page', 'Feature cards' === ( await shown() ).join() && /Goes at the end of the page/.test( await foot() ), await foot() );
	await page.click( '.weeline-library__tabs button:nth-child(1)' );
	ok( 'nothing selected: a motion cannot be added, and it says why', await page.locator( '[data-item="hero"] .weeline-library__add' ).isDisabled() && /select an element/.test( await foot() ), await foot() );
	await page.click( '.weeline-library__tabs button:nth-child(2)' );
	await add( 'cards' );
	await page.waitForFunction( () => ! document.querySelector( '.weeline-library' ).open );
	await page.waitForTimeout( 700 );
	const last = await top();
	ok( 'nothing selected: the section is last', last.length === before.length + 1 && 'cA,cB' === last.slice( 0, 2 ).join(), JSON.stringify( last ) );

	// ── keyboard: Elementor's shortcuts leave the page alone ──
	await select( 'cB' );
	await open();
	await page.focus( '[data-item="hero"] .weeline-library__media' );
	await page.keyboard.press( 'Delete' );
	await page.keyboard.press( 'Alt+KeyM' );
	ok( 'keys pressed in the window do not reach the page', ( await top() ).includes( 'cB' ) && await isOpen() && await page.locator( '.weeline-panel' ).isVisible() );
	for ( let i = 0; i < 30; i++ ) await page.keyboard.press( 'Tab' );
	ok( 'Tab stays in the window', await page.evaluate( () => document.activeElement === document.body || !! document.activeElement.closest( '.weeline-library' ) ) );
	await page.mouse.click( 20, 450 );
	ok( 'a press outside closes it', ! await isOpen() );

	// ── what the service was told ──
	const host = new URL( SITE ).host;
	const told = asked.filter( ( a ) => JSON.stringify( a ).includes( host ) );
	ok( 'no request says which site asks', 0 === told.length && [ '/previews/hero.mp4', '/previews/hero.png', '/previews/hero.avatar.png' ].every( ( p ) => asked.some( ( a ) => p === a.path ) ), JSON.stringify( told[ 0 ] ) );

	// ── Elementor's empty areas: the round button and the right-click menu ──
	const canvas = page.frameLocator( '#elementor-preview-iframe' );
	const end = canvas.locator( '#elementor-add-new-section' );
	const menuRows = ( group = '' ) => page.evaluate( ( g ) => [ ...document.querySelectorAll( `.elementor-context-menu-list__group${ g } .elementor-context-menu-list__item` ) ].filter( ( n ) => n.offsetParent ).map( ( n ) => n.querySelector( '.elementor-context-menu-list__item__title' ).textContent.trim() ), group );
	const addCards = async () => {
		await add( 'cards' );
		await page.waitForFunction( () => ! document.querySelector( '.weeline-library' ).open );
		await page.waitForTimeout( 900 );
	};
	// Between two sections, as "+" on a section does.
	const openBetween = async () => {
		await page.evaluate( () => {
			const el = window.elementor.getContainer( 'cB' ).view.el;
			el.scrollIntoView( { block: 'center' } );
			el.querySelector( '.elementor-editor-element-add' ).click();
		} );
		await canvas.locator( '.elementor-add-section-inline .weeline-library-button' ).waitFor();
	};
	await openEditor();
	await end.locator( '.weeline-library-button' ).waitFor();
	ok( 'the area at the end of the page has the round button, last of the buttons', await end.evaluate( ( n ) => {
		const all = [ ...n.querySelectorAll( '.elementor-add-new-section > *' ) ];
		return 1 === n.querySelectorAll( '.weeline-library-button' ).length && all.at( -2 ).matches( '.weeline-library-button' ) && all.at( -1 ).matches( '.elementor-add-section-drag-title' );
	} ) );
	ok( 'it is as large as Elementor’s, and has a name', await end.evaluate( ( n ) => {
		const [ own, ours ] = [ '.elementor-add-section-button', '.weeline-library-button' ].map( ( s ) => n.querySelector( s ).getBoundingClientRect() );
		return own.width === ours.width && own.height === ours.height && own.top === ours.top && 'Weeline Library' === n.querySelector( '.weeline-library-button' ).getAttribute( 'aria-label' );
	} ) );
	const start = await top();
	await select( 'cA' );
	await end.locator( '.weeline-library-button' ).click();
	await page.waitForSelector( '.weeline-library[open] [data-item="cards"]' );
	ok( 'the button opens the sections, for the end of the page, whatever is selected', /end of the page/.test( await foot() ), await foot() );
	await addCards();
	let now = await top();
	ok( 'the section is the last one', now.length === start.length + 1 && now.slice( 0, -1 ).join() === start.join(), JSON.stringify( now ) );

	await openBetween();
	await canvas.locator( '.elementor-add-section-inline .weeline-library-button' ).click();
	await page.waitForSelector( '.weeline-library[open] [data-item="cards"]' );
	ok( 'between two sections: it says before which', /Goes before: /.test( await foot() ), await foot() );
	await addCards();
	now = await top();
	ok( 'the section is between them', 'cA' === now[ 0 ] && 'cB' === now[ 2 ] && now.length === start.length + 2, JSON.stringify( now ) );
	ok( 'and the area has closed', 0 === await canvas.locator( '.elementor-add-section-inline' ).count() );

	// The slots of a nested widget.
	const slot = await page.evaluate( () => {
		const made = window.$e.run( 'document/elements/create', { container: window.elementor.getContainer( 'cB' ), model: { elType: 'widget', widgetType: 'nested-tabs' }, options: { edit: false } } );
		return made?.children?.[ 0 ]?.id || '';
	} );
	if ( slot ) {
		const inSlot = canvas.locator( `[data-id="${ slot }"] .weeline-library-button` );
		await inSlot.waitFor();
		await inSlot.click();
		await page.waitForSelector( '.weeline-library[open] [data-item="cards"]' );
		ok( 'an empty tab has the button: a section goes in it', /Goes in: /.test( await foot() ), await foot() );
		await addCards();
		ok( 'the section is in the tab', 1 === await page.evaluate( ( id ) => window.elementor.getContainer( id ).children.length, slot ) );
	} else ok( 'an empty tab has the button', false, 'no nested tabs widget' );

	await end.locator( '.elementor-add-section-inner' ).click( { button: 'right', position: { x: 12, y: 12 } } );
	await page.waitForTimeout( 300 );
	const areaRows = await menuRows( '-weeline' );
	ok( 'right-click on the empty area: Weeline’s rows', 'Add container with motion|Add from Weeline Library…|Import section…' === areaRows.join( '|' ), JSON.stringify( areaRows ) );
	await page.locator( '.elementor-context-menu-list__item-weeline_library:visible' ).click();
	await page.waitForSelector( '.weeline-library[open]' );
	ok( 'Add from Weeline Library… opens it for that place', /end of the page/.test( await foot() ), await foot() );
	await page.keyboard.press( 'Escape' );
	const before2 = await top();
	await end.locator( '.elementor-add-section-inner' ).click( { button: 'right', position: { x: 12, y: 12 } } );
	await page.locator( '.elementor-context-menu-list__item-weeline_add_container:visible' ).click();
	await page.waitForTimeout( 700 );
	now = await top();
	ok( 'Add container with motion: one more container, selected, and the panel is open on it', now.length === before2.length + 1 && await page.evaluate( ( id ) => ! document.querySelector( '.weeline-panel' ).hidden && id === window.elementor.selection.getElements()[ 0 ]?.id, now.at( -1 ) ), JSON.stringify( now ) );
	await page.evaluate( () => window.weeline.panel.close() );
	await canvas.locator( `[data-id="${ now.at( -1 ) }"] .elementor-first-add` ).click( { button: 'right' } );
	await page.waitForTimeout( 300 );
	const emptyRows = await menuRows( '-weeline' );
	ok( 'right-click on an empty container: Add motion effect', 'Add motion effect|More motion actions…' === emptyRows.join( '|' ), JSON.stringify( emptyRows ) );
	await page.keyboard.press( 'Escape' );
	await page.evaluate( () => window.$e.run( 'document/history/undo' ) );
	await page.waitForTimeout( 500 );
	ok( 'one undo takes the container away', ( await top() ).length === before2.length, JSON.stringify( await top() ) );

	// ── an element's menu ──
	const view = page.viewportSize();
	await page.setViewportSize( { width: view.width, height: 460 } );
	await canvas.locator( '[data-id="aH"]' ).click( { button: 'right', position: { x: 30, y: 8 } } );
	await page.waitForTimeout( 300 );
	const long = await page.evaluate( () => {
		const box = [ ...document.querySelectorAll( '.elementor-context-menu' ) ].find( ( n ) => n.offsetParent );
		const last = box.querySelector( '.elementor-context-menu-list__item-delete' );
		last.scrollIntoView( { block: 'nearest' } );
		const [ b, r ] = [ box.getBoundingClientRect(), last.getBoundingClientRect() ];
		return { weeline: box.querySelectorAll( '[class*="item-weeline"]' ).length, top: b.top, bottom: b.bottom, last: r.bottom, high: window.innerHeight };
	} );
	ok( 'an element’s menu has two Weeline rows', 2 === long.weeline, JSON.stringify( long ) );
	ok( 'in a short window its Delete can be reached', long.top >= 0 && long.bottom <= long.high && long.last <= long.bottom + 1, JSON.stringify( long ) );
	await page.keyboard.press( 'Escape' );
	await page.setViewportSize( view );

	// ── the service down ──
	down = true;
	forget();
	await openEditor();
	await page.evaluate( () => window.weeline.panel.open() );
	await page.click( '.weeline-panel [aria-label="Library"]' );
	await page.waitForSelector( '.weeline-library__state [class*="primary"]' );
	ok( 'the service down: it says so', /could not be reached/.test( await page.locator( '.weeline-library__state' ).innerText() ) );
	down = false;
	forget();
	await page.click( '.weeline-library__state button' );
	await page.waitForSelector( '.weeline-library__card h3' );
	ok( 'Try again: the library is there', ( await shown() ).length > 0 );

	ok( 'no page errors', 0 === errors.length, errors.join( ' | ' ) );
} catch ( e ) {
	ok( 'the run got to its end', false, e.message );
} finally {
	await browser.close();
	cleanup();
	forget();
	server.close();
}
console.log( fail ? `\n${ fail } failed` : '\nall passed' );
process.exit( fail ? 1 : 0 );
