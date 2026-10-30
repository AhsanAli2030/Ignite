/**
 * Events. The Builder writes JobEvents as NDJSON on stdout; the API stores and relays them over SSE.
 * The interview stream carries InterviewEvents.
 */
import type { DimensionKey } from './coverage';

export const PHASES = [
  { key: 'queued', label: 'Queued' },
  { key: 'manifest', label: 'Writing manifest, workflows and seed' },
  { key: 'check', label: 'Checking' },
  { key: 'seed', label: 'Generating and seeding' },
  { key: 'start', label: 'Starting the app' },
  { key: 'review', label: 'Visual review' },
  { key: 'done', label: 'Done' },
] as const;

export type PhaseKey = (typeof PHASES)[number]['key'];
/** `run`: the generated app answers on its web and API ports — the last gate; the build is then done. */
export type GateKey = 'check' | 'seed' | 'run';

export type JobEvent =
  | { type: 'phase'; phase: PhaseKey; label: string }
  | { type: 'note'; text: string }
  | { type: 'file'; path: string; kind: 'doc' | 'manifest' | 'workflow' | 'seed'; bytes: number }
  | { type: 'gate'; gate: GateKey; ok: boolean; errors: number; warnings: number; detail?: string }
  | { type: 'screenshot'; path: string; page: string; mode: 'desktop' | 'mobile' | 'dark' }
  | { type: 'usage'; turns: number; costUsd: number }
  /** What the Builder is doing right now ("Writing the manifest — 48 KB so far"); the page shows only the latest. */
  | { type: 'activity'; text: string }
  /** `simulated`: a rehearsal run (the prototype's mock Builder); it generates no app and serves no preview. */
  | { type: 'done'; ok: boolean; summary: string; webPort?: number; apiPort?: number; gaps: string[]; simulated?: boolean }
  | { type: 'error'; message: string; phase: PhaseKey };

export type StoredJobEvent = JobEvent & { seq: number; at: string };

export type InterviewEvent =
  | { type: 'question.delta'; text: string }
  | { type: 'question.done'; id: string; dimension: DimensionKey; suggestions: string[] }
  | { type: 'brief.patch'; path: string; value: unknown }
  | { type: 'coverage'; total: number; byDimension: Record<DimensionKey, number>; weakest: DimensionKey | null }
  | { type: 'error'; message: string };
