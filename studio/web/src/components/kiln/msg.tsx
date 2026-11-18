'use client';

import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Mentions } from './mention';
import { tip } from './tooltip-attrs';
import './msg-images.css';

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
};

/**
 * Kiln StudioMessage: Studio's words set on the canvas, no bubble. `streaming`: `text` is still arriving, so each word fades
 * in and an ember caret trails the last one (grow `text` as chunks come; words already shown do not fade again).
 */
export function StudioLine({ text, streaming, think, tight }: { text?: string; streaming?: boolean; think?: Think; /** Kiln's `k-msg--tight`: the thought sits close to what follows it (a change turn's steps and card). */ tight?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const words = streaming ? (text ?? '').match(/\S+\s*/g) ?? [] : null;
  return (
    <div className={cn('k-msg', streaming && 'k-msg--streaming', tight && 'k-msg--tight')}>
      {think && (
        <>
          <div className="k-msg__think" data-state={think.state}>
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
        <p className="k-msg__text" aria-live="polite" aria-busy={streaming || undefined}>
          {words ? words.map((w, i) => <span key={i} className="k-msg__w">{w}</span>) : text}
          {streaming && <span className="k-msg__caret" aria-hidden="true" />}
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
