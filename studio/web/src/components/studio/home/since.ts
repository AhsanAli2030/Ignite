'use client';

/**
 * What "Since you were here" says (spec 2026-11-17-studio-home-alive-design.md §6), worked out in the browser from the projects Home already has.
 *
 * Four kinds of line, most important first: what needs the person (a build that stopped, a plan that did not finish), what is ready for them (a plan to
 * read, a brief to approve), what finished while they were away (went live), what is under way. The first, second and last come from the status itself and
 * need nothing kept: they stay until dealt with or done. "Finished" is the one that needs memory: a project that differs from its snapshot (the status, the
 * last build, the plan, as they were when the person last opened it or used its line) and is live now has news. `updatedAt` is not used: it does not move
 * when a build or a plan finishes. At most four lines are drawn; every one is built from the project's own fields and says nothing it does not know.
 *
 * `ponytail`: the snapshots are per browser (localStorage), not per account; a server-side "last seen" is the upgrade if people use two devices. Storage
 * can be empty, full, blocked or hold something else: Home is then right without it (no snapshot yet reads as "Waiting for you", first two kinds only).
 */
import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import type { Project } from '@/lib/mock/studio/schemas';
import { jobStatus, projectStatus } from '@/lib/mock/studio/schemas';
import { viewLabel } from '@/lib/studio/views';

/* ---------------- the snapshot ---------------- */
const snapSchema = z.object({
  status: projectStatus,
  build: z.object({ id: z.string(), status: jobStatus }).nullable(),
  plan: z.object({ number: z.number(), status: jobStatus }).nullable(),
});
export type Snap = z.infer<typeof snapSchema>;
type Kept = Record<string, Snap>;

const KEY = 'studio-home-seen';
export const snapOf = (p: Project): Snap => ({
  status: p.status,
  build: p.lastBuild ? { id: p.lastBuild.id, status: p.lastBuild.status } : null,
  plan: p.spec ? { number: p.spec.number, status: p.spec.status } : null,
});
const sameSnap = (a: Snap, b: Snap) => JSON.stringify(a) === JSON.stringify(b);
const liveish = (s: string) => s === 'LIVE' || s === 'STOPPED';
const asLive = (s: Snap): Snap => (liveish(s.status) ? { ...s, status: 'LIVE' } : s);   // Simple calls both Live: an app that went to sleep is not news
/** The project is not as the person last saw it: its status, its last build or its plan has changed. */
const differs = (a: Snap, b: Snap) => !sameSnap(asLive(a), asLive(b));

/** What is kept, entry by entry (an entry that is not a snapshot is dropped, not trusted); null when nothing usable is kept, or storage cannot be read. */
function readKept(): Kept | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return null;
    const kept: Kept = {};
    for (const [slug, v] of Object.entries(raw)) { const s = snapSchema.safeParse(v); if (s.success) kept[slug] = s.data; }
    return Object.keys(kept).length ? kept : null;
  } catch { return null; }
}
const writeKept = (kept: Kept) => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* full or blocked: Home goes on without */ } };

/** The person has seen this project as it is now: they opened it (the workspace says so, as it changes) or used its line. */
export function seen(p: Project) {
  const kept = readKept() ?? {}, now = snapOf(p);
  if (!kept[p.slug] || !sameSnap(kept[p.slug], now)) writeKept({ ...kept, [p.slug]: now });
}

/* ---------------- the lines ---------------- */
export type Kind = 'needs' | 'ready' | 'done' | 'busy';
export type SinceLine = {
  /** Changes with what the line says (the project, its status, its build and plan): it keys the list, and Gather says each line once. */
  key: string;
  kind: Kind;
  p: Project;
  /** What is true of the project, in a sentence (its name is its own element). */
  text: string;
  /** The one action, a verb and an object; the line opens `homeHref(p)`, the view the project's status says. */
  act: string;
  /** The status glyph (`ring` and `live` are drawn, the rest are Phosphor) and its tone. */
  glyph: { icon: string; tone: 'danger' | 'success' | 'heat' | 'muted' };
};
const RANK: Record<Kind, number> = { needs: 0, ready: 1, done: 2, busy: 3 };
export const MAX_LINES = 4;

