/**
 * The motion library's window (Q-051): motions and sections someone browses,
 * previews and adds, over the Elementor editor.
 *
 * Loaded the first time it is opened (library-open.js), and nothing is asked
 * for before that. The catalogue and an item's file come from this site's own
 * REST routes (Rest\LibraryController), which ask the service. The posters,
 * previews and authors' pictures are the service's, loaded so that it is not
 * told which site asks: an <img> can leave the referrer out, a <video> cannot
 * (and fetch() would send an Origin), so a preview plays in a frame of its own
 * whose page has no referrer.
 *
 * A motion goes onto the selected element, a section after it (at the end of
 * the page, or where the window was opened from), both through a library file's import (library-file.js): one
 * undo step. A motion whose parts would not all find an element says so first.
 *
 * Pro items carry a lock, play their preview and lead to Weeline Pro's page.
 * They are left out where Weeline's Pro links are hidden (Admin\ProLink) and
 * Pro is not here. Whether they can be added is Weeline Pro's to say
 * (`weeline_library_pro`), and it is asked again each time the window opens or
 * someone comes back to it: a licence can start or end meanwhile.
 *
 * A card can carry more buttons beside Add (registerCardAction()).
 */
import '../../css/library.css';
import { __, _n, sprintf } from '../lib/i18n.js';
import { fields } from '../spec/fields.js';
import { hasMotionSet } from './effects.js';
import { hasMotion, nameOf, selected } from './elementor.js';
import { icon } from './icons.js';
import { cardActions, matchMotion, problemOf, useFile } from './library-file.js';
import { proUrl } from './pro-teasers.js';
import { watchEditorTheme } from './theme.js';
import { placeTip } from './tooltip.js';
import { CARET, q, t } from './ui.js';

/** How long the pointer rests on a card before its preview is loaded. */
const HOVER_MS = 140;

/** How long Elementor takes to draw a section before it can be shown. */
const DRAWN_MS = 450;

const path = ( id = '' ) => '/weeline/v1/library' + ( id ? '/' + id : '' );
const ask = ( id ) => window.wp.apiFetch( { path: path( id ) } );
const calm = () => window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
const toast = ( message ) => window.elementor?.notifications?.showToast?.( { message } );

const categories = () => ( {
	hero: __( 'Hero', 'weeline' ),
	text: __( 'Text', 'weeline' ),
	cards: __( 'Cards', 'weeline' ),
	images: __( 'Images', 'weeline' ),
	buttons: __( 'Buttons', 'weeline' ),
	scroll: __( 'Scroll', 'weeline' ),
	backgrounds: __( 'Backgrounds', 'weeline' ),
} );
const categoryName = ( id ) => categories()[ id ] || id.charAt( 0 ).toUpperCase() + id.slice( 1 );

/** An element kind inside a sentence: "a heading", or a widget's own title. */
function kindName( kind ) {
	const known = {
		container: __( 'a container', 'weeline' ),
		heading: __( 'a heading', 'weeline' ),
		'text-editor': __( 'text', 'weeline' ),
		button: __( 'a button', 'weeline' ),
		image: __( 'an image', 'weeline' ),
		icon: __( 'an icon', 'weeline' ),
		'icon-box': __( 'an icon box', 'weeline' ),
		'image-box': __( 'an image box', 'weeline' ),
		'icon-list': __( 'an icon list', 'weeline' ),
		video: __( 'a video', 'weeline' ),
		divider: __( 'a divider', 'weeline' ),
	};
	return known[ kind ] || String( window.elementor?.widgetsCache?.[ kind ]?.title || kind );
}

/** "a heading, text and a button", as the editor's language writes a list. */
function listOf( words ) {
	try {
		return new Intl.ListFormat( document.documentElement.lang || undefined, { type: 'conjunction' } ).format( words );
	} catch ( e ) {
		return words.join( ', ' );
	}
}

/** How many children a motion has, theirs included. */
const partsOf = ( list ) => ( list || [] ).reduce( ( n, child ) => n + 1 + partsOf( child.children ), 0 );

