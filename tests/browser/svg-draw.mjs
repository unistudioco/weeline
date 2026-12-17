#!/usr/bin/env node
/**
 * SVG Draw on a real page (Q-071d): measured stroke state, not source reading.
 *
 *     bin/dev-site.sh                  # start (or reuse) the dev site on :8890
 *     node tests/browser/svg-draw.mjs  # ~1 min; exits 1 on any failure
 *
 * Needs a site, WP-CLI and Playwright; see tests/browser/lib.mjs for the
 * environment (WEELINE_URL, _WP_PATH, _MYSQL_SOCKET, _ADMIN, PLAYWRIGHT_MODULE).
 * Makes throw-away draft pages with an HTML
 * widget holding an inline SVG (a stroked 3-path drawing and a fill-only
 * circle) and a container with a Target Selector, and deletes them at the end.
 * Checks: draw in / out / in-out end states, in-view start (nothing before the
 * scroll), no frame of a finished outline before the draw, reduced motion,
 * "Turn off on mobile", the 1.5 s failsafe (lazy chunk blocked), a bad selector (one warning),
 * and the hold fixes: draw-out never has its stroke hidden before the erase,
 * and `fill: fade` has fill-opacity 0 on every frame until the stroke is drawn.
 * And a Draw inside a Timeline (Q-077): its stroke on the Timeline's clock (a
 * Draw-only child, and a child with an Appear), no flash before its turn, not
 * played twice.
 */
import { launch, login, tempPage, cleanup, watchFlash, readFlash } from './lib.mjs';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100" fill="none" stroke="#e11d48" stroke-width="4"><path id="p1" d="M10 90 L60 10 L110 90"/><path id="p2" d="M120 90 C120 10 190 10 190 90"/><path id="p3" d="M20 60 H100"/><circle id="fo" cx="150" cy="70" r="12" fill="#2563eb" stroke="none"/></svg>';
const SVGF = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100" stroke="#e11d48" stroke-width="4"><path id="pf" d="M20 20 H180 V80 H20 Z" fill="#2563eb"/></svg>';
const draw = ( o = {} ) => Object.assign( { weeline_draw: 'yes', weeline_draw_start: 'load', weeline_draw_dir: 'in', weeline_draw_duration: 1, weeline_draw_delay: 0, weeline_draw_ease: 'linear', weeline_draw_stagger: 0, weeline_draw_fill: 'none', weeline_draw_once: 'yes' }, o );
const html = ( id, s, svg = SVG ) => ( { id, elType: 'widget', widgetType: 'html', isInner: false, settings: Object.assign( { html: svg, _element_id: 't-' + id }, s ), elements: [] } );
const box = ( id, s ) => ( { id, elType: 'container', isInner: false, settings: Object.assign( { content_width: 'full', _element_id: 't-' + id }, s ), elements: [ { id: id + 'h', elType: 'widget', widgetType: 'html', isInner: false, settings: { html: '<div class="lg">' + SVG + '</div>' }, elements: [] } ] } );
const spacer = ( id ) => ( { id, elType: 'container', isInner: false, settings: { content_width: 'full', min_height: { unit: 'px', size: 1600, sizes: [] } }, elements: [] } );

const page = ( title, data ) => tempPage( data, title );

// Recorder from document start: per frame, the visible fraction of each path (pathLength 1000 once drawn; the hold's 100000 dash is "hidden").
const REC = `(()=>{window.__f=[];const t0=performance.now();window.__t0=t0;const vis=(p)=>{const cs=getComputedStyle(p);const off=parseFloat(cs.strokeDashoffset)||0;if(p.hasAttribute('pathLength')){const d0=+(p.getAttribute('stroke-dasharray')||'0').split(/[ ,]+/)[0];const a=Math.max(0,-off),b=Math.min(1000,d0-off);return[a/1000,Math.max(a,b)/1000];}const d=parseFloat(cs.strokeDasharray);return d>=100000&&off>=100000?[0,0]:[0,1];};
const tick=()=>{const e={};document.querySelectorAll('[data-weeline-draw]').forEach(el=>{e[el.id]=[...el.querySelectorAll('path')].map(vis)});const f0=document.querySelector('#pf');const h=document.querySelector('[data-weeline-timeline]');const tl=h&&h._weelineTimeline?h._weelineTimeline.time():null;window.__f.push({t:performance.now()-t0,e,tl,fo:f0?+getComputedStyle(f0).fillOpacity:null});requestAnimationFrame(tick)};requestAnimationFrame(tick)})();`;

