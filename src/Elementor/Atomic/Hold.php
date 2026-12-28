<?php
/**
 * Weeline — the no-flash hold for V4 atomic elements.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor\Atomic;

use Weeline\Elementor\Draw;
use Weeline\Site\SiteMotion;

defined( 'ABSPATH' ) || exit;

/**
 * Holds V4 elements hidden from the first paint, as the head's hold does for
 * classic ones (Site\SiteMotion::hold_css()).
 *
 * The head's rules match the `data-weeline-*` attributes. A V4 element gets
 * those from the motion map, when the engine starts, after the first paint;
 * the rules cannot see them before. So the same question is asked here in
 * PHP, at render, where the element's attributes are known: does a held
 * selector match it? If so, a rule keyed on its `data-interaction-id` hides
 * it, under the same `.weeline-motion-hold` scope, lifted at the same moment.
 * The rules print just before the document's markup (Module::content()), so
 * they apply before the browser parses the elements.
 *
 * The held selectors are attribute selectors, alone or after an ancestor's
 * (`[data-weeline-motion]`, `[data-weeline-timeline*="reduced: 'fade'"]
 * [data-weeline-motion]`), so that is what match() reads: compounds of
 * `[name]` / `[name op "value"]`, joined by spaces (descendant). A selector
 * of any other shape is not matched: that element is then not held (it shows
 * before the engine poses it), never hidden for good.
 *
 * SVG Draw's hold (shapes inside the element, not the element) is built the
 * same way as SiteMotion::draw_hold_css(), keyed on the id. So is the hold of
 * an element that is Hidden at first (SiteMotion::critical_css()), whose class
 * comes with the map too.
 */
final class Hold {

	/**
	 * One attribute selector: name, operator, value (quoted or bare).
	 */
	private const ATTRIBUTE = '/\[\s*([a-zA-Z0-9_:.-]+)\s*(?:([*^$~|]?=)\s*("[^"]*"|\'[^\']*\'|[^\]\s"\']+)\s*)?\]/';

	/**
	 * The rules that hold one V4 element, '' when none does.
	 *
	 * @param string                                          $id        Its interaction id.
	 * @param array<string, string>                           $attrs     Its motion attributes (what the map gives it).
	 * @param list<array<string, string>>                     $ancestors Its ancestors' `data-weeline-*` attributes, nearest first.
	 * @param array{motion: string[], reduced: string[]}|null $held The held selectors (SiteMotion::held_selectors()).
	 * @param string                                          $attr      The attribute the id is in: `data-interaction-id`, or
	 *                                                                   `data-weeline-id` inside a component instance.
	 */
	public static function rules( string $id, array $attrs, array $ancestors, ?array $held = null, string $attr = 'data-interaction-id' ): string {
		if ( ! preg_match( '/^[A-Za-z0-9_-]+$/', $id ) || ! preg_match( '/^data-[a-z-]+$/', $attr ) || array() === $attrs ) {
			return '';
		}

		$held ??= SiteMotion::held_selectors();
		$scoped = '.weeline-motion-hold [' . $attr . '="' . $id . '"]';
		$css    = '';

		if ( self::any( $held['motion'], $attrs, $ancestors ) ) {
			$dim = self::dim( $attrs, $ancestors, $held['motion'] );

			// A dimmed entrance is drawn faded, not hidden (SiteMotion::dim_css()).
			$css .= '@media (prefers-reduced-motion:no-preference){' . $scoped . ( '' !== $dim ? '{opacity:' . $dim . '}}' : '{visibility:hidden}}' );
		}

		if ( self::any( $held['reduced'], $attrs, $ancestors ) ) {
			$css .= '@media (prefers-reduced-motion:reduce){' . $scoped . '{visibility:hidden}}';
		}

		return $css . self::draw( $scoped, $attrs ) . self::hidden( $scoped, $attrs ) . self::parallax( $scoped, $attrs );
	}

