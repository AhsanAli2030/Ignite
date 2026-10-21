/**
 * Web emitter (app mode): the manifest's `frontend` section → a Next.js app.
 *
 *   web/src/app-gen/spec.ts     typed AppSpec (validated, roles expanded, refs resolved)
 *   web/src/app-gen/icons.ts    only the lucide icons the menus use
 *   web/src/app/layout.tsx      root layout (providers, theme boot, metadata)
 *   web/src/app/(<surface>)/layout.tsx + one page.tsx per page/flow
 *
 * Pages are rendered at runtime by the reviewed appkit components
 * (runtime/web) from the typed spec — the generator validates every reference
 * here so a bad manifest fails `app:check`, not the browser.
 */
import type { EmitFile } from '../../gen/def';
import type { Diagnostics } from '../diagnostics';
import { suggest } from '../diagnostics';
import { expandRoles, humanize, kebab, type AppModel, type EntityModel } from '../model';
import type { BlockSpec, FlowSpec, InputField, PageSpec } from '../schema';
import { enumName } from './prisma';
import { relationName } from './prisma';

type Json = Record<string, unknown>;

function roles(model: AppModel, expr: string | undefined, d: Diagnostics, where: string): string[] | undefined {
  if (!expr || expr === 'public') return undefined;
  const list = expandRoles(expr, model.groups, d, where).filter((r) => r !== 'system');
  for (const r of list) if (!model.role.has(r)) d.error(where, `unknown role "${r}"`);
  return list;
}

function fieldLabelOf(model: AppModel, e: EntityModel, name: string): string {
  return model.frontend.labels?.fields?.[`${e.name}.${name}`] ?? humanize(name);
}

function enumValueLabels(model: AppModel, entity: string, field: string, values: string[]): Record<string, string> {
  const l = model.frontend.labels?.enums?.[`${entity}.${field}`] ?? {};
  return Object.fromEntries(values.map((v) => [v, l[v]?.text ?? humanize(v)]));
}

function inputSpec(model: AppModel, name: string, f: InputField, d: Diagnostics, where: string): Json {
  const base: Json = { name, label: f.label ?? humanize(name), type: f.type, required: 'required' in f ? !!f.required : false };
  if ('min' in f && f.min !== undefined) base.min = f.min;
  if ('max' in f && f.max !== undefined) base.max = f.max;
  if ('default' in f && f.default !== undefined) base.default = f.default;
  if (f.type === 'enum') {
    base.values = f.values;
    base.valueLabels = Object.fromEntries(f.values.map((v) => [v, humanize(v)]));
  }
  if (f.type === 'enumOf') {
    const [ent, fld] = f.of.split('.');
    const values = model.entity.get(ent)?.field.get(fld)?.values;
    if (!values) d.error(`${where}/of`, `"${f.of}" is not an enum field`);
    base.type = 'enum';
    base.values = values ?? [];
    base.valueLabels = enumValueLabels(model, ent, fld, values ?? []);
  }
  if (f.type === 'ref') base.entity = f.entity;
  if (f.type === 'lines') {
    const include = f.from.replace(/^\$row\./, '');
    base.lines = { include, display: f.display ?? [], maxQty: f.quantity.max, minQty: f.quantity.min ?? 1, min: f.min ?? 1, max: f.max ?? 50 };
  }
  return base;
}

// ── validation of the frontend section ───────────────────────────────────────

interface Known {
  pages: Map<string, { surface: string; path: string; params: string[] }>;
}

function pathParams(path: string): string[] {
  return [...path.matchAll(/\[([a-zA-Z0-9]+)\]/g)].map((m) => m[1]);
}

function checkPageLink(link: unknown, known: Known, d: Diagnostics, where: string): void {
  if (!link) return;
  const page = typeof link === 'string' ? link : (link as { page?: string }).page;
  if (!page) return;
  if (!known.pages.has(page)) d.error(where, `unknown page "${page}"${suggest(page, known.pages.keys())}`);
}

function checkFields(e: EntityModel | undefined, names: unknown, d: Diagnostics, where: string, extra: string[] = []): void {
  if (!e || !Array.isArray(names)) return;
  for (const n of names as string[]) {
    if (typeof n !== 'string') continue;
    const ok = e.field.has(n) || ['id', 'createdAt', 'updatedAt', ...extra].includes(n) || (n === 'state' && !!e.workflow);
    if (!ok) d.error(where, `${e.name} has no field "${n}"${suggest(n, e.field.keys())}`);
  }
}

