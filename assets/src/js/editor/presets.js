/**
 * Motion presets: finished looks, each a handful of the settings an effect
 * already has (no setting of their own). Picking one writes them in one undo
 * step. Every value is one of its control's own options.
 *
 * Registered with the panel's registry like Weeline Pro's (its Parallax,
 * the site's saved presets): registry.js registerPreset().
 *
 * Ported from ns-framework assets/src/js/motion-editor/presets.js
 * (@62ac893); Parallax (a Scroll Keyframes recipe) is Weeline Pro's.
 */
import { __ } from '../lib/i18n.js';
import { definePresetGroup, registerPreset } from './registry.js';

export function registerFreePresets() {
	definePresetGroup( 'appear', __( 'Appear', 'weeline' ) );
	definePresetGroup( 'loop', __( 'Loop', 'weeline' ) );
	definePresetGroup( 'interaction', __( 'Interaction', 'weeline' ) );
	definePresetGroup( 'scroll', __( 'Scroll', 'weeline' ) );

	registerPreset( 'appear', { label: __( 'Soft rise', 'weeline' ), icon: 'rise-up', values: { weeline_type: 'reveal', weeline_effect: 'fade-up', weeline_duration: 0.9, weeline_ease: 'smooth' } } );
	registerPreset( 'appear', { label: __( 'Blur in', 'weeline' ), icon: 'blur', values: { weeline_type: 'reveal', weeline_effect: 'blur-in', weeline_duration: 0.8, weeline_ease: 'smooth' } } );
	registerPreset( 'appear', { label: __( 'Pop', 'weeline' ), icon: 'fade', values: { weeline_type: 'reveal', weeline_effect: 'pop', weeline_duration: 0.6, weeline_ease: 'overshoot' } } );
	registerPreset( 'appear', { label: __( 'Words rise', 'weeline' ), icon: 'text-effects', values: { weeline_type: 'split', weeline_split_by: 'words', weeline_effect: 'fade-up', weeline_stagger: 'yes', weeline_stagger_duration: 0.06 } } );
	registerPreset( 'loop', { label: __( 'Gentle float', 'weeline' ), icon: 'loop', values: { weeline_loop_on: 'yes', weeline_loop: 'float' } } );
	registerPreset( 'loop', { label: __( 'Pulse', 'weeline' ), icon: 'loop', values: { weeline_loop_on: 'yes', weeline_loop: 'pulse' } } );
	registerPreset( 'interaction', { label: __( 'Lift on hover', 'weeline' ), icon: 'hover-click', values: { weeline_interaction: 'hover', weeline_interaction_effect: 'lift' } } );
	registerPreset( 'interaction', { label: __( 'Grow on hover', 'weeline' ), icon: 'hover-click', values: { weeline_interaction: 'hover', weeline_interaction_effect: 'grow' } } );
	registerPreset( 'scroll', { label: __( 'Stick to the top', 'weeline' ), icon: 'sticky', values: { weeline_sticky: 'yes', weeline_sticky_offset: 0 } } );
}
