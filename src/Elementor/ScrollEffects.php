<?php
/**
 * Weeline — Scroll Effects: six fixed rows that move an element as the
 * page scrolls.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

use Elementor\Controls_Manager;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * Vertical, Horizontal, Transparency, Blur, Rotate, Scale and Skew — each a
 * switch that opens a popover (direction, speed or level, range, easing),
 * plus "Relative to", Smoothing and Origin for the lot.
 *
 * The rows are fixed in free, not a repeater: the same seven everywhere keeps
 * the panel and the Spec simple. An extension adds rows of its own through
 * the `weeline_scroll_effects_rows` filter (Weeline Pro: 3D rotate, colour
 * filters, clip reveal), and controls inside every row's popover through the
 * `weeline_scroll_effects_row_controls` action; the runtime learns what an
 * added row draws from `weeline.scrollEffects.extend()` (api.js).
 *
 * Writes `data-weeline-scroll`, in the `key: value;` DSL the engine reads, one
 * `row: direction speed from to [startPoint endPoint]` pair per active row,
 * then a row's easing and the element's smoothing and origin:
 *
 *   y: up 4 0 100; fade: in 4 20 80 50 100; ease-fade: smooth; smooth: 4; origin: top-left; relative: page;
 *
 * `from` / `to` are where the range starts and ends on the screen, counted
 * from its bottom (0 the bottom edge, 100 the top), as they always were; the
 * points are which point of the element is measured (% down it): 0 and 100,
 * its top and bottom, unless the range picker says otherwise. A row saved
 * before the range picker (its "Range Start / End" numbers only) reads the
 * same: those numbers fill the picker's empty fields, and its edges default
 * to the element's top and bottom.
 *
 * Every number is clamped and every direction comes from an allow-list, so the
 * attribute holds nothing a control did not offer. Conflicts decides which
 * rows may run beside the element's other motion (see Conflicts).
 *
 * The stored control keys (`weeline_scroll_fx`, `weeline_sfx_{row}`, `_dir`, `_speed`,
 * `_from`, `_to`, `_start_edge`, `_start_point`, `_start_at`, `_end_edge`,
 * `_end_point`, `_end_at`, `_ease`, `weeline_sfx_relative`, `_smooth`,
 * `_origin`) are data: never rename them.
 */
final class ScrollEffects {

	/**
	 * The rows in the order they are shown and written, each with the
	 * directions it offers (the first is the default). Labels are in label()
	 * and direction_label() so the strings stay translatable. table() adds an
	 * extension's rows after these.
	 *
	 * @var array<string, array<int, string>>
	 */
	public const ROWS = array(
		'y'     => array( 'up', 'down' ),
		'x'     => array( 'left', 'right' ),
		'fade'  => array( 'in', 'out', 'in-out', 'out-in' ),
		'blur'  => array( 'in', 'out', 'in-out', 'out-in' ),
		'rot'   => array( 'cw', 'ccw' ),
		'scale' => array( 'up', 'down', 'up-down', 'down-up' ),
		'skew'  => array( 'left', 'right' ),
	);

	/**
	 * Speed (or level) when a row is switched on.
	 */
	public const DEFAULT_SPEED = 4;

	/**
	 * Smoothing when none is set: 0.4 s of catch-up, what every row had before
	 * the setting existed.
	 */
	public const DEFAULT_SMOOTH = 2;

	/**
	 * The points of the element a range's ends can measure, as % down it.
	 *
	 * @var array<string, int>
	 */
	public const EDGES = array(
		'top'    => 0,
		'center' => 50,
		'bottom' => 100,
	);

	/**
	 * Where rotate, scale and skew turn around, as `transform-origin`.
	 *
	 * @var array<string, string>
	 */
	public const ORIGINS = array(
		'top-left'     => 'left top',
		'top'          => 'center top',
		'top-right'    => 'right top',
		'left'         => 'left center',
		'right'        => 'right center',
		'bottom-left'  => 'left bottom',
		'bottom'       => 'center bottom',
		'bottom-right' => 'right bottom',
	);

