/**
 * Assembly matrix — can catalog modules A and B live in one project?
 *
 *   bun tools/modctl/test/edge/assembly/pairs.ts [--jobs=3] [--only=a+b,c] [--singles|--pairs] [--resume] [--keep] [--tag=x]
 *
 * Replays project:create's install loop for [A, B] in a scratch clone of the
 * stripped chassis (tier1's base): materialize A (install minus DB) → prisma
 * generate (per-clone client) → db push (scratch edge_pair_w<n>_db) → seed; the
 * same for B; then tsc api / seed / web. Also records:
 *   - files A wrote that B's install rewrote or deleted,
 *   - A's rows that grew when the seed re-ran after B's install
 *     (project:create re-runs every seed after each module),
 *   - generator warnings such as "hand-edited … skipped".
 * Singles (one module alone) run first as baselines.
 *
 * Its scratch databases (edge_pair_w<n>_db) are dropped here, on exit and on
 * SIGINT/SIGTERM — deliberately NOT through the shared ledger, whose sweeps in
 * the other runners would drop them mid-run.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, REPO, SCRATCH, dbUrl } from '../lib/env';
import { dropDb, resetDb, sql } from '../lib/mysql';
import { run } from '../lib/proc';
import { buildBase } from '../tier1/pipeline';

export const CATALOG = [
  'airbnb', 'amazonstore', 'attendance', 'chat', 'clinic', 'cloud', 'delivery', 'ecommerce', 'events', 'factory', 'gym',
  'journal', 'library', 'realty', 'restaurant', 'school', 'storeb2b', 'storemarket', 'todo', 'uber', 'workforce',
];
const AUTHORED = new Set(['attendance', 'chat']);
const PIN_TARGETS = new Set([
  'api/src/app.module.ts',
  'web/src/config/modules.registry.ts',
  'api/prisma/seed.ts',
  'api/prisma/schema/auth.prisma',
  'api/.env.example',
  'web/.env.example',
]);

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const jobs = Number(arg('jobs') ?? 3);
const only = arg('only')?.split(',').filter(Boolean);
const resume = process.argv.includes('--resume');
const keep = process.argv.includes('--keep');
const singlesOnly = process.argv.includes('--singles');
const pairsOnly = process.argv.includes('--pairs');
/** Separate scratch databases for a second runner beside a running matrix. */
const tag = arg('tag');
const dbFor = (worker: number) => (tag ? `edge_pair_${tag}_w${worker}_db` : `edge_pair_w${worker}_db`);

// The per-clone client's runtime requires its sibling packages, which only
// resolve from the repo's own bun store — hand them to the seed via NODE_PATH.
const PRISMA_STORE = readdirSync(join(REPO, 'node_modules', '.bun')).find((d) => d.startsWith('@prisma+client@'));
if (!PRISMA_STORE) throw new Error('no @prisma/client in the bun store');
const SEED_NODE_PATH = join(REPO, 'node_modules', '.bun', PRISMA_STORE, 'node_modules');
const RESULTS = join(OUT, 'assembly', 'pairs');
const CLONES = join(SCRATCH, 'edge-pairs');
const MATERIALIZE = join(import.meta.dir, 'materialize.ts');
mkdirSync(RESULTS, { recursive: true });

interface Step { name: string; ok: boolean; ms: number; out?: string }
export interface PairResult {
  id: string;
  order: string[];
  status: 'OK' | 'WARN' | 'FAIL' | 'HARNESS_ERROR';
  stage?: string;
  error?: string;
  steps: Step[];
  genWarnings: string[];
  overwrites: string[];
  chassisEdits: string[];
  rows: Record<string, Record<string, number>>;
  duplicated: { table: string; before: number; after: number }[];
  tsc: { api: number; seed: number; web: number; first: string[] };
  ms: number;
}

function ids(): string[] {
  const singles = CATALOG.map((m) => m);
  const pairs: string[] = [];
  for (let i = 0; i < CATALOG.length; i++) {
    for (let j = i + 1; j < CATALOG.length; j++) {
      const a = CATALOG[i];
      const b = CATALOG[j];
      pairs.push(`${a}+${b}`);
      // Order only matters when an authored module copies files over the
      // generator's (or the other way round) — run both orders for those.
      if (AUTHORED.has(a) || AUTHORED.has(b)) pairs.push(`${b}+${a}`);
    }
  }
  if (only) return only;
  if (singlesOnly) return singles;
  if (pairsOnly) return pairs;
  return [...singles, ...pairs];
}

function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const skip = new Set(['node_modules', '.client', '.next', 'dist']);
  const walk = (rel: string) => {
    for (const ent of readdirSync(join(dir, rel), { withFileTypes: true })) {
      if (skip.has(ent.name)) continue;
      const r = `${rel}/${ent.name}`;
      if (r === 'api/uploads') continue;
      if (ent.isDirectory()) walk(r);
      else if (ent.isFile()) out.set(r, Bun.hash(readFileSync(join(dir, r))).toString(36));
    }
  };
  walk('api');
  walk('web');
  return out;
}

