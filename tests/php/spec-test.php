<?php
/**
 * Motion Spec tests (Weeline\Spec): run by tests/php/run.sh inside the dev
 * site's WordPress. Never shipped (/tests is in .distignore).
 *
 *   - every free setting survives settings → Spec → settings unchanged, each
 *     alone and all together, and a Timeline read from page data;
 *   - validate() refuses or cleans what it must (out-of-range numbers,
 *     unknown effects, unsafe selectors, script-ish strings, unclaimed parts,
 *     another version);
 *   - the save guard cleans only what is invalid, keeps unknown plain words.
 *
 * @package Weeline
 */

use Weeline\Spec;
use Weeline\Spec\Fields;
use Weeline\Spec\Mapper;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;

/**
 * Check one thing.
 *
 * @param bool   $ok   Whether it holds.
 * @param string $what What it is.
 */
function weeline_test_ok( bool $ok, string $what ): void {
	++$GLOBALS['weeline_ran'];
	if ( ! $ok ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WP-CLI test output, not HTML.
	}
}

/**
 * Check two values are the same (as JSON).
 *
 * @param mixed  $actual   Got.
 * @param mixed  $expected Wanted.
 * @param string $what     What it is.
 */
function weeline_test_eq( $actual, $expected, string $what ): void {
	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );
	weeline_test_ok( $a === $e, "$what: expected $e, got $a" );
}

/**
 * The codes validate() reported, by path.
 *
 * @param array<string, mixed> $result validate()'s result.
 * @return array<string, string>
 */
function weeline_test_codes( array $result ): array {
	$out = array();
	foreach ( $result['issues'] as $issue ) {
		$out[ $issue['path'] ] = $issue['code'];
	}
	return $out;
}

/**
 * A valid value for a field that is not its default (as the control stores it).
 *
 * @param array<string, mixed> $field The field.
 * @return array<int, mixed> Values to try.
 */
function weeline_test_values( array $field ): array {
	$default = $field['default'];
	switch ( $field['base'] ) {
		case 'enum':
			$out = array();
			foreach ( array_keys( (array) ( $field['options'] ?? array() ) ) as $value ) {
				if ( (string) $value !== (string) $default ) {
					$out[] = (string) $value;
				}
			}
			return $out;
		case 'number':
		case 'int':
			$min = isset( $field['min'] ) ? (float) $field['min'] : 0.0;
			$max = isset( $field['max'] ) ? (float) $field['max'] : $min + 10;
			$mid = 'int' === $field['base'] ? (int) floor( ( $min + $max ) / 2 ) : round( ( $min + $max ) / 2, 2 );
			$mid = Spec\Clean::num( (float) $mid );
			$out = array( $mid, Spec\Clean::num( $min ), Spec\Clean::num( $max ) );
			return array_values( array_filter( $out, static fn( $v ): bool => (string) $v !== (string) $default ) );
		case 'slider':
			return array(
				array(
					'unit'  => 'px',
					'size'  => 7,
					'sizes' => array(),
				),
			);
		case 'bool':
			return array( 'yes' === $default ? '' : (string) ( $field['on'] ?? 'yes' ) );
		case 'selector':
			return array( '.card > img', '#hero .title:hover', '[data-x=1] span' );
		case 'color':
			return array( '#ff0000', 'rgba(0, 0, 0, 0.5)', 'var(--e-global-color-accent)' );
		case 'position':
			return array( '1.25', '0', '2', '<', '+=0.2', '1.2345', ' 0.5' );
		case 'markers':
			return array( '[{"t":0.5,"name":"Start"},{"t":1.2,"name":"Click é / \"go\""}]' );
		case 'off':
			return array( 'loop:yes', 'sticky:yes,appear:reveal' );
		case 'effects':
			// Several settings at once: the values are patches (see weeline_test_set()).
			return array(
				array(
					'weeline_scroll_fx'      => 'yes',
					'weeline_sfx_y'          => 'yes',
					'weeline_sfx_y_dir'      => 'down',
					'weeline_sfx_y_speed'    => 6,
					'weeline_sfx_y_start_at' => 90,
					'weeline_sfx_y_end_at'   => 10,
					'weeline_sfx_y_ease'     => 'smooth',
					'weeline_sfx_fade'       => 'yes',
					'weeline_sfx_fade_dir'   => 'in-out',
					'weeline_sfx_fade_speed' => 2.5,
					'weeline_sfx_scale'      => 'yes',
				),
				array(
					'weeline_scroll_fx' => 'yes',
					'weeline_sfx_rot'   => 'yes',
				),
			);
		default:
			return array();
	}
}

/**
 * Set a field's test value in some settings: a plain value at the field's key,
 * a patch (several settings: Scroll Effects) merged.
 *
 * @param array<string, mixed> $settings Settings.
 * @param array<string, mixed> $field    The field.
 * @param mixed                $value    A value from weeline_test_values().
 * @return array<string, mixed>
 */
function weeline_test_set( array $settings, array $field, $value ): array {
	if ( 'effects' === $field['base'] ) {
		return array_merge( $settings, $value );
	}

	$settings[ $field['key'] ] = $value;

	return $settings;
}

$weeline_fields = Fields::all();

// ── Round trip, field by field ──────────────────────────────────────────────

$weeline_defaults = array();
foreach ( $weeline_fields as $weeline_field ) {
	if ( 'effects' === $weeline_field['base'] ) {
		// Scroll Effects are stored in many settings; the table names the first.
		$weeline_defaults = array_merge( $weeline_defaults, Mapper::write_effects( array() ) );
		continue;
	}
	$weeline_defaults[ $weeline_field['key'] ] = $weeline_field['default'];
}

$weeline_paths = array();
foreach ( $weeline_fields as $weeline_path => $weeline_field ) {
	$weeline_paths[] = $weeline_path;
	$weeline_values  = weeline_test_values( $weeline_field );
	weeline_test_ok( array() !== $weeline_values, "$weeline_path has values to test" );

	foreach ( $weeline_values as $weeline_value ) {
		$weeline_settings = weeline_test_set( $weeline_defaults, $weeline_field, $weeline_value );

		$weeline_spec = Spec::from_settings( $weeline_settings );
		weeline_test_ok( count( $weeline_spec ) > 1, "$weeline_path = " . wp_json_encode( $weeline_value ) . ' shows in the Spec' );

		$weeline_valid = Spec::validate( $weeline_spec );
		weeline_test_eq( $weeline_valid['issues'], array(), "$weeline_path = " . wp_json_encode( $weeline_value ) . ': the Spec read from settings is valid' );

		$weeline_back = Spec::to_settings( $weeline_spec );
		unset( $weeline_back['__globals__'] );
		weeline_test_eq( $weeline_back, $weeline_settings, "$weeline_path = " . wp_json_encode( $weeline_value ) . ': settings → Spec → settings' );
	}
}

