/**
 * Timelines on the motion kit.
 *
 * `data-weeline-timeline`: a container whose children's entrances play on one
 * clock:
 * - each child starts at its Sequence Position, or right after the child
 *   before it ends, its Delay then being the gap;
 * - a child's Then Loop runs from its arrival until the round ends, so a
 *   repeat rewinds it with everything else (addTimelineLoop());
 * - Repeat / Yoyo / Repeat Delay, plus Hold (the finished round stays) and
 *   Fade (the whole Timeline fades out at the end of a round);
 * - started on load, or When Visible (every time or the first time);
 * - everything on the Timeline's ONE clock: the kit tells two animations of
 *   one element apart by when they run on one clock, so a nested timeline
 *   (its own clock) would cancel them;
 * - a sequence that keeps going stops costing anything while out of sight;
 * - reduced motion: by the Timeline's Reduced Motion setting (`reduced`):
 *   at once (the default: plays once at the reduced speed, so everything is
 *   simply in place, no loops); 'fade' (the same order and timing at its own
 *   speed, every move reduced to its opacity, no loops); 'play' (as designed).
 *
 * Delay: it applies whenever the Timeline starts from the beginning on its
 * own — on load, each time When Visible starts it — and never for a trigger
 * that answers the pointer (`immediate`, below).
 *
 * Extensions (Weeline Pro) add to a Timeline through extendTimelines() —
 * never by changing this file:
 *   child( ctx, el )             lay out a child this file does not know
 *                                (Keyframes); return true when it did
 *   claims( el )                 a child the extension lays out itself: it is
 *                                not split here
 *   row( ctx, el, row, info )    after a child's row: more moves on it (clips),
 *                                its leave (Animation Out); may return the time
 *                                it is gone, which ends its Then Loop there
 *   render( tl )                 on every render of the Timeline
 *   finish( ctx )                after the loops are added (the Outs, last)
 *   triggers: { name: { immediate, start( api ) } }   how it starts (hover,
 *                                click, scroll, after the page intro)
 *   selector                     more children to collect (`[data-weeline-keys]`)
 *   nests( el )                  true: the Timeline `el`, inside another
 *                                Timeline, is that Timeline's child. It is
 *                                built first (deepest first), never starts
 *                                itself (no trigger, no Delay: the parent
 *                                places it) and is handed to the parent's
 *                                child() like any child; one no child()
 *                                takes is left out of the parent's sequence.
 *                                With no extension saying so, a Timeline
 *                                inside another plays on its own, by its own
 *                                trigger, as before. The row it pushes for
 *                                one carries `nested: true`: the dock labels
 *                                it a Timeline and never drags it.
 *   order                       when its child() is asked, low first (default
 *                                50); SVG Draw's (engine/timeline-draw.js, free)
 *                                is 90, so a child another extension lays out
 *                                stays that extension's
 *   claimed( ctx, el, row )      after another extension's child() took `el`
 *                                and pushed `row` for it: add to that row, as
 *                                row() does for a free entrance's (SVG Draw
 *                                lays out a Keyframes child's Draw, Q-080)
 * With no extension for a trigger — Pro switched off — a Timeline starts on
 * load, so nothing stays in its start pose, unseen.
 *
 * SVG Draw is such an extension, registered by engine/index.js: a child's
 * Draw plays on the Timeline's clock (D-54), and its row gets `draw` /
 * `drawEase`; a child with only a Draw has a row with `in: null`.
 *
 * The Timeline dock reads `_weelineTimeline` (kit/handle.js, the dock's eight
 * methods) and `_weelineTimelineMap` (what plays when), redrawing on
 * `weeline:timeline-built`, and holds the Timeline still with `_weelineDockHold`.
 */
import { timeline, set, scene, splitText, whenMedia, whenIntro, prefersReducedMotion, atOwnSpeed, timelineHandle } from '../kit/index.js';
import { parseMotionAttr } from './dsl.js';
import { queryScoped, resolveTarget, killTransition, splitTarget, eachSafely, dimOf, dimRest, undimHeld } from './dom.js';
import { entranceParams, clearPose, handBackNone } from './props.js';
import { watchShown } from './shown.js';
import { addLoopToTimeline } from './loop.js';
import { loopSpec, loopTargets, loopStart, loopFit } from './loop-presets.js';
import { createPlayer } from './player.js';
import { expectArrival, inPlace } from './arrivals.js';

