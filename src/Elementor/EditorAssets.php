<?php
/**
 * Weeline in the Elementor editor: the Motion panel, and motion in the
 * canvas.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

use Weeline\Admin\ProLink;
use Weeline\Spec;
use Weeline\Support\Assets;
use Weeline\Support\Easing;
use Weeline\Support\Json;
use Weeline\Support\Translations;

defined( 'ABSPATH' ) || exit;

/**
 * Loads the Motion panel (the `editor` build entry, handle
 * `weeline-editor`) in the Elementor editor's window, and hands it the
 * tables PHP renders from: the effect library (Vocabulary::export()) and the
 * easings (Easing::CURVES). Printing them rather than restating them in
 * JavaScript means a preset can never look one way in the panel and another
 * on the page. The panel's bundle also carries the conflicts explainer
 * (assets/src/js/editor/conflicts.js), which reads the same tables.
 *
 * The canvas half: in Elementor's preview iframe, the frontend and the
 * `canvas` entry (handle `weeline-canvas`), which writes each element's
 * attributes from its settings and plays them while you edit — Elementor
 * draws the document being edited in JavaScript, so the render hook that
 * writes them on the page (Module::apply_attributes()) never runs there.
 * The canvas gets the same tables (canvas_config()).
 *
 * The panel's words are translated in JavaScript (wp.i18n, with
 * wp_set_script_translations() and Support\Translations), not printed here.
 *
 * Ported from ns-framework src/Modules/Elementor/Motion/
 * EditorAssets.php (@62ac893): the panel's part and print_preview_vocabulary().
 * The Timeline dock (its own task), Scroll Keyframes' recipes, clips,
 * keyframes and the keyframe route are not in it (Weeline Pro's). The
 * conflicts explainer's words are translated in JavaScript, not printed.
 */
final class EditorAssets {

	/**
	 * The panel's script and style handle.
	 */
	public const HANDLE = 'weeline-editor';

	/**
	 * The canvas script's handle.
	 */
	public const CANVAS = 'weeline-canvas';

	/**
	 * Whether the handle is registered.
	 *
	 * @var bool
	 */
	private static bool $registered = false;

	/**
	 * Hook the editor.
	 *
	 * The style has its own hook: Elementor prints the editor's styles before
	 * `after_enqueue_scripts` fires, so a style enqueued there never reaches
	 * the page.
	 */
	public static function register(): void {
		add_action( 'elementor/editor/after_enqueue_styles', array( self::class, 'enqueue_styles' ) );
		add_action( 'elementor/editor/after_enqueue_scripts', array( self::class, 'enqueue_scripts' ) );
		add_action( 'elementor/preview/enqueue_scripts', array( self::class, 'enqueue_canvas' ) );
		Translations::register();
	}

	/**
	 * Register the `editor` build entry once: after Elementor's editor script,
	 * with WordPress's i18n for its words and its REST client, which the
	 * Motion Library asks this site through (Rest\LibraryController).
	 */
	private static function register_handle(): void {
		if ( self::$registered ) {
			return;
		}
		self::$registered = true;

		Assets::register( 'editor', array( 'elementor-editor', 'wp-i18n', 'wp-api-fetch' ) );
	}

	/**
	 * The panel's stylesheet.
	 */
	public static function enqueue_styles(): void {
		self::register_handle();
		wp_enqueue_style( self::HANDLE );
	}

	/**
	 * The panel's script, its config and its translations.
	 */
	public static function enqueue_scripts(): void {
		self::register_handle();

		wp_enqueue_script( self::HANDLE );
		wp_set_script_translations( self::HANDLE, 'weeline', WEELINE_PATH . 'languages' );
		wp_add_inline_script(
			self::HANDLE,
			'window.weeline=Object.assign(window.weeline||{},{config:' . Json::object_for_script( self::config() ) . '});',
			'before'
		);
	}

