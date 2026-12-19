<?php
/**
 * Motion Spec validation.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Spec;

defined( 'ABSPATH' ) || exit;

/**
 * Checks a Spec against the table and cleans it: everything a Spec writes
 * passes here first (in the editor: assets/src/js/spec/validate.js, the same
 * rules), and the page is cleaned again when it is saved (SaveGuard).
 *
 * What is refused is left out and reported; what can be brought into line
 * (a number out of range, a selector with a quote) is, and reported. A part
 * nobody claimed (no field at its path) is left out: free keeps only what it
 * or an active extension knows.
 */
final class Validator {

	/**
	 * An Elementor element id.
	 */
	public const ELEMENT = '/^[A-Za-z0-9_-]{1,40}$/';

	/**
	 * Whether the running validate() is lenient (see validate()).
	 *
	 * @var bool
	 */
	private static bool $lenient = false;

	/**
	 * Validate a Spec.
	 *
	 * Lenient, for storing what a page already holds (a V4 element's
	 * `weeline` prop at save, Elementor\Atomic\Module): like SaveGuard, it
	 * never destroys what an extension that is switched off may own. An
	 * unknown choice that is a plain word is kept, and a part nobody claims is
	 * kept as it is when it is plain JSON of up to 64 KB (still reported as
	 * `unclaimed`). Strict (the default) for everything that plays or writes.
	 *
	 * @param mixed $spec    A decoded Spec.
	 * @param bool  $lenient Keep unknown plain-word choices and unclaimed parts.
	 * @return array{ok: bool, spec: array<string, mixed>, issues: list<array{path: string, code: string, message: string}>}
	 *   ok      false when it is not a Spec this version reads (nothing usable)
	 *   spec    the Spec, cleaned
	 *   issues  what was cleaned or left out, by path
	 */
	public static function validate( mixed $spec, bool $lenient = false ): array {
		$before        = self::$lenient;
		self::$lenient = $lenient;

		try {
			return self::checked( $spec );
		} finally {
			self::$lenient = $before;
		}
	}

	/**
	 * The work of validate(), in the mode it set.
	 *
	 * @param mixed $spec A decoded Spec.
	 * @return array{ok: bool, spec: array<string, mixed>, issues: list<array{path: string, code: string, message: string}>}
	 */
	private static function checked( mixed $spec ): array {
		$issues = array();

		if ( ! is_array( $spec ) || ( array() !== $spec && array_is_list( $spec ) ) ) {
			self::issue( $issues, '', 'invalid' );
			return self::failed( $issues );
		}

		if ( 1 !== ( $spec['spec'] ?? null ) ) {
			self::issue( $issues, 'spec', 'version' );
			return self::failed( $issues );
		}

		$count = 0;
		$node  = self::node( $spec, '', 0, $issues, $count );

		return array(
			'ok'     => true,
			'spec'   => array( 'spec' => 1 ) + $node,
			'issues' => $issues,
		);
	}

	/**
	 * One node, cleaned.
	 *
	 * @param array<mixed, mixed>                                      $node   The node.
	 * @param string                                                   $at     Its path in the Spec ('' or 'children.0.').
	 * @param int                                                      $depth  How deep in `children`.
	 * @param list<array{path: string, code: string, message: string}> $issues Issues so far.
	 * @param int                                                      $count  Children so far.
	 * @return array<string, mixed>
	 */
	private static function node( array $node, string $at, int $depth, array &$issues, int &$count ): array {
		$fields = Fields::all();
		$out    = array();

		if ( array_key_exists( 'element', $node ) ) {
			if ( is_string( $node['element'] ) && preg_match( self::ELEMENT, $node['element'] ) ) {
				$out['element'] = $node['element'];
			} else {
				self::issue( $issues, $at . 'element', 'invalid' );
			}
		}

		$values = array();

		foreach ( $node as $key => $value ) {
			$key = (string) $key;

			if ( in_array( $key, Fields::RESERVED, true ) ) {
				continue;
			}

			self::walk( $key, $value, $at, $fields, $values, $issues );
		}

		self::position( $values, $at, $fields, $issues );

		foreach ( $values as $path => $value ) {
			Mapper::put( $out, $path, $value );
		}

		if ( array_key_exists( 'children', $node ) ) {
			$children = self::children( $node['children'], $at, $depth, $issues, $count );
			if ( null !== $children ) {
				$out['children'] = $children;
			}
		}

		return $out;
	}

