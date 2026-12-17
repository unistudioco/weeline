<?php
/**
 * Weeline — which motion keeps a property when two want it.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

defined( 'ABSPATH' ) || exit;

/**
 * One rule for every combination the three tabs allow.
 *
 * Two tweens cannot drive the same property on the same element at the
 * same time — one overwrites the other every frame and the result looks
 * broken. Anything else composes. So when two layers want one property at
 * once, the higher one keeps it and the lower one is skipped (only that
 * property, where the layer drives several):
 *
 *   pin (Sticky)
 *     › Mouse (Magnetic › Mouse Track › 3D Tilt)
 *     › Hover / Click
 *     › Loop
 *     › Velocity Skew
 *
 * A pin takes the element's whole transform. The Entrance plays FIRST, before
 * any interaction or loop starts, so it only meets what holds a property for
 * good: the pin and Scroll Effects. It skips just the property they own — a
 * Transparency row skips the entrance's fade, its rise still plays (D-44).
 *
 * Motion aimed at child nodes never clashes: a Target Selector or Stagger
 * moves the children, Split Text moves its words.
 *
 * Extensions add their own layers through the `weeline_conflict_rules`
 * filter. The Motion panel explains the same rule in the editor, from the
 * tables Vocabulary::export() prints — keep the two in step.
 */
final class Conflicts {

	/**
	 * Who owns what on one element, and what is skipped.
	 *
	 * @param array<string, mixed> $settings  Element display settings.
	 * @param bool                 $container Whether the element is a Container.
	 * @return array{
	 *     pin: string,
	 *     off: array<string, bool>,
	 *     skip: array<string, array<int, string>>,
	 *     blocked: array<string, string>
	 * }
	 *   pin     the layer pinning the element ('' for none)
	 *   off     whole layers that do not run at all
	 *   skip    layer => the properties it loses
	 *   blocked property => the layer that holds it while the scroll plays
	 */
	public function resolve( array $settings, bool $container ): array {
		$off   = array();
		$skip  = array();
		$owner = array();

		$sticky = 'yes' === ( $settings['weeline_sticky'] ?? '' );

		$pin = $sticky ? 'sticky' : '';

		if ( '' !== $pin ) {
			foreach ( Vocabulary::TRANSFORM as $prop ) {
				$owner[ $prop ] = $pin;
			}
		}

		// Mouse. Magnetic first, so Mouse Track is the one that yields when
		// both want x/y.
		foreach ( array( 'magnet', 'track', 'tilt' ) as $mouse ) {
			if ( 'yes' === ( $settings[ 'weeline_mouse_' . $mouse ] ?? '' ) ) {
				self::take( $mouse, Vocabulary::MOUSE[ $mouse ], $owner, $skip );
			}
		}

		// Hover / Click on the element itself.
		if ( '' !== (string) ( $settings['weeline_interaction'] ?? '' ) && '' === trim( (string) ( $settings['weeline_interaction_selector'] ?? '' ) ) ) {
			self::take( 'interaction', Vocabulary::props( self::interaction_values( $settings ) ), $owner, $skip );
		}

		// Scroll Effects: below Hover / Click, above Loop.
		$scroll_fx = ScrollEffects::props( $settings );

		if ( array() !== $scroll_fx ) {
			self::take( 'scroll_fx', $scroll_fx, $owner, $skip );
		}

		$loop = EntranceTab::loop_props( $settings );

		if ( array() !== $loop ) {
			self::take( 'loop', $loop, $owner, $skip );
		}

		// The Entrance only meets the pin and Scroll Effects: it skips what
		// they hold. A property Scroll Effects lost to a higher layer is not
		// theirs, so the Entrance still plays it.
		$entrance = self::entrance_props( $settings );
		$moved    = array();

		if ( '' !== $pin ) {
			$moved = array_intersect( $entrance, Vocabulary::TRANSFORM );
		}

		$held  = array_diff( $scroll_fx, $skip['scroll_fx'] ?? array() );
		$moved = array_merge( $moved, array_intersect( $entrance, $held ) );

		if ( array() !== $moved ) {
			$skip['entrance'] = array_values( array_unique( $moved ) );
		}

		$blocked = $owner;

		foreach ( $entrance as $prop ) {
			$blocked[ $prop ] ??= 'entrance';
		}

		// Scroll Speed's lean: with Scroll Effects' Skew it adds on (the
		// engine hands the lean over, engine/lean.js); with any other skew it
		// yields. No lean (Max Skew 0) holds no skew.
		$lean = ! is_numeric( $settings['weeline_velocity_skew_max'] ?? null ) || (float) $settings['weeline_velocity_skew_max'] > 0;
		if ( 'yes' === ( $settings['weeline_velocity_skew'] ?? '' ) && $lean ) {
			if ( isset( $blocked['skew'] ) && 'scroll_fx' !== $blocked['skew'] ) {
				$off['velocity_skew'] = true;
			} elseif ( ! isset( $blocked['skew'] ) ) {
				$blocked['skew'] = 'velocity_skew';
			}
		}

		$resolved = array(
			'pin'     => $pin,
			'off'     => $off,
			'skip'    => $skip,
			'blocked' => $blocked,
		);

		/**
		 * Who owns what on one element, after Weeline's own layers. An
		 * extension with layers of its own (a pin of its own, scroll-driven
		 * keyframes…) joins the rule here: it returns the same four keys,
		 * taking a property from a lower layer by adding it to that layer's
		 * `skip`, or switching a whole layer off in `off`.
		 *
		 * @param array{pin: string, off: array<string, bool>, skip: array<string, array<int, string>>, blocked: array<string, string>} $resolved {
		 *     @type string $pin     The layer pinning the element ('' for none).
		 *     @type array  $off     Layer => true, for whole layers that do not run.
		 *     @type array  $skip    Layer => the properties it loses.
		 *     @type array  $blocked Property => the layer that holds it.
		 * }
		 * @param array<string, mixed> $settings  Element display settings.
		 * @param bool                 $container Whether the element is a Container.
		 */
		return self::checked( apply_filters( 'weeline_conflict_rules', $resolved, $settings, $container ), $resolved );
	}

