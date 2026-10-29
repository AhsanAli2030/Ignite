/**
 * How many bytes each spec spends, and where: the whole manifest minified, the backend, page views,
 * surface chrome, fragments, design and the `class`/`classIf` strings inside views, then the workflow and seed
 * files minified, and every spec file as written on disk (bytes and lines: what the formatting costs). This is
 * the cost a person (or a model) pays to write an app, so it measures what the kit and the compiler save.
 *
 *   bun test/app/manifest-bytes.ts [--record] [--only=app,app]
 *
 * `--record` writes golden/manifest-bytes.json; without it the table shows the change against that record.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RECORD = process.argv.includes('--record');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',').filter(Boolean);
const SPECS = join(import.meta.dir, '..', '..', '..', '..', 'specs');
const FILE = join(import.meta.dir, 'golden', 'manifest-bytes.json');

type Row = {
  total: number;
  backend: number;
  views: number;
  chrome: number;
  fragments: number;
  design: number;
  classes: number;
  nodes: number;
  workflows?: number;
  seed?: number;
  disk?: number;
  lines?: number;
};

const size = (x: unknown) => (x === undefined ? 0 : JSON.stringify(x).length);

function classBytes(n: unknown, acc: { classes: number; nodes: number }) {
  if (Array.isArray(n)) {
    for (const x of n) classBytes(x, acc);
    return;
  }
  if (!n || typeof n !== 'object') return;
  const o = n as Record<string, unknown>;
  if (typeof o.el === 'string') {
    acc.nodes++;
    acc.classes += size(o.class) + size(o.classIf);
  }
  for (const v of Object.values(o)) if (v && typeof v === 'object') classBytes(v, acc);
}

/** The JSON files in one of the app's spec folders. */
function jsonFiles(app: string, dir: string): string[] {
  const at = join(SPECS, app, dir);
  return existsSync(at) ? readdirSync(at).filter((f) => f.endsWith('.json')).map((f) => join(at, f)) : [];
}

function measure(app: string): Row {
  const manifest = join(SPECS, app, `${app}.manifest.json`);
  const m = JSON.parse(readFileSync(manifest, 'utf8'));
  const fe = m.frontend ?? {};
  const pages: any[] = Array.isArray(fe.pages) ? fe.pages : Object.values(fe.pages ?? {});
  const surfaces: any[] = Object.values(fe.surfaces ?? {});
  const acc = { classes: 0, nodes: 0 };
  classBytes(fe, acc);
  const workflows = jsonFiles(app, 'workflows');
  const seed = jsonFiles(app, 'seed');
  const minified = (files: string[]) => files.reduce((s, f) => s + size(JSON.parse(readFileSync(f, 'utf8'))), 0);
  const raw = [manifest, ...workflows, ...seed].map((f) => readFileSync(f, 'utf8'));
  return {
    total: size(m),
    backend: size(m.backend),
    views: pages.reduce((s, p) => s + size(p.view), 0),
    chrome: surfaces.reduce((s, x) => s + size(x.chrome), 0),
    fragments: size(fe.views),
    design: size(fe.design),
    classes: acc.classes,
    nodes: acc.nodes,
    workflows: minified(workflows),
    seed: minified(seed),
    disk: raw.reduce((s, t) => s + Buffer.byteLength(t), 0),
    lines: raw.reduce((s, t) => s + t.split('\n').length, 0),
  };
}

const apps = readdirSync(SPECS, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(SPECS, d.name, `${d.name}.manifest.json`)))
  .map((d) => d.name)
  .filter((a) => !ONLY || ONLY.includes(a))
  .sort();
const rows = Object.fromEntries(apps.map((a) => [a, measure(a)])) as Record<string, Row>;
const before: Record<string, Row> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};

const kb = (n: number) => `${(n / 1024).toFixed(1)}K`;
const delta = (a: number, b?: number) => (b === undefined || a === b ? '' : ` (${a < b ? '−' : '+'}${Math.round((Math.abs(a - b) / b) * 100)}%)`);
const cell = (a: number, b: number | undefined, w: number) => (kb(a) + delta(a, b)).padEnd(w);
console.log('app        total            backend  views            chrome   fragments  design  classes  nodes  workflows       seed            on disk          lines');
for (const a of apps) {
  const r = rows[a];
  const b = before[a];
  console.log(
    `${a.padEnd(10)} ${cell(r.total, b?.total, 16)} ${kb(r.backend).padEnd(8)} ${cell(r.views, b?.views, 16)} ${kb(r.chrome).padEnd(8)} ${kb(r.fragments).padEnd(10)} ${kb(r.design).padEnd(7)} ${kb(r.classes).padEnd(8)} ${String(r.nodes).padEnd(6)} ${cell(r.workflows!, b?.workflows, 15)} ${cell(r.seed!, b?.seed, 15)} ${cell(r.disk!, b?.disk, 16)} ${r.lines}${delta(r.lines!, b?.lines)}`,
  );
}
if (RECORD) {
  writeFileSync(FILE, JSON.stringify({ ...before, ...rows }, null, 2) + '\n');
  console.log(`\n↻ recorded ${apps.length} apps in golden/manifest-bytes.json`);
}