	/**
	 * The hold of an element that is Hidden at first, until the map gives it
	 * its class: the held half of SiteMotion::critical_css(), in the same
	 * layer. Only where the page can hover, unless it is hidden on touch
	 * screens too. (Gated or not makes no difference while the hold is on.)
	 *
	 * @param string                $scoped The element's scoped selector.
	 * @param array<string, string> $attrs  Its attributes.
	 */
	private static function hidden( string $scoped, array $attrs ): string {
		$classes = explode( ' ', $attrs['class'] ?? '' );

		if ( ! in_array( 'weeline-reveal-hidden', $classes, true ) ) {
			return '';
		}

		$rule = $scoped . '{opacity:0}';

		return '@layer weeline{' . ( in_array( 'weeline-reveal-touch', $classes, true ) ? $rule : '@media (hover:hover){' . $rule . '}' ) . '}';
	}

	/**
	 * Image Parallax's zoom from the first paint (SiteMotion::parallax_hold_css()):
	 * the element is the picture itself, or a link around it.
	 *
	 * @param string                $scoped The element's scoped selector.
	 * @param array<string, string> $attrs  Its attributes.
	 */
	private static function parallax( string $scoped, array $attrs ): string {
		$zoom = SiteMotion::parallax_zoom( $attrs['data-weeline-parallax'] ?? '' );

		return '' === $zoom ? '' : '@media (prefers-reduced-motion:no-preference){' . str_replace( ' [', ' img[', $scoped ) . ',' . $scoped . ' img{' . SiteMotion::parallax_pose( $zoom ) . '}}';
	}

	/**
	 * The opacity a dimmed entrance is drawn at, or '' to hide it as usual:
	 * when it is not one, or another held selector still has to pose it.
	 *
	 * @param array<string, string>       $attrs     The element's attributes.
	 * @param list<array<string, string>> $ancestors Ancestors' attributes, nearest first.
	 * @param string[]                    $motion    The held selectors.
	 */
	private static function dim( array $attrs, array $ancestors, array $motion ): string {
		$dim = (string) ( $attrs['data-weeline-dim'] ?? '' );

		if ( ! preg_match( '/^0\.\d{1,2}$/', $dim ) || self::any( SiteMotion::dim_blockers( $motion ), $attrs, $ancestors ) ) {
			return '';
		}

		return $dim;
	}

	/**
	 * Whether one of the selectors matches the element.
	 *
	 * @param string[]                    $selectors Selectors.
	 * @param array<string, string>       $attrs     The element's attributes.
	 * @param list<array<string, string>> $ancestors Ancestors' attributes, nearest first.
	 */
	private static function any( array $selectors, array $attrs, array $ancestors ): bool {
		foreach ( $selectors as $selector ) {
			foreach ( self::split_list( $selector ) as $one ) {
				if ( self::matches( $one, $attrs, $ancestors ) ) {
					return true;
				}
			}
		}

		return false;
	}

	/**
	 * Whether a selector (no commas) matches an element with these
	 * attributes under these ancestors. Descendant combinators only.
	 *
	 * @param string                      $selector  A selector.
	 * @param array<string, string>       $attrs     The element's attributes.
	 * @param list<array<string, string>> $ancestors Ancestors' attributes, nearest first.
	 */
	public static function matches( string $selector, array $attrs, array $ancestors ): bool {
		$compounds = array();

		foreach ( self::split( $selector, ' ' ) as $part ) {
			$compound = self::compound( $part );
			if ( null === $compound ) {
				return false;
			}
			$compounds[] = $compound;
		}

		$last = array_pop( $compounds );

		if ( null === $last || ! self::compound_matches( $last, $attrs ) ) {
			return false;
		}

		$at    = 0;
		$count = count( $ancestors );

		foreach ( array_reverse( $compounds ) as $compound ) {
			while ( $at < $count && ! self::compound_matches( $compound, $ancestors[ $at ] ) ) {
				++$at;
			}
			if ( $at >= $count ) {
				return false;
			}
			++$at;
		}

		return true;
	}

