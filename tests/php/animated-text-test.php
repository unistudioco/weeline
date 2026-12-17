<?php
/**
 * Animated Text widget tests (Elementor\Widgets\AnimatedText and Registrar):
 * run by tests/php/run.sh inside the dev site's WordPress. Never shipped
 * (/tests is in .distignore).
 *
 * The widget is built and rendered in memory, as Elementor does for a saved
 * page; nothing is written to the database.
 *
 *   - the widget is registered under weeline-animated-text in the weeline-motion category;
 *   - none of the source widget's dark-mode colour controls exist (D-61);
 *   - each of the five effects renders its markup and its data-weeline-animated-text
 *     value, with the defaults and with edited values;
 *   - every text control is escaped; a typed <br> and a new line are one break;
 *   - html_tag is a whitelist; a link is escaped and never carries javascript:;
 *   - no name from the source plugin reaches the output;
 *   - the stylesheet is in <head> on a page whose data holds the widget and nowhere else, and is
 *     printed in place, once, for a widget that renders after <head> without it.
 *
 * @package Weeline
 */

use Weeline\Elementor\Module;
use Weeline\Elementor\Widgets\AnimatedText;
use Weeline\Support\Assets;
use Weeline\Elementor\Widgets\Registrar;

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
function weeline_at_eq( $actual, $expected, string $what ): void {
	++$GLOBALS['weeline_ran'];

	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );

	if ( $a !== $e ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: expected $e, got $a\n";
	}
}

/**
 * Check a string contains (or, with $want false, lacks) a fragment.
 *
 * @param string $html The output.
 * @param string $part The fragment.
 * @param string $what What it is.
 * @param bool   $want Whether it should be there.
 */
function weeline_at_has( string $html, string $part, string $what, bool $want = true ): void {
	++$GLOBALS['weeline_ran'];

	if ( str_contains( $html, $part ) !== $want ) {
		++$GLOBALS['weeline_failed'];
		$verb = $want ? 'missing' : 'unexpected';
		echo "  FAIL  $what: $verb `$part` in $html\n";
	}
}

/**
 * Render the widget for some stored settings, as Elementor does at render.
 *
 * @param array<string, mixed> $settings What the editor would have saved.
 * @return string The widget's output.
 */
function weeline_at_render( array $settings ): string {
	$widget = new AnimatedText(
		array(
			'id'         => 'abc1234',
			'elType'     => 'widget',
			'widgetType' => 'weeline-animated-text',
			'settings'   => $settings,
		),
		array()
	);

	$method = new ReflectionMethod( $widget, 'render' );

	ob_start();
	$method->invoke( $widget );

	return (string) ob_get_clean();
}

/**
 * The plain-text copy Elementor saves in post_content for a widget.
 *
 * @param array<string, mixed> $settings What the editor would have saved.
 * @return string What render_plain_content() prints.
 */
function weeline_at_plain( array $settings ): string {
	$widget = new AnimatedText(
		array(
			'id'         => 'abc1236',
			'elType'     => 'widget',
			'widgetType' => 'weeline-animated-text',
			'settings'   => $settings,
		),
		array()
	);

	ob_start();
	$widget->render_plain_content();

	return (string) ob_get_clean();
}

/**
 * The value of the data-weeline-animated-text attribute, decoded.
 *
 * @param string $html The widget's output.
 */
function weeline_at_config( string $html ): string {
	return 1 === preg_match( '/data-weeline-animated-text="([^"]*)"/', $html, $m ) ? html_entity_decode( $m[1], ENT_QUOTES ) : '(none)';
}

/**
 * Whether a name from the source plugin (two-letter prefix, or its product name) is in a string.
 *
 * @param string $html The output.
 */
function weeline_at_has_nk( string $html ): bool {
	return 1 === preg_match( '/\bnk[-_]|nova' . 'kit/i', $html );
}

$all_output = '';

// The widget itself.
$widget = new AnimatedText( array( 'id' => 'abc1234', 'elType' => 'widget', 'widgetType' => 'weeline-animated-text', 'settings' => array() ), array() );
weeline_at_eq( $widget->get_name(), 'weeline-animated-text', 'the widget name' );
weeline_at_eq( $widget->get_icon(), 'weeline-widget-icon-animated-text', 'the widget icon class' );
weeline_at_eq( $widget->get_title(), 'Animated Text', 'the title' );
weeline_at_eq( $widget->get_categories(), array( 'weeline-motion' ), 'the category' );
weeline_at_eq( Registrar::CATEGORY, 'weeline-motion', 'the category constant' );
weeline_at_eq( in_array( 'weeline', $widget->get_keywords(), true ), true, 'searchable as weeline' );

