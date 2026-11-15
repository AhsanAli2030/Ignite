/**
 * T1: when a timetable (`every`) is due, in the app's time zone. A timetable is the minutes, hours, days of the month,
 * months and weekdays (1 Monday … 7 Sunday) it runs on — "day at 09:00" is minute 0, hour 9, every day.
 */
export interface Every {
  minute: readonly number[];
  hour: readonly number[];
  dom: readonly number[] | '*';
  month: readonly number[] | '*';
  dow: readonly number[] | '*';
}

/** The wall-clock date and weekday of a moment in `tz`. */
function local(d: Date, tz: string): { y: number; m: number; day: number; wd: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, day: +p.day, wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1 };
}

/** Minutes `tz` is ahead of UTC at a moment. */
function offset(at: Date, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** The moment `tz`'s clock shows y-m-d h:mi (a clock time skipped by a DST change comes out an hour later). */
function at(y: number, m: number, day: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, day, h, mi);
  const first = offset(new Date(guess), tz);
  const t = guess - first * 60_000;
  const second = offset(new Date(t), tz);
  return new Date(second === first ? t : guess - second * 60_000);
}

const fits = (list: readonly number[] | '*', v: number) => list === '*' || list.includes(v);

/** The due times on one local calendar day, in order. */
function onDay(e: Every, y: number, m: number, day: number, tz: string): Date[] {
  const wd = local(new Date(Date.UTC(y, m - 1, day, 12)), 'UTC').wd;
  if (!fits(e.month, m) || !fits(e.dom, day) || !fits(e.dow, wd)) return [];
  const out: Date[] = [];
  for (const h of [...e.hour].sort((a, b) => a - b)) for (const mi of [...e.minute].sort((a, b) => a - b)) out.push(at(y, m, day, h, mi, tz));
  return out;
}

/** The first due time after `after` (within about 13 months), or null. */
export function nextDue(e: Every, after: Date, tz: string): Date | null {
  const start = local(after, tz);
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(start.y, start.m - 1, start.day + i, 12));
    const hit = onDay(e, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), tz).find((t) => t.getTime() > after.getTime());
    if (hit) return hit;
  }
  return null;
}

/** The latest due time at or before `now` (within about 13 months), or null. */
export function lastDue(e: Every, now: Date, tz: string): Date | null {
  const start = local(now, tz);
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(start.y, start.m - 1, start.day - i, 12));
    const hits = onDay(e, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), tz).filter((t) => t.getTime() <= now.getTime());
    if (hits.length) return hits[hits.length - 1];
  }
  return null;
}
