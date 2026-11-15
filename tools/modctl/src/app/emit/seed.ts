/**
 * Seed emitter: `seed/users.json` + `seed/catalog.json` → an idempotent,
 * strictly sequential seed (`api/prisma/seed-<app>.ts`, pinned into the
 * chassis seed). Rows upsert by natural key; relations are written as the
 * related row's natural key ("category": "audio"), and a relation to User as
 * the email of a user in seed/users.json ("user": "ana@clinic.dev"). Business history
 * (orders, payments, returns…) is NOT seeded here — `seed/scenarios.json` is
 * replayed through the running API so every row passes the real workflows.
 */
import type { EmitFile } from '../../gen/def';
import type { Diagnostics } from '../diagnostics';
import { serverMade, upperFirst, type AppModel, type EntityModel, type FieldModel } from '../model';
import { offsetMs } from '../scenarios';

/**
 * The fields a catalog row can be found by, best first: the public key (unless the server numbers it), the other
 * unique text fields, the numbered field, then a fixed `id`.
 */
function keyCandidates(e: EntityModel): string[] {
  const numbered = e.numbering?.field;
  const out: string[] = [];
  if (e.ui.publicKey && e.ui.publicKey !== numbered) out.push(e.ui.publicKey);
  for (const f of e.fields) if (f.unique && f.type === 'string' && f.name !== numbered && !out.includes(f.name)) out.push(f.name);
  if (numbered) out.push(numbered);
  out.push('id');
  return out;
}

/**
 * The key autoseed writes rows by (and refers to them with): never the numbered field, which the server assigns —
 * a plan may make it the public key later (a car's stock number in its URL) without the demo data knowing it.
 */
export function naturalKey(e: EntityModel): string | undefined {
  return keyCandidates(e).find((c) => c !== e.numbering?.field && c !== 'id');
}

/**
 * The key the seed upserts an entity's catalog rows by, chosen from the rows themselves: the first candidate every row
 * has and every reference to the entity (a relation value in another row) matches. A catalog keyed by `vin` stays
 * keyed by `vin` when the plan makes the numbered stock number the public key. None fits: the natural key, so the
 * check below says what is missing.
 */
function seedKey(e: EntityModel, rows: Record<string, unknown>[], refs: Set<unknown>): string {
  for (const k of keyCandidates(e)) {
    if (!rows.every((r) => r[k] !== undefined && r[k] !== null)) continue;
    const values = new Set(rows.map((r) => r[k]));
    if ([...refs].every((v) => values.has(v))) return k;
  }
  return naturalKey(e) ?? 'id';
}

function topo(model: AppModel, names: string[], d: Diagnostics): string[] {
  const set = new Set(names);
  const out: string[] = [];
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (n: string) => {
    if (state.get(n) === 2) return;
    if (state.get(n) === 1) {
      d.error('seed/catalog.json', `circular relations between seeded entities at ${n}`);
      return;
    }
    state.set(n, 1);
    for (const f of model.entity.get(n)!.fields) if (f.type === 'relation' && !f.external && set.has(f.target!) && f.target !== n) visit(f.target!);
    state.set(n, 2);
    out.push(n);
  };
  for (const n of names) visit(n);
  return out;
}

const isFileRef = (x: unknown) => (typeof x === 'string' && /^(https?:\/\/|unsplash:|\/)/.test(x)) || (!!x && typeof x === 'object' && typeof (x as { url?: unknown }).url === 'string');

