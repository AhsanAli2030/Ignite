import type { QueryClient } from '@tanstack/react-query';
import { BRIEF_UNSAVED, EDIT_DROPPED, EDIT_NOTHING, INTERVIEW_READ_FAILED, INTERVIEW_RUN_GRACE_MS, INTERVIEW_TURN_LIMIT_MS, type InterviewEvent } from 'studio-shared';
import { toast } from '@/components/kiln/toast';
import { StudioError, editBrief, keys } from '@/lib/studio/api';

/**
 * Sends words the person wrote into the brief, passes the stream's events to `onEvent`, and says in one toast how it ended. Resolves how it
 * ended (`recorded`: Studio recorded something; `failed` and `unsaved`: the words are not in the brief, so whoever sent them gives them back). The brief and the project are read again when it ends (not the messages: an edit is not part of the
 * conversation).
 *
 *  - `edit.done` with patches: nothing is said. With none: EDIT_NOTHING.
 *  - an `error` event: BRIEF_UNSAVED when the brief would not take what Studio wrote, else INTERVIEW_READ_FAILED; so for a non-2xx.
 *  - anything else is a stream that was cut: it ended with neither `edit.done` nor `error`, or the network failed on the way. That is
 *    not a failure: the server keeps reading it and may still save it, so the page says to check the brief (EDIT_DROPPED) rather than
 *    that it failed, reads the brief at once, and again when the server's run would have timed out and saved (the limit and its grace).
 */
export type EditOutcome = 'recorded' | 'nothing' | 'unsaved' | 'failed' | 'dropped';
export async function readEdit(qc: QueryClient, slug: string, text: string, onEvent: (e: InterviewEvent) => void): Promise<EditOutcome> {
  let outcome: EditOutcome = 'dropped', final = false;
  try {
    for await (const e of editBrief(slug, text)) {
      onEvent(e);
      if (e.type === 'edit.done') [outcome, final] = [e.applied > 0 ? 'recorded' : 'nothing', true];
      else if (e.type === 'error') [outcome, final] = [e.code === 'unsaved' ? 'unsaved' : 'failed', true];
    }
  } catch (e) {
    if (!final) outcome = e instanceof StudioError && e.status >= 400 ? 'failed' : 'dropped';
  }
  const said = { recorded: null, nothing: EDIT_NOTHING, unsaved: BRIEF_UNSAVED, failed: INTERVIEW_READ_FAILED, dropped: EDIT_DROPPED }[outcome];
  if (said) toast.error(said);
  const again = () => Promise.all([keys.brief(slug), keys.project(slug)].map((k) => qc.invalidateQueries({ queryKey: k })));
  if (outcome === 'dropped') window.setTimeout(() => void again(), INTERVIEW_TURN_LIMIT_MS + INTERVIEW_RUN_GRACE_MS);
  await again();
  return outcome;
}
