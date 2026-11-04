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
import { upperFirst, type AppModel, type EntityModel } from '../model';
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

/** A catalog date: ISO, or relative to the seed run ("now-10d", "now+2d-3h", "now+1d@07:30"). Same grammar as `date()` below. */
export function seedDateOk(v: unknown): boolean {
  const m = /^now((?:[+-]\d+[dhm])*)(?:@(\d{1,2}):(\d{2}))?$/.exec(String(v));
  if (m) return m[2] === undefined || (Number(m[2]) < 24 && Number(m[3]) < 60);
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v));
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
        refs.get(f.target)!.add(v);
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
  for (const [i, u] of users.entries()) if (!model.role.has(u.role)) d.error(`seed/users.json#/users/${i}/role`, `unknown role "${u.role}"`);
  const emails = new Set(users.map((u) => u.email));
  const catalog = (model.seed.catalog ?? {}) as Record<string, Record<string, unknown>[]>;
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
          if (!catalog[f.target!].some((r) => r?.[tk] === v)) d.error(w, `no ${f.target} in seed/catalog.json has ${tk} ${JSON.stringify(v)}`);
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
        if (!f.optional && f.default === undefined && row[f.name] === undefined && f.name !== e.numbering?.field) {
          d.error(`seed/catalog.json#/${name}/${ri}`, `required field "${f.name}" is missing`);
        }
      }
    }
    // A unique field or group may not repeat across rows: the database refuses the second one (and compares
    // text without regard to case). Rows with an empty value in the group never clash.
    for (const g of [...e.fields.filter((f) => f.unique).map((f) => [f.name]), ...e.unique]) {
      const first = new Map<string, number>();
      for (const [ri, row] of rows.entries()) {
        const vals = g.map((n) => row[n]);
        if (vals.some((v) => v === undefined || v === null)) continue;
        const k = JSON.stringify(vals.map((v) => (typeof v === 'string' ? v.toLowerCase() : v)));
        const at = first.get(k);
        if (at === undefined) first.set(k, ri);
        else d.error(`seed/catalog.json#/${name}/${ri}`, `repeats row ${at} on ${g.length > 1 ? `(${g.join(', ')})` : g[0]}, which must be unique`);
      }
    }
    meta[name] = {
      delegate: e.delegate,
      key,
      relations: Object.fromEntries(e.fields.filter((f) => f.type === 'relation' && !f.external).map((f) => [f.name, { target: f.target, fk: f.fk }])),
      // relations to User: the catalog names the user by email; the value is its id
      users: Object.fromEntries(e.fields.filter((f) => f.type === 'relation' && f.external).map((f) => [f.name, f.fk])),
      dates: e.fields.filter((f) => f.type === 'date' || f.type === 'datetime').map((f) => f.name),
      ...(e.fields.some((f) => f.type === 'date') ? { days: e.fields.filter((f) => f.type === 'date').map((f) => f.name) } : {}),
      workflow: e.workflow ? { name: e.workflow, initial: e.initial } : null,
      numbering: e.numbering ?? null,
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
  users: Record<string, string>;
  dates: string[];${anyDays ? `
  /** Date-only fields: stored as the calendar day in the app's time zone. */
  days?: string[];` : ''}
  workflow: { name: string; initial: string } | null;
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
        for (const [k, v] of Object.entries(row)) {
          const rel = m.relations[k];
          if (rel) data[rel.fk] = v === null ? null : await lookup(rel.target, v);
          else if (m.users[k]) data[m.users[k]] = v === null ? null : await userId(v);
          else if (m.dates.includes(k)) data[k] = ${anyDays ? 'm.days?.includes(k) ? day(v) : date(v)' : 'date(v)'};
          else data[k] = v;
        }
        const existing = await db(entity).findFirst({ where: { [m.key]: row[m.key] }, select: { id: true } });
        let id: string;
        if (existing) {
          // a re-seed syncs what the catalog fixes, never what the server or the clock moved since:
          // system fields (counters, copies), the workflow state, and dates written relative to "now"
          const relative = (k: string) => m.dates.includes(k) && typeof row[k] === 'string' && String(row[k]).startsWith('now');
          const sync = Object.fromEntries(Object.entries(data).filter(([k]) => !m.keep.includes(k) && !relative(k)));
          if (Object.keys(sync).length) await db(entity).update({ where: { id: existing.id }, data: sync });
          id = existing.id;
        } else {
          if (m.numbering && data[m.numbering.field] === undefined) {
            await prisma.appSequence.upsert({ where: { name: m.numbering.seq }, create: { name: m.numbering.seq, value: m.numbering.start - 1 }, update: {} });
            const s = await prisma.appSequence.update({ where: { name: m.numbering.seq }, data: { value: { increment: 1 } } });
            data[m.numbering.field] = \`\${m.numbering.prefix}\${String(s.value).padStart(m.numbering.pad, '0')}\`;
          }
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
  }
}
`;
  return { path: `api/prisma/seed-${model.name}.ts`, contents };
}
