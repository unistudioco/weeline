<?php
/**
 * Weeline — SVG Draw: outline shapes drawn in (or out) by their stroke.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

use Elementor\Controls_Manager;
use Weeline\Spec\Clean;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * One switch opens Start, Direction, Duration, Delay, Easing, Stagger, Fill,
 * Play Once, Repeat (with Hold, Rest and Starts Drawn) and a Target Selector.
 *
 * Written as `data-weeline-draw`, in the flat `key: value;` DSL the engine reads
 * with parseModuleAttr():
 *
 *   start: view; dir: in; dur: 1.5; delay: 0; ease: smooth; stagger: 0.1; fill: fade; once: 1; target: .logo path;
 *   … repeat: loop; hold: 1.5; rest: 0.5; drawn: 1;   (only while Repeat is on)
 *
 * Every key but `target` and the Repeat keys is always written, so the engine never needs to know
 * a default. `target` is left out when empty (every shape in the element).
 * Values hold no `;`, quote or brace; `ease` is one of Weeline's easing
 * words, which the motion kit resolves itself. Unknown keys are ignored by the
 * engine: Weeline Pro adds its own (`scrub:`) through `weeline_resolve`
 * and, with Pro off, the SVG simply stays fully drawn.
 *
 * What can be drawn (verified against Elementor 4.4.2 on the dev site, Q-071a):
 *   - Icon widget with an uploaded SVG: prints the file inline as `<svg>`
 *     inside `.elementor-icon` (Icons_Manager::render_uploaded_svg_icon()), so
 *     its shapes can be drawn.
 *   - Image widget: always prints `<img src="….svg">`; the browser gives page
 *     script no access to an SVG loaded that way, so it cannot be drawn.
 *   - HTML widget (and a container): an inline `<svg>` in the saved content
 *     stays in the stored data and in the rendered page unchanged, so it can
 *     be drawn, directly or through a Target Selector on a container.
 *     (Not checked: a user without `unfiltered_html`, whose HTML WordPress
 *     filters on save.)
 *
 * Draw owns `stroke-dasharray`, `stroke-dashoffset` and `fill-opacity` on the
 * element's SHAPES only, so it takes no row in Conflicts: it clashes with none
 * of the transform, opacity or filter layers on the element itself.
 *
 * Repeat (D-111): Off, Loop (draw, stay for Hold, clear, wait for Rest, draw
 * again) or Alternate (draw, stay for Hold, draw back the way it came, wait
 * for Rest). Starts Drawn (Draw in only): the shapes show whole first, stay
 * for Hold, then the cycle goes on, so a logo is mostly at rest and animates
 * now and then. Inside a Timeline, the Timeline's own Repeat decides.
 *
 * The stored control keys (`weeline_draw`, `weeline_draw_start`, `_dir`, `_duration`,
 * `_delay`, `_ease`, `_stagger`, `_fill`, `_once`, `_repeat`, `_hold`, `_rest`,
 * `_drawn`, `_target`) are data: never rename them.
 */
final class Draw {

	/**
	 * When the draw starts: in view (default) or on page load.
	 *
	 * @var array<int, string>
	 */
	public const STARTS = array( 'view', 'load' );

	/**
	 * Directions: draw in, draw out, or in then out.
	 *
	 * @var array<int, string>
	 */
	public const DIRS = array( 'in', 'out', 'in-out' );

	/**
	 * Fill: none (stroke only) or fade the fill in after the draw.
	 *
	 * @var array<int, string>
	 */
	public const FILLS = array( 'none', 'fade' );

	/**
	 * The easings Draw offers (a subset of Support\Easing); the first is the default.
	 *
	 * @var array<int, string>
	 */
	public const EASINGS = array( 'smooth', 'in-out', 'expo', 'sharp', 'overshoot', 'elastic', 'bounce', 'linear' );

	/**
	 * Duration in seconds: default, lowest, highest.
	 */
	public const DURATION = array(
		'default' => 1.5,
		'min'     => 0.1,
		'max'     => 10.0,
	);

	/**
	 * Delay in seconds: lowest, highest.
	 */
	public const DELAY = array(
		'min' => 0.0,
		'max' => 10.0,
	);

	/**
	 * Seconds between paths: 0 is off, highest.
	 */
	public const STAGGER = array(
		'min' => 0.0,
		'max' => 2.0,
	);

