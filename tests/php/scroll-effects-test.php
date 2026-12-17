<?php
/**
 * Scroll Effects tests (ScrollEffects, ScrollTab::apply, Conflicts): run by
 * tests/php/run.sh inside the dev site's WordPress. Never shipped (/tests is
 * in .distignore).
 *
 *   - apply() writes data-weeline-scroll in the documented format, in row order;
 *   - numbers are clamped, directions allow-listed, from < to enforced;
 *   - the conflict table: Scroll Effects against Entrance, Hover/Click, Loop,
 *     Velocity Skew, pin and Mouse.
 *
 * @package Weeline
 */

use Weeline\Elementor\Conflicts;
use Weeline\Elementor\ScrollEffects;
use Weeline\Elementor\ScrollTab;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;

/**
 * Check two values are the same (as JSON).
 *
 * @param mixed  $actual   Got.
 * @param mixed  $expected Wanted.
 * @param string $what     What it is.
 */
function weeline_sfx_eq( $actual, $expected, string $what ): void {
	++$GLOBALS['weeline_ran'];

	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );

	if ( $a !== $e ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: expected $e, got $a\n";
	}
}

/**
 * The attributes ScrollTab writes for some settings.
 *
 * @param array<string, mixed> $settings Display settings.
 * @param string               $media    Device gate.
 * @return array<string, string>
 */
function weeline_sfx_apply( array $settings, string $media = '' ): array {
	$resolved = ( new Conflicts() )->resolve( $settings, false );

	return ( new ScrollTab() )->apply( null, $settings, $resolved, $media, false );
}

$on = array( 'weeline_scroll_fx' => 'yes' );

// Format and order.
weeline_sfx_eq(
	weeline_sfx_apply(
		$on + array(
			'weeline_sfx_fade'       => 'yes',
			'weeline_sfx_fade_dir'   => 'in',
			'weeline_sfx_fade_from'  => 20,
			'weeline_sfx_fade_to'    => 80,
			'weeline_sfx_y'          => 'yes',
			'weeline_sfx_y_dir'      => 'up',
			'weeline_sfx_y_speed'    => 4,
			'weeline_sfx_y_from'     => 0,
			'weeline_sfx_y_to'       => 100,
			'weeline_sfx_relative'   => 'page',
			'weeline_sfx_fade_speed' => 4,
		)
	),
	array( 'data-weeline-scroll' => 'y: up 4 0 100; fade: in 4 20 80; relative: page;' ),
	'documented example, rows in fixed order, relative page'
);

weeline_sfx_eq(
	weeline_sfx_apply( $on + array( 'weeline_sfx_scale' => 'yes' ) ),
	array( 'data-weeline-scroll' => 'scale: up 4 0 100;' ),
	'a switched-on row with nothing else stored uses its defaults; viewport writes no relative key'
);

weeline_sfx_eq(
	weeline_sfx_apply( $on + array( 'weeline_sfx_x' => 'yes' ), '(max-width: 767px)' ),
	array( 'data-weeline-scroll' => "x: left 4 0 100; media: '(max-width: 767px)';" ),
	'Turn off on mobile appends the media gate'
);

weeline_sfx_eq( weeline_sfx_apply( array( 'weeline_sfx_y' => 'yes' ) ), array(), 'a row without the master switch writes nothing' );
weeline_sfx_eq( weeline_sfx_apply( $on ), array(), 'master on, no row on: nothing' );
weeline_sfx_eq( weeline_sfx_apply( $on + array( 'weeline_sfx_relative' => 'page' ) ), array(), 'relative alone writes nothing' );

// Every row's own directions and defaults.
$defaults = array(
	'y'     => 'up',
	'x'     => 'left',
	'fade'  => 'in',
	'blur'  => 'in',
	'rot'   => 'cw',
	'scale' => 'up',
	'skew'  => 'left',
);

foreach ( $defaults as $row => $dir ) {
	weeline_sfx_eq(
		weeline_sfx_apply( $on + array( 'weeline_sfx_' . $row => 'yes' ) ),
		array( 'data-weeline-scroll' => "$row: $dir 4 0 100;" ),
		"$row default"
	);

	weeline_sfx_eq(
		weeline_sfx_apply(
			$on + array(
				'weeline_sfx_' . $row          => 'yes',
				'weeline_sfx_' . $row . '_dir' => 'sideways; evil',
			)
		),
		array( 'data-weeline-scroll' => "$row: $dir 4 0 100;" ),
		"$row: an unknown direction falls back to the default"
	);
}

