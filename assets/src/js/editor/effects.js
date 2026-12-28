/**
 * The Motion panel's effects: what each one is in the element's settings.
 *
 * An effect is not stored as an effect. It is the settings that already
 * exist: an Appear is the Entrance type, Sticky is its switch. So the list is
 * read from the settings each time, and adding, editing or removing an effect
 * writes those same settings. Hiding one (the eye) switches it off and
 * remembers, in the hidden `weeline_off`, the value that switches it back on — so
 * an effect hidden with the eye writes nothing on the page: its switch is
 * off.
 *
 * The kinds are registered with the panel's registry (registry.js), Weeline
 * Pro's beside these: what a kind is is documented there.
 *
 * Scroll Effects and SVG Draw are kinds like the others, edited in the same
 * editor: Scroll Effects' six rows are popovers (as Stagger is), SVG Draw's
 * rows are laid out as Appear's, with the notes the canvas gives.
 *
 * Ported from ns-framework assets/src/js/motion-editor/effects.js
 * (@62ac893), free kinds only: Leave (Animation Out), Cursor, Scroll
 * Keyframes, Scroll Pin, Horizontal Track, Text on Scroll, Image Distortion
 * and the Custom (Keyframes) entrance are Weeline Pro's, registered by it.
 */
import { __, _n, sprintf } from '../lib/i18n.js';
import { controlsOf, get, isContainer, optionLabel, visible, write } from './elementor.js';
import { PREVIEW_ROW, registerScrollEffectsPreview } from './scroll-effects-preview.js';
import { allKinds, defineAddGroup, addEntry, addList, extraConflict, kindOf, registerEffectKind } from './registry.js';

const prefix = ( ...list ) => ( name ) => list.some( ( p ) => name === p || name.startsWith( p + '_' ) );

/** Free's Scroll Effects rows, in order: the vocabulary's when it is there. */
const SFX_ROWS = [ 'y', 'x', 'fade', 'blur', 'rot', 'scale', 'skew' ];
function scrollFxRows() {
	const rows = window.weeline?.config?.vocab?.scrollFxRows;
	return rows && 'object' === typeof rows ? Object.keys( rows ) : SFX_ROWS;
}

/** The icon an Appear reads as. */
function appearIcon( c ) {
	if ( 'split' === get( c, 'weeline_type' ) ) return 'text-effects';
	const effect = String( get( c, 'weeline_effect' ) || '' );
	if ( effect.startsWith( 'blur' ) ) return 'blur';
	if ( /-up$|^rise|^slide/.test( effect ) ) return 'rise-up';
	return 'fade';
}

