/**
 * Expression language: typing + compilation to TypeScript.
 *
 * A closed vocabulary (see `./schema.ts` `Expr` / `Predicate`) compiled at
 * generation time, never interpreted at runtime:
 *   - values      → a TS expression (inside an async function, so one-hop
 *                   relation reads compile to an awaited, typed Prisma call)
 *   - predicates  → a TS boolean expression (absolute: keys are $paths)
 *                   or a Prisma `where` object literal (entity-relative: keys are fields)
 *   - templates   → a TS string expression ("Order {orderNumber} — {money:totalCents}")
 *
 * The API tsconfig has `strictNullChecks: false`, so every member access on a
 * loaded row is emitted null-safe (`?.`) by construction.
 */
import type { Diagnostics } from './diagnostics';
import { suggest } from './diagnostics';
import { lowerFirst, parseDuration, parseIsoParts, type AppModel, type EntityModel, type FieldModel, type ScalarType } from './model';
import type { Expr, InputField, Predicate, ShiftBy } from './schema';

export type Ty =
  | { k: 'scalar'; t: ScalarType | 'enum' | 'id'; values?: string[]; ref?: string }
  | { k: 'row'; entity: string }
  | { k: 'user' }
  | { k: 'list'; entity: string; fk: string; parentJs: string; /** the back side of a many-to-many list (no key on the row) */ many?: boolean; field?: string }
  | { k: 'inputList'; item: Record<string, Ty>; source?: string }
  | { k: 'input'; fields: Record<string, InputField> }
  | { k: 'adjust'; entity: string }
  | { k: 'charge' }
  | { k: 'quote' }
  | { k: 'tripQuote' }
  | { k: 'card' }
  | { k: 'any' };

export interface Binding {
  ty: Ty;
  js: string;
  /** Statically never null/undefined (literals, arithmetic) — no `?? 0` needed. */
  nn?: boolean;
}

/** `x ?? 0` unless x can't be nullish (TS rejects an unreachable `??`). */
export const or0 = (b: Binding): string => (b.nn ? b.js : `(${b.js} ?? 0)`);

export interface Scope {
  model: AppModel;
  d: Diagnostics;
  where: string;
  vars: Map<string, Binding>;
  /** JS for the Prisma transaction client. */
  tx: string;
  /** An ordering (gt, gte, lt, lte) with nothing on one side holds: for invariants, which relate values only once they exist. */
  nullsPass?: boolean;
}

export const SCALAR = (t: ScalarType | 'enum' | 'id', extra: Partial<Extract<Ty, { k: 'scalar' }>> = {}): Ty => ({
  k: 'scalar',
  t,
  ...extra,
});

export function child(scope: Scope, add: Record<string, Binding>, where?: string): Scope {
  const vars = new Map(scope.vars);
  for (const [k, v] of Object.entries(add)) vars.set(k, v);
  return { ...scope, vars, where: where ?? scope.where };
}

const USER_FIELDS: Record<string, Ty> = {
  id: SCALAR('id', { ref: 'User' }),
  email: SCALAR('string'),
  firstName: SCALAR('string'),
  lastName: SCALAR('string'),
  role: SCALAR('string'),
};

const CHARGE_FIELDS: Record<string, Ty> = {
  approved: SCALAR('boolean'),
  reference: SCALAR('string'),
  brand: SCALAR('string'),
  last4: SCALAR('string'),
  message: SCALAR('string'),
  // why a card was declined: only ever one of these (runtime/api/platform/payments.ts), so a step can't wait for another
  code: SCALAR('enum', { values: ['card_declined', 'insufficient_funds'] }),
};

/** `$q` after a `stay` quote step. */
/** What a `dispatch` quote binds. */
const TRIP_QUOTE_FIELDS: Record<string, Ty> = {
  fareCents: { k: 'scalar', t: 'money' },
  distanceM: { k: 'scalar', t: 'int' },
  durationS: { k: 'scalar', t: 'int' },
};

const QUOTE_FIELDS: Record<string, Ty> = {
  nights: SCALAR('int'),
  guests: SCALAR('int'),
  checkIn: SCALAR('date'),
  checkOut: SCALAR('date'),
  nightlyCents: SCALAR('money'),
  subtotalCents: SCALAR('money'),
  discountCents: SCALAR('money'),
  discountPct: SCALAR('int'),
  discountKind: SCALAR('string'),
  cleaningCents: SCALAR('money'),
  extraGuestCents: SCALAR('money'),
  baseCents: SCALAR('money'),
  guestFeeCents: SCALAR('money'),
  taxCents: SCALAR('money'),
  totalCents: SCALAR('money'),
  hostFeeCents: SCALAR('money'),
  payoutCents: SCALAR('money'),
  instant: SCALAR('boolean'),
};
export const QUOTE_FIELD_NAMES = Object.keys(QUOTE_FIELDS);

export function inputTy(f: InputField, model: AppModel): Ty {
  switch (f.type) {
    case 'string':
    case 'text':
      return SCALAR(f.type);
    case 'int':
    case 'money':
      return SCALAR(f.type);
    case 'boolean':
      return SCALAR('boolean');
    case 'date':
    case 'datetime':
      return SCALAR(f.type);
    case 'enum':
      return SCALAR('enum', { values: f.values });
    case 'enumOf': {
      const [ent, fld] = f.of.split('.');
      return SCALAR('enum', { values: model.entity.get(ent)?.field.get(fld)?.values ?? [] });
    }
    case 'ref':
      return SCALAR('id', { ref: f.entity });
    case 'lines':
      return { k: 'inputList', item: {}, source: f.from };
    case 'card':
      return { k: 'card' };
  }
}

/** Type of a model field (or a generated column) as seen from an expression. */
export function fieldTy(e: EntityModel, name: string): Ty | undefined {
  if (name === 'id') return SCALAR('id', { ref: e.name });
  if (name === 'createdAt' || name === 'updatedAt') return SCALAR('datetime');
  if (name === 'state' && e.states) return SCALAR('enum', { values: e.states });
  if (name === 'createdById' || name === 'updatedById') return SCALAR('id', { ref: 'User' });
  const f = e.field.get(name);
  if (!f) return undefined;
  if (f.type === 'enum') return SCALAR('enum', { values: f.values });
  if (f.type === 'relation') return SCALAR('id', { ref: f.target });
  // a list, a file, a point, an address: a value passed along whole (compared only with null)
  if (f.type === 'list' || f.type === 'file' || f.type === 'geo') return SCALAR('json');
  // a secret is never read back, by anyone
  if (f.type === 'secret') return undefined;
  return SCALAR(f.type);
}

const memberOk = (name: string, e: EntityModel) =>
  ['id', 'createdAt', 'updatedAt', 'state', 'createdById', 'updatedById'].includes(name) || e.field.has(name);

// ── paths ─────────────────────────────────────────────────────────────────────

/** L3: how many relations a path may cross (`$row.patient.clinic.region.name` is three); each hop is one read. */
export const MAX_HOPS = 4;

/**
 * Resolve `$root.a.b`. Rules: up to MAX_HOPS relation hops after the root (a principal reached through
 * `$actor.<principal>` counts as root); an inverse relation (`$row.lines`) is only legal as the LAST segment and
 * yields a `list`.
 */
