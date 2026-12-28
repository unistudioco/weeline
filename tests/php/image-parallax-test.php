<?php
/**
 * Image Parallax: its attribute on an image and on a Container, the device
 * gate, the zoom drawn from the first paint, the Motion Spec round trip, the
 * V4 hold, and the Image widget's markup.
 *
 *   wp eval-file tests/php/image-parallax-test.php
 *
 * @package Weeline
 */

use Weeline\Elementor\Atomic\Hold;
use Weeline\Elementor\Conflicts;
use Weeline\Elementor\ScrollTab;
use Weeline\Site\SiteMotion;
use Weeline\Spec;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;

/**
 * One check.
 *
 * @param mixed  $actual   What came out.
 * @param mixed  $expected What should have.
 * @param string $what     What is checked.
 */
function weeline_px_eq( $actual, $expected, string $what ): void {
	++$GLOBALS['weeline_ran'];
	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );
	if ( $a !== $e ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: expected $e, got $a\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WP-CLI test output, not HTML.
	}
}

/**
 * The attribute for some settings.
 *
 * @param array<string, mixed> $settings  Settings.
 * @param bool                 $container On a Container.
 * @param string               $media     Device gate.
 */
function weeline_px_attr( array $settings, bool $container = false, string $media = '' ): ?string {
	$resolved = ( new Conflicts() )->resolve( $settings, $container );
	return ( new ScrollTab() )->apply( null, $settings, $resolved, $media, $container )['data-weeline-parallax'] ?? null;
}

/**
 * The Image widget's markup for some settings.
 *
 * @param array<string, mixed> $settings Settings.
 */
function weeline_px_widget( array $settings ): string {
	$element = \Elementor\Plugin::instance()->elements_manager->create_element_instance(
		array(
			'id'         => 'pxwidget',
			'elType'     => 'widget',
			'widgetType' => 'weeline-image',
			'settings'   => $settings + array( 'image' => array( 'url' => 'https://example.com/a.jpg' ) ),
			'elements'   => array(),
		)
	);
	ob_start();
	$element->render_content();
	return (string) ob_get_clean();
}

$on = array( 'weeline_parallax' => 'yes' );

weeline_px_eq( weeline_px_attr( $on ), 'on: image; strength: 12; dir: slow;', 'an image, at its defaults' );
weeline_px_eq( weeline_px_attr( $on, true ), 'on: background; strength: 12; dir: slow;', 'a Container: its background' );
weeline_px_eq(
	weeline_px_attr(
		$on + array(
			'weeline_parallax_strength' => 99,
			'weeline_parallax_dir'      => 'left',
		)
	),
	'on: image; strength: 40; dir: left;',
	'held to its range'
);
weeline_px_eq(
	weeline_px_attr(
		$on + array(
			'weeline_parallax_strength' => 'x',
			'weeline_parallax_dir'      => 'x; on: frame',
		)
	),
	'on: image; strength: 12; dir: slow;',
	'unknown words left out'
);
weeline_px_eq( weeline_px_attr( $on, false, '(min-width: 768px)' ), "on: image; strength: 12; dir: slow; media: '(min-width: 768px)';", 'the device gate' );
weeline_px_eq( weeline_px_attr( array( 'weeline_parallax' => '' ) ), null, 'off: nothing' );

// The zoom drawn from the first paint.
weeline_px_eq( SiteMotion::parallax_zoom( 'on: image; strength: 12; dir: slow;' ), '1.24', 'the zoom: 1 + twice the strength' );
weeline_px_eq( SiteMotion::parallax_zoom( "on: image; strength: 12; dir: slow; media: '(min-width: 768px)';" ), '', 'none behind a device gate' );
weeline_px_eq( SiteMotion::parallax_zoom( 'on: background; strength: 12; dir: slow;' ), '', 'none on a background' );
$css = Hold::rules( 'abc', array( 'data-weeline-parallax' => 'on: image; strength: 20; dir: slow;' ), array() );
weeline_px_eq( str_contains( $css, '.weeline-motion-hold img[data-interaction-id="abc"],.weeline-motion-hold [data-interaction-id="abc"] img{scale:1.4;' ), true, 'a V4 image: held at its zoom, itself or in its link' );
weeline_px_eq( str_contains( $css, 'visibility' ), false, 'and never hidden' );

// The Motion Spec.
$settings = $on + array(
	'weeline_parallax_strength' => 20,
	'weeline_parallax_dir'      => 'fast',
);
$node     = Spec::from_settings( $settings );
weeline_px_eq(
	$node['scroll']['parallax'] ?? null,
	array(
		'on'       => true,
		'strength' => 20,
		'dir'      => 'fast',
	),
	'the Spec holds it'
);
weeline_px_eq( array_intersect_key( Spec::to_settings( $node ), $settings ), $settings, 'and writes it back' );

// The widget.
$html = weeline_px_widget( array() );
weeline_px_eq( str_contains( $html, 'data-weeline-parallax="on: frame; strength: 12; dir: slow;"' ), true, 'the widget: Parallax is on by default' );
weeline_px_eq( str_contains( $html, 'data-weeline-image=' ), false, 'and Reveal is off' );
weeline_px_eq( str_contains( $html, '<a ' ), false, 'no link' );
$html = weeline_px_widget(
	array(
		'parallax'        => '',
		'reveal'          => 'circle',
		'reveal_duration' => 99,
		'reveal_ease'     => '"><script>',
		'hover_image'     => array( 'url' => 'https://example.com/b.jpg' ),
		'hover_swap'      => 'slide',
		'link_to'         => 'file',
		'caption_source'  => 'custom',
		'caption'         => '<b>x</b>',
	)
);
weeline_px_eq( str_contains( $html, 'data-weeline-image="reveal: circle; duration: 10; delay: 0; ease: expo; zoom: true;"' ), true, 'Reveal, held to its range' );
weeline_px_eq( str_contains( $html, 'data-weeline-parallax' ), false, 'Parallax off' );
weeline_px_eq( str_contains( $html, 'weeline-image--swap-slide' ) && 2 === substr_count( $html, '<img ' ), true, 'the second image' );
weeline_px_eq( str_contains( $html, 'data-elementor-open-lightbox="no"' ), true, 'a link to the file, not Elementor\'s lightbox' );
weeline_px_eq( str_contains( $html, '&lt;b&gt;x&lt;/b&gt;' ) && ! str_contains( $html, '<b>' ) && ! str_contains( $html, '<script' ), true, 'its text escaped' );
weeline_px_eq( trim( weeline_px_widget( array( 'image' => array( 'url' => '' ) ) ) ), '', 'no image: nothing' );

$failed = $GLOBALS['weeline_failed'];
$ran    = $GLOBALS['weeline_ran'];
echo $failed ? "\n$failed of $ran failed\n" : "\nall $ran passed\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- WP-CLI test output, not HTML.
if ( $failed ) {
	exit( 1 );
}
