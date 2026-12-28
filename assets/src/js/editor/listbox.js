/**
 * The panel's own select: a listbox under its button (ui.js SELECT()), in
 * place of the browser's <select>, which cannot show a preset's tile, search
 * a long list or follow the panel's theme.
 *
 * Arrows, Home / End, Enter or Space pick; Escape or Tab leave; letters find.
 * Closes on a press outside it, on scroll, resize, or a click into the canvas
 * (panel.js build()).
 *
 * Ported from ns-framework assets/src/js/motion-editor/index.js
 * (@62ac893): the listbox's markup and methods.
 */
import { __ } from '../lib/i18n.js';
import { MIXED } from './many.js';
import { t } from './ui.js';

/** The listbox, once per panel. */
export function LISTBOX() {
	return `
	<div class="weeline-panel__menu" role="listbox" tabindex="-1" x-show="sel.open" :aria-label="sel.label" :aria-activedescendant="sel.open ? 'weeline-panel-opt-' + sel.active : null"
		:class="{ 'has-head': sel.head, 'has-tiles': sel.tiles }" :style="{ left: sel.x + 'px', top: sel.y + 'px', width: sel.head || sel.tiles ? sel.w + 'px' : '', minWidth: sel.head || sel.tiles ? '' : sel.w + 'px', maxHeight: sel.max + 'px' }" @keydown="selectKey( $event )">
		<template x-if="sel.head"><div class="weeline-panel__menu-head" x-text="sel.head" aria-hidden="true"></div></template>
		<template x-if="sel.search"><label class="weeline-panel__menu-search"><input type="text" placeholder="${ t( __( 'Search…', 'weeline' ) ) }" aria-label="${ t( __( 'Search…', 'weeline' ) ) }" :value="sel.query" @input="filterSelect( $event.target.value )"></label></template>
		<template x-for="( o, i ) in sel.options" :key="String( o[0] ) + ':' + i">
			<div class="weeline-panel__opt" role="option" :data-value="o[0]" :id="'weeline-panel-opt-' + i" :aria-selected="String( o[0] ) === String( sel.value )" :class="{ 'is-active': i === sel.active }" @mousemove="sel.active = i" @click="pickSelect( o[0] )">
				<template x-if="o[2]"><i class="weeline-panel__opt-dot" :style="'background:' + o[2]"></i></template>
				<template x-if="o[3]"><i class="weeline-panel__tile" aria-hidden="true"><b :style="o[3]"></b></i></template>
				<span class="weeline-panel__opt-text" x-text="o[1]"></span>
				<svg x-show="String( o[0] ) === String( sel.value )" class="weeline-panel__opt-check" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
			</div>
		</template>
		<template x-if="sel.search && ! sel.options.length"><div class="weeline-panel__menu-none">${ t( __( 'Nothing matches', 'weeline' ) ) }</div></template>
	</div>`;
}

/**
 * The listbox's state and methods, merged into the panel's component.
 *
 * @param {{ root: () => HTMLElement|null, nextTick: ( fn: Function ) => void }} env
 */