/** Registered extensions, in the order they were added. */
const extensions = [];

/**
 * Add to every Timeline built from now on (see the top of this file).
 *
 * @param {Object} extension
 */
export function extendTimelines( extension ) {
    if ( extension && ! extensions.includes( extension ) ) extensions.push( extension );
}

/** The extensions in the order their child() is asked: by `order`, then as registered. */
const byOrder = () => extensions
    .map( ( x, i ) => [ x, i ] )
    .sort( ( a, b ) => ( ( a[ 0 ].order ?? 50 ) - ( b[ 0 ].order ?? 50 ) ) || ( a[ 1 ] - b[ 1 ] ) )
    .map( ( [ x ] ) => x );

const TIMELINE = '[data-weeline-timeline]';

const views = new WeakMap();

/**
 * A built Timeline's rows, read-only: each child's start and end in
 * seconds on the Timeline's own clock, and its length. Null when `el` is
 * not a started Timeline. A copy: changing it changes nothing.
 *
 * @api Used by Weeline Pro; keep the shape (a change is announced in the changelog).
 *
 * @param {Element} el A Timeline element.
 * @return {{ duration: number, rows: Array<{ el: Element, start: number, end: number }>, labels: Object }|null}
 */
export function timelineMapOf( el ) {
    const map = el?.matches?.( TIMELINE ) ? el._weelineTimelineMap : null;
    if ( ! map ) return null;
    const rows = ( map.rows || [] )
        .map( ( row ) => {
            const span = row.in || row.draw || null;
            return span ? { el: row.el, start: Number( span[ 0 ] ), end: Number( span[ 1 ] ) } : null;
        } )
        .filter( ( row ) => row && Number.isFinite( row.start ) && Number.isFinite( row.end ) );
    return { duration: map.round, rows, labels: {} };
}

/**
 * The player of the Timeline an element is, or sits in (the nearest), as a
 * small stable view: seek( t ), play(), pause(), and currentTime, duration
 * and paused to read. Null when there is none (not a Timeline, not started,
 * or torn down). The same view for the same player, so it can be kept; after
 * a teardown and a new start, ask again. For an extension that rebuilds a
 * Timeline and puts it back where it was (Weeline Pro), without reaching
 * into the element.
 *
 * @param {Element} el A Timeline element, or an element inside one.
 * @return {{ seek: Function, play: Function, pause: Function, currentTime: number, duration: number, paused: boolean }|null}
 */
export function timelinePlayerOf( el ) {
    let at = el?.closest?.( TIMELINE ) || null;
    while ( at && ! at._weelineTimelinePlayer ) at = at.parentElement?.closest( TIMELINE ) || null;
    const player = at?._weelineTimelinePlayer;
    if ( ! player ) return null;
    if ( ! views.has( player ) ) {
        const view = Object.freeze( {
            seek( t ) { player.seek( Math.max( 0, Number( t ) || 0 ) ); return view; },
            play() { player.play(); return view; },
            pause() { player.pause(); return view; },
            get currentTime() { return player.currentTime; },
            get duration() { return player.duration; },
            get paused() { return player.paused; },
        } );
        views.set( player, view );
    }
    return views.get( player );
}
const CHILD = '[data-weeline-motion], [data-weeline-split]';
const childSelector = () => [ CHILD, ...extensions.map( ( x ) => x.selector ).filter( Boolean ) ].join( ', ' );

/** The Timeline an element sits in, not counting the element itself. */
const parentTimeline = ( el ) => el?.parentElement?.closest( TIMELINE ) || null;

