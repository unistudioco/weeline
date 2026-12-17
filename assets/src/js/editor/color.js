/**
 * The panel's colour picker: a shade square, a hue strip, a transparency
 * strip and the hex with its opacity, for a colour row (Then Loop's Shimmer
 * colour). Saved as a hex, or rgba() when the colour is see-through.
 *
 * Ported from ns-framework assets/src/js/motion-editor/index.js
 * (@62ac893): the colour helpers and picker. Elementor's Global Colors in a
 * colour row are Weeline Pro's (a row type it registers).
 */
import { __ } from '../lib/i18n.js';
import { t } from './ui.js';

/** { r, g, b, a } from a hex (3, 4, 6 or 8 digits) or rgb(a), or null. */
export function parseColor( text ) {
	const s = String( text || '' ).trim();
	let m = s.match( /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i );
	if ( m ) {
		let h = m[ 1 ];
		if ( h.length < 6 ) h = h.split( '' ).map( ( c ) => c + c ).join( '' );
		return {
			r: parseInt( h.slice( 0, 2 ), 16 ),
			g: parseInt( h.slice( 2, 4 ), 16 ),
			b: parseInt( h.slice( 4, 6 ), 16 ),
			a: 8 === h.length ? Math.round( parseInt( h.slice( 6, 8 ), 16 ) / 2.55 ) / 100 : 1,
		};
	}
	m = s.match( /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i );
	if ( m ) {
		const c = ( n ) => Math.max( 0, Math.min( 255, Math.round( Number( n ) ) ) );
		return { r: c( m[ 1 ] ), g: c( m[ 2 ] ), b: c( m[ 3 ] ), a: undefined === m[ 4 ] ? 1 : Math.max( 0, Math.min( 1, Number( m[ 4 ] ) ) ) };
	}
	return null;
}

export function toHex( c ) {
	return '#' + [ c.r, c.g, c.b ].map( ( n ) => Math.round( n ).toString( 16 ).padStart( 2, '0' ) ).join( '' );
}

/** As it is saved: a hex, or rgba() when it is see-through (kept as it was). */
export function colorString( c ) {
	return c.a < 1 ? `rgba(${ Math.round( c.r ) }, ${ Math.round( c.g ) }, ${ Math.round( c.b ) }, ${ c.a })` : toHex( c );
}

/** { h: 0–360, s: 0–1, v: 0–1 } */
function toHsv( c ) {
	const r = c.r / 255;
	const g = c.g / 255;
	const b = c.b / 255;
	const max = Math.max( r, g, b );
	const d = max - Math.min( r, g, b );
	let h = 0;
	if ( d ) {
		if ( max === r ) h = ( ( g - b ) / d ) % 6;
		else if ( max === g ) h = ( b - r ) / d + 2;
		else h = ( r - g ) / d + 4;
		h = ( h * 60 + 360 ) % 360;
	}
	return { h, s: max ? d / max : 0, v: max };
}

function fromHsv( { h, s, v } ) {
	const f = ( n ) => {
		const k = ( n + h / 60 ) % 6;
		return Math.round( ( v - v * s * Math.max( 0, Math.min( k, 4 - k, 1 ) ) ) * 255 );
	};
	return { r: f( 5 ), g: f( 3 ), b: f( 1 ), a: 1 };
}

