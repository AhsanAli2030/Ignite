/**
 * What the app and the website mocks share about a question's previews (item 5): a fixture transcript as messages, the effects of a question's
 * suggestions, and keeping them on a message.
 */
import type { AnswerEffects, AskControl, BriefPatch } from 'studio-shared';
import type { Message } from './schemas';

/**
 * A fixture's line: who said it, the words, and for a question its dimension and suggestions; `ask`: what the map says of the question (its label) and what it
 * is about (a mention ref), as the interviewer's `ask` tool gives them, and `effects`: what each suggestion would do to the brief, as `preview_answers` gives them;
 * `control` and `focus`: how it is answered and the words of it that it is about; `lead` and `details`: its pieces. A line with none of them is a question from before controls.
 */
export type Line = [role: 'STUDIO' | 'PERSON', text: string, dimension?: string, suggestions?: string[], ask?: { label: string; about: string; effects?: AnswerEffects; control?: AskControl; focus?: string; lead?: string[]; details?: (string | null)[] }];

/** A fixture transcript as a project's messages; `at` is when each was said (ms). */
export const messagesOf = (slug: string, lines: Line[], at: (i: number, all: Line[]) => number): Message[] =>
  lines.map(([role, text, dimension, suggestions, ask], i, all) => ({
    id: `msg_${slug}_${i}`, role, text, dimension: dimension ?? null, suggestions: suggestions ?? [], label: ask?.label ?? null, about: ask?.about ?? null, effects: ask?.effects ?? null, createdAt: new Date(at(i, all)).toISOString(),
    ...(ask?.control ? { control: ask.control } : {}), ...(ask?.focus ? { focus: ask.focus } : {}), ...(ask?.lead ? { lead: ask.lead } : {}), ...(ask?.details ? { details: ask.details } : {}),
  }));

/** What the closing line offers instead of answers: the brief is ready and the page opens it. */
export const REVIEW = 'Review the brief';

/**
 * What each of a question's suggestions would do to `brief` (the interviewer's `preview_answers`): the patches its answer makes (`patchesFor`), null where it makes
 * none or they would not apply. The closing line's "Review the brief" is no answer, so it has none.
 */
export function effectsOf<B>(brief: B, suggestions: string[], patchesFor: (answer: string) => BriefPatch[], apply: (b: B, p: BriefPatch) => B): AnswerEffects {
  return suggestions.map((s) => {
    if (s === REVIEW) return null;
    try {
      const patches = patchesFor(s);
      patches.reduce(apply, brief);
      return patches.length ? patches : null;
    } catch {
      return null;
    }
  });
}

/** What each suggestion of a question would do, once the interviewer has written it; null clears it (a pick applied it, so a retry would not apply it twice). */
export function keepEffects(messages: Message[] | undefined, id: string, effects: AnswerEffects | null) {
  const m = messages?.find((x) => x.id === id);
  if (m) m.effects = effects;
}

/**
 * When a preview started, as Settings is told. A preview the seed put up has the uptime the seed gave it (`upFor`; else the span from the end of its build to
 * the seed), counted back from now, so what Settings shows does not grow with how long the mock server has run. One started since the seed counts from the end of its build.
 */
export function startedAs(upFor: number | undefined, builtEnd: string, seededAt: number, now = Date.now()): string {
  const end = Date.parse(builtEnd);
  const span = upFor ?? (end <= seededAt ? seededAt - end : undefined);
  return new Date(span === undefined ? end : now - span).toISOString();
}

/**
 * A time the seed gave (at or before the seed), moved on by the age of the mock server, so what it reads "ago" ("3d ago", "built 26h ago") is what the seed
 * said however long the demo has run. A time since the seed is its own. For times a screen only shows: one it compares (a job's end, a message's) must not move.
 */
export function seededAs(at: string, seededAt: number, now = Date.now()): string {
  const t = Date.parse(at);
  return t <= seededAt ? new Date(t + (now - seededAt)).toISOString() : at;
}