export function resolvePath(path: string, scope: Scope, where = scope.where): Binding {
  const { model, d } = scope;
  const segs = path.slice(1).split('.');
  const root = segs.shift()!;
  let cur: Binding | undefined;
  let hops = 0;

  if (root === 'now') {
    if (segs.length) d.error(where, `"$now" has no members`);
    return { ty: SCALAR('datetime'), js: 'rt.now()' };
  }
  if (root === 'note') return { ty: SCALAR('text'), js: 'ctx.note' };
  if (root === 'settings') {
    const key = segs.shift();
    const s = key ? model.settings.get(key) : undefined;
    if (!s) {
      d.error(where, `unknown setting "${key}"${suggest(key ?? '', model.settings.keys())}`);
      return { ty: { k: 'any' }, js: 'undefined' };
    }
    const t: ScalarType = s.type === 'duration' ? 'string' : s.type === 'boolean' ? 'boolean' : s.type === 'string' ? 'string' : s.type;
    return { ty: SCALAR(t), js: `S.${key}` };
  }
  if (root === 'actor') {
    const seg = segs.shift();
    if (seg === 'id') cur = { ty: SCALAR('id', { ref: 'User' }), js: 'ctx.actor.id' };
    else if (seg === 'role') cur = { ty: SCALAR('string'), js: 'ctx.actor.role' };
    else {
      const scope0 = (model.scopes ?? []).find((s) => lowerFirst(s.principal) === seg);
      if (!scope0) {
        d.error(where, `"$actor.${seg}" — expected id, role or a principal (${(model.scopes ?? []).map((s) => lowerFirst(s.principal)).join(', ') || 'none declared'})`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
      const p = model.entity.get(scope0.principal)!;
      const uf = p.field.get(scope0.userField);
      cur = {
        ty: { k: 'row', entity: p.name },
        js: `(await ${scope.tx}.${p.delegate}.findFirst({ where: { ${uf?.fk ?? 'userId'}: ctx.actor.id } }))`,
      };
    }
  } else {
    cur = scope.vars.get(root);
    if (!cur) {
      d.error(where, `unknown "$${root}"${suggest(root, scope.vars.keys())}`);
      return { ty: { k: 'any' }, js: 'undefined' };
    }
  }

  while (segs.length) {
    const seg = segs.shift()!;
    const ty: Ty = cur!.ty;
    const last = segs.length === 0;
    if (ty.k === 'row') {
      const e: EntityModel = model.entity.get(ty.entity)!;
      const f: FieldModel | undefined = e.field.get(seg);
      if (f?.type === 'secret') {
        d.error(where, `"${path}": ${e.name}.${seg} is a secret — it is never read back (compare it with a "verify" step)`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
      if (f?.type === 'relation' && f.many) {
        d.error(where, `"${path}": ${e.name}.${seg} is a many-to-many list — it can't be read as one value`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
      if (f?.type === 'relation') {
        if (last) {
          cur = { ty: SCALAR('id', { ref: f.target }), js: `${cur!.js}?.${f.fk}` };
          continue;
        }
        if (hops >= MAX_HOPS) {
          d.error(where, `"${path}" crosses more than ${MAX_HOPS} relations — re-root it with a "find" step`);
          return { ty: { k: 'any' }, js: 'undefined' };
        }
        hops++;
        if (f.external) {
          cur = { ty: { k: 'user' }, js: `(await ${scope.tx}.user.findUnique({ where: { id: ${cur!.js}?.${f.fk} ?? '' } }))` };
        } else {
          const t = model.entity.get(f.target!)!;
          cur = { ty: { k: 'row', entity: t.name }, js: `(await ${scope.tx}.${t.delegate}.findUnique({ where: { id: ${cur!.js}?.${f.fk} ?? '' } }))` };
        }
        continue;
      }
      const inv = e.inverses.find((i: EntityModel['inverses'][number]) => i.name === seg);
      if (inv) {
        if (!last) d.error(where, `"${path}": "${seg}" is a list — it can only be the last segment`);
        return { ty: { k: 'list', entity: inv.source, fk: inv.fk, parentJs: `${cur!.js}?.id`, ...(inv.many ? { many: true, field: inv.field } : {}) }, js: '' };
      }
      const st = fieldTy(e, seg);
      if (!st) {
        d.error(where, `${e.name} has no field "${seg}"${suggest(seg, [...e.field.keys(), ...e.inverses.map((i) => i.name)])}`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
      // a decimal arrives from the database as a Decimal object, 64-bit money as a BigInt: arithmetic and
      // comparisons want the number
      const asNumber = st.k === 'scalar' && (st.t === 'decimal' || (st.t === 'money' && !!e.field.get(seg)?.big));
      cur = { ty: st, js: asNumber ? `rt.values.num(${cur!.js}?.${seg})` : `${cur!.js}?.${seg}` };
      if (!last) {
        d.error(where, `"${path}": "${seg}" is a value, it has no members`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
    } else if (ty.k === 'user') {
      const st = USER_FIELDS[seg];
      if (!st) d.error(where, `User has no field "${seg}" (id, email, firstName, lastName, role)`);
      cur = { ty: st ?? { k: 'any' }, js: `${cur!.js}?.${seg}` };
    } else if (ty.k === 'adjust') {
      if (seg === 'before' || seg === 'after') cur = { ty: SCALAR('int'), js: `${cur!.js}.${seg}` };
      else {
        const e: EntityModel = model.entity.get(ty.entity)!;
        cur = { ty: { k: 'row', entity: e.name }, js: `${cur!.js}.row` };
        segs.unshift(seg);
      }
    } else if (ty.k === 'charge') {
      const st = CHARGE_FIELDS[seg];
      if (!st) d.error(where, `$charge has no field "${seg}" (${Object.keys(CHARGE_FIELDS).join(', ')})`);
      cur = { ty: st ?? { k: 'any' }, js: `${cur!.js}.${seg}` };
    } else if (ty.k === 'quote') {
      const st = QUOTE_FIELDS[seg];
      if (!st) d.error(where, `a stay quote has no "${seg}"${suggest(seg, Object.keys(QUOTE_FIELDS))} (${Object.keys(QUOTE_FIELDS).join(', ')})`);
      cur = { ty: st ?? { k: 'any' }, js: `${cur!.js}.${seg}` };
    } else if (ty.k === 'tripQuote') {
      const st = TRIP_QUOTE_FIELDS[seg];
      if (!st) d.error(where, `a trip quote has no "${seg}"${suggest(seg, Object.keys(TRIP_QUOTE_FIELDS))} (${Object.keys(TRIP_QUOTE_FIELDS).join(', ')})`);
      cur = { ty: st ?? { k: 'any' }, js: `${cur!.js}.${seg}` };
    } else if (ty.k === 'input') {
      const f = ty.fields[seg];
      if (!f) {
        d.error(where, `no input "${seg}"${suggest(seg, Object.keys(ty.fields))}`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
      const it = inputTy(f, model);
      cur = { ty: it, js: `${cur!.js}.${seg}` };
    } else if (ty.k === 'inputList') {
      d.error(where, `"${path}": a list input can only be iterated with "each"`);
      return { ty: { k: 'any' }, js: 'undefined' };
    } else if (ty.k === 'scalar' && ty.t === 'id' && ty.ref) {
      // a ref id (input ref / lines item) followed by a member → one hop
      if (hops >= MAX_HOPS) {
        d.error(where, `"${path}" crosses more than ${MAX_HOPS} relations — re-root it with a "find" step`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
      hops++;
      if (ty.ref === 'User') {
        cur = { ty: { k: 'user' }, js: `(await ${scope.tx}.user.findUnique({ where: { id: ${cur!.js} ?? '' } }))` };
      } else {
        const t: EntityModel = model.entity.get(ty.ref)!;
        cur = { ty: { k: 'row', entity: t.name }, js: `(await ${scope.tx}.${t.delegate}.findUnique({ where: { id: ${cur!.js} ?? '' } }))` };
      }
      segs.unshift(seg);
    } else if (ty.k === 'any') {
      return cur!;
    } else {
      d.error(where, `"${path}": cannot read "${seg}" here`);
      return { ty: { k: 'any' }, js: 'undefined' };
    }
  }
  return cur!;
}

// ── values ────────────────────────────────────────────────────────────────────

const numeric = (ty: Ty) => ty.k === 'any' || (ty.k === 'scalar' && (ty.t === 'int' || ty.t === 'money' || ty.t === 'decimal'));

export function compileExpr(e: Expr, scope: Scope, where = scope.where): Binding {
  const { d } = scope;
  if (e === null) return { ty: { k: 'any' }, js: 'null' };
  if (typeof e === 'boolean') return { ty: SCALAR('boolean'), js: String(e), nn: true };
  if (typeof e === 'number') {
    // a whole number is an int; one with a fraction is a decimal (hours, a rate) — money stays whole cents
    return { ty: SCALAR(Number.isInteger(e) ? 'int' : 'decimal'), js: e < 0 ? `(${e})` : String(e), nn: true };
  }
  if (typeof e === 'string') {
    // plain arithmetic ("$row.hourlyRate * $row.hours") reads as the operators it means
    const infix = e.startsWith('$') || e.startsWith('(') ? infixExpr(e) : null;
    if (infix) return compileExpr(infix, scope, where);
    if (e.startsWith('$')) return resolvePath(e, scope, where);
    return { ty: { k: 'scalar', t: 'string', values: [e] }, js: JSON.stringify(e), nn: true };
  }
  if ('lit' in e) return { ty: { k: 'any' }, js: JSON.stringify(e.lit) };
  if ('fmt' in e) return { ty: SCALAR('string'), js: compileTemplate(e.fmt, scope, where), nn: true };
  const nums = (xs: Expr[], op: string) => {
    const parts = xs.map((x) => compileExpr(x, scope, where));
    for (const p of parts) if (!numeric(p.ty)) d.error(where, `"${op}" operands must be numbers (int, money, decimal)`);
    const is = (t: string) => parts.some((p) => p.ty.k === 'scalar' && p.ty.t === t);
    // a fraction anywhere makes the result a decimal (written to an int or money field, it is rounded)
    return { parts, ty: SCALAR(is('decimal') ? 'decimal' : is('money') ? 'money' : 'int') };
  };
  if ('add' in e) {
    const { parts, ty } = nums(e.add, 'add');
    return { ty, js: `(${parts.map(or0).join(' + ')})`, nn: true };
  }
  if ('sub' in e) {
    const { parts, ty } = nums(e.sub, 'sub');
    return { ty, js: `(${or0(parts[0])} - ${or0(parts[1])})`, nn: true };
  }
  if ('mul' in e) {
    const { parts, ty } = nums(e.mul, 'mul');
    return { ty, js: `(${or0(parts[0])} * ${or0(parts[1])})`, nn: true };
  }
  if ('neg' in e) {
    const { parts, ty } = nums([e.neg], 'neg');
    return { ty, js: `(-${or0(parts[0])})`, nn: true };
  }
  if (('min' in e && Array.isArray((e as { min: unknown }).min)) || ('max' in e && Array.isArray((e as { max: unknown }).max))) {
    const op = 'min' in e ? 'min' : 'max';
    const { parts, ty } = nums((e as { min?: Expr[]; max?: Expr[] })[op]!, op);
    return { ty, js: `Math.${op}(${parts.map(or0).join(', ')})`, nn: true };
  }
  if ('coalesce' in e) {
    const parts = e.coalesce.map((x) => compileExpr(x, scope, where));
    return { ty: parts.find((p) => p.ty.k !== 'any')?.ty ?? { k: 'any' }, js: `(${parts.map((p) => p.js).join(' ?? ')})` };
  }
  if ('mulDiv' in e) {
    const { parts } = nums(e.mulDiv, 'mulDiv');
    return { ty: parts[0].ty, js: `rt.mulDiv(${parts.map((p) => p.js).join(', ')}, '${e.round ?? 'halfUp'}')`, nn: true };
  }
  if ('shift' in e) {
    const [dt, dur] = e.shift;
    const base = compileExpr(dt, scope, where);
    if (base.ty.k === 'scalar' && base.ty.t !== 'datetime' && base.ty.t !== 'date') d.error(where, '"shift" needs a datetime');
    // T6: months and years by the calendar (the 31st plus a month is the end of the next one)
    if (typeof dur === 'string' && !dur.startsWith('$') && parseIsoParts(dur)?.months) return { ty: SCALAR('datetime'), js: `rt.fx.shiftIso(${base.js}, ${JSON.stringify(dur)})` };
    return { ty: SCALAR('datetime'), js: `rt.shift(${base.js}, ${typeof dur === 'string' ? durationJs(dur, scope, where) : shiftByJs(dur, scope, where)})` };
  }
  if ('call' in e) {
    const fn = scope.model.functions.get(e.call);
    if (!fn) {
      d.error(where, `unknown function "${e.call}"${suggest(e.call, scope.model.functions.keys())} (a "code" workflow file declares them)`);
      return { ty: { k: 'any' }, js: 'undefined' };
    }
    const args = (e.args ?? []).map((x, i) => compileExpr(x, scope, `${where}/args/${i}`));
    if (args.length !== fn.args.length) d.error(where, `${e.call} takes ${fn.args.length} value(s), and got ${args.length}`);
    return { ty: SCALAR(fn.returns as ScalarType), js: `rt.fn(${JSON.stringify(e.call)})(${args.map((a) => a.js).join(', ')})` };
  }
  if ('days' in e) {
    // whole days from the first date to the second (negative when it is earlier), e.g. a stay's nights
    const parts = e.days.map((x) => compileExpr(x, scope, where));
    for (const p of parts) if (p.ty.k === 'scalar' && p.ty.t !== 'date' && p.ty.t !== 'datetime') d.error(where, '"days" counts between two dates or datetimes');
    return { ty: SCALAR('int'), js: `rt.days(${parts[0].js}, ${parts[1].js})`, nn: true };
  }
  if ('if' in e) {
    const test = compilePredicate(e.if, scope, `${where}/if`);
    const a = compileExpr(e.then, scope, `${where}/then`);
    const b = compileExpr(e.else, scope, `${where}/else`);
    return { ty: joinTy(a.ty, b.ty, scope, where), js: `(${test} ? ${a.js} : ${b.js})`, ...(a.nn && b.nn ? { nn: true } : {}) };
  }
  // L4: over a child list
  for (const op of ['count', 'exists', 'sum', 'avg', 'min', 'max'] as const) {
    const raw = (e as Record<string, unknown>)[op];
    if (typeof raw !== 'string') continue;
    return listAggregate(op, raw, (e as { field?: string }).field, (e as { where?: Predicate }).where, scope, `${where}/${op}`);
  }
  const one = (x: Expr, w: string) => compileExpr(x, scope, w);
  const text = (b: Binding, op: string) => {
    if (b.ty.k === 'scalar' && !['string', 'text', 'enum', 'id'].includes(b.ty.t)) d.error(where, `"${op}" works on text, not ${b.ty.t}`);
    return b.js;
  };
  const num = (b: Binding, op: string) => {
    if (!numeric(b.ty)) d.error(where, `"${op}" works on numbers, not ${tyName(b.ty)}`);
    return b.js;
  };
  // L5: text
  if ('upper' in e || 'lower' in e || 'trim' in e || 'slugify' in e) {
    const op = (['upper', 'lower', 'trim', 'slugify'] as const).find((k) => k in e)!;
    const b = one((e as Record<string, Expr>)[op], `${where}/${op}`);
    return { ty: SCALAR('string'), js: `rt.fx.${op}(${text(b, op)})` };
  }
  if ('len' in e) {
    const b = one(e.len, `${where}/len`);
    return { ty: SCALAR('int'), js: `rt.fx.len(${b.js})`, nn: true };
  }
  if ('concat' in e) return { ty: SCALAR('string'), js: `rt.fx.concat(${e.concat.map((x, i) => one(x, `${where}/concat/${i}`).js).join(', ')})`, nn: true };
  if ('slice' in e) {
    const [s0, a, b] = e.slice as Expr[];
    return { ty: SCALAR('string'), js: `rt.fx.slice(${text(one(s0, where), 'slice')}, ${num(one(a, where), 'slice')}${b !== undefined ? `, ${num(one(b, where), 'slice')}` : ''})` };
  }
  if ('replace' in e) {
    const [s0, a, b] = e.replace;
    return { ty: SCALAR('string'), js: `rt.fx.replace(${text(one(s0, where), 'replace')}, ${one(a, where).js}, ${one(b, where).js})` };
  }
  if ('pad' in e) {
    const [s0, n, ch] = e.pad as Expr[];
    return { ty: SCALAR('string'), js: `rt.fx.pad(${one(s0, where).js}, ${num(one(n, where), 'pad')}${ch !== undefined ? `, ${one(ch, where).js}` : ''})` };
  }
  // L6: numbers
  if ('div' in e) {
    const [a, b] = e.div;
    return { ty: SCALAR('decimal'), js: `rt.fx.div(${num(one(a, where), 'div')}, ${num(one(b, where), 'div')})` };
  }
  if ('mod' in e) {
    const [a, b] = e.mod;
    return { ty: SCALAR('int'), js: `rt.fx.mod(${num(one(a, where), 'mod')}, ${num(one(b, where), 'mod')})` };
  }
  if ('abs' in e) {
    const b = one(e.abs, `${where}/abs`);
    return { ty: b.ty.k === 'scalar' && b.ty.t === 'money' ? SCALAR('money') : b.ty.k === 'scalar' && b.ty.t === 'int' ? SCALAR('int') : SCALAR('decimal'), js: `rt.fx.abs(${num(b, 'abs')})` };
  }
  if ('round' in e) {
    const args = Array.isArray(e.round) ? (e.round as Expr[]) : [e.round as Expr];
    const b = one(args[0], `${where}/round`);
    const places = args[1] === undefined ? 0 : args[1];
    if (typeof places !== 'number' && !(typeof places === 'string' && places.startsWith('$'))) d.error(where, '"round" takes the value and how many places after the point');
    return { ty: places === 0 ? (b.ty.k === 'scalar' && b.ty.t === 'money' ? SCALAR('money') : SCALAR('int')) : SCALAR('decimal'), js: `rt.fx.round(${num(b, 'round')}, ${one(places as Expr, where).js})` };
  }
  if ('floor' in e || 'ceil' in e) {
    const op = 'floor' in e ? 'floor' : 'ceil';
    const b = one((e as Record<string, Expr>)[op], `${where}/${op}`);
    return { ty: SCALAR('int'), js: `rt.fx.${op}(${num(b, op)})` };
  }
  if ('random' in e) {
    const [a, b] = e.random;
    return { ty: SCALAR('int'), js: `rt.fx.random(${num(one(a, where), 'random')}, ${num(one(b, where), 'random')})`, nn: true };
  }
  if ('uuid' in e) return { ty: SCALAR('string'), js: 'rt.fx.uuid()', nn: true };
  if ('code' in e) return { ty: SCALAR('string'), js: `rt.fx.code(${num(one(e.code, `${where}/code`), 'code')})`, nn: true };
  // L7: dates, in the app's time zone
  const dateArg = (x: Expr, op: string) => {
    const b = one(x, `${where}/${op}`);
    if (b.ty.k === 'scalar' && !['date', 'datetime'].includes(b.ty.t)) d.error(where, `"${op}" works on a date, not ${b.ty.t}`);
    return b.js;
  };
  if ('startOf' in e || 'endOf' in e) {
    const op = 'startOf' in e ? 'startOf' : 'endOf';
    const [x, unit] = (e as Record<string, [Expr, string]>)[op];
    return { ty: SCALAR('datetime'), js: `rt.fx.${op}(${dateArg(x, op)}, ${JSON.stringify(unit)})` };
  }
  // T3: the occurrence of a repeat rule after a moment (null when the rule has ended)
  if ('next' in e) {
    const [rule, after] = e.next;
    const r = one(rule, `${where}/next/0`);
    if (r.ty.k === 'scalar' && r.ty.t !== 'json') d.error(where, '"next" takes a repeat rule (a recurrence field) and a date');
    return { ty: SCALAR('datetime'), js: `rt.fx.next(${r.js}, ${dateArg(after, 'next')})` };
  }
  if ('score' in e) {
    // the form's right answers stay on the server: the points are worked out here, never sent by the person
    const [form, answers] = e.score;
    const f = one(form, `${where}/score/0`);
    const a = one(answers, `${where}/score/1`);
    if (f.ty.k === 'scalar' && f.ty.t !== 'json') d.error(`${where}/score/0`, '"score" takes the form (a form field) first, then the answers (a json field)');
    if (a.ty.k === 'scalar' && a.ty.t !== 'json') d.error(`${where}/score/1`, '"score" takes the answers given as a json field');
    return { ty: SCALAR('int'), js: `rt.fx.score(${f.js}, ${a.js})` };
  }
  if ('part' in e) {
    const [x, unit] = e.part;
    return { ty: SCALAR('int'), js: `rt.fx.part(${dateArg(x, 'part')}, ${JSON.stringify(unit)})` };
  }
  if ('diff' in e) {
    const [a, b, unit] = e.diff;
    return { ty: SCALAR('int'), js: `rt.fx.diff(${dateArg(a, 'diff')}, ${dateArg(b, 'diff')}, ${JSON.stringify(unit)})` };
  }
  d.error(where, `unknown expression ${JSON.stringify(e)}`);
  return { ty: { k: 'any' }, js: 'undefined' };
}

/**
 * L4: a child list's count, whether it has any, or a total, average, smallest or largest of one of its fields —
 * one query, over the rows matching `where` (relative to the child: `{ "state": "OPEN" }`).
 */
function listAggregate(op: 'count' | 'exists' | 'sum' | 'avg' | 'min' | 'max', path: string, field: string | undefined, pred: Predicate | undefined, scope: Scope, where: string): Binding {
  const { d, model } = scope;
  // D11: a many-to-many list (a task's `dependsOn`): read through the record that holds it, its linked rows filtered
  const segs = path.split('.');
  if (segs.length >= 2) {
    const holder = resolvePath(segs.slice(0, -1).join('.'), { ...scope, d: { error: () => {}, warn: () => {} } as unknown as Diagnostics }, where);
    const he = holder.ty.k === 'row' ? model.entity.get(holder.ty.entity) : undefined;
    const mf = he?.field.get(segs[segs.length - 1]);
    if (he && mf?.type === 'relation' && mf.many) {
      const t = model.entity.get(mf.target!)!;
      const cond = `{ AND: [{}${t.trash ? ', { trashedAt: null }' : ''}${pred ? `, ${compileWhere(pred, t, scope, `${where}/where`)}` : ''}] }`;
      const f = field ? t.field.get(field) : undefined;
      if (op !== 'count' && op !== 'exists' && (!field || !f)) {
        d.error(where, `"${op}" says which field of ${t.name} it takes: "field"${field ? suggest(field, t.field.keys()) : ''}`);
        return { ty: { k: 'any' }, js: 'undefined' };
      }
      const rows = `((await ${scope.tx}.${he.delegate}.findUnique({ where: { id: ${holder.js}?.id ?? '' }, select: { ${mf.name}: { where: ${cond}, select: { id: true${f ? `, ${field}: true` : ''} }, take: 1000 } } }))?.${mf.name} ?? [])`;
      if (op === 'count') return { ty: SCALAR('int'), js: `${rows}.length`, nn: true };
      if (op === 'exists') return { ty: SCALAR('boolean'), js: `(${rows}.length > 0)`, nn: true };
      const isNum = ['int', 'money', 'decimal'].includes(f!.type);
      const isDate = f!.type === 'date' || f!.type === 'datetime';
      if ((op === 'sum' || op === 'avg') && !isNum) d.error(where, `"${op}" needs a number field; ${t.name}.${field} is ${f!.type}`);
      if ((op === 'min' || op === 'max') && !isNum && !isDate) d.error(where, `"${op}" needs a number or a date; ${t.name}.${field} is ${f!.type}`);
      const vals = `${rows}.map((r: any) => r.${field}).filter((v: unknown) => v !== null && v !== undefined)`;
      if (isDate) return { ty: SCALAR(f!.type as ScalarType), js: `rt.fx.${op}Of(${vals})` };
      const ty = op === 'avg' ? SCALAR('decimal') : SCALAR(f!.type as ScalarType);
      return { ty, js: `rt.fx.${op}Of(${vals}.map((v: unknown) => Number(v)))`, ...(op === 'sum' ? { nn: true } : {}) };
    }
  }
  const src = resolvePath(path, scope, where);
  if (src.ty.k !== 'list') {
    if (src.ty.k !== 'any') d.error(where, `"${op}" counts or totals a list ("$row.lines"); ${path} is not one`);
    return { ty: { k: 'any' }, js: 'undefined' };
  }
  const e = model.entity.get(src.ty.entity)!;
  const cond = `{ AND: [{ ${listMatch(src.ty)} }${e.trash ? ', { trashedAt: null }' : ''}${pred ? `, ${compileWhere(pred, e, scope, `${where}/where`)}` : ''}] }`;
  if (op === 'count') return { ty: SCALAR('int'), js: `(await ${scope.tx}.${e.delegate}.count({ where: ${cond} }))`, nn: true };
  if (op === 'exists') return { ty: SCALAR('boolean'), js: `!!(await ${scope.tx}.${e.delegate}.findFirst({ where: ${cond}, select: { id: true } }))`, nn: true };
  const f = field ? e.field.get(field) : undefined;
  if (!field || !f) {
    d.error(where, `"${op}" says which field of ${e.name} it takes: "field"${field ? suggest(field, e.field.keys()) : ''}`);
    return { ty: { k: 'any' }, js: 'undefined' };
  }
  const isNum = ['int', 'money', 'decimal'].includes(f.type);
  const isDate = f.type === 'date' || f.type === 'datetime';
  if ((op === 'sum' || op === 'avg') && !isNum) d.error(where, `"${op}" needs a number field; ${e.name}.${field} is ${f.type}`);
  if ((op === 'min' || op === 'max') && !isNum && !isDate) d.error(where, `"${op}" needs a number or a date; ${e.name}.${field} is ${f.type}`);
  const got = `(await ${scope.tx}.${e.delegate}.aggregate({ where: ${cond}, _${op}: { ${field}: true } }))._${op}?.${field}`;
  if (isDate) return { ty: SCALAR(f.type as ScalarType), js: got };
  const ty = op === 'avg' ? SCALAR('decimal') : SCALAR(f.type as ScalarType);
  return op === 'sum' ? { ty, js: `(rt.values.num(${got}) ?? 0)`, nn: true } : { ty, js: `rt.values.num(${got})` };
}

/** The Prisma condition that picks a list's rows: by their key to the parent, or through a many-to-many link. */
export function listMatch(ty: { fk: string; parentJs: string; many?: boolean; field?: string }): string {
  return ty.many ? `${ty.field}: { some: { id: ${ty.parentJs} ?? '' } }` : `${ty.fk}: ${ty.parentJs} ?? ''`;
}

/** The type of `{ if, then, else }`: both branches agree (int/money, date/datetime and string/enum mix). */
function joinTy(a: Ty, b: Ty, scope: Scope, where: string): Ty {
  if (a.k === 'any') return b;
  if (b.k === 'any') return a;
  if (a.k === 'scalar' && b.k === 'scalar') {
    if (a.t === b.t) {
      const values = a.values && b.values ? [...new Set([...a.values, ...b.values])] : undefined;
      return SCALAR(a.t, { ...(values ? { values } : {}), ...(a.ref && a.ref === b.ref ? { ref: a.ref } : {}) });
    }
    const both = (x: string, y: string) => (a.t === x && b.t === y) || (a.t === y && b.t === x);
    if (both('int', 'money')) return SCALAR('money');
    if (both('int', 'decimal') || both('money', 'decimal')) return SCALAR('decimal');
    if (both('date', 'datetime')) return SCALAR('datetime');
    if (both('string', 'enum')) return SCALAR('string');
  } else if (a.k === 'row' && b.k === 'row' && a.entity === b.entity) {
    return a;
  }
  scope.d.error(where, `"then" and "else" give different types (${tyName(a)} and ${tyName(b)})`);
  return a;
}

const tyName = (t: Ty): string => (t.k === 'scalar' ? t.t : t.k === 'row' ? `a ${t.entity}` : t.k);

/** `{ days, hours, minutes }` (whole-number expressions over the data) → milliseconds. A null amount counts as 0. */
function shiftByJs(by: ShiftBy, scope: Scope, where: string): string {
  const UNIT = { days: 86_400_000, hours: 3_600_000, minutes: 60_000 } as const;
  const terms: string[] = [];
  for (const unit of ['days', 'hours', 'minutes'] as const) {
    const x = by[unit];
    if (x === undefined) continue;
    const c = compileExpr(x, scope, where);
    if (c.ty.k === 'scalar' && c.ty.t !== 'int') scope.d.error(where, `"shift" ${unit} needs a whole number (int), not ${c.ty.t}`);
    // a value that can't be missing needs no fallback (TypeScript rejects an unreachable `??`)
    terms.push(`Number(${c.nn ? c.js : `${c.js} ?? 0`}) * ${UNIT[unit]}`);
  }
  if (!terms.length) scope.d.error(where, '"shift" needs an ISO duration, a duration setting, or { days | hours | minutes }');
  return terms.length ? `(${terms.join(' + ')})` : '0';
}

export function durationJs(raw: string, scope: Scope, where: string): string {
  if (raw.startsWith('$settings.')) {
    const key = raw.slice(10);
    const s = scope.model.settings.get(key);
    if (!s || s.type !== 'duration') scope.d.error(where, `"${raw}" is not a duration setting`);
    return `rt.durationMs(S.${key})`;
  }
  const ms = parseDuration(raw);
  if (ms === undefined) scope.d.error(where, `"${raw}" is not an ISO-8601 duration`);
  return String(ms ?? 0);
}

// ── templates ─────────────────────────────────────────────────────────────────

/** "Order {orderNumber} — {money:$order.totalCents}" → TS string expression. */
export function compileTemplate(text: string, scope: Scope, where = scope.where): string {
  const parts: string[] = [];
  const re = /\{([^{}]+)\}/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push(JSON.stringify(text.slice(last, m.index)));
    let token = m[1].trim();
    // {plural:$q.nights|# night|# nights} — the form for the count, with # as the number
    if (token.startsWith('plural:')) {
      const [path, one, other, ...rest] = token.slice('plural:'.length).split('|');
      if (one === undefined || other === undefined || rest.length) scope.d.error(where, `template "{${m[1]}}": write it as {plural:$count|# thing|# things}`);
      else if (!path.trim().startsWith('$') && !scope.vars.has('row')) scope.d.error(where, `template "{${m[1]}}": no $row here — use an explicit $path`);
      else {
        const b = resolvePath(path.trim().startsWith('$') ? path.trim() : `$row.${path.trim()}`, scope, where);
        parts.push(`rt.plural(${b.js}, ${JSON.stringify(one)}, ${JSON.stringify(other)})`);
      }
      last = m.index + m[0].length;
      continue;
    }
    let fmt = '';
    const colon = token.indexOf(':');
    // L13: how a value reads: money, a date, a duration (seconds), a percent, a decimal, a time of day, "in 3 days", a number
    if (colon > 0 && ['money', 'date', 'datetime', 'duration', 'percent', 'decimal', 'clock', 'relative', 'number'].includes(token.slice(0, colon))) {
      fmt = token.slice(0, colon);
      token = token.slice(colon + 1).trim();
    }
    const path = token.startsWith('$') ? token : `$row.${token}`;
    if (!token.startsWith('$') && !scope.vars.has('row')) {
      scope.d.error(where, `template "{${m[1]}}": no $row here — use an explicit $path`);
      parts.push('""');
    } else {
      const b = resolvePath(path, scope, where);
      // T7: the day a moment falls on is the app's day (a date with no time is already one)
      const moment = b.ty.k === 'scalar' && b.ty.t === 'datetime';
      parts.push(
        fmt === 'money' ? `rt.money(${b.js})` : fmt === 'date' && moment ? `rt.date(${b.js}, true)` : fmt === 'date' || fmt === 'datetime' ? `rt.${fmt}(${b.js})` : fmt ? `rt.fx.${fmt}(${b.js})` : `rt.str(${b.js})`,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(JSON.stringify(text.slice(last)));
  return parts.length ? `(${parts.join(' + ')})` : '""';
}

// ── predicates ────────────────────────────────────────────────────────────────

const OPS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin', 'isNull', 'contains', 'startsWith', 'endsWith'] as const;
/** L5: the text comparisons (ignoring case) */
const isTextOp = (op: string): op is 'contains' | 'startsWith' | 'endsWith' => op === 'contains' || op === 'startsWith' || op === 'endsWith';
type Op = (typeof OPS)[number];

function isOpObject(v: unknown): v is Partial<Record<Op, unknown>> {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.keys(v).every((k) => (OPS as readonly string[]).includes(k));
}

function condOps(cond: unknown): [Op, unknown][] {
  if (Array.isArray(cond)) return [['in', cond]];
  if (isOpObject(cond)) return Object.entries(cond) as [Op, unknown][];
  return [['eq', cond]];
}

/** The operators Prisma takes beyond the default: a yes/no field only equals and not; a choice (an enum, a state) no ranges. */
const ONLY: Partial<Record<string, readonly Op[]>> = { boolean: ['eq', 'ne', 'isNull'], enum: ['eq', 'ne', 'in', 'nin', 'isNull'] };

/**
 * A field's conditions as Prisma takes them. Prisma has no `in` for a yes/no field, so a list there is the value it
 * holds: `[true]` → equals true, `[true, false]` → no condition, `nin: [false]` → not false. An operator a field's
 * kind doesn't take is an error here (the build's fixers see it), never a server error when the app runs.
 */
function prismaOps(ty: Ty, ops: [Op, unknown][], d: Diagnostics, where: string, label: string): [Op, unknown][] {
  if (ty.k !== 'scalar') return ops;
  const out: [Op, unknown][] = [];
  for (const [op, raw] of ops) {
    if (ty.t === 'boolean' && (op === 'in' || op === 'nin')) {
      const list = Array.isArray(raw) ? raw : [raw];
      if (!list.length || list.some((v) => typeof v !== 'boolean')) {
        d.error(where, `${label} is a yes/no field: compare it to true or false${list.length ? '' : ' (an empty list matches nothing)'}`);
        continue;
      }
      const vals = [...new Set(list as boolean[])];
      if (vals.length === 2) {
        if (op === 'nin') d.error(where, `${label}: "nin": [true, false] leaves nothing — compare it to one value`);
        continue; // in [true, false]: either value, so no condition
      }
      out.push([op === 'in' ? 'eq' : 'ne', vals[0]]);
      continue;
    }
    const only = ONLY[ty.t];
    if (only && !only.includes(op)) {
      d.error(where, `${label}: "${op}" doesn't apply to a ${ty.t === 'boolean' ? 'yes/no' : 'choice'} field (use ${only.join(', ')})`);
      continue;
    }
    out.push([op, raw]);
  }
  return out;
}

/** Enum/state literal membership check (catches "PAYED" vs "PAID"). */
function checkLiteral(lhs: Ty, value: unknown, scope: Scope, where: string, label: string): void {
  if (lhs.k !== 'scalar' || lhs.t !== 'enum' || !lhs.values?.length) return;
  for (const v of Array.isArray(value) ? value : [value]) {
    if (typeof v === 'string' && !v.startsWith('$') && !lhs.values.includes(v)) {
      scope.d.error(where, `${label}: "${v}" is not one of ${lhs.values.join(', ')}${suggest(v, lhs.values)}`);
    }
  }
}

/** Absolute predicate (keys are $paths) → TS boolean expression. */
export function compilePredicate(p: Predicate, scope: Scope, where = scope.where): string {
  const parts: string[] = [];
  for (const [key, cond] of Object.entries(p)) {
    if (key === 'all' || key === 'any') {
      if (!Array.isArray(cond)) {
        scope.d.error(where, `"${key}" takes an array of predicates`);
        continue;
      }
      const inner = cond.map((c) => compilePredicate(c as Predicate, scope, where));
      parts.push(`(${inner.join(key === 'all' ? ' && ' : ' || ') || 'true'})`);
      continue;
    }
    if (key === 'not') {
      parts.push(`!(${compilePredicate(cond as Predicate, scope, where)})`);
      continue;
    }
    if (!key.startsWith('$')) {
      scope.d.error(where, `predicate key "${key}" must be a $path here (e.g. "$row.${key}")`);
      continue;
    }
    const lhs = resolvePath(key, scope, where);
    const isTime = lhs.ty.k === 'scalar' && (lhs.ty.t === 'datetime' || lhs.ty.t === 'date');
    for (const [op, raw] of condOps(cond)) {
      checkLiteral(lhs.ty, raw, scope, where, key);
      if (op === 'isNull') {
        parts.push(raw ? `(${lhs.js} == null)` : `(${lhs.js} != null)`);
        continue;
      }
      if (op === 'in' || op === 'nin') {
        const vals = (Array.isArray(raw) ? raw : [raw]).map((v) => compileExpr(v as Expr, scope, where).js);
        const test = `[${vals.join(', ')}].includes(${lhs.js} as never)`;
        parts.push(op === 'in' ? test : `!${test}`);
        continue;
      }
      if (isTextOp(op)) {
        if (lhs.ty.k === 'scalar' && !['string', 'text', 'enum'].includes(lhs.ty.t)) scope.d.error(where, `${key}: "${op}" compares text, not ${lhs.ty.t}`);
        const r = compileExpr(raw as Expr, scope, where);
        const method = op === 'contains' ? 'includes' : op;
        parts.push(`!!rt.fx.lower(${lhs.js})?.${method}(rt.fx.lower(${r.js}) ?? '')`);
        continue;
      }
      const rhs = compileExpr(raw as Expr, scope, where);
      const L = isTime ? `rt.ms(${lhs.js})` : lhs.js;
      const R = isTime ? `rt.ms(${rhs.js})` : rhs.js;
      const sym = { eq: '===', ne: '!==', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
      parts.push(scope.nullsPass && op !== 'eq' && op !== 'ne' ? `(${L} == null || ${R} == null || ${L} ${sym} ${R})` : `(${L} ${sym} ${R})`);
    }
  }
  return parts.length ? parts.join(' && ') : 'true';
}

/** A predicate value written in the spec itself (not a $path or an expression object). */
const isLiteral = (raw: unknown) => raw === null || typeof raw === 'number' || typeof raw === 'boolean' || (typeof raw === 'string' && !raw.startsWith('$'));

/**
 * Entity-relative predicate (keys are fields of `entity`, one hop allowed:
 * "order.state") → Prisma `where` object literal. Values may be expressions
 * over the outer scope.
 */
export function compileWhere(p: Predicate, entity: EntityModel, scope: Scope, where = scope.where): string {
  const { model, d } = scope;
  const entries: string[] = [];
  // Group one-hop keys by relation so { "order.customer": x, "order.state": y }
  // becomes ONE nested filter (an object literal can't repeat a key).
  const grouped: Record<string, Predicate> = {};
  const flat: [string, unknown][] = [];
  for (const [key, cond] of Object.entries(p)) {
    const dot = key.indexOf('.');
    if (dot > 0 && !['all', 'any', 'not'].includes(key)) {
      const head = key.slice(0, dot);
      (grouped[head] ??= {})[key.slice(dot + 1)] = cond;
    } else flat.push([key, cond]);
  }
  for (const [head, inner] of Object.entries(grouped)) {
    // L3: deeper keys ("patient.clinic.city") nest one relation at a time (each level groups its own)
    if (Object.keys(inner).some((k) => k.split('.').length > MAX_HOPS)) {
      d.error(where, `"${head}.…": at most ${MAX_HOPS} relations in a where key`);
      continue;
    }
    const rel = entity.field.get(head);
    if (!rel || rel.type !== 'relation' || rel.external) {
      d.error(where, `${entity.name}.${head} is not a relation${suggest(head, entity.fields.filter((f) => f.type === 'relation').map((f) => f.name))}`);
      continue;
    }
    entries.push(`${head}: ${compileWhere(inner, model.entity.get(rel.target!)!, scope, where)}`);
  }
  for (const [key, cond] of flat) {
    if (key === 'all' || key === 'any') {
      const inner = (Array.isArray(cond) ? cond : []).map((c) => compileWhere(c as Predicate, entity, scope, where));
      entries.push(`${key === 'all' ? 'AND' : 'OR'}: [${inner.join(', ')}]`);
      continue;
    }
    if (key === 'not') {
      entries.push(`NOT: ${compileWhere(cond as Predicate, entity, scope, where)}`);
      continue;
    }
    const f = entity.field.get(key);
    // D11: a many-to-many list matches through its linked rows: "linked to this one" is `some`, "not to it" `none`
    if (f?.type === 'relation' && f.many) {
      const c = (cond !== null && typeof cond === 'object' && !Array.isArray(cond) && !('$' in (cond as object)) && Object.keys(cond as object).every((k) => ['eq', 'ne', 'in', 'isNull'].includes(k)) ? cond : { eq: cond }) as Record<string, unknown>;
      const parts: string[] = [];
      if (c.eq !== undefined) parts.push(`${key}: { some: { id: ${compileExpr(c.eq as Expr, scope, where).js} ?? '' } }`);
      if (c.ne !== undefined) parts.push(`${key}: { none: { id: ${compileExpr(c.ne as Expr, scope, where).js} ?? '' } }`);
      if (c.in !== undefined) parts.push(`${key}: { some: { id: { in: [${(Array.isArray(c.in) ? c.in : [c.in]).map((v) => compileExpr(v as Expr, scope, where).js).join(', ')}] as never } } }`);
      if (c.isNull !== undefined) parts.push(`${key}: ${c.isNull ? '{ none: {} }' : '{ some: {} }'}`);
      if (parts.length > 1) entries.push(`AND: [${parts.map((x) => `{ ${x} }`).join(', ')}]`);
      else if (parts.length) entries.push(parts[0]);
      continue;
    }
    let column = key;
    const ty = fieldTy(entity, key);
    if (f?.type === 'relation') column = f.fk!;
    if (!ty) {
      d.error(where, `${entity.name} has no field "${key}"${suggest(key, entity.field.keys())}`);
      continue;
    }
    const filters: string[] = [];
    let equality: string | undefined;
    let dynamic = false;
    for (const [op, raw] of prismaOps(ty, condOps(cond), d, where, `${entity.name}.${key}`)) {
      checkLiteral(ty, raw, scope, where, `${entity.name}.${key}`);
      if (op === 'isNull') {
        equality = raw ? 'null' : '{ not: null }';
        continue;
      }
      if (op === 'in' || op === 'nin') {
        const vals = (Array.isArray(raw) ? raw : [raw]).map((v) => compileExpr(v as Expr, scope, where).js);
        filters.push(`${op === 'in' ? 'in' : 'notIn'}: [${vals.join(', ')}] as never`);
        continue;
      }
      if (isTextOp(op)) {
        if (ty.k === 'scalar' && !['string', 'text'].includes(ty.t)) d.error(where, `${entity.name}.${key}: "${op}" compares text, not ${ty.t}`);
        filters.push(`${op}: ${compileExpr(raw as Expr, scope, where).js}`);
        if (!isLiteral(raw)) dynamic = true;
        continue;
      }
      const compiled = compileExpr(raw as Expr, scope, where).js;
      // an enum value written as text ("ROOM") would be read as any string, which Prisma's enum filter refuses
      const v = ty.k === 'scalar' && ty.t === 'enum' && isLiteral(raw) && typeof raw === 'string' ? `${compiled} as never` : compiled;
      if (!isLiteral(raw)) dynamic = true;
      if (op === 'eq') equality = v;
      else filters.push(`${{ ne: 'not', gt: 'gt', gte: 'gte', lt: 'lt', lte: 'lte' }[op]}: ${v}`);
    }
    // a list that allows every value (a yes/no field's [true, false]) leaves no condition
    if (equality === undefined && !filters.length) continue;
    // A value from data that is undefined at run time (e.g. $actor.member.id for someone without a
    // member row) would make Prisma drop the condition and match every row: rt.where() turns it into
    // a condition that matches nothing instead.
    const filter =
      equality !== undefined && filters.length === 0
        ? equality
        : equality !== undefined
          ? `{ equals: ${equality}, ${filters.join(', ')} }`
          : `{ ${filters.join(', ')} }`;
    entries.push(`${column}: ${dynamic ? `rt.where(${filter})` : filter}`);
  }
  return `{ ${entries.join(', ')} }`;
}

/**
 * Literal-only entity-relative predicate → a JSON-able Prisma where object
 * (used for `publicWhere`, timeout `where` and frontend filters, which must
 * be static).
 */
export function staticWhere(p: Predicate, entity: EntityModel, model: AppModel, d: Diagnostics, where: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, cond] of Object.entries(p)) {
    const [head, tail] = key.split('.', 2);
    if (tail) {
      const rel = entity.field.get(head);
      if (!rel || rel.type !== 'relation' || rel.external) {
        d.error(where, `${entity.name}.${head} is not a relation`);
        continue;
      }
      out[head] = { ...((out[head] as object) ?? {}), ...staticWhere({ [tail]: cond }, model.entity.get(rel.target!)!, model, d, where) };
      continue;
    }
    const ty = fieldTy(entity, key);
    if (!ty) {
      d.error(where, `${entity.name} has no field "${key}"${suggest(key, entity.field.keys())}`);
      continue;
    }
    const f = entity.field.get(key);
    const column = f?.type === 'relation' ? f.fk! : key;
    // L12: a value written here, or a moment token the server fills in when it reads: $now / $today (± an ISO
    // duration: "$now-P7D"), $settings.<key>, $actor.id (who is asking)
    const lit = (v: unknown) => {
      if (typeof v === 'string' && v.startsWith('$')) {
        const m = /^\$(now|today)(?:[+-](P.+))?$/.exec(v);
        if (m) {
          if (m[2] && !parseIsoParts(m[2])) d.error(where, `"${key}": "${v}" — the shift is an ISO duration ("$now-P7D")`);
        } else if (v.startsWith('$settings.')) {
          if (!model.settings.has(v.slice(10))) d.error(where, `"${key}": unknown setting "${v.slice(10)}"${suggest(v.slice(10), model.settings.keys())}`);
        } else if (v !== '$actor.id') d.error(where, `"${key}": only literal values here, or $now, $today, $settings.<key>, $actor.id`);
      }
      return v;
    };
    const ops = prismaOps(ty, condOps(cond), d, where, `${entity.name}.${key}`);
    const obj: Record<string, unknown> = {};
    for (const [op, raw] of ops) {
      checkLiteral(ty, raw, { model, d, where, vars: new Map(), tx: 'tx' }, where, `${entity.name}.${key}`);
      if (op === 'eq') {
        if (ops.length === 1) {
          out[column] = lit(raw);
          continue;
        }
        obj.equals = lit(raw);
      } else if (op === 'isNull') out[column] = raw ? null : { not: null };
      else if (op === 'in') obj.in = (raw as unknown[]).map(lit);
      else if (op === 'nin') obj.notIn = (raw as unknown[]).map(lit);
      else if (isTextOp(op)) obj[op] = lit(raw);
      else obj[{ ne: 'not', gt: 'gt', gte: 'gte', lt: 'lt', lte: 'lte' }[op]] = lit(raw);
    }
    if (Object.keys(obj).length) out[column] = obj;
  }
  return out;
}

/**
 * Plain arithmetic in an expression — `"$row.capacity - $row.activeBookings"`, `"($row.hours * 65) / 100"` — as the
 * expression operators it means (§7.2: add, sub, mul, div, neg). Only `$` references, numbers, + - * / and brackets;
 * anything else (a template, a single reference, a word) is left as written (null).
 */
export function infixExpr(src: string): Expr | null {
  const text = src.trim();
  if (!/^[\s\d.$()+\-*/\w]+$/.test(text) || !/[+\-*/]/.test(text.replace(/^-/, '')) || /\{|\}/.test(text)) return null;
  const found = text.match(/\$[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*|\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!found || found.join('') !== text.replace(/\s+/g, '')) return null;
  const tokens: string[] = found;
  let i = 0;
  const peek = () => tokens[i];
  const primary = (): Expr | null => {
    const t = tokens[i++];
    if (t === undefined) return null;
    if (t === '(') { const e = sum(); if (tokens[i++] !== ')') return null; return e; }
    if (t === '-') { const e = primary(); return e === null ? null : ({ neg: e } as Expr); }
    if (t.startsWith('$')) return t as Expr;
    if (/^\d/.test(t)) return Number(t) as unknown as Expr;
    return null;
  };
  const product = (): Expr | null => {
    let left = primary();
    while (left !== null && (peek() === '*' || peek() === '/')) {
      const op = tokens[i++];
      const right = primary();
      if (right === null) return null;
      left = (op === '*' ? { mul: [left, right] } : { div: [left, right] }) as Expr;
    }
    return left;
  };
  function sum(): Expr | null {
    let left = product();
    while (left !== null && (peek() === '+' || peek() === '-')) {
      const op = tokens[i++];
      const right = product();
      if (right === null) return null;
      left = (op === '+' ? { add: [left, right] } : { sub: [left, right] }) as Expr;
    }
    return left;
  }
  const e = sum();
  return e !== null && i === tokens.length && typeof e === 'object' ? e : null;
}
