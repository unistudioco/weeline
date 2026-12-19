<?php
/**
 * Weeline's site-wide settings.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline;

defined( 'ABSPATH' ) || exit;

/**
 * All settings live in one option, `weeline_settings`, an array of named
 * values. schema() is the one place that says what a setting is: its default,
 * its type and how a sent value is cleaned. Reading goes through get(), which
 * falls back to the default for a value that was never saved (or is not valid),
 * so a new setting needs no migration.
 *
 * The settings screen saves through Rest\SettingsController. Each default is
 * the one the motion system this was ported from used for the same setting,
 * except smooth anchors, which are off (D-34).
 */
final class Settings {

	/**
	 * The option that holds every setting.
	 */
	public const OPTION = 'weeline_settings';

	/**
	 * Every setting: its default and how it is checked.
	 *
	 * Types: `bool`; `int` (clamped to min..max); `int_or_empty` (the same, or
	 * '' for "not set"); `choice` (one of `choices`).
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function schema(): array {
		$schema = array(
			// Remove Weeline's settings when the plugin is deleted. Off by
			// default: deactivating or deleting never loses work unasked.
			'delete_data'           => array(
				'type'    => 'bool',
				'default' => false,
			),

			// Smooth scrolling (Lenis) on every page. Off by default. Read,
			// like the three below, by Site\SiteMotion.
			'smooth_scroll'         => array(
				'type'    => 'bool',
				'default' => false,
			),

			// Scroll Smoothness, 1 (glides longest) to 10 (most immediate);
			// 5 is Lenis's long-standing lerp of 0.1.
			'smooth_scroll_speed'   => array(
				'type'    => 'int',
				'min'     => 1,
				'max'     => 10,
				'default' => 5,
			),

			// Links to a section of the same page glide there and stop below
			// the sticky header. Off by default (the source had it on): a
			// site-wide feature loads the frontend on every page and changes
			// how every in-page link behaves, so it is the site owner's choice.
			'smooth_anchors'        => array(
				'type'    => 'bool',
				'default' => false,
			),

			// Where a smooth anchor link stops, in px below the top (0–400).
			// '' (the default) measures the sticky header at the moment of
			// the click.
			'smooth_anchors_offset' => array(
				'type'    => 'int_or_empty',
				'min'     => 0,
				'max'     => 400,
				'default' => '',
			),

			// AI agents connected to the site (MCP) may read and edit motion
			// with Weeline's abilities (Agent\Abilities). Off by default
			// (D-77): the site owner opens that door, not the plugin.
			'agent_abilities'       => array(
				'type'    => 'bool',
				'default' => false,
			),
		);

		/**
		 * The settings Weeline knows. Weeline Pro adds the rows for its
		 * own sections (transitions, preloader, cursor); the screen and the
		 * REST route then save and clean them like the free ones.
		 *
		 * A row is `type` and `default`, plus `min` and `max` (int,
		 * int_or_empty) or `choices` (choice). A row without a known type, or
		 * without a default, is left out.
		 *
		 * @param mixed $schema Settings by key, as an array of rows.
		 */
		$filtered = apply_filters( 'weeline_settings_schema', $schema );

		// Pro cannot take a free setting away or change its type: the filter may
		// add rows and adjust a free row's limits, nothing else.
		$out = $schema;
		foreach ( is_array( $filtered ) ? $filtered : array() as $key => $rule ) {
			if ( ! is_string( $key ) || ! is_array( $rule ) || ! self::valid_rule( $rule ) ) {
				continue;
			}
			if ( isset( $schema[ $key ] ) && $schema[ $key ]['type'] !== $rule['type'] ) {
				continue;
			}
			$out[ $key ] = $rule;
		}

		return $out;
	}

	/**
	 * Whether a schema row can be used.
	 *
	 * @param array<mixed> $rule The row.
	 */
	private static function valid_rule( array $rule ): bool {
		if ( ! isset( $rule['type'] ) || ! array_key_exists( 'default', $rule ) ) {
			return false;
		}

		return match ( $rule['type'] ) {
			'bool'                => true,
			'int', 'int_or_empty' => isset( $rule['min'], $rule['max'] ) && is_int( $rule['min'] ) && is_int( $rule['max'] ) && $rule['min'] <= $rule['max'],
			'choice'              => isset( $rule['choices'] ) && is_array( $rule['choices'] ) && array() !== $rule['choices'],
			default               => false,
		};
	}

	/**
	 * Defaults for every setting.
	 *
	 * @return array<string, mixed>
	 */
	public static function defaults(): array {
		return array_map(
			static fn( array $rule ): mixed => $rule['default'],
			self::schema()
		);
	}

	/**
	 * Check one sent value against its schema row. A number outside its range is
	 * clamped; a value that cannot be used returns a WP_Error saying why.
	 *
	 * Booleans must be sent as booleans (true/false, 1/0, "1"/"0", "true"/
	 * "false"): a toggle always sends its value, and nothing else is guessed.
	 *
	 * @param string $key   Setting name.
	 * @param mixed  $value Sent value.
	 * @return mixed|\WP_Error
	 */
	public static function clean( string $key, mixed $value ): mixed {
		$rule = self::schema()[ $key ] ?? null;

		if ( null === $rule ) {
			return new \WP_Error( 'weeline_unknown_setting', __( 'Unknown setting.', 'weeline' ) );
		}

		switch ( $rule['type'] ) {
			case 'bool':
				$bool = is_bool( $value ) ? $value : match ( $value ) {
					1, '1', 'true' => true,
					0, '0', 'false' => false,
					default => null,
				};
				return $bool ?? new \WP_Error( 'weeline_bad_boolean', __( 'Send on or off.', 'weeline' ) );

			case 'int_or_empty':
				if ( '' === $value || null === $value ) {
					return '';
				}
				// Fall through: a number is a number.
			case 'int':
				if ( is_bool( $value ) || ! is_numeric( $value ) ) {
					return new \WP_Error( 'weeline_bad_number', __( 'Enter a number.', 'weeline' ) );
				}
				return max( (int) $rule['min'], min( (int) $rule['max'], (int) $value ) );

			case 'choice':
				return in_array( $value, (array) $rule['choices'], true )
					? $value
					: new \WP_Error( 'weeline_bad_choice', __( 'Choose one of the options.', 'weeline' ) );
		}

		return new \WP_Error( 'weeline_unknown_setting', __( 'Unknown setting.', 'weeline' ) );
	}

	/**
	 * Every setting: a saved value that is still valid, else its default.
	 *
	 * @return array<string, mixed>
	 */
	public static function all(): array {
		$saved = get_option( self::OPTION, array() );
		$saved = is_array( $saved ) ? $saved : array();
		$out   = array();

		foreach ( self::schema() as $key => $rule ) {
			$value       = array_key_exists( $key, $saved ) ? self::clean( $key, $saved[ $key ] ) : null;
			$out[ $key ] = ( null === $value || is_wp_error( $value ) ) ? $rule['default'] : $value;
		}

		return $out;
	}

	/**
	 * One setting's value, or its default when it was never saved.
	 *
	 * @param string $key The setting's name.
	 * @return mixed
	 */
	public static function get( string $key ) {
		return self::all()[ $key ] ?? null;
	}
}
