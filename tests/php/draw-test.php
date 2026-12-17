<?php
/**
 * SVG Draw tests (Elementor\Draw, Site\SiteMotion hold, Spec fields): run by
 * tests/php/run.sh inside the dev site's WordPress. Never shipped (/tests is
 * in .distignore).
 *
 *   - apply() writes data-weeline-draw in the documented format;
 *   - numbers are clamped, choices allow-listed, the selector sanitised;
 *   - the media gate is appended, a switched-off element writes nothing;
 *   - the hold rule hides only the stroke, under .weeline-motion-hold;
 *   - Draw does not change Conflicts::resolve();
 *   - the Spec fields round-trip and validate; with Pro off an unknown key is ignored.
 *
 * @package Weeline
 */

use Weeline\Elementor\Conflicts;
use Weeline\Elementor\Draw;
use Weeline\Elementor\Vocabulary;
use Weeline\Site\SiteMotion;
use Weeline\Spec;
use Weeline\Spec\Fields;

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
function weeline_draw_eq( $actual, $expected, string $what ): void {
	++$GLOBALS['weeline_ran'];

	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );

	if ( $a !== $e ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: expected $e, got $a\n";
	}
}

/**
 * The attributes Draw writes for some settings.
 *
 * @param array<string, mixed> $settings Display settings.
 * @param string               $media    Device gate.
 * @return array<string, string>
 */
function weeline_draw_apply( array $settings, string $media = '' ): array {
	return ( new Draw() )->apply( $settings, $media );
}

$on = array( 'weeline_draw' => 'yes' );

// Format: every key but target, always; defaults as the controls store them.
weeline_draw_eq(
	weeline_draw_apply( $on ),
	array( 'data-weeline-draw' => 'start: view; dir: in; dur: 1.5; delay: 0; ease: smooth; stagger: 0; fill: none; once: 1;' ),
	'a switched-on element with nothing else stored writes the defaults'
);

weeline_draw_eq(
	weeline_draw_apply(
		$on + array(
			'weeline_draw_start'    => 'load',
			'weeline_draw_dir'      => 'in-out',
			'weeline_draw_duration' => 2.25,
			'weeline_draw_delay'    => '0.3',
			'weeline_draw_ease'     => 'expo',
			'weeline_draw_stagger'  => 0.1,
			'weeline_draw_fill'     => 'fade',
			'weeline_draw_once'     => '',
			'weeline_draw_target'   => '.logo path',
		)
	),
	array( 'data-weeline-draw' => 'start: load; dir: in-out; dur: 2.25; delay: 0.3; ease: expo; stagger: 0.1; fill: fade; once: 0; target: .logo path;' ),
	'the documented example, every key'
);

weeline_draw_eq(
	weeline_draw_apply( $on, '(min-width: 768px)' ),
	array( 'data-weeline-draw' => "start: view; dir: in; dur: 1.5; delay: 0; ease: smooth; stagger: 0; fill: none; once: 1; media: '(min-width: 768px)';" ),
	'Turn off on mobile appends the media gate'
);

weeline_draw_eq( weeline_draw_apply( array( 'weeline_draw_dir' => 'out' ) ), array(), 'controls without the switch write nothing' );
weeline_draw_eq( weeline_draw_apply( array( 'weeline_draw' => '' ) ), array(), 'switch off writes nothing' );

// The attribute is a flat list the engine's parseModuleAttr() reads: every ';' ends a key.
$value = Draw::value( $on + array( 'weeline_draw_target' => "svg path[d^='M']; } body { x" ) );
weeline_draw_eq( substr_count( $value, ';' ), 9, 'a hostile selector adds no extra key' );
weeline_draw_eq( str_contains( $value, '{' ) || str_contains( $value, '}' ) || str_contains( $value, "'" ), false, 'and no brace or quote' );

// Clamping.
$clamped = Draw::values(
	$on + array(
		'weeline_draw_duration' => 99,
		'weeline_draw_delay'    => -4,
		'weeline_draw_stagger'  => 7,
	)
);
weeline_draw_eq( array( $clamped['duration'], $clamped['delay'], $clamped['stagger'] ), array( 10.0, 0.0, 2.0 ), 'duration, delay and stagger are clamped' );

