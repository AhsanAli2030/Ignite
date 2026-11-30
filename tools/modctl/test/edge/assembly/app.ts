/**
 * Assembly acceptance — build an app from catalog modules with the REAL CLI,
 * the way a user would, and time every phase.
 *
 *   bun tools/modctl/test/edge/assembly/app.ts --name=campus --modules=school,library,journal,events \
 *       [--add=todo] [--keep] [--no-browser] [--sync-force]
 *
 * project:create (timestamped, split into phases) → tsc api/seed/web → dev
 * (time to API health, web /login, first module page) → seeded demo logins →
 * each module's rows vs its module-alone baseline (assembly/pairs.ts singles)
 * → foreign roles on every module's list routes → light browser pass per
 * module → optionally `module:install --root` one more module (timed), restart
 * and re-check → `project:sync --dry` and `module:remove --dry` plans.
 *
 * Cleans up only its own project, database and server (never a ledger-wide
 * sweep), so it can run beside the pair matrix.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDef, type ModuleDef } from '../../../src/gen/def';
import { loadWorkflows, type WorkflowDoc } from '../../../src/gen/workflow';
import { projectDbName } from '../../../src/db-name';
import { createPrincipals, makeSessions, parseRoutes, type Check } from '../api/smoke';
import { browserSmoke } from '../browser/smoke';
import { GEN_PROJECTS, OUT, REPO, childEnv, mask } from '../lib/env';
import { forget, record } from '../lib/ledger';
import { dropDb, sql } from '../lib/mysql';
import { portFree, run, startServer, waitForHttp, type Server } from '../lib/proc';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const name = arg('name');
const modules = (arg('modules') ?? '').split(',').filter(Boolean);
const add = arg('add');
const keep = process.argv.includes('--keep');
const noBrowser = process.argv.includes('--no-browser');
const syncForce = process.argv.includes('--sync-force');
if (!name || !modules.length) throw new Error('usage: app.ts --name=<n> --modules=a,b [--add=c]');

const WEB_PORT = 3600;
const API_PORT = 3601;
const proj = `edge-asm-${name}`;
const db = projectDbName(proj); // as `modctl project` names it: `<proj>_db`, plus `_wt_<replica>` in a worktree replica
const root = join(GEN_PROJECTS, proj);
const out = join(OUT, 'assembly', 'apps', name);
const apiUrl = `http://localhost:${API_PORT}/apis/v1`;
const webUrl = `http://localhost:${WEB_PORT}`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const result: Record<string, unknown> = { name, proj, modules, add, startedAt: new Date().toISOString() };
const checks: Check[] = [];
const save = () => {
  writeFileSync(join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2));
};
const log = (s: string) => console.log(s);
const AUTHORED = new Set(['attendance', 'chat']);

/** Run a CLI command, stamping every output line with its elapsed time. */
async function timed(cmd: string[], logPath: string, timeoutMs = 1_200_000) {
  const t0 = Date.now();
  const proc = Bun.spawn(cmd, { cwd: REPO, env: childEnv(), stdout: 'pipe', stderr: 'pipe' });
  const timer = setTimeout(() => proc.kill('SIGKILL'), timeoutMs);
  const lines: { t: number; line: string }[] = [];
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of stream) {
      buf += dec.decode(chunk, { stream: true });
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        lines.push({ t: Date.now() - t0, line: mask(buf.slice(0, i)).replace(/\x1b\[[0-9;]*m/g, '') });
        buf = buf.slice(i + 1);
      }
    }
    if (buf) lines.push({ t: Date.now() - t0, line: mask(buf) });
  };
  await Promise.all([pump(proc.stdout), pump(proc.stderr)]);
  const code = await proc.exited;
  clearTimeout(timer);
  writeFileSync(logPath, lines.map((l) => `${(l.t / 1000).toFixed(1).padStart(7)}s  ${l.line}`).join('\n'));
  return { code, lines, ms: Date.now() - t0 };
}

