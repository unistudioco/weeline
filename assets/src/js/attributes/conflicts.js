/**
 * Which motion keeps a property when two want it — the JavaScript side of
 * src/Elementor/Conflicts.php, for the canvas (attributes/build.js) and the
 * conflicts explainer in Elementor's panel (editor/conflicts.js).
 *
 *   pin (Sticky)
 *     › Mouse (Magnetic › Mouse Track › 3D Tilt)
 *     › Hover / Click
 *     › Scroll Effects
 *     › Loop
 *     › Velocity Skew
 *
 * The Entrance plays first, so it only meets the pin and Scroll Effects (it
 * skips just the property they hold, D-44). Keep in step with
 * Conflicts.php and EntranceTab::loop_props(); the tables come from PHP
 * (Vocabulary::export()).
 *
 * Extensions add their layers with `weeline.conflicts.register()` in the
 * editor's window, the JavaScript twin of the `weeline_conflict_rules`
 * filter: a rule gets ( settings, resolved, isContainer ) and returns the
 * resolved rule, the same four keys. `weeline.conflicts.effectValues()` is
 * the twin of `weeline_effect_values`: a function gets the values of an
 * Entrance or Hover/Click effect, ( values, layer, settings ), and returns
 * them again, changed.
 */
import { has, isNumeric, toFloat, toText, trim } from './php.js';
import { base, interaction, loop, props } from './vocabulary.js';
import { props as scrollFxProps } from './scroll-effects.js';

const isObject = ( v ) => !! v && 'object' === typeof v;

/**
 * The values an effect starts from, after the extensions' functions — the
 * second half of Conflicts::effect_values(). Each function gets the values so
 * far; one that throws is skipped, so the values stay as they were.
 *
 * @param {Object}     values  The preset's values.
 * @param {string}     layer   'entrance' or 'interaction'.
 * @param {Object}     s       The element's display settings.
 * @param {Function[]} [hooks] Extensions' functions, ( values, layer, settings ) => values.
 * @return {Object}
 */
function effectValues( values, layer, s, hooks ) {
	let filtered = values;

	( Array.isArray( hooks ) ? hooks : [] ).forEach( ( fn ) => {
		try {
			filtered = fn( { ...filtered }, layer, s );
		} catch ( error ) {
			// eslint-disable-next-line no-console
			console.error( 'Weeline: an effect values hook failed', error );
		}
	} );

	return checkedValues( filtered, values );
}

/**
 * The filtered values, field by field: each is kept only when it is a
 * vocabulary field of the right kind, else the preset's value stays —
 * Conflicts::checked_values(). A number for opacity, positions, scale,
 * rotations, skews and blur; text for clip and the two origins.
 */
function checkedValues( filtered, values ) {
	if ( ! isObject( filtered ) ) return values;

	const checked = {};

	Object.keys( values ).forEach( ( field ) => {
		const value = has( filtered, field ) ? filtered[ field ] : null;
		const fits = 'string' === typeof values[ field ] ? 'string' === typeof value : 'number' === typeof value && Number.isFinite( value );
		checked[ field ] = fits ? value : values[ field ];
	} );

	return checked;
}

/**
 * The values a Hover/Click moves the element to — Conflicts::interaction_values().
 *
 * @param {Object}     vocab   Vocabulary::export().
 * @param {Object}     s       The element's display settings.
 * @param {Function[]} [hooks] Extensions' effect values functions.
 */
export function interactionValues( vocab, s, hooks = [] ) {
	const own = { ...vocab.neutral, ...interaction( vocab, toText( s.weeline_interaction_effect ?? 'grow' ) ) };
	return effectValues( own, 'interaction', s, hooks );
}

/**
 * The Entrance's starting values — Conflicts::entrance_values().
 *
 * @param {Object}     vocab   Vocabulary::export().
 * @param {Object}     s       The element's display settings.
 * @param {Function[]} [hooks] Extensions' effect values functions.
 */
export function entranceValues( vocab, s, hooks = [] ) {
	return effectValues( base( vocab, toText( s.weeline_effect ?? 'fade-up' ) ), 'entrance', s, hooks );
}

/** What the Entrance drives on the element itself — Conflicts::entrance_props(). */
export function entranceProps( vocab, s, hooks = [] ) {
	if ( 'reveal' !== toText( s.weeline_type ?? '' ) ) return [];
	if ( 'stage' === ( s.weeline_starts ?? 'view' ) || 'none' === ( s.weeline_effect ?? '' ) ) return [];
	if ( '' !== trim( s.weeline_selector ?? '' ) || 'yes' === ( s.weeline_stagger ?? '' ) ) return [];
	return props( vocab, entranceValues( vocab, s, hooks ) );
}

/** The loop it plays, or '' — EntranceTab::loop_type(). */
export function loopType( vocab, s ) {
	if ( 'yes' !== ( s.weeline_loop_on ?? '' ) ) return '';
	const key = toText( s.weeline_loop ?? 'float' );
	return null !== loop( vocab, key ) ? key : '';
}