$clamped = Draw::values( $on + array( 'weeline_draw_duration' => 0, 'weeline_draw_stagger' => -1 ) );
weeline_draw_eq( array( $clamped['duration'], $clamped['stagger'] ), array( 0.1, 0.0 ), 'a zero duration rises to the lowest, a negative stagger is off' );

$clamped = Draw::values( $on + array( 'weeline_draw_duration' => 'long', 'weeline_draw_delay' => '', 'weeline_draw_stagger' => array( 1 ) ) );
weeline_draw_eq( array( $clamped['duration'], $clamped['delay'], $clamped['stagger'] ), array( 1.5, 0.0, 0.0 ), 'what is not a number falls back to the default' );

weeline_draw_eq( Draw::value( $on + array( 'weeline_draw_stagger' => 0.125 ) ), 'start: view; dir: in; dur: 1.5; delay: 0; ease: smooth; stagger: 0.125; fill: none; once: 1;', 'stagger keeps its fraction' );
weeline_draw_eq( str_contains( Draw::value( $on + array( 'weeline_draw_duration' => NAN, 'weeline_draw_delay' => INF ) ), 'NAN' ), false, 'NAN and INF never reach the attribute' );

// Allow-lists.
$bad = Draw::values(
	$on + array(
		'weeline_draw_start' => 'scrub',
		'weeline_draw_dir'   => "in'; evil: 1",
		'weeline_draw_ease'  => 'spring-wobbly',
		'weeline_draw_fill'  => 'solid',
	)
);
weeline_draw_eq( array( $bad['start'], $bad['dir'], $bad['ease'], $bad['fill'] ), array( 'view', 'in', 'smooth', 'none' ), 'unknown choices fall back to the defaults (a Pro value is not taken)' );
weeline_draw_eq( Draw::values( $on + array( 'weeline_draw_start' => array( 'view' ) ) )['start'], 'view', 'a choice that is not a string falls back' );

foreach ( Draw::EASINGS as $ease ) {
	weeline_draw_eq( Draw::values( $on + array( 'weeline_draw_ease' => $ease ) )['ease'], $ease, "ease $ease is offered" );
	weeline_draw_eq( Vocabulary::ease( $ease ) !== '', true, "ease $ease is a word the Vocabulary knows" );
}

// Selector sanitising.
weeline_draw_eq( Draw::target( '<b>.logo</b> path' ), '.logo path', 'tags are stripped' );
weeline_draw_eq( Draw::target( "path[data-x=\"1\"]; circle's" ), 'path[data-x=1] circles', 'quotes and semicolons are stripped' );
weeline_draw_eq( Draw::target( '.a { color: red } .b' ), '.a color: red .b', 'braces are stripped' );
weeline_draw_eq( Draw::target( "  .a   \n  .b  " ), '.a .b', 'whitespace and control characters collapse' );
weeline_draw_eq( mb_strlen( Draw::target( str_repeat( 'a', 500 ) ) ), 120, 'capped at 120 characters' );
weeline_draw_eq( Draw::target( array( '.a' ) ), '', 'a non-string is empty' );
weeline_draw_eq( str_contains( Draw::value( $on ), 'target' ), false, 'an empty target is not written' );
weeline_draw_eq( str_contains( Draw::value( $on + array( 'weeline_draw_target' => ';;' ) ), 'target' ), false, 'a target that sanitises to nothing is not written' );

// Pro adds its key by appending to the value: still a well-formed list.
$appended = Draw::value( $on ) . ' scrub: 1;';
weeline_draw_eq( str_ends_with( $appended, 'once: 1; scrub: 1;' ), true, 'an extension can append a key (Pro: scrub)' );

