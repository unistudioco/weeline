/**
 * The Motion panel: floating (or docked) in the Elementor editor, opened
 * with ⌥M, from the right-click menu or from the summary in the Weeline
 * section.
 *
 * Alpine owns its state, mounted on the panel alone; the shell (shell.js)
 * owns where it sits. Every value it shows is read from the element's own
 * settings and every change goes through Elementor's settings command
 * (elementor.js), so the panel and the Weeline tabs are two views of one
 * set of settings.
 *
 * Views: the effects list, Add, Motion presets, an effect's editor (one for
 * every kind), a popover's controls (Stagger, a Scroll Effects row) and the
 * easing view — plus any view, section, row type or effect kind registered
 * with registry.js (Weeline Pro's).
 * Light or dark follows Elementor.
 *
 * Ported from ns-framework assets/src/js/motion-editor/index.js
 * (@62ac893), free views only: the Keyframes, Tracks and Clips views, the
 * Customize popovers, the curve editor and the device, media and icon rows
 * are Weeline Pro's, registered by it through the same registry.
 */
import Alpine from 'alpinejs';
import { __, sprintf } from '../lib/i18n.js';
import { icon } from './icons.js';
import { createShell } from './shell.js';
import { watchEditorTheme } from './theme.js';
import { controlsOf, dock, get, hasMotion, nameOf, replay, reveal, selected, selectedAll, timelineOf, together, write } from './elementor.js';
import { add, blockedBy, canAdd, effectsOf, elsewhere, hasMotionSet, remove, supports, toggle } from './effects.js';
import { groups, numberValue, rows } from './fields.js';
import { GAP_ROW, addToAll, addToRest, addToRestLabel, countLabel, effectsOfMany, gapRow, having, mergeRows, removeFromAll, replayAll, setGap, sharedTimeline, skippedLabel, targetsNow } from './many.js';
import { setFolded } from './summary.js';
import { clipboardApi } from './copy-paste.js';
import { notesFor } from './conflicts.js';
import { elementId } from '../lib/element.js';
import { openLibrary } from './library-open.js';
import { teasers, proUrl } from './pro-teasers.js';
import { LISTBOX, listboxMixin } from './listbox.js';
import { PICKER, colorMixin } from './color.js';
import { TIP, tipMixin, watchTips } from './tooltip.js';
import { EASE_VIEW, easeMixin } from './views/ease.js';
import { allViews, addList, attach, emit, kindOf, presetList, routeFor, sectionsAt, sharedRows, viewOf } from './registry.js';
import { PRO_MARK, ROWS, SOON_MARK, btn, ghost, q, t } from './ui.js';

/**
 * The Alpine already in the editor's window, if another script brought one
 * (it then picks the panel up as it is added), else ours, started for it.
 */
const borrowed = !! window.Alpine;
const A = borrowed ? window.Alpine : Alpine;
if ( ! borrowed ) window.Alpine = A;

let shell = null;
let root = null;

/**
 * The elements the panel edits, in page order: the selected one, or all of
 * them when several are selected (many.js). Kept out of Alpine's state, which
 * would wrap Elementor's containers in proxies.
 */
let targets = [];

/** The first of them: the one a view for a single element shows. */
const lead = () => targets[ 0 ] || selected();

/** Where the elements' settings change: re-read, once per frame at most. */
let watched = [];
let watchedOff = null;

/** How many of the open editor's rows are left out because they are for one element at a time. */
let oneByOne = 0;

/** How long Elementor takes to draw an element again after a change, before an editor's notes read it. */
const REDRAW_MS = 450;

/** Text Effects show their pieces one after another: a 0.15s stagger, unless one is set. */
const splitStagger = ( c ) => ( 'yes' === get( c, 'weeline_stagger' ) ? {} : { weeline_stagger: 'yes', weeline_stagger_duration: 0.15 } );

/** Of `values`, the ones the element has a control for. */
const onlyIts = ( c, values ) => {
	const has = controlsOf( c );
	return Object.fromEntries( Object.entries( values ).filter( ( [ name ] ) => has[ name ] ) );
};

const env = {
	root: () => root,
	nextTick: ( fn ) => A.nextTick( fn ),
	// The easing view's element: the first one that has the effect it eases.
	selected: () => data()?.subject() || lead(),
};

// ── Templates ──────────────────────────────────────────────────────────────

const sections = ( where ) => sectionsAt( where ).map( ( s ) => s.template || '' ).join( '' );

