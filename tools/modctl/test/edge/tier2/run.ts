/**
 * Tier 2 / Tier 3 — full depth through the REAL CLI, one app at a time.
 *
 *   bun tools/modctl/test/edge/tier2/run.ts --fixture=edgea            # a harness fixture
 *   bun tools/modctl/test/edge/tier2/run.ts --group=g1 --modules=a,b   # shipped catalog modules
 *   flags: --light (catalog browser pass)  --keep (leave project + DB)  --no-browser
 *          --smoke=a,b (smoke only these modules)  --reuse (existing project)
 *
 * doctor → project:create → tsc (api/seed/web) → dev (TZ=America/New_York) →
 * API smoke → browser smoke → archive → cleanup. Everything created is in the
 * ledger first; template/modules only holds fixture files during the CLI call.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDef } from '../../../src/gen/def';
import { loadWorkflows, type WorkflowDoc } from '../../../src/gen/workflow';
import { projectDbName } from '../../../src/db-name';
import type { ModuleDef } from '../../../src/gen/def';
import { apiSmoke, createPrincipals, makeSessions, parseRoutes, type Check } from '../api/smoke';
import { browserSmoke } from '../browser/smoke';
import { GEN_PROJECTS, OUT, REPO, TEMPLATE_MODULES } from '../lib/env';
import { loadFixture } from '../lib/fixtures';
import { record, sha, sweep } from '../lib/ledger';
import { portFree, run, startServer, waitForHttp } from '../lib/proc';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const fixture = arg('fixture');
const group = arg('group');
const light = process.argv.includes('--light');
const keep = process.argv.includes('--keep');
const noBrowser = process.argv.includes('--no-browser');
/** smoke-test only these modules (the project still gets every --modules entry) */
const smokeOnly = arg('smoke')?.split(',').filter(Boolean);
const WEB_PORT = 3600;
const API_PORT = 3601;

const name = fixture ?? group;
if (!name) throw new Error('need --fixture=<name> or --group=<name> --modules=a,b');
const proj = `edge-${name}`;
const db = projectDbName(proj); // as `modctl project` names it: `<proj>_db`, plus `_wt_<replica>` in a worktree replica
const root = join(GEN_PROJECTS, proj);
const out = join(OUT, 'tier2', name);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const log = (s: string) => { console.log(s); };
const result: Record<string, unknown> = { name, proj, startedAt: new Date().toISOString() };
const checks: Check[] = [];
// saved after every module, so a run that dies late keeps what it found
const saveChecks = () => writeFileSync(join(out, 'checks.json'), JSON.stringify(checks, null, 2));

const reuse = process.argv.includes('--reuse');
await sweep(['pgid', 'template']);
for (const p of [WEB_PORT, API_PORT]) if (!(await portFree(p))) throw new Error(`port ${p} is busy`);
if (existsSync(root) && !reuse) throw new Error(`${root} exists — run the cleanup first (or pass --reuse)`);

// ---- inputs ------------------------------------------------------------------------
let modules: string[];
const copied: string[] = [];
if (fixture && reuse) {
  modules = [fixture];
} else if (fixture) {
  const f = await loadFixture(fixture);
  modules = [fixture];
  const targets: [string, string][] = [[f.files.def, join(TEMPLATE_MODULES, `${fixture}.def.ts`)]];
  if (f.files.doc) targets.push([f.files.doc, join(TEMPLATE_MODULES, `${fixture}.workflow.json`)]);
  if (f.files.defaults) targets.push([f.files.defaults, join(TEMPLATE_MODULES, `${fixture}.defaults`)]);
  for (const [, to] of targets) if (existsSync(to)) throw new Error(`${to} already exists — refusing to overwrite`);
  for (const [from, to] of targets) {
    cpSync(from, to, { recursive: true });
    record({ kind: 'template', path: to, sha: existsSync(to) && !to.endsWith('.defaults') ? sha(to) : '' });
    copied.push(to);
  }
} else {
  modules = (arg('modules') ?? '').split(',').filter(Boolean);
}