	/**
	 * Repeat: off (the default), loop, or alternate (D-111).
	 *
	 * @var array<int, string>
	 */
	public const REPEATS = array( 'off', 'loop', 'alternate' );

	/**
	 * Hold in seconds (how long the drawn pose stays each round): default, lowest, highest.
	 */
	public const HOLD = array(
		'default' => 1.5,
		'min'     => 0.0,
		'max'     => 30.0,
	);

	/**
	 * Rest in seconds (the wait before the next round): default, lowest, highest.
	 */
	public const REST = array(
		'default' => 0.5,
		'min'     => 0.0,
		'max'     => 30.0,
	);

	/**
	 * Most characters a Target Selector keeps.
	 */
	public const TARGET_MAX = 120;

	/**
	 * The shapes Draw can outline: what an empty Target Selector means, and
	 * what Site\SiteMotion holds (path, line, circle, rect, polyline,
	 * polygon, ellipse).
	 *
	 * @var array<int, string>
	 */
	public const SHAPES = array( 'path', 'line', 'circle', 'rect', 'polyline', 'polygon', 'ellipse' );

	/**
	 * Add the group's controls to the Entrance tab, after the Entrance's own.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	public function register( $element ): void {
		$on = array( 'weeline_draw' => 'yes' );

		$element->add_control(
			'weeline_draw',
			array(
				'label'        => esc_html__( 'SVG Draw', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'separator'    => 'before',
				'description'  => esc_html__( 'Draw the outlines of an inline SVG in or out, on page load or when it scrolls into view.', 'weeline' ),
			)
		);

		$element->add_control(
			'weeline_draw_start',
			array(
				'label'     => esc_html__( 'Start', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => self::STARTS[0],
				'options'   => array(
					'view' => esc_html__( 'When in view', 'weeline' ),
					'load' => esc_html__( 'On page load', 'weeline' ),
				),
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_draw_dir',
			array(
				'label'     => esc_html__( 'Direction', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => self::DIRS[0],
				'options'   => array(
					'in'     => esc_html__( 'Draw in', 'weeline' ),
					'out'    => esc_html__( 'Draw out', 'weeline' ),
					'in-out' => esc_html__( 'In-out (draws in, then out)', 'weeline' ),
				),
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_draw_duration',
			array(
				'label'     => esc_html__( 'Draw Duration (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => self::DURATION['default'],
				'min'       => self::DURATION['min'],
				'max'       => self::DURATION['max'],
				'step'      => 0.1,
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_draw_delay',
			array(
				'label'     => esc_html__( 'Draw Delay (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0,
				'min'       => self::DELAY['min'],
				'max'       => self::DELAY['max'],
				'step'      => 0.05,
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_draw_ease',
			array(
				'label'     => esc_html__( 'Draw Easing', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => self::EASINGS[0],
				'options'   => array_intersect_key( Easing::options(), array_flip( self::EASINGS ) ),
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_draw_stagger',
			array(
				'label'       => esc_html__( 'Stagger Paths (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 0,
				'min'         => self::STAGGER['min'],
				'max'         => self::STAGGER['max'],
				'step'        => 0.01,
				'description' => esc_html__( 'Seconds between one path and the next. 0 draws them all together.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_draw_fill',
			array(
				'label'       => esc_html__( 'Fill', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => self::FILLS[0],
				'options'     => array(
					'none' => esc_html__( 'Stroke only', 'weeline' ),
					'fade' => esc_html__( 'Fade the fill in after drawing', 'weeline' ),
				),
				'description' => esc_html__( 'Only shapes with a stroke are drawn; fill-only artwork has no outline to draw.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_draw_once',
			array(
				'label'        => esc_html__( 'Play Once', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => 'yes',
				'description'  => esc_html__( 'Off draws it again every time it enters the screen.', 'weeline' ),
				'condition'    => $on,
			)
		);

		$repeating = array(
			'weeline_draw'        => 'yes',
			'weeline_draw_repeat' => array( 'loop', 'alternate' ),
		);

		$element->add_control(
			'weeline_draw_repeat',
			array(
				'label'       => esc_html__( 'Repeat', 'weeline' ),
				'type'        => Controls_Manager::CHOOSE,
				'default'     => self::REPEATS[0],
				'toggle'      => false,
				'options'     => array(
					'off'       => array(
						'title' => esc_html__( 'Off', 'weeline' ),
						'icon'  => 'eicon-ban',
					),
					'loop'      => array(
						'title' => esc_html__( 'Loop', 'weeline' ),
						'icon'  => 'eicon-sync',
					),
					'alternate' => array(
						'title' => esc_html__( 'Alternate', 'weeline' ),
						'icon'  => 'eicon-exchange',
					),
				),
				'description' => esc_html__( 'Loop draws it again from the start each round; Alternate draws it back the way it came. Inside a Timeline, the Timeline\'s Repeat decides.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_draw_hold',
			array(
				'label'       => esc_html__( 'Hold (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => self::HOLD['default'],
				'min'         => self::HOLD['min'],
				'max'         => self::HOLD['max'],
				'step'        => 0.1,
				'description' => esc_html__( 'How long it stays drawn each round.', 'weeline' ),
				'condition'   => $repeating,
			)
		);

		$element->add_control(
			'weeline_draw_rest',
			array(
				'label'       => esc_html__( 'Rest (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => self::REST['default'],
				'min'         => self::REST['min'],
				'max'         => self::REST['max'],
				'step'        => 0.1,
				'description' => esc_html__( 'The wait before the next round starts.', 'weeline' ),
				'condition'   => $repeating,
			)
		);

		$element->add_control(
			'weeline_draw_drawn',
			array(
				'label'        => esc_html__( 'Starts Drawn', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'Show it whole first, then start the rounds after the Hold: a logo that rests and animates now and then.', 'weeline' ),
				'condition'    => $repeating + array( 'weeline_draw_dir' => 'in' ),
			)
		);

		$element->add_control(
			'weeline_draw_target',
			array(
				'label'       => esc_html__( 'Target Selector', 'weeline' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '.logo path',
				'description' => esc_html__( 'CSS selector for the shapes inside this element. Empty draws every shape in it.', 'weeline' ),
				'ai'          => array( 'active' => false ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_draw_note',
			array(
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => esc_html__(
					'Only an inline SVG can be drawn. An SVG loaded as an image (the Image widget, a background) is not touched. Use the Icon widget with Upload SVG, or paste the SVG code into an HTML widget.',
					'weeline'
				),
				'content_classes' => 'elementor-panel-alert elementor-panel-alert-info',
				'condition'       => $on,
			)
		);
	}

	/**
	 * The attribute Draw writes for an element: `data-weeline-draw`, or nothing
	 * while the switch is off.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param string               $media    The device gate ('' for none).
	 * @return array<string, string>
	 */
	public function apply( array $settings, string $media ): array {
		$value = self::value( $settings );

		return '' === $value ? array() : array( 'data-weeline-draw' => Dsl::with_media( $value, $media ) );
	}

