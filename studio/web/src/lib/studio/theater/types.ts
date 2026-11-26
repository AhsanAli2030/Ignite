/**
 * The Build theater's vocabulary: the scenes it plays, the regions of its one canvas, the run's events as the page has
 * them, the moments that matter in a run (milestones), the schedule of what is revealed when, and the frame — what is
 * on stage at one moment. Pure types: the director, the clock and the canvas all speak these.
 */
import type { DbStep, DesignTokens, ScreenPage, Sketch, StoredJobEvent } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';

export type SceneKey = 'intro' | 'data' | 'workflows' | 'look' | 'demo' | 'sitemap' | 'pages' | 'launch';
/**
 * Where things are drawn on the canvas: the site map and the pages share one region (the cards grow into frames). `intro`,
 * `modules` and `roles` are the interview film's first three scenes (the app, its parts, its people), drawn before the workflows
 * (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md).
 */
export type RegionKey = 'intro' | 'modules' | 'roles' | 'data' | 'workflows' | 'look' | 'demo' | 'pages' | 'launch'
  /* a website's interview film (lib/studio/brief/site-film.ts; its first scene is `intro`, its card the site's): its pages, what visitors do, how it feels */
  | 'sitepages' | 'visitors' | 'feel';

/** What a page writer has written of its page so far (live only: never stored, so a replay has none). */
export type PageDraft = { sketch: Sketch[]; writer: string; at: number };
export type Drafts = { pages: Record<string, PageDraft>; screens: ScreenPage[] | null; look: DesignTokens | null; thinking: string | null };
export const NO_DRAFTS: Drafts = { pages: {}, screens: null, look: null, thinking: null };

export type JobEvents = { job: Job; events: StoredJobEvent[]; ended: boolean };

/**
 * One run: the Spec approved with its Brief, the Builds that follow it (its companion, then any that continued it),
 * and the job that prepared the look when it was still at work at Approve. `t0` is the Approve (ms since epoch).
 */
export type RunEvents = {
  t0: number;
  spec: JobEvents;
  builds: JobEvents[];
  look: JobEvents | null;
  drafts: Drafts;
  /** The page's clock minus the server's (ms), from live events (page time − skew = server time); 0 until one arrives. */
  skew: number;
};

/** The moments that shape the show, in ms since t0 (null: not yet). */
export type Milestones = {
  plan: number | null;
  schemaDone: number | null;
  workflowsDone: number | null;
  look: number | null;
  seedMade: number | null;
  seedLoaded: number | null;
  /** The site map's frame: the first plan of every page. */
  frame: number | null;
  mapsDone: number | null;
  /** The first mapper set to work on the site map (its `build.agent` `map-*` working): the crew's first arrival, where there is one. */
  firstMapper: number | null;
  firstWriter: number | null;
  firstShot: number | null;
  allPagesReady: number | null;
  /** The app answers (build.app). */
  app: number | null;
  done: number | null;
  stopped: number | null;
  mapAt: Record<string, number>;
  shotAt: Record<string, number>;
  /** When each page was first ready (ms), by id: the board's catch-up turns them Live one after another from the pages scene on. */
  readyAt: Record<string, number>;
  /** How the look came: ready in the Brief, being finished by the job that prepares it, or designed in this run. */
  lookMode: 'brief' | 'prep' | 'designing' | null;
  /** Each Build of the run (the companion, then any that continued it): when it started, reached its checks, ended. */
  builds: { start: number; check: number | null; end: number | null; ok: boolean | null }[];
  /** How the Spec ended (a stopped or failed Spec ends a run that has no Build yet). */
  specEnd: { at: number; ok: boolean } | null;
  /** The app's database began being made (the first `spec.db` creating). */
  dbStart: number | null;
  /** Its tables are in the database (the first `spec.db` pushed): the demo rows go in next. */
  dbPushed: number | null;
  /** Every step the run told of its database (`spec.db`), in order; `asOf` keeps the ones told by then. */
  db: DbEntry[];
  /** The run tells its database at all (its `spec.db` events, or the words of an older run's lanes): read once, so a replay agrees from its start. */
  dbTold: boolean;
  /** The run's workflows were compiled from the Brief (the interview's film drew them): read once, as `dbTold` is. */
  compiled: boolean;
};

/** One step of the app's database as the run told it (`spec.db`), at `at` ms since the Approve. */
export type DbEntry = { at: number; step: DbStep; tables?: number; rows?: number; people?: number; reason?: string; fresh?: boolean };

/** The database as the Build shows it: waiting for its turn, being created, the demo rows loading, ready, or refused. */
export type DbState = 'waiting' | 'creating' | 'loading' | 'ready' | 'failed';
/**
 * The database on stage (its steps in the Build view's overlay): `failedAt` says which step failed (0: creating the tables, 1: loading
 * the rows); `fresh`: the app is made for the first time (its tables are created, not brought up to date).
 */
export type DbFrame = { state: DbState; failedAt: 0 | 1; fresh: boolean; tables: number; rows: number; people: number; reason?: string };

export type RunEnd = { kind: 'running' | 'ready' | 'stopped' | 'failed'; at: number | null };

