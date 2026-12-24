<?php
/**
 * First-paint hold tests (Site\SiteMotion::hold_css() and critical_css(), and
 * the classes Elementor\InteractionTab writes for Hidden Until Triggered): run
 * by tests/php/run.sh inside the dev site's WordPress. Never shipped (/tests
 * is in .distignore).
 *
 *   - the entrance hold applies only with no reduced-motion preference; under
 *     reduced motion only the children of a Timeline set to Fade only or Play
 *     as designed are held;
 *   - both sets are filterable, and a filter cannot break out of the rule;
 *   - Hidden Until Triggered writes weeline-reveal-gated only with "Turn off on
 *     mobile", and the critical CSS lets a gated element hide only while held
 *     or live.
 *
 * @package Weeline
 */

use Weeline\Elementor\Atomic\Hold;
use Weeline\Elementor\Conflicts;
use Weeline\Elementor\EntranceTab;
use Weeline\Elementor\InteractionTab;
use Weeline\Site\SiteMotion;

defined( 'ABSPATH' ) || exit;

$GLOBALS['weeline_failed'] = 0;
$GLOBALS['weeline_ran']    = 0;

/**
 * Check two values are the same (as JSON).
 *
 * @param mixed  $actual   Got.
 * @param mixed  $expected Wanted.
 * @param string $what     What it is.
 */
function weeline_hold_eq( $actual, $expected, string $what ): void {
	++$GLOBALS['weeline_ran'];

	$a = wp_json_encode( $actual );
	$e = wp_json_encode( $expected );

	if ( $a !== $e ) {
		++$GLOBALS['weeline_failed'];
		echo "  FAIL  $what: expected $e, got $a\n";
	}
}

/**
 * The part of a CSS string inside the first `@media (query){…}` block.
 *
 * @param string $css   CSS.
 * @param string $query The media query, with its parentheses.
 */
function weeline_hold_media( string $css, string $query ): string {
	$start = strpos( $css, '@media ' . $query . '{' );

	if ( false === $start ) {
		return '';
	}

	$from  = $start + strlen( '@media ' . $query . '{' );
	$depth = 1;

	for ( $i = $from, $n = strlen( $css ); $i < $n; $i++ ) {
		$depth += '{' === $css[ $i ] ? 1 : ( '}' === $css[ $i ] ? -1 : 0 );

		if ( 0 === $depth ) {
			return substr( $css, $from, $i - $from );
		}
	}

	return '';
}

// ── Entrance hold ───────────────────────────────────────────────────────────

$hold    = SiteMotion::hold_css();
$normal  = weeline_hold_media( $hold, '(prefers-reduced-motion:no-preference)' );
$reduced = weeline_hold_media( $hold, '(prefers-reduced-motion:reduce)' );

weeline_hold_eq(
	str_contains( $normal, '.weeline-motion-hold :is([data-weeline-motion]),.weeline-motion-hold :is([data-weeline-split]),.weeline-motion-hold :is([data-weeline-scroll]){visibility:hidden}' ),
	true,
	'with no preference, every entrance is held, and Scroll Effects until their chunk has posed them (Q-068)'
);
weeline_hold_eq( str_contains( $reduced, 'data-weeline-scroll' ), false, 'reduced motion: Scroll Effects are off, so not held' );

// Outside any @media block, nothing may hide an entrance: strip every block.
$bare = preg_replace( '/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/', '', $hold );
weeline_hold_eq( str_contains( (string) $bare, '[data-weeline-motion]' ) || str_contains( (string) $bare, '[data-weeline-split]' ), false, 'no entrance is held outside the no-preference block' );

weeline_hold_eq( str_contains( $reduced, '{visibility:hidden}' ), true, 'reduced motion has its own, smaller hold' );
weeline_hold_eq( str_contains( $reduced, '.weeline-motion-hold :is([data-weeline-motion])' ) || str_contains( $reduced, '.weeline-motion-hold :is([data-weeline-split])' ), false, 'under reduced motion a plain entrance is not held' );

foreach ( array( 'fade', 'play' ) as $mode ) {
	foreach ( array( '[data-weeline-motion]', '[data-weeline-split]' ) as $child ) {
		weeline_hold_eq(
			str_contains( $reduced, '.weeline-motion-hold :is([data-weeline-timeline*="reduced: \'' . $mode . '\'"] ' . $child . ')' ),
			true,
			"under reduced motion the children of a Timeline set to $mode are held ($child)"
		);
	}
}

