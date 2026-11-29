/**
 * API emitter (app mode): turns the AppModel into a NestJS module under
 * `api/src/<app>/` that plugs into the platform runtime (`api/src/platform`).
 *
 *   <app>.settings.ts       typed settings (env-overridable)
 *   <app>.schema.ts         zod DTOs (write whitelists)
 *   <app>.meta.ts           EntityMeta per entity (+ compiled invariants/hooks)
 *   workflows/<wf>.ts       WorkflowDef (+ compiled pre/probe/effects, timeouts)
 *   procedures/<name>.ts    ProcedureDef (+ compiled pre/probe/run)
 *   <app>.checkout.ts       CheckoutConfig   <app>.registration.ts  RegistrationConfig
 *   <app>.registry.ts       fills the platform AppRegistry at init
 *   controllers/*.ts        thin routes → platform services
 *   <app>.module.ts
 */
import type { EmitFile } from '../../gen/def';
import type { Diagnostics } from '../diagnostics';
import { suggest } from '../diagnostics';
import { compileComputed, computedScope } from '../derived';
import { compileExpr, compilePredicate, compileWhere, resolvePath, staticWhere, type Binding, type Scope } from '../expr';
import { codeFiles } from '../code-modules';
import { parseDuration, humanize, kebab, lowerFirst, ownRecordKey, rolesOf, upperFirst, type AppModel, type EntityModel, type FieldModel, type WorkflowModel } from '../model';
import type { Step } from '../schema';
import { emitPrismaSchema } from './prisma';
import {
  compileData,
  compileLinesChecks,
  compilePre, compileRefChecks,
  compileSteps,
  hasCharge,
  linesItemEntity,
  Out,
  zodForInput,
  zodObjectForInputs,
} from './steps';

const q = (s: string) => JSON.stringify(s);
const arr = (xs: readonly string[]) => `[${xs.map(q).join(', ')}]`;
const pascal = (s: string) => upperFirst(s);

/** GET /<app>/time for an app whose pages keep time on the server's clock (a time tracker); dispatch has its own. */
function clockRoute(model: AppModel): boolean {
  // a data-only plan (no frontend yet) has no pages
  return !model.dispatch && /"el":\s*"timeTracker"/.test(JSON.stringify([model.frontend?.pages ?? null, model.frontend?.views ?? null]));
}

export function scopeOf(model: AppModel, d: Diagnostics, where: string, vars: Record<string, Binding>): Scope {
  return { model, d, where, vars: new Map(Object.entries(vars)), tx: 'tx' };
}

function inputVars(inputs: Record<string, unknown> | undefined): Record<string, Binding> {
  return inputs && Object.keys(inputs).length ? { input: { ty: { k: 'input', fields: inputs as never }, js: 'ctx.input' } } : {};
}

/** A behaviour function body: `async (ctx: StepCtx<Row>) => { … }`. */
function behaviour(rowType: string, body: (out: Out) => void, extraParams = '', ret = 'Promise<void>'): string {
  const out = new Out('    ');
  body(out);
  return `async (ctx: StepCtx<${rowType}>${extraParams}): ${ret} => {\n    const { tx, rt } = ctx;\n    void tx;\n    void rt;\n${out.text()}\n  }`;
}

/** A field that may be left out (it has a default) but can never be empty: a blank or null from a form means "not sent". */
const keepsDefault = (f: FieldModel): boolean => !f.optional && f.default !== undefined && !f.dynamicDefault && f.type !== 'list';
const dtoField = (f: FieldModel): string => {
  const z = zodField(f, f.optional || f.default !== undefined || !!f.dynamicDefault || f.type === 'list');
  return keepsDefault(f) ? `zf.unset(${z})` : z;
};

function zodField(f: FieldModel, optional: boolean): string {
  const opts = (...xs: string[]) => `{ ${xs.filter(Boolean).join(', ')} }`;
  const o = optional ? 'optional: true' : '';
  switch (f.type) {
    case 'string':
      switch (f.kind) {
        case 'email':
          return `zf.email(${opts(o)})`;
        case 'url':
          return `zf.url(${opts(o)})`;
        case 'phone':
          return `zf.phone(${opts(o)})`;
        case 'color':
          return `zf.color(${opts(o)})`;
        case 'slug':
          return 'zf.slug()';
        case 'code':
          return `zf.code({ length: ${f.length ?? 8} })`;
        case 'time':
          return `zf.time(${opts(o)})`;
      }
      return `zf.string(${opts(o)})`;
    case 'text':
      return `zf.text(${opts(o, f.kind === 'richtext' || f.kind === 'markdown' ? 'max: 1_000_000' : f.kind === 'source' ? 'max: 200_000' : '')})`;
    case 'int':
      return `zf.int(${opts(o, f.kind === 'duration' ? 'min: 0' : '')})`;
    case 'money':
      return `zf.int(${opts(o, 'min: 0', f.big ? 'max: Number.MAX_SAFE_INTEGER' : '')})`;
    case 'decimal':
      return `zf.decimal(${opts(o, `scale: ${f.scale ?? 2}`)})`;
    case 'boolean':
      return `zf.boolean(${opts(o)})`;
    case 'date':
    case 'datetime':
      return `zf.date(${opts(o)})`;
    case 'enum':
      return `zf.enum(${JSON.stringify(f.values)} as [string, ...string[]], ${opts(o)})`;
    case 'json':
      return f.kind === 'address' ? `zf.address(${opts(o)})` : f.kind === 'recurrence' ? `zf.recurrence(${opts(o)})` : f.kind === 'area' ? `zf.area(${opts(o)})` : f.kind === 'form' ? `zf.form(${opts(o)})` : `zf.json(${opts(o)})`;
    case 'list': {
      const item = f.of === 'enum' ? `z.enum(${JSON.stringify(f.values)} as [string, ...string[]])` : f.of === 'int' ? 'z.number().int()' : f.of === 'file' ? 'zf.file()' : 'z.string().trim().min(1).max(191)';
      return `zf.list(${item}, ${opts(o)})`;
    }
    case 'file':
      return `zf.file(${opts(o)})`;
    case 'geo':
      return `zf.geo(${opts(o)})`;
    case 'secret':
      return `zf.secret(${opts(o)})`;
    case 'relation':
      return f.many ? `zf.ids(${opts(o)})` : `zf.id(${opts(o)})`;
  }
}

/** The key a field is written and filtered by: a relation's id column (a many-to-many list is written by its name). */
const col = (f: FieldModel) => (f.type === 'relation' && !f.many ? f.fk! : f.name);

/** The columns a field keeps in the database besides (or instead of) its own: a point's two, markdown's HTML. */
export function columnsOf(f: FieldModel): string[] {
  if (f.type === 'relation') return f.many ? [f.name] : [f.name, f.fk!];
  if (f.type === 'geo') return [f.name, `${f.name}Lat`, `${f.name}Lng`];
  if (f.kind === 'markdown') return [f.name, `${f.name}Html`];
  return [f.name];
}

/** Can a list be sorted by this field? (Not by text, a list, a file, a point, data or a secret.) */
const sortableField = (f: FieldModel) => !['text', 'json', 'list', 'file', 'geo', 'secret'].includes(f.type) && !f.many;

// ── settings ──────────────────────────────────────────────────────────────────

function settingsFile(model: AppModel): string {
  const entries = [...model.settings.values()].map((s) => {
    const env = s.env ? q(s.env) : 'undefined';
    const fn = s.type === 'int' || s.type === 'money' ? 'num' : s.type === 'boolean' ? 'bool' : 'str';
    return `  ${s.name}: ${fn}(${env}, ${JSON.stringify(s.value)}),`;
  });
  // read when asked (getters), so a value an admin changed while the app runs (L8) is the one served
  const pub = [...model.settings.values()].filter((s) => s.public).map((s) => `  get ${s.name}() {\n    return S.${s.name};\n  },`);
  const editable = [...model.settings.values()].filter((s) => s.editable);
  return `/** ${model.title} settings — spec values, overridable per environment. */
const env = (k: string | undefined): string | undefined => (k ? process.env[k] : undefined);
const num = (k: string | undefined, v: number): number => (env(k) !== undefined && env(k) !== '' ? Number(env(k)) : v);
const str = (k: string | undefined, v: string): string => env(k) || v;
const bool = (k: string | undefined, v: boolean): boolean => (env(k) === undefined || env(k) === '' ? v : env(k) === 'true');
void bool;
void str;
void num;

export const S = {
${entries.join('\n')}
};

/** Settings the storefront may read (GET /${model.name}/settings). */
export const PUBLIC_SETTINGS = {
${pub.join('\n')}
};
${
  editable.length
    ? `
/** L8: the settings that may be changed while the app runs: who may, and the spec's value to go back to. */
export const EDITABLE_SETTINGS = {
${editable.map((s) => `  ${s.name}: { type: ${q(s.type)} as const, roles: ${arr(s.editable!)}, label: ${q(s.label ?? humanize(s.name))}${s.hint ? `, hint: ${q(s.hint)}` : ''}, default: S.${s.name} },`).join('\n')}
};
`
    : ''
}`;
}

// ── DTO schemas ───────────────────────────────────────────────────────────────

function writable(e: EntityModel): FieldModel[] {
  return e.ui.form.map((n) => e.field.get(n)).filter((f): f is FieldModel => !!f && !f.system);
}

/**
 * Fields a page's edit form changes (`{ el: "form", edit: "$page.b", fields: ["table"] }`) beyond the entity's own form.
 * The update schema takes them too: a staff page's "Save table" on a guest's booking answered 200 and stored nothing,
 * because the schema (the guest's form) dropped the field it did not know (QA 2026-11-29). Who may update is the
 * entity's own `api.update`, as before.
 */
function editedByPages(model: AppModel): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const fe = model.frontend as { pages?: { load?: Record<string, { entity?: string }>; view?: unknown }[] } | undefined;
  for (const page of fe?.pages ?? []) {
    const visit = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(visit);
      if (!n || typeof n !== 'object') return;
      const o = n as Record<string, unknown>;
      if (o.el === 'form' && typeof o.edit === 'string' && Array.isArray(o.fields)) {
        const m = /^\$page\.(\w+)$/.exec(o.edit);
        const entity = m ? page.load?.[m[1]]?.entity : undefined;
        if (entity) for (const f of o.fields) if (typeof f === 'string') (out.get(entity) ?? out.set(entity, new Set()).get(entity)!).add(f);
      }
      Object.values(o).forEach(visit);
    };
    visit(page.view);
  }
  return out;
}

function schemaFile(model: AppModel): string {
  const blocks: string[] = [];
  const edited = editedByPages(model);
  for (const e of model.entities) {
    if (!e.api.create.length && !e.api.update.length) continue;
    const fields = writable(e);
    const create = fields.map((f) => `  ${col(f)}: ${dtoField(f)},`);
    const extra = [...(edited.get(e.name) ?? [])]
      .map((n) => e.field.get(n))
      .filter((f): f is FieldModel => !!f && !f.system && !f.derived && !fields.includes(f));
    const update = extra.length
      ? `${e.name}Create.partial().extend({\n${extra.map((f) => `  ${col(f)}: ${dtoField(f)}.optional(),`).join('\n')}\n})`
      : `${e.name}Create.partial()`;
    blocks.push(`export const ${e.name}Create = z.object({\n${create.join('\n')}\n});\nexport const ${e.name}Update = ${update};`);
  }
  // L15: a child row as its parent's save sends it (its own fields, not the parent it belongs to; an id to change one)
  const nested = new Map<string, string>();
  for (const p of model.entities) for (const c of p.children ?? []) nested.set(c.entity, c.field);
  for (const [name, parentField] of nested) {
    const e = model.entity.get(name)!;
    const fields = e.fields.filter((f) => !f.system && f.name !== parentField && !f.derived && (e.ui.form.includes(f.name) || !f.optional));
    const rows = fields.map((f) => `  ${col(f)}: ${dtoField(f)},`);
    blocks.push(`export const ${e.name}Nested = z.object({\n  id: z.string().min(1).optional(),\n${rows.join('\n')}\n});`);
  }
  return `import { z } from 'zod';\nimport { zf } from '../platform/zod';\n\n${blocks.join('\n\n')}\n`;
}

// ── entity metadata ───────────────────────────────────────────────────────────

function labelSelect(model: AppModel, target: string): { select: string[]; label: string[] } {
  if (target === 'User') return { select: ['firstName', 'lastName', 'email'], label: ['firstName', 'lastName'] };
  const t = model.entity.get(target);
  const label = (t?.label ?? ['id']).filter((x) => x !== 'id');
  return { select: label.map((l) => (t?.field.get(l)?.type === 'relation' ? t.field.get(l)!.fk! : l)), label };
}

function selectObj(fields: string[]): string {
  return `{ ${['id: true', ...fields.map((f) => `${f}: true`)].join(', ')} }`;
}

function optionsRoles(model: AppModel, e: EntityModel): string[] {
  const roles = new Set(e.api.list);
  for (const other of model.entities) {
    for (const f of writable(other)) {
      if (f.type === 'relation' && f.target === e.name) for (const r of [...other.api.create, ...other.api.update]) roles.add(r);
    }
  }
  for (const p of model.procedures) {
    for (const inp of Object.values(p.input)) if (inp.type === 'ref' && inp.entity === e.name) for (const r of p.roles) roles.add(r);
  }
  for (const wf of model.workflows) {
    for (const t of wf.transitions) {
      for (const inp of Object.values(t.input)) if (inp.type === 'ref' && inp.entity === e.name) for (const r of t.roles) roles.add(r);
    }
  }
  return [...roles];
}

/** At most this many children come with a record's detail; the rest are read page by page (S10). */
export const INCLUDE_CAP = 100;

