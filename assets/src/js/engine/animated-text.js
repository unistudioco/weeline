/**
 * Weeline Animated Text (data-weeline-animated-text).
 *
 * One engine for the widget's five effects. Each effect is a small controller
 * built from the markup AnimatedText.php already rendered:
 *
 *   start()   first run            replay()  run it again from the top
 *   pause()   hold where it is     resume()  carry on from there
 *   destroy() put the markup back the way PHP wrote it
 *
 * `looping` marks the effects that keep going (Typewriter, Rotating Words, and
 * Highlight / Gradient with Loop on). Those pause while scrolled out of view,
 * and on the Hover trigger they play only while the pointer is over them; the
 * one-shot effects replay on each hover instead.
 *
 * The PHP markup is already the finished, still state — first line typed, first
 * word showing, shape drawn, gradient painted. A visitor who prefers reduced
 * motion gets exactly that: nothing here runs for them at all.
 *
 * Usage: data-weeline-animated-text="effect: typewriter; trigger: viewport; offset: 10;
 * repeat: false; delay: 0; loop: true; typeSpeed: 0.07; deleteSpeed: 0.04;
 * hold: 1.8; gap: 0.4; clear: backspace;"
 */

import { to, set, kill, timeline, scene, splitText, stagger, scrambleStep, clearProps } from '../kit/index.js';
import { addMove as move } from './move.js';
import { parseModuleAttr } from './dsl.js';

const registry = new Map();

const ACTIVE   = 'weeline-animated-text__word--active';
const SELECTED = 'weeline-animated-text__typed--selected';
const BUSY     = 'weeline-animated-text__target--busy';

function prefersReducedMotion() {
    return window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ?? false;
}

function isRtl( el ) {
    return 'rtl' === getComputedStyle( el ).direction;
}

// ── Shared ───────────────────────────────────────────────────────────────────

/**
 * A wait that can be paused and resumed as well as cancelled: a kit timeline
 * holding one timer (as before: delayedCall). `cancel()` stops it.
 *
 * @param {number}   seconds
 * @param {Function} fn
 * @return {Object}
 */
function wait( seconds, fn ) {
    const tl = timeline( { onComplete: fn } );
    // To the millisecond: a swap's length summed from fractions of its duration
    // (0.52 + 0.3 = 0.8200000000000001) is a hair past the whole millisecond, and
    // such a wait never reached its end — the rotation stopped after one swap.
    tl.add( { duration: Math.max( 0.001, Math.round( seconds * 1000 ) / 1000 ) }, 0 );
    return tl;
}

/** Shown or hidden at once, as autoAlpha 1 / 0. */
const showNow = ( el, on ) => {
    set( el, { opacity: on ? 1 : 0 } );
    el.style.visibility = on ? '' : 'hidden';
};

// ── Typewriter ───────────────────────────────────────────────────────────────

/**
 * Types each line, clears it, types the next. The whole cycle is one kit
 * timeline of zero-length calls, each placed at its own time, so pausing,
 * resuming and stopping it are the timeline's job rather than a tangle of
 * timeouts.
 */
function typewriter( el, cfg ) {
    const target = el.querySelector( '.weeline-animated-text__target--typewriter' );
    const typed  = target?.querySelector( '.weeline-animated-text__typed' );
    const lines  = Array.from( target?.querySelectorAll( '.weeline-animated-text__word' ) ?? [], ( w ) => w.textContent );
    if ( ! typed || ! lines.length ) return null;

    const original = typed.textContent;
    const hover    = 'hover' === cfg.trigger;
    const write    = ( text ) => () => { typed.textContent = text; };
    const busy     = ( on ) => () => target.classList.toggle( BUSY, on );
    const tl       = timeline( { autoplay: false, loop: cfg.loop ? true : 0 } );

    // Every call at its own time: `t` is where the next one goes.
    let t = 0;
    let typedAt = 0;
    const at = ( fn, after = 0 ) => {
        t += after;
        tl.call( fn, t );
    };
    const hold = ( seconds ) => {
        tl.add( { duration: seconds }, t );
        t += seconds;
    };

    lines.forEach( ( line, i ) => {
        at( busy( true ) );
        for ( let n = 1; n <= line.length; n++ ) at( write( line.slice( 0, n ) ), cfg.typeSpeed ?? 0.07 );
        at( busy( false ) );

        // Hover starts from the line already on the page rather than retyping it.
        if ( 0 === i ) typedAt = t;

        // Loop off: stop with the last line typed.
        if ( i === lines.length - 1 && ! cfg.loop ) return;

        hold( cfg.hold ?? 1.8 );

        if ( 'select' === cfg.clear ) {
            at( () => typed.classList.add( SELECTED ) );
            hold( 0.45 );
            at( () => { typed.classList.remove( SELECTED ); typed.textContent = ''; } );
        } else {
            at( busy( true ) );
            for ( let n = line.length - 1; n >= 0; n-- ) at( write( line.slice( 0, n ) ), cfg.deleteSpeed ?? 0.04 );
            at( busy( false ) );
        }

        hold( cfg.gap ?? 0.4 );
    } );

    // Waiting to be scrolled to, the line is blank and the cursor blinks — the
    // typing IS the effect. On Hover the typed line stays until it is pointed at.
    if ( ! hover ) typed.textContent = '';

    return {
        looping: cfg.loop,
        start:   () => {
            tl.seek( hover ? typedAt : 0 );
            tl.play();
        },
        replay:  () => { typed.textContent = ''; tl.restart(); },
        pause:   () => tl.pause(),
        resume:  () => tl.resume(),
        destroy: () => {
            tl.cancel();
            typed.textContent = original;
            typed.classList.remove( SELECTED );
            target.classList.remove( BUSY );
        },
    };
}

