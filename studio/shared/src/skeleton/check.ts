/**
 * The skeleton's checker: everything the two generators rely on, said in the Brief's own words while it is written
 * (the interviewer's update_brief, a person's edit) and before Approve. A skeleton that passes here compiles; the
 * builder's wrapper (studio/builder/src/skeleton-check.ts) then holds the output to the generator's own schemas.
 */
import type { Brief, BriefRecord } from '../brief';
import { modelName } from '../contract';
import { compileSchema, pluralize, lowerFirst, screaming, stampOf } from './schema';
import { compileWorkflows } from './workflows';

export type SkeletonIssue = { where: string; message: string };

const DATE_TYPES = new Set(['date', 'datetime']);
const BUILT_IN = new Set(['createdAt', 'updatedAt', 'createdBy']);
/** a typed value put into a field must suit it: a line of text isn't an address, a photo or a number */
const FITS: Record<string, string[]> = {
  text: ['text', 'longText', 'email', 'phone', 'url', 'slug', 'color', 'code', 'markdown', 'richText', 'enum', 'time'],
  longText: ['longText', 'text', 'richText', 'markdown'],
  number: ['number', 'decimal', 'percent', 'duration', 'money'],
  money: ['money', 'number'],
  date: ['date'],
  datetime: ['datetime', 'date'],
  boolean: ['boolean'],
  enum: ['enum', 'text'],
  relation: ['relation'],
};

/** The names an expression may start with anywhere (the generator's own roots, and the skeleton's `$me`). */
const ROOTS = new Set(['now', 'today', 'note', 'settings', 'actor', 'me', 'item', 'user', 'principal']);

/**
 * Every `$name` the steps, data and preconditions of a move or an action use must be one the generator knows there: a
 * root, `$row` on a record, `$input` with inputs, `$made` after `creates`, or an alias an earlier step names with `as`.
 * Caught in the Brief, so the Spec never meets an "unknown $d" from its own compiled workflows.
 */
