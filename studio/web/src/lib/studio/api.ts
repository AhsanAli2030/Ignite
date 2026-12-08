/**
 * STUDIO's data seam. Every screen reads through these hooks. They talk to the Nest API
 * (/apis/v1/studio, cookie sessions); NEXT_PUBLIC_STUDIO_MOCK=1 points them back at the in-process
 * mock routes under /api/mock/studio (the UI prototype), with no other change.
 */
'use client';

import { replaceEqualDeep, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import type { AnswerPick, AnswersBody, AssetView, Brief, BriefPatch, Coverage, DesignTokens, InterviewEvent, InterviewPatch, LintItem, LiveEvent, RawEntity, RawRole, RawWorkflow, ScreensPlan, SiteBrief, SiteCoverage, SpecCurrent, SpecVersion, Note, StoredJobEvent, Style, Target } from 'studio-shared';
import { containerSchema, settingsSchema } from '@/lib/mock/studio/schemas';
import type { BriefVersion, Job, Message, Project, Settings, SpecNode } from '@/lib/mock/studio/schemas';
import { outboxMessageSchema, siteBriefVersionSchema, siteViewSchema, type SiteBriefVersion, type SiteView } from '@/lib/mock/studio/site/schemas';
import { renewSession, signInHref } from '@/lib/services/session';
import type { PageCloser } from './closer';
import { NO_WORDS } from './failure';
import { shown } from './views';
import { firstReadAnswerSchema, readInterviewEvent, type FirstRead, type FirstReadAnswer, type FirstReadRequest } from 'studio-shared';

export const MOCK = process.env.NEXT_PUBLIC_STUDIO_MOCK === '1';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3201';
const BASE = MOCK ? '/api/mock/studio' : `${API}/apis/v1/studio`;

/** An API path the browser loads directly (an <img src>, with the session cookie). */
export const apiUrl = (p: string) => `${API}/apis/v1${p}`;
/** An image the API names: an API path, or a full URL / a mock route as it is (the prototype serves its own). */
export const srcUrl = (p: string) => (/^https?:\/\//.test(p) || p.startsWith('/api/mock/') ? p : apiUrl(p));
/**
 * How a picture from the API is asked for: with the session cookie, as a CORS request (the API answers Studio's origin). A plain
 * request would go without the cookie in a cross-origin isolated Studio (the App tab runs apps in the browser) and be refused.
 */
export const credentials = (src?: string | null): 'use-credentials' | undefined => (src && src.startsWith(API) ? 'use-credentials' : undefined);

/**
 * A failed call: the API's words and its status (0: the server never answered), for the screens that branch on it. `unreadable`: the
 * server answered (`status`) with something that is not a message Studio can use (not JSON, not the shape the screen needs).
 */
export class StudioError extends Error {
  constructor(message: string, readonly status: number, readonly unreadable = false) {
    super(message);
  }
}

const OFFLINE = 'Studio’s server isn’t answering';
const RUN_GONE = 'The files that run left are gone';
const UNREADABLE = 'Studio’s answer couldn’t be read';

/**
 * fetch with the session cookie. On a 401 the session is renewed (once, shared — see session.ts) and the
 * request sent again; only when the server says there is no session does the person go to sign in.
 */
async function authed(url: string, init: RequestInit = {}): Promise<Response> {
  const go = async () => {
    try {
      return await fetch(url, { ...init, credentials: 'include', cache: 'no-store' });
    } catch (e) {
      // fetch rejects with a TypeError when nothing answered (offline, refused, reset): that, and only that, is "not answering".
      // ponytail: a bad URL or header is also a TypeError from fetch; the browsers word it differently, so it can't be told apart here
      if (e instanceof TypeError) throw new StudioError(OFFLINE, 0);
      throw e;   // an abort or a timeout is the caller's own; anything else is a bug and surfaces as one
    }
  };
  const sentAt = Date.now();
  const res = await go();
  if (res.status !== 401) return res;
  const renewal = await renewSession(sentAt);
  if (renewal === 'renewed') return go();
  if (renewal === 'unreachable') throw new StudioError('Studio’s server isn’t answering — trying again in a moment.', 0);
  localStorage.removeItem('auth-storage');
  window.location.href = signInHref();   // the page they were on comes back after signing in
  return res;
}

/** What the API said, as text: a body that breaks off on the way is the server not answering. */
async function bodyOf(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch (e) {
    if (e instanceof TypeError) throw new StudioError(OFFLINE, 0);
    throw e;
  }
}

/**
 * What an answer is, or why it is not one: its JSON when it is ok (an empty body is an answer too: a spec that is not made yet is `null`, sent as nothing);
 * a StudioError by its status, with the API's own words when it gave some (`nowords`: the words when it gave none); `unreadable` when an ok answer is not JSON.
 * An error page from a proxy is a failure by its status, whatever it says. A body that breaks off on the way is the server not answering.
 */
export async function answerOf(res: Response, nowords: string): Promise<unknown> {
  const text = await bodyOf(res);
  let body: unknown = {};
  if (text) {
    try { body = JSON.parse(text); } catch { if (res.ok) throw new StudioError(UNREADABLE, res.status, true); }
  }
  if (!res.ok) throw new StudioError(typeof (body as { message?: unknown } | null)?.message === 'string' ? (body as { message: string }).message : nowords, res.status);
  return body;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await authed(`${BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  return (await answerOf(res, `${NO_WORDS} (${res.status})`)) as T;
}

/**
 * One request at a time for what is being done: asked again while it is on its way (a double click, a key held, a second tab's echo in this one), it is the
 * same request and its one answer, never a second POST. The screens also show a busy state, but a click can land before the screen has re-drawn.
 */
const inFlight = new Map<string, Promise<unknown>>();
function once<T>(what: string, run: () => Promise<T>): Promise<T> {
  const have = inFlight.get(what) as Promise<T> | undefined;
  if (have) return have;
  const sent = run().finally(() => inFlight.delete(what));
  inFlight.set(what, sent);
  return sent;
}

/** A list the screens map over: anything else (an object, null, text) is an answer Studio can't use. */
async function callList<T>(path: string): Promise<T[]> {
  const body = await call<unknown>(path);
  if (!Array.isArray(body)) throw new StudioError(UNREADABLE, 200, true);
  return body as T[];
}

/** An object with the parts the screen reads (`need`): an answer without them is one Studio can't use, however well it parses. */
async function callObject<T>(path: string, need: string[], init?: RequestInit): Promise<T> {
  const body = await call<unknown>(path, init);
  if (!body || typeof body !== 'object' || Array.isArray(body) || need.some((k) => !(k in body))) throw new StudioError(UNREADABLE, 200, true);
  return body as T;
}

/** What every screen reads of a project, as far as it must be there for the screen to stand. */
const projectShape = z.looseObject({ id: z.string(), slug: z.string(), name: z.string(), status: z.string() });
/** Checked on the way in: a project that does not read is an error the screen says in one sentence, never a render that breaks. */
const projectChecked = <P extends { slug: string }>(raw: P): P => {
  if (!projectShape.safeParse(raw).success) throw new StudioError(UNREADABLE, 200, true);
  return raw;
};

/** `signal` that also ends after `ms`: Settings answers fast, so silence this long is "not answering" (and a write that hangs would hold every later one). */
const within = (ms: number, signal?: AbortSignal) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms));
const SETTINGS_WAIT = 15_000;

export type BriefView = BriefVersion & {
  detail: Coverage;
  lint: LintItem[];
  /** The questions the interview has left (studio-shared `questionsLeft`); null once approved. Absent from an older API: the head then counts nothing. */
  left?: number | null;
  versions: { version: number; coverage: number; approvedAt: string | null; createdAt: string }[];
};
/**
 * The spec's files and every version (oldest first). `version`: the one `tree` is of; null when none is made yet, or when a run stopped
 * after the latest version and `tree` is the spec as it left it (`current`, null when no run stopped).
 */
export type SpecView = {
  tree: SpecNode[] | null;
  builds: { jobId: string; number: number; briefVersion: number; endedAt: string | null }[];
  versions: SpecVersion[];
  version: number | null;
  current: SpecCurrent | null;
};
/** Where a file is read from: a version, or the spec as the run `current` (a job id) left it, which has no version number. */
export type SpecAt = number | { current: string };

export const keys = {
  projects: ['studio', 'projects'] as const,
  project: (slug: string) => ['studio', 'project', slug] as const,
  messages: (slug: string) => ['studio', 'messages', slug] as const,
  brief: (slug: string, v?: number) => ['studio', 'brief', slug, v ?? 'latest'] as const,
  jobs: (slug: string) => ['studio', 'jobs', slug] as const,
  job: (id: string) => ['studio', 'job', id] as const,
  /** No version is the latest, and the prefix of every version's: invalidating it covers them all. */
  spec: (slug: string, version?: number) => (version === undefined ? (['studio', 'spec', slug] as const) : (['studio', 'spec', slug, version] as const)),
  specFile: (slug: string, path: string, at?: SpecAt) => ['studio', 'spec-file', slug, path, at === undefined ? 'latest' : typeof at === 'number' ? at : `current:${at.current}`] as const,
  settings: ['studio', 'settings'] as const,
  containers: ['studio', 'containers'] as const,
  usage: (slug: string) => ['studio', 'usage', slug] as const,
  /** A project's images (an app's and a website's alike). */
  assets: (slug: string) => ['studio', 'assets', slug] as const,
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

/** Each project as the screen shows it (views.ts `shown`: a plan that has just passed is still on its way to its build), read again every 5 seconds. */
// `shown` is applied as the list is read, not in `select`: a list that comes back the same keeps its old reference, `select` would not run again, and a plan
// whose build was refused would read "Building" until some other project changed
/**
 * Every project, read again every 5 s while `live` (Home's tiles, a menu that lists them while it is open). The top bar's switcher is mounted on every
 * project page and reads the list only while it is open: polled always, a 24 KB list re-rendered the switcher's tree every 5 s while a build played.
 */
export const useProjects = (o: { live?: boolean } = {}) => useQuery({ queryKey: keys.projects, queryFn: async () => (await callList<Project>('/projects')).map(projectChecked).map((p) => shown(p, Date.now())), refetchInterval: o.live === false ? false : 5000 });
/** A project with a job running: its spend moves every few seconds (the header's Usage figure follows it). */
export const isWorking = (p?: Project) => !!p && (p.status === 'EXPLORING' || p.status === 'SPECCING' || p.status === 'BUILDING' || !!p.changing);
/**
 * The fields of a project that move with every read while a job runs (its spend, when it last changed; the mock's seeded `createdAt`, which moves with the
 * time it is read): nothing the workspace draws reads them from this read (Home has its list, the Usage sheet its own read).
 */
const RESTLESS: ReadonlySet<string> = new Set(['costUsd', 'updatedAt', 'createdAt']);
/**
 * A read of the project that changed only its restless fields keeps the project as it was (the same object): the whole workspace is drawn from the project
 * (frame/workspace-frame.tsx), and was drawn again, synchronously, on every poll of a build for nothing (2026-11-27 motion audit: frames of 400–900 ms in the
 * build film). Any other change is the new project, shared with the old where it is the same.
 */
function quietProject(prev: unknown, next: unknown): unknown {
  const shared = replaceEqualDeep(prev, next);
  if (shared === prev || !prev || !shared || typeof prev !== 'object' || typeof shared !== 'object') return shared;
  const a = prev as Record<string, unknown>, b = shared as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!RESTLESS.has(k) && a[k] !== b[k]) return shared;
  return prev;
}
export const useProject = (slug: string) =>
  useQuery({
    queryKey: keys.project(slug),
    queryFn: async () => projectChecked(await call<Project>(`/projects/${slug}`)),
    refetchInterval: (q) => (q.state.data?.thinking ? 1500 : isWorking(q.state.data) ? 2000 : 4000),
    structuralSharing: quietProject,
  });
/** `live`: read again every 2 seconds, while a run that Studio started on its own (the one run) writes the thread. */
export const useMessages = (slug: string, live = false) =>
  useQuery({ queryKey: keys.messages(slug), queryFn: () => callList<Message>(`/projects/${slug}/messages`), refetchInterval: live ? 2000 : false });
/**
 * The brief polls nothing (an edit, an answer or a job's end reads it), and the Brief, Plan and Build draw from it: a first read that failed (twice, as the provider tries)
 * would leave them on "couldn’t be loaded" until Try again, though the polls around it (the project, the jobs) say Studio is back. So while it has failed it is asked again every
 * few seconds. A refusal is the answer and is not asked again.
 */
const healing = (q: { state: { status: string; error: unknown } }) => (q.state.status === 'error' && !(q.state.error instanceof StudioError && q.state.error.status >= 400 && q.state.error.status < 500) ? 4000 : false);
export const useBrief = (slug: string, version?: number, enabled = true) =>
  useQuery({ queryKey: keys.brief(slug, version), queryFn: () => callObject<BriefView>(`/projects/${slug}/brief${version ? `?version=${version}` : ''}`, ['data', 'version']), refetchInterval: healing, enabled });
/** How many LOOK jobs of each project had passed when its jobs were last read (`useJobs`). */
const looksPassed = new Map<string, number>();
/**
 * The jobs of a project, read every 3 seconds. A LOOK job writes its look into the Brief before it ends, so the read that first says one has passed waits for the Brief to be
 * read again: no page is told "the look is made" while the Brief it draws from still has the one it had before (the Brief view's map would wear that one first).
 */
export const useJobs = (slug: string, enabled = true) => {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.jobs(slug),
    queryFn: async () => {
      const jobs = await callList<Job>(`/projects/${slug}/jobs`);
      const passed = jobs.filter((j) => j.kind === 'LOOK' && j.status === 'PASSED').length, was = looksPassed.get(slug);
      looksPassed.set(slug, passed);
      if (was !== undefined && passed > was) await qc.refetchQueries({ queryKey: keys.brief(slug), exact: true }).catch(() => undefined);
      return jobs;
    },
    refetchInterval: 3000,
    enabled,
  });
};
/** One job with what only its own view has (a stopped build's `resume`). `enabled`: false while there is none to read. */
export const useJob = (id: string, enabled = true) => useQuery({ queryKey: keys.job(id), queryFn: () => callObject<Job>(`/jobs/${id}`, ['id', 'status']), enabled: enabled && !!id, refetchInterval: (q) => (q.state.data?.status === 'RUNNING' || q.state.data?.status === 'QUEUED' ? 2000 : false) });
/** A refusal (404: no such file, not kept) is the answer, and asking again will not change it; a failure of the network or the server is tried twice more. */
const retryUnlessRefused = (tries: number, e: Error) => tries < 2 && !(e instanceof StudioError && e.status >= 400 && e.status < 500);
const versionQuery = (version?: number) => (version === undefined ? '' : `version=${version}`);
/** The spec's tree and versions; `version` reads another version's tree (the latest without one). The list of versions comes with either. */
export const useSpec = (slug: string, version?: number, enabled = true) =>
  useQuery({
    queryKey: keys.spec(slug, version),
    queryFn: () => callObject<SpecView>(`/projects/${slug}/spec${version === undefined ? '' : `?${versionQuery(version)}`}`, ['versions']),
    retry: retryUnlessRefused,
    enabled,
    // another version loading keeps the one on screen, so nothing jumps (never another project's)
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === slug ? previous : undefined),
  });
/**
 * The spec's list of versions (and the tree it reads with no version): read again whenever a job of the project starts, passes or stops, because
 * that is what makes a version, a run that stopped, or neither once another is running. The page that says a version's number (the thread) and
 * the one that lists them (the panel) use the same query, so they cannot disagree. The read is asked for again as soon as the jobs change, even
 * when one is on its way (it began before the change and may not have it: the older read is given up), and also before the first has come.
 * `behind`: the jobs have changed and that read has not begun yet; what the list says is of the jobs as they were.
 */
export function useSpecList(slug: string, enabled = true) {
  const list = useSpec(slug, undefined, enabled);
  const { data: jobs } = useJobs(slug, enabled);
  const now = jobs?.map((j) => `${j.id}:${j.status}`).join(',');
  const [seen, setSeen] = useState<string | undefined>();   // the jobs the list was last read for
  if (enabled && now !== undefined && seen === undefined) setSeen(now);
  const behind = enabled && seen !== undefined && seen !== now;
  const { refetch } = list;
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || now === undefined || seen === undefined || seen === now) return;
    // a read already on its way began before this change and may lack it: it is given up (a refetch alone would join it while the list has no data yet)
    void qc.cancelQueries({ queryKey: keys.spec(slug), exact: true }).then(() => refetch()).finally(() => setSeen(now));
  }, [enabled, now, seen, refetch, qc, slug]);
  return [list, behind] as const;
}
/**
 * One file of a version (the spec as it stands without one: what a stopped run left, else the latest version). A version's file never changes, so another version of the same file keeps the
 * one on screen while it loads (`placeholderData`: only for the same path: another file starts empty).
 */
export const useSpecFile = (slug: string, path: string | null, at?: SpecAt, enabled = true) =>
  useQuery({
    queryKey: keys.specFile(slug, path ?? '', at),
    // no version asks for the spec as it stands: the run that stopped left it, or the latest version
    queryFn: async () => {
      const file = await callObject<{ path: string; version: number | null; content: string }>(`/projects/${slug}/spec/file?path=${encodeURIComponent(path!)}${typeof at === 'number' ? `&${versionQuery(at)}` : ''}`, ['content']);
      // the stopped run's files are the disk as it stands; when a job has started since, the API answers with the latest version's text instead (it carries that version): that is not this key's, and is not kept under it
      if (typeof at === 'object' && file.version !== null) throw new StudioError(RUN_GONE, 409);
      return file;
    },
    enabled: !!path && enabled,
    staleTime: 60_000,
    retry: retryUnlessRefused,
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === slug && previousQuery.queryKey[3] === path ? previous : undefined),
  });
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
export const useUsage = (slug: string, enabled = true) =>
  useQuery({ queryKey: keys.usage(slug), queryFn: () => callObject<UsageView>(`/projects/${slug}/usage`, ['total', 'entries']), refetchInterval: (q) => (q.state.data?.live ? 3000 : 10_000), enabled });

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
/**
 * One page of the plan, looked at more closely (closer.ts): read the first time the page is zoomed into and kept after; null
 * where there is none. Mock only: the API has no such read yet, so against it nothing is asked for and the page is drawn from
 * the plan alone.
 */
export const usePageCloser = (slug: string, page: string, enabled = true) =>
  useQuery({
    queryKey: [...keys.spec(slug), 'closer', page],
    queryFn: async () => (await call<PageCloser | null | ''>(`/projects/${slug}/spec/closer?page=${encodeURIComponent(page)}`)) || null,
    enabled: enabled && MOCK, staleTime: Infinity, retry: false,
  });

/**
 * What Settings reads, parsed: a payload that doesn't fit is an error (one sentence on the screen), an unknown key is ignored.
 * `enabled`: false for a person who is not an admin. No retries: the screen says so and offers Try again. Coming back to the tab
 * reads them again, since an admin elsewhere may have changed them.
 */
export const useSettings = (enabled = true) =>
  useQuery({
    queryKey: keys.settings,
    queryFn: async ({ signal }) => settingsSchema.parse(await call<unknown>('/admin/settings', { signal: within(SETTINGS_WAIT, signal) })),
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
/** The running previews (admins only), listed again every 5 seconds. */
export const useContainers = (enabled = true) =>
  useQuery({
    queryKey: keys.containers,
    queryFn: async ({ signal }) => containerSchema.array().parse(await call<unknown>('/admin/containers', { signal: within(SETTINGS_WAIT, signal) })),
    enabled,
    retry: false,
    refetchInterval: 5000,
  });

/** The start of a project is one mutation under this key: what asks "is one on its way?" (Home, opened again) reads the mutation cache, which outlives the page. */
export const createProjectKey = ['studio', 'create-project'] as const;
/** How long a new project's conversation and brief are waited for before it is opened (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.3). */
const OPEN_READS_MS = 500;
/**
 * `arrive`: what is done with the project once it is made (Home opens it, or says it was started): the mutation stays pending until that has finished, so the guard against
 * a second start, and a Home that shows the start under way, last until the page has left, not only until Studio answered.
 * Before that the project is put in the cache as Studio answered it, and its conversation and brief are read while Home is still there (at most `OPEN_READS_MS`): its
 * workspace then draws as it will stay from its first frame (plan mode, its head, its first message), not a page that fills in and swaps its interview after.
 */
export function useCreateProject(arrive?: (p: Project) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: createProjectKey,
    mutationFn: async ({ line, depth, kind = 'APP', hint, source }: { line: string; depth?: 'quick' | 'standard' | 'thorough'; kind?: 'APP' | 'SITE'; hint?: FirstRead; source?: { url: string; request: string; permission: boolean } }) => {
      // `hint`: the first read the person saw beside the composer, so the interview's first question does not contradict it; `source`: a website started from a URL (Studio reads that site first)
      const p = await call<Project>('/projects', { method: 'POST', body: JSON.stringify({ line, depth, kind, hint, ...(source ? { source } : {}) }) });
      if (projectShape.safeParse(p).success) {   // (one that does not read is the workspace's to say, as it reads the project itself)
        qc.setQueryData(keys.project(p.slug), p);
        const slug = p.slug;
        await Promise.race([
          Promise.allSettled([
            qc.prefetchQuery({ queryKey: keys.messages(p.slug), queryFn: () => callList<Message>(`/projects/${slug}/messages`) }),
            qc.prefetchQuery({ queryKey: keys.brief(p.slug), queryFn: () => callObject<BriefView>(`/projects/${slug}/brief`, ['data', 'version']) }),
          ]),
          new Promise((done) => setTimeout(done, OPEN_READS_MS)),
        ]);
      }
      try { await arrive?.(p); } catch { /* the project is made: what was to be done with it is the page's concern */ }
      return p;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });
}

/**
 * Home's first read of the words in the composer (spec 2026-11-17-studio-home-alive-design.md §2): a small, fast call.
 * An answer that is not a read Studio can use is a StudioError that says so (`unreadable`); `signal` ends the call (a newer one, or the page's own wait).
 */
export async function fetchFirstRead(req: FirstReadRequest, signal: AbortSignal): Promise<FirstReadAnswer> {
  const body = await call<unknown>('/first-read', { method: 'POST', body: JSON.stringify(req), signal });
  const read = firstReadAnswerSchema.safeParse(body);
  if (!read.success) throw new StudioError(UNREADABLE, 200, true);
  return read.data;
}

export function useArchiveProject(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (archived: boolean) => once(`archive:${slug}:${archived}`, () => call<Project>(`/projects/${slug}`, { method: 'PATCH', body: JSON.stringify({ archived }) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.projects }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

/** What the brief endpoint answers with: an app's Brief, or a website's. */
type BriefViewOf<B> = B extends SiteBrief ? SiteBriefView : BriefView;

/** A change to the brief: patches (set or remove), or the whole of it (`{data}`, kept for old clients; the document sends patches). One endpoint answers for both kinds; `B` is the Brief the project has. */
export function usePatchBrief<B extends Brief | SiteBrief = Brief>(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { patches: BriefPatch[] } | { data: B }) => call<BriefViewOf<B>>(`/projects/${slug}/brief`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (v) => { qc.setQueryData(keys.brief(slug), v); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

export function useApproveBrief(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => once(`approve-brief:${slug}`, () => call<{ brief: BriefVersion; job: Job }>(`/projects/${slug}/brief/approve`, { method: 'POST' })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio'] }); },
    // 409: the brief changed under the approval. Read it again, so the person sees what changed before approving again. A first read of the brief that is still on
    // its way was asked for before the approval was refused, and an invalidation does not ask again for a read that has not landed once: it is dropped first, so the
    // brief that is shown is the brief as it is now.
    onError: (e) => {
      if (!(e instanceof StudioError && e.status === 409)) return;
      void qc.cancelQueries({ queryKey: keys.brief(slug) }).finally(() => qc.invalidateQueries({ queryKey: ['studio'] }));
    },
  });
}

/** A change to the spec in the person's words (a Spec job). */
export function useEditSpec(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    // `target`: what the words are about (what they pointed at, else the page or part of the plan that is zoomed into)
    mutationFn: (x: string | { prompt: string; target?: Target }) => call<Job>(`/projects/${slug}/spec/edit`, { method: 'POST', body: JSON.stringify(typeof x === 'string' ? { prompt: x } : x) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

/**
 * A change to the running app, in the person's words (the Preview's chat). `page`: the page they are looking at,
 * so "make this bigger" means that page. `assets`: the keys of the project's images that go with it (an app's; at most six). `target`: what they pointed at. `notes`: what they wrote at parts of the app (`prompt` may be none then).
 */
/** What runs before a change is asked for (the App tab saves the app running in the browser, so the change is made to that data). */
const beforeChange = new Map<string, () => Promise<unknown>>();
export const onBeforeChange = (slug: string, fn: (() => Promise<unknown>) | null) => { if (fn) beforeChange.set(slug, fn); else beforeChange.delete(slug); };

export function useRequestChange(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (req: string | { prompt: string; page?: string | null; assets?: string[]; target?: Target; notes?: Note[] }) => {
      await beforeChange.get(slug)?.().catch(() => undefined);
      const { prompt, page, assets, target, notes } = typeof req === 'string' ? { prompt: req, page: null, assets: undefined, target: undefined, notes: undefined } : req;
      return call<Job>(`/projects/${slug}/changes`, { method: 'POST', body: JSON.stringify({ prompt, ...(page ? { page } : {}), ...(assets?.length ? { assets } : {}), ...(target ? { target } : {}), ...(notes?.length ? { notes } : {}) }) });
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
    mutationFn: () => once(`approve-spec:${slug}`, () => call<{ spec: Job; job: Job }>(`/projects/${slug}/spec/approve`, { method: 'POST' })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio'] }); },
  });
}

/** "Try another look": a Spec job that designs a new look, the data model untouched. */
export function useTryLook(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => once(`look:${slug}`, () => call<Job>(`/projects/${slug}/spec/look`, { method: 'POST' })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: keys.jobs(slug) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

/**
 * "Try another look" before the brief is approved (an app's look, a website's design): a new one made in the background (a LOOK job marked as another). The
 * mutation lasts until the jobs have been read again, so a page never sees the gap between the answer and the job being listed.
 */
export function useAnotherLook(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => once(`brief-look:${slug}`, () => call<Job>(`/projects/${slug}/brief/look`, { method: 'POST' })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.jobs(slug) }),
  });
}

export function useJobAction(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'cancel' | 'retry' | 'continue' }) => once(`job:${id}:${action}`, () => call<Job>(`/jobs/${id}/${action}`, { method: 'POST' })),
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

export type SettingsPatch = { limits?: Partial<Settings['limits']>; concurrency?: number; review?: boolean; savedLooksOnly?: boolean; interview?: InterviewPatch };

/**
 * Changes settings. Only what was sent is taken from the answer, so two writes to different settings that cross on the way
 * never put an old value back; a read that is still on its way is dropped first for the same reason.
 */
export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: SettingsPatch) => {
      await qc.cancelQueries({ queryKey: keys.settings });
      return settingsSchema.parse(await call<unknown>('/admin/settings', { method: 'PATCH', body: JSON.stringify(body), signal: within(SETTINGS_WAIT) }));
    },
    onSuccess: (s, body) =>
      qc.setQueryData<Settings>(keys.settings, (old) => {
        if (!old) return s;
        const next = { ...old };
        if (body.limits) next.limits = { ...old.limits, ...Object.fromEntries(Object.keys(body.limits).map((k) => [k, s.limits[k as keyof Settings['limits']]])) };
        if (body.concurrency !== undefined) next.concurrency = s.concurrency;
        if (body.review !== undefined) next.review = s.review;
        if (body.savedLooksOnly !== undefined) next.savedLooksOnly = s.savedLooksOnly;
        // the model and the effort are separate writes: each takes only its own part of the answer
        if (body.interview) {
          next.interview = { ...old.interview, env: s.interview.env, models: s.interview.models, set: { ...old.interview.set } };
          for (const k of ['model', 'effort'] as const) if (body.interview[k] !== undefined) { next.interview[k] = s.interview[k]; next.interview.set[k] = s.interview.set[k]; }
        }
        return next;
      }),
    // whatever happened, the next read tells the truth (a write that failed may still have landed)
    onError: () => { void qc.invalidateQueries({ queryKey: keys.settings }); },
  });
}

/** Stops a running preview; the project's preview starts again when it is opened. */
export function useStopPreview() {
  return useMutation({ mutationFn: (slug: string) => call<unknown>(`/admin/containers/${encodeURIComponent(slug)}/stop`, { method: 'POST', signal: within(SETTINGS_WAIT) }) });
}

/* ---------- websites (projects of kind SITE) ---------- */

export type SiteBriefView = SiteBriefVersion & {
  detail: SiteCoverage;
  lint: LintItem[];
  /** As an app's: the questions the interview has left; null once approved, absent from an older API. */
  left?: number | null;
  versions: { version: number; coverage: number; approvedAt: string | null; createdAt: string }[];
};
export const siteKeys = {
  site: (slug: string) => ['studio', 'site', slug] as const,
  outbox: (slug: string) => ['studio', 'site-outbox', slug] as const,
};

/**
 * A brief that doesn't fit the site's is an error here (the screens say it in one sentence), never a crash in the sentences or the
 * map. Checked in `select`, not the fetch: an app's brief and a website's share one query (`keys.brief`), and the fetch is the same
 * for both whichever hook's observer refetches it.
 */
const siteBriefChecked = (raw: SiteBriefView) => { siteBriefVersionSchema.parse(raw); return raw; };

/** A website's brief (the same endpoint as an app's; the server answers with the site Brief). */
export const useSiteBrief = (slug: string, version?: number, enabled = true) =>
  useQuery({
    queryKey: keys.brief(slug, version),
    queryFn: () => callObject<SiteBriefView>(`/projects/${slug}/brief${version ? `?version=${version}` : ''}`, ['data', 'version']),
    select: siteBriefChecked,
    refetchInterval: healing,
    enabled,
  });

/** The website's plan and look (null before the Plan stage), its pages and its uploads. `live`: poll while a job writes. */
export const useSite = (slug: string, live = false, enabled = true) =>
  useQuery({
    queryKey: siteKeys.site(slug),
    // what the screens read (the pages and the uploads) must fit; a payload that doesn't is an error, never a crash
    queryFn: async () => { const raw = await call<unknown>(`/projects/${slug}/site`); siteViewSchema.pick({ pages: true, assets: true }).parse(raw); return raw as SiteView; },
    refetchInterval: live ? 2000 : false, enabled,
  });

/**
 * What visitors sent through the site's forms (the preview's Inbox), parsed: a payload that doesn't fit is an error (one sentence
 * on the screen). No retries: the Inbox says so and offers Try again; it reads again every 5 seconds while it is wanted.
 */
export const useSiteOutbox = (slug: string, enabled = true) =>
  useQuery({
    queryKey: siteKeys.outbox(slug),
    queryFn: async () => outboxMessageSchema.array().parse(await call<unknown>(`/projects/${slug}/site/outbox`)),
    enabled, retry: false, refetchInterval: enabled ? 5000 : false,
  });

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

/** A project's images, an app's and a website's alike (`url`: the API path of each one's bytes, for `srcUrl`). */
export const useAssets = (slug: string, enabled = true) =>
  useQuery({ queryKey: keys.assets(slug), queryFn: () => callList<AssetView>(`/projects/${slug}/assets`), enabled });

/** An upload that hasn't been answered in this long is given up on: a 8 MB image over a slow line still gets a minute. */
const UPLOAD_WAIT = 60_000;
/** What an image's change refreshes: the project's images, and where a website's brief and view carry them. */
const assetsChanged = (qc: ReturnType<typeof useQueryClient>, slug: string) => {
  for (const key of [keys.assets(slug), siteKeys.site(slug), keys.brief(slug)]) void qc.invalidateQueries({ queryKey: key });
};
/**
 * What a request that threw is, for an upload: a StudioError stands as it is (not answering is 0, refused is its status), a wait that ran out is 408, and
 * anything else is a bug and is thrown as one: never "Studio isn’t answering".
 */
export function uploadFailure(e: unknown): unknown {
  if (e instanceof DOMException && e.name === 'TimeoutError') return new StudioError('Studio took too long to save that image', 408);
  return e;
}
/**
 * Uploads a logo or photo (multipart). A failure is a StudioError with the status (0: the server never answered, 408: it took
 * too long) and, for a refusal (400, 413), the API's own sentence about the image.
 */
export function useUploadAsset(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, kind, label = '', alt = '' }: { file: File; kind: 'logo' | 'photo'; label?: string; alt?: string }) => {
      const body = new FormData();
      body.set('file', file); body.set('kind', kind); body.set('label', label); body.set('alt', alt);
      let res: Response;
      try {
        res = await authed(`${BASE}/projects/${slug}/assets`, { method: 'POST', body, signal: AbortSignal.timeout(UPLOAD_WAIT) });
      } catch (e) {
        throw uploadFailure(e);
      }
      return (await answerOf(res, 'That image couldn’t be uploaded')) as AssetView;
    },
    onSuccess: () => { assetsChanged(qc, slug); void qc.invalidateQueries({ queryKey: keys.project(slug) }); },
  });
}

export function usePatchAsset(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, ...body }: { key: string; label?: string; alt?: string; kind?: 'logo' | 'photo' }) => call<AssetView>(`/projects/${slug}/assets/${key}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => assetsChanged(qc, slug),
  });
}

export function useRemoveAsset(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => call<{ ok: true }>(`/projects/${slug}/assets/${key}`, { method: 'DELETE' }),
    onSuccess: () => assetsChanged(qc, slug),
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

/**
 * Runs an app interview's read again (Try again: a read that stalled), or wraps up an older one-question-at-a-time interview in one read ("Finish the brief"). It answers
 * at once with the project (`thinking`); the read runs in the background, and the page follows it with followInterview. 409 for anything else, or while Studio is busy.
 */
export function useRetryInterview(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Project>(`/projects/${slug}/interview/retry`, { method: 'POST' }),
    onSuccess: (p) => { qc.setQueryData(keys.project(slug), p); qc.invalidateQueries({ queryKey: keys.messages(slug) }); },
  });
}

