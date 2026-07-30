import { attendedMinutes, leaveMinutes, Segment } from './attendance.compute';

/**
 * Pure daily-status computation (spec:
 * docs/superpowers/specs/2026-07-30-attendance-status-engine-design.md §3).
 * No I/O — the status service fetches inputs and calls this per employee-day.
 */

export type DailyStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'ON_LEAVE' | 'HOLIDAY' | 'WEEKLY_OFF';

/** Only the time-of-day portion of `startTime`/`endTime` is meaningful (the
 *  generated Shift stores `@db.Time(0)` values on a dummy 1970-01-01).
 *  Compared directly against `AttendanceRecord.checkIn`'s UTC hour/minute,
 *  matching the frozen contract in records.service.ts: check-in times store
 *  the origin-local wall clock AS the UTC portion, so both sides are "local
 *  wall clock labeled UTC" and no timezone conversion happens here. */
export interface ShiftPolicy {
  startTime: Date;
  endTime: Date;
  graceMinutes: number;
  halfDayThresholdMinutes: number;
  minimumMinutes: number;
}

export interface DailyStatusInput {
  /** The calendar day being evaluated (UTC-midnight Date, matching `CalendarDay.date`). */
  queryDate: Date;
  calendarDay?: { isWorkingDay: boolean; holidayName: string | null };
  shift?: ShiftPolicy;
  /** No-shift fallback (spec D8). */
  committedDailyMinutes: number | null;
  /** That day's AttendanceRecord rows for one employee. */
  records: Segment[];
  /** Covers `queryDate` in the workforce LeaveRequest table (spec D1). */
  onApprovedLeave: boolean;
  /** Wall-clock at query time, for the cutoff check (spec D7). */
  now: Date;
}

export interface DailyStatusResult {
  status: DailyStatus | null; // null only when pending
  pending: boolean;
  workedMinutes: number;
  overtimeMinutes: number;
  dataQuality?: 'no-shift-configured';
}

const DEFAULT_REQUIRED_MINUTES = 480; // matches requiredMinutes()'s fallback in attendance.compute.ts
const MS_PER_MINUTE = 60_000;

function timeOfDayMinutes(t: Date): number {
  return t.getUTCHours() * 60 + t.getUTCMinutes();
}

/** Cutoff instant for `queryDate` (spec D7): shift end + grace, or end-of-day
 *  with no shift. Overnight shifts are treated as same-day here — full
 *  cross-midnight attribution is the PRD's own Phase 2 item (FR-025). */
function cutoffInstant(queryDate: Date, shift?: ShiftPolicy): Date {
  const minutesOfDay = shift ? timeOfDayMinutes(shift.endTime) + shift.graceMinutes : 24 * 60;
  return new Date(queryDate.getTime() + minutesOfDay * MS_PER_MINUTE);
}

function requiredMinutesFor(shift: ShiftPolicy | undefined, committedDailyMinutes: number | null): number {
  return shift ? shift.minimumMinutes : committedDailyMinutes ?? DEFAULT_REQUIRED_MINUTES;
}

function finish(
  status: DailyStatus,
  records: Segment[],
  shift: ShiftPolicy | undefined,
  committedDailyMinutes: number | null,
): DailyStatusResult {
  const worked = attendedMinutes(records);
  const required = requiredMinutesFor(shift, committedDailyMinutes);
  return { status, pending: false, workedMinutes: worked, overtimeMinutes: Math.max(0, worked - required) };
}

export function computeDailyStatus(input: DailyStatusInput): DailyStatusResult {
  const { queryDate, calendarDay, shift, committedDailyMinutes, records, onApprovedLeave, now } = input;

  // 1. Holiday. 2. Weekly-Off. Records that day, if any, still count toward workedMinutes.
  if (calendarDay?.holidayName) return finish('HOLIDAY', records, shift, committedDailyMinutes);
  if (calendarDay && !calendarDay.isWorkingDay) return finish('WEEKLY_OFF', records, shift, committedDailyMinutes);

  if (records.length === 0) {
    // 3. On Leave via the LeaveRequest table, with no records that day.
    if (onApprovedLeave) return finish('ON_LEAVE', records, shift, committedDailyMinutes);
    // 4/5. Cutoff-gated Absent.
    if (now.getTime() < cutoffInstant(queryDate, shift).getTime()) {
      return { status: null, pending: true, workedMinutes: 0, overtimeMinutes: 0 };
    }
    return finish('ABSENT', records, shift, committedDailyMinutes);
  }

  // 6. Has records. D10: a pure leave day recorded via LEAVE_FULL/etc. takes
  // priority — zero attended minutes is never Half-Day just because a
  // leave-typed record exists.
  const worked = attendedMinutes(records);
  const leave = leaveMinutes(records);
  if (worked === 0 && leave > 0) return finish('ON_LEAVE', records, shift, committedDailyMinutes);

  const required = requiredMinutesFor(shift, committedDailyMinutes);
  const overtimeMinutes = Math.max(0, worked - required);

  if (!shift) {
    const status: DailyStatus = worked >= required ? 'PRESENT' : 'HALF_DAY';
    return { status, pending: false, workedMinutes: worked, overtimeMinutes, dataQuality: 'no-shift-configured' };
  }

  const earliestCheckIn = records.reduce(
    (min, r) => (r.checkIn.getTime() < min.getTime() ? r.checkIn : min),
    records[0].checkIn,
  );

  if (timeOfDayMinutes(earliestCheckIn) > timeOfDayMinutes(shift.startTime) + shift.graceMinutes) {
    return { status: 'LATE', pending: false, workedMinutes: worked, overtimeMinutes };
  }
  if (worked < shift.halfDayThresholdMinutes) {
    return { status: 'HALF_DAY', pending: false, workedMinutes: worked, overtimeMinutes };
  }
  return { status: 'PRESENT', pending: false, workedMinutes: worked, overtimeMinutes };
}
