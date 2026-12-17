/**
 * Canvas nodes and the Elementor elements they belong to.
 *
 * A classic element's node is its wrapper, which carries `data-id`. A V4
 * (atomic) widget's wrapper in the editor is `display: contents` — it draws
 * nothing, so motion on it would not show. Its motion goes on the element
 * inside, the one the page animates (`data-interaction-id`, which has no
 * `data-id`). A V4 element that holds others is its own node.
 */

/**
 * The node an element's motion is written on, for its canvas wrapper.
 *
 * @param {Element} el The element's wrapper (Elementor's view element).
 * @return {Element}
 */
export function motionNode( el ) {
	if ( ! el?.hasAttribute || el.hasAttribute( 'data-interaction-id' ) || ! el.hasAttribute( 'data-atomic' ) ) return el;
	return el.querySelector( ':scope > [data-interaction-id]' ) || el;
}

/**
 * The Elementor element id of a canvas node: its own `data-id`, or, for the
 * motion node of a V4 widget, its wrapper's.
 *
 * @param {Element} node
 * @return {string}
 */
export function elementId( node ) {
	const own = node?.getAttribute?.( 'data-id' );
	if ( own ) return own;
	if ( ! node?.hasAttribute?.( 'data-interaction-id' ) ) return '';
	const wrapper = node.parentElement;
	return wrapper?.hasAttribute?.( 'data-atomic' ) ? wrapper.getAttribute( 'data-id' ) || '' : '';
}