/** Drops the URL and opens the interview instead. */
export function useSwitchToInterview(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Project>(`/projects/${slug}/interview`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio'] }); },
  });
}

/* ---------- streams ---------- */

/** A stream the server had started, cut off before its end (the network failed under it): what was sent may still be running there. */
export class StreamDropped extends Error {}

/** Reads a text/event-stream body frame by frame. A frame that is not JSON (a proxy, a partial write) is logged and skipped: one bad frame never ends the turn. */
export async function* frames(res: Response): AsyncGenerator<unknown> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read().catch((e: unknown) => {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;   // the caller stopped it
      throw new StreamDropped();
    });
    if (done) return;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) !== -1) {
      const frame = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = frame.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
      if (!data) continue;
      let event: unknown;
      try { event = JSON.parse(data); } catch { console.warn('Studio skipped a frame that was not an event:', data.slice(0, 200)); continue; }
      yield event;
    }
  }
}

/** Sends words to the interview at `path` (and what else the body carries) and yields its streamed events. */
async function* streamed(path: string, text: string, signal?: AbortSignal, more: object = {}): AsyncGenerator<InterviewEvent> {
  const res = await authed(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, ...more }), signal });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new StudioError((body as { message?: string }).message ?? 'The interview could not continue', res.status);
  }
  for await (const f of frames(res)) { const e = readInterviewEvent(f); if (e) yield e; else console.warn('Studio skipped an interview event it could not read:', JSON.stringify(f)?.slice(0, 200)); }
}

