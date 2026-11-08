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
