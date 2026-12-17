<?php
/**
 * Easing — the named CSS easings Weeline offers for hover motion.
 *
 * One list, so every widget that lets a buyer pick "Smooth" or "Elastic" means
 * the same curve by it. Stored control values are the keys; the curves are CSS
 * `transition-timing-function` values.
 *
 * @package Weeline
 */

declare( strict_types=1 );

namespace Weeline\Support;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The easing names and the CSS curves behind them.
 *
 * @api Used by Weeline Pro; keep the signature (a change is a breaking change, announced in the changelog).
 */
final class Easing {

	/**
	 * Each easing as a CSS timing function.
	 *
	 * Elastic and Bounce are `linear()` curves sampled from the usual
	 * easeOutElastic / easeOutBounce formulas — a cubic-bezier can overshoot
	 * once, but cannot spring back and forth. Bounce lists its impact points
	 * with their positions, so each bounce lands exactly on the end value.
	 */
	public const CURVES = array(
		'smooth'        => 'cubic-bezier(0.22, 1, 0.36, 1)',
		'smooth-in'     => 'cubic-bezier(0.64, 0, 0.78, 0)',
		'in-out'        => 'cubic-bezier(0.65, 0, 0.35, 1)',
		'expo'          => 'cubic-bezier(1, 0, 0, 1)',
		'sharp'         => 'cubic-bezier(0.16, 1, 0.3, 1)',
		'sharp-in'      => 'cubic-bezier(0.7, 0, 0.84, 0)',
		'overshoot'     => 'cubic-bezier(0.34, 1.56, 0.64, 1)',
		'anticipate'    => 'cubic-bezier(0.36, 0, 0.66, -0.56)',
		'elastic'       => 'linear(' .
			'0, 0.272, 0.646, 1, 1.25, 1.364, 1.354, 1.257, 1.125, 1, 0.912, 0.871, 0.875, 0.909, ' .
			'0.956, 1, 1.031, 1.046, 1.044, 1.032, 1.016, 1, 0.989, 0.984, 0.984, 0.989, 0.994, 1, ' .
			'1.004, 1.006, 1.006, 1.004, 1.002, 1, 0.999, 0.998, 0.998, 0.999, 0.999, 1, 1' .
			')',
		'bounce'        => 'linear(' .
			'0 0%, 0.007 3.12%, 0.03 6.25%, 0.067 9.38%, 0.118 12.5%, 0.185 15.62%, 0.266 18.75%, 0.362 21.88%, ' .
			'0.473 25%, 0.598 28.12%, 0.739 31.25%, 0.894 34.38%, 1 36.36%, 0.97 37.5%, 0.897 40.62%, 0.838 43.75%, ' .
			'0.794 46.88%, 0.766 50%, 0.752 53.12%, 0.752 56.25%, 0.768 59.38%, 0.798 62.5%, 0.843 65.62%, 0.903 68.75%, ' .
			'0.977 71.88%, 1 72.73%, 0.973 75%, 0.948 78.12%, 0.938 81.25%, 0.942 84.38%, 0.962 87.5%, 0.996 90.62%, ' .
			'1 90.91%, 0.987 93.75%, 0.986 96.88%, 1 100%' .
			')',
		// The springs of motion-kit/ease.js springCurve(), sampled every 2.5%.
		'spring-gentle' => 'linear(' .
			'0, 0.021, 0.076, 0.151, 0.238, 0.33, 0.422, 0.51, 0.592, 0.666, 0.731, 0.788, 0.837, 0.878, ' .
			'0.911, 0.938, 0.96, 0.977, 0.99, 0.999, 1.006, 1.01, 1.013, 1.014, 1.015, 1.014, 1.013, 1.012, ' .
			'1.011, 1.009, 1.008, 1.007, 1.006, 1.004, 1.003, 1.003, 1.002, 1.001, 1.001, 1, 1' .
			')',
		'spring-bouncy' => 'linear(' .
			'0, 0.067, 0.231, 0.444, 0.665, 0.862, 1.019, 1.127, 1.187, 1.206, 1.194, 1.16, 1.117, 1.072, ' .
			'1.031, 0.998, 0.976, 0.963, 0.959, 0.961, 0.967, 0.976, 0.986, 0.994, 1.001, 1.006, 1.008, 1.009, ' .
			'1.009, 1.008, 1.006, 1.004, 1.002, 1.001, 1, 0.999, 0.999, 0.999, 0.999, 1, 1' .
			')',
		'spring-snappy' => 'linear(' .
			'0, 0.051, 0.175, 0.332, 0.496, 0.649, 0.78, 0.885, 0.962, 1.015, 1.048, 1.064, 1.068, 1.064, ' .
			'1.055, 1.045, 1.033, 1.023, 1.014, 1.007, 1.002, 0.999, 0.997, 0.995, 0.995, 0.996, 0.996, 0.997, ' .
			'0.998, 0.998, 0.999, 0.999, 1, 1, 1, 1, 1, 1, 1, 1, 1' .
			')',
		'spring-wobbly' => 'linear(' .
			'0, 0.158, 0.529, 0.946, 1.27, 1.429, 1.416, 1.281, 1.096, 0.929, 0.827, 0.803, 0.844, 0.921, ' .
			'1.002, 1.061, 1.085, 1.078, 1.048, 1.011, 0.98, 0.963, 0.961, 0.971, 0.986, 1.002, 1.012, 1.016, ' .
			'1.013, 1.007, 1, 0.994, 0.991, 0.991, 0.994, 0.997, 1, 1.002, 1.002, 1.001, 1' .
			')',
		'linear'        => 'linear',
	);

