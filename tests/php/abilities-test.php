<?php
/**
 * Agent abilities tests (Weeline\Agent, Q-104): run by tests/php/run.sh
 * inside the dev site's WordPress. Never shipped (/tests is in .distignore).
 * Skipped when the site has no Abilities API (WordPress before 6.9).
 *
 *   - the six abilities and their category are registered; offered to
 *     outside agents (REST, MCP, Elementor's MCP server) only with the
 *     setting on, which is off by default;
 *   - refused without the right to edit (signed out, a subscriber, a page
 *     the user may not edit), and for a page not built with Elementor;
 *   - describe: a small index (rules, parts with their switches, names), the
 *     fields of the parts asked for, Pro off;
 *   - get → set → get round trip on a classic Container (a Timeline and its
 *     children) and on V4 elements; merge mode; issues for a child outside
 *     the element, a field the element lacks, a Pro part with Pro off; a bad
 *     Spec refused; dry_run saves nothing;
 *   - remove one part, or all; an unknown part is refused;
 *   - a live page is changed in its draft only; the draft is what is read;
 *   - the write waits while someone else has unsaved changes in the editor;
 *   - through the Abilities API, the Spec as JSON text.
 *
 * Makes pages and deletes them; puts the setting back.
 *
 * @package Weeline
 */

use Weeline\Agent\Abilities;
use Weeline\Agent\MotionService;
use Weeline\Elementor\Atomic\Module as Atomic;
use Weeline\Settings;
use Weeline\Spec\Fields;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;

/**
 * Check one thing.
 *
 * @param bool   $ok   Whether it holds.
 * @param string $what What it is.
 * @param mixed  $got  Shown when it fails.
 */
function weeline_ab_ok( bool $ok, string $what, $got = null ): void {
	++$GLOBALS['weeline_ran'];
	if ( ! $ok ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what" . ( null === $got ? '' : ': ' . wp_json_encode( $got ) ) . "\n";
	}
}

/**
 * An Elementor page holding these elements, saved through Elementor.
 *
 * @param array<int, mixed> $elements The elements.
 * @param string            $status   Its status.
 */
function weeline_ab_page( array $elements, string $status = 'draft' ): int {
	$id = (int) wp_insert_post(
		array(
			'post_title'  => 'Weeline abilities test',
			'post_status' => $status,
			'post_type'   => 'page',
		)
	);
	update_post_meta( $id, '_elementor_edit_mode', 'builder' );
	$GLOBALS['weeline_pages'][] = $id;
	\Elementor\Plugin::$instance->documents->get( $id, false )->save( array( 'elements' => $elements ) );

	// Published an hour ago: Elementor takes a draft (autosave) only when it
	// is newer than the page, to the second.
	if ( 'publish' === $status ) {
		global $wpdb;
		$wpdb->update( // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- a test page.
			$wpdb->posts,
			array(
				'post_modified'     => get_date_from_gmt( gmdate( 'Y-m-d H:i:s', time() - HOUR_IN_SECONDS ) ),
				'post_modified_gmt' => gmdate( 'Y-m-d H:i:s', time() - HOUR_IN_SECONDS ),
			),
			array( 'ID' => $id )
		);
		clean_post_cache( $id );
	}

	return $id;
}

/**
 * An element's stored settings, read from the database.
 *
 * @param int    $post_id A post (or an autosave).
 * @param string $id      Element id.
 * @return array<string, mixed>|null
 */
function weeline_ab_stored( int $post_id, string $id ): ?array {
	$find = static function ( $elements ) use ( &$find, $id ) {
		foreach ( is_array( $elements ) ? $elements : array() as $element ) {
			if ( ( $element['id'] ?? '' ) === $id ) {
				return is_array( $element['settings'] ?? null ) ? $element['settings'] : array();
			}
			$inner = $find( $element['elements'] ?? array() );
			if ( null !== $inner ) {
				return $inner;
			}
		}
		return null;
	};

	return $find( json_decode( (string) get_post_meta( $post_id, '_elementor_data', true ), true ) );
}

/**
 * A classic widget.
 *
 * @param string               $id       Its id.
 * @param string               $widget   Its widget.
 * @param array<string, mixed> $settings Its settings.
 * @return array<string, mixed>
 */
