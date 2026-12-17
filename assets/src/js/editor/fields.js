/**
 * The rows of an effect's editor, built from Elementor's own control
 * definitions: their types, labels, options, limits and conditions. So the
 * panel shows exactly the controls Elementor's panel shows for the same
 * settings, and never one whose condition hides it there.
 *
 * - X and Y twins (Origin X, Origin Y) share a row: X and Y.
 * - A popover's toggle (Stagger) is a row that opens its controls.
 * - An easing is a list with a curve button (the easing view).
 * - What the panel does not edit itself is a row that shows the control in
 *   Elementor's panel; a hidden control has no row at all.
 * - A row type registered with the panel (registry.js registerField) draws
 *   its row its own way.
 *
 * Ported from ns-framework assets/src/js/motion-editor/fields.js
 * (@62ac893). The device, media, icon and keyframes rows and "Runs until"
 * are Weeline Pro's, registered by it.
 */
import { __ } from '../lib/i18n.js';
import { controlsOf, get, isAtomic, optionsOf, timelineOf, visible } from './elementor.js';
import { proUrl } from './pro-teasers.js';
import { fieldFor, placeholderFor, rowHidden } from './registry.js';

/** The panel's shorter words for some controls. */
const LABELS = () => ( {
	weeline_effect: __( 'Preset', 'weeline' ),
	weeline_loop: __( 'Motion', 'weeline' ),
	weeline_interaction: __( 'Trigger', 'weeline' ),
	weeline_interaction_effect: __( 'Preset', 'weeline' ),
	weeline_position: __( 'Position', 'weeline' ),
	// A Timeline's repeat, in a word.
	weeline_timeline_hold: __( 'Hold', 'weeline' ),
	weeline_timeline_fade: __( 'Fade out', 'weeline' ),
	weeline_timeline_gap: __( 'Rest', 'weeline' ),
	weeline_loop_reverse: __( 'Reverse', 'weeline' ),
	weeline_sticky_boundary_selector: __( 'Selector', 'weeline' ),
	weeline_sticky_zindex: __( 'Z-index', 'weeline' ),
	// Inside the Stagger popover, "Stagger" goes without saying.
	weeline_stagger_duration: __( 'Gap', 'weeline' ),
	weeline_selector: __( 'Target', 'weeline' ),
	weeline_interaction_selector: __( 'Target', 'weeline' ),
	// SVG Draw: the effect's name says what is drawn; the rest are Appear's words.
	weeline_draw_start: __( 'Starts', 'weeline' ),
	weeline_draw_once: __( 'Plays', 'weeline' ),
	weeline_draw_stagger: __( 'Stagger', 'weeline' ),
	weeline_draw_duration: __( 'Duration', 'weeline' ),
	weeline_draw_delay: __( 'Delay', 'weeline' ),
	weeline_draw_ease: __( 'Easing', 'weeline' ),
	weeline_draw_target: __( 'Target', 'weeline' ),
	weeline_draw_repeat: __( 'Repeat', 'weeline' ),
	weeline_draw_hold: __( 'Hold', 'weeline' ),
	weeline_draw_rest: __( 'Rest', 'weeline' ),
	weeline_draw_drawn: __( 'Starts drawn', 'weeline' ),
	weeline_editor_preview: __( 'Live Preview', 'weeline' ),
	weeline_mobile_off: __( 'Off on mobile', 'weeline' ),
	weeline_loop_gap: __( 'Rest', 'weeline' ),
	weeline_interaction_hidden: __( 'Hidden at first', 'weeline' ),
	weeline_interaction_hidden_touch: __( 'Hidden on touch', 'weeline' ),
	weeline_sticky_offset_up: __( 'Offset going up', 'weeline' ),
	weeline_sticky_pin_spacing: __( 'Placeholder', 'weeline' ),
} );