$controls = $widget->get_controls();
weeline_at_eq( array_keys( $controls['effect']['options'] ?? array() ), array( 'typewriter', 'rotate', 'split', 'highlight', 'gradient' ), 'the five effects, all free' );
weeline_at_eq( array_keys( $controls['smart_trigger']['options'] ?? array() ), array( 'viewport', 'load', 'hover' ), 'the three starts, all free' );

$dark = array_values( array_filter( array_keys( $controls ), static fn( $id ): bool => str_ends_with( (string) $id, '_dark' ) || str_contains( (string) $id, '_dark_' ) ) );
weeline_at_eq( $dark, array(), 'no *_dark controls (D-61)' );

foreach ( array( 'text_color', 'animated_color', 'animated_bg', 'selection_bg', 'cursor_color', 'shape_color', 'gradient_color_1', 'gradient_color_2', 'gradient_color_3' ) as $id ) {
	weeline_at_eq( isset( $controls[ $id ] ), true, "the colour control $id stays" );
}

// Registration: the hooks, and Elementor's own registries once it has run them.
weeline_at_eq( false !== has_action( 'elementor/widgets/register', array( Registrar::class, 'add_widgets' ) ), true, 'the widget hook is on elementor/widgets/register' );
weeline_at_eq( false !== has_action( 'elementor/elements/categories_registered', array( Registrar::class, 'add_category' ) ), true, 'the category hook is on elementor/elements/categories_registered' );

if ( class_exists( '\Elementor\Plugin' ) ) {
	$plugin     = \Elementor\Plugin::instance();
	$categories = $plugin->elements_manager->get_categories();
	weeline_at_eq( $categories['weeline-motion']['title'] ?? null, 'Weeline', 'the Weeline category is in the widget panel' );
	weeline_at_eq( $plugin->widgets_manager->get_widget_types( 'weeline-animated-text' ) instanceof AnimatedText, true, 'Elementor knows the widget' );
}

// Typewriter, defaults.
$html        = weeline_at_render( array() );
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: typewriter; trigger: viewport; delay: 0; loop: true; offset: 10; repeat: false; typeSpeed: 0.07; deleteSpeed: 0.04; hold: 1.8; gap: 0.4; clear: backspace;', 'typewriter: the default config' );
weeline_at_has( $html, '<div class="weeline-animated-text weeline-animated-text--typewriter" data-weeline-animated-text="', 'typewriter: the wrapper' );
weeline_at_has( $html, '<h2 class="weeline-animated-text__title">', 'typewriter: h2 by default' );
weeline_at_has( $html, '<span class="weeline-animated-text__sr">We build websites, mobile apps, brands that grow.</span>', 'typewriter: the whole sentence once, for screen readers' );
weeline_at_has( $html, '<span class="weeline-animated-text__visual" aria-hidden="true">', 'typewriter: the visible copy is aria-hidden' );
weeline_at_has( $html, '<span class="weeline-animated-text__before">We build</span> ', 'typewriter: before text' );
weeline_at_has( $html, '<span class="weeline-animated-text__after">that grow.</span>', 'typewriter: after text' );
weeline_at_has( $html, '<span class="weeline-animated-text__target weeline-animated-text__target--typewriter">', 'typewriter: the target' );
weeline_at_has( $html, '<span class="weeline-animated-text__typed">websites</span>', 'typewriter: the first line is already typed' );
weeline_at_has( $html, 'weeline-animated-text__cursor weeline-animated-text__cursor--bar weeline-animated-text__cursor--blink', 'typewriter: a blinking bar cursor' );
weeline_at_has( $html, '<span class="weeline-animated-text__words" hidden>', 'typewriter: the lines are listed for the engine' );
weeline_at_eq( substr_count( $html, '<span class="weeline-animated-text__word">' ), 3, 'typewriter: three lines listed' );
weeline_at_has( $html, 'weeline-animated-text__live', 'typewriter: no reserved room by default', false );
weeline_at_has( $html, '<a ', 'typewriter: no link by default', false );