/** Whether an extension plays this Timeline as a child of the Timeline it sits in (`nests`). */
const nested = ( el ) => !! parentTimeline( el ) && extensions.some( ( x ) => {
    try {
        return true === x.nests?.( el );
    } catch ( e ) {
        return false;
    }
} );
const claimed = ( el ) => extensions.some( ( x ) => x.claims?.( el ) );
const triggerOf = ( name ) => {
    for ( const x of extensions ) {
        const t = x.triggers?.[ name ];
        if ( t && 'function' === typeof t.start ) return t;
    }
    return null;
};

/** The last row laid out for an element, or null. */
const rowOf = ( rows, el ) => {
    for ( let i = rows.length - 1; i >= 0; i-- ) if ( rows[ i ].el === el ) return rows[ i ];
    return null;
};

const positioned = ( value ) => undefined !== value && null !== value && '' !== value;
const asArray = ( targets ) => ( Array.isArray( targets ) ? targets : [ targets ] );

const splitType = ( config ) => {
    const type = config.splitType || config.type;
    return 'split' === type || ! type ? 'words,lines' : type;
};

/** The `from` side of every property that states one. */
function startPoseOf( params ) {
    const pose = {};
    Object.entries( params ).forEach( ( [ k, v ] ) => {
        if ( v && 'object' === typeof v && 'from' in v ) pose[ k ] = v.from;
    } );
    return pose;
}

/** Each target's delay, in seconds (a staggered delay is a function of it). */
function delaysOf( params, targets ) {
    const n = targets.length;
    return 'function' === typeof params.delay
        ? targets.map( ( t, i ) => Number( params.delay( t, i, n ) ) || 0 )
        : [ Number( params.delay ) || 0 ];
}

/** What a move keeps under Reduced Motion "Fade only": its timing and its opacity. */
const FADE_KEEPS = new Set( [ 'opacity', 'duration', 'ease', 'delay', 'onRender', 'onUpdate', 'onComplete', 'composition' ] );

/**
 * Reduce a move to its opacity, in place. A move with no opacity of its own
 * (a clip reveal) fades `fallback` instead, so it still shows its turn.
 */
function opacityOnly( params, fallback ) {
    Object.keys( params ).forEach( ( k ) => { if ( ! FADE_KEEPS.has( k ) ) delete params[ k ]; } );
    if ( ! ( 'opacity' in params ) ) params.opacity = fallback;
    return params;
}

/**
 * A Timeline child's Then Loop, on the Timeline's clock, from `from` (when
 * the element has arrived) until:
 *   it leaves (`gone`)         the time it has, the last cycle cut short under
 *                              its Out — a loop longer than the time the
 *                              element is on screen still plays
 *   it stays to the round end  whole cycles, so it rests before the repeat
 *                              rewinds it; when not even one fits, it plays
 *                              until the round ends, like a leaving element
 *   nothing ends it            forever
 *
 * @return {?{ endless: boolean, start: number, end: number, stop: () => void }}
 */
function addTimelineLoop( tl, el, from, gone, roundEnd ) {
    const spec = loopSpec( parseMotionAttr( el.getAttribute( 'data-weeline-loop' ) ) );
    if ( ! spec ) return null;

    const leaves = Number.isFinite( gone );
    const until = Math.min( gone, roundEnd );

    let first = Infinity;
    let last = -Infinity;
    const stops = [];

    loopTargets( el, spec ).forEach( ( target, i ) => {
        const start = from + loopStart( spec, i );
        let runs = spec.runs;
        let stopAt = until;

        if ( Number.isFinite( until ) ) {
            const whole = loopFit( spec, start, until );
            if ( ! leaves && whole >= 1 ) {
                runs = whole; // whole cycles: it rests before the repeat rewinds it
                stopAt = Infinity;
            } else if ( until <= start ) {
                return;
            }
            // Otherwise it fills the time it has, the last cycle cut short.
        }

        const loop = addLoopToTimeline( tl, target, spec, start, stopAt, runs );
        stops.push( loop.stop );
        first = Math.min( first, start );
        last = Math.max( last, loop.end );
    } );

    if ( ! stops.length ) return null;
    return { endless: ! Number.isFinite( last ), start: first, end: last, stop: () => stops.forEach( ( stop ) => stop() ) };
}