/** The panel's shorter words for some options (Elementor's panel has room for the long ones). */
const OPTION_LABELS = () => ( {
	weeline_plays: { once: __( 'Once', 'weeline' ), every: __( 'Every time', 'weeline' ), reverse: __( 'Reverses', 'weeline' ) },
	weeline_draw_start: { view: __( 'In view', 'weeline' ), load: __( 'On load', 'weeline' ) },
	weeline_draw_dir: { 'in-out': __( 'Draw in, then out', 'weeline' ) },
	weeline_draw_fill: { fade: __( 'Fill fades in', 'weeline' ) },
} );

/**
 * Switches the panel shows as a choice of two, in the words of the setting
 * beside them (SVG Draw's Play Once reads as Appear's "Plays": Once / Every
 * time). Each: [ label when on, label when off ]. The stored value is the
 * switch's own: its return value, or ''.
 */
const SWITCH_CHOICES = () => ( {
	weeline_draw_once: [ __( 'Once', 'weeline' ), __( 'Every time', 'weeline' ) ],
} );

let labels = null;
let optionLabels = null;
let switchChoices = null;

/** Types the panel edits itself; anything else opens in Elementor's panel. */
const OWN = [ 'select', 'choose', 'number', 'slider', 'switcher', 'text', 'color', 'popover_toggle', 'media' ];

/** A media value's url as a video (by its file), for the picker's thumbnail. */
const VIDEO = /\.(mp4|m4v|webm|ogv|ogg|mov)(\?|#|$)/i;

const UNIT = /\s*\((px|s|ms|°|%)[^)]*\)\s*$/;

function label( control, name, ext ) {
	labels ??= LABELS();
	return ext?.label || labels[ name ] || String( control.label || name ).replace( UNIT, '' );
}

function unit( control ) {
	const m = String( control.label || '' ).match( UNIT );
	if ( m ) return m[ 1 ];
	if ( 'slider' === control.type ) return ( control.size_units && control.size_units[ 0 ] ) || '';
	return '';
}

/** An anchor point's choices drawn as align icons, when they are left/center/right or top/center/bottom. */
const ANCHORS = {
	x: { left: 'align-x-left', center: 'align-x-center', right: 'align-x-right' },
	y: { top: 'align-v-top', center: 'align-v-center', bottom: 'align-v-bottom' },
};

/** A choice row's icons by control: SVG Draw's Repeat wears the Timeline's Repeat icons. */
const CHOICE_ICONS = {
	weeline_draw_repeat: { off: 'none', loop: 'loop', alternate: 'alternate' },
};

function anchorIcons( options ) {
	const keys = options.map( ( [ v ] ) => v );
	const set = [ ANCHORS.x, ANCHORS.y ].find( ( map ) => keys.length && keys.every( ( k ) => map[ k ] ) );
	return set || null;
}

/** A control's own description, as plain text: the panel's "?" says it. */
function helpOf( control ) {
	const html = String( control.description || '' ).trim();
	if ( ! html ) return '';
	// Parsed inert (DOMParser runs nothing and loads nothing), read as text.
	const doc = new window.DOMParser().parseFromString( html, 'text/html' );
	return ( doc.body.textContent || '' ).replace( /\s+/g, ' ' ).trim();
}

const isEase = ( name, control ) => 'select' === control.type && /_eas(e|ing)$/.test( name );

/** A popover toggle's controls: from the one after it to the one that ends the popover. */
function popoverChildren( controls, toggle ) {
	const names = Object.keys( controls );
	const out = [];
	let inside = false;
	for ( let i = names.indexOf( toggle ) + 1; i > 0 && i < names.length; i++ ) {
		const c = controls[ names[ i ] ];
		if ( ! c ) continue;
		if ( ! inside && ! ( c.popover && c.popover.start ) ) break;
		inside = true;
		if ( ! /_(tablet|mobile|laptop|widescreen|tablet_extra|mobile_extra)$/.test( names[ i ] ) ) out.push( names[ i ] );
		if ( c.popover && c.popover.end ) break;
	}
	return out;
}

/**
 * A preset's tile in the Preset list: its starting values (Elementor\Vocabulary's
 * effect library, `weeline.config.vocab`) as CSS custom properties for one
 * shared animation (panel.css, `weeline-panel-tile`) — distances scaled to the
 * tile, blur kept small. '' for none.
 */
