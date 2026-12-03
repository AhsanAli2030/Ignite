'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useEffect, useRef } from 'react';
import { cn } from '../cn';
import { observeViewport } from '../internal/motion';
import { seeded } from './camera';
import { useDepth } from './internal';

export type AtmosphereKind = 'dust' | 'bokeh' | 'fireflies' | 'snow' | 'petals' | 'leaks' | 'fog';

export interface AtmosphereProps {
  kind: AtmosphereKind;
  /** How much of it: 0.5 is sparse, 1 the usual, 1.5 thick. */
  density?: number;
  className?: string;
}

interface Mote { x: number; y: number; z: number; r: number; vx: number; vy: number; phase: number; spin: number }

const COUNT: Record<string, number> = { dust: 90, bokeh: 18, fireflies: 34, snow: 110, petals: 26 };

/**
 * Air between the planes: dust in a light shaft, soft bokeh, fireflies, snow, petals, light leaks or fog, drawn behind
 * (or over) a section. Put it inside the section, which must be `relative`; it never takes a click. The motes sit at three
 * depths, nearer ones bigger and quicker, and drift with the scroll. Its colours are the section's own: the words' colour
 * for dust and snow, the accent for bokeh and fireflies. Nothing without JavaScript; one still frame under reduced motion.
 */
export function Atmosphere({ kind, density = 1, className }: AtmosphereProps) {
  if (kind === 'leaks' || kind === 'fog') return <Wash kind={kind} className={className} />;
  return <Motes kind={kind} density={density} className={className} />;
}

function Motes({ kind, density, className }: { kind: Exclude<AtmosphereKind, 'leaks' | 'fog'>; density: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { on } = useDepth();
  const { scrollY } = useScroll();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const rnd = seeded(kind);
    const style = getComputedStyle(canvas);
    const ink = style.color;
    const accent = style.getPropertyValue('--accent').trim() || ink;
    // whether the words are dark (so the ground is light)
    const rgb = ink.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
    const light = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11 < 128;
    let w = 0, h = 0, dpr = 1;
    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    };
    size();
    const n = Math.round((COUNT[kind] ?? 60) * density * (w < 768 ? 0.55 : 1));
    const motes: Mote[] = Array.from({ length: n }, () => {
      const z = [0.35, 0.65, 1][Math.floor(rnd() * 3)];
      const r = kind === 'bokeh' ? 18 + rnd() * 46 : kind === 'petals' ? 4 + rnd() * 5 : kind === 'snow' ? 1 + rnd() * 2.6 : kind === 'fireflies' ? 1.4 + rnd() * 1.8 : 0.6 + rnd() * 1.4;
      const fall = kind === 'snow' ? 18 : kind === 'petals' ? 26 : kind === 'dust' ? -4 : 0;
      return { x: rnd(), y: rnd(), z, r: r * (0.6 + z * 0.6), vx: (rnd() - 0.5) * (kind === 'petals' ? 14 : 6), vy: fall * (0.5 + z) + (rnd() - 0.5) * 4, phase: rnd() * Math.PI * 2, spin: (rnd() - 0.5) * 2 };
    });
    let last = performance.now();
    let raf = 0;
    let visible = true;
    const draw = (t: number, moving: boolean) => {
      const dt = moving ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      // (no box yet, its styles still on their way: nothing to draw into, and a mote's place over a height of 0 is NaN, which the canvas throws on)
      if (!w || !h) return;
      const shift = moving ? scrollY.get() : 0;
      for (const m of motes) {
        m.x = (m.x + (m.vx * dt) / Math.max(1, w) + 1) % 1;
        m.y = (m.y + (m.vy * dt) / Math.max(1, h) + 1) % 1;
        // nearer motes drift past faster with the scroll
        const y = ((((m.y * h - shift * 0.25 * m.z) % h) + h) % h);
        const x = m.x * w + Math.sin(t / 1600 + m.phase) * 8 * m.z;
        const pulse = kind === 'fireflies' ? 0.35 + 0.65 * Math.max(0, Math.sin(t / 700 + m.phase)) : 1;
        g.globalAlpha = (kind === 'bokeh' ? 0.13 : kind === 'dust' ? (light ? 0.9 : 0.5) : 0.8) * (0.45 + m.z * 0.55) * pulse;
        if (kind === 'petals') {
          g.save();
          g.translate(x, y);
          g.rotate(m.phase + (t / 1000) * m.spin);
          g.fillStyle = accent;
          g.beginPath();
          g.ellipse(0, 0, m.r * 1.6, m.r * 0.8, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
          continue;
        }
        const grad = g.createRadialGradient(x, y, 0, x, y, m.r * (kind === 'fireflies' ? 4 : kind === 'bokeh' ? 1 : 1.6));
        // dust catches the light: pale on a dark scene, warm white on a light one (dark specks would read as dirt)
        const c = kind === 'bokeh' || kind === 'fireflies' ? accent : kind === 'dust' && light ? 'rgba(255,250,235,0.9)' : ink;
        grad.addColorStop(0, c);
        grad.addColorStop(kind === 'bokeh' ? 0.85 : 0.35, c);
        grad.addColorStop(1, 'transparent');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x, y, m.r * (kind === 'fireflies' ? 4 : kind === 'bokeh' ? 1 : 1.6), 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    };
    const loop = (t: number) => {
      draw(t, true);
      if (visible) raf = requestAnimationFrame(loop);
    };
    // the still frame is always the same one (under reduced motion, and before it starts)
    draw(0, false);
    // it only moves while it can be seen
    const io = on ? observeViewport(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); }
    }, { rootMargin: '100px' }) : null;
    io?.observe(canvas);
    const stopWatching = () => io?.disconnect();
    const resize = () => { size(); draw(0, false); };
    window.addEventListener('resize', resize);
    // (its own box, not only the window: it has none until the page's styles arrive, and a frame's page is sized by Studio)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize(); });
    ro?.observe(canvas);
    return () => { cancelAnimationFrame(raf); stopWatching(); ro?.disconnect(); window.removeEventListener('resize', resize); };
  }, [kind, density, on, scrollY]);

  return <canvas ref={ref} aria-hidden="true" data-fit-allow="" className={cn('pointer-events-none absolute inset-0 h-full w-full', className)} />;
}

/** Light leaks and fog: soft washes that drift across with the scroll. */
function Wash({ kind, className }: { kind: 'leaks' | 'fog'; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { on } = useDepth();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const x = useTransform(scrollYProgress, [0, 1], kind === 'fog' ? ['-12%', '12%'] : ['-20%', '25%']);
  const x2 = useTransform(scrollYProgress, [0, 1], kind === 'fog' ? ['10%', '-14%'] : ['18%', '-22%']);
  return (
    <div ref={ref} aria-hidden="true" data-fit-allow="" className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      <motion.div className={kind === 'fog' ? 'kit-fog kit-fog-a' : 'kit-leak kit-leak-a'} style={on ? { x } : undefined} />
      <motion.div className={kind === 'fog' ? 'kit-fog kit-fog-b' : 'kit-leak kit-leak-b'} style={on ? { x: x2 } : undefined} />
    </div>
  );
}
