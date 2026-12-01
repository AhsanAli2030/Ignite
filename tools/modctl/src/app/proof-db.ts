/**
 * Throwaway databases and test APIs: proof runs, regression sweeps and journeys never touch an app's own
 * database. A proof database is named `<app>_proof_<id>`, made by the run that uses it and dropped by name
 * afterwards (`dropThrowaway` refuses any other name).
 *
 *   const run = await throwawayApi(model, root, { scenarios: true });
 *   … run.base (http://localhost:<free port>/apis/v1) …
 *   await run.close();          // stops the API and drops the database
 *
 * A browser run keeps using the app's own web dev server and reroutes its API calls with `routeApi`.
 */
import { execa, type ResultPromise } from 'execa';
import { existsSync, openSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitForHttp } from './client';
import type { AppModel } from './model';
import { localBin } from './local-bin';
import { replicaSuffixOf, scopedDbName } from '../db-name';
import { isPgliteUrl } from './dialect';
import { applyPgliteSchema, pgliteDir } from './pglite-db';

export function readEnvUrl(root: string): string {
  const env = readFileSync(join(root, 'api', '.env'), 'utf8');
  const m = /^DATABASE_URL=["']?([^"'\s]+)["']?/m.exec(env);
  if (!m) throw new Error('api/.env has no DATABASE_URL');
  return m[1];
}

/** The app's API origin as its web app calls it (`NEXT_PUBLIC_API_URL`), e.g. http://localhost:3301 */
export function readWebApiOrigin(root: string, model: AppModel): string {
  const file = join(root, 'web', '.env.local');
  const env = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const m = /^NEXT_PUBLIC_API_URL=["']?([^"'\s]+)["']?/m.exec(env);
  return (m?.[1] ?? `http://localhost:${model.apiPort}`).replace(/\/$/, '');
}

function newestMtime(dir: string): number {
  let t = 0;
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!f.endsWith('.ts')) continue;
    t = Math.max(t, statSync(join(dir, f)).mtimeMs);
  }
  return t;
}

/** A built copy of the app's API on `port`, against `dbUrl`, with test hooks on and timers off. */
export async function startTestApi(
  root: string,
  port: number,
  dbUrl: string,
  extraEnv: Record<string, string> = {},
): Promise<{ base: string; stop: () => Promise<void> }> {
  const api = join(root, 'api');
  const main = join(api, 'dist', 'main.js');
  if (!existsSync(main) || statSync(main).mtimeMs < newestMtime(join(api, 'src'))) {
    console.log('  api: building …');
    // The package's own script: bun puts its node_modules/.bin on PATH. (`npx nest` cannot see
    // bun's isolated installs and goes looking for a registry package called "nest".)
    await execa('bun', ['run', 'build'], { cwd: api, stdio: 'inherit' });
  }
  const base = `http://localhost:${port}/apis/v1`;
  const log = join(tmpdir(), `modctl-test-api-${port}.log`);
  const fd = openSync(log, 'w');
  const child: ResultPromise = execa('node', [main], {
    cwd: api,
    // a test run signs up many people at once: no request budget (the sign-in lockout stays on, a test proves it)
    env: { ...process.env, PORT: String(port), DATABASE_URL: dbUrl, APP_TEST_HOOKS: 'true', APP_TIMERS: 'off', APP_RATE: 'off', ...extraEnv },
    stdio: ['ignore', fd, fd],
    reject: false,
  });
  try {
    await Promise.race([
      waitForHttp(`${base}/health`, 120_000),
      child.then(() => {
        throw new Error('the test API exited during startup');
      }),
    ]);
  } catch (err) {
    child.kill('SIGTERM');
    throw new Error(`${(err as Error).message}\n--- ${log} (tail) ---\n${readFileSync(log, 'utf8').split('\n').slice(-25).join('\n')}`);
  }
  return {
    base,
    stop: async () => {
      child.kill('SIGTERM');
      await child.catch(() => undefined);
    },
  };
}

