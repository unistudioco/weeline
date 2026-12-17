<?php
/**
 * Scroll Speed: its attribute (lean, axis, stretch and the feel keys only
 * away from their defaults), the conflict rule (adds to Scroll Effects'
 * Skew, yields its lean to any other skew and keeps the rest), and the Motion
 * Spec round trip (V4 elements, copy / paste).
 *
 *   wp eval-file tests/php/scroll-speed-test.php
 *
 * @package Weeline
 */

use Weeline\Elementor\Conflicts;
use Weeline\Elementor\ScrollTab;
use Weeline\Spec;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;

/**
 * One check.
 *
 * @param mixed  $actual   What came out.
 * @param mixed  $expected What should have.
 * @param string $what     What is checked.
 */
function weeline_speed_eq( $actual, $expected, string $what ): void {
	++$GLOBALS['weeline_ran'];
	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );
	if ( $a !== $e ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: expected $e, got $a\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WP-CLI test output, not HTML.
	}
}

/**
 * The Scroll tab's attributes for some settings.
 *
 * @param array<string, mixed> $settings Settings.
 * @return array<string, string>
 */
function weeline_speed_apply( array $settings ): array {
	$resolved = ( new Conflicts() )->resolve( $settings, false );
	return ( new ScrollTab() )->apply( null, $settings, $resolved, '', false );
}

$on = array( 'weeline_velocity_skew' => 'yes' );

weeline_speed_eq( weeline_speed_apply( $on )['data-weeline-velocity-skew'] ?? null, 'max: 8;', 'at its defaults: what it always wrote' );
weeline_speed_eq(
	weeline_speed_apply(
		$on + array(
			'weeline_velocity_skew_max' => 12,
			'weeline_velocity_axis'     => 'x',
			'weeline_velocity_stretch'  => 15,
			'weeline_velocity_sens'     => 150,
			'weeline_velocity_settle'   => 1.2,
			'weeline_velocity_ease'     => 'smooth',
			'weeline_velocity_dir'      => 'same',
		)
	)['data-weeline-velocity-skew'] ?? null,
	'max: 12; axis: x; stretch: 15; sens: 1.5; settle: 1.2; ease: smooth; dir: same;',
	'every setting, in order'
);
weeline_speed_eq(
	weeline_speed_apply(
		$on + array(
			'weeline_velocity_skew_max' => 99,
			'weeline_velocity_stretch'  => -4,
			'weeline_velocity_sens'     => 9000,
			'weeline_velocity_settle'   => 0,
			'weeline_velocity_ease'     => 'nope',
			'weeline_velocity_dir'      => 'sideways',
		)
	)['data-weeline-velocity-skew'] ?? null,
	'max: 30; sens: 4; settle: 0.1;',
	'held to their ranges; unknown words left out'
);
weeline_speed_eq( weeline_speed_apply( array( 'weeline_velocity_skew' => '' ) ), array(), 'off: nothing' );

// The conflict rule.
$r = ( new Conflicts() )->resolve( $on + array( 'weeline_scroll_fx' => 'yes', 'weeline_sfx_skew' => 'yes' ), false );
weeline_speed_eq( isset( $r['off']['velocity_skew'] ), false, 'with Scroll Effects\' Skew: both run, the lean adds on' );
$v = weeline_speed_apply( $on + array( 'weeline_type' => 'reveal', 'weeline_effect' => 'skew-up', 'weeline_velocity_stretch' => 10 ) )['data-weeline-velocity-skew'] ?? null;
weeline_speed_eq( $v, 'max: 0; stretch: 10;', 'an Entrance that skews takes the lean only; Stretch still runs' );
$r = ( new Conflicts() )->resolve( $on + array( 'weeline_type' => 'reveal', 'weeline_effect' => 'skew-up', 'weeline_velocity_skew_max' => 0 ), false );
weeline_speed_eq( isset( $r['off']['velocity_skew'] ), false, 'no lean (Max Skew 0): nothing to yield' );

// The Motion Spec carries every setting.
$settings = $on + array(
	'weeline_velocity_skew_max' => 12,
	'weeline_velocity_axis'     => 'x',
	'weeline_velocity_stretch'  => 15,
	'weeline_velocity_sens'     => 150,
	'weeline_velocity_settle'   => 1.2,
	'weeline_velocity_ease'     => 'smooth',
	'weeline_velocity_dir'      => 'reverse',
);
$node     = Spec::from_settings( $settings );
weeline_speed_eq( array_keys( $node['scroll']['velocity'] ?? array() ), array( 'on', 'max', 'axis', 'stretch', 'sens', 'settle', 'ease', 'dir' ), 'the Spec holds them all' );
$back = Spec::to_settings( $node );
weeline_speed_eq( array_intersect_key( $back, $settings ), $settings, 'and writes them back' );

$failed = $GLOBALS['weeline_failed'];
$ran    = $GLOBALS['weeline_ran'];
echo $failed ? "\n$failed of $ran failed\n" : "\nall $ran passed\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WP-CLI test output, not HTML.
if ( $failed ) {
	exit( 1 );
}
