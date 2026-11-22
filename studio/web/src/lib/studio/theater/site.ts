/**
 * The website Build theater's model: a website one run (its Plan, the Builds that follow it, and the design made
 * before Approve) as it stood at a moment, the scenes it plays, and what is on stage. Pure: the clock gives `t` (ms since
 * Approve), the events give everything else. The design and the site map's shell are ready at Approve, so they are
 * performed at a watchable pace; the pages, the checks and the launch are shown live.
 */
import type { PlanPage, SiteLook, SitePlan, SitePrepared, StoredJobEvent } from 'studio-shared';
import { atOf } from './timeline';
import type { RunEvents } from './types';

export type SiteScene = 'design' | 'sitemap' | 'pages' | 'launch';
export type SectionState = 'planned' | 'queued' | 'writing' | 'checking' | 'fixing' | 'ready' | 'failed';
export type SiteSectionView = { id: string; kind: string; heading: string; tone: string; composed: boolean; samples: boolean; state: SectionState };
export type SitePageView = {
  key: string; path: string; title: string; intents: string[];
  sections: SiteSectionView[];
  /** ms since Approve: its words, its layout, its first writer, all its sections written, its picture. */
  wordsAt: number | null; composedAt: number | null; writingAt: number | null; checkedAt: number | null;
  shot: string | null;
};
export type SiteGate = { ok: boolean; detail?: string; errors: number };
export type SiteRun = {
  plan: SitePlan | null;
  look: SiteLook | null;
  design: { from: 'library' | 'family'; name: string; idea: string; score?: number } | null;
  /** The design was made before Approve (the performed scene), or is being made in this run. */
  designAt: number | null;
  pages: SitePageView[];
  liveAt: number | null;
  checkAt: number | null;
  gates: Partial<Record<'types' | 'bundle' | 'pages' | 'forms', SiteGate>>;
  end: { kind: 'running' | 'ready' | 'stopped'; at: number | null; summary: string };
  shellAt: number | null;
};

type Ev<T extends StoredJobEvent['type']> = Extract<StoredJobEvent, { type: T }>;
const upTo = (events: StoredJobEvent[], abs: number) => events.filter((e) => atOf(e) <= abs);