// Every free setting at once, plus a global colour.
$weeline_all = $weeline_defaults;
foreach ( $weeline_fields as $weeline_field ) {
	$weeline_all = weeline_test_set( $weeline_all, $weeline_field, weeline_test_values( $weeline_field )[0] ?? $weeline_field['default'] );
}
$weeline_all['weeline_loop_shine'] = '';
$weeline_all['__globals__']        = array( 'weeline_loop_shine' => 'globals/colors?id=accent' );
$weeline_spec                      = Spec::from_settings( $weeline_all, 'abc123' );
weeline_test_eq( $weeline_spec['loop']['shine'] ?? null, array( 'global' => 'globals/colors?id=accent' ), 'a global colour reads as { global }' );
weeline_test_eq( Spec::validate( $weeline_spec )['issues'], array(), 'every setting at once: valid' );
weeline_test_eq( Spec::to_settings( $weeline_spec ), $weeline_all, 'every setting at once: settings → Spec → settings, the global colour included' );

// Nothing set: an empty Spec, and back to every default.
weeline_test_eq( Spec::from_settings( $weeline_defaults ), array( 'spec' => 1 ), 'defaults read as an empty Spec' );
$weeline_back = Spec::to_settings( array( 'spec' => 1 ) );
unset( $weeline_back['__globals__'] );
weeline_test_eq( $weeline_back, $weeline_defaults, 'the empty Spec writes every default' );

// Sequence Position: `at` is what the engine plays; text that is not its plain form rides along.
$weeline_cases = array(
	'1.25'   => array( 1.25, null ),
	'<'      => array( 0, '<' ),
	'+=0.2'  => array( 0, '+=0.2' ),
	'1.2345' => array( 1.2345, '1.2345' ),
	' 0.5'   => array( 0.5, ' 0.5' ),
	'abc'    => array( 0, 'abc' ),
);
foreach ( $weeline_cases as $weeline_text => $weeline_want ) {
	$weeline_spec = Spec::from_settings( array( 'weeline_position' => (string) $weeline_text ) );
	weeline_test_eq( $weeline_spec['entrance']['at'] ?? 'none', $weeline_want[0], "position '$weeline_text': at" );
	weeline_test_eq( $weeline_spec['entrance']['position'] ?? null, $weeline_want[1], "position '$weeline_text': its text" );
}
weeline_test_eq( Spec::to_settings( array( 'entrance' => array( 'at' => 1.5 ) ) )['weeline_position'], '1.5', 'at 1.5 writes "1.5"' );
weeline_test_eq( Spec::to_settings( array( 'entrance' => array( 'at' => 0.33333 ) ) )['weeline_position'], '0.333', 'at is written to the millisecond' );
weeline_test_eq(
	Spec::to_settings(
		array(
			'entrance' => array(
				'at'       => 2,
				'position' => '<',
			),
		)
	)['weeline_position'],
	'2',
	'a changed at wins over stale text'
);
weeline_test_eq( Spec::to_settings( array( 'entrance' => array( 'at' => null ) ), array( 'mode' => 'merge' ) ), array( 'weeline_position' => '' ), 'at null: not placed (merge writes only that)' );
weeline_test_eq( Spec::to_settings( array( 'entrance' => array( 'duration' => 2 ) ), array( 'mode' => 'merge' ) ), array( 'weeline_duration' => 2 ), 'merge writes only what is named' );
weeline_test_eq(
	array_keys( Spec::to_settings( array( 'loop' => array( 'on' => true ) ), array( 'scope' => array( 'loop' ) ) ) ),
	array( 'weeline_loop_on', 'weeline_loop', 'weeline_loop_shine', 'weeline_loop_duration', 'weeline_loop_amount', 'weeline_loop_reverse', 'weeline_loop_gap', 'weeline_loop_count', 'weeline_loop_offset', 'weeline_loop_random', 'weeline_loop_organic', 'weeline_loop_origin_x', 'weeline_loop_origin_y', 'weeline_loop_play', 'weeline_loop_wave', 'weeline_loop_wave_delay', '__globals__' ),
	'scope: only that part'
);

// A Timeline read from page data: children in page order, a nested Timeline brings its own.
$weeline_page = array(
	'id'       => 'host1',
	'elType'   => 'container',
	'settings' => array(
		'weeline_type'             => 'timeline',
		'weeline_timeline_trigger' => 'visible',
	),
	'elements' => array(
		array(
			'id'       => 'c1',
			'settings' => array(
				'weeline_type'     => 'reveal',
				'weeline_effect'   => 'fade',
				'weeline_position' => '0',
			),
			'elements' => array(),
		),
		array(
			'id'       => 'wrap',
			'settings' => array( '_title' => 'no motion' ),
			'elements' => array(
				array(
					'id'       => 'c2',
					'settings' => array(
						'weeline_type'     => 'split',
						'weeline_position' => '0.4',
					),
					'elements' => array(),
				),
			),
		),
		array(
			'id'       => 'inner',
			'settings' => array( 'weeline_type' => 'timeline' ),
			'elements' => array(
				array(
					'id'       => 'c3',
					'settings' => array( 'weeline_type' => 'reveal' ),
					'elements' => array(),
				),
			),
		),
	),
);
weeline_test_eq(
	Spec::from_element( $weeline_page ),
	array(
		'spec'     => 1,
		'element'  => 'host1',
		'entrance' => array( 'type' => 'timeline' ),
		'timeline' => array( 'trigger' => 'visible' ),
		'children' => array(
			array(
				'element'  => 'c1',
				'entrance' => array(
					'type'   => 'reveal',
					'effect' => 'fade',
					'at'     => 0,
				),
			),
			array(
				'element'  => 'c2',
				'entrance' => array(
					'type' => 'split',
					'at'   => 0.4,
				),
			),
			array(
				'element'  => 'inner',
				'entrance' => array( 'type' => 'timeline' ),
				'children' => array(
					array(
						'element'  => 'c3',
						'entrance' => array( 'type' => 'reveal' ),
					),
				),
			),
		),
	),
	'from_element: a Timeline and its children'
);

