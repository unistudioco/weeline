/**
 * The panel's own tooltips and help, not the browser's: one floating tip for
 * a row's "?" (its control's description) and for a button's name.
 *
 * A `title` moves to data-weeline-tip as it is pointed at or focused (Alpine may
 * set it again; it moves again), and shows in the panel's tip after a moment.
 *
 * Ported from ns-framework assets/src/js/motion-editor/index.js
 * (@62ac893): the tip's markup, showHelp() / hideHelp() and the tooltip
 * listeners of build().
 */

/** The tip, once per panel. */
export const TIP = '<div id="weeline-panel-tip" class="weeline-panel__tip" role="tooltip" x-show="helpOn" x-text="helpText" :style="{ left: helpX + \'px\', top: helpY + \'px\' }"></div>';

/**
 * Where a tip of `w` × `h` px goes for the box `r`: under it, centred (or from
 * its left edge, `align: 'left'`), kept 8px inside the window; above it when
 * the window has no room below (the last rows of a long list).
 */
export function placeTip( r, w, h, align = 'center' ) {
	const left = 'left' === align ? r.left - 8 : r.left + r.width / 2 - w / 2;
	const below = r.bottom + 6;
	const above = r.top - 6 - h;
	return {
		x: Math.round( Math.max( 8, Math.min( left, window.innerWidth - w - 8 ) ) ),
		y: Math.round( below + h > window.innerHeight - 8 && above >= 8 ? above : Math.max( 8, Math.min( below, window.innerHeight - h - 8 ) ) ),
	};
}

/**
 * The tip's size once it is shown. Asked right after `helpOn` turns true, the
 * tip may still be hidden (x-show applies a moment later) and measure 0 × 0,
 * which put it under the last rows, off screen: it is shown first.
 */
function sizeOf( tip ) {
	if ( ! tip.offsetWidth ) tip.style.removeProperty( 'display' );
	return [ tip.offsetWidth, tip.offsetHeight ];
}

/** The help state and methods, merged into the panel's component. */
export function tipMixin() {
	return {
		helpOn: false,
		helpText: '',
		helpX: 0,
		helpY: 0,

		showHelp( event, text ) {
			const r = event.currentTarget.getBoundingClientRect();
			this.helpText = text;
			this.helpX = Math.round( Math.max( 8, Math.min( r.left - 8, window.innerWidth - 248 ) ) );
			this.helpY = Math.round( r.bottom + 6 );
			this.helpOn = true;
			// Once its size is known: inside the window, above the row when there is no room below.
			this.$nextTick?.( () => {
				const tip = document.getElementById( 'weeline-panel-tip' );
				if ( ! tip ) return;
				const at = placeTip( r, ...sizeOf( tip ), 'left' );
				this.helpX = at.x;
				this.helpY = at.y;
			} );
		},
		hideHelp() {
			this.helpOn = false;
		},
	};
}

/**
 * Show a button's name in the panel's tip.
 *
 * @param {HTMLElement} root     The panel.
 * @param {() => Object} data    The panel's component.
 * @param {( fn: Function ) => void} nextTick
 */
export function watchTips( root, data, nextTick ) {
	let tipTimer = 0;
	const tipOf = ( el ) => {
		if ( el.hasAttribute( 'title' ) ) {
			const text = el.getAttribute( 'title' );
			el.removeAttribute( 'title' );
			if ( text ) el.dataset.weelineTip = text;
		}
		return el.dataset.weelineTip || '';
	};
	const showTip = ( el, delay ) => {
		clearTimeout( tipTimer );
		const text = tipOf( el );
		if ( ! text || el.closest( '.weeline-panel__help' ) ) return;
		// A button that shows its words already says it (ui.js ghost()).
		if ( el.querySelector( '.weeline-panel__ghost-text' )?.offsetWidth ) return;
		tipTimer = window.setTimeout( () => {
			const d = data();
			if ( ! d || ! el.isConnected || d.sel.open ) return;
			const r = el.getBoundingClientRect();
			d.helpText = text;
			d.helpX = Math.round( r.left );
			d.helpY = Math.round( r.bottom + 6 );
			d.helpOn = true;
			// Centred under what it names, once its size is known; never off
			// screen: above it when there is no room below.
			nextTick( () => {
				const tip = root.querySelector( '#weeline-panel-tip' );
				const at = placeTip( r, ...( tip ? sizeOf( tip ) : [ 0, 0 ] ) );
				d.helpX = at.x;
				d.helpY = at.y;
			} );
		}, delay );
	};
	const hideTip = () => {
		clearTimeout( tipTimer );
		const d = data();
		if ( d ) d.helpOn = false;
	};
	root.addEventListener( 'pointerover', ( event ) => {
		// A row's label cut short by its column: the whole of it in the tip.
		const label = event.target.closest?.( '.weeline-panel__label' );
		if ( label && root.contains( label ) && ! label.querySelector( '[title], [data-weeline-tip]' ) ) {
			if ( label.scrollWidth > label.clientWidth + 1 ) label.dataset.weelineTip = label.textContent.trim();
			else delete label.dataset.weelineTip;
		}
		const el = event.target.closest?.( '[title], [data-weeline-tip]' );
		if ( el && root.contains( el ) ) showTip( el, 450 );
	} );
	root.addEventListener( 'pointerout', ( event ) => {
		const el = event.target.closest?.( '[title], [data-weeline-tip]' );
		if ( el && ! el.contains( event.relatedTarget ) ) hideTip();
	} );
	root.addEventListener( 'focusin', ( event ) => {
		// Not for a focus the panel moved itself (a view opening): only a person's.
		if ( root.dataset.weelineQuietFocus ) return;
		const el = event.target.closest?.( '[title], [data-weeline-tip]' );
		if ( el && root.contains( el ) && el.matches( ':focus-visible' ) ) showTip( el, 250 );
	} );
	root.addEventListener( 'focusout', hideTip );
	root.addEventListener( 'pointerdown', hideTip );
}
