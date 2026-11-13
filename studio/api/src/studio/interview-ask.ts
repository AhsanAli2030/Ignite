import type { Message as MessageRow } from '../prisma/client';
import { Prisma } from '../prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { saveTurn } from './interview-error';
import { ASK_LIMITS, NOTE_MAX, cleanAsk, readAskDetails, readAskLead, readEffects, sayable, thoughtSayable, type AnswerEffects, type BriefPatch, type InterviewEvent } from './shared';

/** Streams the lead word by word, as the interview page shows Studio saying it. */
export async function streamQuestion(emit: (e: InterviewEvent) => void, text: string) {
  for (const chunk of text.match(/\S+\s*/g) ?? [text]) {
    emit({ type: 'question.delta', text: chunk });
    await new Promise((r) => setTimeout(r, 18));
  }
}

/** The words of a `thinking` line, when they are fit to show (see `thoughtSayable`); undefined otherwise, and nothing is sent. */
export function thoughtOf(raw: unknown): string | undefined {
  return thoughtSayable(raw) ?? undefined;
}

/** The longest name of a piece being written that is sent on. */
const WRITING_NAME_MAX = 60;

/**
 * What a `writing` line says is being written (the interviewer's, while its model still writes), as the event the page reads; undefined when it has no path. `path` is
 * the patch's own (`ask` for the question); `name` goes on only when it is fit to show (see `sayable`), else it is left out and the page says the piece without it.
 */
export function writingEvent(e: Record<string, unknown>): Extract<InterviewEvent, { type: 'interview.writing' }> | undefined {
  if (typeof e.path !== 'string' || !e.path) return undefined;
  const name = sayable(e.name, WRITING_NAME_MAX);
  return { type: 'interview.writing', path: e.path, ...(name ? { name } : {}), ...(e.remove === true ? { remove: true } : {}) };
}

/** The note on a patch line (what Studio would tell the person it just wrote down), when it is a few plain words; undefined otherwise, and the patch goes without it. */
export function noteOf(raw: unknown): string | undefined {
  const note = sayable(raw, NOTE_MAX);
  return note && note.split(/\s+/).length <= ASK_LIMITS.noteWords ? note : undefined;
}

/** A question as the interviewer asked it, in the pieces the page shows: `lead` is empty and `details` null when it said none (or said them wrongly). */
export type Asked<D extends string> = { question: string; lead: string[]; dimension: D; suggestions: string[]; details: (string | null)[] | null; label: string; about: string };

/** A lead of more lines than the page shows keeps its first lines, and the line that is the last one it shows says the rest as well: the case the question rests on is not lost. */
function fitLead(raw: unknown): unknown {
  const max = ASK_LIMITS.leadLines;
  if (!Array.isArray(raw) || raw.length <= max || !raw.every((x) => typeof x === 'string')) return raw;
  return [...raw.slice(0, max - 1), raw.slice(max - 1).map((x) => x.trim()).filter(Boolean).join(' ')];
}

/** The `ask` line's pieces, kept to what the page can show (at most four suggestions, `details` one per suggestion, a lead of at most three lines). */
export function askedOf<D extends string>(e: Record<string, unknown>, question: string, dimension: D): Asked<D> {
  const suggestions = Array.isArray(e.suggestions) ? (e.suggestions as string[]).slice(0, ASK_LIMITS.suggestionsMax) : [];
  const details = readAskDetails(Array.isArray(e.details) ? e.details.slice(0, suggestions.length) : e.details, suggestions.length);
  return { question, lead: readAskLead(fitLead(e.lead)) ?? [], dimension, suggestions, details, ...cleanAsk(e) };
}

/** The second line of the suggestion of `question` whose label is exactly `answer` (stored, read with `readAskDetails`); null when it has none: the question has no details, the answer is not one of its suggestions as written, or that suggestion has no second line. */
export function detailOf(question: { suggestions: unknown; details: unknown } | undefined, answer: string): string | null {
  const suggestions = Array.isArray(question?.suggestions) ? (question!.suggestions as unknown[]) : [];
  const at = suggestions.indexOf(answer);
  return at < 0 ? null : (readAskDetails(question!.details, suggestions.length)?.[at] ?? null);
}