// ── Validation ──────────────────────────────────────────────────────────────

$weeline_result = Spec::validate(
	array(
		'spec'        => 1,
		'element'     => 'abc"><script>',
		'entrance'    => array(
			'type'     => '<img src=x onerror=alert(1)>',
			'effect'   => 'fade-upp',
			'duration' => 99,
			'delay'    => -3,
			'ease'     => 'smooth',
			'selector' => '<script>alert(1)</script>.card "x"; } body { color: red',
			'at'       => 'soon',
			'tracks'   => array( 'x' => array() ),
		),
		'loop'        => array(
			'on'       => 'yes',
			'motion'   => 'spin',
			'shine'    => 'red; background: url(javascript:alert(1))',
			'strength' => 50,
			'count'    => 2.7,
		),
		'interaction' => array(
			'type'     => 'hover',
			'selector' => 'img',
		),
		'timeline'    => array(
			'markers' => array(
				array(
					't'    => 700,
					'name' => '<b>Bold</b> marker that is far longer than forty characters in all',
				),
				array( 'name' => 'no time' ),
			),
		),
		'off'         => array(
			'loop'      => 'yes',
			'Bad Kind!' => 'yes',
			'sticky'    => '<script>',
		),
		'cursor'      => array( 'text' => 'Pro part nobody claims' ),
		'children'    => array(
			array( 'entrance' => array( 'type' => 'reveal' ) ),
			array(
				'element'  => 'ok1',
				'entrance' => array(
					'type'     => 'reveal',
					'at'       => 1.5,
					'position' => '<',
				),
			),
		),
	)
);
$weeline_codes  = weeline_test_codes( $weeline_result );
weeline_test_ok( $weeline_result['ok'], 'a Spec with bad parts is still a Spec' );
weeline_test_eq(
	$weeline_codes,
	array(
		'element'                      => 'invalid',
		'entrance.type'                => 'unknown',
		'entrance.effect'              => 'unknown',
		'entrance.duration'            => 'clamped',
		'entrance.delay'               => 'clamped',
		'entrance.selector'            => 'cleaned',
		'entrance.tracks'              => 'unclaimed',
		'loop.on'                      => 'invalid',
		'loop.shine'                   => 'invalid',
		'loop.strength'                => 'clamped',
		'loop.count'                   => 'clamped',
		'timeline.markers'             => 'cleaned',
		'off'                          => 'cleaned',
		'cursor'                       => 'unclaimed',
		'entrance.at'                  => 'invalid',
		'children.0'                   => 'invalid',
		'children.1.entrance.position' => 'position',
	),
	'every bad part reported'
);
weeline_test_eq(
	$weeline_result['spec'],
	array(
		'spec'        => 1,
		'entrance'    => array(
			'duration' => 5,
			'delay'    => 0,
			'ease'     => 'smooth',
			'selector' => '.card x body color: red',
		),
		'loop'        => array(
			'motion'   => 'spin',
			'strength' => 10,
			'count'    => 2,
		),
		'interaction' => array(
			'type'     => 'hover',
			'selector' => 'img',
		),
		'timeline'    => array(
			'markers' => array(
				array(
					't'    => 600,
					'name' => 'Bold marker that is far longer than fort',
				),
			),
		),
		'off'         => array( 'loop' => 'yes' ),
		'children'    => array(
			array(
				'element'  => 'ok1',
				'entrance' => array(
					'type' => 'reveal',
					'at'   => 1.5,
				),
			),
		),
	),
	'what is kept, cleaned'
);

weeline_test_ok( ! Spec::validate( array( 'spec' => 2 ) )['ok'], 'another version is refused' );
weeline_test_ok( ! Spec::validate( array( 'entrance' => array() ) )['ok'], 'no version is refused' );
weeline_test_ok( ! Spec::validate( 'a string' )['ok'], 'not an object is refused' );
weeline_test_ok( ! Spec::validate( array( 1, 2 ) )['ok'], 'a list is refused' );
weeline_test_eq(
	Spec::validate(
		array(
			'spec' => 1,
			'loop' => array( 'shine' => array( 'global' => 'globals/colors?id=x"y' ) ),
		)
	)['spec'],
	array( 'spec' => 1 ),
	'a bad global colour is refused'
);
weeline_test_eq(
	Spec::validate(
		array(
			'spec'     => 1,
			'entrance' => array( 'duration' => '0.5' ),
		)
	)['spec']['entrance']['duration'],
	0.5,
	'numeric text reads as its number'
);
weeline_test_eq(
	Spec::validate(
		array(
			'spec'     => 1,
			'entrance' => array( 'duration' => 'NaN' ),
		)
	)['issues'][0]['code'] ?? '',
	'invalid',
	'NaN is not a number'
);
weeline_test_eq(
	Spec::validate(
		array(
			'spec'     => 1,
			'entrance' => array( 'duration' => null ),
		)
	)['spec'],
	array(
		'spec'     => 1,
		'entrance' => array( 'duration' => null ),
	),
	'null is kept: back to the default'
);

// Depth and count limits.
$weeline_deep = array( 'element' => 'd4' );
foreach ( array( 'd3', 'd2', 'd1' ) as $weeline_id ) {
	$weeline_deep = array(
		'element'  => $weeline_id,
		'children' => array( $weeline_deep ),
	);
}
$weeline_codes = weeline_test_codes(
	Spec::validate(
		array(
			'spec'     => 1,
			'children' => array( $weeline_deep ),
		)
	)
);
weeline_test_eq( $weeline_codes, array( 'children.0.children.0.children.0.children' => 'depth' ), 'nested too deeply' );
$weeline_many = array();
for ( $weeline_i = 0; $weeline_i < 205; $weeline_i++ ) {
	$weeline_many[] = array( 'element' => 'e' . $weeline_i );
}
$weeline_result = Spec::validate(
	array(
		'spec'     => 1,
		'children' => $weeline_many,
	)
);
weeline_test_eq( count( $weeline_result['spec']['children'] ), 200, 'at most 200 children' );

