#!/usr/bin/env bun
/**
 * code-craft-worktree — a full, runnable replica of this repo in a git worktree.
 *
 *   bun .claude/skills/code-craft-worktree/scripts/wt.ts up <name> [--base <ref>] [--carry-wip] [--projects a,b] [--no-start]
 *   bun .../wt.ts start|stop|status [name]
 *   bun .../wt.ts merge <name> [--into <branch>] [--no-ff] [--cleanup]
 *   bun .../wt.ts down <name> [--force] [--keep-db]
 *
 * Progress goes to stderr, the final summary to stdout. State for a session lives beside the
 * worktree in `.claude/worktrees/<name>.session.json` (that folder is git-excluded).
 */
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import {
  closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import net from 'node:net';
import path from 'node:path';

// ───────────────────────────── helpers ─────────────────────────────

const log = (...a: unknown[]) => console.error('[code-craft-worktree]', ...a);
const die = (msg: string): never => { console.error(`\n✖ ${msg}`); process.exit(1); };

function sh(cmd: string, args: string[], opts: { cwd?: string; input?: string; env?: NodeJS.ProcessEnv; allowFail?: boolean } = {}): string {
  const r = spawnSync(cmd, args, { cwd: opts.cwd, input: opts.input, env: opts.env ?? process.env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0 && !opts.allowFail) die(`${cmd} ${args.join(' ')} failed (${r.status}):\n${r.stderr || r.stdout}`);
  return (r.stdout ?? '').trim();
}

/** The MAIN checkout (where the real env files live), even when invoked from inside a worktree. */
const COMMON = path.resolve(sh('git', ['rev-parse', '--path-format=absolute', '--git-common-dir']));
const ROOT = path.dirname(COMMON);
const WT_DIR = path.join(ROOT, '.claude', 'worktrees');
/** The checkout this was invoked from, and the branch it is on: that branch is what a new worktree forks from
 *  and what `merge` brings the work back into. (Env files still come from ROOT, the only place they exist.) */
const HERE = sh('git', ['rev-parse', '--show-toplevel']);
const HERE_BRANCH = sh('git', ['branch', '--show-current'], { cwd: HERE });
const isLocalBranch = (ref: string) => spawnSync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${ref}`], { cwd: ROOT }).status === 0;

/** The apps a replica runs, with the env file each one reads. webBase = the port its dev script uses unshifted. */
const APPS = [
  { key: 'app',      label: 'main app',  api: 'apps/api',     web: 'apps/web',     apiEnv: '.env', webEnv: '.env.local' },
  { key: 'template', label: 'template',  api: 'template/api', web: 'template/web', apiEnv: '.env', webEnv: '.env.local' },
  { key: 'studio',   label: 'Studio',    api: 'studio/api',   web: 'studio/web',   apiEnv: '.env', webEnv: '.env.local' },
] as const;

type Server = { name: string; cwd: string; cmd: string[]; port: number; logFile: string; pid: number | null };
type Session = {
  name: string; branch: string; base: string; baseBranch: string | null; baseCommit: string; worktree: string; offset: number; slot: number; createdAt: string;
  databases: { source: string; clone: string }[]; dbContainer: string; servers: Server[]; projects: string[];
};

const sessionFile = (name: string) => path.join(WT_DIR, `${name}.session.json`);
const readSession = (name: string): Session => {
  if (!existsSync(sessionFile(name))) die(`No session "${name}". Known: ${listSessions().map((s) => s.name).join(', ') || '(none)'}`);
  return JSON.parse(readFileSync(sessionFile(name), 'utf8'));
};
const saveSession = (s: Session) => writeFileSync(sessionFile(s.name), JSON.stringify(s, null, 2) + '\n');
function listSessions(): Session[] {
  if (!existsSync(WT_DIR)) return [];
  return readdirSync(WT_DIR).filter((f) => f.endsWith('.session.json')).map((f) => JSON.parse(readFileSync(path.join(WT_DIR, f), 'utf8')));
}

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tryHost = (host: string) => new Promise<boolean>((r) => {
      const s = net.connect({ port, host });
      s.once('connect', () => { s.destroy(); r(true); });
      s.once('error', () => r(false));
      s.setTimeout(800, () => { s.destroy(); r(false); });
    });
    Promise.all([tryHost('127.0.0.1'), tryHost('::1')]).then(([a, b]) => resolve(a || b));
  });
}

const alive = (pid: number | null) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } };

function killGroup(pid: number | null) {
  if (!pid) return;
  for (const sig of ['SIGTERM', 'SIGKILL'] as const) {
    try { process.kill(-pid, sig); } catch { try { process.kill(pid, sig); } catch { /* gone */ } }
    if (sig === 'SIGTERM') Bun.sleepSync(1500);
  }
}

// ───────────────────────────── env rewriting ─────────────────────────────

const dbUrlRe = /^(\s*DATABASE_URL\s*=\s*["']?mysql:\/\/[^@]*@[^/]+\/)([^"'?\s]+)/m;

function parseDbUrl(envText: string) {
  const m = envText.match(/^\s*DATABASE_URL\s*=\s*["']?mysql:\/\/([^:@]*):?([^@]*)@([^:/]+):?(\d*)\/([^"'?\s]+)/m);
  return m ? { user: m[1], password: m[2], host: m[3], port: m[4] || '3306', db: m[5] } : null;
}

/** Shift PORT and every http://localhost:<port> by `offset`, and point DATABASE_URL at the clone. */
function rewriteEnv(text: string, offset: number, dbMap: Map<string, string>): string {
  let out = text.replace(/^(\s*PORT\s*=\s*["']?)(\d+)/gm, (_, p, n) => `${p}${Number(n) + offset}`);
  out = out.replace(/(https?:\/\/(?:localhost|127\.0\.0\.1)):(\d+)/g, (_, h, n) => `${h}:${Number(n) + offset}`);
  out = out.replace(dbUrlRe, (_, pre, db) => `${pre}${dbMap.get(db) ?? db}`);
  return out;
}

const webPortOf = (webDir: string) => {
  const pkg = readFileSync(path.join(webDir, 'package.json'), 'utf8');
  return Number(pkg.match(/(?:--port|-p)\s+(\d+)/)?.[1] ?? 3000);
};

// ───────────────────────────── database ─────────────────────────────

function findDbContainer(port: string): string {
  const name = sh('docker', ['ps', '--filter', `publish=${port}`, '--format', '{{.Names}}'], { allowFail: true }).split('\n')[0];
  if (!name) die(`No running Docker container publishes MySQL port ${port}. Start it (see CLAUDE.md "Running the app"), then retry.`);
  return name;
}

function mysqlIn(container: string, password: string, sql: string, allowFail = false) {
  return sh('docker', ['exec', '-i', '-e', `MYSQL_PWD=${password}`, container, 'mysql', '-uroot', '-N', '-B'], { input: sql, allowFail });
}

function dbExists(container: string, password: string, db: string) {
  return mysqlIn(container, password, `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='${db}';`).trim() === db;
}

function cloneDb(container: string, password: string, source: string, clone: string) {
  mysqlIn(container, password, `DROP DATABASE IF EXISTS \`${clone}\`; CREATE DATABASE \`${clone}\`;`);
  const dump = `mysqldump -uroot --single-transaction --routines --no-tablespaces '${source}' | mysql -uroot '${clone}'`;
  sh('docker', ['exec', '-e', `MYSQL_PWD=${password}`, container, 'sh', '-c', dump]);
}

