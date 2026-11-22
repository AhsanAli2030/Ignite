/**
 * Acceptance cases: `specs/<app>/acceptance.json`, the app's business rules written down as things that must happen,
 * with the numbers they must come to. `app:test` runs them against the real API: fresh sign-ups or seeded accounts act,
 * the clock moves, several people press the same button at once, and each answer is compared with what it should be.
 *
 * Each case makes its own people and rows, so cases don't depend on each other's order or on what ran before.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Diagnostics } from './diagnostics';
import { pointer, suggest } from './diagnostics';
import { kebab, type AppModel, type EntityModel } from './model';
import { AcceptanceFileSchema, type AcceptanceFile, type AcceptanceStep, type ScenarioStep } from './schema';
import type { TestCase, TestKit } from './test-runner';

export const ACCEPTANCE_FILE = 'acceptance.json';

export function loadAcceptance(model: AppModel, d: Diagnostics): AcceptanceFile | undefined {
  const path = join(model.specDir, ACCEPTANCE_FILE);
  if (!existsSync(path)) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    d.error(ACCEPTANCE_FILE, `invalid JSON: ${(err as Error).message}`);
    return undefined;
  }
  const parsed = AcceptanceFileSchema.safeParse(raw);
  if (!parsed.success) {
    for (const i of parsed.error.issues) d.error(`${ACCEPTANCE_FILE}${pointer(i.path)}`, i.message);
    return undefined;
  }
  return parsed.data;
}

/** What a saved name holds, where the step that saved it says: a row of a table, or a page of them. */
interface Saved {
  entity: EntityModel;
  list: boolean;
}

function savedFrom(model: AppModel, s: AcceptanceStep): Saved | undefined {
  const of = (entity: EntityModel | undefined, list: boolean) => (entity ? { entity, list } : undefined);
  if ('read' in s) return of(model.entity.get(s.read), false);
  if ('list' in s) return of(model.entity.get(s.list), true);
  const own = 'get' in s ? /^me\/(.+)$/.exec(s.get)?.[1] : undefined;
  return own === undefined ? undefined : of([...model.entity.values()].find((e) => kebab(e.name) === own), false);
}

/** Beyond its declared fields a row answers with its id, timestamps, state, each link's `<name>Id`, and the relations its detail includes. */
function hasField(e: EntityModel, name: string): boolean {
  const link = name.endsWith('Id') ? e.field.get(name.slice(0, -2)) : undefined;
  return e.field.has(name) || link?.type === 'relation' || ['id', 'state', 'createdAt', 'updatedAt', '_count'].includes(name) || e.inverses.some((i) => i.name === name) || name in e.detailInclude;
}