/** What is wrong with a catalog value for one of the richer types (D1–D11), or undefined. */
export function seedValueProblem(f: FieldModel, v: unknown): string | undefined {
  if (f.derived) return `${f.name} is kept by the server (${f.derived.kind}): leave it out`;
  switch (f.type) {
    case 'decimal':
      return typeof v === 'number' && Number.isFinite(v) ? undefined : `${f.name} is a number (${JSON.stringify(v)})`;
    case 'list': {
      if (!Array.isArray(v)) return `${f.name} is a list: [ … ]`;
      if (f.of === 'enum') {
        const bad = v.filter((x) => !f.values!.includes(String(x)));
        return bad.length ? `${bad.map((x) => JSON.stringify(x)).join(', ')} not among ${f.values!.join(', ')}` : undefined;
      }
      if (f.of === 'int') return v.every((x) => Number.isInteger(x)) ? undefined : `${f.name} holds whole numbers`;
      if (f.of === 'file') return v.every(isFileRef) ? undefined : `${f.name} holds files: web addresses ("https://…", "unsplash:<id>")`;
      return v.every((x) => typeof x === 'string') ? undefined : `${f.name} holds text values`;
    }
    case 'file':
      return isFileRef(v) ? undefined : `${f.name} is a file: a web address ("https://…", "unsplash:<id>")`;
    case 'geo': {
      const p = v as { lat?: unknown; lng?: unknown };
      return p && typeof p.lat === 'number' && typeof p.lng === 'number' && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 ? undefined : `${f.name} is a point: { "lat": 51.5, "lng": -0.12 }`;
    }
    case 'secret':
      return typeof v === 'string' && v.length >= 4 ? undefined : `${f.name} is a secret of at least 4 characters`;
    case 'relation':
      return f.many && !Array.isArray(v) ? `${f.name} is a list of ${f.target} keys` : undefined;
  }
  if (f.kind === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v))) return `${f.name} is a time of day (HH:MM)`;
  if (f.kind === 'color' && !/^#[0-9a-fA-F]{6}$/.test(String(v))) return `${f.name} is a colour (#rrggbb)`;
  if (f.kind === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v))) return `${f.name} is an email address`;
  if (f.kind === 'url' && !/^https?:\/\//.test(String(v))) return `${f.name} is a web address (https://…)`;
  if (f.kind === 'address' && (typeof v !== 'object' || Array.isArray(v))) return `${f.name} is an address: { "line1", "city", "postcode", "country" }`;
  return undefined;
}

/** A catalog date: ISO, or relative to the seed run ("now-10d", "now+2d-3h", "now+1d@07:30"). Same grammar as `date()` below. */
export function seedDateOk(v: unknown): boolean {
  const m = /^now((?:[+-]\d+[dhm])*)(?:@(\d{1,2}):(\d{2}))?$/.exec(String(v));
  if (m) return m[2] === undefined || (Number(m[2]) < 24 && Number(m[3]) < 60);
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v));
}

