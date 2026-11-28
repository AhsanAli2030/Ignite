/**
 * Scenario replay: `seed/scenarios.json` is a list of business events
 * ("Alice orders earbuds 45 days ago, pays, it ships, she reviews it…")
 * replayed through the RUNNING API with the platform clock shifted to each
 * event's `at` — so every seeded order, payment, shipment and return passed
 * the real workflows, triggers, guards and notifications.
 *
 * Step:  { at?: "-45d+2h" | "-3d@19:00", as?: email, do: <what>, on?: <target>, with?: {...}, save?: alias, expect?: status }
 *   do:  register | checkout | timers | create:<Entity> | update:<Entity> | <workflow>.<action> | <procedure>
 *   on:  $alias[.path] | <Entity>:<field>=<value>
 * Each scenario runs once per database (one marker per scenario), so a re-run
 * resumes at the scenario that failed. Aliases (`save`) carry over to later scenarios in the same run.
 * A date or datetime input in `with` may be relative ("now+1d@10:00"): it is read against the step's clock.
 */
import { execa, type ResultPromise } from 'execa';
import { existsSync, openSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Session, ok, waitForHttp, type Res } from './client';
import { kebab, type AppModel } from './model';
import type { ScenarioStep } from './schema';
import { setupAdmin } from './setup-admin';

const DAY = 86_400_000;

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);

/** The day / hour / minute offsets of "-45d+2h" or "now+1d@10:00", in ms (the clock time after "@" aside). */
export function offsetMs(spec: string): number {
  let t = 0;
  for (const m of spec.matchAll(/([+-]?\d+)([dhms])(?![a-z])/g)) t += Number(m[1]) * { d: DAY, h: 3_600_000, m: 60_000, s: 1_000 }[m[2] as 'd' | 'h' | 'm' | 's'];
  return t;
}

/** "now", "-45d+2h", "now+1d@10:00": `from` moved by the offsets, then set to the local clock time after "@". */
export function shiftedTime(spec: string, from: number): number {
  const t = from + offsetMs(spec);
  const clock = /@(\d{1,2}):(\d{2})$/.exec(spec);
  if (!clock) return t;
  const day = new Date(t);
  day.setHours(Number(clock[1]), Number(clock[2]), 0, 0);
  return day.getTime();
}

export function parseOffset(at: string | undefined): number {
  if (!at || at === 'now') return 0;
  const now = Date.now();
  return shiftedTime(at, now) - now;
}

/** A relative date in a scenario's `with` (the seed catalog's syntax). */
const RELATIVE_DATE = /^(now([+-]\d+[dhm])*|([+-]\d+[dhm])+)(@\d{1,2}:\d{2})?$/;

export class Replayer {
  readonly sessions = new Map<string, Session>();
  readonly passwords = new Map<string, string>();
  readonly saved = new Map<string, any>();
  readonly admin: Session;
  /** the platform clock's current offset, as the last `at` set it */
  private offset = 0;

  constructor(
    readonly model: AppModel,
    readonly base: string,
    adminEmail: string,
    adminPassword: string,
  ) {
    this.admin = new Session(base, adminEmail);
    this.passwords.set(adminEmail, adminPassword);
    for (const u of model.seed.users?.users ?? []) this.passwords.set(u.email, u.password);
    this.sessions.set(adminEmail, this.admin);
  }

  private entityPath(name: string): string {
    const e = this.model.entity.get(name);
    if (!e) throw new Error(`unknown entity ${name}`);
    return `/${this.model.name}/${e.path}`;
  }

