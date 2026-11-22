/**
 * The one owner of "what does this project's status mean for the screen" (spec §11.4, §5.3): which view opens,
 * which views are locked and why, where the live dot sits, what the composer does, what the status is called and
 * where a link to a view goes. Home, the top bar, the thread and the badges ask here; nothing else decides.
 * Pure functions of a Project, so they run in the browser, in routes and under `bun test`.
 */
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';

/** The panel's three views. A website's third is called Site (see `viewLabel`). There is no Plan view: the plan is made in the build. */
export type View = 'brief' | 'build' | 'app';
export const VIEWS: readonly View[] = ['brief', 'build', 'app'];

/** The view a link asks for (`?view=`): a link to the Plan view that was opens Build (`viewLocks` sends it to the Brief while the brief waits). */
export const askedView = (q: string | null): View | null => (q === 'plan' ? 'build' : VIEWS.find((v) => v === q) ?? null);

export const viewLabel = (p: Pick<Project, 'kind'>, v: View) => (v === 'app' && p.kind === 'SITE' ? 'Site' : v[0].toUpperCase() + v.slice(1));

const DEFAULT: Record<Exclude<ProjectStatus, 'ARCHIVED'>, View> = {
  EXPLORING: 'brief', EXPLORE_FAILED: 'brief',   // a website from a URL: the brief is where Studio's reading of the site lands, and where a failed one is mended
  DRAFTING: 'brief', READY: 'build', SPECCING: 'build', SPEC_READY: 'build', SPEC_FAILED: 'build',
  BUILDING: 'build', FAILED: 'build', LIVE: 'app', STOPPED: 'app',
};

/** The view a project opens on. An archived project opens on the furthest view it reached. */
export function defaultView(p: Project): View {
  if (p.status !== 'ARCHIVED') return DEFAULT[p.status] ?? 'brief';   // a status this Studio doesn't know (the API is newer): the brief, where nothing can go wrong
  return p.preview ? 'app' : p.lastBuild || p.briefApproved ? 'build' : 'brief';
}

/**
 * How long a plan that has passed reads as being built (ms after its job ended). A plan with no gate is built by itself, and the API's
 * project is at SPEC_READY for the moment between the plan's end and its build's row: inside it the project is shown as it will be.
 */
export const PLAN_GAP = 5000;

/**
 * The project as the screen shows it at `now`: SPEC_READY is the plan waiting for "Approve the plan and build" (an old project, or a
 * build the API refused to start) only once the newest plan has been over for `PLAN_GAP` with no build after it; before that it is a
 * plan on its way to its build, and reads as SPECCING. `endedAt`: when the newest plan job ended (the project's own, else the jobs').
 * A plan whose end is not known waits.
 */
export function shown(p: Project, now: number, endedAt = p.spec?.endedAt): Project {
  if (p.status !== 'SPEC_READY' || !endedAt) return p;
  return now - Date.parse(endedAt) < PLAN_GAP ? { ...p, status: 'SPECCING' } : p;
}


/** Why a view is closed (its tooltip), by view; a view that is open has no entry. The approved screens' wording. */
export function viewLocks(p: Project): Partial<Record<View, string>> {
  const locks: Partial<Record<View, string>> = {};
  if (!p.briefApproved && !p.specApproved) locks.build = 'Approve the brief first';   // an app that was built stays open while its brief is changed
  if (!p.preview) locks.app = 'Nothing built yet';
  return locks;
}

/** The view that carries the ember dot: where Studio is working right now, if it is. */
export function liveView(p: Project): View | null {
  if (p.status === 'SPECCING' || p.status === 'READY' || p.status === 'BUILDING') return 'build';   // the plan is made in the build
  if (p.status === 'EXPLORING') return 'brief';
  return p.changing ? 'app' : null;
}

export type ComposerMode = 'answer' | 'edit-plan' | 'stop' | 'change' | 'fix' | 'wake' | 'none';