// ── Rotating Words ───────────────────────────────────────────────────────────

/**
 * Swaps one word for the next. Driven step by step (a transition, then a
 * delayed call to the next) rather than as one repeating timeline: repeating
 * would jump the playhead back to 0 and re-render every swap's starting values
 * at once, and the last swap — which shows the first word again — would hide
 * it.
 */
function rotate( el, cfg ) {
    const target = el.querySelector( '.weeline-animated-text__target--rotate' );
    const words  = Array.from( target?.querySelectorAll( '.weeline-animated-text__word' ) ?? [] );
    if ( words.length < 2 ) return null;

    const style    = cfg.style || 'slide-up';
    const duration = cfg.duration ?? 0.8;
    const ease     = cfg.ease || 'power3.out';
    const hold     = cfg.hold ?? 2.2;
    const resize   = 'longest' !== cfg.width;
    const texts    = words.map( ( w ) => w.textContent );
    // Letters are split at once (characters do not wait for the fonts).
    const splits   = 'letters' === style ? words.map( ( w ) => splitText( w, { type: 'chars' } ) ) : [];

    let index   = 0;
    let pending = null;
    let current = null;

    // offsetWidth, not the bounding box: a word that left with Zoom is still
    // scaled up, and the box would measure it that size. The box's own padding
    // and border are added back because Elementor sizes everything border-box.
    const widthOf = ( word ) => {
        const cs    = getComputedStyle( target );
        const frame = 'border-box' === cs.boxSizing
            ? [ cs.paddingLeft, cs.paddingRight, cs.borderLeftWidth, cs.borderRightWidth ].reduce( ( sum, v ) => sum + ( parseFloat( v ) || 0 ), 0 )
            : 0;
        return word.offsetWidth + frame;
    };
    const fit     = () => {
        if ( ! resize ) return;
        kill( target, 'width' );
        target.style.width = `${ widthOf( words[ index ] ) }px`;
    };

    const show = () => {
        clearProps( words, 'transform,filter,clipPath' );
        words.forEach( ( w, i ) => {
            showNow( w, 0 === i );
            w.classList.toggle( ACTIVE, 0 === i );
        } );
    };

    const swap = ( out, next, nextIndex ) => {
        const tl  = timeline();
        const rtl = isRtl( target );
        const w   = widthOf( next ); // measured now: Scramble empties the word below

        tl.call( () => { out.classList.remove( ACTIVE ); next.classList.add( ACTIVE ); }, 0 );

        if ( resize ) tl.add( target, { width: `${ w }px`, duration, ease }, 0 );

        switch ( style ) {
            case 'slide-down':
                move( tl, out, null, { yPercent: 100, autoAlpha: 0 }, { duration, ease }, 0 );
                move( tl, next, { yPercent: -100, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1 }, { duration, ease }, 0 );
                break;

            case 'fade':
                move( tl, out, null, { autoAlpha: 0 }, { duration: duration * 0.5 }, 0 );
                move( tl, next, { autoAlpha: 0 }, { autoAlpha: 1 }, { duration: duration * 0.6 }, duration * 0.4 );
                break;

            case 'blur':
                move( tl, out, null, { autoAlpha: 0, filter: 'blur(8px)' }, { duration: duration * 0.5 }, 0 );
                move( tl, next, { autoAlpha: 0, filter: 'blur(8px)' }, { autoAlpha: 1, filter: 'blur(0px)' }, { duration, ease }, duration * 0.3 );
                break;

            case 'flip':
                move( tl, out, null, { rotationX: 90, autoAlpha: 0 }, { duration: duration * 0.5, ease: 'power2.in' }, 0 );
                move( tl, next, { rotationX: -90, autoAlpha: 0 }, { rotationX: 0, autoAlpha: 1 }, { duration: duration * 0.5, ease }, duration * 0.5 );
                break;

            case 'zoom':
                move( tl, out, null, { scale: 1.3, autoAlpha: 0 }, { duration: duration * 0.5 }, 0 );
                move( tl, next, { scale: 0.6, autoAlpha: 0 }, { scale: 1, autoAlpha: 1 }, { duration, ease }, duration * 0.3 );
                break;

            case 'letters': {
                const outChars = splits[ words.indexOf( out ) ]?.pieces() ?? [ out ];
                const inChars  = splits[ nextIndex ]?.pieces() ?? [ next ];
                const each     = Math.min( 0.05, ( duration * 0.5 ) / Math.max( inChars.length, 1 ) );
                const half     = duration * 0.5 + each * Math.max( 0, outChars.length - 1 );

                move( tl, outChars, null, { yPercent: -100, autoAlpha: 0 }, { duration: duration * 0.5, ease: 'power2.in', delay: stagger( each ) }, 0 );
                tl.call( () => showNow( next, true ), duration * 0.3 );
                move( tl, inChars, { yPercent: 100, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1 }, { duration: duration * 0.6, ease, delay: stagger( each ) }, duration * 0.3 );
                // The old word's box goes once its letters have.
                tl.call( () => {
                    showNow( out, false );
                    clearProps( outChars, 'opacity,visibility,transform' );
                }, half );
                break;
            }

            case 'scramble':
                move( tl, out, null, { autoAlpha: 0 }, { duration: 0.15 }, 0 );
                tl.call( () => {
                    next.textContent = '';
                    showNow( next, true );
                }, 0.1 );
                // The whole word appears at once as noise and settles into
                // place, rather than growing from nothing.
                tl.add( next, scrambleStep( { text: texts[ nextIndex ], chars: 'A-Za-z', duration: duration * 1.5 } ), 0.1 );
                // The scramble works out its own length as it runs, so the
                // timeline would not count it: the swap lasts as long as it does.
                tl.add( { duration: duration * 1.5 }, 0.1 );
                break;

            case 'clip': {
                // A wipe runs the way the text reads.
                const hidden = rtl ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)';
                const gone   = rtl ? 'inset(0% 100% 0% 0%)' : 'inset(0% 0% 0% 100%)';

                tl.add( out, { clipPath: { from: 'inset(0% 0% 0% 0%)', to: gone }, duration: duration * 0.45, ease: 'power2.in' }, 0 );
                tl.call( () => {
                    showNow( out, false );
                    set( out, { clipPath: 'inset(0% 0% 0% 0%)' } );
                    set( next, { clipPath: hidden } );
                    showNow( next, true );
                }, duration * 0.45 );
                tl.add( next, { clipPath: { from: hidden, to: 'inset(0% 0% 0% 0%)' }, duration: duration * 0.55, ease }, duration * 0.45 );
                break;
            }

            default: // slide-up
                move( tl, out, null, { yPercent: -100, autoAlpha: 0 }, { duration, ease }, 0 );
                move( tl, next, { yPercent: 100, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1 }, { duration, ease }, 0 );
        }

        return tl;
    };

    const step = () => {
        // Loop off: rest on the last word.
        if ( ! cfg.loop && index === words.length - 1 ) return;

        const nextIndex = ( index + 1 ) % words.length;
        current = swap( words[ index ], words[ nextIndex ], nextIndex );
        index   = nextIndex;
        pending = wait( current.duration + hold, step );
    };

    const stop = () => {
        pending?.cancel();
        current?.cancel();
        pending = null;
        current = null;
    };

    const onResize = () => fit();

    show();
    fit();
    // The first width is measured before web fonts arrive; measure again once
    // they have, or the box stays the width of the fallback font's word.
    let alive = true;
    document.fonts?.ready.then( () => { if ( alive ) fit(); } );
    window.addEventListener( 'resize', onResize );

    return {
        looping: true,
        start:   () => { stop(); pending = wait( hold, step ); },
        replay:  () => { stop(); index = 0; show(); fit(); pending = wait( hold, step ); },
        pause:   () => { pending?.pause(); current?.pause(); },
        resume:  () => { pending?.resume(); current?.resume(); },
        destroy: () => {
            alive = false;
            stop();
            window.removeEventListener( 'resize', onResize );
            splits.forEach( ( sp ) => sp.release() );
            words.forEach( ( w, i ) => { w.textContent = texts[ i ]; w.classList.toggle( ACTIVE, 0 === i ); } );
            clearProps( [ target, ...words ] );
        },
    };
}

