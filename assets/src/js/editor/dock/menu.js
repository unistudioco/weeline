/**
 * The dock's right-click menu and the popover the easing picker shares. The
 * element's "More motion actions…" (../menu.js) opens as the same menu.
 *
 * Free items: align / distribute / cascade for several picked rows, play
 * the element, (on an In or Draw bar) pick its easing, copy / paste / delete a part,
 * Paste and Add Loop on the lane. Weeline Pro adds its own with
 * `registerMenu` (registry.js).
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 5977-6060 (menuAt, closeMenu) and 6242-6340 (openMenu), the free
 * items only: Add Out, clips, keyframes, tracks and presets are Weeline
 * Pro's.
 */
import { __, sprintf } from '../../lib/i18n.js';
import { arrangeItems } from './arrange.js';
import { playFrom, tick } from './clock.js';
import { clipboard, copyPart, copyable, deletePart, partName, pastePart } from './copy-paste.js';
import { editable } from './commit.js';
import { nameOf, write } from './glue.js';
import { pickedIds } from './picks.js';
import { icon } from './icons.js';
import { menuList } from './registry.js';
import { hooks, state, ui } from './state.js';
import { el } from './util.js';
import { hasEasing, openEasing } from './ease.js';
import { editorTheme } from '../theme.js';

let menu = null;

export const currentMenu = () => menu;

export function closeMenu() {
	if ( ! menu ) return;
	menu.remove();
	menu = null;
	document.removeEventListener( 'pointerdown', outside, true );
	window.removeEventListener( 'blur', closeMenu );
	window.removeEventListener( 'resize', closeMenu );
}

hooks.closeMenu = closeMenu;

function outside( event ) {
	if ( menu && ! menu.contains( event.target ) ) closeMenu();
}

/**
 * Show a node as the dock's one open menu or popover: closes the last one,
 * closes on a press outside, a blur, a resize and Escape.
 *
 * @param {HTMLElement} node
 * @param {(w: number, h: number) => { left: number, top: number, origin?: string }} where Where it goes, given its size.
 */
export function showPopover( node, where ) {
	closeMenu();
	menu = node;
	menu.setAttribute( 'data-theme', editorTheme() );
	document.body.appendChild( menu );

	const place = where( menu.offsetWidth, menu.offsetHeight );
	menu.style.left = Math.max( 8, place.left ) + 'px';
	menu.style.top = place.top + 'px';
	if ( place.origin ) menu.style.transformOrigin = place.origin;

	menu.addEventListener( 'keydown', ( event ) => {
		if ( 'Escape' === event.key ) {
			event.stopPropagation();
			closeMenu();
			ui.root?.focus( { preventScroll: true } );
		}
	} );

	document.addEventListener( 'pointerdown', outside, true );
	window.addEventListener( 'blur', closeMenu );
	window.addEventListener( 'resize', closeMenu );
}

/**
 * A context menu at the pointer: `title`, then the items. An item is
 * { label, icon, keys, action, danger, disabled, title } or 'sep'.
 *
 * @param {number}   clientX
 * @param {number}   clientY
 * @param {string}   title
 * @param {Array}    items
 */
