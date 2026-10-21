/**
 * Tier 1 — one probe through the REAL generator stages, outside the repo.
 *
 * Mirrors `module:gen` exactly (commands/gen.ts `runGen` + gen/gen.ts
 * `generate`): validateDef → validateWorkflows → emitPrisma/emitApi/emitWeb/
 * emitScaffolds → dedup → ensureShared → writeOutputs → applyPins. The only
 * difference is the INPUT: the def/doc/defaults come from a probe object instead
 * of `template/modules/<name>.*` (generate() can only load by name — see
 * calibrate.ts, which proves the two produce byte-identical trees).
 *
 * Then the oracles: prisma validate → generate (into a per-clone client, so the
 * repo's shared hoisted client is never touched) → db push into a scratch
 * `edge_t1_w<n>_db` → real `tsc --noEmit` for api, seed and web.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { collectDefWarnings, validateDef, type EmitFile, type ModuleDef } from '../../../src/gen/def';
import { emitApi } from '../../../src/gen/emit/api';
import { emitPrisma } from '../../../src/gen/emit/prisma';
import { emitScaffolds } from '../../../src/gen/emit/scaffold';
import { emitWeb } from '../../../src/gen/emit/web';
import { defToManifest } from '../../../src/gen/manifest';
import {
  machineWrittenFormFields,
  normalizePresentation,
  normalizeScopes,
  normalizeWorkflows,
  validateWorkflows,
  type WorkflowDoc,
} from '../../../src/gen/workflow';
import { writeOutputs } from '../../../src/gen/writer';
import { ensureShared } from '../../../src/shared';
import { applyPins, revertPins } from '../../../src/codemod';
import { deleteFiles } from '../../../src/copy';
import { installedModules, resolveManifest } from '../../../src/manifests';
import { APPS, SCRATCH, dbUrl } from '../lib/env';
import { record } from '../lib/ledger';
import { resetDb } from '../lib/mysql';
import { run } from '../lib/proc';

export type T1Status = 'REJECTED' | 'CLEAN' | 'BROKEN' | 'CRASH' | 'HARNESS_ERROR';
export type Stage =
  | 'validate'
  | 'emit'
  | 'dedup'
  | 'write'
  | 'pins'
  | 'prisma-validate'
  | 'prisma-generate'
  | 'db-push'
  | 'tsc-api'
  | 'tsc-seed'
  | 'tsc-web'
  | 'routes';

export interface Diag {
  file: string;
  line: number;
  code: string;
  msg: string;
  zone: 'module' | 'pinned' | 'shared' | 'chassis';
}

export interface ProbeInput {
  id: string;
  def: ModuleDef;
  doc?: WorkflowDoc | null;
  defaults?: Map<string, string>;
}

export interface T1Result {
  id: string;
  module: string;
  status: T1Status;
  stage?: Stage;
  error?: string;
  warnings: string[];
  emit: { files: number; dupPaths: string[]; caseCollisions: string[]; chassisHits: string[] };
  writeWarned: string[];
  pinWarnings: string[];
  prisma: { validate?: string; generate?: string; push?: string };
  tsc: { api: Diag[]; seed: Diag[]; web: Diag[] };
  routeShadows: string[];
  rootCauseKey: string;
  ms: number;
}

const T1 = join(SCRATCH, 'edge-t1');
export const BASE = join(T1, '_base');

/** Copy a tree with APFS clones (fast, copy-on-write); symlinks stay links. */
async function cloneTree(from: string, to: string): Promise<void> {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(join(to, '..'), { recursive: true });
  const r = await run(['cp', '-Rc', from, to], { timeoutMs: 120_000 });
  if (r.code !== 0) throw new Error(`clone failed: ${r.out}`);
}

const TSCONFIG_EDGE = {
  extends: './tsconfig.json',
  compilerOptions: { noEmit: true, incremental: false, paths: { '@/*': ['src/*'], '@prisma/client': ['prisma/.client'] } },
};
const TSCONFIG_SEED_EDGE = {
  extends: './tsconfig.seed.json',
  compilerOptions: { noEmit: true, incremental: false, paths: { '@/*': ['src/*'], '@prisma/client': ['prisma/.client'] } },
};

/**
 * The chassis with every module stripped — exactly what `project:create`
 * produces before installing anything (project.ts steps 2–3), minus the
 * workspace/DB side effects. Built once and cached.
 */