	/**
	 * Each easing by its standard family name, for motion the motion kit runs
	 * rather than CSS (motion-kit/ease.js resolves these): Smooth is
	 * easeOutQuint (power4), Ease In Out is easeInOutCubic (power2), Sharp is
	 * easeOutExpo, Overshoot is easeOutBack; Elastic and Bounce the usual
	 * elastic.out / bounce.out.
	 */
	public const MOTION = array(
		'smooth'        => 'power4.out',
		'smooth-in'     => 'power4.in',
		'in-out'        => 'power2.inOut',
		'expo'          => 'expo.inOut',
		'sharp'         => 'expo.out',
		'sharp-in'      => 'expo.in',
		'overshoot'     => 'back.out(1.7)',
		'anticipate'    => 'back.in(1.7)',
		'elastic'       => 'elastic.out(1, 0.5)',
		'bounce'        => 'bounce.out',
		// No family name for a spring: the motion kit knows them by these words.
		'spring-gentle' => 'spring-gentle',
		'spring-bouncy' => 'spring-bouncy',
		'spring-snappy' => 'spring-snappy',
		'spring-wobbly' => 'spring-wobbly',
		'linear'        => 'none',
	);

	/**
	 * The easings as a SELECT control's options.
	 *
	 * @return array<string, string>
	 */
	public static function options(): array {
		return array(
			'smooth'        => esc_html__( 'Smooth', 'weeline' ),
			'smooth-in'     => esc_html__( 'Smooth In', 'weeline' ),
			'in-out'        => esc_html__( 'Ease In Out', 'weeline' ),
			'expo'          => esc_html__( 'Expo In Out', 'weeline' ),
			'sharp'         => esc_html__( 'Sharp', 'weeline' ),
			'sharp-in'      => esc_html__( 'Sharp In', 'weeline' ),
			'overshoot'     => esc_html__( 'Overshoot', 'weeline' ),
			'anticipate'    => esc_html__( 'Anticipate', 'weeline' ),
			'elastic'       => esc_html__( 'Elastic', 'weeline' ),
			'bounce'        => esc_html__( 'Bounce', 'weeline' ),
			'spring-gentle' => esc_html__( 'Spring: Gentle', 'weeline' ),
			'spring-bouncy' => esc_html__( 'Spring: Bouncy', 'weeline' ),
			'spring-snappy' => esc_html__( 'Spring: Snappy', 'weeline' ),
			'spring-wobbly' => esc_html__( 'Spring: Wobbly', 'weeline' ),
			'linear'        => esc_html__( 'Linear', 'weeline' ),
		);
	}
}
