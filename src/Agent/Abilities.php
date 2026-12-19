<?php
/**
 * Weeline — abilities for AI agents (WordPress Abilities API, MCP).
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Agent;

use Weeline\Settings;

defined( 'ABSPATH' ) || exit;

/**
 * Six abilities in the category `weeline`, each a thin wrapper around
 * MotionService:
 *
 * - `weeline/describe`: what Weeline can do here (the Motion Spec);
 * - `weeline/get-page-motion`: a page's elements and their motion;
 * - `weeline/get-motion`: one element's motion;
 * - `weeline/set-motion`: write motion (or try it: dry_run);
 * - `weeline/remove-motion`: take motion away;
 * - `weeline/preview-link`: a link to see the page.
 *
 * WordPress code can always call them (Weeline Pro's agent does). They
 * are offered to outside agents — the REST API and MCP clients, through
 * the MCP Adapter's default server and Elementor's MCP server — only when
 * the setting "Let AI agents read and edit motion" is on, off by default
 * (D-77). Nothing here calls out, stores anything or logs.
 *
 * On WordPress before 6.9 (no Abilities API) this does nothing.
 */
final class Abilities {

	/**
	 * The abilities' category.
	 */
	public const CATEGORY = 'weeline';

	/**
	 * The setting that offers them to outside agents.
	 */
	public const SETTING = 'agent_abilities';

	/**
	 * Hook the Abilities API and the MCP servers.
	 */
	public static function register(): void {
		if ( ! function_exists( 'wp_register_ability' ) ) {
			return;
		}

		add_action( 'wp_abilities_api_categories_init', array( self::class, 'register_category' ) );
		add_action( 'wp_abilities_api_init', array( self::class, 'register_abilities' ) );
		add_filter( 'mcp_adapter_default_server_config', array( self::class, 'default_server' ) );
		add_filter( 'elementor/mcp/server/tools', array( self::class, 'elementor_server' ) );
	}

	/**
	 * Whether outside agents may use them (the setting).
	 */
	public static function offered(): bool {
		return true === Settings::get( self::SETTING );
	}

	/**
	 * The category.
	 */
	public static function register_category(): void {
		if ( ! function_exists( 'wp_register_ability_category' ) ) {
			return;
		}

		wp_register_ability_category(
			self::CATEGORY,
			array(
				'label'       => __( 'Weeline motion', 'weeline' ),
				'description' => __( 'Read and write the motion of Elementor elements: entrances, Timelines, hover and loop effects, scroll effects and SVG drawing.', 'weeline' ),
			)
		);
	}

	/**
	 * Every ability.
	 */
	public static function register_abilities(): void {
		foreach ( self::definitions() as $name => $definition ) {
			wp_register_ability( $name, $definition );
		}
	}

	/**
	 * The abilities' names.
	 *
	 * @return list<string>
	 */
	public static function names(): array {
		return array_keys( self::definitions() );
	}

	/**
	 * The MCP Adapter's default server lists them as tools of its own, while
	 * they are offered (otherwise an agent reaches them only through the
	 * server's discover / execute tools, and only when offered).
	 *
	 * @param mixed $config The default server's configuration.
	 * @return mixed
	 */
	public static function default_server( mixed $config ): mixed {
		if ( ! is_array( $config ) || ! self::offered() ) {
			return $config;
		}

		$tools           = is_array( $config['tools'] ?? null ) ? $config['tools'] : array();
		$config['tools'] = array_values( array_unique( array_merge( $tools, self::names() ) ) );

		return $config;
	}

	/**
	 * Elementor's MCP server (Elementor 4.4+) lists them next to its own
	 * tools, while they are offered.
	 *
	 * @param mixed $tools Ability names Elementor's server adds.
	 * @return mixed
	 */
	public static function elementor_server( mixed $tools ): mixed {
		if ( ! is_array( $tools ) || ! self::offered() ) {
			return $tools;
		}

		return array_values( array_unique( array_merge( $tools, self::names() ) ) );
	}

