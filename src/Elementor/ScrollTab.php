<?php
/**
 * Weeline — the Scroll tab.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

use Elementor\Controls_Manager;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * What an element does as the page scrolls.
 *
 * Scroll Effects move it with the scroll (ScrollEffects); Sticky pins it; the Scroll Speed group reacts to how fast the page moves
 * (Velocity Skew leans it with the scroll).
 *
 * Everything here runs on the frontend and in Preview only: in the canvas a
 * pin would hold the element you are editing.
 *
 * Extensions add to the tab through `weeline_register_controls` (fired by
 * Module after these controls) and write their attributes through
 * `weeline_resolve`.
 *
 * Writes `data-weeline-scroll` (Scroll Effects), `data-weeline-parallax` (engine/parallax.js), `data-weeline-sticky` (engine/sticky.js) and `data-weeline-velocity-skew`
 * (engine/velocity.js).
 */
final class ScrollTab {

	/**
	 * Add the tab's controls (the tab itself is opened by Module).
	 *
	 * @param \Elementor\Controls_Stack $element   The control stack being built.
	 * @param bool                      $container Whether the element is a Container.
	 */
	public function register( $element, bool $container ): void { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundAfterLastUsed -- The signature Module calls; Weeline has no Container-only scroll controls.
		$element->add_control(
			'weeline_scroll_notice',
			array(
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => esc_html__(
					'Everything in this tab plays on the frontend and in Preview, so content stays visible and editable while you build. Scroll Effects also play in the canvas when the element\'s Live Preview switch is on.',
					'weeline'
				),
				'content_classes' => 'elementor-panel-alert elementor-panel-alert-info',
			)
		);

		( new ScrollEffects() )->register( $element );

		$this->register_parallax( $element );
		$this->register_sticky( $element );
		$this->register_speed( $element );
	}

	/**
	 * Image Parallax: a picture, or a Container's background image, drifts
	 * inside its frame.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_parallax( $element ): void {
		$element->add_control(
			'weeline_parallax',
			array(
				'label'        => esc_html__( 'Image Parallax', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
				'separator'    => 'before',
				'description'  => esc_html__( 'The picture drifts inside its frame as the page scrolls. On a Container, its background image does.', 'weeline' ),
			)
		);

		$element->start_popover();

		$on = array( 'weeline_parallax' => 'yes' );

		$element->add_control(
			'weeline_parallax_strength',
			array(
				'label'       => esc_html__( 'Strength (%)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 12,
				'min'         => 2,
				'max'         => 40,
				'description' => esc_html__( 'How far it drifts. A stronger drift shows the picture larger, so its edges never come into view.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_parallax_dir',
			array(
				'label'       => esc_html__( 'Moves', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'slow',
				'description' => esc_html__( 'Slower trails behind the page, Faster runs ahead of it. Left and Right drift sideways.', 'weeline' ),
				'options'     => array(
					'slow'  => esc_html__( 'Slower', 'weeline' ),
					'fast'  => esc_html__( 'Faster', 'weeline' ),
					'left'  => esc_html__( 'Left', 'weeline' ),
					'right' => esc_html__( 'Right', 'weeline' ),
				),
				'condition'   => $on,
			)
		);

		$element->end_popover();
	}

	/**
	 * A `data-weeline-parallax` value (engine/parallax.js), for the effect and
	 * the Image widget: `on: image; strength: 12; dir: slow;`
	 *
	 * @param string $on       'image', 'background' or 'frame' (the Image widget).
	 * @param mixed  $strength The Strength setting.
	 * @param mixed  $dir      The Moves setting.
	 */
	public static function parallax_value( string $on, $strength, $dir ): string {
		$strength = is_numeric( $strength ) ? max( 2.0, min( 40.0, (float) $strength ) ) : 12.0;
		$dir      = in_array( $dir, array( 'fast', 'left', 'right' ), true ) ? $dir : 'slow';

		return 'on: ' . $on . '; strength: ' . Vocabulary::number( $strength ) . '; dir: ' . $dir . ';';
	}

