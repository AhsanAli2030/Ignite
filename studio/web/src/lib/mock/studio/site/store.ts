/**
 * In-memory state behind the website mock routes (kept on globalThis so hot reload doesn't reset it). A website
 * project is a Project with kind SITE: its brief is a site Brief, its SPEC job is the Plan, its BUILD job builds
 * the site, its CHANGE jobs edit it, its LOOK job designs it before Approve (`siteLookAfter`). Job progress is derived
 * from the clock against a recorded script. A website from the interview is interviewed in plan mode, as an app is
 * (batch-runs.ts, with site/plan-mode.ts as its interviewer); one read from its address keeps its per-turn thread.
 */
import {
  applySitePatch, emptySiteBrief, interviewStateOf, isBlocked, LOOK_REQUEST, siteBriefReady, siteBriefSchema, siteCoverage, readInterview, siteLint, siteLookKey, siteQuestionsLeft, siteReady,
  SITE_APPROVE_AT, tileNeed, tilePicture, type AnswerEffects, type BriefPatch, type InterviewState, type JobEvent, type Note, type SiteAsset, type SiteBrief, type SiteLook,
  type SitePlan, type SitePrepared, type StoredJobEvent, type Target,
} from 'studio-shared';
import type { Container, Job, Message, Project, ProjectStatus } from '../schemas';
import type { Scripted } from '../job-scripts';
import { live, reading, stalledOf } from '../runs';
import { siteInterviewAt } from './plan-mode';
import { ASSET_STAND_INS, SITES, TEJO_OUTBOX } from './fixtures';
import { messagesOf, seededAs, startedAs } from '../previews';
import { explored as exploreFixture, photoUrl, refusedHost, stopReason, type Explored } from './explored';
import { sketchSvg } from './render';
import type { OutboxMessage, SiteBriefVersion, SiteView } from './schemas';
import { buildRun, changeRun, exploreRun, exploreStopped, planRun, TEJO_FOOTER } from './scripts';
import type { Bag } from '../assets';

type Row = {
  id: string; slug: string; name: string; oneLiner: string | null; archived: boolean; createdAt: string; updatedAt: string; awake: boolean; accent: string;
  /** Its preview is up but nobody has opened it lately (Settings says Idle): a flag in the mock. */
  idle?: boolean;
  /** How long its preview had been up when the mock was seeded, where the seed says (counted back from now, so it does not grow with the mock server's age); else it counts from when its build ended. */
  upFor?: number;
};
type JobRow = {
  id: string; number: number; slug: string; kind: 'SPEC' | 'BUILD' | 'CHANGE' | 'EXPLORE' | 'LOOK'; briefVersion: number; script: Scripted[];
  /** An Explore job: what it brings in when it finishes, and whether it has. */
  explored?: Explored; applied?: boolean;
  startedAt: number; cancelledAt?: number; port: number; prompt?: string | null; ref?: string | null; pagePath?: string | null; approvedAt?: string | null;
  /** What the person pointed at (a plan edit or a change). */
  target?: Target;
  notes?: Note[];
  /** Scripted offset (s) after which nothing more happens: the job stays RUNNING (a held scenario, until it is stopped). */
  hold?: number;
  /** The seed's build that never stays over (Lumen Weddings): it starts again once it has been over for a while. */
  keep?: boolean;
};
type State = Bag & {
  rows: Row[]; messages: Record<string, Message[]>; briefs: Record<string, SiteBriefVersion[]>;
  plans: Record<string, SitePlan | null>; looks: Record<string, SiteLook | null>;
  jobs: JobRow[]; outbox: Record<string, OutboxMessage[]>; seq: number;
  /** When the mock was seeded: the seed's "ago" are counted from it. */
  seededAt: number;
  /** What exploring found (a website started from a URL): the pictures it brought in, the keys to remove if it runs again, what its pages looked like. */
  standIns: Record<string, string>; logos: Record<string, string>; ingested: Record<string, string[]>; sources: Record<string, Explored>;
  /** Uploads belong to the project, not to a brief version (`assets`, with their bytes and key counter: a `Bag`): adding one never unapproves the brief. */
};

const H = 3600_000;
const iso = (t: number) => new Date(t).toISOString();
/** What a site's first plan carries beyond its pages and look: the line its content agent said (Marrow & Grain's). */
const firstPlan = (slug: string) => ({ say: SITES.find((f) => f.slug === slug)?.say });
const end = (s: Scripted[]) => s.reduce((m, [o]) => Math.max(m, o), 0);
function seed(): State {
  const now = Date.now();
  const s: State = { rows: [], messages: {}, briefs: {}, plans: {}, looks: {}, jobs: [], outbox: {}, uploads: {}, seq: 1, seededAt: now, assets: {}, assetSeq: {}, standIns: {}, logos: {}, ingested: {}, sources: {} };
  for (const f of SITES) {
    const created = now - f.ageH * H;
    s.rows.push({ id: `prj_${f.slug}`, slug: f.slug, name: f.name, oneLiner: f.brief.site.oneLiner, archived: false, createdAt: iso(created), updatedAt: iso(now - (f.stage === 'live' ? f.ageH : Math.min(f.ageH, 2) / 4) * H), awake: true, accent: f.accent, ...(f.slug === 'ateliertejo' ? { idle: true, upFor: 23 * H + 40 * 60_000 } : {}) });   // settings.html: Idle · 23h 40m
    s.messages[f.slug] = messagesOf(f.slug, f.transcript, (i) => created + i * 90_000);
    const approved = f.stage !== 'drafting';
    s.assets[f.slug] = f.brief.assets;
    s.briefs[f.slug] = [{ version: 1, data: f.brief, coverage: siteCoverage(f.brief).total, approvedAt: approved ? iso(created + 30 * 60_000) : null, createdAt: iso(created) }];
    s.plans[f.slug] = f.stage === 'drafting' ? null : f.plan;
    s.looks[f.slug] = f.stage === 'drafting' ? null : f.look;
    const port = 5200 + s.rows.length * 2;
    if (f.plan && f.look && f.stage !== 'drafting') {
      s.jobs.push({ id: `job_${f.slug}_1`, number: 1, slug: f.slug, kind: 'SPEC', briefVersion: 1, script: planRun(f.plan, f.look, { say: f.say }), startedAt: created + 31 * 60_000, port, approvedAt: f.stage === 'plan-ready' ? null : iso(created + 50 * 60_000) });
    }
    if (f.plan && f.stage === 'live') s.jobs.push({ id: `job_${f.slug}_2`, number: 2, slug: f.slug, kind: 'BUILD', briefVersion: 1, script: buildRun(f.slug, f.plan, port), startedAt: created + 52 * 60_000, port });
    // a build that is under way when the prototype opens (it restarts when it has been over for a while)
    if (f.plan && f.stage === 'building') s.jobs.push({ id: `job_${f.slug}_2`, number: 2, slug: f.slug, kind: 'BUILD', briefVersion: 1, script: buildRun(f.slug, f.plan, port), startedAt: now - 20_000, port, keep: true });
  }
  // Atelier Tejo: its Inbox, and one change already made in the preview
  s.outbox.ateliertejo = TEJO_OUTBOX.map((m, i) => outboxMessage('ateliertejo', m.form, m.fields, now - m.agoMin * 60_000, m.delivered, i));
  const tejo = SITES[0];
  s.jobs.push({ id: 'job_ateliertejo_3', number: 3, slug: 'ateliertejo', kind: 'CHANGE', briefVersion: 1, prompt: TEJO_FOOTER.prompt, pagePath: '/', script: changeRun(TEJO_FOOTER.prompt, TEJO_FOOTER.page, { made: TEJO_FOOTER.made }), startedAt: now - 5 * H, port: 5202 });
  void tejo;
  return s;
}

/**
 * A site already explored, waiting on its Brief: the page to look at without sitting through a run. Not called by `seed`: it adds a project to Home's list, which the
 * specs count. A screen for a site read from a URL calls it (or a scenario does) when it needs the example.
 */
export function seedExplored(s: State, now: number) {
  const slug = 'larkinreed';
  const url = 'https://www.larkinreed.example/';
  const request = 'Keep the layout and the colours. Make the headlines bigger, and add a pricing page for wholesale.';
  const x = exploreFixture(url, request, slug, 'Larkinreed');
  s.rows.push({ id: `prj_${slug}`, slug, name: 'Larkin & Reed', oneLiner: x.brief.site.oneLiner, archived: false, createdAt: iso(now - 2 * H), updatedAt: iso(now - H), awake: false, accent: '#9A3F1D' });
  s.messages[slug] = [{ id: `msg_${slug}_0`, role: 'PERSON', text: request, dimension: null, suggestions: [], label: null, about: null, effects: null, createdAt: iso(now - 2 * H) }];
  s.briefs[slug] = [{ version: 1, data: { ...emptySiteBrief(), source: sourceOf(url, request, now - 2 * H) }, coverage: 0, approvedAt: null, createdAt: iso(now - 2 * H) }];
  s.plans[slug] = null; s.looks[slug] = null;
  s.jobs.push({ id: 'job_larkinreed_1', number: 1, slug, kind: 'EXPLORE', briefVersion: 1, script: exploreRun(x, slug), startedAt: now - 2 * H, port: 5290, explored: x, applied: true });
  applyExplored(s, slug, x, now - 2 * H + 60_000);
}

