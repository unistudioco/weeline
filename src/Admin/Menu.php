<?php
/**
 * The Weeline menu in wp-admin.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Admin;

defined( 'ABSPATH' ) || exit;

/**
 * A top-level "Weeline" item, below WordPress's own, that opens Settings
 * (the same pattern as UniStudio's other plugins). The screen itself is SettingsPage; it adds
 * the "Settings" sub-item, so the first entry under Weeline is labelled.
 *
 * Only administrators see it: `manage_options`.
 */
final class Menu {

	/**
	 * The capability that sees the menu and changes the settings.
	 */
	public const CAPABILITY = 'manage_options';

	/**
	 * The menu icon: assets/images/weeline-menu.svg (the Weeline tile with the
	 * loop cut out, one colour) as a base64 data URI, so no file is fetched.
	 * WordPress repaints a data-URI icon's `fill` for the admin colour scheme,
	 * hover and the current item, so it fits every scheme a user picks.
	 * Keep it in step with that file.
	 */
	public const ICON = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMTYgMEMyMS42MDA1IDAgMjQuNDAwOSAtOS4xMDkzMWUtMDUgMjYuNTQgMS4wODk4NEMyOC40MjE2IDIuMDQ4NTcgMjkuOTUxNCAzLjU3ODQgMzAuOTEwMiA1LjQ1OTk2QzMyLjAwMDEgNy41OTkwOCAzMiAxMC4zOTk1IDMyIDE2QzMyIDE2LjEyMzEgMzEuOTk5IDE2LjI0NDggMzEuOTk5IDE2LjM2NTJDMzAuOTEzMyAxNS41ODYgMjkuNTIzOCAxNC43NDE4IDI3Ljg3ODkgMTQuMDcyM0MyNy42MzcgMTIuMDE1OCAyNi44NTQ3IDEwLjE0NjIgMjUuNjE3MiA4LjcwNTA4QzIzLjg3NjkgNi42NzEyNSAyMS4zNjUyIDUuNTk5NzIgMTguMzUxNiA1LjU5OTYxQzEyLjMyNjEgNS41OTk2MSA4LjQxNjA1IDEwLjk3NjcgOC4yNTI5MyAxMS4yMDUxQzguMDQ0MyAxMS40OTYzIDcuOTU5MzggMTEuODU4NCA4LjAxNzU4IDEyLjIxMTlDOC4wNzU5MSAxMi41NjU2IDguMjczMSAxMi44ODIgOC41NjQ0NSAxMy4wOTA4QzguODU1NjggMTMuMjk5NSA5LjIxNzc4IDEzLjM4NDQgOS41NzEyOSAxMy4zMjYyQzkuOTI0OTkgMTMuMjY3OCAxMC4yNDEzIDEzLjA3MDcgMTAuNDUwMiAxMi43NzkzQzEwLjQ5MjggMTIuNzE0NiAxMy43MDc4IDguMjk5OCAxOC4zNTE2IDguMjk5OEMyMC41ODQ1IDguMjk5OSAyMi4zMzk4IDkuMDI1OTggMjMuNTY5MyAxMC40NThDMjQuMjI5IDExLjI0MzEgMjQuNzA1MyAxMi4xNjU5IDI0Ljk2MzkgMTMuMTU4MkMyMy44NDgzIDEyLjkxOTQgMjIuNzEwMiAxMi43OTg5IDIxLjU2OTMgMTIuNzk5OEMxOC41MzIgMTIuNzk5OSAxNS45Njc4IDEzLjYwMjQgMTQuMTYxMSAxNS4xMjExQzEyLjUzNDcgMTYuNDg5IDExLjYwMTcgMTguNDAwMiAxMS42MDE2IDIwLjM2NTJDMTEuNjAxNiAyMy4zMTM5IDEzLjc4ODEgMjYuMjk5OCAxNy45Njk3IDI2LjI5OThDMjMuODExOSAyNi4yOTk4IDI3LjIzMzMgMjEuNzY4MiAyNy44NTU1IDE3LjAyNjRDMjkuMzU3NSAxNy43NTY3IDMwLjc0NTUgMTguNjk3NiAzMS45ODA1IDE5LjgxNzRDMzEuOTI2NSAyMy4wMDM1IDMxLjcxODUgMjQuOTUzNyAzMC45MTAyIDI2LjU0QzI5Ljk1MTQgMjguNDIxNiAyOC40MjE2IDI5Ljk1MTQgMjYuNTQgMzAuOTEwMkMyNC40MDA5IDMyLjAwMDEgMjEuNjAwNSAzMiAxNiAzMkMxMC4zOTk1IDMyIDcuNTk5MDggMzIuMDAwMSA1LjQ1OTk2IDMwLjkxMDJDMy41Nzg0IDI5Ljk1MTQgMi4wNDg1NyAyOC40MjE2IDEuMDg5ODQgMjYuNTRDLTkuMTA5MzFlLTA1IDI0LjQwMDkgMCAyMS42MDA1IDAgMTZDMCAxMC4zOTk1IC05LjEwOTMxZS0wNSA3LjU5OTA4IDEuMDg5ODQgNS40NTk5NkMyLjA0ODU3IDMuNTc4NCAzLjU3ODQgMi4wNDg1NyA1LjQ1OTk2IDEuMDg5ODRDNy41OTkwOCAtOS4xMDkzMWUtMDUgMTAuMzk5NSAwIDE2IDBaTTIxLjU2OTMgMTUuNUMyMi44MTE0IDE1LjUwMzMgMjQuMDQ4IDE1LjY3OCAyNS4yNDIyIDE2LjAxOTVDMjUuMTI4NiAxNy45MTE4IDI0LjQ0OTcgMTkuNzM2NyAyMy4zNDI4IDIxLjA5NTdDMjIuNDExMyAyMi4yMzg3IDIwLjcyMzcgMjMuNTk5NiAxNy45Njk3IDIzLjU5OTZDMTUuNDM1MSAyMy41OTk2IDE0LjMwMDggMjEuOTc1MSAxNC4zMDA4IDIwLjM2NTJDMTQuMzAxIDE4LjAyMiAxNi41NzYgMTUuNTAwMSAyMS41NjkzIDE1LjVaIiBmaWxsPSIjRjNGMUYxIi8+PC9zdmc+';

	/**
	 * Register hooks.
	 */
	public static function register(): void {
		add_action( 'admin_menu', array( self::class, 'add' ) );
	}

	/**
	 * The top-level item.
	 */
	public static function add(): void {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			return;
		}

		add_menu_page(
			__( 'Weeline settings', 'weeline' ),
			__( 'Weeline', 'weeline' ),
			self::CAPABILITY,
			SettingsPage::SLUG,
			array( SettingsPage::class, 'render' ),
			self::ICON
		);
	}
}
