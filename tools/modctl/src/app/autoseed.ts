/**
 * `app:autoseed` — demo data from the data model alone, no AI. Every field gets a value from its type
 * and its name ("email" → an address, "price" → a price, "dueAt" → a date ahead), relations point at
 * rows seeded before them, and workflow subjects are spread across their states. The same model gives
 * the same files every time: each entity draws from its own seeded random stream.
 *
 * Output: seed/users.json (one person per role, plus a user per row for entities that belong to a
 * user, e.g. Patient.user) and seed/catalog.json (rows by natural key, or a fixed `id` when the entity
 * has no unique string field). Scenarios are left alone.
 *
 * The words people read (a row's name, title, a line about it) come from lists that suit any business, so a
 * wedding planner's tasks would read "Set up the new workstation". `names` (seed/names.json: entity → field →
 * values, written for the business, e.g. by Studio) replaces them in order; every other value stays as it was.
 * `nameable` in the result lists the fields that drew from the lists, so a caller knows which to ask for.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { naturalKey } from './emit/seed';
import type { AppModel, EntityModel, FieldModel, TransitionModel, WorkflowModel } from './model';
import * as L from './autoseed-lists';
import { createdWith, isWritten } from './behaviour-lint';
import { cityCentre } from './city-centres';

export type Volume = 'small' | 'medium' | 'large';
export type SeedUser = { email: string; password: string; firstName: string; lastName: string; role: string };
type Row = Record<string, unknown>;
type Person = { first: string; last: string };

export interface AutoseedOpts {
  volume?: Volume;
  /** Names for the demo user of each role (Studio passes the brief's personas). */
  people?: { role: string; name: string }[];
  password?: string;
  /** Values for the fields people read, by entity and field (seed/names.json), used in order instead of the word lists. */
  names?: SeedNames;
}

export type SeedNames = Record<string, Record<string, string[]>>;

export interface AutoseedResult {
  users: SeedUser[];
  catalog: Record<string, Row[]>;
  counts: Record<string, number>;
  /** Entities left out, and why. */
  skipped: Record<string, string>;
  /**
   * The fields filled from the word lists, by entity: how many rows, which fields are long text, the role of the
   * people who sign in that its rows belong to (the first row is that role's demo person's), and, for each relation
   * to another entity listed here, the row (by index, -1 for none) each row points at.
   */
  nameable: Record<string, { rows: number; fields: string[]; long?: string[]; owner?: string; links?: Record<string, { record: string; rows: number[] }> }>;
}

const ROWS: Record<Volume, number> = { small: 6, medium: 14, large: 36 };

/** A small deterministic random stream (mulberry32 over a string hash). */
function stream(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
    chance: (p: number) => next() < p,
  };
}
type Rand = ReturnType<typeof stream>;

const ascii = (s: string) => s.normalize('NFKD').replace(/[^\w\s-]/g, '');
const slugify = (s: string) => ascii(s).toLowerCase().trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
const has = (n: string, ...ws: string[]) => ws.some((w) => n.includes(w));

/** Money is an integer of minor units (cents): a price between lo and hi whole units, ending .00, .50 or .99. */
function money(r: Rand, lo: number, hi: number) {
  return r.int(lo, hi) * 100 + r.pick([0, 0, 50, 99]);
}

