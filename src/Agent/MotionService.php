<?php
/**
 * Weeline — reading and writing a page's motion outside the editor.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Agent;

use Elementor\Core\Base\Document;
use Elementor\Plugin as Elementor;
use Weeline\Elementor\Atomic\Module as Atomic;
use Weeline\Spec;
use Weeline\Spec\Fields;
use Weeline\Spec\Mapper;
use Weeline\Spec\Validator;
use WP_Error;

defined( 'ABSPATH' ) || exit;

/**
 * What the agent abilities (Abilities) do, as plain PHP: describe what
 * Weeline can do, read a page's elements and their motion, write a Motion
 * Spec onto an element (and the children of a Timeline), take motion away,
 * and make a preview link. Classic (V3) and atomic (V4) elements alike.
 *
 * It writes as Weeline's own editor does (assets/src/js/spec/index.js
 * write()): the Spec is validated, each element it names gets only the
 * settings it has a control for, `mode` replace or merge, and on a V4
 * element the result is stored as its `weeline` prop. Then it saves the
 * way Elementor's own agent tools do: a draft stays a draft, and a page
 * that is live gets the change in its draft (an autosave), so nothing goes
 * live until someone publishes. Elementor's save runs, so SaveGuard cleans
 * the data and the page's CSS is rebuilt.
 *
 * No network calls, no options, nothing logged. Every method checks that
 * the current user may edit the page.
 */
final class MotionService {

	/**
	 * The most elements a page listing walks.
	 */
	public const MAX_ELEMENTS = 1500;

	/**
	 * Characters of an element's text shown in a page listing.
	 */
	public const MAX_TEXT = 80;

	/**
	 * Elementor's classes this uses when they are there (4.4+): its agent
	 * tools' save, the editor sync that warns an open editor, the preview link.
	 */
	private const MUTATOR = '\\Elementor\\Core\\Utils\\Document\\Document_Mutator';
	private const SYNC    = '\\Elementor\\Modules\\Mcp\\Utils\\Editor_Sync_State';
	private const PREVIEW = '\\Elementor\\Modules\\Mcp\\Abilities\\Create_Preview_Link_Ability';

	/**
	 * Elementor's signed preview token (4.4+): `encode( post, revision,
	 * expires, secret )`, read by its public preview handler.
	 */
	private const TOKEN = '\\Elementor\\Modules\\Mcp\\Preview\\Preview_Token';

	/**
	 * Settings whose text says what an element shows, in the order they are tried.
	 */
	private const TEXT_KEYS = array( 'title', 'text', 'editor', 'paragraph', 'heading', 'description', 'caption', 'label', 'content', 'html' );

	/**
	 * What Weeline can do on this site, sized for an agent's context. With no
	 * parts: the rules, an example, each part with the switch that turns it
	 * on, and the names of the effects, easings, loops and hover effects
	 * (a few thousand characters). With parts: also those parts' fields
	 * (path, type, label, default, range, choices, when it counts, Pro), and
	 * the full entrance effects, hover/click effects or loops when their part
	 * is asked for. The whole field table is far too big for an MCP client
	 * (Claude Code refuses a tool result that size).
	 *
	 * @param string[] $parts Parts to give the fields of ('entrance', 'interaction'…); empty for the index only.
	 * @return array<string, mixed>
	 */
	public static function describe( array $parts = array() ): array {
		$spec     = Spec::describe();
		$pro      = array_flip( array_map( 'strval', $spec['pro'] ) );
		$switches = self::switches();
		$known    = self::parts();
		$fields   = array();

		foreach ( $spec['fields'] as $field ) {
			$fields[ explode( '.', (string) $field['path'] )[0] ][] = $field;
		}

		$index = array();
		foreach ( $known as $part ) {
			$entry  = array(
				'part'   => $part,
				'fields' => count( $fields[ $part ] ?? array() ),
			);
			$switch = $part . '.' . ( isset( $switches[ $part . '.type' ] ) ? 'type' : 'on' );

			if ( isset( $switches[ $switch ] ) ) {
				$entry['switch'] = self::switch_hint( $switch, $fields[ $part ] ?? array() );
			} else {
				// A part of separate effects (Mouse, Scroll): each has its own switch.
				foreach ( array_keys( $switches ) as $path ) {
					if ( str_starts_with( $path, $part . '.' ) && 3 === count( explode( '.', $path ) ) ) {
						$entry['switches'][] = self::switch_hint( $path, $fields[ $part ] ?? array() );
					}
				}
			}

			if ( array() !== ( $fields[ $part ] ?? array() ) && array() === array_filter( $fields[ $part ], static fn( array $f ): bool => empty( $f['pro'] ) ) ) {
				$entry['pro'] = true;
			}

			$index[] = $entry;
		}

		$out = array(
			'spec'         => $spec['spec'],
			'pro_active'   => array() !== $spec['pro'],
			'v4'           => Atomic::is_supported(),
			'rules'        => array(
				'A part plays only when its switch is on: set entrance.type (reveal, split, timeline…), interaction.type (hover or click), loop.on, draw.on, mouse.*.on, scroll.*.on… An effect written without its switch is saved but does not play (set-motion reports it as `off`).',
				'A Timeline plays elements one after another: on the container, entrance.type "timeline" and timeline.trigger ("visible" = when it scrolls into view); each element inside goes in `children` with its `element` id, entrance.type "reveal", an effect and entrance.at (seconds from the start).',
				'A field with `when` only counts when that condition holds (e.g. entrance.duration when entrance.type is reveal, split or keyframes).',
				'Fields and choices marked pro need Weeline Pro (pro_active says whether it is on); without it they are left out and reported `unclaimed`.',
				'set-motion replaces an element\'s motion by default; mode "merge" changes only the fields given. dry_run shows the result and the issues without saving.',
				'Call this again with parts (e.g. ["entrance", "interaction"]) for those parts\' fields before writing them.',
			),
			'example'      => array(
				'spec'     => 1,
				'entrance' => array( 'type' => 'timeline' ),
				'timeline' => array( 'trigger' => 'visible' ),
				'children' => array(
					array(
						'element'  => '<id>',
						'entrance' => array(
							'type'     => 'reveal',
							'effect'   => 'fade-up',
							'at'       => 0,
							'duration' => 0.6,
							'ease'     => 'smooth',
						),
					),
				),
			),
			'parts'        => $index,
			'effects'      => array_keys( $spec['effects'] ),
			'easings'      => array_keys( $spec['easings'] ),
			'loops'        => array_keys( $spec['loops'] ),
			'interactions' => array_keys( $spec['interactions'] ),
			'limits'       => $spec['limits'],
			'reserved'     => $spec['reserved'],
		);

		$asked = array_values( array_unique( array_map( 'strval', $parts ) ) );

		if ( array() === $asked ) {
			return $out;
		}

		$out['fields'] = array();
		foreach ( array_intersect( $asked, $known ) as $part ) {
			foreach ( $fields[ $part ] ?? array() as $field ) {
				$out['fields'][] = self::compact_field( $field, $pro );
			}
		}

		$detail = array(
			'entrance'    => 'effects',
			'interaction' => 'interactions',
			'loop'        => 'loops',
		);
		foreach ( $detail as $part => $vocabulary ) {
			if ( in_array( $part, $asked, true ) ) {
				$out[ $vocabulary ] = $spec[ $vocabulary ];
			}
		}

		$unknown = array_values( array_diff( $asked, $known ) );
		if ( array() !== $unknown ) {
			$out['unknown_parts'] = $unknown;
		}

		return $out;
	}

