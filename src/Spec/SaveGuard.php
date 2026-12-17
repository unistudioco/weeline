<?php
/**
 * Cleans Weeline's settings when Elementor saves a page.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Spec;

use Weeline\Elementor\Atomic\Module as Atomic;
use Weeline\Elementor\ScrollEffects;

defined( 'ABSPATH' ) || exit;

/**
 * The last check before Weeline's settings are stored.
 *
 * Everything the editor writes through the Spec is validated first (in
 * JavaScript), but that can be skipped: a script that runs Elementor's
 * settings command itself, a tampered clipboard, an older or newer copy of
 * the editor. So at `elementor/document/save/data` every element's settings
 * are cleaned by the same table and the same cleaners as a Spec.
 *
 * Every element, not only ones a Spec wrote: a marker set by the writer is
 * exactly what a writer that skips the Spec would not set, so it could not
 * guard anything. The pass is cheap (only keys the table knows are looked at)
 * and changes nothing valid:
 *
 *   - a value that is fine stays exactly as stored, byte for byte;
 *   - a number out of its control's range is brought into it;
 *   - text loses tags, script blocks and characters it may not hold;
 *   - a value that is not of its type, or a choice that is not a plain word,
 *     is removed (the control's default applies);
 *   - a choice nobody knows that IS a plain word is kept: an extension that
 *     is switched off may own it, and saving a page must never destroy what
 *     it stored (with the extension off, the engine ignores it and the
 *     element stays visible);
 *   - keys the table does not know (another plugin's, an extension that is
 *     switched off) are not touched.
 */
final class SaveGuard {

	/**
	 * Hook Elementor's save.
	 */
	public static function register(): void {
		add_filter( 'elementor/document/save/data', array( self::class, 'clean' ), 20 );
	}

	/**
	 * The document data with every element's Weeline settings cleaned.
	 *
	 * @param mixed $data The document data Elementor is about to save.
	 * @return mixed
	 */
	public static function clean( mixed $data ): mixed {
		if ( ! is_array( $data ) || ! isset( $data['elements'] ) || ! is_array( $data['elements'] ) ) {
			return $data;
		}

		$data['elements'] = self::elements( $data['elements'] );

		return $data;
	}

	/**
	 * Elements and everything inside them.
	 *
	 * @param array<mixed> $elements Raw elements.
	 * @return array<mixed>
	 */
	private static function elements( array $elements ): array {
		foreach ( $elements as $i => $element ) {
			if ( ! is_array( $element ) ) {
				continue;
			}

			if ( isset( $element['settings'] ) && is_array( $element['settings'] ) && array() !== $element['settings'] ) {
				$element['settings'] = self::settings( $element['settings'] );
			}

			if ( isset( $element['elements'] ) && is_array( $element['elements'] ) ) {
				$element['elements'] = self::elements( $element['elements'] );
			}

			$elements[ $i ] = $element;
		}

		return $elements;
	}

	/**
	 * One element's settings, cleaned (see the class comment).
	 *
	 * @param array<mixed> $settings Stored settings.
	 * @return array<mixed>
	 */
	public static function settings( array $settings ): array {
		// A V4 element's motion is one prop holding a Spec node; Elementor
		// cleans it with its prop type too, but not every write goes through
		// that (an import, a script writing the document's data).
		if ( isset( $settings[ Atomic::PROP ] ) ) {
			$prop = Atomic::clean_prop( $settings[ Atomic::PROP ] );
			if ( null !== $prop ) {
				$settings[ Atomic::PROP ] = $prop;
			}
		}

		$globals = is_array( $settings['__globals__'] ?? null ) ? $settings['__globals__'] : null;

		foreach ( Fields::all() as $field ) {
			$key = (string) $field['key'];

			if ( 'effects' === $field['base'] ) {
				$settings = self::effects( $settings );
				continue;
			}

			if ( 'color' === $field['base'] && null !== $globals && isset( $globals[ $key ] ) ) {
				$ref = $globals[ $key ];
				if ( ! is_string( $ref ) || ( '' !== $ref && ! preg_match( Clean::GLOBAL_COLOR, $ref ) ) ) {
					$globals[ $key ] = '';
				}
			}

			if ( ! array_key_exists( $key, $settings ) ) {
				continue;
			}

			$stored = $settings[ $key ];

			if ( 'position' === $field['base'] ) {
				if ( is_int( $stored ) || is_float( $stored ) ) {
					continue;
				}
				if ( ! is_string( $stored ) ) {
					unset( $settings[ $key ] );
					continue;
				}
				$settings[ $key ] = Clean::text( $stored, Clean::LIMITS['position'] );
				continue;
			}

			$value = Mapper::to_spec( $field, $stored );

			if ( null === $value ) {
				unset( $settings[ $key ] );
				continue;
			}

			$clean = Clean::value( $field, $value, true );

			if ( ! $clean['keep'] ) {
				unset( $settings[ $key ] );
			} elseif ( '' !== $clean['code'] ) {
				$settings[ $key ] = Mapper::to_setting( $field, $clean['value'] );
			}
		}

		if ( null !== $globals ) {
			$settings['__globals__'] = $globals;
		}

		return $settings;
	}