/** A wrong action name fails here, before anything is built, rather than as a confusing test failure later. */
export function checkAcceptance(model: AppModel, d: Diagnostics): void {
  const file = loadAcceptance(model, d);
  if (!file) return;
  const ids = new Set<string>();
  file.cases.forEach((c, i) => {
    const at = `${ACCEPTANCE_FILE}#/cases/${i}`;
    if (ids.has(c.id)) d.error(`${at}/id`, `two cases are called ${c.id}`);
    ids.add(c.id);
    const actors = { ...file.actors, ...c.actors };
    for (const [name, a] of Object.entries(actors)) {
      if ('role' in a && !model.role.has(a.role)) d.error(`${at}/actors/${name}`, `unknown role "${a.role}"${suggest(a.role, model.role)}`);
      if ('register' in a) {
        if (a.register === true && !model.registration) d.error(`${at}/actors/${name}`, 'this app has no sign-up');
        if (a.register !== true && !model.registrations.some((r) => r.name === a.register)) d.error(`${at}/actors/${name}`, `unknown registration "${a.register}"`);
      }
    }
    const who = (as: string | undefined, where: string) => {
      if (as && as !== 'anonymous' && !actors[as] && !as.includes('@')) d.error(`${where}/as`, `unknown actor "${as}"${suggest(as, Object.keys(actors))}`);
    };
    const needs = (s: { on?: string; with?: Record<string, unknown>; expect?: number | 'refused' }, input: Record<string, { required?: boolean }>, record: boolean, what: string, where: string) => {
      if (record && !s.on) d.error(`${where}/on`, `${what} acts on a record: give "on" (a saved row, or "get": "me/<entity>" for the person's own)`);
      // a case that expects a refusal may well be leaving something out on purpose
      if (isRefusal(s.expect)) return;
      for (const [k, i] of Object.entries(input)) if (i.required && s.with?.[k] === undefined) d.error(`${where}/with`, `${what} needs "${k}"`);
    };
    const doStep = (s: { do: string; as?: string; on?: string; with?: Record<string, unknown>; expect?: number | 'refused' }, where: string) => {
      who(s.as, where);
      if (s.do === 'register' || s.do === 'timers' || s.do.startsWith('register:')) return;
      const entity = /^(create|update):(.+)$/.exec(s.do)?.[2];
      if (entity) {
        const e = model.entity.get(entity);
        if (!e) d.error(`${where}/do`, `unknown entity "${entity}"${suggest(entity, model.entity.keys())}`);
        // a new row needs every value its form requires: what the server fills (a stamp, a number, a slug, the owner
        // link of whoever makes it) aside
        else if (s.do.startsWith('create:') && !isRefusal(s.expect)) {
          const principals = new Set((model.scopes ?? []).map((x) => x.principal));
          const missing = e.fields.filter((f) =>
            !f.optional && f.default === undefined && !f.dynamicDefault && !f.system && !f.derived && !f.many &&
            f.kind !== 'slug' && f.kind !== 'code' && f.type !== 'boolean' &&
            !(f.type === 'relation' && (f.target === 'User' || principals.has(f.target ?? ''))) &&
            s.with?.[f.name] === undefined && (f.fk === undefined || s.with?.[f.fk] === undefined));
          if (missing.length) d.error(`${where}/with`, `${s.do} needs ${missing.map((f) => `"${f.name}"`).join(', ')} (a new ${entity} can't be made without ${missing.length === 1 ? 'it' : 'them'})`);
        }
        return;
      }
      if (s.do.includes('.')) {
        const [wf, action] = s.do.split('.');
        const w = model.workflow.get(wf);
        const t = w?.transition.get(action);
        if (!w) d.error(`${where}/do`, `unknown workflow "${wf}"${suggest(wf, model.workflow.keys())}`);
        else if (!t && model.procedure.has(action)) d.error(`${where}/do`, `"${action}" is a procedure: write it alone, as "${action}"`);
        else if (!t) d.error(`${where}/do`, `${wf} has no action "${action}"${suggest(action, w.transition.keys())}`);
        else {
          // a demo row is shared by every case, and the cases before this one move it too: its state is whatever they
          // left, never what this case expects. A move acts on a row the case made itself
          if (s.on && !s.on.startsWith('$')) {
            d.behaviour(`${where}/on`, 'shared-demo-row', `${s.do} acts on ${s.on}, a demo row every case shares (others move it too, so its state isn't what this case expects): make the row in this case first ("do": "create:${w.subject}", "save": "<name>"; add what it needs the same way) and act on "$<name>"`);
          }
          needs(s, t.input as Record<string, { required?: boolean }>, true, s.do, where);
          if (t.note === 'required' && s.with?.note === undefined && !isRefusal(s.expect)) d.error(`${where}/with`, `${s.do} needs a note: put "note" in "with"`);
        }
        return;
      }
      const p = model.procedure.get(s.do);
      if (!p) d.error(`${where}/do`, `unknown action "${s.do}"${suggest(s.do, model.procedure.keys())}`);
      else needs(s, p.input as Record<string, { required?: boolean }>, !!p.subject, s.do, where);
    };
    // a row named as `ref:Entity:field=value` has to be one the demo starts with
    const refs = (v: unknown, where: string): void => {
      if (typeof v === 'string') {
        const m = /^ref:([A-Z][A-Za-z0-9]*):([a-zA-Z0-9]+)=(.+)$/.exec(v);
        if (!m) return;
        const rows = (model.seed.catalog?.[m[1]] as Record<string, unknown>[] | undefined) ?? [];
        if (rows.length && !rows.some((r) => String(r[m[2]]) === m[3])) {
          const have = rows.slice(0, 6).map((r) => String(r[m[2]]));
          d.error(where, `${m[1]} has no row with ${m[2]} "${m[3]}" in the demo data: use one of ${have.join(', ')}`);
        }
      } else if (Array.isArray(v)) v.forEach((x, i) => refs(x, `${where}/${i}`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) refs(x, `${where}/${k}`);
    };
    const saved = new Map<string, Saved>();
    const reads = new Set<string>();
    const pathOk = (path: unknown, where: string) => {
      if (typeof path !== 'string' || !path.startsWith('$')) return;
      const [alias, ...rest] = path.slice(1).split('.');
      if (reads.has(alias) && rest[0] !== 'data' && rest[0] !== 'total') d.error(where, `a read's rows are in "data": write "$${alias}.data.0.${rest.join('.')}"`);
      const held = saved.get(alias);
      if (!held) return;
      const field = held.list ? (rest[0] === 'data' ? rest[2] : undefined) : rest[0];
      if (field !== undefined && !hasField(held.entity, field)) d.error(where, `${held.entity.name} has no field "${field}"${suggest(field, held.entity.field.keys())}`);
    };
    c.steps.forEach((s, j) => {
      const where = `${at}/steps/${j}`;
      refs(s, where);
      if ('save' in s && s.save) {
        if ('get' in s && s.get.startsWith('reads/')) reads.add(s.save);
        else reads.delete(s.save);
        const held = savedFrom(model, s);
        if (held) saved.set(s.save, held);
        else saved.delete(s.save);
      }
      if ('check' in s) {
        (s.check ?? []).forEach((k, n) => {
          if (typeof k.equals === 'string' && /^now([+-]\d+[dhm])*(@\d{1,2}:\d{2})?$/.test(k.equals)) d.error(`${where}/check/${n}/equals`, 'a stored time reads back as a full moment, so it never equals "now+…": compare it with `gt`, `gte`, `lt` or `lte` against a saved value');
          if (typeof k.equals === 'string' && /\.(jpe?g|png|gif|webp|pdf|heic)$/i.test(k.equals)) d.error(`${where}/check/${n}/equals`, 'a stored file is saved under a new name: check that it is there (`"isNull": false`), not its name');
          pathOk(k.path, `${where}/check/${n}/path`);
          pathOk(k.equals, `${where}/check/${n}/equals`);
        });
      }
      if ('parallel' in s) {
        s.parallel.forEach((x, k) => doStep(x, `${where}/parallel/${k}`));
        if (s.wins > s.parallel.length) d.error(`${where}/wins`, `only ${s.parallel.length} can win`);
      } else if ('do' in s) doStep(s, where);
      else if ('read' in s || 'list' in s) {
        who(s.as, where);
        const name = 'read' in s ? s.read : s.list;
        if (!model.entity.has(name)) d.error(where, `unknown entity "${name}"${suggest(name, model.entity.keys())}`);
      } else if ('get' in s || 'post' in s) {
        who(s.as, where);
        const own = 'get' in s ? /^me\/(.+)$/.exec(s.get)?.[1] : undefined;
        const profiles = [...new Set([...(model.scopes ?? []).map((x) => x.principal), ...model.registrations.map((x) => x.principal)])].map((n) => kebab(n));
        if (own !== undefined && !profiles.includes(own)) d.error(`${where}/get`, `no route "me/${own}": a person's own row is ${profiles.map((p) => `"me/${p}"`).join(' or ') || 'not available in this app'}`);
        const read = 'get' in s && s.get.startsWith('reads/') ? s.get.slice('reads/'.length) : undefined;
        if (read !== undefined) {
          const r = model.reads.get(read);
          if (!r) d.error(`${where}/get`, `no read "${read}"${suggest(read, model.reads.keys())} (the reads are: ${[...model.reads.keys()].join(', ') || 'none'})`);
          else for (const [k, i] of Object.entries(r.input)) if (i.required && (s as { query?: Record<string, unknown> }).query?.[k] === undefined) d.error(`${where}/query`, `${read} needs "${k}"`);
        }
      }
    });
  });
}

function fill(v: unknown, uid: string, n = 0): unknown {
  if (typeof v === 'string') return v.replaceAll('{uid}', uid).replaceAll('{n}', String(n));
  if (Array.isArray(v)) return v.map((x) => fill(x, uid, n));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, uid, n)]));
  return v;
}

