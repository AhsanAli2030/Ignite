/**
 * In-memory state behind the mock routes (one copy per dev server, kept on globalThis so hot reload
 * doesn't reset it). Job progress is derived from the wall clock against a recorded script.
 */
import { ASSET_PENDING, PRICED_MODELS, applyPatch, briefSchema, coverage, demoKey, emptyBrief, lookKey, LOOK_REQUEST, pickVersion, rankVersions, stoppedAfter, tileNeed, tilePicture, type AnswerEffects, type Brief, type BriefPatch, type DesignTokens, type JobEvent, type LiveEvent, type Note, type SpecCurrent, type SpecVersion, type StoredJobEvent, type Target, type VersionJob, type VersionRefusal } from 'studio-shared';
import { answersText, briefReady, formOf, interviewStateOf, type AnswersBody, type BatchAnswer, type BatchQuestion, type InterviewState, type MessageForm } from 'studio-shared';
import { ACCENTS, BRIEFS, HARBOUR_DESCRIPTION, TRANSCRIPTS } from './fixtures';
import { HARBOUR_DECIDED, HARBOUR_RECAP, HARBOUR_SUMMARY, beforeRound, harbourRound, withPicks } from './interview-script';
import { filmChunks, understandingOf } from './interviewer';
import { live, reading } from './runs';
import { messagesOf, seededAs, startedAs } from './previews';
import { DOCS, buildRun, changeRun, failingRun, harbourChanges, isLive, passingRun, screensAt, scriptLength, specRun, type Scripted } from './job-scripts';
import { planOf, type Plan } from './spec-model';
import { specFolder } from './spec';
import { forgetSite, previewOrigin, siteContainers } from './site/store';
import { forJob, type Bag } from './assets';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { shotsOf, stopOf } from './home-tiles';
import type { BriefVersion, Container, Job, Message, Project, ProjectStatus, Settings } from './schemas';

type ProjectRow = {
  id: string; slug: string; name: string; oneLiner: string | null; archived: boolean; createdAt: string; updatedAt: string; previewAwake: boolean;
  /** Its preview is up but nobody has opened it lately (Settings says Idle). The real API says so after 5 minutes unseen; here it is a flag, so a test can rely on it. */
  idle?: boolean;
  /** How long its preview had been up when the mock was seeded, where the seed says (Settings counts that back from now: its uptime does not grow with the mock server's age); else it counts from when its build ended. */
  upFor?: number;
  /** For tests (`_scenario` with `look: 'fails'`): the next look asked for before Approve comes to nothing. */
  lookFails?: boolean;
};
type JobRow = {
  id: string; number: number; slug: string; kind: 'SPEC' | 'BUILD' | 'CHANGE' | 'LOOK'; briefVersion: number; script: Scripted[]; startedAt: number; cancelledAt?: number; port: number;
  prompt?: string | null; approvedAt?: string | null; ref?: string | null; pagePath?: string | null;
  /** What the person pointed at (a plan edit or a change). */
  target?: Target;
  /** What they wrote at parts of the app (a change). */
  notes?: Note[];
  /** A CHANGE: the keys of the project's images attached to the request. */
  assets?: string[];
  /** Scripted offset (s) after which nothing more happens: the job stays RUNNING (a held scenario, until it is stopped). */
  hold?: number;
  /** What the spec was made from when this job ran (the Brief and the plan), so its version keeps the files it left; absent: as they are now. */
  spec?: { brief: Brief; plan: Plan };
  /** A job from before versions were kept: nothing was saved with it (the API's projects that predate its snapshots). */
  legacy?: true;
};
type State = Bag & {
  projects: ProjectRow[];
  messages: Record<string, Message[]>;
  briefs: Record<string, BriefVersion[]>;
  /** What the Plan stage wrote for each app (made when the brief is approved, changed by plan edits). */
  plans: Record<string, Plan>;
  jobs: JobRow[];
  /** The spec folder each job left (made the first time a version is read, from `JobRow.spec`): the real API copies it when the job passes. */
  specSnapshots: Record<string, Record<string, ReturnType<typeof specFolder>>>;
  settings: Settings;
  /** When the mock was seeded: the seed's "ago" are counted from it. */
  seededAt: number;
  seq: number;
};

/** What the server's own settings say the interview uses (STUDIO_MODEL_INTERVIEW, STUDIO_EFFORT_INTERVIEW in .env.example): what a cleared choice goes back to. */
const SERVER_INTERVIEW = { model: 'claude-sonnet-5-5', effort: 'medium' };

const H = 3600_000;
const iso = (t: number) => new Date(t).toISOString();

function seed(): State {
  const now = Date.now();
  const s: State = { projects: [], messages: {}, briefs: {}, plans: {}, jobs: [], specSnapshots: {}, assets: {}, uploads: {}, assetSeq: {}, seq: 1, seededAt: now, settings: {
    apiKeyPresent: true,
    auth: 'subscription',
    limits: { turns: 120, costUsd: 12, minutes: 45, gateRounds: 3 },
    concurrency: 2,
    review: false,
    savedLooksOnly: false,
    interview: { ...SERVER_INTERVIEW, env: { ...SERVER_INTERVIEW }, models: PRICED_MODELS, set: { model: false, effort: false } },
    image: { tag: 'codecraft-builder:7f3c2e1', builtAt: iso(now - 26 * H) },
  } };
  const add = (slug: string, name: string, ageH: number, opts: { archived?: boolean; upFor?: number; changedAgoH?: number } = {}) => {
    const brief = BRIEFS[slug];
    s.projects.push({ id: `prj_${slug}`, slug, name, oneLiner: brief.app.oneLiner || null, archived: !!opts.archived, createdAt: iso(now - ageH * H), updatedAt: iso(now - (opts.changedAgoH ?? Math.min(ageH, 3) / 3) * H), previewAwake: true, upFor: opts.upFor });
    s.messages[slug] = messagesOf(slug, TRANSCRIPTS[slug] ?? [], (i, all) => now - ageH * H + (i - all.length) * 90_000 + ageH * H * 0.5);
  };
  add('harbour', 'Harbour Clinics', 30);
  s.messages.harbour = harbourTalk('done', (i) => now - 15 * H + i * 90_000);   // interviewed in plan mode (the others as they were: one question a turn)
  add('fieldnote', 'Fieldnote', 2);
  add('tidemark', 'Tidemark', 72, { upFor: 25 * H, changedAgoH: 72 });   // settings.html: Running · 1d 1h; home.html: 3d ago
  add('copperleaf-lettings', 'Copperleaf Lettings', 20);
  add('northwind-kitchen', 'Northwind Kitchen', 50);
  add('brightside-tutors', 'Brightside Tutors', 466, { archived: true, changedAgoH: 466 });   // home.html: 19 Oct

  const version = (slug: string, v: number, approvedAgoH: number | null, data = BRIEFS[slug]): BriefVersion => ({
    version: v, data, coverage: coverage(data).total, approvedAt: approvedAgoH === null ? null : iso(now - approvedAgoH * H), createdAt: iso(now - (approvedAgoH ?? 1) * H - H),
  });
  s.briefs.tidemark = [version('tidemark', 1, 70, { ...BRIEFS.tidemark, design: { ...BRIEFS.tidemark.design, density: 'comfortable' } }), version('tidemark', 2, 26)];
  s.briefs.harbour = [version('harbour', 1, 0.5)];
  s.briefs['copperleaf-lettings'] = [version('copperleaf-lettings', 1, 1)];
  s.briefs['northwind-kitchen'] = [version('northwind-kitchen', 1, 22)];
  s.briefs.fieldnote = [version('fieldnote', 1, null)];
  s.briefs['brightside-tutors'] = [version('brightside-tutors', 1, null)];

  const job = (slug: string, number: number, briefVersion: number, script: Scripted[], startedAgoS: number, port: number, extra: Partial<JobRow> = {}) =>
    s.jobs.push({ id: `job_${slug}_${number}`, number, slug, kind: 'BUILD', briefVersion, script, startedAt: now - startedAgoS * 1000, port, ...extra });
  // Tidemark and Northwind were built before versions were kept: their versions are listed, but nothing was saved with them
  job('tidemark', 1, 1, passingRun('tidemark', DOCS, 4700, BRIEFS.tidemark, true), 69 * 3600, 4700, { legacy: true });
  job('tidemark', 2, 2, passingRun('tidemark', DOCS, 4700, BRIEFS.tidemark, true), 25 * 3600, 4700, { legacy: true });
  // Northwind: its plan passed and was approved, and the build after it failed (home.html: build 6, the app's sixth job)
  s.plans['northwind-kitchen'] = planOf('northwind-kitchen', BRIEFS['northwind-kitchen']);
  job('northwind-kitchen', 5, 1, specRun(s.plans['northwind-kitchen']), 22 * 3600, 5012, { kind: 'SPEC', approvedAt: iso(now - 21.5 * H), legacy: true });
  job('northwind-kitchen', 6, 1, failingRun('northwind-kitchen'), 21 * 3600, 5012, { legacy: true });
  // Harbour: its plan passed and was approved half an hour ago; its build started a moment before the prototype opened
  s.plans.harbour = planOf('harbour', BRIEFS.harbour);
  const made = { brief: BRIEFS.harbour, plan: s.plans.harbour };   // what its jobs ran with: their versions keep the plan of their time
  job('harbour', 1, 1, specRun(s.plans.harbour), 30 * 60, 4120, { kind: 'SPEC', approvedAt: iso(now - 25 * 60_000), spec: made });
  job('harbour', 2, 1, buildRun(s.plans.harbour, BRIEFS.harbour, 4120), 12, 4120, { spec: made });
  return s;
}

