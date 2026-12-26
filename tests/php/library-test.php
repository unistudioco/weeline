<?php
/**
 * Motion Library tests (Library\Catalogue, Rest\LibraryController): run by
 * tests/php/run.sh inside the dev site's WordPress. Never shipped (/tests is
 * in .distignore).
 *
 * No request leaves the machine: `pre_http_request` answers for the service,
 * and refuses anything else.
 *
 *   - what is sent: the address, the version, nothing about the site;
 *   - the catalogue: cleaned, filtered by version, kept 12 hours;
 *   - the service down: the last catalogue is used, asked again after 15 minutes;
 *   - an item's file: as published, `{}` still `{}`; the wrong thing refused;
 *   - a Pro item: never fetched here; Weeline Pro's filter answers;
 *   - the routes: 401 signed out, 403 for a subscriber, 200 for a contributor;
 *   - nothing is asked for on a page or in wp-admin; uninstall forgets the copy.
 *
 * @package Weeline
 */

use Weeline\Install\Uninstaller;
use Weeline\Library\Catalogue;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;
$GLOBALS['weeline_asked']  = array();
$GLOBALS['weeline_answer'] = array( 200, '' );

/**
 * Check something.
 *
 * @param string $what   What it is.
 * @param bool   $ok     Whether it holds.
 * @param mixed  $detail Shown when it does not.
 */
function weeline_lib_ok( string $what, bool $ok, $detail = '' ): void {
	++$GLOBALS['weeline_ran'];

	if ( ! $ok ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: " . wp_json_encode( $detail ) . "\n";
	}
}

/**
 * GET a library route as the current user.
 *
 * @param string $path After /weeline/v1/library.
 * @return WP_REST_Response
 */
function weeline_lib_get( string $path = '' ): WP_REST_Response {
	rest_get_server();

	return rest_ensure_response( rest_do_request( new WP_REST_Request( 'GET', '/weeline/v1/library' . $path ) ) );
}

/**
 * Set the service's next answers.
 *
 * @param int   $code HTTP status; 0 for no answer at all.
 * @param mixed $body Encoded unless it is text.
 */
function weeline_lib_answer( int $code, $body = '' ): void {
	$GLOBALS['weeline_answer'] = array( $code, is_string( $body ) ? $body : wp_json_encode( $body ) );
}

/**
 * How many requests there were since last asked.
 */
function weeline_lib_asked(): int {
	$count                    = count( $GLOBALS['weeline_asked'] );
	$GLOBALS['weeline_asked'] = array();

	return $count;
}

/**
 * Let the kept catalogue's time run out.
 */
function weeline_lib_age(): void {
	$kept         = get_transient( Catalogue::TRANSIENT );
	$kept['next'] = time() - 1;
	set_transient( Catalogue::TRANSIENT, $kept, HOUR_IN_SECONDS );
}

add_filter(
	'pre_http_request',
	static function ( $pre, $args, $url ) {
		if ( 0 !== strpos( $url, Catalogue::SERVER ) ) {
			return new WP_Error( 'test', 'No other request may be made.' );
		}

		$GLOBALS['weeline_asked'][] = array( $url, $args );
		$GLOBALS['weeline_last']    = array( $url, $args );
		list( $code, $body )        = $GLOBALS['weeline_answer'];

		return 0 === $code ? new WP_Error( 'http_request_failed', 'timed out' ) : array(
			'headers'  => array(),
			'body'     => $body,
			'response' => array(
				'code'    => $code,
				'message' => '',
			),
			'cookies'  => array(),
			'filename' => null,
		);
	},
	10,
	3
);