	/**
	 * Scroll Effects' stored values, repaired where invalid: a direction the
	 * row does not offer, a speed outside 0-10, a range outside 0-100 (or
	 * not from below to). Only a value that is wrong is written; a valid one
	 * keeps the form the control stored it in.
	 *
	 * @param array<mixed> $settings Stored settings.
	 * @return array<mixed>
	 */
	private static function effects( array $settings ): array {
		foreach ( ScrollEffects::table() as $row => $directions ) {
			$key = 'weeline_sfx_' . $row;

			if ( array_key_exists( $key . '_dir', $settings ) && ( ! is_string( $settings[ $key . '_dir' ] ) || ! in_array( $settings[ $key . '_dir' ], $directions, true ) ) ) {
				$settings[ $key . '_dir' ] = $directions[0];
			}

			foreach ( array(
				'_start_edge' => 'top',
				'_end_edge'   => 'bottom',
			) as $suffix => $fallback ) {
				$edge = $settings[ $key . $suffix ] ?? null;

				if ( array_key_exists( $key . $suffix, $settings ) && ( ! is_string( $edge ) || ( 'custom' !== $edge && ! isset( ScrollEffects::EDGES[ $edge ] ) ) ) ) {
					$settings[ $key . $suffix ] = $fallback;
				}
			}

			if ( array_key_exists( $key . '_ease', $settings ) && '' !== $settings[ $key . '_ease' ] && ! ScrollEffects::ease_ok( $settings[ $key . '_ease' ] ) ) {
				$settings[ $key . '_ease' ] = '';
			}

			$limits = array(
				'_speed'       => array( 0.0, 10.0 ),
				'_from'        => array( 0.0, 99.0 ),
				'_to'          => array( 1.0, 100.0 ),
				'_start_at'    => array( 0.0, 100.0 ),
				'_end_at'      => array( 0.0, 100.0 ),
				'_start_point' => array( 0.0, 100.0 ),
				'_end_point'   => array( 0.0, 100.0 ),
			);

			foreach ( $limits as $suffix => $range ) {
				$name = $key . $suffix;

				// Empty is the control's default (its placeholder): kept.
				if ( ! array_key_exists( $name, $settings ) || '' === $settings[ $name ] ) {
					continue;
				}

				$n = Clean::as_number( $settings[ $name ] );

				if ( null === $n ) {
					unset( $settings[ $name ] );
				} elseif ( $n < $range[0] || $n > $range[1] ) {
					$settings[ $name ] = Clean::num( min( $range[1], max( $range[0], $n ) ) );
				}
			}

			$from = Clean::as_number( $settings[ $key . '_from' ] ?? null );
			$to   = Clean::as_number( $settings[ $key . '_to' ] ?? null );

			if ( null !== $from && null !== $to && $to <= $from ) {
				$settings[ $key . '_to' ] = Clean::num( min( 100.0, $from + 1 ) );
			}
		}

		return $settings;
	}
}