const g = globalThis as unknown as { __studioMock?: State & { rev?: number } };
const REV = 12;

/** Runs recorded before builds were marked simulated: only Tidemark (and Harbour, whose preview is a page) has an app behind it. */
function relabel(s: State) {
  for (const j of s.jobs) {
    if (j.slug === 'tidemark' || j.slug === 'harbour') continue;
    j.script = j.script.map(([o, e]): Scripted => {
      if (e.type === 'done' && e.ok && e.webPort) {
        return [o, { type: 'done', ok: true, simulated: true, summary: `Simulated build. ${e.summary.replace('All gates green. ', '')} No app was generated: the Builder isn’t connected yet.`, gaps: [] }];
      }
      if (e.type === 'note' && /^Web on :/.test(e.text)) return [o, { type: 'note', text: 'Rehearsal: the Builder isn’t connected yet, so nothing is started' }];
      return [o, e];
    });
  }
  return s;
}
export const db = (): State => {
  if (g.__studioMock?.rev !== REV) g.__studioMock = Object.assign(relabel(seed()), { rev: REV });
  return g.__studioMock;
};

/* ---------- jobs ---------- */

/** Until when a job has happened: now, or where it was stopped or is held. */
const untilOf = (j: JobRow, at = Date.now()) => Math.min(j.cancelledAt ?? at, j.hold === undefined ? Infinity : j.startedAt + j.hold * 1000);
function emitted(j: JobRow, at = Date.now()): StoredJobEvent[] {
  const until = untilOf(j, at);
  const out: StoredJobEvent[] = j.script.filter(([o, e]) => !isLive(e) && j.startedAt + o * 1000 <= until).map(([o, e], i) => ({ ...(e as JobEvent), seq: i + 1, at: iso(j.startedAt + o * 1000) }));
  if (j.cancelledAt) {
    out.push({ type: 'error', message: 'Cancelled by you', phase: 'done', seq: out.length + 1, at: iso(j.cancelledAt) });
    const ready = out.filter((e) => e.type === 'build.page' && e.state === 'ready').length;
    const total = out.filter((e) => e.type === 'build.plan').flatMap((e) => (e.type === 'build.plan' ? e.screens : [])).length;
    out.push({ type: 'done', ok: false, summary: 'Cancelled before it finished.', gaps: [], ...(j.kind === 'BUILD' && total ? { stop: { kind: 'user' as const, resumable: true, ready, total } } : {}), seq: out.length + 1, at: iso(j.cancelledAt) });
  }
  return out;
}

export function jobView(j: JobRow): Job {
  const ev = emitted(j);
  const done = ev.find((e) => e.type === 'done') as Extract<JobEvent, { type: 'done' }> | undefined;
  const usage = [...ev].reverse().find((e) => e.type === 'usage') as Extract<JobEvent, { type: 'usage' }> | undefined;
  const phase = [...ev].reverse().find((e) => e.type === 'phase') as Extract<JobEvent, { type: 'phase' }> | undefined;
  const reply = ev.find((e) => e.type === 'reply') as Extract<JobEvent, { type: 'reply' }> | undefined;
  const named = ev.find((e) => e.type === 'spec.title') as Extract<JobEvent, { type: 'spec.title' }> | undefined;
  const status = j.cancelledAt ? 'CANCELLED' : done ? (done.ok ? 'PASSED' : 'FAILED') : Date.now() < j.startedAt ? 'QUEUED' : 'RUNNING';
  const err = ev.find((e) => e.type === 'error') as Extract<JobEvent, { type: 'error' }> | undefined;
  const end = j.cancelledAt ?? (done ? j.startedAt + scriptLength(j.script) * 1000 : null);
  const built = status === 'PASSED' && j.kind === 'BUILD' && done?.type === 'done' && !!done.webPort;
  const stop = done?.stop;
  return {
    id: j.id, number: j.number, projectSlug: j.slug, briefVersion: j.briefVersion, status, phase: phase?.phase ?? 'queued', kind: j.kind,
    prompt: j.prompt ?? null, approvedAt: j.approvedAt ?? null, ref: j.ref ?? null, reply: reply?.text ?? null, needsSpec: reply?.needsSpec ?? null, unchanged: !!reply?.needsSpec || reply?.unchanged,
    title: reply?.title ?? named?.title ?? null, pagePath: j.pagePath ?? null, target: j.target ?? null, ...(j.notes?.length ? { notes: j.notes } : {}),
    assets: forJob(db(), j.slug, j.assets ?? []),
    costUsd: usage?.costUsd ?? 0, turns: usage?.turns ?? 0, billing: 'api-key',
    webPort: built ? j.port : null, apiPort: built ? j.port + 1 : null,
    error: err?.message ?? null, startedAt: iso(j.startedAt), endedAt: end ? iso(end) : null, createdAt: iso(j.startedAt - 4000),
    resume: stop ? { ok: stop.resumable, ready: stop.ready ?? 0, total: stop.total ?? 0, why: stop.detail } : null,
  };
}

/** A passed job's `done` says the version it made, as the worker's does: the job's rank in the app's list of versions. */
function withVersion(j: JobRow, events: StoredJobEvent[]): StoredJobEvent[] {
  if (!events.some((e) => e.type === 'done' && e.ok)) return events;
  const version = specVersions(j.slug).find((v) => v.jobId === j.id)?.version;
  return version === undefined ? events : events.map((e) => (e.type === 'done' && e.ok ? { ...e, version } : e));
}

export const jobEvents = (id: string) => {
  const j = db().jobs.find((x) => x.id === id);
  return j ? { job: j, events: withVersion(j, emitted(j)), scriptEnd: j.startedAt + scriptLength(j.script) * 1000 } : null;
};
/** The live events a job sent after `from` and by `to` (ms): its drafts, as the worker sends them, never stored and never sent again. */
export function liveEvents(id: string, from: number, to = Date.now()): LiveEvent[] {
  const j = db().jobs.find((x) => x.id === id);
  if (!j) return [];
  const until = Math.min(to, untilOf(j, to));
  return j.script.flatMap(([o, e]) => { const t = j.startedAt + o * 1000; return isLive(e) && t > from && t <= until ? [{ ...e, at: iso(t) }] : []; });
}
export const jobsFor = (slug: string) => db().jobs.filter((j) => j.slug === slug).sort((a, b) => b.number - a.number).map(jobView);
export const findJob = (id: string) => db().jobs.find((x) => x.id === id);

const activeJob = (j?: Job) => !!j && (j.status === 'RUNNING' || j.status === 'QUEUED');
const busy = (slug: string) => jobsFor(slug).some(activeJob);
const portOf = (slug: string) => (slug === 'harbour' ? 4120 : slug === 'tidemark' ? 4700 : 5000 + ((db().seq++ * 2) % 900));

/** Queues a job of `kind` that starts in a moment (the prototype's stand-in for the worker picking it up). */
function queue(slug: string, kind: JobRow['kind'], script: Scripted[], extra: Partial<JobRow> = {}): JobRow {
  const s = db();
  const number = s.jobs.filter((j) => j.slug === slug).reduce((m, j) => Math.max(m, j.number), 0) + 1;
  const brief = latestBrief(slug)!;
  const row: JobRow = { id: `job_${slug}_${number}_${Date.now().toString(36)}`, number, slug, kind, briefVersion: brief.version, script, startedAt: Date.now() + 1500, port: s.jobs.find((j) => j.slug === slug && j.kind === 'BUILD')?.port ?? portOf(slug), spec: { brief: brief.data, plan: planFor(slug)! }, ...extra };
  s.jobs.push(row);
  touch(slug);
  return row;
}

