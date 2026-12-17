<?php
/**
 * Support\Translations finds the JSON files WordPress.org language packs and
 * `wp i18n make-json` write: `<text domain>-<locale>-<md5 of source>.json` in
 * wp-content/languages/plugins. Run by tests/php/run.sh inside the dev site's
 * WordPress. Never shipped (/tests is in .distignore).
 *
 * An earlier rename once made this look for the handle prefix instead of the
 * text domain, so every JS string stayed in English on translated sites while
 * PHP strings translated. Since Weeline the two are the same word, `weeline`.
 *
 * @package Weeline
 */

use Weeline\Support\Translations;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;

/**
 * Check a condition.
 *
 * @param bool   $ok   Whether it holds.
 * @param string $what What it is.
 */
function weeline_tr_ok( bool $ok, string $what ): void {
	++$GLOBALS['weeline_ran'];
	if ( ! $ok ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what\n";
	}
}

$weeline_locale = 'xx_XX';
$weeline_source = 'assets/src/js/editor/panel.js';
$weeline_dir    = WP_LANG_DIR . '/plugins';
$weeline_file   = $weeline_dir . '/weeline-' . $weeline_locale . '-' . md5( $weeline_source ) . '.json';
$weeline_made   = ! is_dir( $weeline_dir ) && wp_mkdir_p( $weeline_dir );

$weeline_json = array(
	'domain'      => 'messages',
	'locale_data' => array(
		'messages' => array(
			''        => array( 'domain' => 'messages', 'lang' => $weeline_locale ),
			'Timeline' => array( 'Zeitleiste-test' ),
		),
	),
);

// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- test fixture in the dev site only.
file_put_contents( $weeline_file, wp_json_encode( $weeline_json ) );

$weeline_merged = Translations::merge( array( $weeline_source ), $weeline_locale );
weeline_tr_ok( false !== $weeline_merged, 'a language-pack file named after the text domain is found' );
weeline_tr_ok( is_string( $weeline_merged ) && str_contains( $weeline_merged, 'Zeitleiste-test' ), 'its strings are in the merged translations' );

wp_delete_file( $weeline_file );


if ( $weeline_made ) {
	// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_rmdir -- remove the folder this test made.
	rmdir( $weeline_dir );
}

printf( "Translations: %d checks, %d failed\n", (int) $GLOBALS['weeline_ran'], (int) $GLOBALS['weeline_failed'] );

if ( $GLOBALS['weeline_failed'] > 0 ) {
	exit( 1 );
}
