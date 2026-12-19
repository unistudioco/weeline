/**
 * The settings screen's markup, for Alpine (admin.js) to run: the header and
 * the cards, in classes scoped under `.weeline-admin` (css/admin.css). The cards,
 * rows, fields and icons come from the admin kit (admin-kit.js, on
 * `window.weeline.admin`), the same ones an add-on's page uses; what is
 * written here is only what is the settings screen's own. Every string goes
 * through wp.i18n with the 'weeline' domain as a literal, so `wp i18n
 * make-pot` finds it.
 */
import { __ } from '../lib/i18n.js';

/** The admin kit. It is read when the screen is built: the kit's script runs first (admin.js depends on it). */
const kit = () => window.weeline.admin;

/** The sections and the settings each one owns (for Reset to defaults). */
export const SECTIONS = [
	{ id: 'scroll', keys: [ 'smooth_scroll', 'smooth_scroll_speed' ] },
	{ id: 'anchors', keys: [ 'smooth_anchors', 'smooth_anchors_offset' ] },
	{ id: 'agents', keys: [ 'agent_abilities' ] },
	{ id: 'data', keys: [ 'delete_data' ] },
];

/**
 * The logo in the header: the Weeline loop on its gradient tile (D-73), the
 * same artwork as assets/images/weeline-logo.svg. It is the only place the
 * logo is drawn in the admin app; the gradient ids are unique to this page.
 */
const LOGO = '<svg class="weeline-logo" width="48" height="48" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><path d="M0 20C0 12.5231 0 8.78461 1.60769 6C2.66091 4.17577 4.17577 2.66091 6 1.60769C8.78461 0 12.5231 0 20 0C27.4769 0 31.2154 0 34 1.60769C35.8242 2.66091 37.3391 4.17577 38.3923 6C40 8.78461 40 12.5231 40 20C40 27.4769 40 31.2154 38.3923 34C37.3391 35.8242 35.8242 37.3391 34 38.3923C31.2154 40 27.4769 40 20 40C12.5231 40 8.78461 40 6 38.3923C4.17577 37.3391 2.66091 35.8242 1.60769 34C0 31.2154 0 27.4769 0 20Z" fill="white"/> <path d="M20 0C27.4769 0 31.2154 0 34 1.60769C35.8242 2.66091 37.3391 4.17577 38.3923 6C40 8.78461 40 12.5231 40 20C40 20.1536 39.999 20.3056 39.999 20.4561C38.6419 19.482 36.9047 18.4277 34.8486 17.5908C34.5463 15.0202 33.5684 12.6823 32.0215 10.8809C29.846 8.33862 26.7056 7 22.9385 7C15.4074 7.00024 10.521 13.7195 10.3164 14.0059C10.0553 14.3701 9.94954 14.8235 10.0225 15.2656C10.0954 15.7075 10.3411 16.1023 10.7051 16.3633C11.0693 16.6244 11.5227 16.7301 11.9648 16.6572C12.4068 16.5842 12.8015 16.3387 13.0625 15.9746C13.1019 15.9127 17.1239 10.3753 22.9385 10.375C25.7299 10.375 27.9239 11.2821 29.4609 13.0723C30.2857 14.0537 30.8818 15.2067 31.2051 16.4473C29.8106 16.1488 28.388 15.9988 26.9619 16C23.1651 16 19.9605 17.003 17.7021 18.9014C15.6687 20.6114 14.501 23.0003 14.501 25.457C14.501 29.1428 17.235 32.8749 22.4619 32.875C29.7646 32.875 34.0417 27.2105 34.8193 21.2832C36.6972 22.1963 38.4327 23.3724 39.9766 24.7725C39.9063 29.215 39.6144 31.8832 38.3923 34C37.3391 35.8242 35.8242 37.3391 34 38.3923C31.2154 40 27.4769 40 20 40C12.5231 40 8.78461 40 6 38.3923C4.17577 37.3391 2.66091 35.8242 1.60769 34C0 31.2154 0 27.4769 0 20C0 12.5231 0 8.78461 1.60769 6C2.66091 4.17577 4.17577 2.66091 6 1.60769C8.78461 0 12.5231 0 20 0Z" fill="url(#weeline-logo-grad-a)"/> <path d="M26.9619 19.375C28.5144 19.3791 30.0591 19.5975 31.5518 20.0244C31.4097 22.3897 30.5625 24.6714 29.1787 26.3701C28.0143 27.7988 25.9043 29.5 22.4619 29.5C19.2938 29.4999 17.876 27.4693 17.876 25.457C17.876 22.5279 20.7197 19.3751 26.9619 19.375Z" fill="url(#weeline-logo-grad-b)"/> <defs> <linearGradient id="weeline-logo-grad-a" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse"> <stop stop-color="#FFBC60"/> <stop offset="0.658654" stop-color="#E04C94"/> <stop offset="0.947115" stop-color="#5A59D0"/> </linearGradient> <linearGradient id="weeline-logo-grad-b" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse"> <stop stop-color="#FFBC60"/> <stop offset="0.658654" stop-color="#E04C94"/> <stop offset="0.947115" stop-color="#5A59D0"/> </linearGradient> </defs></svg>';