function template() {
	const back = ( to, label ) => btn( 'back', label, `@click="${ to }"` );
	const close = btn( 'x', t( __( 'Close', 'weeline' ) ), '@click="close()"' );
	const float = q( __( 'Float', 'weeline' ) );
	const dockTo = q( __( 'Dock to the right', 'weeline' ) );
	const add = t( __( 'Add effect', 'weeline' ) );
	const presets = t( __( 'Motion presets', 'weeline' ) );
	const backEffects = t( __( 'Back to the effects', 'weeline' ) );

	return `
	<template x-if="view === 'list'"><div class="weeline-panel__view">
		<div class="weeline-panel__head">
			<span class="weeline-panel__title"><b x-text="element || ${ q( __( 'Nothing selected', 'weeline' ) ) }"></b></span>
			<template x-if="! many"><div class="weeline-panel__head-tools">
				${ sections( 'head' ) }
				${ btn( 'library', t( __( 'Library', 'weeline' ) ), '@click="openLibrary()"' ) }
			</div></template>
			${ btn( 'panel', '', `:class="{ 'is-on': docked }" @click="toggleDock()" :aria-label="docked ? ${ float } : ${ dockTo }" :title="docked ? ${ float } : ${ dockTo }"` ) }
			${ close }
		</div>
		<div class="weeline-panel__body">
			<template x-if="! ready"><div class="weeline-panel__section"><div class="weeline-panel__empty" x-text="element ? ${ q( __( 'This element has no motion settings', 'weeline' ) ) } : ${ q( __( 'Select an element on the canvas', 'weeline' ) ) }"></div></div></template>
			<template x-if="ready"><section class="weeline-panel__section">
				<div class="weeline-panel__section-head">
					<span class="weeline-panel__section-title">${ t( __( 'Effects', 'weeline' ) ) }</span>
					${ btn( 'presets', presets, '@click="go( \'presets\' )"' ) }
					${ btn( 'add', add, '@click="go( \'add\' )"' ) }
				</div>
				<template x-if="! effects.length"><div class="weeline-panel__empty">
					<span>${ t( __( 'No effects yet', 'weeline' ) ) }</span>
					<button type="button" class="weeline-panel__primary" @click="go( 'add' )">${ icon( 'add', 14 ) }${ add }</button>
				</div></template>
				<template x-for="e in effects" :key="e.id">
					<div class="weeline-panel__effect" :class="{ 'is-off': e.off }">
						<button type="button" class="weeline-panel__item" @click="edit( e.id )" :title="e.name">
							<span class="weeline-panel__item-icon" x-html="ico( e.icon )"></span><span class="weeline-panel__item-name" x-text="e.name"></span><template x-if="e.count < e.total"><span class="weeline-panel__item-meta" x-text="shareOf( e )"></span></template>
						</button>
						<button type="button" class="weeline-panel__btn weeline-panel__eye" :aria-pressed="! e.off" :aria-label="( e.off ? ${ q( __( 'Show', 'weeline' ) + ' ' ) } : ${ q( __( 'Hide', 'weeline' ) + ' ' ) } ) + e.name" :title="( e.off ? ${ q( __( 'Show', 'weeline' ) + ' ' ) } : ${ q( __( 'Hide', 'weeline' ) + ' ' ) } ) + e.name" @click="toggleEffect( e.id )" x-html="ico( e.off ? 'hide' : 'visible' )"></button>
						<button type="button" class="weeline-panel__btn weeline-panel__remove" :aria-label="${ q( __( 'Remove', 'weeline' ) + ' ' ) } + e.name" :title="${ q( __( 'Remove', 'weeline' ) + ' ' ) } + e.name" @click="removeEffect( e.id )">${ icon( 'minus' ) }</button>
						<template x-if="e.missing > 0"><button type="button" class="weeline-panel__rest" :aria-label="restLabel( e ) + ': ' + e.name" @click="addRest( e.id )">${ icon( 'add', 12 ) }<span x-text="restLabel( e )"></span></button></template>
					</div>
				</template>
				<template x-if="skipped"><div class="weeline-panel__note weeline-panel__note--info" role="status" x-text="skipped"></div></template>
			</section></template>
			<template x-if="ready && ! many">${ '<div class="weeline-panel__slot">' + sections( 'list' ) + '</div>' }</template>
			<template x-if="ready && sequence && ! many"><section class="weeline-panel__section">
				<div class="weeline-panel__section-head">
					<span class="weeline-panel__section-title">${ t( __( 'Sequence', 'weeline' ) ) }</span>
					<template x-if="hasDock">${ btn( 'clips', t( __( 'Open in the Timeline', 'weeline' ) ), '@click="openTimeline()"' ) }</template>
				</div>
				<template x-if="! sequenceItems.length"><div class="weeline-panel__note weeline-panel__note--info">${ t( __( 'Give the elements inside it an Appear effect: they play here in order.', 'weeline' ) ) }</div></template>
				<template x-for="it in sequenceItems" :key="it.id">
					<button type="button" class="weeline-panel__item weeline-panel__seq" @click="selectElement( it.id )" :title="it.name">
						<span class="weeline-panel__seq-dot"></span><span class="weeline-panel__item-name" x-text="it.name"></span><span class="weeline-panel__item-meta" x-text="it.span"></span>
					</button>
				</template>
			</section></template>
			<template x-if="ready"><section class="weeline-panel__section weeline-panel__section--tight weeline-panel__shared">${ ROWS( 'sharedRows' ) }</section></template>
		</div>
		<template x-if="ready"><div class="weeline-panel__foot">
			${ ghost( 'play', t( __( 'Preview', 'weeline' ) ), '@click="preview()"' ) }
			<template x-if="hasDock">${ ghost( 'clips', t( __( 'Timeline', 'weeline' ) ), ':disabled="! inTimeline" @click="openTimeline()"' ) }</template>
			<span class="weeline-panel__grow"></span>
			${ btn( 'copy', t( __( 'Copy effects', 'weeline' ) ), ':disabled="! canCopy" @click="copy()"', 'weeline-panel__copy' ) }
			${ btn( 'paste', t( __( 'Paste effects', 'weeline' ) ), ':disabled="! canPaste" @click="paste()"', 'weeline-panel__paste' ) }
		</div></template>
	</div></template>

	<template x-if="view === 'add' || view === 'presets'"><div class="weeline-panel__view">
		<div class="weeline-panel__head weeline-panel__head--sub">
			${ back( 'go( \'list\' )', backEffects ) }
			<span class="weeline-panel__title weeline-panel__title--center" x-text="view === 'add' ? ${ q( __( 'Add effect', 'weeline' ) ) } : ${ q( __( 'Motion presets', 'weeline' ) ) }"></span>
			${ close }
		</div>
		<label class="weeline-panel__search">${ icon( 'presets', 14 ) }<input type="search" x-model="query" placeholder="${ t( __( 'Search', 'weeline' ) ) }" aria-label="${ t( __( 'Search', 'weeline' ) ) }" @keydown.escape.stop="query ? query = '' : go( 'list' )"></label>
		<div class="weeline-panel__body">
			<template x-for="g in ( view === 'add' ? addGroups : presetGroups )" :key="g.id">
				<div class="weeline-panel__group">
					<template x-if="g.head"><div class="weeline-panel__group-head" x-text="g.head"></div></template>
					<template x-for="it in g.items" :key="it.key">
						<div class="weeline-panel__entry" :class="{ 'weeline-panel__teaser': it.pro, 'is-open': it.pro && teaser === it.id }">
							<template x-if="! it.pro">
								<button type="button" class="weeline-panel__pick" :disabled="it.disabled" :title="it.disabled ? it.why : it.label" @click="pick( it )">
									<span class="weeline-panel__item-icon" x-html="ico( it.icon )"></span><span class="weeline-panel__item-name" x-text="it.label"></span>
								</button>
							</template>
							<template x-if="it.pro">
								<button type="button" class="weeline-panel__pick weeline-panel__pick--pro" aria-disabled="true" :aria-expanded="teaser === it.id" @click="teaser = teaser === it.id ? '' : it.id">
									<span class="weeline-panel__item-icon" x-html="ico( it.icon )"></span><span class="weeline-panel__item-name" x-text="it.label"></span>
									<template x-if="! it.soon">${ PRO_MARK() }</template><template x-if="it.soon">${ SOON_MARK() }</template>
								</button>
							</template>
							<template x-if="it.pro && teaser === it.id"><div class="weeline-panel__teaser-body">
								<p x-text="it.summary"></p>
								<a class="weeline-panel__teaser-link" :href="proUrl" target="_blank" rel="noopener noreferrer">${ t( __( 'Get Pro', 'weeline' ) ) }</a>
							</div></template>
						</div>
					</template>
				</div>
			</template>
			<template x-if="! ( view === 'add' ? addGroups : presetGroups ).length"><div class="weeline-panel__section"><div class="weeline-panel__empty">${ t( __( 'Nothing matches', 'weeline' ) ) }</div></div></template>
		</div>
	</div></template>

	<template x-if="view === 'edit'"><div class="weeline-panel__view">
		<div class="weeline-panel__head weeline-panel__head--sub">
			${ back( 'go( \'list\' )', backEffects ) }
			<span class="weeline-panel__title weeline-panel__title--center"><span x-text="editName"></span><template x-if="many"><small class="weeline-panel__title-count" x-text="editCount"></small></template></span>
			<template x-if="editPlayable">${ btn( 'play', t( __( 'Play this effect', 'weeline' ) ), '@click="preview()"' ) }</template>
			${ close }
		</div>
		<div class="weeline-panel__body">
			<template x-for="( g, i ) in editGroups" :key="g.head">
				<section class="weeline-panel__group weeline-panel__group--fields">
					<template x-if="g.head"><div class="weeline-panel__group-head" x-text="g.head"></div></template>
					${ ROWS( 'g.rows' ) }
					<template x-for="n in ( i === editGroups.length - 1 ? editNotes : [] )" :key="n"><div class="weeline-panel__note weeline-panel__note--info" role="status" x-text="n"></div></template>
				</section>
			</template>
		</div>
	</div></template>

	<template x-if="view === 'pop'"><div class="weeline-panel__view">
		<div class="weeline-panel__head weeline-panel__head--sub">
			${ back( 'go( \'edit\' )', t( __( 'Back', 'weeline' ) ) ) }
			<span class="weeline-panel__title weeline-panel__title--center" x-text="popLabel"></span>
			${ close }
		</div>
		<div class="weeline-panel__body"><section class="weeline-panel__group weeline-panel__group--fields">${ ROWS( 'popRows' ) }</section></div>
		<div class="weeline-panel__foot">
			<button type="button" class="weeline-panel__ghost" @click="resetPop( { name: pop } ); go( 'edit' )">${ t( __( 'Reset', 'weeline' ) ) }</button>
			<span class="weeline-panel__grow"></span>
			<template x-if="editPlayable">${ ghost( 'play', t( __( 'Preview', 'weeline' ) ), '@click="preview()"' ) }</template>
		</div>
	</div></template>

	${ EASE_VIEW( { back, close } ) }

	${ allViews().map( ( [ id, def ] ) => `<template x-if="view === ${ q( id ) }"><div class="weeline-panel__view" data-weeline-view="${ t( id ) }">${ def.template || '' }</div></template>` ).join( '\n' ) }

	${ TIP }
	${ LISTBOX() }
	${ PICKER() }
	${ sections( 'drawer' ) }`;
}

