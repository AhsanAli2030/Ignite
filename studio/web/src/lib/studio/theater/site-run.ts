/**
 * A website's one run as the build film reads it (views/site-stage.tsx): the Plan's events (the design, the site map's shell, the page writers'
 * words, the layouts), the Build's (the section writers, the pages, the checks, the site answering) and the look job's, folded at a moment into what
 * the board shows. Pure: the clock gives `cut` (ms since epoch), the events give everything else, so a replay, a reload and the live run all read alike.
 *
 * Three things come out of it:
 *   - `foldSiteRun`: the run as it stood at `cut`: the plan, the look and where it came from, every page (its words, its layout, its sections, its
 *     state, its picture), the header and footer, the lanes of every agent, the checks, the site's address, the end.
 *   - `siteMilestones`: when each thing happened in the whole run (ms since Approve), for the director's schedule (site-director.ts): the design,
 *     the shell, the first agent at work, each page ready, the checks, the end.
 *   - `siteTile`, `siteCrew`: a page as the board's card (theater/page-card.tsx) and the agents at work as the crew (characters/crew-layer.tsx).
 *
 * The parked website theater's model (`foldSiteRun`, `siteTracks`) is what this grew from; the web read the Build's agent lanes for none of it until now.
 */
import { familyOf, type DesignTokens, type LaneState, type PageMapSection, type PlanSection, type SiteGateKey, type SiteLook, type SitePageState, type SitePlan, type SitePrepared, type SiteSectionState, type StoredJobEvent } from 'studio-shared';
import type { CardPart, PageCardTile } from '@/components/studio/theater/page-card';
import type { CrewMember } from './crew';
import { atOf } from './timeline';
import type { RunEvents } from './types';

type Ev<T extends StoredJobEvent['type']> = Extract<StoredJobEvent, { type: T }>;

/* ---------- where the design came from ---------- */

/** Where a site's design came from, for the Design scene's first line. `fallback`: Settings allow saved looks only, and none fits, so a new one was made. */
export type DesignOrigin = { from: 'library' | 'new'; name: string; score?: number; idea: string; fallback: boolean };

/** The first clause of a look's summary ("Warm limestone and ink, a confident serif, slow reveals." → "Warm limestone and ink"). */
const clause = (s: string) => s.split(/[.:;—,]/)[0].trim().slice(0, 60);

/**
 * The design's origin: the Brief's prepared design when there is one (made while the person was still on the Brief), else what the run said of it in
 * its notes ("Reusing the “X” design from the library (8/10…)", "Invented a design family: Y…"), else the look itself, as a new design.
 */
