/**
 * Brief patches: `path` is dot-separated ("records.2.fields", "design.palette.accent"); a numeric
 * segment indexes an array, and "-" appends. The Interviewer's update_brief tool emits these; the
 * same function applies them on the server and, optimistically, in the browser.
 *
 * `remove` takes a list item or an object key out. An item is found by its words (`match`) when it is not where the
 * index says: Studio may have added or taken out a sentence since the page was built, and the person's removal still
 * has to take out the sentence they meant, or nothing. A path that names the list itself with a `match` ("openQuestions",
 * "Who pays?") takes out the item that says it: without a `match` it would take the whole list. One walker serves the app Brief and the website Brief.
 */
import { ZodError } from 'zod';
import { briefSchema, type Brief, type DEPTHS } from './brief';

export type SetPatch = { op?: 'set'; path: string; value: unknown };
export type RemovePatch = { op: 'remove'; path: string; match?: string };
export type BriefPatch = SetPatch | RemovePatch;

/** A removal found nothing to remove: what it named is not there any more. */
export class PatchConflict extends Error {}

/* The sentences a refused brief write is told in: the API's answer, the mock's, and the toast say them alike. */
/** A removal found nothing to remove (409). */
export const REMOVE_CONFLICT = 'That sentence changed, so it wasn’t removed.';
/** A removal named its item by words and gave none (400): an empty match would find the first item with no words of its own, never the one meant. */
const NO_WORDS = 'A removal’s match is the words of what it removes, and has some';
/** The brief changed between the check and the approval (409): approving it as it was read would approve what was never checked. */
export const BRIEF_MOVED = 'The brief changed while you were approving it. Have a look, then approve again.';
/**
 * The brief was approved while Studio was still reading an answer (409): the turn would write that answer into the brief after the approval, as a
 * new version, and the plan would be made from the brief without it.
 */
export const BRIEF_READING = 'Studio is still reading your last answer. Approve the brief once it has asked its next question.';
/**
 * An app's brief was approved, or words were sent as a change, while a round of Studio's questions waits for its answers (409): the
 * answers (or Let Studio decide, which keeps Studio's picks) come first, so nothing is built from a brief the answers would still change.
 */
export const BRIEF_ASKING = 'Answer Studio’s questions first, or let Studio decide.';
/** An interview turn's patches could not be saved (the turn's `error` event, code `unsaved`). */
export const BRIEF_UNSAVED = 'Studio couldn’t save that to the brief.';
/** Any write to an archived project (409): it is read-only, on the server as in the page. */
export const PROJECT_ARCHIVED = 'This project is archived.';

/**
 * The sentence a change the Brief refuses is told in (400): "That change doesn’t fit the brief — <what is wrong>". The API answers with it and
 * the mock with the same function, so the two cannot drift.
 */