function checkBlock(model: AppModel, b: BlockSpec, page: PageSpec | undefined, known: Known, d: Diagnostics, w: string): void {
  const bb = b as unknown as Json;
  const ent = (name: unknown, key = 'entity') => {
    if (typeof name !== 'string') return undefined;
    const e = model.entity.get(name);
    if (!e) d.error(`${w}/${key}`, `unknown entity "${name}"${suggest(name, model.entity.keys())}`);
    return e;
  };
  const recordEntity = (alias: unknown): EntityModel | undefined => {
    if (typeof alias !== 'string') return undefined;
    const l = page?.load?.[alias] as { entity?: string; principal?: string } | undefined;
    if (!l) {
      d.error(`${w}/record`, `"${alias}" is not loaded by this page (add it to "load")`);
      return undefined;
    }
    return model.entity.get(l.entity ?? l.principal ?? '');
  };
  for (const key of ['link', 'rowLink', 'cta']) checkPageLink(bb[key], known, d, `${w}/${key}`);
  if (typeof bb.link === 'string') checkPageLink(bb.link, known, d, `${w}/link`);
  switch (b.type) {
    case 'table':
    case 'crud':
    case 'cards': {
      const e = ent(bb.entity);
      checkFields(e, bb.columns, d, `${w}/columns`);
      checkFields(e, bb.fields, d, `${w}/fields`);
      checkFields(e, bb.facets, d, `${w}/facets`);
      if (e && b.type === 'cards' && typeof bb.titleField === 'string') checkFields(e, [bb.titleField], d, `${w}/titleField`);
      if (e && Array.isArray((bb.filter as Json | undefined)?.state)) for (const s of (bb.filter as Json).state as string[]) if (!e.states?.includes(s)) d.error(`${w}/filter/state`, `"${s}" is not a ${e.name} state`);
      for (const [ti, t] of ((bb.tabs as Json[]) ?? []).entries()) for (const s of (t.state as string[]) ?? []) if (e && !e.states?.includes(s)) d.error(`${w}/tabs/${ti}`, `"${s}" is not a ${e.name} state`);
      const ra = bb.rowActions as { procedures?: string[] } | undefined;
      for (const p of ra?.procedures ?? []) if (!model.procedure.has(p)) d.error(`${w}/rowActions`, `unknown procedure "${p}"`);
      if (e && !e.api.list.length) d.error(`${w}/entity`, `${e.name} has no list access — nobody can load this block`);
      break;
    }
    case 'record': {
      const e = recordEntity(bb.record);
      for (const [si, s] of ((bb.sections as Json[]) ?? []).entries()) checkFields(e, s.fields, d, `${w}/sections/${si}`);
      if (e && bb.header) checkFields(e, [(bb.header as Json).title, (bb.header as Json).subtitle].filter(Boolean), d, `${w}/header`);
      break;
    }
    case 'related': {
      const parent = recordEntity(bb.record);
      if (bb.include) {
        if (parent && !parent.detailInclude[bb.include as string]) d.error(`${w}/include`, `${parent.name} has no detail.include "${bb.include}"`);
        const inc = parent?.inverses.find((i) => i.name === bb.include);
        const fwd = parent?.field.get(bb.include as string);
        const child = model.entity.get(inc?.source ?? fwd?.target ?? '');
        const included = parent?.detailInclude[bb.include as string] ?? [];
        for (const c of (bb.columns as string[]) ?? []) {
          if (!included.includes(c)) d.error(`${w}/columns`, `"${c}" is not in ${parent?.name}.detail.include.${bb.include} (${included.join(', ')})`);
        }
        void child;
      } else {
        const e = ent(bb.entity);
        checkFields(e, bb.columns, d, `${w}/columns`);
        if (e && typeof bb.via === 'string') {
          const via = e.field.get(bb.via);
          if (!via || via.type !== 'relation' || via.target !== parent?.name) d.error(`${w}/via`, `${e.name}.${bb.via} must be a relation to ${parent?.name}`);
        }
        if (!bb.entity) d.error(w, 'related needs "include" or "entity" + "via"');
      }
      break;
    }
    case 'kpi':
    case 'chart': {
      const e = ent(bb.entity);
      const metric = String(bb.metric ?? '');
      const [kind, field, value] = metric.split('.');
      if (e && kind !== 'total') {
        if (!['sum', 'avg', 'by'].includes(kind)) d.error(`${w}/metric`, `metric must be total | sum.<field> | avg.<field> | by.<field>[.<value>]`);
        else if (field === 'state') {
          if (!e.workflow) d.error(`${w}/metric`, `${e.name} has no state`);
          else if (value && !e.states!.includes(value)) d.error(`${w}/metric`, `"${value}" is not a ${e.name} state`);
        } else {
          const f = e.field.get(field);
          if (!f) d.error(`${w}/metric`, `${e.name} has no field "${field}"`);
          else if ((kind === 'sum' || kind === 'avg') && f.type !== 'int' && f.type !== 'money') d.error(`${w}/metric`, `${kind} needs an int/money field`);
          else if (kind === 'by' && f.type !== 'enum' && f.type !== 'boolean') d.error(`${w}/metric`, `by.<field> needs an enum or boolean field`);
        }
      }
      if (e && !e.api.list.length) d.error(`${w}/entity`, `${e.name} has no list access`);
      break;
    }
    case 'stats':
    case 'timeline':
    case 'workflowActions': {
      if (b.type !== 'workflowActions' || bb.workflow) {
        const wf = model.workflow.get(String(bb.workflow));
        if (!wf) d.error(`${w}/workflow`, `unknown workflow "${bb.workflow}"${suggest(String(bb.workflow), model.workflow.keys())}`);
      }
      if (b.type !== 'stats') recordEntity(bb.record);
      for (const p of (bb.procedures as string[]) ?? []) if (!model.procedure.has(p)) d.error(`${w}/procedures`, `unknown procedure "${p}"`);
      break;
    }
    case 'queue': {
      const e = ent(bb.entity);
      for (const s of ((bb.filter as Json)?.state as string[]) ?? []) if (e && !e.states?.includes(s)) d.error(`${w}/filter/state`, `"${s}" is not a ${e.name} state`);
      checkFields(e, bb.fields, d, `${w}/fields`);
      if (Array.isArray(bb.actions) && e?.workflow) {
        const wf = model.workflow.get(e.workflow)!;
        for (const a of bb.actions as string[]) if (!wf.transition.has(a)) d.error(`${w}/actions`, `${wf.name} has no action "${a}"`);
      }
      for (const p of (bb.procedures as string[]) ?? []) if (!model.procedure.has(p)) d.error(`${w}/procedures`, `unknown procedure "${p}"`);
      break;
    }
    case 'diagram':
      for (const wfn of (bb.workflows as string[]) ?? []) if (!model.workflow.has(wfn)) d.error(`${w}/workflows`, `unknown workflow "${wfn}"`);
      break;
    case 'procedureForm':
      if (!model.procedure.has(String(bb.procedure))) d.error(`${w}/procedure`, `unknown procedure "${bb.procedure}"`);
      if (bb.record) recordEntity(bb.record);
      break;
    case 'payment':
      if (!model.procedure.has(String(bb.procedure))) d.error(`${w}/procedure`, `unknown procedure "${bb.procedure}"`);
      break;
    case 'productGrid':
    case 'categoryTiles': {
      const e = ent(bb.entity);
      if (e && !e.ui.public.length) d.error(`${w}/entity`, `${e.name} has no public fields (ui.public) — it can't be shown on the storefront`);
      const card = (bb.card as Json) ?? {};
      const fields = b.type === 'productGrid' ? [card.title, card.price, card.image, card.compareAt, (card.rating as Json)?.avg, (card.rating as Json)?.count, (card.badge as Json)?.field] : [bb.titleField, bb.imageField];
      for (const f of fields.filter(Boolean) as string[]) if (e && !e.ui.public.includes(f)) d.error(w, `${e.name}.${f} is not public (add it to ui.public)`);
      for (const k of Object.keys((bb.filter as Json) ?? {})) if (e && !e.ui.public.includes(k)) d.error(`${w}/filter`, `${e.name}.${k} is not public`);
      for (const f of (bb.facets as string[]) ?? []) if (e && !e.ui.public.includes(f)) d.error(`${w}/facets`, `${e.name}.${f} is not public`);
      for (const o of (bb.sortOptions as Json[]) ?? []) {
        const [sf] = String(o.value).split(':');
        if (e && sf !== 'createdAt' && !e.ui.public.includes(sf)) d.error(`${w}/sortOptions`, `can't sort the storefront by private field "${sf}"`);
      }
      break;
    }
    case 'productDetail': {
      const e = recordEntity(bb.record);
      const v = bb.variants as Json;
      const load = page?.load?.[String(bb.record)] as { source?: string } | undefined;
      const isPublic = load?.source === 'public';
      // Every field the block shows must exist — and be public when the page reads anonymously.
      const need = (en: EntityModel, f: unknown, key: string) => {
        if (typeof f !== 'string' || !f) return;
        if (!en.field.has(f)) d.error(`${w}/${key}`, `${en.name} has no field "${f}"${suggest(f, en.field.keys())}`);
        else if (isPublic && !en.ui.public.includes(f)) d.error(`${w}/${key}`, `${en.name}.${f} is not public (add it to ui.public) — this page reads anonymously`);
      };
      if (e) {
        for (const k of ['title', 'description', 'highlights', 'image', 'brand']) need(e, bb[k], k);
        need(e, (bb.category as Json)?.field, 'category/field');
        need(e, (bb.rating as Json)?.avg, 'rating/avg');
        need(e, (bb.rating as Json)?.count, 'rating/count');
      }
      const inv = e?.inverses.find((i) => i.name === v?.from);
      if (e && v && !inv) d.error(`${w}/variants/from`, `${e.name} has no child list "${v.from}"${suggest(String(v.from), e.inverses.map((i) => i.name))}`);
      else if (e && v && !e.detailInclude[v.from as string]) d.error(`${w}/variants/from`, `${e.name} has no detail.include "${v.from}"`);
      const child = inv ? model.entity.get(inv.source) : undefined;
      if (child) for (const k of ['label', 'price', 'compareAt', 'stock', 'image', ...((v.options as string[]) ?? []).map((_, i) => `options/${i}`)]) need(child, k.startsWith('options/') ? v.options[Number(k.slice(8))] : v[k], `variants/${k}`);
      break;
    }
    case 'reviews': {
      const e = ent(bb.entity);
      if (e && !e.ui.public.length) d.error(`${w}/entity`, `${e.name} has no public fields`);
      if (bb.write && !model.procedure.has(String((bb.write as Json).procedure))) d.error(`${w}/write`, `unknown procedure "${(bb.write as Json).procedure}"`);
      recordEntity(bb.record);
      break;
    }
    case 'cart': {
      const v = bb.variant as Json;
      const e = ent(v?.entity, 'variant/entity');
      if (e && !e.ui.public.length) d.error(`${w}/variant`, `${e.name} has no public fields`);
      checkPageLink(bb.checkout, known, d, `${w}/checkout`);
      break;
    }
    case 'form': {
      const e = ent(bb.entity);
      checkFields(e, bb.fields, d, `${w}/fields`);
      break;
    }
    case 'authForm':
      if (bb.mode === 'register' && !model.registration) d.error(w, 'a register form needs a "registration" workflow file');
      break;
  }
}

