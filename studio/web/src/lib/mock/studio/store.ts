/**
 * In-memory state behind the mock routes (one copy per dev server, kept on globalThis so hot reload
 * doesn't reset it). Job progress is derived from the wall clock against a recorded script.
 */
import { applyPatch, briefSchema, coverage, emptyBrief, interviewStateOf, type Brief, type BriefPatch, type JobEvent, type StoredJobEvent } from 'studio-shared';
import { openingTurn } from './interviewer';
import { ACCENTS, BRIEFS, TRANSCRIPTS } from './fixtures';
import { DOCS, failingRun, passingRun, scriptLength, type Scripted } from './job-scripts';
import type { BriefVersion, Container, Job, Message, Project, ProjectStatus, Settings } from './schemas';

type ProjectRow = { id: string; slug: string; name: string; oneLiner: string | null; archived: boolean; createdAt: string; updatedAt: string; previewAwake: boolean };
type JobRow = { id: string; number: number; slug: string; briefVersion: number; script: Scripted[]; startedAt: number; cancelledAt?: number; port: number };
type State = {
  projects: ProjectRow[];
  messages: Record<string, Message[]>;
  briefs: Record<string, BriefVersion[]>;
  jobs: JobRow[];
  settings: Settings;
  seq: number;
};

const H = 3600_000;
const iso = (t: number) => new Date(t).toISOString();

function seed(): State {
  const now = Date.now();
  const s: State = { projects: [], messages: {}, briefs: {}, jobs: [], seq: 1, settings: {
    apiKeyPresent: true,
    auth: 'subscription',
    limits: { turns: 120, costUsd: 12, minutes: 45, gateRounds: 3 },
    concurrency: 2,
    review: false,
    image: { tag: 'codecraft-builder:7f3c2e1', builtAt: iso(now - 26 * H) },
  } };
  const add = (slug: string, name: string, ageH: number, opts: { archived?: boolean } = {}) => {
    const brief = BRIEFS[slug];
    s.projects.push({ id: `prj_${slug}`, slug, name, oneLiner: brief.app.oneLiner || null, archived: !!opts.archived, createdAt: iso(now - ageH * H), updatedAt: iso(now - Math.min(ageH, 3) * H / 3), previewAwake: true });
    s.messages[slug] = (TRANSCRIPTS[slug] ?? []).map(([role, text, dimension, suggestions], i, all) => ({
      id: `msg_${slug}_${i}`, role, text, dimension: dimension ?? null, suggestions: suggestions ?? [], createdAt: iso(now - ageH * H + (i - all.length) * 90_000 + ageH * H * 0.5),
    }));
  };
  add('harbour-clinics', 'Harbour Clinics', 30);
  add('fieldnote', 'Fieldnote', 2);
  add('tidemark', 'Tidemark', 72);
  add('copperleaf-lettings', 'Copperleaf Lettings', 20);
  add('northwind-kitchen', 'Northwind Kitchen', 50);
  add('brightside-tutors', 'Brightside Tutors', 400, { archived: true });

  const version = (slug: string, v: number, approvedAgoH: number | null, data = BRIEFS[slug]): BriefVersion => ({
    version: v, data, coverage: coverage(data).total, approvedAt: approvedAgoH === null ? null : iso(now - approvedAgoH * H), createdAt: iso(now - (approvedAgoH ?? 1) * H - H),
  });
  s.briefs.tidemark = [version('tidemark', 1, 70, { ...BRIEFS.tidemark, design: { ...BRIEFS.tidemark.design, density: 'comfortable' } }), version('tidemark', 2, 26)];
  s.briefs['harbour-clinics'] = [version('harbour-clinics', 1, 0.05)];
  s.briefs['copperleaf-lettings'] = [version('copperleaf-lettings', 1, 1)];
  s.briefs['northwind-kitchen'] = [version('northwind-kitchen', 1, 22)];
  s.briefs.fieldnote = [version('fieldnote', 1, null)];
  s.briefs['brightside-tutors'] = [version('brightside-tutors', 1, null)];

  const job = (slug: string, number: number, briefVersion: number, script: Scripted[], startedAgoS: number, port: number) =>
    s.jobs.push({ id: `job_${slug}_${number}`, number, slug, briefVersion, script, startedAt: now - startedAgoS * 1000, port });
  job('tidemark', 1, 1, passingRun('tidemark', DOCS, 4700, BRIEFS.tidemark, true), 69 * 3600, 4700);
  job('tidemark', 2, 2, passingRun('tidemark', DOCS, 4700, BRIEFS.tidemark, true), 25 * 3600, 4700);
  job('northwind-kitchen', 1, 1, failingRun('northwind-kitchen'), 21 * 3600, 5012);
  job('harbour-clinics', 1, 1, passingRun('harbour-clinics', DOCS, 5020, BRIEFS['harbour-clinics']), 12, 5020);
  return s;
}

const g = globalThis as unknown as { __studioMock?: State & { rev?: number } };

