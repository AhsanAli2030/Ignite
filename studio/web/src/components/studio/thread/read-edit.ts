import type { QueryClient } from '@tanstack/react-query';
import { BRIEF_UNSAVED, EDIT_DROPPED, EDIT_NOTHING, INTERVIEW_READ_FAILED, INTERVIEW_RUN_GRACE_MS, INTERVIEW_TURN_LIMIT_MS, PROJECT_ARCHIVED, type InterviewEvent, type Target } from 'studio-shared';
import { toast } from '@/components/kiln/toast';
import { StudioError, editBrief, keys } from '@/lib/studio/api';
import { STUDIO_BUSY, isBusy } from '@/lib/studio/failure';

/** What the page says when an edit never reached Studio (nothing answered): the sentence stays where it was written, and goes when it can. */
export const EDIT_UNSENT = 'Studio isn’t answering. What you wrote stays here, and goes when it is back.';
/** The same for a removal, which has no words to keep: the sentence is still in the brief. */
export const TAKE_OUT_UNSENT = 'Studio isn’t answering, so that sentence is still in the brief.';

/**
 * Sends words the person wrote into the brief, passes the stream's events to `onEvent`, and says in one toast how it ended. Resolves how it
 * ended:
 *  - `recorded`: Studio recorded something. `nothing`: it read them and found nothing to record.
 *  - `failed` and `unsaved`: it refused them (or the brief did); they are in no brief, so whoever sent them gives them back.
 *  - `unsent`: they never reached Studio (nothing answered, before any reply): they are unsent, not lost, and whoever wrote them keeps them and sends
 *    them again when the connection is back. Nothing is read again, since nothing changed.
 *  - `dropped`: the stream was cut after it started (see below).
 * The brief and the project are read again when it ends (not the messages: an edit is not part of the conversation).
 *
 *  - `edit.done` with patches: nothing is said. With none: EDIT_NOTHING.
 *  - an `error` event: BRIEF_UNSAVED when the brief would not take what Studio wrote, else INTERVIEW_READ_FAILED; so for a non-2xx (a 409 because Studio is still reading
 *    an answer says so: STUDIO_BUSY).
 *  - a stream that was cut: it ended with neither `edit.done` nor `error`, or the network failed on the way. That is
 *    not a failure: the server keeps reading it and may still save it, so the page says to check the brief (EDIT_DROPPED) rather than
 *    that it failed, reads the brief at once, and again when the server's run would have timed out and saved (the limit and its grace).
 */
export type EditOutcome = 'recorded' | 'nothing' | 'unsaved' | 'failed' | 'unsent' | 'dropped';
export async function readEdit(qc: QueryClient, slug: string, text: string, onEvent: (e: InterviewEvent) => void, target?: Target): Promise<EditOutcome> {
  let outcome: EditOutcome = 'dropped', final = false, heard = false, archived = false, busy = false;
  try {
    for await (const e of editBrief(slug, text, undefined, target)) {
      heard = true;
      onEvent(e);
      if (e.type === 'edit.done') [outcome, final] = [e.applied > 0 ? 'recorded' : 'nothing', true];
      else if (e.type === 'error') [outcome, final] = [e.code === 'unsaved' ? 'unsaved' : 'failed', true];
    }
  } catch (e) {
    // status 0 from the API seam is "nothing answered" (a stream that is cut after it started is a StreamDropped): the words never left
    archived = e instanceof StudioError && e.status === 409 && e.message === PROJECT_ARCHIVED;   // archived while the page was open: the server refused it in those words
    busy = isBusy(e);   // another run of Studio's is under way: refused in those words, and they say what happened
    if (!final) outcome = e instanceof StudioError && e.status === 0 && !heard ? 'unsent' : e instanceof StudioError && e.status >= 400 ? 'failed' : 'dropped';
  }
  const said = { recorded: null, nothing: EDIT_NOTHING, unsaved: BRIEF_UNSAVED, failed: busy ? STUDIO_BUSY : INTERVIEW_READ_FAILED, unsent: text.startsWith('Take out: ') ? TAKE_OUT_UNSENT : EDIT_UNSENT, dropped: EDIT_DROPPED }[outcome];
  if (said) toast.error(archived ? PROJECT_ARCHIVED : said);
  if (outcome === 'unsent') return outcome;
  const again = () => Promise.all([keys.brief(slug), keys.project(slug)].map((k) => qc.invalidateQueries({ queryKey: k })));
  if (outcome === 'dropped') window.setTimeout(() => void again(), INTERVIEW_TURN_LIMIT_MS + INTERVIEW_RUN_GRACE_MS);
  await again();
  return outcome;
}
