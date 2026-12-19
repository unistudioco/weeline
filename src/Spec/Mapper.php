<?php
/**
 * Settings ⇄ Motion Spec.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Spec;

use Weeline\Elementor\ScrollEffects;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * Turns an element's settings into a Spec node and back, field by field from
 * the one table (Fields). The editor's twin is assets/src/js/spec/map.js.
 *
 * The round trip is exact: from_settings() then to_settings() gives back
 * every setting the table knows as it was stored — including a Sequence
 * Position stored as text that is not the plain form of its seconds (see
 * the Spec's README, "Position").
 */
final class Mapper {

	/**
	 * An element's settings as a Spec node: every field whose value differs
	 * from its control's default, at its path. Values are read leniently (a
	 * choice an extension that is switched off owns is kept); nothing that
	 * cannot be read is invented.
	 *
	 * @param array<string, mixed> $settings The element's settings (stored, or Elementor's model).
	 * @return array<string, mixed>
	 */
	public static function from_settings( array $settings ): array {
		$globals = is_array( $settings['__globals__'] ?? null ) ? $settings['__globals__'] : array();
		$node    = array();

		foreach ( Fields::all() as $path => $field ) {
			$key = (string) $field['key'];

			if ( 'position' === $field['base'] ) {
				self::read_position( $node, $field, $settings[ $key ] ?? '' );
				continue;
			}

			if ( 'effects' === $field['base'] ) {
				$clean = Clean::value( $field, self::read_effects( $settings ), true );

				// Switched on with no row yet is an empty list, not nothing: a
				// V4 element keeps only its node, and would lose the switch.
				$on = 'yes' === ( $settings['weeline_scroll_fx'] ?? '' );
				if ( $clean['keep'] && ( array() !== $clean['value'] || $on ) ) {
					self::put( $node, $path, $clean['value'] );
				}
				continue;
			}

			$ref = 'color' === $field['base'] && is_string( $globals[ $key ] ?? null ) && '' !== $globals[ $key ] ? $globals[ $key ] : '';

			if ( ! array_key_exists( $key, $settings ) && '' === $ref ) {
				continue;
			}

			$value = self::to_spec( $field, $settings[ $key ] ?? '', $ref );

			if ( null === $value ) {
				continue;
			}

			$clean = Clean::value( $field, $value, true );

			if ( $clean['keep'] && ! self::is_default( $field, $clean['value'] ) ) {
				self::put( $node, $path, $clean['value'] );
			}
		}

		return $node;
	}

	/**
	 * A (validated) Spec node as settings.
	 *
	 * @param array<string, mixed> $node    The node.
	 * @param array<string, mixed> $options How: `mode`, `scope`, `except` (below).
	 *
	 *   mode    'replace' (default): every field; a field the node leaves out
	 *           goes back to its default — the node is the element's whole
	 *           motion. 'merge': only the fields the node names (null = back
	 *           to the default).
	 *   scope   replace only fields under these paths ('entrance', 'loop'…);
	 *           others untouched.
	 *   except  fields left untouched (e.g. 'entrance.at').
	 *
	 * @return array<string, mixed> Setting key => value; `__globals__` for global colours.
	 */
	public static function to_settings( array $node, array $options = array() ): array {
		$merge   = 'merge' === ( $options['mode'] ?? 'replace' );
		$scope   = array_map( 'strval', (array) ( $options['scope'] ?? array() ) );
		$except  = array_map( 'strval', (array) ( $options['except'] ?? array() ) );
		$out     = array();
		$globals = array();

		foreach ( Fields::all() as $path => $field ) {
			if ( in_array( $path, $except, true ) || ( array() !== $scope && ! self::under( $path, $scope ) ) ) {
				continue;
			}

			$key = (string) $field['key'];

			if ( 'position' === $field['base'] ) {
				$position = self::write_position( $node, $field, $merge );
				if ( null !== $position ) {
					$out[ $key ] = $position;
				}
				continue;
			}

			$present = self::has( $node, $path );

			if ( $merge && ! $present ) {
				continue;
			}

			$value = $present ? self::get( $node, $path ) : null;

			if ( 'effects' === $field['base'] ) {
				$out = array_merge( $out, self::write_effects( is_array( $value ) ? $value : array(), is_array( $value ) ) );
				continue;
			}

			$out[ $key ] = null === $value ? $field['default'] : self::to_setting( $field, $value );

			if ( 'color' === $field['base'] ) {
				$globals[ $key ] = is_array( $value ) ? (string) ( $value['global'] ?? '' ) : '';
			}
		}

		if ( array() !== $globals ) {
			$out['__globals__'] = $globals;
		}

		return $out;
	}