/** The run as it stood `t` ms after Approve. `prepared`: the Brief's design, when it was made before Approve. */
export function foldSiteRun(run: RunEvents, prepared: SitePrepared | null, briefPages: { key: string; sections: string[] }[], t: number): SiteRun {
  const abs = run.t0 + t;
  const rel = (e: StoredJobEvent) => Math.max(0, atOf(e) - run.t0);
  let plan: SitePlan | null = null;
  let look: SiteLook | null = prepared?.look ?? null;
  let designAt: number | null = prepared ? 0 : null;
  let shellAt: number | null = null;
  const wordsAt: Record<string, number> = {};
  const composedAt: Record<string, number> = {};
  for (const e of upTo(run.spec.events, abs)) {
    if (e.type === 'site.plan') {
      plan = (e as Ev<'site.plan'>).plan as SitePlan;
      if (shellAt === null && plan.pages.length) shellAt = rel(e);
      for (const p of plan.pages) {
        if (p.sections.length && wordsAt[p.key] === undefined) wordsAt[p.key] = rel(e);
        if (p.sections.length && p.sections.every((s) => s.composition || s.block) && composedAt[p.key] === undefined) composedAt[p.key] = rel(e);
      }
    }
    if (e.type === 'site.look') { look = (e as Ev<'site.look'>).look as SiteLook; designAt ??= rel(e); }
  }
  // the Builds: the newest that had started, over the pages of those before it (a Build again keeps what was written)
  const section: Record<string, SectionState> = {};
  const writing: Record<string, number> = {};
  const checked: Record<string, number> = {};
  const shots: Record<string, string> = {};
  let liveAt: number | null = null;
  let checkAt: number | null = null;
  const gates: SiteRun['gates'] = {};
  let end: SiteRun['end'] = { kind: 'running', at: null, summary: '' };
  const started = run.builds.filter((b) => b.events.length && atOf(b.events[0]) <= abs);
  for (const b of started) {
    checkAt = null;
    end = { kind: 'running', at: null, summary: '' };
    for (const e of upTo(b.events, abs)) {
      if (e.type === 'site.section') { const s = e as Ev<'site.section'>; section[`${s.page}#${s.id}`] = s.state as SectionState; }
      if (e.type === 'site.page') {
        const p = e as Ev<'site.page'>;
        if (p.state === 'writing' && writing[p.path] === undefined) writing[p.path] = rel(e);
        if (p.state === 'checked' || p.state === 'visited') checked[p.path] ??= rel(e);
        if (p.shot) shots[p.path] = p.shot;
      }
      if (e.type === 'site.live') liveAt ??= rel(e);
      if (e.type === 'phase' && (e as Ev<'phase'>).phase === 'check') checkAt ??= rel(e);
      if (e.type === 'site.gate') { const g = e as Ev<'site.gate'>; gates[g.gate as keyof SiteRun['gates']] = { ok: g.ok, errors: g.errors, detail: g.detail }; }
      if (e.type === 'done') { const d = e as Ev<'done'>; end = { kind: d.ok ? 'ready' : 'stopped', at: rel(e), summary: d.summary ?? '' }; }
    }
  }
  // a Plan that stopped before any Build ends the run too
  const specDone = upTo(run.spec.events, abs).find((e) => e.type === 'done') as Ev<'done'> | undefined;
  if (specDone && !specDone.ok && end.kind === 'running') end = { kind: 'stopped', at: rel(specDone), summary: specDone.summary ?? '' };

  const shellPages: PlanPage[] = plan?.pages ?? [];
  const pages: SitePageView[] = shellPages.map((p) => {
    const intents = briefPages.find((x) => x.key === p.key)?.sections ?? [];
    return {
      key: p.key, path: p.path, title: p.title, intents,
      sections: p.sections.map((s) => ({
        id: s.id, kind: s.kind, heading: s.heading, tone: s.tone, composed: !!(s.composition || s.block), samples: s.samples.length > 0,
        state: section[`${p.path}#${s.id}`] ?? 'planned',
      })),
      wordsAt: wordsAt[p.key] ?? null, composedAt: composedAt[p.key] ?? null, writingAt: writing[p.path] ?? null, checkedAt: checked[p.path] ?? null,
      shot: shots[p.path] ?? null,
    };
  });
  const design = prepared
    ? { from: prepared.library ? 'library' as const : 'family' as const, name: prepared.library?.name ?? prepared.family.name, idea: prepared.family.idea, score: prepared.library?.score }
    : look ? { from: 'family' as const, name: look.summary.split(/[.:—]/)[0].slice(0, 60), idea: look.character } : null;
  return { plan, look, design, designAt, pages, liveAt, checkAt, gates, end, shellAt };
}

/* ---------- the schedule: the design and the shell performed, the rest live ---------- */

const DESIGN_MS = 8000;
const SHELL_MS = 6500;

export type SiteFrame = {
  scene: SiteScene;
  /** the design scene's own clock (0 → 1 over its beat), so its parts are revealed in order */
  designK: number;
  shellK: number;
  camera: { region: 'design' | 'site' | 'storyboard'; focus?: string; zoom: 'storyboard' | 'region' | 'item' };
  caption: { title: string; line: string };
  rail: { scene: SiteScene; label: string; status: 'upcoming' | 'playing' | 'waiting' | 'live' | 'done' | 'failed' | 'skipped'; text: string }[];
  canSkip: boolean;
  hz: 10 | 4 | 0;
  /** The stage takes the site's accent from here on. */
  accent: boolean;
};

/** When the performed scenes play: the design as soon as it exists, then the shell; `skipAt` collapses what is left. */
export function siteBeats(r: SiteRun, skipAt: number | null) {
  const d0 = r.designAt ?? Number.POSITIVE_INFINITY;
  let designEnd = d0 + DESIGN_MS;
  let shellEnd = designEnd + SHELL_MS;
  if (skipAt !== null && skipAt < shellEnd) { designEnd = Math.min(designEnd, skipAt); shellEnd = Math.min(shellEnd, Math.max(skipAt, designEnd)); }
  return { designStart: d0, designEnd, shellEnd };
}