function tileOf( key ) {
	const vocab = window.weeline?.config?.vocab || {};
	const preset = ( vocab.presets || {} )[ key ];
	if ( ! preset ) return '';
	const v = Object.assign( {}, vocab.neutral || {}, preset );
	const n = ( x, d = 0 ) => ( '' !== x && null !== x && Number.isFinite( Number( x ) ) ? Number( x ) : d );
	const clipFrom = { top: 'inset(0 0 100% 0)', bottom: 'inset(100% 0 0 0)', left: 'inset(0 100% 0 0)', right: 'inset(0 0 0 100%)', circle: 'circle(0% at 50% 50%)', diagonal: 'polygon(0% 0%, 0% 0%, 0% 0%, 0% 0%)' };
	const clipTo = { circle: 'circle(75% at 50% 50%)', diagonal: 'polygon(0% 0%, 200% 0%, 0% 200%, 0% 0%)' };
	const ox = { left: '0%', right: '100%' }[ v.origin_x ] || '50%';
	const oy = { top: '0%', bottom: '100%' }[ v.origin_y ] || '50%';
	return [
		`--to:${ n( v.opacity, 1 ) }`,
		`--tx:${ Math.round( n( v.x ) * 0.16 * 10 ) / 10 }px`,
		`--ty:${ Math.round( n( v.y ) * 0.16 * 10 ) / 10 }px`,
		`--ts:${ n( v.scale, 1 ) }`,
		`--tr:${ n( v.rotate ) }deg`,
		`--trx:${ n( v.rotate_x ) }deg`,
		`--try:${ n( v.rotate_y ) }deg`,
		`--tkx:${ n( v.skew_x ) }deg`,
		`--tky:${ n( v.skew_y ) }deg`,
		`--tb:${ Math.min( 3, n( v.blur ) * 0.25 ) }px`,
		`--tc:${ clipFrom[ v.clip ] || 'inset(0 0 0 0)' }`,
		`--tce:${ clipTo[ v.clip ] || 'inset(0 0 0 0)' }`,
		`--tor:${ ox } ${ oy }`,
	].join( ';' );
}

/** Selects whose options are motions: each shows its tile, and the list a search field. */
const ANIMATED = [ 'weeline_effect' ];

/** A number or text row's placeholder: the registered field's, else the control's. */
function placeholderOf( container, name, control ) {
	const def = placeholderFor( name, control );
	const own = 'function' === typeof def ? def( container, name, control ) : def;
	const text = undefined === own || null === own ? control.placeholder : own;
	return undefined === text || null === text ? '' : String( text );
}