/** What the Plan stage has written for this app: the plan of the last brief it was made from. */
export const planFor = (slug: string): Plan | null => {
  const s = db();
  const brief = latestBrief(slug);
  return s.plans[slug] ?? (brief ? (s.plans[slug] = planOf(slug, brief.data)) : null);
};
/** True once a Plan job has passed (or an older build exists): the plan can be read. */
export const hasPlan = (slug: string) => jobsFor(slug).some((j) => (j.kind === 'SPEC' || j.kind === 'BUILD') && j.status === 'PASSED');

/**
 * The plan a Spec writes from a Brief whose skeleton compiles, as spec-run does (`fromSkeleton`, `applyBriefLook`): the data model and the workflows compiled from
 * the skeleton, and the look the Brief holds when it was made for the Brief as it is. Null for any other Brief: its plan is written by agents.
 */
function fromBrief(plan: Plan, b: Brief): Plan | null {
  const c = compileSkeleton(b);
  if (!c?.ok) return null;
  const look = b.look?.key === lookKey(b) ? b.look : null, d = look?.direction;
  return { ...plan, model: { roles: c.roles, entities: c.entities, workflows: c.workflows }, ...(look && d ? { look: look.tokens as DesignTokens, direction: { summary: d.summary, fromPerson: d.fromPerson, facets: d.facets } } : {}) };
}

/**
 * Approving the brief builds the app in one run, as the API does for a Brief with its skeleton: the plan (a SPEC job approved at its
 * creation) and, beside it, its Build (`ref` = the plan, on the same clock), which hears nothing until the plan's site map has its pages.
 * From a Brief whose skeleton compiles, the plan has its data model and its look within the first second (`fromBrief`); from any other, they are written one by one.
 * A look still being made for the brief does not hold the plan back: it starts at once beside it, as the worker lends it a slot, and a compiled plan follows
 * it (`lookAt`: when it is made, in seconds from the plan's start; null while it holds), its look in place only then. Its build, as the real companion
 * follows the plan, writes no page before the look is in place, and nothing at all behind a look that holds.
 */
export function startSpec(slug: string): Job {
  const brief = latestBrief(slug)!;
  const compiled = fromBrief(planOf(slug, brief.data), brief.data);
  const plan = (db().plans[slug] = compiled ?? planOf(slug, brief.data));
  const making = db().jobs.find((j) => j.slug === slug && j.kind === 'LOOK' && activeJob(jobView(j)));
  const starts = Date.now() + 1500;
  const lookAt = !making || !compiled ? undefined : making.hold !== undefined ? null : Math.max(0.2, (making.startedAt + scriptLength(making.script) * 1000 - starts) / 1000 + 0.2);
  const script = specRun(plan, { compiled: !!compiled, lookAt });
  const spec = queue(slug, 'SPEC', script, { approvedAt: iso(Date.now()), startedAt: starts });
  const row = projectRow(slug);
  if (row) row.previewAwake = true;
  const after = Math.max(screensAt(script), lookAt ?? 0) + 1;
  queue(slug, 'BUILD', buildRun(plan, brief.data, spec.port, { after, shots: SHOTS[slug], app: APPS[slug] }), { ref: spec.id, startedAt: spec.startedAt, port: spec.port, ...(lookAt === null ? { hold: 0 } : {}) });
  return jobView(spec);
}

/**
 * A change to the plan in the person's words, or a new look only. Needs a plan to start from. A change a live app's change asked for (it needed new data: the
 * CHANGE job's `needsSpec`) builds by itself once it passes, as the API's does with no plan gate (`buildAfterPlan`); any other waits for Approve, as before.
 */
export function editSpec(slug: string, prompt: string, lookOnly = false, target?: Target): Job | string {
  if (busy(slug)) return 'Something is already running for this project';
  if (!hasPlan(slug)) return 'There is no plan to change yet';
  const prev = planFor(slug)!;
  const brief = latestBrief(slug)!;
  // the changes the prototype knows how to make to the data: Harbour's version 2, and a step added to its appointments' workflow
  const next = lookOnly ? shiftLook(prev) : slug !== 'harbour' ? prev : /emergency contact/i.test(prompt) ? planOf(slug, brief.data, 2) : CONFIRM.test(prompt) ? withConfirm(prev) : prev;
  db().plans[slug] = next;
  const asked = !lookOnly && jobsFor(slug).some((j) => j.kind === 'CHANGE' && j.needsSpec === prompt);
  const script = specRun(next, { prev, edit: lookOnly ? undefined : prompt, lookOnly });
  const row = queue(slug, 'SPEC', script, { prompt: lookOnly ? LOOK_REQUEST : prompt, target });
  if (asked) setTimeout(() => { if (db().jobs.includes(row) && jobView(row).status === 'PASSED' && !busy(slug)) startBuild(slug); }, Math.max(0, row.startedAt + scriptLength(script) * 1000 - Date.now() + 200));
  return jobView(row);
}

/** A change that adds a step to a workflow (the prototype's): appointments wait for the front desk to confirm them before they can be checked in. */
const CONFIRM = /\bconfirmation step\b/i;
function withConfirm(plan: Plan): Plan {
  const next = structuredClone(plan), flow = next.model.workflows.find((w) => w.name === 'appointmentFlow');
  if (!flow?.states || !flow.transitions || !flow.initial || flow.states.includes('CONFIRMED')) return next;
  const first = flow.initial;
  flow.states = [first, 'CONFIRMED', ...flow.states.filter((x) => x !== first)];
  flow.transitions = [
    { action: 'confirm', label: 'Confirm', from: 'BOOKED', to: 'CONFIRMED', roles: '@FRONT' },
    ...flow.transitions.map((t) => (t.action === 'checkIn' ? { ...t, from: 'CONFIRMED' } : t.from === 'BOOKED' ? { ...t, from: ['BOOKED', 'CONFIRMED'] } : t)),
  ];
  return next;
}

/** The change a live Harbour's plan has had: what plan-spec.js's version 2 holds. */
const PLAN_EDIT = 'Add an emergency contact for each patient';
/** The change that stopped on a plan that SPEC_FAILED reaches, and what it left on disk: a room on each appointment its pages do not use yet. */
const STOPPED_EDIT = 'Keep a room for each appointment';
function withRoom(plan: Plan): Plan {
  const left = structuredClone(plan), appointment = left.model.entities.find((e) => e.model === 'Appointment');
  if (appointment) appointment.fields = { ...appointment.fields, room: 'string?' };
  return left;
}
const ACCENTS_TRY = ['#3B5B7A', '#7A3B5B', '#2F5D46', '#8A5A12', '#A4462A'];
/** "Try another look" in the prototype: the same plan with its primary colour turned. */
function shiftLook(plan: Plan): Plan {
  const i = (ACCENTS_TRY.indexOf(plan.look.colors.primary) + 1) % ACCENTS_TRY.length;
  const direction = { ...plan.direction, summary: `${plan.direction.summary.split(';')[0]}; now with a ${['slate blue', 'plum', 'forest', 'ochre', 'terracotta'][i]} accent`, fromPerson: false };
  return { ...plan, direction, look: { ...plan.look, colors: { ...plan.look.colors, primary: ACCENTS_TRY[i] } } };
}

/** Approves the latest plan (it must have passed) and queues the Build. */
export function approveSpec(slug: string): { spec: Job; job: Job } | string {
  if (busy(slug)) return 'Something is already running for this project';
  const spec = db().jobs.filter((j) => j.slug === slug && j.kind === 'SPEC').sort((a, b) => b.number - a.number)[0];
  if (!spec) return 'There is no plan yet: approve the brief first';
  if (jobView(spec).status !== 'PASSED') return 'The plan has to pass its checks before it can be approved';
  spec.approvedAt ??= iso(Date.now());
  const row = projectRow(slug);
  if (row) row.previewAwake = true;
  return { spec: jobView(spec), job: startBuild(slug) };
}

/** A build of the current plan; `ready`: the pages a stopped build had already made; `ref`: the build it continues. */
export function startBuild(slug: string, opts: { ready?: string[]; ref?: string } = {}): Job {
  const row = projectRow(slug);
  if (row) row.previewAwake = true;
  const port = portOf(slug);
  return jobView(queue(slug, 'BUILD', buildRun(planFor(slug)!, latestBrief(slug)!.data, port, { ready: opts.ready, shots: SHOTS[slug], app: APPS[slug] }), { port, ref: opts.ref ?? null }));
}