	/**
	 * How to switch a part on: its switch's path and what to set it to.
	 *
	 * @param string                     $path   The switch.
	 * @param list<array<string, mixed>> $fields The part's fields, as Spec::describe() gives them.
	 * @return array<string, mixed>
	 */
	private static function switch_hint( string $path, array $fields ): array {
		foreach ( $fields as $field ) {
			if ( $path !== $field['path'] ) {
				continue;
			}

			if ( isset( $field['options'] ) && is_array( $field['options'] ) ) {
				$values = array();
				foreach ( $field['options'] as $option ) {
					$value = is_array( $option ) ? (string) ( $option['value'] ?? '' ) : (string) $option;
					if ( '' !== $value ) {
						$values[] = $value;
					}
				}

				return array(
					'path'   => $path,
					'one_of' => $values,
				);
			}
		}

		return array(
			'path' => $path,
			'set'  => true,
		);
	}

	/**
	 * A field as an agent needs it: no setting keys or storage details.
	 *
	 * @param array<string, mixed> $field A field, as Spec::describe() gives it.
	 * @param array<string, int>   $pro   Spec::describe()['pro'], flipped: Pro fields and `path=value` choices.
	 * @return array<string, mixed>
	 */
	private static function compact_field( array $field, array $pro ): array {
		$path = (string) $field['path'];
		$out  = array(
			'path' => $path,
			'type' => $field['type'],
		);

		if ( '' !== (string) ( $field['label'] ?? '' ) ) {
			$out['label'] = $field['label'];
		}

		if ( ! in_array( $field['default'] ?? null, array( null, '', array() ), true ) ) {
			$out['default'] = $field['default'];
		}

		foreach ( array( 'min', 'max', 'step', 'max_length', 'rows', 'eases', 'when' ) as $name ) {
			if ( isset( $field[ $name ] ) ) {
				$out[ $name ] = $field[ $name ];
			}
		}

		if ( isset( $field['options'] ) && is_array( $field['options'] ) ) {
			$choices = array();
			$paid    = array();
			foreach ( $field['options'] as $option ) {
				$value     = is_array( $option ) ? ( $option['value'] ?? '' ) : $option;
				$choices[] = $value;
				if ( isset( $pro[ $path . '=' . $value ] ) ) {
					$paid[] = $value;
				}
			}
			$out['choices'] = $choices;
			if ( array() !== $paid ) {
				$out['pro_choices'] = $paid;
			}
		}

		if ( ! empty( $field['pro'] ) || isset( $pro[ $path ] ) ) {
			$out['pro'] = true;
		}

		return $out;
	}

	/**
	 * The top-level parts of an element's motion ('entrance', 'loop', …),
	 * from the field table, so an extension's parts are in it.
	 *
	 * @return list<string>
	 */
	public static function parts(): array {
		$out = array();

		foreach ( array_keys( Fields::all() ) as $path ) {
			$out[ explode( '.', (string) $path )[0] ] = true;
		}

		return array_keys( $out );
	}

	/**
	 * A page's elements, in order, each with its motion when it has some.
	 *
	 * @param int $post_id The page.
	 * @return array<string, mixed>|WP_Error { post_id, title, status, editing, elements: [ { id, type, v4, name, text, motion, children } ], truncated }
	 */
	public static function page( int $post_id ): array|WP_Error {
		$document = self::document( $post_id );

		if ( $document instanceof WP_Error ) {
			return $document;
		}

		$count    = 0;
		$elements = self::tree( self::elements_of( $document ), $count );

		return array(
			'post_id'   => $post_id,
			'title'     => get_the_title( $post_id ),
			'status'    => (string) get_post_status( $post_id ),
			'editing'   => self::is_autosave( $document ) ? 'draft' : 'page',
			'elements'  => $elements,
			'truncated' => $count > self::MAX_ELEMENTS,
		);
	}

	/**
	 * One element's motion as a Spec (a Timeline with its children).
	 *
	 * @param int    $post_id    The page.
	 * @param string $element_id The element.
	 * @return array<string, mixed>|WP_Error
	 */
	public static function get( int $post_id, string $element_id ): array|WP_Error {
		$document = self::document( $post_id );

		if ( $document instanceof WP_Error ) {
			return $document;
		}

		$element = self::find( self::elements_of( $document ), $element_id );

		if ( null === $element ) {
			return self::not_found( $element_id );
		}

		return self::spec_of( $element );
	}

