'use client';

import { useMotionValueEvent } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../cn';
import { ease, span, useDepthCamera } from './camera';
import { depthModel, planesOf, sitePicture } from './media';

export interface BreakdownPart {
  /** The part alone, on nothing (a transparent PNG or WebP). */
  src: string;
  /** Its box on the frame, 0 to 1: [x, y, w, h]. Default: the whole frame. */
  box?: [number, number, number, number];
  /** Where it goes when the whole comes apart: across, down (fractions of the frame) and towards the camera (-1 to 1). */
  out: [number, number, number];
  /** Where its leader line starts, 0 to 1 of the frame. Default: its box's middle. */
  anchor?: [number, number];
}

export interface BreakdownItem {
  title: string;
  text?: string;
  /** Which part it is about: its number (1 = the first part, farthest away). Default: the item's own place. */
  part?: number | string;
}

export interface PartsBreakdownProps {
  /** `model:<key>`: a model Studio took apart. Or give `scene` (a prepared photo's planes) or your own `parts`. */
  model?: string;
  scene?: string;
  parts?: BreakdownPart[];
  /** The whole, for the first frame (a model's own is used when there is one). */
  whole?: string;
  /** One card a part, three to eight: what that part is and why it matters. */
  items: BreakdownItem[];
  heading?: string;
  eyebrow?: string;
  /** explode: every part out from the middle; stack: lifted into a column, like a cutaway; peel: front to back, in turn. */
  variant?: 'explode' | 'stack' | 'peel';
  tone?: 'canvas' | 'surface' | 'ink' | 'cinema';
  alt?: string;
  className?: string;
}

type Part = Required<BreakdownPart>;

/** The parts, from whatever was given. */
function resolve(p: Pick<PartsBreakdownProps, 'model' | 'scene' | 'parts' | 'whole'>): { parts: Part[]; whole?: string; alt: string } {
  const full: [number, number, number, number] = [0, 0, 1, 1];
  if (p.parts?.length) return { parts: p.parts.map((x) => ({ box: full, anchor: [x.box ? x.box[0] + x.box[2] / 2 : 0.5, x.box ? x.box[1] + x.box[3] / 2 : 0.5], ...x })), whole: p.whole, alt: '' };
  const m = depthModel(p.model);
  if (m?.cut) return { parts: m.cut.parts.map((x) => ({ src: x.src, box: x.box, anchor: x.anchor, out: x.out })), whole: p.whole ?? m.cut.whole, alt: m.alt };
  const pic = sitePicture(p.scene);
  if (pic) {
    // a photo's planes come apart straight towards the camera, nearest first, each a little higher than the last
    const planes = planesOf(pic);
    return { parts: planes.map((pl, i) => ({ src: pl.src, box: full, anchor: [0.5, 0.25 + 0.5 * (i / Math.max(1, planes.length - 1))], out: [0, -0.06 * i, 1 - pl.z] })), whole: p.whole ?? pic.photo, alt: pic.alt };
  }
  return { parts: [], whole: p.whole, alt: '' };
}

/** Where each part sits, as the whole comes apart (`sep` 0 to 1) in the chosen way. */
function placeAll(parts: Part[], variant: NonNullable<PartsBreakdownProps['variant']>, sep: number, phone: boolean) {
  const n = parts.length;
  // a model's own ways out can be timid (one long strap sets the scale and the rest barely move): parts go, on average,
  // a quarter of the frame
  const mean = Math.max(0.02, parts.reduce((a, p) => a + Math.hypot(p.out[0], p.out[1]), 0) / Math.max(1, n));
  const reach = (phone ? 0.75 : 1) * Math.min(3.5, Math.max(1, 0.26 / mean));
  return parts.map((pt, i) => {
    if (variant === 'stack') {
      // lifted into a column, farthest at the bottom
      const cy = pt.box[1] + pt.box[3] / 2;
      const target = 0.82 - (0.64 * i) / Math.max(1, n - 1);
      return { x: pt.out[0] * 0.25 * sep * reach, y: (target - cy) * sep * reach, z: (i - (n - 1) / 2) * 60 * sep };
    }
    if (variant === 'peel') {
      // the nearest leaves first, then the next: each on its own share of the way
      const order = n - 1 - i;
      const own = ease(span(sep, order / (n + 1), (order + 2) / (n + 1)));
      return { x: (pt.out[0] * 0.7 + 0.12 * (order % 2 ? -1 : 1)) * own * reach, y: (pt.out[1] * 0.7 - 0.08) * own * reach, z: (220 + pt.out[2] * 140) * own };
    }
    return { x: pt.out[0] * sep * reach, y: pt.out[1] * sep * reach, z: pt.out[2] * 420 * sep };
  });
}

