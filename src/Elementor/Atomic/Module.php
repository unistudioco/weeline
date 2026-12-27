<?php
/**
 * Weeline — motion on Elementor's V4 atomic elements.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor\Atomic;

use Elementor\Modules\AtomicWidgets\Controls\Section;
use Elementor\Modules\AtomicWidgets\Controls\Types\Notice_Control;
use Elementor\Modules\AtomicWidgets\PropTypes\Base\Plain_Prop_Type;
use Weeline\Elementor\Module as Motion;
use Weeline\Spec;
use Weeline\Spec\Validator;
use Weeline\Support\ElementorContext;
use Weeline\Support\Json;

defined( 'ABSPATH' ) || exit;

/**
 * V4 support (Q-105a, engineer plan §4.7).
 *
 * A V4 (atomic) element, widget or container, renders from a Twig template
 * and ignores attributes added at render, so the classic path
 * (Elementor\Module::apply_attributes()) cannot reach it. Three parts:
 *
 * 1. Storage. Every atomic element gets one prop, `weeline`, through
 *    `elementor/atomic-widgets/props-schema`: its Motion Spec node
 *    (SpecProp), cleaned by the Spec Validator whenever Elementor saves.
 * 2. The motion map. At render, the node is mapped to the same settings the
 *    classic controls hold and run through the same pipeline
 *    (Elementor\Module::motion_attributes()), so both kinds of element get
 *    the same `data-weeline-*` attributes and the same classes
 *    (`weeline-reveal-hidden`…). They are printed once, in the
 *    footer, as `<script type="application/json" id="weeline-map">` keyed by
 *    `data-interaction-id`; the engine writes them onto the elements before
 *    its first pass (engine/map.js).
 * 3. The hold. Rules keyed on the interaction id keep those elements hidden
 *    from the first paint until the engine has posed them (Hold), printed
 *    just before each document's markup.
 *
 * 4. Components (Q-137). Every instance of a component prints the
 *    component's own ids as `data-interaction-id`, so an element inside one
 *    is keyed by its id in that instance instead (Elementor hashes the
 *    instance's path into it): its tag gets `data-weeline-id` with that id
 *    as the instance's markup is filtered (close_document()), and the map
 *    key and the hold use it (`p:<id>`). An instance's own motion — the
 *    component as a whole — is played by its outer element, in that
 *    instance only, instead of what the component sets there; the editor's
 *    canvas does the same (canvas/bridge.js).
 *
 * The editor's side (the Motion panel, the canvas) is assets/src/js/editor/
 * atomic.js and canvas/bridge.js. With Elementor's atomic API missing (an
 * older Elementor, V4 switched off), nothing here is hooked.
 */
final class Module {

	/**
	 * The prop's name in an atomic element's settings. Stored data: never rename.
	 */
	public const PROP = 'weeline';

	/**
	 * The `$$type` of its stored value (SpecProp). Stored data: never rename.
	 */
	public const PROP_TYPE = 'weeline-spec';

	/**
	 * The fragment of the "Edit motion" button in a V4 element's panel; the
	 * editor opens the Motion panel for it (assets/src/js/editor/menu.js).
	 */
	public const PANEL_LINK = 'weeline-motion';

	/**
	 * The attribute an element inside a component instance is keyed by on the
	 * page (its id in that instance), and the map key's prefix for it.
	 */
	public const INSTANCE_ATTR = 'data-weeline-id';
	public const INSTANCE_KEY  = 'p:';

	/**
	 * Interaction id (or `p:` + an element's id in a component instance) =>
	 * the element's `data-weeline-*` attributes.
	 *
	 * @var array<string, array<string, string>>
	 */
	private static array $map = array();

	/**
	 * Every element being rendered, outermost first: its `data-weeline-*`
	 * attributes (for the hold's ancestor selectors).
	 *
	 * @var list<array<string, string>>
	 */
	private static array $stack = array();

	/**
	 * One hold buffer per document being rendered, innermost last.
	 *
	 * @var list<string>
	 */
	private static array $holds = array();

	/**
	 * How many hold styles this page has printed: each document's gets its own
	 * style handle, `weeline-hold-v4-{n}`.
	 *
	 * @var int
	 */
	private static int $printed = 0;

	/**
	 * Per document being rendered (as $holds): the elements inside a component
	 * instance whose tag gets `data-weeline-id`, as [ interaction id, id ].
	 *
	 * @var list<list<array{0: string, 1: string}>>
	 */
	private static array $marks = array();

	/**
	 * A component instance being rendered, by its depth in $stack => its own
	 * motion, for its outer element to play.
	 *
	 * @var array<int, array<string, string>>
	 */
	private static array $instances = array();