	/**
	 * Write a Spec onto an element and the elements its `children` name
	 * (they must be inside it), then save, unless `dry_run`.
	 *
	 * @param int                  $post_id    The page.
	 * @param string               $element_id The element the Spec is for.
	 * @param mixed                $spec       The Spec.
	 * @param array<string, mixed> $options    mode ('replace': the Spec is each element's whole
	 *                                         motion; 'merge': only what it names changes),
	 *                                         dry_run (validate and report, save nothing).
	 * @return array<string, mixed>|WP_Error { ok, saved, changed, issues, spec, previous, … }
	 */
	public static function set( int $post_id, string $element_id, mixed $spec, array $options = array() ): array|WP_Error {
		$document = self::document( $post_id );

		if ( $document instanceof WP_Error ) {
			return $document;
		}

		$mode    = 'merge' === ( $options['mode'] ?? 'replace' ) ? 'merge' : 'replace';
		$dry_run = ! empty( $options['dry_run'] );
		$tree    = self::elements_of( $document );
		$host    = self::find( $tree, $element_id );

		if ( null === $host ) {
			return self::not_found( $element_id );
		}

		if ( is_array( $spec ) ) {
			$spec['spec'] = $spec['spec'] ?? Spec::VERSION;
			unset( $spec['element'] );
		}

		$checked = Validator::validate( $spec );
		$issues  = $checked['issues'];

		if ( ! $checked['ok'] ) {
			return new WP_Error(
				'weeline_bad_spec',
				__( 'This is not a Motion Spec Weeline can read. Call weeline/describe for the format.', 'weeline' ),
				array(
					'status' => 400,
					'issues' => $issues,
				)
			);
		}

		$previous = self::spec_of( $host );
		$plan     = self::plan( $host, $checked['spec'], $issues );
		$changed  = array();

		foreach ( $plan as $id => $entry ) {
			$element = self::find( $tree, $id );

			if ( null === $element ) {
				continue;
			}

			$settings = self::write_node( $element, $entry['node'], $mode, $issues, $entry['at'] );

			if ( null !== $settings ) {
				$tree      = self::patch( $tree, $id, $settings );
				$changed[] = $id;
			}
		}

		self::check_switches( $tree, $plan, $issues );

		return self::finish( $document, $post_id, $element_id, $tree, $changed, $issues, $previous, $dry_run );
	}

	/**
	 * Take an element's motion away: some parts, or all of it. The elements
	 * inside a Timeline keep theirs.
	 *
	 * @param int      $post_id    The page.
	 * @param string   $element_id The element.
	 * @param string[] $parts      Parts to clear (see parts()); empty for all.
	 * @param bool     $dry_run    Report what would change, save nothing.
	 * @return array<string, mixed>|WP_Error
	 */
	public static function remove( int $post_id, string $element_id, array $parts = array(), bool $dry_run = false ): array|WP_Error {
		$document = self::document( $post_id );

		if ( $document instanceof WP_Error ) {
			return $document;
		}

		$known = self::parts();
		$parts = array_values( array_unique( array_map( 'strval', $parts ) ) );
		$wrong = array_diff( $parts, $known );

		if ( array() !== $wrong ) {
			return new WP_Error(
				'weeline_unknown_part',
				/* translators: 1: the parts asked for, 2: the parts there are. */
				sprintf( __( 'Unknown part: %1$s. The parts are: %2$s.', 'weeline' ), implode( ', ', $wrong ), implode( ', ', $known ) ),
				array( 'status' => 400 )
			);
		}

		$tree = self::elements_of( $document );
		$host = self::find( $tree, $element_id );

		if ( null === $host ) {
			return self::not_found( $element_id );
		}

		$previous = self::spec_of( $host );
		$node     = self::node_of( $host );

		foreach ( array() === $parts ? $known : $parts as $part ) {
			unset( $node[ $part ] );
		}

		$issues   = array();
		$settings = self::write_node( $host, $node, 'replace', $issues, '' );
		$changed  = array();

		if ( null !== $settings ) {
			$tree      = self::patch( $tree, $element_id, $settings );
			$changed[] = $element_id;
		}

		return self::finish( $document, $post_id, $element_id, $tree, $changed, $issues, $previous, $dry_run );
	}

	/**
	 * A link to see the page as it is now, draft included.
	 *
	 * Elementor 4.4+ signs a public link that expires in a few minutes (its
	 * own agent tools' preview), to one revision of the page. Its tool takes
	 * a fresh snapshot of the page and links to it, or to the newest revision
	 * when nothing changed: on a live page that is not always the draft
	 * set-motion wrote. So when the page is read as a draft, the link is
	 * signed here, with Elementor's token, to that draft; otherwise (a page
	 * not yet published, whose snapshot is the change) Elementor's tool makes
	 * it. Without either, the editor's address and the page's, which show the
	 * draft to someone signed in.
	 *
	 * @param int $post_id The page.
	 * @return array<string, mixed>|WP_Error { url, edit_url, expires_at, kind }
	 */
	public static function preview_link( int $post_id ): array|WP_Error {
		$document = self::document( $post_id );

		if ( $document instanceof WP_Error ) {
			return $document;
		}

		$edit = Elementor::$instance->documents->get( $post_id );
		$out  = array(
			'url'        => (string) get_permalink( $post_id ),
			'edit_url'   => $edit instanceof Document ? (string) $edit->get_edit_url() : '',
			'expires_at' => '',
			'kind'       => 'page',
		);

		$revision = 0;
		$expires  = 0;
		$token    = '';

		if ( self::is_autosave( $document ) ) {
			$revision = (int) $document->get_post()->ID;
			$minutes  = defined( self::PREVIEW . '::TTL_MINUTES' ) ? (int) constant( self::PREVIEW . '::TTL_MINUTES' ) : 5;
			$expires  = time() + max( 1, $minutes ) * MINUTE_IN_SECONDS;
			$secret   = self::call( self::TOKEN, 'secret', array() );
			$signed   = is_string( $secret ) ? self::call( self::TOKEN, 'encode', array( $post_id, $revision, $expires, $secret ) ) : null;
			$token    = is_string( $signed ) ? $signed : '';
		} else {
			$maker = self::make( self::PREVIEW );

			if ( null !== $maker && is_callable( array( $maker, 'execute' ) ) ) {
				try {
					$made = call_user_func( array( $maker, 'execute' ), array( 'post_id' => $post_id ) );
				} catch ( \Throwable $e ) {
					$made = null;
				}

				if ( is_array( $made ) && is_string( $made['url'] ?? null ) && '' !== $made['url'] ) {
					$out['url']        = $made['url'];
					$out['expires_at'] = is_string( $made['expires_at'] ?? null ) ? $made['expires_at'] : '';
					$out['kind']       = 'public-preview';
					$revision          = is_numeric( $made['revision_id'] ?? null ) ? (int) $made['revision_id'] : 0;
				}
			}
		}

		if ( '' !== $token ) {
			$query             = defined( self::TOKEN . '::QUERY_ARG' ) ? (string) constant( self::TOKEN . '::QUERY_ARG' ) : 'elementor_preview_token';
			$out['url']        = add_query_arg( $query, rawurlencode( $token ), home_url( '/' ) );
			$out['expires_at'] = gmdate( 'c', $expires );
			$out['kind']       = 'public-preview';
		}

		if ( 'public-preview' === $out['kind'] && $revision > 0 ) {
			self::warm_cache( $revision );
		}

		return $out;
	}

