/**
 * Web emitter (app mode): the manifest's `frontend` section → a Next.js app.
 *
 *   web/src/app-gen/spec.ts     typed AppSpec (validated, roles expanded, refs resolved)
 *   web/src/app-gen/icons.ts    every lucide icon the manifest names (checked against lucide-react)
 *   web/src/app-gen/design.css  the manifest's `design`, compiled to CSS (palette, type, shape, spacing)
 *   web/src/app/layout.tsx      root layout (providers, theme boot, metadata)
 *   web/src/app/(<surface>)/layout.tsx + one page.tsx per page/flow
 *
 * Pages are rendered at runtime by the reviewed appkit components
 * (runtime/web) from the typed spec — the generator validates every reference
 * here so a bad manifest fails `app:check`, not the browser.
 */
import { webEngines } from '../engines';
import { cityCentre } from '../city-centres';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { EmitFile } from '../../gen/def';
import { REPO } from '../../manifests';
import type { Diagnostics } from '../diagnostics';
import { FONTS, type FontDef } from '../fonts';
import { localFontDecl, storedFonts } from '../font-files';
import { suggest } from '../diagnostics';
import { expandRoles, humanize, kebab, ownRecordKey, parseDuration, rolesOf, serverMade, type AppModel, type EntityModel, type TransitionModel, type WorkflowModel } from '../model';
import type { BlockSpec, FlowSpec, InputField, PageSpec, Step } from '../schema';
import { checkText, textFor } from '../text';
import { compileViews, type ViewOutput } from '../views/compile';
import { markTokens, mixColours, over, readableColour, TEXT_RATIO } from './colour';
import { enumName } from './prisma';
import { houseDetailsCss } from './house-details';
import { relationName } from './prisma';
import { usesEmail } from './platform';

type Json = Record<string, unknown>;

function roles(model: AppModel, expr: string | undefined, d: Diagnostics, where: string): string[] | undefined {
  if (!expr || expr === 'public') return undefined;
  const list = expandRoles(expr, model.groups, d, where).filter((r) => r !== 'system');
  for (const r of list) if (!model.role.has(r)) d.error(where, `unknown role "${r}"`);
  return list;
}

/**
 * V16: who uses the automatic console at /console, or undefined when the app has none. On by default with
 * `backend.auth`; `frontend.console: false` leaves it out, `{ roles }` names its people. By default they are the account
 * admins or, in a workspace app, the workspace's managers (the console works inside a workspace there).
 */
export function consoleOf(model: AppModel, d?: Diagnostics): { roles: string[]; workspace: boolean } | undefined {
  const c = model.frontend.console;
  if (c === false || (c === undefined && !model.auth)) return undefined;
  const W = `${model.manifestFile}#/frontend/console/roles`;
  const given = typeof c === 'object' && c.roles ? [c.roles].flat().flatMap((x) => (d ? (roles(model, x, d, W) ?? []) : x.split('|'))) : undefined;
  const list = given ?? (model.tenancy ? model.tenancy.manage : (model.auth?.admin ?? ['ADMIN']).filter((r) => model.role.has(r)));
  const uniq = [...new Set(list)];
  if (!uniq.length) return undefined;
  return { roles: uniq, workspace: !!model.tenancy && uniq.some((r) => model.tenancy!.roles.some((x) => x.name === r)) };
}

/**
 * What a transition checks and does, for the workflow diagram: the manifest's own messages for its
 * conditions, and its effects as data the kit phrases (text keys diagram.effect.*).
 */
function transitionRules(model: AppModel, wf: WorkflowModel, t: TransitionModel): Json {
  const entityLabel = (name: string) => model.frontend.labels?.entities?.[name]?.name ?? humanize(name);
  const fieldLabel = (entity: string | undefined, f: string) => {
    const e = entity ? model.entity.get(entity) : undefined;
    return e ? fieldLabelOf(model, e, f) : humanize(f);
  };
  const rules: string[] = [];
  const pre = t.pre ?? {};
  for (const r of [...(pre.where ?? []), ...(pre.exists ?? []), ...(pre.notExists ?? []), ...(pre.within ?? [])]) rules.push(r.message);
  const effects: Json[] = [];
  const seen = new Set<string>();
  const push = (x: Json) => {
    const key = JSON.stringify(x);
    if (!seen.has(key)) (seen.add(key), effects.push(x));
  };
  const walk = (steps: Step[]) => {
    for (const s of steps) {
      if ('assert' in s) rules.push(s.message);
      else if ('set' in s && !('update' in s)) push({ kind: 'set', fields: Object.keys(s.set).map((f) => fieldLabel(s.on ? undefined : wf.subject, f)) });
      else if ('update' in s) push({ kind: 'update', entity: entityLabel(s.update) });
      else if ('adjust' in s) {
        push({ kind: 'adjust', entity: entityLabel(s.adjust), field: fieldLabel(s.adjust, s.field) });
        if (s.message) rules.push(s.message);
      } else if ('create' in s) push({ kind: 'create', entity: entityLabel(s.create) });
      else if ('find' in s) {
        if (s.require && s.message) rules.push(s.message);
      } else if ('each' in s) walk(s.do);
      else if ('if' in s) walk([...s.then, ...(s.else ?? [])]);
      else if ('transition' in s) {
        const other = s.transition.workflow ? model.workflow.get(s.transition.workflow) : wf;
        const tr = other?.transitions.find((x) => x.action === s.transition.action);
        push({ kind: 'transition', entity: entityLabel(other?.subject ?? wf.subject), action: tr?.label ?? humanize(s.transition.action) });
      } else if ('notify' in s) push({ kind: 'notify', title: s.notify.title.replace(/\{[^}]*\}/g, '…') });
      else if ('aggregate' in s) push({ kind: 'aggregate', entity: entityLabel(s.aggregate.entity), fields: Object.keys(s.aggregate.set).map((f) => fieldLabel(s.aggregate.entity, f)) });
      else push({ kind: Object.keys(s)[0] });
    }
  };
  walk(t.effects);
  // a setting reads as its name and default ("return window (30d)"); env can change the value
  const after = t.timeout?.after;
  const settingMs = after && 'setting' in after ? parseDuration(String(model.settings.get(after.setting)?.value ?? '')) : undefined;
  const timeout = !after
    ? undefined
    : 'setting' in after
      ? `${humanize(after.setting).toLowerCase()}${settingMs ? ` (${compactDuration(settingMs)})` : ''}`
      : compactDuration(after.ms);
  return {
    ...(rules.length ? { rules: [...new Set(rules)] } : {}),
    ...(t.requireFields.length ? { requireFields: t.requireFields.map((f) => fieldLabel(wf.subject, f)) } : {}),
    ...(effects.length ? { effects } : {}),
    ...(timeout ? { timeout } : {}),
  };
}