// ── Split Reveal ─────────────────────────────────────────────────────────────

const SPLIT_FROM = {
    rise:  { yPercent: 110 },
    drop:  { yPercent: -110 },
    fade:  { autoAlpha: 0 },
    blur:  { autoAlpha: 0, filter: 'blur(10px)' },
    flip:  { autoAlpha: 0, rotationX: -90, transformOrigin: '50% 100%' },
    scale: { autoAlpha: 0, scale: 0 },
};

const SPLIT_TO = { yPercent: 0, autoAlpha: 1, filter: 'blur(0px)', rotationX: 0, scale: 1 };

function split( el, cfg ) {
    const node = el.querySelector( '.weeline-animated-text__split' );
    if ( ! node ) return null;

    const by    = cfg.by || 'chars';
    const style = SPLIT_FROM[ cfg.style ] ? cfg.style : 'rise';
    const from  = SPLIT_FROM[ style ];
    const rest  = Object.fromEntries( Object.keys( from ).filter( ( k ) => k in SPLIT_TO ).map( ( k ) => [ k, SPLIT_TO[ k ] ] ) );
    const hover = 'hover' === cfg.trigger;
    let tween   = null;
    let wanted  = false; // a start that came before the split existed
    let dead    = false;

    if ( 'flip' === style ) node.style.perspective = '600px';

    const pieces = splitText( node, {
        type: 'lines' === by ? 'lines' : ( 'words' === by ? 'words' : 'chars' ),
        // Rise and Drop slide each piece out from behind its own edge.
        mask: 'rise' === style || 'drop' === style ? by : undefined,
    } );

    // Runs on the pieces as soon as they exist, and again after a re-split
    // (lines depend on the width): the fresh animation stands where the old
    // one was, and plays on if it was playing.
    pieces.effect( ( list ) => {
        // Destroyed while the split was still waiting for the fonts: undo it
        // (after Anime has finished this run) and write nothing.
        if ( dead ) {
            queueMicrotask( () => pieces.release() );
            return;
        }
        const progress = tween ? tween.progress : ( hover ? 1 : 0 );
        const playing  = tween ? ! tween.paused && ! tween.completed : wanted;
        const tl = timeline( { autoplay: false } );
        move( tl, list, from, rest, { duration: cfg.duration ?? 0.8, ease: cfg.ease || 'power3.out', delay: stagger( cfg.stagger ?? 0.03 ) }, 0 );
        // On Hover the text stays readable until it is pointed at.
        tl.seek( progress * tl.duration );
        if ( playing ) tl.play();
        tween = tl;
        node.style.removeProperty( 'visibility' );
        return () => tl.cancel();
    } );

    // Lines wait for the web fonts: the split, and so the start pose, come a
    // moment later. Keep the text out of sight until then, never shown unposed.
    if ( ! tween && ! hover ) node.style.visibility = 'hidden';

    return {
        looping: false,
        start:   () => { wanted = true; tween?.restart(); },
        replay:  () => { wanted = true; tween?.restart(); },
        pause:   () => { wanted = false; tween?.pause(); },
        resume:  () => { wanted = true; tween?.resume(); },
        destroy: () => {
            wanted = false;
            tween?.cancel();
            // A split still waiting for the fonts is undone when it arrives.
            if ( tween || pieces.isCurrent() ) pieces.release();
            else dead = true;
            node.style.removeProperty( 'visibility' );
            node.style.removeProperty( 'perspective' );
        },
    };
}