/** Prisma select for one `detail.include` entry (forward relation or inverse list). */
function includeEntry(model: AppModel, e: EntityModel, key: string, fields: string[], d: Diagnostics, publicOnly: boolean): { entity: string; js: string } | undefined {
  const where = `${e.where}/detail/include/${key}`;
  const fwd = e.field.get(key);
  const inv = e.inverses.find((i) => i.name === key);
  const childName = fwd?.type === 'relation' ? fwd.target! : inv?.source;
  // a list of rows: a back-relation, or either side of a many-to-many
  const listy = (inv && !inv.unique) || !!fwd?.many;
  if (!childName) {
    d.error(where, `${e.name} has no relation or back-relation "${key}"`);
    return undefined;
  }
  const childE = model.entity.get(childName);
  if (!childE) return undefined;
  const parts = ['id: true'];
  for (const f of fields) {
    if (publicOnly && !childE.ui.public.includes(f)) continue;
    if (f === 'state' && childE.workflow) {
      parts.push('state: true');
      continue;
    }
    if (f === 'createdAt') {
      parts.push('createdAt: true');
      continue;
    }
    const cf = childE.field.get(f);
    if (!cf) {
      d.error(where, `${childE.name} has no field "${f}"`);
      continue;
    }
    if (cf.type === 'relation' && cf.many) {
      const ls = labelSelect(model, cf.target!);
      parts.push(`${f}: { select: ${selectObj(ls.select)}, take: ${INCLUDE_CAP} }`);
    } else if (cf.type === 'relation') {
      const ls = labelSelect(model, cf.external ? 'User' : cf.target!);
      parts.push(`${cf.fk}: true`, `${f}: { select: ${selectObj(ls.select)} }`);
    } else if (cf.type === 'geo') parts.push(`${f}Lat: true`, `${f}Lng: true`);
    else if (cf.type === 'secret') d.error(where, `${childE.name}.${f} is a secret: it is never read back`);
    else {
      parts.push(`${f}: true`);
      if (cf.kind === 'markdown') parts.push(`${f}Html: true`);
    }
  }
  let js = `{ select: { ${parts.join(', ')} }`;
  // a list is ordered (and capped: S10); a one-to-one back-relation is one row, which Prisma can't order or page
  if (listy) {
    js += `, orderBy: { createdAt: 'asc' }, take: ${INCLUDE_CAP}`;
    // P5: a child list never holds what is in the trash
    const pubWhere = publicOnly && childE.publicWhere ? staticWhere(childE.publicWhere, childE, model, d, `${childE.where}/publicWhere`) : undefined;
    const where = childE.trash ? (pubWhere ? { AND: [pubWhere, { trashedAt: null }] } : { trashedAt: null }) : pubWhere;
    if (where) js += `, where: ${JSON.stringify(where)}`;
  }
  return { entity: childName, js: `${js} }` };
}

function metaFor(model: AppModel, e: EntityModel, d: Diagnostics): string {
  const fields: string[] = [];
  const relations: string[] = [];
  const many: string[] = [];
  for (const f of e.fields) {
    const bits = [`type: ${q(f.type)}`];
    if (f.optional) bits.push('optional: true');
    if (f.values) bits.push(`values: ${arr(f.values)}`);
    if (f.kind) bits.push(`kind: ${q(f.kind)}`);
    if (f.of) bits.push(`of: ${q(f.of)}`);
    if (f.scale !== undefined) bits.push(`scale: ${f.scale}`);
    if (f.length) bits.push(`length: ${f.length}`);
    if (f.from) bits.push(`from: ${q(f.from)}`);
    if (f.derived) bits.push(`derived: ${q(f.derived.kind)}`);
    if (f.dynamicDefault) bits.push(`dynamicDefault: ${JSON.stringify(f.dynamicDefault)}`);
    if (f.type === 'relation' && f.many) {
      bits.push(`target: ${q(f.target!)}`, `fk: ${q(f.fk!)}`, 'many: true');
      const ls = labelSelect(model, f.target!);
      many.push(`    ${f.name}: { target: ${q(f.target!)}, select: { ${ls.select.map((s) => `${s}: true`).join(', ')} }, label: ${arr(ls.label)} },`);
    } else if (f.type === 'relation') {
      bits.push(`target: ${q(f.external ? 'User' : f.target!)}`, `fk: ${q(f.fk!)}`);
      if (f.external) bits.push('external: true');
      const ls = labelSelect(model, f.external ? 'User' : f.target!);
      relations.push(`    ${f.name}: { target: ${q(f.external ? 'User' : f.target!)}, fk: ${q(f.fk!)}, select: { ${ls.select.map((s) => `${s}: true`).join(', ')} }, label: ${arr(ls.label)}${f.onDelete === 'Cascade' && !f.external ? ', cascade: true' : ''} },`);
    }
    fields.push(`    ${f.name}: { ${bits.join(', ')} },`);
  }
  const scopes = [...e.scopes.values()].map((s) => {
    const through = s.through ? `, through: { relation: ${q(s.through.relation)}, entity: ${q(s.through.entity)} }` : '';
    // A2: owned through a path of relations, or through any of several
    const paths = (s.paths ? `, paths: [${s.paths.map((p) => `{ rels: ${arr(p.rels)}, fk: ${q(p.fk)}, direct: ${p.direct} }`).join(', ')}]` : '') + (s.reads ? `, reads: 'all'` : '');
    if (s.principal === 'User') return `    ${s.role}: { principal: 'user', userFk: 'id', fk: ${q(s.fk)}, user: true${through}${paths} },`;
    const p = model.entity.get(s.principal)!;
    const sc = model.scopes?.find((x) => x.role === s.role);
    const userFk = p.field.get(sc?.userField ?? 'user')?.fk ?? 'userId';
    return `    ${s.role}: { principal: ${q(p.delegate)}, userFk: ${q(userFk)}, fk: ${q(s.fk)}${through}${paths} },`;
  });
  // A3: the rows each role may see at all (literal conditions)
  const rowFilters = [...e.rows.entries()].map(([role, p]) => `    ${role}: ${JSON.stringify(staticWhere(p, e, model, d, `${e.where}/rows/${role}`))},`);
  // A4: per role, the fields it never receives (hidden) and those it can't set (locked: also every hidden one)
  const apiRoles = [...new Set([...e.api.list, ...e.api.detail, ...e.api.create, ...e.api.update, ...e.api.delete])].filter((r) => r !== 'system');
  const keysOf = (f: FieldModel) => [...new Set(columnsOf(f))];
  const hiddenFor = (r: string) => e.fields.filter((f) => f.see && !f.see.includes(r)).flatMap(keysOf);
  const lockedFor = (r: string) => [...new Set([...hiddenFor(r), ...e.fields.filter((f) => f.edit && !f.edit.includes(r)).flatMap(keysOf)])];
  const hidden = apiRoles.map((r) => [r, hiddenFor(r)] as const).filter(([, f]) => f.length);
  const locked = apiRoles.map((r) => [r, lockedFor(r)] as const).filter(([, f]) => f.length);
  for (const f of e.fields) {
    if (!f.see) continue;
    if (e.ui.public.includes(f.name)) d.error(`${e.where}/fields/${f.name}/see`, `${f.name} is public (ui.public), so every visitor sees it: drop "see" or take it out of ui.public`);
    if (e.label.includes(f.name)) d.warn(`${e.where}/fields/${f.name}/see`, `${f.name} names the record (label), so roles outside "see" still read it in pickers and links`);
  }
  const listRel = e.ui.list.filter((n) => e.field.get(n)?.type === 'relation' && !e.field.get(n)?.many);
  const sortable = new Set<string>(['createdAt', 'updatedAt']);
  for (const n of e.ui.list) {
    const f = e.field.get(n);
    if (n === 'state' && e.workflow) sortable.add('state');
    if (f && sortableField(f)) sortable.add(n);
  }
  for (const n of listRel) sortable.add(n);
  if (e.ui.dateField) sortable.add(e.ui.dateField);
  if (e.workflow) sortable.add('state');
  for (const f of e.fields) if (['int', 'money', 'decimal', 'date', 'datetime', 'string', 'boolean', 'enum'].includes(f.type) && !e.ui.list.includes(f.name)) sortable.add(f.name);
  const enums = e.fields.filter((f) => f.type === 'enum').map((f) => f.name);
  const booleans = e.fields.filter((f) => f.type === 'boolean').map((f) => f.name);
  const fks = e.fields.filter((f) => f.type === 'relation' && !f.many).map((f) => f.fk!);
  // D3: list fields filtered by the values they hold
  const lists = e.fields.filter((f) => f.type === 'list' && f.of !== 'file').map((f) => f.name);
  // unique scalar fields: a list matches them exactly (a page that loads a record by its slug, its number…)
  const keys = e.fields.filter((f) => f.unique && (f.type === 'string' || f.type === 'int')).map((f) => f.name);
  const numeric = e.fields.filter((f) => f.type === 'int' || f.type === 'money' || f.type === 'decimal').map((f) => f.name);
  const system = [...e.system].flatMap((n) => {
    const f = e.field.get(n);
    return f?.type === 'relation' ? [n, f.fk!] : [n];
  });
  const includes: string[] = [];
  const includeEntities: string[] = [];
  const counted: string[] = [];
  for (const [key, flds] of Object.entries(e.detailInclude)) {
    const inc = includeEntry(model, e, key, flds, d, false);
    if (!inc) continue;
    includes.push(`    ${key}: ${inc.js},`);
    includeEntities.push(`    ${key}: ${q(inc.entity)},`);
    if (e.inverses.some((i) => i.name === key && !i.unique)) counted.push(key);
  }
  // a capped child list says how many there are in all (`_count`), so a screen can say "100 of 340"
  if (counted.length) includes.push(`    _count: { select: { ${counted.map((k) => `${k}: true`).join(', ')} } },`);
  // public projection
  let pub = 'undefined';
  if (e.ui.public.length) {
    const sel = ['id: true', 'createdAt: true'];
    if (e.workflow && !e.ui.public.includes('state')) {
      /* state stays private unless listed */
    }
    for (const n of e.ui.public) {
      // the workflow state may be public too (e.g. a timetable that only lists scheduled classes)
      if (n === 'state' && e.workflow) {
        sel.push('state: true');
        continue;
      }
      const f = e.field.get(n);
      if (!f) {
        d.error(`${e.where}/ui/public`, `${e.name} has no field "${n}"`);
        continue;
      }
      if (f.type === 'relation') {
        const t = model.entity.get(f.target!);
        const tf = (t?.ui.public.length ? t.ui.public : (t?.label ?? [])).filter((x) => t?.field.get(x)?.type !== 'relation' && t?.field.get(x)?.type !== 'geo');
        if (f.many) sel.push(`${n}: { select: ${selectObj(tf)}, take: ${INCLUDE_CAP} }`);
        else sel.push(`${f.fk}: true`, `${n}: { select: ${selectObj(tf)} }`);
      } else if (f.type === 'geo') sel.push(`${n}Lat: true`, `${n}Lng: true`);
      else if (f.type === 'secret') d.error(`${e.where}/ui/public`, `${e.name}.${n} is a secret: it can't be public`);
      else {
        sel.push(`${n}: true`);
        if (f.kind === 'markdown') sel.push(`${n}Html: true`);
      }
    }
    const pubIncludes: string[] = [];
    for (const [key, flds] of Object.entries(e.detailInclude)) {
      const fwd = e.field.get(key);
      const inv = e.inverses.find((i) => i.name === key);
      const childE = model.entity.get(fwd?.type === 'relation' ? fwd.target! : (inv?.source ?? ''));
      if (!childE?.ui.public.length) continue;
      const inc = includeEntry(model, e, key, flds, d, true);
      if (inc) pubIncludes.push(`${key}: ${inc.js}`);
    }
    const pubFields = e.ui.public.map((n) => e.field.get(n)).filter((f): f is FieldModel => !!f);
    const where = e.publicWhere ? JSON.stringify(staticWhere(e.publicWhere, e, model, d, `${e.where}/publicWhere`)) : '{}';
    pub = `{
    key: ${e.ui.publicKey ? q(e.ui.publicKey) : 'undefined'},
    select: { ${sel.join(', ')} },
    where: ${where},
    include: { ${pubIncludes.join(', ')} },
    search: ${arr(pubFields.filter((f) => (f.type === 'string' && f.kind !== 'time' && f.kind !== 'color') || f.type === 'text').map((f) => f.name))},
    sortable: ${arr(['createdAt', ...pubFields.filter((f) => f.type !== 'relation' && sortableField(f)).map((f) => f.name)])},
    filters: { enums: ${arr(pubFields.filter((f) => f.type === 'enum').map((f) => f.name))}, booleans: ${arr(pubFields.filter((f) => f.type === 'boolean').map((f) => f.name))}, fks: ${arr(pubFields.filter((f) => f.type === 'relation' && !f.many).map((f) => f.fk!))} },
  }`;
  }
  // invariants + hooks
  const rowType = e.name;
  // hooks and invariants see the row as written ($row) and as it was before the write ($old: null on create, L2)
  const rowScope = (where: string) =>
    scopeOf(model, d, where, { row: { ty: { k: 'row', entity: e.name }, js: 'ctx.row' }, old: { ty: { k: 'row', entity: e.name }, js: 'ctx.old' } });
  const invByOp: Record<string, string[]> = { create: [], update: [], delete: [], edit: [] };
  for (const [i, inv] of e.invariants.entries()) {
    // an invariant says how values must relate: a value that isn't there yet can't break it
    const sc = { ...rowScope(`${e.where}/invariants/${i}`), nullsPass: true };
    const stmt = `if (!(${compilePredicate(inv.test, sc)})) rt.fail(${inv.status ?? 409}, ${q(inv.message)});`;
    for (const op of inv.on ?? ['create', 'update']) invByOp[op].push(stmt);
  }
  for (const a of e.acyclic) {
    const from = e.field.get(a.from);
    const to = e.field.get(a.to);
    if (from?.fk && to?.fk) {
      const stmt = `await rt.acyclic(tx, { entity: ${q(e.name)}, delegate: ${q(e.delegate)}, fromFk: ${q(from.fk)}, toFk: ${q(to.fk)}, message: ${q(a.message)} }, ctx.row as unknown as Record<string, unknown>);`;
      invByOp.create.push(stmt);
      invByOp.update.push(stmt);
    }
  }
  const invParts = Object.entries(invByOp)
    .filter(([, s]) => s.length)
    .map(([op, s]) => `    ${op}: ${behaviour(rowType, (out) => s.forEach((x) => out.line(x)))},`);
  const hookParts: string[] = [];
  for (const kind of ['afterWrite', 'afterDelete', 'onCreate', 'onUpdate', 'onDelete'] as const) {
    const steps = e.hooks[kind];
    if (!steps.length) continue;
    hookParts.push(
      `    ${kind}: ${behaviour(rowType, (out) => {
        compileSteps(steps, rowScope(`${e.where}/hooks/${kind}`), out, { model, subject: e, workflow: e.workflow }, `${e.where}/hooks/${kind}`);
      })},`,
    );
  }
  // onChange: a field's steps run after an update that changed it (`state` is the workflow's)
  const changeParts: string[] = [];
  for (const [field, steps] of Object.entries(e.hooks.onChange)) {
    const w = `${e.where}/hooks/onChange/${field}`;
    if (!e.field.has(field) && !(field === 'state' && e.workflow)) {
      d.error(w, `${e.name} has no field "${field}"${e.workflow ? '' : ' (and no workflow state)'}`);
      continue;
    }
    if (!steps.length) continue;
    changeParts.push(`      ${field}: ${behaviour(rowType, (out) => compileSteps(steps, rowScope(w), out, { model, subject: e, workflow: e.workflow }, w))},`);
  }
  if (changeParts.length) hookParts.push(`    onChange: {
${changeParts.join('\n')}
    },`);
  // D13: computed values, from the row as written
  const computedParts: string[] = [];
  // a computed value that reads another is worked out after it (VAT from the subtotal, the total from the VAT)
  const computedFields = e.fields.filter((f) => f.derived?.kind === 'computed');
  const readsOf = (f: FieldModel) => new Set(computedFields.filter((g) => g !== f && new RegExp(`\\$row\\.${g.name}\\b`).test(JSON.stringify(f.derived?.kind === 'computed' ? f.derived.expr : null))).map((g) => g.name));
  const ordered: FieldModel[] = [];
  const visiting = new Set<string>();
  const visit = (f: FieldModel) => {
    if (ordered.includes(f)) return;
    if (visiting.has(f.name)) {
      d.error(`${e.where}/fields/${f.name}/computed`, `computed fields read each other in a circle (${[...visiting].join(' → ')} → ${f.name})`);
      return;
    }
    visiting.add(f.name);
    for (const n of readsOf(f)) visit(computedFields.find((g) => g.name === n)!);
    visiting.delete(f.name);
    ordered.push(f);
  };
  for (const f of computedFields) visit(f);
  for (const f of ordered) {
    if (f.derived?.kind !== 'computed') continue;
    const w = `${e.where}/fields/${f.name}/computed`;
    const b = compileComputed(f.derived.expr, computedScope(model, e, d, w), w);
    computedParts.push(`    ${f.name}: async (ctx: StepCtx<${rowType}>): Promise<unknown> => {\n      const { tx, rt } = ctx;\n      void tx;\n      void rt;\n      return ${b.js};\n    },`);
  }
  // D13: the rollups this entity keeps (as a parent) and those its rows count towards (as a child)
  const rollupJs = (parent: EntityModel, f: FieldModel): string | undefined => {
    const r = f.derived;
    if (r?.kind !== 'rollup' || !r.child) return undefined;
    const child = model.entity.get(r.child)!;
    const where = r.where ? JSON.stringify(staticWhere(r.where, child, model, d, `${parent.where}/fields/${f.name}/where`)) : undefined;
    // a kept count changes when rows change, not when time passes: its condition can't name the moment
    if (where?.includes('"$')) d.error(`${parent.where}/fields/${f.name}/where`, 'a rollup is kept as its rows change, so its condition holds literal values only (no $now, $settings or $actor)');
    return `{ parent: ${q(parent.name)}, field: ${q(f.name)}, agg: ${q(r.agg)}, child: ${q(r.child)}, fk: ${q(r.fk)}${r.field ? `, childField: ${q(r.field)}` : ''}${where ? `, where: ${where}` : ''} }`;
  };
  const rollups = e.fields.map((f) => rollupJs(e, f)).filter((x): x is string => !!x);
  const feedsOf = (child: string) => model.entities.flatMap((p) => p.fields.filter((f) => f.derived?.kind === 'rollup' && f.derived.child === child).map((f) => rollupJs(p, f)!));
  const feeds = feedsOf(e.name);
  // children deleted with a row of this entity that count towards some other parent's rollup
  const cascades = model.entities.flatMap((c) =>
    c.fields.filter((f) => f.type === 'relation' && !f.many && f.target === e.name && f.onDelete === 'Cascade' && feedsOf(c.name).length).map((f) => `{ child: ${q(c.name)}, fk: ${q(f.fk!)} }`),
  );
  const stamps = !!e.tree || e.fulltext.length > 0 || e.fields.some((f) => f.kind === 'slug' || f.kind === 'code' || f.kind === 'markdown' || f.derived?.kind === 'computed');
  const treeField = e.tree ? e.field.get(e.tree) : undefined;
  const hasWrite = e.api.create.length || e.api.update.length;
  return `export const ${e.name}Meta: EntityMeta = {
  name: ${q(e.name)},
  delegate: ${q(e.delegate)},
  path: ${q(e.path)},
  label: ${arr(e.label)},
  fields: {
${fields.join('\n')}
  },
  relations: {
${relations.join('\n')}
  },
  access: {
    list: ${arr(e.api.list)},
    detail: ${arr(e.api.detail)},
    create: ${arr(e.api.create)},
    update: ${arr(e.api.update)},
    delete: ${arr(e.api.delete)},
    options: ${arr(optionsRoles(model, e))},
  },
  scopes: {
${scopes.join('\n')}
  },
  workflow: ${e.workflow ? `{ name: ${q(e.workflow)}, initial: ${q(e.initial!)}, states: ${arr(e.states!)} }` : 'undefined'},
  search: ${arr(e.ui.search)},
  sortable: ${arr([...sortable])},
  facets: { enums: ${arr(enums)}, booleans: ${arr(booleans)}, fks: ${arr(fks)}, keys: ${arr(keys)}${lists.length ? `, lists: ${arr(lists)}` : ''} },
  dateField: ${e.ui.dateField ? q(e.ui.dateField) : 'undefined'},
  numeric: ${arr(numeric)},
  audit: ${e.audit},${e.import ? `
  import: { ${e.import.key ? `key: ${q(e.import.key)}` : ''} },` : ''}${e.share ? `
  share: { people: ${e.share.people}, linkMs: ${e.share.linkMs ?? 'null'} },` : ''}${e.children?.length ? `
  children: [${e.children.map((c) => `{ key: ${q(c.key)}, entity: ${q(c.entity)}, fk: ${q(model.entity.get(c.entity)!.field.get(c.field)!.fk!)} }`).join(', ')}],` : ''}${model.entities.some((p) => p.children?.some((c) => c.entity === e.name)) ? `
  nestedSchema: ${e.name}Nested,` : ''}${e.comments ? `
  comments: { ${e.comments.roles.length ? `roles: ${arr(e.comments.roles)}, ` : ''}editMs: ${e.comments.editMs} },` : ''}${e.trash ? `
  trash: { keepMs: ${e.trash.keepMs ?? 'null'} },` : ''}${e.tenant ? `
  tenant: true,` : ''}${e.tenantRoot ? `
  tenantRoot: true,` : ''}${e.auditLog ? `
  plugins: ['audit'],` : ''}${e.version ? `
  version: true,` : ''}
  numbering: ${e.numbering ? `{ field: ${q(e.numbering.field)}, seq: ${q(e.numbering.seq)}, prefix: ${q(e.numbering.prefix)}, pad: ${e.numbering.pad}, start: ${e.numbering.start}${e.numbering.per ? `, per: ${q(e.numbering.per)}` : ''} }` : 'undefined'},
  createSchema: ${hasWrite && e.api.create.length ? `${e.name}Create` : 'undefined'},
  updateSchema: ${hasWrite && e.api.update.length ? `${e.name}Update` : 'undefined'},
  system: ${arr(system)},
  detailInclude: {
${includes.join('\n')}
  },
  includeEntities: {
${includeEntities.join('\n')}
  },
  public: ${pub},${filterMeta(e, d)}${rowFilters.length ? `
  rows: {
${rowFilters.join('\n')}
  },` : ''}${hidden.length ? `
  hidden: { ${hidden.map(([r, f]) => `${r}: ${arr(f)}`).join(', ')} },` : ''}${locked.length ? `
  locked: { ${locked.map(([r, f]) => `${r}: ${arr(f)}`).join(', ')} },` : ''}${e.ui.rank ? `
  rank: ${q(e.ui.rank)},` : ''}${e.attachments ? `
  attachments: ${JSON.stringify(e.attachments)},` : ''}
  invariants: {
${invParts.join('\n')}
  },
  hooks: {
${hookParts.join('\n')}
  },
${stamps ? `
  stamps: true,` : ''}${many.length ? `
  many: {
${many.join('\n')}
  },` : ''}${computedParts.length ? `
  computed: {
${computedParts.join('\n')}
  },` : ''}${rollups.length ? `
  rollups: [${rollups.join(', ')}],` : ''}${feeds.length ? `
  feeds: [${feeds.join(', ')}],` : ''}${cascades.length ? `
  cascades: [${cascades.join(', ')}],` : ''}${treeField ? `
  tree: { field: ${q(treeField.name)}, fk: ${q(treeField.fk!)} },` : ''}${e.fulltext.length ? `
  fulltext: ${arr(e.fulltext)},` : ''}
};`;
}