	/**
	 * Hook storage, the map and the hold.
	 */
	public static function register(): void {
		add_action( 'elementor/init', array( self::class, 'init' ) );
	}

	/**
	 * Once Elementor is loaded: hook everything, if its atomic API is there.
	 */
	public static function init(): void {
		if ( ! self::is_supported() ) {
			return;
		}

		add_filter( 'elementor/atomic-widgets/props-schema', array( self::class, 'props_schema' ) );
		add_action( 'elementor/frontend/before_render', array( self::class, 'before_render' ), 20 );
		add_action( 'elementor/frontend/after_render', array( self::class, 'after_render' ) );
		add_filter( 'elementor/frontend/builder_content_data', array( self::class, 'open_document' ), 999 );
		add_filter( 'elementor/frontend/the_content', array( self::class, 'close_document' ), 5 );
		add_action( 'wp_footer', array( self::class, 'print_map' ), 5 );
		add_filter( 'elementor/atomic-widgets/controls', array( self::class, 'panel_section' ), 10, 2 );
	}

	/**
	 * The way into the Motion panel from Elementor's own panel: a "Weeline Motion"
	 * section at the end of a V4 element's General tab, the twin of the
	 * Weeline section's button on a classic element. Elementor's own notice
	 * control, bound to the prop; its button's link is caught in the editor
	 * (assets/src/js/editor/menu.js) and opens the panel instead.
	 *
	 * @param mixed $controls The element's control sections.
	 * @param mixed $element  The element.
	 * @return mixed
	 */
	public static function panel_section( mixed $controls, mixed $element ): mixed {
		if ( ! is_array( $controls ) || ! is_object( $element ) || ! method_exists( $element, 'get_props_schema' )
			|| ! class_exists( Section::class ) || ! class_exists( Notice_Control::class ) ) {
			return $controls;
		}
		$schema = $element::get_props_schema();
		if ( ! is_array( $schema ) || ! isset( $schema[ self::PROP ] ) ) {
			return $controls;
		}

		$controls[] = Section::make()
			->set_id( 'weeline' )
			->set_label( __( 'Weeline Motion', 'weeline' ) )
			->set_items(
				array(
					Notice_Control::bind_to( self::PROP )
						->set_notice_type( 'info' )
						->set_content( __( 'Entrance, hover, loop and scroll motion for this element, in the Motion panel (⌥M).', 'weeline' ) )
						->set_button_text( __( 'Edit motion', 'weeline' ) )
						->set_button_url( '#' . self::PANEL_LINK ),
				)
			);
		return $controls;
	}

	/**
	 * Whether this Elementor has the atomic prop API.
	 */
	public static function is_supported(): bool {
		return class_exists( Plain_Prop_Type::class );
	}

	/**
	 * Whether an element is a V4 atomic one (widget or container).
	 *
	 * @param mixed $element An Elementor element.
	 */
	public static function is_atomic( mixed $element ): bool {
		return $element instanceof \Elementor\Modules\AtomicWidgets\Elements\Base\Atomic_Widget_Base
			|| $element instanceof \Elementor\Modules\AtomicWidgets\Elements\Base\Atomic_Element_Base;
	}

	/**
	 * Declare the `weeline` prop on every atomic element.
	 *
	 * @param mixed $schema The props schema being built.
	 * @return mixed
	 */
	public static function props_schema( mixed $schema ): mixed {
		if ( is_array( $schema ) && ! isset( $schema[ self::PROP ] ) ) {
			$schema[ self::PROP ] = SpecProp::make();
		}

		return $schema;
	}

	/**
	 * Before an element renders: a V4 element's motion goes into the map and
	 * its hold into the document's buffer; every element is pushed on the
	 * stack so its children can see it. After Elementor\Module (priority 10)
	 * has written a classic element's attributes.
	 *
	 * @param \Elementor\Element_Base $element The element about to render.
	 */
	public static function before_render( $element ): void {
		if ( ElementorContext::is_editor_canvas() ) {
			return;
		}

		if ( ! self::is_atomic( $element ) ) {
			self::$stack[] = self::wrapper_attributes( $element );
			return;
		}

		$attrs  = self::attributes_for( $element );
		$parent = count( self::$stack ) - 1;

		// A component's outer element plays its instance's motion, when it has some.
		if ( isset( self::$instances[ $parent ] ) ) {
			$attrs = self::$instances[ $parent ];
			unset( self::$instances[ $parent ] );
		}

		self::$stack[] = $attrs;

		// The instance itself prints no element: its outer element plays it.
		if ( self::is_instance( $element ) ) {
			if ( array() !== $attrs ) {
				self::$instances[ count( self::$stack ) - 1 ] = $attrs;
			}
			return;
		}

		if ( array() === $attrs ) {
			return;
		}

		$id        = self::interaction_id( $element );
		$own       = (string) $element->get_id();
		$ancestors = array_reverse( array_slice( self::$stack, 0, -1 ) );

		if ( $own !== $id && array() !== self::$marks && preg_match( '/^[A-Za-z0-9_-]+$/', $own ) ) {
			// Inside a component instance: keyed by its id in this instance.
			self::$marks[ count( self::$marks ) - 1 ][] = array( $id, $own );
			self::$map[ self::INSTANCE_KEY . $own ]     = $attrs;
			$rules                                      = Hold::rules( $own, $attrs, $ancestors, null, self::INSTANCE_ATTR );
		} else {
			self::$map[ $id ] = $attrs;
			$rules            = Hold::rules( $id, $attrs, $ancestors );
		}

		if ( '' !== $rules && array() !== self::$holds ) {
			self::$holds[ count( self::$holds ) - 1 ] .= $rules;
		}

		Motion::enqueue_frontend();
	}

