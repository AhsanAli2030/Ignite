/**
 * STUDIO's data seam. Every screen reads through these hooks. They talk to the Nest API
 * (/apis/v1/studio, cookie sessions); NEXT_PUBLIC_STUDIO_MOCK=1 points them back at the in-process
 * mock routes under /api/mock/studio (the UI prototype), with no other change.
 */
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AnswersBody, Brief, BriefPatch, Coverage, DesignTokens, InterviewEvent, LintItem, LiveEvent, RawEntity, RawRole, RawWorkflow, ScreensPlan, SiteBrief, SiteCoverage, StoredJobEvent, Style } from 'studio-shared';
import type { BriefVersion, Container, Job, Message, Project, Settings, SpecNode } from '@/lib/mock/studio/schemas';
import type { OutboxMessage, SiteAssetView, SiteBriefVersion, SiteView } from '@/lib/mock/studio/site/schemas';
import { renewSession } from '@/lib/services/session';

export const MOCK = process.env.NEXT_PUBLIC_STUDIO_MOCK === '1';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3201';
const BASE = MOCK ? '/api/mock/studio' : `${API}/apis/v1/studio`;

/** An API path the browser loads directly (an <img src>, with the session cookie). */
export const apiUrl = (p: string) => `${API}/apis/v1${p}`;
/** An image the API names: an API path, or a full URL / a mock route as it is (the prototype serves its own). */
export const srcUrl = (p: string) => (/^https?:\/\//.test(p) || p.startsWith('/api/mock/') ? p : apiUrl(p));

/**
 * fetch with the session cookie. On a 401 the session is renewed (once, shared — see session.ts) and the
 * request sent again; only when the server says there is no session does the person go to sign in.
 */
async function authed(url: string, init: RequestInit = {}): Promise<Response> {
  const go = () => fetch(url, { ...init, credentials: 'include', cache: 'no-store' });
  const sentAt = Date.now();
  const res = await go();
  if (res.status !== 401 || MOCK) return res;
  const renewal = await renewSession(sentAt);
  if (renewal === 'renewed') return go();
  if (renewal === 'unreachable') throw new Error('Studio’s server isn’t answering — trying again in a moment.');
  localStorage.removeItem('auth-storage');
  window.location.href = '/login';
  return res;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await authed(`${BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string }).message ?? `Request failed (${res.status})`);
  return body as T;
}

export type BriefView = BriefVersion & {
  detail: Coverage;
  lint: LintItem[];
  versions: { version: number; coverage: number; approvedAt: string | null; createdAt: string }[];
};
export type SpecView = { tree: SpecNode[] | null; builds: { jobId: string; number: number; briefVersion: number; endedAt: string | null }[] };

export const keys = {
  projects: ['studio', 'projects'] as const,
  project: (slug: string) => ['studio', 'project', slug] as const,
  messages: (slug: string) => ['studio', 'messages', slug] as const,
  brief: (slug: string, v?: number) => ['studio', 'brief', slug, v ?? 'latest'] as const,
  jobs: (slug: string) => ['studio', 'jobs', slug] as const,
  job: (id: string) => ['studio', 'job', id] as const,
  spec: (slug: string) => ['studio', 'spec', slug] as const,
  specFile: (slug: string, path: string) => ['studio', 'spec-file', slug, path] as const,
  settings: ['studio', 'settings'] as const,
  containers: ['studio', 'containers'] as const,
  usage: (slug: string) => ['studio', 'usage', slug] as const,
  qa: (id: string) => ['studio', 'qa', id] as const,
};

/** The check of every page as every role that runs after a build is ready: what a person would trip over. */
export type JobQa = {
  status: 'none' | 'running' | 'done' | 'failed';
  /** While running: the main journeys first (complex apps), then every page. */
  step?: 'journeys' | 'pages';
  /** A complex app's main journeys played through its screens, after Ready. */
  journeys?: { passed?: number; failed?: number; failing?: string[]; error?: string; seconds?: number };
  visits?: number;
  seconds?: number;
  issues?: { level: 'error' | 'warn'; who: string; page: string; what: string }[];
  error?: string;
};
/** `endedAt`: when the build ended — a check not started yet a moment after is still coming. */
export const useJobQa = (id: string, enabled: boolean, endedAt: string | null) =>
  useQuery({
    queryKey: keys.qa(id),
    queryFn: () => call<JobQa>(`/jobs/${id}/qa`),
    enabled,
    refetchInterval: (q) => {
      const coming = !!endedAt && Date.now() - Date.parse(endedAt) < 90_000 && (!q.state.data || q.state.data.status === 'none');
      return q.state.data?.status === 'running' || coming ? 3000 : false;
    },
  });

export const useProjects = () => useQuery({ queryKey: keys.projects, queryFn: () => call<Project[]>('/projects'), refetchInterval: 5000 });
/** A project with a job running: its spend moves every few seconds (the header's Usage figure follows it). */
export const isWorking = (p?: Project) => !!p && (p.status === 'EXPLORING' || p.status === 'SPECCING' || p.status === 'BUILDING' || !!p.changing);
export const useProject = (slug: string) =>
  useQuery({
    queryKey: keys.project(slug),
    queryFn: () => call<Project>(`/projects/${slug}`),
    refetchInterval: (q) => (q.state.data?.thinking ? 1500 : isWorking(q.state.data) ? 2000 : 4000),
  });
export const useMessages = (slug: string, live = false) =>
  useQuery({ queryKey: keys.messages(slug), queryFn: () => call<Message[]>(`/projects/${slug}/messages`), refetchInterval: live ? 2000 : false });
export const useBrief = (slug: string, version?: number) =>
  useQuery({ queryKey: keys.brief(slug, version), queryFn: () => call<BriefView>(`/projects/${slug}/brief${version ? `?version=${version}` : ''}`) });
export const useJobs = (slug: string) => useQuery({ queryKey: keys.jobs(slug), queryFn: () => call<Job[]>(`/projects/${slug}/jobs`), refetchInterval: 3000 });
/** One job with what only its own view has (a stopped build's `resume`). `enabled`: false while there is none to read. */
export const useJob = (id: string, enabled = true) => useQuery({ queryKey: keys.job(id), queryFn: () => call<Job>(`/jobs/${id}`), enabled: enabled && !!id, refetchInterval: (q) => (q.state.data?.status === 'RUNNING' || q.state.data?.status === 'QUEUED' ? 2000 : false) });
export const useSpec = (slug: string) => useQuery({ queryKey: keys.spec(slug), queryFn: () => call<SpecView>(`/projects/${slug}/spec`) });
export const useSpecFile = (slug: string, path: string | null) =>
  useQuery({ queryKey: keys.specFile(slug, path ?? ''), queryFn: () => call<{ path: string; content: string }>(`/projects/${slug}/spec/file?path=${encodeURIComponent(path!)}`), enabled: !!path, staleTime: 60_000 });
/** The data part of the spec on disk (roles, entities, workflows, demo data), or null before there is one. */
export type SpecModelView = {
  roles: RawRole[];
  entities: RawEntity[];
  workflows: RawWorkflow[];
  hasFrontend: boolean;
  /** Chat between people, and the app's pages and header: with entities and workflows they decide the built-in tables. */
  chat?: boolean;
  ui?: unknown;
  /** The app's look (from its manifest): chosen in the Spec stage, or by an older build. */
  look?: DesignTokens | null;
  /** The direction the look was drawn from (specs/<slug>/look.json), when the Spec stage chose it. */
  lookDirection?: string | null;
  /** Whether the design was reused from the shared library or made new, and why. */
  designSource?: { kind: 'reused' | 'new'; text: string } | null;
  /** Whether a finished build added it to the shared library. */
  sharedLibrary?: { saved: boolean; text: string } | null;
  /** The same, facet by facet (the person's own words first, when they described the look). */
  direction?: { summary: string; fromPerson: boolean; facets: { key: string; text: string }[] } | null;
  /** Every page and the way around them, as the screens agent planned them (specs/<slug>/screens.json). */
  screens?: ScreensPlan | null;
  /** The app's pages (`param`: the route needs a record, e.g. /orders/[id]). */
  pages?: { id: string; title: string; path: string; roles: string | null; surface: string | null; param: boolean }[];
  seed: { counts: Record<string, number>; rows: number; users: number; demo: { email: string; password: string; role: string; firstName: string; lastName: string }[]; sample: Record<string, Record<string, unknown>[]> };
} | null;
export type UsageStage = 'INTERVIEW' | 'EXPLORE' | 'SPEC' | 'BUILD' | 'CHANGE';
/** `known`: how many of the calls reported their tokens (older runs recorded their cost only). */
export type UsageTotals = { costUsd: number; input: number; output: number; cacheRead: number; cacheWrite: number; calls: number; known: number };
/** What the AI spent on a project: totals, by stage and by model, and every call (newest first). */
export type UsageView = {
  /** What the job running now has spent so far (not in the ledger until its calls finish). */
  live: { costUsd: number; label: string } | null;
  total: UsageTotals;
  stages: (UsageTotals & { stage: UsageStage })[];
  models: (UsageTotals & { model: string })[];
  entries: {
    id: string; at: string; stage: UsageStage; label: string; model: string; jobId: string | null; turns: number;
    input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number;
    /** False for a run that only recorded its cost. */
    tokensKnown: boolean;
  }[];
};
export const useUsage = (slug: string) =>
  useQuery({ queryKey: keys.usage(slug), queryFn: () => call<UsageView>(`/projects/${slug}/usage`), refetchInterval: (q) => (q.state.data?.live ? 3000 : 10_000) });

export const useSpecModel = (slug: string, enabled = true) =>
  useQuery({
    queryKey: [...keys.spec(slug), 'model'],
    // before a spec exists the API answers null, which arrives as an empty body: that is "no spec", not a model
    queryFn: async () => {
      const m = await call<SpecModelView | Record<string, never>>(`/projects/${slug}/spec/model`);
      return m && 'entities' in m ? (m as SpecModelView) : null;
    },
    enabled,
  });
export const useSettings = () => useQuery({ queryKey: keys.settings, queryFn: () => call<Settings>('/admin/settings') });
export const useContainers = () => useQuery({ queryKey: keys.containers, queryFn: () => call<Container[]>('/admin/containers'), refetchInterval: 5000 });

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ line, depth, kind = 'APP', source }: { line: string; depth?: 'quick' | 'standard' | 'thorough'; kind?: 'APP' | 'SITE'; source?: { url: string; request: string; permission: boolean } }) => call<Project>('/projects', { method: 'POST', body: JSON.stringify({ line, kind, ...(kind === 'SITE' && source && depth ? { depth } : {}), ...(source ? { source } : {}) }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });
}

export function useArchiveProject(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (archived: boolean) => call<Project>(`/projects/${slug}`, { method: 'PATCH', body: JSON.stringify({ archived }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.projects }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

export function usePatchBrief(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { patches: BriefPatch[] } | { data: Brief }) => call<BriefView>(`/projects/${slug}/brief`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (v) => { qc.setQueryData(keys.brief(slug), v); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

export function useApproveBrief(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<{ brief: BriefVersion; job: Job }>(`/projects/${slug}/brief/approve`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio'] }); },
  });
}

/** A change to the spec in the person's words (a Spec job). */
export function useEditSpec(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (prompt: string) => call<Job>(`/projects/${slug}/spec/edit`, { method: 'POST', body: JSON.stringify({ prompt }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

/**
 * A change to the running app, in the person's words (the Preview's chat). `page`: the page they are looking at,
 * so "make this bigger" means that page.
 */
export function useRequestChange(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: string | { prompt: string; page?: string | null }) => {
      const { prompt, page } = typeof req === 'string' ? { prompt: req, page: null } : req;
      return call<Job>(`/projects/${slug}/changes`, { method: 'POST', body: JSON.stringify(page ? { prompt, page } : { prompt }) });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

/** Undoes a change: the app goes back to how it was before it. */
export function useUndoChange(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call<Job>(`/projects/${slug}/changes/${id}/undo`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); },
  });
}

/** Approves the latest spec and queues the Build. */
export function useApproveSpec(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<{ spec: Job; job: Job }>(`/projects/${slug}/spec/approve`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio'] }); },
  });
}

/** "Try another look": a Spec job that designs a new look, the data model untouched. */
export function useTryLook(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Job>(`/projects/${slug}/spec/look`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

/** "Try another look" on a website before it is approved: a new design made in the background (a LOOK job). */
export function useAnotherSiteLook(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Job>(`/projects/${slug}/brief/look`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); },
  });
}

export function useJobAction(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'cancel' | 'retry' | 'continue' }) => call<Job>(`/jobs/${id}/${action}`, { method: 'POST' }),
    onSuccess: (_, { id }) => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); qc.invalidateQueries({ queryKey: keys.job(id) }); },
  });
}

export function useWakePreview(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Project>(`/projects/${slug}/preview/wake`, { method: 'POST' }),
    onSuccess: (p) => qc.setQueryData(keys.project(slug), p),
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<Pick<Settings, 'limits' | 'concurrency' | 'review'>>) => call<Settings>('/admin/settings', { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (s) => qc.setQueryData(keys.settings, s),
  });
}

/* ---------- websites (projects of kind SITE) ---------- */

export type SiteBriefView = SiteBriefVersion & {
  detail: SiteCoverage;
  lint: LintItem[];
  versions: { version: number; coverage: number; approvedAt: string | null; createdAt: string }[];
};
export const siteKeys = {
  site: (slug: string) => ['studio', 'site', slug] as const,
  outbox: (slug: string) => ['studio', 'site-outbox', slug] as const,
};

/** A website's brief (the same endpoint as an app's; the server answers with the site Brief). */
export const useSiteBrief = (slug: string, version?: number) =>
  useQuery({ queryKey: keys.brief(slug, version), queryFn: () => call<SiteBriefView>(`/projects/${slug}/brief${version ? `?version=${version}` : ''}`) });

export function usePatchSiteBrief(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { patches: BriefPatch[] } | { data: SiteBrief }) => call<SiteBriefView>(`/projects/${slug}/brief`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (v) => { qc.setQueryData(keys.brief(slug), v); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

/** The website's plan and look (null before the Plan stage), its pages and its uploads. `live`: poll while a job writes. */
export const useSite = (slug: string, live = false, enabled = true) =>
  useQuery({ queryKey: siteKeys.site(slug), queryFn: () => call<SiteView>(`/projects/${slug}/site`), refetchInterval: live ? 2000 : false, enabled });

/** What visitors sent through the site's forms (the preview's Inbox). */
export const useSiteOutbox = (slug: string, enabled = true) =>
  useQuery({ queryKey: siteKeys.outbox(slug), queryFn: () => call<OutboxMessage[]>(`/projects/${slug}/site/outbox`), enabled, refetchInterval: enabled ? 5000 : false });

export type OwnModelView = { key: string; label: string; bytes: number };
/** An upload of the person's own clip or model, and the part of the kit it added to the brief (film, live 3D), if any. */
export type OwnUploadView = OwnModelView & { kitAdded?: Style | null };

/** A WebGL site's own 3D models (.glb): the person's products. */
export const useOwnModels = (slug: string, enabled = true) =>
  useQuery({ queryKey: ['studio', 'own-models', slug], queryFn: () => call<OwnModelView[]>(`/projects/${slug}/site/own-models`), enabled });

export function useUploadOwnModel(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, label = '' }: { file: File; label?: string }) => {
      const body = new FormData();
      body.set('file', file); body.set('label', label);
      const res = await authed(`${BASE}/projects/${slug}/site/own-models`, { method: 'POST', body });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((out as { message?: string }).message ?? 'That model couldn’t be uploaded');
      return out as OwnUploadView;
    },
    // an upload asks for live 3D: the brief may have changed with it
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['studio', 'own-models', slug] }), qc.invalidateQueries({ queryKey: keys.brief(slug) }), qc.invalidateQueries({ queryKey: keys.project(slug) })]),
  });
}

export function useRemoveOwnModel(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => call<{ ok: true }>(`/projects/${slug}/site/own-models/${key}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['studio', 'own-models', slug] }),
  });
}

