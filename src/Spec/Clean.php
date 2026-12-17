<?php
/**
 * The Motion Spec's cleaners: one per value type.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Spec;

use Weeline\Elementor\Dsl;
use Weeline\Elementor\ScrollEffects;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * Every value the Spec accepts goes through here — when a Spec is validated,
 * when settings are read into one, and when a page is saved. The editor runs
 * the same rules in JavaScript (assets/src/js/spec/clean.js): keep the two in
 * step (tests/editor/run.mjs, "Spec: PHP and JS clean alike").
 *
 * Each cleaner answers with { keep, value, code }:
 *   code ''         the value is fine as it is
 *   code 'clamped'  a number was brought into its range
 *   code 'cleaned'  text lost characters it may not hold, or a list lost what
 *                   it may not pick
 *   code 'invalid'  not a value of this type: refused (keep false)
 *   code 'unknown'  not one of the choices: refused — unless `lenient`, where
 *                   a plain word is kept (an extension that is switched off
 *                   may own it; see SaveGuard)
 *
 * Patterns are plain ASCII so PHP and JavaScript read them alike.
 */
final class Clean {

	/**
	 * A plain word a choice may be: letters, digits and `_ . , : -`.
	 */
	public const TOKEN = '/^[A-Za-z0-9_][A-Za-z0-9_.,:-]{0,63}$/';

	/**
	 * A number written as text.
	 */
	public const NUMERIC = '/^[-+]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/';

	/**
	 * An Elementor global colour.
	 */
	public const GLOBAL_COLOR = '/^globals\/colors\?id=[A-Za-z0-9_-]{1,64}$/';

	/**
	 * Limits every Spec shares (printed by describe()).
	 */
	public const LIMITS = array(
		'children'    => 200,
		'depth'       => 4,
		'markers'     => 100,
		'marker_name' => 40,
		'off'         => 20,
		'selector'    => 200,
		'text'        => 1000,
		'position'    => 32,
		'json'        => 65536,
	);

	/**
	 * Clean one Spec value for its field.
	 *
	 * @param array<string, mixed> $field   The field (Fields::all()).
	 * @param mixed                $value   The value.
	 * @param bool                 $lenient Keep unknown plain-word choices.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	public static function value( array $field, mixed $value, bool $lenient = false ): array {
		$out = match ( (string) $field['base'] ) {
			'enum'     => self::enum( $field, $value, $lenient ),
			'number'   => self::number( $field, $value, false ),
			'int'      => self::number( $field, $value, true ),
			'slider'   => self::number( $field, $value, false ),
			'bool'     => is_bool( $value ) ? self::ok( $value ) : self::refused(),
			'selector' => is_string( $value ) ? self::changed( $value, self::selector( $value, (int) ( $field['max_length'] ?? self::LIMITS['selector'] ) ) ) : self::refused(),
			'text'     => is_string( $value ) ? self::changed( $value, self::text( $value, (int) ( $field['max_length'] ?? self::LIMITS['text'] ) ) ) : self::refused(),
			'color'    => self::color( $value ),
			'markers'  => self::markers( $value ),
			'off'      => self::off( $value ),
			'json'     => self::json( $value ),
			'effects'  => self::effects( $value ),
			'list'     => self::choices( $field, $value ),
			default    => self::refused(),
		};

		if ( $out['keep'] && isset( $field['clean'] ) && is_callable( $field['clean'] ) ) {
			$own = call_user_func( $field['clean'], $out['value'], $field );

			if ( null === $own ) {
				return self::refused();
			}

			if ( $own !== $out['value'] ) {
				$out = array(
					'keep'  => true,
					'value' => $own,
					'code'  => '' === $out['code'] ? 'cleaned' : $out['code'],
				);
			}
		}

		return $out;
	}

	/**
	 * Free text: no script or style blocks, no tags, no control characters,
	 * at most `$max` characters.
	 *
	 * @param string $value Text.
	 * @param int    $max   Most characters kept.
	 */
	public static function text( string $value, int $max ): string {
		$value = (string) preg_replace( '/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/i', '', $value );
		$value = (string) preg_replace( '/<[^>]*>/', '', $value );
		$value = (string) preg_replace( '/[\x00-\x1F\x7F]/', '', $value );

		return mb_substr( $value, 0, max( 0, $max ) );
	}

