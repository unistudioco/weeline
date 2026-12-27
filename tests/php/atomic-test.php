<?php
/**
 * V4 atomic element tests (Weeline\Elementor\Atomic, Q-105a): run by
 * tests/php/run.sh inside the dev site's WordPress. Never shipped (/tests is
 * in .distignore). Skipped when the dev site's Elementor has no atomic API.
 *
 *   - every atomic element declares the `weeline` prop;
 *   - a stored node is cleaned, never refused: Spec node in, the same node
 *     out; garbage becomes "no motion" and the page still saves; a part of an
 *     extension that is switched off is kept (lenient, like SaveGuard);
 *   - parity: a V4 element gets exactly the `data-weeline-*` attributes the
 *     same Spec gives a classic element (entrance, split, interaction, mouse,
 *     loop with a global colour, draw, velocity, sticky, a Timeline and its
 *     child), through the motion map;
 *   - the hold: the selector matcher, and the rules printed before a
 *     document's markup (an entrance; a child of a Timeline that keeps its
 *     children hidden under reduced motion; SVG Draw);
 *   - components (Q-137): every element of every instance is keyed and held
 *     by its own id in that instance; an instance's own motion plays on its
 *     outer element in place of the component's, and only there.
 *
 * Makes draft pages and deletes them.
 *
 * @package Weeline
 */

use Weeline\Elementor\Atomic\Hold;
use Weeline\Elementor\Atomic\Module as Atomic;
use Weeline\Spec;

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
		echo "  FAIL  $what\n";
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
 * A `weeline` prop holding a node.
 *
 * @param mixed $node The node.
 * @return array<string, mixed>
 */
function weeline_test_prop( $node ): array {
	return array(
		'$$type' => Atomic::PROP_TYPE,
		'value'  => $node,
	);
}

/**
 * A draft Elementor page holding these elements, saved through Elementor's
 * document API (as the editor saves). Returns its id; the stored elements in $stored.
 *
 * @param array<int, mixed> $elements The elements.
 * @param mixed             $stored   Out: the elements as stored.
 */
function weeline_test_page( array $elements, &$stored = null ): int {
	$id = (int) wp_insert_post(
		array(
			'post_title'  => 'Weeline atomic test',
			'post_status' => 'draft',
			'post_type'   => 'page',
		)
	);
	update_post_meta( $id, '_elementor_edit_mode', 'builder' );
	$GLOBALS['weeline_pages'][] = $id;

	$saved  = \Elementor\Plugin::$instance->documents->get( $id, false )->save( array( 'elements' => $elements ) );
	$stored = json_decode( (string) get_post_meta( $id, '_elementor_data', true ), true );
	weeline_test_ok( (bool) $saved, "page $id saves" );

	return $id;
}

/**
 * An element's settings in stored data, by id.
 *
 * @param mixed  $elements Stored elements.
 * @param string $id       Element id.
 * @return array<string, mixed>|null
 */
function weeline_test_find( $elements, string $id ): ?array {
	foreach ( is_array( $elements ) ? $elements : array() as $element ) {
		if ( ( $element['id'] ?? '' ) === $id ) {
			return $element['settings'] ?? array();
		}
		$inner = weeline_test_find( $element['elements'] ?? array(), $id );
		if ( null !== $inner ) {
			return $inner;
		}
	}
	return null;
}

/**
 * Render a page's front-end markup; returns it, and the motion map in $map.
 *
 * @param int   $id  Page id.
 * @param mixed $map Out: the map printed in the footer.
 */
function weeline_test_render( int $id, &$map = null ): string {
	$html = (string) \Elementor\Plugin::$instance->frontend->get_builder_content_for_display( $id, false );

	ob_start();
	Atomic::print_map();
	$footer = (string) ob_get_clean();
	$map    = preg_match( '/<script[^>]*id="weeline-map"[^>]*>(.*?)<\/script>/s', $footer, $m ) ? json_decode( $m[1], true ) : array();

	return $html;
}

