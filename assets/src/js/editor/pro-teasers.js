/**
 * What Weeline Pro adds, shown sparingly inside the Motion panel (D-42,
 * D-52): in the Add list, each in its own category, dimmed with a small crown (D-59)
 * on the right; pressed, a short line about it and a link to read more.
 * Nothing here opens by itself, nothing is a locked control, and nothing is
 * shown outside Weeline's own panel.
 *
 * The list lives in PHP and nowhere else (Elementor\EditorAssets::pro_teasers()):
 * `weeline.config.pro.teasers`, each { id, label, icon, group, summary, soon? },
 * through the `weeline_editor_config` filter. Weeline Pro
 * empties the list, so with Pro active there are none; and when it registers
 * an effect kind with the same id as an entry (registry.js
 * registerEffectKind), the real one replaces that entry.
 *
 * An entry with `soon` is a feature Pro does not have yet: its row says "Soon"
 * in place of the crown (editor/ui.js SOON_MARK), and is otherwise the same.
 */
import { kindOf } from './registry.js';

/** The link: the one the settings screen uses (Admin\ProLink::url()), empty when it is hidden. */
export const proUrl = () => String( window.weeline?.config?.pro?.url || '' );

/**
 * The teasers the config lists, matching a search, minus those Weeline Pro
 * has a real effect kind for.
 *
 * @param {string} query What the Add list's search holds.
 * @return {{ id: string, label: string, icon: string, group: string, summary: string, soon: boolean }[]}
 */
export function teasers( query = '' ) {
	const list = window.weeline?.config?.pro?.teasers;
	if ( ! Array.isArray( list ) || ! list.length || ! proUrl() ) return [];
	const q = String( query ).trim().toLowerCase();
	return list
		.filter( ( p ) => p && 'object' === typeof p && p.id && p.label && ! kindOf( p.id ) )
		.map( ( p ) => ( {
			id: String( p.id ),
			label: String( p.label ),
			icon: String( p.icon || 'presets' ),
			group: String( p.group || '' ),
			summary: String( p.summary || '' ),
			soon: true === p.soon,
		} ) )
		.filter( ( p ) => ! q || p.label.toLowerCase().includes( q ) );
}
