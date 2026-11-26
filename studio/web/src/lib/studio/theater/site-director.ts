/**
 * The website build film's director: what is on stage at a moment (views/site-stage.tsx draws it). Pure: the clock gives `t` (ms since Approve), the
 * folded run (site-run.ts) gives what has really happened, the schedule says when each performed part plays.
 *
 * Four scenes in strict order, each gated on its real moment and never shown done before it is:
 *   Design    once the design is known (the Brief's prepared one is known at Approve, a new one when the run's look arrives): played whole, about 7 s: where
 *             it came from, the palette dropping in, a type specimen in the site's faces, the kit parts. After it the stage wears the site's accent.
 *   Site map  once the design has played and the shell exists: the navigation draws and a card pops in per page.
 *   Pages     once the board is revealed and an agent is at work: the crew bursts out of the person's character onto the cards; each page then goes on
 *             as it really is (words, layout, n of m sections, checking, fixing, ready) and every page finished meanwhile is shown ready at its own moment,
 *             one after another; the live window shows the running site at the newest.
 *   Launch    once the Build's final checks begin: types, the production build, every page visited, every form sent; then the Ready card.
 * The same cuts as the app's film: Skip puts what is ready at once and goes to what is being made now, a stop ends the performance where it is.
 * The numbers are the app's board choreography (schedule.ts `introOf`), taken to a site: no database, no demo data, a design to show first.
 */
import type { StepItem } from '@/components/kiln/steps';
import type { PageCardTile } from '@/components/studio/theater/page-card';
import type { RunEvents } from './types';
import type { SitePrepared } from 'studio-shared';
import { chromeTile, designOrigin, siteMilestones, siteTile, tileLook, type DesignOrigin, type SiteMilestones, type SiteRun } from './site-run';
import { compressTimeline, pictureTimes, type Compressed } from './timeline';

export type SiteScene = 'design' | 'sitemap' | 'pages' | 'launch';
export type RailStatus = 'upcoming' | 'playing' | 'waiting' | 'live' | 'done' | 'failed' | 'skipped';

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** The design scene's length (ms), the board's reveal (the first card, the cards one after another, a card's Drafted, a hold), the burst, and what follows. */
export const DESIGN_MS = 7500;
const AREA_IN = 500, TILE_DRAFT = 650, REVEAL_HOLD = 900, REVEAL_MAX = 3200, TILE_STEP = 320, TILE_MIN = 80;
/** From the burst's start to the pages scene (the person's character charges up, the crew flies out). */
export const BURST_MS = 1500;
/** Pages finished meanwhile are shown ready this far apart; the launch comes this long after the last; the end card after the launch. */
const RELEASE = 650, LAUNCH_IN = 900, END_IN = 1500;

/* ---------- the schedule ---------- */

export type SiteSchedule = {
  designStart: number | null; designEnd: number | null;
  mapStart: number | null; step: number; mapEnd: number | null;
  burstAt: number | null; burst: boolean; pagesAt: number | null;
  /** When each page that is ready is shown ready (its key): one after another, never before the pages scene. */
  released: Record<string, number>;
  launchAt: number | null; endAt: number | null;
  /** Skip, or a stop: the performance is cut here. */
  cut: number | null;
};

/**
 * When the performed parts play: the design as soon as it is known, the site map once the design has played and the shell exists, the burst once the
 * board is revealed and an agent is at work. `skipAt`: where the person pressed Skip; a stop (or a run that didn't finish) cuts the performance too.
 * `n`: how many pages the site has (the reveal's pace).
 */
export function siteSchedule(m: SiteMilestones, n: number, o: { skipAt: number | null; reduced: boolean }): SiteSchedule {
  const halt = m.stopAt ?? m.failAt;
  const cut = o.skipAt !== null || halt !== null ? Math.min(o.skipAt ?? Number.POSITIVE_INFINITY, halt ?? Number.POSITIVE_INFINITY) : null;
  const endOf = (start: number | null, d: number) => (start === null ? null : cut === null ? start + d : start >= cut ? start : Math.min(start + d, cut));
  const rd = o.reduced;
  const designStart = m.designAt;
  const designEnd = endOf(designStart, rd ? 1200 : DESIGN_MS);
  const step = rd ? 0 : clamp(REVEAL_MAX / Math.max(1, n), TILE_MIN, TILE_STEP);
  const mapStart = designEnd !== null && m.shellAt !== null ? Math.max(designEnd, m.shellAt) : null;
  const mapEnd = endOf(mapStart, rd ? 400 : AREA_IN + Math.max(0, n - 1) * step + TILE_DRAFT + REVEAL_HOLD);
  const burstAt = mapEnd !== null && m.workAt !== null ? Math.max(mapEnd, m.workAt) : null;
  // (a burst that falls after the cut is not played: the crew is simply there)
  const burst = burstAt !== null && !rd && (cut === null || burstAt < cut);
  const pagesAt = burstAt === null ? null : burstAt + (burst ? BURST_MS : 0);
  const released: Record<string, number> = {};
  let last = Number.NEGATIVE_INFINITY;
  const gap = rd || (cut !== null && pagesAt !== null && pagesAt <= cut + 1) ? 0 : RELEASE;
  if (pagesAt !== null) {
    for (const [key, at] of Object.entries(m.readyAt).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))) {
      last = Math.max(at, pagesAt, last + gap);
      released[key] = halt !== null ? Math.min(last, halt) : last;
    }
  }
  const from = pagesAt ?? mapEnd ?? 0;
  const checks = m.checkAt ?? m.doneAt;
  const launchAt = halt !== null ? halt : checks === null ? null : Math.max(checks, Number.isFinite(last) ? last + LAUNCH_IN : 0, from + LAUNCH_IN);
  const endAt = halt !== null ? halt : m.doneAt === null || launchAt === null ? null : Math.max(m.doneAt, launchAt + (rd ? 300 : END_IN));
  return { designStart, designEnd, mapStart, step, mapEnd, burstAt, burst, pagesAt, released, launchAt, endAt, cut };
}