// Hold: the stroke (and a fade fill) of elements that start by drawing in, under .weeline-motion-hold, not under reduced motion.
$hold = SiteMotion::hold_css();
$open = '[data-weeline-draw*="; dir: in"]:not([data-weeline-draw*="; media: \'"])';
$in   = '.weeline-motion-hold ' . $open;
weeline_draw_eq( str_contains( $hold, '@media (prefers-reduced-motion:no-preference){' . $in . ' path,' ), true, 'the hold has a stroke rule for the shapes, outside reduced motion' );
weeline_draw_eq( str_contains( $hold, '{stroke-dasharray:100000;stroke-dashoffset:100000}' ), true, 'it pushes the stroke off the path' );
weeline_draw_eq( str_contains( $hold, $in . '[data-weeline-draw*="; fill: fade"] path,' ) && str_contains( $hold, '{fill-opacity:0}}' ), true, 'fill: fade also holds the fill transparent' );
weeline_draw_eq( str_contains( $hold, 'dir: out' ), false, 'dir: out is never held (it starts fully drawn)' );

// Under reduced motion: only inside a Timeline set to Play as designed, which still draws it (Q-080).
$reduce_at = strpos( $hold, '@media (prefers-reduced-motion:reduce){.weeline-motion-hold [data-weeline-timeline*="reduced: \'play\'"] ' . $open . ' path,' );
weeline_draw_eq( false !== $reduce_at, true, 'reduced motion: a Draw inside a Play as designed Timeline is held' );
$reduce_block = false === $reduce_at ? '' : substr( $hold, (int) $reduce_at );
$reduce_block = substr( $reduce_block, 0, (int) strpos( $reduce_block, '}}' ) );
weeline_draw_eq( 1 === preg_match( '/(^|[{,])\.weeline-motion-hold \[data-weeline-draw/', $reduce_block ), false, 'reduced motion: no Draw held outside such a Timeline' );

// The selectors match what Draw really writes.
foreach ( array( 'in' => true, 'in-out' => true, 'out' => false ) as $dir => $held ) {
	$written = Draw::value( $on + array( 'weeline_draw_dir' => $dir, 'weeline_draw_fill' => 'fade' ) );
	weeline_draw_eq( str_contains( $written, '; dir: in' ), $held, "dir $dir: the stroke hold " . ( $held ? 'matches' : 'skips' ) . ' the written value' );
	weeline_draw_eq( str_contains( $written, '; fill: fade' ), true, "dir $dir: the fill selector matches the written value" );
}
weeline_draw_eq( str_contains( Draw::value( $on + array( 'weeline_draw_fill' => 'none' ) ), '; fill: fade' ), false, 'fill none does not match the fill selector' );

foreach ( Draw::SHAPES as $shape ) {
	weeline_draw_eq( str_contains( $hold, $in . ' ' . $shape ), true, "the hold covers $shape" );
}

weeline_draw_eq( str_contains( $hold, '[data-weeline-draw]{visibility' ), false, 'the shapes are not made invisible (fills stay)' );

// A device gate: held only where its query matches (Q-073), the query exactly as the gate writes it.
$mq    = \Weeline\Elementor\Module::mobile_query();
$gated = Draw::value( array( 'weeline_draw' => 'yes' ) );
$gated = \Weeline\Elementor\Dsl::with_media( $gated, $mq );
weeline_draw_eq( str_contains( $hold, '@media ' . $mq . '{.weeline-motion-hold [data-weeline-draw*="; dir: in"][data-weeline-draw*="; media: \'' . $mq . '\';"] path,' ), true, 'Turn off on mobile: held only under its own query' );
weeline_draw_eq( str_contains( $gated, "; media: '" . $mq . "';" ), true, 'the gated rule matches what the gate writes: ' . $gated );
add_filter( 'weeline_hold_media_queries', static fn( $q ) => array_merge( $q, array( '(max-width: 767px)', 'bad{}' ) ) );
$extra = SiteMotion::hold_css();
weeline_draw_eq( str_contains( $extra, '@media (max-width: 767px){' ), true, 'a query added by the filter (Pro\'s Apply On) gets its rule' );
weeline_draw_eq( str_contains( $extra, 'bad{}' ), false, 'a query unsafe in CSS is dropped' );
weeline_draw_eq( preg_match_all( '/\{/', $extra ) === preg_match_all( '/\}/', $extra ), true, 'still balanced' );
remove_all_filters( 'weeline_hold_media_queries' );
weeline_draw_eq( str_contains( $hold, '[data-weeline-motion]' ), true, 'the Entrance holds are still there' );
weeline_draw_eq( preg_match_all( '/\{/', $hold ) === preg_match_all( '/\}/', $hold ), true, 'the hold CSS is balanced' );

