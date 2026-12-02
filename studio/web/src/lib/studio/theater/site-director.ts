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
import { AREA_IN, DESIGN_SPAN, END_IN, LAUNCH_IN, RELEASE, REVEAL_MAX, SITE_HOLD, SITE_WARM, TILE_DRAFT, TILE_MIN, TILE_STEP } from './pace';

export type SiteScene = 'design' | 'sitemap' | 'pages' | 'launch';
export type RailStatus = 'upcoming' | 'playing' | 'waiting' | 'live' | 'done' | 'failed' | 'skipped';

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** The design scene's length (ms), when the design is made after Approve (one made before it was seen on the Brief: no scene). The board's reveal, the pages
 * finished meanwhile shown ready one after another, the launch and the end card are paced as ./pace.ts says. */
export const DESIGN_MS = DESIGN_SPAN;
/** The person's character charging up and letting the crew go (ms): played over the board, which does not wait for it. */
export const BURST_MS = 1500;

/* ---------- the schedule ---------- */

export type SiteSchedule = {
  /** The design and the site map were made before Approve: no design scene, the board quick and real from its first moment. */
  warm: boolean;
  designStart: number | null; designEnd: number | null;
  /** The board's reveal: its first card `areaIn` after it starts, one card every `step`, each Drafted for `draft` first. */
  mapStart: number | null; areaIn: number; step: number; draft: number; mapEnd: number | null;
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
  // (a design made before Approve: the board after it is revealed at the quicker pace, its pages being planned already)
  const warm = m.designAt === 0;
  const designStart = m.designAt;
  // The design always plays in full, also one made before Approve (it was seen on the Brief, but Approve is where the build's film begins: the
  // person asked for it, 2026-12-02). The work goes on behind it: nothing waits for the scene.
  const designEnd = endOf(designStart, rd ? 1200 : DESIGN_MS);
  const areaIn = rd ? 0 : warm ? SITE_WARM.AREA_IN : AREA_IN;
  const draft = rd || warm ? 0 : TILE_DRAFT;
  const step = rd ? 0 : warm ? clamp(SITE_WARM.REVEAL_MAX / Math.max(1, n), TILE_MIN, SITE_WARM.TILE_STEP) : clamp(REVEAL_MAX / Math.max(1, n), TILE_MIN, TILE_STEP);
  const mapStart = designEnd !== null && m.shellAt !== null ? Math.max(designEnd, m.shellAt) : null;
  const mapEnd = endOf(mapStart, rd ? 400 : areaIn + Math.max(0, n - 1) * step + draft + (warm ? SITE_WARM.HOLD : SITE_HOLD));
  const burstAt = mapEnd !== null && m.workAt !== null ? Math.max(mapEnd, m.workAt) : null;
  // (a burst that falls after the cut is not played: the crew is simply there)
  const burst = burstAt !== null && !rd && (cut === null || burstAt < cut);
  // the cards are real once the board is drawn: what the writers are doing shows at once, whether or not the crew is out yet
  const pagesAt = mapEnd;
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
  // a build with no checks (no check phase) is ready with its last page: no launch is performed, the Ready card comes as the last card turns ready
  const plain = m.checkAt === null;
  const launchAt = halt !== null ? halt : checks === null ? null : plain ? Math.max(checks, Number.isFinite(last) ? last : 0, from) : Math.max(checks, Number.isFinite(last) ? last + LAUNCH_IN : 0, from + LAUNCH_IN);
  const endAt = halt !== null ? halt : m.doneAt === null || launchAt === null ? null : Math.max(m.doneAt, launchAt + (rd ? 300 : plain ? 360 : END_IN));
  return { warm, designStart, designEnd, mapStart, areaIn, step, draft, mapEnd, burstAt, burst, pagesAt, released, launchAt, endAt, cut };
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
  /** Every page's sections: how many are written and checked, of how many (none before the board is real). */
  sections: { ready: number; total: number };
  /** The pages with no sections yet (their words are still being planned). */
  unplanned: number;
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
    const at = sc.mapStart === null ? Number.POSITIVE_INFINITY : sc.mapStart + sc.areaIn + i * sc.step;
    const key = `page:${p.key}`;
    if (t < at && !inPages) wait.add(key);
    const drafted = !inPages && t >= at && t < at + sc.draft && sc.step > 0;
    if (!inPages) {
      const look = drafted ? { phase: 'drafted' as const, pill: 'Drafted', more: null, foot: null } : { phase: 'planned' as const, pill: 'Planned', more: null, foot: null };
      return siteTile(p, look, { planned: true });
    }
    const released = sc.released[p.key];
    const shown = p.phase !== 'ready' || (released !== undefined && t >= released);
    const look = tileLook(p, { stopped, ready: shown });
    return siteTile(p, look, { shot: look.phase === 'ready' ? p.shot : null });
  });
  const chromeAt = sc.mapStart === null ? Number.POSITIVE_INFINITY : sc.mapStart + sc.areaIn + r.pages.length * sc.step;
  const chromeKey = 'area:site';
  if (!inPages && t < chromeAt) wait.add(chromeKey);
  const chrome = r.pages.length ? chromeTile(r.chrome, { stopped, held: !inPages }) : null;
  const ready = tiles.filter((x) => x.phase === 'ready').length;
  const live = new Set(r.liveUrl ? tiles.filter((x) => x.phase === 'ready').map((x) => x.id) : []);
  const newest = tiles.filter((x) => x.phase === 'ready').sort((a, b) => (sc.released[b.id] ?? 0) - (sc.released[a.id] ?? 0))[0]?.id ?? null;
  const c = (f: (x: PageCardTile) => boolean) => tiles.filter(f).length;
  const counts = { ready, building: c((x) => x.phase === 'writing' || x.phase === 'checking' || x.phase === 'mapping'), fixing: c((x) => x.phase === 'fixing'), toGo: c((x) => x.phase === 'planned' || x.phase === 'drafted' || x.phase === 'mapped') };
  const revealing = sc.mapStart !== null && sc.mapEnd !== null && t >= sc.mapStart && t < sc.mapEnd;
  const sections = { ready: inPages ? r.pages.reduce((n, p) => n + p.ready, 0) : 0, total: r.pages.reduce((n, p) => n + p.sections.length, 0) };
  const unplanned = inPages ? r.pages.filter((p) => !p.sections.length).length : 0;
  return { tiles, chrome, wait, revealing, ready, total: tiles.length, live, newest, counts, sections, unplanned, snapping: !!r.liveUrl && !o.over && tiles.some((x) => x.phase === 'ready' && !x.shot) };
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
    { scene: 'design', label: 'Design', status: designDone ? 'done' : sc.designStart !== null && t >= sc.designStart ? 'playing' : t > 0 && scene === 'design' ? 'waiting' : 'upcoming', text: design ? (sc.warm ? 'Made before' : design.from === 'library' ? 'Saved design' : 'New design') : '—' },
    { scene: 'sitemap', label: 'Site map', status: scene === 'design' ? 'upcoming' : mapDone ? 'done' : sc.mapStart === null ? 'waiting' : 'playing', text: n ? `${n} page${n === 1 ? '' : 's'}` : '—' },
    { scene: 'pages', label: 'Pages', status: scene === 'design' || scene === 'sitemap' ? 'upcoming' : st(launching && allReady, scene === 'pages', sc.pagesAt === null || t < sc.pagesAt), text: n ? `${board.ready} / ${n}` : '—' },
    { scene: 'launch', label: 'Launch', status: r.end.kind === 'failed' && over ? 'failed' : over && r.end.kind === 'ready' ? 'done' : st(false, scene === 'launch' && !over), text: over && r.end.kind === 'ready' ? 'Live' : scene === 'launch' && started ? `${Object.values(r.gates).filter((g) => g?.ok).length} / 4` : '—' },
  ];
  if (over && r.end.kind === 'stopped') for (const x of rail) if (x.status === 'live' || x.status === 'playing' || x.status === 'waiting') x.status = 'failed';

  const caption = scene === 'design'
    ? { title: 'The design', line: !design ? 'Designing the look' : design.from === 'library' ? `“${design.name}” from the design library, made ${o.name}’s own` : design.fallback ? 'No saved design fits this site, so Studio designed a new one' : `A new design for ${o.name}: ${design.name}` }
    : scene === 'sitemap' ? { title: 'The site map', line: `${n} page${n === 1 ? '' : 's'} and the navigation that joins them` }
    : scene === 'pages' ? { title: 'The pages', line: sc.pagesAt === null || t < sc.pagesAt ? 'The writers are getting to work' : `${board.ready} of ${n} pages ready${board.counts.building ? ` · ${board.counts.building} being made` : ''}` }
    : over ? (shownEnd === 'ready' ? { title: `${o.name} is live`, line: r.checkAt !== null ? 'Every page written, checked on desktop and phone, every form sent' : 'Every page written and live' } : shownEnd === 'stopped' ? { title: 'The build stopped', line: 'What was made is kept: carry on to finish it' } : { title: 'The build didn’t finish', line: r.end.summary || 'What was made is kept' })
    : started ? { title: 'The checks', line: 'Types, the production build, every page, every form' } : { title: 'The pages', line: 'Every page is written' };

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
