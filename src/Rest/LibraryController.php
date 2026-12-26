<?php
/**
 * The Motion Library for the Elementor editor.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Rest;

use Weeline\Library\Catalogue;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

defined( 'ABSPATH' ) || exit;

/**
 * GET `weeline/v1/library` (the items) and `weeline/v1/library/<id>` (one
 * item's library file), for people who can edit posts.
 *
 * These two routes are the only thing in Weeline that asks the online library
 * (Library\Catalogue), so it is asked only when someone opens it.
 */
final class LibraryController {

	/**
	 * Register hooks.
	 */
	public static function register(): void {
		add_action( 'rest_api_init', array( new self(), 'register_routes' ) );
	}

	/**
	 * Register the routes.
	 */
	public function register_routes(): void {
		register_rest_route(
			SettingsController::NAMESPACE,
			'/library',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'items' ),
				'permission_callback' => array( $this, 'can_edit' ),
			)
		);
		register_rest_route(
			SettingsController::NAMESPACE,
			'/library/(?P<id>' . Catalogue::ID . ')',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'content' ),
				'permission_callback' => array( $this, 'can_edit' ),
			)
		);
	}

	/**
	 * Permission callback: someone who can edit posts. 401 when signed out (or
	 * the nonce is missing), 403 for anyone else.
	 */
	public function can_edit(): bool|WP_Error {
		if ( ! is_user_logged_in() ) {
			return new WP_Error( 'weeline_signed_out', __( 'Sign in to use the library.', 'weeline' ), array( 'status' => 401 ) );
		}

		if ( ! current_user_can( 'edit_posts' ) ) {
			return new WP_Error( 'weeline_forbidden', __( 'Only people who can edit posts can use the library.', 'weeline' ), array( 'status' => 403 ) );
		}

		return true;
	}

	/**
	 * The items this Weeline can use, and what can be done with the Pro ones.
	 */
	public function items(): WP_REST_Response|WP_Error {
		$items = Catalogue::items();

		return is_wp_error( $items ) ? $items : new WP_REST_Response(
			array(
				'items' => $items,
				'pro'   => Catalogue::pro(),
			)
		);
	}

	/**
	 * One item's library file.
	 *
	 * @param WP_REST_Request $request The request.
	 * @phpstan-param WP_REST_Request<array<string, mixed>> $request
	 */
	public function content( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		$file = Catalogue::content( (string) $request->get_param( 'id' ) );

		return is_wp_error( $file ) ? $file : new WP_REST_Response( array( 'content' => $file ) );
	}
}
