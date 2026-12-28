<?php
/**
 * Weeline — registers the Weeline widgets and their editor category.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor\Widgets;

defined( 'ABSPATH' ) || exit;

/**
 * Adds the "Weeline" category to Elementor's widget panel and the widgets
 * that sit in it. Elementor Free hooks only: nothing here needs Elementor Pro.
 */
final class Registrar {

	/**
	 * The editor category's id: stored by Elementor in no document, but the
	 * widgets name it, so it is permanent like the widget names.
	 */
	public const CATEGORY = 'weeline-motion';

	/**
	 * Hook the category and the widgets.
	 */
	public static function register(): void {
		add_action( 'elementor/elements/categories_registered', array( self::class, 'add_category' ) );
		add_action( 'elementor/widgets/register', array( self::class, 'add_widgets' ) );
	}

	/**
	 * Add the Weeline category to the widget panel, after Elementor's own
	 * and before the theme's and other plugins'.
	 *
	 * @param \Elementor\Elements_Manager $elements Elementor's elements manager.
	 */
	public static function add_category( $elements ): void {
		$elements->add_category(
			self::CATEGORY,
			array(
				'title' => esc_html__( 'Weeline', 'weeline' ),
				'icon'  => 'eicon-animation',
			)
		);
	}

	/**
	 * Register the widgets.
	 *
	 * @param \Elementor\Widgets_Manager $widgets Elementor's widgets manager.
	 */
	public static function add_widgets( $widgets ): void {
		$widgets->register( new AnimatedText() );
		$widgets->register( new Image() );
	}
}
