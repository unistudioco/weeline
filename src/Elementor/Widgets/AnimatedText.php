<?php
/**
 * Weeline Animated Text — Elementor Free widget.
 *
 * A headline whose middle can move: Before text, the Animated text, After text.
 * Five effects share one widget and one engine (engine/animated-text.js):
 *
 *   Typewriter      types each line, deletes it, types the next
 *   Rotating Words  swaps one line for the next with a transition
 *   Split Reveal    brings the words in letter by letter, word by word or line by line
 *   Highlight Shape draws a circle, underline, strike and so on around the words
 *   Gradient Sweep  runs a colour gradient across the words
 *
 * The markup is complete without JavaScript: the first line is typed, the first
 * word shown, the shape drawn and the gradient painted. The engine only ever
 * animates towards that state, so a visitor who prefers reduced motion — or a
 * page whose script never loads — reads the same headline, standing still.
 *
 * Typewriter and Rotating Words print every line, so the visible part is
 * aria-hidden and a visually-hidden copy carries the whole sentence once: a
 * screen reader hears "We build websites, apps, brands that grow." rather than
 * a heading that changes under it.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor\Widgets;

use Elementor\Controls_Manager;
use Elementor\Group_Control_Text_Shadow;
use Elementor\Group_Control_Typography;
use Weeline\Elementor\Module;
use Weeline\Support\ElementorContext;

defined( 'ABSPATH' ) || exit;

/**
 * A headline with an animated phrase anywhere in it.
 */
final class AnimatedText extends \Elementor\Widget_Base {

	/**
	 * Effects that cycle through the lines of Animated Text.
	 */
	private const CYCLING = array( 'typewriter', 'rotate' );

	/**
	 * Highlight shapes that cross the words out, and so are drawn over them.
	 */
	private const CROSSING = array( 'strike', 'diagonal', 'cross' );

	/**
	 * Highlight shapes drawn as SVG strokes, keyed by the Shape control's value.
	 *
	 * Each is drawn on a 500 x 150 box that CSS stretches over the words
	 * (preserveAspectRatio="none"), so the paths only have to be right in
	 * proportion. The stroke keeps its width however the box stretches —
	 * `vector-effect: non-scaling-stroke` in the baseline — which is also why
	 * the engine measures each path on screen rather than trusting its length.
	 * The Marker shape is a plain element, not a stroke, so it is not here.
	 *
	 * @var array<string, array<int, string>>
	 */
	private const SHAPES = array(
		'circle'    => array( 'M300 14C190 4 64 14 22 50C-6 76 30 124 160 138C290 152 452 138 486 96C516 58 440 16 300 10C210 6 120 16 70 32' ),
		'underline' => array( 'M5 95C140 60 340 55 495 70' ),
		'curly'     => array( 'M5 75Q36 25 67 75T129 75T191 75T253 75T315 75T377 75T439 75T495 75' ),
		'double'    => array( 'M5 45C150 30 340 30 495 45', 'M30 115C170 100 330 100 470 110' ),
		'zigzag'    => array( 'M5 110L40 40L75 110L110 40L145 110L180 40L215 110L250 40L285 110L320 40L355 110L390 40L425 110L460 40L495 110' ),
		'strike'    => array( 'M5 80C150 70 350 65 495 72' ),
		'diagonal'  => array( 'M10 140C150 110 340 50 490 10' ),
		'cross'     => array( 'M15 15C170 50 330 100 485 135', 'M485 15C330 50 170 100 15 135' ),
	);

	/**
	 * Widget machine name.
	 */
	public function get_name(): string {
		return 'weeline-animated-text';
	}

	/**
	 * Widget title shown in the editor panel.
	 */
	public function get_title(): string {
		return esc_html__( 'Animated Text', 'weeline' );
	}

	/**
	 * Editor panel icon.
	 */
	public function get_icon(): string {
		return 'weeline-widget-icon-animated-text';
	}

	/**
	 * Search keywords for the editor panel.
	 *
	 * @return string[]
	 */
	public function get_keywords(): array {
		return array( 'weeline', 'animated', 'text', 'headline', 'typewriter', 'typing', 'rotating', 'words', 'highlight', 'underline', 'split', 'gradient' );
	}

	/**
	 * The editor category: Weeline's own (Elementor\Widgets registers it).
	 *
	 * @return string[]
	 */
	public function get_categories(): array {
		return array( Registrar::CATEGORY );
	}

	/**
	 * Register the widget controls.
	 */
	protected function register_controls(): void {
		$this->register_text_controls();
		$this->register_animation_controls();
		$this->register_trigger_controls();
		$this->register_text_style();
		$this->register_animated_style();
		$this->register_cursor_style();
		$this->register_shape_style();
		$this->register_gradient_style();
	}

