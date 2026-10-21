/**
 * Lifecycle — what happens when a module CHANGES after it has data.
 * Runs against the kept, populated `gen-projects/edge-edgea` (from tier2 --keep).
 * Each step: mutate the def → real `module:gen --root` → prisma generate →
 * `prisma db push` WITHOUT data-loss flags → tsc → record → revert.
 *
 *   bun tools/modctl/test/edge/lifecycle/run.ts
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ModuleDef } from '../../../src/gen/def';
import type { WorkflowDoc } from '../../../src/gen/workflow';
import { GEN_PROJECTS, OUT, REPO, TEMPLATE_MODULES, dbUrl } from '../lib/env';
import { loadFixture } from '../lib/fixtures';
import { record, sweep } from '../lib/ledger';
import { run } from '../lib/proc';

const root = join(GEN_PROJECTS, 'edge-edgea');
if (!existsSync(root)) throw new Error('run tier2 --fixture=edgea --keep first');
const out = join(OUT, 'lifecycle');
mkdirSync(out, { recursive: true });
// project.ts names the DB after the project: edge-edgea → edge_edgea_db
const env = { DATABASE_URL: dbUrl('edge_edgea_db') };

const base = await loadFixture('edgea');
const steps: Record<string, unknown>[] = [];

function writeTemplate(def: ModuleDef, doc: WorkflowDoc | null) {
  const defPath = join(TEMPLATE_MODULES, 'edgea.def.ts');
  const docPath = join(TEMPLATE_MODULES, 'edgea.workflow.json');
  const dflPath = join(TEMPLATE_MODULES, 'edgea.defaults');
  writeFileSync(defPath, `import type { ModuleDef } from '../../tools/modctl/src/gen/def';\nexport const edgea: ModuleDef = ${JSON.stringify(def, null, 2)};\n`);
  record({ kind: 'template', path: defPath, sha: '' });
  if (doc) {
    writeFileSync(docPath, JSON.stringify(doc, null, 2));
    record({ kind: 'template', path: docPath, sha: '' });
  } else rmSync(docPath, { force: true });
  if (base.files.defaults && !existsSync(dflPath)) {
    cpSync(base.files.defaults, dflPath, { recursive: true });
    record({ kind: 'template', path: dflPath, sha: '' });
  }
}

async function apply(def: ModuleDef, doc: WorkflowDoc | null) {
  writeTemplate(def, doc);
  const gen = await run(['bun', 'run', 'module:gen', 'edgea', `--root=${root}`], { cwd: REPO, timeoutMs: 300_000 });
  const generate = await run(['bun', 'run', 'prisma:generate'], { cwd: join(root, 'api'), env, timeoutMs: 300_000 });
  const push = await run(['node_modules/.bin/prisma', 'db', 'push'], { cwd: join(root, 'api'), env, timeoutMs: 300_000 });
  const tsc = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '-p', 'tsconfig.json'], { cwd: join(root, 'api'), timeoutMs: 300_000 });
  return {
    gen: { code: gen.code, summary: gen.out.split('\n').filter((l) => /✓|written|removed|warned|!|✗|pin:/.test(l)).slice(0, 12) },
    generate: generate.code,
    push: { code: push.code, out: push.out.split('\n').filter((l) => /error|Error|warn|⚠|data loss|required column|will be|You are about|in sync|sync|•/.test(l)).slice(0, 12) },
    tscErrors: tsc.out.split('\n').filter((l) => / error TS/.test(l)).length,
  };
}

async function step(name: string, mutate: (def: ModuleDef, doc: WorkflowDoc | null) => WorkflowDoc | null | void) {
  const def = structuredClone(base.def);
  let doc: WorkflowDoc | null = structuredClone(base.doc);
  const ret = mutate(def, doc);
  if (ret !== undefined) doc = ret;
  console.log(`\n# ${name}`);
  const res = await apply(def, doc);
  console.log(JSON.stringify(res, null, 1).slice(0, 1500));
  // restore the baseline code + client (DB is untouched when push refused)
  const restore = await apply(structuredClone(base.def), structuredClone(base.doc));
  steps.push({ name, result: res, restorePush: restore.push.code });
}

try {
  // L0 — regenerating an unchanged module must be a no-op
  writeTemplate(base.def, base.doc);
  const check = await run(['bun', 'run', 'module:gen', 'edgea', `--root=${root}`, '--check'], { cwd: REPO, timeoutMs: 300_000 });
  steps.push({ name: 'L0 regen unchanged def (--check)', result: check.out.split('\n').filter((l) => /would|✓|!/.test(l)).slice(0, 5) });
  console.log(steps[0]);

  await step('L1 add a required field (no default) to a populated table', (d) => {
    const s = d.entities.find((e) => e.model === 'Specimen')!;
    s.fields.weightGrams = 'int';
    s.ui!.list!.push('weightGrams');
    s.ui!.form!.push('weightGrams');
  });
  await step('L2 change a field type (Specimen.count int → string)', (d) => {
    d.entities.find((e) => e.model === 'Specimen')!.fields.count = 'string';
  });
  await step('L3 rename an entity (Keeper → Custodian)', (d) => {
    const k = d.entities.find((e) => e.model === 'Keeper')!;
    k.model = 'Custodian';
    d.entities.find((e) => e.model === 'Specimen')!.fields.keeper = { relation: 'Custodian', onDelete: 'SetNull' };
    d.nav!.items = d.nav!.items.map((i) => (i.to === 'keeper' ? { ...i, label: 'Custodians', to: 'custodian' } : i));
  });
  await step('L4 remove an entity (Bulk) whose table has 120 rows', (d, doc) => {
    d.entities = d.entities.filter((e) => e.model !== 'Bulk');
    d.nav!.items = d.nav!.items.filter((i) => i.to !== 'bulk');
    const next = structuredClone(doc)!;
    for (const v of next.views ?? []) for (const vv of v.variants) vv.blocks = vv.blocks.filter((b) => b.entity !== 'Bulk');
    return next;
  });
  await step('L5 add a workflow to a populated entity (Shelf)', (_d, doc) => {
    const next = structuredClone(doc)!;
    next.workflows = [{ name: 'shelfFlow', subject: 'Shelf', initial: 'OPEN', states: ['OPEN', 'CLOSED'], final: ['CLOSED'], transitions: [{ action: 'close', from: 'OPEN', to: 'CLOSED', roles: 'ADMIN' }] }];
    return next;
  });
  // L6 — what would module:remove do (dry: never pass --accept-data-loss ourselves)
  const rm = await run(['bun', 'run', 'module:remove', 'edgea', `--root=${root}`, '--dry'], { cwd: REPO, timeoutMs: 300_000 });
  steps.push({ name: 'L6 module:remove --dry', result: rm.out.split('\n').slice(0, 40) });
} finally {
  for (const p of ['edgea.def.ts', 'edgea.workflow.json', 'edgea.defaults']) rmSync(join(TEMPLATE_MODULES, p), { recursive: true, force: true });
  await sweep(['template']);
}

// L7 — two modules that claim the same model name, in one project
const collideDef = `import type { ModuleDef } from '../../tools/modctl/src/gen/def';
export const edgecollide: ModuleDef = { name: 'edgecollide', entities: [{ model: 'Specimen', expose: 'crud', fields: { label: 'string' }, api: { list: 'ADMIN', detail: 'ADMIN', create: 'ADMIN', update: 'ADMIN', delete: 'ADMIN' }, ui: { list: ['label'], form: ['label'] } }], nav: { section: 'Collide', items: [{ label: 'Specimens', to: 'specimen', roles: ['ADMIN'] }] } };
`;
try {
  writeTemplate(base.def, base.doc);
  const cpath = join(TEMPLATE_MODULES, 'edgecollide.def.ts');
  writeFileSync(cpath, collideDef);
  record({ kind: 'template', path: cpath, sha: '' });
  const croot = join(GEN_PROJECTS, 'edge-collide');
  record({ kind: 'project', path: croot });
  record({ kind: 'db', name: 'edge_collide_db' });
  const c = await run(['bun', 'run', 'project:create', 'edge-collide', '--modules=edgea,edgecollide', '--web-port=3620', '--api-port=3621'], { cwd: REPO, timeoutMs: 900_000 });
  const tail = c.out.split('\n').filter((l) => /✗|error|Error|✓|install|already|P1012/.test(l)).slice(-15);
  const left = existsSync(croot)
    ? (await run(['ls', join(croot, 'api/src'), join(croot, 'api/prisma/schema')], { timeoutMs: 20_000 })).out
    : 'no project dir';
  steps.push({ name: 'L7 project:create with two modules declaring model Specimen', result: { exit: c.code, tail, leftBehind: left.split('\n').slice(0, 30) } });
  console.log(JSON.stringify(steps[steps.length - 1], null, 1));
} finally {
  for (const p of ['edgea.def.ts', 'edgea.workflow.json', 'edgea.defaults', 'edgecollide.def.ts']) rmSync(join(TEMPLATE_MODULES, p), { recursive: true, force: true });
  await sweep(['template']);
}

writeFileSync(join(out, 'lifecycle.json'), JSON.stringify(steps, null, 2));
console.log(`\nlifecycle → ${join(out, 'lifecycle.json')}`);
