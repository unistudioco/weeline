#!/usr/bin/env node
/**
 * Motion kit tests: every module of assets/src/js/kit, checked with exact
 * numbers on a paused, hand-stepped clock.
 *
 *     node tests/kit/run.mjs            # all tests
 *     node tests/kit/run.mjs pin split  # tests whose name contains a word
 *
 * Serves tests/kit with Vite (port 5180) for the run. Expected values come
 * from definitions (e.g. out(4) at half time = 1 - 0.5^4), never from another
 * engine.
 *
 * Ported from ns-framework scripts/motion-parity/kit.mjs (@62ac893): the tests
 * of the kit itself. Tests of Weeline widgets stayed there; tests of the
 * Timeline, Interactions and Scroll runtimes return as those are ported.
 * The Mouse and Velocity Skew tests are new: the source had none; so are the
 * tests of the hold, smooth scrolling and smooth anchor links. The Animated Text
 * tests are the source's, plus new ones for hover, delay, Gradient Sweep, reduced
 * motion, destroy() and the lazy chunk.
 */
import { createRequire } from 'node:module';
import { spawn, execSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const ROOT = path.resolve( HERE, '../..' );
// Playwright and its Chromium come with the machine (cloud containers) or
// from a global install; resolve it from wherever node can find it.
const { chromium } = loadPlaywright();

function loadPlaywright() {
    const require = createRequire( import.meta.url );
    try {
        return require( process.env.PLAYWRIGHT_MODULE || 'playwright' );
    } catch {
        // Not in this project: try the global install (npm root -g).
        const globalRoot = execSync( 'npm root -g', { encoding: 'utf8' } ).trim();
        return require( path.join( globalRoot, 'playwright' ) );
    }
}
const URL = 'http://localhost:5180/';
const filters = process.argv.slice( 2 );

// ── server + browser ─────────────────────────────────────────────────────────

function startServer() {
    return new Promise( ( resolve, reject ) => {
        const proc = spawn( path.join( ROOT, 'node_modules/.bin/vite' ), [ '--config', 'tests/kit/vite.config.js' ], { cwd: ROOT, stdio: [ 'ignore', 'pipe', 'pipe' ] } );
        let out = '';
        const ready = setInterval( async () => {
            try {
                const r = await fetch( URL );
                if ( r.ok ) { clearInterval( ready ); resolve( proc ); }
            } catch { /* not yet */ }
        }, 200 );
        proc.stdout.on( 'data', ( d ) => { out += d; } );
        proc.stderr.on( 'data', ( d ) => { out += d; } );
        proc.on( 'exit', ( code ) => { clearInterval( ready ); reject( new Error( `vite exited ${ code }: ${ out }` ) ); } );
        setTimeout( () => { clearInterval( ready ); reject( new Error( 'vite did not start: ' + out ) ); }, 20000 );
    } );
}

function browserExe() {
    const roots = [ path.join( os.homedir(), 'Library', 'Caches', 'ms-playwright' ), path.join( os.homedir(), '.cache', 'ms-playwright' ) ];
    const found = [];
    const walk = ( dir, d ) => {
        if ( d > 5 || ! fs.existsSync( dir ) ) return;
        for ( const e of fs.readdirSync( dir, { withFileTypes: true } ) ) {
            const p = path.join( dir, e.name );
            if ( e.isFile() && [ 'Google Chrome for Testing', 'Chromium', 'chrome' ].includes( e.name ) ) found.push( p );
            else if ( e.isDirectory() && ! e.name.startsWith( 'ffmpeg' ) ) walk( p, d + 1 );
        }
    };
    roots.forEach( ( r ) => walk( r, 0 ) );
    return process.env.MOTION_PARITY_BROWSER || found.sort().reverse()[ 0 ];
}

// ── test plumbing ────────────────────────────────────────────────────────────

const tests = [];
const test = ( name, fn, opts = {} ) => tests.push( { name, fn, opts } );
let browser;

/**
 * Fake time, paused at 2026-01-01 00:00:00 UTC. Installed a second earlier:
 * the installed clock runs until it is paused, and pausing at the very time
 * it was installed at threw "Cannot fast-forward to the past" whenever a
 * millisecond went by in between, on a busy machine (Q-143).
 */
async function pauseClock( page ) {
    const at = new Date( '2026-01-01T00:00:00Z' );
    await page.clock.install( { time: new Date( at.getTime() - 1000 ) } );
    await page.clock.pauseAt( at );
}

async function fresh( { width = 1200, height = 800, reduced = false } = {} ) {
    const ctx = await browser.newContext( { viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference' } );
    const page = await ctx.newPage();
    const errors = [];
    page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
    await pauseClock( page );
    await page.goto( URL );
    await page.waitForFunction( () => true === window.kitReady );
    page.errors = errors;
    page.ctx = ctx;
    return page;
}

const step = ( page, seconds ) => page.clock.runFor( Math.round( seconds * 1000 ) );
const frames = ( page, n = 2 ) => page.clock.runFor( 17 * n );

function near( actual, expected, tol, what ) {
    if ( ! ( Math.abs( actual - expected ) <= tol ) ) throw new Error( `${ what }: expected ${ expected } ±${ tol }, got ${ actual }` );
}
function ok( cond, what ) {
    if ( ! cond ) throw new Error( what );
}
function eq( actual, expected, what ) {
    const a = JSON.stringify( actual );
    const e = JSON.stringify( expected );
    if ( a !== e ) throw new Error( `${ what }: expected ${ e }, got ${ a }` );
}

// In-page helpers, installed per page.
const HELPERS = `
    window.$ = ( s ) => document.querySelector( s );
    window.tx = ( el ) => new DOMMatrixReadOnly( getComputedStyle( typeof el === 'string' ? $( el ) : el ).transform ).m41;
    window.top_ = ( el ) => ( typeof el === 'string' ? $( el ) : el ).getBoundingClientRect().top;
    window.docTop = ( el ) => ( typeof el === 'string' ? $( el ) : el ).getBoundingClientRect().top + scrollY;
    window.stage = ( html ) => { $( '#stage' ).innerHTML = html; };
`;
async function setup( page, html ) {
    await page.evaluate( HELPERS );
    if ( html ) await page.evaluate( ( h ) => window.stage( h ), html );
}
// Native scroll and media-query events are dispatched by the browser's real
// frames, which the paused clock doesn't advance: wait for the real event, then
// step virtual time.
async function scrollTo( page, y ) {
    await page.evaluate( ( v ) => new Promise( ( resolve ) => {
        if ( Math.round( window.scrollY ) === Math.round( v ) ) return resolve();
        window.addEventListener( 'scroll', () => resolve(), { once: true } );
        window.scrollTo( 0, v );
    } ), y );
    await frames( page, 2 );
}
async function realFrames( page ) {
    await page.waitForTimeout( 80 ); // real time: lets native events through
    await frames( page, 2 );
}

// Read an element's translation from its computed transform.
const txOf = ( page, sel ) => page.evaluate( ( s ) => new DOMMatrixReadOnly( getComputedStyle( document.querySelector( s ) ).transform ).m41, sel );
const tyOf = ( page, sel ) => page.evaluate( ( s ) => new DOMMatrixReadOnly( getComputedStyle( document.querySelector( s ) ).transform ).m42, sel );

// ── tests ────────────────────────────────────────────────────────────────────

test( 'ease: Weeline words are the curves Motion always used', async () => {
    const page = await fresh();
    const r = await page.evaluate( () => {
        const f = ( n, t ) => window.kit.easeFunction( n )( t );
        return {
            smooth: f( 'smooth', 0.3 ), inout: f( 'in-out', 0.3 ), over: f( 'overshoot', 0.3 ), lin: f( 'linear', 0.3 ),
            power: f( 'power2.inOut', 0.3 ), none: f( 'none', 0.3 ), garbage: f( 'not-an-ease', 0.5 ), def: f( undefined, 0.5 ),
            bezier: typeof window.kit.ease( 'cubic-bezier(0.22, 1, 0.36, 1)' ), bezierMid: f( 'cubic-bezier(0, 0, 1, 1)', 0.5 ),
            expo0: f( 'expo', 0 ), expo1: f( 'expo', 1 ), sharp1: f( 'sharp', 1 ),
        };
    } );
    near( r.smooth, 1 - Math.pow( 0.7, 5 ), 1e-6, 'smooth = quintic out' );
    near( r.inout, 4 * Math.pow( 0.3, 3 ), 1e-6, 'in-out = cubic in-out' );
    const s = 1.7, t = 0.3 - 1;
    near( r.over, 1 + ( s + 1 ) * t * t * t + s * t * t, 1e-6, 'overshoot = back out (1.7)' );
    near( r.lin, 0.3, 1e-9, 'linear' );
    near( r.power, r.inout, 1e-9, 'power2.inOut = in-out' );
    near( r.none, 0.3, 1e-9, 'none = linear' );
    near( r.garbage, 1 - Math.pow( 0.5, 4 ), 1e-6, 'unknown → default out(4)' );
    near( r.def, 1 - Math.pow( 0.5, 4 ), 1e-6, 'no ease → default out(4)' );
    ok( 'function' === r.bezier, 'cubic-bezier → a function' );
    near( r.bezierMid, 0.5, 1e-3, 'cubic-bezier(0,0,1,1) is linear' );
    near( r.expo0, 0, 1e-9, 'expo starts at 0' );
    near( r.expo1, 1, 1e-9, 'expo ends at 1' );
    near( r.sharp1, 1, 1e-9, 'sharp ends at 1' );
    return page;
} );

test( 'defaults: 0.4 s with out(4)', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="b"></div>' );
    await page.evaluate( () => { window.anim = window.kit.to( '#b', { x: 100 } ); } );
    await step( page, 0.2 );
    // The animation starts on the next frame, so at "0.2 s" its own clock can be
    // a few ms either side (Q-082): check the curve at the time it reports.
    const at = await page.evaluate( () => ( { x: tx( '#b' ), t: window.anim.currentTime, d: window.anim.duration } ) );
    near( at.d, 0.4, 1e-9, 'duration 0.4 s by default' );
    near( at.t, 0.2, 0.034, 'about 0.2 s in (within two frames)' );
    near( at.x, 100 * ( 1 - Math.pow( 1 - at.t / 0.4, 4 ) ), 0.6, `x follows out(4) at ${ at.t } s` );
    await step( page, 0.25 );
    near( await page.evaluate( () => tx( '#b' ) ), 100, 0.01, 'x at the end' );
    return page;
} );

test( 'reduced motion: animations finish almost at once', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, '<div class="box" id="b"></div>' );
    await page.evaluate( () => void window.kit.to( '#b', { x: 100, duration: 1, ease: 'linear' } ) );
    await frames( page, 3 );
    near( await page.evaluate( () => tx( '#b' ) ), 100, 0.01, 'x after 3 frames' );
    ok( await page.evaluate( () => window.kit.prefersReducedMotion() ), 'prefersReducedMotion()' );
    return page;
} );

test( 'player settles: under reduced motion play() lands on the end, also when it comes before the animation (fonts still loading)', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, '<div class="box" id="a"></div><div class="box" id="b"></div><div class="box" id="c"></div>' );
    const at = await page.evaluate( () => {
        const anim = ( sel ) => window.kit.to( sel, { x: [ 0, 100 ], duration: 1, ease: 'linear', autoplay: false } );
        // Attached, then played.
        const a = window.createPlayer( { settles: true } );
        a.attach( anim( '#a' ) );
        a.play();
        // Played first: a Split entrance whose fonts are still loading.
        const b = window.createPlayer( { settles: true } );
        b.play();
        b.attach( anim( '#b' ) );
        // Without settles nothing changes: attached and played, it is on its way.
        const c = window.createPlayer();
        c.attach( anim( '#c' ) );
        c.play();
        return { a: tx( '#a' ), b: tx( '#b' ), c: tx( '#c' ) };
    } );
    near( at.a, 100, 0.01, 'attached then played: at the end at once' );
    near( at.b, 100, 0.01, 'played before attach: the new animation lands on the end' );
    ok( at.c < 100, 'without settles the animation is not jumped (x ' + at.c + ')' );
    return page;
} );

test( 'set, fromTo, kill', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="b"></div>' );
    await page.evaluate( () => void window.kit.set( '#b', { x: 50 } ) );
    near( await page.evaluate( () => tx( '#b' ) ), 50, 0.01, 'set x' );
    await page.evaluate( () => void window.kit.fromTo( '#b', { x: 0 }, { x: 200, duration: 1, ease: 'linear' } ) );
    await step( page, 0.5 );
    near( await page.evaluate( () => tx( '#b' ) ), 100, 3.5, 'fromTo halfway (± one 17 ms frame at 200 px/s)' );
    await page.evaluate( () => void window.kit.kill( '#b' ) );
    const atKill = await page.evaluate( () => tx( '#b' ) );
    await step( page, 0.5 );
    near( await page.evaluate( () => tx( '#b' ) ), atKill, 0.01, 'kill stops it where it is' );
    return page;
} );

test( 'timeline + dock handle', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="a"></div><div class="box" id="c"></div>' );
    await page.evaluate( () => {
        const tl = window.kit.timeline( { autoplay: false } );
        tl.add( '#a', { x: 100, duration: 1, ease: 'linear' } ).add( '#c', { x: 100, duration: 1, ease: 'linear' } );
        window.h = window.kit.timelineHandle( tl );
        window.h.time( 1.5 );
    } );
    await frames( page, 1 );
    near( await page.evaluate( () => tx( '#a' ) ), 100, 0.01, 'first child done at 1.5 s' );
    near( await page.evaluate( () => tx( '#c' ) ), 50, 0.01, 'second child halfway at 1.5 s' );
    near( await page.evaluate( () => window.h.progress() ), 0.75, 1e-6, 'progress()' );
    ok( true === await page.evaluate( () => window.h.paused() ), 'paused() before play' );
    await page.evaluate( () => { window.h.timeScale( 2 ); window.h.play(); } );
    await step( page, 0.3 );
    near( await page.evaluate( () => window.h.time() ), 2, 0.01, 'played at 2× to the end' );
    ok( false === await page.evaluate( () => window.h.isActive() ), 'not active once complete' );
    await page.evaluate( () => window.h.restart() );
    await step( page, 0.25 );
    near( await page.evaluate( () => window.h.time() ), 0.5, 0.02, 'restart at 2×: 0.5 s after 0.25 s' );
    return page;
} );

test( 'timeline: steps take Weeline ease names too', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="e"></div>' );
    await page.evaluate( () => {
        const tl = window.kit.timeline( { autoplay: false } );
        tl.add( '#e', { x: { from: 0, to: 100 }, duration: 1, ease: 'expo.inOut' }, 0 );
        tl.seek( 0.25 );
    } );
    const x = await txOf( page, '#e' );
    ok( x < 5, `expo.inOut is barely moving a quarter in (got ${ x.toFixed( 1 ) }; linear would be 25)` );
} );

test( 'clearProps: a cleared transform leaves nothing for the next move to bring back', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="cp"></div>' );
    const r = await page.evaluate( async () => {
        const { to, clearProps } = window.kit;
        const el = document.getElementById( 'cp' );
        const a = to( el, { scale: { from: 0.5, to: 1 }, rotate: { from: 30, to: 0 }, opacity: { from: 0, to: 1 }, duration: 1, autoplay: false } );
        a.seek( 0.3 );                       // interrupted mid-way: scale and rotate caught part-way
        clearProps( el, 'transform,opacity' );
        const cleared = el.getAttribute( 'style' );
        to( el, { x: { from: 0, to: 10 }, duration: 0.01 } ).seek( 0.01 ); // a later, unrelated move
        return { cleared, after: el.style.transform };
    } );
    ok( ! r.cleared, `nothing inline after clearing (${ r.cleared })` );
    // skew( x, y ) is the kit's off-grid lean (OFF_GRID), square again at rest: not a stale part.
    ok( ! /scale|rotate\(/.test( r.after ), `the next move carries no stale scale or rotation (${ r.after })` );
} );

test( 'Off grid: a move leans its elements a hair (OFF_GRID) while it runs, square again at rest; plain objects, opacity-only tweens and fixed elements untouched', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="og"></div><div class="box" id="og2"></div><div style="position:fixed;top:0"><div class="box" id="og3"></div></div>' );
    const r = await page.evaluate( () => {
        const { to, timeline, OFF_GRID } = window.kit;
        const el = document.getElementById( 'og' );
        const a = to( el, { y: { from: 20, to: 0 }, duration: 1, autoplay: false } );
        a.seek( 0.5 );
        const during = el.style.transform;
        a.seek( 1 );
        const plain = { x: 0 };
        to( plain, { x: 10, duration: 0.01 } ).seek( 0.01 );
        const fade = document.getElementById( 'og2' );
        to( fade, { opacity: { from: 0, to: 1 }, duration: 1, autoplay: false } ).seek( 0.5 );
        const fading = fade.style.transform;
        const tl = timeline( { autoplay: false } );
        tl.add( fade, { scale: { from: 0.9, to: 1 }, duration: 1 }, 0 );
        tl.seek( 0.5 );
        const fixed = document.getElementById( 'og3' );
        to( fixed, { y: { from: 20, to: 0 }, duration: 1, autoplay: false } ).seek( 0.5 );
        return { OFF_GRID, during, after: el.style.transform, plainKeys: Object.keys( plain ), fading, step: fade.style.transform, fixed: fixed.style.transform };
    } );
    ok( r.during.includes( `skew(0deg, ${ r.OFF_GRID }deg)` ), `leaning while moving (${ r.during })` );
    ok( /skew\(0deg(, 0deg)?\)/.test( r.after ), `square at rest (${ r.after })` );
    eq( r.plainKeys.join(), 'x', 'a plain object gets no lean' );
    eq( r.fading, '', 'an opacity-only tween writes no transform' );
    ok( r.step.includes( `skew(0deg, ${ r.OFF_GRID }deg)` ), `a Timeline step that scales leans too (${ r.step })` );
    ok( ! /skew/.test( r.fixed ), `not inside a fixed element, where the lean makes it worse (${ r.fixed })` );
} );

test( 'Off grid: square again when a move has played back to its start, on a timeline or alone, and turned while it goes (Q-164)', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="h" data-weeline-trigger="hover" data-weeline-trigger-anim="to: {scale: 1.1}; duration: 0.5;"></div>
        <div class="box" id="two" data-weeline-trigger="click" data-weeline-trigger-anim="[ {to: {y: -20}, duration: 0.3}, {to: {scale: 1.2}, duration: 0.3, position: 0.3, ease: 'spring-gentle'} ]"></div>
        <div class="box" id="s"></div>` );
    const turnOf = ( sel ) => page.evaluate( ( q ) => { const m = new DOMMatrixReadOnly( getComputedStyle( $( q ) ).transform ); return Math.atan2( m.b, m.a ) * 180 / Math.PI; }, sel );
    const send = ( sel, type ) => page.evaluate( ( [ q, t ] ) => { $( q ).dispatchEvent( new MouseEvent( t ) ); }, [ sel, type ] );
    await page.evaluate( () => {
        window.weeline.engine.init();
        window.alone = window.kit.to( $( '#s' ), { x: 50, duration: 0.5, autoplay: false } );
        window.alone.play();
    } );
    for ( const round of [ 1, 2 ] ) {
        await send( '#h', 'mouseenter' );
        await send( '#two', 'click' );
        await step( page, 0.2 );
        near( await turnOf( '#h' ), 0.05, 0.001, `round ${ round }: turned on the way in` );
        near( await turnOf( '#two' ), 0.05, 0.001, `round ${ round }: the first of two steps too` );
        await step( page, 2.5 );
        near( await turnOf( '#h' ), 0, 0.0001, `round ${ round }: square when grown` );
        near( await turnOf( '#two' ), 0, 0.0001, `round ${ round }: square after both steps` );
        await send( '#h', 'mouseleave' );
        await send( '#two', 'click' );
        await step( page, 0.2 );
        near( await turnOf( '#h' ), 0.05, 0.001, `round ${ round }: turned on the way back` );
        await step( page, 2.5 );
        near( await turnOf( '#h' ), 0, 0.0001, `round ${ round }: square after the pointer has left` );
        near( await turnOf( '#two' ), 0, 0.0001, `round ${ round }: square after the second click` );
    }
    near( await turnOf( '#s' ), 0, 0.0001, 'alone: square at the end' );
    await page.evaluate( () => { window.alone.seek( 0.2 ); } );
    near( await turnOf( '#s' ), 0.05, 0.001, 'alone, sought back into the move: turned' );
    await page.evaluate( () => { window.alone.seek( 0 ); } );
    near( await turnOf( '#s' ), 0, 0.0001, 'alone, sought to its start: square' );
    return page;
} );

test( 'Off grid: never with a blur (Chrome drops text that is both), on the element, a parent or a child, together or apart, and leaning again after', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="b1"></div><div class="box" id="b2"></div><div id="b3"><div class="box" id="b3c"></div></div><div id="b4"><div class="box" id="b4c"></div></div><div class="box" id="b5" style="filter:blur(1px)"></div><div class="box" id="b6"></div>' );
    const r = await page.evaluate( () => {
        const { to, timeline, set } = window.kit;
        const q = ( id ) => document.getElementById( id );
        const leans = ( el ) => /skew\(0deg, 0\.05deg\)/.test( el.style.transform );
        const half = { duration: 1, autoplay: false };
        const move = { y: { from: 20, to: 0 } };
        const blur = { filter: { from: 'blur(4px)', to: 'blur(1px)' } };
        const out = {};
        to( q( 'b1' ), { ...move, ...blur, ...half } ).seek( 0.5 );
        out.together = leans( q( 'b1' ) );
        // Apart, as Keyframes write them: the move is built before the blur.
        const tl = timeline( { autoplay: false } );
        tl.add( q( 'b2' ), { ...move, duration: 1 }, 0 );
        tl.add( q( 'b2' ), { ...blur, duration: 1 }, 0 );
        tl.seek( 0.5 );
        out.apart = leans( q( 'b2' ) );
        const parent = to( q( 'b3' ), { ...move, ...half } );
        parent.seek( 0.2 );
        out.before = leans( q( 'b3' ) );
        set( q( 'b3c' ), { filter: 'blur(3px)' } );
        parent.seek( 0.4 );
        out.child = leans( q( 'b3' ) );
        q( 'b3c' ).style.filter = '';
        parent.seek( 0.6 );
        out.after = leans( q( 'b3' ) );
        // Once a blur is over, a later move (a hover) leans again.
        to( q( 'b1' ), { ...blur, ...half } ).seek( 1 );
        q( 'b1' ).style.filter = '';
        to( q( 'b1' ), { scale: 1.1, ...half } ).seek( 0.5 );
        out.later = leans( q( 'b1' ) );
        const child = to( q( 'b4c' ), { ...move, ...half } );
        to( q( 'b4' ), { ...blur, ...half } ).seek( 0.5 );
        child.seek( 0.5 );
        out.parent = leans( q( 'b4c' ) );
        to( q( 'b5' ), { ...move, ...half } ).seek( 0.5 );
        out.css = leans( q( 'b5' ) );
        to( q( 'b6' ), { ...move, filter: { from: 'brightness(0.5)', to: 'brightness(1)' }, ...half } ).seek( 0.5 );
        out.brightness = leans( q( 'b6' ) );
        return out;
    } );
    eq( JSON.stringify( r ), JSON.stringify( { together: false, apart: false, before: true, child: false, after: true, later: true, parent: false, css: false, brightness: true } ), 'leans only where nothing near is blurred' );
} );

test( 'Off grid: text the kit scales grows evenly, frame to frame (no pixel-snapped baselines)', async () => {
    const page = await fresh( { width: 720, height: 300 } );
    await page.addStyleTag( { content: 'html,body{background:#fff!important}' } );
    await setup( page, '<div id="sh" style="position:absolute;top:0;left:0;width:720px;height:300px;display:flex;align-items:center;justify-content:center"><h1 style="margin:0;font:600 58px/1.08 -apple-system,Helvetica,sans-serif;color:#000;text-align:center">Your only limit<br>is your creativity.</h1></div>' );
    // `flat`: the same move square (skew 0), as Chrome draws it without the lean.
    const roughnessOf = async ( flat ) => {
        const spread = [];
        await page.evaluate( ( f ) => {
            const el = document.getElementById( 'sh' );
            const params = { scale: { from: 1, to: 1.0175 }, duration: 1, ease: 'linear', autoplay: false };
            if ( f ) params.skew = '0deg, 0deg';
            window.__sh = window.kit.to( el, params );
        }, flat );
        for ( let i = 0; i < 26; i++ ) {
            await page.evaluate( ( t ) => { window.__sh.seek( t ); }, i / 26 ); // short of the end: at rest the turn comes off
            spread.push( verticalSpread( await page.screenshot() ) );
        }
        const d1 = spread.slice( 1 ).map( ( v, i ) => v - spread[ i ] );
        const d2 = d1.slice( 1 ).map( ( v, i ) => v - d1[ i ] );
        const mean = d1.reduce( ( a, b ) => a + b, 0 ) / d1.length;
        return Math.sqrt( d2.reduce( ( a, b ) => a + b * b, 0 ) / d2.length ) / Math.abs( mean );
    };
    const kit = await roughnessOf( false );
    const flat = await roughnessOf( true );
    ok( kit < 1.5, `the kit's scale is smooth: roughness ${ kit.toFixed( 2 ) } (square, as Chrome snaps it: ${ flat.toFixed( 2 ) })` );
} );

/**
 * How far the ink of a screenshot spreads vertically (a weighted standard
 * deviation of dark pixels by row): grows smoothly as smoothly scaled text grows.
 *
 * @param {Buffer} png A Playwright screenshot (8-bit RGB/RGBA, not interlaced).
 * @return {number}
 */
function verticalSpread( png ) {
    let pos = 8, width = 0, height = 0, channels = 4;
    const idat = [];
    while ( pos < png.length ) {
        const len = png.readUInt32BE( pos );
        const type = png.toString( 'ascii', pos + 4, pos + 8 );
        const data = png.subarray( pos + 8, pos + 8 + len );
        if ( 'IHDR' === type ) {
            width = data.readUInt32BE( 0 );
            height = data.readUInt32BE( 4 );
            channels = 6 === data[ 9 ] ? 4 : 3;
        } else if ( 'IDAT' === type ) {
            idat.push( data );
        }
        pos += 12 + len;
    }
    const raw = zlib.inflateSync( Buffer.concat( idat ) );
    const stride = width * channels;
    const rows = Buffer.alloc( height * stride );
    let prev = Buffer.alloc( stride );
    for ( let y = 0; y < height; y++ ) {
        const filter = raw[ y * ( stride + 1 ) ];
        const line = raw.subarray( y * ( stride + 1 ) + 1, ( y + 1 ) * ( stride + 1 ) );
        const out = rows.subarray( y * stride, ( y + 1 ) * stride );
        for ( let x = 0; x < stride; x++ ) {
            const a = x >= channels ? out[ x - channels ] : 0, b = prev[ x ], c = x >= channels ? prev[ x - channels ] : 0;
            const pa = Math.abs( b - c ), pb = Math.abs( a - c ), pc = Math.abs( a + b - 2 * c );
            const pred = [ 0, a, b, ( a + b ) >> 1, pa <= pb && pa <= pc ? a : ( pb <= pc ? b : c ) ][ filter ];
            out[ x ] = ( line[ x ] + pred ) & 255;
        }
        prev = out;
    }
    let sum = 0, mean = 0, sq = 0;
    const weight = new Float64Array( height );
    const paper = rows[ 5 * stride + 5 * channels ];
    for ( let y = 0; y < height; y++ ) {
        for ( let x = 0; x < width; x++ ) weight[ y ] += Math.max( 0, paper - rows[ y * stride + x * channels ] ) / 255;
        sum += weight[ y ];
        mean += weight[ y ] * y;
    }
    mean /= sum;
    for ( let y = 0; y < height; y++ ) sq += weight[ y ] * ( y - mean ) ** 2;
    return Math.sqrt( sq / sum );
}

test( 'timeline: numeric positions are seconds', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="a"></div>' );
    await page.evaluate( () => {
        const tl = window.kit.timeline( { autoplay: false } );
        tl.add( '#a', { x: 100, duration: 1, ease: 'linear' }, 0.5 );
        window.tlp = tl;
        tl.seek( 1 );
    } );
    await frames( page, 1 );
    near( await page.evaluate( () => tx( '#a' ) ), 50, 0.01, 'starts at 0.5 s: halfway at 1 s' );
    near( await page.evaluate( () => window.tlp.duration ), 1.5, 1e-6, 'duration 1.5 s' );
    return page;
} );

test( 'timeline: a later segment on the same property starts where the earlier one ended', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="a"></div>' );
    const ys = await page.evaluate( () => {
        const tl = window.kit.timeline( { autoplay: false } );
        tl.add( '#a', { y: { from: 0, to: -8 }, duration: 1, ease: 'linear' }, 0 );
        tl.add( '#a', { y: 0, duration: 1, ease: 'linear' }, 1 );
        return [ 1, 1.5, 2 ].map( ( t ) => { tl.seek( t ); return new DOMMatrixReadOnly( getComputedStyle( $( '#a' ) ).transform ).m42; } );
    } );
    near( ys[ 0 ], -8, 0.01, 'end of the first segment' );
    near( ys[ 1 ], -4, 0.01, 'halfway back' );
    near( ys[ 2 ], 0, 0.01, 'home' );
    return page;
} );

test( 'after(): engine time', async () => {
    const page = await fresh();
    await page.evaluate( () => { window.fired = false; window.kit.after( 0.5, () => { window.fired = true; } ); } );
    await step( page, 0.4 );
    ok( false === await page.evaluate( () => window.fired ), 'not yet at 0.4 s' );
    await step( page, 0.2 );
    ok( true === await page.evaluate( () => window.fired ), 'fired by 0.6 s' );
    return page;
} );

test( 'scroll: position forms', async () => {
    const page = await fresh( { width: 1200, height: 800 } );
    await setup( page, '<div style="height:1000px"></div><div id="t" style="height:200px"></div><div class="tall"></div>' );
    const r = await page.evaluate( () => {
        const p = ( spec, from ) => window.kit.parsePosition( spec, $( '#t' ), from );
        return { a: p( 'top 85%' ), b: p( 'bottom top' ), c: p( 'top+=20 top' ), d: p( '+=600', 320 ), e: p( 'center center' ), f: p( 'max' ), g: p( () => 'top top' ), h: p( 'top top+=80' ) };
    } );
    near( r.a, 1000 - 0.85 * 800, 0.5, "'top 85%'" );
    near( r.b, 1200, 0.5, "'bottom top'" );
    near( r.c, 1020, 0.5, "'top+=20 top'" );
    near( r.d, 920, 0.5, "'+=600' from 320" );
    near( r.e, 1000 + 100 - 400, 0.5, "'center center'" );
    ok( r.f > 4000, "'max' is the page's max scroll" );
    near( r.g, 1000, 0.5, 'a function' );
    near( r.h, 920, 0.5, "'top top+=80'" );
    return page;
} );

test( 'pin without spacing (Sticky): fixed at its line, then rests at its container’s bottom', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:500px"></div><div id="box" style="height:1500px;position:relative"><div id="s" style="height:50px;background:#0a0">sticky</div></div><div id="after" style="height:3000px"></div>' );
    await page.evaluate( () => {
        const el = $( '#s' ), c = $( '#box' );
        window.kit.scene( { trigger: el, pin: true, pinSpacing: false, start: 'top top+=80', end: () => '+=' + ( c.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom ) } );
    } );
    await frames( page, 2 );
    const afterTop = await page.evaluate( () => docTop( '#after' ) );
    near( afterTop, 2000, 0.5, 'no spacing: content below unmoved' );
    await scrollTo( page, 300 );
    near( await page.evaluate( () => top_( '#s' ) ), 200, 0.5, 'before the pin it scrolls with the page' );
    await scrollTo( page, 800 );
    near( await page.evaluate( () => top_( '#s' ) ), 80, 0.5, 'pinned at 80 px' );
    await scrollTo( page, 1800 );
    near( await page.evaluate( () => top_( '#s' ) ), 80, 0.5, 'still pinned near the end' );
    await scrollTo( page, 2600 );
    const r = await page.evaluate( () => ( { s: $( '#s' ).getBoundingClientRect().bottom, c: $( '#box' ).getBoundingClientRect().bottom } ) );
    near( r.s, r.c, 0.5, 'after the pin: its bottom rests on the container’s bottom' );
    return page;
} );

test( 'pin with spacing: holds at its line and pushes the content below by the pin length', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1000px"></div><section id="p" style="height:400px;background:#ddd">pinned</section><div id="next" style="height:3000px"></div>' );
    await page.evaluate( () => void window.kit.scene( { trigger: $( '#p' ), pin: true, start: 'top top', end: '+=600' } ) );
    await frames( page, 2 );
    near( await page.evaluate( () => docTop( '#next' ) ), 2000, 0.5, 'content below pushed by 600' );
    await scrollTo( page, 1300 );
    near( await page.evaluate( () => top_( '#p' ) ), 0, 0.5, 'pinned at the top' );
    await scrollTo( page, 1700 );
    near( await page.evaluate( () => top_( '#p' ) ), -100, 0.5, 'released at the end, scrolls on' );
    return page;
} );

test( 'page order: a pin above is measured before the Sticky below (the GSAP-era bug)', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:800px"></div><section id="track" style="height:400px">track</section><div id="box" style="height:1200px"><div id="s" style="height:50px">sticky</div></div><div class="tall"></div>' );
    // The Sticky's scene is created FIRST, like the page that showed the bug.
    await page.evaluate( () => {
        const el = $( '#s' ), c = $( '#box' );
        window.sticky = window.kit.scene( { trigger: el, pin: true, pinSpacing: false, start: 'top top+=80', end: () => '+=' + ( c.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom ) } );
        window.kit.scene( { trigger: $( '#track' ), pin: true, start: 'top top', end: '+=900' } );
    } );
    await frames( page, 3 );
    near( await page.evaluate( () => window.sticky.start ), 800 + 400 + 900 - 80, 0.5, 'Sticky starts below the track’s spacing' );
    await scrollTo( page, 1800 );
    const r = await page.evaluate( () => ( { s: $( '#s' ).getBoundingClientRect(), c: $( '#box' ).getBoundingClientRect() } ) );
    ok( r.s.top >= r.c.top - 0.5 && r.s.bottom <= r.c.bottom + 0.5, `Sticky inside its container (sticky ${ r.s.top }..${ r.s.bottom }, container ${ r.c.top }..${ r.c.bottom })` );
    return page;
} );

