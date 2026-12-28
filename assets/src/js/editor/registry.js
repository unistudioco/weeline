/**
 * `weeline.panel` — the Motion panel's extension points.
 *
 * The free panel is built from these same tables: its own effect kinds, Add
 * entries and presets are registered here first (effects.js, presets.js),
 * and Weeline Pro adds its own beside them. Nothing in the free panel
 * knows a Pro feature by name; a kind, a row type or a view that nobody
 * registered simply is not there.
 *
 *   registerEffectKind( id, def )      an effect the panel lists, adds, edits and removes
 *       def: { label, group, key, on, active( c ), icon( c ), name( c ), owns( name ),
 *              groups, notes( c ), needs( c ), needsText, playable, add, blockedBy( c ), pins( c ),
 *              elsewhere( c ), after, listed }
 *         key       the setting that turns it on (or ( c ) => key)
 *         on        the value written to add it ('yes' when not given; or ( c ) => value)
 *         active    whether it is on (else: key is 'yes' and its control shows)
 *         owns      the settings that belong to it (reset when it is removed)
 *         groups    its editor: [ [ heading, [ control names ] ], … ]
 *         notes     lines shown under the editor's last group, in the note style
 *                   (SVG Draw's "Needs a stroke"); read again a moment after each
 *                   change, once the canvas has drawn the element again
 *         add       more values written when it is added (or ( c ) => values)
 *         blockedBy why it cannot be added next to what is on ('' when it can)
 *         pins      true when it pins the element (Sticky and the Mouse effects clash with it)
 *         elsewhere on an element the kind does not apply to (no controls for it there):
 *                   why, in a few words ("For Containers: …"). The Add list then shows
 *                   it dimmed with that reason as its tooltip, instead of leaving it out
 * *         after     the kind it is listed after (else last)
 *         listed    false: not offered in the Add list (only kept in the effects list)
 *       Registering an id that exists extends that kind: `owns` is added to its
 *       own, `groups` may be a function of the kind's groups, the rest replaces.
 *   addEntry( group, { kind, label, icon, values } )   an Add-list entry (values may be ( c ) => values)
 *       A kind registered with a `group` gets its own entry. Weeline Pro's features the free
 *       plugin only describes (config `pro.teasers`, pro-teasers.js) are shown dimmed in the same
 *       groups, until a kind with the same id is registered: the real entry replaces the teaser.
 *   registerConflict( kind, ( c, entry ) => reason )   one more reason a kind cannot be added
 *   registerPreset( group, { label, icon, values } )   a Motion preset
 *   registerField( match( name, control ), def )       how a row is drawn
 *       def: { type, row( c, name, control ), template }   a row type of its own
 *            (Alpine markup for `r`, shown when `r.type === type`), or
 *            { label, optionLabels }                       the panel's words for a row
 *            { placeholder }   a number or text row's placeholder: text, or
 *                              ( c, name, control ) => text (Pro's Customize shows the
 *                              preset's own value in an empty field); else the control's.
 *                              A def with only a placeholder changes nothing else of the row.
 *            { many( rows ) }   with several elements selected: their rows of this
 *                              name (the first one's first) as what the one row
 *                              shows, laid over the first. A row type with none is
 *                              left out then. What its functions write to the first
 *                              element goes to them all.
 *       A name starting with '@' is a row with no control (row() returns it or null).
 *       A row with `block: true` puts its label on a line of its own and its
 *       control the whole width under it (a slider's track first).
 *   registerRoute( prefix, { set( c, name, value ), setNumber( c, name, value ) } )
 *                                     writes for rows named `prefix…` (rows with no control)
 *   registerEase( owner, { value( c ), set( c, key, value ), duration( c ), css( c, value ) } )
 *                                     an easing that is its own data: openEase( owner + ':ease' )
 *       owner '*': css( c, name, value ) draws a value the named list does not know
 *   registerView( id, { template, data(), onSelect( c, changed, view ), onChange( c ), keys( event ) } )
 *       template  Alpine markup inside the view (panel.ui has the panel's parts)
 *       data      state and methods merged into the panel's component (getters kept;
 *                 an init() runs after the panel's own)
 *       onSelect  another element was selected: the view to show ('' for the panel's choice)
 *       onChange  the element's settings changed
 *       keys      a key pressed inside the panel while the view shows: true when handled
 *   registerSection( where, { template, data() } )   'head' (list toolbar), 'list' (after
 *                                     Effects), 'ease' (under the named easings), 'drawer'
 *                                     (after every view: a side drawer, e.g. a chat)
 *   registerIcon( name, svgInner )     an icon for the above (16x16, currentColor)
 *   sharedRows( names )                more rows under the effects (also: ( list ) => list)
 *   hideRow( ( container, name ) => boolean )   hide a row of Weeline's own for an
 *                                     element (display only; returns a function that
 *                                     takes it back)
 *   on( 'open' | 'close' | 'select' | 'change', fn )
 *   open( at?, effect? ), close(), refresh()
 *   go( view )                         show a view ('list', or a registered one) — e.g.
 *                                     Weeline Pro's 'assistant' view from its own
 *                                     shortcut; the 'head' section is its toolbar button
 *   ui                                 the panel's markup helpers, for templates
 *
 * Register before the panel is built: Weeline builds it once the editor
 * has started and every script has run (editor.js), so a script that
 * depends on `weeline-editor` and registers when it runs is in time. A
 * view, section or row type registered later makes the panel rebuild, with a
 * warning in the console.
 */
