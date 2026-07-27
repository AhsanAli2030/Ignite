/**
 * [owned] Bespoke web-side seam functions for the "uber" module.
 * Scaffolded once by `module:gen` — this file is never regenerated or
 * overwritten, so it's yours to fill in and keep. See ./uber.seams.contract.md
 * for what each function below is expected to do.
 */

type DriverStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
type TripStatus = 'REQUESTED' | 'ACCEPTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

/** Color variant key for a driver's status badge. */
export function statusBadge(driver: { status: DriverStatus }): 'success' | 'secondary' | 'destructive' {
  if (driver.status === 'ACTIVE') return 'success';
  if (driver.status === 'SUSPENDED') return 'destructive';
  return 'secondary';
}

/** Human-readable verification label. */
export function verificationStatus(driver: { isVerified: boolean; backgroundCheckDate?: Date | string | null }): string {
  if (!driver.isVerified) return 'Unverified';
  if (!driver.backgroundCheckDate) return 'Verified';
  const date = new Date(driver.backgroundCheckDate);
  return `Verified ${date.toLocaleDateString()}`;
}

/** Human-readable trip status label. */
export function tripStatus(trip: { status: TripStatus }): string {
  const labels: Record<TripStatus, string> = {
    REQUESTED: 'Requested',
    ACCEPTED: 'Accepted',
    IN_PROGRESS: 'In Progress',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
  };
  return labels[trip.status];
}

/** Formatted trip duration string, or null if the trip has no start/end. */
export function tripDuration(trip: { startedAt?: Date | string | null; completedAt?: Date | string | null }): string | null {
  if (!trip.startedAt || !trip.completedAt) return null;
  const diffMs = new Date(trip.completedAt).getTime() - new Date(trip.startedAt).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const remaining = mins % 60;
  return remaining > 0 ? `${hours}h ${remaining}m` : `${hours}h`;
}
