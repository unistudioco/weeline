/**
 * The easing view: an effect's easing by name, with a picture of the curve
 * it plays and a square that rides it in the effect's Time.
 *
 * Tabs: Instant (no easing: Time 0), Ease (the named curves), Spring (the
 * named springs). The picture is read-only (D-38): editing a curve, and an
 * easing that is its own data (a clip's, a keyframe's), are Weeline Pro's,
 * through registry.js registerEase() and an 'ease' section.
 *
 * Ported from ns-framework assets/src/js/motion-editor/index.js
 * (@62ac893): the `ease` view and its methods, less the Bezier field, the
 * handles and Mirror.
 */
import { __ } from '../../lib/i18n.js';
import { controlsOf, get, visible, write } from '../elementor.js';
import { rows } from '../fields.js';
import { cssOf, pathOf, sample, toGraph } from '../curves.js';
import { easeFor, sectionsAt } from '../registry.js';
import { MIXED } from '../many.js';
import { SELECT, FIELD, q, t } from '../ui.js';

const GRAPH = { w: 293, h: 220 };
const isSpring = ( v ) => /^spring-/.test( String( v || '' ) );

/** The view's markup. */
export function EASE_VIEW( { back, close } ) {
	const ease = t( __( 'Ease', 'weeline' ) );
	const spring = t( __( 'Spring', 'weeline' ) );
	return `
	<template x-if="view === 'ease'"><div class="weeline-panel__view">
		<div class="weeline-panel__head weeline-panel__head--sub">
			${ back( 'go( easeFrom )', t( __( 'Back', 'weeline' ) ) ) }
			<span class="weeline-panel__title weeline-panel__title--center">${ t( __( 'Easing', 'weeline' ) ) }</span>
			${ close }
		</div>
		<div class="weeline-panel__body"><div class="weeline-panel__ease">
			<div class="weeline-panel__tabs" role="tablist" aria-label="${ t( __( 'Easing kind', 'weeline' ) ) }">
				<template x-if="easeTiming.time"><button type="button" role="tab" :aria-selected="easeTab === 'instant'" :class="{ 'is-on': easeTab === 'instant' }" @click="setInstant()">${ t( __( 'Instant', 'weeline' ) ) }</button></template>
				<button type="button" role="tab" :aria-selected="easeTab === 'curve'" :class="{ 'is-on': easeTab === 'curve' }" @click="setTab( 'curve' )">${ ease }</button>
				<template x-if="springOptions.length"><button type="button" role="tab" :aria-selected="easeTab === 'spring'" :class="{ 'is-on': easeTab === 'spring' }" @click="setTab( 'spring' )">${ spring }</button></template>
			</div>
			<div class="weeline-panel__graph" :class="{ 'is-instant': easeTab === 'instant' }">
				<svg viewBox="0 0 ${ GRAPH.w } ${ GRAPH.h }" width="${ GRAPH.w }" height="${ GRAPH.h }" aria-hidden="true">
					<path class="weeline-panel__graph-curve" :d="easeTab === 'instant' ? easeStep : easePath"></path>
					<circle class="weeline-panel__graph-end" r="6" :cx="easePt( 0, 0 )[0]" :cy="easePt( 0, 0 )[1]"></circle>
					<circle class="weeline-panel__graph-end" r="6" :cx="easePt( 1, 1 )[0]" :cy="easePt( 1, 1 )[1]"></circle>
				</svg>
			</div>
			<template x-if="easeTab === 'curve'"><div class="weeline-panel__ease-rows">
				<div class="weeline-panel__row weeline-panel__row--ease">
					<span class="weeline-panel__label">${ ease }</span>
					<div class="weeline-panel__ctl">${ SELECT( 'easeCurves', 'easeValue', 'setEase( v )', q( __( 'Ease', 'weeline' ) ) ) }</div>
				</div>
			</div></template>
			<template x-if="easeTab === 'spring'"><div class="weeline-panel__ease-rows">
				<div class="weeline-panel__row weeline-panel__row--ease">
					<span class="weeline-panel__label">${ spring }</span>
					<div class="weeline-panel__ctl">${ SELECT( 'springOptions', 'easeValue', 'setEase( v )', q( __( 'Spring', 'weeline' ) ) ) }</div>
				</div>
			</div></template>
			${ sectionsAt( 'ease' ).map( ( s ) => s.template || '' ).join( '' ) }
			<div class="weeline-panel__ease-rows">
				<template x-for="r in easeTimingRows" :key="r.name">
					<div class="weeline-panel__row weeline-panel__row--ease">
						<span class="weeline-panel__label" x-text="r.label"></span>
						${ FIELD() }
					</div>
				</template>
				<div class="weeline-panel__row weeline-panel__row--ease">
					<span class="weeline-panel__label">${ t( __( 'Preview', 'weeline' ) ) }</span>
					<div class="weeline-panel__ctl"><button type="button" class="weeline-panel__ride" @click="ride()" aria-label="${ t( __( 'Preview the easing', 'weeline' ) ) }"><i></i></button></div>
				</div>
			</div>
		</div></div>
	</div></template>`;
}

