/**
 * A build's pages and outcome, folded from its events (thread/build-run.ts reads them): the look, every planned page and
 * where it is (planned, being written, checked, being fixed, ready, failed), the outcome and the error.
 */
import { cleanReason, type DesignTokens, type PageState, type Sketch, type StoredJobEvent } from 'studio-shared';
import type { Of } from './describe';

export type BuildPage = {
  id: string;
  title: string;
  path?: string;
  /** What is written of it so far. */
  sketch: Sketch[];
  /** When it first appeared (ms): the plan's order. */
  at: number;
  removed?: boolean;
  /** Where the page is; older builds have no states (every page they show is built). */
  state?: PageState;
  /** How many problems a fixer is repairing (or were left). */
  errors?: number;
  /** While it is failed: why its fixer could not finish it, for the app's owner, when it said. */
  reason?: string;
};

export type BuildState = {
  design: DesignTokens | null;
  pages: BuildPage[];
  done: Of<'done'> | null;
  error: string | null;
};

export function foldBuild(events: StoredJobEvent[]): BuildState {
  const pages = new Map<string, BuildPage>();
  const s: BuildState = { design: null, pages: [], done: null, error: null };
  for (const e of events) {
    if (e.type === 'build.design') s.design = e.design;
    else if (e.type === 'error') s.error = e.message;
    else if (e.type === 'done') s.done = e;
    else if (e.type === 'build.page') {
      const prev = pages.get(e.id);
      if (e.op === 'remove') { if (prev) prev.removed = true; continue; }
      pages.set(e.id, {
        id: e.id, title: e.title ?? prev?.title ?? e.id, path: e.path ?? prev?.path,
        sketch: e.sketch?.length ? e.sketch : prev?.sketch ?? [],   // a state change without a sketch keeps the one it has
        at: prev?.at ?? (Date.parse(e.at) || 0), state: e.state, errors: e.errors, reason: e.state === 'failed' ? cleanReason(e.reason) : undefined,
      });
    }
  }
  // the plan's order: a page joins where it was first planned
  s.pages = [...pages.values()].filter((p) => !p.removed).sort((a, b) => a.at - b.at);
  return s;
}