/** Whether the loop moves a Container's children instead — EntranceTab::loop_wave(). */
export function loopWave( vocab, s ) {
	return '' !== loopType( vocab, s ) && 'yes' === ( s.weeline_loop_wave ?? '' );
}

/** What the loop moves on the element itself — EntranceTab::loop_props(). */
export function loopProps( vocab, s ) {
	const key = loopType( vocab, s );
	if ( '' === key || loopWave( vocab, s ) ) return [];
	return loop( vocab, key ) || [];
}

/** The filtered rule, each part kept only with the right type — Conflicts::checked(). */
function checked( filtered, own ) {
	const f = isObject( filtered ) ? filtered : {};
	return {
		pin: 'string' === typeof f.pin ? f.pin : own.pin,
		off: isObject( f.off ) ? f.off : own.off,
		skip: isObject( f.skip ) ? f.skip : own.skip,
		blocked: isObject( f.blocked ) ? f.blocked : own.blocked,
	};
}

/**
 * Who owns what on one element — Conflicts::resolve().
 *
 * @param {Object}     vocab       Vocabulary::export().
 * @param {Object}     s           The element's display settings.
 * @param {boolean}    isContainer Whether it is a Container.
 * @param {Function[]} [rules]     Extensions' rules, ( settings, resolved, isContainer ) => resolved.
 * @param {Function[]} [effects]   Extensions' effect values functions, ( values, layer, settings ) => values.
 * @return {{ pin: string, off: Object, skip: Object, blocked: Object }}
 */
export function resolve( vocab, s, isContainer, rules = [], effects = [] ) {
	const off = {};
	const skip = {};
	const owner = {};

	const pin = 'yes' === ( s.weeline_sticky ?? '' ) ? 'sticky' : '';

	if ( '' !== pin ) Object.values( vocab.transform ).forEach( ( prop ) => ( owner[ prop ] = pin ) );

	const take = ( layer, list ) => {
		const lost = list.filter( ( p ) => has( owner, p ) );
		if ( lost.length ) skip[ layer ] = lost;
		list.forEach( ( p ) => {
			if ( ! has( owner, p ) ) owner[ p ] = layer;
		} );
	};

	// Magnetic first, so Mouse Track is the one that yields when both want x/y.
	[ 'magnet', 'track', 'tilt' ].forEach( ( mouse ) => {
		if ( 'yes' === ( s[ 'weeline_mouse_' + mouse ] ?? '' ) ) take( mouse, Object.values( vocab.mouse[ mouse ] || {} ) );
	} );

	if ( '' !== toText( s.weeline_interaction ?? '' ) && '' === trim( s.weeline_interaction_selector ?? '' ) ) {
		take( 'interaction', props( vocab, interactionValues( vocab, s, effects ) ) );
	}

	// Scroll Effects: below Hover / Click, above Loop.
	const scrollFx = scrollFxProps( vocab, s );
	if ( scrollFx.length ) take( 'scroll_fx', scrollFx );

	const looped = loopProps( vocab, s );
	if ( looped.length ) take( 'loop', looped );

	// The Entrance only meets the pin and Scroll Effects: it skips what they
	// hold. A property Scroll Effects lost to a higher layer is not theirs.
	const entrance = entranceProps( vocab, s, effects );
	let moved = [];

	if ( '' !== pin ) {
		const transform = Object.values( vocab.transform );
		moved = entrance.filter( ( p ) => transform.includes( p ) );
	}

	const lostFx = skip.scroll_fx || [];
	const held = scrollFx.filter( ( p ) => ! lostFx.includes( p ) );
	moved = moved.concat( entrance.filter( ( p ) => held.includes( p ) ) );

	if ( moved.length ) skip.entrance = moved.filter( ( p, i ) => moved.indexOf( p ) === i );

	const blocked = { ...owner };
	entrance.forEach( ( p ) => {
		if ( ! has( blocked, p ) ) blocked[ p ] = 'entrance';
	} );

	// Scroll Speed's lean: with Scroll Effects' Skew it adds on (the engine
	// hands the lean over, engine/lean.js); with any other skew it yields. No
	// lean (Max Skew 0) holds no skew.
	const lean = ! isNumeric( s.weeline_velocity_skew_max ?? null ) || toFloat( s.weeline_velocity_skew_max ) > 0;
	if ( 'yes' === ( s.weeline_velocity_skew ?? '' ) && lean ) {
		if ( has( blocked, 'skew' ) && 'scroll_fx' !== blocked.skew ) off.velocity_skew = true;
		else if ( ! has( blocked, 'skew' ) ) blocked.skew = 'velocity_skew';
	}

	const own = { pin, off, skip, blocked };
	let filtered = own;

	rules.forEach( ( rule ) => {
		try {
			filtered = rule( s, filtered, isContainer );
		} catch ( error ) {
			// eslint-disable-next-line no-console
			console.error( 'Weeline: a conflict rule failed', error );
		}
	} );

	return checked( filtered, own );
}