/**
 * Lay out one Timeline's children on a fresh kit timeline.
 *
 * Built in three passes, because the kit decides between two animations of
 * the same element by when they run and the order they were made: the
 * entrances (and what extensions lay out with them), then the loops (from
 * where the entrance lands), then the extensions' last pass (Pro's Outs: made
 * last, an Out takes over from wherever the element is, including a loop
 * whose last cycle it cuts short).
 *
 * @return {{ tl: Object, rows: Array, moved: Map, content: number, round: number, endless: boolean, undo: Function[] }}
 */
function layout( timelineEl, children, splits, o ) {
    const renders = extensions.map( ( x ) => x.render ).filter( Boolean );
    const tl = timeline( {
        autoplay: false,
        loop: o.repeat < 0 ? true : o.repeat,
        alternate: o.yoyo,
        loopDelay: o.repeat ? o.repeatDelay : 0,
        delay: o.delay,
        onRender: renders.length ? ( self ) => renders.forEach( ( render ) => render( self ) ) : undefined,
    } );
    const undo = [];
    // A layout that fails part way has already posed some children: put them
    // back, so a broken Timeline leaves its content as the page has it.
    try {
        return layoutOnto( tl, undo, timelineEl, children, splits, o );
    } catch ( error ) {
        tl.revert();
        undo.forEach( ( fn ) => fn() );
        throw error;
    }
}