	/**
	 * Whether an element is a component instance (Elementor's `e-component`).
	 *
	 * @param mixed $element An Elementor element.
	 */
	public static function is_instance( mixed $element ): bool {
		return is_object( $element ) && method_exists( $element, 'get_name' ) && 'e-component' === $element->get_name();
	}

	/**
	 * After an element renders (or decides not to): off the stack.
	 */
	public static function after_render(): void {
		if ( ElementorContext::is_editor_canvas() ) {
			return;
		}

		array_pop( self::$stack );
		unset( self::$instances[ count( self::$stack ) ] );
	}

	/**
	 * A document starts rendering: a hold buffer for it. Only for a document
	 * with elements, as Elementor renders (and filters) only those.
	 *
	 * @param mixed $data The document's elements.
	 * @return mixed
	 */
	public static function open_document( mixed $data ): mixed {
		if ( ! empty( $data ) && ! ElementorContext::is_editor_canvas() ) {
			self::$holds[] = '';
			self::$marks[] = array();
		}

		return $data;
	}

	/**
	 * A document's markup is ready: its hold rules go in front of it, so they
	 * apply before the browser reaches its elements.
	 *
	 * @param mixed $content The document's markup.
	 * @return mixed
	 */
	public static function close_document( mixed $content ): mixed {
		if ( array() === self::$holds ) {
			return $content;
		}

		$rules = (string) array_pop( self::$holds );
		$marks = (array) array_pop( self::$marks );

		if ( ! is_string( $content ) ) {
			return $content;
		}

		$content = self::mark( $content, $marks );

		return '' === $rules ? $content : self::hold_style( $rules ) . $content;
	}

	/**
	 * A document's hold rules as a style printed by WordPress: a handle with
	 * no file, its rules added with wp_add_inline_style(), and printed with
	 * wp_print_styles() where the document starts. They have to come before
	 * the document's elements to apply from the first paint, and the head is
	 * long gone by the time Elementor renders the document.
	 *
	 * @param string $rules The document's hold rules.
	 */
	private static function hold_style( string $rules ): string {
		$handle = 'weeline-hold-v4-' . ( ++self::$printed );

		wp_register_style( $handle, false, array(), WEELINE_VERSION );
		wp_add_inline_style( $handle, $rules );

		ob_start();
		wp_print_styles( array( $handle ) );

		return (string) ob_get_clean();
	}

	/**
	 * Give each element inside a component instance its `data-weeline-id`:
	 * in document order, the first tag with its interaction id that has none
	 * yet (a component used twice in one document is two runs of the same
	 * ids, rendered in that order). A nested instance's markup was marked
	 * when it was filtered itself.
	 *
	 * @param string                            $content A document's markup.
	 * @param list<array{0: string, 1: string}> $marks   [ interaction id, id ], in render order.
	 */
	public static function mark( string $content, array $marks ): string {
		foreach ( $marks as [ $id, $own ] ) {
			$pattern = '/data-interaction-id="' . preg_quote( $id, '/' ) . '"(?! ' . preg_quote( self::INSTANCE_ATTR, '/' ) . '=)/';
			$content = (string) preg_replace( $pattern, 'data-interaction-id="' . $id . '" ' . self::INSTANCE_ATTR . '="' . esc_attr( $own ) . '"', $content, 1 );
		}

		return $content;
	}

	/**
	 * The map, before the footer's scripts (the engine reads it when it starts).
	 */
	public static function print_map(): void {
		if ( array() === self::$map ) {
			return;
		}

		wp_print_inline_script_tag(
			Json::object_for_script( self::$map ),
			array(
				'type' => 'application/json',
				'id'   => 'weeline-map',
			)
		);
	}

