/**
 * The Motion attribute language: `data-weeline-*` values written by PHP
 * (EntranceTab, InteractionTab, ScrollTab, Dsl) → config objects.
 *
 * Engine-independent; moved verbatim from modules/motion-engine.js (G2), where
 * it was parseMotionAttr().
 */

// Converts an attribute string into a config object. Handles nested objects
// ({y: -16, opacity: 0}), arrays, and semicolon-separated top-level keys.
export function parseMotionAttr( attrString ) {
    if ( ! attrString ) return {};

    attrString = attrString.trim().replace( /;$/, '' );

    function parseValue( val ) {
        val = val.trim();
        if ( val.startsWith( '{' ) && val.endsWith( '}' ) ) {
            return parseObjectString( val );
        } else if ( val.startsWith( '[' ) && val.endsWith( ']' ) ) {
            return parseArrayString( val );
        } else if ( val === 'true' ) {
            return true;
        } else if ( val === 'false' ) {
            return false;
        }
        const numVal      = parseFloat( val );
        const strippedVal = val.replace( /^['"]|['"]$/g, '' );
        if ( ! isNaN( numVal ) && ! val.includes( '%' ) && ! val.includes( ' ' ) && ! val.includes( 'px' ) && strippedVal == numVal ) {
            return numVal;
        }
        return strippedVal;
    }

    function parseArrayString( str ) {
        const inner = str.slice( 1, -1 );
        let depth = 0, inString = false, stringChar = null, currentItem = '';
        const items = [];
        for ( let j = 0; j < inner.length; j++ ) {
            const c = inner[ j ];
            if ( c === "'" || c === '"' ) {
                if ( ! inString ) { inString = true; stringChar = c; }
                else if ( stringChar === c ) { inString = false; stringChar = null; }
            }
            if ( ! inString && ( c === '{' || c === '[' ) ) depth++;
            if ( ! inString && ( c === '}' || c === ']' ) ) depth--;
            if ( ! inString && c === ',' && depth === 0 ) {
                if ( currentItem.trim() ) items.push( parseValue( currentItem ) );
                currentItem = '';
            } else {
                currentItem += c;
            }
        }
        if ( currentItem.trim() ) items.push( parseValue( currentItem ) );
        return items;
    }

    function parseObjectString( str ) {
        if ( ! str.startsWith( '{' ) || ! str.endsWith( '}' ) ) str = `{${ str }}`;
        const obj = {};
        const inner = str.slice( 1, -1 );
        let depth = 0, inString = false, stringChar = null, currentPair = '';
        const pairs = [];
        for ( let j = 0; j < inner.length; j++ ) {
            const c = inner[ j ];
            if ( c === "'" || c === '"' ) {
                if ( ! inString ) { inString = true; stringChar = c; }
                else if ( stringChar === c ) { inString = false; stringChar = null; }
            }
            if ( ! inString && ( c === '{' || c === '[' ) ) depth++;
            if ( ! inString && ( c === '}' || c === ']' ) ) depth--;
            if ( ! inString && c === ',' && depth === 0 ) { pairs.push( currentPair ); currentPair = ''; }
            else currentPair += c;
        }
        if ( currentPair ) pairs.push( currentPair );

        pairs.forEach( ( pair ) => {
            const idx = pair.indexOf( ':' );
            if ( idx === -1 ) return;
            obj[ pair.slice( 0, idx ).trim() ] = parseValue( pair.slice( idx + 1 ).trim() );
        } );
        return obj;
    }

    if ( attrString.startsWith( '{' ) && attrString.endsWith( '}' ) ) return parseObjectString( attrString );
    if ( attrString.startsWith( '[' ) && attrString.endsWith( ']' ) ) return parseArrayString( attrString );

    const config = {};
    const parts = [];
    let current = '', depth = 0, inString = false, stringChar = null;
    for ( let i = 0; i < attrString.length; i++ ) {
        const char = attrString[ i ];
        if ( char === "'" || char === '"' ) {
            if ( ! inString ) { inString = true; stringChar = char; }
            else if ( stringChar === char ) { inString = false; stringChar = null; }
        }
        if ( ! inString && ( char === '{' || char === '[' ) ) depth++;
        if ( ! inString && ( char === '}' || char === ']' ) ) depth--;
        if ( ! inString && char === ';' && depth === 0 ) { parts.push( current ); current = ''; }
        else current += char;
    }
    if ( current ) parts.push( current );

    parts.forEach( ( part ) => {
        const idx = part.indexOf( ':' );
        if ( idx === -1 ) return;
        config[ part.slice( 0, idx ).trim() ] = parseValue( part.slice( idx + 1 ).trim() );
    } );

    return config;
}

/**
 * Parse a flat `key: value; key2: value2` attribute into a config object —
 * the simpler form the Mouse and Scroll Speed effects use (`data-weeline-mouse`,
 * `data-weeline-velocity-skew`). Quotes are dropped, `true` / `false` and numbers
 * are read as such, and anything else stays a string, so an unquoted selector
 * (`tiltDepth: .layer`) arrives whole.
 *
 * Moved verbatim from the earlier runtime loader, where it was
 * parseModuleAttr().
 *
 * @param {string} str
 * @return {Object}
 */
export function parseModuleAttr( str ) {
    const config = {};
    if ( ! str ) return config;
    str.split( ';' ).forEach( ( part ) => {
        const idx = part.indexOf( ':' );
        if ( idx === -1 ) return;
        const key = part.slice( 0, idx ).trim();
        const val = part.slice( idx + 1 ).trim().replace( /['"]/g, '' );
        if ( val === 'true' ) config[ key ] = true;
        else if ( val === 'false' ) config[ key ] = false;
        else if ( ! isNaN( val ) && val !== '' ) config[ key ] = parseFloat( val );
        else config[ key ] = val;
    } );
    return config;
}
