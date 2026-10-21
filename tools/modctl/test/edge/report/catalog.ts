/**
 * Catalog impact: which shipped def modules a finding can reach (static, from
 * the generator's own normalizers — the same oracle the smoke runners use) and
 * which of those were actually observed failing in the Tier 3 runs.
 *   bun tools/modctl/test/edge/report/catalog.ts  →  .out/catalog-matrix.{md,json}
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDef, type EntityDef, type ModuleDef, type NormalizedField } from '../../../src/gen/def';
import { normalizeEntityFields, resolveRelationLabels } from '../../../src/gen/fields';
import { listFiltersFor } from '../../../src/gen/list-query';
import { optionTargetsFor } from '../../../src/gen/options';
import { loadWorkflows, normalizePresentation, normalizeScopes, normalizeWorkflows, type Workflow } from '../../../src/gen/workflow';
import { OUT, TEMPLATE_MODULES } from '../lib/env';
import { findingOf } from './classify';

const roles = (a?: string) => (a ?? '').split('|').map((s) => s.trim()).filter(Boolean);
/** may this role list the entity? (`public` lets everyone) */
const canList = (e: EntityDef, r: string) => r === 'ADMIN' || roles(e.api?.list).some((x) => x === r || x === 'public');

interface Ent { e: EntityDef; fields: NormalizedField[]; forms: string[][]; wf?: Workflow }
interface Ctx { def: ModuleDef; ents: Ent[]; workflows: Workflow[]; pres: ReturnType<typeof normalizePresentation>; scopes: ReturnType<typeof normalizeScopes> }

const inForms = (x: Ent, pred: (f: NormalizedField) => boolean) =>
  x.fields.filter((f) => x.forms.some((form) => form.includes(f.name)) && pred(f)).map((f) => `${x.e.model}.${f.name}`);

