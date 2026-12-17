/**
 * Then Loop on the motion kit (G2, slice 3): `data-weeline-loop` outside
 * Timelines. A Timeline's loops play on its own clock and move with it:
 * addLoopToTimeline() below, used by motion/timelines.js.
 *
 * What one cycle is lives in motion/loop-presets.js; this file builds it and
 * decides when it plays. Same behaviour as the earlier engine's initLoops():
 * - first play waits for the element's own entrance to land, so the loop sets
 *   off from where the element rests (or `after` seconds when it has none);
 * - plays only while on screen (from 'top 85%' with an entrance, else 'top
 *   bottom', to 'bottom top'), so a page of floating shapes costs nothing once
 *   they have scrolled away;
 * - 'hover': from the top on every hover, back to rest on leave;
 *   'hover-pause': pauses while hovered;
 * - waits for the page intro when its entrance does (`intro`);
 * - off for reduced motion (at 100× speed a loop would flicker).
 *
 * A cycle repeats `count` times (else forever) with `gap` seconds of rest;
 * Organic re-draws its values every cycle (and varies the pace).
 */
import { timeline, to, set, scene, after as afterTime, whenMedia, whenIntro, prefersReducedMotion, ease, easeFunction } from '../kit/index.js';
import { parseMotionAttr } from './dsl.js';
import { queryScoped, killTransition, eachSafely } from './dom.js';
import { RENAME } from './props.js';
import { S, REST, opacityOf, shimmerBand, loopSpec, loopTargets, loopStart, random } from './loop-presets.js';

const LOOP = '[data-weeline-loop]';
const CHILD = '[data-weeline-motion], [data-weeline-split], [data-weeline-keys]';
// A Draw-only child's loop is its Timeline's too (engine/timeline-draw.js);
// from the parent up, so a Timeline with a Draw of its own keeps its loop.
const inTimeline = ( el ) => ( el.matches( CHILD ) && !! el.closest( '[data-weeline-timeline]' ) )
    || ( el.matches( '[data-weeline-draw]' ) && !! el.parentElement?.closest( '[data-weeline-timeline]' ) );
const noHover = () => window.matchMedia( '(hover: none)' ).matches;

const kitProp = ( p ) => RENAME[ p ] || p;

/** Rest values for `props`, in the kit's names (opacity: the element's own). */
function restOf( target, props ) {
    const rest = {};
    props.forEach( ( p ) => { rest[ kitProp( p ) ] = 'opacity' === p ? opacityOf( target ) : REST[ p ]; } );
    return rest;
}

/**
 * A value as it should be on this cycle: the stated one, or with Organic a
 * random 70–115 % of its distance from rest, drawn again every cycle.
 * Opacity is relative to the element's own: a preset states a factor of it,
 * Custom the opacity itself, `null` means back to it.
 */
function valueOf( prop, value, { organic, custom } ) {
    const vary = ( rest, v ) => ( organic ? rest + ( v - rest ) * random( 0.7, 1.15 ) : v );
    if ( 'opacity' === prop ) {
        return ( target ) => {
            const base = opacityOf( target );
            if ( null === value ) return base;
            return vary( base, custom ? value : value * base );
        };
    }
    const rest = REST[ prop ] ?? 0;
    if ( ! organic || value === rest ) return value;
    return () => vary( rest, value );
}

/**
 * One loop on one target: a timeline exactly one cycle long per round,
 * repeating `runs` times (Infinity: forever). Paused: the caller nests it.
 *
 * @param {Element} target
 * @param {Object}  spec       loopSpec().
 * @param {Object}  [options]
 * @param {number}  [options.runs]
 * @param {boolean} [options.paceFree] Organic may vary the pace too.
 * @return {{ tl: Object, settle: ( duration: number ) => ?Object, stop: () => void }}
 */
