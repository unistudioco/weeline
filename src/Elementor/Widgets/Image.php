<?php
/**
 * Weeline Image — Elementor Free widget.
 *
 * One image and the motion a picture is usually given:
 *
 *   Parallax   it drifts inside its frame as the page scrolls (engine/parallax.js)
 *   Reveal     it is uncovered as it scrolls into view, zooming out (engine/image.js)
 *   Hover      it zooms, or a second image takes its place (CSS only)
 *
 * plus the plain things: size, shape and fit, a link and a caption.
 *
 * Markup, from the outside in: `figure.weeline-image` holds the frame and the
 * caption; `.weeline-image__frame` clips the picture and is what Reveal
 * uncovers; `.weeline-image__media` holds the image or both, and is what
 * Parallax and the zoom-out move; the images are what hover moves. So the
 * three run together.
 *
 * The image is complete without JavaScript, and still for a visitor who
 * prefers less motion.
 *
 * Ported from the NS Framework's Image widget (@62ac893), its motion parts.
 *
 * @package Weeline
 */

declare( strict_types = 1 );

namespace Weeline\Elementor\Widgets;

use Elementor\Controls_Manager;
use Elementor\Group_Control_Border;
use Elementor\Group_Control_Box_Shadow;
use Elementor\Group_Control_Image_Size;
use Elementor\Group_Control_Typography;
use Elementor\Utils;
use Weeline\Elementor\Module;
use Weeline\Elementor\ScrollTab;
use Weeline\Elementor\Vocabulary;
use Weeline\Site\SiteMotion;
use Weeline\Support\Easing;

defined( 'ABSPATH' ) || exit;

/**
 * An image with parallax, a scroll reveal and hover motion.
 */
final class Image extends \Elementor\Widget_Base {

	/**
	 * The widget's name, stored in pages: permanent.
	 */
	public const NAME = 'weeline-image';

	/**
	 * The Reveal choices engine/image.js knows.
	 */
	private const REVEALS = array( 'up', 'down', 'left', 'right', 'center', 'circle', 'fade' );

	/**
	 * How a second image takes over on hover.
	 */
	private const SWAPS = array( 'fade', 'slide', 'zoom', 'clip', 'blur' );

	/**
	 * Widget machine name.
	 */
	public function get_name(): string {
		return self::NAME;
	}

	/**
	 * Widget title shown in the editor panel.
	 */
	public function get_title(): string {
		return esc_html__( 'Motion Image', 'weeline' );
	}

	/**
	 * Editor panel icon.
	 */
	public function get_icon(): string {
		return 'weeline-widget-icon-image';
	}

	/**
	 * Search keywords for the editor panel.
	 *
	 * @return string[]
	 */
	public function get_keywords(): array {
		return array( 'weeline', 'image', 'picture', 'photo', 'parallax', 'reveal', 'hover', 'zoom', 'swap', 'motion' );
	}

	/**
	 * The editor category: Weeline's own (Registrar).
	 *
	 * @return string[]
	 */
	public function get_categories(): array {
		return array( Registrar::CATEGORY );
	}

	/**
	 * Register the widget controls.
	 */
	protected function register_controls(): void {
		$this->register_image_controls();
		$this->register_scroll_controls();
		$this->register_hover_controls();
		$this->register_image_style();
		$this->register_caption_style();
	}