  /**
   * Who runs the business when no one is named: the admin, or, in an app whose accounts are looked after by a role of
   * its own (an OWNER, a MANAGER: `backend.auth.admin` without ADMIN), a seeded person in that role who signs in with a
   * password alone. The built-in ADMIN of such an app may do nothing but the test hooks, which keep using `admin`.
   */
  private managerSession?: Session;
  async manager(): Promise<Session> {
    const roles = this.model.auth?.admin ?? [];
    if (!roles.length || roles.includes('ADMIN')) return this.admin;
    if (this.managerSession) return this.managerSession;
    const required = new Set(this.model.auth?.twoFactor.require ?? []);
    const u = (this.model.seed.users?.users ?? []).find((x) => roles.includes(x.role) && !required.has(x.role));
    if (!u) return this.admin;
    this.managerSession = await this.session(u.email);
    return this.managerSession;
  }

  async session(email?: string): Promise<Session> {
    if (!email) return this.manager();
    // someone who isn't signed in
    if (email === 'anonymous') return new Session(this.base);
    let s = this.sessions.get(email);
    if (!s) {
      s = new Session(this.base, email);
      const pw = this.passwords.get(email);
      if (!pw) throw new Error(`no password known for ${email} (register them first)`);
      await s.login(email, pw);
      this.sessions.set(email, s);
    }
    return s;
  }

