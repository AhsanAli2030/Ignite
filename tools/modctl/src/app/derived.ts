/**
 * D13: values the server keeps. A `computed` field is worked out from the row it is on (a template or an
 * expression); its type, when the spec doesn't say it, is the expression's. Rollups (`count`, `sum` …) are typed
 * from the child field they total, in model.ts, once the relations are read.
 */
import type { Diagnostics } from './diagnostics';
import { compileExpr, compileTemplate, infixExpr, type Binding, type Scope } from './expr';
import type { AppModel, EntityModel, FieldModel, FieldType } from './model';
import type { Expr } from './schema';

/** The scope a computed value is compiled in: `$row` is the row as written. */
export function computedScope(model: AppModel, e: EntityModel, d: Diagnostics, where: string): Scope {
  return { model, d, where, vars: new Map<string, Binding>([['row', { ty: { k: 'row', entity: e.name }, js: 'ctx.row' }]]), tx: 'tx' };
}

/** A computed value as a TS expression, and its type. A string with `{…}` in it is a template. */
export function compileComputed(expr: Expr, scope: Scope, where: string): Binding {
  // a template ("{firstName} {lastName}") is text; plain arithmetic, even when it opens with a bracket
  // ("($row.price * 25) / 100"), is the operators it means — as the model already reads it (model.ts, expr.ts infixExpr)
  if (typeof expr === 'string' && !expr.startsWith('$') && !infixExpr(expr)) return { ty: { k: 'scalar', t: 'string' }, js: compileTemplate(expr, scope, where), nn: true };
  return compileExpr(expr, scope, where);
}

const STORED: Partial<Record<string, FieldType>> = {
  string: 'string',
  text: 'text',
  int: 'int',
  money: 'money',
  decimal: 'decimal',
  boolean: 'boolean',
  date: 'date',
  datetime: 'datetime',
  enum: 'string',
  id: 'string',
};

/** Give each computed field without a declared `type` the type of its expression. */
export function inferComputedTypes(model: AppModel, untyped: { entity: string; field: FieldModel }[], d: Diagnostics): void {
  for (const { entity, field } of untyped) {
    const e = model.entity.get(entity);
    if (!e || field.derived?.kind !== 'computed') continue;
    const where = `${e.where}/fields/${field.name}/computed`;
    const b = compileComputed(field.derived.expr, computedScope(model, e, d, where), where);
    const t = b.ty.k === 'scalar' ? STORED[b.ty.t] : undefined;
    if (!t) {
      if (b.ty.k !== 'any') d.error(where, `a computed value is a number, text, a date or yes/no; this one is ${b.ty.k === 'scalar' ? b.ty.t : b.ty.k} — set "type"`);
      continue;
    }
    field.type = t;
    if (t === 'decimal') Object.assign(field, { precision: 14, scale: 4 });
  }
}

/**
 * A computed field typed as a number, date or yes/no whose expression is text: a string with no `{…}` and no operator
 * is a template that never names a field ("diff:startedAt..stoppedAt minutes"), so the number is that text and is
 * stored empty. A timer's minutes stayed blank for every entry (QA 2026-11-29).
 */
export function checkTypedComputed(model: AppModel, d: Diagnostics): void {
  for (const e of model.entities) {
    for (const f of e.fields) {
      if (f.derived?.kind !== 'computed' || f.type === 'string' || f.type === 'text' || f.type === 'enum') continue;
      const expr = f.derived.expr;
      if (typeof expr !== 'string' || expr.startsWith('$') || infixExpr(expr)) continue;
      const where = `${e.where}/fields/${f.name}/computed`;
      d.error(where, `${e.name}.${f.name} is a ${f.type}, but "${expr}" is text (a template)${/\{/.test(expr) ? '' : ' that names no field'}: write it as an expression, e.g. { "diff": ["$row.startedAt", "$row.stoppedAt", "minutes"] } or "$row.a + $row.b"`);
    }
  }
}