export function directSite(r: SiteRun, t: number, name: string, skipAt: number | null, cycle: number): SiteFrame {
  const { designStart, designEnd, shellEnd } = siteBeats(r, skipAt);
  const total = r.pages.length;
  const composed = r.pages.filter((p) => p.composedAt !== null).length;
  const worded = r.pages.filter((p) => p.wordsAt !== null).length;
  const writtenPages = r.pages.filter((p) => p.checkedAt !== null).length;
  const sections = r.pages.reduce((n, p) => n + p.sections.length, 0);
  const ready = r.pages.reduce((n, p) => n + p.sections.filter((s) => s.state === 'ready').length, 0);
  const building = r.pages.some((p) => p.writingAt !== null);
  const over = r.end.kind !== 'running';
  const scene: SiteScene = over || r.checkAt !== null ? 'launch'
    : t < designEnd ? 'design'
    : t < shellEnd || !building ? 'sitemap'
    : 'pages';
  // the page in focus while pages are written: one with a writer at work, the newest first, cycling every few seconds
  const busy = r.pages.filter((p) => p.sections.some((s) => s.state === 'writing' || s.state === 'checking' || s.state === 'fixing'));
  const focusPage = busy.length ? busy[cycle % busy.length] : [...r.pages].filter((p) => p.writingAt !== null).sort((a, b) => (b.writingAt ?? 0) - (a.writingAt ?? 0))[0];
  const camera: SiteFrame['camera'] = scene === 'design' ? { region: 'design', zoom: 'region' }
    : scene === 'sitemap' ? { region: 'site', zoom: 'region' }
    : scene === 'pages' && focusPage ? { region: 'site', focus: focusPage.key, zoom: 'item' }
    : scene === 'pages' ? { region: 'site', zoom: 'region' }
    : { region: 'storyboard', zoom: 'storyboard' };
  const g = r.gates;
  const gateLine = (['types', 'bundle', 'pages', 'forms'] as const).map((k) => `${{ types: 'Types', bundle: 'Production build', pages: 'Pages', forms: 'Forms' }[k]} ${g[k] ? (g[k]!.ok ? '✓' : '…') : '·'}`).join('  ');
  const caption = scene === 'design'
    ? { title: 'The design', line: r.design ? (r.design.from === 'library' ? `“${r.design.name}” from the design library, made ${name}'s own` : `A new design family for ${name}: ${r.design.name}`) : 'Designing the look' }
    : scene === 'sitemap'
      ? { title: 'The site map', line: worded < total ? `${total} pages, written all at once: ${worded} of ${total} have their words` : composed < total ? `Every page has its words; ${composed} of ${total} laid out` : `${total} pages, ${sections} sections, every one laid out` }
      : scene === 'pages'
        ? { title: 'The pages', line: `${writtenPages} of ${total} pages written · ${ready} of ${sections} sections ready${focusPage ? ` · now: ${focusPage.title}` : ''}` }
        : r.end.kind === 'ready' ? { title: `${name} is live`, line: 'Every page written, checked on desktop and phone, every form sent' }
          : r.end.kind === 'stopped' ? { title: 'The build stopped', line: r.end.summary || 'What was written is kept: build again to finish it' }
            : { title: 'The checks', line: gateLine };
  const st = (done: boolean, now: boolean, waiting = false) => (done ? 'done' : now ? (waiting ? 'waiting' : 'live') : 'upcoming') as SiteFrame['rail'][number]['status'];
  const rail: SiteFrame['rail'] = [
    { scene: 'design', label: 'Design', status: r.designAt === null ? (t > 0 ? 'waiting' : 'upcoming') : t >= designEnd ? 'done' : 'playing', text: r.design ? (r.design.from === 'library' ? 'From the library' : 'New family') : '—' },
    { scene: 'sitemap', label: 'Site map', status: st(composed === total && total > 0 && t >= shellEnd, scene === 'sitemap'), text: total ? `${total} pages · ${composed} laid out` : '—' },
    { scene: 'pages', label: 'Pages', status: st(writtenPages === total && total > 0, building && !over && r.checkAt === null), text: total ? `${writtenPages} / ${total}` : '—' },
    { scene: 'launch', label: 'Checks', status: r.end.kind === 'stopped' ? 'failed' : st(r.end.kind === 'ready', r.checkAt !== null), text: r.end.kind === 'ready' ? 'Live' : r.checkAt !== null ? 'Checking' : '—' },
  ];
  return {
    scene, camera, caption, rail,
    designK: Math.max(0, Math.min(1, (t - designStart) / DESIGN_MS)),
    shellK: Math.max(0, Math.min(1, (t - designEnd) / SHELL_MS)),
    canSkip: !over && t < shellEnd && r.designAt !== null,
    hz: over ? 0 : t < shellEnd + 500 ? 10 : 4,
    accent: t >= designStart + DESIGN_MS * 0.6,
  };
}