export function refusal(e: unknown): string {
  const why = e instanceof ZodError
    ? e.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'brief'}: ${i.message}`).join('; ')
    : e instanceof Error ? e.message.slice(0, 300) : '';
  return `That change doesn’t fit the brief${why ? ` — ${why}` : ''}`;
}

/** An answer or an edit that Studio could not read: its run failed, or the request was refused (the interview's `error` event without a code, or a non-2xx). */
export const INTERVIEW_READ_FAILED = 'Studio couldn’t read that.';
/** An edit was read and Studio found nothing in the words to record (`edit.done` with 0 applied). */
export const EDIT_NOTHING = 'Studio read that, but it changed nothing in the brief.';
/**
 * An edit's stream ended without its `edit.done` or an `error`, or the network failed under it: the server may still be reading it and may
 * save it, so it is not said to have failed. The page reads the brief again at once and again when the server's run would have timed out.
 */
export const EDIT_DROPPED = 'The connection dropped. Check the brief before writing that again.';

/**
 * What a patch may do to a depth the person chose when they started (`locked`: that depth, or null): nothing. Returns the patch to
 * apply, or why it is refused. A `context` that is set keeps the depth; a `context` that is removed, or a path at or under
 * `context.depth` / `context.depthLocked`, is refused (removing `context` would make the schema put back the default depth).
 */
export function keepDepth(patch: BriefPatch, locked: (typeof DEPTHS)[number] | null): BriefPatch | string {
  if (!locked) return patch;
  if (/^context\.(depth|depthLocked)(\.|$)/.test(patch.path) || (patch.path === 'context' && patch.op === 'remove')) return 'the person chose this depth; keep it';
  if (patch.path === 'context' && patch.op !== 'remove' && patch.value && typeof patch.value === 'object') return { ...patch, value: { ...patch.value, depth: locked, depthLocked: true } };
  return patch;
}

/** What a list item says: a rule's text, a notification's trigger, or the string itself. */
export const itemText = (item: unknown): string =>
  typeof item === 'string' ? item : ((item as { text?: string; when?: string } | null)?.text ?? (item as { when?: string } | null)?.when ?? '');

const isIndex = (k: string) => /^\d+$/.test(k);
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

/** `root` with `patch` applied, as a copy. Not validated: the caller parses the result against its own schema. */
export function walkPatch<T extends object>(root: T, patch: BriefPatch): T {
  const next = structuredClone(root) as Record<string, any>;
  const parts = patch.path.split('.');
  if (parts.some((k) => UNSAFE.has(k))) throw new Error(`"${patch.path}" is not a place in the brief`);
  let node: any = next;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    const idx = k === '-' ? node.length : isIndex(k) ? Number(k) : k;
    if (node[idx] == null) {   // missing or null: a removal has nothing to take out of; a set makes it
      if (patch.op === 'remove') throw new PatchConflict(`Nothing at "${parts.slice(0, i + 1).join('.')}" to remove from`);
      node[idx] = /^\d+$|^-$/.test(parts[i + 1]) ? [] : {};
    }
    node = node[idx];
  }
  const last = parts[parts.length - 1];
  const at = isIndex(last) ? Number(last) : last;
  if (patch.op !== 'remove') {
    if (last === '-' && Array.isArray(node)) node.push(patch.value);
    else node[at] = patch.value;
  } else if (Array.isArray(node)) {
    const { match } = patch;
    if (match !== undefined && !match.trim()) throw new PatchInvalid(NO_WORDS);
    const i = match === undefined
      ? (typeof at === 'number' && at < node.length ? at : -1)
      : typeof at === 'number' && at < node.length && itemText(node[at]) === match ? at : node.findIndex((x) => itemText(x) === match);
    if (i < 0) throw new PatchConflict(`Nothing at "${patch.path}"${match === undefined ? '' : ` says “${match}”`}`);
    node.splice(i, 1);
  } else if (patch.match !== undefined && node !== null && typeof node === 'object' && Array.isArray(node[at])) {
    if (!patch.match.trim()) throw new PatchInvalid(NO_WORDS);
    // The path names the list itself ("openQuestions") and `match` the item in it, as the interviewer writes it: that item goes, not the whole list.
    const list = node[at] as unknown[];
    const i = list.findIndex((x) => itemText(x) === patch.match);
    if (i < 0) throw new PatchConflict(`Nothing at "${patch.path}" says “${patch.match}”`);
    list.splice(i, 1);
  } else if (node !== null && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, at)) {   // an own key: "toString" is on every object and is not in the brief
    delete node[at];
  } else {
    throw new PatchConflict(`Nothing at "${patch.path}" to remove`);
  }
  return next as T;
}

/** The patch a `brief.patch` event carries (the interviewer writes it, the API relays it, the page applies it), or null when the event is not one. */
export function patchOfEvent(e: { path?: unknown; value?: unknown; op?: unknown; match?: unknown }): BriefPatch | null {
  if (typeof e.path !== 'string') return null;
  if (e.op === 'remove') return typeof e.match === 'string' ? { op: 'remove', path: e.path, match: e.match } : { op: 'remove', path: e.path };
  return { path: e.path, value: e.value };
}

/** A mention ref's shape (`page:today`, `role:frontDesk`, `rec:appointment`): what names a thing the map may or may not have. */
const REF = /^(page|role|rec):\S+$/;

/**
 * What the interviewer said of its question (the `ask` event's `label` and `about`), as the API keeps it and the page reads it: a label
 * trimmed and cut at 60 characters, and an `about` only when it has a ref's shape and fits its column (120 characters at most). Both ''
 * when they are not words.
 */
export function cleanAsk(e: { label?: unknown; about?: unknown }): { label: string; about: string } {
  const label = typeof e.label === 'string' ? e.label.trim().slice(0, 60).trimEnd() : '';
  const about = typeof e.about === 'string' && e.about.trim().length <= 120 && REF.test(e.about.trim()) ? e.about.trim() : '';
  return { label, about };
}

/**
 * The open questions a brief holds that are the question being asked: the same label (ignoring case) about the same thing. The map draws the question being
 * asked itself, so one held under the same label and subject would be drawn twice and counted twice. A question with no label is never a twin.
 */
export function heldTwins<Q extends { label: string; about: string }>(held: readonly Q[], asked: { label?: string; about?: string }): Q[] {
  const same = (t: string | undefined) => (t ?? '').trim().toLowerCase();
  return held.filter((q) => same(q.label) !== '' && same(q.label) === same(asked.label) && same(q.about) === same(asked.about));
}

/** A patch from outside (the body of a PATCH /brief) that is not one: the words are for the person who sent it. */
export class PatchInvalid extends Error {}

/**
 * The patches of a PATCH /brief body, checked: `set` (the default op) needs a path and a value, `remove` a path and, when it has one,
 * a `match` that is words. The API answers 400 with the message and so does the mock.
 */
export function parseBriefPatches(raw: unknown): BriefPatch[] {
  if (!Array.isArray(raw)) throw new PatchInvalid('Patches are a list');
  return raw.map((x) => {
    const p = x as { op?: unknown; path?: unknown; value?: unknown; match?: unknown } | null;
    if (!p || typeof p.path !== 'string' || !p.path) throw new PatchInvalid('Each patch needs a path');
    if (p.op === 'remove') {
      if (p.match === undefined) return { op: 'remove', path: p.path };
      if (typeof p.match !== 'string') throw new PatchInvalid('A removal’s match is the words of what it removes');
      if (!p.match.trim()) throw new PatchInvalid(NO_WORDS);
      return { op: 'remove', path: p.path, match: p.match };
    }
    if (p.op !== undefined && p.op !== 'set') throw new PatchInvalid('A patch is a set or a remove');
    if (p.value === undefined) throw new PatchInvalid('Each patch that sets needs a path and a value');
    return { path: p.path, value: p.value };
  });
}

/** The value at a dot path of a brief; undefined when nothing is there. */
const valueAt = (root: unknown, path: string): unknown => path.split('.').reduce<any>((node, k) => (node == null ? undefined : node[k]), root);
const filled = (v: unknown) => (typeof v === 'string' ? v.trim() !== '' : Array.isArray(v) ? v.length > 0 : v != null);

/**
 * `after` (the brief once `patch` is applied to `before`) without the open questions the patch settled: one that names the brief path of the
 * fact it waits for (`fact`, "contact.email") goes when a `set` at that path, under it or over it leaves it with a value it did not have. The
 * note it drew on the map, its sentence and its place in the count of questions left go with it. A removal never settles one (it only moves
 * the items after it), and a question whose path was filled when it was held stays until that value is replaced.
 */
export function settledQuestions<T extends { openQuestions: { fact?: string }[] }>(before: T, after: T, patch: BriefPatch): T {
  if (patch.op === 'remove') return after;
  const p = patch.path;
  const keep = after.openQuestions.filter((q) => {
    const f = q.fact?.trim();
    if (!f || !(p === f || f.startsWith(`${p}.`) || p.startsWith(`${f}.`))) return true;
    const now = valueAt(after, f);
    return !filled(now) || JSON.stringify(now) === JSON.stringify(valueAt(before, f));
  });
  return keep.length === after.openQuestions.length ? after : { ...after, openQuestions: keep };
}

export const applyPatch = (brief: Brief, patch: BriefPatch): Brief => settledQuestions(brief, briefSchema.parse(walkPatch(brief, patch)), patch);

/** What each suggestion would do to the brief, by suggestion index: its patches, or null when it has none to show (item 5). */
export type AnswerEffects = (BriefPatch[] | null)[];

/** One patch as the interviewer's tools write it: `value_json` is the new value as JSON text. */
export type ToolPatch = { path: string; op?: 'set' | 'remove'; value_json?: unknown; match?: string };

/**
 * The value a tool field called `..._json` holds. It is asked for as JSON text, and the model sometimes writes the JSON value itself in its place (the array or the
 * object): text is read as JSON, anything else is that value. The same value either way. Text that is not JSON and does not start as JSON does (`{`, `[`, `"`) is a
 * bare word where a JSON string was asked for (a role key written `office`, not `"office"`): it is that text, trimmed. Text that starts as JSON and is not, or no text, throws.
 */
export const readJsonField = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch (e) {
    const text = raw.trim();
    if (!text || /^[[{"]/.test(text)) throw e;
    return text;
  }
};

/** Why a suggestion has no preview: its index, and the reason in a sentence. */
export type DroppedEffect = { suggestion: number; reason: string };

/**
 * What the interviewer's `preview_answers` tool sends (`raw`: for suggestion `suggestion`, the patches it would make if the person sent it),
 * checked against `brief` as it stands when the question is asked. A suggestion is previewed whole or not at all: its patches are read as
 * `update_brief` reads them, passed through `guard` (the interviewer's own refusals: a depth the person chose, a website's uploads), and applied
 * in order with `apply`; one that does not read, is refused or does not apply makes the suggestion null, as do no patches or an index that is
 * not one of the `count` suggestions. The first set for an index wins. `effects` has `count` entries; `dropped` says why each set that was sent
 * and is not in it was left out (a suggestion not sent at all is not dropped, it just has none).
 */
export function previewEffects<B>(
  brief: B, apply: (b: B, p: BriefPatch) => B, guard: (p: BriefPatch) => BriefPatch | string, count: number,
  raw: { suggestion: number; patches: ToolPatch[] }[],
): { effects: AnswerEffects; dropped: DroppedEffect[] } {
  const effects: AnswerEffects = Array.from({ length: count }, () => null);
  const dropped: DroppedEffect[] = [], seen = new Set<number>();
  for (const { suggestion: i, patches } of raw) {
    if (!Number.isInteger(i) || i < 0 || i >= count) { dropped.push({ suggestion: i, reason: `not one of the ${count} suggestions (0 to ${count - 1})` }); continue; }
    if (seen.has(i)) { dropped.push({ suggestion: i, reason: 'already given: the first set for a suggestion stands' }); continue; }
    seen.add(i);
    try {
      let at = brief;
      const kept = patches.map((t): BriefPatch => {
        const removing = t.op === 'remove';
        if (!removing && t.value_json === undefined) throw new Error(`"${t.path}": a set needs value_json`);
        let value: unknown;
        if (!removing) { try { value = readJsonField(t.value_json); } catch { throw new Error(`"${t.path}": value_json is not valid JSON`); } }
        const asked: BriefPatch = removing ? { op: 'remove', path: t.path, ...(t.match === undefined ? {} : { match: t.match }) } : { path: t.path, value };
        const ok = guard(asked);
        if (typeof ok === 'string') throw new Error(`"${t.path}": ${ok}`);
        at = apply(at, ok);
        return ok;
      });
      if (!kept.length) throw new Error('no patches');
      effects[i] = kept;
    } catch (e) {
      dropped.push({ suggestion: i, reason: (e instanceof ZodError ? e.issues.slice(0, 3).map((x) => `${x.path.join('.') || 'brief'}: ${x.message}`).join('; ') : (e as Error).message).slice(0, 300) });
    }
  }
  return { effects, dropped };
}

/** A stored or relayed `AnswerEffects`, checked: null unless `raw` is a list; each of the `count` entries is a non-empty list of patches that parse, else null. */
export function readEffects(raw: unknown, count: number): AnswerEffects | null {
  if (!Array.isArray(raw)) return null;
  return Array.from({ length: count }, (_, i) => {
    const set = raw[i];
    if (!Array.isArray(set) || !set.length) return null;
    try { return parseBriefPatches(set); } catch { return null; }
  });
}