// ── Save guard ──────────────────────────────────────────────────────────────

$weeline_stored = array(
	'title'                       => 'Not ours <b>kept</b>',
	'weeline_type'                => 'reveal',
	'weeline_effect'              => 'pro-only-effect',
	'weeline_ease'                => '<img src=x onerror=alert(1)>',
	'weeline_duration'            => 99,
	'weeline_delay'               => '0.5',
	'weeline_selector'            => '<script>alert(1)</script>.a',
	'weeline_position'            => '<',
	'weeline_loop_amount'         => array(
		'unit'  => 'px',
		'size'  => 50,
		'sizes' => array(),
	),
	'weeline_loop_shine'          => 'url(javascript:alert(1))',
	'weeline_timeline_markers'    => 'not json',
	'weeline_mouse_tilt_glare'    => '',
	'weeline_unknown_pro_setting' => '<anything>',
	'__globals__'                 => array(
		'weeline_loop_shine' => 'javascript:alert(1)',
		'typography'         => 'globals/typography?id=x',
	),
);
$weeline_saved  = Spec::clean_settings( $weeline_stored );
weeline_test_eq(
	$weeline_saved,
	array(
		'title'                       => 'Not ours <b>kept</b>',
		'weeline_type'                => 'reveal',
		'weeline_effect'              => 'pro-only-effect',
		'weeline_duration'            => 5,
		'weeline_delay'               => '0.5',
		'weeline_selector'            => '.a',
		'weeline_position'            => '<',
		'weeline_loop_amount'         => array(
			'unit'  => 'px',
			'size'  => 10,
			'sizes' => array(),
		),
		'weeline_mouse_tilt_glare'    => '',
		'weeline_unknown_pro_setting' => '<anything>',
		'__globals__'                 => array(
			'weeline_loop_shine' => '',
			'typography'         => 'globals/typography?id=x',
		),
	),
	'save: invalid values cleaned or removed, valid ones and others\' kept as they were'
);

$weeline_valid_settings = $weeline_all;
weeline_test_eq( Spec::clean_settings( $weeline_valid_settings ), $weeline_valid_settings, 'save: valid settings untouched' );

// ── describe() ──────────────────────────────────────────────────────────────

$weeline_described = Spec::describe();
weeline_test_eq( array_column( $weeline_described['fields'], 'path' ), $weeline_paths, 'describe() lists every field' );
weeline_test_eq( array_keys( $weeline_described['effects'] ), array_keys( Weeline\Elementor\Vocabulary::PRESETS ), 'describe() lists every free effect' );
weeline_test_eq( array_keys( $weeline_described['easings'] ), array_keys( Weeline\Support\Easing::MOTION ), 'describe() lists every easing' );
weeline_test_eq( $weeline_described['pro'], array(), 'with no extension, nothing needs Pro' );

// An extension's part, through the filter.
add_filter(
	'weeline_spec_schema',
	static function ( array $fields ): array {
		$fields['entrance.keys'] = array(
			'key'   => 'weeline_test_keys',
			'type'  => 'test-keys',
			'base'  => 'json',
			'pro'   => true,
			'clean' => static fn( $v ) => is_array( $v ) ? array_slice( $v, 0, 2 ) : null,
		);
		$fields['entrance.type'] = array(
			'key'  => 'weeline_hijack',
			'type' => 'text',
		);
		$fields['children.x']    = array(
			'key'  => 'weeline_bad',
			'type' => 'text',
		);
		return $fields;
	}
);
Fields::flush();
$weeline_result = Spec::validate(
	array(
		'spec'     => 1,
		'entrance' => array( 'keys' => array( 1, 2, 3 ) ),
	)
);
weeline_test_eq( $weeline_result['spec']['entrance']['keys'] ?? null, array( 1, 2 ), "an extension's part is claimed and cleaned by its own cleaner" );
weeline_test_eq( Fields::all()['entrance.type']['key'], 'weeline_type', "an extension cannot change Weeline's fields" );
weeline_test_ok( ! isset( Fields::all()['children.x'] ), 'reserved paths are refused' );
weeline_test_eq( Spec::from_settings( array( 'weeline_test_keys' => '[1,2]' ) )['entrance']['keys'] ?? null, array( 1, 2 ), "an extension's part reads from its setting" );
weeline_test_eq( Spec::to_settings( array( 'entrance' => array( 'keys' => array( 3 ) ) ), array( 'mode' => 'merge' ) ), array( 'weeline_test_keys' => '[3]' ), 'and writes to it' );
weeline_test_ok( in_array( 'entrance.keys', Spec::describe()['pro'], true ), 'describe() marks it as Pro' );

// A json part kept as an array in its setting (`store => 'array'`, N-08 widened).
add_filter(
	'weeline_spec_schema',
	static function ( array $fields ): array {
		$fields['probe.clips']     = array(
			'key'   => 'weeline_test_clips',
			'type'  => 'test-clips',
			'base'  => 'json',
			'store' => 'array',
		);
		$fields['probe.clip_text'] = array(
			'key'   => 'weeline_test_clip_text',
			'type'  => 'json',
			'store' => 'yes',
		);
		$fields['probe.not_json']  = array(
			'key'   => 'weeline_test_not_json',
			'type'  => 'text',
			'store' => 'array',
		);
		return $fields;
	}
);
Fields::flush();
$weeline_clips = array(
	array(
		'at' => 0.5,
		'to' => 'x',
	),
	array( 'at' => 1 ),
);
weeline_test_eq( Spec::to_settings( array( 'probe' => array( 'clips' => $weeline_clips ) ), array( 'mode' => 'merge' ) ), array( 'weeline_test_clips' => $weeline_clips ), "store 'array': the setting is the array itself" );
weeline_test_eq( Spec::from_settings( array( 'weeline_test_clips' => $weeline_clips ) )['probe']['clips'] ?? null, $weeline_clips, 'and reads back from the array' );
weeline_test_eq( Spec::from_settings( array( 'weeline_test_clips' => '[{"at":1}]' ) )['probe']['clips'] ?? null, array( array( 'at' => 1 ) ), 'and from JSON text an older version stored' );
weeline_test_eq( Mapper::to_setting( Fields::all()['probe.clips'], null ), array(), 'no value is an empty array' );
weeline_test_eq( Spec::to_settings( array( 'probe' => array( 'clip_text' => array( 1 ) ) ), array( 'mode' => 'merge' ) ), array( 'weeline_test_clip_text' => '[1]' ), 'another store value keeps JSON text' );
weeline_test_ok( ! isset( Fields::all()['probe.clip_text']['store'] ) && ! isset( Fields::all()['probe.not_json']['store'] ), "store is kept only as 'array', on a json field" );
$weeline_described_clips = array_column( Spec::describe()['fields'], null, 'path' );
weeline_test_eq( $weeline_described_clips['probe.clips']['store'] ?? null, 'array', 'describe() prints it, for the editor' );

