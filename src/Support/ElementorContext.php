<?php
/**
 * Elementor context helper — detects the editor/preview canvas.
 *
 * @package Weeline
 */

declare( strict_types=1 );

namespace Weeline\Support;

defined( 'ABSPATH' ) || exit;

/**
 * Single source of truth for "are we rendering inside the Elementor editor
 * canvas iframe" checks (the edited document AND templates a theme or another
 * plugin injects, previewed on another document's canvas).
 *
 * @api Used by Weeline Pro; keep the signature (a change is a breaking change, announced in the changelog).
 */
final class ElementorContext {

	/**
	 * Whether the current render is inside the Elementor editor canvas iframe.
	 *
	 * True for the edited document (is_edit_mode) AND for theme-injected sections
	 * rendered into another document's preview (is_preview_mode) — e.g. the
	 * header/footer shown while editing a page. False on the real frontend and on
	 * WordPress's own `?preview=true` tab, so callers can safely gate editor-only
	 * behaviour (static widget markup, editor overlays) without leaking to the
	 * live site.
	 */
	public static function is_editor_canvas(): bool {
		if ( ! class_exists( '\Elementor\Plugin' ) ) {
			return false;
		}

		// Elementor assigns its editor and preview components in
		// Plugin::init() and then fires `elementor/init`; before that they do
		// not exist yet.
		if ( did_action( 'elementor/init' ) ) {
			$plugin = \Elementor\Plugin::instance();

			if ( $plugin->editor->is_edit_mode() ) {
				return true;
			}

			if ( $plugin->preview->is_preview_mode() ) {
				return true;
			}
		}

		// Preview::is_preview_mode() compares the post being RENDERED against
		// the one being previewed, so it turns false the moment a different
		// document renders inside the canvas — a template, the header, the
		// footer. That is precisely the case this
		// helper's contract promises to cover, and the two checks above cannot
		// see it. The request itself is what says "this is the canvas",
		// whatever document happens to be rendering at the time.
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- reading Elementor's own canvas marker, not acting on input.
		if ( isset( $_GET['elementor-preview'] ) ) {
			return true;
		}

		return self::is_editor_ajax();
	}

	/**
	 * Whether this request is one of the editor's own AJAX round-trips — the
	 * re-render of a widget after its settings change, a picked section, a
	 * pasted element — as opposed to a page load.
	 *
	 * Those requests carry no `elementor-preview` query arg, and Elementor's
	 * `is_edit_mode()` does not recognise `action=elementor_ajax`, so every check
	 * above answers "no" for them. The markup they return is inserted straight
	 * into the canvas, so a widget that took the frontend branch there put its
	 * live `x-data` into a document where Elementor's own Alpine tries to run it:
	 * an "Undefined variable" error once per re-render.
	 *
	 * `editor_post_id` is what Elementor's own ajax layer sends with every editor
	 * request (it uses it to switch to the document being edited), and the
	 * capability check keeps a visitor from ever being treated as an editor.
	 */
	private static function is_editor_ajax(): bool {
		if ( ! wp_doing_ajax() || ! current_user_can( 'edit_posts' ) ) {
			return false;
		}

		// Reads Elementor's own request markers to pick a render mode; nothing is written
		// and Elementor nonce-checks its own handler.
		// phpcs:disable WordPress.Security.NonceVerification.Recommended
		$action = isset( $_REQUEST['action'] ) ? sanitize_key( wp_unslash( $_REQUEST['action'] ) ) : '';

		return 'elementor_ajax' === $action && isset( $_REQUEST['editor_post_id'] );
		// phpcs:enable WordPress.Security.NonceVerification.Recommended
	}
}