/** finding → evidence in this module (empty = not reachable). */
const RULES: { id: string; what: string; test: (c: Ctx) => string[] }[] = [
  { id: 'F-01', what: 'empty access string', test: (c) => c.ents.flatMap((x) => Object.entries(x.e.api ?? {}).filter(([, v]) => typeof v === 'string' && roles(v).length === 0).map(([op]) => `${x.e.model}.${op}`)) },
  { id: 'F-02', what: 'image/file fields (shared-key delete)', test: (c) => c.ents.flatMap((x) => x.fields.filter((f) => f.type === 'image' || f.type === 'file').map((f) => `${x.e.model}.${f.name}`)) },
  {
    id: 'F-03', what: 'scoped role can move ownership', test: (c) => c.scopes.flatMap((s) => s.entities.flatMap((se) => {
      const x = c.ents.find((y) => y.e.model === se.entity);
      if (!x) return [];
      const out: string[] = [];
      if (roles(x.e.api?.update).includes(s.role)) out.push(`${s.role} PATCH ${se.entity}.${se.fk}`);
      for (const t of x.wf?.transitions ?? []) if (t.roles.includes(s.role) && t.pre?.requireFields?.includes(se.via)) out.push(`${s.role} ${t.action} requireFields ${se.via}`);
      return out;
    })),
  },
  {
    id: 'F-04', what: 'picker wider than list access / unscoped', test: (c) => optionTargetsFor(c.def, c.workflows).filter((t) => !t.optionsPath).flatMap((t) => {
      const target = c.ents.find((y) => y.e.model === t.model);
      if (!target) return [];
      const extra = roles(t.access).filter((r) => !canList(target.e, r));
      const unscoped = c.scopes.filter((s) => roles(t.access).includes(s.role) && (s.principal === t.model || s.entities.some((se) => se.entity === t.model))).map((s) => s.role);
      return [
        ...(extra.length ? [`options/${t.segment}: ${extra.join(',')} may pick, not list`] : []),
        ...(unscoped.length ? [`options/${t.segment}: unscoped for ${unscoped.join(',')}`] : []),
      ];
    }),
  },
  {
    id: 'F-43', what: 'role form hides fields the API still writes', test: (c) => c.pres.ui.filter((u) => u.form).flatMap((u) => {
      const x = c.ents.find((y) => y.e.model === u.entity);
      if (!x) return [];
      const writers = u.roles.filter((r) => r !== 'ADMIN' && (roles(x.e.api?.create).includes(r) || roles(x.e.api?.update).includes(r)));
      const hidden = x.fields.filter((f) => !u.form!.includes(f.name) && !(x.e.computed ?? []).includes(f.name) && f.name !== 'state').map((f) => f.name);
      return writers.length && hidden.length ? [`${writers.join(',')} ${x.e.model}: ${hidden.join(', ')}`] : [];
    }),
  },
  { id: 'F-05', what: 'money field in a form', test: (c) => c.ents.flatMap((x) => inForms(x, (f) => f.type === 'money')) },
  { id: 'F-06', what: 'optional date/time/link in a form', test: (c) => c.ents.flatMap((x) => inForms(x, (f) => f.optional && ['date', 'datetime', 'time', 'relation'].includes(f.type))) },
  { id: 'F-06b', what: 'required link in a form (accepts "")', test: (c) => c.ents.flatMap((x) => inForms(x, (f) => !f.optional && f.type === 'relation')) },
  {
    id: 'F-07', what: 'edit form rewrites datetime/nulls', test: (c) => c.ents.filter((x) => roles(x.e.api?.update).length).flatMap((x) => {
      const dt = inForms(x, (f) => f.type === 'datetime');
      const opt = inForms(x, (f) => f.optional && ['string', 'text', 'int', 'money', 'boolean', 'enum'].includes(f.type));
      return [...dt.map((s) => `${s} (datetime)`), ...(opt.length ? [`${x.e.model}: ${opt.length} optional`] : [])];
    }),
  },
  { id: 'F-10', what: '=now default', test: (c) => c.ents.flatMap((x) => x.fields.filter((f) => f.default === 'now').map((f) => `${x.e.model}.${f.name} (${f.type})`)) },
  {
    id: 'F-11', what: 'link/state column sortable but rejected', test: (c) => c.ents.flatMap((x) => {
      const lists = [x.e.ui?.list ?? [], ...c.pres.ui.filter((u) => u.entity === x.e.model).map((u) => u.list ?? [])];
      const rel = [...new Set(lists.flat())].filter((n) => x.fields.find((f) => f.name === n)?.type === 'relation');
      const variantOnly = [...new Set(lists.slice(1).flat())].filter((n) => !(x.e.ui?.list ?? []).includes(n) && x.fields.find((f) => f.name === n)?.type !== 'relation');
      return [...rel.map((n) => `${x.e.model}.${n}`), ...(x.wf && lists[0].length ? [`${x.e.model}.state`] : []), ...variantOnly.map((n) => `${x.e.model}.${n} (variant only)`)];
    }),
  },
  { id: 'F-12', what: 'optional enum', test: (c) => c.ents.flatMap((x) => x.fields.filter((f) => f.type === 'enum' && f.optional).map((f) => `${x.e.model}.${f.name}`)) },
  {
    id: 'F-13', what: 'two links to one model / self link', test: (c) => c.ents.flatMap((x) => {
      const rels = x.fields.filter((f) => f.type === 'relation');
      const dup = [...new Set(rels.map((f) => f.relation))].filter((m) => rels.filter((f) => f.relation === m).length > 1);
      return [...dup.map((m) => `${x.e.model} → ${m} ×2`), ...rels.filter((f) => f.relation === x.e.model).map((f) => `${x.e.model}.${f.name} self`)];
    }),
  },
  { id: 'F-14', what: 'computed fields (seam scaffold imports)', test: (c) => c.ents.flatMap((x) => (x.e.computed ?? []).map((n) => `${x.e.model}.${n}`)) },
  { id: 'F-15', what: 'storefront (seams + prisma.customer)', test: (c) => (c.pres.storefront ? ['storefront'] : []) },
  { id: 'F-16', what: '`owner` link on an audited entity', test: (c) => c.ents.filter((x) => x.e.audit && x.fields.some((f) => f.name === 'owner' && f.type === 'relation')).map((x) => x.e.model) },
  {
    id: 'F-19', what: 'public read (whitelist not applied)', test: (c) => c.ents.flatMap((x) => {
      const ops = Object.entries(x.e.api ?? {}).filter(([, v]) => roles(v as string).includes('public')).map(([op]) => op);
      return ops.length ? [`${x.e.model} ${ops.join('/')}${x.e.ui?.public ? ` (ui.public: ${x.e.ui.public.length} fields)` : ''}`] : [];
    }),
  },
  {
    id: 'F-22', what: 'facet filters (enum/boolean/state)', test: (c) => c.ents.flatMap((x) => {
      const f = listFiltersFor(x.e, x.fields, x.wf);
      return (f.facets?.length ?? 0) > 0 || x.wf ? [x.e.model] : [];
    }),
  },
  { id: 'F-23', what: 'date-only field shown (a day early west of UTC)', test: (c) => c.ents.flatMap((x) => x.fields.filter((f) => f.type === 'date').map((f) => `${x.e.model}.${f.name}`)) },
  { id: 'F-24', what: 'readonly entity with write access', test: (c) => c.ents.filter((x) => x.e.expose === 'readonly' && ['create', 'update', 'delete'].some((op) => roles((x.e.api as any)?.[op]).length)).map((x) => x.e.model) },
  { id: 'F-28', what: 'non-USD money label', test: (c) => Object.entries(c.pres.labels ?? {}).flatMap(([ent, rules]) => Object.entries(rules).filter(([, r]) => typeof r === 'object' && r.money?.currency && r.money.currency !== 'USD').map(([f]) => `${ent}.${f}`)) },
  { id: 'F-29', what: 'storefront pages left on remove', test: (c) => (c.pres.storefront ? ['(shop) pages'] : []) },
  {
    id: 'F-36', what: 'optional time in requireFields (blocks every dialog)', test: (c) => c.ents.flatMap((x) => (x.wf?.transitions ?? []).flatMap((t) => (t.pre?.requireFields ?? []).filter((n) => {
      const f = x.fields.find((y) => y.name === n);
      return f?.type === 'time' && f.optional;
    }).map((n) => `${x.wf!.name}.${t.action}: ${n}`))),
  },
  { id: 'F-37', what: 'required image/file accepts ""', test: (c) => c.ents.flatMap((x) => x.fields.filter((f) => (f.type === 'image' || f.type === 'file') && !f.optional).map((f) => `${x.e.model}.${f.name}`)) },
  {
    id: 'F-38', what: 'view block for a role that cannot load it', test: (c) => c.pres.views.flatMap((v) => v.variants.flatMap((vv) => vv.blocks.flatMap((b) => {
      // stats/diagram read `<subject>/workflow/counts`, guarded by the workflow's
      // transition roles; every other block reads the entity's list/summary.
      const wf = c.workflows.find((w) => w.name === b.workflow);
      const model = b.entity ?? wf?.subject;
      const x = c.ents.find((y) => y.e.model === model);
      if (!x) return [];
      const counts = (b.type === 'stats' || b.type === 'diagram') && wf;
      const may = (r: string) => (counts ? r === 'ADMIN' || wf!.transitions.some((t) => t.roles.includes(r)) : canList(x.e, r));
      const denied = vv.roles.filter((r) => !may(r));
      return denied.length ? [`${v.route} ${b.type} ${model}${counts ? ' (workflow counts)' : ''}: ${denied.join(',')}`] : [];
    }))),
  },
  { id: 'F-39', what: 'state label tone/text (ignored)', test: (c) => Object.entries(c.pres.labels ?? {}).filter(([, rules]) => 'state' in rules).map(([ent]) => `${ent}.state`) },
];