	/**
	 * A setting's value as a Spec value, or null when it cannot be read.
	 *
	 * @param array<string, mixed> $field   The field.
	 * @param mixed                $setting The stored value.
	 * @param string               $ref     Its global colour, if linked.
	 */
	public static function to_spec( array $field, mixed $setting, string $ref = '' ): mixed {
		switch ( (string) $field['base'] ) {
			case 'bool':
				return (string) ( $field['on'] ?? 'yes' ) === $setting;

			case 'number':
			case 'int':
				if ( '' === $setting || null === $setting ) {
					return '';
				}
				$n = Clean::as_number( $setting );
				return null === $n ? $setting : Clean::num( $n );

			case 'slider':
				$size = is_array( $setting ) ? ( $setting['size'] ?? '' ) : $setting;
				if ( '' === $size || null === $size ) {
					return '';
				}
				$n = Clean::as_number( $size );
				return null === $n ? $size : Clean::num( $n );

			case 'color':
				if ( '' !== $ref ) {
					return array( 'global' => $ref );
				}
				return is_string( $setting ) ? $setting : null;

			case 'effects':
				return array();

			case 'markers':
				if ( '' === $setting || null === $setting ) {
					return array();
				}
				$list = is_string( $setting ) ? json_decode( $setting, true ) : $setting;
				return is_array( $list ) ? $list : null;

			case 'off':
				return is_string( $setting ) ? self::parse_off( $setting ) : null;

			case 'list':
				if ( '' === $setting || null === $setting ) {
					return array();
				}
				return is_array( $setting ) ? array_values( $setting ) : null;

			case 'json':
				if ( '' === $setting || null === $setting ) {
					return null;
				}
				if ( ! is_string( $setting ) ) {
					return $setting;
				}
				$decoded = json_decode( $setting, true );
				return null === $decoded && 'null' !== trim( $setting ) ? null : $decoded;

			default:
				return is_scalar( $setting ) && ! is_bool( $setting ) ? (string) $setting : null;
		}
	}

	/**
	 * A (clean) Spec value as the setting the control stores.
	 *
	 * @param array<string, mixed> $field The field.
	 * @param mixed                $value The Spec value.
	 */
	public static function to_setting( array $field, mixed $value ): mixed {
		switch ( (string) $field['base'] ) {
			case 'bool':
				return true === $value ? (string) ( $field['on'] ?? 'yes' ) : '';

			case 'slider':
				$default = is_array( $field['default'] ?? null ) ? $field['default'] : array();
				return array(
					'unit'  => (string) ( $default['unit'] ?? 'px' ),
					'size'  => $value,
					'sizes' => array(),
				);

			case 'color':
				return is_string( $value ) ? $value : '';

			case 'markers':
				return is_array( $value ) && array() !== $value ? self::json_text( $value ) : '';

			case 'off':
				$pairs = array();
				foreach ( is_array( $value ) ? $value : array() as $kind => $on ) {
					$pairs[] = $kind . ':' . $on;
				}
				return implode( ',', $pairs );

			case 'json':
				// A control that stores an array keeps the array (an empty one
				// for no value); the others keep JSON text.
				if ( 'array' === ( $field['store'] ?? null ) ) {
					return is_array( $value ) ? $value : array();
				}
				return null === $value || '' === $value ? '' : self::json_text( $value );

			default:
				return $value;
		}
	}

	/**
	 * The Spec value of a field's default.
	 *
	 * @param array<string, mixed> $field The field.
	 */
	public static function default_value( array $field ): mixed {
		return self::to_spec( $field, $field['default'] ?? '' );
	}

	/**
	 * Whether a cleaned value is the field's default: the default as it is,
	 * or as its cleaner shapes it (a media or JSON field's empty default
	 * cleans to another shape, e.g. `{url, id, size}` to `{id: 0, url: ""}`,
	 * and would otherwise never equal itself).
	 *
	 * @param array<string, mixed> $field The field.
	 * @param mixed                $value A cleaned value.
	 */
	public static function is_default( array $field, mixed $value ): bool {
		$default = self::default_value( $field );

		if ( self::same( $value, $default ) ) {
			return true;
		}

		$clean = null === $default ? null : Clean::value( $field, $default, true );

		return null !== $clean && $clean['keep'] && self::same( $value, $clean['value'] );
	}

