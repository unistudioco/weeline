<?php
/**
 * Weeline — the Entrance tab.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

use Elementor\Controls_Manager;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * How an element arrives, and what it does once it has.
 *
 * Entrance = None, Reveal, Split Text, or Timeline (which plays its children's
 * own entrances in order, and their Then Loop with them — an animated UI
 * mock-up is one). A Reveal or Split Text starts when it scrolls into view.
 * Its look comes from the effect library (Vocabulary) and the Customize
 * popover. Then Loop keeps it moving after.
 *
 * Writes `data-weeline-motion` / `data-weeline-split`, `data-weeline-timeline` and
 * `data-weeline-loop` (assets/src/js/engine/), and `data-weeline-dim` on an
 * entrance that starts at an opacity only (dim_level()).
 */
final class EntranceTab {

	/**
	 * Conditions reused below.
	 */
	private const ANIMATED = array( 'weeline_type' => array( 'reveal', 'split' ) );

	/**
	 * When an entrance may start. 'view' is the only start Weeline offers
	 * itself; an extension may hand back the others through the
	 * `weeline_entrance_starts` filter (Module::entrance_start()):
	 *   intro  after the page intro has cleared (the engine's `intro` key)
	 *   stage  when its item becomes active — the extension's host plays it,
	 *          so Weeline writes no entrance attribute for it
	 */
	public const STARTS = array( 'view', 'intro', 'stage' );

	/**
	 * Add the tab's controls (the tab itself is opened by Module).
	 *
	 * There is no Starts When control: an entrance starts when it is scrolled
	 * into view, the one start Weeline has. An extension that adds starts
	 * adds the control (`weeline_starts`) through `weeline_register_controls`.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	public function register( $element ): void {
		$element->add_control(
			'weeline_type',
			array(
				'label'   => esc_html__( 'Entrance', 'weeline' ),
				'type'    => Controls_Manager::SELECT,
				'default' => '',
				'options' => self::types(),
			)
		);

		$this->register_effect( $element );
		$this->register_timing( $element );
		$this->register_timeline( $element );
		$this->register_loop( $element );
	}

	/**
	 * The Entrance choices.
	 *
	 * @return array<string, string>
	 */
	public static function types(): array {
		$types = array(
			''         => esc_html__( 'None', 'weeline' ),
			'reveal'   => esc_html__( 'Reveal', 'weeline' ),
			'split'    => esc_html__( 'Split Text', 'weeline' ),
			'timeline' => esc_html__( 'Timeline (sequence children)', 'weeline' ),
		);

		/**
		 * The Entrance choices, value => label.
		 *
		 * An extension adds a type of its own here and writes its attributes
		 * through `weeline_resolve`; its controls go in through
		 * `weeline_register_controls`. With the extension switched off, an
		 * element that stored its type writes no entrance and stays visible.
		 *
		 * @param array<string, string> $types Value => label.
		 */
		return self::choices( apply_filters( 'weeline_entrance_types', $types ), $types );
	}

	/**
	 * A filtered SELECT option list: value => label, labels escaped, or the
	 * list before the filter when an extension returned something else.
	 *
	 * @param mixed                 $filtered What the filter returned.
	 * @param array<string, string> $fallback The list before the filter.
	 * @return array<string, string>
	 */
	private static function choices( mixed $filtered, array $fallback ): array {
		if ( ! is_array( $filtered ) ) {
			return $fallback;
		}

		$choices = array();

		foreach ( $filtered as $value => $label ) {
			if ( is_scalar( $label ) ) {
				$choices[ (string) $value ] = esc_html( (string) $label );
			}
		}

		return $choices;
	}