/** A relative date the seed understands: "now-12d", "now+3d@10:30". */
function rel(days: number, time?: string) {
  const d = Math.round(days);
  return `now${d >= 0 ? '+' : '-'}${Math.abs(d)}d${time ? `@${time}` : ''}`;
}
const clock = (r: Rand) => `${String(r.int(8, 18)).padStart(2, '0')}:${r.pick(['00', '15', '30', '45'])}`;
const later = (at: string, minutes: number) => {
  const [h, m] = at.split(':').map(Number);
  const t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

function personLike(e: EntityModel) {
  const n = words(e.name);
  return e.field.has('firstName') || L.PERSON_WORDS.some((w) => n.split(' ').includes(w));
}

/** Rows per entity: lookups fewer, line-like children more. */
function rowsFor(e: EntityModel, model: AppModel, base: number) {
  const n = words(e.name);
  const referencedBy = model.entities.filter((o) => o.fields.some((f) => f.type === 'relation' && f.target === e.name && o.name !== e.name)).length;
  const own = e.fields.length;
  if (referencedBy >= 2 && own <= 8) return Math.min(6, Math.max(4, Math.round(base * 0.5)));
  if (/(line|item|entry|reading|log|message|comment|payment|event|note)s?$/.test(n)) return Math.round(base * 1.5);
  return base;
}

/** The role whose users an entity belongs to (Patient.user → PATIENT), if any. */
function ownerRole(model: AppModel, e: EntityModel): string | undefined {
  const reg = model.registrations.find((r) => r.principal === e.name);
  if (reg) return reg.role;
  const scoped = [...e.scopes.values()].find((b) => b.principal === e.name && !b.via);
  if (scoped) return scoped.role;
  const exact = model.roles.find((r) => !r.chassis && r.name === e.name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase())?.name;
  if (exact) return exact;
  // a profile named after its role (DoctorProfile → DOCTOR, StaffMember → STAFF): the role whose words open the entity's
  const ws = words(e.name).split(' ');
  return model.roles
    .filter((r) => !r.chassis)
    .map((r) => ({ name: r.name, rw: r.name.toLowerCase().split('_') }))
    .filter(({ rw }) => rw.length < ws.length && rw.every((w, i) => ws[i] === w))
    .sort((a, b) => b.rw.length - a.rw.length)[0]?.name;
}

/** Entities in the order their required relations need (parents first). */
function order(model: AppModel): EntityModel[] {
  const out: EntityModel[] = [];
  const state = new Map<string, number>();
  const visit = (e: EntityModel) => {
    if (state.get(e.name)) return;
    state.set(e.name, 1);
    for (const f of e.fields) {
      if (f.type === 'relation' && !f.external && f.target !== e.name) {
        const t = model.entity.get(f.target!);
        if (t && !state.get(t.name)) visit(t);
      }
    }
    state.set(e.name, 2);
    out.push(e);
  };
  for (const e of model.entities) visit(e);
  return out;
}

/** The moves that bring a row from where rows start to this state. */
function movesTo(wf: WorkflowModel, state: string): TransitionModel[] {
  const seen = new Set([wf.initial]);
  const queue: { at: string; path: TransitionModel[] }[] = [{ at: wf.initial, path: [] }];
  while (queue.length) {
    const { at, path } = queue.shift()!;
    if (at === state) return path;
    for (const t of wf.transitions) {
      if (!t.from.includes(at) || seen.has(t.to)) continue;
      seen.add(t.to);
      queue.push({ at: t.to, path: [...path, t] });
    }
  }
  return [];
}

/** The fields a move fills in (anything but clearing them), and which of those it stamps with the moment it happens. */
const allSteps = (steps: unknown): Record<string, any>[] => (Array.isArray(steps) ? (steps as Record<string, any>[]) : []).flatMap((st) => [st, ...allSteps(st.then), ...allSteps(st.else), ...allSteps(st.do)]);
const setBy = (t: TransitionModel): [string, unknown][] => allSteps(t.effects).flatMap((s) => (s.set ? Object.entries(s.set as Record<string, unknown>).filter(([, v]) => v !== null) : []));
const stampedBy = (t: TransitionModel): string[] => setBy(t).filter(([, v]) => v === '$now').map(([k]) => k);
const filledOnTheWayTo = (wf: WorkflowModel, state: string): string[] => [...new Set(movesTo(wf, state).flatMap((t) => setBy(t).map(([k]) => k)))];

/** A row's dates agree with its state: what the moves that led there stamp is filled in, oldest first, and what they never reached stays empty. */
function stampRow(row: Row, wf: WorkflowModel, e: EntityModel, r: Rand): void {
  const stamped = [...new Set(movesTo(wf, String(row.state)).flatMap(stampedBy))].filter((k) => e.field.get(k)?.type === 'datetime');
  let days = r.int(stamped.length + 2, 60);
  for (const k of stamped) row[k] = `now-${days--}d@${clock(r)}`;
  // what a move fills in is empty where that move has not happened (a booking still waiting has no driver yet)
  const reached = new Set(filledOnTheWayTo(wf, String(row.state)));
  for (const k of new Set(wf.transitions.flatMap((t) => setBy(t).map(([f]) => f)))) if (!reached.has(k) && e.field.get(k)?.optional) delete row[k];
}

/** A city's worth of spread around a point: a few kilometres, in stored whole numbers (degrees × 1,000,000). */
const nearby = (r: Rand, centre: [number, number]): [number, number] => [Math.round((centre[0] + (r.next() - 0.5) * 0.09) * 1e6), Math.round((centre[1] + (r.next() - 0.5) * 0.14) * 1e6)];

/** The smallest and largest a number may be, from the entity's own tests (`$row.hours` at least 2, at most 12). */
function boundsOf(e: EntityModel, name: string): { min?: number; max?: number } {
  const out: { min?: number; max?: number } = {};
  for (const inv of e.invariants ?? []) {
    const test = (inv as { test?: Record<string, unknown> }).test?.[`$row.${name}`];
    if (!test || typeof test !== 'object') continue;
    for (const [op, v] of Object.entries(test as Record<string, unknown>)) {
      if (typeof v !== 'number') continue;
      if (op === 'gte' || op === 'gt') out.min = Math.max(out.min ?? -Infinity, op === 'gt' ? v + 1 : v);
      else if (op === 'lte' || op === 'lt') out.max = Math.min(out.max ?? Infinity, op === 'lt' ? v - 1 : v);
    }
  }
  return out;
}

/** A relative date in minutes from today's midnight ("now+3d@10:30"); null for anything else. */
function relMinutes(v: unknown): number | null {
  const m = typeof v === 'string' ? /^now([+-]\d+)d(?:@(\d\d):(\d\d))?$/.exec(v) : null;
  return m ? Number(m[1]) * 1440 + (m[2] ? Number(m[2]) * 60 + Number(m[3]) : 0) : null;
}

/**
 * A row's dates agree with the entity's own tests that compare two of them (`$row.dueOn` at least `$row.startsOn`). The
 * dates are drawn one by one, so about a third of the rows broke the app's rules, and the app then refused every
 * edit to them ("can't be due before it starts") until someone fixed the dates by hand. Swapped when wrong; a strict
 * test the swap leaves equal moves the later date a day on.
 */
function orderDates(row: Row, e: EntityModel): void {
  for (const inv of e.invariants ?? []) {
    const test = (inv as { test?: Record<string, unknown> }).test;
    if (!test || typeof test !== 'object') continue;
    for (const [lhs, cond] of Object.entries(test)) {
      const a = /^\$row\.(\w+)$/.exec(lhs)?.[1];
      if (!a || !cond || typeof cond !== 'object') continue;
      for (const [op, rhs] of Object.entries(cond as Record<string, unknown>)) {
        const b = typeof rhs === 'string' ? /^\$row\.(\w+)$/.exec(rhs)?.[1] : undefined;
        if (!b || !['gte', 'gt', 'lte', 'lt'].includes(op)) continue;
        const [late, early] = op === 'gte' || op === 'gt' ? [a, b] : [b, a];
        const strict = op === 'gt' || op === 'lt';
        const holds = () => {
          const l = relMinutes(row[late]);
          const x = relMinutes(row[early]);
          return l === null || x === null || (strict ? l > x : l >= x);
        };
        if (holds()) continue;
        [row[late], row[early]] = [row[early], row[late]];
        if (!holds()) {
          const m = /^now([+-]\d+)d(@\d\d:\d\d)?$/.exec(String(row[late]))!;
          row[late] = rel(Number(m[1]) + 1, m[2]?.slice(1));
        }
      }
    }
  }
}

const TIER_NAMES = ['Standard', 'Comfort', 'Premium', 'Priority', 'Express', 'Plus'];

/** What a customer picks between reads as a real choice, in words that suit any on-demand business. */
function nameTiers(model: AppModel, catalog: Record<string, Row[]>, T: EntityModel, tiers: Row[], key: string): void {
  const field = T.label[0];
  if (!field || T.field.get(field)?.type !== 'string') return;
  const renamed = new Map<unknown, string>();
  tiers.forEach((t, i) => {
    const name = `${TIER_NAMES[i % TIER_NAMES.length]}${i >= TIER_NAMES.length ? ` ${Math.floor(i / TIER_NAMES.length) + 1}` : ''}`;
    renamed.set(t[field], name);
    t[field] = name;
  });
  if (key !== field) return;
  // a name that is also the row's key: whatever points at it moves with it
  for (const e of model.entities) for (const f of e.fields) if (f.type === 'relation' && f.target === T.name) for (const row of catalog[e.name] ?? []) if (renamed.has(row[f.name])) row[f.name] = renamed.get(row[f.name]);
}

/**
 * An on-demand app's demo: providers on the map and able to work, prices that make sense, real places to search for. Its
 * requests and offers are never invented: they are made by using the app, so they pass through the rules.
 */
function seedDispatch(model: AppModel, catalog: Record<string, Row[]>, users: SeedUser[]): void {
  const c = model.dispatch;
  if (!c) return;
  const centre = c.demo?.center ?? [51.5074, -0.1278];
  const r = stream(`${model.name}:dispatch`);
  const P = model.entity.get(c.provider.entity);
  const T = model.entity.get(c.tier.entity);
  const tiers = catalog[c.tier.entity] ?? [];
  const rows = catalog[c.provider.entity] ?? [];
  // every option on sale has a simulated provider who can take it, or a demo request for it could only ever fail
  const covered = Math.max(1, Math.min(tiers.length, rows.length - 1));
  tiers.forEach((t, i) => {
    t[c.tier.base] = [250, 400, 500, 600][i % 4];
    t[c.tier.perKm] = [120, 170, 210, 260][i % 4];
    t[c.tier.perMin] = [20, 28, 35, 45][i % 4];
    t[c.tier.minimum] = [500, 800, 1000, 1400][i % 4];
    if (c.tier.active) t[c.tier.active] = i < covered;
  });
  const key = T ? (naturalKey(T) ?? 'id') : 'id';
  if (T) nameTiers(model, catalog, T, tiers, key);
  const flow = model.workflows.find((w) => w.subject === c.provider.entity);
  // the first provider is the demo login, a person: they start not yet on shift. The others are simulated and working.
  const resting = flow?.states.find((s) => !c.provider.states.includes(s) && s !== flow.initial && !flow.final.includes(s) && !/suspend|block|ban/i.test(s));
  rows.forEach((row, i) => {
    const [lat, lng] = nearby(r, centre);
    row[c.provider.position.lat] = lat;
    row[c.provider.position.lng] = lng;
    if (c.provider.position.heading) row[c.provider.position.heading] = r.int(0, 359);
    row[c.provider.position.seenAt] = 'now';
    delete row[c.provider.slot];
    // the demo login shares the first option with a simulated provider; the others take one each
    if (tiers.length && c.provider.tier) row[c.provider.tier] = tiers[Math.max(0, i - 1) % covered][key];
    if (flow) row.state = i === 0 ? (resting ?? c.provider.states[0]) : c.provider.states[0];
    if (flow && P) stampRow(row, flow, P, r);
    if (c.provider.simulated) row[c.provider.simulated] = i !== 0;
  });
  void users;
  if (c.request.requester) for (const row of catalog[c.request.requester.entity] ?? []) delete row[c.request.requester.slot];
  // the app's own list of places, when it has one: rows with a position and a name
  const places = c.demo?.places;
  if (places?.length) {
    for (const e of model.entities) {
      if (!e.field.has('lat') || !e.field.has('lng') || e.name === c.provider.entity || !e.field.has('address')) continue;
      const k = naturalKey(e);
      const fresh = places.map((p, i) => {
        const row: Row = { ...(catalog[e.name]?.[i] ?? {}), name: p.name, address: p.address, lat: Math.round(p.lat * 1e6), lng: Math.round(p.lng * 1e6) };
        if (k && k !== 'name') row[k] = slugify(p.name);
        return row;
      });
      catalog[e.name] = fresh;
    }
  }
}

export function autoseed(model: AppModel, opts: AutoseedOpts = {}): AutoseedResult {
  const base = ROWS[opts.volume ?? 'medium'];
  const written = isWritten(model);
  const always = createdWith(model);
  const password = opts.password ?? 'demo1234';
  const domain = `${model.name}.dev`;
  const users: SeedUser[] = [];
  const emails = new Set<string>();
  const ur = stream(`${model.name}:users`);

  const newUser = (role: string, person?: Person): SeedUser => {
    const p = person ?? { first: ur.pick(L.FIRST_NAMES), last: ur.pick(L.LAST_NAMES) };
    let local = slugify(`${p.first}.${p.last}`).replace(/-/g, '');
    for (let n = 2; emails.has(`${local}@${domain}`); n++) local = `${slugify(`${p.first}.${p.last}`).replace(/-/g, '')}${n}`;
    const u = { email: `${local}@${domain}`, password, firstName: p.first, lastName: p.last, role };
    emails.add(u.email);
    users.push(u);
    return u;
  };

  // One demo user per role (the base USER role only if the app uses it).
  const demo = new Map<string, SeedUser>();
  for (const role of model.roles) {
    if (role.chassis && role.name === 'USER') continue;
    const given = opts.people?.find((p) => p.role.toUpperCase() === role.name)?.name.trim().split(/\s+/);
    const person = given?.length ? { first: given[0], last: given.slice(1).join(' ') || ur.pick(L.LAST_NAMES) } : undefined;
    demo.set(role.name, newUser(role.name, person));
  }
  const staff = [...demo.values()].filter((u) => model.roles.find((r) => r.name === u.role)?.staff);

  const catalog: Record<string, Row[]> = {};
  const skipped: Record<string, string> = {};
  const nameable: AutoseedResult['nameable'] = {};

  for (const e of order(model)) {
    // a request or an offer only exists because someone asked: it can't be made up and still obey the rules
    if (model.dispatch && [model.dispatch.request.entity, model.dispatch.offer.entity].includes(e.name)) {
      skipped[e.name] = 'made by using the app';
      continue;
    }
    const r = stream(`${model.name}:${e.name}`);
    const key = naturalKey(e);
    // e.label lists the fields that label a row; the entity's own words come from its name
    const Label = words(e.name).replace(/\b\w/g, (c) => c.toUpperCase());
    const lookup = rowsFor(e, model, base) < base;
    const person = personLike(e);
    const productish = has(words(e.name), 'product', 'item', 'service', 'plan', 'package', 'menu', 'course', 'class', 'program', 'membership', 'ticket', 'pass');
    const userRel = e.fields.find((f) => f.type === 'relation' && f.external && f.unique);
    const role = userRel ? ownerRole(model, e) : undefined;
    let count = rowsFor(e, model, base);
    if (userRel) {
      if (!role && !userRel.optional) { skipped[e.name] = `belongs to a user (${userRel.name}) of no known role`; continue; }
      count = Math.max(3, Math.round(base * 0.6));
    }

    // Parents must have rows; a unique (one-to-one) relation caps the count at the parent's.
    let blocked = '';
    for (const f of e.fields) {
      if (f.type !== 'relation' || f.external || f.target === e.name) continue;
      const parent = catalog[f.target!];
      if (!parent?.length) { if (!f.optional) blocked = `${f.name} needs ${f.target} rows, which couldn't be seeded`; continue; }
      if (f.unique) count = Math.min(count, parent.length);
    }
    if (f_selfRequired(e)) blocked = `${e.name} must point at another ${e.name}`;
    if (blocked) { skipped[e.name] = blocked; continue; }

    // A composite unique ([client, scholarship]) may not repeat its values: a group of relations has at most
    // one row per combination of parents, so the count stops there.
    const groups = e.unique.filter((g) => g.length > 1);
    const taken = groups.map(() => new Set<string>());
    for (const g of groups) {
      // a relation with no parent rows stays empty, and an empty value never clashes
      const sizes = g.map((n) => e.field.get(n)).map((f) => (f?.type === 'relation' && !f.external && f.target !== e.name ? catalog[f.target!]?.length || Infinity : Infinity));
      count = Math.min(count, sizes.reduce((a, b) => a * b, 1));
    }

    const wf = e.workflow ? model.workflow.get(e.workflow) : undefined;
    const states = wf ? spread(wf.states, wf.initial, wf.final) : [];
    const seen = new Map<string, Set<unknown>>();
    const unique = (f: FieldModel, v: unknown, i: number): unknown => {
      if (!f.unique || v === null || v === undefined) return v;
      const set = seen.get(f.name) ?? new Set();
      seen.set(f.name, set);
      let out = v;
      for (let n = 2; set.has(out); n++) {
        out = typeof v === 'number' ? v + n * 1000 + i
          : typeof v !== 'string' ? v
          : v.includes('@') ? v.replace('@', `+${n}@`)
          : /\s/.test(v) ? `${v} ${n}` : `${v}-${n}`; // slugs and codes stay one word
      }
      set.add(out);
      return out;
    };

    const stamps = stream(`${model.name}:${e.name}:stamps`);
    const copies = e.fields.flatMap((f) => { const c = copyOf(e, f, model); return c ? [[f, c] as const] : []; });
    const rows: Row[] = [];
    for (let i = 0; i < count; i++) {
      const row: Row = {};
      // what the way to this row's state asks to be filled in always is (a provider's goes all the way to working)
      const goal = model.dispatch?.provider.entity === e.name ? model.dispatch.provider.states[0] : states[rows.length % states.length];
      const must = new Set(wf && goal ? [...movesTo(wf, goal).flatMap((t) => t.requireFields), ...filledOnTheWayTo(wf, goal)] : []);
      // a person for person-like rows; a row that belongs to a user takes that user's name
      let owner: SeedUser | undefined;
      if (userRel && role) owner = i === 0 && demo.get(role) ? demo.get(role) : newUser(role);
      const who: Person = owner ? { first: owner.firstName, last: owner.lastName } : { first: r.pick(L.FIRST_NAMES), last: r.pick(L.LAST_NAMES) };
      // shared by start/end-like dates so an end follows its start. Something that is booked at a time (a start and an end)
      // sits in the weeks around today, and agrees with its state: done is behind us, under way is today, waiting is ahead
      const booked = e.fields.some((x) => x.type === 'datetime' && START_MOMENT.test(x.name.toLowerCase())) && e.fields.some((x) => x.type === 'datetime' && END_MOMENT.test(x.name.toLowerCase()));
      const undone = !!wf && !!goal && wf.final.includes(goal) && !/cancel|reject|declin|expire|void|refus/i.test(goal);
      const offset = !booked ? r.int(-30, 45) : !wf || !goal ? r.int(-4, 9) : undone ? -r.int(1, 5) : wf.final.includes(goal) ? r.int(-4, 9) : goal === wf.initial ? r.int(0, 9) : 0;
      const span = r.int(1, 7);
      const startClock = clock(r);
      // a start and end at moments (an appointment) are minutes apart, unless the row says how many hours it lasts
      const hoursField = booked ? e.fields.find((x) => x.type === 'int' && /^(hours|durationhours|numberofhours)$/i.test(x.name)) : undefined;
      const hoursBound = hoursField ? boundsOf(e, hoursField.name) : {};
      const hoursValue = hoursField ? r.int(Math.max(1, Math.ceil(hoursBound.min ?? 1)), Math.floor(hoursBound.max ?? 6)) : undefined;
      const lasts = hoursValue !== undefined ? hoursValue * 60 : r.pick([30, 45, 60, 90]);
      // a lookup row is a short proper name ("Aspen"); a product reads "Classic Shoe"; anything else "Riverside Studio"
      const thing = lookup ? r.pick(L.PLACE_WORDS) : productish ? `${r.pick(L.ADJECTIVES)} ${Label}` : `${r.pick(L.PLACE_WORDS)} ${Label}`;

      for (const f of e.fields) {
        // `system` fields are only closed to forms (the server sets them); the database still needs them
        if (f.name === e.numbering?.field) continue;
        if (f.type === 'relation') {
          if (f.external) {
            if (f === userRel && owner) row[f.name] = owner.email;
            else if (!f.unique && (staff.length || users.length) && (!f.optional || r.chance(0.75))) row[f.name] = (staff.length ? staff : users)[i % (staff.length || users.length)].email;
            continue;
          }
          if (f.target === e.name) {
            const parentKey = key ?? 'id';
            if (i > 0 && r.chance(0.35)) row[f.name] = rows[r.int(0, i - 1)][parentKey];
            continue;
          }
          const parent = catalog[f.target!];
          if (!parent?.length) continue;
          if (f.optional && !must.has(f.name) && !r.chance(0.85)) continue;
          const t = model.entity.get(f.target!)!;
          const tk = naturalKey(t) ?? 'id';
          // people only see their own rows, and the first of them is the demo login: about a third go to them, so their area isn't empty
          // a link a state needs (a booking's driver) goes to the demo login's own row too, so their screens aren't empty
          const ownedTarget = t.fields.some((x) => x.type === 'relation' && x.external && x.unique);
          const theirs = (i % 3 === 0 && [...e.scopes.values()].some((s) => s.via === f.name)) || (must.has(f.name) && ownedTarget && i % 2 === 0);
          row[f.name] = f.unique ? parent[i % parent.length][tk] : theirs ? parent[0][tk] : parent[(i + r.int(0, parent.length - 1)) % parent.length][tk];
          continue;
        }
        // an optional field nothing ever fills in (a "started at" no step stamps) stays empty: no real row could have it
        if (f.optional && !written(e.name, f.name) && f.type !== 'relation') continue;
        // optional fields: mostly filled; a field with a default is sometimes left to it
        if (f.optional && !must.has(f.name) && !always.has(`${e.name}.${f.name}`) && !(booked && (START_MOMENT.test(f.name.toLowerCase()) || END_MOMENT.test(f.name.toLowerCase()))) && !r.chance(0.8)) continue;
        if (f.default !== undefined && r.chance(0.5)) continue;
        let v = f === hoursField ? hoursValue : value(f, { r, i, who, person, thing, Label, model, e, offset, span, startClock, lasts, owner });
        // the business's own words for it, in order (drawn after the list's, so every other value stays the same)
        const given = typeof v === 'string' && wordsField(f, person) ? opts.names?.[e.name]?.[f.name]?.filter((x) => typeof x === 'string' && x.trim()) : undefined;
        if (given?.length) v = clip(given[rows.length % given.length], f);
        if (typeof v === 'number' && f !== hoursField && (f.type === 'int' || f.type === 'money')) {
          const b = boundsOf(e, f.name);
          // only a value outside what the entity allows is replaced
          const lo = b.min ?? 0;
          const hi = b.max ?? Math.max(lo + 10, lo * 2);
          if ((b.min !== undefined && v < b.min) || (b.max !== undefined && v > b.max)) v = r.int(Math.ceil(lo), Math.floor(hi));
        }
        if (v !== undefined) row[f.name] = unique(f, v, i);
      }
      // a copy of a related row's words says what that row says (a reservation of "Harbour Loft" reads "Harbour Loft")
      for (const [f, c] of copies) {
        const v = row[f.name] === undefined ? undefined : copied(c, row, catalog, users, model);
        if (v !== undefined) row[f.name] = unique(f, clip(v, f), i);
      }
      // derived after the rest: a slug from the row's own name or title
      for (const f of e.fields) {
        if (f.type === 'string' && /slug/i.test(f.name)) {
          row[f.name] = unique(f, slugify(String(row.name ?? row.title ?? `${Label} ${i + 1}`)), i);
        }
      }
      // a row that repeats a composite unique takes other parents; when none are left, it isn't seeded
      const clash = () => groups.findIndex((g, gi) => { const k = groupKey(g, row, e); return k !== null && taken[gi].has(k); });
      for (let attempt = 1, gi = clash(); gi >= 0 && attempt <= 40; attempt++, gi = clash()) {
        for (const n of groups[gi]) {
          const f = e.field.get(n);
          if (f?.type !== 'relation' || f.target === e.name) continue;
          if (f.external) {
            const pool = staff.length ? staff : users;
            if (pool.length) row[n] = pool[(i + attempt) % pool.length].email;
            continue;
          }
          const parent = catalog[f.target!];
          if (parent?.length) row[n] = parent[(i + attempt + r.int(0, parent.length - 1)) % parent.length][naturalKey(model.entity.get(f.target!)!) ?? 'id'];
        }
      }
      // links that may not close a loop (`acyclic`) always point from a later row to an earlier one, so they never do
      let loops = false;
      for (const a of e.acyclic) {
        const ff = e.field.get(a.from);
        const tf = e.field.get(a.to);
        if (ff?.type !== 'relation' || tf?.type !== 'relation' || ff.target !== tf.target) continue;
        const pool = catalog[ff.target!] ?? [];
        const k = naturalKey(model.entity.get(ff.target!)!) ?? 'id';
        const ia = pool.findIndex((x) => x[k] === row[a.from]);
        const ib = pool.findIndex((x) => x[k] === row[a.to]);
        if (ia < 0 || ib < 0) continue;
        if (ia === ib) loops = true;
        else if (ia < ib) [row[a.from], row[a.to]] = [row[a.to], row[a.from]];
      }
      if (loops || clash() >= 0) continue;
      groups.forEach((g, gi) => { const k = groupKey(g, row, e); if (k !== null) taken[gi].add(k); });
      if (states.length) row.state = states[rows.length % states.length];
      if (states.length && wf) stampRow(row, wf, e, stamps);
      orderDates(row, e);
      if (!key) row.id = `seed-${slugify(words(e.name))}-${rows.length + 1}`;
      else if (row[key] === undefined) row[key] = unique(e.field.get(key)!, `${slugify(Label)}-${rows.length + 1}`, i);
      rows.push(row);
    }
    separateOverlaps(e, rows, catalog, model);
    catalog[e.name] = rows;
    const wordy = e.fields.filter((f) => wordsField(f, person) && !copies.some(([x]) => x === f) && rows.some((x) => typeof x[f.name] === 'string')).map((f) => f.name);
    const long = wordy.filter((n) => e.field.get(n)?.type === 'text');
    // which row of a named parent each row belongs to (by index; names never change which), so its words can name its own
    const links: Record<string, { record: string; rows: number[] }> = {};
    for (const f of e.fields) {
      if (f.type !== 'relation' || f.external || f.target === e.name || !nameable[f.target!]) continue;
      const t = model.entity.get(f.target!)!;
      const tk = naturalKey(t) ?? 'id';
      const pool = catalog[t.name] ?? [];
      const at = rows.map((row) => pool.findIndex((p) => p[tk] === row[f.name]));
      if (at.some((x) => x >= 0)) links[f.name] = { record: t.name, rows: at };
    }
    if (wordy.length) nameable[e.name] = { rows: rows.length, fields: wordy, ...(long.length ? { long } : {}), ...(userRel && role ? { owner: role } : {}), ...(Object.keys(links).length ? { links } : {}) };
  }

  seedDispatch(model, catalog, users);
  planValues(model, catalog);
  const counts = Object.fromEntries(Object.entries(catalog).map(([k, v]) => [k, v.length]));
  return { users, catalog, counts, skipped, nameable };
}

/**
 * A row's values for a unique group, as the database compares them (case aside); null when one is empty (never a
 * clash). A field left out takes its default in the database (`attemptNumber: "int=1"`), so it is compared as that.
 */
function groupKey(g: string[], row: Row, e: EntityModel): string | null {
  const vals = g.map((n) => {
    if (row[n] !== undefined) return row[n];
    const d = e.field.get(n)?.default;
    return d === 'now' ? undefined : d;
  });
  if (vals.some((v) => v === undefined || v === null)) return null;
  return JSON.stringify(vals.map((v) => (typeof v === 'string' ? v.toLowerCase() : v)));
}

function f_selfRequired(e: EntityModel) {
  return e.fields.some((f) => f.type === 'relation' && !f.external && f.target === e.name && !f.optional);
}

/**
 * The worked numbers written down before the app was designed (specs/<app>/behaviours.json: "3000 an hour and a 1000 fee, 2 hours, makes
 * 7000"): the rows those numbers describe start with them, so the demo's prices are ones a person already agreed to.
 */
function planValues(model: AppModel, catalog: Record<string, Row[]>): void {
  let calcs: { examples?: { given?: Record<string, number> }[] }[] = [];
  try {
    calcs = (JSON.parse(readFileSync(join(model.specDir, 'behaviours.json'), 'utf8')) as { calculations?: typeof calcs }).calculations ?? [];
  } catch {
    return;
  }
  const numeric = (e: EntityModel, k: string) => ['int', 'money'].includes(e.field.get(k)?.type ?? '');
  for (const k of calcs) {
    const given = (k.examples ?? []).map((x) => x.given ?? {});
    const names = [...new Set(given.flatMap((g) => Object.keys(g)))];
    // the table that holds most of this calculation's names (two at least): a price list, not a booking that only has the hours
    const holds = model.entities
      .filter((e) => !e.workflow)
      .map((e) => ({ e, keys: names.filter((n) => numeric(e, n)) }))
      .filter((x) => x.keys.length >= 2)
      .sort((a, b) => b.keys.length - a.keys.length);
    if (!holds.length || (holds[1] && holds[1].keys.length === holds[0].keys.length)) continue;
    const { e, keys } = holds[0];
    const tuples = new Map<string, Record<string, number>>();
    for (const g of given) {
      const t = Object.fromEntries(keys.filter((n) => g[n] !== undefined).map((n) => [n, g[n]]));
      if (Object.keys(t).length === keys.length) tuples.set(JSON.stringify(t), t);
    }
    const rows = catalog[e.name] ?? [];
    [...tuples.values()].slice(0, rows.length).forEach((t, i) => Object.assign(rows[i], t));
  }
}

const momentAt = (v: unknown): number | undefined => {
  const m = /^now([+-]\d+)d@(\d{2}):(\d{2})$/.exec(String(v));
  return m ? Number(m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]) : undefined;
};