export const useOwnVideos = (slug: string, enabled = true) =>
  useQuery({ queryKey: ['studio', 'own-videos', slug], queryFn: () => call<OwnModelView[]>(`/projects/${slug}/site/own-videos`), enabled });

export function useUploadOwnVideo(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, label = '' }: { file: File; label?: string }) => {
      const body = new FormData();
      body.set('file', file); body.set('label', label);
      const res = await authed(`${BASE}/projects/${slug}/site/own-videos`, { method: 'POST', body });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((out as { message?: string }).message ?? 'That clip couldn’t be uploaded');
      return out as OwnUploadView;
    },
    // an upload asks for film: the brief may have changed with it
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['studio', 'own-videos', slug] }), qc.invalidateQueries({ queryKey: keys.brief(slug) }), qc.invalidateQueries({ queryKey: keys.project(slug) })]),
  });
}

export function useRemoveOwnVideo(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => call<{ ok: true }>(`/projects/${slug}/site/own-videos/${key}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['studio', 'own-videos', slug] }),
  });
}

/** Uploads a logo or photo (multipart). */
export function useUploadAsset(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, kind, label = '', alt = '' }: { file: File; kind: 'logo' | 'photo'; label?: string; alt?: string }) => {
      const body = new FormData();
      body.set('file', file); body.set('kind', kind); body.set('label', label); body.set('alt', alt);
      const res = await authed(`${BASE}/projects/${slug}/site/assets`, { method: 'POST', body });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((out as { message?: string }).message ?? 'That image couldn’t be uploaded');
      return out as SiteAssetView;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: siteKeys.site(slug) }); qc.invalidateQueries({ queryKey: keys.brief(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

export function usePatchAsset(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, ...body }: { key: string; label?: string; alt?: string; kind?: 'logo' | 'photo' }) => call<SiteAssetView>(`/projects/${slug}/site/assets/${key}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: siteKeys.site(slug) }); qc.invalidateQueries({ queryKey: keys.brief(slug) }); },
  });
}