// Typewriter, edited.
$html        = weeline_at_render(
	array(
		'before_text'   => 'Hello',
		'rotating_text' => "one\ntwo",
		'after_text'    => '!',
		'html_tag'      => 'h3',
		'smart_trigger' => 'hover',
		'start_delay'   => 500,
		'loop'          => '',
		'type_speed'    => 100,
		'delete_style'  => 'select',
		'delete_speed'  => 20,
		'type_hold'     => 1000,
		'type_gap'      => 250,
		'cursor_shape'  => 'block',
		'cursor_blink'  => '',
		'type_reserve'  => 'yes',
	)
);
$all_output .= $html;
// Delete Speed shows only while Clear is Backspace: with Select, Elementor
// drops the stored 20 and the default (40 ms) is written.
weeline_at_eq( weeline_at_config( $html ), 'effect: typewriter; trigger: hover; delay: 0.5; loop: false; typeSpeed: 0.1; deleteSpeed: 0.04; hold: 1; gap: 0.25; clear: select;', 'typewriter: the edited config, no viewport keys on hover, a hidden Delete Speed keeps its default' );
weeline_at_has(
	weeline_at_config( weeline_at_render( array( 'delete_style' => 'backspace', 'delete_speed' => 20 ) ) ),
	'deleteSpeed: 0.02;',
	'typewriter: Delete Speed is written while Clear is Backspace'
);
weeline_at_has( $html, '<h3 class="weeline-animated-text__title">', 'typewriter: edited tag' );
weeline_at_has( $html, '<span class="weeline-animated-text__sr">Hello one, two !</span>', 'typewriter: the spoken copy is the parts joined by spaces' );
weeline_at_has( $html, '<span class="weeline-animated-text__after">!</span>', 'typewriter: after text' );
weeline_at_has( $html, '</span> <span class="weeline-animated-text__after">', 'typewriter: no space before closing punctuation in the visible copy', false );
weeline_at_has( $html, 'weeline-animated-text__target--typewriter weeline-animated-text__target--reserve', 'typewriter: reserving room' );
weeline_at_has( $html, '<span class="weeline-animated-text__live">', 'typewriter: the live cell' );
weeline_at_eq( substr_count( $html, 'weeline-animated-text__sizer' ), 2, 'typewriter: one sizer per line' );
weeline_at_has( $html, 'weeline-animated-text__cursor weeline-animated-text__cursor--block"', 'typewriter: a block cursor that does not blink' );
$html = weeline_at_render( array( 'cursor' => '' ) );
weeline_at_has( $html, 'weeline-animated-text__cursor', 'typewriter: Cursor off draws none', false );

// Rotating Words.
$html        = weeline_at_render( array( 'effect' => 'rotate' ) );
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: rotate; trigger: viewport; delay: 0; loop: true; offset: 10; repeat: false; duration: 0.8; ease: power3.out; style: slide-up; hold: 2.2; width: auto;', 'rotate: the default config' );
weeline_at_has( $html, '<div class="weeline-animated-text weeline-animated-text--rotate" ', 'rotate: the wrapper' );
weeline_at_has( $html, '<span class="weeline-animated-text__target weeline-animated-text__target--rotate weeline-animated-text__target--clip">', 'rotate: slide-up clips' );
weeline_at_has( $html, '<span class="weeline-animated-text__word weeline-animated-text__word--active">websites</span>', 'rotate: the first word is showing' );
weeline_at_has( $html, '<span class="weeline-animated-text__word">brands</span>', 'rotate: the other words wait' );
weeline_at_has( $html, '<span class="weeline-animated-text__sr">We build websites, mobile apps, brands that grow.</span>', 'rotate: the sentence for screen readers' );

$html        = weeline_at_render(
	array(
		'effect'        => 'rotate',
		'smart_trigger' => 'load',
		'start_delay'   => 100,
		'loop'          => '',
		'duration'      => 1200,
		'easing'        => 'expo.out',
		'rotate_style'  => 'flip',
		'rotate_hold'   => 3000,
		'rotate_width'  => 'longest',
	)
);
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: rotate; trigger: load; delay: 0.1; loop: false; duration: 1.2; ease: expo.out; style: flip; hold: 3; width: longest;', 'rotate: the edited config' );
weeline_at_has( $html, 'weeline-animated-text__target--rotate weeline-animated-text__target--flip"', 'rotate: flip' );