$item      = static fn( string $id, array $more = array() ): array => array_merge(
	array(
		'id'       => $id,
		'kind'     => 'motion',
		'title'    => 'Hero reveal',
		'category' => 'hero',
		'tags'     => array( 'text' ),
		'tier'     => 'free',
		'requires' => array(
			'weeline' => '1.1.0',
			'pro'     => false,
		),
		'preview'  => 'previews/' . $id . '.mp4',
		'poster'   => '',
		'avatar'   => 'previews/' . $id . '.avatar.png',
		'fits'     => array( 'heading', 'text-editor' ),
		'author'   => array(
			'name' => 'UniStudio',
			'url'  => 'https://unistudio.co',
		),
	),
	$more
);
$catalogue = array(
	'format'  => 1,
	'release' => '20261225-101500',
	'assets'  => 'https://api.unistudio.co/library-assets/weeline/20261225-101500',
	'items'   => array(
		$item( 'hero' ),
		$item( 'cards', array( 'kind' => 'section' ) ),
		$item( 'pinned', array( 'tier' => 'pro' ) ),
		$item( 'odd-tier', array( 'tier' => 'gold' ) ),
		$item( 'future', array( 'requires' => array( 'weeline' => '99.0.0' ) ) ),
		$item( '../bad' ),
		$item( 'no-kind', array( 'kind' => 'page' ) ),
		$item( 'no-title', array( 'title' => '' ) ),
		$item( 'no-version', array( 'requires' => array() ) ),
		'not an item',
		$item(
			'dirty',
			array(
				'title'   => '<b>Dirty</b><script>alert(1)</script>',
				'preview' => '../../secret.mp4',
				'poster'  => 'javascript:alert(1)',
				'avatar'  => 'https://elsewhere.test/a.png',
				'fits'    => array( 'Heading<b>', array( 'x' ), '' ),
				'tags'    => array( 'Ok', array( 'x' ), '' ),
				'author'  => array(
					'name' => '<i>A</i>',
					'url'  => 'javascript:alert(1)',
				),
			)
		),
	),
);
$file      = '{"weeline":"library","format":1,"kind":"motion","title":"T","motion":{"spec":1,"empty":{},"list":[]}}';

$original = get_transient( Catalogue::TRANSIENT );
$users    = array();
foreach ( array( 'subscriber', 'contributor' ) as $weeline_role ) {
	$users[ $weeline_role ] = wp_insert_user(
		array(
			'user_login' => 'weeline_lib_' . $weeline_role . wp_rand(),
			'user_pass'  => wp_generate_password(),
			'role'       => $weeline_role,
		)
	);
}
Catalogue::forget();

// ── the routes ──────────────────────────────────────────────────────────────
wp_set_current_user( 0 );
weeline_lib_ok( 'signed out: 401', 401 === weeline_lib_get()->get_status() && 401 === weeline_lib_get( '/hero' )->get_status() );
wp_set_current_user( $users['subscriber'] );
weeline_lib_ok( 'a subscriber: 403', 403 === weeline_lib_get()->get_status() && 403 === weeline_lib_get( '/hero' )->get_status() );
weeline_lib_ok( 'and the service was not asked', 0 === weeline_lib_asked() );
wp_set_current_user( $users['contributor'] );
weeline_lib_answer( 200, $catalogue );
$got   = weeline_lib_get();
$items = array_column( $got->get_data()['items'] ?? array(), null, 'id' );
weeline_lib_ok( 'a contributor: 200, the usable items in order', 200 === $got->get_status() && array( 'hero', 'cards', 'pinned', 'odd-tier', 'dirty' ) === array_keys( $items ), array_keys( $items ) );

// ── what is sent ────────────────────────────────────────────────────────────
list( $url, $args ) = $GLOBALS['weeline_last'];
$sent               = $url . wp_json_encode( array_diff_key( $args, array( '_redirection' => 1 ) ) );
// A site set to the test release (WEELINE_LIBRARY_CHANNEL) asks for it by name; nothing else may be added.
$channel = defined( 'WEELINE_LIBRARY_CHANNEL' ) && 'test' === constant( 'WEELINE_LIBRARY_CHANNEL' ) ? array( 'channel' => 'test' ) : array();
weeline_lib_ok( 'the address is the service\'s, with nothing added', add_query_arg( $channel, Catalogue::SERVER ) === $url, $url );
weeline_lib_ok( 'the user agent is Weeline and its version', 'Weeline/' . WEELINE_VERSION === $args['user-agent'], $args['user-agent'] );
weeline_lib_ok( 'nothing names the site', false === strpos( str_replace( '\/', '/', $sent ), (string) wp_parse_url( home_url(), PHP_URL_HOST ) ), $sent );
weeline_lib_ok( 'no redirect is followed, no cookie or body sent', 0 === $args['redirection'] && array() === $args['cookies'] && empty( $args['body'] ), $args );

