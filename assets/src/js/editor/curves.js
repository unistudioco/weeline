/**
 * Easing curves for the panel's easing view: what each named easing is (as
 * CSS, from Support\Easing::CURVES, the same table the frontend uses), and
 * how to draw one. Pure functions, no DOM.
 *
 * Drawing only: the picture of the chosen easing is free, editing a curve is
 * Weeline Pro's (D-38).
 *
 * Ported from ns-framework assets/src/js/motion-editor/curves.js
 * (@62ac893), its drawing half.
 */

const table = () => window.weeline?.config?.easings || {};

/** The CSS of a named easing ('' is the control's default). */
export function cssOf( name, fallback = 'smooth' ) {
	const t = table();
	return t[ name || fallback ] || t[ fallback ] || 'cubic-bezier(0.22, 1, 0.36, 1)';
}

/** Four numbers from "0.22, 1, 0.36, 1" or "cubic-bezier(…)"; null when it is not one. */
function parseBezier( text ) {
	const m = String( text || '' ).match( /(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/ );
	if ( ! m ) return null;
	const p = m.slice( 1, 5 ).map( Number );
	if ( p.some( ( n ) => ! Number.isFinite( n ) ) || p[ 0 ] < 0 || p[ 0 ] > 1 || p[ 2 ] < 0 || p[ 2 ] > 1 ) return null;
	return p;
}

/** y for x on a cubic-bezier, by bisection on t (exact enough for drawing). */
function bezierAt( p, x ) {
	const [ x1, y1, x2, y2 ] = p;
	const bx = ( t ) => 3 * ( 1 - t ) * ( 1 - t ) * t * x1 + 3 * ( 1 - t ) * t * t * x2 + t * t * t;
	const by = ( t ) => 3 * ( 1 - t ) * ( 1 - t ) * t * y1 + 3 * ( 1 - t ) * t * t * y2 + t * t * t;
	let lo = 0;
	let hi = 1;
	for ( let i = 0; i < 30; i++ ) {
		const mid = ( lo + hi ) / 2;
		if ( bx( mid ) < x ) lo = mid;
		else hi = mid;
	}
	return by( ( lo + hi ) / 2 );
}

/** Points of a linear() easing: [ x, y ] pairs, positions filled in as CSS does. */
function linearStops( css ) {
	const body = css.slice( css.indexOf( '(' ) + 1, css.lastIndexOf( ')' ) );
	const stops = body.split( ',' ).map( ( part ) => {
		const [ v, at ] = part.trim().split( /\s+/ );
		return { y: Number( v ), x: undefined === at ? null : Number( at.replace( '%', '' ) ) / 100 };
	} );
	if ( null === stops[ 0 ].x ) stops[ 0 ].x = 0;
	if ( null === stops[ stops.length - 1 ].x ) stops[ stops.length - 1 ].x = 1;
	for ( let i = 1; i < stops.length; i++ ) {
		if ( null !== stops[ i ].x ) continue;
		let j = i;
		while ( null === stops[ j ].x ) j++;
		const from = stops[ i - 1 ].x;
		const step = ( stops[ j ].x - from ) / ( j - i + 1 );
		for ( let k = i; k < j; k++ ) stops[ k ].x = from + step * ( k - i + 1 );
	}
	return stops.map( ( s ) => [ s.x, s.y ] );
}

/**
 * The curve as [ x, y ] points from 0 to 1, for any easing the table holds.
 *
 * @param {string} css cubic-bezier(…), linear(…) or a keyword.
 * @param {number} [n] Samples for a bezier.
 */
export function sample( css, n = 48 ) {
	const text = String( css || '' );
	if ( text.startsWith( 'linear(' ) ) return linearStops( text );
	const p = parseBezier( text ) || ( 'linear' === text ? [ 0, 0, 1, 1 ] : [ 0.25, 0.1, 0.25, 1 ] );
	const out = [];
	for ( let i = 0; i <= n; i++ ) out.push( [ i / n, bezierAt( p, i / n ) ] );
	return out;
}

/**
 * An SVG path for the points, in a box `w` by `h` with `pad` round it; y
 * runs from `lo` to `hi` (room for overshoot).
 */
export function pathOf( points, w, h, pad = 16, lo = -0.25, hi = 1.25 ) {
	const X = ( x ) => pad + x * ( w - 2 * pad );
	const Y = ( y ) => h - pad - ( ( y - lo ) / ( hi - lo ) ) * ( h - 2 * pad );
	return points.map( ( [ x, y ], i ) => ( i ? 'L' : 'M' ) + X( x ).toFixed( 1 ) + ' ' + Y( y ).toFixed( 1 ) ).join( ' ' );
}

/** Graph coordinates of a value pair. */
export function toGraph( x, y, w, h, pad = 16, lo = -0.25, hi = 1.25 ) {
	return [ pad + x * ( w - 2 * pad ), h - pad - ( ( y - lo ) / ( hi - lo ) ) * ( h - 2 * pad ) ];
}
