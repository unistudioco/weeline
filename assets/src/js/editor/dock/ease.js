/**
 * Easing on a bar: a small curve at the end of an In bar, and a picker with
 * every named easing drawn as its curve. The choice is written to the same
 * setting the Motion panel shows (Animation In's Easing, `weeline_ease`; an SVG
 * Draw bar's, `weeline_draw_ease`, through its part).
 *
 * The curves are drawn from the table PHP prints (`config.easings`, the one
 * the frontend plays) by the panel's curves.js — drawing only; editing a
 * curve is Weeline Pro's.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 2522-2561 (barEase, miniCurve) and 4973-5100 (curveSvg, easingOf,
 * openEasing), the In bar only. The curves come from curves.js `sample`
 * rather than the source's tracks-model.js (a Pro file there).
 *
 * `registerPart( name, { ease( entry ) } )` lets another bar (SVG Draw; Pro's
 * Animation Out) answer { current, set( value ), title, defaults, key } and
 * open the same picker, offering the choices of control `key`.
 */
import { __ } from '../../lib/i18n.js';
import { controlsOf, optionLabel, optionsOf } from '../elementor.js';
import { cssOf, sample } from '../curves.js';
import { closeMenu, showPopover } from './menu.js';
import { partOf } from './registry.js';
import { setting, write } from './glue.js';
import { ui } from './state.js';
import { el } from './util.js';

/** The easing an effect uses when none is chosen: its preset's own. */
function defaultEase( container ) {
	const table = window.weeline?.config?.vocab?.presetEase || {};
	return table[ setting( container, 'weeline_effect' ) || 'fade-up' ] || 'smooth';
}

const easeName = ( container, value, key = 'weeline_ease' ) => ( '' === value ? __( 'Default', 'weeline' ) : optionLabel( container, key, value ) || value );

/** An easing as an SVG polyline at picker size (44 × 30). */
function curveSvg( css ) {
	const pts = sample( css, 32 ).map( ( [ t, v ] ) => ( 4 + t * 36 ).toFixed( 1 ) + ',' + ( 25 - v * 18 ).toFixed( 1 ) );
	return '<svg aria-hidden="true" width="44" height="30" viewBox="0 0 44 30"><path d="M4 25H40M4 25V5" stroke="currentColor" stroke-opacity=".18" fill="none"/>'
		+ '<polyline points="' + pts.join( ' ' ) + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

/** An easing at chip size (11 × 11). */
function miniCurve( css ) {
	const pts = sample( css, 16 ).map( ( [ t, v ] ) => ( 1 + t * 8 ).toFixed( 2 ) + ',' + ( 9 - v * 8 ).toFixed( 2 ) );
	return '<svg aria-hidden="true" width="11" height="11" viewBox="0 0 10 10"><polyline points="' + pts.join( ' ' ) + '" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

/**
 * What the easing of a bar is now, and how to change it: { current, set,
 * title, defaults, key } (`key`: the control whose choices are offered).
 */
function easingOf( entry, part, bar = null ) {
	const c = entry.container;
	if ( 'in' !== part ) {
		const own = partOf( part )?.ease?.( entry, bar ) || null;
		return own ? { key: 'weeline_ease', ...own } : null;
	}
	return {
		current: setting( c, 'weeline_ease' ) || '',
		set: ( value ) => write( c, { weeline_ease: value } ),
		title: __( 'Animation In', 'weeline' ),
		defaults: true,
		key: 'weeline_ease',
	};
}

/** Whether a bar's easing can be picked: the In's, and a part's that says how. */
export const hasEasing = ( part ) => 'in' === part || 'function' === typeof partOf( part )?.ease;

/**
 * An In (or Draw) bar's easing as a small curve at its end: one click opens
 * the picker. Only where the bar has room.
 *
 * @param {HTMLElement} bar
 * @param {string}      id   The element's id.
 * @param {string}      part 'in', or a registered part with `ease`
 * @param {Object}      container
 */
export function barEase( bar, id, part, container ) {
	if ( parseFloat( bar.style.width ) < 64 ) return;
	const ease = easingOf( { container, row: ui.rows[ id ]?.row || null }, part, bar );
	if ( ! ease ) return;

	const value = ease.current;
	const chip = el( 'button', 'weeline-dock__bar-ease', {
		type: 'button',
		title: __( 'Easing', 'weeline' ) + ' · ' + easeName( container, value, ease.key ),
		'aria-label': __( 'Easing', 'weeline' ) + ' · ' + easeName( container, value, ease.key ),
	} );
	chip.innerHTML = miniCurve( cssOf( value, defaultEase( container ) ) );
	[ 'pointerdown', 'dblclick' ].forEach( ( type ) => {
		chip.addEventListener( type, ( event ) => event.stopPropagation() );
	} );
	chip.addEventListener( 'click', ( event ) => {
		event.stopPropagation();
		const entry = ui.rows[ id ];
		if ( ! entry ) return;
		const box = chip.getBoundingClientRect();
		openEasing( box.left + box.width / 2, box.top, entry, part, bar );
	} );
	bar.appendChild( chip );
	bar.classList.add( 'has-ease' );
}

/**
 * The easings, each drawn as its curve, above the point given.
 *
 * @param {number} clientX
 * @param {number} clientY
 * @param {Object} entry   { line, row, container }
 * @param {string} part
 * @param {HTMLElement|null} [bar] The bar it is for (a part with several bars on a row).
 */
export function openEasing( clientX, clientY, entry, part, bar = null ) {
	closeMenu();
	const ease = easingOf( entry, part, bar );
	if ( ! ease ) return;

	const node = el( 'div', 'weeline-dock-menu weeline-dock-ease', { role: 'dialog', 'aria-label': __( 'Easing', 'weeline' ) } );
	node.appendChild( el( 'div', 'weeline-dock-menu__title', { text: __( 'Easing', 'weeline' ) + ' · ' + ease.title } ) );

	const grid = el( 'div', 'weeline-dock-ease__grid' );
	const choices = optionsOf( controlsOf( entry.container )[ ease.key ] ).filter( ( [ value ] ) => ( '' === value ? ease.defaults : true ) );
	choices.forEach( ( [ value, label ] ) => {
		const b = el( 'button', 'weeline-dock-ease__item' + ( value === ease.current ? ' is-current' : '' ), { type: 'button', title: label } );
		b.innerHTML = curveSvg( cssOf( value, defaultEase( entry.container ) ) );
		b.appendChild( el( 'span', '', { text: label } ) );
		b.addEventListener( 'click', () => {
			closeMenu();
			if ( value !== ease.current ) ease.set( value );
		} );
		grid.appendChild( b );
	} );
	node.appendChild( grid );

	showPopover( node, ( w, h ) => ( {
		left: Math.min( clientX - w / 2, window.innerWidth - w - 8 ),
		top: Math.max( 8, clientY - h - 12 ),
		origin: 'bottom center',
	} ) );

	( node.querySelector( '.is-current' ) || node.querySelector( '.weeline-dock-ease__item' ) )?.focus( { preventScroll: true } );
}
