'use client';

/**
 * Kiln's parts of an interview turn (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4 and §5): the open question with its lead and focus, the wait's
 * thought line and the rows of what the answer became, and the trail of what was said. The answers are in `answer.tsx` and `dial.tsx`. The class names on the
 * roots are fixed: the page and the character's play find them by those names (a `.k-trail__chip` is touched by a spark, `.k-made` is perched on).
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { rise } from './answer';
import { tip } from './tooltip-attrs';

/**
 * Where focus goes in a question that has just arrived: its first tile, the number field, the slider (the starters of a `words` question are not one: the composer has it).
 * Where the hand is the pointer (a phone, a tablet) a field that takes focus raises the keyboard over half the question, and the person did not ask to type: there the
 * slider takes it and the field is a tap away.
 */
const FIRST = '.k-tile:not(:disabled), .k-dial__n:not(:disabled), .k-dial__track[tabindex="0"]', FIRST_TOUCH = '.k-tile:not(:disabled), .k-dial__track[tabindex="0"]';
const first = () => (typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches ? FIRST_TOUCH : FIRST);

/**
 * The open question: none or one lead line, the question large with the words it is about in the room's colour, then its control. `enter`: it rises in. With no question
 * (the wait) `label` names the group.
 *
 * `carryRef`: the rail's focus is handed on through this part. It can take focus (`tabIndex` -1, no outline), and when it goes away with focus on it or inside it the
 * next `Ask` that mounts with the same `carryRef` takes it: onto its first control (a question) or onto itself (the wait), unless `take` is false (the question's answer is
 * the composer's, which has the focus itself). Focus that was elsewhere is never taken.
 */
export function Ask({ lead, question, focus, enter, label, carryRef, take = true, children }: {
  lead: string[]; question: string; focus: string | null; enter?: boolean; label?: string; carryRef?: RefObject<boolean>; take?: boolean; children?: ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const at = focus ? question.indexOf(focus) : -1;
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !carryRef) return;
    if (carryRef.current) {
      carryRef.current = false;
      if (take) (el.querySelector<HTMLElement>(first()) ?? el).focus({ preventScroll: true });
    }
    // layout cleanups run before the nodes are taken out: focus is still where it was
    return () => { if (el.contains(document.activeElement)) carryRef.current = true; };
  }, [carryRef, take]);
  return (
    <div ref={root} className="k-ask" role={question || label ? 'group' : undefined} aria-labelledby={question ? id : undefined} aria-label={question ? undefined : label} tabIndex={carryRef ? -1 : undefined}>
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

/**
 * The wait's thought line: what Studio is doing, at the left of a block with clear air at its right (where the character stands, over the slot under it). It is not a live
 * region: it changes with every piece Studio writes, and the page's one polite region says the wait once.
 */
export function AskThink({ task }: { task: string }) {
  return <div className="k-ask__think"><span className="k-live" aria-hidden="true" /><span key={task}>{task}</span></div>;
}

export type MadeRow = { key: string; name: string; kind: string; cool: boolean };
/**
 * What the answer became: a row per piece as it is written, hot then cool. Empty, it is the dashed slot the first piece will land in (what the character stands on).
 * `label` names the group when its rows are not an answer's (an app's read: what Studio noted as it read the description).
 */
export function Made({ rows, more, onOpen, label = 'What your answer became' }: { rows: MadeRow[]; more?: number; onOpen?: (key: string) => void; label?: string }) {
  return (
    <div className="k-made" role="group" data-cinder-perch="right" aria-label={label}>
      {rows.map((r) => {
        const row = <><span>{r.name}</span><span className="k-made__kind">{r.kind}</span></>;
        // a press opens the piece; with nothing to open it is not a button (a specimen, a page with no Brief to show)
        return onOpen
          ? <button key={r.key} type="button" className="k-made__row" data-cool={r.cool ? '' : undefined} onClick={() => onOpen(r.key)}>{row}</button>
          : <div key={r.key} className="k-made__row" data-cool={r.cool ? '' : undefined}>{row}</div>;
      })}
      {!!more && <span className="k-made__more">+{more} more</span>}
    </div>
  );
}

export type TrailItem = { q: string; a: string; hot?: boolean; n?: number };
const said = (x: TrailItem) => `${x.a}${x.n !== undefined ? `, ${x.n} ${x.n === 1 ? 'piece' : 'pieces'}` : ''}${x.q ? `. ${x.q}` : ''}`;

/**
 * What the person said: their idea (two lines, a press opens the rest), then a chip per answer (the question is its tooltip). `hot`: Studio is reading it. `n`: how many
 * pieces it became. With `onOpen` a chip is a button; with none it does nothing, so it is not one: it is a list item the keyboard still reaches (Tab), with its tooltip and
 * a name that says the answer and the question. With no answers yet (a first question, or an app's description, which has none) the row keeps its place in the
 * thread, so the spacing is what it has always been, but it is no list and has no name: there is nothing to announce.
 */
export function Trail({ first, items, onOpen }: { first: string | null; items: TrailItem[]; onOpen?: (i: number) => void }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { const el = text.current; if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1); }, [first, open]);
  const idea = first && <span ref={text}>{first}</span>;
  const any = items.length > 0;
  return (
    <>
      {first && (long || open
        ? <button type="button" className="k-trail__first" aria-expanded={open} onClick={() => setOpen(!open)}>{idea}</button>
        : <p className="k-trail__first">{idea}</p>)}
      <div className="k-trail" role={!any ? undefined : onOpen ? 'group' : 'list'} aria-label={any ? 'Your answers' : undefined}>
        {items.map((x, i) => {
          const body = <><i className="k-trail__dot" aria-hidden="true" /><span>{x.a}</span>{x.n !== undefined && <span className="k-trail__n">{x.n}</span>}</>;
          return onOpen
            ? <button key={i} type="button" className="k-trail__chip" data-hot={x.hot ? '' : undefined} aria-label={said(x)} {...tip(x.q)} onClick={() => onOpen(i)}>{body}</button>
            : <span key={i} role="listitem" tabIndex={0} className="k-trail__chip" data-hot={x.hot ? '' : undefined} aria-label={said(x)} {...tip(x.q)}>{body}</span>;
        })}
      </div>
    </>
  );
}
