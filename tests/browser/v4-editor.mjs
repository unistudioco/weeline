#!/usr/bin/env node
/**
 * Elementor V4 (atomic) elements in the editor (Q-105b): the Motion panel, the
 * right-click menu, the clipboard, the Spec API, the canvas, the Timeline dock
 * and the conflicts lines work on a V4 element as they do on a classic one, and
 * what the editor saves is what the page plays.
 *
 *     node tests/browser/v4-editor.mjs   # ~1 min; exits 1 on any failure
 *
 * Needs a site with Elementor's atomic elements, WP-CLI and Playwright (see
 * tests/browser/lib.mjs). Makes one throw-away draft page and deletes it at the end.
 *
 * A V4 element keeps its motion in one prop, `weeline` (a Motion Spec node);
 * the editor reads and writes it as the classic settings it stands for
 * (assets/src/js/editor/atomic.js).
 */
import os from 'node:os';
import path from 'node:path';
import { SITE, launch, login, tempPage, cleanup, trackFile, wp } from './lib.mjs';

let failed = 0;
const ok = ( cond, what, extra = '' ) => {
	console.log( ( cond ? '  ok    ' : '  FAIL  ' ) + what + ( cond ? '' : ' ' + extra ) );
	if ( ! cond ) failed++;
};
const info = ( s ) => console.log( '  ..    ' + s );

const prop = ( node ) => ( { weeline: { $$type: 'weeline-spec', value: Object.assign( { spec: 1 }, node ) } } );
const v4h = ( id, title, node ) => ( {
	id, elType: 'widget', widgetType: 'e-heading', isInner: false, elements: [],
	settings: Object.assign( { title: { $$type: 'escaped-html', value: title } }, node ? prop( node ) : {} ),
} );
const v4box = ( id, node, elements ) => ( { id, elType: 'e-div-block', isInner: false, settings: node ? prop( node ) : {}, elements } );
const classic = ( id, title, settings ) => ( { id, elType: 'widget', widgetType: 'heading', isInner: false, settings: Object.assign( { title }, settings ), elements: [] } );
const reveal = ( effect, o = {} ) => ( { entrance: Object.assign( { type: 'reveal', effect }, o ) } );

const V4 = 'b4e0001'; // V4 heading: Reveal, Fade Up
const PLAIN = 'b4e0002'; // V4 heading: no motion
const CL = 'b4e0003'; // classic heading: Reveal, Clip, 1.2s
const BOX = 'b4e0004'; // V4 Div Block: a Timeline
const K1 = 'b4e0005';
const K2 = 'b4e0006';
const WRAP = 'b4e0007'; // a classic container around the first three
const SPLIT = 'b4e0008'; // V4 heading: Split Text by word (edited while selected)

const supported = wp( 'eval', 'echo \\Weeline\\Elementor\\Atomic\\Module::is_supported() ? "yes" : "no";' ).trim().endsWith( 'yes' );
if ( ! supported ) {
	console.log( '  skipped: this Elementor has no atomic API' );
	process.exit( 0 );
}

const pg = tempPage( [
	{ id: WRAP, elType: 'container', isInner: false, settings: {}, elements: [
		v4h( V4, 'V4 heading', reveal( 'fade-up' ) ),
		v4h( PLAIN, 'Plain V4 heading' ),
		classic( CL, 'Classic heading', { weeline_type: 'reveal', weeline_effect: 'clip', weeline_duration: 1.2 } ),
		v4h( SPLIT, 'Split by word heading', { entrance: { type: 'split', split: { by: 'words' }, effect: 'fade-up' } } ),
	] },
	v4box( BOX, { entrance: { type: 'timeline' } }, [
		v4h( K1, 'First', reveal( 'fade', { duration: 1 } ) ),
		v4h( K2, 'Second', reveal( 'fade', { duration: 1 } ) ),
	] ),
], 'Weeline V4 editor test' );

