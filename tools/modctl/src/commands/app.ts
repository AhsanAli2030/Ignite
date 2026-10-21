/**
 * App mode — generate a whole application from a spec folder:
 *
 *   specs/<app>/<app>.manifest.json      (app + backend + frontend)
 *   specs/<app>/workflows/*.workflow.json (behaviour)
 *   specs/<app>/seed/*.json               (optional demo data)
 *
 *   modctl app:check  <app>                 validate everything, write nothing
 *   modctl app:create <app> [--replace]     new project gen-projects/<app>, DB, seed, scenarios
 *   modctl app:gen    <app> [--check]       regenerate into the existing project (+ db push)
 *                     [--seed]                + upsert seed data and replay scenarios (once per DB)
 *   modctl app:test   <app> [--only=T07]    API scenario suite against an isolated test DB
 *   modctl app:schemas                      (re)write the JSON Schemas for editors
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execa } from 'execa';
import { z } from 'zod';
import { REPO } from '../manifests';
import { applyPins } from '../codemod';
import { writeOutputs } from '../gen/writer';
import { planApp, type AppPlan } from '../app/pipeline';
import { ManifestSchema, SeedCatalogSchema, SeedScenariosSchema, SeedUsersSchema, WorkflowFileSchema } from '../app/schema';
import { createProjectShell } from './project';
import { printGenResult } from './gen';

export interface AppOpts {
  spec?: string;
  force?: boolean;
  check?: boolean;
  replace?: boolean;
  resetDb?: boolean;
  acceptDataLoss?: boolean;
  seed?: boolean;
  scenarios?: boolean;
  webPort?: number;
  apiPort?: number;
  json?: boolean;
  only?: string;
}

function report(plan: { diagnostics: AppPlan['diagnostics'] }, json?: boolean): boolean {
  const d = plan.diagnostics;
  if (json) console.log(JSON.stringify({ errors: d.errors, warnings: d.warnings }, null, 2));
  else if (d.items.length) console.log(d.format());
  return d.ok;
}

export async function runAppCheck(app: string, opts: AppOpts = {}): Promise<number> {
  const plan = planApp(app, { specDir: opts.spec });
  const ok = report(plan, opts.json);
  if (!('model' in plan)) return 1;
  if (!opts.json) {
    const m = plan.model;
    console.log(
      `\n${ok ? '✓' : '✗'} ${m.title}: ${m.entities.length} entities · ${m.workflows.length} workflows · ${m.procedures.length} procedures` +
        `${m.checkout ? ' · checkout' : ''}${m.registration ? ' · registration' : ''} · ${m.frontend.pages.length} pages · ${plan.files.length} files` +
        ` — ${plan.diagnostics.errors.length} error(s), ${plan.diagnostics.warnings.length} warning(s)`,
    );
  }
  return ok ? 0 : 1;
}

async function inApi(root: string, args: string[], env: Record<string, string> = {}) {
  await execa('npx', args, { cwd: join(root, 'api'), stdio: 'inherit', env: { ...process.env, ...env } });
}

export async function dbPushAndSeed(root: string, opts: { reset: boolean; seed: boolean; acceptDataLoss?: boolean }): Promise<void> {
  console.log('\n  db: prisma generate …');
  await inApi(root, ['prisma', 'generate']);
  // Never destructive by default: a plain push only adds/changes structure.
  // --reset-db (user-requested) wipes the dev database; Prisma itself also
  // refuses that from an AI agent without the user's explicit consent.
  console.log(`  db: prisma db push${opts.reset ? ' --force-reset' : ''} …`);
  await inApi(root, ['prisma', 'db', 'push', ...(opts.reset ? ['--force-reset'] : []), ...(opts.acceptDataLoss ? ['--accept-data-loss'] : [])]);
  if (opts.seed) {
    console.log('  db: seed …');
    await execa('npx', ['tsx', 'prisma/seed.ts'], { cwd: join(root, 'api'), stdio: 'inherit' });
  }
}

/** Chassis routes an app replaces: the module frame, the console login, the root redirect. */
const CHASSIS_ROUTES = ['web/src/app/(app)', 'web/src/app/(auth)', 'web/src/app/page.tsx', 'web/src/app/layout.tsx'];