	/**
	 * The effect library and Split Text's own options. (Customize — tuning
	 * an effect's values — is Weeline Pro, D-35.)
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_effect( $element ): void {
		$groups = array();

		foreach ( Vocabulary::grouped_options() as $group => $args ) {
			$groups[ 'group-' . $group ] = $args;
		}

		$options = Vocabulary::options();

		$element->add_control(
			'weeline_effect',
			array(
				'label'     => esc_html__( 'Effect', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'fade-up',
				'options'   => $options,
				'groups'    => $groups,
				'condition' => self::ANIMATED,
			)
		);

		$element->add_control(
			'weeline_split_by',
			array(
				'label'     => esc_html__( 'Split By', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'words,lines',
				'options'   => array(
					'words,lines' => esc_html__( 'Words + Lines', 'weeline' ),
					'words'       => esc_html__( 'Words', 'weeline' ),
					'lines'       => esc_html__( 'Lines', 'weeline' ),
					'chars'       => esc_html__( 'Characters', 'weeline' ),
				),
				'condition' => array( 'weeline_type' => 'split' ),
			)
		);

		$element->add_control(
			'weeline_split_mask',
			array(
				'label'       => esc_html__( 'Mask Each', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => '',
				'options'     => array(
					''      => esc_html__( 'Off', 'weeline' ),
					'lines' => esc_html__( 'Line', 'weeline' ),
					'words' => esc_html__( 'Word', 'weeline' ),
					'chars' => esc_html__( 'Character', 'weeline' ),
				),
				'description' => esc_html__(
					'Each piece slides out from behind its own edge, the classic editorial reveal. Pair it with Fade Up or Offset Y.',
					'weeline'
				),
				'condition'   => array( 'weeline_type' => 'split' ),
			)
		);
	}

	/**
	 * Duration, delay, easing, how often it plays, and who it moves.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_timing( $element ): void {
		$element->add_control(
			'weeline_duration',
			array(
				'label'     => esc_html__( 'Duration (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0.8,
				'min'       => 0.1,
				'max'       => 5,
				'step'      => 0.1,
				'condition' => self::ANIMATED,
			)
		);

		$element->add_control(
			'weeline_delay',
			array(
				'label'       => esc_html__( 'Delay (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'max'         => 10,
				'step'        => 0.05,
				'placeholder' => '0',
				'condition'   => self::ANIMATED,
			)
		);

		$element->add_control(
			'weeline_ease',
			array(
				'label'     => esc_html__( 'Easing', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => '',
				'options'   => array( '' => esc_html__( 'Default', 'weeline' ) ) + Easing::options(),
				'condition' => self::ANIMATED,
			)
		);

		$element->add_control(
			'weeline_plays',
			array(
				'label'     => esc_html__( 'Plays', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'once',
				'options'   => array(
					'once'    => esc_html__( 'Once', 'weeline' ),
					'every'   => esc_html__( 'Every time it enters', 'weeline' ),
					'reverse' => esc_html__( 'And reverses when it leaves', 'weeline' ),
				),
				'condition' => self::ANIMATED,
			)
		);

		$element->add_control(
			'weeline_selector',
			array(
				'label'       => esc_html__( 'Target Selector', 'weeline' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '.some-child-class',
				'description' => esc_html__(
					'Animate a nested child instead of this element itself. Leave empty to animate this element (or, with Stagger on, its direct children).',
					'weeline'
				),
				'ai'          => array( 'active' => false ),
				'condition'   => array( 'weeline_type' => 'reveal' ),
			)
		);

		$element->add_control(
			'weeline_stagger',
			array(
				'label'        => esc_html__( 'Stagger', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
				'description'  => esc_html__(
					'Reveal: animate the direct children (or every Target Selector match) one after another. Split Text: the pieces one after another.',
					'weeline'
				),
				'condition'    => self::ANIMATED,
			)
		);

		$element->start_popover();

		$element->add_control(
			'weeline_stagger_duration',
			array(
				'label'     => esc_html__( 'Stagger (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0.12,
				'min'       => 0,
				'max'       => 2,
				'step'      => 0.01,
				'condition' => self::ANIMATED + array( 'weeline_stagger' => 'yes' ),
			)
		);

		$element->end_popover();

		$element->add_control(
			'weeline_position',
			array(
				'label'       => esc_html__( 'Sequence Position', 'weeline' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '0.4',
				'description' => esc_html__(
					'Only inside a Timeline parent — when this element starts, in seconds from the start of the Timeline. Leave empty to follow the one before.',
					'weeline'
				),
				'ai'          => array( 'active' => false ),
				'condition'   => self::ANIMATED,
			)
		);
	}

	/**
	 * Timeline: plays its children's entrances in order.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_timeline( $element ): void {
		$only = array( 'weeline_type' => 'timeline' );

		$element->add_control(
			'weeline_timeline_notice',
			array(
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => esc_html__(
					// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
					'Plays this element\'s children in order: give each child its own Reveal or Split Text; its Delay is the gap after the one before, or its Sequence Position decides when it starts (seconds from the start).',
					'weeline'
				),
				'content_classes' => 'elementor-panel-alert elementor-panel-alert-info',
				'condition'       => $only,
			)
		);

		// Opens the Timeline dock under the canvas (assets/src/js/editor/dock/).
		// The Motion panel's summary hears the same button and opens the panel
		// with it, so the dock follows.
		$element->add_control(
			'weeline_timeline_dock',
			array(
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => '<button type="button" class="elementor-button weeline-dock-open" data-weeline-timeline-open>' // kses-exempt -- panel-only button.
					. esc_html__( 'Open Timeline Editor', 'weeline' )
					. '</button>',
				'content_classes' => 'weeline-dock-open-wrap',
				'condition'       => $only,
			)
		);

		// The dock's named markers on its ruler: `[{"t":1.2,"name":"Click"}]`
		// (seconds, in time order, names up to 40 characters), '' for none.
		// Editor-only: nothing reads them on the page, so a change never
		// re-renders the element. Stored data: the key and the format are kept.
		$element->add_control(
			'weeline_timeline_markers',
			array(
				'type'        => Controls_Manager::HIDDEN,
				'default'     => '',
				'render_type' => 'none',
			)
		);

		$element->add_control(
			'weeline_timeline_trigger',
			array(
				'label'       => esc_html__( 'Trigger', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'autoplay',
				'options'     => self::timeline_triggers(),
				'description' => esc_html__( 'Autoplay: as the page opens. In View: as it comes on screen.', 'weeline' ),
				'condition'   => $only,
			)
		);

		$element->add_control(
			'weeline_timeline_visible_note',
			array(
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => esc_html__(
					// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
					'Plays from the start each time it comes into view, or its Tab, Accordion item, Swapper slide, Popup or Offcanvas opens, and pauses while it cannot be seen.',
					'weeline'
				),
				'content_classes' => 'elementor-descriptor',
				'condition'       => $only + array( 'weeline_timeline_trigger' => 'visible' ),
			)
		);

		$element->add_control(
			'weeline_timeline_replay',
			array(
				'label'       => esc_html__( 'Replays', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => '',
				'options'     => array(
					''      => esc_html__( 'Every time it shows', 'weeline' ),
					'first' => esc_html__( 'First time only', 'weeline' ),
				),
				'description' => esc_html__(
					'First time only: afterwards it carries on where it stopped, and a finished sequence stays finished.',
					'weeline'
				),
				'condition'   => $only + array( 'weeline_timeline_trigger' => 'visible' ),
			)
		);

		$element->add_control(
			'weeline_timeline_repeat',
			array(
				'label'       => esc_html__( 'Repeat', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 0,
				'min'         => -1,
				'description' => esc_html__( '-1 = forever. A repeating Timeline pauses while out of sight.', 'weeline' ),
				'condition'   => $only,
			)
		);

		$repeats = array(
			array(
				'name'     => 'weeline_type',
				'operator' => '===',
				'value'    => 'timeline',
			),
			array(
				'name'     => 'weeline_timeline_repeat',
				'operator' => '!in',
				'value'    => array( 0, '0', '' ),
			),
		);

		$element->add_control(
			'weeline_timeline_hold',
			array(
				'label'       => esc_html__( 'Hold at End (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'max'         => 30,
				'step'        => 0.1,
				'placeholder' => '0',
				'description' => esc_html__(
					'How long the finished sequence stays on screen before the next round. Loops keep moving meanwhile.',
					'weeline'
				),
				'conditions'  => array( 'terms' => $repeats ),
			)
		);

		$element->add_control(
			'weeline_timeline_fade',
			array(
				'label'       => esc_html__( 'Fade Out Before Repeat (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'max'         => 5,
				'step'        => 0.05,
				'placeholder' => '0',
				'description' => esc_html__(
					'Fades the whole sequence out at the end of each round, so the next one starts on a clean slate.',
					'weeline'
				),
				'conditions'  => array(
					'terms' => array_merge(
						$repeats,
						array(
							array(
								'name'     => 'weeline_timeline_yoyo',
								'operator' => '!==',
								'value'    => 'yes',
							),
						)
					),
				),
			)
		);

		$element->add_control(
			'weeline_timeline_gap',
			array(
				'label'       => esc_html__( 'Wait Before Next Round (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'max'         => 30,
				'step'        => 0.1,
				'placeholder' => '0',
				'description' => esc_html__(
					'A pause after each round has ended (and faded out) before the next one starts.',
					'weeline'
				),
				'conditions'  => array( 'terms' => $repeats ),
			)
		);

		$element->add_control(
			'weeline_timeline_yoyo',
			array(
				'label'     => esc_html__( 'Alternate', 'weeline' ),
				'type'      => Controls_Manager::SWITCHER,
				'default'   => '',
				'condition' => $only,
			)
		);

		$element->add_control(
			'weeline_timeline_delay',
			array(
				'label'     => esc_html__( 'Delay (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0,
				'min'       => 0,
				'condition' => $only,
			)
		);

		$element->add_control(
			'weeline_timeline_reduced',
			array(
				'label'       => esc_html__( 'Reduced Motion', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => '',
				'options'     => array(
					''     => esc_html__( 'Show at once', 'weeline' ),
					'fade' => esc_html__( 'Fade only', 'weeline' ),
					'play' => esc_html__( 'Play as designed', 'weeline' ),
				),
				'description' => esc_html__(
					'For visitors who ask for less motion. Fade only: same order and timing, nothing moves. Play as designed: for essential motion.',
					'weeline'
				),
				'condition'   => $only,
			)
		);
	}

	/**
	 * How a Timeline may start.
	 *
	 * @return array<string, string>
	 */
	public static function timeline_triggers(): array {
		$triggers = array(
			'autoplay' => esc_html__( 'Autoplay', 'weeline' ),
			'visible'  => esc_html__( 'In View', 'weeline' ),
		);

		/**
		 * How a Timeline may start, value => label. Weeline plays
		 * 'autoplay' (on page load) and 'visible' (in view).
		 *
		 * An extension that adds a trigger here also registers its runtime
		 * (`weeline.timelines.extend( { triggers } )`) and writes the
		 * trigger's key into `data-weeline-timeline` through `weeline_resolve`.
		 * With the extension switched off, the Timeline starts on page load,
		 * so nothing stays in its start pose, unseen.
		 *
		 * @param array<string, string> $triggers Value => label.
		 */
		return self::choices( apply_filters( 'weeline_timeline_triggers', $triggers ), $triggers );
	}

