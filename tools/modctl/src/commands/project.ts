/**
 * `modctl project <name>` — materialize a standalone generated project under
 * gen-projects/<name>: a clean chassis (the repo's apps/ tree minus every
 * installed module, stripped with modctl's own remove machinery), its own
 * env (DB name, ports), workspace registration, then `install --root` for
 * each requested module.
 *
 * Projects are gitignored (gen-projects/.gitignore) and share the repo's
 * node_modules via bun workspaces ("gen-projects/&ast;/&ast;"), so creation
 * costs one `bun install` and no dependency duplication.
 *
 *   modctl project shop --modules=amazonstore --web-port=3200 --api-port=3201
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { execa } from 'execa';
import { APPS, REPO, installedModules, resolveManifest } from '../manifests';
import { deleteFiles } from '../copy';
import { revertPins } from '../codemod';
import { runInstall } from './install';
import { projectDbName } from '../db-name';

export interface ProjectOpts {
  modules: string[];
  webPort: number;
  apiPort: number;
}

const NAME_RE = /^[a-z][a-z0-9-]*$/;

/** Dirs/files never copied into a project: dependencies, build output, and
 *  the real app's own env (projects get freshly written env files). */
/** What the app kit needs beyond the base project: the pieces from Studio's kit animate with it. */
export const WEB_PACKAGES: Record<string, string> = { motion: '^12.23.0' };

/** A project made before the kit needed these gets them when it is next generated. */
export async function ensureWebPackages(root: string): Promise<void> {
  const file = join(root, 'web', 'package.json');
  const deps = (JSON.parse(readFileSync(file, 'utf8')) as { dependencies?: Record<string, string> }).dependencies ?? {};
  if (Object.keys(WEB_PACKAGES).every((p) => deps[p])) return;
  patchJson(file, (json) => { Object.assign((json.dependencies ??= {}) as Record<string, string>, WEB_PACKAGES); });
  console.log('  deps:    bun install (the kit needs a package this project lacks) …');
  await execa('bun', ['install'], { cwd: REPO, stdio: 'inherit' });
}

/**
 * A generated app hides Next's dev indicator (the "N" badge): Studio shows the app live in its frames (the Build's live window, the App view),
 * where the badge is not the app's. Build and runtime errors still show. The base project's config is copied at create; a project made before
 * this gets it when it is next generated. Returns true when the config changed (the dev server restarts itself on it).
 */
export function ensureWebConfig(root: string): boolean {
  const proxied = ensureSameOrigin(root);
  return ensureNoDevBadge(root) || proxied;
}

/** The base project's same-origin API support (apps/web), for a project made before it had it. */
function ensureSameOrigin(root: string): boolean {
  const swap = (rel: string, from: string | RegExp, to: string, done: string) => {
    const file = join(root, 'web', rel);
    if (!existsSync(file)) return false;
    const src = readFileSync(file, 'utf8');
    const next = src.includes(done) ? src : src.replace(from, to);
    if (next === src) return false;
    writeFileSync(file, next, 'utf8');
    console.log(`  config:  web/${rel}: API on the web's own address when asked`);
    return true;
  };
  const config = swap('next.config.ts', 'const nextConfig: NextConfig = {\n', "const nextConfig: NextConfig = {\n  async rewrites() { return process.env.APP_API_PROXY ? [{ source: '/apis/:path*', destination: `${process.env.APP_API_PROXY}/apis/:path*` }] : []; },\n", 'APP_API_PROXY');
  const client = swap(join('src', 'lib', 'services', 'api-client.ts'), "constructor(baseUrl: string = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') {",
    "constructor(baseUrl: string = process.env.NEXT_PUBLIC_API_URL === '' && typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') {", 'window.location.origin :');
  const framed = swap('next.config.ts', "    return [{ source: '/media/:path*', headers: [{ key: 'Content-Security-Policy', value: 'sandbox' }] }];",
    "    return [{ source: '/media/:path*', headers: [{ key: 'Content-Security-Policy', value: 'sandbox' }] }, ...(process.env.STUDIO_FRAMED ? [{ source: '/:path*', headers: [{ key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' }, { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }] }] : [])];", 'STUDIO_FRAMED');
  return config || client || framed;
}

