<?php
/**
 * Runs when Weeline is deleted from wp-admin → Plugins.
 *
 * Settings are removed only if "Delete data on uninstall" is on (Weeline →
 * Settings). Motion saved in Elementor pages is never touched.
 *
 * @package Weeline
 */

defined( 'ABSPATH' ) || exit;
// WordPress defines this only while it deletes the plugin: no other request runs this file.
defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

if ( ! is_readable( __DIR__ . '/vendor/autoload.php' ) ) {
	return;
}
require_once __DIR__ . '/vendor/autoload.php';

Weeline\Install\Uninstaller::run();
