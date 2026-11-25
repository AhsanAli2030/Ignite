/**
 * The director's schedule as the canvas reads it: when each piece appears, by its key (`revealOf`, the canvas's `reveal`),
 * which page each mapper is on (`mappersOf`), and the app's look as far as there is one (`designOf`). Moved from the
 * app-generator branch's Build theater (build-theater.tsx) so the Build view and the dev page share them; a move's key is
 * the canvas's (its states and action), where the schedule counts moves in order (`e<i>`).
 */
import { machineOf, type Brief, type DesignTokens } from 'studio-shared';
import type { BuildState } from '@/components/studio/build/build-state';
import { machineMoves } from '@/components/studio/spec/workflow-model';
import type { SpecState } from '@/lib/studio/spec-state';
import type { Track } from './agents';
import { firstScene, liveTimes } from './director';
import type { Drafts, Milestones, Schedule, SceneKey } from './types';
import { draftedPages, moveKey } from './world';

/** A page or area being drafted live: it appears when it is first seen (the caller remembers when). */
export const DRAFTED = -1;

/**
 * `film`: the interview's film as the world draws it (lib/studio/brief/film.ts `Film`), when it does: its modules, and the module each
 * workflow belongs to. Its workflows are laid out in a lane per module (`lane:<module>`, with the module's one-step actions as
 * `flows:<module>`), timed here with the workflows they hold.
 */
export type RevealInput = {
  schedule: Schedule; m: Milestones; t: number; spec: SpecState; drafts: Drafts; build: BuildState | null;
  film?: { modules: { key: string }[]; flows: Record<string, { module: string }> } | null;
};

