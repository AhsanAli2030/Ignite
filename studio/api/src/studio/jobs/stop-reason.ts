/**
 * Why a build stopped, and whether it can continue from there. A page-writers run says why itself
 * (`<jobDir>/stop.json`, studio/builder/src/stop.ts); the worker knows the rest (the person's Stop, the limits, a
 * stall, a restart). A stopped build can continue — keeping what it had accepted — while the spec it stood on is
 * unchanged and nothing came after it.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { SPECS, jobDir } from '../paths';
import { cleanReason, fingerprint, specBasis, UNWRITTEN_PAGE, type StopInfo, type StopKind } from '../shared';

/** `page`: the page it was stuck on (an app's page id, a website's path); `reason`: why, for the owner, when a fixer said. */
export type Stop = { kind: StopKind; message: string; detail?: string; page?: string; reason?: string };

const read = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** What the run wrote about its stop, if it did: its `reason` read as every reason is (plain, cut), its `page` a plain id or path. */
export function readStop(dir: string): Stop | null {
  const s = read(path.join(dir, 'stop.json')) as Stop | null;
  if (!s || typeof s.kind !== 'string' || typeof s.message !== 'string') return null;
  const { page, reason, ...rest } = s;
  const why = cleanReason(reason);
  return { ...rest, ...(typeof page === 'string' && page.trim() ? { page: page.trim().slice(0, 200) } : {}), ...(why ? { reason: why } : {}) };
}

/**
 * What a runner that gave up (exit 2) gave up on, as the words the job carries (its error, its details, its summary). "Still has problems
 * after its fix rounds" (`gaveUp`) is true only of a check that stayed failed (`unresolved`); any other stop (the site didn't start, a limit)
 * is told by what the runner wrote about it itself, and when it wrote nothing, by the words that kind always has (`stopSummary`): so the
 * details agree with the sentence the screen shows, whatever the runner said.
 */
export function gaveUpWords(said: Stop | null, gaveUp: string, tail: string, limits: { costUsd: number; minutes: number }): { message: string; summary: string; kind: StopKind } {
  const kind = said?.kind ?? 'unresolved';
  if (kind === 'unresolved') return { message: `${gaveUp}${tail ? `: ${tail}` : '.'}`.slice(0, 900), summary: gaveUp, kind };
  const own = said!.message.trim() || stopSummary(kind, { ok: false, ready: 0, total: 0 }, limits);
  return { message: own.slice(0, 900), summary: own.slice(0, 300), kind };
}

/** The exit code alone, for runs that wrote nothing (the single-session Builder, a crash). */
export function fromExit(code: number, tail: string): Stop {
  return code === 2
    ? { kind: 'unresolved', message: `The build stopped before its checks passed${tail ? `: ${tail}` : '.'}` }
    : { kind: 'crash', message: `The builder stopped unexpectedly (exit ${code})${tail ? `: ${tail}` : '.'}` };
}

/** The spec on disk, fingerprinted exactly as the builder fingerprints it when it saves progress. */
function basisOnDisk(slug: string): string {
  const dir = path.join(SPECS, slug);
  const wfDir = path.join(dir, 'workflows');
  const workflows = existsSync(wfDir) ? Object.fromEntries(readdirSync(wfDir).filter((f) => f.endsWith('.json')).sort().map((f) => [f, read(path.join(wfDir, f))])) : {};
  return specBasis({ screens: read(path.join(dir, 'screens.json')), workflows, manifest: read(path.join(dir, `${slug}.manifest.json`)) });
}

export type Resume = { ok: boolean; ready: number; total: number; why?: string; fromManifest?: boolean };

/**
 * Whether a stopped build can continue from where it stopped, and what it keeps. `latest`: it is the project's most
 * recent job (a spec edited or a build run since makes its pages stale).
 */
export function resumeInfo(j: { id: string; kind: string; status: string; startedAt: Date | null }, slug: string, latest: boolean): Resume {
  const none: Resume = { ok: false, ready: 0, total: 0 };
  if (j.kind !== 'BUILD' || (j.status !== 'FAILED' && j.status !== 'CANCELLED')) return none;
  if (!latest) return { ...none, why: 'A newer build or a change to the spec came after this one, so it can only be built again.' };
  const progress = read(path.join(jobDir(j.id), 'progress.json')) as { v?: number; basis?: string; total?: number; pieces?: { kind: string }[] } | null;
  if (progress?.v === 1 && Array.isArray(progress.pieces)) {
    const ready = progress.pieces.filter((p) => p.kind === 'page').length;
    const total = progress.total ?? ready;
    if (progress.basis !== basisOnDisk(slug)) return { ...none, ready, total, why: 'The spec changed since this build stopped, so it can only be built again.' };
    if (!progress.pieces.length) return { ...none, total, why: 'Nothing was finished before it stopped.' };
    return { ok: true, ready, total };
  }
  // from before progress was kept: a build that stopped after writing the app left every page in its manifest
  const file = path.join(SPECS, slug, `${slug}.manifest.json`);
  if (j.startedAt && existsSync(file) && statSync(file).mtimeMs > j.startedAt.getTime()) {
    const text = readFileSync(file, 'utf8');
    const m = read(file) as { frontend?: { pages?: { view?: unknown }[] } } | null;
    const pages = (m?.frontend?.pages ?? []).filter((p) => p.view);
    if (pages.length && !text.includes(UNWRITTEN_PAGE)) {
      const screens = read(path.join(SPECS, slug, 'screens.json')) as { pages?: unknown[] } | null;
      return { ok: true, ready: pages.length, total: screens?.pages?.length ?? pages.length, fromManifest: true };
    }
  }
  return { ...none, why: 'Nothing was kept from this build.' };
}