/** How much smaller the stage must be at full separation for every part to stay in the frame, and where its middle goes. */
function fitOf(parts: Part[], variant: NonNullable<PartsBreakdownProps['variant']>, phone: boolean) {
  const at = placeAll(parts, variant, 1, phone);
  let x0 = 0, y0 = 0, x1 = 1, y1 = 1;
  parts.forEach((p, i) => {
    x0 = Math.min(x0, p.box[0] + at[i].x); y0 = Math.min(y0, p.box[1] + at[i].y);
    x1 = Math.max(x1, p.box[0] + p.box[2] + at[i].x); y1 = Math.max(y1, p.box[1] + p.box[3] + at[i].y);
  });
  return { scale: Math.min(1, 0.96 / Math.max(x1 - x0, y1 - y0)), dx: 0.5 - (x0 + x1) / 2, dy: 0.5 - (y0 + y1) / 2 };
}

/**
 * Something taken apart as the page scrolls. The section pins; the whole object comes apart into its parts in depth
 * while the stage turns a little, then each part in turn is lit and a line draws out from it to its card, and at the
 * end the parts come back together. From a model Studio took apart (`model`), a prepared photo's planes (`scene`), or
 * your own cut-out layers (`parts`). Without JavaScript and under reduced motion: the parts laid out apart, still,
 * numbered, beside every card. Once on a site, never first on a page. No `overflow-hidden` on any ancestor: it breaks
 * the pin.
 */
