<?php
/**
 * Prints the first-paint hold exactly as Site\SiteMotion builds it, as JSON,
 * for the kit tests (tests/kit/run.mjs): the hold tests run on the real
 * rules and script, not a copy of them.
 *
 *     php tests/kit/hold.php '["[data-extra]"]'
 *
 * The optional argument is what a `weeline_hold_selectors` callback would
 * add. Dev only: tests/ never ships.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

define( 'ABSPATH', __DIR__ . '/' );

/**
 * The one WordPress function the hold's builders call: the filter adds the
 * selectors given on the command line.
 *
 * @param string $hook  Filter name.
 * @param mixed  $value Filtered value.
 * @return mixed
 */
function apply_filters( string $hook, $value ) {
	global $argv;
	if ( 'weeline_hold_selectors' === $hook && isset( $argv[1] ) ) {
		$extra = json_decode( $argv[1], true );
		return array_merge( $value, is_array( $extra ) ? $extra : array() );
	}
	return $value;
}

// Draw's shape list feeds the hold; the class needs no WordPress to load.
require __DIR__ . '/../../src/Elementor/Draw.php';
// Its mobile query keys the Draw hold's device rules (767 px without Elementor).
require __DIR__ . '/../../src/Elementor/Module.php';
require __DIR__ . '/../../src/Site/SiteMotion.php';

echo json_encode(
	array(
		'css'    => Weeline\Site\SiteMotion::hold_css() . Weeline\Site\SiteMotion::critical_css(),
		'script' => Weeline\Site\SiteMotion::hold_script(),
	)
);
