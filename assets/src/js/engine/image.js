/**
 * Weeline — the Image widget's Reveal (data-weeline-image): the picture is
 * uncovered as it scrolls into view, zooming out as it goes.
 *
 *   data-weeline-image="reveal: up; duration: 1.2; delay: 0; ease: expo; zoom: true;"
 *
 *   reveal: up, down, left, right   a curtain; the name is the way the edge travels
 *           center, circle          from the middle
 *           fade                    fades and rises
 *
 * It moves the frame (`clip-path`, `transform`) and zooms the media inside with
 * `transform`; the widget's Parallax uses `scale` and `translate` and its hover
 * effects are on the images, so all of them run together.
 *
 * Until this module has posed it, the frame is held hidden
 * (Site\SiteMotion::image_hold_css()). Nothing runs for a visitor who prefers
 * less motion: the picture simply shows.
 *
 * Loaded only on a page that has a Reveal (engine/index.js). Ported from the
 * NS Framework (@62ac893, motion-modules/image.js).
 */
import { to, set, scene, clearProps, easeFunction, whenIntro, introPending } from '../kit/index.js';
import { parseModuleAttr } from './dsl.js';
import { eachSafely, queryScoped } from './dom.js';

const OPEN = 'inset(0% 0% 0% 0%)';
const CLIPS = {
    up: [ 'inset(100% 0% 0% 0%)', OPEN ],
    down: [ 'inset(0% 0% 100% 0%)', OPEN ],
    left: [ 'inset(0% 0% 0% 100%)', OPEN ],
    right: [ 'inset(0% 100% 0% 0%)', OPEN ],
    center: [ 'inset(50% 50% 50% 50%)', OPEN ],
    circle: [ 'circle(0% at 50% 50%)', 'circle(75% at 50% 50%)' ],
};
const ZOOM = 1.25;

const registry = new Map();

function build( el, cfg ) {
    const frame = el.querySelector( '.weeline-image__frame' );
    const media = el.querySelector( '.weeline-image__media' );
    if ( ! frame ) return () => {};

    const num = ( v, fallback ) => ( Number.isFinite( Number( v ) ) && undefined !== v ? Math.max( 0, Number( v ) ) : fallback );
    const duration = num( cfg.duration, 1.2 ) || 0.01;
    const timing = { duration, delay: num( cfg.delay, 0 ), ease: easeFunction( String( cfg.ease ?? '' ).trim() || 'expo' ), autoplay: false };
    const moves = [];

    if ( 'fade' === cfg.reveal ) {
        set( frame, { opacity: 0, y: 48 } );
        moves.push( to( frame, { opacity: { from: 0, to: 1 }, y: { from: 48, to: 0 }, ...timing, onComplete: () => clearProps( frame, 'opacity,transform' ) } ) );
    } else {
        const [ from, end ] = CLIPS[ cfg.reveal ] || CLIPS.up;
        set( frame, { clipPath: from } );
        // Leave no clip behind: the circle's last shape still crops the corners.
        moves.push( to( frame, { clipPath: { from, to: end }, ...timing, onComplete: () => frame.style.removeProperty( 'clip-path' ) } ) );
    }

    if ( cfg.zoom && media ) {
        set( media, { scale: ZOOM } );
        moves.push( to( media, { scale: { from: ZOOM, to: 1 }, ...timing, duration: duration * 1.15, onComplete: () => clearProps( media, 'transform' ) } ) );
    }

    let watch = null;
    let dead = false;
    const wait = () => {
        if ( ! dead ) watch = scene( { trigger: el, start: 'top 88%', once: true, onEnter: () => moves.forEach( ( m ) => m.play() ) } );
    };
    // Behind a preloader it would play unseen.
    if ( introPending() ) whenIntro().then( wait );
    else wait();

    return () => {
        dead = true;
        watch?.kill();
        moves.forEach( ( m ) => m.cancel() );
        clearProps( frame, 'opacity,transform' );
        frame.style.removeProperty( 'clip-path' );
        if ( media ) clearProps( media, 'transform' );
    };
}

export function init( root = document ) {
    if ( window.matchMedia?.( '(prefers-reduced-motion: reduce)' ).matches ) return;

    eachSafely( queryScoped( root, '[data-weeline-image]' ), 'image reveal', ( el ) => {
        if ( ! registry.has( el ) ) registry.set( el, build( el, parseModuleAttr( el.getAttribute( 'data-weeline-image' ) ) ) );
    } );
}

export function destroy( root = document ) {
    registry.forEach( ( teardown, el ) => {
        if ( root !== document && root !== el && ! root.contains?.( el ) ) return;
        teardown();
        registry.delete( el );
    } );
}