// ── Scroll Effects (Q-023c) ─────────────────────────────────────────────────

$weeline_fx_stored = array(
	'weeline_scroll_fx'      => 'yes',
	'weeline_sfx_y'          => 'yes',
	'weeline_sfx_y_dir'      => 'up',
	'weeline_sfx_y_speed'    => '4',
	'weeline_sfx_y_from'     => '0',
	'weeline_sfx_y_to'       => '100',
	'weeline_sfx_fade'       => 'yes',
	'weeline_sfx_fade_dir'   => 'in-out',
	'weeline_sfx_fade_speed' => '2.5',
	'weeline_sfx_fade_from'  => '20',
	'weeline_sfx_fade_to'    => '80',
	'weeline_sfx_blur'       => '',
	'weeline_sfx_relative'   => 'page',
);
$weeline_fx_spec   = array(
	'type'  => 'y',
	'dir'   => 'up',
	'speed' => 4,
	'range' => array( 0, 100 ),
);

weeline_test_eq(
	Spec::from_settings( $weeline_fx_stored )['scroll'] ?? null,
	array(
		'effects'  => array(
			$weeline_fx_spec,
			array(
				'type'  => 'fade',
				'dir'   => 'in-out',
				'speed' => 2.5,
				'range' => array( 20, 80 ),
			),
		),
		'relative' => 'page',
	),
	'Scroll Effects read as a list of { type, dir, speed, range } plus relative'
);

$weeline_back = Spec::to_settings( Spec::from_settings( $weeline_fx_stored ) );
weeline_test_eq( $weeline_back['weeline_scroll_fx'], 'yes', 'the master switch is written on' );
weeline_test_eq( array( $weeline_back['weeline_sfx_y'], $weeline_back['weeline_sfx_x'], $weeline_back['weeline_sfx_fade'], $weeline_back['weeline_sfx_fade_speed'], $weeline_back['weeline_sfx_fade_start_at'], $weeline_back['weeline_sfx_relative'] ), array( 'yes', '', 'yes', 2.5, 80, 'page' ), 'rows in the list are on, the others off' );
weeline_test_eq( Spec::from_settings( $weeline_back ), Spec::from_settings( $weeline_fx_stored ), 'settings → Spec → settings → Spec: the same Spec' );

// Master off: nothing plays, so nothing is in the Spec.
weeline_test_eq( Spec::from_settings( array( 'weeline_sfx_y' => 'yes' ) ), array( 'spec' => 1 ), 'a row on under a master that is off is not in the Spec' );

// Validation: allow-lists, clamps, duplicates, defaults.
$weeline_result = Spec::validate(
	array(
		'spec'   => 1,
		'scroll' => array(
			'effects'  => array(
				array(
					'type'  => 'scale',
					'dir'   => 'sideways',
					'speed' => 99,
					'range' => array( 80, 20 ),
				),
				array( 'type' => 'y' ),
				array(
					'type' => 'y',
					'dir'  => 'down',
				),
				array( 'type' => 'spin' ),
				'not an item',
			),
			'relative' => 'moon',
		),
	)
);
weeline_test_eq(
	$weeline_result['spec']['scroll']['effects'] ?? null,
	array(
		array(
			'type'  => 'y',
			'dir'   => 'up',
			'speed' => 4,
			'range' => array( 0, 100 ),
		),
		array(
			'type'  => 'scale',
			'dir'   => 'up',
			'speed' => 10,
			'range' => array( 80, 81 ),
		),
	),
	'effects: rows in their own order, duplicates and unknown types dropped, directions allow-listed, speed clamped, range from below to'
);
weeline_test_eq(
	weeline_test_codes( $weeline_result ),
	array(
		'scroll.effects'  => 'cleaned',
		'scroll.relative' => 'unknown',
	),
	'effects: reported as cleaned; an unknown Relative to is refused'
);

$weeline_result = Spec::validate(
	array(
		'spec'   => 1,
		'scroll' => array(
			'effects' => array(
				array(
					'type'  => 'x',
					'speed' => 12,
					'range' => array( -5, 140 ),
				),
			),
		),
	)
);
weeline_test_eq(
	$weeline_result['spec']['scroll']['effects'] ?? null,
	array(
		array(
			'type'  => 'x',
			'dir'   => 'left',
			'speed' => 10,
			'range' => array( 0, 100 ),
		),
	),
	'speed and range are clamped'
);
weeline_test_eq( weeline_test_codes( $weeline_result ), array( 'scroll.effects' => 'clamped' ), 'clamped is reported as clamped' );
weeline_test_eq(
	weeline_test_codes(
		Spec::validate(
			array(
				'spec'   => 1,
				'scroll' => array( 'effects' => 'y' ),
			)
		)
	),
	array( 'scroll.effects' => 'invalid' ),
	'effects that is not a list is refused'
);
weeline_test_eq(
	weeline_test_codes(
		Spec::validate(
			array(
				'spec'   => 1,
				'scroll' => array(
					'effects'  => array( $weeline_fx_spec ),
					'relative' => 'viewport',
				),
			)
		)
	),
	array(),
	'a clean list is valid as it is'
);

