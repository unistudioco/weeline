<?php
/**
 * The Motion Library: the online catalogue, and an item's content.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Library;

use Weeline\Admin\ProLink;
use WP_Error;

defined( 'ABSPATH' ) || exit;

/**
 * Reads the Weeline library on api.unistudio.co, which UniStudio runs.
 *
 * It is asked only when someone opens the library in the Elementor editor
 * (Rest\LibraryController calls this, nothing else does): never on a page a
 * visitor sees, never on a schedule. A request says which item is wanted and
 * which Weeline asks, and nothing about the site: WordPress would add the
 * site's address to every request it makes, so the user agent is replaced.
 *
 * The catalogue is kept for KEEP. When the service cannot be reached the last
 * one read is used, and the service is asked again after RETRY.
 *
 * An item's content is a library file, the same as an exported one
 * (assets/src/js/editor/library-file.js): the editor adds it through the same
 * import, which validates it. A Pro item's content is not fetched here:
 * Weeline Pro does that, with its own licence (`weeline_library_pro_item`).
 */
final class Catalogue {

	/**
	 * The service. Only the WEELINE_LIBRARY_SERVER constant (wp-config,
	 * development) replaces it.
	 */
	public const SERVER = 'https://api.unistudio.co/v1/weeline/library';

	/**
	 * Where the catalogue is kept: `next` (when to ask again) and `data`.
	 */
	public const TRANSIENT = 'weeline_library';

	/**
	 * How long a catalogue is used before asking again.
	 */
	public const KEEP = 12 * HOUR_IN_SECONDS;

	/**
	 * How long to wait after the service could not answer.
	 */
	public const RETRY = 15 * MINUTE_IN_SECONDS;

	/**
	 * How long the last catalogue may stand in for the service.
	 */
	private const LAST = 30 * DAY_IN_SECONDS;

	/**
	 * The format of the catalogue, and of an item's file, this Weeline reads.
	 */
	private const FORMAT = 1;

	/**
	 * The most an answer may weigh. A file is 2 MB at most.
	 */
	private const MAX_BYTES = 3 * MB_IN_BYTES;

	/**
	 * What an item's id looks like.
	 */
	public const ID = '[a-z0-9][a-z0-9-]{0,63}';

	/**
	 * The items this Weeline can use, in the library's order.
	 *
	 * @return list<array<string, mixed>>|WP_Error
	 */
	public static function items(): array|WP_Error {
		$all = self::all();

		return is_wp_error( $all ) ? $all : array_values( array_filter( $all, array( self::class, 'runs_here' ) ) );
	}

	/**
	 * What someone can do with the library's Pro items right now.
	 *
	 * @return array{can: bool, link: string, label: string}
	 */
	public static function pro(): array {
		$none = array(
			'can'   => false,
			'link'  => ProLink::url(),
			'label' => '',
		);

		/**
		 * Whether the library's Pro items can be added here. Asked each time the
		 * library opens.
		 *
		 * @param mixed $pro An array. `can`: they can be added
		 *                   (`weeline_library_pro_item` answers). Else `link`:
		 *                   where the lock leads, or '', and `label`: what the
		 *                   lock says.
		 */
		$pro = apply_filters( 'weeline_library_pro', $none );
		$pro = is_array( $pro ) ? $pro : $none;

		return array(
			'can'   => true === ( $pro['can'] ?? false ),
			'link'  => esc_url_raw( is_string( $pro['link'] ?? null ) ? $pro['link'] : '', array( 'https', 'http' ) ),
			'label' => sanitize_text_field( is_string( $pro['label'] ?? null ) ? $pro['label'] : '' ),
		);
	}

	/**
	 * An item's library file.
	 *
	 * @param string $id Item id.
	 * @return object|WP_Error The file, as objects: an empty `{}` in it stays one.
	 */
	public static function content( string $id ): object {
		$items = self::items();

		if ( is_wp_error( $items ) ) {
			return $items;
		}

		$item = array_column( $items, null, 'id' )[ $id ] ?? null;

		if ( null === $item ) {
			return self::gone();
		}

		if ( 'free' !== $item['tier'] ) {
			/**
			 * A Pro item's library file. Weeline Pro answers with the file
			 * (decoded to objects), or with a WP_Error that says why not.
			 *
			 * @param object|null          $file Null: nobody has it.
			 * @param string               $id   Item id.
			 * @param array<string, mixed> $item Its catalogue entry.
			 */
			$file = apply_filters( 'weeline_library_pro_item', null, $id, $item );

			if ( is_wp_error( $file ) ) {
				if ( 'weeline_library_gone' === $file->get_error_code() ) {
					self::forget();
				}

				return $file;
			}

			return null === $file
				? new WP_Error( 'weeline_library_pro', __( 'This item needs Weeline Pro.', 'weeline' ), array( 'status' => 403 ) )
				: self::file( $file, $item );
		}

		$answer = self::get( array( 'id' => $id ) );

		if ( is_wp_error( $answer ) ) {
			if ( 'weeline_library_gone' === $answer->get_error_code() ) {
				// The catalogue kept here is older than the library: read it again next time.
				self::forget();
			}

			return $answer;
		}

		return self::file( $answer->content ?? null, $item );
	}

