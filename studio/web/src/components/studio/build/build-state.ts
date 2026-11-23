/**
 * A build's pages and outcome, folded from its events (thread/build-run.ts reads them): the look, every planned page and
 * where it is (planned, being written, checked, being fixed, ready, failed), who is writing it and its picture once taken,
 * the agents at work, the stage the build is at, the outcome and the error. The canvas (components/studio/theater) reads
 * the agents, the stage and the pictures.
 */
import { cleanReason, type DesignTokens, type LaneState, type PageState, type Sketch, type StoredJobEvent } from 'studio-shared';
import type { Of } from './describe';

export type BuildPage = {
  id: string;
  title: string;
  path?: string;
  /** The area of the app it is in, and who it is for (the plan's). */
  surface?: string;
  roles?: string;
  /** What is written of it so far. */
  sketch: Sketch[];
  /** When it first appeared (ms): the plan's order. */
  at: number;
  removed?: boolean;
  /** Where the page is; older builds have no states (every page they show is built). */
  state?: PageState;
  /** The agent writing it, or fixing it (`w3`, `fixer`, `recipe`). */
  by?: string;
  /** Its picture once the running app was photographed, and the address it was taken at. */
  shot?: string;
  shotPath?: string;
  /** How many problems a fixer is repairing (or were left). */
  errors?: number;
  /** While it is failed: why its fixer could not finish it, for the app's owner, when it said. */
  reason?: string;
};

/** One of the agents of a parallel build (page writers, checker, fixer), as its lane shows it. */
export type BuildAgent = { id: string; label: string; model: string; state: LaneState; text?: string };
export type Stage = 'look' | 'pages' | 'review' | 'assemble' | 'launch' | 'ready' | 'stopped';

export type BuildState = {
  design: DesignTokens | null;
  pages: BuildPage[];
  /** The agents in the order they appeared. */
  agents: BuildAgent[];
  stage: Stage;
  done: Of<'done'> | null;
  error: string | null;
};

export function foldBuild(events: StoredJobEvent[]): BuildState {
  const pages = new Map<string, BuildPage>();
  const s: BuildState = { design: null, pages: [], agents: [], stage: 'look', done: null, error: null };
  let phase = '';
  let running = false;
  for (const e of events) {
    if (e.type === 'build.design') s.design = e.design;
    else if (e.type === 'error') s.error = e.message;
    else if (e.type === 'done') s.done = e;
    else if (e.type === 'phase') phase = e.phase;
    else if (e.type === 'gate' && e.gate === 'run') running = e.ok;
    else if (e.type === 'build.agent') {
      if (e.id === 'layout') continue;   // the visual check (removed): builds from before it still replay its lane
      const i = s.agents.findIndex((x) => x.id === e.id);
      const agent = { id: e.id, label: e.label, model: e.model, state: e.state, text: e.text };
      if (i < 0) s.agents.push(agent);
      else s.agents[i] = agent;
    } else if (e.type === 'build.shot') {
      const p = pages.get(e.page);
      if (p) { p.shot = e.url; p.shotPath = e.path ?? p.shotPath; }
    } else if (e.type === 'build.page') {
      const prev = pages.get(e.id);
      if (e.op === 'remove') { if (prev) prev.removed = true; continue; }
      pages.set(e.id, {
        id: e.id, title: e.title ?? prev?.title ?? e.id, path: e.path ?? prev?.path, surface: e.surface ?? prev?.surface, roles: e.roles ?? prev?.roles,
        sketch: e.sketch?.length ? e.sketch : prev?.sketch ?? [],   // a state change without a sketch keeps the one it has
        at: prev?.at ?? (Date.parse(e.at) || 0), state: e.state, by: e.by, shot: prev?.shot, shotPath: prev?.shotPath,
        errors: e.errors, reason: e.state === 'failed' ? cleanReason(e.reason) : undefined,
      });
    }
  }
  // the plan's order: a page joins where it was first planned
  s.pages = [...pages.values()].filter((p) => !p.removed).sort((a, b) => a.at - b.at);
  s.stage = s.done ? (s.done.ok ? 'ready' : 'stopped')
    : running || phase === 'start' || phase === 'tour' ? 'launch'
    : phase === 'seed' ? 'assemble'
    : phase === 'check' ? 'review'
    : s.design || s.pages.length ? 'pages'
    : 'look';
  return s;
}