function compactDuration(ms: number): string {
  for (const [unit, n] of [['d', 86_400_000], ['h', 3_600_000], ['m', 60_000]] as const) if (ms >= n && ms % n === 0) return `${ms / n}${unit}`;
  return `${Math.round(ms / 1000)}s`;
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

/** The inputs the checkout UI sends when it places the order (runtime/web/checkout.tsx). */
const CHECKOUT_CHOOSE = ['addressId', 'shippingMethodId', 'paymentMethod'];
const CHECKOUT_REVIEW = ['couponCode', 'customerNote'];

function checkPageLink(link: unknown, known: Known, d: Diagnostics, where: string): void {
  if (!link) return;
  const page = typeof link === 'string' ? link : (link as { page?: string }).page;
  if (!page) return;
  if (!known.pages.has(page)) {
    d.error(where, `unknown page "${page}"${suggest(page, known.pages.keys())}`);
    return;
  }
  const fixed = typeof link === 'object' ? (link as { params?: Record<string, string> }).params : undefined;
  if (fixed) {
    const want = known.pages.get(page)!.params;
    for (const k of Object.keys(fixed)) if (!want.includes(k)) d.error(`${where}/params`, `page "${page}" (${known.pages.get(page)!.path}) has no [${k}] segment`);
    for (const k of want) if (!(k in fixed)) d.error(`${where}/params`, `page "${page}" needs a value for [${k}]`);
  }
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
  for (const key of ['link', 'rowLink', 'cta', 'secondaryCta', 'primary', 'secondary']) checkPageLink(bb[key], known, d, `${w}/${key}`);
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
      if (e && b.type === 'cards') checkFields(e, [bb.image, bb.iconField].filter(Boolean), d, `${w}/image`);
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
      if (e && bb.header) checkFields(e, [(bb.header as Json).title, (bb.header as Json).subtitle, ...(((bb.header as Json).facts as string[]) ?? [])].filter(Boolean), d, `${w}/header`);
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
      const fields =
        b.type === 'productGrid'
          ? [card.title, card.price, card.image, card.compareAt, card.brand, (card.rating as Json)?.avg, (card.rating as Json)?.count, (card.badge as Json)?.field, (card.new as Json)?.field]
          : [bb.titleField, bb.imageField];
      if (b.type === 'productGrid' && card.sale && !card.compareAt) d.error(`${w}/card/sale`, 'a sale badge needs card.compareAt');
      if (e && card.brand && e.field.get(String(card.brand))?.type !== 'relation') d.error(`${w}/card/brand`, `${e.name}.${card.brand} must be a relation (shown by its label)`);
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
      const g = bb.gallery as Json | undefined;
      if (e && g) {
        const ginv = e.inverses.find((i) => i.name === g.from);
        if (!ginv) d.error(`${w}/gallery/from`, `${e.name} has no child list "${g.from}"${suggest(String(g.from), e.inverses.map((i) => i.name))}`);
        else {
          if (!e.detailInclude[g.from as string]) d.error(`${w}/gallery/from`, `${e.name} has no detail.include "${g.from}"`);
          const ge = model.entity.get(ginv.source)!;
          need(ge, g.url, 'gallery/url');
          need(ge, g.alt, 'gallery/alt');
        }
      }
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
      if (bb.freeShipping && !model.checkout?.shipping.freeOver) d.error(`${w}/freeShipping`, 'freeShipping needs the checkout capability to map shipping.freeOver');
      break;
    }
    case 'form': {
      const e = ent(bb.entity);
      checkFields(e, bb.fields, d, `${w}/fields`);
      break;
    }
    case 'staffUsers': {
      // GET /<app>/staff is admin-only: anyone else who could see the block would get a 403.
      const expr = (bb.roles as string | undefined) ?? page?.roles ?? (page ? model.frontend.surfaces[page.surface]?.access : undefined);
      const who = expr && expr !== 'public' ? expandRoles(expr, model.groups).filter((r) => r !== 'system') : undefined;
      if (!who || who.some((r) => r !== 'ADMIN'))
        d.error(w, `the staff list is for admins only (GET /${model.name}/staff is @Roles('ADMIN')) — give the block or its page "roles": "ADMIN" (now: ${who?.join(', ') ?? 'everyone'})`);
      const staff = model.roles.filter((r) => r.staff).map((r) => r.name);
      for (const [i, r] of ((bb.show as string[] | undefined) ?? []).entries()) {
        if (!staff.includes(r)) d.error(`${w}/show/${i}`, `"${r}" is not a staff role${suggest(r, staff)} (staff roles: ${staff.join(', ')})`);
      }
      break;
    }
    case 'authForm':
      if (bb.mode === 'register' && !model.registration) d.error(w, 'a register form needs a "registration" workflow file');
      if (bb.registration !== undefined) {
        if (bb.mode !== 'register') d.error(`${w}/registration`, 'only a register form uses "registration"');
        else if (model.registration && !model.registrations.some((r) => r.name === bb.registration))
          d.error(
            `${w}/registration`,
            `unknown registration "${bb.registration}"${suggest(String(bb.registration), model.registrations.map((r) => r.name))} — the app's registrations: ${model.registrations.map((r) => r.name).join(', ')}`,
          );
      }
      if (bb.demo !== undefined && bb.mode !== 'signIn') d.error(`${w}/demo`, 'demo accounts are only offered on the sign-in form');
      break;
    case 'features':
      for (const [i, it] of ((bb.items as Json[]) ?? []).entries()) checkPageLink(it.link, known, d, `${w}/items/${i}/link`);
      break;
    case 'testimonials':
    case 'brandStrip': {
      const e = ent(bb.entity);
      const prod = bb.product as Json | undefined;
      const fields = (b.type === 'testimonials' ? [bb.quote, bb.author, bb.heading, (bb.rating as Json)?.field, prod?.field] : [bb.name, bb.logo]).filter(Boolean) as string[];
      checkFields(e, fields, d, w);
      if (e && !e.ui.public.length) d.error(`${w}/entity`, `${e.name} has no public fields (ui.public) — it can't be shown here`);
      if (e && page && model.frontend.surfaces[page.surface]?.access === 'public') {
        for (const f of fields) if (e.field.has(f) && !e.ui.public.includes(f)) d.error(w, `${e.name}.${f} is not public (add it to ui.public)`);
      }
      const rel = prod?.field ? e?.field.get(String(prod.field)) : undefined;
      if (prod && rel && rel.type !== 'relation') d.error(`${w}/product/field`, `${e!.name}.${prod.field} must be a relation`);
      if (prod && rel?.type === 'relation') {
        const t = model.entity.get(rel.target!);
        if (t && !t.field.has(String(prod.title))) d.error(`${w}/product/title`, `${t.name} has no field "${prod.title}"${suggest(String(prod.title), t.field.keys())}`);
      }
      checkPageLink(prod?.link, known, d, `${w}/product/link`);
      break;
    }
    case 'progress': {
      recordEntity(bb.record);
      const wf = model.workflow.get(String(bb.workflow));
      if (!wf) d.error(`${w}/workflow`, `unknown workflow "${bb.workflow}"${suggest(String(bb.workflow), model.workflow.keys())}`);
      else for (const s of (bb.path as string[]) ?? []) if (!wf.states.includes(s)) d.error(`${w}/path`, `"${s}" is not a ${wf.name} state${suggest(s, wf.states)}`);
      break;
    }
    case 'welcome': {
      if (bb.record) recordEntity(bb.record);
      for (const [i, st] of ((bb.stats as Json[]) ?? []).entries()) {
        const e = ent(st.entity, `stats/${i}/entity`);
        for (const s of ((st.filter as Json)?.state as string[]) ?? []) if (e && !e.states?.includes(s)) d.error(`${w}/stats/${i}/filter/state`, `"${s}" is not a ${e.name} state`);
        if (e && !e.api.list.length) d.error(`${w}/stats/${i}/entity`, `${e.name} has no list access`);
        checkPageLink(st.link, known, d, `${w}/stats/${i}/link`);
      }
      break;
    }
  }
}

// ── spec building ─────────────────────────────────────────────────────────────

function sortableFor(e: EntityModel): string[] {
  const s = new Set<string>(['createdAt', 'updatedAt']);
  if (e.workflow) s.add('state');
  for (const f of e.fields) if (f.type !== 'text') s.add(f.name);
  return [...s];
}

/** The views compiled while building the spec (page and chrome files, embedded blocks). */
let lastViews: ViewOutput = { files: [], blocks: new Map() };

