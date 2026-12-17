<?php
/**
 * Plugin Name: Weeline Pro Probe (tests only)
 * Description: Proves Weeline's panel extension points from outside, the way Weeline Pro will use them. Never shipped: tests/ is in .distignore. tests/editor/run.mjs activates it for the editor tests and deactivates it after.
 * Version:     0.0.0
 * Requires Plugins: weeline
 * License:     GPL-2.0-or-later
 *
 * @package Weeline
 */

declare( strict_types = 1 );

defined( 'ABSPATH' ) || exit;

/**
 * Its controls, in Weeline's Scroll tab: what a Pro kind would bring.
 * (Pro stores its own keys the same way: prefixed, permanent.)
 */
add_action(
	'weeline_register_controls',
	static function ( $element, string $tab ): void {
		if ( 'entrance' === $tab ) {
			// A Pro part a Timeline child carries (what Tracks will be): JSON text, edited by Pro only.
			$element->add_control(
				'weeline_probe_tracks',
				array(
					'type'        => \Elementor\Controls_Manager::HIDDEN,
					'default'     => '',
					'render_type' => 'none',
				)
			);
			// Apply On's devices (what `weeline_devices` will be): an array of strings, a Spec `list`.
			$element->add_control(
				'weeline_devices',
				array(
					'type'        => \Elementor\Controls_Manager::HIDDEN,
					'default'     => array(),
					'render_type' => 'none',
				)
			);
			return;
		}
		if ( 'scroll' !== $tab ) {
			return;
		}
		$element->add_control(
			'weeline_probe_on',
			array(
				'label'        => 'Probe Wiggle',
				'type'         => \Elementor\Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
			)
		);
		$element->add_control(
			'weeline_probe_amount',
			array(
				'label'     => 'Amount',
				'type'      => \Elementor\Controls_Manager::NUMBER,
				'default'   => 5,
				'min'       => 0,
				'max'       => 20,
				'condition' => array( 'weeline_probe_on' => 'yes' ),
			)
		);
		$element->add_control(
			'weeline_probe_mode',
			array(
				'label'     => 'Dial',
				'type'      => \Elementor\Controls_Manager::SELECT,
				'default'   => 'a',
				'options'   => array(
					'a' => 'A',
					'b' => 'B',
				),
				'condition' => array( 'weeline_probe_on' => 'yes' ),
			)
		);
	},
	10,
	2
);

/**
 * Its parts in the Motion Spec (weeline_spec_schema): the Scroll-tab
 * effect, a child-level part with a cleaner of its own — tracks are a
 * list of [ seconds, value ] pairs, nothing else survives — and `devices`, a
 * `list` of the three device names.
 */
add_filter(
	'weeline_spec_schema',
	static function ( array $fields ): array {
		$fields['probe.on']        = array(
			'key'  => 'weeline_probe_on',
			'type' => 'bool',
			'pro'  => true,
		);
		$fields['probe.amount']    = array(
			'key'  => 'weeline_probe_amount',
			'type' => 'number',
			'pro'  => true,
		);
		$fields['probe.mode']      = array(
			'key'  => 'weeline_probe_mode',
			'type' => 'enum',
			'pro'  => true,
		);
		$fields['entrance.tracks'] = array(
			'key'   => 'weeline_probe_tracks',
			'type'  => 'probe-tracks',
			'base'  => 'json',
			'pro'   => true,
			'clean' => static function ( $value ) {
				if ( ! is_array( $value ) ) {
					return null;
				}
				$out = array();
				foreach ( $value as $prop => $keys ) {
					if ( is_string( $prop ) && preg_match( '/^[a-z]{1,12}$/', $prop ) && is_array( $keys ) ) {
						$out[ $prop ] = array_values( array_filter( $keys, static fn( $k ): bool => is_array( $k ) && 2 === count( $k ) && is_numeric( $k[0] ?? null ) && is_numeric( $k[1] ?? null ) ) );
					}
				}
				return $out;
			},
		);
		$fields['devices']         = array(
			'key'     => 'weeline_devices',
			'type'    => 'list',
			'options' => array( 'desktop', 'tablet', 'mobile' ),
			'pro'     => true,
		);
		return $fields;
	}
);

/**
 * The panel's Pro teasers go away while "Pro" is active — here, while the
 * test switches the option on (so both cases can be tested with one probe).
 */
add_filter(
	'weeline_editor_config',
	static function ( array $config ): array {
		if ( get_option( 'weeline_probe_hide_teasers' ) ) {
			$config['pro']['teasers'] = array();
		}
		$config['probe'] = array( 'greeting' => 'from PHP' );
		return $config;
	}
);

/**
 * Its editor script, after Weeline's: a module like it, so it runs after
 * it and before the panel is built.
 */
add_action(
	'elementor/editor/after_enqueue_scripts',
	static function (): void {
		wp_enqueue_script( 'weeline-probe-editor', plugins_url( 'pro-probe.js', __FILE__ ), array( 'weeline-editor' ), '0.0.0', true );
	},
	20
);

add_filter(
	'script_loader_tag',
	static function ( string $tag, string $handle ): string {
		return 'weeline-probe-editor' === $handle ? str_replace( '<script ', '<script type="module" ', $tag ) : $tag;
	},
	10,
	2
);

/**
 * Its attribute on the page, and its conflict layer: while the probe
 * wiggles an element, it takes the skew (Scroll Speed is skipped there).
 * The canvas and the explainer get the same through `weeline.canvas.extend`
 * and `weeline.conflicts.register` (pro-probe.js, pro-probe-canvas.js).
 */
add_filter(
	'weeline_resolve',
	static function ( array $attrs, array $settings ): array {
		if ( 'yes' === ( $settings['weeline_probe_on'] ?? '' ) ) {
			$attrs['data-weeline-probe'] = 'amount: ' . (int) ( $settings['weeline_probe_amount'] ?? 5 ) . ';';
		}
		return $attrs;
	},
	10,
	2
);

add_filter(
	'weeline_conflict_rules',
	static function ( array $resolved, array $settings ): array {
		if ( 'yes' === ( $settings['weeline_probe_on'] ?? '' ) && 'yes' === ( $settings['weeline_velocity_skew'] ?? '' ) ) {
			$resolved['off']['velocity_skew'] = true;
		}
		return $resolved;
	},
	10,
	2
);

/**
 * Its canvas script, after Weeline's canvas script.
 */
add_action(
	'elementor/preview/enqueue_scripts',
	static function (): void {
		wp_enqueue_script( 'weeline-probe-canvas', plugins_url( 'pro-probe-canvas.js', __FILE__ ), array( 'weeline-canvas' ), '0.0.0', true );
	},
	20
);

add_filter(
	'script_loader_tag',
	static function ( string $tag, string $handle ): string {
		return 'weeline-probe-canvas' === $handle ? str_replace( '<script ', '<script type="module" ', $tag ) : $tag;
	},
	10,
	2
);
