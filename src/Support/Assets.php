<?php
/**
 * Weeline's built scripts and styles.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Support;

defined( 'ABSPATH' ) || exit;

/**
 * Registers the Vite build with WordPress's script and style APIs. One
 * handle per build entry (vite.config.js), named `weeline-<entry>`; each
 * entry's stylesheet, when it has one, is registered under the same handle.
 *
 * During development, define WEELINE_DEV_SERVER (e.g.
 * 'http://localhost:5176') in wp-config.php and run `npm run dev` to load from
 * Vite with hot reload. Same approach as UniStudio's other plugins.
 *
 * Every script is an ES module (`type="module"`): module scripts run after the
 * document is parsed, in order, so an extension that depends on a handle
 * (Weeline Pro on `weeline-frontend`) runs after it.
 *
 * Not an extension API: it reads Weeline's own Vite manifest and handle
 * prefix. Weeline Pro registers its bundle with its own copy of this
 * pattern, depending on the handles above.
 */
final class Assets {

	/**
	 * The frontend: window.weeline, the kit and the engine.
	 */
	public const FRONTEND = 'weeline-frontend';

	/**
	 * Handles registered by this class, so as_module() touches nothing else.
	 *
	 * @var array<string, true>
	 */
	private static array $handles = array();

	/**
	 * Whether the module filter is in place.
	 *
	 * @var bool
	 */
	private static bool $filtered = false;

	/**
	 * Register one build entry's script (and its stylesheet, if it has one).
	 *
	 * @param string   $entry The entry's name in vite.config.js (`frontend`).
	 * @param string[] $deps  Script handles it needs first.
	 * @return string The script handle.
	 */
	public static function register( string $entry, array $deps = array() ): string {
		$handle = 'weeline-' . $entry;
		$source = 'js/' . $entry . '.js';
		$dev    = self::dev_server();

		if ( '' !== $dev ) {
			if ( ! wp_script_is( 'weeline-vite', 'registered' ) ) {
				wp_register_script( 'weeline-vite', $dev . '/@vite/client', array(), null, array( 'in_footer' => true ) ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- Dev server only.
				self::$handles['weeline-vite'] = true;
			}
			wp_register_script( $handle, $dev . '/' . $source, array_merge( $deps, array( 'weeline-vite' ) ), null, array( 'in_footer' => true ) ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- Dev server only.
			wp_register_style( $handle, false, array(), WEELINE_VERSION );
		} else {
			$built = self::manifest()[ $source ] ?? array();
			$base  = WEELINE_URL . 'assets/dist/';
			wp_register_script( $handle, $base . ( $built['file'] ?? 'missing.js' ), $deps, null, array( 'in_footer' => true ) ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- The file name carries a content hash.
			$css = (array) ( $built['css'] ?? array() );
			wp_register_style( $handle, $css ? $base . $css[0] : false, array(), null ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- The file name carries a content hash.
		}

		self::$handles[ $handle ] = true;
		if ( ! self::$filtered ) {
			add_filter( 'script_loader_tag', array( self::class, 'as_module' ), 10, 2 );
			self::$filtered = true;
		}

		return $handle;
	}

	/**
	 * Vite builds ES modules, so a handle's own `<script src>` becomes
	 * `type="module"`.
	 *
	 * WordPress hands this filter everything it prints for the handle in one
	 * string: the translations and `before` inline scripts, the `src` tag, then
	 * the `after` inline scripts. Only the `src` tag is patched. The inline
	 * ones (the config in `window.weeline`, the translations) stay classic
	 * scripts: they run the moment the parser reaches them, so a classic
	 * script that reads the config, Weeline Pro's among them, finds it
	 * there. A module script, inline ones too, waits until the page is parsed.
	 *
	 * @param string $tag    Script tag.
	 * @param string $handle Handle.
	 */
	public static function as_module( string $tag, string $handle ): string {
		if ( ! isset( self::$handles[ $handle ] ) ) {
			return $tag;
		}

		return (string) preg_replace_callback(
			'/<script\b[^>]*\ssrc=[^>]*>/i',
			static function ( array $found ): string {
				// A `type` WordPress wrote (`text/javascript`, in a theme without HTML5 script support) gives way to the module.
				$open = (string) preg_replace( '/\stype=(?:"[^"]*"|\'[^\']*\'|[^\s>]*)/i', '', $found[0] );

				return '<script type="module"' . substr( $open, strlen( '<script' ) );
			},
			$tag
		);
	}

	/**
	 * The dev server URL, or '' when serving the build.
	 */
	private static function dev_server(): string {
		return defined( 'WEELINE_DEV_SERVER' ) ? untrailingslashit( (string) constant( 'WEELINE_DEV_SERVER' ) ) : '';
	}

	/**
	 * The Vite manifest.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private static function manifest(): array {
		static $manifest = null;
		if ( null !== $manifest ) {
			return $manifest;
		}
		$path     = WEELINE_PATH . 'assets/dist/manifest.json';
		$json     = is_readable( $path ) ? json_decode( (string) file_get_contents( $path ), true ) : null; // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- A local file inside the plugin.
		$manifest = is_array( $json ) ? $json : array();
		return $manifest;
	}
}