	/**
	 * The `data-weeline-draw` value, or '' while the switch is off.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	public static function value( array $settings ): string {
		$values = self::values( $settings );

		if ( null === $values ) {
			return '';
		}

		$parts = array(
			'start: ' . $values['start'],
			'dir: ' . $values['dir'],
			'dur: ' . Vocabulary::number( $values['duration'] ),
			'delay: ' . Vocabulary::number( $values['delay'] ),
			'ease: ' . $values['ease'],
			'stagger: ' . Vocabulary::number( $values['stagger'] ),
			'fill: ' . $values['fill'],
			'once: ' . ( $values['once'] ? '1' : '0' ),
		);

		// Written only while Repeat is on: a Draw without it keeps its attribute as before.
		if ( 'off' !== $values['repeat'] ) {
			$parts[] = 'repeat: ' . $values['repeat'];
			$parts[] = 'hold: ' . Vocabulary::number( $values['hold'] );
			$parts[] = 'rest: ' . Vocabulary::number( $values['rest'] );
			if ( $values['drawn'] ) {
				$parts[] = 'drawn: 1';
			}
		}

		if ( '' !== $values['target'] ) {
			$parts[] = 'target: ' . $values['target'];
		}

		return Dsl::join( $parts );
	}

	/**
	 * The settings, cleaned: numbers clamped, choices allow-listed, the
	 * selector sanitised. Null while the master switch is off.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @return array{start: string, dir: string, duration: float, delay: float, ease: string, stagger: float, fill: string, once: bool, repeat: string, hold: float, rest: float, drawn: bool, target: string}|null
	 */
	public static function values( array $settings ): ?array {
		if ( 'yes' !== ( $settings['weeline_draw'] ?? '' ) ) {
			return null;
		}

		$dir    = self::choice( $settings['weeline_draw_dir'] ?? '', self::DIRS );
		$repeat = self::choice( $settings['weeline_draw_repeat'] ?? '', self::REPEATS );

		return array(
			'start'    => self::choice( $settings['weeline_draw_start'] ?? '', self::STARTS ),
			'dir'      => $dir,
			'duration' => self::clamp( $settings['weeline_draw_duration'] ?? '', self::DURATION['default'], self::DURATION['min'], self::DURATION['max'] ),
			'delay'    => self::clamp( $settings['weeline_draw_delay'] ?? '', 0.0, self::DELAY['min'], self::DELAY['max'] ),
			'ease'     => self::choice( $settings['weeline_draw_ease'] ?? '', self::EASINGS ),
			'stagger'  => self::clamp( $settings['weeline_draw_stagger'] ?? '', 0.0, self::STAGGER['min'], self::STAGGER['max'] ),
			'fill'     => self::choice( $settings['weeline_draw_fill'] ?? '', self::FILLS ),
			// An unset switch is on (the control's default); an unchecked one stores ''.
			'once'     => 'yes' === ( $settings['weeline_draw_once'] ?? 'yes' ),
			'repeat'   => $repeat,
			'hold'     => self::clamp( $settings['weeline_draw_hold'] ?? '', self::HOLD['default'], self::HOLD['min'], self::HOLD['max'] ),
			'rest'     => self::clamp( $settings['weeline_draw_rest'] ?? '', self::REST['default'], self::REST['min'], self::REST['max'] ),
			// Only a repeating Draw in can start drawn (out starts drawn anyway; in-out starts and ends empty).
			'drawn'    => 'off' !== $repeat && 'in' === $dir && 'yes' === ( $settings['weeline_draw_drawn'] ?? '' ),
			'target'   => self::target( $settings['weeline_draw_target'] ?? '' ),
		);
	}

