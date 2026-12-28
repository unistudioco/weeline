<?php
/**
 * The Motion Spec's table: each Spec path, the setting it is, and its rules.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Spec;

use Weeline\Elementor\Draw;
use Weeline\Elementor\Vocabulary;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * One table drives everything the Spec does — validate(), to_settings(),
 * from_settings(), the save guard, and the editor's `weeline.spec`
 * (printed into the editor config). There is no second mapping anywhere.
 *
 * The table says only what the Spec adds: the path, the setting key and the
 * value's type. Each field's default, range and choices are read from the
 * control itself as Elementor registered it (the Container's controls, then
 * the shared widget controls), so the Spec can never drift from the panel —
 * change a control's `max` and the Spec follows. A field may still state
 * `default`, `min`, `max` or `options` of its own: it wins over the control
 * (used where a control has no limit, e.g. Sticky's offset).
 *
 * Types (see Clean):
 *   enum      one of the control's options (a string)
 *   number    a number in [min, max]; int: the same, whole
 *   bool      true / false ⇄ the switch's return value / ''
 *   selector  a CSS selector, cleaned
 *   text      free text, tags and control characters removed
 *   color     a CSS colour, or { "global": "globals/colors?id=…" }
 *   slider    a number ⇄ Elementor's { unit, size, sizes }
 *   position  Sequence Position: `at` (seconds) plus its stored text
 *   markers   the dock's markers: [ { "t": 1.2, "name": "Click" } ] ⇄ JSON text
 *   off       the eye: { "loop": "yes" } ⇄ "loop:yes"
 *   effects   Scroll Effects: [ { "type": "y", "dir": "up", "speed": 4, "range": [ 0, 100 ] } ]
 *             ⇄ the master switch and each row's switch, direction, speed and range
 *   json      any JSON value ⇄ JSON text (for an extension's parts); with
 *             `store => 'array'`, the setting is the array itself, for a
 *             control that stores one (read back from either)
 *   list      some of the field's own `options` (a list of strings, required):
 *             [ "desktop", "mobile" ] ⇄ the same array in a multiple SELECT
 * An extension's own type names one of these as its `base` and brings a
 * `clean` callable (PHP) and `weeline.spec.registerType()` (JS).
 */
final class Fields {

	/**
	 * The types Weeline knows.
	 */
	public const TYPES = array( 'enum', 'number', 'int', 'bool', 'selector', 'text', 'color', 'slider', 'position', 'markers', 'off', 'json', 'effects', 'list' );

	/**
	 * Node keys that are not fields.
	 */
	public const RESERVED = array( 'spec', 'element', 'children' );

	/**
	 * The filtered, resolved table, built once per request.
	 *
	 * @var array<string, array<string, mixed>>|null
	 */
	private static ?array $all = null;

