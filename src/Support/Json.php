<?php
/**
 * JSON written into an inline script.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Support;

defined( 'ABSPATH' ) || exit;

/**
 * Every value Weeline prints inside a `<script>` goes through here, so the
 * escaping is decided once. Config and settings pass through filters, and a
 * filtered text such as `</script><script>alert(1)</script>` would otherwise
 * close the tag it sits in.
 *
 * @api Used by Weeline Pro; keep the signature (a change is a breaking change, announced in the changelog).
 */
final class Json {

	/**
	 * A value as a JSON object that is safe to print inside a `<script>`.
	 *
	 * `<`, `>` and `&` are written as \u00XX escapes, so nothing in a value can
	 * close the tag or start an HTML comment; slashes stay as they are, so
	 * addresses stay readable. A value that cannot be encoded (INF, NAN, nesting
	 * too deep), or that is not an array, gives '{}': an empty config is
	 * something every reader copes with, a broken script is not.
	 *
	 * @param mixed $value The array to print; anything else (a filter's mistake) gives '{}'.
	 */
	public static function object_for_script( mixed $value ): string {
		$json = is_array( $value ) ? wp_json_encode( (object) $value, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES ) : false;

		return is_string( $json ) ? $json : '{}';
	}
}