// ── The component ─────────────────────────────────────────────────────────

function component() {
	return {
		view: 'list',
		element: '',
		elementId: '',
		picked: '', // Every element the panel edits, as one key: what changes when the selection does.
		many: false,
		skipped: '',
		ready: false,
		docked: false,
		rev: 0,
		query: '',
		editing: null,
		pop: null,
		showTimer: 0,
		notesTimer: 0,
		teaser: '',

		init() {
			this.docked = shell.docked;
			this.refresh();
		},

		// The element and when it changes.
		refresh() {
			targets = targetsNow();
			const all = selectedAll().length;
			const c = lead();
			const key = targets.map( ( x ) => x.id ).join();
			const changed = ( c ? c.id : '' ) !== this.elementId || key !== this.picked;
			this.elementId = c ? c.id : '';
			this.picked = key;
			this.many = targets.length > 1;
			this.skipped = all > 1 && targets.length ? skippedLabel( all - targets.length ) : '';
			this.element = this.title();
			this.ready = !! c && hasMotion( c );
			this.watch( targets );
			// Another element: a sub-view (Stagger, Easing) was the last one's;
			// go back to the same effect's editor, or to the list when this
			// element does not have it. A registered view decides for itself.
			const has = this.editing && having( targets, this.editing ).length > 0;
			const own = viewOf( this.view );
			// A registered view edits one element: with several, the list (its data are one element's).
			if ( own && this.many ) {
				this.view = 'list';
			} else if ( own ) {
				const next = own.onSelect ? own.onSelect.call( this, c, changed, this.view ) : ( changed ? '' : this.view );
				this.view = next || ( has ? 'edit' : 'list' );
			} else if ( 'ease' === this.view && this.easeOwner ) {
				if ( changed ) this.view = 'list';
			} else {
				if ( changed && [ 'pop', 'ease' ].includes( this.view ) ) this.view = has ? 'edit' : 'list';
				if ( [ 'edit', 'pop', 'ease' ].includes( this.view ) && ! has ) this.view = 'list';
			}
			if ( ! this.ready && 'list' !== this.view ) this.view = 'list';
			this.rev++;
			emit( 'select', c, changed );
		},
		title() {
			return this.many ? countLabel( targets.length ) : nameOf( lead() );
		},
		watch( list ) {
			const models = list.map( ( c ) => c.settings ).filter( ( m ) => m?.on );
			if ( models.length === watched.length && models.every( ( m, i ) => m === watched[ i ] ) ) return;
			watched.forEach( ( m ) => m.off( 'change', watchedOff ) );
			watched = models;
			let queued = false;
			watchedOff = () => {
				if ( queued ) return;
				queued = true;
				window.requestAnimationFrame( () => {
					queued = false;
					this.rev++;
					const now = lead();
					this.element = this.title();
					// The edited effect went away from outside the list (undo, Elementor's
					// panel, a paste): its editor would show only the rows with no condition.
					// Back to the list, as refresh() does on another element.
					const editingGone = this.editing && ! having( targets, this.editing ).length;
					if ( editingGone && ( [ 'edit', 'pop' ].includes( this.view ) || ( 'ease' === this.view && ! this.easeOwner ) ) ) this.view = 'list';
					allViews().forEach( ( [ , def ] ) => def.onChange?.call( this, now ) );
					// An editor's notes read the canvas, which Elementor draws again a moment later.
					if ( 'edit' === this.view && kindOf( this.editing )?.notes ) {
						clearTimeout( this.notesTimer );
						this.notesTimer = window.setTimeout( () => this.rev++, REDRAW_MS );
					}
					emit( 'change', now );
				} );
			};
			models.forEach( ( m ) => m.on( 'change', watchedOff ) );
		},
		/** The elements the open editor changes: of several, those with the effect. */
		group() {
			if ( ! this.many ) return lead() ? [ lead() ] : [];
			const own = this.editing && [ 'edit', 'pop', 'ease' ].includes( this.view ) ? having( targets, this.editing ) : [];
			return own.length ? own : targets;
		},
		subject() {
			return this.group()[ 0 ] || null;
		},
		/** Run an edit of the element shown for every element it stands for, as one undo step. */
		forAll( fn ) {
			const list = this.group();
			return list.length > 1 ? together( fn, list[ 0 ], list ) : fn();
		},
		/**
		 * The rows of what the panel edits: one element's, or several as one
		 * list (many.js). `count` hears how many are for one element at a time.
		 */
		merged( rowsOf, count ) {
			const list = this.group();
			if ( ! list.length ) return [];
			const { rows: out, left } = mergeRows( list, rowsOf );
			count?.( left );
			// A registered row writes by itself (`toggle`…): for all of them too.
			if ( list.length > 1 ) {
				out.forEach( ( r ) => Object.keys( r ).forEach( ( k ) => {
					const own = r[ k ];
					if ( 'function' === typeof own ) r[ k ] = ( ...args ) => this.forAll( () => own.apply( r, args ) );
				} ) );
			}
			return out;
		},

		// Views.
		go( view ) {
			this.view = view;
			this.query = '';
			this.teaser = '';
			// Not $nextTick / $root: open() calls this from outside Alpine.
			// A focus the panel moves itself shows no tip (tooltip.js): the
			// first tile's name popped up each time a view opened.
			A.nextTick( () => {
				const first = root?.querySelector( '.weeline-panel__search input, .weeline-panel__body button, .weeline-panel__body select' );
				if ( ! first?.focus ) return;
				root.dataset.weelineQuietFocus = '1';
				first.focus();
				delete root.dataset.weelineQuietFocus;
			} );
		},
		close() {
			shell.close();
		},
		ico( name ) {
			return icon( name );
		},
		txt( text ) {
			return t( text );
		},

		// The list.
		get effects() {
			this.rev; // eslint-disable-line no-unused-expressions
			if ( ! this.ready ) return [];
			return this.many ? effectsOfMany( targets ) : effectsOf( lead() );
		},
		get sequence() {
			this.rev; // eslint-disable-line no-unused-expressions
			return this.ready && 'timeline' === get( lead(), 'weeline_type' );
		},
		get inTimeline() {
			this.rev; // eslint-disable-line no-unused-expressions
			return this.ready && !! ( this.many ? sharedTimeline( targets ) : timelineOf( lead() ) );
		},
		/** Whether the Timeline dock is there to open (Q-021). */
		get hasDock() {
			this.rev; // eslint-disable-line no-unused-expressions
			return !! dock()?.open;
		},
		/**
		 * What the Timeline plays, in order: the engine's own map of it (the
		 * one the dock draws), each element with when it plays.
		 */
		get sequenceItems() {
			this.rev; // eslint-disable-line no-unused-expressions
			const c = lead();
			if ( ! this.sequence || ! c || this.many ) return [];
			const doc = document.getElementById( 'elementor-preview-iframe' )?.contentDocument;
			const map = doc?.querySelector( '.elementor-element-' + c.id )?._weelineTimelineMap;
			if ( ! map || ! Array.isArray( map.rows ) ) return [];
			const fmt = ( n ) => String( Math.round( n * 100 ) / 100 );
			// A child with only an SVG Draw has no In: its Draw is its span.
			return map.rows.filter( ( r ) => elementId( r.el ) && ( Array.isArray( r.in ) || Array.isArray( r.draw ) ) ).map( ( r ) => {
				const spans = [ r.in, r.draw, r.out ].filter( Array.isArray );
				const start = Math.min( ...spans.map( ( x ) => x[ 0 ] ) );
				const end = Math.max( ...spans.map( ( x ) => x[ 1 ] ) );
				const id = elementId( r.el );
				const child = window.elementor?.getContainer?.( id );
				return { id, name: nameOf( child ) || id, span: fmt( start ) + '–' + fmt( end ) + 's' };
			} );
		},
		selectElement( id ) {
			const container = window.elementor?.getContainer?.( id );
			if ( container ) window.$e.run( 'document/elements/select', { container } );
		},
		get repeatMode() {
			this.rev; // eslint-disable-line no-unused-expressions
			const modeOf = ( c ) => {
				if ( ! Number( get( c, 'weeline_timeline_repeat' ) || 0 ) ) return 'off';
				return 'yes' === get( c, 'weeline_timeline_yoyo' ) ? 'alternate' : 'loop';
			};
			const modes = new Set( this.group().map( modeOf ) );
			return 1 === modes.size ? [ ...modes ][ 0 ] : '';
		},
		setRepeat( mode ) {
			this.forAll( () => write( this.subject(), {
				weeline_timeline_repeat: 'off' === mode ? 0 : -1,
				weeline_timeline_yoyo: 'alternate' === mode ? 'yes' : '',
			} ) );
		},
		/** Under the effects: Turn off on mobile, Live Preview, and what extensions add. */
		get sharedRows() {
			this.rev; // eslint-disable-line no-unused-expressions
			return this.merged( ( c ) => rows( c, sharedRows() ) );
		},
		edit( id ) {
			this.editing = id;
			this.go( 'edit' );
		},
		toggleEffect( id ) {
			if ( ! this.many ) {
				toggle( lead(), id );
				return;
			}
			// All the same way: with one still showing, the eye hides them all.
			const list = having( targets, id );
			const hide = list.some( ( c ) => effectsOf( c ).some( ( e ) => e.id === id && ! e.off ) );
			together( () => list.filter( ( c ) => effectsOf( c ).some( ( e ) => e.id === id && e.off !== hide ) ).forEach( ( c ) => toggle( c, id ) ) );
		},
		/** "2 of 3": how many of the selected elements have the effect. */
		shareOf( e ) {
			/* translators: 1: how many of the selected elements have the effect, 2: how many are selected. */
			return sprintf( __( '%1$d of %2$d', 'weeline' ), e.count, e.total );
		},
		restLabel( e ) {
			return addToRestLabel( e.missing );
		},
		addRest( id ) {
			addToRest( targets, id );
		},
		removeEffect( id ) {
			if ( this.many ) removeFromAll( targets, id );
			else remove( lead(), id );
			if ( this.editing === id ) this.view = 'list';
		},

		// Add and presets.
		get addGroups() {
			this.rev; // eslint-disable-line no-unused-expressions
			const list = this.many ? targets : [ lead() ];
			const query = this.query.trim().toLowerCase();
			const groups = addList().map( ( g ) => ( {
				id: g.id,
				head: g.head,
				items: g.items.filter( ( e ) => list.some( ( x ) => supports( x, e.kind ) || elsewhere( x, e.kind ) ) ).map( ( e, i ) => {
					const kind = kindOf( e.kind );
					// Of several elements, one that can take it answers for them all.
					const c = list.find( ( x ) => supports( x, e.kind ) && ! blockedBy( x, e.kind, e ) && ( canAdd( x, e.kind ) || 'appear' === e.kind ) ) || list.find( ( x ) => supports( x, e.kind ) ) || list[ 0 ];
					// For another kind of element (a Container's effect on a
					// widget): dimmed, with why.
					const away = elsewhere( c, e.kind );
					if ( away ) {
						return { key: g.id + i, entry: e, label: e.label || kind.label, icon: e.icon || kind.icon( c ), disabled: true, why: away };
					}
					const has = effectsOf( c ).some( ( x ) => x.id === e.kind && ! x.off );
					const clash = blockedBy( c, e.kind, e );
					// An Appear can be swapped for another while one is on.
					const allowed = ! clash && ( canAdd( c, e.kind ) || ( has && 'appear' === e.kind ) );
					return {
						key: g.id + i,
						entry: e,
						label: e.label || kind.label,
						icon: e.icon || kind.icon( c ),
						disabled: ! allowed,
						why: clash || ( has ? __( 'Already added', 'weeline' ) : ( kind.needsText || '' ) ),
					};
				} ).filter( ( it ) => ! query || it.label.toLowerCase().includes( query ) ),
			} ) );
			// Weeline Pro's features, dimmed, in their own category (the end of it);
			// the ones with no category of their own are at the top.
			const known = groups.map( ( g ) => g.id );
			const top = { id: '_top', head: '', items: [] };
			teasers( this.query ).forEach( ( p ) => {
				const into = known.includes( p.group ) ? groups[ known.indexOf( p.group ) ] : top;
				into.items.push( Object.assign( { key: 'pro:' + p.id, pro: true, disabled: false }, p ) );
			} );
			return [ top ].concat( groups ).filter( ( g ) => g.items.length );
		},
		get presetGroups() {
			const query = this.query.trim().toLowerCase();
			return presetList().map( ( g ) => ( {
				id: g.id,
				head: g.head,
				items: g.items.filter( ( p ) => ! query || p.label.toLowerCase().includes( query ) ).map( ( p, i ) => Object.assign( { key: g.id + i, disabled: false }, p ) ),
			} ) ).filter( ( g ) => g.items.length );
		},
		get proUrl() {
			return proUrl();
		},
		pick( it ) {
			const c = lead();
			if ( it.entry ) {
				const valuesFor = ( x ) => {
					const values = 'function' === typeof it.entry.values ? it.entry.values( x ) : ( it.entry.values || {} );
					return Object.assign( {}, values, 'split' === values.weeline_type ? splitStagger( x ) : {} );
				};
				if ( this.many ) addToAll( targets, it.entry, valuesFor );
				else add( c, Object.assign( {}, it.entry, { values: valuesFor( c ) } ) );
				this.edit( it.entry.kind );
			} else if ( it.values ) {
				const valuesOf = ( x ) => ( 'function' === typeof it.values ? it.values( x ) : it.values );
				if ( this.many ) together( () => targets.forEach( ( x ) => write( x, onlyIts( x, valuesOf( x ) ) ) ) );
				else write( c, valuesOf( c ) );
				this.go( 'list' );
			}
		},

		// An effect's editor.
		get editName() {
			this.rev; // eslint-disable-line no-unused-expressions
			const e = ( this.many ? effectsOfMany( targets ) : effectsOf( lead() ) ).find( ( x ) => x.id === this.editing );
			return e ? e.name : '';
		},
		/** Under the effect's name: how many elements its editor changes. */
		get editCount() {
			this.rev; // eslint-disable-line no-unused-expressions
			return this.many ? countLabel( this.group().length ) : '';
		},
		get editPlayable() {
			return !! ( this.editing && kindOf( this.editing )?.playable );
		},
		get editGroups() {
			this.rev; // eslint-disable-line no-unused-expressions
			const kind = kindOf( this.editing );
			if ( ! kind ) return [];
			if ( ! this.many ) return groups( lead(), kind.groups );
			const list = this.group();
			let left = 0;
			const out = kind.groups.map( ( [ head, names ] ) => {
				const own = this.merged( ( c ) => rows( c, names ), ( n ) => {
					left += n;
				} );
				// When each one starts, beside when they all do.
				if ( 'appear' === this.editing && list.length > 1 && names.includes( 'weeline_delay' ) ) {
					const at = own.findIndex( ( r ) => 'weeline_delay' === r.name );
					own.splice( at > -1 ? at + 1 : own.length, 0, gapRow( list ) );
				}
				return { head, rows: own };
			} ).filter( ( g ) => g.rows.length );
			oneByOne = left;
			return out;
		},
		/** What the effect says under its last group (registry.js `notes`). */
		get editNotes() {
			this.rev; // eslint-disable-line no-unused-expressions
			const kind = kindOf( this.editing );
			if ( ! kind ) return [];
			// A V4 element has no Weeline section in Elementor's panel: its tab's conflict lines show here.
			const tab = { interaction: 'interaction', scroll: 'scroll' }[ kind.group ] || 'entrance';
			const said = this.group().flatMap( ( c ) => ( kind.notes ? ( kind.notes( c ) || [] ).map( String ) : [] ).concat( notesFor( c, tab ) ) );
			if ( this.many && oneByOne ) said.push( __( 'Some settings of this effect show when one element is selected.', 'weeline' ) );
			return [ ...new Set( said ) ];
		},
		set( r, value ) {
			const c = this.subject();
			const route = routeFor( r.name );
			if ( route ) {
				this.forAll( () => route.def.set?.( c, r.name, value ) );
				return;
			}
			if ( '@textfx' === r.name ) {
				together( () => this.group().filter( ( x ) => controlsOf( x ).weeline_split_by ).forEach( ( x ) => {
					write( x, '' === value ? { weeline_type: 'reveal' } : Object.assign( { weeline_type: 'split', weeline_split_by: value }, splitStagger( x ) ) );
				} ) );
				return;
			}
			this.forAll( () => write( c, { [ r.name ]: value } ) );
			this.showEdit();
		},
		setNumber( r, text ) {
			// A Mixed field left empty: nothing was chosen.
			if ( r.mixed && '' === String( text ).trim() ) return;
			if ( GAP_ROW === r.name ) {
				const gap = numberValue( r, text );
				if ( undefined !== gap && '' !== gap ) setGap( this.group(), gap );
				this.rev++;
				this.showEdit();
				return;
			}
			const v = numberValue( r, text );
			if ( undefined === v ) {
				this.rev++;
				return;
			}
			const route = routeFor( r.name );
			if ( route ) {
				this.forAll( () => ( route.def.setNumber || route.def.set )?.( this.subject(), r.name, v ) );
				return;
			}
			this.forAll( () => write( this.subject(), { [ r.name ]: v } ) );
			this.showEdit();
		},
		nudge( r, dir, event ) {
			// Mixed: there is no number to go up from, and typing one says which.
			if ( r.mixed ) return;
			const step = 'any' === r.step || ! r.step ? ( Math.abs( Number( r.number ) || 0 ) < 2 ? 0.1 : 1 ) : Number( r.step );
			const next = Math.round( ( ( Number( r.number ) || 0 ) + dir * step * ( event.shiftKey ? 10 : 1 ) ) * 1000 ) / 1000;
			this.setNumber( r, String( next ) );
		},
		/** While a track is dragged its number follows; the setting is written on release. */
		follow( range ) {
			const input = range.closest( '.weeline-panel__ctl' )?.querySelector( 'input[type="text"]' );
			if ( input ) input.value = range.value;
		},
		// The other way: a typed number moves the track's knob. A row whose value
		// is no setting (Pro's "Preview at") is not drawn again to move it.
		followText( input ) {
			const range = input.closest( '.weeline-panel__ctl' )?.querySelector( '.weeline-panel__range' );
			if ( range && '' !== input.value.trim() && isFinite( input.value ) ) range.value = input.value;
		},
		// Media: WordPress's Media Library, the same one Elementor's panel opens.
		pickMedia( r ) {
			const media = window.wp?.media;
			if ( 'function' !== typeof media ) return;
			const types = r.kinds.map( ( k ) => ( 'svg' === k ? 'image/svg+xml' : k ) );
			const frame = media( { title: r.label, multiple: false, library: { type: types }, button: { text: __( 'Use this file', 'weeline' ) } } );
			// The elements it was opened for, whatever is selected by the time one is picked.
			const list = this.group();
			const forThese = ( fn ) => ( list.length > 1 ? together( fn, list[ 0 ], list ) : fn() );
			frame.on( 'select', () => {
				const file = frame.state().get( 'selection' ).first()?.toJSON();
				if ( file?.url ) forThese( () => write( list[ 0 ], { [ r.name ]: { id: Number( file.id ) || '', url: String( file.url ) } } ) );
			} );
			frame.open();
		},
		clearMedia( r ) {
			this.forAll( () => write( this.subject(), { [ r.name ]: { id: '', url: '' } } ) );
		},
		inPanel( name ) {
			reveal( lead(), name, () => setFolded( false ) );
		},

		// A popover's controls (Stagger).
		openPop( r ) {
			if ( ! r.on || r.mixed ) this.forAll( () => write( this.subject(), { [ r.name ]: 'yes' } ) );
			this.pop = r.name;
			this.go( 'pop' );
		},
		resetPop( r ) {
			const c = this.subject();
			const controls = controlsOf( c );
			const row = rows( c, [ r.name ] )[ 0 ];
			const names = row && row.children ? row.children : [];
			const values = { [ r.name ]: '' };
			names.forEach( ( n ) => {
				if ( controls[ n ] && undefined !== controls[ n ].default ) values[ n ] = JSON.parse( JSON.stringify( controls[ n ].default ) );
			} );
			this.forAll( () => write( c, values ) );
		},
		get popLabel() {
			this.rev; // eslint-disable-line no-unused-expressions
			return rows( this.subject(), [ this.pop ] )[ 0 ]?.label || '';
		},
		get popRows() {
			this.rev; // eslint-disable-line no-unused-expressions
			const row = rows( this.subject(), [ this.pop ] )[ 0 ];
			return row && row.children ? this.merged( ( c ) => rows( c, row.children ) ) : [];
		},

		// Footer.
		preview() {
			if ( this.many ) replayAll( this.group() );
			else replay( lead() );
		},
		/**
		 * After an edit, show it: a Timeline's child plays from its start (the
		 * dock holds the Timeline still, so a re-render alone shows nothing);
		 * anything else replays as Elementor re-renders it anyway.
		 */
		showEdit() {
			if ( ! this.editPlayable ) return;
			if ( this.many ) {
				// Each is drawn again after its own change: then play them as they will on the page.
				clearTimeout( this.showTimer );
				this.showTimer = window.setTimeout( () => replayAll( this.group() ), REDRAW_MS );
				return;
			}
			const c = lead();
			if ( ! c || ! timelineOf( c ) ) return;
			// Cue first: the canvas rebuilds the Timeline at the dock's
			// playhead, so with the playhead already at this element's start
			// the rebuild shows its first pose, not its last (no flash of the
			// end before it plays).
			const d = dock();
			if ( ! d?.cueRow?.( c.id ) ) {
				clearTimeout( this.showTimer );
				this.showTimer = window.setTimeout( () => replay( c ), 450 );
				return;
			}
			// The canvas rebuilds the Timeline twice for one edit: at once,
			// then after Elementor re-renders the element (its view's
			// `render`). Play after that second one, so the preview never
			// jumps when a rebuild lands mid-play.
			const view = c.view;
			let armed = false;
			const arm = () => {
				if ( armed ) return;
				armed = true;
				view?.off?.( 'render', arm );
				d.cueRow( c.id, true );
			};
			view?.once?.( 'render', arm );
			clearTimeout( this.showTimer );
			this.showTimer = window.setTimeout( arm, 1200 );
		},
		openTimeline() {
			const host = this.many ? sharedTimeline( targets ) : timelineOf( lead() );
			if ( ! host ) return;
			if ( this.many || host !== selected() ) window.$e.run( 'document/elements/select', { container: host } );
			dock()?.open?.();
		},
		get canCopy() {
			this.rev; // eslint-disable-line no-unused-expressions
			return ! this.many && hasMotionSet( lead() );
		},
		get canPaste() {
			this.rev; // eslint-disable-line no-unused-expressions
			return clipboardApi.has();
		},
		copy() {
			clipboardApi.copy( lead() );
			this.rev++;
		},
		paste() {
			clipboardApi.paste( targets.length ? targets : [ lead() ] );
		},

		// Header.
		openLibrary,
		toggleDock() {
			shell.toggleDock();
			this.docked = shell.docked;
		},
	};
}