import { addIcon } from './icons.js';

const kinds = new Map();
const kindOrder = [];
const addGroups = [];
const presetGroups = [];
const conflicts = new Map();
const fields = [];
const routes = [];
const eases = new Map();
const views = new Map();
const sections = { head: [], list: [], ease: [], drawer: [] };
let shared = [];
const listeners = new Map();

/** What the panel hands the registry once it is built (panel.js). */
let host = null;

const isFn = ( f ) => 'function' === typeof f;

/** Something that changes the panel's markup arrived after it was built. */
function late( what ) {
	if ( ! host ) return;
	// eslint-disable-next-line no-console
	console.warn( `Weeline: ${ what } was registered after the Motion panel was built; it is rebuilt. Register when your script runs.` );
	host.rebuild();
}

function group( list, id, head ) {
	let g = list.find( ( x ) => x.id === id );
	if ( ! g ) {
		g = { id, head: head || id, items: [] };
		list.push( g );
	}
	return g;
}

// ── Effect kinds ─────────────────────────────────────────────────────────

export function registerEffectKind( id, def = {} ) {
	if ( ! id || ! def || 'object' !== typeof def ) return;
	const had = kinds.get( id );
	if ( had ) {
		const next = Object.assign( {}, had, def );
		if ( def.owns && had.owns ) next.owns = ( name ) => had.owns( name ) || def.owns( name );
		if ( isFn( def.groups ) ) next.groups = def.groups( had.groups || [] );
		kinds.set( id, next );
		host?.touch();
		return;
	}
	const kind = Object.assign( { label: id, icon: () => '', owns: () => false, groups: [] }, def );
	kinds.set( id, kind );
	const after = def.after ? kindOrder.indexOf( def.after ) : -1;
	if ( after > -1 ) kindOrder.splice( after + 1, 0, id );
	else kindOrder.push( id );
	if ( false !== def.listed && kind.group ) addEntry( kind.group, { kind: id } );
	host?.touch();
}

/** The kinds, in the order they are listed. */
export const allKinds = () => kindOrder.map( ( id ) => [ id, kinds.get( id ) ] );
export const kindOf = ( id ) => kinds.get( id ) || null;

/** Name a group of the Add list (the free groups are named in effects.js). */
export function defineAddGroup( id, head ) {
	group( addGroups, id, head ).head = head;
}

export function addEntry( groupId, entry ) {
	if ( ! entry || ! entry.kind ) return;
	group( addGroups, groupId ).items.push( entry );
	host?.touch();
}

export const addList = () => addGroups;

export function registerConflict( kind, fn ) {
	if ( ! isFn( fn ) ) return;
	if ( ! conflicts.has( kind ) ) conflicts.set( kind, [] );
	conflicts.get( kind ).push( fn );
}

/** The extra reasons registered for a kind, the first that applies, or ''. */
export function extraConflict( kind, c, entry ) {
	for ( const fn of conflicts.get( kind ) || [] ) {
		const why = fn( c, entry );
		if ( why ) return String( why );
	}
	return '';
}

// ── Presets ──────────────────────────────────────────────────────────────

export function definePresetGroup( id, head ) {
	group( presetGroups, id, head ).head = head;
}

export function registerPreset( groupId, preset ) {
	if ( ! preset || ! preset.label || ! preset.values ) return;
	group( presetGroups, groupId ).items.push( preset );
	host?.touch();
}

export const presetList = () => presetGroups;

// ── Rows ─────────────────────────────────────────────────────────────────

export function registerField( match, def = {} ) {
	if ( ! isFn( match ) || ! def ) return;
	fields.push( { match, def } );
	if ( def.template ) late( `the row type "${ def.type }"` );
}

/** A def that only gives a placeholder: it leaves the row's other parts to the rest. */
const onlyPlaceholder = ( def ) => Object.keys( def ).every( ( k ) => 'placeholder' === k );

