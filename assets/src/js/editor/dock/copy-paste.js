/**
 * Copy, paste and delete a part of an element's animation, and copy / paste a
 * Timeline's timing.
 *
 * A part (Animation In, Then Loop, or one Weeline Pro registered) is a set
 * of settings. Copy keeps them (in localStorage, so another editor tab or the
 * next session can paste them); Paste writes them to another element in one
 * undo step; Delete clears the part. Pasting an In keeps the target's own
 * timing: its place in the sequence and its Timeline settings are not part of
 * it.
 *
 * Animation In and Then Loop are kept as a Motion Spec (spec/README.md):
 * the In is the Spec's `entrance` without `at` / `position`, the Loop its
 * `loop` (switched on). Paste validates it and replaces that part of the
 * target only. An extension's In settings travel when it claims them under
 * `entrance.` in the Spec.
 *
 * Timing stays the rows' played spans, not a Spec: a row that follows the
 * one before has no `at` of its own, and a staggered bar is longer than its
 * Duration — the spans say what plays, and commit.js turns each into the
 * settings that make it on the target.
 *
 * Timing is every row's place and length, in order, from one Timeline to
 * another: the second plays to the first's rhythm, keeping its own looks.
 *
 * A registered part (SVG Draw, draw-part.js; Pro's) takes part through
 * registerPart (registry.js): `spec: { scope }` (kept as that part of a
 * Motion Spec, as the In and the Loop are: SVG Draw is the Spec's `draw`) or
 * `copy( entry ) -> { keys, on }` (the settings that make it up, and
 * settings to force on when pasted), `remove( entry ) -> settings` (what
 * deleting it writes), `timing( entry )` (what to keep of it with the
 * timing) and `pasteTiming( entry, data, settings, target )`. A row with no
 * In (only a Draw) is timed by its Draw.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 5413-5496 (clipboard, partKeys, copyPart, pastePart), 5622-5630
 * (deletePart) and 5933-5979 (timingRows, timingClip, copyTiming,
 * pasteTiming). Scroll Keyframes and Out are Weeline Pro's.
 */
import { __ } from '../../lib/i18n.js';
import { batch, nameOf, setting, write } from './glue.js';
import { nodeOf, settingsFor } from '../../spec/index.js';
import { validate } from '../../spec/validate.js';
import { partEntries, partOf } from './registry.js';
import { settingsOf } from './commit.js';
import { leadOf } from './span.js';
import { state, ui } from './state.js';
import { round } from './util.js';

const CLIP = 'weelineDockClipboard';
const TIMING = 'weelineDockTiming';

/** The part of a row as a name: Animation In, Then Loop, or a registered part's label. */
export function partName( part ) {
	if ( 'in' === part ) return __( 'Animation In', 'weeline' );
	if ( 'loop' === part ) return __( 'Then Loop', 'weeline' );
	return partOf( part )?.label || '';
}

/** What was copied, { part, from, spec } (a registered part: { part, from, settings }), or null. */
export function clipboard() {
	try {
		const clip = JSON.parse( window.localStorage.getItem( CLIP ) || 'null' );
		return clip && clip.part && ( clip.spec || clip.settings ) ? clip : null;
	} catch ( e ) {
		return null;
	}
}

/**
 * How the free parts are written back: which part of the Spec each replaces.
 * The In leaves its place in the sequence alone (pasting a look keeps the
 * target's timing).
 */
const SPEC_PARTS = {
	in: { scope: [ 'entrance' ], except: [ 'entrance.at' ] },
	loop: { scope: [ 'loop' ] },
};

/**
 * How a part is written back from a Spec: a free one's above, or a registered
 * part's own `spec` ({ scope: [ 'draw' ] }: SVG Draw is the Spec's `draw`).
 */
const specPart = ( part ) => SPEC_PARTS[ part ] || partOf( part )?.spec || null;

/** A part as a Spec: the In's `entrance` (no `at`), or its object (`loop`, `draw`), switched on. */
function partSpec( entry, part ) {
	const node = nodeOf( entry.container );
	if ( 'in' === part ) {
		const entrance = Object.assign( {}, node.entrance || {} );
		delete entrance.at;
		delete entrance.position;
		return { spec: 1, entrance };
	}
	// Turning a part on travels with it: a loop that was off when copied still pastes as on.
	const key = specPart( part ).scope[ 0 ];
	return { spec: 1, [ key ]: Object.assign( {}, node[ key ] || {}, { on: true } ) };
}