	/**
	 * Render a previewed revision once, so it has its own element cache.
	 *
	 * Elementor's public preview swaps the page's Elementor meta for the
	 * revision's, the element cache included, but only the keys the revision
	 * has. A draft just written has no element cache yet, so the preview
	 * would serve the live page's cached HTML: the page without the change.
	 * Rendered once, the revision stores its own (Document::update_meta()
	 * writes to the revision itself), and the preview shows the draft.
	 *
	 * @param int $revision_id The revision the link shows.
	 */
	private static function warm_cache( int $revision_id ): void {
		if ( 'disable' === get_option( 'elementor_element_cache_ttl', '' ) || 'revision' !== get_post_type( $revision_id ) ) {
			return;
		}

		$cache = get_post_meta( $revision_id, '_elementor_element_cache', true );

		if ( ! empty( $cache ) ) {
			return;
		}

		$document = Elementor::$instance->documents->get( $revision_id, false );

		if ( ! $document instanceof Document ) {
			return;
		}

		ob_start();
		try {
			$document->print_elements_with_wrapper();
		} catch ( \Throwable $e ) {
			unset( $e ); // The link still works; the preview may show the live page.
		} finally {
			ob_end_clean();
		}
	}

	/**
	 * The document to read and write, after the checks: the page exists, is
	 * built with Elementor, and the user may edit it. The current user's
	 * draft of a live page when there is one, as Elementor's tools read it.
	 *
	 * @param int $post_id The page.
	 * @return Document|WP_Error
	 */
	private static function document( int $post_id ): Document|WP_Error {
		if ( ! class_exists( Elementor::class ) || ! did_action( 'elementor/init' ) ) {
			return new WP_Error( 'weeline_no_elementor', __( 'Elementor is not active.', 'weeline' ), array( 'status' => 503 ) );
		}

		if ( $post_id <= 0 || ! get_post( $post_id ) ) {
			return new WP_Error( 'weeline_no_post', __( 'There is no page with this ID.', 'weeline' ), array( 'status' => 404 ) );
		}

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return new WP_Error( 'weeline_cannot_edit', __( 'You are not allowed to edit this page.', 'weeline' ), array( 'status' => 403 ) );
		}

		$main = Elementor::$instance->documents->get( $post_id );

		if ( ! $main instanceof Document || ! $main->is_built_with_elementor() ) {
			return new WP_Error( 'weeline_not_elementor', __( 'This page is not built with Elementor.', 'weeline' ), array( 'status' => 400 ) );
		}

		$document = Elementor::$instance->documents->get_doc_or_auto_save( $post_id, get_current_user_id() );

