import { prefersReducedMotion } from '../kit/index.js';

/**
 * A player: one stable object for an animation that may be rebuilt.
 *
 * Split text re-splits when its element changes width (the text wraps
 * differently), and its animation is rebuilt on the fresh pieces. Everything
 * that drives the animation (a scroll scene, the page intro, Then Loop, a
 * carousel copy, the editor) holds this player instead, and the rebuilt
 * animation continues from exactly where the old one was, playing or paused.
 * So a re-split never replays an entrance or loses its place.
 *
 * A rebuild must revert the old animation BEFORE building the new one (a new
 * animation reads the element's current styles as its resting values), and a
 * reverted animation's time can't be trusted. So: snapshot(), revert, build,
 * attach(): attach() uses the snapshot when there is one.
 *
 * One that had ended stays ended, however long the new one is (text split by
 * lines joins once its font is here, and a narrower text has more lines): its
 * late pieces would wait in their start pose for a play that never comes.
 *
 * The kit's scroll scenes drive it like an animation: play, pause, reverse,
 * restart, seek, duration. Timelines and standalone Keyframes use one too, so
 * the keyframes rebuilder (motion-engine.js) puts them back where they were.
 *
 * `settles`: under reduced motion, playing jumps to the end (finish()). An
 * entrance is simply in place there, and playing it at the reduced speed would
 * leave its start pose on the page for a frame first.
 */
export function createPlayer( { settles = false } = {} ) {
    let anim = null;
    let playing = false;
    let time = 0;
    let saved = null;
    // finish() was called and nothing moved it since: attach() completes the new one.
    let ended = false;
    const waiting = [];

    const read = ( a ) => {
        // Nothing in it yet (all its text waits for fonts): it is over before it began.
        const empty = ! ( a.duration > 0 );
        return {
            t: a.currentTime,
            playing: empty ? playing : ! a.paused && ! a.completed,
            reversed: !! a.reversed,
            over: ! empty && ! a.reversed && a.currentTime >= a.duration,
        };
    };

    const player = {
        /** Remember where the current animation is, before it is reverted. */
        snapshot() {
            if ( anim ) saved = read( anim );
            return player;
        },

        /** Hand over a (new) animation, carrying the old one's time and state. */
        attach( next ) {
            const state = saved || ( anim ? read( anim ) : { t: time, playing, reversed: false } );
            saved = null;
            anim = next;
            if ( ended || state.over ) {
                anim.complete?.();
                waiting.splice( 0 ).forEach( ( fn ) => anim.then( fn ) );
                return player;
            }
            if ( state.t ) anim.seek( Math.min( state.t, anim.duration ) );
            if ( state.reversed ) anim.reverse();
            if ( state.playing ) anim.play();
            waiting.splice( 0 ).forEach( ( fn ) => anim.then( fn ) );
            return player;
        },
        get animation() { return anim; },

        /** Let go of the animation (reverted, torn down): from now on nothing moves. */
        detach() {
            anim = null;
            playing = false;
            saved = null;
            return player;
        },

        play() {
            if ( settles && prefersReducedMotion() ) return player.finish();
            playing = true;
            ended = false;
            anim?.play();
            return player;
        },
        /** Jump to the end and stop (see `settles`). */
        finish() {
            playing = false;
            ended = true;
            anim?.complete?.();
            return player;
        },
        pause() { playing = false; anim?.pause(); return player; },
        resume() { return player.play(); },
        reverse() { ended = false; anim?.reverse(); return player; },
        restart() {
            if ( settles && prefersReducedMotion() ) return player.finish();
            playing = true;
            ended = false;
            anim?.restart();
            return player;
        },
        seek( t ) { ended = false; time = t; anim?.seek( t ); return player; },
        get duration() { return anim ? anim.duration : 0; },
        get currentTime() { return anim ? anim.currentTime : time; },
        /** Whether it is standing still (not started, paused, or finished). */
        get paused() { return anim ? !! anim.paused || !! anim.completed : ! playing; },

        /** Run `fn` once the animation has finished (Then Loop waits on it). */
        then( fn ) {
            if ( anim ) anim.then( fn );
            else waiting.push( fn );
            return player;
        },
    };
    return player;
}