/** `ref:RideType:name=Economy` anywhere in a value: the id of that existing row, so a case can name real data without knowing its id. */
async function resolveRefs(v: unknown, r: TestKit['r']): Promise<unknown> {
  if (typeof v === 'string') {
    const m = /^ref:([A-Z][A-Za-z0-9]*:[a-zA-Z0-9]+=.+)$/.exec(v);
    return m ? r.target(m[1]) : v;
  }
  if (Array.isArray(v)) return Promise.all(v.map((x) => resolveRefs(x, r)));
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await resolveRefs(x, r)])));
  return v;
}

type Check = NonNullable<Extract<AcceptanceStep, { check?: unknown }>['check']>[number];

const TURNED_AWAY = [401, 403, 404];

/** Whether a step answered what it should. 403 and 404 both turn someone away; which one depends on whether the app admits the row exists. */
export const isRefusal = (expect: number | 'refused' | undefined): boolean => expect === 'refused' || (typeof expect === 'number' && expect >= 400);

const answered = (status: number, expect: number | 'refused' | undefined) =>
  expect === undefined ? status >= 200 && status < 300 : expect === 'refused' ? [400, 401, 403, 404, 409].includes(status) : status === expect || (TURNED_AWAY.includes(expect) && TURNED_AWAY.includes(status));