const sourceOf = (url: string, request: string, at: number) => ({ url, request, permission: { by: 'usr_prototype', at: iso(at) }, design: /\b(revamp|redesign|new design|completely new)\b/i.test(request) ? 'new' as const : 'follow' as const, changes: [], exploredAt: '', skipped: [] });

/** The save at the end of a passed run: pictures, then the brief. A cancelled run never gets here. */
function applyExplored(s: State, slug: string, x: Explored, at = Date.now()) {
  const list = (s.assets[slug] ??= []);
  const keys: string[] = [];
  const free = () => { let n = list.filter((a) => a.key.startsWith('photo')).length + 1; while (list.some((a) => a.key === `photo${n}`)) n++; return `photo${n}`; };
  // the person's own logo beats the site's
  if (x.logoSvg && !list.some((a) => a.kind === 'logo')) {
    list.unshift({ key: 'logo', kind: 'logo', label: 'The logo in its header', alt: `${x.brief.site.name} logo`, file: 'logo.png' });
    s.logos[slug] = x.logoSvg;
    keys.push('logo');
  }
  for (const img of x.images) {
    const key = free();
    list.push({ key, kind: 'photo', label: img.label, alt: img.alt, file: `${key}.jpg` });
    s.standIns[`${slug}/${key}`] = photoUrl(img.id);
    keys.push(key);
  }
  s.ingested[slug] = keys;
  s.sources[slug] = x;
  const versions = s.briefs[slug];
  const cur = versions[versions.length - 1];
  const data = siteBriefSchema.parse({ ...x.brief, assets: [], source: { ...cur.data.source!, changes: x.changes, skipped: x.skipped, exploredAt: iso(at) } });
  cur.data = data;
  cur.coverage = siteCoverage(data).total;
  const r = s.rows.find((y) => y.slug === slug);
  if (r) { r.name = data.site.name || r.name; r.oneLiner = data.site.oneLiner || r.oneLiner; r.accent = x.look.palette.light.accent; }
}

/** A run that has reached its end brings in what it found: the prototype's clock stands in for the worker. */
function settle(s: State): State {
  for (const j of s.jobs) {
    if (j.kind !== 'EXPLORE' || j.applied || !j.explored || j.cancelledAt) continue;
    if (Date.now() < j.startedAt + end(j.script) * 1000) continue;
    j.applied = true;
    if (j.script.some(([, e]) => e.type === 'done' && e.ok)) applyExplored(s, j.slug, j.explored);
  }
  return s;
}

function outboxMessage(slug: string, formKey: string, values: Record<string, string>, at: number, delivered: 'smtp' | 'outbox', i: number): OutboxMessage {
  const form = (db0().plans[slug] ?? SITES.find((f) => f.slug === slug)?.plan)?.forms.find((f) => f.key === formKey);
  return {
    id: `out_${slug}_${at}_${i}`, form: formKey, formTitle: form?.title ?? formKey, at: iso(at), to: form?.sendTo ?? '', delivered,
    fields: Object.entries(values).map(([key, value]) => ({ key, label: form?.fields.find((x) => x.key === key)?.label ?? key, value })),
  };
}

/** Bumped when the seed's shape changes, so a running dev server reseeds instead of keeping stale state. */
const REV = 12;
const g = globalThis as unknown as { __studioSiteMock?: State & { rev?: number } };
const db0 = () => (g.__studioSiteMock ?? ({ plans: {} } as unknown as State));
export const sdb = (): State => {
  if (g.__studioSiteMock?.rev !== REV) g.__studioSiteMock = Object.assign(seed(), { rev: REV });
  return settle(keepBuilding(g.__studioSiteMock));
};

/** Lumen Weddings stays "building" for the prototype: its recorded build replays once it has been over a while. */
function keepBuilding(s: State): State {
  const j = s.jobs.find((x) => x.keep);
  if (j && !j.cancelledAt && Date.now() > j.startedAt + (end(j.script) + 120) * 1000) j.startedAt = Date.now() - 5_000;
  return s;
}

/* ---------- jobs ---------- */

function emitted(j: JobRow, at = Date.now()): StoredJobEvent[] {
  const until = Math.min(j.cancelledAt ?? at, j.hold === undefined ? Infinity : j.startedAt + j.hold * 1000);
  const out = j.script.filter(([o]) => j.startedAt + o * 1000 <= until).map(([o, e], i) => ({ ...e, seq: i + 1, at: iso(j.startedAt + o * 1000) }) as StoredJobEvent);
  if (j.cancelledAt) {
    out.push({ type: 'error', message: 'Cancelled by you', phase: 'done', seq: out.length + 1, at: iso(j.cancelledAt) });
    out.push({ type: 'done', ok: false, summary: 'Cancelled before it finished.', gaps: [], seq: out.length + 1, at: iso(j.cancelledAt) });
  }
  return out;
}

function jobView(j: JobRow): Job {
  const ev = emitted(j);
  const done = ev.find((e) => e.type === 'done') as Extract<JobEvent, { type: 'done' }> | undefined;
  const usage = [...ev].reverse().find((e) => e.type === 'usage') as Extract<JobEvent, { type: 'usage' }> | undefined;
  const phase = [...ev].reverse().find((e) => e.type === 'phase') as Extract<JobEvent, { type: 'phase' }> | undefined;
  const reply = ev.find((e) => e.type === 'reply') as Extract<JobEvent, { type: 'reply' }> | undefined;
  const status = j.cancelledAt ? 'CANCELLED' : done ? (done.ok ? 'PASSED' : 'FAILED') : Date.now() < j.startedAt ? 'QUEUED' : 'RUNNING';
  const finished = j.cancelledAt ?? (done ? j.startedAt + end(j.script) * 1000 : null);
  const passed = status === 'PASSED' && j.kind === 'BUILD';
  return {
    id: j.id, number: j.number, projectSlug: j.slug, briefVersion: j.briefVersion, status, phase: phase?.phase ?? 'queued', kind: j.kind,
    prompt: j.prompt ?? null, approvedAt: j.approvedAt ?? null, ref: j.ref ?? null, reply: reply?.text ?? null, needsSpec: null, unchanged: false,
    title: reply?.title ?? null, pagePath: j.pagePath ?? null, target: j.target ?? null, ...(j.notes?.length ? { notes: j.notes } : {}), assets: [],
    costUsd: usage?.costUsd ?? 0, turns: usage?.turns ?? 0, billing: 'subscription',
    webPort: passed ? j.port : null, apiPort: null,
    error: (ev.find((e) => e.type === 'error') as { message?: string } | undefined)?.message ?? null,
    startedAt: iso(j.startedAt), endedAt: finished ? iso(finished) : null, createdAt: iso(j.startedAt - 3000),
  };
}

export const isSite = (slug: string) => sdb().rows.some((r) => r.slug === slug);
/** For tests: a website made since the seed goes away, with its brief, messages and jobs, as if it had never been made (the seed's own stay). */
export function forgetSite(slug: string): boolean {
  const s = sdb(), i = s.rows.findIndex((r) => r.slug === slug && Date.parse(r.createdAt) > s.seededAt);
  if (i < 0) return false;
  s.rows.splice(i, 1);
  for (const m of [s.messages, s.briefs, s.plans, s.looks, s.outbox, s.assets, s.assetSeq]) delete (m as Record<string, unknown>)[slug];
  s.jobs = s.jobs.filter((j) => j.slug !== slug);
  return true;
}
export const siteJobsFor = (slug: string) => sdb().jobs.filter((j) => j.slug === slug).sort((a, b) => b.number - a.number).map(jobView);
export const siteJob = (id: string) => sdb().jobs.find((j) => j.id === id);
export const siteJobView = (id: string) => { const j = siteJob(id); return j ? jobView(j) : null; };
export const siteJobEvents = (id: string) => {
  const j = siteJob(id);
  return j ? { job: j, events: emitted(j), finished: !!j.cancelledAt || emitted(j).some((e) => e.type === 'done') } : null;
};

function queue(slug: string, kind: JobRow['kind'], script: Scripted[], extra: Partial<JobRow> = {}): Job {
  const s = sdb();
  const number = s.jobs.filter((j) => j.slug === slug).reduce((m, j) => Math.max(m, j.number), 0) + 1;
  const port = s.jobs.find((j) => j.slug === slug)?.port ?? 5300 + (s.seq++ % 300) * 2;
  const row: JobRow = { id: `job_${slug}_${number}_${Date.now().toString(36)}`, number, slug, kind, briefVersion: latest(slug)!.version, script, startedAt: Date.now() + 1500, port, ...extra };
  s.jobs.push(row);
  touch(slug);
  return jobView(row);
}