test( 'scrub: the animation follows the scroll, smoothed', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1000px"></div><div class="box" id="b"></div><div class="tall"></div>' );
    await page.evaluate( () => {
        const anim = window.kit.to( '#b', { x: [ 0, 1000 ], ease: 'linear', duration: 1, autoplay: false } );
        window.sc = window.kit.scene( { trigger: $( '#b' ), start: 'top bottom', end: 'bottom top', scrub: 1, animation: anim } );
    } );
    await frames( page, 2 );
    await scrollTo( page, 600 );
    const target = await page.evaluate( () => window.sc.progress * 1000 );
    const early = await page.evaluate( () => tx( '#b' ) );
    ok( early < target - 50, `smoothing: right after the scroll it trails (got ${ early }, target ${ target })` );
    await step( page, 2 );
    near( await page.evaluate( () => tx( '#b' ) ), target, 1, 'settles on the scroll position' );
    return page;
} );

test( 'actions and once', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1500px"></div><div class="box" id="b"></div><div class="box" id="o"></div><div class="tall"></div>' );
    await page.evaluate( () => {
        const anim = window.kit.to( '#b', { x: 100, duration: 0.5, ease: 'linear', autoplay: false } );
        window.kit.scene( { trigger: $( '#b' ), start: 'top 80%', end: 'bottom 20%', animation: anim, actions: 'play none none reverse' } );
        window.onceCount = 0;
        window.kit.scene( { trigger: $( '#o' ), start: 'top 80%', once: true, onEnter: () => window.onceCount++ } );
    } );
    await frames( page, 2 );
    near( await page.evaluate( () => tx( '#b' ) ), 0, 0.01, 'not played before entering' );
    await scrollTo( page, 1200 );
    await step( page, 0.6 );
    near( await page.evaluate( () => tx( '#b' ) ), 100, 0.01, 'played on enter' );
    await scrollTo( page, 0 );
    await step( page, 0.6 );
    near( await page.evaluate( () => tx( '#b' ) ), 0, 0.01, 'reversed on leave back' );
    await scrollTo( page, 1200 );
    await scrollTo( page, 0 );
    await scrollTo( page, 1200 );
    near( await page.evaluate( () => window.onceCount ), 1, 0, 'once: entered only once' );
    return page;
} );

test( 'jumping over a scene (page opened lower down) still fires enter then leave', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1000px"></div><div class="box" id="b"></div><div class="tall"></div>' );
    await scrollTo( page, 2500 ); // already past the scene before it exists
    await page.evaluate( () => {
        window.order = [];
        const anim = window.kit.to( '#b', { x: 100, duration: 0.4, ease: 'linear', autoplay: false } );
        window.kit.scene( { trigger: $( '#b' ), start: 'top 85%', end: 'bottom top', animation: anim, onEnter: () => window.order.push( 'enter' ), onLeave: () => window.order.push( 'leave' ) } );
    } );
    await step( page, 0.5 );
    ok( 'enter,leave' === await page.evaluate( () => window.order.join( ',' ) ), 'enter then leave, in order' );
    near( await page.evaluate( () => tx( '#b' ) ), 100, 0.01, 'the entrance played' );
    return page;
} );

test( 'snap: nearest point ahead among overlapping snapping scenes', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1000px"></div><div id="a" style="height:600px"></div><div id="c" style="height:600px"></div><div class="tall"></div>' );
    await page.evaluate( () => {
        window.a = window.kit.scene( { trigger: $( '#a' ), start: 'top top', end: 'bottom top', snap: [ 0, 1 ] } ); // 1000..1600
        window.c = window.kit.scene( { trigger: $( '#c' ), start: 'top 50%', end: 'bottom top', snap: [ 0, 0.5, 1 ] } ); // 1200..2200, points 1200/1700/2200
    } );
    await frames( page, 2 );
    await scrollTo( page, 1260 ); // travelling down: ahead are 1600, 1700, 2200 → 1600 (never 1200, behind)
    await step( page, 1.2 );
    near( await page.evaluate( () => scrollY ), 1600, 1, 'settled on the nearest point ahead' );
    await scrollTo( page, 1660 ); // down again: a has ended; ahead in c: 1700, 2200 → 1700
    await step( page, 1.2 );
    near( await page.evaluate( () => scrollY ), 1700, 1, 'nearest ahead again' );
    await scrollTo( page, 1240 ); // travelling up: ahead are 1200 (c) and 1000 (a) → 1200
    await step( page, 1.2 );
    near( await page.evaluate( () => scrollY ), 1200, 1, 'scrolling up settles on the nearest point above' );
    return page;
} );

test( 'once scenes entering in the same scroll all fire', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1200px"></div><div class="row"><div class="box" id="o1"></div><div class="box" id="o2"></div><div class="box" id="o3"></div><div class="box" id="o4"></div></div><div class="tall"></div>' );
    await page.evaluate( () => {
        window.fired = [];
        [ 'o1', 'o2', 'o3', 'o4' ].forEach( ( id ) => window.kit.scene( { trigger: $( '#' + id ), start: 'top 80%', once: true, onEnter: () => window.fired.push( id ) } ) );
    } );
    await frames( page, 2 );
    await scrollTo( page, 700 ); // all four cross in this one scroll
    ok( 'o1,o2,o3,o4' === ( await page.evaluate( () => window.fired.join() ) ), `all four fired (${ await page.evaluate( () => window.fired.join() ) })` );
} );

test( 'batch: elements entering together arrive in one call', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1200px"></div><div class="row">' + '<div class="box b"></div>'.repeat( 5 ) + '</div><div class="tall"></div>' );
    await page.evaluate( () => {
        window.calls = [];
        window.kit.batch( document.querySelectorAll( '.b' ), { start: 'top 90%', onEnter: ( els ) => window.calls.push( els.length ) } );
    } );
    await frames( page, 2 );
    await scrollTo( page, 800 );
    await frames( page, 2 );
    const calls = JSON.stringify( await page.evaluate( () => window.calls ) );
    ok( '[5]' === calls, `one call with all 5 elements (calls: ${ calls })` );
    return page;
} );

test( 'split: words with line masks, pieces, screen readers, release', async () => {
    const page = await fresh();
    const text = 'Motion that reads well in every language, déjà vu ✨ and <a href="#x">links</a> too.';
    await setup( page, `<p id="p" style="width:300px">${ text }</p>` );
    await page.evaluate( () => {
        window.runs = 0;
        window.sp = window.kit.splitText( $( '#p' ), { type: 'words', mask: 'lines' } ).effect( ( pieces ) => { window.runs++; window.lastPieces = pieces.length; } );
    } );
    await frames( page, 3 );
    const r = await page.evaluate( () => ( {
        runs: window.runs,
        pieces: window.lastPieces,
        words: document.querySelectorAll( '#p .weeline-split-word' ).length,
        lines: document.querySelectorAll( '#p .weeline-split-line' ).length,
        clip: ( () => { const l = $( '#p .weeline-split-line' ); return l ? getComputedStyle( l.parentElement ).overflow + '|' + getComputedStyle( l ).overflow : 'none'; } )(),
        link: !! $( '#p a[href="#x"]' ),
        reader: ( () => { const p = $( '#p' ); const hidden = p.querySelectorAll( '[aria-hidden="true"]' ).length; return { label: p.getAttribute( 'aria-label' ), hidden, text: Array.from( p.childNodes ).filter( ( n ) => ! n.getAttribute?.( 'aria-hidden' ) ).map( ( n ) => n.textContent ).join( '' ).trim().slice( 0, 30 ) }; } )(),
    } ) );
    ok( r.runs >= 1, 'effect ran' );
    ok( r.pieces === r.words && r.words >= 12, `pieces = words (${ r.pieces } / ${ r.words })` );
    ok( r.lines >= 2, `split into lines (${ r.lines })` );
    ok( /clip|hidden/.test( r.clip ), `lines are masked (${ r.clip })` );
    ok( r.link, 'the link survives the split' );
    ok( r.reader.label || r.reader.text, `screen readers get the text (${ JSON.stringify( r.reader ) })` );
    await page.evaluate( () => void window.sp.release() );
    ok( await page.evaluate( ( t ) => $( '#p' ).innerHTML === t, text ), 'release puts the original HTML back' );
    return page;
} );

test( 'split: characters stay inside their words', async () => {
    const page = await fresh();
    await setup( page, '<p id="p" style="width:220px">Internationalisation everywhere</p>' );
    await page.evaluate( () => void window.kit.splitText( $( '#p' ), { type: 'chars' } ) );
    await frames( page, 2 );
    const r = await page.evaluate( () => {
        const chars = [ ...document.querySelectorAll( '#p .weeline-split-char' ) ];
        return { n: chars.length, inWords: chars.every( ( c ) => c.closest( '.weeline-split-word' ) ), wordTops: [ ...document.querySelectorAll( '#p .weeline-split-word' ) ].map( ( w ) => [ ...w.querySelectorAll( '.weeline-split-char' ) ].map( ( c ) => Math.round( c.getBoundingClientRect().top ) ) ) };
    } );
    ok( r.n === 'Internationalisationeverywhere'.length, `one piece per character (${ r.n })` );
    ok( r.inWords, 'every character inside a word' );
    ok( r.wordTops.every( ( tops ) => new Set( tops ).size === 1 ), 'no word broken across lines' );
    return page;
} );

test( 'split: narrowing the element re-splits and re-runs the effect on fresh pieces', async () => {
    const page = await fresh();
    await setup( page, '<p id="p" style="width:700px">One two three four five six seven eight nine ten eleven twelve</p>' );
    await page.evaluate( () => {
        window.runs = 0;
        window.kit.splitText( $( '#p' ), { type: 'words', mask: 'lines' } ).effect( () => { window.runs++; } );
    } );
    // The first split waits for document.fonts.ready and a re-split for the
    // browser's ResizeObserver, then Anime's 150 ms debounce: the observer is
    // delivered on real frames, the debounce on the paused clock. So let real
    // frames through and step the clock until each has happened (Q-057).
    const read = () => page.evaluate( () => ( { runs: window.runs, lines: document.querySelectorAll( '#p .weeline-split-line' ).length } ) );
    const until = async ( done ) => {
        for ( let i = 0; i < 20 && ! done( await read() ); i++ ) {
            await realFrames( page );
            await step( page, 0.2 );
        }
        return read();
    };
    const before = await until( ( r ) => r.runs > 0 && r.lines > 0 );
    ok( before.runs > 0, 'the first split ran' );
    await page.evaluate( () => { $( '#p' ).style.width = '200px'; } );
    const after = await until( ( r ) => r.runs > before.runs );
    ok( after.lines > before.lines, `more lines when narrower (${ before.lines } → ${ after.lines })` );
    ok( after.runs > before.runs, `effect re-ran (${ before.runs } → ${ after.runs })` );
    return page;
} );

test( 'layout: items glide from their old place to the new one', async () => {
    const page = await fresh();
    await setup( page, '<div id="g" class="row" style="width:500px;flex-wrap:wrap">' + [ 1, 2, 3, 4 ].map( ( i ) => `<div class="box it" id="i${ i }"></div>` ).join( '' ) + '</div>' );
    const r0 = await page.evaluate( () => $( '#i2' ).getBoundingClientRect().left );
    await page.evaluate( () => {
        window.lay = window.kit.layoutOf( $( '#g' ), { children: '.it' } );
        window.lay.record();
        $( '#i1' ).style.display = 'none';
        window.lay.animate( { duration: 1, ease: 'linear' } );
    } );
    await step( page, 0.5 );
    const mid = await page.evaluate( () => $( '#i2' ).getBoundingClientRect().left );
    await step( page, 0.6 );
    const end = await page.evaluate( () => $( '#i2' ).getBoundingClientRect().left );
    ok( end < r0 - 50, `#i2 moved left (${ r0 } → ${ end })` );
    near( mid, ( r0 + end ) / 2, 8, 'halfway at half time' );
    return page;
} );

test( 'follower glides toward its target', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="b"></div>' );
    await page.evaluate( () => { window.f = window.kit.follower( '#b', [ 'x' ], { duration: 0.4, ease: 'linear' } ); window.f.to( 'x', 100 ); } );
    await step( page, 0.2 );
    near( await page.evaluate( () => tx( '#b' ) ), 50, 3, 'halfway at half time' );
    await step( page, 0.3 );
    near( await page.evaluate( () => tx( '#b' ) ), 100, 0.5, 'arrived' );
    return page;
} );

test( 'scrollToTarget (no Lenis): lands on the element plus offset', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:2000px"></div><div id="t" class="box"></div><div class="tall"></div>' );
    await page.evaluate( () => void window.kit.scrollToTarget( $( '#t' ), { offset: -100, duration: 0.5 } ) );
    await step( page, 0.7 );
    near( await page.evaluate( () => scrollY ), 1900, 1, 'scrollY' );
    return page;
} );

test( 'whenMedia builds while it matches and tears down when it stops', async () => {
    const page = await fresh( { width: 1200 } );
    await page.evaluate( () => {
        window.built = 0; window.down = 0;
        window.kit.whenMedia( '(min-width: 1000px)', () => { window.built++; return () => window.down++; } );
    } );
    await page.setViewportSize( { width: 800, height: 800 } );
    await realFrames( page );
    await page.setViewportSize( { width: 1200, height: 800 } );
    await realFrames( page );
    ok( '2/1' === await page.evaluate( () => window.built + '/' + window.down ), 'built twice, torn down once' );
    return page;
} );

test( 'kit atOwnSpeed: under reduced motion an animation keeps its own speed', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, '<div class="box" id="own"></div><div class="box" id="fast"></div>' );
    await page.evaluate( () => {
        const own = window.kit.timeline( { autoplay: false } );
        own.add( $( '#own' ), { x: { from: 0, to: 100 }, duration: 1, ease: 'linear' }, 0 );
        window.kit.atOwnSpeed( own );
        own.play();
        const fast = window.kit.timeline( { autoplay: false } );
        fast.add( $( '#fast' ), { x: { from: 0, to: 100 }, duration: 1, ease: 'linear' }, 0 );
        fast.play();
    } );
    await step( page, 0.5 );
    near( await txOf( page, '#own' ), 50, 4, 'half way at half time' );
    near( await txOf( page, '#fast' ), 100, 0.5, 'the rest still finishes at once' );
} );

const opacityOf = ( page, sel ) => page.evaluate( ( s ) => Number( getComputedStyle( document.querySelector( s ) ).opacity ), sel );
const scaleOf = ( page, sel ) => page.evaluate( ( s ) => new DOMMatrixReadOnly( getComputedStyle( document.querySelector( s ) ).transform ).a, sel );

test( 'follower: a jump does not change the moves after it', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="g"></div>' );
    await page.evaluate( () => {
        window.g = window.kit.follower( $( '#g' ), [ 'x' ], { duration: 1, ease: 'linear' } );
        window.g.set( 'x', 0 );       // a jump (duration 0)
        window.g.to( 'x', 100 );      // then an ordinary move
    } );
    await step( page, 0.5 );
    near( await txOf( page, '#g' ), 50, 4, 'still takes its own 1 s after the jump' );
} );

test( 'blend: numbers in place, colours mixed in any notation, mismatched shapes step', async () => {
    const page = await fresh();
    const r = await page.evaluate( () => {
        const b = window.kit.blend;
        return {
            colour: b( 'rgb(0, 0, 0)', 'rgb(255, 255, 255)' )( 0.5 ),
            mixed:  b( 'rgb(255, 0, 0)', 'oklch(0.5 0.1 250)' )( 0.25 ),
            shadow: b( 'rgba(0, 0, 0, 0.1) 0px 4px 12px 0px', 'rgba(0, 0, 0, 0.3) 0px 8px 24px 0px' )( 0.5 ),
            step:   b( '0px 1px red, 0px 2px blue', '0px 3px green' )( 0.5 ),
            ends:   [ b( '1px', '3px' )( 0 ), b( '1px', '3px' )( 1 ) ],
        };
    } );
    ok( /^color-mix\(in srgb, rgb\(0, 0, 0\), rgb\(255, 255, 255\) 50%\)$/.test( r.colour ), r.colour );
    ok( /oklch\(0\.5 0\.1 250\) 25%/.test( r.mixed ), r.mixed );
    ok( /0px 6px 18px 0px$/.test( r.shadow ), r.shadow );
    ok( '0px 3px green' === r.step, r.step );
    ok( '1px' === r.ends[ 0 ] && '3px' === r.ends[ 1 ], String( r.ends ) );
    // What the browser makes of the mix: mid-grey.
    const grey = await page.evaluate( ( c ) => { const d = document.createElement( 'div' ); d.style.color = c; document.body.append( d ); return getComputedStyle( d ).color; }, r.colour );
    ok( /128|127|0\.5\b/.test( grey ), grey );
    return page;
} );

const SWAP_LENGTH = { 'slide-up': 0.4, letters: 0.5, scramble: 0.7, clip: 0.4, flip: 0.4 };
test( 'scene: the admin bar (a margin on <html>) moves where a scene starts, and a pin holds still as it engages', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:600px"></div><div id="pn" class="box" style="height:200px"></div><div class="tall"></div>' );
    await page.evaluate( () => {
        document.documentElement.style.marginTop = '32px';
        window.sc = window.kit.scene( { trigger: $( '#pn' ), start: 'top 100px', end: '+=400', pin: true } );
        window.kit.refreshScenes();
    } );
    const real = await page.evaluate( () => Math.round( $( '#pn' ).getBoundingClientRect().top + scrollY ) );
    near( await page.evaluate( () => window.sc.start ), real - 100, 0.5, 'starts where the element really is (bar included)' );
    // Through the pin line, one pixel at a time: on screen it never jumps.
    let last = null;
    for ( let y = real - 104; y <= real - 96; y += 1 ) {
        await scrollTo( page, y );
        const top = await page.evaluate( () => $( '#pn' ).getBoundingClientRect().top );
        if ( null !== last ) ok( Math.abs( top - last ) <= 1.01, `no jump at scroll ${ y } (${ last } → ${ top })` );
        last = top;
    }
    near( last, 100, 0.5, 'held at its line' );
    return page;
} );


// The Pro probe: the source engine's hover / click triggers, registered from
// outside through the public API — what Weeline Pro will do. Test-only.
const installPointerProbe = ( page ) => page.evaluate( () => window.weeline.timelines.extend( {
    triggers: {
        hover: { immediate: true, start: ( { bind, player } ) => {
            bind( 'mouseenter', () => player.play() );
            bind( 'mouseleave', () => player.reverse() );
        } },
        click: { immediate: true, start: ( { bind, player, anim } ) => {
            let played = false;
            bind( 'click', () => {
                if ( played && ! anim().reversed ) { player.reverse(); played = false; } else { player.play(); played = true; }
            } );
        } },
    },
} ) );
const startTimelines = ( page ) => page.evaluate( () => window.motionTimelines.initTimelines( document.getElementById( 'stage' ) ) );
const child = ( attr, id = 'c' ) => `<div class="box" id="${ id }" data-weeline-motion="${ attr }"></div>`;

// A Timeline inside a Timeline (D-110): free plays each on its own; an
// extension's `nests( el )` makes the inner one a child of the outer.
const NESTED = `<div id="o" data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'", 'a' ) }`
    + `<div id="i" data-weeline-timeline="delay: 0">${ child( "from: {x: 60}; duration: 1; ease: 'linear'", 'b' ) }</div></div>`;

test( 'Timeline in a Timeline: with no extension nesting it, each plays on its own, as before', async () => {
    const page = await fresh();
    await setup( page, NESTED );
    await startTimelines( page );
    const map = await page.evaluate( () => window.motionTimelines.timelineMapOf( document.getElementById( 'o' ) ).rows.map( ( r ) => r.el.id ) );
    ok( 'a' === map.join(), 'the outer plays only its own child: ' + map.join() );
    await step( page, 0.5 );
    near( await txOf( page, '#b' ), 30, 3, 'the inner one plays from the start, by its own trigger' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
} );

test( 'Timeline in a Timeline: nests() builds the inner one first, holds it still and hands it to the outer', async () => {
    const page = await fresh();
    await setup( page, NESTED );
    const seen = await page.evaluate( () => {
        const t = window.motionTimelines;
        const log = [];
        t.extendTimelines( {
            nests: () => true,
            child( ctx, el ) {
                if ( ! el.matches( '[data-weeline-timeline]' ) ) return false;
                // The inner one is built by now, its length known.
                log.push( [ ctx.timelineEl.id, el.id, !! t.timelineMapOf( el ), ctx.anchor ] );
                return true;
            },
        } );
        t.initTimelines( document.getElementById( 'stage' ) );
        return log;
    } );
    ok( 1 === seen.length, 'the outer asked about its nested Timeline once: ' + JSON.stringify( seen ) );
    ok( 'o' === seen[ 0 ][ 0 ] && 'i' === seen[ 0 ][ 1 ], 'the outer laid out the inner one' );
    ok( true === seen[ 0 ][ 2 ], 'the inner one was built before its parent' );
    near( seen[ 0 ][ 3 ], 1, 1e-9, 'in page order: after the child before it' );
    await step( page, 0.5 );
    near( await txOf( page, '#b' ), 60, 0.5, 'the inner one waits in its start pose: it never starts itself' );
    const player = await page.evaluate( () => {
        const p = window.motionTimelines.timelinePlayerOf( document.getElementById( 'b' ) );
        return { paused: p.paused, t: p.currentTime };
    } );
    ok( player.paused && 0 === player.t, 'its player is paused at 0: ' + JSON.stringify( player ) );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
} );

test( 'Timeline: a child waits in its start pose for its turn', async () => {
    const page = await fresh();
    await setup( page, `<div data-weeline-timeline="delay: 0">${ child( "from: {x: 50}; duration: 0.5; ease: 'linear'", 'a' ) }${ child( "from: {x: 100}; duration: 0.5; ease: 'linear'", 'b' ) }</div>` );
    await startTimelines( page );
    await step( page, 0.25 );
    near( await txOf( page, '#b' ), 100, 0.5, 'second child off-stage while the first plays' );
    await step( page, 0.5 ); // 0.75 s in (+ the kit's 12 ms resume step)
    near( await txOf( page, '#a' ), 0, 0.5, 'first child landed' );
    near( await txOf( page, '#b' ), 48, 3, 'second child halfway' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
} );

test( 'Timeline Reduced Motion: Fade only keeps the order and timing, and nothing moves', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, `<div data-weeline-timeline="delay: 0; reduced: 'fade'; repeat: -1">${ child( "from: {opacity: 0, y: 40}; duration: 1; ease: 'linear'", 'a' ) }${ child( "from: {opacity: 0, x: 80, scale: 0.5}; duration: 1; ease: 'linear'", 'b' ) }</div>` );
    await startTimelines( page );
    await step( page, 0.5 );
    const look = ( id ) => page.evaluate( ( i ) => { const c = getComputedStyle( $( '#' + i ) ); const m = new DOMMatrixReadOnly( c.transform ); return { o: +c.opacity, x: m.m41, y: m.m42, s: m.a }; }, id );
    let a = await look( 'a' );
    let b = await look( 'b' );
    near( a.o, 0.5, 0.08, `first child fading, at its own speed (${ a.o })` );
    near( a.y, 0, 0.01, 'and not moving' );
    near( b.o, 0, 0.01, 'second waits its turn' );
    near( b.x, 0, 0.01, 'second does not move either' );
    near( b.s, 1, 0.001, 'or scale' );
    await step( page, 1.0 );
    a = await look( 'a' );
    b = await look( 'b' );
    near( a.o, 1, 0.01, 'first in' );
    near( b.o, 0.5, 0.08, `second fading in its turn (${ b.o })` );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
} );

test( 'Timeline Reduced Motion: the default still shows everything at once', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, `<div data-weeline-timeline="delay: 0">${ child( "from: {opacity: 0, y: 40}; duration: 1; ease: 'linear'", 'a' ) }${ child( "from: {opacity: 0, y: 40}; duration: 1; ease: 'linear'", 'b' ) }</div>` );
    await startTimelines( page );
    await step( page, 0.1 );
    const o = await page.evaluate( () => [ 'a', 'b' ].map( ( i ) => +getComputedStyle( $( '#' + i ) ).opacity ) );
    ok( o.every( ( v ) => v > 0.99 ), `both in place straight away (${ o })` );
} );

test( 'Stagger order Edges: the outer pieces lead, the centre comes last', async () => {
    const page = await fresh();
    const pieces = [ 1, 2, 3, 4, 5 ].map( ( n ) => `<span class="box" id="p${ n }" style="display:inline-block"></span>` ).join( '' );
    await setup( page, `<div data-weeline-timeline="delay: 0"><div id="c" data-weeline-motion="from: {opacity: 0}; duration: 0.2; ease: 'linear'; stagger: 0.3; staggerFrom: 'edges'">${ pieces }</div></div>` );
    await startTimelines( page );
    await step( page, 0.1 );
    const o = await page.evaluate( () => [ 1, 2, 3, 4, 5 ].map( ( n ) => +getComputedStyle( $( '#p' + n ) ).opacity ) );
    ok( o[ 0 ] > 0.2 && o[ 4 ] > 0.2, `edges first (${ o })` );
    ok( o[ 1 ] < 0.01 && o[ 2 ] < 0.01 && o[ 3 ] < 0.01, `the rest wait (${ o })` );
    await step( page, 0.6 );
    const o2 = await page.evaluate( () => [ 1, 2, 3, 4, 5 ].map( ( n ) => +getComputedStyle( $( '#p' + n ) ).opacity ) );
    ok( o2[ 1 ] > 0.99 && o2[ 3 ] > 0.99 && o2[ 2 ] < 0.9, `then the next ring in, the centre last (${ o2 })` );
} );

test( 'Stagger Easing: the starts follow the curve instead of an even step', async () => {
    const page = await fresh();
    const pieces = [ 1, 2, 3 ].map( ( n ) => `<span class="box" id="q${ n }" style="display:inline-block"></span>` ).join( '' );
    await setup( page, `<div data-weeline-timeline="delay: 0"><div data-weeline-motion="from: {opacity: 0}; duration: 0.2; ease: 'linear'; stagger: 0.5; staggerEase: 'smooth-in'">${ pieces }</div></div>` );
    await startTimelines( page );
    await step( page, 0.12 );
    const o = await page.evaluate( () => [ 1, 2, 3 ].map( ( n ) => +getComputedStyle( $( '#q' + n ) ).opacity ) );
    // Even, the middle piece would wait 0.5 s; on a quintic-in curve it starts almost at once.
    ok( o[ 1 ] > 0.2, `the middle piece starts early on the curve (${ o })` );
    ok( o[ 2 ] < 0.01, `the last still waits (${ o })` );
} );

// Pro's Stagger Studio keys (Q-151): the map's pieces carry each start as the engine plays it.
const piecesOf = async ( attr, n = 5 ) => {
    const page = await fresh();
    const pieces = Array.from( { length: n }, ( _, i ) => `<span class="box" style="display:inline-block"></span>` ).join( '' );
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0"><div data-weeline-motion="from: {opacity: 0}; duration: 0.2; ease: 'linear'; ${ attr }">${ pieces }</div></div>` );
    await startTimelines( page );
    const r = await page.evaluate( () => {
        const row = $( '#t' )._weelineTimelineMap.rows[ 0 ];
        return { in: row.in, starts: row.pieces.starts.map( ( v ) => Math.round( v * 1000 ) / 1000 ), each: row.pieces.each };
    } );
    await page.context().close();
    return r;
};

test( 'Stagger range (Pro): the first piece at its first value, the last at its last; a Delay adds to both', async () => {
    const r = await piecesOf( 'stagger: 0.1; staggerRange: [0.2, 1]' );
    eq( r.starts, [ 0, 0.2, 0.4, 0.6, 0.8 ], 'spread from 0.2 to 1' );
    near( r.in[ 0 ], 0.2, 1e-6, 'the first starts at 0.2' );
    near( r.each, 0.2, 1e-6, 'the gap the range gives' );
    const d = await piecesOf( 'position: 0; delay: 0.5; stagger: 0.1; staggerRange: [0.2, 1]' );
    near( d.in[ 0 ], 0.7, 1e-6, 'with a Delay of 0.5 the first starts at 0.7 (Anime alone dropped the range\'s first value)' );
    eq( d.starts, [ 0, 0.2, 0.4, 0.6, 0.8 ], 'and the spread is the same' );
} );

test( 'Stagger Reversed and Grid (Pro): the order turned round; a grid staggers by distance', async () => {
    eq( ( await piecesOf( 'stagger: 0.1; staggerReversed: 1' ) ).starts, [ 0.4, 0.3, 0.2, 0.1, 0 ], 'reversed: the last piece first' );
    const g = await piecesOf( 'stagger: 0.1; staggerGrid: [3, 2]', 6 );
    eq( g.starts, [ 0, 0.1, 0.2, 0.1, 0.141, 0.224 ], 'a 3 × 2 grid from the first: by distance' );
    const x = await piecesOf( 'stagger: 0.1; staggerGrid: [3, 2]; staggerAxis: x', 6 );
    eq( x.starts, [ 0, 0.1, 0.2, 0, 0.1, 0.2 ], 'along x only: each row the same' );
} );

test( 'Stagger jitter and seed (Pro): each piece moved at random, the same every time with a seed', async () => {
    const a = await piecesOf( 'stagger: 0.2; staggerJitter: 0.05; staggerSeed: 7' );
    const b = await piecesOf( 'stagger: 0.2; staggerJitter: 0.05; staggerSeed: 7' );
    eq( a.starts, b.starts, 'the same seed, the same starts' );
    ok( JSON.stringify( a.starts ) !== JSON.stringify( [ 0, 0.2, 0.4, 0.6, 0.8 ] ), 'not the even step: ' + a.starts );
    const even = [ 0, 0.2, 0.4, 0.6, 0.8 ];
    const off = a.starts.map( ( v, i ) => v - even[ i ] - ( a.starts[ 0 ] - even[ 0 ] ) );
    ok( off.every( ( v ) => Math.abs( v ) <= 0.1 + 1e-6 ), 'each within the jitter of its place: ' + off );
} );

test( 'Extension trigger: hover (the Pro probe) plays forward on enter and back on leave', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="on: 'hover'; delay: 0.5">${ child( "from: {x: 100}; duration: 1; ease: 'linear'" ) }</div>` );
    await installPointerProbe( page );
    await startTimelines( page );
    await step( page, 0.3 );
    near( await txOf( page, '#c' ), 100, 0.5, 'waits for the pointer' );
    await page.evaluate( () => document.getElementById( 't' ).dispatchEvent( new MouseEvent( 'mouseenter' ) ) );
    await step( page, 0.5 );
    near( await txOf( page, '#c' ), 50, 3, 'no Delay on hover: halfway after 0.5 s' );
    await page.evaluate( () => document.getElementById( 't' ).dispatchEvent( new MouseEvent( 'mouseleave' ) ) );
    await step( page, 0.25 );
    near( await txOf( page, '#c' ), 75, 3, 'leaving turns it back from where it was' );
    await step( page, 1 );
    near( await txOf( page, '#c' ), 100, 0.5, 'back at the start' );
} );

test( 'Extension trigger: click (the Pro probe) plays, a second click plays it back', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="on: 'click'">${ child( "from: {x: 100}; duration: 0.5; ease: 'linear'" ) }</div>` );
    await installPointerProbe( page );
    await startTimelines( page );
    await page.evaluate( () => document.getElementById( 't' ).click() );
    await step( page, 0.8 );
    near( await txOf( page, '#c' ), 0, 0.5, 'first click plays it' );
    await page.evaluate( () => document.getElementById( 't' ).click() );
    await step( page, 0.8 );
    near( await txOf( page, '#c' ), 100, 0.5, 'second click plays it back' );
} );

test( 'Timeline: Delay applies when it starts on load', async () => {
    const page = await fresh();
    await setup( page, `<div data-weeline-timeline="delay: 0.5">${ child( "from: {x: 100}; duration: 1; ease: 'linear'" ) }</div>` );
    await startTimelines( page );
    await step( page, 0.4 );
    near( await txOf( page, '#c' ), 100, 0.5, 'still waiting out the Delay' );
    await step( page, 0.6 );
    near( await txOf( page, '#c' ), 50, 3, 'halfway 0.5 s after the Delay' );
} );

test( 'Timeline: the dock handle reads the round and poses any moment', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="repeat: -1; hold: 0.5">${ child( "from: {x: 100}; duration: 1; ease: 'linear'" ) }</div>` );
    await startTimelines( page );
    const map = await page.evaluate( () => {
        const m = document.getElementById( 't' )._weelineTimelineMap;
        return { round: m.round, content: m.content, hold: m.hold, same: m.tl === document.getElementById( 't' )._weelineTimeline };
    } );
    near( map.round, 1.5, 0.001, 'round = content + hold' );
    ok( map.same, 'the map hands the dock the same handle' );
    await step( page, 1.8 );
    near( await page.evaluate( () => document.getElementById( 't' )._weelineTimeline.time() ), 0.3, 0.05, 'time() is within the current round' );
    await page.evaluate( () => {
        const h = document.getElementById( 't' )._weelineTimeline;
        h.pause();
        h.time( 0.25 );
    } );
    await frames( page, 2 );
    near( await txOf( page, '#c' ), 75, 0.5, 'held at the moment the dock asked for' );
} );

// ── Timeline clips (motion/clips.js) ────────────────────────────────────────

test( 'Timeline: a loop does not cancel the entrance before it', async () => {
    const page = await fresh();
    await setup( page, `<div data-weeline-timeline="delay: 0"><div class="box" id="c" data-weeline-motion="from: {y: 40}; duration: 1; ease: 'linear'" data-weeline-loop="type: 'float'; duration: 1; amount: 3; after: 1;"></div></div>` );
    await startTimelines( page );
    near( await tyOf( page, '#c' ), 40, 0.5, 'start pose' );
    await step( page, 0.5 );
    near( await tyOf( page, '#c' ), 20, 2, 'entrance halfway (a loop on its own clock had cancelled it)' );
    await step( page, 0.75 );
    ok( await tyOf( page, '#c' ) < -0.5, 'then floats' );
} );

test( 'Without an extension, a hover Timeline plays on load (Pro off: nothing stays hidden)', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="on: 'hover'">${ child( "from: {x: 100, opacity: 0}; duration: 0.5; ease: 'linear'" ) }</div>` );
    await startTimelines( page );
    await step( page, 1 );
    near( await txOf( page, '#c' ), 0, 0.5, 'played to its place' );
    near( await page.evaluate( () => +getComputedStyle( $( '#c' ) ).opacity ), 1, 0.01, 'visible' );
    return page;
} );

