<?php
/**
 * Weeline — the Advanced-tab section on every classic element.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor;

use Elementor\Controls_Manager;
use Weeline\Elementor\Widgets\Registrar;
use Weeline\Site\SiteMotion;
use Weeline\Support\Assets;
use Weeline\Support\ElementorContext;
use Weeline\Support\Json;

defined( 'ABSPATH' ) || exit;

/**
 * Builds the Weeline section and writes its attributes at render.
 *
 * Three tabs, each one layer, combinable across tabs:
 *
 *   Entrance     how it arrives: Reveal, Split Text or Timeline, from the
 *                effect library or Customize; Then Loop; and, as a group of
 *                its own below them, SVG Draw.           (EntranceTab, Draw)
 *   Interaction  under the pointer: Hover or Click, Mouse Track, 3D Tilt,
 *                Magnetic.                                    (InteractionTab)
 *   Scroll       Sticky, Velocity Skew.                       (ScrollTab)
 *
 * When two layers want the same property at the same time, Conflicts decides
 * who keeps it. Vocabulary holds every named motion, and PHP resolves them
 * into plain motion kit values here, so the frontend engine stays a dumb
 * executor.
 *
 * Elementor Pro's equivalents of Sticky, Scrolling and Mouse Effects are
 * Pro-only; Elementor Free's own Motion Effects section is left as it is.
 * V4 atomic elements drop these attributes (engineer plan §4.7); they get
 * the same ones from a JSON map (Atomic\Module).
 *
 * Pages with motion load the frontend script; pages without load nothing,
 * unless a site-wide feature is on (Site\SiteMotion).
 */
final class Module {

	/**
	 * The Entrance tab.
	 *
	 * @var EntranceTab|null
	 */
	private static ?EntranceTab $entrance = null;

	/**
	 * SVG Draw, the group after the Entrance's controls.
	 *
	 * @var Draw|null
	 */
	private static ?Draw $draw = null;

	/**
	 * The Interaction tab.
	 *
	 * @var InteractionTab|null
	 */
	private static ?InteractionTab $interaction = null;

	/**
	 * The Scroll tab.
	 *
	 * @var ScrollTab|null
	 */
	private static ?ScrollTab $scroll = null;

	/**
	 * Whether the frontend script is already enqueued for this page.
	 *
	 * @var bool
	 */
	private static bool $enqueued = false;

	/**
	 * Whether the frontend script is registered, with its config.
	 *
	 * @var bool
	 */
	private static bool $registered = false;

	/**
	 * Register the control injection, the render hook and the frontend script.
	 *
	 * Weeline sits directly after the Advanced tab's Layout section —
	 * `_section_style` on the shared `common` stack every classic widget merges
	 * in, `section_layout` on the Container's own stack (`common` never reaches
	 * it).
	 */
	public static function register(): void {
		add_action( 'elementor/element/common/_section_style/after_section_end', array( self::class, 'register_controls' ) );
		add_action( 'elementor/element/container/section_layout/after_section_end', array( self::class, 'register_controls' ) );
		add_action( 'elementor/frontend/before_render', array( self::class, 'apply_attributes' ) );
		add_action( 'wp_enqueue_scripts', array( self::class, 'register_frontend' ) );
		add_action( 'wp_enqueue_scripts', array( self::class, 'enqueue_widget_style' ), 20 );
		add_filter( 'elementor/frontend/the_content', array( self::class, 'scan_content' ) );

		Registrar::register();
		EditorAssets::register();
	}

	/**
	 * The three tab builders, made on first use.
	 */
	private static function tabs(): void {
		self::$entrance    ??= new EntranceTab();
		self::$draw        ??= new Draw();
		self::$interaction ??= new InteractionTab();
		self::$scroll      ??= new ScrollTab();
	}