/** The registered field for a row, the last registered first. */
export function fieldFor( name, control ) {
	for ( let i = fields.length - 1; i >= 0; i-- ) {
		if ( ! onlyPlaceholder( fields[ i ].def ) && fields[ i ].match( name, control ) ) return fields[ i ].def;
	}
	return null;
}

/** The registered placeholder for a row (text or a function), the last registered first; undefined when none. */
export function placeholderFor( name, control ) {
	for ( let i = fields.length - 1; i >= 0; i-- ) {
		if ( undefined !== fields[ i ].def.placeholder && fields[ i ].match( name, control ) ) return fields[ i ].def.placeholder;
	}
	return undefined;
}

/** The row types with markup of their own. */
export const fieldTemplates = () => fields.map( ( f ) => f.def ).filter( ( d ) => d.type && d.template );

export function registerRoute( prefix, def ) {
	if ( ! prefix || ! def ) return;
	routes.push( { prefix: String( prefix ), def } );
}

export function routeFor( name ) {
	const n = String( name || '' );
	return routes.find( ( r ) => n.startsWith( r.prefix ) ) || null;
}

export function registerEase( owner, def ) {
	if ( ! owner || ! def ) return;
	eases.set( String( owner ), def );
}

export const easeFor = ( owner ) => eases.get( owner ) || null;

const hiders = [];

/**
 * Hide one of Weeline's own rows in the Motion panel, for a reason
 * Elementor's `condition` cannot say (the parent: a Timeline another
 * extension plays by the scroll owns its children's timing). `fn( container,
 * name )` returns true to hide the row `name` (an `@` row too: `@repeat`) for
 * that element. Display only: nothing stored changes, and the value is kept.
 * A function that throws hides nothing.
 *
 * @api Used by Weeline Pro; keep the signature (a change is announced in the changelog).
 *
 * @param {Function} fn ( container, name ) => boolean
 * @return {() => void} Take it back.
 */
export function hideRow( fn ) {
	if ( ! isFn( fn ) ) return () => {};
	hiders.push( fn );
	host?.touch();
	return () => {
		const at = hiders.indexOf( fn );
		if ( at > -1 ) hiders.splice( at, 1 );
		host?.touch();
	};
}

/** Whether a registered function hides this row for this element. */
export function rowHidden( container, name ) {
	return hiders.some( ( fn ) => {
		try {
			return true === fn( container, name );
		} catch ( e ) {
			return false;
		}
	} );
}

export function sharedRows( names ) {
	if ( isFn( names ) ) shared = names( shared.slice() ) || shared;
	else if ( Array.isArray( names ) ) names.forEach( ( n ) => ! shared.includes( n ) && shared.push( n ) );
	host?.touch();
	return shared.slice();
}

// ── Views and sections ───────────────────────────────────────────────────

export function registerView( id, def ) {
	if ( ! id || ! def || [ 'list', 'add', 'presets', 'edit', 'pop', 'ease' ].includes( id ) ) return;
	views.set( id, def );
	late( `the view "${ id }"` );
}

export const viewOf = ( id ) => views.get( id ) || null;
export const allViews = () => [ ...views.entries() ];

export function registerSection( where, def ) {
	if ( ! sections[ where ] || ! def ) return;
	sections[ where ].push( def );
	late( `a "${ where }" section` );
}

export const sectionsAt = ( where ) => sections[ where ] || [];

export function registerIcon( name, body ) {
	addIcon( name, body );
}

// ── Events and the panel itself ──────────────────────────────────────────

export function on( event, fn ) {
	if ( ! isFn( fn ) ) return () => {};
	if ( ! listeners.has( event ) ) listeners.set( event, new Set() );
	listeners.get( event ).add( fn );
	return () => listeners.get( event )?.delete( fn );
}

export function emit( event, ...args ) {
	listeners.get( event )?.forEach( ( fn ) => {
		try {
			fn( ...args );
		} catch ( error ) {
			// eslint-disable-next-line no-console
			console.error( `Weeline: a panel "${ event }" listener failed`, error );
		}
	} );
}

/**
 * The panel, once built: { open( at, effect ), close(), refresh(), go( view ), touch(),
 * rebuild() }. `touch` re-reads what the panel shows; `rebuild` makes its
 * markup again.
 */
export function attach( panel ) {
	host = panel;
}

/** The public object: window.weeline.panel. */
export function api( ui ) {
	return {
		registerEffectKind,
		addEntry,
		registerConflict,
		registerPreset,
		registerField,
		registerRoute,
		registerEase,
		registerView,
		registerSection,
		registerIcon,
		sharedRows,
		hideRow,
		on,
		open: ( at, effect ) => host?.open( at, effect ),
		go: ( id ) => host?.go?.( id ),
		close: () => host?.close(),
		refresh: () => host?.refresh(),
		ui,
	};
}
