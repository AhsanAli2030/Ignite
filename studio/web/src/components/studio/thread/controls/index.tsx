'use client';

/**
 * The control that fits a question (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4): a registry from the control's kind to the part that draws it, in
 * Kiln's tiles, dial and starters (components/kiln/answer.tsx, dial.tsx). Indexes here are into `line.options` (the answers as the page lists them, "Decide for me"
 * last where it is offered on a choice and on words); the host maps them to the message's own.
 *
 * A control can also be embedded in a form that sends it (`take`: an app's round of questions, thread/batch.tsx): then it draws no send button of its own, and the
 * form takes what it shows when it moves on. Without `take` (the per-turn interview, the gallery's specimens) it is drawn and behaves as it always has.
 */
import { useLayoutEffect, useRef, useState, type ComponentType, type RefObject } from 'react';
import { isDecide, type AskKind, type PickOf } from 'studio-shared';
import type { Line } from '../line';
import { Multi, Pick, Words } from './pick';
import { Count, Scale } from './scale';
import type { Ctl } from './shared';

/** An answer a control made: its words (`answerText`), what was picked (null: "Decide for me", sent as its words), and the element it was sent from (null for a key). */
export type Sent = { text: string; pick: PickOf | null; from: HTMLElement | null };
/**
 * Takes what an embedded control shows now as its answer: what its send button would have sent (`from` null), left to come back as it was when the question is drawn
 * again, as the button leaves it, but not sent. Null when there is nothing to take, where the button would have been disabled: the control is locked, or a number is
 * not one yet.
 */
export type Take = () => Sent | null;

const REGISTRY: Record<AskKind, ComponentType<Ctl>> = { choice: Pick, confirm: Pick, multi: Multi, scale: Scale, number: Count, words: Words };

type Props = {
  /** The open question: `line.control` is never null here. */
  line: Line;
  /** An answer is being read: nothing can be pressed, and `sent` is shown as picked. */
  locked: boolean;
  sent: PickOf | null;
  /** The control rises in (a question that just arrived). */
  enter: boolean;
  /** Sends it. Resolves when the answer's turn is over (whether Studio read it): the control is the person's again then, if it still stands. One that returns nothing (a specimen) locks the control itself, by `locked`. */
  onAnswer: (a: Sent) => Promise<boolean> | void;
  /** The options whose effects the brief and the map should ghost (null or empty: none). */
  onPreview: (on: number[] | null) => void;
  /**
   * Embedded in a form that sends it, with buttons of its own (an app's round: Next, Send answers): a pick-several, a scale or a number draws no send button beside
   * them, and keeps `take.current` set to what takes what it shows (`Take`), which the form calls as it moves on. ↵ still sends it, as its button would have. A
   * pick-one has no send button either way: a press is its answer.
   */
  take?: RefObject<Take | null>;
};

export function AnswerControl(props: Props) {
  const { line } = props;
  if (!line.control) return null;
  // keyed by the question: what was on, where the thumb was, and whether it has been answered, belong to it alone
  return <Question key={line.id} {...props} control={line.control} />;
}

function Question({ line, control, locked, sent, enter, onAnswer, onPreview, take }: Props & { control: NonNullable<Line['control']> }) {
  const View = REGISTRY[control.kind];
  const root = useRef<HTMLDivElement>(null);
  // One answer per mounted question. The host locks the control a commit after the first answer is sent (or a turn later, behind one that is still running): in that window a
  // second key or press would be a second answer. So this is set at once, and cleared only when the host unlocks the control again (a turn that failed).
  const done = useRef(false);
  useLayoutEffect(() => { if (!locked) done.current = false; }, [locked]);   // a layout effect: before the control's own effects of the same commit read it
  // What was sent from here, from the moment it was: the host's own lock comes a commit later, and much later when the answer waits behind something Studio is still
  // doing (the tail of the turn that asked this, an edit being read). All that time the control is locked and shows what will be sent: tiles that still tick after Send
  // would show one answer and send another. It is given back when the answer's turn is over, however it went: read, the next question has taken this one's place by then;
  // not read, or read with no question after it, this question still stands and is answerable again.
  const [mine, setMine] = useState<Sent | null>(null);
  const answer = (a: Sent) => {
    if (locked || done.current) return;
    done.current = true;
    const back = () => { done.current = false; setMine(null); };
    const read = onAnswer(a);
    if (!read) return;
    setMine(a);
    void read.then(back, back);
  };
  const decide = line.options.findIndex(isDecide);
  const shown = sent ?? (mine ? mine.pick ?? (isDecide(mine.text) && decide >= 0 ? { option: decide } : null) : null);
  // `k-ask__control` is `display: contents`: the control's pieces stay children of the question's column, and this is the element the keys are found by
  return <div ref={root} className="k-ask__control"><View line={line} control={control} locked={locked || !!mine} sent={shown} enter={enter} answer={answer} preview={onPreview} root={root} answered={done} take={take} /></div>;
}
