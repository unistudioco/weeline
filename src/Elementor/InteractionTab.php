<?php
/**
 * Weeline — the Interaction tab.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

use Elementor\Controls_Manager;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * What an element does under the pointer.
 *
 * Hover or Click (one at a time) moves it to an effect's values and back.
 * "Triggered By: Parent container" lets a card move its title, image and
 * arrow together. The Mouse group follows the pointer (Mouse Track, 3D Tilt,
 * Magnetic — each on its own popover, all off on touch screens).
 *
 * Every effect that can be on or off is a popover toggle, as in Elementor
 * Pro's Mouse Effects: opening it turns the effect on, its reset arrow turns
 * it off, and its options stay out of the panel until then.
 *
 * Extensions add to the tab through `weeline_register_controls` (fired by
 * Module after these controls) and write their attributes through
 * `weeline_resolve`.
 *
 * Writes `data-weeline-trigger` / `-trigger-anim` (engine/interactions.js) and
 * `data-weeline-mouse` (engine/mouse.js).
 */
final class InteractionTab {

	/**
	 * Add the tab's controls (the tab itself is opened by Module).
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	public function register( $element ): void {
		$this->register_interaction( $element );
		$this->register_mouse( $element );
	}

	/**
	 * Hover / Click.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_interaction( $element ): void {
		$on = array( 'weeline_interaction!' => '' );

		$element->add_control(
			'weeline_interaction',
			array(
				'label'   => esc_html__( 'Interaction', 'weeline' ),
				'type'    => Controls_Manager::SELECT,
				'default' => '',
				'options' => array(
					''      => esc_html__( 'None', 'weeline' ),
					'hover' => esc_html__( 'Hover', 'weeline' ),
					'click' => esc_html__( 'Click', 'weeline' ),
				),
			)
		);

		$element->add_control(
			'weeline_interaction_on',
			array(
				'label'       => esc_html__( 'Triggered By', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => '',
				'options'     => array(
					''       => esc_html__( 'This element', 'weeline' ),
					'parent' => esc_html__( 'Parent container', 'weeline' ),
				),
				'description' => esc_html__(
					'Parent container: plays when the container around this element is hovered or clicked, so a whole card can move its parts together.',
					'weeline'
				),
				'condition'   => $on,
			)
		);

		$element->add_control(
			'weeline_interaction_effect',
			array(
				'label'     => esc_html__( 'Effect', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'grow',
				'options'   => array(
					'grow'   => esc_html__( 'Grow', 'weeline' ),
					'shrink' => esc_html__( 'Shrink', 'weeline' ),
					'lift'   => esc_html__( 'Lift Up', 'weeline' ),
					'sink'   => esc_html__( 'Sink Down', 'weeline' ),
					'tilt'   => esc_html__( 'Tilt', 'weeline' ),
					'pop'    => esc_html__( 'Pop (lift + grow)', 'weeline' ),
					'fade'   => esc_html__( 'Fade Only', 'weeline' ),
				),
				'condition' => $on,
			)
		);

		// Rests at opacity 0 and fades in on the trigger — "show this when the
		// card is hovered". CSS hides it (apply() adds weeline-reveal-hidden), so it
		// is hidden before any script runs. Where "Turn off on mobile" can switch the
		// interaction off, CSS hides it only while the interaction is running.
		$element->add_control(
			'weeline_interaction_hidden',
			array(
				'label'        => esc_html__( 'Hidden Until Triggered', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'Invisible until the trigger, then fades in with the effect. Keyboard focus shows it too.', 'weeline' ),
				'condition'    => $on,
			)
		);

		$element->add_control(
			'weeline_interaction_hidden_touch',
			array(
				'label'        => esc_html__( 'Hidden on Touch Screens', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'description'  => esc_html__( 'A phone cannot hover, so by default it stays visible there. On, it waits for a tap.', 'weeline' ),
				'condition'    => $on + array( 'weeline_interaction_hidden' => 'yes' ),
			)
		);

		$element->add_control(
			'weeline_interaction_duration',
			array(
				'label'     => esc_html__( 'Duration (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0.3,
				'min'       => 0.1,
				'max'       => 3,
				'step'      => 0.1,
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_interaction_ease',
			array(
				'label'     => esc_html__( 'Easing', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => '',
				'options'   => array( '' => esc_html__( 'Default', 'weeline' ) ) + Easing::options(),
				'condition' => $on,
			)
		);

		$element->add_control(
			'weeline_interaction_selector',
			array(
				'label'       => esc_html__( 'Target Selector', 'weeline' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => esc_html__( 'Leave empty for this element', 'weeline' ),
				'description' => esc_html__( 'Move a nested child instead — hover the card, grow the image inside it.', 'weeline' ),
				'ai'          => array( 'active' => false ),
				'condition'   => $on,
			)
		);
	}

	/**
	 * Mouse Track, 3D Tilt, Magnetic.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private function register_mouse( $element ): void {
		$element->add_control(
			'weeline_mouse_heading',
			array(
				'label'     => esc_html__( 'Mouse', 'weeline' ),
				'type'      => Controls_Manager::HEADING,
				'separator' => 'before',
			)
		);

		$element->add_control(
			'weeline_mouse_note',
			array(
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => esc_html__( 'Follows the pointer. Off on touch screens.', 'weeline' ),
				'content_classes' => 'elementor-descriptor',
			)
		);

		$element->add_control(
			'weeline_mouse_track',
			array(
				'label'        => esc_html__( 'Mouse Follow', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
			)
		);

		$element->start_popover();

		$track = array( 'weeline_mouse_track' => 'yes' );

		$element->add_control(
			'weeline_mouse_track_dir',
			array(
				'label'     => esc_html__( 'Direction', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'with',
				'options'   => array(
					'with'    => esc_html__( 'With the pointer', 'weeline' ),
					'against' => esc_html__( 'Against the pointer', 'weeline' ),
				),
				'condition' => $track,
			)
		);

		$element->add_control(
			'weeline_mouse_track_strength',
			array(
				'label'     => esc_html__( 'Strength (px)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 24,
				'min'       => 1,
				'max'       => 300,
				'condition' => $track,
			)
		);

		$element->add_control(
			'weeline_mouse_track_rel',
			array(
				'label'       => esc_html__( 'Relative To', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'parent',
				'options'     => array(
					'element' => esc_html__( 'This element', 'weeline' ),
					'parent'  => esc_html__( 'Parent container', 'weeline' ),
					'page'    => esc_html__( 'Whole page', 'weeline' ),
				),
				'description' => esc_html__(
					'Parent container: moves while the pointer is anywhere over the container around it, so shapes in a hero react together.',
					'weeline'
				),
				'condition'   => $track,
			)
		);

		$element->add_control(
			'weeline_mouse_track_smooth',
			array(
				'label'     => esc_html__( 'Smoothing (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0.6,
				'min'       => 0,
				'max'       => 3,
				'step'      => 0.1,
				'condition' => $track,
			)
		);

		$element->end_popover();

		$element->add_control(
			'weeline_mouse_tilt',
			array(
				'label'        => esc_html__( '3D Tilt', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
			)
		);

		$element->start_popover();

		$tilt = array( 'weeline_mouse_tilt' => 'yes' );

		$element->add_control(
			'weeline_mouse_tilt_max',
			array(
				'label'     => esc_html__( 'Max Angle (°)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 10,
				'min'       => 1,
				'max'       => 45,
				'condition' => $tilt,
			)
		);

		$element->add_control(
			'weeline_mouse_tilt_scale',
			array(
				'label'     => esc_html__( 'Scale', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 1.03,
				'min'       => 0.8,
				'max'       => 1.5,
				'step'      => 0.01,
				'condition' => $tilt,
			)
		);

		$element->add_control(
			'weeline_mouse_tilt_speed',
			array(
				'label'     => esc_html__( 'Speed (ms)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 400,
				'min'       => 50,
				'max'       => 3000,
				'step'      => 50,
				'condition' => $tilt,
			)
		);

		$element->add_control(
			'weeline_mouse_tilt_glare',
			array(
				'label'     => esc_html__( 'Glare', 'weeline' ),
				'type'      => Controls_Manager::SWITCHER,
				'default'   => 'yes',
				'condition' => $tilt,
			)
		);

		$element->add_control(
			'weeline_mouse_tilt_depth',
			array(
				'label'       => esc_html__( 'Depth Layers', 'weeline' ),
				'type'        => Controls_Manager::TEXT,
				'default'     => '',
				'placeholder' => '.elementor-widget-image',
				'description' => esc_html__(
					'Children matching this selector drift the other way as it tilts, for depth. Leave empty for none.',
					'weeline'
				),
				'ai'          => array( 'active' => false ),
				'condition'   => $tilt,
			)
		);

		$element->end_popover();

		$element->add_control(
			'weeline_mouse_magnet',
			array(
				'label'        => esc_html__( 'Magnetic', 'weeline' ),
				'type'         => Controls_Manager::POPOVER_TOGGLE,
				'return_value' => 'yes',
			)
		);

		$element->start_popover();

		$magnet = array( 'weeline_mouse_magnet' => 'yes' );

		$element->add_control(
			'weeline_mouse_magnet_strength',
			array(
				'label'     => esc_html__( 'Pull Strength', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0.4,
				'min'       => 0.05,
				'max'       => 1,
				'step'      => 0.05,
				'condition' => $magnet,
			)
		);

		$element->add_control(
			'weeline_mouse_magnet_reach',
			array(
				'label'       => esc_html__( 'Reach (px)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 60,
				'min'         => 0,
				'max'         => 400,
				'step'        => 10,
				'description' => esc_html__( 'How far beyond its edges the pointer starts pulling it.', 'weeline' ),
				'condition'   => $magnet,
			)
		);

		$element->end_popover();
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
		$attrs = array();
		$type  = (string) ( $settings['weeline_interaction'] ?? '' );

		if ( in_array( $type, array( 'hover', 'click' ), true ) ) {
			$value = $this->interaction_value( $settings, $resolved );

			if ( '' !== $value ) {
				$attrs['data-weeline-trigger']      = $type;
				$attrs['data-weeline-trigger-anim'] = Dsl::with_media( $value, $media );

				if ( self::hidden( $settings ) ) {
					$classes = array( 'weeline-reveal-hidden' );

					if ( 'yes' === ( $settings['weeline_interaction_hidden_touch'] ?? '' ) ) {
						$classes[] = 'weeline-reveal-touch';
					}

					// With "Turn off on mobile" the interaction only exists
					// where its media query matches; elsewhere nothing would
					// ever show the element. So CSS hides a gated element only
					// while the engine holds the page and once the interaction
					// is live (engine/interactions.js adds weeline-reveal-live).
					if ( '' !== $media ) {
						$classes[] = 'weeline-reveal-gated';
					}

					$attrs['class'] = implode( ' ', $classes );
				}
			}
		}

		$mouse = $this->mouse_value( $settings, $resolved );

		if ( '' !== $mouse ) {
			$attrs['data-weeline-mouse'] = Dsl::with_media( $mouse, $media );
		}

		return $attrs;
	}

	/**
	 * Whether a Hover / Click interaction starts hidden.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 */
	private static function hidden( array $settings ): bool {
		return 'yes' === ( $settings['weeline_interaction_hidden'] ?? '' );
	}

