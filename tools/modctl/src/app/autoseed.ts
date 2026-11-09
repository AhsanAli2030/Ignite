/**
 * `app:autoseed` — demo data from the data model alone, no AI. Every field gets a value from its type
 * and its name ("email" → an address, "price" → a price, "dueAt" → a date ahead), relations point at
 * rows seeded before them, and workflow subjects are spread across their states. The same model gives
 * the same files every time: each entity draws from its own seeded random stream.
 *
 * Output: seed/users.json (one person per role, plus a user per row for entities that belong to a
 * user, e.g. Patient.user) and seed/catalog.json (rows by natural key, or a fixed `id` when the entity
 * has no unique string field). Scenarios are left alone.
 */
import { naturalKey } from './emit/seed';
import type { AppModel, EntityModel, FieldModel } from './model';
import * as L from './autoseed-lists';

export type Volume = 'small' | 'medium' | 'large';
export type SeedUser = { email: string; password: string; firstName: string; lastName: string; role: string };
type Row = Record<string, unknown>;
type Person = { first: string; last: string };

export interface AutoseedOpts {
  volume?: Volume;
  /** Names for the demo user of each role (Studio passes the brief's personas). */
  people?: { role: string; name: string }[];
  password?: string;
}

export interface AutoseedResult {
  users: SeedUser[];
  catalog: Record<string, Row[]>;
  counts: Record<string, number>;
  /** Entities left out, and why. */
  skipped: Record<string, string>;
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
  if (referencedBy >= 2 && own <= 4) return Math.max(4, Math.round(base * 0.5));
  if (/(line|item|entry|reading|log|message|comment|payment|event|note)s?$/.test(n)) return Math.round(base * 1.5);
  return base;
}

/** The role whose users an entity belongs to (Patient.user → PATIENT), if any. */
function ownerRole(model: AppModel, e: EntityModel): string | undefined {
  const reg = model.registrations.find((r) => r.principal === e.name);
  if (reg) return reg.role;
  const scoped = [...e.scopes.values()].find((b) => b.principal === e.name && !b.via);
  if (scoped) return scoped.role;
  return model.roles.find((r) => !r.chassis && r.name === e.name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase())?.name;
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

export function autoseed(model: AppModel, opts: AutoseedOpts = {}): AutoseedResult {
  const base = ROWS[opts.volume ?? 'medium'];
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

  for (const e of order(model)) {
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

    const rows: Row[] = [];
    for (let i = 0; i < count; i++) {
      const row: Row = {};
      // a person for person-like rows; a row that belongs to a user takes that user's name
      let owner: SeedUser | undefined;
      if (userRel && role) owner = i === 0 && demo.get(role) ? demo.get(role) : newUser(role);
      const who: Person = owner ? { first: owner.firstName, last: owner.lastName } : { first: r.pick(L.FIRST_NAMES), last: r.pick(L.LAST_NAMES) };
      const offset = r.int(-30, 45); // shared by start/end-like dates so an end follows its start
      const span = r.int(1, 7);
      const startClock = clock(r);
      const lasts = r.pick([30, 45, 60, 90]); // a start and end at moments (an appointment) are minutes apart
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
          if (f.optional && !r.chance(0.85)) continue;
          const t = model.entity.get(f.target!)!;
          const tk = naturalKey(t) ?? 'id';
          // people only see their own rows, and the first of them is the demo login: about a third go to them, so their area isn't empty
          const theirs = i % 3 === 0 && [...e.scopes.values()].some((s) => s.via === f.name);
          row[f.name] = f.unique ? parent[i % parent.length][tk] : theirs ? parent[0][tk] : parent[(i + r.int(0, parent.length - 1)) % parent.length][tk];
          continue;
        }
        // optional fields: mostly filled; a field with a default is sometimes left to it
        if (f.optional && !r.chance(0.8)) continue;
        if (f.default !== undefined && r.chance(0.5)) continue;
        const v = value(f, { r, i, who, person, thing, Label, model, e, offset, span, startClock, lasts, owner });
        if (v !== undefined) row[f.name] = unique(f, v, i);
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
      if (clash() >= 0) continue;
      groups.forEach((g, gi) => { const k = groupKey(g, row, e); if (k !== null) taken[gi].add(k); });
      if (states.length) row.state = states[rows.length % states.length];
      if (!key) row.id = `seed-${slugify(words(e.name))}-${rows.length + 1}`;
      else if (row[key] === undefined) row[key] = unique(e.field.get(key)!, `${slugify(Label)}-${rows.length + 1}`, i);
      rows.push(row);
    }
    catalog[e.name] = rows;
  }

  const counts = Object.fromEntries(Object.entries(catalog).map(([k, v]) => [k, v.length]));
  return { users, catalog, counts, skipped };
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
      if (moments && END_MOMENT.test(n)) return rel(c.offset, later(c.startClock, c.lasts));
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