/** Replace `<api>/node_modules/@prisma/client` (a symlink into the shared bun store) with a real copy, so
 *  `prisma generate` writes to `<api>/node_modules/.prisma/client`, and link the store's sibling deps beside it. */
function isolatePrismaClient(apiDir: string) {
  const link = path.join(apiDir, 'node_modules', '@prisma', 'client');
  if (!existsSync(link)) return log(`no @prisma/client in ${apiDir}; skipping isolation`);
  const real = realpathSync(link);
  const siblings = path.dirname(real); // …/@prisma+client@x/node_modules/@prisma
  rmSync(link, { recursive: true, force: true });
  cpSync(real, link, { recursive: true });
  for (const dep of readdirSync(siblings)) {
    if (dep === 'client') continue;
    const dest = path.join(apiDir, 'node_modules', '@prisma', dep);
    if (!existsSync(dest)) symlinkSync(path.join(siblings, dep), dest);
  }
}

// ───────────────────────────── up ─────────────────────────────

async function up(name: string, flags: Map<string, string | true>) {
  if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(name)) die('Session name must be kebab-case (a-z, 0-9, -), max 31 chars.');
  if (existsSync(sessionFile(name)) || existsSync(path.join(WT_DIR, name))) die(`Session "${name}" already exists. Pick another name or run: down ${name}`);

  const baseArg = flags.get('base') as string | undefined;
  if (baseArg && flags.get('carry-wip')) die('--carry-wip copies the current checkout\'s uncommitted work, so it cannot be combined with --base.');
  const base = baseArg || HERE_BRANCH || 'HEAD';
  const baseBranch = baseArg ? (isLocalBranch(baseArg) ? baseArg : null) : HERE_BRANCH || null;
  if (!baseBranch) log('base is not a branch (detached HEAD or a plain ref): `merge` will need --into <branch>');
  const date = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD, local time
  const branch = `ahsan/${date}-${name}`;
  const worktree = path.join(WT_DIR, name);
  const projects = typeof flags.get('projects') === 'string' ? (flags.get('projects') as string).split(',').filter(Boolean) : [];
  for (const p of projects) if (!existsSync(path.join(ROOT, 'gen-projects', p))) die(`gen-projects/${p} does not exist in the main checkout.`);

  // 1. env sources and database sources (read before touching anything)
  const sources = new Map<string, string>();
  const dbSources = new Map<string, { password: string; port: string }>();
  const envPaths: string[] = [];
  for (const a of APPS) {
    envPaths.push(`${a.api}/${a.apiEnv}`, `${a.web}/${a.webEnv}`);
    // gen-projects get their env files copied too
  }
  for (const p of projects) envPaths.push(`gen-projects/${p}/api/.env`, `gen-projects/${p}/web/.env.local`);
  for (const rel of envPaths) {
    const f = path.join(ROOT, rel);
    if (!existsSync(f)) { log(`skip ${rel} (missing in main checkout — run \`bun run setup\` / \`bun run setup:studio\` there)`); continue; }
    const text = readFileSync(f, 'utf8');
    sources.set(rel, text);
    const u = parseDbUrl(text);
    if (u) dbSources.set(u.db, { password: u.password, port: u.port });
  }
  if (!sources.size) die('No env files found in the main checkout. Run `bun run setup` and `bun run setup:studio` first.');

  const anyDb = [...dbSources.values()][0];
  const container = anyDb ? findDbContainer(anyDb.port) : '';

  // 2. slot → offset; refuse if any shifted port is taken
  const used = new Set(listSessions().map((s) => s.slot));
  let slot = 0; while (used.has(slot)) slot++;
  if (slot > 7) die('All 8 port slots are in use. Run `down` on an old session.');
  const offset = 20000 + 3000 * slot;
  const wanted: number[] = [];
  for (const [rel, text] of sources) {
    for (const m of text.matchAll(/^\s*PORT\s*=\s*["']?(\d+)/gm)) wanted.push(Number(m[1]) + offset);
    if (rel.endsWith('/web/.env.local') || rel.startsWith('apps/web')) {
      const dir = path.join(ROOT, rel.replace(/\/[^/]+$/, ''));
      if (existsSync(path.join(dir, 'package.json'))) wanted.push(webPortOf(dir) + offset);
    }
  }
  for (const port of wanted) if (await portInUse(port)) die(`Port ${port} is already in use (slot ${slot}, offset +${offset}).`);

  // 3. git worktree
  mkdirSync(WT_DIR, { recursive: true });
  log(`worktree ${worktree} (branch ${branch} from ${base})`);
  sh('git', ['worktree', 'add', worktree, '-b', branch, base], { cwd: ROOT });
  log(`forked from ${baseBranch ?? base} @ ${sh('git', ['rev-parse', '--short', 'HEAD'], { cwd: worktree })}`);

  if (flags.get('carry-wip')) {
    log('carrying uncommitted work from the main checkout');
    const diff = sh('git', ['diff', 'HEAD', '--binary'], { cwd: HERE });
    if (diff) sh('git', ['apply', '--whitespace=nowarn', '-'], { cwd: worktree, input: diff + '\n' });
    const untracked = sh('git', ['ls-files', '--others', '--exclude-standard', '-z'], { cwd: HERE }).split('\0').filter(Boolean);
    for (const f of untracked) {
      mkdirSync(path.dirname(path.join(worktree, f)), { recursive: true });
      cpSync(path.join(HERE, f), path.join(worktree, f), { recursive: true });
    }
  }

  // 4. gitignored gen-projects the user asked for (source only; deps come from the install below)
  for (const p of projects) {
    log(`copying gen-projects/${p} (no node_modules/.next/dist)`);
    const skip = new Set(['node_modules', '.next', 'dist', '.out']);
    cpSync(path.join(ROOT, 'gen-projects', p), path.join(worktree, 'gen-projects', p), {
      recursive: true, filter: (src) => !skip.has(path.basename(src)),
    });
  }

  // 5. databases: clone every source DB under a session-unique name
  const suffix = `_wt_${name.replace(/-/g, '_')}`;
  const dbMap = new Map<string, string>();
  const databases: Session['databases'] = [];
  const missing: string[] = [];
  for (const [db, { password }] of dbSources) {
    const clone = (db + suffix).slice(0, 64);
    dbMap.set(db, clone);
    if (dbExists(container, password, db)) {
      log(`cloning database ${db} → ${clone}`);
      cloneDb(container, password, db, clone);
    } else {
      log(`source database ${db} does not exist; creating empty ${clone} (schema pushed below)`);
      mysqlIn(container, password, `CREATE DATABASE IF NOT EXISTS \`${clone}\`;`);
      missing.push(db);
    }
    databases.push({ source: db, clone });
  }

  // 6. env files with shifted ports and cloned DBs
  for (const [rel, text] of sources) {
    const dest = path.join(worktree, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, rewriteEnv(text, offset, dbMap));
  }

  // 7. studio runtime state (job folders, thumbs, bench) — consistent with the cloned studio DB.
  //    previews/ holds logs/pids of the main checkout's processes: never copy it.
  const sd = path.join(ROOT, 'studio-data');
  if (existsSync(sd)) {
    log('copying studio-data (except previews/)');
    for (const entry of readdirSync(sd)) {
      if (entry === 'previews') continue;
      cpSync(path.join(sd, entry), path.join(worktree, 'studio-data', entry), { recursive: true });
    }
  }

  // 8. install (own node_modules → own Prisma client, never touches the main checkout's)
  log('bun install …');
  sh('bun', ['install'], { cwd: worktree });
  sh('git', ['checkout', '--', 'bun.lock'], { cwd: worktree, allowFail: true }); // keep the new worktree's status clean
  // apps/api and template/api (and every gen-projects/*/api) have DIFFERENT schemas but would share one
  // generated @prisma/client — whoever generated last wins and the others fail to compile. Give every API
  // except apps/api its own copy so they can all run at once.
  const isolated = ['template/api', ...projects.map((p) => `gen-projects/${p}/api`)];
  for (const dir of isolated) isolatePrismaClient(path.join(worktree, dir));
  for (const dir of [...isolated, 'apps/api', 'studio/api']) {
    log(`prisma generate (${dir})`);
    sh('bun', ['run', 'prisma:generate'], { cwd: path.join(worktree, dir) });
  }
  for (const db of missing) {
    const a = APPS.find((x) => sources.get(`${x.api}/${x.apiEnv}`)?.includes(`/${db}`));
    if (a) { log(`prisma:push ${a.api} (source DB was missing)`); sh('bun', ['run', 'prisma:push'], { cwd: path.join(worktree, a.api) }); }
  }

  // 9. server table
  const servers: Server[] = [];
  const logs = path.join(WT_DIR, `${name}.logs`);
  mkdirSync(logs, { recursive: true });
  for (const a of APPS) {
    const apiEnv = readFileSync(path.join(worktree, a.api, a.apiEnv), 'utf8');
    const apiPort = Number(apiEnv.match(/^\s*PORT\s*=\s*["']?(\d+)/m)?.[1]);
    const webPort = webPortOf(path.join(worktree, a.web)) + offset;
    servers.push(
      { name: `${a.key}-api`, cwd: a.api, cmd: ['bun', 'run', 'start:dev'], port: apiPort, logFile: path.join(logs, `${a.key}-api.log`), pid: null },
      { name: `${a.key}-web`, cwd: a.web, cmd: ['./node_modules/.bin/next', 'dev', '--port', String(webPort)], port: webPort, logFile: path.join(logs, `${a.key}-web.log`), pid: null },
    );
  }

  const session: Session = {
    name, branch, base, baseBranch, baseCommit: sh('git', ['rev-parse', 'HEAD'], { cwd: worktree }), worktree, offset, slot, createdAt: new Date().toISOString(),
    databases, dbContainer: container, servers, projects,
  };
  saveSession(session);

  if (!flags.get('no-start')) await start(name);
  else console.log(summary(readSession(name)));
}

// ───────────────────────────── start / stop / status ─────────────────────────────

async function start(name: string) {
  const s = readSession(name);
  for (const srv of s.servers) {
    if (alive(srv.pid)) { log(`${srv.name} already running (pid ${srv.pid})`); continue; }
    if (await portInUse(srv.port)) die(`Port ${srv.port} (${srv.name}) is already in use.`);
    const fd = openSync(srv.logFile, 'a');
    const env = { ...process.env }; delete env.PORT; delete env.NODE_ENV; // each server reads its own .env
    const child = spawn(srv.cmd[0], srv.cmd.slice(1), {
      cwd: path.join(s.worktree, srv.cwd), detached: true, stdio: ['ignore', fd, fd], env,
    });
    child.unref(); closeSync(fd);
    srv.pid = child.pid ?? null;
    saveSession(s);
    log(`started ${srv.name} :${srv.port} (pid ${srv.pid})`);
  }
  // wait for the ports
  const deadline = Date.now() + 120_000;
  const pending = new Set(s.servers.map((x) => x.name));
  while (pending.size && Date.now() < deadline) {
    for (const srv of s.servers) if (pending.has(srv.name) && (await portInUse(srv.port))) pending.delete(srv.name);
    if (pending.size) await Bun.sleep(1500);
  }
  if (pending.size) log(`⚠ not listening yet: ${[...pending].join(', ')} — check the logs`);
  console.log(summary(s, pending));
}

function stop(name: string) {
  const s = readSession(name);
  for (const srv of s.servers) { if (alive(srv.pid)) { log(`stopping ${srv.name}`); killGroup(srv.pid); } srv.pid = null; }
  saveSession(s);
}

function summary(s: Session, pending: Set<string> = new Set()): string {
  const by = Object.fromEntries(s.servers.map((x) => [x.name, x]));
  const row = (label: string, key: string) =>
    `  ${label.padEnd(10)} http://localhost:${by[key].port}${pending.has(key) ? '  (not up yet)' : ''}`;
  return [
    '',
    `Session:    ${s.name}   (slot ${s.slot}, ports +${s.offset})`,
    `Worktree:   ${s.worktree}`,
    `Branch:     ${s.branch}  (forked from ${s.baseBranch ?? s.base}; \`merge ${s.name}\` brings it back there)`,
    'Servers:',
    row('app web', 'app-web') + '        api: ' + `http://localhost:${by['app-api'].port}/apis/v1/docs`,
    row('template', 'template-web') + '        api: ' + `http://localhost:${by['template-api'].port}/apis/v1/docs`,
    row('Studio', 'studio-web') + '        api: ' + `http://localhost:${by['studio-api'].port}/apis/v1/docs`,
    `Databases:  ${s.databases.map((d) => `${d.source} → ${d.clone}`).join(', ')}`,
    `Logs:       ${path.join(WT_DIR, `${s.name}.logs`)}/`,
    '',
  ].join('\n');
}

async function status(name?: string) {
  const all = name ? [readSession(name)] : listSessions();
  if (!all.length) return console.log('No code-craft worktree sessions.');
  for (const s of all) {
    console.log(`\n${s.name}  ${s.worktree}`);
    for (const srv of s.servers) {
      const up = await portInUse(srv.port);
      console.log(`  ${srv.name.padEnd(14)} :${srv.port}  pid ${String(srv.pid ?? '-').padEnd(7)} ${up ? 'listening' : alive(srv.pid) ? 'starting' : 'down'}`);
    }
  }
}

// ───────────────────────────── down ─────────────────────────────

function down(name: string, flags: Map<string, string | true>) {
  const s = readSession(name);
  const dirty = sh('git', ['status', '--porcelain'], { cwd: s.worktree, allowFail: true });
  const ahead = sh('git', ['rev-list', '--count', `${s.baseBranch && isLocalBranch(s.baseBranch) ? s.baseBranch : s.baseCommit}..HEAD`], { cwd: s.worktree, allowFail: true });
  if ((dirty || Number(ahead) > 0) && !flags.get('force')) {
    die(`Worktree has ${dirty ? 'uncommitted changes' : ''}${dirty && Number(ahead) > 0 ? ' and ' : ''}${Number(ahead) > 0 ? `${ahead} commit(s) on ${s.branch}` : ''}. ` +
      `Merge/commit/stash them, or re-run with --force to discard the worktree (the branch itself is kept).`);
  }
  stop(name);
  if (!flags.get('keep-db')) {
    const pw = readFileSync(path.join(s.worktree, 'apps/api/.env'), 'utf8').match(/mysql:\/\/[^:]*:([^@]*)@/)?.[1] ?? '';
    for (const d of s.databases) { log(`dropping ${d.clone}`); mysqlIn(s.dbContainer, pw, `DROP DATABASE IF EXISTS \`${d.clone}\`;`, true); }
  }
  log('removing worktree (branch kept)');
  sh('git', ['worktree', 'remove', '--force', s.worktree], { cwd: ROOT });
  const deleted = spawnSync('git', ['branch', '-d', s.branch], { cwd: ROOT, encoding: 'utf8' }).status === 0; // -d: only if fully merged
  rmSync(path.join(WT_DIR, `${name}.logs`), { recursive: true, force: true });
  rmSync(sessionFile(name), { force: true });
  console.log(`Removed session "${name}". ${deleted ? `Branch ${s.branch} was merged and deleted.` : `Branch ${s.branch} is kept (not fully merged).`}`);
}

// ───────────────────────────── merge ─────────────────────────────

/** Bring the session branch back into the branch it was forked from (or --into). Never switches a checkout. */
function merge(name: string, flags: Map<string, string | true>) {
  const s = readSession(name);
  const target = (flags.get('into') as string) || s.baseBranch || die(`"${name}" was not forked from a branch. Pass --into <branch>.`);
  if (!isLocalBranch(target)) die(`Branch "${target}" does not exist.`);
  if (sh('git', ['status', '--porcelain'], { cwd: s.worktree })) {
    die(`The worktree has uncommitted changes, and merge only moves commits. Commit them on ${s.branch} first (in ${s.worktree}).`);
  }
  const ahead = Number(sh('git', ['rev-list', '--count', `${target}..${s.branch}`], { cwd: ROOT }));
  if (ahead === 0) log(`${s.branch} has nothing that ${target} lacks.`);
  else {
    // Dry run in the object store: nothing changes if it would conflict.
    const dry = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', target, s.branch], { cwd: ROOT, encoding: 'utf8' });
    if (dry.status !== 0) {
      die(`Merging ${s.branch} into ${target} would conflict:\n${dry.stdout}\nBring ${target} into ${s.branch} inside the worktree ` +
        `(\`git -C ${s.worktree} merge ${target}\`), resolve there, commit, then run merge again.`);
    }
    // Merge where the target branch is checked out; git forbids checking it out twice.
    const blocks = sh('git', ['worktree', 'list', '--porcelain'], { cwd: ROOT }).split('\n\n');
    const host = blocks.map((b) => ({ dir: b.match(/^worktree (.+)$/m)?.[1], br: b.match(/^branch refs\/heads\/(.+)$/m)?.[1] }))
      .find((b) => b.br === target)?.dir;
    if (host) {
      log(`merging ${s.branch} into ${target} (checked out at ${host})`);
      sh('git', ['merge', '--no-edit', ...(flags.get('no-ff') ? ['--no-ff'] : []), s.branch], { cwd: host });
    } else {
      log(`${target} is not checked out anywhere; fast-forwarding it`);
      sh('git', ['fetch', '.', `${s.branch}:${target}`], { cwd: ROOT }); // refuses anything but a fast-forward
    }
    log(`merged ${ahead} commit(s) into ${target}`);
  }
  if (flags.get('cleanup')) down(name, new Map());
  else console.log(`\nMerged ${s.branch} → ${target}. The replica is still running; end it with: down ${name}\n`);
}

// ───────────────────────────── cli ─────────────────────────────

const [cmd, ...rest] = process.argv.slice(2);
const flags = new Map<string, string | true>();
const pos: string[] = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) {
    const k = rest[i].slice(2);
    const next = rest[i + 1];
    if (['base', 'projects', 'into'].includes(k) && next) { flags.set(k, next); i++; } else flags.set(k, true);
  } else pos.push(rest[i]);
}

switch (cmd) {
  case 'up': await up(pos[0] ?? die('usage: up <name> [--base ref] [--carry-wip] [--projects a,b] [--no-start]'), flags); break;
  case 'start': await start(pos[0] ?? die('usage: start <name>')); break;
  case 'stop': stop(pos[0] ?? die('usage: stop <name>')); break;
  case 'status': await status(pos[0]); break;
  case 'merge': merge(pos[0] ?? die('usage: merge <name> [--into <branch>] [--no-ff] [--cleanup]'), flags); break;
  case 'down': down(pos[0] ?? die('usage: down <name> [--force] [--keep-db]'), flags); break;
  default: die('usage: up|start|stop|status|merge|down  (see SKILL.md)');
}
