/**
 * How a named motion becomes motion values — the JavaScript side of
 * src/Elementor/Vocabulary.php.
 *
 * The tables themselves are never restated: PHP prints them
 * (Vocabulary::export(), as `vocab` in the canvas and the editor config), and
 * every function here takes that printed table. Only the few lines that turn
 * the table into values are mirrored — keep them in step with Vocabulary.php.
 */
import { has, number, toFloat, toText } from './php.js';

/** The motion var each field becomes — Vocabulary::engine_state(). */
const MAP = { x: 'x', y: 'y', scale: 'scale', rotate: 'rotation', rotate_x: 'rotationX', rotate_y: 'rotationY', skew_x: 'skewX', skew_y: 'skewY' };

const H = { left: '0%', center: '50%', right: '100%' };
const V = { top: '0%', center: '50%', bottom: '100%' };

/** Keep only the fields `neutral` knows — PHP's array_intersect_key(). */
function fields( values, vocab ) {
	const out = {};
	Object.keys( values && 'object' === typeof values ? values : {} ).forEach( ( key ) => {
		if ( has( vocab.neutral, key ) ) out[ key ] = values[ key ];
	} );
	return out;
}

/** An effect's starting values — Vocabulary::base() (printed per preset). */
export function base( vocab, effect ) {
	return has( vocab.presets, effect ) ? { ...vocab.neutral, ...vocab.presets[ effect ] } : { ...vocab.neutral };
}

/** The ease a preset brings — Vocabulary::preset_ease(). */
export function presetEase( vocab, effect ) {
	const ease = has( vocab.presetEase, effect ) ? vocab.presetEase[ effect ] : '';
	return 'string' === typeof ease ? ease : '';
}

/** A Hover/Click effect's end values — Vocabulary::interaction(). */
export function interaction( vocab, effect ) {
	return has( vocab.interactions, effect ) ? fields( vocab.interactions[ effect ], vocab ) : {};
}

/** The properties a loop moves, or null — Vocabulary::loop(). */
export function loop( vocab, key ) {
	const props = has( vocab.loops, key ) ? vocab.loops[ key ] : null;
	return props && 'object' === typeof props ? Object.values( props ).map( toText ) : null;
}

/** Whether a loop has no direction — Vocabulary::loop_undirected(). */
export function loopUndirected( vocab, key ) {
	return Object.values( vocab.loopsFixed || {} ).includes( key );
}

/** The engine's ease for an Easing value, or '' — Vocabulary::ease(). */
export function ease( vocab, key ) {
	const value = has( vocab.ease, key ) ? vocab.ease[ key ] : '';
	return 'string' === typeof value ? value : '';
}

/** transform-origin for an anchor pair, or '' — Vocabulary::origin(). */
export function origin( x, y ) {
	if ( ( '' === x || 'center' === x ) && ( '' === y || 'center' === y ) ) return '';
	return ( has( H, x ) ? H[ x ] : '50%' ) + ' ' + ( has( V, y ) ? V[ y ] : '50%' );
}

/**
 * Field values as motion vars, only what differs from neutral, plus the end
 * a clip opens to — Vocabulary::motion_vars().
 *
 * @return {{ vars: Object, to: Object }}
 */
export function motionVars( vocab, values ) {
	const vars = {};
	const to = {};

	if ( 1 !== toFloat( values.opacity ) ) vars.opacity = toFloat( values.opacity );

	Object.keys( MAP ).forEach( ( field ) => {
		if ( toFloat( vocab.neutral[ field ] ) !== toFloat( values[ field ] ) ) vars[ MAP[ field ] ] = toFloat( values[ field ] );
	} );

	if ( toFloat( values.blur ) > 0 ) vars.filter = 'blur(' + toFloat( values.blur ) + 'px)';

	const clip = toText( values.clip );

	if ( has( vocab.clip, clip ) ) {
		vars.clipPath = vocab.clip[ clip ][ 0 ];
		to.clipPath = vocab.clip[ clip ][ 1 ];

		// A clip makes the entrance a fromTo, which ends only what its `to`
		// names: everything it starts from is named too.
		Object.keys( vocab.rest ).forEach( ( prop ) => {
			if ( has( vars, prop ) ) to[ prop ] = vocab.rest[ prop ];
		} );
	}

	const at = origin( toText( values.origin_x ), toText( values.origin_y ) );
	if ( '' !== at ) vars.transformOrigin = at;

	if ( has( vars, 'rotationX' ) || has( vars, 'rotationY' ) ) vars.transformPerspective = 1000;

	return { vars, to };
}

/** The properties a set of field values drives, in the conflict rule's terms — Vocabulary::props(). */
export function props( vocab, values ) {
	const out = [];
	Object.keys( motionVars( vocab, values ).vars ).forEach( ( prop ) => {
		const name = 'skewX' === prop || 'skewY' === prop ? 'skew' : prop;
		if ( ! out.includes( name ) && 'transformOrigin' !== name && 'transformPerspective' !== name ) out.push( name );
	} );
	return out;
}

/** Motion vars as the DSL's object literal — Vocabulary::literal(). */
export function literal( vars ) {
	return '{' + Object.keys( vars ).map( ( key ) => {
		const value = vars[ key ];
		return key + ': ' + ( 'string' === typeof value ? "'" + value.replace( /['";]/g, '' ) + "'" : number( value ) );
	} ).join( ', ' ) + '}';
}