// Number fields cleared or out of range (Q-088): a cleared field ('') or text
// falls back to the control's default, never 0; values clamp to min and max.
$html = weeline_at_render( array( 'effect' => 'rotate', 'smart_trigger' => 'load', 'start_delay' => '', 'duration' => '', 'rotate_hold' => '' ) );
weeline_at_eq( weeline_at_config( $html ), 'effect: rotate; trigger: load; delay: 0; loop: true; duration: 0.8; ease: power3.out; style: slide-up; hold: 2.2; width: auto;', 'rotate: cleared fields fall back to the defaults' );
$html = weeline_at_render( array( 'effect' => 'rotate', 'smart_trigger' => 'load', 'start_delay' => -500, 'duration' => 0, 'rotate_hold' => 0 ) );
weeline_at_eq( weeline_at_config( $html ), 'effect: rotate; trigger: load; delay: 0; loop: true; duration: 0.1; ease: power3.out; style: slide-up; hold: 0.3; width: auto;', 'rotate: 0 and negatives clamp to each control\'s min (0.3 s a word at least: under 3 swaps a second)' );
$html = weeline_at_render( array( 'effect' => 'rotate', 'smart_trigger' => 'load', 'rotate_hold' => 'abc', 'duration' => '1e999' ) );
weeline_at_has( weeline_at_config( $html ), 'hold: 2.2;', 'rotate: text falls back to the default' );
weeline_at_has( weeline_at_config( $html ), 'duration: 0.8;', 'rotate: an infinite number falls back to the default' );
$html = weeline_at_render( array( 'smart_trigger' => 'load', 'type_speed' => '', 'delete_speed' => 0, 'type_hold' => 'x', 'type_gap' => -1 ) );
weeline_at_eq( weeline_at_config( $html ), 'effect: typewriter; trigger: load; delay: 0; loop: true; typeSpeed: 0.07; deleteSpeed: 0.01; hold: 1.8; gap: 0; clear: backspace;', 'typewriter: cleared → default, 0 → the 10 ms min, negative → 0' );
$html = weeline_at_render( array( 'smart_trigger' => 'load', 'type_speed' => 99999 ) );
weeline_at_has( weeline_at_config( $html ), 'typeSpeed: 1;', 'typewriter: above the max clamps to it (1000 ms)' );
$html = weeline_at_render( array( 'effect' => 'split', 'smart_trigger' => 'load', 'split_stagger' => '', 'duration' => '' ) );
weeline_at_has( weeline_at_config( $html ), 'stagger: 0.03;', 'split: a cleared stagger keeps its default' );
$html = weeline_at_render( array( 'effect' => 'highlight', 'smart_trigger' => 'load', 'loop_delay' => '' ) );
weeline_at_has( weeline_at_config( $html ), 'loopDelay: 2.5;', 'highlight: a cleared loop delay keeps its default' );
$html = weeline_at_render( array( 'effect' => 'gradient', 'smart_trigger' => 'load', 'gradient_duration' => 0 ) );
weeline_at_has( weeline_at_config( $html ), 'duration: 0.3;', 'gradient: 0 clamps to the 300 ms min' );
weeline_at_has( $html, 'weeline-animated-text__target--clip', 'rotate: flip does not clip', false );
$html = weeline_at_render( array( 'effect' => 'rotate', 'rotate_style' => 'fade' ) );
weeline_at_has( $html, '<span class="weeline-animated-text__target weeline-animated-text__target--rotate">', 'rotate: fade neither clips nor flips' );

// Split Reveal.
$html        = weeline_at_render( array( 'effect' => 'split' ) );
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: split; trigger: viewport; delay: 0; loop: false; offset: 10; repeat: false; duration: 0.8; ease: power3.out; by: chars; style: rise; stagger: 0.03;', 'split: the default config (it never loops)' );
weeline_at_has( $html, '<span class="weeline-animated-text__target weeline-animated-text__split">amazing websites</span>', 'split: the target is complete without script' );
weeline_at_has( $html, 'weeline-animated-text__sr', 'split: one copy only, no screen-reader twin', false );

$html        = weeline_at_render(
	array(
		'effect'          => 'split',
		'split_by'        => 'words',
		'split_style'     => 'blur',
		'split_stagger'   => 60,
		'duration'        => 500,
		'easing'          => 'back.out(1.7)',
		'viewport_offset' => array(
			'size' => 25,
			'unit' => '%',
		),
		'viewport_repeat' => 'yes',
		'loop'            => 'yes',
	)
);
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: split; trigger: viewport; delay: 0; loop: false; offset: 25; repeat: true; duration: 0.5; ease: back.out(1.7); by: words; style: blur; stagger: 0.06;', 'split: the edited config' );

$html        = weeline_at_render( array( 'effect' => 'split', 'apply_to' => 'all' ) );
$all_output .= $html;
weeline_at_has( $html, '<h2 class="weeline-animated-text__title weeline-animated-text__split">', 'split: Apply To the whole text puts the split on the title' );
weeline_at_has( $html, '<span class="weeline-animated-text__target">amazing websites</span>', 'split: and not on the target' );

// Highlight Shape.
$html        = weeline_at_render( array( 'effect' => 'highlight' ) );
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: highlight; trigger: viewport; delay: 0; loop: true; offset: 10; repeat: false; duration: 0.8; ease: power3.out; loopDelay: 2.5;', 'highlight: the default config' );
weeline_at_has( $html, 'weeline-animated-text__target weeline-animated-text__target--highlight weeline-animated-text__target--circle"', 'highlight: a circle' );
weeline_at_has( $html, '<svg class="weeline-animated-text__shape" viewBox="0 0 500 150" preserveAspectRatio="none" aria-hidden="true" focusable="false">', 'highlight: the shape is drawn, hidden from screen readers' );
weeline_at_eq( substr_count( $html, '<path ' ), 1, 'highlight: the circle is one path' );
weeline_at_has( $html, 'weeline-animated-text__target--front', 'highlight: behind the text by default', false );