	/**
	 * Every row: the free ones, then an extension's (`weeline_scroll_effects_rows`).
	 *
	 * An added row is `name => array( 'label' => …, 'dirs' => array( dir => label ),
	 * 'prop' => motion property )`; a name that is taken, or that is not a short
	 * lowercase word, is left out, and so is a row with no direction.
	 *
	 * @return array<string, array<int, string>> row => its directions.
	 */
	public static function table(): array {
		$rows = self::ROWS;

		foreach ( self::extra() as $row => $def ) {
			$rows[ $row ] = array_keys( $def['dirs'] );
		}

		return $rows;
	}

	/**
	 * An extension's rows, checked.
	 *
	 * @return array<string, array{label: string, dirs: array<string, string>, prop: string}>
	 */
	public static function extra(): array {
		/**
		 * Rows an extension adds to Scroll Effects: name => { label, dirs
		 * (direction => label), prop (what Conflicts calls it) }. Checked
		 * here, so it is read as anything.
		 *
		 * @param mixed $rows The rows, none by default.
		 */
		$added = apply_filters( 'weeline_scroll_effects_rows', array() );
		$out   = array();

		if ( ! is_array( $added ) ) {
			return $out;
		}

		foreach ( $added as $row => $def ) {
			if ( ! is_string( $row ) || isset( self::ROWS[ $row ] ) || ! preg_match( '/^[a-z][a-z0-9]{0,11}$/', $row ) || ! is_array( $def ) ) {
				continue;
			}

			$dirs = array();

			foreach ( (array) ( $def['dirs'] ?? array() ) as $dir => $label ) {
				if ( is_string( $dir ) && preg_match( '/^[a-z][a-z0-9-]{0,15}$/', $dir ) ) {
					$dirs[ $dir ] = is_string( $label ) ? $label : $dir;
				}
			}

			if ( array() === $dirs ) {
				continue;
			}

			$out[ $row ] = array(
				'label' => is_string( $def['label'] ?? null ) ? $def['label'] : $row,
				'dirs'  => $dirs,
				'prop'  => is_string( $def['prop'] ?? null ) ? $def['prop'] : $row,
			);
		}

		return $out;
	}