// ── Highlight Shape ──────────────────────────────────────────────────────────

/**
 * A path's length as drawn on screen.
 *
 * The strokes are `non-scaling-stroke` inside an SVG stretched unevenly over the
 * words, and a non-scaling stroke is dashed in screen space — so the length in
 * the path's own units, which getTotalLength() returns, is wrong by however much
 * the box was stretched. Sampling the path and scaling each step by the SVG's
 * real x and y scale gives the length the dash has to cover.
 */
function screenLength( path ) {
    let total = 0;
    try {
        total = path.getTotalLength();
    } catch ( e ) {
        return 0;
    }

    const svg = path.ownerSVGElement;
    const box = svg?.getBoundingClientRect();
    const vb  = svg?.viewBox?.baseVal;
    if ( ! box?.width || ! vb?.width || ! vb?.height ) return total;

    const sx    = box.width / vb.width;
    const sy    = box.height / vb.height;
    const steps = 64;
    let length  = 0;
    let prev    = path.getPointAtLength( 0 );

    for ( let i = 1; i <= steps; i++ ) {
        const point = path.getPointAtLength( ( total * i ) / steps );
        length += Math.hypot( ( point.x - prev.x ) * sx, ( point.y - prev.y ) * sy );
        prev    = point;
    }

    // A pixel or two over, so the dash's far end never shows as a speck.
    return Math.ceil( length ) + 2;
}

