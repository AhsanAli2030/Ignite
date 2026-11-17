import { NOTES_MAX, noteSchema, targetSchema, type Note, type Target } from './shared';

/** `shot` and `found` are the API's to set, never a sender's. */
const own = ({ shot, found, ...t }: Target): Target => t;

/**
 * A request's `target` (what the person pointed at), checked with `targetSchema`: undefined when none was sent or it is not a target
 * (dropped with a warning, and the request goes on: pointing never fails a request).
 */
export function readTarget(raw: unknown, warn: (m: string) => void): Target | undefined {
  if (raw === undefined || raw === null) return undefined;
  const t = targetSchema.safeParse(raw);
  if (!t.success) warn(`dropped a target that is not one: ${t.error.issues[0]?.message}`);
  return t.success ? own(t.data) : undefined;
}

/** A request's `notes`, each one checked alone with `noteSchema`: one that is not a note is dropped with a warning, the rest go on in order, at most `NOTES_MAX`. */
export function readNotes(raw: unknown, warn: (m: string) => void): Note[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const n = noteSchema.safeParse(x);
    if (!n.success) warn(`dropped a note that is not one: ${n.error.issues[0]?.message}`);
    return n.success ? [{ ...n.data, target: own(n.data.target) }] : [];
  }).slice(0, NOTES_MAX);
}