weeline_hold_eq( str_contains( $reduced, "reduced: 'once'" ), false, 'the default Reduced Motion mode (at once) is not held' );
weeline_hold_eq( preg_match_all( '/\{/', $hold ) === preg_match_all( '/\}/', $hold ), true, 'the hold CSS is balanced' );

// The selector matches what the Timeline writes.
$tab  = new \Weeline\Elementor\EntranceTab();
$attr = array();
foreach ( array( 'fade', 'play', '' ) as $mode ) {
	$attr[ $mode ] = $tab->apply( null, array( 'weeline_type' => 'timeline', 'weeline_timeline_reduced' => $mode ), array(), '' )['data-weeline-timeline'] ?? '';
}
weeline_hold_eq( str_contains( $attr['fade'], "reduced: 'fade'" ) && str_contains( $attr['play'], "reduced: 'play'" ) && ! str_contains( $attr[''], 'reduced' ), true, 'the Timeline writes the text the hold matches' );

// Dim In (D-122): an entrance that starts at an opacity only is drawn at it, not hidden.
$level = static fn( array $vars, array $to = array() ) => EntranceTab::dim_level(
	array(
		'vars' => $vars,
		'to'   => $to,
	)
);
weeline_hold_eq( $level( array( 'opacity' => 0.15 ) ), '0.15', 'opacity only: drawn at it' );
weeline_hold_eq( $level( array( 'opacity' => 0.33 ) ), '0.35', 'rounded to the 0.05 step a rule is printed for' );
weeline_hold_eq( $level( array( 'opacity' => 0.01 ) ), '0.05', 'never rounded down to invisible' );
weeline_hold_eq( $level( array( 'opacity' => 0.99 ) ), '0.95', 'never rounded up to no motion' );
weeline_hold_eq( $level( array( 'opacity' => 0 ) ), '', 'opacity 0 is hidden as before' );
weeline_hold_eq( $level( array( 'opacity' => 0.2, 'transformOrigin' => 'left top' ) ), '0.2', 'a transform origin changes nothing at rest' );
weeline_hold_eq( $level( array( 'opacity' => 0.2, 'y' => 40 ) ), '', 'with movement it would jump: hidden' );
weeline_hold_eq( $level( array( 'opacity' => 0.2, 'filter' => 'blur(4px)' ) ), '', 'with a blur: hidden' );
weeline_hold_eq( $level( array( 'opacity' => 0.2, 'clipPath' => 'inset(0 0 100% 0)' ), array( 'clipPath' => 'inset(0 0 0% 0)' ) ), '', 'with a clip: hidden' );

$dim_attrs = static fn( string $type, string $effect ) => $tab->apply(
	null,
	array(
		'weeline_type'   => $type,
		'weeline_effect' => $effect,
	),
	array(),
	''
);
weeline_hold_eq( $dim_attrs( 'split', 'dim-in' )['data-weeline-dim'] ?? null, '0.15', 'Split Text with Dim In writes data-weeline-dim' );
weeline_hold_eq( $dim_attrs( 'reveal', 'dim-in' )['data-weeline-dim'] ?? null, '0.15', 'so does a Reveal' );
weeline_hold_eq( str_contains( $dim_attrs( 'split', 'dim-in' )['data-weeline-split'] ?? '', 'from: {opacity: 0.15}' ), true, 'and starts its pieces at that opacity' );
weeline_hold_eq( isset( $dim_attrs( 'split', 'fade-up' )['data-weeline-dim'] ), false, 'Fade Up does not' );
weeline_hold_eq( isset( $dim_attrs( 'split', 'fade' )['data-weeline-dim'] ), false, 'Fade (from 0) does not' );

