'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Notice, NoticeSlot } from '@/components/kiln/notice';
import { loadFailed, staleFailed, whyFailed } from '@/lib/studio/failure';
import { useOnline } from './connection';
import type { Read } from '@/lib/studio/reads';
import { cn } from '@/lib/utils';
import './states.css';

/** Focus goes to the way on (the first button) when a state takes the place of what had it, or of nothing (a page that opens on a failure). */
function useLandOnTheWayOn(selector: string, on = true) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (on && (!active || active === document.body || !active.isConnected)) ref.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [selector, on]);
  return ref;
}

/** Loading: Kiln's spinner in the room the content will fill, named for assistive technology. */
export function Waiting({ label = 'Loading', className }: { label?: string; className?: string }) {
  return (
    <div className={cn('s-wait', className)} role="status">
      <span className="s-wait__in"><span className="k-spinner" aria-hidden="true" /></span>
      <span className="k-sr">{label}</span>
    </div>
  );
}

/** A Kiln button for the states (they are all one sentence and one or two ways on). */
export function StateButton({ children, onClick, primary, busy }: { children: ReactNode; onClick: () => void; primary?: boolean; busy?: boolean }) {
  return (
    <button type="button" className={cn('k-btn', primary ? 'k-btn--primary' : 'k-btn--secondary')} aria-busy={busy || undefined} onClick={busy ? undefined : onClick}>
      <span className="k-btn__label">{children}</span>
    </button>
  );
}

/**
 * A screen that cannot go on: one sentence, what to do about it (`children`: the buttons), and in Technical the raw `tech` line
 * behind it (Kiln shows it in Technical only). `page`: it fills the window (a whole route), else the room it is given; `heading`: the sentence is the page's h1.
 */
export function Gone({ sentence, tech, children, page, heading }: { sentence: ReactNode; tech?: string; children?: ReactNode; page?: boolean; heading?: boolean }) {
  const Text = heading ? 'h1' : 'p';
  const ref = useLandOnTheWayOn('button, a');
  return (
    <div ref={ref} className={cn('s-gone', page && 's-gone--page')} role="alert">
      <Text className="s-gone__text">{sentence}</Text>
      {children && <div className="s-gone__acts">{children}</div>}
      {tech && <span className="k-notice__tech">{tech}</span>}   {/* Kiln hides it in Simple */}
    </div>
  );
}

/**
 * What a panel shows in place of what it is for, while the reads it is made of are not there: the spinner while they load, then, if they
 * could not be read, one sentence (`thing` starts it: "The brief") and Try again, which stays put while it asks again.
 */
export function PanelState({ thing, read }: { thing: string; read: Read }) {
  const ref = useLandOnTheWayOn('.k-notice__action', !!read.error);
  if (!read.error) return <Waiting label={`Loading ${thing.charAt(0).toLowerCase()}${thing.slice(1)}`} />;
  return (
    <div ref={ref} className="s-gone">
      <Notice kind="danger" action={{ label: 'Try again', onClick: read.retry, busy: read.fetching }}>{loadFailed(read.error, thing)}</Notice>
    </div>
  );
}

/**
 * What stays on screen after a read failed again: the last good thing, and in the flow above it (Kiln's NoticeSlot unfolds it, and what is under it
 * stays in place) one sentence that it may be out of date, with Try again (none for a refusal: asking again cannot help). While the browser is offline
 * the offline sentence says it, once, and this one waits. It sits in a live region that is always there, so it is announced when it comes.
 */
export function StaleNotice({ thing, read }: { thing: string; read: Read }) {
  const online = useOnline();
  const open = !!read.error && online;
  return (
    <div className="s-note" aria-live="polite">
      <NoticeSlot open={open}>
        {open && (
          <Notice kind="warning" className="s-note__item" action={whyFailed(read.error) === 'forbidden' ? undefined : { label: 'Try again', onClick: read.retry, busy: read.fetching }}>{staleFailed(read.error, thing)}</Notice>
        )}
      </NoticeSlot>
    </div>
  );
}
