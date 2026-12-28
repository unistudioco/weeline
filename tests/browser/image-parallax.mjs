/**
 * Image Parallax and the Image widget on a real page: at every scroll place
 * the picture covers its frame and the frame stands still; the picture drifts;
 * the first paint is already at the zoom; Reveal uncovers; nothing moves for a
 * visitor who prefers less motion.
 *
 *   node tests/browser/image-parallax.mjs
 */
import { launch, login, tempPage, cleanup } from './lib.mjs';

let failed = 0;
const ok = ( cond, what ) => {
	console.log( `  ${ cond ? 'ok  ' : 'FAIL' }  ${ what }` );
	if ( ! cond ) failed++;
};

// A picture that needs no file: 600 × 400.
const url = 'data:image/svg+xml,' + encodeURIComponent( '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#5b4bea"/></svg>' );
const picture = { url: 'https://example.com/picture.jpg', id: '' };
const t = ( kind, value ) => ( { $$type: kind, value } );
const size = ( n ) => ( { unit: 'px', size: n, sizes: [] } );
const widget = ( id, widgetType, settings ) => ( { id, elType: 'widget', widgetType, settings: { _element_id: id, image: picture, ...settings }, elements: [] } );
const box = ( id, settings, elements = [] ) => ( { id, elType: 'container', settings: { _element_id: id, min_height: size( 400 ), ...settings }, elements } );

const { url: address } = tempPage( [
	widget( 'plain', 'image', { weeline_parallax: 'yes' } ),
	widget( 'fast', 'image', { weeline_parallax: 'yes', weeline_parallax_strength: 30, weeline_parallax_dir: 'fast', image_border_radius: { unit: 'px', top: '40', right: '40', bottom: '40', left: '40', isLinked: true }, weeline_type: 'reveal', weeline_effect: 'fade-up' } ),
	widget( 'side', 'image', { weeline_parallax: 'yes', weeline_parallax_dir: 'left' } ),
	box( 'back', { background_background: 'classic', background_image: picture, background_size: 'cover', weeline_parallax: 'yes' } ),
	widget( 'own', 'weeline-image', { aspect_ratio: '1/1', reveal: 'up', hover_zoom: 'in' } ),
	// A V4 background inside a classic Container, which Elementor loads only when near.
	box( 'far', {}, [ {
		id: 'v4back', elType: 'e-div-block', isInner: false, elements: [],
		settings: { _cssid: t( 'string', 'v4back' ), classes: t( 'classes', [ 'e-v4back-1' ] ), weeline: t( 'weeline-spec', { spec: 1, scroll: { parallax: { on: true } } } ) },
		styles: { 'e-v4back-1': { id: 'e-v4back-1', label: 'local', type: 'class', variants: [ { meta: { breakpoint: 'desktop', state: null }, custom_css: null, props: { 'min-height': t( 'size', { size: 300, unit: 'px' } ), width: t( 'size', { size: 100, unit: '%' } ), background: t( 'background', { 'background-overlay': t( 'background-overlay', [ t( 'background-image-overlay', { image: t( 'image', { src: t( 'image-src', { id: null, url: t( 'url', picture.url ) } ), size: t( 'string', 'full' ) } ), size: t( 'string', 'cover' ) } ) ] ) } ) } } ] } },
	} ] ),
	box( 'end', { min_height: size( 900 ) } ),
], 'Image Parallax test' );

const browser = await launch();
const errors = [];

/** A logged-in page with the picture served from here. */
async function open( options = {}, before = async () => {} ) {
	const context = await browser.newContext( { viewport: { width: 1000, height: 700 }, ...options } );
	await login( context );
	const page = await context.newPage();
	page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
	await page.route( 'https://example.com/picture.jpg', ( r ) => r.fulfill( { contentType: 'image/svg+xml', body: decodeURIComponent( url.split( ',' )[ 1 ] ) } ) );
	await before( page );
	await page.goto( address );
	return page;
}

/** For each picture: whether it covers its frame, how far the frame is off its place, and the drift. */
const read = ( page ) => page.evaluate( () => {
	const out = {};
	const covers = ( a, b ) => a.left <= b.left + 0.6 && a.right >= b.right - 0.6 && a.top <= b.top + 0.6 && a.bottom >= b.bottom - 0.6;
	[ 'plain', 'fast', 'side' ].forEach( ( id ) => {
		const img = document.querySelector( `#${ id } img` );
		const cs = getComputedStyle( img );
		const r = img.getBoundingClientRect();
		const zoom = parseFloat( cs.scale );
		// The frame: where the picture is laid out, without its own scale and translate.
		const host = img.parentElement.getBoundingClientRect();
		const w = img.offsetWidth;
		const h = img.offsetHeight;
		const frame = { left: host.left + ( host.width - w ) / 2, top: host.top };
		// The window the mask leaves, on the page.
		const pos = cs.maskPosition.split( ' ' ).map( ( v ) => parseFloat( v ) / 100 );
		const seen = { left: r.left + pos[ 0 ] * ( r.width - w ), top: r.top + pos[ 1 ] * ( r.height - h ) };
		const [ x, y = 0 ] = cs.translate.split( ' ' ).map( parseFloat );
		out[ id ] = { zoom, off: Math.max( Math.abs( seen.left - frame.left ), Math.abs( seen.top - frame.top ) ), covers: covers( r, { ...frame, right: frame.left + w, bottom: frame.top + h } ), x: x || 0, y, round: cs.maskImage.includes( 'svg' ) };
	} );
	const back = document.getElementById( 'back' );
	const layer = back.querySelector( '.weeline-parallax-bg__layer' );
	if ( layer ) {
		const m = new DOMMatrixReadOnly( getComputedStyle( layer ).transform );
		out.back = { covers: covers( layer.getBoundingClientRect(), back.getBoundingClientRect() ), y: m.m42, painted: /picture/.test( getComputedStyle( layer ).backgroundImage ), left: getComputedStyle( back ).backgroundImage };
	}
	const far = document.querySelector( '#v4back .weeline-parallax-bg__layer' );
	out.far = !! far && /picture/.test( getComputedStyle( far ).backgroundImage ) && covers( far.getBoundingClientRect(), document.getElementById( 'v4back' ).getBoundingClientRect() );
	const frame = document.querySelector( '#own .weeline-image__frame' );
	const media = frame.querySelector( '.weeline-image__media' );
	out.own = { covers: covers( media.getBoundingClientRect(), frame.getBoundingClientRect() ), ratio: frame.offsetWidth / frame.offsetHeight, y: parseFloat( getComputedStyle( media ).translate.split( ' ' )[ 1 ] ) || 0, clip: getComputedStyle( frame ).clipPath, scale: getComputedStyle( media ).scale, shown: getComputedStyle( frame ).visibility };
	return out;
} );