	/**
	 * Build the `data-weeline-trigger-anim` value — the state the element moves
	 * to and back from, minus whatever a Mouse effect or a pin owns.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param array<string, mixed> $resolved Conflicts::resolve() result.
	 */
	private function interaction_value( array $settings, array $resolved ): string {
		$state = Vocabulary::motion_vars( Conflicts::interaction_values( $settings ) );
		$vars  = $state['vars'];

		// Hidden until triggered: the end state is fully visible.
		if ( self::hidden( $settings ) ) {
			$vars['opacity'] = 1;
		}

		foreach ( (array) ( $resolved['skip']['interaction'] ?? array() ) as $prop ) {
			foreach ( 'skew' === $prop ? array( 'skewX', 'skewY' ) : array( (string) $prop ) as $key ) {
				unset( $vars[ $key ] );
			}
		}

		if ( array() === array_diff( array_keys( $vars ), array( 'transformOrigin', 'transformPerspective' ) ) ) {
			return '';
		}

		$parts   = array( 'to: ' . Vocabulary::literal( $vars ) );
		$parts[] = 'duration: ' . Vocabulary::number( (float) ( $settings['weeline_interaction_duration'] ?? 0.3 ) );

		$ease = Vocabulary::ease( (string) ( $settings['weeline_interaction_ease'] ?? '' ) );

		if ( '' !== $ease ) {
			$parts[] = "ease: '" . $ease . "'";
		}

		$selector = trim( (string) ( $settings['weeline_interaction_selector'] ?? '' ) );

		if ( '' !== $selector ) {
			$parts[] = "selector: '" . Dsl::safe( $selector ) . "'";
		}

		if ( 'parent' === ( $settings['weeline_interaction_on'] ?? '' ) ) {
			$parts[] = "on: 'parent'";
		}

		return Dsl::join( $parts );
	}