// Write: replace, merge, scope, null.
$weeline_two = array(
	'scroll' => array(
		'effects' => array(
			array(
				'type'  => 'rot',
				'dir'   => 'ccw',
				'speed' => 7,
				'range' => array( 10, 60 ),
			),
		),
	),
);
$weeline_out = Spec::to_settings( $weeline_two, array( 'mode' => 'merge' ) );
weeline_test_eq( array_keys( $weeline_out ), array_keys( Mapper::write_effects( array() ) ), 'merge with scroll.effects writes the effects settings only' );
weeline_test_eq( array( $weeline_out['weeline_scroll_fx'], $weeline_out['weeline_sfx_rot'], $weeline_out['weeline_sfx_rot_dir'], $weeline_out['weeline_sfx_rot_speed'], $weeline_out['weeline_sfx_rot_start_at'], $weeline_out['weeline_sfx_rot_end_at'] ), array( 'yes', 'yes', 'ccw', 7, 90, 40 ), 'a row is written on with its values' );
weeline_test_eq( Spec::to_settings( array( 'scroll' => array( 'effects' => null ) ), array( 'mode' => 'merge' ) )['weeline_scroll_fx'] ?? null, '', 'null switches them all off' );
// Switched on before any row is: kept (a V4 element keeps only its node).
$weeline_node = Spec::from_settings( array( 'weeline_scroll_fx' => 'yes' ) );
weeline_test_eq( $weeline_node['scroll']['effects'] ?? null, array(), 'on with no row yet: an empty list' );
weeline_test_eq( Spec::to_settings( $weeline_node )['weeline_scroll_fx'] ?? null, 'yes', 'and an empty list is written back on' );
weeline_test_ok( ! isset( Spec::from_settings( array( 'weeline_scroll_fx' => '' ) )['scroll'] ), 'off: nothing' );
weeline_test_eq( Spec::to_settings( array() )['weeline_scroll_fx'] ?? null, '', 'no list: off' );
weeline_test_eq( Spec::to_settings( array( 'entrance' => array( 'duration' => 2 ) ), array( 'mode' => 'merge' ) ), array( 'weeline_duration' => 2 ), 'merge without scroll.effects leaves them alone' );
weeline_test_ok( array_key_exists( 'weeline_sfx_y', Spec::to_settings( array( 'spec' => 1 ), array( 'scope' => array( 'scroll' ) ) ) ), 'scope scroll replaces the effects' );
weeline_test_ok( ! array_key_exists( 'weeline_sfx_y', Spec::to_settings( array( 'spec' => 1 ), array( 'scope' => array( 'entrance' ) ) ) ), 'scope entrance leaves them alone' );

// describe(): the rows, their directions and every stored setting.
$weeline_row = array_values( array_filter( Spec::describe()['fields'], static fn( array $f ): bool => 'scroll.effects' === $f['path'] ) )[0] ?? array();
weeline_test_eq( $weeline_row['rows'] ?? null, \Weeline\Elementor\ScrollEffects::ROWS, 'describe() lists the rows and their directions' );
weeline_test_eq( array_slice( $weeline_row['keys'] ?? array(), 0, 6 ), array( 'weeline_scroll_fx', 'weeline_sfx_y', 'weeline_sfx_y_dir', 'weeline_sfx_y_speed', 'weeline_sfx_y_ease', 'weeline_sfx_y_start_edge' ), 'and the settings they are stored in' );
weeline_test_ok( ! isset( $weeline_row['when'] ), 'effects has no when' );
weeline_test_ok( ! isset( Fields::all()['scroll.relative']['when'] ), 'Relative to has no condition a Spec path could say' );

// The save guard repairs only what is invalid.
$weeline_guard = Spec::clean_settings(
	array(
		'weeline_scroll_fx'      => 'yes',
		'weeline_sfx_y'          => 'yes',
		'weeline_sfx_y_dir'      => '<b>',
		'weeline_sfx_y_speed'    => '4',
		'weeline_sfx_y_from'     => '70',
		'weeline_sfx_y_to'       => '30',
		'weeline_sfx_x_speed'    => '99',
		'weeline_sfx_fade_speed' => 'fast',
		'weeline_sfx_fade_dir'   => 'out',
	)
);
weeline_test_eq(
	array( $weeline_guard['weeline_sfx_y_dir'], $weeline_guard['weeline_sfx_y_speed'], $weeline_guard['weeline_sfx_y_from'], $weeline_guard['weeline_sfx_y_to'], $weeline_guard['weeline_sfx_x_speed'], isset( $weeline_guard['weeline_sfx_fade_speed'] ), $weeline_guard['weeline_sfx_fade_dir'] ),
	array( 'up', '4', '70', 71, 10, false, 'out' ),
	'the save guard fixes a direction, a range and a speed that are invalid, and leaves a valid value as stored'
);

// ── SVG Draw (Q-071a) ───────────────────────────────────────────────────────

$weeline_draw_stored = array(
	'weeline_draw'          => 'yes',
	'weeline_draw_start'    => 'load',
	'weeline_draw_dir'      => 'in-out',
	'weeline_draw_duration' => '2.5',
	'weeline_draw_stagger'  => '0.1',
	'weeline_draw_fill'     => 'fade',
	'weeline_draw_once'     => '',
	'weeline_draw_target'   => '.logo path',
);
weeline_test_eq(
	Spec::from_settings( $weeline_draw_stored )['draw'] ?? null,
	array(
		'on'       => true,
		'start'    => 'load',
		'dir'      => 'in-out',
		'duration' => 2.5,
		'stagger'  => 0.1,
		'fill'     => 'fade',
		'once'     => false,
		'target'   => '.logo path',
	),
	'SVG Draw reads as a draw object (keys at their default are left out)'
);
$weeline_back = Spec::to_settings( Spec::from_settings( $weeline_draw_stored ) );
weeline_test_eq( Spec::from_settings( $weeline_back ), Spec::from_settings( $weeline_draw_stored ), 'draw: settings → Spec → settings → Spec: the same Spec' );