/** Runs recorded before builds were marked simulated: only Tidemark has a real app behind it. */
function relabel(s: State & { rev?: number }) {
  if (s.rev === 2) return s;
  for (const j of s.jobs) {
    if (j.slug === 'tidemark') continue;
    j.script = j.script.map(([o, e]): Scripted => {
      if (e.type === 'done' && e.ok && e.webPort) {
        return [o, { type: 'done', ok: true, simulated: true, summary: `Simulated build. ${e.summary.replace('All gates green. ', '')} No app was generated: the Builder isn’t connected yet.`, gaps: [] }];
      }
      if (e.type === 'note' && /^Web on :/.test(e.text)) return [o, { type: 'note', text: 'Rehearsal: the Builder isn’t connected yet, so nothing is started' }];
      return [o, e];
    });
  }
  s.rev = 2;
  return s;
}
export const db = (): State => relabel((g.__studioMock ??= seed()));

/* ---------- jobs ---------- */

function emitted(j: JobRow, at = Date.now()): StoredJobEvent[] {
  const until = j.cancelledAt ?? at;
  const out: StoredJobEvent[] = j.script.filter(([o]) => j.startedAt + o * 1000 <= until).map(([o, e], i) => ({ ...e, seq: i + 1, at: iso(j.startedAt + o * 1000) }));
  if (j.cancelledAt) {
    out.push({ type: 'error', message: 'Cancelled by you', phase: 'done', seq: out.length + 1, at: iso(j.cancelledAt) });
    out.push({ type: 'done', ok: false, summary: 'Cancelled before it finished.', gaps: [], seq: out.length + 1, at: iso(j.cancelledAt) });
  }
  return out;
}

export function jobView(j: JobRow): Job {
  const ev = emitted(j);
  const done = ev.find((e) => e.type === 'done') as Extract<JobEvent, { type: 'done' }> | undefined;
  const usage = [...ev].reverse().find((e) => e.type === 'usage') as Extract<JobEvent, { type: 'usage' }> | undefined;
  const phase = [...ev].reverse().find((e) => e.type === 'phase') as Extract<JobEvent, { type: 'phase' }> | undefined;
  const status = j.cancelledAt ? 'CANCELLED' : done ? (done.ok ? 'PASSED' : 'FAILED') : 'RUNNING';
  const err = ev.find((e) => e.type === 'error') as Extract<JobEvent, { type: 'error' }> | undefined;
  const end = j.cancelledAt ?? (done ? j.startedAt + scriptLength(j.script) * 1000 : null);
  return {
    id: j.id, number: j.number, projectSlug: j.slug, briefVersion: j.briefVersion, status, phase: phase?.phase ?? 'queued', kind: 'BUILD',
    costUsd: usage?.costUsd ?? 0, turns: usage?.turns ?? 0, billing: 'api-key',
    webPort: done?.ok && done.webPort ? j.port : null, apiPort: done?.ok && done.webPort ? j.port + 1 : null,
    error: err?.message ?? null, startedAt: iso(j.startedAt), endedAt: end ? iso(end) : null, createdAt: iso(j.startedAt - 4000),
  };
}

export const jobEvents = (id: string) => {
  const j = db().jobs.find((x) => x.id === id);
  return j ? { job: j, events: emitted(j), scriptEnd: j.startedAt + scriptLength(j.script) * 1000 } : null;
};
export const jobsFor = (slug: string) => db().jobs.filter((j) => j.slug === slug).sort((a, b) => b.number - a.number).map(jobView);
export const findJob = (id: string) => db().jobs.find((j) => j.id === id);

export function startJob(slug: string): Job {
  const s = db();
  const brief = latestBrief(slug)!;
  const number = (s.jobs.filter((j) => j.slug === slug).reduce((m, j) => Math.max(m, j.number), 0)) + 1;
  const port = 5000 + ((s.seq++ * 2) % 900);
  const row: JobRow = { id: `job_${slug}_${number}_${Date.now().toString(36)}`, number, slug, briefVersion: brief.version, script: passingRun(slug, DOCS, port, brief.data), startedAt: Date.now() + 2500, port };
  s.jobs.push(row);
  touch(slug);
  return jobView(row);
}

export function cancelJob(id: string) {
  const j = findJob(id);
  if (j && jobView(j).status === 'RUNNING') j.cancelledAt = Date.now();
  return j ? jobView(j) : null;
}

/* ---------- projects, briefs, messages ---------- */

export const latestBrief = (slug: string) => db().briefs[slug]?.[db().briefs[slug].length - 1];
const touch = (slug: string) => { const p = db().projects.find((x) => x.slug === slug); if (p) p.updatedAt = iso(Date.now()); };

