'use client';

import { useEffect, useRef } from 'react';
import { cn } from '../cn';
import { useReducedMotion } from '../internal/motion';

export interface GlobeProps {
  /** Where to mark: real places only. */
  markers?: { location: [number, number]; size?: number }[];
  className?: string;
}

/** A CSS colour as what the globe's shader wants: three numbers from 0 to 1. */
function shaderColour(el: Element, value: string): [number, number, number] {
  const probe = document.createElement('canvas').getContext('2d')!;
  const holder = document.createElement('span');
  holder.style.color = value;
  el.appendChild(holder);
  probe.fillStyle = getComputedStyle(holder).color;
  holder.remove();
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

/**
 * A slowly turning globe of dots, in the site's colours, loaded only when it nears the screen. Still with reduced motion. With no
 * JavaScript, or no WebGL, a plain ring holds its place.
 */
export function Globe({ markers = [], className }: GlobeProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = box.current;
    const paint = canvas.current;
    if (!el || !paint) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;
    const start = async () => {
      const { default: createGlobe } = await import('cobe');
      if (cancelled) return;
      const width = el.offsetWidth;
      const size = width * Math.min(devicePixelRatio, 2);
      let phi = 0.6;
      const canvasColour = shaderColour(el, 'var(--canvas)');
      const dark = canvasColour[0] * 0.2126 + canvasColour[1] * 0.7152 + canvasColour[2] * 0.0722 < 0.4 ? 1 : 0;
      try {
        const globe = createGlobe(paint, {
          devicePixelRatio: Math.min(devicePixelRatio, 2), width: size, height: size, phi, theta: 0.25, dark, diffuse: 1.2, mapSamples: 12000, mapBrightness: dark ? 5 : 2.5,
          baseColor: shaderColour(el, 'color-mix(in oklab, var(--surface) 70%, var(--ink))'), markerColor: shaderColour(el, 'var(--mark)'), glowColor: canvasColour,
          markers: markers.map((m) => ({ location: m.location, size: m.size ?? 0.06 })),
          onRender: (state: Record<string, number>) => { if (!reduced) phi += 0.0025; state.phi = phi; },
        } as never) as { destroy(): void };
        destroy = () => globe.destroy();
        paint.style.opacity = '1';
      } catch {
        // no WebGL: the ring stays
      }
    };
    const near = new IntersectionObserver((seen) => {
      if (seen.some((s) => s.isIntersecting)) { near.disconnect(); void start(); }
    }, { rootMargin: '200px' });
    near.observe(el);
    return () => { cancelled = true; near.disconnect(); destroy?.(); };
  }, [markers, reduced]);

  return (
    <div ref={box} className={cn('relative aspect-square w-full max-w-xl', className)}>
      <div aria-hidden="true" data-fit-allow="" className="absolute inset-[6%] rounded-full border border-rule" />
      <canvas ref={canvas} aria-hidden="true" className="relative size-full opacity-0 transition-opacity duration-700" />
    </div>
  );
}