/** The picker, once per panel. */
export function PICKER() {
	return `
	<div class="weeline-panel__picker" role="dialog" aria-label="${ t( __( 'Custom', 'weeline' ) ) }" x-show="picker.open" :style="{ left: picker.x + 'px', top: picker.y + 'px' }">
		<div class="weeline-panel__sv" role="slider" tabindex="0" aria-label="${ t( __( 'Shade', 'weeline' ) ) }" :aria-valuetext="picker.hex" :style="'background-color:' + pickHue()" @pointerdown="pickDown( $event, 'sv' )" @keydown="pickKey( $event, 'sv' )"><i :style="'left:' + ( picker.s * 100 ) + '%;top:' + ( ( 1 - picker.v ) * 100 ) + '%;background:' + picker.hex"></i></div>
		<div class="weeline-panel__hue" role="slider" tabindex="0" aria-label="${ t( __( 'Hue', 'weeline' ) ) }" aria-valuemin="0" aria-valuemax="360" :aria-valuenow="Math.round( picker.h )" @pointerdown="pickDown( $event, 'hue' )" @keydown="pickKey( $event, 'hue' )"><i :style="'left:' + ( picker.h / 3.6 ) + '%;background:' + pickHue()"></i></div>
		<div class="weeline-panel__alpha" role="slider" tabindex="0" aria-label="${ t( __( 'Opacity', 'weeline' ) ) }" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round( picker.a * 100 )" :aria-valuetext="Math.round( picker.a * 100 ) + '%'" :style="'--pick-solid:' + picker.hex" @pointerdown="pickDown( $event, 'alpha' )" @keydown="pickKey( $event, 'alpha' )"><i :style="'left:' + ( picker.a * 100 ) + '%'"></i></div>
		<div class="weeline-panel__pick-row">
			<i class="weeline-panel__swatch" :style="'--pick:' + pickValue"></i>
			<label class="weeline-panel__fld weeline-panel__fld--input"><input type="text" spellcheck="false" aria-label="${ t( __( 'Hex', 'weeline' ) ) }" :value="picker.hex" @change="pickHex( $event.target.value )" @keydown.enter="pickHex( $event.target.value )" @keydown.escape.stop.prevent="closeColor()"></label>
			<label class="weeline-panel__fld weeline-panel__fld--input weeline-panel__pick-alpha"><input type="text" inputmode="numeric" aria-label="${ t( __( 'Opacity', 'weeline' ) ) }" :value="Math.round( picker.a * 100 )" @change="pickAlpha( $event.target.value )" @keydown.enter="pickAlpha( $event.target.value )" @keydown.escape.stop.prevent="closeColor()"><span class="weeline-panel__unit">%</span></label>
		</div>
	</div>`;
}

/**
 * The picker's state and methods, merged into the panel's component.
 *
 * @param {{ root: () => HTMLElement|null, nextTick: ( fn: Function ) => void }} env
 */