	/**
	 * The filtered rule, each part kept only when it has the right type — an
	 * extension's mistake falls back to Weeline's own rule, part by part.
	 *
	 * @param mixed                $filtered What the filter returned.
	 * @param array<string, mixed> $resolved Weeline's own rule.
	 * @return array{pin: string, off: array<string, bool>, skip: array<string, array<int, string>>, blocked: array<string, string>}
	 */
	private static function checked( mixed $filtered, array $resolved ): array {
		$filtered = is_array( $filtered ) ? $filtered : array();

		return array(
			'pin'     => is_string( $filtered['pin'] ?? null ) ? $filtered['pin'] : $resolved['pin'],
			'off'     => is_array( $filtered['off'] ?? null ) ? $filtered['off'] : $resolved['off'],
			'skip'    => is_array( $filtered['skip'] ?? null ) ? $filtered['skip'] : $resolved['skip'],
			'blocked' => is_array( $filtered['blocked'] ?? null ) ? $filtered['blocked'] : $resolved['blocked'],
		);
	}

	/**
	 * The values a Hover/Click moves the element TO: its effect's. An effect
	 * nobody knows (one from an extension that is switched off) moves
	 * nothing, so InteractionTab writes no interaction for it.
	 *
	 * @param array<string, mixed> $settings Element display settings.
	 * @return array<string, int|float|string>
	 */
	public static function interaction_values( array $settings ): array {
		$effect = (string) ( $settings['weeline_interaction_effect'] ?? 'grow' );

		return self::effect_values( array_merge( Vocabulary::NEUTRAL, Vocabulary::interaction( $effect ) ), 'interaction', $settings );
	}

	/**
	 * The Entrance's starting values.
	 *
	 * @param array<string, mixed> $settings Element display settings.
	 * @return array<string, int|float|string>
	 */
	public static function entrance_values( array $settings ): array {
		$effect = (string) ( $settings['weeline_effect'] ?? 'fade-up' );

		return self::effect_values( Vocabulary::base( $effect ), 'entrance', $settings );
	}

