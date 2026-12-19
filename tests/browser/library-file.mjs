/**
 * Library files (Q-051 stage 1) in the Elementor editor:
 *
 *   PLAYWRIGHT_MODULE=… node tests/browser/library-file.mjs
 *
 * A Timeline (heading, text, image) is exported as a motion file and imported
 * onto two other containers: one built the same (children by place) and one
 * in another order (children by kind), then onto one without an image (one
 * part reported). A container with an image is exported as a section file
 * (image as a placeholder, no ids) and imported after another element: new
 * ids, the image back to its default, its motion kept, one undo step.
 */
import { cleanup, launch, login, tempPage, SITE } from './lib.mjs';

let fail = 0;
const ok = ( name, cond, extra = '' ) => {
	console.log( `  ${ cond ? 'ok  ' : 'FAIL' }  ${ name } ${ cond ? '' : extra }` );
	if ( ! cond ) fail++;
};

const w = ( id, widgetType, settings ) => ( { id, elType: 'widget', widgetType, settings, elements: [] } );
const box = ( id, elements ) => ( { id, elType: 'container', settings: { flex_direction: 'column' }, elements } );
const heading = ( id ) => w( id, 'heading', { title: 'A heading' } );
const text = ( id ) => w( id, 'text-editor', { editor: '<p>Some text</p>' } );
const image = ( id ) => w( id, 'image', { image: { id: 78, url: `${ SITE }/wp-content/uploads/x.png` } } );
const { id: postId } = tempPage( [
	box( 'cT', [ heading( 'tH' ), text( 'tT' ), image( 'tI' ) ] ),
	box( 'cY', [ heading( 'yH' ), text( 'yT' ), image( 'yI' ) ] ),
	box( 'cX', [ image( 'xI' ), text( 'xT' ), heading( 'xH' ) ] ),
	box( 'cN', [ heading( 'nH' ), text( 'nT' ) ] ),
	box( 'cS', [ image( 'sI' ), heading( 'sH' ) ] ),
], 'Library file test' );