	/**
	 * Sticky: a scroll scene pin with a boundary.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_sticky( $element ): void {
		$element->add_control(
			'weeline_sticky',
			array(
				'label'        => esc_html__( 'Sticky', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
				'separator'    => 'before',
			)
		);

		$element->start_popover();

		$on = array( 'weeline_sticky' => 'yes' );

		$element->add_control(
			'weeline_sticky_offset',
			array(
				'label'       => esc_html__( 'Top Offset (px)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 0,
				'min'         => 0,
				'step'        => 1,
				'description' => esc_html__(
					'Gap kept between the top of the viewport and the element while pinned — e.g. to clear a sticky header.',
					'weeline'
				),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_sticky_offset_up',
			array(
				'label'       => esc_html__( 'Offset on Scroll Up (px)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'step'        => 1,
				'placeholder' => esc_html__( 'Auto', 'weeline' ),
				'description' => esc_html__(
					'Optional. A different top gap while scrolling up; Top Offset applies scrolling down. The element glides between them.',
					'weeline'
				),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_sticky_boundary',
			array(
				'label'       => esc_html__( 'Ends At', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'auto',
				'options'     => array(
					'auto'     => esc_html__( 'Parent bottom (Auto)', 'weeline' ),
					'selector' => esc_html__( 'Custom element', 'weeline' ),
				),
				'description' => esc_html__(
					'Auto keeps it pinned until its bottom reaches the bottom of its parent — the classic sticky sidebar.',
					'weeline'
				),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_sticky_boundary_selector',
			array(
				'label'       => esc_html__( 'Boundary Selector', 'weeline' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '.some-section',
				'description' => esc_html__( 'The element or section this sticks within / hands off to — see Release When.', 'weeline' ),
				'ai'          => array( 'active' => false ),
				'condition'   => $on + array( 'weeline_sticky_boundary' => 'selector' ),
			)
		);

		$element->add_control(
			'weeline_sticky_boundary_end',
			array(
				'label'       => esc_html__( 'Release When', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'bottom',
				'options'     => array(
					'bottom' => esc_html__( 'Pin Through', 'weeline' ),
					'top'    => esc_html__( 'Hand Off', 'weeline' ),
				),
				'description' => esc_html__(
					'Pin Through: pins until the element bottom meets the selector bottom. Hand Off: releases when the selector reaches the pin line.',
					'weeline'
				),
				'condition'   => $on + array( 'weeline_sticky_boundary' => 'selector' ),
			)
		);

		$element->add_control(
			'weeline_sticky_pin_spacing',
			array(
				'label'     => esc_html__( 'Placeholder on Sticky', 'weeline' ),
				'type'      => Controls_Manager::SWITCHER,
				'default'   => '',
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_sticky_zindex',
			array(
				'label'       => esc_html__( 'Z-Index While Pinned', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => '',
				'min'         => 0,
				'placeholder' => '10',
				'description' => esc_html__(
					'Optional. While pinned it sits above page content by default. Set 0 to let a following section scroll over it.',
					'weeline'
				),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_sticky_markers',
			array(
				'label'       => esc_html__( 'Debug Markers', 'weeline' ),
				'type'        => Controls_Manager::SWITCHER,
				'default'     => '',
				'description' => esc_html__( 'Development only — remove before publishing.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->end_popover();
	}

	/**
	 * Velocity Skew — reacts to scroll SPEED.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_speed( $element ): void {
		$element->add_control(
			'weeline_speed_heading',
			array(
				'label'     => esc_html__( 'Scroll Speed', 'weeline' ),
				'type'      => Controls_Manager::HEADING,
				'separator' => 'before',
			)
		);

		$element->add_control(
			'weeline_velocity_skew',
			array(
				'label'        => esc_html__( 'Scroll Speed', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
				'description'  => esc_html__( 'Leans with the scroll — the faster the scroll, the stronger — and settles when it stops.', 'weeline' ),
			)
		);

		$element->start_popover();

		$on = array( 'weeline_velocity_skew' => 'yes' );

		$element->add_control(
			'weeline_velocity_skew_max',
			array(
				'label'       => esc_html__( 'Max Skew (°)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 8,
				'min'         => 0,
				'max'         => 30,
				'description' => esc_html__( '0 for no lean: Stretch alone, say.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_velocity_axis',
			array(
				'label'     => esc_html__( 'Lean', 'weeline' ),
				'type'      => Controls_Manager::CHOOSE,
				'default'   => 'y',
				'toggle'    => false,
				'options'   => array(
					'y' => array(
						'title' => esc_html__( 'Vertical', 'weeline' ),
						'icon'  => 'eicon-v-align-stretch',
					),
					'x' => array(
						'title' => esc_html__( 'Horizontal', 'weeline' ),
						'icon'  => 'eicon-h-align-stretch',
					),
				),
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_velocity_stretch',
			array(
				'label'       => esc_html__( 'Stretch (%)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 0,
				'min'         => 0,
				'max'         => 50,
				'description' => esc_html__( 'How much taller it grows at full speed, along the scroll. 0 for none.', 'weeline' ),
				'condition'   => $on,
			)
		);

		/**
		 * Fires after Scroll Speed's own effects, inside its popover: an
		 * extension's effects driven by the same speed (Weeline Pro: Tilt,
		 * Blur, Drift). Show them with the condition given.
		 *
		 * @param \Elementor\Controls_Stack $element The control stack.
		 * @param array<string, string>     $on      The condition Scroll Speed's controls use.
		 */
		do_action( 'weeline_scroll_speed_controls', $element, $on );