export function useRemoveAsset(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => call<{ ok: true }>(`/projects/${slug}/site/assets/${key}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: siteKeys.site(slug) }); qc.invalidateQueries({ queryKey: keys.brief(slug) }); },
  });
}

/** Explores the site again, with a new address or prompt (a website started from a URL, before its brief is approved). */
export function useExploreAgain(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { url?: string; request?: string; permission?: boolean }) => call<Job>(`/projects/${slug}/explore`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio'] }); },
  });
}

/** Drops the URL and opens the interview instead. */
/** Runs an app interview's pending step again (a failed run), or wraps up an older one-question-at-a-time interview. */
export function useRetryInterview(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Project>(`/projects/${slug}/interview/retry`, { method: 'POST' }),
    onSuccess: (p) => { qc.setQueryData(keys.project(slug), p); qc.invalidateQueries({ queryKey: keys.messages(slug) }); },
  });
}

export function useSwitchToInterview(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Project>(`/projects/${slug}/interview`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio'] }); },
  });
}

/* ---------- streams ---------- */

/** Reads a text/event-stream body frame by frame. */
async function* frames(res: Response): AsyncGenerator<unknown> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) !== -1) {
      const frame = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = frame.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
      if (data) yield JSON.parse(data);
    }
  }
}

/** Sends an answer and yields the interview's streamed events. */
export async function* sendAnswer(slug: string, text: string, signal?: AbortSignal): AsyncGenerator<InterviewEvent> {
  const res = await authed(`${BASE}/projects/${slug}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { message?: string }).message ?? 'The interview could not continue');
  }
  for await (const f of frames(res)) yield f as InterviewEvent;
}