// ── spec building ─────────────────────────────────────────────────────────────

function sortableFor(e: EntityModel): string[] {
  const s = new Set<string>(['createdAt', 'updatedAt']);
  if (e.workflow) s.add('state');
  for (const f of e.fields) if (f.type !== 'text') s.add(f.name);
  return [...s];
}

function buildSpec(model: AppModel, d: Diagnostics): Json {
  const fe = model.frontend;
  const W = model.manifestFile;
  const known: Known = { pages: new Map() };
  const allPages = [...fe.pages, ...(fe.flows ?? [])];
  for (const p of allPages) {
    if (known.pages.has(p.id)) d.error(`${W}#/frontend/pages`, `duplicate page id "${p.id}"`);
    known.pages.set(p.id, { surface: p.surface, path: p.path, params: pathParams(p.path) });
  }
  // routes: unique, under the surface base path
  const seen = new Map<string, string>();
  for (const p of allPages) {
    const s = fe.surfaces[p.surface];
    if (!s) d.error(`${W}#/frontend/pages/${p.id}`, `unknown surface "${p.surface}"`);
    else if (s.basePath !== '/' && p.path !== s.basePath && !p.path.startsWith(`${s.basePath}/`)) {
      d.error(`${W}#/frontend/pages/${p.id}`, `path "${p.path}" must live under its surface's basePath "${s.basePath}"`);
    }
    const canon = p.path.replace(/\[[^\]]+\]/g, '[*]');
    if (seen.has(canon)) d.error(`${W}#/frontend/pages/${p.id}`, `path "${p.path}" collides with page "${seen.get(canon)}"`);
    seen.set(canon, p.id);
  }
  for (const [id, s] of Object.entries(fe.surfaces)) {
    if (!known.pages.has(s.home)) d.error(`${W}#/frontend/surfaces/${id}/home`, `unknown page "${s.home}"`);
    if (s.menu && !fe.menus[s.menu]) d.error(`${W}#/frontend/surfaces/${id}/menu`, `unknown menu "${s.menu}"`);
  }
  checkPageLink(fe.auth.signInPage, known, d, `${W}#/frontend/auth/signInPage`);
  checkPageLink(fe.auth.registerPage, known, d, `${W}#/frontend/auth/registerPage`);
  const landing = Object.entries(fe.auth.landing).map(([expr, page]) => {
    checkPageLink(page, known, d, `${W}#/frontend/auth/landing/${expr}`);
    return { roles: expr === '*' ? [] : (roles(model, expr, d, `${W}#/frontend/auth/landing`) ?? []), page };
  });
  const navLinks = (links: { label: string; page: string; query?: Record<string, string> }[] | undefined, where: string) =>
    (links ?? []).map((l, i) => {
      checkPageLink(l.page, known, d, `${where}/${i}`);
      return l;
    });
  const nb = fe.navbar;
  if (nb.search) checkPageLink(nb.search.page, known, d, `${W}#/frontend/navbar/search`);
  if (nb.cart) checkPageLink(nb.cart.page, known, d, `${W}#/frontend/navbar/cart`);
  if (nb.notifications) checkPageLink(nb.notifications.page, known, d, `${W}#/frontend/navbar/notifications`);
  if (nb.categories) {
    checkPageLink(nb.categories.link, known, d, `${W}#/frontend/navbar/categories`);
    const ce = model.entity.get(nb.categories.entity);
    if (!ce?.ui.public.length) d.error(`${W}#/frontend/navbar/categories`, `${nb.categories.entity} must have public fields`);
  }
  const menus: Json = {};
  for (const [id, sections] of Object.entries(fe.menus)) {
    menus[id] = sections.map((s, si) => ({
      label: s.label,
      roles: roles(model, s.roles, d, `${W}#/frontend/menus/${id}/${si}`),
      items: s.items.map((it, ii) => {
        if (it.page) checkPageLink(it.page, known, d, `${W}#/frontend/menus/${id}/${si}/items/${ii}`);
        if (it.badge) {
          const e = model.entity.get(it.badge.entity);
          if (!e?.workflow) d.error(`${W}#/frontend/menus/${id}/${si}/items/${ii}/badge`, `${it.badge.entity} needs a workflow for a state badge`);
          for (const s2 of it.badge.states) if (e?.states && !e.states.includes(s2)) d.error(`${W}#/frontend/menus/${id}/${si}/items/${ii}/badge`, `"${s2}" is not a ${e.name} state`);
        }
        return { ...it, roles: roles(model, it.roles, d, `${W}#/frontend/menus/${id}/${si}/items/${ii}`) };
      }),
    }));
  }
  // pages: resolve block refs, expand roles, validate blocks
  const pages: Json = {};
  for (const p of fe.pages) {
    const pw = `${W}#/frontend/pages/${p.id}`;
    for (const [alias, l] of Object.entries(p.load ?? {})) {
      const name = 'principal' in l ? l.principal : l.entity;
      const e = model.entity.get(name);
      if (!e) d.error(`${pw}/load/${alias}`, `unknown entity "${name}"`);
      if ('entity' in l && e) {
        for (const [field, src] of Object.entries(l.by)) {
          if (field !== 'id' && !(e.field.get(field)?.unique)) d.error(`${pw}/load/${alias}`, `load by "${field}" needs a unique field (or id)`);
          if (src.startsWith('$param.') && !pathParams(p.path).includes(src.slice(7))) d.error(`${pw}/load/${alias}`, `"${src}" is not a param of ${p.path}`);
          if (l.source === 'public' && !e.ui.public.length) d.error(`${pw}/load/${alias}`, `${e.name} has no public fields`);
        }
      }
    }
    const blocks = p.content.map((c, i) => {
      if ('block' in c && !('type' in c)) {
        const ref = fe.blocks?.[c.block];
        if (!ref) {
          d.error(`${pw}/content/${i}`, `unknown block "${c.block}"${suggest(c.block, Object.keys(fe.blocks ?? {}))}`);
          return undefined;
        }
        return { ...ref, ...(c.title ? { title: c.title } : {}), ...(c.span ? { span: c.span } : {}), ...(c.roles ? { roles: c.roles } : {}) } as BlockSpec;
      }
      return c as BlockSpec;
    });
    const out: Json[] = [];
    for (const [i, b] of blocks.entries()) {
      if (!b) continue;
      checkBlock(model, b, p, known, d, `${pw}/content/${i}`);
      out.push({ ...b, roles: roles(model, b.roles, d, `${pw}/content/${i}/roles`) });
    }
    pages[p.id] = { id: p.id, surface: p.surface, path: p.path, title: p.title, roles: roles(model, p.roles, d, `${pw}/roles`), load: p.load ?? {}, blocks: out };
  }
  const flows: Json = {};
  for (const f of fe.flows ?? []) {
    const fw = `${W}#/frontend/flows/${f.id}`;
    if (!model.checkout || model.checkout.name !== f.binds.checkout) d.error(`${fw}/binds/checkout`, `no checkout capability named "${f.binds.checkout}"`);
    for (const [si, s] of f.steps.entries()) {
      if (s.kind === 'choose' && s.source) {
        const e = model.entity.get(s.source.entity);
        if (!e) d.error(`${fw}/steps/${si}/source`, `unknown entity "${s.source.entity}"`);
        if (s.source.source === 'public' && e && !e.ui.public.length) d.error(`${fw}/steps/${si}/source`, `${e.name} has no public fields`);
      }
      if (s.kind === 'pay' && !model.procedure.has(s.procedure)) d.error(`${fw}/steps/${si}/procedure`, `unknown procedure "${s.procedure}"`);
    }
    checkPageLink(f.onSuccess.redirect, known, d, `${fw}/onSuccess/redirect`);
    const { binds, ...rest } = f;
    flows[f.id] = { ...rest, roles: roles(model, f.roles, d, `${fw}/roles`) ?? [], checkout: binds.checkout } as Json;
  }
  // labels
  const lbl = fe.labels ?? {};
  for (const [wfName, states] of Object.entries(lbl.states ?? {})) {
    const wf = model.workflow.get(wfName);
    if (!wf) d.error(`${W}#/frontend/labels/states/${wfName}`, `unknown workflow "${wfName}"`);
    else for (const s of Object.keys(states)) if (!wf.states.includes(s)) d.error(`${W}#/frontend/labels/states/${wfName}`, `"${s}" is not a ${wfName} state`);
  }
  for (const wf of model.workflows) for (const s of wf.states) if (!lbl.states?.[wf.name]?.[s]) d.warn(`${W}#/frontend/labels/states`, `no label for ${wf.name}.${s}`);
  for (const key of Object.keys(lbl.enums ?? {})) {
    const [en, fn] = key.split('.');
    const f = model.entity.get(en)?.field.get(fn);
    if (!f || f.type !== 'enum') d.error(`${W}#/frontend/labels/enums/${key}`, `"${key}" is not an enum field`);
    else for (const v of Object.keys(lbl.enums![key])) if (!f.values!.includes(v)) d.error(`${W}#/frontend/labels/enums/${key}`, `"${v}" is not a value of ${key}`);
  }
  // entities, workflows, procedures for the runtime
  const entities: Json = {};
  const includes: Json = {};
  for (const e of model.entities) {
    const fields: Json = {};
    for (const f of e.fields) {
      fields[f.name] = {
        name: f.name,
        label: fieldLabelOf(model, e, f.name),
        type: f.type,
        optional: f.optional || f.default !== undefined,
        ...(f.values ? { values: f.values } : {}),
        ...(f.type === 'relation' ? { target: f.external ? 'User' : f.target, fk: f.fk } : {}),
        ...(f.system ? { system: true } : {}),
      };
    }
    const list = e.ui.list.filter((n) => n !== 'state' || !!e.workflow);
    entities[e.name] = {
      name: e.name,
      label: lbl.entities?.[e.name]?.name ?? humanize(e.name),
      plural: lbl.entities?.[e.name]?.plural ?? humanize(e.plural),
      path: e.path,
      labelFields: e.label,
      fields,
      list: e.workflow && !list.includes('state') ? [...list, 'state'] : list,
      form: e.ui.form.filter((n) => !e.field.get(n)?.system),
      search: e.ui.search.length > 0,
      dateField: e.ui.dateField,
      workflow: e.workflow,
      access: e.api,
      // scoped role → the relation that is always the caller's own principal (stamped by the API)
      owner: Object.fromEntries([...e.scopes.values()].filter((sc) => sc.via).map((sc) => [sc.role, sc.via])),
      publicKey: e.ui.publicKey,
      sortable: sortableFor(e),
      facets: {
        enums: e.fields.filter((f) => f.type === 'enum').map((f) => f.name),
        booleans: e.fields.filter((f) => f.type === 'boolean').map((f) => f.name),
        fks: e.fields.filter((f) => f.type === 'relation').map((f) => f.fk!),
      },
    };
    const inc: Json = {};
    for (const key of Object.keys(e.detailInclude)) {
      const fwd = e.field.get(key);
      const inv = e.inverses.find((i) => i.name === key);
      inc[key] = fwd?.type === 'relation' ? fwd.target : inv?.source;
    }
    includes[e.name] = inc;
  }
  const workflows: Json = {};
  for (const wf of model.workflows) {
    workflows[wf.name] = {
      name: wf.name,
      label: wf.label,
      entity: wf.subject,
      initial: wf.initial,
      states: wf.states,
      final: wf.final,
      transitions: wf.transitions.map((t) => ({
        action: t.action,
        label: t.label,
        from: t.from,
        to: t.to,
        roles: t.roles,
        http: t.http,
        note: t.note,
        ...(t.ui.noteLabel ? { noteLabel: t.ui.noteLabel } : {}),
        ...(t.noteMessage ? { noteMessage: t.noteMessage } : {}),
        input: Object.entries(t.input).map(([k, f]) => inputSpec(model, k, f, d, `${t.where}/input/${k}`)),
        ...(t.ui.confirm ? { confirm: t.ui.confirm } : {}),
        ...(t.ui.danger ? { danger: true } : {}),
      })),
    };
  }
  const procedures: Json = {};
  for (const p of model.procedures) {
    procedures[p.name] = {
      name: p.name,
      kebab: p.kebab,
      label: p.label,
      ...(p.subject ? { entity: p.subject } : {}),
      roles: p.roles,
      ...(p.when ? { when: p.when } : {}),
      input: Object.entries(p.input).map(([k, f]) => inputSpec(model, k, f, d, `${p.where}/input/${k}`)),
      ...(p.ui.confirm ? { confirm: p.ui.confirm } : {}),
      ...(p.ui.successToast ? { successToast: p.ui.successToast } : {}),
      ...(p.ui.danger ? { danger: true } : {}),
    };
  }
  const reg = model.registration;
  const regPrincipal = reg ? model.entity.get(reg.principal) : undefined;
  // ERD
  const erd = {
    module: model.name,
    tables: model.entities.map((e) => ({
      id: e.name,
      name: e.name,
      expose: e.expose,
      columns: [
        { name: 'id', type: 'String', isPrimaryKey: true },
        ...e.fields.map((f) =>
          f.type === 'relation'
            ? { name: f.fk!, type: 'String', isForeignKey: true, isUnique: f.unique, nullable: f.optional }
            : { name: f.name, type: f.type === 'enum' ? enumName(e.name, f.name) : f.type, isUnique: f.unique, nullable: f.optional },
        ),
        ...(e.workflow ? [{ name: 'state', type: `${e.name}State` }] : []),
      ],
    })),
    relations: model.entities.flatMap((e) =>
      e.fields
        .filter((f) => f.type === 'relation' && !f.external)
        .map((f) => ({ id: relationName(e.name, f.name), fromTable: e.name, toTable: f.target!, fromColumns: [f.fk!], toColumns: ['id'], onDelete: f.onDelete, optional: f.optional, oneToOne: f.unique })),
    ),
  };
  return {
    app: { name: model.name, title: model.title, description: model.description, currency: model.currency, locale: model.locale },
    brand: fe.brand,
    theme: fe.theme,
    auth: { signInPage: fe.auth.signInPage, registerPage: fe.auth.registerPage, landing, demoAccounts: fe.auth.demoAccounts ?? [] },
    roles: model.roles.map((r) => ({ name: r.name, label: r.label, staff: r.staff })),
    surfaces: Object.fromEntries(
      Object.entries(fe.surfaces).map(([id, s]) => [id, { id, layout: s.layout, access: s.access === 'public' ? 'public' : (roles(model, s.access, d, `${W}#/frontend/surfaces/${id}/access`) ?? []), basePath: s.basePath, home: s.home, menu: s.menu }]),
    ),
    navbar: {
      links: navLinks(nb.links, `${W}#/frontend/navbar/links`),
      categories: nb.categories,
      search: nb.search,
      cart: nb.cart,
      notifications: nb.notifications ? { roles: roles(model, nb.notifications.roles, d, `${W}#/frontend/navbar/notifications`) ?? [], page: nb.notifications.page } : undefined,
      account: {
        signedOut: navLinks(nb.account.signedOut, `${W}#/frontend/navbar/account/signedOut`),
        byRole: Object.entries(nb.account.byRole).map(([expr, links]) => ({ roles: roles(model, expr, d, `${W}#/frontend/navbar/account/byRole`) ?? [], links: navLinks(links, `${W}#/frontend/navbar/account/byRole/${expr}`) })),
      },
    },
    footer: fe.footer ? { note: fe.footer.note, columns: (fe.footer.columns ?? []).map((c, i) => ({ title: c.title, links: navLinks(c.links, `${W}#/frontend/footer/columns/${i}`) })) } : undefined,
    menus,
    pages,
    flows,
    entities,
    includes,
    workflows,
    procedures,
    checkout: model.checkout ? checkoutSpec(model) : undefined,
    registration:
      reg && regPrincipal
        ? {
            name: reg.name,
            minPassword: reg.password.minLength,
            fields: Object.entries(reg.fields).map(([n, f]) => ({
              name: n,
              label: fieldLabelOf(model, regPrincipal, n),
              type: regPrincipal.field.get(n)?.type ?? 'string',
              required: !!f.required,
              ...(f.max ? { max: f.max } : {}),
            })),
          }
        : undefined,
    labels: { states: lbl.states ?? {}, enums: lbl.enums ?? {}, bands: lbl.bands ?? {}, formats: lbl.formats ?? {} },
    erd,
  };
}

