<?php
/**
 * The Motion Spec: one format for an element's motion.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline;

use Weeline\Elementor\EntranceTab;
use Weeline\Elementor\ScrollEffects;
use Weeline\Elementor\Vocabulary;
use Weeline\Spec\Clean;
use Weeline\Spec\Fields;
use Weeline\Spec\Mapper;
use Weeline\Spec\SaveGuard;
use Weeline\Spec\Validator;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * A versioned JSON description of one element's motion and, for a Timeline,
 * its children's — what copy / paste, saved presets (Weeline Pro), the
 * Library and the AI Motion Assistant (Weeline Pro) all read and write.
 * One format, one validator, one table kept in step with the controls.
 *
 *   { "spec": 1, "element": "a1b2c3",
 *     "entrance": { "type": "timeline" },
 *     "timeline": { "trigger": "visible" },
 *     "children": [
 *       { "element": "d4e5f6", "entrance": { "type": "reveal", "effect": "fade-up", "at": 0, "duration": 0.6, "ease": "smooth" } },
 *       { "element": "g7h8i9", "entrance": { "type": "reveal", "effect": "blur-in", "at": 0.25 } }
 *     ] }
 *
 * The format itself — every path, how Sequence Position is written, what
 * an absent key means — is documented in assets/src/js/spec/README.md, which
 * ships with the plugin. The editor's side is `window.weeline.spec`
 * (assets/src/js/spec/).
 *
 * Extensions add their parts through the `weeline_spec_schema` filter
 * (Spec\Fields::all()). Free contains no AI code, keys, prompts or calls
 * (D-23) and registers no Abilities (D-25); a wrapper for outside agents
 * would call validate() / from_element() / describe() as they are.
 */
final class Spec {

	/**
	 * The format version this Weeline reads and writes.
	 */
	public const VERSION = 1;

	/**
	 * Hook the save-time check (Spec\SaveGuard).
	 */
	public static function register(): void {
		SaveGuard::register();
	}

	/**
	 * Validate a Spec: what is refused is left out, what can be brought into
	 * line is, and both are reported.
	 *
	 * @param mixed $spec A decoded Spec.
	 * @return array{ok: bool, spec: array<string, mixed>, issues: list<array{path: string, code: string, message: string}>}
	 */
	public static function validate( mixed $spec ): array {
		return Validator::validate( $spec );
	}

	/**
	 * One element's settings as a Spec (no children).
	 *
	 * @param array<string, mixed> $settings The element's settings.
	 * @param string               $element  Its id, '' to leave it out.
	 * @return array<string, mixed>
	 */
	public static function from_settings( array $settings, string $element = '' ): array {
		$spec = array( 'spec' => self::VERSION );

		if ( '' !== $element ) {
			$spec['element'] = $element;
		}

		return $spec + Mapper::from_settings( $settings );
	}

	/**
	 * A Spec as one element's settings. The Spec is validated first;
	 * `children` are not part of an element's own settings.
	 *
	 * @param mixed                $spec    A Spec (or a node of one).
	 * @param array<string, mixed> $options See Spec\Mapper::to_settings(): mode, scope, except.
	 * @return array<string, mixed>
	 */
	public static function to_settings( mixed $spec, array $options = array() ): array {
		$checked = Validator::validate( is_array( $spec ) ? array( 'spec' => self::VERSION ) + $spec : $spec );

		return $checked['ok'] ? Mapper::to_settings( $checked['spec'], $options ) : array();
	}

	/**
	 * An element as Elementor stores it (`id`, `settings`, `elements`) as a
	 * Spec: its own motion and, for a Timeline, every element inside it that
	 * has motion, in page order (a Timeline inside it brings its own
	 * children) — the same as `weeline.spec.read()` in the editor.
	 *
	 * @param array<string, mixed> $element Raw element data.
	 * @return array<string, mixed>
	 */
	public static function from_element( array $element ): array {
		$settings = is_array( $element['settings'] ?? null ) ? $element['settings'] : array();
		$spec     = self::from_settings( $settings, is_string( $element['id'] ?? null ) ? $element['id'] : '' );

		if ( 'timeline' === ( $settings['weeline_type'] ?? '' ) ) {
			$spec['children'] = self::inside( is_array( $element['elements'] ?? null ) ? $element['elements'] : array() );
		}

		return $spec;
	}