function buildSpec(model: AppModel, d: Diagnostics): Json {
  const fe = model.frontend;
  const W = model.manifestFile;
  if (fe.design?.colors && !fe.design.colors.dark) {
    d.warn(`${W}#/frontend/design/colors`, 'no dark palette (colors.dark): the dark-mode toggle falls back to the default dark colours');
  }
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
  // no sign-in: one person, who has their account from the start, opens the app already signed in
  if (fe.auth.auto) {
    const at = `${W}#/frontend/auth/auto`;
    const own = model.roles.filter((r) => !r.chassis);
    if (!model.role.has(fe.auth.auto)) d.error(at, `unknown role "${fe.auth.auto}"`);
    else if (own.length !== 1 || own[0].name !== fe.auth.auto) d.error(at, `an app without sign-in has exactly one role of its own (${fe.auth.auto}); it has ${own.map((r) => r.name).join(', ') || 'none'}`);
    if (fe.auth.registerPage) d.error(at, 'an app without sign-in has no sign-up page: remove auth.registerPage');
    if (model.registrations.length) d.error(at, 'an app without sign-in has no registration');
    if (model.auth?.invite.by.length) d.error(at, 'an app without sign-in invites nobody: set backend.auth.invite to false');
    if (model.tenancy) d.error(at, 'a workspace app needs sign-in');
  }
  const landing = Object.entries(fe.auth.landing).map(([expr, page]) => {
    checkPageLink(page, known, d, `${W}#/frontend/auth/landing/${expr}`);
    return { roles: expr === '*' ? [] : (roles(model, expr, d, `${W}#/frontend/auth/landing`) ?? []), page };
  });
  // a role lands on a page it may open: the page gate turns anyone else away, back to their landing page
  for (const [expr, page] of Object.entries(fe.auth.landing)) {
    if (expr === '*') continue;
    const p = allPages.find((x) => x.id === page);
    const s = p ? fe.surfaces[p.surface] : undefined;
    if (!p || !s) continue;
    const own = rolesOf(model, (p as { roles?: string }).roles);
    const area = s.access === 'public' ? [] : rolesOf(model, s.access);
    const shut = rolesOf(model, expr).filter((r) => (own.length && !own.includes(r)) || (area.length && !area.includes(r)));
    if (shut.length) d.error(`${W}#/frontend/auth/landing/${expr}`, `${shut.join(', ')} land${shut.length === 1 ? 's' : ''} on "${page}", which ${shut.length === 1 ? 'that role' : 'they'} may not open — land ${shut.length === 1 ? 'it' : 'them'} on a page ${shut.length === 1 ? 'it' : 'they'} may open`);
  }
  const navLinks = (links: { label: string; page: string; query?: Record<string, string> }[] | undefined, where: string) =>
    (links ?? []).map((l, i) => {
      checkPageLink(l.page, known, d, `${where}/${i}`);
      return l;
    });
  const nb = fe.navbar;
  if (nb.search) checkPageLink(nb.search.page, known, d, `${W}#/frontend/navbar/search`);
  if (nb.announcement?.link) checkPageLink(nb.announcement.link, known, d, `${W}#/frontend/navbar/announcement/link`);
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
        if (it.badge && it.badge !== 'unread' && it.badge !== 'chat') {
          const e = model.entity.get(it.badge.entity);
          if (!e?.workflow) d.error(`${W}#/frontend/menus/${id}/${si}/items/${ii}/badge`, `${it.badge.entity} needs a workflow for a state badge`);
          for (const s2 of it.badge.states) if (e?.states && !e.states.includes(s2)) d.error(`${W}#/frontend/menus/${id}/${si}/items/${ii}/badge`, `"${s2}" is not a ${e.name} state`);
        }
        return { ...it, roles: roles(model, it.roles, d, `${W}#/frontend/menus/${id}/${si}/items/${ii}`) };
      }),
    }));
  }
  // view pages and surface chrome: the app's own markup, compiled to its own code (src/app/views)
  const resolveBlock = (b: string | BlockSpec, where: string): BlockSpec | undefined => {
    if (typeof b !== 'string') return b;
    const ref = fe.blocks?.[b];
    if (!ref) d.error(where, `unknown block "${b}"${suggest(b, Object.keys(fe.blocks ?? {}))}`);
    return ref as BlockSpec | undefined;
  };
  const views = compileViews(model, d, {
    pages: known.pages,
    roles: (expr, where) => roles(model, expr, d, where),
    block: (b, page, where) => {
      const spec = resolveBlock(b, where);
      if (!spec) return undefined;
      checkBlock(model, spec, page, known, d, where);
      return { ...spec, roles: roles(model, spec.roles, d, `${where}/roles`) };
    },
    fieldLabel: (e, f) => fieldLabelOf(model, e, f),
    enumLabels: (entity, field, values) => enumValueLabels(model, entity, field, values),
  });
  lastViews = views;
  // pages: resolve block refs, expand roles, validate blocks
  const pages: Json = {};
  for (const p of fe.pages) {
    const pw = `${W}#/frontend/pages/${p.id}`;
    if (!p.content && !p.view) d.error(pw, 'a page needs `content` (kit blocks) or `view` (its own markup)');
    if (p.class !== undefined && !p.view) d.error(`${pw}/class`, '`class` styles a view page\'s container; a block page is laid out by its `layout`');
    for (const [alias, l] of Object.entries(p.load ?? {})) {
      const name = 'principal' in l ? l.principal : l.entity;
      const e = model.entity.get(name);
      if (!e) d.error(`${pw}/load/${alias}`, `unknown entity "${name}"`);
      // the signed-in user's own record: a role's scope principal, or a record that is one per user
      else if ('principal' in l && !(model.scopes ?? []).some((s) => s.principal === e.name) && !ownRecordKey(e)) {
        d.error(`${pw}/load/${alias}`, `${e.name} isn't anyone's own record: no role has it as its scope, and it has no unique "user" relation — load it by a unique field instead, or give ${e.name} a unique relation to User`);
      }
      if ('entity' in l && e) {
        for (const [field, src] of Object.entries(l.by)) {
          if (field !== 'id' && !(e.field.get(field)?.unique)) d.error(`${pw}/load/${alias}`, `load by "${field}" needs a unique field (or id)`);
          if (src.startsWith('$param.') && !pathParams(p.path).includes(src.slice(7))) d.error(`${pw}/load/${alias}`, `"${src}" is not a param of ${p.path}`);
          if (src.startsWith('$page.')) {
            const from = src.split('.')[1];
            if (from === alias || !(from in (p.load ?? {}))) d.error(`${pw}/load/${alias}`, `"${src}" reads a record this page doesn't load first (it loads ${Object.keys(p.load ?? {}).filter((k) => k !== alias).join(', ') || 'nothing else'})`);
            else if ('by' in (p.load![from] as object) && String(Object.values((p.load![from] as { by: Record<string, string> }).by)[0]).startsWith('$page.')) d.error(`${pw}/load/${alias}`, `"${src}" reads "${from}", which reads another load itself: one step only`);
          } else if (src.startsWith('$') && !/^\$(param|params|query)\./.test(src)) d.error(`${pw}/load/${alias}`, `"${src}": a load reads $param.<name>, $query.<name> or $page.<another load>.<field>`);
          if (l.source === 'public' && !e.ui.public.length) d.error(`${pw}/load/${alias}`, `${e.name} has no public fields`);
        }
      }
    }
    const blocks = (p.content ?? []).map((c, i) => {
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
      // a named block's columns, facets, tabs and fields are listed in frontend.blocks.<name>, not in this entry: the kit marks them there
      const at = (p.content ?? [])[i];
      const lists = 'block' in at && !('type' in at) ? { lists: `blocks/${at.block}` } : {};
      out.push({ ...b, ...lists, roles: roles(model, b.roles, d, `${pw}/content/${i}/roles`) });
    }
    if (p.aside && p.layout !== 'auth') d.error(`${pw}/aside`, 'an aside is only shown by layout "auth"');
    for (const [i, a] of (p.header?.actions ?? []).entries()) checkPageLink(a, known, d, `${pw}/header/actions/${i}`);
    pages[p.id] = {
      id: p.id,
      surface: p.surface,
      path: p.path,
      title: p.title,
      layout: p.layout ?? 'default',
      ...(p.header ? { header: p.header } : {}),
      ...(p.aside ? { aside: p.aside } : {}),
      roles: roles(model, p.roles, d, `${pw}/roles`),
      load: p.load ?? {},
      ...(p.state ? { state: p.state } : {}),
      blocks: p.view ? (views.blocks.get(p.id) ?? []) : out,
      ...(p.view ? { view: true } : {}),
    };
  }
  const flows: Json = {};
  for (const f of fe.flows ?? []) {
    const fw = `${W}#/frontend/flows/${f.id}`;
    if (!model.checkout || model.checkout.name !== f.binds.checkout) d.error(`${fw}/binds/checkout`, `no checkout capability named "${f.binds.checkout}"`);
    const chosen: string[] = [];
    for (const [si, s] of f.steps.entries()) {
      // The checkout UI places the order with these inputs; any other name would never be sent.
      if (s.kind === 'choose') {
        if (!CHECKOUT_CHOOSE.includes(s.input)) d.error(`${fw}/steps/${si}/input`, `"${s.input}" is not a checkout input${suggest(s.input, CHECKOUT_CHOOSE)} — a choose step sets ${CHECKOUT_CHOOSE.join(', ')}`);
        if (s.options === 'payment.methods' && s.input !== 'paymentMethod') d.error(`${fw}/steps/${si}/input`, 'the payment methods set "paymentMethod"');
        chosen.push(s.input);
      }
      if (s.kind === 'review') {
        for (const [fi, rf] of (s.fields ?? []).entries()) {
          const fwh = `${fw}/steps/${si}/fields/${fi}`;
          if (!CHECKOUT_REVIEW.includes(rf.input)) d.error(`${fwh}/input`, `"${rf.input}" is not a checkout input${suggest(rf.input, CHECKOUT_REVIEW)} — a review field sets ${CHECKOUT_REVIEW.join(' or ')}`);
          else if ((rf.input === 'couponCode') !== (rf.apply === 'quote')) d.error(fwh, 'the coupon field is { "input": "couponCode", "apply": "quote" } (it is checked against the quote before the order)');
        }
      }
      if (s.kind === 'pay' && !chosen.includes(s.when.input)) d.error(`${fw}/steps/${si}/when/input`, `"${s.when.input}" is not chosen by an earlier step (${chosen.join(', ') || 'none'})`);
      if (s.kind === 'choose' && s.source) {
        const e = model.entity.get(s.source.entity);
        if (!e) d.error(`${fw}/steps/${si}/source`, `unknown entity "${s.source.entity}"`);
        if (s.source.source === 'public' && e && !e.ui.public.length) d.error(`${fw}/steps/${si}/source`, `${e.name} has no public fields`);
      }
      if (s.kind === 'pay' && !model.procedure.has(s.procedure)) d.error(`${fw}/steps/${si}/procedure`, `unknown procedure "${s.procedure}"`);
    }
    checkPageLink(f.onSuccess.redirect, known, d, `${fw}/onSuccess/redirect`);
    for (const [i, a] of (f.header?.actions ?? []).entries()) checkPageLink(a, known, d, `${fw}/header/actions/${i}`);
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
  for (const [kind, map] of [['fields', lbl.fields], ['icons', lbl.icons]] as const) {
    for (const key of Object.keys(map ?? {})) {
      const [en, fn] = key.split('.');
      const e = model.entity.get(en);
      if (!e) d.error(`${W}#/frontend/labels/${kind}/${key}`, `"${key}": unknown entity "${en}"${suggest(en, model.entity.keys())} (keys are "Entity.field")`);
      else if (!e.field.get(fn)) d.error(`${W}#/frontend/labels/${kind}/${key}`, `${en} has no field "${fn}"${suggest(fn, e.field.keys())}`);
    }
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
        // a value the server fills in when a form leaves it out (a slug, a list, `$actor`) is never required of a person
        optional: f.optional || f.default !== undefined || serverMade(f),
        // only a truly optional field may be emptied: a defaulted one offers no blank choice
        ...(f.optional ? {} : { notNull: true }),
        ...(f.values ? { values: f.values } : {}),
        ...(f.type === 'relation' ? { target: f.external ? 'User' : f.target, fk: f.fk } : {}),
        ...(f.many ? { many: true } : {}),
        ...(f.kind ? { kind: f.kind } : {}),
        ...(f.of ? { of: f.of } : {}),
        ...(f.scale !== undefined ? { scale: f.scale } : {}),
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
      // its changes are logged (`audit: "log"`): only then is there a change history to read
      ...(e.auditLog ? { auditLog: true } : {}),
      access: e.api,
      // scoped role → the relation that is always the caller's own principal (stamped by the API)
      owner: Object.fromEntries([...e.scopes.values()].filter((sc) => sc.via).map((sc) => [sc.role, sc.via])),
      publicKey: e.ui.publicKey,
      sortable: sortableFor(e),
      facets: {
        enums: e.fields.filter((f) => f.type === 'enum').map((f) => f.name),
        booleans: e.fields.filter((f) => f.type === 'boolean').map((f) => f.name),
        fks: e.fields.filter((f) => f.type === 'relation' && !f.many).map((f) => f.fk!),
      },
      ...(e.ui.rank ? { rank: e.ui.rank } : {}),
      // L9: an edit says which version it saw; P5: a delete goes to the trash; P6: a record has comments
      ...(e.version ? { version: true } : {}),
      ...(e.trash ? { trash: true } : {}),
      ...(e.comments ? { comments: true } : {}),
      ...(e.share ? { share: { people: e.share.people, link: e.share.linkMs !== null } } : {}),
      ...(e.import ? { import: { key: e.import.key ?? null } } : {}),
      // what a record's files may be, for the attachments element's limits (the API enforces them)
      ...(e.attachments ? { attachments: { accept: e.attachments.accept, maxMb: e.attachments.maxMb ?? 20, max: e.attachments.max } } : {}),
    };
    const inc: Json = {};
    for (const key of Object.keys(e.detailInclude)) {
      const fwd = e.field.get(key);
      const inv = e.inverses.find((i) => i.name === key);
      inc[key] = fwd?.type === 'relation' ? fwd.target : inv?.source;
    }
    // L15: child lists written with the record come with its detail too (an invoice's lines)
    for (const c of e.children ?? []) inc[c.key] ??= c.entity;
    includes[e.name] = inc;
  }
  const workflows: Json = {};
  for (const wf of model.workflows) {
    workflows[wf.name] = {
      name: wf.name,
      label: wf.label,
      entity: wf.subject,
      // D15: a second machine moves this enum field (the main one moves `state`)
      ...(wf.field ? { field: wf.field } : {}),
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
        ...(t.ui.successToast ? { successToast: t.ui.successToast } : {}),
        ...(t.ui.danger ? { danger: true } : {}),
        ...transitionRules(model, wf, t),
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
  const regSpec = (reg: NonNullable<AppModel['registration']>) => {
    const principal = model.entity.get(reg.principal);
    if (!principal) return undefined;
    return {
      name: reg.name,
      minPassword: reg.password.minLength,
      fields: Object.entries(reg.fields).map(([n, f]) => ({
        name: n,
        label: fieldLabelOf(model, principal, n),
        type: principal.field.get(n)?.type ?? 'string',
        required: !!f.required,
        ...(f.max ? { max: f.max } : {}),
      })),
    };
  };
  // ERD
  const erd = {
    module: model.name,
    tables: model.entities.map((e) => ({
      id: e.name,
      name: e.name,
      expose: e.expose,
      columns: [
        { name: 'id', type: 'String', isPrimaryKey: true },
        ...e.fields
          .filter((f) => !f.many)
          .map((f) =>
            f.type === 'relation'
              ? { name: f.fk!, type: 'String', isForeignKey: true, isUnique: f.unique, nullable: f.optional }
              : { name: f.name, type: f.type === 'enum' ? enumName(e.name, f.name) : (f.kind ?? f.type), isUnique: f.unique, nullable: f.optional },
          ),
        ...(e.workflow ? [{ name: 'state', type: `${e.name}State` }] : []),
      ],
    })),
    relations: model.entities.flatMap((e) =>
      e.fields
        .filter((f) => f.type === 'relation' && !f.external && !f.many)
        .map((f) => ({ id: relationName(e.name, f.name), fromTable: e.name, toTable: f.target!, fromColumns: [f.fk!], toColumns: ['id'], onDelete: f.onDelete, optional: f.optional, oneToOne: f.unique })),
    ),
  };
  return {
    app: { name: model.name, title: model.title, description: model.description, currency: model.currency, locale: model.locale, timezone: model.timezone, center: cityCentre(model.timezone) },
    brand: fe.brand,
    theme: fe.theme,
    design: designChoices(model),
    auth: { signInPage: fe.auth.signInPage, registerPage: fe.auth.registerPage, landing, demoAccounts: fe.auth.demoAccounts ?? [], ...(fe.auth.auto ? { auto: fe.auth.auto } : {}) },
    roles: [...model.roles.map((r) => ({ name: r.name, label: r.label, staff: r.staff })), ...(model.tenancy?.roles.map((r) => ({ name: r.name, label: r.label, staff: false, workspace: true })) ?? [])],
    ...(model.auth
      ? {
          account: {
            reset: model.auth.reset,
            magicLink: model.auth.magicLink,
            twoFactor: model.auth.twoFactor,
            deleteAccount: model.auth.deleteAccount,
            admin: model.auth.admin,
            invite: model.auth.invite,
            verify: model.auth.verify,
          },
        }
      : {}),
    ...(model.tenancy
      ? {
          tenancy: {
            entity: model.tenancy.entity,
            roles: model.tenancy.roles.map((r) => ({ name: r.name, label: r.label, ...(r.description ? { description: r.description } : {}) })),
            manage: model.tenancy.manage,
            signUp: model.tenancy.signUp,
            customRoles: model.tenancy.customRoles,
            plans: model.tenancy.plans ? Object.keys(model.tenancy.plans.limits) : [],
            settingsPage: model.frontend.pages.find((p) => /"el":\s*"members"/.test(JSON.stringify(p.view ?? null)))?.id,
          },
        }
      : {}),
    ...(consoleOf(model) ? { console: consoleOf(model, d) } : {}),
    // a record's own page, by entity (the page that loads one by its id): search results and links open it
    recordPages: Object.fromEntries(
      model.frontend.pages.flatMap((p) =>
        Object.values((p as { load?: Record<string, { entity?: string; by?: Record<string, unknown> }> }).load ?? {})
          .filter((l) => l.entity && l.by && Object.keys(l.by).length === 1 && typeof l.by.id === 'string' && /^\$param\.\w+$/.test(l.by.id as string))
          .map((l) => [l.entity!, p.path.replace(`[${String(l.by!.id).slice(7)}]`, '[id]')] as const),
      ),
    ),
    surfaces: Object.fromEntries(
      Object.entries(fe.surfaces).map(([id, s]) => [
        id,
        {
          id,
          layout: s.layout,
          access: s.access === 'public' ? 'public' : (roles(model, s.access, d, `${W}#/frontend/surfaces/${id}/access`) ?? []),
          basePath: s.basePath,
          home: s.home,
          menu: s.menu,
          canvas: s.canvas ?? (s.layout === 'storefront' ? 'plain' : 'tinted'),
        },
      ]),
    ),
    navbar: {
      links: navLinks(nb.links, `${W}#/frontend/navbar/links`),
      announcement: nb.announcement,
      categories: nb.categories,
      search: nb.search,
      cart: nb.cart,
      notifications: nb.notifications ? { roles: roles(model, nb.notifications.roles, d, `${W}#/frontend/navbar/notifications`) ?? [], page: nb.notifications.page } : undefined,
      account: {
        signedOut: navLinks(nb.account.signedOut, `${W}#/frontend/navbar/account/signedOut`),
        byRole: [
          ...Object.entries(nb.account.byRole).map(([expr, links]) => ({ roles: roles(model, expr, d, `${W}#/frontend/navbar/account/byRole`) ?? [], links: navLinks(links, `${W}#/frontend/navbar/account/byRole/${expr}`) })),
          // V16: the console's people reach it from their account menu
          ...(consoleOf(model) ? [{ roles: consoleOf(model)!.roles, links: [{ label: textFor('console.title' as never, model.frontend.text ?? {}, {}, model.locale), page: '@console', icon: 'LayoutGrid' }] }] : []),
        ],
      },
    },
    footer: fe.footer
      ? {
          note: fe.footer.note,
          about: fe.footer.about,
          columns: (fe.footer.columns ?? []).map((c, i) => ({ title: c.title, links: navLinks(c.links, `${W}#/frontend/footer/columns/${i}`) })),
          social: fe.footer.social ?? [],
          payments: fe.footer.payments ?? [],
          trust: fe.footer.trust ?? [],
        }
      : undefined,
    menus,
    pages,
    flows,
    entities,
    includes,
    workflows,
    procedures,
    // chat: what the element may offer (groups, calls, files); the API checks every one again
    ...(model.chat ? { chat: { groups: model.chat.groups, calls: model.chat.calls, files: model.chat.files, records: model.chat.records.map((r) => r.entity) } } : {}),
    checkout: model.checkout ? checkoutSpec(model) : undefined,
    // the stay capability's resource (calendars, quotes and search read it)
    ...(model.stay ? { stay: { entity: model.stay.resource.entity } } : {}),
    registration: model.registration ? regSpec(model.registration) : undefined,
    // several sign-ups: each by name, with the route segment `POST …/account/register/<route>`
    ...(model.registrations.length > 1
      ? { registrations: model.registrations.map((r) => ({ ...regSpec(r)!, route: kebab(r.name) })).filter((r) => r.name) }
      : {}),
    labels: { entities: lbl.entities ?? {}, states: lbl.states ?? {}, enums: lbl.enums ?? {}, bands: lbl.bands ?? {}, formats: lbl.formats ?? {} },
    text: checkText(fe.text, model.locale, d, `${W}#/frontend/text`),
    erd,
  };
}

/**
 * lucide-react's real icon names (undefined when the package can't be loaded here). Resolved from the
 * chassis web app the generated projects copy: bun's isolated installs don't hoist it to the repo root.
 */
let lucideCache: Set<string> | null | undefined;
function lucideNames(): Set<string> | undefined {
  if (lucideCache === undefined) {
    lucideCache = null;
    for (const base of ['apps/web', 'template/web', '.']) {
      try {
        const m = createRequire(join(REPO, base, 'package.json'))('lucide-react') as Record<string, unknown>;
        lucideCache = new Set(Object.keys(m).filter((k) => /^[A-Z]/.test(k) && !k.endsWith('Icon') && !k.startsWith('Lucide')));
        break;
      } catch {
        /* try the next workspace */
      }
    }
  }
  return lucideCache ?? undefined;
}

const FRAGMENT_PARAM = /^\{@([A-Za-z][A-Za-z0-9_]*)\}$/;

/**
 * Every icon the frontend names (menus, pages, blocks, labels, footer, demo accounts, brand), with its pointer. An icon
 * that is a fragment's literal param (`"icon": "{@icon}"`) is checked where the fragment is used: `iconParams` says
 * which params of which fragment are icons, and each use's `with` gives the name.
 */
function collectIcons(node: unknown, ptr: string, out: { name: string; where: string }[], iconParams: Map<string, Set<string>>): void {
  // pages are pointed at by id (#/frontend/pages/home/…), like the view compiler's errors
  const at = (x: unknown, i: number) => (ptr.endsWith('/pages') && typeof (x as { id?: unknown })?.id === 'string' ? (x as { id: string }).id : i);
  if (Array.isArray(node)) node.forEach((x, i) => collectIcons(x, `${ptr}/${at(x, i)}`, out, iconParams));
  else if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    if (o.el === 'use' && typeof o.view === 'string' && o.with && typeof o.with === 'object') {
      for (const param of iconParams.get(o.view) ?? []) {
        const v = (o.with as Record<string, unknown>)[param];
        if (typeof v === 'string') out.push({ name: v, where: `${ptr}/with/${param}` });
      }
    }
    for (const [k, v] of Object.entries(o)) {
      // a use's `with` holds params, not icons (those it feeds to an icon are taken above)
      if (o.el === 'use' && k === 'with') continue;
      // `parts` maps part names (an element's "icon" part among them) to classes, and named styles are classes
      if (k === 'parts' || (k === 'styles' && ptr.endsWith('/design'))) continue;
      if ((k === 'icon' || k === 'logoIcon') && typeof v === 'string') {
        if (!FRAGMENT_PARAM.test(v)) out.push({ name: v, where: `${ptr}/${k}` });
      } else collectIcons(v, `${ptr}/${k}`, out, iconParams);
    }
  }
}

/** For each fragment with params: the literal params it uses as an icon name. */
function fragmentIconParams(views: Record<string, unknown> | undefined): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const walk = (node: unknown, into: Set<string>): void => {
    if (Array.isArray(node)) node.forEach((x) => walk(x, into));
    else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        const m = (k === 'icon' || k === 'logoIcon') && typeof v === 'string' ? FRAGMENT_PARAM.exec(v) : null;
        if (m) into.add(m[1]);
        else walk(v, into);
      }
    }
  };
  for (const [name, frag] of Object.entries(views ?? {})) {
    if (!frag || Array.isArray(frag) || typeof frag !== 'object') continue;
    const params = new Set<string>();
    walk((frag as { children?: unknown }).children, params);
    if (params.size) out.set(name, params);
  }
  return out;
}