function iconsFile(model: AppModel, d: Diagnostics): string {
  const names = new Set<string>(['Circle']);
  for (const sections of Object.values(model.frontend.menus)) for (const s of sections) for (const i of s.items) if (i.icon) names.add(i.icon);
  for (const n of names) if (!/^[A-Z][A-Za-z0-9]*$/.test(n)) d.error(`${model.manifestFile}#/frontend/menus`, `"${n}" is not a lucide icon name`);
  const list = [...names].sort();
  return `import type { LucideIcon } from 'lucide-react';
import { ${list.join(', ')} } from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = { ${list.join(', ')} };
`;
}

function routeFile(kind: 'page' | 'flow', id: string): string {
  if (kind === 'flow') {
    return `import { Suspense } from 'react';
import { FlowRenderer } from '@/appkit';

export default function Page() {
  return (
    <Suspense>
      <FlowRenderer id=${JSON.stringify(id)} />
    </Suspense>
  );
}
`;
  }
  return `import { Suspense } from 'react';
import { PageRenderer } from '@/appkit';

export default async function Page({ params }: { params: Promise<Record<string, string>> }) {
  return (
    <Suspense>
      <PageRenderer id=${JSON.stringify(id)} params={await params} />
    </Suspense>
  );
}
`;
}

function rootLayout(model: AppModel): string {
  const fe = model.frontend;
  return `import type { Metadata } from 'next';
import { ThemeProvider } from '@/components/theme';
import { ThemePresetProvider } from '@/components/theme-preset-provider';
import { Toaster } from '@/components/ui/sonner';
import { AppBoot, AppQueryProvider } from '@/appkit';
import './globals.css';

export const metadata: Metadata = {
  title: { default: ${JSON.stringify(model.title)}, template: ${JSON.stringify(`%s · ${fe.brand.name}`)} },
  description: ${JSON.stringify(model.description ?? fe.brand.tagline ?? model.title)},
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="${model.locale?.split('-')[0] ?? 'en'}" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className="antialiased" suppressHydrationWarning>
        <AppQueryProvider>
          <ThemeProvider>
            <ThemePresetProvider>
              <AppBoot />
              {children}
              <Toaster richColors />
            </ThemePresetProvider>
          </ThemeProvider>
        </AppQueryProvider>
      </body>
    </html>
  );
}
`;
}