function highlight( el, cfg ) {
    const target = el.querySelector( '.weeline-animated-text__target--highlight' );
    const paths  = Array.from( target?.querySelectorAll( '.weeline-animated-text__shape path' ) ?? [] );
    const marker = target?.querySelector( '.weeline-animated-text__marker' );
    if ( ! paths.length && ! marker ) return null;

    const duration = cfg.duration ?? 0.8;
    const ease     = cfg.ease || 'power3.out';
    const hover    = 'hover' === cfg.trigger;
    const rtl      = isRtl( target );

    // One run is built afresh each time, so the paths are measured again on
    // every loop and every replay: a resize or web fonts arriving between two
    // runs never leaves the stroke too short (as before: repeatRefresh).
    let tl = null;
    let gap = null;
    let drawnAt = 0;
    let looping = false;

    const build = () => {
        const run = timeline( { autoplay: false, onComplete: () => {
            if ( ! looping ) return;
            gap = wait( 0.3, () => { gap = null; play(); } );
        } } );

        if ( marker ) {
            move( run, marker, { scaleX: 0, transformOrigin: rtl ? '100% 50%' : '0% 50%' }, { scaleX: 1 }, { duration, ease }, 0 );
            drawnAt = duration;
            if ( cfg.loop ) {
                move( run, marker, null, { scaleX: 0, transformOrigin: rtl ? '0% 50%' : '100% 50%' }, { duration: duration * 0.6, ease: 'power2.in' }, drawnAt + ( cfg.loopDelay ?? 2.5 ) );
            }
        } else {
            const each = duration * 0.35;
            paths.forEach( ( path, i ) => {
                const length = screenLength( path );
                Object.assign( path.style, { strokeDasharray: `${ length } ${ length }`, strokeDashoffset: String( length ), opacity: '1' } );
                run.add( path, { strokeDashoffset: { from: length, to: 0 }, duration, ease }, i * each );
            } );
            drawnAt = duration + each * Math.max( 0, paths.length - 1 );
            if ( cfg.loop ) run.add( paths, { opacity: { from: 1, to: 0 }, duration: 0.4 }, drawnAt + ( cfg.loopDelay ?? 2.5 ) );
        }

        return run;
    };

    const play = () => {
        tl?.cancel();
        tl = build();
        tl.play();
    };

    // On Hover the shape stays drawn until it is pointed at. Otherwise it waits
    // undrawn: posed now, not when the run starts, so a widget still out of view
    // (or in its start delay) never shows the finished shape the first-paint
    // hold (D-63) has just let go of.
    const pose = ( finished ) => {
        tl?.cancel();
        tl = build();
        tl.seek( finished ? drawnAt : 0 );
    };
    const drawn = () => pose( true );
    pose( hover );

    const run = () => {
        gap?.cancel();
        gap = null;
        looping = !! cfg.loop;
        play();
    };

    return {
        looping: cfg.loop,
        start:   run,
        replay:  run,
        // Pointed away on Hover: the shape stays drawn, and pointing back
        // carries the loop on from there.
        pause:   () => {
            if ( hover ) {
                gap?.cancel();
                gap = null;
                drawn();
            } else {
                gap?.pause();
                tl?.pause();
            }
        },
        resume:  () => ( gap ? gap.resume() : tl?.resume() ),
        destroy: () => {
            looping = false;
            gap?.cancel();
            tl?.cancel();
            clearProps( [ ...paths, marker ].filter( Boolean ) );
        },
    };
}

