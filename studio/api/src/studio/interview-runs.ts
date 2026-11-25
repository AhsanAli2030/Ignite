import { Injectable } from '@nestjs/common';
import type { InterviewEvent } from './shared';

/**
 * What a run is: `opening`, Studio's first read (an app reads the description and writes the brief; a website asks its opening question),
 * and an app's read run again (Try again, or words sent while the interview is stalled); `turn`, a website's answer; `answers`, an app's
 * answers to its round being read; `edit`, words written into the brief, or a change the person asked for once the app's interview is done.
 */
export type RunKind = 'opening' | 'turn' | 'answers' | 'edit';
/** What a project is busy with: an interview run that may still write its brief, or its brief being approved (`hold`). */
export type Busy = RunKind | 'approving';

/** Whether Studio is reading for the interview (the project's `thinking`): a run that writes the brief and then asks or ends. An edit is read quietly: it asks nothing. */
export const reading = (busy: Busy | null) => busy === 'opening' || busy === 'turn' || busy === 'answers';

/** The events that settle a run: what it came for is said and saved (a website's question, an app's round or its end, an edit's end). */
const SETTLES = new Set<InterviewEvent['type']>(['question.done', 'edit.done', 'questions', 'interview.done']);

/** How long a finished run's events are kept, so a page that arrives just after the end still sees how it went. */
export const KEEP_MS = 5000;

type Run = { kind: RunKind; events: InterviewEvent[]; followers: Set<{ on: (e: InterviewEvent) => void; onEnd: () => void }>; settled: boolean; endedAt: number | null };

/**
 * The interview runs that are under way, one per project, with every event each has said so far. A page that arrives in the middle
 * of a run (a reload, a second tab, a new project's first load) follows it: it gets the events from the start, then the live ones,
 * then the end. Kept in memory only, and a run is dropped `KEEP_MS` after it ends.
 *
 * A run outlives what it came for: a website's previews go on being written for seconds after `question.done`, and an app's
 * interviewer process is still ending (its usage, its exit) after its round (`questions`) or its end (`interview.done`) is saved. It
 * stops counting as under way at that moment (or at `edit.done`), so the person can answer at once, but it keeps telling its followers
 * until it ends.
 */
@Injectable()
export class InterviewRuns {
  private readonly runs = new Map<string, Run>();
  /** The projects whose brief is being approved (`hold`). */
  private readonly held = new Set<string>();
  /** The clock (a field so a test can move it). */
  now = () => Date.now();

  /** Drops the runs that ended `KEEP_MS` ago or more; each call does it first, so no timer is needed. */
  private sweep() {
    for (const [id, r] of this.runs) if (r.endedAt !== null && this.now() - r.endedAt >= KEEP_MS) this.runs.delete(id);
  }

  /** Ends the run once: its followers are told, and nothing it says or ends later counts. */
  private finish(run: Run) {
    if (run.endedAt !== null) return;
    run.endedAt = this.now();
    const followers = [...run.followers];
    run.followers.clear();
    for (const f of followers) f.onEnd();
  }

  /**
   * Starts the project's run; throws when one is under way (not yet at its question). A run that has said its question but is still
   * writing previews is ended and replaced. `emit` keeps an event and tells the followers; `end` closes them.
   */
  begin(projectId: string, kind: RunKind) {
    if (this.live(projectId)) throw new Error('A run is already under way for this project');
    const old = this.runs.get(projectId);
    if (old) this.finish(old);
    const run: Run = { kind, events: [], followers: new Set(), settled: false, endedAt: null };
    this.runs.set(projectId, run);
    return {
      emit: (e: InterviewEvent) => {
        if (run.endedAt !== null) return;
        run.events.push(e);
        if (SETTLES.has(e.type)) run.settled = true;
        for (const f of [...run.followers]) f.on(e);
      },
      end: () => this.finish(run),
    };
  }

  /**
   * Holds the project while its brief is approved: no run may begin until the returned `release` is called, and none may be under way
   * when it is asked for (it throws, as `begin` does). A run writes the brief until it has asked its question (or saved an app's round or
   * end); one under way at the approval, or begun during it, would write into the brief afterwards, as a new version, and the project would
   * fall back to drafting under a plan made without it. A settled run is left alone: it writes no more of the brief, only its previews.
   */
  hold(projectId: string): () => void {
    if (this.live(projectId)) throw new Error('The project is busy');
    this.held.add(projectId);
    return () => void this.held.delete(projectId);
  }

  /** What the project is busy with: the kind of the run under way (one that has not yet said what it came for), `approving`, or null. */
  live(projectId: string): Busy | null {
    if (this.held.has(projectId)) return 'approving';
    this.sweep();
    const r = this.runs.get(projectId);
    return r && r.endedAt === null && !r.settled ? r.kind : null;
  }

  /**
   * Gives `on` every event of the project's run so far and then each as it comes, and calls `onEnd` when the run ends (at once, after
   * the events, for a run that has; at once for a project with none). Returns what stops the following.
   */
  follow(projectId: string, on: (e: InterviewEvent) => void, onEnd: () => void): () => void {
    this.sweep();
    const run = this.runs.get(projectId);
    if (!run) {
      onEnd();
      return () => undefined;
    }
    for (const e of [...run.events]) on(e);
    if (run.endedAt !== null) {
      onEnd();
      return () => undefined;
    }
    const f = { on, onEnd };
    run.followers.add(f);
    return () => void run.followers.delete(f);
  }
}
