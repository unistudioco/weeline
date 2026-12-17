/**
 * A row's spans, for the tools that act on whole elements.
 *
 * A row stands for its element by its In bar. A Timeline child with no In of
 * its own (only an SVG Draw: engine/timeline-draw.js) has no In bar; there
 * the first registered part that gives a span (`span( row )`, registry.js)
 * stands for the element instead: Previous / Next stop at it, align,
 * distribute, cascade, nudge and a group drag move it, Copy timing keeps it.
 */
import { partEntries } from './registry.js';

const isSpan = ( s ) => Array.isArray( s ) && 2 === s.length && Number.isFinite( s[ 0 ] ) && Number.isFinite( s[ 1 ] );

/** [ name, span ] for each part that has a span on this row. */
function partSpans( row ) {
	const out = [];
	partEntries().forEach( ( [ name, part ] ) => {
		try {
			const span = part.span?.( row );
			if ( isSpan( span ) ) out.push( [ name, span ] );
		} catch ( e ) {}
	} );
	return out;
}

/**
 * The bar that stands for the element: 'in', a part's name, or null.
 *
 * @param {Object} row A map row.
 * @return {?string}
 */
export function leadPart( row ) {
	if ( ! row ) return null;
	if ( isSpan( row.in ) ) return 'in';
	const first = partSpans( row )[ 0 ];
	return first ? first[ 0 ] : null;
}

/**
 * The span that stands for the element (see leadPart()), or null.
 *
 * @param {Object} row A map row.
 * @return {?number[]}
 */
export function leadOf( row ) {
	if ( ! row ) return null;
	if ( isSpan( row.in ) ) return row.in;
	const first = partSpans( row )[ 0 ];
	return first ? first[ 1 ] : null;
}

/**
 * From the earliest start to the latest end of the row's timed bars (its In
 * and every part's span): how long the element plays.
 *
 * @param {Object} row A map row.
 * @return {?number[]}
 */
export function wholeOf( row ) {
	const spans = partSpans( row ).map( ( [ , s ] ) => s );
	if ( isSpan( row?.in ) ) spans.unshift( row.in );
	if ( ! spans.length ) return null;
	return [ Math.min( ...spans.map( ( s ) => s[ 0 ] ) ), Math.max( ...spans.map( ( s ) => s[ 1 ] ) ) ];
}