	/**
	 * Forget the catalogue kept here.
	 */
	public static function forget(): void {
		delete_transient( self::TRANSIENT );
	}

	/**
	 * Every item of the catalogue, from here or from the service.
	 *
	 * @return list<array<string, mixed>>|WP_Error
	 */
	private static function all(): array|WP_Error {
		$kept = get_transient( self::TRANSIENT );
		$kept = is_array( $kept ) && isset( $kept['next'], $kept['server'] ) && self::server() === $kept['server'] ? $kept : null;
		$last = is_array( $kept['data'] ?? null ) ? $kept['data'] : null;

		if ( null !== $kept && time() < (int) $kept['next'] ) {
			return $last ?? self::unreachable();
		}

		$answer = self::get();
		$read   = is_wp_error( $answer ) ? $answer : self::read( $answer );

		if ( is_wp_error( $read ) ) {
			// A newer format is an answer: what was kept is out of date for good.
			$last = 'weeline_library_format' === $read->get_error_code() ? null : $last;
			self::keep( $last, self::RETRY );

			return $last ?? $read;
		}

		// An empty library is about to be filled: ask again soon.
		self::keep( $read, array() === $read ? self::RETRY : self::KEEP );

		return $read;
	}

	/**
	 * Keep a catalogue, or the fact that there is none.
	 *
	 * @param list<array<string, mixed>>|null $data Items.
	 * @param int                             $wait Seconds until the service is asked again.
	 */
	private static function keep( ?array $data, int $wait ): void {
		set_transient(
			self::TRANSIENT,
			array(
				'next'   => time() + $wait,
				'server' => self::server(),
				'data'   => $data,
			),
			null === $data ? $wait : self::LAST
		);
	}

	/**
	 * The service's address: the real one, unless wp-config names another.
	 */
	private static function server(): string {
		$own = defined( 'WEELINE_LIBRARY_SERVER' ) ? constant( 'WEELINE_LIBRARY_SERVER' ) : '';

		return is_string( $own ) && '' !== $own ? $own : self::SERVER;
	}

	/**
	 * Ask the service.
	 *
	 * @param array<string, string> $query What to ask for.
	 * @return object|WP_Error The decoded answer.
	 */
	private static function get( array $query = array() ): object {
		// Development: read what is published to test, before it is live.
		if ( defined( 'WEELINE_LIBRARY_CHANNEL' ) && 'test' === constant( 'WEELINE_LIBRARY_CHANNEL' ) ) {
			$query['channel'] = 'test';
		}

		$response = wp_remote_get(
			add_query_arg( $query, self::server() ),
			array(
				'timeout'             => 10,
				'redirection'         => 0,
				// WordPress's own names the site.
				'user-agent'          => 'Weeline/' . WEELINE_VERSION,
				'limit_response_size' => self::MAX_BYTES,
			)
		);
		// Both read a WP_Error as ''.
		$code   = (int) wp_remote_retrieve_response_code( $response );
		$answer = 200 === $code ? json_decode( wp_remote_retrieve_body( $response ) ) : null;

		if ( 404 === $code && isset( $query['id'] ) ) {
			return self::gone();
		}

		return is_object( $answer ) ? $answer : self::unreachable();
	}

	/**
	 * Read the catalogue's items, leaving out any that cannot be used.
	 *
	 * @param object $answer The service's answer.
	 * @return list<array<string, mixed>>|WP_Error
	 */
	private static function read( object $answer ): array|WP_Error {
		$answer = json_decode( (string) wp_json_encode( $answer ), true );

		if ( ! is_array( $answer ) || ! is_int( $answer['format'] ?? null ) || ! is_array( $answer['items'] ?? null ) ) {
			return self::unreachable();
		}

		if ( self::FORMAT !== $answer['format'] ) {
			return new WP_Error( 'weeline_library_format', __( 'The library needs a newer Weeline. Update Weeline to use it.', 'weeline' ), array( 'status' => 409 ) );
		}

		// Previews come from the service itself, never from another address it names.
		$assets = is_string( $answer['assets'] ?? null ) ? $answer['assets'] : '';
		$assets = wp_parse_url( $assets, PHP_URL_HOST ) === wp_parse_url( self::server(), PHP_URL_HOST ) ? $assets : '';
		$items  = array();

		foreach ( $answer['items'] as $item ) {
			$clean = is_array( $item ) ? self::item( $item, $assets ) : null;

			if ( null !== $clean ) {
				$items[] = $clean;
			}
		}

		return $items;
	}