// Kept out of Alpine's state: Elementor's containers must not be wrapped.
let target = null;
let place = null; // Where a section goes, when the window was opened from one of Elementor's empty areas (add-area.js).
let root = null;
const files = new Map(); // An item's file, by id.
let access = {}; // What can be done with Pro items (Library\Catalogue::pro()).

/** The page of a preview's frame. Autoplay needs scripts allowed there, though it has none. */
const clipPage = ( url ) => `<!doctype html><meta name="referrer" content="no-referrer"><style>body{margin:0}video{display:block;width:100vw;height:100vh;object-fit:cover}</style><video src="${ t( url ) }" autoplay loop muted playsinline></video>`;

function template() {
	const search = t( __( 'Search', 'weeline' ) );
	const category = t( __( 'Category', 'weeline' ) );
	const close = t( __( 'Close', 'weeline' ) );
	const media = `
						<template x-if="it.poster"><img :src="it.poster" alt="" referrerpolicy="no-referrer" loading="lazy" @error="$el.remove()"></template>
						<template x-if="playing === it.id"><iframe :srcdoc="it.clip" sandbox="allow-scripts" referrerpolicy="no-referrer" tabindex="-1" aria-hidden="true"></iframe></template>
						<template x-if="! it.canAdd"><span class="weeline-library__lock" @pointerenter="showTip( $el, it.lockTip )" @pointerleave="tip = ''">${ icon( 'lock', 14 ) }</span></template>`;
	const actions = cardActions.map( ( a ) => `
						<template x-if="it.canAdd"><button type="button" class="weeline-library__more" data-action="${ t( a.id ) }" :aria-label="${ q( a.label ) } + ': ' + it.title" @pointerenter="showTip( $el, ${ q( a.label ) } )" @pointerleave="tip = ''" @focus="$el.matches( ':focus-visible' ) && showTip( $el, ${ q( a.label ) } )" @blur="tip = ''" @click="tip = ''; askFor( ${ q( a.id ) }, it )">${ icon( a.icon, 16 ) }</button></template>` ).join( '' );
	return `
	<header class="weeline-library__head">
		<h2 class="weeline-library__title" id="weeline-library-title">${ t( __( 'Library', 'weeline' ) ) }</h2>
		<div class="weeline-library__tabs" role="group" aria-labelledby="weeline-library-title">
			<button type="button" :class="{ 'is-on': 'motion' === tab }" :aria-pressed="'motion' === tab" @click="pickTab( 'motion' )">${ t( __( 'Motions', 'weeline' ) ) }</button>
			<button type="button" :class="{ 'is-on': 'section' === tab }" :aria-pressed="'section' === tab" @click="pickTab( 'section' )">${ t( __( 'Sections', 'weeline' ) ) }</button>
		</div>
		<label class="weeline-library__field weeline-library__search"><input type="search" x-model="query" placeholder="${ search }" aria-label="${ search }" @keydown.escape="if ( query ) { $event.preventDefault(); query = '' }"></label>
		<label class="weeline-library__field weeline-library__select"><select x-model="category" aria-label="${ category }">
			<option value="">${ t( __( 'All categories', 'weeline' ) ) }</option>
			<template x-for="c in categoryList" :key="c.id"><option :value="c.id" x-text="c.name"></option></template>
		</select>${ CARET }</label>
		<button type="button" class="weeline-library__close" aria-label="${ close }" title="${ close }" @click="$root.close()">${ icon( 'x' ) }</button>
	</header>

	<div class="weeline-library__body" :aria-busy="'loading' === status" @scroll="tip = ''">
		<template x-if="'loading' === status"><div class="weeline-library__grid" aria-hidden="true">${ '<div class="weeline-library__card is-empty"><div class="weeline-library__media"></div></div>'.repeat( 6 ) }</div></template>
		<template x-if="'error' === status"><div class="weeline-library__state" role="alert">
			<p x-text="error"></p>
			<button type="button" class="weeline-library__primary" @click="load()">${ t( __( 'Try again', 'weeline' ) ) }</button>
		</div></template>
		<template x-if="'ready' === status && ! shown.length"><div class="weeline-library__state">
			<p x-text="query || category ? ${ q( __( 'Nothing matches.', 'weeline' ) ) } : ${ q( __( 'Nothing here yet.', 'weeline' ) ) }"></p>
			<template x-if="query || category"><button type="button" class="weeline-library__quiet" @click="query = ''; category = ''">${ t( __( 'Show everything', 'weeline' ) ) }</button></template>
		</div></template>
		<template x-if="'ready' === status && shown.length"><ul class="weeline-library__grid" role="list">
			<template x-for="it in shown" :key="it.id">
				<li class="weeline-library__card" :data-item="it.id" @pointerenter="rest( it, $event )" @pointerleave="stop( it )">
					<template x-if="! it.link"><button type="button" class="weeline-library__media" :aria-label="it.playLabel" @focus="$el.matches( ':focus-visible' ) && play( it )" @blur="stop( it )" @click="press( it )">${ media }</button></template>
					<template x-if="it.link"><a class="weeline-library__media" :href="it.link" target="_blank" rel="noopener noreferrer" :aria-label="it.proLabel" @focus="$el.matches( ':focus-visible' ) && play( it )" @blur="stop( it )">${ media }</a></template>
					<div class="weeline-library__row">
						<div class="weeline-library__words">
							<div class="weeline-library__name">
								<h3 x-text="it.title"></h3>
								<template x-if="it.fits"><button type="button" class="weeline-library__help" :aria-label="it.fits" @pointerenter="showTip( $el, it.fits )" @pointerleave="tip = ''" @focus="showTip( $el, it.fits )" @blur="tip = ''" @click="showTip( $el, it.fits )">?</button></template>
							</div>
							<div class="weeline-library__by">
								<span class="weeline-library__face" aria-hidden="true">${ icon( 'user', 16 ) }<template x-if="it.author.avatar"><img :src="it.author.avatar" alt="" referrerpolicy="no-referrer" loading="lazy" @error="$el.remove()"></template></span>
								<template x-if="it.author.url"><a :href="it.author.url" target="_blank" rel="noopener noreferrer" x-text="it.author.name"></a></template>
								<template x-if="! it.author.url"><span x-text="it.author.name"></span></template>
							</div>
						</div>
${ actions }
						<template x-if="it.canAdd"><button type="button" class="weeline-library__add" :aria-label="it.addLabel" :disabled="! ready" :aria-busy="busy === it.id" @click="add( it )">${ t( __( 'Add', 'weeline' ) ) }</button></template>
					</div>
				</li>
			</template>
		</ul></template>
	</div>

	<footer class="weeline-library__foot" :class="{ 'is-asking': !! note }">
		<p role="status" id="weeline-library-note" x-text="note ? note.text : where"></p>
		<template x-if="note?.action"><form class="weeline-library__acts" @submit.prevent="carryOut()">
			<label class="weeline-library__field weeline-library__ask"><input type="text" x-model="note.value" :maxlength="note.max" aria-labelledby="weeline-library-note" x-init="$el.focus(); $el.select()" @keydown.escape.prevent="dismiss()"></label>
			<button type="button" class="weeline-library__quiet" @click="dismiss()">${ t( __( 'Cancel', 'weeline' ) ) }</button>
			<button type="submit" class="weeline-library__primary" :disabled="! note.value.trim() || !! busy" :aria-busy="!! busy" x-text="note.done"></button>
		</form></template>
		<template x-if="note && ! note.action"><div class="weeline-library__acts">
			<button type="button" class="weeline-library__quiet" @click="dismiss()" x-text="note.add ? ${ q( __( 'Cancel', 'weeline' ) ) } : ${ q( __( 'OK', 'weeline' ) ) }"></button>
			<template x-if="note.add"><button type="button" class="weeline-library__primary" x-init="$el.focus()" @click="add( note.add, true )">${ t( __( 'Add anyway', 'weeline' ) ) }</button></template>
		</div></template>
	</footer>

	<div class="weeline-library__tip" aria-hidden="true" x-show="tip" x-text="tip" x-ref="tip"></div>`;
}