	/**
	 * Then Loop: an idle motion that keeps going after the entrance.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_loop( $element ): void {
		$element->add_control(
			'weeline_loop_on',
			array(
				'label'        => esc_html__( 'Loop', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
				'description'  => esc_html__(
					// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
					'Keeps moving after the entrance, and pauses while off screen — for floating shapes, badges and glows. Inside a Timeline it starts as its element arrives.',
					'weeline'
				),
				'separator'    => 'before',
			)
		);

		$element->start_popover();

		$on = array( 'weeline_loop_on' => 'yes' );

		$element->add_control(
			'weeline_loop',
			array(
				'label'     => esc_html__( 'Motion', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'float',
				'options'   => self::loop_options(),
				'groups'    => self::loop_groups(),
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_loop_shine',
			array(
				'label'       => esc_html__( 'Shine Color', 'weeline' ),
				'type'        => Controls_Manager::COLOR,
				'description' => esc_html__( 'The band that sweeps across — a light tint on a dark block, a dark one on a light block.', 'weeline' ),
				'selectors'   => array( '{{WRAPPER}}' => '--weeline-shimmer-color: {{VALUE}};' ),
				'condition'   => $on + array( 'weeline_loop' => 'shimmer' ),
			)
		);

		$element->add_control(
			'weeline_loop_duration',
			array(
				'label'     => esc_html__( 'Cycle (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 4,
				'min'       => 0.2,
				'max'       => 60,
				'step'      => 0.1,
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_loop_amount',
			array(
				'label'     => esc_html__( 'Strength', 'weeline' ),
				'type'      => Controls_Manager::SLIDER,
				'default'   => array( 'size' => 5 ),
				'range'     => array(
					'px' => array(
						'min'  => 1,
						'max'  => 10,
						'step' => 1,
					),
				),
				'condition' => $on + array( 'weeline_loop!' => array( 'spin' ) ),
			)
		);

		$element->add_control(
			'weeline_loop_reverse',
			array(
				'label'        => esc_html__( 'Reverse Direction', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'condition'    => $on + array( 'weeline_loop!' => Vocabulary::LOOPS_UNDIRECTED ),
			)
		);

		$element->add_control(
			'weeline_loop_gap',
			array(
				'label'       => esc_html__( 'Rest Between Cycles (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'max'         => 60,
				'step'        => 0.1,
				'placeholder' => '0',
				'description' => esc_html__( 'Stands still this long after each cycle — shake, wait, shake again.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_loop_count',
			array(
				'label'       => esc_html__( 'Times', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'max'         => 100,
				'step'        => 1,
				'placeholder' => esc_html__( 'Forever', 'weeline' ),
				'description' => esc_html__( 'How many cycles it plays, then rests — 1 for a single pulse.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_loop_offset',
			array(
				'label'       => esc_html__( 'Start Offset (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'max'         => 30,
				'step'        => 0.05,
				'placeholder' => '0',
				'description' => esc_html__(
					// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
					'Waits this long before the first cycle, so neighbours with the same loop move one after another.',
					'weeline'
				),
				'condition'   => $on,
				'separator'   => 'before',
			)
		);

		$element->add_control(
			'weeline_loop_random',
			array(
				'label'        => esc_html__( 'Random Offset', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'Adds up to one cycle at random, so a page of floating shapes never moves in step.', 'weeline' ),
				'condition'    => $on,
			)
		);

		$element->add_control(
			'weeline_loop_organic',
			array(
				'label'        => esc_html__( 'Organic', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'Each cycle comes out a little different in size and pace, like something alive.', 'weeline' ),
				'condition'    => $on + array( 'weeline_loop!' => 'shimmer' ),
			)
		);

		$this->register_loop_anchor( $element, $on + array( 'weeline_loop!' => array( 'shimmer', 'blink', 'drift', 'float', 'orbit', 'figure8', 'shake' ) ) );

		$element->add_control(
			'weeline_loop_play',
			array(
				'label'       => esc_html__( 'Plays', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => '',
				'options'     => array(
					''            => esc_html__( 'Always', 'weeline' ),
					'hover-pause' => esc_html__( 'Always, paused on hover', 'weeline' ),
					'hover'       => esc_html__( 'Only while hovered', 'weeline' ),
				),
				'description' => esc_html__(
					// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
					'Inside a Timeline the loop follows the Timeline instead. Touch screens have no hover: Only While Hovered stays still there.',
					'weeline'
				),
				'condition'   => $on,
				'separator'   => 'before',
			)
		);

		if ( 'container' === $element->get_name() ) {
			$element->add_control(
				'weeline_loop_wave',
				array(
					'label'        => esc_html__( 'Wave Through Children', 'weeline' ),
					'type'         => Controls_Manager::SWITCHER,
					'return_value' => 'yes',
					'default'      => '',
					'description'  => esc_html__(
						// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
						'Moves each child instead of the container, one after another — three typing dots from one setting.',
						'weeline'
					),
					'condition'    => $on,
					'separator'    => 'before',
				)
			);

			$element->add_control(
				'weeline_loop_wave_delay',
				array(
					'label'     => esc_html__( 'Delay Between (s)', 'weeline' ),
					'type'      => Controls_Manager::NUMBER,
					'default'   => 0.15,
					'min'       => 0,
					'max'       => 10,
					'step'      => 0.05,
					'condition' => $on + array( 'weeline_loop_wave' => 'yes' ),
				)
			);
		}

		$element->end_popover();
	}

	/**
	 * The Then Loop motions, flat — for the control's options and validation.
	 *
	 * @return array<string, string>
	 */
	public static function loop_options(): array {
		$options = array();

		foreach ( self::loop_groups() as $group ) {
			$options += $group['options'];
		}

		return $options;
	}

