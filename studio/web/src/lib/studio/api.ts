/**
 * STUDIO's data seam. Every screen reads through these hooks. They talk to the Nest API
 * (/apis/v1/studio, cookie sessions); NEXT_PUBLIC_STUDIO_MOCK=1 points them back at the in-process
 * mock routes under /api/mock/studio (the UI prototype), with no other change.
 */
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Brief, BriefPatch, Coverage, InterviewEvent, LintItem, StoredJobEvent } from 'studio-shared';
import type { BriefVersion, Container, Job, Message, Project, Settings, SpecNode } from '@/lib/mock/studio/schemas';

export const MOCK = process.env.NEXT_PUBLIC_STUDIO_MOCK === '1';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3201';
const BASE = MOCK ? '/api/mock/studio' : `${API}/apis/v1/studio`;

/** One silent cookie refresh, shared by concurrent 401s (the chassis apiClient does the same). */
let refreshing: Promise<boolean> | null = null;
function refreshOnce(): Promise<boolean> {
  refreshing ??= fetch(`${API}/apis/v1/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

/** fetch with the session cookie; on a 401 refresh once and retry, then send the person to sign in. */
async function authed(url: string, init: RequestInit = {}): Promise<Response> {
  const go = () => fetch(url, { ...init, credentials: 'include', cache: 'no-store' });
  let res = await go();
  if (res.status === 401 && !MOCK && (await refreshOnce())) res = await go();
  if (res.status === 401 && !MOCK && typeof window !== 'undefined') {
    localStorage.removeItem('auth-storage');
    window.location.href = '/login';
  }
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
};

export const useProjects = () => useQuery({ queryKey: keys.projects, queryFn: () => call<Project[]>('/projects'), refetchInterval: 5000 });
export const useProject = (slug: string) => useQuery({ queryKey: keys.project(slug), queryFn: () => call<Project>(`/projects/${slug}`), refetchInterval: 4000 });
export const useMessages = (slug: string) => useQuery({ queryKey: keys.messages(slug), queryFn: () => call<Message[]>(`/projects/${slug}/messages`) });
export const useBrief = (slug: string, version?: number) =>
  useQuery({ queryKey: keys.brief(slug, version), queryFn: () => call<BriefView>(`/projects/${slug}/brief${version ? `?version=${version}` : ''}`) });
export const useJobs = (slug: string) => useQuery({ queryKey: keys.jobs(slug), queryFn: () => call<Job[]>(`/projects/${slug}/jobs`), refetchInterval: 3000 });
export const useJob = (id: string) => useQuery({ queryKey: keys.job(id), queryFn: () => call<Job>(`/jobs/${id}`), refetchInterval: (q) => (q.state.data?.status === 'RUNNING' || q.state.data?.status === 'QUEUED' ? 2000 : false) });
export const useSpec = (slug: string) => useQuery({ queryKey: keys.spec(slug), queryFn: () => call<SpecView>(`/projects/${slug}/spec`) });
export const useSpecFile = (slug: string, path: string | null) =>
  useQuery({ queryKey: keys.specFile(slug, path ?? ''), queryFn: () => call<{ path: string; content: string }>(`/projects/${slug}/spec/file?path=${encodeURIComponent(path!)}`), enabled: !!path, staleTime: 60_000 });
export const useSettings = () => useQuery({ queryKey: keys.settings, queryFn: () => call<Settings>('/admin/settings') });
export const useContainers = () => useQuery({ queryKey: keys.containers, queryFn: () => call<Container[]>('/admin/containers'), refetchInterval: 5000 });

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (line: string) => call<Project>('/projects', { method: 'POST', body: JSON.stringify({ line }) }),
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

export function useJobAction(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'cancel' | 'retry' }) => call<Job>(`/jobs/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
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

/**
 * Subscribes to a job's events. EventSource reconnects with Last-Event-ID by itself after a drop;
 * once the job's `done` event arrives the stream is closed so it doesn't reconnect forever.
 */
export function subscribeJob(id: string, onEvent: (e: StoredJobEvent) => void): () => void {
  const es = new EventSource(`${BASE}/jobs/${id}/events`, { withCredentials: !MOCK });
  es.onmessage = (m) => {
    const e = JSON.parse(m.data) as StoredJobEvent;
    onEvent(e);
    if (e.type === 'done') es.close();
  };
  return () => es.close();
}