/* ---------- the board at a moment ---------- */

export type SiteBoard = {
  tiles: PageCardTile[];
  chrome: PageCardTile | null;
  /** The cards not shown yet (the board is being revealed): drawn, unseen. */
  wait: ReadonlySet<string>;
  /** The board's reveal is under way. */
  revealing: boolean;
  ready: number; total: number;
  /** The pages that are live (ready, and the site answers), and the one that most recently became ready (the live window's page). */
  live: ReadonlySet<string>;
  newest: string | null;
  counts: { ready: number; building: number; fixing: number; toGo: number };
  /** The running site's pictures are being taken: a ready card still waiting for its own says so. */
  snapping: boolean;
};

/**
 * The board at `t`: a card per page where it is, held back as the film plays. Before the board's moment nothing of it; then its cards one after another
 * (each Drafted, then Planned); the burst; from the pages scene each page as it really is, a page that finished meanwhile turning ready at its own moment.
 */
export function boardOf(r: SiteRun, sc: SiteSchedule, t: number, o: { over: boolean }): SiteBoard {
  const stopped = r.end.kind === 'stopped' && r.end.at !== null && t >= r.end.at;
  const inPages = sc.pagesAt !== null && t >= sc.pagesAt;
  const wait = new Set<string>();
  const tiles: PageCardTile[] = r.pages.map((p, i) => {
    const at = sc.mapStart === null ? Number.POSITIVE_INFINITY : sc.mapStart + AREA_IN + i * sc.step;
    const key = `page:${p.key}`;
    if (t < at && !inPages) wait.add(key);
    const drafted = !inPages && t >= at && t < at + TILE_DRAFT && sc.step > 0;
    if (!inPages) {
      const look = drafted ? { phase: 'drafted' as const, pill: 'Drafted', more: null, foot: null } : { phase: 'planned' as const, pill: 'Planned', more: null, foot: null };
      return siteTile(p, look, { planned: true });
    }
    const released = sc.released[p.key];
    const shown = p.phase !== 'ready' || (released !== undefined && t >= released);
    const look = tileLook(p, { stopped, ready: shown });
    return siteTile(p, look, { shot: look.phase === 'ready' ? p.shot : null });
  });
  const chromeAt = sc.mapStart === null ? Number.POSITIVE_INFINITY : sc.mapStart + AREA_IN + r.pages.length * sc.step;
  const chromeKey = 'area:site';
  if (!inPages && t < chromeAt) wait.add(chromeKey);
  const chrome = r.pages.length ? chromeTile(r.chrome, { stopped, held: !inPages }) : null;
  const ready = tiles.filter((x) => x.phase === 'ready').length;
  const live = new Set(r.liveUrl ? tiles.filter((x) => x.phase === 'ready').map((x) => x.id) : []);
  const newest = tiles.filter((x) => x.phase === 'ready').sort((a, b) => (sc.released[b.id] ?? 0) - (sc.released[a.id] ?? 0))[0]?.id ?? null;
  const c = (f: (x: PageCardTile) => boolean) => tiles.filter(f).length;
  const counts = { ready, building: c((x) => x.phase === 'writing' || x.phase === 'checking' || x.phase === 'mapping'), fixing: c((x) => x.phase === 'fixing'), toGo: c((x) => x.phase === 'planned' || x.phase === 'drafted' || x.phase === 'mapped') };
  const revealing = sc.mapStart !== null && sc.mapEnd !== null && t >= sc.mapStart && t < sc.mapEnd;
  return { tiles, chrome, wait, revealing, ready, total: tiles.length, live, newest, counts, snapping: !!r.liveUrl && !o.over && tiles.some((x) => x.phase === 'ready' && !x.shot) };
}

