/**
 * The motion map: motion for elements whose markup Weeline cannot write.
 *
 * Elementor's V4 (atomic) elements — widgets and containers alike — render
 * from Twig templates and ignore attributes added at render time (checked on
 * Elementor 4.4.2: `Has_Element_Template` empties before_render() for the
 * containers; widgets never read the wrapper). Every one of them prints
 * `data-interaction-id`, though. So PHP prints their motion once, as
 *
 *   <script type="application/json" id="weeline-map">
 *     { "<interaction id>": { "data-weeline-motion": "…", "data-weeline-loop": "…" } }
 *   </script>
 *
 * and hydrateMap() writes those attributes onto every element with that id
 * before the engine runs — so every runtime reads one kind of input, whatever
 * printed it. Every match gets them. An element inside a component instance
 * shares its `data-interaction-id` with the same element in every other
 * instance, so PHP keys it `p:<its id in this instance>` and gives its tag
 * that id as `data-weeline-id` (Elementor\Atomic\Module::mark()).
 *
 * Only `data-weeline-*` attributes are written, and of `class` only Weeline's
 * own (`weeline-reveal-hidden`…), added to the element's; anything else in the
 * map is ignored. An attribute the element already has is kept.
 */

const MAP_ID = 'weeline-map';
const NAME = /^data-weeline-[a-z0-9-]+$/;
const CLASS = /^weeline-[a-z0-9-]+$/;

/**
 * Write the map's attributes onto their elements, once per map.
 *
 * @param {Document|Element} [root] Where to look for the elements.
 * @return {number} How many elements received motion.
 */
export function hydrateMap( root = document ) {
    const script = document.getElementById( MAP_ID );
    if ( ! script || script._weelineHydrated ) return 0;

    let map;
    try {
        map = JSON.parse( script.textContent || '{}' );
    } catch {
        return 0;
    }
    if ( ! map || 'object' !== typeof map ) return 0;

    let count = 0;
    Object.entries( map ).forEach( ( [ id, attrs ] ) => {
        if ( ! attrs || 'object' !== typeof attrs ) return;
        // `p:<id>`: an element inside a component instance, keyed by its id in that instance.
        const selector = id.startsWith( 'p:' )
            ? `[data-weeline-id="${ CSS.escape( id.slice( 2 ) ) }"]`
            : `[data-interaction-id="${ CSS.escape( id ) }"]`;
        root.querySelectorAll( selector ).forEach( ( el ) => {
            Object.entries( attrs ).forEach( ( [ name, value ] ) => {
                if ( 'class' === name ) el.classList.add( ...String( value ).split( /\s+/ ).filter( ( c ) => CLASS.test( c ) ) );
                else if ( NAME.test( name ) && ! el.hasAttribute( name ) ) el.setAttribute( name, String( value ) );
            } );
            count++;
        } );
    } );

    script._weelineHydrated = true;
    return count;
}
