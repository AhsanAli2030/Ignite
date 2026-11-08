/**
 * Settings (settings.html): the four limits and what Studio accepts for each, the sentences for what can go wrong, and the
 * small time words the screen uses. Pure, so bun tests it.
 */
import { z } from 'zod';
import { LIMIT_RANGES } from 'studio-shared';
import type { Settings } from '@/lib/mock/studio/schemas';

export type LimitKey = keyof Settings['limits'];
export type Draft = Partial<Record<LimitKey, string>>;

/**
 * `min`/`max`: what the API keeps (studio-shared `LIMIT_RANGES`, which `SettingsService.update` clamps to, so a number outside them
 * would save as another number; the screen asks for one inside). A limit is always above zero. `places`: decimals the column keeps (cost is
 * Decimal(10,2) in studio.prisma). `min`/`step` are also the input's own, so its arrow keys move by what makes sense.
 */
export type Limit = { key: LimitKey; id: string; label: string; unit: string; hint?: string; step: number; min: number; max: number; whole: boolean; places?: number };
export const LIMITS: Limit[] = [
  { key: 'turns', id: 'lim-turns', label: 'Turns', unit: '', step: 10, ...LIMIT_RANGES.turns, whole: true },
  { key: 'costUsd', id: 'lim-cost', label: 'Cost', unit: 'USD', step: 1, min: 0, max: LIMIT_RANGES.costUsd.max, whole: false, places: 2 },
  { key: 'minutes', id: 'lim-time', label: 'Time', unit: 'minutes', step: 5, ...LIMIT_RANGES.minutes, whole: true },
  { key: 'gateRounds', id: 'lim-gates', label: 'Gate rounds', unit: '', hint: 'Fix-and-check rounds per gate', step: 1, ...LIMIT_RANGES.gateRounds, whole: true },
];

const ZERO = 'Enter a number above zero.';
const range = (l: Limit) => `Enter a ${l.whole ? 'whole ' : ''}number ${l.min > 1 ? `from ${l.min} to ${l.max}` : `up to ${l.max}`}.`;

const schemas = new Map(LIMITS.map((l) => {
  let n = z.number({ error: ZERO }).positive(ZERO);
  if (l.whole) n = n.int(range(l));
  if (l.places) n = n.multipleOf(10 ** -l.places, `Enter a number with at most ${l.places === 2 ? 'two' : l.places} decimals.`);
  return [l.key, z.string().transform((s) => (s.trim() === '' ? NaN : Number(s))).pipe(n.min(l.min, range(l)).max(l.max, range(l)))] as const;
}));

/** The one sentence under a field whose text is not a limit, or null. */
export function limitError(l: Limit, text: string): string | null {
  const r = schemas.get(l.key)!.safeParse(text);
  return r.success ? null : r.error.issues[0].message;
}

/** The text is the number the server already has (typed "12.0" for 12 is no change). */
export const sameAs = (text: string, saved: number) => text.trim() !== '' && Number(text) === saved;

/* ---------- what can go wrong ---------- */

export type Why = 'forbidden' | 'offline' | 'unreadable' | 'other';
/** Told by what the failure says: a 403, a payload that did not parse, no answer (`status: 0` from the API seams, a wait that ran out); anything else is just "failed". */
export function whyFailed(e: unknown): Why {
  const { status, name } = (e ?? {}) as { status?: unknown; name?: unknown };
  if (status === 403) return 'forbidden';
  if (e instanceof z.ZodError) return 'unreadable';
  if (status === 0 || name === 'TimeoutError' || name === 'AbortError') return 'offline';
  return 'other';
}

/**
 * One sentence for a change that did not happen. `what`: the thing ("The look check"); `still`: how it stands ("it’s still off");
 * `verb`: what was being done to it.
 */
export function saveFailed(e: unknown, what: string, still: string, verb = 'saved'): string {
  const why = whyFailed(e);
  if (why === 'forbidden') return 'Only admins can do that.';
  return why === 'offline' ? `Studio couldn’t be reached, so ${still}.` : `${what} couldn’t be ${verb}, so ${still}.`;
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
  if (why === 'unreadable') return `${thing} came back in a form Studio can’t read, so what’s shown may be out of date.`;
  return `${thing} couldn’t be refreshed, so what’s shown may be out of date.`;
}

/* ---------- time words ---------- */

/** How long a preview has been up: "42m", "5h 10m", "1d 1h". */
export function uptime(startedAt: string, now = Date.now()): string {
  const t = Date.parse(startedAt);
  if (!Number.isFinite(t)) return '—';
  const m = Math.max(0, Math.round((now - t) / 60_000));
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}

/** "just now", "12m ago", "26h ago", "4d ago"; null when the time is not one. */
export function builtAgo(builtAt: string, now = Date.now()): string | null {
  const t = Date.parse(builtAt);
  if (!Number.isFinite(t)) return null;
  const m = Math.max(0, Math.round((now - t) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 72 * 60) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

/* ---------- unsaved numbers wait here ---------- */

const KEY = 'studio.settings.draft';

/** What was typed into Limits and not saved, kept for this tab so leaving the page loses nothing. */
export function readDraft(): Draft {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '{}');
    const out: Draft = {};
    for (const l of LIMITS) {
      const v = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[l.key] : undefined;
      if (typeof v === 'string') out[l.key] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeDraft(d: Draft) {
  try {
    if (Object.keys(d).length) sessionStorage.setItem(KEY, JSON.stringify(d));
    else sessionStorage.removeItem(KEY);
  } catch { /* storage is off: the numbers stay on the page */ }
}