	/**
	 * The Then Loop motions, grouped as the dropdown shows them.
	 *
	 * @return array<string, array{label: string, options: array<string, string>}>
	 */
	private static function loop_groups(): array {
		return array(
			'group-drift'     => array(
				'label'   => esc_html__( 'Drift', 'weeline' ),
				'options' => array(
					'float'   => esc_html__( 'Float', 'weeline' ),
					'drift'   => esc_html__( 'Drift', 'weeline' ),
					'orbit'   => esc_html__( 'Orbit', 'weeline' ),
					'figure8' => esc_html__( 'Figure 8', 'weeline' ),
					'bob'     => esc_html__( 'Bob', 'weeline' ),
				),
			),
			'group-scale'     => array(
				'label'   => esc_html__( 'Scale', 'weeline' ),
				'options' => array(
					'pulse'     => esc_html__( 'Pulse', 'weeline' ),
					'breathe'   => esc_html__( 'Breathe', 'weeline' ),
					'heartbeat' => esc_html__( 'Heartbeat', 'weeline' ),
					'jelly'     => esc_html__( 'Jelly', 'weeline' ),
				),
			),
			'group-rotate'    => array(
				'label'   => esc_html__( 'Rotate', 'weeline' ),
				'options' => array(
					'spin'   => esc_html__( 'Spin', 'weeline' ),
					'wiggle' => esc_html__( 'Wiggle', 'weeline' ),
					'swing'  => esc_html__( 'Swing', 'weeline' ),
					'rock'   => esc_html__( 'Rock', 'weeline' ),
					'tilt'   => esc_html__( 'Tilt 3D', 'weeline' ),
				),
			),
			'group-attention' => array(
				'label'   => esc_html__( 'Attention', 'weeline' ),
				'options' => array(
					'shake'  => esc_html__( 'Shake', 'weeline' ),
					'bounce' => esc_html__( 'Bounce', 'weeline' ),
					'tada'   => esc_html__( 'Tada', 'weeline' ),
				),
			),
			'group-skeleton'  => array(
				'label'   => esc_html__( 'Skeleton Loading', 'weeline' ),
				'options' => array(
					'blink'   => esc_html__( 'Blink (pulse)', 'weeline' ),
					'shimmer' => esc_html__( 'Shimmer', 'weeline' ),
				),
			),
		);
	}

