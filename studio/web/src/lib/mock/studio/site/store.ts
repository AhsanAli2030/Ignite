/**
 * In-memory state behind the website mock routes (kept on globalThis so hot reload doesn't reset it). A website
 * project is a Project with kind SITE: its brief is a site Brief, its SPEC job is the Plan, its BUILD job builds
 * the site, its CHANGE jobs edit it. Job progress is derived from the clock against a recorded script.
 */
import {
  applySitePatch, emptySiteBrief, isBlocked, siteBriefSchema, siteCoverage, siteLint, SITE_APPROVE_AT,
  type BriefPatch, type JobEvent, type SiteAsset, type SiteBrief, type SiteLook, type SitePlan, type StoredJobEvent,
} from 'studio-shared';
import type { Job, Message, Project, ProjectStatus } from '../schemas';
import type { Scripted } from '../job-scripts';
import { ASSET_STAND_INS, SITES, TEJO_OUTBOX } from './fixtures';
import type { OutboxMessage, SiteBriefVersion, SiteView } from './schemas';
import { buildRun, changeRun, planRun } from './scripts';

type Row = { id: string; slug: string; name: string; oneLiner: string | null; archived: boolean; createdAt: string; updatedAt: string; awake: boolean; accent: string };
type JobRow = {
  id: string; number: number; slug: string; kind: 'SPEC' | 'BUILD' | 'CHANGE'; briefVersion: number; script: Scripted[];
  startedAt: number; cancelledAt?: number; port: number; prompt?: string | null; ref?: string | null; pagePath?: string | null; approvedAt?: string | null;
};
type Upload = { mime: string; bytes: Uint8Array };
type State = {
  rows: Row[]; messages: Record<string, Message[]>; briefs: Record<string, SiteBriefVersion[]>;
  plans: Record<string, SitePlan | null>; looks: Record<string, SiteLook | null>;
  jobs: JobRow[]; outbox: Record<string, OutboxMessage[]>; uploads: Record<string, Upload>; seq: number;
  /** Uploads belong to the project, not to a brief version: adding one never unapproves the brief. */
  assets: Record<string, SiteAsset[]>;
};

const H = 3600_000;
const iso = (t: number) => new Date(t).toISOString();
const end = (s: Scripted[]) => s.reduce((m, [o]) => Math.max(m, o), 0);