foreach ( ScrollEffects::ROWS as $row => $directions ) {
	foreach ( $directions as $direction ) {
		weeline_sfx_eq(
			weeline_sfx_apply(
				$on + array(
					'weeline_sfx_' . $row          => 'yes',
					'weeline_sfx_' . $row . '_dir' => $direction,
				)
			),
			array( 'data-weeline-scroll' => "$row: $direction 4 0 100;" ),
			"$row accepts $direction"
		);
	}
}

// A direction from another row is not allowed.
weeline_sfx_eq(
	weeline_sfx_apply(
		$on + array(
			'weeline_sfx_y'     => 'yes',
			'weeline_sfx_y_dir' => 'cw',
		)
	),
	array( 'data-weeline-scroll' => 'y: up 4 0 100;' ),
	"another row's direction is refused"
);

// Clamping.
$clamp = static function ( array $row ): string {
	$attrs = weeline_sfx_apply( array( 'weeline_scroll_fx' => 'yes' ) + array( 'weeline_sfx_y' => 'yes' ) + $row );

	return $attrs['data-weeline-scroll'] ?? '';
};

weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_speed' => 99 ) ), 'y: up 10 0 100;', 'speed above 10 is 10' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_speed' => -3 ) ), 'y: up 0 0 100;', 'speed below 0 is 0' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_speed' => '0' ) ), 'y: up 0 0 100;', 'speed 0 is kept, not defaulted' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_speed' => 'fast' ) ), 'y: up 4 0 100;', 'a non-number speed is the default' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_speed' => '2.5' ) ), 'y: up 2.5 0 100;', 'a decimal speed is kept' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_from' => -20 ) ), 'y: up 4 0 100;', 'range start below 0 is 0' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_to' => 250 ) ), 'y: up 4 0 100;', 'range end above 100 is 100' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_from' => '' ) ), 'y: up 4 0 100;', 'an empty range start is 0' );
weeline_sfx_eq(
	$clamp(
		array(
			'weeline_sfx_y_from' => 60,
			'weeline_sfx_y_to'   => 30,
		)
	),
	'y: up 4 60 61;',
	'from >= to: the end moves just past the start'
);
weeline_sfx_eq(
	$clamp(
		array(
			'weeline_sfx_y_from' => 50,
			'weeline_sfx_y_to'   => 50,
		)
	),
	'y: up 4 50 51;',
	'from == to is refused'
);
weeline_sfx_eq(
	$clamp(
		array(
			'weeline_sfx_y_from' => 100,
			'weeline_sfx_y_to'   => 100,
		)
	),
	'y: up 4 99 100;',
	'a start at 100 leaves one point of range'
);
weeline_sfx_eq( weeline_sfx_apply( $on + array( 'weeline_sfx_y' => 'yes', 'weeline_sfx_relative' => 'moon' ) ), array( 'data-weeline-scroll' => 'y: up 4 0 100;' ), 'unknown relative is viewport' );

// The range in words: "Starts when its [edge] reaches N%", "Ends when its [edge] reaches N%".
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_at' => 80, 'weeline_sfx_y_end_at' => 20 ) ), 'y: up 4 20 80;', 'reaches 80% / 20%: the range is 20..80 of the pass' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_at' => 100, 'weeline_sfx_y_end_at' => 0 ) ), 'y: up 4 0 100;', 'the defaults write no points' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_at' => 50, 'weeline_sfx_y_from' => 30 ) ), 'y: up 4 50 100;', 'a word range wins over the old from' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_edge' => 'center' ) ), 'y: up 4 0 100 50 100;', 'center: the start point is 50' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_edge' => 'bottom', 'weeline_sfx_y_end_edge' => 'top' ) ), 'y: up 4 0 100 100 0;', 'bottom then top' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_edge' => 'custom', 'weeline_sfx_y_start_point' => 30 ) ), 'y: up 4 0 100 30 100;', 'a custom point' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_edge' => 'custom', 'weeline_sfx_y_start_point' => 300 ) ), 'y: up 4 0 100 100 100;', 'a custom point above 100 is 100' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_start_edge' => 'middle; evil' ) ), 'y: up 4 0 100;', 'an unknown edge is the default' );