/** Split project:create / module:install output into phases (seconds). */
function phases(lines: { t: number; line: string }[], total: number): Record<string, number> {
  const at = (re: RegExp, from = 0) => {
    const i = lines.findIndex((l, k) => k >= from && re.test(l.line));
    return i < 0 ? undefined : { i, t: lines[i].t };
  };
  const out: Record<string, number> = {};
  const env = at(/^\s*env:/);
  const deps = at(/^\s*deps:/);
  if (env) out['copy + strip chassis'] = env.t / 1000;
  const firstInstall = at(/^install \w+/);
  if (deps && firstInstall) out['bun install'] = (firstInstall.t - deps.t) / 1000;
  for (let k = 0; k < lines.length; k++) {
    const m = lines[k].line.match(/^install (\w+)/);
    if (!m) continue;
    const start = lines[k].t;
    const dbl = at(/^\s*db: prisma generate|^\s*db:\s+skipped/, k);
    const done = at(/^✓ installed|^✗|error/i, k + 1);
    const end = done?.t ?? total;
    out[`${m[1]}: files + pins`] = ((dbl?.t ?? end) - start) / 1000;
    if (dbl && /generate/.test(lines[dbl.i].line)) out[`${m[1]}: prisma generate/push/seed`] = (end - dbl.t) / 1000;
  }
  out.total = total / 1000;
  return out;
}

async function specsFor(mods: string[]) {
  const specs: { def: ModuleDef; doc: WorkflowDoc | null }[] = [];
  for (const m of mods) if (!AUTHORED.has(m)) specs.push({ def: await loadDef(m), doc: loadWorkflows(m) });
  return specs;
}

async function tsc() {
  const one = async (side: string, cfg: string) => {
    const r = await run(['node_modules/.bin/tsc', '--noEmit', '--pretty', 'false', '--incremental', 'false', '-p', cfg], { cwd: join(root, side), timeoutMs: 300_000 });
    writeFileSync(join(out, `tsc-${side}-${cfg.replace(/\W/g, '')}.log`), r.out);
    return r.out.split('\n').filter((l) => / error TS\d+/.test(l));
  };
  const res = { api: await one('api', 'tsconfig.json'), seed: await one('api', 'tsconfig.seed.json'), web: await one('web', 'tsconfig.json') };
  for (const [side, errs] of Object.entries(res)) {
    if (errs.length) checks.push({ area: 'static', module: modules.join(','), name: `tsc ${side}`, expected: '0 errors', actual: `${errs.length} error(s): ${errs[0].slice(0, 200)}`, ok: false });
  }
  return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { count: v.length, first: v.slice(0, 5) }]));
}

let server: Server | undefined;
async function boot(label: string) {
  const t0 = Date.now();
  server = startServer(['bun', '--cwd', root, 'dev'], { cwd: REPO, env: { TZ: 'America/New_York' }, logPath: join(out, `dev-${label}.log`) });
  record({ kind: 'pgid', pid: server.pid, cmd: `bun --cwd ${root} dev` });
  const apiUp = await waitForHttp(`${apiUrl}/health`, 300_000, (s) => s === 200);
  const tApi = Date.now() - t0;
  const webUp = apiUp && (await waitForHttp(`${webUrl}/login`, 300_000, (s) => s < 400));
  const tWeb = Date.now() - t0;
  const timing: Record<string, number | boolean> = { apiUp, webUp, apiSeconds: tApi / 1000, webLoginSeconds: tWeb / 1000 };
  if (!apiUp || !webUp) checks.push({ area: 'boot', module: label, name: 'dev server boots', expected: 'api + web up', actual: `api ${apiUp}, web ${webUp}`, ok: false });
  return timing;
}
async function stopServer() {
  if (!server) return;
  await server.stop();
  forget({ kind: 'pgid', pid: server.pid, cmd: `bun --cwd ${root} dev` });
  server = undefined;
}

async function tableCounts(): Promise<Record<string, number>> {
  const tables = (await sql(`SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE();`, db)).split('\n').map((s) => s.trim()).filter(Boolean);
  if (!tables.length) return {};
  const q = tables.map((t) => `SELECT '${t}', COUNT(*) FROM \`${t}\``).join(' UNION ALL ') + ';';
  const counts: Record<string, number> = {};
  for (const line of (await sql(q, db)).split('\n')) {
    const [t, n] = line.split('\t');
    if (t && n !== undefined) counts[t] = Number(n);
  }
  return counts;
}