/** The three passes of layout(), onto the kit timeline it made. */
function layoutOnto( tl, undo, timelineEl, children, splits, o ) {
    const rows = [];
    // What each of this file's own rows moves (an extension's: its element).
    const moved = new Map();
    const loops = [];
    let anchor = 0; // where the last thing laid out ends (as before: '>')
    let content = 0;
    const reach = ( end ) => {
        anchor = end;
        content = Math.max( content, end );
    };
    // What an extension works with: this Timeline as it is being laid out.
    const ctx = {
        tl, o, rows, loops, undo, timelineEl, splits,
        get anchor() { return anchor; },
        get content() { return content; },
        set content( value ) { content = value; },
        reach,
        positioned,
        delaysOf,
        startPoseOf,
        opacityOnly,
    };

    // ── 1. Entrances ────────────────────────────────────────────────────────
    const asked = byOrder();
    children.forEach( ( child ) => {
        const by = asked.find( ( x ) => x.child?.( ctx, child ) );
        if ( by ) {
            const row = rowOf( rows, child );
            if ( row ) asked.forEach( ( x ) => x !== by && x.claimed?.( ctx, child, row ) );
            return;
        }
        // A nested Timeline is laid out by the extension that nests it, or not at all.
        if ( child.matches( TIMELINE ) ) return;

        const isSplit = child.hasAttribute( 'data-weeline-split' );
        const config = parseMotionAttr( child.getAttribute( isSplit ? 'data-weeline-split' : 'data-weeline-motion' ) );
        // Turned off on this device: at rest, no row (Q-080; it played anyway before).
        if ( gatedOff( config ) ) return;
        const targets = asArray( isSplit ? splits.get( child ).pieces() : resolveTarget( child, config, false ) );
        // Split text waiting for fonts has no pieces yet; the layout runs again
        // once it splits. Until then it is kept out of sight, as the page held
        // it: the hold may be lifted before the fonts are here, and the text
        // would show finished before its turn. A dimmed entrance (Dim In)
        // waits dim instead. Not where reduced motion plays the Timeline at
        // once (the text was never held there), but a fade from nothing hides
        // even a dimmed one.
        if ( ! targets.length ) {
            if ( isSplit && ( ! o.reduce || o.fadeOnly ) ) {
                const dim = o.fadeOnly ? '' : dimOf( child );
                const [ prop, value ] = dim ? [ 'opacity', dim ] : [ 'visibility', 'hidden' ];
                child.style.setProperty( prop, value );
                undo.push( () => child.style.removeProperty( prop ) );
            }
            return;
        }

        killTransition( targets );
        clearPose( targets );

        // Positioned: its Delay still applies after the Position. Otherwise
        // the Delay is the gap after the child before.
        const placed = positioned( config.position );
        const start = placed ? Number( config.position ) || 0 : anchor + ( Number( config.delay ) || 0 );
        const { params, drawing } = entranceParams( placed ? config : { ...config, delay: 0 }, child );
        delete params.autoplay;
        dimRest( child, targets, params );
        undimHeld( child, targets );
        if ( o.fadeOnly ) opacityOnly( params, { from: 0, to: 1 } );
        else if ( Object.keys( drawing ).length ) set( targets, drawing );
        const handBack = handBackNone( params, targets );
        if ( handBack ) params.onRender = handBack;
        tl.add( targets, params, start );
        // Its start pose shows from now, not from its turn: an element waiting
        // for its place in the sequence is still off-stage, never at rest.
        const startPose = startPoseOf( params );
        if ( Object.keys( startPose ).length ) set( targets, startPose );

        const delays = delaysOf( params, targets );
        const row = {
            el: child,
            split: isSplit,
            stagger: false,
            in: [ start + Math.min( ...delays ), start + Math.max( ...delays ) + params.duration ],
            out: null,
            loop: null,
        };

        // Staggered pieces: how many, how far apart, how long each — the dock
        // draws them inside the bar.
        const each = config.stagger ?? config.to?.stagger ?? config.from?.stagger;
        if ( undefined !== each && null !== each ) {
            const gap = Number( each ) || 0;
            row.stagger = true;
            row.pieces = {
                n: targets.length,
                each: gap,
                dur: Math.max( 0, ( row.in[ 1 ] - row.in[ 0 ] ) - gap * Math.max( 0, targets.length - 1 ) ),
                from: config.staggerFrom ?? config.to?.staggerFrom ?? config.from?.staggerFrom ?? 'start',
                ease: config.staggerEase ?? config.to?.staggerEase ?? config.from?.staggerEase ?? '',
                // Each piece's own start after the first, in page order: what
                // the stagger really gives, a range, a grid or jitter included
                // (Pro's Stagger Studio, Q-151), for the dock to draw.
                starts: delays.map( ( d ) => d - Math.min( ...delays ) ),
            };
            // A range has no gap of its own: the pieces' starts set it.
            if ( targets.length > 1 && Array.isArray( config.staggerRange ) ) {
                const last = Math.max( ...row.pieces.starts );
                row.pieces.each = last / ( targets.length - 1 );
                row.pieces.dur = Math.max( 0, ( row.in[ 1 ] - row.in[ 0 ] ) - last );
            }
        }
        rows.push( row );
        moved.set( row, targets );
        reach( row.in[ 1 ] );

        // Extensions: more moves on this row, and when it leaves.
        const arrived = row.in[ 1 ];
        const info = { targets, config, arrived, owned: new Set( Object.keys( startPose ).concat( Object.keys( params ) ) ) };
        let gone = Infinity;
        extensions.forEach( ( x ) => {
            const until = x.row?.( ctx, child, row, info );
            if ( Number.isFinite( until ) ) gone = Math.min( gone, until );
        } );
        if ( child.hasAttribute( 'data-weeline-loop' ) ) loops.push( { el: child, from: arrived, gone, row } );
    } );

    // The round's end: the last child in place, then the Hold, then the fade.
    // Loops keep moving through the Hold (a Repeat Delay stands still).
    const repeats = 0 !== o.repeat;
    let round = content;
    if ( repeats && ( o.hold > 0 || o.fade > 0 ) ) {
        const end = content + o.hold;
        if ( o.fade > 0 ) {
            // The wrapper's resting opacity, read once, before Weeline wrote
            // any: a rebuild during the Hold or the fade (an edit, a re-split)
            // must not take the fade's leftover for it (N-17).
            if ( ! ( '_weelineRestOpacity' in timelineEl ) ) timelineEl._weelineRestOpacity = timelineEl.style.opacity;
            timelineEl.style.opacity = timelineEl._weelineRestOpacity;
            const own = Number( getComputedStyle( timelineEl ).opacity );
            const rest = Number.isFinite( own ) ? own : 1;
            // The round starts at rest, so a seek to before the fade (a new
            // round, the dock's scrub) never shows it part faded.
            tl.set( timelineEl, { opacity: rest }, 0 );
            tl.add( timelineEl, { opacity: { from: rest, to: 0 }, duration: o.fade, ease: 'power1.in' }, end );
            undo.push( () => {
                timelineEl.style.opacity = timelineEl._weelineRestOpacity;
                delete timelineEl._weelineRestOpacity;
            } );
        } else {
            tl.call( () => {}, end );
        }
        round = end + o.fade;
    }

    // ── 2. Loops ────────────────────────────────────────────────────────────
    let endless = false;
    if ( ! o.reduce ) {
        loops.forEach( ( { el, from, gone, row } ) => {
            const loop = addTimelineLoop( tl, el, from, gone, repeats ? round : Infinity );
            if ( ! loop ) return;
            row.loop = [ loop.start, loop.end ];
            undo.push( loop.stop );
            if ( loop.endless ) endless = true;
        } );
    }

    // ── 3. Extensions, last (an Out takes over from wherever the element is) ─
    extensions.forEach( ( x ) => x.finish?.( ctx ) );

    return { tl, rows, moved, content, round, endless, undo };
}