function iconsFile(model: AppModel, d: Diagnostics): string {
  const found: { name: string; where: string }[] = [];
  collectIcons(model.frontend, '#/frontend', found, fragmentIconParams(model.frontend.views as Record<string, unknown> | undefined));
  const known = lucideNames();
  if (!known) d.warn(`${model.manifestFile}#/frontend`, 'lucide-react is not installed (bun install) — icon names were only format-checked');
  // V16: the console's menu and empty states name these
  const names = new Set<string>(['Circle', ...(consoleOf(model) ? ['ArrowLeft', 'LayoutGrid', 'Lock', 'SearchX', 'Trash2'] : [])]);
  for (const { name, where } of found) {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name) || (known && !known.has(name))) {
      d.error(`${model.manifestFile}${where}`, `"${name}" is not a lucide icon${known ? suggest(name, known) : ''} (https://lucide.dev/icons)`);
      continue;
    }
    names.add(name);
  }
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

type Design = NonNullable<AppModel['frontend']['design']>;
type Palette = NonNullable<Design['colors']>;

/** The design's structural choices, with defaults; the kit picks layouts from these. The look is in design.css. */
function designChoices(model: AppModel): Json {
  const ds: Design = model.frontend.design ?? {};
  return {
    palette: !!ds.colors, // the compiled stylesheet carries the colours, so AppBoot drops the preset
    labels: ds.typography?.labels ?? 'normal',
    header: { layout: ds.header?.layout ?? 'classic', logo: ds.header?.logo ?? 'mark' },
    footer: { tone: ds.footer?.tone ?? 'light' },
    productCard: { style: ds.productCard?.style ?? 'standard', image: ds.productCard?.image ?? 'square' },
    sections: { align: ds.sections?.align ?? 'left' },
    console: { nav: ds.console?.nav ?? 'sidebar', sidebar: ds.console?.sidebar ?? 'light' },
    account: { nav: ds.account?.nav ?? 'sidebar' },
    // only when the manifest sets it, so an app without it compiles to exactly what it did
    ...(ds.house && Object.keys(ds.house).length ? { house: ds.house } : {}),
  };
}