	/**
	 * Build the `data-weeline-mouse` value — flat keys for engine/mouse.js —
	 * leaving out whatever the conflict rule switched off.
	 *
	 * @param array<string, mixed> $settings Display settings.
	 * @param array<string, mixed> $resolved Conflicts::resolve() result.
	 */
	private function mouse_value( array $settings, array $resolved ): string {
		$parts = array();
		$on    = static fn( string $key ): bool => 'yes' === ( $settings[ 'weeline_mouse_' . $key ] ?? '' ) && ! isset( $resolved['skip'][ $key ] );
		$value = static fn( string $key, float $fallback ): float => is_numeric( $settings[ $key ] ?? null ) ? (float) $settings[ $key ] : $fallback;
		$num   = static fn( string $key, float $fallback ): string => Vocabulary::number( $value( $key, $fallback ) );

		if ( $on( 'track' ) ) {
			$rel = (string) ( $settings['weeline_mouse_track_rel'] ?? 'parent' );

			$parts[] = 'track: true';
			$parts[] = 'trackDir: ' . ( 'against' === ( $settings['weeline_mouse_track_dir'] ?? 'with' ) ? 'against' : 'with' );
			$parts[] = 'trackStrength: ' . $num( 'weeline_mouse_track_strength', 24 );
			$parts[] = 'trackRel: ' . ( in_array( $rel, array( 'element', 'parent', 'page' ), true ) ? $rel : 'parent' );
			$parts[] = 'trackSmooth: ' . $num( 'weeline_mouse_track_smooth', 0.6 );
		}

		if ( $on( 'tilt' ) ) {
			$parts[] = 'tilt: true';
			$parts[] = 'tiltMax: ' . $num( 'weeline_mouse_tilt_max', 10 );
			$parts[] = 'tiltScale: ' . $num( 'weeline_mouse_tilt_scale', 1.03 );
			$parts[] = 'tiltSpeed: ' . Vocabulary::number( $value( 'weeline_mouse_tilt_speed', 400 ) / 1000 );
			$parts[] = 'tiltGlare: ' . ( 'yes' === ( $settings['weeline_mouse_tilt_glare'] ?? 'yes' ) ? 'true' : 'false' );

			$depth = trim( (string) ( $settings['weeline_mouse_tilt_depth'] ?? '' ) );

			if ( '' !== $depth ) {
				$parts[] = 'tiltDepth: ' . Dsl::safe( $depth );
			}
		}

		if ( $on( 'magnet' ) ) {
			$parts[] = 'magnet: true';
			$parts[] = 'magnetStrength: ' . $num( 'weeline_mouse_magnet_strength', 0.4 );
			$parts[] = 'magnetReach: ' . $num( 'weeline_mouse_magnet_reach', 60 );
		}

		return Dsl::join( $parts );
	}
}
