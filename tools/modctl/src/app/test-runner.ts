/**
 * app:test — the API suite, run against an ISOLATED database (`<app>_test_db`)
 * through a second API instance (apiPort + 10, test hooks on, timers off):
 *
 *   1. prisma db push + seed into the test database. Never destructive: the
 *      tests create their own data, so they pass on a fresh or a reused DB.
 *   2. generic, spec-driven checks that hold for ANY app:
 *        - anonymous reads expose only `ui.public` fields (nested ones too)
 *        - rows outside `publicWhere` are invisible anonymously
 *        - list access follows `api.list` for every role
 *        - system-only actions have no HTTP route
 *        - every workflow subject's state equals its last history entry
 *   3. replay seed/scenarios.json (once per test database)
 *   4. the app's own business suite, `tools/modctl/test/app/<app>.api.ts`
 *      (`export const tests: TestCase[]`), if there is one
 */
import { execa, type ResultPromise } from 'execa';
import { existsSync, openSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../manifests';
import { ok, Session, waitForHttp, type Res } from './client';
import type { AppModel, EntityModel } from './model';
import { Replayer, replayScenarios } from './scenarios';
import type { ScenarioStep } from './schema';

export interface TestCase {
  id: string;
  name: string;
  run: (t: TestKit) => Promise<void>;
}

class Failure extends Error {}

/** Seeded by every project's chassis seed (prisma/seed.ts). */
export const CHASSIS_ADMIN = { email: 'admin@codecraft.dev', password: 'admin123', role: 'ADMIN' };

/** What a test gets: sessions per account, the scenario DSL, the clock, assertions. */
export class TestKit {
  private n = 0;
  readonly runId = Date.now().toString(36);

  constructor(
    readonly model: AppModel,
    readonly base: string,
    readonly r: Replayer,
  ) {}

  get admin(): Session {
    return this.r.admin;
  }
  get app(): string {
    return `/${this.model.name}`;
  }
  session(email?: string): Promise<Session> {
    return this.r.session(email);
  }
  /** A unique token for names, codes, slugs and emails. */
  uid(prefix = 't'): string {
    return `${prefix}-${this.runId}-${++this.n}`;
  }
  /** One scenario step (see scenarios.ts); asserts 2xx unless `expect` is given. */
  async step(s: ScenarioStep, save?: string): Promise<any> {
    const res = await this.r.step(s);
    if (save) this.r.saved.set(save, res.body);
    return res.body;
  }
  /** `as`: an account email, 'anonymous', or nothing for the admin. */
  async call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, as?: string): Promise<Res> {
    const s = as === 'anonymous' ? new Session(this.base) : await this.session(as);
    return s.req(method, path.startsWith('/') ? path : `${this.app}/${path}`, method === 'GET' || method === 'DELETE' ? undefined : (body ?? {}));
  }
  async get(path: string, as?: string): Promise<any> {
    return ok(await this.call('GET', path, undefined, as), `GET ${path}`);
  }
  async post(path: string, body?: unknown, as?: string): Promise<any> {
    return ok(await this.call('POST', path, body, as), `POST ${path}`);
  }
  async patch(path: string, body?: unknown, as?: string): Promise<any> {
    return ok(await this.call('PATCH', path, body, as), `PATCH ${path}`);
  }
  /** Expect an exact status; returns the body. */
  async status(expected: number, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, as?: string): Promise<any> {
    const res = await this.call(method, path, body, as);
    if (res.status !== expected) throw new Failure(`${method} ${path}: expected ${expected}, got ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
    return res.body;
  }
  /** Register a fresh principal through the registration capability (the default one, or `name`). */
  async register(extra: Record<string, unknown> = {}, name?: string): Promise<{ email: string; password: string; session: Session }> {
    const email = `${this.uid('user')}@example.com`;
    const password = 'test-pass-123';
    // Every required sign-up field gets a sample value of its principal field's type.
    const reg = name === undefined ? this.model.registration : this.model.registrations.find((r) => r.name === name);
    const principal = reg ? this.model.entity.get(reg.principal) : undefined;
    const sample = (name: string): unknown => {
      const f = principal?.field.get(name);
      if (f?.type === 'int' || f?.type === 'money') return 1;
      if (f?.type === 'boolean') return false;
      if (f?.type === 'date' || f?.type === 'datetime') return new Date().toISOString();
      if (f?.type === 'enum') return f.values?.[0];
      return `Test ${this.uid(name)}`.slice(0, 60);
    };
    const fields = Object.fromEntries(Object.entries(reg?.fields ?? {}).filter(([, f]) => f.required).map(([k]) => [k, sample(k)]));
    await this.step({ do: name === undefined ? 'register' : `register:${name}`, with: { email, password, ...fields, ...extra } });
    return { email, password, session: await this.session(email) };
  }
  async clock(at: string): Promise<void> {
    await this.r.setClock(at);
  }
  async timers(): Promise<any> {
    return ok(await this.admin.post('/platform/test/timers/run', {}), 'timers');
  }
  assert(cond: unknown, message: string): asserts cond {
    if (!cond) throw new Failure(message);
  }
  eq<T>(actual: T, expected: T, what: string): void {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Failure(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// ── generic checks ──────────────────────────────────────────────────────────────

function publicKeysOf(model: AppModel, e: EntityModel): Set<string> {
  const keys = new Set(['id', 'createdAt', ...e.ui.public]);
  for (const f of e.ui.public) {
    const fm = e.field.get(f);
    if (fm?.type === 'relation' && fm.fk) keys.add(fm.fk);
  }
  return keys;
}

/**
 * What a public read shows of a related row: its public fields, or — when it has none — its label fields
 * (the same rule the emitter's public select follows).
 */
function relatedKeysOf(e: EntityModel): Set<string> {
  return e.ui.public.length ? new Set(['id', ...e.ui.public]) : new Set(['id', ...e.label]);
}

/** Every key of a public row (and of nested public relations / includes) must be public. */
function leakedKeys(model: AppModel, e: EntityModel, row: Record<string, unknown>, path = e.name, allowedOverride?: Set<string>): string[] {
  const allowed = allowedOverride ?? publicKeysOf(model, e);
  const out: string[] = [];
  for (const [k, v] of Object.entries(row)) {
    const inv = e.inverses.find((i) => i.name === k);
    if (inv && Array.isArray(v)) {
      const child = model.entity.get(inv.source)!;
      for (const x of v.slice(0, 3)) out.push(...leakedKeys(model, child, x as Record<string, unknown>, `${path}.${k}[]`));
      continue;
    }
    if (!allowed.has(k)) {
      out.push(`${path}.${k}`);
      continue;
    }
    const fm = e.field.get(k);
    if (fm?.type === 'relation' && v && typeof v === 'object' && !fm.external) {
      const target = model.entity.get(fm.target!)!;
      out.push(...leakedKeys(model, target, v as Record<string, unknown>, `${path}.${k}`, relatedKeysOf(target)));
    }
  }
  return out;
}

function genericChecks(model: AppModel): TestCase[] {
  const app = `/${model.name}`;
  const exposed = model.entities.filter((e) => e.expose === 'crud');
  return [
    {
      id: 'G1',
      name: 'anonymous reads expose only ui.public fields',
      run: async (t) => {
        const anon = new Session(t.base);
        for (const e of exposed.filter((x) => x.ui.public.length)) {
          const list = ok(await anon.get(`${app}/shop/${e.path}?limit=20`), `public list ${e.name}`);
          for (const row of list.data) {
            const leaks = leakedKeys(model, e, row);
            t.assert(!leaks.length, `${e.name} leaks non-public keys: ${leaks.join(', ')}`);
          }
          const key = e.ui.publicKey ?? 'id';
          if (list.data[0]?.[key]) {
            const one = ok(await anon.get(`${app}/shop/${e.path}/${encodeURIComponent(list.data[0][key])}`), `public detail ${e.name}`);
            const leaks = leakedKeys(model, e, one);
            t.assert(!leaks.length, `${e.name} detail leaks non-public keys: ${leaks.join(', ')}`);
          }
        }
      },
    },
    {
      id: 'G2',
      name: 'rows outside publicWhere are invisible anonymously',
      run: async (t) => {
        const anon = new Session(t.base);
        for (const e of exposed.filter((x) => x.ui.public.length && x.states && x.publicWhere?.state)) {
          const allowed = ([] as string[]).concat(e.publicWhere!.state as string | string[]);
          const hidden = e.states!.filter((s) => !allowed.includes(s));
          const key = e.ui.publicKey ?? 'id';
          for (const s of hidden) {
            const rows = ok(await t.admin.get(`${app}/${e.path}?state=${s}&limit=1`), `admin list ${e.name}`).data;
            if (!rows[0]) continue;
            const res = await anon.get(`${app}/shop/${e.path}/${encodeURIComponent(rows[0][key])}`);
            t.eq(res.status, 404, `${s} ${e.name} via the public API`);
            const list = ok(await anon.get(`${app}/shop/${e.path}?limit=200`), `public list ${e.name}`);
            t.assert(!list.data.some((r: any) => r.id === rows[0].id), `${s} ${e.name} appears in the public list`);
          }
        }
      },
    },
    {
      id: 'G3',
      name: 'list access follows api.list for every role',
      run: async (t) => {
        const accounts: { role: string; session: Session }[] = [];
        for (const u of model.seed.users?.users ?? []) accounts.push({ role: u.role, session: await t.session(u.email) });
        if (model.registration) accounts.push({ role: model.registration.role, session: (await t.register()).session });
        for (const r of model.registrations.slice(1)) accounts.push({ role: r.role, session: (await t.register({}, r.name)).session });
        for (const { role, session } of accounts) {
          for (const e of exposed) {
            const res = await session.get(`${app}/${e.path}?limit=1`);
            const should = e.api.list.includes(role);
            t.assert(should ? res.status === 200 : res.status === 403, `${role} GET ${e.path}: expected ${should ? 200 : 403}, got ${res.status}`);
          }
        }
      },
    },
    {
      id: 'G4',
      name: 'system-only actions have no HTTP route',
      run: async (t) => {
        for (const wf of model.workflows) {
          const e = model.entity.get(wf.subject)!;
          const row = ok(await t.admin.get(`${app}/${e.path}?limit=1`), `list ${e.name}`).data[0];
          if (!row) continue;
          for (const tr of wf.transitions.filter((x) => !x.http)) {
            const res = await t.admin.post(`${app}/${e.path}/${row.id}/transition/${tr.action}`, {});
            t.eq(res.status, 404, `POST ${wf.name}.${tr.action} (system-only)`);
          }
        }
      },
    },
    {
      id: 'G5',
      name: "each workflow subject's state equals its last history entry",
      run: async (t) => {
        for (const wf of model.workflows) {
          const e = model.entity.get(wf.subject)!;
          const rows = ok(await t.admin.get(`${app}/${e.path}?limit=25`), `list ${e.name}`).data;
          for (const row of rows) {
            const events: any[] = ok(await t.admin.get(`${app}/${e.path}/${row.id}/history`), `history ${e.name}`);
            t.assert(events.length > 0, `${e.name} ${row.id} has no history`);
            // a `seed` entry marks the starting state; the state is the last transition's, when there is one
            const moves = events.filter((x) => x.action !== 'seed');
            const last = [...(moves.length ? moves : events)].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt) || 0).pop();
            t.eq(last.to, row.state, `${e.name} ${row.id} state vs last history entry`);
          }
        }
      },
    },
    {
      id: 'G6',
      name: 'a list matches a unique field exactly (what a page loading a record by it relies on)',
      run: async (t) => {
        for (const e of model.entity.values()) {
          if (!e.api.list.includes('ADMIN')) continue;
          const keys = e.fields.filter((f) => f.unique && (f.type === 'string' || f.type === 'int'));
          if (!keys.length) continue;
          // the last of a few rows, so the match can't be the list's first row by chance
          const rows: any[] = ok(await t.admin.get(`${app}/${e.path}?limit=3`), `list ${e.name}`).data;
          const row = rows[rows.length - 1];
          if (!row) continue;
          for (const k of keys) {
            if (row[k.name] === null || row[k.name] === undefined) continue;
            const hit: any[] = ok(await t.admin.get(`${app}/${e.path}?${k.name}=${encodeURIComponent(String(row[k.name]))}&limit=5`), `list ${e.name} by ${k.name}`).data;
            t.eq(
              hit.map((r) => r.id),
              [row.id],
              `${e.name}?${k.name}= finds that row alone`,
            );
          }
        }
      },
    },
  ];
}

// ── harness ────────────────────────────────────────────────────────────────────

function readEnvUrl(root: string): string {
  const env = readFileSync(join(root, 'api', '.env'), 'utf8');
  const m = /^DATABASE_URL=["']?([^"'\s]+)["']?/m.exec(env);
  if (!m) throw new Error('api/.env has no DATABASE_URL');
  return m[1];
}

function newestMtime(dir: string): number {
  let t = 0;
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!f.endsWith('.ts')) continue;
    t = Math.max(t, statSync(join(dir, f)).mtimeMs);
  }
  return t;
}

async function startTestApi(root: string, port: number, dbUrl: string): Promise<{ base: string; stop: () => Promise<void> }> {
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
    env: { ...process.env, PORT: String(port), DATABASE_URL: dbUrl, APP_TEST_HOOKS: 'true', APP_TIMERS: 'off' },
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

export async function runApiSuite(model: AppModel, root: string, opts: { only?: string } = {}): Promise<number> {
  if (!existsSync(root)) {
    console.error(`✗ gen-projects/${model.name} doesn't exist — run \`bun run app:create ${model.name}\` first.`);
    return 1;
  }
  // The test clock and timers are ADMIN-only: a seeded ADMIN, else the chassis one.
  const admin = model.seed.users?.users.find((u) => u.role === 'ADMIN') ?? CHASSIS_ADMIN;
  const devUrl = readEnvUrl(root);
  const testDb = `${model.name}_test_db`;
  const testUrl = devUrl.replace(/\/[^/?]+(\?|$)/, `/${testDb}$1`);
  const port = model.apiPort + 10;
  const t0 = Date.now();

  console.log(`  test db: ${testDb} (prisma db push + seed) …`);
  const env = { ...process.env, DATABASE_URL: testUrl };
  await execa('npx', ['prisma', 'db', 'push'], { cwd: join(root, 'api'), env, stdout: 'ignore', stderr: 'inherit' });
  await execa('npx', ['tsx', 'prisma/seed.ts'], { cwd: join(root, 'api'), env, stdout: 'ignore', stderr: 'inherit' });

  console.log(`  api: starting a test instance on :${port} …`);
  let api: Awaited<ReturnType<typeof startTestApi>>;
  try {
    api = await startTestApi(root, port, testUrl);
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`);
    return 1;
  }

  const results: { id: string; name: string; ok: boolean; ms: number; error?: string }[] = [];
  try {
    if ((await replayScenarios(model, root, { port })) !== 0) return 1;

    const r = new Replayer(model, api.base, admin.email, admin.password);
    await r.admin.login(admin.email, admin.password);
    const kit = new TestKit(model, api.base, r);

    const suite = join(REPO, 'tools', 'modctl', 'test', 'app', `${model.name}.api.ts`);
    const appTests: TestCase[] = existsSync(suite) ? ((await import(suite)).tests as TestCase[]) : [];
    const all = [...genericChecks(model), ...appTests];
    const only = opts.only?.split(',').map((s) => s.trim().toUpperCase());
    const selected = only ? all.filter((c) => only.includes(c.id.toUpperCase())) : all;
    console.log(`  running ${selected.length} test(s)${existsSync(suite) ? '' : ` (no ${model.name}.api.ts — generic checks only)`}\n`);

    for (const c of selected) {
      const started = Date.now();
      r.saved.clear();
      try {
        await c.run(kit);
        results.push({ id: c.id, name: c.name, ok: true, ms: Date.now() - started });
        console.log(`  ✓ ${c.id.padEnd(4)} ${c.name} (${Date.now() - started} ms)`);
      } catch (err) {
        const msg = (err as Error).message.split('\n')[0];
        results.push({ id: c.id, name: c.name, ok: false, ms: Date.now() - started, error: msg });
        console.log(`  ✗ ${c.id.padEnd(4)} ${c.name}\n         ${msg}`);
      } finally {
        await r.setClock('now').catch(() => undefined);
      }
    }
  } finally {
    await api.stop();
  }
  const failed = results.filter((x) => !x.ok);
  console.log(`\n${failed.length ? '✗' : '✓'} app:test ${model.name}: ${results.length - failed.length}/${results.length} passed in ${((Date.now() - t0) / 1000).toFixed(0)}s (database ${testDb})`);
  return failed.length ? 1 : 0;
}