/** Another build from the same project's latest plan; a SPEC job is made again. */
export function retryJob(id: string): Job | string {
  const j = findJob(id);
  if (!j) return 'No such job';
  if (busy(j.slug)) return 'Something is already running for this project';
  if (j.kind === 'SPEC') return j.prompt && j.prompt !== LOOK_REQUEST ? editSpec(j.slug, j.prompt, false, j.target) : j.prompt ? editSpec(j.slug, j.prompt, true) : startSpec(j.slug);
  return startBuild(j.slug);
}

/** A stopped or failed build carries on from the pages it had made. */
export function continueJob(id: string): Job | string {
  const j = findJob(id);
  if (!j || j.kind !== 'BUILD') return 'No such build';
  if (busy(j.slug)) return 'Something is already running for this project';
  const r = jobView(j).resume;
  if (!r?.ok) return 'That build can’t continue: ' + (r?.why ?? 'it stopped before it made anything');
  // the pages it had made are kept: the last word on each page is "ready"
  const last = new Map<string, string | undefined>();
  for (const e of emitted(j)) if (e.type === 'build.page') last.set(e.id, e.state ?? last.get(e.id));
  return startBuild(j.slug, { ready: [...last].filter(([, st]) => st === 'ready').map(([id]) => id), ref: j.id });
}

export function cancelJob(id: string) {
  const j = findJob(id);
  if (j && activeJob(jobView(j))) j.cancelledAt = Date.now();
  // a plan stopped in its one run stops the build beside it (the API's companion goes with its plan)
  if (j?.kind === 'SPEC') for (const b of db().jobs) if (b.ref === j.id && b.kind === 'BUILD' && activeJob(jobView(b))) b.cancelledAt = Date.now();
  return j ? jobView(j) : null;
}

/** Where the prototype draws an app's pages before and after a change (Harbour only: its pages are mocked). */
const SHOTS: Record<string, string> = { harbour: '/api/mock/studio/app-shot/harbour' };
/** Where the prototype serves an app while it is built, on Studio's own origin (the events route makes the address whole): Harbour only, as SHOTS. */
const APPS: Record<string, string> = { harbour: '/api/mock/studio/app-preview/harbour' };

/** A change to the running app, in the person's words (a CHANGE job); `assets`: the keys of the project's images that go with it (already checked). */
export function requestChange(slug: string, prompt: string, pagePath?: string | null, assets: string[] = [], target?: Target, notes: Note[] = []): Job | string {
  if (!jobsFor(slug).some((j) => j.kind === 'BUILD' && j.status === 'PASSED')) return 'Build the app before asking for changes';
  if (busy(slug)) return 'Something is already running for this project';
  const pages = planFor(slug)!.screens.pages;
  const page = pages.find((p) => p.path === pagePath) ?? pages[0];
  const said = prompt || notes.map((n) => n.text).join('. ');   // the words the mock reads a change from: the person's own, else their notes'
  const needsData = /emergency contact/i.test(said) ? 'Keep each patient’s emergency contact'
    : slug === 'harbour' && CONFIRM.test(said) ? 'Appointments need a confirmation step before check in'
    : /\bnew (field|record|table)\b/i.test(said) ? said : undefined;
  const images = forJob(db(), slug, assets).map((a) => a.label);
  return jobView(queue(slug, 'CHANGE', changeRun(said, page, { needsData, shots: SHOTS[slug], images }), { prompt, pagePath: pagePath ?? null, target, ...(notes.length ? { notes } : {}), ...(assets.length ? { assets } : {}) }));
}

/**
 * Why an app's image can't go (its sentence), or null: a change that passed, was not undone since and named it, on the page it was made on
 * (the API's `appUse`, which reads the manifest those changes wrote); or a change still waiting or running that was given it (not in the
 * manifest yet, and about to be).
 */
export function assetUse(slug: string, a: { key: string }): string | null {
  const jobs = db().jobs.filter((j) => j.slug === slug && j.kind === 'CHANGE');
  const passed = (j: JobRow) => jobView(j).status === 'PASSED';
  const used = jobs.find((j) => j.assets?.includes(a.key) && !j.ref && passed(j) && !jobView(j).unchanged && !jobs.some((u) => u.ref === j.id && passed(u)));
  if (used) {
    const pages = planFor(slug)!.screens.pages;
    const page = pages.find((p) => p.path === used.pagePath) ?? pages[0];
    return `That image is used on ${page.title}. Ask for it to be replaced first.`;
  }
  return jobs.some((j) => j.assets?.includes(a.key) && activeJob(jobView(j))) ? ASSET_PENDING : null;
}

export function undoChange(slug: string, id: string): Job | string {
  const change = db().jobs.find((j) => j.id === id && j.slug === slug && j.kind === 'CHANGE');
  if (!change) return 'No such change';
  if (busy(slug)) return 'Something is already running for this project';
  const pages = planFor(slug)!.screens.pages;
  const page = pages.find((p) => p.path === change.pagePath) ?? pages[0];
  return jobView(queue(slug, 'CHANGE', changeRun('', page, { undo: true }), { prompt: `Undo: ${change.prompt ?? 'the change'}`, ref: change.id, pagePath: change.pagePath }));
}

/* ---------- the look and the demo rows, made before Approve ---------- */

/** A LOOK job's run: a few seconds, then done. */
const LOOK_RUN: Scripted[] = [[4, { type: 'done', ok: true, summary: 'The look and the demo data are ready.', gaps: [] }]];
/** The run of a look the person asked for ("Try another look"): long enough to look at the card while it is made; `lookFails`: it comes to nothing. */
const LOOK_AGAIN_RUN: Scripted[] = [[6, { type: 'done', ok: true, summary: 'The look is ready in the brief.', gaps: [] }]];
const LOOK_AGAIN_FAILS: Scripted[] = [[3, { type: 'error', message: 'The brief couldn’t be prepared (exit 1)', phase: 'design' }], [3, { type: 'done', ok: false, summary: 'No other look was made: the brief keeps the look it has.', gaps: [] }]];
/** The palettes "Try another look" turns through in the prototype: what the card shows as canvas, ink and accent. */
const OTHER_LOOKS = [
  { name: 'warm sand with a terracotta accent', background: '#F8F3EC', foreground: '#2A1F17', primary: '#B4532A' },
  { name: 'cool grey with a slate blue accent', background: '#F3F5F8', foreground: '#17202B', primary: '#3B5B7A' },
  { name: 'pale lilac with a plum accent', background: '#F7F3F8', foreground: '#26182B', primary: '#7A3B5B' },
];

/**
 * What a LOOK job makes for the brief `b` (the API's `jobs.prepareLook`: the look, and for a Brief with its skeleton the demo rows): the plan's look and its demo rows,
 * keyed to `b` (`lookKey`, `demoKey`), so a brief changed since has them stale.
 */
function lookFor(slug: string, b: Brief, another = false): Pick<Brief, 'look' | 'demo'> {
  const plan = planOf(slug, b), d = plan.direction;
  // another look: the one the brief has with the next palette (its demo rows stay: they still fit)
  if (another && b.look) {
    const colors = (b.look.tokens as DesignTokens).colors, next = OTHER_LOOKS[(OTHER_LOOKS.findIndex((o) => o.primary === colors.primary) + 1) % OTHER_LOOKS.length];
    const tokens = { ...(b.look.tokens as DesignTokens), colors: { ...colors, background: next.background, foreground: next.foreground, primary: next.primary } };
    return { look: { ...b.look, tokens, direction: { ...b.look.direction, summary: `${d.summary.split(':')[0]}: ${next.name}`, fromPerson: false } }, demo: b.demo };
  }
  const look: NonNullable<Brief['look']> = { key: lookKey(b), theme: {}, design: {}, tokens: plan.look, direction: { seed: {}, seedIds: {}, summary: d.summary, fromPerson: d.fromPerson, facets: d.facets, source: { kind: 'new', text: 'Designed for this brief' } } };
  // (with the data check the LOOK job runs on the data model these rows were made for: `demo.seed.checked`)
  const seed = b.skeleton === 1 ? { key: `mock-${slug}`, briefKey: demoKey(b), catalog: plan.seed.sample, users: {}, names: {}, counts: plan.seed.counts, rows: plan.seed.rows, people: plan.seed.users, logins: plan.seed.demo, skipped: {}, checked: { ok: true, errors: 0, warnings: 0 } } : b.demo.seed;
  return { look, demo: { ...b.demo, ...(seed ? { seed } : {}) } };
}
/** Writes what a LOOK job made into the latest brief, as the API does when the job ends; nothing when the job was stopped or is gone (a scenario put the project back). */
function lookMade(slug: string, made: Pick<Brief, 'look' | 'demo'>, jobId?: string) {
  const j = jobId ? findJob(jobId) : undefined, cur = latestBrief(slug);
  if ((jobId && (!j || j.cancelledAt)) || !cur) return;
  cur.data = { ...cur.data, look: made.look, demo: { ...cur.data.demo, ...(made.demo.seed ? { seed: made.demo.seed } : {}) } };
}