function component() {
	return {
		status: 'loading',
		error: '',
		items: [],
		tab: 'motion',
		query: '',
		category: '',
		where: '',
		ready: false, // Whether the selected element can take a motion (always, for a section).
		playing: '',
		busy: '',
		tip: '',
		note: null, // What the footer asks or says: { text, add? }.
		timer: 0,
		run: 0, // Goes up each time the window opens or closes: a late answer is dropped.

		show() {
			this.run++;
			target = selected();
			this.busy = '';
			this.note = null;
			this.query = '';
			this.category = '';
			this.pickTab( target && ! place ? 'motion' : 'section' );
			this.load( 'ready' === this.status );
		},
		hide() {
			this.run++;
			this.busy = '';
			this.tip = '';
			this.halt();
		},
		/** Read the catalogue. `quiet`: what is shown stays until there is an answer, or none. */
		async load( quiet = false ) {
			const run = this.run;
			if ( ! quiet ) {
				this.status = 'loading';
				this.error = '';
			}
			try {
				const { items, pro } = await ask();
				const at = document.activeElement?.closest?.( '.weeline-library [data-item]' )?.dataset.item;
				access = pro || {};
				this.items = items.map( ( it ) => this.item( it ) ).filter( Boolean );
				this.status = 'ready';
				// The button that had the focus may have gone (Add, once its item is locked): its card keeps it.
				if ( at ) this.$nextTick( () => {
					if ( root.open && ! root.contains( document.activeElement ) ) root.querySelector( `[data-item="${ at }"] .weeline-library__media` )?.focus();
				} );
			} catch ( e ) {
				if ( quiet || ( run !== this.run && 'ready' === this.status ) ) return;
				this.status = 'error';
				this.error = e?.message || __( 'The library could not be reached. Try again in a few minutes.', 'weeline' );
			}
		},
		/** Someone came back to this window: from Weeline Pro's licence page, perhaps. */
		back() {
			if ( root.open && 'ready' === this.status && access.label ) this.load( true );
		},
		/** A catalogue entry with its words, or null when this site does not show it. */
		item( it ) {
			const proHere = [ ...fields().values() ].some( ( f ) => f.pro );
			const pro = 'free' !== it.tier;
			if ( pro && ! access.can && ! proUrl() && ! proHere ) return null;
			const lockTip = access.label || __( 'Part of Weeline Pro', 'weeline' );
			const link = pro && ! access.can ? access.link || '' : '';
			const fits = it.fits || [];
			return {
				...it,
				canAdd: ! pro || !! access.can,
				link,
				lockTip,
				clip: it.preview ? clipPage( it.preview ) : '',
				fits: fits.length ? sprintf( /* translators: %s: elements, such as "a heading, text and a button" */ __( 'Made for %s', 'weeline' ), listOf( fits.map( kindName ) ) ) : '',
				playLabel: sprintf( /* translators: %s: an item's title */ __( 'Preview: %s', 'weeline' ), it.title ) + ( pro && ! access.can ? `. ${ lockTip }` : '' ),
				addLabel: sprintf( /* translators: %s: an item's title */ __( 'Add: %s', 'weeline' ), it.title ),
				proLabel: sprintf( /* translators: 1: an item's title, 2: why it is locked, such as "Part of Weeline Pro" */ __( '%1$s. %2$s (opens in a new tab)', 'weeline' ), it.title, lockTip ),
				words: [ it.title, it.author.name, categoryName( it.category ), ...it.tags ].join( ' ' ).toLowerCase(),
			};
		},

		get inTab() {
			return this.items.filter( ( it ) => it.kind === this.tab );
		},
		get categoryList() {
			const used = new Set( this.inTab.map( ( it ) => it.category ) );
			const order = Object.keys( categories() );
			return [ ...order.filter( ( id ) => used.has( id ) ), ...[ ...used ].filter( ( id ) => id && ! order.includes( id ) ) ].map( ( id ) => ( { id, name: categoryName( id ) } ) );
		},
		get shown() {
			const words = this.query.trim().toLowerCase().split( /\s+/ ).filter( Boolean );
			return this.inTab.filter( ( it ) => ( ! this.category || it.category === this.category ) && words.every( ( w ) => it.words.includes( w ) ) );
		},

		pickTab( tab ) {
			this.halt();
			this.tab = tab;
			this.category = '';
			this.note = null;
			const name = nameOf( target );
			const takes = !! target && hasMotion( target );
			this.ready = 'section' === tab || takes;
			if ( 'section' === tab ) this.where = place ? place.label : target ? sprintf( /* translators: %s: an element's name */ __( 'Goes after: %s', 'weeline' ), name ) : __( 'Goes at the end of the page', 'weeline' );
			else if ( ! target ) this.where = __( 'To add a motion, close this and select an element first', 'weeline' );
			else if ( ! takes ) this.where = sprintf( /* translators: %s: an element's name */ __( '%s cannot take a motion. Select another element', 'weeline' ), name );
			else if ( hasMotionSet( target ) ) this.where = sprintf( /* translators: %s: an element's name */ __( 'Replaces the motion on: %s', 'weeline' ), name );
			else this.where = sprintf( /* translators: %s: an element's name */ __( 'Goes on: %s', 'weeline' ), name );
		},

		// Previews.
		rest( it, event ) {
			window.clearTimeout( this.timer );
			// A finger's press is the click that follows it.
			if ( 'mouse' === event.pointerType ) this.timer = window.setTimeout( () => this.play( it ), HOVER_MS );
		},
		/** Play an item's preview. `asked`: pressed, so it plays for someone who turned animations off too. */
		play( it, asked = false ) {
			if ( ! it.clip || ( ! asked && calm() ) || this.playing === it.id ) return;
			this.halt();
			this.playing = it.id;
		},
		stop( it ) {
			window.clearTimeout( this.timer );
			if ( this.playing === it.id ) this.halt();
		},
		halt() {
			window.clearTimeout( this.timer );
			this.playing = '';
		},
		press( it ) {
			// With animations off, a second press is how it stops.
			if ( calm() && this.playing === it.id ) this.halt();
			else this.play( it, true );
		},

		showTip( from, text ) {
			this.tip = text;
			this.$nextTick( () => {
				const { tip } = this.$refs;
				const { x, y } = placeTip( from.getBoundingClientRect(), tip.offsetWidth, tip.offsetHeight );
				tip.style.left = x + 'px';
				tip.style.top = y + 'px';
			} );
		},

		// Adding.
		dismiss() {
			const { action, item } = this.note;
			this.note = null;
			if ( action ) this.askedFrom( action, item );
			else this.$root.querySelector( '.weeline-library__search input' )?.focus();
		},
		/** An item's file, or what is in the way. Neither: the window was closed meanwhile. */
		async fetch( it ) {
			const run = this.run;
			this.busy = it.id;
			let file = files.get( it.id );
			let problem = '';
			try {
				file ??= ( await ask( it.id ) ).content;
				problem = problemOf( file );
				if ( ! problem ) files.set( it.id, file );
			} catch ( e ) {
				problem = e?.message || __( 'The library could not be reached. Try again in a few minutes.', 'weeline' );
				// Refused: the licence ended since the window opened, and every Pro item is locked.
				if ( 403 === e?.data?.status ) this.load( true );
			}
			return run === this.run ? ( problem ? { problem } : { file } ) : {};
		},
		async add( it, anyway = false ) {
			if ( this.busy ) return;
			this.note = null;
			const { file, problem } = await this.fetch( it );
			if ( ! file && ! problem ) return;
			this.busy = '';
			if ( problem ) {
				this.note = { text: problem };
				return;
			}
			if ( 'motion' === file.kind && ! anyway ) {
				const { missed } = matchMotion( target, file.motion );
				if ( missed ) {
					const parts = partsOf( file.motion.children );
					this.note = {
						add: it,
						text: missed >= parts
							? sprintf( /* translators: %s: an element's name */ __( 'Nothing inside %s matches this motion', 'weeline' ), nameOf( target ) )
							: sprintf( /* translators: 1: how many parts do not fit, 2: how many there are, 3: an element's name */ _n( '%1$d of its %2$d parts has no matching element in %3$s', '%1$d of its %2$d parts have no matching element in %3$s', missed, 'weeline' ), missed, parts, nameOf( target ) ),
					};
					return;
				}
			}
			const at = target;
			root.close();
			// In view first: the motion plays as Elementor draws the element again.
			if ( 'motion' === file.kind ) show( at, 'nearest' );
			const result = useFile( at, JSON.parse( JSON.stringify( file ) ), 'section' === file.kind ? place : null );
			toast( result.message );
			if ( result.added?.length ) window.setTimeout( () => arrive( result.added[ 0 ] ), DRAWN_MS );
		},

		// A card's other buttons.
		askFor( id, it ) {
			if ( this.busy ) return;
			const { ask: text, max, done } = cardActions.find( ( a ) => id === a.id );
			// Null first: the same field for another item starts again.
			this.note = null;
			this.$nextTick( () => {
				this.note = { action: id, item: it, text, max, done, value: it.title.slice( 0, max ) };
			} );
		},
		/** Back to the button that asked: the field is gone, and the focus with it. */
		askedFrom( action, item ) {
			this.$root.querySelector( `[data-item="${ item.id }"] [data-action="${ action }"]` )?.focus();
		},
		async carryOut() {
			const { action, item, value } = this.note;
			if ( this.busy || ! value.trim() ) return;
			const run = this.run;
			const { file, problem } = await this.fetch( item );
			if ( ! file && ! problem ) return;
			let text = problem;
			let kept = false;
			if ( file ) {
				try {
					text = await cardActions.find( ( a ) => action === a.id ).run( JSON.parse( JSON.stringify( file ) ), value.trim(), item );
					kept = true;
				} catch ( e ) {
					text = e?.message || __( 'That did not work. Try again.', 'weeline' );
				}
			}
			if ( run !== this.run ) return;
			this.busy = '';
			// Refused, what was typed stays.
			this.note = kept ? { text } : { ...this.note, text };
			if ( kept ) this.askedFrom( action, item );
		},
	};
}