	/**
	 * A V4 element's motion attributes: its stored node, as the settings the
	 * classic controls would hold, through the classic pipeline. Empty when
	 * it has no motion. With `class`: the motion's own classes, which the
	 * page's CSS reads (Hidden at first).
	 *
	 * @param \Elementor\Element_Base $element A V4 element.
	 * @return array<string, string>
	 */
	public static function attributes_for( $element ): array {
		$node = self::node( $element );

		if ( array() === $node ) {
			return array();
		}

		$settings = self::globals( Spec::to_settings( $node ) );

		if ( array() === $settings ) {
			return array();
		}

		$attrs = Motion::motion_attributes( $element, $settings, $element instanceof \Elementor\Modules\AtomicWidgets\Elements\Base\Atomic_Element_Base );

		return array_filter(
			$attrs,
			static fn ( string $name ): bool => 'class' === $name || str_starts_with( $name, 'data-weeline-' ),
			ARRAY_FILTER_USE_KEY
		);
	}

	/**
	 * The element's stored Spec node, cleaned; empty when it has none.
	 *
	 * @param \Elementor\Element_Base $element A V4 element.
	 * @return array<string, mixed>
	 */
	public static function node( $element ): array {
		$settings = $element->get_data( 'settings' );
		$prop     = self::clean_prop( is_array( $settings ) ? ( $settings[ self::PROP ] ?? null ) : null );

		return null === $prop ? array() : $prop['value'];
	}

	/**
	 * A stored node, cleaned: `spec` first, no `element` or `children` (the
	 * element is itself; a Timeline's children keep their own prop), and an
	 * empty array when nothing of it is motion. Never refuses (SpecProp), and
	 * lenient like SaveGuard: a part of an extension that is switched off is
	 * kept, for when it is back (Spec\Validator::validate()).
	 *
	 * @param mixed $value A node, as an agent, the panel or the database gave it.
	 * @return array<string, mixed>
	 */
	public static function clean_node( mixed $value ): array {
		if ( ! is_array( $value ) ) {
			return array();
		}

		unset( $value['spec'], $value['element'], $value['children'] );

		$checked = Validator::validate( array( 'spec' => Spec::VERSION ) + $value, true );
		$node    = $checked['spec'];

		unset( $node['spec'], $node['element'], $node['children'] );

		return array() === $node ? array() : array( 'spec' => Spec::VERSION ) + $node;
	}

	/**
	 * A stored `weeline` prop, cleaned as at save; null when it is not one.
	 *
	 * @param mixed $prop The setting's value.
	 * @return array{"$$type": string, value: array<string, mixed>}|null
	 */
	public static function clean_prop( mixed $prop ): ?array {
		if ( ! is_array( $prop ) || self::PROP_TYPE !== ( $prop['$$type'] ?? '' ) ) {
			return null;
		}

		return array(
			'$$type' => self::PROP_TYPE,
			'value'  => self::clean_node( $prop['value'] ?? null ),
		);
	}

	/**
	 * Global colours as the CSS variables Elementor prints for them, as a
	 * classic element's display settings have them.
	 *
	 * @param array<string, mixed> $settings Settings with `__globals__`.
	 * @return array<string, mixed>
	 */
	private static function globals( array $settings ): array {
		$globals = is_array( $settings['__globals__'] ?? null ) ? $settings['__globals__'] : array();
		unset( $settings['__globals__'] );

		foreach ( $globals as $key => $ref ) {
			if ( is_string( $ref ) && preg_match( '/^globals\/colors\?id=([A-Za-z0-9_-]+)$/', $ref, $m ) ) {
				$settings[ $key ] = 'var( --e-global-color-' . $m[1] . ' )';
			}
		}

		return $settings;
	}

	/**
	 * The id Elementor prints as `data-interaction-id`: the element's own, or
	 * for a reused component its origin's.
	 *
	 * @param \Elementor\Element_Base $element A V4 element.
	 */
	private static function interaction_id( $element ): string {
		$data   = $element->get_data();
		$origin = is_array( $data ) ? ( $data['origin_id'] ?? null ) : null;

		return is_string( $origin ) && '' !== $origin ? $origin : (string) $element->get_id();
	}

	/**
	 * A classic element's `data-weeline-*` wrapper attributes, as written.
	 *
	 * @param \Elementor\Element_Base $element A classic element.
	 * @return array<string, string>
	 */
	private static function wrapper_attributes( $element ): array {
		// With a key Elementor returns null when it has none; the whole list never is.
		$written = $element->get_render_attributes()['_wrapper'] ?? array();
		$attrs   = array();

		foreach ( $written as $name => $value ) {
			if ( is_string( $name ) && str_starts_with( $name, 'data-weeline-' ) ) {
				// Elementor keeps each attribute as a list of values, joined by a space when printed.
				$attrs[ $name ] = implode( ' ', array_map( 'strval', $value ) );
			}
		}

		return $attrs;
	}
}