	/**
	 * A CSS selector: text, without the characters that end a value in the
	 * engine's attribute language (Dsl::safe()) or open markup, spaces
	 * collapsed, at most 200 characters (a field may state a lower
	 * `max_length`, e.g. SVG Draw's 120).
	 *
	 * @param string $value Selector.
	 * @param int    $max   Most characters kept.
	 */
	public static function selector( string $value, int $max = self::LIMITS['selector'] ): string {
		$value = self::text( $value, self::LIMITS['text'] );
		$value = str_replace( array( "'", '"', ';', '<', '{', '}', '\\', '`' ), '', $value );
		$value = trim( (string) preg_replace( '/ {2,}/', ' ', $value ), ' ' );

		return mb_substr( $value, 0, max( 0, min( $max, self::LIMITS['selector'] ) ) );
	}

	/**
	 * When the engine starts an element with this Sequence Position text:
	 * seconds, or 0 for text that is not a number (the engine reads it with
	 * `Number( value ) || 0`); null when the text is empty (not placed: it
	 * follows the element before).
	 *
	 * @param string $text Stored Sequence Position.
	 */
	public static function engine_at( string $text ): ?float {
		$text = trim( Dsl::safe( $text ) );

		if ( '' === $text ) {
			return null;
		}

		$at = preg_match( self::NUMERIC, $text ) ? (float) $text : 0.0;

		return is_finite( $at ) ? $at : 0.0;
	}

	/**
	 * Seconds as the dock writes them: to the millisecond, no trailing zeros.
	 *
	 * @param float $at Seconds.
	 */
	public static function seconds( float $at ): string {
		$text = rtrim( rtrim( number_format( round( $at, 3 ), 3, '.', '' ), '0' ), '.' );

		return '-0' === $text ? '0' : $text;
	}

	/**
	 * A number as JSON writes it: whole numbers as integers, so a stored
	 * `1` stays `1`, never `1.0`.
	 *
	 * @param float $n Number.
	 */
	public static function num( float $n ): int|float {
		return ( floor( $n ) === $n && abs( $n ) < 1e15 ) ? (int) $n : $n;
	}

	/**
	 * A value read as a number: an int or float, or numeric text.
	 *
	 * @param mixed $value Value.
	 */
	public static function as_number( mixed $value ): ?float {
		if ( is_int( $value ) || is_float( $value ) ) {
			return is_finite( (float) $value ) ? (float) $value : null;
		}

		if ( is_string( $value ) && preg_match( self::NUMERIC, trim( $value ) ) ) {
			$n = (float) trim( $value );
			return is_finite( $n ) ? $n : null;
		}

		return null;
	}