	/**
	 * The abilities, as wp_register_ability() takes them: whether they are
	 * offered is read from the setting each time.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function definitions(): array {
		$post_id = array(
			'type'        => 'integer',
			'minimum'     => 1,
			'description' => 'The ID of an Elementor page, post or template.',
		);
		$element = array(
			'type'        => 'string',
			'pattern'     => '^[A-Za-z0-9_-]{1,40}$',
			'description' => 'An element ID from weeline/get-page-motion (the same IDs Elementor uses).',
		);
		$dry_run = array(
			'type'        => 'boolean',
			'default'     => false,
			'description' => 'Validate and report what would change, without saving.',
		);

		return array(
			'weeline/describe'        => self::ability(
				__( 'Describe Weeline motion', 'weeline' ),
				'What Weeline can do on this site, as the Motion Spec. Call it first with no input: the rules (above all, each part plays only when its switch is on), an example, the parts of an element\'s motion with the switch that turns each on, the names of the entrance effects, easings, loops and hover/click effects, and whether Weeline Pro is active. Then call it with `parts` (e.g. ["entrance", "interaction"]) for the fields of the parts you will write: path, type, range, choices, default, when it counts, and which need Pro. Write only paths it lists.',
				array(
					'type'                 => 'object',
					'properties'           => array(
						'parts' => array(
							'type'        => 'array',
							'items'       => array( 'type' => 'string' ),
							'default'     => array(),
							'description' => 'Parts to give the fields of; leave out for the index only.',
						),
					),
					'additionalProperties' => false,
					'default'              => array(),
				),
				static fn( $input ) => MotionService::describe( is_array( $input ) && is_array( $input['parts'] ?? null ) ? array_values( array_filter( $input['parts'], 'is_string' ) ) : array() ),
				'read'
			),
			'weeline/get-page-motion' => self::ability(
				__( 'Get a page’s motion', 'weeline' ),
				'The elements of an Elementor page in order, nested: each with its id, type, whether it is a V4 (atomic) element, its name, a short excerpt of its text, and its motion (a Spec node) when it has some. Enough to plan the motion of a section in one call. A live page is read as its draft (what set-motion writes to).',
				array(
					'type'                 => 'object',
					'properties'           => array( 'post_id' => $post_id ),
					'required'             => array( 'post_id' ),
					'additionalProperties' => false,
				),
				static fn( $input ) => MotionService::page( self::int( $input, 'post_id' ) ),
				'read'
			),
			'weeline/get-motion'      => self::ability(
				__( 'Get an element’s motion', 'weeline' ),
				'One element\'s motion as a Motion Spec. For a Timeline, `children` lists every element inside it that has motion, in page order.',
				array(
					'type'                 => 'object',
					'properties'           => array(
						'post_id'    => $post_id,
						'element_id' => $element,
					),
					'required'             => array( 'post_id', 'element_id' ),
					'additionalProperties' => false,
				),
				static fn( $input ) => MotionService::get( self::int( $input, 'post_id' ), self::text( $input, 'element_id' ) ),
				'read'
			),
			'weeline/set-motion'      => self::ability(
				__( 'Set an element’s motion', 'weeline' ),
				'Write a Motion Spec onto an element: its own motion, and with `children` the motion of elements inside it (for a Timeline: each child\'s place in the sequence, "at" in seconds). Validated like an edit in Weeline\'s Motion panel: values out of range are brought into range, what cannot be used is left out, and each is reported in `issues`. mode "replace" (default) makes the Spec each named element\'s whole motion; "merge" changes only what it names. Saved as a draft: a live page keeps its live version until it is published. Returns the motion as saved and `previous`, the motion before, to undo with. Use dry_run to check a Spec first.',
				array(
					'type'                 => 'object',
					'properties'           => array(
						'post_id'    => $post_id,
						'element_id' => $element,
						'spec'       => array(
							'type'        => array( 'object', 'string' ),
							'description' => 'The Motion Spec (an object, or its JSON). See weeline/describe.',
						),
						'mode'       => array(
							'type'    => 'string',
							'enum'    => array( 'replace', 'merge' ),
							'default' => 'replace',
						),
						'dry_run'    => $dry_run,
					),
					'required'             => array( 'post_id', 'element_id', 'spec' ),
					'additionalProperties' => false,
				),
				static fn( $input ) => MotionService::set(
					self::int( $input, 'post_id' ),
					self::text( $input, 'element_id' ),
					self::spec( $input ),
					array(
						'mode'    => self::text( $input, 'mode' ),
						'dry_run' => true === ( is_array( $input ) ? ( $input['dry_run'] ?? false ) : false ),
					)
				),
				'write'
			),
			'weeline/remove-motion'   => self::ability(
				__( 'Remove an element’s motion', 'weeline' ),
				'Take an element\'s motion away: the parts named (e.g. ["loop"], ["scroll"]; weeline/describe lists them) or all of it. Elements inside a Timeline keep their own motion. Saved as a draft, like set-motion; returns `previous` to undo with.',
				array(
					'type'                 => 'object',
					'properties'           => array(
						'post_id'    => $post_id,
						'element_id' => $element,
						'parts'      => array(
							'type'        => 'array',
							'items'       => array( 'type' => 'string' ),
							'default'     => array(),
							'description' => 'Parts to remove; empty or left out for all.',
						),
						'dry_run'    => $dry_run,
					),
					'required'             => array( 'post_id', 'element_id' ),
					'additionalProperties' => false,
				),
				static fn( $input ) => MotionService::remove(
					self::int( $input, 'post_id' ),
					self::text( $input, 'element_id' ),
					is_array( $input ) && is_array( $input['parts'] ?? null ) ? array_values( array_filter( $input['parts'], 'is_string' ) ) : array(),
					true === ( is_array( $input ) ? ( $input['dry_run'] ?? false ) : false )
				),
				'remove'
			),
			'weeline/preview-link'    => self::ability(
				__( 'Get a preview link', 'weeline' ),
				'Links to check the page with its draft. `url`: with Elementor 4.4+, an anonymous link that expires after a few minutes, for you to check what renders (as Elementor asks of its own preview links, do not give it to the person); otherwise the page\'s address, which shows the draft to someone signed in. `edit_url`: the Elementor editor for the page: give the person this one, to see the change and publish it.',
				array(
					'type'                 => 'object',
					'properties'           => array( 'post_id' => $post_id ),
					'required'             => array( 'post_id' ),
					'additionalProperties' => false,
				),
				static fn( $input ) => MotionService::preview_link( self::int( $input, 'post_id' ) ),
				'link'
			),
		);
	}

	/**
	 * One ability's definition.
	 *
	 * @param string               $label   Its name for people.
	 * @param string               $about   What it does, for the agent (English, like Elementor's own).
	 * @param array<string, mixed> $input The input's JSON Schema.
	 * @param callable             $execute What it does.
	 * @param string               $kind    'read', 'write', 'remove' or 'link'.
	 * @return array<string, mixed>
	 */
	private static function ability( string $label, string $about, array $input, callable $execute, string $kind ): array {
		$offered = self::offered();

		return array(
			'label'               => $label,
			'description'         => $about,
			'category'            => self::CATEGORY,
			'input_schema'        => $input,
			'output_schema'       => array( 'type' => 'object' ),
			'execute_callback'    => $execute,
			'permission_callback' => array( self::class, 'can_use' ),
			'meta'                => array(
				'annotations'  => array(
					'readonly'    => 'read' === $kind,
					'destructive' => 'remove' === $kind,
					'idempotent'  => 'link' !== $kind,
				),
				'show_in_rest' => $offered,
				'public'       => $offered,
				'mcp'          => array(
					'public' => $offered,
					'type'   => 'tool',
				),
			),
		);
	}