function compare(c: Check, value: unknown, what: string, t: TestKit): void {
  const shown = JSON.stringify(value);
  if (c.equals !== undefined) t.eq(value, c.equals, what);
  if (c.ne !== undefined) t.assert(JSON.stringify(value) !== JSON.stringify(c.ne), `${what}: expected something other than ${JSON.stringify(c.ne)}`);
  const n = Number(value);
  if (c.gt !== undefined) t.assert(n > c.gt, `${what}: expected more than ${c.gt}, got ${shown}`);
  if (c.gte !== undefined) t.assert(n >= c.gte, `${what}: expected at least ${c.gte}, got ${shown}`);
  if (c.lt !== undefined) t.assert(n < c.lt, `${what}: expected less than ${c.lt}, got ${shown}`);
  if (c.lte !== undefined) t.assert(n <= c.lte, `${what}: expected at most ${c.lte}, got ${shown}`);
  if (c.isNull !== undefined) t.assert((value === null || value === undefined) === c.isNull, `${what}: expected ${c.isNull ? 'nothing' : 'a value'}, got ${shown}`);
  if (c.length !== undefined) t.assert(Array.isArray(value) && value.length === c.length, `${what}: expected ${c.length} item(s), got ${Array.isArray(value) ? value.length : shown}`);
  if (c.contains !== undefined) t.assert(String(value).includes(c.contains), `${what}: expected it to mention "${c.contains}", got ${shown}`);
}

/** Plays one `do` step some other way (through the real screens). `to`: the record it acts on, when it acts on one. */
export type DoStep = (s: ScenarioStep & { actorName?: string; to?: string }, t: TestKit, r: TestKit['r']) => Promise<{ status: number; body: any }>;