	/**
	 * A compound selector's attribute tests, or null when it holds anything
	 * else (a tag, a class, a pseudo-class).
	 *
	 * @param string $part One compound.
	 * @return list<array{0: string, 1: string, 2: string}>|null Name, operator ('' = present), value.
	 */
	private static function compound( string $part ): ?array {
		if ( ! preg_match_all( self::ATTRIBUTE, $part, $found, PREG_SET_ORDER ) || '' !== preg_replace( self::ATTRIBUTE, '', $part ) ) {
			return null;
		}

		$tests = array();

		foreach ( $found as $match ) {
			$value   = $match[3] ?? '';
			$tests[] = array(
				strtolower( $match[1] ),
				$match[2] ?? '',
				( '' !== $value && ( '"' === $value[0] || "'" === $value[0] ) ) ? substr( $value, 1, -1 ) : $value,
			);
		}

		return $tests;
	}

	/**
	 * Whether every test of a compound holds for these attributes.
	 *
	 * @param list<array{0: string, 1: string, 2: string}> $tests The compound's tests.
	 * @param array<string, string>                        $attrs Attributes.
	 */
	private static function compound_matches( array $tests, array $attrs ): bool {
		foreach ( $tests as [ $name, $op, $value ] ) {
			if ( ! isset( $attrs[ $name ] ) ) {
				return false;
			}

			$have = $attrs[ $name ];
			$ok   = match ( $op ) {
				''      => true,
				'='     => $have === $value,
				'*='    => '' !== $value && str_contains( $have, $value ),
				'^='    => '' !== $value && str_starts_with( $have, $value ),
				'$='    => '' !== $value && str_ends_with( $have, $value ),
				'~='    => in_array( $value, (array) preg_split( '/\s+/', $have ), true ),
				'|='    => $have === $value || str_starts_with( $have, $value . '-' ),
				default => false,
			};

			if ( ! $ok ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * A selector list split at its top-level commas.
	 *
	 * @param string $selector A selector list.
	 * @return string[]
	 */
	private static function split_list( string $selector ): array {
		return self::split( $selector, ',' );
	}

	/**
	 * A selector split at a separator outside brackets and quotes; empty
	 * pieces dropped. For ' ' any whitespace separates.
	 *
	 * @param string $selector  The selector.
	 * @param string $separator ',' or ' '.
	 * @return string[]
	 */
	private static function split( string $selector, string $separator ): array {
		$parts = array();
		$part  = '';
		$depth = 0;
		$quote = '';

		foreach ( str_split( $selector ) as $char ) {
			if ( '' !== $quote ) {
				$quote = $char === $quote ? '' : $quote;
			} elseif ( '"' === $char || "'" === $char ) {
				$quote = $char;
			} elseif ( '[' === $char || '(' === $char ) {
				++$depth;
			} elseif ( ']' === $char || ')' === $char ) {
				--$depth;
			} elseif ( 0 === $depth && ( ' ' === $separator ? ctype_space( $char ) : $char === $separator ) ) {
				$parts[] = $part;
				$part    = '';
				continue;
			}
			$part .= $char;
		}
		$parts[] = $part;

		return array_values( array_filter( array_map( 'trim', $parts ), static fn ( string $p ): bool => '' !== $p ) );
	}

	/**
	 * SVG Draw's hold for this element: its shapes' strokes pushed off their
	 * paths, and with `fill: fade` the fills transparent. Only when it starts
	 * by drawing in; never under reduced motion (SiteMotion::draw_hold_css()).
	 *
	 * @param string                $scoped  The element's scoped selector.
	 * @param array<string, string> $attrs Its attributes.
	 */
	private static function draw( string $scoped, array $attrs ): string {
		$draw = $attrs['data-weeline-draw'] ?? '';

		if ( ! str_contains( $draw, '; dir: in' ) ) {
			return '';
		}

		$shapes = array();

		foreach ( Draw::SHAPES as $shape ) {
			$shapes[] = $scoped . ' ' . $shape;
		}
		$shapes = implode( ',', $shapes );

		return '@media (prefers-reduced-motion:no-preference){'
			. $shapes . '{stroke-dasharray:100000;stroke-dashoffset:100000}'
			. ( str_contains( $draw, '; fill: fade' ) ? $shapes . '{fill-opacity:0}' : '' )
			. '}';
	}
}
