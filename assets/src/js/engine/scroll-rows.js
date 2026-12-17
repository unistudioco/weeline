/**
 * Scroll Effects rows an extension adds (Weeline Pro: 3D rotate, colour
 * filters, clip reveal), kept apart from engine/scroll-effects.js so the
 * public API can take them on every page while that module still loads only
 * where Scroll Effects run.
 *
 * A row: name => {
 *   dirs:      [ 'in', 'out', … ]           its directions (the first is the default)
 *   step:      12                           its whole swing per speed step, in its unit
 *   value:     ( dir, amount, q ) => number its value at its own progress q (0..1),
 *                                           amount its whole swing
 *   transform: 'rotateX'                    a transform it drives, or
 *   filter:    'grayscale'                  a CSS filter function, or
 *   style:     ( dir, v ) => { clipPath: `inset(${ v } 0 0 0)` }
 *                                           styles that read its value v (a custom property)
 *   unit:      'deg'                        the value's unit
 *   perspective: 800                        px of depth in front of a 3D turn
 *                                           (rotateX / rotateY), written first
 *                                           in the element's transform
 * }
 * The row also needs its controls (PHP: the `weeline_scroll_effects_rows`
 * filter); with no definition here an element's row of that name is ignored.
 */

/** The free rows' names: an extension cannot take them. */
const FREE = [ 'y', 'x', 'fade', 'blur', 'rot', 'scale', 'skew' ];

export const extraRows = new Map();

/**
 * Add rows. A name the free rows use, a name that is not a short lowercase
 * word, or a row that drives nothing, is ignored.
 *
 * @param {Object} rows name => definition.
 */
export function extendRows( rows ) {
    Object.entries( rows || {} ).forEach( ( [ name, def ] ) => {
        if ( FREE.includes( name ) || ! /^[a-z][a-z0-9]{0,11}$/.test( name ) || ! def || 'function' !== typeof def.value ) return;
        const dirs = Array.isArray( def.dirs ) ? def.dirs.filter( ( d ) => 'string' === typeof d ) : [];
        const transform = 'string' === typeof def.transform && /^(translate[XYZ]|rotate[XYZ]?|scale[XYZ]?|skew[XY]?|perspective)$/.test( def.transform ) ? def.transform : '';
        const filter = 'string' === typeof def.filter && /^(blur|brightness|contrast|grayscale|hue-rotate|invert|saturate|sepia)$/.test( def.filter ) ? def.filter : '';
        const style = 'function' === typeof def.style ? def.style : null;
        if ( ! dirs.length || ( ! transform && ! filter && ! style ) ) return;
        const depth = Number( def.perspective );
        extraRows.set( name, {
            dirs,
            step: Number( def.step ) || 1,
            value: def.value,
            transform,
            filter,
            style,
            unit: 'string' === typeof def.unit ? def.unit : '',
            perspective: transform && Number.isFinite( depth ) && depth >= 100 && depth <= 5000 ? depth : 0,
        } );
    } );
}
