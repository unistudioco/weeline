/**
 * The Timeline dock's view of a running timeline: exactly the eight methods
 * The Timeline dock calls on `node._weelineTimeline` (time, paused,
 * progress, play, pause, isActive, timeScale, restart), each a getter when
 * called without an argument and a setter with one, in seconds.
 *
 * The dock never touches the engine directly, so swapping the engine under it
 * changes nothing in the dock.
 *
 * time() reads the time within the current round of a repeating timeline,
 * which is what the dock's playhead shows; setting it seeks the first round.
 */

/**
 * @param {Object} tl An Anime timeline (or animation).
 * @return {Object}
 */
export function timelineHandle( tl ) {
    // Released when its timeline is reverted (a rebuild, a teardown): a
    // caller still holding it (the editor's dock) then moves nothing, so a
    // stale seek never writes the old tweens' values back onto the page.
    let alive = true;
    const handle = {
        raw: tl,
        release() {
            alive = false;
            return handle;
        },
        get released() { return ! alive; },
        time( t ) {
            if ( undefined === t ) return tl.iterationCurrentTime;
            if ( alive ) tl.seek( t );
            return handle;
        },
        paused( p ) {
            if ( undefined === p ) return tl.paused;
            if ( ! alive ) return handle;
            if ( p ) tl.pause();
            else tl.play();
            return handle;
        },
        progress( p ) {
            if ( undefined === p ) return tl.duration ? tl.currentTime / tl.duration : 0;
            if ( alive ) tl.seek( p * tl.duration );
            return handle;
        },
        play() {
            if ( alive ) tl.play();
            return handle;
        },
        pause( t ) {
            if ( ! alive ) return handle;
            tl.pause();
            if ( undefined !== t ) tl.seek( t );
            return handle;
        },
        isActive: () => ! tl.paused && tl.began && ! tl.completed,
        timeScale( s ) {
            if ( undefined === s ) return tl.speed;
            tl.speed = s;
            return handle;
        },
        restart() {
            if ( alive ) tl.restart();
            return handle;
        },
        duration: () => tl.duration,
    };
    return handle;
}
