'use client';

/**
 * Kiln's parts of an interview turn (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4 and §5): the open question with its lead and focus, the wait's
 * thought line and the rows of what the answer became, and the trail of what was said. The answers are in `answer.tsx` and `dial.tsx`. The class names on the
 * roots are fixed: the page and the character's play find them by those names (a `.k-trail__chip` is touched by a spark, `.k-made` is perched on).
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { rise } from './answer';
import { tip } from './tooltip-attrs';

/** The open question: none or one lead line, the question large with the words it is about in the room's colour, then its control. `enter`: it rises in. */
export function Ask({ lead, question, focus, enter, children }: { lead: string[]; question: string; focus: string | null; enter?: boolean; children?: ReactNode }) {
  const id = useId();
  const at = focus ? question.indexOf(focus) : -1;
  return (
    <div className="k-ask" role={question ? 'group' : undefined} aria-labelledby={question ? id : undefined}>
      {lead.map((l, i) => <p key={i} className="k-ask__lead" {...rise(enter, i)}>{l}</p>)}
      {question && (
        <h2 id={id} className="k-ask__q" {...rise(enter, lead.length)}>
          {at < 0 ? question : <>{question.slice(0, at)}<em>{focus}</em>{question.slice(at + focus!.length)}</>}
        </h2>
      )}
      {children}
    </div>
  );
}

/** The wait's thought line: what Studio is doing, at the left of a block with clear air at its right (where the character stands, over the slot under it). */
export function AskThink({ task }: { task: string }) {
  return <div className="k-ask__think" role="status"><span className="k-live" aria-hidden="true" /><span key={task}>{task}</span></div>;
}

export type MadeRow = { key: string; name: string; kind: string; cool: boolean };
/** What the answer became: a row per piece as it is written, hot then cool. Empty, it is the dashed slot the first piece will land in (what the character stands on). */
export function Made({ rows, more, onOpen }: { rows: MadeRow[]; more?: number; onOpen?: (key: string) => void }) {
  return (
    <div className="k-made" role="group" data-cinder-perch="right" aria-label="What your answer became">
      {rows.map((r) => <button key={r.key} type="button" className="k-made__row" data-cool={r.cool ? '' : undefined} onClick={() => onOpen?.(r.key)}><span>{r.name}</span><span className="k-made__kind">{r.kind}</span></button>)}
      {!!more && <span className="k-made__more">+{more} more</span>}
    </div>
  );
}

export type TrailItem = { q: string; a: string; hot?: boolean; n?: number };
const said = (x: TrailItem) => `${x.a}${x.n !== undefined ? `, ${x.n} ${x.n === 1 ? 'piece' : 'pieces'}` : ''}${x.q ? `. ${x.q}` : ''}`;

/** What the person said: their idea (two lines, a press opens the rest), then a chip per answer (the question is its tooltip). `hot`: Studio is reading it. `n`: how many pieces it became. */
export function Trail({ first, items, onOpen }: { first: string | null; items: TrailItem[]; onOpen?: (i: number) => void }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { const el = text.current; if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1); }, [first, open]);
  const idea = first && <span ref={text}>{first}</span>;
  return (
    <>
      {first && (long || open
        ? <button type="button" className="k-trail__first" aria-expanded={open} onClick={() => setOpen(!open)}>{idea}</button>
        : <p className="k-trail__first">{idea}</p>)}
      <div className="k-trail" role="group" aria-label="Your answers">
        {items.map((x, i) => (
          <button key={i} type="button" className="k-trail__chip" data-hot={x.hot ? '' : undefined} aria-label={said(x)} {...tip(x.q)} onClick={() => onOpen?.(i)}>
            <i className="k-trail__dot" aria-hidden="true" /><span>{x.a}</span>{x.n !== undefined && <span className="k-trail__n">{x.n}</span>}
          </button>
        ))}
      </div>
    </>
  );
}
