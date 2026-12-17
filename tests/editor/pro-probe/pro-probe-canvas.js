/**
 * Weeline Pro Probe — the canvas half: writes its attribute in the editor
 * canvas through `weeline.canvas.extend` only, the same value its PHP
 * writes on the page (pro-probe.php, `weeline_resolve`).
 *
 * Tests only (tests/editor/run.mjs); never shipped.
 */
window.weeline.canvas.extend( ( container, settings ) => (
	'yes' === settings.weeline_probe_on ? { 'data-weeline-probe': 'amount: ' + ( Math.trunc( parseFloat( settings.weeline_probe_amount ?? 5 ) ) || 0 ) + ';' } : {}
) );

window.weelineProbeCanvas = true;