/** The free kinds, in the Add list's order. */
export function registerFreeKinds() {
	defineAddGroup( 'appear', __( 'Appear & leave', 'weeline' ) );
	defineAddGroup( 'loop', __( 'Loop', 'weeline' ) );
	defineAddGroup( 'sequence', __( 'Sequence', 'weeline' ) );
	defineAddGroup( 'interaction', __( 'Interaction', 'weeline' ) );
	defineAddGroup( 'scroll', __( 'Scroll', 'weeline' ) );

	registerScrollEffectsPreview();

	const timing = __( 'Timing', 'weeline' );
	const advanced = __( 'Advanced', 'weeline' );

	registerEffectKind( 'appear', {
		label: __( 'Appear', 'weeline' ),
		key: 'weeline_type',
		on: 'reveal',
		active: ( c ) => [ 'reveal', 'split' ].includes( get( c, 'weeline_type' ) ),
		icon: appearIcon,
		name: ( c ) => {
			if ( 'split' === get( c, 'weeline_type' ) ) return __( 'Text Effects', 'weeline' );
			return optionLabel( c, 'weeline_effect', get( c, 'weeline_effect' ) ) || __( 'Appear', 'weeline' );
		},
		owns: prefix( 'weeline_type', 'weeline_effect', 'weeline_split', 'weeline_duration', 'weeline_delay', 'weeline_ease', 'weeline_plays', 'weeline_selector', 'weeline_stagger' ),
		groups: [
			[ '', [ 'weeline_effect', '@textfx', 'weeline_split_mask', 'weeline_plays' ] ],
			[ timing, [ 'weeline_duration', 'weeline_delay', 'weeline_ease' ] ],
			[ advanced, [ 'weeline_stagger', 'weeline_selector', 'weeline_position' ] ],
		],
		playable: true,
	} );
	// The Add list's Appear entries: each an effect from the library.
	addEntry( 'appear', { kind: 'appear', label: __( 'Fade in', 'weeline' ), icon: 'fade', values: { weeline_type: 'reveal', weeline_effect: 'fade' } } );
	addEntry( 'appear', { kind: 'appear', label: __( 'Rise in', 'weeline' ), icon: 'rise-up', values: { weeline_type: 'reveal', weeline_effect: 'fade-up' } } );
	addEntry( 'appear', { kind: 'appear', label: __( 'Text Effects', 'weeline' ), icon: 'text-effects', values: { weeline_type: 'split' } } );

	// A Container that plays its children in order: the Timeline (the same
	// setting as Appear, weeline_type, so a Container has one or the other). The
	// Sequence section and the Timeline dock show what it plays.
	registerEffectKind( 'timeline', {
		label: __( 'Timeline', 'weeline' ),
		group: 'sequence',
		key: 'weeline_type',
		on: 'timeline',
		active: ( c ) => 'timeline' === get( c, 'weeline_type' ),
		icon: () => 'clips',
		owns: prefix( 'weeline_timeline' ),
		groups: [
			[ '', [ '@nested', 'weeline_timeline_trigger', 'weeline_timeline_replay', 'weeline_timeline_delay' ] ],
			[ __( 'Repeat', 'weeline' ), [ '@repeat', 'weeline_timeline_hold', 'weeline_timeline_fade', 'weeline_timeline_gap' ] ],
			[ advanced, [ 'weeline_timeline_reduced' ] ],
		],
		// Containers only: a Timeline plays the elements inside it.
		needs: ( c ) => isContainer( c ),
		needsText: __( 'Only a Container can be a Timeline', 'weeline' ),
		elsewhere: ( c ) => ( isContainer( c ) ? '' : __( 'For Containers: a Timeline plays the elements inside one', 'weeline' ) ),
	} );

	registerEffectKind( 'loop', {
		label: __( 'Loop', 'weeline' ),
		group: 'loop',
		key: 'weeline_loop_on',
		icon: () => 'loop',
		name: ( c ) => optionLabel( c, 'weeline_loop', get( c, 'weeline_loop' ) ) || __( 'Loop', 'weeline' ),
		owns: prefix( 'weeline_loop' ),
		groups: [
			[ '', [ 'weeline_loop', 'weeline_loop_amount', 'weeline_loop_shine', 'weeline_loop_reverse' ] ],
			[ timing, [ 'weeline_loop_duration', 'weeline_loop_gap', 'weeline_loop_count', 'weeline_loop_offset', 'weeline_loop_random' ] ],
			// Wave Through Children: not in the source panel, which left it in Elementor's panel only.
			[ advanced, [ 'weeline_loop_organic', 'weeline_loop_origin_x', 'weeline_loop_origin_y', 'weeline_loop_play', 'weeline_loop_wave', 'weeline_loop_wave_delay' ] ],
		],
		playable: true,
	} );

	registerEffectKind( 'hover', {
		label: __( 'Hover / Click', 'weeline' ),
		group: 'interaction',
		key: 'weeline_interaction',
		on: 'hover',
		active: ( c ) => !! get( c, 'weeline_interaction' ),
		icon: () => 'hover-click',
		name: ( c ) => optionLabel( c, 'weeline_interaction_effect', get( c, 'weeline_interaction_effect' ) ) || __( 'Hover / Click', 'weeline' ),
		owns: prefix( 'weeline_interaction' ),
		groups: [
			[ '', [ 'weeline_interaction', 'weeline_interaction_effect', 'weeline_interaction_on', 'weeline_interaction_hidden', 'weeline_interaction_hidden_touch' ] ],
			[ timing, [ 'weeline_interaction_duration', 'weeline_interaction_ease' ] ],
			[ advanced, [ 'weeline_interaction_selector' ] ],
		],
	} );
	registerEffectKind( 'follow', {
		label: __( 'Mouse Follow', 'weeline' ),
		group: 'interaction',
		key: 'weeline_mouse_track',
		icon: () => 'mouse-follow',
		owns: prefix( 'weeline_mouse_track' ),
		groups: [ [ '', [ 'weeline_mouse_track_dir', 'weeline_mouse_track_strength', 'weeline_mouse_track_rel', 'weeline_mouse_track_smooth' ] ] ],
	} );
	registerEffectKind( 'tilt', {
		label: __( '3D Tilt', 'weeline' ),
		group: 'interaction',
		key: 'weeline_mouse_tilt',
		icon: () => 'perspective',
		owns: prefix( 'weeline_mouse_tilt' ),
		groups: [ [ '', [ 'weeline_mouse_tilt_max', 'weeline_mouse_tilt_scale', 'weeline_mouse_tilt_speed', 'weeline_mouse_tilt_glare', 'weeline_mouse_tilt_depth' ] ] ],
	} );
	registerEffectKind( 'magnet', {
		label: __( 'Magnetic', 'weeline' ),
		group: 'interaction',
		key: 'weeline_mouse_magnet',
		icon: () => 'magnet',
		owns: prefix( 'weeline_mouse_magnet' ),
		groups: [ [ '', [ 'weeline_mouse_magnet_strength', 'weeline_mouse_magnet_reach' ] ] ],
	} );

	registerEffectKind( 'sticky', {
		label: __( 'Sticky', 'weeline' ),
		group: 'scroll',
		key: 'weeline_sticky',
		icon: () => 'sticky',
		owns: prefix( 'weeline_sticky' ),
		pins: ( c ) => isOn( c, 'sticky' ),
		groups: [
			[ '', [ 'weeline_sticky_offset', 'weeline_sticky_offset_up', 'weeline_sticky_boundary', 'weeline_sticky_boundary_selector', 'weeline_sticky_boundary_end' ] ],
			[ advanced, [ 'weeline_sticky_pin_spacing', 'weeline_sticky_zindex', 'weeline_sticky_markers' ] ],
		],
	} );
	registerEffectKind( 'parallax', {
		label: __( 'Image Parallax', 'weeline' ),
		group: 'scroll',
		key: 'weeline_parallax',
		icon: () => 'image',
		owns: prefix( 'weeline_parallax' ),
		groups: [ [ '', [ 'weeline_parallax_strength', 'weeline_parallax_dir' ] ] ],
		// A picture to move: an image, or a Container's background.
		needs: hasPicture,
		needsText: __( 'For images, and Containers with a background image', 'weeline' ),
		blockedBy: ( c ) => ( IMAGE_WIDGET === typeOf( c ) ? __( 'This widget has its own Parallax, in its Content tab', 'weeline' ) : '' ),
		notes: parallaxNotes,
	} );
	registerEffectKind( 'speed', {
		label: __( 'Scroll Speed', 'weeline' ),
		group: 'scroll',
		key: 'weeline_velocity_skew',
		icon: () => 'caret-circle-double-down',
		owns: prefix( 'weeline_velocity' ),
		// What the speed drives, then how it feels. Weeline Pro adds Tilt,
		// Blur, Drift and Try it to the first group (registerEffectKind again).
		groups: [
			[ '', [ 'weeline_velocity_skew_max', 'weeline_velocity_axis', 'weeline_velocity_stretch' ] ],
			[ __( 'Feel', 'weeline' ), [ 'weeline_velocity_sens', 'weeline_velocity_settle', 'weeline_velocity_ease', 'weeline_velocity_dir' ] ],
		],
	} );
	// A row each (free's seven, then an extension's), each a popover (direction, speed or level, range) as
	// Stagger is; turning one on or off never takes the effect off the list,
	// only removing it there does.
	registerEffectKind( 'scrollfx', {
		label: __( 'Scroll Effects', 'weeline' ),
		group: 'scroll',
		key: 'weeline_scroll_fx',
		icon: () => 'scroll-effects',
		owns: prefix( 'weeline_scroll_fx', 'weeline_sfx' ),
		// Free's rows plus any an extension adds (`weeline_scroll_effects_rows`),
		// from the vocabulary PHP printed before this script.
		groups: [
			[ '', [ ...scrollFxRows().map( ( r ) => `weeline_sfx_${ r }` ), PREVIEW_ROW ] ],
			[ advanced, [ 'weeline_sfx_smooth', 'weeline_sfx_origin', 'weeline_sfx_relative' ] ],
		],
	} );

	// Listed in the Appear group, after Text Effects.
	registerEffectKind( 'draw', {
		label: __( 'SVG Draw', 'weeline' ),
		group: 'appear',
		key: 'weeline_draw',
		icon: () => 'scribble',
		owns: prefix( 'weeline_draw' ),
		groups: [
			[ '', [ 'weeline_draw_start', 'weeline_draw_dir', 'weeline_draw_fill', 'weeline_draw_once' ] ],
			[ timing, [ 'weeline_draw_duration', 'weeline_draw_delay', 'weeline_draw_ease' ] ],
			[ __( 'Repeat', 'weeline' ), [ 'weeline_draw_repeat', 'weeline_draw_hold', 'weeline_draw_rest', 'weeline_draw_drawn' ] ],
			[ advanced, [ 'weeline_draw_stagger', 'weeline_draw_target' ] ],
		],
		notes: drawNotes,
		playable: true,
	} );
}

