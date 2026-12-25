<?php
/**
 * Plugin bootstrap.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline;

defined( 'ABSPATH' ) || exit;

/**
 * Boots Weeline once and registers its parts.
 *
 * Each part registers its own hooks inside a register() method, never in a
 * constructor, so loading a class never has side effects.
 *
 * Everything waits for `plugins_loaded` and then checks that Elementor really
 * loaded. Hooking `elementor/loaded` directly does not work: Elementor fires it
 * while its own plugin file is included, and plugins load in alphabetical
 * order, so "elementor" has already fired it by the time "weeline" is
 * read. `plugins_loaded` comes after every plugin file, whatever the order.
 *
 * The "Requires Plugins: elementor" header keeps Weeline from being
 * activated without Elementor, but Elementor can still be switched off (or
 * fail its own PHP / WordPress version check) afterwards; Weeline then
 * simply does nothing.
 */
final class Plugin {

	/**
	 * Whether boot() has already run.
	 *
	 * @var bool
	 */
	private static bool $booted = false;

	/**
	 * Start the plugin. Safe to call more than once.
	 *
	 * Runs while the main plugin file loads.
	 */
	public static function boot(): void {
		if ( self::$booted ) {
			return;
		}
		self::$booted = true;

		add_action( 'plugins_loaded', array( self::class, 'register' ) );
	}

	/**
	 * Register every part of the plugin, if Elementor is there.
	 */
	public static function register(): void {
		if ( ! did_action( 'elementor/loaded' ) ) {
			return;
		}

		Elementor\Module::register();
		Elementor\Atomic\Module::register();
		Spec::register();
		Site\SiteMotion::register();
		Rest\SettingsController::register();
		Rest\LibraryController::register();
		Agent\Abilities::register();

		if ( is_admin() ) {
			Admin\Menu::register();
			Admin\SettingsPage::register();
			Admin\ProLink::register();
		}

		/**
		 * Weeline is booted and Elementor is loaded. Weeline Pro and other
		 * extensions register themselves here.
		 */
		do_action( 'weeline_loaded' );
	}
}
