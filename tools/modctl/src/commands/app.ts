/**
 * App mode — generate a whole application from a spec folder:
 *
 *   specs/<app>/<app>.manifest.json      (app + backend + frontend)
 *   specs/<app>/workflows/*.workflow.json (behaviour)
 *   specs/<app>/seed/*.json               (optional demo data)
 *
 *   modctl app:check  <app>                 validate everything, write nothing
 *                     [--scope=data]          only app + backend + workflows + seed (no frontend yet)
 *   modctl app:create <app> [--replace]     new project gen-projects/<app>, DB, seed, scenarios
 *                     [--replace --keep-data] the project's code made again around its own database and settings (see KEPT)
 *   modctl app:gen    <app> [--check]       regenerate into the existing project (+ db push)
 *                     [--no-db]               code + prisma generate only; the database is left alone
 *                     [--keep-chassis]        skip pruning unused base-project files
 *                     [--seed]                + upsert seed data and replay scenarios (once per DB)
 *                     [--design-from=<other>] a preview in another app's design and theme (app:gen <app> restores its own)
 *   modctl app:data   <app>                 the data part only (API, schema, seed — no web): project created if
 *                                           missing, schema pushed to its DB, demo data loaded. Removes nothing
 *                                           (a built app keeps its pages) and never resets the DB. The Spec stage
 *                                           runs it, so demo data is proven in the database before any build.
 *   modctl app:test   <app> [--only=T07]    API scenario suite against an isolated test DB
 *   modctl app:autoseed <app> [--volume=small|medium|large] [--people=<file>] [--names=<file>] [--admin=no]
 *                                           demo data from the data model (no AI, deterministic);
 *                                           names and titles from seed/names.json when there is one
 *   modctl app:schemas                      (re)write the JSON Schemas for editors
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { execa } from 'execa';
import { z } from 'zod';
import { REPO } from '../manifests';
import { applyPins } from '../codemod';
import { pruneStaleUserPins } from '../app/user-pins';
import { reconcileIdentities } from '../codemod/prisma';
import type { ModulePins } from '../types';
import { writeOutputs } from '../gen/writer';
import { appOwner } from '../app/owner';
import { autoseed, type SeedNames, type Volume } from '../app/autoseed';
import { loadApp, type AppModel } from '../app/model';
import { planApp, type AppPlan } from '../app/pipeline';
import { appFonts } from '../app/emit/web';
import { copyFonts, prepareFonts, storedFonts } from '../app/font-files';
import { pointAtOwnClient } from '../app/prisma-client';
import { adaptFiles, adaptOwnSchemaFiles, chooseDb, projectDb, type AppDb } from '../app/dialect';
import { applyPgliteSchema } from '../app/pglite-db';
import { applySetupAdmin } from '../app/setup-admin';
import { applyBaseFixes } from '../app/base-fixes';
import { isPristineChassis, pruneChassis, type PruneResult } from '../app/prune';
import { ManifestSchema, SeedCatalogSchema, SeedScenariosSchema, SeedUsersSchema, WorkflowFileSchema } from '../app/schema';
import { TEXTS, textDoc } from '../app/text';
import { withElementsReference } from '../app/views/elements-doc';
import { apiEngines, apiPackages, webEngines, webPackages } from '../app/engines';
import { createProjectShell, ensureApiPackages, ensureEnginePackages, ensureWebConfig, ensureWebPackages } from './project';
import { printGenResult } from './gen';
import { localBin } from '../app/local-bin';

export interface AppOpts {
  spec?: string;
  /** With `replace`: the project's database and settings are kept as they are, and only its code is made again. */
  keepData?: boolean;
  force?: boolean;
  check?: boolean;
  replace?: boolean;
  resetDb?: boolean;
  acceptDataLoss?: boolean;
  seed?: boolean;
  scenarios?: boolean;
  keepChassis?: boolean;
  webPort?: number;
  apiPort?: number;
  json?: boolean;
  only?: string;
  designFrom?: string;
  /** app:check only: `data` checks app + backend + workflows + seed, before a frontend exists. */
  scope?: 'all' | 'data';
  /** app:test only: a throwaway database made for this run and dropped after it. */
  fresh?: boolean;
  /** app:test only: write the results here as JSON. */
  out?: string;
  /** app:test only: play the main journeys through the real screens at this web address. */
  browser?: string;
  headed?: boolean;
  /** app:check only: the behaviour lints stop the build instead of warning (Studio's builds). */
  strictBehaviour?: boolean;
  /** app:gen only: write the code and run `prisma generate`, but leave the app's database alone (no push, no seed). */
  noDb?: boolean;
  /** app:create / app:data on a new project: `pglite` makes a file-database app (app/dialect.ts); later runs keep the project's own. */
  db?: string;
}

