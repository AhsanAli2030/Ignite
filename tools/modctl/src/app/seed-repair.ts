/**
 * Demo data repaired in code: what the seed check (emit/seed.ts) finds wrong with seed/users.json and
 * seed/catalog.json, fixed where it has one right answer — the nearest state, enum value or role; a field the record
 * doesn't have dropped; a missing id, key or required value filled in; a date the generator can't read made "now"; a
 * reference to a row that doesn't exist pointed at one that does (or cleared, when optional); a repeated unique row
 * dropped. Studio's builds use it so demo data never stops a build (studio/builder/src/seed-fix.ts). Reads the
 * generator's own messages, as the builder's autofix does for pages; what it can't fix is returned as is.
 */
import { catalogKeys } from './emit/seed';
import { humanize, kebab, type AppModel, type FieldModel } from './model';

type Row = Record<string, unknown>;
export type Seed = { users?: { users: { email: string; role: string; [k: string]: unknown }[] }; catalog?: Record<string, Row[]> };
export type SeedProblem = { where: string; message: string };

function distance(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return d[x.length][y.length];
}
const nearest = (v: unknown, options: readonly string[]) => [...options].sort((a, b) => distance(String(v), a) - distance(String(v), b))[0];
/** "pre-owned", "Pre Owned" → PRE_OWNED: the value an enum or a state spells this way, if it has one. */
const spelled = (v: unknown, options: readonly string[]) => {
  const want = String(v).trim().toUpperCase().replace(/[\s-]+/g, '_');
  return options.find((x) => x.toUpperCase() === want);
};
/** The nearest option when it is near enough to be a typo of it. */
const near = (v: unknown, options: readonly string[]) => {
  const n = nearest(v, options);
  return n !== undefined && distance(String(v), n) <= Math.max(2, Math.floor(n.length / 3)) ? n : undefined;
};

