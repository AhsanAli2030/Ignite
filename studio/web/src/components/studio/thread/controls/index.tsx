'use client';

/**
 * The control that fits a question (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4): a registry from the control's kind to the part that draws it, in
 * Kiln's tiles, dial and starters (components/kiln/answer.tsx, dial.tsx). Indexes here are into `line.options` (the answers as the page lists them, "Decide for me"
 * last where it is offered on a choice and on words); the host maps them to the message's own.
 */
import { useLayoutEffect, useRef, type ComponentType } from 'react';
import type { AskKind, PickOf } from 'studio-shared';
import type { Line } from '../line';
import { Multi, Pick, Words } from './pick';
import { Count, Scale } from './scale';
import type { Ctl } from './shared';

/** An answer a control made: its words (`answerText`), what was picked (null: "Decide for me", sent as its words), and the element it was sent from (null for a key). */
export type Sent = { text: string; pick: PickOf | null; from: HTMLElement | null };

const REGISTRY: Record<AskKind, ComponentType<Ctl>> = { choice: Pick, confirm: Pick, multi: Multi, scale: Scale, number: Count, words: Words };

type Props = {
  /** The open question: `line.control` is never null here. */
  line: Line;
  /** An answer is being read: nothing can be pressed, and `sent` is shown as picked. */
  locked: boolean;
  sent: PickOf | null;
  /** The control rises in (a question that just arrived). */
  enter: boolean;
  onAnswer: (a: Sent) => void;
  /** The options whose effects the brief and the map should ghost (null or empty: none). */
  onPreview: (on: number[] | null) => void;
};

export function AnswerControl(props: Props) {
  const { line } = props;
  if (!line.control) return null;
  // keyed by the question: what was on, where the thumb was, and whether it has been answered, belong to it alone
  return <Question key={line.id} {...props} control={line.control} />;
}

function Question({ line, control, locked, sent, enter, onAnswer, onPreview }: Props & { control: NonNullable<Line['control']> }) {
  const View = REGISTRY[control.kind];
  const root = useRef<HTMLDivElement>(null);
  // One answer per mounted question. The host locks the control a commit after the first answer is sent (or a turn later, behind one that is still running): in that window a
  // second key or press would be a second answer. So this is set at once, and cleared only when the host unlocks the control again (a turn that failed).
  const done = useRef(false);
  useLayoutEffect(() => { if (!locked) done.current = false; }, [locked]);   // a layout effect: before the control's own effects of the same commit read it
  const answer = (a: Sent) => {
    if (locked || done.current) return;
    done.current = true;
    onAnswer(a);
  };
  // `k-ask__control` is `display: contents`: the control's pieces stay children of the question's column, and this is the element the keys are found by
  return <div ref={root} className="k-ask__control"><View line={line} control={control} locked={locked} sent={sent} enter={enter} answer={answer} preview={onPreview} root={root} answered={done} /></div>;
}