/** Query params every list read reserves; a declared filter can't take one. */
const RESERVED_PARAMS = ['q', 'state', 'page', 'limit', 'sort', 'from', 'to', 'period', 'own', 'ids', 'exclude', 'compare', 'rangeBy', 'rangeEnd', 'before'];
const FILTER_OPS: Record<string, readonly string[]> = {
  int: ['eq', 'gte', 'lte', 'in'],
  money: ['eq', 'gte', 'lte', 'in'],
  decimal: ['eq', 'gte', 'lte'],
  date: ['eq', 'gte', 'lte'],
  datetime: ['gte', 'lte'],
  string: ['eq', 'in'],
  text: [],
  enum: ['eq', 'in'],
  boolean: ['eq'],
};

/** `ui.filters` → the meta's `filters` (only emitted when declared). A filter on a public field also works on public reads. */
function filterMeta(e: EntityModel, d: Diagnostics): string {
  const entries = Object.entries(e.ui.filters);
  if (!entries.length) return '';
  const facets = new Set(e.fields.filter((f) => f.type === 'enum' || f.type === 'boolean').map((f) => f.name));
  const fks = new Set(e.fields.filter((f) => f.type === 'relation').map((f) => f.fk!));
  const parts: string[] = [];
  for (const [param, spec] of entries) {
    const where = `${e.where}/ui/filters/${param}`;
    if (RESERVED_PARAMS.includes(param)) d.error(where, `"${param}" is a reserved query param (${RESERVED_PARAMS.join(', ')})`);
    else if (facets.has(param) || fks.has(param)) d.error(where, `"${param}" is already a facet of ${e.name}; name the filter differently`);
    const f = e.field.get(spec.field);
    if (!f) {
      d.error(`${where}/field`, `${e.name} has no field "${spec.field}"${suggest(spec.field, e.fields.map((x) => x.name))}`);
      continue;
    }
    const ops = FILTER_OPS[f.type] ?? [];
    if (!ops.includes(spec.op)) {
      d.error(`${where}/op`, `"${spec.op}" doesn't apply to ${f.type} field ${e.name}.${f.name}${ops.length ? ` (use ${ops.join(', ')})` : ''}`);
      continue;
    }
    const pub = e.ui.public.includes(f.name);
    parts.push(`    ${q(param)}: { field: ${q(f.name)}, op: ${q(spec.op)}, type: ${q(f.type)}${pub ? ', public: true' : ''} },`);
  }
  return `\n  filters: {\n${parts.join('\n')}\n  },`;
}

function metaFile(model: AppModel, d: Diagnostics): string {
  const schemaImports = model.entities
    .filter((e) => e.api.create.length || e.api.update.length)
    .flatMap((e) => [...(e.api.create.length ? [`${e.name}Create`] : []), ...(e.api.update.length ? [`${e.name}Update`] : [])])
    // L15: the child rows a parent's save carries
    .concat([...new Set(model.entities.flatMap((p) => (p.children ?? []).map((c) => `${c.entity}Nested`)))]);
  const prismaTypes = model.entities.map((e) => e.name);
  const metas = model.entities.map((e) => metaFor(model, e, d));
  return `import type { ${prismaTypes.join(', ')} } from '../prisma/client';
import type { EntityMeta, StepCtx } from '../platform/types';
import { S } from './${model.name}.settings';
${schemaImports.length ? `import { ${schemaImports.join(', ')} } from './${model.name}.schema';` : ''}

void S;

${metas.join('\n\n')}

export const ENTITY_METAS: EntityMeta[] = [${model.entities.map((e) => `${e.name}Meta`).join(', ')}];
`;
}

// ── workflows ─────────────────────────────────────────────────────────────────