/**
 * Build one Timeline: lay it out, start it, keep it rebuilt on a re-split.
 *
 * @return {() => void} Teardown.
 */
/** A Timeline's own children: what it lays out (a nested Timeline counts once, as one). */
function childrenOf( timelineEl ) {
    return Array.from( timelineEl.querySelectorAll( `${ childSelector() }, ${ TIMELINE }` ) )
        .filter( ( child ) => ( child.matches( TIMELINE ) ? nested( child ) && parentTimeline( child ) === timelineEl : child.closest( TIMELINE ) === timelineEl ) );
}

// The attributes a child's own device gate (`media:`, Turn off on mobile) is read from.
const GATED = [ 'data-weeline-motion', 'data-weeline-split', 'data-weeline-draw' ];

/** The device gates of a Timeline's children, each once. */
function childGates( timelineEl ) {
    const gates = new Set();
    childrenOf( timelineEl ).forEach( ( child ) => GATED.forEach( ( name ) => {
        const media = child.hasAttribute( name ) && parseMotionAttr( child.getAttribute( name ) ).media;
        if ( media ) gates.add( String( media ) );
    } ) );
    return [ ...gates ];
}

/**
 * Whether a child's own Appear is off on this device: its `media:` does not
 * match. It is left at rest, as a standalone entrance is; the Timeline is
 * laid out again when the gate flips (initTimelines()).
 */
function gatedOff( config ) {
    return !! config.media && !! window.matchMedia && ! window.matchMedia( String( config.media ) ).matches;
}