/** The element as drawn in the canvas, or null. */
const canvasEl = ( c ) => c?.view?.el || null;

/**
 * What SVG Draw's editor says under its rows, from the element as the canvas
 * drew it:
 *   - it holds an `<img src="….svg">` and no inline `<svg>`: the browser
 *     gives page script no access to an SVG loaded as an image, so it cannot
 *     be drawn (and what to do instead);
 *   - the engine left shapes undrawn for want of a stroke
 *     (`data-weeline-draw-skipped`): fill-only artwork has no outline to draw.
 *
 * @param {Object} c The element's container.
 * @return {string[]}
 */
function drawNotes( c ) {
	const el = canvasEl( c );
	if ( ! el?.querySelector ) return [];
	const notes = [];
	const image = ! el.querySelector( 'svg' ) && Array.from( el.querySelectorAll( 'img' ) ).some( ( img ) => /\.svg(\?|#|$)|^data:image\/svg\+xml/i.test( img.getAttribute( 'src' ) || '' ) );
	if ( image ) {
		notes.push( __( 'This SVG is an image and cannot be drawn — use the Icon widget with an uploaded SVG, or paste the SVG into an HTML widget', 'weeline' ) );
	}
	const skipped = parseInt( el.getAttribute( 'data-weeline-draw-skipped' ) || '0', 10 );
	if ( Number.isFinite( skipped ) && skipped > 0 ) {
		/* translators: %d: how many shapes have no stroke. */
		notes.push( sprintf( _n( 'Needs a stroke: %d shape has no stroke and is not drawn. Fill-only artwork has no outline to draw.', 'Needs a stroke: %d shapes have no stroke and are not drawn. Fill-only artwork has no outline to draw.', skipped, 'weeline' ), skipped ) );
	}
	return notes;
}

const IMAGE_WIDGET = 'weeline-image';
const typeOf = ( c ) => c?.model?.get?.( 'widgetType' ) || '';

/** Whether Image Parallax has something to move: the element is a Container, an image, or shows one. */
function hasPicture( c ) {
	const el = canvasEl( c );
	return isContainer( c ) || [ 'image', 'e-image' ].includes( typeOf( c ) ) || 'IMG' === el?.tagName || !! el?.querySelector?.( 'img' );
}

/** Image Parallax on a Container that shows no background image: nothing would move. */
function parallaxNotes( c ) {
	const el = canvasEl( c );
	if ( ! isContainer( c ) || ! el ) return [];
	const painted = [ el, el.querySelector( ':scope > .weeline-parallax-bg > *' ) ].some( ( n ) => n && 'none' !== n.ownerDocument.defaultView.getComputedStyle( n ).backgroundImage );
	return painted ? [] : [ __( 'This Container has no background image yet. Add one in its Style tab.', 'weeline' ) ];
}

const keyOf = ( kind, c ) => ( 'function' === typeof kind.key ? kind.key( c ) : kind.key );
const onOf = ( kind, c ) => ( 'function' === typeof kind.on ? kind.on( c ) : ( kind.on || 'yes' ) );
const valuesOf = ( v, c ) => ( 'function' === typeof v ? v( c ) : v ) || {};

/**
 * Why a kind the element has no controls for still shows, dimmed, in the Add
 * list ('' when it does not show: either it applies here, or it gives no reason).
 */
export function elsewhere( c, id ) {
	const kind = kindOf( id );
	if ( ! c || ! kind || 'function' !== typeof kind.elsewhere || supports( c, id ) ) return '';
	return String( kind.elsewhere( c ) || '' );
}

/** Whether the element has the kind's controls at all. */
export function supports( c, id ) {
	const kind = kindOf( id );
	if ( ! kind || ! controlsOf( c )[ keyOf( kind, c ) ] ) return false;
	return 'timeline' !== id || isContainer( c );
}

export function isOn( c, id ) {
	const kind = kindOf( id );
	if ( ! kind ) return false;
	if ( kind.active ) return !! kind.active( c );
	return 'yes' === get( c, keyOf( kind, c ) ) && visible( c, keyOf( kind, c ) );
}

/** The kinds switched off with the eye, and the value each comes back with. */
function hidden( c ) {
	const out = {};
	String( get( c, 'weeline_off' ) || '' ).split( ',' ).forEach( ( pair ) => {
		const at = pair.indexOf( ':' );
		if ( at > 0 ) out[ pair.slice( 0, at ) ] = pair.slice( at + 1 );
	} );
	return out;
}

const hiddenValue = ( map ) => Object.keys( map ).map( ( k ) => k + ':' + map[ k ] ).join( ',' );

/**
 * The element's effects, in the Add list's order: on ones, and the ones the
 * eye switched off (`off: true`).
 *
 * @return {{ id: string, name: string, icon: string, off: boolean, playable: boolean }[]}
 */
export function effectsOf( c ) {
	if ( ! c ) return [];
	const off = hidden( c );
	return allKinds().filter( ( [ id ] ) => supports( c, id ) && ( isOn( c, id ) || off[ id ] ) ).map( ( [ id, kind ] ) => ( {
		id,
		// A hidden effect keeps its settings, so its name too.
		name: kind.name ? kind.name( c ) : kind.label,
		icon: kind.icon( c ),
		off: ! isOn( c, id ),
		playable: !! kind.playable,
	} ) );
}

/**
 * Whether the element has motion to copy or remove: an effect in the list
 * (Scroll Effects and SVG Draw are effects of it like the others).
 */
export function hasMotionSet( c ) {
	return !! c && effectsOf( c ).length > 0;
}

/** Whether something on the element pins it (Sticky, or a kind that says so). */
const pinner = ( c, except ) => allKinds().find( ( [ id, kind ] ) => id !== except && kind.pins && supports( c, id ) && kind.pins( c ) );
const mouse = ( c ) => [ 'follow', 'tilt', 'magnet' ].some( ( id ) => isOn( c, id ) );

/**
 * Effects that cannot run together, as Elementor\Conflicts decides at render
 * time (the whole effect is skipped, not one property): one pin per element;
 * no Mouse effect on a pinned element; Mouse Follow or Magnetic. What is
 * already on wins, so the Add list greys out the other and says why.
 */
const CONFLICTS = {
	// One setting: a Container is a Timeline or has an Appear, not both.
	timeline: ( c ) => isOn( c, 'appear' ) && __( 'Remove its Appear effect first: a Timeline replaces it', 'weeline' ),
	appear: ( c ) => 'timeline' === get( c, 'weeline_type' ) && __( 'This Container is a Timeline: it plays the elements inside it', 'weeline' ),
	sticky: ( c ) => {
		const pin = pinner( c, 'sticky' );
		/* translators: %s: the effect that pins the element, e.g. Scroll Pin. */
		if ( pin ) return sprintf( __( '%s already pins this element', 'weeline' ), pin[ 1 ].label );
		return mouse( c ) && __( 'A Mouse effect moves this element: a pin would switch it off', 'weeline' );
	},
	follow: ( c ) => ( pinner( c ) && __( 'This element is pinned: Mouse effects would not run', 'weeline' ) )
		|| ( isOn( c, 'magnet' ) && __( 'Magnetic already moves this element', 'weeline' ) ),
	magnet: ( c ) => ( pinner( c ) && __( 'This element is pinned: Mouse effects would not run', 'weeline' ) )
		|| ( isOn( c, 'follow' ) && __( 'Mouse Follow already moves this element', 'weeline' ) ),
	tilt: ( c ) => pinner( c ) && __( 'This element is pinned: Mouse effects would not run', 'weeline' ),
};

/**
 * Why the kind cannot be added next to what is on, or ''.
 *
 * @param {Object} c
 * @param {string} id
 * @param {Object} [entry] The Add entry (a kind can have several).
 */
export function blockedBy( c, id, entry ) {
	const kind = kindOf( id );
	const rule = CONFLICTS[ id ];
	return ( rule && rule( c ) ) || ( kind?.blockedBy && kind.blockedBy( c ) ) || extraConflict( id, c, entry ) || '';
}

/** Whether the kind can be added now (no conflict, what it needs is there). */
export function canAdd( c, id ) {
	const kind = kindOf( id );
	if ( ! kind || ! supports( c, id ) || isOn( c, id ) || blockedBy( c, id ) ) return false;
	return ! kind.needs || kind.needs( c );
}

/** The Add list's groups and their entries. */
export const addGroups = () => addList();

/** Add an effect: its switch on, plus what the kind and the Add entry write. */
export function add( c, entry ) {
	const kind = kindOf( entry.kind );
	const values = Object.assign( { [ keyOf( kind, c ) ]: onOf( kind, c ) }, valuesOf( kind.add, c ), valuesOf( entry.values, c ) );
	const off = hidden( c );
	if ( off[ entry.kind ] ) {
		delete off[ entry.kind ];
		values.weeline_off = hiddenValue( off );
	}
	write( c, values );
}

/** The eye: switch an effect off and remember how to switch it back on, or the reverse. */
export function toggle( c, id ) {
	const kind = kindOf( id );
	const off = hidden( c );
	const key = keyOf( kind, c );
	if ( off[ id ] ) {
		const value = off[ id ];
		delete off[ id ];
		write( c, { [ key ]: value, weeline_off: hiddenValue( off ) } );
	} else {
		off[ id ] = String( get( c, key ) || onOf( kind, c ) );
		write( c, { [ key ]: '', weeline_off: hiddenValue( off ) } );
	}
}

/** Remove an effect: every setting it owns back to its default. */
export function remove( c, id ) {
	const kind = kindOf( id );
	const controls = controlsOf( c );
	const values = {};
	Object.keys( controls ).forEach( ( name ) => {
		if ( kind.owns( name ) && controls[ name ] && undefined !== controls[ name ].default && 'section' !== controls[ name ].type ) {
			values[ name ] = JSON.parse( JSON.stringify( controls[ name ].default ) );
		}
	} );
	values[ keyOf( kind, c ) ] = 'yes' === onOf( kind, c ) ? '' : ( controls[ keyOf( kind, c ) ]?.default ?? '' );
	const off = hidden( c );
	if ( off[ id ] ) {
		delete off[ id ];
		values.weeline_off = hiddenValue( off );
	}
	write( c, values );
}
