/**
 * The Build page's state: a build's events folded into what people watch — the look, every planned page and
 * where it is (planned, being written, checked, being fixed, ready), the agents at work, what the build has
 * spent so far, the stage in plain words, and a feed of friendly sentences. Generator commands, gates and
 * Claude's own notes stay out of it (they live in "Behind the scenes", from describe.ts).
 */
import type { DesignTokens, LaneState, PageState, Sketch, StoredJobEvent, TokenTotals } from 'studio-shared';
import type { Of } from './describe';

export type BuildPage = {
  id: string;
  title: string;
  path?: string;
  surface?: string;
  roles?: string;
  kind?: 'view' | 'blocks';
  sketch: Sketch[];
  /** When it was first built and last changed (ms). */
  at: number;
  changed: number;
  removed?: boolean;
  shot?: string;
  /** The address its picture was taken at (a record page's: one record's). */
  shotPath?: string;
  /** Where the page is; older builds have no states (every page they show is built). */
  state?: PageState;
  /** The agent that wrote it, or is fixing it. */
  by?: string;
  /** How many problems a fixer is repairing. */
  errors?: number;
};

/** One of the agents building the app, as its lane shows it. */
export type BuildAgent = { id: string; label: string; model: string; state: LaneState; text?: string };

export type Stage = 'look' | 'pages' | 'review' | 'assemble' | 'launch' | 'ready' | 'stopped';
export const STAGES: { key: Exclude<Stage, 'stopped'>; label: string }[] = [
  { key: 'look', label: 'Look' },
  { key: 'pages', label: 'Pages' },
  { key: 'review', label: 'Checks' },
  { key: 'assemble', label: 'Assemble' },
  { key: 'launch', label: 'Launch' },
  { key: 'ready', label: 'Ready' },
];

export type FeedItem = { text: string; at: number; tone?: 'ok' | 'bad' };

export type BuildState = {
  /** What the build starts from: the approved data's size and the brief's screens (shown before any page). */
  plan: Of<'build.plan'> | null;
  design: DesignTokens | null;
  direction: string | null;
  /** Whether the design was reused or made new, and whether it joined the shared library: the build's own words. */
  source: string | null;
  shared: string | null;
  pages: BuildPage[];
  /** The page being built now (the latest one touched). */
  current: string | null;
  stage: Stage;
  /** The agents of a parallel build (page writers, checker, fixer), in the order they appeared. */
  agents: BuildAgent[];
  running: boolean;
  /** What the build has spent so far: API-equivalent cost and tokens (its last `usage` event). */
  usage: { costUsd: number; turns: number; tokens?: TokenTotals } | null;
  activity: string | null;
  /** When the current activity began (ms): the live line says how long it has been going. */
  activitySince: number;
  feed: FeedItem[];
  done: Of<'done'> | null;
  error: string | null;
  started: boolean;
  /** The app running while it is built (build.app): each ready page opens there. */
  webUrl: string | null;
};

const ts = (e: StoredJobEvent) => Date.parse(e.at) || 0;

