/**
 * The Build page's state: a build's events folded into what people watch — the look, the pages in the
 * order they were made, the real pictures once the app runs, the stage in plain words, and a feed of
 * friendly sentences. Generator commands, gates and Claude's own notes stay out of it (they live in
 * "Behind the scenes", from describe.ts).
 */
import type { DesignTokens, Sketch, StoredJobEvent } from 'studio-shared';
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
};

export type Stage = 'look' | 'pages' | 'review' | 'assemble' | 'launch' | 'ready' | 'stopped';
export const STAGES: { key: Exclude<Stage, 'stopped'>; label: string }[] = [
  { key: 'look', label: 'Look' },
  { key: 'pages', label: 'Pages' },
  { key: 'review', label: 'Review' },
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
  pages: BuildPage[];
  /** The page being built now (the latest one touched). */
  current: string | null;
  stage: Stage;
  touring: boolean;
  running: boolean;
  activity: string | null;
  /** When the current activity began (ms): the live line says how long it has been going. */
  activitySince: number;
  feed: FeedItem[];
  done: Of<'done'> | null;
  error: string | null;
  started: boolean;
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
    plan: null, design: null, direction: null, pages: [], current: null, stage: 'look', touring: false, running: false,
    activity: null, activitySince: 0, feed, done: null, error: null, started: events.length > 0,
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
          id: e.id, title, path: e.path, surface: e.surface, roles: e.roles, kind: e.kind, sketch: e.sketch ?? [],
          at: prev?.at ?? at, changed: at, shot: prev?.shot,
        };
        pages.set(e.id, page);
        s.current = e.id;
        say(prev && !prev.removed ? `Refined the ${title} page` : `Built the ${title} page`, at);
        break;
      }
      case 'build.shot': {
        const p = pages.get(e.page);
        if (p) p.shot = e.url;
        else pages.set(e.page, { id: e.page, title: e.title ?? e.page, sketch: [], at, changed: at, shot: e.url });
        say(`Took a picture of the ${e.title ?? e.page} page`, at);
        break;
      }
      case 'note':
        if (!e.internal && e.text.startsWith('Design direction:')) {
          s.direction = e.text.replace(/^Design direction:\s*/, '');
          say(s.direction.startsWith("the person's own") ? 'Following the look you described' : 'Picked a fresh design direction', at);
        }
        break;
      case 'activity':
        if (e.text !== s.activity) s.activitySince = at;
        s.activity = e.text;
        break;
      case 'phase':
        phase = e.phase;
        s.activity = null;
        if (e.phase === 'check') say('Reviewing every page', at);
        else if (e.phase === 'seed') say('Assembling the app — database, API and screens', at);
        else if (e.phase === 'start') say('Starting your app', at);
        else if (e.phase === 'tour') { s.touring = true; say('Taking a tour of your app', at); }
        break;
      case 'gate':
        if (e.gate === 'check') {
          if (e.ok) say('Every page passes its checks', at, 'ok');
          else say(`Polishing ${e.errors} detail${e.errors === 1 ? '' : 's'}`, at);
        } else if (e.gate === 'seed') say(e.ok ? 'Database and demo data are in' : 'Assembly needs another pass', at, e.ok ? 'ok' : undefined);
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
    case 'pages': return `Building the pages — ${s.pages.length} so far`;
    case 'review': return 'Reviewing every page';
    case 'assemble': return 'Assembling your app — database, API and screens';
    case 'launch': return s.touring ? 'Taking a tour of your app' : 'Starting your app';
    case 'ready': return 'Your app is ready';
    case 'stopped': return 'The build stopped';
  }
}

/** Overall progress, 0–100: by stage, and within Pages by how many pages exist (it never runs backwards). */
export function progressOf(s: BuildState): number {
  const n = s.pages.length;
  switch (s.stage) {
    case 'look': return s.started ? 5 : 2;
    case 'pages': return Math.round(12 + 56 * (n / (n + 6)));
    case 'review': return 72;
    case 'assemble': return 82;
    case 'launch': return s.touring ? 95 : 90;
    case 'ready': return 100;
    case 'stopped': return 100;
  }
}
