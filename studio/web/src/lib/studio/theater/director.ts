/**
 * What is on stage at one moment: the scene, where the camera looks, the caption, the site map's phase, whether the
 * page cards have grown into frames, the page in close-up, the launch step, and the scene rail. Pure: given the run as
 * it stood at `t` and the schedule, it always answers the same — so a reload, a replay and the live page agree.
 * The Build film (2026-11-24 plan-mode design §6.4; a canvas of its own since 2026-11-25): the workflows are the interview's, on the Brief
 * view, so the Build's rail and world have none; the technical film is the database being created (its card's steps, `dbFrame`), its
 * schema drawn table after table and then seen whole, the demo data on that schema (each table's own rows typing in under its fields,
 * table after table, once they are in the database), the people you can sign in as, the look, the site map, the pages, the launch. The
 * camera opens on the database.
 */
import { machineOf, workflowKey, type Brief, type DbStep } from 'studio-shared';
import { erdDoc } from '@/components/studio/spec/erd-model';
import { happyPath, machineMoves } from '@/components/studio/spec/workflow-model';
import type { BuildPage, BuildState } from '@/components/studio/build/build-state';
import type { SpecState } from '@/lib/studio/spec-state';
import { dbTimes, presentAt } from './schedule';
import { demoOf } from './world';
import type { Beat, DbFrame, DbState, Drafts, Frame, LaunchStep, Milestones, RailStatus, RunEnd, SceneKey, Schedule, Sizes } from './types';

/* ---------- sizes ---------- */