/**
 * The view's state and methods, merged into the panel's component.
 *
 * @param {{ root: () => HTMLElement|null, nextTick: ( fn: Function ) => void, selected: () => Object|null }} env
 */
export function easeMixin( env ) {
	const c = () => env.selected();
	return {
		ease: null,
		easeFrom: 'edit',
		easeTab: 'curve',

		/** Open the easing of a setting, or `owner:ease` for one registered with registerEase(). */
		openEase( name ) {
			const owner = String( name || '' ).replace( /:ease$/, '' );
			this.easeFrom = this.view;
			if ( owner !== name && easeFor( owner ) ) {
				this.ease = owner;
				this.easeTab = isSpring( this.easeValue ) ? 'spring' : 'curve';
				this.go( 'ease' );
				return;
			}
			this.ease = name;
			const time = this.easeTiming.time;
			this.easeTab = time && 0 === Number( get( c(), time ) ) ? 'instant' : ( isSpring( get( c(), name ) ) ? 'spring' : 'curve' );
			this.go( 'ease' );
		},
		/** The registered owner of an easing that is its own data, or null for a setting's. */
		get easeOwner() {
			return easeFor( this.ease );
		},
		get easeValue() {
			this.rev; // eslint-disable-line no-unused-expressions
			const own = this.easeOwner;
			if ( own ) return own.value?.( c() ) || 'smooth';
			// Several elements with an easing each: no one value to show (many.js).
			const all = new Set( this.group().map( ( x ) => String( get( x, this.ease ) ?? '' ) ) );
			return all.size > 1 ? MIXED : get( c(), this.ease ) ?? '';
		},
		get easeOptions() {
			const own = this.easeOwner;
			const r = rows( c(), [ own ? 'weeline_ease' : this.ease ] )[ 0 ];
			const options = r ? r.options : [];
			// Its own easing has no "default".
			return own ? ( own.options ? own.options( options ) : options.filter( ( [ v ] ) => '' !== v ) ) : options;
		},
		/** The Ease tab's list: everything but the springs (the Spring tab has those). */
		get easeCurves() {
			return this.easeOptions.filter( ( [ v ] ) => ! isSpring( v ) );
		},
		/** The Spring tab's list, by their short names. */
		get springOptions() {
			return this.easeOptions.filter( ( [ v ] ) => isSpring( v ) ).map( ( [ v, l ] ) => [ v, String( l ).replace( /^[^:]*:\s*/, '' ) ] );
		},
		/**
		 * The effect's own Time and Delay: the duration and delay beside this
		 * easing (weeline_ease → weeline_duration, weeline_interaction_ease →
		 * weeline_interaction_duration…), when they exist and show.
		 */
		get easeTiming() {
			this.rev; // eslint-disable-line no-unused-expressions
			if ( this.easeOwner ) return { time: '', delay: '' };
			const base = String( this.ease || '' ).replace( /_eas(e|ing)$/, '' );
			const pick = ( n ) => ( controlsOf( c() )[ n ] && visible( c(), n ) ? n : '' );
			return { time: pick( base + '_duration' ), delay: pick( base + '_delay' ) };
		},
		get easeTimingRows() {
			this.rev; // eslint-disable-line no-unused-expressions
			const own = this.easeOwner;
			if ( own ) return own.rows ? own.rows( c() ) : [];
			const timing = this.easeTiming;
			const names = [ timing.time, timing.delay ].filter( Boolean );
			// Time and Delay, each with a track (a number control has none of its own).
			return rows( c(), names ).map( ( r ) => Object.assign( r, {
				label: r.name === timing.time ? __( 'Time', 'weeline' ) : __( 'Delay', 'weeline' ),
				track: true,
				min: r.min ?? 0,
				max: r.max ?? ( 'ms' === r.unit ? 3000 : 3 ),
				step: 'any' === r.step || ! r.step ? ( 'ms' === r.unit ? 10 : 0.05 ) : r.step,
			} ) );
		},
		/** The curve as CSS: a named easing's, or what an extension draws for a value it added. */
		get easeCss() {
			this.rev; // eslint-disable-line no-unused-expressions
			// Mixed: the first one's curve.
			const value = MIXED === this.easeValue ? get( c(), this.ease ) ?? '' : this.easeValue;
			const own = this.easeOwner;
			const drawn = own ? own.css?.( c(), value ) : easeFor( '*' )?.css?.( c(), this.ease, value );
			return drawn || cssOf( value );
		},
		get easePath() {
			return pathOf( sample( this.easeCss ), GRAPH.w, GRAPH.h );
		},
		/** Instant: no curve, a jump at the start. */
		get easeStep() {
			return pathOf( [ [ 0, 0 ], [ 0, 1 ], [ 1, 1 ] ], GRAPH.w, GRAPH.h );
		},
		easePt( x, y ) {
			return toGraph( x, y, GRAPH.w, GRAPH.h );
		},
		/** Back from Instant: the effect's own duration again. */
		restoreTime( values ) {
			const time = this.easeTiming.time;
			if ( time && 0 === Number( get( c(), time ) ) ) {
				const d = controlsOf( c() )[ time ]?.default;
				values[ time ] = Number( d ) > 0 ? d : ( /\(ms\)/.test( controlsOf( c() )[ time ]?.label || '' ) ? 400 : 0.6 );
			}
			return values;
		},
		setTab( tab ) {
			const value = this.easeValue;
			const springs = this.springOptions;
			const own = this.easeOwner;
			if ( own ) {
				if ( 'spring' === tab && ! isSpring( value ) && springs.length ) own.set?.( c(), 'ease', springs[ 0 ][ 0 ] );
				if ( 'curve' === tab && isSpring( value ) ) own.set?.( c(), 'ease', 'smooth' );
				this.easeTab = tab;
				this.ride();
				return;
			}
			const values = this.restoreTime( {} );
			if ( 'spring' === tab && ! isSpring( value ) && springs.length ) values[ this.ease ] = springs[ 0 ][ 0 ];
			if ( 'curve' === tab && isSpring( value ) ) values[ this.ease ] = controlsOf( c() )[ this.ease ]?.default ?? '';
			if ( Object.keys( values ).length ) this.forAll( () => write( c(), values ) );
			this.easeTab = tab;
			this.ride();
			this.showEdit();
		},
		setInstant() {
			const time = this.easeTiming.time;
			if ( ! time ) return;
			this.forAll( () => write( c(), { [ time ]: 0 } ) );
			this.easeTab = 'instant';
			this.ride();
			this.showEdit();
		},
		setEase( value ) {
			const own = this.easeOwner;
			if ( own ) {
				own.set?.( c(), 'ease', value );
				this.easeTab = isSpring( value ) ? 'spring' : 'curve';
				this.ride();
				return;
			}
			this.forAll( () => write( c(), this.restoreTime( { [ this.ease ]: value } ) ) );
			// Drawn again now, not on the settings' next frame.
			this.rev++;
			this.easeTab = isSpring( value ) ? 'spring' : 'curve';
			this.ride();
			this.showEdit();
		},
		/**
		 * The Preview bar: the square rides the easing from start to end, in
		 * the effect's Time. Its path is the curve itself, sampled (springs,
		 * bounces and overshoot included), so what it does is what the curve
		 * says; a quarter of the bar is kept free at each end for overshoot.
		 */
		ride() {
			env.nextTick( () => {
				const bar = env.root()?.querySelector( '.weeline-panel__ride' );
				const square = bar?.querySelector( 'i' );
				if ( ! bar || ! square || ! square.animate ) return;
				const reduce = window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
				const span = bar.clientWidth - square.offsetWidth - 8;
				// From where the square rests (panel.css: the 0 tick, a sixth of the run in).
				const at = ( y ) => span * ( ( Math.min( 1.25, Math.max( -0.25, y ) ) + 0.25 ) / 1.5 - 1 / 6 );
				const points = 'instant' === this.easeTab ? [ [ 0, 1 ], [ 1, 1 ] ] : sample( this.easeCss, 60 );
				square.getAnimations().forEach( ( a ) => a.cancel() );
				if ( reduce ) {
					square.style.transform = `translateX(${ at( 1 ) }px)`;
					return;
				}
				// The Web Animations API on the panel's own square (editor UI, not page
				// motion: the motion kit is for the page).
				square.animate(
					points.map( ( [ x, y ] ) => ( { offset: Math.min( 1, Math.max( 0, x ) ), transform: `translateX(${ at( y ) }px)` } ) ),
					{ duration: Math.max( 1, this.rideSeconds * 1000 ), easing: 'linear', fill: 'forwards' }
				);
			} );
		},
		get rideSeconds() {
			const own = this.easeOwner;
			if ( own ) return Math.min( 4, Math.max( 0.05, Number( own.duration?.( c() ) ) || 0.6 ) );
			const time = this.easeTiming.time;
			if ( 'instant' === this.easeTab ) return 0;
			let seconds = time ? Number( get( c(), time ) ) : 0.6;
			if ( ! Number.isFinite( seconds ) || seconds <= 0 ) seconds = 0.6;
			if ( time && /\(ms\)/.test( controlsOf( c() )[ time ]?.label || '' ) ) seconds /= 1000;
			return Math.min( 4, seconds );
		},
	};
}
