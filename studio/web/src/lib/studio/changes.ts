/**
 * A live app's changes, read off its CHANGE jobs (live.html, VersionsPopover): what each change the person asked for stands
 * at, which one is live now, and the versions to go back to. Undo and Restore are the same API call (an undo job whose `ref`
 * is the change): it puts the app back to before that change, so the change and every change still applied after it are
 * undone. An undo on its way counts already; one that failed or was stopped does not. Pure, for the thread, the top bar and
 * `bun test`.
 */
import { LOOK_REQUEST, type SpecCurrent, type SpecVersion } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';

export type Standing = 'applying' | 'applied' | 'undone' | 'stopped' | 'failed' | 'data' | 'unchanged';

const running = (j: Job) => j.status === 'QUEUED' || j.status === 'RUNNING';
const reached = (j: Job) => j.status === 'PASSED' && !j.needsSpec && !j.unchanged;

export type Changes = {
  /** The changes the person asked for (not the undos), oldest first. */
  asks: Job[];
  standing: (j: Job) => Standing;
  /** The change the app runs with now (it has Undo); null when no change is applied (the build is live). */
  current: Job | null;
  /** An undo on its way (the preview is updating). */
  undoing: Job | null;
};

export function changesOf(jobs: readonly Job[]): Changes {
  const all = jobs.filter((j) => j.kind === 'CHANGE').sort((a, b) => a.number - b.number);
  const applied: Job[] = [], undone = new Set<string>();
  for (const j of all) {
    if (!j.ref) { if (reached(j)) applied.push(j); continue; }
    if (j.status === 'FAILED' || j.status === 'CANCELLED') continue;
    const at = applied.findIndex((x) => x.id === j.ref);
    if (at >= 0) for (const x of applied.splice(at)) undone.add(x.id);
  }
  const standing = (j: Job): Standing =>
    running(j) ? 'applying'
    : j.status === 'CANCELLED' ? 'stopped'
    : j.status === 'FAILED' ? 'failed'
    : j.needsSpec ? 'data'
    : j.unchanged ? 'unchanged'
    : undone.has(j.id) ? 'undone' : 'applied';
  return { asks: all.filter((j) => !j.ref), standing, current: applied.at(-1) ?? null, undoing: all.find((j) => !!j.ref && running(j)) ?? null };
}

export type Version = { job: Job; kind: 'change' | 'build'; title: string; status: 'live' | 'undone' | 'restore' | null };

/** VersionsPopover's rows, newest first: every change that reached the app and every build that passed. */
export function versionsOf(jobs: readonly Job[]): Version[] {
  const { asks, standing, current } = changesOf(jobs);
  const builds = jobs.filter((j) => j.kind === 'BUILD' && j.status === 'PASSED').sort((a, b) => a.number - b.number);
  const rows: Version[] = [
    ...builds.map((j, i): Version => ({ job: j, kind: 'build', title: buildTitle(i === 0), status: !current && i === builds.length - 1 ? 'live' : null })),
    ...asks.filter((j) => standing(j) === 'applied' || standing(j) === 'undone').map((j): Version => ({
      job: j, kind: 'change', title: titleOf(j), status: j === current ? 'live' : standing(j) === 'undone' ? 'undone' : 'restore',
    })),
  ];
  return rows.sort((a, b) => b.job.number - a.job.number);
}

/** A build's name in a list of versions: the first one the app had, then each later one. The Versions popover and the spec's picker word it alike. */
export const buildTitle = (first: boolean) => (first ? 'First full build' : 'Full build');

/** A change's name: Studio's, else the person's words cut at a word (live-app.js). */
export function titleOf(j: Pick<Job, 'title' | 'prompt'>): string {
  if (j.title) return j.title;
  const t = (j.prompt ?? '').trim().replace(/[.\s]+$/, '');
  const cut = t.length > 56 ? `${t.slice(0, 54).replace(/\s+\S*$/, '')}…` : t;
  return cut.charAt(0).toUpperCase() + cut.slice(1);
}

const DAY = 86_400_000;
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const dayName = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

/** When a version was made: "Today, 10:42", "Yesterday, 17:30", "Mon 2 Nov, 10:43". */
export function whenOf(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const d = new Date(iso), days = Math.round((midnight(now) - midnight(d.getTime())) / DAY);
  return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : dayName(d)}, ${hhmm(d)}`;
}

/** How long ago a change landed: "just now", "9m ago", "1h ago", "Yesterday", "Mon 2 Nov". */
export function agoOf(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso), m = Math.floor((now - t) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (midnight(now) === midnight(t)) return `${Math.floor(m / 60)}h ago`;
  return Math.round((midnight(now) - midnight(t)) / DAY) === 1 ? 'Yesterday' : dayName(new Date(t));
}

/** "44s", "1m 05s". */
export function tookOf(from: string | null | undefined, to: string | null | undefined): string {
  if (!from || !to) return '';
  const s = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

/** Money as the screens write it: "$0.27"; a call that cost less than a cent says so. */
export const usd = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);

/**
 * The picker's row for each version of the spec, by version number: a build and a change as the App view's Versions popover words them
 * (`buildTitle`, `titleOf`); a plan as "First plan" (the first plan written from the brief), "A new look", its editor's own name for
 * what it changed, else the person's words cut at a word, else "Plan written again". Never a number or a hash.
 */
export function versionTitles(versions: readonly SpecVersion[]): Map<number, string> {
  const out = new Map<number, string>();
  let plans = 0, builds = 0;
  for (const v of versions) {
    if (v.kind === 'build') out.set(v.version, buildTitle(builds++ === 0));
    else if (v.kind === 'change') out.set(v.version, titleOf(v));
    else out.set(v.version, v.prompt === LOOK_REQUEST ? 'A new look' : plans++ === 0 && !v.prompt ? 'First plan' : v.title || titleOf(v) || 'Plan written again');
  }
  return out;
}

/**
 * The second line of the picker's "Where it stopped" row, after "Not a version · ": the run's own name for what it was doing (a plan
 * edit's title, the person's words cut as a version's are), else the kind's word: "the plan", "the build", "the change".
 */
export function stoppedTitle(c: Pick<SpecCurrent, 'kind' | 'title' | 'prompt'>): string {
  if (c.title) return c.title;
  if (c.kind === 'build') return 'the build';
  if (c.kind === 'plan' && c.prompt === LOOK_REQUEST) return 'a new look';
  return titleOf({ title: null, prompt: c.prompt }) || (c.kind === 'plan' ? 'the plan' : 'the change');
}
