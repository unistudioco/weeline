<?php
/**
 * Plugin Name:       Weeline – Timeline Animations & Scroll Effects for Elementor
 * Plugin URI:        https://weeline.unistudio.co/
 * Description:       Timeline, entrance, hover and scroll animation for Elementor, in a visual motion panel.
 * Version:           1.1.0-beta.1
 * Requires at least: 6.5
 * Requires PHP:      8.1
 * Requires Plugins:  elementor
 * Author:            UniStudio
 * Author URI:        https://unistudio.co
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       weeline
 * Domain Path:       /languages
 *
 * @package Weeline
 */

defined( 'ABSPATH' ) || exit;

// Keep this file parseable on any PHP: WordPress refuses activation below
// "Requires PHP", but a site that already runs Weeline can still be moved
// to an older PHP. Typed code starts in src/.
if ( version_compare( PHP_VERSION, '8.1', '<' ) ) {
	return;
}

define( 'WEELINE_VERSION', '1.1.0-beta.1' );
define( 'WEELINE_FILE', __FILE__ );
define( 'WEELINE_PATH', plugin_dir_path( __FILE__ ) );
define( 'WEELINE_URL', plugin_dir_url( __FILE__ ) );

if ( is_readable( WEELINE_PATH . 'vendor/autoload.php' ) ) {
	require_once WEELINE_PATH . 'vendor/autoload.php';
} else {
	// A copy straight from GitHub ("Download ZIP") has no vendor/. Weeline uses
	// no Composer packages, only its own classes, so they are found the same way
	// Composer would: Weeline\Foo\Bar is src/Foo/Bar.php.
	spl_autoload_register(
		static function ( string $name ): void {
			if ( ! str_starts_with( $name, 'Weeline\\' ) ) {
				return;
			}
			$file = WEELINE_PATH . 'src/' . str_replace( '\\', '/', substr( $name, 8 ) ) . '.php';
			if ( is_readable( $file ) ) {
				require_once $file;
			}
		}
	);
}

Weeline\Plugin::boot();