export async function buildBase(rebuild = false): Promise<string> {
  const marker = join(BASE, '.base-ok');
  if (!rebuild && existsSync(marker)) return BASE;
  rmSync(BASE, { recursive: true, force: true });
  mkdirSync(BASE, { recursive: true });
  for (const side of ['api', 'web']) {
    const r = await run(
      [
        'rsync', '-a',
        // Anchored: the uploads DATA dir, not api/src/uploads (the module).
        '--exclude', 'node_modules', '--exclude', '.next', '--exclude', '/dist', '--exclude', '/uploads',
        '--exclude', '.env', '--exclude', '.env.local', '--exclude', '*.tsbuildinfo',
        `${join(APPS, side)}/`, `${join(BASE, side)}/`,
      ],
      { timeoutMs: 120_000 },
    );
    if (r.code !== 0) throw new Error(`rsync ${side} failed: ${r.out}`);
  }
  // Strip installed modules the same way project.ts does: pins first, files after.
  const strip = [];
  for (const mod of await installedModules(APPS)) strip.push(await resolveManifest(mod));
  for (const m of strip) revertPins(m.pins, { apps: BASE });
  for (const m of strip) deleteFiles(m.files, BASE);
  symlinkSync(join(APPS, 'api', 'node_modules'), join(BASE, 'api', 'node_modules'));
  symlinkSync(join(APPS, 'web', 'node_modules'), join(BASE, 'web', 'node_modules'));
  writeFileSync(join(BASE, 'api', 'tsconfig.edge.json'), JSON.stringify(TSCONFIG_EDGE, null, 2));
  writeFileSync(join(BASE, 'api', 'tsconfig.seed.edge.json'), JSON.stringify(TSCONFIG_SEED_EDGE, null, 2));
  // Per-clone Prisma client: never write the repo's shared hoisted client.
  const schemaPath = join(BASE, 'api', 'prisma', 'schema', 'schema.prisma');
  const schema = readFileSync(schemaPath, 'utf8');
  if (!schema.includes('output')) {
    writeFileSync(schemaPath, schema.replace(/provider = "prisma-client-js"/, 'provider = "prisma-client-js"\n  output   = "../.client"'));
  }
  writeFileSync(marker, new Date().toISOString());
  return BASE;
}

function customComponents(presentation: { views: { variants: { blocks: { type: string; component?: string }[] }[] }[] }): string[] {
  const seen = new Set<string>();
  for (const view of presentation.views) for (const v of view.variants) for (const b of v.blocks) if (b.type === 'custom' && b.component) seen.add(b.component);
  return [...seen];
}

function parseTsc(out: string, mod: string): Diag[] {
  const diags: Diag[] = [];
  for (const line of out.split('\n')) {
    const m = line.match(/^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/);
    if (!m) continue;
    const file = m[1];
    const zone: Diag['zone'] =
      file.includes(`/${mod}/`) || file.includes(`/${mod}.`) || file.includes(`seed-${mod}`) || file.includes(`(app)/${mod}`)
        ? 'module'
        : /app\.module\.ts$|modules\.registry\.ts$|prisma\/seed\.ts$/.test(file)
          ? 'pinned'
          : /components\/(form|data-table|views|charts|shop|ui|workflow|erd)\//.test(file)
            ? 'shared'
            : 'chassis';
    diags.push({ file, line: Number(m[2]), code: m[3], msg: m[4].slice(0, 300), zone });
  }
  return diags;
}

/** Same-method routes that can match the same URL, where a `:param` segment
 *  of a controller registered EARLIER swallows a literal of a later one. */
function routeShadows(files: EmitFile[], mod: string): string[] {
  const moduleFile = files.find((f) => f.path === `api/src/${mod}/${mod}.module.ts`);
  const order = moduleFile?.contents.match(/controllers:\s*\[([^\]]*)\]/)?.[1].split(',').map((s) => s.trim()).filter(Boolean) ?? [];
  type Route = { method: string; path: string[]; ctrl: string; rank: number };
  const routes: Route[] = [];
  for (const f of files.filter((x) => x.path.endsWith('.controller.ts'))) {
    const ctrl = f.contents.match(/export class (\w+)/)?.[1] ?? f.path;
    const base = f.contents.match(/@Controller\('([^']*)'\)/)?.[1] ?? '';
    const rank = order.indexOf(ctrl);
    for (const m of f.contents.matchAll(/@(Get|Post|Patch|Put|Delete)\((?:'([^']*)')?\)/g)) {
      const full = [base, m[2] ?? ''].filter(Boolean).join('/');
      routes.push({ method: m[1], path: full.split('/').filter(Boolean), ctrl, rank: rank < 0 ? 999 : rank });
    }
  }
  const out: string[] = [];
  for (const a of routes) {
    for (const b of routes) {
      if (a === b || a.method !== b.method || a.path.length !== b.path.length || a.rank >= b.rank) continue;
      let swallows = true;
      let differs = false;
      for (let i = 0; i < a.path.length; i++) {
        const x = a.path[i];
        const y = b.path[i];
        if (x === y) continue;
        if (x.startsWith(':')) { differs = true; continue; }
        swallows = false;
        break;
      }
      if (swallows && differs) out.push(`${a.method} /${a.path.join('/')} (${a.ctrl}) shadows /${b.path.join('/')} (${b.ctrl})`);
    }
  }
  return [...new Set(out)];
}