  /** `$alias.path` / plain values, recursively. */
  resolve(v: unknown): any {
    if (typeof v === 'string' && v.startsWith('$')) {
      const [alias, ...path] = v.slice(1).split('.');
      let cur = this.saved.get(alias);
      if (cur === undefined) throw new Error(`unknown alias ${alias}`);
      for (const p of path) cur = cur?.[p];
      return cur;
    }
    if (Array.isArray(v)) return v.map((x) => this.resolve(x));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.resolve(x)]));
    return v;
  }

  /** Record id for `on`. */
  async target(on: string | undefined): Promise<string> {
    if (!on) throw new Error('this step needs "on"');
    on = on.replace(/^ref:/, '');
    if (on.startsWith('$')) {
      const v = this.resolve(on);
      return typeof v === 'object' && v ? v.id : String(v);
    }
    // a demo row named by its own id (the seed's ids are `seed-<entity>-<n>`)
    if (/^seed-[a-z0-9]+(?:-[a-z0-9]+)*-\d+$/.test(on)) return on;
    const m = /^([A-Z][A-Za-z0-9]*):([a-zA-Z0-9]+)=(.+)$/.exec(on);
    if (!m) throw new Error(`bad target "${on}" (expected $alias, Entity:field=value or a seed id)`);
    const [, entity, field, value] = m;
    const reader = await this.manager();
    const page = ok(await reader.get(`${this.entityPath(entity)}?q=${encodeURIComponent(value)}&limit=50`), `find ${on}`);
    // a field the list's search doesn't cover is still found, by reading the rows
    const row = page.data.find((r: any) => String(r[field]) === value) ?? ok(await reader.get(`${this.entityPath(entity)}?limit=100`), `find ${on}`).data.find((r: any) => String(r[field]) === value);
    if (!row) throw new Error(`${on} not found`);
    return row.id;
  }

  async variantId(sku: string): Promise<string> {
    return this.target(`${this.model.checkout?.catalog.variant.entity ?? 'ProductVariant'}:${this.model.checkout?.catalog.variant.sku ?? 'sku'}=${sku}`);
  }

  async setClock(at: string | undefined): Promise<void> {
    this.offset = parseOffset(at);
    ok(await this.admin.post('/platform/test/clock', { offsetMs: this.offset }), 'set clock');
  }

  /** The step's date and datetime inputs (name → type): only those take relative dates, so a free-text "now" stays text. */
  private dateInputs(s: ScenarioStep): Map<string, string> {
    const isDate = (t: string) => t === 'date' || t === 'datetime';
    const of = (input: Record<string, { type: string }>) => new Map(Object.entries(input).filter(([, i]) => isDate(i.type)).map(([k, i]) => [k, i.type]));
    if (s.do.startsWith('create:') || s.do.startsWith('update:')) {
      return new Map((this.model.entity.get(s.do.slice(7))?.fields ?? []).filter((f) => isDate(f.type)).map((f) => [f.name, f.type]));
    }
    if (s.do.includes('.')) {
      const [wf, action] = s.do.split('.');
      const t = this.model.workflow.get(wf)?.transitions.find((x) => x.action === action);
      return t ? of(t.input) : new Map();
    }
    const p = this.model.procedure.get(s.do);
    return p ? of(p.input) : new Map();
  }

  /** A relative value for a `date` input: the calendar day it falls on in the app's time zone ("2026-10-30"). */
  private day(t: number): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: this.model.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  }

  /** Move the clock from where this run has it (`setClock` counts from now). */
  async moveClock(by: string): Promise<void> {
    this.offset += offsetMs(by);
    ok(await this.admin.post('/platform/test/clock', { offsetMs: this.offset }), 'move clock');
  }

  /**
   * A row's values as its API takes them: a link given by its name ("category": a saved row or an id, as a person writes
   * it) goes in its id column (`categoryId`).
   */
  withLinks(entity: string, values: Record<string, any>): Record<string, any> {
    const body = { ...values };
    for (const f of this.model.entity.get(entity)?.fields ?? []) {
      if (f.type !== 'relation' || f.many || !f.fk || f.fk === f.name || body[f.name] === undefined || body[f.fk] !== undefined) continue;
      const v = body[f.name];
      body[f.fk] = v && typeof v === 'object' ? v.id : v;
      delete body[f.name];
    }
    return body;
  }

  /** A step's values with its relative dates ("now+2d@10:00") made real, for the inputs that are dates. */
  withDates(s: ScenarioStep, values: Record<string, any>): Record<string, any> {
    const body = { ...values };
    const dates = this.dateInputs(s);
    for (const [k, v] of Object.entries(body)) {
      if (!dates.has(k) || typeof v !== 'string' || !RELATIVE_DATE.test(v)) continue;
      const t = shiftedTime(v, Date.now() + this.offset);
      body[k] = dates.get(k) === 'date' ? this.day(t) : new Date(t).toISOString();
    }
    return body;
  }

  /** The step, whatever it answers: the caller decides what counts as right. */
  async attempt(s: ScenarioStep): Promise<Res> {
    if (s.at !== undefined) await this.setClock(s.at);
    const who = await this.session(s.as);
    const body = this.withDates(s, this.resolve(s.with ?? {}));
    let res: Res;
    if (s.do === 'register' || s.do.startsWith('register:')) {
      // `register:<name>` signs up through one of several registrations
      const named = s.do.startsWith('register:') ? s.do.slice('register:'.length) : undefined;
      if (named !== undefined && !this.model.registrations.some((r) => r.name === named)) throw new Error(`unknown registration "${named}"`);
      const fresh = new Session(this.base, body.email);
      // the app's only or default sign-up has no name in its route
      const viaName = named !== undefined && this.model.registrations.length > 1 && this.model.registration?.name !== named;
      res = await fresh.post(`/${this.model.name}/account/register${viaName ? `/${kebab(named)}` : ''}`, body);
      if (res.status < 300) {
        // a role that confirms its email gets no session at sign-up: the link is followed (a test hook), then they sign in
        if ((res.body as { verify?: boolean } | undefined)?.verify) {
          ok(await this.admin.post(`/platform/test/users/${encodeURIComponent(String(body.email))}`, { verified: true }), 'confirm the sign-up email');
          await fresh.login(String(body.email), String(body.password));
        }
        this.sessions.set(body.email, fresh);
        this.passwords.set(body.email, body.password);
      }
    } else if (s.do === 'timers') {
      res = await this.admin.post('/platform/test/timers/run', {});
    } else if (s.do === 'checkout') {
      const items = await Promise.all((body.items as { sku: string; quantity: number }[]).map(async (i) => ({ variantId: await this.variantId(i.sku), quantity: i.quantity })));
      const ship = ok(await who.get(`/${this.model.name}/shop/${this.model.entity.get(this.model.checkout!.shipping.entity)!.path}?limit=50`), 'shipping methods');
      const method = ship.data.find((m: any) => m.code === body.shipping) ?? ship.data[0];
      let addressId = body.address;
      if (!addressId) {
        const addr = ok(await who.get(`${this.entityPath(this.model.checkout!.address.entity)}?limit=50`), 'addresses');
        addressId = (addr.data.find((a: any) => a.isDefault) ?? addr.data[0])?.id;
      }
      res = await who.post(`/${this.model.name}/checkout/place`, {
        checkoutKey: body.checkoutKey ?? crypto.randomUUID(),
        items,
        addressId,
        shippingMethodId: method?.id,
        paymentMethod: body.payment ?? 'CARD',
        ...(body.coupon ? { couponCode: body.coupon } : {}),
        ...(body.note ? { customerNote: body.note } : {}),
      });
    } else if (s.do.startsWith('create:')) {
      res = await who.post(this.entityPath(s.do.slice(7)), this.withLinks(s.do.slice(7), body));
    } else if (s.do.startsWith('update:')) {
      res = await who.patch(`${this.entityPath(s.do.slice(7))}/${await this.target(s.on)}`, this.withLinks(s.do.slice(7), body));
    } else if (s.do.includes('.')) {
      const [wfName, action] = s.do.split('.');
      const wf = this.model.workflow.get(wfName);
      if (!wf) throw new Error(`unknown workflow ${wfName}`);
      const { note, fields, ...input } = body;
      res = await who.post(`${this.entityPath(wf.subject)}/${await this.target(s.on)}/transition/${action}`, { note, input, fields });
    } else {
      const p = this.model.procedure.get(s.do);
      if (!p) throw new Error(`unknown step "${s.do}"`);
      if (p.subject) {
        const id = await this.target(s.on);
        // `lines` given by sku → the record's line ids
        for (const [k, inp] of Object.entries(p.input)) {
          if (inp.type !== 'lines' || !Array.isArray(body[k]) || !body[k].some((l: any) => l.sku)) continue;
          const rec = ok(await who.get(`${this.entityPath(p.subject)}/${id}`), 'load record');
          const include = inp.from.replace(/^\$row\./, '');
          body[k] = body[k].map((l: any) => ({ item: rec[include].find((x: any) => x.sku === l.sku)?.id, quantity: l.quantity }));
        }
        res = await who.post(`${this.entityPath(p.subject)}/${id}/actions/${p.kebab}`, body);
      } else res = await who.post(`/${this.model.name}/actions/${p.kebab}`, body);
    }
    return res;
  }

  async step(s: ScenarioStep): Promise<Res> {
    const res = await this.attempt(s);
    const expected = s.expect;
    const good = expected !== undefined ? res.status === expected : res.status >= 200 && res.status < 300;
    if (!good) throw new Error(`${s.do}${s.on ? ` on ${s.on}` : ''}: expected ${expected ?? '2xx'}, got ${res.status} ${JSON.stringify(res.body)}`);
    if (s.save) this.saved.set(s.save, res.body);
    return res;
  }
}

