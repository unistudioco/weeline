<?php
/**
 * Pro link tests (Admin\ProLink: the Plugins row and the settings boot data):
 * run by tests/php/run.sh inside the dev site's WordPress. Never shipped.
 *
 * @package Weeline
 */

use Weeline\Admin\ProLink;

defined( 'ABSPATH' ) || exit;

$ran    = 0;
$failed = 0;

$check = static function ( bool $ok, string $what ) use ( &$ran, &$failed ): void {
	++$ran;
	if ( ! $ok ) {
		++$failed;
		echo "  FAIL  $what\n";
	}
};

$original_user = get_current_user_id();
$admin_id      = wp_insert_user( array( 'user_login' => 'weeline_pl_admin', 'user_pass' => 'x', 'role' => 'administrator' ) );
$sub_id        = wp_insert_user( array( 'user_login' => 'weeline_pl_sub', 'user_pass' => 'x', 'role' => 'subscriber' ) );

wp_set_current_user( $admin_id );

// wp eval-file is not wp-admin, so Plugin::register() did not hook it.
ProLink::register();

$basename = plugin_basename( WEELINE_FILE );
$links    = static fn() => apply_filters( 'plugin_action_links_' . $basename, array( 'deactivate' => '<a href="#d">Deactivate</a>' ) );

$check( has_filter( 'plugin_action_links_' . $basename, array( ProLink::class, 'action_links' ) ) !== false, 'hooked on the plugin row' );

// Both links, in order: Settings, Deactivate, Pro.
$row = $links();
$check( array( 'weeline_settings', 'deactivate', 'weeline_pro' ) === array_keys( $row ), 'order: Settings, Deactivate, Pro' );
$check( str_contains( $row['weeline_settings'], 'href="' . esc_url( admin_url( 'admin.php?page=weeline' ) ) . '"' ), 'Settings links to the settings page' );
$check( str_contains( $row['weeline_pro'], 'href="https://weeline.unistudio.co/pro/"' ), 'Pro: default address' );
$check( str_contains( $row['weeline_pro'], 'target="_blank"' ) && str_contains( $row['weeline_pro'], 'rel="noopener noreferrer"' ), 'Pro: new tab with noopener' );
$check( str_contains( $row['weeline_pro'], 'screen-reader-text' ), 'Pro: new-tab text for screen readers' );

// Escaped: a hostile address cannot break out of the attribute.
$evil = static fn() => 'https://example.com/?a="><script>alert(1)</script>';
add_filter( 'weeline_pro_url', $evil );
$row = $links();
$check( ! str_contains( $row['weeline_pro'], '<script' ) && ! str_contains( $row['weeline_pro'], '"><' ), 'Pro: address is escaped' );
remove_filter( 'weeline_pro_url', $evil );

$js = static fn() => 'javascript:alert(1)';
add_filter( 'weeline_pro_url', $js );
$check( '' === ProLink::url(), 'javascript: address is dropped' );
remove_filter( 'weeline_pro_url', $js );

// The filter changes the address, in the row and the boot data.
$other = static fn() => 'https://example.com/upgrade';
add_filter( 'weeline_pro_url', $other );
$check( str_contains( $links()['weeline_pro'], 'href="https://example.com/upgrade"' ), 'filter changes the row address' );
$check( 'https://example.com/upgrade' === \Weeline\Admin\SettingsPage::boot_data()['proUrl'], 'filter changes the boot data address' );
remove_filter( 'weeline_pro_url', $other );

// Empty removes only the Pro link.
$none = static fn() => '';
add_filter( 'weeline_pro_url', $none );
$row = $links();
$check( array( 'weeline_settings', 'deactivate' ) === array_keys( $row ), 'empty address removes only the Pro link' );
$check( '' === \Weeline\Admin\SettingsPage::boot_data()['proUrl'], 'empty address: empty boot data' );
remove_filter( 'weeline_pro_url', $none );

$check( 'https://weeline.unistudio.co/pro/' === \Weeline\Admin\SettingsPage::boot_data()['proUrl'], 'boot data: default address' );

// Others cannot manage Weeline: no links added.
wp_set_current_user( $sub_id );
$check( array( 'deactivate' ) === array_keys( $links() ), 'subscriber: row untouched' );

wp_set_current_user( $original_user );
require_once ABSPATH . 'wp-admin/includes/user.php';
wp_delete_user( $admin_id );
wp_delete_user( $sub_id );

echo "ProLink: $ran checks, $failed failed\n";

if ( $failed > 0 ) {
	exit( 1 );
}
