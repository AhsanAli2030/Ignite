/**
 * Behaviour compiler: steps / pre-rules / inputs → TypeScript.
 *
 * Output runs inside a platform `StepCtx` (`ctx.tx`, `ctx.rt`, `ctx.row`,
 * `ctx.input`, `ctx.note`, `ctx.actor`) and talks to Prisma directly, so the
 * generated project's `tsc` type-checks every field, relation and value the
 * spec mentions — a second net under `app:check`.
 */
import { suggest } from '../diagnostics';
import {
  child,
  compileExpr,
  compilePredicate,
  compileTemplate,
  compileWhere,
  durationJs,
  fieldTy,
  or0,
  resolvePath,
  SCALAR,
  type Binding,
  type Scope,
  listMatch,
} from '../expr';
import { expandRoles, serverMade, type AppModel, type EntityModel, type FieldModel } from '../model';
import { minorPerMajor } from '../money';
import type { Expr, InputField, PreSpec, Step } from '../schema';

export class Out {
  readonly lines: string[] = [];
  private ind = '';
  private n = 0;

  constructor(indent = '') {
    this.ind = indent;
  }
  line(s: string): void {
    this.lines.push(this.ind + s);
  }
  open(s: string): void {
    this.line(s);
    this.ind += '  ';
  }
  close(s = '}'): void {
    this.ind = this.ind.slice(2);
    this.line(s);
  }
  /** `} else {` — dedent, write, indent again. */
  mid(s: string): void {
    this.ind = this.ind.slice(2);
    this.line(s);
    this.ind += '  ';
  }
  tmp(prefix = '_'): string {
    this.n += 1;
    return `__${prefix}${this.n}`;
  }
  private aliases = new Set<string>();
  /**
   * The JS name a step's `as` binds. A name already used in this body (a fragment used twice, each binding "clash")
   * gets a fresh one, and the step's scope binds the name to it, so a later `$clash` reads the latest.
   */
  alias(name: string): string {
    let js = aliasJs(name);
    for (let k = 2; this.aliases.has(js); k++) js = `${aliasJs(name)}_${k}`;
    this.aliases.add(js);
    return js;
  }
  text(): string {
    return this.lines.join('\n');
  }
}

export const aliasJs = (name: string) => `a_${name}`;

function entityOf(model: AppModel, name: string, scope: Scope, where: string): EntityModel | undefined {
  const e = model.entity.get(name);
  if (!e) scope.d.error(where, `unknown entity "${name}"${suggest(name, model.entity.keys())}`);
  return e;
}

/** Literal-vs-field compatibility checks for assignments (enum membership, nulls). */
/** Which expression types a field accepts (money and int are both integers; ids are strings). */
const ACCEPTS: Record<string, string[]> = {
  string: ['string', 'text', 'enum', 'id'],
  text: ['string', 'text', 'enum', 'id'],
  // a decimal written to a whole-number field is rounded (half up)
  int: ['int', 'money', 'decimal'],
  money: ['money', 'int', 'decimal'],
  decimal: ['decimal', 'int', 'money'],
  boolean: ['boolean'],
  date: ['date', 'datetime'],
  datetime: ['datetime', 'date'],
  enum: ['enum', 'string'],
  relation: ['id'],
  json: ['json'],
  list: ['json'],
  file: ['json'],
  geo: ['json'],
  secret: ['string', 'text'],
};

/** The values an expression can end up as: itself, or each branch of an `{ if, then, else }`. */
const leaves = (x: Expr): Expr[] => (x !== null && typeof x === 'object' && 'if' in x ? [...leaves(x.then), ...leaves(x.else)] : [x]);

function checkAssign(f: FieldModel, expr: Expr, b: Binding, scope: Scope, where: string): void {
  for (const x of leaves(expr)) {
    if (x === null && !f.optional) {
      scope.d.error(where, `"${f.name}" is required — it can't be set to null`);
      return;
    }
    if (f.type === 'enum' && typeof x === 'string' && !x.startsWith('$') && !f.values!.includes(x)) {
      scope.d.error(where, `"${x}" is not a ${f.name} value (${f.values!.join(', ')})${suggest(x, f.values!)}`);
      return;
    }
  }
  if (expr === null) return;
  const want = f.type === 'relation' ? `a ${f.target} id` : f.type;
  if (b.ty.k === 'row') {
    scope.d.error(where, `"${f.name}" needs ${want}, not a whole record — use its ".id"`);
    return;
  }
  if (b.ty.k !== 'scalar') return; // untyped (lit, any) — the TypeScript compiler still checks it
  const t = b.ty.t;
  if (!(ACCEPTS[f.type] ?? [t]).includes(t)) scope.d.error(where, `"${f.name}" is ${want} but the value is ${t}`);
}

/** A step's query over an entity: A1, only the workspace the step runs for; P5, never what is in the trash. */
const inWorkspace = (e: EntityModel, whereJs: string): string => {
  const and = [...(e.tenant ? ['rt.tw(ctx)'] : []), ...(e.trash ? ['{ trashedAt: null }'] : [])];
  return and.length ? `{ AND: [${and.join(', ')}, ${whereJs}] }` : whereJs;
};
/** A1: a row a step makes goes into the workspace the step runs for. */
const intoWorkspace = (e: EntityModel, dataJs: string): string => (e.tenant ? `{ workspaceId: rt.ws(ctx), ...${dataJs} }` : dataJs);

/**
 * `{ field: Expr }` for a write to `entity` → Prisma data object literal (relations → FK). `op` says which write:
 * a many-to-many list is connected on create and replaced on update, and can't be set over many rows at once.
 */
