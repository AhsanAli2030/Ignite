/**
 * Read a frame once everything that draws in it has run. The recorders do not use a timer after the frame (which a loaded machine runs late, after the next frame has been drawn:
 * two samples of one drawn state, and a double step beside them). They patch `requestAnimationFrame` so that after each callback of a frame (ours, Cinder's, the page's) a microtask reads
 * the page and keeps that frame's row (the last reading of a frame is the one that has seen every callback). The time stamp of a row is the frame's own, so a step between two rows
 * is exactly the time between those two frames. Every recorder adds its reader to `window.__afterFrames` and takes it out when it stops, so two can run together.
 */
export const AFTER_FRAME = `(() => {
  const w = window;
  // how much of a region the crossfade lets through: the map dips as a veil over it (frame.css), so its own opacity is 1 and what is drawn is 1 less the veil's
  w.__veil = (el) => (el.matches('.s-plan-map[data-k-fade], .s-build-map[data-k-fade]') ? 1 - +getComputedStyle(el, '::after').opacity : 1);
  if (w.__afterPatched) return;
  w.__afterPatched = true;
  w.__afterFrames = new Set();
  const orig = w.requestAnimationFrame.bind(w);
  w.requestAnimationFrame = (cb) => orig((t) => { try { cb(t); } finally { for (const f of w.__afterFrames) queueMicrotask(() => f(t)); } });
})();`;

export type AfterFrames = { __afterFrames?: Set<(t: number) => void>; __veil?: (el: Element) => number };