/**
 * The panel's component: its own state and methods, the listbox's, the
 * colour picker's, the tip's and the easing view's, then each registered
 * view's and section's `data()` (getters kept as getters).
 */
function panelData() {
	const data = component();
	const mixins = [ listboxMixin( env ), colorMixin( env ), tipMixin(), easeMixin( env ) ]
		.concat( allViews().map( ( [ , def ] ) => def.data?.() ) )
		.concat( [ 'head', 'list', 'ease', 'drawer' ].flatMap( ( w ) => sectionsAt( w ).map( ( s ) => s.data?.() ) ) );
	const inits = [ data.init ];
	mixins.filter( Boolean ).forEach( ( m ) => {
		const descriptors = Object.getOwnPropertyDescriptors( m );
		// An extension's own init() runs after the panel's, never instead of it.
		if ( 'function' === typeof descriptors.init?.value ) inits.push( descriptors.init.value );
		delete descriptors.init;
		Object.defineProperties( data, descriptors );
	} );
	data.init = function () {
		inits.forEach( ( fn ) => fn.call( this ) );
	};
	return data;
}

/** The panel's component, from outside Alpine. */
export const data = () => ( root && root._x_dataStack ? A.$data( root ) : null );

function markup() {
	root.innerHTML = template();
	// Floating, the bottom edge resizes: the grip says so.
	const grip = document.createElement( 'span' );
	grip.className = 'weeline-panel__grip';
	grip.setAttribute( 'aria-hidden', 'true' );
	grip.innerHTML = icon( 'three-dots' );
	root.appendChild( grip );
}