	/**
	 * In the editor canvas (Elementor's preview, `wp_enqueue_scripts`): the
	 * frontend — the kit, the engine, and Weeline Pro's runtime with it
	 * (`weeline_enqueue_frontend`) — and the canvas script after it.
	 *
	 * The frontend is otherwise enqueued only when PHP renders an element
	 * with motion, which never happens for the document being edited.
	 */
	public static function enqueue_canvas(): void {
		Module::enqueue_frontend();

		Assets::register( 'canvas', array( Assets::FRONTEND ) );
		wp_enqueue_script( self::CANVAS );

		wp_add_inline_script(
			self::CANVAS,
			'window.weeline=window.weeline||{};window.weeline.config=Object.assign(window.weeline.config||{},{canvas:' . Json::object_for_script( self::canvas_config() ) . '});',
			'before'
		);
	}

	/**
	 * What the canvas writes attributes from: `weeline.config.canvas`.
	 *
	 * @return array<string, mixed>
	 */
	public static function canvas_config(): array {
		return array(
			// The effect library, interactions, loops and easings PHP renders from.
			'vocab'       => Vocabulary::export(),
			// The gate "Turn off on mobile" writes (Module::media_query()).
			'mobileQuery' => Module::mobile_query(),
		);
	}

	/**
	 * The editor config: `window.weeline.config` in the editor's window.
	 *
	 * @return array<string, mixed>
	 */
	public static function config(): array {
		$config = array(
			'version' => WEELINE_VERSION,
			// The effect library, for the Preset list's tiles.
			'vocab'   => Vocabulary::export(),
			// The easings as CSS, for the easing view's picture: the table the frontend plays.
			'easings' => Easing::CURVES,
			// The Motion Spec's table and vocabulary: weeline.spec (assets/src/js/spec/).
			'spec'    => Spec::describe(),
			// Weeline Pro, shown sparingly inside the panel (D-42, D-52): the
			// address is the one the settings screen uses (ProLink::url(), empty
			// when it is hidden), the teasers are listed below.
			'pro'     => array(
				'url'     => ProLink::url(),
				'teasers' => self::pro_teasers(),
			),
			// Whether something here (Weeline Pro) can fetch the library's Pro items (Library\Catalogue::content()).
			'library' => array( 'pro' => false !== has_filter( 'weeline_library_pro_item' ) ),
		);

		/**
		 * Data for the Motion panel: `window.weeline.config` in the editor.
		 *
		 * Weeline Pro adds what its panel parts need here, and empties
		 * `pro.teasers` (the dimmed "Pro" entries of the Add list) while it is
		 * active.
		 *
		 * @param array<string, mixed> $config The config.
		 */
		return self::array_or( apply_filters( 'weeline_editor_config', $config ), $config );
	}