function workflowFile(model: AppModel, wf: WorkflowModel, d: Diagnostics): string {
  const e = model.entity.get(wf.subject)!;
  const defs: string[] = [];
  const pre: string[] = [];
  const probe: string[] = [];
  const effects: string[] = [];
  const timeouts: string[] = [];
  let needsCharge = false;
  for (const t of wf.transitions) {
    const fieldsCols = t.requireFields.map((n) => {
      const f = e.field.get(n);
      if (!f) d.error(`${t.where}/pre/requireFields`, `${e.name} has no field "${n}"`);
      return f;
    });
    const fieldsSchema = fieldsCols.length
      ? `z.object({ ${fieldsCols.filter((f): f is FieldModel => !!f).map((f) => `${col(f)}: ${zodField(f, false)}`).join(', ')} })`
      : 'undefined';
    defs.push(
      `    { action: ${q(t.action)}, label: ${q(t.label)}, from: ${arr(t.from)}, to: ${q(t.to)}, roles: ${arr(t.roles)}, system: ${t.system}, http: ${t.http}, note: ${q(t.note)}, noteMessage: ${t.noteMessage ? q(t.noteMessage) : 'undefined'}, fields: ${arr(fieldsCols.filter((f): f is FieldModel => !!f).map(col))}, fieldsSchema: ${fieldsSchema}, input: ${Object.keys(t.input).length ? zodObjectForInputs(t.input, model) : 'undefined'} },`,
    );
    const vars = { row: { ty: { k: 'row' as const, entity: e.name }, js: 'ctx.row' }, ...inputVars(t.input) };
    const compiled = compilePre(t.pre, scopeOf(model, d, `${t.where}/pre`, vars), `${t.where}/pre`);
    // S2: the ids its inputs carry are checked before its own rules
    compiled.all.unshift(...compileRefChecks(t.input, scopeOf(model, d, `${t.where}/input`, vars), `${t.where}/input`));
    if (compiled.all.length) pre.push(`    ${t.action}: ${behaviour(e.name, (out) => compiled.all.forEach((s) => out.line(s)))},`);
    if (compiled.probe.length) probe.push(`    ${t.action}: ${behaviour(e.name, (out) => compiled.probe.forEach((s) => out.line(s)))},`);
    if (t.effects.length) {
      needsCharge ||= hasCharge(t.effects);
      effects.push(
        `    ${t.action}: ${behaviour(e.name, (out) => {
          if (hasCharge(t.effects)) out.line('let charge: ChargeResult = undefined as never;');
          compileSteps(t.effects, scopeOf(model, d, `${t.where}/effects`, vars), out, { model, subject: e, workflow: wf.name }, `${t.where}/effects`);
        })},`,
      );
    }
    if (t.timeout) {
      if (!t.system) d.error(`${t.where}/timeout`, 'a timed transition must include "system" in its roles');
      const since = e.field.get(t.timeout.since);
      // every row also has the generated createdAt / updatedAt columns: a timer may start from them (S17)
      const generated = t.timeout.since === 'createdAt' || t.timeout.since === 'updatedAt';
      if (!generated && (!since || (since.type !== 'datetime' && since.type !== 'date'))) d.error(`${t.where}/timeout/since`, `${e.name}.${t.timeout.since} must be a datetime field (or createdAt / updatedAt)`);
      const after = 'ms' in t.timeout.after ? `afterMs: ${t.timeout.after.ms}${t.timeout.after.months ? `, afterMonths: ${t.timeout.after.months}` : ''}` : `setting: ${q(t.timeout.after.setting)}`;
      const where = t.timeout.where ? JSON.stringify(staticWhere(t.timeout.where, e, model, d, `${t.where}/timeout/where`)) : '{}';
      timeouts.push(`    { action: ${q(t.action)}, from: ${arr(t.from)}, since: ${q(t.timeout.since)}, ${after}, where: ${where} },`);
    }
  }
  void needsCharge;
  return `import type { ${e.name} } from '../../prisma/client';
import { z } from 'zod';
import type { ChargeResult } from '../../platform/payments';
import type { StepCtx, WorkflowDef } from '../../platform/types';
import { zf } from '../../platform/zod';
import { S } from '../${model.name}.settings';

void z;
void zf;
void S;
export type ${pascal(wf.name)}Charge = ChargeResult;

/** ${wf.label} — ${e.name}: ${wf.states.join(' · ')} */
export const ${wf.name}Workflow: WorkflowDef = {
  name: ${q(wf.name)},
  entity: ${q(e.name)},${wf.field ? `\n  field: ${q(wf.field)},` : ''}
  initial: ${q(wf.initial)},
  states: ${arr(wf.states)},
  final: ${arr(wf.final)},
  transitions: [
${defs.join('\n')}
  ],
  pre: {
${pre.join('\n')}
  },
  probe: {
${probe.join('\n')}
  },
  effects: {
${effects.join('\n')}
  },
  timeouts: [
${timeouts.join('\n')}
  ],
};
`;
}

// ── procedures ────────────────────────────────────────────────────────────────

function procedureFile(model: AppModel, name: string, d: Diagnostics): string {
  const p = model.procedure.get(name)!;
  const e = p.subject ? model.entity.get(p.subject) : undefined;
  if (p.subject && !e) d.error(`${p.where}/subject`, `unknown entity "${p.subject}"`);
  if (p.when && e && !e.workflow) d.error(`${p.where}/when`, `${e.name} has no workflow — "when" needs states`);
  for (const s of p.when ?? []) if (e?.states && !e.states.includes(s)) d.error(`${p.where}/when`, `"${s}" is not a state of ${e.name}`);
  const rowType = e ? e.name : 'any';
  const rowVars = e ? { row: { ty: { k: 'row' as const, entity: e.name }, js: 'ctx.row' } } : {};
  // lines inputs need their item entity typed for `$l.item…`
  const vars = { ...rowVars, ...inputVars(p.input) };
  for (const [k, inp] of Object.entries(p.input)) {
    if (inp.type === 'lines') linesItemEntity(inp.from, scopeOf(model, d, `${p.where}/input/${k}/from`, vars), `${p.where}/input/${k}/from`);
  }
  const compiled = compilePre(p.pre, scopeOf(model, d, `${p.where}/pre`, vars), `${p.where}/pre`);
  // S2: the ids its inputs carry are checked before its own rules
  compiled.all.unshift(...compileRefChecks(p.input, scopeOf(model, d, `${p.where}/input`, vars), `${p.where}/input`));
  if (!!p.code === p.steps.length > 0) d.error(p.where, 'a procedure has either `steps` or `code`');
  const run = p.code ? `(ctx) => code.run(codeCtx(ctx))` : behaviour(
    rowType,
    (out) => {
      if (hasCharge(p.steps)) out.line('let charge: ChargeResult = undefined as never;');
      compileLinesChecks(p.input, scopeOf(model, d, `${p.where}/input`, vars), out, `${p.where}/input`);
      // the answer, from the values known where the steps end (or where a `stop` ends them early)
      const answer = (sc: Scope, where = `${p.where}/returns`) => `return { ${Object.entries(p.returns ?? {}).map(([k, v]) => `${k}: ${compileExpr(v, sc, `${where}/${k}`).js}`).join(', ')} };`;
      const final = compileSteps(p.steps, scopeOf(model, d, `${p.where}/steps`, vars), out, { model, subject: e, workflow: e?.workflow, exit: (sc) => answer(sc) }, `${p.where}/steps`);
      out.line(answer(final));
    },
    '',
    'Promise<Record<string, unknown>>',
  );
  return `${e ? `import type { ${e.name} } from '../../prisma/client';\n` : ''}import { z } from 'zod';
${p.code ? `import { codeCtx } from '../../platform/code';\nimport * as code from '../code/${p.code}';\n` : ''}import type { ChargeResult } from '../../platform/payments';
import type { ProcedureDef, StepCtx } from '../../platform/types';
import { zf } from '../../platform/zod';
import { S } from '../${model.name}.settings';

void z;
void zf;
void S;
export type ${pascal(p.name)}Charge = ChargeResult;

/** ${p.label}${e ? ` (on ${e.name})` : ''} */
export const ${p.name}Procedure: ProcedureDef = {
  name: ${q(p.name)},
  kebab: ${q(p.kebab)},
  label: ${q(p.label)},
  entity: ${e ? q(e.name) : 'undefined'},
  roles: ${arr(p.roles)},
  when: ${p.when ? arr(p.when) : 'undefined'},${p.idempotent ? `
  idempotent: true,` : ''}
  input: ${Object.keys(p.input).length ? zodObjectForInputs(p.input, model) : 'undefined'},
  probe: ${compiled.probe.length ? behaviour(rowType, (out) => compiled.probe.forEach((s) => out.line(s))) : 'undefined'},
  pre: ${compiled.all.length ? behaviour(rowType, (out) => compiled.all.forEach((s) => out.line(s))) : 'undefined'},
  run: ${run},
};
`;
}

// ── checkout + registration capabilities ──────────────────────────────────────

function principalFor(model: AppModel, roles: string[]): { entity: EntityModel; userFk: string } | undefined {
  const sc = (model.scopes ?? []).find((s) => roles.includes(s.role));
  if (!sc) return undefined;
  const p = model.entity.get(sc.principal)!;
  return { entity: p, userFk: p.field.get(sc.userField)?.fk ?? 'userId' };
}

function fieldCol(model: AppModel, entityName: string, field: string | undefined, d: Diagnostics, where: string, types?: string[]): string {
  if (!field) return 'undefined';
  const e = model.entity.get(entityName);
  const f = e?.field.get(field);
  if (!e || !f) {
    d.error(where, `${entityName} has no field "${field}"`);
    return q(field);
  }
  if (types && !types.includes(f.type)) d.error(where, `${entityName}.${field} must be ${types.join(' or ')} (it is ${f.type})`);
  return q(col(f));
}

/** The stay capability's mapping (`kind: "stay"`), checked against the app's entities. */
function stayFile(model: AppModel, d: Diagnostics): string {
  const c = model.stay!;
  const W = `${c.where}#`;
  const R = model.entity.get(c.resource.entity);
  const H = model.entity.get(c.holds.entity);
  const P = c.prices ? model.entity.get(c.prices.entity) : undefined;
  if (!R) d.error(`${W}/resource/entity`, `unknown entity "${c.resource.entity}"${suggest(c.resource.entity, model.entity.keys())}`);
  if (!H) d.error(`${W}/holds/entity`, `unknown entity "${c.holds.entity}"${suggest(c.holds.entity, model.entity.keys())}`);
  if (c.prices && !P) d.error(`${W}/prices/entity`, `unknown entity "${c.prices.entity}"`);
  if (!R || !H || (c.prices && !P)) return '// stay capability could not be compiled — see app:check\nexport const STAY = undefined;\n';
  const fc = (ent: EntityModel, f: string | undefined, where: string, types?: string[]) => fieldCol(model, ent.name, f, d, `${W}/${where}`, types);
  const r = c.resource;
  for (const st of r.states ?? []) if (!R.states?.includes(st)) d.error(`${W}/resource/states`, `"${st}" is not a ${R.name} state${suggest(st, R.states ?? [])}`);
  const ints = ['int'];
  const money = ['money'];
  const res: string[] = [`entity: ${q(R.name)}`, `delegate: ${q(R.delegate)}`];
  if (r.states?.length) res.push(`states: [${r.states.map(q).join(', ')}]`);
  res.push(`price: ${fc(R, r.price, 'resource/price', money)}`);
  const opt: [keyof typeof r, string, string[]][] = [
    ['weekendPrice', 'weekendPrice', money],
    ['cleaningFee', 'cleaningFee', money],
    ['maxGuests', 'maxGuests', ints],
    ['minNights', 'minNights', ints],
    ['maxNights', 'maxNights', ints],
    ['advanceDays', 'advanceDays', ints],
    ['prepNights', 'prepNights', ints],
    ['windowMonths', 'windowMonths', ints],
    ['weeklyDiscount', 'weeklyDiscount', ints],
    ['monthlyDiscount', 'monthlyDiscount', ints],
    ['instant', 'instant', ['boolean']],
  ];
  for (const [key, out, types] of opt) if (r[key] !== undefined) res.push(`${out}: ${fc(R, r[key] as string, `resource/${key}`, types)}`);
  if (r.extraGuest) res.push(`extraGuestFee: ${fc(R, r.extraGuest.fee, 'resource/extraGuest/fee', money)}`, `guestsIncluded: ${fc(R, r.extraGuest.after, 'resource/extraGuest/after', ints)}`);
  // the holds: one row per booked or blocked night, unique per resource and date
  const hr = H.field.get(c.holds.resource);
  if (!hr || hr.type !== 'relation' || hr.target !== R.name) d.error(`${W}/holds/resource`, `${H.name}.${c.holds.resource} must be a relation to ${R.name}`);
  const hd = H.field.get(c.holds.date);
  if (!hd || hd.type !== 'date') d.error(`${W}/holds/date`, `${H.name}.${c.holds.date} must be a date field`);
  const hk = H.field.get(c.holds.kind);
  for (const v of ['NIGHT', 'BLOCKED']) if (!hk?.values?.includes(v)) d.error(`${W}/holds/kind`, `${H.name}.${c.holds.kind} must be an enum with NIGHT and BLOCKED`);
  const hb = H.field.get(c.holds.booking);
  if (!hb || hb.type !== 'relation' || !hb.optional) d.error(`${W}/holds/booking`, `${H.name}.${c.holds.booking} must be an optional relation (a blocked night has no booking)`);
  // what the owner's calendar shows on a booked run: fields of the booking itself
  const B = hb?.type === 'relation' && hb.target ? model.entity.get(hb.target) : undefined;
  const shows: string[] = [];
  if (B && (c.holds.bookingLabel || c.holds.bookingImage)) {
    shows.push(`delegate: ${q(B.delegate)}`);
    if (c.holds.bookingLabel) shows.push(`label: ${fc(B, c.holds.bookingLabel, 'holds/bookingLabel', ['string', 'text'])}`);
    if (c.holds.bookingImage) shows.push(`image: ${fc(B, c.holds.bookingImage, 'holds/bookingImage', ['string'])}`);
  }
  const unique = (H.spec.unique ?? []).some((u) => u.length === 2 && u.includes(c.holds.resource) && u.includes(c.holds.date));
  if (!unique) d.error(`${W}/holds`, `${H.name} needs "unique": [["${c.holds.resource}", "${c.holds.date}"]] — it is what makes a night bookable once`);
  const inv = R.inverses.find((i) => i.source === H.name && i.field === c.holds.resource);
  res.push(`holdsList: ${q(inv?.name ?? 'holds')}`);
  let prices = 'undefined';
  if (P && c.prices) {
    const pr = P.field.get(c.prices.resource);
    if (!pr || pr.type !== 'relation' || pr.target !== R.name) d.error(`${W}/prices/resource`, `${P.name}.${c.prices.resource} must be a relation to ${R.name}`);
    prices = `{ delegate: ${q(P.delegate)}, resourceFk: ${q(pr?.fk ?? c.prices.resource)}, date: ${fc(P, c.prices.date, 'prices/date', ['date'])}, price: ${fc(P, c.prices.price, 'prices/price', money)} }`;
  }
  const fee = (x: unknown, key: string) => (x === undefined ? '0' : compileExpr(x as never, scopeOf(model, d, `${W}/fees/${key}`, {}), `${W}/fees/${key}`).js);
  return `import type { StayConfig } from '../platform/stay';
import { S } from './${model.name}.settings';

void S;

/** Stay capability (${c.where}). */
export const STAY: StayConfig = {
  timezone: ${q(model.timezone)},
  resource: { ${res.join(', ')} },
  prices: ${prices},
  holds: { entity: ${q(H.name)}, delegate: ${q(H.delegate)}, resourceFk: ${q(hr?.fk ?? c.holds.resource)}, date: ${q(c.holds.date)}, kind: ${q(c.holds.kind)}, bookingFk: ${q(hb?.fk ?? c.holds.booking)}${shows.length ? `, booking: { ${shows.join(', ')} }` : ''} },
  fees: { guestBps: () => Number(${fee(c.fees?.guestBps, 'guestBps')}), hostBps: () => Number(${fee(c.fees?.hostBps, 'hostBps')}), taxBps: () => Number(${fee(c.fees?.taxBps, 'taxBps')}) },
};
`;
}