/** What a transcript line tells the interviewer: who said it, its words, for Studio's questions the lead said before them, and for a person's answer that picked a suggestion the second line it had (`detailOf` the question just before it). */
export function transcriptOf(rows: Pick<MessageRow, 'role' | 'text' | 'dimension' | 'lead' | 'suggestions' | 'details'>[]) {
  return rows.map((m, i) => {
    const lead = readAskLead(m.lead), detail = m.role === 'PERSON' ? detailOf(rows[i - 1], m.text) : null;
    return { role: m.role, text: m.text, dimension: m.dimension, ...(lead ? { lead } : {}), ...(detail ? { detail } : {}) };
  });
}

/**
 * Says Studio's question: the lead is streamed line by line, then `save` writes what the answer wrote to the brief, then the question is kept as a message with its
 * pieces (`add`), and `question.done` carries them all, the question's own words in `text`. A question with no lead streams nothing. The brief is written just before the
 * message is: a page that joins the run reads a brief that has the run's patches only once the question is on its way, so it never sees the one without the other for long.
 */
export async function sayAsked<M extends { id: string }>(
  add: (m: { role: 'STUDIO'; text: string; dimension: string; suggestions: string[]; label: string; about: string; lead: string[]; details: (string | null)[] | null }) => Promise<M>,
  asked: Asked<string>, emit: (e: InterviewEvent) => void, save?: () => Promise<unknown>,
) {
  const { question: text, lead, dimension, suggestions, details, label, about } = asked;
  if (lead.length) await streamQuestion(emit, lead.join('\n'));
  await save?.();
  const msg = await add({ role: 'STUDIO', text, dimension, suggestions, label, about, lead, details });
  // the dimension is a website's too (the page only reads its words), so the event's own type is not narrowed to an app's
  emit({ type: 'question.done', id: msg.id, dimension, suggestions, label, about, text, ...(lead.length ? { lead } : {}), ...(details ? { details } : {}) } as InterviewEvent);
  return msg;
}

/** The suggestion of a question the person picked (`POST /messages`' `pick`): the message it is on and its index; null when the body has no readable one. */
export type AnswerPick = { message: string; option: number };
export function readPick(raw: unknown): AnswerPick | null {
  const p = raw as { message?: unknown; option?: unknown } | null;
  return p && typeof p.message === 'string' && Number.isInteger(p.option) && (p.option as number) >= 0 ? { message: p.message, option: p.option as number } : null;
}

/**
 * Applies the effects of a picked suggestion before the turn runs (item 5). It does so only when the pick is what it says: the question
 * the answer replies to is the latest STUDIO message and `pick.message`, the answer's words are that message's suggestion as written, its
 * stored effects have a set for it, and the brief takes that set (`write`: a conflict, a refusal or a busy brief makes it not apply, which
 * is no error). Then the patches are emitted at once, flagged `saved` (the brief has them already), and the message's effects are cleared, so a retry of a turn that failed does not
 * apply them twice. Returns what was applied, or null: the answer is then read as typed, as it always was.
 * `rows`: the project's messages in order, the answer (the person's last message) last.
 */
export async function applyPick(
  db: Pick<PrismaService, 'message'>, rows: Pick<MessageRow, 'id' | 'role' | 'text' | 'suggestions' | 'effects'>[], pick: AnswerPick | null,
  write: (patches: BriefPatch[]) => Promise<unknown>, emit: (e: InterviewEvent) => void, log: (why: string) => void,
): Promise<{ option: number; applied: BriefPatch[] } | null> {
  const answer = rows.at(-1), question = rows.at(-2);
  if (!pick || answer?.role !== 'PERSON' || question?.role !== 'STUDIO' || question.id !== pick.message) return null;
  const suggestions = Array.isArray(question.suggestions) ? (question.suggestions as string[]) : [];
  if (suggestions[pick.option] !== answer.text) return null;
  const applied = readEffects(question.effects, suggestions.length)?.[pick.option];
  if (!applied) return null;
  try {
    await write(applied);
  } catch (e) {
    log((e as Error).message);
    return null;
  }
  for (const p of applied) emit({ type: 'brief.patch', ...p, saved: true });   // the brief has them: a page that joins the run reads it so, and does not apply them again
  await db.message.update({ where: { id: question.id }, data: { effects: Prisma.DbNull } });
  return { option: pick.option, applied };
}