$hold   = SiteMotion::hold_css();
$at     = strpos( $hold, '@media (prefers-reduced-motion:no-preference){html.weeline-motion-hold [data-weeline-dim]' );
$normal = false === $at ? '' : weeline_hold_media( substr( $hold, $at ), '(prefers-reduced-motion:no-preference)' );
weeline_hold_eq( str_contains( $normal, 'html.weeline-motion-hold [data-weeline-dim]:not(:is([data-weeline-scroll])){visibility:visible}' ), true, 'a dimmed entrance shows under the hold, unless a Scroll Effect still has to pose it' );
weeline_hold_eq( str_contains( $normal, 'html.weeline-motion-hold [data-weeline-dim="0.15"]{opacity:0.15}' ) && str_contains( $normal, '[data-weeline-dim="0.05"]{opacity:0.05}' ) && str_contains( $normal, '[data-weeline-dim="0.95"]{opacity:0.95}' ), true, 'one opacity rule per 0.05 step' );
weeline_hold_eq( str_contains( weeline_hold_media( $hold, '(prefers-reduced-motion:reduce)' ), 'data-weeline-dim' ), false, 'reduced motion: entrances are not held, so not dimmed either' );

$v4_dim = Hold::rules( 'abc', array( 'data-weeline-split' => 'x', 'data-weeline-dim' => '0.15' ), array() );
weeline_hold_eq( str_contains( $v4_dim, '[data-interaction-id="abc"]{opacity:0.15}' ) && ! str_contains( $v4_dim, 'visibility:hidden' ), true, 'V4: a dimmed entrance is drawn at its opacity' );
$v4_both = Hold::rules( 'abc', array( 'data-weeline-split' => 'x', 'data-weeline-dim' => '0.15', 'data-weeline-scroll' => 'y' ), array() );
weeline_hold_eq( str_contains( $v4_both, '{visibility:hidden}' ) && ! str_contains( $v4_both, 'opacity' ), true, 'V4: with a Scroll Effect too it is hidden as before' );
$v4_bad = Hold::rules( 'abc', array( 'data-weeline-split' => 'x', 'data-weeline-dim' => '1;x' ), array() );
weeline_hold_eq( str_contains( $v4_bad, '{visibility:hidden}' ), true, 'V4: a dim value that is not a level is ignored' );

// Filters.
$normal_cb  = static fn( $list ) => array_merge( (array) $list, array( '[data-extra]', '.a{b}', '', '[data-x];y', '.one, .two', '.p)', '[data-q', '[data-r="x]' ) );
$reduced_cb = static fn( $list ) => array_merge( (array) $list, array( '[data-keys]' ) );
add_filter( 'weeline_hold_selectors', $normal_cb );
add_filter( 'weeline_hold_selectors_reduced', $reduced_cb );
$hold    = SiteMotion::hold_css();
$normal  = weeline_hold_media( $hold, '(prefers-reduced-motion:no-preference)' );
$reduced = weeline_hold_media( $hold, '(prefers-reduced-motion:reduce)' );
weeline_hold_eq( str_contains( $normal, '.weeline-motion-hold :is([data-extra])' ) && ! str_contains( $reduced, '[data-extra]' ), true, 'weeline_hold_selectors is held with no preference only' );
weeline_hold_eq( str_contains( $reduced, '.weeline-motion-hold :is([data-keys])' ) && ! str_contains( $normal, '[data-keys]' ), true, 'weeline_hold_selectors_reduced is held under reduced motion only' );
weeline_hold_eq( str_contains( $hold, '.a{b}' ) || str_contains( $hold, 'y{' ), false, 'a selector that could close the rule is left out' );
weeline_hold_eq( str_contains( $normal, '.weeline-motion-hold :is(.one, .two)' ), true, 'a comma list is scoped as a whole (its second part never sits outside the hold)' );
weeline_hold_eq( str_contains( $hold, '.p)' ) || str_contains( $hold, '[data-q' ) || str_contains( $hold, '[data-r' ), false, 'a selector with unbalanced brackets or quotes is left out (it could close the :is())' );
weeline_hold_eq( preg_match_all( '/\(/', $hold ) === preg_match_all( '/\)/', $hold ), true, 'the filtered hold CSS keeps its brackets balanced' );
remove_filter( 'weeline_hold_selectors', $normal_cb );
remove_filter( 'weeline_hold_selectors_reduced', $reduced_cb );

// Both filters empty: nothing of the entrance hold is printed.
add_filter( 'weeline_hold_selectors', '__return_empty_array' );
add_filter( 'weeline_hold_selectors_reduced', '__return_empty_array' );
weeline_hold_eq( str_contains( SiteMotion::hold_css(), '[data-weeline-motion]' ), false, 'a filter can empty either set' );
remove_filter( 'weeline_hold_selectors', '__return_empty_array' );
remove_filter( 'weeline_hold_selectors_reduced', '__return_empty_array' );