	/**
	 * A node's `children`, each with its element.
	 *
	 * @param mixed                                                    $given  The list given.
	 * @param string                                                   $at     The parent's path.
	 * @param int                                                      $depth  The parent's depth.
	 * @param list<array{path: string, code: string, message: string}> $issues Issues so far.
	 * @param int                                                      $count  Children so far.
	 * @return list<array<string, mixed>>|null
	 */
	private static function children( mixed $given, string $at, int $depth, array &$issues, int &$count ): ?array {
		if ( ! is_array( $given ) || ! array_is_list( $given ) ) {
			self::issue( $issues, $at . 'children', 'invalid' );
			return null;
		}

		if ( $depth + 1 >= Clean::LIMITS['depth'] ) {
			self::issue( $issues, $at . 'children', 'depth' );
			return null;
		}

		$out = array();

		foreach ( $given as $i => $child ) {
			$path = $at . 'children.' . $i . '.';

			if ( $count >= Clean::LIMITS['children'] ) {
				self::issue( $issues, $at . 'children', 'limit' );
				break;
			}

			if ( ! is_array( $child ) || ( array() !== $child && array_is_list( $child ) ) || ! is_string( $child['element'] ?? null ) || ! preg_match( self::ELEMENT, $child['element'] ) ) {
				self::issue( $issues, rtrim( $path, '.' ), 'invalid' );
				continue;
			}

			++$count;
			$out[] = self::node( $child, $path, $depth + 1, $issues, $count );
		}

		return $out;
	}

	/**
	 * Find the field at a path, or go inside an object toward one.
	 *
	 * @param string                                                   $path   Dotted path so far.
	 * @param mixed                                                    $value  Its value.
	 * @param string                                                   $at     The node's path in the Spec.
	 * @param array<string, array<string, mixed>>                      $fields The table.
	 * @param array<string, mixed>                                     $values Path => clean value.
	 * @param list<array{path: string, code: string, message: string}> $issues Issues so far.
	 */
	private static function walk( string $path, mixed $value, string $at, array $fields, array &$values, array &$issues ): void {
		if ( isset( $fields[ $path ] ) ) {
			if ( null === $value ) {
				$values[ $path ] = null;
				return;
			}

			if ( 'position' === $fields[ $path ]['base'] ) {
				$values[ $path ] = $value;
				return;
			}

			$clean = Clean::value( $fields[ $path ], $value, self::$lenient );

			if ( '' !== $clean['code'] ) {
				self::issue( $issues, $at . $path, $clean['code'] );
			}

			if ( $clean['keep'] ) {
				$values[ $path ] = $clean['value'];
			}
			return;
		}

		if ( self::is_raw( $path, $fields ) ) {
			$values[ $path ] = $value;
			return;
		}

		if ( is_array( $value ) && ( array() === $value || ! array_is_list( $value ) ) && self::opens( $path, $fields ) ) {
			foreach ( $value as $key => $inner ) {
				self::walk( $path . '.' . $key, $inner, $at, $fields, $values, $issues );
			}
			return;
		}

		self::issue( $issues, $at . $path, 'unclaimed' );

		if ( self::$lenient && Clean::value( array( 'base' => 'json' ), $value )['keep'] ) {
			$values[ $path ] = $value;
		}
	}