/**
 * Sends the answers to an app interview's round, all at once (a question left out keeps Studio's pick); Studio reads them in the background and answers at once with the
 * project (`thinking`, interview `working`): the page follows the read with followInterview. A 409 is Studio busy, or a round that was already answered.
 */
export async function sendAnswers(slug: string, body: AnswersBody): Promise<Project> {
  return call<Project>(`/projects/${slug}/answers`, { method: 'POST', body: JSON.stringify(body) });
}

/**
 * Sends an answer and yields the interview's streamed events. `pick`: what the answer picked of the question `message` (an `option`, several `options`, or a
 * `value`: studio-shared `AnswerPick`), so the server applies the effects it stored for it, when they still apply; without it, or when they do not, the words are read as typed.
 * An app's words are taken by where its interview stands (a change to the brief once it is done, more of the description while it is stalled); `target`: the piece they
 * point at, which a change is made to (a website's answer sends none).
 */
export const sendAnswer = (slug: string, text: string, opts: { signal?: AbortSignal; pick?: AnswerPick; target?: Target } = {}) =>
  streamed(`/projects/${slug}/messages`, text, opts.signal, { ...(opts.pick ? { pick: opts.pick } : {}), ...(opts.target ? { target: opts.target } : {}) });

/**
 * Follows the interview run under way for the project (its opening, or a turn another page or tab started) and yields its events: all it has sent so far, then
 * what comes, until it ends. With no run it ends at once. A page reads it as it reads its own turn.
 */