test( 'Extension child kind and row hook: laid out on the Timeline\'s clock', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 0.5; ease: 'linear'", 'a' ) }<div class="box" id="k" data-weeline-probe="1"></div></div>` );
    await page.evaluate( () => {
        window.rowsSeen = [];
        window.weeline.timelines.extend( {
            selector: '[data-weeline-probe]',
            claims: ( el ) => el.hasAttribute( 'data-weeline-probe' ),
            child: ( ctx, el ) => {
                if ( ! el.hasAttribute( 'data-weeline-probe' ) ) return false;
                const start = ctx.anchor;
                ctx.tl.add( el, { x: { from: 0, to: 200 }, duration: 0.5, ease: 'linear' }, start );
                ctx.rows.push( { el, in: [ start, start + 0.5 ], out: null, loop: null } );
                ctx.reach( start + 0.5 );
                return true;
            },
            row: ( ctx, el, row ) => { window.rowsSeen.push( el.id ); },
        } );
    } );
    await startTimelines( page );
    await step( page, 0.4 );
    near( await txOf( page, '#k' ), 0, 0.5, 'the extension child waits for its turn after the free child' );
    await step( page, 0.8 );
    near( await txOf( page, '#a' ), 0, 0.5, 'the free child has arrived' );
    near( await txOf( page, '#k' ), 200, 0.5, 'the extension child played on the same clock and landed' );
    ok( 'a' === ( await page.evaluate( () => window.rowsSeen ) ).join(), 'row hook saw the free child' );
    return page;
} );

test( 'Engine registry: a registered type runs, a broken one does not stop the others, the hold is lifted', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="e" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: 'linear'"></div><div class="box" id="u" data-weeline-unknown="x"></div>` );
    const r = await page.evaluate( () => {
        document.documentElement.classList.add( 'weeline-motion-hold' );
        window.ran = [];
        window.weeline.engine.register( 'probe-broken', { order: 30, init: () => { throw new Error( 'boom' ); }, destroy: () => {} } );
        window.weeline.engine.register( 'probe', { order: 90, init: ( root ) => window.ran.push( root === document ), destroy: () => {} } );
        const errors = [];
        const original = console.error;
        console.error = ( ...a ) => errors.push( String( a[ 0 ] ) );
        window.weeline.engine.init();
        console.error = original;
        return { types: window.weeline.engine.types(), ran: window.ran, errors, hold: document.documentElement.classList.contains( 'weeline-motion-hold' ) };
    } );
    ok( r.types.join() === 'timelines,sticky,probe-broken,entrances,draw,animated-text,image,interactions,scroll-effects,parallax,loops,mouse,probe,velocity', 'run order: ' + r.types.join() );
    ok( r.ran[ 0 ] === true, 'the probe type ran on the document' );
    ok( 1 === r.errors.length && /probe-broken/.test( r.errors[ 0 ] ), 'the broken type is reported: ' + r.errors.join( ' | ' ) );
    ok( ! r.hold, 'the first-paint hold is lifted' );
    await step( page, 1 );
    near( await txOf( page, '#e' ), 0, 0.5, 'the built-in entrance still played after the broken type' );
    ok( 'visible' === await page.evaluate( () => getComputedStyle( $( '#u' ) ).visibility ), 'an unknown type is left visible' );
    return page;
} );


test( 'splitTarget: walks past the Elementor editor\'s overlay and resize handle to the heading (Q-138)', async () => {
    const page = await fresh();
    await setup( page, '<div id="w" class="elementor-widget-heading"><div class="elementor-element-overlay"><ul><li>Edit</li></ul></div><h2 id="t">Hello there</h2><div class="ui-resizable-handle ui-resizable-e"></div></div>'
        + '<div id="w2"><p>one</p><p>two</p></div>' );
    const r = await page.evaluate( () => {
        const { splitTarget } = window.weeline.engine.helpers.dom;
        return { canvas: splitTarget( document.getElementById( 'w' ) ).id, two: splitTarget( document.getElementById( 'w2' ) ).id };
    } );
    ok( 't' === r.canvas, 'the heading, not the wrapper with the editor chrome: got ' + r.canvas );
    ok( 'w2' === r.two, 'two real children still stop at the wrapper: got ' + r.two );
} );

test( 'API: weeline.engine.helpers is frozen and carries every listed helper (N-03)', async () => {
    const page = await fresh();
    await setup( page, '<div id="h"><p class="t">x</p></div>' );
    const r = await page.evaluate( async () => {
        const h = window.weeline.engine.helpers;
        const names = {
            dom: [ 'queryScoped', 'queryAll', 'queryOne', 'closestOne', 'eachSafely', 'resolveTarget', 'splitTarget', 'outsideCopies', 'killTransition' ],
            props: [ 'entranceParams', 'clearPose', 'handBackNone', 'splitVars' ],
            dsl: [ 'parseMotionAttr', 'parseModuleAttr' ],
            player: [ 'createPlayer' ],
            draw: [ 'parseDraw', 'selectShapes' ],
        };
        const missing = [];
        for ( const [ group, list ] of Object.entries( names ) ) {
            for ( const n of list ) if ( 'function' !== typeof h[ group ]?.[ n ] ) missing.push( group + '.' + n );
        }
        const frozen = [ h, h.dom, h.props, h.dsl, h.player, h.entrances, h.draw, h.props.RENAME ].every( Object.isFrozen );
        let swapped = false;
        try { h.dom.queryAll = () => []; } catch ( e ) { /* strict mode in modules throws; either way it must not change */ }
        swapped = h.dom.queryAll.length === 0 && 'function' === typeof h.dom.queryAll && h.dom.queryAll.toString() === '() => []';
        const v = await h.velocity();
        return {
            missing, frozen, swapped,
            selector: h.entrances.ENTRANCE_SELECTOR,
            rename: h.props.RENAME.rotation,
            bad: h.dom.queryAll( document, '.card >' ).length,
            found: h.dom.queryOne( document.getElementById( 'h' ), '.t' )?.textContent,
            parsed: h.dsl.parseModuleAttr( 'max: 8; dir: up;' ),
            speed: 'number' === typeof v.speed.v && 'function' === typeof v.onSpeed,
            fillFade: h.draw.FILL_FADE,
            drawDefaults: h.draw.parseDraw( {} ).dir,
            shapes: h.draw.selectShapes( document.getElementById( 'h' ), '' ).length,
        };
    } );
    ok( 0 === r.missing.length, 'every helper is there: missing ' + r.missing.join( ', ' ) );
    ok( r.frozen, 'the helpers, each group and RENAME are frozen' );
    ok( ! r.swapped, 'an extension cannot swap a helper out' );
    ok( '[data-weeline-motion], [data-weeline-split]' === r.selector, 'ENTRANCE_SELECTOR' );
    ok( 'rotate' === r.rename, 'RENAME maps rotation → rotate' );
    ok( 0 === r.bad && 'x' === r.found, 'queryAll/queryOne behave as the engine\'s own' );
    ok( 8 === Number( r.parsed.max ) && 'up' === r.parsed.dir, 'parseModuleAttr: ' + JSON.stringify( r.parsed ) );
    ok( r.speed, 'velocity() resolves to the shared { speed, onSpeed }' );
    ok( 'number' === typeof r.fillFade && 'string' === typeof r.drawDefaults && 0 === r.shapes, 'draw: FILL_FADE, parseDraw defaults, selectShapes (N-03b): ' + JSON.stringify( [ r.fillFade, r.drawDefaults, r.shapes ] ) );
    return page;
} );

test( 'Motion map: V4 elements get their motion by interaction id, every copy, only data-weeline-* and Weeline\'s classes', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="v" data-interaction-id="abc"></div><div class="box" id="v2" data-interaction-id="abc"></div><div class="box" id="w" data-interaction-id="zzz" data-weeline-motion="from: {x: 50}; duration: 0.5; ease: 'linear'"></div>` );
    const r = await page.evaluate( () => {
        const map = document.createElement( 'script' );
        map.type = 'application/json';
        map.id = 'weeline-map';
        map.textContent = JSON.stringify( {
            abc: { 'data-weeline-motion': "from: {x: 100}; duration: 0.5; ease: 'linear'", class: 'weeline-reveal-hidden theirs weeline-reveal-touch', onclick: 'alert(1)' },
            zzz: { 'data-weeline-motion': "from: {x: 999}; duration: 0.5; ease: 'linear'" },
        } );
        document.body.appendChild( map );
        window.weeline.engine.init();
        return { onclick: $( '#v' ).hasAttribute( 'onclick' ), cls: [ '#v', '#v2' ].map( ( id ) => $( id ).className ), kept: $( '#w' ).getAttribute( 'data-weeline-motion' ) };
    } );
    ok( ! r.onclick, 'only data-weeline-* attributes are written' );
    ok( r.cls.every( ( c ) => /^box weeline-reveal-hidden weeline-reveal-touch\b/.test( c ) && ! c.includes( 'theirs' ) ), 'Weeline\'s classes are added to the element\'s own, no others: ' + r.cls );
    ok( /x: 50/.test( r.kept ), 'an attribute already there is kept' );
    await step( page, 0.25 );
    const mid = await txOf( page, '#v' );
    ok( mid > 1 && mid < 99, `the V4 element is entering (x = ${ mid })` );
    near( await txOf( page, '#v2' ), mid, 0.5, 'its copy with the same id moves with it' );
    await step( page, 1 );
    near( await txOf( page, '#v' ), 0, 0.5, 'arrived' );
    return page;
} );

// ── Interactions, followers ─────────────────────────────────────────────────

test( 'Interaction: hover with a Delay waits it once, and plays back on leave', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="c" data-weeline-trigger="hover" data-weeline-trigger-anim="to: {x: 100}; duration: 1; delay: 0.4; ease: 'linear';"></div>` );
    await page.evaluate( () => window.motionInteractions.initInteractions( document.getElementById( 'stage' ) ) );
    await page.evaluate( () => $( '#c' ).dispatchEvent( new MouseEvent( 'mouseenter' ) ) );
    await step( page, 0.35 );
    near( await txOf( page, '#c' ), 0, 0.5, 'still waiting out the Delay' );
    await step( page, 0.55 ); // 0.9 s: 0.5 s into the move (the GSAP engine waited 0.8 s)
    near( await txOf( page, '#c' ), 50, 3, 'Delay counted once' );
    await page.evaluate( () => $( '#c' ).dispatchEvent( new MouseEvent( 'mouseleave' ) ) );
    await step( page, 1.2 );
    near( await txOf( page, '#c' ), 0, 0.5, 'back on leave' );
    await page.evaluate( () => window.motionInteractions.destroyInteractions( document.getElementById( 'stage' ) ) );
    ok( ! ( await page.evaluate( () => $( '#c' ).style.transform ) ), 'put back on destroy' );
    return page;
} );

// Q-163: an entrance and a hover that move the same property. The hover's
// resting values are the element's own, never the pose the entrance starts in.
const standsAt = ( page, sel ) => page.evaluate( ( s ) => {
    const m = new DOMMatrixReadOnly( getComputedStyle( $( s ) ).transform );
    return { scale: Math.hypot( m.a, m.b ), y: m.m42, opacity: Number( getComputedStyle( $( s ) ).opacity ) };
}, sel );
const point = ( page, sel, type = 'mouseenter' ) => page.evaluate( ( [ s, t ] ) => $( s ).dispatchEvent( new MouseEvent( t ) ), [ sel, type ] );
const startPage = ( page ) => page.evaluate( () => window.weeline.engine.init() );
const POP = `data-weeline-motion="from: {opacity: 0, scale: 0.6}; duration: 1; ease: 'linear';"`;
const GROW = `data-weeline-trigger="hover" data-weeline-trigger-anim="to: {scale: 1.1}; duration: 0.5; ease: 'linear';"`;
const RISE = `data-weeline-motion="from: {opacity: 0, y: 40}; duration: 1; ease: 'linear';"`;
const LIFT = `data-weeline-trigger="hover" data-weeline-trigger-anim="to: {y: -8}; duration: 0.5; ease: 'linear';"`;

test( 'Interaction over an entrance: rests where the entrance left the element (Q-163)', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="e" ${ POP } ${ GROW }></div>` );
    await startPage( page );
    near( ( await standsAt( page, '#e' ) ).scale, 0.6, 0.01, 'the entrance waits in its start pose' );
    await step( page, 1.2 );
    near( ( await standsAt( page, '#e' ) ).scale, 1, 0.001, 'arrived' );
    for ( const round of [ 'first', 'second' ] ) {
        await point( page, '#e' );
        await step( page, 0.25 );
        near( ( await standsAt( page, '#e' ) ).scale, 1.05, 0.01, `${ round } hover: half way, from its real size` );
        await step( page, 0.4 );
        near( ( await standsAt( page, '#e' ) ).scale, 1.1, 0.001, `${ round } hover: grown` );
        await point( page, '#e', 'mouseleave' );
        await step( page, 0.7 );
        const rest = await standsAt( page, '#e' );
        near( rest.scale, 1, 0.001, `${ round } leave: back at its own size` );
        near( rest.opacity, 1, 0.001, `${ round } leave: still opaque` );
    }
    await page.evaluate( () => window.weeline.engine.destroyScoped( document.getElementById( 'stage' ) ) );
    eq( await page.evaluate( () => $( '#e' ).style.transform + $( '#e' ).style.opacity ), '', 'nothing left inline on destroy' );
    return page;
} );

test( 'Interaction over an entrance: a hover before it has arrived waits for it (Q-163)', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="stay" ${ POP } ${ GROW }></div><div class="box" id="go" ${ POP } ${ GROW }></div><div class="box" id="click" ${ POP } ${ GROW.replace( '"hover"', '"click"' ) }></div>` );
    await startPage( page );
    await step( page, 0.5 );
    await point( page, '#stay' );
    await point( page, '#go' );
    await point( page, '#click', 'click' );
    await step( page, 0.25 );
    near( ( await standsAt( page, '#stay' ) ).scale, 0.9, 0.02, 'the entrance carries on undisturbed' );
    await point( page, '#go', 'mouseleave' );
    await step( page, 1 );
    near( ( await standsAt( page, '#stay' ) ).scale, 1.1, 0.001, 'pointer still there: it plays once the entrance is over' );
    near( ( await standsAt( page, '#go' ) ).scale, 1, 0.001, 'pointer gone: it does not' );
    near( ( await standsAt( page, '#click' ) ).scale, 1.1, 0.001, 'a click is kept until the entrance is over' );
    await point( page, '#stay', 'mouseleave' );
    await point( page, '#click', 'click' );
    await step( page, 0.7 );
    near( ( await standsAt( page, '#stay' ) ).scale, 1, 0.001, 'back on leave' );
    near( ( await standsAt( page, '#click' ) ).scale, 1, 0.001, 'back on the second click' );
    return page;
} );

test( 'Interaction in a Timeline: never cuts the entrance short, and rests at rest (Q-163)', async () => {
    const page = await fresh();
    await setup( page, `<div id="tl" data-weeline-timeline="visible: true;">${ [ 'a', 'b', 'c' ].map( ( id ) => `<div class="box" id="${ id }" ${ RISE } ${ LIFT }></div>` ).join( '' ) }</div><div class="tall"></div>` );
    await startPage( page );
    await realFrames( page );
    await step( page, 1.5 );
    await point( page, '#c' ); // its turn has not come
    await point( page, '#a' ); // arrived, while the others are on their way
    await step( page, 0.6 );
    near( ( await standsAt( page, '#a' ) ).y, -8, 0.05, 'one that has arrived lifts at once' );
    await point( page, '#a', 'mouseleave' );
    await point( page, '#c', 'mouseleave' );
    await step( page, 2 );
    for ( const id of [ '#a', '#b', '#c' ] ) near( ( await standsAt( page, id ) ).y, 0, 0.05, `${ id } finished its entrance` );
    for ( const id of [ '#a', '#b', '#c' ] ) {
        await point( page, id );
        await step( page, 0.7 );
        near( ( await standsAt( page, id ) ).y, -8, 0.05, `${ id } lifts` );
        await point( page, id, 'mouseleave' );
        await step( page, 0.7 );
        near( ( await standsAt( page, id ) ).y, 0, 0.05, `${ id } rests` );
    }
    // Every time: the hover, built since, must not have taken the entrance's moves.
    await page.evaluate( () => { $( '#tl' )._weelineTimelinePlayer.restart(); } ); // not returned: a player has a then()
    await step( page, 0.5 );
    near( ( await standsAt( page, '#a' ) ).y, 20, 2, 'played again: the first is half way up' );
    near( ( await standsAt( page, '#b' ) ).y, 40, 0.1, 'and the next waits in its start pose' );
    await point( page, '#b' );
    await step( page, 1 );
    near( ( await standsAt( page, '#b' ) ).y, 20, 2, 'a hover during the replay waits too' );
    await step( page, 2.2 );
    near( ( await standsAt( page, '#b' ) ).y, -8, 0.05, 'and plays when it has arrived' );
    await point( page, '#b', 'mouseleave' );
    await step( page, 0.7 );
    for ( const id of [ '#a', '#b', '#c' ] ) near( ( await standsAt( page, id ) ).y, 0, 0.05, `${ id } in place after the replay` );
    await page.evaluate( () => window.weeline.engine.destroyScoped( document.getElementById( 'stage' ) ) );
    eq( await page.evaluate( () => [ 'a', 'b', 'c' ].map( ( i ) => $( `#${ i }` ).style.transform + $( `#${ i }` ).style.opacity ).join( '' ) ), '', 'nothing left inline on destroy' );
    return page;
} );

test( 'Interaction in a repeating Timeline: every round still plays in full (Q-163)', async () => {
    const page = await fresh();
    await setup( page, `<div id="tl" data-weeline-timeline="repeat: -1; hold: 2;"><div class="box" id="a" ${ RISE } ${ LIFT }></div></div>` );
    await startPage( page );
    await step( page, 1.2 );
    await point( page, '#a' );
    await step( page, 0.6 );
    near( ( await standsAt( page, '#a' ) ).y, -8, 0.05, 'lifts in the Hold' );
    await point( page, '#a', 'mouseleave' );
    await step( page, 0.7 ); // 2.5 s
    near( ( await standsAt( page, '#a' ) ).y, 0, 0.05, 'rests' );
    await step( page, 1 ); // 3.5 s: half way into round two
    near( ( await standsAt( page, '#a' ) ).y, 20, 2, 'the second round moves it again' );
    await step( page, 0.8 );
    near( ( await standsAt( page, '#a' ) ).y, 0, 0.05, 'and brings it home' );
    return page;
} );

test( 'Interaction over an entrance: two steps, Triggered By the parent, bound again (Q-163)', async () => {
    const page = await fresh();
    const TWO = `data-weeline-trigger="hover" data-weeline-trigger-anim="[ {on: 'parent', to: {y: -20}, duration: 0.5, ease: 'linear'}, {to: {y: -4}, duration: 0.5, position: 0.5, ease: 'linear'} ]"`;
    await setup( page, `<div class="e-con" id="p"><div class="box" id="e" ${ RISE } ${ TWO }></div></div><div class="e-con" id="tp" data-weeline-timeline=""><div class="box" id="t" ${ RISE } ${ TWO }></div></div>` );
    await startPage( page );
    // The editor binds the same node again after a control change, mid-entrance.
    await step( page, 0.3 );
    await page.evaluate( () => window.motionInteractions.initInteractions( document.getElementById( 'stage' ) ) );
    await step( page, 1 );
    for ( const [ host, el ] of [ [ '#p', '#e' ], [ '#tp', '#t' ] ] ) {
        near( ( await standsAt( page, el ) ).y, 0, 0.05, `${ el } arrived` );
        await point( page, host );
        await step( page, 0.5 );
        near( ( await standsAt( page, el ) ).y, -20, 1, `${ el }: the first step` );
        await step( page, 0.6 );
        near( ( await standsAt( page, el ) ).y, -4, 0.05, `${ el }: the second carries on from it` );
        await point( page, host, 'mouseleave' );
        await step( page, 1.2 );
        near( ( await standsAt( page, el ) ).y, 0, 0.05, `${ el } rests` );
    }
    // Bound again at rest: what the first binding left is the entrance's, still at rest.
    await page.evaluate( () => window.motionInteractions.initInteractions( document.getElementById( 'stage' ) ) );
    near( ( await standsAt( page, '#e' ) ).y, 0, 0.05, 'bound again: still at rest' );
    near( ( await standsAt( page, '#e' ) ).opacity, 1, 0.001, 'and visible' );
    return page;
} );

test( 'Interaction over an entrance: reduced motion, and Hidden Until Triggered, as before (Q-163)', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, `<div class="box" id="e" ${ POP } ${ GROW }></div><div class="box" id="h" data-weeline-trigger="hover" data-weeline-trigger-anim="from: {opacity: 0, y: 30}; duration: 0.5;"></div>` );
    await startPage( page );
    near( ( await standsAt( page, '#h' ) ).opacity, 0, 0.001, 'hidden from the start' );
    near( ( await standsAt( page, '#h' ) ).y, 30, 0.05, 'in its start pose' );
    await step( page, 0.1 );
    await point( page, '#e' );
    await step( page, 0.1 );
    near( ( await standsAt( page, '#e' ) ).scale, 1.1, 0.001, 'grows' );
    await point( page, '#e', 'mouseleave' );
    await step( page, 0.1 );
    near( ( await standsAt( page, '#e' ) ).scale, 1, 0.001, 'rests at its own size' );
    await point( page, '#h' );
    await step( page, 0.1 );
    near( ( await standsAt( page, '#h' ) ).opacity, 1, 0.001, 'shown by the hover' );
    return page;
} );

test( 'follower: writes nothing until its first move', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="f"></div>' );
    await page.evaluate( () => { window.f = window.kit.follower( $( '#f' ), [ 'x' ], { duration: 0.2 } ); } );
    ok( ! ( await page.evaluate( () => $( '#f' ).getAttribute( 'style' ) ) ), 'nothing written at rest' );
    near( await page.evaluate( () => window.f.get( 'x' ) ), 0, 0.01, 'reads where it is' );
    await page.evaluate( () => window.f.to( 'x', 40, { duration: 0.5, ease: 'linear' } ) );
    await step( page, 0.25 );
    near( await txOf( page, '#f' ), 20, 2, 'a move with its own duration' );
    return page;
} );

// ── Mouse and Velocity Skew (engine/mouse.js, engine/velocity.js) ───────────
// New with the port: the source had no tests for these runtimes. Expected
// values come from their own formulas (mouse.js: pointer offset × 2 ×
// strength; velocity.js: -speed × max, clamped).

/** The runtimes the page has fetched on demand, watched from here. */
function lazyModules( page ) {
    if ( ! page.lazyModules ) {
        page.lazyModules = [];
        page.on( 'requestfinished', ( r ) => {
            if ( /engine\/(mouse|velocity)\.js/.test( r.url() ) ) page.lazyModules.push( r.url() );
        } );
    }
    return page.lazyModules;
}

/** Start the engine on the stage and wait for the runtimes it loads on demand. */
async function startEngine( page, modules ) {
    const loaded = lazyModules( page );
    await page.evaluate( () => window.weeline.engine.init() );
    // Polled from here: the page's own timers and frames wait on the paused clock.
    for ( let i = 0; i < 100 && loaded.length < modules; i++ ) await page.waitForTimeout( 50 );
    await page.waitForTimeout( 100 ); // the import has resolved: let init() run
    await frames( page, 1 );
}

const pointer = ( page, sel, type, fx, fy ) => page.evaluate( ( [ s, t, x, y ] ) => {
    const el = s ? document.querySelector( s ) : window;
    const r = s ? el.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    el.dispatchEvent( new PointerEvent( t, { clientX: r.left + r.width * x, clientY: r.top + r.height * y, bubbles: true } ) );
}, [ sel, type, fx, fy ] );

test( 'Engine: Mouse and Velocity Skew load only on a page that uses them', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="e" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: 'linear'"></div>` );
    const loaded = lazyModules( page );
    await page.evaluate( () => window.weeline.engine.init() );
    await page.waitForTimeout( 300 );
    ok( 0 === loaded.length, 'nothing fetched without them: ' + loaded.join( ', ' ) );
    await page.evaluate( () => window.stage( '<div class="box" id="m" data-weeline-mouse="tilt: true; tiltGlare: false"></div><div class="box" id="v" data-weeline-velocity-skew="max: 8;"></div>' ) );
    await startEngine( page, 2 );
    ok( loaded.some( ( n ) => /mouse\.js/.test( n ) ) && loaded.some( ( n ) => /velocity\.js/.test( n ) ), 'both fetched once used: ' + loaded.join( ', ' ) );
    ok( await page.evaluate( () => 'none' === $( '#m' ).style.transition && 'none' === $( '#v' ).style.transition ), 'and started' );
    return page;
} );

test( 'Mouse Track: follows the pointer over its parent, the other way with Against, back on leave', async () => {
    const page = await fresh();
    await setup( page, `<div id="p" style="width:400px;height:400px"><div class="box" id="m" data-weeline-mouse="track: true; trackDir: with; trackStrength: 20; trackRel: parent; trackSmooth: 0.2;"></div></div>
        <div id="q" style="width:400px;height:400px"><div class="box" id="a" data-weeline-mouse="track: true; trackDir: against; trackStrength: 20; trackRel: parent; trackSmooth: 0.2;"></div></div>` );
    await startEngine( page, 1 );
    await pointer( page, '#p', 'pointermove', 1, 0.5 );
    await pointer( page, '#q', 'pointermove', 1, 0.5 );
    await step( page, 0.5 );
    near( await txOf( page, '#m' ), 20, 0.5, 'at the right edge: + strength' );
    near( await txOf( page, '#a' ), -20, 0.5, 'Against: − strength' );
    await pointer( page, '#p', 'pointerleave', 1, 0.5 );
    await step( page, 0.5 );
    near( await txOf( page, '#m' ), 0, 0.5, 'back on leave' );
    await page.evaluate( () => window.weeline.engine.destroyScoped( document.getElementById( 'stage' ) ) );
    ok( ! ( await page.evaluate( () => $( '#m' ).style.transform ) ), 'put back on destroy' );
    return page;
} );

