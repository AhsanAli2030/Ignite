import { PRICES } from './events';

/**
 * What Studio keeps for each build limit (Settings). The API clamps what it is sent to these (`SettingsService.update`), the mock
 * does as the API does, and the Settings screen asks for a number inside them, so the number the screen accepts is the number that is
 * saved. One table, so no side can drift from another. Every limit is above zero (settings.html: "Enter a number above zero."): a build
 * with no turns, no time or no fix round could not make anything. `costUsd` has no least: any amount above zero is kept, up to `max`.
 */
export const LIMIT_RANGES = {
  turns: { min: 10, max: 1000 },
  minutes: { min: 5, max: 600 },
  gateRounds: { min: 1, max: 10 },
  concurrency: { min: 1, max: 4 },
  costUsd: { max: 500 },
} as const;

/** A number inside a range, whole: what a limit is saved as. `undefined` when it is not a number at all (the field is left as it was). */
export const clampLimit = (v: unknown, r: { min: number; max: number }): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, Math.round(v))) : undefined;

/** The efforts a model can be asked to think at, lightest first, and how a person reads each. */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];
export const EFFORT_LABEL: Record<Effort, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

/** The models Studio can price: the only ones Settings offers, so a model that is chosen always has a known cost. */
export const PRICED_MODELS: string[] = Object.keys(PRICES);

/** A model id as people read it: its family and version, capitalised and dotted. An id this cannot read comes back as it is. */
export function modelLabel(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id;
}

/** What a change to the interview's model and effort asks for: a value sets it, `null` goes back to the environment's. */
export type InterviewPatch = { model?: string | null; effort?: string | null };

/**
 * The `interview` of a settings change, checked: the model must be one Studio can price and the effort one of the five levels. A change that is
 * not either comes back as the sentence that says why, so the API and the mock refuse in the same words and nothing is saved.
 */
export function readInterviewPatch(v: unknown): { patch: InterviewPatch; error?: undefined } | { error: string; patch?: undefined } {
  if (v === undefined) return { patch: {} };
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { error: 'Send the interview’s model and effort as text.' };
  const { model, effort } = v as Record<string, unknown>;
  const patch: InterviewPatch = {};
  if (model !== undefined) {
    if (model !== null && (typeof model !== 'string' || !PRICED_MODELS.includes(model))) return { error: 'Studio can’t price that model, so the interview can’t use it. Choose one from the list.' };
    patch.model = model as string | null;
  }
  if (effort !== undefined) {
    if (effort !== null && !EFFORTS.includes(effort as Effort)) {
      const names = EFFORTS.map((e) => EFFORT_LABEL[e]);
      return { error: `The interview’s effort is one of ${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}.` };
    }
    patch.effort = effort as string | null;
  }
  return { patch };
}