/** Start the project API (test hooks on, timers off) unless one already answers. */
export async function ensureApi(root: string, port: number): Promise<{ base: string; stop: () => Promise<void> }> {
  const base = `http://localhost:${port}/apis/v1`;
  try {
    const r = await fetch(`${base}/health`);
    if (r.ok) {
      const probe = await fetch(`${base}/platform/test/status`);
      if (probe.ok) return { base, stop: async () => undefined };
      throw new Error(`an API is already running on :${port} without APP_TEST_HOOKS=true — stop it first`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('APP_TEST_HOOKS')) throw err;
  }
  const log = join(tmpdir(), `modctl-api-${port}.log`);
  console.log(`  api: starting on :${port} (test hooks on, log ${log}) …`);
  const fd = openSync(log, 'w');
  const local = join(root, 'api', 'node_modules', '.bin', 'nest');
  const child: ResultPromise = execa(existsSync(local) ? local : 'npx', existsSync(local) ? ['start'] : ['nest', 'start'], {
    cwd: join(root, 'api'),
    env: { ...process.env, PORT: String(port), APP_TEST_HOOKS: 'true', APP_TIMERS: 'off' },
    stdio: ['ignore', fd, fd],
    reject: false,
  });
  let exited = false;
  void child.then(() => (exited = true));
  try {
    await Promise.race([
      waitForHttp(`${base}/health`, 180_000),
      child.then(() => {
        throw new Error('the API process exited during startup');
      }),
    ]);
  } catch (err) {
    if (!exited) child.kill('SIGTERM');
    const tail = readFileSync(log, 'utf8').split('\n').slice(-25).join('\n');
    throw new Error(`${(err as Error).message}\n--- ${log} (tail) ---\n${tail}`);
  }
  return {
    base,
    stop: async () => {
      child.kill('SIGTERM');
      await child.catch(() => undefined);
    },
  };
}

export async function replayScenarios(model: AppModel, root: string, opts: { port?: number } = {}): Promise<number> {
  const scenarios = model.seed.scenarios?.scenarios ?? [];
  if (!scenarios.length) return 0;
  // The test clock is ADMIN-only: a seeded ADMIN, else the chassis one (prisma/seed.ts).
  const admin = model.seed.users?.users.find((u) => u.role === 'ADMIN') ?? setupAdmin(root);
  let api: Awaited<ReturnType<typeof ensureApi>>;
  try {
    api = await ensureApi(root, opts.port ?? model.apiPort);
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`);
    return 1;
  }
  const r = new Replayer(model, api.base, admin.email, admin.password);
  try {
    await r.admin.login(admin.email, admin.password);
    let done = 0;
    const skippedAliases = new Map<string, string>();
    for (const sc of scenarios) {
      // One marker per scenario: a re-run skips finished scenarios and resumes at the failed one.
      const marker = `scenario-${slug(sc.name)}`;
      if (ok(await r.admin.get(`/platform/test/marker/${marker}`), 'marker').set) {
        for (const s of sc.steps) if ((s.do === 'register' || s.do.startsWith('register:')) && s.with?.email) r.passwords.set(String(s.with.email), String(s.with.password));
        // what it saved isn't known on a resumed run: a later scenario that names it says so (S18)
        for (const s of sc.steps) if (s.save) skippedAliases.set(s.save, sc.name);
        done++;
        continue;
      }
      // aliases carry from one scenario to the next (S18): "Alice books" can use the $alice an earlier one saved
      const uses = new Set([...JSON.stringify(sc.steps).matchAll(/"\$([a-zA-Z][a-zA-Z0-9]*)/g)].map((m) => m[1]));
      for (const name of uses) {
        if (r.saved.has(name) || sc.steps.some((x) => x.save === name)) continue;
        const from = skippedAliases.get(name);
        if (from) throw new Error(`scenario "${sc.name}" uses $${name}, which "${from}" saved — and that one already ran in this database. Replay the scenarios on a fresh database, or name the row by a key (Entity:field=value)`);
      }
      const t0 = Date.now();
      for (const [i, s] of sc.steps.entries()) {
        try {
          await r.step(s);
        } catch (err) {
          throw new Error(`scenario "${sc.name}" step ${i + 1} (${s.do}): ${(err as Error).message}`);
        }
      }
      ok(await r.admin.post(`/platform/test/marker/${marker}`, {}), 'set marker');
      console.log(`    ✓ ${sc.name} (${sc.steps.length} steps, ${Date.now() - t0} ms)`);
    }
    if (done) console.log(`  scenarios: ${done} of ${scenarios.length} already in this database — skipped`);
    await r.setClock('now');
    return 0;
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`);
    await r.setClock('now').catch(() => undefined);
    return 1;
  } finally {
    await api.stop();
  }
}