function touched(before: Map<string, string>, after: Map<string, string>): { written: Set<string>; changed: Set<string> } {
  const written = new Set<string>(); // added or modified
  const changed = new Set<string>(); // modified or deleted (of what existed before)
  for (const [p, h] of after) {
    const prev = before.get(p);
    if (prev === undefined || prev !== h) written.add(p);
    if (prev !== undefined && prev !== h) changed.add(p);
  }
  for (const p of before.keys()) if (!after.has(p)) changed.add(p);
  return { written, changed };
}

async function tableCounts(db: string): Promise<Record<string, number>> {
  const tables = (await sql(`SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE();`, db))
    .split('\n').map((s) => s.trim()).filter(Boolean);
  if (!tables.length) return {};
  const q = tables.map((t) => `SELECT '${t}', COUNT(*) FROM \`${t}\``).join(' UNION ALL ') + ';';
  const out: Record<string, number> = {};
  for (const line of (await sql(q, db)).split('\n')) {
    const [t, n] = line.split('\t');
    if (t && n !== undefined) out[t] = Number(n);
  }
  return out;
}

function modelsOf(dir: string, mod: string): string[] {
  const f = join(dir, 'api', 'prisma', 'schema', `${mod}.prisma`);
  if (!existsSync(f)) return [];
  return [...readFileSync(f, 'utf8').matchAll(/^model\s+(\w+)/gm)].map((m) => m[1]);
}

function firstError(out: string): string {
  const lines = out.split('\n').filter((l) => l.trim());
  const hit = lines.findIndex((l) => /error|Error|✗|Invalid|failed|Unknown|cannot|Cannot/.test(l) && !/^\s*at /.test(l));
  return (hit >= 0 ? lines.slice(hit, hit + 6) : lines.slice(-6)).join('\n').slice(0, 1500);
}

