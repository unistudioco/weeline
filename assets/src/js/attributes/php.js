/**
 * PHP's casts and Weeline's DSL helpers, for the code that rebuilds in
 * JavaScript what PHP writes at render (attributes/build.js).
 *
 * The attribute builders read settings with PHP's casts — `(float) ''` is 0,
 * `(int) '2.9'` is 2, `is_numeric( ' 4' )` is true — and format numbers with
 * Vocabulary::number(). Restating those once, here, is what lets the canvas
 * write byte for byte what the page gets (tests/editor/run.mjs, "Parity").
 *
 * Mirrors src/Elementor/Dsl.php and Vocabulary::number(): keep in step.
 */

const NUMERIC = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/;

/** PHP's is_numeric(). */
export function isNumeric( value ) {
	if ( 'number' === typeof value ) return Number.isFinite( value );
	return 'string' === typeof value && NUMERIC.test( value );
}

/** PHP's `(float)`: a string's leading number, else 0. */
export function toFloat( value ) {
	if ( 'number' === typeof value ) return Number.isFinite( value ) ? value : 0;
	if ( 'boolean' === typeof value ) return value ? 1 : 0;
	if ( 'string' === typeof value ) {
		const n = parseFloat( value );
		return Number.isFinite( n ) ? n : 0;
	}
	return 0;
}

/** PHP's `(int)`: truncated toward zero. */
export function toInt( value ) {
	return Math.trunc( toFloat( value ) ) || 0;
}

/** PHP's `(string)`: null and false are '', true is '1'. */
export function toText( value ) {
	if ( null === value || undefined === value || false === value ) return '';
	if ( true === value ) return '1';
	if ( 'object' === typeof value ) return Array.isArray( value ) ? 'Array' : '';
	return String( value );
}

/** PHP's trim(): only the characters it strips by default. */
export function trim( value ) {
	return toText( value ).replace( /^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '' );
}

/**
 * A number without float noise or a trailing ".0" — Vocabulary::number().
 * PHP's round() goes half away from zero.
 *
 * @param {number} value
 * @return {string}
 */
export function number( value ) {
	const n = toFloat( value );
	const rounded = Math.sign( n ) * Math.round( Math.abs( n ) * 10000 + 1e-9 ) / 10000;
	const text = rounded.toFixed( 4 ).replace( /0+$/, '' ).replace( /\.$/, '' );
	return '-0' === text ? '0' : text;
}

/** Strip the DSL's delimiters from free text — Dsl::safe(). */
export function safe( value ) {
	return toText( value ).replace( /['";]/g, '' );
}

/** A `key: value;` list from parts — Dsl::join(). */
export function join( parts ) {
	return parts.length ? parts.join( '; ' ) + ';' : '';
}

/** Append the device gate — Dsl::with_media(). */
export function withMedia( value, media ) {
	return '' === media ? value : value + " media: '" + media + "';";
}

/** Whether `key` is an own key of a table (a printed PHP array). */
export const has = ( table, key ) => !! table && Object.prototype.hasOwnProperty.call( table, key );