/**
 * Make the panel's markup again: a view, section or row type arrived after
 * it was built (registry.js). Its state starts over; the shell's resize
 * handles stay.
 */
function rebuild() {
	if ( ! root ) return;
	const keep = [ ...root.children ].filter( ( el ) => el.matches( '.weeline-panel__resize' ) );
	A.destroyTree( root );
	A.mutateDom( () => {
		markup();
		keep.forEach( ( el ) => root.appendChild( el ) );
	} );
	delete root._x_dataStack;
	A.initTree( root );
}

export function build() {
	A.data( 'weelinePanel', panelData );

	root = document.createElement( 'section' );
	root.className = 'weeline-panel';
	root.hidden = true;
	root.setAttribute( 'role', 'dialog' );
	root.setAttribute( 'aria-label', __( 'Weeline', 'weeline' ) );
	root.setAttribute( 'x-data', 'weelinePanel' );
	markup();
	document.body.appendChild( root );

	// The listbox and the picker close on a press outside them, on scroll,
	// resize, or a click into the canvas (the window loses focus to the iframe).
	const closeMenu = ( event ) => {
		const d = data();
		const target = event?.target?.closest ? event.target : null;
		if ( d?.picker?.open && ! target?.closest( '.weeline-panel__picker' ) && target?.closest( '.weeline-panel__swatch' ) !== d.picker.anchor ) d.closeColor( false );
		if ( ! d?.sel?.open ) return;
		if ( target && ( target.closest( '.weeline-panel__menu' ) || target.closest( '.weeline-panel__select' ) === d.sel.anchor ) ) return;
		d.closeSelect( false );
	};
	document.addEventListener( 'pointerdown', closeMenu, true );
	root.addEventListener( 'scroll', ( event ) => {
		if ( ! event.target.closest?.( '.weeline-panel__menu, .weeline-panel__picker' ) ) closeMenu();
	}, true );
	window.addEventListener( 'resize', () => closeMenu() );
	window.addEventListener( 'blur', () => closeMenu() );

	watchTips( root, data, env.nextTick );

	shell = createShell( root, {
		// The Motion panel is motion mode: the Timeline dock comes and goes with it.
		onOpen: ( on ) => {
			dock()?.motionMode?.( on );
			emit( on ? 'open' : 'close' );
		},
		onDock: ( docked ) => {
			const d = data();
			if ( d ) d.docked = docked;
		},
	} );
	watchEditorTheme( ( theme ) => root.setAttribute( 'data-theme', theme ) );

	if ( ! borrowed ) A.start();
	else if ( ! root._x_dataStack ) A.initTree( root );

	window.$e?.commands?.on?.( 'run:after', ( component, command ) => {
		if ( /^document\/elements\/(select|deselect|toggle-selection|empty-selection|delete)/.test( command ) ) data()?.refresh();
	} );

	attach( {
		open,
		close: () => shell.close(),
		refresh: () => data()?.refresh(),
		go: ( id ) => {
			const d = data();
			if ( d && ( 'list' === id || viewOf( id ) ) ) d.go( id );
		},
		touch: () => {
			const d = data();
			if ( d ) d.rev++;
		},
		rebuild,
	} );
}

/** Open the panel: next to the point given, else where it was; on an effect, when named. */
export function open( at, effect ) {
	if ( ! shell ) return;
	shell.open( at );
	const d = data();
	if ( ! d ) return;
	d.refresh();
	// From the right-click menu: the element's effects. From ⌥M: where it was.
	if ( effect ) d.edit( effect );
	else if ( at ) d.go( 'list' );
}

/** What menu.js needs of the panel. */
export const handle = {
	isOpen: () => !! shell?.isOpen,
	open,
	close: () => shell?.close(),
	data,
	root: () => root,
};