/** What a turn does the moment the interviewer says it: `ask` gets the question and the patches written so far, `effects` what each suggestion would do. */
export type Hooks<A> = { ask?: (asked: A, patches: BriefPatch[]) => Promise<void>; effects?: (raw: unknown) => Promise<void> };

/**
 * The hooks of a turn (an app's and a website's alike): the question comes first (`ask`: the question's lead is streamed, the patches so far are saved, the question is kept as
 * a message), the previews after it (`effects`: stored on the message, then sent). `message` is the question once it is kept.
 *
 * A previews' storage that fails once the question is saved is no failed turn: it is logged, with the message's id, and nothing is sent (the page has the
 * question, and reads the previews when it next reads the messages).
 */
export function questionHooks<A, M extends { id: string; suggestions: unknown }>(o: {
  /** Saves the patches written before the question; throws what `saveTurn` says when the brief will not take them. */
  write: (patches: BriefPatch[]) => Promise<unknown>;
  /** Streams the lead, calls `save` (the patches written before the question), keeps the question as a message and says it is done. */
  say: (asked: A, save: () => Promise<unknown>) => Promise<M>;
  setEffects: (id: string, effects: AnswerEffects) => Promise<void>;
  emit: (e: InterviewEvent) => void;
  log: (message: string) => void;
}) {
  let message: M | null = null;
  const hooks: Hooks<A> = {
    ask: async (asked, patches) => {
      // The patches were validated by the interviewer against the same schema; persist them in one go.
      const save = async () => { if (patches.length) await saveTurn(() => o.write(patches), (why) => o.log(`could not save the interview's patches: ${why}`)); };
      message = await o.say(asked, save);
    },
    effects: async (raw) => {
      const kept = message;
      const effects = kept && readEffects(raw, (kept.suggestions as string[]).length);
      if (!kept || !effects?.some(Boolean)) return;
      try {
        await o.setEffects(kept.id, effects);
      } catch (e) {
        o.log(`the previews of message ${kept.id} were not stored: ${(e as Error).message}`);
        return;
      }
      o.emit({ type: 'question.effects', id: kept.id, effects });
    },
  };
  return { hooks, get message() { return message; } };
}

/**
 * The hooks of one run, in order and watched: `ask` and `effects` queue the hooks (the question is always kept before its previews; an `ask` after the
 * answer was cancelled queues nothing), `onAbort` stops the run unless the question is kept (then it goes on writing the previews), `settle` waits for the
 * queue. A hook that throws before the question is kept stops the run and is thrown from `settle`; after it, the turn stands and `settle` only logs it.
 * `stop` is read when it is needed, so it may be defined after the run starts.
 */
export function hookChain<A>(hooks: Hooks<A>, stop: () => void, signal: AbortSignal | undefined, log: (message: string) => void) {
  let chain: Promise<void> = Promise.resolve(), kept = false, failed: unknown = null;
  const inOrder = (hook: () => Promise<void>) => {
    chain = chain.then(hook).catch((e) => { failed ??= e; if (!kept) stop(); });
  };
  return {
    ask(asked: A, written: BriefPatch[]) {
      if (hooks.ask && !signal?.aborted) inOrder(async () => { await hooks.ask!(asked, written); kept = true; });
    },
    effects(raw: unknown) {
      if (hooks.effects) inOrder(() => hooks.effects!(raw));
    },
    onAbort() {
      if (!kept) stop();
    },
    /** The question is said and kept (`question.done` has been sent): what the run thinks from here on is not for the page. */
    get kept() { return kept; },
    async settle() {
      await chain;
      if (!failed) return;
      if (!kept) throw failed;
      log(`after the question was kept: ${(failed as Error).message ?? failed}`);
    },
  };
}