/** The roles whose signed-in person is a row of this entity. */
function roleOfPrincipal(model: AppModel, entity: string): string[] {
  const roles = new Set((model.scopes ?? []).filter((x) => x.principal === entity).map((x) => x.role));
  for (const r of model.registrations) if (r.principal === entity) roles.add(r.role);
  return [...roles];
}

/** The roles whose principal is the provider: they report their own position. */
function dispatchProviderRoles(model: AppModel): string[] {
  return roleOfPrincipal(model, model.dispatch!.provider.entity);
}

/** The dispatch capability's mapping (`kind: "dispatch"`), onto the columns it was checked against (../dispatch.ts). */
/** Where the conversations live, so a notification of a new message opens them: the page with a `chat` that has no `record`. */
function chatPage(model: AppModel): string | undefined {
  const has = (n: unknown): boolean => {
    if (Array.isArray(n)) return n.some(has);
    if (!n || typeof n !== 'object') return false;
    const o = n as Record<string, unknown>;
    if (o.el === 'chat' && o.record === undefined) return true;
    return Object.values(o).some(has);
  };
  const page = ((model.frontend?.pages ?? []) as { path: string; view?: unknown }[]).find((p) => !p.path.includes('[') && has(p.view));
  return page?.path;
}

/** Chat (`backend.chat`): the rules, and for each record chat a function from the record to its people's User ids. */
function chatFile(model: AppModel, d: Diagnostics): string {
  const c = model.chat!;
  const records = c.records.map((r) => {
    const e = model.entity.get(r.entity);
    if (!e) return '';
    const sc = scopeOf(model, d, r.where, { row: { ty: { k: 'row', entity: e.name }, js: 'row' } });
    const ids = r.members.map((m, i) => {
      const b = resolvePath(m, sc, `${r.where}/members/${i}`);
      if (b.ty.k === 'scalar' && b.ty.t === 'id' && b.ty.ref !== 'User') d.error(`${r.where}/members/${i}`, `"${m}" is a ${b.ty.ref} id — a member is a User (e.g. $row.customer.user)`);
      else if (b.ty.k !== 'scalar' && b.ty.k !== 'any') d.error(`${r.where}/members/${i}`, `"${m}" must lead to a User id`);
      return b.js;
    });
    return `    { entity: ${q(e.name)}, delegate: ${q(e.delegate)}, staff: ${JSON.stringify(r.staff)}, members: async (tx: Tx, row: any) => { void tx; return [${ids.join(', ')}]; } },`;
  });
  for (const r of c.records) if (!model.entity.get(r.entity)?.api.detail.length && !r.staff.length) d.warn(r.where, `${r.entity} has no detail access: only its members will see its chat`);
  if (!c.direct.length && !c.records.length) d.warn(c.where, 'nobody can start a conversation: add `direct` rules or `records`');
  const page = chatPage(model);
  return `import type { ChatConfig } from '../platform/chat';
import type { Tx } from '../platform/types';

/** Chat (${c.where}). */
export const CHAT: ChatConfig = {
  direct: ${JSON.stringify(c.direct)},
  groups: ${JSON.stringify(c.groups)},
  records: [
${records.join('\n')}
  ],
  calls: ${JSON.stringify(c.calls)},
  files: ${JSON.stringify(c.files)},
  page: ${page ? q(page) : 'undefined'},
};
`;
}

function dispatchFile(model: AppModel, d: Diagnostics): string {
  const c = model.dispatch!;
  const fk = (entity: string, field: string | undefined) => (field ? q(model.entity.get(entity)?.field.get(field)?.fk ?? field) : 'undefined');
  const delegate = (entity: string) => q(model.entity.get(entity)?.delegate ?? '');
  const flow = (entity: string) => q(model.workflows.find((w) => w.subject === entity)?.name ?? '');
  const ms = (duration: string | undefined, fallback: number, where: string): number => {
    if (duration === undefined) return fallback;
    const parsed = parseDuration(duration);
    if (parsed === undefined) {
      d.error(`${c.where}#/${where}`, `"${duration}" is not a duration (PT15S, PT2M, …)`);
      return fallback;
    }
    return parsed;
  };
  const P = model.entity.get(c.provider.entity);
  const providerRoles = dispatchProviderRoles(model);
  if (!providerRoles.length) d.error(`${c.where}#/provider/entity`, `no role has ${c.provider.entity} as its principal, so nobody could report a position (a scope or a registration)`);
  const userFk = P?.fields.find((f) => f.type === 'relation' && f.target === 'User')?.fk;
  if (P && !userFk) d.error(`${c.where}#/provider/entity`, `${P.name} needs a relation to User: it says whose browser is whose`);
  const m = c.match ?? {};
  const [radiusMinM, radiusMaxM] = m.radiusM ?? [2000, 12000];
  if (radiusMaxM < radiusMinM) d.error(`${c.where}#/match/radiusM`, 'the second radius is the widest, so it can\'t be smaller than the first');
  const R = model.entity.get(c.request.entity);
  return `import type { DispatchConfig } from '../platform/dispatch';

/** Dispatch capability (${c.where}). */
export const DISPATCH: DispatchConfig = {
  request: { entity: ${q(c.request.entity)}, delegate: ${delegate(c.request.entity)}, workflow: ${flow(c.request.entity)}, tierFk: ${fk(c.request.entity, c.request.tier)}, pickup: [${q(c.request.pickup[0])}, ${q(c.request.pickup[1])}], dropoff: [${q(c.request.dropoff[0])}, ${q(c.request.dropoff[1])}], providerFk: ${fk(c.request.entity, c.request.provider)}, searching: ${q(c.request.searching)}, since: ${q(c.request.since)}, noneFound: ${q(c.request.noneFound)}, onboard: ${JSON.stringify(c.request.onboard ?? [])} },
  provider: { entity: ${q(c.provider.entity)}, delegate: ${delegate(c.provider.entity)}, workflow: ${flow(c.provider.entity)}, userFk: ${q(userFk ?? 'userId')}, tierFk: ${fk(c.provider.entity, c.provider.tier)}, lat: ${q(c.provider.position.lat)}, lng: ${q(c.provider.position.lng)}, seenAt: ${q(c.provider.position.seenAt)}, heading: ${c.provider.position.heading ? q(c.provider.position.heading) : 'undefined'}, slotFk: ${fk(c.provider.entity, c.provider.slot)}, states: ${JSON.stringify(c.provider.states)}, label: ${JSON.stringify(P?.label ?? [])}, simulated: ${c.provider.simulated ? q(c.provider.simulated) : 'undefined'} },
  offer: { entity: ${q(c.offer.entity)}, delegate: ${delegate(c.offer.entity)}, workflow: ${flow(c.offer.entity)}, requestRelation: ${q(c.offer.request)}, providerRelation: ${q(c.offer.provider)}, requestFk: ${fk(c.offer.entity, c.offer.request)}, providerFk: ${fk(c.offer.entity, c.offer.provider)}, expiresAt: ${q(c.offer.expiresAt)}, pending: ${q(c.offer.pending)}, expire: ${q(c.offer.expire)}, copy: ${JSON.stringify(c.offer.copy ?? {})} },
  tier: { entity: ${q(c.tier.entity)}, delegate: ${delegate(c.tier.entity)}, base: ${q(c.tier.base)}, perKm: ${q(c.tier.perKm)}, perMin: ${q(c.tier.perMin)}, minimum: ${q(c.tier.minimum)}, active: ${c.tier.active ? q(c.tier.active) : 'undefined'} },
  match: { batch: ${m.batch ?? 1}, offerMs: ${ms(m.offerFor, 15_000, 'match/offerFor')}, radiusMinM: ${radiusMinM}, radiusMaxM: ${radiusMaxM}, widenEveryMs: ${ms(m.widenEvery, 20_000, 'match/widenEvery')}, staleMs: ${ms(m.staleAfter, 45_000, 'match/staleAfter')}, giveUpMs: ${ms(m.giveUpAfter, 180_000, 'match/giveUpAfter')} },
  travel: { roadFactorPct: ${c.travel?.roadFactorPct ?? 130}, speedKph: ${c.travel?.speedKph ?? 30} },
  simulate: ${c.simulate ? `{ ...${JSON.stringify(c.simulate)}, workflow: ${flow(c.offer.entity)} }` : 'undefined'},
  providerRoles: ${JSON.stringify(providerRoles)},
  requesterRoles: ${JSON.stringify(c.request.requester ? roleOfPrincipal(model, c.request.requester.entity) : [])},
  detailRoles: ${JSON.stringify(R?.api.detail ?? [])},
};
`;
}