export function buildLoop( target, spec, { runs = spec.runs, paceFree = false } = {} ) {
    const tl = timeline( {
        autoplay: false,
        loop: Number.isFinite( runs ) ? Math.max( 0, runs - 1 ) : true,
        loopDelay: spec.gap,
        onLoop: spec.organic ? ( self ) => {
            self.refresh(); // Organic: new values every cycle
            if ( paceFree ) self.speed = random( 0.85, 1.15 );
        } : undefined,
    } );

    const drawn = {};
    if ( spec.origin ) drawn.transformOrigin = spec.origin;
    if ( spec.perspective ) drawn.perspective = 600;
    if ( Object.keys( drawn ).length ) tl.set( target, drawn, 0 );

    let band = null;
    if ( 'shimmer' === spec.type ) {
        band = shimmerBand( target, spec.amount );
        tl.add( band, { x: [ `${ -100 * spec.dir }%`, `${ 100 * spec.dir }%` ], duration: spec.cycle, ease: ease( 'power1.inOut' ) }, 0 );
    } else {
        const seen = new Set();
        spec.segments.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] ).forEach( ( [ at, length, vars, curve ] ) => {
            const params = { duration: length * spec.cycle, ease: ease( curve || S ) };
            Object.keys( vars ).forEach( ( prop ) => {
                const value = valueOf( prop, vars[ prop ], spec );
                // Each property's first move starts from rest, stated:
                // otherwise wherever the entrance had got to would be the start.
                params[ kitProp( prop ) ] = ! seen.has( prop ) && prop in REST ? { from: REST[ prop ], to: value } : value;
                seen.add( prop );
            } );
            tl.add( target, params, at * spec.cycle );
        } );
    }

    // Exactly one cycle per round, however early the motion ends (Shake moves
    // in the first third): the rest of the cycle is stillness.
    tl.call( () => {}, spec.cycle );

    return {
        tl,
        // Back to rest, smoothly ('hover', on leave).
        settle( duration ) {
            if ( band ) {
                set( band, { x: `${ -100 * spec.dir }%` } );
                return null;
            }
            return spec.props.size ? to( target, { ...restOf( target, spec.props ), duration, ease: 'power2.out' } ) : null;
        },
        // Gone for good (editor re-render, media change): at rest, band removed.
        stop() {
            tl.cancel();
            if ( band ) {
                band.parentElement?.remove();
                return;
            }
            if ( spec.props.size ) set( target, restOf( target, spec.props ) );
            if ( drawn.transformOrigin ) target.style.removeProperty( 'transform-origin' );
        },
    };
}

/**
 * A Timeline child's loop, laid on the Timeline's own clock
 * (motion/timelines.js) — never on a nested timeline: the kit tells two
 * animations of one element apart by when they run on one clock, and a nested
 * timeline runs on its own, so its loop cancelled the element's entrance and
 * Out. On the one clock, the entrance hands over to the loop and an Out made
 * after it takes over from it.
 *
 * - Something stops it (`until`: its Out, or the round's end) or it has a
 *   count: laid out cycle by cycle, the move under `until` cut exactly there,
 *   so it never moves the element after its Out has taken it away.
 * - Nothing stops it (a Timeline that doesn't repeat, no Out, no count): one
 *   looping animation, each property's moves as its keyframes.
 *
 * @param {Object}  tl     The Timeline (kit timeline).
 * @param {Element} target
 * @param {Object}  spec   loopSpec().
 * @param {number}  start  When the first cycle starts.
 * @param {number}  until  Where it must stop (Infinity: nothing stops it).
 * @param {number}  runs   Cycles at most (Infinity: forever).
 * @return {{ end: number, stop: () => void }} end: where it stops (Infinity: never).
 */
