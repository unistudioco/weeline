#!/usr/bin/env node
/**
 * Motion panel tests: the floating Motion panel in a real Elementor editor,
 * on the dev site (bin/dev-site.sh).
 *
 *     node tests/editor/run.mjs                    # all tests
 *     node tests/editor/run.mjs eye paste          # tests whose name contains a word
 *     node tests/editor/run.mjs --shots <dir>      # also save screenshots of the
 *                                                  # panel, light and dark (and the
 *                                                  # whole editor when a test fails)
 *
 * The site comes from .dev.env or the environment (tests/browser/lib.mjs: WEELINE_URL,
 * WEELINE_WP_PATH, WEELINE_MYSQL_SOCKET for a Local site, WEELINE_ADMIN; without a
 * password the login is a WP-CLI cookie session). Before it starts the run reads user 1's
 * meta and the options; at the end it restores the user meta it changed (Elementor's UI
 * theme) and lists the options that changed. The run activates the test-only pro-probe plugin
 * (tests/editor/pro-probe: what Weeline Pro will do, through the panel's
 * extension points only), makes a draft page holding the fixture below, and
 * removes both at the end. Every test starts from the fixture, put back with
 * history off (so a test's undo only reaches its own steps).
 *
 * Ported from ns-framework scripts/motion-parity/editor.mjs (@62ac893): its
 * free panel tests (right-click menu, typed Duration, the listbox, tooltips,
 * the Preset list, field borders, the Timeline's Trigger words). Its Tracks,
 * Keyframes, Clips and Graph tests are Weeline Pro's; its free dock tests
 * (the dock opens, a row per child, play, scrub, select both ways) are in the
 * Dock section, with new ones (the Timeline's own settings, the probe's dock
 * part, tool, menu item and mode, and the dock with no probe loaded). New here: ⌥M and the summary button, add / edit / remove, the
 * eye, copy / paste, Live Preview, Motion presets, the easing picture, the
 * pro-probe's kind, row and view, a late registration, and the Pro teasers;
 * the canvas (an entrance plays when added and when changed, Live Preview
 * and the eye stop it), the conflicts explainer's lines and tab marks, the
 * probe's conflict rule and canvas attribute, and the PHP ↔ canvas parity
 * of every free attribute (a second draft page holds its cases).
 *
 * The dock's editing tools (Q-021b) are the "Dock editing" tests: dragging a
 * bar and its grips, the stagger grip, magnets, picking rows and aligning
 * them, copy / paste of a part and of a Timeline's timing, markers, the A-B
 * range, the keyboard, what is saved and what the page then plays, and the
 * probe's drag / commit / copy seams.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// The shared harness: the site, WP-CLI (with a Local site's MySQL socket), Chromium, the login
// (a WP-CLI cookie session, or WEELINE_ADMIN) and the clean-up of that session.
import { SITE, WP_PATH, OUT as ROOT_OUT, wp, launch, login, cleanup } from '../browser/lib.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const args = process.argv.slice( 2 );
const shotsAt = args.indexOf( '--shots' );
const SHOTS = shotsAt > -1 ? path.resolve( args[ shotsAt + 1 ] ) : '';
const filters = args.filter( ( a, i ) => ! ( shotsAt > -1 && ( i === shotsAt || i === shotsAt + 1 ) ) );

if ( ! WP_PATH ) {
	console.error( 'No dev site: run bin/dev-site.sh first (it writes .dev.env).' );
	process.exit( 2 );
}

// ── The fixture ──────────────────────────────────────────────────────────────

const BOX = 'a100001'; // a Container with no motion
const HEAD = 'a100002'; // Heading: Reveal, Fade Up
const PLAIN = 'a100003'; // Heading: no motion
const BTN = 'a100004'; // Button: Reveal, Blur In
const TL = 'a100005'; // a Timeline Container
const CHILD = 'a100006'; // Heading in the Timeline: Reveal, Fade
const DOCK = 'a100007'; // a Timeline of three children, for the dock
const DA = 'a100008'; // starts at 0, 1s
const DB = 'a100009'; // starts at 0.8, 0.5s
const DC = 'a100010'; // starts at 1.5, 1s, then loops
const DRAW = 'a100011'; // HTML widget holding an inline SVG: a stroked path and a fill-only circle
const DIMG = 'a100012'; // HTML widget holding an <img src="….svg"> and no inline SVG
const DT = 'a100013'; // a Timeline with SVG Draw children (Q-077, D-54)
const DT1 = 'a100014'; // Heading: Reveal, Fade, 0 → 1s
const DT2 = 'a100015'; // HTML SVG: Reveal at 0.5 for 0.5s, and a Draw 0.25s after its In, 1.5s long
const DT3 = 'a100016'; // HTML SVG with only a Draw: 1s after the Timeline's start, 1s long

const heading = ( id, title, settings = {} ) => ( { id, elType: 'widget', widgetType: 'heading', isInner: false, settings: Object.assign( { title }, settings ), elements: [] } );
const svgBox = ( id, title, html ) => ( { id, elType: 'widget', widgetType: 'html', isInner: false, settings: { _title: title, html }, elements: [] } );
const SVG_ART = ( n ) => `<svg viewBox="0 0 100 100" width="80" height="80"><path class="t${ n }" d="M10 10 L90 10 L90 90" fill="none" stroke="#2857f3" stroke-width="6"/></svg>`;
const drawBox = ( id, title, n, settings ) => ( { id, elType: 'widget', widgetType: 'html', isInner: false, settings: Object.assign( { _title: title, html: SVG_ART( n ) }, settings ), elements: [] } );
const FIXTURE = [
	{ id: BOX, elType: 'container', isInner: false, settings: { _title: 'Box' }, elements: [
		heading( HEAD, 'Motion heading', { weeline_type: 'reveal', weeline_effect: 'fade-up' } ),
		heading( PLAIN, 'Plain heading' ),
		{ id: BTN, elType: 'widget', widgetType: 'button', isInner: false, settings: { text: 'Motion button', weeline_type: 'reveal', weeline_effect: 'blur-in' }, elements: [] },
	] },
	{ id: TL, elType: 'container', isInner: false, settings: { _title: 'Sequence box', weeline_type: 'timeline' }, elements: [
		heading( CHILD, 'Timeline child', { weeline_type: 'reveal', weeline_effect: 'fade' } ),
	] },
	{ id: DOCK, elType: 'container', isInner: false, settings: { _title: 'Dock sequence', weeline_type: 'timeline' }, elements: [
		heading( DA, 'Dock A', { weeline_type: 'reveal', weeline_effect: 'fade', weeline_duration: 1 } ),
		heading( DB, 'Dock B', { weeline_type: 'reveal', weeline_effect: 'fade', weeline_duration: 0.5, weeline_position: '0.8' } ),
		heading( DC, 'Dock C', { weeline_type: 'reveal', weeline_effect: 'fade', weeline_duration: 1, weeline_position: '1.5', weeline_loop_on: 'yes', weeline_loop: 'float' } ),
	] },
	svgBox( DRAW, 'Draw box', '<svg viewBox="0 0 100 100" width="120" height="120"><path d="M10 10 L90 10 L90 90" fill="none" stroke="#fff" stroke-width="4"/><circle cx="50" cy="50" r="20" fill="#f00" stroke="none"/></svg>' ),
	svgBox( DIMG, 'Image box', '<img src="/wp-admin/images/wordpress-logo.svg" width="40" height="40" alt="">' ),
	{ id: DT, elType: 'container', isInner: false, settings: { _title: 'Draw sequence', weeline_type: 'timeline' }, elements: [
		heading( DT1, 'Draw title', { weeline_type: 'reveal', weeline_effect: 'fade', weeline_duration: 1 } ),
		drawBox( DT2, 'Drawn logo', 2, { weeline_type: 'reveal', weeline_effect: 'fade', weeline_duration: 0.5, weeline_position: '0.5', weeline_draw: 'yes', weeline_draw_dir: 'in', weeline_draw_duration: 1.5, weeline_draw_delay: 0.25, weeline_draw_ease: 'smooth' } ),
		drawBox( DT3, 'Drawn mark', 3, { weeline_draw: 'yes', weeline_draw_dir: 'in', weeline_draw_duration: 1, weeline_draw_delay: 1, weeline_draw_ease: 'linear' } ),
	] },
];

// ── plumbing ─────────────────────────────────────────────────────────────────

const tests = [];
const test = ( name, fn ) => tests.push( { name, fn } );
let page;
let ctx;
let pageId = 0;

class Fail extends Error {}
const ok = ( cond, what ) => {
	if ( ! cond ) throw new Fail( what );
};
const eq = ( actual, expected, what ) => ok( JSON.stringify( actual ) === JSON.stringify( expected ), `${ what }: expected ${ JSON.stringify( expected ) }, got ${ JSON.stringify( actual ) }` );

/** Poll `fn` in the page until it returns something truthy. */
async function until( fn, what, arg, timeout = 6000 ) {
	const t0 = Date.now();
	let last;
	while ( Date.now() - t0 < timeout ) {
		last = await page.evaluate( fn, arg );
		if ( last ) return last;
		await page.waitForTimeout( 100 );
	}
	throw new Fail( `timed out waiting for ${ what } (last: ${ JSON.stringify( last ) })` );
}

const pause = ( ms ) => page.waitForTimeout( ms );
/** A Pro entry is aria-disabled (it is not an effect you can add) yet opens its line: Playwright would not press it without this. */
const FORCE = { force: true };
/**
 * Undo the last step. Elementor closes a settings command's history step
 * after a short debounce, so an undo straight after an edit would undo the
 * step before it: wait that out first.
 */
const undo = async () => {
	await pause( 1200 );
	await page.evaluate( () => {
		$e.run( 'document/history/undo' );
	} );
};
const setting = ( id, key ) => page.evaluate( ( [ i, k ] ) => elementor.getContainer( i ).settings.get( k ), [ id, key ] );
// Never hand an Elementor command's result back from evaluate(): some are
// promises that settle late or never, and evaluate() has no time limit.
const setSettings = ( id, settings ) => page.evaluate( ( [ i, s ] ) => {
	$e.run( 'document/elements/settings', { container: elementor.getContainer( i ), settings: s, options: { external: true } } );
}, [ id, settings ] );
const select = ( id ) => page.evaluate( ( i ) => {
	$e.run( 'document/elements/select', { container: elementor.getContainer( i ) } );
}, id );
const panel = ( body, arg ) => page.evaluate( ( [ b, a ] ) => ( new Function( 'd', 'a', b ) )( Alpine.$data( document.querySelector( '.weeline-panel' ) ), a ), [ body, arg ] );
const view = () => panel( 'return d.view;' );
const shown = () => page.evaluate( () => {
	const r = document.querySelector( '.weeline-panel' );
	return !! r && ! r.hidden && r.getBoundingClientRect().width > 0;
} );
const menuOpen = () => page.evaluate( () => {
	const m = document.querySelector( '.weeline-panel__menu' );
	return !! m && 'none' !== getComputedStyle( m ).display;
} );
const menuItems = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__menu .weeline-panel__opt' ) ].map( ( o ) => o.textContent.trim() ) );
const listed = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__effect' ) ].map( ( e ) => ( e.classList.contains( 'is-off' ) ? 'off:' : '' ) + e.querySelector( '.weeline-panel__item-name' ).textContent.trim() ) );
/** The effects list; the panel redraws on the next frame after a change, so give it a moment to match. */
async function effectNames( expected ) {
	if ( undefined === expected ) return listed();
	for ( let i = 0; i < 20; i++ ) {
		const now = await listed();
		if ( JSON.stringify( now ) === JSON.stringify( expected ) ) return now;
		await page.waitForTimeout( 100 );
	}
	return listed();
}

/**
 * The Add list as drawn: each group (its heading, '' for the top) with its
 * entries by name; a dimmed Pro entry reads "pro:Name".
 */
const addList = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__body > .weeline-panel__group' ) ].map( ( g ) => ( {
	head: g.querySelector( '.weeline-panel__group-head' )?.textContent.trim() || '',
	items: [ ...g.querySelectorAll( '.weeline-panel__entry' ) ].map( ( e ) => ( e.classList.contains( 'weeline-panel__teaser' ) ? 'pro:' : '' ) + e.querySelector( '.weeline-panel__item-name' ).textContent.trim() ),
} ) ) );
/** The free entries of one Add group. */
const addGroup = async ( head ) => ( ( await addList() ).find( ( g ) => g.head === head )?.items || [] ).filter( ( n ) => ! n.startsWith( 'pro:' ) );

/** Select an element, wait for its controls, open the panel (on an effect, when named). */
async function openPanel( id, effect ) {
	await select( id );
	// Elementor fills an element's controls as its panel opens; the Motion
	// panel reads them, so it waits for them as a person's press would.
	await until( ( i ) => {
		const c = elementor.getContainer( i );
		return ( elementor.selection.getElements()[ 0 ] || {} ).id === i && !! ( c.settings.controls || {} ).weeline_type;
	}, 'the selection and its controls', id );
	await page.evaluate( ( e ) => window.weeline.panel.open( undefined, e ), effect );
	await until( () => {
		const r = document.querySelector( '.weeline-panel' );
		return r && ! r.hidden && r.getBoundingClientRect().width > 0;
	}, 'the Motion panel' );
}

async function shot( name, locator ) {
	if ( ! SHOTS ) return;
	const box = await page.locator( locator ).first().boundingBox();
	if ( ! box ) return;
	const theme = await page.evaluate( () => document.querySelector( '.weeline-panel' )?.getAttribute( 'data-theme' ) || 'dark' );
	await page.screenshot( { path: path.join( SHOTS, `${ name }-${ theme }.png` ), clip: { x: Math.max( 0, box.x - 6 ), y: Math.max( 0, box.y - 6 ), width: box.width + 12, height: Math.min( box.height + 12, 1000 - box.y ) } } );
}

/**
 * The fixture, exactly as above, with nothing to undo: put in (or back) with
 * history off. An undo of every change would not do — some panel writes are
 * merged into one history step, others not — so a test could inherit the
 * last one's changes.
 */
async function load() {
	await page.evaluate( ( [ els, ids ] ) => {
		const doc = elementor.documents.getCurrent();
		doc.history.setActive( false );
		ids.forEach( ( id ) => {
			const c = elementor.getContainer( id );
			if ( c ) $e.run( 'document/elements/delete', { container: c } );
		} );
		els.forEach( ( model, at ) => $e.run( 'document/elements/create', { container: elementor.getPreviewContainer(), model: JSON.parse( JSON.stringify( model ) ), options: { at } } ) );
		doc.history.setActive( true );
	}, [ FIXTURE, FIXTURE.map( ( e ) => e.id ) ] );
	await until( ( ids ) => ids.every( ( i ) => elementor.getContainer( i ) ), 'the fixture', [ BOX, HEAD, PLAIN, BTN, TL, CHILD, DOCK, DA, DB, DC, DRAW, DIMG, DT, DT1, DT2, DT3 ], 20000 );
}

/** Back to the fixture as loaded, nothing open. */
async function reset() {
	// A failed test may have left a button or a key held down.
	await page.mouse.up().catch( () => {} );
	for ( const key of [ 'Shift', 'Alt', 'Control', 'Meta' ] ) await page.keyboard.up( key ).catch( () => {} );
	await page.keyboard.press( 'Escape' );
	await page.evaluate( () => {
		try {
			window.weeline.panel.close();
		} catch ( e ) { /* closed */ }
		localStorage.removeItem( 'weelinePanel' );
		localStorage.removeItem( 'weelineClipboard' );
		localStorage.removeItem( 'weelineDockClipboard' );
		localStorage.removeItem( 'weelineDockTiming' );
		try {
			elementorCommon.storage.remove( 'weelineClipboard' );
		} catch ( e ) { /* none */ }
		$e.run( 'document/elements/deselect-all' );
	} );
	await load();
	await pause( 600 );
}

async function setTheme( theme ) {
	await page.evaluate( ( t ) => elementor.settings.editorPreferences.model.set( 'ui_theme', t ), theme );
	await until( ( t ) => document.querySelector( '.weeline-panel' )?.getAttribute( 'data-theme' ) === t, `the ${ theme } theme`, theme );
}

/** Open the editor on the test page and wait until it, Weeline and the probe are there. */
async function openEditor() {
	await page.goto( `${ SITE }/wp-admin/post.php?post=${ pageId }&action=elementor`, { timeout: 180000 } );
	await page.waitForFunction( () => window.elementor && elementor.getPreviewContainer && elementor.getPreviewContainer() && document.querySelector( '.weeline-panel' ) && window.weelineProbe?.ready, null, { timeout: 180000 } );
	// Elementor loads its widgets' controls after the editor opens; a widget
	// made before then has none at all (an empty panel), so wait for them.
	await until( ( list ) => list.every( ( t ) => Object.keys( ( elementor.widgetsCache[ t ] || {} ).controls || {} ).length ), 'the widgets’ controls', [ 'heading', 'button', 'html' ], 60000 );
	// The page is on Elementor Canvas (see the set-up): no theme above the fixture.
	await until( () => document.getElementById( 'elementor-preview-iframe' )?.contentDocument?.body?.classList.contains( 'elementor-template-canvas' ), 'the Elementor Canvas template', null, 20000 );
	// On a slow site Elementor's loading screen still covers the editor here,
	// and takes every press meant for the panel or the dock.
	await until( () => {
		const screen = document.getElementById( 'elementor-loading' );
		return ! screen || 'none' === getComputedStyle( screen ).display;
	}, 'Elementor’s loading screen to go', null, 60000 );
}

/** Save the document as a draft and wait for it. */
async function saveDraft() {
	await page.evaluate( () => {
		$e.run( 'document/save/draft' );
	} );
	await until( () => ! elementor.saver.isSaving && ! elementor.documents.getCurrent().editor.isChanged, 'the save', null, 20000 );
}

/** The element's settings as stored in the page (server side). */
function stored( id ) {
	const data = JSON.parse( wp( 'post', 'meta', 'get', String( pageId ), '_elementor_data', '--format=json' ) );
	const all = typeof data === 'string' ? JSON.parse( data ) : data;
	const find = ( list ) => {
		for ( const el of list || [] ) {
			if ( el.id === id ) return el;
			const inner = find( el.elements );
			if ( inner ) return inner;
		}
		return null;
	};
	return find( all )?.settings || null;
}

// ── Opening the panel ───────────────────────────────────────────────────────

test( 'Open: ⌥M opens and closes the panel, from the editor and from the canvas', async () => {
	await select( HEAD );
	await until( ( i ) => ( elementor.getContainer( i ).settings.controls || {} ).weeline_type, 'controls', HEAD );
	await page.locator( '#elementor-panel' ).click( { position: { x: 150, y: 10 } } ).catch( () => {} );
	await page.keyboard.press( 'Alt+KeyM' );
	await until( () => {
		const r = document.querySelector( '.weeline-panel' );
		return r && ! r.hidden;
	}, 'the panel after ⌥M' );
	eq( await effectNames( [ 'Fade Up' ] ), [ 'Fade Up' ], 'the Heading’s effects' );
	await page.keyboard.press( 'Alt+KeyM' );
	await until( () => document.querySelector( '.weeline-panel' ).hidden, 'the panel closed by ⌥M' );
	// In the canvas: the key is heard there too.
	await page.frameLocator( '#elementor-preview-iframe' ).locator( `.elementor-element-${ HEAD }` ).click();
	await page.keyboard.press( 'Alt+KeyM' );
	await until( () => ! document.querySelector( '.weeline-panel' ).hidden, 'the panel after ⌥M in the canvas' );
} );

test( 'Open: the summary in Elementor’s panel names the effects, folds the controls and opens the panel', async () => {
	await select( HEAD );
	await page.evaluate( ( i ) => {
		const c = elementor.getContainer( i );
		$e.run( 'panel/editor/open', { model: c.model, view: c.view } );
		const p = elementor.getPanelView().getCurrentPageView();
		p.activateTab( 'advanced' );
		p.activateSection( 'weeline_section_motion' );
		p.render();
	}, HEAD );
	const list = await until( () => document.querySelector( '#elementor-panel .weeline-panel-summary__list' )?.textContent.trim(), 'the summary' );
	eq( list, 'Fade Up', 'the summary’s list' );
	ok( await page.evaluate( () => !! document.querySelector( '#elementor-panel .weeline-panel-folded' ) ), 'folded by default' );
	ok( await page.evaluate( () => 'none' === getComputedStyle( document.querySelector( '#elementor-panel .elementor-control-weeline_type' ) ).display ), 'the controls are folded away' );
	await page.locator( '#elementor-panel .weeline-panel-summary__more' ).click();
	ok( await page.evaluate( () => 'none' !== getComputedStyle( document.querySelector( '#elementor-panel .elementor-control-weeline_type' ) ).display ), '“Show all controls” unfolds' );
	ok( await page.evaluate( () => ! [ ...document.querySelectorAll( '#elementor-panel .elementor-control-weeline_warn_entrance' ) ].some( ( n ) => n.getBoundingClientRect().height > 0 ) ), 'the empty warning slot takes no room' );
	await page.locator( '#elementor-panel .weeline-panel-summary__open' ).click();
	await until( () => ! document.querySelector( '.weeline-panel' ).hidden, 'the panel from the summary' );
	await page.evaluate( () => localStorage.removeItem( 'weelineFolded' ) );
} );

test( 'Open: the right-click menu’s Weeline group opens the element’s effects', async () => {
	await select( HEAD );
	const frame = page.frameLocator( '#elementor-preview-iframe' );
	await frame.locator( `.elementor-element-${ HEAD }` ).click( { button: 'right', position: { x: 40, y: 10 } } );
	const items = await until( () => {
		const list = [ ...document.querySelectorAll( '.elementor-context-menu-list__group-weeline .elementor-context-menu-list__item' ) ];
		return list.length && list.map( ( n ) => n.textContent.trim() );
	}, 'the Weeline group' );
	ok( items.length === 2 && /Edit motion effect/.test( items[ 0 ] ) && /More motion actions/.test( items[ 1 ] ), 'two rows, so Elementor’s own stay in view: ' + items.join( ', ' ) );
	await page.locator( '.elementor-context-menu-list__item-weeline_more' ).click();
	const more = await until( () => {
		const list = [ ...document.querySelectorAll( '.weeline-dock-menu .weeline-dock-menu__label' ) ];
		return list.length && list.map( ( n ) => n.textContent.trim() );
	}, 'the second menu' );
	eq( more, [ 'Copy effects', 'Paste effects', 'Remove effects', 'Export motion', 'Import motion or section…' ], 'More motion actions… opens the rest' );
	await shot( 'menu-more', '.weeline-dock-menu' );
	await page.keyboard.press( 'Escape' );
	ok( await page.evaluate( () => ! document.querySelector( '.weeline-dock-menu' ) ), 'Escape closes it' );
	await frame.locator( `.elementor-element-${ HEAD }` ).click( { button: 'right', position: { x: 40, y: 10 } } );
	await page.locator( '.elementor-context-menu-list__item-weeline_add' ).click();
	await until( () => document.querySelectorAll( '.weeline-panel__effect' ).length, 'the effects list' );
	await shot( 'panel-list', '.weeline-panel' );
} );

// ── Editing ────────────────────────────────────────────────────────────────

test( 'Edit: Add effect › Fade in adds an entrance, its editor opens, Remove takes it off', async () => {
	await openPanel( PLAIN );
	eq( await effectNames( [] ), [], 'no effects yet' );
	await page.locator( '.weeline-panel__empty .weeline-panel__primary' ).click();
	await until( () => 'add' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the Add list' );
	const groups = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__group-head' ) ].map( ( n ) => n.textContent.trim() ) );
	ok( [ 'Appear & leave', 'Loop', 'Interaction', 'Scroll' ].every( ( g ) => groups.includes( g ) ), 'the Add groups: ' + groups.join( ', ' ) );
	eq( await addGroup( 'Sequence' ), [ 'Timeline' ], 'a widget cannot be a Timeline: it is listed under Sequence (Keyframes there is a dimmed Pro entry)' );
	const timelinePick = await page.evaluate( () => {
		const b = [ ...document.querySelectorAll( '.weeline-panel__pick' ) ].find( ( n ) => 'Timeline' === n.textContent.trim() );
		return b ? { disabled: b.disabled, why: b.title } : null;
	} );
	ok( timelinePick?.disabled && /^For Containers/.test( timelinePick.why ), 'dimmed, saying why (kind.elsewhere): ' + JSON.stringify( timelinePick ) );
	await shot( 'panel-add', '.weeline-panel' );
	await page.locator( '.weeline-panel__pick', { hasText: 'Fade in' } ).click();
	await until( ( i ) => 'reveal' === elementor.getContainer( i ).settings.get( 'weeline_type' ) && 'fade' === elementor.getContainer( i ).settings.get( 'weeline_effect' ), 'the entrance written', PLAIN );
	eq( await view(), 'edit', 'its editor opens' );
	await page.locator( '.weeline-panel__head .weeline-panel__btn[aria-label="Back to the effects"]' ).click();
	eq( await effectNames( [ 'Fade' ] ), [ 'Fade' ], 'listed' );
	// Its own undo step: Elementor merges quick edits of one element into one.
	await pause( 1200 );
	await page.locator( '.weeline-panel__remove' ).first().click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_type' ), 'the entrance removed', PLAIN );
	eq( await effectNames( [] ), [], 'gone from the list' );
	await undo();
	await until( ( i ) => 'reveal' === elementor.getContainer( i ).settings.get( 'weeline_type' ), 'one undo brings it back', PLAIN );
	// Taken off from outside the list while its editor is open (Elementor's panel,
	// undo, a paste): the panel goes back to the list, not to a half editor (Q-106 bug 1).
	await panel( 'd.edit( "appear" );' );
	eq( await view(), 'edit', 'its editor is open again' );
	await setSettings( PLAIN, { weeline_type: '' } );
	await until( () => 'list' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'back to the list when the effect goes away outside the panel' );
	eq( await effectNames( [] ), [], 'and the list is empty' );
} );

test( 'Edit: a typed Duration is written to the element', async () => {
	await openPanel( BTN, 'appear' );
	const dur = page.locator( '.weeline-panel__row', { hasText: 'Duration' } ).locator( 'input[type=text]' ).first();
	await dur.fill( '1.25' );
	await dur.press( 'Enter' );
	await until( ( i ) => 1.25 === Number( elementor.getContainer( i ).settings.get( 'weeline_duration' ) ), 'Duration 1.25', BTN );
	await shot( 'panel-edit', '.weeline-panel' );
} );

// Elementor gives a NUMBER control with no limit of its own `max: ''` (or
// `min: ''`); the row read that as 0 and stored every typed value as 0
// (owner's testing 2026-12-14: Customize's offsets, Sticky's Top Offset).
test( 'Edit: a number with no upper limit keeps what is typed (Sticky Top Offset)', async () => {
	const limit = await page.evaluate( () => elementor.widgetsCache.button.controls.weeline_sticky_offset.max );
	ok( '' === limit || undefined === limit || null === limit, `the control has no max of its own (got ${ JSON.stringify( limit ) })` );
	await page.evaluate( ( i ) => window.weeline.editor.write( elementor.getContainer( i ), { weeline_sticky: 'yes' } ), BTN );
	await openPanel( BTN, 'sticky' );
	const offset = page.locator( '.weeline-panel input[aria-label^="Top Offset"]' ).first();
	await offset.fill( '120' );
	await offset.press( 'Enter' );
	await until( ( i ) => 120 === Number( elementor.getContainer( i ).settings.get( 'weeline_sticky_offset' ) ), 'Top Offset 120', BTN );
	ok( '120' === await offset.inputValue(), 'the field still shows 120' );
	// The lower limit still holds.
	await offset.fill( '-5' );
	await offset.press( 'Enter' );
	await until( ( i ) => 0 === Number( elementor.getContainer( i ).settings.get( 'weeline_sticky_offset' ) ), 'Top Offset clamped to 0', BTN );
} );

test( 'Open: a view opening shows no tooltip for the button it focuses; Tab still does', async () => {
	// The panel focuses a view's first button; after a key press that focus is
	// :focus-visible, and the first tile's name popped up (owner, 2026-12-06).
	await page.evaluate( () => window.weeline.panel.go( 'list' ) );
	await page.keyboard.press( 'Shift' );
	await openPanel( HEAD, 'appear' );
	await page.waitForTimeout( 700 );
	const focus = await page.evaluate( () => {
		const a = document.activeElement;
		return { body: !! a?.closest?.( '.weeline-panel__body' ), visible: !! a?.matches?.( ':focus-visible' ) };
	} );
	eq( focus, { body: true, visible: true }, 'the view focused its first control, as :focus-visible' );
	const shown = () => page.evaluate( () => {
		const tip = document.getElementById( 'weeline-panel-tip' );
		return !! tip && 'none' !== getComputedStyle( tip ).display && !! tip.textContent.trim();
	} );
	ok( ! await shown(), 'no tooltip for the focus the panel moved' );
	// The same quiet focus on a named button (Pro's first tile has a name).
	await page.evaluate( () => {
		const root = document.querySelector( '.weeline-panel' );
		const named = root.querySelector( '.weeline-panel__head [title], .weeline-panel__head [data-weeline-tip]' );
		root.dataset.weelineQuietFocus = '1';
		named.focus();
		delete root.dataset.weelineQuietFocus;
	} );
	await page.waitForTimeout( 500 );
	ok( ! await shown(), 'no tooltip for a named button the panel focused' );
	await page.evaluate( () => document.querySelector( '.weeline-panel__body button, .weeline-panel__body select, .weeline-panel__body input' )?.focus() );
	// A person's Shift+Tab: back to the head's named buttons, whose tip shows.
	for ( let i = 0; i < 6 && ! await shown(); i++ ) {
		await page.keyboard.press( 'Shift+Tab' );
		await page.waitForTimeout( 400 );
	}
	ok( await shown(), 'Tab onto a named button shows its tooltip' );
	await page.evaluate( () => window.weeline.panel.go( 'list' ) );
} );

test( 'Edit: a slider writes a plain value; the element takes the next write too', async () => {
	// Elementor's slider value carries `sizes: []`. Copied from the panel's
	// Alpine state it was a proxy that structuredClone() refused, and every
	// later write to the element failed (owner, 2026-12-06).
	await setSettings( BTN, { weeline_loop_on: 'yes', weeline_loop: 'pulse', weeline_loop_amount: { unit: 'px', size: 5, sizes: [] } } );
	await openPanel( BTN, 'loop' );
	const strength = page.locator( '.weeline-panel__row', { hasText: 'Strength' } ).locator( 'input[type=text]' ).first();
	await strength.fill( '7' );
	await strength.press( 'Enter' );
	await until( ( i ) => 7 === Number( elementor.getContainer( i ).settings.get( 'weeline_loop_amount' )?.size ), 'Strength 7', BTN );
	const clean = await page.evaluate( ( i ) => {
		try {
			structuredClone( elementor.getContainer( i ).settings.get( 'weeline_loop_amount' ) );
			return true;
		} catch ( e ) {
			return false;
		}
	}, BTN );
	ok( clean, 'the slider value is plain (structuredClone takes it)' );
	const cycle = page.locator( '.weeline-panel__row', { hasText: 'Cycle' } ).locator( 'input[type=text]' ).first();
	await cycle.fill( '2.5' );
	await cycle.press( 'Enter' );
	await until( ( i ) => 2.5 === Number( elementor.getContainer( i ).settings.get( 'weeline_loop_duration' ) ), 'the next write: Cycle 2.5', BTN );
	await setSettings( BTN, { weeline_loop_on: '', weeline_loop: '', weeline_loop_amount: { unit: 'px', size: 5, sizes: [] }, weeline_loop_duration: '' } );
} );

test( 'Edit: Text Effects switches the entrance to Split Text with a stagger; Stagger opens its own controls', async () => {
	await openPanel( HEAD, 'appear' );
	const row = page.locator( '.weeline-panel__row', { hasText: 'Text Effects' } );
	await row.locator( '.weeline-panel__select' ).click();
	await page.locator( '.weeline-panel__menu .weeline-panel__opt-text:text-is("Words")' ).click();
	await until( ( i ) => {
		const s = elementor.getContainer( i ).settings;
		return 'split' === s.get( 'weeline_type' ) && 'words' === s.get( 'weeline_split_by' ) && 'yes' === s.get( 'weeline_stagger' ) && 0.15 === Number( s.get( 'weeline_stagger_duration' ) );
	}, 'Split Text by words, staggered 0.15s', HEAD );
	await page.locator( '.weeline-panel__row', { hasText: 'Stagger' } ).locator( '.weeline-panel__btn--box' ).click();
	await until( () => 'pop' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the Stagger view' );
	const gap = page.locator( '.weeline-panel__row', { hasText: 'Gap' } ).locator( 'input[type=text]' ).first();
	await gap.fill( '0.3' );
	await gap.press( 'Enter' );
	await until( ( i ) => 0.3 === Number( elementor.getContainer( i ).settings.get( 'weeline_stagger_duration' ) ), 'Gap 0.3', HEAD );
} );

test( 'Canvas: Split Text on a classic heading splits only its text, and typing into the heading still edits it (Q-138)', async () => {
	await setSettings( HEAD, { weeline_type: 'split', weeline_split_by: 'words', weeline_stagger: 'yes', weeline_stagger_duration: 0.05 } );
	await until( () => {
		const d = document.getElementById( 'elementor-preview-iframe' ).contentWindow.document;
		return d.querySelectorAll( '.elementor-element-a100002 .weeline-split-word' ).length > 1;
	}, 'the heading split into words' );
	const look = await inCanvas( `
		const el = w.document.querySelector( '.elementor-element-' + a );
		const h = el.querySelector( '.elementor-heading-title' );
		return {
			keys: el.querySelectorAll( '[data-elementor-setting-key="title"]' ).length,
			overlays: el.querySelectorAll( '.elementor-element-overlay' ).length,
			overlayOutside: !! el.querySelector( ':scope > .elementor-element-overlay' ),
			wordsInHeading: h ? h.querySelectorAll( '.weeline-split-word' ).length : 0,
			words: el.querySelectorAll( '.weeline-split-word' ).length,
		};`, HEAD );
	eq( look.keys, 1, 'one heading the inline editor writes to (no copy in the screen-reader text)' );
	eq( look.overlays, 1, 'Elementor’s overlay, once' );
	ok( look.overlayOutside, 'the overlay stays the wrapper’s own child, unsplit' );
	ok( look.words > 1 && look.words === look.wordsInHeading, `every word inside the heading (${ look.wordsInHeading } of ${ look.words })` );

	// Typing: select the heading, click into its text, type at the end.
	await select( HEAD );
	await pause( 800 );
	const frame = page.frameLocator( '#elementor-preview-iframe' );
	const title = frame.locator( `.elementor-element-${ HEAD } .elementor-heading-title` );
	await title.click();
	await pause( 400 );
	await page.keyboard.press( 'End' );
	await page.keyboard.type( ' typed' );
	await until( ( i ) => /typed/.test( String( elementor.getContainer( i ).settings.get( 'title' ) ) ), 'the typed word reaches the title setting', HEAD );
	const after = String( await setting( HEAD, 'title' ) );
	ok( ! /weeline-split|<span/.test( after ), `the title stays plain text (${ after.slice( 0, 120 ) })` );
} );

test( 'Edit: the easing view draws the chosen curve, read-only, and picks by name', async () => {
	await openPanel( HEAD, 'appear' );
	await page.locator( '.weeline-panel__row', { hasText: 'Easing' } ).locator( '.weeline-panel__btn--box' ).click();
	await until( () => 'ease' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the easing view' );
	const before = await page.locator( '.weeline-panel__graph-curve' ).getAttribute( 'd' );
	ok( before && before.length > 40, 'a curve is drawn' );
	eq( await page.locator( '.weeline-panel__graph circle' ).count(), 2, 'its two ends, no handles to drag' );
	eq( await page.locator( '.weeline-panel__ease input[aria-label="Bezier"], .weeline-panel__ease .weeline-panel__btn[aria-label="Mirror the curve"]' ).count(), 0, 'no Bezier field, no Mirror' );
	const curve = page.locator( '.weeline-panel__ease-rows .weeline-panel__row', { hasText: 'Ease' } ).first().locator( '.weeline-panel__select' );
	await curve.click();
	await page.locator( '.weeline-panel__menu .weeline-panel__opt-text:text-is("Overshoot")' ).click();
	await until( ( i ) => 'overshoot' === elementor.getContainer( i ).settings.get( 'weeline_ease' ), 'Overshoot written', HEAD );
	await page.waitForFunction( ( was ) => document.querySelector( '.weeline-panel__graph-curve' )?.getAttribute( 'd' ) !== was, before, { timeout: 3000 } ).catch( () => {} );
	const after = await page.locator( '.weeline-panel__graph-curve' ).getAttribute( 'd' );
	ok( after !== before, 'the picture follows the easing' );
	await page.locator( '.weeline-panel__tabs [role="tab"]', { hasText: 'Spring' } ).click();
	await until( ( i ) => /^spring-/.test( elementor.getContainer( i ).settings.get( 'weeline_ease' ) ), 'a spring written', HEAD );
	await page.locator( '.weeline-panel__tabs [role="tab"]', { hasText: 'Instant' } ).click();
	await until( ( i ) => 0 === Number( elementor.getContainer( i ).settings.get( 'weeline_duration' ) ), 'Instant: Duration 0', HEAD );
	await shot( 'panel-ease', '.weeline-panel' );
} );

test( 'Edit: Motion presets write a finished look in one step', async () => {
	await openPanel( PLAIN );
	await page.locator( '.weeline-panel__section-head .weeline-panel__btn[aria-label="Motion presets"]' ).click();
	await until( () => 'presets' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the presets' );
	const names = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__pick .weeline-panel__item-name' ) ].map( ( n ) => n.textContent.trim() ) );
	ok( ! names.includes( 'Parallax' ), 'no Pro preset in free: ' + names.join( ', ' ) );
	await page.locator( '.weeline-panel__pick', { hasText: 'Soft rise' } ).click();
	await until( ( i ) => {
		const s = elementor.getContainer( i ).settings;
		return 'reveal' === s.get( 'weeline_type' ) && 'fade-up' === s.get( 'weeline_effect' ) && 0.9 === Number( s.get( 'weeline_duration' ) ) && 'smooth' === s.get( 'weeline_ease' );
	}, 'Soft rise written', PLAIN );
	await undo();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_type' ) && 0.8 === Number( elementor.getContainer( i ).settings.get( 'weeline_duration' ) ), 'one undo takes the whole preset off (Duration back to its 0.8)', PLAIN );
} );

test( 'Eye: hides an effect without deleting it, and shows it again', async () => {
	await openPanel( HEAD );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await until( ( i ) => {
		const s = elementor.getContainer( i ).settings;
		return '' === s.get( 'weeline_type' ) && 'appear:reveal' === s.get( 'weeline_off' );
	}, 'switched off, remembered in weeline_off', HEAD );
	eq( await effectNames( [ 'off:Fade Up' ] ), [ 'off:Fade Up' ], 'still listed, as hidden' );
	eq( await setting( HEAD, 'weeline_effect' ), 'fade-up', 'its settings are kept' );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await until( ( i ) => {
		const s = elementor.getContainer( i ).settings;
		return 'reveal' === s.get( 'weeline_type' ) && '' === s.get( 'weeline_off' );
	}, 'back on', HEAD );
	eq( await effectNames( [ 'Fade Up' ] ), [ 'Fade Up' ], 'listed as on' );
} );

test( 'Clipboard: copy one element’s effects, paste them on another in one undo step', async () => {
	await openPanel( BTN );
	await setSettings( BTN, { weeline_duration: 1.7, weeline_loop_on: 'yes', weeline_loop: 'pulse' } );
	await page.locator( '.weeline-panel__copy' ).click();
	await until( () => window.weeline.clipboard.has(), 'the clipboard' );
	await openPanel( PLAIN );
	await page.locator( '.weeline-panel__paste' ).click();
	await until( ( i ) => {
		const s = elementor.getContainer( i ).settings;
		return 'reveal' === s.get( 'weeline_type' ) && 'blur-in' === s.get( 'weeline_effect' ) && 1.7 === Number( s.get( 'weeline_duration' ) ) && 'pulse' === s.get( 'weeline_loop' );
	}, 'the effects pasted', PLAIN );
	eq( await effectNames( [ 'Blur In', 'Pulse' ] ), [ 'Blur In', 'Pulse' ], 'the pasted effects' );
	await undo();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_type' ) && ! elementor.getContainer( i ).settings.get( 'weeline_loop_on' ), 'one undo', PLAIN );
	// The shortcuts: ⌥⇧V pastes onto the selection, ⌥⇧⌫ removes.
	await page.locator( '#elementor-panel' ).click( { position: { x: 150, y: 10 } } ).catch( () => {} );
	await page.keyboard.press( 'Alt+Shift+KeyV' );
	await until( ( i ) => 'reveal' === elementor.getContainer( i ).settings.get( 'weeline_type' ), '⌥⇧V', PLAIN );
	await page.keyboard.press( 'Alt+Shift+Backspace' );
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_type' ), '⌥⇧⌫', PLAIN );
} );

// ── Several elements at once (many.js) ──────────────────────────────────────

/** Select several elements and open the panel on them (on an effect, when named). */
async function openMany( ids, effect ) {
	await page.evaluate( ( list ) => list.forEach( ( i, at ) => $e.run( 'document/elements/select', { container: elementor.getContainer( i ), append: at > 0 } ) ), ids );
	await until( ( n ) => elementor.selection.getElements().length === n, 'the selection', ids.length );
	await page.evaluate( ( e ) => window.weeline.panel.open( undefined, e ), effect );
	await until( ( n ) => new RegExp( `^${ n } elements$` ).test( Alpine.$data( document.querySelector( '.weeline-panel' ) ).element ), 'the panel on them all', ids.length );
}
const settingsOf = ( ids, key ) => page.evaluate( ( [ list, k ] ) => list.map( ( i ) => elementor.getContainer( i ).settings.get( k ) ), [ ids, key ] );
/** Wait for one setting of several elements to read `values` (as text). */
const allRead = ( ids, key, values, what ) => until( ( [ list, k, v ] ) => JSON.stringify( list.map( ( i ) => String( elementor.getContainer( i ).settings.get( k ) ?? '' ) ) ) === JSON.stringify( v ), what, [ ids, key, values.map( String ) ] );
const manyRow = ( name ) => panel( 'const r = d.editGroups.flatMap( ( g ) => g.rows ).flatMap( ( r ) => ( r.type === "pair" ? [ r.a, r.b ] : [ r ] ) ).find( ( r ) => r.name === a ); return r ? { value: r.value, number: r.number ?? null, mixed: !! r.mixed, placeholder: r.placeholder ?? "" } : null;', name );
const typeIn = ( name, text ) => panel( 'const r = d.editGroups.flatMap( ( g ) => g.rows ).flatMap( ( r ) => ( r.type === "pair" ? [ r.a, r.b ] : [ r ] ) ).find( ( r ) => r.name === a[ 0 ] ); d.setNumber( r, a[ 1 ] );', [ name, text ] );

test( 'Several: the list says how many have an effect, and gives it to the rest in one undo step', async () => {
	await openMany( [ HEAD, PLAIN, BTN ] );
	eq( await page.locator( '.weeline-panel__title b' ).first().textContent(), '3 elements', 'the title' );
	eq( await effectNames( [ 'Appear' ] ), [ 'Appear' ], 'one line for an entrance they set differently' );
	eq( await page.locator( '.weeline-panel__item-meta' ).textContent(), '2 of 3', 'how many have it' );
	eq( ( await page.locator( '.weeline-panel__rest' ).textContent() ).trim(), 'Add to the other 1', 'the offer' );
	await shot( 'several-list', '.weeline-panel' );
	await page.locator( '.weeline-panel__rest' ).click();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_effect', [ 'fade-up', 'fade-up', 'blur-in' ], 'the first one’s entrance on the other' );
	eq( await settingsOf( [ PLAIN ], 'weeline_type' ), [ 'reveal' ], 'it is on' );
	await until( () => ! document.querySelector( '.weeline-panel__rest' ) && ! document.querySelector( '.weeline-panel__item-meta' ), 'nothing left to offer' );
	await undo();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_type', [ 'reveal', '', 'reveal' ], 'one undo' );
	// One element again: the panel is as it always was.
	await openPanel( HEAD );
	await until( () => 'Motion heading' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).element || 'Heading' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).element, 'the one element’s name' );
	eq( await effectNames( [ 'Fade Up' ] ), [ 'Fade Up' ], 'and its own effect' );
} );

test( 'Several: a value they do not share reads Mixed and is left alone; a new one goes to all, one undo step', async () => {
	await setSettings( HEAD, { weeline_duration: 1.2 } );
	// Its own undo step: Elementor joins changes made within a moment of each other.
	await pause( 1200 );
	await openMany( [ HEAD, PLAIN, BTN ], 'appear' );
	eq( await panel( 'return d.editCount;' ), '2 elements', 'the editor is for the two that have it' );
	ok( ( await manyRow( 'weeline_effect' ) )?.mixed, 'the Preset is Mixed' );
	const dur = await manyRow( 'weeline_duration' );
	ok( dur?.mixed && 'Mixed' === dur.placeholder && '' === dur.number, 'so is the Duration: ' + JSON.stringify( dur ) );
	await shot( 'several-mixed', '.weeline-panel' );
	await typeIn( 'weeline_duration', '' );
	eq( ( await settingsOf( [ HEAD ], 'weeline_duration' ) ).map( Number ), [ 1.2 ], 'leaving a Mixed field empty changes nothing' );
	await typeIn( 'weeline_duration', '1.4' );
	await allRead( [ HEAD, BTN ], 'weeline_duration', [ 1.4, 1.4 ], 'the Duration on both' );
	eq( await settingsOf( [ HEAD, BTN ], 'weeline_effect' ), [ 'fade-up', 'blur-in' ], 'their Presets are kept' );
	eq( await settingsOf( [ PLAIN ], 'weeline_type' ), [ '' ], 'the one without it still has none' );
	eq( ( await manyRow( 'weeline_duration' ) ).mixed, false, 'no longer Mixed' );
	await undo();
	await until( ( i ) => 1.2 === Number( elementor.getContainer( i ).settings.get( 'weeline_duration' ) ), 'one undo', HEAD );
	ok( 1.4 !== Number( ( await settingsOf( [ BTN ], 'weeline_duration' ) )[ 0 ] ), 'for both' );
} );

test( 'Several: an effect added goes to all; Gap starts them one after another, 0 together', async () => {
	await setSettings( HEAD, { weeline_type: '' } );
	await setSettings( BTN, { weeline_type: '' } );
	// Picked bottom first: the Gap still follows the page.
	await openMany( [ BTN, PLAIN, HEAD ] );
	await page.locator( '.weeline-panel__section-head .weeline-panel__btn' ).nth( 1 ).click();
	await until( () => 'add' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the Add list' );
	await page.locator( '.weeline-panel__entry', { hasText: 'Fade in' } ).first().click();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_type', [ 'reveal', 'reveal', 'reveal' ], 'the entrance on all three' );
	eq( ( await manyRow( '@gap' ) )?.number, 0, 'together at first' );
	await typeIn( '@gap', '0.14' );
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_delay', [ 0, 0.14, 0.28 ], 'the gap, in page order' );
	eq( ( await manyRow( '@gap' ) ).number, 0.14, 'the row reads it back' );
	await shot( 'several-gap', '.weeline-panel' );
	await typeIn( '@gap', '0' );
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_delay', [ 0, 0, 0 ], 'together again' );
} );

test( 'Several: in a Timeline the Gap sets Positions, and a new entrance starts them together', async () => {
	await until( ( i ) => ( elementor.getContainer( i ).view.el._weelineTimelineMap?.rows || [] ).length > 2, 'the Timeline’s map', DOCK );
	await openMany( [ DA, DB, DC ], 'appear' );
	ok( ( await manyRow( '@gap' ) ).mixed, '0, 0.8, 1.5 is no even gap' );
	await typeIn( '@gap', '0.2' );
	await allRead( [ DA, DB, DC ], 'weeline_position', [ '0', '0.2', '0.4' ], 'the Positions' );
	await undo();
	await allRead( [ DA, DB, DC ], 'weeline_position', [ '', '0.8', '1.5' ], 'one undo' );
	for ( const id of [ DB, DC ] ) await setSettings( id, { weeline_type: '', weeline_position: '', weeline_loop_on: '' } );
	await pause( 900 );
	await openMany( [ DB, DC ] );
	await page.locator( '.weeline-panel__section-head .weeline-panel__btn' ).nth( 1 ).click();
	await until( () => 'add' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the Add list' );
	await page.locator( '.weeline-panel__entry', { hasText: 'Fade in' } ).first().click();
	await allRead( [ DB, DC ], 'weeline_position', [ '1', '1' ], 'both after the one before them' );
} );

test( 'Several: the eye, Remove and Paste act on all, each in one undo step', async () => {
	await openMany( [ HEAD, PLAIN, BTN ] );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_off', [ 'appear:reveal', '', 'appear:reveal' ], 'hidden on both' );
	await until( () => document.querySelector( '.weeline-panel__effect.is-off' ), 'listed as hidden' );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_type', [ 'reveal', '', 'reveal' ], 'shown on both' );
	await page.locator( '.weeline-panel__remove' ).first().click();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_type', [ '', '', '' ], 'off all' );
	await undo();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_type', [ 'reveal', '', 'reveal' ], 'one undo' );
	await openPanel( DC );
	await page.locator( '.weeline-panel__copy' ).click();
	await until( () => window.weeline.clipboard.has(), 'the clipboard' );
	await openMany( [ HEAD, PLAIN, BTN ] );
	ok( await page.locator( '.weeline-panel__copy' ).isDisabled(), 'Copy is for one element' );
	await page.locator( '.weeline-panel__paste' ).click();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_loop', [ 'float', 'float', 'float' ], 'pasted on all' );
	await undo();
	await allRead( [ HEAD, PLAIN, BTN ], 'weeline_type', [ 'reveal', '', 'reveal' ], 'one undo of the paste' );
} );

test( 'Several: Weeline’s right-click entry keeps the selection it is pressed on', async () => {
	await openMany( [ HEAD, PLAIN ] );
	await page.evaluate( () => window.weeline.panel.close() );
	await page.frameLocator( '#elementor-preview-iframe' ).locator( `.elementor-element-${ PLAIN }` ).click( { button: 'right' } );
	const entry = page.locator( '.elementor-context-menu:visible .elementor-context-menu-list__item', { hasText: /effect|motion/i } ).first();
	await entry.waitFor( { timeout: 6000 } );
	await entry.click();
	await until( () => /^2 elements$/.test( Alpine.$data( document.querySelector( '.weeline-panel' ) ).element ), 'the panel on both' );
} );

test( 'Live Preview: the shared row switches weeline_editor_preview; Off on mobile is beside it', async () => {
	await openPanel( HEAD );
	const labels = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__shared .weeline-panel__label > span:first-child' ) ].map( ( n ) => n.textContent.trim() ) );
	eq( labels, [ 'Off on mobile', 'Live Preview' ], 'the shared rows' );
	const sw = page.locator( '.weeline-panel__shared .weeline-panel__row', { hasText: 'Live Preview' } ).locator( '.weeline-panel__switch' );
	eq( await sw.getAttribute( 'aria-checked' ), 'true', 'on by default' );
	await sw.click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_editor_preview' ), 'switched off', HEAD );
	await until( () => 'false' === document.querySelector( '.weeline-panel__shared .weeline-panel__switch:last-of-type, .weeline-panel__shared .weeline-panel__row:last-child .weeline-panel__switch' )?.getAttribute( 'aria-checked' ), 'shown off' );
	await sw.click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_editor_preview' ), 'switched on', HEAD );
} );

// ── The panel's own controls (ported) ──────────────────────────────────────

test( 'Panel: no browser select left; the listbox picks by keyboard and closes on Escape and outside', async () => {
	await openPanel( BTN, 'appear' );
	eq( await page.locator( '.weeline-panel select' ).count(), 0, 'native selects' );
	const before = await setting( BTN, 'weeline_effect' );
	const preset = page.locator( '.weeline-panel__select--tile' );
	await preset.click();
	await until( () => document.querySelector( '.weeline-panel__menu' ) && 'none' !== getComputedStyle( document.querySelector( '.weeline-panel__menu' ) ).display && document.activeElement?.closest( '.weeline-panel__menu' ), 'the list, focused' );
	await page.keyboard.press( 'ArrowDown' );
	await page.keyboard.press( 'ArrowDown' );
	await page.keyboard.press( 'Enter' );
	await until( ( [ i, b ] ) => elementor.getContainer( i ).settings.get( 'weeline_effect' ) !== b, 'a new preset', [ BTN, before ] );
	await pause( 150 );
	ok( ! await menuOpen(), 'Enter closes the list' );
	await preset.click();
	await until( () => document.activeElement?.closest( '.weeline-panel__menu' ), 'the list focused' );
	await page.keyboard.press( 'Escape' );
	await pause( 150 );
	ok( ! await menuOpen(), 'Escape closes the list' );
	await preset.click();
	await page.locator( '.weeline-panel__head .weeline-panel__title' ).first().click();
	await pause( 150 );
	ok( ! await menuOpen(), 'a press outside closes the list' );
} );

test( 'Panel: its own tooltip replaces the browser’s', async () => {
	await openPanel( BTN, 'appear' );
	const btn = page.locator( '.weeline-panel__view .weeline-panel__head .weeline-panel__btn' ).last();
	await btn.hover();
	const tip = await until( () => {
		const t = document.getElementById( 'weeline-panel-tip' );
		return t && 'none' !== getComputedStyle( t ).display && t.textContent.trim();
	}, 'the tooltip' );
	ok( tip.length > 0, 'the tooltip has words' );
	eq( await btn.getAttribute( 'title' ), null, 'no title attribute left on the button' );
} );

test( 'Preset list: as wide as the panel, with tiles, search and a no-match line', async () => {
	await openPanel( BTN, 'appear' );
	const field = page.locator( '.weeline-panel__select--tile' );
	ok( await field.locator( '.weeline-panel__tile' ).count() === 1, 'the field shows its preset’s tile' );
	const inset = await page.evaluate( () => {
		const f = document.querySelector( '.weeline-panel__select--tile' ).getBoundingClientRect();
		const t = document.querySelector( '.weeline-panel__select--tile .weeline-panel__tile' ).getBoundingClientRect();
		return t.left - f.left;
	} );
	ok( inset >= 2, `the tile does not touch the field’s edge (${ inset }px)` );
	await field.click();
	await until( () => document.querySelectorAll( '.weeline-panel__menu .weeline-panel__tile' ).length && document.activeElement?.closest( '.weeline-panel__menu-search' ), 'the tiles' );
	const geo = await page.evaluate( () => {
		const m = document.querySelector( '.weeline-panel__menu' ).getBoundingClientRect();
		const p = document.querySelector( '.weeline-panel' ).getBoundingClientRect();
		return { left: Math.round( m.left - p.left ), width: Math.round( m.width ), panel: Math.round( p.width ) };
	} );
	eq( geo.width, geo.panel - 24, 'list width (panel − 24)' );
	eq( geo.left, 12, 'list left inset' );
	await shot( 'preset-list', '.weeline-panel__menu' );
	const all = ( await menuItems() ).length;
	await page.keyboard.type( 'zoom' );
	await pause( 200 );
	const found = await menuItems();
	ok( found.length > 0 && found.length < all && found.every( ( t ) => /zoom/i.test( t ) ), 'search keeps the matches: ' + found.join( ', ' ) );
	await page.keyboard.press( 'ArrowDown' );
	await page.keyboard.press( 'Enter' );
	await until( ( i ) => /zoom/.test( elementor.getContainer( i ).settings.get( 'weeline_effect' ) ), 'a Zoom preset picked', BTN );
	await field.click();
	await until( () => document.activeElement?.closest( '.weeline-panel__menu-search' ), 'the search field focused' );
	await page.keyboard.type( 'zzzz' );
	ok( ( await page.locator( '.weeline-panel__menu-none' ).textContent() ).trim().length > 0, 'no match says so' );
} );

test( 'Fields: no border at rest, one on hover and on focus — light and dark', async () => {
	for ( const theme of [ 'light', 'dark' ] ) {
		await setTheme( theme );
		await openPanel( BTN, 'appear' );
		await page.mouse.move( 5, 500 );
		await page.evaluate( () => document.activeElement && document.activeElement.blur && document.activeElement.blur() );
		await pause( 250 );
		const border = ( sel ) => page.evaluate( ( s ) => getComputedStyle( document.querySelector( s ) ).borderTopColor, sel );
		const rest = await border( '.weeline-panel .weeline-panel__fld--input' );
		ok( /rgba\(0, 0, 0, 0\)|transparent/.test( rest ), `${ theme }: at rest the border is transparent (${ rest })` );
		await page.locator( '.weeline-panel .weeline-panel__fld--input' ).first().hover();
		await pause( 250 );
		const hover = await border( '.weeline-panel .weeline-panel__fld--input:hover' );
		ok( hover !== rest, `${ theme }: hover shows a border (${ hover })` );
		await page.locator( '.weeline-panel .weeline-panel__fld--input input' ).first().focus();
		await pause( 250 );
		const focus = await page.evaluate( () => getComputedStyle( document.activeElement.closest( '.weeline-panel__fld' ) ).borderTopColor );
		ok( focus !== rest && focus !== hover, `${ theme }: focus shows the accent (${ focus })` );
		await page.evaluate( () => window.weeline.panel.close() );
	}
} );

test( 'Timeline: the Sequence lists what it plays; Trigger’s words are short and free', async () => {
	await openPanel( TL );
	const seq = await until( () => [ ...document.querySelectorAll( '.weeline-panel__seq .weeline-panel__item-name' ) ].map( ( n ) => n.textContent.trim() ), 'the Sequence', null, 10000 ).catch( () => [] );
	ok( Array.isArray( seq ), 'the Sequence section is there' );
	await panel( 'd.edit( "timeline" );' );
	const trig = page.locator( '.weeline-panel__row:has(.weeline-panel__label span:text-is("Trigger"))' ).first();
	await trig.locator( '.weeline-panel__select' ).click();
	const items = await until( () => [ ...document.querySelectorAll( '.weeline-panel__menu .weeline-panel__opt' ) ].map( ( o ) => o.textContent.trim() ), 'the Trigger list' );
	eq( items, [ 'Autoplay', 'In View' ], 'the free triggers' );
	await page.keyboard.press( 'Escape' );
	const repeat = page.locator( '.weeline-panel__seg--icons button[aria-label="Loop"]' );
	await repeat.click();
	await until( ( i ) => -1 === Number( elementor.getContainer( i ).settings.get( 'weeline_timeline_repeat' ) ), 'Repeat: Loop', TL );
	await shot( 'panel-timeline', '.weeline-panel' );
} );

test( 'Layering: Elementor’s Publish menu opens above the panel; docked, the canvas makes room', async () => {
	await openPanel( HEAD );
	await page.evaluate( () => {
		const r = document.querySelector( '.weeline-panel' );
		r.style.left = ( innerWidth - 340 ) + 'px';
		r.style.top = '60px';
	} );
	const menuButton = page.locator( '#elementor-editor-wrapper-v2 [aria-label="Save Options"]' );
	if ( await menuButton.count() ) {
		await menuButton.click();
		const onTop = await until( () => {
			const m = document.querySelector( '.MuiMenu-root [role="menu"]' );
			if ( ! m ) return false;
			const r = m.getBoundingClientRect();
			const top = document.elementFromPoint( r.left + r.width / 2, r.top + 20 );
			return { top: !! top && m.contains( top ) };
		}, 'the Publish menu' );
		ok( onTop.top, 'the Publish menu is on top of the panel' );
		await page.keyboard.press( 'Escape' );
	}
	const before = await page.evaluate( () => document.getElementById( 'elementor-preview' ).getBoundingClientRect().width );
	await panel( 'd.toggleDock();' );
	await until( () => document.body.classList.contains( 'weeline-panel-docked' ), 'docked' );
	const after = await until( ( b ) => {
		const w = document.getElementById( 'elementor-preview' ).getBoundingClientRect().width;
		return w < b - 200 && w;
	}, 'the canvas narrowed', before );
	ok( after < before, `the canvas narrows (${ before } → ${ after })` );
	await shot( 'panel-docked', '.weeline-panel' );
	// Never narrower than 300px: nothing in it is squeezed (owner, 2026-12-17).
	const edge = await page.locator( '.weeline-panel .weeline-panel__resize[data-edge="w"]' ).boundingBox();
	await page.mouse.move( edge.x + edge.width / 2, edge.y + edge.height / 2 );
	await page.mouse.down();
	await page.mouse.move( edge.x + 200, edge.y + edge.height / 2, { steps: 8 } );
	await page.mouse.up();
	eq( await page.evaluate( () => Math.round( document.querySelector( '.weeline-panel' ).getBoundingClientRect().width ) ), 300, 'dragged narrower, it stops at 300px' );
	await panel( 'd.toggleDock();' );
	await until( () => ! document.body.classList.contains( 'weeline-panel-docked' ), 'floating again' );
} );

// ── Extension points (the pro-probe, tests/editor/pro-probe) ────────────────

test( 'Probe: its effect kind is in the Add list, adds, edits with its own row type, and its preset is listed', async () => {
	await openPanel( PLAIN );
	await panel( 'd.go( "add" );' );
	eq( await addGroup( 'Scroll' ), [ 'Sticky', 'Image Parallax', 'Scroll Speed', 'Scroll Effects', 'Probe Wiggle' ], 'the Scroll group' );
	ok( await page.locator( '.weeline-panel__pick', { hasText: 'Probe Wiggle' } ).locator( 'circle' ).count() === 1, 'its own icon (registerIcon)' );
	await page.locator( '.weeline-panel__pick', { hasText: 'Probe Wiggle' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_probe_on' ), 'the probe on', PLAIN );
	eq( await view(), 'edit', 'its editor' );
	const dial = page.locator( '.probe-dial' );
	eq( ( await dial.textContent() ).trim(), 'Dial a', 'its row type draws the row' );
	await dial.click();
	await until( ( i ) => 'b' === elementor.getContainer( i ).settings.get( 'weeline_probe_mode' ), 'its row writes through the panel', PLAIN );
	await until( () => 'Dial b' === document.querySelector( '.probe-dial' )?.textContent.trim(), 'its row redrawn' );
	const amount = page.locator( '.weeline-panel__row', { hasText: 'Amount' } ).locator( 'input[type=text]' ).first();
	await amount.fill( '12' );
	await amount.press( 'Enter' );
	await until( ( i ) => 12 === Number( elementor.getContainer( i ).settings.get( 'weeline_probe_amount' ) ), 'a plain row of the probe’s', PLAIN );
	// Its conflict clause on a free kind.
	await panel( 'd.go( "add" );' );
	const magnet = page.locator( '.weeline-panel__pick', { hasText: 'Magnetic' } );
	ok( await magnet.isDisabled(), 'Magnetic is blocked by the probe’s conflict' );
	eq( await magnet.getAttribute( 'data-weeline-tip' ) || await magnet.getAttribute( 'title' ), 'The probe wiggles this element', 'and says why' );
	// Remove: every setting it owns back to its default.
	await panel( 'd.go( "list" );' );
	await page.locator( '.weeline-panel__effect', { hasText: 'Probe Wiggle' } ).locator( '.weeline-panel__remove' ).click();
	await until( ( i ) => {
		const s = elementor.getContainer( i ).settings;
		return '' === s.get( 'weeline_probe_on' ) && 5 === Number( s.get( 'weeline_probe_amount' ) ) && 'a' === s.get( 'weeline_probe_mode' );
	}, 'removed to its defaults', PLAIN );
	await panel( 'd.go( "presets" );' );
	ok( await page.locator( '.weeline-panel__pick', { hasText: 'Probe preset' } ).count() === 1, 'its preset is listed' );
} );

test( 'Probe: its view opens from its head section, keeps its own state and hears its keys', async () => {
	await openPanel( HEAD );
	await page.locator( '.weeline-panel__head .probe-open' ).click();
	await until( () => 'probe' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the probe view' );
	eq( ( await page.locator( '.probe-greeting' ).textContent() ).trim(), 'Probe from PHP on Heading', 'its data (and weeline_editor_config)' );
	await page.locator( '.probe-inc' ).click();
	await page.locator( '.probe-inc' ).click();
	eq( ( await page.locator( '.probe-count' ).textContent() ).trim(), '2', 'its state' );
	await page.locator( '.probe-inc' ).focus();
	await page.keyboard.press( 'ArrowUp' );
	eq( ( await page.locator( '.probe-count' ).textContent() ).trim(), '12', 'its keys' );
	await select( BTN );
	await until( () => 'list' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'another element: back to the list (its onSelect)' );
	await shot( 'panel-probe', '.weeline-panel' );
} );

test( 'Probe: a view registered after the panel was built rebuilds it, with a warning', async () => {
	const warnings = [];
	const listen = ( m ) => {
		if ( 'warning' === m.type() ) warnings.push( m.text() );
	};
	page.on( 'console', listen );
	await page.evaluate( () => window.weeline.panel.registerView( 'late', { template: '<p class="late-view" x-text="lateWords"></p>', data: () => ( { lateWords: 'Late but here' } ) } ) );
	await openPanel( HEAD );
	await panel( 'd.go( "late" );' );
	eq( ( await page.locator( '.late-view' ).textContent() ).trim(), 'Late but here', 'the late view shows' );
	page.off( 'console', listen );
	ok( warnings.some( ( w ) => /registered after the Motion panel was built/.test( w ) ), 'it warned: ' + warnings.join( ' | ' ) );
	// The panel still works after its rebuild.
	await panel( 'd.go( "list" );' );
	eq( await effectNames( [ 'Fade Up' ] ), [ 'Fade Up' ], 'the list after the rebuild' );
} );

/** The open editor as drawn: each group (its heading, '' for none) with its rows' labels. */
const editorLayout = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__body > .weeline-panel__group--fields' ) ].map( ( g ) => [
	g.querySelector( '.weeline-panel__group-head' )?.textContent.trim() || '',
	[ ...g.querySelectorAll( '.weeline-panel__row > .weeline-panel__label > span:first-child' ) ].map( ( l ) => l.textContent.trim() ),
] ) );
const editTitle = () => page.evaluate( () => document.querySelector( '.weeline-panel__head .weeline-panel__title' )?.textContent.trim() || '' );

test( 'Scroll Effects: the generic effect editor; seven popover rows open their controls as Stagger does, Preview at, Smoothing / Origin / Relative To under Advanced; no intro, no switch, no Pro row', async () => {
	await openPanel( BOX );
	eq( await effectNames( [] ), [], 'no effects yet' );
	await panel( 'd.go( "add" );' );
	await page.locator( '.weeline-panel__pick', { hasText: 'Scroll Effects' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ), 'the master key on', BOX );
	eq( [ await view(), await panel( 'return d.editing;' ) ], [ 'edit', 'scrollfx' ], 'adding it opens the effect editor' );
	eq( await editTitle(), 'Scroll Effects', 'its name in the head' );
	eq( await page.locator( '.weeline-panel__head .weeline-panel__btn[aria-label="Play this effect"]' ).count(), 0, 'nothing to play: it follows the scroll' );
	eq( await editorLayout(), [ [ '', [ 'Vertical', 'Horizontal', 'Transparency', 'Blur', 'Rotate', 'Scale', 'Skew', 'Preview at' ] ], [ 'Advanced', [ 'Smoothing', 'Origin', 'Relative To' ] ] ], 'seven rows and Preview at, then Smoothing, Origin and Relative To under Advanced' );
	eq( await page.locator( '.weeline-panel__body .weeline-panel__btn--box' ).count(), 7, 'each row opens its controls' );
	eq( await page.locator( '.weeline-panel__body .weeline-panel__switch, .weeline-panel__body .weeline-panel__note, .weeline-panel__body .weeline-panel__teaser' ).count(), 0, 'no switch, no intro, no Pro row' );
	eq( await page.locator( '.weeline-panel__body button[aria-label="Reset"]' ).count(), 0, 'no row is on: no Reset' );
	// A row's button turns it on and opens its controls (the popover view), as Stagger's does.
	await page.locator( '.weeline-panel__row', { hasText: 'Vertical' } ).locator( '.weeline-panel__btn--box' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_sfx_y' ), 'Vertical on', BOX );
	eq( await view(), 'pop', 'its controls' );
	eq( await editTitle(), 'Vertical', 'named for the row' );
	eq( await editorLayout(), [ [ '', [ 'Direction', 'Speed', 'Easing', 'Starts When Its', 'Reaches', 'Ends When Its', 'Reaches' ] ] ], 'direction, speed, easing, the range in words' );
	const speed = page.locator( '.weeline-panel__row', { hasText: 'Speed' } ).locator( 'input[type="text"]' );
	await speed.fill( '7' );
	await speed.press( 'Enter' );
	await until( ( i ) => 7 === Number( elementor.getContainer( i ).settings.get( 'weeline_sfx_y_speed' ) ), 'speed 7', BOX );
	await shot( 'panel-scroll-effects-pop', '.weeline-panel' );
	await page.locator( '.weeline-panel__head .weeline-panel__btn[aria-label="Back"]' ).click();
	eq( await view(), 'edit', 'back to the editor' );
	// Preview at holds the element in the canvas at a point of its range: Vertical up 7 is +350 px at 0, -350 px at 100.
	const ty = () => inCanvas( 'const el = w.document.querySelector( ".elementor-element-" + a ); return new w.DOMMatrixReadOnly( w.getComputedStyle( el ).transform ).m42;', BOX );
	const previewAt = page.locator( '.weeline-panel__row', { hasText: 'Preview at' } ).locator( 'input[type="text"]' );
	await previewAt.fill( '100' );
	await previewAt.press( 'Enter' );
	await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		return Math.abs( new DOMMatrixReadOnly( getComputedStyle( el ).transform ).m42 + 350 ) < 0.5;
	}, 'Preview at 100: -350 px', BOX );
	await previewAt.fill( '0' );
	await previewAt.press( 'Enter' );
	await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		return Math.abs( new DOMMatrixReadOnly( getComputedStyle( el ).transform ).m42 - 350 ) < 0.5;
	}, 'Preview at 0: +350 px', BOX );
	// A setting changes and Elementor draws the element again: still held.
	await setSettings( BOX, { weeline_sfx_y_speed: 6 } );
	await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		return Math.abs( new DOMMatrixReadOnly( getComputedStyle( el ).transform ).m42 - 300 ) < 0.5;
	}, 'speed 6, held at 0: +300 px', BOX );
	await pause( 400 );
	ok( Math.abs( await ty() - 300 ) < 0.5, 'and still held after the canvas re-init' );
	// A row that is on shows its Reset, as Stagger does; Reset turns it off and puts its values back.
	await until( () => 1 === document.querySelectorAll( '.weeline-panel__body button[aria-label="Reset"]' ).length, 'Vertical’s Reset' );
	eq( await page.locator( '.weeline-panel__row', { hasText: 'Vertical' } ).locator( 'button[aria-label="Reset"]' ).count(), 1, 'on the Vertical row' );
	await shot( 'panel-scroll-effects', '.weeline-panel' );
	await page.locator( '.weeline-panel__row', { hasText: 'Vertical' } ).locator( 'button[aria-label="Reset"]' ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_sfx_y' ) && 4 === Number( elementor.getContainer( i ).settings.get( 'weeline_sfx_y_speed' ) ), 'the row off, its speed back to 4', BOX );
	eq( await setting( BOX, 'weeline_scroll_fx' ), 'yes', 'the effect stays: the master is only turned off by removing it' );
	// Relative To writes its own key.
	await page.locator( '.weeline-panel__row', { hasText: 'Relative To' } ).locator( '.weeline-panel__select' ).click();
	await page.locator( '.weeline-panel__menu .weeline-panel__opt-text:text-is("Entire page")' ).click();
	await until( ( i ) => 'page' === elementor.getContainer( i ).settings.get( 'weeline_sfx_relative' ), 'Relative To: Entire page', BOX );
	await panel( 'd.go( "list" );' );
	eq( await effectNames( [ 'Scroll Effects' ] ), [ 'Scroll Effects' ], 'listed by its name, with no row on' );
	await page.locator( '.weeline-panel__remove' ).first().click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ), 'removed', BOX );
	eq( [ await setting( BOX, 'weeline_scroll_fx' ), await setting( BOX, 'weeline_sfx_y' ), await setting( BOX, 'weeline_sfx_y_speed' ), await setting( BOX, 'weeline_sfx_relative' ) ], [ '', '', 4, 'viewport' ], 'the master off, every row and Relative To back to their defaults' );
	eq( await effectNames( [] ), [], 'gone from the list' );
} );

test( 'SVG Draw: the generic effect editor with Appear’s layout and words, a play button, Plays for Play Once, the canvas’s notes under the last group; no switch, no Pro row', async () => {
	await openPanel( DRAW );
	eq( await effectNames( [] ), [], 'no effects yet' );
	await panel( 'd.go( "add" );' );
	await page.locator( '.weeline-panel__pick', { hasText: 'SVG Draw' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_draw' ), 'Draw on', DRAW );
	eq( [ await view(), await panel( 'return d.editing;' ) ], [ 'edit', 'draw' ], 'adding it opens the effect editor' );
	eq( await editTitle(), 'SVG Draw', 'its name in the head' );
	eq( await page.locator( '.weeline-panel__head .weeline-panel__btn[aria-label="Play this effect"]' ).count(), 1, 'a play button, as Appear has' );
	eq( await editorLayout(), [
		[ '', [ 'Starts', 'Direction', 'Fill', 'Plays' ] ],
		[ 'Timing', [ 'Duration', 'Delay', 'Easing' ] ],
		// Repeat (D-111): Hold, Rest and Starts drawn show once it repeats.
		[ 'Repeat', [ 'Repeat' ] ],
		[ 'Advanced', [ 'Stagger', 'Target' ] ],
	], 'Appear’s groups and words' );
	eq( await page.locator( '.weeline-panel__body .weeline-panel__switch, .weeline-panel__body .weeline-panel__teaser' ).count(), 0, 'no switch, no Pro row' );
	const shown = ( label ) => page.locator( '.weeline-panel__row', { hasText: label } ).locator( '.weeline-panel__select-text' ).first().textContent().then( ( x ) => x.trim() );
	eq( [ await shown( 'Starts' ), await shown( 'Plays' ) ], [ 'In view', 'Once' ], 'the panel’s words for the values' );
	// Plays is the Play Once switch (weeline_draw_once): Once = 'yes', Every time = ''.
	await page.locator( '.weeline-panel__row', { hasText: 'Plays' } ).locator( '.weeline-panel__select' ).click();
	eq( await menuItems(), [ 'Once', 'Every time' ], 'Once or Every time' );
	await page.locator( '.weeline-panel__menu .weeline-panel__opt-text:text-is("Every time")' ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_draw_once' ), 'Every time writes the switch off', DRAW );
	await until( () => /Every time/.test( [ ...document.querySelectorAll( '.weeline-panel__row' ) ].find( ( r ) => /Plays/.test( r.textContent ) )?.textContent || '' ), 'Plays reads Every time' );
	await page.locator( '.weeline-panel__row', { hasText: 'Plays' } ).locator( '.weeline-panel__select' ).click();
	await page.locator( '.weeline-panel__menu .weeline-panel__opt-text:text-is("Once")' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_draw_once' ), 'Once writes the switch on', DRAW );
	// A number writes its key.
	const stagger = page.locator( '.weeline-panel__row', { hasText: 'Stagger' } ).locator( 'input[type="text"]' );
	await stagger.fill( '0.1' );
	await stagger.press( 'Enter' );
	await until( ( i ) => 0.1 === Number( elementor.getContainer( i ).settings.get( 'weeline_draw_stagger' ) ), 'stagger 0.1', DRAW );

	// The canvas tells the panel what it drew: a shape with no stroke is skipped, and a note under the last group says so.
	await until( () => /Needs a stroke/.test( document.querySelector( '.weeline-panel__body > .weeline-panel__group--fields:last-child .weeline-panel__note' )?.textContent || '' ), 'the needs-a-stroke note', null, 12000 );
	const note = page.locator( '.weeline-panel__body .weeline-panel__note' );
	ok( /1 shape has no stroke/.test( await note.first().textContent() ), 'the count: ' + await note.first().textContent() );
	eq( await note.count(), 1, 'and only that note: the SVG is inline' );
	await page.locator( '.weeline-panel__head .weeline-panel__btn[aria-label="Play this effect"]' ).click();
	await shot( 'panel-svg-draw', '.weeline-panel' );

	// In the list by its name; its row opens the editor again.
	await panel( 'd.go( "list" );' );
	eq( await effectNames( [ 'SVG Draw' ] ), [ 'SVG Draw' ], 'listed by its name' );
	await page.locator( '.weeline-panel__effect .weeline-panel__item' ).first().click();
	eq( [ await view(), await editTitle() ], [ 'edit', 'SVG Draw' ], 'its row opens the editor' );

	// An SVG loaded as an image cannot be drawn.
	await setSettings( DIMG, { weeline_draw: 'yes' } );
	await openPanel( DIMG, 'draw' );
	await until( () => /This SVG is an image and cannot be drawn — use the Icon widget with an uploaded SVG, or paste the SVG into an HTML widget/.test( document.querySelector( '.weeline-panel__body .weeline-panel__note' )?.textContent || '' ), 'the image note', null, 12000 );
	eq( await page.locator( '.weeline-panel__body .weeline-panel__note' ).count(), 1, 'one note for an image' );
	await setSettings( DIMG, { weeline_draw: '' } );
	await until( () => ! document.querySelector( '.weeline-panel__body .weeline-panel__note' ), 'no note once Draw is off', null, 12000 );
	await setSettings( DRAW, { weeline_draw_stagger: 0 } );
} );

// ── Scroll Effects and SVG Draw in the Add list (D-52) ──────────────────────

test( 'Add list: Scroll Effects (Scroll) and SVG Draw (Appear & leave, after Text Effects) are entries like the others; no separate sections; they list, hide and remove like them', async () => {
	await openPanel( PLAIN );
	// Not sections of the Effects list any more.
	eq( await page.locator( '.weeline-panel__scrollfx-open, .weeline-panel__draw-open' ).count(), 0, 'no separate Scroll Effects or SVG Draw entry on the list' );
	eq( await page.locator( '.weeline-panel__body .weeline-panel__section-title' ).allTextContents().then( ( l ) => l.map( ( x ) => x.trim() ) ), [ 'Effects' ], 'one section: Effects' );
	await panel( 'd.go( "add" );' );
	eq( await addGroup( 'Appear & leave' ), [ 'Fade in', 'Rise in', 'Text Effects', 'SVG Draw' ], 'SVG Draw: Appear & leave, after Text Effects' );
	eq( await addGroup( 'Scroll' ), [ 'Sticky', 'Image Parallax', 'Scroll Speed', 'Scroll Effects', 'Probe Wiggle' ], 'Scroll Effects: Scroll, beside Sticky and Scroll Speed' );
	ok( ! ( await addGroup( 'Loop' ) ).some( ( n ) => /Scroll|Draw/.test( n ) ), 'and in no other group' );

	// Adding is like the other kinds: the master key on, the effect editor.
	await page.locator( '.weeline-panel__pick', { hasText: 'SVG Draw' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_draw' ), 'Draw on', PLAIN );
	eq( [ await view(), await panel( 'return d.editing;' ) ], [ 'edit', 'draw' ], 'SVG Draw opens the effect editor' );
	await panel( 'd.go( "add" );' );
	await page.locator( '.weeline-panel__pick', { hasText: 'Scroll Effects' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ), 'Scroll Effects on', PLAIN );
	eq( [ await view(), await panel( 'return d.editing;' ) ], [ 'edit', 'scrollfx' ], 'Scroll Effects opens the effect editor' );
	await setSettings( PLAIN, { weeline_sfx_y: 'yes', weeline_sfx_blur: 'yes' } );
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_sfx_y' ) && 'yes' === elementor.getContainer( i ).settings.get( 'weeline_sfx_blur' ), 'two rows on', PLAIN );

	// In the Effects list by their names only (D-56).
	await panel( 'd.go( "list" );' );
	eq( await effectNames( [ 'Scroll Effects', 'SVG Draw' ] ), [ 'Scroll Effects', 'SVG Draw' ], 'both listed by name' );
	await shot( 'panel-effects-scroll-draw', '.weeline-panel' );
	// Added once: the Add list says so.
	await panel( 'd.go( "add" );' );
	for ( const label of [ 'SVG Draw', 'Scroll Effects' ] ) {
		const pick = page.locator( '.weeline-panel__pick', { hasText: label } );
		ok( await pick.isDisabled(), label + ' is greyed out once added' );
		// The tip takes the title over while the pointer rests on it (tooltip.js).
		eq( await pick.evaluate( ( b ) => b.getAttribute( 'title' ) || b.dataset.weelineTip ), 'Already added', 'and says why' );
	}
	await panel( 'd.go( "list" );' );

	// The eye hides, with weeline_off remembering, and shows again.
	const row = ( name ) => page.locator( '.weeline-panel__effect', { hasText: name } );
	await row( 'Scroll Effects' ).locator( '.weeline-panel__eye' ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ), 'Scroll Effects hidden', PLAIN );
	eq( await setting( PLAIN, 'weeline_off' ), 'scrollfx:yes', 'weeline_off remembers how to switch it back on' );
	eq( await setting( PLAIN, 'weeline_sfx_y' ), 'yes', 'its rows keep their settings' );
	eq( await effectNames( [ 'off:Scroll Effects', 'SVG Draw' ] ), [ 'off:Scroll Effects', 'SVG Draw' ], 'listed as hidden' );
	await row( 'Scroll Effects' ).locator( '.weeline-panel__eye' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ), 'shown again', PLAIN );
	await row( 'SVG Draw' ).locator( '.weeline-panel__eye' ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_draw' ) && 'draw:yes' === elementor.getContainer( i ).settings.get( 'weeline_off' ), 'SVG Draw hidden', PLAIN );
	await row( 'SVG Draw' ).locator( '.weeline-panel__eye' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_draw' ) && '' === elementor.getContainer( i ).settings.get( 'weeline_off' ), 'SVG Draw shown again', PLAIN );

	// Pressing a row opens its editor.
	await row( 'Scroll Effects' ).locator( '.weeline-panel__item' ).click();
	eq( [ await view(), await panel( 'return d.editing;' ) ], [ 'edit', 'scrollfx' ], 'the row opens Scroll Effects' );
	await panel( 'd.go( "list" );' );

	// Remove: every setting it owns back to its default.
	await row( 'Scroll Effects' ).locator( '.weeline-panel__remove' ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ), 'Scroll Effects removed', PLAIN );
	eq( [ await setting( PLAIN, 'weeline_sfx_y' ), await setting( PLAIN, 'weeline_sfx_blur' ) ], [ '', '' ], 'its rows are off again' );
	await row( 'SVG Draw' ).locator( '.weeline-panel__remove' ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_draw' ), 'SVG Draw removed', PLAIN );
	eq( await effectNames( [] ), [], 'the list is empty again' );
} );

test( 'Add list: copy and remove effects still cover Scroll Effects and SVG Draw from the Effects list’s footer', async () => {
	await setSettings( BOX, { weeline_scroll_fx: 'yes', weeline_sfx_fade: 'yes', weeline_draw: 'yes', weeline_draw_dir: 'out' } );
	await openPanel( BOX );
	ok( await page.locator( '.weeline-panel__copy' ).isEnabled(), 'Copy is on' );
	await page.locator( '.weeline-panel__copy' ).click();
	const clip = await page.evaluate( () => elementorCommon.storage.get( 'weelineClipboard' ) );
	eq( [ clip.spec.scroll.effects.map( ( e ) => e.type ), clip.spec.draw.dir ], [ [ 'fade' ], 'out' ], 'the clipboard holds both' );
	await openPanel( PLAIN );
	await page.locator( '.weeline-panel__paste' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ) && 'yes' === elementor.getContainer( i ).settings.get( 'weeline_draw' ), 'pasted', PLAIN );
	eq( await effectNames( [ 'Scroll Effects', 'SVG Draw' ] ), [ 'Scroll Effects', 'SVG Draw' ], 'both are in the pasted element’s list' );
	eq( [ await setting( PLAIN, 'weeline_sfx_fade' ), await setting( PLAIN, 'weeline_draw_dir' ) ], [ 'yes', 'out' ], 'with their settings' );
	await page.evaluate( ( i ) => window.weeline.clipboard.reset( [ elementor.getContainer( i ) ] ), PLAIN );
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ) && '' === elementor.getContainer( i ).settings.get( 'weeline_draw' ), 'removed', PLAIN );
	eq( await effectNames( [] ), [], 'Remove effects takes both off' );
} );

// ── Weeline Pro in the panel (D-42, D-52) ───────────────────────────────

const PRO_ADD = [ 'Custom', 'Leave', 'Motion Path', 'Morph', 'Keyframes', 'Cursor Effects', 'Scroll Keyframes', 'Scroll Draw', 'Scroll Pin', 'Horizontal Track', 'Text on Scroll', 'Image Distortion', 'Page Background' ];

test( 'Add list: Pro effects sit dimmed in their categories with a Pro crown on the right (D-59); no separate Pro group', async () => {
	await openPanel( PLAIN );
	await panel( 'd.go( "add" );' );
	const list = await addList();
	eq( list.map( ( g ) => g.head ), [ 'Appear & leave', 'Loop', 'Sequence', 'Interaction', 'Scroll' ], 'the groups: the categories (no Weeline Pro group, nothing above them)' );
	const pro = ( head ) => list.find( ( g ) => g.head === head ).items.filter( ( n ) => n.startsWith( 'pro:' ) ).map( ( n ) => n.slice( 4 ) );
	eq( pro( 'Appear & leave' ), [ 'Custom', 'Leave', 'Motion Path', 'Morph' ], 'Appear & leave' );
	eq( list.find( ( g ) => g.head === 'Appear & leave' ).items, [ 'Fade in', 'Rise in', 'Text Effects', 'SVG Draw', 'pro:Custom', 'pro:Leave', 'pro:Motion Path', 'pro:Morph' ], 'after the free ones' );
	eq( pro( 'Loop' ), [], 'Loop has none' );
	eq( pro( 'Sequence' ), [ 'Keyframes' ], 'Sequence: Keyframes (the free Timeline is not duplicated)' );
	eq( pro( 'Interaction' ), [ 'Cursor Effects' ], 'Interaction' );
	eq( pro( 'Scroll' ), [ 'Scroll Keyframes', 'Scroll Draw', 'Scroll Pin', 'Horizontal Track', 'Text on Scroll', 'Image Distortion', 'Page Background' ], 'Scroll' );
	eq( await page.locator( '.weeline-panel__group--pro' ).count(), 0, 'the old bottom group is gone' );
	eq( list.flatMap( ( g ) => g.items ).filter( ( n ) => n.startsWith( 'pro:' ) ).map( ( n ) => n.slice( 4 ) ).filter( ( n ) => ! PRO_ADD.includes( n ) ), [], 'and nothing else is Pro' );
	// Each: dimmed, aria-disabled but focusable, a crown on its right (D-59).
	const rows = page.locator( '.weeline-panel__pick--pro' );
	eq( await rows.count(), PRO_ADD.length, 'thirteen Pro entries' );
	eq( await page.locator( '.weeline-panel__pick--pro .weeline-panel__pro' ).count(), PRO_ADD.length, 'each with a crown' );
	eq( await page.locator( '.weeline-panel__soon' ).count(), 0, 'no "Soon" entry: the AI teaser was taken out before 1.0' );
	eq( await page.locator( '.weeline-panel__badge' ).count(), 0, 'and no text badge anywhere' );
	eq( await rows.nth( 0 ).getByRole( 'img', { name: 'Pro', exact: true } ).count(), 1, 'the crown’s accessible name is "Pro"' );
	const traits = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__pick--pro' ) ].filter( ( b ) => b.querySelector( '.weeline-panel__pro' ) ).map( ( b ) => {
		const name = b.querySelector( '.weeline-panel__item-name' );
		const icon = b.querySelector( '.weeline-panel__item-icon' );
		const crown = b.querySelector( '.weeline-panel__pro' );
		const cs = getComputedStyle( crown );
		const box = crown.getBoundingClientRect();
		const label = name.getBoundingClientRect();
		// What the crown is really painted with: its own opacity times every ancestor's, up to the panel.
		let painted = 1;
		for ( let el = crown; el && el.id !== 'weeline-panel'; el = el.parentElement ) painted *= Number( getComputedStyle( el ).opacity );
		return {
			disabled: b.disabled,
			aria: b.getAttribute( 'aria-disabled' ),
			expanded: b.getAttribute( 'aria-expanded' ),
			labelOpacity: Number( getComputedStyle( name ).opacity ),
			iconOpacity: Number( getComputedStyle( icon ).opacity ),
			painted,
			text: crown.textContent.trim(),
			rowText: b.innerText.trim(),
			role: crown.getAttribute( 'role' ),
			label: crown.getAttribute( 'aria-label' ),
			title: crown.getAttribute( 'title' ) || crown.dataset.weelineTip || '',
			size: [ box.width, box.height ],
			right: box.left >= label.right - 1,
			centred: Math.abs( ( box.top + box.height / 2 ) - ( label.top + label.height / 2 ) ) <= 1,
			gradient: /linear-gradient/.test( cs.backgroundImage ) && 4 === ( cs.backgroundImage.match( /rgb\(/g ) || [] ).length,
			masked: ( cs.maskImage || cs.webkitMaskImage ) && 'none' !== ( cs.maskImage || cs.webkitMaskImage ),
			boxless: 'rgba(0, 0, 0, 0)' === cs.backgroundColor && '0px' === cs.borderTopWidth && '0px' === cs.borderTopLeftRadius && '0px' === cs.paddingLeft && 'none' === cs.boxShadow,
			tabindex: b.tabIndex,
		};
	} ) );
	ok( traits.every( ( t ) => ! t.disabled && 'true' === t.aria && 'false' === t.expanded && t.labelOpacity < 1 && t.iconOpacity < 1 && t.tabindex >= 0 ), 'dimmed, aria-disabled, focusable: ' + JSON.stringify( traits[ 0 ] ) );
	ok( traits.every( ( t ) => 1 === t.painted ), 'the label and the icon dim, the crown keeps full colour: ' + JSON.stringify( traits[ 0 ].painted ) );
	ok( traits.every( ( t ) => '' === t.text && ! /\bpro\b/i.test( t.rowText ) ), 'no text "PRO" is visible: ' + JSON.stringify( traits[ 0 ].rowText ) );
	ok( traits.every( ( t ) => 'img' === t.role && 'Pro' === t.label && 'Pro' === t.title ), 'named "Pro" for assistive technology and as a tooltip' );
	ok( traits.every( ( t ) => t.size[ 0 ] >= 14 && t.size[ 0 ] <= 16 && t.size[ 1 ] >= 14 && t.size[ 1 ] <= 16 ), 'about 14-16px: ' + JSON.stringify( traits[ 0 ].size ) );
	ok( traits.every( ( t ) => t.right && t.centred ), 'on the right of the label, centred with it' );
	ok( traits.every( ( t ) => t.gradient && t.masked && t.boxless ), 'the four-stop gradient cut to the crown by a mask; no fill, border, radius or shadow of its own: ' + JSON.stringify( [ traits[ 0 ].gradient, traits[ 0 ].masked, traits[ 0 ].boxless ] ) );
	// Free entries are not dimmed.
	eq( await page.evaluate( () => Number( getComputedStyle( document.querySelector( '.weeline-panel__pick:not(.weeline-panel__pick--pro) .weeline-panel__item-name' ) ).opacity ) ), 1, 'free entries are plain' );
	eq( await page.locator( '.weeline-panel__teaser-body' ).count(), 0, 'nothing open by itself' );
	// The Add list as a whole (scrolled to its start, then to its end), the panel as tall as the window,
	// in both themes (the crown's gradient reads on the light and the dark panel).
	for ( const theme of SHOTS ? [ 'light', 'dark' ] : [] ) {
		await setTheme( theme );
		await page.evaluate( () => {
			// The screenshot shows the free plugin: leave out the test-only probe's entry.
			[ ...document.querySelectorAll( '.weeline-panel__entry' ) ].filter( ( e ) => /Probe Wiggle/.test( e.textContent ) ).forEach( ( e ) => {
				e.style.display = 'none';
			} );
			const r = document.querySelector( '.weeline-panel' );
			r.style.top = '8px';
			r.style.height = ( innerHeight - 16 ) + 'px';
		} );
		await pause( 200 );
		await page.evaluate( () => document.querySelector( '.weeline-panel__body' ).scrollTo( 0, 0 ) );
		await shot( 'panel-add-pro-top', '.weeline-panel' );
		await page.evaluate( () => document.querySelector( '.weeline-panel__body' ).scrollTo( 0, 99999 ) );
		await pause( 150 );
		await shot( 'panel-add-pro-bottom', '.weeline-panel' );
		await page.evaluate( () => {
			const r = document.querySelector( '.weeline-panel' );
			r.style.top = '';
			r.style.height = '';
		} );
	}
	// A Container has the free Timeline under Sequence, and Keyframes beside it.
	await openPanel( BOX );
	await panel( 'd.go( "add" );' );
	eq( ( await addList() ).find( ( g ) => 'Sequence' === g.head ).items, [ 'Timeline', 'pro:Keyframes' ], 'Sequence on a Container: the free Timeline, then Keyframes' );
} );

test( 'Icons: no two effects share an icon (Add list, Pro entries, the Easing curve button), and each one is drawn', async () => {
	// Every entry of the Add list (Pro entries too) on a plain element and on a Container
	// (which also has the Timeline).
	const seen = [];
	for ( const id of [ PLAIN, BOX ] ) {
		await openPanel( id );
		await panel( 'd.go( "add" );' );
		seen.push( ...await panel( 'return d.addGroups.flatMap( ( g ) => g.items.map( ( i ) => ( { name: i.label, icon: i.icon, svg: d.ico( i.icon ) } ) ) );' ) );
	}
	// The Easing row's curve button has an icon of its own (D-60: wave-sine), and it is
	// compared with every effect's below.
	await openPanel( HEAD );
	await panel( 'd.edit( "appear" );' );
	seen.push( { name: 'Easing: See the curve', icon: 'wave-sine', svg: await page.locator( '.weeline-panel__ctl .weeline-panel__btn--box' ).first().evaluate( ( b ) => b.querySelector( 'svg' ).innerHTML ) } );
	await panel( 'd.go( "list" );' );
	// The same effect read twice (on the Heading and on the Container) has one icon.
	const byName = new Map();
	seen.forEach( ( s ) => {
		const first = byName.get( s.name );
		if ( first ) eq( [ s.icon, s.svg ], [ first.icon, first.svg ], s.name + ' has the same icon wherever it is shown' );
		else byName.set( s.name, s );
	} );
	// The test-only probe's Wiggle has no drawing and is not an effect that ships.
	const effects = [ ...byName.values() ].filter( ( s ) => 'Probe Wiggle' !== s.name );
	ok( effects.length >= 24, 'the whole Add list was read: ' + effects.length + ' effects' );
	ok( effects.every( ( s ) => /<path[ >]/.test( s.svg ) ), 'every icon is drawn: ' + effects.filter( ( s ) => ! /<path[ >]/.test( s.svg ) ).map( ( s ) => s.name + ' (' + s.icon + ')' ).join( ', ' ) );
	const dupes = ( key ) => {
		const by = {};
		effects.forEach( ( s ) => ( by[ s[ key ] ] = by[ s[ key ] ] || [] ).push( s.name ) );
		return Object.values( by ).filter( ( names ) => names.length > 1 );
	};
	// No exceptions: every effect has an id and a drawing of its own.
	eq( dupes( 'icon' ), [], 'no two effects share an icon id' );
	eq( dupes( 'svg' ), [], 'nor a drawing' );
	eq( byName.get( 'Scroll Effects' ).icon, 'scroll-effects', 'Scroll Effects has its own icon' );
	// D-60: the curve button, Morph and Keyframes.
	eq( [ 'Easing: See the curve', 'Morph', 'Keyframes' ].map( ( n ) => byName.get( n ).icon ), [ 'wave-sine', 'bounding-box', 'diamonds-four' ], 'wave-sine, bounding-box and diamonds-four (D-60)' );
	// (Both read back as the browser serialises them, so they are comparable.)
	eq( await panel( 'const t = document.createElement( "div" ); t.innerHTML = d.ico( "wave-sine" ); return t.querySelector( "svg" ).innerHTML;' ), byName.get( 'Easing: See the curve' ).svg, 'the curve button draws wave-sine' );
} );

test( 'Add list: pressing a Pro entry opens one line and the Get Pro link under it, again closes it; keys work; search filters them; nothing is written', async () => {
	await openPanel( PLAIN );
	await panel( 'd.go( "add" );' );
	const entry = ( name ) => page.locator( '.weeline-panel__entry.weeline-panel__teaser', { hasText: name } );
	const button = ( name ) => entry( name ).locator( '.weeline-panel__pick--pro' );
	eq( await page.locator( '.weeline-panel__teaser-body' ).count(), 0, 'closed to begin with' );
	await button( 'Scroll Pin' ).click( FORCE );
	eq( await button( 'Scroll Pin' ).getAttribute( 'aria-expanded' ), 'true', 'expanded' );
	const body = entry( 'Scroll Pin' ).locator( '.weeline-panel__teaser-body' );
	ok( ( await body.locator( 'p' ).textContent() ).trim().length > 20, 'a line about it' );
	const link = body.locator( 'a' );
	eq( [ await link.textContent().then( ( x ) => x.trim() ), await link.getAttribute( 'href' ), await link.getAttribute( 'target' ), await link.getAttribute( 'rel' ) ], [ 'Get Pro', 'https://weeline.unistudio.co/pro/', '_blank', 'noopener noreferrer' ], 'the Get Pro link: the settings screen’s address, a new tab' );
	// Under its row, in its own category.
	ok( await page.evaluate( () => {
		const b = document.querySelector( '.weeline-panel__teaser-body' ).getBoundingClientRect();
		const r = document.querySelector( '.weeline-panel__pick--pro[aria-expanded="true"]' ).getBoundingClientRect();
		return b.top >= r.bottom - 1 && b.top - r.bottom < 12;
	} ), 'the preview sits right under the row' );
	await shot( 'panel-add-pro-preview', '.weeline-panel' );
	// Another one: only one at a time. The same again: closed.
	await button( 'Page Background' ).click( FORCE );
	eq( await page.locator( '.weeline-panel__teaser-body' ).count(), 1, 'one open at a time' );
	eq( await button( 'Scroll Pin' ).getAttribute( 'aria-expanded' ), 'false', 'the first closed' );
	await button( 'Page Background' ).click( FORCE );
	eq( await page.locator( '.weeline-panel__teaser-body' ).count(), 0, 'a second press closes it' );
	eq( await button( 'Page Background' ).getAttribute( 'aria-expanded' ), 'false', 'aria-expanded follows' );
	// Keyboard: focus, Enter opens, Enter closes; Space too.
	await button( 'Leave' ).focus();
	await page.keyboard.press( 'Enter' );
	eq( await button( 'Leave' ).getAttribute( 'aria-expanded' ), 'true', 'Enter opens' );
	ok( await page.evaluate( () => document.activeElement?.classList.contains( 'weeline-panel__pick--pro' ) ), 'focus stays on the row' );
	await page.keyboard.press( 'Enter' );
	eq( await page.locator( '.weeline-panel__teaser-body' ).count(), 0, 'Enter closes' );
	await page.keyboard.press( 'Space' );
	eq( await button( 'Leave' ).getAttribute( 'aria-expanded' ), 'true', 'Space opens' );
	await page.keyboard.press( 'Space' );
	// Leaving the list closes it for good.
	await button( 'Custom' ).click( FORCE );
	await panel( 'd.go( "list" ); d.go( "add" );' );
	eq( await page.locator( '.weeline-panel__teaser-body' ).count(), 0, 'closed again on coming back' );
	// Pressing a Pro entry writes nothing and adds nothing.
	eq( [ await setting( PLAIN, 'weeline_type' ), await setting( PLAIN, 'weeline_loop_on' ), await setting( PLAIN, 'weeline_sticky' ) ], [ '', '', '' ], 'nothing written' );
	eq( await view(), 'add', 'and the Add list stays' );
	// The search box filters them too.
	await page.locator( '.weeline-panel__search input' ).fill( 'scroll' );
	const found = ( await addList() ).flatMap( ( g ) => g.items );
	ok( found.length > 0 && found.every( ( n ) => /scroll/i.test( n ) ), 'only the matches: ' + found.join( ', ' ) );
	eq( found.filter( ( n ) => n.startsWith( 'pro:' ) ), [ 'pro:Scroll Keyframes', 'pro:Scroll Draw', 'pro:Scroll Pin', 'pro:Text on Scroll' ], 'among them the Pro ones' );
	await page.locator( '.weeline-panel__search input' ).fill( 'keyfr' );
	eq( await addList(), [ { head: 'Sequence', items: [ 'pro:Keyframes' ] }, { head: 'Scroll', items: [ 'pro:Scroll Keyframes' ] } ], 'Pro entries alone keep their categories' );
	await page.locator( '.weeline-panel__search input' ).fill( 'zzzz' );
	eq( ( await page.locator( '.weeline-panel__empty' ).textContent() ).trim(), 'Nothing matches', 'no match says so' );
} );

test( 'Add list: a Pro kind registered with the id of a teaser replaces it by the real entry', async () => {
	await openPanel( PLAIN );
	await panel( 'd.go( "add" );' );
	eq( ( await addList() ).find( ( g ) => 'Interaction' === g.head ).items.slice( -1 ), [ 'pro:Cursor Effects' ], 'the teaser first' );
	// What Weeline Pro does: register the kind (the probe's switch stands in for its controls).
	await page.evaluate( () => window.weeline.panel.registerEffectKind( 'cursor', {
		label: 'Cursor Effects',
		group: 'interaction',
		key: 'weeline_probe_on',
		icon: () => 'probe',
		owns: ( name ) => 'weeline_probe_on' === name,
		groups: [],
	} ) );
	await panel( 'd.go( "list" ); d.go( "add" );' );
	const interaction = ( await addList() ).find( ( g ) => 'Interaction' === g.head ).items;
	eq( interaction.filter( ( n ) => /Cursor/.test( n ) ), [ 'Cursor Effects' ], 'the real entry, not dimmed, and the teaser is gone' );
	eq( await page.locator( '.weeline-panel__pick--pro' ).count(), PRO_ADD.length - 1, 'the other thirteen stay' );
	await page.locator( '.weeline-panel__pick', { hasText: 'Cursor Effects' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_probe_on' ), 'the real kind adds', PLAIN );
	await panel( 'd.go( "list" );' );
	// The probe's own kind answers to the same switch, so both are listed.
	eq( await effectNames( [ 'Probe Wiggle', 'Cursor Effects' ] ), [ 'Probe Wiggle', 'Cursor Effects' ], 'and is listed' );
	// Leave the page clean for the next test: the kind cannot be unregistered.
	await openEditor();
	await load();
} );

test( 'Pro teasers: crown, a short preview on request and a link — none when Pro is active', async () => {
	await openPanel( PLAIN );
	await panel( 'd.go( "add" );' );
	const names = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__pick--pro .weeline-panel__item-name' ) ].map( ( n ) => n.textContent.trim() ) );
	eq( names, PRO_ADD, 'the teasers, in the Add list’s order' );
	eq( await page.locator( '.weeline-panel__pick--pro .weeline-panel__pro' ).count(), PRO_ADD.length, 'each with its crown' );
	eq( await page.locator( '.weeline-panel__teaser-body' ).count(), 0, 'nothing open by itself' );
	await page.locator( '.weeline-panel__teaser .weeline-panel__pick', { hasText: 'Scroll Pin' } ).click( FORCE );
	const body = page.locator( '.weeline-panel__teaser-body' );
	ok( ( await body.locator( 'p' ).textContent() ).trim().length > 20, 'a short preview' );
	eq( await body.locator( 'a' ).getAttribute( 'href' ), 'https://weeline.unistudio.co/pro/', 'the link' );
	eq( await body.locator( 'a' ).getAttribute( 'target' ), '_blank', 'opens in a new tab' );
	eq( await setting( PLAIN, 'weeline_type' ), '', 'pressing one writes nothing' );
	await shot( 'panel-teaser', '.weeline-panel' );
	await page.locator( '.weeline-panel__search input' ).fill( 'keyfr' );
	eq( await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-panel__pick--pro .weeline-panel__item-name' ) ].map( ( n ) => n.textContent.trim() ) ), [ 'Keyframes', 'Scroll Keyframes' ], 'search narrows them too' );
	// The address comes from the PHP boot data (ProLink::url()): the same as the settings screen.
	eq( await page.evaluate( () => window.weeline.config.pro.url ), 'https://weeline.unistudio.co/pro/', 'the boot data carries the Pro address' );
	// With Pro active (the probe empties the list through weeline_editor_config).
	wp( 'option', 'update', 'weeline_probe_hide_teasers', '1' );
	try {
		await openEditor();
		await load();
		await openPanel( PLAIN );
		await panel( 'd.go( "add" );' );
		eq( await page.locator( '.weeline-panel__pick--pro' ).count(), 0, 'no teasers with Pro active' );
		eq( ( await addList() ).map( ( g ) => g.head ), [ 'Appear & leave', 'Loop', 'Sequence', 'Interaction', 'Scroll' ], 'only the free groups remain (Sequence for the dimmed Timeline: a widget is told it is for Containers)' );
	} finally {
		wp( 'option', 'delete', 'weeline_probe_hide_teasers' );
	}
} );

// ── Saved: what the page stores and renders ─────────────────────────────────

test( 'Saved: the eye and Live Preview survive save and reload; the page honours them', async () => {
	await openPanel( HEAD );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await until( ( i ) => 'appear:reveal' === elementor.getContainer( i ).settings.get( 'weeline_off' ), 'hidden', HEAD );
	await openPanel( BTN );
	await page.locator( '.weeline-panel__shared .weeline-panel__row', { hasText: 'Live Preview' } ).locator( '.weeline-panel__switch' ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_editor_preview' ), 'Live Preview off', BTN );
	await saveDraft();

	// Elementor stores only what differs from a control's default (weeline_type '', weeline_effect 'fade-up').
	const head = stored( HEAD );
	eq( [ head.weeline_type ?? '', head.weeline_off, head.weeline_effect ?? 'fade-up' ], [ '', 'appear:reveal', 'fade-up' ], 'stored: the eye' );
	eq( stored( BTN ).weeline_editor_preview, '', 'stored: Live Preview off' );

	// The page: the hidden effect writes nothing; Live Preview is the editor's only.
	const html = await ( await ctx.request.get( `${ SITE }/?page_id=${ pageId }&preview=true` ) ).text();
	const tagOf = ( id ) => ( html.match( new RegExp( `<[^>]*elementor-element-${ id }[^>]*>` ) ) || [ '' ] )[ 0 ];
	ok( tagOf( HEAD ) && ! /data-weeline-motion/.test( tagOf( HEAD ) ), 'the page: no entrance for the hidden effect: ' + tagOf( HEAD ).slice( 0, 200 ) );
	ok( /data-weeline-motion/.test( tagOf( BTN ) ), 'the page: Live Preview off still plays on the site' );

	// Reload: the editor reads them back. (What the canvas plays is the
	// canvas bridge's: Elementor draws the canvas in JavaScript, so the
	// render hook's attributes never reach it — see the Canvas tests.)
	await openEditor();
	await until( ( i ) => !! elementor.getContainer( i ), 'the saved elements', HEAD, 20000 );
	await openPanel( HEAD );
	eq( await effectNames( [ 'off:Fade Up' ] ), [ 'off:Fade Up' ], 'after reload: still hidden' );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await until( ( i ) => 'reveal' === elementor.getContainer( i ).settings.get( 'weeline_type' ) && 'fade-up' === elementor.getContainer( i ).settings.get( 'weeline_effect' ), 'after reload: shown again, as it was', HEAD );
	await openPanel( BTN );
	eq( await page.locator( '.weeline-panel__shared .weeline-panel__row', { hasText: 'Live Preview' } ).locator( '.weeline-panel__switch' ).getAttribute( 'aria-checked' ), 'false', 'after reload: Live Preview shown off' );
} );

// ── The canvas: motion while you edit (Q-020) ───────────────────────────────

/** Evaluate `body` in the editor's window with the canvas's window as `w`. */
const inCanvas = ( body, arg ) => page.evaluate( ( [ b, a ] ) => {
	const w = document.getElementById( 'elementor-preview-iframe' ).contentWindow;
	return ( new Function( 'w', 'a', b ) )( w, a );
}, [ body, arg ] );

/** An element's Weeline attributes in a document (the canvas, or a page's HTML). */
const READ_ATTRS = `
	const read = ( doc, id ) => {
		const el = doc.querySelector( '.elementor-element-' + id );
		if ( ! el ) return null;
		const out = {};
		for ( const a of el.attributes ) if ( a.name.startsWith( 'data-weeline-' ) ) out[ a.name ] = a.value;
		const cls = [ 'weeline-reveal-hidden', 'weeline-reveal-touch', 'weeline-reveal-gated' ].filter( ( c ) => el.classList.contains( c ) );
		if ( cls.length ) out.class = cls.join( ' ' );
		return out;
	};`;

const canvasAttrs = ( id ) => inCanvas( READ_ATTRS + 'return read( w.document, a );', id );

/** Watch an element in the canvas for `ms`: its lowest and last opacity and scale, and its entrance. */
const watchCanvas = ( id, ms ) => inCanvas( `
	return new Promise( ( resolve ) => {
		const t0 = performance.now();
		let min = 1;
		let minScale = 1;
		const tick = () => {
			const el = w.document.querySelector( '.elementor-element-' + a.id );
			if ( el ) {
				const cs = w.getComputedStyle( el );
				min = Math.min( min, Number( cs.opacity ) );
				const m = cs.transform.match( /matrix\\(([^,]+)/ );
				if ( m ) minScale = Math.min( minScale, Number( m[ 1 ] ) );
			}
			if ( performance.now() - t0 < a.ms ) return w.requestAnimationFrame( tick );
			resolve( { min, minScale, last: el ? Number( w.getComputedStyle( el ).opacity ) : null, attr: el?.getAttribute( 'data-weeline-motion' ) || '', player: !! el?._weelineEntrance } );
		};
		tick();
	} );`, { id, ms } );

test( 'Canvas: an entrance plays when it is added, and plays again when it changes', async () => {
	await setSettings( PLAIN, { weeline_type: 'reveal', weeline_effect: 'fade-up' } );
	const first = await watchCanvas( PLAIN, 2500 );
	ok( /^from: \{opacity: 0, y: 40\}; duration: 0\.8;$/.test( first.attr ), 'written in the canvas, playing at once: ' + first.attr );
	ok( first.min < 0.3 && 1 === first.last && first.player, 'it played (lowest opacity ' + first.min + ', last ' + first.last + ')' );

	await setSettings( PLAIN, { weeline_effect: 'zoom' } );
	const second = await watchCanvas( PLAIN, 2500 );
	ok( /scale: 0\.95/.test( second.attr ), 'the new effect is written: ' + second.attr );
	ok( second.min < 0.3 && second.minScale < 0.99 && 1 === second.last, 'it played again, as the new effect (lowest opacity ' + second.min + ', scale ' + second.minScale + ')' );

	if ( SHOTS ) {
		// Mid-motion, light and dark: a slow Rise in on the Heading.
		for ( const theme of [ 'light', 'dark' ] ) {
			await page.evaluate( ( t ) => elementor.settings.editorPreferences.model.set( 'ui_theme', t ), theme );
			await select( PLAIN );
			await setSettings( PLAIN, { weeline_effect: 'fade-up', weeline_duration: 4 } );
			await until( ( i ) => {
				const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
				const o = el && Number( getComputedStyle( el ).opacity );
				return el && /duration: 4;/.test( el.getAttribute( 'data-weeline-motion' ) || '' ) && o > 0.15 && o < 0.7;
			}, 'the entrance mid-motion', PLAIN );
			await page.screenshot( { path: path.join( SHOTS, `canvas-motion-${ theme }.png` ) } );
			await setSettings( PLAIN, { weeline_duration: 0.8 } );
			await pause( 500 );
		}
	}
} );

test( 'Canvas: Live Preview off stops the motion; the eye stops it; each comes back', async () => {
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.hasAttribute( 'data-weeline-motion' ), 'the Heading’s entrance in the canvas', HEAD );

	await setSettings( HEAD, { weeline_editor_preview: '' } );
	await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		return el && ! el.hasAttribute( 'data-weeline-motion' ) && ! el._weelineEntrance && '1' === getComputedStyle( el ).opacity;
	}, 'Live Preview off: no entrance, the Heading shown as it is', HEAD );

	await setSettings( HEAD, { weeline_editor_preview: 'yes' } );
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?._weelineEntrance, 'Live Preview on: the entrance again', HEAD );

	await openPanel( HEAD );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		return el && ! el.hasAttribute( 'data-weeline-motion' ) && ! el._weelineEntrance;
	}, 'the eye: no entrance', HEAD );
	await page.locator( '.weeline-panel__eye' ).first().click();
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?._weelineEntrance, 'the eye again: the entrance is back', HEAD );
} );

/** [ start, end ] of the drawn part of the first path in an element of the canvas, 0..1 (what Anime writes: spec of tests/kit/run.mjs). */
const drawnIn = ( id ) => inCanvas( `
	const p = w.document.querySelector( ".elementor-element-" + a + " path" );
	if ( ! p || ! p.hasAttribute( "stroke-dasharray" ) ) return null;
	const offset = Number( p.getAttribute( "stroke-dashoffset" ) );
	const dash = Number( String( p.getAttribute( "stroke-dasharray" ) ).split( /[\\s,]+/ )[ 0 ] );
	return [ -offset / 1000, ( dash - offset ) / 1000 ];`, id );

test( 'Canvas: SVG Draw is written and plays while Live Preview is on, plays again when a control changes, and stops with Live Preview off', async () => {
	await setSettings( DRAW, { weeline_draw: 'yes', weeline_draw_start: 'load', weeline_draw_duration: 0.3, weeline_draw_ease: 'linear' } );
	await until( ( i ) => /start: load; dir: in; dur: 0\.3;/.test( document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.getAttribute( 'data-weeline-draw' ) || '' ), 'data-weeline-draw in the canvas', DRAW );
	await until( async ( i ) => {
		const p = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i + ' path' );
		if ( ! p || ! p.hasAttribute( 'stroke-dasharray' ) ) return false;
		const offset = Number( p.getAttribute( 'stroke-dashoffset' ) );
		return ( Number( String( p.getAttribute( 'stroke-dasharray' ) ).split( /[\s,]+/ )[ 0 ] ) - offset ) / 1000 > 0.99;
	}, 'the outline drawn in', DRAW, 10000 );

	// A control changes: the draw starts over (the outline is back near nothing, and runs again).
	await setSettings( DRAW, { weeline_draw_duration: 8, weeline_draw_dir: 'in' } );
	await until( ( i ) => /dur: 8;/.test( document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.getAttribute( 'data-weeline-draw' ) || '' ), 'the new value in the canvas', DRAW );
	await pause( 700 );
	const [ , end ] = await drawnIn( DRAW );
	ok( end < 0.6, 'the draw started over: drawn ' + end );
	await pause( 600 );
	const [ , later ] = await drawnIn( DRAW );
	ok( later > end, 'and is running: ' + end + ' → ' + later );

	// Live Preview off: nothing written, the shapes as the SVG has them.
	await setSettings( DRAW, { weeline_editor_preview: '' } );
	await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		const p = el?.querySelector( 'path' );
		return el && ! el.hasAttribute( 'data-weeline-draw' ) && p && ! p.hasAttribute( 'stroke-dasharray' );
	}, 'Live Preview off: no Draw, the SVG as it is', DRAW );
	await setSettings( DRAW, { weeline_editor_preview: 'yes' } );
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.hasAttribute( 'data-weeline-draw' ), 'Live Preview on: Draw again', DRAW );
	await setSettings( DRAW, { weeline_draw: '' } );
	await until( ( i ) => ! document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.hasAttribute( 'data-weeline-draw' ), 'Draw off: the attribute is gone', DRAW );
} );

test( 'Canvas: a Draw that replays after an edit never shows its finished outline first (Q-073)', async () => {
	await setSettings( DRAW, { weeline_draw: 'yes', weeline_draw_start: 'load', weeline_draw_dir: 'in', weeline_draw_duration: 0.4, weeline_draw_ease: 'linear' } );
	await until( ( i ) => /dur: 0\.4;/.test( document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.getAttribute( 'data-weeline-draw' ) || '' ), 'Draw in the canvas', DRAW );
	await pause( 1200 );
	// Every frame from the edit until it draws again: the stroke as painted (computed).
	const frames = await page.evaluate( ( i ) => new Promise( ( done ) => {
		const w = document.getElementById( 'elementor-preview-iframe' ).contentWindow;
		const out = [];
		const t0 = performance.now();
		const read = () => {
			const p = w.document.querySelector( '.elementor-element-' + i + ' path' );
			out.push( p ? w.getComputedStyle( p ).strokeDasharray : 'gone' );
			if ( performance.now() - t0 < 700 ) w.requestAnimationFrame( read );
			else done( out );
		};
		$e.run( 'document/elements/settings', { container: elementor.getContainer( i ), settings: { weeline_draw_duration: 0.5 }, options: { external: true } } );
		w.requestAnimationFrame( read );
	} ), DRAW );
	// The frames before the edit's render show the old drawing, finished ("1000px, 0px"); after it, never "none".
	const firstNew = frames.findIndex( ( f ) => '1000px, 0px' !== f );
	const bare = frames.slice( firstNew ).filter( ( f ) => 'none' === f ).length;
	eq( bare, 0, 'frames with the whole outline after the re-render: ' + frames.join( ' | ' ).slice( 0, 400 ) );
	ok( frames.slice( firstNew ).some( ( f ) => /^[\d.]+px, [\d.]+px$/.test( f ) && '1000px, 0px' !== f ), 'and it draws again' );
	await setSettings( DRAW, { weeline_draw: '' } );
} );

test( 'Conflicts: Scroll Effects keep their property, and the entrance skips just that — one line, on both tabs (Q-069)', async () => {
	// HEAD's entrance is Fade Up (opacity and vertical position); a Fade row takes the opacity.
	const explain = () => page.evaluate( ( i ) => window.weeline.conflicts.explain( elementor.getContainer( i ) ).warnings, HEAD );
	eq( Object.values( await explain() ).flat().length, 0, 'no line before' );
	await setSettings( HEAD, { weeline_scroll_fx: 'yes', weeline_sfx_fade: 'yes' } );
	await pause( 400 );
	const w = await explain();
	// A line is { template, args }: put it together as the panel does.
	const text = ( l ) => 'string' === typeof l ? l : l.template.replace( /%(\d)\$s/g, ( _, n ) => {
		const a = l.args[ n - 1 ];
		return a && 'object' === typeof a ? a.plain : String( a );
	} );
	const kept = ( list ) => ( list || [] ).map( text ).filter( ( l ) => /Scroll Effects keeps this element’s .*opacity.* while the page scrolls/.test( l ) );
	eq( [ kept( w.entrance ).length, kept( w.scroll ).length ], [ 1, 1 ], 'the line on the Entrance and the Scroll tab: ' + JSON.stringify( w ) );
	ok( ! /position/.test( kept( w.entrance )[ 0 ] ), 'it names only what the Scroll Effect keeps: ' + kept( w.entrance )[ 0 ] );
	// A Vertical row takes the position too.
	await setSettings( HEAD, { weeline_sfx_y: 'yes' } );
	await pause( 400 );
	const both = kept( ( await explain() ).entrance );
	ok( 1 === both.length && /position/.test( both[ 0 ] ), 'with Vertical as well, one line names both: ' + both.join( ' | ' ) );
	await setSettings( HEAD, { weeline_scroll_fx: '', weeline_sfx_fade: '', weeline_sfx_y: '' } );
	await pause( 400 );
	eq( Object.values( await explain() ).flat().length, 0, 'gone with Scroll Effects off' );
} );

test( 'Conflicts: SVG Draw takes no part in them — it adds no line, and only marks the Entrance tab as in use', async () => {
	await setSettings( HEAD, { weeline_loop_on: 'yes', weeline_loop: 'float', weeline_interaction: 'hover', weeline_interaction_effect: 'lift', weeline_scroll_fx: 'yes', weeline_sfx_y: 'yes', weeline_sticky: 'yes' } );
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.hasAttribute( 'data-weeline-sticky' ), 'the layers written in the canvas', HEAD );
	await pause( 500 );
	const before = await page.evaluate( ( i ) => window.weeline.conflicts.explain( elementor.getContainer( i ) ), HEAD );
	const attrsBefore = await canvasAttrs( HEAD );
	await setSettings( HEAD, { weeline_draw: 'yes', weeline_draw_dir: 'in-out', weeline_draw_fill: 'fade' } );
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.hasAttribute( 'data-weeline-draw' ), 'Draw written in the canvas', HEAD );
	await pause( 400 );
	const after = await page.evaluate( ( i ) => window.weeline.conflicts.explain( elementor.getContainer( i ) ), HEAD );
	eq( after.warnings, before.warnings, 'the same lines with Draw on' );
	eq( Object.values( after.warnings ).flat().length, Object.values( before.warnings ).flat().length, 'no line more' );
	// What the page does is the same: Draw's attribute is added, no other layer loses anything.
	const attrsAfter = await canvasAttrs( HEAD );
	ok( /dir: in-out;/.test( attrsAfter[ 'data-weeline-draw' ] || '' ), 'Draw written: ' + JSON.stringify( attrsAfter ) );
	delete attrsAfter[ 'data-weeline-draw' ];
	eq( sorted( attrsAfter ), sorted( attrsBefore ), 'every other layer written as before' );
	// On a bare element: nothing to explain, the Entrance tab marked.
	await setSettings( PLAIN, { weeline_draw: 'yes' } );
	const bare = await page.evaluate( ( i ) => window.weeline.conflicts.explain( elementor.getContainer( i ) ), PLAIN );
	eq( Object.values( bare.warnings ).flat(), [], 'a bare element with Draw: no line' );
	eq( bare.inUse.entrance, true, 'the Entrance tab is in use' );
	eq( [ bare.inUse.interaction, bare.inUse.scroll ], [ false, false ], 'the others are not' );
} );

/** Open the Weeline section of an element in Elementor's panel, unfolded, on a tab. */
async function openSection( id, tab ) {
	await page.evaluate( () => localStorage.setItem( 'weelineFolded', '0' ) );
	await select( id );
	await page.evaluate( ( i ) => {
		const c = elementor.getContainer( i );
		$e.run( 'panel/editor/open', { model: c.model, view: c.view } );
		const p = elementor.getPanelView().getCurrentPageView();
		p.activateTab( 'advanced' );
		p.activateSection( 'weeline_section_motion' );
		p.render();
	}, id );
	await page.locator( `#elementor-panel .elementor-control-weeline_tab_${ tab }` ).first().click();
}

const slotText = ( tab ) => page.evaluate( ( t ) => [ ...document.querySelectorAll( `#elementor-panel [data-weeline-warnings="${ t }"]` ) ].map( ( n ) => n.textContent.trim() ).join( ' | ' ), tab );
const tabMark = ( tab ) => page.evaluate( ( t ) => {
	const head = document.querySelector( `#elementor-panel .elementor-control-weeline_tab_${ t }` );
	return head ? ( head.classList.contains( 'weeline-tab--clash' ) ? 'clash' : ( head.classList.contains( 'weeline-tab--set' ) ? 'set' : '' ) ) : null;
}, tab );

test( 'Warnings: a real conflict is explained in its tab, and the explanation clears when it is fixed', async () => {
	await setSettings( PLAIN, { weeline_mouse_magnet: 'yes', weeline_interaction: 'hover', weeline_interaction_effect: 'lift' } );
	await openSection( PLAIN, 'interaction' );
	const text = await until( () => document.querySelector( '#elementor-panel [data-weeline-warnings="interaction"]' )?.textContent.trim(), 'a warning in the Interaction tab' );
	eq( text, 'Hover / Click is skipped here: Magnetic already drives its vertical position.', 'the line' );
	eq( await page.evaluate( () => [ ...document.querySelectorAll( '#elementor-panel [data-weeline-warnings="interaction"] b' ) ].map( ( b ) => b.textContent ) ), [ 'Hover / Click', 'Magnetic' ], 'the layers in bold' );
	ok( await page.evaluate( () => document.querySelector( '#elementor-panel .elementor-control-weeline_warn_interaction' ).getBoundingClientRect().height > 20 ), 'the slot shows' );
	eq( await tabMark( 'interaction' ), 'clash', 'the Interaction tab is marked amber' );
	eq( await tabMark( 'entrance' ), '', 'the Entrance tab is not marked' );
	// What the page does is what is explained: no Hover in the canvas.
	const attrs = await canvasAttrs( PLAIN );
	ok( ! attrs[ 'data-weeline-trigger' ] && /magnet: true/.test( attrs[ 'data-weeline-mouse' ] || '' ), 'the canvas has Magnetic and no Hover: ' + JSON.stringify( attrs ) );

	if ( SHOTS ) {
		for ( const theme of [ 'light', 'dark' ] ) {
			await page.evaluate( ( t ) => elementor.settings.editorPreferences.model.set( 'ui_theme', t ), theme );
			await pause( 600 );
			const slot = page.locator( '#elementor-panel .elementor-control-weeline_warn_interaction' );
			await slot.scrollIntoViewIfNeeded();
			await page.screenshot( { path: path.join( SHOTS, `warning-${ theme }.png` ), clip: await page.locator( '#elementor-panel' ).boundingBox() } );
		}
	}

	await setSettings( PLAIN, { weeline_mouse_track: 'yes' } );
	await until( () => /Mouse Follow and Magnetic both move this element\. Only Magnetic runs\./.test( document.querySelector( '#elementor-panel [data-weeline-warnings="interaction"]' )?.textContent || '' ), 'the Mouse Follow line' );

	await setSettings( PLAIN, { weeline_interaction_effect: 'grow', weeline_mouse_track: '' } );
	await until( () => '' === document.querySelector( '#elementor-panel [data-weeline-warnings="interaction"]' )?.innerHTML, 'the slot empty once fixed' );
	ok( await page.evaluate( () => 0 === document.querySelector( '#elementor-panel .elementor-control-weeline_warn_interaction' ).getBoundingClientRect().height ), 'the empty slot takes no room' );
	eq( await tabMark( 'interaction' ), 'set', 'the Interaction tab is marked in use' );
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.getAttribute( 'data-weeline-trigger' ), 'the Hover back in the canvas', PLAIN );

	// A pin: Sticky over the entrance, said in the Entrance and Scroll tabs.
	await setSettings( HEAD, { weeline_sticky: 'yes' } );
	await openSection( HEAD, 'entrance' );
	const pinned = await until( () => document.querySelector( '#elementor-panel [data-weeline-warnings="entrance"]' )?.textContent.trim(), 'the pin line' );
	ok( /^Sticky owns this element’s position, so the entrance skips its vertical position/.test( pinned ), 'the pin line: ' + pinned );
	ok( /Sticky owns this element’s position/.test( await slotText( 'scroll' ) ), 'said in the Scroll tab too' );
	await page.evaluate( () => localStorage.removeItem( 'weelineFolded' ) );
} );

test( 'Probe: its conflict rule, line and tab mark (weeline.conflicts) and its canvas attribute (weeline.canvas.extend)', async () => {
	ok( await inCanvas( 'return !! w.weelineProbeCanvas;' ), 'the probe’s canvas script ran' );
	await setSettings( PLAIN, { weeline_probe_on: 'yes', weeline_probe_amount: 7, weeline_velocity_skew: 'yes' } );
	const attrs = await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		return el?.getAttribute( 'data-weeline-probe' ) && { probe: el.getAttribute( 'data-weeline-probe' ), skew: el.getAttribute( 'data-weeline-velocity-skew' ) };
	}, 'the probe’s attribute in the canvas', PLAIN );
	eq( attrs, { probe: 'amount: 7;', skew: 'max: 0;' }, 'its attribute; its rule took Scroll Speed\'s lean (the rest of Scroll Speed still runs)' );
	const told = await page.evaluate( ( i ) => window.weeline.conflicts.explain( elementor.getContainer( i ) ), PLAIN );
	eq( told.warnings.scroll.length, 2, 'two lines in the Scroll tab' );
	ok( told.inUse.scroll, 'the Scroll tab is in use' );
	await openSection( PLAIN, 'scroll' );
	const text = await until( () => document.querySelector( '#elementor-panel [data-weeline-warnings="scroll"]' )?.textContent.trim(), 'the Scroll tab’s lines' );
	ok( /Scroll Speed leans nothing here: (something else|Probe Wiggle) already skews this element/.test( text ) && /Probe Wiggle takes the skew here\./.test( text ), 'the free line and the probe’s: ' + text );
	await page.evaluate( () => localStorage.removeItem( 'weelineFolded' ) );
} );

test( 'Editor options (N-11): weeline.editor.optionsOf and optionLabel read a control’s choices, its groups flattened', async () => {
	const r = await page.evaluate( ( i ) => {
		const c = elementor.getContainer( i );
		const e = window.weeline.editor;
		const effects = e.optionsOf( c, 'weeline_effect' );
		return {
			pairs: effects.every( ( p ) => Array.isArray( p ) && 2 === p.length && 'string' === typeof p[ 0 ] && 'string' === typeof p[ 1 ] ),
			values: effects.map( ( [ v ] ) => v ),
			label: e.optionLabel( c, 'weeline_effect', 'fade-up' ),
			found: ( effects.find( ( [ v ] ) => 'fade-up' === v ) || [] )[ 1 ],
			unknown: [ e.optionsOf( c, 'weeline_nothing_here' ), e.optionLabel( c, 'weeline_effect', 'no-such-effect' ) ],
		};
	}, PLAIN );
	ok( r.pairs && r.values.includes( 'fade-up' ) && r.values.includes( 'fade' ), 'the effect list as [ value, label ] pairs, from its groups: ' + r.values.slice( 0, 6 ).join( ', ' ) );
	eq( new Set( r.values ).size, r.values.length, 'each value once' );
	ok( '' !== r.label && r.label === r.found, 'optionLabel gives the label optionsOf lists: ' + r.label );
	eq( r.unknown, [ [], '' ], 'an unknown control or value has none' );
} );

test( 'Seams for Pro (N-18, N-20, N-21): hideRow hides a panel row and gives it back, timelineTrigger writes a trigger in the canvas, mapOf reads a Timeline', async () => {
	// N-21: a row hidden for one element only, display only.
	await setSettings( PLAIN, { weeline_type: 'reveal', weeline_effect: 'fade-up', weeline_plays: 'every' } );
	await openPanel( PLAIN, 'appear' );
	const rowsOf = () => page.evaluate( ( i ) => window.weeline.panel.sharedRows ? [ ...document.querySelectorAll( '#elementor-panel .weeline-panel__row, .weeline-panel .weeline-panel__row' ) ].map( ( r ) => r.textContent.trim() ).join( '|' ) : '', PLAIN );
	const before = await rowsOf();
	ok( /Plays/i.test( before ), 'the Plays row shows: ' + before.slice( 0, 160 ) );
	await page.evaluate( () => { window.__hide = window.weeline.panel.hideRow( ( c, name ) => 'weeline_plays' === name ); } );
	await until( () => ! [ ...document.querySelectorAll( '.weeline-panel__row' ) ].some( ( r ) => /Plays/i.test( r.textContent ) ), 'the Plays row to go' );
	eq( await setting( PLAIN, 'weeline_plays' ), 'every', 'its value is kept' );
	await page.evaluate( () => window.__hide() );
	await until( () => [ ...document.querySelectorAll( '.weeline-panel__row' ) ].some( ( r ) => /Plays/i.test( r.textContent ) ), 'the Plays row back' );

	// A row placeholder (Pro's Customize, Q-106 bug 4): an empty number shows it; a def
	// with only a placeholder leaves the row's label and type alone. Fields can't be
	// unregistered, so this one answers only while the test's flag is set.
	const delayInput = () => page.evaluate( () => {
		const r = [ ...document.querySelectorAll( '.weeline-panel__row' ) ].find( ( x ) => /^\s*Delay/.test( x.textContent ) );
		const i = r?.querySelector( 'input[type=text]' );
		return i ? { label: r.querySelector( '.weeline-panel__label' )?.textContent.trim(), value: i.value, placeholder: i.placeholder } : null;
	} );
	const plainDelay = await delayInput();
	await page.evaluate( () => {
		window.__ph = true;
		window.weeline.panel.registerField( ( name ) => 'weeline_delay' === name, { placeholder: ( c, name ) => ( window.__ph ? '0.25 ' + c.id.length + name.length : undefined ) } );
		window.weeline.panel.go( 'list' );
	} );
	await panel( 'd.edit( "appear" );' );
	const withPh = await until( () => {
		const r = [ ...document.querySelectorAll( '.weeline-panel__row' ) ].find( ( x ) => /^\s*Delay/.test( x.textContent ) );
		const i = r?.querySelector( 'input[type=text]' );
		return i && i.placeholder.startsWith( '0.25' ) ? { label: r.querySelector( '.weeline-panel__label' )?.textContent.trim(), value: i.value, placeholder: i.placeholder } : null;
	}, 'the registered placeholder' );
	eq( [ withPh.label, withPh.value, withPh.placeholder ], [ plainDelay.label, plainDelay.value, '0.25 713' ], 'the placeholder is the function\'s (it gets the element and the name); label and value unchanged' );
	await page.evaluate( () => { window.__ph = false; } );
	await setSettings( PLAIN, { weeline_type: '', weeline_effect: 'fade-up', weeline_plays: 'once' } );

	// N-18: a trigger of an extension's is written, and free does not autoplay it.
	const t = await inCanvas( `
		const c = w.weeline.canvas;
		const s = { weeline_type: 'timeline', weeline_timeline_trigger: 'scroll', weeline_timeline_repeat: 0 };
		const before = c.attributes( s )[ 'data-weeline-timeline' ];
		const off = c.timelineTrigger( ( trigger, settings ) => ( 'scroll' === trigger ? 'scroll: true; scrub: 1;' : '' ) );
		const bad = c.timelineTrigger( () => { throw new Error( 'boom' ); } );
		const hooked = c.attributes( s )[ 'data-weeline-timeline' ];
		const other = c.attributes( { weeline_type: 'timeline', weeline_timeline_trigger: 'autoplay' } )[ 'data-weeline-timeline' ];
		off(); bad();
		return { before, hooked, other, after: c.attributes( s )[ 'data-weeline-timeline' ] };
	` );
	eq( [ t.before, t.hooked, t.other, t.after ], [ 'autoplay: true;', 'scroll: true; scrub: 1;', 'autoplay: true;', 'autoplay: true;' ], 'the hook writes its fields, others keep autoplay, removing it goes back' );
	for ( let i = errors.length - 1; i >= 0; i-- ) if ( errors[ i ].includes( 'a canvas timeline trigger hook failed' ) ) errors.splice( i, 1 );

	// N-20 and N-16 need a built Timeline and the dock.
	await openDock();
	await pause( 600 );
	const map = await inCanvas( `const el = w.document.querySelector( '.elementor-element-' + a ); const m = w.weeline.timelines.mapOf( el );
		return m && { d: m.duration > 0, rows: m.rows.map( ( r ) => [ !! r.el, r.start, r.end ] ), labels: typeof m.labels, none: w.weeline.timelines.mapOf( w.document.body ) };`, DOCK );
	ok( map && map.d && map.rows.length >= 2 && map.rows.every( ( [ e, a, b ] ) => e && b > a ) && 'object' === map.labels && null === map.none, 'mapOf gives the rows with start < end, null for a non-Timeline: ' + JSON.stringify( map ) );
	const played = await page.evaluate( () => {
		const d = window.weeline.dock;
		return { ok: d.playSpan( 0.2, 0.6 ), bad: d.playSpan( 'x', 1 ) };
	} );
	eq( played, { ok: true, bad: false }, 'playSpan plays a span, and refuses a bad one' );
	await until( () => window.weeline.dock.time() >= 0.55, 'the playhead to reach the span end' );
	await pause( 400 );
	ok( await page.evaluate( () => window.weeline.dock.time() < 0.75 ), 'and it stops there' );
} );

test( 'Canvas extend context (N-10b): an extension is told the conflict rule, the media query and whether it is a Container, as PHP’s weeline_resolve is', async () => {
	await inCanvas( `
		w.__ctxOff = w.weeline.canvas.extend( ( container, settings, attrs, ctx ) => {
			if ( a !== container.id || ! ctx ) return {};
			ctx.resolved.pin = 'changed by one extension';
			return { 'data-weeline-probe-ctx': JSON.stringify( ctx ) };
		} );
		w.__ctxSecond = w.weeline.canvas.extend( ( container, settings, attrs, ctx ) => ( a === container.id ? { 'data-weeline-probe-pin': ctx.resolved.pin } : {} ) );
	`, PLAIN );
	await setSettings( PLAIN, { weeline_type: 'reveal', weeline_effect: 'fade-up', weeline_sticky: 'yes', weeline_mobile_off: 'yes' } );
	const got = await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		const ctx = el?.getAttribute( 'data-weeline-probe-ctx' );
		return ctx && /from:/.test( el.getAttribute( 'data-weeline-motion' ) || '' ) && { ctx: JSON.parse( ctx ), pin: el.getAttribute( 'data-weeline-probe-pin' ), motion: el.getAttribute( 'data-weeline-motion' ) };
	}, 'the extension’s attribute in the canvas', PLAIN );
	eq( Object.keys( got.ctx ), [ 'resolved', 'media', 'container' ], 'the fourth argument has resolved, media and container' );
	eq( got.ctx.resolved.skip.entrance, [ 'y' ], 'resolved: the pin takes the entrance’s rise' );
	ok( '' !== got.ctx.media && got.motion.includes( "media: '" + got.ctx.media + "'" ), 'media is the query the element’s own attribute carries: ' + got.ctx.media );
	eq( got.ctx.container, false, 'a widget is not a Container' );
	eq( got.pin, 'sticky', 'each extension gets its own copy' );
	await inCanvas( 'w.__ctxOff(); w.__ctxSecond();' );
	await setSettings( PLAIN, { weeline_type: '', weeline_effect: 'fade-up', weeline_sticky: '', weeline_mobile_off: '' } );
} );

test( 'Canvas media query hooks (weeline.canvas.mediaQuery, N-07): every media: key and the reveal gate follow them; removing one goes back', async () => {
	const r = await inCanvas( `
		const c = w.weeline.canvas;
		const s = { weeline_type: 'reveal', weeline_effect: 'fade', weeline_loop_on: 'yes', weeline_interaction: 'hover', weeline_interaction_effect: 'fade', weeline_interaction_hidden: 'yes',
			weeline_draw: 'yes', weeline_sticky: 'yes', weeline_scroll_fx: 'yes', weeline_sfx_y: 'yes', weeline_mouse_tilt: '', weeline_velocity_skew: '' };
		// data-weeline-trigger names the trigger ("hover"); it carries no media key.
		const medias = ( a ) => Object.entries( a ).filter( ( [ k ] ) => k.startsWith( 'data-weeline-' ) && 'data-weeline-trigger' !== k ).map( ( [ k, v ] ) => [ k, ( String( v ).match( /media: '([^']*)'/ ) || [] )[ 1 ] || '' ] );
		const before = c.attributes( s );
		const seen = [];
		const offA = c.mediaQuery( ( q, settings ) => { seen.push( [ q, settings.weeline_type ] ); return '(min-width: 1px) and (max-width: 2px)'; } );
		const offB = c.mediaQuery( ( q ) => q + ' and (orientation: landscape)' );
		const offBad = c.mediaQuery( () => { throw new Error( 'boom' ); } );
		const hooked = c.attributes( s );
		offA(); offB(); offBad();
		const after = c.attributes( s );
		return { before: medias( before ), hooked: medias( hooked ), after: medias( after ), seen, cls: [ before.class || '', hooked.class || '', after.class || '' ] };
	` );
	ok( r.before.length >= 4 && r.before.every( ( [ , m ] ) => '' === m ), 'no hook, no Turn off on mobile: no media key (' + r.before.map( ( [ k ] ) => k ).join( ', ' ) + ')' );
	ok( r.hooked.every( ( [ , m ] ) => '(min-width: 1px) and (max-width: 2px) and (orientation: landscape)' === m ), 'every attribute carries the hooks\' query, in order: ' + JSON.stringify( r.hooked ) );
	eq( r.seen[ 0 ], [ '', 'reveal' ], 'a hook gets the query so far and the settings' );
	ok( ! /weeline-reveal-gated/.test( r.cls[ 0 ] ) && /weeline-reveal-gated/.test( r.cls[ 1 ] ) && ! /weeline-reveal-gated/.test( r.cls[ 2 ] ), 'Hidden Until Triggered is gated only while a query applies: ' + JSON.stringify( r.cls ) );
	eq( r.after, r.before, 'removed: back to the free switch' );
	// The throwing hook is skipped and reported once (the query stays as it was):
	// that console error is this test's, not a failure of the page.
	const reported = errors.filter( ( e ) => e.includes( 'a canvas media query hook failed' ) );
	eq( reported.length, 1, 'the throwing hook is reported once' );
	for ( let i = errors.length - 1; i >= 0; i-- ) if ( errors[ i ].includes( 'a canvas media query hook failed' ) ) errors.splice( i, 1 );
} );

test( 'Effect values hooks (weeline.conflicts.effectValues, N-09): the canvas attributes and the conflict explainer both read them; removing one goes back', async () => {
	// A fade does not move x; Sticky pins the element, so it only matters once x is there.
	const fade = { weeline_type: 'reveal', weeline_effect: 'fade', weeline_interaction: 'hover', weeline_interaction_effect: 'grow' };
	await setSettings( PLAIN, { ...fade, weeline_sticky: 'yes' } );
	const told = () => page.evaluate( ( i ) => JSON.stringify( window.weeline.conflicts.explain( elementor.getContainer( i ) ).warnings.entrance ), PLAIN );
	const toldWhen = async ( want, what ) => {
		for ( let i = 0; i < 60; i++ ) {
			const t = await told();
			if ( want === /horizontal position/.test( t ) ) return t;
			await pause( 100 );
		}
		throw new Fail( 'timed out waiting for ' + what );
	};
	const canvas = ( sticky ) => inCanvas( `
		const attrs = w.weeline.canvas.attributes( { weeline_type: 'reveal', weeline_effect: 'fade', weeline_interaction: 'hover', weeline_interaction_effect: 'grow', weeline_sticky: a ? 'yes' : '' } );
		return { motion: attrs[ 'data-weeline-motion' ] || '', anim: attrs[ 'data-weeline-trigger-anim' ] || '' };
	`, sticky );

	const before = { told: await told(), plain: await canvas( false ) };
	ok( ! /horizontal position/.test( before.told ), 'before: a pin skips nothing of a fade: ' + before.told );
	ok( ! /x:/.test( before.plain.motion ), 'before: no x in the canvas attribute: ' + before.plain.motion );

	const seen = await page.evaluate( () => {
		window.__effectSeen = [];
		window.__effectOff = [
			window.weeline.conflicts.effectValues( ( values, layer, settings ) => {
				window.__effectSeen.push( [ layer, settings.weeline_effect ] );
				return 'entrance' === layer ? { ...values, x: 123 } : { ...values, y: 'bad', unknown: 5 };
			} ),
			window.weeline.conflicts.effectValues( () => { throw new Error( 'boom' ); } ),
		];
		return window.weeline.conflicts.effectValueHooks().length;
	} );
	eq( seen, 2, 'both functions are registered in the editor window' );

	const hooked = { told: await toldWhen( true, 'the explainer to see x as moved' ), plain: await canvas( false ) };
	ok( /x: 123/.test( hooked.plain.motion ), 'the canvas attribute carries x 123 (read through window.top): ' + hooked.plain.motion );
	ok( ! /y:/.test( hooked.plain.anim ) && /scale: 1.05/.test( hooked.plain.anim ), 'a wrong kind of value falls back to the preset’s, an unknown field is dropped: ' + hooked.plain.anim );
	ok( await page.evaluate( () => window.__effectSeen.some( ( [ l, e ] ) => 'entrance' === l && 'fade' === e ) && window.__effectSeen.some( ( [ l ] ) => 'interaction' === l ) ), 'a function is told the layer and the settings' );

	await page.evaluate( () => { window.__effectOff.forEach( ( off ) => off() ); } );
	eq( await page.evaluate( () => window.weeline.conflicts.effectValueHooks().length ), 0, 'unregistered' );
	const after = { told: await toldWhen( false, 'the explainer back to the preset' ), plain: await canvas( false ) };
	eq( after, before, 'removed: the explainer and the canvas are back to the preset' );

	// The throwing function is skipped and reported (the values stay as they were):
	// those console errors are this test's, not a failure of the page.
	const reported = errors.filter( ( e ) => e.includes( 'an effect values hook failed' ) );
	ok( reported.length >= 1, 'the throwing function is reported' );
	for ( let i = errors.length - 1; i >= 0; i-- ) if ( errors[ i ].includes( 'an effect values hook failed' ) ) errors.splice( i, 1 );

	await setSettings( PLAIN, { weeline_type: '', weeline_effect: 'fade-up', weeline_interaction: '', weeline_interaction_effect: 'grow', weeline_sticky: '' } );
} );

// ── Parity: the canvas writes what PHP writes ───────────────────────────────

const P = ( n ) => 'c' + String( n ).padStart( 6, '0' );
const PW = ( n, settings ) => heading( P( n ), 'Case ' + n, settings );
const PC = ( n, settings, elements = [] ) => ( { id: P( n ), elType: 'container', isInner: false, settings: Object.assign( { _title: 'Case ' + n }, settings ), elements } );

/**
 * Every free control that writes an attribute, alone and in the conflicts
 * that change what is written (and the probe's extension). Values are stored
 * as Elementor stores them — numbers and strings both — so PHP's casts and
 * the canvas's have to agree.
 */
const PARITY = [
	PC( 1, {}, [
		PW( 2, { weeline_type: 'reveal' } ),
		PW( 3, { weeline_type: 'reveal', weeline_effect: 'zoom-up', weeline_duration: '1.25', weeline_delay: 0.3, weeline_ease: 'expo', weeline_plays: 'every' } ),
		PW( 40, { weeline_type: 'reveal', weeline_effect: 'fade-left', weeline_plays: 'reverse', weeline_selector: " .x'y;z ", weeline_position: '+=0.2' } ),
		PW( 5, { weeline_type: 'reveal', weeline_effect: 'pop', weeline_duration: 1.5 } ),
		PW( 6, { weeline_type: 'reveal', weeline_effect: 'flip-up' } ),
		PW( 7, { weeline_type: 'reveal', weeline_effect: 'swing', weeline_ease: 'spring-bouncy' } ),
		PW( 8, { weeline_type: 'reveal', weeline_effect: 'skew-up' } ),
		PW( 9, { weeline_type: 'reveal', weeline_effect: 'blur-up', weeline_mobile_off: 'yes' } ),
		PW( 10, { weeline_type: 'reveal', weeline_effect: 'circle', weeline_stagger: 'yes' } ),
		PW( 11, { weeline_type: 'split', weeline_effect: 'fade-up-blur', weeline_split_by: 'chars', weeline_split_mask: 'lines', weeline_stagger: 'yes', weeline_stagger_duration: '0.05' } ),
		PW( 12, { weeline_type: 'split', weeline_split_mask: 'bogus', weeline_ease: 'no-such-ease' } ),
		PW( 16, { weeline_loop_on: 'yes' } ),
		PW( 17, { weeline_type: 'reveal', weeline_loop_on: 'yes', weeline_loop: 'pulse', weeline_loop_reverse: 'yes', weeline_loop_gap: 1.5, weeline_loop_count: '3', weeline_loop_offset: '0.25', weeline_loop_random: 'yes', weeline_loop_organic: 'yes', weeline_loop_origin_x: 'left', weeline_loop_origin_y: 'bottom', weeline_loop_play: 'hover-pause', weeline_loop_duration: 2.5, weeline_loop_amount: { unit: 'px', size: 7, sizes: [] } } ),
		PW( 18, { weeline_loop_on: 'yes', weeline_loop: 'shimmer', weeline_loop_organic: 'yes', weeline_loop_reverse: 'yes', weeline_loop_amount: { unit: 'px', size: '', sizes: [] } } ),
		PW( 20, { weeline_loop_on: 'yes', weeline_loop_origin_x: 'left', weeline_loop_gap: 100, weeline_loop_play: 'hover' } ),
		PW( 21, { weeline_interaction: 'hover' } ),
		PW( 22, { weeline_interaction: 'click', weeline_interaction_effect: 'lift', weeline_interaction_on: 'parent', weeline_interaction_duration: '0.5', weeline_interaction_ease: 'sharp', weeline_interaction_hidden: 'yes', weeline_interaction_hidden_touch: 'yes' } ),
		PW( 23, { weeline_interaction: 'hover', weeline_interaction_effect: 'pop', weeline_interaction_selector: '.img', weeline_loop_on: 'yes', weeline_loop: 'bob' } ),
		PW( 24, { weeline_interaction: 'hover', weeline_interaction_effect: 'fade', weeline_interaction_hidden: 'yes' } ),
		PW( 25, { weeline_interaction: 'hover', weeline_interaction_effect: 'fade' } ),
		PW( 26, { weeline_mouse_track: 'yes', weeline_mouse_track_dir: 'against', weeline_mouse_track_strength: 50, weeline_mouse_track_rel: 'element', weeline_mouse_track_smooth: '1.2' } ),
		PW( 27, { weeline_mouse_tilt: 'yes', weeline_mouse_tilt_max: 20, weeline_mouse_tilt_scale: 1.1, weeline_mouse_tilt_speed: '600', weeline_mouse_tilt_glare: '', weeline_mouse_tilt_depth: '.a;b' } ),
		PW( 28, { weeline_mouse_magnet: 'yes', weeline_mouse_magnet_strength: 0.6, weeline_mouse_magnet_reach: 100, weeline_mouse_track: 'yes', weeline_interaction: 'hover', weeline_interaction_effect: 'lift', weeline_loop_on: 'yes' } ),
		PW( 29, { weeline_mouse_tilt: 'yes', weeline_interaction: 'hover', weeline_interaction_effect: 'pop', weeline_loop_on: 'yes', weeline_loop: 'breathe' } ),
		PW( 30, { weeline_sticky: 'yes', weeline_sticky_offset: 20, weeline_sticky_offset_up: '5', weeline_sticky_boundary: 'selector', weeline_sticky_boundary_selector: '#end', weeline_sticky_boundary_end: 'top', weeline_sticky_pin_spacing: 'yes', weeline_sticky_zindex: '0', weeline_sticky_markers: 'yes', weeline_type: 'reveal', weeline_loop_on: 'yes', weeline_mouse_track: 'yes' } ),
		PW( 31, { weeline_sticky: 'yes', weeline_sticky_boundary: 'selector', weeline_sticky_boundary_selector: '', weeline_sticky_zindex: 'abc', weeline_sticky_offset_up: '' } ),
		PW( 32, { weeline_velocity_skew: 'yes', weeline_velocity_skew_max: 40 } ),
		PW( 33, { weeline_velocity_skew: 'yes', weeline_type: 'reveal', weeline_effect: 'skew-up' } ),
		PW( 34, { weeline_velocity_skew: 'yes', weeline_velocity_skew_max: '', weeline_mobile_off: 'yes' } ),
		PW( 35, { weeline_mobile_off: 'yes', weeline_type: 'reveal', weeline_effect: 'zoom', weeline_loop_on: 'yes', weeline_loop: 'spin', weeline_interaction: 'hover', weeline_mouse_tilt: 'yes', weeline_sticky: 'yes' } ),
		PW( 36, { weeline_probe_on: 'yes', weeline_probe_amount: '7', weeline_velocity_skew: 'yes' } ),
		PW( 37, { weeline_type: 'reveal', weeline_effect: 'fade', weeline_editor_preview: '', weeline_interaction: 'hover', weeline_sticky: 'yes' } ),
		PW( 38, { weeline_type: 'reveal', weeline_effect: 'clip', weeline_stagger: 'yes', weeline_stagger_duration: 0, weeline_delay: '-1', weeline_position: '' } ),
		PW( 41, { weeline_draw: 'yes' } ),
		PW( 42, { weeline_draw: 'yes', weeline_draw_start: 'load', weeline_draw_dir: 'in-out', weeline_draw_duration: '2.25', weeline_draw_delay: 0.5, weeline_draw_ease: 'elastic', weeline_draw_stagger: '0.1', weeline_draw_fill: 'fade', weeline_draw_once: '', weeline_draw_target: ".logo path; <b>x</b> 'y'", weeline_mobile_off: 'yes' } ),
		PW( 43, { weeline_draw: 'yes', weeline_draw_dir: 'bogus', weeline_draw_duration: 99, weeline_draw_delay: '-3', weeline_draw_stagger: 'abc', weeline_draw_ease: 'no-such-ease', weeline_draw_target: 'g > '.repeat( 60 ) } ),
		PW( 44, { weeline_draw: 'yes', weeline_draw_dir: 'out', weeline_editor_preview: '' } ),
		PW( 45, { weeline_draw: 'yes', weeline_type: 'reveal', weeline_effect: 'blur-up', weeline_loop_on: 'yes', weeline_loop: 'float', weeline_sticky: 'yes' } ),
		PW( 46, { weeline_scroll_fx: 'yes', weeline_sfx_y: 'yes', weeline_sfx_y_dir: 'down', weeline_sfx_y_speed: '6.5', weeline_sfx_y_from: 10, weeline_sfx_y_to: '90', weeline_sfx_fade: 'yes', weeline_sfx_fade_dir: 'out-in', weeline_sfx_blur: 'yes', weeline_sfx_blur_speed: 99, weeline_sfx_relative: 'page' } ),
		PW( 47, { weeline_scroll_fx: 'yes', weeline_sfx_scale: 'yes', weeline_sfx_scale_dir: 'bogus', weeline_sfx_scale_from: '70', weeline_sfx_scale_to: 5, weeline_sfx_rot: 'yes', weeline_mobile_off: 'yes', weeline_type: 'reveal', weeline_effect: 'fade-up' } ),
		PW( 48, { weeline_scroll_fx: 'yes', weeline_sfx_x: 'yes', weeline_sfx_fade: 'yes', weeline_editor_preview: '' } ),
		PW( 49, { weeline_interaction: 'hover', weeline_interaction_effect: 'fade', weeline_interaction_hidden: 'yes', weeline_mobile_off: 'yes' } ),
		PW( 50, { weeline_interaction: 'click', weeline_interaction_effect: 'lift', weeline_interaction_hidden: 'yes', weeline_interaction_hidden_touch: 'yes', weeline_mobile_off: 'yes' } ),
		// Dim In (D-122): data-weeline-dim, alone, with a Scroll Effect, and with the device gate.
		PW( 51, { weeline_type: 'split', weeline_effect: 'dim-in', weeline_split_by: 'words', weeline_stagger: 'yes', weeline_stagger_duration: '0.04' } ),
		PW( 52, { weeline_type: 'reveal', weeline_effect: 'dim-in', weeline_scroll_fx: 'yes', weeline_sfx_y: 'yes', weeline_mobile_off: 'yes' } ),
		// Image Parallax: defaults, out of range with the device gate, Live Preview off, on a Container (below).
		PW( 53, { weeline_parallax: 'yes' } ),
		PW( 54, { weeline_parallax: 'yes', weeline_parallax_strength: '99', weeline_parallax_dir: 'left', weeline_mobile_off: 'yes' } ),
		PW( 55, { weeline_parallax: 'yes', weeline_parallax_strength: '', weeline_parallax_dir: 'bogus', weeline_editor_preview: '' } ),
	] ),
	PC( 4, { weeline_type: 'reveal', weeline_effect: 'clip-bottom', weeline_stagger: 'yes', weeline_stagger_duration: 0.2, weeline_delay: '0', weeline_ease: 'unknown-ease' } ),
	PC( 13, { weeline_type: 'timeline', weeline_timeline_trigger: 'visible', weeline_timeline_replay: 'first', weeline_timeline_repeat: 2, weeline_timeline_hold: 1, weeline_timeline_fade: '0.5', weeline_timeline_gap: 0.4, weeline_timeline_delay: 0.2, weeline_timeline_reduced: 'fade' }, [
		PW( 14, { weeline_type: 'reveal', weeline_effect: 'fade', weeline_position: '<' } ),
	] ),
	PC( 15, { weeline_type: 'timeline', weeline_timeline_repeat: '-1', weeline_timeline_yoyo: 'yes', weeline_timeline_fade: 2, weeline_timeline_hold: 40, weeline_timeline_reduced: 'play', weeline_timeline_replay: 'first' } ),
	PC( 19, { weeline_type: 'timeline' } ),
	PC( 56, { weeline_parallax: 'yes', weeline_parallax_strength: 7.5, weeline_parallax_dir: 'fast' } ),
	PC( 39, { weeline_loop_on: 'yes', weeline_loop: 'drift', weeline_loop_wave: 'yes', weeline_loop_wave_delay: 0.3, weeline_loop_count: 150 } ),
];
const parityIds = () => {
	const ids = [];
	const walk = ( list ) => list.forEach( ( e ) => {
		ids.push( e.id );
		walk( e.elements || [] );
	} );
	walk( PARITY );
	return ids;
};

/** The canvas's two differences from the page: no scroll or intro gate on an entrance (and its loop). */
function canvasVersion( attrs ) {
	const out = { ...attrs };
	const strip = ( value, drop ) => {
		const parts = value.split( /;\s*/ ).filter( ( p ) => p && ! drop.some( ( re ) => re.test( p ) ) );
		return parts.length ? parts.join( '; ' ) + ';' : '';
	};
	[ 'data-weeline-motion', 'data-weeline-split' ].forEach( ( k ) => {
		if ( out[ k ] ) out[ k ] = strip( out[ k ], [ /^scroll: true$/, /^toggleActions: /, /^intro: true$/ ] );
	} );
	if ( out[ 'data-weeline-loop' ] ) out[ 'data-weeline-loop' ] = strip( out[ 'data-weeline-loop' ], [ /^intro: true$/ ] );
	return out;
}

const sorted = ( o ) => o && Object.fromEntries( Object.entries( o ).sort( ( a, b ) => a[ 0 ].localeCompare( b[ 0 ] ) ) );

let parityId = 0;

/** Cases with Live Preview off: the page plays them, the canvas only the Scroll tab's Sticky and Scroll Speed (Image Parallax stops too). */
const PREVIEW_OFF = () => [ P( 37 ), P( 44 ), P( 48 ), P( 55 ) ];

test( 'Parity: for every case, the attributes PHP renders on the page are the ones the canvas writes in the editor', async () => {
	const ids = parityIds();
	const html = await ( await ctx.request.get( `${ SITE }/?page_id=${ parityId }&preview=true` ) ).text();
	const php = await page.evaluate( ( [ src, list, reader ] ) => {
		const doc = new DOMParser().parseFromString( src, 'text/html' );
		const read = new Function( 'doc', 'id', reader + 'return read( doc, id );' );
		return Object.fromEntries( list.map( ( id ) => [ id, read( doc, id ) ] ) );
	}, [ html, ids, READ_ATTRS ] );
	ok( ids.every( ( id ) => php[ id ] ), 'every case is on the page: ' + ids.filter( ( id ) => ! php[ id ] ).join( ', ' ) );
	ok( Object.values( php ).filter( ( a ) => Object.keys( a ).length ).length >= 36, 'the page has motion on the cases' );

	await page.goto( `${ SITE }/wp-admin/post.php?post=${ parityId }&action=elementor`, { timeout: 180000 } );
	await page.waitForFunction( ( last ) => ( () => { try { return window.elementor?.getContainer?.( last ); } catch ( e ) { return false; } } )() && document.getElementById( 'elementor-preview-iframe' )?.contentWindow?.weeline?.canvas, P( 39 ), { timeout: 180000 } );
	// Every element written by the bridge (it re-inits each after Elementor draws it).
	await until( ( [ list, reader ] ) => {
		const doc = document.getElementById( 'elementor-preview-iframe' ).contentDocument;
		const read = new Function( 'doc', 'id', reader + 'return read( doc, id );' );
		return list.every( ( [ id, want ] ) => ! want || Object.keys( read( doc, id ) || {} ).length );
	}, 'the canvas written', [ ids.map( ( id ) => [ id, Object.keys( php[ id ] ).filter( ( k ) => 'data-weeline-sticky' !== k && 'data-weeline-velocity-skew' !== k ).length > 0 && ! PREVIEW_OFF().includes( id ) ] ), READ_ATTRS ], 30000 );
	await pause( 800 );

	const editor = await page.evaluate( ( [ list, reader ] ) => {
		const w = document.getElementById( 'elementor-preview-iframe' ).contentWindow;
		const read = new Function( 'doc', 'id', reader + 'return read( doc, id );' );
		return Object.fromEntries( list.map( ( id ) => {
			const c = elementor.getContainer( id );
			const built = w.weeline.canvas.attributes( w.weeline.canvas.settings( c ), { container: 'container' === c.model.get( 'elType' ) } );
			return [ id, { built, dom: read( w.document, id ) } ];
		} ) );
	}, [ ids, READ_ATTRS ] );

	const fails = [];
	let compared = 0;
	ids.forEach( ( id ) => {
		const onPage = sorted( php[ id ] );
		// The builder is the page's version; an extension's attribute (the probe's) is added by the bridge.
		const own = { ...onPage };
		delete own[ 'data-weeline-probe' ];
		if ( JSON.stringify( sorted( editor[ id ].built ) ) !== JSON.stringify( own ) ) {
			fails.push( `${ id } built:\n          page   ${ JSON.stringify( own ) }\n          built  ${ JSON.stringify( sorted( editor[ id ].built ) ) }` );
		}
		// The canvas: the page's, minus the scroll / intro gates; with Live Preview off, only the Scroll tab.
		let want = sorted( canvasVersion( onPage ) );
		if ( PREVIEW_OFF().includes( id ) ) want = sorted( Object.fromEntries( Object.entries( want ).filter( ( [ k ] ) => [ 'data-weeline-sticky', 'data-weeline-velocity-skew' ].includes( k ) ) ) );
		if ( JSON.stringify( sorted( editor[ id ].dom ) ) !== JSON.stringify( want ) ) {
			fails.push( `${ id } canvas:\n          want   ${ JSON.stringify( want ) }\n          canvas ${ JSON.stringify( sorted( editor[ id ].dom ) ) }` );
		}
		compared += Object.keys( onPage ).length;
	} );
	console.log( `        ${ ids.length } elements, ${ compared } attributes compared` );
	ok( ! fails.length, 'differences:\n        ' + fails.join( '\n        ' ) );

	// Live Preview off: the page still plays it (above); the canvas does not.
	eq( editor[ P( 37 ) ].dom[ 'data-weeline-motion' ], undefined, 'Live Preview off: no entrance in the canvas' );
	ok( /scroll: true/.test( php[ P( 37 ) ][ 'data-weeline-motion' ] || '' ), 'Live Preview off: the page still has it' );
	eq( [ editor[ P( 44 ) ].dom[ 'data-weeline-draw' ], editor[ P( 48 ) ].dom[ 'data-weeline-scroll' ] ], [ undefined, undefined ], 'Live Preview off: no Draw and no Scroll Effects in the canvas' );
	ok( !! php[ P( 44 ) ][ 'data-weeline-draw' ] && !! php[ P( 48 ) ][ 'data-weeline-scroll' ], 'Live Preview off: the page still has both' );
	ok( /^start: view; dir: in; dur: 1\.5; delay: 0; ease: smooth; stagger: 0; fill: none; once: 1;$/.test( php[ P( 41 ) ][ 'data-weeline-draw' ] || '' ), 'Draw’s default attribute: ' + php[ P( 41 ) ][ 'data-weeline-draw' ] );

	await openEditor();
	await load();
} );

// ── The Timeline dock (Q-021a) ──────────────────────────────────────────────

const dockShown = () => page.evaluate( () => {
	const r = document.querySelector( '.weeline-dock' );
	return !! r && ! r.hidden && r.getBoundingClientRect().height > 40;
} );
const dockRows = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-dock__line[data-id]' ) ].map( ( l ) => {
	const bar = l.querySelector( '.weeline-dock__bar--in' );
	const loop = l.querySelector( '.weeline-dock__bar--loop' );
	return {
		id: l.dataset.id,
		left: parseFloat( bar.style.left ),
		width: parseFloat( bar.style.width ),
		loop: !! loop,
		endless: !! l.querySelector( '.weeline-dock__bar--loop.is-endless' ),
		selected: l.classList.contains( 'is-selected' ),
	};
} ) );
const dockTime = () => page.evaluate( () => window.weeline.dock.time() );
const opacityOf = ( id ) => inCanvas( 'const el = w.document.querySelector( ".elementor-element-" + a ); return el ? Number( w.getComputedStyle( el ).opacity ) : null;', id );
const held = ( id ) => inCanvas( 'return !! w.document.querySelector( ".elementor-element-" + a )._weelineDockHold;', id );

/** Open the Motion panel on an element of a Timeline; the dock comes with it, drawn. */
async function openDock( id = DA, rows = 3 ) {
	await openPanel( id );
	await until( ( n ) => document.querySelectorAll( '.weeline-dock__line[data-id]' ).length >= n && ! document.querySelector( '.weeline-dock' ).hidden, 'the dock, drawn', rows, 20000 );
}

/** Where the ruler is at time `t`, in the page's pixels. */
const rulerAt = async ( t ) => {
	await pause( 500 ); // the dock slides in, and the canvas settles beside it
	const pps = ( await dockRows() ).find( ( r ) => r.id === DB ).left;
	return page.evaluate( ( [ time, p ] ) => {
		const ruler = document.querySelector( '.weeline-dock__ruler' ).getBoundingClientRect();
		const grid = ( p - 20 ) / 0.8;
		return { x: ruler.left + 20 + time * grid, y: ruler.top + ruler.height / 2 };
	}, [ t, pps ] );
};

test( 'Dock: it is not there without the Motion panel, and opens from the panel’s Timeline button', async () => {
	await select( DA );
	await pause( 800 );
	ok( ! await dockShown(), 'no dock before the Motion panel is asked for' );
	eq( await page.evaluate( () => typeof window.weeline.dock.open ), 'function', 'weeline.dock.open exists' );

	await openDock();
	ok( await dockShown(), 'the dock shows with the Motion panel, on a Timeline’s child' );
	eq( await page.evaluate( () => document.querySelector( '.weeline-dock__host' ).textContent ), 'Dock sequence', 'it names the Timeline' );
	eq( await page.evaluate( () => document.querySelector( '.weeline-dock__chip' ).textContent ), 'On load', 'the trigger it shows' );

	// Its own close button, then the panel's Timeline button brings it back.
	await page.locator( '.weeline-dock__btn[aria-label="Close"]' ).click();
	await until( () => document.querySelector( '.weeline-dock' ).hidden, 'the dock closed' );
	await page.locator( '.weeline-panel__ghost', { hasText: 'Timeline' } ).click();
	await until( () => ! document.querySelector( '.weeline-dock' ).hidden, 'the dock reopened' );

	// "Open in the Timeline" is the same door, from an effect's row.
	await page.locator( '.weeline-dock__btn[aria-label="Close"]' ).click();
	await until( () => document.querySelector( '.weeline-dock' ).hidden, 'the dock closed again' );
	await page.evaluate( () => window.weeline.dock.open() );
	await until( () => ! document.querySelector( '.weeline-dock' ).hidden, 'weeline.dock.open() shows it' );

	// Closing the Motion panel takes the dock with it.
	await page.evaluate( () => window.weeline.panel.close() );
	await until( () => document.querySelector( '.weeline-dock' ).hidden, 'the dock goes with the panel' );
} );

test( 'Dock: one row per child, each bar from its start to its end, an endless loop with ∞', async () => {
	await openDock();
	const rows = await dockRows();
	eq( rows.map( ( r ) => r.id ), [ DA, DB, DC ], 'one row per child, in order' );

	// Seconds from the pixels: B starts at 0.8, the grid is the same for all.
	const grid = ( rows[ 1 ].left - 20 ) / 0.8;
	const near = ( px, secs, what ) => ok( Math.abs( px / grid - secs ) < 0.03, `${ what }: ${ ( px / grid ).toFixed( 3 ) }s, expected ${ secs }s` );
	near( rows[ 0 ].left - 20, 0, 'A starts' );
	near( rows[ 0 ].width, 1, 'A lasts' );
	near( rows[ 1 ].width, 0.5, 'B lasts' );
	near( rows[ 2 ].left - 20, 1.5, 'C starts' );
	near( rows[ 2 ].width, 1, 'C lasts' );
	eq( rows.map( ( r ) => r.loop ), [ false, false, true ], 'only C loops' );
	ok( rows[ 2 ].endless, 'C’s loop never ends' );

	// The same numbers as the engine's own map in the canvas.
	const map = await inCanvas( 'return w.document.querySelector( ".elementor-element-" + a )._weelineTimelineMap.rows.map( ( r ) => r.in.map( ( n ) => Math.round( n * 100 ) / 100 ) );', DOCK );
	eq( map, [ [ 0, 1 ], [ 0.8, 1.3 ], [ 1.5, 2.5 ] ], 'the engine’s map says the same' );

	const inf = await page.evaluate( () => {
		const n = document.querySelector( '.weeline-dock__forever' );
		const b = n.closest( '.weeline-dock__bar' ).getBoundingClientRect();
		const r = n.getBoundingClientRect();
		const cs = getComputedStyle( n );
		return { off: Math.abs( r.left + r.width / 2 - ( b.left + b.width / 2 ) ), offY: Math.abs( r.top + r.height / 2 - ( b.top + b.height / 2 ) ), bg: cs.backgroundColor, color: cs.color };
	} );
	ok( inf.off <= 1 && inf.offY <= 1, `the ∞ is centred (${ inf.off }, ${ inf.offY } px off)` );
	ok( inf.bg !== inf.color && ! /rgba\(0, 0, 0, 0\)/.test( inf.bg ), `a chip behind the sign (${ inf.bg } / ${ inf.color })` );

	// The ruler counts seconds.
	const ticks = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-dock__tick-label' ) ].slice( 0, 3 ).map( ( n ) => n.textContent ) );
	eq( ticks, [ '0s', '1s', '2s' ], 'the ruler' );

	// A change to a child is drawn: B moved to 1.0s.
	await setSettings( DB, { weeline_position: '1' } );
	await until( ( [ id, was ] ) => {
		const bar = document.querySelector( `.weeline-dock__line[data-id="${ id }"] .weeline-dock__bar--in` );
		return bar && Math.abs( parseFloat( bar.style.left ) - was ) > 4;
	}, 'B redrawn at its new start', [ DB, rows[ 1 ].left ] );
	const moved = ( await dockRows() )[ 1 ];
	near( moved.left - 20, 1, 'B now starts' );
} );

test( 'Dock: an untitled row reads its words, like the Navigator; its kind is the tip; a title of its own wins (Q-064)', async () => {
	await setSettings( DB, { title: '<b>Our</b>   big\nlaunch' } );
	await setSettings( DC, { _title: 'Closing line' } );
	await openDock();
	const rows = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-dock__line[data-id] .weeline-dock__name .weeline-dock__label' ) ].map( ( l ) => [ l.textContent, l.getAttribute( 'title' ) || l.dataset.weelineTip || '' ] ) );
	await until( () => /Our big launch/.test( document.querySelector( '.weeline-dock' )?.textContent || '' ), 'the rows redrawn with the words' );
	eq( await rows(), [ [ 'Dock A', 'Heading: Dock A' ], [ 'Our big launch', 'Heading: Our big launch' ], [ 'Closing line', '' ] ], 'words (tags and spacing gone), the kind as the tip, the own title as is' );
} );

test( 'Dock: Repeat the preview starts over at the round’s end, even with an endless Then Loop (Q-065)', async () => {
	await openDock();
	const repeat = page.locator( '.weeline-dock [aria-label="Repeat the preview"]' );
	// On by default (a person's choice is kept): turn it on if it is off, and put it back after.
	const was = await repeat.getAttribute( 'aria-pressed' );
	if ( 'true' !== was ) await repeat.click();
	eq( await repeat.getAttribute( 'aria-pressed' ), 'true', 'on' );
	try {
		await page.evaluate( () => window.weeline.dock.seekTo( 0 ) );
		await page.locator( '.weeline-dock__play' ).click();
		// C loops for ever from 1.5s; the round ends at 2.5s.
		let most = 0;
		let back = false;
		for ( let i = 0; i < 45 && ! back; i++ ) {
			await pause( 100 );
			const now = await dockTime();
			if ( most > 2 && now < 1 ) back = true;
			most = Math.max( most, now );
		}
		ok( back, `the playhead went back to the start after the round (got as far as ${ most }s)` );
		ok( most < 2.5 + 0.35, `and not far past the round's end (${ most }s)` );
	} finally {
		await page.locator( '.weeline-dock__play' ).click().catch( () => {} );
		if ( 'true' !== was ) await repeat.click();
	}
} );

test( 'Dock: play moves the playhead and the canvas; pause holds it', async () => {
	await openDock();
	// The Timeline plays by itself on load (and its loop never ends): hold it at the start first.
	await page.evaluate( () => window.weeline.dock.seekTo( 0 ) );
	eq( await dockTime(), 0, 'held at the start' );
	await page.locator( '.weeline-dock__play' ).click();
	await pause( 700 );
	const during = await dockTime();
	ok( during > 0.2, `the playhead moved while playing (${ during }s)` );
	eq( await page.locator( '.weeline-dock__play' ).getAttribute( 'aria-label' ), 'Pause', 'the button says Pause' );
	ok( await held( DOCK ), 'the dock holds the Timeline while it plays' );
	const mid = await opacityOf( DA );
	ok( mid > 0.02 && mid <= 1, `the canvas moved with it (A at ${ mid })` );

	await page.locator( '.weeline-dock__play' ).click();
	await pause( 200 );
	const paused = await dockTime();
	await pause( 500 );
	eq( await dockTime(), paused, 'pause holds the playhead' );
	ok( paused > during - 0.05, 'and it stopped where it was' );

	// Space plays too, and Replay: from the start once it has run to the end.
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( ' ' );
	await until( ( t ) => window.weeline.dock.time() > t + 0.2, 'space plays on', paused );
	await page.keyboard.press( ' ' );
} );

test( 'Dock: scrubbing the ruler poses the canvas and holds the Timeline', async () => {
	await openDock();
	const at = await rulerAt( 1.05 );
	await page.mouse.click( at.x, at.y );
	await pause( 400 );
	const t = await dockTime();
	ok( Math.abs( t - 1.05 ) < 0.08, `the playhead is at 1.05s (${ t })` );
	ok( await held( DOCK ), 'the Timeline is held' );
	eq( await opacityOf( DA ), 1, 'A has finished' );
	const b = await opacityOf( DB );
	ok( b > 0 && b < 1, `B is part way (${ b })` );
	eq( await opacityOf( DC ), 0, 'C has not started' );

	// Dragging: the pose follows the pointer, both ways.
	await page.mouse.move( at.x, at.y );
	await page.mouse.down();
	const to = await rulerAt( 0.2 );
	await page.mouse.move( to.x, to.y, { steps: 6 } );
	await page.mouse.up();
	await pause( 300 );
	ok( ( await dockTime() ) < 0.3, 'dragged back to the start' );
	ok( ( await opacityOf( DA ) ) < 0.7, 'A is nearly gone again' );
	eq( await opacityOf( DB ), 0, 'B is hidden again' );

	// The arrow keys step by the snap.
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'ArrowRight' );
	await pause( 200 );
	ok( ( await dockTime() ) > 0.2, 'ArrowRight steps on' );
} );

test( 'Dock: a press on a row selects its element and leaves Elementor’s panel alone; selecting an element marks its row', async () => {
	await openDock();
	const state = () => page.evaluate( () => {
		const sec = document.querySelector( '.elementor-control-weeline_section_motion' );
		return { open: !! ( sec && sec.classList.contains( 'e-open' ) ), selected: ( elementor.selection.getElements()[ 0 ] || {} ).id };
	} );
	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .weeline-dock__name` ).first().click();
	await until( ( i ) => ( elementor.selection.getElements()[ 0 ] || {} ).id === i, 'B selected', DB );
	eq( ( await state() ).open, false, 'Motion section opened by a name press' );
	await until( ( i ) => document.querySelector( `.weeline-dock__line[data-id="${ i }"]` ).classList.contains( 'is-selected' ), 'B’s row marked', DB );
	eq( ( await dockRows() ).filter( ( r ) => r.selected ).map( ( r ) => r.id ), [ DB ], 'only B’s row is marked' );

	await page.locator( `.weeline-dock__line[data-id="${ DC }"] .weeline-dock__bar--in` ).first().click();
	await until( ( i ) => ( elementor.selection.getElements()[ 0 ] || {} ).id === i, 'C selected', DC );
	eq( ( await state() ).open, false, 'Motion section opened by a bar press' );

	// The Motion panel follows: it shows the element selected.
	await until( () => /Dock C/.test( document.querySelector( '.weeline-panel' ).textContent ), 'the Motion panel on Dock C' ).catch( () => {} );

	// The other way: a selection made elsewhere marks the row.
	await select( DA );
	await until( ( i ) => document.querySelector( `.weeline-dock__line[data-id="${ i }"]` )?.classList.contains( 'is-selected' ), 'A’s row marked after selecting A', DA );
	eq( ( await dockRows() ).filter( ( r ) => r.selected ).map( ( r ) => r.id ), [ DA ], 'only A’s row' );
	ok( await page.evaluate( () => document.querySelector( '.weeline-dock' ).classList.contains( 'has-focus' ) ), 'the other rows go quiet' );

	// A selection outside the Timeline closes the dock; the Timeline itself keeps it.
	await select( DOCK );
	await pause( 600 );
	ok( await dockShown(), 'the Timeline itself keeps the dock' );
	await select( HEAD );
	await until( () => document.querySelector( '.weeline-dock' ).hidden, 'the dock leaves with a selection outside the Timeline' );
} );

test( 'Dock: In easing on a bar is drawn, and picks a named easing', async () => {
	await openDock();
	const chip = page.locator( `.weeline-dock__line[data-id="${ DA }"] .weeline-dock__bar-ease` );
	await chip.click();
	const items = await until( () => [ ...document.querySelectorAll( '.weeline-dock-ease__item' ) ].map( ( b ) => b.textContent.trim() ), 'the easing picker' );
	ok( items.length > 4 && items.includes( 'Default' ), 'the named easings, and Default: ' + items.join( ', ' ) );
	ok( await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-dock-ease__item svg polyline' ) ].every( ( p ) => p.getAttribute( 'points' ).split( ' ' ).length > 10 ) ), 'each drawn as a curve' );
	await page.locator( '.weeline-dock-ease__item', { hasText: 'Overshoot' } ).click();
	await until( ( i ) => 'overshoot' === elementor.getContainer( i ).settings.get( 'weeline_ease' ), 'weeline_ease written', DA );
	await undo();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_ease' ), 'one undo restores it', DA );
} );

test( 'Dock: Live Preview off says so and turns it on from the dock', async () => {
	await setSettings( DOCK, { weeline_editor_preview: '' } );
	await openDock( DA, 0 );
	const msg = await until( () => {
		const m = document.querySelector( '.weeline-dock__message' );
		return m && ! m.hidden ? m.textContent : '';
	}, 'the message' );
	ok( /Live Preview/.test( msg ), 'the dock says why: ' + msg );
	await page.locator( '.weeline-dock__pill' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_editor_preview' ), 'Live Preview on', DOCK );
	await until( () => document.querySelectorAll( '.weeline-dock__line[data-id]' ).length >= 3, 'the rows, once it plays' );
} );

test( 'Dock: floats and docks, zoom changes the ruler, the rows keep their times', async () => {
	await openDock();
	const left = async () => ( await dockRows() )[ 1 ].left;
	const before = await left();
	await page.locator( '.weeline-dock__btn[aria-label="Zoom in"]' ).click();
	await until( ( b ) => parseFloat( document.querySelector( '.weeline-dock__line[data-id="a100009"] .weeline-dock__bar--in' ).style.left ) > b, 'zoomed in', before );
	await page.locator( '.weeline-dock__btn[aria-label="Zoom out"]' ).click();
	await page.locator( '.weeline-dock__btn[aria-label="Zoom out"]' ).click();
	await until( ( b ) => parseFloat( document.querySelector( '.weeline-dock__line[data-id="a100009"] .weeline-dock__bar--in' ).style.left ) < b, 'zoomed out', before );
	await page.locator( '.weeline-dock__btn[aria-label="Zoom in"]' ).click();

	ok( await page.evaluate( () => document.getElementById( 'elementor-preview' ).classList.contains( 'weeline-dock-docked' ) ), 'docked under the canvas by default' );
	await page.locator( '.weeline-dock__btn[aria-label="Float the timeline"]' ).click();
	await until( () => document.querySelector( '.weeline-dock' ).classList.contains( 'is-floating' ), 'floating' );
	ok( ! await page.evaluate( () => document.getElementById( 'elementor-preview' ).classList.contains( 'weeline-dock-docked' ) ), 'the canvas takes its room back' );
	await page.locator( '.weeline-dock__btn[aria-label="Dock to the bottom"]' ).click();
	await until( () => ! document.querySelector( '.weeline-dock' ).classList.contains( 'is-floating' ), 'docked again' );
	await page.evaluate( () => localStorage.removeItem( 'weelineDock' ) );
} );

test( 'Dock: the probe’s part, tool, menu item and mode arrive through registerPart, registerTool, registerMenu and registerMode', async () => {
	await openDock();
	eq( await page.locator( '.probe-bar' ).count(), 3, 'its part draws on every row' );
	ok( await page.locator( '.weeline-dock__legend-key--probe' ).count() === 1, 'its legend entry' );
	await page.locator( '.weeline-dock__tool--probe' ).click();
	eq( await page.evaluate( () => window.weelineProbe.tally.tool ), 1, 'its tool runs' );

	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .weeline-dock__bar--in` ).click( { button: 'right' } );
	const items = await until( () => [ ...document.querySelectorAll( '.weeline-dock-menu__item' ) ].map( ( b ) => b.textContent.trim() ), 'the bar’s menu' );
	ok( items.includes( 'Play this element' ) && items.includes( 'Easing…' ) && items.includes( 'Probe item' ), 'free items and the probe’s: ' + items.join( ' | ' ) );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Probe item' } ).click();
	eq( await page.evaluate( () => window.weelineProbe.tally.menu ), 1, 'its item runs' );

	// The menu's own item plays the row: the playhead moves from near B's start.
	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .weeline-dock__bar--in` ).click( { button: 'right' } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Play this element' } ).click();
	await until( () => window.weeline.dock.time() > 0.5, 'the row plays from its start' );

	// A mode: an element the probe wiggles, outside a Timeline, on a 0–100% ruler.
	await setSettings( PLAIN, { weeline_probe_on: 'yes' } );
	await select( PLAIN );
	await until( () => /50%/.test( document.querySelector( '.weeline-dock__time-total' )?.textContent || '' ), 'the probe’s mode on the dock’s clock' );
	eq( await page.evaluate( () => document.querySelector( '.weeline-dock__host' ).textContent ), 'Heading', 'it follows that element' );
} );

test( 'Dock: with no Pro and no probe loaded it opens and draws, and needs no other plugin’s files', async () => {
	probeOff();
	try {
		await page.goto( `${ SITE }/wp-admin/post.php?post=${ pageId }&action=elementor`, { timeout: 180000 } );
		await page.waitForFunction( () => window.elementor && elementor.getPreviewContainer && elementor.getPreviewContainer() && document.querySelector( '.weeline-panel' ), null, { timeout: 180000 } );
		await until( ( list ) => list.every( ( t ) => Object.keys( ( elementor.widgetsCache[ t ] || {} ).controls || {} ).length ), 'the widgets’ controls', [ 'heading', 'button' ], 60000 );
		eq( await page.evaluate( () => [ typeof window.weelineProbe, typeof window.nkTracks, typeof window.nkTimelineDockApi ] ), [ 'undefined', 'undefined', 'undefined' ], 'nothing but Weeline is loaded' );
		await load();
		await pause( 1500 );
		await openDock();
		const rows = await dockRows();
		eq( rows.map( ( r ) => r.id ), [ DA, DB, DC ], 'a row per child' );
		eq( await page.locator( '.probe-bar' ).count(), 0, 'and nothing of the probe' );
		await page.locator( '.weeline-dock__play' ).click();
		await until( () => window.weeline.dock.time() > 0.2, 'it plays' );
		await page.locator( '.weeline-dock__play' ).click();
	} finally {
		probeOn();
		await openEditor();
		await load();
	}
} );

// ── The dock's editing tools (Q-021b) ───────────────────────────────────────

/** The pixels a second takes in the dock now: A's bar over the engine's own span for it. */
const ppsNow = async () => {
	for ( let i = 0; i < 40; i++ ) {
		const pps = await page.evaluate( ( [ dock, a ] ) => {
			const win = document.getElementById( 'elementor-preview-iframe' ).contentWindow;
			const row = win.document.querySelector( '.elementor-element-' + dock )?._weelineTimelineMap?.rows?.[ 0 ];
			const bar = document.querySelector( `.weeline-dock__line[data-id="${ a }"] .weeline-dock__bar--in` );
			return row && bar ? parseFloat( bar.style.width ) / ( row.in[ 1 ] - row.in[ 0 ] ) : 0;
		}, [ DOCK, DA ] );
		if ( pps > 0 ) return pps;
		await pause( 150 );
	}
	throw new Fail( 'the dock’s scale is unknown: no row drawn' );
};
/** A bar's, grip's or lane's box, once it is drawn. */
const boxOf = async ( selector ) => {
	const loc = page.locator( selector ).first();
	// The dock redraws now and then: a box read as it goes is read again.
	for ( let i = 0; i < 40; i++ ) {
		const box = await loc.boundingBox();
		if ( box && box.width > 0 ) return box;
		await pause( 150 );
	}
	throw new Fail( `nothing drawn at ${ selector }` );
};
const barBox = ( id, part = 'in' ) => boxOf( `.weeline-dock__line[data-id="${ id }"] .weeline-dock__bar--${ part }` );
const gripBox = ( id, edge ) => boxOf( `.weeline-dock__line[data-id="${ id }"] .weeline-dock__bar--in .weeline-dock__grip--${ edge }` );

/** Press at a point, drag `dx` pixels right (in steps, so the pointer is followed) and, unless told not to, let go. */
async function dragFrom( px, py, dx, { alt = false, release = true } = {} ) {
	await page.mouse.move( px, py );
	if ( alt ) await page.keyboard.down( 'Alt' );
	await page.mouse.down();
	await page.mouse.move( px + dx / 2, py, { steps: 4 } );
	await page.mouse.move( px + dx, py, { steps: 4 } );
	if ( release ) {
		await page.mouse.up();
		if ( alt ) await page.keyboard.up( 'Alt' );
	}
}

/** Drag a bar by `dx` px from 20px inside its start (clear of the grips and the easing chip). */
async function dragBar( id, dx, opts ) {
	const box = await barBox( id );
	await dragFrom( box.x + 20, box.y + box.height / 2, dx, opts );
}

const seconds = ( v ) => Math.round( Number( v ) * 1000 ) / 1000;
const near = ( actual, expected, what, tolerance = 0.02 ) => ok( Math.abs( actual - expected ) <= tolerance, `${ what }: ${ actual }, expected ${ expected }` );
const positionIs = ( id, value, what ) => until( ( [ i, v ] ) => v === ( elementor.getContainer( i ).settings.get( 'weeline_position' ) || '' ), what, [ id, value ] );

/** Wait until a row's In bar is drawn at `t` seconds (the dock redrew from the engine's rebuilt map). */
const waitStart = async ( id, t ) => {
	const pps = await ppsNow();
	await until( ( [ i, left ] ) => {
		const bar = document.querySelector( `.weeline-dock__line[data-id="${ i }"] .weeline-dock__bar--in` );
		return bar && Math.abs( parseFloat( bar.style.left ) - left ) < 2 && ! bar.classList.contains( 'is-dragging' );
	}, `${ id } drawn at ${ t }s`, [ id, 20 + t * pps ] );
};

test( 'Dock editing: dragging a bar changes the child’s start (Sequence Position), the dock redraws, one undo puts it back', async () => {
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();
	await dragBar( DB, Math.round( 0.5 * pps ) );
	await positionIs( DB, '1.3', 'B’s Sequence Position written as 1.3' );
	eq( typeof await setting( DB, 'weeline_position' ), 'string', 'a string, as the control and the engine read it' );
	eq( await setting( DB, 'weeline_duration' ), 0.5, 'its length is untouched' );
	await waitStart( DB, 1.3 );
	// The engine's own map agrees: the canvas rebuilt the Timeline.
	await until( ( id ) => {
		const rows = document.getElementById( 'elementor-preview-iframe' ).contentWindow.document.querySelector( '.elementor-element-' + id )._weelineTimelineMap.rows;
		return Math.abs( rows[ 1 ].in[ 0 ] - 1.3 ) < 0.005;
	}, 'the engine’s map has B at 1.3', DOCK );
	ok( ! await setting( DA, 'weeline_position' ) && '1.5' === await setting( DC, 'weeline_position' ), 'the other rows are untouched' );

	await undo();
	await positionIs( DB, '0.8', 'one undo puts B back at 0.8' );
	await waitStart( DB, 0.8 );
	// A click that never became a drag writes nothing.
	const box = await barBox( DB );
	await page.mouse.click( box.x + 20, box.y + box.height / 2 );
	await pause( 300 );
	eq( await setting( DB, 'weeline_position' ), '0.8', 'a click on a bar writes nothing' );
} );

test( 'Dock editing: the grips change the duration (and the start); a left grip is one undo step for both settings', async () => {
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();

	// A's right grip, +0.4s: Duration 1 → 1.4, its start untouched.
	const end = await gripBox( DA, 'end' );
	await dragFrom( end.x + end.width / 2, end.y + end.height / 2, Math.round( 0.4 * pps ), { alt: true } );
	await until( ( i ) => Math.abs( elementor.getContainer( i ).settings.get( 'weeline_duration' ) - 1.4 ) < 0.01, 'A’s Duration about 1.4', DA );
	ok( ! await setting( DA, 'weeline_position' ), 'A’s start is untouched' );
	await undo();
	await until( ( i ) => 1 === elementor.getContainer( i ).settings.get( 'weeline_duration' ), 'undone: A lasts 1s again', DA );

	// B's left grip, -0.2s: it starts at 0.6 and still ends at 1.3, in ONE command.
	await waitStart( DB, 0.8 );
	const start = await gripBox( DB, 'start' );
	await dragFrom( start.x + start.width / 2, start.y + start.height / 2, -Math.round( 0.2 * pps ), { alt: true } );
	await positionIs( DB, '0.6', 'B starts at 0.6' );
	near( await setting( DB, 'weeline_duration' ), 0.7, 'B’s Duration keeps its end where it was' );
	await undo();
	await until( ( i ) => '0.8' === elementor.getContainer( i ).settings.get( 'weeline_position' ) && 0.5 === elementor.getContainer( i ).settings.get( 'weeline_duration' ), 'one undo restores both the start and the length', DB );

	// A bar never goes under the shortest length.
	await waitStart( DB, 0.8 );
	const right = await gripBox( DB, 'end' );
	await dragFrom( right.x + right.width / 2, right.y + right.height / 2, -Math.round( 0.45 * pps ), { alt: true } );
	await until( ( i ) => elementor.getContainer( i ).settings.get( 'weeline_duration' ) < 0.5, 'B shortened', DB );
	near( await setting( DB, 'weeline_duration' ), 0.1, 'the shortest a bar gets: 0.1s', 0.001 );
} );

test( 'Dock editing: a staggered In has a handle for the gap between pieces; dragging it writes the gap and keeps Stagger on', async () => {
	await setSettings( DB, { weeline_type: 'split', weeline_split_by: 'words', weeline_stagger: 'yes', weeline_stagger_duration: 0.1, title: 'one two three four five six' } );
	await openDock();
	await until( ( id ) => {
		const row = document.getElementById( 'elementor-preview-iframe' ).contentWindow.document.querySelector( '.elementor-element-' + id )._weelineTimelineMap.rows[ 1 ];
		return row && row.pieces && row.pieces.n > 3;
	}, 'B split into staggered pieces', DOCK );
	await until( () => document.querySelector( '.weeline-dock__stagger' ), 'the stagger handle drawn' );
	eq( await page.locator( '.weeline-dock__stagger' ).count(), 1, 'one handle, on the staggered row' );
	// Elementor merges edits that come within a moment of each other into one history step.
	await pause( 1400 );
	const pps = await ppsNow();
	const was = await setting( DB, 'weeline_stagger_duration' );
	const g = await boxOf( '.weeline-dock__stagger' );
	await dragFrom( g.x + g.width / 2, g.y + g.height / 2, Math.round( 0.5 * pps ), { alt: true } );
	await until( ( [ i, w ] ) => Math.abs( elementor.getContainer( i ).settings.get( 'weeline_stagger_duration' ) - w ) > 0.03, 'the gap between pieces changed', [ DB, was ] );
	const now = await setting( DB, 'weeline_stagger_duration' );
	const n = await inCanvas( 'return w.document.querySelector( ".elementor-element-" + a )._weelineTimelineMap.rows[ 1 ].pieces.n;', DOCK );
	// The handle sits on the last piece: n-1 gaps share the distance dragged.
	near( now - was, 0.5 / ( n - 1 ), 'the gap grew by the distance over the gaps', 0.01 );
	eq( await setting( DB, 'weeline_stagger' ), 'yes', 'Stagger stays on' );
	await undo();
	await until( ( [ i, w ] ) => Math.abs( elementor.getContainer( i ).settings.get( 'weeline_stagger_duration' ) - w ) < 0.001, 'one undo', [ DB, was ] );

	// A stagger editor registered (Pro's Stagger Studio, Q-151): the handle opens it instead of dragging.
	await page.evaluate( () => {
		window.__staggerSeen = [];
		window.__staggerOff = window.weeline.dock.registerStagger( ( c, row ) => window.__staggerSeen.push( [ c.id, row.pieces.n ] ) );
	} );
	await until( () => document.querySelector( '.weeline-dock__stagger.is-studio' ), 'the handle redrawn for the editor' );
	// Under the pointer, its title is already the dock's own tip (dock/tips.js moves it).
	const tip = await page.locator( '.weeline-dock__stagger' ).evaluate( ( el ) => [ el.getAttribute( 'title' ), el.getAttribute( 'data-weeline-tip' ) ] );
	eq( tip[ 0 ] || tip[ 1 ], 'Edit the stagger', 'its tip says so' );
	await pause( 600 ); // the dock redraws once more as the map comes back
	const h = await boxOf( '.weeline-dock__stagger' );
	await dragFrom( h.x + h.width / 2, h.y + h.height / 2, Math.round( 0.5 * pps ), { alt: true } );
	await pause( 400 );
	eq( ( await page.evaluate( () => window.__staggerSeen ) ).map( ( x ) => x[ 0 ] ), [ DB ], 'a press opens the editor, with the element' );
	near( await setting( DB, 'weeline_stagger_duration' ), was, 'nothing dragged, nothing written', 0.0001 );
	await page.evaluate( () => window.__staggerOff() );
	await until( () => document.querySelector( '.weeline-dock__stagger' ) && ! document.querySelector( '.weeline-dock__stagger.is-studio' ), 'taken back: the handle drags again' );
} );

test( 'Dock editing: an edge locks onto a marker or another bar’s edge, with a guide; Alt and Snap off turn it off', async () => {
	await setSettings( DOCK, { weeline_timeline_markers: '[{"t":1.03,"name":"Beat"}]' } );
	await openDock();
	await until( () => document.querySelector( '.weeline-dock__marker' ), 'the marker drawn' );
	await pause( 400 );
	const pps = await ppsNow();

	// B's start dragged to 1.0545s: the marker at 1.03 pulls it in, with a guide.
	const box = await barBox( DB );
	await dragFrom( box.x + 20, box.y + box.height / 2, 28, { release: false } );
	eq( await page.locator( '.weeline-dock__guide' ).count(), 1, 'a guide line shows while an edge is locked' );
	const guideAt = await page.locator( '.weeline-dock__guide' ).evaluate( ( n ) => parseFloat( n.style.left ) );
	const nameWidth = await page.evaluate( () => parseFloat( document.querySelector( '.weeline-dock' ).style.getPropertyValue( '--weeline-dock-names' ) ) );
	near( ( guideAt - nameWidth - 20 ) / pps, 1.03, 'the guide is on the marker', 0.005 );
	ok( /1\.03/.test( await page.locator( '.weeline-dock__tip' ).textContent() ), 'the tooltip says where it is' );
	await page.mouse.up();
	await positionIs( DB, '1.03', 'B starts on the marker, 1.03' );
	await undo();
	await positionIs( DB, '0.8', 'undone' );

	// Alt held: no magnet, the grid (0.05s) only.
	await waitStart( DB, 0.8 );
	await dragBar( DB, 28, { alt: true } );
	await positionIs( DB, '1.05', 'Alt: the grid, not the marker' );
	await undo();
	await positionIs( DB, '0.8', 'undone again' );

	// Another bar's edge: A ends at 1.0; B's start dragged to 0.97 lands on it.
	await waitStart( DB, 0.8 );
	await setSettings( DOCK, { weeline_timeline_markers: '' } );
	await pause( 500 );
	await dragBar( DB, Math.round( 0.17 * pps ) );
	await positionIs( DB, '1', 'B’s start locked to A’s end' );
	await undo();
	await positionIs( DB, '0.8', 'undone once more' );

	// Snap off turns the magnets off too: the position follows the pointer.
	await waitStart( DB, 0.8 );
	await page.locator( '.weeline-dock__snap' ).click();
	await dragBar( DB, Math.round( 0.17 * pps ) );
	await until( ( i ) => '0.8' !== elementor.getContainer( i ).settings.get( 'weeline_position' ), 'B moved with snap off', DB );
	const free = Number( await setting( DB, 'weeline_position' ) );
	ok( 1 !== free && Math.abs( free - 0.97 ) < 0.02, `with Snap off it lands where the pointer is (${ free })` );
	await page.locator( '.weeline-dock__snap' ).click();
} );

test( 'Dock editing: shift-click and the rubber band pick rows; a picked bar drags them all; align, distribute, one after another and cascade are one undo each', async () => {
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();
	const positions = () => page.evaluate( ( ids ) => ids.map( ( i ) => elementor.getContainer( i ).settings.get( 'weeline_position' ) || '' ), [ DA, DB, DC ] );
	const bothAre = ( b, c, what ) => until( ( [ x, y, vb, vc ] ) => vb === elementor.getContainer( x ).settings.get( 'weeline_position' ) && vc === elementor.getContainer( y ).settings.get( 'weeline_position' ), what, [ DB, DC, b, c ] );

	// Shift-click two bars: both picked, a count in the footer.
	const a = await barBox( DA );
	const b = await barBox( DB );
	await page.keyboard.down( 'Shift' );
	await page.mouse.click( a.x + 20, a.y + a.height / 2 );
	await page.mouse.click( b.x + 20, b.y + b.height / 2 );
	await page.keyboard.up( 'Shift' );
	await until( () => document.querySelectorAll( '.weeline-dock__line.is-picked' ).length === 2, 'A and B picked' );
	await until( () => /2 selected/.test( document.querySelector( '.weeline-dock__facts' ).textContent ), 'the footer counts them' );

	// Dragging one moves both, by the same step: one undo for both.
	await dragBar( DA, Math.round( 0.3 * pps ), { alt: true } );
	await positionIs( DA, '0.3', 'A moved by 0.3' );
	eq( await positions(), [ '0.3', '1.1', '1.5' ], 'both moved, C did not' );
	await undo();
	await positionIs( DB, '0.8', 'ONE undo brings both back' );
	await positionIs( DA, '', 'A is back too' );

	// An edge of one of them changes both by as much.
	await waitStart( DB, 0.8 );
	const end = await gripBox( DA, 'end' );
	await dragFrom( end.x + end.width / 2, end.y + end.height / 2, Math.round( 0.2 * pps ), { alt: true } );
	await until( ( i ) => Math.abs( elementor.getContainer( i ).settings.get( 'weeline_duration' ) - 1.2 ) < 0.01, 'A lasts 1.2', DA );
	near( await setting( DB, 'weeline_duration' ), 0.7, 'B grew by as much' );
	await undo();
	await until( ( i ) => 0.5 === elementor.getContainer( i ).settings.get( 'weeline_duration' ), 'one undo for both lengths', DB );

	// The rubber band picks all three.
	await page.keyboard.press( 'Escape' );
	await pause( 200 );
	const c = await barBox( DC );
	const lane = await boxOf( `.weeline-dock__line[data-id="${ DA }"] .weeline-dock__lane` );
	await page.mouse.move( lane.x + 20 + 5.5 * pps, c.y + c.height + 14 );
	await page.mouse.down();
	await page.mouse.move( lane.x + 20 + 3 * pps, c.y, { steps: 5 } );
	await page.mouse.move( lane.x + 20 + 0.4 * pps, a.y + 4, { steps: 5 } );
	eq( await page.locator( '.weeline-dock__marquee' ).count(), 1, 'the band is drawn' );
	await page.mouse.up();
	await until( () => document.querySelectorAll( '.weeline-dock__line.is-picked' ).length === 3, 'the band picked three rows' );
	await until( () => /3 selected/.test( document.querySelector( '.weeline-dock__facts' ).textContent ), 'the footer counts three' );

	const tool = ( name ) => page.locator( `.weeline-dock__arrange-btn[title="${ name }"]` );
	// After an undo the dock redraws a moment after the setting is back, and the
	// footer's tools are new buttons: a click that straddles that is lost.
	const redrawn = async () => {
		await waitStart( DA, 0 );
		await waitStart( DB, 0.8 );
		await waitStart( DC, 1.5 );
	};
	// Align starts: B and C go to A's start.
	await tool( 'Align starts' ).click();
	await bothAre( '0', '0', 'B and C at 0' );
	eq( await positions(), [ '', '0', '0' ], 'starts aligned' );
	await undo();
	await bothAre( '0.8', '1.5', 'one undo' );
	await redrawn();

	// Align ends: every bar ends where the last one does (2.5s).
	await tool( 'Align ends' ).click();
	await positionIs( DA, '1.5', 'A at 1.5 (it ends at 2.5)' );
	eq( await positions(), [ '1.5', '2', '1.5' ], 'ends aligned' );
	await undo();
	await positionIs( DA, '', 'undone' );
	await redrawn();

	// Distribute: starts evenly between the first and the last (0 … 1.5).
	await tool( 'Distribute' ).click();
	await positionIs( DB, '0.75', 'B at 0.75' );
	await undo();
	await positionIs( DB, '0.8', 'undone' );
	await redrawn();

	// One after another: B starts when A ends.
	await tool( 'One after another' ).click();
	await positionIs( DB, '1', 'B at 1' );
	eq( await positions(), [ '', '1', '1.5' ], 'in a chain: C already starts where B ends' );
	await undo();
	await positionIs( DB, '0.8', 'undone' );
	await redrawn();

	// Cascade with its own gap.
	const gap = page.locator( '.weeline-dock__cascade-input' );
	await gap.fill( '0.2' );
	await gap.dispatchEvent( 'change' );
	await page.locator( '.weeline-dock__arrange-btn[title="Cascade"]' ).click();
	await positionIs( DB, '0.2', 'B at 0.2' );
	eq( await positions(), [ '', '0.2', '0.4' ], 'each 0.2s after the one before' );
	eq( await page.evaluate( () => JSON.parse( localStorage.getItem( 'weelineDock' ) ).cascade ), 0.2, 'the gap is remembered' );
	await undo();
	await positionIs( DB, '0.8', 'undone' );
	await redrawn();
	await page.evaluate( () => localStorage.removeItem( 'weelineDock' ) );
} );

test( 'Dock editing: Alt + arrows nudge the active or picked rows by the snap step, Shift by ten; never before 0', async () => {
	await openDock();
	await pause( 600 );
	const b = await barBox( DB );
	await page.mouse.click( b.x + 20, b.y + b.height / 2 );
	await until( ( i ) => ( elementor.selection.getElements()[ 0 ] || {} ).id === i, 'B selected', DB );
	await pause( 300 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Alt+ArrowRight' );
	await positionIs( DB, '0.85', 'nudged +0.05' );
	await page.keyboard.press( 'Alt+ArrowLeft' );
	await positionIs( DB, '0.8', 'nudged back' );
	await page.keyboard.press( 'Alt+Shift+ArrowRight' );
	await positionIs( DB, '1.3', 'Shift: ten steps, +0.5' );
	await undo();
	await positionIs( DB, '0.8', 'one undo' );

	// Several picked: all move; the first never goes before 0.
	await page.keyboard.down( 'Shift' );
	const a = await barBox( DA );
	await page.mouse.click( a.x + 20, a.y + a.height / 2 );
	await page.keyboard.up( 'Shift' );
	await pause( 300 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Alt+ArrowLeft' );
	await pause( 700 );
	eq( await setting( DB, 'weeline_position' ), '0.8', 'A is at 0: nothing moves before it' );
	await page.keyboard.press( 'Alt+ArrowRight' );
	await positionIs( DB, '0.85', 'both nudged' );
	eq( await setting( DA, 'weeline_position' ), '0.05', 'A with it' );
} );

test( 'Dock editing: copy and paste a part between rows (the target keeps its timing), delete a part; by menu and by keys; one undo each', async () => {
	await setSettings( DB, { weeline_effect: 'blur-in', weeline_duration: 0.7 } );
	await openDock();
	await pause( 600 );

	// Menu: Copy Animation In on B, Paste on C.
	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .weeline-dock__bar--in` ).click( { button: 'right', position: { x: 20, y: 10 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Copy Animation In' } ).click();
	await page.locator( `.weeline-dock__line[data-id="${ DC }"] .weeline-dock__bar--in` ).click( { button: 'right', position: { x: 20, y: 10 } } );
	const items = await until( () => [ ...document.querySelectorAll( '.weeline-dock-menu__item' ) ].map( ( b ) => b.textContent.trim() ), 'C’s menu' );
	ok( items.some( ( t ) => /Paste Animation In/.test( t ) ) && items.some( ( t ) => /Delete Animation In/.test( t ) ), 'copy, paste and delete are listed: ' + items.join( ' | ' ) );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Paste Animation In' } ).click();
	await until( ( i ) => 'blur-in' === elementor.getContainer( i ).settings.get( 'weeline_effect' ), 'C has B’s effect', DC );
	eq( await setting( DC, 'weeline_duration' ), 0.7, 'and B’s Duration' );
	eq( await setting( DC, 'weeline_position' ), '1.5', 'but keeps its own place in the sequence' );
	eq( await setting( DC, 'weeline_loop_on' ), 'yes', 'and its own loop' );
	await undo();
	await until( ( i ) => 'fade' === elementor.getContainer( i ).settings.get( 'weeline_effect' ), 'one undo puts C back', DC );
	eq( await setting( DC, 'weeline_duration' ), 1, 'with its own Duration' );

	// Delete Then Loop: the loop goes off, the entrance stays.
	await page.locator( `.weeline-dock__line[data-id="${ DC }"] .weeline-dock__bar--loop` ).click( { button: 'right', position: { x: 100, y: 10 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Delete Then Loop' } ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_loop_on' ), 'the loop is off', DC );
	eq( await setting( DC, 'weeline_type' ), 'reveal', 'the entrance stays' );
	await until( ( i ) => ! document.querySelector( `.weeline-dock__line[data-id="${ i }"] .weeline-dock__bar--loop` ), 'its bar is gone', DC );
	// On the lane, Add Loop brings it back.
	const lane = await boxOf( `.weeline-dock__line[data-id="${ DC }"] .weeline-dock__lane` );
	await page.mouse.click( lane.x + 900, lane.y + lane.height / 2, { button: 'right' } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Add Loop' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_loop_on' ), 'Add Loop', DC );

	// Keys: click B's bar, Ctrl+C; click A's, Ctrl+V; click A's again, Delete.
	const b = await barBox( DB );
	await page.mouse.click( b.x + 20, b.y + b.height / 2 );
	await pause( 400 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Control+c' );
	eq( ( await page.evaluate( () => JSON.parse( localStorage.getItem( 'weelineDockClipboard' ) ) ) ).part, 'in', 'Ctrl+C copied the In' );
	const a = await barBox( DA );
	await page.mouse.click( a.x + 20, a.y + a.height / 2 );
	await pause( 400 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Control+v' );
	await until( ( i ) => 'blur-in' === elementor.getContainer( i ).settings.get( 'weeline_effect' ), 'Ctrl+V pasted it on A', DA );
	await undo();
	await until( ( i ) => 'fade' === elementor.getContainer( i ).settings.get( 'weeline_effect' ), 'undone', DA );
	await pause( 300 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Delete' );
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_type' ), 'Delete took A’s entrance off', DA );
	await undo();
	await until( ( i ) => 'reveal' === elementor.getContainer( i ).settings.get( 'weeline_type' ), 'and one undo brings it back', DA );
	ok( await page.evaluate( ( i ) => !! elementor.getContainer( i ), DA ), 'the element itself was never deleted' );
} );

test( 'Dock editing: copy a Timeline’s timing, paste it on another Timeline row by row — one undo step', async () => {
	const T2 = 'a100030';
	const X = 'a100031';
	const Y = 'a100032';
	await page.evaluate( ( [ t, x, y ] ) => {
		const doc = elementor.documents.getCurrent();
		doc.history.setActive( false );
		const heading = ( id, title, settings ) => ( { id, elType: 'widget', widgetType: 'heading', isInner: false, settings: Object.assign( { title, weeline_type: 'reveal', weeline_effect: 'fade' }, settings ), elements: [] } );
		$e.run( 'document/elements/create', { container: elementor.getPreviewContainer(), model: { id: t, elType: 'container', isInner: false, settings: { _title: 'Second sequence', weeline_type: 'timeline' }, elements: [ heading( x, 'X', { weeline_position: '0.5', weeline_duration: 0.6 } ), heading( y, 'Y', { weeline_position: '2', weeline_duration: 0.4 } ) ] }, options: { at: 9 } } );
		doc.history.setActive( true );
	}, [ T2, X, Y ] );
	try {
		await until( ( i ) => !! elementor.getContainer( i ), 'the second Timeline', Y, 20000 );
		await openDock( DA );
		await page.locator( '.weeline-dock__ruler' ).click( { button: 'right', position: { x: 400, y: 12 } } );
		const copyItems = await until( () => [ ...document.querySelectorAll( '.weeline-dock-menu__item' ) ].map( ( b ) => b.textContent.trim() ), 'the ruler’s menu' );
		ok( copyItems.some( ( t ) => /^Add marker here/.test( t ) ) && copyItems.includes( 'Copy this Timeline’s timing' ), 'the ruler’s menu: ' + copyItems.join( ' | ' ) );
		await page.locator( '.weeline-dock-menu__item', { hasText: 'Copy this Timeline’s timing' } ).click();
		eq( ( await page.evaluate( () => JSON.parse( localStorage.getItem( 'weelineDockTiming' ) ) ) ).rows.length, 3, 'three rows copied' );

		await select( X );
		await until( ( id ) => document.querySelector( '.weeline-dock__host' )?.textContent === 'Second sequence' && document.querySelector( `.weeline-dock__line[data-id="${ id }"]` ), 'the dock on the second Timeline', X, 20000 );
		await page.locator( '.weeline-dock__ruler' ).click( { button: 'right', position: { x: 400, y: 12 } } );
		await page.locator( '.weeline-dock-menu__item', { hasText: 'Paste timing onto this Timeline' } ).click();
		// Row 1 gets A's 0 → 1s, row 2 gets B's 0.8 → 1.3.
		await positionIs( Y, '0.8', 'the second row starts where B did' );
		eq( [ await setting( X, 'weeline_position' ), await setting( X, 'weeline_duration' ) ], [ '0', 1 ], 'the first row: A’s start and length' );
		eq( [ await setting( Y, 'weeline_position' ), seconds( await setting( Y, 'weeline_duration' ) ) ], [ '0.8', 0.5 ], 'the second row: B’s' );
		await undo();
		await positionIs( Y, '2', 'ONE undo restores both rows' );
		eq( [ await setting( X, 'weeline_position' ), await setting( X, 'weeline_duration' ) ], [ '0.5', 0.6 ], 'the first row as it was' );
	} finally {
		await page.evaluate( ( t ) => {
			const doc = elementor.documents.getCurrent();
			doc.history.setActive( false );
			const c = elementor.getContainer( t );
			if ( c ) $e.run( 'document/elements/delete', { container: c } );
			doc.history.setActive( true );
		}, T2 );
	}
} );

test( 'Dock editing: a marker is added with M, named, dragged, renamed and deleted; it is saved with the Timeline, survives a reload and bars snap to it', async () => {
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();
	await page.evaluate( () => window.weeline.dock.seekTo( 1.2 ) );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'm' );
	await until( () => document.querySelector( '.weeline-dock__marker-input' ), 'the name field opens on the new marker' );
	await page.keyboard.type( 'Click' );
	await page.keyboard.press( 'Enter' );
	await until( ( i ) => '[{"t":1.2,"name":"Click"}]' === elementor.getContainer( i ).settings.get( 'weeline_timeline_markers' ), 'stored as [{"t":1.2,"name":"Click"}]', DOCK );
	await until( () => document.querySelector( '.weeline-dock__marker .weeline-dock__marker-name' )?.textContent === 'Click', 'the flag says Click' );
	eq( await page.locator( '.weeline-dock__marker-line' ).count(), 1, 'a line down the lanes' );

	// Not played on the page: the Timeline's attribute does not carry it.
	ok( ! /Click/.test( JSON.stringify( await canvasAttrs( DOCK ) ) ), 'the canvas’s attributes do not carry markers' );

	// Undo takes it away (and the dock shows that); redo brings it back.
	await undo();
	await until( ( i ) => ! elementor.getContainer( i ).settings.get( 'weeline_timeline_markers' ), 'one undo removes the marker', DOCK );
	await until( () => ! document.querySelector( '.weeline-dock__marker' ), 'and the dock drops its flag' );
	await page.evaluate( () => {
		$e.run( 'document/history/redo' );
	} );
	await until( () => document.querySelector( '.weeline-dock__marker' ), 'redo brings it back' );

	// Dragged along the ruler, to the grid.
	const flag = await boxOf( '.weeline-dock__marker' );
	await dragFrom( flag.x + 5, flag.y + 12, Math.round( 0.3 * pps ), { alt: true } );
	await until( ( i ) => '[{"t":1.5,"name":"Click"}]' === elementor.getContainer( i ).settings.get( 'weeline_timeline_markers' ), 'the marker moved to 1.5', DOCK );

	// Double-click renames.
	await page.locator( '.weeline-dock__marker' ).dblclick();
	await until( () => document.querySelector( '.weeline-dock__marker-input' ), 'double-click opens the name' );
	await page.keyboard.press( 'ControlOrMeta+a' );
	await page.keyboard.type( 'Beat' );
	await page.keyboard.press( 'Enter' );
	await until( ( i ) => /"name":"Beat"/.test( elementor.getContainer( i ).settings.get( 'weeline_timeline_markers' ) ), 'renamed', DOCK );

	// Saved with the Timeline, and read back after a reload.
	await saveDraft();
	eq( stored( DOCK ).weeline_timeline_markers, '[{"t":1.5,"name":"Beat"}]', 'stored in the page' );
	await openEditor();
	await until( ( i ) => !! elementor.getContainer( i ), 'the saved elements', DOCK, 20000 );
	await openDock();
	await until( () => document.querySelector( '.weeline-dock__marker .weeline-dock__marker-name' )?.textContent === 'Beat', 'after the reload the flag is still there' );
	await pause( 500 );

	// A bar snaps to it: B's start dragged to about 1.48s lands on 1.5.
	const t = await barBox( DB );
	await dragFrom( t.x + 20, t.y + t.height / 2, Math.round( 0.68 * pps ) );
	await until( ( i ) => '0.8' !== elementor.getContainer( i ).settings.get( 'weeline_position' ), 'B moved', DB );
	eq( await setting( DB, 'weeline_position' ), '1.5', 'a bar snaps to the saved marker' );

	// Delete from the flag's menu.
	await page.locator( '.weeline-dock__marker' ).click( { button: 'right', position: { x: 5, y: 12 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Delete marker' } ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_timeline_markers' ), 'deleted: nothing stored', DOCK );
	await until( () => ! document.querySelector( '.weeline-dock__marker' ), 'and no flag' );
	await saveDraft();
	await openEditor();
	await load();
} );

test( 'Dock editing: a bar snaps to the playhead where it stands still, never to a running clock (Q-080)', async () => {
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();
	await page.evaluate( () => window.weeline.dock.seekTo( 1.23 ) );
	await pause( 200 );
	const t = await barBox( DB );
	await dragFrom( t.x + 20, t.y + t.height / 2, Math.round( 0.42 * pps ) );
	await until( ( i ) => '0.8' !== elementor.getContainer( i ).settings.get( 'weeline_position' ), 'B moved', DB );
	eq( await setting( DB, 'weeline_position' ), '1.23', 'held at 1.23s, the playhead is a magnet (off the 0.05s grid)' );
	await undo();
	await positionIs( DB, '0.8', 'undone' );
} );

test( 'Dock editing: the A–B range loops the preview between A and B', async () => {
	await openDock();
	await pause( 600 );
	const sample = () => page.evaluate( () => new Promise( ( resolve ) => {
		const seen = [];
		const t0 = performance.now();
		const tick = () => {
			seen.push( window.weeline.dock.time() );
			if ( performance.now() - t0 < 3600 ) setTimeout( tick, 40 );
			else resolve( seen );
		};
		tick();
	} ) );

	// Shift-drag on the ruler picks 0.5 → 1.5.
	const from = await rulerAt( 0.5 );
	const to = await rulerAt( 1.5 );
	await page.keyboard.down( 'Shift' );
	await page.mouse.move( from.x, from.y );
	await page.mouse.down();
	await page.mouse.move( to.x, to.y, { steps: 8 } );
	await page.mouse.up();
	await page.keyboard.up( 'Shift' );
	await until( () => ! document.querySelector( '.weeline-dock__band' ).hidden, 'the band shows' );
	eq( await page.locator( '.weeline-dock__ab' ).getAttribute( 'aria-pressed' ), 'true', 'the A–B button is on' );
	eq( await page.evaluate( () => [ document.querySelector( '.weeline-dock__band-handle--a' ).textContent, document.querySelector( '.weeline-dock__band-handle--b' ).textContent ] ), [ 'A', 'B' ], 'handles A and B' );
	near( await dockTime(), 0.5, 'the playhead is at A', 0.06 );

	await page.locator( '.weeline-dock__play' ).click();
	const seen = await sample();
	await page.locator( '.weeline-dock__play' ).click();
	const min = Math.min( ...seen );
	const max = Math.max( ...seen );
	ok( min >= 0.44, `it never plays before A (lowest ${ min })` );
	ok( max <= 1.6, `it never plays past B (highest ${ max })` );
	ok( max > 1.3, `it reaches B (highest ${ max })` );
	const wraps = seen.filter( ( t, i ) => i && seen[ i - 1 ] - t > 0.5 ).length;
	ok( wraps >= 2, `it went back to A more than once in 3.6s (${ wraps })` );

	// A handle moves its end; the button turns it off, and play runs through again.
	const handle = await boxOf( '.weeline-dock__band-handle--b' );
	const pps = await ppsNow();
	await dragFrom( handle.x + 8, handle.y + 10, -Math.round( 0.5 * pps ) );
	await pause( 200 );
	near( await page.evaluate( () => parseFloat( document.querySelector( '.weeline-dock__band' ).style.width ) ) / pps, 0.5, 'B moved to 1.0: the band is 0.5s wide', 0.06 );
	await page.locator( '.weeline-dock__ab' ).click();
	ok( await page.evaluate( () => document.querySelector( '.weeline-dock__band' ).hidden ), 'off: the band hides' );
	await page.evaluate( () => window.weeline.dock.seekTo( 0 ) );
	await page.locator( '.weeline-dock__play' ).click();
	await pause( 1600 );
	ok( ( await dockTime() ) > 1.1, 'with it off the preview runs past B' );
	await page.locator( '.weeline-dock__play' ).click();
} );

test( 'Dock editing: after a save and a reload the page plays the new timing; its data-nm attributes match the canvas', async () => {
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();
	await dragBar( DB, Math.round( 0.5 * pps ), { alt: true } );
	await positionIs( DB, '1.3', 'B moved to 1.3' );
	await waitStart( DB, 1.3 );
	const end = await gripBox( DA, 'end' );
	await dragFrom( end.x + end.width / 2, end.y + end.height / 2, Math.round( 0.4 * pps ), { alt: true } );
	await until( ( i ) => Math.abs( elementor.getContainer( i ).settings.get( 'weeline_duration' ) - 1.4 ) < 0.01, 'A lasts about 1.4', DA );
	const aDuration = await setting( DA, 'weeline_duration' );
	await pause( 800 );

	const canvasB = ( await canvasAttrs( DB ) )[ 'data-weeline-motion' ];
	const canvasA = ( await canvasAttrs( DA ) )[ 'data-weeline-motion' ];
	ok( /position: '1\.3'/.test( canvasB ), 'the canvas has B at 1.3: ' + canvasB );

	await saveDraft();
	eq( stored( DB ).weeline_position, '1.3', 'stored: B’s Sequence Position' );
	eq( stored( DA ).weeline_duration, aDuration, 'stored: A’s Duration' );

	const html = await ( await ctx.request.get( `${ SITE }/?page_id=${ pageId }&preview=true` ) ).text();
	const attr = ( id ) => {
		const tag = ( html.match( new RegExp( `<[^>]*elementor-element-${ id }[^>]*>` ) ) || [ '' ] )[ 0 ];
		// The page also carries the scroll gate (scroll: true), which the canvas leaves out.
		return ( tag.match( /data-weeline-motion="([^"]*)"/ ) || [ '', '' ] )[ 1 ].replace( /&#0?39;|&apos;/g, '\'' ).replace( 'scroll: true; ', '' );
	};
	eq( attr( DB ), canvasB, 'B: the page’s data-weeline-motion is the canvas’s' );
	eq( attr( DA ), canvasA, 'A: the page’s data-weeline-motion is the canvas’s' );

	// The real page, in a browser: its Timeline is built from those attributes.
	const front = await ctx.newPage();
	try {
		await front.goto( `${ SITE }/?page_id=${ pageId }&preview=true`, { waitUntil: 'load', timeout: 120000 } );
		await front.waitForFunction( ( id ) => document.querySelector( '.elementor-element-' + id )?._weelineTimelineMap, DOCK, { timeout: 30000 } );
		const rows = await front.evaluate( ( id ) => document.querySelector( '.elementor-element-' + id )._weelineTimelineMap.rows.map( ( r ) => r.in.map( ( n ) => Math.round( n * 1000 ) / 1000 ) ), DOCK );
		near( rows[ 0 ][ 1 ], aDuration, 'the page plays A for its new length', 0.005 );
		near( rows[ 1 ][ 0 ], 1.3, 'the page starts B at 1.3', 0.005 );
		near( rows[ 1 ][ 1 ], 1.8, 'and ends it at 1.8', 0.005 );
	} finally {
		await front.close();
	}
	await openEditor();
	await load();
} );

test( 'Dock editing: a registered part is dragged, committed, copied and deleted through the same seams (drag, commit, copy, remove, shift)', async () => {
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();

	// The probe's bar sits at B's end (1.3 → 1.55). Dragged +0.3s the dock does the pointer and the part says what to write.
	const probeBox = await boxOf( `.weeline-dock__line[data-id="${ DB }"] .probe-bar` );
	await dragFrom( probeBox.x + 6, probeBox.y + probeBox.height / 2, Math.round( 0.3 * pps ), { alt: true } );
	await until( ( i ) => !! elementor.getContainer( i ).settings.get( 'weeline_probe_at' ), 'the part’s commit wrote its setting', DB );
	eq( await setting( DB, 'weeline_probe_at' ), '1.6', 'where the part said: its new start' );
	eq( await setting( DB, 'weeline_position' ), '0.8', 'and the In’s settings are untouched' );
	await undo();
	await until( ( i ) => ! elementor.getContainer( i ).settings.get( 'weeline_probe_at' ), 'one undo', DB );

	// Its menu: Copy, Paste, Delete, from the part’s copy and remove.
	await setSettings( DB, { weeline_probe_at: '1.4' } );
	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .probe-bar` ).click( { button: 'right' } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Copy Probe' } ).click();
	await page.locator( `.weeline-dock__line[data-id="${ DA }"] .probe-bar` ).click( { button: 'right' } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Paste Probe' } ).click();
	await until( ( i ) => '1.4' === elementor.getContainer( i ).settings.get( 'weeline_probe_at' ), 'pasted what the part said to copy', DA );
	await page.locator( `.weeline-dock__line[data-id="${ DA }"] .probe-bar` ).click( { button: 'right' } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Delete Probe' } ).click();
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_probe_at' ), 'what its remove said', DA );

	// A part's shift runs when a whole element is moved (a nudge).
	const b = await barBox( DB );
	await page.mouse.click( b.x + 20, b.y + b.height / 2 );
	await pause( 400 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Alt+ArrowRight' );
	await positionIs( DB, '0.85', 'nudged' );
	eq( await setting( DB, 'weeline_probe_shifted' ), '0.05', 'the part added what moves with the element' );
} );


test( 'Dock editing: a part with several bars on a row is told which bar — drag, limits, commit, ease, copy, remove, facts and the menu get it (N-12)', async () => {
	await page.evaluate( () => {
		const seen = window.__multiSeen = [];
		const k = ( bar ) => ( bar ? bar.dataset.key : null );
		const at = ( bar ) => ( 'two' === k( bar ) ? 0.6 : 0 );
		window.__multiOff = [
			window.weeline.dock.registerPart( 'multi', {
				label: 'Multi',
				draw( lane, row, entry, kit ) {
					if ( ! row.in ) return;
					[ 'one', 'two' ].forEach( ( key ) => {
						const bar = kit.el( 'div', 'weeline-dock__bar multi-bar multi-' + key, { text: key } );
						const from = row.in[ 1 ] + 0.35 + ( 'two' === key ? 0.6 : 0 );
						kit.position( bar, from, from + 0.4 );
						bar.dataset.part = 'multi';
						bar.dataset.key = key;
						lane.appendChild( bar );
					} );
				},
				drag( entry, bar ) {
					seen.push( [ 'drag', k( bar ) ] );
					const from = entry.row.in[ 1 ] + 0.35 + at( bar );
					return [ from, from + 0.4 ];
				},
				limits( entry, bar ) {
					seen.push( [ 'limits', k( bar ) ] );
					return { min: 0 };
				},
				commit( d ) {
					if ( 'multi' === d.part ) seen.push( [ 'commit', k( d.bar ) ] );
				},
				ease( entry, bar ) {
					seen.push( [ 'ease', k( bar ) ] );
					return { current: '', set() {}, title: 'Multi ' + k( bar ), defaults: true };
				},
				copy( entry, bar ) {
					seen.push( [ 'copy', k( bar ) ] );
					return { keys: [] };
				},
				remove( entry, bar ) {
					seen.push( [ 'remove', k( bar ) ] );
					return null;
				},
				facts( entry, bar ) {
					if ( bar ) seen.push( [ 'facts', k( bar ) ] );
					return [];
				},
			} ),
			window.weeline.dock.registerMenu( ( entry, part, extra ) => {
				if ( 'multi' === part ) seen.push( [ 'menu', k( extra.bar ) ] );
				return [];
			} ),
		];
	} );
	const seen = () => page.evaluate( () => window.__multiSeen.splice( 0 ).map( ( e ) => e.join( ':' ) ) );
	await openDock();
	await pause( 600 );
	const pps = await ppsNow();

	// Dragged, the second bar: every hook of the drag hears of the second bar.
	const two = await boxOf( `.weeline-dock__line[data-id="${ DB }"] .multi-two` );
	await seen();
	await dragFrom( two.x + 8, two.y + two.height / 2, Math.round( 0.2 * pps ), { alt: true } );
	await pause( 300 );
	const dragged = await seen();
	ok( dragged.includes( 'drag:two' ) && dragged.includes( 'limits:two' ) && dragged.includes( 'commit:two' ) && ! dragged.some( ( e ) => e.endsWith( ':one' ) ), 'drag, limits and commit get the second bar: ' + dragged.join( ', ' ) );

	// Its menu, its easing and its copy.
	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .multi-two` ).click( { button: 'right' } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Easing…' } ).click();
	await until( () => /Multi two/.test( document.querySelector( '.weeline-dock-ease .weeline-dock-menu__title' )?.textContent || '' ), 'the easing picker of the second bar' );
	await page.keyboard.press( 'Escape' );
	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .multi-two` ).click( { button: 'right' } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Copy Multi' } ).click();
	const menu = await seen();
	ok( menu.includes( 'menu:two' ) && menu.includes( 'ease:two' ) && menu.includes( 'copy:two' ) && ! menu.some( ( e ) => e.endsWith( ':one' ) ), 'the menu, Easing… and Copy get the second bar: ' + menu.join( ', ' ) );

	// Pressed, the first bar is the one marked; the footer and Delete hear of it.
	await page.locator( `.weeline-dock__line[data-id="${ DB }"] .multi-one` ).click();
	await pause( 300 );
	eq( await page.evaluate( ( i ) => [ 'one', 'two' ].map( ( key ) => document.querySelector( `.weeline-dock__line[data-id="${ i }"] .multi-${ key }` ).classList.contains( 'is-active' ) ), DB ), [ true, false ], 'only the pressed bar is marked' );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Delete' );
	const pressed = await seen();
	ok( pressed.includes( 'facts:one' ) && pressed.includes( 'remove:one' ) && ! pressed.some( ( e ) => e.endsWith( ':two' ) ), 'facts and Delete get the first bar: ' + pressed.join( ', ' ) );

	await page.evaluate( () => window.__multiOff.forEach( ( off ) => off() ) );
	await until( () => ! document.querySelector( '.multi-bar' ), 'the part taken back' );
} );

// ── The Motion Spec (Q-044) ─────────────────────────────────────────────────

// ── Dock: SVG Draw as a bar (Q-077, D-54, D-58) ─────────────────────────────

/** The Draw sequence's scale: pixels a second, from its first row's In bar (1s long). */
const drawPps = async () => ( await boxOf( `.weeline-dock__line[data-id="${ DT1 }"] .weeline-dock__bar--in` ) ).width;
const drawBar = ( id ) => boxOf( `.weeline-dock__line[data-id="${ id }"] .weeline-dock__bar--draw` );
const drawGrip = ( id, edge ) => boxOf( `.weeline-dock__line[data-id="${ id }"] .weeline-dock__bar--draw .weeline-dock__grip--${ edge }` );
/** The engine's own map of the Draw sequence: each row's in and draw, to the millisecond. */
const drawMap = () => inCanvas( `const m = w.document.querySelector( ".elementor-element-" + a )?._weelineTimelineMap;
	const r = ( s ) => ( s ? s.map( ( n ) => Math.round( n * 1000 ) / 1000 ) : null );
	return m ? m.rows.map( ( row ) => ( { id: row.el.dataset.id, in: r( row.in ), draw: r( row.draw ), ease: row.drawEase || null } ) ) : null;`, DT );
const drawSettingIs = ( id, key, value, what ) => until( ( [ i, k, v ] ) => JSON.stringify( elementor.getContainer( i ).settings.get( k ) ) === JSON.stringify( v ), what, [ id, key, value ] );
const openDrawDock = async ( id = DT1 ) => {
	await openDock( id, 3 );
	await until( () => document.querySelector( '.weeline-dock__host' )?.textContent === 'Draw sequence', 'the dock on the Draw sequence', null, 20000 );
	await pause( 600 );
};

test( 'Dock: SVG Draw is a bar on its element’s row — beside the In, alone on a Draw-only row; its name, legend, tooltip, colour; the canvas plays it on the Timeline’s clock', async () => {
	// The logo selected: its row keeps its colours (the others go grey, as for any row).
	await openDrawDock( DT2 );
	eq( await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-dock__line[data-id]' ) ].map( ( l ) => l.dataset.id ) ), [ DT1, DT2, DT3 ], 'one row per child, the Draw-only child included' );
	eq( await drawMap(), [
		{ id: DT1, in: [ 0, 1 ], draw: null, ease: null },
		{ id: DT2, in: [ 0.5, 1 ], draw: [ 0.75, 2.25 ], ease: 'smooth' },
		{ id: DT3, in: null, draw: [ 1, 2 ], ease: 'linear' },
	], 'the engine’s map: the Draw 0.25s after the In’s start; the Draw-only child 1s after the Timeline’s start' );

	const pps = await drawPps();
	const lane = await boxOf( `.weeline-dock__line[data-id="${ DT1 }"] .weeline-dock__lane` );
	const at = ( box ) => ( box.x - lane.x - 20 ) / pps;
	const d2 = await drawBar( DT2 );
	const d3 = await drawBar( DT3 );
	near( at( d2 ), 0.75, 'the logo’s Draw starts at 0.75s' );
	near( d2.width / pps, 1.5, 'and lasts 1.5s' );
	near( at( d3 ), 1, 'the mark’s Draw starts at 1s' );
	near( d3.width / pps, 1, 'and lasts 1s' );
	const rowsOf = await page.evaluate( ( ids ) => ids.map( ( id ) => {
		const l = document.querySelector( `.weeline-dock__line[data-id="${ id }"]` );
		const bar = l.querySelector( '.weeline-dock__bar--draw' );
		return {
			bars: [ ...l.querySelectorAll( '.weeline-dock__bar' ) ].map( ( b ) => b.dataset.part ).filter( ( p ) => 'probe' !== p ), // the probe draws its own on every In row
			effect: l.querySelector( '.weeline-dock__effect' ).textContent,
			under: bar.classList.contains( 'is-under' ),
			grips: bar.querySelectorAll( '.weeline-dock__grip' ).length,
			name: bar.querySelector( '.weeline-dock__bar-name' )?.textContent || '',
			icon: !! bar.querySelector( '.weeline-dock__bar-name svg path' ),
			title: bar.title || bar.dataset.weelineTip || '', // The dock's tip may have taken it over (dock/tips.js).
			ease: !! bar.querySelector( '.weeline-dock__bar-ease' ),
			bg: getComputedStyle( bar ).backgroundColor,
		};
	} ), [ DT2, DT3 ] );
	eq( rowsOf.map( ( r ) => r.bars ), [ [ 'in', 'draw' ], [ 'draw' ] ], 'the logo’s row: its In and its Draw; the mark’s: its Draw alone' );
	eq( rowsOf.map( ( r ) => r.effect ), [ 'Fade', 'SVG Draw' ], 'the name cell: the In’s effect, or SVG Draw on a Draw-only row' );
	ok( rowsOf[ 0 ].under && ! rowsOf[ 1 ].under, 'the longer Draw lies under the In (the shorter bar on top)' );
	ok( rowsOf.every( ( r ) => 2 === r.grips && 'SVG Draw' === r.name && r.icon && r.ease ), 'grips at both ends, the scribble and its name, an easing chip: ' + JSON.stringify( rowsOf ) );
	ok( /^SVG Draw · Draw in · 1\.50s$/.test( rowsOf[ 0 ].title ), 'its tooltip: ' + rowsOf[ 0 ].title );
	eq( rowsOf[ 0 ].bg, 'rgb(163, 230, 53)', 'the lime of the source palette (--weeline-dock-draw)' );
	const legend = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-dock__legend-key' ) ].map( ( k ) => k.textContent.trim() + ':' + getComputedStyle( k.querySelector( '.weeline-dock__swatch' ) ).backgroundColor ) );
	ok( legend.includes( 'SVG Draw:rgb(163, 230, 53)' ), 'the legend has SVG Draw in its colour: ' + legend.join( ' | ' ) );

	// The canvas: the dock holds the Timeline and the Draw follows its clock.
	await page.evaluate( () => window.weeline.dock.seekTo( 0.5 ) );
	await pause( 300 );
	eq( ( await drawnIn( DT2 ) ).map( ( n ) => Math.round( n * 100 ) / 100 ), [ 0, 0 ], 'at 0.5s the logo is not drawn yet (no flash)' );
	eq( ( await drawnIn( DT3 ) ).map( ( n ) => Math.round( n * 100 ) / 100 ), [ 0, 0 ], 'nor the mark' );
	await page.evaluate( () => window.weeline.dock.seekTo( 1.5 ) );
	await pause( 300 );
	near( ( await drawnIn( DT3 ) )[ 1 ], 0.5, 'at 1.5s the mark (linear, 1 → 2s) is half drawn', 0.03 );
	await page.evaluate( () => window.weeline.dock.seekTo( 2.3 ) );
	await pause( 300 );
	eq( ( await drawnIn( DT2 ) ).map( ( n ) => Math.round( n * 100 ) / 100 ), [ 0, 1 ], 'at 2.3s the logo is drawn' );
	ok( await inCanvas( 'return 0 === w.weeline.kit.allScenes().filter( ( s ) => s.trigger && s.trigger.closest && s.trigger.closest( ".elementor-element-" + a ) ).length;', DT ), 'no scroll scene of its own for a Draw in the Timeline' );
	// Side by side for the eye (--shots): the Timeline itself selected (every
	// row in colour), and with the logo's row selected, beside the dock
	// sequence's In and Loop bars; dark, then light.
	for ( const theme of [ 'dark', 'light' ] ) {
		await setTheme( theme );
		await select( DT );
		await until( () => ! document.querySelector( '.weeline-dock' ).classList.contains( 'has-focus' ), 'no row in focus' );
		await page.evaluate( () => window.weeline.dock.seekTo( 1.2 ) );
		await pause( 500 );
		await shot( 'q077-draw-timeline', '.weeline-dock' );
		await select( DT2 );
		await pause( 500 );
		await shot( 'q077-draw-selected', '.weeline-dock' );
		await select( DOCK );
		await until( () => document.querySelector( '.weeline-dock__host' )?.textContent === 'Dock sequence', 'the dock sequence' );
		await page.evaluate( () => window.weeline.dock.seekTo( 1.2 ) );
		await pause( 500 );
		await shot( 'q077-inloop-timeline', '.weeline-dock' );
	}
} );

test( 'Dock editing: dragging the Draw bar writes its Draw Delay, its grips its Draw Duration; never before its In; one undo each', async () => {
	await openDrawDock();
	const pps = await drawPps();

	// The mark's Draw (Draw-only): +0.5s → Draw Delay 1.5 (from the Timeline's start).
	const d3 = await drawBar( DT3 );
	await dragFrom( d3.x + d3.width / 2, d3.y + d3.height / 2, Math.round( 0.5 * pps ), { alt: true } );
	await drawSettingIs( DT3, 'weeline_draw_delay', 1.5, 'the mark’s Draw Delay 1.5' );
	eq( await setting( DT3, 'weeline_draw_duration' ), 1, 'its Duration untouched' );
	await until( ( i ) => {
		const r = document.getElementById( 'elementor-preview-iframe' ).contentWindow.document.querySelector( '.elementor-element-' + i )._weelineTimelineMap.rows[ 2 ];
		return Math.abs( r.draw[ 0 ] - 1.5 ) < 0.005;
	}, 'the engine’s map has it at 1.5s', DT );
	await undo();
	await drawSettingIs( DT3, 'weeline_draw_delay', 1, 'one undo: back to 1' );

	// Its left grip, -0.4s: starts at 0.6 and still ends at 2 — Delay and Duration in one step.
	await pause( 600 );
	const start = await drawGrip( DT3, 'start' );
	await dragFrom( start.x + start.width / 2, start.y + start.height / 2, -Math.round( 0.4 * pps ), { alt: true } );
	await drawSettingIs( DT3, 'weeline_draw_delay', 0.6, 'Draw Delay 0.6' );
	near( await setting( DT3, 'weeline_draw_duration' ), 1.4, 'Draw Duration 1.4, the end kept' );
	await undo();
	await until( ( i ) => 1 === elementor.getContainer( i ).settings.get( 'weeline_draw_delay' ) && 1 === elementor.getContainer( i ).settings.get( 'weeline_draw_duration' ), 'one undo restores both', DT3 );

	// The logo's Draw: its right grip +0.5s → Draw Duration 2.0; its Delay and the In untouched.
	await pause( 600 );
	const end = await drawGrip( DT2, 'end' );
	await dragFrom( end.x + end.width / 2, end.y + end.height / 2, Math.round( 0.5 * pps ), { alt: true } );
	await drawSettingIs( DT2, 'weeline_draw_duration', 2, 'Draw Duration 2' );
	eq( [ await setting( DT2, 'weeline_draw_delay' ), await setting( DT2, 'weeline_position' ), await setting( DT2, 'weeline_duration' ) ], [ 0.25, '0.5', 0.5 ], 'the Delay and the In untouched' );
	await undo();
	await drawSettingIs( DT2, 'weeline_draw_duration', 1.5, 'one undo' );

	// Dragged far left it stops at its In's start: Draw Delay 0, never less.
	await pause( 600 );
	const d2 = await drawBar( DT2 );
	await dragFrom( d2.x + d2.width - 40, d2.y + d2.height / 2, -Math.round( 2 * pps ), { alt: true } );
	await drawSettingIs( DT2, 'weeline_draw_delay', 0, 'Draw Delay 0: the Draw starts with its In' );
	eq( await setting( DT2, 'weeline_position' ), '0.5', 'the In stays' );
} );

test( 'Dock editing: the Draw bar’s easing — chip, double-click and Easing… open the picker with the Draw’s own easings and write weeline_draw_ease; one undo', async () => {
	await openDrawDock();
	await page.locator( `.weeline-dock__line[data-id="${ DT2 }"] .weeline-dock__bar--draw .weeline-dock__bar-ease` ).click();
	const title = await until( () => document.querySelector( '.weeline-dock-ease .weeline-dock-menu__title' )?.textContent, 'the easing picker' );
	eq( title, 'Easing · SVG Draw', 'the picker names the bar' );
	const items = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-dock-ease__item' ) ].map( ( b ) => b.textContent.trim() + ( b.classList.contains( 'is-current' ) ? '*' : '' ) ) );
	eq( items.length, 8, 'the Draw’s eight easings, no Default: ' + items.join( ', ' ) );
	ok( items.includes( 'Smooth*' ) && ! items.some( ( t ) => /^Default/.test( t ) ), 'Smooth is the current one: ' + items.join( ', ' ) );
	await page.locator( '.weeline-dock-ease__item', { hasText: 'Bounce' } ).click();
	await drawSettingIs( DT2, 'weeline_draw_ease', 'bounce', 'weeline_draw_ease written' );
	eq( await setting( DT2, 'weeline_ease' ), '', 'the In’s easing untouched' );
	await undo();
	await drawSettingIs( DT2, 'weeline_draw_ease', 'smooth', 'one undo restores it' );

	// The right-click menu: Easing…, copy, paste, delete — named SVG Draw.
	await pause( 600 );
	await page.locator( `.weeline-dock__line[data-id="${ DT3 }"] .weeline-dock__bar--draw` ).click( { button: 'right', position: { x: 30, y: 10 } } );
	const menu = await until( () => [ ...document.querySelectorAll( '.weeline-dock-menu__item' ) ].map( ( b ) => b.textContent.trim() ), 'the bar’s menu' );
	eq( await page.evaluate( () => document.querySelector( '.weeline-dock-menu__title' ).textContent ), 'Drawn mark · SVG Draw', 'the menu names the element and the bar' );
	ok( [ 'Play this element', 'Easing…' ].every( ( t ) => menu.includes( t ) ) && menu.some( ( t ) => /^Copy SVG Draw/.test( t ) ) && menu.some( ( t ) => /^Delete SVG Draw/.test( t ) ), 'its items: ' + menu.join( ' | ' ) );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Easing…' } ).click();
	await page.locator( '.weeline-dock-ease__item', { hasText: 'Expo' } ).click();
	await drawSettingIs( DT3, 'weeline_draw_ease', 'expo', 'Easing… writes it too' );

	// A double-click on the bar opens the same picker.
	await pause( 600 );
	const d3 = await drawBar( DT3 );
	await page.mouse.dblclick( d3.x + 30, d3.y + d3.height / 2 );
	eq( await until( () => document.querySelector( '.weeline-dock-ease .weeline-dock-menu__title' )?.textContent, 'the picker from a double-click' ), 'Easing · SVG Draw', 'double-click: the picker' );
	await page.keyboard.press( 'Escape' );

	// The footer, with the row selected.
	await page.mouse.click( d3.x + 30, d3.y + d3.height / 2 );
	const facts = await until( () => document.querySelector( '.weeline-dock__facts' )?.textContent.includes( 'Draw' ) && document.querySelector( '.weeline-dock__facts' ).textContent, 'the footer' );
	ok( /Drawn mark/.test( facts ) && /SVG Draw · Draw in/.test( facts ) && /Draw 1\.00s → 2\.00s/.test( facts ) && /Expo/.test( facts ), 'the footer: name, SVG Draw, its span and easing: ' + facts );
} );

test( 'Dock editing: a Draw-only row moves whole (nudge, align, a group drag write its Draw Delay); a Draw moves with its In, and stays put when the In’s start is resized', async () => {
	await openDrawDock();
	const pps = await drawPps();

	// Nudge the mark (its Draw bar active): +0.05s.
	const d3 = await drawBar( DT3 );
	await page.mouse.click( d3.x + 30, d3.y + d3.height / 2 );
	await pause( 400 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Alt+ArrowRight' );
	await drawSettingIs( DT3, 'weeline_draw_delay', 1.05, 'nudged: Draw Delay 1.05' );
	await undo();
	await drawSettingIs( DT3, 'weeline_draw_delay', 1, 'undone' );

	// Pick the title and the mark, align their starts: the mark's Draw goes to 0.
	await pause( 600 );
	const t1 = await barBox( DT1 );
	await page.mouse.click( t1.x + 20, t1.y + t1.height / 2 );
	await page.keyboard.down( 'Shift' );
	await page.mouse.click( d3.x + 30, d3.y + d3.height / 2 );
	await page.keyboard.up( 'Shift' );
	await until( () => document.querySelectorAll( '.weeline-dock__line.is-picked' ).length === 2, 'two rows picked' );
	await page.locator( '.weeline-dock__arrange-btn', { hasText: 'Align starts' } ).click();
	await drawSettingIs( DT3, 'weeline_draw_delay', 0, 'aligned: the mark’s Draw starts at 0' );
	eq( await setting( DT1, 'weeline_position' ) || '', '', 'the title stays where it is' );
	await undo();
	await drawSettingIs( DT3, 'weeline_draw_delay', 1, 'one undo' );

	// The two still picked: dragging the mark's Draw moves both (+0.5s).
	await pause( 800 );
	const again = await drawBar( DT3 );
	await dragFrom( again.x + 30, again.y + again.height / 2, Math.round( 0.5 * pps ), { alt: true } );
	await drawSettingIs( DT3, 'weeline_draw_delay', 1.5, 'group drag: the mark +0.5' );
	await positionIs( DT1, '0.5', 'and the title with it' );
	await undo();
	await drawSettingIs( DT3, 'weeline_draw_delay', 1, 'one undo for both' );
	await page.keyboard.press( 'Escape' );

	// The logo's In dragged +0.5s: weeline_position moves, the Draw goes with it (its Delay unchanged).
	await pause( 800 );
	const in2 = await barBox( DT2 );
	await dragFrom( in2.x + 10, in2.y + in2.height / 2, Math.round( 0.5 * pps ), { alt: true } );
	await positionIs( DT2, '1', 'the In at 1s' );
	eq( await setting( DT2, 'weeline_draw_delay' ), 0.25, 'the Draw Delay unchanged' );
	await until( ( i ) => {
		const r = document.getElementById( 'elementor-preview-iframe' ).contentWindow.document.querySelector( '.elementor-element-' + i )._weelineTimelineMap.rows[ 1 ];
		return Math.abs( r.draw[ 0 ] - 1.25 ) < 0.005;
	}, 'the Draw follows: now at 1.25s', DT );
	await undo();
	await positionIs( DT2, '0.5', 'undone' );

	// Its In's left grip -0.3s: the In starts at 0.2, the Draw stays at 0.75 (Delay 0.55).
	await pause( 800 );
	const g = await boxOf( `.weeline-dock__line[data-id="${ DT2 }"] .weeline-dock__bar--in .weeline-dock__grip--start` );
	await dragFrom( g.x + g.width / 2, g.y + g.height / 2, -Math.round( 0.3 * pps ), { alt: true } );
	await positionIs( DT2, '0.2', 'the In starts at 0.2' );
	near( await setting( DT2, 'weeline_draw_delay' ), 0.55, 'the Draw stays where it was: Delay 0.55' );
	await undo();
	await until( ( i ) => '0.5' === elementor.getContainer( i ).settings.get( 'weeline_position' ) && 0.25 === elementor.getContainer( i ).settings.get( 'weeline_draw_delay' ), 'one undo restores the In and the Draw', DT2 );
} );

test( 'Dock editing: copy / paste and delete the SVG Draw part (as a Spec); copy / paste a Timeline’s timing carries each Draw', async () => {
	await openDrawDock();

	// Copy the logo's Draw, paste it on the mark: its settings, as the Spec's `draw`.
	await page.locator( `.weeline-dock__line[data-id="${ DT2 }"] .weeline-dock__bar--draw` ).click( { button: 'right', position: { x: 120, y: 10 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Copy SVG Draw' } ).click();
	const clip = await page.evaluate( () => JSON.parse( localStorage.getItem( 'weelineDockClipboard' ) ) );
	// Duration 1.5 is the default, which a Spec leaves out; pasting (replace) writes it back.
	eq( [ clip.part, clip.spec?.draw?.on, clip.spec?.draw?.duration ?? 'default', clip.spec?.draw?.delay ], [ 'draw', true, 'default', 0.25 ], 'kept as a Spec' );
	await page.locator( `.weeline-dock__line[data-id="${ DT3 }"] .weeline-dock__bar--draw` ).click( { button: 'right', position: { x: 30, y: 10 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Paste SVG Draw' } ).click();
	await drawSettingIs( DT3, 'weeline_draw_duration', 1.5, 'the mark has the logo’s Draw Duration' );
	eq( [ await setting( DT3, 'weeline_draw_delay' ), await setting( DT3, 'weeline_draw_ease' ), await setting( DT3, 'weeline_type' ) || '' ], [ 0.25, 'smooth', '' ], 'its Delay and easing, and no In' );
	await undo();
	await drawSettingIs( DT3, 'weeline_draw_duration', 1, 'one undo' );

	// Delete with the key: the Draw goes off, the element stays; one undo brings it back.
	await pause( 600 );
	const d3 = await drawBar( DT3 );
	await page.mouse.click( d3.x + 30, d3.y + d3.height / 2 );
	await pause( 400 );
	await page.locator( '.weeline-dock' ).focus();
	await page.keyboard.press( 'Delete' );
	await drawSettingIs( DT3, 'weeline_draw', '', 'Delete switched the Draw off' );
	await until( ( i ) => ! document.querySelector( `.weeline-dock__line[data-id="${ i }"]` ), 'its row is gone', DT3 );
	await undo();
	await drawSettingIs( DT3, 'weeline_draw', 'yes', 'one undo brings it back' );
	await until( ( i ) => document.querySelector( `.weeline-dock__line[data-id="${ i }"] .weeline-dock__bar--draw` ), 'and its bar', DT3 );

	// Timing: copy, change both Draws, paste back: each Draw where it was — one undo step.
	await pause( 600 );
	await page.locator( '.weeline-dock__ruler' ).click( { button: 'right', position: { x: 400, y: 12 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Copy this Timeline’s timing' } ).click();
	const timing = await page.evaluate( () => JSON.parse( localStorage.getItem( 'weelineDockTiming' ) ) );
	eq( timing.rows.map( ( r ) => [ r.in, r.parts?.draw || null ] ), [ [ [ 0, 1 ], null ], [ [ 0.5, 1 ], { at: 0.75, length: 1.5 } ], [ null, { at: 1, length: 1 } ] ], 'every row, the Draw-only one included, with its Draw' );
	await setSettings( DT2, { weeline_draw_delay: 1, weeline_draw_duration: 0.5 } );
	await setSettings( DT3, { weeline_draw_delay: 3, weeline_draw_duration: 2 } );
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentWindow.document.querySelector( '.elementor-element-' + i )._weelineTimelineMap.rows[ 2 ].draw[ 0 ] > 2.9, 'the changed Timeline', DT );
	await pause( 1200 );
	await page.locator( '.weeline-dock__ruler' ).click( { button: 'right', position: { x: 400, y: 12 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Paste timing onto this Timeline' } ).click();
	await drawSettingIs( DT3, 'weeline_draw_delay', 1, 'the mark’s Draw back at 1s' );
	eq( [ await setting( DT3, 'weeline_draw_duration' ), await setting( DT2, 'weeline_draw_delay' ), await setting( DT2, 'weeline_draw_duration' ) ], [ 1, 0.25, 1.5 ], 'its length, and the logo’s Draw' );
	await undo();
	await drawSettingIs( DT3, 'weeline_draw_delay', 3, 'ONE undo restores both Draws' );
	eq( await setting( DT2, 'weeline_draw_delay' ), 1, 'the logo’s too' );
	// End on a step in force: an undone step left here is discarded by the
	// next write, and "Spec: write()" counts history steps.
	await setSettings( DT3, { weeline_draw_delay: 1, weeline_draw_duration: 1 } );
	await drawSettingIs( DT3, 'weeline_draw_delay', 1, 'put back' );
} );

test( 'Canvas: a Timeline’s Draw child follows Live Preview — off, it leaves the Timeline and its shapes stay drawn; on, it is back on the clock', async () => {
	await openDrawDock();
	await setSettings( DT3, { weeline_editor_preview: '' } );
	await until( ( i ) => {
		const m = document.getElementById( 'elementor-preview-iframe' ).contentWindow.document.querySelector( '.elementor-element-' + i )?._weelineTimelineMap;
		return m && 2 === m.rows.length;
	}, 'the Timeline without the mark', DT );
	eq( await drawnIn( DT3 ), null, 'Live Preview off: nothing written on its shapes (fully drawn)' );
	await until( ( i ) => ! document.querySelector( `.weeline-dock__line[data-id="${ i }"]` ), 'its row is gone from the dock', DT3 );
	await setSettings( DT3, { weeline_editor_preview: 'yes' } );
	await until( ( i ) => document.querySelector( `.weeline-dock__line[data-id="${ i }"] .weeline-dock__bar--draw` ), 'back on the Timeline', DT3 );
	eq( ( await drawMap() )[ 2 ].draw, [ 1, 2 ], 'at its place on the clock' );
} );

test( 'Panel: a Draw inside a Timeline has no Starts or Plays row — the Timeline decides when it plays (Q-080)', async () => {
	await openPanel( DT3 );
	await panel( 'd.edit( "draw" );' );
	await until( () => document.querySelector( '.weeline-panel__row' ), 'the Draw editor' );
	const first = ( await editorLayout() )[ 0 ];
	eq( first, [ '', [ 'Direction', 'Fill' ] ], 'Direction and Fill only' );
} );

test( 'Spec: context() gives a Timeline’s Draw rows — draw spans, a Draw-only child with in: null; the panel’s Sequence lists it', async () => {
	await openDrawDock();
	const ctxRows = await spec( 'return s.context( a ).tree.timeline.rows;', DT );
	eq( ctxRows, [
		{ element: DT1, in: [ 0, 1 ] },
		{ element: DT2, in: [ 0.5, 1 ], draw: [ 0.75, 2.25 ] },
		{ element: DT3, in: null, draw: [ 1, 2 ] },
	], 'context(): the engine’s map, Draw included' );
	await openPanel( DT );
	const seq = await until( () => document.querySelectorAll( '.weeline-panel__seq' ).length >= 3 && [ ...document.querySelectorAll( '.weeline-panel__seq' ) ].map( ( n ) => n.textContent.replace( /\s+/g, ' ' ).trim() ), 'the Sequence list' );
	ok( seq.some( ( t ) => /Drawn mark/.test( t ) && /1–2s/.test( t ) ), 'the Draw-only child is in the Sequence with its span: ' + seq.join( ' | ' ) );
} );

const spec = ( body, arg ) => page.evaluate( ( [ b, a ] ) => ( new Function( 's', 'a', b ) )( window.weeline.spec, a ), [ body, arg ] );
/** Every setting of an element, as Elementor holds it (for exact before / after). */
const snapshot = ( ids ) => page.evaluate( ( list ) => list.map( ( i ) => JSON.stringify( elementor.getContainer( i ).settings.toJSON() ) ), ids );
const historyTitles = () => page.evaluate( () => elementor.documents.getCurrent().history.getItems().filter( ( item ) => ! item.get( 'editing_started' ) ).map( ( item ) => item.get( 'title' ) ) );
/** A value with its object keys in order, for comparing PHP's JSON with JavaScript's. */
const ordered = ( v ) => JSON.parse( JSON.stringify( v, ( k, x ) => ( x && 'object' === typeof x && ! Array.isArray( x ) ? Object.fromEntries( Object.entries( x ).sort( ( a, b ) => a[ 0 ].localeCompare( b[ 0 ] ) ) ) : x ) ) );
/** Weeline\Spec in PHP (the dev site, the probe active), on a Spec from here. */
function phpSpec( method, value ) {
	const file = path.join( fs.mkdtempSync( path.join( os.tmpdir(), 'weeline-spec-' ) ), 'in.json' );
	try {
		fs.writeFileSync( file, JSON.stringify( value ) );
		const code = `echo wp_json_encode( Weeline\\Spec::${ method }( json_decode( file_get_contents( ${ JSON.stringify( file ) } ), true ) ) );`;
		const out = wp( '--exec=define( "REST_REQUEST", true );', 'eval', code );
		return JSON.parse( out.slice( out.indexOf( '{' ) ) );
	} finally {
		fs.rmSync( path.dirname( file ), { recursive: true, force: true } );
	}
}

test( 'Spec: read() matches the panel — the effects it lists, the values its rows show, a Timeline’s children in order', async () => {
	await openPanel( DC, 'appear' );
	const s = await spec( 'return s.read( a );', DC );
	eq( s, { spec: 1, element: DC, entrance: { type: 'reveal', effect: 'fade', duration: 1, at: 1.5 }, loop: { on: true } }, 'the Spec of C' );
	// Each row the panel shows for the Appear effect has the value the Spec says (or its default).
	const rows = await panel( 'return d.editGroups.flatMap( ( g ) => g.rows ).filter( ( r ) => r.name && ! r.name.startsWith( "@" ) ).map( ( r ) => [ r.name, r.value ] );' );
	ok( rows.length >= 5, 'the panel shows the Appear rows: ' + rows.map( ( r ) => r[ 0 ] ).join( ', ' ) );
	const fields = await spec( 'return s.describe().fields;' );
	const byKey = Object.fromEntries( fields.map( ( f ) => [ f.key, f ] ) );
	for ( const [ name, value ] of rows ) {
		const f = byKey[ name ];
		if ( ! f ) continue;
		const at = f.path.split( '.' ).reduce( ( o, p ) => ( o && 'object' === typeof o ? o[ p ] : undefined ), s );
		if ( 'position' === f.base ) {
			eq( String( at ), String( value ), `${ name } (${ f.path })` );
		} else if ( 'bool' === f.base ) {
			eq( undefined === at ? f.default : at, value === f.on, `${ name } (${ f.path })` );
		} else {
			eq( undefined === at ? f.default : at, '' === value ? null : value, `${ name } (${ f.path })` );
		}
	}
	await panel( 'd.go( "list" );' );
	eq( await effectNames( [ 'Fade', 'Float' ] ), [ 'Fade', 'Float' ], 'the panel lists the entrance and the loop the Spec has' );

	const t = await spec( 'return s.read( a );', DOCK );
	eq( t.entrance, { type: 'timeline' }, 'the Timeline' );
	eq( t.children.map( ( c ) => c.element ), [ DA, DB, DC ], 'its children, in page order' );
	eq( t.children[ 0 ].entrance, { type: 'reveal', effect: 'fade', duration: 1 }, 'A follows (no at)' );
	eq( t.children[ 1 ].entrance.at, 0.8, 'B starts at 0.8' );
	eq( ( await spec( 'return s.read( a );', PLAIN ) ), { spec: 1, element: PLAIN }, 'no motion: an empty Spec' );
} );

test( 'Spec: write() applies a Timeline of three children as ONE undo step with its label, and one undo restores exactly (through the probe, as Pro will)', async () => {
	const ids = [ DOCK, DA, DB, DC ];
	const before = await snapshot( ids );
	const steps = ( await historyTitles() ).length;
	const result = await page.evaluate( ( [ host, a, b, c ] ) => window.weelineProbe.applySpec( host, {
		spec: 1,
		entrance: { type: 'timeline' },
		timeline: { trigger: 'visible', repeat: -1, hold: 1 },
		children: [
			{ element: a, entrance: { type: 'reveal', effect: 'fade-up', at: 0, duration: 0.6, ease: 'smooth' } },
			{ element: b, entrance: { type: 'reveal', effect: 'blur-in', at: 0.25, duration: 0.5, ease: 'smooth' } },
			{ element: c, entrance: { type: 'split', effect: 'fade-up', at: 0.5, stagger: { on: true, each: 0.05 } }, loop: { on: true, motion: 'pulse' } },
		],
	} ), ids );
	eq( [ result.ok, result.changed, result.issues ], [ true, 4, [] ], 'written, four elements, no issues' );
	eq( [ await setting( DOCK, 'weeline_timeline_trigger' ), await setting( DOCK, 'weeline_timeline_repeat' ), await setting( DOCK, 'weeline_timeline_hold' ) ], [ 'visible', -1, 1 ], 'the Timeline’s own settings' );
	eq( [ await setting( DA, 'weeline_effect' ), await setting( DA, 'weeline_position' ), await setting( DA, 'weeline_duration' ), await setting( DA, 'weeline_ease' ) ], [ 'fade-up', '0', 0.6, 'smooth' ], 'A' );
	eq( [ await setting( DB, 'weeline_effect' ), await setting( DB, 'weeline_position' ) ], [ 'blur-in', '0.25' ], 'B' );
	eq( [ await setting( DC, 'weeline_type' ), await setting( DC, 'weeline_stagger' ), await setting( DC, 'weeline_stagger_duration' ), await setting( DC, 'weeline_loop' ), await setting( DC, 'weeline_duration' ) ], [ 'split', 'yes', 0.05, 'pulse', 0.8 ], 'C: replaced whole (its Duration back to the default)' );
	const titles = await historyTitles();
	eq( titles.length, steps + 1, 'one history step' );
	eq( titles[ 0 ], 'AI: Probe timeline', 'titled with the label' );
	eq( await spec( 'return s.read( a ).children.map( ( c ) => c.entrance.at );', DOCK ), [ 0, 0.25, 0.5 ], 'read back' );

	await undo();
	await until( ( i ) => 'autoplay' === elementor.getContainer( i ).settings.get( 'weeline_timeline_trigger' ), 'one undo', DOCK );
	eq( await snapshot( ids ), before, 'every setting of all four exactly as before' );

	// Nothing to change: no step at all. Refused when strict and the Spec has issues.
	const again = await spec( 'return s.write( a, s.read( a ), { label: "Same" } );', DOCK );
	eq( [ again.ok, again.changed ], [ true, 0 ], 'writing what is there changes nothing' );
	const strict = await spec( 'return s.write( a, { spec: 1, entrance: { effect: "nope" } }, { strict: true } );', HEAD );
	eq( [ strict.ok, strict.issues.map( ( i ) => i.code ) ], [ false, [ 'unknown' ] ], 'strict refuses a Spec with issues' );
	eq( await setting( HEAD, 'weeline_effect' ), 'fade-up', 'and writes nothing' );
	const outside = await spec( 'return s.write( a.host, { spec: 1, entrance: { type: "timeline" }, children: [ { element: a.out, entrance: { type: "reveal" } } ] } );', { host: TL, out: HEAD } );
	eq( outside.issues.map( ( i ) => i.path + ':' + i.code ), [ 'children.0.element:not-found' ], 'a child outside the host is left out' );
	eq( await setting( HEAD, 'weeline_effect' ), 'fade-up', 'and not written' );
	const merged = await spec( 'return s.write( a, { spec: 1, entrance: { duration: 2 } }, { mode: "merge" } );', HEAD );
	eq( [ merged.changed, await setting( HEAD, 'weeline_duration' ), await setting( HEAD, 'weeline_type' ) ], [ 1, 2, 'reveal' ], 'merge changes only what it names' );
} );

test( 'Spec: describe() lists every free effect, easing, loop and field from PHP, and marks the parts that need Pro', async () => {
	const d = await spec( 'return s.describe();' );
	const vocab = await page.evaluate( () => window.weeline.config.vocab );
	eq( d.spec, 1, 'version' );
	eq( Object.keys( d.effects ), Object.keys( vocab.presets ), 'every effect of the library' );
	eq( Object.keys( d.easings ), Object.keys( vocab.ease ), 'every easing' );
	eq( Object.keys( d.loops ), Object.keys( vocab.loops ), 'every loop' );
	eq( Object.keys( d.interactions ), Object.keys( vocab.interactions ), 'every Hover / Click effect' );
	eq( d.effects[ 'fade-up' ], { label: 'Fade Up', group: 'fade', from: { opacity: 0, y: 40 } }, 'an effect: its label, group and start' );
	const f = Object.fromEntries( d.fields.map( ( x ) => [ x.path, x ] ) );
	eq( [ f[ 'entrance.duration' ].min, f[ 'entrance.duration' ].max, f[ 'entrance.duration' ].default ], [ 0.1, 5, 0.8 ], 'limits from the control' );
	eq( f[ 'timeline.trigger' ].options.map( ( o ) => o.value ), [ 'autoplay', 'visible' ], 'the free triggers' );
	const probes = ( x ) => x.key.startsWith( 'weeline_probe' ) || 'weeline_devices' === x.key;
	ok( d.fields.filter( probes ).every( ( x ) => x.pro ), 'the probe’s parts are marked Pro' );
	ok( d.fields.filter( ( x ) => ! probes( x ) ).every( ( x ) => ! x.pro ), 'free fields are not' );
	eq( d.pro, [ 'probe.on', 'probe.amount', 'probe.mode', 'entrance.tracks', 'devices' ], 'the Pro list' );
	eq( [ f.devices.base, f.devices.default, f.devices.options ], [ 'list', [], [ 'desktop', 'tablet', 'mobile' ].map( ( value ) => ( { value, label: value } ) ) ], 'a list: its base, an empty default, and its options like an enum’s' );
	eq( f[ 'entrance.tracks' ].type, 'probe-tracks', 'a part with a type of its own' );
	const registered = await spec( 'const r = s.register( "probe.note", { key: "weeline_probe_note", type: "text", pro: true } ); return [ r, s.register( "entrance.type", { key: "weeline_x", type: "text" } ), s.describe().pro.includes( "probe.note" ) ];' );
	eq( registered, [ true, false, true ], 'a part claimed from JavaScript is listed; a free path cannot be taken' );
} );

test( 'Spec: context() returns the element’s tree — kinds, names, text, sizes and positions in the canvas, and when each child plays', async () => {
	await until( ( i ) => document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?._weelineTimelineMap, 'the Timeline built in the canvas', DOCK, 10000 );
	const c = await spec( 'return s.context( a );', DOCK );
	eq( [ c.element, c.tree.type, c.tree.name, c.tree.motion ], [ DOCK, 'container', 'Dock sequence', true ], 'the host' );
	eq( c.tree.children.map( ( k ) => [ k.element, k.widget, k.text, k.motion ] ), [ [ DA, 'heading', 'Dock A', true ], [ DB, 'heading', 'Dock B', true ], [ DC, 'heading', 'Dock C', true ] ], 'its children' );
	const r = c.tree.children[ 1 ].rect;
	ok( r && r.width > 100 && r.height > 10 && r.y > c.tree.children[ 0 ].rect.y, 'sizes and positions in the canvas: ' + JSON.stringify( r ) );
	eq( c.tree.timeline.rows.map( ( row ) => [ row.element, row.in ] ), [ [ DA, [ 0, 1 ] ], [ DB, [ 0.8, 1.3 ] ], [ DC, [ 1.5, 2.5 ] ] ], 'when each plays (A follows: 0, from the engine)' );
	ok( c.canvas.width > 0 && c.canvas.page > 0 && false === c.truncated, 'the canvas' );
	eq( await spec( 'return s.context( "nope" );' ), null, 'an unknown element: null' );
} );

test( 'Spec: canvas.preview() plays a Spec in the canvas without saving — the document stays unchanged — and stop() puts it back', async () => {
	await until( ( i ) => /opacity: 0/.test( document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i )?.getAttribute( 'data-weeline-motion' ) || '' ), 'A in the canvas', DA, 10000 );
	const before = await snapshot( [ DOCK, DA ] );
	const steps = ( await historyTitles() ).length;
	const changed = await page.evaluate( () => elementor.documents.getCurrent().editor.isChanged );
	await page.evaluate( ( [ host, a ] ) => {
		window.weelineStop = window.weeline.canvas.preview( host, { spec: 1, entrance: { type: 'timeline' }, children: [ { element: a, entrance: { type: 'reveal', effect: 'blur-in', duration: 2 } } ] }, { mode: 'merge' } );
	}, [ DOCK, DA ] );
	const attr = ( await canvasAttrs( DA ) )[ 'data-weeline-motion' ] || '';
	ok( /blur\(12px\)/.test( attr ) && /duration: 2/.test( attr ), 'the canvas plays the Spec: ' + attr );
	await until( ( i ) => {
		const el = document.getElementById( 'elementor-preview-iframe' ).contentDocument.querySelector( '.elementor-element-' + i );
		return el && /blur/.test( getComputedStyle( el ).filter );
	}, 'A blurred, mid-motion', DA );
	eq( await snapshot( [ DOCK, DA ] ), before, 'the settings are untouched' );
	eq( ( await historyTitles() ).length, steps, 'no history step' );
	eq( await page.evaluate( () => elementor.documents.getCurrent().editor.isChanged ), changed, 'the document is not marked changed' );
	await page.evaluate( () => window.weelineStop() );
	const back = ( await canvasAttrs( DA ) )[ 'data-weeline-motion' ] || '';
	ok( ! /blur/.test( back ) && /opacity: 0/.test( back ), 'stop() puts A’s own motion back: ' + back );
} );

test( 'Spec: a part Pro claims survives a round trip (read, write, save, copy / paste); one nobody claims does not', async () => {
	const tracks = { x: [ [ 0, 0 ], [ 1, 40 ] ], y: [ [ 0, 10 ], 'bad' ] };
	const r2 = await page.evaluate( ( [ i, t ] ) => window.weeline.spec.write( i, { spec: 1, entrance: { tracks: t, keyframes: [ 1 ] } }, { mode: 'merge' } ), [ DC, tracks ] );
	eq( r2.issues.map( ( i ) => i.path + ':' + i.code ), [ 'entrance.tracks:cleaned', 'entrance.keyframes:unclaimed' ], 'its own cleaner ran; the unclaimed part is reported' );
	const cleaned = { x: [ [ 0, 0 ], [ 1, 40 ] ], y: [ [ 0, 10 ] ] };
	eq( ( await spec( 'return s.read( a );', DC ) ).entrance.tracks, cleaned, 'read back' );
	eq( await setting( DC, 'weeline_probe_tracks' ), JSON.stringify( cleaned ), 'stored as its setting' );
	eq( ( await spec( 'return s.read( a );', DOCK ) ).children[ 2 ].entrance.tracks, cleaned, 'and in its Timeline’s Spec' );

	await saveDraft();
	eq( stored( DC ).weeline_probe_tracks, JSON.stringify( cleaned ), 'saved as it was written' );
	const php = phpSpec( 'from_settings', stored( DC ) );
	eq( php.entrance.tracks, cleaned, 'PHP reads the same part' );

	// Copy / paste carries it, with the probe's other parts.
	await setSettings( DC, { weeline_probe_on: 'yes', weeline_probe_amount: 9 } );
	await page.evaluate( ( i ) => window.weeline.clipboard.copy( elementor.getContainer( i ) ), DC );
	await page.evaluate( ( i ) => window.weeline.clipboard.paste( [ elementor.getContainer( i ) ] ), PLAIN );
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_probe_on' ), 'pasted', PLAIN );
	eq( [ await setting( PLAIN, 'weeline_probe_amount' ), await setting( PLAIN, 'weeline_probe_tracks' ), await setting( PLAIN, 'weeline_loop' ) ], [ 9, JSON.stringify( cleaned ), 'float' ], 'the claimed parts travel with the rest' );
	const clip = await page.evaluate( () => elementorCommon.storage.get( 'weelineClipboard' ) );
	ok( 1 === clip.spec.spec && clip.spec.entrance.tracks && ! clip.settings, 'the clipboard holds a Spec' );
} );

test( 'Spec: PHP and JS validate alike — the same Spec, cleaned the same, the same issues', async () => {
	const hostile = {
		spec: 1,
		element: 'x"><img src=x>',
		entrance: { type: 'split', effect: 'fade-upp', duration: 99, delay: '0.5', ease: 'smooth', selector: '<script>alert(1)</script>.card  >  "img"; }', at: 700, position: '+=1', split: { by: 'chars', mask: 'nope' }, stagger: { on: 'yes', each: 3 }, tracks: { x: [ [ 0, 1 ], 'no' ] } },
		timeline: { trigger: 'visible', repeat: -5, alternate: true, markers: [ { t: 2, name: 'B <i>two</i>' }, { t: 0.5, name: 'A' }, { name: 'no t' } ] },
		loop: { on: true, motion: 'spin', shine: { global: 'globals/colors?id=accent' }, strength: 0, count: 3.9, origin_x: 'middle' },
		interaction: { type: 'hover', effect: 'lift', selector: 'a[href^=http]' },
		mouse: { tilt: { on: true, speed: 75.5, depth: '.layer' } },
		scroll: { sticky: { on: true, offset: -10, z_index: '12' }, effects: [ { type: 'scale', dir: 'sideways', speed: 99, range: [ 80, 20 ] }, { type: 'y' }, { type: 'y', dir: 'down' }, { type: 'spin' }, { type: 'fade', dir: 'in-out', speed: '2.5', range: [ 10.4, 140 ] }, 'x' ], relative: 'moon' },
		draw: { on: true, start: 'scrub', dir: 'in-out', duration: 99, delay: '0.5', ease: 'smooth', stagger: -1, fill: 'fade', once: false, target: '<b>x</b>.logo   path; "a" ' + 'z'.repeat( 150 ) },
		off: { loop: 'yes', 'bad kind': 'x' },
		devices: [ 'mobile', 'nope', 'desktop', 'mobile', 7, [ 'x' ], null ],
		preview: false,
		nope: { deep: 1 },
		children: [ { element: 'ok1', entrance: { at: 0.333 } }, { entrance: {} }, 'x' ],
	};
	const js = await spec( 'return s.validate( a );', hostile );
	const php = phpSpec( 'validate', hostile );
	eq( ordered( js.spec ), ordered( php.spec ), 'the same Spec' );
	eq( js.issues.map( ( i ) => i.path + ':' + i.code ).sort(), php.issues.map( ( i ) => i.path + ':' + i.code ).sort(), 'the same issues' );
	eq( js.ok && php.ok, true, 'both read it' );
	ok( js.issues.length > 15, 'and there are many: ' + js.issues.length );
	eq( js.spec.devices, [ 'desktop', 'mobile' ], 'a list: the allowed strings, each once, in the options order (the same in PHP, above)' );

	// A list that is not a list, and the lists that are fine, are told alike by both.
	for ( const devices of [ 'desktop', 3, true, { a: 'desktop' }, [], [ 'tablet', 'desktop' ], [ 'desktop', 'tablet', 'mobile' ] ] ) {
		const one = { spec: 1, devices };
		const a = await spec( 'return s.validate( a );', one );
		const b = phpSpec( 'validate', one );
		eq( [ ordered( a.spec ), a.issues.map( ( i ) => i.path + ':' + i.code ) ], [ ordered( b.spec ), b.issues.map( ( i ) => i.path + ':' + i.code ) ], 'a list, PHP and JS alike: ' + JSON.stringify( devices ) );
	}

	// Read the same: an element's settings as PHP and JavaScript see them.
	await setSettings( HEAD, { weeline_position: '+=0.2', weeline_loop_on: 'yes', weeline_loop_amount: { unit: 'px', size: 3, sizes: [] }, weeline_off: 'sticky:yes', weeline_timeline_markers: '[{"t":1,"name":"M"}]', weeline_mouse_tilt_glare: '', weeline_scroll_fx: 'yes', weeline_sfx_y: 'yes', weeline_sfx_y_speed: 7, weeline_sfx_fade: 'yes', weeline_sfx_fade_dir: 'out-in', weeline_sfx_fade_from: 15, weeline_sfx_relative: 'page', weeline_draw: 'yes', weeline_draw_dir: 'out', weeline_draw_duration: 2.5, weeline_draw_stagger: 0.1, weeline_draw_once: '', weeline_draw_target: '.a path', weeline_devices: [ 'mobile', 'desktop', 'gone' ] } );
	const settings = await page.evaluate( ( i ) => elementor.getContainer( i ).settings.toJSON( { remove: [ 'default' ] } ), HEAD );
	const jsRead = await spec( 'return s.read( a );', HEAD );
	delete jsRead.element;
	eq( ordered( jsRead ), ordered( phpSpec( 'from_settings', settings ) ), 'the same Spec from the same settings' );
} );

test( 'Panel rows: a hidden control gets no row — not even the "Edit in the panel" link — while a control Elementor shows still does', async () => {
	await openPanel( PLAIN );
	const names = () => panel( 'return d.sharedRows.map( ( r ) => [ r.name, r.type ] );' );
	const before = await names();
	ok( before.length > 0 && before.every( ( [ , type ] ) => 'panel' !== type ), 'the shared rows as they are: ' + JSON.stringify( before ) );
	const kept = await page.evaluate( () => window.weeline.panel.sharedRows() );
	try {
		// weeline_probe_tracks and weeline_devices are HIDDEN controls (the probe's); weeline_scroll_fx is a switch Elementor shows.
		await page.evaluate( () => window.weeline.panel.sharedRows( ( list ) => list.concat( [ 'weeline_probe_tracks', 'weeline_devices', 'weeline_scroll_fx' ] ) ) );
		const after = await names();
		eq( after.map( ( [ n ] ) => n ), before.map( ( [ n ] ) => n ).concat( [ 'weeline_scroll_fx' ] ), 'only the visible control joined the rows' );
		ok( await page.evaluate( () => 'hidden' === elementor.getContainer( 'a100003' ).settings.controls.weeline_devices.type ), 'and weeline_devices is a hidden control' );
		await panel( 'd.go( "list" );' );
		eq( await page.locator( '.weeline-panel__fld--link' ).count(), 0, 'no "Edit in the panel" link is drawn for a hidden control' );
	} finally {
		await page.evaluate( ( list ) => window.weeline.panel.sharedRows( () => list ), kept );
	}
	eq( await names(), before, 'put back' );
} );

test( 'Spec: a list (devices, N-08) is the array setting — written in the options order, read back, copied and pasted, saved clean, and cleared again', async () => {
	const written = await page.evaluate( ( id ) => window.weeline.spec.write( id, { spec: 1, devices: [ 'tablet', 'desktop', 'tablet', 'nope' ] }, { mode: 'merge' } ), BOX );
	eq( [ written.ok, written.issues.map( ( i ) => i.path + ':' + i.code ) ], [ true, [ 'devices:cleaned' ] ], 'written; what it may not pick is reported' );
	eq( await setting( BOX, 'weeline_devices' ), [ 'desktop', 'tablet' ], 'the setting is the array, in the options order' );
	eq( await spec( 'return s.read( a ).devices;', BOX ), [ 'desktop', 'tablet' ], 'read back as the same array' );

	// The clipboard API, not the panel's Copy button: that one is for elements with an effect.
	await page.evaluate( ( i ) => window.weeline.clipboard.copy( elementor.getContainer( i ) ), BOX );
	const clip = await page.evaluate( () => elementorCommon.storage.get( 'weelineClipboard' ) );
	eq( clip.spec.devices, [ 'desktop', 'tablet' ], 'the clipboard carries devices' );
	await page.evaluate( ( i ) => window.weeline.clipboard.paste( [ elementor.getContainer( i ) ] ), PLAIN );
	await until( ( i ) => elementor.getContainer( i ).settings.get( 'weeline_devices' ).length, 'pasted', PLAIN );
	eq( await setting( PLAIN, 'weeline_devices' ), [ 'desktop', 'tablet' ], 'paste writes the same devices' );

	// Garbage is refused and changes nothing; an empty list is a value.
	const refused = await spec( 'return s.write( a, { spec: 1, devices: "desktop" }, { mode: "merge" } );', BOX );
	eq( [ refused.issues.map( ( i ) => i.path + ':' + i.code ), await setting( BOX, 'weeline_devices' ) ], [ [ 'devices:invalid' ], [ 'desktop', 'tablet' ] ], 'text is refused and the setting stays' );
	await spec( 'return s.write( a, { spec: 1, devices: [] }, { mode: "merge" } );', BOX );
	eq( await setting( BOX, 'weeline_devices' ), [], 'an empty list clears it' );
	await spec( 'return s.write( a, { spec: 1, devices: [ "mobile" ] }, { mode: "merge" } );', BOX );
	await spec( 'return s.write( a, { spec: 1 } );', BOX );
	eq( await setting( BOX, 'weeline_devices' ), [], 'a whole write puts it back to the empty list' );

	// Registered from JavaScript, a list names its options or is not registered.
	eq( await spec( `return [
		s.register( 'probe.list_none', { key: 'weeline_probe_list_none', type: 'list' } ),
		s.register( 'probe.list_empty', { key: 'weeline_probe_list_empty', type: 'list', options: [] } ),
		s.register( 'probe.list_mixed', { key: 'weeline_probe_list_mixed', type: 'list', options: [ 'a', 1 ] } ),
		s.register( 'probe.list_own', { key: 'weeline_probe_list_own', type: 'probe-list', base: 'list' } ),
		s.register( 'probe.list', { key: 'weeline_probe_list', type: 'list', options: [ 'a', 'b', 'a' ], pro: true } ),
	];` ), [ false, false, false, false, true ], 'a list without a non-empty list of strings as options is refused' );
	eq( await spec( `const f = s.describe().fields.find( ( x ) => 'probe.list' === x.path );
		return [ f.base, f.options, f.default, s.validate( { spec: 1, probe: { list: [ 'b', 'x', 'a', 'b' ] } } ).spec.probe.list, s.toSettings( { probe: { list: [ 'b' ] } }, { mode: 'merge' } ), s.fromSettings( { weeline_probe_list: [ 'b', 'a' ] } ).probe.list ];` ),
	[ 'list', [ { value: 'a', label: 'a' }, { value: 'b', label: 'b' } ], [], [ 'a', 'b' ], { weeline_probe_list: [ 'b' ] }, [ 'a', 'b' ] ], 'a registered list: options like an enum’s, cleaned, written and read as the array' );

	// A json part with `store: 'array'` keeps the array in its setting (N-08 widened), read back from either form.
	eq( await spec( `const clips = [ { at: 0.5 }, { at: 1 } ];
		return [
			s.register( 'probe.clips', { key: 'weeline_probe_clips', type: 'json', store: 'array' } ),
			s.register( 'probe.clip_text', { key: 'weeline_probe_clip_text', type: 'json', store: 'yes' } ),
			s.toSettings( { probe: { clips } }, { mode: 'merge' } ),
			s.fromSettings( { weeline_probe_clips: clips } ).probe.clips,
			s.fromSettings( { weeline_probe_clips: '[{"at":2}]' } ).probe.clips,
			s.toSettings( { probe: { clip_text: [ 1 ] } }, { mode: 'merge' } ),
		];` ), [ true, true, { weeline_probe_clips: [ { at: 0.5 }, { at: 1 } ] }, [ { at: 0.5 }, { at: 1 } ], [ { at: 2 } ], { weeline_probe_clip_text: '[1]' } ], 'store "array": the setting is the array; text still reads; another store value keeps JSON text' );
	eq( await spec( `return s.describe().fields.find( ( f ) => 'entrance.tracks' === f.path ).store ?? 'none';` ), 'none', 'a json part without it is text, as before' );

	// Saved: what is invalid goes (the save guard), a valid list stays as stored.
	await setSettings( BOX, { weeline_devices: [ 'mobile', 'gone', 'desktop' ] } );
	await setSettings( PLAIN, { weeline_devices: [ 'tablet' ] } );
	await saveDraft();
	eq( [ stored( BOX ).weeline_devices, stored( PLAIN ).weeline_devices ], [ [ 'desktop', 'mobile' ], [ 'tablet' ] ], 'saved: the invalid list cleaned, the valid one as it was' );
	eq( phpSpec( 'from_settings', stored( BOX ) ).devices, [ 'desktop', 'mobile' ], 'PHP reads the same array' );
	await setSettings( BOX, { weeline_devices: [] } );
	await setSettings( PLAIN, { weeline_devices: [] } );
} );

test( 'Spec: Scroll Effects write the stored settings, read back as written, copy and paste as a Spec, and clear again', async () => {
	const effects = [ { type: 'y', dir: 'down', speed: 6, range: [ 10, 90 ] }, { type: 'blur', dir: 'in-out', speed: 2.5, range: [ 0, 100 ] } ];
	const written = await page.evaluate( ( [ id, list ] ) => window.weeline.spec.write( id, { spec: 1, scroll: { effects: list, relative: 'page' } }, { mode: 'merge' } ), [ BOX, effects ] );
	eq( [ written.ok, written.issues ], [ true, [] ], 'written with no issues' );
	eq(
		await page.evaluate( ( id ) => [ 'weeline_scroll_fx', 'weeline_sfx_y', 'weeline_sfx_y_dir', 'weeline_sfx_y_speed', 'weeline_sfx_y_start_at', 'weeline_sfx_y_end_at', 'weeline_sfx_blur', 'weeline_sfx_blur_dir', 'weeline_sfx_x', 'weeline_sfx_relative' ].map( ( k ) => elementor.getContainer( id ).settings.get( k ) ), BOX ),
		[ 'yes', 'yes', 'down', 6, 90, 10, 'yes', 'in-out', '', 'page' ],
		'the master switch, the rows that are on with their values, the others off'
	);
	eq( await spec( 'return s.read( a ).scroll;', BOX ), { effects, relative: 'page' }, 'read back as written' );

	// The panel's Copy is on for an element whose only motion is a Scroll Effect, and the clipboard holds the list.
	await openPanel( BOX );
	ok( await page.locator( '.weeline-panel__copy' ).isEnabled(), 'Copy is on with only Scroll Effects' );
	await page.locator( '.weeline-panel__copy' ).click();
	const clip = await page.evaluate( () => elementorCommon.storage.get( 'weelineClipboard' ) );
	eq( clip.spec.scroll, { effects, relative: 'page' }, 'the clipboard carries scroll.effects' );

	await spec( 'return s.write( a, { spec: 1, scroll: { effects: null } }, { mode: "merge" } );', BOX );
	eq( [ await setting( BOX, 'weeline_scroll_fx' ), await setting( BOX, 'weeline_sfx_y' ), await setting( BOX, 'weeline_sfx_relative' ) ], [ '', '', 'page' ], 'null switches every row off and leaves Relative to' );

	await page.locator( '.weeline-panel__paste' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_scroll_fx' ), 'pasted back', BOX );
	eq( await spec( 'return s.read( a ).scroll;', BOX ), { effects, relative: 'page' }, 'paste writes the same effects' );

	await spec( 'return s.write( a, { spec: 1 } );', BOX );
	eq( [ await setting( BOX, 'weeline_sfx_relative' ), await setting( BOX, 'weeline_sfx_y_speed' ), await setting( BOX, 'weeline_scroll_fx' ) ], [ 'viewport', 4, '' ], 'a whole write puts everything back to its defaults' );
} );

test( 'Spec: SVG Draw writes the stored settings, read back as written, copies and pastes as a Spec, and clears again', async () => {
	const draw = { on: true, start: 'load', dir: 'in-out', duration: 2.5, delay: 0.5, ease: 'expo', stagger: 0.1, fill: 'fade', once: false, target: '.logo path' };
	const written = await page.evaluate( ( [ id, d ] ) => window.weeline.spec.write( id, { spec: 1, draw: d }, { mode: 'merge' } ), [ DRAW, draw ] );
	eq( [ written.ok, written.issues ], [ true, [] ], 'written with no issues' );
	eq(
		await page.evaluate( ( id ) => [ 'weeline_draw', 'weeline_draw_start', 'weeline_draw_dir', 'weeline_draw_duration', 'weeline_draw_delay', 'weeline_draw_ease', 'weeline_draw_stagger', 'weeline_draw_fill', 'weeline_draw_once', 'weeline_draw_target' ].map( ( k ) => elementor.getContainer( id ).settings.get( k ) ), DRAW ),
		[ 'yes', 'load', 'in-out', 2.5, 0.5, 'expo', 0.1, 'fade', '', '.logo path' ],
		'every stored key'
	);
	eq( await spec( 'return s.read( a ).draw;', DRAW ), draw, 'read back as written' );
	// The same Spec as PHP reads from the same settings.
	const settings = await page.evaluate( ( i ) => elementor.getContainer( i ).settings.toJSON( { remove: [ 'default' ] } ), DRAW );
	eq( ordered( ( await spec( 'return s.read( a );', DRAW ) ).draw ), ordered( phpSpec( 'from_settings', settings ).draw ), 'JavaScript and PHP read the same draw' );
	// A bad value is cleaned the way PHP cleans it: numbers clamped, the selector capped at 120.
	const bad = await spec( 'return s.validate( a );', { spec: 1, draw: { on: true, duration: 50, target: 'a;b ' + 'z'.repeat( 200 ) } } );
	eq( [ bad.spec.draw.duration, bad.spec.draw.target.length, bad.spec.draw.target.startsWith( 'ab ' ) ], [ 10, 120, true ], 'clamped and capped' );
	eq( ordered( bad ), ordered( phpSpec( 'validate', { spec: 1, draw: { on: true, duration: 50, target: 'a;b ' + 'z'.repeat( 200 ) } } ) ), 'the same as PHP, issues included' );

	// Copy is on for an element whose only motion is Draw, and the clipboard holds it.
	await openPanel( DRAW );
	ok( await page.locator( '.weeline-panel__copy' ).isEnabled(), 'Copy is on with only SVG Draw' );
	await page.locator( '.weeline-panel__copy' ).click();
	const clip = await page.evaluate( () => elementorCommon.storage.get( 'weelineClipboard' ) );
	eq( clip.spec.draw, draw, 'the clipboard carries draw' );
	ok( await page.evaluate( ( i ) => window.weeline.clipboard.has() && true, DRAW ), 'and Paste has something' );

	// Paste on another element writes the same draw.
	await openPanel( PLAIN );
	await page.locator( '.weeline-panel__paste' ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_draw' ), 'pasted', PLAIN );
	eq( await spec( 'return s.read( a ).draw;', PLAIN ), draw, 'paste writes the same draw' );

	// Remove effects (the panel's, through the menu's clipboard API) takes it off an element that has nothing else.
	eq( await page.evaluate( () => typeof window.weeline.clipboard.reset ), 'function', 'the clipboard can reset' );
	await page.evaluate( ( i ) => window.weeline.clipboard.reset( [ elementor.getContainer( i ) ] ), PLAIN );
	await until( ( i ) => '' === elementor.getContainer( i ).settings.get( 'weeline_draw' ), 'removed', PLAIN );
	eq( await spec( 'return s.read( a );', PLAIN ), { spec: 1, element: PLAIN }, 'an empty Spec again' );

	// Clearing: null switches it off and keeps nothing else changed; a whole write puts every key back.
	await spec( 'return s.write( a, { spec: 1, draw: { on: false } }, { mode: "merge" } );', DRAW );
	eq( await setting( DRAW, 'weeline_draw' ), '', 'on: false switches it off' );
	eq( await setting( DRAW, 'weeline_draw_dir' ), 'in-out', 'and keeps the rest' );
	await spec( 'return s.write( a, { spec: 1 } );', DRAW );
	eq( [ await setting( DRAW, 'weeline_draw_dir' ), await setting( DRAW, 'weeline_draw_duration' ), await setting( DRAW, 'weeline_draw_once' ), await setting( DRAW, 'weeline_draw_target' ) ], [ 'in', 1.5, 'yes', '' ], 'a whole write puts everything back to its defaults' );
} );

test( 'Spec: the save guard strips an invalid value written behind the API’s back, and keeps every valid one', async () => {
	// Live Preview off: the canvas would try the bad selector (and say so in the console).
	await setSettings( HEAD, { weeline_editor_preview: '' } );
	await setSettings( HEAD, {
		weeline_duration: 99,
		weeline_selector: '<script>alert(1)</script>.x',
		weeline_ease: '<img src=x onerror=alert(1)>',
		weeline_effect: 'blur-in',
		weeline_position: '<',
		weeline_loop_shine: 'url(javascript:alert(1))',
	} );
	await saveDraft();
	const s = stored( HEAD );
	eq( [ s.weeline_duration, s.weeline_selector, s.weeline_ease, s.weeline_loop_shine ], [ 5, '.x', undefined, undefined ], 'out of range clamped, script and tags gone, a value that is not a plain word removed' );
	eq( [ s.weeline_type, s.weeline_effect, s.weeline_position ], [ 'reveal', 'blur-in', '<' ], 'valid values stored as they were' );
} );

test( 'Spec: the assistant’s slots — a view named "assistant" can be registered, panel.go() opens a registered view, head and drawer sections exist', async () => {
	await openPanel( HEAD );
	await page.evaluate( () => window.weeline.panel.go( 'probe' ) );
	eq( await view(), 'probe', 'go() opens a registered view' );
	await page.evaluate( () => window.weeline.panel.go( 'nope' ) );
	eq( await view(), 'probe', 'an unknown view is ignored' );
	await page.evaluate( () => window.weeline.panel.go( 'list' ) );
	eq( await view(), 'list', 'and back to the list' );
	ok( await page.evaluate( () => !! document.querySelector( '.weeline-panel .probe-open' ) ), 'the head (toolbar) section holds the probe’s button' );
	eq( await page.evaluate( () => [ 'registerView', 'registerSection', 'go' ].map( ( k ) => typeof window.weeline.panel[ k ] ) ), [ 'function', 'function', 'function' ], 'the slots' );
} );

test( 'Spec: the panel’s and the dock’s clipboards carry a Spec', async () => {
	await openPanel( BTN );
	await page.locator( '.weeline-panel__copy' ).click();
	const clip = await page.evaluate( () => elementorCommon.storage.get( 'weelineClipboard' ) );
	eq( clip, { type: 'weeline-motion', spec: { spec: 1, entrance: { type: 'reveal', effect: 'blur-in' } } }, 'the panel’s clipboard' );
	await openDock();
	await pause( 600 );
	await page.locator( `.weeline-dock__line[data-id="${ DC }"] .weeline-dock__bar--loop` ).click( { button: 'right', position: { x: 100, y: 10 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Copy Then Loop' } ).click();
	const part = await page.evaluate( () => JSON.parse( localStorage.getItem( 'weelineDockClipboard' ) ) );
	eq( [ part.part, part.spec ], [ 'loop', { spec: 1, loop: { on: true } } ], 'the dock’s Then Loop' );
	await page.locator( `.weeline-dock__line[data-id="${ DA }"] .weeline-dock__bar--in` ).click( { button: 'right', position: { x: 20, y: 10 } } );
	await page.locator( '.weeline-dock-menu__item', { hasText: 'Paste Then Loop' } ).click();
	await until( ( i ) => 'yes' === elementor.getContainer( i ).settings.get( 'weeline_loop_on' ), 'A has C’s loop', DA );
	eq( await setting( DA, 'weeline_type' ), 'reveal', 'and keeps its entrance' );
} );

// Last: these register sections that stay for the rest of the run.
test( 'Probe seams (Q-062): on() hears open, select, change and close; the function it returns stops it', async () => {
	await page.evaluate( () => {
		window.__heard = [];
		window.__off = [ 'open', 'select', 'change', 'close' ].map( ( e ) => window.weeline.panel.on( e, ( c ) => window.__heard.push( e + ( c?.id ? ':' + c.id : '' ) ) ) );
	} );
	try {
		await openPanel( HEAD );
		await setSettings( HEAD, { weeline_duration: 1.3 } );
		await until( () => window.__heard.some( ( h ) => h.startsWith( 'change' ) ), 'a change heard' );
		await page.evaluate( () => window.weeline.panel.close() );
		await until( () => window.__heard.includes( 'close' ), 'the close heard' );
		const heard = await page.evaluate( () => window.__heard );
		ok( heard.includes( 'open' ), 'open: ' + heard.join( ', ' ) );
		ok( heard.includes( 'select:' + 'a100002' ), 'select, with the element: ' + heard.join( ', ' ) );
		ok( heard.includes( 'change:' + 'a100002' ), 'change, with the element: ' + heard.join( ', ' ) );
		await page.evaluate( () => {
			window.__off.forEach( ( off ) => off() );
			window.__heard = [];
		} );
		await openPanel( HEAD );
		await page.evaluate( () => window.weeline.panel.close() );
		eq( await page.evaluate( () => window.__heard ), [], 'nothing heard once taken back' );
		// A listener that throws is reported and the others still run.
		await page.evaluate( () => {
			window.__off = [ window.weeline.panel.on( 'open', () => { throw new Error( 'probe listener' ); } ), window.weeline.panel.on( 'open', () => window.__heard.push( 'second' ) ) ];
		} );
		const errorsBefore = errors.length;
		await openPanel( HEAD );
		eq( await page.evaluate( () => window.__heard ), [ 'second' ], 'the next listener still runs' );
		ok( errors.slice( errorsBefore ).some( ( e ) => /a panel "open" listener failed/.test( e ) ), 'the failure is reported' );
		errors.length = errorsBefore;
	} finally {
		await page.evaluate( () => ( window.__off || [] ).forEach( ( off ) => off() ) );
	}
} );

test( 'Probe seams (Q-062): registerRoute writes a row with no control; registerEase opens an easing that is its own data', async () => {
	await page.evaluate( () => {
		window.__routed = [];
		window.weeline.panel.registerRoute( '@probe-route', {
			set: ( c, name, value ) => window.__routed.push( [ 'set', c.id, name, value ] ),
			setNumber: ( c, name, value ) => window.__routed.push( [ 'number', c.id, name, value ] ),
		} );
		window.__eased = [];
		window.__easeNow = 'sharp';
		window.weeline.panel.registerEase( 'probe-owner', {
			value: () => window.__easeNow,
			set: ( c, key, value ) => {
				window.__eased.push( [ c.id, key, value ] );
				window.__easeNow = value;
			},
			duration: () => 1.2,
		} );
	} );
	await openPanel( HEAD );
	await panel( 'd.set( { name: "@probe-route-a" }, "on" ); d.setNumber( { name: "@probe-route-b", type: "number" }, "4.5" );' );
	eq( await page.evaluate( () => window.__routed ), [ [ 'set', 'a100002', '@probe-route-a', 'on' ], [ 'number', 'a100002', '@probe-route-b', 4.5 ] ], 'both writes went to the route, with the element, the row and the value' );
	eq( await setting( HEAD, '@probe-route-a' ), undefined, 'nothing written to the element' );

	await panel( 'd.openEase( "probe-owner:ease" );' );
	await until( () => 'ease' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the easing view' );
	eq( await panel( 'return d.easeValue;' ), 'sharp', 'it reads the owner’s value' );
	eq( await panel( 'return d.rideSeconds;' ), 1.2, 'and its duration' );
	await panel( 'd.setEase( "smooth" );' );
	eq( await page.evaluate( () => window.__eased ), [ [ 'a100002', 'ease', 'smooth' ] ], 'a pick goes to the owner’s set()' );
	eq( await setting( HEAD, 'weeline_ease' ), '', 'the element’s own easing is untouched' );
} );

test( 'Probe seams (Q-062): sections registered for list, ease and drawer show in their places', async () => {
	const warnings = [];
	const listen = ( m ) => 'warning' === m.type() && warnings.push( m.text() );
	page.on( 'console', listen );
	await page.evaluate( () => {
		const p = window.weeline.panel;
		p.registerSection( 'list', { template: '<p class="probe-sec-list" x-text="probeSecWords"></p>', data: () => ( { probeSecWords: 'in the list' } ) } );
		p.registerSection( 'ease', { template: '<p class="probe-sec-ease">under the easings</p>' } );
		p.registerSection( 'drawer', { template: '<aside class="probe-sec-drawer">a drawer</aside>' } );
	} );
	page.off( 'console', listen );
	ok( warnings.some( ( w ) => /registered after the Motion panel was built/.test( w ) ), 'registered late: it warned and rebuilt' );
	await openPanel( HEAD );
	eq( ( await page.locator( '.weeline-panel .probe-sec-list' ).textContent() ).trim(), 'in the list', 'the list section, with its own data' );
	ok( await page.locator( '.weeline-panel .probe-sec-drawer' ).count() === 1, 'the drawer section' );
	await openPanel( HEAD, 'appear' );
	await page.locator( '.weeline-panel__row', { hasText: 'Easing' } ).locator( '.weeline-panel__btn--box' ).click();
	await until( () => 'ease' === Alpine.$data( document.querySelector( '.weeline-panel' ) ).view, 'the easing view' );
	ok( await page.locator( '.weeline-panel .probe-sec-ease' ).isVisible(), 'the ease section, in the easing view' );
} );

// ── Screenshots for a person to look at (only with --shots) ─────────────────

if ( SHOTS ) {
	test( 'Screens: the editor with the panel open, light and dark', async () => {
		for ( const theme of [ 'light', 'dark' ] ) {
			await setTheme( theme );
			await openPanel( HEAD );
			await panel( 'd.go( "list" );' );
			await page.evaluate( () => {
				const r = document.querySelector( '.weeline-panel' );
				r.style.left = ( innerWidth - 360 ) + 'px';
				r.style.top = '70px';
			} );
			await pause( 400 );
			await page.screenshot( { path: path.join( SHOTS, `editor-${ theme }.png` ) } );
			await shot( 'panel-list', '.weeline-panel' );
			await panel( 'd.edit( "appear" );' );
			await pause( 300 );
			await shot( 'panel-edit', '.weeline-panel' );
			await panel( 'd.go( "add" );' );
			await pause( 300 );
			await shot( 'panel-add', '.weeline-panel' );
			await page.locator( '.weeline-panel__teaser .weeline-panel__pick', { hasText: 'Scroll Pin' } ).click( FORCE );
			await page.locator( '.weeline-panel__teaser-body' ).scrollIntoViewIfNeeded();
			await pause( 300 );
			await shot( 'panel-teaser', '.weeline-panel' );
			await panel( 'd.edit( "appear" ); d.openEase( "weeline_ease" );' );
			await pause( 600 );
			await shot( 'panel-ease', '.weeline-panel' );
			await page.evaluate( () => window.weeline.panel.close() );
		}
	} );
}

if ( SHOTS ) {
	test( 'Screens: the Timeline dock open, light and dark', async () => {
		for ( const theme of [ 'light', 'dark' ] ) {
			await setTheme( theme );
			await openDock( DB );
			await page.evaluate( () => window.weeline.panel.close?.() );
			await page.evaluate( () => window.weeline.dock.open() );
			await until( () => ! document.querySelector( '.weeline-dock' ).hidden, 'the dock' );
			await until( ( i ) => document.querySelector( `.weeline-dock__line[data-id="${ i }"]` ), 'the rows', DB );
			await page.evaluate( () => window.weeline.dock.seekTo( 1.05 ) );
			await pause( 900 );
			await page.screenshot( { path: path.join( SHOTS, `dock-editor-${ theme }.png` ) } );
			const box = await page.locator( '.weeline-dock' ).boundingBox();
			await page.screenshot( { path: path.join( SHOTS, `dock-${ theme }.png` ), clip: { x: box.x, y: box.y, width: box.width, height: box.height } } );
			await page.locator( `.weeline-dock__line[data-id="${ DA }"] .weeline-dock__bar-ease` ).click();
			await pause( 300 );
			const pop = await page.locator( '.weeline-dock-ease' ).boundingBox();
			if ( pop ) await page.screenshot( { path: path.join( SHOTS, `dock-easing-${ theme }.png` ), clip: { x: Math.max( 0, pop.x - 20 ), y: Math.max( 0, pop.y - 20 ), width: pop.width + 40, height: pop.height + 90 } } );
			await page.keyboard.press( 'Escape' );
			await page.locator( `.weeline-dock__line[data-id="${ DB }"] .weeline-dock__bar--in` ).click( { button: 'right' } );
			await pause( 300 );
			const menu = await page.locator( '.weeline-dock-menu' ).boundingBox();
			if ( menu ) await page.screenshot( { path: path.join( SHOTS, `dock-menu-${ theme }.png` ), clip: { x: Math.max( 0, menu.x - 20 ), y: Math.max( 0, menu.y - 20 ), width: menu.width + 40, height: menu.height + 40 } } );
			await page.keyboard.press( 'Escape' );
		}
	} );
}

if ( SHOTS ) {
	test( 'Screens: the Timeline dock editing, light and dark — dragging with a guide, markers, the A–B range', async () => {
		const dir = path.join( SHOTS, 'dock' );
		fs.mkdirSync( dir, { recursive: true } );
		for ( const theme of [ 'light', 'dark' ] ) {
			await setTheme( theme );
			await setSettings( DOCK, { weeline_timeline_markers: '[{"t":1.03,"name":"Beat"},{"t":2.2,"name":"Outro"}]' } );
			await openDock( DB );
			await until( () => document.querySelectorAll( '.weeline-dock__marker' ).length === 2, 'the markers' );
			await page.evaluate( () => window.weeline.dock.seekTo( 0 ) );
			await pause( 500 );
			const clip = async ( name ) => {
				const box = await page.locator( '.weeline-dock' ).boundingBox();
				await page.screenshot( { path: path.join( dir, `${ name }-${ theme }.png` ), clip: { x: box.x, y: box.y, width: box.width, height: box.height } } );
			};

			// Dragging B towards the marker: the guide and the tooltip.
			const b = await barBox( DB );
			await dragFrom( b.x + 20, b.y + b.height / 2, 28, { release: false } );
			await pause( 200 );
			await clip( 'drag-guide' );
			await page.mouse.up();
			await pause( 600 );

			// Markers.
			await clip( 'markers' );

			// The A-B range.
			const from = await rulerAt( 0.5 );
			const to = await rulerAt( 1.6 );
			await page.keyboard.down( 'Shift' );
			await page.mouse.move( from.x, from.y );
			await page.mouse.down();
			await page.mouse.move( to.x, to.y, { steps: 8 } );
			await page.mouse.up();
			await page.keyboard.up( 'Shift' );
			await pause( 400 );
			await clip( 'range' );
			await page.locator( '.weeline-dock__ab' ).click();

			// Several rows picked: the footer's tools.
			const a = await barBox( DA );
			const c = await barBox( DC );
			await page.keyboard.down( 'Shift' );
			await page.mouse.click( a.x + 20, a.y + a.height / 2 );
			await page.mouse.click( c.x + 20, c.y + c.height / 2 );
			await page.keyboard.up( 'Shift' );
			await pause( 400 );
			await clip( 'picked' );
			await page.keyboard.press( 'Escape' );
			await setSettings( DOCK, { weeline_timeline_markers: '' } );
			await load();
		}
	} );
}

// ── run ──────────────────────────────────────────────────────────────────────

const PROBE_LINK = path.join( WP_PATH, 'wp-content/plugins/weeline-pro-probe' );

function probeOn() {
	if ( ! fs.existsSync( PROBE_LINK ) ) fs.symlinkSync( path.join( HERE, 'pro-probe' ), PROBE_LINK );
	wp( 'plugin', 'activate', 'weeline-pro-probe' );
}

function probeOff() {
	try {
		wp( 'plugin', 'deactivate', 'weeline-pro-probe' );
	} catch ( e ) { /* not active */ }
	try {
		fs.unlinkSync( PROBE_LINK );
	} catch ( e ) { /* gone */ }
	try {
		wp( 'option', 'delete', 'weeline_probe_hide_teasers' );
	} catch ( e ) { /* none */ }
}

// ── Leave the site as it was ────────────────────────────────────────────────
// Every test sets Elementor's UI theme (user meta `elementor_preferences`), and the run may
// touch other per-user state. Before anything changes, user 1's meta and the options are
// read; at the end every user-1 meta key the run changed or added goes back (added ones are
// deleted; session_tokens is the harness's own and is left to it), and options that changed
// are only REPORTED (the owner decides). Runs from the process exit hook, so it covers a
// normal end, a failure, SIGINT/SIGTERM (the harness exits, which fires 'exit') and an
// uncaught exception.
const metaRows = () => JSON.parse( wp( 'user', 'meta', 'list', '1', '--format=json' ) ).filter( ( r ) => 'session_tokens' !== r.meta_key );
const optionRows = () => JSON.parse( wp( 'option', 'list', '--no-transients', '--format=json' ) );
const metaBefore = metaRows();
const optionsBefore = optionRows();
if ( process.env.WEELINE_STATE_DUMP ) fs.writeFileSync( process.env.WEELINE_STATE_DUMP, JSON.stringify( { metaBefore, optionsBefore } ) );

function restoreMeta() {
	const now = metaRows();
	const group = ( rows ) => rows.reduce( ( m, r ) => m.set( r.meta_key, [ ...( m.get( r.meta_key ) || [] ), r.meta_value ] ), new Map() );
	const was = group( metaBefore );
	const is = group( now );
	const fix = [];
	for ( const [ key, values ] of is ) if ( ! was.has( key ) || JSON.stringify( was.get( key ) ) !== JSON.stringify( values ) ) fix.push( key );
	for ( const key of was.keys() ) if ( ! is.has( key ) ) fix.push( key );
	if ( ! fix.length ) return [];
	const file = path.join( fs.mkdtempSync( path.join( os.tmpdir(), 'weeline-meta-' ) ), 'meta.json' );
	try {
		fs.writeFileSync( file, JSON.stringify( fix.map( ( key ) => ( { key, values: was.get( key ) || [] } ) ) ) );
		wp( 'eval', `global $wpdb; foreach ( json_decode( file_get_contents( ${ JSON.stringify( file ) } ), true ) as $m ) { $wpdb->delete( $wpdb->usermeta, array( 'user_id' => 1, 'meta_key' => $m['key'] ) ); foreach ( $m['values'] as $v ) { $wpdb->insert( $wpdb->usermeta, array( 'user_id' => 1, 'meta_key' => $m['key'], 'meta_value' => $v ) ); } } wp_cache_delete( 1, 'user_meta' ); echo 'ok';` );
	} finally {
		fs.rmSync( path.dirname( file ), { recursive: true, force: true } );
	}
	return fix;
}

function optionDiff() {
	const was = new Map( optionsBefore.map( ( o ) => [ o.option_name, o.option_value ] ) );
	const is = new Map( optionRows().map( ( o ) => [ o.option_name, o.option_value ] ) );
	const out = [];
	for ( const [ k, v ] of is ) if ( ! was.has( k ) ) out.push( { option: k, change: 'added', after: String( v ).slice( 0, 300 ) } );
	else if ( was.get( k ) !== v ) out.push( { option: k, change: 'changed', before: String( was.get( k ) ).slice( 0, 300 ), after: String( v ).slice( 0, 300 ) } );
	for ( const [ k, v ] of was ) if ( ! is.has( k ) ) out.push( { option: k, change: 'removed', before: String( v ).slice( 0, 300 ) } );
	return out;
}

let tidied = false;
function tidy() {
	if ( tidied ) return;
	tidied = true;
	const step = ( name, fn ) => { try { fn(); } catch ( e ) { console.error( `cleanup: ${ name }: ${ String( e.message ).split( '\n' )[ 0 ] }` ); } };
	step( 'pages', () => {
		for ( const id of [ pageId, parityId ] ) if ( id ) { try { wp( 'post', 'delete', String( id ), '--force' ); } catch ( e ) { /* gone */ } }
	} );
	step( 'probe', probeOff );
	step( 'lib (session)', cleanup );
	step( 'user 1 meta', () => {
		const fixed = restoreMeta();
		console.log( fixed.length ? `restored user 1 meta: ${ fixed.join( ', ' ) }` : 'user 1 meta: unchanged' );
	} );
	step( 'options report', () => {
		const diff = optionDiff();
		if ( ! diff.length ) return console.log( 'options: unchanged' );
		const file = path.join( ROOT_OUT, 'editor-option-diff.json' );
		fs.mkdirSync( ROOT_OUT, { recursive: true } );
		fs.writeFileSync( file, JSON.stringify( diff, null, 1 ) );
		console.log( `OPTIONS CHANGED (not restored; full diff in ${ file }):` );
		diff.forEach( ( d ) => console.log( `  ${ d.change.padEnd( 7 ) } ${ d.option }` ) );
	} );
}
process.on( 'exit', tidy );
process.on( 'uncaughtException', ( e ) => { console.error( e && e.stack || e ); process.exit( 1 ); } );
process.on( 'unhandledRejection', ( e ) => { console.error( e && e.stack || e ); process.exit( 1 ); } );

try {
	probeOn();
	pageId = Number( wp( 'post', 'create', '--post_type=page', '--post_status=draft', '--post_title=Weeline editor tests (temporary)', '--porcelain' ) );
	wp( 'post', 'meta', 'update', String( pageId ), '_elementor_edit_mode', 'builder' );
	wp( 'post', 'meta', 'update', String( pageId ), '_elementor_template_type', 'wp-page' );
	// Elementor Canvas: no theme header or page title above the fixture, so the
	// elements (and the panel beside them) sit where the tests expect with any
	// theme; under Twenty Twenty-Five's big title the Add list opened past the
	// window (Q-100).
	wp( 'post', 'meta', 'update', String( pageId ), '_wp_page_template', 'elementor_canvas' );
	wp( 'post', 'meta', 'update', String( pageId ), '_elementor_data', JSON.stringify( FIXTURE ) );
	parityId = Number( wp( 'post', 'create', '--post_type=page', '--post_status=draft', '--post_title=Weeline parity cases (temporary)', '--porcelain' ) );
	wp( 'post', 'meta', 'update', String( parityId ), '_elementor_edit_mode', 'builder' );
	wp( 'post', 'meta', 'update', String( parityId ), '_elementor_template_type', 'wp-page' );
	wp( 'post', 'meta', 'update', String( parityId ), '_elementor_data', JSON.stringify( PARITY ) );
} catch ( e ) {
	console.error( e.stack || e );
	process.exit( 1 );
}

const browser = await launch();
// WEELINE_DSF=2 for sharp screenshots (--shots); the tests themselves run at 1.
ctx = await browser.newContext( { viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number( process.env.WEELINE_DSF || 1 ) } );
page = await ctx.newPage();
const errors = [];
// Elementor's own React development warnings and blocked outside requests are not ours.
const noise = /favicon|net::ERR|Failed to load resource|Warning: |JQMIGRATE|is hard deprecated|is soft deprecated/;
page.on( 'pageerror', ( e ) => errors.push( e.message ) );
page.on( 'console', ( m ) => {
	if ( 'error' === m.type() && ! noise.test( m.text() ) ) errors.push( m.text() );
} );
if ( SHOTS ) fs.mkdirSync( SHOTS, { recursive: true } );

let failed = 0;
let ran = 0;
try {
	await login( ctx );

	await openEditor();
	await load();
	await pause( 1500 );

	for ( const t of tests ) {
		if ( filters.length && ! filters.some( ( f ) => t.name.toLowerCase().includes( f.toLowerCase() ) ) ) continue;
		ran++;
		errors.length = 0;
		try {
			await setTheme( 'dark' );
			let timer;
			await Promise.race( [ t.fn(), new Promise( ( _, reject ) => {
				timer = setTimeout( () => reject( new Fail( 'the test took over 3 minutes' ) ), 180000 );
			} ) ] ).finally( () => clearTimeout( timer ) );
			ok( ! errors.length, 'errors in the page: ' + errors.join( ' | ' ).slice( 0, 400 ) );
			console.log( `  ok    ${ t.name }` );
		} catch ( e ) {
			failed++;
			if ( SHOTS ) await page.screenshot( { path: path.join( SHOTS, `FAIL-${ t.name.replace( /[^a-z0-9]+/gi, '-' ).slice( 0, 60 ) }.png` ) } ).catch( () => {} );
			console.log( `  FAIL  ${ t.name }\n        ${ e instanceof Fail ? e.message : e.stack.split( '\n' ).slice( 0, 14 ).join( '\n        ' ) }` );
		}
		await reset().catch( () => {} );
	}
} finally {
	await browser.close();
	tidy();
}

console.log( failed ? `\n${ failed } of ${ ran } failed` : `\nall ${ ran } passed` );
process.exit( failed ? 1 : 0 );