export function projectView(p: ProjectRow): Project {
  const jobs = jobsFor(p.slug);
  const last = jobs[0];
  const brief = latestBrief(p.slug);
  const status: ProjectStatus = p.archived ? 'ARCHIVED'
    : last?.status === 'RUNNING' ? 'BUILDING'
    : last?.status === 'PASSED' && last.webPort && last.briefVersion === brief?.version ? 'LIVE'
    : last?.status === 'FAILED' && last.briefVersion === brief?.version ? 'FAILED'
    : brief?.approvedAt ? 'READY' : 'DRAFTING';
  const passed = jobs.find((j) => j.status === 'PASSED' && j.webPort);
  return {
    id: p.id, slug: p.slug, name: p.name, oneLiner: p.oneLiner, status, kind: 'APP',
    coverage: brief?.coverage ?? 0, briefVersion: brief?.version ?? 1,
    lastBuild: last ? { number: last.number, status: last.status, endedAt: last.endedAt } : null,
    preview: passed?.webPort ? {
      webUrl: `http://localhost:${passed.webPort}`, awake: p.previewAwake,
      logins: p.slug === 'tidemark' ? [
        { label: 'Admin', email: 'admin@tidemark.dev', password: 'tidemark123' },
        { label: 'Engineer', email: 'maya@tidemark.dev', password: 'tidemark123' },
        { label: 'QA', email: 'omar@tidemark.dev', password: 'tidemark123' },
      ] : [],
    } : null,
    accent: ACCENTS[p.slug] ?? '#7A2E2E', createdAt: p.createdAt, updatedAt: p.updatedAt,
    interview: interviewStateOf(db().messages[p.slug] ?? [], false),
    interviewError: null,
    // the prototype has no Spec stage: a built project counts as having an approved spec
    briefReady: true, briefApproved: !!brief?.approvedAt, specApproved: !!last,
  };
}

export const listProjects = () => db().projects.map(projectView).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
export const getProject = (slug: string) => { const p = db().projects.find((x) => x.slug === slug); return p ? projectView(p) : null; };
export const projectRow = (slug: string) => db().projects.find((x) => x.slug === slug);

export function createProject(line: string): Project {
  const s = db();
  const name = line.split(/[.,—–:-]/)[0].replace(/^(an?|the)\s+/i, '').trim().split(/\s+/).slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Untitled';
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';
  while (s.projects.some((p) => p.slug === slug)) slug += '-2';
  const now = Date.now();
  const brief = emptyBrief();
  brief.app.name = name; brief.app.slug = slug; brief.app.oneLiner = line.trim().slice(0, 300);
  s.projects.push({ id: `prj_${slug}`, slug, name, oneLiner: line.trim().slice(0, 300), archived: false, createdAt: iso(now), updatedAt: iso(now), previewAwake: false });
  // the description is read once: the brief filled with defaults, then one form (or none)
  const opened = openingTurn(brief, line, applyPatch);
  s.briefs[slug] = [{ version: 1, data: opened.brief, coverage: coverage(opened.brief).total, approvedAt: null, createdAt: iso(now) }];
  s.messages[slug] = [
    { id: `msg_${slug}_0`, role: 'PERSON', text: line.trim(), dimension: null, suggestions: [], createdAt: iso(now) },
    opened.questions.length
      ? { id: `msg_${slug}_1`, role: 'STUDIO', text: 'Two things only you can decide.', dimension: opened.questions[0].dimension, suggestions: [], createdAt: iso(now + 800), form: { kind: 'questions', batch: 1, intro: 'Two things only you can decide.', recap: 'A team tool from a short description: before I write the brief, two things only you can decide.', questions: opened.questions } }
      : { id: `msg_${slug}_1`, role: 'STUDIO', text: 'The brief is written.', dimension: null, suggestions: [], createdAt: iso(now + 800), form: { kind: 'done', summary: opened.brief.app.oneLiner, decided: ['No alerts or reports: nothing in the description needs them'] } },
  ];
  return projectView(s.projects[s.projects.length - 1]);
}

/** Edit the working Brief: the latest version while unapproved, or a new version after approval. */
export function patchBrief(slug: string, patches: BriefPatch[] | { data: Brief }): BriefVersion {
  const s = db();
  const versions = s.briefs[slug];
  let cur = versions[versions.length - 1];
  if (cur.approvedAt) {
    cur = { ...structuredClone(cur), version: cur.version + 1, approvedAt: null, createdAt: iso(Date.now()) };
    versions.push(cur);
  }
  cur.data = Array.isArray(patches) ? patches.reduce(applyPatch, cur.data) : briefSchema.parse(patches.data);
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

export function addMessage(slug: string, m: Omit<Message, 'id' | 'createdAt'>): Message {
  const msg: Message = { ...m, id: `msg_${slug}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, createdAt: iso(Date.now()) };
  (db().messages[slug] ??= []).push(msg);
  touch(slug);
  return msg;
}

export function containers(): Container[] {
  return listProjects().filter((p) => p.preview).map((p) => ({
    id: `ctr_${p.slug}`, projectSlug: p.slug, projectName: p.name,
    webPort: Number(p.preview!.webUrl.split(':').pop()), apiPort: Number(p.preview!.webUrl.split(':').pop()) + 1,
    startedAt: p.lastBuild?.endedAt ?? p.updatedAt, state: p.preview!.awake ? 'running' : 'idle',
  }));
}
