/**
 * How a question of the interview is answered (docs/superpowers/specs/2026-11-20-interview-v3-design.md §1). The interviewer names a control beside its
 * question; the page draws the control that fits; an answer is sent as words and, when it is one the control made, as a pick. These types and readers are
 * the one place that decides it: the builder tells the model, the API checks what it sent and applies a pick, and the page draws from the same rules.
 */

export type AskControl =
  /** 2 to 4 suggestions: pick one. */
  | { kind: 'choice' }
  /** Exactly 2 suggestions; the first is the yes. */
  | { kind: 'confirm' }
  /** 2 to 6 suggestions, any number picked; `on`: the ones Studio proposes (indexes into the suggestions). */
  | { kind: 'multi'; on: number[] }
  /** 3 to 5 suggestions in order, least to most; `at`: Studio's own pick. */
  | { kind: 'scale'; at: number }
  /** No suggestions. `(max - min) / step` is a whole number, at most `CONTROL_LIMITS.numberSteps`; `value` is on a step. */
  | { kind: 'number'; min: number; max: number; step: number; value: number; unit: string; marks?: { at: number; label: string }[] }
  /** 0 to 3 suggestions, each a whole answer to start from; the composer is the control. */
  | { kind: 'words' };
export type AskKind = AskControl['kind'];
export const ASK_KINDS: readonly AskKind[] = ['choice', 'confirm', 'multi', 'scale', 'number', 'words'];

export const CONTROL_LIMITS = { choiceMin: 2, choiceMax: 4, multiMin: 2, multiMax: 6, scaleMin: 3, scaleMax: 5, wordsMax: 3, numberSteps: 200, unitWords: 3, marksMax: 5, markWords: 2, focusWords: 4 } as const;

/** What an answer picked, by the question's own suggestions (their index in the message), beside the message it answers. */
export type PickOf = { option: number } | { options: number[] } | { value: number };
export type AnswerPick = { message: string } & PickOf;

/** "Decide for me" is a way past a question, not one of its answers: the rules below count the answers. */
export const DECIDE = 'Decide for me';
export const isDecide = (s: string) => s.trim().toLowerCase() === DECIDE.toLowerCase();

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const whole = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const between = (n: number, lo: number, hi: number) => n >= lo && n <= hi;

/**
 * The control the model sent, as the value to read. The model's other JSON fields are text (`value_json`), so it may send the control as JSON text too: text that
 * parses is the value it holds (`controlFault` then judges that); text that does not is a fault, in words for the model. Anything that is not text is the value as it is.
 */
export function parseControl(raw: unknown): { value: unknown; fault: string | null } {
  if (typeof raw !== 'string') return { value: raw, fault: null };
  try {
    return { value: JSON.parse(raw), fault: null };
  } catch {
    return { value: null, fault: 'The control is text that is not JSON: send it as an object with a `kind`, such as {"kind":"choice"}.' };
  }
}

/**
 * The first rule `raw` breaks as the control of a question with these suggestions, as a sentence the model can act on; null when it is a control and keeps
 * them all. `suggestions`: the question's, as sent. A "Decide for me" among them is not counted as an answer; only a choice and a words take one (`answersKept`).
 */