const specs: { def: ModuleDef; doc: WorkflowDoc | null }[] = [];
let createOk = reuse;
try {
  for (const m of modules) {
    if (m === 'attendance' || m === 'chat') continue; // hand-written modules: no def
    if (fixture) {
      const f = await loadFixture(m);
      specs.push({ def: f.def, doc: f.doc });
    } else specs.push({ def: await loadDef(m), doc: loadWorkflows(m) });
  }
  if (reuse) throw new Error('__reuse__');
  // ---- doctor + project:create (real CLI) ---------------------------------------------
  const doctor: Record<string, string> = {};
  for (const m of modules) {
    const d = await run(['bun', 'run', 'module:doctor', m], { cwd: REPO, timeoutMs: 120_000 });
    doctor[m] = d.out.split('\n').filter((l) => /✗|!|shippable|OK|FAIL/.test(l)).join('\n');
  }
  result.doctor = doctor;
  record({ kind: 'project', path: root });
  record({ kind: 'db', name: db });
  log(`project:create ${proj} --modules=${modules.join(',')}`);
  const create = await run(['bun', 'run', 'project:create', proj, `--modules=${modules.join(',')}`, `--web-port=${WEB_PORT}`, `--api-port=${API_PORT}`], { cwd: REPO, timeoutMs: 900_000 });
  writeFileSync(join(out, 'create.log'), create.out);
  createOk = create.code === 0;
  result.create = { code: create.code, tail: create.out.split('\n').filter((l) => /✗|error|Error|warn|!|✓/.test(l)).slice(-25) };
  log(`  create: exit ${create.code}`);
} catch (e) {
  if ((e as Error).message !== '__reuse__') throw e;
  log(`reusing ${proj}`);
} finally {
  for (const p of copied) rmSync(p, { recursive: true, force: true });
  await sweep(['template']);
}

// ---- static: real tsc in the generated project ---------------------------------------------
if (existsSync(root)) {
  const tsc = async (side: string, cfg: string) => {
    const r = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '--incremental', 'false', '-p', cfg], { cwd: join(root, side), timeoutMs: 300_000 });
    const errs = r.out.split('\n').filter((l) => / error TS\d+/.test(l));
    writeFileSync(join(out, `tsc-${side}-${cfg.replace(/\W/g, '')}.log`), r.out);
    return errs;
  };
  const tscRes = { api: await tsc('api', 'tsconfig.json'), seed: await tsc('api', 'tsconfig.seed.json'), web: await tsc('web', 'tsconfig.json') };
  result.tsc = Object.fromEntries(Object.entries(tscRes).map(([k, v]) => [k, { count: v.length, first: v.slice(0, 8) }]));
  log(`  tsc: api ${tscRes.api.length}, seed ${tscRes.seed.length}, web ${tscRes.web.length}`);
  for (const [side, errs] of Object.entries(tscRes)) {
    if (errs.length) checks.push({ area: 'static', module: modules.join(','), name: `tsc ${side}`, expected: '0 errors', actual: `${errs.length} error(s): ${errs[0].slice(0, 200)}`, ok: false });
  }
}