const busy = (slug: string) => siteJobsFor(slug).find((j) => j.status === 'RUNNING' || j.status === 'QUEUED');

export function cancelSiteJob(id: string) {
  const j = siteJob(id);
  const stop = (x: JobRow) => { if (['RUNNING', 'QUEUED'].includes(jobView(x).status)) x.cancelledAt = Date.now(); };
  if (j) stop(j);
  if (j?.kind === 'SPEC') for (const b of sdb().jobs) if (b.ref === j.id && b.kind === 'BUILD') stop(b);   // a plan stopped in its one run stops the build beside it
  return j ? jobView(j) : null;
}

/**
 * "Continue from here": a build that stopped, taken up again: the pages it had written and checked are kept (whole at once), the
 * rest are written. Only the site's latest job, and a build that stopped.
 */
export function continueSiteJob(id: string): Job | string {
  const j = siteJob(id);
  if (!j) return 'No such build';
  const v = jobView(j);
  if (j.kind !== 'BUILD' || (v.status !== 'FAILED' && v.status !== 'CANCELLED')) return 'This build didn’t stop';
  if (busy(j.slug)) return 'Build #' + (siteJobsFor(j.slug).find((x) => x.status === 'RUNNING' || x.status === 'QUEUED')?.number ?? '') + ' is still running';
  if (sdb().jobs.filter((x) => x.slug === j.slug).sort((a, b) => b.number - a.number)[0].id !== j.id) return 'A newer build or a change to the plan came after this one, so it can only be built again.';
  const plan = sdb().plans[j.slug];
  if (!plan) return 'There is no plan to build from';
  const made = emitted(j).flatMap((e) => (e.type === 'site.page' && (e.state === 'checked' || e.state === 'visited') ? [e.path] : []));
  return queue(j.slug, 'BUILD', buildRun(j.slug, plan, j.port, { kept: plan.pages.filter((p) => made.includes(p.path)).map((p) => p.key) }), { ref: j.id });
}

/** A job again, as it would run now: a build that stopped is built again (and passes), a plan or a change is made again. */
export function retrySiteJob(id: string): Job | string {
  const j = siteJob(id);
  if (!j) return 'No such job';
  if (busy(j.slug)) return 'Something is already running for this site';
  if (j.kind === 'EXPLORE' && sdb().briefs[j.slug].some((b) => b.approvedAt)) return 'The brief is approved: change it on the Brief page instead';
  const plan = sdb().plans[j.slug], look = sdb().looks[j.slug];
  const script = j.kind === 'BUILD' && plan ? buildRun(j.slug, plan, j.port)
    : j.kind === 'SPEC' && plan && look ? planRun(plan, look, j.prompt === LOOK_REQUEST ? { lookOnly: true, before: { plan, look } } : j.prompt ? { edit: j.prompt, before: { plan, look } } : firstPlan(j.slug))
    : j.script;
  return queue(j.slug, j.kind, script, { prompt: j.prompt, ref: j.ref, pagePath: j.pagePath, explored: j.explored });
}

/* ---------- projects ---------- */

/** The latest brief version, with the project's current uploads in it (they are not versioned). */
export const latest = (slug: string) => { const v = sdb().briefs[slug]; const cur = v?.[v.length - 1]; return cur && withAssets(slug, cur); };
const withAssets = (slug: string, v: SiteBriefVersion): SiteBriefVersion => {
  const data = { ...v.data, assets: sdb().assets[slug] ?? [] };
  return { ...v, data, coverage: siteCoverage(data).total };
};
export const touch = (slug: string) => { const r = sdb().rows.find((x) => x.slug === slug); if (r) r.updatedAt = iso(Date.now()); };

/** Where previews of sites load from in the prototype (the mock renders the plan as a page). */
let origin = 'http://localhost:23200';
export const rememberOrigin = (url: string) => { try { origin = new URL(url).origin; } catch { /* keep */ } };
/** The origin the prototype's pages were last asked through (an app's mock preview loads from it, like a site's). */
export const previewOrigin = () => origin;

export function siteProjectView(r: Row): Project & { kind: 'SITE' } {
  const jobs = siteJobsFor(r.slug);
  const builds = jobs.filter((j) => j.kind === 'BUILD');
  const specs = jobs.filter((j) => j.kind === 'SPEC');
  const explores = jobs.filter((j) => j.kind === 'EXPLORE');
  const active = (j?: Job) => !!j && (j.status === 'RUNNING' || j.status === 'QUEUED');
  const brief = latest(r.slug);
  const newest = jobs.filter((j) => j.kind !== 'CHANGE' && j.kind !== 'LOOK')[0];   // the design made before Approve says nothing of the stage
  const last = builds[0];
  const passed = builds.find((j) => j.status === 'PASSED');
  const fromUrl = !!brief?.data.source;
  // the interview, as the API reads it (in plan mode since 2026-11-26): from the messages' forms while the brief is drafted, over once it is approved; a website read
  // from its address has none. Its brief opens for review once it can be built and the interview is done, or is an older one (one question a turn) that never
  // finished, which Studio can wrap up or the person approves as it is: never while the round waits for its answers, or while Studio reads
  const thinking = reading(live(r.slug));
  const interview: InterviewState | null = fromUrl ? null : brief?.approvedAt ? 'done' : interviewStateOf(sdb().messages[r.slug] ?? [], thinking);
  const status: ProjectStatus = r.archived ? 'ARCHIVED'
    : explores.some(active) ? 'EXPLORING'
    : builds.some(active) ? 'BUILDING'
    : specs.some(active) ? 'SPECCING'
    : fromUrl && newest?.kind === 'EXPLORE' && newest.status !== 'PASSED' ? 'EXPLORE_FAILED'
    : newest?.kind === 'SPEC' && newest.briefVersion === brief?.version ? (newest.status === 'PASSED' ? 'SPEC_READY' : 'SPEC_FAILED')
    : last?.status === 'PASSED' ? (r.awake ? 'LIVE' : 'STOPPED')
    : last?.status === 'FAILED' ? 'FAILED'
    : brief?.approvedAt ? 'READY' : 'DRAFTING';
  const briefApproved = sdb().briefs[r.slug]?.some((b) => !!b.approvedAt) ?? false;
  return {
    id: r.id, slug: r.slug, name: r.name, oneLiner: r.oneLiner, status, kind: 'SITE',
    coverage: brief?.coverage ?? 0, briefVersion: brief?.version ?? 1,
    lastBuild: last ? { id: last.id, number: last.number, status: last.status, startedAt: last.startedAt, endedAt: last.endedAt } : null,
    preview: passed ? { webUrl: `${origin}/api/mock/studio/site-preview/${r.slug}`, awake: r.awake, logins: [], runtime: 'server' as const } : null,
    thumb: passed ? `/api/mock/studio/site-shot/${r.slug}?mode=desktop` : null,
    costUsd: jobs.reduce((n, j) => n + j.costUsd, 0) + 0.08 * (sdb().messages[r.slug]?.length ?? 0),
    changing: jobs.some((j) => j.kind === 'CHANGE' && active(j)),
    spec: specs[0] ? { jobId: specs[0].id, number: specs[0].number, status: specs[0].status, approvedAt: specs[0].approvedAt ?? null, editing: !!specs[0].prompt, endedAt: specs[0].endedAt } : null,
    // a site that has been explored opens its Brief even with gaps: that page is where they get filled in; one from the interview once it can be built and the interview is over
    briefReady: briefApproved || (fromUrl ? explores[0]?.status === 'PASSED' : !!brief && siteBriefReady(brief.data) && (interview === 'done' || interview === 'legacy')),
    thinking, interview, interviewError: interview === 'stalled' || interview === 'legacy' ? stalledOf(r.slug) : null,
    source: brief?.data.source ? { url: brief.data.source.url } : null,
    explore: fromUrl && explores[0] ? { jobId: explores[0].id, status: explores[0].status } : null,
    briefApproved, specApproved: specs.some((j) => !!j.approvedAt) || builds.length > 0,
    accent: r.accent, createdAt: seededAs(r.createdAt, sdb().seededAt), updatedAt: seededAs(r.updatedAt, sdb().seededAt),
  };
}