export function colorMixin( env ) {
	return {
		picker: { open: false, x: 0, y: 0, h: 0, s: 0, v: 0, a: 1, hex: '#000000', set: null, anchor: null, drag: '' },

		/** The colour a value paints (a row type with Global Colors overrides this). */
		swatchOf( value ) {
			return String( value || '' );
		},
		/** Typed into a colour field: a colour, or '' (none). */
		colorText( text ) {
			const c = parseColor( String( text || '' ).trim() );
			return c ? colorString( c ) : '';
		},
		openColor( event, value, set ) {
			const anchor = event.currentTarget;
			if ( this.picker.open && this.picker.anchor === anchor ) {
				this.closeColor();
				return;
			}
			const c = parseColor( this.swatchOf( value ) ) || { r: 0, g: 0, b: 0, a: 1 };
			const hsv = toHsv( c );
			const r = anchor.getBoundingClientRect();
			const height = 220;
			const up = window.innerHeight - r.bottom - 8 < height && r.top > height;
			this.closeSelect( false );
			this.hideHelp();
			this.picker = {
				open: true,
				x: Math.round( Math.max( 8, Math.min( r.left, window.innerWidth - 200 - 8 ) ) ),
				y: Math.round( up ? r.top - height - 4 : r.bottom + 4 ),
				h: hsv.h,
				s: hsv.s,
				v: hsv.v,
				a: c.a,
				hex: toHex( c ),
				start: colorString( c ),
				set,
				anchor,
				drag: '',
			};
			anchor.setAttribute( 'aria-expanded', 'true' );
			env.nextTick( () => env.root()?.querySelector( '.weeline-panel__sv' )?.focus( { preventScroll: true } ) );
		},
		closeColor( focusBack = true ) {
			const anchor = this.picker.anchor;
			this.picker.open = false;
			this.picker.anchor = null;
			anchor?.setAttribute( 'aria-expanded', 'false' );
			if ( focusBack && anchor?.isConnected ) anchor.focus( { preventScroll: true } );
		},
		/** The picker's colour now, as it is saved. */
		get pickValue() {
			return colorString( Object.assign( fromHsv( this.picker ), { a: this.picker.a } ) );
		},
		pickHue() {
			return 'hsl(' + Math.round( this.picker.h ) + ', 100%, 50%)';
		},
		/** Saved when a drag ends or a key moves it, not at every pointer move. */
		pickCommit() {
			const value = this.pickValue;
			this.picker.hex = toHex( fromHsv( this.picker ) );
			if ( value !== this.picker.start && this.picker.set ) {
				this.picker.start = value;
				this.picker.set( value );
			}
		},
		pickDown( event, part ) {
			const box = event.currentTarget;
			box.setPointerCapture?.( event.pointerId );
			this.picker.drag = part;
			const move = ( e ) => {
				const r = box.getBoundingClientRect();
				const fx = Math.max( 0, Math.min( 1, ( e.clientX - r.left ) / r.width ) );
				const fy = Math.max( 0, Math.min( 1, ( e.clientY - r.top ) / r.height ) );
				if ( 'hue' === part ) {
					this.picker.h = fx * 360;
				} else if ( 'alpha' === part ) {
					this.picker.a = Math.round( fx * 100 ) / 100;
				} else {
					this.picker.s = fx;
					this.picker.v = 1 - fy;
				}
				this.picker.hex = toHex( fromHsv( this.picker ) );
			};
			const up = () => {
				box.removeEventListener( 'pointermove', move );
				box.removeEventListener( 'pointerup', up );
				box.removeEventListener( 'pointercancel', up );
				this.picker.drag = '';
				this.pickCommit();
			};
			move( event );
			box.addEventListener( 'pointermove', move );
			box.addEventListener( 'pointerup', up );
			box.addEventListener( 'pointercancel', up );
			box.focus( { preventScroll: true } );
			event.preventDefault();
		},
		/** Arrows move the point (Shift: ten times as far); Escape closes the picker. */
		pickKey( event, part ) {
			const step = event.shiftKey ? 10 : 1;
			const dx = { ArrowLeft: -1, ArrowRight: 1 }[ event.key ] || 0;
			const dy = { ArrowUp: -1, ArrowDown: 1 }[ event.key ] || 0;
			if ( 'Escape' === event.key ) {
				event.preventDefault();
				event.stopPropagation();
				this.closeColor();
				return;
			}
			if ( ! dx && ! dy ) return;
			event.preventDefault();
			if ( 'hue' === part ) {
				this.picker.h = Math.max( 0, Math.min( 360, this.picker.h + ( dx || -dy ) * step ) );
			} else if ( 'alpha' === part ) {
				this.picker.a = Math.max( 0, Math.min( 100, Math.round( this.picker.a * 100 ) + ( dx || -dy ) * step ) ) / 100;
			} else {
				this.picker.s = Math.max( 0, Math.min( 1, this.picker.s + dx * step / 100 ) );
				this.picker.v = Math.max( 0, Math.min( 1, this.picker.v - dy * step / 100 ) );
			}
			this.pickCommit();
		},
		pickHex( text ) {
			const c = parseColor( String( text || '' ).trim() );
			if ( ! c ) {
				this.picker.hex = toHex( fromHsv( this.picker ) );
				return;
			}
			// A plain hex keeps the opacity set; one with its own (#rrggbbaa, rgba) brings it.
			const own = /^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/i.test( String( text ).trim() ) || /^rgba/i.test( String( text ).trim() );
			Object.assign( this.picker, toHsv( c ), own ? { a: c.a } : {} );
			this.pickCommit();
		},
		/** The opacity typed, in %. */
		pickAlpha( text ) {
			const n = Number( String( text || '' ).replace( '%', '' ).replace( ',', '.' ) );
			if ( Number.isFinite( n ) ) this.picker.a = Math.max( 0, Math.min( 100, Math.round( n ) ) ) / 100;
			this.pickCommit();
		},
	};
}