export function listboxMixin( env ) {
	return {
		sel: { open: false, options: [], all: [], search: false, query: '', tiles: false, value: '', active: 0, head: '', x: 0, y: 0, w: 0, max: 280, pick: null, anchor: null, label: '', typed: '', typedAt: 0 },
		tileWatch: null,

		optionLabel( list, value ) {
			if ( MIXED === value ) return __( 'Mixed', 'weeline' );
			const found = ( list || [] ).find( ( o ) => String( o[ 0 ] ) === String( value ?? '' ) );
			return found ? found[ 1 ] : '';
		},
		/**
		 * @param {Event}    event   The click on the select's button.
		 * @param {Array}    options [ value, label, colour?, tile? ] each.
		 * @param {*}        value   The current value.
		 * @param {Function} pick    Runs with the picked value and the button.
		 * @param {{ head?: string, side?: boolean, search?: boolean }} [o] A
		 *        heading over the list; `side`: open beside the button, over
		 *        its row, not under it; `search`: a field that narrows a long
		 *        list as you type.
		 */
		openSelect( event, options, value, pick, o = {} ) {
			const root = env.root();
			const anchor = event.currentTarget;
			if ( this.sel.open && this.sel.anchor === anchor ) {
				this.closeSelect();
				return;
			}
			const r = anchor.getBoundingClientRect();
			const list = ( options || [] ).map( ( x ) => [ x[ 0 ], String( x[ 1 ] ), x[ 2 ] || '', x[ 3 ] || '' ] );
			const head = o.head || '';
			const tiles = list.some( ( x ) => x[ 3 ] );
			const search = !! o.search && list.length > 6;
			const height = Math.min( tiles ? 360 : 280, list.length * ( tiles ? 34 : 30 ) + ( head ? 50 : 10 ) + ( search ? 40 : 0 ) );
			// The design's widths: a list with a heading 179px; a list of tiles roomier.
			const w = head ? 179 : Math.round( Math.max( r.width, tiles ? 220 : 140 ) );
			let x;
			let y;
			let max;
			if ( o.side ) {
				// The design: 24px in from the button, 10px above its row; up when it would not fit.
				max = Math.min( height, window.innerHeight - 16 );
				x = r.left + 24;
				y = r.top - 10 + max > window.innerHeight - 8 ? r.bottom + 10 - max : r.top - 10;
				y = Math.max( 8, y );
			} else {
				const below = window.innerHeight - r.bottom - 8;
				const up = below < height && r.top > below;
				max = Math.max( 120, Math.min( tiles ? 360 : 280, up ? r.top - 12 : below - 4 ) );
				x = r.left;
				y = up ? r.top - Math.min( height, max ) - 4 : r.bottom + 4;
			}
			// A list of motions spans the panel, as the design draws it: 12px in from each side.
			let wide = 0;
			if ( tiles && root ) {
				const panel = root.getBoundingClientRect();
				wide = Math.round( panel.width - 24 );
				x = panel.left + 12;
			}
			const active = Math.max( 0, list.findIndex( ( x2 ) => String( x2[ 0 ] ) === String( value ?? '' ) ) );
			this.hideHelp();
			this.sel = {
				open: true,
				options: list,
				all: list,
				search,
				query: '',
				tiles,
				value: value ?? '',
				active,
				head,
				x: Math.round( Math.max( 8, Math.min( x, window.innerWidth - Math.max( wide || w, 160 ) - 8 ) ) ),
				y: Math.round( y ),
				w: wide || w,
				max,
				pick,
				anchor,
				label: anchor.getAttribute( 'aria-label' ) || head || anchor.textContent.trim(),
				typed: '',
				typedAt: 0,
			};
			anchor.setAttribute( 'aria-expanded', 'true' );
			env.nextTick( () => {
				const menu = env.root()?.querySelector( '.weeline-panel__menu' );
				const field = search ? menu?.querySelector( '.weeline-panel__menu-search input' ) : null;
				( field || menu )?.focus( { preventScroll: true } );
				menu?.querySelector( '.weeline-panel__opt.is-active' )?.scrollIntoView( { block: 'nearest' } );
				if ( tiles ) this.watchTiles( menu );
			} );
		},
		/** The search field: the list narrowed to what matches, the first match active. */
		filterSelect( text ) {
			const query = String( text || '' ).trim().toLowerCase();
			this.sel.query = text;
			this.sel.options = query ? this.sel.all.filter( ( x ) => x[ 1 ].toLowerCase().includes( query ) ) : this.sel.all;
			const at = this.sel.options.findIndex( ( x ) => String( x[ 0 ] ) === String( this.sel.value ) );
			this.sel.active = Math.max( 0, query ? 0 : at );
			env.nextTick( () => this.watchTiles( env.root()?.querySelector( '.weeline-panel__menu' ) ) );
		},
		/**
		 * Tiles play only where they can be seen: one scrolled out of the
		 * list pauses (panel.css `.is-still`). The list itself is gone once
		 * it closes, so nothing plays then.
		 */
		watchTiles( menu ) {
			if ( ! menu || ! window.IntersectionObserver ) return;
			if ( this.tileWatch ) this.tileWatch.disconnect();
			this.tileWatch = new window.IntersectionObserver( ( entries ) => {
				entries.forEach( ( e ) => e.target.classList.toggle( 'is-still', ! e.isIntersecting ) );
			}, { root: menu } );
			menu.querySelectorAll( '.weeline-panel__opt .weeline-panel__tile' ).forEach( ( tile ) => this.tileWatch.observe( tile ) );
		},
		/** The chosen motion's tile, for its closed field. */
		tileOfValue( r ) {
			const found = ( r.options || [] ).find( ( o ) => String( o[ 0 ] ) === String( r.value ?? '' ) );
			return found ? found[ 3 ] || '' : '';
		},
		closeSelect( focusBack = true ) {
			const anchor = this.sel.anchor;
			if ( this.tileWatch ) {
				this.tileWatch.disconnect();
				this.tileWatch = null;
			}
			this.sel.open = false;
			this.sel.anchor = null;
			anchor?.setAttribute( 'aria-expanded', 'false' );
			if ( focusBack && anchor?.isConnected ) anchor.focus( { preventScroll: true } );
		},
		pickSelect( value ) {
			const pick = this.sel.pick;
			const anchor = this.sel.anchor;
			const changed = String( value ) !== String( this.sel.value );
			this.closeSelect();
			// `el`: the select's button, for a pick that opens something beside it.
			if ( pick && changed ) pick( value, anchor );
		},
		/** Arrows, Home / End, Enter or Space to pick, Escape or Tab to leave, letters to find. */
		selectKey( event ) {
			const s = this.sel;
			const n = s.options.length;
			const go = ( i ) => {
				s.active = Math.max( 0, Math.min( n - 1, i ) );
				env.nextTick( () => env.root()?.querySelector( '.weeline-panel__opt.is-active' )?.scrollIntoView( { block: 'nearest' } ) );
			};
			// In the search field, letters, Space, Home and End are typing.
			const typingIn = !! event.target.closest?.( '.weeline-panel__menu-search' );
			if ( 'ArrowDown' === event.key ) go( s.active + 1 );
			else if ( 'ArrowUp' === event.key ) go( s.active - 1 );
			else if ( 'Home' === event.key && ! typingIn ) go( 0 );
			else if ( 'End' === event.key && ! typingIn ) go( n - 1 );
			else if ( 'Enter' === event.key || ( ' ' === event.key && ! typingIn ) ) {
				if ( s.options[ s.active ] ) this.pickSelect( s.options[ s.active ][ 0 ] );
			} else if ( 'Escape' === event.key || 'Tab' === event.key ) {
				this.closeSelect( 'Escape' === event.key );
				if ( 'Escape' === event.key ) event.stopPropagation();
				return;
			} else if ( 1 === event.key.length && /\S/.test( event.key ) && ! typingIn ) {
				const now = Date.now();
				s.typed = ( now - s.typedAt < 700 ? s.typed : '' ) + event.key.toLowerCase();
				s.typedAt = now;
				const i = s.options.findIndex( ( o ) => o[ 1 ].toLowerCase().startsWith( s.typed ) );
				if ( i > -1 ) go( i );
			} else {
				return;
			}
			event.preventDefault();
		},
	};
}
