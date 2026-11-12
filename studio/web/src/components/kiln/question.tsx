'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';

export type QuestionOption = {
  /** The answer, a few words. */
  t: string;
  /** What the answer will change, in the first person ("I'll add it to their next invoice."). */
  d?: string;
  /** Not an answer but a way past the question ("Decide for me"): set apart from the answers, and quieter. */
  quiet?: boolean;
};

const TYPING = 'input, textarea, select, [contenteditable]';

/**
 * 1–N pick the open question's answer, but never while the person is typing (a "1" in the composer is a "1") and never with a
 * modifier held. Document-level, so it works wherever focus is. The interview (thread/interview.tsx) installs it for the open
 * question; `<Thread answers>` does for a thread's own.
 */
export function useAnswerKeys(count: number, onPick: (i: number) => void, enabled = true) {
  const latest = useRef(onPick);
  useEffect(() => { latest.current = onPick; });
  useEffect(() => {
    if (!enabled || count < 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || !/^[1-9]$/.test(e.key) || +e.key > count) return;
      if ((e.target as Element | null)?.closest?.(TYPING)) return;
      e.preventDefault();
      latest.current(+e.key - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [count, enabled]);
}

/**
 * Kiln Question: one thing asked about the person's business, two to five answers to tap (typing stays available in the
 * composer). `picked` is the chosen answer and `locked` freezes the list while Studio writes it down (the others step back).
 * `enter`: the title and answers rise in, 35ms apart, as the next question does. The keys 1–N are `useAnswerKeys`.
 * `title` may be '': what Studio said was too long to be one, and is read above the answers at reading size.
 * `onPreview`: the answer being pointed at (interview-v2's `wanted`): the option under the pointer, else the focused one, else null. The gaps
 * between options keep the last one; leaving the list, or focus leaving the options, ends it. A locked list previews nothing.
 */
export function Question({ title, options, onPick, onPreview, locked, picked, meta, onSkip, enter, className }: {
  title: string;
  options: QuestionOption[];
  onPick: (i: number) => void;
  onPreview?: (i: number | null) => void;
  locked?: boolean;
  picked?: number | null;
  /** "Rules · 6 of about 10": the part of the brief it fills and a count. */
  meta?: { part: string; of: string };
  /** Only when the question is optional. */
  onSkip?: () => void;
  enter?: boolean;
  /** The screen's layout class (its place in the thread). */
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!enter || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rise = (e: Element, delay: number) => e.animate({ opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: 220, delay, easing: 'cubic-bezier(.23, 1, .32, 1)', fill: 'backwards' });
    const title = el.querySelector('.k-question__title');
    if (title) rise(title, 0);
    el.querySelectorAll('.k-option').forEach((o, i) => rise(o, 40 + i * 35));
  }, [enter]);

  const over = useRef<number | null>(null);   // the option under the pointer
  const shown = useRef<number | null>(null);   // what onPreview was last told
  const preview = () => {
    if (!onPreview || locked) return;
    const focused = [...(root.current?.querySelectorAll('.k-option') ?? [])].indexOf(document.activeElement as Element);
    const next = over.current ?? (focused >= 0 ? focused : null);
    if (next !== shown.current) onPreview((shown.current = next));
  };
  // the list locks when an answer is picked and opens again if the turn fails: what the host was told is out of date either way, so on opening the answer under
  // the pointer (or focused) is previewed at once, not only once the pointer moves
  const again = useRef(preview);
  useEffect(() => { again.current = preview; });
  useEffect(() => { shown.current = null; if (!locked) again.current(); }, [locked]);

  return (
    <div className={cn('k-question', className)} ref={root}>
      {meta && <div className="k-question__meta"><span>{meta.part}</span><span>·</span><span className="k-num">{meta.of}</span></div>}
      {title && <h2 className="k-question__title">{title}</h2>}
      <div className="k-options" data-locked={locked ? '' : undefined} onPointerLeave={() => { over.current = null; preview(); }}>
        {options.map((o, i) => (
          <button
            key={i} type="button" className="k-option" data-quiet={o.quiet ? '' : undefined} aria-pressed={picked === i} onClick={() => { if (!locked) onPick(i); }}
            onPointerEnter={(e) => { if (e.pointerType === 'touch') return; over.current = i; preview(); }}
            onFocus={() => preview()}
            onBlur={(e) => { if (!(e.relatedTarget as Element | null)?.closest?.('.k-option')) preview(); }}
          >
            <span className="k-kbd k-kbd--hint">{i + 1}</span>
            <span>
              <span className="k-option__title">{o.t}</span>
              {o.d && <span className="k-option__desc">{o.d}</span>}
            </span>
            <Icon name="check" className="k-option__tick" />
          </button>
        ))}
      </div>
      {onSkip && (
        <div className="k-question__foot">
          <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={onSkip}><span className="k-btn__label">Skip for now</span></button>
        </div>
      )}
    </div>
  );
}