	/**
	 * Add the "Weeline" section to the Advanced tab.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	public static function register_controls( $element ): void {
		self::tabs();

		$container = 'container' === $element->get_name();

		$element->start_controls_section(
			'weeline_section_motion',
			array(
				'label' => esc_html__( 'Weeline', 'weeline' ),
				'tab'   => Controls_Manager::TAB_ADVANCED,
			)
		);

		self::register_summary( $element );

		$element->start_controls_tabs( 'weeline_tabs' );

		$element->start_controls_tab(
			'weeline_tab_entrance',
			array( 'label' => esc_html__( 'Entrance', 'weeline' ) )
		);
		self::$entrance->register( $element );
		self::$draw->register( $element );
		self::extend( $element, 'entrance', $container );
		self::register_warnings( $element, 'entrance' );
		$element->end_controls_tab();

		$element->start_controls_tab(
			'weeline_tab_interaction',
			array( 'label' => esc_html__( 'Interaction', 'weeline' ) )
		);
		self::$interaction->register( $element );
		self::extend( $element, 'interaction', $container );
		self::register_warnings( $element, 'interaction' );
		$element->end_controls_tab();

		$element->start_controls_tab(
			'weeline_tab_scroll',
			array( 'label' => esc_html__( 'Scroll', 'weeline' ) )
		);
		self::$scroll->register( $element, $container );
		self::extend( $element, 'scroll', $container );
		self::register_warnings( $element, 'scroll' );
		$element->end_controls_tab();

		$element->end_controls_tabs();

		self::register_shared_controls( $element );
		self::extend( $element, 'shared', $container );

		$element->end_controls_section();
	}

	/**
	 * The element's effects at a glance, the way into the Motion panel, and
	 * the switch that folds the controls below away (the Motion panel edits
	 * them). assets/src/js/editor/summary.js fills the list in and folds;
	 * without it, nothing is folded. Editor-only markup: a raw HTML control
	 * stores nothing.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private static function register_summary( $element ): void {
		$element->add_control(
			'weeline_summary',
			array(
				'type' => Controls_Manager::RAW_HTML,
				'raw'  => sprintf(
					'<div class="weeline-panel-summary"><span class="weeline-panel-summary__list"></span>'
					. '<span class="weeline-panel-summary__actions"><button type="button" class="weeline-panel-summary__open">%1$s <kbd>%2$s</kbd></button>'
					. '<button type="button" class="weeline-panel-summary__more" aria-expanded="true">%3$s</button></span></div>',
					esc_html__( 'Open the Motion panel', 'weeline' ),
					/* translators: the keyboard shortcut that opens the Motion panel: Option (Alt) + M. */
					esc_html__( '⌥M', 'weeline' ),
					esc_html__( 'Hide the controls', 'weeline' )
				),
			)
		);
	}

	/**
	 * The last control of a tab: an empty slot where the editor explains what
	 * the conflict rules skip in it (and why). Editor-only markup: a raw HTML
	 * control stores nothing, and an empty slot takes no room (panel.css).
	 *
	 * After the extensions' controls, so the explanation stays at the end of
	 * the tab whatever an extension adds.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 * @param string                    $tab     'entrance', 'interaction' or 'scroll'.
	 */
	private static function register_warnings( $element, string $tab ): void {
		$element->add_control(
			'weeline_warn_' . $tab,
			array(
				'type'            => Controls_Manager::RAW_HTML,
				'raw'             => '<div class="weeline-warnings" data-weeline-warnings="' . esc_attr( $tab ) . '"></div>',
				'content_classes' => 'weeline-warnings-wrap',
			)
		);
	}

	/**
	 * Let extensions add their controls after Weeline's own.
	 *
	 * @param \Elementor\Controls_Stack $element   The control stack being built.
	 * @param string                    $tab       'entrance', 'interaction', 'scroll', or 'shared' (below the tabs).
	 * @param bool                      $container Whether the element is a Container.
	 */
	private static function extend( $element, string $tab, bool $container ): void {
		/**
		 * Add controls to the Weeline section, after Weeline's own.
		 *
		 * Fires once per tab while the tab is open — 'entrance', 'interaction',
		 * 'scroll' — and once more with 'shared' for the controls below the
		 * tabs, after "Live Preview in Editor". A control that belongs higher up
		 * goes there with `$element->start_injection()`; one that replaces a
		 * Weeline control removes it with `$element->remove_control()`.
		 *
		 * Control keys are stored in every page: prefix them, and never rename
		 * one after release.
		 *
		 * @param \Elementor\Controls_Stack $element      The control stack being built.
		 * @param string                    $tab          Which part of the section is open.
		 * @param bool                      $is_container Whether the element is a Container.
		 */
		do_action( 'weeline_register_controls', $element, $tab, $container );
	}

	/**
	 * Below the tabs: the Motion panel's hidden effects, the devices motion
	 * runs on, and live preview in the editor canvas.
	 *
	 * @param \Elementor\Controls_Stack $element The control stack being built.
	 */
	private static function register_shared_controls( $element ): void {
		// The Motion panel's hidden effects (its eye button): each one the
		// panel switched off, with the value that switches it back on, as
		// "kind:value" pairs ("sticky:yes,appear:reveal"). The eye switches
		// the effect itself off, so the page renders nothing for it; this only
		// remembers how to switch it back on. Stored in the page (D-40).
		$element->add_control(
			'weeline_off',
			array(
				'type'        => Controls_Manager::HIDDEN,
				'default'     => '',
				'render_type' => 'none',
			)
		);

		$element->add_control(
			'weeline_mobile_off',
			array(
				'label'        => esc_html__( 'Turn off on mobile', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => '',
				'separator'    => 'before',
				'description'  => esc_html__( 'Applies to everything in all three tabs. On phones the element simply shows, without motion.', 'weeline' ),
			)
		);

		// Stored in the page (D-41). Only the editor canvas reads it.
		$element->add_control(
			'weeline_editor_preview',
			array(
				'label'        => esc_html__( 'Live Preview in Editor', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => 'yes',
				'description'  => esc_html__(
					// phpcs:ignore Generic.Files.LineLength.MaxExceeded -- a translatable string cannot be split.
					'Play the Entrance, SVG Draw, Hover/Click, Mouse and Scroll Effects in the editor canvas. Turn off if the editor feels slow — the frontend and Preview always play them.',
					'weeline'
				),
			)
		);
	}

	/**
	 * Write each tab's attributes right before the element renders.
	 *
	 * V4 atomic elements are skipped: their markup ignores these attributes,
	 * and Atomic\Module gives them the same ones through the motion map.
	 *
	 * @param \Elementor\Element_Base $element The element about to render.
	 */
	public static function apply_attributes( $element ): void {
		if ( Atomic\Module::is_atomic( $element ) ) {
			return;
		}

		$settings = $element->get_settings_for_display();

		if ( ! is_array( $settings ) ) {
			return;
		}

		$attrs  = self::motion_attributes( $element, $settings, 'container' === $element->get_name() );
		$motion = false;

		// Image Parallax's zoom, for the first paint (SiteMotion::parallax_hold_css()).
		$zoom = SiteMotion::parallax_zoom( $attrs['data-weeline-parallax'] ?? '' );

		if ( '' !== $zoom ) {
			$element->add_render_attribute( '_wrapper', 'style', '--weeline-px-zoom:' . $zoom . ';' );
		}

		foreach ( $attrs as $name => $value ) {
			$element->add_render_attribute( '_wrapper', $name, $value );

			if ( str_starts_with( $name, 'data-weeline-' ) ) {
				$motion = true;
			}
		}

		if ( $motion ) {
			self::enqueue_frontend();
		}
	}

	/**
	 * The attributes an element's Weeline settings make: Conflicts, then each
	 * tab, then `weeline_resolve`. One pipeline for both kinds of element: a
	 * classic element passes its display settings, a V4 element the settings
	 * its stored Spec node maps to (Atomic\Module).
	 *
	 * @param \Elementor\Element_Base $element   The element about to render.
	 * @param array<string, mixed>    $settings  Its settings, defaults filled in.
	 * @param bool                    $container Whether it is a container (Timeline, Sticky).
	 * @return array<string, string>
	 */
	public static function motion_attributes( $element, array $settings, bool $container ): array {
		$settings = self::entrance_start( $element, $settings );

		self::tabs();

		$resolved = ( new Conflicts() )->resolve( $settings, $container );
		$media    = self::media_query( $settings );
		$preview  = self::previews( $settings );

		$scroll = self::$scroll->apply( $element, $settings, $resolved, $media, $container );

		// Scroll Effects and Image Parallax follow Live Preview in the editor
		// canvas (D-45); Sticky and Velocity Skew do not.
		if ( ! $preview ) {
			unset( $scroll['data-weeline-scroll'], $scroll['data-weeline-parallax'] );
		}

		$attrs = array_merge(
			$preview ? self::$entrance->apply( $element, $settings, $resolved, $media ) : array(),
			$preview ? self::$draw->apply( $settings, $media ) : array(),
			$preview ? self::$interaction->apply( $element, $settings, $resolved, $media ) : array(),
			$scroll
		);

		/**
		 * The last word on the attributes written on one element's wrapper.
		 *
		 * Runs for every classic element, with or without Weeline's own
		 * motion, and for every V4 element with a stored Spec node (on V4 the
		 * attributes go into the motion map, Atomic\Module). An extension adds the attributes of its own effects here, or
		 * adds a key to one of Weeline's values (each is a `key: value;`
		 * list, so appending stays well-formed). Values are escaped when
		 * Elementor prints them. Writing any `data-weeline-*` attribute loads the
		 * frontend script on the page.
		 *
		 * The fourth argument is what Weeline worked out for this element
		 * before writing its own attributes, so an extension's attributes
		 * agree with them: `resolved` is the conflict rule (Conflicts::resolve(),
		 * after `weeline_conflict_rules`: `pin`, `off`, `skip`, `blocked`),
		 * `media` the media query every `media:` key carries ('' for none,
		 * after `weeline_media_query`), `container` whether the element is
		 * a Container (on V4: a Div Block, Flexbox or Grid). A callback registered for three arguments is unaffected.
		 *
		 * @param array<string, string>   $attrs    Attribute name => value.
		 * @param array<string, mixed>    $settings The element's display settings (on V4: its node's).
		 * @param \Elementor\Element_Base $element  The element about to render.
		 * @param array{resolved: array{pin: string, off: array<string, bool>, skip: array<string, array<int, string>>, blocked: array<string, string>}, media: string, container: bool} $context {
		 *     What Weeline resolved for the element.
		 *
		 *     @type array  $resolved  The conflict rule.
		 *     @type string $media     The media query ('' for none).
		 *     @type bool   $container Whether the element is a Container.
		 * }
		 */
		$context = array(
			'resolved'  => $resolved,
			'media'     => $media,
			'container' => $container,
		);

		return self::attributes( apply_filters( 'weeline_resolve', $attrs, $settings, $element, $context ) );
	}

	/**
	 * Whether the element's Entrance and Interaction play where it renders:
	 * always on the site and in Preview; in the editor canvas only while its
	 * "Live Preview in Editor" is on (the default). The Scroll Effects row
	 * follows it too (D-45); Sticky and Velocity Skew keep running, as the
	 * source's canvas did.
	 *
	 * This covers what PHP renders into the canvas (a header or footer
	 * template shown around the document being edited). The document being
	 * edited is drawn by Elementor in JavaScript, where this render hook never
	 * runs; the canvas bridge reads the same switch there.
	 *
	 * @param array<string, mixed> $settings Element display settings.
	 */
	public static function previews( array $settings ): bool {
		return 'yes' === ( $settings['weeline_editor_preview'] ?? 'yes' ) || ! ElementorContext::is_editor_canvas();
	}

	/**
	 * The filtered attributes that can be written: a valid name and a
	 * scalar value. Anything else an extension returned is left out.
	 *
	 * @param mixed $filtered What the filter returned.
	 * @return array<string, string>
	 */
	private static function attributes( mixed $filtered ): array {
		$attrs = array();

		foreach ( is_array( $filtered ) ? $filtered : array() as $name => $value ) {
			if ( is_string( $name ) && preg_match( '/^[a-z][a-z0-9_.:-]*$/', $name ) && is_scalar( $value ) ) {
				$attrs[ $name ] = (string) $value;
			}
		}

		return $attrs;
	}

	/**
	 * Register the frontend — window.weeline, the kit and the engine — and
	 * its config, on every page. Registering loads nothing; enqueue_frontend()
	 * does, on a page that has motion.
	 *
	 * Registered up front, not when the first element renders: Elementor's
	 * element cache prints a cached page without rendering its elements
	 * (`elementor/frontend/before_render` never fires) and enqueues the
	 * handles the first render enqueued instead — which works only for a
	 * handle that is registered.
	 */
	public static function register_frontend(): void {
		if ( self::$registered ) {
			return;
		}
		self::$registered = true;

		$handle = Assets::register( 'frontend' );

		/**
		 * Data for `window.weeline.config`, read by the frontend and by
		 * extensions that run on it.
		 *
		 * @param array<string, mixed> $config Config; 'version' is Weeline's version.
		 */
		$config = apply_filters( 'weeline_frontend_config', array( 'version' => WEELINE_VERSION ) );

		wp_add_inline_script(
			$handle,
			'window.weeline=Object.assign(window.weeline||{},{config:' . Json::object_for_script( $config ) . '});',
			'before'
		);
	}

	/**
	 * Load the frontend for Elementor content that carries motion, whether it
	 * was just rendered or came out of Elementor's element cache.
	 *
	 * The render hook alone misses one case: a cached document whose first
	 * render found the script already enqueued (by a header template rendered
	 * before it), so Elementor did not record the handle with its cache.
	 *
	 * @param mixed $content The document's HTML (a string, unless another filter broke it).
	 * @return mixed The content, unchanged.
	 */
	public static function scan_content( mixed $content ): mixed {
		if ( is_string( $content ) && str_contains( $content, 'data-weeline-' ) ) {
			self::enqueue_frontend();
		}

		return $content;
	}

	/**
	 * Load the frontend on a page that has motion, on every page while a
	 * site-wide feature needs it (Site\SiteMotion, at `wp_enqueue_scripts`),
	 * and in the editor canvas (EditorAssets::enqueue_canvas()).
	 *
	 * Enqueued at `wp_enqueue_scripts` or while the content renders, after
	 * `wp_head`; the script is registered for the footer, so WordPress prints
	 * it there either way, as a module script (Support\Assets). Safe to call
	 * more than once.
	 */
	public static function enqueue_frontend(): void {
		if ( self::$enqueued ) {
			return;
		}
		self::$enqueued = true;

		self::register_frontend();

		wp_enqueue_script( Assets::FRONTEND );
		wp_enqueue_style( Assets::FRONTEND );

		/**
		 * Weeline's frontend is enqueued on this page: it has motion, a
		 * site-wide feature (smooth scrolling, smooth anchor links) is on, or
		 * it is the Elementor editor's canvas.
		 *
		 * Runs once per request, at `wp_enqueue_scripts` for a site-wide
		 * feature and the canvas, or while the content renders for element
		 * motion (scripts enqueued here print in the footer). Weeline Pro
		 * enqueues its own runtime here, depending on `weeline-frontend`.
		 */
		do_action( 'weeline_enqueue_frontend' );
	}

	/**
	 * Put the frontend stylesheet in <head> on a page that has an Animated
	 * Text widget.
	 *
	 * The widget's own layout lives in that stylesheet (Rotating Words' stacked
	 * words, the Highlight shape's box, the Typewriter's cursor), and the
	 * widget prints its words complete. A stylesheet enqueued while the widget
	 * renders is printed in the footer, so on a long page or a slow connection
	 * the raw markup showed first and then jumped. Elementor's own way
	 * (`get_style_depends()`) does not help here: it saves the handles into the
	 * page's meta when the page is saved or first viewed, so a page saved before
	 * this plugin knew the handle would keep the footer link until it was saved
	 * again.
	 *
	 * So the page's stored data says it: at `wp_enqueue_scripts`, on a single
	 * Elementor page whose data holds the widget, only the stylesheet is
	 * enqueued (the script stays a footer module and loads when the widget
	 * renders). A page without the widget loads nothing here. The widget
	 * markup that is not in the page's own data (a template, a popup, a
	 * header) is covered by print_style_in_place().
	 */
	public static function enqueue_widget_style(): void {
		if ( is_admin() || ! is_singular() || ElementorContext::is_editor_canvas() ) {
			return;
		}

		$data = get_post_meta( get_queried_object_id(), '_elementor_data', true );

		if ( ! is_string( $data ) || 1 !== preg_match( '/"widgetType"\\s*:\\s*"weeline-(?:animated-text|image)"/', $data ) ) {
			return;
		}

		self::register_frontend();
		wp_enqueue_style( Assets::FRONTEND );
	}

	/**
	 * Print the frontend stylesheet right before a Weeline widget (Animated
	 * Text, Image) when it is not on the page yet.
	 *
	 * The fallback for what enqueue_widget_style() cannot see: the widget in a
	 * template, a popup or a header and footer, or a page whose first render
	 * ran after `wp_head`. A stylesheet link inside the body holds back
	 * everything after it until it is loaded, so the widget never shows
	 * without its layout; WordPress marks the handle printed, so the footer
	 * does not print it a second time. Nothing happens once the stylesheet is
	 * in <head>, outside a page (a feed, a REST response, the editor's own
	 * AJAX render: `wp_head` never ran) and in the editor canvas, where the
	 * canvas enqueues it itself (EditorAssets).
	 */
	public static function print_style_in_place(): void {
		if ( ! did_action( 'wp_head' ) || did_action( 'wp_footer' ) || ElementorContext::is_editor_canvas() ) {
			return;
		}

		self::register_frontend();

		if ( ! wp_style_is( Assets::FRONTEND, 'done' ) ) {
			wp_print_styles( Assets::FRONTEND );
		}
	}

	/**
	 * When an entrance starts, after what renders it has had its say, decided once
	 * so that every tab and the conflict rules read the same thing.
	 *
	 * @param \Elementor\Element_Base $element  The element about to render.
	 * @param array<string, mixed>    $settings Its display settings.
	 * @return array<string, mixed>
	 */
	private static function entrance_start( $element, array $settings ): array {
		if ( ! in_array( (string) ( $settings['weeline_type'] ?? '' ), array( 'reveal', 'split' ), true ) ) {
			return $settings;
		}

		$starts = (string) ( $settings['weeline_starts'] ?? 'view' );

		/**
		 * When an element's entrance starts. Weeline starts every entrance
		 * when it is scrolled into view ('view'). Something that renders the
		 * element may claim it: 'intro' plays it once the page intro has
		 * cleared; 'stage' hands it to the host that renders it (an item that
		 * becomes active, a panel that opens), which writes its own
		 * attributes — Weeline then writes no entrance for it.
		 *
		 * @param string                  $starts  'view', or the element's own `weeline_starts` setting.
		 * @param \Elementor\Element_Base $element The element about to render.
		 */
		$filtered = (string) apply_filters( 'weeline_entrance_starts', $starts, $element );

		if ( in_array( $filtered, EntranceTab::STARTS, true ) ) {
			$settings['weeline_starts'] = $filtered;
		}

		return $settings;
	}

	/**
	 * Turn "Turn off on mobile" into a CSS media query for the engine's
	 * `media:` key, or '' when motion should run everywhere.
	 *
	 * A real media query rather than a device name keeps the engine
	 * framework-agnostic: it hands the string straight to the browser's
	 * matchMedia() and needs to know nothing about Elementor's breakpoints
	 * (which buyers can change — hence reading them here rather than
	 * hardcoding 767).
	 *
	 * @param array<string, mixed> $settings Element display settings.
	 */
	private static function media_query( array $settings ): string {
		$query = self::mobile_off_query( $settings );

		/**
		 * The media query an element's motion runs under ('' = everywhere).
		 *
		 * Weeline Pro replaces "Turn off on mobile" with a choice of
		 * devices and answers here; the query goes to the browser's
		 * matchMedia() as it is.
		 *
		 * @param string               $query    The query from the free switch.
		 * @param array<string, mixed> $settings The element's display settings.
		 */
		return (string) apply_filters( 'weeline_media_query', $query, $settings );
	}

	/**
	 * "Turn off on mobile": run only above Elementor's mobile breakpoint, or
	 * everywhere ('') while it is off.
	 *
	 * @param array<string, mixed> $settings Element display settings.
	 */
	private static function mobile_off_query( array $settings ): string {
		return 'yes' === ( $settings['weeline_mobile_off'] ?? '' ) ? self::mobile_query() : '';
	}

	/**
	 * What "Turn off on mobile" runs motion under: above Elementor's mobile
	 * breakpoint. Public for the editor canvas, which writes the same gate
	 * (EditorAssets::canvas_config()).
	 */
	public static function mobile_query(): string {
		$mobile_max = 767;

		// Elementor builds its breakpoints manager during `elementor/init`,
		// long before any element renders.
		if ( class_exists( '\Elementor\Plugin' ) && did_action( 'elementor/init' ) ) {
			$active = \Elementor\Plugin::instance()->breakpoints->get_active_breakpoints();

			if ( isset( $active['mobile'] ) && method_exists( $active['mobile'], 'get_value' ) ) {
				$mobile_max = (int) $active['mobile']->get_value();
			}
		}

		return '(min-width: ' . ( $mobile_max + 1 ) . 'px)';
	}
}