/** When each thing on the canvas appears, by key, from the schedule and the live scenes. */
export function revealOf(th: RevealInput): Record<string, number> {
  const r: Record<string, number> = {};
  const R = th.schedule.reveal;
  const min = (xs: number[]) => (xs.length ? Math.min(...xs) : Number.POSITIVE_INFINITY);
  const first = (k: SceneKey) => th.schedule.beats.find((x) => x.scene === k)?.start;
  for (const x of R.data.tables) r[`table:${x.id}`] = x.at;
  for (const x of R.data.relations) r[`rel:${x.id}`] = x.at;
  r.base = R.data.baseAt;
  // the database's heading: there while the camera arrives when it is the first scene, else from its scene's first beat (a live wait on it
  // included: it is being created) or its first table, whichever comes first
  r['region:data'] = firstScene(th.schedule) === 'data' ? 0 : Math.min(first('data') ?? Number.POSITIVE_INFINITY, min(R.data.tables.map((x) => x.at)));
  for (const m of R.flows.machines) {
    r[`flow:${m.key}`] = m.at;
    for (const s of m.states) r[`state:${m.key}:${s.id}`] = s.at;
    // the schedule counts a machine's moves in order (e0, e1 …): the canvas knows each by where it goes
    const mm = th.spec.workflows[m.key] ? machineOf(th.spec.workflows[m.key]) : null;
    const moves = mm ? machineMoves(mm) : [];
    for (const v of m.moves) {
      const mv = moves[Number(v.id.slice(1))];
      if (mv) r[moveKey(m.key, mv.from, mv.t.to, mv.t.action)] = v.at;
    }
    if (m.tokenAt !== null) r[`token:${m.key}`] = m.tokenAt;
  }
  r['flows:other'] = R.flows.otherAt;
  r['region:workflows'] = min([...R.flows.machines.map((m) => m.at), R.flows.otherAt]);
  // the film's lanes: each with its first workflow (one with none, with the one-step actions), its one-step actions with the other flows
  // (a run compiled from its Brief has them all settled from the start: the interview's film drew them)
  if (th.film) {
    const at = new Map<string, number>();
    for (const m of R.flows.machines) {
      const k = th.film.flows[m.key]?.module;
      if (k) at.set(k, Math.min(at.get(k) ?? Number.POSITIVE_INFINITY, m.at));
    }
    for (const { key } of th.film.modules) {
      r[`lane:${key}`] = Math.min(at.get(key) ?? Number.POSITIVE_INFINITY, R.flows.otherAt);
      r[`flows:${key}`] = R.flows.otherAt;
    }
  }
  r['look:direction'] = R.look.directionAt;
  for (const s of R.look.swatches) r[`look:swatch:${s.id}`] = s.at;
  r['look:type'] = R.look.typeAt;
  r['look:name'] = R.look.nameAt;
  r['look:card'] = R.look.cardAt;
  r['look:wash'] = R.look.washAt;
  r['region:look'] = Math.min(first('look') ?? Number.POSITIVE_INFINITY, R.look.directionAt);
  r.counts = R.demo.countsAt;
  r['region:demo'] = Math.min(first('demo') ?? Number.POSITIVE_INFINITY, R.demo.countsAt);
  // a table's demo rows panel (`seed:<Model>`) and each row typed in it; a table the director has not timed (it times the tables it has sized) keeps its
  // panel shut, never opened by the canvas on its own
  for (const x of R.demo.panels) r[`seed:${x.id}`] = x.at;
  for (const m of th.spec.order) r[`seed:${m}`] ??= Number.POSITIVE_INFINITY;
  for (const x of R.demo.rows) r[`demo:${x.model}:${x.i}`] = x.at;
  for (const p of R.demo.people) r[`person:${p.id}`] = p.at;
  // the site map: drafted pages are there as soon as they are drafted; the frame's pages when the scene shows them
  const live = liveTimes(th.schedule, th.m);
  const drafting = !th.m.frame && draftedPages(th.drafts.screens).length > 0;
  const pagesAt = drafting ? DRAFTED : Math.max(live.sitemap, th.m.frame ?? live.sitemap);
  r['region:pages'] = drafting ? Math.min(th.t, live.sitemap) : live.sitemap;
  const pages = th.spec.screens?.pages ?? draftedPages(th.drafts.screens);
  const firstOf = new Map<string, number>();
  pages.forEach((p, i) => {
    const at = drafting ? DRAFTED : pagesAt + Math.min(i, 40) * 45;
    r[`page:${p.id}`] = at;
    if (!firstOf.has(p.surface)) firstOf.set(p.surface, at);
  });
  for (const [surface, at] of firstOf) r[`area:${surface}`] = at === DRAFTED ? DRAFTED : Math.max(0, at - 250);
  // pages the build added that the plan didn't have
  for (const b of th.build?.pages ?? []) if (r[`page:${b.id}`] === undefined) r[`page:${b.id}`] = pagesAt;
  return r;
}

/** Which page each mapper is on, from its own line ("Mapping Find your pet, Browse pets"). */
export function mappersOf(spec: SpecState, tracks: Track[]): Record<string, string> {
  const pages = spec.screens?.pages ?? [];
  const key = (x: string) => x.toLowerCase().replace(/\{[^}]*\}/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const byTitle = new Map<string, string>();
  for (const p of pages) { byTitle.set(key(p.title), p.id); byTitle.set(key(p.id), p.id); }
  const out: Record<string, string> = {};
  for (const tr of tracks) {
    if (tr.group !== 'map' || tr.state !== 'working' || !tr.id.startsWith('map-')) continue;
    const names = (tr.task ?? '').replace(/^mapping\s+/i, '').split(/,\s*|\s+and\s+/);
    for (const n of names) { const id = byTitle.get(key(n)); if (id) out[id] = tr.label; }
  }
  return out;
}

/** The app's look, as far as there is one: the run's, else the build's, else the Brief's, else what is being drawn. */
export function designOf(spec: SpecState, build: BuildState | null, brief: Brief | null, drafts: Drafts): DesignTokens | null {
  return spec.look?.design ?? build?.design ?? (brief?.look?.tokens as DesignTokens | undefined) ?? drafts.look ?? null;
}