/** True when nothing listens on this port (so a proof API may take it). */
export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, () => srv.close(() => resolve(true)));
  });
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, () => {
      const { port } = srv.address() as AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

/**
 * The name a proof database gets: `<app>_proof_<base36 time>` — the only names `dropThrowaway` will drop. `devUrl` is the
 * app's own DATABASE_URL: in a worktree replica its `_wt_<replica>` ending is kept (db-name.ts), so two checkouts' runs stay apart.
 */
export function proofDbName(app: string, devUrl = ''): string {
  return scopedDbName(app, `_proof_${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 2).toString(36)}`, replicaSuffixOf(devUrl));
}

export function withDatabase(url: string, db: string): string {
  // a file database: a proof database is a throwaway folder under the system's temp folder
  if (isPgliteUrl(url)) return `pglite:${join(tmpdir(), 'modctl-proof', db)}`;
  return url.replace(/\/[^/?]+(\?|$)/, `/${db}$1`);
}

/** Only a database this run made, by the name it gave it: never one that holds anyone's data. */
export async function dropThrowaway(root: string, url: string, name: string): Promise<void> {
  if (!/^[a-z0-9-]+_proof_[a-z0-9]+$/.test(name) && !/^[a-z0-9_-]+_proof_[a-z0-9]+_wt_[A-Za-z0-9_]+$/.test(name)) throw new Error(`refusing to drop "${name}": not a proof database`);
  if (isPgliteUrl(url)) {
    const dir = pgliteDir(join(root, 'api'), url);
    if (!dir.startsWith(join(tmpdir(), 'modctl-proof')) || !dir.endsWith(name)) throw new Error(`refusing to remove "${dir}": not a proof folder`);
    rmSync(dir, { recursive: true, force: true });
    rmSync(`${dir}.schema`, { recursive: true, force: true });
    return;
  }
  const drop = localBin(join(root, 'api'), 'prisma', ['db', 'execute', '--stdin']);
  await execa(drop.cmd, drop.args, { cwd: join(root, 'api'), env: { ...process.env, DATABASE_URL: url }, input: `DROP DATABASE \`${name}\`;`, stdout: 'ignore', stderr: 'inherit' });
}

/** Push the app's schema into `url` (a new proof database) and load its seed. */
export async function pushAndSeed(root: string, url: string): Promise<void> {
  const env = { ...process.env, DATABASE_URL: url };
  if (isPgliteUrl(url)) {
    await applyPgliteSchema(root, { url, reset: true });
    const seed = localBin(join(root, 'api'), 'tsx', ['prisma/seed.ts']);
    await execa(seed.cmd, seed.args, { cwd: join(root, 'api'), env, stdout: 'ignore', stderr: 'inherit' });
    return;
  }
  const push = localBin(join(root, 'api'), 'prisma', ['db', 'push']);
  await execa(push.cmd, push.args, { cwd: join(root, 'api'), env, stdout: 'ignore', stderr: 'inherit' });
  const seed = localBin(join(root, 'api'), 'tsx', ['prisma/seed.ts']);
  await execa(seed.cmd, seed.args, { cwd: join(root, 'api'), env, stdout: 'ignore', stderr: 'inherit' });
}

export interface ThrowawayApi {
  /** http://localhost:<port>/apis/v1 */
  base: string;
  /** http://localhost:<port> */
  origin: string;
  port: number;
  database: string;
  url: string;
  close: () => Promise<void>;
}

/**
 * A fresh proof database (schema pushed, seed loaded, scenarios replayed when asked) and the app's API on a free
 * port against it. `close()` stops the API and drops the database — call it in a `finally`.
 */
export async function throwawayApi(model: AppModel, root: string, opts: { scenarios?: boolean; env?: Record<string, string>; port?: number } = {}): Promise<ThrowawayApi> {
  const devUrl = readEnvUrl(root);
  const database = proofDbName(model.name, devUrl);
  const url = withDatabase(devUrl, database);
  // the app's own API port when it is free: then its web server's server-side reads reach the proof API too
  const port = opts.port && (await portIsFree(opts.port)) ? opts.port : await freePort();
  let api: { base: string; stop: () => Promise<void> } | undefined;
  const close = async () => {
    await api?.stop().catch(() => undefined);
    await dropThrowaway(root, url, database).catch((err) => console.error(`  could not drop the throwaway database ${database}: ${(err as Error).message}`));
  };
  try {
    console.log(`  proof db: ${database} (prisma db push + seed) …`);
    await pushAndSeed(root, url);
    api = await startTestApi(root, port, url, opts.env);
    if (opts.scenarios && model.seed.scenarios?.scenarios.length) {
      const { replayScenarios } = await import('./scenarios');
      if ((await replayScenarios(model, root, { port })) !== 0) throw new Error('scenario replay failed on the proof database');
    }
  } catch (err) {
    await close();
    throw err;
  }
  return { base: api.base, origin: `http://localhost:${port}`, port, database, url, close };
}

/**
 * Send a browser context's calls for the app's API (`from`, e.g. http://localhost:3301) to a throwaway API
 * (`to`, e.g. http://localhost:51234): the app's own web dev server keeps serving the pages.
 */
export async function routeApi(context: { route: (url: string, handler: (route: any) => unknown) => Promise<void> }, from: string, to: string): Promise<void> {
  await context.route(`${from}/**`, (route: any) => route.continue({ url: route.request().url().replace(from, to) }));
}
