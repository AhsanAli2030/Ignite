// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { useEffect, useRef } from 'react';
import { site } from '@/appkit/site-config';
import { cn } from '../cn';
import { observeViewport } from '../internal/motion';

const EFFECTS = {
  'dot-terrain': () => import('./shaders/dot-terrain.js'),
  'contour-lines': () => import('./shaders/contour-lines.js'),
  ridgeline: () => import('./shaders/ridgeline.js'),
  'halftone-screen': () => import('./shaders/halftone-screen.js'),
  'grain-gradient': () => import('./shaders/grain-gradient.js'),
} as const;

export type ShaderKind = keyof typeof EFFECTS;

/** Where the words on it sit: the field keeps that part quiet. */
const TEXT_AT = {
  left: { calmX: 0.25, calmY: 0.55 },
  right: { calmX: 0.75, calmY: 0.55 },
  center: { calmX: 0.5, calmY: 0.5 },
  none: { calm: 0 },
} as const;

export interface ShaderFieldProps {
  kind: ShaderKind;
  /** Where the words over it sit. `none` when nothing does. */
  textAt?: keyof typeof TEXT_AT;
  /** Moves its composition. The site's name decides it otherwise, so it stays the same on every visit. */
  seed?: number;
  className?: string;
}

/** The site's colours where the field stands, so it follows the section's tone and the visitor's dark mode. */
function paletteHere(el: HTMLElement, toHex: (value: string) => string | null) {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  el.appendChild(probe);
  const read = (token: string) => {
    probe.style.color = `var(--${token})`;
    return toHex(getComputedStyle(probe).color) ?? undefined;
  };
  const palette = { bg: read('background'), surface: read('surface'), ink: read('foreground'), muted: read('muted-foreground'), accent: read('primary'), accentInk: read('primary-foreground') };
  probe.remove();
  return palette;
}

/**
 * A field drawn in code behind a section, in the site's colours, loaded only when it nears the screen. Still with reduced motion.
 * With no JavaScript, or no WebGL, a quiet wash of the same colours holds its place. Put it first inside a `Section`.
 */
export function ShaderField({ kind, textAt = 'left', seed, className }: ShaderFieldProps) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    const start = async () => {
      const effect = await EFFECTS[kind]();
      if (cancelled) return;
      const read = () => paletteHere(el, effect.cssToHex);
      const api = await effect.mount(el, effect.default, { palette: read(), params: TEXT_AT[textAt], seed: seed ?? effect.hashSeed(`${site.name}:${kind}`) });
      if (cancelled) { api.destroy(); return; }
      const scheme = window.matchMedia('(prefers-color-scheme: dark)');
      const repaint = () => api.setPalette(read());
      scheme.addEventListener('change', repaint);
      stop = () => { scheme.removeEventListener('change', repaint); api.destroy(); };
    };
    const near = observeViewport((seen) => {
      if (seen.some((s) => s.isIntersecting)) { near.disconnect(); void start(); }
    }, { rootMargin: '300px' });
    near.observe(el);
    return () => { cancelled = true; near.disconnect(); stop?.(); };
  }, [kind, textAt, seed]);

  return (
    <div
      ref={box}
      aria-hidden="true"
      data-fit-allow=""
      className={cn('pointer-events-none absolute inset-0 -z-10 isolate overflow-hidden', className)}
      style={{ background: 'radial-gradient(70% 90% at 78% 18%, color-mix(in oklab, var(--mark) 22%, var(--background)), transparent 72%), var(--background)' }}
    >
      {textAt !== 'none' && <span className="kit-shader-scrim" data-at={textAt} />}
    </div>
  );
}