/**
 * The Get Pro button in the header: the Pro crown (Phosphor crown-simple, in the
 * Get Pro gradient, as in the Motion panel: D-59) and the label, opening the Pro
 * page in a new tab. The address comes from PHP (boot data `proUrl`, already
 * cleaned, filter `weeline_pro_url`); without one there is no button.
 */
const proButton = ( esc ) => {
	const url = ( window.weelineSettings || {} ).proUrl;
	if ( ! url ) {
		return '';
	}
	return `
			<svg class="weeline-pro-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><linearGradient id="weeline-pro-grad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#f08a3c"/><stop offset=".4" stop-color="#e0559a"/><stop offset=".72" stop-color="#8b6cf0"/><stop offset="1" stop-color="#2065f5"/></linearGradient></defs></svg>
			<a class="weeline-btn weeline-pro-btn" href="${ esc( url ) }" target="_blank" rel="noopener noreferrer"><span class="weeline-pro-crown" aria-hidden="true"><svg class="weeline-ic" style="--weeline-is:16px" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M14.4313,4.6A0.9906,0.9906,0,0,0,13.25,4.8369l-2.1044,2.2681l-2.2375,-5.0181a0.0625,0.0625,0,0,1,0,-0.0063a1,1,0,0,0,-1.8162,0a0.0625,0.0625,0,0,1,0,0.0063l-2.2375,5.0181L2.75,4.8369A1,1,0,0,0,1.0156,5.6756c0,0.0069,0,0.0131,0.0044,0.02L2.4375,12.1875a1,1,0,0,0,0.9825,0.8125H12.5806A1,1,0,0,0,13.5625,12.1875L14.98,5.6956c0,-0.0069,0,-0.0131,0.0044,-0.02A0.9906,0.9906,0,0,0,14.4313,4.6ZM12.5844,11.98l-0.0037,0.02H3.4194l-0.0037,-0.02L2,5.5l0.0088,0.01l2.625,2.8275a0.5,0.5,0,0,0,0.8237,-0.1363L8,2.5l2.5431,5.7031a0.5,0.5,0,0,0,0.8237,0.1363l2.625,-2.8275L14,5.5Z"/></svg></span>${ esc( __( 'Get Pro', 'weeline' ) ) }<span class="screen-reader-text"> ${ esc( __( '(opens in a new tab)', 'weeline' ) ) }</span></a>`;
};

/**
 * The help under the AI agents switch. The abilities need the WordPress
 * Abilities API (WordPress 6.9 and newer); PHP says whether it is there (boot
 * data `abilities`).
 */
const agentHelp = () => ( ( window.weelineSettings || {} ).abilities
	? __( 'Off by default. On a published page, their changes are saved as a draft for you to check and publish in Elementor.', 'weeline' )
	: __( 'Needs WordPress 6.9 or newer. You can turn it on now: it starts working when WordPress is updated.', 'weeline' ) );