		return $document instanceof Document ? $document : $main;
	}

	/**
	 * The document's elements.
	 *
	 * @param Document $document The document.
	 * @return array<mixed>
	 */
	private static function elements_of( Document $document ): array {
		return $document->get_elements_data();
	}

	/**
	 * Whether the document is a draft of a live page.
	 *
	 * @param Document $document The document.
	 */
	private static function is_autosave( Document $document ): bool {
		return (int) $document->get_main_id() !== (int) $document->get_post()->ID;
	}

	/**
	 * Elements as the page listing shows them.
	 *
	 * @param array<mixed> $elements Raw elements.
	 * @param int          $count    Elements walked so far.
	 * @return list<array<string, mixed>>
	 */
	private static function tree( array $elements, int &$count ): array {
		$out = array();

		foreach ( $elements as $element ) {
			if ( ! is_array( $element ) || ! is_string( $element['id'] ?? null ) ) {
				continue;
			}

			if ( ++$count > self::MAX_ELEMENTS ) {
				break;
			}

			$type     = self::type_name( $element );
			$settings = is_array( $element['settings'] ?? null ) ? $element['settings'] : array();
			$entry    = array(
				'id'   => $element['id'],
				'type' => $type,
				'v4'   => self::is_v4( $element ),
				'name' => self::name_of( $element, $settings ),
			);

			$text = self::text_of( $settings );

			if ( '' !== $text ) {
				$entry['text'] = $text;
			}

			$node = self::node_of( $element );

			if ( array() !== $node ) {
				$entry['motion'] = $node;
			}

			if ( is_array( $element['elements'] ?? null ) && array() !== $element['elements'] ) {
				$entry['children'] = self::tree( $element['elements'], $count );
			}

			$out[] = $entry;
		}

		return $out;
	}

	/**
	 * An element's type: its widget's name, or its element type.
	 *
	 * @param array<string, mixed> $element Raw element.
	 */
	private static function type_name( array $element ): string {
		$el = is_string( $element['elType'] ?? null ) ? $element['elType'] : '';

		return 'widget' === $el && is_string( $element['widgetType'] ?? null ) ? $element['widgetType'] : $el;
	}

	/**
	 * The name the Navigator shows: the element's own title, or its type's.
	 *
	 * @param array<string, mixed> $element  Raw element.
	 * @param array<string, mixed> $settings Its settings.
	 */
	private static function name_of( array $element, array $settings ): string {
		$own = $settings['_title'] ?? null;

		if ( is_array( $own ) ) {
			$own = $own['value'] ?? null;
		}

		if ( is_string( $own ) && '' !== trim( $own ) ) {
			return self::short( $own );
		}

		$type = self::type_of( $element );

		if ( is_object( $type ) && method_exists( $type, 'get_title' ) ) {
			$title = $type->get_title();
			if ( is_string( $title ) && '' !== $title ) {
				return $title;
			}
		}

		return self::type_name( $element );
	}

	/**
	 * The first text an element shows, short; '' when it has none.
	 *
	 * @param array<string, mixed> $settings The element's settings.
	 */
	private static function text_of( array $settings ): string {
		foreach ( self::TEXT_KEYS as $key ) {
			$value = $settings[ $key ] ?? null;

			// A V4 prop: { $$type, value }, the value sometimes { content }.
			$depth = 0;
			while ( is_array( $value ) && $depth++ < 3 ) {
				$value = $value['value'] ?? $value['content'] ?? null;
			}

			if ( is_string( $value ) ) {
				$text = self::short( $value );
				if ( '' !== $text ) {
					return $text;
				}
			}
		}

		return '';
	}

	/**
	 * Text without markup, on one line, at most MAX_TEXT characters.
	 *
	 * @param string $text The text.
	 */
	private static function short( string $text ): string {
		$text = trim( (string) preg_replace( '/\s+/u', ' ', wp_strip_all_tags( $text ) ) );

		return mb_strlen( $text ) > self::MAX_TEXT ? rtrim( mb_substr( $text, 0, self::MAX_TEXT - 1 ) ) . '…' : $text;
	}

	/**
	 * The element registered for a raw element: its widget, or its element type.
	 *
	 * @param array<string, mixed> $element Raw element.
	 * @return object|null
	 */
	private static function type_of( array $element ): ?object {
		$el = is_string( $element['elType'] ?? null ) ? $element['elType'] : '';

		if ( 'widget' === $el ) {
			$type = Elementor::$instance->widgets_manager->get_widget_types( is_string( $element['widgetType'] ?? null ) ? $element['widgetType'] : '' );
		} else {
			$type = '' !== $el ? Elementor::$instance->elements_manager->get_element_types( $el ) : null;
		}

		return is_object( $type ) ? $type : null;
	}

	/**
	 * Whether a raw element is a V4 (atomic) one, whose motion is its `weeline` prop.
	 *
	 * @param array<string, mixed> $element Raw element.
	 */
	private static function is_v4( array $element ): bool {
		return Atomic::is_supported() && Atomic::is_atomic( self::type_of( $element ) );
	}

	/**
	 * An element's own motion as a Spec node (no `spec`, `element`, `children`).
	 *
	 * @param array<string, mixed> $element Raw element.
	 * @return array<string, mixed>
	 */
	private static function node_of( array $element ): array {
		$settings = is_array( $element['settings'] ?? null ) ? $element['settings'] : array();

		if ( self::is_v4( $element ) ) {
			$prop = Atomic::clean_prop( $settings[ Atomic::PROP ] ?? null );
			$node = null === $prop ? array() : $prop['value'];
		} else {
			$node = Mapper::from_settings( $settings );
		}

		unset( $node['spec'], $node['element'], $node['children'] );

		return $node;
	}

	/**
	 * Whether a raw element is a Timeline.
	 *
	 * @param array<string, mixed> $element Raw element.
	 */
	private static function is_timeline( array $element ): bool {
		$node = self::node_of( $element );

		return 'timeline' === ( $node['entrance']['type'] ?? '' );
	}

	/**
	 * An element as a Spec: its motion and, for a Timeline, every element
	 * inside it with motion, in page order (Spec::from_element(), V4 too).
	 *
	 * @param array<string, mixed> $element Raw element.
	 * @return array<string, mixed>
	 */
	private static function spec_of( array $element ): array {
		$spec = array(
			'spec'    => Spec::VERSION,
			'element' => (string) ( $element['id'] ?? '' ),
		) + self::node_of( $element );

		if ( self::is_timeline( $element ) ) {
			$spec['children'] = self::inside( is_array( $element['elements'] ?? null ) ? $element['elements'] : array() );
		}

		return $spec;
	}

	/**
	 * The elements with motion inside a Timeline, in page order; a Timeline
	 * inside it brings its own children.
	 *
	 * @param array<mixed> $elements Raw elements.
	 * @return list<array<string, mixed>>
	 */
	private static function inside( array $elements ): array {
		$out = array();

		foreach ( $elements as $element ) {
			if ( ! is_array( $element ) ) {
				continue;
			}

			$node     = self::node_of( $element );
			$timeline = 'timeline' === ( $node['entrance']['type'] ?? '' );

			if ( array() !== $node ) {
				$entry = array( 'element' => (string) ( $element['id'] ?? '' ) ) + $node;
				if ( $timeline ) {
					$entry['children'] = self::inside( is_array( $element['elements'] ?? null ) ? $element['elements'] : array() );
				}
				$out[] = $entry;
			}

			if ( ! $timeline && is_array( $element['elements'] ?? null ) ) {
				$out = array_merge( $out, self::inside( $element['elements'] ) );
			}
		}

		return $out;
	}

	/**
	 * The element with this id, anywhere in the tree; null when there is none.
	 *
	 * @param array<mixed> $elements Raw elements.
	 * @param string       $id       The id.
	 * @return array<string, mixed>|null
	 */
	private static function find( array $elements, string $id ): ?array {
		foreach ( $elements as $element ) {
			if ( ! is_array( $element ) ) {
				continue;
			}

			if ( ( $element['id'] ?? null ) === $id ) {
				return $element;
			}

			if ( is_array( $element['elements'] ?? null ) ) {
				$found = self::find( $element['elements'], $id );
				if ( null !== $found ) {
					return $found;
				}
			}
		}

		return null;
	}

	/**
	 * The tree with one element's settings replaced.
	 *
	 * @param array<mixed>         $elements Raw elements.
	 * @param string               $id       The element.
	 * @param array<string, mixed> $settings Its new settings.
	 * @return array<mixed>
	 */
	private static function patch( array $elements, string $id, array $settings ): array {
		foreach ( $elements as $i => $element ) {
			if ( ! is_array( $element ) ) {
				continue;
			}

			if ( ( $element['id'] ?? null ) === $id ) {
				$element['settings'] = array() === $settings ? (object) array() : $settings;
				$elements[ $i ]      = $element;
				return $elements;
			}

			if ( is_array( $element['elements'] ?? null ) ) {
				$elements[ $i ]['elements'] = self::patch( $element['elements'], $id, $settings );
			}
		}

		return $elements;
	}

	/**
	 * The elements a validated Spec names, the host first: id => { node, at }.
	 * A child must be inside the host; one that is not is reported and left out.
	 *
	 * @param array<string, mixed>                                     $host   The host element.
	 * @param array<string, mixed>                                     $spec   The validated Spec.
	 * @param list<array{path: string, code: string, message: string}> $issues Issues, added to.
	 * @return array<string, array{node: array<string, mixed>, at: string}>
	 */
	private static function plan( array $host, array $spec, array &$issues ): array {
		$out  = array(
			(string) $host['id'] => array(
				'node' => $spec,
				'at'   => '',
			),
		);
		$kids = is_array( $host['elements'] ?? null ) ? $host['elements'] : array();

		$walk = static function ( array $nodes, string $at ) use ( &$walk, &$out, &$issues, $kids ): void {
			foreach ( $nodes as $i => $node ) {
				$path = $at . 'children.' . $i;
				$id   = is_array( $node ) && is_string( $node['element'] ?? null ) ? $node['element'] : '';

				if ( '' === $id || isset( $out[ $id ] ) || null === self::find( $kids, $id ) ) {
					$issues[] = array(
						'path'    => $path . '.element',
						'code'    => 'not-found',
						'message' => Validator::message( 'not-found' ),
					);
					continue;
				}

				$out[ $id ] = array(
					'node' => $node,
					'at'   => $path . '.',
				);

				if ( is_array( $node['children'] ?? null ) ) {
					$walk( $node['children'], $path . '.' );
				}
			}
		};

		$walk( is_array( $spec['children'] ?? null ) ? $spec['children'] : array(), '' );

		return $out;
	}

	/**
	 * Report a part that was given settings but is left switched off: it is
	 * saved, and it does not play. Every part (and some sub-parts) has a
	 * switch, a `….type` choice or a `….on` flag, which the editor shows as
	 * the part's first control (Entrance, Interaction, Loop, SVG Draw…).
	 * Writing only an effect and leaving the switch alone is an agent's
	 * likeliest mistake, so it is told which switch to set.
	 *
	 * @param list<array<string, mixed>>                                   $tree   The elements, as written.
	 * @param array<string, array{node: array<string, mixed>, at: string}> $plan   The elements written.
	 * @param list<array{path: string, code: string, message: string}>     $issues Issues, added to.
	 */
	private static function check_switches( array $tree, array $plan, array &$issues ): void {
		$switches = self::switches();

		foreach ( $plan as $id => $entry ) {
			$node = $entry['node'];
			unset( $node['spec'], $node['element'], $node['children'] );
			$given = self::leaves( $node, '' );

			if ( array() === $given ) {
				continue;
			}

			$element = self::find( $tree, (string) $id );
			$now     = null === $element ? array() : self::spec_of( $element );

			foreach ( $switches as $switch => $prefix ) {
				if ( Mapper::has( $node, $switch ) || ! self::any_under( $given, $prefix, $switch ) ) {
					continue;
				}

				$value = Mapper::has( $now, $switch ) ? Mapper::get( $now, $switch ) : null;

				if ( null === $value || '' === $value || false === $value ) {
					$issues[] = array(
						'path'    => $entry['at'] . $switch,
						'code'    => 'off',
						'message' => Validator::message( 'off' ),
					);
				}
			}
		}
	}

	/**
	 * The switches of the parts, from the field table: switch path => the
	 * prefix of the fields it switches on (`interaction.type` =>
	 * `interaction.`). A `….type` choice or a `….on` flag.
	 *
	 * @return array<string, string>
	 */
	private static function switches(): array {
		$out = array();

		foreach ( Fields::all() as $path => $field ) {
			$path  = (string) $path;
			$parts = explode( '.', $path );
			$last  = array_pop( $parts );

			if ( array() === $parts ) {
				continue;
			}

			if ( ( 'on' === $last && 'bool' === $field['base'] ) || ( 'type' === $last && 'enum' === $field['base'] ) ) {
				$out[ $path ] = implode( '.', $parts ) . '.';
			}
		}

		return $out;
	}

	/**
	 * The dotted paths of a node's values.
	 *
	 * @param array<string, mixed> $node A node.
	 * @param string               $at   The path so far.
	 * @return list<string>
	 */
	private static function leaves( array $node, string $at ): array {
		$out = array();

		foreach ( $node as $key => $value ) {
			$path = $at . $key;

			if ( is_array( $value ) && array() !== $value && ! array_is_list( $value ) ) {
				$out = array_merge( $out, self::leaves( $value, $path . '.' ) );
			} else {
				$out[] = $path;
			}
		}

		return $out;
	}

	/**
	 * Whether a path other than the switch itself starts with a prefix.
	 *
	 * @param string[] $paths  Paths.
	 * @param string   $prefix A prefix, ending in a dot.
	 * @param string   $toggle The switch.
	 */
	private static function any_under( array $paths, string $prefix, string $toggle ): bool {
		foreach ( $paths as $path ) {
			if ( $path !== $toggle && str_starts_with( $path, $prefix ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * One element's settings with a Spec node written into them, or null when
	 * nothing changes. Only settings the element has a control for are
	 * written (a field it lacks is reported `no-control`), as in the editor.
	 *
	 * @param array<string, mixed>                                     $element Raw element.
	 * @param array<string, mixed>                                     $node    The node (its `children` are ignored).
	 * @param string                                                   $mode    'replace' or 'merge'.
	 * @param list<array{path: string, code: string, message: string}> $issues  Issues, added to.
	 * @param string                                                   $at      The node's path, for issues.
	 * @return array<string, mixed>|null
	 */
	private static function write_node( array $element, array $node, string $mode, array &$issues, string $at ): ?array {
		unset( $node['spec'], $node['element'], $node['children'] );

		$settings = is_array( $element['settings'] ?? null ) ? $element['settings'] : array();
		$v4       = self::is_v4( $element );
		$controls = self::controls( $element, $v4 );
		$values   = Mapper::to_settings( $node, array( 'mode' => $mode ) );

		foreach ( Fields::all() as $path => $field ) {
			if ( ! isset( $controls[ (string) $field['key'] ] ) && ( Mapper::has( $node, (string) $path ) || ( isset( $field['raw'] ) && Mapper::has( $node, (string) $field['raw'] ) ) ) ) {
				$issues[] = array(
					'path'    => $at . $path,
					'code'    => 'no-control',
					'message' => Validator::message( 'no-control' ),
				);
			}
		}

		// What the element's motion is now, as settings: a V4 element's from
		// its node (every field at its default unless the node says otherwise).
		$now = $v4 ? Mapper::to_settings( self::node_of( $element ) ) : $settings;
		$new = $now;

		foreach ( $values as $key => $value ) {
			if ( '__globals__' === $key || ! isset( $controls[ $key ] ) ) {
				continue;
			}
			$new[ $key ] = $value;
		}

		if ( is_array( $values['__globals__'] ?? null ) ) {
			$globals = is_array( $new['__globals__'] ?? null ) ? $new['__globals__'] : array();
			foreach ( $values['__globals__'] as $key => $ref ) {
				if ( ! isset( $controls[ $key ] ) ) {
					continue;
				}
				if ( '' !== $ref ) {
					$globals[ $key ] = $ref;
				} elseif ( ! empty( $globals[ $key ] ) ) {
					$globals[ $key ] = '';
				}
			}
			if ( array() !== array_filter( $globals ) || isset( $new['__globals__'] ) ) {
				$new['__globals__'] = $globals;
			}
		}

		if ( $v4 ) {
			$before = self::node_of( $element );
			$after  = Mapper::from_settings( $new );

			// Parts no field here knows (an extension that is switched off) stay.
			foreach ( array_diff_key( $before, array_flip( self::parts() ) ) as $part => $value ) {
				$after[ $part ] = $value;
			}

			$after = Atomic::clean_node( $after );

			if ( Mapper::same( Atomic::clean_node( $before ), $after ) ) {
				return null;
			}

			if ( array() === $after ) {
				unset( $settings[ Atomic::PROP ] );
			} else {
				$settings[ Atomic::PROP ] = array(
					'$$type' => Atomic::PROP_TYPE,
					'value'  => $after,
				);
			}

			return $settings;
		}

		// Classic: a setting back at its control's default is not stored, as
		// Elementor does not store it.
		foreach ( $values as $key => $value ) {
			if ( '__globals__' !== $key && isset( $controls[ $key ] ) && array_key_exists( 'default', $controls[ $key ] ) && Mapper::same( $new[ $key ] ?? null, $controls[ $key ]['default'] ) ) {
				unset( $new[ $key ] );
			}
		}

		return Mapper::same( Mapper::from_settings( $settings ), Mapper::from_settings( $new ) ) && ( $settings['__globals__'] ?? null ) === ( $new['__globals__'] ?? null ) ? null : $new;
	}

	/**
	 * The Weeline controls an element is written with, by key. A V4 element
	 * has none of its own: it borrows a classic Container's (one that holds
	 * others) or a classic widget's, as the editor does (editor/atomic.js).
	 *
	 * @param array<string, mixed> $element Raw element.
	 * @param bool                 $v4      Whether it is a V4 element.
	 * @return array<string, array<string, mixed>>
	 */
	private static function controls( array $element, bool $v4 ): array {
		if ( $v4 ) {
			$type = 'widget' === ( $element['elType'] ?? '' )
				? Elementor::$instance->widgets_manager->get_widget_types( 'heading' )
				: Elementor::$instance->elements_manager->get_element_types( 'container' );
		} else {
			$type = self::type_of( $element );
		}

		if ( ! is_object( $type ) || ! method_exists( $type, 'get_controls' ) ) {
			return array();
		}

		$keys = array();
		foreach ( Fields::all() as $field ) {
			$keys[ (string) $field['key'] ] = true;
		}

		$out = array();
		foreach ( (array) $type->get_controls() as $name => $control ) {
			if ( is_array( $control ) && ( isset( $keys[ $name ] ) || str_starts_with( (string) $name, 'weeline_' ) ) ) {
				$out[ (string) $name ] = $control;
			}
		}

		return $out;
	}

	/**
	 * Save the changed tree (unless a dry run) and say what happened.
	 *
	 * @param Document                                                 $document   The document read.
	 * @param int                                                      $post_id    The page.
	 * @param string                                                   $element_id The element the call was for.
	 * @param array<mixed>                                             $tree       The tree, changed.
	 * @param string[]                                                 $changed    Elements whose settings changed.
	 * @param list<array{path: string, code: string, message: string}> $issues     Issues.
	 * @param array<string, mixed>                                     $previous   The element's Spec before.
	 * @param bool                                                     $dry_run    Save nothing.
	 * @return array<string, mixed>|WP_Error
	 */
	private static function finish( Document $document, int $post_id, string $element_id, array $tree, array $changed, array $issues, array $previous, bool $dry_run ): array|WP_Error {
		$out = array(
			'ok'       => true,
			'saved'    => false,
			'dry_run'  => $dry_run,
			'changed'  => $changed,
			'issues'   => $issues,
			'previous' => $previous,
		);

		if ( $dry_run || array() === $changed ) {
			$host        = self::find( $tree, $element_id );
			$out['spec'] = null === $host ? $previous : self::spec_of( $host );
			return $out;
		}

		$blocked = self::blocked( $post_id );

		if ( $blocked instanceof WP_Error ) {
			return $blocked;
		}

		$written = self::save( $document, $tree );

		if ( $written instanceof WP_Error ) {
			return $written;
		}

		self::mark_changed( $post_id );

		$after        = self::get( $post_id, $element_id );
		$out['spec']  = is_array( $after ) ? $after : array();
		$out['saved'] = true;
		$out['live']  = in_array( get_post_status( $post_id ), array( 'publish', 'private' ), true );
		$out['note']  = $out['live']
			? __( 'Saved to the page’s draft: the live page is unchanged until it is published (in the Elementor editor, or with elementor/publish-document).', 'weeline' )
			: __( 'Saved to the page.', 'weeline' );

		$editor = self::own_editor_note( $post_id );
		if ( '' !== $editor ) {
			$out['note'] .= ' ' . $editor;
		}

		return $out;
	}

	/**
	 * Whether a write must wait: Elementor's own check (the page is open in
	 * an editor with changes not yet saved) when it has one; otherwise,
	 * someone else has the page open.
	 *
	 * @param int $post_id The page.
	 * @return WP_Error|null
	 */
	private static function blocked( int $post_id ): ?WP_Error {
		if ( has_filter( 'elementor/mcp/pre_execute_guard' ) ) {
			/** This filter is documented in Elementor's MCP module (Abstract_Ability::execute_guarded()). */
			$guard = apply_filters( 'elementor/mcp/pre_execute_guard', null, array( 'post_id' => $post_id ) ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound, WordPress.NamingConventions.ValidHookName.UseUnderscores -- Elementor's hook.
			return $guard instanceof WP_Error ? $guard : null;
		}

		if ( ! function_exists( 'wp_check_post_lock' ) ) {
			require_once ABSPATH . 'wp-admin/includes/post.php';
		}

		if ( wp_check_post_lock( $post_id ) ) {
			return new WP_Error(
				'weeline_page_open',
				__( 'Someone has this page open in the editor. Ask them to save and close it, then try again.', 'weeline' ),
				array( 'status' => 409 )
			);
		}

		return null;
	}

	/**
	 * Save the elements as Elementor's agent tools do: a draft stays a
	 * draft; a live page gets them in its draft (the current user's
	 * autosave), so the live page is unchanged until it is published.
	 *
	 * @param Document     $document The document read.
	 * @param array<mixed> $tree     The elements.
	 * @return true|WP_Error
	 */
	private static function save( Document $document, array $tree ): bool|WP_Error {
		$mutator = self::call( self::MUTATOR, 'instance' );

		if ( is_object( $mutator ) && is_callable( array( $mutator, 'save_as_draft' ) ) ) {
			$result = call_user_func( array( $mutator, 'save_as_draft' ), $document, $tree, true );
			if ( $result instanceof WP_Error ) {
				return $result;
			}
			return $result ? true : self::save_failed();
		}

		// Elementor before its Document_Mutator: the same, by hand.
		$main   = Elementor::$instance->documents->get( (int) $document->get_main_id() );
		$target = $document;

		if ( $main instanceof Document && in_array( get_post_status( $main->get_main_id() ), array( 'publish', 'private' ), true ) ) {
			$autosave = $main->get_autosave( 0, true );
			$target   = $autosave instanceof Document ? $autosave : null;
		}

		if ( ! $target instanceof Document ) {
			return self::save_failed();
		}

		return $target->save( array( 'elements' => $tree ) ) ? true : self::save_failed();
	}

	/**
	 * Tell an editor that has this page open that it changed (Elementor 4.4+:
	 * it offers to reload instead of overwriting the change at its next save).
	 *
	 * @param int $post_id The page.
	 */
	private static function mark_changed( int $post_id ): void {
		self::call( self::SYNC, 'set_mcp_mutation', array( $post_id ) );
	}

	/**
	 * A note when the current user has the page open in the editor.
	 *
	 * @param int $post_id The page.
	 */
	private static function own_editor_note( int $post_id ): string {
		if ( true === self::call( self::SYNC, 'is_own_editor_open', array( $post_id ) ) ) {
			return __( 'The Elementor editor is open on this page: tell the person to choose Reload when it asks, before editing there again, or its next save will overwrite this change.', 'weeline' );
		}

		return '';
	}

	/**
	 * Call a static method Elementor has only in some versions; null when this
	 * one has not. The class is a string so that its absence is a runtime
	 * fact, not a compile-time one.
	 *
	 * @param string       $class_name The class.
	 * @param string       $method     The method.
	 * @param array<mixed> $args       Its arguments.
	 */
	private static function call( string $class_name, string $method, array $args = array() ): mixed {
		$callable = array( $class_name, $method );

		return class_exists( $class_name ) && is_callable( $callable ) ? call_user_func_array( $callable, $args ) : null;
	}

	/**
	 * An object of a class Elementor has only in some versions; null when this one has not.
	 *
	 * @param string $class_name The class.
	 */
	private static function make( string $class_name ): ?object {
		return class_exists( $class_name ) ? new $class_name() : null;
	}

	/**
	 * The error for a save Elementor did not make.
	 */
	private static function save_failed(): WP_Error {
		return new WP_Error( 'weeline_save_failed', __( 'Elementor could not save the page.', 'weeline' ), array( 'status' => 500 ) );
	}

	/**
	 * The error for an element that is not on the page.
	 *
	 * @param string $element_id The element.
	 */
	private static function not_found( string $element_id ): WP_Error {
		return new WP_Error(
			'weeline_no_element',
			/* translators: %s: an element's ID. */
			sprintf( __( 'There is no element %s on this page. Call weeline/get-page-motion for the IDs.', 'weeline' ), $element_id ),
			array( 'status' => 404 )
		);
	}
}