	/**
	 * Every free setting, by Spec path.
	 *
	 * `free` lists the choices Weeline itself offers for a filterable
	 * list (the rest come from an extension: describe() marks them Pro).
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function base(): array {
		return array(
			// Entrance: how it arrives (EntranceTab).
			'entrance.type'             => array(
				'key'  => 'weeline_type',
				'type' => 'enum',
				'free' => array( '', 'reveal', 'split', 'timeline' ),
			),
			'entrance.effect'           => array(
				'key'  => 'weeline_effect',
				'type' => 'enum',
				'free' => array_keys( Vocabulary::PRESETS ),
			),
			'entrance.split.by'         => array(
				'key'  => 'weeline_split_by',
				'type' => 'enum',
			),
			'entrance.split.mask'       => array(
				'key'  => 'weeline_split_mask',
				'type' => 'enum',
			),
			'entrance.duration'         => array(
				'key'  => 'weeline_duration',
				'type' => 'number',
			),
			'entrance.delay'            => array(
				'key'  => 'weeline_delay',
				'type' => 'number',
			),
			'entrance.ease'             => array(
				'key'  => 'weeline_ease',
				'type' => 'enum',
				'free' => array_merge( array( '' ), array_keys( Easing::MOTION ) ),
			),
			'entrance.plays'            => array(
				'key'  => 'weeline_plays',
				'type' => 'enum',
			),
			'entrance.selector'         => array(
				'key'  => 'weeline_selector',
				'type' => 'selector',
			),
			'entrance.stagger.on'       => array(
				'key'  => 'weeline_stagger',
				'type' => 'bool',
			),
			'entrance.stagger.each'     => array(
				'key'  => 'weeline_stagger_duration',
				'type' => 'number',
			),
			// Seconds from the Timeline's start; the element's own Delay comes after.
			'entrance.at'               => array(
				'key'  => 'weeline_position',
				'type' => 'position',
				'raw'  => 'entrance.position',
				'min'  => 0,
				'max'  => 600,
			),

			// Timeline: the host's own playback (EntranceTab::register_timeline()).
			'timeline.trigger'          => array(
				'key'  => 'weeline_timeline_trigger',
				'type' => 'enum',
				'free' => array( 'autoplay', 'visible' ),
			),
			'timeline.replay'           => array(
				'key'  => 'weeline_timeline_replay',
				'type' => 'enum',
			),
			'timeline.delay'            => array(
				'key'  => 'weeline_timeline_delay',
				'type' => 'number',
				'max'  => 60,
			),
			'timeline.repeat'           => array(
				'key'  => 'weeline_timeline_repeat',
				'type' => 'int',
				'max'  => 999,
			),
			'timeline.hold'             => array(
				'key'  => 'weeline_timeline_hold',
				'type' => 'number',
			),
			'timeline.fade'             => array(
				'key'  => 'weeline_timeline_fade',
				'type' => 'number',
			),
			'timeline.gap'              => array(
				'key'  => 'weeline_timeline_gap',
				'type' => 'number',
			),
			'timeline.alternate'        => array(
				'key'  => 'weeline_timeline_yoyo',
				'type' => 'bool',
			),
			'timeline.reduced'          => array(
				'key'  => 'weeline_timeline_reduced',
				'type' => 'enum',
			),
			'timeline.markers'          => array(
				'key'  => 'weeline_timeline_markers',
				'type' => 'markers',
			),

			// Then Loop.
			'loop.on'                   => array(
				'key'  => 'weeline_loop_on',
				'type' => 'bool',
			),
			'loop.motion'               => array(
				'key'  => 'weeline_loop',
				'type' => 'enum',
				'free' => array_keys( Vocabulary::LOOPS ),
			),
			'loop.shine'                => array(
				'key'  => 'weeline_loop_shine',
				'type' => 'color',
			),
			'loop.duration'             => array(
				'key'  => 'weeline_loop_duration',
				'type' => 'number',
			),
			'loop.strength'             => array(
				'key'  => 'weeline_loop_amount',
				'type' => 'slider',
			),
			'loop.reverse'              => array(
				'key'  => 'weeline_loop_reverse',
				'type' => 'bool',
			),
			'loop.gap'                  => array(
				'key'  => 'weeline_loop_gap',
				'type' => 'number',
			),
			'loop.count'                => array(
				'key'  => 'weeline_loop_count',
				'type' => 'int',
			),
			'loop.offset'               => array(
				'key'  => 'weeline_loop_offset',
				'type' => 'number',
			),
			'loop.random'               => array(
				'key'  => 'weeline_loop_random',
				'type' => 'bool',
			),
			'loop.organic'              => array(
				'key'  => 'weeline_loop_organic',
				'type' => 'bool',
			),
			'loop.origin_x'             => array(
				'key'  => 'weeline_loop_origin_x',
				'type' => 'enum',
			),
			'loop.origin_y'             => array(
				'key'  => 'weeline_loop_origin_y',
				'type' => 'enum',
			),
			'loop.play'                 => array(
				'key'  => 'weeline_loop_play',
				'type' => 'enum',
			),
			// Containers only.
			'loop.wave'                 => array(
				'key'  => 'weeline_loop_wave',
				'type' => 'bool',
			),
			'loop.wave_delay'           => array(
				'key'  => 'weeline_loop_wave_delay',
				'type' => 'number',
			),

			// Interaction: Hover / Click (InteractionTab).
			'interaction.type'          => array(
				'key'  => 'weeline_interaction',
				'type' => 'enum',
			),
			'interaction.by'            => array(
				'key'  => 'weeline_interaction_on',
				'type' => 'enum',
			),
			'interaction.effect'        => array(
				'key'  => 'weeline_interaction_effect',
				'type' => 'enum',
				'free' => array_keys( Vocabulary::INTERACTIONS ),
			),
			'interaction.hidden'        => array(
				'key'  => 'weeline_interaction_hidden',
				'type' => 'bool',
			),
			'interaction.hidden_touch'  => array(
				'key'  => 'weeline_interaction_hidden_touch',
				'type' => 'bool',
			),
			'interaction.duration'      => array(
				'key'  => 'weeline_interaction_duration',
				'type' => 'number',
			),
			'interaction.ease'          => array(
				'key'  => 'weeline_interaction_ease',
				'type' => 'enum',
				'free' => array_merge( array( '' ), array_keys( Easing::MOTION ) ),
			),
			'interaction.selector'      => array(
				'key'  => 'weeline_interaction_selector',
				'type' => 'selector',
			),

			// Mouse: Mouse Follow, 3D Tilt, Magnetic.
			'mouse.follow.on'           => array(
				'key'  => 'weeline_mouse_track',
				'type' => 'bool',
			),
			'mouse.follow.direction'    => array(
				'key'  => 'weeline_mouse_track_dir',
				'type' => 'enum',
			),
			'mouse.follow.strength'     => array(
				'key'  => 'weeline_mouse_track_strength',
				'type' => 'number',
			),
			'mouse.follow.relative'     => array(
				'key'  => 'weeline_mouse_track_rel',
				'type' => 'enum',
			),
			'mouse.follow.smoothing'    => array(
				'key'  => 'weeline_mouse_track_smooth',
				'type' => 'number',
			),
			'mouse.tilt.on'             => array(
				'key'  => 'weeline_mouse_tilt',
				'type' => 'bool',
			),
			'mouse.tilt.max'            => array(
				'key'  => 'weeline_mouse_tilt_max',
				'type' => 'number',
			),
			'mouse.tilt.scale'          => array(
				'key'  => 'weeline_mouse_tilt_scale',
				'type' => 'number',
			),
			'mouse.tilt.speed'          => array(
				'key'  => 'weeline_mouse_tilt_speed',
				'type' => 'int',
			),
			'mouse.tilt.glare'          => array(
				'key'  => 'weeline_mouse_tilt_glare',
				'type' => 'bool',
			),
			'mouse.tilt.depth'          => array(
				'key'  => 'weeline_mouse_tilt_depth',
				'type' => 'selector',
			),
			'mouse.magnet.on'           => array(
				'key'  => 'weeline_mouse_magnet',
				'type' => 'bool',
			),
			'mouse.magnet.strength'     => array(
				'key'  => 'weeline_mouse_magnet_strength',
				'type' => 'number',
			),
			'mouse.magnet.reach'        => array(
				'key'  => 'weeline_mouse_magnet_reach',
				'type' => 'number',
			),

			// Scroll: Scroll Effects (one list, the master switch is its key; Relative to
			// is a field of its own), Sticky, Scroll Speed (ScrollTab).
			'scroll.effects'            => array(
				'key'  => 'weeline_scroll_fx',
				'type' => 'effects',
			),
			'scroll.relative'           => array(
				'key'  => 'weeline_sfx_relative',
				'type' => 'enum',
			),
			'scroll.smooth'             => array(
				'key'  => 'weeline_sfx_smooth',
				'type' => 'number',
			),
			'scroll.origin'             => array(
				'key'  => 'weeline_sfx_origin',
				'type' => 'enum',
			),
			'scroll.parallax.on'        => array(
				'key'  => 'weeline_parallax',
				'type' => 'bool',
			),
			'scroll.parallax.strength'  => array(
				'key'  => 'weeline_parallax_strength',
				'type' => 'number',
			),
			'scroll.parallax.dir'       => array(
				'key'  => 'weeline_parallax_dir',
				'type' => 'enum',
			),
			'scroll.sticky.on'          => array(
				'key'  => 'weeline_sticky',
				'type' => 'bool',
			),
			'scroll.sticky.offset'      => array(
				'key'  => 'weeline_sticky_offset',
				'type' => 'int',
				'max'  => 5000,
			),
			'scroll.sticky.offset_up'   => array(
				'key'  => 'weeline_sticky_offset_up',
				'type' => 'int',
				'max'  => 5000,
			),
			'scroll.sticky.ends'        => array(
				'key'  => 'weeline_sticky_boundary',
				'type' => 'enum',
			),
			'scroll.sticky.boundary'    => array(
				'key'  => 'weeline_sticky_boundary_selector',
				'type' => 'selector',
			),
			'scroll.sticky.release'     => array(
				'key'  => 'weeline_sticky_boundary_end',
				'type' => 'enum',
			),
			'scroll.sticky.placeholder' => array(
				'key'  => 'weeline_sticky_pin_spacing',
				'type' => 'bool',
			),
			'scroll.sticky.z_index'     => array(
				'key'  => 'weeline_sticky_zindex',
				'type' => 'int',
				'max'  => 99999,
			),
			'scroll.sticky.markers'     => array(
				'key'  => 'weeline_sticky_markers',
				'type' => 'bool',
			),
			'scroll.velocity.on'        => array(
				'key'  => 'weeline_velocity_skew',
				'type' => 'bool',
			),
			'scroll.velocity.max'       => array(
				'key'  => 'weeline_velocity_skew_max',
				'type' => 'number',
			),
			'scroll.velocity.axis'      => array(
				'key'  => 'weeline_velocity_axis',
				'type' => 'enum',
			),
			'scroll.velocity.stretch'   => array(
				'key'  => 'weeline_velocity_stretch',
				'type' => 'number',
			),
			'scroll.velocity.sens'      => array(
				'key'  => 'weeline_velocity_sens',
				'type' => 'number',
			),
			'scroll.velocity.settle'    => array(
				'key'  => 'weeline_velocity_settle',
				'type' => 'number',
			),
			'scroll.velocity.ease'      => array(
				'key'  => 'weeline_velocity_ease',
				'type' => 'enum',
			),
			'scroll.velocity.dir'       => array(
				'key'  => 'weeline_velocity_dir',
				'type' => 'enum',
			),

			// SVG Draw (Elementor\Draw): one object, `draw`; `on` is its master switch.
			'draw.on'                   => array(
				'key'  => 'weeline_draw',
				'type' => 'bool',
			),
			'draw.start'                => array(
				'key'  => 'weeline_draw_start',
				'type' => 'enum',
			),
			'draw.dir'                  => array(
				'key'  => 'weeline_draw_dir',
				'type' => 'enum',
			),
			'draw.duration'             => array(
				'key'  => 'weeline_draw_duration',
				'type' => 'number',
			),
			'draw.delay'                => array(
				'key'  => 'weeline_draw_delay',
				'type' => 'number',
			),
			'draw.ease'                 => array(
				'key'  => 'weeline_draw_ease',
				'type' => 'enum',
			),
			'draw.stagger'              => array(
				'key'  => 'weeline_draw_stagger',
				'type' => 'number',
			),
			'draw.fill'                 => array(
				'key'  => 'weeline_draw_fill',
				'type' => 'enum',
			),
			'draw.once'                 => array(
				'key'  => 'weeline_draw_once',
				'type' => 'bool',
			),
			'draw.repeat'               => array(
				'key'  => 'weeline_draw_repeat',
				'type' => 'enum',
			),
			'draw.hold'                 => array(
				'key'  => 'weeline_draw_hold',
				'type' => 'number',
			),
			'draw.rest'                 => array(
				'key'  => 'weeline_draw_rest',
				'type' => 'number',
			),
			'draw.drawn'                => array(
				'key'  => 'weeline_draw_drawn',
				'type' => 'bool',
			),
			'draw.target'               => array(
				'key'        => 'weeline_draw_target',
				'type'       => 'selector',
				'max_length' => Draw::TARGET_MAX,
			),

			// Below the tabs.
			'off'                       => array(
				'key'  => 'weeline_off',
				'type' => 'off',
			),
			'mobile_off'                => array(
				'key'  => 'weeline_mobile_off',
				'type' => 'bool',
			),
			'preview'                   => array(
				'key'  => 'weeline_editor_preview',
				'type' => 'bool',
			),
		);
	}

	/**
	 * The whole table: Weeline's fields, then the extensions', each
	 * resolved against its control.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function all(): array {
		if ( null !== self::$all ) {
			return self::$all;
		}

		$base = self::base();

		/**
		 * The Motion Spec's fields, Spec path => field.
		 *
		 * An extension adds the parts it owns here, so they travel with
		 * copy / paste, presets and spec.write() and are validated again at
		 * save. A path is dotted words (`entrance.tracks`, `cursor.text`),
		 * never `spec`, `element` or `children`. A field:
		 *
		 *   key      the setting (control key) it is — stored data, prefixed
		 *   type     one of Fields::TYPES, or a type of its own with `base`
		 *   base     for a type of its own: the Weeline type it builds on
		 *   clean    callable( mixed $value, array $field ): mixed — the last
		 *            word on a value (null refuses it); PHP only, never printed
		 *   pro      true: describe() lists it as needing Weeline Pro
		 *   default, min, max, options   only where the control has none
		 *
		 * Weeline's own fields cannot be removed or changed here; anything
		 * malformed is left out. A part nobody claims never survives
		 * validate().
		 *
		 * @param array<string, array<string, mixed>> $fields Path => field.
		 */
		$fields = array();