let failed = 0;
const ok = ( cond, what, extra = '' ) => {
	console.log( ( cond ? '  ok    ' : '  FAIL  ' ) + what + ( cond ? '' : ' ' + extra ) );
	if ( ! cond ) failed++;
};
const full = ( v ) => v[ 0 ] === 0 && v[ 1 ] > 0.999;
const gone = ( v ) => v[ 1 ] - v[ 0 ] < 0.001;
const last = ( fr, id ) => fr[ fr.length - 1 ].e[ id ];

async function run( browser, id, { wait = 4500, ctx = {}, before, scroll } = {} ) {
	const c = await browser.newContext( Object.assign( { viewport: { width: 1280, height: 800 } }, ctx ) );
	await login( c );
	const p = await c.newPage();
	const logs = [];
	p.on( 'console', ( m ) => [ 'error', 'warning' ].includes( m.type() ) && logs.push( m.text() ) );
	p.on( 'pageerror', ( e ) => logs.push( e.message ) );
	await p.addInitScript( REC );
	if ( before ) await before( p );
	await p.goto( id.url );
	await p.waitForTimeout( 2200 );
	if ( scroll ) await scroll( p );
	await p.waitForTimeout( wait );
	const all = await p.evaluate( () => window.__f );
	// When the test scrolled, on the recorder's clock (null when it did not).
	const scrolledAt = await p.evaluate( () => ( window.__scrollAt ? window.__scrollAt - window.__t0 : null ) );
	await c.close();
	// The recorder starts at document start: on a slow page its first frames
	// come before the SVGs are parsed. Nothing of a drawing can show there, so
	// the frames start once every one the page ends with exists.
	const ids = Object.keys( all[ all.length - 1 ].e );
	const fr = all.slice( Math.max( 0, all.findIndex( ( f ) => ids.every( ( id ) => f.e[ id ] ) ) ) );
	return { fr, logs, scrolledAt };
}