const mods = readdirSync(TEMPLATE_MODULES).filter((n) => n.endsWith('.def.ts')).map((n) => n.replace('.def.ts', '')).sort();
const staticHits = new Map<string, Map<string, string[]>>();
for (const m of mods) {
  const def = await loadDef(m);
  const doc = loadWorkflows(m);
  const workflows = doc ? normalizeWorkflows(doc) : [];
  const pres = doc ? normalizePresentation(doc) : { ui: [], views: [] };
  const labels = resolveRelationLabels(def);
  const ents: Ent[] = def.entities.map((e) => ({
    e,
    fields: normalizeEntityFields(e, labels),
    forms: [e.ui?.form ?? [], ...pres.ui.filter((u) => u.entity === e.model).map((u) => u.form ?? [])],
    wf: workflows.find((w) => w.subject === e.model),
  }));
  const ctx: Ctx = { def, ents, workflows, pres, scopes: doc ? normalizeScopes(doc) : [] };
  staticHits.set(m, new Map(RULES.map((r) => [r.id, r.test(ctx)])));
}

// runtime: every tier2/<group>/checks.json. A module re-run in a later group
// (g1b after g1) is taken from that later run only. Run-level checks naming
// several modules (tsc, a crash of the whole group) are not per-module evidence.
const runtime = new Map<string, Map<string, any[]>>();
const t2 = join(OUT, 'tier2');
const groups = existsSync(t2) ? readdirSync(t2).filter((g) => /^g\d+[a-z]?$/.test(g) && existsSync(join(t2, g, 'checks.json'))).sort() : [];
const groupChecks = new Map(groups.map((g) => [g, JSON.parse(readFileSync(join(t2, g, 'checks.json'), 'utf8')) as any[]]));
const latest = new Map<string, string>();
for (const g of groups) for (const c of groupChecks.get(g)!) if (mods.includes(String(c.module))) latest.set(String(c.module), g);
const ran = new Map<string, { group: string; checks: number; failed: number }>();
for (const g of groups) {
  for (const c of groupChecks.get(g)!) {
    const m = String(c.module);
    if (latest.get(m) !== g) continue;
    const r = ran.get(m) ?? { group: g, checks: 0, failed: 0 };
    r.checks++;
    if (!c.ok) r.failed++;
    ran.set(m, r);
    if (c.ok) continue;
    const by = runtime.get(m) ?? new Map<string, any[]>();
    const id = findingOf(c);
    by.set(id, [...(by.get(id) ?? []), c]);
    runtime.set(m, by);
  }
}

