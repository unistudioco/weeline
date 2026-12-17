/**
 * Split Text: the one way Weeline splits text into pieces.
 *
 *     const split = splitText( el, { type: 'words', mask: 'lines' } );
 *     split.effect( ( pieces ) => to( pieces, { y: [ 40, 0 ], delay: stagger( 0.05 ) } ) );
 *     split.release();
 *
 * Async and effect-based, on purpose. Lines can only be measured once the web
 * fonts have loaded, and a split must be redone when the element changes width
 * (the text wraps differently). So instead of "split, then animate the pieces",
 * callers register an effect: it runs as soon as the split is ready, and again
 * after every re-split, on the fresh pieces. Anything the effect returns
 * (an animation, a scene, a cleanup function) is reverted before it re-runs.
 *
 * Weeline's rules kept from before:
 * - pieces carry `weeline-split-line` / `weeline-split-word` / `weeline-split-char`;
 * - a masked unit clips its content (`mask: 'lines'|'words'|'chars'`);
 * - characters are always grouped in their words, so text wraps exactly where
 *   it would unsplit (never mid-word);
 * - screen readers read the original text, not the pieces;
 * - Elementor re-renders a widget inside the same wrapper on every edit:
 *   release() puts the original HTML back only while the pieces are still the
 *   element's content, and leaves new content alone.
 */
import { splitText as animeSplit } from 'animejs';

const UNITS = [ 'lines', 'words', 'chars' ];

function revertResult( r ) {
    if ( ! r ) return;
    if ( 'function' === typeof r ) r();
    else if ( r.revert ) r.revert();
    else if ( r.kill ) r.kill();
    else if ( r.cancel ) r.cancel();
}

/**
 * @param {Element} el
 * @param {{ type: string, mask?: string }} options type: 'chars' | 'words' | 'lines' or a comma list.
 */
export function splitText( el, { type, mask } ) {
    const wanted = String( type ).split( ',' ).map( ( s ) => s.trim() ).filter( ( s ) => UNITS.includes( s ) );
    const clip = UNITS.includes( mask ) ? mask : null;
    if ( clip && ! wanted.includes( clip ) ) wanted.push( clip );
    // Characters always sit inside their words, so a word never breaks mid-word.
    if ( wanted.includes( 'chars' ) && ! wanted.includes( 'words' ) ) wanted.push( 'words' );

    const html = el.innerHTML;
    const params = { accessible: true };
    UNITS.forEach( ( unit ) => {
        if ( ! wanted.includes( unit ) ) return;
        params[ unit ] = { class: `weeline-split-${ unit.slice( 0, -1 ) }`, ...( clip === unit ? { wrap: 'clip' } : {} ) };
    } );

    const splitter = animeSplit( el, params );
    const finest = UNITS.slice().reverse().find( ( u ) => String( type ).includes( u ) ) || wanted[ 0 ];
    let released = false;

    return {
        /** The pieces to animate: the finest unit asked for (current split). */
        pieces: () => splitter[ finest ] || [],
        lines: () => splitter.lines,
        words: () => splitter.words,
        chars: () => splitter.chars,

        /**
         * Run `fn( pieces, split )` once the split is ready and after every
         * re-split. What it returns is reverted before the next run.
         */
        effect( fn ) {
            // Anime reverts what an effect returns (an animation, or a cleanup
            // function) before running it again after a re-split.
            splitter.addEffect( () => {
                const result = fn( splitter[ finest ] || [], this );
                return result && 'function' !== typeof result && ! result.revert ? () => revertResult( result ) : result;
            } );
            return this;
        },

        /** Whether the pieces are still the element's content (false after an Elementor re-render). */
        isCurrent: () => ! released && el.contains( ( splitter.lines[ 0 ] || splitter.words[ 0 ] || splitter.chars[ 0 ] ) ?? null ),

        /** Undo the split: original text back if it's still ours, otherwise just stop. */
        release() {
            if ( released ) return;
            const current = this.isCurrent();
            released = true;
            if ( current ) splitter.revert();
            else splitter.effectsCleanups?.forEach( ( c ) => c?.() );
        },

        /** Give a clone of the element its original, unsplit content. */
        unsplitCopy( copy ) {
            copy.innerHTML = html;
        },
    };
}