/** Bring an element into view on the canvas. */
function show( container, block ) {
	container.view?.el?.scrollIntoView?.( { block, behavior: calm() ? 'auto' : 'smooth' } );
}

/** A section that was just added: selected, and in view. */
function arrive( id ) {
	try {
		const container = window.elementor.getContainer( id );
		window.$e.run( 'document/elements/select', { container } );
		show( container, 'start' );
	} catch ( e ) {}
}

function build() {
	const A = window.Alpine;
	A.data( 'weelineLibrary', component );
	root = document.createElement( 'dialog' );
	root.className = 'weeline-library';
	root.setAttribute( 'aria-labelledby', 'weeline-library-title' );
	root.setAttribute( 'x-data', 'weelineLibrary' );
	A.mutateDom( () => {
		root.innerHTML = template();
		document.body.appendChild( root );
	} );
	A.initTree( root );
	watchEditorTheme( ( theme ) => root.setAttribute( 'data-theme', theme ) );
	// Elementor's shortcuts (Delete, ⌘Z…) act on the page behind.
	root.addEventListener( 'keydown', ( event ) => event.stopPropagation() );
	// A press on the backdrop: the dialog itself, outside its box.
	root.addEventListener( 'pointerdown', ( event ) => {
		if ( event.target !== root ) return;
		const r = root.getBoundingClientRect();
		if ( event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom ) root.close();
	} );
	root.addEventListener( 'close', () => A.$data( root ).hide() );
	window.addEventListener( 'focus', () => A.$data( root ).back() );
}

/** Open the window for what is selected now, or for a place on the page. */
export function open( at = null ) {
	if ( ! root ) build();
	if ( root.open ) return;
	place = at;
	window.Alpine.$data( root ).show();
	root.showModal();
	root.querySelector( '.weeline-library__search input' )?.focus();
}