// Draw owns nothing Conflicts ranks.
foreach (
	array(
		array(),
		array( 'weeline_type' => 'reveal', 'weeline_effect' => 'fade-up', 'weeline_starts' => 'view' ),
		array( 'weeline_sticky' => 'yes', 'weeline_interaction' => 'hover', 'weeline_interaction_effect' => 'lift', 'weeline_loop_on' => 'yes', 'weeline_loop' => 'float' ),
		array( 'weeline_scroll_fx' => 'yes', 'weeline_sfx_y' => 'yes', 'weeline_sfx_fade' => 'yes', 'weeline_type' => 'reveal', 'weeline_effect' => 'blur-up', 'weeline_mouse_tilt' => 'yes' ),
	) as $i => $settings
) {
	$plain = ( new Conflicts() )->resolve( $settings, false );
	$draw  = ( new Conflicts() )->resolve( $settings + $on + array( 'weeline_draw_dir' => 'in-out', 'weeline_draw_fill' => 'fade', 'weeline_draw_target' => '.a path' ), false );

	weeline_draw_eq( $draw, $plain, "Conflicts::resolve() is the same with Draw on (case $i)" );
}

// Export for the JavaScript twins.
$export = Vocabulary::export()['draw'] ?? array();
weeline_draw_eq( $export, Draw::export(), 'Vocabulary::export() carries draw' );
weeline_draw_eq( array( $export['starts'], $export['dirs'], $export['fills'] ), array( array( 'view', 'load' ), array( 'in', 'out', 'in-out' ), array( 'none', 'fade' ) ), 'export: the enums' );
weeline_draw_eq( array( $export['duration']['default'], $export['stagger']['max'], $export['target']['max'] ), array( 1.5, 2.0, 120 ), 'export: the limits' );

// Controls as Elementor registered them: keys, defaults and the same limits.
$fields = Fields::all();
$keys   = array(
	'draw.on'       => 'weeline_draw',
	'draw.start'    => 'weeline_draw_start',
	'draw.dir'      => 'weeline_draw_dir',
	'draw.duration' => 'weeline_draw_duration',
	'draw.delay'    => 'weeline_draw_delay',
	'draw.ease'     => 'weeline_draw_ease',
	'draw.stagger'  => 'weeline_draw_stagger',
	'draw.fill'     => 'weeline_draw_fill',
	'draw.once'     => 'weeline_draw_once',
	'draw.repeat'   => 'weeline_draw_repeat',
	'draw.hold'     => 'weeline_draw_hold',
	'draw.rest'     => 'weeline_draw_rest',
	'draw.drawn'    => 'weeline_draw_drawn',
	'draw.target'   => 'weeline_draw_target',
);

foreach ( $keys as $path => $key ) {
	weeline_draw_eq( isset( $fields[ $path ] ) && $fields[ $path ]['key'] === $key && $fields[ $path ]['control'], true, "$path is the control $key" );
}

weeline_draw_eq( array( $fields['draw.duration']['default'], $fields['draw.duration']['min'], $fields['draw.duration']['max'] ), array( 1.5, 0.1, 10 ), 'the duration control carries the limits' );
weeline_draw_eq( array( $fields['draw.stagger']['min'], $fields['draw.stagger']['max'] ), array( 0, 2 ), 'the stagger control carries the limits' );
weeline_draw_eq( array_keys( $fields['draw.ease']['options'] ), Draw::EASINGS, 'the easing control offers the Draw easings' );
weeline_draw_eq( array( $fields['draw.once']['default'], $fields['draw.once']['on'] ), array( 'yes', 'yes' ), 'Play Once is on by default' );
weeline_draw_eq( $fields['draw.dir']['when'] ?? null, array( 'draw.on' => 'yes' ), 'the choices show only while the switch is on' );

