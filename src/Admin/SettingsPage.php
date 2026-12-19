<?php
/**
 * Weeline → Settings in wp-admin.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Admin;

use Weeline\Support\Assets;
use Weeline\Support\Json;
use Weeline\Support\Translations;

defined( 'ABSPATH' ) || exit;

/**
 * The screen sits inside the normal wp-admin shell (menu and admin bar stay);
 * its content has its own UI, scoped under `.weeline-admin`, and is saved through
 * the REST API (POST weeline/v1/settings, Rest\SettingsController).
 *
 * This class owns the shell: the menu entry, the container, the body class
 * and the boot data. The interface is two build entries: `admin-kit`, the
 * look and the tools every Weeline admin screen shares (Alpine, the toast,
 * the icons, the card and field markup), and `admin`, the settings screen
 * itself, which depends on the kit.
 *
 * Weeline Pro builds its screens under the same menu on the kit rather
 * than on a copy: see enqueue_styles() and the handle KIT.
 */
final class SettingsPage {

	/**
	 * The screen's menu slug (`admin.php?page=weeline`).
	 */
	public const SLUG = 'weeline';

	/**
	 * The id of the element the screen's script mounts on.
	 */
	public const ROOT_ID = 'weeline-settings-root';

	/**
	 * The handle of the admin kit's script: the tools of window.weeline.admin
	 * (Alpine, toast(), icon(), ui) and the "weeline:admin-ready" event. The kit is
	 * registered, not enqueued, on every screen under the Weeline menu, so an
	 * add-on's page enqueues its own script with this handle as a dependency.
	 *
	 * @api Used by Weeline Pro; keep the handle and what the kit puts on window.weeline.admin.
	 * @since 1.0.0
	 */
	public const KIT = 'weeline-admin-kit';

	/**
	 * The screen's hook suffix, once the menu exists.
	 *
	 * @var string
	 */
	private static string $hook = '';

	/**
	 * Whether enqueue_styles() ran on this request: an add-on's page that wears
	 * the settings screen's look, which then needs the body class too.
	 *
	 * @var bool
	 */
	private static bool $styled = false;

	/**
	 * Register hooks.
	 */
	public static function register(): void {
		add_action( 'admin_menu', array( self::class, 'add' ), 20 );
		// Ahead of enqueue() and of an add-on's own at 20, so the kit is registered by the time a script depends on it.
		add_action( 'admin_enqueue_scripts', array( self::class, 'register_kit_for_menu' ), 5 );
		add_action( 'admin_enqueue_scripts', array( self::class, 'enqueue' ) );
		add_filter( 'admin_body_class', array( self::class, 'body_class' ) );
	}

	/**
	 * The "Settings" item, first under the top-level Weeline item (which
	 * opens this screen too; see Menu).
	 */
	public static function add(): void {
		if ( ! current_user_can( Menu::CAPABILITY ) ) {
			return;
		}

		$hook = add_submenu_page(
			self::SLUG,
			__( 'Weeline settings', 'weeline' ),
			__( 'Settings', 'weeline' ),
			Menu::CAPABILITY,
			self::SLUG,
			array( self::class, 'render' )
		);

		if ( is_string( $hook ) ) {
			self::$hook = $hook;
		}
	}

	/**
	 * Whether this hook suffix is the screen.
	 *
	 * @param string $hook_suffix A hook suffix.
	 */
	private static function is_screen( string $hook_suffix ): bool {
		return '' !== self::$hook && self::$hook === $hook_suffix;
	}

	/**
	 * Stable body classes to scope the screen's styles: `weeline-admin` on every
	 * Weeline screen that wears the settings look (this one, and an add-on's
	 * page that called enqueue_styles()) and `weeline-screen-settings` for this one.
	 * Never the class WordPress derives from the menu title, which changes with
	 * branding.
	 *
	 * @param string $classes Body classes.
	 */
	public static function body_class( string $classes ): string {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;

		if ( $screen && '' !== self::$hook && self::$hook === $screen->id ) {
			$classes .= ' weeline-admin weeline-screen-settings';
		} elseif ( self::$styled ) {
			$classes .= ' weeline-admin';
		}

		return $classes;
	}

	/**
	 * Scripts and styles for this screen only. The boot data goes ahead of the
	 * script as `window.weelineSettings`.
	 *
	 * @param string $hook_suffix Hook suffix.
	 */
	public static function enqueue( string $hook_suffix ): void {
		if ( ! self::is_screen( $hook_suffix ) ) {
			return;
		}

		self::enqueue_styles();
		$handle = self::register_script();

		wp_add_inline_script(
			$handle,
			'window.weelineSettings = ' . Json::object_for_script( self::boot_data() ) . ';',
			'before'
		);
		wp_enqueue_script( $handle );
	}