// ── an entry ────────────────────────────────────────────────────────────────
weeline_lib_ok( 'a preview has its whole address', 'https://api.unistudio.co/library-assets/weeline/20261225-101500/previews/hero.mp4' === $items['hero']['preview'] && '' === $items['hero']['poster'], $items['hero'] );
weeline_lib_ok( 'what it fits, and its author\'s picture', array( 'heading', 'text-editor' ) === $items['hero']['fits'] && 'https://api.unistudio.co/library-assets/weeline/20261225-101500/previews/hero.avatar.png' === $items['hero']['author']['avatar'], $items['hero'] );
weeline_lib_ok( 'a tier nobody knows is Pro\'s', 'pro' === $items['odd-tier']['tier'] );
$dirty = $items['dirty'];
weeline_lib_ok( 'text is plain and links are links', 'Dirty' === $dirty['title'] && '' === $dirty['preview'] && '' === $dirty['poster'] && array( 'ok' ) === $dirty['tags'] && 'A' === $dirty['author']['name'] && '' === $dirty['author']['url'] && '' === $dirty['author']['avatar'] && array( 'headingb' ) === $dirty['fits'], $dirty );

// ── kept ────────────────────────────────────────────────────────────────────
weeline_lib_asked();
weeline_lib_get();
weeline_lib_ok( 'opened again: not asked again', 0 === weeline_lib_asked() );
$kept = get_transient( Catalogue::TRANSIENT );
weeline_lib_ok( 'kept for 12 hours', abs( $kept['next'] - time() - 12 * HOUR_IN_SECONDS ) < 10, $kept['next'] - time() );

foreach ( array(
	'no answer'         => array( 0, '' ),
	'a 503'             => array( 503, $catalogue ),
	'a 429'             => array( 429, array( 'error' => 'rate_limited' ) ),
	'a redirect'        => array( 302, '' ),
	'a page, not JSON'  => array( 200, '<html></html>' ),
	'JSON, no list'     => array( 200, array( 'format' => 1 ) ),
) as $weeline_case => $weeline_with ) {
	weeline_lib_age();
	weeline_lib_answer( ...$weeline_with );
	$got = weeline_lib_get();
	weeline_lib_ok( "$weeline_case: the last catalogue is used", 200 === $got->get_status() && 5 === count( $got->get_data()['items'] ), $got->get_data() );
	weeline_lib_asked();
	weeline_lib_get();
	$kept = get_transient( Catalogue::TRANSIENT );
	weeline_lib_ok( "$weeline_case: asked again after 15 minutes, not before", 0 === weeline_lib_asked() && abs( $kept['next'] - time() - 15 * MINUTE_IN_SECONDS ) < 10, $kept['next'] - time() );
}

Catalogue::forget();
weeline_lib_answer( 0 );
$got = weeline_lib_get();
weeline_lib_ok( 'down and nothing kept: a 502 in plain words', 502 === $got->get_status() && 'weeline_library_unreachable' === $got->get_data()['code'], $got->get_data() );
weeline_lib_asked();
weeline_lib_get();
weeline_lib_ok( 'and it is not asked on every open', 0 === weeline_lib_asked() );

Catalogue::forget();
weeline_lib_answer( 200, array_merge( $catalogue, array( 'format' => 2 ) ) );
$got = weeline_lib_get();
weeline_lib_ok( 'a newer format: says to update', 409 === $got->get_status() && 'weeline_library_format' === $got->get_data()['code'], $got->get_data() );

Catalogue::forget();
weeline_lib_answer(
	200,
	array(
		'format'  => 1,
		'release' => '',
		'assets'  => '',
		'items'   => array(),
	)
);
weeline_lib_ok( 'nothing published yet: an empty list, no error', array() === weeline_lib_get()->get_data()['items'] );
$kept = get_transient( Catalogue::TRANSIENT );
weeline_lib_ok( 'and asked again after 15 minutes, not 12 hours', abs( $kept['next'] - time() - 15 * MINUTE_IN_SECONDS ) < 10, $kept['next'] - time() );
weeline_lib_age();
weeline_lib_answer( 200, $catalogue );
weeline_lib_ok( 'published since: its items are there', 5 === count( weeline_lib_get()->get_data()['items'] ) );
Catalogue::forget();