function seed(): State {
  const now = Date.now();
  const s: State = { rows: [], messages: {}, briefs: {}, plans: {}, looks: {}, jobs: [], outbox: {}, uploads: {}, seq: 1, assets: {} };
  for (const f of SITES) {
    const created = now - f.ageH * H;
    s.rows.push({ id: `prj_${f.slug}`, slug: f.slug, name: f.name, oneLiner: f.brief.site.oneLiner, archived: false, createdAt: iso(created), updatedAt: iso(now - Math.min(f.ageH, 2) * H / 4), awake: true, accent: f.accent });
    s.messages[f.slug] = f.transcript.map(([role, text, dimension, suggestions], i) => ({
      id: `msg_${f.slug}_${i}`, role, text, dimension: dimension ?? null, suggestions: suggestions ?? [], createdAt: iso(created + i * 90_000),
    }));
    const approved = f.stage !== 'drafting';
    s.assets[f.slug] = f.brief.assets;
    s.briefs[f.slug] = [{ version: 1, data: f.brief, coverage: siteCoverage(f.brief).total, approvedAt: approved ? iso(created + 30 * 60_000) : null, createdAt: iso(created) }];
    s.plans[f.slug] = f.stage === 'drafting' ? null : f.plan;
    s.looks[f.slug] = f.stage === 'drafting' ? null : f.look;
    const port = 5200 + s.rows.length * 2;
    if (f.plan && f.look && f.stage !== 'drafting') {
      s.jobs.push({ id: `job_${f.slug}_1`, number: 1, slug: f.slug, kind: 'SPEC', briefVersion: 1, script: planRun(f.plan, f.look), startedAt: created + 31 * 60_000, port, approvedAt: f.stage === 'plan-ready' ? null : iso(created + 50 * 60_000) });
    }
    if (f.plan && f.stage === 'live') s.jobs.push({ id: `job_${f.slug}_2`, number: 2, slug: f.slug, kind: 'BUILD', briefVersion: 1, script: buildRun(f.slug, f.plan, port), startedAt: created + 52 * 60_000, port });
    // a build that is under way when the prototype opens (it restarts when it has been over for a while)
    if (f.plan && f.stage === 'building') s.jobs.push({ id: `job_${f.slug}_2`, number: 2, slug: f.slug, kind: 'BUILD', briefVersion: 1, script: buildRun(f.slug, f.plan, port), startedAt: now - 20_000, port });
  }
  // Atelier Tejo: its Inbox, and one change already made in the preview
  s.outbox.ateliertejo = TEJO_OUTBOX.map((m, i) => outboxMessage('ateliertejo', m.form, m.fields, now - m.agoMin * 60_000, m.delivered, i));
  const tejo = SITES[0];
  s.jobs.push({ id: 'job_ateliertejo_3', number: 3, slug: 'ateliertejo', kind: 'CHANGE', briefVersion: 1, prompt: 'Make the footer darker, with the address on one line', pagePath: '/', script: changeRun('Make the footer darker, with the address on one line', { key: 'home', title: 'Home', path: '/' }), startedAt: now - 5 * H, port: 5202 });
  void tejo;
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
const REV = 3;
const g = globalThis as unknown as { __studioSiteMock?: State & { rev?: number } };
const db0 = () => (g.__studioSiteMock ?? ({ plans: {} } as unknown as State));
export const sdb = (): State => {
  if (g.__studioSiteMock?.rev !== REV) g.__studioSiteMock = Object.assign(seed(), { rev: REV });
  return keepBuilding(g.__studioSiteMock);
};

/** Lumen Weddings stays "building" for the prototype: its recorded build replays once it has been over a while. */
function keepBuilding(s: State): State {
  const j = s.jobs.find((x) => x.id === 'job_lumenweddings_2');
  if (j && !j.cancelledAt && Date.now() > j.startedAt + (end(j.script) + 120) * 1000) j.startedAt = Date.now() - 5_000;
  return s;
}

/* ---------- jobs ---------- */

function emitted(j: JobRow, at = Date.now()): StoredJobEvent[] {
  const until = j.cancelledAt ?? at;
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
    title: reply?.title ?? null, pagePath: j.pagePath ?? null,
    costUsd: usage?.costUsd ?? 0, turns: usage?.turns ?? 0, billing: 'subscription',
    webPort: passed ? j.port : null, apiPort: null,
    error: (ev.find((e) => e.type === 'error') as { message?: string } | undefined)?.message ?? null,
    startedAt: iso(j.startedAt), endedAt: finished ? iso(finished) : null, createdAt: iso(j.startedAt - 3000),
  };
}

export const isSite = (slug: string) => sdb().rows.some((r) => r.slug === slug);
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
  if (j && ['RUNNING', 'QUEUED'].includes(jobView(j).status)) j.cancelledAt = Date.now();
  return j ? jobView(j) : null;
}

export function retrySiteJob(id: string): Job | string {
  const j = siteJob(id);
  if (!j) return 'No such job';
  if (busy(j.slug)) return 'Something is already running for this site';
  return queue(j.slug, j.kind, j.script, { prompt: j.prompt, ref: j.ref, pagePath: j.pagePath });
}

/* ---------- projects ---------- */

/** The latest brief version, with the project's current uploads in it (they are not versioned). */
export const latest = (slug: string) => { const v = sdb().briefs[slug]; const cur = v?.[v.length - 1]; return cur && withAssets(slug, cur); };
const withAssets = (slug: string, v: SiteBriefVersion): SiteBriefVersion => {
  const data = { ...v.data, assets: sdb().assets[slug] ?? [] };
  return { ...v, data, coverage: siteCoverage(data).total };
};
const touch = (slug: string) => { const r = sdb().rows.find((x) => x.slug === slug); if (r) r.updatedAt = iso(Date.now()); };

/** Where previews of sites load from in the prototype (the mock renders the plan as a page). */
let origin = 'http://localhost:23200';
export const rememberOrigin = (url: string) => { try { origin = new URL(url).origin; } catch { /* keep */ } };
/** The origin the prototype's pages were last asked through (an app's mock preview loads from it, like a site's). */
export const previewOrigin = () => origin;

