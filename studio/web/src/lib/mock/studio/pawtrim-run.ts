/**
 * Mock only: one real app build as data (Pawtrim, a dog grooming studio, built 2026-11-23): its Brief as the API returns
 * it, its Spec and Build jobs and every stored event of them (pawtrim-run.json), trimmed to what the canvas reads: no
 * usage, activity, note, file or gate events, and only the first and the last of the site map's plans. The canvas's dev
 * page (`/dev/canvas`) and the world's tests (lib/studio/theater/world.test.ts) draw it.
 */
import type { Brief, StoredJobEvent } from 'studio-shared';
import type { Job } from './schemas';
import data from './pawtrim-run.json';

export type PawtrimRun = {
  project: { slug: string; name: string; oneLiner: string };
  brief: { version: number; approvedAt: string; data: Brief };
  spec: { job: Job; events: StoredJobEvent[] };
  build: { job: Job; events: StoredJobEvent[] };
};

export const PAWTRIM_RUN = data as unknown as PawtrimRun;