/** Drop Prisma's banner lines; keep the actual error block. */
function prismaError(out: string): string {
  const noise = /^(Loaded Prisma config|Prisma schema loaded|Datasource "|Environment variables loaded|\s*$|┌|│|└|Start by importing|Tip:|Update available)/;
  const lines = out.split('\n').filter((l) => !noise.test(l));
  // Lead with the actual diagnostics ("error: …"), then the rest for context.
  const errors = lines.filter((l) => /^\s*error\b|^Error:\s(?!Prisma schema validation)/i.test(l));
  return [...errors, '---', ...lines].join('\n').trim().slice(0, 3000);
}

function rootKey(stage: string, text: string): string {
  const norm = text
    .replace(/'[^']*'|"[^"]*"|`[^`]*`/g, 'Q')
    .replace(/\b\d+\b/g, 'N')
    .replace(/\b[A-Z][A-Za-z0-9]*\b/g, 'I')
    .slice(0, 120);
  return `${stage}:${norm}`;
}

export async function runProbe(
  input: ProbeInput,
  opts: { worker: number; push?: boolean; stopAfterWrite?: boolean; dir?: string } = { worker: 0 },
): Promise<T1Result> {
  const t0 = Date.now();
  const { def, doc = null } = input;
  const mod = String(def.name);
  const r: T1Result = {
    id: input.id,
    module: mod,
    status: 'CLEAN',
    warnings: [],
    emit: { files: 0, dupPaths: [], caseCollisions: [], chassisHits: [] },
    writeWarned: [],
    pinWarnings: [],
    prisma: {},
    tsc: { api: [], seed: [], web: [] },
    routeShadows: [],
    rootCauseKey: '',
    ms: 0,
  };
  const fail = (status: T1Status, stage: Stage, error: string) => {
    r.status = status;
    r.stage = stage;
    r.error = error.slice(0, 2000);
    r.rootCauseKey = rootKey(stage, error);
    r.ms = Date.now() - t0;
    return r;
  };

  // 1. Validation (what doctor/gen/install run before anything is written).
  try {
    validateDef(def);
    r.warnings.push(...collectDefWarnings(def).map((w) => `def: ${w}`));
    if (doc) r.warnings.push(...validateWorkflows(def, doc).map((w) => `workflow: ${w}`));
  } catch (e) {
    return fail('REJECTED', 'validate', (e as Error).message);
  }

  // 2. Emit.
  let files: EmitFile[];
  let presentation;
  let workflows;
  try {
    workflows = doc ? normalizeWorkflows(doc) : [];
    presentation = doc ? normalizePresentation(doc) : { ui: [], views: [] };
    const scopes = doc ? normalizeScopes(doc) : [];
    r.warnings.push(...machineWrittenFormFields(def, workflows).warnings.map((w) => `form: ${w}`));
    files = [
      emitPrisma(def, workflows),
      ...emitApi(def, workflows, scopes, presentation.storefront),
      ...emitWeb(def, workflows, presentation, scopes),
      ...emitScaffolds(def, workflows, input.defaults ?? new Map(), customComponents(presentation)),
    ];
  } catch (e) {
    return fail('CRASH', 'emit', `${(e as Error).message}\n${(e as Error).stack?.split('\n').slice(1, 4).join('\n') ?? ''}`);
  }

  // 3. Dedup exactly like generate(), recording what it would silently hide.
  const byPath = new Map<string, EmitFile>();
  const lower = new Map<string, string>();
  for (const file of files) {
    const prior = byPath.get(file.path);
    if (prior && prior.contents !== file.contents) r.emit.dupPaths.push(file.path);
    if (prior && !prior.owned && file.owned) {
      return fail('REJECTED', 'dedup', `defaults/${file.path} collides with a generated file`);
    }
    byPath.set(file.path, file);
    const lk = file.path.toLowerCase();
    const seen = lower.get(lk);
    if (seen && seen !== file.path) r.emit.caseCollisions.push(`${seen} <> ${file.path}`);
    lower.set(lk, file.path);
  }
  const deduped = [...byPath.values()];
  r.emit.files = deduped.length;

  // 4. Clone the stripped chassis, classify paths that hit existing files.
  const dir = opts.dir ?? join(T1, input.id);
  try {
    await cloneTree(BASE, dir);
  } catch (e) {
    return fail('HARNESS_ERROR', 'write', (e as Error).message);
  }
  for (const f of deduped) {
    const abs = join(dir, f.path);
    if (!f.owned && existsSync(abs) && !readFileSync(abs, 'utf8').startsWith('// GENERATED by codecraft')) {
      r.emit.chassisHits.push(f.path);
    }
  }

  // 5. Write exactly like runGen: shared libs → files → pins.
  try {
    const manifest = defToManifest(def, doc?.roles ?? [], doc?.views ?? [], !!doc?.storefront);
    await ensureShared(manifest.uses, { root: dir });
    const w = writeOutputs(deduped, { root: dir, moduleName: mod });
    r.writeWarned = w.warned;
    const pins = applyPins(manifest.pins, { apps: dir });
    r.pinWarnings = pins.warnings;
  } catch (e) {
    return fail('CRASH', 'write', (e as Error).message);
  }

  r.routeShadows = routeShadows(deduped, mod);
  if (opts.stopAfterWrite) {
    r.ms = Date.now() - t0;
    return r;
  }

  // 6. Prisma: validate → generate (per-clone client) → push (scratch DB).
  const api = join(dir, 'api');
  const db = `edge_t1_w${opts.worker}_db`;
  const env = { DATABASE_URL: dbUrl(db) };
  const pv = await run(['node_modules/.bin/prisma', 'validate'], { cwd: api, env, timeoutMs: 120_000 });
  if (pv.code !== 0) r.prisma.validate = prismaError(pv.out);
  if (!r.prisma.validate) {
    const pg = await run(['node_modules/.bin/prisma', 'generate'], { cwd: api, env, timeoutMs: 180_000 });
    if (pg.code !== 0) r.prisma.generate = prismaError(pg.out);
  }
  if (!r.prisma.validate && !r.prisma.generate && opts.push !== false) {
    record({ kind: 'db', name: db });
    await resetDb(db);
    const pp = await run(['node_modules/.bin/prisma', 'db', 'push'], { cwd: api, env, timeoutMs: 180_000 });
    if (pp.code !== 0) r.prisma.push = prismaError(pp.out);
  }

  // 7. TypeScript — the api check is only meaningful with a generated client.
  if (!r.prisma.validate && !r.prisma.generate) {
    const ta = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '-p', 'tsconfig.edge.json'], { cwd: api, timeoutMs: 300_000 });
    r.tsc.api = parseTsc(ta.out, mod);
    const ts = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '-p', 'tsconfig.seed.edge.json'], { cwd: api, timeoutMs: 300_000 });
    r.tsc.seed = parseTsc(ts.out, mod);
  }
  const tw = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '--incremental', 'false', '-p', 'tsconfig.json'], {
    cwd: join(dir, 'web'),
    timeoutMs: 300_000,
  });
  r.tsc.web = parseTsc(tw.out, mod);

  // 8. Classify (first failing oracle names the stage).
  const firstTsc = (k: 'api' | 'seed' | 'web') => r.tsc[k][0] && `${r.tsc[k][0].code} ${r.tsc[k][0].msg}`;
  const checks: [boolean, Stage, string][] = [
    [r.emit.dupPaths.length > 0, 'dedup', `duplicate emitted paths: ${r.emit.dupPaths.join(', ')}`],
    [r.emit.caseCollisions.length > 0, 'dedup', `case-insensitive path collisions: ${r.emit.caseCollisions.join(', ')}`],
    [r.emit.chassisHits.length > 0, 'write', `generated files target existing chassis files: ${r.emit.chassisHits.join(', ')}`],
    [!!r.prisma.validate, 'prisma-validate', r.prisma.validate ?? ''],
    [!!r.prisma.generate, 'prisma-generate', r.prisma.generate ?? ''],
    [!!r.prisma.push, 'db-push', r.prisma.push ?? ''],
    [r.tsc.api.length > 0, 'tsc-api', firstTsc('api') ?? ''],
    [r.tsc.seed.length > 0, 'tsc-seed', firstTsc('seed') ?? ''],
    [r.tsc.web.length > 0, 'tsc-web', firstTsc('web') ?? ''],
    [r.routeShadows.length > 0, 'routes', r.routeShadows.join('; ')],
  ];
  const hit = checks.find(([bad]) => bad);
  if (hit) {
    r.status = 'BROKEN';
    r.stage = hit[1];
    r.error = hit[2].slice(0, 2000);
    r.rootCauseKey = rootKey(hit[1], hit[2].replace(/^error: /i, '').split('\n').find((l) => /error|Error|TS\d/.test(l)) ?? hit[2]);
  }
  r.ms = Date.now() - t0;
  return r;
}

export function relPath(p: string): string {
  return relative(T1, p);
}