		foreach ( self::listed( apply_filters( 'weeline_spec_schema', $base ) ) as $path => $field ) {
			if ( ! is_string( $path ) || isset( $base[ $path ] ) || ! is_array( $field ) ) {
				continue;
			}
			$field = self::checked( $path, $field );
			if ( null !== $field ) {
				$fields[ $path ] = $field;
			}
		}

		$paths = array();
		foreach ( $base + $fields as $path => $field ) {
			$paths[ (string) $field['key'] ] = $path;
		}

		$controls = self::controls( $paths );
		$all      = array();

		foreach ( $base + $fields as $path => $field ) {
			$all[ $path ] = self::resolve( $path, $field, $controls[ (string) $field['key'] ] ?? null, $paths );
		}

		// Read before Elementor knew its elements: do not keep a table without its controls.
		if ( array() !== $controls ) {
			self::$all = $all;
		}

		return $all;
	}

	/**
	 * What the filter returned, when it is an array.
	 *
	 * @param mixed $filtered The filter's result.
	 * @return array<mixed>
	 */
	private static function listed( mixed $filtered ): array {
		return is_array( $filtered ) ? $filtered : array();
	}

	/**
	 * Forget the built table (an extension's filter added late, tests).
	 */
	public static function flush(): void {
		self::$all = null;
	}

	/**
	 * An extension's field, or null when it is malformed.
	 *
	 * @param string               $path  Spec path.
	 * @param array<string, mixed> $field What the extension gave.
	 * @return array<string, mixed>|null
	 */
	private static function checked( string $path, array $field ): ?array {
		if ( ! preg_match( '/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/', $path ) || in_array( strtok( $path, '.' ), self::RESERVED, true ) ) {
			return null;
		}

		$key  = $field['key'] ?? '';
		$type = $field['type'] ?? '';

		if ( ! is_string( $key ) || ! preg_match( '/^[a-z][a-z0-9_]{0,63}$/', $key ) || ! is_string( $type ) || '' === $type ) {
			return null;
		}

		if ( ! in_array( $type, self::TYPES, true ) ) {
			$base = $field['base'] ?? '';
			if ( ! is_string( $base ) || ! in_array( $base, self::TYPES, true ) || in_array( $base, array( 'position', 'effects' ), true ) ) {
				return null;
			}
		}

		if ( isset( $field['clean'] ) && ! is_callable( $field['clean'] ) ) {
			unset( $field['clean'] );
		}

		// A list has no control to read its choices from (a multiple SELECT's
		// options are not the Spec's), so the field must name them.
		if ( 'list' === ( in_array( $type, self::TYPES, true ) ? $type : $field['base'] ) ) {
			$options = $field['options'] ?? null;

			if ( ! is_array( $options ) || array() === $options ) {
				return null;
			}

			foreach ( $options as $option ) {
				if ( ! is_string( $option ) || '' === $option ) {
					return null;
				}
			}

			$field['options'] = array_values( array_unique( $options ) );
		}

		// How a json field's value is kept in its setting: JSON text, or with
		// `store => 'array'` the array itself. Anything else is text.
		if ( 'array' !== ( $field['store'] ?? null ) || 'json' !== ( in_array( $type, self::TYPES, true ) ? $type : $field['base'] ) ) {
			unset( $field['store'] );
		}

		$field['pro'] = ! empty( $field['pro'] );

		return $field;
	}

	/**
	 * A field with its control's rules filled in.
	 *
	 * @param string                    $path    Spec path.
	 * @param array<string, mixed>      $field   The field.
	 * @param array<string, mixed>|null $control The control Elementor registered for its key, if any.
	 * @param array<string, string>     $paths   Setting key => Spec path, for the field's `when`.
	 * @return array<string, mixed>
	 */
	private static function resolve( string $path, array $field, ?array $control, array $paths ): array {
		$field['path'] = $path;
		$field['base'] = in_array( $field['type'], self::TYPES, true ) ? $field['type'] : (string) $field['base'];
		$field['pro']  = ! empty( $field['pro'] );

		if ( null === $control ) {
			$field['control'] = false;
			$field['default'] = $field['default'] ?? self::empty_default( (string) $field['base'] );
			return $field;
		}

		$field['control'] = true;
		$field['label']   = self::plain( (string) ( $control['label'] ?? '' ) );

		if ( ! array_key_exists( 'default', $field ) ) {
			$field['default'] = $control['default'] ?? self::empty_default( (string) $field['base'] );
		}

		// Whatever a control calls its default, a list's is a list.
		if ( 'list' === $field['base'] && ! is_array( $field['default'] ) ) {
			$field['default'] = array();
		}

		foreach ( array( 'min', 'max', 'step' ) as $limit ) {
			if ( ! isset( $field[ $limit ] ) && isset( $control[ $limit ] ) && is_numeric( $control[ $limit ] ) ) {
				$field[ $limit ] = 0 + $control[ $limit ];
			}
		}

		if ( 'bool' === $field['base'] ) {
			$field['on'] = is_string( $control['return_value'] ?? null ) && '' !== $control['return_value'] ? $control['return_value'] : 'yes';
		}

		if ( 'slider' === $field['base'] ) {
			$range = $control['range']['px'] ?? array();
			foreach ( array( 'min', 'max' ) as $limit ) {
				if ( ! isset( $field[ $limit ] ) && isset( $range[ $limit ] ) && is_numeric( $range[ $limit ] ) ) {
					$field[ $limit ] = 0 + $range[ $limit ];
				}
			}
		}

		if ( 'enum' === $field['base'] && ! isset( $field['options'] ) ) {
			$field['options'] = self::options( $control );
		}

		$when = self::when( $control['condition'] ?? null, $paths );

		// Scroll Effects is a list: "when it is on" cannot be said in a Spec path.
		unset( $when['scroll.effects'], $when['scroll.effects!'] );

		if ( array() !== $when ) {
			$field['when'] = $when;
		}

		return $field;
	}

	/**
	 * A SELECT or CHOOSE control's choices, value => label, groups flattened
	 * (the effect library comes in groups).
	 *
	 * @param array<string, mixed> $control The control.
	 * @return array<string, string>
	 */
	private static function options( array $control ): array {
		$out = array();
		$add = static function ( mixed $options ) use ( &$out ): void {
			foreach ( is_array( $options ) ? $options : array() as $value => $label ) {
				if ( isset( $out[ (string) $value ] ) ) {
					continue;
				}
				$text = is_array( $label ) ? (string) ( $label['title'] ?? $label['label'] ?? $value ) : ( is_scalar( $label ) ? (string) $label : (string) $value );

				$out[ (string) $value ] = self::plain( $text );
			}
		};

		foreach ( is_array( $control['groups'] ?? null ) ? $control['groups'] : array() as $value => $group ) {
			if ( is_array( $group ) && isset( $group['options'] ) ) {
				$add( $group['options'] );
			} elseif ( is_scalar( $group ) ) {
				$add( array( $value => $group ) );
			}
		}

		$add( $control['options'] ?? array() );

		return $out;
	}

	/**
	 * A control's condition in Spec paths: { "entrance.type": [ "reveal", "split" ] },
	 * `path!` when negated. Keys with no field are left out.
	 *
	 * @param mixed                 $condition The control's `condition`.
	 * @param array<string, string> $paths     Setting key => Spec path.
	 * @return array<string, mixed>
	 */
	private static function when( mixed $condition, array $paths ): array {
		if ( ! is_array( $condition ) ) {
			return array();
		}

		$when = array();
		foreach ( $condition as $key => $value ) {
			$negate = str_ends_with( (string) $key, '!' );
			$name   = $negate ? substr( (string) $key, 0, -1 ) : (string) $key;

			if ( isset( $paths[ $name ] ) ) {
				$when[ $paths[ $name ] . ( $negate ? '!' : '' ) ] = $value;
			}
		}

		return $when;
	}

	/**
	 * A control's label as plain text.
	 *
	 * @param string $text Label (escaped for HTML).
	 */
	private static function plain( string $text ): string {
		return html_entity_decode( wp_strip_all_tags( $text ), ENT_QUOTES, 'UTF-8' );
	}

	/**
	 * The default of a field whose control is not there.
	 *
	 * @param string $base The field's base type.
	 */
	private static function empty_default( string $base ): mixed {
		return match ( $base ) {
			'slider' => array(
				'unit'  => 'px',
				'size'  => '',
				'sizes' => array(),
			),
			'list'   => array(),
			default  => '',
		};
	}

	/**
	 * The controls of the Weeline section as Elementor registered them:
	 * the Container's, then the ones every widget shares (an extension may
	 * add widget-only controls). Empty before Elementor knows its elements.
	 *
	 * @param array<string, string> $keys Setting key => Spec path: the controls wanted.
	 * @return array<string, array<string, mixed>>
	 */
	private static function controls( array $keys ): array {
		if ( ! class_exists( '\Elementor\Plugin' ) || ! did_action( 'elementor/init' ) ) {
			return array();
		}

		$plugin = \Elementor\Plugin::instance();
		$stacks = array(
			$plugin->elements_manager->get_element_types( 'container' ),
			$plugin->widgets_manager->get_widget_types( 'common' ),
		);

		$controls = array();

		foreach ( $stacks as $stack ) {
			if ( ! $stack instanceof \Elementor\Controls_Stack ) {
				continue;
			}

			foreach ( (array) $stack->get_controls() as $name => $control ) {
				if ( is_string( $name ) && isset( $keys[ $name ] ) && is_array( $control ) && ! isset( $controls[ $name ] ) ) {
					$controls[ $name ] = $control;
				}
			}
		}

		return $controls;
	}
}
