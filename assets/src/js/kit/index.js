/**
 * Weeline motion kit: the public API.
 *
 * Every Weeline module that animates imports from here, and nothing else in
 * Weeline imports 'animejs' (engineer plan §4.3).
 * Durations and delays are in seconds; easings accept Weeline's words
 * (smooth, in-out, expo, sharp, overshoot, elastic, bounce, linear), CSS
 * curves, and the standard family names (see ease.js).
 */
export { DEFAULTS, OFF_GRID, to, fromTo, set, kill, cleanInline, clearProps, noteBlur, timeline, stagger, holdDrawing, prefersReducedMotion, atOwnSpeed, clamp, lerp, damp, random, mapRange, snap, round, wrap, tools } from './kit.js';
export { ease, easeFunction, DEFAULT_EASE } from './ease.js';
export { onFrame, onFrameStart, after, adoptLenis, startClock } from './clock.js';
export { scene, batch, refreshScenes, queueRefresh, parsePosition, allScenes } from './scroll.js';
export { scrollToTarget, scrollPositionOf } from './scroll-to.js';
export { follower } from './follow.js';
export { blend } from './blend.js';
export { splitText } from './split.js';
export { layoutOf } from './layout.js';
export { whenMedia } from './media.js';
export { scramble, scrambleStep } from './text.js';
export { drawable, drawSegment, drawEase, hasStroke, motionPath, morphTo } from './svg.js';
export { timelineHandle } from './handle.js';
export { introPending, whenIntro } from './intro.js';