test( '3D Tilt: leans toward the pointer, scales, draws its glare, settles on leave', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="t" style="position:relative;width:200px;height:200px" data-weeline-mouse="tilt: true; tiltMax: 10; tiltScale: 1.1; tiltSpeed: 0.2; tiltGlare: true;"></div>` );
    await startEngine( page, 1 );
    ok( await page.evaluate( () => !! $( '#t > .weeline-tilt-glare' ) && $( '#t' ).classList.contains( 'weeline-tilt' ) ), 'glare added' );
    await pointer( page, '#t', 'pointermove', 1, 0.5 );
    await step( page, 0.5 );
    const leaning = await page.evaluate( () => $( '#t' ).style.transform );
    ok( /rotateY\(10(\.0+)?deg\)/.test( leaning ) && /scale\(1\.1\)/.test( leaning ), 'right edge: rotateY = max, scaled: ' + leaning );
    await pointer( page, '#t', 'pointerleave', 1, 0.5 );
    await step( page, 0.5 );
    const rest = await page.evaluate( () => $( '#t' ).style.transform );
    ok( /rotateY\(0(\.0+)?deg\)/.test( rest ) && /scale\(1\)/.test( rest ), 'level again: ' + rest );
    await page.evaluate( () => window.weeline.engine.destroyScoped( document.getElementById( 'stage' ) ) );
    ok( await page.evaluate( () => ! $( '#t > .weeline-tilt-glare' ) && ! $( '#t' ).classList.contains( 'weeline-tilt' ) ), 'glare removed on destroy' );
    return page;
} );

test( 'Magnetic: pulled toward the pointer within reach, let go outside it', async () => {
    const page = await fresh();
    await setup( page, `<div style="padding:200px"><div class="box" id="g" data-weeline-mouse="magnet: true; magnetStrength: 0.5; magnetReach: 60;"></div></div>` );
    await startEngine( page, 1 );
    // 40 px right of the centre (the box is 100 px): inside, pulled by half.
    await page.evaluate( () => {
        const r = $( '#g' ).getBoundingClientRect();
        window.dispatchEvent( new PointerEvent( 'pointermove', { clientX: r.left + 90, clientY: r.top + 50 } ) );
    } );
    await step( page, 1 );
    near( await txOf( page, '#g' ), 20, 0.5, 'pulled by strength × distance' );
    await page.evaluate( () => window.dispatchEvent( new PointerEvent( 'pointermove', { clientX: 1100, clientY: 700 } ) ) );
    await step( page, 1.5 );
    near( await txOf( page, '#g' ), 0, 0.5, 'released outside its reach' );
    return page;
} );

test( 'Velocity Skew: leans with the scroll speed, settles when it stops', async () => {
    const page = await fresh();
    await setup( page, `<div class="tall"><div class="box" id="v" data-weeline-velocity-skew="max: 8;"></div></div>` );
    await startEngine( page, 1 );
    await page.evaluate( () => window.scrollTo( 0, 0 ) );
    await frames( page, 2 );
    await page.evaluate( () => window.scrollTo( 0, 400 ) );
    await frames( page, 1 );
    const skew = await page.evaluate( () => /skewY\((-?[\d.]+)deg\)/.exec( $( '#v' ).style.transform || '' )?.[ 1 ] );
    ok( undefined !== skew && Number( skew ) < -1 && Number( skew ) >= -8, `leaning back against a fast scroll down, at most max (${ skew })` );
    await step( page, 1.2 );
    const rest = await page.evaluate( () => /skewY\((-?[\d.]+)deg\)/.exec( $( '#v' ).style.transform || '' )?.[ 1 ] );
    near( Number( rest ), 0, 0.05, 'settled once the scroll stopped' );
    return page;
} );

test( 'Mouse and Velocity Skew stay still for visitors who prefer less motion', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, `<div class="box" id="t" data-weeline-mouse="tilt: true; tiltGlare: true;"></div><div class="box" id="v" data-weeline-velocity-skew="max: 8;"></div>` );
    await startEngine( page, 2 );
    await realFrames( page );
    ok( await page.evaluate( () => ! $( '#t .weeline-tilt-glare' ) && ! $( '#t' ).style.transition && ! $( '#v' ).style.transition ), 'neither built' );
    return page;
} );

// ── Scroll Effects (engine/scroll-effects.js) ──────────────────────────────
// New code, not a port. Expected numbers are worked out here from the
// definitions (the constants are written out again on purpose, so changing
// the module's constants fails these tests until the owner re-decides them):
// speed 1 = 100 px of travel (not relative to vh), 100 deg, 0.1 scale swing, 1 px blur, 0.1 opacity.
// Stage: 1000 px of space, the 200 px element (document top 1000), then 4000 px
// of page, in a 1200 x 800 viewport: the pass runs from scrollY 200 (top at the
// viewport's bottom) to 1200 (bottom at its top), rest at 700.

const SFX_PAGE = ( attr, spacer = 1000 ) => `<div style="height:${ spacer }px"></div><div id="e" style="height:200px;background:#5b4bea" data-weeline-scroll="${ attr }"></div><div class="tall"></div>`;

/** The scroll-effects chunk, watched from here. */
function sfxFetches( page ) {
    if ( ! page.sfxFetches ) {
        page.sfxFetches = [];
        page.on( 'requestfinished', ( r ) => {
            if ( /engine\/scroll-effects\.js/.test( r.url() ) ) page.sfxFetches.push( r.url() );
        } );
    }
    return page.sfxFetches;
}

/** Start the engine and wait for the Scroll Effects chunk (the page's own timers wait on the paused clock). */
async function startScrollEffects( page ) {
    const loaded = sfxFetches( page );
    await page.evaluate( () => window.weeline.engine.init() );
    for ( let i = 0; i < 100 && ! loaded.length; i++ ) await page.waitForTimeout( 50 );
    await page.waitForTimeout( 100 );
    await frames( page, 1 );
}

/** An element's pose, read from its computed style (less the kit's off-grid lean while it moves). */
const poseOf = ( page, sel = '#e' ) => page.evaluate( ( s ) => {
    const el = document.querySelector( s );
    const cs = getComputedStyle( el );
    const m = new DOMMatrixReadOnly( cs.transform );
    const blur = /blur\(([\d.]+)px\)/.exec( cs.filter );
    const turn = /skew\(0deg, (-?[\d.]+)deg\)/.exec( el.style.transform );
    return { x: m.m41, y: m.m42, rot: Math.atan2( m.b, m.a ) * 180 / Math.PI - ( turn ? Number( turn[ 1 ] ) : 0 ), scale: Math.hypot( m.a, m.b ), opacity: Number( cs.opacity ), blur: blur ? Number( blur[ 1 ] ) : 0 };
}, sel );

const sfxScenes = ( page ) => page.evaluate( () => window.kit.allScenes().length );

/** Settle the scrub after a scroll. */
const settle = ( page ) => step( page, 1.5 );

test( 'Scroll Effects parseRows: clamps, drops what it does not know, reads relative', async () => {
    const page = await fresh();
    await page.evaluate( () => window.loadScrollEffects() );
    const r = await page.evaluate( () => {
        const { parseRows } = window.scrollEffects;
        const attr = ( cfg ) => parseRows( cfg );
        return {
            plain: attr( { y: 'up 4 0 100', fade: 'in 4 20 80', relative: 'page' } ),
            clamped: attr( { y: 'down 99 -5 500', rot: 'ccw -3 99 100', x: 'right 5 70 20' } ),
            unknown: attr( { y: 'sideways 4 0 100', bogus: 'up 4 0 100', keyframes: 'a b c', media: '(min-width: 1px)', scale: 'up-down 2 10 90' } ),
            defaults: attr( { blur: 'out-in' } ),
            none: attr( {} ),
        };
    } );
    ok( 2 === r.plain.length && 'y' === r.plain[ 0 ].row && 'fade' === r.plain[ 1 ].row, 'known rows read' );
    ok( JSON.stringify( r.plain[ 1 ] ) === JSON.stringify( { row: 'fade', dir: 'in', speed: 4, from: 20, to: 80, sp: 0, ep: 100, ease: '', amount: null } ), 'a row reads as {row,dir,speed,from,to,sp,ep,ease,amount}' );
    const c = Object.fromEntries( r.clamped.map( ( x ) => [ x.row, x ] ) );
    ok( 10 === c.y.speed && 0 === c.y.from && 100 === c.y.to, 'speed 99 -> 10, from -5 -> 0, to 500 -> 100' );
    ok( 0 === c.rot.speed && 99 === c.rot.from && 100 === c.rot.to, 'speed -3 -> 0, from 99 kept, to 100' );
    ok( c.x.to > c.x.from, `to never ends before from (${ c.x.from }..${ c.x.to })` );
    ok( 1 === r.unknown.length && 'scale' === r.unknown[ 0 ].row, 'unknown direction, row and keys (keyframes, media) dropped' );
    ok( 0 === r.none.length, 'nothing in, nothing out' );
    ok( 4 === r.defaults[ 0 ].speed && 0 === r.defaults[ 0 ].from && 100 === r.defaults[ 0 ].to, 'missing numbers fall back to 4, 0, 100' );
    return page;
} );

test( 'Scroll Effects valueAt: every row and direction at p = 0, 0.5, 1', async () => {
    const page = await fresh();
    await page.evaluate( () => window.loadScrollEffects() );
    // speed 5: travel 5 x 100 = 500 px (+-250), rotation 500 deg (+-250),
    // scale a = 0.5 (up/down 1 -+ a/2, up-down/down-up 1 -+ a), fade d = 0.5, blur b = 5 px.
    const table = [
        [ 'y', 'up', [ 250, 0, -250 ] ], [ 'y', 'down', [ -250, 0, 250 ] ],
        [ 'x', 'left', [ 250, 0, -250 ] ], [ 'x', 'right', [ -250, 0, 250 ] ],
        [ 'rot', 'cw', [ -250, 0, 250 ] ], [ 'rot', 'ccw', [ 250, 0, -250 ] ],
        [ 'scale', 'up', [ 0.75, 1, 1.25 ] ], [ 'scale', 'down', [ 1.25, 1, 0.75 ] ],
        [ 'scale', 'up-down', [ 0.5, 1, 0.5 ] ], [ 'scale', 'down-up', [ 1.5, 1, 1.5 ] ],
        [ 'fade', 'in', [ 0.5, 0.75, 1 ] ], [ 'fade', 'out', [ 1, 0.75, 0.5 ] ],
        [ 'fade', 'in-out', [ 0.5, 1, 0.5 ] ], [ 'fade', 'out-in', [ 1, 0.5, 1 ] ],
        [ 'blur', 'in', [ 5, 2.5, 0 ] ], [ 'blur', 'out', [ 0, 2.5, 5 ] ],
        [ 'blur', 'in-out', [ 5, 0, 5 ] ], [ 'blur', 'out-in', [ 0, 5, 0 ] ],
    ];
    const got = await page.evaluate( ( rows ) => rows.map( ( [ row, dir ] ) => [ 0, 0.5, 1 ].map( ( p ) => window.scrollEffects.valueAt( row, dir, 5, p, 800 ) ) ), table );
    table.forEach( ( [ row, dir, want ], i ) => want.forEach( ( v, k ) => near( got[ i ][ k ], v, 1e-9, `${ row } ${ dir } at p=${ [ 0, 0.5, 1 ][ k ] }` ) ) );
    // Speed 0 is rest everywhere; the travel does not depend on the viewport height; the middle quarter is linear.
    const more = await page.evaluate( () => ( {
        still: [ 'y', 'x', 'rot' ].map( ( r ) => window.scrollEffects.valueAt( r, r === 'y' ? 'up' : r === 'x' ? 'left' : 'cw', 0, 0, 800 ) ),
        tall: window.scrollEffects.valueAt( 'y', 'down', 1, 1, 1000 ),
        quarter: window.scrollEffects.valueAt( 'y', 'up', 5, 0.25, 800 ),
    } ) );
    ok( more.still.every( ( v ) => 0 === Math.abs( v ) ), 'speed 0: no movement' );
    near( more.tall, 50, 1e-9, 'speed 1: 100 px travel, +50 at the end' );
    near( more.quarter, 125, 1e-9, 'a quarter in: half-way to the first pose' );
    // Same y travel on an 800 px and a 1000 px viewport (px per step, not a share of vh).
    const vhs = await page.evaluate( () => [ 800, 1000 ].map( ( vh ) => [ 0, 0.5, 1 ].map( ( q ) => window.scrollEffects.valueAt( 'y', 'up', 3, q, vh ) ) ) );
    vhs[ 0 ].forEach( ( v, k ) => near( v, [ 150, 0, -150 ][ k ], 1e-9, `y up 3, 800 px viewport, q index ${ k }` ) );
    vhs[ 1 ].forEach( ( v, k ) => near( v, vhs[ 0 ][ k ], 1e-9, `y up 3: 1000 px viewport equals 800 px, q index ${ k }` ) );
    return page;
} );

test( 'Scroll Effects: range points, easing per row, exact amounts, skew, extension rows', async () => {
    const page = await fresh();
    await page.evaluate( () => window.loadScrollEffects() );
    const r = await page.evaluate( () => {
        const { parseRows, valueAt, extendRows } = window.scrollEffects;
        const out = {};
        out.points = parseRows( { y: 'up 4 20 80 50 100', 'ease-y': 'smooth', 'amt-y': '120' } )[ 0 ];
        out.wide = parseRows( { y: 'up 4 70 20 0 100' } )[ 0 ];
        out.skew = [ 0, 0.5, 1 ].map( ( q ) => valueAt( 'skew', 'left', 4, q, 800 ) );
        out.amount = [ 0, 1 ].map( ( q ) => valueAt( 'y', 'up', 4, q, 800, 120 ) );
        extendRows( {
            gray: { dirs: [ 'in', 'out' ], step: 10, filter: 'grayscale', unit: '%', value: ( dir, a, t ) => ( 'in' === dir ? a * ( 1 - t ) : a * t ) },
            y: { dirs: [ 'up' ], value: () => 1, transform: 'translateY' },
            bad: { dirs: [ 'in' ], value: () => 1, transform: 'top' },
        } );
        out.gray = parseRows( { gray: 'out 5 0 100' } )[ 0 ];
        out.grayAt = valueAt( 'gray', 'out', 5, 1, 800 );
        out.bad = parseRows( { bad: 'in 4 0 100' } ).length;
        out.y = valueAt( 'y', 'up', 4, 0, 800 );
        return out;
    } );
    ok( 50 === r.points.sp && 100 === r.points.ep && 'smooth' === r.points.ease && 120 === r.points.amount, `points, ease and amount read (${ JSON.stringify( r.points ) })` );
    ok( 70 === r.wide.from && 20 === r.wide.to, 'with points the range is not reordered' );
    // skewX: a positive angle leans the top to the left, so Left ends at +10.
    near( r.skew[ 0 ], -10, 1e-9, 'skew left 4: -10 deg at the start' );
    near( r.skew[ 1 ], 0, 1e-9, 'skew at rest in the middle' );
    near( r.skew[ 2 ], 10, 1e-9, 'skew left 4: +10 deg at the end' );
    near( r.amount[ 0 ], 60, 1e-9, 'an amount of 120 px: +60 at the start, whatever the speed' );
    near( r.amount[ 1 ], -60, 1e-9, 'and -60 at the end' );
    ok( 'gray' === r.gray?.row, 'an extension row is read' );
    near( r.grayAt, 50, 1e-9, 'its value is its own (step 10 x speed 5)' );
    ok( 0 === r.bad, 'a transform outside the allow-list is refused' );
    near( r.y, 200, 1e-9, 'a free row cannot be replaced' );
    return page;
} );

test( 'Scroll Effects: smoothing, origin, and the editor pose (preview)', async () => {
    const page = await fresh();
    await setup( page, SFX_PAGE( 'y: up 4 0 100; rot: cw 4 0 100; origin: top-left; smooth: 0;' ) );
    await startScrollEffects( page );
    ok( 'left top' === await page.evaluate( () => $( '#e' ).style.transformOrigin ) || /0px 0px|left top/.test( await page.evaluate( () => getComputedStyle( $( '#e' ) ).transformOrigin ) ), 'origin: top-left' );
    await page.evaluate( () => window.loadScrollEffects() );
    const before = await sfxScenes( page );
    await page.evaluate( () => window.scrollEffects.preview( $( '#e' ), 0.5 ) );
    await frames( page, 1 );
    ok( before - 1 === await sfxScenes( page ), 'posing stands the scene aside' );
    near( ( await poseOf( page ) ).y, 0, 0.01, 'held at rest at 0.5' );
    await page.evaluate( () => window.scrollEffects.preview( $( '#e' ), 1 ) );
    near( ( await poseOf( page ) ).y, -200, 0.01, 'held at the end at 1' );
    // The engine starting again (a re-init) leaves a posed element alone.
    await page.evaluate( () => window.weeline.engine.init() );
    await frames( page, 1 );
    ok( before - 1 === await sfxScenes( page ), 'init() does not start a scene on a posed element' );
    near( ( await poseOf( page ) ).y, -200, 0.01, 'and the pose holds' );
    // A pose from given settings (the editor's, with Live Preview off).
    await page.evaluate( () => window.scrollEffects.preview( $( '#e' ), 0, 'x: right 2 0 100;' ) );
    const p = await poseOf( page );
    near( p.x, -100, 0.01, 'posed with the attribute it was given' );
    near( p.y, 0, 0.01, 'not with its own' );
    await page.evaluate( () => window.scrollEffects.preview( $( '#e' ), null ) );
    await frames( page, 2 );
    ok( before === await sfxScenes( page ), 'put back: the scene runs again' );
    return page;
} );

test( 'Engine: a Scroll Effect leaves the entrance alone, an extension\'s scroll scene does not (D-44)', async () => {
    const page = await fresh();
    const both = ( id, scroll ) => `<div class="box" id="${ id }" data-weeline-scroll="${ scroll }" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: 'linear'"></div>`;
    await setup( page, [
        both( 'fx', 'y: up 4 0 100;' ),
        both( 'rel', 'relative: page; fade: in 4 0 100;' ),
        both( 'scene', "keyframes: 'a'; scrub: true;" ),
        `<div data-weeline-scroll="y: up 4 0 100;"><div class="box" id="kid" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: 'linear'"></div></div>`,
        `<div data-weeline-scroll="pin: true; keyframes: 'a'"><div class="box" id="sceneKid" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: 'linear'"></div></div>`,
    ].join( '' ) );
    await page.evaluate( () => window.weeline.engine.init() );
    await frames( page, 2 );
    const has = await page.evaluate( () => [ 'fx', 'rel', 'scene', 'kid', 'sceneKid' ].map( ( id ) => !! document.getElementById( id )._weelineEntrance ) );
    ok( has[ 0 ] && has[ 1 ], 'an element with a Scroll Effect still gets its entrance' );
    ok( has[ 3 ], 'and so does a child of one' );
    ok( ! has[ 2 ] && ! has[ 4 ], 'a keyframes scene still builds its own, no entrance of ours' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
} );

test( 'Engine: Scroll Effects load only on a page that uses them', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="m" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: 'linear'"></div>` );
    const loaded = sfxFetches( page );
    await page.evaluate( () => window.weeline.engine.init() );
    await page.waitForTimeout( 300 );
    ok( 0 === loaded.length, 'not fetched without data-weeline-scroll: ' + loaded.join( ', ' ) );
    ok( 0 === await sfxScenes( page ), 'and no scene' );
    await page.evaluate( ( h ) => window.stage( h ), SFX_PAGE( 'y: up 4 0 100;' ) );
    await startScrollEffects( page );
    ok( 1 === loaded.length, 'fetched once it is used: ' + loaded.join( ', ' ) );
    ok( 1 === await sfxScenes( page ), 'one scene for the element' );
    await page.evaluate( () => window.weeline.engine.init() );
    await frames( page, 2 );
    ok( 1 === await sfxScenes( page ), 'a second init does not stack' );
    return page;
} );

test( 'Scroll Effects: range start = first pose, middle = rest, end = last pose', async () => {
    const page = await fresh();
    // Every row at once, on shapes that are at rest in the middle (speed 4: travel 400 px; rot speed 1: 100 deg so atan2 does not wrap; a 0.4, d 0.4, b 4 px).
    await setup( page, SFX_PAGE( 'y: up 4 0 100; x: left 4 0 100; rot: cw 1 0 100; scale: up-down 4 0 100; fade: in-out 4 0 100; blur: in-out 4 0 100;' ) );
    await startScrollEffects( page );
    let p = await poseOf( page );
    near( p.y, 200, 0.01, 'start: y' ); near( p.x, 200, 0.01, 'start: x' ); near( p.rot, -50, 0.01, 'start: rot' );
    near( p.scale, 0.6, 0.001, 'start: scale' ); near( p.opacity, 0.6, 0.001, 'start: opacity' ); near( p.blur, 4, 0.001, 'start: blur' );
    await scrollTo( page, 700 );
    await settle( page );
    p = await poseOf( page );
    near( p.y, 0, 0.01, 'middle: y' ); near( p.x, 0, 0.01, 'middle: x' ); near( p.rot, 0, 0.01, 'middle: rot' );
    near( p.scale, 1, 0.001, 'middle: scale' ); near( p.opacity, 1, 0.001, 'middle: opacity' ); near( p.blur, 0, 0.001, 'middle: blur' );
    await scrollTo( page, 1200 );
    await settle( page );
    p = await poseOf( page );
    near( p.y, -200, 0.01, 'end: y' ); near( p.x, -200, 0.01, 'end: x' ); near( p.rot, 50, 0.01, 'end: rot' );
    near( p.scale, 0.6, 0.001, 'end: scale' ); near( p.opacity, 0.6, 0.001, 'end: opacity' ); near( p.blur, 4, 0.001, 'end: blur' );
    // Past the pass it holds the last pose.
    await scrollTo( page, 2000 );
    await settle( page );
    near( ( await poseOf( page ) ).y, -200, 0.01, 'past the end: holds' );
    ok( 1 === await sfxScenes( page ), 'all six rows in one scene' );
    return page;
} );

test( 'Scroll Effects: y, fade and scale together, one-way shapes, a row\'s own range', async () => {
    const page = await fresh();
    // y up 4 (+-200), fade in 4 (0.6 -> 1), scale down 2 (1.1 -> 0.9), all over 20..80 % of the viewport.
    // Range in progress: starts 0.2 x 800 / 1000 = 0.16, ends 1 - 0.2 x 800 / 1000 = 0.84 (scrollY 360 .. 1040).
    await setup( page, SFX_PAGE( 'y: up 4 20 80; fade: in 4 20 80; scale: down 2 20 80;' ) );
    await startScrollEffects( page );
    let p = await poseOf( page );
    near( p.y, 200, 0.01, 'before the range: first pose, y' ); near( p.opacity, 0.6, 0.001, 'opacity' ); near( p.scale, 1.1, 0.001, 'scale' );
    await scrollTo( page, 360 );
    await settle( page );
    p = await poseOf( page );
    near( p.y, 200, 0.01, 'at its start: y' ); near( p.opacity, 0.6, 0.001, 'opacity' ); near( p.scale, 1.1, 0.001, 'scale' );
    await scrollTo( page, 700 );
    await settle( page );
    p = await poseOf( page );
    near( p.y, 0, 0.01, 'half-way: y at rest' ); near( p.opacity, 0.8, 0.001, 'opacity half-way' ); near( p.scale, 1, 0.001, 'scale at rest' );
    await scrollTo( page, 1040 );
    await settle( page );
    p = await poseOf( page );
    near( p.y, -200, 0.01, 'at its end: y' ); near( p.opacity, 1, 0.001, 'opacity' ); near( p.scale, 0.9, 0.001, 'scale' );
    await scrollTo( page, 530 ); // a quarter into the range: 360 + 170
    await settle( page );
    p = await poseOf( page );
    near( p.y, 100, 0.01, 'a quarter in: y' ); near( p.opacity, 0.7, 0.001, 'a quarter in: opacity' ); near( p.scale, 1.05, 0.001, 'a quarter in: scale' );
    return page;
} );

test( 'Scroll Effects: a page opened already scrolled starts at the right pose, no flash', async () => {
    const page = await fresh();
    await setup( page, SFX_PAGE( 'y: up 4 0 100; fade: in 4 0 100;' ) );
    await scrollTo( page, 500 ); // p = 0.3
    await page.evaluate( () => window.weeline.engine.init() );
    const loaded = sfxFetches( page );
    for ( let i = 0; i < 100 && ! loaded.length; i++ ) await page.waitForTimeout( 50 );
    await page.waitForTimeout( 100 );
    await frames( page, 1 ); // one frame: nothing has had time to glide
    const p = await poseOf( page );
    near( p.y, 80, 0.01, 'y for p = 0.3: 200 x 0.4' );
    near( p.opacity, 0.72, 0.001, 'opacity for p = 0.3: 0.6 + 0.4 x 0.3' );
    return page;
} );

test( 'scrub: a scene created mid-range starts at the current progress, not at rest', async () => {
    const page = await fresh();
    await setup( page, '<div style="height:1000px"></div><div class="box" id="b"></div><div class="tall"></div>' );
    await scrollTo( page, 700 );
    await page.evaluate( () => {
        const anim = window.kit.to( '#b', { x: [ 0, 1000 ], ease: 'linear', duration: 1, autoplay: false } );
        window.sc = window.kit.scene( { trigger: $( '#b' ), start: 'top bottom', end: 'bottom top', scrub: 1, animation: anim } );
    } );
    await frames( page, 1 ); // one frame: asserted before anything has settled
    const target = await page.evaluate( () => window.sc.progress * 1000 );
    ok( target > 100 && target < 900, `the page is mid-range (got ${ target })` );
    near( await page.evaluate( () => tx( '#b' ) ), target, 1, 'first frame already at the current progress' );
    return page;
} );

test( 'Scroll Effects: the first frame of a page opened mid-range has the whole pose, under Elementor\'s transform transition', async () => {
    const page = await fresh();
    // Elementor gives containers `transition: transform .4s`; it must not ease the scrub's writes.
    await setup( page, '<div style="height:1000px"></div><div id="e" style="height:200px;background:#5b4bea;transition:transform .4s" data-weeline-scroll="y: up 4 0 100; rot: cw 4 0 100; scale: up 4 0 100; fade: in 4 0 100;"></div><div class="tall"></div>' );
    await scrollTo( page, 500 );
    const loaded = sfxFetches( page );
    await page.evaluate( () => window.weeline.engine.init() );
    for ( let i = 0; i < 100 && ! loaded.length; i++ ) await page.waitForTimeout( 50 );
    await frames( page, 1 );
    const first = await poseOf( page );
    await settle( page );
    await page.waitForTimeout( 600 ); // a CSS transition runs on the real clock
    const done = await poseOf( page );
    ok( Math.abs( done.y ) > 1 && Math.abs( done.rot ) > 1 && Math.abs( done.scale - 1 ) > 0.005, 'the settled pose is off rest, or the test proves nothing' );
    near( first.y, done.y, 0.01, 'y on the first frame' );
    near( first.rot, done.rot, 0.01, 'rotation on the first frame' );
    near( first.scale, done.scale, 0.0005, 'scale on the first frame' );
    near( first.opacity, done.opacity, 0.001, 'opacity on the first frame' );
    return page;
} );

test( 'Scroll Effects: relative to the page measures the whole document', async () => {
    const page = await fresh();
    // The page is 5200 px high: scrollY runs 0 .. 4400.
    await setup( page, SFX_PAGE( 'y: up 4 0 100; relative: page;' ) );
    await startScrollEffects( page );
    near( ( await poseOf( page ) ).y, 200, 0.01, 'top of the page: first pose' );
    await scrollTo( page, 2200 );
    await settle( page );
    near( ( await poseOf( page ) ).y, 0, 0.01, 'half-way down the page: rest' );
    await scrollTo( page, 4400 );
    await settle( page );
    near( ( await poseOf( page ) ).y, -200, 0.01, 'bottom of the page: last pose' );
    return page;
} );

test( 'Scroll Effects: the viewport height is read again when the page is measured again', async () => {
    const page = await fresh( { height: 800 } );
    await setup( page, SFX_PAGE( 'y: up 5 0 100;' ) );
    await startScrollEffects( page );
    near( ( await poseOf( page ) ).y, 250, 0.01, '800 px viewport: travel 500 px, +250' );
    await page.setViewportSize( { width: 1200, height: 600 } );
    await realFrames( page );
    await step( page, 1 );
    // Still at the first pose (scrollY 0, pass now starts at 1000 - 600); the travel is in px, so the same 500 px, +250.
    near( ( await poseOf( page ) ).y, 250, 0.01, '600 px viewport: still +250' );
    return page;
} );

test( 'Scroll Effects: Reduced motion writes nothing', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, SFX_PAGE( 'y: up 4 0 100; fade: in 4 0 100; blur: in 4 0 100;' ) );
    await page.evaluate( () => window.weeline.engine.init() );
    await page.waitForTimeout( 500 );
    await frames( page, 2 );
    ok( ! ( await page.evaluate( () => $( '#e' ).getAttribute( 'style' ) ).then( ( s ) => /transform|opacity|filter/.test( s || '' ) ) ), 'no inline motion style' );
    ok( 0 === await sfxScenes( page ), 'no scene' );
    // Straight into the module too: it returns before creating anything.
    await page.evaluate( async () => { await window.loadScrollEffects(); } );
    const p = await poseOf( page );
    near( p.y, 0, 0.01, 'at rest' ); near( p.opacity, 1, 0.001, 'fully visible' );
    return page;
} );

test( 'Scroll Effects: media gate builds while the query matches and takes it all down when it stops', async () => {
    const page = await fresh( { width: 1200 } );
    await setup( page, SFX_PAGE( 'y: up 4 0 100; fade: in 4 0 100; media: (min-width: 1000px);' ) );
    await startScrollEffects( page );
    ok( 1 === await sfxScenes( page ), 'built on a wide viewport' );
    near( ( await poseOf( page ) ).y, 200, 0.01, 'at its first pose' );
    await page.setViewportSize( { width: 800, height: 800 } );
    await realFrames( page );
    ok( 0 === await sfxScenes( page ), 'no scene on a narrow one' );
    ok( await page.evaluate( () => ! /transform|opacity/.test( $( '#e' ).getAttribute( 'style' ) || '' ) ), 'and no inline style left' );
    await page.setViewportSize( { width: 1200, height: 800 } );
    await realFrames( page );
    ok( 1 === await sfxScenes( page ), 'built again when wide again' );
    return page;
} );

test( 'Scroll Effects: destroy removes every inline style it set and its scene', async () => {
    const page = await fresh();
    await setup( page, SFX_PAGE( 'y: up 4 0 100; x: left 2 0 100; rot: cw 1 0 100; scale: up 4 0 100; fade: in 4 0 100; blur: in 4 0 100;' ) );
    await page.evaluate( () => $( '#e' ).style.color = 'red' ); // someone else's style stays
    const before = await sfxScenes( page );
    await startScrollEffects( page );
    ok( await page.evaluate( () => /transform/.test( $( '#e' ).getAttribute( 'style' ) ) && /opacity/.test( $( '#e' ).getAttribute( 'style' ) ) && /filter/.test( $( '#e' ).getAttribute( 'style' ) ) ), 'styles written' );
    ok( before + 1 === await sfxScenes( page ), 'one scene' );
    await page.evaluate( () => window.weeline.engine.destroyScoped( document.getElementById( 'stage' ) ) );
    const mine = ( st ) => /transform|opacity|filter|translate|rotate|scale/.test( st || '' );
    const left = await page.evaluate( () => $( '#e' ).getAttribute( 'style' ) );
    ok( ! mine( left ) && /color: red/.test( left ) && /height: 200px/.test( left ), `only the foreign styles are left, got "${ left }"` );
    ok( before === await sfxScenes( page ), 'scene count back to what it was' );
    await scrollTo( page, 900 );
    ok( ! mine( await page.evaluate( () => $( '#e' ).getAttribute( 'style' ) ) ), 'and scrolling writes nothing more' );
    return page;
} );

// ── SVG Draw (kit/svg.js, engine/draw.js) ──────────────────────────────────
// New code, not a port. Anime's drawable gives every shape a pathLength of 1000
// and writes the drawn part of the outline as `stroke-dasharray` ("drawn gap")
// and `stroke-dashoffset` (-start x 1000), so a shape standing at "start end"
// reads back as dasharray[0] = (end - start) x 1000, offset = -start x 1000.
// Expected fractions are worked out from the definitions, on linear eases.

const DRAW_SHAPES = '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000" stroke-width="4"/>'
    + '<path id="b" d="M0 50 L100 50" fill="none" stroke="#000" stroke-width="4"/>'
    + '<circle id="c" cx="50" cy="80" r="10" fill="#f00" stroke="#000"/>';
const DRAW_PAGE = ( attr, inner = DRAW_SHAPES, spacer = 0 ) => `<div style="height:${ spacer }px"></div>`
    + `<div id="e" data-weeline-draw="${ attr }" style="width:200px"><svg viewBox="0 0 100 100" width="200" height="200">${ inner }</svg></div><div class="tall"></div>`;

/** The draw chunk, watched from here. */
function drawFetches( page ) {
    if ( ! page.drawFetches ) {
        page.drawFetches = [];
        page.on( 'requestfinished', ( r ) => {
            if ( /engine\/draw\.js/.test( r.url() ) ) page.drawFetches.push( r.url() );
        } );
    }
    return page.drawFetches;
}

/** Start the engine and wait for the Draw chunk (the page's own timers wait on the paused clock). */
async function startDraw( page ) {
    const loaded = drawFetches( page );
    await page.evaluate( () => window.weeline.engine.init() );
    for ( let i = 0; i < 100 && ! loaded.length; i++ ) await page.waitForTimeout( 50 );
    await page.waitForTimeout( 100 );
    await frames( page, 1 );
}

/** [ start, end ] of the drawn part of a shape, 0..1, read from the attributes Anime writes. */
const drawn = ( page, sel ) => page.evaluate( ( s ) => {
    const el = document.querySelector( s );
    const offset = Number( el.getAttribute( 'stroke-dashoffset' ) );
    const dash = Number( String( el.getAttribute( 'stroke-dasharray' ) ).split( /[\s,]+/ )[ 0 ] );
    return [ -offset / 1000, ( dash - offset ) / 1000 ];
}, sel );
const sameDrawn = async ( page, sel, want, tol, what ) => {
    const got = await drawn( page, sel );
    near( got[ 0 ], want[ 0 ], tol, `${ what } (start)` );
    near( got[ 1 ], want[ 1 ], tol, `${ what } (end)` );
};
const drawScenes = ( page ) => page.evaluate( () => window.kit.allScenes().length );
const untouched = ( page, sel ) => page.evaluate( ( s ) => {
    const el = document.querySelector( s );
    return [ 'pathLength', 'stroke-dasharray', 'stroke-dashoffset', 'draw', 'style' ].every( ( a ) => ! el.hasAttribute( a ) );
}, sel );

test( 'kit motionPath / morphTo (N-02): follow a path and turn with it; morph a path; bad elements give null with one warning', async () => {
    const page = await fresh();
    const warns = [];
    page.on( 'console', ( m ) => 'warning' === m.type() && warns.push( m.text() ) );
    await setup( page, '<svg id="s" width="200" height="200" viewBox="0 0 200 200" style="position:absolute;left:0;top:0">'
        + '<path id="route" d="M0 0 L100 100" fill="none" stroke="#000"/>'
        + '<circle id="dot" cx="0" cy="0" r="4"/>'
        + '<path id="a" d="M0 0 L10 0 L10 10"/><path id="b" d="M0 0 L20 0 L20 20"/><circle id="c" cx="5" cy="5" r="5"/></svg><div id="d"></div>' );
    await page.evaluate( () => {
        const k = window.kit;
        window.path = k.motionPath( $( '#route' ) );
        k.to( '#dot', { ...window.path, duration: 1, ease: 'linear' } );
        k.to( '#a', { d: k.morphTo( $( '#b' ), 0 ), duration: 1, ease: 'linear' } );
    } );
    await step( page, 0.5 );
    const mid = await page.evaluate( () => {
        const m = new DOMMatrixReadOnly( getComputedStyle( $( '#dot' ) ).transform );
        return { x: m.m41, y: m.m42, angle: Math.atan2( m.m12, m.m11 ) * 180 / Math.PI, d: $( '#a' ).getAttribute( 'd' ) };
    } );
    near( mid.x, 50, 1, 'halfway along the path: x' );
    near( mid.y, 50, 1, 'halfway along the path: y' );
    near( mid.angle, 45, 1, 'turned with the path (45°)' );
    ok( /15/.test( mid.d ), 'morph halfway: ' + mid.d );
    await step( page, 0.6 );
    const end = await page.evaluate( () => $( '#a' ).getAttribute( 'd' ).replace( /\s+/g, ' ' ).trim() );
    ok( /L\s*20[ ,]0\s*L\s*20[ ,]20/.test( end ), 'morph ends on the target shape: ' + end );

    const bad = await page.evaluate( () => {
        const k = window.kit;
        const r = {
            nullPath: k.motionPath( null ), divPath: k.motionPath( $( '#d' ) ), again: k.motionPath( null ),
            circleTarget: k.morphTo( $( '#c' ) ), missingTarget: k.morphTo( null ),
            keys: Object.keys( window.path ).sort().join( ',' ),
        };
        // A shape that cannot be morphed keeps its own shape: no throw.
        try { k.to( '#c', { points: k.morphTo( $( '#b' ), 0 ), duration: 0.2 } ); r.threw = false; } catch ( e ) { r.threw = String( e ); }
        return r;
    } );
    await step( page, 0.3 );
    ok( null === bad.nullPath && null === bad.divPath && null === bad.again, 'motionPath: a missing or non-SVG element gives null' );
    ok( null === bad.circleTarget && null === bad.missingTarget, 'morphTo: a target that is not a path/polygon/polyline gives null' );
    ok( 'rotate,translateX,translateY' === bad.keys, 'motionPath gives translateX, translateY, rotate: ' + bad.keys );
    ok( false === bad.threw && 0 === page.errors.length, 'morphing a circle does not throw: ' + bad.threw + ' ' + page.errors.join( ' ' ) );
    ok( 'r' === ( await page.evaluate( () => $( '#c' ).getAttribute( 'r' ) && 'r' ) ) && '5' === await page.evaluate( () => $( '#c' ).getAttribute( 'r' ) ), 'the circle keeps its shape' );
    const pathWarns = warns.filter( ( w ) => w.includes( 'motion path' ) ).length;
    ok( 2 === pathWarns, 'one warning per kind of bad element (null, div): ' + pathWarns );
    ok( warns.some( ( w ) => w.includes( 'cannot be morphed' ) ), 'the circle being morphed warns' );
    return page;
} );

test( 'SVG Draw parseDraw: defaults, ranges, once, target as a string, unknown keys ignored', async () => {
    const page = await fresh();
    await page.evaluate( () => window.loadDraw() );
    const r = await page.evaluate( () => {
        const { parseDraw } = window.drawModule;
        return {
            none: parseDraw( {} ),
            set: parseDraw( { start: 'load', dir: 'in-out', dur: 3, delay: 0.5, ease: 'bounce', stagger: 0.2, fill: 'fade', once: 0, target: '.logo path', scrub: 1, media: '(min-width: 1px)' } ),
            clamped: parseDraw( { dur: 99, delay: -4, stagger: 50, dir: 'sideways', start: 'later', fill: 'x' } ),
            low: parseDraw( { dur: 0 } ),
            numeric: parseDraw( { target: 5 } ),
            off: parseDraw( { once: false } ),
            loop: parseDraw( { repeat: 'loop', hold: 2, rest: 0, drawn: 1 } ),
            badRepeat: parseDraw( { repeat: 'bounce', hold: 99, rest: -1, drawn: 1, dir: 'out' } ),
        };
    } );
    ok( JSON.stringify( r.none ) === JSON.stringify( { start: 'view', dir: 'in', dur: 1.5, delay: 0, ease: 'smooth', stagger: 0, fill: 'none', once: true, repeat: 'off', hold: 1.5, rest: 0.5, drawn: false, target: '' } ), 'defaults: ' + JSON.stringify( r.none ) );
    ok( JSON.stringify( r.set ) === JSON.stringify( { start: 'load', dir: 'in-out', dur: 3, delay: 0.5, ease: 'bounce', stagger: 0.2, fill: 'fade', once: false, repeat: 'off', hold: 1.5, rest: 0.5, drawn: false, target: '.logo path' } ), 'every key read, scrub and media left out: ' + JSON.stringify( r.set ) );
    ok( 10 === r.clamped.dur && 0 === r.clamped.delay && 2 === r.clamped.stagger, 'dur 99 -> 10, delay -4 -> 0, stagger 50 -> 2' );
    ok( 'in' === r.clamped.dir && 'view' === r.clamped.start && 'none' === r.clamped.fill, 'unknown words fall back to the defaults' );
    near( r.low.dur, 0.1, 1e-9, 'dur 0 -> the lowest, 0.1' );
    ok( '5' === r.numeric.target, 'a numeric target is made a string' );
    ok( false === r.off.once, 'once: false is off' );
    ok( 'loop' === r.loop.repeat && 2 === r.loop.hold && 0 === r.loop.rest && true === r.loop.drawn, 'Repeat read: ' + JSON.stringify( r.loop ) );
    ok( 'off' === r.badRepeat.repeat && 30 === r.badRepeat.hold && 0 === r.badRepeat.rest && false === r.badRepeat.drawn, 'Repeat cleaned (unknown → off, hold ≤ 30, rest ≥ 0, drawn only for a repeating draw in): ' + JSON.stringify( r.badRepeat ) );
    return page;
} );

test( 'SVG Draw kit: drawEase never leaves 0..1, however far the curve overshoots', async () => {
    const page = await fresh();
    const r = await page.evaluate( () => {
        const out = {};
        [ 'overshoot', 'elastic', 'bounce', 'anticipate', 'spring-wobbly', 'smooth', 'linear' ].forEach( ( name ) => {
            const f = window.kit.drawEase( name );
            let min = 1, max = 0;
            for ( let i = 0; i <= 200; i++ ) {
                const v = f( i / 200 );
                min = Math.min( min, v );
                max = Math.max( max, v );
            }
            out[ name ] = [ min, max, f( 0 ), f( 1 ) ];
        } );
        return out;
    } );
    Object.entries( r ).forEach( ( [ name, [ min, max, a, b ] ] ) => {
        ok( min >= 0 && max <= 1, `${ name } stays in 0..1 (${ min }..${ max })` );
        near( a, 0, 1e-9, `${ name } starts at 0` );
        near( b, 1, 1e-9, `${ name } ends at 1` );
    } );
    // The unclamped curve does leave the range, so the clamp is doing something.
    ok( await page.evaluate( () => window.kit.easeFunction( 'overshoot' )( 0.7 ) > 1 ), 'the plain overshoot goes past 1' );
    return page;
} );