export function controlFault(raw: unknown, suggestions: string[]): string | null {
  const L = CONTROL_LIMITS, n = suggestions.filter((s) => !isDecide(s)).length, c = raw as Record<string, unknown> | null;
  if (!c || typeof c !== 'object' || !ASK_KINDS.includes(c.kind as AskKind)) return `The control's kind is one of ${ASK_KINDS.join(', ')}.`;
  // on these three Studio's own proposal (the yes, `on`, `at`) is already showing, and Send takes it: a "Decide for me" has nothing left to decide
  if (['confirm', 'multi', 'scale'].includes(c.kind as string) && suggestions.some(isDecide)) return `A ${c.kind} has no "Decide for me": your own proposal is what it would pick, so leave it out.`;
  switch (c.kind as AskKind) {
    case 'choice': return between(n, L.choiceMin, L.choiceMax) ? null : `A choice has ${L.choiceMin} to ${L.choiceMax} answers; this has ${n}.`;
    case 'confirm': return n === 2 ? null : `A confirm has exactly 2 answers, the yes first; this has ${n}.`;
    case 'multi': {
      if (!between(n, L.multiMin, L.multiMax)) return `A multi has ${L.multiMin} to ${L.multiMax} answers; this has ${n}.`;
      const on = c.on;
      return Array.isArray(on) && on.every((i) => whole(i) && between(i, 0, n - 1)) && new Set(on).size === on.length ? null : '`on` lists the answers you propose, each index once, from 0.';
    }
    case 'scale':
      if (!between(n, L.scaleMin, L.scaleMax)) return `A scale has ${L.scaleMin} to ${L.scaleMax} stops in order; this has ${n}.`;
      return whole(c.at) && between(c.at, 0, n - 1) ? null : '`at` is the index of the stop you would pick, from 0.';
    case 'number': {
      if (suggestions.length) return 'A number has no answers: its range is the control.';
      const { min, max, step, value, unit, marks } = c;
      if (!num(min) || !num(max) || !num(step) || !num(value) || !(max > min) || !(step > 0)) return 'A number needs min, max (above min), step (above 0) and value.';
      const steps = (max - min) / step, at = (value - min) / step;
      if (Math.abs(steps - Math.round(steps)) > 1e-9 || steps > L.numberSteps) return `The range is a whole number of steps, at most ${L.numberSteps}.`;
      if (!between(value, min, max) || Math.abs(at - Math.round(at)) > 1e-9) return '`value` is on a step between min and max.';
      if (typeof unit !== 'string' || !unit.trim() || words(unit) > L.unitWords) return `The unit is 1 to ${L.unitWords} words ("minutes", "orders a day").`;
      if (marks === undefined) return null;
      const ok = Array.isArray(marks) && marks.length <= L.marksMax && marks.every((m) => m && typeof m === 'object' && num((m as { at: unknown }).at) && between((m as { at: number }).at, min, max)
        && typeof (m as { label: unknown }).label === 'string' && (m as { label: string }).label.trim() !== '' && words((m as { label: string }).label) <= L.markWords);
      return ok ? null : `Marks: at most ${L.marksMax}, each { at: a value in the range, label: at most ${L.markWords} words }.`;
    }
    case 'words': return n <= L.wordsMax ? null : `Words has at most ${L.wordsMax} answers to start from; this has ${n}.`;
  }
}

/**
 * What is wrong with asking these answers as a `choice`, when its answers show it is another control: an answer that says "both" or "all" means several can be true
 * (a `multi`); answers that each start with a figure differ only by an amount (a `number`, or a `scale` of stops). Null when it reads as a real choice. It is a
 * tell, not a proof: the interviewer is sent it once, and what it sends next is taken.
 */
export function choiceFault(labels: string[]): string | null {
  const real = labels.map((l) => l.trim()).filter((l) => l && !isDecide(l));
  if (real.some((l) => /^(both|all|either|any)\b/i.test(l)))
    return 'One of these answers means several can be true ("Both…", "All…"): ask it as a `multi`, each thing an answer of its own, with `on` the ones you propose, and leave the combined answer out.';
  if (real.length >= 2 && real.every((l) => /^[~≈]?\s*[£$€]?\d/.test(l)))
    return 'These answers differ only by an amount: ask it as a `number` (the range, your best guess as `value`, the `unit`), or as a `scale` when only these stops make sense.';
  return null;
}

/** `raw` as the control of a question with these suggestions, or null when it is not one. */
export function readAskControl(raw: unknown, suggestions: string[]): AskControl | null {
  if (controlFault(raw, suggestions)) return null;
  const c = raw as AskControl;
  switch (c.kind) {   // only what the type names is kept
    case 'multi': return { kind: 'multi', on: [...c.on].sort((a, b) => a - b) };
    case 'scale': return { kind: 'scale', at: c.at };
    case 'number': return { kind: 'number', min: c.min, max: c.max, step: c.step, value: c.value, unit: c.unit.trim(), ...(c.marks?.length ? { marks: c.marks.map((m) => ({ at: m.at, label: m.label.trim() })) } : {}) };
    default: return { kind: c.kind };
  }
}

/**
 * What the page draws for a message of Studio's: its stored control when that is valid for its suggestions; else, for one that has suggestions (a message
 * from before controls, or a control that does not read), a guess: two that start "Yes" and "No" are a confirm, anything else a choice; else null, a plain line.
 */
export function controlOf(m: { control?: unknown; suggestions: string[] }): AskControl | null {
  const stored = readAskControl(m.control, m.suggestions);
  if (stored) return stored;
  if (!m.suggestions.length) return null;
  const [a, b] = m.suggestions;
  return m.suggestions.length === 2 && /^yes\b/i.test(a) && /^no\b/i.test(b) ? { kind: 'confirm' } : { kind: 'choice' };
}

