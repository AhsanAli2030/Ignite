/**
 * A run's events, kept while it runs: the mock of the API's interview runs (spec 2026-11-12-interview-turn-design, "The API"). One record per project while its opening,
 * a turn or an edit goes on: the events it has sent so far and who is following. A page that arrives in the middle of a run reads it from its start, then live, and the
 * stream ends with the run (`follow`). A run is kept `KEEP_MS` after it ends, so a page that was a moment late still gets it. In memory, like the mock store.
 *
 * A run stops counting as under way once its question has been said (`question.done`, or `edit.done`): it is settled. Nothing is refused for it and the project is no longer
 * `thinking`, but it keeps sending what it still writes (the previews) to whoever follows, until it ends. The next run replaces it.
 */
import type { InterviewEvent } from 'studio-shared';

export type RunKind = 'opening' | 'turn' | 'edit';
type Follower = { on: (e: InterviewEvent) => void; onEnd: () => void };
type Run = { kind: RunKind; events: InterviewEvent[]; settled: boolean; ended: boolean; dropped: boolean; followers: Set<Follower>; timer?: ReturnType<typeof setTimeout> };

/** How long a run is kept once it has ended. */
const KEEP_MS = 5000;

const g = globalThis as unknown as { __studioRuns?: Map<string, Run> };
const runs = () => (g.__studioRuns ??= new Map<string, Run>());

/** The kind of run under way for the project, or null: what a new answer or edit is refused for, and what `thinking` says. */
export function live(slug: string): RunKind | null {
  const r = runs().get(slug);
  return r && !r.ended && !r.settled ? r.kind : null;
}

const finish = (slug: string, run: Run) => {
  if (run.ended) return;
  run.ended = true;
  for (const f of [...run.followers]) f.onEnd();
  run.followers.clear();
  run.timer = setTimeout(() => { if (runs().get(slug) === run) runs().delete(slug); }, KEEP_MS);
};

/**
 * Starts a run (throws when one is under way, not yet settled; a settled one is replaced: its followers get their end, and what it still emits or ends does nothing, to
 * the new run least of all): `emit` keeps an event and sends it to whoever follows; `end` ends the run and its followers; `over` says it was abandoned (`abandon`), which
 * is how its script knows to stop.
 */
export function begin(slug: string, kind: RunKind) {
  const was = runs().get(slug);
  if (was && !was.ended && !was.settled) throw new Error(`A run of ${slug} is under way`);
  if (was) {
    finish(slug, was);
    clearTimeout(was.timer);
  }
  const run: Run = { kind, events: [], settled: false, ended: false, dropped: false, followers: new Set() };
  runs().set(slug, run);
  return {
    emit(e: InterviewEvent) {
      if (run.ended) return;
      run.events.push(e);
      for (const f of [...run.followers]) f.on(e);
      if (e.type === 'question.done' || e.type === 'edit.done') run.settled = true;
    },
    end: () => finish(slug, run),
    over: () => run.dropped,
  };
}

/** Puts the project's runs away at once, with what they kept (a test puts the project back as it was: a run still going would write into it). */
export function abandon(slug: string) {
  const r = runs().get(slug);
  if (!r) return;
  r.dropped = true;
  finish(slug, r);
  clearTimeout(r.timer);
  runs().delete(slug);
}

/**
 * Follows the run of the project: `on` gets every event it has sent, then each as it is sent, then `onEnd` once, when the run ends. With no run (or one kept past its end)
 * it gets what there is and `onEnd` at once. Returns how to stop following.
 */
export function follow(slug: string, on: (e: InterviewEvent) => void, onEnd: () => void): () => void {
  const r = runs().get(slug);
  if (!r) {
    onEnd();
    return () => {};
  }
  for (const e of [...r.events]) on(e);
  if (r.ended) {
    onEnd();
    return () => {};
  }
  const f: Follower = { on, onEnd };
  r.followers.add(f);
  return () => { r.followers.delete(f); };
}