test( 'SVG Draw: draw in, out and in-out on load, dash offsets at 0, half and the end', async () => {
    const page = await fresh();
    // dur 2 on a linear ease: progress = seconds / 2.
    await setup( page, DRAW_PAGE( 'start: load; dir: in; dur: 2; ease: linear;', '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/>' ) );
    await startDraw( page );
    near( await page.evaluate( () => Number( $( '#a' ).getAttribute( 'pathLength' ) ) ), 1000, 0, 'pathLength 1000' );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.02, 'in: nothing at 0' );
    ok( /^-?0$/.test( await page.evaluate( () => $( '#a' ).getAttribute( 'stroke-dashoffset' ) ) ), 'offset 0' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.03, 'in: half at 1 s' );
    await step( page, 1.2 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'in: all at 2 s' );

    await page.evaluate( () => { window.weeline.engine.destroyScoped( $( '#stage' ) ); $( '#e' ).setAttribute( 'data-weeline-draw', 'start: load; dir: out; dur: 2; ease: linear;' ); } );
    await startDraw( page );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.02, 'out: all at 0' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0.5, 1 ], 0.03, 'out: rubbed out from the start, half at 1 s' );
    await step( page, 1.2 );
    await sameDrawn( page, '#a', [ 1, 1 ], 0.001, 'out: nothing at 2 s' );

    await page.evaluate( () => { window.weeline.engine.destroyScoped( $( '#stage' ) ); $( '#e' ).setAttribute( 'data-weeline-draw', 'start: load; dir: in-out; dur: 2; ease: linear;' ); } );
    await startDraw( page );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.02, 'in-out: nothing at 0' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.03, 'in-out: half drawn at 1 s' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.03, 'in-out: all drawn at 2 s' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0.5, 1 ], 0.03, 'in-out: half rubbed out at 3 s' );
    await step( page, 1.2 );
    await sameDrawn( page, '#a', [ 1, 1 ], 0.001, 'in-out: nothing at 4 s' );
    return page;
} );

test( 'SVG Draw: delay holds the start pose, stagger offsets each shape', async () => {
    const page = await fresh();
    // delay 1, dur 1, stagger 0.5, three shapes: a runs 1..2 s, b 1.5..2.5 s, c 2..3 s.
    await setup( page, DRAW_PAGE( 'start: load; dur: 1; delay: 1; stagger: 0.5; ease: linear;' ) );
    await startDraw( page );
    await step( page, 0.8 );
    for ( const id of [ 'a', 'b', 'c' ] ) await sameDrawn( page, '#' + id, [ 0, 0 ], 0.001, `${ id } waits out the delay` );
    await step( page, 0.7 ); // 1.5 s
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.04, 'a half drawn at 1.5 s' );
    await sameDrawn( page, '#b', [ 0, 0 ], 0.04, 'b just starting' );
    await sameDrawn( page, '#c', [ 0, 0 ], 0.001, 'c not yet' );
    await step( page, 0.5 ); // 2.0 s
    await sameDrawn( page, '#a', [ 0, 1 ], 0.04, 'a done at 2 s' );
    await sameDrawn( page, '#b', [ 0, 0.5 ], 0.04, 'b half at 2 s' );
    await sameDrawn( page, '#c', [ 0, 0 ], 0.04, 'c starting at 2 s' );
    await step( page, 1.2 );
    for ( const id of [ 'a', 'b', 'c' ] ) await sameDrawn( page, '#' + id, [ 0, 1 ], 0.001, `${ id } done` );
    return page;
} );

test( 'SVG Draw: an overshooting ease never draws past the path', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: load; dur: 2; ease: elastic;', '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/>' ) );
    await startDraw( page );
    for ( let i = 0; i < 24; i++ ) {
        await step( page, 0.1 );
        const [ s, e ] = await drawn( page, '#a' );
        ok( s >= -1e-9 && e <= 1 + 1e-9 && e >= s, `fraction ${ s }..${ e } at ${ ( i + 1 ) / 10 } s` );
    }
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'ends complete' );
    return page;
} );

test( 'SVG Draw: fill fade fades fill-opacity in after the draw, never touches fill', async () => {
    const page = await fresh();
    // dur 1, then the fill's own 0.5 s: 1..1.5 s.
    await setup( page, DRAW_PAGE( 'start: load; dur: 1; ease: linear; fill: fade;', '<circle id="c" cx="50" cy="50" r="30" fill="#f00" stroke="#000"/>' ) );
    const fill = await page.evaluate( () => getComputedStyle( $( '#c' ) ).fill );
    await startDraw( page );
    const op = () => page.evaluate( () => Number( getComputedStyle( $( '#c' ) ).fillOpacity ) );
    near( await op(), 0, 0.001, 'fill invisible at the start' );
    await step( page, 0.8 );
    near( await op(), 0, 0.001, 'still invisible while the stroke draws' );
    await step( page, 0.45 ); // 1.25 s
    near( await op(), 0.5, 0.06, 'half faded in at 1.25 s' );
    await step( page, 0.6 );
    near( await op(), 1, 0.001, 'fully in' );
    ok( fill === await page.evaluate( () => getComputedStyle( $( '#c' ) ).fill ), 'the fill colour is the designer\'s' );
    ok( ! await page.evaluate( () => /(^|;)\s*fill:/.test( $( '#c' ).getAttribute( 'style' ) || '' ) ), 'no inline fill' );
    // A fill at 0.4 rests at 0.4, not 1.
    await page.evaluate( () => { window.weeline.engine.destroyScoped( $( '#stage' ) ); $( '#c' ).setAttribute( 'fill-opacity', '0.4' ); } );
    await startDraw( page );
    await step( page, 2 );
    near( await op(), 0.4, 0.001, 'rests at the designer\'s own fill-opacity' );
    return page;
} );

test( 'SVG Draw: fill fade with out fades the fill away before rubbing the stroke out', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: load; dir: out; dur: 1; ease: linear; fill: fade;', '<circle id="c" cx="50" cy="50" r="30" fill="#f00" stroke="#000"/>' ) );
    await startDraw( page );
    const op = () => page.evaluate( () => Number( getComputedStyle( $( '#c' ) ).fillOpacity ) );
    near( await op(), 1, 0.08, 'out starts filled (a frame of the fade has run)' );
    await sameDrawn( page, '#c', [ 0, 1 ], 0.001, 'and fully drawn' );
    await step( page, 0.25 );
    near( await op(), 0.5, 0.06, 'the fill fades first' );
    await sameDrawn( page, '#c', [ 0, 1 ], 0.001, 'the stroke waits' );
    await step( page, 0.75 ); // 1.0 s: stroke half-way
    near( await op(), 0, 0.001, 'fill gone' );
    await sameDrawn( page, '#c', [ 0.5, 1 ], 0.06, 'then the stroke goes' );
    return page;
} );

// ── SVG Draw Repeat (D-111): dur 1, linear; Hold 1, Rest 0.5 → a round of 2.5 s ──

const LINE = '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/>';

test( 'SVG Draw Repeat: Loop draws, holds, clears, rests and draws again', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: load; dir: in; dur: 1; ease: linear; repeat: loop; hold: 1; rest: 0.5;', LINE ) );
    await startDraw( page );
    await step( page, 0.5 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.05, 'half drawn at 0.5 s' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.01, 'held whole at 1.5 s' );
    await step( page, 0.7 );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.01, 'cleared, resting at 2.2 s' );
    await step( page, 0.8 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.06, 'the next round half drawn at 3.0 s' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'SVG Draw Repeat: Alternate draws back the way it came', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: load; dir: in; dur: 1; ease: linear; repeat: alternate; hold: 1; rest: 0.5;', LINE ) );
    await startDraw( page );
    await step( page, 1.5 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.01, 'held whole at 1.5 s' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.06, 'half drawn back at 2.5 s' );
    await step( page, 0.7 );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.01, 'empty, resting at 3.2 s' );
    await step( page, 0.8 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.06, 'drawing again at 4.0 s' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'SVG Draw Repeat: Starts Drawn shows it whole, holds, then goes round', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: load; dir: in; dur: 1; ease: linear; repeat: loop; hold: 1; rest: 0.5; drawn: 1;', LINE ) );
    await startDraw( page );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.01, 'whole from the first frame' );
    await step( page, 0.6 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.01, 'still whole during the Hold' );
    await step( page, 0.6 );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.01, 'cleared after the Hold, resting' );
    await step( page, 0.8 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.06, 'then drawing at 2.0 s' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'SVG Draw Repeat: in view it starts on entering and stands still while away', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: view; dir: in; dur: 1; ease: linear; repeat: loop; hold: 1; rest: 0.5;', LINE, 2000 ) );
    await startDraw( page );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'waiting below the fold' );
    await scrollTo( page, 1500 );
    await step( page, 0.5 );
    const before = ( await drawn( page, '#a' ) )[ 1 ];
    ok( before > 0.2 && before < 0.8, 'drawing after it entered: ' + before );
    await scrollTo( page, 0 );
    await step( page, 0.2 );
    const away = ( await drawn( page, '#a' ) )[ 1 ];
    await step( page, 2 );
    near( ( await drawn( page, '#a' ) )[ 1 ], away, 0.001, 'nothing moves while it cannot be seen' );
    await scrollTo( page, 1500 );
    await step( page, 0.3 );
    const back = ( await drawn( page, '#a' ) )[ 1 ];
    ok( back !== away, 'it goes on when it is seen again: ' + away + ' -> ' + back );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'SVG Draw: in view starts on entering; once plays once, every time plays again', async () => {
    const page = await fresh();
    const one = ( attr ) => DRAW_PAGE( attr, '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/>', 2000 );
    await setup( page, one( 'start: view; dur: 1; ease: linear; once: 1;' ) );
    await startDraw( page );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'waiting below the fold' );
    await step( page, 1.5 );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'time alone does not start it' );
    await scrollTo( page, 1500 );
    await step( page, 0.5 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.1, 'half drawn 0.5 s after entering' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'drawn' );
    await scrollTo( page, 0 );
    await step( page, 0.3 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'once: leaving leaves it drawn' );
    await scrollTo( page, 1500 );
    await step( page, 0.3 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'once: entering again does not replay' );

    // Every time it enters.
    await page.evaluate( () => window.weeline.engine.destroyScoped( $( '#stage' ) ) );
    await page.evaluate( ( h ) => { window.scrollTo( 0, 0 ); window.stage( h ); }, one( 'start: view; dur: 1; ease: linear; once: 0;' ) );
    await frames( page, 2 );
    await startDraw( page );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'every: waiting' );
    await scrollTo( page, 1500 );
    await step( page, 1.5 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'every: drawn' );
    await scrollTo( page, 0 );
    await step( page, 0.3 );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'every: leaving back below rewinds it' );
    await scrollTo( page, 1500 );
    await step( page, 0.5 );
    const [ , end ] = await drawn( page, '#a' );
    ok( end > 0.2 && end < 0.9, `every: draws again on the next entry (at ${ end })` );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'every: drawn again' );
    return page;
} );

test( 'SVG Draw: an element already in view draws as soon as the engine has run', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: view; dur: 1; ease: linear;', '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/>' ) );
    await startDraw( page );
    await step( page, 0.5 );
    const [ , end ] = await drawn( page, '#a' );
    ok( end > 0.2 && end < 0.9, `drawing at 0.5 s (${ end })` );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'drawn' );
    return page;
} );

test( 'SVG Draw: a target selector draws those shapes only, no target draws every shape', async () => {
    const page = await fresh();
    const inner = '<g id="grp"><path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/></g><path id="b" class="pick" d="M0 50 L100 50" fill="none" stroke="#000"/><circle id="c" class="pick" cx="50" cy="80" r="10" fill="none" stroke="#000"/>'
        + '<defs><path id="d" d="M0 0 L9 9" stroke="#000"/></defs><clipPath id="cp"><rect id="r" width="5" height="5" stroke="#000"/></clipPath>';
    await setup( page, DRAW_PAGE( 'start: load; dur: 1; ease: linear; target: .pick;', inner ) );
    await startDraw( page );
    const state = () => page.evaluate( () => [ 'a', 'b', 'c', 'd', 'r' ].map( ( id ) => $( '#' + id ).hasAttribute( 'pathLength' ) ) );
    ok( [ false, true, true, false, false ].join() === ( await state() ).join(), 'only .pick: ' + ( await state() ).join() );

    await page.evaluate( () => { window.weeline.engine.destroyScoped( $( '#stage' ) ); $( '#e' ).setAttribute( 'data-weeline-draw', 'start: load; dur: 1; target: #grp;' ); } );
    await startDraw( page );
    ok( [ true, false, false, false, false ].join() === ( await state() ).join(), 'a group means its shapes: ' + ( await state() ).join() );

    await page.evaluate( () => { window.weeline.engine.destroyScoped( $( '#stage' ) ); $( '#e' ).setAttribute( 'data-weeline-draw', 'start: load; dur: 1;' ); } );
    await startDraw( page );
    ok( [ true, true, true, false, false ].join() === ( await state() ).join(), 'no target: every shape, never definitions or clip paths: ' + ( await state() ).join() );
    return page;
} );

test( 'SVG Draw: a shape with no stroke is skipped and counted', async () => {
    const page = await fresh();
    const inner = '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/><path id="f" d="M0 50 L100 50" fill="#f00"/>'
        + '<path id="n" d="M0 60 L100 60" fill="#f00" stroke="none"/><path id="t" d="M0 70 L100 70" stroke="transparent"/><path id="z" d="M0 80 L100 80" stroke="rgba(0,0,0,0)"/>';
    await setup( page, DRAW_PAGE( 'start: load; dur: 1;', inner ) );
    await startDraw( page );
    ok( await page.evaluate( () => $( '#a' ).hasAttribute( 'pathLength' ) ), 'the stroked shape is drawn' );
    for ( const id of [ 'f', 'n', 't', 'z' ] ) ok( await untouched( page, '#' + id ), `${ id } has no stroke and is left alone` );
    ok( '4' === await page.evaluate( () => $( '#e' ).getAttribute( 'data-weeline-draw-skipped' ) ), 'four skipped, reported on the element' );
    // Only fill-only artwork: nothing to do, still reported.
    await page.evaluate( () => window.weeline.engine.destroyScoped( $( '#stage' ) ) );
    ok( null === await page.evaluate( () => $( '#e' ).getAttribute( 'data-weeline-draw-skipped' ) ), 'the report is removed with the draw' );
    return page;
} );

test( 'SVG Draw: a bad selector, an <img> and an empty element throw nothing and write nothing', async () => {
    const page = await fresh();
    await setup( page, DRAW_PAGE( 'start: load; dur: 1; target: [[[;' )
        + '<div id="img" data-weeline-draw="start: load;"><img alt="" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27/%3E"></div><div id="empty" data-weeline-draw="start: view;"></div>' );
    const errors = [];
    page.on( 'console', ( m ) => 'error' === m.type() && errors.push( m.text() ) );
    await startDraw( page );
    await step( page, 1 );
    for ( const id of [ 'a', 'b', 'c' ] ) ok( await untouched( page, '#' + id ), `${ id } untouched` );
    ok( 0 === await drawScenes( page ), 'no scene for any of them' );
    ok( ! errors.length, 'no console error: ' + errors.join( ' | ' ) );
    // The helper itself, with a selector that is not one.
    await page.evaluate( () => window.loadDraw() );
    ok( 0 === await page.evaluate( () => window.drawModule.selectShapes( $( '#e' ), '[[[' ).length ), 'selectShapes: a bad selector matches nothing' );
    return page;
} );

test( 'SVG Draw: reduced motion creates nothing and writes nothing, the shapes stay drawn', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, DRAW_PAGE( 'start: load; dur: 1; fill: fade;' ) );
    await startDraw( page );
    await page.waitForTimeout( 300 );
    await frames( page, 2 );
    for ( const id of [ 'a', 'b', 'c' ] ) ok( await untouched( page, '#' + id ), `${ id } untouched` );
    ok( 0 === await drawScenes( page ), 'no scene' );
    ok( null === await page.evaluate( () => $( '#e' ).getAttribute( 'data-weeline-draw-skipped' ) ), 'nothing on the element' );
    await page.evaluate( async () => { await window.loadDraw(); } );
    ok( ! page.errors.length, 'no errors' );
    return page;
} );

test( 'SVG Draw: the media gate builds while the query matches and puts everything back when it stops', async () => {
    const page = await fresh( { width: 1200 } );
    await setup( page, DRAW_PAGE( 'start: load; dur: 10; ease: linear; media: (min-width: 1000px);' ) );
    await startDraw( page );
    ok( await page.evaluate( () => $( '#a' ).hasAttribute( 'pathLength' ) ), 'built on a wide viewport' );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.02, 'at its start pose' );
    await page.setViewportSize( { width: 800, height: 800 } );
    await realFrames( page );
    ok( await untouched( page, '#a' ) && await untouched( page, '#c' ), 'a narrow viewport leaves it alone, fully drawn' );
    await page.setViewportSize( { width: 1200, height: 800 } );
    await realFrames( page );
    ok( await page.evaluate( () => $( '#a' ).hasAttribute( 'pathLength' ) ), 'built again when wide again' );

    const narrow = await fresh( { width: 800 } );
    await setup( narrow, DRAW_PAGE( 'start: load; dur: 10; ease: linear; media: (min-width: 1000px);' ) );
    await startDraw( narrow );
    ok( await untouched( narrow, '#a' ), 'never built on a viewport that does not match' );
    await narrow.ctx.close();
    return page;
} );

test( 'SVG Draw: destroy removes every attribute and style it set and gives back the designer\'s', async () => {
    const page = await fresh();
    const inner = '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000" stroke-dasharray="4 2" stroke-linecap="round" style="color:red"/>'
        + '<circle id="c" cx="50" cy="50" r="30" fill="#f00" stroke="#000" fill-opacity="0.8" style="fill-opacity:0.9"/>';
    await setup( page, DRAW_PAGE( 'start: view; dur: 1; fill: fade;', inner ) );
    const snap = () => page.evaluate( () => [ 'a', 'c' ].map( ( id ) => $( '#' + id ).outerHTML.replace( /style="([^"]*)"/, ( m, css ) => `style="${ css.replace( /[\s;]/g, '' ) }"` ) ) );
    const before = await snap();
    const scenes = await drawScenes( page );
    await startDraw( page );
    ok( ( await snap() ).join() !== before.join(), 'written to' );
    ok( scenes + 1 === await drawScenes( page ), 'one scene' );
    await step( page, 0.3 );
    await page.evaluate( () => window.weeline.engine.destroyScoped( $( '#stage' ) ) );
    const after = await snap();
    ok( after.join() === before.join(), `the shapes are as they were found:\n${ before.join( '\n' ) }\n--\n${ after.join( '\n' ) }` );
    ok( scenes === await drawScenes( page ), 'scene count back to what it was' );
    await step( page, 2 );
    ok( ( await snap() ).join() === before.join(), 'and nothing is written afterwards' );
    return page;
} );

test( 'Engine: SVG Draw loads only on a page that uses it, and a second init does not stack', async () => {
    const page = await fresh();
    await setup( page, `<div class="box" id="m" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: 'linear'"></div>` );
    const loaded = drawFetches( page );
    await page.evaluate( () => window.weeline.engine.init() );
    await page.waitForTimeout( 300 );
    ok( 0 === loaded.length, 'not fetched without data-weeline-draw: ' + loaded.join( ', ' ) );
    await page.evaluate( ( h ) => window.stage( h ), DRAW_PAGE( 'start: view; dur: 1;' ) );
    await startDraw( page );
    ok( 1 === loaded.length, 'fetched once it is used: ' + loaded.join( ', ' ) );
    ok( 1 === await drawScenes( page ), 'one scene for the element' );
    await page.evaluate( () => window.weeline.engine.init() );
    await frames( page, 2 );
    ok( 1 === await drawScenes( page ), 'a second init does not stack' );
    ok( await page.evaluate( () => window.weeline.engine.types().includes( 'draw' ) ), 'registered as "draw"' );
    return page;
} );

test( 'Hold: Scroll Effects keep a page opened mid-range hidden until the chunk has posed it, never at rest first (Q-068)', async () => {
    // No spacer: the element is in view at load, 80% through its pass, so its
    // y (up, speed 4: +200 -> -200 px) is -120 there, not the 0 of rest.
    const page = await freshHold( SFX_PAGE( 'y: up 4 0 100', 0 ) );
    const first = await page.evaluate( () => window.atParse );
    ok( first.hold && 'hidden' === first.vis.e, 'held at first paint: ' + JSON.stringify( first.vis ) );
    const heldAtOnce = await page.evaluate( () => {
        window.weeline.engine.init();
        return document.documentElement.classList.contains( 'weeline-motion-hold' );
    } );
    ok( heldAtOnce, 'the hold waits for the scroll-effects chunk' );
    for ( let i = 0; i < 60 && await holding( page ); i++ ) await page.waitForTimeout( 50 );
    ok( ! await holding( page ), 'then it is lifted' );
    near( ( await poseOf( page ) ).y, -120, 2, 'shown first at the pose the scroll gives' );
    return page;
} );

test( 'Hold: Scroll Effects are not held under reduced motion (they are off there)', async () => {
    const page = await freshHold( SFX_PAGE( 'y: up 4 0 100', 0 ), { reduced: true } );
    const first = await page.evaluate( () => window.atParse );
    ok( 'visible' === first.vis.e, 'visible at first paint: ' + JSON.stringify( first.vis ) );
    return page;
} );

test( 'Hold: SVG Draw keeps the strokes off the path until the chunk has posed them, then lifts', async () => {
    const page = await freshHold( DRAW_PAGE( 'start: load; dir: in; dur: 1; ease: linear;', '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/>' ) );
    const dash = () => page.evaluate( () => [ getComputedStyle( $( '#a' ) ).strokeDasharray, getComputedStyle( $( '#a' ) ).strokeDashoffset ] );
    ok( '100000px' === ( await dash() )[ 0 ] || '100000' === ( await dash() )[ 0 ], 'held off the path at first paint: ' + ( await dash() ).join( ' / ' ) );
    // Same task as the init call: the chunk has not arrived, so the hold must still be on.
    const heldAtOnce = await page.evaluate( () => {
        window.weeline.engine.init();
        return document.documentElement.classList.contains( 'weeline-motion-hold' );
    } );
    ok( heldAtOnce, 'the hold waits for the draw chunk' );
    for ( let i = 0; i < 60 && await holding( page ); i++ ) await page.waitForTimeout( 50 );
    ok( ! await holding( page ), 'then it is lifted' );
    const [ array, offset ] = await dash();
    ok( ! /100000/.test( array + offset ), `the real start pose is on the stroke by then: ${ array } / ${ offset }` );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.02, 'nothing drawn yet, no flash of the outline' );
    await step( page, 1.3 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'and it draws' );
    return page;
} );

test( 'Hold: SVG Draw failsafe leaves the shapes drawn when the engine never runs', async () => {
    const page = await freshHold( DRAW_PAGE( 'start: load; dir: in; dur: 1;', '<path id="a" d="M0 10 L100 10" fill="none" stroke="#000"/>' ) );
    await step( page, 1.6 );
    ok( ! await holding( page ), 'the failsafe lifted the hold' );
    const [ array ] = await page.evaluate( () => [ getComputedStyle( $( '#a' ) ).strokeDasharray ] );
    ok( 'none' === array, 'fully drawn (no dash): ' + array );
    return page;
} );

// ── SVG Draw in a Timeline (engine/timeline-draw.js, D-54) ─────────────────
// The Draw of a Timeline child plays on the Timeline's clock: its Draw Delay
// after the child's In start, or after the Timeline's start for a child that
// has only a Draw. Linear eases, so progress = elapsed / duration.

const TL_PATH = ( id, y = 10 ) => `<path id="${ id }" d="M0 ${ y } L100 ${ y }" fill="none" stroke="#000" stroke-width="4"/>`;
const TL_SVG = ( inner ) => `<svg viewBox="0 0 100 100" width="200" height="200">${ inner }</svg>`;
const tlRows = ( page ) => page.evaluate( () => {
    const m = document.getElementById( 't' )._weelineTimelineMap;
    return { content: m.content, round: m.round, rows: m.rows.map( ( r ) => ( { id: r.el.id, in: r.in, draw: r.draw || null, ease: r.drawEase || null, time: r.drawTime || null } ) ) };
} );

test( 'Timeline + SVG Draw: the Draw starts its Draw Delay after the In, on the Timeline\'s clock', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'", 'h' ) }`
        + `<div id="e" data-weeline-motion="from: {opacity: 0}; duration: 0.5; ease: 'linear'; position: 1" data-weeline-draw="start: view; dir: in; dur: 2; delay: 0.5; ease: linear; once: 1;">${ TL_SVG( TL_PATH( 'a' ) ) }</div></div>` );
    await startTimelines( page );
    const map = await tlRows( page );
    ok( 2 === map.rows.length, 'two rows: ' + JSON.stringify( map.rows ) );
    const e = map.rows[ 1 ];
    ok( 'e' === e.id && 1 === e.in[ 0 ] && 1.5 === e.in[ 1 ], 'the In at its Position: ' + JSON.stringify( e.in ) );
    ok( 1.5 === e.draw[ 0 ] && 3.5 === e.draw[ 1 ], 'draw = [ In start + 0.5, + 2 ]: ' + JSON.stringify( e.draw ) );
    ok( 'linear' === e.ease && 1 === e.time.runs && 0 === e.time.fixed, 'drawEase and drawTime on the row: ' + JSON.stringify( [ e.ease, e.time ] ) );
    ok( null === map.rows[ 0 ].draw, 'a child without a Draw has no draw' );
    near( map.content, 3.5, 1e-9, 'the round runs to the end of the Draw' );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'posed at its start before the Timeline reaches it' );
    await step( page, 1.4 );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'still waiting at 1.4 s (its Draw Delay after the In at 1 s)' );
    await step( page, 1.1 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.03, 'half drawn at 2.5 s' );
    await step( page, 1.1 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'drawn at 3.6 s' );
    ok( 0 === await drawScenes( page ), 'no scroll scene of its own: the Timeline decides when it plays' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Timeline + SVG Draw: a Draw-only child starts from the Timeline\'s start and does not push the next child', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'", 'h' ) }`
        + `<div id="e" data-weeline-draw="dir: in-out; dur: 1; delay: 0.25; ease: linear; stagger: 0.5; fill: fade;">${ TL_SVG( TL_PATH( 'a' ) + TL_PATH( 'b', 50 ) ) }</div>`
        + `${ child( "from: {x: 100}; duration: 0.5; ease: 'linear'", 'n' ) }</div>` );
    await startTimelines( page );
    const map = await tlRows( page );
    ok( 'h,e,n' === map.rows.map( ( r ) => r.id ).join(), 'rows in page order: ' + map.rows.map( ( r ) => r.id ).join() );
    const e = map.rows[ 1 ];
    ok( null === e.in, 'the Draw-only row has no In' );
    // in-out, two shapes 0.5 s apart, fill fade: 2 × ( 1 + 0.5 ) + 2 × 0.5 = 4 s, from 0.25 s.
    near( e.draw[ 0 ], 0.25, 1e-9, 'starts its Draw Delay after the Timeline\'s start' );
    near( e.draw[ 1 ], 4.25, 1e-9, 'lasts both passes, the stagger and the fill fades' );
    ok( 2 === e.time.runs && 2 === e.time.fixed, 'drawTime: runs 2, fixed 2: ' + JSON.stringify( e.time ) );
    ok( 1 === map.rows[ 2 ].in[ 0 ], 'the next child follows the In before it, not the Draw: ' + JSON.stringify( map.rows[ 2 ].in ) );
    near( map.content, 4.25, 1e-9, 'the round ends with the Draw' );
    near( await page.evaluate( () => Number( getComputedStyle( $( '#a' ) ).fillOpacity ) ), 0, 0.001, 'fill fade: the fill stands at 0 from the start' );
    await step( page, 0.75 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.03, 'a half drawn at 0.75 s' );
    await sameDrawn( page, '#b', [ 0, 0 ], 0.03, 'b starts 0.5 s after a' );
    await step( page, 2.5 );
    await sameDrawn( page, '#a', [ 0.5, 1 ], 0.03, 'a half rubbed out at 3.25 s' );
    await step( page, 1.1 );
    await sameDrawn( page, '#a', [ 1, 1 ], 0.001, 'a gone at 4.35 s' );
    await sameDrawn( page, '#b', [ 1, 1 ], 0.001, 'b gone at 4.35 s' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Timeline + SVG Draw: a child another extension lays out (Pro\'s Keyframes) still draws, from that row\'s In (Q-080)', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'", 'h' ) }`
        + `<div id="e" data-test-keys data-weeline-draw="dir: in; dur: 1; delay: 0.25; ease: linear;">${ TL_SVG( TL_PATH( 'a' ) ) }</div></div>` );
    await page.evaluate( () => {
        const t = window.motionTimelines;
        // As Pro's Keyframes: order 50, claims the child, pushes its own row.
        t.extendTimelines( {
            order: 50,
            selector: '[data-test-keys]',
            child( ctx, el ) {
                if ( ! el.matches( '[data-test-keys]' ) ) return false;
                ctx.tl.call( () => {}, 1.5 );
                ctx.reach( 1.5 );
                ctx.rows.push( { el, in: [ 0.5, 1.5 ], out: null, loop: null } );
                return true;
            },
        } );
        t.initTimelines( document.getElementById( 'stage' ) );
    } );
    const map = await tlRows( page );
    const e = map.rows.find( ( r ) => 'e' === r.id );
    ok( 2 === map.rows.length && e, 'one row for the claimed child: ' + JSON.stringify( map.rows ) );
    ok( e.draw && 0.75 === e.draw[ 0 ] && 1.75 === e.draw[ 1 ], 'draw = [ its In start + 0.25, + 1 ]: ' + JSON.stringify( e.draw ) );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'posed at its start' );
    await step( page, 1.25 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.03, 'half drawn at 1.25 s' );
    await step( page, 0.7 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'drawn' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
} );

test( 'Timeline + SVG Draw: the standalone runtime leaves a Timeline\'s Draw alone (no double play)', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="delay: 1"><div id="e" data-weeline-draw="start: load; dir: in; dur: 1; delay: 0; ease: linear;">${ TL_SVG( TL_PATH( 'a' ) ) }</div></div>`
        + `<div id="s" data-weeline-draw="start: load; dir: in; dur: 1; delay: 0; ease: linear;">${ TL_SVG( TL_PATH( 'z' ) ) }</div>`
        + `<div id="v" data-weeline-timeline="delay: 0"><div data-weeline-draw="start: view; dur: 1;">${ TL_SVG( TL_PATH( 'w' ) ) }</div></div>` );
    await startDraw( page );
    ok( 0 === await drawScenes( page ), 'no scroll scene for a Draw inside a Timeline' );
    await step( page, 0.5 );
    await sameDrawn( page, '#z', [ 0, 0.5 ], 0.03, 'the standalone Draw plays on its own (half at 0.5 s)' );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.001, 'the Timeline\'s Draw waits for the Timeline\'s Delay' );
    await step( page, 1 );
    await sameDrawn( page, '#a', [ 0, 0.5 ], 0.03, 'and plays once, on the Timeline\'s clock (half at 1.5 s)' );
    await page.evaluate( () => window.weeline.engine.destroyScoped( $( '#stage' ) ) );
    ok( await untouched( page, '#a' ) && await untouched( page, '#z' ), 'destroy puts every shape back' );
    ok( null === await page.evaluate( () => $( '#t' )._weelineTimelineMap || null ), 'and the map is gone' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Timeline + SVG Draw: reduced motion leaves the shapes drawn, unless the Timeline plays as designed', async () => {
    const page = await fresh( { reduced: true } );
    const html = ( reduced ) => `<div id="t" data-weeline-timeline="delay: 0${ reduced }"><div id="e" data-weeline-draw="dir: in; dur: 1; ease: linear;">${ TL_SVG( TL_PATH( 'a' ) ) }</div></div>`;
    await setup( page, html( '' ) );
    await startTimelines( page );
    await step( page, 0.3 );
    ok( await untouched( page, '#a' ), 'At once (the default): nothing written, fully drawn' );
    ok( 0 === ( await tlRows( page ) ).rows.length, 'and no row for it' );
    await page.evaluate( ( h ) => { window.motionTimelines.destroyTimelines( $( '#stage' ) ); window.stage( h ); }, html( "; reduced: 'fade'" ) );
    await startTimelines( page );
    await step( page, 0.3 );
    ok( await untouched( page, '#a' ), 'Fade only: fully drawn' );
    await page.evaluate( ( h ) => { window.motionTimelines.destroyTimelines( $( '#stage' ) ); window.stage( h ); }, html( "; reduced: 'play'" ) );
    await startTimelines( page );
    await step( page, 0.5 );
    const [ , end ] = await drawn( page, '#a' );
    ok( end > 0.3 && end < 0.7, `Play as designed: it draws (at ${ end })` );
    return page;
} );

test( 'Timeline + SVG Draw: the Draw\'s own device gate leaves it drawn where it does not match', async () => {
    const page = await fresh( { width: 800 } );
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0"><div id="e" data-weeline-draw="dir: in; dur: 1; ease: linear; media: (min-width: 1000px);">${ TL_SVG( TL_PATH( 'a' ) ) }</div></div>` );
    await startTimelines( page );
    await step( page, 0.3 );
    ok( await untouched( page, '#a' ), 'narrow: nothing written' );
    return page;
} );

