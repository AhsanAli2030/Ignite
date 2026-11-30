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
 *   5. the spec's acceptance cases, `specs/<app>/acceptance.json` (./acceptance.ts)
 *
 * `--fresh` runs on a throwaway database made for this run and dropped after it (`<app>_proof_<id>`), for checks that
 * must not depend on anything left behind. `--out=<file>` writes the results as JSON for Studio.
 */
import { execa, type ResultPromise } from 'execa';
import { existsSync, openSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../manifests';
import { acceptanceCases } from './acceptance';
import { ok, Session, waitForHttp, type Res } from './client';
import { Diagnostics } from './diagnostics';
import { dispatchChecks } from './dispatch-checks';
import { browserDoStep, playSignUp, startBrowserProof, type BrowserProof } from './proof-journey';
import { dropThrowaway, freePort, proofDbName, readEnvUrl, startTestApi, withDatabase } from './proof-db';
import { replicaSuffixOf, scopedDbName } from '../db-name';
import { kebab, type AppModel, type EntityModel } from './model';
import { Replayer, replayScenarios } from './scenarios';
import type { ScenarioStep } from './schema';
import { localBin } from './local-bin';
import { setupAdmin } from './setup-admin';

export interface TestCase {
  id: string;
  name: string;
  run: (t: TestKit) => Promise<void>;
}

class Failure extends Error {}

/** The administrator a generated app's base seed keeps when it seeds none of its own (setup-admin.ts). */
export const chassisAdmin = (root: string) => setupAdmin(root);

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
  /**
   * Who reads and runs the app's business in the generic checks: the admin, or (A1) in a workspace app — where the
   * admin belongs to no workspace — a seeded member of a managing workspace role who signs in with a password alone.
   */
  async staff(): Promise<Session> {
    const ten = this.model.tenancy;
    // an app run by a role of its own (an OWNER): that person, not the built-in ADMIN who may do nothing here
    if (!ten) return this.r.manager();
    const required = new Set(this.model.auth?.twoFactor.require ?? []);
    const users = (this.model.seed.users?.users ?? []).map((u) => ({ email: u.email, role: Object.values(u.workspaces ?? {})[0] })).filter((u) => u.role && !required.has(u.role));
    const pick = users.find((u) => ten.manage.includes(u.role!)) ?? users[0];
    return pick ? this.session(pick.email) : this.admin;
  }
  /** The role a seeded account acts in: its own, or (A1) its role in its first workspace. */
  roleOf(email: string): string | undefined {
    const u = this.model.seed.users?.users.find((x) => x.email === email);
    return Object.values(u?.workspaces ?? {})[0] ?? u?.role;
  }
  get app(): string {
    return `/${this.model.name}`;
  }
  /** A session that isn't signed in. */
  anonymous(): new () => Session {
    const base = this.base;
    return class extends Session {
      constructor() {
        super(base);
      }
    };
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
      if (f?.type === 'decimal') return 1.5;
      if (f?.type === 'boolean') return false;
      if (f?.type === 'date' || f?.type === 'datetime') return new Date().toISOString();
      if (f?.type === 'enum') return f.values?.[0];
      if (f?.type === 'list') return f.of === 'enum' ? [f.values?.[0]] : f.of === 'int' ? [1] : f.of === 'file' ? [] : ['one'];
      if (f?.type === 'geo') return { lat: 51.5, lng: -0.12 };
      if (f?.type === 'json') return f.kind === 'address' ? { line1: '1 Test Street', city: 'Testville', country: 'GB' } : {};
      if (f?.type === 'secret') return '1234';
      if (f?.kind === 'email') return `${this.uid(name)}@example.com`;
      if (f?.kind === 'url') return 'https://example.org/test';
      if (f?.kind === 'phone') return '+442079460000';
      if (f?.kind === 'color') return '#336699';
      if (f?.kind === 'time') return '09:00';
      return `Test ${this.uid(name)}`.slice(0, 60);
    };
    const fields = Object.fromEntries(Object.entries(reg?.fields ?? {}).filter(([, f]) => f.required).map(([k]) => [k, sample(k)]));
    await this.step({ do: name === undefined || reg === this.model.registration ? 'register' : `register:${name}`, with: { email, password, ...fields, ...extra } });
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
    if (fm?.type === 'relation' && fm.fk && !fm.many) keys.add(fm.fk);
    // markdown is public with its HTML
    if (fm?.kind === 'markdown') keys.add(`${f}Html`);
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

/**
 * What belongs to one person: the rows a role's scope binds to them or, in an app that declared no scope for the role,
 * anything linked to a user or to a user's profile. A role with a scope has already said what's shared; one without
 * hasn't, and that's the bug these checks exist to catch.
 */
function personalEntities(model: AppModel, role: string): EntityModel[] {
  const scope = model.scopes?.find((s) => s.role === role);
  const exposed = model.entities.filter((e) => e.expose === 'crud');
  if (scope) return exposed.filter((e) => e.scopes.has(role) && e.name !== scope.principal);
  const profiles = new Set(exposed.filter((e) => e.fields.some((f) => f.type === 'relation' && f.target === 'User')).map((e) => e.name));
  return exposed.filter((e) => !profiles.has(e.name) && e.fields.some((f) => f.type === 'relation' && (f.target === 'User' || profiles.has(f.target!))));
}

/** The app's sign-ups for customers: only they can be made fresh and given nothing of their own. */
const customerSignUps = (model: AppModel) =>
  model.registrations
    .filter((r) => model.roles.some((x) => x.name === r.role && !x.staff))
    .map((r) => ({ role: r.role, name: r === model.registration ? undefined : r.name }));

/** J1: each sign-up page, played by a new person in a fresh browser (proof-journey.ts `playSignUp`). */
function signUpJourneys(model: AppModel, proof: BrowserProof): TestCase[] {
  return proof.offers
    .filter((o) => o.action.startsWith('auth.register'))
    .map((o, i) => {
      const route = o.action.split(':')[1];
      const reg = route ? model.registrations.find((r) => kebab(r.name) === route || r.name === route) : model.registration;
      const confirms = !!reg && !!model.auth?.verify.includes(reg.role);
      return {
        id: `J${i + 1}`,
        name: `a new person signs up on ${o.path} and lands ${confirms ? 'on "check your inbox"' : 'signed in'}, with no error on screen`,
        run: async () => {
          const wrong = await playSignUp(proof, o, confirms);
          if (wrong) throw new Error(wrong);
        },
      };
    });
}

function ownershipChecks(model: AppModel): TestCase[] {
  const app = `/${model.name}`;
  return [
    {
      id: 'G7',
      name: "two new customers can't see each other's rows or anyone else's",
      run: async (t) => {
        for (const { role, name } of customerSignUps(model)) {
          const a = (await t.register({}, name)).session;
          const b = (await t.register({}, name)).session;
          // a shared read (`reads: "all"`, a community's posts) is everyone's to see: G8 proves only its owner changes it
          for (const e of personalEntities(model, role).filter((x) => x.api.list.includes(role) && x.scopes.get(role)?.reads !== 'all')) {
            const of = async (s: Session) => {
              const res = await s.get(`${app}/${e.path}?limit=100`);
              t.assert(res.status < 500, `${role} GET ${e.path}: ${res.status}`);
              return res.status === 200 ? ((res.body as any).data as any[]).map((r) => r.id) : [];
            };
            const seen = await of(a);
            const others = new Set(await of(b));
            const both = seen.filter((id) => others.has(id));
            t.assert(!both.length, `two new ${role} accounts both see the same ${e.name} rows (${both.length}): a customer can read other people's records`);
          }
        }
      },
    },
    {
      id: 'G8',
      name: "a new customer can't open or act on somebody else's record",
      run: async (t) => {
        for (const { role, name } of customerSignUps(model)) {
          const stranger = (await t.register({}, name)).session;
          for (const e of personalEntities(model, role)) {
            if (!e.api.list.includes('ADMIN')) continue;
            const all: any[] = ok(await (await t.staff()).get(`${app}/${e.path}?limit=20`), `admin list ${e.name}`).data;
            // somebody else's: a sign-up may have made the stranger some rows of their own (a welcome thread)
            const own = e.api.list.includes(role) ? new Set(((await stranger.get(`${app}/${e.path}?limit=100`)).body?.data ?? []).map((r: { id: string }) => r.id)) : new Set<string>();
            const rows = all.filter((r) => !own.has(r.id));
            if (!rows.length) continue;
            const shared = e.scopes.get(role)?.reads === 'all';
            if (e.api.detail.includes(role) && !shared) {
              const res = await stranger.get(`${app}/${e.path}/${rows[0].id}`);
              t.assert(res.status === 403 || res.status === 404, `a new ${role} opened someone else's ${e.name}: ${res.status}`);
            }
            // readable by everyone, but changed only by its owner
            const text = e.fields.find((f) => (f.type === 'string' || f.type === 'text') && !f.system && !f.derived && e.ui.form.includes(f.name));
            if (shared && e.api.update.includes(role) && text) {
              const res = await stranger.patch(`${app}/${e.path}/${rows[0].id}`, { [text.name]: 'changed by a stranger' });
              t.assert(res.status === 403 || res.status === 404, `a new ${role} changed someone else's ${e.name}: ${res.status}`);
            }
            if (shared && e.api.delete.includes(role)) {
              const res = await stranger.del(`${app}/${e.path}/${rows[0].id}`);
              t.assert(res.status === 403 || res.status === 404, `a new ${role} deleted someone else's ${e.name}: ${res.status}`);
            }
            const wf = e.workflow ? model.workflow.get(e.workflow) : undefined;
            for (const tr of wf?.transitions.filter((x) => x.roles.includes(role)) ?? []) {
              const row = rows.find((r) => tr.from.includes(r.state));
              if (!row) continue;
              const res = await stranger.post(`${app}/${e.path}/${row.id}/transition/${tr.action}`, { note: 'test' });
              t.assert(res.status >= 400 && res.status < 500, `a new ${role} ran ${tr.action} on someone else's ${e.name}: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
            }
          }
        }
      },
    },
  ];
}

/** A different value of the same type, to prove a write was ignored. */
function other(v: unknown, type: string): unknown {
  if (type === 'int' || type === 'money') return (Number(v) || 0) + 7;
  if (type === 'boolean') return !v;
  if (type === 'string' || type === 'text') return `${String(v ?? '')}x`;
  return undefined;
}

function integrityChecks(model: AppModel): TestCase[] {
  const app = `/${model.name}`;
  const exposed = model.entities.filter((e) => e.expose === 'crud');
  return [
    {
      id: 'G9',
      name: 'server-owned fields refuse writes from the API',
      run: async (t) => {
        for (const e of exposed.filter((x) => x.api.update.includes('ADMIN') && x.api.detail.includes('ADMIN'))) {
          const fields = e.fields.filter((f) => f.system && other(0, f.type) !== undefined);
          if (!fields.length) continue;
          const row: any = ok(await (await t.staff()).get(`${app}/${e.path}?limit=1`), `list ${e.name}`).data[0];
          if (!row) continue;
          const before = ok(await (await t.staff()).get(`${app}/${e.path}/${row.id}`), `read ${e.name}`) as Record<string, unknown>;
          const body = Object.fromEntries(fields.filter((f) => before[f.name] !== undefined).map((f) => [f.name, other(before[f.name], f.type)]));
          if (!Object.keys(body).length) continue;
          const res = await (await t.staff()).patch(`${app}/${e.path}/${row.id}`, body);
          t.assert(res.status < 500, `PATCH ${e.name} with server-owned fields: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
          const after = ok(await (await t.staff()).get(`${app}/${e.path}/${row.id}`), `read ${e.name}`) as Record<string, unknown>;
          for (const k of Object.keys(body)) t.eq(after[k], before[k], `${e.name}.${k} after a client tried to write it`);
        }
      },
    },
    {
      id: 'G10',
      name: 'pressing the same action twice at once has at most one winner',
      run: async (t) => {
        for (const wf of model.workflows) {
          const e = model.entity.get(wf.subject)!;
          if (e.expose !== 'crud' || !e.api.list.includes('ADMIN')) continue;
          const simple = wf.transitions.filter((x) => x.roles.includes('ADMIN') && !Object.values(x.input).some((i) => (i as { required?: boolean }).required)).slice(0, 3);
          for (const tr of simple) {
            const rows: any[] = ok(await (await t.staff()).get(`${app}/${e.path}?state=${tr.from[0]}&limit=1`), `list ${e.name}`).data;
            if (!rows[0]) continue;
            const staff = await t.staff();
            const results = await Promise.all([1, 2].map(() => staff.post(`${app}/${e.path}/${rows[0].id}/transition/${tr.action}`, { note: 'test' })));
            const won = results.filter((r) => r.status >= 200 && r.status < 300).length;
            t.assert(results.every((r) => r.status < 500), `${wf.name}.${tr.action} pressed twice at once crashed: ${results.map((r) => r.status).join(', ')}`);
            t.assert(won <= 1, `${wf.name}.${tr.action} pressed twice at once succeeded ${won} times`);
          }
        }
      },
    },
  ];
}

/**
 * What people outside the business may not do to their own records (QA of 20 Studio apps, 2026-11-27): rewrite or
 * delete one after somebody else has moved it on (a picked-up ticket, a confirmed stay, a reviewed submission), or write
 * a value the server works out (a price, a total). Run as the seeded customers, on their own rows.
 */
function customerLockChecks(model: AppModel): TestCase[] {
  const app = `/${model.name}`;
  const outside = new Set(model.roles.filter((r) => !r.staff && !r.chassis).map((r) => r.name));
  const people = (model.seed.users?.users ?? []).filter((u) => outside.has(u.role));
  const firstOf = (role: string) => people.find((u) => u.role === role);
  return [
    {
      id: 'G11',
      name: "a customer can't rewrite or delete a record somebody else has moved on",
      run: async (t) => {
        for (const e of model.entities.filter((x) => x.expose === 'crud' && x.workflow && x.states?.length)) {
          const wf = model.workflow.get(e.workflow!);
          for (const role of [...new Set([...e.api.update, ...e.api.delete])].filter((r) => outside.has(r))) {
            // only where someone else moves it on: what a person keeps for themselves stays theirs to edit
            if (!wf?.transitions.some((tr) => tr.roles.some((r) => r !== role && r !== 'ADMIN'))) continue;
            if (e.ui.public.length || e.publicWhere) continue;
            const who = firstOf(role);
            if (!who) continue;
            const s = await t.session(who.email);
            const list = await s.get(`${app}/${e.path}?limit=100`);
            if (list.status !== 200) continue;
            const initial = e.initial ?? e.states![0];
            const row = ((list.body as any).data as any[]).find((r) => r.state && r.state !== initial && !(wf?.final ?? []).includes(r.state)) ?? ((list.body as any).data as any[]).find((r) => r.state && r.state !== initial);
            if (!row) continue;
            if (e.api.update.includes(role)) {
              const f = e.ui.form.map((n) => e.field.get(n)).find((x) => x && !x.system && other(row[x.name], x.type) !== undefined && row[x.name] !== undefined);
              if (f) {
                const res = await s.patch(`${app}/${e.path}/${row.id}`, { [f.name]: other(row[f.name], f.type) });
                t.assert(res.status >= 400 && res.status < 500, `${role} changed ${e.name}.${f.name} on a ${row.state} ${e.name} (${res.status}): once others act on it, it changes by its moves`);
              }
            }
            if (e.api.delete.includes(role)) {
              const res = await s.del(`${app}/${e.path}/${row.id}`);
              t.assert(res.status >= 400 && res.status < 500, `${role} deleted a ${row.state} ${e.name} (${res.status}): that skips its lifecycle`);
            }
          }
        }
      },
    },
    {
      id: 'G12',
      name: "a customer can't write a value the server works out",
      run: async (t) => {
        for (const e of model.entities.filter((x) => x.expose === 'crud')) {
          const fields = e.fields.filter((f) => (f.system || f.derived) && (f.type === 'money' || f.type === 'int'));
          if (!fields.length) continue;
          for (const role of e.api.update.filter((r) => outside.has(r))) {
            const who = firstOf(role);
            if (!who) continue;
            const s = await t.session(who.email);
            const list = await s.get(`${app}/${e.path}?limit=20`);
            const row = list.status === 200 ? ((list.body as any).data as any[])[0] : undefined;
            if (!row) continue;
            const body = Object.fromEntries(fields.filter((f) => row[f.name] !== undefined).map((f) => [f.name, other(row[f.name], f.type)]));
            if (!Object.keys(body).length) continue;
            const res = await s.patch(`${app}/${e.path}/${row.id}`, body);
            t.assert(res.status < 500, `${role} PATCH ${e.name} with server-worked values: ${res.status}`);
            const after = await s.get(`${app}/${e.path}/${row.id}`);
            if (after.status !== 200) continue;
            for (const k of Object.keys(body)) t.eq((after.body as any)[k], row[k], `${e.name}.${k} after ${role} tried to write it`);
          }
        }
      },
    },
  ];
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
            const rows = ok(await (await t.staff()).get(`${app}/${e.path}?state=${s}&limit=1`), `admin list ${e.name}`).data;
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
        // A1: a workspace member acts in its workspace role; a role that must use two-factor can't sign in with a password alone
        const required = new Set(model.auth?.twoFactor.require ?? []);
        for (const u of model.seed.users?.users ?? []) {
          const role = t.roleOf(u.email)!;
          if (!required.has(role)) accounts.push({ role, session: await t.session(u.email) });
        }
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
          const row = ok(await (await t.staff()).get(`${app}/${e.path}?limit=1`), `list ${e.name}`).data[0];
          if (!row) continue;
          for (const tr of wf.transitions.filter((x) => !x.http)) {
            const res = await (await t.staff()).post(`${app}/${e.path}/${row.id}/transition/${tr.action}`, {});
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
          const rows = ok(await (await t.staff()).get(`${app}/${e.path}?limit=25`), `list ${e.name}`).data;
          for (const row of rows) {
            const events: any[] = ok(await (await t.staff()).get(`${app}/${e.path}/${row.id}/history`), `history ${e.name}`);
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
          const rows: any[] = ok(await (await t.staff()).get(`${app}/${e.path}?limit=3`), `list ${e.name}`).data;
          const row = rows[rows.length - 1];
          if (!row) continue;
          for (const k of keys) {
            if (row[k.name] === null || row[k.name] === undefined) continue;
            const hit: any[] = ok(await (await t.staff()).get(`${app}/${e.path}?${k.name}=${encodeURIComponent(String(row[k.name]))}&limit=5`), `list ${e.name} by ${k.name}`).data;
            t.eq(
              hit.map((r) => r.id),
              [row.id],
              `${e.name}?${k.name}= finds that row alone`,
            );
          }
        }
      },
    },
    ...ownershipChecks(model),
    ...integrityChecks(model),
    ...customerLockChecks(model),
    ...dispatchChecks(model),
  ];
}

// ── harness (throwaway databases and test APIs live in proof-db.ts) ─────────────────────────

export async function runApiSuite(model: AppModel, root: string, opts: { only?: string; fresh?: boolean; out?: string; browser?: string; headed?: boolean } = {}): Promise<number> {
  if (!existsSync(root)) {
    console.error(`✗ gen-projects/${model.name} doesn't exist — run \`bun run app:create ${model.name}\` first.`);
    return 1;
  }
  // The test clock and timers are ADMIN-only: a seeded ADMIN, else the chassis one.
  const admin = model.seed.users?.users.find((u) => u.role === 'ADMIN') ?? chassisAdmin(root);
  const devUrl = readEnvUrl(root);
  // in a worktree replica both names carry the app database's `_wt_<replica>` ending (db-name.ts)
  const testDb = opts.fresh ? proofDbName(model.name, devUrl) : scopedDbName(model.name, '_test_db', replicaSuffixOf(devUrl));
  const testUrl = withDatabase(devUrl, testDb);
  // a run on its own database may be one of several at once: any free port will do
  const port = opts.fresh ? await freePort() : model.apiPort + 10;
  const t0 = Date.now();

  try {
    return await runOn(model, root, testDb, testUrl, port, admin, t0, opts);
  } finally {
    if (opts.fresh) await dropThrowaway(root, testUrl, testDb).catch((err) => console.error(`  could not drop the throwaway database ${testDb}: ${(err as Error).message}`));
  }
}

async function runOn(
  model: AppModel,
  root: string,
  testDb: string,
  testUrl: string,
  port: number,
  admin: { email: string; password: string },
  t0: number,
  opts: { only?: string; fresh?: boolean; out?: string; browser?: string; headed?: boolean },
): Promise<number> {
  console.log(`  test db: ${testDb} (prisma db push + seed) …`);
  const env = { ...process.env, DATABASE_URL: testUrl };
  const push = localBin(join(root, 'api'), 'prisma', ['db', 'push']);
  await execa(push.cmd, push.args, { cwd: join(root, 'api'), env, stdout: 'ignore', stderr: 'inherit' });
  const seed = localBin(join(root, 'api'), 'tsx', ['prisma/seed.ts']);
  await execa(seed.cmd, seed.args, { cwd: join(root, 'api'), env, stdout: 'ignore', stderr: 'inherit' });

  console.log(`  api: starting a test instance on :${port} …`);
  let api: Awaited<ReturnType<typeof startTestApi>>;
  try {
    api = await startTestApi(root, port, testUrl);
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`);
    return 1;
  }

  const results: { id: string; name: string; ok: boolean; ms: number; error?: string }[] = [];
  let closeProof: (() => Promise<void>) | undefined;
  try {
    if ((await replayScenarios(model, root, { port })) !== 0) return 1;

    const r = new Replayer(model, api.base, admin.email, admin.password);
    await r.admin.login(admin.email, admin.password);
    const kit = new TestKit(model, api.base, r);

    const suite = join(REPO, 'tools', 'modctl', 'test', 'app', `${model.name}.api.ts`);
    const appTests: TestCase[] = existsSync(suite) ? ((await import(suite)).tests as TestCase[]) : [];
    // `--browser=<web url>`: the main journeys, through the real screens, against this throwaway API
    const proof = opts.browser ? await startBrowserProof(model, root, { web: opts.browser, testApi: api.base, headed: opts.headed }) : undefined;
    closeProof = proof?.close;
    const all = proof
      ? [...signUpJourneys(model, proof), ...acceptanceCases(model, new Diagnostics(), { only: (c) => !!c.browser, doStep: browserDoStep(proof) })]
      : [...genericChecks(model), ...appTests, ...acceptanceCases(model, new Diagnostics())];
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
    await closeProof?.();
    await api.stop();
  }
  const failed = results.filter((x) => !x.ok);
  console.log(`\n${failed.length ? '✗' : '✓'} app:test ${model.name}: ${results.length - failed.length}/${results.length} passed in ${((Date.now() - t0) / 1000).toFixed(0)}s (database ${testDb})`);
  if (opts.out) writeFileSync(opts.out, `${JSON.stringify({ app: model.name, database: testDb, passed: results.length - failed.length, failed: failed.length, results }, null, 2)}\n`);
  return failed.length ? 1 : 0;
}