// Spec round trip: the attribute and the Spec agree.
$stored = array(
	'weeline_draw'          => 'yes',
	'weeline_draw_start'    => 'load',
	'weeline_draw_dir'      => 'out',
	'weeline_draw_duration' => 2,
	'weeline_draw_delay'    => 0.5,
	'weeline_draw_ease'     => 'bounce',
	'weeline_draw_stagger'  => 0.2,
	'weeline_draw_fill'     => 'fade',
	'weeline_draw_once'     => '',
	'weeline_draw_target'   => '.logo path',
);
$spec = Spec::from_settings( $stored );
weeline_draw_eq(
	$spec['draw'] ?? null,
	array(
		'on'       => true,
		'start'    => 'load',
		'dir'      => 'out',
		'duration' => 2,
		'delay'    => 0.5,
		'ease'     => 'bounce',
		'stagger'  => 0.2,
		'fill'     => 'fade',
		'once'     => false,
		'target'   => '.logo path',
	),
	'settings read as the draw object'
);
weeline_draw_eq( Spec::validate( $spec )['issues'], array(), 'and it is valid as read' );

$back = Spec::to_settings( $spec );
unset( $back['__globals__'] );
weeline_draw_eq( array_intersect_key( $back, $stored ), $stored, 'Spec → settings gives the same settings' );
weeline_draw_eq( Draw::value( $back ), Draw::value( $stored ), 'and the same attribute' );

// Validation: clamps, allow-lists, selector, with the issue codes.
$result = Spec::validate( array( 'spec' => 1, 'draw' => array( 'on' => true, 'duration' => 99, 'delay' => -1, 'stagger' => 5 ) ) );
weeline_draw_eq( array( $result['spec']['draw']['duration'], $result['spec']['draw']['delay'], $result['spec']['draw']['stagger'] ), array( 10, 0, 2 ), 'validate() clamps the numbers' );
weeline_draw_eq( array_map( static fn( array $i ): string => $i['code'], $result['issues'] ), array( 'clamped', 'clamped', 'clamped' ), 'and reports them as clamped' );

$result = Spec::validate( array( 'spec' => 1, 'draw' => array( 'on' => true, 'start' => 'scrub', 'dir' => 'sideways', 'ease' => 'wobbly', 'fill' => 7 ) ) );
weeline_draw_eq( $result['spec']['draw'] ?? null, array( 'on' => true ), 'unknown choices are refused' );
weeline_draw_eq( array_values( array_unique( array_map( static fn( array $i ): string => $i['code'], $result['issues'] ) ) ), array( 'unknown', 'invalid' ), 'as unknown, or invalid when not text' );

$result = Spec::validate( array( 'spec' => 1, 'draw' => array( 'on' => true, 'target' => '<b>.a</b>; ' . str_repeat( 'x', 200 ) ) ) );
weeline_draw_eq( mb_strlen( $result['spec']['draw']['target'] ?? '' ), 120, 'validate() caps the target at 120' );
weeline_draw_eq( str_contains( $result['spec']['draw']['target'] ?? '', '<' ) || str_contains( $result['spec']['draw']['target'] ?? '', ';' ), false, 'and strips tags and semicolons' );
weeline_draw_eq( $result['issues'][0]['code'] ?? '', 'cleaned', 'reported as cleaned' );

// Pro off: a key only Pro would claim is ignored, never an error for the rest.
$result = Spec::validate( array( 'spec' => 1, 'draw' => array( 'on' => true, 'dir' => 'in', 'scrub' => true ) ) );
weeline_draw_eq( $result['spec']['draw'] ?? null, array( 'on' => true, 'dir' => 'in' ), 'an unclaimed draw.scrub is left out' );
weeline_draw_eq( $result['ok'], true, 'and the rest is kept' );