export function designOrigin(prepared: SitePrepared | null, notes: readonly string[], look: SiteLook | null): DesignOrigin | null {
  if (prepared) {
    return prepared.library
      ? { from: 'library', name: prepared.library.name, score: prepared.library.score, idea: prepared.family.idea, fallback: false }
      : { from: 'new', name: prepared.family.name || clause(prepared.look.summary), idea: prepared.family.idea || prepared.look.character, fallback: !!prepared.savedOnly };
  }
  let found: DesignOrigin | null = null;
  let fallback = false;
  for (const n of notes) {
    let m = /^Reusing the “(.+?)” design from the library \((\d+)\/10/.exec(n);
    if (m) { found = { from: 'library', name: m[1], score: Number(m[2]), idea: look?.character ?? '', fallback: false }; continue; }
    m = /^The design: “(.+?)” from the library/.exec(n);
    if (m) { found = { from: 'library', name: m[1], score: found?.score, idea: look?.character ?? '', fallback: false }; continue; }
    m = /^Invented a design family: (.+?)\.(?: |$)/.exec(n) ?? /^The design: a new design family, (.+?),/.exec(n) ?? /^Chose the (.+?) design family/.exec(n);
    if (m) { found = { from: 'new', name: m[1], idea: look?.character ?? '', fallback }; continue; }
    if (/^Settings allow saved looks only, but no saved design/.test(n)) { fallback = true; if (found) found = { ...found, fallback: true }; }
  }
  if (found) return { ...found, fallback: found.from === 'new' && (found.fallback || fallback) };
  return look ? { from: 'new', name: clause(look.summary) || 'A new design', idea: look.character, fallback } : null;
}

/** A look as the cards' sketches draw it: the site's palette and faces (theater/sketch.tsx `sketchVars`). */
export function lookTokens(look: SiteLook | null): DesignTokens | null {
  if (!look) return null;
  const c = look.palette.light;
  return {
    colors: { background: c.canvas, foreground: c.ink, primary: c.accent, primaryForeground: c.accentInk, card: c.surface, muted: c.surface, mutedForeground: c.muted, border: c.rule, accent: c.accent },
    ...(look.palette.dark ? { dark: { background: look.palette.dark.canvas, foreground: look.palette.dark.ink, primary: look.palette.dark.accent } } : {}),
    fonts: { heading: look.type.heading, body: look.type.body, headingFamily: familyOf(look.type.heading), bodyFamily: familyOf(look.type.body) },
    corners: look.shape.radius <= 4 ? 'square' : 'rounded',
  };
}

/* ---------- the run, as it stood ---------- */

/** `code`: while it is written, the last lines of its file as its writer types them; `readyAt`: when it was written (ms since Approve). */
export type SiteSectionRun = { id: string; kind: string; heading: string; composed: boolean; samples: boolean; state: SiteSectionState | 'planned'; code?: string; readyAt?: number };
/** Where a page is, before the film's own pace is laid over it. */
export type RawPhase = 'planned' | 'words' | 'words-in' | 'layout' | 'laid-out' | 'building' | 'checking' | 'fixing' | 'ready' | 'failed';
export type SitePageRun = {
  key: string; path: string; title: string; purpose: string;
  sections: SiteSectionRun[];
  /** Its page writer, and its layout: not begun, at work, or done. */
  words: 'none' | 'working' | 'done';
  layout: 'none' | 'working' | 'done';
  state: SitePageState | null;
  error?: string;
  /** The section writer that last worked on it (`w3`). */
  by: string | null;
  shot: string | null; mobileShot: string | null;
  ready: number;
  /** How many section writers are at work on it now. */
  writers: number;
  /** The long errand its page writer is on ("Getting the 3D model"), or null. */
  errand: string | null;
  phase: RawPhase;
};
export type SiteLane = { id: string; job: 's' | 'b' | 'l'; lane: string; label: string; model: string; state: LaneState; text: string; page: string | null; pages: string[]; at: number };
export type ChromeRun = { state: 'planned' | 'writing' | 'fixing' | 'ready' | 'failed'; ready: number; total: number; /** The header's and footer's own states, their code while typed and when each was written. */ code: Partial<Record<'header' | 'footer', string>>; readyAt: Partial<Record<'header' | 'footer', number>>; parts: Partial<Record<'header' | 'footer', SiteSectionState>> };
export type SiteGate = { ok: boolean; errors: number; detail?: string };
export type SiteEnd = { kind: 'running' | 'ready' | 'failed' | 'stopped'; /** ms since Approve */ at: number | null; summary: string; /** What the run left to look at (a clean run: none). */ gaps: number; /** It ended in the plan, before any page was written. */ plan?: boolean };
export type SiteRun = {
  plan: SitePlan | null;
  look: SiteLook | null;
  notes: string[];
  pages: SitePageRun[];
  chrome: ChromeRun;
  lanes: SiteLane[];
  gates: Partial<Record<SiteGateKey, SiteGate>>;
  /** The running site's address, once it answers (the API's `site.live`). */
  liveUrl: string | null;
  say: string | null;
  /** The final checks began (the Build's `check` phase), ms since Approve. */
  checkAt: number | null;
  end: SiteEnd;
};

const sectionOf = (s: PlanSection, state: SiteSectionRun['state'], code?: string, readyAt?: number): SiteSectionRun => ({ id: s.id, kind: s.kind, heading: s.heading || s.intent.slice(0, 60), composed: !!(s.composition || s.block), samples: s.samples.length > 0, state, ...(code && state !== 'ready' ? { code } : {}), ...(readyAt !== undefined ? { readyAt } : {}) });
const BUSY = new Set<string>(['writing', 'checking', 'fixing']);

/** The run as it stood at `cut` (ms since epoch): the Plan's events, the Builds' in order (a Build again keeps what an earlier one wrote) and the look job's. */
export function foldSiteRun(ev: RunEvents, cut: number, prepared: SitePrepared | null = null): SiteRun {
  const rel = (e: { at: string }) => Math.max(0, atOf(e) - ev.t0);
  let plan: SitePlan | null = null;
  // the design made before Approve is the run's look from its first moment (the Plan says it again once it has applied it): the Design scene plays it at once
  let look: SiteLook | null = prepared?.look ?? null;
  let say: string | null = null;
  const notes: string[] = [];
  const lanes = new Map<string, SiteLane>();
  const lane = (job: SiteLane['job'], e: Ev<'build.agent'> & { at: string }) => {
    const was = lanes.get(`${job}:${e.id}`);
    // (since when it is at work on what it is on now: a lane that goes on working keeps its moment)
    const at = was && was.state === 'working' && e.state === 'working' && was.page === (e.page ?? null) ? was.at : atOf(e);
    lanes.set(`${job}:${e.id}`, { id: `${job}:${e.id}`, job, lane: e.id, label: e.label, model: e.model, state: e.state, text: e.text ?? '', page: e.page ?? null, pages: e.pages ?? [], at });
  };
  let specEnd: SiteEnd | null = null;
  if (ev.look) {
    for (const e of ev.look.events) {
      if (atOf(e) > cut) break;
      if (e.type === 'site.look') look = e.look;
      else if (e.type === 'note') notes.push(e.text);
      else if (e.type === 'build.agent') lane('l', e);
    }
  }
  for (const e of ev.spec.events) {
    if (atOf(e) > cut) break;
    if (e.type === 'site.plan') plan = e.plan;
    else if (e.type === 'site.look') look = e.look;
    else if (e.type === 'note') notes.push(e.text);
    else if (e.type === 'plan.say') say = e.text;
    else if (e.type === 'build.agent') lane('s', e);
    else if (e.type === 'done' && !e.ok) specEnd = { kind: 'failed', at: rel(e), summary: e.summary, gaps: e.gaps.length, plan: true };
  }
  // the Builds: pages, sections and lanes across all of them; the checks, the address and the end as the newest that had begun says
  const page: Record<string, { state: SitePageState; by: string | null; error?: string; shot: string | null; mobileShot: string | null; writing: boolean }> = {};
  const section: Record<string, SiteSectionState> = {};
  /** Each section's code as last sent while it was typed, and when it was written (ms since Approve). */
  const code: Record<string, string> = {};
  const readyAt: Record<string, number> = {};
  const gates: SiteRun['gates'] = {};
  let liveUrl: string | null = null;
  let checkAt: number | null = null;
  let end: SiteEnd = { kind: 'running', at: null, summary: '', gaps: 0 };
  for (const b of ev.builds) {
    if (!b.events.length || atOf(b.events[0]) > cut) continue;
    checkAt = null; end = { kind: 'running', at: null, summary: '', gaps: 0 };
    for (const e of b.events) {
      if (atOf(e) > cut) break;
      if (e.type === 'build.agent') lane('b', e);
      else if (e.type === 'site.page') {
        const prev = page[e.path];
        // (its writer, as the lane says it: "Writer 3" → `w3`)
        const lane = e.by ? /^Writer (\d+)$/.exec(e.by) : null;
        page[e.path] = { state: e.state, by: lane ? `w${lane[1]}` : prev?.by ?? null, error: e.state === 'fixing' || e.state === 'failed' ? e.error : undefined, shot: e.shot ?? prev?.shot ?? null, mobileShot: e.mobileShot ?? prev?.mobileShot ?? null, writing: prev?.writing || e.state === 'writing' };
      } else if (e.type === 'site.section') {
        const k = `${e.page}#${e.id}`;
        if (e.state === 'ready' && section[k] !== 'ready') readyAt[k] = rel(e);
        if (e.state !== 'ready') delete readyAt[k];
        if (e.code) code[k] = e.code;
        section[k] = e.state;
      } else if (e.type === 'site.gate') gates[e.gate] = { ok: e.ok, errors: e.errors, detail: e.detail };
      else if (e.type === 'site.live') liveUrl = e.url;
      else if (e.type === 'phase' && e.phase === 'check') checkAt ??= rel(e);
      else if (e.type === 'done') end = { kind: e.ok ? 'ready' : 'failed', at: rel(e), summary: e.summary, gaps: e.gaps.length };
    }
  }
  if (end.kind === 'running' && specEnd) end = specEnd;
  // a run that was stopped says so by its jobs, not its events: the stop's moment is its job's end
  const cancelled = [ev.spec.job, ...ev.builds.map((b) => b.job)].find((j) => j.status === 'CANCELLED' && j.endedAt);
  const stoppedAt = cancelled?.endedAt ? Math.max(0, Date.parse(cancelled.endedAt) - ev.t0) : null;
  if (end.kind !== 'ready' && stoppedAt !== null && ev.t0 + stoppedAt <= cut) end = { kind: 'stopped', at: stoppedAt, summary: 'Stopped. Everything made so far is kept.', gaps: 0, plan: !ev.builds.some((b) => b.events.length && atOf(b.events[0]) <= cut) };

  // who works where: a section writer's page (the page its lane names, else its words "Home · Hero"), and how many are on each page
  const writing = new Map<string, string>();
  const writers = new Map<string, number>();
  const byTitle = new Map((plan?.pages ?? []).map((p) => [p.title, p] as const));
  const byPathOrKey = new Map((plan?.pages ?? []).flatMap((p) => [[p.path, p], [p.key, p]] as const));
  for (const l of lanes.values()) {
    if (l.job !== 'b' || l.state !== 'working' || !/^w\d+$/.test(l.lane)) continue;
    const p = (l.page ? byPathOrKey.get(l.page) : undefined) ?? byTitle.get(l.text.split(' · ')[0]);
    if (p) { writing.set(p.path, l.lane); writers.set(p.path, (writers.get(p.path) ?? 0) + 1); }
  }

  const pages: SitePageRun[] = (plan?.pages ?? []).map((p) => {
    const b = page[p.path];
    const sections = p.sections.map((s) => { const k = `${p.path}#${s.id}`; return sectionOf(s, section[k] ?? 'planned', code[k], readyAt[k]); });
    const readyN = sections.filter((s) => s.state === 'ready').length;
    // (a page still being planned by the job that began before Approve is told by that job's lanes: its words are being written, never just "planned")
    const wl = lanes.get(`s:words-${p.key}`) ?? lanes.get(`l:words-${p.key}`), cl = lanes.get(`s:compose-${p.key}`) ?? lanes.get(`l:compose-${p.key}`);
    const words: SitePageRun['words'] = sections.length ? 'done' : wl?.state === 'working' ? 'working' : 'none';
    const composed = sections.length > 0 && sections.every((s) => s.composed);
    const layout: SitePageRun['layout'] = composed || cl?.state === 'done' ? 'done' : cl?.state === 'working' ? 'working' : 'none';
    const busy = sections.some((s) => BUSY.has(s.state));
    const phase: RawPhase = b?.state === 'failed' ? 'failed'
      : b?.state === 'checked' || b?.state === 'visited' ? 'ready'
      : b?.state === 'fixing' || sections.some((s) => s.state === 'fixing') ? 'fixing'
      : b?.writing || busy || readyN > 0 ? (sections.length > 0 && readyN === sections.length ? 'checking' : 'building')
      : layout === 'working' ? 'layout'
      : words === 'working' ? 'words'
      : sections.length ? (composed ? 'laid-out' : 'words-in')
      : 'planned';
    return {
      key: p.key, path: p.path, title: p.title, purpose: '', sections, words, layout, state: b?.state ?? null, error: b?.error, by: writing.get(p.path) ?? b?.by ?? null,
      shot: b?.shot ?? null, mobileShot: b?.mobileShot ?? null, ready: readyN, writers: writers.get(p.path) ?? 0, errand: wl?.state === 'working' ? errandOf(wl.text) : null, phase,
    };
  });

  const chromeStates = [...Object.entries(section)].filter(([k]) => k.startsWith('chrome#')).map(([, v]) => v);
  const chromeTotal = Math.max(2, chromeStates.length);
  const chrome: ChromeRun = {
    state: chromeStates.some((s) => s === 'failed') ? 'failed' : chromeStates.some((s) => s === 'fixing') ? 'fixing' : chromeStates.some((s) => BUSY.has(s)) ? 'writing'
      : chromeStates.length >= 2 && chromeStates.every((s) => s === 'ready') ? 'ready' : 'planned',
    ready: chromeStates.filter((s) => s === 'ready').length, total: chromeTotal,
    code: { ...(code['chrome#header'] ? { header: code['chrome#header'] } : {}), ...(code['chrome#footer'] ? { footer: code['chrome#footer'] } : {}) },
    readyAt: { ...(readyAt['chrome#header'] !== undefined ? { header: readyAt['chrome#header'] } : {}), ...(readyAt['chrome#footer'] !== undefined ? { footer: readyAt['chrome#footer'] } : {}) },
    parts: { ...(section['chrome#header'] ? { header: section['chrome#header'] } : {}), ...(section['chrome#footer'] ? { footer: section['chrome#footer'] } : {}) },
  };
  return { plan, look, notes, pages, chrome, lanes: [...lanes.values()], gates, liveUrl, say, checkAt, end };
}

/* ---------- when things happened, in the whole run ---------- */

/** The moments that shape the film, in ms since Approve (null: not yet). */
export type SiteMilestones = {
  /** The design is known: the Brief's prepared one (0), else the run's `site.look`. */
  designAt: number | null;
  /** The site map's shell: the first plan with pages. */
  shellAt: number | null;
  /** The first agent at work on the pages (a page writer, a layout, a section writer). */
  workAt: number | null;
  /** The site answers (`site.live`). */
  liveAt: number | null;
  /** When each page was ready (its key). */
  readyAt: Record<string, number>;
  allReadyAt: number | null;
  /** The final checks begin; the run ends (passed, didn't finish, stopped). */
  checkAt: number | null;
  doneAt: number | null;
  failAt: number | null;
  stopAt: number | null;
};

const WORK = /^(words-|compose-|w\d+$)/;

/** The whole run's moments, from every event the page has (its length grows as events arrive). `prepared`: the Brief's design, made before Approve. */
export function siteMilestones(ev: RunEvents, prepared: SitePrepared | null): SiteMilestones {
  const rel = (e: { at: string }) => Math.max(0, atOf(e) - ev.t0);
  const m: SiteMilestones = { designAt: prepared ? 0 : null, shellAt: null, workAt: null, liveAt: null, readyAt: {}, allReadyAt: null, checkAt: null, doneAt: null, failAt: null, stopAt: null };
  let plan: SitePlan | null = null;
  const pathReady: Record<string, number> = {};
  const jobs = [ev.look, ev.spec, ...ev.builds].filter((j): j is NonNullable<typeof j> => !!j);
  for (const j of jobs) {
    const isBuild = j !== ev.spec && j !== ev.look;
    for (const e of j.events) {
      const at = rel(e);
      if (e.type === 'site.look') m.designAt ??= at;
      else if (e.type === 'site.plan') { plan = e.plan; if (m.shellAt === null && e.plan.pages.length) m.shellAt = at; }
      else if (e.type === 'build.agent' && e.state === 'working' && WORK.test(e.id)) m.workAt = m.workAt === null ? at : Math.min(m.workAt, at);
      else if (e.type === 'site.live') m.liveAt ??= at;
      else if (e.type === 'site.page' && (e.state === 'checked' || e.state === 'visited')) pathReady[e.path] ??= at;
      else if (e.type === 'phase' && e.phase === 'check' && isBuild) m.checkAt = at;
      else if (e.type === 'done') { if (e.ok && isBuild) m.doneAt = at; else if (!e.ok) m.failAt = at; }
    }
  }
  for (const p of plan?.pages ?? []) if (pathReady[p.path] !== undefined) m.readyAt[p.key] = pathReady[p.path];
  const n = plan?.pages.length ?? 0;
  if (n && Object.keys(m.readyAt).length === n) m.allReadyAt = Math.max(...Object.values(m.readyAt));
  const cancelled = [ev.spec.job, ...ev.builds.map((b) => b.job)].find((j) => j.status === 'CANCELLED' && j.endedAt);
  if (cancelled?.endedAt && m.doneAt === null) m.stopAt = Math.max(0, Date.parse(cancelled.endedAt) - ev.t0);
  return m;
}

/* ---------- a page as a card ---------- */

const KIND_WORDS: Record<string, string> = {
  hero: 'Opening', intro: 'Intro', features: 'Features', services: 'Services', gallery: 'Gallery', stats: 'Figures', story: 'Story', timeline: 'Timeline', team: 'People',
  testimonials: 'Words from others', logos: 'Logos', pricing: 'Prices', faq: 'Questions', cta: 'Call to action', contact: 'Contact', map: 'Map', events: 'Events', news: 'News', custom: 'Section',
};
export const kindWords = (k: string) => KIND_WORDS[k] ?? k.replace(/-/g, ' ');
/** A section's name on its card: its kind in a word ("Opening", "Map"); one of no set kind by its own name ("what-we-are": "What we are"), never "Section". */
const partWords = (s: { id: string; kind: string }) => (s.kind === 'custom' || !KIND_WORDS[s.kind]) && s.id ? s.id.charAt(0).toUpperCase() + s.id.slice(1).replace(/-/g, ' ') : kindWords(s.kind);

/** What a card of the board is shown as: the page's own phase, or the planned one before the film has reached the pages. */
export type TileLook = { phase: PageCardTile['phase']; pill: string; more: string | null; foot: string | null };

/** The card's words for where a page is (the pill, what follows it, the line under the card). */
export function tileLook(p: SitePageRun, o: { stopped?: boolean; ready?: boolean } = {}): TileLook {
  const n = p.sections.length;
  const of = n ? `${p.ready} of ${n} section${n === 1 ? '' : 's'}` : null;
  const phase = (raw: RawPhase): TileLook => {
    switch (raw) {
      // (a long errand is what the page waits on: said, so a wait is never a mystery)
      case 'words': return { phase: 'mapping', pill: 'Words', more: null, foot: p.errand ?? 'Its writer is putting the words down' };
      case 'words-in': return { phase: 'mapped', pill: 'Words in', more: null, foot: `${n} section${n === 1 ? '' : 's'} planned` };
      case 'layout': return { phase: 'mapping', pill: 'Layout', more: null, foot: 'Choosing how each section looks' };
      case 'laid-out': return { phase: 'mapped', pill: 'Laid out', more: null, foot: `${n} section${n === 1 ? '' : 's'} laid out` };
      case 'building': {
        // (its sections waiting for a writer, none at work yet: queued, not building)
        const waiting = !p.writers && !p.sections.some((x) => BUSY.has(x.state)) && p.sections.some((x) => x.state === 'queued');
        if (waiting) return { phase: 'writing', pill: 'Queued', more: null, foot: `${n - p.ready} section${n - p.ready === 1 ? '' : 's'} waiting for a writer` };
        // (its sections not known yet, while its first writers start: "Starting", never "null")
        return { phase: 'writing', pill: 'Building', more: of, foot: `${of ?? 'Starting'}${p.writers ? ` · ${p.writers} writer${p.writers === 1 ? '' : 's'}` : ''}` };
      }
      // (all its sections in, not yet shown ready: true whether or not this build goes on to check it)
      case 'checking': return { phase: 'checking', pill: 'Finishing', more: null, foot: 'Every section written' };
      case 'fixing': return { phase: 'fixing', pill: 'Fixing', more: null, foot: p.error ? 'Mending a problem the check found' : 'Being fixed' };
      case 'ready': return { phase: 'ready', pill: 'Ready', more: null, foot: n ? `${n} section${n === 1 ? '' : 's'}` : 'Written and checked' };
      case 'failed': return { phase: 'failed', pill: 'Needs work', more: null, foot: 'Needs work · see the conversation' };
      default: return { phase: 'planned', pill: 'Planned', more: null, foot: null };
    }
  };
  // a page the stopped run was at work on: stopped
  if (o.stopped && (p.phase === 'building' || p.phase === 'checking' || p.phase === 'fixing' || p.phase === 'words' || p.phase === 'layout')) return { phase: 'stopped', pill: 'Stopped', more: null, foot: 'Stopped before it was finished' };
  // (a page that is ready before the film has shown it ready is still being checked)
  if (p.phase === 'ready' && o.ready === false) return phase('checking');
  return phase(p.phase);
}

const NO_SECTIONS: PageMapSection[] = [];

/** A section's state as its row on the card says it (the film holds a page back as planned: so are its rows). */
const partState = (s: SiteSectionRun['state']): CardPart['state'] => (s === 'queued' || s === 'writing' || s === 'checking' || s === 'fixing' || s === 'ready' || s === 'failed' ? s : 'planned');

/** A page as the board's card: `look` says where it is (and may be held back by the film), `i` its place. */
export function siteTile(p: SitePageRun, look: TileLook, o: { shot?: string | null; planned?: boolean } = {}): PageCardTile {
  const sections: PageMapSection[] = !o.planned && p.sections.length ? p.sections.map((s) => ({ id: s.id, title: s.heading || kindWords(s.kind), intent: kindWords(s.kind) })) : NO_SECTIONS;
  // a row per section with where it is (what the card shows while its page is made): its kind's words, its heading after them
  const held = o.planned || look.phase === 'planned' || look.phase === 'drafted';
  const parts: CardPart[] | undefined = !o.planned && p.sections.length ? p.sections.map((s) => ({ id: s.id, title: partWords(s), heading: s.heading, state: held ? 'planned' : partState(s.state), ...(!held && s.code ? { code: s.code } : {}), ...(!held && s.readyAt !== undefined ? { readyAt: s.readyAt } : {}) })) : undefined;
  const kind = p.path === '/' ? 'home' : 'content';
  const progress = look.phase === 'writing' && p.sections.length ? Math.min(0.92, p.ready / p.sections.length) : look.phase === 'checking' ? 0.94 : null;
  const shot = o.shot ?? null;
  return {
    id: p.key, key: `page:${p.key}`, title: p.title, path: p.path, kind, entity: null, about: p.purpose,
    roles: [], who: '', phase: look.phase, pill: look.pill, more: look.more, aria: `${p.title}, ${look.pill.toLowerCase()}`, state: look.phase === 'writing' ? 'writing' : p.state ?? 'planned',
    progress, by: p.by, errors: p.error ? 1 : 0, sections, actions: 0, sketch: null, drafting: false, shot, recipe: false, fromPlan: false, chrome: false,
    foot: look.foot, ...(parts ? { parts } : {}),
    sig: [look.phase, look.pill, look.more, look.foot, p.title, p.path, p.words, p.layout, progress, p.by, shot, sections.map((s) => s.id).join(','), p.ready, parts?.map((x) => `${x.state[0]}${x.code ? Math.floor(x.code.length / 120) : ''}`).join('') ?? ''].join('|'),
  };
}

/** The header and footer as a card: what every page of the site shares. */
export function chromeTile(c: ChromeRun, o: { stopped?: boolean; held?: boolean } = {}): PageCardTile {
  const parts: CardPart[] = (['header', 'footer'] as const).map((id) => {
    const state = o.held ? 'planned' : partState(c.parts[id] ?? 'planned');
    return { id, title: id === 'header' ? 'Header' : 'Footer', heading: '', state, ...(!o.held && state !== 'ready' && c.code[id] ? { code: c.code[id] } : {}), ...(!o.held && c.readyAt[id] !== undefined ? { readyAt: c.readyAt[id] } : {}) };
  });
  const phase: PageCardTile['phase'] = o.held ? 'planned' : o.stopped && (c.state === 'writing' || c.state === 'fixing') ? 'stopped' : c.state === 'writing' ? 'writing' : c.state === 'fixing' ? 'fixing' : c.state === 'ready' ? 'ready' : c.state === 'failed' ? 'failed' : 'planned';
  const pill = { planned: 'Planned', writing: 'Building', fixing: 'Fixing', ready: 'Ready', failed: 'Needs work', stopped: 'Stopped' }[phase as 'planned'] ?? 'Planned';
  return {
    id: 'area:site', key: 'area:site', title: 'Header and footer', path: '', kind: 'layout', entity: null, about: '', roles: [], who: '', phase, pill, more: phase === 'writing' ? `${c.ready} of ${c.total}` : null,
    aria: `The header and footer, ${pill}`, state: phase, progress: phase === 'writing' ? Math.min(0.92, c.ready / c.total) : null, by: null, errors: 0, sections: NO_SECTIONS, actions: 0, sketch: null, drafting: false, shot: null,
    recipe: false, fromPlan: false, chrome: true, foot: 'Shared by every page of the site', parts, sig: `${phase}|${c.ready}|${parts.map((x) => `${x.state[0]}${x.code ? Math.floor(x.code.length / 120) : ''}`).join('')}`,
  };
}

/* ---------- the crew ---------- */

/** A page writer's long errand, from its lane's line (builder site/plan-run.ts `contentLane`): what its page waits on, or null while it writes. */
/** (Each fits the crew's tag beside "Words · ", 208px.) */
const ERRANDS: [RegExp, string][] = [
  [/^Looking at \d+ photograph/, 'Choosing photographs'],
  [/^Preparing a photo for depth/, 'Giving a photo depth'],
  [/^Looking for clips/, 'Finding film clips'],
  [/^Cutting a reel/, 'Cutting a film reel'],
  [/^Looking for 3D models/, 'Finding 3D models'],
  [/^Chose a 3D model/, 'Getting the 3D model'],
  [/^Making a 3D model/, 'Making a 3D model'],
  [/^Looking (closely )?at model:/, 'Studying a 3D model'],
];
export const errandOf = (text: string) => ERRANDS.find(([re]) => re.test(text.trim()))?.[1] ?? null;

/** What an agent at work is, on the board: a page's words or layout (a "mapper": it listens, it does not build), a section's writer, a fixer. */
type WorkKind = 'words' | 'layout' | 'writer' | 'fixer';
const RANK: Record<WorkKind, number> = { fixer: 3, writer: 2, layout: 1, words: 0 };

/**
 * Where an agent at work stands: the card of the page it works on (`page:<key>`), or the header and footer's (`area:site`); null for one with no page (the
 * planner, the art director, a fixer of the whole site's types). A page's words and layout by their lane (`words-<key>`, `compose-<key>`); a section writer
 * by the page its lane names (`page`: its address, its key, or `chrome`), else its words ("Home · Hero"); a fixer by the page its lane names (`page`, else the
 * first of `pages`), else its id (`fix-visit-<key>-<round>`, `fix-polish-<key>`, `fix-stub-<section>-<round>`), never another page being fixed.
 */
export function placeOf(l: SiteLane, r: Pick<SiteRun, 'pages'>): { on: string; page: SitePageRun | null; kind: WorkKind } | null {
  const byKey = new Map(r.pages.map((p) => [p.key, p]));
  const named = (x: string | null | undefined): { on: string; page: SitePageRun | null } | null => {
    if (!x) return null;
    if (x === 'chrome') return { on: 'area:site', page: null };
    const p = r.pages.find((y) => y.path === x) ?? byKey.get(x);
    return p ? { on: `page:${p.key}`, page: p } : null;
  };
  const words = /^words-(.+)$/.exec(l.lane), layout = /^compose-(.+)$/.exec(l.lane);
  if (words || layout) { const p = byKey.get((words ?? layout)![1]); return p ? { on: `page:${p.key}`, page: p, kind: words ? 'words' : 'layout' } : null; }
  if (/^w\d+$/.test(l.lane)) {
    const at = named(l.page) ?? named(r.pages.find((p) => p.title === l.text.split(' · ')[0])?.key);
    if (at) return { ...at, kind: 'writer' };
    return /^(header|footer|header and footer)$/i.test(l.text.trim()) ? { on: 'area:site', page: null, kind: 'writer' } : null;
  }
  if (/^fix-/.test(l.lane)) {
    const at = named(l.page) ?? named(l.pages[0]);
    if (at) return { ...at, kind: 'fixer' };
    const own = /^fix-(?:visit|polish)-(.+?)(?:-\d+)?$/.exec(l.lane)?.[1];
    if (own && byKey.has(own)) return { on: `page:${own}`, page: byKey.get(own)!, kind: 'fixer' };
    const stub = /^fix-stub-(.+)-\d+$/.exec(l.lane)?.[1];
    if (stub === 'header' || stub === 'footer') return { on: 'area:site', page: null, kind: 'fixer' };
    const holder = stub ? r.pages.find((p) => p.sections.some((x) => x.id === stub)) : undefined;
    if (holder) return { on: `page:${holder.key}`, page: holder, kind: 'fixer' };
    const bare = /^fix-(.+)$/.exec(l.lane)?.[1];   // (an older run's, or the mock's: `fix-<page key>`)
    return bare && byKey.has(bare) ? { on: `page:${bare}`, page: byKey.get(bare)!, kind: 'fixer' } : null;
  }
  return null;
}

/** The agents at work on one card: who leads it (the one the board draws), what each is, and how many there are. */
export type SiteTeam = { on: string; page: SitePageRun | null; lead: SiteLane; kind: WorkKind; size: number };

/**
 * Every card someone works on now, and who leads its team: a fixer first, then a section writer (the one longest at it, so the words over the card change
 * least), then the layout, then the words. In the board's order (the pages', then the header and footer).
 */
export function siteTeams(r: SiteRun): SiteTeam[] {
  const by = new Map<string, { page: SitePageRun | null; lanes: { l: SiteLane; kind: WorkKind }[] }>();
  for (const l of r.lanes) {
    if (l.state !== 'working') continue;
    const at = placeOf(l, r);
    if (!at) continue;
    const g = by.get(at.on) ?? { page: at.page, lanes: [] };
    g.lanes.push({ l, kind: at.kind });
    by.set(at.on, g);
  }
  const order = (on: string) => { const i = r.pages.findIndex((p) => `page:${p.key}` === on); return i === -1 ? r.pages.length : i; };
  return [...by.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([on, g]) => {
    const lead = [...g.lanes].sort((a, b) => RANK[b.kind] - RANK[a.kind] || a.l.at - b.l.at)[0];
    return { on, page: g.page, lead: lead.l, kind: lead.kind, size: g.lanes.length };
  });
}

/** A team as the one figure on its card: what its lead is doing, in a word and a few more ("Writing · Opening", "Fixing · Menu"), and how many help it. */
export function teamMember(t: SiteTeam, id: string): CrewMember {
  const p = t.page, title = p?.title ?? 'Header and footer', l = t.lead;
  const helpers = Math.max(0, t.size - 1);
  if (t.kind === 'words' || t.kind === 'layout') {
    // a page writer on a long errand (a photo cut for depth can take minutes) says so: its page is waiting on that, not on words
    const errand = t.kind === 'words' ? errandOf(l.text) : null;
    const name = t.kind === 'words' ? 'Words' : 'Layout';
    const doing = errand ? `${errand} for ${title}` : t.kind === 'words' ? `Writing the words of ${title}` : `Laying out ${title}`;
    return { id, kind: 'mapper', lane: l.lane, on: t.on, page: p?.key ?? null, name, doing, label: `${name} · ${errand ?? title}`, mood: errand ? 'working' : 'listening', helpers };
  }
  if (t.kind === 'fixer') return { id, kind: 'fixer', lane: l.lane, on: t.on, page: p?.key ?? null, name: 'Fixing', doing: `Fixing ${title}`, label: `Fixing · ${title}`, mood: 'working', arriving: 'help', helpers };
  // a section writer: the section it writes ("Home · Hero" → "Hero"); the header's or footer's own name
  const [first, ...rest] = l.text.split(' · ');
  const part = p ? (rest.join(' · ') || (first !== p.title ? first : '') || p.title) : l.text.trim() || 'Header and footer';
  return { id, kind: 'writer', lane: l.lane, on: t.on, page: p?.key ?? null, name: 'Writing', doing: `Writing ${part}`, label: `Writing · ${part}`, mood: 'working', helpers };
}

/** At most this many figures on the board: one a card, the rest of the cards' teams said in the board's words. */
export const MAX_LEADS = 6;
/** A figure whose card has no one at work any more stays on it this long (ms on the film's clock), as the next agent comes: it walks to the next card instead. */
export const LEAD_LINGER = 1800;

/** The figures as the board keeps them, between two moments of the film: each slot's card, its figure, and since when its card has had no one. */
export type LeadSlots = { t: number; slots: Map<number, { on: string; m: CrewMember; freedAt: number | null }> };
export const noLeads = (): LeadSlots => ({ t: Number.NEGATIVE_INFINITY, slots: new Map() });

/**
 * The crew at `t`: one figure a card (`lead:<slot>`, stable while it works, so it walks from a card that is done to the next one that needs it rather than
 * vanishing and coming again), at most `cap`. A card whose team is gone keeps its figure `LEAD_LINGER` (unless the page is ready or failed); a new team takes the
 * figure freed most recently (it walks over), else a free slot, else waits for one. `prev` is the slots of the moment before (a moment earlier than it: the slots
 * start again, as a replay that went back). Returns the crew and the slots for the next moment.
 */
export function siteLeads(r: SiteRun, t: number, prev: LeadSlots, cap = MAX_LEADS): { crew: CrewMember[]; next: LeadSlots } {
  type Slot = { on: string; m: CrewMember; freedAt: number | null };
  const slots = new Map<number, Slot>(t + 1000 < prev.t ? [] : [...prev.slots].map(([k, v]): [number, Slot] => [k, { ...v }]));
  const teams = siteTeams(r);
  const byOn = new Map(teams.map((x) => [x.on, x]));
  const settled = (on: string) => { const p = r.pages.find((x) => `page:${x.key}` === on); return !!p && (p.phase === 'ready' || p.phase === 'failed'); };
  // the slots whose card still has a team: its figure says what the team does now; the others begin to linger, or go
  for (const [k, s] of slots) {
    const team = byOn.get(s.on);
    if (team) { s.m = teamMember(team, `lead:${k}`); s.freedAt = null; continue; }
    if (s.freedAt === null) s.freedAt = t;
    if (settled(s.on) || t - s.freedAt >= LEAD_LINGER || r.end.kind !== 'running') slots.delete(k);
    else s.m = { ...s.m, mood: 'listening', label: `${s.m.kind === 'fixer' ? 'Fixing' : s.m.kind === 'writer' ? 'Checking' : s.m.name} · ${s.m.page ? r.pages.find((p) => p.key === s.m.page)?.title ?? '' : 'Header and footer'}`, helpers: 0 };
  }
  const held = new Set([...slots.values()].map((s) => s.on));
  for (const team of teams) {
    if (held.has(team.on)) continue;
    // the figure freed last walks over; else a free slot
    const lingering = [...slots].filter(([, s]) => s.freedAt !== null).sort((a, b) => b[1].freedAt! - a[1].freedAt!)[0];
    let k: number | null = lingering ? lingering[0] : null;
    if (k === null) for (let i = 0; i < cap; i++) if (!slots.has(i)) { k = i; break; }
    if (k === null) continue;
    slots.set(k, { on: team.on, m: teamMember(team, `lead:${k}`), freedAt: null });
    held.add(team.on);
  }
  const crew = [...slots.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s.m);
  return { crew, next: { t, slots } };
}

/** The crew of the board at a moment, with no memory of the one before (a slot a card, in the board's order): for a still frame. */
export function siteCrew(r: SiteRun): CrewMember[] {
  return siteTeams(r).slice(0, MAX_LEADS).map((x, i) => teamMember(x, `lead:${i}`));
}

/** How a member that left the crew goes: its lane's own ending. */
export function siteCrewExit(m: CrewMember, r: SiteRun): 'done' | 'failed' | 'gone' {
  if (r.end.kind === 'stopped') return 'gone';
  const l = r.lanes.find((x) => x.lane === m.lane);
  return l?.state === 'failed' ? 'failed' : 'done';
}

/** Every agent at work on the board, in a few words: "2 page writers · 9 writers · 1 fixer", and how many that is. */
export function siteWork(r: SiteRun): { n: number; words: string } {
  const kinds = r.lanes.filter((l) => l.state === 'working').map((l) => placeOf(l, r)?.kind).filter((k): k is WorkKind => !!k);
  const n = (k: WorkKind) => kinds.filter((x) => x === k).length;
  const words = n('words'), lay = n('layout'), w = n('writer'), f = n('fixer');
  return {
    n: kinds.length,
    words: [words ? `${words} page writer${words === 1 ? '' : 's'}` : '', lay ? `${lay} layout${lay === 1 ? '' : 's'}` : '', w ? `${w} writer${w === 1 ? '' : 's'}` : '', f ? `${f} fixer${f === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · '),
  };
}