export function repairSeed(model: AppModel, seed: Seed, problems: SeedProblem[]): { seed: Seed; fixed: string[]; left: SeedProblem[] } {
  const out: Seed = structuredClone(seed);
  const catalog = out.catalog ?? {};
  const users = out.users?.users ?? [];
  const keys = catalogKeys(model, catalog);
  const fixed: string[] = [];
  const left: SeedProblem[] = [];
  const drop = new Map<string, Set<number>>();
  const firstKeyOf = (entity: string): unknown => {
    const rows = catalog[entity];
    const k = keys.get(entity) ?? 'id';
    return Array.isArray(rows) ? rows.find((r) => r?.[k] !== undefined && r?.[k] !== null)?.[k] : undefined;
  };
  const firstUser = () => (users.find((u) => model.roles.find((r) => r.name === u.role)?.staff) ?? users[0])?.email;
  const defaultOf = (f: FieldModel, name: string, ri: number): unknown => {
    if (f.default !== undefined) return f.default;
    if (f.type === 'enum') return f.values?.[0];
    if (f.type === 'boolean') return false;
    if (f.type === 'int' || f.type === 'money') return 0;
    if (f.type === 'date' || f.type === 'datetime') return 'now';
    if (f.type === 'relation') return f.external ? firstUser() : firstKeyOf(f.target!);
    return `${humanize(name)} ${humanize(f.name).toLowerCase()} ${ri + 1}`;
  };

  for (const p of problems) {
    const m = /^seed\/(users|catalog)\.json#\/(.*)$/.exec(p.where);
    if (!m) {
      left.push(p);
      continue;
    }
    const at = m[2].split('/').filter(Boolean);
    const done = (what: string) => fixed.push(`${p.where.replace(/^seed\//, '')}: ${what}`);
    if (m[1] === 'users') {
      const u = users[Number(at[1])];
      if (at[0] === 'users' && at[2] === 'role' && u && model.roles.length) {
        const to = nearest(u.role, model.roles.map((r) => r.name));
        done(`role "${u.role}" → "${to}"`);
        u.role = to;
      } else left.push(p);
      continue;
    }
    const [name, riText, field] = at;
    const e = model.entity.get(name);
    const rows = catalog[name];
    if (!e || !Array.isArray(rows)) {
      if (name && (/^unknown entity/.test(p.message) || /must be an array/.test(p.message)) && at.length === 1) {
        delete catalog[name];
        done(`dropped "${name}"`);
      } else left.push(p);
      continue;
    }
    const ri = Number(riText);
    const row = rows[ri];
    if (!row) {
      left.push(p);
      continue;
    }
    const f = field ? e.field.get(field) : undefined;
    const v = field ? row[field] : undefined;
    if (field === 'state' && /is not a .* state$/.test(p.message) && e.states?.length) {
      const to = spelled(v, e.states) ?? near(v, e.states) ?? e.initial ?? e.states[0];
      row.state = to;
      done(`state "${v}" → "${to}"`);
    } else if (field && / has no field "/.test(p.message)) {
      delete row[field];
      done(`dropped "${field}"`);
    } else if (f?.type === 'enum' && / is not one of /.test(p.message) && f.values?.length) {
      const to = spelled(v, f.values) ?? near(v, f.values) ?? (f.default !== undefined ? String(f.default) : f.values[0]);
      row[field] = to;
      done(`${field} "${v}" → "${to}"`);
    } else if (f && / is not the email of a user/.test(p.message)) {
      const to = f.optional ? null : firstUser();
      row[field] = to;
      done(`${field} "${v}" → ${JSON.stringify(to)}`);
    } else if (f && / is not a date/.test(p.message)) {
      row[field] = 'now';
      done(`${field} "${v}" → "now"`);
    } else if (f?.type === 'relation' && /^no .* in seed\/catalog\.json has /.test(p.message)) {
      const to = f.optional ? null : firstKeyOf(f.target!);
      if (to === undefined) left.push(p);
      else {
        row[field] = to;
        done(`${field} "${v}" (no such ${f.target}) → ${JSON.stringify(to)}`);
      }
    } else if (/each row needs a fixed "id"/.test(p.message)) {
      row.id = `seed-${kebab(name)}-${ri + 1}`;
      done(`id "${row.id}"`);
    } else if (/^missing natural key "/.test(p.message)) {
      const key = /^missing natural key "([^"]+)"/.exec(p.message)![1];
      const n = e.numbering;
      const taken = new Set(rows.map((r) => r?.[key]));
      let value: string;
      let i = ri;
      do {
        // a key that is an email stays one (QA 2026-11-28: "donor-contact-9" failed the email check three rounds running)
        const email = e.field.get(key)?.kind === 'email' || /email/i.test(key);
        value = n && n.field === key ? `${n.prefix}${String(n.start + i).padStart(n.pad, '0')}` : email ? `${kebab(name)}-${i + 1}@example.com` : `${kebab(name)}-${i + 1}`;
        i++;
      } while (taken.has(value));
      row[key] = value;
      done(`${key} "${value}"`);
    } else if (/^required field "/.test(p.message)) {
      const fname = /^required field "([^"]+)"/.exec(p.message)![1];
      const ff = e.field.get(fname);
      const to = ff ? defaultOf(ff, name, ri) : undefined;
      if (to === undefined) left.push(p);
      else {
        row[fname] = to;
        done(`${fname} ${JSON.stringify(to)}`);
      }
    } else if (/^repeats row \d+ on /.test(p.message)) {
      if (!drop.has(name)) drop.set(name, new Set());
      drop.get(name)!.add(ri);
      done('dropped (it repeats a unique value of an earlier row)');
    } else left.push(p);
  }
  for (const [name, idx] of drop) catalog[name] = catalog[name].filter((_, i) => !idx.has(i));
  if (out.catalog) out.catalog = catalog;
  return { seed: out, fixed, left };
}