/** Sends the answers to an app interview's round; Studio records them in the background (follow it with followInterview). */
export async function sendAnswers(slug: string, body: AnswersBody): Promise<Project> {
  return call<Project>(`/projects/${slug}/answers`, { method: 'POST', body: JSON.stringify(body) });
}

/**
 * Follows an app interview live: what the current run has shown so far, then each event as it comes, until the
 * round's form, the end of the interview or a failure (at once when nothing is running). No reconnecting: the page
 * follows again when it sees Studio working.
 */
export async function* followInterview(slug: string, signal?: AbortSignal): AsyncGenerator<InterviewEvent> {
  const res = await authed(`${BASE}/projects/${slug}/interview/events`, { signal });
  if (!res.ok) return;
  for await (const f of frames(res)) yield f as InterviewEvent;
}

/**
 * Subscribes to a job's events. EventSource reconnects with Last-Event-ID by itself after a drop;
 * once the job's `done` event arrives the stream is closed so it doesn't reconnect forever.
 * `onLive`: what an agent is writing right now (no `seq`: relayed, never stored, never replayed).
 */
export function subscribeJob(id: string, onEvent: (e: StoredJobEvent) => void, onLive?: (e: LiveEvent) => void): () => void {
  const es = new EventSource(`${BASE}/jobs/${id}/events`, { withCredentials: !MOCK });
  es.onmessage = (m) => {
    const e = JSON.parse(m.data) as StoredJobEvent | LiveEvent;
    if (!('seq' in e) || typeof e.seq !== 'number') {
      onLive?.(e as LiveEvent);
      return;
    }
    onEvent(e);
    if (e.type === 'done') es.close();
  };
  return () => es.close();
}