/** A site of the list, with the picture its tile draws (studio-shared `tilePicture`, as the API derives it). */
function listed(r: Row): Project {
  const v = siteProjectView(r), need = tileNeed(v.status, !!v.lastBuild);
  try {
    const { plan, look } = need === 'sketch' ? { plan: null, look: null } : siteView(r.slug);   // a Plan still writing shows what it has written so far
    return { ...v, picture: tilePicture({ kind: 'SITE', brief: latest(r.slug)!.data, site: { plan, look } }, need) };
  } catch (e) {
    console.warn(`no tile picture for "${r.slug}":`, e);   // as the API: one site that will not draw does not sink the list
    return { ...v, picture: null };
  }
}
export const listSites = () => sdb().rows.map(listed);
export const getSite = (slug: string) => { const r = sdb().rows.find((x) => x.slug === slug); return r ? siteProjectView(r) : null; };
/** Someone opened the site (`GET /projects/:slug`): its preview was seen, so it is no longer idle (the API's `preview.touch`). */
export const seenSite = (slug: string) => { const r = siteRow(slug); if (r) r.idle = false; };
export const siteRow = (slug: string) => sdb().rows.find((x) => x.slug === slug);

/**
 * A short name for a new website, from its description (the API asks a model for one): "A website for a small bakery in Bath: …" is "Bath Bakery", a site named
 * in its words is that name ("… for Marrow & Grain, our roastery …"), any other the first words of what it is for.
 */
function siteNameOf(line: string): string {
  const what = line.split(/[.,—–:;]/)[0].replace(/^(?:an?|the|my|our)?\s*(?:new\s+)?(?:portfolio\s+)?(?:website|web ?site|site|portfolio)\s+(?:for|about)\s+/i, '').trim();
  const named = /^([A-Z][\w'’]*(?:\s+(?:&|and|of|the|[A-Z][\w'’]*))*)(?=,|\s*$)/.exec(what)?.[1];
  if (named && named.split(/\s+/).length <= 5) return named;
  const at = /^(?:an?|the|my|our)?\s*(?:(?:small|little|local|independent|family-run|neighbourhood|new)\s+)*([a-z][\w'’-]*)\s+in\s+([A-Z][\w'’-]+)/.exec(what);
  if (at) return `${at[2]} ${at[1][0].toUpperCase()}${at[1].slice(1)}`;
  return what.replace(/^(an?|the|my|our)\s+/i, '').split(/\s+(?:with|that|where|selling|offering)\s+/i)[0].trim().split(/\s+/).filter(Boolean).slice(0, 4).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Untitled site';
}

/**
 * A website from the interview (Home's Website): its description is the interview's first message, and its Brief has the name and the words as they were typed.
 * Studio reads it in plan mode (the route starts the read: batch-runs.ts `openRun`), as the API's `create` does.
 */
export function createSite(line: string, depth?: string): Project {
  const s = sdb();
  const name = siteNameOf(line.trim());
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 32) || 'site';
  while (s.rows.some((r) => r.slug === slug)) slug += '2';
  const now = Date.now();
  const brief = emptySiteBrief();
  brief.site.name = name; brief.site.slug = slug; brief.site.oneLiner = line.trim();
  if (depth === 'quick' || depth === 'standard' || depth === 'thorough') { brief.context.depth = depth; brief.context.depthLocked = true; }
  s.rows.push({ id: `prj_${slug}`, slug, name, oneLiner: line.trim(), archived: false, createdAt: iso(now), updatedAt: iso(now), awake: false, accent: '#5B6B4E' });
  s.briefs[slug] = [{ version: 1, data: brief, coverage: siteCoverage(brief).total, approvedAt: null, createdAt: iso(now) }];
  s.plans[slug] = null; s.looks[slug] = null;
  s.messages[slug] = [{ id: `msg_${slug}_0`, role: 'PERSON', text: line.trim(), dimension: null, suggestions: [], label: null, about: null, effects: null, createdAt: iso(now) }];
  return siteProjectView(s.rows[s.rows.length - 1]);
}

/** A website from a URL and a prompt: no interview, an Explore job instead. The checks are the API's own. */
export function createSiteFromUrl(source: { url?: string; request?: string; permission?: boolean }, depth?: string): Project | string {
  const s = sdb();
  const parsed = parseSiteUrl(source.url ?? '');
  if (typeof parsed === 'string') return parsed;
  if (source.permission !== true) return 'Confirm that you own this site or have permission to use its content';
  const request = (source.request ?? '').trim().slice(0, 4000);
  const host = parsed.hostname.replace(/^www\./, '');
  const name = host.split('.')[0].split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Untitled site';
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 32) || 'site';
  if (!/^[a-z]/.test(slug)) slug = `site${slug}`;
  while (s.rows.some((r) => r.slug === slug)) slug += '2';
  const now = Date.now();
  const brief = emptySiteBrief();
  brief.site.name = name; brief.site.slug = slug; brief.source = sourceOf(parsed.toString(), request, now);
  if (depth === 'quick' || depth === 'standard' || depth === 'thorough') { brief.context.depth = depth; brief.context.depthLocked = true; }
  s.rows.push({ id: `prj_${slug}`, slug, name, oneLiner: request || parsed.toString(), archived: false, createdAt: iso(now), updatedAt: iso(now), awake: false, accent: '#5B6B4E' });
  s.briefs[slug] = [{ version: 1, data: brief, coverage: siteCoverage(brief).total, approvedAt: null, createdAt: iso(now) }];
  s.plans[slug] = null; s.looks[slug] = null;
  s.messages[slug] = [{ id: `msg_${slug}_0`, role: 'PERSON', text: request || parsed.toString(), dimension: null, suggestions: [], label: null, about: null, effects: null, createdAt: iso(now) }];
  startExplore(slug, parsed.toString(), request, name);
  return siteProjectView(s.rows[s.rows.length - 1]);
}