function ensureNoDevBadge(root: string): boolean {
  const file = join(root, 'web', 'next.config.ts');
  if (!existsSync(file)) return false;
  const src = readFileSync(file, 'utf8');
  const anchor = /(const nextConfig: NextConfig = \{\n)/;
  if (/\bdevIndicators\s*:/.test(src) || !anchor.test(src)) return false;
  writeFileSync(file, src.replace(anchor, `$1  // Studio shows the app in its own frames, where Next's dev badge is not the app's (errors still show).\n  devIndicators: false,\n`), 'utf8');
  console.log('  config:  web/next.config.ts: devIndicators off');
  return true;
}

/**
 * The API packages the app's engines need (rich text's sanitiser, markdown …: src/app/engines.ts). Packages modctl
 * added are listed under `codecraft.kitPackages`, so one the spec no longer needs is removed, and nothing else is.
 * Returns true when package.json changed (an install ran).
 */
export async function ensureApiPackages(root: string, wanted: { deps: Record<string, string>; devDeps: Record<string, string> }): Promise<boolean> {
  return ensureKitPackages(root, 'api', wanted);
}

/** The web side's engine packages (the rich text editor …), the same way. */
export async function ensureEnginePackages(root: string, deps: Record<string, string>): Promise<boolean> {
  return ensureKitPackages(root, 'web', { deps, devDeps: {} });
}

async function ensureKitPackages(root: string, side: 'api' | 'web', wanted: { deps: Record<string, string>; devDeps: Record<string, string> }): Promise<boolean> {
  const file = join(root, side, 'package.json');
  const json = JSON.parse(readFileSync(file, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; codecraft?: { kitPackages?: string[] } };
  const deps = json.dependencies ?? {};
  const devDeps = json.devDependencies ?? {};
  const ours = new Set(json.codecraft?.kitPackages ?? []);
  const want = new Set([...Object.keys(wanted.deps), ...Object.keys(wanted.devDeps)]);
  const missing = [...Object.entries(wanted.deps)].filter(([n]) => !deps[n]).length + [...Object.entries(wanted.devDeps)].filter(([n]) => !devDeps[n]).length;
  const stale = [...ours].filter((n) => !want.has(n));
  if (!missing && !stale.length) return false;
  patchJson(file, (j) => {
    const d = ((j.dependencies ??= {}) as Record<string, string>);
    const dd = ((j.devDependencies ??= {}) as Record<string, string>);
    for (const n of stale) {
      delete d[n];
      delete dd[n];
    }
    for (const [n, v] of Object.entries(wanted.deps)) if (!d[n]) d[n] = v;
    for (const [n, v] of Object.entries(wanted.devDeps)) if (!dd[n]) dd[n] = v;
    const cc = ((j.codecraft ??= {}) as { kitPackages?: string[] });
    cc.kitPackages = [...want].sort();
    if (!cc.kitPackages.length) delete cc.kitPackages;
    if (!Object.keys(cc).length) delete j.codecraft;
  });
  console.log(`  deps:    bun install (${side} engines: ${[...want].join(', ') || 'none'}${stale.length ? `; removed ${stale.join(', ')}` : ''}) …`);
  await execa('bun', ['install'], { cwd: REPO, stdio: 'inherit' });
  return true;
}

const COPY_EXCLUDE = new Set(['node_modules', '.next', 'dist', '.turbo', '.env', '.env.local']);

function patchJson(path: string, patch: (json: Record<string, unknown>) => void): void {
  const json = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  patch(json);
  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
}

/** The project's DATABASE_URL: the real app's server + credentials (apps/api/.env)
 *  with only the database name swapped, so projects reach whatever MySQL the
 *  developer already runs. Falls back to the README's root:root container. */
function projectDatabaseUrl(dbName: string): string {
  const fallback = `mysql://root:root@localhost:3306/${dbName}`;
  const envPath = join(APPS, 'api', '.env');
  if (!existsSync(envPath)) return fallback;
  const match = readFileSync(envPath, 'utf8').match(/^DATABASE_URL=["']?(mysql:\/\/[^"'\s]+?)["']?\s*$/m);
  if (!match) return fallback;
  // Swap the last path segment (the db name), keeping any ?query intact.
  return match[1].replace(/\/[^/?]*(\?.*)?$/, `/${dbName}$1`);
}

/** Replace (or append) a KEY=... line in dotenv-style text. */
function setEnvLine(text: string, key: string, value: string): string {
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, 'm');
  return re.test(text) ? text.replace(re, line) : `${text.trimEnd()}\n${line}\n`;
}

export async function runProjectCreate(name: string, opts: ProjectOpts): Promise<number> {
  const shell = await createProjectShell(name, opts);
  if (typeof shell === 'number') return shell;
  const { root, dbName } = shell;

  // ── 7. Install the requested modules into the project ──────────────────────
  for (const mod of opts.modules) {
    console.log('');
    const code = await runInstall(mod, { root });
    if (code !== 0) return code;
  }

  console.log(`\n✓ project ${name} ready.`);
  console.log(`  → bun --cwd gen-projects/${name} dev   (web :${opts.webPort} · api :${opts.apiPort} · db ${dbName})`);
  return 0;
}

/**
 * Steps 1–6 of `project`: a clean chassis copy under gen-projects/<name> with
 * its own DB name, ports, env files and workspace registration — no modules.
 * Shared by `project` (then installs catalog modules) and `app:create` (then
 * generates an app from a spec). Returns an exit code on refusal.
 */
export async function createProjectShell(
  name: string,
  opts: { webPort: number; apiPort: number; extraApiEnv?: Record<string, string>; db?: 'mysql' | 'pglite' },
): Promise<{ root: string; dbName: string } | number> {
  if (!NAME_RE.test(name)) {
    console.error(`✗ project name "${name}" must match ${NAME_RE}`);
    return 1;
  }
  const projectsDir = join(REPO, 'gen-projects');
  const root = join(projectsDir, name);
  if (existsSync(root)) {
    console.error(`✗ ${root} already exists.`);
    return 1;
  }
  // `<name>_db`; in a worktree replica `<name>_db_wt_<replica>`, so two checkouts' apps of one name never share a database
  const dbName = projectDbName(name);

  console.log(`project ${name} → gen-projects/${name}\n`);

  // ── 1. gen-projects/ is a gitignored holding pen ───────────────────────────
  mkdirSync(projectsDir, { recursive: true });
  const gitignore = join(projectsDir, '.gitignore');
  if (!existsSync(gitignore)) writeFileSync(gitignore, '*\n', 'utf8');

  // ── 2. Copy the chassis-bearing apps/ tree ─────────────────────────────────
  cpSync(APPS, root, {
    recursive: true,
    filter: (src) => !COPY_EXCLUDE.has(basename(src)),
  });
  console.log('  chassis: copied apps/ (sans deps/build/env)');

  // ── 3. Strip every installed module — modctl's own remove machinery,
  //       minus the DB steps (the project has no DB yet). Pins revert FIRST,
  //       across all modules, while every pin target still exists (a module's
  //       identity pin may live in another module's schema file — e.g.
  //       workforce's back-relation in attendance.prisma); files delete after.
  const strip: { mod: string; manifest: Awaited<ReturnType<typeof resolveManifest>> }[] = [];
  for (const mod of await installedModules()) {
    strip.push({ mod, manifest: await resolveManifest(mod) });
  }
  for (const { manifest } of strip) revertPins(manifest.pins, { apps: root });
  for (const { mod, manifest } of strip) {
    const { files } = deleteFiles(manifest.files, root);
    console.log(`  strip:   ${mod} (${files.length} file(s))`);
  }

  // ── 4. Identity: unique workspace names + per-project web port ─────────────
  patchJson(join(root, 'web', 'package.json'), (json) => {
    Object.assign((json.dependencies ??= {}) as Record<string, string>, WEB_PACKAGES);
    json.name = `${name}-web`;
    (json.scripts as Record<string, string>).dev = `next dev -p ${opts.webPort}`;
  });
  patchJson(join(root, 'api', 'package.json'), (json) => {
    json.name = `${name}-api`;
  });
  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify(
      {
        name: `${name}-project`,
        private: true,
        scripts: {
          // Every generated project shares the workspace's node_modules, so
          // they also share ONE generated Prisma client — whichever project
          // ran `prisma generate` last wins. Regenerating on dev makes
          // switching projects correct automatically. (Running two projects
          // at once still needs per-project client output — see the platform
          // roadmap.)
          dev: `bun --cwd api prisma:generate && concurrently -n web,api -c cyan,magenta "bun --cwd web dev" "bun --cwd api start:dev"`,
        },
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  // ── 5. Env: own DB + ports (from the copied .env.example dev defaults) ─────
  let apiEnv = readFileSync(join(root, 'api', '.env.example'), 'utf8');
  // pglite: a file database in api/pgdata (app/dialect.ts) — no server, nothing to create
  apiEnv = setEnvLine(apiEnv, 'DATABASE_URL', `"${opts.db === 'pglite' ? 'pglite:./pgdata' : projectDatabaseUrl(dbName)}"`);
  apiEnv = setEnvLine(apiEnv, 'PORT', String(opts.apiPort));
  for (const [k, v] of Object.entries(opts.extraApiEnv ?? {})) apiEnv = setEnvLine(apiEnv, k, v);
  writeFileSync(join(root, 'api', '.env'), apiEnv, 'utf8');
  let webEnv = readFileSync(join(root, 'web', '.env.example'), 'utf8');
  webEnv = setEnvLine(webEnv, 'NEXT_PUBLIC_API_URL', `http://localhost:${opts.apiPort}`);
  writeFileSync(join(root, 'web', '.env.local'), webEnv, 'utf8');
  console.log(`  env:     db=${dbName} api=:${opts.apiPort} web=:${opts.webPort}`);

  // ── 6. Workspace registration + one install for the whole repo ─────────────
  const rootPkg = join(REPO, 'package.json');
  let workspacesAdded = false;
  patchJson(rootPkg, (json) => {
    const ws = json.workspaces as string[];
    if (!ws.includes('gen-projects/*/*')) {
      ws.push('gen-projects/*/*');
      workspacesAdded = true;
    }
  });
  console.log(`  deps:    bun install${workspacesAdded ? ' (workspaces + gen-projects/*/*)' : ''} …`);
  await execa('bun', ['install'], { cwd: REPO, stdio: 'inherit' });
  return { root, dbName };
}

export { setEnvLine, patchJson };