	/**
	 * The elements with motion inside a Timeline, in page order.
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

			$node = self::from_element( $element );
			unset( $node['spec'] );

			if ( array() !== array_diff_key( $node, array_flip( Fields::RESERVED ) ) ) {
				$out[] = $node;
			}

			$settings = is_array( $element['settings'] ?? null ) ? $element['settings'] : array();

			if ( 'timeline' !== ( $settings['weeline_type'] ?? '' ) && is_array( $element['elements'] ?? null ) ) {
				$out = array_merge( $out, self::inside( $element['elements'] ) );
			}
		}

		return $out;
	}

	/**
	 * One element's settings cleaned as at save (Spec\SaveGuard).
	 *
	 * @param array<mixed> $settings Stored settings.
	 * @return array<mixed>
	 */
	public static function clean_settings( array $settings ): array {
		return SaveGuard::settings( $settings );
	}

	/**
	 * Everything a writer of Specs may use — every field with its type,
	 * default, range and choices (marked when they need Weeline Pro), the
	 * effect library, easings, loops, Hover / Click effects and the limits.
	 * Built from the controls and the Vocabulary, so it never drifts from
	 * the plugin. Printed into the editor config as `spec`
	 * (`weeline.spec.describe()`).
	 *
	 * @return array<string, mixed>
	 */
	public static function describe(): array {
		$fields = array();
		$pro    = array();

		foreach ( Fields::all() as $path => $field ) {
			$out = array(
				'path'    => $path,
				'key'     => $field['key'],
				'type'    => $field['type'],
				'base'    => $field['base'],
				'default' => self::spec_default( $field ),
			);

			// What the control stores when the field is left out.
			$out['setting_default'] = $field['default'] ?? '';

			foreach ( array( 'label', 'min', 'max', 'step', 'on', 'raw', 'max_length', 'store' ) as $name ) {
				if ( isset( $field[ $name ] ) ) {
					$out[ $name ] = $field[ $name ];
				}
			}

			if ( 'effects' === $field['base'] ) {
				// The rows, each with the directions it offers, and every setting they are stored in.
				$out['rows']  = ScrollEffects::table();
				$out['eases'] = array_keys( Easing::options() );
				$out['keys']  = array_keys( Mapper::write_effects( array() ) );
			}

			if ( isset( $field['when'] ) && is_array( $field['when'] ) ) {
				$out['when'] = self::when( $field['when'] );
			}

			if ( isset( $field['options'] ) && is_array( $field['options'] ) ) {
				$free           = is_array( $field['free'] ?? null ) ? array_map( 'strval', $field['free'] ) : null;
				$out['options'] = array();

				// An enum's options are value => label; a list's are the values.
				$choices = 'list' === $field['base'] ? array_combine( $field['options'], $field['options'] ) : $field['options'];

				foreach ( $choices as $value => $label ) {
					$option = array(
						'value' => (string) $value,
						'label' => (string) $label,
					);

					if ( null !== $free && ! in_array( (string) $value, $free, true ) ) {
						$option['pro'] = true;
						$pro[]         = $path . '=' . $value;
					}

					$out['options'][] = $option;
				}
			}

			if ( $field['pro'] ) {
				$out['pro'] = true;
				$pro[]      = $path;
			}

			if ( ! $field['control'] ) {
				$out['control'] = false;
			}

			$fields[] = $out;
		}

		return array(
			'spec'         => self::VERSION,
			'fields'       => $fields,
			'reserved'     => Fields::RESERVED,
			'limits'       => Clean::LIMITS,
			'effects'      => self::effects(),
			'easings'      => self::easings(),
			'loops'        => self::loops(),
			'interactions' => self::interactions(),
			'pro'          => $pro,
		);
	}