export function compileData(entity: EntityModel, data: Record<string, Expr>, scope: Scope, where: string, op: 'create' | 'update' | 'many' = 'update'): string {
  const parts: string[] = [];
  for (const [key, expr] of Object.entries(data)) {
    const w = `${where}/${key}`;
    if (key === 'state' || key === 'id') {
      scope.d.error(w, `"${key}" can't be written by a step — use a transition`);
      continue;
    }
    const f = entity.field.get(key);
    if (!f) {
      scope.d.error(w, `${entity.name} has no field "${key}"${suggest(key, entity.field.keys())}`);
      continue;
    }
    if (entity.numbering?.field === key) scope.d.error(w, `"${key}" is numbered automatically`);
    if (f.derived) {
      scope.d.error(w, `"${key}" is kept by the server (${f.derived.kind === 'computed' ? 'computed from the row' : `a ${f.derived.agg} of ${f.derived.inverse}`}) — a step can't set it`);
      continue;
    }
    const b = compileExpr(expr, scope, w);
    checkAssign(f, expr, b, scope, w);
    const decimal = b.ty.k === 'scalar' && b.ty.t === 'decimal';
    if (f.type === 'relation' && f.many) {
      if (op === 'many') scope.d.error(w, `"${key}" is a many-to-many list: set it on one record at a time`);
      parts.push(`${key}: { ${op === 'create' ? 'connect' : 'set'}: ((${b.js} ?? []) as string[]).map((id) => ({ id })) }`);
    } else if (f.type === 'geo') {
      parts.push(`${key}Lat: rt.values.lat(${b.js}), ${key}Lng: rt.values.lng(${b.js})`);
    } else if (f.type === 'json' || f.type === 'list' || f.type === 'file') {
      parts.push(`${key}: rt.values.json(${b.js}) as never`);
    } else if (f.type === 'secret') {
      parts.push(`${key}: rt.values.hash(${b.js})`);
    } else if (f.kind === 'richtext') {
      parts.push(`${key}: rt.values.clean(${b.js})`);
    } else if ((f.type === 'int' || f.type === 'money') && decimal) {
      parts.push(`${key}: rt.values.round(${b.js})`);
    } else {
      const col = f.type === 'relation' ? f.fk! : key;
      const js = f.type === 'enum' || f.type === 'relation' ? `${b.js} as never` : b.js;
      parts.push(`${col}: ${js}`);
    }
  }
  return `{ ${parts.join(', ')} }`;
}

// ── zod for inputs ────────────────────────────────────────────────────────────

/** "checkIn" → "Check in": a field's words when its input has no label. */
const humanize = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])(?=[a-z])/g, (_, c: string) => ` ${c.toLowerCase()}`);

/** An input's zod: every check worded with the input's label (runtime/api/platform/zod.ts). */
export function zodForInput(f: InputField, model: AppModel, key = ''): string {
  const req = 'required' in f && f.required;
  const opt = req ? '' : 'optional: true';
  const label = `label: ${JSON.stringify(f.label ?? humanize(key))}`;
  switch (f.type) {
    case 'string':
    case 'text': {
      const bits = [opt, label, f.max ? `max: ${f.max}` : '', f.min && f.type === 'string' ? `min: ${f.min}` : ''].filter(Boolean).join(', ');
      let base = `zf.${f.type === 'text' ? 'text' : 'string'}({ ${bits} })`;
      if (f.min && f.type === 'text') base = `${base}.refine((v) => v == null || String(v).trim().length >= ${f.min}, ${JSON.stringify(`${f.label ?? humanize(key)} needs at least ${f.min} characters`)})`;
      if (f.pattern) base = `${base}.refine((v) => v == null || new RegExp(${JSON.stringify(f.pattern)}).test(String(v)), ${JSON.stringify(`${f.label ?? humanize(key)} isn't in the right format`)})`;
      return base;
    }
    case 'int':
    case 'money': {
      const money = (cents: number) => new Intl.NumberFormat(model.locale, { style: 'currency', currency: model.currency }).format(cents / minorPerMajor(model.currency));
      const shown = f.type === 'money' ? [f.min !== undefined ? `minText: ${JSON.stringify(money(f.min))}` : '', f.max !== undefined ? `maxText: ${JSON.stringify(money(f.max))}` : ''] : [];
      return `zf.int({ ${[opt, label, f.min !== undefined ? `min: ${f.min}` : '', f.max !== undefined ? `max: ${f.max}` : '', ...shown].filter(Boolean).join(', ')} })`;
    }
    case 'boolean':
      return `zf.boolean({ optional: true })${f.default !== undefined ? `.transform((v) => v ?? ${f.default})` : ''}`;
    case 'date':
    case 'datetime':
      return `zf.date({ ${[opt, label].filter(Boolean).join(', ')} })`;
    case 'enum':
    case 'enumOf': {
      const values =
        f.type === 'enum' ? f.values : (() => {
          const [ent, fld] = f.of.split('.');
          return model.entity.get(ent)?.field.get(fld)?.values ?? ['__invalid__'];
        })();
      const base = `zf.enum(${JSON.stringify(values)} as [string, ...string[]], { ${[req ? '' : 'optional: true', label].filter(Boolean).join(', ')} })`;
      return f.default ? `${base}.transform((v) => v ?? ${JSON.stringify(f.default)})` : base;
    }
    case 'ref':
      return `zf.id({ ${[opt, label].filter(Boolean).join(', ')} })`;
    case 'lines':
      return `z.array(z.object({ item: z.string().min(1, 'Choose an item'), quantity: z.coerce.number().int('A quantity is a whole number').min(${f.quantity.min ?? 1}, ${JSON.stringify(`A quantity is at least ${f.quantity.min ?? 1}`)}) })).min(${f.min ?? 1}, 'Pick at least one item').max(${f.max ?? 50}, ${JSON.stringify(`Pick at most ${f.max ?? 50} items`)})`;
    case 'card':
      return 'zf.card()';
  }
}

export function zodObjectForInputs(inputs: Record<string, InputField>, model: AppModel): string {
  const entries = Object.entries(inputs).map(([k, f]) => `  ${k}: ${zodForInput(f, model, k)},`);
  return `z.object({\n${entries.join('\n')}\n})`;
}

// ── ids people send (S2) ──────────────────────────────────────────────────────

/**
 * One check per `ref` input: the id must name a row the caller could read (their own, inside their row filter) that
 * matches the input's `where`. Machine calls (a trigger, a timer) keep the `where` and skip the ownership part.
 */
export function compileRefChecks(inputs: Record<string, InputField>, scope: Scope, where: string): string[] {
  const out: string[] = [];
  for (const [name, f] of Object.entries(inputs)) {
    if (f.type !== 'ref') continue;
    const e = scope.model.entity.get(f.entity);
    if (!e) continue;
    const wh = f.where ? compileWhere(f.where, e, scope, `${where}/${name}/where`) : 'undefined';
    out.push(`await rt.ref(tx, ctx, ${JSON.stringify(e.name)}, ctx.input?.${name}, ${JSON.stringify(name)}, ${wh});`);
  }
  return out;
}

// ── pre-rules ─────────────────────────────────────────────────────────────────