export function foldBuild(events: StoredJobEvent[]): BuildState {
  const pages = new Map<string, BuildPage>();
  const feed: FeedItem[] = [];
  const say = (text: string, at: number, tone?: FeedItem['tone']) => {
    const last = feed[feed.length - 1];
    if (last?.text === text) last.at = at; // a repeat refreshes the line instead of stacking
    else feed.push({ text, at, tone });
  };
  const s: BuildState = {
    plan: null, design: null, direction: null, source: null, shared: null, pages: [], current: null, stage: 'look', agents: [], running: false, usage: null,
    activity: null, activitySince: 0, feed, done: null, error: null, started: events.length > 0, webUrl: null,
  };
  let phase = '';
  for (const e of events) {
    const at = ts(e);
    switch (e.type) {
      case 'build.plan':
        s.plan = e;
        say(e.tables ? `Working from the approved spec — ${e.tables} tables · ${e.workflows} workflows · ${e.people} demo people` : `Planning ${e.screens.length} screens from your brief`, at);
        break;
      case 'build.design':
        if (!s.design) say('Set the colours and type', at);
        s.design = e.design;
        break;
      case 'build.page': {
        const prev = pages.get(e.id);
        if (e.op === 'remove') {
          if (prev && !prev.removed) { prev.removed = true; prev.changed = at; say(`Removed the ${prev.title} page`, at); }
          break;
        }
        const title = e.title ?? e.id;
        const page: BuildPage = {
          id: e.id, title, path: e.path ?? prev?.path, surface: e.surface ?? prev?.surface, roles: e.roles ?? prev?.roles, kind: e.kind ?? prev?.kind,
          // a state change without a sketch keeps the one it has
          sketch: e.sketch?.length ? e.sketch : prev?.sketch ?? [],
          at: prev?.at ?? at, changed: e.state === 'planned' ? prev?.changed ?? 0 : at, shot: prev?.shot, state: e.state, by: e.by, errors: e.errors,
        };
        pages.set(e.id, page);
        if (e.state !== 'planned') s.current = e.id;
        // what the feed says: a page written, being fixed, ready — never "built" for a page only planned
        if (!e.state) say(prev && !prev.removed ? `Refined the ${title} page` : `Built the ${title} page`, at);
        else if (e.state === 'checking' && prev?.state !== 'checking') say(`Wrote the ${title} page`, at);
        else if (e.state === 'fixing' && prev?.state !== 'fixing') say(`Fixing ${e.errors ?? 1} detail${e.errors === 1 ? '' : 's'} on the ${title} page`, at);
        else if (e.state === 'ready' && prev?.state === 'fixing') say(`The ${title} page passes its checks`, at, 'ok');
        else if (e.state === 'failed') say(`The ${title} page still has problems`, at, 'bad');
        break;
      }
      case 'build.agent': {
        if (e.id === 'layout') break; // the visual check (removed): builds from before it was still replay its lane
        const i = s.agents.findIndex((x) => x.id === e.id);
        const agent = { id: e.id, label: e.label, model: e.model, state: e.state, text: e.text };
        if (i < 0) s.agents.push(agent);
        else s.agents[i] = agent;
        break;
      }
      case 'usage':
        s.usage = { costUsd: e.costUsd, turns: e.turns, tokens: e.tokens };
        break;
      case 'build.app':
        s.webUrl = e.webUrl;
        break;
      case 'build.shot': {
        const p = pages.get(e.page);
        if (p) {
          p.shot = e.url;
          p.shotPath = e.path ?? p.shotPath;
        } else pages.set(e.page, { id: e.page, title: e.title ?? e.page, sketch: [], at, changed: at, shot: e.url, shotPath: e.path });
        say(`Took a picture of the ${e.title ?? e.page} page`, at);
        break;
      }
      case 'note':
        if (!e.internal && e.text.startsWith('Design source:')) {
          s.source = e.text.replace(/^Design source:\s*/, '');
          say(s.source, at);
        }
        if (!e.internal && e.text.startsWith('Shared library:')) {
          s.shared = e.text.replace(/^Shared library:\s*/, '');
          say(s.shared, at, s.shared.startsWith('Saved') ? 'ok' : undefined);
        }
        if (!e.internal && e.text.startsWith('Design direction:')) {
          s.direction = e.text.replace(/^Design direction:\s*/, '');
          if (!s.source) say(s.direction.startsWith("the person's own") ? 'Following the look you described' : 'Picked a fresh design direction', at);
        }
        break;
      case 'activity':
        if (e.text !== s.activity) s.activitySince = at;
        s.activity = e.text;
        break;
      case 'phase':
        phase = e.phase;
        s.activity = null;
        if (e.phase === 'check') say('Checking the whole app', at);
        else if (e.phase === 'seed') say('Generating the app — API, screens and database schema', at);
        else if (e.phase === 'start') say('Starting your app', at);
        else if (e.phase === 'tour') say('Taking a tour of your app', at); // builds before the tour was dropped
        break;
      case 'gate':
        if (e.gate === 'check') {
          if (e.ok) say('Every page passes its checks', at, 'ok');
          else say(`Polishing ${e.errors} detail${e.errors === 1 ? '' : 's'}`, at);
        } else if (e.gate === 'seed') say(e.ok ? 'The app is generated' : 'Assembly needs another pass', at, e.ok ? 'ok' : undefined);
        else if (e.gate === 'run') {
          s.running = e.ok;
          say(e.ok ? 'Your app is running' : 'The app didn’t start yet — fixing it', at, e.ok ? 'ok' : undefined);
        }
        break;
      case 'error':
        s.error = e.message;
        break;
      case 'done':
        s.done = e;
        say(e.ok ? 'Ready' : 'The build stopped', at, e.ok ? 'ok' : 'bad');
        break;
    }
  }
  // planned pages keep the plan's order; written ones join it where they were planned
  s.pages = [...pages.values()].filter((p) => !p.removed || p.shot).sort((a, b) => a.at - b.at);
  s.stage = s.done ? (s.done.ok ? 'ready' : 'stopped')
    : s.running || phase === 'start' || phase === 'tour' ? 'launch'
    : phase === 'seed' ? 'assemble'
    : phase === 'check' ? 'review'
    : s.design || s.pages.length ? 'pages'
    : 'look';
  return s;
}

/** The stage in a sentence, for the header. */
export function stageLine(s: BuildState): string {
  switch (s.stage) {
    case 'look': return 'Choosing the look — colours, type and shape';
    case 'pages': {
      const planned = s.pages.filter((p) => p.state).length;
      const done = s.pages.filter((p) => !p.state || p.state === 'ready').length;
      return planned ? `Writing the pages — ${done} of ${s.pages.length} ready` : `Building the pages — ${s.pages.length} so far`;
    }
    case 'review': return 'Checking the whole app';
    case 'assemble': return 'Generating your app — API, screens and database schema';
    case 'launch': return 'Starting your app';
    case 'ready': return 'Your app is ready';
    case 'stopped': return 'The build stopped';
  }
}

/**
 * Overall progress, 0–100: by stage, and within Pages by how many of the planned pages are ready (or, for a
 * build without a plan, how many pages exist — it never runs backwards).
 */
export function progressOf(s: BuildState): number {
  const n = s.pages.length;
  const planned = s.pages.some((p) => p.state);
  const ready = s.pages.filter((p) => p.state === 'ready').length;
  switch (s.stage) {
    case 'look': return s.started ? 5 : 2;
    case 'pages': return Math.round(planned ? 8 + 66 * (ready / Math.max(1, n)) : 12 + 56 * (n / (n + 6)));
    case 'review': return 76;
    case 'assemble': return 84;
    case 'launch': return 93;
    case 'ready': return 100;
    case 'stopped': return 100;
  }
}