function parseSiteUrl(raw: string): URL | string {
  const text = raw.trim();
  if (!text) return 'Enter the address of a website';
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`); } catch { return 'That doesn’t look like a website address. Try something like https://www.example.com'; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'Use an address that starts with https:// or http://';
  if (u.username || u.password) return 'Use the address without a name or password in it';
  if (refusedHost(u.hostname)) return 'That address is on this computer or a private network. Studio only visits public websites.';
  if (!u.hostname.includes('.')) return 'That doesn’t look like a website address. Try something like https://www.example.com';
  return u;
}

function startExplore(slug: string, url: string, request: string, name: string) {
  const stop = stopReason(url);
  const x = exploreFixture(url, request, slug, name);
  return queue(slug, 'EXPLORE', stop ? exploreStopped(url, stop) : exploreRun(x, slug), stop ? {} : { explored: x });
}

/** Explore again, with a new address or prompt. Only before approval; the person's own uploads stay. */
export function exploreAgain(slug: string, body: { url?: string; request?: string; permission?: boolean }): Job | string {
  const s = sdb();
  const versions = s.briefs[slug];
  if (versions.some((b) => b.approvedAt)) return 'The brief is approved: change it on the Brief page instead';
  if (busy(slug)) return 'Something is already running for this site';
  const cur = versions[versions.length - 1];
  const was = cur.data.source;
  if (!was) return 'This site was started with the interview';
  const parsed = parseSiteUrl(body.url ?? was.url);
  if (typeof parsed === 'string') return parsed;
  const host = (u: string) => new URL(u).hostname.replace(/^www\./, '');
  if (host(parsed.toString()) !== host(was.url) && body.permission !== true) return 'Confirm that you own this site or have permission to use its content';
  const request = body.request?.trim().slice(0, 4000) ?? was.request;
  for (const k of s.ingested[slug] ?? []) { s.assets[slug] = (s.assets[slug] ?? []).filter((a) => a.key !== k); delete s.standIns[`${slug}/${k}`]; }
  s.ingested[slug] = [];
  delete s.logos[slug];
  delete s.sources[slug];
  const blank = emptySiteBrief();
  blank.site.name = cur.data.site.name; blank.site.slug = slug;
  blank.source = { ...was, url: parsed.toString(), request, changes: [], skipped: [], exploredAt: '' };
  // what a finished run wrote stays in the version list; a run that stopped wrote nothing, so there's nothing to keep
  if (was.exploredAt) versions.push({ version: cur.version + 1, data: blank, coverage: siteCoverage(blank).total, approvedAt: null, createdAt: iso(Date.now()) });
  else { cur.data = blank; cur.coverage = siteCoverage(blank).total; }
  return startExplore(slug, parsed.toString(), request, cur.data.site.name);
}

/**
 * Drops the URL and opens the interview: for a site Studio couldn't read, or a change of mind. The interview opens as a new one does (the API's `useInterview`):
 * the route has Studio read what the person wrote and ask its first round, in plan mode (batch-runs.ts `openRun`).
 */
export function switchToInterview(slug: string): Project | string {
  const s = sdb();
  const versions = s.briefs[slug];
  if (versions.some((b) => b.approvedAt)) return 'The brief is approved: change it on the Brief page instead';
  if (busy(slug)) return 'Something is already running for this site';
  const cur = versions[versions.length - 1];
  cur.data = { ...cur.data, source: undefined };
  cur.coverage = siteCoverage(cur.data).total;
  return getSite(slug)!;
}

/** The prototype's stand-in for a screenshot of the source site, or its logo. */
export function sourceSketch(slug: string, path: string, logo: boolean): string | null {
  if (logo) return sdb().logos[slug] ?? findRunning(slug)?.logoSvg ?? null;
  const x = sdb().sources[slug] ?? findRunning(slug);
  if (!x) return null;
  const plan = draftPlan({ ...x.brief, assets: [] });
  return sketchSvg({ name: x.brief.site.name, plan, look: x.look, path, mobile: false, heroUrl: x.images.length ? photoUrl(x.images[0].id) : undefined });
}
const findRunning = (slug: string) => [...sdb().jobs].reverse().find((j) => j.slug === slug && j.kind === 'EXPLORE' && j.explored)?.explored;

/* ---------- brief ---------- */

export function siteBriefView(slug: string, version?: number) {
  const all = sdb().briefs[slug];
  const found = version ? all.find((v) => v.version === version) : all[all.length - 1];
  if (!found) return null;
  const cur = withAssets(slug, found);
  const { answered, asked } = readInterview(sdb().messages[slug] ?? []);
  return { ...cur, detail: siteCoverage(cur.data), lint: siteLint(cur.data), left: cur.approvedAt ? null : siteQuestionsLeft(cur.data, answered, asked), versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: v.approvedAt, createdAt: v.createdAt })) };
}

export function patchSiteBrief(slug: string, change: BriefPatch[] | { data: SiteBrief }) {
  const versions = sdb().briefs[slug];
  let cur = versions[versions.length - 1];
  // uploads are edited through the asset endpoints, never as part of the brief
  const kept = sdb().assets[slug] ?? [];
  const base = { ...cur.data, assets: kept };
  const next = Array.isArray(change) ? change.filter((p) => !p.path.startsWith('assets')).reduce(applySitePatch, base) : siteBriefSchema.parse({ ...change.data, assets: kept });   // a refused change makes no version
  if (cur.approvedAt) {
    cur = { ...structuredClone(cur), version: cur.version + 1, approvedAt: null, createdAt: iso(Date.now()) };
    versions.push(cur);
  }
  cur.data = { ...next, assets: [] };
  cur.coverage = siteCoverage(next).total;
  const r = siteRow(slug);
  if (r) { r.name = cur.data.site.name || r.name; r.oneLiner = cur.data.site.oneLiner || r.oneLiner; }
  touch(slug);
  return siteBriefView(slug)!;
}

/**
 * The plan a fixture's site was given, for a brief its plan-mode interview wrote that still has the fixture's pages (Marrow & Grain approved from its interview
 * builds as its seed was built); an older interview's (one question a turn) is drafted from its brief, as before.
 */
function fixturePlan(slug: string, b: SiteBrief): { plan: SitePlan; look: SiteLook } | null {
  const f = SITES.find((x) => x.slug === slug);
  if (!f?.plan || !f.look || f.plan.pages.length !== b.pages.length || !(sdb().messages[slug] ?? []).some((m) => m.form)) return null;
  return f.plan.pages.every((p) => b.pages.some((q) => q.key === p.key && q.path === p.path)) ? { plan: f.plan, look: f.look } : null;
}

/**
 * Approving the brief queues the Plan (a SPEC job). A design being made for it does not hold it back (the API's Approve follows a running LOOK): the plan wears the
 * design made for the brief when there is one (`prepared`), else the fixture's or one drafted from the brief.
 */
export function approveSiteBrief(slug: string): { brief: SiteBriefVersion; job: Job } | string {
  const cur = latest(slug)!;
  if (isBlocked(siteLint(cur.data))) return 'Resolve the blocking items in the brief first';
  if (cur.coverage < SITE_APPROVE_AT) return `The brief needs at least ${SITE_APPROVE_AT}% coverage before the site can be planned`;
  if (siteJobsFor(slug).some((j) => j.kind !== 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'))) return 'Something is already running for this site';
  const stored = sdb().briefs[slug][sdb().briefs[slug].length - 1];
  stored.approvedAt = cur.approvedAt = iso(Date.now());
  const own = fixturePlan(slug, cur.data);
  const plan = sdb().plans[slug] ?? own?.plan ?? draftPlan(cur.data);
  const look = sdb().looks[slug] ?? sdb().sources[slug]?.look ?? cur.data.prepared?.look ?? own?.look ?? draftLook(cur.data);
  // the site map made before Approve with the design (the API's prep job): the plan has every page at once, and the build starts in its first second
  const prepared = !cur.data.source && cur.data.prepared?.key === siteLookKey(cur.data);
  const script = prepared ? planRun(plan, look, { prepared: true }) : planRun(plan, look, firstPlan(slug));
  sdb().plans[slug] = plan; sdb().looks[slug] = look;
  // a site read from an address keeps its two steps; any other is built in one run, as the API's `siteOneRun`: the plan approved at its
  // creation and its build beside it (`ref`), which takes the pages once the plan has written them all
  if (cur.data.source) return { brief: cur, job: queue(slug, 'SPEC', script) };
  const job = queue(slug, 'SPEC', script, { approvedAt: iso(Date.now()) }), spec = siteJob(job.id)!;
  const row = siteRow(slug);
  if (row) row.awake = true;
  const after = Math.max(0, ...script.filter(([, e]) => e.type === 'site.plan').map(([o]) => o)) + 1;
  queue(slug, 'BUILD', buildRun(slug, plan, spec.port, { pool: {} }).map(([o, e]): Scripted => [o + after, e]), { ref: job.id, startedAt: spec.startedAt });
  return { brief: cur, job };
}

/* ---------- plan, look ---------- */

export function siteView(slug: string): SiteView {
  const s = sdb();
  // a Plan job still writing: show only what it has written so far
  const running = siteJobsFor(slug).find((j) => j.kind === 'SPEC' && j.status === 'RUNNING');
  let plan = s.plans[slug] ?? null;
  let look = s.looks[slug] ?? null;
  if (running) {
    const ev = siteJobEvents(running.id)!.events;
    plan = (([...ev].reverse().find((e) => e.type === 'site.plan') as { plan?: SitePlan } | undefined)?.plan) ?? (running.prompt ? plan : null);
    look = (([...ev].reverse().find((e) => e.type === 'site.look') as { look?: SiteLook } | undefined)?.look) ?? (running.prompt ? look : null);
  }
  const brief = latest(slug)?.data;
  return {
    plan, look,
    // the prototype shows both: a design from the library, and one made for the site (never for a site read from a URL)
    design: look && !brief?.source ? (slug.length % 2 === 0 ? { source: 'library' as const, name: 'Facing Pages', score: 8, why: 'Calm, uncluttered pages that lead to one action suit a visitor who arrives unsure.' } : { source: 'original' as const, closest: 5 }) : null,
    pages: (plan?.pages ?? []).map((p) => ({ id: p.key, path: p.path, title: p.title })),
    assets: (brief?.assets ?? []).map((a) => ({ ...a, url: `/api/mock/studio/projects/${slug}/assets/${a.key}` })),
    reference: s.sources[slug] && brief?.source ? {
      pages: s.sources[slug].pages.map((p) => ({ path: p.path, title: p.title, shot: `/api/mock/studio/site-source-shot/${slug}${p.path === '/' ? '' : p.path}` })),
      colours: s.sources[slug].colours,
      fonts: s.sources[slug].fonts,
    } : null,
  };
}

export function approvePlan(slug: string): { spec: Job; job: Job } | string {
  if (busy(slug)) return 'Something is already running for this site';
  const spec = sdb().jobs.filter((j) => j.slug === slug && j.kind === 'SPEC').sort((a, b) => b.number - a.number)[0];
  if (!spec) return 'There is no plan yet: approve the brief first';
  if (jobView(spec).status !== 'PASSED') return 'The plan has to pass its checks before it can be approved';
  spec.approvedAt ??= iso(Date.now());
  // the worker starts the site's preview when its build passes
  const row = siteRow(slug);
  if (row) row.awake = true;
  const plan = sdb().plans[slug]!;
  const port = spec.port;
  const job = queue(slug, 'BUILD', buildRun(slug, plan, port));
  return { spec: jobView(spec), job };
}

export function editPlan(slug: string, prompt: string, lookOnly = false, target?: Target): Job | string {
  if (busy(slug)) return 'Something is already running for this site';
  const plan = sdb().plans[slug];
  const look = sdb().looks[slug];
  if (!plan || !look) return 'There is no plan to change yet';
  const before = { plan, look };
  if (lookOnly) {
    const next = shiftLook(look);
    sdb().looks[slug] = next;
    return queue(slug, 'SPEC', planRun(plan, next, { lookOnly: true, before }), { prompt });
  }
  const next = applyEdit(plan, prompt);
  sdb().plans[slug] = next;
  return queue(slug, 'SPEC', planRun(next, look, { edit: prompt, before }), { prompt, target });
}

/**
 * A change in words, in the prototype: the section it names (`On Wholesale → why: …`), else the first one written without facts,
 * is said as the person said it, and no longer marked as a sample. The real worker's editor rewrites whatever the words ask for.
 */
function applyEdit(plan: SitePlan, prompt: string): SitePlan {
  const named = /^on\s+(.+?)\s*(?:→|->)\s*([a-z0-9-]+)\s*:/i.exec(prompt);
  const text = prompt.replace(/^on\s+[^:]+:\s*/i, '').trim();
  const page = plan.pages.find((p) => named && (p.title.toLowerCase() === named[1].toLowerCase() || p.key === named[1]))
    ?? plan.pages.find((p) => text.toLowerCase().includes(p.title.toLowerCase()))
    ?? plan.pages.find((p) => p.sections.some((x) => x.samples.length)) ?? plan.pages[0];
  const sec = page.sections.find((x) => named && x.id === named[2]) ?? page.sections.find((x) => x.samples.length) ?? page.sections[0];
  if (!sec) return plan;
  const heading = (text.charAt(0).toUpperCase() + text.slice(1)).replace(/[.\s]+$/, '').slice(0, 80);
  return { ...plan, pages: plan.pages.map((p) => (p.key !== page.key ? p : { ...p, sections: p.sections.map((x) => (x.id !== sec.id ? x : { ...x, heading, samples: [] })) })) };
}

/** "Try another look" in the prototype: the same look with its accent and fonts turned. */
function shiftLook(l: SiteLook): SiteLook {
  const ACC = ['#3B5B7A', '#7A3B5B', '#2F5D46', '#8A5A12', '#A4462A'];
  const FONTS = [['playfair', 'inter'], ['syne', 'manrope'], ['gloock', 'figtree'], ['newsreader', 'geist']];
  const i = (ACC.indexOf(l.palette.light.accent) + 1) % ACC.length;
  const [heading, body] = FONTS[(FONTS.findIndex((f) => f[0] === l.type.heading) + 1) % FONTS.length];
  return { ...l, summary: `${l.summary.split(';')[0]}; now with ${heading} and a different accent`, palette: { ...l.palette, light: { ...l.palette.light, accent: ACC[i] } }, type: { ...l.type, heading, body } };
}

/** A plan for a brand-new site in the prototype: one page per page of the brief, sections from its intents. */
function draftPlan(b: SiteBrief): SitePlan {
  const KINDS = ['hero', 'intro', 'features', 'gallery', 'testimonials', 'cta'] as const;
  const photos = b.assets.filter((a) => a.kind === 'photo');
  const pages = (b.pages.length ? b.pages : [{ key: 'home', title: 'Home', path: '/', purpose: '', sections: ['Hero', 'What we do', 'Get in touch'] }]).map((p, n) => ({
    key: p.key, path: p.path, title: p.title, seo: { title: `${p.title} — ${b.site.name}`, description: p.purpose },
    sections: (p.sections.length ? p.sections : ['Introduction']).map((intent, i) => ({
      id: `s${i + 1}`, kind: p.path === '/' && i === 0 ? 'hero' as const : KINDS[(i % (KINDS.length - 1)) + 1], intent, heading: intent.replace(/^(an?|the)\s+/i, '').replace(/^./, (c) => c.toUpperCase()),
      copy: { body: b.site.oneLiner }, media: i === 0 ? [photos.length ? `asset:${photos[n % photos.length].key}` : 'unsplash:1497366216548-37526070297c'] : [], motion: ['reveal' as const], samples: ['body'], composition: '', tone: 'canvas' as const,
    })),
  }));
  if (pages[0]?.path !== '/') pages.sort((a) => (a.path === '/' ? -1 : 1));
  return { nav: { links: pages.slice(1).map((p) => ({ label: p.title, page: p.key })) }, footer: { columns: [], note: b.site.name }, pages, forms: b.contact.forms, chrome: { header: '', footer: '' } };
}

function draftLook(b: SiteBrief): SiteLook {
  const accent = /^#[0-9a-f]{6}$/i.test(b.design.palette.accent) ? b.design.palette.accent : '#3B5B7A';
  return {
    v: 1, summary: 'Soft white paper, deep ink and one considered accent', character: 'clear, confident, warm',
    palette: { light: { canvas: '#F7F5F0', surface: '#FFFFFF', ink: '#1B1C1E', muted: '#5D6066', accent, accentInk: '#FFFFFF', rule: '#E2DED6' } },
    type: { heading: 'newsreader', body: 'inter', scale: 'editorial' }, shape: { radius: 8, buttons: 'rounded' },
    motion: { personality: b.motion.level === 'bold' ? 'kinetic' : b.motion.level === 'calm' ? 'calm' : 'editorial', signature: ['reveal', 'stagger'], smoothScroll: true },
    logo: { asset: b.assets.find((a) => a.kind === 'logo')?.key, mode: b.assets.some((a) => a.kind === 'logo') ? 'image' : 'wordmark' }, imagery: b.design.imagery, language: '',
  };
}

/* ---------- the design, made before Approve ---------- */

/** A website's design run before Approve, in the prototype: a few seconds, then the design is in its Brief (the API's website LOOK job). */
const SITE_LOOK_RUN: Scripted[] = [[0, { type: 'phase', phase: 'design', label: 'Designing the look' }], [7, { type: 'usage', turns: 4, costUsd: 0.11 }], [7, { type: 'done', ok: true, summary: 'The design is ready.', gaps: [] }]];

/** The designs a website's look's words lead to (its direction, as the interview wrote it): the palette, the faces and the family they belong to. */
const FEELS: { test: RegExp; palette: SiteLook['palette']['light']; heading: string; body: string; scale: SiteLook['type']['scale']; buttons: SiteLook['shape']['buttons']; radius: number; family: { name: string; idea: string }; summary: string }[] = [
  { test: /\b(dark|moody|cosy|cozy|low light)\b/i, palette: { canvas: '#1F1A17', surface: '#2A2420', ink: '#F3EDE6', muted: '#BBAFA4', accent: '#D08A4E', accentInk: '#1F1A17', rule: '#3B332D' }, heading: 'gloock', body: 'figtree', scale: 'display', buttons: 'rounded', radius: 10, family: { name: 'Low Light', idea: 'Deep roast colours, light type and warm lamps' }, summary: 'Deep roast colours, warm light type and one glowing accent' },
  { test: /\b(bright|fresh)\b/i, palette: { canvas: '#FFFFFF', surface: '#F4F7F9', ink: '#14202B', muted: '#56636F', accent: '#E2552B', accentInk: '#FFFFFF', rule: '#E3E8EC' }, heading: 'syne', body: 'manrope', scale: 'display', buttons: 'pill', radius: 16, family: { name: 'Fresh Morning', idea: 'White space and one bright colour' }, summary: 'White space, one bright colour and light, open type' },
  { test: /\b(bold|modern|loud)\b/i, palette: { canvas: '#F3F1EC', surface: '#FFFFFF', ink: '#111111', muted: '#55524D', accent: '#2B4BEB', accentInk: '#FFFFFF', rule: '#DEDAD2' }, heading: 'syne', body: 'manrope', scale: 'display', buttons: 'square', radius: 2, family: { name: 'Big Type', idea: 'Big type, one strong colour and sharp edges' }, summary: 'Big type, one strong colour and sharp edges' },
  { test: /\b(warm|welcoming|friendly)\b/i, palette: { canvas: '#F8F3EC', surface: '#FFFDF9', ink: '#2A1F17', muted: '#6B5A4E', accent: '#B4532A', accentInk: '#FFFFFF', rule: '#E7DCCD' }, heading: 'bricolage', body: 'figtree', scale: 'editorial', buttons: 'pill', radius: 18, family: { name: 'Warm Paper', idea: 'Soft paper, deep ink and one warm accent' }, summary: 'Soft paper, deep ink, one warm accent and close photographs' },
  { test: /./, palette: { canvas: '#F6F6F3', surface: '#FFFFFF', ink: '#1B1C1E', muted: '#5D6066', accent: '#2F5D46', accentInk: '#FFFFFF', rule: '#E2E2DC' }, heading: 'newsreader', body: 'inter', scale: 'calm', buttons: 'rounded', radius: 8, family: { name: 'Quiet Page', idea: 'Plenty of white and one considered accent' }, summary: 'Plenty of white, quiet type and one considered accent' },
];

/**
 * The design a LOOK job makes for a website's Brief `b`, in the prototype: the fixture's own look when its words still fit it (Marrow & Grain's warm and loud),
 * else the design its look's words lead to (`FEELS`); a saved design reused for some sites ("Facing Pages", as `siteView` says) and a new one for the rest.
 */
function preparedFor(slug: string, b: SiteBrief, jobId: string): SitePrepared {
  const f = SITES.find((x) => x.slug === slug), feel = FEELS.find((x) => x.test.test(b.design.direction)) ?? FEELS[FEELS.length - 1];
  const own = f?.look && /\b(warm|loud)\b/i.test(b.design.direction) ? f.look : null;
  const look: SiteLook = own ?? {
    ...draftLook(b), summary: feel.summary, character: feel.family.idea.toLowerCase(), palette: { light: feel.palette },
    type: { heading: feel.heading, body: feel.body, scale: feel.scale }, shape: { radius: feel.radius, buttons: feel.buttons },
  };
  const saved = slug.length % 2 === 0;
  return {
    key: siteLookKey(b), jobId, at: iso(Date.now()), look, family: own ? { name: 'Warm Paper', idea: 'Oat paper and espresso ink, one loud green' } : feel.family,
    ...(saved ? { library: { id: 'lib_facing_pages', name: 'Facing Pages', score: 8 } } : {}),
  };
}

/** What a LOOK job made lands in the latest brief as it ends (the API's `mergePrepared`): nothing when the job was stopped or is gone (a scenario put the site back). */
function preparedLands(slug: string, jobId: string) {
  const j = siteJob(jobId), versions = sdb().briefs[slug], cur = versions?.[versions.length - 1];
  if (!j || j.cancelledAt || !cur) return;
  cur.data = { ...cur.data, prepared: preparedFor(slug, latest(slug)!.data, jobId) };
}

/**
 * The design made in the background for a website from the interview (the API's `lookAfter`, for a website): a LOOK job, whose design lands in the Brief as `prepared`
 * just before it passes (the page reads the Brief again when it sees one pass). Asked for once the Brief is open for review (`siteReady`), or `early`: at round 1, when
 * the round asks nothing the design is made from (the look, the motion, the voice), so it is made while the person answers. Nothing while the design it has still
 * fits the Brief (`siteLookKey`), while one is being made, once the Brief is approved, or for a website read from its address.
 */
export function siteLookAfter(slug: string, early = false) {
  const cur = latest(slug);
  if (!cur || cur.approvedAt || cur.data.source || (!early && !siteReady(cur.data))) return;
  if (cur.data.prepared?.key === siteLookKey(cur.data)) return;
  if (sdb().jobs.some((j) => j.slug === slug && j.kind === 'LOOK' && !j.cancelledAt && !emitted(j).some((e) => e.type === 'done'))) return;
  const job = queue(slug, 'LOOK', SITE_LOOK_RUN), starts = siteJob(job.id)!.startedAt;
  setTimeout(() => preparedLands(slug, job.id), Math.max(0, starts + end(SITE_LOOK_RUN) * 1000 - Date.now() - 150));
}

/* ---------- scenarios ---------- */

/**
 * Puts a website in a status, with the jobs that status implies (for tests; a stage under way holds half way, so a screen can be
 * looked at, until it is stopped; `play`: it starts now and runs to the end, a build `from` that many seconds into its run; `at`: a
 * build held that many seconds into its run; `changes`: Atelier Tejo has had its change). Its brief stays approved unless DRAFTING.
 *
 * `interview` (DRAFTING, a website of the seed): its interview in plan mode (docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md §3), where
 * it says (site/plan-mode.ts `siteInterviewAt`): Studio reading its description (`reading`: the read itself is started by the route, batch-runs.ts
 * `batchScenario`), its first round waiting with what Studio understood in the brief (`asking`), the round answered and the interview done (`done`), or the read
 * stopped with what it had written (`stalled`). Without it DRAFTING is the older interview (one question a turn) partway, or whole with `finished`.
 */
export function setSiteScenario(slug: string, status: ProjectStatus, { play = false, from = 0, changes = false, at, noForms = false, rekey = false, longNames = false, finished = false, interview, oneRun = false, prepared = false, stack = false }: { play?: boolean; from?: number; changes?: boolean; at?: number; noForms?: boolean; rekey?: boolean; longNames?: boolean; finished?: boolean; interview?: 'reading' | 'asking' | 'done' | 'stalled'; oneRun?: boolean; prepared?: boolean; stack?: boolean } = {}): Project | string {
  const s = sdb();
  const row = siteRow(slug), fixture = SITES.find((f) => f.slug === slug);
  const versions = s.briefs[slug];
  if (!row || !versions) return 'No such website';
  // a fixture starts from its own brief, plan and look: what an earlier scenario changed on the way does not stay
  if (fixture) {
    const was = versions[versions.length - 1];
    // DRAFTING reads like the interview partway where the fixture has one; `finished` (and any other status) is the whole of it
    const start = status === 'DRAFTING' && !finished && fixture.mid ? fixture.mid() : fixture;
    versions.splice(0, versions.length, { version: 1, data: structuredClone(start.brief), coverage: siteCoverage(start.brief).total, approvedAt: was.approvedAt, createdAt: was.createdAt });
    s.assets[slug] = structuredClone(start.brief.assets);
    for (const k of Object.keys(s.uploads)) if (k.startsWith(`${slug}/`)) delete s.uploads[k];   // what was uploaded in an earlier scenario goes with it
    delete s.assetSeq[slug];
    const t = Date.now() - fixture.ageH * H;
    s.messages[slug] = messagesOf(slug, start.transcript, (i) => t + i * 90_000);
    s.outbox[slug] = slug === 'ateliertejo' ? TEJO_OUTBOX.map((m, i) => outboxMessage(slug, m.form, m.fields, Date.now() - m.agoMin * 60_000, m.delivered, i)) : [];
    // the interview in plan mode, where the scenario says: its brief and its conversation (each time new messages: a draft of the round a page kept is for the round it was made on)
    if (status === 'DRAFTING' && interview) {
      const { brief, talk } = siteInterviewAt(slug, fixture.name, interview);
      versions[0].data = { ...structuredClone(brief), assets: [] };
      versions[0].coverage = siteCoverage(brief).total;
      s.assets[slug] = [];
      const id = (i: number) => `msg_${slug}_${Date.now().toString(36)}_${i}`, ids = talk.map((_, i) => id(i));
      s.messages[slug] = talk.map((l, i) => ({
        id: ids[i], role: l.role, text: l.text, dimension: null, suggestions: [], label: null, about: null, effects: null, createdAt: iso(t + i * 90_000),
        ...(l.form ? { form: l.form.kind === 'answers' ? { ...l.form, questionsId: ids[i - 1] } : l.form } : {}),
      }));
      row.name = brief.site.name || row.name; row.oneLiner = brief.site.oneLiner || row.oneLiner;
    }
  }
  const brief = versions[versions.length - 1];
  if (noForms) brief.data.contact.forms = [];
  let plan = fixture?.plan ?? s.plans[slug] ?? draftPlan(brief.data);
  const look = fixture?.look ?? s.looks[slug] ?? draftLook(brief.data);
  // a website with no forms: none to collect, and no section that holds one
  if (noForms) plan = { ...plan, forms: [], pages: plan.pages.map((p) => ({ ...p, sections: p.sections.filter((x) => !x.copy.form) })) };
  // the planner may key a page as it likes, and keeps its address: the second page is `pressKit` at /press-kit in the plan, while the
  // brief still has it under its own key
  if (rekey && plan.pages[1]) {
    plan = structuredClone(plan);
    const was = plan.pages[1].key, link = (l: { page?: string }) => { if (l.page === was) l.page = 'pressKit'; };
    Object.assign(plan.pages[1], { key: 'pressKit', title: 'Press kit', path: '/press-kit' });
    plan.nav.links.forEach(link); if (plan.nav.cta) link(plan.nav.cta); plan.footer.columns.forEach((c) => c.links.forEach(link));
    if (brief.data.pages[1]) Object.assign(brief.data.pages[1], { title: 'Press kit', path: '/press-kit' });
  }
  // names that do not fit a node: a page and a form
  if (longNames) {
    plan = structuredClone(plan);
    const at = Math.min(2, plan.pages.length - 1), page = `${plan.pages[at].title} accounts, trade pricing and delivery terms for independent cafés and restaurants across the south west`;
    plan.pages[at].title = page;
    if (brief.data.pages[at]) brief.data.pages[at].title = page;
    if (plan.forms[0]) { const f = `${plan.forms[0].title} for independent cafés, restaurants and hotels in the south west`; plan.forms[0].title = f; if (brief.data.contact.forms[0]) brief.data.contact.forms[0].title = f; }
  }
  const now = Date.now(), port = s.jobs.find((j) => j.slug === slug)?.port ?? 5200 + s.rows.length * 2;
  s.jobs = s.jobs.filter((j) => j.slug !== slug);
  row.archived = status === 'ARCHIVED';
  row.awake = status !== 'STOPPED';
  row.updatedAt = iso(now);
  brief.approvedAt = status === 'DRAFTING' ? null : brief.approvedAt ?? iso(now - 26 * H);
  s.plans[slug] = status === 'DRAFTING' ? null : plan;
  s.looks[slug] = status === 'DRAFTING' ? null : look;
  const add = (kind: JobRow['kind'], script: Scripted[], agoH: number, extra: Partial<JobRow> = {}) => {
    const number = s.jobs.filter((j) => j.slug === slug).length + 1;
    s.jobs.push({ id: `job_${slug}_${number}`, number, slug, kind, briefVersion: brief.version, script, startedAt: now - agoH * H, port, ...extra });
  };
  const held = (script: Scripted[], k: number): Partial<JobRow> => ({ hold: end(script) * k, startedAt: now - end(script) * k * 1000 });
  const planned = () => add('SPEC', planRun(plan, look, firstPlan(slug)), 26, { approvedAt: iso(now - 25 * H) });
  const failAt = Math.min(1, plan.pages.length - 1);
  switch (status) {
    case 'SPECCING': { const r = planRun(plan, look, firstPlan(slug)); add('SPEC', r, 0, play ? {} : held(r, 0.6)); break; }
    case 'SPEC_READY': add('SPEC', planRun(plan, look, firstPlan(slug)), 1); break;
    case 'SPEC_FAILED': add('SPEC', planRun(plan, look, { ...firstPlan(slug), fail: true }), 1); break;
    case 'BUILDING': {
      if (oneRun) {
        // the one run as Approve starts it now (`approveSiteBrief`): its Plan, approved at its start (the site map made before Approve with `prepared`), the Build beside it
        // (`ref`), its writers a section each, spread over the pages (`stack`: all on the first page that has work, the way the board used to pile them up)
        const p = planRun(plan, look, prepared ? { prepared: true } : firstPlan(slug));
        const after = Math.max(0, ...p.filter(([, e]) => e.type === 'site.plan').map(([o]) => o)) + 1;
        const b = buildRun(slug, plan, port, { pool: stack ? { lead: 12, perPage: 12 } : {} }).map(([o, e]): Scripted => [o + after, e]);
        const shift = play ? from : at ?? end(b) * 0.4;
        const timing = (k: number): Partial<JobRow> => (play ? { startedAt: now - shift * 1000 + k } : { hold: shift, startedAt: now - shift * 1000 + k });
        add('SPEC', p, 0, { ...timing(0), approvedAt: iso(now - shift * 1000) });
        add('BUILD', b, 0, { ...timing(0), ref: s.jobs[s.jobs.length - 1].id });
        if (prepared) brief.data = { ...brief.data, prepared: { ...preparedFor(slug, brief.data, 'job_prep'), look } };
        break;
      }
      planned(); const b = buildRun(slug, plan, port); add('BUILD', b, 0, play ? { startedAt: now - from * 1000 } : at != null ? { hold: at, startedAt: now - at * 1000 } : held(b, 0.4)); break;
    }
    case 'FAILED': {   // `play`: the build is still going and fails a few seconds from now, while you watch
      planned();
      const b = buildRun(slug, plan, port, { fail: failAt });
      add('BUILD', b, play ? 0 : 24, play ? { startedAt: now - Math.max(0, end(b) - 6) * 1000 } : {});
      break;
    }
    case 'LIVE': case 'STOPPED': case 'ARCHIVED': planned(); add('BUILD', buildRun(slug, plan, port), 24); break;
  }
  if (changes && slug === 'ateliertejo' && (status === 'LIVE' || status === 'STOPPED')) {
    add('CHANGE', changeRun(TEJO_FOOTER.prompt, TEJO_FOOTER.page, { made: TEJO_FOOTER.made }), 5, { prompt: TEJO_FOOTER.prompt, pagePath: '/' });
  }
  return siteProjectView(row);
}

/* ---------- changes ---------- */

export function requestSiteChange(slug: string, prompt: string, pagePath?: string | null, target?: Target, notes: Note[] = []): Job | string {
  if (!siteJobsFor(slug).some((j) => j.kind === 'BUILD' && j.status === 'PASSED')) return 'Build the site before asking for changes';
  if (busy(slug)) return 'Something is already running for this site';
  const plan = sdb().plans[slug]!;
  const page = plan.pages.find((p) => p.path === (pagePath ?? '/')) ?? plan.pages[0];
  return queue(slug, 'CHANGE', changeRun(prompt || notes.map((n) => n.text).join('. '), { key: page.key, title: page.title, path: page.path }), { prompt, pagePath: pagePath ?? null, target, ...(notes.length ? { notes } : {}) });
}

export function undoSiteChange(slug: string, id: string): Job | string {
  const change = sdb().jobs.find((j) => j.id === id && j.slug === slug && j.kind === 'CHANGE');
  if (!change) return 'No such change';
  if (busy(slug)) return 'Something is already running for this site';
  const plan = sdb().plans[slug]!;
  const page = plan.pages.find((p) => p.path === (change.pagePath ?? '/')) ?? plan.pages[0];
  return queue(slug, 'CHANGE', changeRun('', { key: page.key, title: page.title, path: page.path }, { undo: true }), { prompt: `Undo: ${change.prompt ?? 'the change'}`, ref: change.id });
}

/* ---------- interview ---------- */

export function siteMessages(slug: string) { return sdb().messages[slug] ?? null; }

export function addSiteMessage(slug: string, m: Omit<Message, 'id' | 'createdAt' | 'effects'> & { effects?: AnswerEffects | null }): Message {
  const msg: Message = { effects: null, ...m, id: `msg_${slug}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, createdAt: iso(Date.now()) };
  (sdb().messages[slug] ??= []).push(msg);
  touch(slug);
  return msg;
}