try {
	const page = await open();
	await page.waitForFunction( () => !! document.querySelector( '.weeline-parallax-img' ) && !! document.querySelector( '.weeline-parallax-bg' ), null, { timeout: 30000 } );
	await page.waitForTimeout( 1500 );

	const seen = [];
	const end = await page.evaluate( () => document.documentElement.scrollHeight - innerHeight );
	for ( let i = 0; i <= 12; i++ ) {
		await page.evaluate( ( y ) => window.scrollTo( 0, y ), Math.round( end * i / 12 ) );
		await page.waitForTimeout( 120 );
		seen.push( await read( page ) );
	}
	const off = Math.max( ...seen.flatMap( ( s ) => [ s.plain.off, s.fast.off, s.side.off ] ) );
	ok( off < 1, `the frame stands still while the picture moves (at most ${ off.toFixed( 2 ) }px off)` );
	ok( seen.every( ( s ) => s.plain.covers && s.fast.covers && s.side.covers ), 'an image covers its frame at every scroll place' );
	ok( seen.every( ( s ) => s.back.covers && 'none' === s.back.left ) && seen.at( -1 ).back.painted, `a background covers its Container, and only the layer paints it (${ JSON.stringify( [ seen[ 0 ].back, seen.at( -1 ).back ] ) })` );
	ok( ! seen[ 0 ].far && seen.at( -1 ).far, 'a V4 background Elementor loads late is moved once it is there' );
	ok( seen.every( ( s ) => s.own.covers ), 'the widget covers its frame' );
	const [ first, last ] = [ seen[ 0 ], seen.at( -1 ) ];
	ok( last.plain.y > first.plain.y && last.fast.y < first.fast.y && last.back.y > first.back.y && last.own.y > first.own.y, 'slower trails the page, faster runs ahead' );
	ok( last.side.x < first.side.x && 0 === last.side.y, 'to the left, not up or down' );
	ok( 1.24 === first.plain.zoom && 1.6 === first.fast.zoom, 'zoomed by twice the strength (an Entrance keeps it)' );
	ok( first.fast.round && ! first.plain.round, 'round corners stay round' );
	await page.waitForTimeout( 1600 );
	const own = ( await read( page ) ).own;
	ok( Math.abs( own.ratio - 1 ) < 0.01 && 'none' === own.clip && '1.24' === own.scale, `the widget: its ratio, uncovered, at its zoom (${ JSON.stringify( own ) })` );

	await page.evaluate( () => document.getElementById( 'own' ).scrollIntoView( { block: 'center' } ) );
	await page.hover( '#own .weeline-image' );
	await page.waitForTimeout( 900 );
	ok( Math.abs( await page.evaluate( () => parseFloat( getComputedStyle( document.querySelector( '#own .weeline-image__img' ) ).scale ) ) - 1.1 ) < 0.01, 'hover zooms the image over the parallax' );

	// Stopping it leaves nothing behind.
	const left = await page.evaluate( () => {
		window.weeline.engine.destroyScoped( document.body );
		return [ document.querySelectorAll( '.weeline-parallax-img, .weeline-parallax-bg' ).length, getComputedStyle( document.querySelector( '#plain img' ) ).scale, /picture/.test( getComputedStyle( document.getElementById( 'back' ) ).backgroundImage ) ];
	} );
	ok( 0 === left[ 0 ] && 'none' === left[ 1 ] && left[ 2 ], `destroyed: as Elementor drew it (${ left })` );
	await page.context().close();

	// Before the engine's chunk: already at the zoom, so nothing grows when it comes.
	const early = await open( {}, ( p ) => p.route( /\/(parallax|image)-[^/]*\.js/, () => {} ) );
	const held = await early.evaluate( () => [ '#plain img', '#own .weeline-image__media' ].map( ( s ) => getComputedStyle( document.querySelector( s ) ).scale ) );
	ok( '1.24,1.24' === held.join(), `the first paint is at the zoom (${ held })` );
	await early.context().close();

	const still = await open( { reducedMotion: 'reduce' } );
	await still.waitForTimeout( 1500 );
	const rest = await read( still );
	ok( ! rest.back && 0 === rest.own.y && 'none' === rest.own.scale && 'none' === rest.own.clip && 'visible' === rest.own.shown && Number.isNaN( rest.plain.zoom ), 'reduced motion: the pictures at rest' );
	ok( ! errors.length, `no errors (${ errors.join( ' | ' ) })` );
} finally {
	await browser.close();
	cleanup();
}
console.log( failed ? `\n${ failed } failed` : '\nall passed' );
process.exit( failed ? 1 : 0 );