	/**
	 * A Target Selector made safe for the attribute: tags, quotes, semicolons,
	 * braces, backslashes and control characters removed, spaces collapsed,
	 * at most 120 characters. The same cleaner as the Spec's `selector` type,
	 * so a pasted or saved selector reads the same everywhere.
	 *
	 * @param mixed $value Raw control value.
	 */
	public static function target( mixed $value ): string {
		return is_string( $value ) ? Clean::selector( $value, self::TARGET_MAX ) : '';
	}

	/**
	 * What the editor's twins read: every choice and limit.
	 *
	 * @return array<string, mixed>
	 */
	public static function export(): array {
		return array(
			'starts'   => self::STARTS,
			'dirs'     => self::DIRS,
			'fills'    => self::FILLS,
			'easings'  => self::EASINGS,
			'duration' => self::DURATION,
			'delay'    => self::DELAY,
			'stagger'  => self::STAGGER,
			'repeats'  => self::REPEATS,
			'hold'     => self::HOLD,
			'rest'     => self::REST,
			'target'   => array( 'max' => self::TARGET_MAX ),
			'shapes'   => self::SHAPES,
		);
	}

	/**
	 * A value from an allow-list; the list's first entry (the default) when
	 * it is not on it.
	 *
	 * @param mixed             $value   Raw value.
	 * @param array<int,string> $allowed The choices.
	 */
	private static function choice( mixed $value, array $allowed ): string {
		return is_string( $value ) && in_array( $value, $allowed, true ) ? $value : $allowed[0];
	}

	/**
	 * A number inside a range; the fallback when it is not a number.
	 *
	 * @param mixed $value    Raw value.
	 * @param float $fallback Value for anything that is not numeric.
	 * @param float $min      Lowest allowed.
	 * @param float $max      Highest allowed.
	 */
	private static function clamp( mixed $value, float $fallback, float $min, float $max ): float {
		$number = is_numeric( $value ) ? (float) $value : $fallback;

		return is_finite( $number ) ? max( $min, min( $max, $number ) ) : $fallback;
	}
}
