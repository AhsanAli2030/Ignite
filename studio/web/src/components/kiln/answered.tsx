'use client';

import { useId, useState, type ReactNode } from 'react';
import { Icon } from './icon';

export type AnsweredItem = {
  q: string;
  a: string;
  /** Where the answer landed (the brief line it wrote), for the caller to show when the line is opened. */
  shows?: string;
};

/**
 * The questions already answered, folded into one disclosure ("6 answers", Kiln's `k-msg__done` on a `k-msg`) over one
 * `k-answered` line each: the question in `text-muted` (cut with an ellipsis, tooltip holds it) and the answer under it.
 * `children` come first inside it (the person's opening words).
 */
export function AnsweredFold({ items, onOpen, children }: { items: AnsweredItem[]; onOpen?: (i: number, item: AnsweredItem) => void; children?: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="k-msg">
      <div className="k-msg__think" data-state="done">
        <span className="k-msg__layer k-msg__layer--done">
          <button type="button" className="k-msg__done" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
            <Icon name="caret-right" size="sm" />
            <span><span className="k-num">{items.length}</span> {items.length === 1 ? 'answer' : 'answers'}</span>
          </button>
        </span>
      </div>
      <div className="k-msg__sum" id={id} data-open={open ? '' : undefined} inert={!open}>
        <div className="k-msg__clip">
          <div className="-mx-2 mb-2 flex flex-col gap-1">
            {children}
            {items.map((it, i) => <Answered key={i} q={it.q} a={it.a} onClick={onOpen && (() => onOpen(i, it))} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * One answered question as a line: a check, the question, the answer. With `onClick` it is a button (it opens what the answer
 * wrote); without, plain text.
 */
export function Answered({ q, a, onClick }: { q: string; a: string; onClick?: () => void }) {
  const inner = <><Icon name="check" size="sm" /><span><span className="k-answered__q" data-trunc="">{q}</span><span className="k-answered__a">{a}</span></span></>;
  return onClick ? <button type="button" className="k-answered" onClick={onClick}>{inner}</button> : <div className="k-answered cursor-default hover:bg-transparent">{inner}</div>;
}
