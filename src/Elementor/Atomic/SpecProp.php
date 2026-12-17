<?php
/**
 * Weeline — the stored `weeline` prop of a V4 atomic element.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor\Atomic;

use Elementor\Modules\AtomicWidgets\PropTypes\Base\Plain_Prop_Type;

defined( 'ABSPATH' ) || exit;

/**
 * The prop type of a V4 element's motion: its Motion Spec node, stored as is.
 *
 *   "weeline": { "$$type": "weeline-spec",
 *                "value": { "spec": 1, "entrance": { "type": "reveal", … } } }
 *
 * One source of truth for both kinds of element: on a classic element the
 * node maps to the `weeline_*` controls (Spec\Mapper); on a V4 element it is
 * stored here, and the front end maps it to the same settings at render
 * (Module::attributes_for()).
 *
 * Elementor cleans every atomic setting with its prop type when it saves, and
 * a value that fails validation makes the WHOLE save fail (checked on
 * Elementor 4.4.2: Has_Atomic_Base::parse_atomic_settings() throws). So this
 * type never refuses: sanitize_value() runs the Spec Validator and keeps what
 * it keeps; a value that is not a Spec at all becomes "no motion". Its own
 * type, not Elementor's String_Prop_Type, because that one runs
 * sanitize_text_field() over the text and would break a selector or a value
 * with `<` or `%`.
 *
 * A Timeline's children keep their own prop, so a stored node has no
 * `children`; nor `element`, which is the element itself.
 *
 * Loaded only when Elementor's atomic prop types exist (Module::is_supported()).
 */
final class SpecProp extends Plain_Prop_Type {

	/**
	 * The `$$type` of a stored value.
	 */
	public static function get_key(): string {
		return Module::PROP_TYPE;
	}

	/**
	 * A Spec node is an object; anything else is cleaned to one first.
	 *
	 * @param mixed $value The prop's value.
	 */
	protected function validate_value( $value ): bool {
		return is_array( $value );
	}

	/**
	 * The value through the Spec Validator: what it refuses is left out, what
	 * it can bring into line is.
	 *
	 * @param mixed $value The prop's value.
	 * @return array<string, mixed>
	 */
	protected function sanitize_value( $value ) {
		return Module::clean_node( $value );
	}
}
