'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { AskControl, PickOf } from 'studio-shared';
import type { Line } from '../line';
import type { Sent, Take } from './index';

/** What every control is given: the open question, its control (the kind it is registered for), and the page's side of the turn. Indexes are into `line.options`. */
export type Ctl = {
  line: Line;
  control: AskControl;
  locked: boolean;
  sent: PickOf | null;
  enter: boolean;
  /** One answer per mounted question: a second one, from a key or a press, is ignored until the host unlocks the control again. */
  answer: (a: Sent) => void;
  preview: (on: number[] | null) => void;
  /** The element the control is drawn in: the keys are found by it (which control holds focus, whether a dialog is over it). */
  root: RefObject<HTMLElement | null>;
  /** An answer has been sent from this question (true from the moment it is, a commit before the host locks the control). */
  answered: RefObject<boolean>;
  /** Embedded in a form that sends it (index.tsx `Props.take`): no send button of its own, and what it shows is taken through this (`useTake`). */
  take?: RefObject<Take | null>;
};

/**
 * Keeps an embedded control's `take` reading what it shows as of its latest render: `read`, or null while there is nothing to take (it is locked). A control that
 * goes takes its read with it, unless another has set its own since: a tab's control gives way to the next tab's in one commit. Not embedded (no `take`): nothing.
 */
export function useTake(take: RefObject<Take | null> | undefined, read: Take | null) {
  useLayoutEffect(() => {
    if (!take) return;
    take.current = read;
    return () => { if (take.current === read) take.current = null; };
  });
}

/**
 * What the person had set on a question's control when they sent it (the ticks, the stop, the number), by the question's id. While Studio reads, the wait takes the
 * question's place; a turn that fails draws the question again, and it comes back as they left it, not as Studio first proposed it: Send pressed again sends what they chose.
 */
const left = new Map<string, unknown>();
export const leftAs = <T,>(id: string) => left.get(id) as T | undefined;
export const leaveAs = (id: string, state: unknown) => { left.set(id, state); };

/** What the person types in: the keys are theirs. A `contenteditable="false"` is not one. */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** What a key does on its own: Enter presses a button or follows a link, so from one outside the control it is that element's. */
const OWN = 'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="radio"], [role="tab"], [role="menuitem"], [role="option"]';

type Handler = (e: KeyboardEvent) => boolean | void;
type Entry = { root: RefObject<HTMLElement | null>; on: RefObject<Handler | null> };
/** The controls that take keys, in the order they mounted. */
const entries: Entry[] = [];

/** A modal is open over the control: it is inert (the dialog makes the page behind it so), or a modal dialog that does not hold it is open. */
function covered(root: Element) {
  if (root.closest('[inert]')) return true;
  return Array.from(document.querySelectorAll('dialog:modal, [aria-modal="true"]')).some((m) => !m.contains(root) && !m.closest('[inert]'));
}

function down(e: KeyboardEvent) {
  if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  const t = e.target instanceof Element ? e.target : null;
  if (t?.closest(TYPING)) return;
  // only one control takes the keys: the one that holds focus, else the last that mounted and is not locked
  const live = entries.filter((x) => x.on.current && x.root.current?.isConnected);
  const entry = live.find((x) => t && x.root.current!.contains(t)) ?? live.at(-1), root = entry?.root.current;
  if (!entry || !root || covered(root)) return;
  // Enter on a button or link outside the control is that element's own: in it, or on the body, it sends
  if (e.key === 'Enter' && t && t !== document.body && t !== document.documentElement && !root.contains(t) && t.closest(OWN)) return;
  if (entry.on.current!(e)) e.preventDefault();
}

/**
 * Keys for the open question, at document level: never while the person types (a "1" in the composer is a "1"), never with a modifier held, never over a dialog, and
 * never for a key something else has taken. `on` returns true when it took the key. Null: no keys (an answer is being read). Where several controls are on one page
 * (the gallery) only one takes a key. Space is never taken here: it presses the focused tile, mark or step, as it does in a form.
 */
export function useKeys(root: RefObject<HTMLElement | null>, on: Handler | null) {
  const latest = useRef(on);
  useEffect(() => { latest.current = on; });
  useEffect(() => {
    const entry: Entry = { root, on: latest };
    entries.push(entry);
    if (entries.length === 1) document.addEventListener('keydown', down);
    return () => {
      entries.splice(entries.indexOf(entry), 1);
      if (!entries.length) document.removeEventListener('keydown', down);
    };
  }, [root]);
}

/**
 * Tells the page which options to ghost, when that changes: `on` (null or empty: none). The page's `preview` may be a new function each render; only a change of the
 * list is told. A control that goes away takes its ghost back. Once an answer has been sent (`answered`, then `locked`) the control says nothing, not even "none"
 * (focus leaving the tile that was pressed, the pointer leaving it): the host keeps a pick's ghost until its patches land. If the host unlocks it again (a failed turn)
 * it tells what it shows.
 */
export function usePreview(preview: (on: number[] | null) => void, locked: boolean, answered: RefObject<boolean>, on: number[] | null) {
  const key = !on?.length ? '' : on.join(',');
  const told = useRef(''), tell = useRef(preview);
  useEffect(() => { tell.current = preview; });
  useEffect(() => {
    if (locked || answered.current) { told.current = ''; return; }   // told nothing from here: nothing is taken back, and what it shows is told again when it unlocks
    if (key !== told.current) { told.current = key; tell.current(key ? key.split(',').map(Number) : null); }
  }, [key, locked, answered]);
  useEffect(() => () => { if (told.current) { told.current = ''; tell.current(null); } }, []);
}

/** A stop's label in the middle of a sentence ("Choose notes"), left alone when it is not a plain capitalised word or words (an acronym, a name). */
export const lower = (s: string) => (/^[A-Z][a-z]/.test(s) && !/[A-Z]/.test(s.slice(1)) ? s[0].toLowerCase() + s.slice(1) : s);
