/**
 * The Timeline dock's extension points, `weeline.dock.register*`.
 *
 * The dock draws what is free: a row per child with its In bar, Loop bar and
 * stagger pieces, the ruler, the playhead. Weeline Pro adds the rest
 * through these, never by editing the dock:
 *
 *   registerPart( name, { draw( lane, row, entry, kit ), legend, ... } )
 *       A kind of bar on a row (SVG Draw, which the free dock registers
 *       itself in draw-part.js; Pro's Out, clips, keyframes). `draw` runs for
 *       every row, after the In and Loop bars, and appends to the row's
 *       `lane`; `row` is the engine's map row (`_weelineTimelineMap.rows`),
 *       `entry` is { line, row, container, in, lane } (`in` is null on a row
 *       with no In), `kit` is { el, x, position, lab, fmt, round, state }.
 *       `legend` ({ key, label, optional }) adds an entry to the footer's
 *       key (class weeline-dock__swatch--{key}); `optional`: shown only while a
 *       row has the part's bar (`span`). `label` names the part in menus.
 *       Every hook that is about one bar gets that bar's element as its
 *       last argument (`bar`, null when no bar of the part is meant): a part
 *       that draws several bars on a row (clips) tells them apart by an id
 *       of its own in `bar.dataset.key`.
 *       `ease( entry, bar )` -> { current, set( value ), title, defaults, key }
 *       lets it open the easing picker (`key`: the control whose choices it
 *       offers, `weeline_ease` when left out); the right-click menu then offers
 *       "Easing…" and a double-click on the bar opens it, as for the In.
 *       `facts( entry, bar )` -> [ { label, text } | { text } ] adds to the
 *       footer's account of the selected row (`bar`: its marked bar, when
 *       that is one of this part's).
 *       `span( row )` -> [ from, to ] | null: the part's time on a map row.
 *       On a row with no In bar, the first part with a span stands for the
 *       element (span.js): Previous / Next, align, distribute, cascade,
 *       nudge, a group drag and Copy timing use it.
 *       The editing tools reach a part through these (all optional; a bar
 *       is `.weeline-dock__bar[data-part="{name}"]`, with `.weeline-dock__grip--start`
 *       / `--end` grips if its length can change):
 *         drag( entry, bar ) -> [ from, to ] | null
 *             the span of the part's bar when it may be dragged (the dock
 *             does the pointer, snapping and the one undo step).
 *         limits( entry, bar ) -> { min }
 *             the earliest its start may be dragged to (default 0).
 *         commit( d, settings )
 *             runs for EVERY drag with d = { part, mode: 'move' | 'start' |
 *             'end' | 'both', entry, from, now, bar }; add the part's settings
 *             to `settings` when d.part is its own, or adjust what the In
 *             bar's will write (stretching tracks with it).
 *         shift( entry, delta, settings )
 *             runs for every element moved whole (a group drag, nudge,
 *             align / distribute / cascade): add what moves with it.
 *         magnet( entry ) -> number[]
 *             times of this row that other bars' edges lock onto.
 *         copy( entry, bar ) -> { keys, on } / remove( entry, bar ) -> settings
 *             Copy, Paste and Delete of the part: the settings that make it
 *             up (and some to force on when pasted), and what deleting it
 *             writes.
 *         timing( entry ) / pasteTiming( entry, data, settings, target )
 *             what to keep of it with a Timeline's copied timing, and how
 *             to put it back (adding to `settings`); `target.in` is the
 *             row's In span once the paste has landed (null: no In).
 *   registerMode( name, { match( selection ), map( host ), label( t ), step,
 *                         commit( d ), shift( entry, delta ) } )
 *       Another thing the dock follows besides a Timeline (a section's scroll
 *       animations): `match` returns the host container for a selection, or
 *       null; `map` returns that host's map (with a `tl` clock handle, see
 *       kit/handle.js) or null while there is none; `label` formats a time
 *       for the ruler and the clock; `step` is the snap step. The free
 *       editing tools stay off in a mode unless it brings `commit( d )` and
 *       `shift( entry, delta )`, which return the settings a drag (see
 *       above) and a move of a whole element write.
 *   registerTool( { id, icon, label, action(), active() } )
 *       A button in the header's tools.
 *   registerStagger( ( container, row ) => void )
 *       What a press on a staggered bar's handle opens instead of dragging
 *       the gap (Weeline Pro's Stagger Studio, Q-151). The last one
 *       registered; with none the handle drags how far apart the pieces are.
 *   registerMenu( ( entry, part, extra ) => [ { label, icon, keys, action,
 *       danger, disabled, title } | 'sep' ] )
 *       Items for the right-click menu of a bar (`extra.bar`: the bar
 *       pressed, null on the lane; `extra.t`: the time under the pointer).
 *
 * Each returns a function that takes the registration back. A registration
 * after the dock is built redraws it (`changed`).
 */
const parts = new Map();
export const modes = new Map();
const tools = new Map();
const menus = [];
const listeners = [];

/** The dock hears registrations that come late. */
export function changed( fn ) {
	listeners.push( fn );
}

const notify = () => listeners.forEach( ( fn ) => fn() );

function add( map, name, def ) {
	if ( ! name || ! def || 'object' !== typeof def ) return () => {};
	map.set( String( name ), def );
	notify();
	return () => {
		if ( map.get( String( name ) ) === def ) {
			map.delete( String( name ) );
			notify();
		}
	};
}

export const registerPart = ( name, def ) => add( parts, name, def );
export const registerMode = ( name, def ) => add( modes, name, def );

export function registerTool( def ) {
	return add( tools, def?.id, def );
}

let staggerEditor = null;

export function registerStagger( fn ) {
	if ( 'function' !== typeof fn ) return () => {};
	staggerEditor = fn;
	notify();
	return () => {
		if ( staggerEditor === fn ) {
			staggerEditor = null;
			notify();
		}
	};
}

/** The registered stagger editor, or null. */
export const staggerEditorOf = () => staggerEditor;

export function registerMenu( fn ) {
	if ( 'function' !== typeof fn ) return () => {};
	menus.push( fn );
	notify();
	return () => {
		const at = menus.indexOf( fn );
		if ( at > -1 ) menus.splice( at, 1 );
	};
}

export const partList = () => Array.from( parts.values() );
/** [ name, definition ] for every registered part. */
export const partEntries = () => Array.from( parts.entries() );
export const partOf = ( name ) => parts.get( String( name ) ) || null;

/**
 * One bar of a part on a row: the one whose `data-key` is `key` (a part that
 * draws several bars on a row, as Pro's clips do, gives each its own id
 * there), else the part's first bar. Null when the row has none.
 *
 * @param {Object} entry { line, … }
 * @param {string} part  The part's name.
 * @param {string} [key] The bar's `data-key`.
 * @return {HTMLElement|null}
 */
export function barFor( entry, part, key = '' ) {
	const line = entry?.line;
	if ( ! line || ! part ) return null;
	const bars = Array.from( line.querySelectorAll( '.weeline-dock__bar[data-part]' ) ).filter( ( b ) => b.dataset.part === String( part ) );
	return ( key ? bars.find( ( b ) => b.dataset.key === String( key ) ) : null ) || bars[ 0 ] || null;
}

/** What the dock remembers of a pressed bar: its element, part and key. */
export const activeOf = ( id, bar ) => ( { id, part: bar.dataset.part, key: bar.dataset.key || '' } );
export const toolList = () => Array.from( tools.values() );
export const menuList = () => menus.slice();