/** Compile pre-rules into statements; `probe` keeps only those that don't need $input / $note. */
export function compilePre(pre: Omit<PreSpec, 'requireNote' | 'requireFields'>, scope: Scope, where: string): { all: string[]; probe: string[] } {
  const all: string[] = [];
  const probe: string[] = [];
  const add = (stmt: string) => {
    all.push(stmt);
    if (!/ctx\.input|ctx\.note/.test(stmt)) probe.push(stmt);
  };
  for (const [i, r] of (pre.where ?? []).entries()) {
    const p = compilePredicate(r.test, scope, `${where}/where/${i}`);
    add(`if (!(${p})) rt.fail(${r.status ?? 409}, ${JSON.stringify(r.message)});`);
  }
  for (const [i, r] of (pre.within ?? []).entries()) {
    const w = `${where}/within/${i}`;
    const since = resolvePath(r.since, scope, w);
    const dur = durationJs(r.for, scope, w);
    add(`{ const __s = rt.ms(${since.js}); if (__s == null || rt.now().getTime() > __s + ${dur}) rt.fail(${r.status ?? 409}, ${JSON.stringify(r.message)}); }`);
  }
  for (const [kind, list] of [['exists', pre.exists], ['notExists', pre.notExists]] as const) {
    for (const [i, r] of (list ?? []).entries()) {
      const w = `${where}/${kind}/${i}`;
      const e = entityOf(scope.model, r.entity, scope, w);
      if (!e) continue;
      const wh = compileWhere(r.where, e, scope, w);
      add(`if ((await tx.${e.delegate}.count({ where: ${wh} })) ${kind === 'exists' ? '===' : '>'} 0) rt.fail(${r.status ?? 409}, ${JSON.stringify(r.message)});`);
    }
  }
  return { all, probe };
}

// ── steps ─────────────────────────────────────────────────────────────────────

export interface StepEnv {
  model: AppModel;
  /** Entity of `$row`, if any. */
  subject?: EntityModel;
  /** Name of the workflow a bare `transition` targets. */
  workflow?: string;
  /** How a `stop` ends the steps here (a procedure returns its answer from the values known so far). */
  exit?: (sc: Scope) => string;
}

function hasCharge(steps: Step[]): boolean {
  return steps.some(
    (s) =>
      'charge' in s ||
      ('each' in s && hasCharge(s.do)) ||
      ('if' in s && (hasCharge(s.then) || hasCharge(s.else ?? []))),
  );
}
export { hasCharge };

/**
 * Emit `steps` into `out`. `scope` is mutated as aliases are declared (a
 * later step can read an earlier step's `as`), blocks get child scopes.
 */
export function compileSteps(steps: Step[], scope: Scope, out: Out, env: StepEnv, where: string): Scope {
  let sc = scope;
  for (const [i, step] of steps.entries()) {
    // a lookup that a later step tests for being empty can't be required to find anything: "no clash" is the good outcome
    const open = 'find' in step && step.require === undefined && !!step.as && JSON.stringify(steps.slice(i + 1)).includes(`"$${step.as}":{"isNull"`);
    sc = compileStep(open ? { ...step, require: false } : step, sc, out, env, `${where}/${i}`);
  }
  return sc;
}

function declareAlias(sc: Scope, name: string | undefined, b: Binding, where: string): Scope {
  if (!name) return sc;
  if (sc.vars.has(name) && name !== 'charge') sc.d.warn(where, `"${name}" shadows an earlier name`);
  return child(sc, { [name]: b });
}

function refreshRow(env: StepEnv, entity: EntityModel, idJs: string, out: Out): void {
  if (env.subject && env.subject.name === entity.name) {
    out.line(`if (ctx.row?.id === ${idJs}) ctx.row = await tx.${entity.delegate}.findUniqueOrThrow({ where: { id: ${idJs} } });`);
  }
}

