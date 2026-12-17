<?php
/**
 * Writing values into the `data-weeline-*` mini-DSL safely.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

defined( 'ABSPATH' ) || exit;

/**
 * Helpers every Motion attribute builder shares.
 */
final class Dsl {

	/**
	 * Strip the characters structurally significant to the DSL from free text
	 * before it goes inside a single-quoted value.
	 *
	 * The frontend parsers track quotes with a plain toggle and have no escape
	 * awareness: a backslash-escaped quote still closes the string, and every
	 * key after it silently vanishes (confirmed against parseMotionAttr()). So
	 * the delimiters are removed rather than escaped, at the cost of a value
	 * like "Client's" losing its apostrophe.
	 *
	 * @param string $value Free text from a control.
	 *
	 * @api Used by Weeline Pro; keep the signature (a change is a breaking change, announced in the changelog).
	 */
	public static function safe( string $value ): string {
		return str_replace( array( "'", '"', ';' ), '', $value );
	}

	/**
	 * A `key: value;` list from parts, ready for an attribute.
	 *
	 * @param array<int, string> $parts `key: value` strings.
	 *
	 * @api Used by Weeline Pro; keep the signature (a change is a breaking change, announced in the changelog).
	 */
	public static function join( array $parts ): string {
		return array() === $parts ? '' : implode( '; ', $parts ) . ';';
	}

	/**
	 * Append the shared device gate ("Turn off on mobile") to a built value.
	 *
	 * Every builder returns a `;`-terminated flat key list, so appending one
	 * more key is always well-formed.
	 *
	 * @param string $value The built attribute value.
	 * @param string $media Media query, or '' for no gate.
	 *
	 * @api Used by Weeline Pro; keep the signature (a change is a breaking change, announced in the changelog).
	 */
	public static function with_media( string $value, string $media ): string {
		return '' === $media ? $value : $value . " media: '" . $media . "';";
	}

	/**
	 * A colour safe to hand to the frontend: hex, rgb()/rgba()/hsl()/hsla(),
	 * or a CSS custom property (an Elementor global colour). '' otherwise.
	 *
	 * @param string $value Raw colour from a COLOR control.
	 *
	 * @api Used by Weeline Pro; keep the signature (a change is a breaking change, announced in the changelog).
	 */
	public static function color( string $value ): string {
		$value = trim( $value );

		if (
			preg_match( '/^#[0-9a-fA-F]{3,8}$/', $value )
			|| preg_match( '/^(rgb|rgba|hsl|hsla)\([0-9.,%\s\/]+\)$/', $value )
			|| preg_match( '/^var\(--[a-zA-Z0-9_-]+\)$/', $value )
		) {
			return $value;
		}

		return '';
	}

	/**
	 * A scroll scene position ("top 80%", "center center") with only the
	 * characters such a position uses.
	 *
	 * @param string $value Raw position text.
	 */
	public static function position( string $value ): string {
		return trim( (string) preg_replace( '/[^a-zA-Z0-9%+=\-.\s]/', '', $value ) );
	}
}