function report(plan: { diagnostics: AppPlan['diagnostics'] }, json?: boolean, building = false): boolean {
  const d = plan.diagnostics;
  if (json) console.log(JSON.stringify({ errors: d.errors, warnings: d.warnings }, null, 2));
  else if (d.items.length) console.log(d.format());
  // a mistake in the tests (acceptance.json) is for `app:check` and `app:test` to refuse: it says nothing about the app, so it never stops a build
  return building ? d.errors.every((e) => e.where.startsWith('acceptance.json')) : d.ok;
}

export async function runAppCheck(app: string, opts: AppOpts = {}): Promise<number> {
  const plan = planApp(app, { specDir: opts.spec, scope: opts.scope, strictBehaviour: opts.strictBehaviour });
  const ok = report(plan, opts.json);
  if (!('model' in plan)) return 1;
  if (!opts.json) {
    const m = plan.model;
    const pages = opts.scope === 'data' ? 'data only' : `${m.frontend.pages.length} pages`;
    console.log(
      `\n${ok ? '✓' : '✗'} ${m.title}: ${m.entities.length} entities · ${m.workflows.length} workflows · ${m.procedures.length} procedures` +
        `${m.checkout ? ' · checkout' : ''}${m.stay ? ' · stays' : ''}${m.registrations.length > 1 ? ` · ${m.registrations.length} registrations` : m.registration ? ' · registration' : ''} · ${pages} · ${plan.files.length} files` +
        ` — ${plan.diagnostics.errors.length} error(s), ${plan.diagnostics.warnings.length} warning(s)`,
    );
  }
  return ok ? 0 : 1;
}

/**
 * app:autoseed — writes seed/users.json and seed/catalog.json from the data model (no AI, same
 * output every time). Reads the model without the current seed, which a schema change may have
 * made stale. `--people` is a JSON file of { role, name } for the demo users' names. The words people read (names,
 * titles) come from seed/names.json when the spec has one (entity → field → values; `--names` reads another file).
 */
export async function runAppAutoseed(app: string, opts: AppOpts & { volume?: Volume; people?: string; names?: string; admin?: boolean } = {}): Promise<number> {
  const { model, diagnostics } = loadApp(app, { specDir: opts.spec, scope: 'data', seed: false });
  if (!model) {
    report({ diagnostics }, opts.json);
    return 1;
  }
  const people = opts.people ? (JSON.parse(readFileSync(opts.people, 'utf8')) as { role: string; name: string }[]) : undefined;
  const dir = join(model.specDir, 'seed');
  const namesFile = opts.names ?? join(dir, 'names.json');
  const names = existsSync(namesFile) ? (JSON.parse(readFileSync(namesFile, 'utf8')) as SeedNames) : undefined;
  const out = autoseed(model, { volume: opts.volume, people, names, ...(opts.admin === false ? { admin: false } : {}) });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'users.json'), `${JSON.stringify({ users: out.users }, null, 2)}\n`);
  writeFileSync(join(dir, 'catalog.json'), `${JSON.stringify(out.catalog, null, 2)}\n`);
  const rows = Object.values(out.counts).reduce((a, b) => a + b, 0);
  if (opts.json) {
    const demo = out.users.filter((u, i, all) => all.findIndex((x) => x.role === u.role) === i);
    console.log(JSON.stringify({ counts: out.counts, rows, users: out.users.length, demo, skipped: out.skipped, nameable: out.nameable }));
  } else {
    console.log(`✓ ${model.title}: ${out.users.length} users · ${rows} rows in ${Object.keys(out.counts).length} entities → ${relative(process.cwd(), dir) || dir}`);
    for (const [e, why] of Object.entries(out.skipped)) console.log(`  ! ${e} not seeded: ${why}`);
  }
  return 0;
}

/**
 * The app's pins into its base project. First the `User` back-relations are brought in line with the current model
 * (S6): a renamed or dropped inverse must not leave a stale line that breaks `prisma generate`.
 */