/**
 * The working brief is open for review and not approved yet (the API's `briefOpen`): it covers enough and nothing in it blocks the build. Only the brief: an app's
 * interview may still wait for its round's answers (the round is asked once the brief holds Studio's picks), and the look is made meanwhile.
 */
export const briefOpen = (slug: string) => { const cur = latestBrief(slug); return !!cur && !cur.approvedAt && briefReady(cur.data); };

/**
 * The look and the demo rows made in the background for the brief as it is, once it is open for review (the API's `lookAfter` after a read, an edit or a change
 * to the brief): a LOOK job, and nothing while both still fit the brief, the brief is approved or something is running. What it made lands in the brief as it ends.
 */
export function lookAfter(slug: string) {
  const row = projectRow(slug), cur = latestBrief(slug);
  if (!row || !cur || !briefOpen(slug) || busy(slug)) return;
  const b = cur.data;
  if (b.look?.key === lookKey(b) && (b.skeleton !== 1 || b.demo.seed?.briefKey === demoKey(b))) return;
  const made = lookFor(slug, b), job = queue(slug, 'LOOK', LOOK_RUN);
  setTimeout(() => lookMade(slug, made, job.id), Math.max(0, job.startedAt + scriptLength(LOOK_RUN) * 1000 - Date.now() - 100));
}

/** The look the person asked for is being made: Approve waits for it (the API refuses it meanwhile). */
export const lookAgainRunning = (slug: string) => jobsFor(slug).some((j) => activeJob(j) && j.kind === 'LOOK' && j.prompt === LOOK_REQUEST);

/**
 * "Try another look" before Approve (the API's `jobs.anotherLook`): a LOOK job marked as another, which puts a look with another palette in the brief as it ends. Refused as the
 * API refuses it: the brief approved or not open for review, no look made for it, a job in the way. A failed run leaves the look that was there.
 */
export function anotherLook(slug: string): Job | string {
  const row = projectRow(slug), cur = latestBrief(slug);
  if (!row || !cur) return 'No such project';
  if (cur.approvedAt) return 'This brief is approved: ask for a different look in the Preview instead';
  if (!briefOpen(slug)) return 'The brief isn’t ready to review yet';
  const b = cur.data;
  const active = jobsFor(slug).find(activeJob);
  if (active) return active.kind === 'LOOK' ? 'A look is already being made: wait for it, then ask for another' : 'Wait for the run that is going on to finish';
  if (!b.look || b.look.key !== lookKey(b)) return 'There is no look to change yet';
  const made = lookFor(slug, b, true), script = row.lookFails ? LOOK_AGAIN_FAILS : LOOK_AGAIN_RUN;
  const job = queue(slug, 'LOOK', script, { prompt: LOOK_REQUEST });
  if (!row.lookFails) setTimeout(() => lookMade(slug, made, job.id), Math.max(0, job.startedAt + scriptLength(script) * 1000 - Date.now() - 100));
  return jobView(job);
}

/**
 * For tests (`_scenario` with `look`): the look made for the brief as it is (`ready`), for an earlier one (`stale`, its demo rows too), or being made (`preparing`, a LOOK job that holds);
 * `again`: a ready look and another being made (a held LOOK job marked as another); `fails`: a ready look whose next other look comes to nothing.
 */
function setLook(slug: string, look: 'ready' | 'stale' | 'preparing' | 'again' | 'fails') {
  if (look === 'preparing') { queue(slug, 'LOOK', LOOK_RUN, { hold: 0 }); return; }
  const made = lookFor(slug, latestBrief(slug)!.data);
  if (look === 'stale') { made.look!.key = 'an-earlier-brief'; if (made.demo.seed) made.demo.seed.briefKey = 'an-earlier-brief'; }
  lookMade(slug, made);
  if (look === 'again') queue(slug, 'LOOK', LOOK_AGAIN_RUN, { hold: 0, prompt: LOOK_REQUEST });
  if (look === 'fails') projectRow(slug)!.lookFails = true;
}

/* ---------- spec versions ---------- */

/** The project's jobs as the version rules read them (shared `VersionJob`, as the API makes them from its rows): a LOOK job writes no spec. */
function versionJobs(slug: string): VersionJob[] {
  return db().jobs.filter((j): j is JobRow & { kind: VersionJob['kind'] } => j.slug === slug && j.kind !== 'LOOK').map((j) => {
    const v = jobView(j);
    return { id: j.id, kind: j.kind, status: v.status, title: v.title ?? null, prompt: v.prompt ?? null, started: !j.cancelledAt || j.cancelledAt >= j.startedAt, at: Date.parse(v.endedAt ?? v.startedAt ?? v.createdAt) };
  });
}

/** An app's versions, oldest first, as the API lists them (`rankVersions`): one for each passed SPEC, BUILD and CHANGE job. */
export function specVersions(slug: string, jobs = versionJobs(slug)): SpecVersion[] {
  const old = new Set(db().jobs.filter((j) => j.slug === slug && j.legacy).map((j) => j.id));
  return rankVersions(jobs).map((v) => ({ ...v, kept: !old.has(v.jobId) }));
}

/**
 * The spec folder a request names, as the API answers (`pickVersion`, `stoppedAfter`). A kept version is the folder its job left (made
 * the first time it is read, from what the job ran with). With no version asked for, a run that stopped after the latest version
 * leaves the spec as it wrote it (`current`); the latest version that was not kept is the spec as it is now. A project with no
 * passed job has the spec of its plan as it is, with no version.
 */
export function specAt(slug: string, want: string | null): { versions: SpecVersion[]; current: SpecCurrent | null; version: number | null; folder: ReturnType<typeof specFolder> } | VersionRefusal {
  const jobs = versionJobs(slug), versions = specVersions(slug, jobs), current = stoppedAfter(jobs), brief = latestBrief(slug)!, plan = planFor(slug)!;
  const r = pickVersion(versions, want, !!current);
  if ('status' in r) return r;
  if (r.from === 'live') {
    const left = !want && current ? db().jobs.find((j) => j.id === current.jobId)?.spec : undefined;
    return { versions, current, version: r.version, folder: specFolder(slug, left?.brief ?? brief.data, left?.plan ?? plan) };
  }
  const jobId = versions.find((v) => v.version === r.version)!.jobId, job = db().jobs.find((j) => j.id === jobId)!;
  const kept = ((db().specSnapshots[slug] ??= {})[jobId] ??= specFolder(slug, job.spec?.brief ?? brief.data, job.spec?.plan ?? plan));
  return { versions, current, version: r.version, folder: kept };
}

/* ---------- projects, briefs, messages ---------- */

/** Where Harbour's interview is put by a scenario (batch-runs.ts `InterviewScenario`): Studio reading its description, its round waiting, done, or stalled. */
type HarbourAt = 'reading' | 'asking' | 'done' | 'stalled';

/**
 * Harbour's brief at each point of its plan-mode interview (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md): its name and its description
 * before Studio has read it (`reading`); what Studio understood before it asks, the app, its parts and its people (`asking`: it asks first, then plans, so the
 * rest waits for the answers; a read that stopped had written the same, `stalled`); the whole brief, as every other status has it (`done`).
 */
function harbourBrief(at: HarbourAt): Brief {
  if (at === 'done') return BRIEFS.harbour;
  const idea = emptyBrief();
  idea.app.name = BRIEFS.harbour.app.name; idea.app.slug = 'harbour'; idea.app.oneLiner = HARBOUR_DESCRIPTION;
  if (at === 'reading') return idea;
  const understood = understandingOf(withPicks(beforeRound(BRIEFS.harbour)), idea);
  return (filmChunks(idea, understood, idea, { keep: true })[0] ?? []).reduce(applyPatch, idea);
}

/**
 * Harbour's conversation at each point of its plan-mode interview, as the API keeps it (a form on each of Studio's messages and on the answers): the description;
 * Studio's round, its read-back and three questions with its picks (`asking`); the answers (the patient alone hears of a change; the rest kept Studio's pick) and the
 * end, what Studio will build and what it decided (`done`). `at`: when each was said (ms).
 */
