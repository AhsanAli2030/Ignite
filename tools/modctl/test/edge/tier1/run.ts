/**
 * Tier 1 runner — every probe through the real generator stages + oracles.
 *
 *   bun tools/modctl/test/edge/tier1/run.ts [--jobs=3] [--only=<regex>] [--cat=<category>] [--resume] [--keep-clean]
 *
 * Results: .out/tier1/results/<id>.json, .out/tier1/summary.{json,md}.
 * Clones of failing probes are kept under $EDGE_SCRATCH/edge-t1/<id> for repro.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, SCRATCH } from '../lib/env';
import { buildBase, runProbe, type T1Result } from './pipeline';
import { PROBES, type Probe } from './probes';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const jobs = Number(arg('jobs') ?? 3);
const only = arg('only') ? new RegExp(arg('only')!) : null;
const cat = arg('cat');
const resume = process.argv.includes('--resume');
const keepClean = process.argv.includes('--keep-clean');

const RESULTS = join(OUT, 'tier1', 'results');
mkdirSync(RESULTS, { recursive: true });

await buildBase();
const queue = PROBES.filter((p) => (!only || only.test(p.id)) && (!cat || p.cat === cat)).filter(
  (p) => !resume || !existsSync(join(RESULTS, `${p.id}.json`)),
);
console.log(`tier1: ${queue.length} probe(s), ${jobs} job(s)`);

async function one(p: Probe, worker: number): Promise<void> {
  let res: T1Result & { cat?: string; hyp?: string[]; note?: string };
  try {
    const built = await p.build();
    res = await runProbe({ id: p.id, def: built.def, doc: built.doc ?? null, defaults: built.defaults }, { worker });
  } catch (e) {
    res = {
      id: p.id, module: '?', status: 'HARNESS_ERROR', stage: 'validate', error: (e as Error).stack ?? String(e), warnings: [],
      emit: { files: 0, dupPaths: [], caseCollisions: [], chassisHits: [] }, writeWarned: [], pinWarnings: [], prisma: {},
      tsc: { api: [], seed: [], web: [] }, routeShadows: [], rootCauseKey: 'harness', ms: 0,
    };
  }
  Object.assign(res, { cat: p.cat, hyp: p.hyp, note: p.note });
  writeFileSync(join(RESULTS, `${p.id}.json`), JSON.stringify(res, null, 2));
  if ((res.status === 'CLEAN' || res.status === 'REJECTED') && !keepClean) rmSync(join(SCRATCH, 'edge-t1', p.id), { recursive: true, force: true });
  const brief = res.error ? ` — ${res.stage}: ${res.error.split('\n')[0].slice(0, 160)}` : '';
  console.log(`${res.status.padEnd(8)} ${p.id}${brief} (${Math.round(res.ms / 100) / 10}s)`);
}

let next = 0;
await Promise.all(
  Array.from({ length: Math.max(1, jobs) }, async (_, worker) => {
    while (next < queue.length) {
      const p = queue[next++];
      await one(p, worker);
    }
  }),
);

// Summary over ALL results on disk (so --only / --resume runs accumulate).
const all = readdirSync(RESULTS).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(RESULTS, f), 'utf8')));
const order = new Map(PROBES.map((p, i) => [p.id, i]));
all.sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
const counts: Record<string, number> = {};
for (const r of all) counts[r.status] = (counts[r.status] ?? 0) + 1;
writeFileSync(join(OUT, 'tier1', 'summary.json'), JSON.stringify({ counts, results: all.map(({ id, cat, hyp, note, status, stage, error, warnings, rootCauseKey }) => ({ id, cat, hyp, note, status, stage, error, warnings, rootCauseKey })) }, null, 2));
const md = [
  `# Tier 1 summary`,
  ``,
  Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(' · '),
  ``,
  `| probe | category | hyp | status | stage | first error |`,
  `|---|---|---|---|---|---|`,
  ...all.map((r) => `| ${r.id} | ${r.cat} | ${(r.hyp ?? []).join(',')} | ${r.status} | ${r.stage ?? ''} | ${(r.error ?? '').split('\n')[0].replace(/\|/g, '\\|').slice(0, 140)} |`),
].join('\n');
writeFileSync(join(OUT, 'tier1', 'summary.md'), md);
console.log(`\n${Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(' · ')}`);