export async function* followInterview(slug: string, signal?: AbortSignal): AsyncGenerator<InterviewEvent> {
  const res = await authed(`${BASE}/projects/${slug}/interview/events`, { signal });
  if (!res.ok) throw new StudioError('Studio’s interview could not be followed', res.status);
  for await (const f of frames(res)) { const e = readInterviewEvent(f); if (e) yield e; else console.warn('Studio skipped an interview event it could not read:', JSON.stringify(f)?.slice(0, 200)); }
}

/**
 * Sends words the person wrote into the brief (a sentence of their own, "Take out: …") and yields the events of their being read:
 * `brief.patch` and `coverage`, then `edit.done`. It is not an answer: no question comes back, no message is made. `target`: the piece of the brief they pointed at.
 */
export const editBrief = (slug: string, text: string, signal?: AbortSignal, target?: Target) => streamed(`/projects/${slug}/brief/edits`, text, signal, target ? { target } : {});

/**
 * Subscribes to a job's events. EventSource reconnects with Last-Event-ID by itself after a drop; a stream that closes
 * for good before the job's `done` (the server ended it, an error status, a restart) is opened again from the last event
 * seen (`?after=`), a little later each time (1 s, 2 s, 4 s … 15 s) for as long as the page wants it, and at once when the
 * browser says it is online again. Callers still drop an event whose `seq` they have had: a first connection replays from
 * the start. Once `done` arrives the stream is closed so it doesn't reconnect forever.
 * `onLive`: what an agent is writing right now (no `seq`: relayed, never stored, never replayed).
 * One stream per job for the whole page: the thread's runs and the Build view's canvas follow the same jobs, and a browser
 * opens few connections to one server at a time. A subscriber that joins a stream already open is given what it has had
 * first, at once; the stream closes when its last subscriber leaves.
 */