// Easing per row, smoothing and origin.
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_ease' => 'smooth' ) ), 'y: up 4 0 100; ease-y: smooth;', 'a named easing is written after the rows' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_ease' => 'cubic-bezier(0.2, 0, 0, 1)' ) ), 'y: up 4 0 100; ease-y: cubic-bezier(0.2, 0, 0, 1);', 'a curve is kept' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_ease' => 'cubic-bezier(1;evil)' ) ), 'y: up 4 0 100;', 'a curve with other characters is dropped' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_ease' => 'wobble' ) ), 'y: up 4 0 100;', 'an unknown easing is dropped' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_smooth' => 0 ) ), 'y: up 4 0 100; smooth: 0;', 'smoothing 0 is written' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_smooth' => 2 ) ), 'y: up 4 0 100;', 'the default smoothing is not written' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_smooth' => 40 ) ), 'y: up 4 0 100; smooth: 10;', 'smoothing above 10 is 10' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_origin' => 'top-left' ) ), 'y: up 4 0 100; origin: top-left;', 'an origin' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_origin' => 'moon' ) ), 'y: up 4 0 100;', 'an unknown origin is dropped' );

// Rows an extension adds (`weeline_scroll_effects_rows`).
$extra = static function (): array {
	return array(
		'gray'  => array(
			'label' => 'Grayscale',
			'dirs'  => array(
				'in'  => 'In',
				'out' => 'Out',
			),
			'prop'  => 'filter',
		),
		'y'     => array( 'dirs' => array( 'up' => 'Up' ) ),
		'Bad!'  => array( 'dirs' => array( 'in' => 'In' ) ),
		'empty' => array( 'dirs' => array() ),
	);
};
add_filter( 'weeline_scroll_effects_rows', $extra );
weeline_sfx_eq( array_keys( ScrollEffects::extra() ), array( 'gray' ), 'an extension row is kept; a free name, a bad name and no directions are refused' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_gray' => 'yes', 'weeline_sfx_gray_dir' => 'out' ) ), 'y: up 4 0 100; gray: out 4 0 100;', 'an extension row is written after the free rows' );
weeline_sfx_eq( \Weeline\Elementor\Vocabulary::scroll_fx()['gray'] ?? null, 'filter', 'its property is in the conflict table' );
remove_filter( 'weeline_scroll_effects_rows', $extra );

// Easing choices an extension adds (`weeline_scroll_effects_ease_options`): kept, not written by free.
$eases = static fn(): array => array(
	'custom' => 'Custom',
	'smooth' => 'Taken',
	'Bad!'   => 'Bad',
);
add_filter( 'weeline_scroll_effects_ease_options', $eases );
weeline_sfx_eq( ScrollEffects::extra_eases(), array( 'custom' => 'Custom' ), 'an extension easing is kept; a free name and a bad key are refused' );
weeline_sfx_eq( ScrollEffects::ease_ok( 'custom' ), true, 'the save guard keeps it' );
weeline_sfx_eq( $clamp( array( 'weeline_sfx_y_ease' => 'custom' ) ), 'y: up 4 0 100;', 'free does not write it' );
remove_filter( 'weeline_scroll_effects_ease_options', $eases );
weeline_sfx_eq( ScrollEffects::ease_ok( 'custom' ), false, 'without the extension it is not kept' );

// The conflict table: who holds which property.
$props = static function ( array $settings ): array {
	return ScrollEffects::props( $settings );
};

weeline_sfx_eq(
	$props(
		$on + array(
			'weeline_sfx_y'     => 'yes',
			'weeline_sfx_x'     => 'yes',
			'weeline_sfx_fade'  => 'yes',
			'weeline_sfx_blur'  => 'yes',
			'weeline_sfx_rot'   => 'yes',
			'weeline_sfx_scale' => 'yes',
		)
	),
	array( 'y', 'x', 'opacity', 'filter', 'rotation', 'scale' ),
	'rows drive y/x/rotation/scale (transform), opacity and filter'
);

$resolve = static function ( array $settings ): array {
	return ( new Conflicts() )->resolve( $settings, false );
};

$entrance = array(
	'weeline_type'   => 'reveal',
	'weeline_effect' => 'fade-up',
	'weeline_starts' => 'view',
);

// Scroll Effects against an Entrance (D-44): only the shared property is skipped.
$r = $resolve( $on + $entrance + array( 'weeline_sfx_fade' => 'yes' ) );
weeline_sfx_eq( $r['skip']['entrance'] ?? null, array( 'opacity' ), 'Transparency: the entrance skips its fade only, the rise plays' );
weeline_sfx_eq( $r['blocked']['opacity'] ?? null, 'scroll_fx', 'Transparency holds opacity' );

$r = $resolve( $on + $entrance + array( 'weeline_sfx_y' => 'yes' ) );
weeline_sfx_eq( $r['skip']['entrance'] ?? null, array( 'y' ), 'Vertical: the entrance skips its rise only, the fade plays' );

$r = $resolve( $on + $entrance + array( 'weeline_sfx_x' => 'yes' ) );
weeline_sfx_eq( isset( $r['skip']['entrance'] ), false, 'Horizontal: no shared property with Fade Up, nothing skipped' );

$r = $resolve( $on + $entrance + array( 'weeline_sfx_blur' => 'yes' ) );
weeline_sfx_eq( isset( $r['skip']['entrance'] ), false, 'Blur against Fade Up: nothing shared' );

$r = $resolve(
	$on + array(
		'weeline_type'   => 'reveal',
		'weeline_effect' => 'blur-up',
		'weeline_sfx_blur' => 'yes',
	)
);
weeline_sfx_eq( $r['skip']['entrance'] ?? null, array( 'filter' ), 'Blur: the entrance skips its blur only' );

$r = $resolve( array( 'weeline_sfx_fade' => 'yes' ) + $entrance );
weeline_sfx_eq( isset( $r['skip']['entrance'] ), false, 'rows with the master switch off own nothing' );

$r = $resolve(
	$on + $entrance + array(
		'weeline_sfx_fade'  => 'yes',
		'weeline_sfx_y'     => 'yes',
		'weeline_sfx_scale' => 'yes',
	)
);
weeline_sfx_eq( $r['skip']['entrance'] ?? null, array( 'opacity', 'y' ), 'rows combine: every shared property is skipped' );

// Hover / Click outranks Scroll Effects.
$hover = array(
	'weeline_interaction'        => 'hover',
	'weeline_interaction_effect' => 'lift',
);

$r = $resolve( $on + $hover + array( 'weeline_sfx_y' => 'yes', 'weeline_sfx_fade' => 'yes' ) );
weeline_sfx_eq( $r['skip']['scroll_fx'] ?? null, array( 'y' ), 'Hover lift keeps y; Vertical yields' );
weeline_sfx_eq(
	weeline_sfx_apply( $on + $hover + array( 'weeline_sfx_y' => 'yes', 'weeline_sfx_fade' => 'yes' ) ),
	array( 'data-weeline-scroll' => 'fade: in 4 0 100;' ),
	'the yielding row is not written, the others play'
);
weeline_sfx_eq(
	weeline_sfx_apply( $on + $hover + array( 'weeline_sfx_y' => 'yes' ) ),
	array(),
	'no row left, no attribute'
);

$r = $resolve( $on + $hover + array( 'weeline_sfx_x' => 'yes' ) );
weeline_sfx_eq( isset( $r['skip']['scroll_fx'] ), false, 'Hover lift (y) and Horizontal do not clash' );

// A Hover on a child selector does not touch the element: no clash.
$r = $resolve( $on + $hover + array( 'weeline_interaction_selector' => '.child', 'weeline_sfx_y' => 'yes' ) );
weeline_sfx_eq( isset( $r['skip']['scroll_fx'] ), false, 'Hover aimed at children does not clash' );

// Scroll Effects outrank Loop.
$loop = array(
	'weeline_loop_on' => 'yes',
	'weeline_loop'    => 'float',
);

$r = $resolve( $on + $loop + array( 'weeline_sfx_y' => 'yes' ) );
weeline_sfx_eq( $r['skip']['loop'] ?? null, array( 'y' ), 'Loop float loses y to Vertical' );
weeline_sfx_eq( isset( $r['skip']['scroll_fx'] ), false, 'Vertical keeps y against a loop' );

$r = $resolve( $on + array( 'weeline_loop_on' => 'yes', 'weeline_loop' => 'bob', 'weeline_sfx_rot' => 'yes' ) );
weeline_sfx_eq( $r['skip']['loop'] ?? null, array( 'rotation' ), 'Loop bob loses rotation to Rotate, keeps y' );

$r = $resolve( $on + array( 'weeline_loop_on' => 'yes', 'weeline_loop' => 'blink', 'weeline_sfx_fade' => 'yes' ) );
weeline_sfx_eq( $r['skip']['loop'] ?? null, array( 'opacity' ), 'Loop blink loses opacity to Transparency' );

// Velocity Skew is below Scroll Effects but shares no property: both run.
$r = $resolve( $on + array( 'weeline_velocity_skew' => 'yes', 'weeline_sfx_y' => 'yes', 'weeline_sfx_rot' => 'yes' ) );
weeline_sfx_eq( isset( $r['off']['velocity_skew'] ), false, 'Velocity Skew still runs beside Scroll Effects' );
weeline_sfx_eq( isset( $r['skip']['scroll_fx'] ), false, 'Scroll Effects lose nothing to Velocity Skew' );
weeline_sfx_eq(
	array_keys( weeline_sfx_apply( $on + array( 'weeline_velocity_skew' => 'yes', 'weeline_sfx_y' => 'yes' ) ) ),
	array( 'data-weeline-scroll', 'data-weeline-velocity-skew' ),
	'both attributes are written'
);

// A pin outranks Scroll Effects on the transform; opacity and filter stay.
$pin = array( 'weeline_sticky' => 'yes' );

$r = $resolve( $on + $pin + array( 'weeline_sfx_y' => 'yes', 'weeline_sfx_x' => 'yes', 'weeline_sfx_rot' => 'yes', 'weeline_sfx_scale' => 'yes', 'weeline_sfx_fade' => 'yes', 'weeline_sfx_blur' => 'yes' ) );
weeline_sfx_eq( $r['skip']['scroll_fx'] ?? null, array( 'y', 'x', 'rotation', 'scale' ), 'a pin takes the whole transform from Scroll Effects' );
weeline_sfx_eq(
	weeline_sfx_apply( $on + $pin + array( 'weeline_sfx_y' => 'yes', 'weeline_sfx_x' => 'yes', 'weeline_sfx_rot' => 'yes', 'weeline_sfx_scale' => 'yes', 'weeline_sfx_fade' => 'yes', 'weeline_sfx_blur' => 'yes' ) )['data-weeline-scroll'] ?? '',
	'fade: in 4 0 100; blur: in 4 0 100;',
	'under a pin only Transparency and Blur are written'
);

// A pin plus an Entrance: the Entrance loses the transform to the pin, and
// opacity to Transparency, so nothing it drives is left but what both leave.
$r = $resolve( $on + $pin + $entrance + array( 'weeline_sfx_fade' => 'yes' ) );
weeline_sfx_eq( $r['skip']['entrance'] ?? null, array( 'y', 'opacity' ), 'pin and Transparency each take their property from the entrance' );

// A property Scroll Effects lost to a higher layer is not theirs: the Entrance keeps it.
$r = $resolve( $on + $hover + $entrance + array( 'weeline_sfx_y' => 'yes' ) );
weeline_sfx_eq( isset( $r['skip']['entrance'] ), false, 'y lost to Hover lift is not held by Scroll Effects, so the entrance plays it' );

// Mouse outranks Scroll Effects.
$r = $resolve( $on + array( 'weeline_mouse_magnet' => 'yes', 'weeline_sfx_y' => 'yes', 'weeline_sfx_x' => 'yes', 'weeline_sfx_fade' => 'yes' ) );
weeline_sfx_eq( $r['skip']['scroll_fx'] ?? null, array( 'y', 'x' ), 'Magnetic keeps x/y; Vertical and Horizontal yield' );
weeline_sfx_eq(
	weeline_sfx_apply( $on + array( 'weeline_mouse_magnet' => 'yes', 'weeline_sfx_y' => 'yes', 'weeline_sfx_fade' => 'yes' ) ),
	array( 'data-weeline-scroll' => 'fade: in 4 0 100;' ),
	'Transparency still plays under Magnetic'
);

$r = $resolve( $on + array( 'weeline_mouse_tilt' => 'yes', 'weeline_sfx_scale' => 'yes', 'weeline_sfx_rot' => 'yes' ) );
weeline_sfx_eq( $r['skip']['scroll_fx'] ?? null, array( 'scale' ), '3D Tilt keeps scale; Rotate (in-plane) is free' );

// The editor's table carries the row -> property map.
weeline_sfx_eq(
	\Weeline\Elementor\Vocabulary::export()['scrollFx'] ?? null,
	array(
		'y'     => 'y',
		'x'     => 'x',
		'fade'  => 'opacity',
		'blur'  => 'filter',
		'rot'   => 'rotation',
		'scale' => 'scale',
		'skew'  => 'skew',
	),
	'Vocabulary::export() carries scrollFx'
);

// Canvas gate (D-45): in the editor canvas the Scroll Effects attribute follows the
// element's Live Preview switch; Sticky and Velocity Skew do not; the frontend is unchanged.
/**
 * The attributes Module writes on a stand-in element.
 *
 * @param array<string, mixed> $settings Display settings.
 * @return array<string, string>
 */
function weeline_sfx_render( array $settings ): array {
	$element = new class( $settings ) {
		/** @var array<string, string> */
		public array $written = array();

		/**
		 * @param array<string, mixed> $settings Display settings.
		 */
		public function __construct( private array $settings ) {}

		/** Settings. */
		public function get_settings_for_display(): array {
			return $this->settings;
		}

		/** Name. */
		public function get_name(): string {
			return 'heading';
		}

		/**
		 * Record a render attribute.
		 *
		 * @param string $key   Element key.
		 * @param string $name  Attribute.
		 * @param string $value Value.
		 */
		public function add_render_attribute( $key, $name, $value ): void {
			$this->written[ $name ] = $value;
		}
	};

	\Weeline\Elementor\Module::apply_attributes( $element );

	return $element->written;
}

// Transparency and Velocity Skew share no property, so both are written.
$page = $on + array(
	'weeline_sfx_fade'      => 'yes',
	'weeline_velocity_skew' => 'yes',
);

$had_preview = array_key_exists( 'elementor-preview', $_GET );

unset( $_GET['elementor-preview'] );
weeline_sfx_eq( array_keys( weeline_sfx_render( $page + array( 'weeline_editor_preview' => '' ) ) ), array( 'data-weeline-scroll', 'data-weeline-velocity-skew' ), 'frontend: Live Preview off changes nothing' );

$_GET['elementor-preview'] = '1';
weeline_sfx_eq( array_keys( weeline_sfx_render( $page + array( 'weeline_editor_preview' => 'yes' ) ) ), array( 'data-weeline-scroll', 'data-weeline-velocity-skew' ), 'canvas, Live Preview on: Scroll Effects written' );
weeline_sfx_eq( array_keys( weeline_sfx_render( $page + array( 'weeline_editor_preview' => '' ) ) ), array( 'data-weeline-velocity-skew' ), 'canvas, Live Preview off: no Scroll Effects, Velocity Skew stays' );
weeline_sfx_eq( array_keys( weeline_sfx_render( $page ) ), array( 'data-weeline-scroll', 'data-weeline-velocity-skew' ), 'canvas, Live Preview unset: on by default' );

weeline_sfx_eq( array_keys( weeline_sfx_render( array( 'weeline_sticky' => 'yes', 'weeline_editor_preview' => '' ) ) ), array( 'data-weeline-sticky' ), 'canvas, Live Preview off: Sticky stays' );

if ( ! $had_preview ) {
	unset( $_GET['elementor-preview'] );
}

// The JavaScript twin reads the allow-list of rows and directions from PHP.
weeline_sfx_eq( \Weeline\Elementor\Vocabulary::export()['scrollFxRows'] ?? null, ScrollEffects::ROWS, 'Vocabulary::export() carries scrollFxRows' );

echo "Scroll Effects: {$GLOBALS['weeline_ran']} checks, {$GLOBALS['weeline_failed']} failed\n";

if ( $GLOBALS['weeline_failed'] > 0 ) {
	exit( 1 );
}
