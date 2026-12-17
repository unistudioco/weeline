/**
 * The dock's own tooltip, not the browser's: the Motion panel's tip
 * (tooltip.js), for the dock's buttons, bars and keyframes.
 *
 * A `title` moves to data-weeline-tip as it is pointed at or focused (the dock
 * and Weeline Pro set titles as they draw; they move again), and shows after a
 * moment under what it names. A press, a scroll of the dock or leaving hides it.
 */
import { placeTip } from '../tooltip.js';

let tip = null;
let timer = 0;

function tipEl( root ) {
	if ( ! tip ) {
		tip = document.createElement( 'div' );
		tip.className = 'weeline-dock-tip';
		tip.setAttribute( 'role', 'tooltip' );
		tip.hidden = true;
		document.body.appendChild( tip );
	}
	tip.setAttribute( 'data-theme', root.getAttribute( 'data-theme' ) || 'dark' );
	return tip;
}

const textOf = ( el ) => {
	if ( el.hasAttribute( 'title' ) ) {
		const text = el.getAttribute( 'title' );
		el.removeAttribute( 'title' );
		if ( text ) el.dataset.weelineTip = text;
	}
	return el.dataset.weelineTip || '';
};

function hide() {
	window.clearTimeout( timer );
	if ( tip ) tip.hidden = true;
}

function show( root, el, delay ) {
	window.clearTimeout( timer );
	const text = textOf( el );
	if ( ! text ) return;
	timer = window.setTimeout( () => {
		if ( ! el.isConnected || root.hidden ) return;
		const node = tipEl( root );
		node.textContent = text;
		node.hidden = false;
		const at = placeTip( el.getBoundingClientRect(), node.offsetWidth, node.offsetHeight );
		node.style.left = at.x + 'px';
		node.style.top = at.y + 'px';
	}, delay );
}

/** Give the dock (`root`) the panel's tooltip in place of the browser's. */
export function watchDockTips( root ) {
	const target = ( event ) => {
		const el = event.target.closest?.( '[title], [data-weeline-tip]' );
		return el && root.contains( el ) ? el : null;
	};
	root.addEventListener( 'pointerover', ( event ) => {
		const el = target( event );
		if ( el ) show( root, el, 450 );
	} );
	root.addEventListener( 'pointerout', ( event ) => {
		const el = target( event );
		if ( el && ! el.contains( event.relatedTarget ) ) hide();
	} );
	root.addEventListener( 'focusin', ( event ) => {
		const el = target( event );
		if ( el && el.matches( ':focus-visible' ) ) show( root, el, 250 );
	} );
	root.addEventListener( 'focusout', hide );
	root.addEventListener( 'pointerdown', hide, true );
	root.addEventListener( 'wheel', hide, { passive: true } );
}