$html = weeline_at_render( array( 'effect' => 'highlight', 'highlight_shape' => 'double' ) );
weeline_at_eq( substr_count( $html, '<path ' ), 2, 'highlight: a double underline is two paths' );
$html = weeline_at_render( array( 'effect' => 'highlight', 'highlight_shape' => 'strike' ) );
weeline_at_has( $html, 'weeline-animated-text__target--strike weeline-animated-text__target--front', 'highlight: a strike is always in front' );
$html = weeline_at_render( array( 'effect' => 'highlight', 'highlight_shape' => 'bogus' ) );
weeline_at_has( $html, 'weeline-animated-text__target--circle', 'highlight: an unknown shape is a circle' );

$html        = weeline_at_render(
	array(
		'effect'          => 'highlight',
		'highlight_shape' => 'marker',
		'highlight_front' => 'yes',
		'loop'            => '',
		'loop_delay'      => 1000,
		'duration'        => 600,
		'easing'          => 'none',
	)
);
$all_output .= $html;
// Loop Delay shows only while Loop is on: with Loop off, Elementor drops the
// stored 1000 and the default (2500 ms) is written.
weeline_at_eq( weeline_at_config( $html ), 'effect: highlight; trigger: viewport; delay: 0; loop: false; offset: 10; repeat: false; duration: 0.6; ease: none; loopDelay: 2.5;', 'highlight: the edited config, a hidden Loop Delay keeps its default' );
weeline_at_has(
	weeline_at_config( weeline_at_render( array( 'effect' => 'highlight', 'loop' => 'yes', 'loop_delay' => 1000 ) ) ),
	'loop: true; offset: 10; repeat: false; duration: 0.8; ease: power3.out; loopDelay: 1;',
	'highlight: Loop Delay is written while Loop is on'
);

// The plain-text copy Elementor saves in post_content: the words, no shape.
$weeline_plain_widget = new AnimatedText(
	array(
		'id'         => 'abc1235',
		'elType'     => 'widget',
		'widgetType' => 'weeline-animated-text',
		'settings'   => array(
			'effect'          => 'highlight',
			'highlight_shape' => 'circle',
			'animated_text'   => 'Plainword',
		),
	),
	array()
);
ob_start();
$weeline_plain_widget->render_plain_content();
$weeline_plain = (string) ob_get_clean();
weeline_at_has( weeline_at_render( array( 'effect' => 'highlight', 'highlight_shape' => 'circle' ) ), '<svg', 'highlight: the page itself draws the circle as inline svg' );
weeline_at_has( $weeline_plain, 'Plainword', 'plain copy: keeps the words' );
weeline_at_has( $weeline_plain, '<svg', 'plain copy: drops the inline svg', false );
weeline_at_has( $weeline_plain, '<path', 'plain copy: and its paths', false );
weeline_at_eq( $weeline_plain, '<h2>We build Plainword that grow.</h2>', 'plain copy: the sentence once (Before and After Text are the defaults), in the title tag, no classes' );

// The cycling effects print the sentence twice in their markup (screen reader
// copy, visual copy) and every word again: the plain copy holds it once.
$weeline_plain_in = array( 'before_text' => 'We build', 'rotating_text' => "websites\nmobile apps", 'after_text' => 'that grow.', 'html_tag' => 'p' );
foreach ( array( 'typewriter', 'rotate' ) as $weeline_plain_effect ) {
	$weeline_plain = weeline_at_plain( array( 'effect' => $weeline_plain_effect ) + $weeline_plain_in );
	weeline_at_eq( $weeline_plain, '<p>We build websites, mobile apps that grow.</p>', "plain copy ($weeline_plain_effect): the sentence once, readable" );
	weeline_at_eq( substr_count( $weeline_plain, 'websites' ), 1, "plain copy ($weeline_plain_effect): each word once" );
	weeline_at_has( $weeline_plain, 'weeline-', "plain copy ($weeline_plain_effect): none of Weeline's markup", false );
}
weeline_at_eq( weeline_at_plain( array( 'effect' => 'split', 'before_text' => 'a', 'animated_text' => "b<br>c", 'after_text' => '!', 'html_tag' => 'bogus' ) ), '<h2>a b c !</h2>', 'plain copy (split): one line, an unknown tag is h2' );
weeline_at_eq( weeline_at_plain( array( 'effect' => 'split', 'before_text' => '', 'after_text' => '', 'animated_text' => '<b>x</b> & y' ) ), '<h2>&lt;b&gt;x&lt;/b&gt; &amp; y</h2>', 'plain copy: the text is escaped' );
weeline_at_eq( weeline_at_plain( array( 'effect' => 'typewriter', 'before_text' => '', 'after_text' => '', 'rotating_text' => '' ) ), '', 'plain copy: an empty widget stores nothing' );
weeline_at_has( $html, '<span class="weeline-animated-text__marker" aria-hidden="true"></span>', 'highlight: the marker is a plain element' );
weeline_at_has( $html, '<svg', 'highlight: and no svg', false );
weeline_at_has( $html, 'weeline-animated-text__target--marker weeline-animated-text__target--front', 'highlight: the marker in front when asked' );