	/**
	 * Sequence Position: `at` (seconds, or null: not placed) and the stored
	 * text that goes with it, kept only while it starts at `at`.
	 *
	 * @param array<string, mixed>                                     $values Path => value.
	 * @param string                                                   $at     The node's path in the Spec.
	 * @param array<string, array<string, mixed>>                      $fields The table.
	 * @param list<array{path: string, code: string, message: string}> $issues Issues so far.
	 */
	private static function position( array &$values, string $at, array $fields, array &$issues ): void {
		foreach ( $fields as $path => $field ) {
			if ( 'position' !== $field['base'] ) {
				continue;
			}

			$raw = (string) $field['raw'];

			if ( array_key_exists( $path, $values ) && null !== $values[ $path ] ) {
				$n = Clean::as_number( $values[ $path ] );

				if ( null === $n ) {
					self::issue( $issues, $at . $path, 'invalid' );
					unset( $values[ $path ] );
				} else {
					$clamped = min( (float) ( $field['max'] ?? 600 ), max( (float) ( $field['min'] ?? 0 ), $n ) );
					if ( $clamped !== $n ) {
						self::issue( $issues, $at . $path, 'clamped' );
					}
					$values[ $path ] = Clean::num( $clamped );
				}
			}

			if ( ! array_key_exists( $raw, $values ) ) {
				continue;
			}

			$text = $values[ $raw ];

			if ( ! is_string( $text ) ) {
				self::issue( $issues, $at . $raw, 'invalid' );
				unset( $values[ $raw ] );
				continue;
			}

			$clean = Clean::text( $text, Clean::LIMITS['position'] );
			if ( $clean !== $text ) {
				self::issue( $issues, $at . $raw, 'cleaned' );
			}

			$placed = $values[ $path ] ?? null;

			if ( array_key_exists( $path, $values ) && ( null === $placed || Clean::engine_at( $clean ) !== (float) $placed ) ) {
				self::issue( $issues, $at . $raw, 'position' );
				unset( $values[ $raw ] );
				continue;
			}

			$values[ $raw ] = $clean;
		}
	}

	/**
	 * Whether a path is a position field's stored-text companion.
	 *
	 * @param string                              $path   Dotted path.
	 * @param array<string, array<string, mixed>> $fields The table.
	 */
	private static function is_raw( string $path, array $fields ): bool {
		foreach ( $fields as $field ) {
			if ( 'position' === $field['base'] && $path === $field['raw'] ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Whether some field lies inside a path.
	 *
	 * @param string                              $path   Dotted path.
	 * @param array<string, array<string, mixed>> $fields The table.
	 */
	private static function opens( string $path, array $fields ): bool {
		foreach ( $fields as $name => $field ) {
			if ( str_starts_with( (string) $name, $path . '.' ) || ( isset( $field['raw'] ) && str_starts_with( (string) $field['raw'], $path . '.' ) ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Record an issue.
	 *
	 * @param list<array{path: string, code: string, message: string}> $issues Issues so far.
	 * @param string                                                   $path   Where.
	 * @param string                                                   $code   What.
	 */
	private static function issue( array &$issues, string $path, string $code ): void {
		$issues[] = array(
			'path'    => $path,
			'code'    => $code,
			'message' => self::message( $code ),
		);
	}

	/**
	 * What an issue code means, in words.
	 *
	 * @param string $code Issue code.
	 */
	public static function message( string $code ): string {
		return match ( $code ) {
			'clamped'   => __( 'Out of range: brought to the nearest allowed value.', 'weeline' ),
			'cleaned'   => __( 'Characters that are not allowed were removed.', 'weeline' ),
			'unknown'   => __( 'Not one of the choices: left out.', 'weeline' ),
			'unclaimed' => __( 'No part of Weeline (or an active extension) reads this: left out.', 'weeline' ),
			'position'  => __( 'This position text does not start at "at": "at" is used.', 'weeline' ),
			'version'   => __( 'Not a Motion Spec this version of Weeline reads.', 'weeline' ),
			'limit'     => __( 'Too many elements: the rest were left out.', 'weeline' ),
			'depth'     => __( 'Nested too deeply: left out.', 'weeline' ),
			// Reported by a writer, which knows the page (Agent\MotionService, spec/validate.js).
			'not-found'  => __( 'No such element inside this one: left out.', 'weeline' ),
			'no-control' => __( 'This element does not have this setting: left out.', 'weeline' ),
			'off'        => __( 'Saved, but this part is switched off, so it does not play: set this switch (a type from its choices, or true).', 'weeline' ),
			default     => __( 'Not a valid value: left out.', 'weeline' ),
		};
	}

	/**
	 * Nothing usable.
	 *
	 * @param list<array{path: string, code: string, message: string}> $issues Issues.
	 * @return array{ok: bool, spec: array<string, mixed>, issues: list<array{path: string, code: string, message: string}>}
	 */
	private static function failed( array $issues ): array {
		return array(
			'ok'     => false,
			'spec'   => array( 'spec' => 1 ),
			'issues' => $issues,
		);
	}
}
