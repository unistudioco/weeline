/**
 * Small helpers the Timeline dock shares.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 36-163 (el, fmt, round) and 315-337 (invalid).
 */

/**
 * A DOM node: its class and attributes in one call. `text` sets the text.
 *
 * @param {string}                 tag
 * @param {string}                 [cls]
 * @param {Record<string, string>} [attrs]
 * @return {HTMLElement}
 */
export function el( tag, cls, attrs ) {
	const node = document.createElement( tag );
	if ( cls ) node.className = cls;
	if ( attrs ) {
		Object.keys( attrs ).forEach( ( key ) => {
			if ( 'text' === key ) node.textContent = attrs[ key ];
			else node.setAttribute( key, attrs[ key ] );
		} );
	}
	return node;
}

/** Seconds as the dock shows them: 1.25 */
export const fmt = ( t ) => ( Math.round( t * 100 ) / 100 ).toFixed( 2 );

/** Seconds without trailing zeros: 1.5, 2 */
export const trim = ( t ) => fmt( t ).replace( /\.?0+$/, '' );

/** To the millisecond: what the dock keeps and writes. */
export const round = ( t ) => Math.round( t * 1000 ) / 1000;

/**
 * A time the dock computed and never a number: nothing is written. A NaN once
 * saved feeds every later drag (a Sequence Position of "NaN" reads as no
 * time at all), so it must never reach the settings.
 *
 * @param {*} value
 * @return {boolean}
 */
export function invalid( value ) {
	return ( 'number' === typeof value && ! Number.isFinite( value ) ) || 'NaN' === value || 'Infinity' === value || '-Infinity' === value;
}