	/**
	 * Whether two Spec values are the same (numbers by value).
	 *
	 * @param mixed $a A value.
	 * @param mixed $b Another.
	 */
	public static function same( mixed $a, mixed $b ): bool {
		if ( ( is_int( $a ) || is_float( $a ) ) && ( is_int( $b ) || is_float( $b ) ) ) {
			return (float) $a === (float) $b;
		}

		return is_array( $a ) && is_array( $b ) ? self::json_text( $a ) === self::json_text( $b ) : $a === $b;
	}

	/**
	 * Whether a node has a value at a dotted path.
	 *
	 * @param array<string, mixed> $node The node.
	 * @param string               $path Dotted path.
	 */
	public static function has( array $node, string $path ): bool {
		$at = $node;

		foreach ( explode( '.', $path ) as $part ) {
			if ( ! is_array( $at ) || ! array_key_exists( $part, $at ) ) {
				return false;
			}
			$at = $at[ $part ];
		}

		return true;
	}

	/**
	 * The value at a dotted path, or null.
	 *
	 * @param array<string, mixed> $node The node.
	 * @param string               $path Dotted path.
	 */
	public static function get( array $node, string $path ): mixed {
		$at = $node;

		foreach ( explode( '.', $path ) as $part ) {
			if ( ! is_array( $at ) || ! array_key_exists( $part, $at ) ) {
				return null;
			}
			$at = $at[ $part ];
		}

		return $at;
	}

	/**
	 * Set the value at a dotted path.
	 *
	 * @param array<string, mixed> $node  The node.
	 * @param string               $path  Dotted path.
	 * @param mixed                $value The value.
	 */
	public static function put( array &$node, string $path, mixed $value ): void {
		$parts = explode( '.', $path );
		$last  = (string) array_pop( $parts );
		$at    = &$node;

		foreach ( $parts as $part ) {
			if ( ! isset( $at[ $part ] ) || ! is_array( $at[ $part ] ) ) {
				$at[ $part ] = array();
			}
			$at = &$at[ $part ];
		}

		$at[ $last ] = $value;
	}

	/**
	 * JSON as the editor writes it (JSON.stringify): no escaped slashes or
	 * non-ASCII letters.
	 *
	 * @param mixed $value The value.
	 */
	public static function json_text( mixed $value ): string {
		$json = wp_json_encode( $value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );

		return is_string( $json ) ? $json : '';
	}

