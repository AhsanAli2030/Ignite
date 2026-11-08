import type { Message as MessageRow } from '../prisma/client';
import { Prisma } from '../prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { readEffects, type BriefPatch, type InterviewEvent } from './shared';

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