function weeline_ab_widget( string $id, string $widget, array $settings ): array {
	return array(
		'id'         => $id,
		'elType'     => 'widget',
		'widgetType' => $widget,
		'settings'   => $settings,
		'elements'   => array(),
	);
}

$GLOBALS['weeline_pages'] = array();
$weeline_setting          = Settings::all();
$weeline_saved            = get_option( Settings::OPTION, null );

if ( ! function_exists( 'wp_register_ability' ) ) {
	echo "  skip: this WordPress has no Abilities API\n\nall 0 passed\n";
	return;
}

try {
	wp_set_current_user( 1 );

	// ── Registered, offered only when switched on ────────────────────────
	$names = array( 'weeline/describe', 'weeline/get-page-motion', 'weeline/get-motion', 'weeline/set-motion', 'weeline/remove-motion', 'weeline/preview-link' );
	weeline_ab_ok( Abilities::names() === $names, 'the six abilities', Abilities::names() );
	foreach ( $names as $name ) {
		weeline_ab_ok( wp_get_ability( $name ) instanceof WP_Ability, "$name is registered" );
	}
	weeline_ab_ok( function_exists( 'wp_has_ability_category' ) ? wp_has_ability_category( 'weeline' ) : true, 'the weeline category is registered' );
	weeline_ab_ok( false === Settings::defaults()['agent_abilities'], 'the setting is off by default' );

	// Abilities register once a request: the definitions show what the next request registers.
	update_option( Settings::OPTION, array( 'agent_abilities' => false ) + $weeline_setting );
	$meta = Abilities::definitions()['weeline/set-motion']['meta'];
	weeline_ab_ok( false === $meta['mcp']['public'] && false === $meta['show_in_rest'], 'off: not offered to MCP or REST', $meta );
	weeline_ab_ok( array( 'mcp-adapter/discover-abilities' ) === Abilities::default_server( array( 'tools' => array( 'mcp-adapter/discover-abilities' ) ) )['tools'], 'off: not on the MCP Adapter’s default server' );
	weeline_ab_ok( array() === Abilities::elementor_server( array() ), 'off: not on Elementor’s MCP server' );

	update_option( Settings::OPTION, array( 'agent_abilities' => true ) + $weeline_setting );
	$defs = Abilities::definitions();
	$meta = $defs['weeline/set-motion']['meta'];
	weeline_ab_ok( true === $meta['mcp']['public'] && true === $meta['show_in_rest'] && 'tool' === $meta['mcp']['type'], 'on: offered to MCP and REST', $meta );
	weeline_ab_ok( true === $meta['annotations']['idempotent'] && false === $meta['annotations']['readonly'] && false === $meta['annotations']['destructive'], 'set-motion: writes, idempotent, not destructive', $meta['annotations'] );
	weeline_ab_ok( true === $defs['weeline/remove-motion']['meta']['annotations']['destructive'] && true === $defs['weeline/get-motion']['meta']['annotations']['readonly'], 'remove-motion is destructive, get-motion read-only' );
	weeline_ab_ok( array_merge( array( 'mcp-adapter/discover-abilities' ), $names ) === Abilities::default_server( array( 'tools' => array( 'mcp-adapter/discover-abilities' ) ) )['tools'], 'on: listed on the MCP Adapter’s default server' );
	weeline_ab_ok( array_merge( array( 'elementor/x' ), $names ) === Abilities::elementor_server( array( 'elementor/x' ) ), 'on: listed on Elementor’s MCP server' );

	// ── describe ─────────────────────────────────────────────────────────
	$described = MotionService::describe();
	$by_part   = array_column( $described['parts'], null, 'part' );
	weeline_ab_ok( ! isset( $described['fields'] ) && strlen( (string) wp_json_encode( $described ) ) < 12000, 'describe: no input is a small index, no fields', strlen( (string) wp_json_encode( $described ) ) );
	weeline_ab_ok( array( 'entrance', 'timeline', 'loop', 'interaction', 'mouse', 'scroll', 'draw' ) === array_slice( array_column( $described['parts'], 'part' ), 0, 7 ), 'describe: the parts', array_column( $described['parts'], 'part' ) );
	weeline_ab_ok( 'entrance.type' === ( $by_part['entrance']['switch']['path'] ?? '' ) && 'interaction.type' === ( $by_part['interaction']['switch']['path'] ?? '' ) && true === ( $by_part['loop']['switch']['set'] ?? null ) && in_array( 'mouse.tilt.on', array_column( $by_part['mouse']['switches'] ?? array(), 'path' ), true ), 'describe: each part with the switch that turns it on', $by_part );
	weeline_ab_ok( in_array( 'fade-up', $described['effects'], true ) && in_array( 'lift', $described['interactions'], true ) && in_array( 'smooth', $described['easings'], true ), 'describe: the vocabulary, by name' );
	weeline_ab_ok( false === $described['pro_active'] && 1 === $described['spec'] && array() !== $described['rules'], 'describe: Pro off, Spec 1, the rules' );
	$detail = MotionService::describe( array( 'interaction', 'nope' ) );
	$paths  = array_column( $detail['fields'], 'path' );
	weeline_ab_ok( in_array( 'interaction.type', $paths, true ) && in_array( 'interaction.effect', $paths, true ) && array() === array_filter( $paths, static fn( $p ) => ! str_starts_with( $p, 'interaction.' ) ), 'describe ["interaction"]: that part\'s fields only', $paths );
	weeline_ab_ok( ! isset( $detail['fields'][0]['key'] ) && isset( $detail['interactions']['lift']['to'] ) && array( 'nope' ) === ( $detail['unknown_parts'] ?? null ), 'describe ["interaction"]: no setting keys, the hover effects in full, an unknown part reported', $detail['unknown_parts'] ?? null );
	$via = wp_get_ability( 'weeline/describe' )->execute( array() );
	weeline_ab_ok( is_array( $via ) && isset( $via['parts'], $via['effects'], $via['easings'] ), 'describe through the Abilities API, with {} as input', is_wp_error( $via ) ? $via->get_error_message() : null );
	$via = wp_get_ability( 'weeline/describe' )->execute( array( 'parts' => array( 'entrance' ) ) );
	weeline_ab_ok( is_array( $via ) && in_array( 'entrance.effect', array_column( $via['fields'] ?? array(), 'path' ), true ), 'describe through the Abilities API, with parts', is_wp_error( $via ) ? $via->get_error_message() : null );

	// ── A classic section: Timeline + children ───────────────────────────
	$page = weeline_ab_page(
		array(
			array(
				'id'       => 'ab00c01',
				'elType'   => 'container',
				'settings' => array( '_title' => 'Hero' ),
				'elements' => array(
					weeline_ab_widget( 'ab00h01', 'heading', array( 'title' => 'Quiet <b>software</b> for loud weeks' ) ),
					weeline_ab_widget( 'ab00t01', 'text-editor', array( 'editor' => '<p>Plan, ship and hand off.</p>' ) ),
					weeline_ab_widget(
						'ab00b01',
						'button',
						array(
							'text'            => 'Start free',
							'weeline_loop_on' => 'yes',
							'weeline_loop'    => 'pulse',
						)
					),
				),
			),
			array(
				'id'       => 'ab00c02',
				'elType'   => 'container',
				'settings' => array(),
				'elements' => array( weeline_ab_widget( 'ab00h02', 'heading', array( 'title' => 'Elsewhere' ) ) ),
			),
		)
	);

	$listed = MotionService::page( $page );
	$hero   = $listed['elements'][0] ?? array();
	weeline_ab_ok( 'ab00c01' === ( $hero['id'] ?? '' ) && 'Hero' === ( $hero['name'] ?? '' ) && 'container' === ( $hero['type'] ?? '' ) && false === ( $hero['v4'] ?? null ) && ! isset( $hero['motion'] ), 'page: the container, its name, no motion', $hero );
	$h1 = $hero['children'][0] ?? array();
	weeline_ab_ok( 'heading' === ( $h1['type'] ?? '' ) && 'Quiet software for loud weeks' === ( $h1['text'] ?? '' ), 'page: a heading with its text, markup taken out', $h1 );
	$bt = $hero['children'][2] ?? array();
	weeline_ab_ok( true === ( $bt['motion']['loop']['on'] ?? null ) && 'pulse' === ( $bt['motion']['loop']['motion'] ?? '' ), 'page: an element’s motion as a Spec node', $bt );
	weeline_ab_ok( 'draft' === $listed['status'] && 'page' === $listed['editing'] && false === $listed['truncated'], 'page: a draft, read as it is' );

	$spec = array(
		'spec'     => 1,
		'entrance' => array( 'type' => 'timeline' ),
		'timeline' => array( 'trigger' => 'visible' ),
		'children' => array(
			array(
				'element'  => 'ab00h01',
				'entrance' => array(
					'type'     => 'reveal',
					'effect'   => 'fade-up',
					'at'       => 0,
					'duration' => 0.8,
					'ease'     => 'smooth',
				),
			),
			array(
				'element'  => 'ab00t01',
				'entrance' => array(
					'type'   => 'reveal',
					'effect' => 'fade-up',
					'at'     => 0.3,
				),
			),
		),
	);

	$dry = MotionService::set( $page, 'ab00c01', $spec, array( 'dry_run' => true ) );
	weeline_ab_ok( is_array( $dry ) && false === $dry['saved'] && array( 'ab00c01', 'ab00h01', 'ab00t01' ) === $dry['changed'] && 'timeline' === ( $dry['spec']['entrance']['type'] ?? '' ), 'dry_run: says what would change', $dry );
	weeline_ab_ok( ! isset( weeline_ab_stored( $page, 'ab00c01' )['weeline_type'] ), 'dry_run: nothing saved' );

	$set = MotionService::set( $page, 'ab00c01', $spec );
	weeline_ab_ok(
		is_array( $set ) && true === $set['saved'] && array() === $set['issues'] && array(
			'spec'    => 1,
			'element' => 'ab00c01',
		) === $set['previous'],
		'set: saved, no issues, previous = no motion',
		$set
	);
	$stored = weeline_ab_stored( $page, 'ab00c01' );
	weeline_ab_ok( 'timeline' === ( $stored['weeline_type'] ?? '' ) && 'Hero' === ( $stored['_title'] ?? '' ), 'set: stored as the Timeline’s settings, its other settings kept', $stored );
	$child = weeline_ab_stored( $page, 'ab00t01' );
	weeline_ab_ok( 'reveal' === ( $child['weeline_type'] ?? '' ) && '<p>Plan, ship and hand off.</p>' === ( $child['editor'] ?? '' ), 'set: a child gets its entrance, its content kept', $child );
	// A Spec leaves out what is at its default (fade-up, 0.8 s): the same motion.
	$got  = MotionService::get( $page, 'ab00c01' );
	$kids = array_column( $got['children'] ?? array(), null, 'element' );
	weeline_ab_ok( 'timeline' === ( $got['entrance']['type'] ?? '' ) && 'smooth' === ( $kids['ab00h01']['entrance']['ease'] ?? '' ) && 0.3 === ( $kids['ab00t01']['entrance']['at'] ?? null ) && 'pulse' === ( $kids['ab00b01']['loop']['motion'] ?? '' ), 'get: the Timeline, its children (the loop inside it too)', $got );
	$entrance = MotionService::describe( array( 'entrance' ) )['fields'];
	weeline_ab_ok( 'fade-up' === ( $entrance[ array_search( 'entrance.effect', array_column( $entrance, 'path' ), true ) ]['default'] ?? '' ), 'fade-up is the default effect, so it is left out' );
	$back = MotionService::set( $page, 'ab00c01', $got );
	weeline_ab_ok( is_array( $back ) && array() === $back['changed'] && wp_json_encode( $back['spec'] ) === wp_json_encode( $got ), 'get → set → get: writing what was read changes nothing (classic)', $back );
	weeline_ab_ok( 'pulse' === ( weeline_ab_stored( $page, 'ab00b01' )['weeline_loop'] ?? '' ), 'an element inside the Timeline the Spec does not name keeps its motion' );

	$again = MotionService::set( $page, 'ab00c01', $spec );
	weeline_ab_ok( is_array( $again ) && array() === $again['changed'] && false === $again['saved'], 'the same Spec again changes nothing', $again );

	$merge = MotionService::set(
		$page,
		'ab00h01',
		array( 'entrance' => array( 'duration' => 1.4 ) ),
		array( 'mode' => 'merge' )
	);
	$h1s   = weeline_ab_stored( $page, 'ab00h01' );
	weeline_ab_ok( is_array( $merge ) && 1.4 === ( $merge['spec']['entrance']['duration'] ?? null ) && 'smooth' === ( $merge['spec']['entrance']['ease'] ?? '' ) && 'reveal' === ( $h1s['weeline_type'] ?? '' ), 'merge: only the duration changes, the ease stays', $merge['spec'] ?? $merge );

	$issues = MotionService::set(
		$page,
		'ab00c01',
		array(
			'entrance' => array( 'type' => 'timeline' ),
			'zzcursor' => array( 'on' => true ),
			'children' => array(
				array(
					'element'  => 'ab00h02',
					'entrance' => array( 'type' => 'reveal' ),
				),
			),
		),
		array(
			'mode'    => 'merge',
			'dry_run' => true,
		)
	);
	$codes  = is_array( $issues ) ? array_column( $issues['issues'], 'code', 'path' ) : array();
	weeline_ab_ok( 'not-found' === ( $codes['children.0.element'] ?? '' ) && 'unclaimed' === ( $codes['zzcursor'] ?? '' ), 'issues: a child outside the element, a part nobody reads (a Pro part with Pro off)', $codes );
	weeline_ab_ok( is_wp_error( MotionService::set( $page, 'ab00c01', 'not a spec' ) ), 'a value that is not a Spec is refused' );
	weeline_ab_ok( 'weeline_no_element' === MotionService::get( $page, 'zz00000' )->get_error_code(), 'an element not on the page: a clear error' );

	$clamped = MotionService::set(
		$page,
		'ab00h02',
		array(
			'entrance' => array(
				'type'     => 'reveal',
				'effect'   => 'fade-up',
				'duration' => 999,
			),
		),
		array( 'dry_run' => true )
	);
	$codes   = is_array( $clamped ) ? array_column( $clamped['issues'], 'code', 'path' ) : array();
	weeline_ab_ok( 'clamped' === ( $codes['entrance.duration'] ?? '' ) && Fields::all()['entrance.duration']['max'] === ( $clamped['spec']['entrance']['duration'] ?? null ), 'a value out of range is brought into range and reported', $clamped );
	weeline_ab_ok( ! in_array( 'off', $codes, true ), 'an entrance with a type: no off issue', $codes );

	// A part given settings but left switched off is saved, does not play, and says so.
	$typeless = MotionService::set( $page, 'ab00h02', array( 'entrance' => array( 'effect' => 'blur-in' ) ), array( 'dry_run' => true ) );
	$codes    = is_array( $typeless ) ? array_column( $typeless['issues'], 'code', 'path' ) : array();
	weeline_ab_ok( 'off' === ( $codes['entrance.type'] ?? '' ), 'an entrance with no type: reported off at entrance.type', $typeless );
	$hover = MotionService::set( $page, 'ab00h02', array( 'interaction' => array( 'effect' => 'lift' ) ), array( 'dry_run' => true ) );
	$codes = is_array( $hover ) ? array_column( $hover['issues'], 'code', 'path' ) : array();
	weeline_ab_ok( array( 'interaction.type' => 'off' ) === $codes, 'a hover effect with no interaction type: reported off at interaction.type, nothing else', $codes );
	$loop  = MotionService::set( $page, 'ab00h02', array( 'loop' => array( 'motion' => 'pulse' ) ), array( 'dry_run' => true ) );
	$codes = is_array( $loop ) ? array_column( $loop['issues'], 'code', 'path' ) : array();
	weeline_ab_ok( 'off' === ( $codes['loop.on'] ?? '' ), 'a loop motion with the loop off: reported off at loop.on', $codes );
	$on = MotionService::set(
		$page,
		'ab00h02',
		array(
			'interaction' => array(
				'type'   => 'hover',
				'effect' => 'lift',
			),
			'loop'        => array(
				'on'     => true,
				'motion' => 'pulse',
			),
		),
		array( 'dry_run' => true )
	);
	weeline_ab_ok( is_array( $on ) && array() === $on['issues'], 'switched on: no issue', $on );
	$typeless = MotionService::set(
		$page,
		'ab00c02',
		array(
			'entrance' => array( 'type' => 'timeline' ),
			'children' => array(
				array(
					'element'  => 'ab00h02',
					'entrance' => array( 'effect' => 'blur-in' ),
				),
			),
		),
		array( 'dry_run' => true )
	);
	$codes    = is_array( $typeless ) ? array_column( $typeless['issues'], 'code', 'path' ) : array();
	weeline_ab_ok( 'off' === ( $codes['children.0.entrance.type'] ?? '' ) && ! isset( $codes['entrance.type'] ), 'a child with no type: reported at its own path', $codes );

	// ── remove ───────────────────────────────────────────────────────────
	$removed = MotionService::remove( $page, 'ab00b01', array( 'loop' ) );
	weeline_ab_ok( is_array( $removed ) && true === $removed['saved'] && ! isset( $removed['spec']['loop'] ) && true === ( $removed['previous']['loop']['on'] ?? null ), 'remove a part: gone, previous has it', $removed );
	weeline_ab_ok( 'weeline_unknown_part' === MotionService::remove( $page, 'ab00b01', array( 'sparkles' ) )->get_error_code(), 'remove: an unknown part is refused' );
	$all = MotionService::remove( $page, 'ab00c01' );
	weeline_ab_ok(
		is_array( $all ) && array(
			'spec'    => 1,
			'element' => 'ab00c01',
		) === $all['spec'] && 'reveal' === ( weeline_ab_stored( $page, 'ab00t01' )['weeline_type'] ?? '' ),
		'remove all: the Timeline is gone, its children keep theirs',
		$all['spec'] ?? $all
	);

	// ── V4 ───────────────────────────────────────────────────────────────
	if ( Atomic::is_supported() ) {
		$v4    = weeline_ab_page(
			array(
				array(
					'id'       => 'ab04f01',
					'elType'   => 'e-flexbox',
					'settings' => array(),
					'elements' => array(
						array(
							'id'         => 'ab04h01',
							'elType'     => 'widget',
							'widgetType' => 'e-heading',
							'settings'   => array(
								'title' => array(
									'$$type' => 'escaped-html',
									'value'  => 'Hello V4',
								),
							),
							'elements'   => array(),
						),
					),
				),
			)
		);
		$vlist = MotionService::page( $v4 );
		weeline_ab_ok( true === ( $vlist['elements'][0]['v4'] ?? null ) && 'e-heading' === ( $vlist['elements'][0]['children'][0]['type'] ?? '' ) && 'Hello V4' === ( $vlist['elements'][0]['children'][0]['text'] ?? '' ), 'page: V4 elements, their text', $vlist['elements'] ?? $vlist );

		$vspec = array(
			'spec'     => 1,
			'entrance' => array( 'type' => 'timeline' ),
			'children' => array(
				array(
					'element'  => 'ab04h01',
					'entrance' => array(
						'type'   => 'reveal',
						'effect' => 'blur-in',
						'at'     => 0.2,
					),
				),
			),
		);
		$vset  = MotionService::set( $v4, 'ab04f01', $vspec );
		$prop  = weeline_ab_stored( $v4, 'ab04h01' )[ Atomic::PROP ] ?? null;
		weeline_ab_ok( is_array( $vset ) && true === $vset['saved'] && array() === $vset['issues'], 'V4: set saved, no issues', $vset );
		weeline_ab_ok( Atomic::PROP_TYPE === ( $prop['$$type'] ?? '' ) && 'blur-in' === ( $prop['value']['entrance']['effect'] ?? '' ) && 'Hello V4' === ( weeline_ab_stored( $v4, 'ab04h01' )['title']['value'] ?? '' ), 'V4: stored as the weeline prop, the title kept', $prop );
		$vgot  = MotionService::get( $v4, 'ab04f01' );
		$vback = MotionService::set( $v4, 'ab04f01', $vgot );
		weeline_ab_ok( 'timeline' === ( $vgot['entrance']['type'] ?? '' ) && 'blur-in' === ( $vgot['children'][0]['entrance']['effect'] ?? '' ) && 0.2 === ( $vgot['children'][0]['entrance']['at'] ?? null ), 'V4: get reads the Timeline and its child', $vgot );
		weeline_ab_ok( is_array( $vback ) && array() === $vback['changed'], 'get → set → get: writing what was read changes nothing (V4)', $vback );
		$vrem = MotionService::remove( $v4, 'ab04h01' );
		weeline_ab_ok( is_array( $vrem ) && ! isset( weeline_ab_stored( $v4, 'ab04h01' )[ Atomic::PROP ] ), 'V4: remove all takes the prop away', weeline_ab_stored( $v4, 'ab04h01' ) );
	}

	// ── A live page: the draft only ──────────────────────────────────────
	$live = weeline_ab_page(
		array(
			array(
				'id'       => 'ab0lc01',
				'elType'   => 'container',
				'settings' => array(),
				'elements' => array( weeline_ab_widget( 'ab0lh01', 'heading', array( 'title' => 'Live' ) ) ),
			),
		),
		'publish'
	);
	$lset = MotionService::set(
		$live,
		'ab0lh01',
		array(
			'entrance' => array(
				'type'   => 'reveal',
				'effect' => 'fade-up',
			),
		)
	);
	weeline_ab_ok( is_array( $lset ) && true === $lset['saved'] && true === $lset['live'] && str_contains( $lset['note'], 'draft' ), 'live: saved, and says the live page is unchanged', $lset );
	weeline_ab_ok( 'publish' === get_post_status( $live ) && ! isset( weeline_ab_stored( $live, 'ab0lh01' )['weeline_type'] ), 'live: the published page is untouched' );
	$autosave = wp_get_post_autosave( $live, get_current_user_id() );
	weeline_ab_ok( $autosave && 'reveal' === ( weeline_ab_stored( $autosave->ID, 'ab0lh01' )['weeline_type'] ?? '' ), 'live: the change is in the draft (autosave)' );
	$lget  = MotionService::get( $live, 'ab0lh01' );
	$lpage = MotionService::page( $live );
	weeline_ab_ok( 'reveal' === ( $lget['entrance']['type'] ?? '' ) && 'draft' === $lpage['editing'], 'live: reads come from the draft', $lget );

	// The preview shows the draft, not the live page's cached HTML. The live
	// page is rendered (and cached) first, as a visitor would; then the link
	// is opened as Elementor's public preview handler opens it.
	if ( 'disable' !== get_option( 'elementor_element_cache_ttl', '' ) ) {
		$handler = null;
		foreach ( $GLOBALS['wp_filter']['parse_request']->callbacks ?? array() as $callbacks ) {
			foreach ( $callbacks as $callback ) {
				if ( is_array( $callback['function'] ) && is_a( $callback['function'][0], '\\Elementor\\Modules\\Mcp\\Preview\\Public_Preview_Handler' ) ) {
					$handler = $callback['function'][0];
				}
			}
		}

		if ( null !== $handler ) {
			\Elementor\Plugin::$instance->frontend->get_builder_content( $live, false );
			weeline_ab_ok( ! empty( get_post_meta( $live, '_elementor_element_cache', true ) ), 'live: the live page has an element cache (as after a visit)' );

			$llink = MotionService::preview_link( $live );
			parse_str( (string) wp_parse_url( is_array( $llink ) ? $llink['url'] : '', PHP_URL_QUERY ), $query );
			$_GET['elementor_preview_token'] = (string) ( $query['elementor_preview_token'] ?? '' );
			$handler->maybe_activate( new WP() );
			$shown = \Elementor\Plugin::$instance->frontend->get_builder_content( $live, false );
			unset( $_GET['elementor_preview_token'] );
			remove_all_filters( 'posts_results' );
			remove_filter( 'get_post_metadata', array( $handler, 'filter_post_metadata' ) );
			weeline_ab_ok( 'public-preview' === ( $llink['kind'] ?? '' ) && str_contains( (string) $shown, 'data-weeline-motion' ), 'live: the preview link shows the draft’s motion, not the live page’s cache' );
		}
	}

	// ── Someone else's unsaved changes in the editor ─────────────────────
	$other = (int) wp_insert_user(
		array(
			'user_login' => 'weeline_ab_editor_' . wp_rand(),
			'user_pass'  => wp_generate_password(),
			'role'       => 'editor',
		)
	);
	update_post_meta( $page, '_edit_lock', time() . ':' . $other );
	$sync = '\\Elementor\\Modules\\Mcp\\Utils\\Editor_Sync_State';
	if ( class_exists( $sync ) && method_exists( $sync, 'set_editor_unsaved' ) ) {
		$sync::set_editor_unsaved( $page );
	}
	$wait = MotionService::set( $page, 'ab00h02', array( 'entrance' => array( 'type' => 'reveal' ) ) );
	weeline_ab_ok( is_wp_error( $wait ) && 409 === ( $wait->get_error_data()['status'] ?? 0 ), 'the write waits while another person has unsaved changes open', is_wp_error( $wait ) ? $wait->get_error_code() : $wait );
	delete_post_meta( $page, '_edit_lock' );
	if ( class_exists( $sync ) && method_exists( $sync, 'clear_editor_unsaved' ) ) {
		$sync::clear_editor_unsaved( $page );
	}

	// ── Rights ───────────────────────────────────────────────────────────
	wp_set_current_user( $other );
	$mine                       = (int) wp_insert_post(
		array(
			'post_title'  => 'Weeline abilities: admin only',
			'post_status' => 'private',
			'post_type'   => 'post',
			'post_author' => 1,
		)
	);
	$GLOBALS['weeline_pages'][] = $mine;
	wp_set_current_user( 0 );
	weeline_ab_ok( is_wp_error( wp_get_ability( 'weeline/get-page-motion' )->execute( array( 'post_id' => $page ) ) ), 'signed out: refused' );
	$subscriber = (int) wp_insert_user(
		array(
			'user_login' => 'weeline_ab_sub_' . wp_rand(),
			'user_pass'  => wp_generate_password(),
			'role'       => 'subscriber',
		)
	);
	wp_set_current_user( $subscriber );
	weeline_ab_ok( is_wp_error( wp_get_ability( 'weeline/describe' )->execute( array() ) ), 'a subscriber: refused' );
	$contributor = (int) wp_insert_user(
		array(
			'user_login' => 'weeline_ab_con_' . wp_rand(),
			'user_pass'  => wp_generate_password(),
			'role'       => 'contributor',
		)
	);
	wp_set_current_user( $contributor );
	weeline_ab_ok( 'weeline_cannot_edit' === MotionService::set( $page, 'ab00h02', array( 'entrance' => array( 'type' => 'reveal' ) ) )->get_error_code(), 'a contributor, on someone else’s page: refused' );
	wp_set_current_user( 1 );
	weeline_ab_ok( 'weeline_not_elementor' === MotionService::page( $mine )->get_error_code(), 'a post not built with Elementor: refused' );
	foreach ( array( $other, $subscriber, $contributor ) as $user ) {
		require_once ABSPATH . 'wp-admin/includes/user.php';
		wp_delete_user( $user );
	}

	// ── Through the Abilities API ────────────────────────────────────────
	$api = wp_get_ability( 'weeline/set-motion' )->execute(
		array(
			'post_id'    => $page,
			'element_id' => 'ab00h02',
			'spec'       => '{"entrance":{"type":"reveal","effect":"blur-in"}}',
			'dry_run'    => true,
		)
	);
	weeline_ab_ok( is_array( $api ) && 'blur-in' === ( $api['spec']['entrance']['effect'] ?? '' ) && false === $api['saved'], 'set-motion through the API, the Spec as JSON text', is_wp_error( $api ) ? $api->get_error_message() : $api );
	$bad = wp_get_ability( 'weeline/get-motion' )->execute(
		array(
			'post_id'    => $page,
			'element_id' => 'not an id!',
		)
	);
	weeline_ab_ok( is_wp_error( $bad ), 'get-motion: an element id that is not one is refused by the schema' );
	$link = wp_get_ability( 'weeline/preview-link' )->execute( array( 'post_id' => $page ) );
	weeline_ab_ok( is_array( $link ) && '' !== $link['url'] && str_contains( $link['edit_url'], 'action=elementor' ), 'preview-link: a link and the editor’s address', $link );
} finally {
	if ( null === $weeline_saved ) {
		delete_option( Settings::OPTION );
	} else {
		update_option( Settings::OPTION, $weeline_saved );
	}
	foreach ( $GLOBALS['weeline_pages'] as $id ) {
		wp_delete_post( $id, true );
	}
}

echo $GLOBALS['weeline_failed'] ? "\n{$GLOBALS['weeline_failed']} of {$GLOBALS['weeline_ran']} failed\n" : "\nall {$GLOBALS['weeline_ran']} passed\n";
if ( $GLOBALS['weeline_failed'] ) {
	exit( 1 );
}
