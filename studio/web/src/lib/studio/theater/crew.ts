/**
 * The crew of the Pages Studio (plan "a full-screen Build stage" §4): the agents at work right now and what each works on, for the characters
 * that stand on those pages (components/studio/characters/crew-layer.tsx). One writer for each writer at work, on the page it is writing (else
 * the page it just put, while the checker reads it; else the next of its own pages); a fixer for each page being fixed (three at most, as the
 * Build runs them); a mapper for each mapper at work, on the first of its pages still to be mapped. The checker and the pages the Build writes
 * straight from the plan (`recipe`, `fallback`) have no one. Pure: read from the theater at its clock (agents.ts `agentTracks`, fold.ts
 * `foldBuilds`), so a replay shows who was at work then.
 *
 * Newer runs say where each agent works (`build.agent` `page` and `pages`, carried on its track): read as they are. An older run is read from
 * what it has: the pages' `by` and states, the writers' drafts, and the words of the lanes ("Writing Invoices", "Mapping Bookings, Pets +1").
 */
import type { BuildPage, BuildState } from '@/components/studio/build/build-state';
import { plainTitle } from '@/components/studio/theater/pages';
import type { Track } from './agents';
import { atOf } from './timeline';
import type { Drafts } from './types';
import type { Theater } from './use-theater';

export type CrewKind = 'writer' | 'fixer' | 'mapper';
/** How a member looks while it works (the creature's moods, and Kiln's Cinder's): a writer works, a mapper listens, a fixer is concerned first. */
export type CrewMood = 'working' | 'listening' | 'help';

export type CrewMember = {
  /** Stable while it works: its job's id and its lane's (`<build>:w3`, `<build>:fixer:<page>`, `<spec>:map-2`). */
  id: string;
  kind: CrewKind;
  /** Its agent's lane (`w3`, `r1`, `fixer`, `map-2`). */
  lane: string;
  /** What it stands on: `page:<id>`, or `area:<surface>` (a writer of the area's header and footer). */
  on: string;
  /** The page's id (null on an area). */
  page: string | null;
  /** Who it is ("Writer 3", "Fixer", "Mapper 2") and what it is doing ("Writing Invoices"). */
  name: string;
  doing: string;
  /** Its words on the board: "Writer 3 · Writing Invoices", "Fixer · Fixing Bookings", "Mapping Bookings". */
  label: string;
  mood: CrewMood;
  /** The mood it arrives in, for its first moments: a fixer looks at what it found, concerned, then works. */
  arriving?: CrewMood;
  /** A writer's work on what it stands on: writing it (or about to: its next page), or the page it put while the checker reads it. */
  how?: 'writing' | 'next' | 'put';
  /** How many more agents work on what it stands on (a website's card has one figure for its whole team: "+3" by its words). */
  helpers?: number;
};

/** The site map as the mappers see it at the clock. */
export type CrewSiteMap = {
  /** Its pages (the plan's, else the planner's draft): their ids and titles, for the mappers' words and an older lane's names. */
  pages: readonly { id: string; title: string }[];
  /** The pages mapped by then, by id (`Milestones.mapAt` as of the clock: the theater's `m.mapAt`). */
  mapped: Readonly<Record<string, unknown>>;
};

/** The run's jobs, for the members' ids: the Build at work (the newest one started by the clock) and the Spec, whose mappers map the site map. */
export type CrewJobs = { build?: string | null; spec?: string | null };

/** At most this many fixers work at once (pages-run.ts `FIXERS`): an older run's pages are read for no more. */
export const MAX_FIXERS = 3;

const WRITER = /^([wr])(\d+)$/;
/** A page's `by` that is a fixer at work: `fixer:<try>` once a fix was put, or the fix model's word while one works ("Sonnet"); never a writer or the plan. */
const fixedBy = (by?: string) => !!by && !/^(?:[wr]\d+|recipe|fallback|restored|change)$/.test(by);
const busy = (p: BuildPage | undefined) => !!p?.state && p.state !== 'planned';
/** A title as the lanes and the board say it ("Invoice {number}" → "Invoice"). */
const words = (title: string, id: string) => plainTitle({ title, id });
const key = (x: string) => x.toLowerCase().replace(/\{[^}]*\}/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** The title a lane's words name after their verb ("Writing Invoices" → "Invoices"), or null. */
const named = (text: string | undefined, verbs: RegExp) => { const m = verbs.exec(text ?? ''); return m ? m[1].trim() : null; };

