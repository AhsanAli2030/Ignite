'use client';

import { useEffect, useRef } from 'react';
import type { AskControl, PickOf } from 'studio-shared';
import type { Line } from '../line';
import type { Sent } from './index';

/** What every control is given: the open question, its control (the kind it is registered for), and the page's side of the turn. Indexes are into `line.options`. */
export type Ctl = {
  line: Line;
  control: AskControl;
  locked: boolean;
  sent: PickOf | null;
  enter: boolean;
  answer: (a: Sent) => void;
  preview: (on: number[] | null) => void;
};

const TYPING = 'input, textarea, select, [contenteditable]';

/**
 * Keys for the open question, at document level: never while the person types (a "1" in the composer is a "1"), never with a modifier held, and an Enter on a
 * focused button or link is that button's own. `on` returns true when it took the key. Null: no keys (an answer is being read).
 */
export function useKeys(on: ((e: KeyboardEvent) => boolean | void) | null) {
  const latest = useRef(on);
  useEffect(() => { latest.current = on; });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const h = latest.current, t = e.target as Element | null;
      if (!h || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (t?.closest?.(TYPING) || (e.key === 'Enter' && t?.closest?.('button, a'))) return;
      if (h(e)) e.preventDefault();
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);
}

/**
 * Tells the page which options to ghost, when that changes: `on` (null or empty: none, and always none while locked). The page's `preview` may be a new function
 * each render; only a change of the list is told. A control that goes away takes its ghost back.
 */
export function usePreview(preview: (on: number[] | null) => void, locked: boolean, on: number[] | null) {
  const key = locked || !on?.length ? '' : on.join(',');
  const told = useRef(''), tell = useRef(preview);
  useEffect(() => { tell.current = preview; });
  useEffect(() => { if (key !== told.current) { told.current = key; tell.current(key ? key.split(',').map(Number) : null); } }, [key]);
  useEffect(() => () => { if (told.current) { told.current = ''; tell.current(null); } }, []);
}

/** A stop's label in the middle of a sentence ("Choose notes"), left alone when it is not a plain capitalised word or words (an acronym, a name). */
export const lower = (s: string) => (/^[A-Z][a-z]/.test(s) && !/[A-Z]/.test(s.slice(1)) ? s[0].toLowerCase() + s.slice(1) : s);
