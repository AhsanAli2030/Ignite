'use client';

import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Mark } from './steps';

export type AnsweredItem = {
  q: string;
  a: string;
  /** Where the answer landed (the brief line it wrote), for the caller to show when the line is opened. */
  shows?: string;
};

/**
 * The questions already answered, folded into one disclosure ("6 answers", Kiln's `k-msg__done` on a `k-msg`) over one
 * `k-answered` line each: the question in `text-muted` (cut with an ellipsis, tooltip holds it) and the answer under it.
 * `children` come first inside it (the person's opening words). `full` shows each question whole, up to two lines (see `Answered`).
 */
export function AnsweredFold({ items, onOpen, full, children }: { items: AnsweredItem[]; onOpen?: (i: number, item: AnsweredItem) => void; full?: boolean; children?: ReactNode }) {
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
            {items.map((it, i) => <Answered key={i} full={full} q={it.q} a={it.a} onClick={onOpen && (() => onOpen(i, it))} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * One answered question as a line: a done mark, the question, the answer. With `onClick` it is a button (it opens what the answer
 * wrote); without, plain text. `full` (Kiln's `k-answered--full`) shows the question whole, up to two lines, not cut to one: for a question that has no short form of its own.
 */
export function Answered({ q, a, full, onClick }: { q: string; a: string; full?: boolean; onClick?: () => void }) {
  const inner = <><span className="k-answered__mark"><Mark s="done" /></span><span><span className="k-answered__q" data-trunc="">{q}</span><span className="k-answered__a">{a}</span></span></>;
  return onClick ? <button type="button" className={cn('k-answered', full && 'k-answered--full')} onClick={onClick}>{inner}</button> : <div className={cn('k-answered', full && 'k-answered--full', 'cursor-default hover:bg-transparent')}>{inner}</div>;
}