// ---- markdown ---------------------------------------------------------------------------
const ids = RULES.map((r) => r.id).filter((id) => mods.some((m) => staticHits.get(m)!.get(id)!.length));
const lines: string[] = [];
lines.push(`Static reach: ${mods.length} shipped def modules × ${RULES.length} rules (rules with no hit omitted: ${RULES.map((r) => r.id).filter((id) => !ids.includes(id)).join(', ')}).`, '');
lines.push(`| module | ${ids.join(' | ')} | Tier 3 run |`, `|---|${ids.map(() => ':-:').join('|')}|---|`);
for (const m of mods) {
  const s = staticHits.get(m)!;
  const r = runtime.get(m);
  const cell = (id: string) => {
    const n = s.get(id)!.length;
    const seen = r?.get(id)?.length ?? 0;
    return n ? (seen ? `**●** ${n}` : `○ ${n}`) : '';
  };
  const run = ran.get(m);
  lines.push(`| ${m} | ${ids.map(cell).join(' | ')} | ${run ? `${run.group}: ${run.failed}/${run.checks} failed` : 'not run'} |`);
}
lines.push('', '○ n = reachable from the definition (n places) · **●** = also observed failing at runtime in Tier 3', '');
lines.push('Rules:', '', ...RULES.filter((r) => ids.includes(r.id)).map((r) => `- **${r.id}** ${r.what}`), '');
lines.push('### Static evidence per module', '');
for (const m of mods) {
  const hits = [...staticHits.get(m)!].filter(([, v]) => v.length);
  if (!hits.length) continue;
  lines.push(`<details><summary><b>${m}</b></summary>`, '');
  for (const [id, v] of hits) lines.push(`- ${id}: ${v.slice(0, 12).join('; ')}${v.length > 12 ? ` … (+${v.length - 12})` : ''}`);
  lines.push('', '</details>', '');
}
lines.push('### Tier 3 failures per module, by finding', '');
for (const [m, by] of [...runtime].sort()) {
  lines.push(`<details><summary><b>${m}</b> — ${[...by].map(([id, v]) => `${id} ${v.length}`).join(' · ')}</summary>`, '');
  for (const [id, v] of by) {
    lines.push(`- **${id}**`);
    for (const c of v.slice(0, 6)) lines.push(`  - ${c.role ?? ''} ${c.entity ? `${c.entity}: ` : ''}${String(c.name).slice(0, 110)} → ${String(c.actual).replace(/\|/g, '/').replace(/</g, '&lt;').slice(0, 160)}`);
    if (v.length > 6) lines.push(`  - … +${v.length - 6} more`);
  }
  lines.push('', '</details>', '');
}
writeFileSync(join(OUT, 'catalog-matrix.md'), lines.join('\n'));
writeFileSync(join(OUT, 'catalog-matrix.json'), JSON.stringify({
  static: Object.fromEntries([...staticHits].map(([m, s]) => [m, Object.fromEntries(s)])),
  runtime: Object.fromEntries([...runtime].map(([m, by]) => [m, Object.fromEntries([...by].map(([id, v]) => [id, v.length]))])),
  ran: Object.fromEntries(ran),
}, null, 2));
console.log(`catalog matrix → ${join(OUT, 'catalog-matrix.md')} (${mods.length} modules, ${groups.length} tier-3 groups)`);