async function runOne(id: string, worker: number, base: string): Promise<PairResult> {
  const t0 = Date.now();
  const order = id.split('+');
  const dir = join(CLONES, id);
  const db = dbFor(worker);
  const env = { DATABASE_URL: dbUrl(db) };
  const api = join(dir, 'api');
  const r: PairResult = {
    id, order, status: 'OK', steps: [], genWarnings: [], overwrites: [], chassisEdits: [], rows: {}, duplicated: [],
    tsc: { api: 0, seed: 0, web: 0, first: [] }, ms: 0,
  };
  const fail = (stage: string, error: string) => {
    if (r.status !== 'FAIL') { r.status = 'FAIL'; r.stage = stage; r.error = error; }
  };
  const step = async (name: string, cmd: string[], cwd: string, timeoutMs = 180_000, extraEnv: Record<string, string> = {}) => {
    const res = await run(cmd, { cwd, env: { ...env, ...extraEnv }, timeoutMs });
    const ok = res.code === 0;
    r.steps.push({ name, ok, ms: res.ms, ...(ok ? {} : { out: res.out.slice(-4000) }) });
    if (!ok) fail(name, firstError(res.out));
    return { ok, out: res.out };
  };

  rmSync(dir, { recursive: true, force: true });
  mkdirSync(CLONES, { recursive: true });
  const cp = await run(['cp', '-Rc', base, dir], { timeoutMs: 120_000 });
  if (cp.code !== 0) return { ...r, status: 'HARNESS_ERROR', stage: 'clone', error: cp.out, ms: Date.now() - t0 };
  await resetDb(db);

  let prev = snapshot(dir);
  const writtenBy = new Map<string, Set<string>>();
  let clientOk = true;
  for (const [i, mod] of order.entries()) {
    const m = await step(`install:${mod}`, ['bun', MATERIALIZE, mod, dir], dir, 180_000);
    for (const l of m.out.split('\n')) {
      if (/hand-edited|^\s*!\s/.test(l)) r.genWarnings.push(`${mod}: ${l.trim()}`.slice(0, 300));
    }
    const now = snapshot(dir);
    const t = touched(prev, now);
    writtenBy.set(mod, t.written);
    for (const [earlier, files] of writtenBy) {
      if (earlier === mod) continue;
      for (const p of t.changed) if (files.has(p) && !PIN_TARGETS.has(p)) r.overwrites.push(`${mod} rewrote ${earlier}'s ${p}`);
    }
    if (i > 0) {
      const ownedByEarlier = new Set([...writtenBy.entries()].filter(([k]) => k !== mod).flatMap(([, s]) => [...s]));
      for (const p of t.changed) if (!ownedByEarlier.has(p) && !PIN_TARGETS.has(p)) r.chassisEdits.push(`${mod}: ${p}`);
    }
    prev = now;
    if (!m.ok) continue;
    if (!/__TOUCHES_DB__=true/.test(m.out)) continue;
    // install's DB half: prisma generate → db push → seed
    const g = await step(`generate:${mod}`, ['node_modules/.bin/prisma', 'generate'], api);
    if (!g.ok) { clientOk = false; continue; }
    clientOk = true;
    const p = await step(`push:${mod}`, ['node_modules/.bin/prisma', 'db', 'push'], api);
    if (!p.ok) continue;
    await step(`seed:${mod}`, ['node_modules/.bin/tsx', '--tsconfig', 'tsconfig.seed.edge.json', 'prisma/seed.ts'], api, 180_000, { NODE_PATH: SEED_NODE_PATH });
    try {
      r.rows[mod] = await tableCounts(db);
    } catch (e) {
      r.steps.push({ name: `count:${mod}`, ok: false, ms: 0, out: (e as Error).message });
    }
  }

  // Seed idempotency across installs: an earlier module's tables must not grow
  // when the whole seed re-runs after a later install.
  for (let i = 0; i < order.length - 1; i++) {
    const before = r.rows[order[i]];
    const after = r.rows[order[order.length - 1]];
    if (!before || !after) continue;
    for (const t of modelsOf(dir, order[i])) {
      if (before[t] !== undefined && after[t] !== undefined && after[t] > before[t]) {
        r.duplicated.push({ table: t, before: before[t], after: after[t] });
      }
    }
  }

  // TypeScript over the assembled project.
  const parse = (out: string) => out.split('\n').filter((l) => / error TS\d+/.test(l));
  if (clientOk) {
    const ta = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '-p', 'tsconfig.edge.json'], { cwd: api, timeoutMs: 300_000 });
    const ts = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '-p', 'tsconfig.seed.edge.json'], { cwd: api, timeoutMs: 300_000 });
    const ea = parse(ta.out);
    const es = parse(ts.out);
    r.tsc.api = ea.length;
    r.tsc.seed = es.length;
    r.tsc.first.push(...ea.slice(0, 4), ...es.slice(0, 2));
    if (ea.length) fail('tsc-api', ea[0]);
    if (es.length) fail('tsc-seed', es[0]);
  }
  const tw = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '--incremental', 'false', '-p', 'tsconfig.json'], { cwd: join(dir, 'web'), timeoutMs: 300_000 });
  const ew = parse(tw.out);
  r.tsc.web = ew.length;
  r.tsc.first.push(...ew.slice(0, 4));
  if (ew.length) fail('tsc-web', ew[0]);

  if (r.status === 'OK' && (r.overwrites.length || r.duplicated.length || r.genWarnings.length)) r.status = 'WARN';
  // node_modules glitches while a concurrent `bun install` relinks the tree
  if (r.status === 'FAIL' && /Cannot find module '(?![./@]\/)[^']*'|ENOENT.*node_modules/.test(r.error ?? '')) r.status = 'HARNESS_ERROR';
  r.ms = Date.now() - t0;
  if (!keep && r.status !== 'FAIL') rmSync(dir, { recursive: true, force: true });
  return r;
}

if (import.meta.main) {
  const dbs = Array.from({ length: Math.max(1, jobs) }, (_, w) => dbFor(w));
  const dropAll = async () => { for (const d of dbs) await dropDb(d).catch(() => {}); };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { void dropAll().finally(() => process.exit(130)); });
  const base = await buildBase();
  const queue = ids().filter((id) => !resume || !existsSync(join(RESULTS, `${id}.json`)));
  console.log(`assembly: ${queue.length} run(s), ${jobs} job(s)`);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, jobs) }, async (_, worker) => {
      while (next < queue.length) {
        const id = queue[next++];
        let res: PairResult;
        try {
          res = await runOne(id, worker, base);
        } catch (e) {
          res = {
            id, order: id.split('+'), status: 'HARNESS_ERROR', stage: 'harness', error: (e as Error).stack ?? String(e), steps: [],
            genWarnings: [], overwrites: [], chassisEdits: [], rows: {}, duplicated: [], tsc: { api: 0, seed: 0, web: 0, first: [] }, ms: 0,
          };
        }
        writeFileSync(join(RESULTS, `${id}.json`), JSON.stringify(res, null, 2));
        const brief = res.error ? ` — ${res.stage}: ${res.error.split('\n')[0].slice(0, 150)}` : '';
        const extra = [res.overwrites.length && `${res.overwrites.length} overwrite(s)`, res.duplicated.length && `${res.duplicated.length} table(s) grew`, res.genWarnings.length && `${res.genWarnings.length} gen warning(s)`].filter(Boolean).join(', ');
        console.log(`${res.status.padEnd(13)} ${id}${brief}${extra ? ` [${extra}]` : ''} (${Math.round(res.ms / 1000)}s)`);
      }
    }),
  );
  await dropAll();
}
