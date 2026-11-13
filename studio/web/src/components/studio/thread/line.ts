import { readEffects, type AnswerEffects, type BriefPatch } from 'studio-shared';
import type { AnsweredItem } from '@/components/kiln/answered';
import type { Message } from '@/lib/mock/studio/schemas';

/**
 * Something Studio said: a question when it has answers to pick. `label` and `about`: what the map says of it and what it is about (a mention ref), '' for none.
 * `effects` and `at` go with `options`, one entry each: what the option would do to the brief (null: nothing to show) and which of the message's suggestions it is
 * (-1 for the "Decide for me" the page adds), which is how the server names a pick. `preface`: what Studio said just before the question, in a line of its
 * own ("I set the look to clinical but warm."), '' for none.
 */
export type Line = {
  id: string;
  /** The question sentence, at title size; '' when what Studio said is too long for a title and has no question of its own to lift out (it is all in `lead`). */
  text: string;
  /** Everything Studio said, as it was stored: what the map knows the question by. */
  said: string;
  options: string[];
  label: string;
  about: string;
  effects: AnswerEffects;
  at: number[];
  preface: string;
  /** What is said before the question, a short line each, at reading size. */
  lead: string[];
  /** Each option's second line (what the answer means), null for none; one entry per option. */
  details: (string | null)[];
};

const DECIDE = 'Decide for me';
export const isDecide = (option: string) => option.toLowerCase() === DECIDE.toLowerCase();
/** The old interview page's link to the brief page, not an answer: the brief is beside the conversation now. */
const NOT_ANSWERS = new Set(['Review the brief']);
/**
 * A question longer than this is not set as a title: at title size it is a wall of text. The interviewer is held to fewer (18); the page allows a
 * sentence that runs a little over, which is still four lines at most.
 */
export const TITLE_WORDS = 24;
const count = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/**
 * A question as the thread sets it: the sentence that asks, and what is said before it. The interviewer writes them apart (`lead`); a message from before it
 * did, or a question past the limit, is read here: short enough, it is the title; else its last sentence is, when that is a question of its own
 * ("…the second is on leave. Should it wait?"), and the rest is said before it; else nothing is a title and it is all read at reading size.
 */
function pieces(text: string, lead: string[] | null | undefined): { text: string; lead: string[] } {
  if (count(text) <= TITLE_WORDS) return { text, lead: lead ?? [] };
  if (lead) return { text: '', lead: [...lead, text] };
  const parts = text.trim().split(/(?<=[.?!])\s+(?=[\p{Lu}“"])/u), last = parts.at(-1)!;
  return parts.length > 1 && last.endsWith('?') && count(last) >= 3 && count(last) <= TITLE_WORDS ? { text: last, lead: [parts.slice(0, -1).join(' ')] } : { text: '', lead: [text] };
}

export const lineOf = (m: Pick<Message, 'id' | 'text' | 'suggestions'> & { label?: string | null; about?: string | null; effects?: unknown; lead?: string[] | null; details?: (string | null)[] | null }): Line => {
  const fx = readEffects(m.effects, m.suggestions.length);   // a stored value that does not read is no preview, not a broken thread
  const at = m.suggestions.flatMap((s, i) => (NOT_ANSWERS.has(s) ? [] : [i]));
  const options = at.map((i) => m.suggestions[i]), effects = at.map((i) => fx?.[i] ?? null), details = at.map((i) => m.details?.[i] ?? null);
  if (options.length && !options.some(isDecide)) { options.push(DECIDE); effects.push(null); at.push(-1); details.push(null); }
  // only a question has a title: a line with nothing to pick is read as it was said
  const q = options.length ? pieces(m.text, m.lead) : { text: m.text, lead: m.lead ?? [] };
  return { id: m.id, text: q.text, said: m.text, options, label: m.label ?? '', about: m.about ?? '', effects, at, preface: '', lead: q.lead, details };
};

/** A question in a few words, for the list of what was answered: its title, else what the map calls it, else what was said. */
export const shortOf = (l: Line) => l.text || l.label || l.lead.join(' ');

/** What the thread says Studio is doing when it writes `patch` into the brief: the piece by name where a person knows it by one. */
export function taskOf(patch: BriefPatch): string {
  if (patch.op === 'remove') return 'Taking it out of the brief';
  const v = (patch.value ?? {}) as { title?: unknown; label?: unknown }, name = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  const title = name(v.title), label = name(v.label);
  switch (patch.path.replace(/\.(-|\d+)$/, '')) {
    case 'screens': return title ? `Adding the ${title} screen` : 'Adding a screen';
    case 'pages': return title ? `Adding the ${title} page` : 'Adding a page';
    case 'roles': return label ? `Noting who uses it: ${label}` : 'Noting who uses it';
    case 'records': return label ? `Noting what it keeps: ${label}` : 'Noting what it keeps';
    case 'rules': return 'Writing down a rule';
    case 'lifecycles': return 'Mapping it from start to finish';
    case 'notifications': return 'Noting who hears about it';
    case 'reports': return title ? `Adding the ${title} report` : 'Adding a report';
    default: return patch.path.startsWith('design.') ? 'Setting the look' : 'Writing it into the brief';
  }
}

/**
 * What the thread says while Studio is writing the piece `w` (an `interview.writing` event, which comes before the patch it is about): "Choosing the next question"
 * for the question, else what `taskOf` says of a patch with that path and name. The name goes in as both title and label, as `taskOf` reads whichever its path calls for.
 */
export function writingTask(w: { path: string; name?: string; remove?: boolean }): string {
  if (w.path === 'ask') return 'Choosing the next question';
  return taskOf(w.remove ? { op: 'remove', path: w.path } : { path: w.path, value: w.name ? { title: w.name, label: w.name } : {} });
}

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
    else if (m.role === 'PERSON') { answered.push({ q: last ? shortOf(lineOf(last)) : '', a: m.text }); last = null; preface = ''; }
  }
  return { first, answered, last: last && { ...lineOf(last), preface } };
}


/** The words of a value with its keys in order, so two patches that say the same thing compare equal whatever order a store gave their keys. */
const canon = (v: unknown): string => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v) ?? 'null');

/** Whether two patches are the same change. */
export const samePatch = (a: BriefPatch, b: BriefPatch) => canon(a) === canon(b);