	/**
	 * Anchor Point: where Swing, Wiggle, Spin and the scales pivot.
	 *
	 * @param \Elementor\Controls_Stack $element   The control stack being built.
	 * @param array<string, mixed>      $condition When the motion turns or scales.
	 */
	private function register_loop_anchor( $element, array $condition ): void {
		$element->add_control(
			'weeline_loop_origin_x',
			array(
				'label'     => esc_html__( 'X Anchor Point', 'weeline' ),
				'type'      => Controls_Manager::CHOOSE,
				'default'   => '',
				'options'   => array(
					'left'   => array(
						'title' => esc_html__( 'Left', 'weeline' ),
						'icon'  => 'eicon-h-align-left',
					),
					'center' => array(
						'title' => esc_html__( 'Center', 'weeline' ),
						'icon'  => 'eicon-h-align-center',
					),
					'right'  => array(
						'title' => esc_html__( 'Right', 'weeline' ),
						'icon'  => 'eicon-h-align-right',
					),
				),
				'condition' => $condition,
			)
		);

		$element->add_control(
			'weeline_loop_origin_y',
			array(
				'label'       => esc_html__( 'Y Anchor Point', 'weeline' ),
				'type'        => Controls_Manager::CHOOSE,
				'default'     => '',
				'options'     => array(
					'top'    => array(
						'title' => esc_html__( 'Top', 'weeline' ),
						'icon'  => 'eicon-v-align-top',
					),
					'center' => array(
						'title' => esc_html__( 'Center', 'weeline' ),
						'icon'  => 'eicon-v-align-middle',
					),
					'bottom' => array(
						'title' => esc_html__( 'Bottom', 'weeline' ),
						'icon'  => 'eicon-v-align-bottom',
					),
				),
				'description' => esc_html__(
					// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
					'Where it turns and grows from. Empty keeps the motion\'s own: Swing hangs from the top, Rock and Bounce stand on the bottom.',
					'weeline'
				),
				'condition'   => $condition,
			)
		);
	}

