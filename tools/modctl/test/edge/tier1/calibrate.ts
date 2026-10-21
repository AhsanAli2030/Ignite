/**
 * Calibration — run before trusting any Tier 1 verdict.
 *  1. The stripped base must itself be clean (prisma validate, tsc api/seed/web).
 *  2. The replicated pipeline must write a tree byte-identical to the real
 *     `module:gen <m> --root=<clone>` for shipped modules.
 *  3. Shipped modules must come out CLEAN through every oracle.
 *
 *   bun tools/modctl/test/edge/tier1/calibrate.ts [--rebuild]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDef } from '../../../src/gen/def';
import { loadDefaults } from '../../../src/gen/defaults';
import { loadWorkflows } from '../../../src/gen/workflow';
import { OUT, REPO, SCRATCH } from '../lib/env';
import { run } from '../lib/proc';
import { BASE, buildBase, runProbe } from './pipeline';

const rebuild = process.argv.includes('--rebuild');
const out: Record<string, unknown> = {};

await buildBase(rebuild);
console.log(`base: ${BASE}`);

// 1. Base baseline.
const baseline = await runProbe(
  { id: '_baseline', def: { name: 'zzbaseline', entities: [{ model: 'ZzBaseline', expose: 'crud', fields: { name: 'string' }, api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' }, ui: { list: ['name'], form: ['name'] } }] } },
  { worker: 0 },
);
out.baseline = { status: baseline.status, stage: baseline.stage, error: baseline.error, tsc: baseline.tsc };
console.log(`baseline (minimal module): ${baseline.status}${baseline.error ? ` — ${baseline.stage}: ${baseline.error.slice(0, 400)}` : ''}`);

// 2. Byte-identity against the real CLI.
const identity: Record<string, string> = {};
for (const name of ['library', 'amazonstore', 'journal']) {
  const a = join(SCRATCH, 'edge-t1', `_cal-real-${name}`);
  const b = join(SCRATCH, 'edge-t1', `_cal-repl-${name}`);
  await run(['rm', '-rf', a, b]);
  await run(['cp', '-Rc', BASE, a]);
  const real = await run(['bun', 'tools/modctl/src/cli.ts', 'gen', name, `--root=${a}`], { cwd: REPO, timeoutMs: 300_000 });
  if (real.code !== 0) {
    identity[name] = `real CLI failed: ${real.out.slice(-500)}`;
    continue;
  }
  const def = await loadDef(name);
  await runProbe({ id: `_cal-repl-${name}`, def, doc: loadWorkflows(name), defaults: loadDefaults(name) }, { worker: 0, stopAfterWrite: true, dir: b });
  const diff = await run(['diff', '-rq', '--exclude=node_modules', a, b], { timeoutMs: 120_000 });
  identity[name] = diff.code === 0 ? 'IDENTICAL' : `DIFFERS:\n${diff.out.slice(0, 2000)}`;
  console.log(`identity ${name}: ${identity[name].split('\n')[0]}`);
}
out.identity = identity;

// 3. Shipped modules through every oracle.
const shipped: Record<string, unknown> = {};
for (const name of ['library', 'todo']) {
  const def = await loadDef(name);
  const res = await runProbe({ id: `_cal-full-${name}`, def, doc: loadWorkflows(name), defaults: loadDefaults(name) }, { worker: 0 });
  shipped[name] = { status: res.status, stage: res.stage, error: res.error, warnings: res.warnings, ms: res.ms };
  console.log(`full ${name}: ${res.status}${res.error ? ` — ${res.stage}: ${res.error.slice(0, 600)}` : ''} (${res.ms} ms)`);
}
out.shipped = shipped;

mkdirSync(join(OUT, 'tier1'), { recursive: true });
writeFileSync(join(OUT, 'tier1', 'calibration.json'), JSON.stringify(out, null, 2));