/** Relative luminance of a #rgb / #rrggbb colour (0 = black, 1 = white). */
function luminance(hex: string): number {
  const h = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : hex;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The template's status colours and how strong their tints are (apps/web globals.css). Tested against it in colour-parity.ts. */
export const STATUS_COLOURS: Record<'light' | 'dark', Record<'success' | 'danger' | 'info' | 'warning', [string, number]>> = {
  light: { success: ['#059669', 0.09], danger: ['#dc2626', 0.08], info: ['#2563eb', 0.09], warning: ['#d97706', 0.1] },
  dark: { success: ['#34d399', 0.12], danger: ['#f87171', 0.12], info: ['#60a5fa', 0.14], warning: ['#fbbf24', 0.14] },
};

/**
 * What a band of the page needs that a palette doesn't say outright. `--base-*` keep the design's colours while a tone swaps the
 * working ones; the marks are the accent made sure to read; a status colour is words on its own tint, and is moved until it is.
 */
function toneVars(p: Palette, mode: 'light' | 'dark'): Record<string, string> {
  const { foreground: fg, background: bg } = p;
  const mix = (pct: number) => mixColours(fg, bg, pct);
  const card = p.card ?? bg;
  const onPrimary = p.primaryForeground ?? (luminance(p.primary) < 0.4 ? '#ffffff' : '#000000');
  const surface = p.muted ?? mix(6);
  const muted = p.mutedForeground ?? mix(62);
  const rule = p.border ?? mix(14);
  const vars: Record<string, string> = {
    'base-canvas': bg,
    'base-surface': surface,
    'base-card': card,
    'base-ink': fg,
    'base-muted': muted,
    'base-accent': p.primary,
    'base-accent-ink': onPrimary,
    'base-rule': rule,
    ...Object.fromEntries(Object.entries(markTokens({ canvas: bg, surface, ink: fg, muted, accent: p.primary, accentInk: onPrimary, rule }, [card])).map(([k, v]) => [k.slice(2), v])),
  };
  for (const [tone, [colour, tint]] of Object.entries(STATUS_COLOURS[mode])) {
    vars[tone] = readableColour(colour, fg, [over(colour, tint, card), over(colour, tint, bg)], TEXT_RATIO);
  }
  return vars;
}

/** A palette as the chassis' CSS variables; unset tones are mixed from foreground and background. */
function paletteVars(p: Palette, mode: 'light' | 'dark'): string {
  const { foreground: fg, background: bg } = p;
  const mix = (pct: number) => `color-mix(in oklab, ${fg} ${pct}%, ${bg})`;
  const card = p.card ?? bg;
  const muted = p.muted ?? mix(6);
  const border = p.border ?? mix(14);
  const onPrimary = p.primaryForeground ?? (luminance(p.primary) < 0.4 ? '#ffffff' : '#000000');
  const ring = p.accent ?? p.primary;
  const vars: Record<string, string> = {
    background: bg,
    foreground: fg,
    card,
    'card-foreground': fg,
    'card-raised': card,
    popover: card,
    'popover-foreground': fg,
    primary: p.primary,
    'primary-foreground': onPrimary,
    secondary: muted,
    'secondary-foreground': fg,
    muted,
    'muted-foreground': p.mutedForeground ?? mix(62),
    accent: muted, // shadcn's "accent" is a hover surface; the brand accent is --ds-accent
    'accent-foreground': fg,
    border,
    'border-strong': mix(26),
    input: border,
    ring,
    faint: mix(45),
    'chart-grid': border,
    sidebar: card,
    'sidebar-foreground': fg,
    'sidebar-primary': p.primary,
    'sidebar-primary-foreground': onPrimary,
    'sidebar-accent': muted,
    'sidebar-accent-foreground': fg,
    'sidebar-border': border,
    'sidebar-ring': ring,
    'ds-accent': p.accent ?? p.primary,
    'ds-star': p.accent ?? p.primary,
    // charts: the brand accent first, then ink and its tints
    'chart-1': p.accent ?? p.primary,
    'chart-2': p.primary,
    'chart-3': mix(45),
    'chart-4': `color-mix(in oklab, ${p.accent ?? p.primary} 55%, ${bg})`,
    'chart-5': mix(25),
    ...toneVars(p, mode),
  };
  // !important: a theme preset sets its colours as inline styles on <html>.
  return Object.entries(vars)
    .map(([k, v]) => `  --${k}: ${v} !important;`)
    .join('\n');
}

/** The body and heading fonts the root layout loads (theme.font unless design.typography.body). */
export function appFonts(model: AppModel): { body?: FontDef; heading?: FontDef; sameFont: boolean } {
  const fe = model.frontend;
  const bodyKey = fe.design?.typography?.body ?? fe.theme.font;
  const headKey = fe.design?.typography?.heading;
  const body = bodyKey in FONTS ? FONTS[bodyKey as keyof typeof FONTS] : undefined;
  const heading = headKey && headKey !== bodyKey ? FONTS[headKey] : undefined;
  return { body, heading, sameFont: !!headKey && headKey === bodyKey };
}

/** Type that follows the screen: `text-display`, `text-title` and `text-lede` in a view, and the kit's own sections. */
const TYPE_SCALE = {
  calm: { display: 'clamp(2.25rem, 4vw + 1rem, 3.75rem)', title: 'clamp(1.625rem, 2vw + 1rem, 2.25rem)', lede: 'clamp(1.0625rem, 0.4vw + 1rem, 1.25rem)' },
  large: { display: 'clamp(2.75rem, 1.4rem + 4.8vw, 6rem)', title: 'clamp(2rem, 1.3rem + 2.2vw, 3.25rem)', lede: 'clamp(1.125rem, 0.5vw + 1rem, 1.375rem)' },
} as const;

/**
 * The manifest's design, compiled to the app's stylesheet. It is unlayered, so it wins over the kit's
 * Tailwind utilities (which live in @layer utilities). The kit marks what the design styles with
 * ds-* classes: ds-display (+ ds-hero / ds-section / ds-page sizes), ds-eyebrow, ds-nav, ds-pill (badges), ds-shape;
 * shadcn components are matched by their data-slot. Nothing is emitted for what the manifest leaves out.
 */
function designCss(model: AppModel): string {
  const ds: Design = model.frontend.design ?? {};
  const out: string[] = [`/* GENERATED by codecraft from ${model.manifestFile}#/frontend/design. Do not edit: change the manifest and run app:gen. */`];
  if (ds.colors) {
    const { dark, ...light } = ds.colors;
    out.push(`:root:not(.dark) {\n${paletteVars(light, 'light')}\n}`);
    // .dark anywhere (not only <html>), so a dark footer or sidebar takes the brand's dark palette.
    if (dark) out.push(`.dark {\n${paletteVars(dark, 'dark')}\n}`);
  }
  const t = ds.typography ?? {};
  const { heading, sameFont } = appFonts(model);
  const display: string[] = [];
  if (heading) display.push(`font-family: var(--font-heading), ${heading.generic};`);
  else if (sameFont) display.push('font-family: var(--font-app);');
  if (t.headingWeight) display.push(`font-weight: ${t.headingWeight};`);
  if (t.headingTracking) display.push(`letter-spacing: ${{ tight: '-0.02em', normal: '0', wide: '0.06em' }[t.headingTracking]};`);
  if (t.headingCase === 'upper') display.push('text-transform: uppercase;');
  // an article's headings (rich text, markdown) read like the app's own headings
  if (display.length) out.push(`.ds-display,\n.ds-prose :is(h1, h2, h3) {\n  ${display.join('\n  ')}\n}`);
  out.push(`:root {\n${Object.entries(TYPE_SCALE[t.scale === 'large' ? 'large' : 'calm']).map(([k, v]) => `  --type-${k}: ${v};`).join('\n')}\n}`);
  if (t.scale === 'large') {
    out.push(
      '.ds-hero { font-size: clamp(2.75rem, 1.4rem + 4.8vw, 6rem); line-height: 1.02; }',
      '.ds-section { font-size: clamp(2rem, 1.3rem + 2.2vw, 3.25rem); line-height: 1.08; }',
      '.ds-page { font-size: clamp(2rem, 1.5rem + 1.6vw, 3rem); line-height: 1.16; }', // truncated titles keep their descenders
    );
  }
  if (t.labels === 'upper') {
    out.push(
      '.ds-nav, .ds-eyebrow, .ds-pill, [data-slot="button"], [data-slot="tabs-trigger"], [data-slot="badge"] { text-transform: uppercase; letter-spacing: 0.14em; }',
      '[data-slot="button"] { font-size: 0.75rem; font-weight: 500; }',
      '.ds-nav { font-size: 0.75rem; font-weight: 500; }',
      '.ds-eyebrow { font-size: 0.6875rem; letter-spacing: 0.22em; }',
      // the kit's small labels (weekdays, column heads, counts' captions)
      '.ds-label { text-transform: uppercase; letter-spacing: 0.1em; }',
    );
  }
  const sh = ds.shape ?? {};
  if (sh.corners === 'square') {
    out.push(
      ':root { --radius: 0px !important; }',
      // every rounded utility except true circles (avatars, switches, spinners); ds-pill (badges) and ds-shape
      // (pill-shaped controls) mark the round things that follow the design instead
      '[class*="rounded"]:not(.rounded-full), .ds-pill, .ds-shape, [data-slot="tabs-list"], [data-slot="tabs-trigger"] { border-radius: 0; }',
    );
  }
  if (sh.radius && sh.corners !== 'square') {
    const r = { none: '0px', sm: '0.25rem', md: '0.5rem', lg: '0.875rem', xl: '1.25rem' }[sh.radius];
    out.push(`:root { --radius: ${r} !important; }`);
    // the steps below and above the base are worked out from it; none can go below zero
    if (sh.radius === 'none') out.push('[class*="rounded"]:not(.rounded-full), .ds-pill, .ds-shape { border-radius: 0; }');
    if (sh.radius === 'sm') out.push(':root { --radius-sm: 0.125rem; --radius-md: 0.1875rem; }');
  }
  if (sh.buttons) out.push(`:root [data-slot="button"] { border-radius: ${{ square: '0', rounded: 'var(--radius)', pill: '9999px' }[sh.buttons]}; }`, `:root { --radius-button-value: ${{ square: '0px', rounded: 'var(--radius)', pill: '9999px' }[sh.buttons]}; }`);
  if (sh.shadows === 'none') {
    out.push(
      ':root { --shadow-sm: none !important; --shadow-lift: none !important; }',
      // only the shadow layer: focus rings share box-shadow and must stay visible
      '[class*="shadow"] { --tw-shadow: 0 0 #0000; }',
      '[data-slot$="-content"] { --tw-shadow: 0 16px 40px -16px rgb(0 0 0 / 0.22); }',
    );
  }
  if (sh.shadows === 'crisp' || sh.shadows === 'deep') {
    // the shadow layer only (focus rings share box-shadow); crisp is a hard offset in the ink, deep a long soft drop
    const ink = 'color-mix(in oklab, var(--foreground) 82%, transparent)';
    const soft = (a: number) => `color-mix(in oklab, var(--foreground) ${a}%, transparent)`;
    const s = sh.shadows === 'crisp'
      ? { sm: `2px 2px 0 0 ${ink}`, md: `3px 3px 0 0 ${ink}`, lg: `5px 5px 0 0 ${ink}`, xl: `7px 7px 0 0 ${ink}` }
      : {
          sm: `0 2px 4px ${soft(6)}, 0 12px 28px -10px ${soft(22)}`,
          md: `0 4px 8px ${soft(7)}, 0 22px 44px -14px ${soft(28)}`,
          lg: `0 6px 12px ${soft(8)}, 0 32px 64px -18px ${soft(34)}`,
          xl: `0 10px 20px ${soft(9)}, 0 44px 88px -22px ${soft(40)}`,
        };
    out.push(
      `:root { --shadow-sm: ${s.sm} !important; --shadow-lift: ${s.md} !important; }`,
      `.shadow-sm, .shadow-xs { --tw-shadow: ${s.sm}; }`,
      `.shadow, .shadow-md { --tw-shadow: ${s.md}; }`,
      `.shadow-lg { --tw-shadow: ${s.lg}; }`,
      `.shadow-xl, .shadow-2xl { --tw-shadow: ${s.xl}; }`,
    );
  }
  // a chosen thing (a selected day, the current page, a checked chip) is filled with the emphasis. Declared again on every
  // tone and dark part, so it is worked out from that part's own colours
  const sel = ds.emphasis && {
    ink: undefined,
    primary: ['var(--primary)', 'var(--primary-foreground)'],
    tint: ['color-mix(in oklab, var(--primary) 16%, var(--background))', 'color-mix(in oklab, var(--primary) 55%, var(--foreground))'],
  }[ds.emphasis];
  if (sel) out.push(`:root, .dark, [data-tone] { --sel: ${sel[0]}; --sel-fg: ${sel[1]}; }`);
  const dens = ds.density && { compact: ['2.25rem', '0.5rem', '2.25rem'], comfortable: undefined, spacious: ['3.25rem', '1rem', '3rem'] }[ds.density];
  if (dens) out.push(`:root { --ds-row: ${dens[0]}; --ds-pad: ${dens[1]}; --ds-cell: ${dens[2]}; }`);
  // over photos (a card's caption, the photo viewer): the darkest ink, leaning to the brand colour
  if (ds.colors?.primary) out.push(`:root { --scrim: color-mix(in oklab, ${ds.colors.primary} 16%, #050507); }`);
  const gap = ds.spacing && { compact: ['2.5rem', '3.5rem'], comfortable: undefined, airy: ['4.5rem', '7rem'] }[ds.spacing];
  if (gap) out.push(`:root { --ds-gap-sm: ${gap[0]}; --ds-gap: ${gap[1]}; }`);
  // the kit's small details dealt per app (Studio's apps only), before the manifest's own CSS so that can still refine them
  out.push(...houseDetailsCss(model.name, model.specDir));
  // the manifest's own CSS last, so it can refine anything above
  if (ds.customCss) out.push(`/* design.customCss */\n${(Array.isArray(ds.customCss) ? ds.customCss.join('\n') : ds.customCss).trim()}`);
  return `${out.join('\n\n')}\n`;
}

function rootLayout(model: AppModel): string {
  const fe = model.frontend;
  const { body, heading } = appFonts(model);
  // its fonts served by the app itself when Studio has them (font-files.ts: downloaded by app:gen and copied to web/src/app/fonts/), else from Google
  const local = [body, heading].every((f) => !f || storedFonts(f.google));
  const imports = local ? [] : [...new Set([body?.google, heading?.google].filter(Boolean))];
  const loader = (f: FontDef, name: string, variable: string) => local
    ? localFontDecl(name, storedFonts(f.google)!.map((s) => ({ path: `./fonts/${s.file}`, weight: s.weight, style: s.style })), variable, f.generic, false)
    : `const ${name} = ${f.google}({ subsets: ['latin'], variable: '${variable}', display: 'swap'${f.weight ? `, weight: ${JSON.stringify(f.weight)}` : ''} });\n`;
  const fontDecl =
    (body || heading ? `\n// The manifest's fonts, loaded for real: --font-app (body; AppBoot points the theme at it) and --font-heading.\n` : '') +
    (body ? loader(body, 'appFont', '--font-app') : '') +
    (heading ? loader(heading, 'headingFont', '--font-heading') : '');
  const htmlClass = [body && 'appFont.variable', heading && 'headingFont.variable'].filter(Boolean) as string[];
  const className = htmlClass.length === 1 ? ` className={${htmlClass[0]}}` : htmlClass.length ? ` className={\`\${${htmlClass[0]}} \${${htmlClass[1]}}\`}` : '';
  return `import type { Metadata } from 'next';
${imports.length ? `import { ${imports.join(', ')} } from 'next/font/google';\n` : ''}${local && (body || heading) ? "import localFont from 'next/font/local';\n" : ''}import { ThemePresetProvider } from '@/components/theme-preset-provider';
import { Toaster } from '@/components/ui/sonner';
import { AppBoot, AppQueryProvider, AppThemeProvider, OfflineBanner, StudioBridge } from '@/appkit';${model.auth ? "\nimport { AccountBoot } from '@/appkit/account';" : ''}
import { STUDIO_REV } from '@/app-gen/spec';
import './globals.css';
import '@/appkit/kit.css';
import '@/appkit/site/kit-classes.css';
import '@/app-gen/design.css';
${fontDecl}
export const metadata: Metadata = {
  title: { default: ${JSON.stringify(model.title)}, template: ${JSON.stringify(textFor('page.documentTitle', fe.text ?? {}, { title: '%s', brand: fe.brand.name }, model.locale))} },
  description: ${JSON.stringify(model.description ?? fe.brand.tagline ?? model.title)},
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="${model.locale?.split('-')[0] ?? 'en'}"${className} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className="antialiased" data-studio-rev={STUDIO_REV} suppressHydrationWarning>
        <AppQueryProvider>
          <AppThemeProvider>
            <ThemePresetProvider>
              <AppBoot />
              <StudioBridge />
              {children}
              <OfflineBanner />${model.auth ? '\n              <AccountBoot />' : ''}
              <Toaster richColors />
            </ThemePresetProvider>
          </AppThemeProvider>
        </AppQueryProvider>
      </body>
    </html>
  );
}
`;
}

/** web/src/app/not-found.tsx: the kit's 404 inside the public storefront's chrome. */
function notFoundFile(model: AppModel): string {
  const title = textFor('page.notFound.title', model.frontend.text ?? {}, { brand: model.frontend.brand.name }, model.locale);
  return `import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NotFoundPage } from '@/appkit';

export const metadata: Metadata = { title: ${JSON.stringify(title)} };

export default function NotFound() {
  return (
    <Suspense>
      <NotFoundPage />
    </Suspense>
  );
}
`;
}

/** web/src/app/dev/mailbox/page.tsx: the dev Mailbox (the kit's own page). */
function mailboxFile(model: AppModel): string {
  const title = textFor('mailbox.title', model.frontend.text ?? {}, { brand: model.frontend.brand.name }, model.locale);
  return `import type { Metadata } from 'next';
import { DevMailbox } from '@/appkit/dev-mailbox';

export const metadata: Metadata = { title: ${JSON.stringify(title)}, robots: { index: false } };

export default function Mailbox() {
  return <DevMailbox />;
}
`;
}

/** U1–U9, A1: the pages a person reaches from an email or a sign-in, each in the sign-in page's look. */
export const ACCOUNT_ROUTES: { path: string; flow: string; token?: boolean; titleKey: string; needs: (m: AppModel) => boolean }[] = [
  { path: '/forgot', flow: 'forgot', titleKey: 'account.forgot.title', needs: (m) => !!m.auth?.reset },
  { path: '/sign-in-link', flow: 'magic', titleKey: 'account.magic.title', needs: (m) => !!m.auth?.magicLink },
  { path: '/reset/[token]', flow: 'reset', token: true, titleKey: 'account.reset.title', needs: (m) => !!m.auth?.reset },
  { path: '/verify/[token]', flow: 'verify', token: true, titleKey: 'account.verify.title', needs: (m) => !!m.auth },
  { path: '/magic/[token]', flow: 'magicLink', token: true, titleKey: 'account.magic.signInTitle', needs: (m) => !!m.auth?.magicLink },
  { path: '/invite/[token]', flow: 'invite', token: true, titleKey: 'account.invite.signIn', needs: (m) => !!m.auth },
  { path: '/two-factor/setup', flow: 'twoFactorSetup', titleKey: 'account.twoFactor.requiredTitle', needs: (m) => !!m.auth?.twoFactor.offered },
  // where a page's own sign-up and sign-in forms send people next: their inbox, and the code step (QA 2026-11-29)
  { path: '/verify/sent', flow: 'verifySent', titleKey: 'account.signUp.checkTitle', needs: (m) => !!m.auth?.verify.length },
  { path: '/two-factor', flow: 'twoFactor', titleKey: 'account.twoFactor.stepTitle', needs: (m) => !!m.auth?.twoFactor.offered },
  { path: '/signup', flow: 'signUp', titleKey: 'account.signUp.title', needs: (m) => !!m.tenancy?.signUp },
];

function accountFlowFile(model: AppModel, r: (typeof ACCOUNT_ROUTES)[number]): string {
  const title = textFor(r.titleKey as never, model.frontend.text ?? {}, { brand: model.frontend.brand.name, where: model.title, email: '' }, model.locale);
  return `import type { Metadata } from 'next';
import { AccountFlow } from '@/appkit/account';

export const metadata: Metadata = { title: ${JSON.stringify(title)}, robots: { index: false } };

${
  r.token
    ? `export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <AccountFlow flow=${JSON.stringify(r.flow)} token={token} />;
}`
    : `export default function Page() {
  return <AccountFlow flow=${JSON.stringify(r.flow)} />;
}`
}
`;
}