	/**
	 * Then Loop's options beyond the motion itself, as DSL parts — what
	 * engine/loop.js reads besides type, duration and amount.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param string               $loop     The loop type.
	 * @param bool                 $wave     Whether it waves through the children.
	 * @return array<int, string>
	 */
	private static function loop_extra_parts( array $settings, string $loop, bool $wave ): array {
		$parts  = array();
		$number = static fn( string $key, float $max ): float => max( 0.0, min( $max, (float) ( $settings[ $key ] ?? 0 ) ) );

		if ( 'yes' === ( $settings['weeline_loop_reverse'] ?? '' ) && ! Vocabulary::loop_undirected( $loop ) ) {
			$parts[] = 'reverse: true';
		}

		foreach ( array(
			'gap'    => array( 'weeline_loop_gap', 60.0 ),
			'offset' => array( 'weeline_loop_offset', 30.0 ),
		) as $part => [ $key, $max ] ) {
			$value = $number( $key, $max );

			if ( $value > 0 ) {
				$parts[] = $part . ': ' . Vocabulary::number( $value );
			}
		}

		if ( 'yes' === ( $settings['weeline_loop_random'] ?? '' ) ) {
			$parts[] = 'random: true';
		}

		if ( 'yes' === ( $settings['weeline_loop_organic'] ?? '' ) && 'shimmer' !== $loop ) {
			$parts[] = 'organic: true';
		}

		$h = array(
			'left'   => '0%',
			'center' => '50%',
			'right'  => '100%',
		)[ (string) ( $settings['weeline_loop_origin_x'] ?? '' ) ] ?? '';
		$v = array(
			'top'    => '0%',
			'center' => '50%',
			'bottom' => '100%',
		)[ (string) ( $settings['weeline_loop_origin_y'] ?? '' ) ] ?? '';

		if ( '' !== $h ) {
			$parts[] = "originX: '" . $h . "'";
		}

		if ( '' !== $v ) {
			$parts[] = "originY: '" . $v . "'";
		}

		$play = (string) ( $settings['weeline_loop_play'] ?? '' );

		if ( in_array( $play, array( 'hover', 'hover-pause' ), true ) ) {
			$parts[] = "play: '" . $play . "'";
		}

		if ( $wave ) {
			$parts[] = 'wave: ' . Vocabulary::number( $number( 'weeline_loop_wave_delay', 10.0 ) );
		}

		return $parts;
	}

	/**
	 * The loop this element plays after its entrance, or '' — the Motion
	 * chosen under Then Loop, while Then Loop is on. A loop nobody knows (one
	 * from an extension that is switched off) plays nothing.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	public static function loop_type( array $settings ): string {
		if ( 'yes' !== ( $settings['weeline_loop_on'] ?? '' ) ) {
			return '';
		}

		$loop = (string) ( $settings['weeline_loop'] ?? 'float' );

		return null !== Vocabulary::loop( $loop ) ? $loop : '';
	}

	/**
	 * Whether the loop moves the Container's children, one after another,
	 * instead of the Container.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	public static function loop_wave( array $settings ): bool {
		return '' !== self::loop_type( $settings ) && 'yes' === ( $settings['weeline_loop_wave'] ?? '' );
	}

	/**
	 * The properties Then Loop moves on the element itself — for Conflicts.
	 * None when it waves through the children: they move, not the element.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @return array<int, string>
	 */
	public static function loop_props( array $settings ): array {
		$loop = self::loop_type( $settings );

		if ( '' === $loop || self::loop_wave( $settings ) ) {
			return array();
		}

		return Vocabulary::loop( $loop ) ?? array();
	}

	/**
	 * This tab's attributes for the element about to render, name => value.
	 *
	 * @param \Elementor\Element_Base $element  The element.
	 * @param array<string, mixed>    $settings Display settings.
	 * @param array<string, mixed>    $resolved Conflicts::resolve() for this element.
	 * @param string                  $media    Device gate ("Turn off on mobile"), or ''.
	 * @return array<string, string>
	 */
	public function apply( $element, array $settings, array $resolved, string $media ): array {
		$attrs  = array();
		$type   = (string) ( $settings['weeline_type'] ?? '' );
		$starts = (string) ( $settings['weeline_starts'] ?? 'view' );

		if ( in_array( $type, array( 'reveal', 'split' ), true ) ) {
			// An item start is played by the extension's host, which writes
			// its own attributes; anything else is a Reveal or Split Text.
			if ( 'stage' !== $starts ) {
				$attr  = 'split' === $type ? 'data-weeline-split' : 'data-weeline-motion';
				$value = $this->reveal_value( $settings, $resolved, 'split' === $type );

				if ( '' !== $value ) {
					$attrs[ $attr ] = Dsl::with_media( $value, $media );

					$dim = self::dim_level( self::entrance_vars( $settings, $resolved ) );

					if ( '' !== $dim ) {
						$attrs['data-weeline-dim'] = $dim;
					}
				}
			}
		} elseif ( 'timeline' === $type ) {
			$attrs['data-weeline-timeline'] = Dsl::with_media( $this->timeline_value( $settings ), $media );
		}

		$loop = $this->loop_value( $settings, $resolved );

		if ( '' !== $loop ) {
			$attrs['data-weeline-loop'] = Dsl::with_media( $loop, $media );
		}

		return $attrs;
	}