export function PartsBreakdown({ model, scene, parts: own, whole: wholeSrc, items, heading, eyebrow, variant = 'explode', tone = 'ink', alt, className }: PartsBreakdownProps) {
  const ref = useRef<HTMLElement>(null);
  const cam = useDepthCamera(ref, { offset: ['start start', 'end end'] });
  const { on, phone, progress, raw, lookX } = cam;
  const { parts, whole, alt: ownAlt } = useMemo(() => resolve({ model, scene, parts: own, whole: wholeSrc }), [model, scene, own, wholeSrc]);
  const list = items.slice(0, 8);
  const partOf = (k: number) => {
    const n = Number(list[k]?.part);
    return Math.max(0, Math.min(parts.length - 1, Number.isFinite(n) && n >= 1 ? n - 1 : k));
  };
  const fit = useMemo(() => fitOf(parts, variant, phone), [parts, variant, phone]);
  const [active, setActive] = useState(-1);

  const stage = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const wholeRef = useRef<HTMLImageElement>(null);
  const partRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const cardRefs = useRef<(HTMLLIElement | null)[]>([]);
  const line = useRef<SVGPathElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  const draw = useCallback(() => {
    const p = progress.get();
    const sep = ease(span(p, 0.05, 0.28)) * (1 - ease(span(p, 0.9, 0.99)));
    const at = placeAll(parts, variant, sep, phone);
    const box = stage.current?.getBoundingClientRect();
    const S = box?.width ?? 600;
    const sc = 1 + (fit.scale - 1) * sep;
    if (inner.current) {
      const ry = -16 + 30 * p + lookX.get() * 6;
      const rx = (variant === 'stack' ? 22 : 9) * Math.max(sep, 0.25) - 2 * p;
      inner.current.style.transform = `translate3d(${fit.dx * sep * S}px, ${fit.dy * sep * S}px, 0) scale(${sc}) rotateX(${rx}deg) rotateY(${ry * Math.max(sep, 0.3)}deg)`;
    }
    if (wholeRef.current) wholeRef.current.style.opacity = String(1 - span(sep, 0, 0.04));
    const step = list.length ? span(p, 0.3, 0.88) * list.length : -1;
    const k = p < 0.3 || p > 0.9 ? -1 : Math.min(list.length - 1, Math.floor(step));
    const lit = k >= 0 ? partOf(k) : -1;
    at.forEach((a, i) => {
      const el = partRefs.current[i];
      if (!el) return;
      el.style.transform = `translate3d(${a.x * S}px, ${a.y * S}px, ${a.z}px)`;
      el.dataset.lit = lit < 0 ? '' : lit === i ? 'on' : 'off';
    });
    setActive(k);
    // the leader line: from the lit part's dot to its card, drawn on over the first part of its turn
    const path = line.current;
    if (!path || !svg.current) return;
    const dot = lit >= 0 ? dotRefs.current[lit] : null;
    const card = k >= 0 ? cardRefs.current[k] : null;
    if (!dot || !card) { path.style.opacity = '0'; return; }
    const o = svg.current.getBoundingClientRect();
    const a = dot.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const ax = a.left + a.width / 2 - o.left, ay = a.top + a.height / 2 - o.top;
    const toSide = !phone;
    const cx = toSide ? c.left - o.left - 10 : c.left + c.width / 2 - o.left;
    const cy = toSide ? c.top + Math.min(28, c.height / 2) - o.top : c.top - o.top - 8;
    const mx = toSide ? ax + (cx - ax) * 0.55 : ax;
    const my = toSide ? ay : ay + (cy - ay) * 0.55;
    path.setAttribute('d', `M${ax} ${ay} L${mx} ${my} L${cx} ${cy}`);
    const local = step - Math.floor(step);
    path.style.opacity = '1';
    path.style.strokeDashoffset = String(1 - ease(span(local, 0.02, 0.35)));
  }, [progress, parts, variant, phone, fit, lookX, list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useMotionValueEvent(progress, 'change', () => on && draw());
  useMotionValueEvent(lookX, 'change', () => on && draw());
  useEffect(() => {
    if (!on) return;
    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [on, draw]);
  void raw;

  // still: apart, flat, numbered
  const still = placeAll(parts, variant === 'peel' ? 'explode' : variant, 0.55, phone);
  const stillFit = fitOf(parts, variant === 'peel' ? 'explode' : variant, phone);
  const stillScale = 1 + (stillFit.scale - 1) * 0.55;
  const numbered = new Set(list.map((_, k) => partOf(k)));

  const Stage = (
    <div ref={stage} className="relative mx-auto aspect-square w-full max-w-[min(82svh,46rem)]" style={on ? { perspective: '1400px' } : undefined}>
      <div ref={inner} className="absolute inset-0" style={on ? { transformStyle: 'preserve-3d' } : { transform: `translate(${stillFit.dx * 55}%, ${stillFit.dy * 55}%) scale(${stillScale})` }}>
        {parts.map((pt, i) => (
          <div
            key={i}
            ref={(el) => { partRefs.current[i] = el; }}
            className="kit-part absolute"
            style={{ left: `${pt.box[0] * 100}%`, top: `${pt.box[1] * 100}%`, width: `${pt.box[2] * 100}%`, height: `${pt.box[3] * 100}%`, transform: on ? undefined : `translate(${still[i].x * 100}cqw, ${still[i].y * 100}cqw)` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pt.src} alt="" draggable={false} className="h-full w-full select-none object-contain" loading="lazy" decoding="async" />
            {numbered.has(i) && (
              <span
                ref={(el) => { dotRefs.current[i] = el; }}
                aria-hidden="true"
                data-fit-skip=""
                className="kit-part-dot absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[0.7rem] font-semibold"
                style={{ left: `${((pt.anchor[0] - pt.box[0]) / pt.box[2]) * 100}%`, top: `${((pt.anchor[1] - pt.box[1]) / pt.box[3]) * 100}%` }}
              >
                {list.findIndex((_, k) => partOf(k) === i) + 1}
              </span>
            )}
          </div>
        ))}
        {whole && on && (
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={wholeRef} src={whole} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain" decoding="async" />
        )}
      </div>
    </div>
  );

  const Cards = (
    <div className="flex flex-col gap-5">
      {(eyebrow || heading) && (
        <div>
          {eyebrow && <p className="text-sm font-medium uppercase tracking-[0.14em] text-muted">{eyebrow}</p>}
          {heading && <h2 className="mt-2 font-heading text-title">{heading}</h2>}
        </div>
      )}
      <ol className="flex flex-col gap-3">
        {list.map((it, k) => {
          const shown = !on || !phone || k === Math.max(0, active);
          return (
            <li
              key={k}
              ref={(el) => { cardRefs.current[k] = el; }}
              aria-current={on && k === active ? 'step' : undefined}
              data-fit-skip={on && phone && !shown ? '' : undefined}
              className={cn('kit-part-card rounded-site border border-rule px-4 py-3 transition-colors duration-300', !shown && 'hidden', on && k === active && 'border-mark bg-surface')}
            >
              <p className="flex items-baseline gap-3">
                <span className="font-heading text-sm tabular-nums text-mark-text">{String(k + 1).padStart(2, '0')}</span>
                <span className={cn('font-heading text-lg leading-snug', on && k !== active && 'text-muted')}>{it.title}</span>
              </p>
              {it.text && <p className={cn('mt-1 pl-8 text-sm text-muted', on && !phone && k !== active && 'hidden md:block')}>{it.text}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );

  if (!on) {
    return (
      <section ref={ref} data-tone={tone} data-depth="" className={cn('relative py-[clamp(4rem,10vh,7rem)]', className)} aria-label={heading ?? alt ?? ownAlt}>
        <div className="mx-auto grid w-full max-w-[84rem] items-center gap-10 px-[var(--gutter)] md:grid-cols-[1.2fr_1fr]">
          <div className="[container-type:inline-size]" role="img" aria-label={alt ?? ownAlt}>{Stage}</div>
          {Cards}
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} data-tone={tone} data-depth="" className={cn('relative', className)} style={{ height: `${(list.length + 2) * 75}svh` }} aria-label={heading ?? alt ?? ownAlt}>
      <div className="sticky top-0 flex h-svh items-center">
        <div className="mx-auto grid w-full max-w-[84rem] items-center gap-6 px-[var(--gutter)] pt-[var(--header-height,0px)] md:grid-cols-[1.2fr_1fr] md:gap-12">
          <div role="img" aria-label={alt ?? ownAlt} className="max-md:mx-auto max-md:w-[min(100%,46svh)]">{Stage}</div>
          {Cards}
        </div>
        <svg ref={svg} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          <path ref={line} className="kit-callout-line" pathLength={1} strokeDasharray="1" strokeDashoffset="1" style={{ opacity: 0 }} />
        </svg>
      </div>
    </section>
  );
}