	/**
	 * Make the admin kit available on every screen under the Weeline menu: the
	 * top-level screen and each submenu page an add-on adds. It is only
	 * registered, so nothing loads where no script asks for it.
	 *
	 * @param string $hook_suffix Hook suffix.
	 */
	public static function register_kit_for_menu( string $hook_suffix ): void {
		if ( self::is_menu_screen( $hook_suffix ) ) {
			self::register_kit();
		}
	}

	/**
	 * The settings screen's look, for another screen under the Weeline menu (an
	 * add-on's page). Call it from `admin_enqueue_scripts` on that screen and put
	 * the page's markup inside `<div class="weeline-admin"><div class="wrap weeline-admin-wrap">`
	 * (the cards and fields are scoped to both, as on Settings). It enqueues the kit's
	 * stylesheet (the tokens and the cards, rows, fields and toasts, in the system
	 * font stack: nothing loads from outside the site) and adds the `weeline-admin`
	 * body class the toasts hang under. The page's own script depends on the
	 * handle KIT for Alpine, toast(), icon() and ui.
	 *
	 * @api Used by Weeline Pro; keep the signature and the wrapper class it asks for.
	 * @since 1.0.0
	 */
	public static function enqueue_styles(): void {
		wp_enqueue_style( self::register_kit() );
		self::$styled = true;
	}

	/**
	 * Whether this hook suffix belongs to the Weeline menu: the top-level
	 * screen, or a submenu page, whose suffix WordPress builds from the menu's
	 * title (`<title>_page_<slug>`). The title part is read from WordPress, not
	 * written here, because it follows the menu's title when that is renamed or
	 * translated.
	 *
	 * @param string $hook_suffix A hook suffix.
	 */
	private static function is_menu_screen( string $hook_suffix ): bool {
		if ( self::is_screen( $hook_suffix ) ) {
			return true;
		}

		global $admin_page_hooks;
		$prefix = is_array( $admin_page_hooks ) && isset( $admin_page_hooks[ self::SLUG ] ) ? (string) $admin_page_hooks[ self::SLUG ] : '';

		return '' !== $prefix && str_starts_with( $hook_suffix, $prefix . '_page_' );
	}

	/**
	 * Register the admin kit (the `admin-kit` build entry: script and stylesheet
	 * under one handle, Support\Assets) and return its handle. Safe to call
	 * again.
	 *
	 * The kit has words of its own (the toast's "Dismiss"), so it gets WordPress's
	 * i18n and its translations are found by Support\Translations, as for the
	 * editor's.
	 *
	 * @return string The kit's handle.
	 */
	private static function register_kit(): string {
		if ( ! wp_script_is( self::KIT, 'registered' ) ) {
			Translations::register();
			Assets::register( 'admin-kit', array( 'wp-i18n' ) );
			wp_set_script_translations( self::KIT, 'weeline', WEELINE_PATH . 'languages' );
		}

		return self::KIT;
	}

	/**
	 * Register the settings screen's script (the `admin` build entry,
	 * Support\Assets) and return its handle. It depends on the kit for its look
	 * and its tools, and on WordPress's i18n for its words, found by
	 * Support\Translations as for the editor's.
	 *
	 * @return string The script handle.
	 */
	private static function register_script(): string {
		$handle = Assets::register( 'admin', array( 'wp-i18n', self::register_kit() ) );

		wp_set_script_translations( $handle, 'weeline', WEELINE_PATH . 'languages' );

		return $handle;
	}

	/**
	 * What the screen's script needs to start: the route, the REST nonce, the
	 * current settings with their defaults, and whether WordPress has the
	 * Abilities API the AI agents setting needs (6.9 and newer).
	 *
	 * @return array<string, mixed>
	 */
	public static function boot_data(): array {
		return array(
			'restUrl'   => esc_url_raw( rest_url( 'weeline/v1/' ) ),
			'nonce'     => wp_create_nonce( 'wp_rest' ),
			'proUrl'    => ProLink::url(),
			'locale'    => str_replace( '_', '-', determine_locale() ),
			'settings'  => \Weeline\Settings::all(),
			'defaults'  => \Weeline\Settings::defaults(),
			'schema'    => \Weeline\Settings::schema(),
			'abilities' => function_exists( 'wp_register_ability' ),
		);
	}

	/**
	 * Print the screen: the container the interface mounts on.
	 */
	public static function render(): void {
		if ( ! current_user_can( Menu::CAPABILITY ) ) {
			wp_die( esc_html__( 'Only an administrator can change Weeline’s settings.', 'weeline' ), 403 );
		}
		?>
		<div class="wrap weeline-admin-wrap">
			<h1 class="screen-reader-text"><?php echo esc_html__( 'Weeline settings', 'weeline' ); ?></h1>
			<div id="<?php echo esc_attr( self::ROOT_ID ); ?>"></div>
			<noscript>
				<p><?php echo esc_html__( 'Weeline’s settings need JavaScript.', 'weeline' ); ?></p>
			</noscript>
		</div>
		<?php
	}
}