/** Nobody is in two bookings at once: where two rows put the same person at overlapping times, the later one goes to someone free. */
function separateOverlaps(e: EntityModel, rows: Row[], catalog: Record<string, Row[]>, model: AppModel): void {
  const start = e.fields.find((x) => x.type === 'datetime' && START_MOMENT.test(x.name.toLowerCase()));
  const end = e.fields.find((x) => x.type === 'datetime' && END_MOMENT.test(x.name.toLowerCase()));
  if (!start || !end) return;
  for (const f of e.fields) {
    if (f.type !== 'relation' || f.external || f.target === e.name) continue;
    const t = model.entity.get(f.target!);
    // people and things that can be booked have a login or are linked to by bookings: only owned rows (a driver, a customer)
    if (!t || !t.fields.some((x) => x.type === 'relation' && x.external && x.unique)) continue;
    const key = naturalKey(t) ?? 'id';
    const everyone = (catalog[f.target!] ?? []).map((p) => String(p[key]));
    const busy = new Map<string, [number, number][]>();
    const free = (who: string, a: number, b: number) => !(busy.get(who) ?? []).some(([x, y]) => a < y && x < b);
    for (const row of rows) {
      const a = momentAt(row[start.name]);
      const b = momentAt(row[end.name]);
      let who = row[f.name] as string | undefined;
      if (!who || a === undefined || b === undefined) continue;
      if (!free(who, a, b)) {
        const other = everyone.find((p) => free(p, a, b));
        if (other) row[f.name] = who = other;
      }
      busy.set(who, [...(busy.get(who) ?? []), [a, b]]);
    }
  }
}

