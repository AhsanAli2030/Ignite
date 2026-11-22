'use client';

/**
 * Example ideas typing themselves into an empty composer, one after another, so a person sees the kind of thing they
 * can describe. Still (the first example) under reduced motion, and paused while the tab is hidden.
 */
import { useEffect, useState } from 'react';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';

const TYPE_MS = 34;
const ERASE_MS = 16;
const HOLD_MS = 1700;

export function useTypewriter(lines: string[], on: boolean): string {
  const reduced = useReducedMotion();
  const [state, setState] = useState({ i: 0, n: 0, erasing: false });
  useEffect(() => {
    if (!on || reduced || !lines.length) return;
    const line = lines[state.i % lines.length];
    const done = state.n >= line.length;
    const delay = state.erasing ? ERASE_MS : done ? HOLD_MS : TYPE_MS + (Math.random() < 0.08 ? 120 : 0);
    const t = setTimeout(() => {
      if (document.hidden) return setState((s) => ({ ...s }));
      setState((s) => {
        if (s.erasing) return s.n <= 0 ? { i: s.i + 1, n: 0, erasing: false } : { ...s, n: s.n - 1 };
        return s.n >= line.length ? { ...s, erasing: true } : { ...s, n: s.n + 1 };
      });
    }, delay);
    return () => clearTimeout(t);
  }, [on, reduced, lines, state]);
  if (!lines.length) return '';
  if (reduced || !on) return lines[0];
  return lines[state.i % lines.length].slice(0, state.n);
}

/** The typed example over an empty composer, with a caret; it sits where the person's own words will go. */
export function TypewriterLine({ text, className }: { text: string; className?: string }) {
  return (
    <span aria-hidden className={className}>
      {text}
      <span className="ml-0.5 inline-block h-[0.95em] w-[2px] translate-y-[0.12em] bg-foreground/50 motion-safe:animate-pulse" />
    </span>
  );
}