// The hold script: a late run (an optimisation plugin delaying inline scripts)
// never hides a page the engine has started on or that has fully loaded, and a
// run after parsing starts the failsafe at once.
$script = SiteMotion::hold_script();
weeline_hold_eq( str_contains( $script, "if(h.hasAttribute('data-weeline-started')||'complete'===d.readyState)return;" ), true, 'the hold script skips the hold once the engine has started or the page has loaded' );
weeline_hold_eq( str_contains( $script, "'loading'===d.readyState?d.addEventListener('DOMContentLoaded',f):f();" ), true, 'run after parsing, the failsafe starts at once' );

// ── Hidden Until Triggered ──────────────────────────────────────────────────

/**
 * The classes InteractionTab writes for some settings.
 *
 * @param array<string, mixed> $settings Display settings.
 * @param string               $media    Device gate.
 */
function weeline_hold_class( array $settings, string $media = '' ): string {
	$settings += array( 'weeline_interaction' => 'hover', 'weeline_interaction_effect' => 'grow' );

	return ( new InteractionTab() )->apply( null, $settings, ( new Conflicts() )->resolve( $settings, false ), $media )['class'] ?? '';
}

$hidden = array( 'weeline_interaction_hidden' => 'yes' );
$touch  = $hidden + array( 'weeline_interaction_hidden_touch' => 'yes' );
$query  = '(min-width: 768px)';

weeline_hold_eq( weeline_hold_class( $hidden ), 'weeline-reveal-hidden', 'hidden: one class' );
weeline_hold_eq( weeline_hold_class( $touch ), 'weeline-reveal-hidden weeline-reveal-touch', 'hidden on touch screens: the touch class too' );
weeline_hold_eq( weeline_hold_class( $hidden, $query ), 'weeline-reveal-hidden weeline-reveal-gated', 'with Turn off on mobile: gated' );
weeline_hold_eq( weeline_hold_class( $touch, $query ), 'weeline-reveal-hidden weeline-reveal-touch weeline-reveal-gated', 'touch and gated' );
weeline_hold_eq( weeline_hold_class( array(), $query ), '', 'not hidden: no class, gate or not' );
weeline_hold_eq( weeline_hold_class( array( 'weeline_interaction_hidden_touch' => 'yes' ), $query ), '', 'the touch switch alone writes nothing' );

$css = SiteMotion::critical_css();
weeline_hold_eq( str_starts_with( $css, '@layer weeline{' ), true, 'the critical rules stay in the weeline layer' );
weeline_hold_eq( str_contains( $css, '@media (hover:hover){:is(.weeline-motion-hold,[data-weeline-started]) .weeline-reveal-hidden:not(.weeline-reveal-gated){opacity:0}' ), true, 'a plain hidden element hides where it can hover, while held or once the engine has started' );
weeline_hold_eq( str_contains( $css, ':is(.weeline-motion-hold,[data-weeline-started]) .weeline-reveal-hidden.weeline-reveal-touch:not(.weeline-reveal-gated){opacity:0}' ), true, 'and on touch screens when asked' );
weeline_hold_eq( preg_match( '/(?:^|[{}])\.weeline-reveal-hidden(?:\.weeline-reveal-touch)?:not\(\.weeline-reveal-gated\)\{/', $css ), 0, 'no plain hidden element hides unconditionally: with the engine never run it must show' );
weeline_hold_eq( str_contains( $css, '.weeline-motion-hold .weeline-reveal-gated,.weeline-reveal-gated.weeline-reveal-live{opacity:0}' ), true, 'a gated element hides while held and while live' );
weeline_hold_eq( str_contains( $css, '.weeline-motion-hold .weeline-reveal-gated.weeline-reveal-touch,.weeline-reveal-gated.weeline-reveal-touch.weeline-reveal-live{opacity:0}' ), true, 'a gated touch element likewise' );
weeline_hold_eq( str_contains( $css, '.weeline-reveal-hidden:focus-within{opacity:1!important}' ), true, 'keyboard focus still shows it' );
weeline_hold_eq( preg_match_all( '/\{/', $css ) === preg_match_all( '/\}/', $css ), true, 'the critical CSS is balanced' );

echo "Hold: {$GLOBALS['weeline_ran']} checks, {$GLOBALS['weeline_failed']} failed\n";

if ( $GLOBALS['weeline_failed'] > 0 ) {
	exit( 1 );
}