// ── Gradient Sweep ───────────────────────────────────────────────────────────

/**
 * The gradient is 200% wide and repeats (see frontend.css), so moving it by its
 * own width returns to exactly where it started: the loop has no seam.
 */
function gradient( el, cfg ) {
    const node = el.querySelector( '.weeline-animated-text__gradient' );
    if ( ! node ) return null;

    const tween = to( node, {
        backgroundPosition: { from: '0% 50%', to: 'rtl' === cfg.direction ? '200% 50%' : '-200% 50%' },
        duration:           cfg.duration ?? 3,
        ease:               'linear',
        loop:               cfg.loop ? true : 0,
        autoplay:           false,
    } );

    return {
        looping: cfg.loop,
        start:   () => tween.restart(),
        replay:  () => tween.restart(),
        pause:   () => tween.pause(),
        resume:  () => tween.resume(),
        destroy: () => {
            tween.cancel();
            node.style.removeProperty( 'background-position' );
        },
    };
}

const EFFECTS = { typewriter, rotate, split, highlight, gradient };

// ── Triggers ─────────────────────────────────────────────────────────────────

function wire( el, cfg, record ) {
    const { fx } = record;

    const begin = ( replay ) => {
        if ( record.started && ! replay ) return;

        record.delayed?.cancel();
        record.delayed = wait( record.started ? 0 : ( cfg.delay ?? 0 ), () => {
            if ( record.started ) fx.replay();
            else fx.start();
            record.started = true;

            // Started while out of view (On Page Load, below the fold).
            if ( record.visible && ! record.visible.isActive ) fx.pause();
        } );
    };

    if ( 'hover' === cfg.trigger ) {
        const enter = () => {
            if ( ! record.started ) {
                record.started = true;
                fx.start();
            } else if ( fx.looping ) {
                fx.resume();
            } else {
                fx.replay();
            }
        };
        const leave = () => { if ( fx.looping ) fx.pause(); };

        el.addEventListener( 'mouseenter', enter );
        el.addEventListener( 'mouseleave', leave );
        record.cleanup.push( () => {
            el.removeEventListener( 'mouseenter', enter );
            el.removeEventListener( 'mouseleave', leave );
        } );
        return;
    }

    // Loops rest while scrolled away; nobody is watching them.
    if ( fx.looping ) {
        record.visible = scene( {
            trigger:  el,
            start:    'top bottom',
            end:      'bottom top',
            onToggle: ( self ) => {
                if ( ! record.started ) return;
                if ( self.isActive ) fx.resume();
                else fx.pause();
            },
        } );
    }

    if ( 'load' === cfg.trigger ) {
        record.raf = requestAnimationFrame( () => begin( false ) );
        return;
    }

    record.st = scene( {
        trigger:     el,
        start:       `top ${ 100 - ( cfg.offset ?? 10 ) }%`,
        once:        ! cfg.repeat,
        onEnter:     () => begin( !! cfg.repeat ),
        // Replay = Every Time: also when it comes back into view from below.
        onEnterBack: cfg.repeat ? () => begin( true ) : undefined,
    } );
}

export function init( root = document ) {
    const scope = root === document ? document : root;
    const nodes = scope.querySelectorAll( '[data-weeline-animated-text]' );
    if ( ! nodes.length ) return;

    const still = prefersReducedMotion();

    nodes.forEach( ( el ) => {
        if ( registry.has( el ) ) return;

        // Reduced motion: the markup already IS the finished, still headline.
        if ( still ) return;

        // One widget that throws must not stop the ones after it.
        try {
            const cfg = parseModuleAttr( el.getAttribute( 'data-weeline-animated-text' ) );
            const fx  = EFFECTS[ cfg.effect ]?.( el, cfg );
            if ( ! fx ) return;

            const record = { fx, cleanup: [], started: false, delayed: null, st: null, visible: null, raf: 0 };
            registry.set( el, record );
            wire( el, cfg, record );
        } catch ( error ) {
            console.error( 'Weeline: the "animated text" motion failed', error );
        }
    } );
}

export function destroy( root = document ) {
    const scope = root === document ? document : root;

    registry.forEach( ( record, el ) => {
        if ( document !== scope && scope !== el && ! scope.contains?.( el ) ) return;

        cancelAnimationFrame( record.raf );
        record.delayed?.cancel();
        record.st?.kill();
        record.visible?.kill();
        record.cleanup.forEach( ( fn ) => fn() );
        record.fx.destroy();
        registry.delete( el );
    } );
}
