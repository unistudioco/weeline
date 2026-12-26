/**
 * The dock's icons. Most are the owner's drawings (built from
 * assets/src/dock-icons/ into icons-drawn.js by bin/build-motion-icons.py);
 * the few tools without one are the stroke icons below, sized by their box.
 *
 * Ported from ns-framework assets/dist/js/timeline-dock.js (@62ac893),
 * lines 70-140. Only the icons the free dock draws (with the editing tools':
 * copy, paste, trash, add, flag, edit and the A-B drawing), and the SVG
 * Draw bar's scribble.
 */
import { DRAWN } from './icons-drawn.js';
import { el } from './util.js';

const STROKE = {
	minus: '<path d="M4 8h8"/>',
	plus: '<path d="M8 4v8M4 8h8"/>',
	down: '<path d="m4 6 4 4 4-4"/>',
	up: '<path d="m4 10 4-4 4 4"/>',
	close: '<path d="m4 4 8 8M12 4l-8 8"/>',
	play: '<path d="M5 3.5v9l7-4.5z"/>',
	dock: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M2.5 9.5h11"/>',
	float: '<rect x="2.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M8.5 2.5h5v5"/>',
	copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>',
	paste: '<rect x="3.5" y="3" width="9" height="11" rx="1.5"/><path d="M6 3V2.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V3M6 7.5h4M6 10h2.5"/>',
	trash: '<path d="M3 4.5h10M6.5 4.5V3a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v1.5M4.5 4.5l.6 8.1a1.5 1.5 0 0 0 1.5 1.4h2.8a1.5 1.5 0 0 0 1.5-1.4l.6-8.1"/>',
	add: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5.5v5M5.5 8h5"/>',
	export: '<path d="M8 10V2.5M5 5.5l3-3 3 3M2.5 10v2A1.5 1.5 0 0 0 4 13.5h8a1.5 1.5 0 0 0 1.5-1.5v-2"/>',
	import: '<path d="M8 2.5V10M5 7l3 3 3-3M2.5 10v2A1.5 1.5 0 0 0 4 13.5h8a1.5 1.5 0 0 0 1.5-1.5v-2"/>',
	flag: '<path d="M4 14V2.5M4 3h7.5l-2 2.5 2 2.5H4"/>',
	edit: '<path d="M10.5 2.5 13.5 5.5 6 13H3v-3z"/><path d="m9 4 3 3"/>',
	ease: '<path d="M2.5 13.5C7 13.5 6 2.5 13.5 2.5"/><path d="M2.5 2.5v11h11" stroke-opacity=".35"/>',
};

// The dock's own names for the drawn icons. `scribble` marks an SVG Draw bar
// (Phosphor's scribble, the panel's SVG Draw icon, D-57).
const NAMED = { back: 'prev', next: 'next', loop: 'repeat', snap: 'snap', float: 'floating-panel', ab: 'ab', scribble: 'scribble' };

function drawn( name, size ) {
	const found = DRAWN[ NAMED[ name ] || name ];
	if ( ! found ) return '';
	return `<svg aria-hidden="true" width="${ size }" height="${ size }" viewBox="0 0 ${ found[ 0 ] } ${ found[ 0 ] }" fill="none">${ found[ 1 ] }</svg>`;
}

/**
 * An icon node.
 *
 * @param {string} name
 * @param {number} [size]
 * @return {HTMLElement}
 */
export function icon( name, size = 16 ) {
	const span = el( 'span', 'weeline-dock__icon' );
	span.setAttribute( 'aria-hidden', 'true' );
	span.style.display = 'inline-flex';
	span.innerHTML = ( NAMED[ name ] && drawn( name, size ) )
		|| `<svg width="${ size }" height="${ size }" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ STROKE[ name ] || '' }</svg>`;
	return span;
}

/** Play and pause: the owner's 32px discs, the glyph cut out of them. */
export function playIcon( playing ) {
	return drawn( playing ? 'pause' : 'play', 28 );
}
