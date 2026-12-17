/**
 * Scroll Speed on a real page: a fast scroll leans, stretches and settles
 * back to rest; with Scroll Effects' Skew on the same axis the two add up
 * (engine/lean.js); an Entrance that skews takes the lean, Stretch still runs.
 *
 *   node tests/browser/scroll-speed.mjs
 */
import { launch, login, tempPage, cleanup } from './lib.mjs';

let failed = 0;
const ok = ( cond, what ) => {
	console.log( `  ${ cond ? 'ok  ' : 'FAIL' }  ${ what }` );
	if ( ! cond ) failed++;
};

const size = ( n ) => ( { unit: 'px', size: n, sizes: [] } );
const gap = ( id, h ) => ( { id, elType: 'container', settings: { min_height: size( h ) }, elements: [] } );
const box = ( id, settings ) => ( { id, elType: 'container', settings: Object.assign( { _element_id: id, min_height: size( 200 ), background_background: 'classic', background_color: '#5b4bea' }, settings ), elements: [] } );

const { id, url } = tempPage( [
	// In view from the start: its Entrance (Skew Up) has played before the fling.
	box( 'yield', { weeline_velocity_skew: 'yes', weeline_velocity_stretch: 20, weeline_velocity_settle: 0.5, weeline_type: 'reveal', weeline_effect: 'skew-up' } ),
	gap( 'g0', 700 ),
	box( 'lean', { weeline_velocity_skew: 'yes', weeline_velocity_skew_max: 10, weeline_velocity_stretch: 20, weeline_velocity_settle: 0.5 } ),
	gap( 'g1', 300 ),
	box( 'both', { weeline_velocity_skew: 'yes', weeline_velocity_skew_max: 10, weeline_velocity_axis: 'x', weeline_velocity_settle: 0.5, weeline_scroll_fx: 'yes', weeline_sfx_skew: 'yes', weeline_sfx_skew_dir: 'left', weeline_sfx_skew_speed: 4 } ),
	gap( 'g3', 2400 ),
], 'Scroll Speed test' );

const browser = await launch();
const context = await browser.newContext( { viewport: { width: 1280, height: 900 } } );
const errors = [];
try {
	await login( context );
	const page = await context.newPage();
	page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
	await page.goto( url );
	await page.waitForFunction( () => !! window.weeline, null, { timeout: 30000 } );
	await page.waitForTimeout( 2500 );
	await page.evaluate( () => window.scrollTo( 0, 300 ) );
	await page.waitForTimeout( 1500 );

	const attr = await page.evaluate( () => [ 'lean', 'both', 'yield' ].map( ( i ) => document.getElementById( i ).getAttribute( 'data-weeline-velocity-skew' ) ) );
	ok( 'max: 10; stretch: 20; settle: 0.5;' === attr[ 0 ], `the attribute (${ attr[ 0 ] })` );
	ok( /^max: 0; stretch: 20;/.test( attr[ 2 ] || '' ), `an Entrance that skews takes the lean only (${ attr[ 2 ] })` );

	// Every element's skew (degrees, from the matrix), the CSS scale, and the base a Skew row handed over.
	const read = () => page.evaluate( () => Object.fromEntries( [ 'lean', 'both', 'yield' ].map( ( i ) => {
		const el = document.getElementById( i );
		const m = new DOMMatrixReadOnly( getComputedStyle( el ).transform );
		const deg = ( t ) => +( Math.atan( t ) * 180 / Math.PI ).toFixed( 2 );
		return [ i, { skewY: deg( m.b ), skewX: deg( m.c ), scale: el.style.scale, base: parseFloat( el.style.getPropertyValue( '--weeline-lean-base' ) ), y: window.scrollY } ];
	} ) ) );
	// A fast scroll down: 80 px a frame for 14 frames, read on the last.
	const fling = () => page.evaluate( () => new Promise( ( done ) => {
		let n = 0;
		const step = () => {
			window.scrollBy( 0, 80 );
			if ( ++n < 14 ) requestAnimationFrame( step );
			else requestAnimationFrame( () => requestAnimationFrame( done ) );
		};
		requestAnimationFrame( step );
	} ) );

	await fling();
	const fast = await read();
	await page.waitForTimeout( 1200 );
	const rest = await read();

	ok( Math.abs( fast.lean.skewY ) > 5, `a fast scroll leans it (skewY ${ fast.lean.skewY }°)` );
	ok( fast.lean.skewY < 0, 'down the page it leans back (with the scroll)' );
	ok( /^1 1\.[0-9]/.test( fast.lean.scale ), `and stretches it (scale ${ fast.lean.scale })` );
	ok( Math.abs( rest.lean.skewY ) < 0.01 && '' === rest.lean.scale, `settled: back to rest (skewY ${ rest.lean.skewY }°, scale "${ rest.lean.scale }")` );

	ok( Number.isFinite( rest.both.base ), `same axis as a Skew row: the row hands its skew over (base ${ rest.both.base }°)` );
	ok( Math.abs( rest.both.skewX - rest.both.base ) < 0.05, `at rest it shows the row's skew (${ rest.both.skewX }° = ${ rest.both.base }°)` );
	ok( Math.abs( fast.both.skewX - fast.both.base ) > 3, `scrolling fast, the lean adds on (${ fast.both.skewX }° vs the row's ${ fast.both.base }°)` );
	await page.evaluate( () => window.scrollTo( 0, 1400 ) );
	await page.waitForTimeout( 1600 );
	const later = await read();
	ok( Math.abs( later.both.skewX - rest.both.skewX ) > 2 && Math.abs( later.both.skewX - later.both.base ) < 0.05, `and the row's own skew still follows the scroll (${ rest.both.skewX }° at ${ rest.both.y }px → ${ later.both.skewX }° at ${ later.both.y }px)` );

	ok( Math.abs( fast.yield.skewY ) < 0.01 && /^1 1\./.test( fast.yield.scale ), `beside an Entrance that skews: no lean, still stretches (skewY ${ fast.yield.skewY }°, scale ${ fast.yield.scale })` );
	ok( ! errors.length, 'no page errors' + ( errors.length ? ': ' + errors.join( '; ' ) : '' ) );
} catch ( e ) {
	ok( false, String( e?.stack || e ) );
} finally {
	await browser.close();
	cleanup( id );
}
console.log( failed ? `${ failed } failed` : 'all passed' );
process.exit( failed ? 1 : 0 );
