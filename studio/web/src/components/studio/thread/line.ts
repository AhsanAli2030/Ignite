import { readEffects, type AnswerEffects, type BriefPatch } from 'studio-shared';
import type { AnsweredItem } from '@/components/kiln/answered';
import type { Message } from '@/lib/mock/studio/schemas';

/**
 * Something Studio said: a question when it has answers to pick. `label` and `about`: what the map says of it and what it is about (a mention ref), '' for none.
 * `effects` and `at` go with `options`, one entry each: what the option would do to the brief (null: nothing to show) and which of the message's suggestions it is
 * (-1 for the "Decide for me" the page adds), which is how the server names a pick. `preface`: what Studio said just before the question, in a line of its
 * own ("I set the look to clinical but warm."), '' for none.
 */
export type Line = { id: string; text: string; options: string[]; label: string; about: string; effects: AnswerEffects; at: number[]; preface: string };

const DECIDE = 'Decide for me';
/** The old interview page's link to the brief page, not an answer: the brief is beside the conversation now. */
const NOT_ANSWERS = new Set(['Review the brief']);
export const lineOf = (m: Pick<Message, 'id' | 'text' | 'suggestions'> & { label?: string | null; about?: string | null; effects?: unknown }): Line => {
  const fx = readEffects(m.effects, m.suggestions.length);   // a stored value that does not read is no preview, not a broken thread
  const at = m.suggestions.flatMap((s, i) => (NOT_ANSWERS.has(s) ? [] : [i]));
  const options = at.map((i) => m.suggestions[i]), effects = at.map((i) => fx?.[i] ?? null);
  if (options.length && !options.some((o) => o.toLowerCase() === DECIDE.toLowerCase())) { options.push(DECIDE); effects.push(null); at.push(-1); }
  return { id: m.id, text: m.text, options, label: m.label ?? '', about: m.about ?? '', effects, at, preface: '' };
};

/** The transcript as the thread shows it: the idea, each question with its answer, and what Studio said last if unanswered. */
export function readThread(messages: Message[]) {
  const first = messages[0]?.role === 'PERSON' ? messages[0].text : null;
  const answered: AnsweredItem[] = [];
  let last: Message | null = null, preface = '';
  const rest = messages.slice(first === null ? 0 : 1);
  for (const [i, m] of rest.entries()) {
    const next = rest[i + 1];
    if (m.role === 'STUDIO' && !m.suggestions.length && next?.role === 'STUDIO' && next.suggestions.length) preface = m.text;   // a line of Studio's that leads into the question after it
    else if (m.role === 'STUDIO') last = m;
    else if (m.role === 'PERSON') { answered.push({ q: last?.text ?? '', a: m.text }); last = null; preface = ''; }
  }
  return { first, answered, last: last && { ...lineOf(last), preface } };
}


/** The words of a value with its keys in order, so two patches that say the same thing compare equal whatever order a store gave their keys. */
const canon = (v: unknown): string => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v) ?? 'null');

/** Whether two patches are the same change. */
export const samePatch = (a: BriefPatch, b: BriefPatch) => canon(a) === canon(b);
