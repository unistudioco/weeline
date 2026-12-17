<?php
/**
 * Settings API for the wp-admin settings screen.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Rest;

use Weeline\Admin\Menu;
use Weeline\Settings;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

defined( 'ABSPATH' ) || exit;

/**
 * GET and POST (or PUT) `weeline/v1/settings`, administrators only.
 *
 * The request carries settings by name (`{ "smooth_scroll": true, … }`). Each
 * one is checked by its Settings::schema() row: numbers are clamped, anything
 * that cannot be used is a 400 that stores nothing, and names the schema does
 * not know are ignored. Keys that are not sent keep their stored value: only a
 * boolean the client sends is changed, so the screen always sends every toggle
 * explicitly (an unchecked box is `false`, never a missing key).
 *
 * WordPress's REST cookie authentication requires the `wp_rest` nonce
 * (X-WP-Nonce); without it the request runs as a visitor and the permission
 * callback refuses it.
 */
final class SettingsController {

	/**
	 * The route namespace.
	 */
	public const NAMESPACE = 'weeline/v1';

	/**
	 * Register hooks.
	 */
	public static function register(): void {
		add_action( 'rest_api_init', array( new self(), 'register_routes' ) );
	}

	/**
	 * Register the route.
	 */
	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE,
			'/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'show' ),
					'permission_callback' => array( $this, 'can_manage' ),
				),
				array(
					'methods'             => 'POST, PUT',
					'callback'            => array( $this, 'save' ),
					'permission_callback' => array( $this, 'can_manage' ),
					'args'                => $this->args(),
				),
			)
		);
	}

	/**
	 * Permission callback: an administrator (`manage_options`). 401 when signed
	 * out (or the nonce is missing), 403 for anyone else.
	 */
	public function can_manage(): bool|WP_Error {
		if ( ! is_user_logged_in() ) {
			return new WP_Error( 'weeline_signed_out', __( 'Sign in to change Weeline’s settings.', 'weeline' ), array( 'status' => 401 ) );
		}

		if ( ! current_user_can( Menu::CAPABILITY ) ) {
			return new WP_Error( 'weeline_forbidden', __( 'Only an administrator can change Weeline’s settings.', 'weeline' ), array( 'status' => 403 ) );
		}

		return true;
	}

	/**
	 * The argument schema: one entry per setting, straight from the settings
	 * schema, with its own validation and cleaning.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private function args(): array {
		$args = array();

		foreach ( Settings::schema() as $key => $rule ) {
			$args[ $key ] = array(
				'type'              => match ( $rule['type'] ) {
					'bool'         => 'boolean',
					'int'          => 'integer',
					'int_or_empty' => array( 'integer', 'string' ),
					default        => 'string',
				},
				'required'          => false,
				// WordPress's own check would reject an out-of-range number, which
				// Settings::clean() clamps; its answers replace the built-in ones.
				'validate_callback' => static function ( $value ) use ( $key ) {
					$clean = Settings::clean( $key, $value );

					if ( is_wp_error( $clean ) ) {
						$clean->add_data( array( 'status' => 400 ) );
					}

					return is_wp_error( $clean ) ? $clean : true;
				},
				'sanitize_callback' => static function ( $value ) use ( $key ) {
					return Settings::clean( $key, $value );
				},
			);
		}

		return $args;
	}

	/**
	 * Every setting.
	 */
	public function show(): WP_REST_Response {
		return new WP_REST_Response( Settings::all() );
	}

	/**
	 * Save the sent settings (all or some) and return every setting.
	 *
	 * @param WP_REST_Request $request Request.
	 * @phpstan-param WP_REST_Request<array<string, mixed>> $request
	 */
	public function save( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		$clean = array();

		foreach ( array_keys( Settings::schema() ) as $key ) {
			if ( $request->has_param( $key ) ) {
				// Already validated and cleaned by the argument schema.
				$clean[ $key ] = $request->get_param( $key );
			}
		}

		if ( array() === $clean ) {
			return new WP_Error( 'weeline_no_settings', __( 'No settings were sent.', 'weeline' ), array( 'status' => 400 ) );
		}

		$before = Settings::all();
		$stored = get_option( Settings::OPTION, array() );

		update_option( Settings::OPTION, array_merge( is_array( $stored ) ? $stored : array(), $clean ) );

		$after = Settings::all();

		/**
		 * Fires after an administrator saves Weeline's settings.
		 *
		 * @param array<string, mixed> $after  Every setting after the save.
		 * @param array<string, mixed> $before Every setting before it.
		 */
		do_action( 'weeline_settings_saved', $after, $before );

		return new WP_REST_Response( $after );
	}
}