function compileStep(step: Step, sc: Scope, out: Out, env: StepEnv, w: string): Scope {
  const { model, d } = sc;

  if ('assert' in step) {
    out.line(`if (!(${compilePredicate(step.assert, sc, w)})) rt.fail(${step.status ?? 409}, ${JSON.stringify(step.message)});`);
    return sc;
  }

  // `update` before `set`: a bulk update step ALSO has a `set` key.
  if ('update' in step) {
    const e = entityOf(model, step.update, sc, w);
    if (!e) return sc;
    // through the write gateway (S1): each changed row's rules run; the condition is still decided as the database writes
    const claim = `await rt.write.updateMany(tx, ctx, ${JSON.stringify(e.name)}, ${inWorkspace(e, compileWhere(step.where, e, sc, `${w}/where`))}, async (__w) => tx.${e.delegate}.updateMany({ where: __w, data: ${compileData(e, step.set, sc, `${w}/set`, 'many')} }))`;
    // `require`: the condition is decided by the database as it writes, so of two people at once exactly one gets it
    if (step.require) out.line(`if ((${claim}) === 0) rt.fail(${step.status ?? 409}, ${JSON.stringify(step.message ?? `${e.name} was already taken`)});`);
    else {
      if (step.message !== undefined || step.status !== undefined) d.error(w, '`message` and `status` go with `require`');
      out.line(`${claim};`);
    }
    if (env.subject?.name === e.name) out.line(`ctx.row = await tx.${e.delegate}.findUniqueOrThrow({ where: { id: ctx.row.id } });`);
    return sc;
  }

  if ('set' in step) {
    const target = step.on ?? '$row';
    if (target === '$row') {
      if (!env.subject) {
        d.error(w, '"set" without "on" needs a $row');
        return sc;
      }
      out.line(`ctx.row = await rt.write.update(tx, ctx, ${JSON.stringify(env.subject.name)}, ctx.row.id, async () => tx.${env.subject.delegate}.update({ where: { id: ctx.row.id }, data: ${compileData(env.subject, step.set, sc, `${w}/set`)} }), ctx.row);`);
      return sc;
    }
    const b = resolvePath(target, sc, `${w}/on`);
    if (b.ty.k !== 'row') {
      d.error(`${w}/on`, `"${target}" is not a record`);
      return sc;
    }
    const e = model.entity.get(b.ty.entity)!;
    const t = out.tmp('t');
    out.line(`const ${t} = ${b.js};`);
    out.line(`if (!${t}) rt.fail(404, ${JSON.stringify(`${e.name} not found`)});`);
    out.line(`await rt.write.update(tx, ctx, ${JSON.stringify(e.name)}, ${t}.id, async () => tx.${e.delegate}.update({ where: { id: ${t}.id }, data: ${compileData(e, step.set, sc, `${w}/set`)} }), ${t});`);
    refreshRow(env, e, `${t}.id`, out);
    return sc;
  }

  if ('adjust' in step) {
    const e = entityOf(model, step.adjust, sc, w);
    if (!e) return sc;
    const f = e.field.get(step.field);
    if (!f || (f.type !== 'int' && f.type !== 'money' && f.type !== 'decimal') || f.derived) {
      d.error(`${w}/field`, `${e.name}.${step.field} must be an int, money or decimal field${f?.derived ? ' (this one is kept by the server)' : ''}`);
      return sc;
    }
    const id = out.tmp('id');
    const by = out.tmp('by');
    const row = out.tmp('row');
    out.line(`const ${id} = ${compileExpr(step.id, sc, `${w}/id`).js};`);
    out.line(`const ${by} = ${or0(compileExpr(step.by, sc, `${w}/by`))};`);
    const guard: string[] = [];
    if (step.min !== undefined) guard.push(`gte: (${compileExpr(step.min, sc, `${w}/min`).js}) - ${by}`);
    if (step.max !== undefined) guard.push(`lte: (${compileExpr(step.max, sc, `${w}/max`).js}) - ${by}`);
    const where = guard.length ? `{ id: ${id}, ${step.field}: { ${guard.join(', ')} } }` : `{ id: ${id} }`;
    const msg = step.message ?? `${e.name} ${step.field} would go out of range`;
    out.line(`if (!(await rt.write.adjust(tx, ctx, ${JSON.stringify(e.name)}, ${id}, async () => tx.${e.delegate}.updateMany({ where: ${where}, data: { ${step.field}: { increment: ${by} } } })))) rt.fail(409, ${JSON.stringify(msg)});`);
    out.line(`const ${row} = await tx.${e.delegate}.findUniqueOrThrow({ where: { id: ${id} } });`);
    refreshRow(env, e, id, out);
    if (step.as) {
      const av = out.alias(step.as);
      out.line(`const ${av} = { row: ${row}, after: ${row}.${step.field}, before: ${row}.${step.field} - ${by} };`);
      return declareAlias(sc, step.as, { ty: { k: 'adjust', entity: e.name }, js: av }, w);
    }
    return sc;
  }

  if ('create' in step) {
    const e = entityOf(model, step.create, sc, w);
    if (!e) return sc;
    const dv = out.tmp('data');
    out.line(`const ${dv} = ${intoWorkspace(e, compileData(e, step.data, sc, `${w}/data`, 'create'))};`);
    const extras: string[] = [];
    // D19: a number in its series (per year, or per parent: the parent is in the data)
    if (e.numbering) extras.push(`${e.numbering.field}: await rt.number(tx, ${JSON.stringify(e.name)}, ${dv})`);
    if (e.audit) extras.push('createdById: ctx.actor.system ? null : ctx.actor.id', 'updatedById: ctx.actor.system ? null : ctx.actor.id');
    extras.push('createdAt: rt.now()');
    // D14: what the server fills in when the step doesn't say ($actor, now+P3D, a setting)
    for (const f of e.fields) {
      if (!f.dynamicDefault || Object.prototype.hasOwnProperty.call(step.data, f.name)) continue;
      const col = f.type === 'relation' ? f.fk! : f.name;
      extras.push(`${col}: (await rt.values.defaultFor(tx, ${JSON.stringify(e.name)}, ${JSON.stringify(f.name)}, ctx.actor)) as never`);
    }
    // required fields must be supplied (the server makes slugs, codes and kept values; a list starts empty)
    for (const f of e.fields) {
      const supplied = Object.prototype.hasOwnProperty.call(step.data, f.name) || e.numbering?.field === f.name;
      if (!supplied && !serverMade(f) && !f.optional && f.default === undefined) d.error(`${w}/data`, `create ${e.name}: required field "${f.name}" is missing`);
    }
    const v = step.as ? out.alias(step.as) : out.tmp('created');
    // D13: the parents whose counts this row changes, locked before the insert (see Values.lockParents)
    if (model.entities.some((p) => p.fields.some((f) => f.derived?.kind === 'rollup' && f.derived.child === e.name))) out.line(`await rt.values.lockParents(tx, rt.registry.entity(${JSON.stringify(e.name)}), [${dv}]);`);
    // the write gateway records the creation (workflow history), tells live pages, and runs the new row's rules
    out.line(`const ${v} = await rt.write.create(tx, ctx, ${JSON.stringify(e.name)}, async () => tx.${e.delegate}.create({ data: { ...${dv}, ${extras.join(', ')} } }));`);
    return declareAlias(sc, step.as, { ty: { k: 'row', entity: e.name }, js: v }, w);
  }

  if ('find' in step) {
    const e = entityOf(model, step.find, sc, w);
    if (!e) return sc;
    let where = '{}';
    if (step.id !== undefined) where = `{ id: ${compileExpr(step.id, sc, `${w}/id`).js} ?? '' }`;
    else if (step.where) where = compileWhere(step.where, e, sc, `${w}/where`);
    else d.error(w, '"find" needs "id" or "where"');
    let orderBy = '';
    if (step.orderBy) {
      const [field, dir] = step.orderBy.split(':');
      if (!fieldTy(e, field)) d.error(`${w}/orderBy`, `${e.name} has no field "${field}"`);
      orderBy = `, orderBy: { ${field}: '${dir === 'desc' ? 'desc' : 'asc'}' }`;
    }
    const v = out.alias(step.as);
    out.line(`const ${v} = await tx.${e.delegate}.findFirst({ where: ${inWorkspace(e, where)}${orderBy} });`);
    if (step.require !== false) out.line(`if (!${v}) rt.fail(409, ${JSON.stringify(step.message ?? `${e.name} not found`)});`);
    return declareAlias(sc, step.as, { ty: { k: 'row', entity: e.name }, js: v }, w);
  }

  if ('each' in step) {
    const src = resolvePath(step.each, sc, `${w}/each`);
    const v = out.alias(step.as);
    if (src.ty.k === 'list') {
      const e = model.entity.get(src.ty.entity)!;
      out.open(`for (const ${v} of await tx.${e.delegate}.findMany({ where: { ${listMatch(src.ty)} }, orderBy: { id: 'asc' } })) {`);
      compileSteps(step.do, child(sc, { [step.as]: { ty: { k: 'row', entity: e.name }, js: v } }), out, env, `${w}/do`);
      out.close();
    } else if (src.ty.k === 'inputList') {
      const item = linesItemEntity(src.ty.source, sc, `${w}/each`);
      out.open(`for (const ${v} of (${src.js} ?? []) as { item: string; quantity: number }[]) {`);
      compileSteps(
        step.do,
        child(sc, { [step.as]: { ty: { k: 'input', fields: { item: { type: 'ref', entity: item ?? 'Unknown' }, quantity: { type: 'int' } } }, js: v } }),
        out,
        env,
        `${w}/do`,
      );
      out.close();
    } else d.error(`${w}/each`, `"${step.each}" is not a list (an inverse relation like $row.lines, or a lines input)`);
    return sc;
  }

  if ('forEach' in step) {
    // L1: the rows a query finds, one at a time (each written through the gateway by the steps inside)
    const q = step.forEach;
    const e = entityOf(model, q.entity, sc, `${w}/forEach/entity`);
    if (!e) return sc;
    const v = out.alias(step.as);
    const where = q.where ? compileWhere(q.where, e, sc, `${w}/forEach/where`) : '{}';
    let orderBy = "{ id: 'asc' }";
    if (q.orderBy) {
      const [field, dir] = q.orderBy.split(':');
      if (!fieldTy(e, field)) d.error(`${w}/forEach/orderBy`, `${e.name} has no field "${field}"`);
      orderBy = `[{ ${field}: '${dir}' }, { id: 'asc' }]`;
    }
    out.open(`for (const ${v} of await tx.${e.delegate}.findMany({ where: ${inWorkspace(e, where)}, orderBy: ${orderBy}, take: ${q.limit ?? 100} })) {`);
    compileSteps(step.do, child(sc, { [step.as]: { ty: { k: 'row', entity: e.name }, js: v } }), out, env, `${w}/do`);
    out.close();
    return sc;
  }

  if ('delete' in step) {
    // L1: a row by its alias ("$a", "$row"), or an entity and an id; its delete rules run, and refuse if they must
    let e: EntityModel | undefined;
    let idJs = '';
    if (step.delete.startsWith('$')) {
      const b = resolvePath(step.delete, sc, `${w}/delete`);
      if (b.ty.k !== 'row') d.error(`${w}/delete`, `${step.delete} is not a record (delete a row: "$a", or an entity with an id)`);
      else {
        e = model.entity.get(b.ty.entity);
        idJs = `${b.js}?.id`;
      }
    } else {
      e = entityOf(model, step.delete, sc, `${w}/delete`);
      if (step.id === undefined) d.error(w, `delete ${step.delete} says which row: "id"`);
      else idJs = compileExpr(step.id, sc, `${w}/id`).js;
    }
    if (!e || !idJs) return sc;
    if (env.subject?.name === e.name && step.delete === '$row') d.warn(`${w}/delete`, `this deletes the record the action runs on: the steps after it read a row that is gone`);
    out.line(`if (${idJs}) await rt.write.delete(tx, ctx, ${JSON.stringify(e.name)}, String(${idJs}));`);
    return sc;
  }

  if ('upsert' in step) {
    // L1: the one row matching `where` (unique fields), changed by `data`; none: made from `where` and `data`
    const e = entityOf(model, step.upsert, sc, `${w}/upsert`);
    if (!e) return sc;
    const found = out.tmp('found');
    const v = step.as ? out.alias(step.as) : out.tmp('upserted');
    const where = compileWhere(step.where, e, sc, `${w}/where`);
    // the create takes the plain equalities of `where` (an email, a code) as well as `data`
    const fromWhere: Record<string, Expr> = Object.fromEntries(Object.entries(step.where).filter(([k, c]) => !k.includes('.') && e.field.has(k) && (c === null || ['string', 'number', 'boolean'].includes(typeof c))) as [string, Expr][]);
    out.line(`const ${found} = await tx.${e.delegate}.findFirst({ where: ${inWorkspace(e, where)} });`);
    out.line(`let ${v}: typeof ${found};`);
    out.open(`if (${found}) {`);
    out.line(`${v} = await rt.write.update(tx, ctx, ${JSON.stringify(e.name)}, ${found}.id, async () => tx.${e.delegate}.update({ where: { id: ${found}.id }, data: ${compileData(e, step.data, sc, `${w}/data`)} }), ${found});`);
    out.mid('} else {');
    const dv = out.tmp('data');
    out.line(`const ${dv} = ${intoWorkspace(e, compileData(e, { ...fromWhere, ...step.data }, sc, `${w}/data`, 'create'))};`);
    const extras: string[] = [];
    if (e.numbering) extras.push(`${e.numbering.field}: await rt.number(tx, ${JSON.stringify(e.name)}, ${dv})`);
    if (e.audit) extras.push('createdById: ctx.actor.system ? null : ctx.actor.id', 'updatedById: ctx.actor.system ? null : ctx.actor.id');
    extras.push('createdAt: rt.now()');
    out.line(`${v} = await rt.write.create(tx, ctx, ${JSON.stringify(e.name)}, async () => tx.${e.delegate}.create({ data: { ...${dv}, ${extras.join(', ')} } }));`);
    out.close();
    for (const f of e.fields) {
      const given = f.name in step.data || f.name in fromWhere;
      if (!given && !serverMade(f) && !f.optional && f.default === undefined && e.numbering?.field !== f.name) d.error(`${w}/data`, `upsert ${e.name}: required field "${f.name}" is missing (when no row matches, one is made from where and data)`);
    }
    return declareAlias(sc, step.as, { ty: { k: 'row', entity: e.name }, js: v }, w);
  }

  if ('stop' in step) {
    // L1: nothing after this runs (what ran stays done); a procedure still answers, from what is known here
    out.line(env.exit ? env.exit(sc) : 'return;');
    return sc;
  }

  if ('if' in step) {
    out.open(`if (${compilePredicate(step.if, sc, `${w}/if`)}) {`);
    compileSteps(step.then, sc, out, env, `${w}/then`);
    if (step.else?.length) {
      out.mid('} else {');
      compileSteps(step.else, sc, out, env, `${w}/else`);
    }
    out.close();
    return sc;
  }

  if ('transition' in step) {
    const t = step.transition;
    const wfName = t.workflow ?? env.workflow;
    const wf = wfName ? model.workflow.get(wfName) : undefined;
    if (!wf) {
      d.error(`${w}/transition`, `unknown workflow "${wfName ?? '(none)'}"${suggest(wfName ?? '', model.workflow.keys())}`);
      return sc;
    }
    const tr = wf.transition.get(t.action);
    if (!tr) {
      d.error(`${w}/transition/action`, `${wf.name} has no action "${t.action}"${suggest(t.action, wf.transition.keys())}`);
      return sc;
    }
    if (!tr.system) d.error(`${w}/transition`, `${wf.name}.${t.action} must allow "system" in its roles to be triggered`);
    for (const s of t.when ?? []) if (!tr.from.includes(s)) d.error(`${w}/transition/when`, `"${s}" is not a from-state of ${wf.name}.${t.action}`);
    const when = JSON.stringify(t.when ?? tr.from);
    const note = t.note ? compileTemplate(t.note, sc, `${w}/transition/note`) : 'ctx.note';
    const inputParts = Object.entries(t.input ?? {}).map(([k, v]) => {
      if (!tr.input[k]) d.error(`${w}/transition/input/${k}`, `${wf.name}.${t.action} has no input "${k}"`);
      return `${k}: ${compileExpr(v, sc, `${w}/transition/input/${k}`).js}`;
    });
    const opts = `{ note: ${note}, input: { ${inputParts.join(', ')} }, when: ${when}, require: ${t.require ? 'true' : 'false'} }`;
    if (t.target) {
      const target = compileExpr(t.target, sc, `${w}/transition/target`);
      out.line(`await rt.fire(tx, ctx, ${JSON.stringify(wf.name)}, ${target.js}, ${JSON.stringify(t.action)}, ${opts});`);
    } else if (t.targets) {
      const list = resolvePath(t.targets, sc, `${w}/transition/targets`);
      if (list.ty.k !== 'list') {
        d.error(`${w}/transition/targets`, `"${t.targets}" must be an inverse relation (e.g. $row.payments)`);
        return sc;
      }
      if (list.ty.entity !== wf.subject) d.error(`${w}/transition/targets`, `"${t.targets}" holds ${list.ty.entity} rows, but ${wf.name} runs on ${wf.subject}`);
      const e = model.entity.get(list.ty.entity)!;
      const extra = t.where ? `, ...${compileWhere(t.where, e, sc, `${w}/transition/where`)}` : '';
      const fired = out.tmp('fired');
      const it = out.tmp('t');
      out.line(`let ${fired} = 0;`);
      out.open(
        `for (const ${it} of await tx.${e.delegate}.findMany({ where: { ${listMatch(list.ty)}, state: { in: ${when} as never }${extra} }, select: { id: true }, orderBy: { id: 'asc' } })) {`,
      );
      out.line(`if (await rt.fire(tx, ctx, ${JSON.stringify(wf.name)}, ${it}.id, ${JSON.stringify(t.action)}, ${opts})) ${fired}++;`);
      out.close();
      if (t.require) out.line(`if (${fired} === 0) rt.fail(409, ${JSON.stringify(`Nothing to ${tr.label.toLowerCase()}`)});`);
    } else d.error(`${w}/transition`, 'needs "target" (one id) or "targets" (an inverse list)');
    return sc;
  }

  if ('notify' in step) {
    const n = step.notify;
    const targets = Array.isArray(n.to) ? n.to : [n.to];
    const users: string[] = [];
    const roles: string[] = [];
    for (const [ti, t] of targets.entries()) {
      // a role or a group by name ("ADMIN", "@STAFF"): everyone of it who may read the record
      if (typeof t === 'string' && (t.startsWith('@') || /^[A-Z][A-Z0-9_]*$/.test(t))) {
        for (const r of expandRoles(t, model.groups, d, `${w}/notify/to/${ti}`)) {
          if (!model.role.has(r)) d.error(`${w}/notify/to/${ti}`, `unknown role "${r}"`);
          roles.push(r);
        }
        continue;
      }
      if (typeof t === 'string') {
        const b = resolvePath(t, sc, `${w}/notify/to/${ti}`);
        if (b.ty.k === 'scalar' && b.ty.t === 'id' && b.ty.ref !== 'User') {
          d.error(`${w}/notify/to/${ti}`, `"${t}" is a ${b.ty.ref} id — notifications go to a User (e.g. $row.customer.user)`);
        } else if (b.ty.k !== 'scalar' && b.ty.k !== 'any') d.error(`${w}/notify/to/${ti}`, `"${t}" must resolve to a User id`);
        users.push(b.js);
      } else {
        for (const r of t.roles) {
          if (!model.role.has(r)) d.error(`${w}/notify/to/${ti}`, `unknown role "${r}"`);
          roles.push(r);
        }
      }
    }
    const title = compileTemplate(n.title, sc, `${w}/notify/title`);
    const body = n.body ? compileTemplate(n.body, sc, `${w}/notify/body`) : 'null';
    const link = n.link ? compileTemplate(n.link, sc, `${w}/notify/link`) : 'null';
    const rec = env.subject ? `entity: ${JSON.stringify(env.subject.name)}, recordId: ctx.row?.id ?? null` : 'entity: null, recordId: null';
    const kind = n.kind ? `, kind: ${JSON.stringify(n.kind)}` : '';
    // P1: in the app and/or by email (the Outbox)
    const channels = n.channels && !(n.channels.length === 1 && n.channels[0] === 'app') ? `, channels: ${JSON.stringify(n.channels)}` : '';
    out.line(`await rt.notify(tx, { users: [${users.join(', ')}], roles: ${JSON.stringify(roles)} }, { title: ${title}, body: ${body}, link: ${link}, ${rec}${kind}${channels}, actorId: ctx.actor?.id ?? null });`);
    return sc;
  }

  if ('email' in step) {
    // P1: a template of backend.emails, written for this step's values, queued in the Outbox (it goes when the write commits)
    const m = step.email;
    const tpl = model.emails.get(m.template);
    if (!tpl) {
      d.error(`${w}/email/template`, `no email template "${m.template}"${suggest(m.template, model.emails.keys())} (backend.emails)`);
      return sc;
    }
    const to = compileExpr(m.to, sc, `${w}/email/to`);
    // `data`: more values its template reads as $data.<name>
    let tsc = sc;
    if (m.data && Object.keys(m.data).length) {
      const dv = out.tmp('data');
      const fields: Record<string, InputField> = {};
      const parts: string[] = [];
      for (const [k, x] of Object.entries(m.data)) {
        const b = compileExpr(x, sc, `${w}/email/data/${k}`);
        const t = b.ty.k === 'scalar' ? b.ty.t : 'string';
        fields[k] = { type: (['int', 'money', 'boolean', 'date', 'datetime', 'text'].includes(t) ? t : 'string') as 'string' };
        parts.push(`${k}: ${b.js}`);
      }
      out.line(`const ${dv} = { ${parts.join(', ')} };`);
      tsc = child(sc, { data: { ty: { k: 'input', fields }, js: dv } });
    }
    const subject = compileTemplate(tpl.subject, tsc, `${w}/email/subject`);
    const text = compileTemplate(tpl.body, tsc, `${w}/email/body`);
    const cta = tpl.cta ? `{ label: ${compileTemplate(tpl.cta.label, tsc, `${w}/email/cta`)}, url: ${compileTemplate(tpl.cta.url, tsc, `${w}/email/cta`)} }` : 'null';
    out.line(`await rt.outbox!.send(tx, { to: ${to.js}, template: ${JSON.stringify(m.template)}, subject: ${subject}, text: ${text}, cta: ${cta} });`);
    return sc;
  }

  if ('enqueue' in step) {
    // P2: a background job, queued inside this write (it starts once the write commits)
    const job = model.jobs.get(step.enqueue.job);
    if (!job) {
      d.error(`${w}/enqueue/job`, `no job "${step.enqueue.job}"${suggest(step.enqueue.job, model.jobs.keys())} (a workflow file of kind "job")`);
      return sc;
    }
    const parts = Object.entries(step.enqueue.input ?? {}).map(([k, x]) => {
      if (!(k in job.input)) d.error(`${w}/enqueue/input/${k}`, `job ${job.name} takes no input "${k}"${suggest(k, Object.keys(job.input))}`);
      return `${k}: ${compileExpr(x, sc, `${w}/enqueue/input/${k}`).js}`;
    });
    for (const [k, f] of Object.entries(job.input)) if ('required' in f && f.required && !(k in (step.enqueue.input ?? {}))) d.error(`${w}/enqueue/input`, `job ${job.name} needs input "${k}"`);
    const v = step.as ? out.alias(step.as) : out.tmp('job');
    out.line(`const ${v} = await rt.jobs!.enqueue(tx, ctx.actor, ${JSON.stringify(job.name)}, { ${parts.join(', ')} });`);
    return declareAlias(sc, step.as, { ty: SCALAR('string'), js: v }, w);
  }

  if ('chat' in step) {
    const c = step.chat;
    const target = c.on ?? '$row';
    const b = resolvePath(target, sc, `${w}/chat/on`);
    if (b.ty.k !== 'row') {
      d.error(`${w}/chat/on`, `"${target}" is not a record`);
      return sc;
    }
    const name = String(b.ty.entity);
    if (!model.chat?.records.some((r) => r.entity === name)) d.error(`${w}/chat`, `${name} has no chat: add { "entity": "${name}", "members": [...] } to backend.chat.records`);
    const text = compileTemplate(c.say, sc, `${w}/chat/say`);
    out.line(`await rt.chatSay(tx, ${JSON.stringify(name)}, ${b.js}.id, ${text});`);
    return sc;
  }

  if ('attach' in step) {
    const a = step.attach;
    const b = resolvePath(a.to, sc, `${w}/attach/to`);
    if (b.ty.k !== 'row') {
      d.error(`${w}/attach/to`, `"${a.to}" is not a record (the one the files now belong to)`);
      return sc;
    }
    const target = model.entity.get(String(b.ty.entity));
    if (!target?.attachments) d.error(`${w}/attach/to`, `${String(b.ty.entity)} takes no files: give it "attachments" (FORMAT.md, entities)`);
    const stage = compileExpr(a.stage, sc, `${w}/attach/stage`).js;
    out.line(`if (${stage}) await rt.attachFiles(tx, ctx.actor, String(${stage}), ${JSON.stringify(String(b.ty.entity))}, ${b.js}.id);`);
    return sc;
  }

  if ('aggregate' in step) {
    const a = step.aggregate;
    const e = entityOf(model, a.entity, sc, w);
    if (!e) return sc;
    const id = out.tmp('aid');
    out.line(`const ${id} = ${compileExpr(a.id, sc, `${w}/aggregate/id`).js};`);
    const data: string[] = [];
    for (const [key, spec] of Object.entries(a.set)) {
      const kw = `${w}/aggregate/set/${key}`;
      const target = e.field.get(key);
      if (!target || (target.type !== 'int' && target.type !== 'money' && target.type !== 'decimal')) {
        d.error(kw, `${e.name}.${key} must be an int, money or decimal field (an average belongs in a decimal: it needs no scale)`);
        continue;
      }
      const [ofName, ofField] = spec.of.split('.');
      const of = entityOf(model, ofName, sc, kw);
      if (!of) continue;
      const via = of.field.get(spec.via);
      if (!via || via.type !== 'relation' || via.target !== e.name) {
        d.error(kw, `${of.name}.${spec.via} must be a relation to ${e.name}`);
        continue;
      }
      if (spec.fn !== 'count' && (!ofField || !of.field.has(ofField))) {
        d.error(kw, `"${spec.of}": ${spec.fn} needs a field (e.g. ${of.name}.rating)`);
        continue;
      }
      // a total or an average is of numbers (stars kept as ONE…FIVE can't be averaged: keep them as an int 1–5)
      const ofType = ofField ? of.field.get(ofField)?.type : undefined;
      const numeric = ofType === 'int' || ofType === 'money' || ofType === 'decimal';
      if ((spec.fn === 'sum' || spec.fn === 'avg') && !numeric) {
        d.error(kw, `"${spec.of}": ${spec.fn} needs a number field (int, money, decimal); ${of.name}.${ofField} is ${ofType}`);
        continue;
      }
      if ((spec.fn === 'min' || spec.fn === 'max') && !numeric && ofType !== 'date' && ofType !== 'datetime') {
        d.error(kw, `"${spec.of}": ${spec.fn} needs a number or a date; ${of.name}.${ofField} is ${ofType}`);
        continue;
      }
      const extra = spec.where ? `, ...${compileWhere(spec.where, of, sc, `${kw}/where`)}` : '';
      const where = `{ ${via.fk}: ${id}${extra} }`;
      const v = out.tmp('agg');
      let value: string;
      if (spec.fn === 'count') {
        out.line(`const ${v} = await tx.${of.delegate}.count({ where: ${where} });`);
        value = v;
      } else {
        out.line(`const ${v} = await tx.${of.delegate}.aggregate({ where: ${where}, _${spec.fn}: { ${ofField}: true } });`);
        const raw = `${v}._${spec.fn}.${ofField}`;
        const fallback = spec.fn === 'sum' || !target.optional ? '0' : 'null';
        // a decimal keeps the exact figure; an int keeps it ×scale (4.3 stored ×10 as 43)
        value = spec.scale && target.type !== 'decimal' ? `(${raw} == null ? ${fallback} : Math.round(Number(${raw}) * ${spec.scale}))` : `(${raw} ?? ${fallback})`;
      }
      data.push(`${key}: ${value}`);
    }
    out.line(`await tx.${e.delegate}.update({ where: { id: ${id} }, data: { ${data.join(', ')} } });`);
    out.line(`rt.touched(${JSON.stringify(e.name)});`);
    refreshRow(env, e, id, out);
    return sc;
  }

  if ('charge' in step) {
    const c = step.charge;
    const amount = compileExpr(c.amount, sc, `${w}/charge/amount`);
    const card = resolvePath(c.card, sc, `${w}/charge/card`);
    if (card.ty.k !== 'card') d.error(`${w}/charge/card`, `"${c.card}" must be a card input`);
    const ref = c.reference !== undefined ? compileExpr(c.reference, sc, `${w}/charge/reference`).js : 'ctx.row?.id';
    out.line(`charge = await rt.charge(${amount.js}, ${card.js}, String(${ref}));`);
    const withCharge = child(sc, { charge: { ty: { k: 'charge' }, js: 'charge' } });
    out.open('if (charge.approved) {');
    compileSteps(c.onSuccess, withCharge, out, env, `${w}/charge/onSuccess`);
    out.mid('} else {');
    compileSteps(c.onFailure, withCharge, out, env, `${w}/charge/onFailure`);
    out.close();
    return withCharge;
  }

  if ('stay' in step) {
    // the stay capability's engine (rt.stay): quote, hold / release nights, block / open / price nights
    if (!model.stay) {
      d.error(w, 'a "stay" step needs a stay capability (a workflow file with kind "stay")');
      return sc;
    }
    const op = step.stay;
    const args = (o: Record<string, unknown>, at: string) =>
      `{ ${Object.entries(o)
        .map(([k, x]) => `${k}: ${compileExpr(x as never, sc, `${at}/${k}`).js}`)
        .join(', ')} }`;
    if ('quote' in op) {
      const v = out.alias(step.as ?? 'q');
      out.line(`const ${v} = await rt.stay!.quoteOrFail(tx, ${args(op.quote, `${w}/stay/quote`)});`);
      return declareAlias(sc, step.as ?? 'q', { ty: { k: 'quote' }, js: v }, w);
    }
    if (step.as) d.error(`${w}/as`, 'only a stay quote binds a name');
    const [name, body] = Object.entries(op)[0] as [string, Record<string, unknown>];
    out.line(`await rt.stay!.${name}(tx, ${args(body, `${w}/stay/${name}`)});`);
    return sc;
  }

  if ('dispatch' in step) {
    if (!model.dispatch) {
      d.error(w, 'a dispatch step needs a dispatch capability (kind: "dispatch")');
      return sc;
    }
    const q_ = step.dispatch.quote;
    const args = Object.entries(q_).map(([k, x]) => `${k}: ${compileExpr(x as never, sc, `${w}/dispatch/quote/${k}`).js}`).join(', ');
    const v = out.alias(step.as ?? 'q');
    out.line(`const ${v} = await rt.dispatch!.quoteOrFail(tx, { ${args} });`);
    return declareAlias(sc, step.as ?? 'q', { ty: { k: 'tripQuote' }, js: v }, w);
  }

  if ('use' in step) {
    d.error(w, `fragment "${step.use}" was not inlined`);
    return sc;
  }
  d.error(w, `unknown step ${JSON.stringify(Object.keys(step))}`);
  return sc;
}

