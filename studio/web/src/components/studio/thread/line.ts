import { DECIDE, controlOf, isDecide, isQuestion, readEffects, readFocus, type AnswerEffects, type AskControl, type BriefPatch, type PickOf } from 'studio-shared';
import type { AnsweredItem } from '@/components/kiln/answered';
import type { Message } from '@/lib/mock/studio/schemas';

/**
 * Something Studio said: a question when it has a control (`control`: answers to pick, a range, or the person's own words). `label` and `about`: what the map says of it and what it is about (a mention ref), '' for none.
 * `effects` and `at` go with `options`, one entry each: what the option would do to the brief (null: nothing to show) and which of the message's suggestions it is
 * (-1 for the "Decide for me" the page adds), which is how the server names a pick. `preface`: what Studio said just before the question, in a line of its
 * own ("I set the look to clinical but warm."), '' for none.
 */
export type Line = {
  id: string;
  /** The message's own suggestions, as stored (`at` indexes into them; `options` is what the page lists of them). */
  suggestions: string[];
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
  /** How it is answered (studio-shared `AskControl`); null: not a question, a plain line. */
  control: AskControl | null;
  /** The words of the question it is about, drawn in the room's colour; null for none. */
  focus: string | null;
};

export { isDecide };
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

export const lineOf = (m: Pick<Message, 'id' | 'text' | 'suggestions'> & { label?: string | null; about?: string | null; effects?: unknown; lead?: string[] | null; details?: (string | null)[] | null; control?: unknown; focus?: string | null }): Line => {
  const fx = readEffects(m.effects, m.suggestions.length);   // a stored value that does not read is no preview, not a broken thread
  // the answers in the order they were given, and a "Decide for me" last wherever it was put (and only one): the controls read everything before it as the answers
  const listed = m.suggestions.flatMap((s, i) => (NOT_ANSWERS.has(s) ? [] : [i]));
  const at = [...listed.filter((i) => !isDecide(m.suggestions[i])), ...listed.filter((i) => isDecide(m.suggestions[i])).slice(0, 1)];
  const options = at.map((i) => m.suggestions[i]), effects = at.map((i) => fx?.[i] ?? null), details = at.map((i) => m.details?.[i] ?? null);
  // a message whose only suggestions are not answers (the old "Review the brief") is a line, not a question: unless its control needs none
  let control = controlOf({ control: m.control, suggestions: m.suggestions });
  if (!at.length && control?.kind !== 'number' && control?.kind !== 'words') control = null;
  // "Decide for me" is offered where Studio's own pick is not already showing: on a choice, and on words
  if ((control?.kind === 'choice' || control?.kind === 'words') && !options.some(isDecide)) { options.push(DECIDE); effects.push(null); at.push(-1); details.push(null); }
  // only a question has a title: a line with nothing to answer is read as it was said
  const q = control ? pieces(m.text, m.lead) : { text: m.text, lead: m.lead ?? [] };
  return { id: m.id, suggestions: m.suggestions, text: q.text, said: m.text, options, label: m.label ?? '', about: m.about ?? '', effects, at, preface: '', lead: q.lead, details, control, focus: control ? readFocus(m.focus, q.text) : null };
};

/** A pick as a control makes it (indexes into `line.options`, what the page lists) in the message's own suggestions (`line.at`); undefined for one that is not an answer of the message ("Decide for me"), which is sent as the words it is. */
export function messagePick(pick: PickOf, line: Pick<Line, 'at'>): PickOf | undefined {
  if ('value' in pick) return pick;
  const own = ('option' in pick ? [pick.option] : pick.options).map((i) => line.at[i] ?? -1);
  if (own.some((i) => i < 0)) return undefined;
  return 'option' in pick ? { option: own[0] } : { options: own };
}

/** The other way: a pick by the message's own suggestions, as a control draws it (indexes into `line.options`); null when one is not listed. */
export function optionPick(pick: PickOf, line: Pick<Line, 'at'>): PickOf | null {
  if ('value' in pick) return pick;
  const on = ('option' in pick ? [pick.option] : pick.options).map((i) => line.at.indexOf(i));
  if (on.some((i) => i < 0)) return null;
  return 'option' in pick ? { option: on[0] } : { options: on };
}

/** The places in `line.options` of the answers a pick (by the message's own suggestions) is of, ascending; none for a value or a pick that is not listed. */
export function optionsOf(pick: PickOf | undefined, line: Pick<Line, 'at'>): number[] {
  const o = pick && optionPick(pick, line);
  return (o && ('option' in o ? [o.option] : 'options' in o ? o.options : []) || []).slice().sort((a, b) => a - b);
}