function build( timelineEl, base ) {
    // Reduced motion: at once (the default), 'fade' or 'play' (see the top).
    const mode = prefersReducedMotion() ? ( { fade: 'fade', play: 'play' }[ base.reduced ] || 'once' ) : 'full';
    const reduce = 'once' === mode || 'fade' === mode;
    // How it starts: `scroll`, `visible` and `intro` are flags in its value;
    // the pointer triggers travel in `on:` ('hover', 'click'), so the
    // element's Interaction tab keeps `data-weeline-trigger` to itself. Free plays
    // 'load' and 'visible'; any other trigger comes from an extension, and
    // without one the Timeline starts on load.
    // A nested Timeline has no trigger: the Timeline it sits in plays it.
    const inside = nested( timelineEl );
    const named = base.scroll ? 'scroll' : ( base.visible ? 'visible' : ( base.on || ( base.intro ? 'intro' : 'load' ) ) );
    const custom = inside || 'load' === named || 'visible' === named ? null : triggerOf( named );
    const trigger = inside ? 'parent' : ( custom ? named : ( 'visible' === named ? 'visible' : 'load' ) );
    const o = {
        reduce,
        repeat: reduce ? 0 : Number( base.repeat ) || 0,
        yoyo: ! reduce && !! base.yoyo,
        repeatDelay: Math.max( 0, Number( base.repeatDelay ) || 0 ),
        hold: reduce ? 0 : Math.max( 0, Number( base.hold ) || 0 ),
        fade: reduce || base.yoyo ? 0 : Math.max( 0, Number( base.fade ) || 0 ),
        delay: inside || custom?.immediate ? 0 : Math.max( 0, Number( base.delay ) || 0 ),
        fadeOnly: 'fade' === mode,
    };
    const repeats = 0 !== o.repeat;

    const children = childrenOf( timelineEl );

    const splits = new Map();
    children.filter( ( c ) => c.hasAttribute( 'data-weeline-split' ) && ! claimed( c ) ).forEach( ( child ) => {
        const config = parseMotionAttr( child.getAttribute( 'data-weeline-split' ) );
        // Off on this device: its text stays whole.
        if ( gatedOff( config ) ) return;
        splits.set( child, splitText( splitTarget( child ), { type: splitType( config ), mask: config.mask } ) );
    } );

    // Reduced motion, at once: playing is jumping to the end, so no start pose
    // is on the page for a frame (the hold does not cover a Timeline there).
    const player = createPlayer( { settles: 'once' === mode } );
    let built = null;

    let handle = null;
    const publish = () => {
        handle = timelineHandle( built.tl );
        timelineEl._weelineTimelinePlayer = player;
        timelineEl._weelineTimeline = handle;
        // What plays when, for the editor's Timeline dock — read, never written back.
        timelineEl._weelineTimelineMap = {
            tl: handle,
            rows: built.rows,
            repeat: o.repeat,
            repeatDelay: o.repeatDelay,
            content: built.content,
            hold: repeats ? o.hold : 0,
            fade: repeats ? o.fade : 0,
            round: repeats ? built.round : built.content,
            // A Then Loop that never ends: the timeline itself never finishes.
            endless: built.endless,
            trigger,
        };
        // The dock redraws on this rather than polling for a new map.
        timelineEl.dispatchEvent( new CustomEvent( 'weeline:timeline-built', { bubbles: true } ) );
    };

    // Fade only / Play as designed: at its own speed, not the reduced one.
    let ownSpeed = null;
    const make = () => {
        built = layout( timelineEl, children, splits, o );
        if ( 'fade' === mode || 'play' === mode ) ownSpeed = atOwnSpeed( built.tl );
        player.attach( built.tl );
        publish();
        // A nested Timeline's row moves nothing itself: its children say so.
        const { tl, rows, moved, undo } = built;
        rows.filter( ( row ) => row.in && ! row.nested ).forEach( ( row ) => {
            undo.push( expectArrival( moved.get( row ) || row.el, () => inPlace( row, tl.iterationCurrentTime ) ) );
        } );
    };
    const unmake = () => {
        player.snapshot();
        ownSpeed?.();
        ownSpeed = null;
        handle?.release();
        built.tl.revert();
        built.undo.forEach( ( fn ) => fn() );
    };
    try {
        make();
    } catch ( error ) {
        splits.forEach( ( split ) => split.release() );
        throw error;
    }

    // A re-split (fonts arriving, a width change) lays the Timeline out again
    // on the fresh pieces, from where it was.
    let pending = 0;
    let first = true;
    splits.forEach( ( split ) => split.effect( () => {
        if ( first ) return;
        cancelAnimationFrame( pending );
        pending = requestAnimationFrame( () => {
            unmake();
            make();
        } );
    } ) );
    first = false;

    const anim = () => built.tl;
    let dead = false;
    let stopWatching = null;
    const listeners = [];
    const bind = ( event, handler ) => {
        timelineEl.addEventListener( event, handler );
        listeners.push( [ event, handler ] );
    };

    if ( inside ) {
        // Played by the Timeline it sits in: it waits in its start pose.
    } else if ( custom ) {
        // An extension's trigger (hover, click, scroll, after the intro).
        const stop = custom.start( { el: timelineEl, base, player, anim, bind, scene, whenIntro, isDead: () => dead } );
        if ( 'function' === typeof stop ) listeners.push( [ null, stop ] );
    } else if ( 'visible' === trigger ) {
        // Every time: rewound while out of sight, so it never shows its last
        // pose for a frame before starting over. First time only: stopped
        // where it was, and carried on from there.
        const once = 'first' === base.replay;
        let played = false;
        whenIntro().then( () => {
            if ( dead ) return;
            stopWatching = watchShown( timelineEl, ( state ) => {
                if ( timelineEl._weelineDockHold ) return;
                if ( 'shown' === state ) {
                    if ( once && played ) player.resume();
                    else player.restart();
                    played = true;
                } else if ( 'hidden' === state || ( 'gone' === state && once ) ) {
                    player.pause();
                } else if ( 'gone' === state ) {
                    player.pause().seek( 0 );
                }
            } );
        } );
    } else {
        player.play();
    }

    if ( ! inside && 'visible' !== trigger && ( repeats || built.endless ) ) {
        // Whatever started it, a sequence that keeps going stops costing
        // anything while it cannot be seen.
        let held = false;
        stopWatching = watchShown( timelineEl, ( state ) => {
            if ( timelineEl._weelineDockHold ) return;
            const tl = anim();
            if ( 'gone' === state || 'hidden' === state ) {
                if ( ! tl.paused && ! tl.completed ) {
                    player.pause();
                    held = true;
                }
            } else if ( held ) {
                player.resume();
                held = false;
            }
        } );
    }

    return () => {
        dead = true;
        cancelAnimationFrame( pending );
        stopWatching?.();
        listeners.forEach( ( [ event, handler ] ) => ( event ? timelineEl.removeEventListener( event, handler ) : handler() ) );
        ownSpeed?.();
        handle?.release();
        player.detach();
        built.tl.revert();
        built.undo.forEach( ( fn ) => fn() );
        splits.forEach( ( split ) => split.release() );
        delete timelineEl._weelineTimelinePlayer;
        delete timelineEl._weelineTimeline;
        delete timelineEl._weelineTimelineMap;
    };
}