export function crewOf(build: BuildState | null, tracks: readonly Track[], drafts: Drafts['pages'] | null | undefined, sitemap: CrewSiteMap, jobs: CrewJobs = {}): CrewMember[] {
  const pages = build?.pages ?? [];
  const page = new Map(pages.map((p) => [p.id, p]));
  const plan = new Map(sitemap.pages.map((p) => [p.id, p]));
  const titleOf = (id: string) => { const p = page.get(id) ?? plan.get(id); return p ? words(p.title, id) : words(id, id); };
  const B = jobs.build || 'build', S = jobs.spec || 'spec';
  const writers: CrewMember[] = [], fixers: CrewMember[] = [], mappers: CrewMember[] = [];

  for (const tr of tracks) {
    if (tr.state !== 'working') continue;
    if (tr.group === 'pages' && tr.id.startsWith('b:')) {
      const lane = tr.id.slice(2), w = WRITER.exec(lane);
      if (!w) continue;   // the checker (no AI), the fixer (below), the planner
      const at = writerAt(lane, tr, pages, drafts);
      if (!at) continue;   // an older run's writer before its first page: nothing says where it is yet
      const name = w[1] === 'w' ? `Writer ${w[2]}` : `Fresh writer ${w[2]}`;
      const doing = at.on.startsWith('area:') ? 'Header and footer'
        : at.how === 'writing' ? `Writing ${titleOf(at.id)}` : at.how === 'next' ? `Starting ${titleOf(at.id)}` : `Wrote ${titleOf(at.id)}`;
      writers.push({ id: `${B}:${lane}`, kind: 'writer', lane, on: at.on, page: at.on.startsWith('page:') ? at.id : null, name, doing, label: `${name} · ${doing}`, mood: 'working', how: at.how });
    } else if (tr.group === 'map' && tr.id.startsWith('map-')) {
      const at = mapperAt(tr, sitemap);
      if (!at) continue;
      const doing = at.more ? `Mapping ${at.more} more page${at.more === 1 ? '' : 's'}` : `Mapping ${titleOf(at.id)}`;
      mappers.push({ id: `${S}:${tr.id}`, kind: 'mapper', lane: tr.id, on: `page:${at.id}`, page: at.id, name: tr.label, doing, label: doing, mood: 'listening' });
    }
  }

  // the fixers: the places the fixer's lane says it is on; an older run, the pages being fixed by a fixer (the ones a fixer works on first)
  const lane = tracks.find((t) => t.id === 'b:fixer');
  if (!lane || lane.state === 'working') {
    const on = lane?.pages
      ? lane.pages
      : pages.filter((p) => p.state === 'fixing' && fixedBy(p.by)).sort((a, b) => Number(a.by!.startsWith('fixer:')) - Number(b.by!.startsWith('fixer:'))).slice(0, MAX_FIXERS).map((p) => p.id);
    for (const x of on) {
      const area = x.startsWith('area:');
      const doing = area ? 'Fixing the header and footer' : `Fixing ${titleOf(x)}`;
      fixers.push({ id: `${B}:fixer:${x}`, kind: 'fixer', lane: 'fixer', on: area ? x : `page:${x}`, page: area ? null : x, name: 'Fixer', doing, label: `Fixer · ${doing}`, mood: 'working', arriving: 'help' });
    }
  }
  const n = (m: CrewMember) => Number(WRITER.exec(m.lane)?.[2] ?? 0) + (m.lane.startsWith('r') ? 1000 : 0);
  return [...writers.sort((a, b) => n(a) - n(b)), ...fixers, ...mappers];
}

/**
 * Where a writer is: the page it is writing (several at once: the one written last), else the one it just put while it is checked, else the
 * next of its own pages (its lane's list: the area's header and footer first), else the page it put last.
 */