export function siteProjectView(r: Row): Project & { kind: 'SITE' } {
  const jobs = siteJobsFor(r.slug);
  const builds = jobs.filter((j) => j.kind === 'BUILD');
  const specs = jobs.filter((j) => j.kind === 'SPEC');
  const active = (j?: Job) => !!j && (j.status === 'RUNNING' || j.status === 'QUEUED');
  const brief = latest(r.slug);
  const newest = jobs.filter((j) => j.kind !== 'CHANGE')[0];
  const last = builds[0];
  const passed = builds.find((j) => j.status === 'PASSED');
  const lintItems = brief ? siteLint(brief.data) : [];
  const status: ProjectStatus = r.archived ? 'ARCHIVED'
    : builds.some(active) ? 'BUILDING'
    : specs.some(active) ? 'SPECCING'
    : newest?.kind === 'SPEC' && newest.briefVersion === brief?.version ? (newest.status === 'PASSED' ? 'SPEC_READY' : 'SPEC_FAILED')
    : last?.status === 'PASSED' ? (r.awake ? 'LIVE' : 'STOPPED')
    : last?.status === 'FAILED' ? 'FAILED'
    : brief?.approvedAt ? 'READY' : 'DRAFTING';
  const briefApproved = sdb().briefs[r.slug]?.some((b) => !!b.approvedAt) ?? false;
  return {
    id: r.id, slug: r.slug, name: r.name, oneLiner: r.oneLiner, status, kind: 'SITE',
    coverage: brief?.coverage ?? 0, briefVersion: brief?.version ?? 1,
    lastBuild: last ? { number: last.number, status: last.status, endedAt: last.endedAt } : null,
    preview: passed ? { webUrl: `${origin}/api/mock/studio/site-preview/${r.slug}`, awake: r.awake, logins: [] } : null,
    thumb: passed ? `/api/mock/studio/site-shot/${r.slug}?mode=desktop` : null,
    costUsd: jobs.reduce((n, j) => n + j.costUsd, 0) + 0.08 * (sdb().messages[r.slug]?.length ?? 0),
    changing: jobs.some((j) => j.kind === 'CHANGE' && active(j)),
    spec: specs[0] ? { jobId: specs[0].id, number: specs[0].number, status: specs[0].status, approvedAt: specs[0].approvedAt ?? null, editing: !!specs[0].prompt } : null,
    briefReady: briefApproved || (!!brief && brief.coverage >= SITE_APPROVE_AT && !isBlocked(lintItems)),
    briefApproved, specApproved: specs.some((j) => !!j.approvedAt) || builds.length > 0,
    accent: r.accent, createdAt: r.createdAt, updatedAt: r.updatedAt,
  };
}

export const listSites = () => sdb().rows.map(siteProjectView);
export const getSite = (slug: string) => { const r = sdb().rows.find((x) => x.slug === slug); return r ? siteProjectView(r) : null; };
export const siteRow = (slug: string) => sdb().rows.find((x) => x.slug === slug);

export function createSite(line: string, depth?: string): Project {
  const s = sdb();
  const name = line.split(/[.,—–:]/)[0].replace(/^(an?|the)\s+(website|site|portfolio)\s+(for|about)\s+/i, '').replace(/^(an?|the|my|our)\s+/i, '').trim().split(/\s+/).slice(0, 4).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Untitled site';
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 32) || 'site';
  while (s.rows.some((r) => r.slug === slug)) slug += '2';
  const now = Date.now();
  const brief = emptySiteBrief();
  brief.site.name = name; brief.site.slug = slug; brief.site.oneLiner = line.trim();
  if (depth === 'quick' || depth === 'standard' || depth === 'thorough') { brief.context.depth = depth; brief.context.depthLocked = true; }
  s.rows.push({ id: `prj_${slug}`, slug, name, oneLiner: line.trim(), archived: false, createdAt: iso(now), updatedAt: iso(now), awake: false, accent: '#5B6B4E' });
  s.briefs[slug] = [{ version: 1, data: brief, coverage: siteCoverage(brief).total, approvedAt: null, createdAt: iso(now) }];
  s.plans[slug] = null; s.looks[slug] = null;
  s.messages[slug] = [
    { id: `msg_${slug}_0`, role: 'PERSON', text: line.trim(), dimension: null, suggestions: [], createdAt: iso(now) },
    { id: `msg_${slug}_1`, role: 'STUDIO', text: 'Who is the site for first — the people you want to hear from — and what is the one thing they should do on it?', dimension: 'purpose', suggestions: ['Get in touch about a project', 'Book a visit', 'Buy something', 'Decide for me'], createdAt: iso(now + 800) },
  ];
  return siteProjectView(s.rows[s.rows.length - 1]);
}

