'use client';

/**
 * The project's copy that runs in this browser (runtime.ts), for the App tab: started in the background as soon as the server says it
 * is ready (builds in sandboxes: `preview.browser`), while the sandbox still serves the app on screen; the App tab then switches to it
 * without a visible change, and the sandbox stops (`handover`). Kept for the tab's life, not the view's: going to the Brief and back finds
 * it running. Saved every few minutes, when the tab is hidden or closed, and before a change is asked for (so the change is made to
 * this data). Only in a cross-origin isolated Studio (STUDIO_ISOLATED: a WebContainer needs it); elsewhere `isolated` is false and the
 * App tab works as before.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { isWorking, onBeforeChange } from '@/lib/studio/api';
import type { Project } from '@/lib/mock/studio/schemas';
import { buildKit, fetchManifest, snapshot, start, warm, warmUp, type Manifest, type Running } from './runtime';

export type CopyState =
  | { at: 'off' }
  | { at: 'starting'; step: string }
  | { at: 'running'; url: string; savedAt: string | null }
  | { at: 'failed'; why: string };

/** How long the copy waits for the server's production build of the project before compiling it here instead (ms). */
const PREBUILD_WAIT_MS = 150_000;
const AUTOSAVE_MS = 3 * 60_000;
/** How long starting the copy may take once its packages and files are ready (ms). */
const START_MS = 3 * 60_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The copy's server output, newest last (kept short): what "it couldn't start" and a support question read. */
const log: string[] = [];
const logLine = (l: string) => { log.push(l); if (log.length > 400) log.splice(0, log.length - 400); };
export const copyLog = () => log.slice();
if (typeof window !== 'undefined') (window as unknown as { __studioCopyLog: () => string[] }).__studioCopyLog = copyLog;

let cur: { slug: string; gen: number; running?: Running; kind: 'app' | 'site'; state: CopyState; readyAt: number | null } | null = null;
let gens = 0;
const subs = new Set<() => void>();
const OFF: CopyState = { at: 'off' };
const emit = () => subs.forEach((f) => f());
const set = (gen: number, state: CopyState) => {
  if (!cur || cur.gen !== gen) return;
  cur = { ...cur, state };
  emit();
};

/** Saves the copy's data (an app's), when it runs. */
async function save(): Promise<void> {
  const c = cur;
  if (!c?.running || c.kind !== 'app' || c.state.at !== 'running') return;
  const r = await c.running.save();
  if (cur?.gen === c.gen && cur.state.at === 'running') set(c.gen, { ...cur.state, savedAt: r.savedAt });
}

function stop() {
  cur?.running?.stop();
  if (cur) onBeforeChange(cur.slug, null);
  cur = null;
  emit();
}

async function launch(slug: string, live: boolean, readyAt: number | null) {
  stop();
  const gen = ++gens;
  cur = { slug, gen, kind: 'app', readyAt, state: { at: 'starting', step: 'Getting it ready for your browser' } };
  emit();
  try {
    warmUp();
    let m: Manifest = await fetchManifest(slug);
    if (m.unsupported) throw new Error(m.unsupported);
    cur = { ...cur, kind: m.kind };
    while (!m.chunks) {
      if (m.buildError) throw new Error(m.buildError);
      set(gen, { at: 'starting', step: 'Preparing its packages' });
      if (!m.building) m = await buildKit(slug);
      await sleep(4000);
      m = await fetchManifest(slug);
      if (cur?.gen !== gen) return;
    }
    for (const until = Date.now() + PREBUILD_WAIT_MS; !m.prebuilt && m.prebuilding && Date.now() < until;) {
      await sleep(2000);
      m = await fetchManifest(slug);
    }
    if (cur?.gen !== gen) return;
    // the sandbox still serves the app: its data as it is now comes along (taken while this copy's website starts)
    log.length = 0;
    // (a container that never comes up is not waited for forever: it says so, and can be tried again)
    let stalled: ReturnType<typeof setTimeout> | undefined;
    const running = await Promise.race([
      start(slug, m, (step) => set(gen, { at: 'starting', step }), logLine, live ? { beforeData: () => snapshot(slug) } : {}),
      new Promise<never>((_, no) => { stalled = setTimeout(() => no(new Error('it took too long to start')), START_MS); }),
    ]).finally(() => clearTimeout(stalled));
    if (cur?.gen !== gen) { running.stop(); return; }
    cur = { ...cur, running };
    set(gen, { at: 'running', url: running.url, savedAt: null });
    if (m.kind === 'app') onBeforeChange(slug, save);
  } catch (e) {
    set(gen, { at: 'failed', why: (e as Error).message });
  }
}