function checkoutFile(model: AppModel, d: Diagnostics): string {
  const c = model.checkout!;
  const W = c.where;
  const roles = rolesOf(model, c.roles);
  const principal = principalFor(model, roles);
  if (!principal) d.error(`${W}#/roles`, 'checkout roles need a scope principal (e.g. CUSTOMER → Customer)');
  const V = model.entity.get(c.catalog.variant.entity);
  const productField = V?.field.get(c.catalog.variant.product);
  const P = productField?.target ? model.entity.get(productField.target) : undefined;
  const O = model.entity.get(c.order.entity);
  const L = model.entity.get(c.line.entity);
  const Pay = model.entity.get(c.payment.record.entity);
  const A = model.entity.get(c.address.entity);
  const Ship = model.entity.get(c.shipping.entity);
  const Cp = c.coupon ? model.entity.get(c.coupon.entity) : undefined;
  const Led = c.stock.ledger ? model.entity.get(c.stock.ledger.entity) : undefined;
  for (const [name, ent] of Object.entries({ variant: V, product: P, order: O, line: L, payment: Pay, address: A, shipping: Ship })) {
    if (!ent) d.error(`${W}#`, `checkout: the ${name} entity can't be resolved`);
  }
  if (!V || !P || !O || !L || !Pay || !A || !Ship || !principal) return '// checkout capability could not be compiled — see app:check\nexport const CHECKOUT = undefined;\n';
  const fc = (ent: EntityModel, f: string | undefined, where: string, types?: string[]) => fieldCol(model, ent.name, f, d, `${W}#/${where}`, types);
  for (const s of c.catalog.product.states) if (!P.states?.includes(s)) d.error(`${W}#/catalog/product/states`, `"${s}" is not a ${P.name} state`);
  const snapshot = new Out('    ');
  const snapScope = scopeOf(model, d, `${W}#/line/snapshot`, { variant: { ty: { k: 'row', entity: V.name }, js: 'variant' } });
  const snapParts = Object.entries(c.line.snapshot ?? {}).map(([k, v]) => {
    if (!L.field.has(k)) d.error(`${W}#/line/snapshot/${k}`, `${L.name} has no field "${k}"`);
    return `${k}: ${compileExpr(v, snapScope, `${W}#/line/snapshot/${k}`).js}`;
  });
  snapshot.line(`return { ${snapParts.join(', ')} };`);
  const ledgerSet = Led
    ? compileData(Led, c.stock.ledger!.set ?? {}, scopeOf(model, d, `${W}#/stock/ledger/set`, { order: { ty: { k: 'row', entity: O.name }, js: 'order' } }), `${W}#/stock/ledger/set`)
    : '{}';
  const onLine = c.stock.onLine?.length
    ? behaviour(
        'any',
        (out) =>
          compileSteps(
            c.stock.onLine!,
            scopeOf(model, d, `${W}#/stock/onLine`, {
              order: { ty: { k: 'row', entity: O.name }, js: 'a.order' },
              line: { ty: { k: 'row', entity: L.name }, js: 'a.line' },
              variant: { ty: { k: 'row', entity: V.name }, js: 'a.variant' },
              v: { ty: { k: 'adjust', entity: V.name }, js: 'a.v' },
            }),
            out,
            { model },
            `${W}#/stock/onLine`,
          ),
        ', a: { order: any; line: any; variant: any; v: { row: any; before: number; after: number } }',
      )
    : 'undefined';
  const after = c.after?.length
    ? behaviour(
        'any',
        (out) =>
          compileSteps(
            c.after!,
            scopeOf(model, d, `${W}#/after`, {
              order: { ty: { k: 'row', entity: O.name }, js: 'a.order' },
              payment: { ty: { k: 'row', entity: Pay.name }, js: 'a.payment' },
            }),
            out,
            { model },
            `${W}#/after`,
          ),
        ', a: { order: any; payment: any }',
      )
    : 'undefined';
  const pre = c.pre
    ? compilePre(c.pre, scopeOf(model, d, `${W}#/pre`, { row: { ty: { k: 'row', entity: principal.entity.name }, js: 'ctx.row' } }), `${W}#/pre`)
    : { all: [] };
  const rateBps = compileExpr(c.tax.rateBps, scopeOf(model, d, `${W}#/tax/rateBps`, {}), `${W}#/tax/rateBps`).js;
  const methods = Object.entries(c.payment.methods).map(([k, m]) => {
    const cap = m.maxTotalCents !== undefined ? compileExpr(m.maxTotalCents, scopeOf(model, d, `${W}#/payment/methods/${k}`, {}), `${W}#/payment/methods/${k}`).js : undefined;
    return `    ${k}: { label: ${q(m.label)}${cap ? `, maxTotalCents: () => Number(${cap})` : ''} },`;
  });
  const payMethodField = Pay.field.get(c.payment.record.method);
  for (const k of Object.keys(c.payment.methods)) {
    if (payMethodField?.values && !payMethodField.values.includes(k)) d.error(`${W}#/payment/methods/${k}`, `"${k}" is not a ${Pay.name}.${c.payment.record.method} value`);
    const om = O.field.get(c.order.paymentMethod);
    if (om?.values && !om.values.includes(k)) d.error(`${W}#/payment/methods/${k}`, `"${k}" is not a ${O.name}.${c.order.paymentMethod} value`);
  }
  const snap = Object.entries(c.order.addressSnapshot).map(([of, af]) => {
    if (!O.field.has(of)) d.error(`${W}#/order/addressSnapshot/${of}`, `${O.name} has no field "${of}"`);
    if (!A.field.has(af)) d.error(`${W}#/order/addressSnapshot/${of}`, `${A.name} has no field "${af}"`);
    return `${of}: ${q(af)}`;
  });
  const cp = c.coupon;
  const couponCfg =
    cp && Cp
      ? `{
    delegate: ${q(Cp.delegate)},
    code: ${fc(Cp, cp.code, 'coupon/code', ['string'])},
    active: ${fc(Cp, cp.active, 'coupon/active', ['boolean'])},
    kind: ${fc(Cp, cp.kind, 'coupon/kind', ['enum'])},
    percentValue: ${q(cp.percent.value)},
    percentField: ${fc(Cp, cp.percent.field, 'coupon/percent/field', ['int'])},
    fixedValue: ${q(cp.fixed.value)},
    fixedField: ${fc(Cp, cp.fixed.field, 'coupon/fixed/field', ['money', 'int'])},
    minSubtotal: ${fc(Cp, cp.minSubtotal, 'coupon/minSubtotal', ['money', 'int'])},
    startsAt: ${fc(Cp, cp.startsAt, 'coupon/startsAt', ['datetime', 'date'])},
    endsAt: ${fc(Cp, cp.endsAt, 'coupon/endsAt', ['datetime', 'date'])},
    maxUses: ${fc(Cp, cp.maxUses, 'coupon/maxUses', ['int'])},
    usedCount: ${fc(Cp, cp.usedCount, 'coupon/usedCount', ['int'])},
    maxUsesPerCustomer: ${fc(Cp, cp.maxUsesPerCustomer, 'coupon/maxUsesPerCustomer', ['int'])},
    activeOrderStates: ${arr(cp.activeOrderStates)},
    orderCouponFk: ${fc(O, c.order.coupon, 'order/coupon', ['relation'])},
  }`
      : 'undefined';
  return `import type { StepCtx } from '../platform/types';
import type { CheckoutConfig } from '../platform/checkout';
import { S } from './${model.name}.settings';

void S;

/** Checkout capability (${c.where}). */
export const CHECKOUT: CheckoutConfig = {
  roles: ${arr(roles)},
  principal: { entity: ${q(principal.entity.name)}, delegate: ${q(principal.entity.delegate)}, userFk: ${q(principal.userFk)} },
  pre: ${pre.all.length ? behaviour(principal.entity.name === 'any' ? 'any' : 'any', (out) => pre.all.forEach((s) => out.line(s))) : 'undefined'},
  variant: {
    entity: ${q(V.name)},
    delegate: ${q(V.delegate)},
    productRel: ${q(c.catalog.variant.product)},
    productFk: ${fc(V, c.catalog.variant.product, 'catalog/variant/product', ['relation'])},
    price: ${fc(V, c.catalog.variant.price, 'catalog/variant/price', ['money'])},
    stock: ${fc(V, c.catalog.variant.stock, 'catalog/variant/stock', ['int'])},
    active: ${fc(V, c.catalog.variant.active, 'catalog/variant/active', ['boolean'])},
    sku: ${fc(V, c.catalog.variant.sku, 'catalog/variant/sku', ['string'])},
    label: ${fc(V, c.catalog.variant.label, 'catalog/variant/label', ['string'])},
    image: ${fc(V, c.catalog.variant.image, 'catalog/variant/image', ['string'])},
  },
  product: { delegate: ${q(P.delegate)}, title: ${fc(P, c.catalog.product.title, 'catalog/product/title', ['string'])}, states: ${arr(c.catalog.product.states)}, image: ${fc(P, c.catalog.product.image, 'catalog/product/image', ['string'])} },
  limits: { maxLines: ${c.limits.maxLines}, maxQuantityPerLine: ${c.limits.maxQuantityPerLine} },
  address: { delegate: ${q(A.delegate)}, ownerFk: ${fc(A, c.address.owner, 'address/owner', ['relation'])} },
  shipping: { delegate: ${q(Ship.delegate)}, price: ${fc(Ship, c.shipping.price, 'shipping/price', ['money'])}, freeOver: ${fc(Ship, c.shipping.freeOver, 'shipping/freeOver', ['money'])}, active: ${fc(Ship, c.shipping.active, 'shipping/active', ['boolean'])} },
  coupon: ${couponCfg},
  tax: { rateBps: () => Number(${rateBps}), base: ${q(c.tax.base)} },
  payment: {
    methods: {
${methods.join('\n')}
    },
    entity: ${q(Pay.name)},
    delegate: ${q(Pay.delegate)},
    orderFk: ${fc(Pay, c.payment.record.order, 'payment/record/order', ['relation'])},
    customerFk: ${fc(Pay, c.payment.record.customer, 'payment/record/customer', ['relation'])},
    method: ${fc(Pay, c.payment.record.method, 'payment/record/method', ['enum'])},
    amount: ${fc(Pay, c.payment.record.amount, 'payment/record/amount', ['money'])},
  },
  order: {
    entity: ${q(O.name)},
    delegate: ${q(O.delegate)},
    customerFk: ${fc(O, c.order.customer, 'order/customer', ['relation'])},
    placedAt: ${fc(O, c.order.placedAt, 'order/placedAt', ['datetime'])},
    idempotencyKey: ${fc(O, c.order.idempotencyKey, 'order/idempotencyKey', ['string'])},
    shippingMethodFk: ${fc(O, c.order.shippingMethod, 'order/shippingMethod', ['relation'])},
    couponFk: ${fc(O, c.order.coupon, 'order/coupon', ['relation'])},
    couponCode: ${fc(O, c.order.couponCode, 'order/couponCode', ['string'])},
    paymentMethod: ${fc(O, c.order.paymentMethod, 'order/paymentMethod', ['enum'])},
    note: ${fc(O, c.order.note, 'order/note', ['text', 'string'])},
    totals: {
      subtotal: ${fc(O, c.order.totals.subtotal, 'order/totals/subtotal', ['money'])},
      discount: ${fc(O, c.order.totals.discount, 'order/totals/discount', ['money'])},
      shipping: ${fc(O, c.order.totals.shipping, 'order/totals/shipping', ['money'])},
      tax: ${fc(O, c.order.totals.tax, 'order/totals/tax', ['money'])},
      total: ${fc(O, c.order.totals.total, 'order/totals/total', ['money'])},
    },
    counts: ${c.order.counts ? `{ lines: ${fc(O, c.order.counts.lines, 'order/counts/lines', ['int'])}, units: ${fc(O, c.order.counts.units, 'order/counts/units', ['int'])} }` : 'undefined'},
    addressSnapshot: { ${snap.join(', ')} },
  },
  line: {
    entity: ${q(L.name)},
    delegate: ${q(L.delegate)},
    orderFk: ${fc(L, c.line.order, 'line/order', ['relation'])},
    variantFk: ${fc(L, c.line.variant, 'line/variant', ['relation'])},
    quantity: ${fc(L, c.line.quantity, 'line/quantity', ['int'])},
    unitPrice: ${fc(L, c.line.unitPrice, 'line/unitPrice', ['money'])},
    lineTotal: ${fc(L, c.line.lineTotal, 'line/lineTotal', ['money'])},
    snapshot: async (ctx: StepCtx, variant: any): Promise<Record<string, unknown>> => {
    const { tx, rt } = ctx;
    void tx;
    void rt;
${snapshot.text()}
  },
  },
  ledger: ${
    Led
      ? `{
    entity: ${q(Led.name)},
    delegate: ${q(Led.delegate)},
    variantFk: ${fc(Led, c.stock.ledger!.variant, 'stock/ledger/variant', ['relation'])},
    quantity: ${fc(Led, c.stock.ledger!.quantity, 'stock/ledger/quantity', ['int'])},
    balanceAfter: ${fc(Led, c.stock.ledger!.balanceAfter, 'stock/ledger/balanceAfter', ['int'])},
    set: async (ctx: StepCtx, order: any): Promise<Record<string, unknown>> => {
      const { tx, rt } = ctx;
      void tx;
      void rt;
      return ${ledgerSet};
    },
  }`
      : 'undefined'
  },
  onLine: ${onLine},
  after: ${after},
};
`;
}

function registrationFile(model: AppModel, r: NonNullable<AppModel['registration']>, d: Diagnostics): string {
  const W = r.where;
  const p = model.entity.get(r.principal);
  if (!p) {
    d.error(`${W}#/principal`, `unknown entity "${r.principal}"`);
    return 'export const REGISTRATION = undefined;\n';
  }
  if (!model.role.has(r.role)) d.error(`${W}#/role`, `unknown role "${r.role}"`);
  const uf = p.field.get(r.userField);
  if (!uf?.external) d.error(`${W}#/userField`, `${p.name}.${r.userField} must be a relation to User`);
  const ef = p.field.get(r.email);
  if (!ef || ef.type !== 'string' || !ef.unique) d.error(`${W}#/email`, `${p.name}.${r.email} must be a unique string field`);
  const schemaParts = [`  email: z.string().trim().email('Enter a valid email').max(191),`, `  password: z.string().min(${r.password.minLength}, 'Use at least ${r.password.minLength} characters').max(72),`];
  const fields: string[] = [];
  for (const [name, spec] of Object.entries(r.fields)) {
    const f = p.field.get(name);
    if (!f) {
      d.error(`${W}#/fields/${name}`, `${p.name} has no field "${name}"`);
      continue;
    }
    let z = zodField(f, !spec.required);
    // a length limit for plain text (an email, a phone or a web address checks its own form and length)
    if (spec.max && (z.startsWith('zf.string(') || z.startsWith('zf.text('))) z = z.replace('({ ', `({ max: ${spec.max}, `);
    schemaParts.push(`  ${name}: ${z},`);
    // a relation field is written through its key, and checked to exist (S14)
    const rel = f.type === 'relation' && !f.external ? model.entity.get(f.target!) : undefined;
    const relBits = rel ? `, fk: ${q(f.fk!)}, target: ${q(rel.delegate)}, label: ${q(rel.name)}` : '';
    fields.push(`{ name: ${q(name)}${spec.user ? `, user: ${q(spec.user)}` : ''}${relBits} }`);
  }
  const after = r.after?.length
    ? behaviour(
        'any',
        (out) =>
          compileSteps(
            r.after!,
            scopeOf(model, d, `${W}#/after`, {
              user: { ty: { k: 'user' }, js: 'a.user' },
              principal: { ty: { k: 'row', entity: p.name }, js: 'a.principal' },
            }),
            out,
            { model },
            `${W}#/after`,
          ),
        ', a: { user: any; principal: any }',
      )
    : 'undefined';
  return `import { z } from 'zod';
import type { RegistrationConfig } from '../platform/registration';
import type { StepCtx } from '../platform/types';
import { zf } from '../platform/zod';
import { S } from './${model.name}.settings';

void zf;
void S;

/** Registration capability (${W}). */
export const REGISTRATION: RegistrationConfig = {
  role: ${q(r.role)},
  principal: { entity: ${q(p.name)}, delegate: ${q(p.delegate)}, userFk: ${q(uf?.fk ?? 'userId')} },
  emailField: ${q(r.email)},
  fields: [${fields.join(', ')}],
  schema: z.object({
${schemaParts.join('\n')}
  }),
  after: ${after},
};
`;
}

// ── registry, controllers, module ─────────────────────────────────────────────

/** T1: the schedules (`<app>.schedules.ts`): each timetable and its compiled steps, run as the system. */
function schedulesFile(model: AppModel, d: Diagnostics): string | undefined {
  if (!model.schedules.length) return undefined;
  const entries = model.schedules.map((s) => {
    const out = new Out('      ');
    compileSteps(s.steps, scopeOf(model, d, `${s.where}#/steps`, {}), out, { model, subject: undefined, workflow: undefined }, `${s.where}#/steps`);
    const e = s.every;
    return `  {
    name: ${q(s.name)},
    text: ${q(e.text)},
    every: { minute: ${JSON.stringify(e.minute)}, hour: ${JSON.stringify(e.hour)}, dom: ${JSON.stringify(e.dom)}, month: ${JSON.stringify(e.month)}, dow: ${JSON.stringify(e.dow)} },
    run: async (ctx: StepCtx): Promise<void> => {
      const { tx, rt } = ctx;
      void tx;
      void rt;
${out.text()}
    },
  },`;
  });
  return `import type { ScheduleDef } from '../platform/types';
import type { StepCtx } from '../platform/types';
import { S } from './${model.name}.settings';

void S;

/** What the app runs by itself on a timetable, in its time zone (${model.timezone}). */
export const SCHEDULES: ScheduleDef[] = [
${entries.join('\n')}
];
`;
}