/** web/src/app/login/page.tsx: /login → the sign-in page (query string kept). */
function loginAlias(path: string): string {
  return `import { redirect } from 'next/navigation';

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v].flat()) if (x !== undefined) query.append(k, x);
  redirect(query.toString() ? \`${path}?\${query}\` : ${JSON.stringify(path)});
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
    shipping: { entity: c.shipping.entity, price: c.shipping.price, freeOver: c.shipping.freeOver },
  };
}

/**
 * Same-origin proxy for record and chat files (`/apis/v1/attachments/:id/file`): the browser sends this app's cookie here,
 * and the API decides who may read the file. A private cache, because the answer depends on who asked.
 */
const ATTACHMENT_PROXY = `const API_URL = process.env.APP_API_PROXY || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const download = new URL(request.url).searchParams.get('download') === '1' ? '?download=1' : '';
  const upstream = await fetch(\`\${API_URL}/apis/v1/attachments/\${encodeURIComponent(id)}/file\${download}\`, {
    headers: { cookie: request.headers.get('cookie') ?? '' },
    cache: 'no-store',
  });
  if (!upstream.ok || !upstream.body) return new Response(null, { status: upstream.status });
  const headers = new Headers({ 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' });
  for (const h of ['content-type', 'content-length', 'content-disposition', 'content-security-policy']) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(upstream.body, { headers });
}
`;

export function emitAppWeb(model: AppModel, d: Diagnostics): EmitFile[] {
  const spec = buildSpec(model, d);
  const files: EmitFile[] = [
    {
      path: 'web/src/app-gen/spec.ts',
      contents: `import type { AppSpec } from '@/appkit/types';\n\n/** ${model.title} — generated from specs/${model.name}/ (manifest + workflows). */\nexport const SPEC: AppSpec = ${JSON.stringify(spec, null, 2)};\n\n/** The manifest's revision, written on the page as \`data-studio-rev\`. */\nexport const STUDIO_REV = ${JSON.stringify(model.revision)};\n`,
    },
    { path: 'web/src/app-gen/icons.ts', contents: iconsFile(model, d) },
    { path: 'web/src/app-gen/design.css', contents: designCss(model) },
    { path: 'web/src/app/layout.tsx', contents: rootLayout(model) },
    // V11: a page that fails while drawing says so, with Try again, inside the app's own layout
    { path: 'web/src/app/error.tsx', contents: "'use client';\n\nimport { ErrorPage } from '@/appkit';\n\nexport default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {\n  return <ErrorPage error={error} reset={reset} />;\n}\n" },
    { path: 'web/src/app/api/attachments/[id]/route.ts', contents: ATTACHMENT_PROXY },
    // demo pictures, sounds, a clip and a PDF made by the app itself (autoseed's media; never an outside service)
    {
      path: 'web/src/app/demo/[kind]/[name]/route.ts',
      contents: "import { demoMediaResponse } from '@/appkit/demo-media';\n\nexport async function GET(req: Request, { params }: { params: Promise<{ kind: string; name: string }> }) {\n  const { kind, name } = await params;\n  return demoMediaResponse(kind, name, req.headers.get('range'));\n}\n",
    },
  ];
  // the emoji data and the barcode reader's WebAssembly, served from the app's own packages (never a CDN)
  const assetEngines = webEngines(model).filter((e) => e === 'emoji' || e === 'scan');
  if (assetEngines.length) {
    files.push({
      path: 'web/src/app/engine-assets/[...path]/route.ts',
      contents: "import { engineAssetResponse } from '@/appkit/engine-assets';\n\nexport async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {\n  return engineAssetResponse((await params).path);\n}\n",
    });
  }
  const surfaces = new Set<string>();
  const route = (surface: string, path: string) => {
    const segs = path.split('/').filter(Boolean);
    return `web/src/app/(${surface})/${segs.length ? `${segs.join('/')}/` : ''}page.tsx`;
  };
  // a view page's route, a chrome surface's layout and the 404 come from the compiled views
  const compiled = new Map(lastViews.files.map((f) => [f.path, f.contents]));
  for (const p of model.frontend.pages) {
    surfaces.add(p.surface);
    if (!p.view) files.push({ path: route(p.surface, p.path), contents: routeFile('page', p.id) });
  }
  for (const f of model.frontend.flows ?? []) {
    surfaces.add(f.surface);
    files.push({ path: route(f.surface, f.path), contents: routeFile('flow', f.id) });
  }
  for (const s of surfaces) if (!compiled.has(`web/src/app/(${s})/layout.tsx`)) files.push({ path: `web/src/app/(${s})/layout.tsx`, contents: surfaceLayout(s) });
  if (!compiled.has('web/src/app/not-found.tsx')) files.push({ path: 'web/src/app/not-found.tsx', contents: notFoundFile(model) });
  // P1: the dev Mailbox: where the app's email arrives until an email service is plugged in
  if (usesEmail(model)) files.push({ path: 'web/src/app/dev/mailbox/page.tsx', contents: mailboxFile(model) });
  // U1–U9, A1: the account pages (reset, confirm, sign-in links, invitations, two-factor setup, sign-up with a workspace)
  for (const r of ACCOUNT_ROUTES.filter((x) => x.needs(model))) {
    const at = r.path.replace(/\[token\]/, ':token');
    const taken = [...model.frontend.pages, ...(model.frontend.flows ?? [])].find((p) => p.path.replace(/\[[^\]]+\]/g, ':token') === at || p.path === r.path.replace('/[token]', ''));
    if (taken) d.warn(`${model.manifestFile}#/frontend/pages`, `"${taken.path}" is where the account page ${r.path} goes: give it another path, or the account page is left out`);
    else files.push({ path: `web/src/app${r.path}/page.tsx`, contents: accountFlowFile(model, r) });
  }
  // V16: the automatic console (/console, /console/<entity>, /console/<entity>/<id>)
  if (consoleOf(model)) {
    const taken = [...model.frontend.pages, ...(model.frontend.flows ?? [])].find((p) => p.path === '/console' || p.path.startsWith('/console/'));
    if (taken) d.warn(`${model.manifestFile}#/frontend/pages`, `"${taken.path}" is where the automatic console goes: give it another path, or set "frontend.console": false`);
    else {
      const page = (c: string) =>
        `import { ${c} } from '@/appkit/admin-console';\n\nexport const metadata = { robots: { index: false } };\n\nexport default function Page() {\n  return <${c} />;\n}\n`;
      files.push(
        { path: 'web/src/app/console/layout.tsx', contents: "import { ConsoleLayout } from '@/appkit/admin-console';\n\nexport default function Layout({ children }: { children: React.ReactNode }) {\n  return <ConsoleLayout>{children}</ConsoleLayout>;\n}\n" },
        { path: 'web/src/app/console/page.tsx', contents: page('ConsoleHome') },
        { path: 'web/src/app/console/[entity]/page.tsx', contents: page('ConsoleList') },
        { path: 'web/src/app/console/[entity]/[id]/page.tsx', contents: page('ConsoleRecord') },
      );
    }
  }
  if (d.ok) files.push(...lastViews.files);
  // The base project's session code sends an expired session to /login: point that at the sign-in page.
  const signIn = model.frontend.pages.find((p) => p.id === model.frontend.auth.signInPage);
  const atLogin = model.frontend.pages.find((p) => p.path === '/login') ?? (model.frontend.flows ?? []).find((f) => f.path === '/login');
  if (signIn && signIn.path !== '/login') {
    if (atLogin) d.warn(`${model.manifestFile}#/frontend/pages/${atLogin.id}`, `an expired session is sent to /login, which shows "${atLogin.id}" — not the sign-in page (${signIn.path})`);
    else files.push({ path: 'web/src/app/login/page.tsx', contents: loginAlias(signIn.path) });
  }
  void kebab;
  return files;
}

export type { FlowSpec };
