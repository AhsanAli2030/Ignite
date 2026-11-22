/**
 * The Build theater's vocabulary: the scenes it plays, the regions of its one canvas, the run's events as the page has
 * them, the moments that matter in a run (milestones), the schedule of what is revealed when, and the frame — what is
 * on stage at one moment. Pure types: the director, the clock and the canvas all speak these.
 */
import type { DesignTokens, ScreenPage, Sketch, StoredJobEvent } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';

export type SceneKey = 'intro' | 'data' | 'workflows' | 'look' | 'demo' | 'sitemap' | 'pages' | 'launch';
/** Where things are drawn on the canvas: the site map and the pages share one region (the cards grow into frames). */
export type RegionKey = 'data' | 'workflows' | 'look' | 'demo' | 'pages' | 'launch';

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
  firstWriter: number | null;
  firstShot: number | null;
  allPagesReady: number | null;
  /** The app answers (build.app). */
  app: number | null;
  done: number | null;
  stopped: number | null;
  mapAt: Record<string, number>;
  shotAt: Record<string, number>;
  /** How the look came: ready in the Brief, being finished by the job that prepares it, or designed in this run. */
  lookMode: 'brief' | 'prep' | 'designing' | null;
  /** Each Build of the run (the companion, then any that continued it): when it started, reached its checks, ended. */
  builds: { start: number; check: number | null; end: number | null; ok: boolean | null }[];
  /** How the Spec ended (a stopped or failed Spec ends a run that has no Build yet). */
  specEnd: { at: number; ok: boolean } | null;
};

export type RunEnd = { kind: 'running' | 'ready' | 'stopped' | 'failed'; at: number | null };

/** The sizes that set how long each performed scene takes. */
export type Sizes = {
  tables: string[];
  relations: { id: string; from: string; to: string }[];
  machines: { key: string; states: string[]; moves: string[]; path: string[] }[];
  /** Workflows that aren't state machines (sign-ups, procedures): shown as chips. */
  other: string[];
  art: boolean;
  /** The demo tables shown (up to three) and how many rows each shows. */
  featured: { model: string; rows: number }[];
  people: string[];
};

export type Reveal = { id: string; at: number };
export type RevealPlan = {
  data: { tables: Reveal[]; relations: Reveal[]; baseAt: number };
  flows: { machines: { key: string; at: number; states: Reveal[]; moves: Reveal[]; tokenAt: number | null }[]; otherAt: number };
  look: { directionAt: number; swatches: Reveal[]; typeAt: number; nameAt: number; cardAt: number; washAt: number; accentAt: number };
  demo: { countsAt: number; rows: { model: string; i: number; at: number }[]; people: Reveal[] };
};

export type BeatMode = 'performed' | 'live' | 'hold' | 'cut-in';
export type Beat = { scene: SceneKey; start: number; end: number; mode: BeatMode };
export type Schedule = { beats: Beat[]; reveal: RevealPlan; performedEnd: number; skipped: boolean };

export type RailStatus = 'upcoming' | 'playing' | 'waiting' | 'live' | 'done' | 'failed' | 'skipped';
export type LaunchStep = 'joining' | 'checking' | 'assembling' | 'starting' | 'ready' | 'stopped';

/** What is on stage at one moment. */
export type Frame = {
  scene: SceneKey;
  camera: { region: RegionKey | 'storyboard'; focus?: string; zoom: 'storyboard' | 'region' | 'item' };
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
};