export function menuAt( clientX, clientY, title, items ) {
	const node = el( 'div', 'weeline-dock-menu', { role: 'menu', 'aria-label': title } );
	node.appendChild( el( 'div', 'weeline-dock-menu__title', { text: title } ) );

	items.forEach( ( item ) => {
		if ( 'sep' === item ) {
			node.appendChild( el( 'div', 'weeline-dock-menu__sep', { role: 'separator' } ) );
			return;
		}
		const b = el( 'button', 'weeline-dock-menu__item' + ( item.danger ? ' weeline-dock-menu__item--danger' : '' ), { type: 'button', role: 'menuitem' } );
		const ic = 'string' === typeof item.icon ? icon( item.icon, 16 ) : item.icon;
		if ( ic ) {
			ic.className = 'weeline-dock-menu__icon';
			b.appendChild( ic );
		}
		b.appendChild( el( 'span', 'weeline-dock-menu__label', { text: item.label } ) );
		if ( item.keys ) b.appendChild( el( 'span', 'weeline-dock-menu__keys', { text: item.keys } ) );
		if ( item.disabled ) b.disabled = true;
		if ( item.title ) b.title = item.title;
		b.addEventListener( 'click', () => {
			closeMenu();
			item.action();
		} );
		node.appendChild( b );
	} );

	node.addEventListener( 'keydown', ( event ) => {
		const list = Array.from( node.querySelectorAll( '.weeline-dock-menu__item' ) ).filter( ( b ) => ! b.disabled );
		const index = list.indexOf( document.activeElement );
		if ( 'ArrowDown' === event.key || 'ArrowUp' === event.key ) {
			event.preventDefault();
			const next = 'ArrowDown' === event.key ? index + 1 : index - 1;
			list[ ( next + list.length ) % list.length ]?.focus();
		}
	} );

	// Inside the window, and opening upwards near the bottom edge.
	showPopover( node, ( w, h ) => {
		const top = clientY + h > window.innerHeight - 8 ? Math.max( 8, clientY - h ) : clientY;
		return { left: Math.min( clientX, window.innerWidth - w - 8 ), top, origin: top < clientY ? 'bottom left' : '' };
	} );

	node.querySelector( '.weeline-dock-menu__item:not([disabled])' )?.focus( { preventScroll: true } );
}

/**
 * The menu of a row (or of one of its bars).
 *
 * @param {number}      clientX
 * @param {number}      clientY
 * @param {Object}      entry   { line, row, container }
 * @param {string|null} part    The bar's name: 'in', 'loop', or a registered part's.
 * @param {Object}      [extra] Whatever the bar's own handler passes on.
 */
export function openMenu( clientX, clientY, entry, part, extra = {} ) {
	const mac = /Mac|iPhone|iPad/.test( navigator.platform || '' );
	const mod = mac ? '⌘' : 'Ctrl+';
	const clip = clipboard();
	const items = [];

	// Several rows picked, this one among them: line them up.
	if ( pickedIds().length > 1 && state.picked[ entry.container.id ] && editable() ) {
		items.push( ...arrangeItems(), 'sep' );
	}

	items.push( {
		icon: 'play',
		label: __( 'Play this element', 'weeline' ),
		action: () => {
			playFrom( entry.container.id );
			tick();
		},
	} );
	// An In bar, or a part's bar with an easing of its own (SVG Draw).
	if ( part && hasEasing( part ) ) {
		items.push( { icon: 'ease', label: __( 'Easing…', 'weeline' ), action: () => openEasing( clientX, clientY, entry, part, extra.bar || null ) } );
	}

	// Copy, paste and delete a part; on the lane itself, paste and add a loop.
	if ( editable() ) {
		if ( part && copyable( part ) ) {
			items.push(
				'sep',
				{ icon: 'copy', label: sprintf( __( 'Copy %s', 'weeline' ), partName( part ) ), keys: mod + 'C', action: () => copyPart( entry, part, extra.bar || null ) },
				{ icon: 'paste', label: sprintf( __( 'Paste %s', 'weeline' ), partName( clip ? clip.part : part ) ), keys: mod + 'V', disabled: ! clip, action: () => pastePart( entry ) },
				'sep',
				{ icon: 'trash', label: sprintf( __( 'Delete %s', 'weeline' ), partName( part ) ), keys: mac ? '⌫' : 'Del', danger: true, action: () => deletePart( entry, part, extra.bar || null ) }
			);
		} else if ( ! part ) {
			items.push(
				'sep',
				{ icon: 'paste', label: sprintf( __( 'Paste %s', 'weeline' ), clip ? partName( clip.part ) : __( 'Animation', 'weeline' ) ), keys: mod + 'V', disabled: ! clip, action: () => pastePart( entry ) }
			);
			if ( ! entry.row.loop && 'time' === state.mode ) {
				items.push( { icon: 'add', label: __( 'Add Loop', 'weeline' ), action: () => write( entry.container, { weeline_loop_on: 'yes' } ) } );
			}
		}
	}

	menuList().forEach( ( provide ) => {
		let more = [];
		try {
			more = provide( entry, part, extra ) || [];
		} catch ( e ) {
			more = [];
		}
		if ( more.length ) items.push( 'sep', ...more );
	} );

	menuAt( clientX, clientY, nameOf( entry.container ) + ( partName( part ) ? ' · ' + partName( part ) : '' ), items );
}