	/**
	 * Who may call them: someone who can edit with Elementor. Each call then
	 * checks the page itself (MotionService: `edit_post`).
	 *
	 * @param mixed $input The call's input.
	 */
	public static function can_use( mixed $input = null ): bool {
		unset( $input );

		return current_user_can( 'edit_posts' );
	}

	/**
	 * An integer input.
	 *
	 * @param mixed  $input The input.
	 * @param string $key   Its key.
	 */
	private static function int( mixed $input, string $key ): int {
		return is_array( $input ) ? absint( $input[ $key ] ?? 0 ) : 0;
	}

	/**
	 * A text input.
	 *
	 * @param mixed  $input The input.
	 * @param string $key   Its key.
	 */
	private static function text( mixed $input, string $key ): string {
		return is_array( $input ) && is_string( $input[ $key ] ?? null ) ? sanitize_text_field( $input[ $key ] ) : '';
	}

	/**
	 * The Spec input: an object, or its JSON.
	 *
	 * @param mixed $input The input.
	 */
	private static function spec( mixed $input ): mixed {
		$spec = is_array( $input ) ? ( $input['spec'] ?? null ) : null;

		if ( is_string( $spec ) ) {
			$decoded = json_decode( $spec, true );
			return is_array( $decoded ) ? $decoded : null;
		}

		return is_object( $spec ) ? json_decode( (string) wp_json_encode( $spec ), true ) : $spec;
	}
}