function unknownNames(parts: unknown[], allowed: Set<string>): string[] {
  const aliases = new Set<string>();
  const walk = (v: unknown, visit: (s: string) => void): void => {
    if (typeof v === 'string') visit(v);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, visit));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'as' && typeof x === 'string') aliases.add(x); walk(x, visit); }
  };
  for (const p of parts) walk(p, () => {});
  const out = new Set<string>();
  for (const p of parts) walk(p, (s) => {
    for (const m of s.matchAll(/(?:^|[{(\s,])\$([A-Za-z_][\w]*)/g)) if (!allowed.has(m[1]) && !ROOTS.has(m[1]) && !aliases.has(m[1])) out.add(m[1]);
  });
  return [...out];
}

export function checkSkeleton(b: Brief): SkeletonIssue[] {
  const out: SkeletonIssue[] = [];
  const bad = (where: string, message: string) => out.push({ where, message });
  const roles = new Set(b.roles.map((r) => r.key));
  const rec = new Map(b.records.map((r) => [r.key, r]));
  const fieldOf = (r: BriefRecord, k: string) => r.fields.find((f) => f.key === k);
  /** a relation field that ends at a person: a profile record (or the profile's own `user`) */
  const toPerson = (r: BriefRecord, k: string) => {
    if (k === 'user' && r.profileOf) return true;
    if (k === 'createdBy') return !!r.audit;
    const f = fieldOf(r, k);
    return !!f?.relation && !f.relation.many && !!rec.get(f.relation.to)?.profileOf;
  };
  /** the child lists a record has: explicit inverses, else the child model's plural */
  const listsOf = (r: BriefRecord) => {
    const lists = new Map<string, BriefRecord>();
    for (const c of b.records) for (const f of c.fields) {
      if (f.relation?.to === r.key && !f.relation.many) lists.set(f.relation.inverse ?? lowerFirst(pluralize(modelName(c.key))), c);
    }
    return lists;
  };
  const rolesOk = (where: string, keys: string[] | undefined) => {
    for (const k of keys ?? []) if (!roles.has(k)) bad(where, `"${k}" isn't one of the roles`);
  };

  const profiles = new Map<string, string>();
  for (const r of b.records) {
    const at = `records.${r.key}`;
    if (r.profileOf) {
      if (!roles.has(r.profileOf)) bad(at, `profileOf "${r.profileOf}" isn't one of the roles`);
      if (profiles.has(r.profileOf)) bad(at, `${r.profileOf} already has a profile (${profiles.get(r.profileOf)})`);
      profiles.set(r.profileOf, r.key);
      const how = b.access?.signUp?.find((s) => s.role === r.profileOf)?.how;
      if (how && how !== 'self') bad(at, `${r.profileOf} ${how === 'invite' ? 'is invited' : 'has an account from the start'}: only a role that signs up itself has a profile record (the generator can't invite people into a role with one). Drop profileOf, or let them sign up`);
    }
    if (typeof r.ref === 'string' && !fieldOf(r, r.ref)) bad(at, `ref "${r.ref}" isn't a field of ${r.label}`);
    // ownedBy names whose rows they are. A staff role's never are (row ownership is for people outside the team): one
    // named for rows that can't be without a customer's profile means that customer ("the owner" of a dog is its owner,
    // not the shop's owner role)
    if (r.ownedBy && !r.profileOf && b.roles.find((x) => x.key === r.ownedBy)?.staff) {
      const belongs = r.fields.filter((f) => f.required && f.relation && !f.relation.many).map((f) => ({ f, role: rec.get(f.relation!.to)?.profileOf })).filter((x) => !!x.role);
      if (belongs.length && !belongs.some((x) => x.role === r.ownedBy)) {
        bad(at, `ownedBy "${r.ownedBy}", but ${r.label} belongs to ${belongs.map((x) => `${x.role} (through "${x.f.key}")`).join(' or ')}: set ownedBy to that role`);
      }
    }
    if (r.ref && typeof r.ref === 'object' && fieldOf(r, 'reference')) bad(at, 'ref { number } adds a "reference" field: drop the one in fields');
    for (const u of r.unique ?? []) for (const k of u) if (!fieldOf(r, k)) bad(at, `unique names "${k}", which isn't a field`);
    if (r.noOverlap) for (const k of [r.noOverlap.by, r.noOverlap.start, r.noOverlap.end]) if (!fieldOf(r, k)) bad(at, `noOverlap names "${k}", which isn't a field`);
    rolesOk(`${at}.rows`, Object.keys(r.rows ?? {}));
    rolesOk(`${at}.access`, [...(r.access?.see ?? []), ...(r.access?.create ?? []), ...(r.access?.edit ?? []), ...(r.access?.delete ?? [])]);
    if (r.access && r.access.see && !r.access.see.length) bad(`${at}.access`, 'nobody may see it: name the roles in access.see, or leave it out');
    for (const f of r.fields) {
      const fat = `${at}.${f.key}`;
      if (BUILT_IN.has(f.key) || f.key === 'id') bad(fat, `"${f.key}" is added by the generator: drop it`);
      if (f.relation && !rec.has(f.relation.to)) bad(fat, `links to "${f.relation.to}", which isn't a record`);
      if (f.type === 'slug' && (!f.from || !fieldOf(r, f.from))) bad(fat, 'a slug needs `from`: the field it is made from');
      if (f.type === 'enum' && f.default !== undefined && !(f.options ?? []).map(screaming).includes(screaming(String(f.default)))) bad(fat, `default "${f.default}" isn't one of its options`);
      rolesOk(fat, [...(f.see ?? []), ...(f.edit ?? [])]);
      const agg = f.compute && /^(sum|count|avg|min|max)\s*:\s*(\w+)(?:\.(\w+))?$/.exec(f.compute.trim());
      if (agg) {
        const child = listsOf(r).get(agg[2]);
        if (!child) bad(fat, `compute "${f.compute}": ${r.label} has no list "${agg[2]}" (its lists: ${[...listsOf(r).keys()].join(', ') || 'none'})`);
        else if (agg[1] !== 'count' && !agg[3]) bad(fat, `compute "${f.compute}": say which field, "${agg[1]}:${agg[2]}.<field>"`);
        else if (agg[3] && !fieldOf(child, agg[3])) bad(fat, `compute "${f.compute}": ${child.label} has no field "${agg[3]}"`);
      } else if (f.compute && /^shift\s*:/.test(f.compute.trim())) {
        const sh = /^shift\s*:\s*(\w+)\s*\+\s*(\w+)(?:\s+(minutes|hours|days))?$/.exec(f.compute.trim());
        if (!sh) bad(fat, `compute "${f.compute}": write "shift:<start>+<length field> minutes|hours|days"`);
        else for (const k of [sh[1], sh[2]]) if (!fieldOf(r, k)) bad(fat, `compute "${f.compute}" reads "${k}", which isn't a field`);
      } else if (f.compute) {
        for (const m of f.compute.matchAll(/\{(\w+)\}|\$row\.(\w+)/g)) {
          const k = m[1] ?? m[2];
          if (!fieldOf(r, k) && !BUILT_IN.has(k)) bad(fat, `compute "${f.compute}" reads "${k}", which isn't a field`);
        }
      }
    }
  }

  for (const l of b.lifecycles) {
    const r = rec.get(l.record);
    if (!r) continue;
    const states = new Set(l.states.map((s) => s.key));
    for (const m of l.moves) {
      const at = `lifecycles.${l.record}.${m.key}`;
      for (const k of [m.onlyBy ?? []].flat()) if (!toPerson(r, k)) bad(at, `onlyBy "${k}" must be a link from ${r.label} to someone's profile (or "user" on a profile)`);
      for (const k of m.requires ?? []) if (!fieldOf(r, k)) bad(at, `requires "${k}", which isn't a field of ${r.label}`);
      for (const k of m.needs ?? []) if (!listsOf(r).has(k)) bad(at, `needs "${k}", which isn't a list of ${r.label} (its lists: ${[...listsOf(r).keys()].join(', ') || 'none'})`);
      for (const t of m.notify ?? []) if (!roles.has(t) && !toPerson(r, t)) bad(at, `notify "${t}" is neither a role nor a link from ${r.label} to someone's profile`);
      if (m.since && !BUILT_IN.has(m.since) && !DATE_TYPES.has(fieldOf(r, m.since)?.type ?? '')) bad(at, `since "${m.since}" must be a date or time field of ${r.label}`);
      if (m.after && m.from.length === 0) bad(at, 'a timed move needs the states it leaves (from)');
      const stamp = stampOf(m);
      const clash = stamp ? fieldOf(r, stamp) : undefined;
      if (clash && clash.type !== 'datetime') bad(at, `its stamp "${stamp}" is already a ${clash.type} field: name another (stamp) or stamp: false`);
      if (m.creates) creates(at, m.creates, m.roles, m.input);
      const known = new Set(['row', ...(m.input?.length ? ['input'] : []), ...(m.creates ? ['made'] : [])]);
      for (const n of unknownNames([m.creates?.data, m.does, m.pre], known)) bad(at, `uses "$${n}", which nothing defines here: name a step's result with "as" before using it ($row is the record, $input what is typed, $me the caller's profile)`);
      says(at, r, m.say);
      for (const st of m.does ?? []) madeWith(at, st, m.input);
      if (!m.after && !m.roles.length) bad(at, 'say who makes it (roles), or make it timed (after)');
      for (const s of [...m.from, m.to]) if (!states.has(s)) bad(at, `unknown state "${s}"`);
    }
  }

  for (const a of b.actions) {
    const at = `actions.${a.key}`;
    rolesOk(at, a.roles);
    const r = a.record ? rec.get(a.record) : undefined;
    if (a.record && !r) bad(at, `"${a.record}" isn't a record`);
    if (r) for (const k of [a.onlyBy ?? []].flat()) if (!toPerson(r, k)) bad(at, `onlyBy "${k}" must be a link from ${r.label} to someone's profile`);
    if (!r && a.onlyBy) bad(at, 'onlyBy needs the record the action is done on');
    if (r) for (const k of a.needs ?? []) if (!listsOf(r).has(k)) bad(at, `needs "${k}", which isn't a list of ${r.label}`);
    if (!r && a.needs?.length) bad(at, 'needs is about the record the action is done on: give it a record');
    const lc = r ? b.lifecycles.find((l) => l.record === r.key) : undefined;
    for (const s of a.when ?? []) if (!lc?.states.some((x) => x.key === s)) bad(at, `when "${s}" isn't a state of ${r?.label ?? 'its record'}`);
    if (a.creates) creates(at, a.creates, a.roles, a.input);
    const known = new Set([...(r ? ['row'] : []), ...(a.input?.length ? ['input'] : []), ...(a.creates ? ['made'] : [])]);
    for (const n of unknownNames([a.creates?.data, a.does, a.pre], known)) bad(at, `uses "$${n}", which nothing defines here: name a step's result with "as" before using it (${r ? '$row is the record, ' : 'there is no $row: the action is on no record; '}$input what is typed, $me the caller's profile)`);
    if (r) says(at, r, a.say);
    for (const st of a.does ?? []) madeWith(at, st, a.input);
    if (!a.creates && !a.does?.length) bad(at, 'an action does something: creates, or does (steps)');
  }

  /** `{field}` in a notification title reads the row: each must be a field (or `{ref}`, its reference) */
  function says(at: string, r: BriefRecord, say: string | undefined) {
    for (const m of (say ?? '').matchAll(/\{(\w+)\}/g)) {
      const k = m[1];
      if (k === 'ref' ? !r.ref && !r.fields.some((f) => /^(name|title|fullName|displayName)$/.test(f.key)) : !fieldOf(r, k) && !BUILT_IN.has(k) && !(k === 'reference' && typeof r.ref === 'object')) {
        bad(at, `say reads "{${k}}", which isn't a field of ${r.label}${k === 'ref' ? ' (give it a ref)' : ''}`);
      }
    }
  }
  function fits(at: string, t: BriefRecord, data: Record<string, unknown>, input: { key: string; type: string }[] | undefined) {
    for (const [k, v] of Object.entries(data)) {
      const m = typeof v === 'string' ? /^\$input\.(\w+)$/.exec(v) : null;
      const i = m ? input?.find((x) => x.key === m[1]) : undefined;
      const f = fieldOf(t, k);
      if (m && !i) bad(at, `"${k}" takes $input.${m[1]}, which isn't one of its inputs`);
      if (i && f && !(FITS[i.type] ?? []).includes(f.type)) bad(at, `${t.label} → ${k} is ${f.type}, but the input "${i.key}" is ${i.type}: make the input match, or the field`);
    }
  }
  /** a raw `create` step: its record and data, checked like `creates` */
  function madeWith(at: string, step: unknown, input: { key: string; type: string }[] | undefined) {
    const s = step as { create?: unknown; data?: unknown };
    if (typeof s?.create !== 'string' || !s.data || typeof s.data !== 'object') return;
    const t = b.records.find((r) => modelName(r.key) === s.create);
    if (!t) return bad(at, `a step creates "${s.create}", which isn't a record (a model name is the record key in PascalCase)`);
    for (const k of Object.keys(s.data)) if (!fieldOf(t, k) && !(k === 'user' && t.profileOf)) bad(at, `a step creates ${t.label} with "${k}", which isn't a field of it`);
    fits(at, t, s.data as Record<string, unknown>, input);
  }

  function creates(at: string, c: { record: string; data: Record<string, unknown> }, by: string[], input?: { key: string; type: string }[]) {
    const t = rec.get(c.record);
    if (!t) return bad(at, `creates "${c.record}", which isn't a record`);
    fits(at, t, c.data, input);
    for (const k of Object.keys(c.data)) if (!fieldOf(t, k) && !(k === 'reference' && typeof t.ref === 'object') && !(k === 'user' && t.profileOf)) bad(at, `creates ${t.label} with "${k}", which isn't a field of it`);
    for (const f of t.fields) {
      if (f.required && !f.system && !f.compute && f.default === undefined && f.type !== 'boolean' && !(f.key in c.data)) bad(at, `creates ${t.label} without "${f.key}", which it needs`);
    }
    if (JSON.stringify(c.data).includes('"$me')) {
      const p = new Set(by.map((k) => profiles.get(k)).filter(Boolean));
      if (p.size !== 1 || by.some((k) => !profiles.has(k))) bad(at, '"$me" is the caller\'s own profile: every role that does it needs one (profileOf), the same one');
    }
  }

  // the demo rows' words: on records and text fields that exist, never on what the server works out
  const TEXT = new Set(['text', 'longText', 'email', 'phone', 'url', 'richText', 'markdown']);
  for (const [rk, fields] of Object.entries(b.demo.names ?? {})) {
    const r = rec.get(rk);
    if (!r) { bad(`demo.names.${rk}`, `"${rk}" isn't a record`); continue; }
    for (const fk of Object.keys(fields)) {
      const f = fieldOf(r, fk);
      if (!f) bad(`demo.names.${rk}.${fk}`, `${r.label} has no field "${fk}"`);
      else if (!TEXT.has(f.type) || f.compute || f.system) bad(`demo.names.${rk}.${fk}`, `${r.label} → ${f.label} is ${f.compute || f.system ? 'set by the server' : f.type}: demo names are for text people read`);
    }
  }

  for (const [x, y] of Array.isArray(b.chat?.direct) ? b.chat!.direct : []) rolesOk('chat.direct', [x, y]);
  rolesOk('chat.groups', b.chat?.groups);

  // the generators run on whatever passed: a throw is a bug to show, not a crash
  if (!out.length) {
    try {
      compileWorkflows(b, compileSchema(b).entities);
    } catch (e) {
      bad('skeleton', `couldn't compile: ${(e as Error).message}`);
    }
  }
  return out;
}
