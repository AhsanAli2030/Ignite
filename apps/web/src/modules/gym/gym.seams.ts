/**
 * [owned] Bespoke web-side seam functions for the "gym" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./gym.seams.contract.md
 * for what each function below is expected to do.
 */

/** Free spots left in a class. No generated call site yet — wire it into a
 *  GymClass column once bookings are counted server-side. */
export function spotsRemaining(capacity: number, booked: number): number {
  return Math.max(0, capacity - booked);
}