/**
 * The `data-weeline-*` attributes on a classic element's wrapper in markup.
 *
 * @param string $html Markup.
 * @param string $id   Element id (`data-id`).
 * @return array<string, string>
 */
function weeline_test_attrs( string $html, string $id ): array {
	if ( ! preg_match( '/<[a-z]+\b[^>]*\bdata-id="' . preg_quote( $id, '/' ) . '"[^>]*>/', $html, $tag ) ) {
		return array();
	}
	preg_match_all( '/\s(data-weeline-[a-z0-9-]+)="([^"]*)"/', $tag[0], $found, PREG_SET_ORDER );
	$out = array();
	foreach ( $found as $one ) {
		$out[ $one[1] ] = html_entity_decode( $one[2], ENT_QUOTES );
	}
	// The motion's own classes (Hidden at first), which a classic element prints among Elementor's.
	if ( preg_match( '/\sclass="([^"]*)"/', $tag[0], $class ) && preg_match_all( '/(?<!\S)weeline-[a-z0-9-]+(?!\S)/', $class[1], $own ) ) {
		$out['class'] = implode( ' ', $own[0] );
	}
	ksort( $out );
	return $out;
}

$GLOBALS['weeline_pages'] = array();
wp_set_current_user( 1 );

if ( ! Atomic::is_supported() ) {
	echo "  skip: this Elementor has no atomic API\n\nall 0 passed\n";
	return;
}

