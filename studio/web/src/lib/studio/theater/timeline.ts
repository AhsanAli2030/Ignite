/**
 * A run's events on one time line: how many of a job's events had happened by a moment (they arrive in order, stamped
 * by the API), the cost at that moment, and — for a replay — the run with its long idle stretches shortened, so a
 * four-minute build plays in about two without hurrying anything that moves.
 */
import type { StoredJobEvent } from 'studio-shared';
import type { RunEvents } from './types';

export const atOf = (e: { at: string }) => Date.parse(e.at) || 0;

/** How many of the events (in seq order, so `at` never goes back) had happened at `abs` (ms since epoch). */
export function visibleCount(events: StoredJobEvent[], abs: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (atOf(events[mid]) <= abs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The run's cost at `abs`: each job's last running total, summed (usage events carry the job's total so far). */
export function costAt(run: RunEvents, abs: number): number {
  const last = (events: StoredJobEvent[]) => {
    let cost = 0;
    for (const e of events) {
      if (atOf(e) > abs) break;
      if (e.type === 'usage') cost = e.costUsd;
    }
    return cost;
  };
  return last(run.spec.events) + run.builds.reduce((n, b) => n + last(b.events), 0);
}

/** Events that change what the theater shows (cost and the activity line move on their own). */
const QUIET = new Set(['usage', 'activity', 'note', 'file', 'gate']);

/** When the picture changes, in ms since t0, sorted. */
export function pictureTimes(run: RunEvents): number[] {
  const all = [run.spec, ...run.builds, ...(run.look ? [run.look] : [])].flatMap((j) => j.events.filter((e) => !QUIET.has(e.type)).map((e) => atOf(e) - run.t0));
  return all.filter((t) => t >= 0).sort((a, b) => a - b);
}

export type Compressed = {
  /** Real ms since t0 → the replay's ms. */
  toVirtual(real: number): number;
  /** The replay's ms → real ms since t0. */
  toReal(virtual: number): number;
  /** Where the replay ends (ms of replay). */
  end: number;
  /** Where time was shortened: at the replay's ms, how many real seconds were skipped. */
  breaks: { at: number; skipped: number }[];
};

/**
 * The run with each stretch longer than `maxGap` where nothing changes shortened to `shown`; nothing inside a
 * `protect`ed window (a performed scene, the moments the site map and the first page arrive) is touched. Piecewise
 * linear both ways.
 */
export function compressTimeline(times: number[], protect: [number, number][], maxGap = 6000, shown = 2000, tail = 2500): Compressed {
  const guarded = (a: number, b: number) => protect.some(([p0, p1]) => a < p1 && b > p0);
  const anchors = [...new Set([0, ...times.filter((t) => t > 0), ...protect.flat().filter((t) => Number.isFinite(t) && t > 0)])].sort((a, b) => a - b);
  const real: number[] = [0];
  const virt: number[] = [0];
  const breaks: { at: number; skipped: number }[] = [];
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];
    const v = virt[virt.length - 1];
    if (b - a > maxGap && !guarded(a, b)) {
      breaks.push({ at: v, skipped: Math.round((b - a - shown) / 1000) });
      virt.push(v + shown);
    } else {
      virt.push(v + (b - a));
    }
    real.push(b);
  }
  const end = virt[virt.length - 1] + tail;
  const map = (x: number, from: number[], to: number[]) => {
    if (x <= from[0]) return to[0] + (x - from[0]);
    for (let i = 1; i < from.length; i++) {
      if (x <= from[i]) {
        const span = from[i] - from[i - 1] || 1;
        return to[i - 1] + ((x - from[i - 1]) / span) * (to[i] - to[i - 1]);
      }
    }
    return to[to.length - 1] + (x - from[from.length - 1]);
  };
  return { toVirtual: (r) => map(r, real, virt), toReal: (v) => map(v, virt, real), end, breaks };
}

/** The identity mapping (live, or a replay that isn't compressed). */
export const SAME: Compressed = { toVirtual: (r) => r, toReal: (v) => v, end: Number.POSITIVE_INFINITY, breaks: [] };