/** One row for a control, or null when it does not show. */
function row( container, name ) {
	const controls = controlsOf( container );
	const control = controls[ name ];
	if ( ! control || ! visible( container, name ) ) return null;
	const ext = fieldFor( name, control );
	const base = { name, label: label( control, name, ext ), value: get( container, name ), control, help: helpOf( control ), placeholder: placeholderOf( container, name, control ) };

	// A row type of its own (registerField).
	if ( ext && 'function' === typeof ext.row ) {
		const own = ext.row( container, name, control );
		return own ? Object.assign( base, own, { type: ext.type || own.type } ) : null;
	}

	// A hidden control (Elementor's HIDDEN) holds data and has no field to
	// edit, in Elementor's panel either, so its row would be a link to nothing.
	// An extension that gave it a row type of its own was served above.
	if ( 'hidden' === control.type ) return null;

	if ( 'popover_toggle' === control.type ) {
		return Object.assign( base, { type: 'popover', on: !! get( container, name ), children: popoverChildren( controls, name ) } );
	}
	if ( isEase( name, control ) ) return Object.assign( base, { type: 'ease', options: optionsOf( control ) } );
	// A V4 element has no Weeline section in Elementor's panel to send it to.
	if ( ! OWN.includes( control.type ) ) return isAtomic( container ) ? null : Object.assign( base, { type: 'panel' } );

	// Elementor's Media: `{ id, url }`, picked from the Media Library (panel.js pickMedia).
	if ( 'media' === control.type ) {
		const v = base.value && 'object' === typeof base.value ? base.value : {};
		const url = 'string' === typeof v.url ? v.url : '';
		const kinds = Array.isArray( control.media_types ) && control.media_types.length ? control.media_types : [ 'image' ];
		return Object.assign( base, { type: 'media', block: true, url, kinds, video: VIDEO.test( url ), file: decodeURIComponent( url.split( /[?#]/ )[ 0 ].split( '/' ).pop() || '' ) } );
	}
	if ( 'select' === control.type || 'choose' === control.type ) {
		optionLabels ??= OPTION_LABELS();
		const short = Object.assign( {}, optionLabels[ name ], ext?.optionLabels );
		const anim = 'select' === control.type && ANIMATED.includes( name );
		// [ value, label, colour, tile ]: a motion's options carry their tile.
		const options = optionsOf( control ).map( ( [ v, l ] ) => ( anim ? [ v, short[ v ] || l, '', tileOf( v ) ] : [ v, short[ v ] || l ] ) );
		return Object.assign( base, { type: control.type, options, anim, icons: 'choose' === control.type ? CHOICE_ICONS[ name ] || anchorIcons( options ) : null, toggle: false !== control.toggle } );
	}
	if ( 'number' === control.type || 'slider' === control.type ) {
		const range = 'slider' === control.type ? ( control.range && ( control.range[ unit( control ) ] || Object.values( control.range )[ 0 ] ) ) || {} : control;
		const slider = 'slider' === control.type;
		return Object.assign( base, {
			type: 'number',
			slider,
			// A track beside it: a slider, or a number with a short range.
			track: slider || ( undefined !== range.min && undefined !== range.max && range.max - range.min <= 400 ),
			unit: unit( control ),
			min: range.min,
			max: range.max,
			step: range.step || ( 'slider' === control.type ? 1 : 'any' ),
			number: 'slider' === control.type ? ( base.value && base.value.size ) : base.value,
		} );
	}
	if ( 'switcher' === control.type ) {
		switchChoices ??= SWITCH_CHOICES();
		const yes = control.return_value || 'yes';
		if ( switchChoices[ name ] ) {
			// Its description speaks of the switch ("Off draws it again…"): not of these words.
			return Object.assign( base, { type: 'select', value: yes === base.value ? yes : '', options: [ [ yes, switchChoices[ name ][ 0 ] ], [ '', switchChoices[ name ][ 1 ] ] ], help: '' } );
		}
		return Object.assign( base, { type: 'switch', on: ( control.return_value || 'yes' ) === base.value, yes: control.return_value || 'yes' } );
	}
	return Object.assign( base, { type: control.type } );
}

/** The Text Effects row: Off (a plain Appear) or how the text splits. */
function textfx( container ) {
	const type = get( container, 'weeline_type' );
	if ( ! [ 'reveal', 'split' ].includes( type ) ) return null;
	const split = optionsOf( controlsOf( container ).weeline_split_by );
	const seen = new Set();
	return {
		name: '@textfx',
		type: 'select',
		label: __( 'Text Effects', 'weeline' ),
		value: 'split' === type ? String( get( container, 'weeline_split_by' ) || 'words' ) : '',
		options: [ [ '', __( 'Off', 'weeline' ) ] ].concat( split.filter( ( [ v ] ) => ! seen.has( v ) && seen.add( v ) ) ),
	};
}

/**
 * The Nested row: a Timeline inside another Timeline plays on its own, by its
 * own trigger; playing it as one step of the outer Timeline is Weeline Pro's
 * (D-110). A line and the Get Pro link, nothing locked (D-42); Weeline Pro
 * hides the row (hideRow) and plays it nested. Null anywhere else, or when
 * the link is hidden.
 */
function nestedRow( container ) {
	if ( 'timeline' !== get( container, 'weeline_type' ) ) return null;
	const outer = container.parent && container.parent !== container ? timelineOf( container.parent ) : null;
	if ( ! outer || ! proUrl() ) return null;
	return {
		name: '@nested',
		type: 'getpro', // not 'pronote': Weeline Pro 1.0.0 registers that type for its own notes
		block: true,
		label: __( 'Inside another Timeline', 'weeline' ),
		text: __( 'It plays on its own, by its own trigger. With Weeline Pro, the outer Timeline plays it as one step of its sequence.', 'weeline' ),
		url: proUrl(),
	};
}

/** A Draw's own trigger rows: a Timeline it sits in decides when it plays (Q-080). */
const TIMELINE_TIMED = [ 'weeline_draw_start', 'weeline_draw_once' ];

/** Whether the row is one the element's Timeline makes unused. */
function timedByTimeline( container, name ) {
	if ( ! TIMELINE_TIMED.includes( name ) ) return false;
	return !! ( container.parent && container.parent !== container && timelineOf( container.parent ) );
}

/**
 * The rows for a list of control names: pairs joined, hidden ones left out.
 *
 * @param {Object}   container
 * @param {string[]} names
 */
export function rows( container, names ) {
	const out = [];
	for ( let i = 0; i < names.length; i++ ) {
		const name = names[ i ];
		if ( rowHidden( container, name ) || timedByTimeline( container, name ) ) continue;
		if ( '@repeat' === name ) {
			out.push( { name, type: 'repeat', label: __( 'Repeat', 'weeline' ), help: __( 'Off plays it once. Loop starts it over each time; Alternate plays it forward, then back.', 'weeline' ) } );
			continue;
		}
		if ( '@textfx' === name ) {
			const r = textfx( container );
			if ( r ) out.push( r );
			continue;
		}
		if ( '@nested' === name ) {
			const r = nestedRow( container );
			if ( r ) out.push( r );
			continue;
		}
		if ( '@' === String( name ?? '' )[ 0 ] ) {
			// A row with no control, an extension's (registerField).
			const ext = fieldFor( name, undefined );
			const r = ext && 'function' === typeof ext.row ? ext.row( container, name, undefined ) : null;
			if ( r ) out.push( Object.assign( { name }, r, { type: ext.type || r.type } ) );
			continue;
		}
		const r = row( container, name );
		if ( ! r ) continue;

		// X and Y: one row.
		const twin = name.endsWith( '_x' ) ? name.slice( 0, -2 ) + '_y' : null;
		const next = twin && names[ i + 1 ] === twin && ! rowHidden( container, twin ) ? row( container, twin ) : null;
		if ( next && 'number' === r.type && 'number' === next.type ) {
			out.push( { type: 'pair', name, label: r.label.replace( /\s+X$/, '' ), a: r, b: next } );
			i++;
			continue;
		}
		out.push( r );
	}
	return out;
}

/** The groups of an editor, empty ones dropped. */
export function groups( container, spec ) {
	return spec.map( ( [ head, names ] ) => ( { head, rows: rows( container, names ) } ) ).filter( ( g ) => g.rows.length );
}

/** What a number field writes: a number, '' when emptied; a slider keeps its unit. */
export function numberValue( r, text ) {
	const raw = String( text ).trim().replace( /[^0-9.eE+-]/g, '' );
	const n = '' === raw ? '' : Number( raw );
	if ( '' !== n && ! Number.isFinite( n ) ) return undefined;
	let v = n;
	// Elementor gives a NUMBER control without limits `min: ''` / `max: ''`,
	// and Number( '' ) is 0: only a real number is a limit.
	const limit = ( x ) => ( '' === x || null === x || undefined === x || 'boolean' === typeof x || ! Number.isFinite( Number( x ) ) ? null : Number( x ) );
	const min = limit( r.min );
	const max = limit( r.max );
	if ( '' !== v && null !== min ) v = Math.max( min, v );
	if ( '' !== v && null !== max ) v = Math.min( max, v );
	if ( r.slider ) {
		// A plain copy: `r.value` comes from the panel's Alpine state, and its
		// nested `sizes: []` would be written as an Alpine proxy, which
		// Elementor's structuredClone() refuses, breaking every later write.
		const was = r.value && 'object' === typeof r.value ? JSON.parse( JSON.stringify( r.value ) ) : {};
		return Object.assign( was, { unit: was.unit || r.unit || 'px', size: v } );
	}
	return v;
}