/** What the answers at `on` (places in `line.options`) would do to the brief, joined in the options' order. */
export const effectsOf = (line: Pick<Line, 'effects'>, on: number[]): BriefPatch[] => on.slice().sort((a, b) => a - b).flatMap((i) => line.effects[i] ?? []);

/** A question in a few words, for the list of what was answered: its title, else what the map calls it, else what was said. */
export const shortOf = (l: Line) => l.text || l.label || l.lead.join(' ');

/** What the thread says Studio is doing when it writes `patch` into the brief: the piece by name where a person knows it by one. */
export function taskOf(patch: BriefPatch): string {
  if (patch.op === 'remove') return 'Taking it out of the brief';
  const v = (patch.value ?? {}) as { title?: unknown; label?: unknown }, name = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  const title = name(v.title), label = name(v.label);
  // a collection written whole in one go ("screens": seven of them) says how many, or "screens" while they are still being written: never "a screen"
  if (/^(screens|pages|reports|rules)$/.test(patch.path)) {
    const n = Array.isArray(patch.value) ? patch.value.length : 0;
    if (n !== 1) return patch.path === 'rules' ? 'Writing down the rules' : n ? `Adding ${n} ${patch.path}` : `Adding ${patch.path}`;
  }
  switch (patch.path.startsWith('lifecycles.') ? 'lifecycles' : patch.path.replace(/\.(-|\d+)$/, '')) {   // (a step or a move of a journey too)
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

/** A piece of the brief that a patch writes: what a person calls it (`kind`: "Screen", "Rule"; `name`: "My day") and the mention ref of what it lands on (`page:today`, `role:physio`, `rec:invoice`) when it has one. */
export type Piece = { kind: string; name: string; about: string | null };

const named = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
const humanKey = (key: unknown) => { const k = named(key); return k ? (k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())) : null; };
/**
 * The piece a patch writes into the brief, or null when it writes none (a removal, a change to the look, the app's name, a field of a piece): a screen, a kind of person, a
 * record, a rule, a notice, a report, a journey; a page or a section of a website. Only a piece set whole counts (its collection, appended to or at a place), as `taskOf` names it.
 */
export function pieceOf(patch: BriefPatch): Piece | null {
  if (patch.op === 'remove') return null;
  const v = (patch.value ?? {}) as Record<string, unknown>, key = (k: unknown, ns: string) => (named(k) ? `${ns}:${named(k)}` : null);
  const piece = (kind: string, name: unknown, about: string | null = null): Piece => ({ kind, name: named(name) ?? `New ${kind.toLowerCase()}`, about });
  const at = patch.path.match(/^([a-z]+)\.(-|\d+)$/)?.[1], sec = patch.path.match(/^pages\.\d+\.sections\.(-|\d+)$/);
  if (sec) return typeof patch.value === 'string' ? piece('Section', patch.value) : null;
  switch (at) {
    case 'screens': return piece('Screen', v.title, key(v.key, 'page'));
    case 'pages': return piece('Page', v.title, key(v.key, 'page'));
    case 'roles': return piece('Person', v.label, key(v.key, 'role'));
    case 'records': return piece('Record', v.label, key(v.key, 'rec'));
    case 'rules': return piece('Rule', v.text);
    case 'notifications': return piece('Notice', v.when);
    case 'reports': return piece('Report', v.title);
    case 'lifecycles': return piece('Journey', humanKey(v.record));
    default: return null;
  }
}

/**
 * The pieces a patch writes. One for a piece set whole (`pieceOf`). A collection written whole in one go (`screens`: seven of them, as the interviewer often writes them)
 * is each piece of it that the brief (`before`: as it was) did not already hold by that name: what Studio added, not what it wrote down again.
 */
export function piecesOf(patch: BriefPatch, before: unknown): Piece[] {
  const flow = flowPiece(patch, before);
  if (flow) return [flow];
  const one = pieceOf(patch);
  if (one) return [one];
  if (patch.op === 'remove' || !/^[a-z]+$/.test(patch.path) || !Array.isArray(patch.value)) return [];
  const each = (list: unknown) => (Array.isArray(list) ? list : []).flatMap((value) => pieceOf({ path: `${patch.path}.-`, value }) ?? []);
  const had = new Set(each((before as Record<string, unknown> | null)?.[patch.path]).map((x) => x.name));
  return each(patch.value).filter((x) => !had.has(x.name));
}

/**
 * A change to a workflow that is not one written whole (`pieceOf`: a journey): a step or a move added, changed or taken out, named as the brief (`before`)
 * names it ("Rescheduled", "Check in"), on its record. Null for any other patch.
 */
function flowPiece(patch: BriefPatch, before: unknown): Piece | null {
  const m = patch.path.match(/^lifecycles\.(\d+)(?:\.(states|moves)\.(-|\d+))?(\..+)?$/);
  if (!m || (!m[2] && !m[4] && patch.op !== 'remove')) return null;   // a journey written whole is `pieceOf`'s
  const life = ((before as { lifecycles?: { record?: unknown; states?: unknown[]; moves?: unknown[] }[] } | null)?.lifecycles ?? [])[Number(m[1])];
  const record = named(life?.record), about = record ? `rec:${record}` : null;
  if (!m[2]) return { kind: patch.op === 'remove' ? 'Taken out' : 'Journey', name: humanKey(record) ?? 'Journey', about };
  const kind = m[2] === 'states' ? 'Step' : 'Move';
  const was = (m[3] === '-' ? null : (life?.[m[2] as 'states' | 'moves'] ?? [])[Number(m[3])]) as { key?: unknown; label?: unknown } | null | undefined;
  const v = (m[4] || patch.op === 'remove' ? null : patch.value) as { key?: unknown; label?: unknown } | null;
  const name = named(v?.label) ?? humanKey(v?.key) ?? named(was?.label) ?? humanKey(was?.key) ?? `A ${kind.toLowerCase()}`;
  return { kind: patch.op === 'remove' && !m[4] ? 'Taken out' : kind, name, about };
}

/**
 * What the thread says while Studio is writing the piece `w` (an `interview.writing` event, which comes before the patch it is about): "Choosing the next question"
 * for a website's question, "Writing the questions" for an app's round (`ask_batch`) and "Finishing the brief" for its end (`finish`), else what `taskOf` says of a
 * patch with that path and name. The name goes in as both title and label, as `taskOf` reads whichever its path calls for.
 */
export function writingTask(w: { path: string; name?: string; remove?: boolean }): string {
  if (w.path === 'ask') return 'Choosing the next question';
  if (w.path === 'ask_batch') return 'Writing the questions';
  if (w.path === 'finish') return 'Finishing the brief';
  return taskOf(w.remove ? { op: 'remove', path: w.path } : { path: w.path, value: w.name ? { title: w.name, label: w.name } : {} });
}

/**
 * The transcript as the thread shows it: the idea, each question with its answer, and what Studio said last if unanswered. `unread`: the conversation ends on an
 * answer to a question (nothing of Studio's after it), with that question as it was asked. While Studio is reading, that is the answer being read. When it is not, the
 * run that was to read it failed or was cut off: `unreadOf` then gives the thread with that question open again.
 */
export function readThread(messages: Message[]) {
  const first = messages[0]?.role === 'PERSON' ? messages[0].text : null;
  const answered: (AnsweredItem & { id: string })[] = [];
  let last: Message | null = null, preface = '', unread: { question: Line; text: string } | null = null;
  const rest = messages.slice(first === null ? 0 : 1);
  for (const [i, m] of rest.entries()) {
    const next = rest[i + 1];
    if (m.role === 'STUDIO' && !isQuestion(m) && next?.role === 'STUDIO' && isQuestion(next)) preface = m.text;   // a line of Studio's that leads into the question after it
    else if (m.role === 'STUDIO') { last = m; unread = null; }
    else if (m.role === 'PERSON') {
      unread = last && isQuestion(last) ? { question: { ...lineOf(last), preface }, text: m.text } : null;
      answered.push({ id: last?.id ?? '', q: last ? shortOf(lineOf(last)) : '', a: m.text }); last = null; preface = '';
    }
  }
  return { first, answered, last: last && { ...lineOf(last), preface }, unread };
}

/** What Studio says above a question that is open again because its answer was never read. */
export const NOT_READ = 'Your last answer didn\u2019t reach Studio. Here is the question again.';

/**
 * The thread when Studio is not reading and the conversation ends on an answer: that answer was never read (the server puts the next one in its place), so its
 * question is the open one again and the answer is no chip in the trail. A thread that does not end so is itself.
 */
export function unreadOf<T extends ReturnType<typeof readThread>>(t: T): T {
  if (!t.unread) return t;
  const q = t.unread.question;
  return { ...t, answered: t.answered.slice(0, -1), last: { ...q, lead: [NOT_READ, ...q.lead] }, unread: null };
}


/** The words of a value with its keys in order, so two patches that say the same thing compare equal whatever order a store gave their keys. */
const canon = (v: unknown): string => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v) ?? 'null');

/** Whether two patches are the same change. */
export const samePatch = (a: BriefPatch, b: BriefPatch) => canon(a) === canon(b);