/** A message of Studio's that waits for an answer: it has suggestions, or its stored control needs none (a number, words with nothing to start from). */
export function isQuestion(m: { control?: unknown; suggestions: string[] }): boolean {
  if (m.suggestions.length) return true;
  const kind = readAskControl(m.control, m.suggestions)?.kind;
  return kind === 'number' || kind === 'words';
}

/**
 * The words of an answer a control made: the label (choice, confirm, scale, a start for words), the labels joined, or "None of these" (multi), the value and
 * its unit (number). Null when `pick` is not one this control can make. The page sends these words; the API applies a pick only when the answer's words are these.
 */
export function answerText(control: AskControl, suggestions: string[], pick: PickOf): string | null {
  if ('value' in pick) return control.kind === 'number' && Number.isFinite(pick.value) ? `${pick.value} ${control.unit}` : null;
  if ('options' in pick) {
    if (control.kind !== 'multi' || !pick.options.every((i) => Number.isInteger(i) && i >= 0 && i < suggestions.length) || new Set(pick.options).size !== pick.options.length) return null;
    return pick.options.length ? [...pick.options].sort((a, b) => a - b).map((i) => suggestions[i]).join(', ') : 'None of these';
  }
  return control.kind !== 'multi' && control.kind !== 'number' && Number.isInteger(pick.option) && suggestions[pick.option] !== undefined ? suggestions[pick.option] : null;
}

/**
 * A pick as a page sent it: an option (a whole number, 0 or more), several options (whole numbers, each once, sorted here; none is "None of these"), or a
 * value (a finite number), beside the id of the message it answers. Anything else is null, and the answer is read as typed.
 */
export function readPick(raw: unknown): AnswerPick | null {
  const p = raw as Record<string, unknown> | null;
  if (!p || typeof p !== 'object' || typeof p.message !== 'string' || !p.message) return null;
  const given = (['option', 'options', 'value'] as const).filter((k) => p[k] !== undefined);
  if (given.length !== 1) return null;
  if (given[0] === 'option') return whole(p.option) && p.option >= 0 ? { message: p.message, option: p.option } : null;
  if (given[0] === 'value') return num(p.value) ? { message: p.message, value: p.value } : null;
  const o = p.options;
  return Array.isArray(o) && o.length <= CONTROL_LIMITS.multiMax && o.every((i) => whole(i) && i >= 0) && new Set(o).size === o.length
    ? { message: p.message, options: [...(o as number[])].sort((x, y) => x - y) } : null;
}

/** The most answers a question of this kind keeps. */
export function maxAnswers(kind: AskKind): number {
  const L = CONTROL_LIMITS;
  return { choice: L.choiceMax, confirm: 2, multi: L.multiMax, scale: L.scaleMax, words: L.wordsMax, number: 0 }[kind];
}

/**
 * How many of these labels a question of this kind keeps: the kind's most, and one more when it is a choice or a words and a "Decide for me" is among the labels (the
 * other kinds have none). The one count that the limit, the interviewer's cut and the API's cut all use, so a question is not valid in one and cut in another.
 */
export function answersKept(kind: AskKind, labels: string[]): number {
  return maxAnswers(kind) + ((kind === 'choice' || kind === 'words') && labels.some(isDecide) ? 1 : 0);
}

/**
 * What a question offered, in one line, for the interviewer's own transcript: the answers with their second lines, and which were proposed (multi),
 * Studio's own pick (scale), or the range, the value and the unit (number). With it, words a person typed in place of a control can be read.
 */
export function controlSaid(control: AskControl, suggestions: string[], details?: (string | null)[] | null): string {
  if (control.kind === 'number') return `Answer: a number of ${control.unit}, ${control.min} to ${control.max} in steps of ${control.step} (you proposed ${control.value})`;
  if (!suggestions.length) return 'Answer: their own words';
  const list = suggestions.map((s, i) => `${i + 1}. ${s}${details?.[i] ? ` (${details[i]})` : ''}`).join(' | ');
  if (control.kind === 'multi') return `Answers, any number (you proposed ${control.on.length ? control.on.map((i) => i + 1).join(', ') : 'none'}): ${list}`;
  if (control.kind === 'scale') return `Answers, a scale from least to most (you proposed ${control.at + 1}): ${list}`;
  return `Answers: ${list}`;
}

/** The words of the question it is about, when they are 1 to 4 words that occur in it; else null (the question is drawn plain). */
export function readFocus(raw: unknown, question: string): string | null {
  if (typeof raw !== 'string') return null;
  const f = raw.trim();
  return f && words(f) <= CONTROL_LIMITS.focusWords && question.includes(f) ? f : null;
}