	/**
	 * An effect's values after extensions have had their say.
	 *
	 * Every Entrance and Hover/Click value passes through here, so the page's
	 * attributes, the conflict rule and the canvas all read the same numbers:
	 * an extension that changes them changes all three at once, and nothing
	 * has to rewrite an attribute afterwards. The editor's twin is
	 * `weeline.conflicts.effectValues()` (attributes/conflicts.js).
	 *
	 * @param array<string, int|float|string> $values   The preset's values.
	 * @param string                          $layer    'entrance' or 'interaction'.
	 * @param array<string, mixed>            $settings Element display settings.
	 * @return array<string, int|float|string>
	 */
	private static function effect_values( array $values, string $layer, array $settings ): array {
		/**
		 * The resolved values of an element's Entrance or Hover/Click effect —
		 * the effect's preset, as Vocabulary fields (opacity, x, y, scale,
		 * rotate, rotate_x, rotate_y, skew_x, skew_y, blur, clip, origin_x,
		 * origin_y). An extension that lets the buyer adjust an effect (Weeline
		 * Pro's Customize) lays those values over the preset here.
		 *
		 * Return the whole set. Only the vocabulary's fields count, and only with
		 * the right kind of value: a number for opacity, positions, scale,
		 * rotations, skews and blur, text for clip and the two origins. A field
		 * that is missing, unknown or the wrong kind keeps the preset's value; a
		 * result that is not an array leaves the preset as it is.
		 *
		 * @param array<string, int|float|string> $values   The preset's values.
		 * @param string                          $layer    'entrance' or 'interaction'.
		 * @param array<string, mixed>            $settings The element's display settings.
		 */
		return self::checked_values( apply_filters( 'weeline_effect_values', $values, $layer, $settings ), $values );
	}

	/**
	 * The filtered values, field by field: each is kept only when it is a
	 * vocabulary field of the right kind — an extension's mistake falls back
	 * to the preset's value for that field, as checked() does for the rule.
	 *
	 * @param mixed                           $filtered What the filter returned.
	 * @param array<string, int|float|string> $values   The preset's values.
	 * @return array<string, int|float|string>
	 */
	private static function checked_values( mixed $filtered, array $values ): array {
		if ( ! is_array( $filtered ) ) {
			return $values;
		}

		$checked = array();

		foreach ( $values as $field => $preset ) {
			$value = $filtered[ $field ] ?? null;

			// Text fields stay text; every other field is a finite number.
			$fits = is_string( Vocabulary::NEUTRAL[ $field ] ?? null )
				? is_string( $value )
				: ( is_int( $value ) || ( is_float( $value ) && is_finite( $value ) ) );

			$checked[ $field ] = $fits ? $value : $preset;
		}

		return $checked;
	}

	/**
	 * The properties the Entrance drives on the element ITSELF — none when it
	 * is aimed at children (a Target Selector, Stagger or Split Text), starts
	 * with its item (its host plays it), or is off.
	 *
	 * @param array<string, mixed> $settings Element display settings.
	 * @return array<int, string>
	 */
	public static function entrance_props( array $settings ): array {
		if ( 'reveal' !== (string) ( $settings['weeline_type'] ?? '' ) ) {
			return array();
		}

		if ( 'stage' === ( $settings['weeline_starts'] ?? 'view' ) || 'none' === ( $settings['weeline_effect'] ?? '' ) ) {
			return array();
		}

		if ( '' !== trim( (string) ( $settings['weeline_selector'] ?? '' ) ) || 'yes' === ( $settings['weeline_stagger'] ?? '' ) ) {
			return array();
		}

		return Vocabulary::props( self::entrance_values( $settings ) );
	}

	/**
	 * A layer takes the properties it moves: the ones a higher layer already
	 * holds are its losses (`skip`), the rest are its own from now on.
	 *
	 * @param string                  $layer The layer.
	 * @param array<int, string>      $props The properties it moves.
	 * @param array<string, string>   $owner Property => the layer that holds it.
	 * @param array<string, string[]> $skip  Layer => the properties it loses.
	 */
	private static function take( string $layer, array $props, array &$owner, array &$skip ): void {
		$lost = array_values( array_filter( $props, static fn( string $p ): bool => isset( $owner[ $p ] ) ) );

		if ( array() !== $lost ) {
			$skip[ $layer ] = $lost;
		}

		foreach ( $props as $prop ) {
			$owner[ $prop ] ??= $layer;
		}
	}
}