/* ---------- brief ---------- */

export function siteBriefView(slug: string, version?: number) {
  const all = sdb().briefs[slug];
  const found = version ? all.find((v) => v.version === version) : all[all.length - 1];
  if (!found) return null;
  const cur = withAssets(slug, found);
  return { ...cur, detail: siteCoverage(cur.data), lint: siteLint(cur.data), versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: v.approvedAt, createdAt: v.createdAt })) };
}

export function patchSiteBrief(slug: string, change: BriefPatch[] | { data: SiteBrief }) {
  const versions = sdb().briefs[slug];
  let cur = versions[versions.length - 1];
  if (cur.approvedAt) {
    cur = { ...structuredClone(cur), version: cur.version + 1, approvedAt: null, createdAt: iso(Date.now()) };
    versions.push(cur);
  }
  // uploads are edited through the asset endpoints, never as part of the brief
  const kept = sdb().assets[slug] ?? [];
  const base = { ...cur.data, assets: kept };
  const next = Array.isArray(change) ? change.filter((p) => !p.path.startsWith('assets')).reduce(applySitePatch, base) : siteBriefSchema.parse({ ...change.data, assets: kept });
  cur.data = { ...next, assets: [] };
  cur.coverage = siteCoverage(next).total;
  const r = siteRow(slug);
  if (r) { r.name = cur.data.site.name || r.name; r.oneLiner = cur.data.site.oneLiner || r.oneLiner; }
  touch(slug);
  return siteBriefView(slug)!;
}