export function addLoopToTimeline( tl, target, spec, start, until, runs ) {
    killTransition( target );

    const drawn = {};
    if ( spec.origin ) drawn.transformOrigin = spec.origin;
    if ( spec.perspective ) drawn.perspective = 600;
    if ( Object.keys( drawn ).length ) tl.set( target, drawn, start );

    const band = 'shimmer' === spec.type ? shimmerBand( target, spec.amount ) : null;
    const sweep = { x: { from: `${ -100 * spec.dir }%`, to: `${ 100 * spec.dir }%` } };
    const ordered = band ? [] : spec.segments.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
    const firstMove = ( prop, value ) => ( prop in REST ? { from: REST[ prop ], to: value } : value );
    let end = start;

    if ( ! Number.isFinite( until ) && ! Number.isFinite( runs ) ) {
        // Forever: one looping animation, exactly one cycle per round.
        const params = {};
        let moving = 0;
        if ( band ) {
            Object.assign( params, sweep, { duration: spec.cycle, ease: ease( 'power1.inOut' ) } );
            moving = spec.cycle;
        } else {
            const at = {};
            ordered.forEach( ( [ from, length, vars, curve ] ) => Object.keys( vars ).forEach( ( prop ) => {
                const key = kitProp( prop );
                const value = valueOf( prop, vars[ prop ], spec );
                const frame = { to: value, duration: length * spec.cycle, ease: ease( curve || S ) };
                const wait = from * spec.cycle - ( at[ key ] ?? 0 );
                if ( wait > 0 ) frame.delay = wait;
                if ( ! params[ key ] ) {
                    params[ key ] = [];
                    if ( prop in REST ) frame.from = REST[ prop ];
                }
                params[ key ].push( frame );
                at[ key ] = ( from + length ) * spec.cycle;
                moving = Math.max( moving, at[ key ] );
            } ) );
        }
        tl.add( band || target, {
            ...params,
            loop: true,
            loopDelay: spec.gap + Math.max( 0, spec.cycle - moving ),
            onLoop: spec.organic ? ( self ) => self.refresh() : undefined, // Organic: new values every cycle
        }, start );
        end = Infinity;
    } else {
        // One move, cut where the loop must stop: its ease runs only as far as
        // that moment would have reached.
        const move = ( el, params, at, duration, curve ) => {
            if ( at >= until ) return;
            let length = duration;
            let shape = ease( curve );
            if ( at + duration > until ) {
                length = until - at;
                const full = easeFunction( curve );
                const share = length / duration;
                shape = ( p ) => full( p * share );
            }
            tl.add( el, { ...params, duration: length, ease: shape }, at );
            end = Math.max( end, at + length );
        };
        const seen = new Set();
        const cycles = Number.isFinite( runs ) ? runs : Math.ceil( ( until - start + spec.gap ) / ( spec.cycle + spec.gap ) );
        for ( let c = 0; c < cycles; c++ ) {
            const from = start + c * ( spec.cycle + spec.gap );
            if ( from >= until ) break;
            if ( band ) {
                move( band, sweep, from, spec.cycle, 'power1.inOut' );
                continue;
            }
            ordered.forEach( ( [ at, length, vars, curve ] ) => {
                const params = {};
                Object.keys( vars ).forEach( ( prop ) => {
                    const value = valueOf( prop, vars[ prop ], spec ); // Organic: drawn for each move
                    // Each property's first move starts from rest, stated.
                    params[ kitProp( prop ) ] = seen.has( prop ) ? value : firstMove( prop, value );
                    seen.add( prop );
                } );
                move( target, params, from + at * spec.cycle, length * spec.cycle, curve || S );
            } );
        }
    }

    return {
        end,
        // Gone for good: at rest, band removed.
        stop() {
            if ( band ) {
                band.parentElement?.remove();
                return;
            }
            if ( spec.props.size ) set( target, restOf( target, spec.props ) );
            if ( drawn.transformOrigin ) target.style.removeProperty( 'transform-origin' );
        },
    };
}