function writerAt(lane: string, tr: Track, pages: readonly BuildPage[], drafts: Drafts['pages'] | null | undefined): { on: string; id: string; how: 'writing' | 'put' | 'next' } | null {
  const mine = pages.filter((p) => p.by === lane);
  const said = named(tr.task, /^(?:Writing|Put)\s+(.+)$/);
  // of several at once: the one its lane names (newer runs: by id), else the one drafted last (live), else the one its words name, else the last
  const pick = (xs: BuildPage[]) => {
    if (xs.length < 2) return xs[0];
    const at = (p: BuildPage) => drafts?.[p.id]?.at ?? -1;
    const drafted = [...xs].sort((a, b) => at(b) - at(a))[0];
    return xs.find((p) => p.id === tr.page) ?? (at(drafted) >= 0 ? drafted : undefined) ?? xs.find((p) => p.title === said) ?? xs[xs.length - 1];
  };
  const writing = pick(mine.filter((p) => p.state === 'writing'));
  if (writing) return { on: `page:${writing.id}`, id: writing.id, how: 'writing' };
  // (the page its lane says it is writing now, before the build has told it of the page)
  const now = tr.page && /^Writing\s/.test(tr.task ?? '') ? pages.find((p) => p.id === tr.page && (!p.state || p.state === 'planned' || p.state === 'writing')) : undefined;
  if (now) return { on: `page:${now.id}`, id: now.id, how: 'writing' };
  const put = pick(mine.filter((p) => p.state === 'checking'));
  if (put) return { on: `page:${put.id}`, id: put.id, how: 'put' };
  if (tr.pages?.length) {
    const byId = new Map(pages.map((p) => [p.id, p]));
    // its header and footer come first, until it has begun a page of its own
    const begun = !!tr.page || tr.pages.some((x) => busy(byId.get(x)));
    const next = tr.pages.find((x) => (x.startsWith('area:') ? !begun : !busy(byId.get(x))));
    if (next) return next.startsWith('area:') ? { on: next, id: next, how: 'next' } : { on: `page:${next}`, id: next, how: 'next' };
  }
  const last = tr.page ? pages.find((p) => p.id === tr.page) : said ? mine.find((p) => p.title === said) ?? pages.find((p) => p.title === said) : undefined;
  return last ? { on: `page:${last.id}`, id: last.id, how: 'put' } : null;
}

/** Where a mapper is: the first of its pages still to be mapped (an older lane names two: past them, the last it names, with how many are left). */
function mapperAt(tr: Track, sitemap: CrewSiteMap): { id: string; more: number } | null {
  if (tr.pages?.length) {
    const id = tr.pages.find((x) => !(x in sitemap.mapped)) ?? tr.pages[tr.pages.length - 1];
    return { id, more: 0 };
  }
  const text = named(tr.task, /^Mapping\s+(.+)$/i);
  if (!text) return null;
  const plus = /\s\+(\d+)$/.exec(text), list = plus ? text.slice(0, plus.index) : text;
  const byTitle = new Map<string, string>();
  for (const p of sitemap.pages) { byTitle.set(key(p.title), p.id); byTitle.set(key(p.id), p.id); }
  const ids = list.split(/,\s*|\s+and\s+/).map((x) => byTitle.get(key(x))).filter((x): x is string => !!x);
  if (!ids.length) return null;
  const id = ids.find((x) => !(x in sitemap.mapped));
  return id ? { id, more: 0 } : { id: ids[ids.length - 1], more: plus ? Number(plus[1]) : 0 };
}

/**
 * The crew of the theater at the board's moment (the Pages Studio's presentation clock: use-theater.ts `studio`, schedule.ts `presentAt`): the Build at work
 * then (the newest one started by then), the Spec's site map and what is mapped of it by then, and every agent at work then. While the board plays what the
 * build did meanwhile in fast motion, the crew comes and goes with it as it really did: the mappers on the pages they map, the writers on the pages they write,
 * the fixers on the pages they fix (2026-11-26 film plan §A.2). Before the site map lands (the planner's draft), as it is.
 */
export function crewAt(th: Theater): CrewMember[] {
  const at = th.ev.t0 + th.studio.at;
  const build = th.ev.builds.filter((b) => b.events.length && atOf(b.events[0]) <= at).at(-1)?.job.id ?? null;
  const pages = th.studio.spec.screens?.pages ?? th.ev.drafts.screens ?? [];
  return crewOf(th.build, th.studio.tracks, th.ev.drafts.pages, { pages, mapped: th.studio.mapped }, { build, spec: th.run.spec.id });
}

/**
 * How a member that left the crew goes: `done` (it cheers, then shrinks away), `failed` (its lane failed, or the page it was on: it looks
 * concerned, then fades), `gone` (the run was stopped: it fades). Asked the moment it leaves, of the theater as it is then.
 */
export function crewExit(m: CrewMember, build: BuildState | null, tracks: readonly Track[]): 'done' | 'failed' | 'gone' {
  const tr = tracks.find((t) => t.id === (m.kind === 'mapper' ? m.lane : `b:${m.lane}`));
  if (tr?.state === 'stopped') return 'gone';
  if (tr?.state === 'failed') return 'failed';
  const p = m.page ? build?.pages.find((x) => x.id === m.page) : undefined;
  if (p?.state === 'failed') return 'failed';
  return 'done';
}