export function acceptanceCases(model: AppModel, d: Diagnostics, opts: { only?: (c: { browser?: boolean }) => boolean; doStep?: DoStep } = {}): TestCase[] {
  const file = loadAcceptance(model, d);
  if (!file) return [];
  return file.cases.filter((c) => !opts.only || opts.only(c)).map((c) => ({
    id: c.id,
    name: c.title,
    run: async (t: TestKit) => {
      const r = t.r;
      const uid = t.uid('c');
      // this case's own number, 3 and up: a day (`now+{n}d`) no other case uses, for people the cases share
      const caseNo = file.cases.findIndex((x) => x.id === c.id) + 3;
      const emails = new Map<string, string>();
      const used = new Map<string, number>();
      for (const [name, a] of Object.entries({ ...file.actors, ...c.actors })) {
        let email: string;
        if ('seed' in a) email = a.seed;
        else if ('role' in a) {
          const of = (model.seed.users?.users ?? []).filter((u) => u.role === a.role);
          const n = used.get(a.role) ?? 0;
          used.set(a.role, n + 1);
          t.assert(of.length, `no seeded ${a.role} account for actor "${name}"`);
          // more actors than seeded accounts: the same person plays both
          email = (of[n] ?? of[0]).email;
        } else email = (await t.register(fill(a.with ?? {}, uid, caseNo) as Record<string, unknown>, a.register === true ? undefined : a.register)).email;
        emails.set(name, email);
        const me = await (await t.session(email)).get('/auth/me');
        r.saved.set(name, { email, ...(me.body as object) });
      }
      const as = (x: string | undefined) => (x && emails.get(x)) ?? x;
      // where each person last said they were: a real phone says it again every few seconds, so while a browser plays the
      // case (slower than an API call) the same is done here, or a driver would go stale mid-ride
      const pings = new Map<string, Record<string, unknown>>();
      const keepPinging = async () => {
        if (!opts.doStep) return;
        for (const [email, body] of pings) await (await t.session(email)).post(`/${model.name}/dispatch/position`, body);
      };
      // what a value is compared with can be written like any other value: a saved one, an existing row, or {uid}
      const wanted = async (v: unknown) => r.resolve(await resolveRefs(fill(v, uid, caseNo), r));
      const checks = async (list: Check[] | undefined, where: string) => {
        for (const k of list ?? []) {
          const equals = await wanted(k.equals);
          t.assert(k.equals === undefined || equals !== undefined, `${where}: there is nothing at ${JSON.stringify(k.equals)} to compare with`);
          compare({ ...k, equals, ne: await wanted(k.ne) }, r.resolve(k.path), `${where} ${k.path}`, t);
        }
      };
      for (const [i, s] of c.steps.entries()) {
        const at = `step ${i + 1}`;
        if ('clock' in s) await r.moveClock(s.clock);
        else if ('parallel' in s) {
          const results = await Promise.all(s.parallel.map(async (x) => r.attempt({ ...x, as: as(x.as), with: (await resolveRefs(fill(x.with, uid, caseNo), r)) as Record<string, unknown> } as ScenarioStep)));
          const won = results.filter((x) => x.status >= 200 && x.status < 300).length;
          const broke = results.find((x) => x.status >= 500);
          if (broke) t.assert(false, `${at}: one of the simultaneous requests crashed: ${broke.status} ${JSON.stringify(broke.body).slice(0, 300)}`);
          t.eq(won, s.wins, `${at}: how many of the ${results.length} simultaneous requests succeeded (statuses ${results.map((x) => x.status).join(', ')})`);
        } else if ('do' in s) {
          const step = { ...s, as: as(s.as), with: await resolveRefs(fill(s.with, uid, caseNo), r) } as ScenarioStep;
          if (s.do !== 'timers') await keepPinging();
          const isAction = s.do !== 'timers' && !s.do.startsWith('register') && !s.do.startsWith('create:') && !s.do.startsWith('update:');
          const res = opts.doStep && isAction ? await opts.doStep({ ...step, with: r.withDates(step, r.resolve(step.with ?? {})), actorName: s.as, to: s.on ? await r.target(s.on) : undefined }, t, r) : await r.attempt(step);
          const good = answered(res.status, s.expect);
          t.assert(good, `${at} (${s.do}): expected ${s.expect ?? '2xx'}, got ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
          if (s.save) r.saved.set(s.save, res.body);
          await checks(s.check, at);
        } else if ('get' in s || 'post' in s) {
          const who = as(s.as);
          const session = who === 'anonymous' ? new (t.anonymous())() : await t.session(who);
          const values = async (o: unknown) => r.resolve(await resolveRefs(fill(o ?? {}, uid, caseNo), r)) as Record<string, unknown>;
          if ('post' in s && s.post === 'dispatch/position' && who && who !== 'anonymous') pings.set(who, await values(s.with));
          const res =
            'get' in s
              ? await session.get(`/${model.name}/${s.get}?${new URLSearchParams(Object.entries(await values(s.query)).map(([k, v]) => [k, String(v)])).toString()}`)
              : await session.post(`/${model.name}/${s.post}`, await values(s.with));
          const route = 'get' in s ? `GET ${s.get}` : `POST ${s.post}`;
          const good = answered(res.status, s.expect);
          t.assert(good, `${at} (${route}): expected ${s.expect ?? '2xx'}, got ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
          if (s.save) r.saved.set(s.save, res.body);
          await checks(s.check, at);
        } else {
          const who = as(s.as);
          const session = who === 'anonymous' ? new (t.anonymous())() : await t.session(who);
          const name = 'read' in s ? s.read : s.list;
          const e = model.entity.get(name)!;
          const path = 'read' in s ? `/${model.name}/${e.path}/${await r.target(s.on)}` : `/${model.name}/${e.path}${s.query ? `?${new URLSearchParams(Object.entries(fill(s.query, uid, caseNo) as Record<string, string>)).toString()}` : ''}`;
          const res = await session.get(path);
          const good = answered(res.status, s.expect);
          t.assert(good, `${at} (GET ${path}): expected ${s.expect ?? '2xx'}, got ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
          if (s.save) r.saved.set(s.save, res.body);
          await checks(s.check, at);
        }
      }
    },
  }));
}