$guard = Spec::clean_settings( array_merge( $stored, array( 'weeline_draw_scrub' => '1', 'weeline_draw_duration' => '50', 'weeline_draw_target' => '<i>a</i>;b' ) ) );
weeline_draw_eq( array( $guard['weeline_draw_scrub'] ?? null, $guard['weeline_draw_duration'], $guard['weeline_draw_target'] ), array( '1', 10, 'ab' ), 'the save guard leaves an unknown key alone and cleans the known ones' );
weeline_draw_eq( Draw::value( $guard ), 'start: load; dir: out; dur: 10; delay: 0.5; ease: bounce; stagger: 0.2; fill: fade; once: 0; target: ab;', 'a stored Pro key does not reach the attribute' );

// describe() lists the fields with their limits.
// Repeat (D-111): written only while it is on, after once and before target.
$loop = $on + array( 'weeline_draw_repeat' => 'loop', 'weeline_draw_hold' => 2, 'weeline_draw_rest' => 0.25, 'weeline_draw_drawn' => 'yes', 'weeline_draw_target' => '.logo path' );
weeline_draw_eq( Draw::value( $loop ), 'start: view; dir: in; dur: 1.5; delay: 0; ease: smooth; stagger: 0; fill: none; once: 1; repeat: loop; hold: 2; rest: 0.25; drawn: 1; target: .logo path;', 'Repeat writes repeat, hold, rest and drawn' );
weeline_draw_eq( Draw::value( $on + array( 'weeline_draw_repeat' => 'off', 'weeline_draw_hold' => 9 ) ), Draw::value( $on ), 'Repeat off writes the attribute as before' );
weeline_draw_eq( Draw::value( $on + array( 'weeline_draw_repeat' => 'alternate' ) ), 'start: view; dir: in; dur: 1.5; delay: 0; ease: smooth; stagger: 0; fill: none; once: 1; repeat: alternate; hold: 1.5; rest: 0.5;', 'Alternate with the default Hold and Rest, not drawn' );
weeline_draw_eq( str_contains( Draw::value( $loop + array( 'weeline_draw_dir' => 'out' ) ), 'drawn' ), false, 'Starts Drawn only for Draw in' );
weeline_draw_eq( Draw::value( $on + array( 'weeline_draw_repeat' => 'sideways' ) ), Draw::value( $on ), 'an unknown Repeat is off' );
$wild = Draw::values( $on + array( 'weeline_draw_repeat' => 'loop', 'weeline_draw_hold' => 99, 'weeline_draw_rest' => -3 ) );
weeline_draw_eq( array( $wild['hold'] ?? null, $wild['rest'] ?? null ), array( 30.0, 0.0 ), 'Hold and Rest clamped to 0..30' );
$spec_loop = Spec::from_settings( $loop );
weeline_draw_eq( array( $spec_loop['draw']['repeat'] ?? null, $spec_loop['draw']['hold'] ?? null, $spec_loop['draw']['rest'] ?? null, $spec_loop['draw']['drawn'] ?? null ), array( 'loop', 2, 0.25, true ), 'the Spec reads Repeat' );
$loop_back = Spec::to_settings( $spec_loop );
weeline_draw_eq( Draw::value( $loop_back ), Draw::value( $loop ), 'and gives the same attribute back' );

$described = array();
foreach ( Spec::describe()['fields'] as $field ) {
	if ( str_starts_with( $field['path'], 'draw.' ) ) {
		$described[ $field['path'] ] = $field;
	}
}
weeline_draw_eq( array_keys( $described ), array_keys( $keys ), 'describe() lists every draw field' );
weeline_draw_eq( $described['draw.target']['max_length'] ?? null, 120, 'with the target limit' );
weeline_draw_eq( isset( $described['draw.dir']['pro'] ) || isset( $described['draw.dir']['options'][0]['pro'] ), false, 'and none of them needs Pro' );

echo "SVG Draw: {$GLOBALS['weeline_ran']} checks, {$GLOBALS['weeline_failed']} failed\n";

if ( $GLOBALS['weeline_failed'] > 0 ) {
	exit( 1 );
}