test( 'Timeline + SVG Draw: a Draw-only child\'s Then Loop is the Timeline\'s, from when it is drawn (Q-080)', async () => {
    const page = await fresh();
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0"><div id="e" data-weeline-draw="dir: in; dur: 1; delay: 0.5; ease: linear;" data-weeline-loop="type: 'float'; duration: 2; amount: 10;">${ TL_SVG( TL_PATH( 'a' ) ) }</div></div>` );
    // The whole engine: the standalone loop runtime runs too, and must leave it alone.
    await page.evaluate( () => window.weeline.engine.init() );
    await page.waitForTimeout( 300 );
    await frames( page, 1 );
    const r = await page.evaluate( () => {
        const m = $( '#t' )._weelineTimelineMap;
        return { loop: m.rows[ 0 ].loop, draw: m.rows[ 0 ].draw, endless: m.endless, own: !! $( '#e' )._weelineLoopStop };
    } );
    ok( r.loop && 1.5 === r.loop[ 0 ], 'the loop starts when the drawing is done (0.5 + 1): ' + JSON.stringify( r ) );
    ok( r.endless, 'an endless loop: the Timeline says so' );
    ok( ! r.own, 'the standalone loop runtime leaves it to the Timeline' );
    const y0 = await page.evaluate( () => new DOMMatrixReadOnly( getComputedStyle( $( '#e' ) ).transform ).m42 );
    await step( page, 1.2 );
    near( await page.evaluate( () => new DOMMatrixReadOnly( getComputedStyle( $( '#e' ) ).transform ).m42 ), y0, 0.01, 'still while it is drawn' );
    await step( page, 0.8 );
    ok( Math.abs( await page.evaluate( () => new DOMMatrixReadOnly( getComputedStyle( $( '#e' ) ).transform ).m42 ) - y0 ) > 0.5, 'then it floats' );
    return page;
} );

test( 'Timeline: a child turned off on this device stays at rest, and plays once its gate matches (Q-080)', async () => {
    const page = await fresh( { width: 800 } );
    await setup( page, `<div id="t" data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'; media: (min-width: 1000px);", 'g' ) }${ child( "from: {x: 50}; duration: 1; ease: 'linear'", 'h' ) }`
        + `<div id="e" data-weeline-draw="dir: in; dur: 1; ease: linear; media: (min-width: 1000px);">${ TL_SVG( TL_PATH( 'a' ) ) }</div></div>` );
    await startTimelines( page );
    const ids = () => page.evaluate( () => $( '#t' )._weelineTimelineMap.rows.map( ( r ) => r.el.id ).join() );
    eq( await ids(), 'h', 'narrow: only the ungated child is laid out' );
    near( await page.evaluate( () => tx( '#g' ) ), 0, 0.01, 'the gated child at rest' );
    ok( await untouched( page, '#a' ), 'the gated Draw untouched' );
    await page.setViewportSize( { width: 1200, height: 800 } );
    await realFrames( page );
    eq( await ids(), 'g,h,e', 'wide: laid out again, every child' );
    // Laid out and already playing from its start pose (x 100 → 0) during the real frames waited.
    const x = await page.evaluate( () => tx( '#g' ) );
    ok( x > 50 && x <= 100, 'the child plays from its start pose: x ' + x );
    await page.setViewportSize( { width: 800, height: 800 } );
    await realFrames( page );
    eq( await ids(), 'h', 'narrow again: back to the ungated child' );
    near( await page.evaluate( () => tx( '#g' ) ), 0, 0.01, 'and the gated one at rest' );
    return page;
} );

test( 'Hold: under reduced motion a Draw in a Timeline set to Play as designed is held; elsewhere it is drawn (Q-080)', async () => {
    const shape = '<svg viewBox="0 0 100 20" width="200" height="40"><path id="ID" d="M0 10 L100 10" fill="none" stroke="#000" stroke-width="4"/></svg>';
    const draw = ( id ) => `<div data-weeline-draw="start: view; dir: in; dur: 1; delay: 0; ease: linear; stagger: 0; fill: none; once: 1;">${ shape.replace( 'ID', id ) }</div>`;
    const page = await freshHold( `<div data-weeline-timeline="delay: 0; reduced: 'play'">${ draw( 'p' ) }</div><div data-weeline-timeline="delay: 0; reduced: 'fade'">${ draw( 'f' ) }</div>${ draw( 's' ) }`, { reduced: true } );
    const dash = ( id ) => page.evaluate( ( i ) => getComputedStyle( document.getElementById( i ) ).strokeDasharray, id );
    ok( ( await dash( 'p' ) ).startsWith( '100000' ), 'Play as designed: held at first paint: ' + await dash( 'p' ) );
    eq( [ await dash( 'f' ), await dash( 's' ) ], [ 'none', 'none' ], 'Fade only and a standalone Draw: drawn from the first paint' );
    return page;
} );

test( 'Hold: a Draw turned off on mobile is held only where it plays — on a phone it is drawn from the first paint (Q-073)', async () => {
    const shape = '<svg viewBox="0 0 100 20" width="200" height="40"><path id="ID" d="M0 10 L100 10" fill="none" stroke="#000" stroke-width="4"/></svg>';
    const value = 'start: view; dir: in; dur: 1; delay: 0; ease: linear; stagger: 0; fill: none; once: 1;';
    const body = `<div data-weeline-draw="${ value } media: '(min-width: 768px)';">${ shape.replace( 'ID', 'g' ) }</div><div data-weeline-draw="${ value }">${ shape.replace( 'ID', 'a' ) }</div>`;
    const dashes = ( page ) => page.evaluate( () => [ 'g', 'a' ].map( ( i ) => getComputedStyle( document.getElementById( i ) ).strokeDasharray.startsWith( '100000' ) ) );
    const phone = await freshHold( body, { width: 390 } );
    eq( await dashes( phone ), [ false, true ], 'phone: the gated Draw is drawn, the other held' );
    await phone.context().close();
    const desk = await freshHold( body, { width: 1200 } );
    eq( await dashes( desk ), [ true, true ], 'desktop: both held' );
    return desk;
} );

test( 'Hold: a Draw inside a Timeline is posed before the hold lifts (no flash)', async () => {
    const page = await freshHold( `<div id="t" data-weeline-timeline="delay: 0"><div data-weeline-draw="start: view; dir: in; dur: 1; delay: 0; ease: linear; stagger: 0; fill: fade; once: 1;">`
        + '<svg viewBox="0 0 100 20" width="200" height="40"><path id="a" d="M0 10 L100 10" fill="#f00" stroke="#000" stroke-width="4"/></svg></div></div>' );
    const look = () => page.evaluate( () => { const cs = getComputedStyle( $( '#a' ) ); return { dash: cs.strokeDasharray, fill: Number( cs.fillOpacity ) }; } );
    const first = await look();
    ok( first.dash.startsWith( '100000' ) && 0 === first.fill, 'held at first paint: ' + JSON.stringify( first ) );
    await page.evaluate( () => window.weeline.engine.init() );
    for ( let i = 0; i < 60 && await holding( page ); i++ ) await page.waitForTimeout( 50 );
    ok( ! await holding( page ), 'the hold is lifted' );
    const after = await look();
    ok( ! after.dash.startsWith( '100000' ) && 0 === after.fill, 'the Timeline\'s start pose is on the shape by then: ' + JSON.stringify( after ) );
    await sameDrawn( page, '#a', [ 0, 0 ], 0.02, 'nothing drawn, no flash of the outline' );
    await step( page, 1.6 );
    await sameDrawn( page, '#a', [ 0, 1 ], 0.001, 'then the Timeline draws it' );
    near( ( await look() ).fill, 1, 0.001, 'and fades the fill in' );
    return page;
} );

// ── Site: the first-paint hold, smooth scrolling, smooth anchor links ───────
// New with the port: the source had no tests for these. The hold's rules and
// script come from Site\SiteMotion itself (tests/kit/hold.php), not a copy.

/** The hold as PHP prints it, with one selector added through the filter. */
function holdMarkup( extra = [] ) {
    return JSON.parse( execFileSync( 'php', [ path.join( HERE, 'hold.php' ), JSON.stringify( [ '[data-test-held]', 'bad{}', ...extra ] ) ], { encoding: 'utf8' } ) );
}

/**
 * A page whose <head> carries the hold, like a WordPress page's. An inline
 * script after the content records what the first paint gets, before any
 * module script (and so before the engine) has run.
 */