	/**
	 * Add the group's controls: the master switch, the rows, Relative to,
	 * Smoothing and Origin.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	public function register( $element ): void {
		$element->add_control(
			'weeline_scroll_fx',
			array(
				'label'        => esc_html__( 'Scroll Effects', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'Move, fade, blur, rotate, scale or skew the element as the page scrolls. Effects combine freely.', 'weeline' ),
			)
		);

		foreach ( array_keys( self::table() ) as $row ) {
			$this->register_row( $element, $row );
		}

		$fx = array( 'weeline_scroll_fx' => 'yes' );

		$element->add_control(
			'weeline_sfx_relative',
			array(
				'label'       => esc_html__( 'Relative To', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'viewport',
				'options'     => array(
					'viewport' => esc_html__( 'Viewport', 'weeline' ),
					'page'     => esc_html__( 'Entire page', 'weeline' ),
				),
				'description' => esc_html__( 'Viewport measures each effect while the element crosses the screen. Entire page measures it over the whole document, for background-style drift.', 'weeline' ),
				'condition'   => $fx,
			)
		);

		$element->add_control(
			'weeline_sfx_smooth',
			array(
				'label'       => esc_html__( 'Smoothing', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'placeholder' => (string) self::DEFAULT_SMOOTH,
				'min'         => 0,
				'max'         => 10,
				'step'        => 1,
				'description' => esc_html__( 'How softly the element catches up with the scroll: 0 follows it exactly, 10 glides behind it.', 'weeline' ),
				'condition'   => $fx,
			)
		);

		$element->add_control(
			'weeline_sfx_origin',
			array(
				'label'       => esc_html__( 'Origin', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => '',
				'options'     => array(
					''             => esc_html__( 'Center', 'weeline' ),
					'top-left'     => esc_html__( 'Top Left', 'weeline' ),
					'top'          => esc_html__( 'Top', 'weeline' ),
					'top-right'    => esc_html__( 'Top Right', 'weeline' ),
					'left'         => esc_html__( 'Left', 'weeline' ),
					'right'        => esc_html__( 'Right', 'weeline' ),
					'bottom-left'  => esc_html__( 'Bottom Left', 'weeline' ),
					'bottom'       => esc_html__( 'Bottom', 'weeline' ),
					'bottom-right' => esc_html__( 'Bottom Right', 'weeline' ),
				),
				'description' => esc_html__( 'The point rotate, scale and skew turn around.', 'weeline' ),
				'condition'   => $fx,
			)
		);
	}

	/**
	 * One row: its switch and the popover it opens.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 * @param string                    $row     Row key (a key of table()).
	 */
	private function register_row( $element, string $row ): void {
		$key   = 'weeline_sfx_' . $row;
		$table = self::table();

		$element->add_control(
			$key,
			array(
				'label'        => self::label( $row ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
				'condition'    => array( 'weeline_scroll_fx' => 'yes' ),
			)
		);

		$element->start_popover();

		$on = array( $key => 'yes' );

		$directions = array();

		foreach ( $table[ $row ] as $direction ) {
			$directions[ $direction ] = self::direction_label( $row, $direction );
		}

		$element->add_control(
			$key . '_dir',
			array(
				'label'     => esc_html__( 'Direction', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => $table[ $row ][0],
				'options'   => $directions,
				'condition' => $on,
			)
		);

		$element->add_control(
			$key . '_speed',
			array(
				'label'     => in_array( $row, array( 'fade', 'blur' ), true ) ? esc_html__( 'Level', 'weeline' ) : esc_html__( 'Speed', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => self::DEFAULT_SPEED,
				'min'       => 0,
				'max'       => 10,
				'step'      => 1,
				'condition' => $on,
			)
		);

		/**
		 * More controls in a row's popover, after its speed (Weeline Pro: the
		 * exact amount). Give each one `condition` $on so it shows with the row.
		 *
		 * @param \Elementor\Controls_Stack $element
		 * @param string                    $row
		 * @param array<string, string>     $on
		 */
		do_action( 'weeline_scroll_effects_row_controls', $element, $row, $on );

		$element->add_control(
			$key . '_ease',
			array(
				'label'     => esc_html__( 'Easing', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => '',
				'options'   => array( '' => esc_html__( 'Linear', 'weeline' ) ) + Easing::options() + self::extra_eases(),
				'condition' => $on,
			)
		);

		// An extension's row for the range (Weeline Pro: On Scroll Studio). Holds nothing.
		$element->add_control(
			$key . '_studio',
			array(
				'type'    => Controls_Manager::HIDDEN,
				'default' => '',
			)
		);

		$edges = array(
			'top'    => esc_html__( 'Top', 'weeline' ),
			'center' => esc_html__( 'Middle', 'weeline' ),
			'bottom' => esc_html__( 'Bottom', 'weeline' ),
			'custom' => esc_html__( 'Custom Point', 'weeline' ),
		);

		foreach ( array( 'start', 'end' ) as $end ) {
			$start = 'start' === $end;

			$element->add_control(
				$key . '_' . $end . '_edge',
				array(
					'label'     => $start ? esc_html__( 'Starts When Its', 'weeline' ) : esc_html__( 'Ends When Its', 'weeline' ),
					'type'      => Controls_Manager::SELECT,
					'default'   => $start ? 'top' : 'bottom',
					'options'   => $edges,
					'condition' => $on,
				)
			);

			$element->add_control(
				$key . '_' . $end . '_point',
				array(
					'label'       => esc_html__( 'Point (%)', 'weeline' ),
					'type'        => Controls_Manager::NUMBER,
					'default'     => '',
					'placeholder' => $start ? '0' : '100',
					'min'         => 0,
					'max'         => 100,
					'step'        => 1,
					'description' => esc_html__( 'Which point of the element: 0 its top, 100 its bottom.', 'weeline' ),
					'condition'   => $on + array( $key . '_' . $end . '_edge' => 'custom' ),
				)
			);

			$element->add_control(
				$key . '_' . $end . '_at',
				array(
					'label'       => esc_html__( 'Reaches (%)', 'weeline' ),
					'type'        => Controls_Manager::NUMBER,
					'default'     => '',
					'placeholder' => $start ? '100' : '0',
					'min'         => 0,
					'max'         => 100,
					'step'        => 1,
					'description' => $start ? esc_html__( 'Where down the screen: 0 its top, 100 its bottom.', 'weeline' ) : '',
					'condition'   => $on,
				)
			);
		}

		// Before the range picker the range was two numbers; kept so an older
		// page reads the same (rows()), not shown.
		foreach ( array( '_from', '_to' ) as $legacy ) {
			$element->add_control(
				$key . $legacy,
				array(
					'type'    => Controls_Manager::HIDDEN,
					'default' => '',
				)
			);
		}

		$element->end_popover();
	}

	/**
	 * A row's label.
	 *
	 * @param string $row Row key.
	 */
	public static function label( string $row ): string {
		return match ( $row ) {
			'y'     => esc_html__( 'Vertical', 'weeline' ),
			'x'     => esc_html__( 'Horizontal', 'weeline' ),
			'fade'  => esc_html__( 'Transparency', 'weeline' ),
			'blur'  => esc_html__( 'Blur', 'weeline' ),
			'rot'   => esc_html__( 'Rotate', 'weeline' ),
			'scale' => esc_html__( 'Scale', 'weeline' ),
			'skew'  => esc_html__( 'Skew', 'weeline' ),
			default => esc_html( self::extra()[ $row ]['label'] ?? '' ),
		};
	}

	/**
	 * A direction's label, in the row's own words.
	 *
	 * @param string $row       Row key.
	 * @param string $direction Direction value.
	 */
	public static function direction_label( string $row, string $direction ): string {
		$extra = self::extra();

		if ( isset( $extra[ $row ] ) ) {
			return esc_html( $extra[ $row ]['dirs'][ $direction ] ?? $direction );
		}

		return match ( $direction ) {
			'up'       => 'scale' === $row ? esc_html__( 'Scale Up', 'weeline' ) : esc_html__( 'Up', 'weeline' ),
			'down'     => 'scale' === $row ? esc_html__( 'Scale Down', 'weeline' ) : esc_html__( 'Down', 'weeline' ),
			'up-down'  => esc_html__( 'Scale Up-Down', 'weeline' ),
			'down-up'  => esc_html__( 'Scale Down-Up', 'weeline' ),
			'left'     => esc_html__( 'Left', 'weeline' ),
			'right'    => esc_html__( 'Right', 'weeline' ),
			'in'       => esc_html__( 'Fade In', 'weeline' ),
			'out'      => esc_html__( 'Fade Out', 'weeline' ),
			'in-out'   => esc_html__( 'Fade In-Out', 'weeline' ),
			'out-in'   => esc_html__( 'Fade Out-In', 'weeline' ),
			'cw'       => esc_html__( 'Clockwise', 'weeline' ),
			'ccw'      => esc_html__( 'Counter-clockwise', 'weeline' ),
			default    => '',
		};
	}

	/**
	 * The rows that are switched on, cleaned: row => direction, speed, range,
	 * points and easing.
	 *
	 * Nothing is on unless the master switch is. A direction outside the row's
	 * allow-list falls back to its default; speed is clamped to 0–10, the
	 * range's screen positions and the element's points to 0–100. A range
	 * still in its older two numbers keeps its start below its end.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @return array<string, array{dir: string, speed: string, from: int, to: int, sp: int, ep: int, ease: string}>
	 */
	public static function rows( array $settings ): array {
		$rows = array();

		if ( 'yes' !== ( $settings['weeline_scroll_fx'] ?? '' ) ) {
			return $rows;
		}

		foreach ( self::table() as $row => $directions ) {
			$key = 'weeline_sfx_' . $row;

			if ( 'yes' !== ( $settings[ $key ] ?? '' ) ) {
				continue;
			}

			$dir   = $settings[ $key . '_dir' ] ?? '';
			$speed = $settings[ $key . '_speed' ] ?? '';

			$start_at = $settings[ $key . '_start_at' ] ?? '';
			$end_at   = $settings[ $key . '_end_at' ] ?? '';
			$legacy   = ! is_numeric( $start_at ) && ! is_numeric( $end_at );

			$from = is_numeric( $start_at ) ? 100 - self::clamp_int( $start_at, 100, 0, 100 ) : self::clamp_int( $settings[ $key . '_from' ] ?? '', 0, 0, 99 );
			$to   = is_numeric( $end_at ) ? 100 - self::clamp_int( $end_at, 0, 0, 100 ) : self::clamp_int( $settings[ $key . '_to' ] ?? '', 100, 1, 100 );

			if ( $legacy && $to <= $from ) {
				$to = $from + 1;
			}

			$rows[ $row ] = array(
				'dir'   => is_string( $dir ) && in_array( $dir, $directions, true ) ? $dir : $directions[0],
				'speed' => Vocabulary::number( is_numeric( $speed ) ? max( 0.0, min( 10.0, (float) $speed ) ) : (float) self::DEFAULT_SPEED ),
				'from'  => $from,
				'to'    => $to,
				'sp'    => self::point( $settings, $key . '_start', 0 ),
				'ep'    => self::point( $settings, $key . '_end', 100 ),
				'ease'  => self::ease( $settings[ $key . '_ease' ] ?? '' ),
			);
		}

		return $rows;
	}

	/**
	 * Which point of the element an end measures, % down it.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param string               $key      The end's key, without `_edge` / `_point`.
	 * @param int                  $fallback An edge that is not set.
	 */
	private static function point( array $settings, string $key, int $fallback ): int {
		$edge = $settings[ $key . '_edge' ] ?? '';

		if ( 'custom' === $edge ) {
			return self::clamp_int( $settings[ $key . '_point' ] ?? '', $fallback, 0, 100 );
		}

		return is_string( $edge ) && isset( self::EDGES[ $edge ] ) ? self::EDGES[ $edge ] : $fallback;
	}

	/**
	 * Whether a stored row easing is kept: free's own, or an extension's.
	 *
	 * @param mixed $value Stored value.
	 */
	public static function ease_ok( mixed $value ): bool {
		return '' !== self::ease( $value ) || ( is_string( $value ) && isset( self::extra_eases()[ $value ] ) );
	}

	/**
	 * Easing choices an extension adds to every row (Weeline Pro: a curve and
	 * a spring of one's own), key => label. Kept on save; free does not write
	 * them in the attribute: the extension does (its own `ease-<row>`).
	 *
	 * @return array<string, string>
	 */
	public static function extra_eases(): array {
		/**
		 * Easing choices to add to every Scroll Effects row: key => label.
		 * A key free knows, or that is not a short lowercase word, is ignored.
		 *
		 * @param mixed $eases None by default.
		 */
		$added = apply_filters( 'weeline_scroll_effects_ease_options', array() );
		$out   = array();

		if ( ! is_array( $added ) ) {
			return $out;
		}

		foreach ( $added as $key => $label ) {
			if ( is_string( $key ) && is_string( $label ) && ! isset( Easing::options()[ $key ] ) && preg_match( '/^[a-z][a-z0-9-]{0,23}$/', $key ) ) {
				$out[ $key ] = $label;
			}
		}

		return $out;
	}

	/**
	 * A row's easing for the attribute: a named easing, a curve written as
	 * `cubic-bezier( … )` or `linear( … )`, or '' for linear.
	 *
	 * @param mixed $value Stored value.
	 */
	public static function ease( mixed $value ): string {
		if ( ! is_string( $value ) || '' === $value ) {
			return '';
		}

		if ( isset( Easing::options()[ $value ] ) ) {
			return $value;
		}

		return 1 === preg_match( '/^(cubic-bezier|linear)\([0-9.,%\s-]{1,1500}\)$/', $value ) ? $value : '';
	}

	/**
	 * The motion properties the switched-on rows drive — what Conflicts ranks.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @return array<int, string>
	 */
	public static function props( array $settings ): array {
		$props = array();
		$map   = Vocabulary::scroll_fx();

		foreach ( array_keys( self::rows( $settings ) ) as $row ) {
			$props[] = $map[ $row ];
		}

		return array_values( array_unique( $props ) );
	}

	/**
	 * The `data-weeline-scroll` value, or '' when no row runs.
	 *
	 * A row whose property a higher layer holds (`skip`, from Conflicts) is
	 * left out; the others still play.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param array<string, mixed> $resolved Conflicts::resolve() for this element.
	 */
	public static function value( array $settings, array $resolved ): string {
		$off  = (array) ( $resolved['off'] ?? array() );
		$lost = (array) ( $resolved['skip']['scroll_fx'] ?? array() );

		if ( ! empty( $off['scroll_fx'] ) ) {
			return '';
		}

		$parts = array();
		$eases = array();
		$map   = Vocabulary::scroll_fx();

		foreach ( self::rows( $settings ) as $row => $values ) {
			if ( in_array( $map[ $row ], $lost, true ) ) {
				continue;
			}

			$part = $row . ': ' . $values['dir'] . ' ' . $values['speed'] . ' ' . $values['from'] . ' ' . $values['to'];

			if ( 0 !== $values['sp'] || 100 !== $values['ep'] ) {
				$part .= ' ' . $values['sp'] . ' ' . $values['ep'];
			}

			$parts[] = $part;

			if ( '' !== $values['ease'] ) {
				$eases[] = 'ease-' . $row . ': ' . $values['ease'];
			}
		}

		if ( array() === $parts ) {
			return '';
		}

		$parts = array_merge( $parts, $eases );

		$smooth = $settings['weeline_sfx_smooth'] ?? '';

		if ( is_numeric( $smooth ) && self::DEFAULT_SMOOTH !== self::clamp_int( $smooth, self::DEFAULT_SMOOTH, 0, 10 ) ) {
			$parts[] = 'smooth: ' . self::clamp_int( $smooth, self::DEFAULT_SMOOTH, 0, 10 );
		}

		$origin = $settings['weeline_sfx_origin'] ?? '';

		if ( is_string( $origin ) && isset( self::ORIGINS[ $origin ] ) ) {
			$parts[] = 'origin: ' . $origin;
		}

		if ( 'page' === ( $settings['weeline_sfx_relative'] ?? '' ) ) {
			$parts[] = 'relative: page';
		}

		return Dsl::join( $parts );
	}

	/**
	 * A control value as a whole number inside a range; the fallback when it
	 * is not a number.
	 *
	 * @param mixed $value    Raw value.
	 * @param int   $fallback Value for anything that is not numeric.
	 * @param int   $min      Lowest allowed.
	 * @param int   $max      Highest allowed.
	 */
	private static function clamp_int( mixed $value, int $fallback, int $min, int $max ): int {
		$number = is_numeric( $value ) ? (int) round( (float) $value ) : $fallback;

		return max( $min, min( $max, $number ) );
	}
}