const browser = await launch();
const errors = [];
try {
	const context = await browser.newContext( { viewport: { width: 1440, height: 900 } } );
	await login( context );
	const page = await context.newPage();
	page.on( 'pageerror', ( e ) => errors.push( e.message ) );
	await page.goto( `${ SITE }/wp-admin/post.php?post=${ postId }&action=elementor`, { timeout: 90000 } );
	for ( let i = 0; i < 200; i++ ) {
		const ready = await page.evaluate( () => {
			const l = document.getElementById( 'elementor-loading' );
			return !! window.weeline?.library && !! window.elementor?.getContainer?.( 'cS' ) && ( ! l || 'none' === getComputedStyle( l ).display );
		} ).catch( () => false );
		if ( ready ) break;
		await page.waitForTimeout( 300 );
	}

	// The Timeline's motion, set through the Spec.
	const wrote = await page.evaluate( () => window.weeline.spec.write( 'cT', { spec: 1, entrance: { type: 'timeline' }, children: [
		{ element: 'tH', entrance: { type: 'reveal', effect: 'fade-down', at: 0, duration: 0.7 } },
		{ element: 'tT', entrance: { type: 'reveal', effect: 'fade-left', at: 0.3 } },
		{ element: 'tI', entrance: { type: 'reveal', effect: 'zoom', at: 0.5 } },
	] } ).ok );
	ok( 'the Timeline is set up', wrote );

	// ── motion file ──
	const file = await page.evaluate( () => window.weeline.library.motionFile( window.elementor.getContainer( 'cT' ) ) );
	ok( 'motion file: kind and format', 'library' === file?.weeline && 1 === file.format && 'motion' === file.kind, JSON.stringify( file )?.slice( 0, 200 ) );
	ok( 'motion file: no element ids', ! JSON.stringify( file ).includes( '"element"' ), JSON.stringify( file ) );
	ok( 'motion file: children by place and kind', 3 === file.motion.children?.length && 'heading' === file.motion.children[ 0 ].ref.kind && '[0]' === JSON.stringify( file.motion.children[ 0 ].ref.path ), JSON.stringify( file.motion.children ) );
	ok( 'motion file: no Pro needed', false === file.requires.pro );

	const effectOf = ( id ) => page.evaluate( ( i ) => window.weeline.spec.read( i, { children: false } )?.entrance?.effect || '', id );

	// Same structure: by place.
	const r1 = await page.evaluate( ( f ) => window.weeline.library.useFile( window.elementor.getContainer( 'cY' ), f ), file );
	ok( 'same structure: imported', r1.ok, r1.message );
	ok( 'same structure: the Timeline is on', 'timeline' === await page.evaluate( () => window.weeline.spec.read( 'cY', { children: false } )?.entrance?.type ) );
	ok( 'same structure: each child its motion', 'fade-down' === await effectOf( 'yH' ) && 'fade-left' === await effectOf( 'yT' ) && 'zoom' === await effectOf( 'yI' ), `${ await effectOf( 'yH' ) } ${ await effectOf( 'yT' ) } ${ await effectOf( 'yI' ) }` );

	// Another order: by kind.
	const r2 = await page.evaluate( ( f ) => window.weeline.library.useFile( window.elementor.getContainer( 'cX' ), f ), file );
	ok( 'other order: imported', r2.ok, r2.message );
	ok( 'other order: heading to heading, image to image', 'fade-down' === await effectOf( 'xH' ) && 'zoom' === await effectOf( 'xI' ) && 'fade-left' === await effectOf( 'xT' ), `${ await effectOf( 'xH' ) } ${ await effectOf( 'xI' ) } ${ await effectOf( 'xT' ) }` );

	// Missing a kind: reported.
	const r3 = await page.evaluate( ( f ) => window.weeline.library.useFile( window.elementor.getContainer( 'cN' ), f ), file );
	ok( 'no image: imported, one part reported', r3.ok && /1 part/.test( r3.message ), r3.message );

	// Refused files.
	const bad = await page.evaluate( () => [ window.weeline.library.problemOf( { hello: 1 } ), window.weeline.library.problemOf( { weeline: 'library', format: 2, kind: 'motion', motion: {} } ) ] );
	ok( 'not a library file: refused', /not a Weeline library file/.test( bad[ 0 ] ), bad[ 0 ] );
	ok( 'a newer format: refused', /newer Weeline/.test( bad[ 1 ] ), bad[ 1 ] );

	// ── section file ──
	await page.evaluate( () => window.weeline.spec.write( 'sH', { spec: 1, entrance: { type: 'reveal', effect: 'fade-right' } } ) );
	const sec = await page.evaluate( () => window.weeline.library.sectionFile( window.elementor.getContainer( 'cS' ) ) );
	const secText = JSON.stringify( sec );
	ok( 'section file: kind', 'section' === sec?.kind && 1 === sec.elements.length, secText?.slice( 0, 200 ) );
	ok( 'section file: no ids', ! /"id":"(cS|sI|sH)"/.test( secText ), secText );
	ok( 'section file: the image is a placeholder', true === sec.elements[ 0 ].elements[ 0 ].settings.image?.placeholder, JSON.stringify( sec.elements[ 0 ].elements[ 0 ].settings ) );
	ok( 'section file: the motion travels', 'fade-right' === sec.elements[ 0 ].elements[ 1 ].settings.weeline_effect, JSON.stringify( sec.elements[ 0 ].elements[ 1 ].settings ) );

	const before = await page.evaluate( () => window.elementor.getContainer( 'document' ).children.map( ( c ) => c.id ) );
	const r4 = await page.evaluate( ( f ) => window.weeline.library.useFile( window.elementor.getContainer( 'cT' ), f ), sec );
	const after = await page.evaluate( () => window.elementor.getContainer( 'document' ).children.map( ( c ) => c.id ) );
	ok( 'section: added', r4.ok && after.length === before.length + 1, `${ r4.message } ${ before.length } → ${ after.length }` );
	const added = after[ after.indexOf( 'cT' ) + 1 ];
	ok( 'section: right after the element', !! added && ! before.includes( added ), JSON.stringify( after ) );
	const inside = await page.evaluate( ( id ) => {
		const c = window.elementor.getContainer( id );
		const [ img, h ] = c.children;
		return { img: img.settings.get( 'image' ), effect: h.settings.get( 'weeline_effect' ), ids: [ img.id, h.id ] };
	}, added );
	ok( 'section: new ids', ! inside.ids.includes( 'sI' ) && ! inside.ids.includes( 'sH' ), JSON.stringify( inside.ids ) );
	ok( 'section: the image is the placeholder', ! String( inside.img?.url || '' ).includes( 'x.png' ) && /placeholder/.test( String( inside.img?.url || '' ) ), JSON.stringify( inside.img ) );
	ok( 'section: its motion kept', 'fade-right' === inside.effect, inside.effect );

	await page.evaluate( () => window.$e.run( 'document/history/undo' ) );
	await page.waitForTimeout( 300 );
	const undone = await page.evaluate( () => window.elementor.getContainer( 'document' ).children.map( ( c ) => c.id ) );
	ok( 'section: one undo takes it away', undone.length === before.length, JSON.stringify( undone ) );

	ok( 'no page errors', 0 === errors.length, errors.join( ' | ' ) );
} finally {
	await browser.close();
	cleanup();
}
console.log( fail ? `\n${ fail } failed` : '\nall passed' );
process.exit( fail ? 1 : 0 );
