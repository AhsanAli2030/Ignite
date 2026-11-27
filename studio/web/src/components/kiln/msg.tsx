'use client';

import { Fragment, useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Mentions } from './mention';
import { tip } from './tooltip-attrs';
import './msg-images.css';
import { reducedMotion } from '@/lib/reduced-motion';

/** The line that names the task: live while it runs ("Choosing what goes on the Today page"), then "Thought for 4s" over its summary. */
export type Think = {
  state: 'live' | 'done';
  task: string;
  secs?: number;
  /** One or two plain sentences behind the disclosure. */
  sum?: string;
  /** Technical's mono line: turn, tools, time, cost. */
  meta?: string;
  /** The record of what Studio did (a `<Steps>`), shown inside the summary. */
  steps?: ReactNode;
  /** The thought is over and the line it led stays (a read-back standing as a round's recap): it fades out over the line (Kiln's `[data-leaving]`), then goes. */
  leaving?: boolean;
};

/**
 * How a line's words come in when it is paced (`pace`): one after another, `WORD_MS` apart, each fading up into place, never more than about `BEHIND` words behind
 * what has arrived (a long chunk is caught up a little faster). `fresh`: the line is new to the person, its words come in from the first (less what they already
 * saw of the same words, in another line that showed them: a read-back that streamed, then stands as the round's recap). `seen`: it was there when the page
 * opened, so what it has shows at once and only words added after come in.
 */
export type Pace = 'fresh' | 'seen';
/** The words' pace: one every `WORD_MS` (the canvas's `--film-word` is the same, so a line reads at one speed everywhere, docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.2). */
export const WORD_MS = 32;
const BEHIND = 80;
/** How long the last words of a line stay boxes after it is written, while they cool to their ink (Kiln's `--dur-cool`, and a frame or two). */
const COOL_MS = 1700;
const norm = (t: string) => t.replace(/\s+/g, ' ').trim();
/** How many words of each text the person has seen come in, this page: the longest text that the words begin with says where a line starts. */
const shownOf = new Map<string, number>();
/** The lines seen whole, kept for the tab (a reload plays none of them again): a short hash of each, the newest last. */
const SEEN_KEY = 'kiln-msg-seen', SEEN_MAX = 300;
const hash = (t: string) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };
let kept: string[] | null = null;
const keptSeen = (): string[] => {
  if (kept) return kept;
  try { const v: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]'); kept = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { kept = []; }
  return kept;
};
function seenOf(text: string): number {
  const t = norm(text);
  if (t && keptSeen().includes(hash(t))) return Infinity;
  let best = 0;
  for (const [k, n] of shownOf) if (k && (t.startsWith(k) || k.startsWith(t))) best = Math.max(best, k.startsWith(t) ? Infinity : n);
  return best;
}
function remember(text: string, n: number, whole: boolean) {
  const t = norm(text);
  if (!t) return;
  for (const k of shownOf.keys()) if (t.startsWith(k)) shownOf.delete(k);   // (the same words, fewer of them: this one says more)
  shownOf.set(t, n);
  if (shownOf.size > 200) shownOf.delete(shownOf.keys().next().value!);
  const h = hash(t), list = keptSeen();
  if (!whole || list.includes(h)) return;
  list.push(h);
  if (list.length > SEEN_MAX) list.splice(0, list.length - SEEN_MAX);
  try { sessionStorage.setItem(SEEN_KEY, JSON.stringify(list)); } catch {}
}
const still = () => reducedMotion();

/** The words of `text` shown so far when it is paced (all of them when it is not): the count grows on a timer until it has caught up. */
function useShown(words: string[], pace: Pace | undefined, text: string, streaming: boolean): { n: number; had: number } {
  const [had] = useState(() => (!pace || pace === 'seen' || still() ? words.length : Math.min(words.length, seenOf(text))));
  const [n, setN] = useState(had);
  const total = words.length;
  useEffect(() => {
    if (!pace || still()) return;
    if (n >= total) { remember(text, total, !streaming); return; }
    const t = window.setTimeout(() => {
      const next = Math.min(total, n + Math.max(1, Math.ceil((total - n) / BEHIND)));
      remember(text, next, false);
      setN(next);
    }, WORD_MS);
    return () => clearTimeout(t);
  }, [pace, n, total, text, streaming]);
  return { n: pace && !still() ? Math.min(n, total) : total, had };   // (reduced motion: the words are there as they arrive)
}

/**
 * Whether a line that has just been written still has words cooling (they came in warm, kiln.css `k-msg-ink`): its word boxes stay until they have, so the
 * last words cool as the first did instead of snapping to their ink when the line is done. False under reduced motion, and for a line that wrote nothing new.
 */
function useCooling(coming: boolean, wrote: boolean): boolean {
  const [was, setWas] = useState(coming);
  const [cooling, setCooling] = useState(false);
  if (was !== coming) { setWas(coming); if (!coming && wrote && !still()) setCooling(true); }
  useEffect(() => {
    if (!cooling) return;
    const t = window.setTimeout(() => setCooling(false), COOL_MS);
    return () => clearTimeout(t);
  }, [cooling]);
  return cooling && !coming;
}