	/**
	 * The resolved starting vars and their clip end, minus what a pin takes.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param array<string, mixed> $resolved Conflicts::resolve() result.
	 * @return array{vars: array<string, int|float|string>, to: array<string, int|float|string>}
	 */
	public static function entrance_vars( array $settings, array $resolved = array() ): array {
		$state = Vocabulary::motion_vars( Conflicts::entrance_values( $settings ) );

		foreach ( (array) ( $resolved['skip']['entrance'] ?? array() ) as $prop ) {
			foreach ( 'skew' === $prop ? array( 'skewX', 'skewY' ) : array( (string) $prop ) as $key ) {
				unset( $state['vars'][ $key ], $state['to'][ $key ] );
			}
		}

		return $state;
	}

	/**
	 * The opacity a dimmed entrance is drawn at from the first paint, or ''.
	 *
	 * An entrance that starts at an opacity above 0 and changes nothing else
	 * (Dim In, or any effect Customize brings to that) needs no hiding: its
	 * start pose is the element itself, a little faded. The first-paint hold
	 * draws it at this opacity instead of hiding it (Site\SiteMotion::
	 * dim_css(), Atomic\Hold::rules()), so its text paints at once: a hero
	 * paragraph stays the page's Largest Contentful Paint at the first paint
	 * instead of waiting for every script on the page.
	 *
	 * Rounded to a step of 0.05 (Customize's own step), the steps dim_css()
	 * prints a rule for. A pose with movement, scale, blur or a clip is
	 * hidden as before: drawn at rest, it would jump when posed.
	 *
	 * @param array{vars: array<string, int|float|string>, to: array<string, int|float|string>} $state entrance_vars().
	 */
	public static function dim_level( array $state ): string {
		$vars = $state['vars'];
		unset( $vars['transformOrigin'] );

		if ( array() !== $state['to'] || array( 'opacity' ) !== array_keys( $vars ) ) {
			return '';
		}

		$opacity = (float) $vars['opacity'];

		if ( $opacity <= 0.0 || $opacity >= 1.0 ) {
			return '';
		}

		return Vocabulary::number( max( 1, min( 19, (int) round( $opacity * 20 ) ) ) / 20 );
	}

	/**
	 * The ease an entrance uses: the buyer's, the effect's own, or ''.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	public static function entrance_ease( array $settings ): string {
		$ease = Vocabulary::ease( (string) ( $settings['weeline_ease'] ?? '' ) );

		if ( '' === $ease ) {
			$ease = Vocabulary::preset_ease( (string) ( $settings['weeline_effect'] ?? '' ) );
		}

		return $ease;
	}

	/**
	 * Build the `data-weeline-motion` / `data-weeline-split` value.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param array<string, mixed> $resolved Conflicts::resolve() result.
	 * @param bool                 $is_split Whether this is Split Text.
	 */
	private function reveal_value( array $settings, array $resolved, bool $is_split ): string {
		$effect = (string) ( $settings['weeline_effect'] ?? 'fade-up' );

		// 'none' is not offered here; an element that stored it from an
		// extension's options (an entrance that only leaves) writes nothing.
		if ( 'none' === $effect ) {
			return '';
		}

		$state = self::entrance_vars( $settings, $resolved );
		$parts = array( 'from: ' . Vocabulary::literal( $state['vars'] ) );

		if ( array() !== $state['to'] ) {
			$parts[] = 'to: ' . Vocabulary::literal( $state['to'] );
		}

		if ( 'intro' === ( $settings['weeline_starts'] ?? 'view' ) ) {
			$parts[] = 'intro: true';
		} else {
			$parts[] = 'scroll: true';

			$plays = (string) ( $settings['weeline_plays'] ?? 'once' );

			if ( 'every' === $plays ) {
				$parts[] = "toggleActions: 'restart none restart none'";
			} elseif ( 'reverse' === $plays ) {
				$parts[] = "toggleActions: 'play reverse play reverse'";
			}
		}

		$parts[] = 'duration: ' . Vocabulary::number( (float) ( $settings['weeline_duration'] ?? 0.8 ) );

		$delay = (float) ( $settings['weeline_delay'] ?? 0 );

		if ( $delay > 0 ) {
			$parts[] = 'delay: ' . Vocabulary::number( $delay );
		}

		$ease = self::entrance_ease( $settings );

		if ( '' !== $ease ) {
			$parts[] = "ease: '" . $ease . "'";
		}

		if ( $is_split ) {
			$parts[] = "splitType: '" . Dsl::safe( (string) ( $settings['weeline_split_by'] ?? 'words,lines' ) ) . "'";

			$mask = (string) ( $settings['weeline_split_mask'] ?? '' );

			if ( in_array( $mask, array( 'lines', 'words', 'chars' ), true ) ) {
				$parts[] = "mask: '" . $mask . "'";
			}
		} else {
			$selector = trim( (string) ( $settings['weeline_selector'] ?? '' ) );

			if ( '' !== $selector ) {
				$parts[] = "selector: '" . Dsl::safe( $selector ) . "'";
			}
		}

		if ( 'yes' === ( $settings['weeline_stagger'] ?? '' ) ) {
			$parts[] = 'stagger: ' . Vocabulary::number( (float) ( $settings['weeline_stagger_duration'] ?? 0.12 ) );
		}

		$position = trim( (string) ( $settings['weeline_position'] ?? '' ) );

		if ( '' !== $position ) {
			$parts[] = "position: '" . Dsl::safe( $position ) . "'";
		}

		return Dsl::join( $parts );
	}