function lineOf(p: Project, snap: Snap | undefined): Omit<SinceLine, 'key' | 'p'> | null {
  const b = p.lastBuild;
  switch (p.status) {
    case 'FAILED': {
      const verb = b?.status === 'CANCELLED' ? 'was stopped' : 'failed', st = b?.stop;
      return { kind: 'needs', act: 'Open the build', glyph: { icon: 'warning-octagon', tone: 'danger' },
        text: b ? `Build ${b.number} ${verb}${st?.page ? ` at ${st.page}` : ''}.${st?.total ? ` ${st.ready} of ${st.total} pages made.` : ''}` : 'It needs a fix.' };
    }
    case 'SPEC_FAILED': return { kind: 'needs', act: 'Open the plan', glyph: { icon: 'warning', tone: 'danger' }, text: 'The plan didn’t finish.' };
    case 'SPEC_READY': return { kind: 'ready', act: 'Read the plan', glyph: { icon: 'list-checks', tone: 'muted' }, text: 'The plan is ready to read.' };
    case 'DRAFTING': return p.briefReady ? { kind: 'ready', act: 'Read the brief', glyph: { icon: 'note-pencil', tone: 'muted' }, text: 'The brief is ready to approve.' } : null;
    case 'BUILDING': return { kind: 'busy', act: 'Watch the build', glyph: { icon: 'live', tone: 'heat' }, text: b ? `Build ${b.number} is under way.` : 'It is being built.' };
    case 'SPECCING': return { kind: 'busy', act: 'Watch the plan', glyph: { icon: 'ring', tone: 'heat' }, text: 'The plan is being written.' };
    case 'READY': return { kind: 'busy', act: 'Open the plan', glyph: { icon: 'circle-half', tone: 'muted' }, text: 'The brief is approved. The plan is next.' };
    case 'LIVE': case 'STOPPED':
      if (snap && differs(snap, snapOf(p))) return { kind: 'done', act: `Open the ${viewLabel(p, 'app').toLowerCase()}`, glyph: { icon: 'check-circle', tone: 'success' }, text: b ? `It is live. Build ${b.number} passed.` : 'It is live.' };
      return p.changing ? { kind: 'busy', act: 'Watch the change', glyph: { icon: 'live', tone: 'heat' }, text: 'A change is being made.' } : null;
    default: return null;   // archived, or a status this Studio does not know
  }
}

/** At most `MAX_LINES`, most important first, the newest change first among equals; with no snapshot, only what needs the person and what is ready for them. */
export function linesOf(projects: Project[], kept: Kept | null): SinceLine[] {
  return projects
    .flatMap((p) => {
      const l = lineOf(p, kept?.[p.slug]);
      if (!l || (!kept && RANK[l.kind] > RANK.ready)) return [];
      const key = [p.slug, p.status, p.lastBuild?.id ?? '', p.spec?.number ?? ''].join(':');
      return [{ ...l, key, p }];
    })
    .sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.p.updatedAt.localeCompare(a.p.updatedAt))
    .slice(0, MAX_LINES);
}

/**
 * The lines for these projects. The snapshots are read when Home opens (a visit is read against what the person had seen when it began, not against
 * itself); a project with none is taken as it is now, so its news starts from here. The title says which it is: with no snapshot at all, only what waits.
 */
export function useSince(projects: Project[]): { title: string; lines: SinceLine[] } {
  const [kept] = useState(readKept);
  useEffect(() => {
    const now = readKept() ?? {};
    const added = projects.filter((p) => !now[p.slug]);
    if (added.length) writeKept({ ...now, ...Object.fromEntries(added.map((p) => [p.slug, snapOf(p)])) });
  }, [projects]);
  return useMemo(() => ({ title: kept ? 'Since you were here' : 'Waiting for you', lines: linesOf(projects, kept) }), [projects, kept]);
}

/** What Gather says of a line: "Name: what is true", the first sentence only (one short line), in the shape of the line it says when a tile is dropped on it (`lineAbout`). */
export const saidOf = (l: SinceLine) => { const first = l.text.split(/(?<=\.)\s/)[0]; return `${l.p.name}: ${first[0].toLowerCase()}${first.slice(1)}`; };