	/**
	 * A field's `when` with switch values as Spec values (true / false).
	 *
	 * @param array<string, mixed> $when Spec path (`path!` negated) => setting value(s).
	 * @return array<string, mixed>
	 */
	private static function when( array $when ): array {
		$fields = Fields::all();
		$out    = array();

		foreach ( $when as $path => $value ) {
			$field = $fields[ rtrim( (string) $path, '!' ) ] ?? null;

			if ( is_array( $field ) && 'bool' === $field['base'] ) {
				$on    = (string) ( $field['on'] ?? 'yes' );
				$value = is_array( $value ) ? array_map( static fn( $v ): bool => $on === $v, $value ) : $on === $value;
			}

			$out[ (string) $path ] = $value;
		}

		return $out;
	}

	/**
	 * A field's default as a Spec value; null for an empty one.
	 *
	 * @param array<string, mixed> $field The field.
	 */
	private static function spec_default( array $field ): mixed {
		if ( 'position' === $field['base'] ) {
			return null;
		}

		$value = Mapper::default_value( $field );

		return '' === $value ? null : $value;
	}

	/**
	 * The effect library: label, group, what each starts from, its own ease.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private static function effects(): array {
		$table = Vocabulary::table();
		$out   = array();

		foreach ( $table['presets'] as $key => $preset ) {
			$key   = (string) $key;
			$group = is_array( $preset ) ? (string) ( $preset[0] ?? '' ) : '';
			$from  = array();

			foreach ( Vocabulary::base( $key ) as $name => $value ) {
				if ( Vocabulary::NEUTRAL[ $name ] !== $value ) {
					$from[ $name ] = $value;
				}
			}

			$effect = array(
				'label' => self::plain( Vocabulary::preset_label( $key ) ),
				'group' => $group,
				'from'  => $from,
			);

			if ( '' !== Vocabulary::preset_ease( $key ) ) {
				$effect['ease'] = Vocabulary::preset_ease( $key );
			}

			$out[ $key ] = $effect;
		}

		return $out;
	}

	/**
	 * The named easings: label, CSS curve, the motion kit's name.
	 *
	 * @return array<string, array<string, string>>
	 */
	private static function easings(): array {
		$labels = Easing::options();
		$out    = array();

		foreach ( Vocabulary::table()['ease'] as $key => $engine ) {
			$key         = (string) $key;
			$out[ $key ] = array(
				'label'  => self::plain( (string) ( $labels[ $key ] ?? $key ) ),
				'css'    => (string) ( Easing::CURVES[ $key ] ?? '' ),
				'engine' => is_string( $engine ) ? $engine : '',
			);
		}

		return $out;
	}

	/**
	 * The loops: label, what each moves, whether Reverse applies.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private static function loops(): array {
		$labels = EntranceTab::loop_options();
		$out    = array();

		foreach ( array_keys( Vocabulary::table()['loops'] ) as $key ) {
			$key         = (string) $key;
			$out[ $key ] = array(
				'label'      => self::plain( (string) ( $labels[ $key ] ?? $key ) ),
				'moves'      => Vocabulary::loop( $key ) ?? array(),
				'reversible' => ! Vocabulary::loop_undirected( $key ),
			);
		}

		return $out;
	}

	/**
	 * Hover / Click effects: label and the values each moves to.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private static function interactions(): array {
		$labels = Fields::all()['interaction.effect']['options'] ?? array();
		$out    = array();

		foreach ( array_keys( Vocabulary::table()['interactions'] ) as $key ) {
			$key         = (string) $key;
			$out[ $key ] = array(
				'label' => (string) ( is_array( $labels ) ? ( $labels[ $key ] ?? $key ) : $key ),
				'to'    => Vocabulary::interaction( $key ),
			);
		}

		return $out;
	}

	/**
	 * A translated label as plain text.
	 *
	 * @param string $text Label (escaped for HTML).
	 */
	private static function plain( string $text ): string {
		return html_entity_decode( wp_strip_all_tags( $text ), ENT_QUOTES, 'UTF-8' );
	}
}