/* ---------- uploads ---------- */

/** Why a website's image can't go (its sentence), or null: a plan section's media, or the look's logo (the API's `siteUse`). */
export function assetUse(slug: string, a: SiteAsset): string | null {
  const usedOn = sdb().plans[slug]?.pages.find((pg) => pg.sections.some((sec) => sec.media.includes(`asset:${a.key}`)));
  if (usedOn) return `That image is used on ${usedOn.title}. Ask for it to be replaced first.`;
  return sdb().looks[slug]?.logo.asset === a.key ? 'That image is the site’s logo. Ask for another look or upload a new logo first.' : null;
}

export function assetFile(slug: string, key: string): { mime: string; bytes: Uint8Array } | { redirect: string } | null {
  const up = sdb().uploads[`${slug}/${key}`];
  if (up) return up;
  const stand = ASSET_STAND_INS[`${slug}/${key}`] ?? sdb().standIns[`${slug}/${key}`];
  if (stand) return { redirect: stand };
  if (key === 'logo' && sdb().logos[slug]) return { mime: 'image/svg+xml', bytes: new TextEncoder().encode(sdb().logos[slug]) };
  if (key === 'logo' && slug === 'ateliertejo') {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="64" viewBox="0 0 320 64"><rect width="320" height="64" fill="none"/><text x="0" y="44" font-family="Georgia, serif" font-size="38" letter-spacing="2" fill="#1D1B18">atelier <tspan fill="#A4462A">tejo</tspan></text></svg>';
    return { mime: 'image/svg+xml', bytes: new TextEncoder().encode(svg) };
  }
  return null;
}