/** The words of a line as boxes (`.k-msg__w`), each word's space after its box so the line wraps as words do; a word the line was first shown with has no `data-new`. */
function WordBoxes({ words, had }: { words: string[]; had: number }) {
  return (
    <>
      {words.map((w, i) => {
        const m = /^(\S+)(\s*)$/.exec(w);
        return <Fragment key={i}><span className="k-msg__w" data-new={i < had ? undefined : ''}>{m ? m[1] : w}</span>{m ? m[2] : ''}</Fragment>;
      })}
    </>
  );
}

/**
 * Kiln StudioMessage: Studio's words set on the canvas, no bubble. `streaming`: `text` is still arriving, so each word fades
 * in and an ember caret trails the last one (grow `text` as chunks come; words already shown do not fade again). `pace`: the words come in one by one as they
 * arrive, and when the line is first shown (see `Pace`), the caret trailing them until they have all come in.
 */
export function StudioLine({ text, streaming, think, tight, pace }: { text?: string; streaming?: boolean; think?: Think; /** Kiln's `k-msg--tight`: the thought sits close to what follows it (a change turn's steps and card). */ tight?: boolean; pace?: Pace }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const all = (text ?? '').match(/\S+\s*/g) ?? [];
  const { n, had } = useShown(all, pace, text ?? '', !!streaming);
  const coming = streaming || n < all.length;
  const cooling = useCooling(coming, n > had);
  const words = (coming || cooling) && (streaming || pace) ? all.slice(0, n) : null;
  return (
    <div className={cn('k-msg', coming && 'k-msg--streaming', tight && 'k-msg--tight')}>
      {think && (
        <>
          <div className="k-msg__think" data-state={think.state} data-leaving={think.leaving ? '' : undefined} aria-hidden={think.leaving || undefined}>
            <span className="k-msg__layer k-msg__layer--live">
              <span className="k-msg__live"><span className="k-msg__dot"><span className="k-live" /></span><span key={think.task} className="k-msg__task">{think.task}</span></span>
            </span>
            <span className="k-msg__layer k-msg__layer--done">
              <button type="button" className="k-msg__done" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
                <Icon name="caret-right" size="sm" />
                <span>Thought for <span className="k-num k-msg__secs">{think.secs ?? 1}s</span></span>
              </button>
            </span>
          </div>
          <div className="k-msg__sum" id={id} data-open={open ? '' : undefined} inert={!open}>
            <div className="k-msg__clip">
              <div className="k-msg__sum-body">
                {think.sum && <p>{think.sum}</p>}
                {think.steps}
                {think.meta && <p className="k-msg__meta">{think.meta}</p>}
              </div>
            </div>
          </div>
        </>
      )}
      {(text || streaming) && (
        <p className="k-msg__text" aria-live="polite" aria-busy={coming || undefined}>
          {words ? <WordBoxes words={words} had={had} /> : text}
          {coming && <span className="k-msg__caret" aria-hidden="true" />}
        </p>
      )}
    </div>
  );
}

/** An image that went with a message: its name, and where to open it (none once it has been removed). */
export type YouImage = { name: string; href?: string };

/**
 * Kiln's `k-msg--you`: the person's words as typed, in a quiet block. `[[Today|page:today]]` in `text` is a mention. `page` is
 * where they sent it from: a chip that opens it (its path shows in Technical). `images` are what they attached: a chip each,
 * which opens the image in its own tab. `target`: what they pointed at, a chip that only names it. `notes`: what they wrote at parts of the app, listed in the order they were
 * numbered, each with its label and its words (`text` may be none then).
 */
export function YouMsg({ text, page, images, target, notes }: { text: string; page?: { name: string; path?: string; onOpen?: () => void }; images?: YouImage[]; target?: { label: string }; notes?: { text: string; target: { label: string } }[] }) {
  const pageChip = page && (
    <button type="button" className="k-msg__chip" {...tip(`Open ${page.name}`)} onClick={page.onOpen}>
      <Icon name="browser" size="sm" />
      <span className="k-msg__page">{page.name}{page.path && <span className="k-msg__path">{page.path}</span>}</span>
    </button>
  );
  const targetChip = target && (
    <span className="k-msg__chip k-msg__chip--static" {...tip('What this was about')}>
      <Icon name="cursor-click" size="sm" />
      <span className="k-msg__page">{target.label}</span>
    </span>
  );
  // an image opens in its own tab (a button, as the page chip is); one that was removed is a plain label
  const imageChips = images?.map((x, i) => {
    const body = <><Icon name="image" size="sm" /><span className="k-msg__page">{x.name}</span></>;
    return x.href
      ? <button key={i} type="button" className="k-msg__chip" {...tip(`Open ${x.name}`)} onClick={() => window.open(x.href, '_blank', 'noopener,noreferrer')}>{body}</button>
      : <span key={i} className="k-msg__chip k-msg__chip--static" {...tip('This image was removed')}>{body}</span>;
  });
  return (
    <div className="k-msg k-msg--you">
      {(text || !notes?.length) && <p className="k-msg__text"><Mentions text={text} /></p>}
      {!!notes?.length && (
        <ol className="k-msg__notes" aria-label="Notes">
          {notes.map((n, i) => <li key={i}><span className="s-point-n s-point-n--thread" aria-hidden="true">{i + 1}</span><span className="k-msg__nlabel">{n.target.label}</span><span className="k-msg__ntext">{n.text}</span></li>)}
        </ol>
      )}
      {imageChips?.length || targetChip ? <div className="s-you-chips">{pageChip}{targetChip}{imageChips}</div> : pageChip}
    </div>
  );
}