	/**
	 * One item, cleaned, or null when it is not one.
	 *
	 * @param array<mixed> $item   As answered.
	 * @param string       $assets Where the release's previews are, or '' for none.
	 * @return array<string, mixed>|null
	 */
	private static function item( array $item, string $assets ): ?array {
		$text   = static fn( mixed $value ): string => is_string( $value ) ? sanitize_text_field( $value ) : '';
		$media  = static fn( mixed $path ): string => '' !== $assets && is_string( $path ) && 1 === preg_match( '#^previews/[a-z0-9-]+(\.avatar)?\.[a-z0-9]+$#', $path )
			? esc_url_raw( $assets . '/' . $path, array( 'https', 'http' ) )
			: '';
		$id     = $item['id'] ?? null;
		$needs  = $item['requires']['weeline'] ?? null;
		$author = is_array( $item['author'] ?? null ) ? $item['author'] : array();
		$title  = $text( $item['title'] ?? '' );

		if ( ! is_string( $id ) || 1 !== preg_match( '/^' . self::ID . '$/D', $id )
			|| ! in_array( $item['kind'] ?? '', array( 'motion', 'section' ), true )
			|| ! is_string( $needs ) || '' === $title ) {
			return null;
		}

		return array(
			'id'       => $id,
			'kind'     => $item['kind'],
			'title'    => $title,
			'category' => sanitize_key( $text( $item['category'] ?? '' ) ),
			'tags'     => array_values( array_filter( array_map( 'sanitize_key', array_filter( (array) ( $item['tags'] ?? array() ), 'is_string' ) ) ) ),
			// Anything that is not plainly free is Pro's.
			'tier'     => 'free' === ( $item['tier'] ?? '' ) ? 'free' : 'pro',
			'requires' => $text( $needs ),
			// The kinds of element a motion was made for ('heading', 'text-editor').
			'fits'     => array_values( array_filter( array_map( 'sanitize_key', array_filter( (array) ( $item['fits'] ?? array() ), 'is_string' ) ) ) ),
			'preview'  => $media( $item['preview'] ?? '' ),
			'poster'   => $media( $item['poster'] ?? '' ),
			'author'   => array(
				'name'   => $text( $author['name'] ?? '' ),
				'url'    => is_string( $author['url'] ?? null ) ? esc_url_raw( $author['url'], array( 'https', 'http' ) ) : '',
				// Their picture, the service's own copy of it.
				'avatar' => $media( $item['avatar'] ?? '' ),
			),
		);
	}

	/**
	 * Whether this Weeline is new enough for an item. A beta counts as the
	 * version it is a beta of.
	 *
	 * @param array<string, mixed> $item A cleaned item.
	 */
	private static function runs_here( array $item ): bool {
		return version_compare( (string) preg_replace( '/-.*$/', '', WEELINE_VERSION ), (string) $item['requires'], '>=' );
	}

	/**
	 * Check that a file is the library file its entry promises, and holds no
	 * code. What else is in it is validated when it is added to the page.
	 *
	 * @param mixed                $file What was answered.
	 * @param array<string, mixed> $item Its catalogue entry.
	 * @return object|WP_Error
	 */
	private static function file( mixed $file, array $item ): object {
		return is_object( $file ) && 'library' === ( $file->weeline ?? '' ) && ( $file->kind ?? '' ) === $item['kind'] && ! self::runs_code( $file )
			? $file
			: self::unreachable();
	}

	/**
	 * Whether anything in a file would run. The service refuses such items; this
	 * is the site's own look, since an administrator's page keeps any HTML.
	 *
	 * @param mixed $value The file, or a value in it.
	 */
	private static function runs_code( mixed $value ): bool {
		if ( is_string( $value ) ) {
			return 1 === preg_match( '#<\s*(script|iframe|object|embed)\b|<[^>]*[\s/"\']on[a-z]+\s*=|(^|["\'=(])\s*(javascript|vbscript):#i', html_entity_decode( $value, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
		}

		if ( is_object( $value ) && in_array( $value->widgetType ?? '', array( 'html', 'shortcode' ), true ) ) { // phpcs:ignore WordPress.NamingConventions.ValidVariableName.UsedPropertyNotSnakeCase -- Elementor's own name.
			return true;
		}

		foreach ( is_object( $value ) || is_array( $value ) ? (array) $value : array() as $inner ) {
			if ( self::runs_code( $inner ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * The service gave no answer that can be used.
	 */
	private static function unreachable(): WP_Error {
		return new WP_Error( 'weeline_library_unreachable', __( 'The library could not be reached. Try again in a few minutes.', 'weeline' ), array( 'status' => 502 ) );
	}

	/**
	 * The library does not have the item (any more).
	 */
	private static function gone(): WP_Error {
		return new WP_Error( 'weeline_library_gone', __( 'This item is no longer in the library.', 'weeline' ), array( 'status' => 404 ) );
	}
}
