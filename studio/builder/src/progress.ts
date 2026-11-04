/**
 * A build's progress, kept as it goes (`<jobDir>/progress.json`): every piece the checker accepted — pages, shared
 * fragments, each area's header and footer, the 404 page — and what the writers added around them (named styles,
 * page widths, labels, a record's list columns and form fields). A stopped build continues from it ("Continue from
 * here"): what was accepted is put back and checked again, and only what is left is written. Saved on every change,
 * synchronously and atomically, because a stopped run gets seconds, not a goodbye.
 */
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { specBasis } from 'studio-shared';

export type SavedPiece = { key: string; kind: 'page' | 'view' | 'chrome' | 'notFound'; name: string; json: unknown };
export type Progress = {
  v: 1;
  job: string;
  slug: string;
  savedAt: string;
  /** specBasis of the spec the build stood on: continuing needs the same one */
  basis: string;
  /** the plan's pages */
  total: number;
  pieces: SavedPiece[];
  styles: Record<string, string>;
  pageWidths: Record<string, string> | null;
  labelsAdded: Record<string, Record<string, unknown>>;
  patches: Record<string, unknown>;
  /** pages and headers the build put back as simpler working versions (fallback.ts), by piece key */
  simplified?: Record<string, { id: string; title: string; path?: string; kind: 'page' | 'chrome' }>;
};

const FILE = 'progress.json';
const read = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** The spec on disk, fingerprinted the way the API fingerprints it (studio-shared specBasis). */
export function basisOnDisk(root: string, slug: string): string {
  const dir = path.join(root, 'specs', slug);
  const wfDir = path.join(dir, 'workflows');
  const workflows = existsSync(wfDir) ? Object.fromEntries(readdirSync(wfDir).filter((f) => f.endsWith('.json')).sort().map((f) => [f, read(path.join(wfDir, f))])) : {};
  return specBasis({ screens: read(path.join(dir, 'screens.json')), workflows, manifest: read(path.join(dir, `${slug}.manifest.json`)) });
}

export function saveProgress(dir: string, p: Progress) {
  const file = path.join(dir, FILE);
  try {
    writeFileSync(`${file}.tmp`, JSON.stringify(p));
    renameSync(`${file}.tmp`, file);
  } catch {
    /* a missed save loses only what came after the last one */
  }
}

export function loadProgress(dir: string): Progress | null {
  const p = read(path.join(dir, FILE)) as Progress | null;
  return p && p.v === 1 && Array.isArray(p.pieces) ? p : null;
}