const browser = await launch();
try {
	for ( const dir of [ 'in', 'out', 'in-out' ] ) {
		const k = dir.replace( '-', '' );
		const id = page( 'QA draw ' + dir, [ html( 'b' + k, draw( { weeline_draw_dir: dir } ) ), box( 'c' + k, Object.assign( draw( { weeline_draw_dir: dir } ), { weeline_draw_target: '.lg path' } ) ) ] );
		const { fr, logs } = await run( browser, id, { wait: 3000 } );
		for ( const key of [ 't-b' + k, 't-c' + k ] ) {
			const end = last( fr, key );
			ok( end.every( dir === 'in' ? full : gone ), `${ dir } / ${ key }: ends ${ dir === 'in' ? 'fully drawn' : 'fully erased' }`, JSON.stringify( end ) );
			const mid = fr.find( ( f ) => f.e[ key ].every( ( v ) => v[ 1 ] > 0.2 && v[ 1 ] < 0.8 && v[ 0 ] === 0 ) || f.e[ key ].every( ( v ) => v[ 0 ] > 0.2 && v[ 0 ] < 0.8 ) );
			ok( !! mid, `${ dir } / ${ key }: passes through a mid state` );
			if ( dir === 'in' ) {
				const start = fr.findIndex( ( f ) => f.e[ key ][ 0 ][ 1 ] > 0 );
				ok( fr.slice( 0, start ).every( ( f ) => ! f.e[ key ] || gone( f.e[ key ][ 0 ] ) ), `${ key }: no frame of a finished outline before the draw`, 'a drawn frame before start' );
			}
		}
		ok( ! logs.length, `${ dir }: no console errors`, JSON.stringify( logs ) );
	}

	// Hold fixes. Out: the stroke must never be hidden (by the hold) before the erase; a delay keeps the drawn state on screen long enough to count.
	const outp = page( 'QA draw out hold', [ html( 'bho', draw( { weeline_draw_dir: 'out', weeline_draw_delay: 0.6 } ) ) ] );
	const ho = await run( browser, outp, { wait: 2500 } );
	const firstFull = ho.fr.findIndex( ( f ) => f.e[ 't-bho' ].every( full ) );
	const hiddenBefore = firstFull < 0 ? -1 : ho.fr.slice( 0, firstFull ).filter( ( f ) => f.e[ 't-bho' ].some( gone ) ).length;
	ok( firstFull >= 0 && hiddenBefore === 0, `out: ${ hiddenBefore } frames with a hidden stroke before the drawn state`, 'first drawn frame ' + firstFull );
	ok( ho.fr.slice( 0, ho.fr.findIndex( ( f ) => f.e[ 't-bho' ].some( ( v ) => v[ 0 ] > 0 ) ) ).every( ( f ) => f.e[ 't-bho' ].every( full ) ), 'out: drawn on every frame until the erase starts' );
	ok( last( ho.fr, 't-bho' ).every( gone ), 'out: ends erased' );

	// Fade: the fill is transparent on the first painted frame and until the stroke is drawn.
	const fade = page( 'QA draw fade hold', [ html( 'bfd', draw( { weeline_draw_fill: 'fade', weeline_draw_dur: 1 } ), SVGF ) ] );
	const fd = await run( browser, fade, { wait: 3000 } );
	const drawnAt = fd.fr.findIndex( ( f ) => f.e[ 't-bfd' ].every( full ) );
	const fills = fd.fr.slice( 0, drawnAt ).map( ( f ) => f.fo );
	ok( fd.fr[ 0 ].fo === 0, `fade: fill-opacity ${ fd.fr[ 0 ].fo } on the first painted frame`, 'expected 0' );
	ok( drawnAt > 0 && fills.every( ( v ) => v === 0 ), `fade: fill-opacity 0 on all ${ fills.length } frames before the stroke is drawn`, 'max ' + Math.max( ...fills ) );
	ok( fd.fr[ fd.fr.length - 1 ].fo > 0.99, 'fade: the fill ends fully visible', String( fd.fr[ fd.fr.length - 1 ].fo ) );

	const view = page( 'QA draw view', [ spacer( 's1' ), html( 'bview', draw( { weeline_draw_start: 'view' } ) ), spacer( 's2' ) ] );
	const v = await run( browser, view, { wait: 2500, scroll: ( p ) => p.evaluate( () => {
		window.__scrollAt = performance.now();
		scrollTo( 0, 1200 );
	} ) } );
	const t = v.fr.findIndex( ( f ) => f.e[ 't-bview' ][ 0 ][ 1 ] > 0 );
	// By time, not frame count: a slow page records fewer frames before the scroll.
	ok( t > 0 && v.fr.slice( 0, t ).every( ( f ) => gone( f.e[ 't-bview' ][ 0 ] ) ) && v.fr[ t ].t >= v.scrolledAt, 'view: nothing drawn until scrolled in',
		`first drawn at ${ t >= 0 ? Math.round( v.fr[ t ].t ) : '-' } ms, scrolled at ${ Math.round( v.scrolledAt ) } ms` );
	ok( last( v.fr, 't-bview' ).every( full ), 'view: drawn after the scroll', JSON.stringify( [ v.fr.length, last( v.fr, 't-bview' ), v.logs ] ) );

	const rm = await run( browser, page( 'QA draw rm', [ html( 'brm', draw() ) ] ), { wait: 800, ctx: { reducedMotion: 'reduce' } } );
	ok( rm.fr.every( ( f ) => f.e[ 't-brm' ].every( full ) ), 'reduced motion: fully drawn in every frame' );

	const mob = page( 'QA draw mobile', [ html( 'bmob', draw( { weeline_mobile_off: 'yes' } ) ) ] );
	const m = await run( browser, mob, { wait: 2500, ctx: { viewport: { width: 390, height: 800 }, isMobile: true } } );
	ok( last( m.fr, 't-bmob' ).every( full ) && m.fr.every( ( f ) => ! f.e[ 't-bmob' ].some( ( v ) => v[ 1 ] > 0 && v[ 1 ] < 1 ) ), 'mobile off: never animates at 390px' );
	const d = await run( browser, mob, { wait: 2500 } );
	ok( d.fr.some( ( f ) => f.e[ 't-bmob' ].some( ( v ) => v[ 1 ] > 0.1 && v[ 1 ] < 0.9 ) ), 'mobile off: animates at 1280px' );

	const fs1 = page( 'QA draw failsafe', [ html( 'bfs', draw() ) ] );
	const f = await run( browser, fs1, { wait: 2500, before: ( p ) => p.route( '**/draw-*.js*', ( r ) => r.abort() ) } );
	ok( last( f.fr, 't-bfs' ).every( full ), 'lazy chunk blocked: SVG ends fully drawn' );

	// A Timeline (Q-077, D-54): a heading, an HTML SVG with only a Draw (0.5s after the
	// Timeline's start, 1s, linear) and one with an Appear at 1s and a Draw 0.25s after it.
	// Measured against the Timeline's own clock (its handle's time(), recorded each frame).
	const tlPage = page( 'QA draw timeline', [ { id: 'tl', elType: 'container', isInner: false, settings: { content_width: 'full', weeline_type: 'timeline', _element_id: 't-tl' }, elements: [
		{ id: 'tlh', elType: 'widget', widgetType: 'heading', isInner: false, settings: { title: 'Drawn in a Timeline', weeline_type: 'reveal', weeline_effect: 'fade', weeline_duration: 1 }, elements: [] },
		html( 'tld', draw( { weeline_draw_start: 'view', weeline_draw_delay: 0.5 } ) ),
		html( 'tli', Object.assign( draw( { weeline_draw_delay: 0.25 } ), { weeline_type: 'reveal', weeline_effect: 'fade', weeline_duration: 0.5, weeline_position: '1' } ) ),
	] } ] );
	const tlr = await run( browser, tlPage, { wait: 2500 } );
	const onClock = tlr.fr.filter( ( fr ) => null !== fr.tl );
	ok( onClock.length > 60 && ! tlr.logs.length, `timeline: ${ onClock.length } frames on the Timeline's clock, no console error`, JSON.stringify( tlr.logs ) );
	const before = ( id, until ) => tlr.fr.filter( ( fr ) => null === fr.tl || fr.tl < until - 0.02 ).every( ( fr ) => fr.e[ id ].every( gone ) );
	ok( before( 't-tld', 0.5 ), 'timeline: the Draw-only SVG shows no stroke before 0.5s on the Timeline (no flash, under the hold or after)' );
	ok( before( 't-tli', 1.25 ), 'timeline: the Appear + Draw SVG shows no stroke before 1.25s (its In at 1s + 0.25s)' );
	const near = ( list, at, width = 0.04 ) => list.filter( ( fr ) => Math.abs( fr.tl - at ) <= width );
	const mid = near( onClock, 1.0 );
	ok( mid.length && mid.every( ( fr ) => fr.e[ 't-tld' ].every( ( v ) => 0 === v[ 0 ] && Math.abs( v[ 1 ] - 0.5 ) < 0.08 ) ), 'timeline: at 1.0s the Draw-only SVG is half drawn (linear, 0.5 → 1.5s)', JSON.stringify( mid.map( ( fr ) => [ fr.tl, fr.e[ 't-tld' ][ 0 ] ] ) ) );
	const mid2 = near( onClock, 1.75 );
	ok( mid2.length && mid2.every( ( fr ) => fr.e[ 't-tli' ].every( ( v ) => 0 === v[ 0 ] && Math.abs( v[ 1 ] - 0.5 ) < 0.08 ) ), 'timeline: at 1.75s the Appear + Draw SVG is half drawn (1.25 → 2.25s)', JSON.stringify( mid2.map( ( fr ) => [ fr.tl, fr.e[ 't-tli' ][ 0 ] ] ) ) );
	ok( last( tlr.fr, 't-tld' ).every( full ) && last( tlr.fr, 't-tli' ).every( full ), 'timeline: both end fully drawn' );
	ok( onClock.filter( ( fr ) => fr.tl >= 1.52 ).every( ( fr ) => fr.e[ 't-tld' ].every( full ) ), 'timeline: drawn once, never restarted by the standalone runtime (start: view)' );

	// Flash watcher (lib.mjs) with its control: a Draw-in outline must never be seen drawn before the
	// runtime took over (it sets pathLength); with the hold stripped the same watcher must see it.
	const flashPage = page( 'QA draw flash', [ html( 'bfl', draw() ) ] );
	for ( const control of [ false, true ] ) {
		const c = await browser.newContext( { viewport: { width: 1280, height: 800 } } );
		await login( c );
		const p = await c.newPage();
		await watchFlash( p, { selector: '#t-bfl path#p1', control,
			started: '(el)=>el.hasAttribute("pathLength")',
			finished: '(el)=>{const cs=getComputedStyle(el);const d=parseFloat(cs.strokeDasharray);return !(d>=100000)&&(parseFloat(cs.strokeDashoffset)||0)===0}' } );
		await p.goto( flashPage.url );
		await p.waitForTimeout( 600 );
		const w = await readFlash( p );
		await c.close();
		console.log( `        flash watcher${ control ? ' CONTROL (hold stripped)' : '' }: ${ w.frames } frames, ${ w.flashes } flash frames` );
		ok( w.frames > 0, `flash ${ control ? 'control' : 'watcher' }: counted frames`, JSON.stringify( w ) );
		ok( control ? w.flashes > 0 : 0 === w.flashes, control ? 'flash control: the watcher sees the flash once the hold is stripped' : 'flash: no frame of a finished outline before the runtime', JSON.stringify( w ) );
	}

	const bad = await run( browser, page( 'QA draw bad', [ box( 'cbad', draw( { weeline_draw_target: 'path[[ ::bad' } ) ) ] ), { wait: 2000 } );
	// The one thing it may say: a single warning that names the selector (engine/dom.js).
	ok( last( bad.fr, 't-cbad' ).every( full ) && 1 === bad.logs.length && /"path\[\[ ::bad" is not a valid CSS selector; ignored\.$/.test( bad.logs[ 0 ] ), 'bad selector: drawn, one warning, no console error', JSON.stringify( bad.logs ) );
} finally {
	await browser.close();
	cleanup();
}
console.log( failed ? `\n${ failed } failed` : '\nall passed' );
process.exit( failed ? 1 : 0 );