$weeline_result = Spec::validate(
	array(
		'spec' => 1,
		'draw' => array(
			'on'       => true,
			'duration' => 50,
			'delay'    => 99,
			'stagger'  => -1,
			'target'   => 'a;b',
		),
	)
);
weeline_test_eq(
	$weeline_result['spec']['draw'] ?? null,
	array(
		'on'       => true,
		'duration' => 10,
		'delay'    => 10,
		'stagger'  => 0,
		'target'   => 'ab',
	),
	'draw: numbers clamped, selector cleaned'
);
weeline_test_eq(
	weeline_test_codes( $weeline_result ),
	array(
		'draw.duration' => 'clamped',
		'draw.delay'    => 'clamped',
		'draw.stagger'  => 'clamped',
		'draw.target'   => 'cleaned',
	),
	'draw: clamped and cleaned are reported'
);
weeline_test_eq(
	weeline_test_codes(
		Spec::validate(
			array(
				'spec' => 1,
				'draw' => array(
					'dir'   => 'sideways',
					'start' => 'scrub',
					'on'    => 'yes',
				),
			)
		)
	),
	array(
		'draw.dir'   => 'unknown',
		'draw.start' => 'unknown',
		'draw.on'    => 'invalid',
	),
	'draw: unknown choices and a non-boolean switch are refused'
);
weeline_test_eq(
	weeline_test_codes(
		Spec::validate(
			array(
				'spec' => 1,
				'draw' => 'on',
			)
		)
	),
	array( 'draw' => 'unclaimed' ),
	'draw that is not an object is refused'
);
weeline_test_eq( Spec::to_settings( array( 'draw' => array( 'dir' => 'out' ) ), array( 'mode' => 'merge' ) ), array( 'weeline_draw_dir' => 'out' ), 'draw: merge writes only the keys given' );

$weeline_guard = Spec::clean_settings(
	array(
		'weeline_draw'          => 'yes',
		'weeline_draw_duration' => '40',
		'weeline_draw_dir'      => 'in',
		'weeline_draw_target'   => str_repeat( 'a', 300 ),
		'weeline_draw_scrub'    => '1',
	)
);
weeline_test_eq( array( $weeline_guard['weeline_draw_duration'], $weeline_guard['weeline_draw_dir'], strlen( $weeline_guard['weeline_draw_target'] ), $weeline_guard['weeline_draw_scrub'] ), array( 10, 'in', 120, '1' ), 'draw: the save guard clamps and caps, keeps a valid value and an unknown key as stored' );

// SVG Draw inside a Timeline (Q-077, D-54): a child with an Appear and a Draw,
// and one with only a Draw, are both the Timeline's children; the Draw keeps
// its own Delay (counted from the In's start, or the Timeline's, by the engine).
$weeline_draw_page = array(
	'id'       => 'dt',
	'settings' => array( 'weeline_type' => 'timeline' ),
	'elements' => array(
		array(
			'id'       => 'dt2',
			'settings' => array(
				'weeline_type'          => 'reveal',
				'weeline_effect'        => 'fade',
				'weeline_position'      => '0.5',
				'weeline_draw'          => 'yes',
				'weeline_draw_duration' => 1.5,
				'weeline_draw_delay'    => 0.25,
			),
			'elements' => array(),
		),
		array(
			'id'       => 'dt3',
			'settings' => array(
				'weeline_draw'       => 'yes',
				'weeline_draw_delay' => 1,
				'weeline_draw_ease'  => 'linear',
			),
			'elements' => array(),
		),
	),
);
weeline_test_eq(
	Spec::from_element( $weeline_draw_page )['children'] ?? null,
	array(
		array(
			'element'  => 'dt2',
			'entrance' => array(
				'type'   => 'reveal',
				'effect' => 'fade',
				'at'     => 0.5,
			),
			'draw'     => array(
				'on'    => true,
				'delay' => 0.25,
			),
		),
		array(
			'element' => 'dt3',
			'draw'    => array(
				'on'    => true,
				'delay' => 1,
				'ease'  => 'linear',
			),
		),
	),
	'from_element: a Timeline lists its Draw children, a Draw-only child included, each with its Draw Delay'
);
$weeline_back = Spec::to_settings( Spec::from_element( $weeline_draw_page )['children'][1] );
weeline_test_eq( array( $weeline_back['weeline_draw'] ?? null, $weeline_back['weeline_draw_delay'] ?? null, $weeline_back['weeline_draw_ease'] ?? null ), array( 'yes', 1, 'linear' ), 'a Draw-only child writes back its Draw and its Delay' );

// ── list: a multiple SELECT's array of strings (N-08) ──────────────────────

// Registration: a list names its allowed strings, or it is not registered.
$weeline_list_bad = array(
	'no options'      => array(),
	'empty options'   => array( 'options' => array() ),
	'text options'    => array( 'options' => 'desktop' ),
	'a number inside' => array( 'options' => array( 'desktop', 7 ) ),
	'an empty string' => array( 'options' => array( 'desktop', '' ) ),
);

add_filter(
	'weeline_spec_schema',
	static function ( array $fields ) use ( $weeline_list_bad ): array {
		foreach ( $weeline_list_bad as $name => $own ) {
			$fields[ 'bad.' . str_replace( ' ', '_', $name ) ] = array(
				'key'  => 'weeline_bad_' . str_replace( ' ', '_', $name ),
				'type' => 'list',
			) + $own;
		}
		$fields['bad.own_type'] = array(
			'key'  => 'weeline_bad_own_type',
			'type' => 'devices-type',
			'base' => 'list',
		);
		$fields['devices']      = array(
			'key'     => 'weeline_devices',
			'type'    => 'list',
			'options' => array( 'desktop', 'tablet', 'mobile', 'tablet' ),
			'pro'     => true,
		);
		return $fields;
	}
);
Fields::flush();

$weeline_fields = Fields::all();
weeline_test_eq( array_values( array_filter( array_keys( $weeline_fields ), static fn( string $path ): bool => str_starts_with( $path, 'bad.' ) ) ), array(), 'a list without a non-empty list of strings as options is not registered (also as a type of its own)' );
weeline_test_eq( $weeline_fields['devices']['options'] ?? null, array( 'desktop', 'tablet', 'mobile' ), 'a list keeps its options, each once' );
weeline_test_eq( $weeline_fields['devices']['default'] ?? null, array(), 'a list with no control defaults to the empty list' );

$weeline_devices = static fn( $value ): array => Spec::validate(
	array(
		'spec'    => 1,
		'devices' => $value,
	)
);

$weeline_result = $weeline_devices( array( 'mobile', 'nope', 'desktop', 'mobile', 7, array( 'x' ) ) );
weeline_test_eq( $weeline_result['spec']['devices'] ?? null, array( 'desktop', 'mobile' ), 'clean: only the allowed strings, each once, in the options order' );
weeline_test_eq( weeline_test_codes( $weeline_result ), array( 'devices' => 'cleaned' ), 'clean: reported as cleaned' );
weeline_test_eq( $weeline_devices( array( 'tablet', 'desktop' ) )['spec']['devices'] ?? null, array( 'desktop', 'tablet' ), 'clean: the same picks in another order are put in the options order' );

