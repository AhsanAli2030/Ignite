/**
 * What can go wrong, in words: a failure is told by what it says (a status, a payload that did not parse, no answer), and each screen
 * gets one sentence for it. Pure, so bun tests it. Settings' own sentences for a change that did not save are in settings.ts.
 */
import { BRIEF_ASKING, BRIEF_MOVED, BRIEF_READING, PROJECT_ARCHIVED } from 'studio-shared';
import { z } from 'zod';

/** The words a failed call carries when the API gave none (the status in brackets): never shown to a person. */
export const NO_WORDS = 'Request failed';

/** What the API says (a 409) when an answer or a change to the brief comes while Studio is still reading the last one: the words are given back to the person with these. */
export const STUDIO_BUSY = 'Studio is still reading your last answer.';

/** Whether `e` is that refusal. */
export const isBusy = (e: unknown) => {
  const { status, message } = (e ?? {}) as { status?: unknown; message?: unknown };
  return status === 409 && message === STUDIO_BUSY;
};

/** Copying to the clipboard was refused (no permission, or a page that is not secure). */
export const COPY_DENIED = 'Copying isn’t allowed here.';

export type Why = 'forbidden' | 'gone' | 'conflict' | 'offline' | 'unreadable' | 'other';
/**
 * Told by what the failure says: a 403, a 404, a 409, a payload that did not parse, no answer (`status: 0` from the API seams, a wait that ran
 * out); anything else is just "failed". A bug in the page (a TypeError) is "failed", never "Studio isn’t answering".
 */
export function whyFailed(e: unknown): Why {
  const { status, name, unreadable } = (e ?? {}) as { status?: unknown; name?: unknown; unreadable?: unknown };
  if (unreadable === true || e instanceof z.ZodError) return 'unreadable';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'gone';
  if (status === 409) return 'conflict';
  if (status === 0 || name === 'TimeoutError' || name === 'AbortError') return 'offline';
  return 'other';
}

/** The statuses whose message the API wrote for the person (a refusal with a reason), not a framework's. */
const SAID = new Set([400, 409, 422, 503]);

/**
 * One sentence for something the person asked for that did not happen: the API's own words when it refused with a reason (400, 409,
 * 422, 503), else one by what happened. `fallback` is the plain case ("Studio couldn’t start that change."); `gone` is what a 404 says is gone (the project, unless
 * the action is on something else: "This change isn’t here any more.").
 */
export function actionFailed(e: unknown, fallback: string, gone = 'This project isn’t here any more.'): string {
  const { status, message } = (e ?? {}) as { status?: unknown; message?: unknown };
  const why = whyFailed(e);
  if (why === 'offline') return 'Studio isn’t answering. Try again when it is back.';
  if (why === 'forbidden') return 'You don’t have access to do that.';
  if (why === 'gone') return gone;
  if (why === 'unreadable') return 'Studio’s answer couldn’t be read, so that may not have gone through.';
  if (typeof status === 'number' && SAID.has(status) && typeof message === 'string' && !message.startsWith(NO_WORDS) && /\s/.test(message.trim()) && message.length <= 240) return /[.!?…”’)]$/.test(message.trim()) ? message.trim() : `${message.trim()}.`;
  return fallback;
}

/**
 * Approving the brief: a 409 means it changed under the person (`BRIEF_MOVED`), unless the server says why in its own words, as it does for an
 * archived project (`PROJECT_ARCHIVED`), while Studio is still reading an answer (`BRIEF_READING`) and while an app's questions wait for their
 * answers (`BRIEF_ASKING`): then those words are shown.
 */
export function approveFailed(e: unknown): string {
  const { status, message } = (e ?? {}) as { status?: unknown; message?: unknown };
  return status === 409 && message !== PROJECT_ARCHIVED && message !== BRIEF_READING && message !== BRIEF_ASKING ? BRIEF_MOVED : actionFailed(e, 'The brief wasn’t approved.');
}

/** One sentence for a page or list that did not load; `thing` starts it ("Settings", "Running previews"). */
export function loadFailed(e: unknown, thing: string): string {
  const why = whyFailed(e);
  if (why === 'unreadable') return `${thing} came back in a form Studio can’t read.`;
  return why === 'offline' ? `${thing} couldn’t be loaded because Studio isn’t answering.` : `${thing} couldn’t be loaded.`;
}

/** One sentence for what stays on screen after a refresh failed: it is still shown, and may be out of date. `thing` starts the plain case ("Settings"). */
export function staleFailed(e: unknown, thing: string): string {
  const why = whyFailed(e);
  if (why === 'offline') return 'Studio isn’t answering, so what’s shown may be out of date.';
  if (why === 'forbidden') return `You no longer have access to ${thing.charAt(0).toLowerCase()}${thing.slice(1)}, so what’s shown may be out of date.`;
  if (why === 'unreadable') return `${thing} came back in a form Studio can’t read, so what’s shown may be out of date.`;
  return `${thing} couldn’t be refreshed, so what’s shown may be out of date.`;
}