function harbourTalk(state: HarbourAt, at: (i: number) => number): Message[] {
  // each time it is put back its messages are new ones (a draft of the round a page kept is for the round it was made on: `studio-batch-<id>`)
  const id = (i: number) => `msg_harbour_${Date.now().toString(36)}_${i}`;
  const round = harbourRound(), answers: BatchAnswer[] = [{ id: 'notify', selected: ['The patient'], other: '' }], ids = [0, 1, 2, 3].map(id);
  const lines: { role: Message['role']; text: string; form?: MessageForm }[] = [{ role: 'PERSON', text: HARBOUR_DESCRIPTION }];
  if (state === 'asking' || state === 'done') lines.push({ role: 'STUDIO', text: [HARBOUR_RECAP, ...round.map((q) => `${q.header}: ${q.question}`)].join('\n'), form: { kind: 'questions', batch: 1, recap: HARBOUR_RECAP, questions: round } });
  if (state === 'done') {
    lines.push({ role: 'PERSON', text: answersText(round, answers), form: { kind: 'answers', batch: 1, questionsId: ids[1], answers, note: '' } });
    lines.push({ role: 'STUDIO', text: [HARBOUR_SUMMARY, 'Studio decided:', ...HARBOUR_DECIDED.map((d) => `- ${d}`)].join('\n'), form: { kind: 'done', summary: HARBOUR_SUMMARY, decided: HARBOUR_DECIDED, ready: true } });
  }
  return lines.map((l, i) => ({ id: ids[i], role: l.role, text: l.text, dimension: null, suggestions: [], label: null, about: null, effects: null, createdAt: new Date(at(i)).toISOString(), ...(l.form ? { form: l.form } : {}) }));
}

/** Harbour's brief and conversation as a scenario puts them (`HarbourAt`). What a test or a visit changed on the way does not stay. */
function resetHarbour(state: HarbourAt) {
  const s = db(), versions = s.briefs.harbour, was = versions[versions.length - 1], brief = harbourBrief(state);
  versions.splice(0, versions.length, { version: 1, data: structuredClone(brief), coverage: coverage(brief).total, approvedAt: was.approvedAt, createdAt: was.createdAt });
  const first = s.messages.harbour[0]?.createdAt ? Date.parse(s.messages.harbour[0].createdAt) : Date.now();
  s.messages.harbour = harbourTalk(state, (i) => first + i * 90_000);
  const row = projectRow('harbour');
  if (row) { row.name = brief.app.name; row.oneLiner = brief.app.oneLiner || null; }
}

export const latestBrief = (slug: string) => db().briefs[slug]?.[db().briefs[slug].length - 1];
export const touch = (slug: string) => { const p = db().projects.find((x) => x.slug === slug); if (p) p.updatedAt = iso(Date.now()); };

/* ---------- an app's interview, plan mode ---------- */

/**
 * Why each app's last read stopped, by slug: the sentence the project says beside Try again (the API's `interviewErrors`, kept in memory there too). A read that starts
 * clears it (batch-runs.ts). Kept on globalThis under a `__studio` key, so `_scenario { reset }` clears it with everything else.
 */
const stalled = () => ((globalThis as unknown as { __studioStalled?: Record<string, string> }).__studioStalled ??= {});
export const stalledOf = (slug: string): string | null => stalled()[slug] ?? null;
export const setStalled = (slug: string, why: string | null) => { if (why) stalled()[slug] = why; else delete stalled()[slug]; };

/**
 * Where an app's interview stands (studio-shared `interviewStateOf`, as the API's `interviewOf` reads it), from its messages' forms, and the round waiting for its
 * answers while it is asking. `thinking`: whether Studio is reading; by default, whether a run that reads is under way (runs.ts).
 */
export function interviewOf(slug: string, thinking = reading(live(slug))): { state: InterviewState; round: { id: string; batch: number; questions: BatchQuestion[] } | null } {
  const ms = db().messages[slug] ?? [];
  const state = interviewStateOf(ms, thinking), last = ms.at(-1), form = state === 'asking' && last ? formOf(last) : null;
  return { state, round: last && form?.kind === 'questions' ? { id: last.id, batch: form.batch, questions: form.questions } : null };
}

/**
 * The apps whose first round's answers ask a follow-up round (`_scenario { followUp: true }`, batch-runs.ts `batchScenario`), kept on globalThis under a
 * `__studio` key, so `_scenario { reset }` clears it with everything else.
 */
const followUps = () => ((globalThis as unknown as { __studioFollowUp?: Record<string, true> }).__studioFollowUp ??= {});
export const followsUp = (slug: string) => !!followUps()[slug];
export const setFollowUp = (slug: string, on: boolean) => { if (on) followUps()[slug] = true; else delete followUps()[slug]; };

/**
 * The person's answers to an app's round, kept as one message (the API's `addAnswers`): its words for any reader without the form (`answersText`), and the answers form
 * the next read gets. Kept to what the card could send: one answer per question of the round, the answers it offered (a stale draft's other labels are dropped; a single
 * pick keeps one), a number only on a number question, the person's own words trimmed. An answer that says nothing is left out (blank: Studio's pick), except a
 * pick-several sent with nothing ticked, the person's own "None".
 */
export function addAnswers(slug: string, body: AnswersBody, questions: BatchQuestion[], batch = 1): Message {
  const answers = questions.flatMap((q): BatchAnswer[] => {
    const a = body.answers.find((x) => x.id === q.id);
    if (!a) return [];
    const labels = new Set(q.suggestions.map((s) => s.label)), picked = [...new Set(a.selected.filter((l) => labels.has(l)))];
    const selected = q.control.kind === 'multi' ? picked : picked.slice(0, 1);
    const value = q.control.kind === 'number' && typeof a.value === 'number' && Number.isFinite(a.value) ? a.value : undefined;
    const other = a.other.trim();
    if (!selected.length && value === undefined && !other && (q.control.kind !== 'multi' || a.selected.length)) return [];
    return [{ id: q.id, selected, ...(value === undefined ? {} : { value }), other }];
  });
  const note = body.note.trim();
  return addMessage(slug, { role: 'PERSON', text: answersText(questions, answers, note, batch), dimension: null, suggestions: [], label: null, about: null, form: { kind: 'answers', batch, questionsId: body.questionsId, answers, note } });
}

/** The demo accounts of each app's preview. */
function loginsOf(slug: string) {
  if (slug === 'tidemark') return [{ label: 'Admin', email: 'admin@tidemark.dev', password: 'tidemark123', role: 'ADMIN' }, { label: 'Engineer', email: 'maya@tidemark.dev', password: 'tidemark123', role: 'EMPLOYEE' }, { label: 'QA', email: 'omar@tidemark.dev', password: 'tidemark123', role: 'EMPLOYEE' }];
  if (slug !== 'harbour') return [];
  const labels: Record<string, string> = { FRONT_DESK: 'Front desk', PHYSIO: 'Physio', MANAGER: 'Operations manager' };
  return planFor(slug)!.seed.demo.filter((d) => labels[d.role]).map((d) => ({ label: labels[d.role], email: d.email, password: d.password, role: d.role }));
}