/** What sending does. While Studio works, Send is Stop; a failed stage is mended from the thread. */
export function composerMode(p: Project): ComposerMode {
  if (p.changing) return 'stop';
  switch (p.status) {
    case 'DRAFTING': return 'answer';
    case 'READY': case 'SPECCING': case 'BUILDING': return 'stop';
    case 'SPEC_READY': return 'edit-plan';
    case 'SPEC_FAILED': case 'FAILED': return 'fix';
    case 'LIVE': return 'change';
    case 'STOPPED': return 'wake';
    case 'ARCHIVED': return 'none';
    default: return 'none';   // a status this Studio doesn't know: nothing is sent until it does
  }
}

/** True when the brief can no longer be changed: from the moment a plan is being made, until a stage fails (then it can be mended). */
export const readOnly = (p: Project) => !['DRAFTING', 'READY', 'SPEC_FAILED', 'FAILED'].includes(p.status);

export type Tone = 'heat' | 'ok' | 'danger' | 'muted';
export type StatusWords = { label: string; icon: string; tone: Tone };

/** Kiln StatusBadge: a word, a glyph (`ring` and `live` are drawn, not Phosphor) and a tone per API status. */
const WORDS: Record<ProjectStatus, StatusWords> = {
  EXPLORING: { label: 'Reading the site', icon: 'ring', tone: 'heat' },
  EXPLORE_FAILED: { label: 'Couldn’t read the site', icon: 'warning', tone: 'danger' },
  DRAFTING: { label: 'Drafting', icon: 'note-pencil', tone: 'muted' },
  // the brief approved and the plan being made are the build's first moments; a plan that waits for its approval is an old project's
  READY: { label: 'Building', icon: 'live', tone: 'heat' },
  SPECCING: { label: 'Building', icon: 'live', tone: 'heat' },
  SPEC_READY: { label: 'Ready to build', icon: 'list-checks', tone: 'muted' },
  SPEC_FAILED: { label: 'Needs a fix', icon: 'warning', tone: 'danger' },
  BUILDING: { label: 'Building', icon: 'live', tone: 'heat' },
  LIVE: { label: 'Live', icon: 'check-circle', tone: 'ok' },
  STOPPED: { label: 'Live', icon: 'check-circle', tone: 'ok' },
  FAILED: { label: 'Needs a fix', icon: 'warning-octagon', tone: 'danger' },
  ARCHIVED: { label: 'Archived', icon: 'archive', tone: 'muted' },
};

/** The same, for a status that is only a string (a badge); undefined for anything that is not a project status (a job's). */
export function statusWordsOf(status: string, detail: 'simple' | 'technical' = 'simple'): StatusWords | undefined {
  const w = WORDS[status as ProjectStatus];
  // Technical tells a sleeping app from a running one; Simple calls both Live
  return w && status === 'STOPPED' && detail === 'technical' ? { label: 'Stopped', icon: w.icon, tone: 'muted' } : w;
}

/** Websites and apps share the words: their plan is the same stage. */
export const statusWords = (p: Project, detail: 'simple' | 'technical'): StatusWords => statusWordsOf(p.status, detail) ?? UNKNOWN;

/** A status this Studio doesn't know (the API is newer): said plainly, never a crash. */
const UNKNOWN: StatusWords = { label: 'Status unknown', icon: 'question', tone: 'muted' };

/** A link to a view of a project: `job` opens Build on that job, `ask` puts the sentence in the composer. */
export function viewHref(slug: string, v: View, extra: { job?: string; ask?: string } = {}): string {
  const q = [`view=${v}`, extra.job && `job=${encodeURIComponent(extra.job)}`, extra.ask && `ask=${encodeURIComponent(extra.ask)}`].filter(Boolean);
  return `/p/${slug}?${q.join('&')}`;
}

/** Where a project's row on Home goes. */
export const homeHref = (p: Project) => viewHref(p.slug, defaultView(p));