/** A card of the settings screen: the kit's card with its quiet reset button. */
const section = ( id, title, intro, rows ) => {
	const { esc, card } = kit().ui;
	return card( id, title, intro, rows, `
			<button type="button" class="weeline-btn weeline-ghost weeline-reset" @click="reset( '${ id }' )" :disabled="saving" aria-label="${ esc( __( 'Reset to defaults', 'weeline' ) ) }: ${ title }">${ esc( __( 'Reset to defaults', 'weeline' ) ) }</button>` );
};

export function view() {
	const { esc, switchRow, numberRow } = kit().ui;
	return `
	<form class="weeline-settings" x-data="weelineSettings" @submit.prevent="save()" novalidate>
		<header class="weeline-shead">
			<div class="weeline-shead-t">
				<span class="weeline-smark" aria-hidden="true">${ LOGO }</span>
				<h2>${ esc( __( 'Weeline', 'weeline' ) ) }</h2>
			</div>
			<div class="weeline-shead-acts">${ proButton( esc ) }
				<button type="submit" class="weeline-btn weeline-primary" :disabled="saving" :aria-busy="saving ? 'true' : 'false'">
					<span x-show="! saving">${ esc( __( 'Save changes', 'weeline' ) ) }</span><span x-show="saving">${ esc( __( 'Saving…', 'weeline' ) ) }</span>
				</button>
			</div>
		</header>
${ section(
			'scroll',
			esc( __( 'Smooth scroll', 'weeline' ) ),
			esc( __( 'Glide the page when visitors scroll with the wheel or trackpad, on every page of the site.', 'weeline' ) ),
			switchRow( 'smooth_scroll', esc( __( 'Smooth scrolling', 'weeline' ) ), esc( __( 'Off by default. Visitors who ask their device for reduced motion always get the normal scroll.', 'weeline' ) ) ) +
			numberRow( 'smooth_scroll_speed', esc( __( 'Smoothness', 'weeline' ) ), esc( __( 'From 1 (glides the longest) to 10 (most immediate). 5 is a good start.', 'weeline' ) ), 'min="1" max="10" step="1" inputmode="numeric"' )
		) }
${ section(
			'anchors',
			esc( __( 'Smooth anchors', 'weeline' ) ),
			esc( __( 'Links to a section of the same page (like #contact) glide there instead of jumping.', 'weeline' ) ),
			switchRow( 'smooth_anchors', esc( __( 'Smooth anchor links', 'weeline' ) ), esc( __( 'Off by default: it changes how every in-page link behaves.', 'weeline' ) ) ) +
			numberRow( 'smooth_anchors_offset', esc( __( 'Stop offset', 'weeline' ) ), esc( __( 'How far below the top of the window the page stops, so a sticky header does not cover the section. Leave empty to measure the header when the link is clicked. From 0 to 400.', 'weeline' ) ), 'min="0" max="400" step="1" inputmode="numeric"', esc( __( 'px', 'weeline' ) ) )
		) }
${ section(
			'agents',
			esc( __( 'AI agents', 'weeline' ) ),
			esc( __( 'AI assistants connected to your site (through an MCP server, such as the one Elementor includes) can read and change the motion on your Elementor pages, with the rights of the person they sign in as.', 'weeline' ) ),
			switchRow( 'agent_abilities', esc( __( 'Let AI agents read and edit motion', 'weeline' ) ), esc( agentHelp() ) )
		) }
${ section(
			'data',
			esc( __( 'Data', 'weeline' ) ),
			esc( __( 'What happens to Weeline’s data when you delete the plugin.', 'weeline' ) ),
			switchRow( 'delete_data', esc( __( 'Delete data on uninstall', 'weeline' ) ), esc( __( 'Remove these settings when the plugin is deleted. The motion you added to your pages stays in Elementor either way.', 'weeline' ) ) )
		) }
	</form>`;
}
