import { BRIEF_UNSAVED, type InterviewEvent } from './shared';

/** A failure the person can act on, phrased for the interview page. `unsaved`: the turn's patches were not saved (the page shows them live and takes them back). */
export class InterviewError extends Error {
  constructor(message: string, readonly code?: 'unsaved') {
    super(message);
  }
}

/** What the stream says when a turn throws: the sentence of an InterviewError (and its code), or a plain one for anything else. */
export function interviewErrorEvent(e: unknown): Extract<InterviewEvent, { type: 'error' }> {
  if (!(e instanceof InterviewError)) return { type: 'error', message: 'The interview stopped unexpectedly. Send your answer again.' };
  return e.code ? { type: 'error', message: e.message, code: e.code } : { type: 'error', message: e.message };
}

/**
 * Saves what an interview turn learned. The patches were shown live as they were written, so a turn whose patches do not
 * save (the Brief was too busy, or refused them) is a failed turn that says so; it must not go on to ask the next question
 * as if they were kept. The cause goes to the log.
 */
export async function saveTurn<T>(write: () => Promise<T>, log: (why: string) => void): Promise<T> {
  try {
    return await write();
  } catch (e) {
    log((e as Error).message);
    throw new InterviewError(BRIEF_UNSAVED, 'unsaved');
  }
}
