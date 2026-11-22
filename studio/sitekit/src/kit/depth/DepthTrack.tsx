'use client';

import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { Scenery } from './Scenery';
import type { LandscapeKind } from './world';
import { useDepthCamera } from './camera';

export interface TrackItem {
  title: string;
  text?: string;
  eyebrow?: string;
  media?: string;
}

export interface DepthTrackProps {
  /** Four to ten panels. */
  items: TrackItem[];
  heading?: string;
  tone?: 'canvas' | 'surface' | 'ink' | 'cinema';
  /** On a site whose world is drawn: a panel with no picture shows a small drawn view of that world. */
  scenery?: LandscapeKind;
  className?: string;
}

function Panel({ item, i, n, x, width, view, active, scenery }: { item: TrackItem; i: number; n: number; x: MotionValue<number>; width: number; view: number; active: boolean; scenery?: LandscapeKind }) {
  // how far this panel's middle is from the screen's middle, in screens: it swings in depth as it passes
  const off = useTransform(x, (v) => (v + (i + 0.5) * width - view / 2) / Math.max(1, view));
  const rotateY = useTransform(off, [-1, 0, 1], [18, 0, -18]);
  const z = useTransform(off, [-1, 0, 1], [-180, 0, -180]);
  const drift = useTransform(off, [-1, 1], ['8%', '-8%']);
  return (
    <motion.article
      tabIndex={0}
      aria-roledescription="slide"
      aria-label={`${i + 1} of ${n}: ${item.title}`}
      data-fit-skip={active ? undefined : ''}
      className="kit-track-panel relative flex shrink-0 flex-col justify-end overflow-hidden rounded-site bg-surface outline-offset-4"
      style={{ width, height: 'min(68svh, 40rem)', rotateY, z }}
      data-index={i}
    >
      {item.media && (
        <motion.div className="absolute -inset-x-[10%] inset-y-0" style={{ x: drift }}>
          <Photo src={item.media} alt="" fill sizes="70vw" />
        </motion.div>
      )}
      {!item.media && scenery && (
        <motion.div className="absolute -inset-x-[10%] inset-y-0" style={{ x: drift }}>
          <Scenery kind={scenery} seed={item.title} className="h-full w-full" />
        </motion.div>
      )}
      <div className={cn('relative p-6 md:p-8', (item.media || scenery) && 'kit-track-words')} data-tone={item.media || scenery ? 'cinema' : undefined}>
        {item.eyebrow && <p className="text-sm uppercase tracking-[0.14em] text-muted">{item.eyebrow}</p>}
        <h3 className="mt-1 font-heading text-[clamp(1.6rem,1rem+2vw,2.8rem)] leading-tight">{item.title}</h3>
        {item.text && <p className="mt-2 max-w-md text-muted">{item.text}</p>}
      </div>
    </motion.article>
  );
}

/**
 * A row of panels the page scrolls sideways: the section pins and scrolling down carries the row across, each panel
 * swinging in depth as it passes the middle while its picture drifts inside it. Every panel can be reached by keyboard
 * (focusing one scrolls to it). A plain grid without JavaScript and under reduced motion. No `overflow-hidden` on any
 * ancestor: it breaks the pin.
 */
export function DepthTrack({ items, heading, tone = 'canvas', scenery, className }: DepthTrackProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone, progress, raw } = useDepthCamera(ref, { offset: ['start start', 'end end'], look: false });
  const list = items.slice(0, 10);
  const [view, setView] = useState(1280);
  useEffect(() => {
    const size = () => setView(window.innerWidth);
    size();
    window.addEventListener('resize', size);
    return () => window.removeEventListener('resize', size);
  }, []);
  const width = Math.round(view * (phone ? 0.8 : 0.42));
  const gap = phone ? 20 : 56;
  const track = list.length * (width + gap) - gap;
  const travel = Math.max(0, track - view + (phone ? 40 : 160));
  const x = useTransform(progress, [0, 1], [phone ? 20 : 80, (phone ? 20 : 80) - travel]);
  const [active, setActive] = useState(0);
  useMotionValueEvent(raw, 'change', (v) => setActive(Math.min(list.length - 1, Math.round(v * (list.length - 1)))));

  // a panel reached by keyboard: scroll the page to where the row shows it
  const focus = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const length = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + (list.length > 1 ? i / (list.length - 1) : 0) * length, behavior: 'instant' as ScrollBehavior });
  };

  if (!on) {
    return (
      <section ref={ref} data-tone={tone} className={cn('relative py-[clamp(4rem,10vh,7rem)]', className)}>
        <div className="mx-auto max-w-[84rem] px-[var(--gutter)]">
          {heading && <h2 className="mb-8 font-heading text-title">{heading}</h2>}
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((it, i) => (
              <li key={i} className="overflow-hidden rounded-site bg-surface">
                {it.media && <Photo src={it.media} alt="" aspect="4/3" sizes="(min-width: 1024px) 33vw, 50vw" />}
                {!it.media && scenery && <Scenery kind={scenery} seed={it.title} className="aspect-[4/3]" />}
                <div className="p-5">{it.eyebrow && <p className="text-sm text-muted">{it.eyebrow}</p>}<h3 className="font-heading text-xl">{it.title}</h3>{it.text && <p className="mt-1 text-muted">{it.text}</p>}</div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} data-tone={tone} data-depth="" aria-roledescription="carousel" aria-label={heading} className={cn('relative', className)} style={{ height: `${Math.max(2.5, list.length * 0.7) * 100}svh` }}>
      <div className="sticky top-0 flex h-svh flex-col justify-center gap-8 overflow-x-clip pt-[var(--header-height,0px)]">
        {heading && <h2 className="px-[var(--gutter)] font-heading text-title">{heading}</h2>}
        <div style={{ perspective: '1400px' }}>
          <motion.div className="flex" style={{ x, gap, transformStyle: 'preserve-3d' }} onFocus={(e) => { const i = Number((e.target as HTMLElement).dataset.index); if (Number.isFinite(i)) focus(i); }}>
            {list.map((it, i) => <Panel key={i} item={it} i={i} n={list.length} x={x} width={width} view={view} active={i === active} scenery={scenery} />)}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