/* ---------- the agents ---------- */

export type SiteTrack = { id: string; group: 'build' | 'words' | 'design'; label: string; who: string; kind: 'ai' | 'generator'; state: 'waiting' | 'working' | 'done' | 'failed'; task?: string; since: number | null; intervals: { from: number; to: number | null }[] };

const modelName = (m?: string) => (!m ? '' : m.includes('opus') ? 'Opus 5.5' : m.includes('sonnet') ? 'Sonnet 5.5' : m.includes('haiku') ? 'Haiku 5.5' : m);

/**
 * Every agent of the run up to `t`: the page writers and layouts (the Plan), the writers and fixers (the Build), the
 * checks. `end`: how the run ended — a stopped run's agents never said they stopped, so whoever was still at work then
 * is shown as stopped (failed), and a finished run's as done.
 */
export function siteTracks(run: RunEvents, t: number, end?: SiteRun['end']): SiteTrack[] {
  const abs = run.t0 + t;
  const tracks = new Map<string, SiteTrack>();
  const rel = (e: StoredJobEvent) => Math.max(0, atOf(e) - run.t0);
  const feed = (events: StoredJobEvent[], prefix: string) => {
    for (const e of upTo(events, abs)) {
      if (e.type !== 'build.agent') continue;
      const a = e as Ev<'build.agent'>;
      const id = `${prefix}${a.id}`;
      const group: SiteTrack['group'] = /^(w\d+|fix-)/.test(a.id) ? 'build' : a.id === 'look' ? 'design' : 'words';
      const tr = tracks.get(id) ?? { id, group, label: a.label, who: modelName(a.model), kind: 'ai' as const, state: 'waiting' as const, since: null, intervals: [] };
      tr.label = a.label;
      tr.who = modelName(a.model) || tr.who;
      if (a.text) tr.task = a.text;
      if (a.state === 'working' && tr.state !== 'working') { tr.since = rel(e); tr.intervals.push({ from: rel(e), to: null }); }
      if (a.state !== 'working' && tr.state === 'working') { const last = tr.intervals[tr.intervals.length - 1]; if (last) last.to = rel(e); }
      tr.state = a.state as SiteTrack['state'];
      tracks.set(id, tr);
    }
  };
  feed(run.spec.events, 's:');
  for (const b of run.builds) feed(b.events, 'b:');
  if (run.look) feed(run.look.events, 'l:');
  // the final checks: no AI, until a fixer is needed
  for (const b of run.builds) {
    const evs = upTo(b.events, abs);
    const check = evs.find((e) => e.type === 'phase' && (e as Ev<'phase'>).phase === 'check');
    if (!check) continue;
    const done = evs.find((e) => e.type === 'done');
    tracks.set(`b:checks:${b.job.id}`, { id: `b:checks:${b.job.id}`, group: 'build', label: 'Checks', who: 'tsc, next build, visits · no AI', kind: 'generator', state: done ? 'done' : 'working', since: rel(check), intervals: [{ from: rel(check), to: done ? rel(done) : null }] });
  }
  if (end && end.kind !== 'running' && end.at !== null && t >= end.at) {
    for (const tr of tracks.values()) {
      if (tr.state !== 'working') continue;
      tr.state = end.kind === 'ready' ? 'done' : 'failed';
      const last = tr.intervals[tr.intervals.length - 1];
      if (last && last.to === null) last.to = end.at;
    }
  }
  return [...tracks.values()];
}