const browser = await launch();
try {
	const ctx = await browser.newContext( { viewport: { width: 1440, height: 900 } } );
	await login( ctx );
	const page = await ctx.newPage();
	const errors = [];
	page.on( 'pageerror', ( e ) => errors.push( e.message ) );
	page.on( 'console', ( m ) => 'error' === m.type() && ! /favicon|Failed to load resource/.test( m.text() ) && errors.push( m.text() ) );

	await page.goto( `${ SITE }/wp-admin/post.php?post=${ pg.id }&action=elementor` );
	await page.frameLocator( '#elementor-preview-iframe' ).locator( `[data-id="${ V4 }"]` ).waitFor( { timeout: 60000 } );
	await page.waitForFunction( () => window.weeline?.atomic && window.elementor?.getContainer, null, { timeout: 30000 } );
	await page.waitForTimeout( 1500 );
	const frame = page.frames().find( ( f ) => f.url().includes( 'elementor-preview' ) );
	const pause = ( ms ) => page.waitForTimeout( ms );
	const ev = ( fn, arg ) => page.evaluate( fn, arg );
	const empty = ( v ) => ! v || ! Object.keys( v ).some( ( k ) => 'spec' !== k );
	const propOf = ( id ) => ev( ( i ) => elementor.getContainer( i ).settings.get( 'weeline' )?.value ?? null, id );
	// A V4 widget's editor wrapper is `display: contents`: its motion is on the element inside.
	const node = ( id ) => `[data-id="${ id }"] > [data-interaction-id], [data-id="${ id }"][data-interaction-id]`;
	const canvasAttrs = ( id ) => frame.evaluate( ( sel ) => {
		const el = document.querySelector( sel );
		return el ? Object.fromEntries( [ ...el.attributes ].filter( ( a ) => a.name.startsWith( 'data-weeline' ) ).map( ( a ) => [ a.name, a.value ] ) ) : null;
	}, node( id ) );
	// Elementor closes a settings step on a debounce (about 800 ms): undo after it, as a person would.
	const undo = async () => {
		await pause( 1100 );
		await ev( () => $e.run( 'document/history/undo' ) );
		await pause( 600 );
	};

	console.log( 'Reading' );
	const r = await ev( ( [ v4, cl ] ) => {
		const c = elementor.getContainer( v4 );
		return {
			atomic: weeline.atomic.is( c ),
			classicAtomic: weeline.atomic.is( elementor.getContainer( cl ) ),
			controls: Object.keys( weeline.editor.controlsOf( c ) ).length,
			type: weeline.editor.get( c, 'weeline_type' ),
			effect: weeline.editor.get( c, 'weeline_effect' ),
			duration: weeline.editor.get( c, 'weeline_duration' ),
		};
	}, [ V4, CL ] );
	ok( r.atomic && ! r.classicAtomic, 'a V4 heading is atomic, a classic one is not' );
	ok( r.controls > 100, `a V4 heading gets the classic Weeline controls (${ r.controls })` );
	ok( 'reveal' === r.type && 'fade-up' === r.effect, 'its prop reads as the classic settings', JSON.stringify( r ) );
	ok( Number( r.duration ) > 0, `a setting it leaves out reads as its default (duration ${ r.duration })` );
	const tl = await ev( ( b ) => weeline.spec.read( b ), BOX );
	ok( 'timeline' === tl?.entrance?.type && 2 === tl.children?.length, 'spec.read() of a V4 Div Block: a Timeline with its two children', JSON.stringify( tl ) );

	console.log( 'Right-click menu' );
	for ( const [ id, what ] of [ [ V4, 'a V4 heading' ], [ BOX, 'a V4 Div Block' ] ] ) {
		await frame.locator( node( id ) ).first().click( { button: 'right', position: { x: 10, y: 5 } } );
		await pause( 500 );
		const items = await ev( () => [ ...document.querySelectorAll( '.elementor-context-menu-list__item' ) ].filter( ( e ) => e.offsetParent ).map( ( e ) => e.textContent.trim() ) );
		ok( items.some( ( t ) => /Edit motion effect/.test( t ) ) && items.some( ( t ) => /More motion actions/.test( t ) ), `${ what }: Weeline's group in the menu`, JSON.stringify( items ) );
		await page.locator( '.elementor-context-menu-list__item-weeline_more:visible' ).first().click();
		const more = await ev( () => [ ...document.querySelectorAll( '.weeline-dock-menu button' ) ].filter( ( b ) => ! b.disabled ).map( ( b ) => b.textContent.trim() ) );
		ok( more.some( ( t ) => /Copy effects/.test( t ) ) && more.some( ( t ) => /Remove effects/.test( t ) ), `${ what }: the rest behind "More motion actions…"`, JSON.stringify( more ) );
		await page.keyboard.press( 'Escape' );
		await pause( 200 );
	}
	await frame.locator( node( PLAIN ) ).first().click( { button: 'right', position: { x: 10, y: 5 } } );
	await pause( 500 );
	const plainItems = await ev( () => [ ...document.querySelectorAll( '.elementor-context-menu-list__item' ) ].filter( ( e ) => e.offsetParent ).map( ( e ) => e.textContent.trim() ) );
	ok( plainItems.some( ( t ) => /Add motion effect/.test( t ) ), 'a V4 heading with no motion: "Add motion effect"', JSON.stringify( plainItems ) );

	console.log( 'Elementor’s panel' );
	await page.keyboard.press( 'Escape' );
	await frame.locator( node( V4 ) ).first().click();
	await page.locator( '#elementor-panel', { hasText: 'Weeline Motion' } ).waitFor( { timeout: 15000 } );
	await page.locator( '#elementor-panel' ).getByText( 'Weeline Motion', { exact: true } ).click();
	const button = page.locator( '#elementor-panel a[href="#weeline-motion"]' );
	await button.waitFor( { timeout: 15000 } );
	ok( await button.isVisible(), 'a V4 element’s panel has the Motion section and its "Edit motion" button' );
	const tabs = ctx.pages().length;
	await button.click();
	await page.waitForSelector( '.weeline-panel', { state: 'visible', timeout: 10000 } );
	ok( true, 'the button opens the Motion panel' );
	ok( ctx.pages().length === tabs, 'and opens no browser tab' );
	await ev( () => weeline.panel.close() );
	await pause( 300 );
	await frame.locator( node( PLAIN ) ).first().click( { button: 'right', position: { x: 10, y: 5 } } );
	await pause( 500 );

	console.log( 'Motion panel' );
	await page.locator( '.elementor-context-menu-list__item-weeline_add:visible' ).first().click();
	await page.waitForSelector( '.weeline-panel', { state: 'visible', timeout: 10000 } );
	await pause( 500 );
	const head = await ev( () => document.querySelector( '.weeline-panel' )?.innerText || '' );
	ok( /Heading/.test( head ) && /Effects/.test( head ), 'the panel opens on the V4 heading', head.slice( 0, 120 ) );

	// What the panel writes, through weeline.editor (the panel's own way in).
	await ev( ( id ) => weeline.editor.write( elementor.getContainer( id ), { weeline_type: 'reveal', weeline_effect: 'zoom-up' } ), PLAIN );
	await pause( 900 );
	const written = await propOf( PLAIN );
	ok( 'reveal' === written?.entrance?.type && 'zoom-up' === written?.entrance?.effect, 'a panel write lands in the prop as a Spec node', JSON.stringify( written ) );
	const attrs = await canvasAttrs( PLAIN );
	ok( /scale: 0\.9/.test( attrs?.[ 'data-weeline-motion' ] || '' ), 'the canvas writes its attributes (Zoom Up)', JSON.stringify( attrs ) );
	await pause( 1600 );
	const shown = await frame.evaluate( ( sel ) => Number( getComputedStyle( document.querySelector( sel ) ).opacity ), node( PLAIN ) );
	ok( shown > 0.95, `the canvas plays it to the end (opacity ${ shown })` );
	const panelText = await ev( () => document.querySelector( '.weeline-panel' )?.innerText || '' );
	ok( /Zoom/i.test( panelText ), 'the panel lists the new effect', panelText.slice( 0, 160 ) );
	await undo();
	ok( empty( await propOf( PLAIN ) ), 'undo takes it away again' );

	// Scroll Effects switched on before any row is: the switch stays, the rows show.
	await ev( ( id ) => weeline.editor.write( elementor.getContainer( id ), { weeline_scroll_fx: 'yes' } ), PLAIN );
	await pause( 600 );
	const fxNode = await propOf( PLAIN );
	ok( Array.isArray( fxNode?.scroll?.effects ) && 0 === fxNode.scroll.effects.length, 'Scroll Effects on with no row yet: an empty list in the prop', JSON.stringify( fxNode ) );
	await ev( () => weeline.panel.open( undefined, 'scrollfx' ) );
	await pause( 600 );
	const fxText = await ev( () => document.querySelector( '.weeline-panel__body' )?.innerText || '' );
	ok( /Vertical/.test( fxText ) && /Skew/.test( fxText ) && /Smoothing/.test( fxText ), 'and the panel lists its rows', fxText.slice( 0, 120 ) );
	await undo();
	ok( empty( await propOf( PLAIN ) ), 'undo switches it off again' );

	console.log( 'Clipboard' );
	await ev( ( [ from, to ] ) => {
		weeline.clipboard.copy( elementor.getContainer( from ) );
		weeline.clipboard.paste( [ elementor.getContainer( to ) ] );
	}, [ CL, V4 ] );
	await pause( 800 );
	const pasted = await ev( ( [ a, b ] ) => [ weeline.spec.read( a ), weeline.spec.read( b ) ], [ CL, V4 ] );
	delete pasted[ 0 ].element;
	delete pasted[ 1 ].element;
	ok( JSON.stringify( pasted[ 0 ] ) === JSON.stringify( pasted[ 1 ] ), 'classic → V4: the same motion', JSON.stringify( pasted ) );
	await undo();
	await ev( ( [ from, to ] ) => {
		weeline.clipboard.copy( elementor.getContainer( from ) );
		weeline.clipboard.paste( [ elementor.getContainer( to ) ] );
	}, [ V4, CL ] );
	await pause( 800 );
	const back = await ev( ( id ) => weeline.spec.read( id ), CL );
	ok( 'fade-up' !== back?.entrance?.effect && undefined === back?.entrance?.effect && undefined === back?.entrance?.duration, 'V4 → classic: Fade Up (the default) and the default duration', JSON.stringify( back ) );
	await undo();
	await ev( ( id ) => weeline.clipboard.reset( [ elementor.getContainer( id ) ] ), V4 );
	await pause( 700 );
	ok( empty( await propOf( V4 ) ), 'Remove effects: no motion left on the V4 heading' );
	await undo();
	ok( 'reveal' === ( await propOf( V4 ) )?.entrance?.type, 'undo brings it back' );

	console.log( 'Spec API' );
	const res = await ev( ( b ) => weeline.spec.write( b, { spec: 1, entrance: { type: 'timeline' }, children: [
		{ element: 'b4e0005', entrance: { type: 'reveal', effect: 'blur-in', duration: 0.5 } },
		{ element: 'b4e0006', entrance: { type: 'reveal', effect: 'clip', duration: 0.5 } },
	] }, { label: 'V4 test' } ), BOX );
	await pause( 800 );
	ok( res.ok && 2 === res.changed, 'spec.write() on a V4 Timeline: both children changed, one step', JSON.stringify( res ) );
	ok( 'clip' === ( await propOf( K2 ) )?.entrance?.effect, 'the child holds its new node' );
	await undo();
	ok( 'fade' === ( await propOf( K2 ) )?.entrance?.effect, 'one undo puts both back' );

	console.log( 'Timeline dock' );
	await ev( ( id ) => $e.run( 'document/elements/select', { container: elementor.getContainer( id ) } ), K1 );
	await pause( 400 );
	await ev( () => weeline.dock.open() );
	let rows = [];
	for ( let i = 0; i < 40 && rows.length < 2; i++ ) {
		await pause( 250 );
		rows = await ev( () => [ ...document.querySelectorAll( '.weeline-dock__line[data-id]' ) ].map( ( l ) => l.dataset.id ) );
	}
	ok( JSON.stringify( rows ) === JSON.stringify( [ K1, K2 ] ), 'the dock shows a row per V4 child, in order', JSON.stringify( rows ) );
	const tlMap = await frame.evaluate( ( sel ) => document.querySelector( sel )?._weelineTimelineMap?.rows?.length || 0, node( BOX ) );
	ok( 2 === tlMap, `the canvas builds the V4 Timeline (${ tlMap } rows)` );
	await ev( () => weeline.dock.close() );

	console.log( 'Conflicts' );
	await ev( ( id ) => {
		const c = elementor.getContainer( id );
		c.model.set( 'interactions', { version: 1, items: [ { $$type: 'interaction-item', value: { trigger: { $$type: 'string', value: 'load' } } } ] } );
	}, V4 );
	const lines = await ev( ( id ) => weeline.conflicts.explain( elementor.getContainer( id ) )?.warnings?.entrance?.length || 0, V4 );
	ok( lines > 0, 'Elementor’s own V4 Interactions on the same element: an entrance line' );
	await ev( ( id ) => {
		elementor.getContainer( id ).model.set( 'interactions', [] );
	}, V4 );

	console.log( 'A selected V4 heading (Elementor’s inline text editor)' );
	// Selected, a V4 text widget is Elementor's inline editor: Elementor does not
	// re-render it on a change, and whatever is in it is read back as its text.
	await frame.locator( node( SPLIT ) ).first().click( { position: { x: 20, y: 10 } } );
	await pause( 1200 );
	const titleOf = ( id ) => ev( ( i ) => elementor.getContainer( i ).settings.get( 'title' )?.value, id );
	ok( await frame.evaluate( ( sel ) => !! document.querySelector( sel )?.querySelector( '[contenteditable="true"]' ), node( SPLIT ) ), 'selected, it holds Elementor’s inline editor' );
	// The opacity of its first word (or of the node), every frame for 1.4 s after a write.
	const playOf = ( id, values ) => Promise.all( [
		frame.evaluate( ( sel ) => new Promise( ( res ) => {
			const t0 = performance.now();
			const seen = [];
			const tick = () => {
				const n = document.querySelector( sel );
				const word = [ ...n.querySelectorAll( '.weeline-split-word, .weeline-split-char' ) ].find( ( w ) => ! w.closest( '[style*="inset(50%)"]' ) );
				seen.push( Number( getComputedStyle( word || n ).opacity ) );
				if ( performance.now() - t0 < 1400 ) requestAnimationFrame( tick );
				else res( seen );
			};
			tick();
		} ), node( id ) ),
		ev( ( [ i, v ] ) => weeline.editor.write( elementor.getContainer( i ), v ), [ id, values ] ),
	] ).then( ( [ seen ] ) => seen );
	// Played once: it starts low (the replay waits out a short debounce, so the
	// first frames are the old pose), ends shown, and never drops back once well under way.
	const once = ( seen ) => {
		const low = Math.min( ...seen );
		let top = 0;
		let restarted = false;
		seen.slice( seen.indexOf( low ) ).forEach( ( v ) => {
			if ( top > 0.6 && v < top - 0.2 ) restarted = true;
			top = Math.max( top, v );
		} );
		return low < 0.6 && seen[ seen.length - 1 ] > 0.95 && ! restarted;
	};
	for ( const effect of [ 'blur-in', 'fade', 'fade-up' ] ) {
		const seen = await playOf( SPLIT, { weeline_effect: effect } );
		ok( once( seen ), `a change (${ effect }) plays in the canvas, once`, seen.filter( ( _, j ) => 0 === j % 8 ).map( ( v ) => v.toFixed( 2 ) ).join( ' ' ) );
	}
	ok( 'Split by word heading' === await titleOf( SPLIT ), 'its text is untouched: the split never reaches the inline editor', JSON.stringify( await titleOf( SPLIT ) ) );
	ok( /splitType: 'words'/.test( ( await canvasAttrs( SPLIT ) )?.[ 'data-weeline-split' ] || '' ), 'the canvas writes the split' );
	const typeSeen = await playOf( SPLIT, { weeline_type: 'reveal', weeline_effect: 'fade' } );
	const asReveal = await canvasAttrs( SPLIT );
	ok( /^from: \{opacity: 0\}/.test( asReveal?.[ 'data-weeline-motion' ] || '' ) && ! asReveal?.[ 'data-weeline-split' ] && once( typeSeen ), 'Split → Appear: the canvas follows, and plays it', JSON.stringify( asReveal ) );
	await playOf( SPLIT, { weeline_type: 'split', weeline_split_by: 'words', weeline_effect: 'fade-up' } );
	// A press to type puts the editor back, the caret under the pointer.
	await frame.locator( node( SPLIT ) ).first().click( { position: { x: 6, y: 10 } } );
	await pause( 300 );
	await page.keyboard.type( 'Z' );
	await pause( 900 );
	const typed = await titleOf( SPLIT );
	ok( /Z/.test( typed ) && 'Split by word heading'.length + 1 === typed.length, 'one press, and typing edits its text (once)', JSON.stringify( typed ) );
	ok( await frame.evaluate( ( sel ) => !! document.querySelector( sel )?.querySelector( '[contenteditable="true"]' ), node( SPLIT ) ), 'the inline editor is back' );
	await page.keyboard.press( 'Escape' );

	console.log( 'Save → page' );
	await ev( ( id ) => weeline.editor.write( elementor.getContainer( id ), { weeline_effect: 'blur-in', weeline_duration: 1.4 } ), V4 );
	await pause( 800 );
	const editorAttrs = await canvasAttrs( V4 );
	await ev( () => $e.run( 'document/save/draft' ) );
	await page.waitForFunction( () => ! elementor.saver.isSaving && ! elementor.documents.getCurrent().editor.isChanged, null, { timeout: 20000 } );
	const front = await ctx.newPage();
	await front.goto( pg.url );
	await front.waitForTimeout( 1500 );
	const map = await front.evaluate( () => JSON.parse( document.getElementById( 'weeline-map' )?.textContent || '{}' ) );
	info( 'editor: ' + JSON.stringify( editorAttrs ) );
	info( 'page:   ' + JSON.stringify( map[ V4 ] ) );
	ok( /blur\(/.test( map[ V4 ]?.[ 'data-weeline-motion' ] || '' ) && /duration: 1\.4/.test( map[ V4 ]?.[ 'data-weeline-motion' ] || '' ), 'the page plays what was saved (Blur In, 1.4s)' );
	const strip = ( s ) => String( s || '' ).replace( /scroll: true; |toggleActions: '[^']*'; /g, '' );
	ok( strip( map[ V4 ]?.[ 'data-weeline-motion' ] ) === strip( editorAttrs?.[ 'data-weeline-motion' ] ), 'PHP and the canvas write the same motion (scroll trigger aside: the canvas plays at once)', JSON.stringify( [ map[ V4 ], editorAttrs ] ) );
	const pageEl = await front.evaluate( ( id ) => document.querySelector( `[data-interaction-id="${ id }"]` )?.getAttribute( 'data-weeline-motion' ) || '', V4 );
	ok( /blur\(/.test( pageEl ), 'the engine wrote it on the V4 heading on the page' );
	await front.close();

	console.log( 'Components (Q-137)' );
	// A component (its outer Div Block floats; its heading fades up) used twice:
	// the instance with a hover of its own plays that on the outer element, in
	// place of the float; the other plays the component's own — as on the page.
	const hasComponents = wp( 'eval', 'echo class_exists( "\\Elementor\\Modules\\Components\\Components_Repository" ) ? "yes" : "no";' ).trim().endsWith( 'yes' );
	if ( ! hasComponents ) {
		info( 'skipped: this Elementor has no components' );
	} else {
		const file = trackFile( path.join( os.tmpdir(), `weeline-v4-component-${ process.pid }.json` ), JSON.stringify( [
			v4box( 'b4c0001', { loop: { on: true, motion: 'float' } }, [ v4h( 'b4c0002', 'Card title', reveal( 'fade-up' ) ) ] ),
		] ) );
		const cid = Number( wp( 'eval', `wp_set_current_user( 1 ); $c = ( new \\Elementor\\Modules\\Components\\Components_Repository() )->create( 'Weeline editor card ' . wp_rand(), json_decode( file_get_contents( ${ JSON.stringify( file ) } ), true ), 'publish', 'pxed' . wp_rand() ); echo is_object( $c ) ? $c->get_main_id() : (int) $c;` ).split( /\s+/ ).pop() );
		try {
			const inst = ( id, node ) => ( {
				id, elType: 'widget', widgetType: 'e-component', isInner: false, elements: [],
				settings: Object.assign( { component_instance: { $$type: 'component-instance', value: { component_id: { $$type: 'number', value: cid } } } }, node ? prop( node ) : {} ),
			} );
			const cpg = tempPage( [ v4box( 'b4c0010', null, [ inst( 'b4c0011' ), inst( 'b4c0012', { interaction: { type: 'hover', effect: 'lift' } } ) ] ) ], 'Weeline V4 component editor test' );
			await page.goto( `${ SITE }/wp-admin/post.php?post=${ cpg.id }&action=elementor` );
			await page.frameLocator( '#elementor-preview-iframe' ).locator( '[data-id="b4c0012"]' ).waitFor( { timeout: 60000 } );
			await page.waitForFunction( () => window.weeline?.atomic && window.elementor?.getContainer, null, { timeout: 30000 } );
			await pause( 2000 );
			const cframe = page.frames().find( ( f ) => f.url().includes( 'elementor-preview' ) );
			const outer = ( instance ) => cframe.evaluate( ( i ) => {
				const el = document.querySelector( `[data-id="${ i }"] [data-interaction-id="b4c0001"]` );
				const head = document.querySelector( `[data-id="${ i }"] [data-interaction-id="b4c0002"]` );
				return { loop: !! el?.getAttribute( 'data-weeline-loop' ), hover: 'hover' === el?.getAttribute( 'data-weeline-trigger' ), head: /opacity: 0/.test( head?.getAttribute( 'data-weeline-motion' ) || '' ) };
			}, instance );
			let a = await outer( 'b4c0011' );
			let b = await outer( 'b4c0012' );
			ok( a.loop && ! a.hover, 'instance 1 (no motion of its own): its outer element plays the component’s float', JSON.stringify( a ) );
			ok( b.hover && ! b.loop, 'instance 2 (a hover of its own): its outer element plays that, in place of the float', JSON.stringify( b ) );
			ok( a.head && b.head, 'both headings play the component’s Fade Up', JSON.stringify( [ a.head, b.head ] ) );
			// Started again from either side, the outer element keeps the instance's motion.
			await cframe.evaluate( () => {
				const root = document.querySelector( '[data-id="b4c0012"] [data-interaction-id="b4c0001"]' );
				window.weeline.canvas.replay( root.closest( '[data-id]' ) );
				window.weeline.canvas.replay( document.querySelector( '[data-id="b4c0012"]' ) );
			} );
			await pause( 400 );
			b = await outer( 'b4c0012' );
			ok( b.hover && ! b.loop, 'started again, from the outer element or the instance: still the instance’s hover', JSON.stringify( b ) );
			await ev( () => $e.run( 'document/elements/settings', { container: elementor.getContainer( 'b4c0012' ), settings: { weeline: { $$type: 'weeline-spec', value: { spec: 1 } } } } ) );
			await pause( 700 );
			b = await outer( 'b4c0012' );
			ok( b.loop && ! b.hover, 'its own motion removed: the outer element plays the component’s float again', JSON.stringify( b ) );
			await undo();
			b = await outer( 'b4c0012' );
			ok( b.hover && ! b.loop, 'undo: the instance’s hover again', JSON.stringify( b ) );
		} finally {
			if ( cid > 0 ) wp( 'post', 'delete', String( cid ), '--force' );
		}
	}

	ok( 0 === errors.length, 'no errors in the editor', JSON.stringify( errors.slice( 0, 5 ) ) );
} finally {
	await browser.close();
	cleanup();
}

console.log( failed ? `\n${ failed } failed` : '\nAll passed' );
process.exit( failed ? 1 : 0 );