export async function runAppCreate(app: string, opts: AppOpts = {}): Promise<number> {
  const plan = planApp(app, { specDir: opts.spec });
  if (!report(plan) || !('model' in plan)) {
    console.error('\n✗ fix the spec first (bun run app:check ' + app + ')');
    return 1;
  }
  const { model } = plan;
  const root = join(REPO, 'gen-projects', app);
  if (existsSync(root)) {
    if (!opts.replace) {
      console.error(`✗ ${root} already exists — use \`app:gen ${app}\` to regenerate, or --replace to rebuild it from scratch.`);
      return 1;
    }
    console.log(`  replace: removing gen-projects/${app} (generated project)`);
    rmSync(root, { recursive: true, force: true });
  }
  const shell = await createProjectShell(app, {
    webPort: opts.webPort ?? model.webPort,
    apiPort: opts.apiPort ?? model.apiPort,
    extraApiEnv: { APP_TIMER_INTERVAL_MS: '30000' },
  });
  if (typeof shell === 'number') return shell;
  for (const rel of CHASSIS_ROUTES) rmSync(join(root, rel), { recursive: true, force: true });

  const result = writeOutputs(plan.files, { root, moduleName: app, force: true });
  printGenResult(app, false, result);
  const pins = applyPins(plan.pins, { apps: root });
  for (const c of pins.changes) console.log(`  pin:    ${c}`);

  await dbPushAndSeed(root, { reset: false, seed: true });

  if (opts.scenarios !== false && model.seed.scenarios?.scenarios.length) {
    const { replayScenarios } = await import('../app/scenarios');
    const code = await replayScenarios(model, root);
    if (code !== 0) return code;
  }

  console.log(`\n✓ ${model.title} ready → gen-projects/${app}`);
  console.log(`  run:  bun --cwd gen-projects/${app} dev`);
  console.log(`  web:  http://localhost:${opts.webPort ?? model.webPort}`);
  console.log(`  api:  http://localhost:${opts.apiPort ?? model.apiPort}/apis/v1/docs`);
  for (const a of model.frontend.auth.demoAccounts ?? []) console.log(`  login ${a.label.padEnd(18)} ${a.email} / ${a.password}`);
  return 0;
}

export async function runAppGen(app: string, opts: AppOpts = {}): Promise<number> {
  const plan = planApp(app, { specDir: opts.spec });
  if (!report(plan) || !('model' in plan)) return 1;
  const root = join(REPO, 'gen-projects', app);
  if (!existsSync(root)) {
    console.error(`✗ gen-projects/${app} doesn't exist — run \`bun run app:create ${app}\` first.`);
    return 1;
  }
  const result = writeOutputs(plan.files, { root, moduleName: app, check: opts.check, force: opts.force });
  printGenResult(app, !!opts.check, result);
  if (opts.check) return 0;
  const pins = applyPins(plan.pins, { apps: root });
  for (const c of pins.changes) console.log(`  pin:    ${c}`);
  await dbPushAndSeed(root, { reset: !!opts.resetDb, seed: !!opts.seed || !!opts.resetDb, acceptDataLoss: !!opts.acceptDataLoss });
  // Scenarios are marker-guarded, so asking again on the same database is a no-op.
  if ((opts.seed || opts.resetDb) && opts.scenarios !== false && plan.model.seed.scenarios?.scenarios.length) {
    const { replayScenarios } = await import('../app/scenarios');
    const code = await replayScenarios(plan.model, root);
    if (code !== 0) return code;
  }
  console.log('  → restart the dev servers to pick up the changes.');
  return 0;
}

export async function runAppTest(app: string, opts: AppOpts = {}): Promise<number> {
  const plan = planApp(app, { specDir: opts.spec });
  if (!('model' in plan)) {
    report(plan);
    return 1;
  }
  const { runApiSuite } = await import('../app/test-runner');
  return runApiSuite(plan.model, join(REPO, 'gen-projects', app), { only: opts.only });
}

export function runAppSchemas(): number {
  const dir = join(REPO, 'tools', 'modctl', 'schema', 'app');
  mkdirSync(dir, { recursive: true });
  const write = (name: string, schema: z.ZodType) => {
    const json = z.toJSONSchema(schema, { unrepresentable: 'any', cycles: 'ref', reused: 'inline' });
    writeFileSync(join(dir, name), `${JSON.stringify(json, null, 2)}\n`);
    console.log(`  wrote tools/modctl/schema/app/${name}`);
  };
  write('manifest.v2.schema.json', ManifestSchema);
  write('workflow.v2.schema.json', WorkflowFileSchema);
  write('seed.v2.schema.json', z.union([SeedUsersSchema, SeedScenariosSchema, SeedCatalogSchema]));
  void readFileSync;
  return 0;
}