// ── an item's file ──────────────────────────────────────────────────────────
Catalogue::forget();
weeline_lib_answer( 200, $catalogue );
weeline_lib_get();
weeline_lib_answer( 200, '{"licensed":true,"release":"20261225-101500","content":' . $file . '}' );
$got = weeline_lib_get( '/hero' );
weeline_lib_ok( 'an item\'s file, exactly as published', 200 === $got->get_status() && wp_json_encode( $got->get_data()['content'] ) === $file, $got->get_data() );
weeline_lib_ok( 'asked for by its id', add_query_arg( array( 'id' => 'hero' ) + $channel, Catalogue::SERVER ) === $GLOBALS['weeline_last'][0], $GLOBALS['weeline_last'][0] );
weeline_lib_ok( 'a motion where a section was promised: refused', 502 === weeline_lib_get( '/cards' )->get_status() );

foreach ( array( 'something else' => '{"licensed":true,"content":{"hello":1}}', 'no content' => '{"licensed":false,"content":null}' ) as $weeline_case => $weeline_with ) {
	weeline_lib_answer( 200, $weeline_with );
	weeline_lib_ok( "$weeline_case: refused", 502 === weeline_lib_get( '/hero' )->get_status() );
}

// ── nothing in it runs ──────────────────────────────────────────────────────
foreach ( array(
	'an HTML widget'     => array( 'widgetType' => 'html' ),
	'a script'           => array( 'title' => 'Hi <script src=x>' ),
	'an event attribute' => array( 'title' => '<b onclick="x()">Hi</b>' ),
	'a hidden script'    => array( 'title' => '&lt;img src=x onerror=x()&gt;' ),
	'a script link'      => array( 'link' => array( 'url' => 'javascript:x()' ) ),
) as $weeline_case => $weeline_with ) {
	weeline_lib_answer( 200, (string) wp_json_encode( array( 'content' => array_merge( json_decode( $file, true ), array( 'deep' => array( array( 'settings' => $weeline_with ) + $weeline_with ) ) ) ) ) );
	weeline_lib_ok( "$weeline_case inside a file: refused", 502 === weeline_lib_get( '/hero' )->get_status() );
}
weeline_lib_answer( 200, (string) wp_json_encode( array( 'content' => array_merge( json_decode( $file, true ), array( 'title' => 'About JavaScript: once on <b>one</b> page' ) ) ) ) );
weeline_lib_ok( 'words about scripts are only words', 200 === weeline_lib_get( '/hero' )->get_status() );

weeline_lib_asked();
weeline_lib_ok( 'an item not in the catalogue, or too new: 404, not asked for', 404 === weeline_lib_get( '/nope' )->get_status() && 404 === weeline_lib_get( '/future' )->get_status() && 0 === weeline_lib_asked() );

// ── pictures from elsewhere ─────────────────────────────────────────────────
Catalogue::forget();
weeline_lib_answer( 200, array_merge( $catalogue, array( 'assets' => 'https://elsewhere.test/library-assets' ) ) );
$weeline_away = array_column( weeline_lib_get()->get_data()['items'], null, 'id' )['hero'];
weeline_lib_ok( 'a catalogue that keeps its pictures on another server: shown without them', '' === $weeline_away['preview'] && '' === $weeline_away['author']['avatar'], $weeline_away );
Catalogue::forget();
weeline_lib_answer( 200, $catalogue );
weeline_lib_get();
weeline_lib_asked();