	/**
	 * The Pro features the panel shows, dimmed with the Pro crown (D-42, D-52, D-59),
	 * and the single place that lists them.
	 *
	 * Each is { id, label, icon, group, summary, soon? }: `group` is the Add list
	 * category it sits in (`appear`, `sequence`, `interaction`, `scroll`, or ''
	 * for the top of the list); `icon` names one of the panel's own icons;
	 * `summary` is the one line shown when the entry is pressed. `soon` marks a
	 * feature that is not in Weeline Pro yet: its row says "Soon" where the
	 * others show the crown, and its line is in the future tense, so nothing
	 * reads as available that is not. No entry uses it today: the AI teaser was
	 * taken out before 1.0 so free users are not promised a feature that does
	 * not exist yet. Nothing here is a control: pressed, an
	 * entry shows its line and a link, never a popup, never on its own.
	 *
	 * When Weeline Pro registers an effect kind with the same id as an entry
	 * (`weeline.panel.registerEffectKind`), the real one replaces the entry;
	 * with Pro active the whole list is empty (`weeline_editor_config`).
	 *
	 * @return array<int, array<string, string|bool>>
	 */
	private static function pro_teasers(): array {
		return array(
			array(
				'id'      => 'custom',
				'label'   => __( 'Custom', 'weeline' ),
				'icon'    => 'faders-horizontal',
				'group'   => 'appear',
				'summary' => __( 'Customize an effect: tune where it comes from — distance, scale, rotation, blur and clip — beyond the presets.', 'weeline' ),
			),
			array(
				'id'      => 'leave',
				'label'   => __( 'Leave', 'weeline' ),
				'icon'    => 'arrow-fat-lines-down',
				'group'   => 'appear',
				'summary' => __( 'Animation Out: play an effect as the element leaves, with its own duration, delay and easing.', 'weeline' ),
			),
			array(
				'id'      => 'motionpath',
				'label'   => __( 'Motion Path', 'weeline' ),
				'icon'    => 'motion-path',
				'group'   => 'appear',
				'summary' => __( 'Send an element along a path, in step with the timeline or the scroll.', 'weeline' ),
			),
			array(
				'id'      => 'morph',
				'label'   => __( 'Morph', 'weeline' ),
				'icon'    => 'bounding-box',
				'group'   => 'appear',
				'summary' => __( 'Morph one shape into another, point by point.', 'weeline' ),
			),
			array(
				'id'      => 'keyframes',
				'label'   => __( 'Keyframes', 'weeline' ),
				'icon'    => 'diamonds-four',
				'group'   => 'sequence',
				'summary' => __( 'Move an element through keyframes on the Timeline, with a track per property and curves you draw.', 'weeline' ),
			),
			array(
				'id'      => 'cursor',
				'label'   => __( 'Cursor Effects', 'weeline' ),
				'icon'    => 'cursor-click',
				'group'   => 'interaction',
				'summary' => __( 'Change the cursor over this element, or show a label or media preview that follows it.', 'weeline' ),
			),
			array(
				'id'      => 'scrollkeys',
				'label'   => __( 'Scroll Keyframes', 'weeline' ),
				'icon'    => 'arrows-out-line-vertical',
				'group'   => 'scroll',
				'summary' => __( 'Animate any property across the scroll with keyframes and curves, scrubbed by the scrollbar.', 'weeline' ),
			),
			array(
				'id'      => 'scrolldraw',
				'label'   => __( 'Scroll Draw', 'weeline' ),
				'icon'    => 'escalator-down',
				'group'   => 'scroll',
				'summary' => __( 'Draw an SVG outline as the page scrolls, stroke by stroke.', 'weeline' ),
			),
			array(
				'id'      => 'scrollpin',
				'label'   => __( 'Scroll Pin', 'weeline' ),
				'icon'    => 'map-pin-simple-line',
				'group'   => 'scroll',
				'summary' => __( 'Pin an element while the page scrolls and play scenes over the pinned stretch.', 'weeline' ),
			),
			array(
				'id'      => 'hscroll',
				'label'   => __( 'Horizontal Track', 'weeline' ),
				'icon'    => 'horizontal-track',
				'group'   => 'scroll',
				'summary' => __( 'Pin a container and slide its row sideways while the page scrolls down.', 'weeline' ),
			),
			array(
				'id'      => 'textscroll',
				'label'   => __( 'Text on Scroll', 'weeline' ),
				'icon'    => 'scroll-text',
				'group'   => 'scroll',
				'summary' => __( 'Each word of a heading or paragraph reaches its colour as you scroll past it.', 'weeline' ),
			),
			array(
				'id'      => 'distort',
				'label'   => __( 'Image Distortion', 'weeline' ),
				'icon'    => 'panorama',
				'group'   => 'scroll',
				'summary' => __( 'Distort an image with the speed of the scroll, and let it settle when the page stops.', 'weeline' ),
			),
			array(
				'id'      => 'pagebg',
				'label'   => __( 'Page Background', 'weeline' ),
				'icon'    => 'paint-bucket',
				'group'   => 'scroll',
				'summary' => __( 'Fade the page background to a colour while this container fills the screen, and back as it leaves.', 'weeline' ),
			),
		);
	}

	/**
	 * What a filter returned, when it is an array; else the value before it.
	 *
	 * @param mixed                $filtered What the filter returned.
	 * @param array<string, mixed> $fallback The value before the filter.
	 * @return array<string, mixed>
	 */
	private static function array_or( mixed $filtered, array $fallback ): array {
		return is_array( $filtered ) ? $filtered : $fallback;
	}
}