/** Approving the brief queues the Plan (a SPEC job). */
export function approveSiteBrief(slug: string): { brief: SiteBriefVersion; job: Job } | string {
  const cur = latest(slug)!;
  if (isBlocked(siteLint(cur.data))) return 'Resolve the blocking items in the brief first';
  if (cur.coverage < SITE_APPROVE_AT) return `The brief needs at least ${SITE_APPROVE_AT}% coverage before the site can be planned`;
  if (busy(slug)) return 'Something is already running for this site';
  const stored = sdb().briefs[slug][sdb().briefs[slug].length - 1];
  stored.approvedAt = cur.approvedAt = iso(Date.now());
  const plan = sdb().plans[slug] ?? draftPlan(cur.data);
  const look = sdb().looks[slug] ?? draftLook(cur.data);
  const job = queue(slug, 'SPEC', planRun(plan, look));
  sdb().plans[slug] = plan; sdb().looks[slug] = look;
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
    pages: (plan?.pages ?? []).map((p) => ({ id: p.key, path: p.path, title: p.title })),
    assets: (brief?.assets ?? []).map((a) => ({ ...a, url: `/api/mock/studio/projects/${slug}/site/assets/${a.key}` })),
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

export function editPlan(slug: string, prompt: string, lookOnly = false): Job | string {
  if (busy(slug)) return 'Something is already running for this site';
  const plan = sdb().plans[slug];
  const look = sdb().looks[slug];
  if (!plan || !look) return 'There is no plan to change yet';
  const next = lookOnly ? shiftLook(look) : look;
  sdb().looks[slug] = next;
  return queue(slug, 'SPEC', planRun(plan, next, { lookOnly, edit: lookOnly ? undefined : prompt }), { prompt });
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
  const pages = (b.pages.length ? b.pages : [{ key: 'home', title: 'Home', path: '/', purpose: '', sections: ['Hero', 'What we do', 'Get in touch'] }]).map((p) => ({
    key: p.key, path: p.path, title: p.title, seo: { title: `${p.title} — ${b.site.name}`, description: p.purpose },
    sections: (p.sections.length ? p.sections : ['Introduction']).map((intent, i) => ({
      id: `s${i + 1}`, kind: p.path === '/' && i === 0 ? 'hero' as const : KINDS[(i % (KINDS.length - 1)) + 1], intent, heading: intent.replace(/^(an?|the)\s+/i, '').replace(/^./, (c) => c.toUpperCase()),
      copy: { body: b.site.oneLiner }, media: i === 0 ? ['unsplash:1497366216548-37526070297c'] : [], motion: ['reveal' as const], samples: ['body'], composition: '', tone: 'canvas' as const,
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

/* ---------- changes ---------- */

export function requestSiteChange(slug: string, prompt: string, pagePath?: string | null): Job | string {
  if (!siteJobsFor(slug).some((j) => j.kind === 'BUILD' && j.status === 'PASSED')) return 'Build the site before asking for changes';
  if (busy(slug)) return 'Something is already running for this site';
  const plan = sdb().plans[slug]!;
  const page = plan.pages.find((p) => p.path === (pagePath ?? '/')) ?? plan.pages[0];
  return queue(slug, 'CHANGE', changeRun(prompt, { key: page.key, title: page.title, path: page.path }), { prompt, pagePath: pagePath ?? null });
}

export function undoSiteChange(slug: string, id: string): Job | string {
  const change = sdb().jobs.find((j) => j.id === id && j.slug === slug && j.kind === 'CHANGE');
  if (!change) return 'No such change';
  if (busy(slug)) return 'Something is already running for this site';
  const plan = sdb().plans[slug]!;
  const page = plan.pages.find((p) => p.path === (change.pagePath ?? '/')) ?? plan.pages[0];
  return queue(slug, 'CHANGE', changeRun('', { key: page.key, title: page.title, path: page.path }, true), { prompt: `Undo: ${change.prompt ?? 'the change'}`, ref: change.id });
}

/* ---------- interview ---------- */

export function siteMessages(slug: string) { return sdb().messages[slug] ?? null; }

export function addSiteMessage(slug: string, m: Omit<Message, 'id' | 'createdAt'>): Message {
  const msg: Message = { ...m, id: `msg_${slug}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, createdAt: iso(Date.now()) };
  (sdb().messages[slug] ??= []).push(msg);
  touch(slug);
  return msg;
}

/* ---------- uploads ---------- */

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg' };

export function addAsset(slug: string, file: { name: string; type: string; bytes: Uint8Array }, meta: { kind: 'logo' | 'photo'; label: string; alt: string }): SiteAsset | string {
  const ext = EXT[file.type];
  if (!ext) return 'Upload a PNG, JPG, WebP, AVIF or SVG image';
  if (file.bytes.length > 8 * 1024 * 1024) return 'That image is over 8 MB';
  if (ext === 'svg' && /<script|\son[a-z]+\s*=|javascript:/i.test(new TextDecoder().decode(file.bytes))) return 'That SVG contains scripts, so it can’t be used';
  const list = (sdb().assets[slug] ??= []);
  const key = meta.kind === 'logo' && !list.some((a) => a.key === 'logo') ? 'logo' : `photo${list.filter((a) => a.key.startsWith('photo')).length + 1}`;
  const asset: SiteAsset = { key, kind: meta.kind, label: meta.label || file.name.replace(/\.[^.]+$/, ''), alt: meta.alt, file: `${key}.${ext}` };
  sdb().uploads[`${slug}/${key}`] = { mime: file.type, bytes: file.bytes };
  list.push(asset);
  touch(slug);
  return asset;
}

export function patchAsset(slug: string, key: string, body: { label?: string; alt?: string; kind?: 'logo' | 'photo' }) {
  const list = sdb().assets[slug] ?? [];
  const i = list.findIndex((a) => a.key === key);
  if (i < 0) return null;
  list[i] = { ...list[i], ...body };
  touch(slug);
  return list[i];
}

export function removeAsset(slug: string, key: string) {
  const list = sdb().assets[slug] ?? [];
  if (!list.some((a) => a.key === key)) return false;
  sdb().assets[slug] = list.filter((a) => a.key !== key);
  delete sdb().uploads[`${slug}/${key}`];
  touch(slug);
  return true;
}

export function assetFile(slug: string, key: string): { mime: string; bytes: Uint8Array } | { redirect: string } | null {
  const up = sdb().uploads[`${slug}/${key}`];
  if (up) return up;
  const stand = ASSET_STAND_INS[`${slug}/${key}`];
  if (stand) return { redirect: stand };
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

export function wakeSite(slug: string) { const r = siteRow(slug); if (r) r.awake = true; return getSite(slug); }
export const sitePlan = (slug: string) => sdb().plans[slug] ?? null;
export const siteLook = (slug: string) => sdb().looks[slug] ?? null;
export const siteBrief = (slug: string) => latest(slug)?.data ?? null;