/** P2: the background jobs (`<app>.jobs.ts`): which rows each walks, and one row's work. */
function jobsFile(model: AppModel, d: Diagnostics): string | undefined {
  if (!model.jobs.size) return undefined;
  const entries = [...model.jobs.values()].map((j) => {
    const e = model.entity.get(j.each.entity);
    if (!e) return '';
    const input = Object.keys(j.input).length ? { input: { ty: { k: 'input' as const, fields: j.input as never }, js: 'ctx.input' } } : {};
    const whereJs = j.each.where ? compileWhere(j.each.where, e, scopeOf(model, d, `${j.where}#/each/where`, input), `${j.where}#/each/where`) : '{}';
    const out = new Out('      ');
    const row = { ty: { k: 'row' as const, entity: e.name }, js: 'ctx.row' };
    compileSteps(j.do, scopeOf(model, d, `${j.where}#/do`, { ...input, row, [j.as]: row }), out, { model, subject: e, workflow: e.workflow }, `${j.where}#/do`);
    return `  ${q(j.name)}: {
    label: ${q(j.label)},
    roles: ${arr(j.roles)},
    entity: ${q(e.name)},
    batch: ${j.batch},
    input: ${Object.keys(j.input).length ? zodObjectForInputs(j.input, model) : 'undefined'},
    where: async (ctx: StepCtx): Promise<Record<string, unknown>> => {
      const { tx, rt } = ctx;
      void tx;
      void rt;
      return ${whereJs};
    },
    run: async (ctx: StepCtx<${e.name}>): Promise<void> => {
      const { tx, rt } = ctx;
      void tx;
      void rt;
${out.text()}
    },
  },`;
  });
  return `import type { ${[...new Set([...model.jobs.values()].map((j) => j.each.entity))].join(', ')} } from '../prisma/client';
import { z } from 'zod';
import type { JobDef } from '../platform/types';
import type { StepCtx } from '../platform/types';
import { zf } from '../platform/zod';
import { S } from './${model.name}.settings';

void S;
void z;
void zf;

/** The app's background jobs: queued by an \`enqueue\` step or POST /jobs/<name>, run a batch at a time. */
export const JOBS: Record<string, JobDef> = {
${entries.join('\n')}
};
`;
}

/** L16: the reads the spec declares, each a query over one entity (`<app>.reads.ts`). */
function readsFile(model: AppModel, d: Diagnostics): string | undefined {
  const declared = [...model.reads.values()].filter((r) => r.spec);
  if (!declared.length) return undefined;
  const INPUT_TY: Record<string, string> = { int: 'int', string: 'string', date: 'date', datetime: 'datetime', boolean: 'boolean' };
  const entries = declared.map((r) => {
    const s = r.spec!;
    const e = r.rows;
    const inputs = Object.fromEntries(Object.entries(r.input).map(([k, v]) => [k, { type: INPUT_TY[v.type], required: v.required }]));
    const scope = scopeOf(model, d, `${s.where_}/where`, { input: { ty: { k: 'input', fields: inputs as never }, js: 'ctx.input' } });
    const where = s.where ? `async (ctx: StepCtx): Promise<Record<string, unknown>> => {\n      const { tx, rt } = ctx;\n      void tx;\n      void rt;\n      return ${compileWhere(s.where, e, scope, `${s.where_}/where`)};\n    }` : 'undefined';
    return `  ${q(r.name)}: {
    public: ${r.public},
    roles: ${arr(r.roles)},
    required: ${arr(Object.entries(r.input).filter(([, v]) => v.required).map(([k]) => k))},
    entity: {
      name: ${q(e.name)},
      input: ${JSON.stringify(Object.fromEntries(Object.entries(r.input).map(([k, v]) => [k, v.type])))},
      where: ${where},
      orderBy: ${JSON.stringify(s.orderBy.map(([f, dir]) => ({ [f]: dir })))},
      limit: ${s.limit},
    },
  },`;
  });
  return `import type { ReadDef } from '../platform/reads';
import type { StepCtx } from '../platform/types';
import { S } from './${model.name}.settings';

void S;

/** The reads the spec declares (backend.reads): GET /${model.name}/reads/<name>. */
export const READS: Record<string, ReadDef> = {
${entries.join('\n')}
};
`;
}

function registryFile(model: AppModel, d: Diagnostics): string {
  const A = pascal(model.name);
  const hasReads = [...model.reads.values()].some((r) => r.spec);
  // P11: named reports, their condition compiled once
  const reports = [...model.reports.values()].map((r) => {
    const e = model.entity.get(r.entity);
    const where = r.where && e ? JSON.stringify(staticWhere(r.where, e, model, d, `${r.where_}/where`)) : undefined;
    return `    this.registry.reports.set(${q(r.name)}, { entity: ${q(r.entity)}, label: ${q(r.label)}, roles: ${arr(r.roles)}, measures: ${arr(r.measures)}${r.by ? `, by: ${q(r.by)}` : ''}${r.period ? `, period: ${q(r.period)}` : ''}${where ? `, where: ${where}` : ''} });`;
  });
  const wfImports = model.workflows.map((w) => `import { ${w.name}Workflow } from './workflows/${kebab(w.name)}';`);
  const procImports = model.procedures.map((p) => `import { ${p.name}Procedure } from './procedures/${p.kebab}';`);
  const principals = (model.scopes ?? []).map((s) => {
    const p = model.entity.get(s.principal)!;
    return `    this.registry.principals.set(${q(s.role)}, { delegate: ${q(p.delegate)}, userFk: ${q(p.field.get(s.userField)?.fk ?? 'userId')}, entity: ${q(p.name)} });`;
  });
  return `import { Injectable, OnModuleInit } from '@nestjs/common';
import { AppRegistry } from '../platform/registry';
import { ENTITY_METAS } from './${model.name}.meta';${model.schedules.length ? `\nimport { SCHEDULES } from './${model.name}.schedules';` : ''}${model.jobs.size ? `\nimport { JOBS } from './${model.name}.jobs';` : ''}
import { ${[...model.settings.values()].some((s) => s.editable) ? 'EDITABLE_SETTINGS, ' : ''}S } from './${model.name}.settings';${hasReads ? `\nimport { READS } from './${model.name}.reads';` : ''}
${model.checkout ? `import { CHECKOUT } from './${model.name}.checkout';` : ''}${model.stay ? `\nimport { STAY } from './${model.name}.stay';` : ''}${model.dispatch ? `\nimport { DISPATCH } from './${model.name}.dispatch';` : ''}${model.chat ? `\nimport { CHAT } from './${model.name}.chat';` : ''}${[...new Set([...model.functions.values()].map((f) => f.file))].map((f) => `\nimport * as code_${f} from './code/${f}';`).join('')}
${model.registration ? `import { REGISTRATION } from './${model.name}.registration';` : ''}
${extraRegistrations(model)
  .map((r) => `import { REGISTRATION as ${registrationConst(r.name)} } from './${model.name}.registration.${kebab(r.name)}';`)
  .join('\n')}${extraRegistrations(model).length ? '\n' : ''}${wfImports.join('\n')}
${procImports.join('\n')}

/** Declares this app to the platform runtime. */
@Injectable()
export class ${A}Registry implements OnModuleInit {
  constructor(private registry: AppRegistry) {}

  onModuleInit(): void {
    this.registry.currency = ${q(model.currency)};
    this.registry.locale = ${q(model.locale)};
    this.registry.timezone = ${q(model.timezone)};${model.auth ? `\n    this.registry.auth = ${JSON.stringify({ appName: model.title, ...model.auth, roleLabels: Object.fromEntries(model.roles.map((r) => [r.name, r.label])) })};` : ''}${model.tenancy ? `\n    this.registry.tenancy = ${JSON.stringify({ entity: model.tenancy.entity, delegate: model.entity.get(model.tenancy.entity)?.delegate, nameField: model.tenancy.nameField, roles: model.tenancy.roles.map((r) => r.name), roleLabels: Object.fromEntries(model.tenancy.roles.map((r) => [r.name, r.label])), manage: model.tenancy.manage, create: model.tenancy.create, tenantEntities: model.tenancy.tenantEntities, ...(model.tenancy.plans ? { plans: model.tenancy.plans } : {}), customRoles: model.tenancy.customRoles, signUp: model.tenancy.signUp })};` : ''}
    this.registry.settings = S;${model.schedules.length ? '\n    this.registry.schedules = SCHEDULES;' : ''}${model.jobs.size ? '\n    for (const [name, job] of Object.entries(JOBS)) this.registry.jobs.set(name, job);' : ''}${[...model.settings.values()].some((s) => s.editable) ? '\n    this.registry.editableSettings = EDITABLE_SETTINGS;' : ''}${hasReads ? '\n    for (const [name, read] of Object.entries(READS)) this.registry.reads.set(name, read);' : ''}
    for (const meta of ENTITY_METAS) this.registry.entities.set(meta.name, meta);
${model.workflows.map((w) => `    this.registry.workflows.set(${q(w.name)}, ${w.name}Workflow);`).join('\n')}
${model.procedures.map((p) => `    this.registry.procedures.set(${q(p.name)}, ${p.name}Procedure);`).join('\n')}
${principals.join('\n')}${reports.length ? `\n${reports.join('\n')}` : ''}
${model.checkout ? '    this.registry.checkout = CHECKOUT;' : ''}${model.stay ? '\n    this.registry.stay = STAY;' : ''}${model.dispatch ? '\n    this.registry.dispatch = DISPATCH;' : ''}${model.chat ? '\n    this.registry.chat = CHAT;' : ''}${[...model.functions].map(([n, f]) => `\n    this.registry.functions.set(${q(n)}, code_${f.file}.${n} as (...a: never[]) => unknown);`).join('')}
${model.registration ? '    this.registry.registration = REGISTRATION;' : ''}
${
  model.registrations.length > 1
    ? model.registrations
        .map((r, i) => `    this.registry.registrations.set(${q(kebab(r.name))}, ${i === 0 ? 'REGISTRATION' : registrationConst(r.name)});`)
        .join('\n') + '\n'
    : ''
}  }
}
`;
}

/** Registrations after the default, each emitted to its own file and routed by name. */
const extraRegistrations = (model: AppModel) => model.registrations.slice(1);
const registrationConst = (name: string) => `REGISTRATION_${name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}`;

/**
 * The roles guard on a route. A workspace role (A1) is a request's only once it is in its workspace, after the guards
 * have run: such a route is checked by the runtime instead (CrudService, the workflow and procedure engines).
 */
const rolesDecorator = (roles: string[], model?: AppModel) =>
  model?.tenancy && roles.some((r) => model.tenancy!.roles.some((x) => x.name === r)) ? '// workspace roles: checked once the request is in its workspace' : `@Roles(${roles.map(q).join(', ')})`;

function entityController(model: AppModel, e: EntityModel): string | undefined {
  const rowProcs = model.procedures.filter((p) => p.subject === e.name);
  const hasActions = !!e.workflow || rowProcs.length > 0;
  const ops = e.api;
  if (e.expose === 'none' && !hasActions) return undefined;
  const C = `${e.name}Controller`;
  const m = `${e.name}Meta`;
  const methods: string[] = [];
  if (ops.list.length) {
    methods.push(`  ${rolesDecorator(ops.list, model)}
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: Record<string, string>) {
    return this.crud.list(${m}, user, query);
  }

  ${rolesDecorator(ops.list, model)}
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() query: Record<string, string>) {
    return this.crud.summary(${m}, user, query);
  }

  ${rolesDecorator(ops.list, model)}
  @Get('aggregate')
  aggregate(@CurrentUser() user: AuthUser, @Query() query: Record<string, string>) {
    return this.crud.aggregate(${m}, user, query);
  }`);
  }
  const opt = optionsRoles(model, e);
  if (opt.length) {
    methods.push(`  ${rolesDecorator(opt, model)}
  @Get('options')
  options(@CurrentUser() user: AuthUser, @Query() query: Record<string, string>) {
    return this.crud.options(${m}, user, query);
  }`);
  }
  if (ops.detail.length) {
    methods.push(`  ${rolesDecorator(ops.detail, model)}
  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crud.detail(${m}, user, id);
  }`);
  }
  if (ops.create.length) {
    methods.push(`  ${rolesDecorator(ops.create, model)}
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.crud.create(${m}, user, body);
  }`);
  }
  if (ops.update.length) {
    methods.push(`  ${rolesDecorator(ops.update, model)}
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.crud.update(${m}, user, id, body);
  }`);
  }
  if (ops.delete.length) {
    methods.push(`  ${rolesDecorator(ops.delete, model)}
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crud.remove(${m}, user, id);
  }`);
  }
  if (e.ui.rank) {
    // a board's drop: whoever may change the record or move it along its flow (the service checks which)
    const movers = [...new Set([...ops.update, ...(model.workflows.find((w) => w.subject === e.name)?.transitions.filter((t) => t.http).flatMap((t) => t.roles) ?? [])])];
    if (movers.length) {
      methods.push(`  ${rolesDecorator(movers, model)}
  @Post(':id/move')
  @HttpCode(200)
  move(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.crud.move(${m}, user, id, body);
  }`);
    }
  }
  if (e.workflow) {
    methods.push(`  @Post(':id/transition/:action')
  @HttpCode(200)
  transition(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('action') action: string, @Body() body: { note?: string; fields?: unknown; input?: unknown }) {
    return this.workflows.http(${q(e.name)}, id, action, user, body ?? {});
  }

  @Get(':id/history')
  history(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.workflows.history(${q(e.name)}, id, user);
  }`);
  }
  if (hasActions) {
    methods.push(`  @Get(':id/actions')
  actions(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.workflows.available(${q(e.name)}, id, user);
  }`);
  }
  if (rowProcs.length) {
    methods.push(`  @Post(':id/actions/:name')
  @HttpCode(200)
  run(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('name') name: string, @Body() body: unknown, @Headers('idempotency-key') key?: string) {
    return this.procedures.run(PROCEDURE_BY_KEBAB[name] ?? name, ${q(e.name)}, id, user, body, { key });
  }`);
  }
  return `import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CrudService } from '../../platform/crud';
import { ProcedureEngine } from '../../platform/procedures';
import { WorkflowEngine } from '../../platform/workflow';
import { ${m} } from '../${model.name}.meta';
import { PROCEDURE_BY_KEBAB } from '../${model.name}.routes';

void Body;
void Delete;
void HttpCode;
void Patch;
void Post;
void Query;
void Roles;
void PROCEDURE_BY_KEBAB;

@Controller(${q(`${model.name}/${e.path}`)})
export class ${C} {
  constructor(
    private crud: CrudService,
    private workflows: WorkflowEngine,
    private procedures: ProcedureEngine,
  ) {}

${methods.join('\n\n')}
}
`;
}

