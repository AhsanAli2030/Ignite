/**
 * The functions compiled expressions call (`rt.fx.*`): text (L5), numbers (L6), dates in the app's time zone (L7),
 * calendar durations (T6), template formats (L13), and the moment tokens a fixed condition may hold (L12:
 * `$now`, `$today`, `$now-P7D`, `$settings.x`, `$actor.id`). A missing value stays missing (null in, null out).
 */
import { randomInt, randomUUID } from 'node:crypto';
import { parseIsoParts, slugify } from './value-utils';

/** An Fx over an app's registry and clock (the services that read fixed conditions build their own). */
export function fxOf(registry: { timezone: string; locale: string; settings: Record<string, unknown> }, clock: { now(): Date }): Fx {
  return new Fx(
    () => registry.timezone,
    () => registry.locale,
    () => clock.now(),
    () => registry.settings,
  );
}

type Unit = 'day' | 'week' | 'month' | 'quarter' | 'year';
type Part = 'year' | 'month' | 'day' | 'weekday' | 'hour' | 'minute';
type DiffUnit = 'minutes' | 'hours' | 'days' | 'weeks' | 'months' | 'years';

const isNil = (v: unknown): v is null | undefined => v === null || v === undefined;
const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class Fx {
  constructor(
    private tz: () => string,
    private locale: () => string,
    private now: () => Date,
    private settings: () => Record<string, unknown>,
  ) {}

  // ── text ──────────────────────────────────────────────────────────────────
  upper(v: unknown): string | null {
    return isNil(v) ? null : String(v).toLocaleUpperCase(this.locale());
  }
  lower(v: unknown): string | null {
    return isNil(v) ? null : String(v).toLocaleLowerCase(this.locale());
  }
  trim(v: unknown): string | null {
    return isNil(v) ? null : String(v).trim();
  }
  len(v: unknown): number {
    return isNil(v) ? 0 : Array.isArray(v) ? v.length : [...String(v)].length;
  }
  slugify(v: unknown): string | null {
    return isNil(v) ? null : slugify(v);
  }
  concat(...xs: unknown[]): string {
    return xs.map((x) => (isNil(x) ? '' : String(x))).join('');
  }
  slice(v: unknown, start: unknown, end?: unknown): string | null {
    if (isNil(v)) return null;
    const chars = [...String(v)];
    return chars.slice(Number(start ?? 0), end === undefined || end === null ? undefined : Number(end)).join('');
  }
  replace(v: unknown, find: unknown, by: unknown): string | null {
    return isNil(v) ? null : String(v).split(String(find ?? '')).join(String(by ?? ''));
  }
  /** Left-pad to a length ("7" → "007"); a number pads with 0, text with spaces, unless `ch` says. */
  pad(v: unknown, length: unknown, ch?: unknown): string | null {
    if (isNil(v)) return null;
    const fill = isNil(ch) ? (typeof v === 'number' ? '0' : ' ') : String(ch);
    return String(v).padStart(Number(length ?? 0), fill || ' ');
  }

  // ── numbers ───────────────────────────────────────────────────────────────
  div(a: unknown, b: unknown): number | null {
    if (isNil(a) || isNil(b) || Number(b) === 0) return null;
    return Number(a) / Number(b);
  }
  mod(a: unknown, b: unknown): number | null {
    if (isNil(a) || isNil(b) || Number(b) === 0) return null;
    const m = Number(a) % Number(b);
    return m < 0 ? m + Math.abs(Number(b)) : m;
  }
  abs(v: unknown): number | null {
    return isNil(v) ? null : Math.abs(Number(v));
  }
  /** Half away from zero, to `places` after the point (0: a whole number). */
  round(v: unknown, places: unknown = 0): number | null {
    if (isNil(v)) return null;
    const k = 10 ** Number(places ?? 0);
    const n = Number(v) * k;
    return (Math.sign(n) * Math.round(Math.abs(n) + Number.EPSILON)) / k;
  }
  floor(v: unknown): number | null {
    return isNil(v) ? null : Math.floor(Number(v));
  }
  ceil(v: unknown): number | null {
    return isNil(v) ? null : Math.ceil(Number(v));
  }
  random(min: unknown, max: unknown): number {
    const lo = Math.ceil(Number(min ?? 0));
    const hi = Math.floor(Number(max ?? 0));
    return hi <= lo ? lo : randomInt(lo, hi + 1);
  }
  uuid(): string {
    return randomUUID();
  }
  /** A code of `n` letters and digits, never 0/O or 1/I. */
  code(n: unknown): string {
    const len = Math.min(Math.max(Number(n ?? 8), 4), 32);
    let out = '';
    for (let i = 0; i < len; i++) out += CODE[randomInt(CODE.length)];
    return out;
  }

  // ── dates (the app's time zone) ───────────────────────────────────────────
  /** The wall-clock parts of a moment in the app's zone. */
  private parts(d: Date): { y: number; m: number; day: number; h: number; mi: number; wd: number } {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: this.tz(), hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' })
        .formatToParts(d)
        .map((x) => [x.type, x.value]),
    );
    return { y: +p.year, m: +p.month, day: +p.day, h: +p.hour, mi: +p.minute, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
  }
  /** Minutes the app's zone is ahead of UTC at a moment. */
  private offset(at: Date): number {
    const p = this.parts(at);
    return Math.round((Date.UTC(p.y, p.m - 1, p.day, p.h, p.mi) - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
  }
  /** The moment the app's clock shows y-m-d hh:mm (Date.UTC rolls a day 0 or a 13th month over). */
  private at(y: number, m: number, day: number, h = 0, mi = 0): Date {
    const guess = Date.UTC(y, m - 1, day, h, mi);
    const first = this.offset(new Date(guess));
    const t = guess - first * 60_000;
    const second = this.offset(new Date(t));
    return new Date(second === first ? t : guess - second * 60_000);
  }
  private date(v: unknown): Date | null {
    if (isNil(v)) return null;
    const d = v instanceof Date ? v : new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  /**
   * T3: the first occurrence of a repeat rule strictly after `after` (at the same time of day), or null when the rule
   * has ended (`until`, or `count` occurrences from `start`). Days in `except` are skipped, the calendar of the app's
   * time zone is the one that counts (a weekly event stays on Monday across a clock change).
   */
  /**
   * A quiz's points: each question of a built form (`{ questions: [{ id, kind, answer, points }] }`) whose answer
   * matches the one given (`{ [id]: value }`) adds its points (1 when it names none). Choices match as sets, text
   * without case or surrounding space, numbers by value. A question with no right answer counts for nothing.
   */
  score(form: unknown, answers: unknown): number {
    const qs = (form as { questions?: { id?: string; answer?: unknown; points?: number }[] } | null)?.questions;
    const given = (answers && typeof answers === 'object' ? answers : {}) as Record<string, unknown>;
    if (!Array.isArray(qs)) return 0;
    const norm = (v: unknown): string => (Array.isArray(v) ? v.map(norm).sort().join('\u0001') : typeof v === 'string' ? v.trim().toLowerCase() : v === null || v === undefined ? '' : String(v));
    let total = 0;
    for (const q of qs) {
      if (!q?.id || q.answer === undefined || q.answer === null || q.answer === '') continue;
      if (norm(given[q.id]) === norm(q.answer)) total += Number.isFinite(Number(q.points)) && q.points !== undefined ? Number(q.points) : 1;
    }
    return total;
  }

  /** Totals over values already read (a many-to-many list's rows): empty is 0 for a sum, null otherwise. */
  sumOf(xs: number[]): number {
    return xs.reduce((a, b) => a + b, 0);
  }
  avgOf(xs: number[]): number | null {
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  }
  minOf<T extends number | Date>(xs: T[]): T | null {
    return xs.length ? xs.reduce((a, b) => (a < b ? a : b)) : null;
  }
  maxOf<T extends number | Date>(xs: T[]): T | null {
    return xs.length ? xs.reduce((a, b) => (a > b ? a : b)) : null;
  }

  next(rule: unknown, after: unknown): Date | null {
    const r = rule as { freq?: string; interval?: number; byDay?: string[]; start?: string; until?: string; count?: number; except?: string[] } | null;
    const a = this.date(after);
    if (!r?.freq || !a) return null;
    const p = this.parts(a);
    const every = Math.max(1, Number(r.interval) || 1);
    const skip = new Set(r.except ?? []);
    const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const byDay = (r.byDay ?? []).map((x) => days.indexOf(x)).filter((x) => x >= 0);
    const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
    const dayMs = 86_400_000;
    const anchor = Date.UTC(p.y, p.m - 1, p.day);
    const weekOf = (t: number) => Math.floor((t - ((new Date(t).getUTCDay() + 6) % 7) * dayMs) / (7 * dayMs));
    /** the occurrences after `from`, in order (calendar days, as UTC midnights) */
    const after1 = (from: number): number | null => {
      for (let i = 1; i <= 3700; i++) {
        let t: number;
        if (r.freq === 'DAILY') t = from + i * every * dayMs;
        else if (r.freq === 'WEEKLY') {
          t = from + i * dayMs;
          const wd = new Date(t).getUTCDay();
          if ((weekOf(t) - weekOf(anchor)) % every !== 0) continue;
          if (byDay.length ? !byDay.includes(wd) : wd !== new Date(anchor).getUTCDay()) continue;
        } else {
          const d0 = new Date(from);
          const months = r.freq === 'MONTHLY' ? i * every : i * every * 12;
          const y = d0.getUTCFullYear();
          const m = d0.getUTCMonth() + months;
          const want = new Date(anchor).getUTCDate();
          const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
          t = Date.UTC(y, m, Math.min(want, last));
        }
        return t;
      }
      return null;
    };
    const until = r.until ? Date.parse(`${r.until}T00:00:00Z`) : null;
    // with a count, the series is numbered from its start: an occurrence past the count is past the end
    const counted = (t: number): boolean => {
      if (!r.count || !r.start) return true;
      let n = 0;
      let c: number | null = Date.parse(`${r.start}T00:00:00Z`);
      if (!skip.has(ymd(c))) n++;
      for (let guard = 0; c !== null && c < t && guard < 5000; guard++) {
        c = after1(c);
        if (c !== null && c <= t && !skip.has(ymd(c))) n++;
      }
      return n <= r.count;
    };
    let t: number | null = anchor;
    for (let guard = 0; guard < 2000; guard++) {
      t = t === null ? null : after1(t);
      if (t === null) return null;
      if (until !== null && t > until) return null;
      if (skip.has(ymd(t))) continue;
      if (!counted(t)) return null;
      const d = new Date(t);
      return this.at(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), p.h, p.mi);
    }
    return null;
  }

  startOf(v: unknown, unit: Unit): Date | null {
    const d = this.date(v);
    if (!d) return null;
    const p = this.parts(d);
    if (unit === 'day') return this.at(p.y, p.m, p.day);
    if (unit === 'week') return this.at(p.y, p.m, p.day - ((p.wd + 6) % 7));
    if (unit === 'month') return this.at(p.y, p.m, 1);
    if (unit === 'quarter') return this.at(p.y, Math.floor((p.m - 1) / 3) * 3 + 1, 1);
    return this.at(p.y, 1, 1);
  }
  /** The last millisecond of the day, week, month, quarter or year. */
  endOf(v: unknown, unit: Unit): Date | null {
    const start = this.startOf(v, unit);
    if (!start) return null;
    const p = this.parts(start);
    const next =
      unit === 'day' ? this.at(p.y, p.m, p.day + 1) : unit === 'week' ? this.at(p.y, p.m, p.day + 7) : unit === 'month' ? this.at(p.y, p.m + 1, 1) : unit === 'quarter' ? this.at(p.y, p.m + 3, 1) : this.at(p.y + 1, 1, 1);
    return new Date(next.getTime() - 1);
  }
  /** One part of a moment, in the app's zone (weekday: Monday 1 … Sunday 7). */
  part(v: unknown, part: Part): number | null {
    const d = this.date(v);
    if (!d) return null;
    const p = this.parts(d);
    return part === 'year' ? p.y : part === 'month' ? p.m : part === 'day' ? p.day : part === 'hour' ? p.h : part === 'minute' ? p.mi : ((p.wd + 6) % 7) + 1;
  }
  /** Whole units from `a` to `b` (negative when b is earlier); months and years by the calendar. */
  diff(a: unknown, b: unknown, unit: DiffUnit): number | null {
    const x = this.date(a);
    const y = this.date(b);
    if (!x || !y) return null;
    const ms = y.getTime() - x.getTime();
    const whole = (n: number) => (n < 0 ? -Math.floor(-n) : Math.floor(n));
    if (unit === 'minutes') return whole(ms / 60_000);
    if (unit === 'hours') return whole(ms / 3_600_000);
    if (unit === 'days') return whole(ms / 86_400_000);
    if (unit === 'weeks') return whole(ms / (7 * 86_400_000));
    const px = this.parts(x);
    const py = this.parts(y);
    let months = (py.y - px.y) * 12 + (py.m - px.m);
    // not a whole month yet when the day (and time) hasn't come round
    const later = py.day * 1440 + py.h * 60 + py.mi < px.day * 1440 + px.h * 60 + px.mi;
    if (months > 0 && later) months--;
    if (months < 0 && !later && (py.day !== px.day || py.h !== px.h || py.mi !== px.mi)) months++;
    return unit === 'months' ? months : whole(months / 12);
  }
  /** A moment shifted by an ISO duration, months and years by the calendar (the 31st plus a month is the 30th). */
  shiftIso(v: unknown, iso: string): Date | null {
    const d = this.date(v);
    if (!d) return null;
    const { ms, months } = parseIsoParts(iso);
    let out = d;
    if (months) {
      const p = this.parts(d);
      const target = p.m - 1 + months;
      const y = p.y + Math.floor(target / 12);
      const m = (((target % 12) + 12) % 12) + 1;
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      out = this.at(y, m, Math.min(p.day, last), p.h, p.mi);
      out = new Date(out.getTime() + (d.getTime() % 60_000));
    }
    return new Date(out.getTime() + ms);
  }

  // ── template formats (L13) ────────────────────────────────────────────────
  number(v: unknown): string {
    return isNil(v) || v === '' ? '' : Number(v).toLocaleString(this.locale());
  }
  decimal(v: unknown): string {
    return isNil(v) || v === '' ? '' : Number(v).toLocaleString(this.locale(), { maximumFractionDigits: 4 });
  }
  percent(v: unknown): string {
    return isNil(v) || v === '' ? '' : new Intl.NumberFormat(this.locale(), { style: 'percent', maximumFractionDigits: 2 }).format(Number(v) / 100);
  }
  /** Seconds as "1 h 30 min". */
  duration(v: unknown): string {
    if (isNil(v) || v === '') return '';
    const s = Math.max(0, Math.round(Number(v)));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const parts: string[] = [];
    if (h) parts.push(`${h} h`);
    if (m || !h) parts.push(`${m} min`);
    return parts.join(' ');
  }
  /** A time of day ("14:30", or a moment's time in the app's zone) in the locale's clock. */
  clock(v: unknown): string {
    if (isNil(v) || v === '') return '';
    const hm = /^(\d{2}):(\d{2})$/.exec(String(v));
    const d = hm ? new Date(Date.UTC(2000, 0, 1, +hm[1], +hm[2])) : this.date(v);
    if (!d) return String(v);
    return d.toLocaleTimeString(this.locale(), { hour: 'numeric', minute: '2-digit', timeZone: hm ? 'UTC' : this.tz() });
  }
  /** "in 3 days", "2 hours ago". */
  relative(v: unknown): string {
    const d = this.date(v);
    if (!d) return '';
    const s = Math.round((d.getTime() - this.now().getTime()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(this.locale(), { numeric: 'auto' });
    const a = Math.abs(s);
    if (a < 60) return rtf.format(s, 'second');
    if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (a < 86_400) return rtf.format(Math.round(s / 3600), 'hour');
    if (a < 30 * 86_400) return rtf.format(Math.round(s / 86_400), 'day');
    if (a < 365 * 86_400) return rtf.format(Math.round(s / (30 * 86_400)), 'month');
    return rtf.format(Math.round(s / (365 * 86_400)), 'year');
  }

  // ── moment tokens in fixed conditions (L12) ───────────────────────────────
  /**
   * A fixed condition (public rows, a role's rows, a timer's, a report's) with its moment tokens filled in:
   * `$now` and `$today` (± an ISO duration: `$now-P7D`), `$settings.<key>`, `$actor.id` (null for a visitor).
   */
  resolve<T>(w: T, actorId?: string | null): T {
    const walk = (x: unknown): unknown => {
      if (typeof x === 'string' && x.startsWith('$')) return this.token(x, actorId);
      if (Array.isArray(x)) return x.map(walk);
      if (x && typeof x === 'object' && !(x instanceof Date)) return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
      return x;
    };
    return walk(w) as T;
  }

  private token(raw: string, actorId?: string | null): unknown {
    const m = /^\$(now|today)(?:([+-])(P.+))?$/.exec(raw);
    if (m) {
      let base: Date = this.now();
      if (m[1] === 'today') {
        const p = this.parts(base);
        base = new Date(Date.UTC(p.y, p.m - 1, p.day));
      }
      return m[3] ? this.shiftIso(base, `${m[2] === '-' ? '-' : ''}${m[3]}`) : base;
    }
    if (raw.startsWith('$settings.')) return this.settings()[raw.slice(10)];
    if (raw === '$actor.id') return actorId ?? null;
    return raw;
  }
}