	/**
	 * One of the field's choices.
	 *
	 * @param array<string, mixed> $field   The field.
	 * @param mixed                $value   The value.
	 * @param bool                 $lenient Keep unknown plain words.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function enum( array $field, mixed $value, bool $lenient ): array {
		if ( ! is_string( $value ) ) {
			return self::refused();
		}

		$options = is_array( $field['options'] ?? null ) ? array_map( 'strval', array_keys( $field['options'] ) ) : array();

		if ( in_array( $value, $options, true ) || ( '' === $value && '' === ( $field['default'] ?? null ) ) ) {
			return self::ok( $value );
		}

		if ( ( $lenient || array() === $options ) && preg_match( self::TOKEN, $value ) ) {
			return self::ok( $value );
		}

		return array(
			'keep'  => false,
			'value' => null,
			'code'  => 'unknown',
		);
	}

	/**
	 * A number in the field's range; '' only where the control's default is
	 * empty (an optional number, e.g. Delay).
	 *
	 * @param array<string, mixed> $field The field.
	 * @param mixed                $value The value.
	 * @param bool                 $whole Whole numbers only (cut toward zero, as PHP's (int) does at render).
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function number( array $field, mixed $value, bool $whole ): array {
		if ( '' === $value ) {
			$default = $field['default'] ?? '';
			$empty   = '' === $default || ( is_array( $default ) && '' === ( $default['size'] ?? '' ) );
			return $empty ? self::ok( '' ) : self::refused();
		}

		$n = self::as_number( $value );

		if ( null === $n ) {
			return self::refused();
		}

		$code = '';

		if ( $whole && floor( abs( $n ) ) !== abs( $n ) ) {
			$n    = (float) (int) $n;
			$code = 'clamped';
		}

		if ( isset( $field['min'] ) && is_numeric( $field['min'] ) && $n < (float) $field['min'] ) {
			$n    = (float) $field['min'];
			$code = 'clamped';
		}

		if ( isset( $field['max'] ) && is_numeric( $field['max'] ) && $n > (float) $field['max'] ) {
			$n    = (float) $field['max'];
			$code = 'clamped';
		}

		// Numeric text reads as its number: the same value, not a change.
		return array(
			'keep'  => true,
			'value' => self::num( $n ),
			'code'  => $code,
		);
	}

	/**
	 * A CSS colour (Dsl::color()), '' for none, or an Elementor global colour.
	 *
	 * @param mixed $value The value.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function color( mixed $value ): array {
		if ( is_array( $value ) ) {
			$ref = $value['global'] ?? null;
			return 1 === count( $value ) && is_string( $ref ) && preg_match( self::GLOBAL_COLOR, $ref ) ? self::ok( array( 'global' => $ref ) ) : self::refused();
		}

		if ( ! is_string( $value ) ) {
			return self::refused();
		}

		if ( '' === $value ) {
			return self::ok( '' );
		}

		$color = Dsl::color( $value );

		return '' === $color ? self::refused() : self::changed( $value, $color );
	}

	/**
	 * The dock's markers: a list of { t, name } in time order, each `t` in
	 * seconds (0-600, to the millisecond), each name text of up to 40
	 * characters; at most 100.
	 *
	 * @param mixed $value The value.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function markers( mixed $value ): array {
		if ( ! is_array( $value ) || ! array_is_list( $value ) ) {
			return self::refused();
		}

		$list = array();

		foreach ( $value as $marker ) {
			if ( ! is_array( $marker ) ) {
				continue;
			}

			$t = self::as_number( $marker['t'] ?? null );

			if ( null === $t ) {
				continue;
			}

			$name   = is_string( $marker['name'] ?? null ) ? $marker['name'] : '';
			$list[] = array(
				't'    => self::num( round( min( 600.0, max( 0.0, $t ) ), 3 ) ),
				'name' => self::text( $name, self::LIMITS['marker_name'] ),
			);
		}

		usort( $list, static fn( array $a, array $b ): int => $a['t'] <=> $b['t'] );

		return self::changed( $value, array_slice( $list, 0, self::LIMITS['markers'] ) );
	}

	/**
	 * The eye's hidden effects: kind => the value that switches it back on.
	 *
	 * @param mixed $value The value.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function off( mixed $value ): array {
		if ( ! is_array( $value ) || ( array() !== $value && array_is_list( $value ) ) ) {
			return self::refused();
		}

		$out = array();

		foreach ( $value as $kind => $on ) {
			if ( count( $out ) < self::LIMITS['off'] && preg_match( '/^[a-z0-9_-]{1,32}$/', (string) $kind ) && is_string( $on ) && preg_match( self::TOKEN, $on ) ) {
				$out[ (string) $kind ] = $on;
			}
		}

		return self::changed( $value, $out );
	}

	/**
	 * Scroll Effects: a list of { type, dir, speed, range, points, ease }, one
	 * per row, in the rows' own order. `type` is a row (ScrollEffects::table()),
	 * `dir` one of that row's directions, `speed` 0-10, `range` [ from, to ]
	 * where the range starts and ends on the screen in percent from its
	 * bottom (0-100), `points` [ start, end ] which point of the element each
	 * end measures, % down it (0-100; left out: its top and its bottom, and
	 * then the range keeps from below to), `ease` a named easing (left out:
	 * linear). What is left out takes the row's default (the control's); an
	 * item that is not a row, or repeats one, is dropped.
	 *
	 * @param mixed $value The value.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function effects( mixed $value ): array {
		if ( ! is_array( $value ) || ! array_is_list( $value ) ) {
			return self::refused();
		}

		$found   = array();
		$dropped = false;
		$clamped = false;
		$table   = ScrollEffects::table();

		foreach ( $value as $item ) {
			$type = is_array( $item ) && is_string( $item['type'] ?? null ) ? $item['type'] : '';

			if ( ! isset( $table[ $type ] ) || isset( $found[ $type ] ) ) {
				$dropped = true;
				continue;
			}

			$directions = $table[ $type ];
			$dir        = $item['dir'] ?? $directions[0];

			if ( ! is_string( $dir ) || ! in_array( $dir, $directions, true ) ) {
				$dir     = $directions[0];
				$dropped = true;
			}

			$speed = ScrollEffects::DEFAULT_SPEED;

			if ( array_key_exists( 'speed', $item ) ) {
				$n = self::as_number( $item['speed'] );

				if ( null === $n ) {
					$dropped = true;
				} else {
					$speed   = max( 0.0, min( 10.0, $n ) );
					$clamped = $clamped || $speed !== $n;
				}
			}

			$range = is_array( $item['range'] ?? null ) && array_is_list( $item['range'] ) && 2 === count( $item['range'] ) ? $item['range'] : null;
			$from  = self::as_number( $range[0] ?? null );
			$to    = self::as_number( $range[1] ?? null );

			if ( array_key_exists( 'range', $item ) && ( null === $from || null === $to ) ) {
				$dropped = true;
			}

			$pts    = is_array( $item['points'] ?? null ) && array_is_list( $item['points'] ) && 2 === count( $item['points'] ) ? $item['points'] : null;
			$sp     = self::as_number( $pts[0] ?? null );
			$ep     = self::as_number( $pts[1] ?? null );
			$points = null !== $pts && null !== $sp && null !== $ep;

			if ( array_key_exists( 'points', $item ) && ! $points ) {
				$dropped = true;
			}

			if ( $points ) {
				$lo = (int) round( min( 100.0, max( 0.0, $from ?? 0.0 ) ) );
				$hi = (int) round( min( 100.0, max( 0.0, $to ?? 100.0 ) ) );
			} else {
				$lo = (int) round( min( 99.0, max( 0.0, $from ?? 0.0 ) ) );
				$hi = (int) round( min( 100.0, max( 1.0, $to ?? 100.0 ) ) );

				if ( $hi <= $lo ) {
					$hi = $lo + 1;
				}
			}

			$clamped = $clamped || ( null !== $from && (float) $lo !== $from ) || ( null !== $to && (float) $hi !== $to );

			$found[ $type ] = array(
				'type'  => $type,
				'dir'   => $dir,
				'speed' => self::num( round( $speed, 3 ) ),
				'range' => array( $lo, $hi ),
			);

			if ( $points ) {
				$a = (int) round( min( 100.0, max( 0.0, (float) $sp ) ) );
				$b = (int) round( min( 100.0, max( 0.0, (float) $ep ) ) );

				$clamped = $clamped || (float) $a !== $sp || (float) $b !== $ep;

				$found[ $type ]['points'] = array( $a, $b );
			}

			if ( array_key_exists( 'ease', $item ) ) {
				$ease = is_string( $item['ease'] ) && isset( Easing::options()[ $item['ease'] ] ) ? $item['ease'] : '';

				if ( '' === $ease ) {
					$dropped = $dropped || 'linear' !== $item['ease'];
				} else {
					$found[ $type ]['ease'] = $ease;
				}
			}
		}

		$list = array();

		foreach ( array_keys( $table ) as $row ) {
			if ( isset( $found[ $row ] ) ) {
				$list[] = $found[ $row ];
			}
		}

		$code = $dropped ? 'cleaned' : ( $clamped ? 'clamped' : '' );

		return array(
			'keep'  => true,
			'value' => $list,
			'code'  => $code,
		);
	}

	/**
	 * Some of the field's choices: only the allowed strings, each once, in the
	 * order `options` lists them (so two lists that pick the same choices are
	 * the same value). Empty is a value: none picked. Anything that is not a
	 * list is refused, as a marker or effect list is; an item that is not an
	 * allowed string is dropped.
	 *
	 * @param array<string, mixed> $field The field.
	 * @param mixed                $value The value.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function choices( array $field, mixed $value ): array {
		if ( ! is_array( $value ) || ! array_is_list( $value ) ) {
			return self::refused();
		}

		$options = is_array( $field['options'] ?? null ) ? array_map( 'strval', $field['options'] ) : array();
		$kept    = array_values( array_filter( $options, static fn( string $option ): bool => in_array( $option, $value, true ) ) );

		return self::changed( $value, $kept );
	}

	/**
	 * Any JSON value of up to 64 KB (an extension's part; its own `clean`
	 * has the last word).
	 *
	 * @param mixed $value The value.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function json( mixed $value ): array {
		$json = wp_json_encode( $value );

		return is_string( $json ) && strlen( $json ) <= self::LIMITS['json'] ? self::ok( $value ) : self::refused();
	}

	/**
	 * Fine as it is.
	 *
	 * @param mixed $value The value.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function ok( mixed $value ): array {
		return array(
			'keep'  => true,
			'value' => $value,
			'code'  => '',
		);
	}

	/**
	 * Kept, cleaned when it changed.
	 *
	 * @param mixed $before The value given.
	 * @param mixed $after  The value cleaned.
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function changed( mixed $before, mixed $after ): array {
		return array(
			'keep'  => true,
			'value' => $after,
			'code'  => $before === $after ? '' : 'cleaned',
		);
	}

	/**
	 * Not a value of this type.
	 *
	 * @return array{keep: bool, value: mixed, code: string}
	 */
	private static function refused(): array {
		return array(
			'keep'  => false,
			'value' => null,
			'code'  => 'invalid',
		);
	}
}