function surfaceLayout(surface: string): string {
  return `import { SurfaceLayout } from '@/appkit';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <SurfaceLayout surface=${JSON.stringify(surface)}>{children}</SurfaceLayout>;
}
`;
}

/** What the checkout UI needs to know about the capability's own records. */
function checkoutSpec(model: AppModel): Json {
  const c = model.checkout!;
  const order = model.entity.get(c.order.entity);
  return {
    name: c.name,
    methods: Object.fromEntries(Object.entries(c.payment.methods).map(([k, m]) => [k, { label: m.label }])),
    order: { entity: c.order.entity, number: order?.numbering?.field ?? order?.label[0] ?? 'id' },
    payment: { entity: c.payment.record.entity, amount: c.payment.record.amount },
  };
}

export function emitAppWeb(model: AppModel, d: Diagnostics): EmitFile[] {
  const spec = buildSpec(model, d);
  const files: EmitFile[] = [
    {
      path: 'web/src/app-gen/spec.ts',
      contents: `import type { AppSpec } from '@/appkit/types';\n\n/** ${model.title} — generated from specs/${model.name}/ (manifest + workflows). */\nexport const SPEC: AppSpec = ${JSON.stringify(spec, null, 2)};\n`,
    },
    { path: 'web/src/app-gen/icons.ts', contents: iconsFile(model, d) },
    { path: 'web/src/app/layout.tsx', contents: rootLayout(model) },
  ];
  const surfaces = new Set<string>();
  const route = (surface: string, path: string) => {
    const segs = path.split('/').filter(Boolean);
    return `web/src/app/(${surface})/${segs.length ? `${segs.join('/')}/` : ''}page.tsx`;
  };
  for (const p of model.frontend.pages) {
    surfaces.add(p.surface);
    files.push({ path: route(p.surface, p.path), contents: routeFile('page', p.id) });
  }
  for (const f of model.frontend.flows ?? []) {
    surfaces.add(f.surface);
    files.push({ path: route(f.surface, f.path), contents: routeFile('flow', f.id) });
  }
  for (const s of surfaces) files.push({ path: `web/src/app/(${s})/layout.tsx`, contents: surfaceLayout(s) });
  void kebab;
  return files;
}

export type { FlowSpec };