/**
 * Start every Timeline in `root`.
 *
 * @param {Document|Element} [root]
 */
export function initTimelines( root = document ) {
    // A nested Timeline first, the deepest first (the page lists a Timeline
    // before what is inside it): its parent lays it out with its length known.
    const all = queryScoped( root, TIMELINE );
    const inner = all.filter( nested ).reverse();
    eachSafely( inner.concat( all.filter( ( el ) => ! inner.includes( el ) ) ), 'timeline', ( timelineEl ) => {
        if ( timelineEl._weelineTimelineStop ) return;
        const base = parseMotionAttr( timelineEl.getAttribute( 'data-weeline-timeline' ) );
        const start = rebuildOnFlip( childGates( timelineEl ), () => build( timelineEl, base ) );
        timelineEl._weelineTimelineStop = base.media ? whenMedia( String( base.media ), start ) : start();
    } );
}

/**
 * Start with `start()` (which returns its teardown), and start again each
 * time one of the children's device gates flips: a child turned off on this
 * device is laid out again when it turns back on, and the other way round.
 *
 * @param {string[]} gates Media queries.
 * @param {() => Function} start
 * @return {() => Function} Start; returns the teardown, listeners included.
 */
function rebuildOnFlip( gates, start ) {
    if ( ! gates.length || ! window.matchMedia ) return start;
    return () => {
        let stop = start();
        const lists = gates.map( ( q ) => window.matchMedia( q ) );
        const flip = () => {
            stop?.();
            stop = start();
        };
        lists.forEach( ( list ) => list.addEventListener?.( 'change', flip ) );
        return () => {
            lists.forEach( ( list ) => list.removeEventListener?.( 'change', flip ) );
            stop?.();
        };
    };
}

/** Tear down every Timeline in `root`. */
export function destroyTimelines( root = document ) {
    queryScoped( root, TIMELINE ).forEach( ( el ) => {
        el._weelineTimelineStop?.();
        delete el._weelineTimelineStop;
    } );
}