	/**
	 * The image, its size, link and caption.
	 */
	private function register_image_controls(): void {
		$this->start_controls_section( 'section_image', array( 'label' => esc_html__( 'Image', 'weeline' ) ) );

		$this->add_control(
			'image',
			array(
				'label'   => esc_html__( 'Image', 'weeline' ),
				'type'    => Controls_Manager::MEDIA,
				'default' => array( 'url' => Utils::get_placeholder_image_src() ),
				'dynamic' => array( 'active' => true ),
			)
		);

		$this->add_group_control(
			Group_Control_Image_Size::get_type(),
			array(
				'name'    => 'image',
				'default' => 'large',
			)
		);

		$this->add_control(
			'loading',
			array(
				'label'       => esc_html__( 'Load Priority', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'lazy',
				'options'     => array(
					'lazy'  => esc_html__( 'Lazy (when scrolled near)', 'weeline' ),
					'eager' => esc_html__( 'Eager', 'weeline' ),
					'high'  => esc_html__( 'High (hero image)', 'weeline' ),
				),
				'description' => esc_html__( 'High for the one main image at the top of a page: it loads first.', 'weeline' ),
			)
		);

		$this->add_control(
			'link_to',
			array(
				'label'     => esc_html__( 'Link', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'none',
				'options'   => array(
					'none'   => esc_html__( 'None', 'weeline' ),
					'file'   => esc_html__( 'Image File', 'weeline' ),
					'custom' => esc_html__( 'Custom URL', 'weeline' ),
				),
				'separator' => 'before',
			)
		);

		$this->add_control(
			'link',
			array(
				'label'     => esc_html__( 'URL', 'weeline' ),
				'type'      => Controls_Manager::URL,
				'dynamic'   => array( 'active' => true ),
				'condition' => array( 'link_to' => 'custom' ),
			)
		);

		$this->add_control(
			'caption_source',
			array(
				'label'     => esc_html__( 'Caption', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'none',
				'options'   => array(
					'none'       => esc_html__( 'None', 'weeline' ),
					'attachment' => esc_html__( 'From the Media Library', 'weeline' ),
					'custom'     => esc_html__( 'Custom', 'weeline' ),
				),
				'separator' => 'before',
			)
		);

		$this->add_control(
			'caption',
			array(
				'label'       => esc_html__( 'Custom Caption', 'weeline' ),
				'type'        => Controls_Manager::TEXT,
				'label_block' => true,
				'dynamic'     => array( 'active' => true ),
				'condition'   => array( 'caption_source' => 'custom' ),
			)
		);

		$this->add_control(
			'caption_position',
			array(
				'label'     => esc_html__( 'Position', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'below',
				'options'   => array(
					'below' => esc_html__( 'Below the image', 'weeline' ),
					'over'  => esc_html__( 'Over the image', 'weeline' ),
				),
				'condition' => array( 'caption_source!' => 'none' ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * Parallax and Reveal.
	 */
	private function register_scroll_controls(): void {
		$this->start_controls_section( 'section_scroll', array( 'label' => esc_html__( 'Scroll Motion', 'weeline' ) ) );

		$this->add_control(
			'parallax',
			array(
				'label'        => esc_html__( 'Parallax', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => 'yes',
				'description'  => esc_html__( 'The image drifts inside its frame as the page scrolls.', 'weeline' ),
			)
		);

		$on = array( 'parallax' => 'yes' );

		$this->add_control(
			'parallax_strength',
			array(
				'label'       => esc_html__( 'Strength (%)', 'weeline' ),
				'type'        => Controls_Manager::NUMBER,
				'default'     => 12,
				'min'         => 2,
				'max'         => 40,
				'description' => esc_html__( 'How far it drifts. A stronger drift shows the picture larger, so its edges never come into view.', 'weeline' ),
				'condition'   => $on,
			)
		);

		$this->add_control(
			'parallax_dir',
			array(
				'label'       => esc_html__( 'Moves', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'slow',
				'description' => esc_html__( 'Slower trails behind the page, Faster runs ahead of it. Left and Right drift sideways.', 'weeline' ),
				'options'     => array(
					'slow'  => esc_html__( 'Slower', 'weeline' ),
					'fast'  => esc_html__( 'Faster', 'weeline' ),
					'left'  => esc_html__( 'Left', 'weeline' ),
					'right' => esc_html__( 'Right', 'weeline' ),
				),
				'condition'   => $on,
			)
		);

		$this->add_control(
			'reveal',
			array(
				'label'       => esc_html__( 'Reveal', 'weeline' ),
				'type'        => Controls_Manager::SELECT,
				'default'     => 'none',
				'options'     => array(
					'none'   => esc_html__( 'None', 'weeline' ),
					'up'     => esc_html__( 'From the bottom', 'weeline' ),
					'down'   => esc_html__( 'From the top', 'weeline' ),
					'right'  => esc_html__( 'From the left', 'weeline' ),
					'left'   => esc_html__( 'From the right', 'weeline' ),
					'center' => esc_html__( 'From the center', 'weeline' ),
					'circle' => esc_html__( 'Circle', 'weeline' ),
					'fade'   => esc_html__( 'Fade up', 'weeline' ),
				),
				'description' => esc_html__( 'Uncovers the image once, when it scrolls into view.', 'weeline' ),
				'separator'   => 'before',
			)
		);

		$revealed = array( 'reveal!' => 'none' );

		$this->add_control(
			'reveal_zoom',
			array(
				'label'        => esc_html__( 'Zoom Out', 'weeline' ),
				'type'         => Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => 'yes',
				'condition'    => $revealed,
			)
		);

		$this->add_control(
			'reveal_duration',
			array(
				'label'     => esc_html__( 'Duration (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 1.2,
				'min'       => 0.1,
				'max'       => 10,
				'step'      => 0.1,
				'condition' => $revealed,
			)
		);

		$this->add_control(
			'reveal_delay',
			array(
				'label'     => esc_html__( 'Delay (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0,
				'min'       => 0,
				'max'       => 10,
				'step'      => 0.1,
				'condition' => $revealed,
			)
		);

		$this->add_control(
			'reveal_ease',
			array(
				'label'     => esc_html__( 'Easing', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'expo',
				'options'   => Easing::options(),
				'condition' => $revealed,
			)
		);

		$this->end_controls_section();
	}

	/**
	 * Hover: a zoom, and a second image.
	 */
	private function register_hover_controls(): void {
		$this->start_controls_section( 'section_hover', array( 'label' => esc_html__( 'Hover', 'weeline' ) ) );

		$this->add_control(
			'hover_zoom',
			array(
				'label'   => esc_html__( 'Zoom', 'weeline' ),
				'type'    => Controls_Manager::SELECT,
				'default' => 'none',
				'options' => array(
					'none' => esc_html__( 'None', 'weeline' ),
					'in'   => esc_html__( 'Zoom in', 'weeline' ),
					'out'  => esc_html__( 'Zoom out', 'weeline' ),
				),
			)
		);

		$this->add_control(
			'hover_zoom_amount',
			array(
				'label'     => esc_html__( 'Amount (%)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 10,
				'min'       => 1,
				'max'       => 100,
				'condition' => array( 'hover_zoom!' => 'none' ),
				'selectors' => array( '{{WRAPPER}} .weeline-image' => '--weeline-image-zoom: calc(1 + {{VALUE}} / 100);' ),
			)
		);

		$this->add_control(
			'hover_image',
			array(
				'label'       => esc_html__( 'Second Image', 'weeline' ),
				'type'        => Controls_Manager::MEDIA,
				'dynamic'     => array( 'active' => true ),
				'description' => esc_html__( 'Optional. Takes the first one\'s place while the pointer is over it.', 'weeline' ),
				'separator'   => 'before',
			)
		);

		$this->add_control(
			'hover_swap',
			array(
				'label'     => esc_html__( 'Transition', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'fade',
				'options'   => array(
					'fade'  => esc_html__( 'Fade', 'weeline' ),
					'slide' => esc_html__( 'Slide up', 'weeline' ),
					'zoom'  => esc_html__( 'Zoom', 'weeline' ),
					'clip'  => esc_html__( 'Wipe', 'weeline' ),
					'blur'  => esc_html__( 'Blur', 'weeline' ),
				),
				'condition' => array( 'hover_image[url]!' => '' ),
			)
		);

		// Written on the images themselves, not left to the stylesheet: a theme's
		// unlayered `img { transition: … }` would replace it there.
		$this->add_control(
			'hover_duration',
			array(
				'label'     => esc_html__( 'Duration (s)', 'weeline' ),
				'type'      => Controls_Manager::NUMBER,
				'default'   => 0.6,
				'min'       => 0,
				'max'       => 5,
				'step'      => 0.1,
				'separator' => 'before',
				'selectors' => array(
					'{{WRAPPER}} .weeline-image'      => '--weeline-image-duration: {{VALUE}}s;',
					'{{WRAPPER}} .weeline-image__img' => 'transition-property: scale, translate, opacity, clip-path, filter; transition-duration: var(--weeline-image-duration); transition-timing-function: var(--weeline-image-ease);',
				),
			)
		);

		$this->add_control(
			'hover_ease',
			array(
				'label'                => esc_html__( 'Easing', 'weeline' ),
				'type'                 => Controls_Manager::SELECT,
				'default'              => 'smooth',
				'options'              => Easing::options(),
				'selectors_dictionary' => Easing::CURVES,
				'selectors'            => array( '{{WRAPPER}} .weeline-image' => '--weeline-image-ease: {{VALUE}};' ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * Size, shape, fit and frame.
	 */
	private function register_image_style(): void {
		$this->start_controls_section(
			'section_style_image',
			array(
				'label' => esc_html__( 'Image', 'weeline' ),
				'tab'   => Controls_Manager::TAB_STYLE,
			)
		);

		$figure = '{{WRAPPER}} .weeline-image';
		$frame  = '{{WRAPPER}} .weeline-image__frame';
		$img    = '{{WRAPPER}} .weeline-image__frame .weeline-image__img';

		$this->add_responsive_control(
			'align',
			array(
				'label'                => esc_html__( 'Alignment', 'weeline' ),
				'type'                 => Controls_Manager::CHOOSE,
				'options'              => array(
					'start'  => array(
						'title' => esc_html__( 'Start', 'weeline' ),
						'icon'  => 'eicon-text-align-left',
					),
					'center' => array(
						'title' => esc_html__( 'Center', 'weeline' ),
						'icon'  => 'eicon-text-align-center',
					),
					'end'    => array(
						'title' => esc_html__( 'End', 'weeline' ),
						'icon'  => 'eicon-text-align-right',
					),
				),
				'selectors_dictionary' => array(
					'start'  => 'margin-inline: 0 auto;',
					'center' => 'margin-inline: auto;',
					'end'    => 'margin-inline: auto 0;',
				),
				'selectors'            => array( $figure => '{{VALUE}}' ),
			)
		);

		$this->add_responsive_control(
			'width',
			array(
				'label'      => esc_html__( 'Width', 'weeline' ),
				'type'       => Controls_Manager::SLIDER,
				'size_units' => array( '%', 'px', 'vw', 'rem', 'custom' ),
				'range'      => array(
					'%'  => array(
						'min' => 5,
						'max' => 100,
					),
					'px' => array(
						'min' => 20,
						'max' => 1600,
					),
				),
				'selectors'  => array( $figure => 'width: {{SIZE}}{{UNIT}};' ),
			)
		);

		// Aspect Ratio and Height give the frame a size of its own; then the
		// image has to fill it, so each also sets the image's height.
		$this->add_responsive_control(
			'aspect_ratio',
			array(
				'label'                => esc_html__( 'Aspect Ratio', 'weeline' ),
				'type'                 => Controls_Manager::SELECT,
				'default'              => '',
				'options'              => array(
					''       => esc_html__( 'Original', 'weeline' ),
					'1/1'    => '1:1',
					'4/3'    => '4:3',
					'3/2'    => '3:2',
					'16/9'   => '16:9',
					'21/9'   => '21:9',
					'4/5'    => '4:5',
					'3/4'    => '3:4',
					'2/3'    => '2:3',
					'9/16'   => '9:16',
					'custom' => esc_html__( 'Custom', 'weeline' ),
				),
				'selectors_dictionary' => array( 'custom' => 'var(--weeline-image-ratio-w, 1) / var(--weeline-image-ratio-h, 1)' ),
				'selectors'            => array(
					$frame => 'aspect-ratio: {{VALUE}};',
					$img   => 'height: 100%;',
				),
			)
		);

		$ratio = array(
			'type'      => Controls_Manager::NUMBER,
			'min'       => 0.1,
			'step'      => 0.01,
			'condition' => array( 'aspect_ratio' => 'custom' ),
		);

		$this->add_responsive_control(
			'aspect_ratio_w',
			array(
				'label'       => esc_html__( 'Ratio Width', 'weeline' ),
				'placeholder' => '4',
				'selectors'   => array( $frame => '--weeline-image-ratio-w: {{VALUE}};' ),
			) + $ratio
		);

		$this->add_responsive_control(
			'aspect_ratio_h',
			array(
				'label'       => esc_html__( 'Ratio Height', 'weeline' ),
				'placeholder' => '5',
				'selectors'   => array( $frame => '--weeline-image-ratio-h: {{VALUE}};' ),
			) + $ratio
		);

		$this->add_responsive_control(
			'height',
			array(
				'label'      => esc_html__( 'Height', 'weeline' ),
				'type'       => Controls_Manager::SLIDER,
				'size_units' => array( 'px', 'vh', 'rem', 'custom' ),
				'range'      => array(
					'px' => array(
						'min' => 40,
						'max' => 1200,
					),
					'vh' => array(
						'min' => 5,
						'max' => 100,
					),
				),
				'condition'  => array( 'aspect_ratio' => '' ),
				'selectors'  => array(
					$frame => 'height: {{SIZE}}{{UNIT}};',
					$img   => 'height: 100%;',
				),
			)
		);

		$this->add_responsive_control(
			'object_fit',
			array(
				'label'     => esc_html__( 'Fit', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => 'cover',
				'options'   => array(
					'cover'   => esc_html__( 'Cover', 'weeline' ),
					'contain' => esc_html__( 'Contain', 'weeline' ),
					'fill'    => esc_html__( 'Fill', 'weeline' ),
				),
				'selectors' => array( $img => 'object-fit: {{VALUE}};' ),
			)
		);

		$this->add_responsive_control(
			'object_position',
			array(
				'label'     => esc_html__( 'Focal Point', 'weeline' ),
				'type'      => Controls_Manager::SELECT,
				'default'   => '50% 50%',
				'options'   => array(
					'50% 50%'   => esc_html__( 'Center', 'weeline' ),
					'50% 0%'    => esc_html__( 'Top', 'weeline' ),
					'50% 100%'  => esc_html__( 'Bottom', 'weeline' ),
					'0% 50%'    => esc_html__( 'Left', 'weeline' ),
					'100% 50%'  => esc_html__( 'Right', 'weeline' ),
					'0% 0%'     => esc_html__( 'Top Left', 'weeline' ),
					'100% 0%'   => esc_html__( 'Top Right', 'weeline' ),
					'0% 100%'   => esc_html__( 'Bottom Left', 'weeline' ),
					'100% 100%' => esc_html__( 'Bottom Right', 'weeline' ),
				),
				'selectors' => array( $img => 'object-position: {{VALUE}};' ),
			)
		);

		$this->add_group_control(
			Group_Control_Border::get_type(),
			array(
				'name'      => 'frame_border',
				'selector'  => $frame,
				'separator' => 'before',
			)
		);

		$this->add_responsive_control(
			'frame_radius',
			array(
				'label'      => esc_html__( 'Border Radius', 'weeline' ),
				'type'       => Controls_Manager::DIMENSIONS,
				'size_units' => array( 'px', '%', 'em', 'rem', 'custom' ),
				'selectors'  => array( $frame => 'border-radius: {{TOP}}{{UNIT}} {{RIGHT}}{{UNIT}} {{BOTTOM}}{{UNIT}} {{LEFT}}{{UNIT}};' ),
			)
		);

		$this->add_group_control(
			Group_Control_Box_Shadow::get_type(),
			array(
				'name'     => 'frame_shadow',
				'selector' => $frame,
			)
		);

		$this->end_controls_section();
	}

	/**
	 * The caption.
	 */
	private function register_caption_style(): void {
		$this->start_controls_section(
			'section_style_caption',
			array(
				'label'     => esc_html__( 'Caption', 'weeline' ),
				'tab'       => Controls_Manager::TAB_STYLE,
				'condition' => array( 'caption_source!' => 'none' ),
			)
		);

		$caption = '{{WRAPPER}} .weeline-image__caption';

		$this->add_responsive_control(
			'caption_align',
			array(
				'label'     => esc_html__( 'Alignment', 'weeline' ),
				'type'      => Controls_Manager::CHOOSE,
				'options'   => array(
					'start'  => array(
						'title' => esc_html__( 'Start', 'weeline' ),
						'icon'  => 'eicon-text-align-left',
					),
					'center' => array(
						'title' => esc_html__( 'Center', 'weeline' ),
						'icon'  => 'eicon-text-align-center',
					),
					'end'    => array(
						'title' => esc_html__( 'End', 'weeline' ),
						'icon'  => 'eicon-text-align-right',
					),
				),
				'selectors' => array( $caption => 'text-align: {{VALUE}};' ),
			)
		);

		$this->add_group_control(
			Group_Control_Typography::get_type(),
			array(
				'name'     => 'caption_typo',
				'selector' => $caption,
			)
		);

		$this->add_control(
			'caption_color',
			array(
				'label'     => esc_html__( 'Color', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'selectors' => array( $caption => 'color: {{VALUE}};' ),
			)
		);

		$this->add_control(
			'caption_bg',
			array(
				'label'     => esc_html__( 'Background', 'weeline' ),
				'type'      => Controls_Manager::COLOR,
				'selectors' => array( $caption => 'background-color: {{VALUE}};' ),
			)
		);

		$this->add_responsive_control(
			'caption_padding',
			array(
				'label'      => esc_html__( 'Padding', 'weeline' ),
				'type'       => Controls_Manager::DIMENSIONS,
				'size_units' => array( 'px', 'em', 'rem' ),
				'selectors'  => array( $caption => 'padding: {{TOP}}{{UNIT}} {{RIGHT}}{{UNIT}} {{BOTTOM}}{{UNIT}} {{LEFT}}{{UNIT}};' ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * What Elementor saves as the page's plain content: the image itself.
	 */
	public function render_plain_content(): void {
		$settings = $this->get_settings_for_display();
		$image    = self::media( $settings['image'] ?? null );
		$caption  = $this->caption( $settings, $image['id'] );

		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- image_tag() escapes every attribute.
		echo $this->image_tag( $settings, $image, '', '', 'lazy' );

		if ( '' !== $caption ) {
			echo '<p>' . esc_html( $caption ) . '</p>';
		}
	}

	/**
	 * Render the widget output.
	 */
	protected function render(): void {
		$settings = $this->get_settings_for_display();
		$image    = self::media( $settings['image'] ?? null );
		$img      = $this->image_tag( $settings, $image, 'weeline-image__img', null, (string) ( $settings['loading'] ?? 'lazy' ) );

		if ( '' === $img ) {
			if ( \Elementor\Plugin::instance()->editor->is_edit_mode() ) {
				echo '<div style="padding:12px 0;color:#8a8a8a;">' . esc_html__( 'Choose an image in the Content tab.', 'weeline' ) . '</div>';
			}
			return;
		}

		// Its layout is in the frontend stylesheet: see Module::print_style_in_place().
		Module::print_style_in_place();

		$second  = $this->image_tag( $settings, self::media( $settings['hover_image'] ?? null ), 'weeline-image__img weeline-image__img--second', '', 'lazy' );
		$caption = $this->caption( $settings, $image['id'] );
		$over    = '' !== $caption && 'over' === ( $settings['caption_position'] ?? 'below' );
		$link    = $this->link( $settings, $image );

		$this->add_render_attribute( 'figure', $this->figure( $settings, '' !== $second ) );

		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Elementor builds and escapes the attribute string.
		echo '<figure ' . $this->get_render_attribute_string( 'figure' ) . '><div class="weeline-image__frame">';

		if ( $link ) {
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Elementor builds and escapes the attribute string.
			echo '<a ' . $this->get_render_attribute_string( 'link' ) . '>';
		}

		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- image_tag() escapes every attribute.
		echo '<span class="weeline-image__media">' . $img . $second . '</span>';

		if ( $over ) {
			echo '<span class="weeline-image__caption weeline-image__caption--over">' . esc_html( $caption ) . '</span>';
		}

		echo $link ? '</a></div>' : '</div>';

		if ( '' !== $caption && ! $over ) {
			echo '<figcaption class="weeline-image__caption">' . esc_html( $caption ) . '</figcaption>';
		}

		echo '</figure>';
	}

	/**
	 * The figure's classes and motion attributes.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param bool                 $swaps    Whether it has a second image.
	 * @return array<string, string|string[]>
	 */
	private function figure( array $settings, bool $swaps ): array {
		$attrs = array( 'class' => array( 'weeline-image' ) );
		$zoom  = (string) ( $settings['hover_zoom'] ?? 'none' );

		if ( in_array( $zoom, array( 'in', 'out' ), true ) ) {
			$attrs['class'][] = 'weeline-image--zoom-' . $zoom;
		}

		if ( $swaps ) {
			$swap             = (string) ( $settings['hover_swap'] ?? 'fade' );
			$attrs['class'][] = 'weeline-image--swap';
			$attrs['class'][] = 'weeline-image--swap-' . ( in_array( $swap, self::SWAPS, true ) ? $swap : 'fade' );
		}

		// "Live Preview in Editor" off: the canvas shows the picture at rest.
		if ( ! Module::previews( $settings ) ) {
			return $attrs;
		}

		if ( 'yes' === ( $settings['parallax'] ?? '' ) ) {
			$value                          = ScrollTab::parallax_value( 'frame', $settings['parallax_strength'] ?? null, $settings['parallax_dir'] ?? '' );
			$attrs['data-weeline-parallax'] = $value;
			$attrs['style']                 = '--weeline-px-zoom:' . SiteMotion::parallax_zoom( $value ) . ';';
		}

		$reveal = (string) ( $settings['reveal'] ?? 'none' );

		if ( in_array( $reveal, self::REVEALS, true ) ) {
			$ease = (string) ( $settings['reveal_ease'] ?? 'expo' );
			$time = static fn( string $key, float $fallback, float $min ): string => Vocabulary::number(
				is_numeric( $settings[ $key ] ?? null ) ? max( $min, min( 10.0, (float) $settings[ $key ] ) ) : $fallback
			);

			$attrs['data-weeline-image'] = 'reveal: ' . $reveal
				. '; duration: ' . $time( 'reveal_duration', 1.2, 0.1 )
				. '; delay: ' . $time( 'reveal_delay', 0.0, 0.0 )
				. '; ease: ' . ( isset( Easing::MOTION[ $ease ] ) ? $ease : 'expo' )
				. '; zoom: ' . ( 'yes' === ( $settings['reveal_zoom'] ?? '' ) ? 'true' : 'false' ) . ';';
		}

		if ( isset( $attrs['data-weeline-parallax'] ) || isset( $attrs['data-weeline-image'] ) ) {
			Module::enqueue_frontend();
		}

		return $attrs;
	}

	/**
	 * Build the link's attributes ('link'); false for no link.
	 *
	 * @param array<string, mixed>        $settings Widget settings.
	 * @param array{id: int, url: string} $image    The image.
	 */
	private function link( array $settings, array $image ): bool {
		$to = (string) ( $settings['link_to'] ?? 'none' );

		if ( 'custom' === $to && ! empty( $settings['link']['url'] ) ) {
			$this->add_link_attributes( 'link', $settings['link'] );
		} elseif ( 'file' === $to ) {
			$file = $image['id'] > 0 ? (string) wp_get_attachment_image_url( $image['id'], 'full' ) : $image['url'];

			// The file, not Elementor's lightbox, which takes over links to images.
			$this->add_render_attribute(
				'link',
				array(
					'href'                         => esc_url( $file ),
					'data-elementor-open-lightbox' => 'no',
				)
			);
		} else {
			return false;
		}

		$this->add_render_attribute( 'link', 'class', 'weeline-image__link' );

		return true;
	}

	/**
	 * A Media control's value as an id and a URL.
	 *
	 * @param mixed $value The setting.
	 * @return array{id: int, url: string}
	 */
	private static function media( $value ): array {
		$value = is_array( $value ) ? $value : array();

		return array(
			'id'  => absint( $value['id'] ?? 0 ),
			'url' => (string) ( $value['url'] ?? '' ),
		);
	}

	/**
	 * One <img> at the chosen size, with a srcset when it is in the Media
	 * Library; '' when there is no image.
	 *
	 * @param array<string, mixed>        $settings Widget settings.
	 * @param array{id: int, url: string} $image    The image.
	 * @param string                      $css      Its classes.
	 * @param string|null                 $alt      Alt text; null for the Media Library's own.
	 * @param string                      $loading  lazy, eager or high.
	 */
	private function image_tag( array $settings, array $image, string $css, ?string $alt, string $loading ): string {
		$attrs = array(
			'class'    => $css,
			'alt'      => $alt ?? ( $image['id'] > 0 ? trim( (string) get_post_meta( $image['id'], '_wp_attachment_image_alt', true ) ) : '' ),
			'loading'  => 'lazy' === $loading ? 'lazy' : 'eager',
			'decoding' => 'async',
		);

		if ( 'high' === $loading ) {
			$attrs['fetchpriority'] = 'high';
		}

		$size = (string) ( $settings['image_size'] ?? 'large' );
		$url  = $image['url'];

		if ( $image['id'] > 0 && 'custom' !== $size ) {
			$html = wp_get_attachment_image( $image['id'], $size, false, $attrs );

			if ( '' !== $html ) {
				return $html;
			}
		} elseif ( $image['id'] > 0 ) {
			$url = (string) Group_Control_Image_Size::get_attachment_image_src( (string) $image['id'], 'image', $settings );
		}

		if ( '' === $url ) {
			return '';
		}

		$html = '<img src="' . esc_url( $url ) . '"';

		foreach ( $attrs as $name => $value ) {
			$html .= ' ' . $name . '="' . esc_attr( $value ) . '"';
		}

		return $html . '>';
	}

	/**
	 * The caption's text, '' for none.
	 *
	 * @param array<string, mixed> $settings Widget settings.
	 * @param int                  $id       Attachment id.
	 */
	private function caption( array $settings, int $id ): string {
		return match ( (string) ( $settings['caption_source'] ?? 'none' ) ) {
			'attachment' => $id > 0 ? trim( (string) wp_get_attachment_caption( $id ) ) : '',
			'custom'     => trim( (string) ( $settings['caption'] ?? '' ) ),
			default      => '',
		};
	}
}
