/**
 * Events. The Builder writes JobEvents as NDJSON on stdout; the API stores and relays them over SSE.
 * The interview stream carries InterviewEvents.
 */
import type { DimensionKey } from './coverage';
import type { Sketch } from './page-sketch';
import type { ErdDoc, RawEntity, RawRole, RawWorkflow } from './spec-graph';

/** A build's phases, in the words people read on the Build page (never the generator's commands). */
export const PHASES = [
  { key: 'queued', label: 'Waiting to start' },
  { key: 'manifest', label: 'Designing the screens' },
  { key: 'check', label: 'Reviewing every page' },
  { key: 'seed', label: 'Assembling the app' },
  { key: 'start', label: 'Starting the app' },
  { key: 'tour', label: 'Taking a tour of the app' },
  { key: 'review', label: 'Visual review' },
  { key: 'done', label: 'Ready' },
] as const;

/** A Spec job: the data model and workflows, written in parallel, then checked. */
export const SPEC_PHASES = [
  { key: 'queued', label: 'Queued' },
  { key: 'plan', label: 'Reading the brief' },
  { key: 'design', label: 'Designing the data and workflows' },
  { key: 'check', label: 'Checking' },
  { key: 'done', label: 'Done' },
] as const;

export type PhaseKey = (typeof PHASES)[number]['key'] | (typeof SPEC_PHASES)[number]['key'];
export type JobKind = 'SPEC' | 'BUILD' | 'CHANGE';

/** The four things a Spec job does at once, each shown as a lane on the Spec page. */
export type LaneKey = 'schema' | 'workflows' | 'look' | 'seed' | 'check';
export type LaneState = 'waiting' | 'working' | 'done' | 'failed';
/** `run`: the generated app answers on its web and API ports — the last gate; the build is then done. */
export type GateKey = 'check' | 'seed' | 'run';

export type JobEvent =
  | { type: 'phase'; phase: PhaseKey; label: string }
  /** `internal`: Claude's own words, for the people running Studio rather than its users. */
  | { type: 'note'; text: string; internal?: boolean }
  | { type: 'file'; path: string; kind: 'doc' | 'manifest' | 'workflow' | 'seed'; bytes: number }
  | { type: 'gate'; gate: GateKey; ok: boolean; errors: number; warnings: number; detail?: string }
  | { type: 'screenshot'; path: string; page: string; mode: 'desktop' | 'mobile' | 'dark' }
  /**
   * The running totals of a run. `spend`: what a model call that just finished spent, per model, as the
   * SDK reports it for that call (a resumed session may report its earlier turns again: see UsageService);
   * `session` and `agent` say which call it was.
   */
  | { type: 'usage'; turns: number; costUsd: number; spend?: ModelSpend[]; session?: string; agent?: string }
  /** What the Builder is doing right now ("Writing the manifest — 48 KB so far"); the page shows only the latest. */
  | { type: 'activity'; text: string }
  /** `simulated`: a rehearsal run (the prototype's mock Builder); it generates no app and serves no preview. */
  | { type: 'done'; ok: boolean; summary: string; webPort?: number; apiPort?: number; gaps: string[]; simulated?: boolean }
  | { type: 'error'; message: string; phase: PhaseKey }
  /* ---- Spec jobs ---- */
  /** The tables every app starts with (sign-in), drawn before anything else. */
  | { type: 'spec.base'; erd: ErdDoc }
  /** The skeleton read from the brief: ghosts the agents then make real. */
  | { type: 'spec.plan'; roles: RawRole[]; entities: RawEntity[]; machines: RawWorkflow[] }
  /** The spec an edit starts from. */
  | { type: 'spec.snapshot'; roles: RawRole[]; entities: RawEntity[]; workflows: RawWorkflow[] }
  | { type: 'spec.roles'; roles: RawRole[] }
  | { type: 'spec.entity'; op: 'put' | 'remove'; model: string; entity?: RawEntity; by: 'schema' | 'workflows' | 'editor' | 'merge' }
  | { type: 'spec.workflow'; op: 'put' | 'remove'; key: string; workflow?: RawWorkflow; by: 'workflows' | 'editor' }
  | { type: 'spec.seed'; counts: Record<string, number>; rows: number; users: number; demo: { email: string; password: string; role: string; firstName: string; lastName: string }[]; skipped: Record<string, string>; final: boolean }
  | { type: 'spec.issue'; level: 'error' | 'warning'; where: string; message: string }
  /** The checker's verdict: issues are cleared at each run. */
  | { type: 'spec.check'; ok: boolean; errors: number; warnings: number; round: number }
  | { type: 'lane'; lane: LaneKey; state: LaneState; text?: string }
  /** The look the look agent set: its colours and fonts, and the direction it was drawn from. */
  | { type: 'spec.look'; design: DesignTokens; direction: string }
  /* ---- Builds: the look and the pages as they are made, then the real app ---- */
  /** What a build starts from, in its first second: the approved data model's size and the brief's screens. */
  | { type: 'build.plan'; tables: number; workflows: number; people: number; screens: { title: string; roles?: string }[] }
  | { type: 'build.design'; design: DesignTokens }
  | { type: 'build.page'; op: 'put' | 'remove'; id: string; title?: string; path?: string; surface?: string; roles?: string; kind?: 'view' | 'blocks'; sketch?: Sketch[] }
  /** A real screenshot of a page of the running app (`url`: the API path that serves it). */
  | { type: 'build.shot'; page: string; title?: string; url: string }
  /**
   * A change's answer to the person, in their words. `needsSpec`: the request needs a change to the data
   * model, which belongs on the Spec page (nothing was changed); `unchanged`: it left the app as it was.
   */
  | { type: 'reply'; text: string; needsSpec?: string; unchanged?: boolean };

/** A Spec job with this prompt designs a new look only; the data model, workflows and demo data stay. */
export const LOOK_REQUEST = 'Try another look';

/** What one model spent in one call: its tokens and the API-equivalent cost (the SDK's estimate). */
export type ModelSpend = { model: string; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number };

/** A query's `modelUsage` (from the Agent SDK's result message) as spends, one per model. */
export function spendOf(modelUsage: Record<string, { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number; costUSD?: number }> | undefined): ModelSpend[] {
  return Object.entries(modelUsage ?? {}).map(([model, u]) => ({
    model,
    input: u.inputTokens ?? 0,
    output: u.outputTokens ?? 0,
    cacheRead: u.cacheReadInputTokens ?? 0,
    cacheWrite: u.cacheCreationInputTokens ?? 0,
    costUsd: u.costUSD ?? 0,
  }));
}

/** An app's look, as the Build page shows it: the palette, the two typefaces, the shape. */
export type DesignTokens = {
  colors: Record<string, string>;
  dark?: Record<string, string>;
  fonts: { heading?: string; body?: string; headingFamily?: string; bodyFamily?: string };
  corners?: string;
  density?: string;
};

export type StoredJobEvent = JobEvent & { seq: number; at: string };

export type InterviewEvent =
  | { type: 'question.delta'; text: string }
  | { type: 'question.done'; id: string; dimension: DimensionKey; suggestions: string[] }
  | { type: 'brief.patch'; path: string; value: unknown }
  | { type: 'coverage'; total: number; byDimension: Record<DimensionKey, number>; weakest: DimensionKey | null }
  | { type: 'error'; message: string };