// ── a Pro item ──────────────────────────────────────────────────────────────
$got = weeline_lib_get( '/pinned' );
weeline_lib_ok( 'a Pro item: says it needs Pro, and the service is not asked', 403 === $got->get_status() && 'weeline_library_pro' === $got->get_data()['code'] && 0 === weeline_lib_asked(), $got->get_data() );
$weeline_pro = static fn( $none, $id, $entry ) => 'pinned' === $id && 'pro' === $entry['tier'] ? json_decode( $file ) : $none;
add_filter( 'weeline_library_pro_item', $weeline_pro, 10, 3 );
$got = weeline_lib_get( '/pinned' );
weeline_lib_ok( 'with Pro\'s answer: its file', 200 === $got->get_status() && wp_json_encode( $got->get_data()['content'] ) === $file, $got->get_data() );
weeline_lib_answer( 200, '{"licensed":true,"content":' . $file . '}' );
weeline_lib_get( '/hero' );
remove_filter( 'weeline_library_pro_item', $weeline_pro );
$weeline_no = static fn() => new WP_Error( 'lapsed', 'The licence ended.', array( 'status' => 403 ) );
add_filter( 'weeline_library_pro_item', $weeline_no );
weeline_lib_ok( 'Pro\'s own reason is passed on', 'lapsed' === ( weeline_lib_get( '/pinned' )->get_data()['code'] ?? '' ) );
remove_filter( 'weeline_library_pro_item', $weeline_no );

$weeline_gone = static fn() => new WP_Error( 'weeline_library_gone', 'Gone.', array( 'status' => 404 ) );
add_filter( 'weeline_library_pro_item', $weeline_gone );
weeline_lib_get( '/pinned' );
remove_filter( 'weeline_library_pro_item', $weeline_gone );
weeline_lib_ok( 'a Pro item taken away since: the catalogue is read again next time', false === get_transient( Catalogue::TRANSIENT ) );
weeline_lib_answer( 200, $catalogue );
$got = weeline_lib_get()->get_data()['pro'];
weeline_lib_ok( 'without Pro: its items cannot be added, and the lock leads to Pro\'s page', array( 'can' => false, 'link' => Weeline\Admin\ProLink::url(), 'label' => '' ) === $got, $got );
$weeline_can = static fn() => array( 'can' => 1, 'link' => 'javascript:alert(1)', 'label' => '<b>Renew</b>' );
add_filter( 'weeline_library_pro', $weeline_can );
$got = weeline_lib_get()->get_data()['pro'];
weeline_lib_ok( 'what Pro says is cleaned, and only `true` unlocks', array( 'can' => false, 'link' => '', 'label' => 'Renew' ) === $got, $got );
remove_filter( 'weeline_library_pro', $weeline_can );

// ── gone from the library ───────────────────────────────────────────────────
weeline_lib_answer( 404, '{"content":null}' );
$got = weeline_lib_get( '/hero' );
weeline_lib_ok( 'an item taken away since: 404, and the catalogue is read again next time', 404 === $got->get_status() && 'weeline_library_gone' === $got->get_data()['code'] && false === get_transient( Catalogue::TRANSIENT ), $got->get_data() );

// ── never on its own ────────────────────────────────────────────────────────
weeline_lib_asked();
do_action( 'wp_enqueue_scripts' );
do_action( 'admin_init' );
Weeline\Elementor\EditorAssets::config();
weeline_lib_ok( 'a page, wp-admin and the editor\'s config ask for nothing', 0 === weeline_lib_asked() );

weeline_lib_answer( 200, $catalogue );
weeline_lib_get();
$weeline_forget = new ReflectionMethod( Uninstaller::class, 'site' );
$weeline_forget->setAccessible( true );
$weeline_keep = static fn( $value ) => is_array( $value ) ? array_merge( $value, array( 'delete_data' => false ) ) : array( 'delete_data' => false );
add_filter( 'option_' . Weeline\Settings::OPTION, $weeline_keep );
$weeline_forget->invoke( null );
remove_filter( 'option_' . Weeline\Settings::OPTION, $weeline_keep );
weeline_lib_ok( 'uninstall forgets the catalogue, whatever "Delete data" says', false === get_transient( Catalogue::TRANSIENT ) );

// ── put back ────────────────────────────────────────────────────────────────
wp_set_current_user( 0 );
array_map( 'wp_delete_user', $users );
Catalogue::forget();
if ( false !== $original ) {
	set_transient( Catalogue::TRANSIENT, $original, 30 * DAY_IN_SECONDS );
}

echo "Library: {$GLOBALS['weeline_ran']} checks, {$GLOBALS['weeline_failed']} failed\n";

if ( $GLOBALS['weeline_failed'] > 0 ) {
	exit( 1 );
}