$weeline_result = $weeline_devices( array( 'desktop', 'tablet', 'mobile' ) );
weeline_test_eq( array( $weeline_result['spec']['devices'] ?? null, $weeline_result['issues'] ), array( array( 'desktop', 'tablet', 'mobile' ), array() ), 'clean: a clean list is untouched' );

$weeline_result = $weeline_devices( array() );
weeline_test_eq( array( $weeline_result['spec']['devices'] ?? 'missing', $weeline_result['issues'] ), array( array(), array() ), 'clean: an empty list is a value' );

foreach ( array(
	'a string'  => 'desktop',
	'a number'  => 3,
	'an object' => array( 'a' => 'desktop' ),
	'true'      => true,
) as $weeline_what => $weeline_garbage ) {
	$weeline_result = $weeline_devices( $weeline_garbage );
	weeline_test_eq( array( isset( $weeline_result['spec']['devices'] ), weeline_test_codes( $weeline_result ) ), array( false, array( 'devices' => 'invalid' ) ), "clean: $weeline_what is refused" );
}

weeline_test_ok(
	array_key_exists(
		'devices',
		Spec::validate(
			array(
				'spec'    => 1,
				'devices' => null,
			)
		)['spec']
	) && null === Spec::validate(
		array(
			'spec'    => 1,
			'devices' => null,
		)
	)['spec']['devices'],
	'null is kept as null (back to the default), as for every field'
);

// Settings ⇄ Spec: the setting is the array, and so is the Spec value.
weeline_test_eq( Spec::from_settings( array( 'weeline_devices' => array( 'mobile', 'desktop' ) ) )['devices'] ?? null, array( 'desktop', 'mobile' ), 'from_settings: the stored array, cleaned into the options order' );
weeline_test_ok( ! isset( Spec::from_settings( array( 'weeline_devices' => array() ) )['devices'] ), 'from_settings: none picked is the default, so not in the Spec' );
weeline_test_ok( ! isset( Spec::from_settings( array( 'weeline_devices' => '' ) )['devices'] ), 'from_settings: an empty text (a control never set) is the default too' );
weeline_test_ok( ! isset( Spec::from_settings( array( 'weeline_devices' => 'desktop' ) )['devices'] ), 'from_settings: text that is not an array cannot be read, so nothing is invented' );
weeline_test_eq( Spec::to_settings( array( 'devices' => array( 'tablet' ) ) )['weeline_devices'] ?? null, array( 'tablet' ), 'to_settings: the setting is the array' );
weeline_test_eq( Spec::to_settings( array() )['weeline_devices'] ?? null, array(), 'to_settings: a Spec that leaves it out resets it to the empty list' );
weeline_test_eq( Spec::to_settings( array( 'devices' => null ), array( 'mode' => 'merge' ) )['weeline_devices'] ?? 'missing', array(), 'to_settings: null in merge mode is back to the default' );
weeline_test_ok( ! array_key_exists( 'weeline_devices', Spec::to_settings( array( 'entrance' => array( 'type' => 'reveal' ) ), array( 'mode' => 'merge' ) ) ), 'to_settings: merge leaves it alone when the Spec does not name it' );
weeline_test_eq( Spec::to_settings( array( 'devices' => array() ), array( 'mode' => 'merge' ) )['weeline_devices'] ?? 'missing', array(), 'to_settings: an empty list is written as the empty list' );

$weeline_stored = array( 'weeline_devices' => array( 'tablet', 'mobile' ) );
weeline_test_eq( Spec::to_settings( Spec::from_settings( $weeline_stored ) )['weeline_devices'] ?? null, array( 'tablet', 'mobile' ), 'round trip: settings → Spec → settings keeps the array' );

// The save guard: what is invalid goes, a valid value stays as it was.
weeline_test_eq( Spec::clean_settings( array( 'weeline_devices' => array( 'mobile', 'x', 'desktop' ) ) ), array( 'weeline_devices' => array( 'desktop', 'mobile' ) ), 'save: a list is cleaned to the allowed strings in order' );
weeline_test_eq( Spec::clean_settings( array( 'weeline_devices' => array( 'desktop', 'mobile' ) ) ), array( 'weeline_devices' => array( 'desktop', 'mobile' ) ), 'save: a valid list is untouched' );
weeline_test_eq( Spec::clean_settings( array( 'weeline_devices' => array() ) ), array( 'weeline_devices' => array() ), 'save: an empty list is untouched' );
weeline_test_eq( Spec::clean_settings( array( 'weeline_devices' => '' ) ), array( 'weeline_devices' => '' ), 'save: an empty text is untouched' );
weeline_test_eq( Spec::clean_settings( array( 'weeline_devices' => 'desktop' ) ), array(), 'save: text that is not a list is removed (the default applies)' );

// describe() presents the options as it does an enum's.
$weeline_row = null;
foreach ( Spec::describe()['fields'] as $weeline_candidate ) {
	if ( 'devices' === $weeline_candidate['path'] ) {
		$weeline_row = $weeline_candidate;
	}
}
weeline_test_eq(
	$weeline_row['options'] ?? null,
	array(
		array(
			'value' => 'desktop',
			'label' => 'desktop',
		),
		array(
			'value' => 'tablet',
			'label' => 'tablet',
		),
		array(
			'value' => 'mobile',
			'label' => 'mobile',
		),
	),
	'describe(): a list prints its options as { value, label }, like an enum'
);
weeline_test_eq( array( $weeline_row['base'] ?? null, $weeline_row['default'] ?? 'missing', $weeline_row['pro'] ?? null ), array( 'list', array(), true ), 'describe(): base list, empty default, Pro' );
weeline_test_ok( in_array( 'devices', Spec::describe()['pro'], true ), 'describe(): the Pro list names it' );

$weeline_failed = $GLOBALS['weeline_failed'];
$weeline_ran    = $GLOBALS['weeline_ran'];
echo $weeline_failed ? "\n$weeline_failed of $weeline_ran failed\n" : "\nall $weeline_ran passed\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WP-CLI test output, not HTML.
if ( $weeline_failed ) {
	exit( 1 );
}