/* ---------- outbox, preview ---------- */

export const outbox = (slug: string) => [...(sdb().outbox[slug] ?? [])].sort((a, b) => b.at.localeCompare(a.at));

/** A message sent through a form on the previewed site lands here, like the real site's .outbox/. */
export function receive(slug: string, formKey: string, values: Record<string, string>) {
  const msg = outboxMessage(slug, formKey, values, Date.now(), 'outbox', 0);
  (sdb().outbox[slug] ??= []).push(msg);
  return msg;
}

export function wakeSite(slug: string) { const r = siteRow(slug); if (r) { r.awake = true; r.idle = false; } return getSite(slug); }

/** The sites whose previews are up (Settings' list, with the apps'). */
export function siteContainers(): Container[] {
  return sdb().rows.flatMap((r) => {
    const built = siteJobsFor(r.slug).find((j) => j.kind === 'BUILD' && j.status === 'PASSED' && j.webPort);
    return built && r.awake ? [{
      id: `ctr_${r.slug}`, projectSlug: r.slug, projectName: r.name, webPort: built.webPort!, apiPort: built.webPort! + 1,
      startedAt: startedAs(r.upFor, built.endedAt ?? r.updatedAt, sdb().seededAt), state: r.idle ? 'idle' as const : 'running' as const,
    }] : [];
  });
}

/** Puts a site's preview up and running, or up and idle (for tests; `_scenario` with `idle` and no status). */
export function setSiteIdle(slug: string, idle: boolean): Project | string {
  const r = siteRow(slug);
  if (!r) return 'No such site';
  r.awake = true;
  r.idle = idle;
  return siteProjectView(r);
}
export const sitePlan = (slug: string) => sdb().plans[slug] ?? null;
export const siteLook = (slug: string) => sdb().looks[slug] ?? null;
export const siteBrief = (slug: string) => latest(slug)?.data ?? null;
