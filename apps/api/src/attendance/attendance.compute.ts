import { AttendanceType } from '@prisma/client';

export function workedMinutes(checkIn: Date, checkOut: Date): number {
  return Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60000));
}

const BUCKET: Record<AttendanceType, 'office' | 'home' | 'break' | 'leave'> = {
  OFFICE: 'office', HOME: 'home', BREAK: 'break', HOLIDAY: 'break',
  LEAVE_FULL: 'leave', LEAVE_HALF: 'leave', LEAVE_SHORT: 'leave',
  PROBATION_LEAVE_FULL: 'leave', PROBATION_LEAVE_HALF: 'leave', PROBATION_LEAVE_SHORT: 'leave',
};
export function bucketOf(type: AttendanceType) { return BUCKET[type]; }

export function invalidReason(rec: { type: AttendanceType; checkIn: Date; checkOut: Date }): string | null {
  if (rec.checkOut.getTime() <= rec.checkIn.getTime()) return 'Check-out is at or before check-in';
  if (workedMinutes(rec.checkIn, rec.checkOut) > 12 * 60) return `Single ${bucketOf(rec.type)} block exceeds 12 hours`;
  return null;
}

/** Calendar day (UTC-midnight Date for @db.Date) of a UTC instant in the given IANA tz. */
export function materializeDate(instantUtc: Date, originTz: string): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: originTz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instantUtc);
  return new Date(`${ymd}T00:00:00.000Z`);
}

export function requiredMinutes(
  days: { isWorkingDay: boolean; expectedMinutes: number | null }[],
  committedDailyMinutes: number | null,
): number {
  const fallback = committedDailyMinutes ?? 480;
  return days.filter((d) => d.isWorkingDay).reduce((s, d) => s + (d.expectedMinutes ?? fallback), 0);
}

/**
 * Segment helpers, folded in from the former `time-log` module (dropped per D1). They are pure
 * and depend only on `bucketOf`/`workedMinutes` above, so they live here now that time-log is gone.
 */
export interface Segment {
  checkIn: Date;
  checkOut: Date;
  type: AttendanceType;
}

/** Attended = office + home only; breaks/leaves never count. */
export function attendedMinutes(records: Segment[]): number {
  return records
    .filter((r) => bucketOf(r.type) === 'office' || bucketOf(r.type) === 'home')
    .reduce((s, r) => s + workedMinutes(r.checkIn, r.checkOut), 0);
}

/** Leave = LEAVE_FULL/HALF/SHORT + PROBATION_LEAVE_* buckets only (status
 *  spec D10) — the complement of attendedMinutes' office+home filter. */
export function leaveMinutes(records: Segment[]): number {
  return records
    .filter((r) => bucketOf(r.type) === 'leave')
    .reduce((s, r) => s + workedMinutes(r.checkIn, r.checkOut), 0);
}

/** First positive-duration intersection, all types; touching boundaries allowed. */
export function findOverlap(others: Segment[], checkIn: Date, checkOut: Date): Segment | null {
  for (const o of others) {
    if (checkIn.getTime() < o.checkOut.getTime() && o.checkIn.getTime() < checkOut.getTime()) return o;
  }
  return null;
}