		$element->add_control(
			'weeline_velocity_sens',
			array(
				'label'       => esc_html__( 'Sensitivity (%)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 100,
				'min'         => 25,
				'max'         => 400,
				'separator'   => 'before',
				'description' => esc_html__( 'How fast a scroll reaches the full effect: higher, and a gentle scroll already does.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_velocity_settle',
			array(
				'label'       => esc_html__( 'Settle Time (s)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 0.8,
				'min'         => 0.1,
				'max'         => 3,
				'step'        => 0.1,
				'description' => esc_html__( 'How long it takes to come back to rest when the scroll stops.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_velocity_ease',
			array(
				'label'     => esc_html__( 'Settle Easing', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'in-out',
				'options'   => Easing::options(),
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_velocity_dir',
			array(
				'label'     => esc_html__( 'Direction', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'follow',
				'options'   => array(
					'follow'  => esc_html__( 'With the scroll', 'weeline' ),
					'reverse' => esc_html__( 'Against the scroll', 'weeline' ),
					'same'    => esc_html__( 'Always the same way', 'weeline' ),
				),
				'condition' => $on,
			)
		);

		$element->end_popover();
	}

	/**
	 * This tab's attributes for the element about to render, name => value.
	 *
	 * A layer the conflict rule switched off (`off`) writes nothing:
	 * Scroll Speed's lean when another layer holds the skew, Sticky when an
	 * extension's own pin takes the element.
	 *
	 * @param \Elementor\Element_Base $element   The element.
	 * @param array<string, mixed>    $settings  Display settings.
	 * @param array<string, mixed>    $resolved  Conflicts::resolve() for this element.
	 * @param string                  $media     Device gate ("Turn off on mobile"), or ''.
	 * @param bool                    $container Whether the element is a Container.
	 * @return array<string, string>
	 */
	public function apply( $element, array $settings, array $resolved, string $media, bool $container ): array {
		$attrs = array();
		$off   = (array) ( $resolved['off'] ?? array() );

		$scroll_fx = ScrollEffects::value( $settings, $resolved );

		if ( '' !== $scroll_fx ) {
			$attrs['data-weeline-scroll'] = Dsl::with_media( $scroll_fx, $media );
		}

		if ( 'yes' === ( $settings['weeline_parallax'] ?? '' ) ) {
			$attrs['data-weeline-parallax'] = Dsl::with_media(
				self::parallax_value( $container ? 'background' : 'image', $settings['weeline_parallax_strength'] ?? null, $settings['weeline_parallax_dir'] ?? '' ),
				$media
			);
		}

		if ( 'yes' === ( $settings['weeline_sticky'] ?? '' ) && empty( $off['sticky'] ) ) {
			$attrs['data-weeline-sticky'] = Dsl::with_media( $this->sticky_value( $settings ), $media );
		}

		// Another layer holding the skew takes the lean only: Stretch and the rest still run.
		if ( 'yes' === ( $settings['weeline_velocity_skew'] ?? '' ) ) {
			$speed = empty( $off['velocity_skew'] ) ? $settings : array( 'weeline_velocity_skew_max' => 0 ) + $settings;

			$attrs['data-weeline-velocity-skew'] = Dsl::with_media( self::speed_value( $speed ), $media );
		}

		return $attrs;
	}

	/**
	 * The `data-weeline-velocity-skew` value (engine/velocity.js): the lean,
	 * and the rest only when it is not at its default, so an element saved
	 * before these settings writes what it always did. The keys: `max: 0-30;`
	 * `axis: x;` `stretch: 0-50;` `sens: 0.25-4;` `settle: 0.1-3;`
	 * `ease: <Easing key>;` `dir: reverse | same;`
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	public static function speed_value( array $settings ): string {
		$num = static function ( string $key, float $fallback, float $min, float $max ) use ( $settings ): float {
			$v = $settings[ $key ] ?? null;
			return is_numeric( $v ) ? max( $min, min( $max, (float) $v ) ) : $fallback;
		};

		$parts = array( 'max: ' . Vocabulary::number( $num( 'weeline_velocity_skew_max', 8, 0, 30 ) ) . ';' );

		if ( 'x' === ( $settings['weeline_velocity_axis'] ?? '' ) ) {
			$parts[] = 'axis: x;';
		}

		$stretch = $num( 'weeline_velocity_stretch', 0, 0, 50 );
		if ( $stretch > 0 ) {
			$parts[] = 'stretch: ' . Vocabulary::number( $stretch ) . ';';
		}

		$sens = $num( 'weeline_velocity_sens', 100, 25, 400 );
		if ( 100.0 !== $sens ) {
			$parts[] = 'sens: ' . Vocabulary::number( $sens / 100 ) . ';';
		}

		$settle = $num( 'weeline_velocity_settle', 0.8, 0.1, 3 );
		if ( 0.8 !== $settle ) {
			$parts[] = 'settle: ' . Vocabulary::number( $settle ) . ';';
		}

		$ease = (string) ( $settings['weeline_velocity_ease'] ?? '' );
		if ( '' !== $ease && 'in-out' !== $ease && isset( Easing::MOTION[ $ease ] ) ) {
			$parts[] = 'ease: ' . $ease . ';';
		}

		$dir = (string) ( $settings['weeline_velocity_dir'] ?? '' );
		if ( in_array( $dir, array( 'reverse', 'same' ), true ) ) {
			$parts[] = 'dir: ' . $dir . ';';
		}

		return implode( ' ', $parts );
	}

	/**
	 * Build the `data-weeline-sticky` value — see engine/sticky.js for how each
	 * key maps to the motion kit's scene.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	private function sticky_value( array $settings ): string {
		$parts = array();

		$offset = (int) ( $settings['weeline_sticky_offset'] ?? 0 );

		if ( $offset > 0 ) {
			$parts[] = 'offset: ' . $offset;
		}

		$offset_up = $settings['weeline_sticky_offset_up'] ?? '';

		if ( '' !== trim( (string) $offset_up ) && is_numeric( $offset_up ) ) {
			$parts[] = 'offsetUp: ' . (int) $offset_up;
		}

		if ( 'selector' === ( $settings['weeline_sticky_boundary'] ?? 'auto' ) ) {
			$boundary = trim( (string) ( $settings['weeline_sticky_boundary_selector'] ?? '' ) );

			if ( '' !== $boundary ) {
				$parts[] = "boundary: '" . Dsl::safe( $boundary ) . "'";

				if ( 'top' === ( $settings['weeline_sticky_boundary_end'] ?? 'bottom' ) ) {
					$parts[] = "boundaryEnd: 'top'";
				}
			}
		}

		$parts[] = 'pinSpacing: ' . ( 'yes' === ( $settings['weeline_sticky_pin_spacing'] ?? '' ) ? 'true' : 'false' );

		$z_index = trim( (string) ( $settings['weeline_sticky_zindex'] ?? '' ) );

		if ( '' !== $z_index && is_numeric( $z_index ) ) {
			$parts[] = 'zIndex: ' . (int) $z_index;
		}

		if ( 'yes' === ( $settings['weeline_sticky_markers'] ?? '' ) ) {
			$parts[] = 'markers: true';
		}

		return Dsl::join( $parts );
	}
}