/** The entity a `lines` input picks from (`from: "$row.lines"` → OrderLine). */
export function linesItemEntity(from: string | undefined, sc: Scope, where: string): string | undefined {
  if (!from) return undefined;
  const b = resolvePath(from, sc, where);
  if (b.ty.k !== 'list') {
    sc.d.error(where, `"${from}" must be an inverse relation of $row (e.g. $row.lines)`);
    return undefined;
  }
  return b.ty.entity;
}

/** Server-side validation for `lines` inputs: items must belong to the row, quantities within bounds. */
export function compileLinesChecks(inputs: Record<string, InputField>, sc: Scope, out: Out, where: string): void {
  for (const [name, f] of Object.entries(inputs)) {
    if (f.type !== 'lines') continue;
    const list = resolvePath(f.from, sc, `${where}/${name}/from`);
    if (list.ty.k !== 'list') {
      sc.d.error(`${where}/${name}/from`, `"${f.from}" must be an inverse relation of $row`);
      continue;
    }
    const e = sc.model.entity.get(list.ty.entity)!;
    const li = out.tmp('li');
    const item = out.tmp('item');
    out.line(`const ${li}Seen = new Set<string>();`);
    out.open(`for (const ${li} of (ctx.input.${name} ?? []) as { item: string; quantity: number }[]) {`);
    out.line(`if (${li}Seen.has(${li}.item)) rt.fail(400, 'Each item can only be listed once');`);
    out.line(`${li}Seen.add(${li}.item);`);
    out.line(`const ${item} = await tx.${e.delegate}.findFirst({ where: { id: ${li}.item, ${listMatch(list.ty)} } });`);
    out.line(`if (!${item}) rt.fail(400, 'That item is not part of this record');`);
    const itemScope = child(sc, { item: { ty: { k: 'row', entity: e.name }, js: item } });
    const max = compileExpr(f.quantity.max, itemScope, `${where}/${name}/quantity/max`);
    out.line(`const ${li}Max = ${max.js};`);
    out.line(`if (${li}.quantity < ${f.quantity.min ?? 1} || ${li}.quantity > ${li}Max) rt.fail(400, \`You can choose at most \${${li}Max} of that item\`);`);
    out.close();
  }
}

/** Helper for emitters: an alias binding for a known entity row. */
export const rowBinding = (entity: string, js: string): Binding => ({ ty: { k: 'row', entity }, js });
export { compileExpr, compileTemplate };
export type { Scope };

/** Imports every behaviour file needs. */
export const BEHAVIOUR_IMPORTS = (up: string) =>
  [
    `import { z } from 'zod';`,
    `import type { ChargeResult } from '${up}platform/payments';`,
    `import type { StepCtx } from '${up}platform/types';`,
    `import { zf } from '${up}platform/zod';`,
  ].join('\n');

export function durationLiteral(ms: number | undefined): string {
  return String(ms ?? 0);
}

export function fieldModel(entity: EntityModel, name: string): FieldModel | undefined {
  return entity.field.get(name);
}