async function freshHold( body, { touch = false, width = 1200, reduced = false, extra = [] } = {} ) {
    const hold = holdMarkup( extra );
    const ctx = await browser.newContext( {
        ...( touch ? { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true } : { viewport: { width, height: 800 } } ),
        reducedMotion: reduced ? 'reduce' : 'no-preference',
    } );
    const page = await ctx.newPage();
    const errors = [];
    page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
    await pauseClock( page );
    await page.route( URL + 'hold.html', ( route ) => route.fulfill( {
        contentType: 'text/html',
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${ hold.css }</style><script>${ hold.script }</script>`
            + '<style>body{margin:0}.box{width:100px;height:100px;background:#5b4bea}</style><script type="module" src="./harness.js"></script></head>'
            + `<body><div id="stage">${ body }</div><script>window.atParse = {`
            + 'hold: document.documentElement.classList.contains( "weeline-motion-hold" ),'
            + 'vis: Object.fromEntries( [ ...document.querySelectorAll( "#stage [id]" ) ].map( ( el ) => [ el.id, getComputedStyle( el ).visibility ] ) ),'
            + 'opacity: Object.fromEntries( [ ...document.querySelectorAll( "#stage [id]" ) ].map( ( el ) => [ el.id, getComputedStyle( el ).opacity ] ) ),'
            + 'kit: !! window.kitReady, hover: matchMedia( "(hover: hover)" ).matches };</script></body></html>',
    } ) );
    await page.goto( URL + 'hold.html' );
    await page.waitForFunction( () => true === window.kitReady );
    await page.evaluate( HELPERS );
    page.errors = errors;
    page.ctx = ctx;
    return page;
}

const visibility = ( page, sel ) => page.evaluate( ( s ) => getComputedStyle( document.querySelector( s ) ).visibility, sel );
const opacity = ( page, sel ) => page.evaluate( ( s ) => Number( getComputedStyle( document.querySelector( s ) ).opacity ), sel );
const holding = ( page ) => page.evaluate( () => document.documentElement.classList.contains( 'weeline-motion-hold' ) );

test( 'Hold: an entrance is hidden from the first paint, shown in its start pose once the engine runs', async () => {
    const page = await freshHold( `<div class="box" id="r" data-weeline-motion="from: {opacity: 0}; duration: 0.5; ease: 'linear'"></div>`
        + '<div class="box" id="sp" data-weeline-split="type: words"></div><div class="box" id="x" data-test-held></div><div class="box" id="p"></div>' );
    const first = await page.evaluate( () => window.atParse );
    ok( first.hold && ! first.kit, 'the hold is on before any module script runs' );
    ok( 'hidden' === first.vis.r && 'hidden' === first.vis.sp, `entrances hidden at first paint (${ first.vis.r }, ${ first.vis.sp })` );
    ok( 'hidden' === first.vis.x, 'a selector added through weeline_hold_selectors is held too' );
    ok( 'visible' === first.vis.p, 'an element without motion is never held' );
    ok( await holding( page ) && 'hidden' === await visibility( page, '#r' ), 'still held until the engine has run' );
    await page.evaluate( () => window.weeline.engine.init() );
    ok( ! await holding( page ), 'the engine lifts the hold after its first pass' );
    ok( 'visible' === await visibility( page, '#r' ), 'the entrance is visible again' );
    near( await opacity( page, '#r' ), 0, 0.05, 'standing in its start pose, not its final one (no flash)' );
    await realFrames( page );
    await step( page, 1 );
    near( await opacity( page, '#r' ), 1, 0.01, 'and then it comes in' );
    return page;
} );

test( 'Hold failsafe: lifted 1.5 s after the page is parsed when the engine never runs', async () => {
    const page = await freshHold( `<div class="box" id="r" data-weeline-motion="from: {opacity: 0}; duration: 0.5; ease: 'linear'"></div>` );
    ok( await holding( page ), 'held at first' );
    await step( page, 1.4 );
    ok( await holding( page ), 'still held at 1.4 s' );
    await step( page, 0.2 );
    ok( ! await holding( page ), 'lifted by 1.6 s' );
    ok( 'visible' === await visibility( page, '#r' ) && 1 === await opacity( page, '#r' ), 'the element simply shows, without motion' );
    return page;
} );

test( 'Hold scope: an extension\'s comma list stays under the hold; a broken one is left out, the rest still held', async () => {
    const page = await freshHold( '<div class="box t-one" id="a"></div><div class="box t-two" id="b"></div><div class="box" id="c" data-weeline-motion="from: {opacity: 0}; duration: 0.5"></div>',
        { extra: [ '.t-one, .t-two', '.t-bad)', ':nope(' ] } );
    const at = await page.evaluate( () => window.atParse.vis );
    ok( 'hidden' === at.a && 'hidden' === at.b, 'both parts of the list held at first paint: ' + JSON.stringify( at ) );
    ok( 'hidden' === at.c, 'an invalid extension selector does not drop the rule: the entrance is still held' );
    await page.evaluate( () => window.weeline.engine.init() );
    ok( ! await holding( page ), 'the engine lifts the hold' );
    ok( 'visible' === await visibility( page, '#a' ) && 'visible' === await visibility( page, '#b' ), 'both parts of the list show once it is lifted (the second was hidden for good before)' );
    return page;
} );

test( 'Hold script run late: not added once the engine has started or the page has loaded; run after parsing, its failsafe starts at once', async () => {
    const page = await freshHold( '<div class="box" id="r" data-weeline-motion="from: {opacity: 0}; duration: 0.5"></div>' );
    const script = holdMarkup().script;
    await page.evaluate( () => window.weeline.engine.init() );
    ok( ! await holding( page ) && await page.evaluate( () => document.documentElement.hasAttribute( 'data-weeline-started' ) ), 'the engine lifts the hold and marks <html> started' );
    await page.evaluate( ( js ) => new Function( js )(), script );
    ok( ! await holding( page ), 'after the engine started: a late hold script adds nothing' );
    await page.evaluate( ( js ) => {
        document.documentElement.removeAttribute( 'data-weeline-started' );
        new Function( js )();
    }, script );
    ok( 'complete' === await page.evaluate( () => document.readyState ) && ! await holding( page ), 'page fully loaded: a late hold script adds nothing' );
    // Parsed but not yet loaded, the engine not started: held, and the failsafe
    // is armed now (DOMContentLoaded has passed and will not fire again).
    await page.evaluate( ( js ) => {
        Object.defineProperty( document, 'readyState', { configurable: true, get: () => 'interactive' } );
        new Function( js )();
        delete document.readyState;
    }, script );
    ok( await holding( page ), 'parsed, engine not started: held' );
    await step( page, 1.6 );
    ok( ! await holding( page ), 'and the failsafe lifts it 1.5 s later' );
    return page;
} );

test( 'Draw hold (real PHP rules): strokes and a fade fill held only where the draw starts by drawing in', async () => {
    const shape = ( id ) => `<path id="${ id }" d="M0 10 L100 10" fill="#f00" stroke="#000" stroke-width="4"/>`;
    const el = ( id, attr ) => `<div data-weeline-draw="${ attr }"><svg viewBox="0 0 100 20" width="200" height="40">${ shape( id ) }</svg></div>`;
    const page = await freshHold(
        el( 'in', 'start: load; dir: in; dur: 1; delay: 0; ease: linear; stagger: 0; fill: none; once: 1;' )
        + el( 'inout', 'start: load; dir: in-out; dur: 1; delay: 0; ease: linear; stagger: 0; fill: none; once: 1;' )
        + el( 'out', 'start: load; dir: out; dur: 1; delay: 0; ease: linear; stagger: 0; fill: fade; once: 1;' )
        + el( 'fade', 'start: load; dir: in; dur: 1; delay: 0; ease: linear; stagger: 0; fill: fade; once: 1;' )
        + el( 'fadeio', 'start: view; dir: in-out; dur: 1; delay: 0; ease: linear; stagger: 0; fill: fade; once: 1; target: path;' ),
    );
    const read = () => page.evaluate( () => Object.fromEntries( [ 'in', 'inout', 'out', 'fade', 'fadeio' ].map( ( id ) => {
        const cs = getComputedStyle( document.getElementById( id ) );
        return [ id, { dash: cs.strokeDasharray, fill: cs.fillOpacity } ];
    } ) ) );
    const held = await read();
    ok( '100000px' === held.in.dash || '100000' === held.in.dash, `dir in: stroke held (${ held.in.dash })` );
    ok( held.inout.dash.startsWith( '100000' ), `dir in-out: stroke held (${ held.inout.dash })` );
    ok( ! held.out.dash.startsWith( '100000' ), `dir out: the stroke is never hidden by the hold (${ held.out.dash })` );
    ok( '1' === held.in.fill && '1' === held.inout.fill, 'fill none: the fill is not held' );
    ok( '0' === held.fade.fill && '0' === held.fadeio.fill, `fill fade (in, in-out): fill-opacity 0 under the hold (${ held.fade.fill }, ${ held.fadeio.fill })` );
    ok( '1' === held.out.fill, 'dir out with fill fade: the fill stays (it starts drawn)' );
    await step( page, 1.6 );
    ok( ! await holding( page ), 'the failsafe lifts the hold' );
    const after = await read();
    ok( Object.values( after ).every( ( v ) => 'none' === v.dash && '1' === v.fill ), `without the engine everything ends drawn and filled (${ JSON.stringify( after ) })` );
    return page;
} );

test( 'Draw hold (real PHP rules): a held fade fill still fades in to its real level once the engine runs', async () => {
    const page = await freshHold( '<div data-weeline-draw="start: load; dir: in; dur: 1; delay: 0; ease: linear; stagger: 0; fill: fade; once: 1;">'
        + '<svg viewBox="0 0 100 20" width="200" height="40"><path id="f" d="M0 10 L100 10" fill="#f00" fill-opacity="0.6" stroke="#000" stroke-width="4"/></svg></div>' );
    const fill = () => page.evaluate( () => Number( getComputedStyle( document.getElementById( 'f' ) ).fillOpacity ) );
    ok( 0 === await fill(), 'held transparent at first paint' );
    await page.evaluate( () => window.weeline.engine.init() );
    for ( let i = 0; i < 60 && await holding( page ); i++ ) await page.waitForTimeout( 50 );
    ok( ! await holding( page ), 'the hold is lifted' );
    ok( 0 === await fill(), 'the fill still stands transparent in the start pose (no flash)' );
    await step( page, 3 );
    near( await fill(), 0.6, 0.001, 'and fades to the fill the artwork rests at, not to the hold\'s 0' );
    return page;
} );

test( 'Hidden Until Triggered: hidden from the first paint by the rules printed in <head>', async () => {
    const body = '<div class="box weeline-reveal-hidden" id="h"></div><div class="box weeline-reveal-hidden weeline-reveal-touch" id="t"></div><div class="box" id="p"></div>';
    const desk = await freshHold( body );
    let first = await desk.evaluate( () => window.atParse );
    ok( first.hover, 'the desktop page can hover' );
    ok( '0' === first.opacity.h && '0' === first.opacity.t, `invisible at first paint where it can be hovered (${ first.opacity.h }, ${ first.opacity.t })` );
    ok( '1' === first.opacity.p, 'other elements untouched' );
    if ( desk.errors.length ) throw new Error( 'page errors: ' + desk.errors.join( ' | ' ) );
    await desk.ctx.close();
    const phone = await freshHold( body, { touch: true } );
    first = await phone.evaluate( () => window.atParse );
    ok( ! first.hover, 'the phone cannot hover' );
    ok( '1' === first.opacity.h, 'on a phone it shows (nothing would ever reveal it)' );
    ok( '0' === first.opacity.t, 'unless Hidden on Touch Screens is on' );
    return phone;
} );

// "Turn off on mobile" beside "Hidden Until Triggered": the interaction exists only
// where its media query matches, so CSS hides the element only while the page is
// held and while the interaction is live (engine/interactions.js: weeline-reveal-live).
const GATED = '<div class="box weeline-reveal-hidden weeline-reveal-gated" id="g" data-weeline-trigger="hover" data-weeline-trigger-anim="to: {opacity: 1}; from: {opacity: 0}; duration: 0.3; ease: \'linear\'; media: \'(min-width: 1025px)\';"></div>';
const live = ( page ) => page.evaluate( () => document.getElementById( 'g' ).classList.contains( 'weeline-reveal-live' ) );

test( 'Hidden Until Triggered + Turn off on mobile: hidden from the first paint and once live where the query matches; shown where it does not', async () => {
    const wide = await freshHold( GATED );
    let first = await wide.evaluate( () => window.atParse );
    ok( '0' === first.opacity.g, 'wide: held, so not seen before the engine runs' );
    await wide.evaluate( () => window.weeline.engine.init() );
    ok( ! await holding( wide ), 'the hold is lifted' );
    ok( await live( wide ), 'the interaction marked it live in the same pass' );
    ok( 0 === await opacity( wide, '#g' ), 'and it is still invisible after the hold goes (no frame of it)' );
    // The window narrows below the query: the interaction is taken down, the element is shown.
    await wide.setViewportSize( { width: 700, height: 800 } );
    await realFrames( wide );
    ok( ! await live( wide ) && 1 === await opacity( wide, '#g' ), 'narrow window: no longer live, visible' );
    await wide.setViewportSize( { width: 1200, height: 800 } );
    await realFrames( wide );
    ok( await live( wide ) && 0 === await opacity( wide, '#g' ), 'wide again: live and hidden again' );
    await wide.ctx.close();

    const narrow = await freshHold( GATED, { width: 700 } );
    first = await narrow.evaluate( () => window.atParse );
    ok( '0' === first.opacity.g, 'narrow: held until the engine has run, as everything else is' );
    await narrow.evaluate( () => window.weeline.engine.init() );
    ok( ! await holding( narrow ) && ! await live( narrow ), 'the hold is lifted and the interaction never started' );
    ok( 1 === await opacity( narrow, '#g' ), 'nothing hides it: it shows, as nothing would ever reveal it' );
    return narrow;
} );

test( 'Hidden Until Triggered + Turn off on mobile: the failsafe shows it when the engine never runs', async () => {
    const page = await freshHold( GATED );
    ok( '0' === ( await page.evaluate( () => window.atParse ) ).opacity.g, 'held at first' );
    // What the hold script's 1.5 s timer does.
    await page.evaluate( () => document.documentElement.classList.remove( 'weeline-motion-hold' ) );
    ok( 1 === await opacity( page, '#g' ), 'hold off and the engine never ran: visible' );
    return page;
} );

// "Hidden Until Triggered" without "Turn off on mobile": hidden while the page is held and once the
// engine has started (html[data-weeline-started], set with the hold coming off), never hidden for good.
const PLAIN_HIDDEN = '<div class="box weeline-reveal-hidden" id="u" data-weeline-trigger="hover" data-weeline-trigger-anim="to: {opacity: 1}; from: {opacity: 0}; duration: 0.3; ease: \'linear\';"></div>'
    + '<div class="box weeline-reveal-hidden weeline-reveal-touch" id="ut" data-weeline-trigger="hover" data-weeline-trigger-anim="to: {opacity: 1}; from: {opacity: 0}; duration: 0.3; ease: \'linear\';"></div>';
const started = ( page ) => page.evaluate( () => document.documentElement.hasAttribute( 'data-weeline-started' ) );

test( 'Hidden Until Triggered: the failsafe shows it when the engine never runs', async () => {
    const page = await freshHold( PLAIN_HIDDEN );
    ok( '0' === ( await page.evaluate( () => window.atParse ) ).opacity.u, 'held at first: not seen before the engine runs' );
    await step( page, 1.4 );
    ok( await holding( page ) && 0 === await opacity( page, '#u' ), 'still hidden at 1.4 s' );
    await step( page, 0.2 );
    ok( ! await holding( page ) && ! await started( page ), 'at 1.6 s the failsafe has lifted the hold and the engine never ran' );
    ok( 1 === await opacity( page, '#u' ) && 1 === await opacity( page, '#ut' ), 'so it shows, touch or not: nothing would ever reveal it' );
    return page;
} );

test( 'Hidden Until Triggered: engine runs, it stays hidden with no frame between, and the hover shows it', async () => {
    const page = await freshHold( PLAIN_HIDDEN );
    // The hold coming off and data-weeline-started going on must reach the page in one batch (one task, so no
    // frame between): the opacity read when that batch arrives is what the next frame would paint.
    const batch = await page.evaluate( async () => {
        const seen = [];
        const observer = new MutationObserver( ( records ) => seen.push( { names: records.map( ( r ) => r.attributeName ), opacity: getComputedStyle( document.getElementById( 'u' ) ).opacity } ) );
        observer.observe( document.documentElement, { attributes: true } );
        window.weeline.engine.init();
        await new Promise( ( resolve ) => queueMicrotask( resolve ) );
        await new Promise( ( resolve ) => queueMicrotask( resolve ) );
        observer.disconnect();
        return seen;
    } );
    ok( 1 === batch.length && batch[ 0 ].names.includes( 'class' ) && batch[ 0 ].names.includes( 'data-weeline-started' ), 'the hold comes off and data-weeline-started goes on in one step: ' + JSON.stringify( batch ) );
    ok( '0' === batch[ 0 ].opacity, 'and the element is still invisible at that moment' );
    ok( ! await holding( page ) && await started( page ), 'the hold is lifted, the engine has started' );
    ok( 0 === await opacity( page, '#u' ), 'hidden after the hold goes (no frame of it)' );
    await page.evaluate( () => document.getElementById( 'u' ).dispatchEvent( new MouseEvent( 'mouseenter' ) ) );
    await realFrames( page );
    await step( page, 0.5 );
    near( await opacity( page, '#u' ), 1, 0.01, 'the hover shows it' );
    return page;
} );

test( 'Hidden Until Triggered: on a phone it shows unless Hidden on Touch Screens is on, before and after the engine starts', async () => {
    // Bare elements: the engine poses nothing here, so what is measured is the page's rules alone.
    const page = await freshHold( '<div class="box weeline-reveal-hidden" id="u"></div><div class="box weeline-reveal-hidden weeline-reveal-touch" id="ut"></div>', { touch: true } );
    ok( 1 === await opacity( page, '#u' ) && 0 === await opacity( page, '#ut' ), 'held: only the touch one is hidden' );
    await page.evaluate( () => window.weeline.engine.init() );
    ok( await started( page ) && 1 === await opacity( page, '#u' ) && 0 === await opacity( page, '#ut' ), 'engine started: the same' );
    return page;
} );

test( 'Hold under reduced motion: an entrance is not held, a Timeline set to Fade only or Play as designed holds its children', async () => {
    const body = '<div class="box" id="e" data-weeline-motion="from: {opacity: 0}; duration: 0.5;"></div>'
        + '<div class="box" id="s" data-weeline-split="type: words"></div>'
        + '<div id="f" data-weeline-timeline="delay: 0; reduced: \'fade\'"><div class="box" id="fc" data-weeline-motion="from: {opacity: 0}; duration: 0.5;"></div></div>'
        + '<div id="p" data-weeline-timeline="delay: 0; reduced: \'play\'"><div class="box" id="pc" data-weeline-split="type: words"></div></div>'
        + '<div id="o" data-weeline-timeline="delay: 0"><div class="box" id="oc" data-weeline-motion="from: {opacity: 0}; duration: 0.5;"></div></div>';
    const reduced = await freshHold( body, { reduced: true } );
    let first = await reduced.evaluate( () => window.atParse );
    ok( 'visible' === first.vis.e && 'visible' === first.vis.s, `reduced: entrances show from the first paint (${ first.vis.e }, ${ first.vis.s })` );
    ok( 'visible' === first.vis.oc, 'a Timeline that finishes at once does not hold its children' );
    ok( 'hidden' === first.vis.fc && 'hidden' === first.vis.pc, `Fade only / Play as designed: their children wait (${ first.vis.fc }, ${ first.vis.pc })` );
    await reduced.ctx.close();
    const normal = await freshHold( body );
    first = await normal.evaluate( () => window.atParse );
    ok( [ 'e', 's', 'fc', 'pc', 'oc' ].every( ( id ) => 'hidden' === first.vis[ id ] ), 'no preference: every entrance is held' );
    return normal;
} );

/** Requests for Lenis, watched from here. */
function lenisRequests( page ) {
    if ( ! page.lenisRequests ) {
        page.lenisRequests = [];
        page.on( 'request', ( r ) => {
            if ( /lenis/.test( r.url() ) ) page.lenisRequests.push( r.url() );
        } );
    }
    return page.lenisRequests;
}

test( 'Smooth scroll: off fetches nothing; on runs Lenis on the kit clock as window.weeline.lenis', async () => {
    const page = await fresh();
    const requests = lenisRequests( page );
    await setup( page, '<div class="tall"></div>' );
    await page.evaluate( () => window.motionSite.initSmoothScroll( { smoothScroll: false } ) );
    await page.waitForTimeout( 100 );
    ok( ! await page.evaluate( () => !! window.weeline.lenis ) && 0 === requests.length, 'off: no Lenis, nothing fetched' );
    const r = await page.evaluate( async () => {
        let announced = null;
        document.addEventListener( 'weeline:lenis', ( e ) => ( announced = e.detail ), { once: true } );
        await window.motionSite.initSmoothScroll( { smoothScroll: true, smoothScrollLerp: '0.04' } );
        const lenis = window.weeline.lenis;
        return {
            on: !! lenis, lerp: lenis?.options.lerp, announced: announced === lenis,
            cls: document.documentElement.classList.contains( 'lenis' ), behavior: document.documentElement.style.scrollBehavior,
        };
    } );
    ok( r.on && requests.length > 0, 'on: Lenis is fetched and running' );
    near( r.lerp, 0.04, 1e-9, 'Scroll Smoothness reaches Lenis' );
    ok( r.announced, 'announced with weeline:lenis' );
    ok( r.cls && 'auto' === r.behavior, 'html.lenis, native smooth scrolling off' );
    await page.evaluate( () => window.weeline.lenis.scrollTo( 600 ) );
    await step( page, 0.1 );
    const early = await page.evaluate( () => window.scrollY );
    await step( page, 3 );
    ok( early > 0 && early < 590, `glides (at 0.1 s: ${ early })` );
    near( await page.evaluate( () => window.scrollY ), 600, 1, 'arrives, stepped by the kit clock' );
    return page;
} );

test( 'Smooth scroll: visitors who prefer less motion keep the native scroll', async () => {
    const page = await fresh( { reduced: true } );
    const requests = lenisRequests( page );
    await page.evaluate( () => window.motionSite.initSmoothScroll( { smoothScroll: true } ) );
    await page.waitForTimeout( 100 );
    ok( ! await page.evaluate( () => !! window.weeline.lenis ) && 0 === requests.length, 'no Lenis, nothing fetched' );
    return page;
} );

const ANCHOR_PAGE = '<a id="go" href="#target">go</a> <a id="tab" role="tab" href="#target">tab</a> <a id="empty" href="#">top</a>'
    + '<div class="tall"></div><div class="box" id="target"></div><div class="tall"></div>';

test( 'Smooth anchors: glide to the target, the set offset above it, and the hash in the address', async () => {
    const page = await fresh();
    await setup( page, ANCHOR_PAGE );
    await page.evaluate( () => window.motionSite.initAnchors( { enabled: true, offset: 50 } ) );
    const prevented = await page.evaluate( () => [ '#tab', '#empty' ].map( ( s ) => ! $( s ).dispatchEvent( new MouseEvent( 'click', { bubbles: true, cancelable: true } ) ) ) );
    ok( ! prevented[ 0 ] && ! prevented[ 1 ], 'a tab\'s link and a bare "#" are left to the browser' );
    await page.evaluate( () => window.scrollTo( 0, 0 ) );
    const dest = await page.evaluate( () => docTop( '#target' ) - 50 );
    await page.click( '#go' );
    await step( page, 0.5 );
    const mid = await page.evaluate( () => window.scrollY );
    ok( mid > 50 && mid < dest - 50, `glides (at 0.5 s: ${ mid } of ${ dest })` );
    await step( page, 0.7 );
    near( await page.evaluate( () => window.scrollY ), dest, 1, 'stops 50 px above the target' );
    ok( '#target' === await page.evaluate( () => location.hash ), 'the hash is in the address' );
    return page;
} );

test( 'Smooth anchors: leave alone what the browser should do (new tab, other window, download, another page)', async () => {
    const page = await fresh();
    await setup( page, ANCHOR_PAGE
        + '<a id="blank" href="#target" target="_blank">b</a> <a id="named" href="#target" target="other">n</a> <a id="self" href="#target" target="_self">s</a>'
        + '<a id="dl" href="#target" download>d</a> <a id="same" href="#target">q</a>'
        + '<svg width="10" height="10"><a id="svg" href="#target"><rect width="10" height="10"/></a></svg>' );
    await page.evaluate( () => {
        history.replaceState( null, '', '?a=1' );
        const here = location.pathname;
        const add  = ( id, href ) => { const a = document.createElement( 'a' ); a.id = id; a.href = href; a.textContent = id; document.body.append( a ); };
        add( 'sameq', here + '?a=1#target' );
        add( 'otherq', here + '?b=2#target' );
        add( 'noq', here + '#target' );
        add( 'otherpath', here + 'elsewhere/?a=1#target' );
        add( 'otherorigin', 'https://example.test' + here + '?a=1#target' );
        window.motionSite.initAnchors( { enabled: true, offset: 50 } );
        // A click nothing stops navigates: record what the anchors left open, then stop the page leaving.
        window.__left = [];
        window.addEventListener( 'click', ( e ) => { window.__left.push( ! e.defaultPrevented ); e.preventDefault(); } );
    } );
    const click = ( sel, init = {} ) => page.evaluate( ( [ s, i ] ) => {
        window.__left.length = 0;
        document.querySelector( s ).dispatchEvent( new MouseEvent( 'click', { bubbles: true, cancelable: true, button: 0, ...i } ) );
        return window.__left[ 0 ];
    }, [ sel, init ] );
    // true = the browser keeps the click; false = the anchors took it.
    const kept = {
        'ctrl': await click( '#go', { ctrlKey: true } ), 'cmd': await click( '#go', { metaKey: true } ),
        'shift': await click( '#go', { shiftKey: true } ), 'alt': await click( '#go', { altKey: true } ),
        'middle': await click( '#go', { button: 1 } ),
        'blank': await click( '#blank' ), 'named': await click( '#named' ), 'download': await click( '#dl' ),
        'otherQuery': await click( '#otherq' ), 'noQuery': await click( '#noq' ), 'otherPath': await click( '#otherpath' ), 'otherOrigin': await click( '#otherorigin' ),
    };
    ok( Object.values( kept ).every( Boolean ), 'modifier and middle clicks, another window, a download and another page all go to the browser: ' + JSON.stringify( kept ) );
    const taken = { 'plain': await click( '#go' ), 'self': await click( '#self' ), 'sameQuery': await click( '#sameq' ), 'svg': await click( '#svg' ) };
    ok( Object.values( taken ).every( ( left ) => false === left ), 'a plain link, target=_self, the same page with its query string and an SVG link glide: ' + JSON.stringify( taken ) );
    return page;
} );

test( 'Smooth anchors: without an offset, stop below a fixed header, or the bar Sticky pinned in it', async () => {
    const page = await fresh();
    await setup( page, '<header id="hd" style="position:fixed;top:0;left:0;right:0;height:60px;background:#eee;z-index:5"></header>'
        + '<div style="height:120px"></div>' + ANCHOR_PAGE );
    await page.evaluate( () => window.motionSite.initAnchors( { enabled: true, offset: null } ) );
    let dest = await page.evaluate( () => docTop( '#target' ) - 60 );
    await page.click( '#go' );
    await step( page, 1.2 );
    near( await page.evaluate( () => window.scrollY ), dest, 1, 'stops below the 60 px header' );
    await page.evaluate( () => {
        $( '#hd' ).style.position = 'static';
        $( '#hd' ).innerHTML = '<div style="height:20px"></div><div data-weeline-sticky style="position:fixed;top:0;left:0;right:0;height:70px"></div>';
        window.scrollTo( 0, 0 );
    } );
    dest = await page.evaluate( () => docTop( '#target' ) - 70 );
    await page.click( '#go' );
    await step( page, 1.2 );
    near( await page.evaluate( () => window.scrollY ), dest, 1, 'stops below the 70 px bar pinned inside the header' );
    return page;
} );

test( 'Smooth anchors: visitors who prefer less motion jump straight there, offset kept', async () => {
    const page = await fresh( { reduced: true } );
    await setup( page, ANCHOR_PAGE );
    await page.evaluate( () => window.motionSite.initAnchors( { enabled: true, offset: 50 } ) );
    const dest = await page.evaluate( () => docTop( '#target' ) - 50 );
    await page.click( '#go' );
    near( await page.evaluate( () => window.scrollY ), dest, 1, 'there at once' );
    return page;
} );

test( 'Smooth anchors ride Lenis when smooth scrolling is on', async () => {
    const page = await fresh();
    await setup( page, ANCHOR_PAGE );
    await page.evaluate( async () => {
        await window.motionSite.initSmoothScroll( { smoothScroll: true } );
        window.motionSite.initAnchors( { enabled: true, offset: 50 } );
        const lenis = window.weeline.lenis;
        const original = lenis.scrollTo.bind( lenis );
        window.lenisCalls = [];
        lenis.scrollTo = ( ...a ) => {
            window.lenisCalls.push( a );
            return original( ...a );
        };
    } );
    const dest = await page.evaluate( () => docTop( '#target' ) - 50 );
    await page.click( '#go' );
    await step( page, 2 );
    const calls = await page.evaluate( () => window.lenisCalls );
    ok( 1 === calls.length && Math.abs( calls[ 0 ][ 0 ] - dest ) < 1 && 1.2 === calls[ 0 ][ 1 ].duration, 'handed to Lenis: ' + JSON.stringify( calls ) );
    near( await page.evaluate( () => window.scrollY ), dest, 1, 'arrives 50 px above the target' );
    return page;
} );

// ── Animated Text (engine/animated-text.js) ──────────────────────────────────
// Ported from the source's kit tests (Typewriter, Rotating Words, Highlight
// Shape, Split Reveal; ns-framework scripts/motion-parity/kit.mjs @62ac893),
// with the markup the widget prints (Elementor\Widgets\AnimatedText::render()).
// The tests of hover, delay, Gradient Sweep, reduced motion, destroy() and the
// lazy chunk are new: the source had none. No stylesheet is loaded here, so the
// few rules the markup relies on for layout (the grid of Rotating Words, the
// positioned shape) come in a <style> next to it, copied from frontend.css, so
// the markup itself carries no inline style and the destroy() test can demand
// it back exactly as printed.
const TEXT_CSS = '<style>'
    + '.weeline-animated-text__target--rotate{display:inline-grid;justify-items:start}'
    + '.weeline-animated-text__target--rotate .weeline-animated-text__word{grid-area:1/1;white-space:pre}'
    + '.weeline-animated-text__word:not(.weeline-animated-text__word--active){visibility:hidden;opacity:0}'
    + '.weeline-animated-text__target--highlight{position:relative;display:inline-block}'
    + '.weeline-animated-text__shape,.weeline-animated-text__marker{position:absolute;inset:0;width:100%;height:100%}'
    + '.weeline-animated-text__shape path{fill:none;stroke:#000;vector-effect:non-scaling-stroke}'
    + '</style>';

/** The widget as render() prints it: wrapper, title, then (for the cycling effects) the spoken text and the visual copy. */
function widget( effect, attr, target, { cycling = false, before = '', after = '' } = {} ) {
    const open = cycling ? '<span class="weeline-animated-text__sr">spoken</span><span class="weeline-animated-text__visual" aria-hidden="true">' : '';
    const pre = before ? `<span class="weeline-animated-text__before">${ before }</span> ` : '';
    const post = after ? ` <span class="weeline-animated-text__after">${ after }</span>` : '';
    return `${ TEXT_CSS }<div id="at" class="weeline-animated-text weeline-animated-text--${ effect }" data-weeline-animated-text="${ attr }"><h2 class="weeline-animated-text__title">${ open }${ pre }${ target }${ post }${ cycling ? '</span>' : '' }</h2></div>`;
}

const typewriterTarget = ( lines ) => '<span class="weeline-animated-text__target weeline-animated-text__target--typewriter">'
    + `<span class="weeline-animated-text__typed">${ lines[ 0 ] }</span>`
    + '<span class="weeline-animated-text__cursor weeline-animated-text__cursor--bar weeline-animated-text__cursor--blink"></span>'
    + `<span class="weeline-animated-text__words" hidden>${ lines.map( ( l ) => `<span class="weeline-animated-text__word">${ l }</span>` ).join( '' ) }</span></span>`;

const rotateTarget = ( words ) => '<span class="weeline-animated-text__target weeline-animated-text__target--rotate">'
    + words.map( ( w, i ) => `<span class="weeline-animated-text__word${ 0 === i ? ' weeline-animated-text__word--active' : '' }">${ w }</span>` ).join( '' ) + '</span>';

const splitTarget = ( text ) => `<span class="weeline-animated-text__target weeline-animated-text__split">${ text }</span>`;

const gradientTarget = ( text ) => `<span class="weeline-animated-text__target weeline-animated-text__gradient">${ text }</span>`;

const highlightTarget = ( text ) => `<span class="weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--underline">${ text }`
    + '<svg class="weeline-animated-text__shape" viewBox="0 0 500 150" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
    + '<path d="M0 75 L500 75"></path></svg></span>';

const markerTarget = ( text ) => `<span class="weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--marker">${ text }`
    + '<span class="weeline-animated-text__marker" aria-hidden="true"></span></span>';

/** Run the runtime's init() / destroy() on the stage directly (the engine path has its own test). */
const startAt = async ( page ) => {
    await page.evaluate( () => window.loadAnimatedText() );
    await page.evaluate( () => window.animatedText.init( $( '#stage' ) ) );
};
const endAt = ( page ) => page.evaluate( () => window.animatedText.destroy( $( '#stage' ) ) );
const typedText = ( page ) => page.evaluate( () => $( '.weeline-animated-text__typed' ).textContent );
const fire = ( page, type ) => page.evaluate( ( t ) => $( '#at' ).dispatchEvent( new MouseEvent( t ) ), type );

test( 'Animated Text, Typewriter: types, clears and types the next — and again on the next loop', async () => {
    const page = await fresh();
    await setup( page, widget( 'typewriter', 'effect: typewriter; trigger: load; loop: true; typeSpeed: 0.1; deleteSpeed: 0.05; hold: 0.5; gap: 0.2; clear: backspace;', typewriterTarget( [ 'abc', 'xy' ] ) ) );
    await startAt( page );
    ok( '' === await typedText( page ), 'blank while it waits to type' );
    await frames( page, 1 );
    await step( page, 0.25 );
    ok( 'ab' === await typedText( page ), `typing the first line (${ await typedText( page ) })` );
    await step( page, 0.1 + 0.5 + 0.15 + 0.2 + 0.1 );
    ok( 'x' === await typedText( page ), `cleared it and typing the next (${ await typedText( page ) })` );
    // One whole pass: 3×0.1 + 0.5 + 3×0.05 + 0.2 + 2×0.1 + 0.5 + 2×0.05 + 0.2 = 2.15 s
    await step( page, 2.15 - 0.25 - 1.05 + 0.25 );
    ok( 'ab' === await typedText( page ), `the loop types the first line again (${ await typedText( page ) })` );
    return page;
} );

test( 'Animated Text, Typewriter: select-to-clear highlights the line, then empties it', async () => {
    const page = await fresh();
    await setup( page, widget( 'typewriter', 'effect: typewriter; trigger: load; loop: true; typeSpeed: 0.1; hold: 0.5; gap: 0.2; clear: select;', typewriterTarget( [ 'ab', 'xy' ] ) ) );
    await startAt( page );
    await frames( page, 1 );
    // 2×0.1 typed, then the 0.5 s hold: selected from 0.7 s for 0.45 s.
    await step( page, 0.9 );
    ok( await page.evaluate( () => $( '.weeline-animated-text__typed' ).classList.contains( 'weeline-animated-text__typed--selected' ) ), 'the typed line is selected' );
    ok( 'ab' === await typedText( page ), 'and still readable while selected' );
    await step( page, 0.4 );
    ok( '' === await typedText( page ) || 'x' === await typedText( page ), `then cleared (${ await typedText( page ) })` );
    ok( ! await page.evaluate( () => $( '.weeline-animated-text__typed' ).classList.contains( 'weeline-animated-text__typed--selected' ) ), 'selection gone' );
    return page;
} );

test( 'Animated Text, Typewriter: loop off stops on the last line typed', async () => {
    const page = await fresh();
    await setup( page, widget( 'typewriter', 'effect: typewriter; trigger: load; loop: false; typeSpeed: 0.1; deleteSpeed: 0.05; hold: 0.3; gap: 0.1;', typewriterTarget( [ 'ab', 'xy' ] ) ) );
    await startAt( page );
    await frames( page, 1 );
    await step( page, 5 );
    ok( 'xy' === await typedText( page ), `rests on the last line (${ await typedText( page ) })` );
    return page;
} );

// How long one swap lasts at duration 0.4 (each style's own shape of it).
const TEXT_SWAP_LENGTH = { 'slide-up': 0.4, 'slide-down': 0.4, fade: 0.4, blur: 0.52, flip: 0.4, zoom: 0.52, letters: 0.5, scramble: 0.7, clip: 0.4 };
for ( const style of Object.keys( TEXT_SWAP_LENGTH ) ) {
    test( `Animated Text, Rotating Words (${ style }): swaps to the next word, the old one gone`, async () => {
        const page = await fresh();
        await setup( page, widget( 'rotate', `effect: rotate; style: ${ style }; trigger: load; loop: true; duration: 0.4; hold: 0.3; width: longest;`, rotateTarget( [ 'alpha', 'beta' ] ), { cycling: true } ) );
        await startAt( page );
        const look = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-animated-text__word' ) ].map( ( w ) => ( { o: +getComputedStyle( w ).opacity, v: getComputedStyle( w ).visibility, t: w.textContent, active: w.classList.contains( 'weeline-animated-text__word--active' ) } ) ) );
        let s = await look();
        ok( s[ 0 ].o === 1 && s[ 1 ].o === 0 && 'hidden' === s[ 1 ].v, `first word showing (${ JSON.stringify( s ) })` );
        // A 0.3 s hold, then the swap; each style finishes within its length.
        await frames( page, 1 );
        await step( page, 0.3 + TEXT_SWAP_LENGTH[ style ] + 0.1 );
        s = await look();
        ok( s[ 1 ].active && 1 === s[ 1 ].o && 'visible' === s[ 1 ].v, `second word in (${ JSON.stringify( s ) })` );
        // (A split word also holds a copy of its text for screen readers.)
        ok( s[ 1 ].t.startsWith( 'beta' ), `its text settled (${ s[ 1 ].t })` );
        ok( 0 === s[ 0 ].o || 'hidden' === s[ 0 ].v, `first word gone (${ JSON.stringify( s[ 0 ] ) })` );
        await step( page, 0.3 + TEXT_SWAP_LENGTH[ style ] );
        s = await look();
        ok( s[ 0 ].active && 1 === s[ 0 ].o && s[ 0 ].t.startsWith( 'alpha' ), `and back to the first (${ JSON.stringify( s ) })` );
        return page;
    } );
}

test( 'Animated Text, Rotating Words: Resize to each word sets the width of the shown word; Fit the longest leaves it to CSS', async () => {
    const page = await fresh();
    const words = [ 'ab', 'a much longer word' ];
    await setup( page, widget( 'rotate', 'effect: rotate; style: fade; trigger: load; loop: true; duration: 0.4; hold: 0.3; width: auto;', rotateTarget( words ), { cycling: true } ) );
    const natural = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-animated-text__word' ) ].map( ( w ) => w.offsetWidth ) );
    ok( natural[ 1 ] > natural[ 0 ] + 20, `the words differ in width (${ natural })` );
    await startAt( page );
    const width = () => page.evaluate( () => parseFloat( $( '.weeline-animated-text__target' ).style.width ) );
    near( await width(), natural[ 0 ], 1, 'starts as wide as the first word' );
    await frames( page, 1 );
    await step( page, 0.3 + 0.4 + 0.1 );
    near( await width(), natural[ 1 ], 1, 'follows to the second word' );

    const longest = await fresh();
    await setup( longest, widget( 'rotate', 'effect: rotate; style: fade; trigger: load; loop: true; duration: 0.4; hold: 0.3; width: longest;', rotateTarget( words ), { cycling: true } ) );
    await startAt( longest );
    await frames( longest, 1 );
    await step( longest, 1 );
    ok( '' === await longest.evaluate( () => $( '.weeline-animated-text__target' ).style.width ), 'Fit the longest word sets no width' );
    await longest.ctx.close();
    return page;
} );

test( 'Animated Text, Rotating Words: loop off rests on the last word', async () => {
    const page = await fresh();
    await setup( page, widget( 'rotate', 'effect: rotate; style: fade; trigger: load; loop: false; duration: 0.4; hold: 0.3; width: longest;', rotateTarget( [ 'one', 'two', 'three' ] ), { cycling: true } ) );
    await startAt( page );
    await frames( page, 1 );
    await step( page, 6 );
    const active = await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-animated-text__word--active' ) ].map( ( w ) => w.textContent ) );
    ok( 1 === active.length && 'three' === active[ 0 ], `rests on the last (${ active })` );
    return page;
} );

test( 'Animated Text, Highlight Shape: draws each stroke from nothing, stays drawn', async () => {
    const page = await fresh();
    await setup( page, widget( 'highlight', 'effect: highlight; trigger: load; duration: 0.4;', highlightTarget( 'words' ) ) );
    await startAt( page );
    const off = () => page.evaluate( () => parseFloat( $( '.weeline-animated-text__shape path' ).style.strokeDashoffset ) );
    await frames( page, 2 );
    ok( await off() > 5, `undrawn at the start (${ await off() })` );
    await step( page, 0.6 );
    near( await off(), 0, 0.01, 'drawn' );
    return page;
} );

test( 'Animated Text, Highlight Shape: the marker wipes in from the start edge', async () => {
    const page = await fresh();
    await setup( page, widget( 'highlight', 'effect: highlight; trigger: load; duration: 0.4; ease: linear;', markerTarget( 'words' ) ) );
    await startAt( page );
    const sx = () => page.evaluate( () => new DOMMatrixReadOnly( getComputedStyle( $( '.weeline-animated-text__marker' ) ).transform ).a );
    await frames( page, 2 );
    ok( await sx() < 0.2, `wiped out at the start (${ await sx() })` );
    await step( page, 0.6 );
    near( await sx(), 1, 0.001, 'wiped in' );
    return page;
} );

test( 'Animated Text, Split Reveal: pieces rise from their mask and hand back', async () => {
    const page = await fresh();
    await setup( page, widget( 'split', 'effect: split; style: rise; by: words; trigger: load; duration: 0.4; stagger: 0.05;', splitTarget( 'one two three' ) ) );
    await startAt( page );
    await frames( page, 2 );
    const ty = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-split-word' ) ].map( ( w ) => Math.round( new DOMMatrixReadOnly( getComputedStyle( w ).transform ).m42 ) ) );
    const t0 = await ty();
    ok( 3 === t0.length && t0[ 2 ] > 10, `waiting below their edge (${ t0 })` );
    await step( page, 0.8 );
    ok( ( await ty() ).every( ( v ) => 0 === v ), `risen (${ await ty() })` );
    return page;
} );

/** Web fonts still loading: document.fonts holds `ready` until release() — Anime splits lines only after it. */
const holdFonts = ( page ) => page.evaluate( () => {
    let resolve;
    const fake = { status: 'loading', ready: new Promise( ( r ) => { resolve = r; } ) };
    Object.defineProperty( document, 'fonts', { value: fake, configurable: true } );
    window.releaseFonts = () => { fake.status = 'loaded'; resolve( fake ); };
} );
const releaseFonts = ( page ) => page.evaluate( async () => {
    window.releaseFonts();
    for ( let i = 0; i < 5; i++ ) await Promise.resolve(); // let the .then() callbacks run (the clock is paused: no timers)
} );

test( 'Animated Text, Split Reveal by lines: a start before the fonts are ready is kept, the text stays hidden until the split exists, then plays from the start pose', async () => {
    for ( const trigger of [ 'load', 'viewport' ] ) {
        for ( const style of [ 'rise', 'fade' ] ) {
            const label = `${ trigger }, ${ style }`;
            const page = await fresh();
            await setup( page, widget( 'split', `effect: split; style: ${ style }; by: lines; trigger: ${ trigger }; duration: 0.4; stagger: 0.05;`, splitTarget( 'one two three' ) ) );
            await holdFonts( page );
            await startAt( page );
            await frames( page, 3 );
            await step( page, 1 ); // the trigger has fired by now
            ok( 'hidden' === await page.evaluate( () => $( '.weeline-animated-text__split' ).style.visibility ), `${ label }: hidden while the lines wait for the fonts` );
            ok( 0 === await page.evaluate( () => document.querySelectorAll( '.weeline-split-line' ).length ), `${ label }: not split yet` );
            await releaseFonts( page );
            await frames( page, 1 );
            ok( '' === await page.evaluate( () => $( '.weeline-animated-text__split' ).style.visibility ), `${ label }: shown again once the split stands` );
            const read = () => page.evaluate( ( st ) => [ ...document.querySelectorAll( '.weeline-split-line' ) ].map( ( l ) => 'rise' === st ? Math.round( new DOMMatrixReadOnly( getComputedStyle( l ).transform ).m42 ) : +getComputedStyle( l ).opacity ), style );
            const t0 = await read();
            ok( t0.length >= 1 && ( 'rise' === style ? t0[ 0 ] > 10 : t0[ 0 ] < 0.5 ), `${ label }: playing from the start pose (${ t0 })` );
            await step( page, 1.5 );
            const t1 = await read();
            ok( t1.every( ( v ) => 'rise' === style ? 0 === v : 1 === v ), `${ label }: ends fully visible (${ t1 })` );
            ok( 0 === page.errors.length, `${ label }: no errors (${ page.errors })` );
            await page.ctx.close();
        }
    }
    return fresh();
} );

test( 'Timeline: a Split child by lines stays hidden while the fonts load, then plays from its start pose; reduced motion never hides it, Fade only does', async () => {
    const line = '<p id="t" data-weeline-split="from: {y: 40, opacity: 0}; duration: 0.5; ease: \'linear\'; type: lines; position: 0.5">one two three</p>';
    const seen = ( page ) => page.evaluate( () => ( { vis: getComputedStyle( $( '#t' ) ).visibility, inline: $( '#t' ).style.visibility, lines: [ ...document.querySelectorAll( '.weeline-split-line' ) ].map( ( l ) => +getComputedStyle( l ).opacity ) } ) );
    const run = async ( how, reduced ) => {
        const page = await fresh( { reduced } );
        await setup( page, `<div id="o" data-weeline-timeline="${ how }"><div class="box" id="b" data-weeline-motion="from: {x: 100}; duration: 0.4; position: 0"></div>${ line }</div>` );
        await holdFonts( page );
        await page.evaluate( () => window.motionTimelines.initTimelines( document.getElementById( 'stage' ) ) );
        await frames( page, 3 );
        return page;
    };
    for ( const how of [ 'trigger: load', 'visible: true' ] ) {
        const page = await run( how );
        const waiting = await seen( page );
        ok( 'hidden' === waiting.vis && ! waiting.lines.length, `${ how }: hidden while its lines wait for the fonts: ${ JSON.stringify( waiting ) }` );
        await releaseFonts( page );
        await frames( page, 2 );
        const split = await seen( page );
        ok( '' === split.inline && split.lines.length >= 1 && split.lines.every( ( v ) => v < 0.05 ), `${ how }: split, and in its start pose until its turn: ${ JSON.stringify( split ) }` );
        await step( page, 2 );
        const done = await seen( page );
        ok( 'visible' === done.vis && done.lines.every( ( v ) => 1 === v ), `${ how }: ends fully visible: ${ JSON.stringify( done ) }` );
        await page.evaluate( () => window.motionTimelines.destroyTimelines( document.getElementById( 'stage' ) ) );
        ok( '' === ( await seen( page ) ).inline, `${ how }: nothing left on it after destroy` );
        await page.ctx.close();
    }
    const gone = await run( 'trigger: load' );
    await gone.evaluate( () => window.motionTimelines.destroyTimelines( document.getElementById( 'stage' ) ) );
    ok( 'visible' === ( await seen( gone ) ).vis, 'destroyed before the fonts come: shown again' );
    await gone.ctx.close();
    const once = await run( 'trigger: load', true );
    ok( 'visible' === ( await seen( once ) ).vis, 'reduced motion: the text is never hidden (nothing held it before)' );
    await once.ctx.close();
    const fade = await run( "trigger: load; reduced: 'fade'", true );
    ok( 'hidden' === ( await seen( fade ) ).vis, 'reduced motion, Fade only: hidden until its fade, as the page held it' );
    return fade;
} );

test( 'Timeline: a Split child whose fonts come after the Timeline has ended is shown, not left in its start pose', async () => {
    const line = '<p id="t" data-weeline-split="from: {y: 40, opacity: 0}; duration: 0.5; ease: \'linear\'; type: lines; position: 0.5">one two three</p>';
    const box = '<div class="box" id="b" data-weeline-motion="from: {x: 100}; duration: 0.4; position: 0"></div>';
    const shown = ( page ) => page.evaluate( () => ( { vis: getComputedStyle( $( '#t' ) ).visibility, lines: [ ...document.querySelectorAll( '.weeline-split-line' ) ].map( ( l ) => +getComputedStyle( l ).opacity ) } ) );
    for ( const [ what, how, inner, reduced ] of [
        [ 'on load', 'trigger: load', box + line, false ],
        [ 'on load, reduced motion', 'trigger: load', box + line, true ],
        [ 'nothing but the text', 'trigger: load', line, false ],
        [ 'nothing but the text, reduced motion', 'trigger: load', line, true ],
    ] ) {
        const page = await fresh( { reduced } );
        await setup( page, `<div id="o" data-weeline-timeline="${ how }">${ inner }</div>` );
        await holdFonts( page );
        await page.evaluate( () => window.motionTimelines.initTimelines( document.getElementById( 'stage' ) ) );
        await step( page, 2 );
        await releaseFonts( page );
        await step( page, 2 );
        const s = await shown( page );
        ok( 'visible' === s.vis && s.lines.length && s.lines.every( ( v ) => 1 === v ), `${ what }: shown at the end: ${ JSON.stringify( s ) }` );
        await page.ctx.close();
    }
    // Followed by the scroll: where the page stands, not where the shorter one did.
    const page = await fresh();
    await setup( page, `<div style="height:2000px"></div><div id="o" data-weeline-timeline="trigger: load">${ box }${ line }</div><div style="height:2000px"></div>` );
    await holdFonts( page );
    await page.evaluate( () => {
        window.motionTimelines.initTimelines( document.getElementById( 'stage' ) );
        const player = $( '#o' )._weelineTimelinePlayer;
        window.scrollTo( 0, $( '#o' ).getBoundingClientRect().top + window.scrollY - 400 );
        window.kit.scene( { trigger: $( '#o' ), start: 'top 600', end: 'top 200', scrub: 0.3, animation: player } );
    } );
    await step( page, 1 );
    await releaseFonts( page );
    await step( page, 1 );
    const at = await page.evaluate( () => { const p = $( '#o' )._weelineTimelinePlayer; return p.currentTime / p.duration; } );
    near( at, 0.5, 0.03, 'half way down the range: half way through the longer Timeline' );
    return page;
} );

test( 'Animated Text, Split Reveal by lines: hover keeps the finished text readable while the fonts load; reduced motion leaves it alone', async () => {
    const page = await fresh();
    await setup( page, widget( 'split', 'effect: split; style: fade; by: lines; trigger: hover; duration: 0.4;', splitTarget( 'one two three' ) ) );
    await holdFonts( page );
    await startAt( page );
    await frames( page, 3 );
    ok( 'visible' === await page.evaluate( () => getComputedStyle( $( '.weeline-animated-text__split' ) ).visibility ), 'hover: readable before the split' );
    await releaseFonts( page );
    await frames( page, 2 );
    await step( page, 1 );
    ok( ( await page.evaluate( () => [ ...document.querySelectorAll( '.weeline-split-line' ) ].map( ( l ) => +getComputedStyle( l ).opacity ) ) ).every( ( v ) => 1 === v ), 'hover: finished text after the split' );
    await page.ctx.close();

    const still = await fresh( { reduced: true } );
    await setup( still, widget( 'split', 'effect: split; style: rise; by: lines; trigger: load; duration: 0.4;', splitTarget( 'one two three' ) ) );
    await holdFonts( still );
    const before = await still.evaluate( () => $( '#stage' ).innerHTML );
    await startAt( still );
    await frames( still, 3 );
    ok( before === await still.evaluate( () => $( '#stage' ).innerHTML ), 'reduced motion: the printed text, untouched' );
    return still;
} );

test( 'Animated Text: destroy() during the pending frame or the pending fonts leaves nothing behind', async () => {
    const plain = ( html ) => html.replace( / style=""/g, '' );
    // 1. On Page Load: destroyed before the animation frame that starts it.
    let page = await fresh();
    await setup( page, widget( 'typewriter', 'effect: typewriter; trigger: load; loop: true; typeSpeed: 0.1;', typewriterTarget( [ 'abc', 'xy' ] ) ) );
    let before = plain( await page.evaluate( () => $( '#stage' ).innerHTML ) );
    await startAt( page );
    await endAt( page );
    await frames( page, 3 );
    await step( page, 3 );
    ok( before === plain( await page.evaluate( () => $( '#stage' ).innerHTML ) ), 'the frame callback did not start a destroyed widget' );
    await page.ctx.close();

    // 2. Lines waiting for the fonts: destroyed first; the fonts arrive afterwards.
    page = await fresh();
    await setup( page, widget( 'split', 'effect: split; style: rise; by: lines; trigger: load; duration: 0.4;', splitTarget( 'one two three' ) ) );
    await holdFonts( page );
    before = plain( await page.evaluate( () => $( '#stage' ).innerHTML ) );
    await startAt( page );
    await frames( page, 3 );
    await endAt( page );
    ok( plain( await page.evaluate( () => $( '#stage' ).innerHTML ) ) === before, 'destroyed while waiting: markup and styles as printed' );
    await releaseFonts( page );
    await frames( page, 2 );
    await step( page, 2 );
    ok( plain( await page.evaluate( () => $( '#stage' ).innerHTML ) ) === before, 'the fonts arriving later write nothing' );
    await page.ctx.close();

    // 3. Rotating Words: the late fonts do not re-measure a destroyed widget.
    page = await fresh();
    await setup( page, widget( 'rotate', 'effect: rotate; style: slide-up; trigger: load; loop: true; duration: 0.4; hold: 0.3; width: auto;', rotateTarget( [ 'alpha', 'beta' ] ), { cycling: true } ) );
    await holdFonts( page );
    await startAt( page );
    await endAt( page );
    before = plain( await page.evaluate( () => $( '#stage' ).innerHTML ) );
    await releaseFonts( page );
    await frames( page, 2 );
    ok( plain( await page.evaluate( () => $( '#stage' ).innerHTML ) ) === before, 'rotate: the late fonts write nothing after destroy' );
    return page;
} );

test( 'Animated Text: one widget that throws does not stop the next one', async () => {
    const page = await fresh();
    await setup( page, widget( 'split', 'effect: split; style: fade; by: words; trigger: load; duration: 0.4;', splitTarget( 'one two' ) ) + widget( 'split', 'effect: split; style: fade; by: words; trigger: load; duration: 0.4;', splitTarget( 'three four' ) ) );
    await page.evaluate( () => {
        window.errorsLogged = [];
        console.error = ( ...a ) => window.errorsLogged.push( String( a[ 0 ] ) );
        document.querySelectorAll( '[data-weeline-animated-text]' )[ 0 ].querySelector = () => { throw new Error( 'boom' ); };
    } );
    await startAt( page );
    ok( 1 === await page.evaluate( () => window.errorsLogged.length ), 'the failure is logged' );
    await frames( page, 3 );
    await step( page, 1 );
    ok( 2 === await page.evaluate( () => document.querySelectorAll( '[data-weeline-animated-text]' )[ 1 ].querySelectorAll( '.weeline-split-word' ).length ), 'the second widget was split and animated' );
    ok( 0 === page.errors.length, `nothing escaped (${ page.errors })` );
    return page;
} );

test( 'Animated Text, Gradient Sweep: the gradient slides by its own width, and loops without a seam', async () => {
    // The sweep moves background-position from 0% to -200% (200% to the right on RTL):
    // linear, so at a fraction f of the duration it stands at f × -200%.
    const pos = ( page ) => page.evaluate( () => parseFloat( $( '.weeline-animated-text__gradient' ).style.backgroundPosition ) );
    for ( const [ direction, sign ] of [ [ 'ltr', -1 ], [ 'rtl', 1 ] ] ) {
        const page = await fresh();
        await setup( page, widget( 'gradient', `effect: gradient; trigger: load; loop: true; duration: 1; direction: ${ direction };`, gradientTarget( 'Glow' ) ) );
        await startAt( page );
        await frames( page, 1 );
        await step( page, 0.5 );
        near( await pos( page ), sign * 100, 12, `${ direction }: half way after half the duration` );
        await step( page, 0.5 ); // one whole pass, plus the frames above
        await step( page, 0.5 );
        const again = Math.abs( await pos( page ) );
        ok( again < 160, `${ direction }: it came round again (${ again })` );
        await page.ctx.close();
    }
    const page = await fresh();
    await setup( page, widget( 'gradient', 'effect: gradient; trigger: load; loop: false; duration: 1;', gradientTarget( 'Glow' ) ) );
    await startAt( page );
    await frames( page, 1 );
    await step( page, 2.5 );
    near( await pos( page ), -200, 0.5, 'loop off: one pass, then it stays' );
    return page;
} );

test( 'Animated Text, hover start: Typewriter starts from the line on the page, plays while pointed at, rests when not', async () => {
    const page = await fresh();
    await setup( page, widget( 'typewriter', 'effect: typewriter; trigger: hover; loop: true; typeSpeed: 0.1; deleteSpeed: 0.05; hold: 0.5; gap: 0.2; clear: backspace;', typewriterTarget( [ 'abc', 'xy' ] ) ) );
    await startAt( page );
    await frames( page, 1 );
    await step( page, 3 );
    ok( 'abc' === await typedText( page ), `the line stays on the page, nothing plays (${ await typedText( page ) })` );
    await fire( page, 'mouseenter' );
    await step( page, 0.3 );
    ok( 'abc' === await typedText( page ), `it is not retyped (${ await typedText( page ) })` );
    // The first line is already typed: it holds 0.5 s, then backspaces (0.05 s a letter).
    await step( page, 0.3 );
    ok( 'ab' === await typedText( page ) || 'a' === await typedText( page ), `backspacing after the hold (${ await typedText( page ) })` );
    await fire( page, 'mouseleave' );
    const frozen = await typedText( page );
    await step( page, 3 );
    ok( frozen === await typedText( page ), `pointed away: it holds (${ frozen })` );
    await fire( page, 'mouseenter' );
    await step( page, 3 );
    ok( frozen !== await typedText( page ), 'pointed at again: it carries on' );
    return page;
} );

test( 'Animated Text, hover start: a one-shot effect is readable until pointed at, plays on each enter', async () => {
    const page = await fresh();
    await setup( page, widget( 'split', 'effect: split; style: fade; by: words; trigger: hover; duration: 0.4; stagger: 0.1;', splitTarget( 'one two three' ) ) );
    await startAt( page );
    const opacity = () => page.evaluate( () => [ ...document.querySelectorAll( '.weeline-split-word' ) ].map( ( w ) => +getComputedStyle( w ).opacity ) );
    await frames( page, 2 );
    await step( page, 2 );
    ok( ( await opacity() ).every( ( v ) => 1 === v ), `readable while nobody points at it (${ await opacity() })` );
    await fire( page, 'mouseenter' );
    await frames( page, 1 );
    ok( ( await opacity() )[ 2 ] < 0.5, `plays on enter, starting from nothing (${ await opacity() })` );
    await step( page, 1.5 );
    ok( ( await opacity() ).every( ( v ) => 1 === v ), `and ends shown (${ await opacity() })` );
    await fire( page, 'mouseleave' );
    await fire( page, 'mouseenter' );
    await frames( page, 1 );
    ok( ( await opacity() )[ 2 ] < 0.5, `plays again on the next enter (${ await opacity() })` );
    return page;
} );

test( 'Animated Text, start delay: nothing types until the delay has passed', async () => {
    const page = await fresh();
    await setup( page, widget( 'typewriter', 'effect: typewriter; trigger: load; delay: 0.5; loop: false; typeSpeed: 0.2;', typewriterTarget( [ 'abcd' ] ) ) );
    await startAt( page );
    await frames( page, 1 );
    await step( page, 0.4 );
    ok( '' === await typedText( page ), `still blank inside the delay (${ await typedText( page ) })` );
    // The delay (0.5 s), then a letter every 0.2 s: one letter at 0.8 s, not the three it would have by now.
    await step( page, 0.4 );
    ok( 'a' === await typedText( page ), `the first letter after the delay (${ await typedText( page ) })` );
    await step( page, 1 );
    ok( 'abcd' === await typedText( page ), `then the whole line (${ await typedText( page ) })` );
    return page;
} );

test( 'Animated Text, reduced motion: the printed text stays, nothing is written, nothing moves', async () => {
    const cases = [
        [ 'typewriter', 'effect: typewriter; trigger: load; loop: true; typeSpeed: 0.1;', typewriterTarget( [ 'abc', 'xy' ] ) ],
        [ 'rotate', 'effect: rotate; style: slide-up; trigger: load; loop: true; duration: 0.4; hold: 0.3;', rotateTarget( [ 'alpha', 'beta' ] ) ],
        [ 'split', 'effect: split; style: rise; by: chars; trigger: load; duration: 0.4;', splitTarget( 'one two' ) ],
        [ 'highlight', 'effect: highlight; trigger: load; duration: 0.4;', highlightTarget( 'words' ) ],
        [ 'gradient', 'effect: gradient; trigger: load; loop: true; duration: 1;', gradientTarget( 'Glow' ) ],
    ];
    for ( const [ effect, attr, target ] of cases ) {
        const page = await fresh( { reduced: true } );
        await setup( page, widget( effect, attr, target, { cycling: 'rotate' === effect } ) );
        const before = await page.evaluate( () => $( '#stage' ).innerHTML );
        await startAt( page );
        await frames( page, 2 );
        await step( page, 4 );
        const after = await page.evaluate( () => $( '#stage' ).innerHTML );
        ok( before === after, `${ effect }: the markup is exactly what PHP printed (${ after.slice( 0, 200 ) })` );
        ok( 0 === ( await page.evaluate( () => window.kit.allScenes().length ) ), `${ effect }: no scroll watcher left running` );
        await page.ctx.close();
    }
    return fresh();
} );

test( 'Animated Text: destroy() puts the markup back and leaves no timers, listeners or inline styles', async () => {
    const cases = [
        [ 'typewriter', 'effect: typewriter; trigger: viewport; loop: true; typeSpeed: 0.1; hold: 0.3;', typewriterTarget( [ 'abc', 'xy' ] ) ],
        [ 'typewriter', 'effect: typewriter; trigger: hover; loop: true; typeSpeed: 0.1; hold: 0.3;', typewriterTarget( [ 'abc', 'xy' ] ) ],
        [ 'rotate', 'effect: rotate; style: letters; trigger: load; loop: true; duration: 0.4; hold: 0.3; width: auto;', rotateTarget( [ 'alpha', 'beta' ] ) ],
        [ 'rotate', 'effect: rotate; style: clip; trigger: load; loop: true; duration: 0.4; hold: 0.3; width: auto;', rotateTarget( [ 'alpha', 'beta' ] ) ],
        [ 'split', 'effect: split; style: flip; by: chars; trigger: load; duration: 0.4;', splitTarget( 'one two' ) ],
        [ 'split', 'effect: split; style: rise; by: words; trigger: hover; duration: 0.4;', splitTarget( 'one two' ) ],
        [ 'highlight', 'effect: highlight; trigger: load; loop: true; duration: 0.4;', highlightTarget( 'words' ) ],
        [ 'highlight', 'effect: highlight; trigger: load; loop: true; duration: 0.4;', markerTarget( 'words' ) ],
        [ 'gradient', 'effect: gradient; trigger: load; loop: true; duration: 1;', gradientTarget( 'Glow' ) ],
    ];
    // An element whose style Anime emptied may keep an empty attribute: that is no style.
    const plain = ( html ) => html.replace( / style=""/g, '' );
    for ( const [ effect, attr, target ] of cases ) {
        const label = `${ effect } (${ attr.match( /trigger: (\w+)/ )[ 1 ] }${ /style: (\S+);/.test( attr ) ? ', ' + attr.match( /style: ([\w-]+)/ )[ 1 ] : '' })`;
        const page = await fresh();
        await setup( page, widget( effect, attr, target, { cycling: 'rotate' === effect } ) );
        await page.evaluate( () => {
            // The kit's scroll module adds its own resize listener with the first scene and keeps it:
            // let it, so the count below is the runtime's own.
            window.kit.scene( { trigger: $( '#stage' ), start: 'top bottom' } ).kill();
            window.resizeListeners = 0;
            const add = window.addEventListener.bind( window );
            const remove = window.removeEventListener.bind( window );
            window.addEventListener = ( t, ...a ) => { if ( 'resize' === t ) window.resizeListeners++; return add( t, ...a ); };
            window.removeEventListener = ( t, ...a ) => { if ( 'resize' === t ) window.resizeListeners--; return remove( t, ...a ); };
        } );
        const before = plain( await page.evaluate( () => $( '#stage' ).innerHTML ) );
        await startAt( page );
        await frames( page, 2 );
        if ( /hover/.test( attr ) ) await fire( page, 'mouseenter' );
        await step( page, 0.7 );
        await endAt( page );
        const after = plain( await page.evaluate( () => $( '#stage' ).innerHTML ) );
        ok( before === after, `${ label }: the markup is back as PHP printed it\n${ before }\n${ after }` );
        // Nothing carries on: no timer rewrites it, the pointer does nothing, no scroll watcher is left.
        await step( page, 5 );
        await fire( page, 'mouseenter' );
        await step( page, 1 );
        ok( before === plain( await page.evaluate( () => $( '#stage' ).innerHTML ) ), `${ label }: nothing writes to it afterwards` );
        ok( 0 === ( await page.evaluate( () => window.kit.allScenes().length ) ), `${ label }: no scroll watcher left` );
        ok( 0 === ( await page.evaluate( () => window.resizeListeners ) ), `${ label }: no resize listener left` );
        await page.ctx.close();
    }
    return fresh();
} );

/** The Animated Text chunk, watched from here. */
function animatedTextFetches( page ) {
    if ( ! page.animatedTextFetches ) {
        page.animatedTextFetches = [];
        page.on( 'requestfinished', ( r ) => {
            if ( /engine\/animated-text\.js/.test( r.url() ) ) page.animatedTextFetches.push( r.url() );
        } );
    }
    return page.animatedTextFetches;
}

test( 'Engine: the Animated Text chunk loads only on a page that has the widget, and starts it', async () => {
    const page = await fresh();
    await setup( page, '<div class="box" id="e" data-weeline-motion="from: {x: 100}; duration: 0.5; ease: \'linear\'"></div>' );
    const loaded = animatedTextFetches( page );
    await page.evaluate( () => window.weeline.engine.init() );
    await page.waitForTimeout( 300 );
    ok( 0 === loaded.length, 'nothing fetched without the widget: ' + loaded.join( ', ' ) );
    await page.evaluate( ( html ) => window.stage( html ), widget( 'typewriter', 'effect: typewriter; trigger: load; loop: true; typeSpeed: 0.1;', typewriterTarget( [ 'abc', 'xy' ] ) ) );
    await page.evaluate( () => window.weeline.engine.init() );
    for ( let i = 0; i < 100 && ! loaded.length; i++ ) await page.waitForTimeout( 50 );
    await page.waitForTimeout( 100 ); // the import has resolved: let init() run
    await frames( page, 1 );
    ok( 1 === loaded.length, 'fetched once the widget is there: ' + loaded.join( ', ' ) );
    ok( '' === await typedText( page ), 'and the widget started (blank, waiting to type)' );
    await step( page, 0.25 );
    ok( 'ab' === await typedText( page ), `typing (${ await typedText( page ) })` );
    // The editor's way: a re-rendered element is torn down and started again, without stacking.
    await page.evaluate( () => { window.weeline.engine.destroyScoped( $( '#stage' ) ); } );
    ok( 'abc' === await typedText( page ), 'torn down: the printed line is back' );
    return page;
} );

// ── Animated Text: the no-flash hold (D-63), on the real PHP rules ───────────

const PARTS = {
    typewriter: [ '.weeline-animated-text__typed' ],
    split:      [ '.weeline-animated-text__split' ],
    highlight:  [ '.weeline-animated-text__shape' ],
    marker:     [ '.weeline-animated-text__marker' ],
};
const heldPage = ( effect, trigger, target, extra = '' ) => freshHold(
    widget( effect.replace( 'marker', 'highlight' ), `effect: ${ effect.replace( 'marker', 'highlight' ) }; trigger: ${ trigger }; ${ 'viewport' === trigger ? 'offset: 10; repeat: false; ' : '' }delay: 0; loop: false; duration: 1; ease: linear; typeSpeed: 0.1; by: chars; style: fade; stagger: 0.1;${ extra }`, target ),
);
const TARGETS = {
    typewriter: () => typewriterTarget( [ 'abc', 'xy' ] ),
    split:      () => splitTarget( 'Split me' ),
    highlight:  () => highlightTarget( 'Mark me' ),
    marker:     () => markerTarget( 'Mark me' ),
};
const partVisibility = ( page, effect ) => page.evaluate( ( sels ) => sels.map( ( s ) => getComputedStyle( document.querySelector( s ) ).visibility ), PARTS[ effect ] );
const lifted = async ( page ) => {
    await page.evaluate( () => window.weeline.engine.init() );
    for ( let i = 0; i < 100 && await holding( page ); i++ ) await page.waitForTimeout( 50 );
};

test( 'Animated Text hold (real PHP rules): the animated part is invisible from the first paint for load and viewport, visible for hover', async () => {
    let last = null;
    for ( const effect of Object.keys( PARTS ) ) {
        for ( const trigger of [ 'load', 'viewport', 'hover' ] ) {
            const page = await heldPage( effect, trigger, TARGETS[ effect ]() );
            const want = 'hover' === trigger ? 'visible' : 'hidden';
            ok( await holding( page ) && [ want ].join() === ( await partVisibility( page, effect ) ).join(), `${ effect } on ${ trigger }: ${ want } while held` );
            if ( 'hover' !== trigger && 'typewriter' === effect ) ok( 'visible' === await visibility( page, '.weeline-animated-text__target' ), 'the widget itself and the rest of the line (the cursor) stay' );
            await last?.ctx.close();
            last = page;
        }
    }
    return last;
} );

test( 'Animated Text hold (real PHP rules): Rotating Words and Gradient Sweep are never held', async () => {
    const rot = await freshHold( widget( 'rotate', 'effect: rotate; trigger: load; style: fade; duration: 0.4; hold: 1; width: longest; loop: true;', rotateTarget( [ 'alpha', 'beta' ] ), { cycling: true } ) );
    ok( 'visible' === await visibility( rot, '.weeline-animated-text__word--active' ), 'Rotating Words: its word shows at first paint' );
    await rot.ctx.close();
    const grad = await freshHold( widget( 'gradient', 'effect: gradient; trigger: load; duration: 3; loop: true;', gradientTarget( 'Sweep' ) ) );
    ok( 'visible' === await visibility( grad, '.weeline-animated-text__gradient' ), 'Gradient Sweep: its text shows at first paint' );
    return grad;
} );

test( 'Animated Text hold (real PHP rules): nothing is hidden under reduced motion', async () => {
    const hold = holdMarkup();
    const ctx = await browser.newContext( { viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' } );
    const page = await ctx.newPage();
    await page.setContent( `<style>${ hold.css }</style><script>${ hold.script }</script>`
        + widget( 'typewriter', 'effect: typewriter; trigger: load; delay: 0;', typewriterTarget( [ 'abc' ] ) )
        + widget( 'highlight', 'effect: highlight; trigger: viewport; delay: 0;', highlightTarget( 'Mark' ) ) );
    ok( await holding( page ), 'the hold is on' );
    ok( 'visible' === await visibility( page, '.weeline-animated-text__typed' ) && 'visible' === await visibility( page, '.weeline-animated-text__shape' ), 'the finished text and shape show' );
    page.ctx = ctx;
    return page;
} );

for ( const [ effect, startPose ] of [
    [ 'typewriter', ( page ) => typedText( page ).then( ( t ) => '' === t ) ],
    [ 'split', ( page ) => page.evaluate( () => [ ...document.querySelectorAll( '#at .weeline-animated-text__split *' ) ].some( ( n ) => '0' === getComputedStyle( n ).opacity || 'hidden' === getComputedStyle( n ).visibility ) ) ],
    [ 'highlight', ( page ) => page.evaluate( () => { const p = $( '.weeline-animated-text__shape path' ); return parseFloat( p.style.strokeDashoffset ) > 0 && p.style.strokeDasharray.length > 0; } ) ],
    [ 'marker', ( page ) => page.evaluate( () => new DOMMatrixReadOnly( getComputedStyle( $( '.weeline-animated-text__marker' ) ).transform ).a === 0 ) ],
] ) {
    for ( const where of [ 'in view', 'out of view' ] ) {
        test( `Animated Text hold (real PHP rules): ${ effect }, ${ where }: the hold lifts onto the start pose, never the finished text`, async () => {
            const out = 'out of view' === where;
            const page = await heldPage( effect, out ? 'viewport' : 'load', TARGETS[ effect ]() );
            if ( out ) await page.evaluate( () => { $( '#stage' ).style.marginTop = '3000px'; } );
            await lifted( page );
            ok( ! await holding( page ), 'the hold is lifted' );
            ok( [ 'visible' ].join() === ( await partVisibility( page, effect ) ).join(), 'the part is visible again' );
            ok( await startPose( page ), `already in its start pose when the hold lifts (${ effect })` );
            await frames( page, 1 );
            ok( await startPose( page ), 'and still there a frame later' );
            if ( out ) {
                await step( page, 1 );
                ok( await startPose( page ), 'out of view it stays posed' );
            }
            return page;
        } );
    }
}

test( 'Animated Text hold failsafe: the finished text shows when the chunk never loads', async () => {
    const page = await heldPage( 'typewriter', 'load', typewriterTarget( [ 'abc', 'xy' ] ) );
    ok( await holding( page ) && 'hidden' === await visibility( page, '.weeline-animated-text__typed' ), 'held at first' );
    await step( page, 1.6 );
    ok( ! await holding( page ), 'the failsafe lifts the hold' );
    ok( 'visible' === await visibility( page, '.weeline-animated-text__typed' ) && 'abc' === await typedText( page ), 'the finished line shows' );
    return page;
} );

test( 'Page intro: whenIntro() waits for weeline:intro-done while the page is marked pending, and not a moment before', async () => {
    const page = await fresh();
    await setup( page );
    await page.evaluate( () => {
        document.documentElement.dataset.weelineIntro = 'pending';
        window.introResolved = false;
        void window.kit.whenIntro().then( () => { window.introResolved = true; } );
    } );
    await step( page, 1 );
    ok( ! await page.evaluate( () => window.introResolved ), 'still waiting after a second' );
    // Another event does not release it.
    await page.evaluate( () => document.dispatchEvent( new CustomEvent( 'weeline:intro-started' ) ) );
    await frames( page, 2 );
    ok( ! await page.evaluate( () => window.introResolved ), 'only weeline:intro-done counts' );
    await page.evaluate( () => document.dispatchEvent( new CustomEvent( 'weeline:intro-done' ) ) );
    await frames( page, 2 );
    ok( await page.evaluate( () => window.introResolved ), 'resolved by weeline:intro-done' );
    // No attribute, no wait.
    const free = await page.evaluate( async () => {
        delete document.documentElement.dataset.weelineIntro;
        await window.kit.whenIntro();
        return true;
    } );
    ok( free, 'resolves at once with no intro' );
    return page;
} );

test( 'Scroll: refreshScenes() announces weeline:scenes-refreshed with the page height before and after', async () => {
    const page = await fresh();
    await setup( page, '<div id="b" style="height:100px"></div>' );
    const d = await page.evaluate( () => {
        let detail = null;
        document.addEventListener( 'weeline:scenes-refreshed', ( e ) => { detail = e.detail; }, { once: true } );
        window.kit.refreshScenes();
        return { detail, height: document.documentElement.scrollHeight };
    } );
    ok( d.detail, 'the event fired' );
    near( d.detail.heightBefore, d.height, 0.5, 'heightBefore' );
    near( d.detail.heightAfter, d.height, 0.5, 'heightAfter' );
    return page;
} );

// ── Selectors typed in the panel that are not valid CSS (engine/dom.js) ──────
// A buyer's free text (Target Selector, Triggered By, "stick within", 3D Tilt
// depth, SVG Draw target) can be anything. One that is not CSS used to throw out
// of the per-type start loop, so every later element of the type got no motion.
// Each field: element A with the bad selector, then element B with a good one.
// B moves, A reads the selector as one that matched nothing, the console has
// one warning per distinct selector, and nothing throws.

/** Console warnings and errors of a page, as text. */
function consoleOf( page ) {
    const seen = { warn: [], error: [] };
    page.on( 'console', ( m ) => {
        if ( 'warning' === m.type() ) seen.warn.push( m.text() );
        if ( 'error' === m.type() ) seen.error.push( m.text() );
    } );
    return seen;
}
const invalid = ( seen ) => seen.warn.filter( ( t ) => /is not a valid CSS selector; ignored\.$/.test( t ) );
const startAll = ( page ) => page.evaluate( () => window.weeline.engine.init() );
const settled = ( page, sel ) => page.evaluate( ( q ) => {
    const c = getComputedStyle( $( q ) );
    return { opacity: +c.opacity, x: new DOMMatrixReadOnly( c.transform ).m41, visibility: c.visibility };
}, sel );

test( 'Bad selector: an entrance Target Selector that is not CSS animates the element itself, and the entrances after it still play', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    await setup( page, [
        child( "from: {opacity: 0, x: 100}; duration: 1; ease: 'linear'; selector: '.card >'", 'a' ),
        child( "from: {opacity: 0, x: 100}; duration: 1; ease: 'linear'; selector: '.card >'", 'a2' ),
        child( "from: {x: 100}; duration: 1; ease: 'linear'; selector: '#1abc'", 'a3' ),
        child( "from: {x: 100}; duration: 1; ease: 'linear'", 'b' ),
    ].join( '' ) );
    await startAll( page );
    await step( page, 0.5 );
    near( await txOf( page, '#b' ), 50, 3, 'the valid entrance after the bad ones plays' );
    near( await txOf( page, '#a' ), 50, 3, 'a bad Target: the element itself moves, as for a selector that matches nothing' );
    await step( page, 1 );
    for ( const id of [ 'a', 'a2', 'a3', 'b' ] ) {
        const end = await settled( page, '#' + id );
        ok( 1 === end.opacity && 0 === end.x && 'visible' === end.visibility, `${ id } ends visible and at rest: ${ JSON.stringify( end ) }` );
    }
    ok( 2 === invalid( seen ).length, 'one warning per distinct selector, not per element: ' + seen.warn.join( ' | ' ) );
    ok( seen.warn.some( ( t ) => t.includes( '"#1abc"' ) ), 'and it names the selector: ' + seen.warn.join( ' | ' ) );
    ok( ! seen.error.length, 'no console error: ' + seen.error.join( ' | ' ) );
    return page;
} );

test( 'Bad selector: an entrance trigger element that is not CSS is its own trigger, the entrances after it still play', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    await setup( page, child( "from: {x: 100}; duration: 1; ease: 'linear'; scroll: true; trigger: '#1abc'", 'a' )
        + child( "from: {x: 100}; duration: 1; ease: 'linear'; scroll: true", 'b' ) );
    await startAll( page );
    await step( page, 1.5 );
    near( await txOf( page, '#b' ), 0, 0.5, 'the later scroll entrance played' );
    near( await txOf( page, '#a' ), 0, 0.5, 'and the one with the bad trigger played on its own position' );
    ok( 1 === invalid( seen ).length, 'one warning: ' + seen.warn.join( ' | ' ) );
    ok( ! seen.error.length, 'no console error: ' + seen.error.join( ' | ' ) );
    return page;
} );

test( 'Bad selector: a Timeline child Target Selector that is not CSS moves the child itself, the Timelines after it still play', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    await setup( page, `<div data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'; selector: '.card >'", 'a' ) }</div>`
        + `<div data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'", 'b' ) }</div>` );
    await startTimelines( page );
    await step( page, 0.5 );
    near( await txOf( page, '#b' ), 50, 3, 'the next Timeline plays' );
    near( await txOf( page, '#a' ), 50, 3, 'the child with the bad Target moves itself' );
    await step( page, 1 );
    near( await txOf( page, '#a' ), 0, 0.5, 'and lands' );
    ok( 1 === invalid( seen ).length, 'one warning: ' + seen.warn.join( ' | ' ) );
    ok( ! seen.error.length, 'no console error: ' + seen.error.join( ' | ' ) );
    return page;
} );

test( 'Bad selector: an Interaction Target and a Triggered By that are not CSS fall back to the element, the interactions after them still play', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    const hover = ( id, anim ) => `<div class="box" id="${ id }" data-weeline-trigger="hover" data-weeline-trigger-anim="to: {x: 100}; duration: 1; ease: 'linear'; ${ anim }"></div>`;
    await setup( page, hover( 'a', "selector: '.card >'" ) + hover( 'a2', "trigger: ':hover('" ) + hover( 'b', '' ) );
    await page.evaluate( () => window.motionInteractions.initInteractions( document.getElementById( 'stage' ) ) );
    await page.evaluate( () => [ 'a', 'a2', 'b' ].forEach( ( id ) => $( '#' + id ).dispatchEvent( new MouseEvent( 'mouseenter' ) ) ) );
    await step( page, 0.5 );
    near( await txOf( page, '#b' ), 50, 3, 'the interaction after the bad ones plays' );
    near( await txOf( page, '#a' ), 50, 3, 'a bad Target moves the element itself' );
    near( await txOf( page, '#a2' ), 50, 3, 'a bad Triggered By is the element itself' );
    ok( 2 === invalid( seen ).length, 'one warning per bad selector: ' + seen.warn.join( ' | ' ) );
    ok( ! seen.error.length, 'no console error: ' + seen.error.join( ' | ' ) );
    return page;
} );

test( 'Bad selector: a Sticky boundary that is not CSS sticks within the parent, the Sticky after it still pins', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    const sticky = ( id, boundary ) => `<div id="w${ id }" style="height:1500px"><div class="box" id="${ id }" data-weeline-sticky="offset: 0; boundary: '${ boundary }'"></div></div>`;
    await setup( page, sticky( 'a', '.card >' ) + sticky( 'b', '#wb' ) );
    await startAll( page );
    const scenes = await page.evaluate( () => window.kit.allScenes().length );
    ok( 2 === scenes, 'a pin for each: ' + scenes );
    await scrollTo( page, 1700 );
    near( await page.evaluate( () => top_( '#b' ) ), 0, 1, 'the later Sticky pins at its line' );
    await scrollTo( page, 300 );
    near( await page.evaluate( () => top_( '#a' ) ), 0, 1, 'the one with the bad boundary pins too, in its parent' );
    ok( 1 === invalid( seen ).length, 'one warning: ' + seen.warn.join( ' | ' ) );
    ok( ! seen.error.length, 'no console error: ' + seen.error.join( ' | ' ) );
    return page;
} );