// Gradient Sweep.
$html        = weeline_at_render( array( 'effect' => 'gradient' ) );
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: gradient; trigger: viewport; delay: 0; loop: true; offset: 10; repeat: false; duration: 3; direction: ltr;', 'gradient: the default config' );
weeline_at_has( $html, '<span class="weeline-animated-text__target weeline-animated-text__gradient">amazing websites</span>', 'gradient: the painted words' );

$html        = weeline_at_render(
	array(
		'effect'             => 'gradient',
		'gradient_duration'  => 5000,
		'gradient_direction' => 'rtl',
		'apply_to'           => 'all',
	)
);
$all_output .= $html;
weeline_at_eq( weeline_at_config( $html ), 'effect: gradient; trigger: viewport; delay: 0; loop: true; offset: 10; repeat: false; duration: 5; direction: rtl;', 'gradient: the edited config' );
weeline_at_has( $html, '<h2 class="weeline-animated-text__title weeline-animated-text__gradient">', 'gradient: Apply To the whole text puts the gradient on the title' );

// An unknown effect, start or easing falls back; the easing never breaks the attribute.
$html = weeline_at_render( array( 'effect' => 'nope', 'smart_trigger' => 'nope' ) );
weeline_at_has( weeline_at_config( $html ), 'effect: typewriter; trigger: viewport;', 'an unknown effect and start fall back' );
$html = weeline_at_render( array( 'effect' => 'split', 'easing' => 'x; trigger: load' ) );
weeline_at_has( weeline_at_config( $html ), 'ease: power3.out;', 'an easing that is not a name falls back' );

// Escaping: every text control, in every effect that prints it.
$evil = '<script>alert(1)</script> "q" & <b>b</b>';
foreach ( array( 'typewriter', 'rotate', 'split', 'highlight', 'gradient' ) as $effect ) {
	$html        = weeline_at_render(
		array(
			'effect'        => $effect,
			'before_text'   => $evil,
			'rotating_text' => $evil,
			'animated_text' => $evil,
			'after_text'    => $evil,
		)
	);
	$all_output .= $html;
	weeline_at_has( $html, '<script', "$effect: no script tag from the text controls", false );
	weeline_at_has( $html, '<b>', "$effect: no markup from the text controls", false );
	weeline_at_has( $html, '&lt;script&gt;alert(1)&lt;/script&gt;', "$effect: the text is escaped" );
	weeline_at_eq( 1 === preg_match( '/data-weeline-animated-text="[^"<>]*"/', $html ), true, "$effect: the config attribute cannot be broken out of" );
}

// Line breaks: a new line and a typed <br> are each one break.
$html = weeline_at_render( array( 'effect' => 'split', 'before_text' => "one\ntwo", 'animated_text' => 'a<br>b', 'after_text' => "c<br />\nd" ) );
weeline_at_has( $html, '<span class="weeline-animated-text__before">one<br>two</span>', 'a new line in Before Text is a break' );
weeline_at_has( $html, '>a<br>b</span>', 'a typed <br> is a break' );
weeline_at_has( $html, '<span class="weeline-animated-text__after">c<br>d</span>', 'a <br> with a new line beside it is one break' );

// Nothing to show: no output outside the editor.
weeline_at_eq( weeline_at_render( array( 'before_text' => '', 'rotating_text' => '', 'after_text' => '' ) ), '', 'no text, no markup on the frontend' );

// html_tag is a whitelist.
foreach ( array( 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'p', 'span' ) as $tag ) {
	$html        = weeline_at_render( array( 'html_tag' => $tag ) );
	$all_output .= $html;
	weeline_at_has( $html, "<$tag class=\"weeline-animated-text__title\">", "html_tag $tag is allowed" );
	weeline_at_has( $html, "</$tag>", "html_tag $tag closes" );
}
foreach ( array( 'script', 'h1><script>alert(1)</script><h1', 'a', '' ) as $tag ) {
	$html        = weeline_at_render( array( 'html_tag' => $tag ) );
	$all_output .= $html;
	weeline_at_has( $html, '<h2 class="weeline-animated-text__title">', 'html_tag ' . wp_json_encode( $tag ) . ' falls back to h2' );
	weeline_at_has( $html, '<script', 'html_tag ' . wp_json_encode( $tag ) . ' writes no script', false );
}