export function subscribeJob(id: string, onEvent: (e: StoredJobEvent) => void, onLive?: (e: LiveEvent) => void): () => void {
  let s = streams.get(id);
  if (!s) {
    const made: Shared = { subs: new Set(), events: [], seen: new Set(), stop: () => {} };
    made.stop = openJob(id, (e) => {
      if (!made.seen.has(e.seq)) { made.seen.add(e.seq); made.events.push(e); }   // (what a reconnect sends again is passed on, as it was: callers drop it)
      for (const x of [...made.subs]) x.onEvent(e);
    }, (e) => { for (const x of [...made.subs]) x.onLive?.(e); });
    streams.set(id, (s = made));
  }
  const me = { onEvent, onLive };
  s.subs.add(me);
  for (const e of [...s.events]) if (s.subs.has(me)) onEvent(e);
  const it = s;
  return () => {
    it.subs.delete(me);
    if (it.subs.size || streams.get(id) !== it) return;
    it.stop();
    streams.delete(id);
  };
}
type Shared = { subs: Set<{ onEvent: (e: StoredJobEvent) => void; onLive?: (e: LiveEvent) => void }>; events: StoredJobEvent[]; seen: Set<number>; stop: () => void };
const streams = new Map<string, Shared>();

/** One job's stream, as `subscribeJob` shares it. */
function openJob(id: string, onEvent: (e: StoredJobEvent) => void, onLive?: (e: LiveEvent) => void): () => void {
  let es: EventSource | undefined;
  let last = 0, over = false, timer = 0, tries = 0;
  const open = () => {
    clearTimeout(timer);
    es?.close();
    const stream = es = new EventSource(`${BASE}/jobs/${id}/events${last ? `?after=${last}` : ''}`, { withCredentials: !MOCK });
    stream.onmessage = (m) => {
      tries = 0;
      let e: StoredJobEvent | LiveEvent;
      try { e = JSON.parse(m.data) as StoredJobEvent | LiveEvent; } catch { return; }   // a frame that is not an event is not one: the stream goes on
      if (!('seq' in e) || typeof e.seq !== 'number') {
        onLive?.(e as LiveEvent);
        return;
      }
      last = Math.max(last, e.seq);
      onEvent(e);
      // a `late` done is followed by the last pictures until `late.done`
      if ((e.type === 'done' && !e.late) || e.type === 'late.done') { over = true; stream.close(); }
    };
    stream.onerror = () => { if (stream.readyState === EventSource.CLOSED && !over) timer = window.setTimeout(open, Math.min(15_000, 1000 * 2 ** tries++)); };
  };
  const online = () => { if (!over && es?.readyState === EventSource.CLOSED) { tries = 0; open(); } };
  window.addEventListener('online', online);
  open();
  return () => { over = true; clearTimeout(timer); window.removeEventListener('online', online); es?.close(); };
}