	/**
	 * The effect, and the three parts of the sentence.
	 */
	private function register_text_controls(): void {
		$this->start_controls_section(
			'section_text',
			array( 'label' => esc_html__( 'Text', 'weeline' ) )
		);

		$this->add_control(
			'effect',
			array(
				'label'   => esc_html__( 'Effect', 'weeline' ),
				'type'    => Controls_Manager::SELECT,
				'default' => 'typewriter',
				'options' => array(
					'typewriter' => esc_html__( 'Typewriter', 'weeline' ),
					'rotate'     => esc_html__( 'Rotating Words', 'weeline' ),
					'split'      => esc_html__( 'Split Reveal', 'weeline' ),
					'highlight'  => esc_html__( 'Highlight Shape', 'weeline' ),
					'gradient'   => esc_html__( 'Gradient Sweep', 'weeline' ),
				),
			)
		);

		$this->add_control(
			'before_text',
			array(
				'label'       => esc_html__( 'Before Text', 'weeline' ),
				'type'        => Controls_Manager::TEXTAREA,
				'rows'        => 2,
				'default'     => esc_html__( 'We build', 'weeline' ),
				'description' => esc_html__( 'A new line, or <br>, breaks the line here.', 'weeline' ),
				'dynamic'     => array( 'active' => true ),
			)
		);

		$this->add_control(
			'rotating_text',
			array(
				'label'       => esc_html__( 'Animated Text', 'weeline' ),
				'type'        => Controls_Manager::TEXTAREA,
				'rows'        => 4,
				'default'     => __( "websites\nmobile apps\nbrands", 'weeline' ),
				'description' => esc_html__( 'One per line, shown one after another.', 'weeline' )
					. ' '
					. esc_html__( 'Type <br> inside one to break that line.', 'weeline' ),
				'dynamic'     => array( 'active' => true ),
				'condition'   => array( 'effect' => self::CYCLING ),
			)
		);

		$this->add_control(
			'animated_text',
			array(
				'label'       => esc_html__( 'Animated Text', 'weeline' ),
				'type'        => Controls_Manager::TEXTAREA,
				'rows'        => 2,
				'default'     => esc_html__( 'amazing websites', 'weeline' ),
				'description' => esc_html__( 'A new line, or <br>, breaks the line here.', 'weeline' ),
				'dynamic'     => array( 'active' => true ),
				'condition'   => array( 'effect!' => self::CYCLING ),
			)
		);

		$this->add_control(
			'after_text',
			array(
				'label'       => esc_html__( 'After Text', 'weeline' ),
				'type'        => Controls_Manager::TEXTAREA,
				'rows'        => 2,
				'default'     => esc_html__( 'that grow.', 'weeline' ),
				'description' => esc_html__( 'A new line, or <br>, breaks the line here.', 'weeline' ),
				'dynamic'     => array( 'active' => true ),
			)
		);

		$this->add_control(
			'html_tag',
			array(
				'label'     => esc_html__( 'HTML Tag', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'h2',
				'options'   => array(
					'h1'   => 'H1',
					'h2'   => 'H2',
					'h3'   => 'H3',
					'h4'   => 'H4',
					'h5'   => 'H5',
					'h6'   => 'H6',
					'div'  => 'div',
					'p'    => 'p',
					'span' => 'span',
				),
				'separator' => 'before',
			)
		);

		$this->add_control(
			'link',
			array(
				'label'   => esc_html__( 'Link', 'weeline' ),
				'type'    => Controls_Manager::URL,
				'dynamic' => array( 'active' => true ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * Each effect's own settings, shown only while that effect is picked.
	 */
	private function register_animation_controls(): void {
		$this->start_controls_section(
			'section_animation',
			array( 'label' => esc_html__( 'Animation', 'weeline' ) )
		);

		// ── Typewriter ───────────────────────────────────────────────────────
		$typewriter = array( 'effect' => 'typewriter' );

		$this->add_control(
			'type_speed',
			array(
				'label'     => esc_html__( 'Typing Speed (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 70,
				'min'       => 10,
				'max'       => 1000,
				'step'      => 5,
				'condition' => $typewriter,
			)
		);

		$this->add_control(
			'delete_style',
			array(
				'label'     => esc_html__( 'Clear Line By', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'backspace',
				'options'   => array(
					'backspace' => esc_html__( 'Deleting letter by letter', 'weeline' ),
					'select'    => esc_html__( 'Selecting it, then clearing', 'weeline' ),
				),
				'condition' => $typewriter,
			)
		);

		$this->add_control(
			'delete_speed',
			array(
				'label'     => esc_html__( 'Deleting Speed (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 40,
				'min'       => 10,
				'max'       => 1000,
				'step'      => 5,
				'condition' => $typewriter + array( 'delete_style' => 'backspace' ),
			)
		);

		$this->add_control(
			'type_hold',
			array(
				'label'     => esc_html__( 'Pause When Typed (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 1800,
				'min'       => 0,
				'step'      => 100,
				'condition' => $typewriter,
			)
		);

		$this->add_control(
			'type_gap',
			array(
				'label'     => esc_html__( 'Pause When Cleared (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 400,
				'min'       => 0,
				'step'      => 50,
				'condition' => $typewriter,
			)
		);

		$this->add_control(
			'cursor',
			array(
				'label'        => esc_html__( 'Cursor', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => 'yes',
				'separator'    => 'before',
				'condition'    => $typewriter,
			)
		);

		$this->add_control(
			'cursor_shape',
			array(
				'label'     => esc_html__( 'Cursor Shape', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'bar',
				'options'   => array(
					'bar'        => esc_html__( 'Bar', 'weeline' ),
					'underscore' => esc_html__( 'Underscore', 'weeline' ),
					'block'      => esc_html__( 'Block', 'weeline' ),
				),
				'condition' => $typewriter + array( 'cursor' => 'yes' ),
			)
		);

		$this->add_control(
			'cursor_blink',
			array(
				'label'        => esc_html__( 'Blink', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => 'yes',
				'condition'    => $typewriter + array( 'cursor' => 'yes' ),
			)
		);

		$this->add_control(
			'type_reserve',
			array(
				'label'        => esc_html__( 'Reserve Room for the Longest Line', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'Keeps the text round the line where it is while it types and clears,', 'weeline' )
					. ' '
					. esc_html__( 'and its height from jumping when a line wraps.', 'weeline' )
					. ' '
					. esc_html__( 'Where the line sits in that room is Word Position.', 'weeline' ),
				'condition'    => $typewriter,
			)
		);

		// ── Rotating Words ───────────────────────────────────────────────────
		$rotate = array( 'effect' => 'rotate' );

		$this->add_control(
			'rotate_style',
			array(
				'label'     => esc_html__( 'Transition', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'slide-up',
				'options'   => array(
					'slide-up'   => esc_html__( 'Slide Up', 'weeline' ),
					'slide-down' => esc_html__( 'Slide Down', 'weeline' ),
					'fade'       => esc_html__( 'Fade', 'weeline' ),
					'blur'       => esc_html__( 'Blur', 'weeline' ),
					'flip'       => esc_html__( 'Flip', 'weeline' ),
					'zoom'       => esc_html__( 'Zoom', 'weeline' ),
					'letters'    => esc_html__( 'Letter by Letter', 'weeline' ),
					'scramble'   => esc_html__( 'Scramble', 'weeline' ),
					'clip'       => esc_html__( 'Wipe', 'weeline' ),
				),
				'condition' => $rotate,
			)
		);

		$this->add_control(
			'rotate_hold',
			array(
				'label'     => esc_html__( 'Time on Each Word (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 2200,
				// With the shortest animation (100 ms) a word still stays 0.4 s:
				// under 3 swaps a second, the WCAG 2.3.1 flash limit.
				'min'       => 300,
				'step'      => 100,
				'condition' => $rotate,
			)
		);

		$this->add_control(
			'rotate_width',
			array(
				'label'       => esc_html__( 'Width', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'auto',
				'options'     => array(
					'auto'    => esc_html__( 'Resize to each word', 'weeline' ),
					'longest' => esc_html__( 'Fit the longest word', 'weeline' ),
				),
				'description' => esc_html__( 'Fit the longest word keeps the text after it from moving.', 'weeline' ),
				'condition'   => $rotate,
			)
		);

		// Where a word sits in room wider than it is: Rotating Words fit to the
		// longest word, a Typewriter that reserves room for its longest line.
		// Follow Alignment is the default.
		$this->add_control(
			'word_position',
			array(
				'label'                => esc_html__( 'Word Position', 'weeline' ),
				'type'                 => Controls_Manager::SELECT,
				'default'              => 'follow',
				'options'              => array(
					'follow' => esc_html__( 'Follow Alignment', 'weeline' ),
					'start'  => esc_html__( 'Start', 'weeline' ),
					'center' => esc_html__( 'Center', 'weeline' ),
					'end'    => esc_html__( 'End', 'weeline' ),
				),
				'selectors_dictionary' => array(
					'follow' => 'var(--weeline-animated-text-pos, start)',
					'start'  => 'start',
					'center' => 'center',
					'end'    => 'end',
				),
				'selectors'            => array( '{{WRAPPER}} .weeline-animated-text' => '--weeline-animated-text-word: {{VALUE}};' ),
				'conditions'           => array(
					'relation' => 'or',
					'terms'    => array(
						array(
							'relation' => 'and',
							'terms'    => array(
								array(
									'name'     => 'effect',
									'operator' => '===',
									'value'    => 'rotate',
								),
								array(
									'name'     => 'rotate_width',
									'operator' => '===',
									'value'    => 'longest',
								),
							),
						),
						array(
							'relation' => 'and',
							'terms'    => array(
								array(
									'name'     => 'effect',
									'operator' => '===',
									'value'    => 'typewriter',
								),
								array(
									'name'     => 'type_reserve',
									'operator' => '===',
									'value'    => 'yes',
								),
							),
						),
					),
				),
			)
		);

		// ── Split Reveal ─────────────────────────────────────────────────────
		$split = array( 'effect' => 'split' );

		$this->add_control(
			'split_by',
			array(
				'label'     => esc_html__( 'Reveal By', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'chars',
				'options'   => array(
					'chars' => esc_html__( 'Letter', 'weeline' ),
					'words' => esc_html__( 'Word', 'weeline' ),
					'lines' => esc_html__( 'Line', 'weeline' ),
				),
				'condition' => $split,
			)
		);

		$this->add_control(
			'split_style',
			array(
				'label'     => esc_html__( 'Reveal Style', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'rise',
				'options'   => array(
					'rise'  => esc_html__( 'Rise', 'weeline' ),
					'drop'  => esc_html__( 'Drop', 'weeline' ),
					'fade'  => esc_html__( 'Fade', 'weeline' ),
					'blur'  => esc_html__( 'Blur', 'weeline' ),
					'flip'  => esc_html__( 'Flip', 'weeline' ),
					'scale' => esc_html__( 'Scale', 'weeline' ),
				),
				'condition' => $split,
			)
		);

		$this->add_control(
			'split_stagger',
			array(
				'label'     => esc_html__( 'Stagger (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 30,
				'min'       => 0,
				'max'       => 1000,
				'step'      => 5,
				'condition' => $split,
			)
		);

		// ── Highlight Shape ──────────────────────────────────────────────────
		$highlight = array( 'effect' => 'highlight' );

		$this->add_control(
			'highlight_shape',
			array(
				'label'     => esc_html__( 'Shape', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'circle',
				'options'   => array(
					'circle'    => esc_html__( 'Circle', 'weeline' ),
					'underline' => esc_html__( 'Underline', 'weeline' ),
					'curly'     => esc_html__( 'Curly', 'weeline' ),
					'double'    => esc_html__( 'Double Underline', 'weeline' ),
					'zigzag'    => esc_html__( 'Zigzag', 'weeline' ),
					'marker'    => esc_html__( 'Marker', 'weeline' ),
					'strike'    => esc_html__( 'Strikethrough', 'weeline' ),
					'diagonal'  => esc_html__( 'Diagonal', 'weeline' ),
					'cross'     => esc_html__( 'Cross', 'weeline' ),
				),
				'condition' => $highlight,
			)
		);

		// Strikethrough, Diagonal and Cross exist to cross the words out, which
		// they cannot do from behind them — those three are always in front.
		$this->add_control(
			'highlight_front',
			array(
				'label'        => esc_html__( 'In Front of the Text', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'condition'    => $highlight + array( 'highlight_shape!' => self::CROSSING ),
			)
		);

		// ── Gradient Sweep ───────────────────────────────────────────────────
		$this->add_control(
			'gradient_direction',
			array(
				'label'     => esc_html__( 'Direction', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'ltr',
				'options'   => array(
					'ltr' => esc_html__( 'Left to right', 'weeline' ),
					'rtl' => esc_html__( 'Right to left', 'weeline' ),
				),
				'condition' => array( 'effect' => 'gradient' ),
			)
		);

		// ── Shared ───────────────────────────────────────────────────────────
		$this->add_control(
			'apply_to',
			array(
				'label'     => esc_html__( 'Apply To', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'animated',
				'options'   => array(
					'animated' => esc_html__( 'Animated text only', 'weeline' ),
					'all'      => esc_html__( 'The whole text', 'weeline' ),
				),
				'condition' => array( 'effect' => array( 'split', 'gradient' ) ),
			)
		);

		$this->add_control(
			'duration',
			array(
				'label'     => esc_html__( 'Duration (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 800,
				'min'       => 100,
				'step'      => 50,
				'separator' => 'before',
				'condition' => array( 'effect' => array( 'rotate', 'split', 'highlight' ) ),
			)
		);

		// Its own control rather than Duration above: a sweep reads as a slow
		// shimmer, so the one default that suits the other effects is far too
		// quick for it.
		$this->add_control(
			'gradient_duration',
			array(
				'label'     => esc_html__( 'Sweep Duration (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 3000,
				'min'       => 300,
				'step'      => 100,
				'separator' => 'before',
				'condition' => array( 'effect' => 'gradient' ),
			)
		);

		$this->add_control(
			'easing',
			array(
				'label'     => esc_html__( 'Easing', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'power3.out',
				'options'   => array(
					'power3.out'         => esc_html__( 'Smooth', 'weeline' ),
					'expo.out'           => esc_html__( 'Sharp', 'weeline' ),
					'power2.inOut'       => esc_html__( 'Ease In Out', 'weeline' ),
					'back.out(1.7)'      => esc_html__( 'Overshoot', 'weeline' ),
					'elastic.out(1,0.5)' => esc_html__( 'Elastic', 'weeline' ),
					'none'               => esc_html__( 'Linear', 'weeline' ),
				),
				'condition' => array( 'effect' => array( 'rotate', 'split', 'highlight' ) ),
			)
		);

		$this->add_control(
			'loop',
			array(
				'label'        => esc_html__( 'Loop', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => 'yes',
				'description'  => esc_html__( 'Off plays it through once and stops.', 'weeline' ),
				'condition'    => array( 'effect!' => 'split' ),
			)
		);

		$this->add_control(
			'loop_delay',
			array(
				'label'     => esc_html__( 'Pause Between Loops (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 2500,
				'min'       => 0,
				'step'      => 100,
				'condition' => array(
					'effect' => 'highlight',
					'loop'   => 'yes',
				),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * When the animation starts — the Counter's Smart Trigger, plus a delay.
	 */
	private function register_trigger_controls(): void {
		$this->start_controls_section(
			'section_trigger',
			array( 'label' => esc_html__( 'Trigger', 'weeline' ) )
		);

		$this->add_control(
			'smart_trigger',
			array(
				'label'       => esc_html__( 'Start', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'viewport',
				'options'     => array(
					'viewport' => esc_html__( 'On Viewport (scrolled into view)', 'weeline' ),
					'load'     => esc_html__( 'On Page Load', 'weeline' ),
					'hover'    => esc_html__( 'On Hover', 'weeline' ),
				),
				'description' => esc_html__( 'A looping animation pauses while it is scrolled out of view.', 'weeline' ) . ' '
					. esc_html__( 'On Hover, it plays while the pointer is over it.', 'weeline' ),
			)
		);

		$this->add_control(
			'viewport_offset',
			array(
				'label'       => esc_html__( 'Viewport Offset', 'weeline' ),
				'type'        => Controls_Manager::SLIDER,
				'range'       => array(
					'%' => array(
						'min' => 0,
						'max' => 100,
					),
				),
				'default'     => array(
					'size' => 10,
					'unit' => '%',
				),
				'condition'   => array( 'smart_trigger' => 'viewport' ),
				'description' => esc_html__( '0% starts as soon as it touches the viewport; 100% waits until it reaches the top.', 'weeline' ),
			)
		);

		$this->add_control(
			'viewport_repeat',
			array(
				'label'        => esc_html__( 'Replay', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'label_on'     => esc_html__( 'Always', 'weeline' ),
				'label_off'    => esc_html__( 'Once', 'weeline' ),
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'Every Time replays it on each re-entry. A looping animation just keeps going.', 'weeline' ),
				'condition'    => array( 'smart_trigger' => 'viewport' ),
			)
		);

		$this->add_control(
			'start_delay',
			array(
				'label'   => esc_html__( 'Delay (ms)', 'weeline' ),
				'type'    => Controls_Manager::NUMBER,
				'default' => 0,
				'min'     => 0,
				'step'    => 100,
			)
		);

		$this->end_controls_section();
	}

	/**
	 * The sentence as a whole.
	 */
	private function register_text_style(): void {
		$this->start_controls_section(
			'section_style_text',
			array(
				'label' => esc_html__( 'Text', 'weeline' ),
				'tab'   => Controls_Manager::TAB_STYLE,
			)
		);

		$this->add_responsive_control(
			'align',
			array(
				'label'                => esc_html__( 'Alignment', 'weeline' ),
				'type'                 => Controls_Manager::CHOOSE,
				'options'              => array(
					'left'    => array(
						'title' => esc_html__( 'Left', 'weeline' ),
						'icon'  => 'eicon-text-align-left',
					),
					'center'  => array(
						'title' => esc_html__( 'Center', 'weeline' ),
						'icon'  => 'eicon-text-align-center',
					),
					'right'   => array(
						'title' => esc_html__( 'Right', 'weeline' ),
						'icon'  => 'eicon-text-align-right',
					),
					'justify' => array(
						'title' => esc_html__( 'Justify', 'weeline' ),
						'icon'  => 'eicon-text-align-justify',
					),
				),
				// The word position follows the alignment through its own property,
				// physical like the alignment, so left stays left in a right-to-left
				// page. Justified text starts its words at the start.
				'selectors_dictionary' => array(
					'left'    => 'text-align: left; --weeline-animated-text-pos: left;',
					'center'  => 'text-align: center; --weeline-animated-text-pos: center;',
					'right'   => 'text-align: right; --weeline-animated-text-pos: right;',
					'justify' => 'text-align: justify; --weeline-animated-text-pos: start;',
				),
				'selectors'            => array( '{{WRAPPER}} .weeline-animated-text' => '{{VALUE}}' ),
			)
		);

		$this->add_group_control(
			Group_Control_Typography::get_type(),
			array(
				'name'     => 'text_typo',
				'selector' => '{{WRAPPER}} .weeline-animated-text__title',
			)
		);

		$this->add_control(
			'text_color',
			array(
				'label'     => esc_html__( 'Color', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'selectors' => array( '{{WRAPPER}} .weeline-animated-text__title' => 'color: {{VALUE}};' ),
			)
		);

		$this->add_group_control(
			Group_Control_Text_Shadow::get_type(),
			array(
				'name'      => 'text_shadow',
				'selector'  => '{{WRAPPER}} .weeline-animated-text__title',
				'separator' => 'before',
			)
		);

		// A theme's `a:hover { underline }` would underline a linked
		// headline. Emitted from here so it holds under any
		// theme; the default is written out, so it always applies.
		$this->add_control(
			'link_underline',
			array(
				'label'     => esc_html__( 'Underline on Hover', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'none',
				'options'   => array(
					'none'      => esc_html__( 'None', 'weeline' ),
					'underline' => esc_html__( 'Underline', 'weeline' ),
				),
				'separator' => 'before',
				'condition' => array( 'link[url]!' => '' ),
				'selectors' => array( '{{WRAPPER}} .weeline-animated-text__link:hover' => 'text-decoration: {{VALUE}};' ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * The animated phrase on its own — typography, colour, and a backdrop.
	 */
	private function register_animated_style(): void {
		$this->start_controls_section(
			'section_style_animated',
			array(
				'label' => esc_html__( 'Animated Text', 'weeline' ),
				'tab'   => Controls_Manager::TAB_STYLE,
			)
		);

		$this->add_group_control(
			Group_Control_Typography::get_type(),
			array(
				'name'     => 'animated_typo',
				'selector' => '{{WRAPPER}} .weeline-animated-text__target',
			)
		);

		$this->add_control(
			'animated_color',
			array(
				'label'     => esc_html__( 'Text Color', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'condition' => array( 'effect!' => 'gradient' ),
				'selectors' => array( '{{WRAPPER}} .weeline-animated-text__target' => 'color: {{VALUE}};' ),
			)
		);
		$this->add_control(
			'animated_bg',
			array(
				'label'     => esc_html__( 'Background', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'selectors' => array( '{{WRAPPER}} .weeline-animated-text__target' => 'background-color: {{VALUE}};' ),
			)
		);
		$this->add_control(
			'selection_bg',
			array(
				'label'     => esc_html__( 'Selection Color', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'condition' => array(
					'effect'       => 'typewriter',
					'delete_style' => 'select',
				),
				'selectors' => array( '{{WRAPPER}} .weeline-animated-text__typed--selected' => 'background-color: {{VALUE}};' ),
			)
		);

		$this->add_responsive_control(
			'animated_padding',
			array(
				'label'      => esc_html__( 'Padding', 'weeline' ),
				'type'       => Controls_Manager::DIMENSIONS,
				'size_units' => array( 'px', 'em', 'rem' ),
				'separator'  => 'before',
				'selectors'  => array(
					'{{WRAPPER}} .weeline-animated-text__target' => 'padding: {{TOP}}{{UNIT}} {{RIGHT}}{{UNIT}} {{BOTTOM}}{{UNIT}} {{LEFT}}{{UNIT}};',
				),
			)
		);

		$this->add_responsive_control(
			'animated_radius',
			array(
				'label'      => esc_html__( 'Border Radius', 'weeline' ),
				'type'       => Controls_Manager::DIMENSIONS,
				'size_units' => array( 'px', '%', 'em', 'rem' ),
				'selectors'  => array(
					'{{WRAPPER}} .weeline-animated-text__target' => 'border-radius: {{TOP}}{{UNIT}} {{RIGHT}}{{UNIT}} {{BOTTOM}}{{UNIT}} {{LEFT}}{{UNIT}};',
				),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * The typewriter's cursor.
	 */
	private function register_cursor_style(): void {
		$this->start_controls_section(
			'section_style_cursor',
			array(
				'label'     => esc_html__( 'Cursor', 'weeline' ),
				'tab'       => Controls_Manager::TAB_STYLE,
				'condition' => array(
					'effect' => 'typewriter',
					'cursor' => 'yes',
				),
			)
		);

		$this->add_control(
			'cursor_color',
			array(
				'label'     => esc_html__( 'Color', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'selectors' => array( '{{WRAPPER}} .weeline-animated-text__cursor' => 'background-color: {{VALUE}};' ),
			)
		);

		$this->add_responsive_control(
			'cursor_thickness',
			array(
				'label'      => esc_html__( 'Thickness', 'weeline' ),
				'type'       => Controls_Manager::SLIDER,
				'size_units' => array( 'px', 'em' ),
				'range'      => array(
					'px' => array(
						'min' => 1,
						'max' => 12,
					),
					'em' => array(
						'min'  => 0.02,
						'max'  => 0.3,
						'step' => 0.01,
					),
				),
				'separator'  => 'before',
				'condition'  => array( 'cursor_shape!' => 'block' ),
				'selectors'  => array( '{{WRAPPER}} .weeline-animated-text__cursor' => '--weeline-animated-text-cursor: {{SIZE}}{{UNIT}};' ),
			)
		);

		$this->add_responsive_control(
			'cursor_height',
			array(
				'label'       => esc_html__( 'Height', 'weeline' ),
				'type'        => Controls_Manager::SLIDER,
				'size_units'  => array( 'em', 'px' ),
				'range'       => array(
					'em' => array(
						'min'  => 0.2,
						'max'  => 2,
						'step' => 0.05,
					),
					'px' => array(
						'min' => 4,
						'max' => 200,
					),
				),
				'placeholder' => '1',
				'description' => esc_html__( 'Empty = the height of the text (1em).', 'weeline' ),
				// The underscore's height is its Thickness.
				'condition'   => array( 'cursor_shape!' => 'underscore' ),
				'selectors'   => array( '{{WRAPPER}} .weeline-animated-text__cursor' => '--weeline-animated-text-cursor-height: {{SIZE}}{{UNIT}};' ),
			)
		);

		$this->add_responsive_control(
			'cursor_gap',
			array(
				'label'      => esc_html__( 'Gap', 'weeline' ),
				'type'       => Controls_Manager::SLIDER,
				'size_units' => array( 'px', 'em' ),
				'range'      => array(
					'px' => array(
						'min' => 0,
						'max' => 24,
					),
					'em' => array(
						'min'  => 0,
						'max'  => 0.5,
						'step' => 0.01,
					),
				),
				'selectors'  => array( '{{WRAPPER}} .weeline-animated-text__cursor' => 'margin-inline-start: {{SIZE}}{{UNIT}};' ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * The highlight shape's line (or the marker's fill).
	 */
	private function register_shape_style(): void {
		$this->start_controls_section(
			'section_style_shape',
			array(
				'label'     => esc_html__( 'Shape', 'weeline' ),
				'tab'       => Controls_Manager::TAB_STYLE,
				'condition' => array( 'effect' => 'highlight' ),
			)
		);

		$shape = '{{WRAPPER}} .weeline-animated-text__shape path';
		$mark  = '{{WRAPPER}} .weeline-animated-text__marker';

		$this->add_control(
			'shape_color',
			array(
				'label'     => esc_html__( 'Color', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'selectors' => array(
					$shape => 'stroke: {{VALUE}};',
					$mark  => 'background-color: {{VALUE}};',
				),
			)
		);

		$this->add_responsive_control(
			'shape_width',
			array(
				'label'     => esc_html__( 'Line Width', 'weeline' ),
				'type'      => Controls_Manager::SLIDER,
				'range'     => array(
					'px' => array(
						'min' => 1,
						'max' => 30,
					),
				),
				'separator' => 'before',
				'condition' => array( 'highlight_shape!' => 'marker' ),
				'selectors' => array( $shape => 'stroke-width: {{SIZE}}{{UNIT}};' ),
			)
		);

		$this->add_control(
			'shape_ends',
			array(
				'label'     => esc_html__( 'Line Ends', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'round',
				'options'   => array(
					'round'  => esc_html__( 'Round', 'weeline' ),
					'butt'   => esc_html__( 'Flat', 'weeline' ),
					'square' => esc_html__( 'Square', 'weeline' ),
				),
				'condition' => array( 'highlight_shape!' => 'marker' ),
				'selectors' => array( $shape => 'stroke-linecap: {{VALUE}};' ),
			)
		);

		$this->add_responsive_control(
			'marker_height',
			array(
				...self::em_unit(),
				'label'      => esc_html__( 'Marker Height', 'weeline' ),
				'type'       => Controls_Manager::SLIDER,
				'size_units' => array( 'em', '%' ),
				'range'      => array(
					'em' => array(
						'min'  => 0.1,
						'max'  => 1.5,
						'step' => 0.05,
					),
					'%'  => array(
						'min' => 5,
						'max' => 120,
					),
				),
				'separator'  => 'before',
				'condition'  => array( 'highlight_shape' => 'marker' ),
				'selectors'  => array( $mark => 'height: {{SIZE}}{{UNIT}};' ),
			)
		);

		$this->add_responsive_control(
			'marker_offset',
			array(
				...self::em_unit(),
				'label'      => esc_html__( 'Marker Offset', 'weeline' ),
				'type'       => Controls_Manager::SLIDER,
				'size_units' => array( 'em' ),
				'range'      => array(
					'em' => array(
						'min'  => -0.5,
						'max'  => 1,
						'step' => 0.02,
					),
				),
				'condition'  => array( 'highlight_shape' => 'marker' ),
				'selectors'  => array( $mark => 'bottom: {{SIZE}}em;' ),
			)
		);

		$this->add_responsive_control(
			'marker_radius',
			array(
				'label'      => esc_html__( 'Marker Radius', 'weeline' ),
				'type'       => Controls_Manager::SLIDER,
				'size_units' => array( 'px', 'em' ),
				'range'      => array(
					'px' => array(
						'min' => 0,
						'max' => 40,
					),
				),
				'condition'  => array( 'highlight_shape' => 'marker' ),
				'selectors'  => array( $mark => 'border-radius: {{SIZE}}{{UNIT}};' ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * The three colours the gradient sweeps through.
	 */
	private function register_gradient_style(): void {
		$this->start_controls_section(
			'section_style_gradient',
			array(
				'label'     => esc_html__( 'Gradient', 'weeline' ),
				'tab'       => Controls_Manager::TAB_STYLE,
				'condition' => array( 'effect' => 'gradient' ),
			)
		);

		$labels = array(
			1 => esc_html__( 'First Color', 'weeline' ),
			2 => esc_html__( 'Second Color', 'weeline' ),
			3 => esc_html__( 'Third Color', 'weeline' ),
		);

		foreach ( $labels as $n => $label ) {
			$this->add_control(
				'gradient_color_' . $n,
				array(
					'label'     => $label,
					'type'      => Controls_Manager::COLOR,
					'selectors' => array( '{{WRAPPER}} .weeline-animated-text' => '--weeline-animated-text-g' . $n . ': {{VALUE}};' ),
				)
			);
		}

		$this->end_controls_section();
	}

	/**
	 * The plain-text copy Elementor saves in post_content: the sentence, once.
	 *
	 * Elementor renders each widget into a "plain text" copy of the page, for
	 * search, excerpts and as the fallback should Elementor be deactivated. It
	 * strips divs and spans but keeps their text, so the widget's own markup
	 * would put the sentence there twice for the cycling effects (the copy for
	 * screen readers and the visual one) and again as every typed or rotating
	 * word, and the Highlight Shape's inline SVG would store path data nobody
	 * reads in every revision. So the markup is not used: the sentence a screen
	 * reader hears goes into the title's own tag, once, and nothing else.
	 */
	public function render_plain_content(): void {
		$settings = $this->get_settings_for_display();
		$effect   = $this->effect( $settings );
		$before   = $this->breaks( (string) ( $settings['before_text'] ?? '' ) );
		$after    = $this->breaks( (string) ( $settings['after_text'] ?? '' ) );
		$lines    = in_array( $effect, self::CYCLING, true )
			? $this->lines( (string) ( $settings['rotating_text'] ?? '' ) )
			: $this->phrase( (string) ( $settings['animated_text'] ?? '' ) );
		$spoken   = $this->spoken( $before, $lines, $after );

		if ( '' === $spoken ) {
			return;
		}

		$tag = tag_escape( $this->safe_tag( (string) ( $settings['html_tag'] ?? 'h2' ) ) );

		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- $tag is a whitelisted tag name through tag_escape(); the text is escaped here.
		echo '<' . $tag . '>' . esc_html( $spoken ) . '</' . $tag . '>';
	}

	/**
	 * Render the widget output.
	 */
	protected function render(): void {
		$settings = $this->get_settings_for_display();
		$effect   = $this->effect( $settings );
		$cycling  = in_array( $effect, self::CYCLING, true );
		$before   = $this->breaks( (string) ( $settings['before_text'] ?? '' ) );
		$after    = $this->breaks( (string) ( $settings['after_text'] ?? '' ) );
		$lines    = $cycling
			? $this->lines( (string) ( $settings['rotating_text'] ?? '' ) )
			: $this->phrase( (string) ( $settings['animated_text'] ?? '' ) );

		if ( '' === $before && '' === $after && ! $lines ) {
			if ( $this->is_editor() ) {
				$notice = esc_html__( 'Add some text in the Content tab.', 'weeline' );
				// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- $notice escaped above.
				echo '<div class="weeline-animated-text" style="padding:12px 0;color:#8a8a8a;">' . $notice . '</div>';
			}
			return;
		}

		// Its layout is in the frontend stylesheet: see Module::print_style_in_place().
		Module::print_style_in_place();

		$tag   = $this->safe_tag( (string) ( $settings['html_tag'] ?? 'h2' ) );
		$whole = 'all' === ( $settings['apply_to'] ?? 'animated' ) && in_array( $effect, array( 'split', 'gradient' ), true );
		$class = 'weeline-animated-text__title';

		if ( $whole ) {
			$class = 'split' === $effect
				? 'weeline-animated-text__title weeline-animated-text__split'
				: 'weeline-animated-text__title weeline-animated-text__gradient';
		}

		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- wrap_attr() esc_attr's internally.
		echo '<div' . $this->wrap_attr( $settings, $effect ) . '>';
		printf( '<%1$s class="%2$s">', tag_escape( $tag ), esc_attr( $class ) );

		$url = (string) ( $settings['link']['url'] ?? '' );
		if ( '' !== $url ) {
			$this->add_link_attributes( 'link', $settings['link'] );
			$this->add_render_attribute( 'link', 'class', 'weeline-animated-text__link' );
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Elementor builds and escapes the attribute string.
			echo '<a ' . $this->get_render_attribute_string( 'link' ) . '>';
		}

		if ( $cycling ) {
			echo '<span class="weeline-animated-text__sr">' . esc_html( $this->spoken( $before, $lines, $after ) ) . '</span>';
			echo '<span class="weeline-animated-text__visual" aria-hidden="true">';
		}

		if ( '' !== $before ) {
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- html_text() escapes each line.
			echo '<span class="weeline-animated-text__before">' . $this->html_text( $before ) . '</span>';
		}

		if ( $lines ) {
			if ( '' !== $before ) {
				echo ' ';
			}
			$this->render_target( $settings, $effect, $lines, $whole );
		}

		if ( '' !== $after ) {
			// No space before closing punctuation: "websites." not "websites .".
			if ( ( '' !== $before || $lines ) && 1 !== preg_match( '/^[.,!?;:)\]}\x{2026}\x{00BB}\x{201D}\x{2019}]/u', $after ) ) {
				echo ' ';
			}
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- html_text() escapes each line.
			echo '<span class="weeline-animated-text__after">' . $this->html_text( $after ) . '</span>';
		}

		if ( $cycling ) {
			echo '</span>';
		}

		if ( '' !== $url ) {
			echo '</a>';
		}

		printf( '</%s>', tag_escape( $tag ) );
		echo '</div>';
	}

	/**
	 * The whole text as one sentence on one line: Before Text, the animated
	 * lines (one phrase, or the words of a cycling effect, comma separated) and
	 * After Text, joined by spaces.
	 *
	 * @param string             $before Before Text, as breaks() leaves it.
	 * @param array<int, string> $lines  Non-empty lines of animated text.
	 * @param string             $after  After Text, as breaks() leaves it.
	 */
	private function spoken( string $before, array $lines, string $after ): string {
		$parts = array_filter( array( $before, implode( ', ', $lines ), $after ), static fn( string $part ): bool => '' !== $part );

		return (string) preg_replace( '/\s*\n\s*/', ' ', implode( ' ', $parts ) );
	}

	/**
	 * The animated phrase, in the shape its effect needs.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param string               $effect   Whitelisted effect.
	 * @param array<int, string>   $lines    Non-empty lines of animated text.
	 * @param bool                 $whole    Whether Apply To is the whole text.
	 */
	private function render_target( array $settings, string $effect, array $lines, bool $whole ): void {
		switch ( $effect ) {
			case 'typewriter':
				$this->render_typewriter( $settings, $lines );
				return;

			case 'rotate':
				$this->render_rotate( $settings, $lines );
				return;

			case 'highlight':
				$this->render_highlight( $settings, implode( ' ', $lines ) );
				return;

			case 'gradient':
				$class = $whole ? 'weeline-animated-text__target' : 'weeline-animated-text__target weeline-animated-text__gradient';
				// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- html_text() escapes each line.
				echo '<span class="' . esc_attr( $class ) . '">' . $this->html_text( implode( ' ', $lines ) ) . '</span>';
				return;

			default:
				$class = $whole ? 'weeline-animated-text__target' : 'weeline-animated-text__target weeline-animated-text__split';
				// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- html_text() escapes each line.
				echo '<span class="' . esc_attr( $class ) . '">' . $this->html_text( implode( ' ', $lines ) ) . '</span>';
		}
	}

	/**
	 * Typewriter: the first line already typed, the cursor, and every line
	 * listed out of sight for the engine to read.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param array<int, string>   $lines    Lines to type.
	 */
	private function render_typewriter( array $settings, array $lines ): void {
		$reserve = 'yes' === ( $settings['type_reserve'] ?? '' );

		// Reserving room: every line is laid out, unseen, in the cell the live line
		// types into, so the cell is as wide and tall as the longest.
		echo '<span class="weeline-animated-text__target weeline-animated-text__target--typewriter' . ( $reserve ? ' weeline-animated-text__target--reserve' : '' ) . '">';

		if ( $reserve ) {
			echo '<span class="weeline-animated-text__live">';
		}

		echo '<span class="weeline-animated-text__typed">' . esc_html( $lines[0] ) . '</span>';

		if ( 'yes' === ( $settings['cursor'] ?? 'yes' ) ) {
			$shape = match ( (string) ( $settings['cursor_shape'] ?? 'bar' ) ) {
				'underscore' => 'weeline-animated-text__cursor weeline-animated-text__cursor--underscore',
				'block'      => 'weeline-animated-text__cursor weeline-animated-text__cursor--block',
				default      => 'weeline-animated-text__cursor weeline-animated-text__cursor--bar',
			};
			$blink = 'yes' === ( $settings['cursor_blink'] ?? 'yes' ) ? ' weeline-animated-text__cursor--blink' : '';
			echo '<span class="' . esc_attr( $shape . $blink ) . '"></span>';
		}

		if ( $reserve ) {
			echo '</span>';

			foreach ( $lines as $line ) {
				echo '<span class="weeline-animated-text__sizer" aria-hidden="true">' . esc_html( $line ) . '</span>';
			}
		}

		echo '<span class="weeline-animated-text__words" hidden>';
		foreach ( $lines as $line ) {
			echo '<span class="weeline-animated-text__word">' . esc_html( $line ) . '</span>';
		}
		echo '</span>';
		echo '</span>';
	}

	/**
	 * Rotating Words: every word stacked in one grid cell, the first showing.
	 *
	 * Stacking them is what sizes the box to the longest word without any
	 * measuring — Fit the longest word is just CSS. Resize to each word is the
	 * engine setting an explicit width.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param array<int, string>   $lines    Words to rotate through.
	 */
	private function render_rotate( array $settings, array $lines ): void {
		$class = match ( (string) ( $settings['rotate_style'] ?? 'slide-up' ) ) {
			'fade', 'blur', 'zoom', 'scramble', 'clip' => 'weeline-animated-text__target weeline-animated-text__target--rotate',
			'flip'                                    => 'weeline-animated-text__target weeline-animated-text__target--rotate weeline-animated-text__target--flip',
			default                                   => 'weeline-animated-text__target weeline-animated-text__target--rotate weeline-animated-text__target--clip',
		};

		echo '<span class="' . esc_attr( $class ) . '">';
		foreach ( $lines as $i => $line ) {
			$word = 0 === $i ? 'weeline-animated-text__word weeline-animated-text__word--active' : 'weeline-animated-text__word';
			echo '<span class="' . esc_attr( $word ) . '">' . esc_html( $line ) . '</span>';
		}
		echo '</span>';
	}

	/**
	 * Highlight Shape: the words, and the mark drawn over or under them.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param string               $text     The highlighted words.
	 */
	private function render_highlight( array $settings, string $text ): void {
		$shape = (string) ( $settings['highlight_shape'] ?? 'circle' );
		if ( 'marker' !== $shape && ! isset( self::SHAPES[ $shape ] ) ) {
			$shape = 'circle';
		}

		$class = match ( $shape ) {
			'underline' => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--underline',
			'curly'     => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--curly',
			'double'    => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--double',
			'zigzag'    => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--zigzag',
			'marker'    => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--marker',
			'strike'    => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--strike',
			'diagonal'  => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--diagonal',
			'cross'     => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--cross',
			default     => 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--circle',
		};

		if ( in_array( $shape, self::CROSSING, true ) || 'yes' === ( $settings['highlight_front'] ?? '' ) ) {
			$class .= ' weeline-animated-text__target--front';
		}

		echo '<span class="' . esc_attr( $class ) . '">';
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- html_text() escapes each line.
		echo $this->html_text( $text );

		if ( 'marker' === $shape ) {
			echo '<span class="weeline-animated-text__marker" aria-hidden="true"></span>';
		} else {
			echo '<svg class="weeline-animated-text__shape" viewBox="0 0 500 150" preserveAspectRatio="none" aria-hidden="true" focusable="false">';
			foreach ( self::SHAPES[ $shape ] as $d ) {
				echo '<path d="' . esc_attr( $d ) . '"></path>';
			}
			echo '</svg>';
		}

		echo '</span>';
	}

	/**
	 * The wrapper's class and the `data-weeline-animated-text` config the engine reads.
	 *
	 * Times are converted to seconds here, so the engine hands them to the motion kit as
	 * they are. In the editor canvas the trigger is always `load`, as it is for
	 * the Counter: a viewport- or hover-gated animation would otherwise sit still
	 * while the buyer is editing it.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param string               $effect   Whitelisted effect.
	 */
	private function wrap_attr( array $settings, string $effect ): string {
		$class = match ( $effect ) {
			'rotate'    => 'weeline-animated-text weeline-animated-text--rotate',
			'split'     => 'weeline-animated-text weeline-animated-text--split',
			'highlight' => 'weeline-animated-text weeline-animated-text--highlight',
			'gradient'  => 'weeline-animated-text weeline-animated-text--gradient',
			default     => 'weeline-animated-text weeline-animated-text--typewriter',
		};

		$trigger = ElementorContext::is_editor_canvas()
			? 'load'
			: $this->pick( (string) ( $settings['smart_trigger'] ?? '' ), array( 'viewport', 'load', 'hover' ), 'viewport' );
		$seconds = fn( string $key ): string => (string) round( $this->milliseconds( $settings, $key ) / 1000, 3 );

		$parts = array(
			'effect: ' . $effect,
			'trigger: ' . $trigger,
			'delay: ' . $seconds( 'start_delay' ),
			'loop: ' . ( 'split' !== $effect && 'yes' === ( $settings['loop'] ?? 'yes' ) ? 'true' : 'false' ),
		);

		if ( 'viewport' === $trigger ) {
			$parts[] = 'offset: ' . (float) ( $settings['viewport_offset']['size'] ?? 10 );
			$parts[] = 'repeat: ' . ( 'yes' === ( $settings['viewport_repeat'] ?? '' ) ? 'true' : 'false' );
		}

		if ( 'gradient' === $effect ) {
			$parts[] = 'duration: ' . $seconds( 'gradient_duration' );
		} elseif ( 'typewriter' !== $effect ) {
			$parts[] = 'duration: ' . $seconds( 'duration' );
		}

		if ( in_array( $effect, array( 'rotate', 'split', 'highlight' ), true ) ) {
			$parts[] = 'ease: ' . $this->safe_ease( (string) ( $settings['easing'] ?? 'power3.out' ) );
		}

		switch ( $effect ) {
			case 'typewriter':
				$parts[] = 'typeSpeed: ' . $seconds( 'type_speed' );
				$parts[] = 'deleteSpeed: ' . $seconds( 'delete_speed' );
				$parts[] = 'hold: ' . $seconds( 'type_hold' );
				$parts[] = 'gap: ' . $seconds( 'type_gap' );
				$parts[] = 'clear: ' . ( 'select' === ( $settings['delete_style'] ?? 'backspace' ) ? 'select' : 'backspace' );
				break;

			case 'rotate':
				$styles  = array( 'slide-up', 'slide-down', 'fade', 'blur', 'flip', 'zoom', 'letters', 'scramble', 'clip' );
				$parts[] = 'style: ' . $this->pick( (string) ( $settings['rotate_style'] ?? '' ), $styles, 'slide-up' );
				$parts[] = 'hold: ' . $seconds( 'rotate_hold' );
				$parts[] = 'width: ' . ( 'longest' === ( $settings['rotate_width'] ?? 'auto' ) ? 'longest' : 'auto' );
				break;

			case 'split':
				$parts[] = 'by: ' . $this->pick( (string) ( $settings['split_by'] ?? '' ), array( 'chars', 'words', 'lines' ), 'chars' );
				$parts[] = 'style: ' . $this->pick( (string) ( $settings['split_style'] ?? '' ), array( 'rise', 'drop', 'fade', 'blur', 'flip', 'scale' ), 'rise' );
				$parts[] = 'stagger: ' . $seconds( 'split_stagger' );
				break;

			case 'highlight':
				$parts[] = 'loopDelay: ' . $seconds( 'loop_delay' );
				break;

			case 'gradient':
				$parts[] = 'direction: ' . ( 'rtl' === ( $settings['gradient_direction'] ?? 'ltr' ) ? 'rtl' : 'ltr' );
				break;
		}

		$config = implode( '; ', $parts ) . ';';

		return ' class="' . esc_attr( $class ) . '" data-weeline-animated-text="' . esc_attr( $config ) . '"';
	}

	/**
	 * A number field's value in milliseconds, kept to what its control allows.
	 *
	 * A field cleared in the panel is saved as '' and would read as 0: a
	 * Rotating Words hold of 0 swaps the word on every frame, a flashing
	 * hazard (WCAG 2.3.1). So anything that is not a finite number falls back
	 * to the control's default, and the value is clamped to its min and max.
	 * Read from the control itself, so the limits are written once.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param string               $key      Control name.
	 */
	private function milliseconds( array $settings, string $key ): float {
		$control = (array) $this->get_controls( $key );
		$default = (float) ( $control['default'] ?? 0 );
		$value   = $settings[ $key ] ?? '';
		$ms      = is_numeric( $value ) ? (float) $value : $default;

		if ( ! is_finite( $ms ) ) {
			$ms = $default;
		}

		$ms = max( (float) ( $control['min'] ?? 0 ), $ms );

		return isset( $control['max'] ) ? min( (float) $control['max'], $ms ) : $ms;
	}

	/**
	 * The Effect control's value, whitelisted.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 */
	private function effect( array $settings ): string {
		return $this->pick( (string) ( $settings['effect'] ?? '' ), array( 'typewriter', 'rotate', 'split', 'highlight', 'gradient' ), 'typewriter' );
	}

	/**
	 * A value from a fixed list, or the fallback.
	 *
	 * @param string             $value    Raw control value.
	 * @param array<int, string> $allowed  Accepted values.
	 * @param string             $fallback Used when $value is not one of them.
	 */
	private function pick( string $value, array $allowed, string $fallback ): string {
		return in_array( $value, $allowed, true ) ? $value : $fallback;
	}

	/**
	 * An easing name the engine understands, never free text: the config attribute is
	 * split on ";" and ":", so anything else could break every value after it.
	 *
	 * @param string $ease Raw control value.
	 */
	private function safe_ease( string $ease ): string {
		return 1 === preg_match( '/^[a-z0-9]+(\.[a-z]+)?(\([0-9.,]*\))?$/i', $ease ) ? $ease : 'power3.out';
	}

	/**
	 * The non-empty lines of a text or textarea control.
	 *
	 * @param string $text Raw control value.
	 * @return array<int, string>
	 */
	private function lines( string $text ): array {
		$lines = preg_split( '/\r\n|\r|\n/', $text );

		return array_values( array_filter( array_map( array( $this, 'breaks' ), false === $lines ? array() : $lines ), static fn( string $line ): bool => '' !== $line ) );
	}

	/**
	 * The one phrase an effect that does not cycle animates, with its breaks.
	 *
	 * @param string $text Raw control value.
	 * @return array<int, string>
	 */
	private function phrase( string $text ): array {
		$phrase = $this->breaks( $text );

		return '' === $phrase ? array() : array( $phrase );
	}

	/**
	 * Text with its line breaks as plain new lines: a typed `<br>` and a new
	 * line in the field both become one, and a `<br>` with a new line beside it
	 * is still one break, not two. Spaces round a break are dropped, and so are
	 * the spaces at the ends of the text, but not a break at an end: that is
	 * how the line is broken between Before Text and the animated words.
	 *
	 * @param string $text Raw control value.
	 */
	private function breaks( string $text ): string {
		$text = (string) preg_replace( '/(?:[ \t]*(?:\r\n|\r|\n))?[ \t]*<br\s*\/?>[ \t]*(?:\r\n|\r|\n)?[ \t]*/i', "\n", $text );
		$text = (string) preg_replace( '/[ \t]*(?:\r\n|\r|\n)[ \t]*/', "\n", $text );

		return trim( $text, " \t" );
	}

	/**
	 * Text for the page, each line escaped and joined by a real line break.
	 * The cycling effects keep a break as a new line instead, which the
	 * stylesheet honours (see `white-space` on the typed line and the words).
	 *
	 * @param string $text Text as breaks() leaves it.
	 */
	private function html_text( string $text ): string {
		return implode( '<br>', array_map( 'esc_html', explode( "\n", $text ) ) );
	}

	/**
	 * Whitelist the HTML tag so only known element names reach the markup.
	 *
	 * @param string $tag Raw control value.
	 */
	private function safe_tag( string $tag ): string {
		return in_array( $tag, array( 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'p', 'span' ), true ) ? $tag : 'h2';
	}

	/**
	 * Whether Elementor is in edit mode, where an empty widget shows a notice
	 * instead of nothing.
	 */
	private function is_editor(): bool {
		// Elementor assigns its editor in Plugin::init() and then fires `elementor/init`.
		if ( ! did_action( 'elementor/init' ) ) {
			return false;
		}

		return \Elementor\Plugin::instance()->editor->is_edit_mode();
	}

	/**
	 * A slider's unit as its default on every device, not only on desktop.
	 *
	 * Elementor seeds a slider's unit with `px` whatever the control's own
	 * size_units are, so a Marker Height of 0.4 would print `0.4px`. A
	 * `default` fixes desktop only (add_responsive_control() turns it into
	 * `desktop_default`), so every other breakpoint Elementor can register gets
	 * the unit too, each with an empty size so a device inherits the desktop
	 * value until it is set.
	 *
	 * @return array<string, array<string, string>>
	 */
	private static function em_unit(): array {
		$args = array( 'default' => array( 'unit' => 'em' ) );

		foreach ( array( 'mobile', 'mobile_extra', 'tablet', 'tablet_extra', 'laptop', 'widescreen' ) as $device ) {
			$args[ $device . '_default' ] = array(
				'unit' => 'em',
				'size' => '',
			);
		}

		return $args;
	}
}