function build( el, config, spec ) {
    const targets = loopTargets( el, spec );
    const master = timeline( { autoplay: false } );
    const loops = targets.map( ( target, i ) => {
        killTransition( target );
        const loop = buildLoop( target, spec, { paceFree: true } );
        master.sync( loop.tl, loopStart( spec, i ) );
        return loop;
    } );

    const after = Number( config.after ) || 0;
    let started = false;
    let pending = null;
    let visible = false;
    let hovered = false;
    let dead = false;
    let settling = [];
    let sc = null;

    const wanted = () => visible && ( 'hover-pause' !== spec.play || ! hovered );

    // First play: once the element's own entrance has landed, from where it rests.
    const begin = () => {
        if ( started ) {
            master.play();
            return;
        }
        started = true;
        // The entrance's player (motion/entrances.js, or a standalone
        // Keyframes element's in motion/timelines.js).
        const entrance = el._weelineEntrance;
        const running = entrance?.animation && ! entrance.animation.completed;
        if ( running ) {
            entrance.then( () => { if ( ! dead && wanted() ) master.play(); } );
        } else if ( entrance || ! after ) {
            master.play(); // nothing to wait for: start now, not a frame later
        } else {
            pending = afterTime( after, () => { if ( wanted() ) master.play(); } );
        }
    };
    const sync = () => ( wanted() ? begin() : master.pause() );

    const listeners = [];
    const bind = ( event, handler ) => {
        el.addEventListener( event, handler );
        listeners.push( [ event, handler ] );
    };
    if ( 'hover' === spec.play ) {
        bind( 'mouseenter', () => {
            hovered = true;
            if ( ! visible ) return;
            settling.forEach( ( a ) => a?.cancel() );
            master.restart();
        } );
        bind( 'mouseleave', () => {
            hovered = false;
            master.pause();
            settling = loops.map( ( loop ) => loop.settle( 0.35 ) );
        } );
    } else if ( 'hover-pause' === spec.play ) {
        bind( 'mouseenter', () => { hovered = true; sync(); } );
        bind( 'mouseleave', () => { hovered = false; sync(); } );
    }

    ( config.intro ? whenIntro() : Promise.resolve() ).then( () => {
        if ( dead ) return;
        sc = scene( {
            trigger: el,
            // With an entrance on the same element, start where it starts.
            start: after > 0 ? 'top 85%' : 'top bottom',
            end: 'bottom top',
            onToggle: ( self ) => {
                visible = self.isActive;
                if ( 'hover' === spec.play ) {
                    if ( ! visible ) master.pause();
                    return;
                }
                sync();
            },
        } );
        visible = sc.isActive;
        if ( 'hover' !== spec.play ) sync();
    } );

    el._weelineLoop = master;
    el._weelineLoopHalt = () => loops.forEach( ( loop ) => loop.stop() );

    return () => {
        dead = true;
        pending?.();
        sc?.kill();
        listeners.forEach( ( [ event, handler ] ) => el.removeEventListener( event, handler ) );
        master.cancel();
        loops.forEach( ( loop ) => loop.stop() );
        delete el._weelineLoop;
        delete el._weelineLoopHalt;
    };
}

/**
 * Start every Then Loop in `root` that isn't part of a Timeline.
 *
 * @param {Document|Element} [root]
 */
export function initLoops( root = document ) {
    if ( prefersReducedMotion() ) return;
    eachSafely( queryScoped( root, LOOP ), 'loop', ( el ) => {
        if ( inTimeline( el ) || el._weelineLoopStop ) return;
        const config = parseMotionAttr( el.getAttribute( 'data-weeline-loop' ) );
        const spec = loopSpec( config );
        if ( ! spec ) return;
        if ( 'hover' === spec.play && noHover() ) return;
        el._weelineLoopStop = config.media
            ? whenMedia( String( config.media ), () => build( el, config, spec ) )
            : build( el, config, spec );
    } );
}

/** Tear down every standalone Then Loop in `root`. */
export function destroyLoops( root = document ) {
    queryScoped( root, LOOP ).forEach( ( el ) => {
        el._weelineLoopStop?.();
        delete el._weelineLoopStop;
    } );
}
