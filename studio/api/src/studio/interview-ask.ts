import type { Message as MessageRow } from '../prisma/client';
import { Prisma } from '../prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { saveTurn } from './interview-error';
import { readEffects, type AnswerEffects, type BriefPatch, type InterviewEvent } from './shared';

/** Streams a question word by word, as the interview page shows Studio writing it. */
export async function streamQuestion(emit: (e: InterviewEvent) => void, text: string) {
  for (const chunk of text.match(/\S+\s*/g) ?? [text]) {
    emit({ type: 'question.delta', text: chunk });
    await new Promise((r) => setTimeout(r, 18));
  }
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
 * is no error). Then the patches are emitted at once and the message's effects are cleared, so a retry of a turn that failed does not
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
  for (const p of applied) emit({ type: 'brief.patch', ...p });
  await db.message.update({ where: { id: question.id }, data: { effects: Prisma.DbNull } });
  return { option: pick.option, applied };
}

/** What a turn does the moment the interviewer says it: `ask` gets the question and the patches written so far, `effects` what each suggestion would do. */
export type Hooks<A> = { ask?: (asked: A, patches: BriefPatch[]) => Promise<void>; effects?: (raw: unknown) => Promise<void> };

/**
 * The hooks of a turn (an app's and a website's alike): the question comes first (`ask`: the patches so far are saved, the question is streamed and kept as
 * a message), the previews after it (`effects`: stored on the message, then sent). `message` is the question once it is kept.
 *
 * A previews' storage that fails once the question is saved is no failed turn: it is logged, with the message's id, and nothing is sent (the page has the
 * question, and reads the previews when it next reads the messages).
 */
export function questionHooks<A, M extends { id: string; suggestions: unknown }>(o: {
  /** Saves the patches written before the question; throws what `saveTurn` says when the brief will not take them. */
  write: (patches: BriefPatch[]) => Promise<unknown>;
  say: (asked: A) => Promise<M>;
  setEffects: (id: string, effects: AnswerEffects) => Promise<void>;
  emit: (e: InterviewEvent) => void;
  log: (message: string) => void;
}) {
  let message: M | null = null;
  const hooks: Hooks<A> = {
    ask: async (asked, patches) => {
      // The patches were validated by the interviewer against the same schema; persist them in one go.
      if (patches.length) await saveTurn(() => o.write(patches), (why) => o.log(`could not save the interview's patches: ${why}`));
      message = await o.say(asked);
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
    async settle() {
      await chain;
      if (!failed) return;
      if (!kept) throw failed;
      log(`after the question was kept: ${(failed as Error).message ?? failed}`);
    },
  };
}