function shopController(model: AppModel): string {
  const pubs = model.entities.filter((e) => e.ui.public.length);
  const methods = pubs.map(
    (e) => `  @Public()
  @Get(${q(e.path)})
  list${e.plural}(@Query() query: Record<string, string>) {
    return this.crud.publicList(${e.name}Meta, query);
  }

  @Public()
  @Get(${q(`${e.path}/:key`)})
  get${e.name}(@Param('key') key: string) {
    return this.crud.publicDetail(${e.name}Meta, key);
  }`,
  );
  return `import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { CrudService } from '../../platform/crud';
import { ${pubs.map((e) => `${e.name}Meta`).join(', ')} } from '../${model.name}.meta';

/** Anonymous storefront reads — \`ui.public\` fields only, rows matching \`publicWhere\`. */
@Controller(${q(`${model.name}/shop`)})
export class ${pascal(model.name)}ShopController {
  constructor(private crud: CrudService) {}

${methods.join('\n\n')}
}
`;
}

function appController(model: AppModel): string {
  const A = pascal(model.name);
  const principal = (model.scopes ?? [])[0];
  const pe = principal ? model.entity.get(principal.principal) : undefined;
  // with several scoped roles, each principal gets its own `me/<principal>`, answering only its own role
  // two roles may share one profile entity (S15): one `me/<entity>` route serves both
  const principals = [...new Map((model.scopes ?? []).map((s) => model.entity.get(s.principal)).filter((e): e is EntityModel => !!e).map((e) => [e.name, e] as const)).values()];
  // a page that reads the signed-in user's own record of a one-per-user entity (not a role's scope) needs its route too
  const scoped = new Set(principals.map((e) => e.name));
  const owned = [...new Set((model.frontend?.pages ?? []).flatMap((p) => Object.values(p.load ?? {}).flatMap((l) => ('principal' in l ? [l.principal] : []))))]
    .map((n) => model.entity.get(n))
    .filter((e): e is EntityModel => !!e && !scoped.has(e.name) && !!ownRecordKey(e));
  const collection = model.procedures.filter((p) => !p.subject);
  return `import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Param, Post${model.stay || model.reads.size || model.reports.size ? ', Query' : ''}, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { CheckoutEngine } from '../../platform/checkout';${clockRoute(model) ? "\nimport { Clock } from '../../platform/clock';" : ''}${model.reports.size ? "\nimport { CrudService } from '../../platform/crud';" : ''}${model.stay ? "\nimport { StayEngine } from '../../platform/stay';" : ''}${model.dispatch ? "\nimport { DispatchEngine } from '../../platform/dispatch';" : ''}${model.reads.size ? "\nimport { ReadsService } from '../../platform/reads';" : ''}
import { ProcedureEngine } from '../../platform/procedures';
import { RegistrationService } from '../../platform/registration';
import { ScopeService } from '../../platform/scope';
import type { Tx } from '../../platform/types';
import type { Role } from '../../prisma/client';
import { PUBLIC_SETTINGS } from '../${model.name}.settings';
import { PROCEDURE_BY_KEBAB } from '../${model.name}.routes';

void Res;
void Public;

@Controller(${q(model.name)})
export class ${A}AppController {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private procedures: ProcedureEngine,
    private checkout: CheckoutEngine,${model.reports.size ? '\n    private crud: CrudService,' : ''}${model.stay ? '\n    private stay: StayEngine,' : ''}${model.dispatch ? '\n    private dispatch: DispatchEngine,' : ''}${clockRoute(model) ? '\n    private clock: Clock,' : ''}${model.reads.size ? '\n    private reads: ReadsService,' : ''}
    private registration: RegistrationService,
    private scope: ScopeService,
  ) {}

  @Public()
  @Get('settings')
  settings() {
    return PUBLIC_SETTINGS;
  }
${
  model.frontend?.auth?.auto
    ? `
  /** No sign-in: the app opens signed in as its one person (frontend.auth.auto). */
  @Public()
  @Post('auto-sign-in')
  @HttpCode(200)
  autoSignIn(@Res({ passthrough: true }) res: Response) {
    return this.registration.autoSignIn(${q(model.frontend?.auth?.auto)}, res, this.config.get<string>('COOKIE_SECURE') === 'true');
  }
`
    : ''
}
  /** The staff accounts (roles marked staff in the manifest), for the admin's staff list. */
  @Roles('ADMIN')
  @Get('staff')
  staff() {
    return this.prisma.user.findMany({
      where: { role: { in: ${JSON.stringify(model.roles.filter((r) => r.staff).map((r) => r.name))} as Role[] } },
      select: { id: true, email: true, firstName: true, lastName: true, role: true, isActive: true, createdAt: true },
      orderBy: [{ role: 'asc' }, { firstName: 'asc' }],
    });
  }
${
  collection.length
    ? `
  @Post('actions/:name')
  @HttpCode(200)
  run(@CurrentUser() user: AuthUser, @Param('name') name: string, @Body() body: unknown, @Headers('idempotency-key') key?: string) {
    return this.procedures.run(PROCEDURE_BY_KEBAB[name] ?? name, null, null, user, body, { key });
  }
`
    : ''
}${
    model.checkout
      ? `
  @Post('checkout/quote')
  @HttpCode(200)
  quote(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.checkout.quote(user, body);
  }

  @Post('checkout/place')
  @HttpCode(201)
  place(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.checkout.place(user, body);
  }
`
      : ''
  }${
    model.stay
      ? `
  /** A stay's price and whether it can be booked (\`ok: false\` carries the reason). */
  @Public()
  @Post('stay/quote')
  @HttpCode(200)
  stayQuote(@Body() body: Record<string, unknown>) {
    return this.stay.quote(this.prisma as unknown as Tx, { listing: body?.listing, checkIn: body?.checkIn, checkOut: body?.checkOut, guests: body?.guests });
  }

  /** Each day's price and whether its night is free (public listings only). */
  @Public()
  @Get('stay/availability')
  stayAvailability(@Query() q: Record<string, string | undefined>) {
    return this.stay.availability(q);
  }

  /** The owner's calendar: what holds each night (a booking or a block). Scoped like the listing itself. */
  @Roles(${stayCalendarRoles(model).map(q).join(', ')})
  @Get('stay/calendar')
  stayCalendar(@CurrentUser() user: AuthUser, @Query() q: Record<string, string | undefined>) {
    return this.stay.calendar(user, q);
  }
`
      : ''
  }${
    model.reports.size
      ? `
  /** P11: a named report: totals over the rows the reader may see (the report says who may read it). */
  ${rolesDecorator([...new Set([...model.reports.values()].flatMap((r) => r.roles))], model)}
  @Get('reports/:name')
  report(@Param('name') name: string, @CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    return this.crud.report(name, user, q);
  }
`
      : ''
  }${
    model.reads.size
      ? `
  /** Rows the server works out for this moment (a public route: a read checks who may run it). */
  @Public()
  @Get('reads/:name')
  read(@Param('name') name: string, @CurrentUser() user: AuthUser | undefined, @Query() q: Record<string, string | undefined>) {
    return this.reads.run(name, user, q);
  }
`
      : ''
  }${
    clockRoute(model)
      ? `
  /** The server's clock: a timer on a device runs on this, not on the device's own clock. */
  @Public()
  @Get('time')
  time() {
    return { now: this.clock.now().toISOString() };
  }
`
      : ''
  }${
    model.dispatch
      ? `
  /** The server's clock: a deadline on a device counts down from this, not from the device's own clock. */
  @Public()
  @Get('time')
  time() {
    return { now: this.dispatch.now().toISOString() };
  }

  /** Where this provider is now, from their own browser. */
  @Roles(${dispatchProviderRoles(model).map(q).join(', ')})
  @Post('dispatch/position')
  @HttpCode(200)
  dispatchPosition(@CurrentUser() user: AuthUser, @Body() body: { lat?: unknown; lng?: unknown; heading?: unknown }) {
    return this.dispatch.position(user, body);
  }
`
      : ''
  }${
    model.registration
      ? `
  @Public()
  @Post('account/register')
  @HttpCode(201)
  register(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.registration.register(body, res, this.config.get<string>('COOKIE_SECURE') === 'true');
  }
`
      : ''
  }${
    model.registrations.length > 1
      ? `
  /** One of the app's registrations by name (${model.registrations.map((r) => kebab(r.name)).join(', ')}). */
  @Public()
  @Post('account/register/:name')
  @HttpCode(201)
  registerAs(@Param('name') name: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.registration.register(body, res, this.config.get<string>('COOKIE_SECURE') === 'true', name);
  }
`
      : ''
  }${
    principals.length > 1
      ? principals
          .map(
            (e) => `
  /** The signed-in user's own ${e.name} profile (404 for any other role). */
  @Get(${q(`me/${kebab(e.name)}`)})
  async me${e.name}(@CurrentUser() user: AuthUser) {
    const row = await this.scope.principalRow(this.prisma as unknown as Tx, user, ${q(e.name)});
    if (!row) throw new NotFoundException({ message: 'No ${e.name.toLowerCase()} profile for this account', statusCode: 404 });
    return row;
  }
`,
          )
          .join('')
      : pe
      ? `
  /** The signed-in user's own ${pe.name} profile. */
  @Get(${q(`me/${kebab(pe.name)}`)})
  async me(@CurrentUser() user: AuthUser) {
    const row = await this.scope.principalRow(this.prisma as unknown as Tx, user);
    if (!row) throw new NotFoundException({ message: 'No ${pe.name.toLowerCase()} profile for this account', statusCode: 404 });
    return row;
  }
`
      : ''
  }${owned
    .map(
      (e) => `
  /** The signed-in user's own ${e.name} (one per user). */
  @Get(${q(`me/${kebab(e.name)}`)})
  async own${e.name}(@CurrentUser() user: AuthUser) {
    const row = await this.prisma.${e.delegate}.findFirst({ where: { ${ownRecordKey(e)}: user.id } });
    if (!row) throw new NotFoundException({ message: 'No ${humanize(e.name).toLowerCase()} for this account yet', statusCode: 404 });
    return row;
  }
`,
    )
    .join('')}}
`;
}

/** Who reads a stay resource's calendar: the roles that may update the resource. */
function stayCalendarRoles(model: AppModel): string[] {
  const e = model.entity.get(model.stay!.resource.entity);
  const roles = e?.api.update.length ? e.api.update : (e?.api.detail ?? []);
  return roles.length ? roles : ['ADMIN'];
}

function routesFile(model: AppModel): string {
  return `/** URL segment (kebab) → procedure name. */
export const PROCEDURE_BY_KEBAB: Record<string, string> = {
${model.procedures.map((p) => `  ${q(p.kebab)}: ${q(p.name)},`).join('\n')}
};
`;
}

function moduleFile(model: AppModel, controllers: string[]): string {
  const A = pascal(model.name);
  return `import { Module } from '@nestjs/common';
import { ${A}Registry } from './${model.name}.registry';
${controllers.map((c) => `import { ${c.split(':')[0]} } from './controllers/${c.split(':')[1]}';`).join('\n')}

@Module({
  controllers: [${controllers.map((c) => c.split(':')[0]).join(', ')}],
  providers: [${A}Registry],
})
export class ${A}Module {}
`;
}

// ── entry ─────────────────────────────────────────────────────────────────────

export function emitAppApi(model: AppModel, d: Diagnostics): EmitFile[] {
  const base = `api/src/${model.name}`;
  const files: EmitFile[] = [];
  const push = (path: string, contents: string) => files.push({ path, contents });
  push(`api/prisma/schema/${model.name}.prisma`, emitPrismaSchema(model));
  push(`${base}/${model.name}.settings.ts`, settingsFile(model));
  push(`${base}/${model.name}.schema.ts`, schemaFile(model));
  push(`${base}/${model.name}.meta.ts`, metaFile(model, d));
  push(`${base}/${model.name}.routes.ts`, routesFile(model));
  for (const wf of model.workflows) push(`${base}/workflows/${kebab(wf.name)}.ts`, workflowFile(model, wf, d));
  for (const p of model.procedures) push(`${base}/procedures/${p.kebab}.ts`, procedureFile(model, p.name, d));
  for (const f of codeFiles(model)) push(`${base}/code/${f.name}`, f.source);
  if (model.checkout) push(`${base}/${model.name}.checkout.ts`, checkoutFile(model, d));
  if (model.stay) push(`${base}/${model.name}.stay.ts`, stayFile(model, d));
  if (model.registration) push(`${base}/${model.name}.registration.ts`, registrationFile(model, model.registration, d));
  if (model.dispatch) push(`${base}/${model.name}.dispatch.ts`, dispatchFile(model, d));
  if (model.chat) push(`${base}/${model.name}.chat.ts`, chatFile(model, d));
  for (const r of extraRegistrations(model)) push(`${base}/${model.name}.registration.${kebab(r.name)}.ts`, registrationFile(model, r, d));
  push(`${base}/${model.name}.registry.ts`, registryFile(model, d));
  const reads = readsFile(model, d);
  if (reads) push(`${base}/${model.name}.reads.ts`, reads);
  const schedules = schedulesFile(model, d);
  if (schedules) push(`${base}/${model.name}.schedules.ts`, schedules);
  const jobs = jobsFile(model, d);
  if (jobs) push(`${base}/${model.name}.jobs.ts`, jobs);
  const controllers: string[] = [];
  for (const e of model.entities) {
    const c = entityController(model, e);
    if (!c) continue;
    push(`${base}/controllers/${kebab(e.name)}.controller.ts`, c);
    controllers.push(`${e.name}Controller:${kebab(e.name)}.controller`);
  }
  if (model.entities.some((e) => e.ui.public.length)) {
    // the storefront's and the app's own controllers carry a dot in their file names, which an entity's kebab name never has,
    // so an entity called Shop or App can't land on the same file (apexgarage, 2026-11-26: "shop.controller.ts: emitted twice")
    push(`${base}/controllers/shop.public.controller.ts`, shopController(model));
    controllers.push(`${pascal(model.name)}ShopController:shop.public.controller`);
  }
  push(`${base}/controllers/app.root.controller.ts`, appController(model));
  controllers.push(`${pascal(model.name)}AppController:app.root.controller`);
  push(`${base}/${model.name}.module.ts`, moduleFile(model, controllers));
  void lowerFirst;
  void zodForInput;
  return files;
}

export type { Step };
