/**
 * The Motion panel's markup helpers: buttons, its own select, the row of a
 * setting. Each view's template is a string of Alpine markup built from
 * these; Weeline Pro's views use the same ones (`weeline.panel.ui`),
 * so they look and behave like the panel's own.
 *
 * Words go into markup through `t()` (text, attribute values) or `q()` (a
 * string literal inside an Alpine expression), never raw: a translation
 * may hold quotes.
 *
 * Ported from ns-framework assets/src/js/motion-editor/index.js
 * (@62ac893): btn(), CARET, SELECT(), the FIELD and ROWS templates. The
 * device, media, icon, keyframes and colour-with-Global-Colors rows are
 * Weeline Pro's (registry.js registerField).
 */
import { __ } from '../lib/i18n.js';
import { icon } from './icons.js';
import { fieldTemplates } from './registry.js';

/** HTML-escaped text. */
export const esc = ( s ) => String( s ?? '' ).replace( /[&<>"']/g, ( c ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ c ] ) );

/** Words for markup: text or an attribute value. */
export const t = esc;

/** Words as a string literal inside an Alpine expression (in an attribute). */
export const q = ( s ) => esc( JSON.stringify( String( s ?? '' ) ) );

/**
 * An icon button.
 *
 * @param {string} name  The icon.
 * @param {string} label Its accessible name (already escaped), or '' when `attrs` binds one.
 * @param {string} [attrs] More attributes (Alpine).
 * @param {string} [cls]   More classes.
 */
export function btn( name, label, attrs = '', cls = '' ) {
	const named = label ? `aria-label="${ label }" title="${ label }"` : '';
	return `<button type="button" class="weeline-panel__btn ${ cls }" ${ named } ${ attrs }>${ icon( name ) }</button>`;
}

/**
 * A footer button with an icon and its words. When the footer has no room for
 * the words (a narrow panel) only the icon shows, and the words become its
 * tip (panel.css hides `.weeline-panel__ghost-text`; tooltip.js shows the tip
 * only while they are hidden).
 *
 * @param {string} name  Icon name.
 * @param {string} label Escaped words.
 * @param {string} attrs Extra attributes (Alpine bindings).
 */
export function ghost( name, label, attrs = '' ) {
	return `<button type="button" class="weeline-panel__ghost" aria-label="${ label }" title="${ label }" ${ attrs }>${ icon( name, 14 ) }<span class="weeline-panel__ghost-text">${ label }</span></button>`;
}

/**
 * The Pro marker (D-59): a small gradient crown, drawn by CSS (.weeline-panel__pro)
 * and named "Pro" for assistive technology and for the panel's tip. Text is
 * never part of it.
 */
export const PRO_MARK = () => {
	const name = t( __( 'Pro', 'weeline' ) );
	return `<span class="weeline-panel__pro" role="img" aria-label="${ name }" title="${ name }"></span>`;
};

/**
 * The "Soon" marker, for the one Pro entry that does not exist yet: quiet
 * text where the others show the crown, named "Coming soon to Weeline Pro"
 * for assistive technology and for the panel's tip (the visible word is part
 * of that name).
 */
export const SOON_MARK = () => {
	const name = t( __( 'Coming soon to Weeline Pro', 'weeline' ) );
	return `<span class="weeline-panel__soon" role="img" aria-label="${ name }" title="${ name }">${ t( __( 'Soon', 'weeline' ) ) }</span>`;
};

export const CARET = '<svg class="weeline-panel__caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * A select: a button that opens the panel's own listbox (openSelect()),
 * not the browser's. Its arguments are Alpine expressions.
 *
 * @param {string} list  The options, as [ value, label ] pairs.
 * @param {string} value The current value.
 * @param {string} pick  What runs with the picked value `v`.
 * @param {string} label Its accessible name.
 * @param {string} [cls] More classes.
 */
export function SELECT( list, value, pick, label, cls = '' ) {
	const opens = `openSelect( $event, ${ list }, ${ value }, ( v, el ) => { ${ pick } } )`;
	return `<button type="button" class="weeline-panel__fld weeline-panel__select ${ cls }" aria-haspopup="listbox" :aria-label="${ label }" @click="${ opens }" @keydown.down.prevent="${ opens }" @keydown.up.prevent="${ opens }"><span class="weeline-panel__select-text" x-text="optionLabel( ${ list }, ${ value } )"></span>${ CARET }</button>`;
}

/** A row's control, by its type (one template; Alpine picks the branch). */
export function FIELD() {
	const repeats = [
		[ 'off', 'none', t( __( 'Off', 'weeline' ) ) ],
		[ 'loop', 'loop', t( __( 'Loop', 'weeline' ) ) ],
		[ 'alternate', 'alternate', t( __( 'Alternate', 'weeline' ) ) ],
	];
	return `
	<template x-if="( r.type === 'select' && ! r.anim ) || r.type === 'ease'">
		<div class="weeline-panel__ctl">
			${ SELECT( 'r.options', 'r.value', 'set( r, v )', 'r.label' ) }
			<template x-if="r.type === 'ease'">${ btn( 'wave-sine', t( __( 'See the curve', 'weeline' ) ), '@click="openEase( r.name )"', 'weeline-panel__btn--box' ) }</template>
		</div>
	</template>
	<template x-if="r.type === 'choose'">
		<div class="weeline-panel__ctl"><div class="weeline-panel__seg" role="group" :aria-label="r.label">
			<template x-for="o in r.options" :key="o[0]">
				<button type="button" :class="{ 'is-on': String( r.value ) === String( o[0] ) }" :aria-pressed="String( r.value ) === String( o[0] )" :aria-label="o[1]" :title="o[1]" @click="set( r, r.toggle && String( r.value ) === String( o[0] ) ? '' : o[0] )" x-html="r.icons ? ico( r.icons[ o[0] ] ) : txt( o[1] )"></button>
			</template>
		</div></div>
	</template>
	<template x-if="r.type === 'number'">
		<div class="weeline-panel__ctl">
			<label class="weeline-panel__fld weeline-panel__fld--input" :class="{ 'weeline-panel__fld--short': r.track }"><input type="text" inputmode="decimal" :aria-label="r.label" :value="r.number ?? ''" :placeholder="r.placeholder || ''" @change="setNumber( r, $event.target.value ); followText( $event.target )" @keydown.enter="$event.target.blur()" @keydown.up.prevent="nudge( r, 1, $event )" @keydown.down.prevent="nudge( r, -1, $event )"><span class="weeline-panel__unit" x-text="r.unit"></span></label>
			<template x-if="r.track">
				<input class="weeline-panel__range" type="range" :min="r.min ?? 0" :max="r.max ?? 100" :step="r.step === 'any' ? 0.01 : r.step" :value="'' === r.number || null == r.number ? ( r.rest ?? ( '' !== ( r.placeholder ?? '' ) && isFinite( r.placeholder ) ? r.placeholder : null ) ?? r.min ?? 0 ) : r.number" :aria-label="r.label" @input="follow( $event.target )" @change="setNumber( r, $event.target.value )">
			</template>
		</div>
	</template>
	<template x-if="r.type === 'pair'">
		<div class="weeline-panel__ctl">
			<label class="weeline-panel__fld weeline-panel__fld--input"><input type="text" inputmode="decimal" :aria-label="r.a.label" :value="r.a.number ?? ''" :placeholder="r.a.placeholder || ''" @change="setNumber( r.a, $event.target.value )" @keydown.enter="$event.target.blur()"><span class="weeline-panel__unit">X</span></label>
			<label class="weeline-panel__fld weeline-panel__fld--input"><input type="text" inputmode="decimal" :aria-label="r.b.label" :value="r.b.number ?? ''" :placeholder="r.b.placeholder || ''" @change="setNumber( r.b, $event.target.value )" @keydown.enter="$event.target.blur()"><span class="weeline-panel__unit">Y</span></label>
		</div>
	</template>
	<template x-if="r.type === 'select' && r.anim">
		<div class="weeline-panel__ctl">
			<button type="button" class="weeline-panel__fld weeline-panel__select weeline-panel__select--tile" aria-haspopup="listbox" :aria-label="r.label" @click="openSelect( $event, r.options, r.value, ( v ) => { set( r, v ) }, { search: true } )" @keydown.down.prevent="openSelect( $event, r.options, r.value, ( v ) => { set( r, v ) }, { search: true } )">
				<template x-if="tileOfValue( r )"><i class="weeline-panel__tile weeline-panel__tile--sm" aria-hidden="true"><b :style="tileOfValue( r )"></b></i></template>
				<span class="weeline-panel__select-text" x-text="optionLabel( r.options, r.value )"></span>${ CARET }
			</button>
		</div>
	</template>
	<template x-if="r.type === 'switch'">
		<div class="weeline-panel__ctl weeline-panel__ctl--end"><button type="button" class="weeline-panel__switch" role="switch" :aria-checked="r.mixed ? 'mixed' : r.on" :aria-label="r.label" @click="set( r, r.on ? '' : r.yes )"><i></i></button></div>
	</template>
	<template x-if="r.type === 'text'">
		<div class="weeline-panel__ctl"><label class="weeline-panel__fld weeline-panel__fld--input"><input type="text" :aria-label="r.label" :value="r.value ?? ''" :placeholder="r.placeholder || ''" @change="set( r, $event.target.value )" @keydown.enter="$event.target.blur()"></label></div>
	</template>
	<template x-if="r.type === 'color'">
		<div class="weeline-panel__ctl"><div class="weeline-panel__color">
			<button type="button" class="weeline-panel__swatch" :class="{ 'is-own': ! r.value }" :style="r.value ? 'background:' + swatchOf( r.value ) : ''" aria-haspopup="dialog" :aria-label="r.label" @click="openColor( $event, r.value, ( v ) => { set( r, v ) } )"></button>
			<label class="weeline-panel__fld weeline-panel__fld--input"><input type="text" spellcheck="false" :aria-label="r.label" :value="r.value || ''" :placeholder="r.mixed ? r.placeholder : ${ q( __( 'None', 'weeline' ) ) }" @change="set( r, colorText( $event.target.value ) )" @keydown.enter="$event.target.blur()"></label>
		</div>
			<template x-if="r.clearable && r.value">${ btn( 'x', t( __( 'Clear', 'weeline' ) ), '@click="set( r, \'\' )"' ) }</template></div>
	</template>
	<template x-if="r.type === 'popover'">
		<div class="weeline-panel__ctl weeline-panel__ctl--end">
			${ btn( 'customize', '', ':aria-label="r.label" :title="r.label" @click="openPop( r )"', 'weeline-panel__btn--box' ) }
			<template x-if="r.on">${ btn( 'reset', t( __( 'Reset', 'weeline' ) ), '@click="resetPop( r )"' ) }</template>
		</div>
	</template>
	<template x-if="r.type === 'repeat'">
		<div class="weeline-panel__ctl"><div class="weeline-panel__seg weeline-panel__seg--icons" role="group" aria-label="${ t( __( 'Repeat', 'weeline' ) ) }">
			${ repeats.map( ( [ v, ic, l ] ) => `<button type="button" :class="{ 'is-on': repeatMode === '${ v }' }" :aria-pressed="repeatMode === '${ v }'" aria-label="${ l }" title="${ l }" @click="setRepeat( '${ v }' )">${ icon( ic, 14 ) }</button>` ).join( '' ) }
		</div></div>
	</template>
	<template x-if="r.type === 'getpro'">
		<div class="weeline-panel__ctl weeline-panel__getpro"><p x-text="r.text"></p><a class="weeline-panel__teaser-link" :href="r.url" target="_blank" rel="noopener noreferrer">${ t( __( 'Get Pro', 'weeline' ) ) }</a></div>
	</template>
	<template x-if="r.type === 'media'">
		<div class="weeline-panel__media">
			<template x-if="! r.url">
				<button type="button" class="weeline-panel__media-file weeline-panel__media-file--empty" @click="pickMedia( r )">
					<span class="weeline-panel__media-thumb">${ icon( 'add', 16 ) }</span>
					<span class="weeline-panel__media-name" x-text="r.mixed ? ${ q( __( 'Mixed', 'weeline' ) ) } : r.kinds.includes( 'video' ) && ! r.kinds.includes( 'image' ) ? ${ q( __( 'Choose a video', 'weeline' ) ) } : ${ q( __( 'Choose an image', 'weeline' ) ) }"></span>
				</button>
			</template>
			<template x-if="r.url">
				<div class="weeline-panel__media-file">
					<span class="weeline-panel__media-thumb" :class="{ 'is-video': r.video }">
						<template x-if="! r.video"><img :src="r.url" alt=""></template>
						<template x-if="r.video"><video :src="r.url" muted playsinline preload="metadata"></video></template>
					</span>
					<span class="weeline-panel__media-name" x-text="r.file" :title="r.file"></span>
					<span class="weeline-panel__media-tools">
						${ btn( 'edit', t( __( 'Replace', 'weeline' ) ), '@click="pickMedia( r )"' ) }
						${ btn( 'x', t( __( 'Remove', 'weeline' ) ), '@click="clearMedia( r )"' ) }
					</span>
				</div>
			</template>
		</div>
	</template>
	<template x-if="r.type === 'panel'">
		<div class="weeline-panel__ctl"><button type="button" class="weeline-panel__fld weeline-panel__fld--link" @click="inPanel( r.name )"><span>${ t( __( 'Edit in the panel', 'weeline' ) ) }</span>${ icon( 'edit', 14 ) }</button></div>
	</template>
	${ fieldTemplates().map( ( f ) => `<template x-if="r.type === ${ q( f.type ) }">${ f.template }</template>` ).join( '\n' ) }`;
}

/**
 * Rows for a list of row objects (fields.js rows()).
 *
 * @param {string} source An Alpine expression giving the rows.
 */
export function ROWS( source ) {
	return `
	<template x-for="r in ${ source }" :key="r.name">
		<div class="weeline-panel__row" :class="{ 'weeline-panel__row--pair': r.type === 'pair', 'weeline-panel__row--block': !! r.block }">
			<span class="weeline-panel__label"><span x-text="r.label"></span><template x-if="r.help"><button type="button" class="weeline-panel__help" :aria-label="${ q( __( 'About', 'weeline' ) + ' ' ) } + r.label" aria-describedby="weeline-panel-tip" @mouseenter="showHelp( $event, r.help )" @mouseleave="hideHelp()" @focus="showHelp( $event, r.help )" @blur="hideHelp()">?</button></template></span>
			${ FIELD() }
		</div>
	</template>`;
}

/** What `weeline.panel.ui` publishes. */
export const ui = { esc, t, q, btn, icon, CARET, select: SELECT, rows: ROWS, field: FIELD };
