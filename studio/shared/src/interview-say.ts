/**
 * What the interviewer may say. A question reaches the page in pieces (a lead, the question, the answers and a second line for each),
 * and each piece has a limit so the page reads like a person talking, not a form. These limits and readers are the one place that
 * decides it: the builder tells the model, the API checks what it sent, and the page keeps its line short with the same numbers.
 */
import { isDecide, maxAnswers, takesDecide, type AskKind } from './ask-control';

export const ASK_LIMITS = { leadLines: 1, leadWords: 20, questionWords: 14, suggestionsMax: 4, labelWords: 8, detailWords: 16, noteWords: 8 } as const;
/** How many lead lines a stored message may hold: a question from before the limit came down to one still shows what it said. */
export const STORED_LEAD_LINES = 3;

/** The longest thought shown ("Thought for 12s"), in characters. */
export const THOUGHT_MAX = 120;
/** The longest line Cinder says for Studio ("Wrote down the two signers"), in characters: a few words. */
export const NOTE_MAX = 48;

/** Words the interviewer's own machinery goes by: a thought or note that says one is about how Studio works, not about the person's app. */
const SHOP_TALK = /update_brief|preview_answers|\bask tool\b|\btools?\b|\bschema\b|\bjson\b|\bpatch(es)?\b|\blint\b|\bdimension\b|\bcoverage\b|\benum\b|\blifecycles?\b/i;

/** A thought or note that is fit to show: trimmed, and not empty, too long, markup, code or shop talk. `null` otherwise, and the page says nothing. */
export function sayable(text: unknown, max: number): string | null {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  return t === '' || t.length > max || /[<`]/.test(t) || SHOP_TALK.test(t) ? null : t;
}

/**
 * A shouted word (`APPROVED`), the characters of code and `key:value` with no space after the colon: signs that a thought reads a value off the model's own data. A time
 * ("9:00") is not one: a digit right before the colon is fine. Case matters here.
 */
const SHOUTED = /\b[A-Z]{3,}\b|[_{}[\]=]|(?<!\d):[A-Za-z0-9]/;
/**
 * The tool talk and values a thought would not use about a person's app: "call", "field", "flag", "the brief marks", `true`, `null`; the machinery's own words about a write that was
 * sent back ("the error", "an error", "that error", "this error", "the error says", "error message"); and the person spoken of as "the user" on their own screen. "Errors" and "refused" are
 * ordinary words about a person's app ("Billing errors go to the manager.", "A refused refund goes back to the owner."): they are not here.
 */
const TOOL_TALK = /\b(?:true|false|null|calls?|field|flag)\b|\b(?:the|an|that|this) error\b|\berror (?:says?|said|messages?)\b|\bbrief marks\b|\bthe user\b/i;

/**
 * The words of a thought, when they are fit to show: `sayable`, and none of the ways a thought shows the model working through its own tools and data (a shouted word,
 * a value, tool talk, the characters of code, `key:value` with no space after the colon, but not a time). `null` otherwise, and the page says nothing.
 */
export function thoughtSayable(text: unknown): string | null {
  const t = sayable(text, THOUGHT_MAX);
  return t && !SHOUTED.test(t) && !TOOL_TALK.test(t) ? t : null;
}

/** The newest whole sentence of a text that is still arriving (ends in `.`, `?` or `!`, then a space or the end); '' while there is none yet. */
export function lastSentence(text: string): string {
  return text.match(/\S[\s\S]*?[.?!](?=\s|$)/g)?.at(-1) ?? '';
}

/** A non-empty string, trimmed; `undefined` for anything else. */
const text = (x: unknown) => (typeof x === 'string' && x.trim() !== '' ? x.trim() : undefined);

/** The lines said before a question, as stored or relayed: 1 to `STORED_LEAD_LINES` non-empty strings, else `null` (a question with no lead). What the interviewer may say now is `ASK_LIMITS.leadLines`, which `overLimit` holds it to. */
export function readAskLead(raw: unknown): string[] | null {
  const lines = Array.isArray(raw) ? raw.map(text) : [];
  return lines.length >= 1 && lines.length <= STORED_LEAD_LINES && lines.every((x) => x !== undefined) ? (lines as string[]) : null;
}

/** The second line of each answer, by index: exactly `count` entries, each a non-empty string or `null`, at least one a string; else `null`. */
export function readAskDetails(raw: unknown, count: number): (string | null)[] | null {
  if (!Array.isArray(raw) || raw.length !== count || !raw.every((x) => x === null || text(x) !== undefined)) return null;
  const details = raw.map((x) => (x === null ? null : text(x)!));
  return details.some((x) => x !== null) ? details : null;
}

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** The first limit a question breaks, as a sentence the model can act on ("The question is 31 words; ask it in at most 14."); `null` when it is within all of them. `kind`: the control it is answered with. */
export function overLimit(piece: { lead?: string[]; question: string; suggestions: { label: string; detail?: string }[] }, kind?: AskKind): string | null {
  // a question's kind says how many answers it may have (a multi 6, a scale 5; with none it is a choice, 4), and a "Decide for me" is one more on a choice and a words (`takesDecide`)
  const L = ASK_LIMITS, labels = piece.suggestions.map((s) => s.label), plain = maxAnswers(kind ?? 'choice'), most = plain + (takesDecide(kind ?? 'choice') && labels.some(isDecide) ? 1 : 0);
  const lead = piece.lead ?? [];
  if (lead.length > L.leadLines) return `The lead is ${lead.length} lines; say it in at most ${L.leadLines}.`;
  for (const [i, line] of lead.entries()) {
    if (wordCount(line) > L.leadWords) return `Lead line ${i + 1} is ${wordCount(line)} words; say it in at most ${L.leadWords}.`;
  }
  if (wordCount(piece.question) > L.questionWords) return `The question is ${wordCount(piece.question)} words; ask it in at most ${L.questionWords}.`;
  if (labels.length > most) return `There are ${labels.length} answers; give at most ${plain}${most > plain ? ' and a "Decide for me"' : labels.some(isDecide) ? ', and no "Decide for me": this kind has none' : ''}.`;
  for (const [i, s] of piece.suggestions.entries()) {
    if (wordCount(s.label) > L.labelWords) return `Answer ${i + 1} is ${wordCount(s.label)} words; label it in at most ${L.labelWords}.`;
    if (s.detail && wordCount(s.detail) > L.detailWords) return `The detail of answer ${i + 1} is ${wordCount(s.detail)} words; say it in at most ${L.detailWords}.`;
  }
  return null;
}
