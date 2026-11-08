/**
 * Why a run stopped, in words the Build page can show: `<jobDir>/stop.json`, written the moment a page-writers run
 * gives up (the worker reads it instead of guessing from the exit code). Only what Studio can't resolve stops a build —
 * the limits the person set, their Stop, missing setup, a spec without a data model, or a crash; everything else is
 * fixed as the build goes (pages-run's resolveAll, seed-fix.ts, fallback.ts).
 */
import { renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { StopKind } from 'studio-shared';

/** `page`: the page it is stuck on (an app's page id, a website's path); `reason`: why, for the owner, when a fixer said. */
export type Stop = { kind: StopKind; message: string; detail?: string; page?: string; reason?: string; at: string };

let dir: string | null = null;

/** Where this run's stop.json goes (its job folder). */
export function stopIn(jobDir: string) {
  dir = jobDir;
}

/** Records why the run stopped (the first reason wins: what follows is its consequence). */
let written = false;
export function writeStop(s: Omit<Stop, 'at'>) {
  if (!dir || written) return;
  written = true;
  const file = path.join(dir, 'stop.json');
  try {
    writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...s, at: new Date().toISOString() }, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  } catch {
    /* the worker falls back to the exit code */
  }
}
