'use client';

import { useEffect, useState, type RefObject } from 'react';
import { models } from '@/site/models';
import { observeViewport, useReducedMotion } from '../internal/motion';
import type { SiteModel } from '../types';

declare global {
  interface Window { __tpGl?: number; __tpGlMax?: number }
}

/** The site's colours as the scene sees them, resolved from the tone the scene sits in. */
export type Palette = { canvas: string; surface: string; ink: string; accent: string; mark: string; muted: string };

let probe: CanvasRenderingContext2D | null = null;
/** Any CSS colour (a token, a color-mix, oklab) as #rrggbb: what three.js understands. */
function toHex(css: string): string {
  probe ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  if (!probe) return '#888888';
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = '#888888';
  probe.fillStyle = css;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function readPalette(el: HTMLElement): Palette {
  const span = document.createElement('span');
  span.style.display = 'none';
  el.appendChild(span);
  const read = (v: string) => { span.style.color = `var(${v})`; return toHex(getComputedStyle(span).color); };
  const out = { canvas: read('--canvas'), surface: read('--surface'), ink: read('--ink'), accent: read('--accent'), mark: read('--mark'), muted: read('--muted') };
  span.remove();
  return out;
}

const hasWebGL2 = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
};

/**
 * Whether this scene may draw, and whether it moves. It draws once it has come near the screen, if the browser has WebGL2,
 * Save-Data is off and the page's budget of live WebGL contexts (window.__tpGl, shared with the kit's other WebGL pieces)
 * has room; it holds its place in that budget while mounted.
 *
 * Under reduced motion a scene doesn't draw at all: the still in the page's HTML (a glow in the site's colours, a model's
 * render) is what shows. An `interactive` piece (a product the visitor turns) does draw, but `still`: nothing moves
 * unless the visitor moves it. `force` takes a context even when the budget is spent (an inspector the visitor opened).
 */
export function useGl(box: RefObject<HTMLElement | null>, margin = '300px', opts: { interactive?: boolean; force?: boolean } = {}): { draw: boolean; still: boolean } {
  const reduced = useReducedMotion();
  const [near, setNear] = useState(false);
  const [draw, setDraw] = useState(false);
  const allowed = !reduced || !!opts.interactive;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = observeViewport(([e]) => { if (e.isIntersecting) { setNear(true); o.disconnect(); } }, { rootMargin: margin });
    o.observe(el);
    return () => o.disconnect();
  }, [box, margin]);

  useEffect(() => {
    if (!near || !allowed) return;
    const saving = Boolean((window.navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    const held = window.__tpGl ?? 0;
    if (saving || !hasWebGL2() || (!opts.force && held >= (window.__tpGlMax ?? 4))) return;
    window.__tpGl = held + 1;
    setDraw(true);
    return () => { window.__tpGl = Math.max(0, (window.__tpGl ?? 1) - 1); setDraw(false); };
  }, [near, allowed, opts.force]);

  return { draw: draw && allowed, still: reduced };
}

/** `model:<key>` → the site's model, or null. */
export function siteModel(ref: string | undefined): (SiteModel & { key: string }) | null {
  const key = ref?.startsWith('model:') ? ref.slice(6) : '';
  return key && Object.hasOwn(models, key) ? { ...models[key], key } : null;
}

/** A look on a model by name (or index), or none. */
export function lookOf(m: SiteModel | null, look: string | number | undefined) {
  if (!m?.looks?.length || look === undefined) return undefined;
  return typeof look === 'number' ? m.looks[look] : m.looks.find((l) => l.name.toLowerCase() === look.toLowerCase());
}