/** A row cycle over the states: the initial state most, the final ones least. */
function spread(states: string[], initial: string, final: string[]) {
  const mid = states.filter((s) => s !== initial && !final.includes(s));
  return [initial, ...mid, initial, ...mid.slice(0, 2), ...final, initial];
}

type Ctx = {
  r: Rand; i: number; who: Person; person: boolean; thing: string; Label: string;
  model: AppModel; e: EntityModel; offset: number; span: number; startClock: string; lasts: number; owner?: SeedUser;
};

const START_MOMENT = /^starts?(at|time)?$/;
const END_MOMENT = /^ends?(at|time)?$/;

/**
 * A field `value` fills with made-up words from the lists (a name, a title, a company, a line about the row): words
 * written for the business may replace them. An email, a phone, a person's name, an address, a code or a link stays.
 */
function wordsField(f: FieldModel, person: boolean): boolean {
  if (f.type !== 'string' && f.type !== 'text') return false;
  const n = f.name.toLowerCase();
  if (/slug/.test(n) || n === 'status' || n === 'size' || n.endsWith('icon')) return false;
  if (['firstname', 'givenname', 'lastname', 'surname', 'familyname'].includes(n) || (n === 'name' && person)) return false;
  return !has(n, 'email', 'phone', 'mobile', 'tel', 'fullname', 'contactname', 'displayname', 'address', 'street', 'city', 'town', 'postcode', 'postalcode', 'zip', 'country',
    'image', 'photo', 'avatar', 'logo', 'picture', 'cover', 'thumbnail', 'url', 'src', 'website', 'link', 'sku', 'code', 'reference', 'ref', 'colour', 'color', 'language', 'tags', 'keywords', 'currency');
}
/** A given name or line, cut to what its column holds. */
const clip = (s: string, f: FieldModel) => s.trim().slice(0, f.type === 'text' ? 2000 : 180);