test( 'Engine: on the page, initScoped starts again what destroyScoped stopped, a Sticky too, once (N-14)', async () => {
    const page = await fresh();
    await setup( page, '<div id="w" style="height:1500px"><div class="box" id="s" data-weeline-sticky="offset: 0"></div></div>' );
    await startAll( page );
    const has = () => page.evaluate( () => !! $( '#s' )._weelineStickyStop );
    const scenes = () => page.evaluate( () => window.kit.allScenes().length );
    ok( await has(), 'the first pass pins it' );
    await page.evaluate( () => window.weeline.engine.destroyScoped( $( '#stage' ) ) );
    ok( ! await has(), 'destroyScoped stops it' );
    eq( await scenes(), 0, 'and lets go of its scene' );
    await page.evaluate( () => window.weeline.engine.initScoped( $( '#stage' ) ) );
    ok( await has(), 'initScoped starts it again' );
    await page.evaluate( () => window.weeline.engine.initScoped( $( '#stage' ) ) );
    eq( await scenes(), 1, 'a second initScoped does not pin it twice' );
    await scrollTo( page, 300 );
    near( await page.evaluate( () => top_( '#s' ) ), 0, 1, 'and it pins at its line' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Engine: playerOf( el ) gives a Timeline’s player, from the Timeline or a child, to seek and read; null when there is none (N-15)', async () => {
    const page = await fresh();
    await setup( page, `<div id="tl" data-weeline-timeline="delay: 0">${ child( "from: {x: 100}; duration: 1; ease: 'linear'", 'a' ) }</div><div id="none"></div>` );
    await startTimelines( page );
    const r = await page.evaluate( () => {
        const e = window.weeline.engine;
        const p = e.playerOf( $( '#tl' ) );
        p.pause();
        p.seek( p.duration / 2 );
        return {
            same: p === e.playerOf( $( '#a' ) ),
            none: e.playerOf( $( '#none' ) ),
            frozen: Object.isFrozen( p ),
            keys: [ 'seek', 'play', 'pause' ].every( ( k ) => 'function' === typeof p[ k ] ),
            half: Math.abs( p.currentTime - p.duration / 2 ) < p.duration / 100,
            paused: p.paused,
            positive: p.duration > 0,
        };
    } );
    ok( r.same, 'the same view from the Timeline and from its child' );
    eq( r.none, null, 'null for an element in no Timeline' );
    ok( r.frozen && r.keys && r.positive, 'a frozen view with seek, play, pause and a duration' );
    ok( r.half && r.paused, 'seek moves it and it reads back; pause is read as paused' );
    near( await txOf( page, '#a' ), 50, 1, 'the child stands where the seek put it' );
    const playing = await page.evaluate( () => window.weeline.engine.playerOf( $( '#tl' ) ).play().paused );
    eq( playing, false, 'play() is read as playing' );
    await page.evaluate( () => window.weeline.engine.destroyScoped( $( '#stage' ) ) );
    eq( await page.evaluate( () => window.weeline.engine.playerOf( $( '#tl' ) ) ), null, 'torn down: null' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Timeline fade-out: a seek back to the start leaves the wrapper at full opacity (N-17)', async () => {
    const page = await fresh();
    await setup( page, `<div id="tl" data-weeline-timeline="delay: 0; repeat: -1; hold: 1; fade: 1">${ child( "from: {opacity: 0}; duration: 1; ease: 'linear'", 'a' ) }</div>` );
    await startTimelines( page );
    const op = () => page.evaluate( () => [ $( '#tl' ).style.opacity, +getComputedStyle( $( '#tl' ) ).opacity ] );
    // Content 1 s, Hold 1 s, fade 1 s: 2.5 s is halfway through the fade.
    await page.evaluate( () => window.weeline.engine.playerOf( $( '#tl' ) ).pause().seek( 2.5 ) );
    const mid = await op();
    ok( mid[ 1 ] > 0.05 && mid[ 1 ] < 0.95, 'halfway through the fade the wrapper is part faded: ' + mid );
    await page.evaluate( () => window.weeline.engine.playerOf( $( '#tl' ) ).seek( 0 ) );
    near( ( await op() )[ 1 ], 1, 0.001, 'a seek back to the start shows it whole' );

    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Timeline fade-out: a stale handle or player seeked after a rebuild writes nothing onto the wrapper (N-17)', async () => {
    const page = await fresh();
    await setup( page, `<div id="tl" data-weeline-timeline="delay: 0; repeat: -1; hold: 1; fade: 1">${ child( "from: {opacity: 0}; duration: 1; ease: 'linear'", 'a' ) }</div>` );
    await startTimelines( page );
    const r = await page.evaluate( () => {
        const el = $( '#tl' );
        const oldHandle = el._weelineTimeline;
        const oldPlayer = el._weelineTimelinePlayer;
        oldHandle.pause( 2.5 );
        // An edit while it fades: the Timeline is rebuilt.
        window.weeline.engine.destroyScoped( $( '#stage' ) );
        window.weeline.engine.initScoped( $( '#stage' ) );
        window.weeline.engine.playerOf( el ).pause().seek( 0.5 );
        // The dock still holds the old ones and seeks them.
        oldHandle.time( 2.6 );
        oldHandle.pause( 2.8 );
        oldPlayer.seek( 2.7 );
        return { inline: el.style.opacity, opacity: +getComputedStyle( el ).opacity, released: oldHandle.released, fresh: el._weelineTimeline !== oldHandle };
    } );
    ok( r.released && r.fresh, 'the old handle is released, a new one published' );
    near( r.opacity, 1, 0.001, 'the wrapper stays whole before its fade: ' + JSON.stringify( r ) );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Timeline fade-out: torn down mid-fade, the wrapper keeps no opacity of Weeline’s (N-17)', async () => {
    const page = await fresh();
    await setup( page, `<div id="tl" data-weeline-timeline="delay: 0; repeat: -1; hold: 0.5; fade: 1">${ child( "from: {opacity: 0}; duration: 0.5; ease: 'linear'", 'a' ) }</div>` );
    await startTimelines( page );
    await page.evaluate( () => window.weeline.engine.playerOf( $( '#tl' ) ).pause().seek( 1.5 ) );
    await page.evaluate( () => window.weeline.engine.destroyScoped( $( '#stage' ) ) );
    eq( await page.evaluate( () => $( '#tl' ).style.opacity ), '', 'no inline opacity left' );
    await page.evaluate( () => window.weeline.engine.initScoped( $( '#stage' ) ) );
    await page.evaluate( () => window.weeline.engine.playerOf( $( '#tl' ) ).pause().seek( 0.2 ) );
    near( await page.evaluate( () => +getComputedStyle( $( '#tl' ) ).opacity ), 1, 0.001, 'started again, it is whole before its fade' );
    ok( ! page.errors.length, page.errors.join( '; ' ) );
    return page;
} );

test( 'Bad selector: a 3D Tilt depth selector that is not CSS tilts without depth layers, the tilts after it still run', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    const tilt = ( id, depth ) => `<div class="box" id="${ id }" style="position:relative;width:200px;height:200px" data-weeline-mouse="tilt: true; tiltGlare: false; tiltMax: 10; tiltScale: 1; tiltSpeed: 0.2; tiltDepth: ${ depth };"><i class="layer" id="${ id }l" style="display:block;width:20px;height:20px"></i></div>`;
    await setup( page, tilt( 'a', '.card >' ) + tilt( 'b', '.layer' ) );
    await startEngine( page, 1 );
    await pointer( page, '#a', 'pointermove', 1, 0.5 );
    await pointer( page, '#b', 'pointermove', 1, 0.5 );
    await step( page, 0.5 );
    const lean = ( id ) => page.evaluate( ( i ) => $( '#' + i ).style.transform, id );
    ok( /rotateY\(10(\.0+)?deg\)/.test( await lean( 'a' ) ), 'the tilt with the bad depth still leans: ' + await lean( 'a' ) );
    ok( /rotateY\(10(\.0+)?deg\)/.test( await lean( 'b' ) ), 'the tilt after it leans: ' + await lean( 'b' ) );
    near( await txOf( page, '#bl' ), -10, 0.5, 'and its depth layer drifts the other way' );
    ok( 1 === invalid( seen ).length, 'one warning: ' + seen.warn.join( ' | ' ) );
    ok( ! seen.error.length, 'no console error: ' + seen.error.join( ' | ' ) );
    return page;
} );

test( 'Bad selector: an SVG Draw target that is not CSS draws nothing, the draws after it still run', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    const draw = ( id, target ) => `<div id="${ id }" data-weeline-draw="start: load; dir: in; dur: 1; ease: linear; target: ${ target };" style="width:200px"><svg viewBox="0 0 100 100" width="200" height="200"><path id="${ id }p" d="M0 10 L100 10" fill="none" stroke="#000" stroke-width="4"/></svg></div>`;
    await setup( page, draw( 'a', '[[[' ) + draw( 'b', 'path' ) );
    await startDraw( page );
    await step( page, 0.5 );
    await sameDrawn( page, '#bp', [ 0, 0.5 ], 0.03, 'the draw after the bad one runs' );
    ok( await untouched( page, '#ap' ), 'the bad target draws nothing' );
    ok( 1 === invalid( seen ).length, 'one warning: ' + seen.warn.join( ' | ' ) );
    ok( ! seen.error.length, 'no console error: ' + seen.error.join( ' | ' ) );
    return page;
} );

test( 'Start loop: an entrance that throws is reported and left as the page has it, and the entrances after it still play', async () => {
    const page = await fresh();
    const seen = consoleOf( page );
    // A Target Selector that is a number is a real bug, not a typo: it must stay loud.
    await setup( page, child( "from: {opacity: 0, x: 100}; duration: 1; ease: 'linear'; selector: 5", 'a' ) + child( "from: {x: 100}; duration: 1; ease: 'linear'", 'b' ) );
    await startAll( page );
    await step( page, 0.5 );
    near( await txOf( page, '#b' ), 50, 3, 'the entrance after it plays' );
    const a = await page.evaluate( () => ( { style: $( '#a' ).getAttribute( 'style' ) || '', held: document.documentElement.classList.contains( 'weeline-motion-hold' ) } ) );
    ok( ! /opacity|transform/.test( a.style ), 'the failed one is not left in its start pose: ' + a.style );
    ok( ! a.held, 'and the first-paint hold is lifted' );
    ok( 1 === seen.error.filter( ( t ) => /the "entrance" motion failed/.test( t ) ).length, 'reported once: ' + seen.error.join( ' | ' ) );
    ok( ! invalid( seen ).length, 'not mistaken for a bad selector' );
    return page;
} );

// ── run ──────────────────────────────────────────────────────────────────────

const server = await startServer();
const exe = browserExe();
browser = await chromium.launch( exe ? { executablePath: exe } : {} );
let failed = 0;
for ( const t of tests.filter( ( x ) => ! filters.length || filters.some( ( f ) => x.name.includes( f ) ) ) ) {
    let page = null;
    try {
        page = await Promise.race( [ t.fn(), new Promise( ( _, no ) => setTimeout( () => no( new Error( 'timed out after 30 s' ) ), 30000 ) ) ] );
        if ( page?.errors?.length ) throw new Error( 'page errors: ' + page.errors.join( ' | ' ) );
        console.log( `  ok    ${ t.name }` );
    } catch ( e ) {
        failed++;
        console.log( `  FAIL  ${ t.name }\n        ${ String( e.message ).split( '\n' )[ 0 ] }` ); if ( process.env.FULL ) console.log( e.message );
    } finally {
        await page?.ctx?.close();
    }
}
await browser.close();
server.kill();
console.log( failed ? `\n${ failed } failed` : '\nall passed' );
process.exit( failed ? 1 : 0 );
