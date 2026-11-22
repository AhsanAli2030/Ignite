'use client';

/**
 * Kit element `tour`: first-run coachmarks. Each step points at a part of the page (a CSS selector, usually an
 * element's `id`) and says what it is for; Next, Back, Skip. It starts by itself the first time someone opens the page
 * (or only from its button), and once finished or skipped it stays away, remembered for that person (their account's
 * preferences, so not again on another device). A step whose target isn't on the page is passed by.
 * - `popover`: a card beside the part, with a ring round it.
 * - `spotlight`: the rest of the page dimmed, the part lit, the card beside it.
 * - `sheet`: the steps in a card at the bottom of the screen, the part ringed (phones, dense screens).
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import { Compass, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { useRemembered } from './remember';
import { t } from './text';

interface TourStep {
  target?: string;
  title: string;
  text?: string;
}

export interface TourProps extends ElBase {
  /** names the tour: what is remembered as seen */
  id: string;
  steps: TourStep[];
  /** start by itself the first time (default on) */
  auto?: boolean;
  /** a "Take the tour" button where the element is (default on) */
  button?: boolean;
  label?: string;
}

type Box = { top: number; left: number; width: number; height: number };

function useTargetBox(selector: string | undefined, on: boolean): Box | null | undefined {
  const [box, setBox] = React.useState<Box | null | undefined>(undefined);
  React.useLayoutEffect(() => {
    if (!on) return;
    if (!selector) return setBox(null);
    let el: Element | null = null;
    try {
      el = document.querySelector(selector);
    } catch {
      el = null;
    }
    if (!el) return setBox(null);
    el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const measure = () => {
      const r = el!.getBoundingClientRect();
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    const tick = setTimeout(measure, 350);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      clearTimeout(tick);
    };
  }, [selector, on]);
  return box;
}

export function ElTour({ v, variant = 'popover', studio, parts, className, id, steps, auto = true, button = true, label }: TourProps) {
  const [seen, remember, known] = useRemembered(`tour:${id}`, !!v.user);
  const [open, setOpen] = React.useState(false);
  const [i, setI] = React.useState(0);
  const [mounted, setMounted] = React.useState(false);
  const card = React.useRef<HTMLDivElement>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  React.useEffect(() => setMounted(true), []);
  // the first visit starts it, once the page has drawn (and the person is known)
  React.useEffect(() => {
    if (!auto || !known || seen || open || v.user === undefined) return;
    const go = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(go);
  }, [auto, known, seen, open, v.user]);
  const step = steps[i];
  const box = useTargetBox(step?.target, open);
  // a step whose part isn't on the page is passed by
  React.useEffect(() => {
    if (open && step?.target && box === null) {
      if (i < steps.length - 1) setI(i + 1);
    }
  }, [open, step, box, i, steps.length]);
  React.useEffect(() => {
    if (open) card.current?.focus();
  }, [open, i]);
  const finish = React.useCallback(
    (how: 'done' | 'skipped') => {
      setOpen(false);
      setI(0);
      void remember(how);
      opener.current?.focus();
    },
    [remember],
  );
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish('skipped');
      if (e.key === 'ArrowRight') setI((x) => Math.min(x + 1, steps.length - 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(x - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, finish, steps.length]);

  const start = (e: React.MouseEvent<HTMLButtonElement>) => {
    opener.current = e.currentTarget;
    setI(0);
    setOpen(true);
  };
  const last = i === steps.length - 1;
  const pad = 6;
  const ring = box ? { top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 } : null;
  const sheet = variant === 'sheet' || !ring;
  // the card goes below the part when there is room, else above; never off the screen
  const place = (): React.CSSProperties => {
    if (sheet || !ring) return {};
    const w = Math.min(340, window.innerWidth - 24);
    // the card's own height (the last one drawn; a step's words change it little)
    const h = card.current?.offsetHeight || 200;
    const below = ring.top + ring.height + 12;
    const top = below + h < window.innerHeight ? below : Math.max(12, ring.top - 12 - h);
    const left = Math.min(Math.max(12, ring.left), window.innerWidth - w - 12);
    return { position: 'fixed', top, left, width: w };
  };

  const layer =
    open && step && mounted
      ? createPortal(
          <div className="fixed inset-0 z-[60]" aria-hidden={false}>
            {variant === 'spotlight' && ring ? (
              <div className="pointer-events-none fixed rounded-xl transition-all duration-300 motion-reduce:transition-none" style={{ ...ring, boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.55)' }} />
            ) : (
              <div className="fixed inset-0" onClick={() => undefined} />
            )}
            {ring && <div {...part('tour', 'ring', parts, 'pointer-events-none fixed rounded-xl ring-2 ring-primary ring-offset-2 ring-offset-background transition-all duration-300 motion-reduce:transition-none')} style={ring} />}
            <div
              ref={card}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`tour-${id}-title`}
              aria-describedby={step.text ? `tour-${id}-text` : undefined}
              tabIndex={-1}
              style={place()}
              {...part('tour', 'card', parts, cn('grid gap-3 rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-2xl outline-none', sheet && 'fixed inset-x-3 bottom-3 mx-auto max-w-lg'))}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="grid gap-1">
                  <span className="text-xs font-medium tabular-nums text-muted-foreground" aria-live="polite">
                    {t('el.tour.stepOf', { step: String(i + 1), count: String(steps.length) })}
                  </span>
                  <h2 id={`tour-${id}-title`} className="text-base font-semibold">
                    {step.title}
                  </h2>
                </div>
                <button type="button" onClick={() => finish('skipped')} aria-label={t('el.tour.skip')} className="-mr-1 -mt-1 flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              {step.text && (
                <p id={`tour-${id}-text`} className="text-sm leading-relaxed text-muted-foreground">
                  {step.text}
                </p>
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1" aria-hidden>
                  {steps.map((_, k) => (
                    <span key={k} className={cn('h-1.5 rounded-full transition-all', k === i ? 'w-4 bg-primary' : 'w-1.5 bg-muted-foreground/30')} />
                  ))}
                </div>
                <div className="flex gap-2">
                  {i > 0 && (
                    <button type="button" onClick={() => setI(i - 1)} className="h-8 rounded-md px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                      {t('common.back')}
                    </button>
                  )}
                  <button type="button" onClick={() => (last ? finish('done') : setI(i + 1))} {...part('tour', 'next', parts, 'h-8 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2')}>
                    {last ? t('el.tour.done') : t('common.next')}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {button && (
        <button
          type="button"
          onClick={start}
          {...part('tour', 'button', parts, cn('inline-flex h-9 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', className))} data-studio={studio}
        >
          <Compass className="h-4 w-4" aria-hidden /> {label ?? t('el.tour.take')}
        </button>
      )}
      {layer}
    </>
  );
}