/**
 * A field that copies what a related row says (`listingTitle` beside `listing`, `productName` beside `product`,
 * `guestName` beside a guest who signs in): which relation, and which of its fields ('name' of a person is their
 * account's, or their first and last names).
 */
type Copy = { via: FieldModel; field: string };
function copyOf(e: EntityModel, f: FieldModel, model: AppModel): Copy | undefined {
  if (f.type !== 'string' && f.type !== 'text') return undefined;
  for (const r of e.fields) {
    if (r.type !== 'relation' || r.target === e.name || f.name.length <= r.name.length || !f.name.startsWith(r.name)) continue;
    const rest = f.name.slice(r.name.length);
    if (rest[0] !== rest[0].toUpperCase()) continue; // listingTitle, not listings
    const field = rest[0].toLowerCase() + rest.slice(1);
    const named = /^(full)?name$/.test(field);
    if (r.external) {
      if (named) return { via: r, field: 'name' };
      continue;
    }
    const t = model.entity.get(r.target!);
    if (!t) continue;
    if (t.field.get(field)) return { via: r, field };
    if (named && (t.field.has('firstName') || t.fields.some((x) => x.type === 'relation' && x.external && x.unique))) return { via: r, field: 'name' };
  }
  return undefined;
}
function copied(c: Copy, row: Row, catalog: Record<string, Row[]>, users: SeedUser[], model: AppModel): string | undefined {
  const at = row[c.via.name];
  if (at === undefined || at === null) return undefined;
  const person = (email: unknown) => {
    const u = users.find((x) => x.email === email);
    return u ? `${u.firstName} ${u.lastName}` : undefined;
  };
  if (c.via.external) return person(at);
  const t = model.entity.get(c.via.target!)!;
  const parent = catalog[t.name]?.find((p) => p[naturalKey(t) ?? 'id'] === at);
  if (!parent) return undefined;
  const v = parent[c.field];
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (c.field !== 'name') return undefined;
  if (typeof parent.firstName === 'string') return [parent.firstName, parent.lastName].filter((x) => typeof x === 'string').join(' ');
  const account = t.fields.find((x) => x.type === 'relation' && x.external && x.unique);
  return account ? person(parent[account.name]) : undefined;
}