/** "Saline solution" → "saline-solution" (the same slug the API makes: runtime/api/platform/values.ts). */
function slugify(text: unknown): string {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/**
 * Catalog rows without the keys the server would make (a slug from its source, a code): filled in here, the same
 * every time (a code from the row's place, not chance), so the seed can find and re-sync the rows by them. Returns a
 * copy; the spec's files are never changed.
 */
export function withServerKeys(model: AppModel, catalog: Record<string, Record<string, unknown>[]>): Record<string, Record<string, unknown>[]> {
  const out: Record<string, Record<string, unknown>[]> = {};
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (const [name, rows] of Object.entries(catalog)) {
    const e = model.entity.get(name);
    if (!e || !Array.isArray(rows)) {
      out[name] = rows;
      continue;
    }
    const made = e.fields.filter((f) => f.kind === 'slug' || f.kind === 'code');
    if (!made.length) {
      out[name] = rows;
      continue;
    }
    const taken = new Map(made.map((f) => [f.name, new Set(rows.map((r) => r?.[f.name]).filter((v) => typeof v === 'string'))]));
    out[name] = rows.map((row, i) => {
      const r = { ...row };
      for (const f of made) {
        if (typeof r[f.name] === 'string' && r[f.name]) continue;
        const used = taken.get(f.name)!;
        let v: string;
        if (f.kind === 'slug') {
          const base = slugify(f.from ? r[f.from] : undefined) || `${name.toLowerCase()}-${i + 1}`;
          v = base;
          for (let n = 2; used.has(v); n++) v = `${base}-${n}`;
        } else {
          // a code from the entity, the field and the row's place: stable across re-seeds
          let h = 2166136261;
          for (const ch of `${name}.${f.name}.${i}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
          do {
            v = '';
            for (let k = 0; k < (f.length ?? 8); k++) {
              v += ALPHA[h % ALPHA.length];
              h = Math.imul(h ^ (k + 1), 2654435761) >>> 0;
            }
          } while (used.has(v));
        }
        used.add(v);
        r[f.name] = v;
      }
      return r;
    });
  }
  return out;
}

/**
 * The key each catalog entity is seeded by (seedKey), from the rows themselves and the references to them — shared
 * by the seed emitter and the seed repair (seed-repair.ts), so the two never disagree.
 */
export function catalogKeys(model: AppModel, catalog: Record<string, Record<string, unknown>[]>): Map<string, string> {
  // every catalog row's relation values, by the entity they point at: the key a target is seeded by must match them
  const refs = new Map<string, Set<unknown>>();
  for (const [name, rows] of Object.entries(catalog)) {
    const e = model.entity.get(name);
    if (!e || !Array.isArray(rows)) continue;
    for (const f of e.fields) {
      if (f.type !== 'relation' || f.external || !f.target) continue;
      for (const row of rows) {
        const v = row?.[f.name];
        if (v === undefined || v === null) continue;
        if (!refs.has(f.target)) refs.set(f.target, new Set());
        // a many-to-many value is a list of the other rows' keys
        for (const one of f.many && Array.isArray(v) ? v : [v]) refs.get(f.target)!.add(one);
      }
    }
  }
  const keys = new Map<string, string>();
  for (const [name, rows] of Object.entries(catalog)) {
    const e = model.entity.get(name);
    if (e && Array.isArray(rows)) keys.set(name, seedKey(e, rows, refs.get(name) ?? new Set()));
  }
  return keys;
}

export function emitSeed(model: AppModel, d: Diagnostics): EmitFile {
  const A = upperFirst(model.name);
  const users = model.seed.users?.users ?? [];
  for (const [i, u] of users.entries()) {
    if (!model.role.has(u.role) || model.tenancy?.roles.some((r) => r.name === u.role)) d.error(`seed/users.json#/users/${i}/role`, `unknown account role "${u.role}"${model.tenancy?.roles.some((r) => r.name === u.role) ? ' (a workspace role: give it under "workspaces")' : ''}`);
    for (const [key, role] of Object.entries(u.workspaces ?? {})) {
      if (!model.tenancy) d.error(`seed/users.json#/users/${i}/workspaces`, 'this app has no workspaces (backend.tenancy)');
      else if (!model.tenancy.roles.some((r) => r.name === role)) d.error(`seed/users.json#/users/${i}/workspaces/${key}`, `"${role}" is not a workspace role (${model.tenancy.roles.map((r) => r.name).join(', ')})`);
    }
  }
  const emails = new Set(users.map((u) => u.email));
  // the keys the server makes (slugs, codes) filled in for rows that leave them out
  const catalog = withServerKeys(model, (model.seed.catalog ?? {}) as Record<string, Record<string, unknown>[]>);
  const meta: Record<string, unknown> = {};
  const keys = catalogKeys(model, catalog);
  for (const [name, rows] of Object.entries(catalog)) {
    const e = model.entity.get(name);
    if (!e) {
      d.error(`seed/catalog.json#/${name}`, `unknown entity "${name}"`);
      continue;
    }
    if (!Array.isArray(rows)) {
      d.error(`seed/catalog.json#/${name}`, 'must be an array of records');
      continue;
    }
    // the key the rows carry (No unique string field: rows carry a fixed `id`, "seed-order-line-1", and upsert by it.)
    const key = keys.get(name)!;
    for (const [ri, row] of rows.entries()) {
      for (const [k, v] of Object.entries(row)) {
        const w = `seed/catalog.json#/${name}/${ri}/${k}`;
        if (k === 'id' && key === 'id') continue;
        if (k === 'state') {
          if (!e.states?.includes(String(v))) d.error(w, `"${v}" is not a ${name} state`);
          continue;
        }
        const f = e.field.get(k);
        if (f?.type === 'relation' && !f.external && v !== null && Array.isArray(catalog[f.target!])) {
          const tk = keys.get(f.target!) ?? 'id';
          for (const one of f.many ? (Array.isArray(v) ? v : [v]) : [v]) {
            if (!catalog[f.target!].some((r) => r?.[tk] === one)) d.error(w, `no ${f.target} in seed/catalog.json has ${tk} ${JSON.stringify(one)}`);
          }
        }
        if (f && v !== null) {
          const bad = seedValueProblem(f, v);
          if (bad) d.error(w, bad);
        }
        if (!f) d.error(w, `${name} has no field "${k}"`);
        else if (f.type === 'enum' && !f.values!.includes(String(v))) d.error(w, `"${v}" is not one of ${f.values!.join(', ')}`);
        else if (f.type === 'relation' && f.external && v !== null && !emails.has(String(v))) d.error(w, `"${v}" is not the email of a user in seed/users.json`);
        else if ((f.type === 'date' || f.type === 'datetime') && v !== null && !seedDateOk(v)) {
          d.error(w, `"${v}" is not a date: use an ISO date, "now", "now-10d", "now+2d-3h" or "now+1d@07:30" (a local clock time)`);
        }
      }
      if (row[key] === undefined) d.error(`seed/catalog.json#/${name}/${ri}`, key === 'id' ? `${name} has no unique string field, so each row needs a fixed "id"` : `missing natural key "${key}"`);
      for (const f of e.fields) {
        // the server makes slugs, codes and kept values, and fills `$actor` and the other worked-out defaults
        if (!f.optional && !serverMade(f) && f.default === undefined && row[f.name] === undefined && f.name !== e.numbering?.field) {
          d.error(`seed/catalog.json#/${name}/${ri}`, `required field "${f.name}" is missing`);
        }
        // `$actor` is whoever writes the row; seeding has no one, so a required link to them is named in the demo row
        if (!f.optional && f.dynamicDefault?.actor && f.type === 'relation' && f.external && row[f.name] === undefined) {
          d.error(`seed/catalog.json#/${name}/${ri}`, `"${f.name}" is the person who wrote the row ($actor), and seeding has no one: give the row a user's email`);
        }
      }
    }
    // A unique field or group may not repeat across rows: the database refuses the second one (and compares
    // text without regard to case). Rows with an empty value in the group never clash.
    for (const g of [...e.fields.filter((f) => f.unique).map((f) => [f.name]), ...e.unique]) {
      const first = new Map<string, number>();
      for (const [ri, row] of rows.entries()) {
        // a value left out takes the field's default, and a default repeats (a day left to `today` is the same day)
        const vals = g.map((n) => {
          if (row[n] !== undefined) return row[n];
          const f = e.field.get(n);
          if (f?.type === 'date' && (f.default === 'now' || f.default === 'today' || !!f.dynamicDefault?.base)) return 'now+0d';
          return f?.default === 'now' ? undefined : f?.default;
        });
        if (vals.some((v) => v === undefined || v === null)) continue;
        // a date is compared by its day: two clock times on one day are one date to the database
        const k = JSON.stringify(vals.map((v, i) => (typeof v === 'string' ? (e.field.get(g[i])?.type === 'date' ? v.replace(/@.*$/, '') : v).toLowerCase() : v)));
        const at = first.get(k);
        if (at === undefined) first.set(k, ri);
        else d.error(`seed/catalog.json#/${name}/${ri}`, `repeats row ${at} on ${g.length > 1 ? `(${g.join(', ')})` : g[0]}, which must be unique`);
      }
    }
    meta[name] = {
      delegate: e.delegate,
      key,
      relations: Object.fromEntries(e.fields.filter((f) => f.type === 'relation' && !f.external && !f.many).map((f) => [f.name, { target: f.target, fk: f.fk }])),
      // D11: many-to-many lists, by the other rows' keys
      ...(e.fields.some((f) => f.many) ? { many: Object.fromEntries(e.fields.filter((f) => f.type === 'relation' && f.many).map((f) => [f.name, f.target])) } : {}),
      // D9 points (two columns), D7 secrets (hashed), D4 files (a web address)
      ...(e.fields.some((f) => f.type === 'geo') ? { geo: e.fields.filter((f) => f.type === 'geo').map((f) => f.name) } : {}),
      ...(e.fields.some((f) => f.type === 'secret') ? { secrets: e.fields.filter((f) => f.type === 'secret').map((f) => f.name) } : {}),
      ...(e.fields.some((f) => f.type === 'file' || (f.type === 'list' && f.of === 'file')) ? { files: e.fields.filter((f) => f.type === 'file' || (f.type === 'list' && f.of === 'file')).map((f) => f.name) } : {}),
      // D14: what a row that leaves these out gets (a moment from the seed run, or a setting's value)
      ...(() => {
        const defs = Object.fromEntries(
          e.fields
            .filter((f) => f.dynamicDefault && !f.dynamicDefault.actor)
            .map((f) => [f.name, f.dynamicDefault!.setting !== undefined ? { value: model.settings.get(f.dynamicDefault!.setting)?.value ?? null } : { base: f.dynamicDefault!.base, offsetMs: f.dynamicDefault!.offsetMs ?? 0 }]),
        );
        return Object.keys(defs).length ? { defaults: defs } : {};
      })(),
      // relations to User: the catalog names the user by email; the value is its id
      users: Object.fromEntries(e.fields.filter((f) => f.type === 'relation' && f.external).map((f) => [f.name, f.fk])),
      dates: e.fields.filter((f) => f.type === 'date' || f.type === 'datetime').map((f) => f.name),
      ...(e.fields.some((f) => f.type === 'date') ? { days: e.fields.filter((f) => f.type === 'date').map((f) => f.name) } : {}),
      workflow: e.workflow ? { name: e.workflow, initial: e.initial } : null,
      numbering: e.numbering ?? null,
      // A1: numbered per workspace, as the running app numbers them
      ...(e.tenant ? { tenant: true } : {}),
      // rows that bring their own number in the sequence's form ("MM-1007"): the sequence starts after the highest,
      // so the first record the app numbers can't take one of theirs
      ...(() => {
        const n = e.numbering;
        if (!n) return {};
        const re = new RegExp(`^${n.prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`);
        const top = Math.max(0, ...rows.map((r) => Number(re.exec(String(r[n.field] ?? ''))?.[1] ?? 0)));
        return top >= n.start ? { floor: top } : {};
      })(),
      // what the server owns once a row exists: a re-seed leaves these alone (see the update below)
      keep: [...e.system, ...(e.workflow ? ['state'] : [])].sort(),
    };
  }
  const order = topo(model, Object.keys(meta), d);
  const floors = Object.values(meta).some((m) => (m as { floor?: number }).floor);
  // Catalog rows exist before the scenarios' history, which replays in the past: their `seed` events are
  // stamped at its start (the earliest step, a day earlier for safety), so a history read by time begins there.
  const steps = (model.seed.scenarios?.scenarios ?? []).flatMap((s) => s.steps);
  const historyStart = steps.length ? Math.min(0, ...steps.map((st) => offsetMs(st.at ?? 'now'))) - 86_400_000 : 0;
  const anyDays = model.entities.some((e) => e.fields.some((f) => f.type === 'date') && Object.keys(meta).includes(e.name));
  const contents = `import type { PrismaClient } from '../src/prisma/client';
import * as bcrypt from 'bcryptjs';

type Row = Record<string, unknown>;
interface SeedMeta {
  delegate: string;
  key: string;
  relations: Record<string, { target: string; fk: string }>;
  /** many-to-many lists: field → the other entity (values are its rows' keys) */
  many?: Record<string, string>;
  /** points: two columns each */
  geo?: string[];
  /** hashed on the way in */
  secrets?: string[];
  /** files given by web address */
  files?: string[];
  /** worked-out defaults for fields a row leaves out */
  defaults?: Record<string, { value?: unknown; base?: 'now' | 'today'; offsetMs?: number }>;
  users: Record<string, string>;
  dates: string[];${anyDays ? `
  /** Date-only fields: stored as the calendar day in the app's time zone. */
  days?: string[];` : ''}
  workflow: { name: string; initial: string } | null;
  /** A1: its rows belong to a workspace (and are numbered per workspace) */
  tenant?: boolean;
  numbering: { field: string; seq: string; prefix: string; pad: number; start: number } | null;${floors ? `
  /** The highest number the catalog's rows bring themselves: the sequence never hands it out again. */
  floor?: number;` : ''}
  keep: string[];
}

const USERS = ${JSON.stringify(users, null, 2)};

const META: Record<string, SeedMeta> = ${JSON.stringify(meta, null, 2)};

/** When a seeded row's history starts: before the scenarios' first step. */
const SEED_AT = ${historyStart ? `new Date(Date.now() - ${-historyStart})` : 'new Date()'};

const CATALOG: [string, Row[]][] = ${JSON.stringify(order.map((n) => [n, catalog[n]]), null, 2)};

/** A file given by web address, as a file field keeps it. */
function file(v: unknown): unknown {
  if (v === null || v === undefined) return undefined;
  if (Array.isArray(v)) return v.map(file);
  if (typeof v === 'string') return { url: v, name: v.split('/').pop()?.split('?')[0] || 'file' };
  return v;
}

/** "now", "now-10d", "now+2d-3h", "now+1d@07:30" (then set to that local clock time), or an ISO date. */
function date(v: unknown): Date | null {
  if (v === null || v === undefined || v === '') return null;
  const m = /^now((?:[+-]\\d+[dhm])*)(?:@(\\d{1,2}):(\\d{2}))?$/.exec(String(v));
  if (!m) return new Date(String(v));
  let t = Date.now();
  for (const [, sign, n, unit] of m[1].matchAll(/([+-])(\\d+)([dhm])/g)) {
    t += (sign === '-' ? -1 : 1) * Number(n) * { d: 86_400_000, h: 3_600_000, m: 60_000 }[unit as 'd' | 'h' | 'm'];
  }
  const at = new Date(t);
  if (m[2] !== undefined) at.setHours(Number(m[2]), Number(m[3]), 0, 0);
  return at;
}
${
  anyDays
    ? `
/** A \`date\` field: the calendar day \`v\` falls on in the app's time zone (${model.timezone}), at midnight UTC. */
function day(v: unknown): Date | null {
  if (typeof v === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(v)) return new Date(\`\${v}T00:00:00Z\`);
  const at = date(v);
  if (!at || Number.isNaN(at.getTime())) return at;
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: ${JSON.stringify(model.timezone)}, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  return new Date(\`\${ymd}T00:00:00Z\`);
}
`
    : ''
}
/** Staff accounts + reference catalog for ${model.title}. Idempotent; sequential (no parallel inserts). */
export async function seed${A}(prisma: PrismaClient): Promise<void> {
  for (const u of USERS) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { firstName: u.firstName, lastName: u.lastName, role: u.role as never, isActive: true },
      create: { email: u.email, passwordHash: bcrypt.hashSync(u.password, 10), firstName: u.firstName, lastName: u.lastName, role: u.role as never },
    });
    console.log(\`Seeded \${u.role.padEnd(16)} \${u.email}\`);
  }
  const ids = new Map<string, string>();
  const db = (entity: string) => (prisma as unknown as Record<string, any>)[META[entity].delegate];
  const lookup = async (entity: string, key: unknown): Promise<string> => {
    const cached = ids.get(\`\${entity}:\${key}\`);
    if (cached) return cached;
    const found = await db(entity).findFirst({ where: { [META[entity].key]: key }, select: { id: true } });
    if (!found) throw new Error(\`seed: \${entity} "\${key}" not found\`);
    ids.set(\`\${entity}:\${key}\`, found.id);
    return found.id;
  };
  const userIdOf = async (email: unknown): Promise<string> => userId(email);
  const userId = async (email: unknown): Promise<string> => {
    const cached = ids.get(\`User:\${email}\`);
    if (cached) return cached;
    const found = await prisma.user.findUnique({ where: { email: String(email) }, select: { id: true } });
    if (!found) throw new Error(\`seed: no user "\${email}"\`);
    ids.set(\`User:\${email}\`, found.id);
    return found.id;
  };
  for (const [entity, rows] of CATALOG) {
    const m = META[entity];
    let created = 0;
    for (const [ri, row] of rows.entries()) {
      try {
        const data: Row = {};
        const links: Record<string, string[]> = {};
        for (const [k, dflt] of Object.entries(m.defaults ?? {})) {
          if (row[k] !== undefined) continue;
          if ('value' in dflt) data[k] = dflt.value;
          else {
            const at = new Date(Date.now() + (dflt.offsetMs ?? 0));
            data[k] = dflt.base === 'today' ? new Date(\`\${new Intl.DateTimeFormat('en-CA', { timeZone: ${JSON.stringify(model.timezone)}, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)}T00:00:00Z\`) : at;
          }
        }
        for (const [k, v] of Object.entries(row)) {
          const rel = m.relations[k];
          if (rel) data[rel.fk] = v === null ? null : await lookup(rel.target, v);
          else if (m.many?.[k]) links[k] = await Promise.all((Array.isArray(v) ? v : []).map((x) => lookup(m.many![k], x)));
          else if (m.geo?.includes(k)) {
            const p = v as { lat?: number; lng?: number } | null;
            data[\`\${k}Lat\`] = p?.lat ?? null;
            data[\`\${k}Lng\`] = p?.lng ?? null;
          } else if (m.secrets?.includes(k)) data[k] = v === null ? null : bcrypt.hashSync(String(v), 10);
          else if (m.files?.includes(k)) {
            if (v !== null) data[k] = file(v);
          } else if (m.users[k]) data[m.users[k]] = v === null ? null : await userId(v);
          else if (m.dates.includes(k)) data[k] = ${anyDays ? 'm.days?.includes(k) ? day(v) : date(v)' : 'date(v)'};
          else data[k] = v;
        }
        const existing = await db(entity).findFirst({ where: { [m.key]: row[m.key] }, select: { id: true } });
        let id: string;
        if (existing) {
          // a re-seed syncs what the catalog fixes, never what the server or the clock moved since:
          // system fields (counters, copies), the workflow state, and dates written relative to "now"
          const relative = (k: string) => m.dates.includes(k) && typeof row[k] === 'string' && String(row[k]).startsWith('now');
          const sync: Row = Object.fromEntries(Object.entries(data).filter(([k]) => !m.keep.includes(k) && !relative(k)));
          for (const [k, ids] of Object.entries(links)) sync[k] = { set: ids.map((x) => ({ id: x })) };
          if (Object.keys(sync).length) await db(entity).update({ where: { id: existing.id }, data: sync });
          id = existing.id;
        } else {
          if (m.numbering && data[m.numbering.field] === undefined) {
            const seq = m.tenant && typeof data.workspaceId === 'string' ? \`\${m.numbering.seq}@\${data.workspaceId}\`.slice(0, 191) : m.numbering.seq;
            await prisma.appSequence.upsert({ where: { name: seq }, create: { name: seq, value: m.numbering.start - 1 }, update: {} });
            const s = await prisma.appSequence.update({ where: { name: seq }, data: { value: { increment: 1 } } });
            data[m.numbering.field] = \`\${m.numbering.prefix}\${String(s.value).padStart(m.numbering.pad, '0')}\`;
          }
          for (const [k, ids] of Object.entries(links)) data[k] = { connect: ids.map((x) => ({ id: x })) };
          const rec = await db(entity).create({ data });
          id = rec.id;
          created++;
          if (m.workflow) {
            await prisma.workflowEvent.create({
              data: { workflow: m.workflow.name, entity, recordId: id, from: null, to: String(row.state ?? m.workflow.initial), action: 'seed', actorId: 'system', actorRole: 'SYSTEM', createdAt: SEED_AT },
            });
          }
        }
        ids.set(\`\${entity}:\${row[m.key]}\`, id);
      } catch (err) {
        // which row, and the database's own last word on it (Prisma's message ends with the reason)
        const why = String((err as Error).message).split('\\n').map((l) => l.trim()).filter(Boolean).pop();
        throw new Error(\`seed: \${entity} row \${ri} (\${m.key} \${JSON.stringify(row[m.key])}) — \${why}\`);
      }
    }
${floors ? `    if (m.numbering && m.floor) {
      await prisma.appSequence.upsert({ where: { name: m.numbering.seq }, create: { name: m.numbering.seq, value: m.floor }, update: {} });
      await prisma.appSequence.updateMany({ where: { name: m.numbering.seq, value: { lt: m.floor } }, data: { value: m.floor } });
    }
` : ''}    console.log(\`Seeded \${entity.padEnd(16)} \${rows.length} (\${created} new)\`);
  }${model.tenancy ? `
  // A1: who belongs to which workspace, in what role
  for (const u of USERS as { email: string; workspaces?: Record<string, string> }[]) {
    for (const [key, role] of Object.entries(u.workspaces ?? {})) {
      const workspaceId = await lookup(${JSON.stringify(model.tenancy.entity)}, key);
      const userId = await userIdOf(u.email);
      await prisma.appMember.upsert({ where: { workspaceId_userId: { workspaceId, userId } }, create: { workspaceId, userId, role }, update: { role } });
    }
  }` : ''}
}
`;
  return { path: `api/prisma/seed-${model.name}.ts`, contents };
}