// The link wraps the headline's content, with Elementor's own escaping.
$html        = weeline_at_render(
	array(
		'link' => array(
			'url'         => 'https://example.com/a?x=1&y="2"',
			'is_external' => 'on',
			'nofollow'    => 'on',
		),
	)
);
$all_output .= $html;
weeline_at_has( $html, '<h2 class="weeline-animated-text__title"><a ', 'the link is inside the title tag' );
weeline_at_has( $html, 'class="weeline-animated-text__link"', 'the link has its class' );
weeline_at_has( $html, 'target="_blank"', 'an external link opens in a new tab' );
weeline_at_has( $html, 'rel="nofollow"', 'and can be nofollow' );
weeline_at_has( $html, '</a></h2>', 'and closes inside the title' );
weeline_at_has( $html, 'y="2"', 'a quote in the URL does not end the attribute', false );

$html        = weeline_at_render( array( 'link' => array( 'url' => 'javascript:alert(1)' ) ) );
$all_output .= $html;
weeline_at_has( $html, 'javascript:', 'a javascript: URL never reaches the page', false );

$html        = weeline_at_render( array( 'link' => array( 'url' => 'https://example.com/"onmouseover="alert(1)' ) ) );
$all_output .= $html;
weeline_at_has( $html, '"onmouseover=', 'an attribute cannot be injected through the URL', false );

// No name from the source plugin anywhere.
weeline_at_eq( weeline_at_has_nk( $all_output ), false, 'no source-plugin name in any output' );
weeline_at_has( $all_output, 'data-weeline-animated-text="', 'the config attribute is data-weeline-animated-text' );

// The no-flash hold (D-63): the animated parts, for Page Load and In View only, under .weeline-motion-hold and outside reduced motion.
$hold = \Weeline\Site\SiteMotion::animated_text_hold_css();
$at   = '.weeline-motion-hold [data-weeline-animated-text^="effect: ';
weeline_at_has( $hold, '@media (prefers-reduced-motion:no-preference){', 'the hold sits outside reduced motion' );
weeline_at_has( \Weeline\Site\SiteMotion::hold_css(), $hold, 'hold_css() carries it' );
weeline_at_has( $hold, '{visibility:hidden}}', 'it hides with visibility' );
foreach ( array( 'load', 'viewport' ) as $trigger ) {
	weeline_at_has( $hold, $at . 'typewriter; trigger: ' . $trigger . ';"] .weeline-animated-text__typed', "typewriter: the typed line is held on $trigger" );
	weeline_at_has( $hold, $at . 'split; trigger: ' . $trigger . ';"] .weeline-animated-text__split', "split: the split text is held on $trigger" );
	weeline_at_has( $hold, $at . 'highlight; trigger: ' . $trigger . ';"] .weeline-animated-text__shape', "highlight: the shape is held on $trigger" );
	weeline_at_has( $hold, $at . 'highlight; trigger: ' . $trigger . ';"] .weeline-animated-text__marker', "highlight: the marker is held on $trigger" );
}
weeline_at_eq( substr_count( $hold, '.weeline-motion-hold ' ), 8, 'exactly those eight selectors, every one under .weeline-motion-hold' );
weeline_at_has( $hold, 'trigger: hover', 'nothing is held for hover', false );
weeline_at_has( $hold, 'rotate', 'Rotating Words is not held', false );
weeline_at_has( $hold, 'gradient', 'Gradient Sweep is not held', false );

// The selectors match what the widget really writes.
foreach ( array( 'typewriter', 'split', 'highlight', 'rotate', 'gradient' ) as $effect ) {
	foreach ( array( 'load', 'viewport', 'hover' ) as $trigger ) {
		$written = weeline_at_render(
			array(
				'effect'        => $effect,
				'smart_trigger' => $trigger,
			)
		);
		$held    = in_array( $effect, array( 'typewriter', 'split', 'highlight' ), true ) && 'hover' !== $trigger;
		weeline_at_eq( str_contains( $hold, '[data-weeline-animated-text^="effect: ' . $effect . '; trigger: ' . $trigger . ';"]' ), $held, "$effect on $trigger: the hold " . ( $held ? 'matches' : 'skips' ) . ' it' );
		weeline_at_has( weeline_at_config( $written ), 'effect: ' . $effect . '; trigger: ' . $trigger . ';', "$effect on $trigger: the config starts with the canonical text the hold matches" );
	}
}