function value(f: FieldModel, c: Ctx): unknown {
  const { r, i, who } = c;
  const n = f.name.toLowerCase();
  switch (f.type) {
    case 'enum': {
      const vs = f.values ?? [];
      return vs.length ? (r.chance(0.35) ? vs[0] : vs[(i + r.int(0, vs.length - 1)) % vs.length]) : undefined;
    }
    case 'boolean':
      return has(n, 'active', 'enabled', 'published', 'available', 'visible', 'verified', 'approved', 'open') ? r.chance(0.85) : r.chance(0.3);
    case 'int':
      // a place on the map, stored in degrees × 1,000,000: around the demo's city, never a stray small number
      // (latE6, latitudeE6: the same microdegrees, the suffix saying so)
      if (/(^|[a-z])(lat|latitude)(e6)?$/i.test(f.name) || /(^|[a-z])(lng|lon|long|longitude)(e6)?$/i.test(f.name)) {
        const centre = c.model.dispatch?.demo?.center ?? cityCentre(c.model.timezone) ?? [51.5074, -0.1278];
        const [la, ln] = nearby(r, centre);
        return /(lat|latitude)(e6)?$/i.test(f.name) ? la : ln;
      }
      if (has(n, 'passenger', 'guest', 'adult', 'traveller', 'traveler', 'headcount', 'partysize')) return r.int(1, 4);
      if (has(n, 'stock')) return r.int(0, 80);
      if (has(n, 'quantity', 'qty', 'units', 'count', 'items')) return r.int(1, 12);
      if (has(n, 'hour')) return r.int(7, 20);
      if (has(n, 'nights', 'days')) return r.int(1, 14);
      if (has(n, 'pets', 'children', 'kids', 'infants')) return r.int(0, 2);
      if (has(n, 'guests', 'adults', 'people', 'attendees', 'party')) return r.int(1, 6);
      if (has(n, 'capacity', 'seats', 'beds', 'size', 'spaces')) return r.int(2, 40);
      if (has(n, 'rating', 'stars')) return r.pick([3, 4, 4, 5, 5]) * (has(n, 'x100') ? 100 : has(n, 'x10') ? 10 : 1);
      if (has(n, 'score')) return r.int(0, 10);
      if (n === 'age' || n.endsWith('age')) return r.int(18, 80);
      if (has(n, 'year')) return r.int(2015, 2026);
      if (has(n, 'duration', 'minutes', 'mins', 'length')) return r.pick([30, 45, 60, 90]);
      if (has(n, 'floor', 'level')) return r.int(0, 8);
      if (has(n, 'priority')) return r.int(1, 5);
      if (has(n, 'position', 'order', 'sort', 'rank', 'sequence')) return i + 1;
      if (has(n, 'percent', 'discount')) return r.pick([0, 5, 10, 15, 20, 25]);
      return r.int(1, 100);
    case 'money':
      if (has(n, 'salary', 'wage', 'pay')) return r.int(18, 75) * 100 * 100;
      if (has(n, 'budget', 'limit')) return r.int(10, 500) * 100 * 100;
      if (has(n, 'deposit')) return money(r, 50, 500);
      if (has(n, 'tax', 'vat')) return money(r, 2, 80);
      if (has(n, 'price', 'cost', 'fee', 'rate', 'charge')) return money(r, 15, 250);
      if (has(n, 'total', 'amount', 'subtotal', 'balance', 'value', 'paid')) return money(r, 40, 2400);
      return money(r, 10, 500);
    case 'date':
    case 'datetime': {
      const time = f.type === 'datetime' ? clock(r) : undefined;
      if (has(n, 'birth', 'dob')) return rel(-(18 + r.int(0, 60)) * 365 - r.int(0, 300));
      const moments = f.type === 'datetime' && c.e.fields.some((x) => x.type === 'datetime' && START_MOMENT.test(x.name.toLowerCase())) && c.e.fields.some((x) => x.type === 'datetime' && END_MOMENT.test(x.name.toLowerCase()));
      if (moments && START_MOMENT.test(n)) return rel(c.offset, c.startClock);
      if (moments && END_MOMENT.test(n)) {
        // it may run past midnight: the end is on the next day then
        const [sh, sm] = c.startClock.split(':').map(Number);
        const total = sh * 60 + sm + c.lasts;
        return rel(c.offset + Math.floor(total / 1440), later('00:00', total % 1440));
      }
      if (has(n, 'end', 'until', 'checkout', 'departure', 'finish', 'return')) return rel(c.offset + c.span, time);
      if (has(n, 'start', 'begin', 'checkin', 'arrival', 'scheduled', 'appointment', 'event', 'booking', 'slot')) return rel(c.offset, time);
      if (has(n, 'due', 'deadline', 'expire', 'expiry', 'renew', 'next', 'review')) return rel(r.chance(0.7) ? r.int(1, 45) : -r.int(1, 20), time);
      return rel(-r.int(1, 120), time);
    }
    case 'string':
    case 'text': {
      if (has(n, 'email')) return c.owner ? c.owner.email : `${slugify(`${who.first}.${who.last}`).replace(/-/g, '')}@example.com`;
      if (has(n, 'phone', 'mobile', 'tel')) return c.model.locale.startsWith('en-GB') ? `+44 7700 900${String(100 + ((i * 37) % 900))}` : `+1 202 555 0${String(100 + ((i * 37) % 900))}`;
      if (n === 'firstname' || n === 'givenname') return who.first;
      if (n === 'lastname' || n === 'surname' || n === 'familyname') return who.last;
      if (has(n, 'fullname', 'contactname', 'displayname') || (n === 'name' && c.person)) return `${who.first} ${who.last}`;
      if (has(n, 'company', 'organisation', 'organization', 'business', 'employer')) return r.pick(L.COMPANIES);
      if (has(n, 'address', 'street')) return `${r.int(1, 220)} ${r.pick(L.STREETS)}`;
      if (has(n, 'city', 'town')) return r.pick(L.CITIES);
      if (has(n, 'postcode', 'postalcode', 'zip')) return `${r.pick(['LS', 'M', 'BS', 'EH', 'CF'])}${r.int(1, 20)} ${r.int(1, 9)}${r.pick(['AB', 'DF', 'HQ', 'PL', 'XY'])}`;
      if (has(n, 'country')) return r.pick(L.COUNTRIES);
      const media = has(words(c.e.name), 'photo', 'image', 'media', 'picture', 'gallery');
      if (has(n, 'image', 'photo', 'avatar', 'logo', 'picture', 'cover', 'thumbnail') || (media && has(n, 'url', 'src'))) return `https://picsum.photos/seed/${c.model.name}-${c.e.name}-${i + 1}/800/600`;
      if (has(n, 'url', 'website', 'link')) return `https://www.${slugify(c.thing).replace(/-/g, '')}.com`;
      if (has(n, 'sku', 'code', 'reference', 'ref')) return `${c.e.name.slice(0, 3).toUpperCase()}-${1001 + i}`;
      if (has(n, 'colour', 'color')) return r.pick(L.COLOURS);
      if (n === 'icon' || n.endsWith('icon')) return r.pick(L.ICONS);
      if (has(n, 'language')) return r.pick(L.LANGUAGES);
      if (has(n, 'caption', 'tagline', 'slogan', 'strapline')) return r.pick(L.CAPTIONS);
      if (has(n, 'tags', 'keywords')) return r.pick(L.TAGS);
      if (n === 'size') return r.pick(L.SIZES);
      if (has(n, 'currency')) return c.model.currency;
      if (n === 'status') return 'Active';
      // task-like rows get a to-do title; anything else is titled like a thing ("Riverside Listing")
      if (has(n, 'title', 'subject', 'headline')) return has(words(c.e.name), 'task', 'ticket', 'job', 'issue', 'request', 'todo', 'action', 'assignment', 'enquiry', 'inquiry') ? r.pick(L.TITLES) : c.thing;
      if (n === 'name' || n.endsWith('name') || n === 'label') return c.thing;
      if (f.type === 'text' || has(n, 'description', 'notes', 'note', 'summary', 'bio', 'details', 'comment', 'message', 'body', 'content', 'reason', 'instructions', 'remarks')) {
        return f.type === 'text' ? `${r.pick(L.SENTENCES)} ${r.pick(L.SENTENCES)}` : r.pick(L.SENTENCES);
      }
      return `${c.Label} ${i + 1}`;
    }
    default:
      return undefined;
  }
}