/** Each module's tables in this app vs the same module installed alone. */
function seedVsBaseline(counts: Record<string, number>, mods: string[]) {
  const rows: { module: string; table: string; alone: number; here: number }[] = [];
  for (const m of mods) {
    const f = join(OUT, 'assembly', 'pairs', `${m}.json`);
    const schema = join(root, 'api', 'prisma', 'schema', `${m}.prisma`);
    if (!existsSync(f) || !existsSync(schema)) continue;
    const alone = (JSON.parse(readFileSync(f, 'utf8')).rows?.[m] ?? {}) as Record<string, number>;
    for (const t of [...readFileSync(schema, 'utf8').matchAll(/^model\s+(\w+)/gm)].map((x) => x[1])) {
      if (alone[t] === undefined || counts[t] === undefined) continue;
      rows.push({ module: m, table: t, alone: alone[t], here: counts[t] });
      if (counts[t] > alone[t]) {
        checks.push({ area: 'seed', module: m, name: `${t} rows`, expected: `${alone[t]} (as when installed alone)`, actual: `${counts[t]} — the re-run seed duplicated rows`, ok: false });
      }
    }
  }
  return rows;
}

/** Every seeded account, tried against the passwords the seeds use. */
async function seededLogins() {
  const seedDir = join(root, 'api', 'prisma');
  const pw = new Set(['admin123', 'user123']);
  for (const f of readdirSync(seedDir).filter((x) => /^seed.*\.ts$/.test(x))) {
    const text = readFileSync(join(seedDir, f), 'utf8');
    for (const m of text.matchAll(/(?:hashSync|hash)\(\s*['"]([^'"]{4,40})['"]/g)) pw.add(m[1]);
  }
  const users = (await sql('SELECT email, role FROM `User`;', db)).split('\n').map((l) => l.split('\t')).filter((x) => x[0] && !x[0].endsWith('@edge.test'));
  const res: { email: string; role: string; login: string }[] = [];
  for (const [email, role] of users) {
    let ok = '';
    for (const p of pw) {
      const r = await fetch(`${apiUrl}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: p }) });
      if (r.status === 201 || r.status === 200) { ok = p; break; }
    }
    res.push({ email, role, login: ok ? `ok (${ok})` : 'no known password' });
  }
  return res;
}

/** Roles declared by OTHER modules must be refused on a module's list routes
 *  unless the module's own access strings name them. */
async function foreignRoles(specs: { def: ModuleDef; doc: WorkflowDoc | null }[], sessions: Awaited<ReturnType<typeof makeSessions>>) {
  const appRoles = new Set(specs.flatMap((s) => s.doc?.roles ?? []));
  let tried = 0;
  for (const { def } of specs) {
    const routes = parseRoutes(join(root, 'api'), def.name).filter((r) => r.method === 'GET' && !r.path.includes(':') && r.roles !== 'public');
    for (const role of appRoles) {
      const s = sessions.get(role);
      if (!s) continue;
      for (const r of routes) {
        if ((r.roles as string[]).includes(role)) continue;
        tried++;
        const res = await s.call('GET', `/${r.path}`);
        if (res.status !== 403) {
          checks.push({ area: 'roles', module: def.name, name: `${role} → GET /${r.path}`, expected: '403 (role from another module)', actual: String(res.status), ok: false, cls: res.status === 200 ? 'DENIED_BUT_ALLOWED' : undefined });
        }
      }
    }
  }
  return tried;
}

async function browserPass(specs: { def: ModuleDef; doc: WorkflowDoc | null }[], sessions: Awaited<ReturnType<typeof makeSessions>>) {
  for (const spec of specs) {
    const apiRoot = join(root, 'api');
    try {
      const notes = await createPrincipals({ api: apiUrl, apiRoot, db, logPath: join(out, 'dev.log'), def: spec.def, doc: spec.doc, sessions });
      if (notes.length) checks.push({ area: 'scope', module: spec.def.name, name: 'create principals', expected: 'created', actual: notes.join(' | '), ok: false, cls: 'INCONCLUSIVE' });
    } catch (e) {
      checks.push({ area: 'harness', module: spec.def.name, name: 'principals crashed', expected: 'completes', actual: String(e).slice(0, 400), ok: false, cls: 'HARNESS_ERROR' });
    }
    if (noBrowser) continue;
    const routes = parseRoutes(apiRoot, spec.def.name);
    const apiBases = new Map<string, string>();
    for (const e of spec.def.entities) {
      const r = routes.find((x) => x.ctrl === `${e.model}Controller` && x.method === 'GET' && !x.path.includes(':') && !x.path.endsWith('summary'));
      if (r) apiBases.set(e.model, r.path);
    }
    const logins = [...sessions.entries()]
      .filter(([k, s]) => k !== 'ANON' && !k.includes('#') && s.email)
      .map(([k, s]) => ({ key: k, role: s.role, email: s.email!, password: s.password! }));
    log(`  browser (light): ${spec.def.name}`);
    try {
      const b = await browserSmoke({ web: webUrl, api: apiUrl, webRoot: join(root, 'web'), def: spec.def, doc: spec.doc, logins, shots: join(out, 'shots'), sessions, apiBases, light: true });
      checks.push(...b);
      log(`    ${b.filter((x) => !x.ok).length} failed of ${b.length}`);
    } catch (e) {
      checks.push({ area: 'harness', module: spec.def.name, name: 'browser smoke crashed', expected: 'completes', actual: String(e).slice(0, 400), ok: false, cls: 'HARNESS_ERROR' });
    }
    save();
  }
}

async function cleanup() {
  await stopServer();
  if (!keep) {
    if (root.startsWith(`${GEN_PROJECTS}/edge-`) && existsSync(root)) rmSync(root, { recursive: true, force: true });
    forget({ kind: 'project', path: root });
    await dropDb(db).catch(() => {});
    forget({ kind: 'db', name: db });
  }
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { void cleanup().finally(() => process.exit(130)); });

try {
  for (const p of [WEB_PORT, API_PORT]) if (!(await portFree(p))) throw new Error(`port ${p} is busy`);
  if (existsSync(root)) throw new Error(`${root} exists`);
  record({ kind: 'project', path: root });
  record({ kind: 'db', name: db });

  // ---- 1. project:create, as a user runs it --------------------------------------------
  log(`project:create ${proj} --modules=${modules.join(',')}`);
  const create = await timed(['bun', 'run', 'project:create', proj, `--modules=${modules.join(',')}`, `--web-port=${WEB_PORT}`, `--api-port=${API_PORT}`], join(out, 'create.log'));
  result.create = { code: create.code, phases: phases(create.lines, create.ms), tail: create.lines.slice(-12).map((l) => l.line) };
  log(`  create: exit ${create.code} in ${Math.round(create.ms / 1000)}s`);
  if (create.code !== 0) checks.push({ area: 'create', module: modules.join(','), name: 'project:create', expected: 'exit 0', actual: `exit ${create.code}: ${create.lines.filter((l) => /✗|rror/.test(l.line)).slice(0, 3).map((l) => l.line).join(' | ').slice(0, 400)}`, ok: false });
  const installed = modules.filter((m) => {
    const mark = AUTHORED.has(m) ? join(root, 'web', 'src', 'app', '(app)', m) : join(root, 'api', 'src', m);
    return existsSync(mark);
  });
  result.installed = installed;
  save();

  // ---- 2. does it compile ------------------------------------------------------------------
  if (existsSync(root)) {
    result.tsc = await tsc();
    log(`  tsc: ${JSON.stringify(Object.fromEntries(Object.entries(result.tsc as Record<string, { count: number }>).map(([k, v]) => [k, v.count])))}`);
  }

  // ---- 3. boot, logins, rows, roles, pages -----------------------------------------------------
  if (existsSync(root)) {
    result.boot = await boot('first');
    log(`  boot: ${JSON.stringify(result.boot)}`);
    const specs = await specsFor(installed);
    if ((result.boot as { apiUp: boolean }).apiUp) {
      const t0 = Date.now();
      const firstNav = specs[0] ? `${webUrl}/${specs[0].def.name}` : `${webUrl}/home`;
      await waitForHttp(firstNav, 300_000, (s) => s < 500);
      (result.boot as Record<string, number>).firstModulePageSeconds = (Date.now() - t0) / 1000;
      result.seededLogins = await seededLogins();
      result.rows = seedVsBaseline(await tableCounts(), installed);
      const sessions = await makeSessions(apiUrl, db, specs);
      result.foreignRoleRequests = await foreignRoles(specs, sessions);
      save();
      await browserPass(specs, sessions);
    }
    save();
  }

  // ---- 4. add one more module to the finished app ------------------------------------------
  if (add && existsSync(root)) {
    await stopServer();
    const before = await tableCounts();
    log(`module:install ${add} --root=gen-projects/${proj}`);
    const ins = await timed(['bun', 'run', 'module:install', add, `--root=gen-projects/${proj}`], join(out, `add-${add}.log`));
    result.add = { code: ins.code, phases: phases(ins.lines, ins.ms), tail: ins.lines.slice(-8).map((l) => l.line) };
    if (ins.code !== 0) checks.push({ area: 'add', module: add, name: `module:install ${add} --root`, expected: 'exit 0', actual: `exit ${ins.code}`, ok: false });
    const after = await tableCounts();
    const grew = Object.keys(before).filter((t) => after[t] > before[t] && t !== 'User' && t !== 'RefreshToken');
    result.addGrew = grew.map((t) => `${t}: ${before[t]} → ${after[t]}`);
    for (const t of grew) checks.push({ area: 'seed', module: add, name: `${t} rows after adding ${add}`, expected: `${before[t]} (unchanged)`, actual: `${after[t]} — the re-run seed duplicated rows`, ok: false });
    (result as Record<string, unknown>).tscAfterAdd = await tsc();
    result.bootAfterAdd = await boot('after-add');
    if ((result.bootAfterAdd as { apiUp: boolean }).apiUp) {
      const all = await specsFor([...installed, add]);
      const sessions = await makeSessions(apiUrl, db, all);
      // earlier modules still answer for ADMIN
      for (const { def } of all) {
        const r = parseRoutes(join(root, 'api'), def.name).find((x) => x.method === 'GET' && !x.path.includes(':') && x.roles !== 'public');
        if (!r) continue;
        const res = await sessions.get('ADMIN')!.call('GET', `/${r.path}`);
        if (res.status !== 200) checks.push({ area: 'add', module: def.name, name: `ADMIN GET /${r.path} after adding ${add}`, expected: '200', actual: String(res.status), ok: false });
      }
      await browserPass(all.filter((s) => s.def.name === add), sessions);
    }
    save();
  }

  // ---- 5. maintenance commands, dry ----------------------------------------------------------
  if (existsSync(root)) {
    const sync = await run(['bun', 'run', 'project:sync', proj, '--dry'], { cwd: REPO, timeoutMs: 120_000 });
    writeFileSync(join(out, 'sync-dry.log'), sync.out);
    result.syncDry = { code: sync.code, tail: sync.out.split('\n').filter(Boolean).slice(-15) };
    // Apply it, as a user pulling a chassis fix would, and see if the app still compiles.
    if (syncForce) {
      await stopServer();
      const applied = await run(['bun', 'run', 'project:sync', proj, '--force'], { cwd: REPO, timeoutMs: 120_000 });
      writeFileSync(join(out, 'sync-force.log'), applied.out);
      const after = await tsc();
      result.syncForce = { code: applied.code, tsc: after };
      log(`  project:sync --force: exit ${applied.code}, tsc ${JSON.stringify(Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v.count])))}`);
    }
    const target = add ?? installed[installed.length - 1];
    if (target) {
      const rm = await run(['bun', 'run', 'module:remove', target, '--dry', `--root=gen-projects/${proj}`], { cwd: REPO, timeoutMs: 120_000 });
      writeFileSync(join(out, `remove-dry-${target}.log`), rm.out);
      result.removeDry = { module: target, code: rm.code, tail: rm.out.split('\n').filter(Boolean).slice(-25) };
    }
  }
} catch (e) {
  result.error = (e as Error).stack ?? String(e);
  log(`! ${(e as Error).message}`);
} finally {
  result.failed = checks.filter((c) => !c.ok).length;
  result.total = checks.length;
  result.finishedAt = new Date().toISOString();
  save();
  await cleanup();
  log(`done ${name}: ${result.failed} failed of ${result.total} → ${out}`);
  process.exit(0);
}