export function projectView(p: ProjectRow): Project {
  const jobs = jobsFor(p.slug);
  const builds = jobs.filter((j) => j.kind === 'BUILD');
  const specs = jobs.filter((j) => j.kind === 'SPEC');
  const last = builds[0];
  const newest = jobs.find((j) => j.kind !== 'CHANGE' && j.kind !== 'LOOK');   // a look made before Approve says nothing of the stage
  const brief = latestBrief(p.slug);
  const current = (j?: Job) => j?.briefVersion === brief?.version;
  const status: ProjectStatus = p.archived ? 'ARCHIVED'
    : builds.some(activeJob) ? 'BUILDING'
    : specs.some(activeJob) ? 'SPECCING'
    : newest?.kind === 'SPEC' && current(newest) && newest.status !== 'CANCELLED' ? (newest.status === 'PASSED' ? 'SPEC_READY' : 'SPEC_FAILED')
    : last?.status === 'PASSED' && last.webPort && current(last) ? (p.previewAwake ? 'LIVE' : 'STOPPED')
    // a stopped build is mended like a failed one: the Build view offers Continue and Try again
    : (last?.status === 'FAILED' || last?.status === 'CANCELLED') && current(last) ? 'FAILED'
    : brief?.approvedAt ? 'READY' : 'DRAFTING';
  const passed = builds.find((j) => j.status === 'PASSED' && j.webPort);
  // the interview (plan mode), as the API reads it: from the messages' forms while the brief is drafted, over once it is approved. The brief opens for review once it can
  // be approved and the interview is done (or is an older one, which Studio can wrap up or the person approves as it is): never while the round waits for its answers
  const thinking = reading(live(p.slug));
  const interview: InterviewState = brief?.approvedAt ? 'done' : interviewOf(p.slug, thinking).state;
  return {
    id: p.id, slug: p.slug, name: p.name, oneLiner: p.oneLiner, status, kind: 'APP',
    coverage: brief?.coverage ?? 0, briefVersion: brief?.version ?? 1,
    thinking, interview, interviewError: interview === 'stalled' || interview === 'legacy' ? stalledOf(p.slug) : null,
    lastBuild: last ? { id: last.id, number: last.number, status: last.status, startedAt: last.startedAt, endedAt: last.endedAt } : null,
    // Harbour's app is a page the mock serves; every other app would answer on its own port
    preview: passed?.webPort ? { webUrl: p.slug === 'harbour' ? `${previewOrigin()}/api/mock/studio/app-preview/harbour` : `http://localhost:${passed.webPort}`, awake: p.previewAwake, logins: loginsOf(p.slug) } : null,
    thumb: null,
    costUsd: jobs.reduce((n, j) => n + j.costUsd, 0) + 0.08 * (db().messages[p.slug]?.length ?? 0),
    changing: jobs.some((j) => j.kind === 'CHANGE' && activeJob(j)),
    spec: specs[0] ? { jobId: specs[0].id, number: specs[0].number, status: specs[0].status, approvedAt: specs[0].approvedAt ?? null, editing: !!specs[0].prompt, endedAt: specs[0].endedAt } : null,
    accent: ACCENTS[p.slug] ?? '#7A2E2E', createdAt: seededAs(p.createdAt, db().seededAt), updatedAt: seededAs(p.updatedAt, db().seededAt),
    briefReady: !!brief?.approvedAt || (!!brief && briefReady(brief.data) && (interview === 'done' || interview === 'legacy')), briefApproved: !!brief?.approvedAt,
    specApproved: specs.some((j) => !!j.approvedAt) || builds.length > 0,
  };
}

/** A project of the list: with the picture its tile draws, derived as the API derives it (studio-shared `tilePicture`) from the mock brief and plan. */
function listed(p: ProjectRow): Project {
  const v = projectView(p), need = tileNeed(v.status, !!v.lastBuild);
  try {
    const plan = need !== 'sketch' && hasPlan(p.slug) ? planFor(p.slug) : null;
    const model = plan && { ...plan.model, screens: plan.screens, look: plan.look, seed: plan.seed };
    const stopped = v.lastBuild && (v.lastBuild.status === 'FAILED' || v.lastBuild.status === 'CANCELLED') && hasPlan(p.slug) ? planFor(p.slug) : null;   // where it got to: the list says (`lastBuild.stop`)
    const lastBuild = stopped ? { ...v.lastBuild!, stop: stopOf(stopped.screens.pages.map((x) => x.title)) } : v.lastBuild;
    return { ...v, lastBuild, picture: tilePicture({ kind: 'APP', brief: latestBrief(p.slug)!.data, model }, need), shots: shotsOf(p.slug, v.status) };
  } catch (e) {
    console.warn(`no tile picture for "${p.slug}":`, e);   // as the API: one project that will not draw does not sink the list
    return { ...v, picture: null };
  }
}
export const listProjects = () => db().projects.map(listed).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
export const getProject = (slug: string) => { const p = db().projects.find((x) => x.slug === slug); return p ? projectView(p) : null; };
/** Someone opened the project (`GET /projects/:slug`): its preview was seen, so it is no longer idle (the API's `preview.touch`). */
export const seenProject = (slug: string) => { const p = projectRow(slug); if (p) p.idle = false; };
export const projectRow = (slug: string) => db().projects.find((x) => x.slug === slug);

export function createProject(line: string): Project {
  const s = db();
  const name = line.split(/[.,—–:-]/)[0].replace(/^(an?|the)\s+/i, '').trim().split(/\s+/).slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Untitled';
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';
  while (s.projects.some((p) => p.slug === slug)) slug += '-2';
  const now = Date.now();
  const brief = emptyBrief();
  brief.app.name = name; brief.app.slug = slug; brief.app.oneLiner = line.trim();
  s.projects.push({ id: `prj_${slug}`, slug, name, oneLiner: line.trim(), archived: false, createdAt: iso(now), updatedAt: iso(now), previewAwake: false });
  s.briefs[slug] = [{ version: 1, data: brief, coverage: coverage(brief).total, approvedAt: null, createdAt: iso(now) }];
  // the description is the interview's first message; Studio reads it in plan mode (the route starts the read: batch-runs.ts `openRun`)
  s.messages[slug] = [{ id: `msg_${slug}_0`, role: 'PERSON', text: line.trim(), dimension: null, suggestions: [], label: null, about: null, effects: null, createdAt: iso(now) }];
  return projectView(s.projects[s.projects.length - 1]);
}

/** For tests: a project made since the seed goes away, with its brief and messages, as if it had never been made (the seed's own projects stay). A website goes the same way. */
export function forgetProject(slug: string): boolean {
  const s = db(), i = s.projects.findIndex((p) => p.slug === slug && Date.parse(p.createdAt) > s.seededAt);
  if (i < 0) return forgetSite(slug);
  s.projects.splice(i, 1);
  delete s.briefs[slug];
  delete s.messages[slug];
  s.jobs = s.jobs.filter((j) => j.slug !== slug);
  return true;
}

/** Edit the working Brief: the latest version while unapproved, or a new version after approval. */
export function patchBrief(slug: string, patches: BriefPatch[] | { data: Brief }): BriefVersion {
  const s = db();
  const versions = s.briefs[slug];
  let cur = versions[versions.length - 1];
  const data = Array.isArray(patches) ? patches.reduce(applyPatch, cur.data) : briefSchema.parse(patches.data);   // a refused change makes no version
  if (cur.approvedAt) {
    cur = { ...structuredClone(cur), version: cur.version + 1, approvedAt: null, createdAt: iso(Date.now()) };
    versions.push(cur);
  }
  cur.data = data;
  cur.coverage = coverage(cur.data).total;
  const p = projectRow(slug);
  if (p) { p.name = cur.data.app.name || p.name; p.oneLiner = cur.data.app.oneLiner || p.oneLiner; }
  touch(slug);
  return cur;
}

export function approveBrief(slug: string) {
  const cur = latestBrief(slug)!;
  cur.approvedAt = iso(Date.now());
  touch(slug);
  return cur;
}