	/**
	 * Whether a path is one of `$scope` or inside one.
	 *
	 * @param string   $path  Dotted path.
	 * @param string[] $scope Paths.
	 */
	private static function under( string $path, array $scope ): bool {
		foreach ( $scope as $prefix ) {
			if ( $path === $prefix || str_starts_with( $path, $prefix . '.' ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Sequence Position into the node: `at` (what the engine plays), and the
	 * stored text as `position` when it is not the plain form of `at`.
	 *
	 * @param array<string, mixed> $node    The node.
	 * @param array<string, mixed> $field   The position field.
	 * @param mixed                $setting The stored text.
	 */
	private static function read_position( array &$node, array $field, mixed $setting ): void {
		if ( ! is_scalar( $setting ) || is_bool( $setting ) ) {
			return;
		}

		$text = (string) $setting;
		$at   = Clean::engine_at( $text );

		if ( null === $at ) {
			return;
		}

		$at = min( (float) ( $field['max'] ?? 600 ), max( (float) ( $field['min'] ?? 0 ), $at ) );

		self::put( $node, (string) $field['path'], Clean::num( $at ) );

		if ( Clean::seconds( $at ) !== $text ) {
			self::put( $node, (string) $field['raw'], Clean::text( $text, Clean::LIMITS['position'] ) );
		}
	}

	/**
	 * Sequence Position from the node, or null to leave it as it is (merge).
	 *
	 * @param array<string, mixed> $node  The node.
	 * @param array<string, mixed> $field The position field.
	 * @param bool                 $merge Merge mode.
	 */
	private static function write_position( array $node, array $field, bool $merge ): ?string {
		$path    = (string) $field['path'];
		$raw     = (string) $field['raw'];
		$has_at  = self::has( $node, $path );
		$has_raw = self::has( $node, $raw );

		if ( ! $has_at && ! $has_raw ) {
			return $merge ? null : (string) $field['default'];
		}

		$at   = self::get( $node, $path );
		$text = self::get( $node, $raw );

		if ( $has_at && null === $at ) {
			return '';
		}

		if ( is_string( $text ) && ( ! $has_at || Clean::engine_at( $text ) === (float) $at ) ) {
			return $text;
		}

		return is_int( $at ) || is_float( $at ) ? Clean::seconds( (float) $at ) : '';
	}

	/**
	 * The Scroll Effects that are on, as the Spec's list: the rows that run
	 * (ScrollEffects::rows(): the master switch, a row's switch, clean values).
	 *
	 * @param array<string, mixed> $settings The element's settings.
	 * `points` only when an end measures another point than the element's top
	 * or bottom, `ease` only for a named easing (a curve drawn in Weeline
	 * Pro's editor is not the Spec's).
	 *
	 * @return list<array<string, mixed>>
	 */
	public static function read_effects( array $settings ): array {
		$list = array();

		foreach ( ScrollEffects::rows( $settings ) as $row => $values ) {
			$item = array(
				'type'  => $row,
				'dir'   => $values['dir'],
				'speed' => Clean::num( (float) $values['speed'] ),
				'range' => array( $values['from'], $values['to'] ),
			);

			if ( 0 !== $values['sp'] || 100 !== $values['ep'] ) {
				$item['points'] = array( $values['sp'], $values['ep'] );
			}

			if ( isset( Easing::options()[ $values['ease'] ] ) ) {
				$item['ease'] = $values['ease'];
			}

			$list[] = $item;
		}

		return $list;
	}

	/**
	 * A (clean) list of Scroll Effects as the settings their controls store:
	 * the master switch, and for every row its switch and its direction,
	 * speed and range — a row the list leaves out is off, at its defaults.
	 *
	 * @param array<mixed> $effects The Spec's `scroll.effects`.
	 * @param bool         $on      Whether the Spec holds the list at all (an
	 *                              empty one is switched on, no row yet).
	 * @return array<string, mixed>
	 */
	public static function write_effects( array $effects, bool $on = false ): array {
		$by_type = array();

		foreach ( $effects as $item ) {
			if ( is_array( $item ) && is_string( $item['type'] ?? null ) ) {
				$by_type[ $item['type'] ] = $item;
			}
		}

		$out = array( 'weeline_scroll_fx' => $on || array() !== $by_type ? 'yes' : '' );

		foreach ( ScrollEffects::table() as $row => $directions ) {
			$key  = 'weeline_sfx_' . $row;
			$item = $by_type[ $row ] ?? null;
			$span = is_array( $item['range'] ?? null ) ? array_values( $item['range'] ) : array();
			$pts  = is_array( $item['points'] ?? null ) ? array_values( $item['points'] ) : array( 0, 100 );

			$out[ $key ]            = null === $item ? '' : 'yes';
			$out[ $key . '_dir' ]   = $item['dir'] ?? $directions[0];
			$out[ $key . '_speed' ] = $item['speed'] ?? ScrollEffects::DEFAULT_SPEED;
			$out[ $key . '_ease' ]  = is_string( $item['ease'] ?? null ) ? $item['ease'] : '';

			// The range picker's fields; the older two numbers are emptied.
			foreach ( array(
				'start' => 0,
				'end'   => 1,
			) as $end => $i ) {
				$point = (int) ( $pts[ $i ] ?? ( 0 === $i ? 0 : 100 ) );
				$edge  = (string) array_search( $point, ScrollEffects::EDGES, true );

				$out[ $key . '_' . $end . '_edge' ]  = '' === $edge ? 'custom' : $edge;
				$out[ $key . '_' . $end . '_point' ] = '' === $edge ? $point : '';
				// Left empty at the default (100 / 0): the control's placeholder says it.
				$line                             = (int) ( $span[ $i ] ?? ( 0 === $i ? 0 : 100 ) );
				$out[ $key . '_' . $end . '_at' ] = null === $item || ( 0 === $i ? 0 : 100 ) === $line ? '' : 100 - $line;
			}

			$out[ $key . '_from' ] = '';
			$out[ $key . '_to' ]   = '';
		}

		return $out;
	}

	/**
	 * The eye's stored pairs, "kind:value,kind:value", as kind => value.
	 *
	 * @param string $text Stored value.
	 * @return array<string, string>
	 */
	private static function parse_off( string $text ): array {
		$out = array();

		foreach ( explode( ',', $text ) as $pair ) {
			$at = strpos( $pair, ':' );
			if ( false !== $at && $at > 0 ) {
				$out[ substr( $pair, 0, $at ) ] = substr( $pair, $at + 1 );
			}
		}

		return $out;
	}
}