function applyAppPins(root: string, pins: ModulePins): ReturnType<typeof applyPins> {
  const file = join(root, 'api', 'prisma', 'schema', 'auth.prisma');
  if (pins.identity?.length && existsSync(file)) {
    const before = readFileSync(file, 'utf8');
    const after = reconcileIdentities(before, 'User', pins.identity);
    if (after !== before) {
      writeFileSync(file, after);
      console.log('  pin:    User back-relations brought in line with the model');
    }
  }
  return applyPins(pins, { apps: root });
}

async function inApi(root: string, args: string[], env: Record<string, string> = {}) {
  // the project's own copy of the tool, not npx (about 8 s of start-up saved per call)
  const run = localBin(join(root, 'api'), args[0], args.slice(1));
  await execa(run.cmd, run.args, { cwd: join(root, 'api'), stdio: 'inherit', env: { ...process.env, ...env } });
}

/** The app's Prisma schema as one hash (every file in api/prisma/schema), or null when there is none. */
function schemaHash(root: string): string | null {
  const dir = join(root, 'api', 'prisma', 'schema');
  if (!existsSync(dir)) return null;
  const h = createHash('sha256');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.prisma')).sort()) h.update(f).update('\0').update(readFileSync(join(dir, f)));
  return h.digest('hex');
}
const schemaStamp = (root: string) => join(root, 'api', 'prisma', '.schema-hash');

/**
 * A plain index of a Prisma schema (`@@index([...])` on a line of its own), and the generator's stamp of a file's contents (`// codecraft:sha …`,
 * which moves with any change to it): neither changes the client made from the schema, only the copy of its text the client carries.
 */
const PLAIN_INDEX = /^[ \t]*(?:@@index\([^\n]*\)|\/\/ codecraft:sha [0-9a-f]+)[ \t]*\r?\n/gm;

/**
 * What the app's Prisma client is made from, as one hash: the schema less its plain indexes (an index changes only the copy of the schema text the
 * client carries), and the version of Prisma that makes it. A schema whose only change is an index (a list's sort, a record's date: the build's
 * site map adds them) is pushed and its client left as it is, so a running API isn't started again for it.
 */
function clientHash(root: string): string | null {
  const dir = join(root, 'api', 'prisma', 'schema');
  if (!existsSync(dir)) return null;
  const h = createHash('sha256');
  try {
    h.update(String((JSON.parse(readFileSync(join(root, 'api', 'node_modules', 'prisma', 'package.json'), 'utf8')) as { version?: string }).version)).update('\0');
  } catch { /* (a hoisted Prisma: the schema alone) */ }
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.prisma')).sort()) h.update(f).update('\0').update(readFileSync(join(dir, f), 'utf8').replace(PLAIN_INDEX, ''));
  return h.digest('hex');
}
const clientStamp = (root: string) => join(root, 'api', 'prisma', '.client-hash');
const stamped = (file: string, hash: string | null) => !!hash && existsSync(file) && readFileSync(file, 'utf8').trim() === hash;
const hasClient = (root: string) => existsSync(join(root, 'api', 'src', 'generated', 'prisma'));

/** The app's Prisma client made again (`prisma generate`), and stamped with what it was made from. */
async function generateClient(root: string): Promise<void> {
  const client = clientHash(root);
  await inApi(root, ['prisma', 'generate']);
  if (client) writeFileSync(clientStamp(root), `${client}\n`);
}

/**
 * The client first, when the schema about to be written changes it (a model, a field, a role: not just an index): the app's generated schema files
 * and its pins go in, and its client is made again, before the API's own sources are written. A running API (a preview, a build's live app) then
 * starts again once, on sources that have their client, instead of on the new sources with the old client and again when the client lands.
 */