// ---- runtime -------------------------------------------------------------------------------
const api = `http://localhost:${API_PORT}/apis/v1`;
const web = `http://localhost:${WEB_PORT}`;
const devLog = join(out, 'dev.log');
let server: ReturnType<typeof startServer> | undefined;
if (createOk) {
  server = startServer(['bun', '--cwd', root, 'dev'], { cwd: REPO, env: { TZ: 'America/New_York' }, logPath: devLog });
  record({ kind: 'pgid', pid: server.pid, cmd: `bun --cwd ${root} dev` });
  const apiUp = await waitForHttp(`${api}/health`, 300_000, (s) => s === 200);
  const webUp = apiUp && (await waitForHttp(`${web}/login`, 300_000, (s) => s < 400));
  result.boot = { api: apiUp, web: webUp };
  log(`  boot: api ${apiUp} web ${webUp}`);
  if (!apiUp || !webUp) checks.push({ area: 'boot', module: modules.join(','), name: 'dev server boots', expected: 'api + web up', actual: `api ${apiUp}, web ${webUp}`, ok: false });
  if (apiUp) {
    // One module's crash (a harness timeout, Chrome failing to start) is
    // recorded against that module only; the rest of the group still runs.
    const crashed = (module: string, stage: string, e: unknown) => {
      checks.push({ area: 'harness', module, name: `${stage} crashed`, expected: 'completes', actual: (e as Error).stack?.slice(0, 1500) ?? String(e), ok: false, cls: 'HARNESS_ERROR' });
      log(`  ! ${module} ${stage}: ${(e as Error).message.split('\n')[0]}`);
      saveChecks();
    };
    const sessions = await makeSessions(api, db, specs).catch((e) => { crashed(modules.join(','), 'sessions', e); return null; });
    for (const spec of sessions ? specs : []) {
      if (smokeOnly && !smokeOnly.includes(spec.def.name)) continue;
      const apiRoot = join(root, 'api');
      const opts = { api, apiRoot, db, logPath: devLog, def: spec.def, doc: spec.doc, sessions: sessions! };
      try {
        const notes = await createPrincipals(opts);
        if (notes.length) checks.push({ area: 'scope', module: spec.def.name, name: 'create principals', expected: 'created', actual: notes.join(' | '), ok: false, cls: 'INCONCLUSIVE' });
        log(`  api smoke: ${spec.def.name}`);
        const c = await apiSmoke(opts);
        checks.push(...c);
        saveChecks();
        log(`    ${c.filter((x) => !x.ok).length} failed of ${c.length}`);
      } catch (e) {
        crashed(spec.def.name, 'api smoke', e);
      }
      if (webUp && !noBrowser) {
        try {
          const routes = parseRoutes(apiRoot, spec.def.name);
          const apiBases = new Map<string, string>();
          for (const e of spec.def.entities) {
            const r = routes.find((x) => x.ctrl === `${e.model}Controller` && x.method === 'GET' && !x.path.includes(':') && !x.path.endsWith('summary'));
            if (r) apiBases.set(e.model, r.path);
          }
          const logins = [...sessions!.entries()]
            .filter(([k, s]) => k !== 'ANON' && !k.includes('#') && s.email)
            .map(([k, s]) => ({ key: k, role: s.role, email: s.email!, password: s.password! }));
          log(`  browser smoke: ${spec.def.name}`);
          const b = await browserSmoke({ web, api, webRoot: join(root, 'web'), def: spec.def, doc: spec.doc, logins, shots: join(out, 'shots'), sessions: sessions!, apiBases, light });
          checks.push(...b);
          saveChecks();
          log(`    ${b.filter((x) => !x.ok).length} failed of ${b.length}`);
        } catch (e) {
          crashed(spec.def.name, 'browser smoke', e);
        }
      }
    }
  }
}

// ---- archive + cleanup -------------------------------------------------------------------------
saveChecks();
result.failed = checks.filter((c) => !c.ok).length;
result.total = checks.length;
result.finishedAt = new Date().toISOString();
writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2));
if (server) await server.stop();
if (existsSync(root)) {
  const parts = modules.flatMap((m) => [`api/src/${m}`, `web/src/modules/${m}`, `web/src/app/(app)/${m}`]).filter((p) => existsSync(join(root, p)));
  await run(['tar', '-czf', join(out, 'module-files.tgz'), '-C', root, ...parts, 'api/prisma/schema'], { timeoutMs: 120_000 });
}
if (!keep) await sweep(['pgid', 'project', 'db']);
log(`done ${name}: ${result.failed} failed of ${result.total} → ${out}`);
process.exit(0);