/* ---------- the final checks as steps ---------- */

/** The launch's four checks as Kiln's steps: each as its gate says (a gate that is not ok yet is being mended), the first not done being at work. */
export function launchSteps(r: SiteRun, started: boolean, over: SiteRun['end']['kind']): StepItem[] {
  const words: [string, string, string, 'types' | 'bundle' | 'pages' | 'forms'][] = [
    ['Check the code', 'Checking the code', 'The code checks out', 'types'],
    ['Build the site for production', 'Building the site for production', 'The production build passed', 'bundle'],
    ['Visit every page on desktop and phone', 'Visiting every page on desktop and phone', 'Every page visited on desktop and phone', 'pages'],
    ['Send every form with sample answers', 'Sending every form with sample answers', 'Every form sent and received in the Inbox', 'forms'],
  ];
  let doing = -1;
  return words.map(([todo, going, done, gate], i): StepItem => {
    const g = r.gates[gate];
    if (g?.ok) return { label: done, state: 'done', tech: g.detail };
    if (over === 'stopped' || over === 'failed') return { label: todo, state: doing < 0 && i === words.findIndex(([, , , k]) => !r.gates[k]?.ok) ? (over === 'stopped' ? 'stopped' : 'failed') : 'todo' };
    if (started && doing < 0) {
      doing = i;
      return { label: going, state: 'doing', sub: g && g.errors ? `Mending ${g.errors} problem${g.errors === 1 ? '' : 's'} the check found` : undefined, tech: g?.detail };
    }
    return { label: todo, state: 'todo' };
  });
}

/* ---------- the frame ---------- */

export type SiteFrame = {
  scene: SiteScene;
  rail: { scene: SiteScene; label: string; status: RailStatus; text: string }[];
  caption: { title: string; line: string };
  /** The design scene's own clock (0 → 1 over its beat), so its parts are revealed in order. */
  designK: number;
  canSkip: boolean;
  /** How often the clock should tick now (Hz): fast while something is performed, slow while live, 0 when over. */
  hz: 10 | 4 | 0;
  /** The stage takes the site's accent from here on. */
  accent: boolean;
  /** The crew is out (the burst has played). */
  crewOut: boolean;
  /** The person's character charges up, then lets go: the burst is on. */
  bursting: boolean;
  /** How the run ends as the film shows it: once its end card's moment comes (the film may lag the build). */
  end: SiteRun['end']['kind'];
  design: DesignOrigin | null;
};

/** How often the clock should tick at `t`: fast while something is performed, slow while the pages are made, not at all once the end has been seen. */
export function hzAt(sc: SiteSchedule, t: number, over: boolean): 10 | 4 | 0 {
  if (over && sc.endAt !== null && t > sc.endAt + 4000) return 0;
  const performing = (sc.designEnd !== null && t < sc.designEnd + 400) || (sc.mapEnd !== null && t < sc.mapEnd + 400) || (sc.pagesAt !== null && t < sc.pagesAt + 400)
    || Object.values(sc.released).some((x) => t < x + 800) || (sc.launchAt !== null && t < sc.launchAt + 1500);
  return performing ? 10 : 4;
}