	/**
	 * Build the `data-weeline-timeline` value.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	private function timeline_value( array $settings ): string {
		$parts   = array();
		$trigger = (string) ( $settings['weeline_timeline_trigger'] ?? 'autoplay' );

		$repeat = (int) ( $settings['weeline_timeline_repeat'] ?? 0 );

		$yoyo = 'yes' === ( $settings['weeline_timeline_yoyo'] ?? '' );

		if ( 0 !== $repeat ) {
			$parts[] = 'repeat: ' . $repeat;

			$hold = (float) ( $settings['weeline_timeline_hold'] ?? 0 );
			$fade = (float) ( $settings['weeline_timeline_fade'] ?? 0 );

			if ( $hold > 0 ) {
				$parts[] = 'hold: ' . Vocabulary::number( min( 30, $hold ) );
			}

			if ( $fade > 0 && ! $yoyo ) {
				$parts[] = 'fade: ' . Vocabulary::number( min( 5, $fade ) );
			}

			$gap = (float) ( $settings['weeline_timeline_gap'] ?? 0 );

			if ( $gap > 0 ) {
				$parts[] = 'repeatDelay: ' . Vocabulary::number( min( 30, $gap ) );
			}
		}

		if ( $yoyo ) {
			$parts[] = 'yoyo: true';
		}

		$delay = (float) ( $settings['weeline_timeline_delay'] ?? 0 );

		if ( $delay > 0 ) {
			$parts[] = 'delay: ' . Vocabulary::number( $delay );
		}

		$reduced = (string) ( $settings['weeline_timeline_reduced'] ?? '' );

		if ( in_array( $reduced, array( 'fade', 'play' ), true ) ) {
			$parts[] = "reduced: '" . $reduced . "'";
		}

		if ( 'visible' === $trigger ) {
			$parts[] = 'visible: true';

			if ( 'first' === ( $settings['weeline_timeline_replay'] ?? '' ) ) {
				$parts[] = "replay: 'first'";
			}
		}

		return '' === Dsl::join( $parts ) ? 'autoplay: true;' : Dsl::join( $parts );
	}

	/**
	 * Build the `data-weeline-loop` value, or '' when there is no loop or nothing
	 * of it survives the conflict rule.
	 *
	 * `after` is how long the element's own entrance takes, so the loop picks
	 * up where it lands instead of fighting it.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param array<string, mixed> $resolved Conflicts::resolve() result.
	 */
	private function loop_value( array $settings, array $resolved ): string {
		$loop = self::loop_type( $settings );

		if ( '' === $loop ) {
			return '';
		}

		$wave  = self::loop_wave( $settings );
		$lost  = array_map( 'strval', (array) ( $resolved['skip']['loop'] ?? array() ) );
		$props = array_diff( self::loop_props( $settings ), $lost );

		if ( ! $wave && array() === $props ) {
			return '';
		}

		$amount = $settings['weeline_loop_amount'] ?? array( 'size' => 5 );
		$amount = is_array( $amount ) ? (float) ( $amount['size'] ?? 5 ) : (float) $amount;

		$parts = array(
			"type: '" . $loop . "'",
			'duration: ' . Vocabulary::number( max( 0.2, (float) ( $settings['weeline_loop_duration'] ?? 4 ) ) ),
			'amount: ' . Vocabulary::number( max( 1, min( 10, $amount ) ) ),
		);

		$count = (int) ( $settings['weeline_loop_count'] ?? 0 );

		if ( $count > 0 ) {
			$parts[] = 'count: ' . min( 100, $count );
		}

		if ( array() !== $lost ) {
			$parts[] = "skip: '" . implode( ',', $lost ) . "'";
		}

		$parts = array_merge( $parts, self::loop_extra_parts( $settings, $loop, $wave ) );

		$type   = (string) ( $settings['weeline_type'] ?? '' );
		$starts = (string) ( $settings['weeline_starts'] ?? 'view' );

		if ( in_array( $type, array( 'reveal', 'split' ), true ) && 'stage' !== $starts && 'none' !== ( $settings['weeline_effect'] ?? '' ) ) {
			$after = max( 0, (float) ( $settings['weeline_delay'] ?? 0 ) ) + (float) ( $settings['weeline_duration'] ?? 0.8 );

			$parts[] = 'after: ' . Vocabulary::number( $after );

			if ( 'intro' === $starts ) {
				$parts[] = 'intro: true';
			}
		}

		return Dsl::join( $parts );
	}
}