/** The run's sizes, from the data model as it stands and the Brief's demo rows. */
export function sizesOf(spec: SpecState, brief: Brief | null, sample?: Record<string, Record<string, unknown>[]> | null): Sizes {
  const doc = erdDoc({ ...spec, live: false }, { showBase: true });
  const tables = doc.tables.filter((t) => t.table.layer !== 'base').map((t) => t.table.id);
  const relations = doc.relations.map((r) => ({ id: r.id, from: r.from, to: r.to }));
  const flows = spec.wfOrder.map((k) => spec.workflows[k]).filter(Boolean);
  const machines = flows
    .filter((w) => w.kind === 'stateMachine')
    .map((w) => {
      const mm = machineOf(w);
      if (!mm) return null;
      const path = happyPath(mm);
      // the states along the way through first, then the rest, in the machine's own order
      const along = [mm.initial, ...path.map((t) => t.to)];
      const states = [...new Set([...along, ...mm.states])].filter((x) => mm.states.includes(x));
      return { key: workflowKey(w), states, moves: machineMoves(mm).map((_, i) => `e${i}`), path: along };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.states.length + b.moves.length - (a.states.length + a.moves.length));
  const other = flows.filter((w) => w.kind !== 'stateMachine').map((w) => w.label ?? workflowKey(w));
  const seed = brief?.demo.seed;
  // (the tables whose demo rows the schema shows, in the order they go in: the world draws a panel for each of the same list)
  const featured = demoOf({ spec, brief, sample }, doc).map(({ model, rows }) => ({ model, rows: rows.length }));
  const people = (seed?.logins.length ? seed.logins : spec.seed?.demo ?? []).map((u) => u.email);
  // (the board's tiles: its pages, and an area's header and footer each; its pages in its reading order, area after area as their pages come)
  const plan = spec.screens?.pages ?? [];
  const tiles = plan.length + Object.keys(spec.screens?.surfaces ?? {}).length;
  const areas = [...new Set(plan.map((p) => p.surface))];
  const order = areas.flatMap((a) => plan.filter((p) => p.surface === a).map((p) => p.id));
  return { tables, relations, machines, other, art: !!spec.look?.art, featured, people, tiles, order };
}

/* ---------- the frame ---------- */

export type DirectorInput = {
  /** ms since the Approve */
  t: number;
  spec: SpecState;
  /** The Build as the board shows it (at the presentation clock, use-theater.ts). */
  build: BuildState | null;
  drafts: Drafts;
  m: Milestones;
  name: string;
  end: RunEnd;
  /** The Spec as the board shows it (at the presentation clock), for the site map's words: its mappers and how many pages are mapped. The Spec when not given. */
  board?: SpecState;
};

/**
 * The scenes in the order they play, the technical film: the database (the scene keyed `data`: its card, then its schema), the demo data,
 * the look, the site map, the pages, the launch. (The workflows are the interview's: the Brief view's, not a scene of the Build.)
 */
const RAIL: { scene: SceneKey; label: string }[] = [
  { scene: 'data', label: 'Database' },
  { scene: 'demo', label: 'Demo data' },
  { scene: 'look', label: 'Look' },
  { scene: 'sitemap', label: 'Site map' },
  { scene: 'pages', label: 'Pages' },
  { scene: 'launch', label: 'Launch' },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The first scene played after the intro, where the intro's camera goes: the database. */
export function firstScene(sc: Schedule): SceneKey {
  return sc.beats.find((b) => b.scene !== 'intro')?.scene ?? 'data';
}

/** A live beat that follows its own scene, performed: the stage holds on it until what it shows has happened (the database being created). */
const holding = (sc: Schedule, b: Beat | undefined) => !!b && b.mode === 'live' && sc.beats.some((x) => x.scene === b.scene && x.mode === 'performed' && x.end <= b.start);

const DB_STATE: Record<DbStep, DbState> = { creating: 'creating', pushed: 'loading', loaded: 'ready', ready: 'ready', failed: 'failed' };

/**
 * The app's database on stage (its card on the Build's canvas, theater/build-nodes.tsx `DbCardNode`), from the steps the run had told of it by then (`m` is as of then): being
 * created, its tables in and the demo rows loading, ready, or refused (`failedAt` 1: after its tables were in, so it is the rows). A run
 * that told none of them yet waits for it; one whose database was there from its start (a change to the plan) has it ready. Only in the
 * scenes that show it (the database, the demo data, and the intro when the database comes first); never for a run that never tells it.
 */
export function dbFrame(m: Milestones, sc: Schedule, spec: SpecState, scene: SceneKey, first: SceneKey): DbFrame | null {
  if (scene !== 'data' && scene !== 'demo' && !(scene === 'intro' && first === 'data')) return null;
  if (!m.dbTold && m.specEnd !== null) return null;
  const told = m.db, last = told[told.length - 1];
  const at = told.map((x) => x.step).lastIndexOf('creating');
  const creating = at < 0 ? undefined : told[at];
  const loaded = [...told].reverse().find((x) => x.step === 'loaded');
  const state: DbState = last ? DB_STATE[last.step] : m.seedLoaded !== null ? 'ready' : m.dbPushed !== null ? 'loading' : m.dbStart !== null ? 'creating' : 'waiting';
  return {
    state,
    failedAt: told.slice(at + 1).some((x) => x.step === 'pushed') ? 1 : 0,
    fresh: creating?.fresh !== false,
    tables: creating?.tables ?? sc.reveal.data.tables.length,
    rows: loaded?.rows ?? spec.seed?.rows ?? 0,
    people: loaded?.people ?? spec.seed?.users ?? 0,
    ...(state === 'failed' && last?.reason ? { reason: last.reason } : {}),
  };
}

/**
 * The demo data's table at `t` on the schema (`turn`, its model: the camera on it, its rows typing in) and how long its turn is (`span`, ms: too short a
 * turn is not flown to), none before the first turn or once every table's rows are in.
 */
export function demoAt(reveal: Schedule['reveal'], t: number): { turn: string | null; span: number } {
  const ts = reveal.demo.tables;
  let k = -1;
  for (let i = 0; i < ts.length; i++) if (ts[i].at <= t) k = i;
  if (k < 0 || t >= reveal.demo.overviewAt) return { turn: null, span: 0 };
  return { turn: ts[k].id, span: (ts[k + 1]?.at ?? reveal.demo.overviewAt) - ts[k].at };
}

/** A table's model in words ("BillLine" is "Bill Line"). */
const modelWords = (m: string) => m.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

/**
 * When the live scenes take the stage, on the film's one clock (the schedule's `intro`, schedule.ts `introOf`): the site map once the canvas's film is over
 * (the board revealed, the burst), the pages after the burst, the launch once every page is ready and shown; and the end card (`end`).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- (callers pass the milestones too: the times are the schedule's now)
export function liveTimes(sc: Schedule, _m?: Milestones): { sitemap: number; pages: number | null; launch: number | null; burstAt: number | null; end: number | null } {
  const x = sc.intro;
  return { sitemap: x.sitemap, pages: x.pages, launch: x.launch, burstAt: x.burstAt, end: x.end };
}

/**
 * How often the clock should tick at `t` (Hz): fast while something is performed (the canvas's film, the board revealed and what the build did meanwhile
 * played on it until it meets the build, the pages turning ready one after another, the launch and the end card), slow while the pages are only being
 * written, still once the end has been seen.
 */
export function hzAt(sc: Schedule, t: number, over: number | null): 10 | 2 | 0 {
  const x = sc.intro;
  if (x.end !== null && over !== null && t > Math.max(x.end, over) + 8000) return 0;
  if (t < sc.performedEnd) return 10;
  if (x.caught === null || t < x.caught + 1500) return 10;
  const lastRelease = Math.max(Number.NEGATIVE_INFINITY, ...Object.values(x.released));
  const intro = t < Math.max(x.pages ?? Number.POSITIVE_INFINITY, lastRelease) + 1500;
  const ending = x.launch !== null && t >= x.launch - 1500;
  return intro || ending ? 10 : 2;
}

/** A page that turned ready, as it was just before: being checked (a writer's), being fixed (a fixer's), else still to be made (the plan's). */
const before = (p: BuildPage): BuildPage => (p.by && /^fixer/.test(p.by) ? { ...p, state: 'fixing' }
  : p.by && /^[wr]\d+$/.test(p.by) ? { ...p, state: 'checking' }
  : { ...p, state: 'planned', by: undefined, shot: undefined, shotPath: undefined, errors: undefined, reason: undefined });

/**
 * The Build as the board shows it at `t` (the theater's `build`): the Build at the presentation clock (use-theater.ts folds it there: what the build did
 * meanwhile is played in fast motion), but for the pages that turned ready together, each shown as it was just before until its own moment comes
 * (`intro.released`, one after another). The same object while nothing it shows changes.
 */
export function shownBuild(build: BuildState | null, sc: Schedule, t: number): BuildState | null {
  if (!build) return build;
  const r = sc.intro.released;
  const held = (p: BuildPage) => p.state === 'ready' && (r[p.id] ?? Number.NEGATIVE_INFINITY) > t;
  if (!build.pages.some(held)) return build;
  return { ...build, pages: build.pages.map((p) => (held(p) ? before(p) : p)) };
}

/** What `shownBuild` adds at `t`, in a word: how many of the pages that turned ready are shown ready by then. */
export function shownKey(sc: Schedule, t: number): string {
  return `${Object.values(sc.intro.released).filter((at) => at <= t).length}`;
}

/** The pages the planner has drafted so far that can be drawn (an id, an area, an address and a title). */
const draftedCount = (drafts: Drafts) => (drafts.screens ?? []).filter((p) => p && typeof p === 'object' && p.id && p.surface && p.path && p.title).length;

/**
 * The site map has something for the board to show: it landed, or the planner has drafted a few of its pages (live), or the build lists its pages. Until it
 * has, the stage keeps the canvas's last scene once its film is over (`Frame.hold`), never an empty board.
 */
export const mapShows = (m: Milestones, drafts: Drafts, build: BuildState | null) => m.frame !== null || draftedCount(drafts) >= 3 || !!build?.pages.length;

export function direct(i: DirectorInput, sc: Schedule): Frame {
  const { t, spec, build, drafts, m, name, end } = i;
  const live = liveTimes(sc, m);
  const cut = sc.beats.find((b) => b.mode === 'cut-in' && t >= b.start && t < b.end);
  const beat = cut ?? [...sc.beats].reverse().find((b) => t >= b.start && b.mode !== 'cut-in' && t < sc.performedEnd);
  // the stage holding on a scene until what it shows has happened (the database being created, the demo rows going in): it is playing,
  // not waiting; and the scene the intro's camera opens on
  const held = holding(sc, beat);
  const first = firstScene(sc);

  // the scene: a cut-in, a performed (or waited-on) beat, else the live scenes in order
  let scene: SceneKey;
  // waiting on a performed scene's data while the planner is already drafting the site map: show that, live (not in a run compiled from its
  // Brief, whose database plays then, nor while the stage holds on a scene)
  if (beat?.mode === 'live' && beat.scene !== 'intro' && !m.compiled && !held && (drafts.screens ?? []).filter((p) => p && typeof p === 'object' && p.id && p.surface).length > 2) scene = 'sitemap';
  else if (beat) scene = beat.scene;
  else if (live.launch !== null && t >= live.launch) scene = 'launch';
  else if (live.pages !== null && t >= live.pages) scene = 'pages';
  else scene = 'sitemap';
  // (the end as the film shows it: `end` is the theater's, at the end card's moment)
  if (end.kind === 'ready' && end.at !== null && t >= end.at) scene = 'launch';
  if (end.kind === 'stopped' && end.at !== null && t >= end.at && !beat) scene = 'launch';
  // the canvas's film is over and the site map has nothing to show yet: the stage holds the canvas's last scene (its camera, its picture: the look whole)
  // while the site map is planned, never an empty board (2026-11-26 film plan §A.1); not for a run that performed none of it (its scenes collapsed at its start)
  const played = !beat && scene === 'sitemap' && t >= sc.performedEnd && !mapShows(m, drafts, build)
    ? [...sc.beats].reverse().find((b) => b.scene !== 'intro' && (b.mode === 'performed' || b.mode === 'cut-in') && b.end <= t && b.end - b.start >= 1000) ?? null
    : null;
  const hold = played?.scene ?? null;

  // the board's moment (the presentation clock, schedule.ts `presentAt`): the site map's words say what the board shows
  const shownAt = presentAt(sc.intro, t);
  const board = i.board ?? spec;
  const pages = (spec.screens?.pages ?? []).length;
  const areas = Object.keys(spec.screens?.surfaces ?? {}).length;
  const drafted = draftedCount(drafts);
  const mapped = Object.values(m.mapAt).filter((x) => x <= shownAt).length;
  const mapping = board.agents.filter((a) => a.id.startsWith('map-') && a.state === 'working').length;
  // how many pages the mappers will map ("Mapping pages — 7 of 20 mapped"); routine pages are built from the plan
  const progress = /(\d+) of (\d+)/.exec(board.lanes.screens.text ?? '');
  const target = progress ? Number(progress[2]) : null;
  const phase: Frame['map']['phase'] = m.frame === null ? (drafted ? 'drafting' : 'waiting')
    : mapped === 0 && !mapping ? 'frame'
    : (target !== null ? mapped >= target : !mapping) ? 'mapped' : 'mapping';

  const bPages = build?.pages ?? [];
  const ready = bPages.filter((p) => p.state === 'ready').length;
  const writers = (build?.agents ?? []).filter((a) => /^w\d+$/.test(a.id) && a.state === 'working').length;

  // the launch: the build's own stage, then ready or stopped
  const launch: LaunchStep = end.kind === 'ready' && end.at !== null && t >= end.at ? 'ready'
    : end.kind === 'stopped' && end.at !== null && t >= end.at ? 'stopped'
    : build?.stage === 'launch' ? 'starting' : build?.stage === 'assemble' ? 'assembling' : build?.stage === 'review' ? 'checking' : 'joining';

  // the close-up: a page just photographed holds it for 2.5 s; else every 4 s the next page being written
  const shots = Object.entries(m.shotAt).filter(([, at]) => t - at < 2500).sort((a, b) => b[1] - a[1]);
  const active = bPages.filter((p) => p.state === 'writing' || p.state === 'checking' || p.state === 'fixing' || (drafts.pages[p.id] && p.state !== 'ready')).map((p) => p.id);
  const pagesFocus = shots[0]?.[0] ?? (active.length ? active[Math.floor(t / 4000) % active.length] : null);

  // the camera (`zoom: 'region'` with a `focus`: the region where it can be read whole, else the piece being made in it; canvas.tsx `targetOf`); held on the
  // canvas's last scene as it ended, while the site map has nothing to show
  const reveal = sc.reveal;
  const tc = played ? played.end - 1 : t;
  let camera: Frame['camera'];
  switch (hold ?? scene) {
    // the intro opens on the first scene played: the database's card
    case 'intro': camera = first === 'data' ? { region: 'data', focus: 'db', zoom: 'region' } : { region: first === 'workflows' ? 'workflows' : first === 'demo' ? 'demo' : 'look', zoom: 'region' }; break;
    case 'data': {
      // the database's card while it powers on (and while the stage waits for it to begin), then the card and the tables drawn so far (`+A,B`:
      // canvas.tsx frames them together, widening as each draws in, on the newest where they no longer fit), then the whole schema
      const shown = reveal.data.tables.filter((x) => x.at <= tc);
      camera = !shown.length ? { region: 'data', focus: 'db', zoom: 'region' }
        : tc >= reveal.data.overviewAt ? { region: 'data', zoom: 'whole' }
        : { region: 'data', focus: `+${shown.map((x) => x.id).join(',')}`, zoom: 'region' };
      break;
    }
    case 'workflows': {
      // a few machines: the camera visits each; many: it holds the region while they draw (no hopping, where the region can be read whole)
      const now = [...reveal.flows.machines].reverse().find((x) => x.at <= tc) ?? reveal.flows.machines[0];
      // …and once every machine is drawn, a wide shot of them all, the sign-ups and actions beside them
      camera = now && reveal.flows.machines.length <= 3 && tc < reveal.flows.otherAt ? { region: 'workflows', focus: now.key, zoom: 'item' }
        : { region: 'workflows', ...(now && tc < reveal.flows.otherAt ? { focus: now.key } : {}), zoom: 'region' };
      break;
    }
    // the look: taken in whole while it is painted (its palette, its type and the screen painted in it are one picture: read close, one is cut)
    case 'look': camera = { region: 'look', zoom: 'whole' }; break;
    case 'demo': {
      // on the schema: the whole of it while the rows load (each table's panel opening), then the camera glides from table to table as each one's rows type
      // in (held whole where the turns come too fast to follow: a scene squeezed, a cut-in), the schema whole again with every row in, then the demo data's own
      // region: its summary and the people you can sign in as (unless the scene ends before they could be seen)
      const D = demoAt(reveal, tc);
      const over = beat ? beat.end : Number.POSITIVE_INFINITY;
      camera = D.turn && tc < reveal.demo.overviewAt && D.span >= 900 ? { region: 'data', focus: D.turn, zoom: 'region' }
        : tc >= reveal.demo.countsAt && (over - reveal.demo.countsAt >= 1500 || !reveal.demo.tables.length) ? { region: 'demo', focus: reveal.demo.people.length ? 'people' : 'counts', zoom: 'region' }
        : { region: 'data', zoom: 'whole' };
      break;
    }
    case 'sitemap': camera = { region: 'pages', zoom: 'region' }; break;
    case 'pages': camera = { region: 'pages', zoom: 'region' }; break;
    case 'launch': {
      const home = bPages.find((p) => p.path === '/') ?? bPages[0];
      // over: the wall of pages, at a size that can be read (the whole world is Overview's, the person's to ask for)
      camera = launch === 'ready' || launch === 'stopped' ? { region: 'pages', zoom: 'region' } : home ? { region: 'pages', focus: home.id, zoom: 'item' } : { region: 'pages', zoom: 'region' };
      break;
    }
  }

  // the caption
  const tables = sc.reveal.data.tables.length;
  const links = sc.reveal.data.relations.length;
  const machines = spec.wfOrder.map((k) => spec.workflows[k]).filter((w) => w?.kind === 'stateMachine');
  const subjects = [...new Set(machines.map((w) => lower(w.label ?? w.subject ?? workflowKey(w)).replace(/ (lifecycle|flow)$/, '')))];
  // the database while its scenes play, as the run told it (none for a run that never tells it: its lines are the older ones)
  const db = dbFrame(m, sc, spec, scene, first);
  // waiting on a scene's data (a hold is the scene playing: it shows what is happening, the database being made; and so is the moment before
  // the database begins, in a run compiled from its Brief: its scene opened the film, and the database on stage is what is made next)
  const waiting = beat?.mode === 'live' && !held && !(m.compiled && beat.scene === 'data' && db !== null);
  // refused: its tables (`failedAt` 0), or the demo rows once they were in; and being made (again, after a refusal: the tables brought up to date)
  const refused = (d: DbFrame) => (d.failedAt ? 'The demo data didn’t fit the database' : 'The tables couldn’t be made') + ': Studio is fixing it';
  const creating = (d: DbFrame) => (d.fresh ? 'Database is being created…' : 'Bringing the database up to date…');
  const caption = ((): Frame['caption'] => {
    switch (scene) {
      case 'intro': return { title: `Building ${name}`, line: t > 8000 ? 'Starting…' : first === 'workflows' ? 'Approved. First, how the work flows.' : 'Approved. First, where everything is stored.' };
      case 'data': return {
        title: 'The database',
        line: !db ? (waiting ? 'Turning your brief into tables…' : `${plural(tables, 'table')} and ${plural(links, 'link')} between them, from your brief`)
          : db.state === 'waiting' ? 'Checking the data model, then the database is created'
          : db.state === 'creating' ? creating(db)
          : db.state === 'failed' ? refused(db)
          : `${plural(tables, 'table')} and ${plural(links, 'link')} between them, ready`,
      };
      case 'workflows': return { title: 'The workflows', line: waiting ? 'Writing how the work moves along…' : machines.length ? `${plural(machines.length, 'workflow')}: how ${listed(subjects.slice(0, 3).map((x) => `the ${x}`))} move${subjects.length > 1 ? '' : 's'}` : 'How people sign up and get things done' };
      case 'look': return { title: 'The look', line: waiting ? 'Studio is finishing the look from your brief' : spec.direction?.source?.kind === 'reused' ? `${name}'s colours and type: a saved design, made its own` : `${name}'s colours and type, designed for your brief` };
      case 'demo': {
        // the table whose rows are typing in, by name and its count; else the demo data as a whole (being loaded, refused, in)
        const on = demoAt(reveal, t).turn, n = on ? spec.seed?.counts[on] : undefined;
        const table = on && n !== undefined ? `${modelWords(on)}: ${plural(n, 'demo row')}` : null;
        return {
          title: 'The demo data',
          line: !db ? (waiting ? 'Making sample data from your brief…' : table ?? (spec.seed ? `${spec.seed.rows} demo rows and ${plural(spec.seed.users, 'person', 'people')} you can sign in as, made from your brief` : 'Sample data from your brief, made without AI'))
            : db.state === 'failed' ? refused(db)
            // (the tables made again after a refusal: the rows wait for them)
            : db.state === 'creating' ? creating(db)
            : db.state === 'ready' ? (table ? `${table}, in the database` : `${db.rows} demo rows and ${plural(db.people, 'person', 'people')} you can sign in as, in the database`)
            : db.rows ? `Loading the demo data: ${db.rows} rows, ${plural(db.people, 'person', 'people')}…` : 'Loading the demo data…',
        };
      }
      case 'sitemap': return {
        title: 'The site map',
        line: phase === 'waiting' ? 'Planning every page, the areas and the way around them'
          : phase === 'drafting' ? `${plural(drafted, 'page')} planned so far…`
          : `${plural(pages, 'page')} in ${plural(areas, 'area')}${mapping ? ` · ${plural(mapping, 'mapper')} at work` : phase === 'mapped' ? ', every one mapped' : ''}`,
      };
      case 'pages': return { title: 'The pages', line: `${ready} of ${bPages.length || pages} pages ready${writers ? ` · ${plural(writers, 'writer')} at work` : ''}` };
      case 'launch': return {
        title: launch === 'ready' ? `${name} is live` : launch === 'stopped' ? 'The build stopped' : 'Launch',
        line: launch === 'ready' ? 'Every page written, checked and running with its demo data'
          : launch === 'stopped' ? (ready ? `${ready} of ${bPages.length} pages written and checked are kept` : 'It stopped before any page was finished')
          : launch === 'starting' ? `Starting ${name}`
          : launch === 'assembling' ? `Generating ${name}: its API, screens and database`
          : `Checking every page, then starting ${name}`,
      };
    }
  })();

  // the rail: a scene is done once what it shows has happened and its beat is over (the database once its tables are in it, the demo data
  // once its rows are); the workflows of a run compiled from its Brief are the interview's, done from the start
  const sceneOrder: SceneKey[] = RAIL.map((r) => r.scene);
  const at = sceneOrder.indexOf(scene === 'intro' ? first : scene);
  const ended = (k: SceneKey) => !!sc.beats.find((b) => b.scene === k && b.mode !== 'live' && b.end <= t);
  const dt = dbTimes(m);
  // the database was there at all: the run told it, or ended well (an older run that never told it had one; one that stopped or failed
  // before it was made did not, whatever its scenes played); and it is not being made again (refused, Studio fixes the data model and
  // creates the tables again: being made, not done)
  const had = m.dbTold || m.specEnd?.ok === true;
  const lastStep = m.db[m.db.length - 1]?.step;
  const remaking = dt.pushed !== null && (lastStep === 'creating' || lastStep === 'failed');
  const doneBy: Record<SceneKey, boolean> = {
    intro: true,
    data: dt.pushed !== null && ended('data') && had && !remaking,
    workflows: (!machines.length && !spec.wfOrder.length) || m.compiled || (m.workflowsDone !== null && ended('workflows')),
    look: m.look !== null && ended('look'),
    demo: dt.loaded !== null && ended('demo') && had,
    sitemap: (m.frame !== null && phase === 'mapped' && t >= (live.burstAt ?? live.pages ?? Number.POSITIVE_INFINITY)) || (end.kind === 'ready' && end.at !== null && t >= end.at),
    pages: (live.launch !== null && t >= live.launch && m.allPagesReady !== null) || (end.kind === 'ready' && end.at !== null && t >= end.at),
    launch: end.kind === 'ready' && end.at !== null && t >= end.at,
  };
  const text: Record<SceneKey, string> = {
    intro: '',
    data: lastStep === 'creating' ? 'Being created' : db?.state === 'waiting' ? 'Next' : plural(tables, 'table'),
    workflows: m.compiled ? 'From your interview' : machines.length ? plural(machines.length, 'flow') : spec.wfOrder.length ? plural(spec.wfOrder.length, 'flow') : '—',
    look: m.look !== null ? (spec.look?.design.fonts.headingFamily ?? 'Set') : 'Designing',
    demo: spec.seed ? `${spec.seed.rows} rows` : '—',
    sitemap: pages ? `${pages} pages${mapped ? ` · ${mapped} mapped` : ''}` : phase === 'drafting' ? `${drafted} so far` : '—',
    pages: bPages.length ? `${ready} / ${bPages.length}` : '—',
    launch: launch === 'ready' ? 'Live' : launch === 'stopped' ? 'Stopped' : launch === 'joining' ? '—' : 'Checking',
  };
  const rail = RAIL.map(({ scene: k, label }, idx): Frame['rail'][number] => {
    let status: RailStatus;
    if (doneBy[k]) status = 'done';
    else if (end.kind === 'stopped' && end.at !== null && t >= end.at) status = idx <= at ? 'failed' : 'upcoming';
    // (the database made again after its tables were in: being made, whatever scene plays)
    else if (k === 'data' && remaking) status = 'playing';
    else if (k === scene || (scene === 'intro' && k === first)) status = k === 'sitemap' || k === 'pages' || k === 'launch' ? 'live' : waiting ? 'waiting' : 'playing';
    else if (idx < at) status = 'waiting';
    else status = 'upcoming';
    return { scene: k, label, status, text: text[k] };
  });

  const over = end.kind !== 'running' && end.at !== null && t >= end.at;
  return {
    scene,
    camera,
    caption,
    map: { phase },
    grown: scene === 'pages' || scene === 'launch' || (live.pages !== null && t >= live.pages),
    pagesFocus,
    launch,
    rail,
    hz: over ? 0 : cut ? 10 : hzAt(sc, t, end.at),
    canSkip: !sc.skipped && t < sc.performedEnd,
    accent: t >= sc.reveal.look.accentAt || (sc.skipped && m.look !== null),
    db,
    hold,
    at: shownAt,
  };
}
