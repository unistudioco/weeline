/**
 * Who is still on its way in: the elements an entrance moves, each with a way
 * to ask whether that entrance has brought it home yet.
 *
 * An entrance holds its element in a start pose until it plays, so a motion
 * built meanwhile on the same property reads that pose as the element's own
 * resting value, and later "goes back" to it (Q-163: a button with Pop and
 * Grow stayed at 60 % after its first hover). Entrances and Timelines say here
 * what they move; interactions ask before they read or move anything.
 */
const arrivals = new WeakMap();

// Times are compared after the engine's own rounding.
const NEARLY = 0.001;

/** Whether an animation stands at its end (played, jumped or scrubbed there). */
export const atEnd = ( anim ) => !! anim && anim.currentTime >= anim.duration - NEARLY;

/** Whether `time` is past a Timeline row's entrance, and before its leave. */
export const inPlace = ( row, time ) => time >= row.in[ 1 ] - NEARLY && ! ( Array.isArray( row.out ) && time > row.out[ 0 ] );

/**
 * Say that an entrance moves `targets`.
 *
 * @param {Element|Element[]} targets
 * @param {() => boolean}     home    Whether they are where the entrance leaves them, right now.
 * @return {() => void} Take it back (a rebuild, a teardown).
 */
export function expectArrival( targets, home ) {
    const list = [].concat( targets ).filter( Boolean );
    list.forEach( ( el ) => arrivals.set( el, home ) );
    return () => list.forEach( ( el ) => arrivals.get( el ) === home && arrivals.delete( el ) );
}

/** Whether an entrance moves `target`, finished or not. */
export const isEntering = ( target ) => arrivals.has( target );

/** Whether no entrance holds or moves any of `targets` right now. */
export const hasArrived = ( targets ) => [].concat( targets ).every( ( el ) => ! arrivals.has( el ) || arrivals.get( el )() );
