/**
 * A blend between two CSS values, for code that writes its own frames (the
 * Fluid panel switch paints a card's colour, border and shadow from one
 * progress number).
 *
 * Numbers interpolate where they stand; colours are mixed by the browser
 * (`color-mix()` in sRGB), so a colour in any notation computed styles return
 * — rgb(), oklch(), color(srgb …) — blends with any other. Two values whose
 * shapes differ (a shadow of two layers and one of three) cannot blend, and
 * the end value is used throughout.
 */

const COLOR = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^)]*\)|#[0-9a-f]{3,8}\b|\btransparent\b/gi;
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

/** A value as its fixed text, its numbers and its colours (colours first: they hold numbers). */
function parts( value ) {
    const colors = [];
    const numbers = [];
    const shape = String( value )
        .replace( COLOR, ( c ) => {
            colors.push( c );
            return '\u0001';
        } )
        .replace( NUMBER, ( n ) => {
            numbers.push( parseFloat( n ) );
            return '\u0002';
        } );

    return { shape, numbers, colors };
}

/**
 * @param {string} from
 * @param {string} to
 * @return {( progress: number ) => string} The value at a progress from 0 to 1.
 */
export function blend( from, to ) {
    if ( from === to ) return () => to;

    const a = parts( from );
    const b = parts( to );

    if ( a.shape !== b.shape ) return () => to;

    return ( progress ) => {
        if ( progress <= 0 ) return from;
        if ( progress >= 1 ) return to;

        let n = 0;
        let c = 0;
        const pct = Math.round( progress * 10000 ) / 100;

        return a.shape.replace( /[\u0001\u0002]/g, ( mark ) => {
            if ( '\u0001' === mark ) {
                const i = c++;
                return a.colors[ i ] === b.colors[ i ] ? b.colors[ i ] : `color-mix(in srgb, ${ a.colors[ i ] }, ${ b.colors[ i ] } ${ pct }%)`;
            }
            const i = n++;
            return String( a.numbers[ i ] + ( b.numbers[ i ] - a.numbers[ i ] ) * progress );
        } );
    };
}