/** The sizes that set how long each performed scene takes. */
export type Sizes = {
  tables: string[];
  relations: { id: string; from: string; to: string }[];
  machines: { key: string; states: string[]; moves: string[]; path: string[] }[];
  /** Workflows that aren't state machines (sign-ups, procedures): shown as chips. */
  other: string[];
  art: boolean;
  /** The tables whose demo rows the schema shows, in the order they go in (world.ts `demoTables`), and how many rows each shows. */
  featured: { model: string; rows: number }[];
  people: string[];
  /** The tiles the board draws in when the site map takes the stage (its pages and an area's header and footer), for the reveal's pace. */
  tiles?: number;
  /** The site map's pages in the board's reading order (area after area): pages that turn ready together are shown ready one after another in it. */
  order?: string[];
};

export type Reveal = { id: string; at: number };
export type RevealPlan = {
  /** `poweredAt`: the database card lights (its first step); `overviewAt`: every table and link drawn, the camera takes in the whole schema. */
  data: { tables: Reveal[]; relations: Reveal[]; baseAt: number; poweredAt: number; overviewAt: number };
  flows: { machines: { key: string; at: number; states: Reveal[]; moves: Reveal[]; tokenAt: number | null }[]; otherAt: number };
  look: { directionAt: number; swatches: Reveal[]; typeAt: number; nameAt: number; cardAt: number; washAt: number; accentAt: number };
  /**
   * The demo data on the schema, table after table: `tables` each one's turn (`id` its model: the camera on it, its rows typing in), `panels` when each one's
   * demo rows panel opens under its fields (while the rows load into the database, else on its turn), `rows` each row typed in; `overviewAt` every table's rows
   * in, the schema seen whole; `countsAt` the camera goes to the demo data's own region (its summary lands), then the `people` you can sign in as.
   */
  demo: { tables: Reveal[]; panels: Reveal[]; rows: { model: string; i: number; at: number }[]; overviewAt: number; countsAt: number; people: Reveal[] };
};

export type BeatMode = 'performed' | 'live' | 'hold' | 'cut-in';
export type Beat = { scene: SceneKey; start: number; end: number; mode: BeatMode };
/**
 * The Pages Studio's part of the film, on the same clock (schedule.ts `introOf`): the studio takes the stage (`sitemap`, the canvas's film over), the board's
 * areas draw in once the site map has landed (`boardAt`), its tiles one after another `step` ms apart (each Drafted, then where it was as the site map
 * landed: `landed`), the reveal over (`revealEnd`). From then the board plays what the build did meanwhile `k` times as fast (schedule.ts `presentAt`), until
 * it meets the build (`caught`): live from then. One character becomes the crew (`burstAt`: the first of it, a mapper or a writer, as the board shows it); the
 * pages scene (`pages`: the first writer at work); each page shown ready at its own moment (`released`, one after another where several turned ready at
 * once); the launch scene (`launch`) and the end card (`end`). Null: not yet known.
 */
export type Intro = {
  sitemap: number;
  boardAt: number | null;
  step: number;
  revealEnd: number | null;
  /** When the site map landed (ms since the Approve): the board shows the build as it was then until it is whole. */
  landed: number | null;
  /** How many times as fast the board plays what the build did meanwhile, until `caught` (2 to 8). */
  k: number;
  /** When the board meets the build (the presentation clock is the film's from then); a stop meets it at once. */
  caught: number | null;
  burstAt: number | null;
  pages: number | null;
  released: Record<string, number>;
  launch: number | null;
  end: number | null;
};
export type Schedule = { beats: Beat[]; reveal: RevealPlan; performedEnd: number; skipped: boolean; intro: Intro };

export type RailStatus = 'upcoming' | 'playing' | 'waiting' | 'live' | 'done' | 'failed' | 'skipped';
export type LaunchStep = 'joining' | 'checking' | 'assembling' | 'starting' | 'ready' | 'stopped';

/** What is on stage at one moment. */
export type Frame = {
  scene: SceneKey;
  /** `zoom: 'whole'`: the region framed whole, further than a region is read (the schema's overview). */
  camera: { region: RegionKey | 'storyboard'; focus?: string; zoom: 'storyboard' | 'region' | 'item' | 'whole' };
  caption: { title: string; line: string };
  map: { phase: 'waiting' | 'drafting' | 'frame' | 'mapping' | 'mapped' };
  /** The pages scene: the frames have grown from the site map's cards. */
  grown: boolean;
  pagesFocus: string | null;
  launch: LaunchStep;
  rail: { scene: SceneKey; label: string; status: RailStatus; text: string }[];
  /** How often the clock should tick now (Hz): fast while something is performed, slow while live, 0 when over. */
  hz: 10 | 2 | 0;
  canSkip: boolean;
  /** The stage takes the app's own accent from here on. */
  accent: boolean;
  /** The database while its scenes play (the database, then the demo data); null otherwise, and for a run that never tells its database. */
  db: DbFrame | null;
  /**
   * The canvas's scene the stage holds on (its camera, its picture) once the canvas's film is over and the site map has nothing to show yet: the board is
   * never shown empty (2026-11-26 film plan §A.1). Null otherwise.
   */
  hold: SceneKey | null;
  /** The Pages Studio's presentation clock (schedule.ts `presentAt`): the moment of the build the board shows now; `t` once it has met the build. */
  at: number;
};