/** One line for the Build page and the job's summary. */
export function stopSummary(kind: StopKind, r: Resume, limits: { costUsd: number; minutes: number }): string {
  const kept = r.ok ? ` — ${r.ready} of ${r.total} page${r.total === 1 ? '' : 's'} are written and kept` : '';
  switch (kind) {
    case 'user':
      return `You stopped the build${kept}.`;
    case 'cost':
      return `The build reached its $${limits.costUsd} cost limit${kept}.`;
    case 'time':
      return `The build reached its ${limits.minutes}-minute limit${kept}.`;
    case 'stall':
      return `Claude stopped answering — your plan's usage limit was probably reached${kept}.`;
    case 'restart':
      return `The Studio API restarted while the build ran${kept}.`;
    case 'setup':
      return 'Claude access isn’t set up, so the build couldn’t start.';
    case 'spec':
      return 'The spec isn’t ready to build: approve its data model and look first.';
    case 'generator':
      return `The generator couldn’t turn the pages into an app${kept}.`;
    case 'start':
      return `The site didn’t start${kept}.`;
    case 'unresolved':
      return `The build met a problem it couldn’t fix by itself${kept}.`;
    default:
      return `Studio hit an unexpected error${kept}.`;
  }
}

/**
 * Why a build stopped, as a clause that finishes "The build stopped: …" (the Build page's ErrorCard, when no one page is to
 * blame). `said`: what the run's own stop.json gave, for a stop it knew the cause of (an `unresolved` one without it says that
 * a check fails: it only says so when one did). None for the person's Stop, missing setup, an unready spec and a kind it does
 * not know: the page then says only that it stopped.
 */
export function stopReason(kind: StopKind, limits: { costUsd: number; minutes: number }, said?: unknown): string | undefined {
  switch (kind) {
    case 'time':
      return `it reached its ${limits.minutes}-minute limit`;
    case 'cost':
      return `it reached its $${limits.costUsd} limit`;
    case 'stall':
      return 'Claude stopped answering; your plan’s limit was probably reached';
    case 'restart':
      return 'Studio restarted while it ran';
    case 'generator':
      return 'the generator couldn’t turn the pages into an app';
    case 'crash':
      return 'Studio hit a problem of its own';
    case 'start':
      return 'the site didn’t start';
    case 'unresolved':
      return cleanReason(said) ?? 'one of its checks still fails';
    default:
      return undefined;
  }
}

/**
 * The `stop` of a build's `done` event: how it ended, whether it can continue, and why (the clause for "The build stopped: …",
 * and the page it was stuck on when its run said). `r`: what an app's stopped build keeps (a website's has none: a rebuild keeps
 * every part already written, so it can go on unless Claude is not set up). `said`: what the run's own stop.json gave.
 */
export function stopInfo(kind: StopKind, r: Resume | undefined, limits: { costUsd: number; minutes: number }, message: string, said: Pick<Stop, 'page' | 'reason'> = {}): StopInfo {
  const reason = stopReason(kind, limits, said.reason);
  return {
    kind, resumable: r ? r.ok : kind !== 'setup', ...(r ? { ready: r.ready, total: r.total } : {}), detail: message.slice(0, 600),
    ...(reason ? { reason } : {}), ...(said.page ? { page: said.page } : {}),
  };
}

export type Simplified = { id: string; title: string; path?: string; kind: 'page' | 'chrome' };

/**
 * The pages and headers a build simplified to keep going (`<jobDir>/simplified.json`, written by the page writers'
 * run), still as the build left them: one a change has redesigned since no longer matches its fingerprint, and drops
 * off the Build page's list.
 */
export function simplifiedOf(jobId: string, slug: string): Simplified[] {
  const list = read(path.join(jobDir(jobId), 'simplified.json')) as (Simplified & { sig?: string })[] | null;
  if (!Array.isArray(list) || !list.length) return [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
  const fe = (read(path.join(SPECS, slug, `${slug}.manifest.json`)) as any)?.frontend;
  if (!fe) return [];
  return list
    .filter((x) => {
      const now = x.kind === 'page' ? (fe.pages ?? []).find((p: { id: string }) => p.id === x.id) : fe.surfaces?.[x.id]?.chrome;
      return now !== undefined && fingerprint(now) === x.sig;
    })
    .map(({ id, title, path: at, kind }) => ({ id, title, kind, ...(at ? { path: at } : {}) }));
}
