'use client';

/**
 * The control that fits a question (docs/superpowers/specs/2026-11-20-interview-v3-design.md §4): a registry from the control's kind to the part that draws it, in
 * Kiln's tiles, dial and starters (components/kiln/answer.tsx, dial.tsx). Indexes here are into `line.options` (the answers as the page lists them, "Decide for me"
 * last where it is offered on a choice and on words); the host maps them to the message's own.
 */
import type { ComponentType } from 'react';
import type { AskKind, PickOf } from 'studio-shared';
import type { Line } from '../line';
import { Multi, Pick, Words } from './pick';
import { Count, Scale } from './scale';
import type { Ctl } from './shared';

/** An answer a control made: its words (`answerText`), what was picked (null: "Decide for me", sent as its words), and the element it was sent from (null for a key). */
export type Sent = { text: string; pick: PickOf | null; from: HTMLElement | null };

const REGISTRY: Record<AskKind, ComponentType<Ctl>> = { choice: Pick, confirm: Pick, multi: Multi, scale: Scale, number: Count, words: Words };

export function AnswerControl({ line, locked, sent, enter, onAnswer, onPreview }: {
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
}) {
  if (!line.control) return null;
  const View = REGISTRY[line.control.kind];
  // keyed by the question: what was on, and where the thumb was, belong to it alone
  return <View key={line.id} line={line} control={line.control} locked={locked} sent={sent} enter={enter} answer={onAnswer} preview={onPreview} />;
}
