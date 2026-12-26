<?php
/**
 * Removing Weeline's data when the plugin is deleted.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Install;

use Weeline\Library\Catalogue;
use Weeline\Settings;

defined( 'ABSPATH' ) || exit;

/**
 * Deleting the plugin removes its settings only when the administrator turned
 * on "Delete data on uninstall" (setting `delete_data`, off by default).
 * Deactivating never removes anything.
 *
 * Motion added to Elementor elements is part of each page's own content and is
 * never touched here: it stays in the page, inert, and works again if
 * Weeline is installed again.
 */
final class Uninstaller {

	/**
	 * The options Weeline owns.
	 */
	private const OPTIONS = array(
		Settings::OPTION,
		'weeline_version',
	);

	/**
	 * Run for this site, or for every site on a network.
	 */
	public static function run(): void {
		if ( ! is_multisite() ) {
			self::site();
			return;
		}

		$sites = get_sites(
			array(
				'fields' => 'ids',
				'number' => 0,
			)
		);
		foreach ( $sites as $site_id ) {
			switch_to_blog( (int) $site_id );
			self::site();
			restore_current_blog();
		}
	}

	/**
	 * Remove this site's data, if asked to.
	 */
	private static function site(): void {
		// The library's catalogue is a copy, not the site's data: it always goes.
		Catalogue::forget();

		if ( true !== (bool) Settings::get( 'delete_data' ) ) {
			return;
		}

		foreach ( self::OPTIONS as $option ) {
			delete_option( $option );
		}
	}
}
