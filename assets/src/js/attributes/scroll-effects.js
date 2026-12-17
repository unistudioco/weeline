/**
 * Scroll Effects' attribute, in JavaScript — src/Elementor/ScrollEffects.php
 * (rows(), props(), value()) for the editor canvas and the conflicts
 * explainer. Same input, same output: keep in step.
 *
 * The rows and the directions each offers come from PHP
 * (Vocabulary::export(): `scrollFxRows`), and the property each row drives
 * from `scrollFx`, so the two sides cannot drift apart on the tables.
 */
import { has, isNumeric, join, number, toFloat } from './php.js';

const DEFAULT_SPEED = 4;
const DEFAULT_SMOOTH = 2;

/** ScrollEffects::EDGES: the points of the element a range's end can measure. */
export const EDGES = { top: 0, center: 50, bottom: 100 };

/** ScrollEffects::ORIGINS' keys. */
const ORIGINS = [ 'top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right' ];

/** ScrollEffects::clamp_int(): a whole number inside a range. */
function clampInt( value, fallback, min, max ) {
	const n = isNumeric( value ) ? Math.sign( toFloat( value ) ) * Math.round( Math.abs( toFloat( value ) ) ) : fallback;
	return Math.max( min, Math.min( max, n ) );
}

/** ScrollEffects::point(): which point of the element an end measures. */
function point( s, key, fallback ) {
	const edge = s[ key + '_edge' ] ?? '';
	if ( 'custom' === edge ) return clampInt( s[ key + '_point' ] ?? '', fallback, 0, 100 );
	return 'string' === typeof edge && has( EDGES, edge ) ? EDGES[ edge ] : fallback;
}

/** ScrollEffects::ease(): a named easing, an extension's curve, or ''. */
export function easeOf( vocab, value ) {
	if ( 'string' !== typeof value || '' === value ) return '';
	if ( has( vocab.ease || {}, value ) ) return value;
	return /^(cubic-bezier|linear)\([0-9.,%\s-]{1,1500}\)$/.test( value ) ? value : '';
}

/**
 * The rows that are switched on, cleaned — ScrollEffects::rows().
 *
 * @param {Object} vocab Vocabulary::export().
 * @param {Object} s     The element's display settings.
 * @return {Object} row => { dir, speed, from, to, sp, ep, ease } (insertion order is the row order).
 */
export function rows( vocab, s ) {
	const out = {};
	if ( 'yes' !== ( s.weeline_scroll_fx ?? '' ) ) return out;

	Object.keys( vocab.scrollFxRows || {} ).forEach( ( row ) => {
		const key = 'weeline_sfx_' + row;
		if ( 'yes' !== ( s[ key ] ?? '' ) ) return;

		const directions = vocab.scrollFxRows[ row ];
		const dir = s[ key + '_dir' ] ?? '';
		const speed = s[ key + '_speed' ] ?? '';
		const startAt = s[ key + '_start_at' ] ?? '';
		const endAt = s[ key + '_end_at' ] ?? '';
		const legacy = ! isNumeric( startAt ) && ! isNumeric( endAt );
		const from = isNumeric( startAt ) ? 100 - clampInt( startAt, 100, 0, 100 ) : clampInt( s[ key + '_from' ] ?? '', 0, 0, 99 );
		let to = isNumeric( endAt ) ? 100 - clampInt( endAt, 0, 0, 100 ) : clampInt( s[ key + '_to' ] ?? '', 100, 1, 100 );
		if ( legacy && to <= from ) to = from + 1;

		out[ row ] = {
			dir: 'string' === typeof dir && directions.includes( dir ) ? dir : directions[ 0 ],
			speed: number( isNumeric( speed ) ? Math.max( 0, Math.min( 10, toFloat( speed ) ) ) : DEFAULT_SPEED ),
			from,
			to,
			sp: point( s, key + '_start', 0 ),
			ep: point( s, key + '_end', 100 ),
			ease: easeOf( vocab, s[ key + '_ease' ] ?? '' ),
		};
	} );

	return out;
}

/** The motion properties the switched-on rows drive — ScrollEffects::props(). */
export function props( vocab, s ) {
	const list = [];
	Object.keys( rows( vocab, s ) ).forEach( ( row ) => {
		const prop = has( vocab.scrollFx, row ) ? vocab.scrollFx[ row ] : '';
		if ( '' !== prop && ! list.includes( prop ) ) list.push( prop );
	} );
	return list;
}

/** The `data-weeline-scroll` value, or '' — ScrollEffects::value(). */
export function value( vocab, s, resolved ) {
	const off = resolved.off && 'object' === typeof resolved.off ? resolved.off : {};
	const lostRaw = resolved.skip?.scroll_fx ?? [];
	const lost = ( Array.isArray( lostRaw ) ? lostRaw : Object.values( lostRaw || {} ) ).map( String );

	if ( off.scroll_fx ) return '';

	const parts = [];
	const eases = [];
	const active = rows( vocab, s );

	Object.keys( active ).forEach( ( row ) => {
		if ( lost.includes( vocab.scrollFx[ row ] ) ) return;
		const r = active[ row ];
		let part = row + ': ' + r.dir + ' ' + r.speed + ' ' + r.from + ' ' + r.to;
		if ( 0 !== r.sp || 100 !== r.ep ) part += ' ' + r.sp + ' ' + r.ep;
		parts.push( part );
		if ( '' !== r.ease ) eases.push( 'ease-' + row + ': ' + r.ease );
	} );

	if ( ! parts.length ) return '';
	parts.push( ...eases );

	const smooth = s.weeline_sfx_smooth ?? '';
	if ( isNumeric( smooth ) && DEFAULT_SMOOTH !== clampInt( smooth, DEFAULT_SMOOTH, 0, 10 ) ) parts.push( 'smooth: ' + clampInt( smooth, DEFAULT_SMOOTH, 0, 10 ) );

	const origin = s.weeline_sfx_origin ?? '';
	if ( 'string' === typeof origin && ORIGINS.includes( origin ) ) parts.push( 'origin: ' + origin );

	if ( 'page' === ( s.weeline_sfx_relative ?? '' ) ) parts.push( 'relative: page' );

	return join( parts );
}