/** A registered part's settings, from its copy(): the keys that make it up, and what to switch on. */
function partSettings( entry, part, bar ) {
	const own = partOf( part )?.copy?.( entry, bar );
	const settings = {};
	( own && Array.isArray( own.keys ) ? own.keys : [] ).forEach( ( key ) => {
		const value = setting( entry.container, key );
		if ( undefined !== value ) settings[ key ] = JSON.parse( JSON.stringify( value ) );
	} );
	return Object.assign( settings, ( own && own.on ) || {} );
}

export function copyPart( entry, part, bar = null ) {
	const clip = { part, from: nameOf( entry.container ) };
	if ( specPart( part ) ) clip.spec = partSpec( entry, part );
	else clip.settings = partSettings( entry, part, bar );

	try {
		window.localStorage.setItem( CLIP, JSON.stringify( clip ) );
	} catch ( e ) {}
}

export function pastePart( entry ) {
	const clip = clipboard();
	if ( ! clip ) return;
	let settings = clip.settings || null;
	if ( clip.spec && specPart( clip.part ) ) {
		const checked = validate( clip.spec );
		settings = checked.ok ? settingsFor( entry.container, checked.spec, specPart( clip.part ) ) : null;
	}
	if ( ! settings ) return;
	write( entry.container, settings );
	state.active = { id: entry.container.id, part: clip.part };
}

/** In: the element leaves the sequence (no entrance). Then Loop: switched off. */
export function deletePart( entry, part, bar = null ) {
	let settings = null;
	if ( 'in' === part ) settings = { weeline_type: '' };
	else if ( 'loop' === part ) settings = { weeline_loop_on: '' };
	else settings = partOf( part )?.remove?.( entry, bar ) || null;
	if ( ! settings ) return;
	write( entry.container, settings );
	state.active = null;
}

/** Whether a part can be copied and pasted: the free two, and the registered that say so (a `spec` or a `copy`). */
export const copyable = ( part ) => 'in' === part || 'loop' === part || !! partOf( part )?.spec || 'function' === typeof partOf( part )?.copy;

// ── A Timeline's timing ──────────────────────────────────────────────────

/** The rows of the Timeline shown, in order, that have a bar of their own to time (an In, or a Draw-only row's Draw). */
function timingRows() {
	return ( state.map ? state.map.rows : [] )
		.map( ( row ) => Object.values( ui.rows ).find( ( e ) => e.row === row ) || null )
		.filter( ( entry ) => entry && leadOf( entry.row ) && ! entry.row.sceneHead && ! entry.row.nested && ! entry.row.scroll );
}

/** What was copied, { from, rows }, or null. */
export function timingClip() {
	try {
		const clip = JSON.parse( window.localStorage.getItem( TIMING ) || 'null' );
		return clip && Array.isArray( clip.rows ) ? clip : null;
	} catch ( e ) {
		return null;
	}
}

export function copyTiming() {
	const rows = timingRows().map( ( entry ) => {
		const row = { in: entry.row.in ? entry.row.in.slice() : null };
		partEntries().forEach( ( [ name, part ] ) => {
			try {
				const data = part.timing?.( entry );
				if ( undefined !== data ) ( row.parts = row.parts || {} )[ name ] = data;
			} catch ( e ) {}
		} );
		return row;
	} );
	try {
		window.localStorage.setItem( TIMING, JSON.stringify( { from: state.host ? nameOf( state.host ) : '', rows } ) );
	} catch ( e ) {}
}

/** Row by row, as far as both Timelines go: one undo step. */
export function pasteTiming() {
	const clip = timingClip();
	if ( ! clip ) return;

	batch( () => {
		timingRows().forEach( ( entry, i ) => {
			const from = clip.rows[ i ];
			if ( ! from ) return;
			// The In's place and length, where both rows have an In.
			const both = Array.isArray( from.in ) && entry.row.in;
			const inNow = both ? [ round( from.in[ 0 ] ), round( from.in[ 1 ] ) ] : entry.row.in;
			const settings = both ? settingsOf( { part: 'in', mode: 'both', entry, from: entry.row.in.slice(), now: inNow } ) : {};
			Object.keys( from.parts || {} ).forEach( ( name ) => {
				try {
					partOf( name )?.pasteTiming?.( entry, from.parts[ name ], settings, { in: inNow || null } );
				} catch ( e ) {}
			} );
			if ( Object.keys( settings ).length ) write( entry.container, settings );
		} );
	} );
}