async function clientFirst(root: string, app: string, plan: AppPlan): Promise<boolean> {
  const schema = plan.files.filter((f) => /^api\/prisma\/schema\/[^/]+\.prisma$/.test(f.path));
  if (!schema.length || !hasClient(root)) return false;
  const before = clientHash(root);
  writeOutputs(schema, { root, moduleName: app, owner: appOwner(app), partial: true, adopt: (rel) => isPristineChassis(root, rel) });
  pruneStaleUserPins(root, plan.pins);
  applyAppPins(root, plan.pins);
  const now = clientHash(root);
  if (now === before && stamped(clientStamp(root), now)) return false;
  console.log('\n  db: the schema changes the client: prisma generate before the API\'s sources …');
  const t0 = Date.now();
  await generateClient(root);
  console.log(`  db: generated in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return true;
}

export async function dbPushAndSeed(root: string, opts: { reset: boolean; seed: boolean; acceptDataLoss?: boolean }): Promise<void> {
  // the schema is the one last generated and pushed here, and its client is on disk: nothing for Prisma to do (a
  // regenerate that only changed pages — every live round of a build, its end, a Preview change — saves ~15 s)
  const hash = schemaHash(root);
  const quiet = !opts.reset && !opts.seed && !opts.acceptDataLoss;
  if (quiet && hash && hasClient(root) && stamped(schemaStamp(root), hash)) {
    console.log('\n  db: schema unchanged — prisma generate and db push skipped');
    return;
  }
  // the client as it is when what it is made from is unchanged (only an index changed, or the client was made first: clientFirst)
  const keepClient = hasClient(root) && stamped(clientStamp(root), clientHash(root));
  // Prisma 7's push no longer generates, so the two don't depend on each other: run them side by side
  // (the seed below still waits for both).
  // Never destructive by default: a plain push only adds/changes structure.
  if (projectDb(root) === 'pglite') {
    // a file database: no server to push to — Prisma writes the SQL, PGlite applies it to api/pgdata (app/pglite-db.ts)
    console.log(`\n  db: ${keepClient ? 'the client is up to date · ' : 'prisma generate · '}pglite schema${opts.reset ? ' (reset)' : ''} …`);
    await Promise.all([keepClient ? Promise.resolve() : generateClient(root), applyPgliteSchema(root, { reset: opts.reset, acceptDataLoss: opts.acceptDataLoss })]);
    if (hash) writeFileSync(schemaStamp(root), hash);
    if (opts.seed) {
      console.log('  db: seed …');
      const seed = localBin(join(root, 'api'), 'tsx', ['prisma/seed.ts']);
      await execa(seed.cmd, seed.args, { cwd: join(root, 'api'), stdio: 'inherit' });
    }
    return;
  }
  // --reset-db (user-requested) wipes the dev database; Prisma itself also
  // refuses that from an AI agent without the user's explicit consent.
  console.log(`\n  db: ${keepClient ? 'the client is up to date (an index changes only the database) · ' : 'prisma generate · '}prisma db push${opts.reset ? ' --force-reset' : ''} …`);
  const t0 = Date.now();
  const took = (p: Promise<unknown>) => p.then(() => ((Date.now() - t0) / 1000).toFixed(1));
  const [gen, push] = await Promise.all([
    keepClient ? Promise.resolve(null) : took(generateClient(root)),
    took(inApi(root, ['prisma', 'db', 'push', ...(opts.reset ? ['--force-reset'] : []), ...(opts.acceptDataLoss ? ['--accept-data-loss'] : [])])),
  ]);
  console.log(`  db: ${gen === null ? '' : `generated in ${gen} s, `}pushed in ${push} s`);
  // generated and pushed: the next run with this schema can skip both
  if (hash) writeFileSync(schemaStamp(root), `${hash}\n`);
  if (opts.seed) {
    console.log('  db: seed …');
    const seed = localBin(join(root, 'api'), 'tsx', ['prisma/seed.ts']);
    await execa(seed.cmd, seed.args, { cwd: join(root, 'api'), stdio: 'inherit' });
  }
}

/** The base files now importing the app's own Prisma client; a file still on the shared client fails the run. */
function ownPrismaClient(root: string, check: boolean, model?: AppModel): boolean {
  // no starter accounts in a generated app: a setup administrator only when the app seeds none (setup-admin.ts)
  if (model && applySetupAdmin(root, !model.seed.users?.users.some((u) => u.role === 'ADMIN'), { check })) console.log(`  seed:   ${check ? 'would drop' : 'dropped'} the starter accounts (admin@codecraft.dev, sam@codecraft.dev)`);
  for (const w of applyBaseFixes(root, { check })) console.log(`  base:   ${check ? 'would fix' : 'fixed'}: ${w}`);
  const r = pointAtOwnClient(root, { check });
  if (r.rewritten.length) console.log(`  prisma: ${check ? 'would point' : 'pointed'} ${r.rewritten.length} base file(s) at the app's own client (src/prisma/client.ts)`);
  for (const f of r.left) console.error(`  ✗ ${f} still imports the shared '@prisma/client'`);
  return r.left.length === 0;
}

/**
 * How long each step of a run took, said as one line at its end (`  time: plan 1.2 s · write 0.4 s · …`, steps under 50 ms left out):
 * Studio's builder reads it from a live round's app:gen, whose first run decides how soon the app answers.
 */
function laps() {
  const steps: [string, number][] = [];
  let at = Date.now();
  const t0 = at;
  return {
    lap(name: string) {
      const now = Date.now();
      steps.push([name, now - at]);
      at = now;
    },
    say() {
      const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
      console.log(`  time:    ${[...steps.filter(([, ms]) => ms >= 50).map(([n, ms]) => `${n} ${s(ms)}`), `all ${s(Date.now() - t0)}`].join(' · ')}`);
    },
  };
}

/** One line per prune run; the paths kept because they changed since the copy are listed. */
function printPruneResult(r: PruneResult, check: boolean): void {
  if (!r.pruned.length && !r.restored.length && !r.kept.length && !r.warnings.length) return;
  console.log(`  chassis: ${check ? 'would prune' : 'pruned'} ${r.pruned.length} unused base-project file(s) · restored ${r.restored.length} · kept ${r.kept.length}`);
  for (const k of r.kept) console.log(`    kept (changed since the copy): ${k}`);
  for (const w of r.warnings) console.log(`    ! ${w}`);
}

/**
 * What a project keeps when its code is made again (`app:create --replace --keep-data`): its file database and that database's
 * schema stamp, and its settings (ports, the sign-in secrets: new ones would sign everyone out). Studio packs an idle app down
 * to these (studio/api/src/studio/app-storage.ts) and has it made again when it is opened.
 */
export const KEPT = ['api/pgdata', 'api/pgdata.schema', 'api/.env', 'web/.env.local'] as const;

export async function runAppCreate(app: string, opts: AppOpts = {}): Promise<number> {
  const plan = planApp(app, { specDir: opts.spec });
  if (!report(plan, false, true) || !('model' in plan)) {
    console.error('\n✗ fix the spec first (bun run app:check ' + app + ')');
    return 1;
  }
  const { model } = plan;
  const root = join(REPO, 'gen-projects', app);
  // what is kept waits beside the project while its folder is made again (found there too after a run that stopped half way)
  const aside = join(REPO, 'gen-projects', `.${app}.kept`);
  if (opts.keepData) {
    for (const k of KEPT) {
      const from = join(root, k), to = join(aside, k);
      if (!existsSync(from)) continue;
      if (existsSync(to)) {
        console.error(`✗ ${k} is both in gen-projects/${app} and in gen-projects/.${app}.kept (an earlier run stopped half way): nothing was touched. Keep the one that is right, remove the other.`);
        return 1;
      }
      mkdirSync(dirname(to), { recursive: true });
      renameSync(from, to);
    }
  }
  if (existsSync(root)) {
    if (!opts.replace) {
      console.error(`✗ ${root} already exists — use \`app:gen ${app}\` to regenerate, or --replace to rebuild it from scratch.`);
      return 1;
    }
    console.log(`  replace: removing gen-projects/${app} (generated project${opts.keepData ? '; its database and settings are kept' : ''})`);
    rmSync(root, { recursive: true, force: true });
  }
  const keptEnv = join(aside, 'api', '.env');
  const keptPglite = opts.keepData && existsSync(keptEnv) && /^DATABASE_URL=["']?pglite:/m.test(readFileSync(keptEnv, 'utf8'));
  const db: AppDb = keptPglite ? 'pglite' : chooseDb(root, opts.db);
  const shell = await createProjectShell(app, {
    webPort: opts.webPort ?? model.webPort,
    apiPort: opts.apiPort ?? model.apiPort,
    extraApiEnv: { APP_TIMER_INTERVAL_MS: '30000', APP_WEB_URL: `http://localhost:${model.webPort}`, ...(model.dispatch?.simulate ? { APP_DISPATCH_SIM: 'on' } : {}) },
    db,
  });
  if (typeof shell === 'number') return shell;

  const result = writeOutputs(adaptFiles(plan.files, db), { root, moduleName: app, force: true, owner: appOwner(app) });
  printGenResult(app, false, result);
  // The base project's own screens and every base file the app never imports go (see app/prune.ts).
  if (!opts.keepChassis) printPruneResult(pruneChassis(root, plan.files, { fresh: true }), false);
  for (const f of pruneStaleUserPins(root, plan.pins)) console.log(`  pin:    identity - User.${f} (stale)`);
  // the packages the app's kit engines and platform features need (an editor, spreadsheets …), as app:gen adds them
  await ensureWebPackages(root);
  ensureWebConfig(root);
  await ensureApiPackages(root, apiPackages(apiEngines(plan.model)));
  await ensureEnginePackages(root, webPackages(webEngines(plan.model)));
  const pins = applyAppPins(root, plan.pins);
  for (const c of pins.changes) console.log(`  pin:    ${c}`);
  for (const f of adaptOwnSchemaFiles(root, db)) console.log(`  db:     ${f} made Postgres`);
  if (!ownPrismaClient(root, false, plan.model)) return 1;

  // the project's own database and settings go back where they were, over the new project's
  let hadData = false;
  if (opts.keepData && existsSync(aside)) {
    for (const k of KEPT) {
      const from = join(aside, k), to = join(root, k);
      if (!existsSync(from)) continue;
      rmSync(to, { recursive: true, force: true });
      mkdirSync(dirname(to), { recursive: true });
      renameSync(from, to);
      if (k === 'api/pgdata') hadData = true;
    }
    rmSync(aside, { recursive: true, force: true });
    console.log(`  kept:    ${hadData ? 'its database, as it was' : 'no database was there'}; its settings`);
  }

  // a kept database: its client is made, and its structure brought to the spec's without losing a row (the plain push only adds); never seeded again
  await dbPushAndSeed(root, { reset: false, seed: !hadData });

  if (!hadData && opts.scenarios !== false && model.seed.scenarios?.scenarios.length) {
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

/**
 * The data part of an app (platform, API, Prisma schema, seed — no web), for the Spec stage: the project is
 * created if it is missing, the schema pushed to its database and the demo users and catalog loaded, so the
 * demo data is proven in the database long before a build. Nothing is removed (an app that was built keeps
 * its pages) and the database is never reset. Scenarios replay with the build (`app:gen --seed`).
 */
export async function runAppData(app: string, opts: AppOpts = {}): Promise<number> {
  const clock = laps();
  const plan = planApp(app, { specDir: opts.spec, scope: 'data' });
  clock.lap('plan');
  if (!report(plan, false, true) || !('model' in plan)) {
    console.error(`\n✗ fix the spec first (bun run app:check ${app} --scope=data)`);
    return 1;
  }
  const { model } = plan;
  const root = join(REPO, 'gen-projects', app);
  const fresh = !existsSync(root);
  const db: AppDb = fresh ? chooseDb(root, opts.db) : projectDb(root);
  if (fresh) {
    const shell = await createProjectShell(app, { webPort: opts.webPort ?? model.webPort, apiPort: opts.apiPort ?? model.apiPort, extraApiEnv: { APP_TIMER_INTERVAL_MS: '30000', APP_WEB_URL: `http://localhost:${opts.webPort ?? model.webPort}`, ...(model.dispatch?.simulate ? { APP_DISPATCH_SIM: 'on' } : {}) }, db });
    if (typeof shell === 'number') return shell;
    clock.lap('project');
  }
  // the web's config as app:gen leaves it, from the start: a build starts the app on this project as soon as its data is in, and a config
  // changed under a running dev server restarts it (its first page compiled again, a minute on a busy machine)
  ensureWebConfig(root);
  plan.files = adaptFiles(plan.files, db);
  if (!fresh && (await clientFirst(root, app, plan))) clock.lap('client');
  const result = writeOutputs(plan.files, { root, moduleName: app, force: fresh || opts.force, owner: appOwner(app), partial: true, adopt: (rel) => isPristineChassis(root, rel) });
  printGenResult(app, false, result);
  clock.lap('write');
  for (const f of pruneStaleUserPins(root, plan.pins)) console.log(`  pin:    identity - User.${f} (stale)`);
  await ensureApiPackages(root, apiPackages(apiEngines(plan.model)));
  clock.lap('packages');
  const pins = applyAppPins(root, plan.pins);
  for (const c of pins.changes) console.log(`  pin:    ${c}`);
  for (const f of adaptOwnSchemaFiles(root, db)) console.log(`  db:     ${f} made Postgres`);
  clock.lap('pins');
  if (!ownPrismaClient(root, false, plan.model)) return 1;
  // --reset-db: a data model the rows already loaded can't take (Studio's Spec stage, as its user approved)
  await dbPushAndSeed(root, { reset: !!opts.resetDb, seed: true });
  clock.lap('db');
  clock.say();
  const rows = Object.values(model.seed.catalog ?? {}).reduce((n, r) => n + (Array.isArray(r) ? r.length : 0), 0);
  console.log(`\n✓ ${model.title}: the data model is in its database, with ${model.seed.users?.users.length ?? 0} people and ${rows} rows of demo data`);
  return 0;
}

export async function runAppGen(app: string, opts: AppOpts = {}): Promise<number> {
  const clock = laps();
  let plan = planApp(app, { specDir: opts.spec, designFrom: opts.designFrom });
  // its fonts downloaded once (font-files.ts), so the app serves them itself and its layout never asks Google while it compiles: planned again when they
  // have just arrived, as the layout is written from what is stored
  if ('model' in plan && !opts.check) {
    const { body, heading } = appFonts(plan.model);
    const stored = () => [body, heading].every((f) => !f || storedFonts(f.google));
    if (!stored()) {
      await prepareFonts([body, heading], (l) => console.log(`  ${l}`));
      if (stored()) plan = planApp(app, { specDir: opts.spec, designFrom: opts.designFrom });
    }
  }
  clock.lap('plan');
  if (opts.designFrom) console.log(`  design: ${opts.designFrom}'s design and theme, for a preview — \`app:gen ${app}\` puts ${app}'s own back`);
  if (!report(plan, false, true) || !('model' in plan)) return 1;
  const root = join(REPO, 'gen-projects', app);
  if (!existsSync(root)) {
    console.error(`✗ gen-projects/${app} doesn't exist — run \`bun run app:create ${app}\` first.`);
    return 1;
  }
  const appDb = projectDb(root);
  plan.files = adaptFiles(plan.files, appDb);
  if (!opts.check && !opts.noDb && (await clientFirst(root, app, plan))) clock.lap('client');
  const result = writeOutputs(plan.files, {
    root,
    moduleName: app,
    check: opts.check,
    force: opts.force,
    owner: appOwner(app),
    // an untouched base-project copy at a path the app now generates (e.g. not-found.tsx) is replaced
    adopt: (rel) => isPristineChassis(root, rel),
  });
  printGenResult(app, !!opts.check, result);
  if (!opts.check) for (const f of Object.values(appFonts(plan.model))) if (f && typeof f === 'object') copyFonts(f.google, join(root, 'web', 'src', 'app', 'fonts'), join(root, 'web', 'src', 'app'));
  clock.lap('write');
  // the unused base files go (pruneChassis): beside the database's push below, which needs nothing of the web (a first run spends 10 s on each,
  // on a busy machine); a check says what it would prune, and stops
  const prune = () => { if (!opts.keepChassis) printPruneResult(pruneChassis(root, plan.files, { check: opts.check, gone: result.removed }), !!opts.check); };
  if (opts.check) {
    prune();
    ownPrismaClient(root, true, plan.model);
    return 0;
  }
  await ensureWebPackages(root);
  ensureWebConfig(root);
  for (const f of pruneStaleUserPins(root, plan.pins)) console.log(`  pin:    identity - User.${f} (stale)`);
  await ensureApiPackages(root, apiPackages(apiEngines(plan.model)));
  await ensureEnginePackages(root, webPackages(webEngines(plan.model)));
  clock.lap('packages');
  const pins = applyAppPins(root, plan.pins);
  for (const c of pins.changes) console.log(`  pin:    ${c}`);
  for (const f of adaptOwnSchemaFiles(root, appDb)) console.log(`  db:     ${f} made Postgres`);
  clock.lap('pins');
  if (!ownPrismaClient(root, false, plan.model)) return 1;
  clock.lap('client');
  if (opts.noDb) {
    prune();
    clock.lap('prune');
    // the code and the Prisma client only: proof runs and regression sweeps use throwaway databases
    if (opts.resetDb || opts.seed) console.error('  ! --no-db: --reset-db and --seed are ignored');
    console.log('\n  db: prisma generate (--no-db: the database is left as it is) …');
    await generateClient(root);
    clock.lap('prisma');
    clock.say();
    console.log('  → restart the dev servers to pick up the changes.');
    return 0;
  }
  // (its Prisma runs in processes of its own: started, then the prune here, then waited for)
  const db = dbPushAndSeed(root, { reset: !!opts.resetDb, seed: !!opts.seed || !!opts.resetDb, acceptDataLoss: !!opts.acceptDataLoss });
  try {
    prune();
  } finally {
    clock.lap('prune');
    await db;
  }
  clock.lap('db');
  clock.say();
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
  // the data scope: the rules can be proven before a single page exists
  const plan = planApp(app, { specDir: opts.spec, scope: opts.scope });
  if (!('model' in plan)) {
    report(plan);
    return 1;
  }
  const { runApiSuite } = await import('../app/test-runner');
  return runApiSuite(plan.model, join(REPO, 'gen-projects', app), { only: opts.only, fresh: opts.fresh, out: opts.out, browser: opts.browser, headed: opts.headed });
}

/** Put a spec's JSON files in the house format (compact: what fits in 120 columns stays on one line). */
export async function runAppFmt(app: string, opts: AppOpts = {}): Promise<number> {
  const { formatSpec } = await import('../app/fmt');
  const dir = opts.spec ?? join(REPO, 'specs', app);
  if (!existsSync(dir)) {
    console.error(`no spec folder at ${dir}`);
    return 1;
  }
  const changed = formatSpec(dir, !!opts.check);
  for (const c of changed) console.log(`  ${opts.check ? 'would rewrite' : 'rewrote'} ${c.file.slice(REPO.length + 1)}  ${(c.before / 1024).toFixed(1)}K → ${(c.after / 1024).toFixed(1)}K`);
  console.log(changed.length ? `${opts.check ? '✗' : '✓'} ${app}: ${changed.length} file(s) ${opts.check ? 'not in the house format' : 'formatted'}` : `✓ ${app}: every spec file is in the house format`);
  return opts.check && changed.length ? 1 : 0;
}

export function runAppSchemas(): number {
  const dir = join(REPO, 'tools', 'modctl', 'schema', 'app');
  mkdirSync(dir, { recursive: true });
  const write = (name: string, schema: z.ZodType, edit?: (json: any) => void) => {
    const json = z.toJSONSchema(schema, { unrepresentable: 'any', cycles: 'ref', reused: 'inline' });
    edit?.(json);
    writeFileSync(join(dir, name), `${JSON.stringify(json, null, 2)}\n`);
    console.log(`  wrote tools/modctl/schema/app/${name}`);
  };
  // frontend.text: one property per key, so editors complete the keys and show each default
  write('manifest.v2.schema.json', ManifestSchema, (json) => {
    const text = json.properties?.frontend?.properties?.text;
    if (!text) throw new Error('app:schemas: frontend.text is missing from the manifest schema');
    const value = text.additionalProperties;
    text.properties = Object.fromEntries(
      Object.entries(TEXTS).map(([k, v]) => [k, { ...value, description: typeof v === 'string' ? `Default: ${v}` : `Default (by count): ${Object.entries(v).map(([f, s]) => `${f}: ${s}`).join(' · ')}` }]),
    );
    text.additionalProperties = false;
  });
  writeFileSync(join(REPO, 'docs', 'app-spec', 'TEXT.md'), `${textDoc()}\n`);
  console.log('  wrote docs/app-spec/TEXT.md');
  // the element catalog's reference, from the widget table (the guide above it is hand-written and kept)
  const elementsMd = join(REPO, 'docs', 'app-spec', 'ELEMENTS.md');
  writeFileSync(elementsMd, withElementsReference(existsSync(elementsMd) ? readFileSync(elementsMd, 'utf8') : '# Kit elements\n'));
  console.log('  wrote docs/app-spec/ELEMENTS.md (reference)');
  write('workflow.v2.schema.json', WorkflowFileSchema);
  write('seed.v2.schema.json', z.union([SeedUsersSchema, SeedScenariosSchema, SeedCatalogSchema]));
  void readFileSync;
  return 0;
}