export function addMessage(slug: string, m: Omit<Message, 'id' | 'createdAt' | 'effects'> & { effects?: AnswerEffects | null }): Message {
  const msg: Message = { effects: null, ...m, id: `msg_${slug}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, createdAt: iso(Date.now()) };
  (db().messages[slug] ??= []).push(msg);
  touch(slug);
  return msg;
}

/** The settings as served: the Builder image's age is the seed's ("built 26h ago"), whatever the age of the mock server. */
export const settingsView = (): Settings => {
  const s = db();
  return { ...s.settings, image: { ...s.settings.image, builtAt: seededAs(s.settings.image.builtAt, s.seededAt) } };
};

/**
 * The previews that are up, apps and websites alike, the longest up first. A preview that is stopped (asleep) is not listed.
 * The seed has two, as settings.html draws them: Tidemark running, Atelier Tejo idle; a third (Harbour, once built) joins them.
 */
export function containers(): Container[] {
  const apps = db().projects.flatMap((p) => {
    const built = jobsFor(p.slug).find((j) => j.kind === 'BUILD' && j.status === 'PASSED' && j.webPort);
    return built && p.previewAwake ? [{
      id: `ctr_${p.slug}`, projectSlug: p.slug, projectName: p.name, webPort: built.webPort!, apiPort: built.apiPort!,
      startedAt: startedAs(p.upFor, built.endedAt ?? p.updatedAt, db().seededAt), state: p.idle ? 'idle' as const : 'running' as const,
    }] : [];
  });
  return [...apps, ...siteContainers()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** Puts an app's preview up and running, or up and idle (for tests; `_scenario` with `idle` and no status). */
export function setPreviewIdle(slug: string, idle: boolean): Project | string {
  const row = projectRow(slug);
  if (!row) return 'No such app';
  row.previewAwake = true;
  row.idle = idle;
  return projectView(row);
}

/**
 * Puts an app in a status, with the jobs that status implies (for tests; a stage that is under way holds half way, so
 * a screen can be looked at, until it is stopped; `play`: it starts now and runs to the end, a build `from` that many seconds
 * into its run; `at`: a build held that many seconds into its run, a moment to look at; `changes`: a live Harbour has had
 * live.html's four changes, the third undone; `limit`: a FAILED build was stopped by that limit, with nothing failed). The brief stays whatever it was, approved unless DRAFTING.
 *
 * Harbour always starts from its own brief and conversation, as a website's fixture does, interviewed in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-
 * interview-and-film-design.md; `harbourTalk`). DRAFTING puts its interview where `interview` says (`HarbourAt`): its round of three questions waiting, with
 * Studio's picks in the brief (`asking`, the default); the round answered and the interview done (`done`, and with `finished`, the kits' word for it); Studio
 * reading its description (`reading`: the read itself is started by the route, batch-runs.ts `batchScenario`); or the read stopped, with what it had written
 * (`stalled`). Any other status is the whole interview, done, and the brief it ends with. Another app's conversation stays as it is (one question a turn: an older
 * interview, or a done one once its brief is approved).
 *
 * Harbour's plan has had one edit by the time it is ready (`plan-spec.js`: the first plan, then "Added an emergency contact"), so the spec
 * has two versions to compare; `onePlan` keeps only the first plan, as the plan was before this history existed.
 *
 * `oneRun` (BUILDING): the plan and its build in one run, as Approve starts them (`startSpec`): both from the same moment, the build's
 * pages after the plan's site map; `play`, `from` and `at` as for a build. Without it a build follows a plan approved a day before.
 *
 * `look`: the look and the demo rows a LOOK job made before Approve, for the brief as it is (`ready`) or an earlier one (`stale`), or one being made (`preparing`); `again`: a ready look
 * and another being made, `fails`: a ready look whose next other look comes to nothing.
 */
export function setScenario(slug: string, status: ProjectStatus, play = false, from = 0, changes = false, at?: number, finished = false, limit?: 'cost' | 'time', onePlan = false, oneRun = false, look?: 'ready' | 'stale' | 'preparing' | 'again' | 'fails', interview?: HarbourAt): Project | string {
  const s = db();
  const row = projectRow(slug);
  if (row) row.lookFails = false;
  if (slug === 'harbour') resetHarbour(status === 'DRAFTING' ? interview ?? (finished ? 'done' : 'asking') : 'done');
  const brief = latestBrief(slug);
  if (!row || !brief) return 'No such app';
  const first = planOf(slug, brief.data);
  const edited = slug === 'harbour' && !onePlan && ['SPEC_READY', 'SPEC_FAILED', 'BUILDING', 'FAILED', 'LIVE', 'STOPPED', 'ARCHIVED'].includes(status);
  const plan = (s.plans[slug] = edited ? planOf(slug, brief.data, 2) : first);
  const now = Date.now();
  const port = portOf(slug);
  s.jobs = s.jobs.filter((j) => j.slug !== slug);
  delete s.specSnapshots[slug];   // the same job ids come back with other plans
  // the images uploaded in an earlier scenario go with the jobs that named them
  for (const k of Object.keys(s.uploads)) if (k.startsWith(`${slug}/`)) delete s.uploads[k];
  delete s.assets[slug];
  delete s.assetSeq[slug];
  row.archived = status === 'ARCHIVED';
  row.previewAwake = status !== 'STOPPED';
  row.updatedAt = iso(now);   // a status change is the project's newest change (Home sorts by it)
  brief.approvedAt = status === 'DRAFTING' ? null : brief.approvedAt ?? iso(now - 26 * H);
  const add = (kind: JobRow['kind'], script: Scripted[], agoH: number, extra: Partial<JobRow> = {}) => {
    const number = s.jobs.filter((j) => j.slug === slug).length + 1;
    s.jobs.push({ id: `job_${slug}_${number}`, number, slug, kind, briefVersion: brief.version, script, startedAt: now - agoH * H, port, spec: { brief: brief.data, plan }, ...extra });
  };
  const held = (script: Scripted[], at: number): Partial<JobRow> => ({ hold: scriptLength(script) * at, startedAt: now - scriptLength(script) * at * 1000 });
  const spec = specRun(plan);
  // the plan's jobs, oldest first: written once, then (Harbour) changed once; the newest is the one that is approved
  const plans = (agoH: number, extra: Partial<JobRow> = {}) => {
    if (!edited) return add('SPEC', spec, agoH, extra);
    add('SPEC', specRun(first), agoH + 0.2, { spec: { brief: brief.data, plan: first } });
    add('SPEC', specRun(plan, { prev: first, edit: PLAN_EDIT }), agoH, { ...extra, prompt: PLAN_EDIT, spec: { brief: brief.data, plan } });
  };
  // live.html's changes are placed by the clock (two of them "yesterday"), so the build is made before the earliest of them, and the plan before it
  const made = changes && slug === 'harbour' && (status === 'LIVE' || status === 'STOPPED') ? harbourChanges(plan.screens.pages, SHOTS.harbour, now) : [];
  const built = Math.max(24, ...made.map((c) => (now - c.ended) / H + scriptLength(c.script) / 3600 + 0.5));
  const planned = () => plans(built + 2, { approvedAt: iso(now - (built + 1) * H) });
  switch (status) {
    case 'SPECCING': add('SPEC', spec, 0, play ? {} : held(spec, 0.5)); break;   // half way: its pages being planned (the site map is mapped after them)
    case 'SPEC_READY': plans(1); break;
    case 'SPEC_FAILED': {
      if (!edited) { add('SPEC', specRun(plan, { fail: true }), 1); break; }
      // the plan was written and changed once, then another change stopped: it left its files on disk, which are not a version
      plans(1.5);
      const left = withRoom(plan);
      add('SPEC', specRun(left, { prev: plan, edit: STOPPED_EDIT, fail: true }), 1, { prompt: STOPPED_EDIT, spec: { brief: brief.data, plan: left } });
      break;
    }
    case 'BUILDING': {
      if (oneRun) {   // as Approve starts it (`startSpec`)
        const compiled = fromBrief(plan, brief.data), one = compiled ? (s.plans[slug] = compiled) : plan, sp = compiled ? specRun(one, { compiled: true }) : spec;
        const b = buildRun(one, brief.data, port, { after: screensAt(sp) + 1, shots: SHOTS[slug], app: APPS[slug] });
        const when: Partial<JobRow> = play ? { startedAt: now - from * 1000 } : at != null ? { hold: at, startedAt: now - at * 1000 } : held(b, 0.4);
        add('SPEC', sp, 0, { ...when, approvedAt: iso(when.startedAt!), spec: { brief: brief.data, plan: one } });
        add('BUILD', b, 0, { ...when, ref: s.jobs[s.jobs.length - 1].id, spec: { brief: brief.data, plan: one } });
        break;
      }
      planned(); const b = buildRun(plan, brief.data, port, { shots: SHOTS[slug], app: APPS[slug] }); add('BUILD', b, 0, play ? { startedAt: now - from * 1000 } : at != null ? { hold: at, startedAt: now - at * 1000 } : held(b, 0.4)); break;
    }
    case 'FAILED': {   // `play`: the build is still going and fails a few seconds from now, while you watch
      planned();
      const stuck = plan.screens.pages[Math.min(3, plan.screens.pages.length - 1)].id;
      const b = buildRun(plan, brief.data, port, limit ? { limit: { page: stuck, kind: limit }, shots: SHOTS[slug], app: APPS[slug] } : { fail: stuck, shots: SHOTS[slug], app: APPS[slug] });
      add('BUILD', b, play ? 0 : 24, play ? { startedAt: now - Math.max(0, scriptLength(b) - 6) * 1000 } : {});
      break;
    }
    case 'LIVE': case 'STOPPED': case 'ARCHIVED': planned(); add('BUILD', buildRun(plan, brief.data, port, { shots: SHOTS[slug], app: APPS[slug] }), built); break;
  }
  if (made.length) {
    for (const c of made) {
      const took = scriptLength(c.script);
      add('CHANGE', c.script, (now - c.ended) / H + took / 3600, { prompt: c.prompt, pagePath: c.pagePath });
      if (!c.undone) continue;
      const id = s.jobs[s.jobs.length - 1].id, page = plan.screens.pages.find((x) => x.path === c.pagePath) ?? plan.screens.pages[0];
      add('CHANGE', changeRun('', page, { undo: true }), (now - c.ended) / H - 0.25, { prompt: `Undo: ${c.prompt}`, ref: id, pagePath: c.pagePath });
    }
  }
  if (look) setLook(slug, look);
  return projectView(row);
}