export function directSite(r: SiteRun, sc: SiteSchedule, board: SiteBoard, t: number, o: { name: string; prepared: SitePrepared | null; reduced: boolean }): SiteFrame {
  const design = designOrigin(o.prepared, r.notes, r.look);
  const designK = sc.designStart === null || sc.designEnd === null ? 0 : sc.designEnd <= sc.designStart ? 1 : clamp((t - sc.designStart) / (sc.designEnd - sc.designStart), 0, 1);
  const shownEnd: SiteFrame['end'] = r.end.kind === 'running' || sc.endAt === null || t < sc.endAt ? 'running' : r.end.kind;
  const over = shownEnd !== 'running';
  const n = r.pages.length;
  const designDone = sc.designEnd !== null && t >= sc.designEnd;
  const mapDone = sc.mapEnd !== null && t >= sc.mapEnd;
  const launching = sc.launchAt !== null && t >= sc.launchAt;
  const scene: SiteScene = over || launching ? 'launch' : !designDone ? 'design' : !mapDone ? 'sitemap' : 'pages';
  const started = r.checkAt !== null;
  const allReady = n > 0 && board.ready === n;

  const st = (done: boolean, now: boolean, waiting = false): RailStatus => (done ? 'done' : now ? (waiting ? 'waiting' : 'live') : 'upcoming');
  const rail: SiteFrame['rail'] = [
    { scene: 'design', label: 'Design', status: designDone ? 'done' : sc.designStart !== null && t >= sc.designStart ? 'playing' : t > 0 && scene === 'design' ? 'waiting' : 'upcoming', text: design ? (design.from === 'library' ? 'Saved design' : 'New design') : '—' },
    { scene: 'sitemap', label: 'Site map', status: scene === 'design' ? 'upcoming' : mapDone ? 'done' : sc.mapStart === null ? 'waiting' : 'playing', text: n ? `${n} page${n === 1 ? '' : 's'}` : '—' },
    { scene: 'pages', label: 'Pages', status: scene === 'design' || scene === 'sitemap' ? 'upcoming' : st(launching && allReady, scene === 'pages', sc.pagesAt === null || t < sc.pagesAt), text: n ? `${board.ready} / ${n}` : '—' },
    { scene: 'launch', label: 'Launch', status: r.end.kind === 'failed' && over ? 'failed' : over && r.end.kind === 'ready' ? 'done' : st(false, scene === 'launch' && !over), text: over && r.end.kind === 'ready' ? 'Live' : scene === 'launch' && started ? `${Object.values(r.gates).filter((g) => g?.ok).length} / 4` : '—' },
  ];
  if (over && r.end.kind === 'stopped') for (const x of rail) if (x.status === 'live' || x.status === 'playing' || x.status === 'waiting') x.status = 'failed';

  const caption = scene === 'design'
    ? { title: 'The design', line: !design ? 'Designing the look' : design.from === 'library' ? `“${design.name}” from the design library, made ${o.name}’s own` : design.fallback ? 'No saved design fits this site, so Studio designed a new one' : `A new design for ${o.name}: ${design.name}` }
    : scene === 'sitemap' ? { title: 'The site map', line: `${n} page${n === 1 ? '' : 's'} and the navigation that joins them` }
    : scene === 'pages' ? { title: 'The pages', line: sc.pagesAt === null || t < sc.pagesAt ? 'The writers are getting to work' : `${board.ready} of ${n} pages ready${board.counts.building ? ` · ${board.counts.building} being made` : ''}` }
    : over ? (shownEnd === 'ready' ? { title: `${o.name} is live`, line: 'Every page written, checked on desktop and phone, every form sent' } : shownEnd === 'stopped' ? { title: 'The build stopped', line: 'What was made is kept: carry on to finish it' } : { title: 'The build didn’t finish', line: r.end.summary || 'What was made is kept' })
    : { title: 'The checks', line: started ? 'Types, the production build, every page, every form' : 'Every page is made: the checks are next' };

  const crewOut = sc.burstAt !== null && t >= sc.burstAt + (sc.burst ? 450 : 0);
  return {
    scene, rail, caption, designK, hz: hzAt(sc, t, over), design,
    canSkip: !over && sc.cut === null && !(sc.pagesAt !== null && t >= sc.pagesAt + 400 && Object.values(sc.released).every((x) => t >= x)),
    accent: sc.designStart !== null && t >= sc.designStart + (sc.designEnd !== null ? (sc.designEnd - sc.designStart) * 0.6 : 0),
    crewOut, bursting: sc.burst && sc.burstAt !== null && t >= sc.burstAt && t < sc.burstAt + BURST_MS && !over,
    end: shownEnd,
  };
}

/* ---------- a replay ---------- */

/**
 * The run as a replay plays it: the long waits (a stretch where nothing changes) shortened to a couple of seconds, with nothing inside what the film
 * performs touched: the design, the site map's reveal, the burst and the pages finished meanwhile shown one after another, the launch and the end card,
 * and the moments the shell, the first writer, the site and the end arrive. Measured on the whole run, as the app's replay is.
 */
export function siteReplayMap(ev: RunEvents, prepared: SitePrepared | null, n: number): Compressed {
  const m = siteMilestones(ev, prepared);
  const sc = siteSchedule(m, n, { skipAt: null, reduced: false });
  const keep: [number, number][] = [];
  const add = (a: number | null, b: number | null) => { if (a !== null && b !== null) keep.push([a, b]); };
  add(sc.designStart, sc.designEnd);
  add(sc.mapStart, sc.mapEnd);
  const lastReleased = Math.max(sc.pagesAt ?? 0, ...Object.values(sc.released));
  if (sc.burstAt !== null) add(sc.burstAt - 500, lastReleased + 2000);
  if (sc.launchAt !== null) add(sc.launchAt - 1000, (sc.endAt ?? sc.launchAt) + 5000);
  for (const [at, after] of [[m.shellAt, 3000], [m.workAt, 4000], [m.liveAt, 3000], [m.doneAt ?? m.failAt ?? m.stopAt, 5000]] as const) if (at !== null) add(at - 800, at + after);
  return compressTimeline(pictureTimes(ev), keep);
}
