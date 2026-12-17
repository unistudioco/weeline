<?php
/**
 * `weeline_resolve`'s fourth argument (N-10a): run by tests/php/run.sh
 * inside the dev site's WordPress. Never shipped (/tests is in .distignore).
 *
 *   - a callback registered for four arguments gets { resolved, media,
 *     container }: the same conflict rule Conflicts::resolve() gives, the
 *     media query the element's own attributes carry (after
 *     `weeline_media_query`), and whether it is a Container;
 *   - a callback registered for three arguments still runs as before.
 *
 * @package Weeline
 */

use Weeline\Elementor\Conflicts;
use Weeline\Elementor\Module;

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
function weeline_ctx_eq( $actual, $expected, string $what ): void {
	++$GLOBALS['weeline_ran'];

	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );

	if ( $a !== $e ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: expected $e, got $a\n";
	}
}

/**
 * Render one element's attributes, as Elementor would before it prints it.
 *
 * @param array<string, mixed> $settings Display settings.
 * @param string               $name     The element's name.
 * @return array<string, string> What it wrote on its wrapper.
 */
function weeline_ctx_render( array $settings, string $name = 'heading' ): array {
	$element = new class( $settings, $name ) {
		/** @var array<string, string> */
		public array $written = array();

		/**
		 * @param array<string, mixed> $settings Display settings.
		 * @param string               $name     Name.
		 */
		public function __construct( private array $settings, private string $name ) {}

		/** Settings. */
		public function get_settings_for_display(): array {
			return $this->settings;
		}

		/** Name. */
		public function get_name(): string {
			return $this->name;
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

	Module::apply_attributes( $element );

	return $element->written;
}

$weeline_seen = array();
$weeline_four = static function ( array $attrs, array $settings, $element, array $context ) use ( &$weeline_seen ): array {
	$weeline_seen[] = $context;
	return $attrs;
};
$weeline_three = static function ( array $attrs, array $settings, $element ): array {
	$attrs['data-weeline-probe-three'] = 'yes';
	return $attrs;
};

add_filter( 'weeline_resolve', $weeline_four, 10, 4 );
add_filter( 'weeline_resolve', $weeline_three, 10, 3 );

// An Entrance that a pin partly holds, off on mobile.
$weeline_settings = array(
	'weeline_type'       => 'reveal',
	'weeline_effect'     => 'fade-up',
	'weeline_sticky'     => 'yes',
	'weeline_mobile_off' => 'yes',
);

$weeline_written = weeline_ctx_render( $weeline_settings );
$weeline_context = $weeline_seen[0] ?? array();

weeline_ctx_eq( array_keys( $weeline_context ), array( 'resolved', 'media', 'container' ), 'the fourth argument has resolved, media and container' );
weeline_ctx_eq( $weeline_context['resolved'] ?? null, ( new Conflicts() )->resolve( $weeline_settings, false ), 'resolved is the conflict rule' );
weeline_ctx_eq( $weeline_context['resolved']['skip']['entrance'] ?? null, array( 'y' ), 'the pin takes the entrance’s rise (y), which the extension can see' );
weeline_ctx_eq( '' !== ( $weeline_context['media'] ?? '' ) && str_contains( $weeline_written['data-weeline-motion'] ?? '', "media: '" . $weeline_context['media'] . "'" ), true, 'media is the query the element’s own attribute carries' );
weeline_ctx_eq( $weeline_context['container'] ?? null, false, 'a widget is not a Container' );
weeline_ctx_eq( $weeline_written['data-weeline-probe-three'] ?? null, 'yes', 'a three-argument callback still runs' );

// The media query after `weeline_media_query`, and a Container.
$weeline_query = static fn(): string => '(min-width: 1200px)';
add_filter( 'weeline_media_query', $weeline_query );
$weeline_seen = array();
weeline_ctx_render( array( 'weeline_type' => 'reveal' ), 'container' );
remove_filter( 'weeline_media_query', $weeline_query );

weeline_ctx_eq( $weeline_seen[0]['media'] ?? null, '(min-width: 1200px)', 'media follows weeline_media_query' );
weeline_ctx_eq( $weeline_seen[0]['container'] ?? null, true, 'a Container says so' );

// No motion at all: still called, with an empty query.
$weeline_seen = array();
weeline_ctx_render( array() );
weeline_ctx_eq( array( $weeline_seen[0]['media'] ?? null, $weeline_seen[0]['resolved']['pin'] ?? null ), array( '', '' ), 'an element without motion: no query, no pin' );

remove_filter( 'weeline_resolve', $weeline_four, 10 );
remove_filter( 'weeline_resolve', $weeline_three, 10 );

printf( "Resolve context: %d checks, %d failed\n", (int) $GLOBALS['weeline_ran'], (int) $GLOBALS['weeline_failed'] );

if ( $GLOBALS['weeline_failed'] > 0 ) {
	exit( 1 );
}