// The stylesheet: the widget's layout is in it, so it must not arrive after the widget (Q-085).
$weeline_reset_style = static function (): void {
	wp_dequeue_style( Assets::FRONTEND );
	wp_dequeue_script( Assets::FRONTEND );
	wp_styles()->done = array_values( array_diff( wp_styles()->done, array( Assets::FRONTEND ) ) );
};

// In place: a page whose <head> is already printed, and a widget the page's data does not name.
$weeline_reset_style();
$html = weeline_at_render( array( 'effect' => 'rotate' ) );
weeline_at_has( $html, 'weeline-frontend-css', 'before wp_head ran (a feed, REST, the editor\'s AJAX render): no stylesheet link in the output', false );

// As if the page's <head> had printed (running wp_head itself would print the whole head).
$weeline_head_ran              = $GLOBALS['wp_actions']['wp_head'] ?? 0;
$GLOBALS['wp_actions']['wp_head'] = 1;
$weeline_reset_style();

$html = weeline_at_render( array( 'effect' => 'rotate' ) );
weeline_at_eq( substr_count( $html, "id='weeline-frontend-css'" ), 1, 'after wp_head, the stylesheet is printed once, in the widget\'s output' );
weeline_at_eq( strpos( $html, "id='weeline-frontend-css'" ) < strpos( $html, 'data-weeline-animated-text' ), true, 'and before the widget\'s markup' );
weeline_at_eq( wp_style_is( Assets::FRONTEND, 'done' ), true, 'WordPress counts it printed, so the footer does not print it again' );
weeline_at_has( weeline_at_render( array( 'effect' => 'highlight' ) ), 'weeline-frontend-css', 'a second widget does not print it again', false );
$weeline_reset_style();

// The page's own data: the stylesheet is enqueued at wp_enqueue_scripts only when the data names the widget.
$weeline_data = '';
add_filter(
	'get_post_metadata',
	static function ( $value, $post_id, $key ) use ( &$weeline_data ) {
		return ( 987654 === (int) $post_id && '_elementor_data' === $key ) ? array( $weeline_data ) : $value;
	},
	10,
	3
);
$weeline_main = $GLOBALS['wp_query'];
$GLOBALS['wp_query']                     = new WP_Query();
$GLOBALS['wp_query']->is_page           = true;
$GLOBALS['wp_query']->is_singular        = true;
$GLOBALS['wp_query']->queried_object_id  = 987654;
$GLOBALS['wp_query']->queried_object     = new WP_Post( (object) array( 'ID' => 987654 ) );

foreach (
	array(
		'the widget in the page\'s data'         => array( '[{"id":"a1","elType":"widget","widgetType":"weeline-animated-text","settings":[]}]', true ),
		'the widget inside a container'          => array( '[{"id":"c1","elType":"container","elements":[{"id":"a1","elType":"widget", "widgetType" : "weeline-animated-text","settings":[]}]}]', true ),
		'another widget'                         => array( '[{"id":"a1","elType":"widget","widgetType":"heading","settings":{"title":"weeline-animated-text"}}]', false ),
		'no Elementor data'                      => array( '', false ),
	) as $what => list( $weeline_data, $want )
) {
	$weeline_reset_style();
	Module::enqueue_widget_style();
	weeline_at_eq( wp_style_is( Assets::FRONTEND, 'enqueued' ), $want, "$what: the stylesheet is " . ( $want ? '' : 'not ' ) . 'enqueued' );
	weeline_at_eq( wp_script_is( Assets::FRONTEND, 'enqueued' ), false, "$what: the script is never enqueued here (it stays a footer module)" );
}

$GLOBALS['wp_query']->is_singular = false;
$weeline_data                  = '[{"id":"a1","elType":"widget","widgetType":"weeline-animated-text","settings":[]}]';
$weeline_reset_style();
Module::enqueue_widget_style();
weeline_at_eq( wp_style_is( Assets::FRONTEND, 'enqueued' ), false, 'an archive or the home page: nothing enqueued' );

$GLOBALS['wp_query'] = $weeline_main;
if ( 0 === $weeline_head_ran ) {
	unset( $GLOBALS['wp_actions']['wp_head'] );
} else {
	$GLOBALS['wp_actions']['wp_head'] = $weeline_head_ran;
}
$weeline_reset_style();
weeline_at_eq( false !== has_action( 'wp_enqueue_scripts', array( Module::class, 'enqueue_widget_style' ) ), true, 'enqueue_widget_style runs at wp_enqueue_scripts' );

echo "Animated Text: {$GLOBALS['weeline_ran']} checks, {$GLOBALS['weeline_failed']} failed\n";

if ( $GLOBALS['weeline_failed'] > 0 ) {
	exit( 1 );
}
