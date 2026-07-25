/**
 * Client-side attendance derivations for the summary widgets.
 * Same rules as the mock store / spec §7: worked = office + home; breaks and leave
 * are tracked but not counted as worked.
 */

import { TYPE_BUCKET } from '@/lib/attendance/schemas';
import type { AttendanceRecordRow } from './attendance.service';

export interface Buckets {
  office: number;
  home: number;
  break: number;
  leave: number;
}

export function bucketTotals(records: AttendanceRecordRow[]): Buckets {
  const b: Buckets = { office: 0, home: 0, break: 0, leave: 0 };
  for (const r of records) b[TYPE_BUCKET[r.type]] += r.workedMinutes;
  return b;
}

export function workedMinutes(records: AttendanceRecordRow[]): number {
  const b = bucketTotals(records);
  return b.office + b.home;
}

/** Worked minutes per calendar date, ascending. */
export function workedByDay(records: AttendanceRecordRow[]): { date: string; minutes: number }[] {
  const map = new Map<string, number>();
  for (const r of records) {
    const bucket = TYPE_BUCKET[r.type];
    if (bucket === 'office' || bucket === 'home') {
      map.set(r.date, (map.get(r.date) ?? 0) + r.workedMinutes);
    }
  }
  return [...map.entries()].map(([date, minutes]) => ({ date, minutes })).sort((a, b) => a.date.localeCompare(b.date));
}

export function distinctDays(records: AttendanceRecordRow[]): number {
  return new Set(records.map((r) => r.date)).size;
}

function isWorked(t: AttendanceRecordRow['type']): boolean {
  const b = TYPE_BUCKET[t];
  return b === 'office' || b === 'home';
}

/** Percent change prev → cur (0 when prev is 0). */
export function pctChange(cur: number, prev: number): number {
  return prev ? ((cur - prev) / prev) * 100 : 0;
}

/** Worked minutes within [from, to] inclusive (YYYY-MM-DD). */
export function workedInRange(records: AttendanceRecordRow[], from: string, to: string): number {
  return records
    .filter((r) => r.date >= from && r.date <= to && isWorked(r.type))
    .reduce((s, r) => s + r.workedMinutes, 0);
}

/** Worked minutes per weekday, Monday-first (index 0 = Mon … 6 = Sun). */
export function workedByWeekday(records: AttendanceRecordRow[]): number[] {
  const out = Array(7).fill(0);
  for (const r of records) {
    if (!isWorked(r.type)) continue;
    const dow = new Date(`${r.date}T00:00:00Z`).getUTCDay();
    out[(dow + 6) % 7] += r.workedMinutes;
  }
  return out;
}

/** Distinct present employee-days (office/home) within an optional range. */
export function presentEmployeeDays(records: AttendanceRecordRow[], from?: string, to?: string): number {
  const set = new Set<string>();
  for (const r of records) {
    if (!isWorked(r.type)) continue;
    if (from && r.date < from) continue;
    if (to && r.date > to) continue;
    set.add(`${r.employeeId}|${r.date}`);
  }
  return set.size;
}

/** On-time rate: share of employee-days whose first office/home block starts ≤ cutoff. */
export function onTimeRate(records: AttendanceRecordRow[], from?: string, to?: string, cutoff = '09:15'): number {
  const firstIn = new Map<string, string>();
  for (const r of records) {
    if (!isWorked(r.type)) continue;
    if (from && r.date < from) continue;
    if (to && r.date > to) continue;
    const key = `${r.employeeId}|${r.date}`;
    const wc = r.checkIn.slice(11, 16);
    const cur = firstIn.get(key);
    if (!cur || wc < cur) firstIn.set(key, wc);
  }
  if (firstIn.size === 0) return 0;
  let onTime = 0;
  for (const wc of firstIn.values()) if (wc <= cutoff) onTime++;
  return onTime / firstIn.size;
}