if (typeof window !== 'undefined') {
  setInterval(() => void save().catch(() => undefined), AUTOSAVE_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void save().catch(() => undefined); });
  window.addEventListener('pagehide', () => void save().catch(() => undefined));
}

/** Starts it again after it couldn't start. */
export const retryCopy = (slug: string, live: boolean, readyAt: number | null) => void launch(slug, live, readyAt);

/** The App tab shows the sandbox again (a job works on the project): the copy stops. */
export const stopCopy = (slug: string) => { if (cur?.slug === slug) stop(); };

/** Whether this Studio can run a project in its own page (a WebContainer needs the page cross-origin isolated). */
export const canRunHere = () => typeof window !== 'undefined' && window.crossOriginIsolated === true;

const warmed = new Set<string>();

/**
 * Runs the copy of `slug` for this tab (once, where the project is read: the workspace frame, the /run page): its packages mounted
 * while its build still runs; started when the server has it ready (the sandbox still serving the app) or when nothing else serves
 * it; left alone while a job works on the project (it was saved first: useRequestChange; the view stops it once the sandbox shows the
 * app, `stopCopy`), and started again from the version that job makes. `always`: started even where projects run on a server (the
 * /run page of a Studio that builds on its own computer).
 */
export function useBrowserCopyDriver(slug: string, p: Project | undefined, o: { always?: boolean } = {}) {
  const isolated = canRunHere();
  const browser = p?.preview?.browser ?? null;
  const runtime = p?.preview?.runtime ?? 'server';
  const working = isWorking(p);
  // its packages, as soon as the tab knows it will run here
  const warmNow = isolated && !!p?.browserBuilds && (working || !!p.preview);
  useEffect(() => {
    if (!warmNow || warmed.has(slug)) return;
    warmed.add(slug);
    void warm(slug);
  }, [warmNow, slug]);
  // ready to take over (the sandbox still serves the app), or nothing else serves it any more
  const wanted = isolated && !!p?.preview && !working && (browser === 'ready' || runtime === 'browser' || (!!o.always && !browser));
  const fresh = browser === 'ready';
  const readyAt = fresh ? p?.preview?.browserAt ?? null : null;
  useEffect(() => {
    if (!wanted) return;
    // already running (or starting) for this project, and no newer version is ready: kept
    const newer = fresh && cur?.slug === slug && cur.readyAt !== readyAt;
    if (cur?.slug === slug && cur.state.at !== 'failed' && !newer) return;
    void launch(slug, fresh, readyAt);
  }, [slug, wanted, fresh, working, readyAt]);
}

/** The copy of `slug` in this tab, as it is now (use-browser-copy's driver runs it). */
export function useBrowserCopy(slug: string, p: Project | undefined) {
  const state = useSyncExternalStore(
    (f) => { subs.add(f); return () => { subs.delete(f); }; },
    () => (cur?.slug === slug ? cur.state : OFF),
    () => OFF,
  );
  const fresh = p?.preview?.browser === 'ready';
  return { state, isolated: canRunHere(), save, retry: () => retryCopy(slug, fresh, fresh ? p?.preview?.browserAt ?? null : null) };
}