try {
	// ── The prop is declared ─────────────────────────────────────────────
	foreach ( array( 'e-heading', 'e-paragraph', 'e-button', 'e-image' ) as $name ) {
		$type = \Elementor\Plugin::$instance->widgets_manager->get_widget_types( $name );
		weeline_test_ok( null !== $type && isset( $type::get_props_schema()[ Atomic::PROP ] ), "$name declares the weeline prop" );
	}
	foreach ( array( 'e-div-block', 'e-flexbox' ) as $name ) {
		$type = \Elementor\Plugin::$instance->elements_manager->get_element_types( $name );
		weeline_test_ok( null !== $type && isset( $type::get_props_schema()[ Atomic::PROP ] ), "$name declares the weeline prop" );
	}

	// ── Cleaning: never refused ──────────────────────────────────────────
	$node = array(
		'spec'     => 1,
		'entrance' => array(
			'type'     => 'reveal',
			'effect'   => 'fade-up',
			'duration' => 0.8,
		),
	);
	weeline_test_eq( Atomic::clean_node( $node ), $node, 'a clean node stays as it is' );
	weeline_test_eq( Atomic::clean_node( array( 'element' => 'abc', 'children' => array( 1 ) ) + $node ), $node, 'element and children are dropped' );
	weeline_test_eq( Atomic::clean_node( 'oops' ), array(), 'a string is no motion' );
	weeline_test_eq( Atomic::clean_node( array( 'spec' => 1 ) ), array(), 'a node with nothing in it is no motion' );
	weeline_test_eq( Atomic::clean_node( array( 'entrance' => array( 'duration' => 999 ) ) )['entrance']['duration'] ?? null, \Weeline\Spec\Fields::all()['entrance.duration']['max'], 'a duration out of range is clamped' );
	weeline_test_ok( ! str_contains( (string) wp_json_encode( Atomic::clean_node( array( 'entrance' => array( 'selector' => '.a"><script>x</script>' ) ) ) ), '<' ), 'a selector loses markup' );
	$kept = Atomic::clean_node( $node + array( 'zzpart' => array( 'a' => 1 ) ) );
	weeline_test_eq( $kept['zzpart'] ?? null, array( 'a' => 1 ), 'a part nobody claims is kept at save (an extension switched off)' );
	$kept = Atomic::clean_node( array( 'entrance' => array( 'type' => 'reveal', 'effect' => 'zz-unknown' ) ) );
	weeline_test_eq( $kept['entrance']['effect'] ?? null, 'zz-unknown', 'an unknown plain-word choice is kept at save' );
	$kept = Atomic::clean_node( array( 'entrance' => array( 'effect' => 'zz unknown!' ) ) );
	weeline_test_ok( ! isset( $kept['entrance']['effect'] ), 'a choice that is not a plain word is left out' );

	// ── Saving through Elementor ─────────────────────────────────────────
	$stored = null;
	weeline_test_page(
		array(
			array(
				'id'       => 'v4s0001',
				'elType'   => 'e-div-block',
				'settings' => array( Atomic::PROP => weeline_test_prop( $node ) ),
				'elements' => array(
					array(
						'id'         => 'v4s0002',
						'elType'     => 'widget',
						'widgetType' => 'e-heading',
						'settings'   => array( Atomic::PROP => weeline_test_prop( array( 'entrance' => array( 'selector' => '#hero > .x', 'type' => 'reveal' ) ) ) ),
						'elements'   => array(),
					),
					array(
						'id'         => 'v4s0003',
						'elType'     => 'widget',
						'widgetType' => 'e-heading',
						'settings'   => array( Atomic::PROP => weeline_test_prop( 'garbage' ) ),
						'elements'   => array(),
					),
				),
			),
		),
		$stored
	);
	weeline_test_eq( weeline_test_find( $stored, 'v4s0001' )[ Atomic::PROP ] ?? null, weeline_test_prop( $node ), 'a Div Block keeps its node through a save' );
	weeline_test_eq( weeline_test_find( $stored, 'v4s0002' )[ Atomic::PROP ]['value']['entrance']['selector'] ?? null, '#hero > .x', 'a selector with > survives (no sanitize_text_field)' );
	weeline_test_eq( weeline_test_find( $stored, 'v4s0003' )[ Atomic::PROP ]['value'] ?? 'missing', array(), 'garbage is saved as no motion, and the page still saves' );

	// ── Parity with classic elements ─────────────────────────────────────
	$cases = array(
		'reveal'      => array(
			'entrance' => array(
				'type'     => 'reveal',
				'effect'   => 'fade-up',
				'duration' => 0.8,
				'ease'     => 'expo',
				'plays'    => 'every',
			),
		),
		'split'       => array(
			'entrance' => array(
				'type'   => 'split',
				'effect' => 'fade-up',
				'split'  => array( 'by' => 'words' ),
			),
		),
		'interaction' => array(
			'interaction' => array(
				'type'   => 'hover',
				'effect' => 'lift',
			),
			'mouse'       => array( 'tilt' => array( 'on' => true ) ),
		),
		'loop'        => array(
			'entrance' => array(
				'type'   => 'reveal',
				'effect' => 'fade',
			),
			'loop'     => array(
				'on'     => true,
				'motion' => 'float',
				'shine'  => array( 'global' => 'globals/colors?id=primary' ),
			),
		),
		'draw'        => array(
			'draw' => array(
				'on'   => true,
				'dir'  => 'in',
				'fill' => 'fade',
			),
		),
		'velocity'    => array(
			'scroll'     => array( 'velocity' => array( 'on' => true ) ),
			'mobile_off' => true,
		),
		'hidden'       => array(
			'interaction' => array(
				'type'   => 'hover',
				'effect' => 'fade',
				'hidden' => true,
			),
		),
		'hidden touch' => array(
			'interaction' => array(
				'type'         => 'click',
				'effect'       => 'fade',
				'hidden'       => true,
				'hidden_touch' => true,
			),
			'mobile_off'  => true,
		),
	);

	$v3 = array();
	$v4 = array();
	$n  = 0;
	foreach ( $cases as $name => $case ) {
		++$n;
		$v3[] = array(
			'id'         => sprintf( 'c3w%04d', $n ),
			'elType'     => 'widget',
			'widgetType' => 'heading',
			'settings'   => array( 'title' => 'Classic ' . $name ) + Spec::to_settings( $case ),
			'elements'   => array(),
		);
		$v4[] = array(
			'id'         => sprintf( 'c4w%04d', $n ),
			'elType'     => 'widget',
			'widgetType' => 'e-heading',
			'settings'   => array( Atomic::PROP => weeline_test_prop( $case ) ),
			'elements'   => array(),
		);
	}

	// Containers: Sticky, and a Timeline with one child.
	$sticky   = array( 'scroll' => array( 'sticky' => array( 'on' => true, 'offset' => 20 ) ) );
	$timeline = array(
		'entrance' => array( 'type' => 'timeline' ),
		'timeline' => array(
			'trigger' => 'visible',
			'reduced' => 'fade',
		),
	);
	$child    = array(
		'entrance' => array(
			'type'   => 'reveal',
			'effect' => 'fade',
			'at'     => 0.3,
		),
	);

	$id = weeline_test_page(
		array(
			array(
				'id'       => 'c3c0001',
				'elType'   => 'container',
				'settings' => Spec::to_settings( $sticky ),
				'elements' => $v3,
			),
			array(
				'id'       => 'c3c0002',
				'elType'   => 'container',
				'settings' => Spec::to_settings( $timeline ),
				'elements' => array(
					array(
						'id'         => 'c3t0001',
						'elType'     => 'widget',
						'widgetType' => 'heading',
						'settings'   => array( 'title' => 'Classic child' ) + Spec::to_settings( $child ),
						'elements'   => array(),
					),
				),
			),
			array(
				'id'       => 'c4c0001',
				'elType'   => 'e-flexbox',
				'settings' => array( Atomic::PROP => weeline_test_prop( $sticky ) ),
				'elements' => $v4,
			),
			array(
				'id'       => 'c4c0002',
				'elType'   => 'e-div-block',
				'settings' => array( Atomic::PROP => weeline_test_prop( $timeline ) ),
				'elements' => array(
					array(
						'id'         => 'c4t0001',
						'elType'     => 'widget',
						'widgetType' => 'e-heading',
						'settings'   => array( Atomic::PROP => weeline_test_prop( $child ) ),
						'elements'   => array(),
					),
				),
			),
		)
	);

	$map  = null;
	$html = weeline_test_render( $id, $map );

	$pairs = array(
		'sticky container' => array( 'c3c0001', 'c4c0001' ),
		'timeline'         => array( 'c3c0002', 'c4c0002' ),
		'timeline child'   => array( 'c3t0001', 'c4t0001' ),
	);
	$n     = 0;
	foreach ( array_keys( $cases ) as $name ) {
		++$n;
		$pairs[ $name ] = array( sprintf( 'c3w%04d', $n ), sprintf( 'c4w%04d', $n ) );
	}

	foreach ( $pairs as $name => [ $classic, $atomic ] ) {
		$want = weeline_test_attrs( $html, $classic );
		$got  = is_array( $map[ $atomic ] ?? null ) ? $map[ $atomic ] : array();
		ksort( $got );
		weeline_test_ok( array() !== $want, "$name: the classic element has motion attributes" );
		weeline_test_eq( $got, $want, "$name: the V4 element gets the same attributes" );
		weeline_test_ok( str_contains( $html, 'data-interaction-id="' . $atomic . '"' ), "$name: the V4 element prints its interaction id" );
		weeline_test_eq( weeline_test_attrs( $html, $atomic ), array(), "$name: nothing is written on the V4 markup itself" );
	}

	// ── The hold ─────────────────────────────────────────────────────────
	weeline_test_ok( Hold::matches( '[data-weeline-motion]', array( 'data-weeline-motion' => 'x' ), array() ), 'matcher: [attr]' );
	weeline_test_ok( ! Hold::matches( '[data-weeline-motion]', array( 'data-weeline-loop' => 'x' ), array() ), 'matcher: [attr] absent' );
	weeline_test_ok( Hold::matches( '[data-weeline-timeline*="reduced: \'fade\'"] [data-weeline-motion]', array( 'data-weeline-motion' => 'x' ), array( array(), array( 'data-weeline-timeline' => "trigger: visible; reduced: 'fade';" ) ) ), 'matcher: an ancestor further up' );
	weeline_test_ok( ! Hold::matches( '[data-weeline-timeline*="reduced: \'fade\'"] [data-weeline-motion]', array( 'data-weeline-motion' => 'x' ), array( array( 'data-weeline-timeline' => 'trigger: visible;' ) ) ), 'matcher: the ancestor does not match' );
	weeline_test_ok( Hold::matches( '[data-weeline-a^="effect: x"][data-weeline-b]', array( 'data-weeline-a' => 'effect: x; y', 'data-weeline-b' => '' ), array() ), 'matcher: two tests in one compound' );
	weeline_test_ok( ! Hold::matches( '.foo [data-weeline-motion]', array( 'data-weeline-motion' => 'x' ), array( array() ) ), 'matcher: a class is not read, so not held' );
	weeline_test_ok( ! Hold::matches( '[data-weeline-x] > [data-weeline-motion]', array( 'data-weeline-motion' => 'x' ), array( array( 'data-weeline-x' => '' ) ) ), 'matcher: a child combinator is not read' );
	weeline_test_eq( Hold::rules( 'bad"id', array( 'data-weeline-motion' => 'x' ), array() ), '', 'no rule for an id that is not a plain word' );

	preg_match_all( '/<style id=[\'"]weeline-hold-v4-[0-9]+-inline-css[\'"][^>]*>(.*?)<\/style>/s', $html, $styles );
	$css = implode( '', $styles[1] );
	weeline_test_ok( 1 === count( $styles[1] ), 'one hold style for the document' );
	weeline_test_ok( strpos( $html, 'weeline-hold-v4-' ) < strpos( $html, 'data-interaction-id=' ), 'the hold comes before the first V4 element' );
	$reveal = '.weeline-motion-hold [data-interaction-id="c4w0001"]';
	weeline_test_ok( (bool) preg_match( '/@media \(prefers-reduced-motion:no-preference\)\{[^}]*' . preg_quote( $reveal, '/' ) . '[^}]*\{visibility:hidden\}/', $css ), 'an entrance is held' );
	$kid = '.weeline-motion-hold [data-interaction-id="c4t0001"]';
	weeline_test_ok( (bool) preg_match( '/@media \(prefers-reduced-motion:reduce\)\{[^}]*' . preg_quote( $kid, '/' ) . '[^}]*\{visibility:hidden\}/', $css ), 'a child of a Fade-only Timeline is held under reduced motion' );
	weeline_test_ok( ! str_contains( $css, '[data-interaction-id="c4w0003"]{visibility' ), 'a Hover effect alone is not held' );
	$hidden = '.weeline-motion-hold [data-interaction-id="c4w0007"]{opacity:0}';
	$touch  = '.weeline-motion-hold [data-interaction-id="c4w0008"]{opacity:0}';
	weeline_test_ok( str_contains( $css, '@layer weeline{@media (hover:hover){' . $hidden . '}}' ), 'Hidden at first is held, only where the page can hover' );
	weeline_test_ok( str_contains( $css, '@layer weeline{' . $touch . '}' ), 'and on touch screens too with its touch switch' );
	weeline_test_eq( Hold::rules( 'x', array( 'class' => 'weeline-reveal-hiddenish' ), array() ), '', 'another class holds nothing' );
	weeline_test_ok( str_contains( $css, '[data-interaction-id="c4w0005"] path' ) && str_contains( $css, 'fill-opacity:0' ), 'SVG Draw holds its shapes' );

	// ── SaveGuard ────────────────────────────────────────────────────────
	$guarded = Spec::clean_settings( array( Atomic::PROP => weeline_test_prop( array( 'entrance' => array( 'duration' => -5 ) ) ) ) );
	weeline_test_eq( $guarded[ Atomic::PROP ]['value']['entrance']['duration'] ?? null, \Weeline\Spec\Fields::all()['entrance.duration']['min'], 'SaveGuard cleans the V4 prop too' );

	// ── The Motion section in a V4 element's panel ───────────────────────
	$widget  = \Elementor\Plugin::$instance->widgets_manager->get_widget_types( 'e-heading' );
	$element = \Elementor\Plugin::$instance->elements_manager->get_element_types( 'e-div-block' );
	foreach ( array( 'e-heading' => $widget, 'e-div-block' => $element ) as $name => $type ) {
		$sections = json_decode( (string) wp_json_encode( $type ? $type->get_atomic_controls() : array() ), true );
		$motion   = array_values( array_filter( (array) $sections, static fn( $s ) => 'weeline' === ( $s['value']['id'] ?? '' ) ) );
		$notice   = $motion[0]['value']['items'][0]['value'] ?? array();
		weeline_test_ok( 1 === count( $motion ), "{$name}: one Motion section in its panel" );
		weeline_test_eq( $motion[0]['value']['label'] ?? '', 'Weeline Motion', "{$name}: the section is named Weeline Motion (no clash with another plugin's or Elementor's own Motion)" );
		weeline_test_ok( 'notice' === ( $notice['type'] ?? '' ) && Atomic::PROP === ( $notice['bind'] ?? '' ), "{$name}: Elementor's notice, bound to the prop" );
		weeline_test_eq( $notice['props']['buttonUrl'] ?? '', '#' . Atomic::PANEL_LINK, "{$name}: its button is the editor's link to the Motion panel" );
	}
	weeline_test_eq( Atomic::panel_section( array( 'x' ), new \stdClass() ), array( 'x' ), 'an object that is no element keeps its controls' );

	// ── Components (Q-137) ───────────────────────────────────────────────
	weeline_test_eq(
		Atomic::mark( '<a data-interaction-id="c1"><b data-interaction-id="c2"></b></a><a data-interaction-id="c1"><b data-interaction-id="c2"></b></a>', array( array( 'c1', 'h1' ), array( 'c2', 'h2' ), array( 'c1', 'h3' ) ) ),
		'<a data-interaction-id="c1" data-weeline-id="h1"><b data-interaction-id="c2" data-weeline-id="h2"></b></a><a data-interaction-id="c1" data-weeline-id="h3"><b data-interaction-id="c2"></b></a>',
		'mark(): each id goes on the first tag of its interaction id not marked yet, in order'
	);

	if ( ! class_exists( \Elementor\Modules\Components\Components_Repository::class ) ) {
		echo "  skip: this Elementor has no components\n";
	} else {
		$heading   = static fn( string $id, string $title, array $node ) => array(
			'id'         => $id,
			'elType'     => 'widget',
			'widgetType' => 'e-heading',
			'isInner'    => false,
			'elements'   => array(),
			'settings'   => array(
				'title'      => array(
					'$$type' => 'escaped-html',
					'value'  => $title,
				),
				Atomic::PROP => weeline_test_prop( array( 'spec' => 1 ) + $node ),
			),
		);
		$fade_up   = array(
			'entrance' => array(
				'type'   => 'reveal',
				'effect' => 'fade-up',
			),
		);
		$glow      = array(
			'loop' => array(
				'on'     => true,
				'motion' => 'float',
			),
		);
		$lift      = array(
			'interaction' => array(
				'type'   => 'hover',
				'effect' => 'lift',
			),
		);
		$component = ( new \Elementor\Modules\Components\Components_Repository() )->create(
			'Weeline test card ' . wp_rand( 1000, 9999 ),
			array(
				array(
					'id'       => 'ct00001',
					'elType'   => 'e-div-block',
					'isInner'  => false,
					'settings' => array( Atomic::PROP => weeline_test_prop( array( 'spec' => 1 ) + $glow ) ),
					'elements' => array( $heading( 'ct00002', 'Card title', $fade_up ) ),
				),
			),
			'publish',
			'pxtest' . wp_rand( 1000, 9999 )
		);
		$cid       = is_object( $component ) && method_exists( $component, 'get_main_id' ) ? (int) $component->get_main_id() : (int) $component;
		$GLOBALS['weeline_pages'][] = $cid;
		$instance  = static fn( string $id, ?array $node ) => array(
			'id'         => $id,
			'elType'     => 'widget',
			'widgetType' => 'e-component',
			'isInner'    => false,
			'elements'   => array(),
			'settings'   => array(
				'component_instance' => array(
					'$$type' => 'component-instance',
					'value'  => array(
						'component_id' => array(
							'$$type' => 'number',
							'value'  => $cid,
						),
					),
				),
			) + ( $node ? array( Atomic::PROP => weeline_test_prop( array( 'spec' => 1 ) + $node ) ) : array() ),
		);
		$page      = weeline_test_page(
			array(
				array(
					'id'       => 'ci00000',
					'elType'   => 'e-div-block',
					'isInner'  => false,
					'settings' => array(),
					'elements' => array( $instance( 'ci00001', null ), $instance( 'ci00002', $lift ) ),
				),
			)
		);
		$html      = weeline_test_render( $page, $map );

		preg_match_all( '/<[a-z0-9]+\b[^>]*\bdata-interaction-id="(ct0000[12])"[^>]*>/', $html, $tags, PREG_SET_ORDER );
		$ids = array();
		foreach ( $tags as [ $tag, $origin ] ) {
			$ids[] = array( $origin, preg_match( '/\bdata-weeline-id="([^"]+)"/', $tag, $m ) ? $m[1] : '' );
		}
		weeline_test_eq( array_column( $ids, 0 ), array( 'ct00001', 'ct00002', 'ct00001', 'ct00002' ), 'two instances print the component’s elements twice, by their component ids' );
		$own = array_column( $ids, 1 );
		weeline_test_ok( 4 === count( array_filter( $own ) ) && 4 === count( array_unique( $own ) ), 'each element of each instance gets its own data-weeline-id' );

		$key = static fn( int $i ) => Atomic::INSTANCE_KEY . ( $own[ $i ] ?? '' );
		weeline_test_ok( str_contains( $map[ $key( 1 ) ]['data-weeline-motion'] ?? '', 'opacity: 0' ), 'instance 1: its heading plays the component’s Fade Up' );
		weeline_test_ok( str_contains( $map[ $key( 3 ) ]['data-weeline-motion'] ?? '', 'opacity: 0' ), 'instance 2: its heading plays the component’s Fade Up' );
		weeline_test_ok( isset( $map[ $key( 0 ) ]['data-weeline-loop'] ) && ! isset( $map[ $key( 0 ) ]['data-weeline-trigger'] ), 'instance 1 (no motion of its own): its outer element plays the component’s loop' );
		weeline_test_ok( 'hover' === ( $map[ $key( 2 ) ]['data-weeline-trigger'] ?? '' ) && ! isset( $map[ $key( 2 ) ]['data-weeline-loop'] ), 'instance 2 (a hover of its own): its outer element plays that, in place of the component’s' );
		weeline_test_ok( ! isset( $map['ct00001'] ) && ! isset( $map['ct00002'] ) && ! isset( $map['ci00001'] ) && ! isset( $map['ci00002'] ), 'no entry by a shared component id, none for an instance (it prints no element)' );
		weeline_test_ok( str_contains( $html, '.weeline-motion-hold [data-weeline-id="' . $own[1] . '"]{visibility:hidden}' ) && str_contains( $html, '.weeline-motion-hold [data-weeline-id="' . $own[3] . '"]{visibility:hidden}' ), 'each instance’s heading is held by its own id' );
		weeline_test_ok( ! str_contains( $html, '[data-interaction-id="ct00002"]{visibility' ), 'nothing is held by a shared component id' );
	}
} finally {
	foreach ( $GLOBALS['weeline_pages'] as $page ) {
		wp_delete_post( $page, true );
	}
}

echo $GLOBALS['weeline_failed'] ? "\n{$GLOBALS['weeline_failed']} of {$GLOBALS['weeline_ran']} failed\n" : "\nall {$GLOBALS['weeline_ran']} passed\n";
if ( $GLOBALS['weeline_failed'] ) {
	exit( 1 );
}
